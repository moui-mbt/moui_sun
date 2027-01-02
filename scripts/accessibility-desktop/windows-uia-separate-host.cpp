// Windows UI Automation separate-client host probe.
//
// Compiled by scripts/accessibility-desktop/build-windows.ps1. The host owns
// the deterministic shared engine, creates a real hidden top-level HWND, and
// attaches the bounded provider root through WM_GETOBJECT. A distinct client
// executable performs IUIAutomation client query/invoke calls against the
// host HWND. No inspector, screen reader, OS focus, or physical-desktop L3
// observation is claimed.

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif

#include <windows.h>
#include <winreg.h>
#include <winver.h>
#include <objbase.h>
#include <oleauto.h>
#include <UIAutomationCore.h>
#include <UIAutomationCoreApi.h>

#include "../../moui_sun_renderer/accessibility/host_engine/native/accessibility_engine.h"
#include "windows_probe_exports.h"
#include "windows-uia-separate-common.h"

#include <exception>
#include <iostream>
#include <new>
#include <stdexcept>
#include <string>

class ModuleRef {
 public:
  explicit ModuleRef(HMODULE moduleHandle) : handle(moduleHandle) {}
  ~ModuleRef() { reset(); }
  ModuleRef(const ModuleRef &) = delete;
  ModuleRef &operator=(const ModuleRef &) = delete;
  HMODULE get() const { return handle; }
  void reset() {
    if (handle != NULL) {
      FreeLibrary(handle);
      handle = NULL;
    }
  }

 private:
  HMODULE handle;
};

class ComGuard {
 public:
  ComGuard() : initialized(false) {}
  ~ComGuard() { uninitialize(); }
  ComGuard(const ComGuard &) = delete;
  ComGuard &operator=(const ComGuard &) = delete;
  void markInitialized() { initialized = true; }
  bool isInitialized() const { return initialized; }
  void uninitialize() {
    if (initialized) {
      CoUninitialize();
      initialized = false;
    }
  }

 private:
  bool initialized;
};

class EngineGuard {
 public:
  explicit EngineGuard(MouiA11yEngine *engineHandle) : engine(engineHandle) {}
  ~EngineGuard() { dispose(); }
  EngineGuard(const EngineGuard &) = delete;
  EngineGuard &operator=(const EngineGuard &) = delete;
  MouiA11yEngine *get() const { return engine; }
  void dispose() {
    if (engine != NULL) {
      moui_a11y_core_dispose(engine);
      engine = NULL;
    }
  }

 private:
  MouiA11yEngine *engine;
};

class BridgeGuard {
 public:
  explicit BridgeGuard(uint64_t bridgeHandle) : handle(bridgeHandle) {}
  ~BridgeGuard() { dispose(); }
  BridgeGuard(const BridgeGuard &) = delete;
  BridgeGuard &operator=(const BridgeGuard &) = delete;
  uint64_t get() const { return handle; }
  uint64_t dispose() {
    uint64_t disposed = handle;
    if (handle != 0) {
      moui_windows_a11y_native_dispose(handle);
      handle = 0;
    }
    return disposed;
  }

 private:
  uint64_t handle;
};

class RegistryKeyGuard {
 public:
  RegistryKeyGuard() : key(NULL) {}
  ~RegistryKeyGuard() { close(); }
  RegistryKeyGuard(const RegistryKeyGuard &) = delete;
  RegistryKeyGuard &operator=(const RegistryKeyGuard &) = delete;
  void attach(HKEY next) {
    close();
    key = next;
  }
  HKEY get() const { return key; }
  void close() {
    if (key != NULL) {
      RegCloseKey(key);
      key = NULL;
    }
  }

 private:
  HKEY key;
};

static std::string bridgeReasonText(uint64_t handle) {
  std::vector<uint8_t> bytes(1024, 0);
  moui_windows_a11y_native_reason(handle, bytes.data(),
                                  static_cast<int32_t>(bytes.size()));
  bytes.back() = 0;
  return reinterpret_cast<const char *>(bytes.data());
}

struct DllIdentity {
  std::string dllName;
  bool loadable;
  std::string fileVersion;
  std::string productVersion;
  std::string modulePath;
};

struct VersionsObservation {
  std::string productName;
  std::string displayVersion;
  std::string version;
  std::string build;
  std::string architecture;
  bool comInitialized;
  std::string apartment;
  std::string coInitializeExResult;
  DllIdentity oleAut32;
  DllIdentity uiautomationCore;
};

static std::string win32ErrorDetail(const char *api, DWORD errorCode) {
  return std::string(api) + " failed with Win32 error " +
         win32ErrorHex(errorCode);
}

enum class RegistryReadStatus { Ok, Missing, Error };

static RegistryReadStatus queryRegistryBytes(HKEY key,
                                              const wchar_t *valueName,
                                              DWORD &valueType,
                                              std::vector<uint8_t> &bytes,
                                              std::string &error) {
  bytes.clear();
  valueType = REG_NONE;
  DWORD size = 0;
  LONG status = RegQueryValueExW(key, valueName, NULL, &valueType, NULL, &size);
  if (status == ERROR_FILE_NOT_FOUND || status == ERROR_PATH_NOT_FOUND) {
    return RegistryReadStatus::Missing;
  }
  if (status != ERROR_SUCCESS) {
    error = win32ErrorDetail("RegQueryValueExW(size)",
                             static_cast<DWORD>(status));
    return RegistryReadStatus::Error;
  }
  if (size > 1024 * 1024) {
    error = "registry value exceeds the 1 MiB bounded read limit";
    return RegistryReadStatus::Error;
  }
  bytes.resize(size);
  DWORD actualSize = size;
  DWORD actualType = valueType;
  status = RegQueryValueExW(key, valueName, NULL, &actualType,
                            bytes.empty() ? NULL : bytes.data(), &actualSize);
  if (status == ERROR_MORE_DATA) {
    if (actualSize > 1024 * 1024) {
      error = "registry value grew beyond the 1 MiB bounded read limit";
      return RegistryReadStatus::Error;
    }
    bytes.resize(actualSize);
    actualType = valueType;
    status = RegQueryValueExW(key, valueName, NULL, &actualType, bytes.data(),
                              &actualSize);
  }
  if (status != ERROR_SUCCESS) {
    error = win32ErrorDetail("RegQueryValueExW(data)",
                             static_cast<DWORD>(status));
    return RegistryReadStatus::Error;
  }
  if (actualSize > bytes.size()) {
    error = "registry read reported more bytes than its buffer size";
    return RegistryReadStatus::Error;
  }
  bytes.resize(actualSize);
  valueType = actualType;
  return RegistryReadStatus::Ok;
}

static bool decodeRegistryText(const std::vector<uint8_t> &bytes,
                               DWORD valueType, std::string &out,
                               std::string &error) {
  out.clear();
  if (valueType != REG_SZ && valueType != REG_EXPAND_SZ) {
    error = "registry value is not REG_SZ or REG_EXPAND_SZ";
    return false;
  }
  if (bytes.size() < sizeof(wchar_t) ||
      bytes.size() % sizeof(wchar_t) != 0) {
    error = "registry text value has an invalid UTF-16 byte length";
    return false;
  }
  std::wstring wide(bytes.size() / sizeof(wchar_t), L'\0');
  memcpy(&wide[0], bytes.data(), bytes.size());
  while (!wide.empty() && wide.back() == L'\0') {
    wide.pop_back();
  }
  if (wide.find(L'\0') != std::wstring::npos) {
    error = "registry text value contains an embedded NUL";
    return false;
  }
  if (valueType == REG_EXPAND_SZ) {
    DWORD needed = ExpandEnvironmentStringsW(wide.c_str(), NULL, 0);
    if (needed == 0) {
      error = win32ErrorDetail("ExpandEnvironmentStringsW(size)", GetLastError());
      return false;
    }
    if (needed > 65536) {
      error = "expanded registry text exceeds the 65536-character limit";
      return false;
    }
    std::vector<wchar_t> buffer(static_cast<size_t>(needed) + 1, L'\0');
    DWORD written = ExpandEnvironmentStringsW(wide.c_str(), buffer.data(),
                                              static_cast<DWORD>(buffer.size()));
    if (written == 0 || written > buffer.size()) {
      error = win32ErrorDetail("ExpandEnvironmentStringsW(data)", GetLastError());
      return false;
    }
    wide.assign(buffer.data());
  }
  if (!wideToUtf8(wide.data(), static_cast<int>(wide.size()), out)) {
    error = "registry text value could not be converted from UTF-16 to UTF-8";
    return false;
  }
  return true;
}

static bool readRegistryText(HKEY key, const wchar_t *valueName,
                             std::string &out, std::string &error,
                             bool &found) {
  found = false;
  out.clear();
  DWORD valueType = REG_NONE;
  std::vector<uint8_t> bytes;
  RegistryReadStatus status =
      queryRegistryBytes(key, valueName, valueType, bytes, error);
  if (status == RegistryReadStatus::Error) {
    return false;
  }
  if (status == RegistryReadStatus::Missing) {
    return true;
  }
  found = true;
  return decodeRegistryText(bytes, valueType, out, error);
}

static bool parseDecimalUnsigned(const std::string &text, uint64_t &value,
                                 std::string &error) {
  value = 0;
  if (text.empty()) {
    error = "decimal value is empty";
    return false;
  }
  for (char ch : text) {
    if (ch < '0' || ch > '9') {
      error = "decimal value contains a non-digit character";
      return false;
    }
    uint64_t digit = static_cast<uint64_t>(ch - '0');
    if (value > (0xffffffffffffffffULL - digit) / 10ULL) {
      error = "decimal value overflows unsigned 64-bit range";
      return false;
    }
    value = value * 10ULL + digit;
  }
  return true;
}

static bool readRegistryUnsigned(HKEY key, const wchar_t *valueName,
                                 uint64_t &value, std::string &error,
                                 bool &found) {
  found = false;
  value = 0;
  DWORD valueType = REG_NONE;
  std::vector<uint8_t> bytes;
  RegistryReadStatus status =
      queryRegistryBytes(key, valueName, valueType, bytes, error);
  if (status == RegistryReadStatus::Error) {
    return false;
  }
  if (status == RegistryReadStatus::Missing) {
    return true;
  }
  found = true;
  if (valueType == REG_DWORD) {
    if (bytes.size() != sizeof(uint32_t)) {
      error = "REG_DWORD registry value has an unexpected byte length";
      return false;
    }
    uint32_t parsed = 0;
    memcpy(&parsed, bytes.data(), sizeof(parsed));
    value = static_cast<uint64_t>(parsed);
    return true;
  }
  if (valueType == REG_QWORD) {
    if (bytes.size() != sizeof(uint64_t)) {
      error = "REG_QWORD registry value has an unexpected byte length";
      return false;
    }
    uint64_t parsed = 0;
    memcpy(&parsed, bytes.data(), sizeof(parsed));
    value = parsed;
    return true;
  }
  if (valueType == REG_SZ || valueType == REG_EXPAND_SZ) {
    std::string text;
    if (!decodeRegistryText(bytes, valueType, text, error)) {
      return false;
    }
    return parseDecimalUnsigned(text, value, error);
  }
  error = "registry numeric value has an unsupported type";
  return false;
}

static bool collectWindowsVersion(VersionsObservation &versions,
                                  std::string &error) {
  HKEY rawKey = NULL;
  LONG openStatus = RegOpenKeyExW(
      HKEY_LOCAL_MACHINE,
      L"SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion",
      0, KEY_READ | KEY_WOW64_64KEY, &rawKey);
  if (openStatus != ERROR_SUCCESS) {
    error = win32ErrorDetail("RegOpenKeyExW(CurrentVersion)",
                             static_cast<DWORD>(openStatus));
    return false;
  }
  RegistryKeyGuard key;
  key.attach(rawKey);

  bool found = false;
  std::string productName;
  if (!readRegistryText(key.get(), L"ProductName", productName, error, found)) {
    return false;
  }
  if (!found || productName.empty()) {
    error = "registry ProductName is missing or empty";
    return false;
  }

  std::string displayVersion;
  if (!readRegistryText(key.get(), L"DisplayVersion", displayVersion, error,
                        found)) {
    return false;
  }
  if (!found || displayVersion.empty()) {
    if (!readRegistryText(key.get(), L"ReleaseId", displayVersion, error,
                          found)) {
      return false;
    }
  }
  if (!found || displayVersion.empty()) {
    error = "registry DisplayVersion and ReleaseId are both missing or empty";
    return false;
  }

  HMODULE ntdll = GetModuleHandleW(L"ntdll.dll");
  if (ntdll == NULL) {
    error = win32ErrorDetail("GetModuleHandleW(ntdll.dll)", GetLastError());
    return false;
  }
  FARPROC rtlGetVersionProc = GetProcAddress(ntdll, "RtlGetVersion");
  if (rtlGetVersionProc == NULL) {
    error = win32ErrorDetail("GetProcAddress(RtlGetVersion)", GetLastError());
    return false;
  }
  typedef LONG(WINAPI * RtlGetVersionFn)(OSVERSIONINFOW *);
  RtlGetVersionFn rtlGetVersion =
      reinterpret_cast<RtlGetVersionFn>(rtlGetVersionProc);
  OSVERSIONINFOW osInfo;
  memset(&osInfo, 0, sizeof(osInfo));
  osInfo.dwOSVersionInfoSize = sizeof(osInfo);
  LONG ntStatus = rtlGetVersion(&osInfo);
  if (ntStatus != 0) {
    error = std::string("RtlGetVersion returned NTSTATUS ") +
            win32ErrorHex(static_cast<DWORD>(ntStatus));
    return false;
  }
  if (osInfo.dwBuildNumber == 0) {
    error = "RtlGetVersion reported build number 0";
    return false;
  }

  bool currentBuildFound = false;
  std::string currentBuildText;
  if (!readRegistryText(key.get(), L"CurrentBuild", currentBuildText, error,
                        currentBuildFound)) {
    return false;
  }
  if (!currentBuildFound || currentBuildText.empty()) {
    if (!readRegistryText(key.get(), L"CurrentBuildNumber", currentBuildText,
                          error, currentBuildFound)) {
      return false;
    }
  }
  if (currentBuildFound && !currentBuildText.empty()) {
    uint64_t registryBuild = 0;
    if (!parseDecimalUnsigned(currentBuildText, registryBuild, error)) {
      error = "registry CurrentBuild is not a decimal integer: " + error;
      return false;
    }
    if (registryBuild != static_cast<uint64_t>(osInfo.dwBuildNumber)) {
      error = "registry CurrentBuild " + currentBuildText +
              " conflicts with RtlGetVersion build number " +
              std::to_string(osInfo.dwBuildNumber);
      return false;
    }
  }

  bool ubrFound = false;
  uint64_t ubr = 0;
  if (!readRegistryUnsigned(key.get(), L"UBR", ubr, error, ubrFound)) {
    return false;
  }
  if (!ubrFound) {
    error = "registry UBR is missing; exact Windows build.ubr cannot be recorded";
    return false;
  }

  SYSTEM_INFO systemInfo;
  memset(&systemInfo, 0, sizeof(systemInfo));
  GetNativeSystemInfo(&systemInfo);
  std::string architecture;
  switch (systemInfo.wProcessorArchitecture) {
    case PROCESSOR_ARCHITECTURE_AMD64:
      architecture = "x64";
      break;
    case 12:
      architecture = "arm64";
      break;
    case PROCESSOR_ARCHITECTURE_INTEL:
      architecture = "x86";
      break;
    case PROCESSOR_ARCHITECTURE_ARM:
      architecture = "arm";
      break;
    default:
      break;
  }
  if (architecture.empty()) {
    error = "unsupported Windows processor architecture code " +
            std::to_string(static_cast<unsigned long>(
                systemInfo.wProcessorArchitecture));
    return false;
  }

  versions.productName = productName;
  versions.displayVersion = displayVersion;
  versions.version = std::to_string(osInfo.dwMajorVersion) + "." +
                     std::to_string(osInfo.dwMinorVersion) + "." +
                     std::to_string(osInfo.dwBuildNumber);
  versions.build =
      std::to_string(osInfo.dwBuildNumber) + "." + std::to_string(ubr);
  versions.architecture = architecture;
  return true;
}

static bool moduleFilePathW(HMODULE module, std::wstring &path,
                            std::string &error) {
  path.clear();
  size_t capacity = 1024;
  for (int attempt = 0; attempt < 6; attempt++) {
    std::vector<wchar_t> buffer(capacity, L'\0');
    SetLastError(0);
    DWORD length = GetModuleFileNameW(
        module, buffer.data(), static_cast<DWORD>(capacity));
    DWORD lastError = GetLastError();
    if (length == 0) {
      error = win32ErrorDetail("GetModuleFileNameW", lastError);
      return false;
    }
    if (length < capacity) {
      path.assign(buffer.data(), static_cast<size_t>(length));
      return !path.empty();
    }
    if (lastError != ERROR_SUCCESS &&
        lastError != ERROR_INSUFFICIENT_BUFFER) {
      error = win32ErrorDetail("GetModuleFileNameW", lastError);
      return false;
    }
    capacity *= 2;
    if (capacity > 32768) {
      break;
    }
  }
  error = "GetModuleFileNameW path exceeds the 32768-character bounded limit";
  return false;
}

static bool moduleFilePathUtf8(HMODULE module, std::wstring &widePath,
                               std::string &utf8Path, std::string &error) {
  if (!moduleFilePathW(module, widePath, error)) {
    return false;
  }
  if (!wideToUtf8(widePath.data(), static_cast<int>(widePath.size()),
                  utf8Path)) {
    error = "module path could not be converted from UTF-16 to UTF-8";
    return false;
  }
  return true;
}

static bool readFixedFileInfo(const std::wstring &widePath,
                              VS_FIXEDFILEINFO &fixed, std::string &error) {
  DWORD handle = 0;
  SetLastError(0);
  DWORD size = GetFileVersionInfoSizeW(widePath.c_str(), &handle);
  if (size == 0) {
    error = win32ErrorDetail("GetFileVersionInfoSizeW", GetLastError());
    return false;
  }
  if (size > 16 * 1024 * 1024) {
    error = "file version resource exceeds the 16 MiB bounded read limit";
    return false;
  }
  std::vector<uint8_t> block(size);
  SetLastError(0);
  if (!GetFileVersionInfoW(widePath.c_str(), 0, size, block.data())) {
    error = win32ErrorDetail("GetFileVersionInfoW", GetLastError());
    return false;
  }
  void *value = NULL;
  UINT valueLength = 0;
  if (!VerQueryValueW(block.data(), L"\\", &value, &valueLength) ||
      value == NULL || valueLength < sizeof(VS_FIXEDFILEINFO)) {
    error = win32ErrorDetail("VerQueryValueW(fixed-info)", GetLastError());
    return false;
  }
  memset(&fixed, 0, sizeof(fixed));
  memcpy(&fixed, value, sizeof(fixed));
  if (fixed.dwSignature != 0xFEEF04BDu) {
    error = "file version resource does not carry the VS_FIXEDFILEINFO signature";
    return false;
  }
  return true;
}

static std::string formatFourPartVersion(DWORD ms, DWORD ls) {
  std::ostringstream out;
  out << static_cast<unsigned int>(HIWORD(ms)) << "."
      << static_cast<unsigned int>(LOWORD(ms)) << "."
      << static_cast<unsigned int>(HIWORD(ls)) << "."
      << static_cast<unsigned int>(LOWORD(ls));
  return out.str();
}

static bool fillDllIdentity(HMODULE module, const char *dllName,
                            bool includeProductVersion, DllIdentity &identity,
                            std::string &error) {
  std::wstring widePath;
  std::string modulePath;
  if (!moduleFilePathUtf8(module, widePath, modulePath, error)) {
    return false;
  }
  if (!endsWithIgnoreCase(modulePath, dllName)) {
    error = std::string("loaded module path ") + modulePath +
            " does not end with " + dllName;
    return false;
  }
  VS_FIXEDFILEINFO fixed;
  if (!readFixedFileInfo(widePath, fixed, error)) {
    return false;
  }
  identity.dllName = dllName;
  identity.loadable = true;
  identity.modulePath = modulePath;
  identity.fileVersion =
      formatFourPartVersion(fixed.dwFileVersionMS, fixed.dwFileVersionLS);
  if (includeProductVersion) {
    identity.productVersion =
        formatFourPartVersion(fixed.dwProductVersionMS,
                              fixed.dwProductVersionLS);
  }
  return true;
}

static bool isMissingModuleError(DWORD errorCode) {
  return errorCode == ERROR_MOD_NOT_FOUND ||
         errorCode == ERROR_PATH_NOT_FOUND ||
         errorCode == ERROR_BAD_NETPATH;
}

static HMODULE loadRuntimeModule(const wchar_t *dllName, DWORD &errorCode) {
  SetLastError(0);
  HMODULE module = LoadLibraryW(dllName);
  errorCode = module == NULL ? GetLastError() : 0;
  return module;
}

static bool verifyHostExecutable(std::wstring &widePath,
                                 std::string &processPath,
                                 std::string &error) {
  if (!moduleFilePathUtf8(NULL, widePath, processPath, error)) {
    return false;
  }
  if (!equalsIgnoreCase(pathBasename(processPath), kHostExecutable)) {
    error = "host executable filename " + pathBasename(processPath) +
            " does not match " + kHostExecutable;
    return false;
  }
  return true;
}

static const ExpectedNodeSpec kExpectedTreeNodes[] = {
    {0,
     "root",
     MOUI_A11Y_ROLE_DIALOG,
     "dialog",
     -1,
     kRootChildIndices,
     3,
     "MoUI Sun UIA Probe",
     "",
     0,
     0,
     360,
     140,
     MOUI_A11Y_STATE_ENABLED | MOUI_A11Y_STATE_VISIBLE,
     MOUI_A11Y_TRISTATE_NONE,
     MOUI_A11Y_TRISTATE_NONE,
     1 << MOUI_A11Y_ACTION_FOCUS},
    {1,
     "button.invoke",
     MOUI_A11Y_ROLE_BUTTON,
     "button",
     0,
     NULL,
     0,
     "Activate probe",
     "",
     0,
     0,
     360,
     34,
     MOUI_A11Y_STATE_ENABLED | MOUI_A11Y_STATE_VISIBLE,
     MOUI_A11Y_TRISTATE_NONE,
     MOUI_A11Y_TRISTATE_NONE,
     (1 << MOUI_A11Y_ACTION_PRESS) | (1 << MOUI_A11Y_ACTION_FOCUS)},
    {2,
     "node.toggle",
     MOUI_A11Y_ROLE_TOGGLE,
     "toggle",
     0,
     NULL,
     0,
     "Probe toggle",
     "",
     0,
     40,
     360,
     28,
     MOUI_A11Y_STATE_ENABLED | MOUI_A11Y_STATE_VISIBLE,
     MOUI_A11Y_TRISTATE_FALSE,
     MOUI_A11Y_TRISTATE_NONE,
     (1 << MOUI_A11Y_ACTION_TOGGLE) | (1 << MOUI_A11Y_ACTION_FOCUS)},
    {3,
     "node.value",
     MOUI_A11Y_ROLE_TEXT_FIELD,
     "text_field",
     0,
     NULL,
     0,
     "Probe value",
     "initial",
     0,
     72,
     360,
     28,
     MOUI_A11Y_STATE_ENABLED | MOUI_A11Y_STATE_VISIBLE,
     MOUI_A11Y_TRISTATE_NONE,
     MOUI_A11Y_TRISTATE_NONE,
     (1 << MOUI_A11Y_ACTION_SET_VALUE) | (1 << MOUI_A11Y_ACTION_FOCUS)},
};

static const ExpectedActionSpec kExpectedActions[] = {
    {1, "button.invoke", MOUI_A11Y_ACTION_PRESS, "invoke", false, NULL},
    {1, "node.toggle", MOUI_A11Y_ACTION_TOGGLE, "toggle", false, NULL},
    {1, "node.value", MOUI_A11Y_ACTION_SET_VALUE, "setValue", true,
     "updated"},
};

static const char *const kRootNodeId = "root";
static const char *const kButtonNodeId = "button.invoke";
static const char *const kToggleNodeId = "node.toggle";
static const char *const kValueNodeId = "node.value";

struct NodeSnapshot {
  int32_t index;
  std::string id;
  int32_t roleCode;
  std::string role;
  int32_t parentIndex;
  std::vector<int32_t> childIndices;
  std::string label;
  std::string value;
  double x;
  double y;
  double width;
  double height;
  int32_t stateFlags;
  int32_t checked;
  int32_t expanded;
  int32_t actionMask;
};

struct TreeSnapshot {
  int32_t revision;
  int32_t publishCount;
  int32_t nodeCount;
  std::vector<NodeSnapshot> nodes;
};

struct EngineTreeObservation {
  int32_t revisionBefore;
  int32_t revisionAfter;
  int32_t publishCountBefore;
  int32_t publishCountAfter;
  int32_t nodeCountBefore;
  int32_t nodeCountAfter;
  bool unchanged;
  std::vector<NodeSnapshot> before;
  std::vector<NodeSnapshot> after;
};

struct ActionRecordObservation {
  int32_t index;
  int32_t revision;
  std::string nodeId;
  int32_t action;
  std::string actionName;
  bool hasValue;
  bool valueIsString;
  std::string value;
};

struct ActionQueueObservation {
  int32_t countBefore;
  int32_t countAfter;
  int32_t delta;
  int32_t focusRequestCountBefore;
  int32_t focusRequestCountAfter;
  int32_t focusRequestDelta;
  std::vector<ActionRecordObservation> records;
};

static bool nodeSnapshotFromEngine(const MouiA11yEngine *engine, int32_t index,
                                   NodeSnapshot &snapshot, std::string &error) {
  const MouiA11yNodeView *view = moui_a11y_core_live_node(engine, index);
  if (view == NULL) {
    error = "live engine node " + std::to_string(index) + " is unavailable";
    return false;
  }
  snapshot.index = index;
  snapshot.id = bytesToText(view->id, view->id_len);
  snapshot.roleCode = view->role;
  snapshot.role = moui_a11y_core_role_label(view->role);
  snapshot.parentIndex = view->parent_index;
  snapshot.childIndices.assign(view->child_indices,
                               view->child_indices + view->child_count);
  snapshot.label = bytesToText(view->label, view->label_len);
  snapshot.value = bytesToText(view->value, view->value_len);
  snapshot.x = view->x;
  snapshot.y = view->y;
  snapshot.width = view->width;
  snapshot.height = view->height;
  snapshot.stateFlags = view->state_flags;
  snapshot.checked = view->checked;
  snapshot.expanded = view->expanded;
  snapshot.actionMask = view->action_mask;
  return true;
}

static bool nodeSnapshotsEqual(const NodeSnapshot &left,
                               const NodeSnapshot &right) {
  return left.index == right.index && left.id == right.id &&
         left.roleCode == right.roleCode && left.role == right.role &&
         left.parentIndex == right.parentIndex &&
         left.childIndices == right.childIndices &&
         left.label == right.label && left.value == right.value &&
         jsonBoundsArray(left.x, left.y, left.width, left.height) ==
             jsonBoundsArray(right.x, right.y, right.width, right.height) &&
         left.stateFlags == right.stateFlags && left.checked == right.checked &&
         left.expanded == right.expanded &&
         left.actionMask == right.actionMask;
}

static bool snapshotTree(MouiA11yEngine *engine, TreeSnapshot &snapshot,
                         std::string &error) {
  snapshot.revision = moui_a11y_core_live_revision(engine);
  snapshot.publishCount = moui_a11y_core_publish_count(engine);
  snapshot.nodeCount = moui_a11y_core_live_node_count(engine);
  snapshot.nodes.clear();
  if (snapshot.nodeCount <= 0 || snapshot.nodeCount > MOUI_A11Y_MAX_NODES) {
    error = "engine tree node count is outside the bounded range: " +
            std::to_string(snapshot.nodeCount);
    return false;
  }
  for (int32_t index = 0; index < snapshot.nodeCount; index++) {
    NodeSnapshot node;
    if (!nodeSnapshotFromEngine(engine, index, node, error)) {
      return false;
    }
    snapshot.nodes.push_back(node);
  }
  return true;
}

static bool treeSnapshotsEqual(const TreeSnapshot &before,
                               const TreeSnapshot &after) {
  if (before.revision != after.revision ||
      before.publishCount != after.publishCount ||
      before.nodeCount != after.nodeCount ||
      before.nodes.size() != after.nodes.size()) {
    return false;
  }
  for (size_t index = 0; index < before.nodes.size(); index++) {
    if (!nodeSnapshotsEqual(before.nodes[index], after.nodes[index])) {
      return false;
    }
  }
  return true;
}

static bool nodeSnapshotsMatchExpected(const TreeSnapshot &snapshot,
                                       std::string &error) {
  if (snapshot.nodes.size() != sizeof(kExpectedTreeNodes) /
                                  sizeof(kExpectedTreeNodes[0])) {
    error = "snapshot node count does not match the deterministic tree";
    return false;
  }
  for (size_t index = 0; index < snapshot.nodes.size(); index++) {
    const ExpectedNodeSpec &expected = kExpectedTreeNodes[index];
    const NodeSnapshot &actual = snapshot.nodes[index];
    std::vector<int32_t> expectedChildren;
    if (expected.childIndices != NULL) {
      expectedChildren.assign(expected.childIndices,
                              expected.childIndices + expected.childCount);
    }
    bool boundsEqual =
        std::fabs(actual.x - expected.x) <= 1e-6 &&
        std::fabs(actual.y - expected.y) <= 1e-6 &&
        std::fabs(actual.width - expected.width) <= 1e-6 &&
        std::fabs(actual.height - expected.height) <= 1e-6;
    if (actual.index != expected.index || actual.id != expected.id ||
        actual.roleCode != expected.roleCode || actual.role != expected.role ||
        actual.parentIndex != expected.parentIndex ||
        actual.childIndices != expectedChildren ||
        actual.label != expected.label || actual.value != expected.value ||
        !boundsEqual || actual.stateFlags != expected.stateFlags ||
        actual.checked != expected.checked ||
        actual.expanded != expected.expanded ||
        actual.actionMask != expected.actionMask) {
      error = "engine snapshot node " + std::to_string(index) +
              " does not match the deterministic tree: id=" +
              jsonQuote(actual.id) + ", role=" + jsonQuote(actual.role) +
              ", label=" + jsonQuote(actual.label) + ", value=" +
              jsonQuote(actual.value);
      return false;
    }
  }
  return true;
}

static bool readActionRecord(MouiA11yEngine *engine, int32_t index,
                             ActionRecordObservation &record,
                             std::string &error) {
  int32_t revision = 0;
  const uint8_t *nodeId = NULL;
  int32_t nodeIdLen = 0;
  int32_t action = -1;
  const uint8_t *value = NULL;
  int32_t valueLen = 0;
  int32_t hasValue = 0;
  if (moui_a11y_core_action_request_at(
          engine, index, &revision, &nodeId, &nodeIdLen, &action, &value,
          &valueLen, &hasValue) != 1) {
    error = "engine action queue record " + std::to_string(index) +
            " could not be read";
    return false;
  }
  record.index = index;
  record.revision = revision;
  if (nodeId == NULL && nodeIdLen > 0) {
    error = "engine action queue record " + std::to_string(index) +
            " has a null node id";
    return false;
  }
  record.nodeId = bytesToText(nodeId, nodeIdLen);
  record.action = action;
  record.actionName =
      action >= 0 && action < MOUI_A11Y_ACTION_COUNT
          ? moui_a11y_core_action_name(MOUI_A11Y_PLATFORM_WINDOWS, action)
          : "";
  record.hasValue = hasValue != 0;
  record.valueIsString = record.hasValue && value != NULL;
  record.value = record.valueIsString ? bytesToText(value, valueLen) : "";
  if (record.hasValue && !record.valueIsString) {
    error = "engine action queue record " + std::to_string(index) +
            " has hasValue=true with a null value pointer";
    return false;
  }
  return true;
}

static bool validateActionRecord(const ActionRecordObservation &record,
                                 const ExpectedActionSpec &expected,
                                 std::string &error) {
  const char *expectedValue = expected.hasValue ? expected.value : NULL;
  bool valueMatches =
      !expected.hasValue
          ? record.value == ""
          : record.valueIsString && record.value == expectedValue;
  if (record.revision != expected.revision ||
      record.nodeId != expected.nodeId ||
      record.action != expected.action ||
      record.actionName != expected.actionName ||
      record.hasValue != expected.hasValue || !valueMatches) {
    error = "engine action queue record " + std::to_string(record.index) +
            " does not match expected node/action: revision=" +
            std::to_string(record.revision) + ", nodeId=" +
            jsonQuote(record.nodeId) + ", action=" +
            std::to_string(record.action) + ", actionName=" +
            jsonQuote(record.actionName) + ", hasValue=" +
            jsonBool(record.hasValue) + ", value=" +
            (record.valueIsString ? jsonQuote(record.value) : "null");
    return false;
  }
  return true;
}

static bool seedDeterministicEngine(MouiA11yEngine *engine,
                                    std::string &error) {
  if (engine == NULL) {
    error = "moui_a11y_core_create returned null for the Windows engine";
    return false;
  }
  const int32_t nodeCount =
      static_cast<int32_t>(sizeof(kExpectedTreeNodes) /
                           sizeof(kExpectedTreeNodes[0]));
  int32_t status = moui_a11y_core_publish_begin(engine, 1, nodeCount);
  if (status != MOUI_A11Y_OK) {
    error = "moui_a11y_core_publish_begin returned status " +
            std::to_string(status);
    return false;
  }
  for (size_t index = 0; index < sizeof(kExpectedTreeNodes) /
                                    sizeof(kExpectedTreeNodes[0]);
       index++) {
    const ExpectedNodeSpec &node = kExpectedTreeNodes[index];
    const uint8_t *id = reinterpret_cast<const uint8_t *>(node.id);
    const int32_t idLen = static_cast<int32_t>(strlen(node.id));
    const uint8_t *label = reinterpret_cast<const uint8_t *>(node.label);
    const int32_t labelLen = static_cast<int32_t>(strlen(node.label));
    const uint8_t *description = reinterpret_cast<const uint8_t *>("");
    const uint8_t *value = reinterpret_cast<const uint8_t *>(node.value);
    const int32_t valueLen = static_cast<int32_t>(strlen(node.value));
    status = moui_a11y_core_publish_add_node(
        engine, id, idLen, node.roleCode, label, labelLen, description, 0,
        value, valueLen, node.x, node.y, node.width, node.height,
        node.stateFlags, node.checked, node.expanded, MOUI_A11Y_LIVE_OFF,
        node.actionMask, node.parentIndex);
    if (status != MOUI_A11Y_OK) {
      error = "moui_a11y_core_publish_add_node for " + std::string(node.id) +
              " returned status " + std::to_string(status);
      return false;
    }
  }
  status = moui_a11y_core_publish_commit(engine);
  if (status != MOUI_A11Y_OK) {
    error = "moui_a11y_core_publish_commit returned status " +
            std::to_string(status);
    return false;
  }
  if (moui_a11y_core_live_revision(engine) != 1 ||
      moui_a11y_core_publish_count(engine) != 1 ||
      moui_a11y_core_live_node_count(engine) != nodeCount) {
    error = "seed publish did not produce revision=1, publishCount=1, "
            "nodeCount=" +
            std::to_string(nodeCount);
    return false;
  }
  return true;
}

struct HostProviderObservation {
  bool rootRuntimeIdNull;
  std::string rootRuntimeIdHr;
  bool rootHostRawElementProviderNull;
  std::string rootHostRawElementProviderHr;
  bool buttonHostRawElementProviderNull;
  std::string buttonHostRawElementProviderHr;
  bool toggleHostRawElementProviderNull;
  std::string toggleHostRawElementProviderHr;
  bool valueHostRawElementProviderNull;
  std::string valueHostRawElementProviderHr;
  bool hostWindowCreateObserved;
  bool wmGetObjectObserved;
  bool providerReturnObserved;
  bool providerReturnResultNonZero;
  std::string providerReturnResultHex;
  bool hostHwndAttached;
  bool setFocusCalled;
  bool osFocusDelivered;
};

static bool queryRootRuntimeId(IRawElementProviderSimple *provider,
                               bool &isNull, std::string &hrName,
                               std::string &error) {
  ComRef<IRawElementProviderFragment> fragment;
  if (provider == NULL) {
    error = "provider pointer is null while querying root runtime ID";
    return false;
  }
  HRESULT queryHr = provider->QueryInterface(
      IID_IRawElementProviderFragment,
      reinterpret_cast<void **>(fragment.put()));
  if (queryHr != S_OK || fragment.get() == NULL) {
    hrName = hresultName(queryHr);
    error = "root provider QueryInterface(IRawElementProviderFragment) returned " +
            hrName;
    return false;
  }
  SAFEARRAY *runtimeId = NULL;
  HRESULT hr = fragment.get()->GetRuntimeId(&runtimeId);
  hrName = hresultName(hr);
  isNull = runtimeId == NULL;
  if (runtimeId != NULL) {
    SafeArrayDestroy(runtimeId);
  }
  if (hr != S_OK || !isNull) {
    error = "host root fragment GetRuntimeId returned " + hrName +
            " with runtimeIdNull=" + jsonBool(isNull) +
            "; a top-level hosted root provider must return S_OK with a null runtime ID";
    return false;
  }
  return true;
}

static bool queryHostRawElementProvider(
    IRawElementProviderSimple *provider, bool &isNull, std::string &hrName,
    std::string &error) {
  ComRef<IRawElementProviderSimple> hostRawProvider;
  if (provider == NULL) {
    error = "provider pointer is null while querying host raw provider";
    return false;
  }
  HRESULT hr = provider->get_HostRawElementProvider(hostRawProvider.put());
  hrName = hresultName(hr);
  isNull = hostRawProvider.get() == NULL;
  if (FAILED(hr)) {
    error = "get_HostRawElementProvider returned " + hrName;
    return false;
  }
  return true;
}

static bool queryHostProviderFacts(BridgeGuard &bridge,
                                   IRawElementProviderSimple *rootWrapper,
                                   HostProviderObservation &observation,
                                   std::string &error) {
  if (rootWrapper == NULL) {
    error = "moui_windows_a11y_native_root_provider returned null";
    return false;
  }
  if (!queryRootRuntimeId(rootWrapper, observation.rootRuntimeIdNull,
                          observation.rootRuntimeIdHr, error)) {
    return false;
  }
  uint64_t rootHandle = bridge.get();
  if (!queryHostRawElementProvider(rootWrapper,
                                   observation.rootHostRawElementProviderNull,
                                   observation.rootHostRawElementProviderHr,
                                   error)) {
    return false;
  }
  static const char *const nodeIds[] = {
      "button.invoke", "node.toggle", "node.value"};
  bool *nulls[] = {&observation.buttonHostRawElementProviderNull,
                   &observation.toggleHostRawElementProviderNull,
                   &observation.valueHostRawElementProviderNull};
  std::string *hrs[] = {&observation.buttonHostRawElementProviderHr,
                        &observation.toggleHostRawElementProviderHr,
                        &observation.valueHostRawElementProviderHr};
  for (size_t index = 0; index < 3; index++) {
    ComRef<IRawElementProviderSimple> child;
    IRawElementProviderSimple *childProvider =
        reinterpret_cast<IRawElementProviderSimple *>(
            static_cast<uintptr_t>(moui_windows_a11y_native_provider_for_node(
                rootHandle, reinterpret_cast<const uint8_t *>(nodeIds[index]),
                static_cast<int32_t>(strlen(nodeIds[index])))));
    child.attach(childProvider);
    if (child.get() == NULL) {
      error = "moui_windows_a11y_native_provider_for_node(" +
              std::string(nodeIds[index]) + ") returned null";
      return false;
    }
    if (!queryHostRawElementProvider(child.get(), *nulls[index], *hrs[index],
                                     error)) {
      return false;
    }
  }
  observation.osFocusDelivered = false;
  return true;
}

enum class FlatJsonKind { String, Number, Boolean, Null };

struct FlatJsonValue {
  FlatJsonKind kind;
  std::string stringValue;
  int64_t numberValue;
  bool booleanValue;
};

struct FlatJsonEntry {
  std::string key;
  FlatJsonValue value;
};

struct FlatJsonObject {
  std::vector<FlatJsonEntry> entries;
};

static bool parseJsonString(const std::string &text, size_t &offset,
                            std::string &out, std::string &error) {
  if (offset >= text.size() || text[offset] != '"') {
    error = "expected JSON string opening quote";
    return false;
  }
  offset++;
  out.clear();
  while (offset < text.size()) {
    char ch = text[offset++];
    if (ch == '"') {
      return true;
    }
    if (static_cast<unsigned char>(ch) < 0x20) {
      error = "JSON string contains an unescaped control character";
      return false;
    }
    if (ch != '\\') {
      out.push_back(ch);
      continue;
    }
    if (offset >= text.size()) {
      error = "JSON string ends after an escape introducer";
      return false;
    }
    char escape = text[offset++];
    switch (escape) {
      case '"':
      case '\\':
      case '/':
        out.push_back(escape);
        break;
      case 'b':
        out.push_back('\b');
        break;
      case 'f':
        out.push_back('\f');
        break;
      case 'n':
        out.push_back('\n');
        break;
      case 'r':
        out.push_back('\r');
        break;
      case 't':
        out.push_back('\t');
        break;
      case 'u': {
        if (offset + 4 > text.size()) {
          error = "JSON unicode escape has fewer than four hex digits";
          return false;
        }
        unsigned int codePoint = 0;
        for (int index = 0; index < 4; index++) {
          char digit = text[offset++];
          unsigned int value = 0;
          if (digit >= '0' && digit <= '9') {
            value = static_cast<unsigned int>(digit - '0');
          } else if (digit >= 'a' && digit <= 'f') {
            value = static_cast<unsigned int>(digit - 'a' + 10);
          } else if (digit >= 'A' && digit <= 'F') {
            value = static_cast<unsigned int>(digit - 'A' + 10);
          } else {
            error = "JSON unicode escape contains a non-hex digit";
            return false;
          }
          codePoint = (codePoint << 4) | value;
        }
        if (codePoint > 0x7f) {
          error = "bounded client IPC strings do not accept non-ASCII escapes";
          return false;
        }
        out.push_back(static_cast<char>(codePoint));
        break;
      }
      default:
        error = "JSON string contains an unsupported escape sequence";
        return false;
    }
  }
  error = "JSON string is missing its closing quote";
  return false;
}

static bool parseFlatJsonObject(const std::string &text, FlatJsonObject &object,
                                std::string &error) {
  object.entries.clear();
  size_t offset = 0;
  if (!text.empty() && text[0] == '\xEF' && text.size() >= 3 &&
      text[1] == '\xBB' && text[2] == '\xBF') {
    offset = 3;
  }
  if (offset >= text.size() || text[offset] != '{') {
    error = "client IPC text must begin with a JSON object";
    return false;
  }
  offset++;
  auto skipWhitespace = [&]() {
    while (offset < text.size() &&
           (text[offset] == ' ' || text[offset] == '\t' ||
            text[offset] == '\r' || text[offset] == '\n')) {
      offset++;
    }
  };
  skipWhitespace();
  if (offset < text.size() && text[offset] == '}') {
    offset++;
    skipWhitespace();
    if (offset != text.size()) {
      error = "client IPC JSON has trailing content";
      return false;
    }
    return true;
  }
  while (offset < text.size()) {
    std::string key;
    if (!parseJsonString(text, offset, key, error)) {
      error = "client IPC key parse failed: " + error;
      return false;
    }
    skipWhitespace();
    if (offset >= text.size() || text[offset] != ':') {
      error = "client IPC key is not followed by a colon";
      return false;
    }
    offset++;
    skipWhitespace();
    FlatJsonValue value;
    value.numberValue = 0;
    value.booleanValue = false;
    if (offset < text.size() && text[offset] == '"') {
      value.kind = FlatJsonKind::String;
      if (!parseJsonString(text, offset, value.stringValue, error)) {
        error = "client IPC value parse failed: " + error;
        return false;
      }
    } else if (offset < text.size() &&
               (text[offset] == '-' || (text[offset] >= '0' &&
                                        text[offset] <= '9'))) {
      value.kind = FlatJsonKind::Number;
      size_t begin = offset;
      if (text[offset] == '-') {
        offset++;
      }
      if (offset >= text.size() || text[offset] < '0' ||
          text[offset] > '9') {
        error = "client IPC number is not a decimal integer";
        return false;
      }
      uint64_t magnitude = 0;
      bool negative = text[begin] == '-';
      while (offset < text.size() && text[offset] >= '0' &&
             text[offset] <= '9') {
        uint64_t digit = static_cast<uint64_t>(text[offset] - '0');
        if (magnitude >
            (0x7fffffffffffffffULL - digit +
             (negative ? 1ULL : 0ULL)) /
                10ULL) {
          error = "client IPC integer overflows signed 64-bit range";
          return false;
        }
        magnitude = magnitude * 10ULL + digit;
        offset++;
      }
      if (offset < text.size() &&
          (text[offset] == '.' || text[offset] == 'e' ||
           text[offset] == 'E')) {
        error = "client IPC numeric fields must be integers";
        return false;
      }
      value.numberValue =
          negative ? -static_cast<int64_t>(magnitude)
                   : static_cast<int64_t>(magnitude);
    } else if (text.compare(offset, 4, "true") == 0) {
      value.kind = FlatJsonKind::Boolean;
      value.booleanValue = true;
      offset += 4;
    } else if (text.compare(offset, 5, "false") == 0) {
      value.kind = FlatJsonKind::Boolean;
      value.booleanValue = false;
      offset += 5;
    } else if (text.compare(offset, 4, "null") == 0) {
      value.kind = FlatJsonKind::Null;
      offset += 4;
    } else {
      error = "client IPC value is not a bounded string, integer, boolean, or null";
      return false;
    }
    object.entries.push_back({key, value});
    skipWhitespace();
    if (offset >= text.size()) {
      error = "client IPC JSON object is missing its closing brace";
      return false;
    }
    if (text[offset] == ',') {
      offset++;
      skipWhitespace();
      continue;
    }
    if (text[offset] == '}') {
      offset++;
      skipWhitespace();
      if (offset != text.size()) {
        error = "client IPC JSON has trailing content";
        return false;
      }
      return true;
    }
    error = "client IPC JSON object contains an unexpected separator";
    return false;
  }
  error = "client IPC JSON object is missing its closing brace";
  return false;
}

static const FlatJsonEntry *findFlatJsonEntry(const FlatJsonObject &object,
                                               const char *key) {
  for (const FlatJsonEntry &entry : object.entries) {
    if (entry.key == key) {
      return &entry;
    }
  }
  return NULL;
}

static bool validateFlatJsonKeys(const FlatJsonObject &object,
                                 std::string &error) {
  for (size_t index = 0; index < object.entries.size(); index++) {
    bool known = false;
    for (const char *key : kClientIpcKeys) {
      if (object.entries[index].key == key) {
        known = true;
        break;
      }
    }
    if (!known) {
      error = "client IPC contains an unexpected key: " +
              jsonQuote(object.entries[index].key);
      return false;
    }
    for (size_t prior = 0; prior < index; prior++) {
      if (object.entries[prior].key == object.entries[index].key) {
        error = "client IPC contains a duplicate key: " +
                jsonQuote(object.entries[index].key);
        return false;
      }
    }
  }
  for (const char *key : kClientIpcKeys) {
    if (findFlatJsonEntry(object, key) == NULL) {
      error = std::string("client IPC is missing key: ") + key;
      return false;
    }
  }
  return true;
}

static bool ipcString(const FlatJsonObject &object, const char *key,
                      std::string &value) {
  const FlatJsonEntry *entry = findFlatJsonEntry(object, key);
  if (entry == NULL || entry->value.kind != FlatJsonKind::String) {
    return false;
  }
  value = entry->value.stringValue;
  return true;
}

static bool ipcNullableString(const FlatJsonObject &object, const char *key,
                              std::string &value, bool &isNull) {
  const FlatJsonEntry *entry = findFlatJsonEntry(object, key);
  if (entry == NULL) {
    return false;
  }
  if (entry->value.kind == FlatJsonKind::Null) {
    value.clear();
    isNull = true;
    return true;
  }
  if (entry->value.kind != FlatJsonKind::String) {
    return false;
  }
  value = entry->value.stringValue;
  isNull = false;
  return true;
}

static bool ipcBool(const FlatJsonObject &object, const char *key,
                    bool &value) {
  const FlatJsonEntry *entry = findFlatJsonEntry(object, key);
  if (entry == NULL || entry->value.kind != FlatJsonKind::Boolean) {
    return false;
  }
  value = entry->value.booleanValue;
  return true;
}

static bool ipcInt(const FlatJsonObject &object, const char *key,
                   int64_t &value) {
  const FlatJsonEntry *entry = findFlatJsonEntry(object, key);
  if (entry == NULL || entry->value.kind != FlatJsonKind::Number) {
    return false;
  }
  value = entry->value.numberValue;
  return true;
}

static bool expectIpcString(const FlatJsonObject &object, const char *key,
                            const char *expected, std::string &error) {
  std::string actual;
  if (!ipcString(object, key, actual)) {
    error = std::string("client IPC ") + key + " must be a string";
    return false;
  }
  if (actual != expected) {
    error = std::string("client IPC ") + key + " is " + jsonQuote(actual) +
            ", expected " + jsonQuote(expected);
    return false;
  }
  return true;
}

static bool expectIpcBool(const FlatJsonObject &object, const char *key,
                          bool expected, std::string &error) {
  bool actual = false;
  if (!ipcBool(object, key, actual)) {
    error = std::string("client IPC ") + key + " must be a boolean";
    return false;
  }
  if (actual != expected) {
    error = std::string("client IPC ") + key + " is " +
            jsonBool(actual) + ", expected " + jsonBool(expected);
    return false;
  }
  return true;
}

static bool expectIpcInt(const FlatJsonObject &object, const char *key,
                         int64_t expected, std::string &error) {
  int64_t actual = 0;
  if (!ipcInt(object, key, actual)) {
    error = std::string("client IPC ") + key + " must be an integer";
    return false;
  }
  if (actual != expected) {
    error = std::string("client IPC ") + key + " is " +
            std::to_string(actual) + ", expected " +
            std::to_string(expected);
    return false;
  }
  return true;
}

enum class IpcScalarKind { String, Number, Boolean, Null };

struct ExpectedIpcScalar {
  const char *key;
  IpcScalarKind kind;
  const char *stringValue;
  int64_t numberValue;
  bool booleanValue;
};

static bool expectIpcScalar(const FlatJsonObject &object,
                            const ExpectedIpcScalar &expected,
                            std::string &error) {
  switch (expected.kind) {
    case IpcScalarKind::String:
      return expectIpcString(object, expected.key, expected.stringValue,
                             error);
    case IpcScalarKind::Number:
      return expectIpcInt(object, expected.key, expected.numberValue, error);
    case IpcScalarKind::Boolean:
      return expectIpcBool(object, expected.key, expected.booleanValue,
                           error);
    case IpcScalarKind::Null: {
      const FlatJsonEntry *entry =
          findFlatJsonEntry(object, expected.key);
      if (entry == NULL || entry->value.kind != FlatJsonKind::Null) {
        error = std::string("client IPC ") + expected.key +
                " must be null";
        return false;
      }
      return true;
    }
  }
  error = "unsupported expected client IPC scalar kind";
  return false;
}

static bool expectIpcScalarTable(const FlatJsonObject &object,
                                 const ExpectedIpcScalar *expected,
                                 size_t count, std::string &error) {
  for (size_t index = 0; index < count; index++) {
    if (!expectIpcScalar(object, expected[index], error)) {
      return false;
    }
  }
  return true;
}

static bool validateClientIpcAttachmentSkip(
    const FlatJsonObject &object, std::string &elementFromHandleHr,
    std::string &error) {
  static const char *const kNullObservationKeys[] = {
      "rootName",
      "rootAutomationId",
      "rootControlType",
      "rootEnabled",
      "rootFocusable",
      "rootLeft",
      "rootTop",
      "rootWidth",
      "rootHeight",
      "rootPropertyGetHr",
      "rootBoundsHr",
      "buttonName",
      "buttonAutomationId",
      "buttonControlType",
      "buttonEnabled",
      "buttonFocusable",
      "buttonLeft",
      "buttonTop",
      "buttonWidth",
      "buttonHeight",
      "buttonPropertyGetHr",
      "buttonBoundsHr",
      "toggleName",
      "toggleAutomationId",
      "toggleControlType",
      "toggleEnabled",
      "toggleFocusable",
      "toggleLeft",
      "toggleTop",
      "toggleWidth",
      "toggleHeight",
      "togglePropertyGetHr",
      "toggleBoundsHr",
      "valueName",
      "valueAutomationId",
      "valueControlType",
      "valueEnabled",
      "valueFocusable",
      "valueLeft",
      "valueTop",
      "valueWidth",
      "valueHeight",
      "valuePropertyGetHr",
      "valueBoundsHr",
      "navigationWalkerHr",
      "rootFirstChildHr",
      "rootFirstChildAutomationId",
      "buttonNextSiblingHr",
      "buttonNextSiblingAutomationId",
      "toggleNextSiblingHr",
      "toggleNextSiblingAutomationId",
      "toggleParentHr",
      "toggleParentAutomationId",
      "valueNextSiblingHr",
      "valueNextSiblingAutomationId",
      "invokePatternId",
      "invokeGetPatternHr",
      "invokePatternReturned",
      "invokeHr",
      "invoked",
      "rootInvokeGetPatternHr",
      "rootInvokePatternReturned",
      "togglePatternId",
      "toggleGetPatternHr",
      "togglePatternReturned",
      "toggleStateBefore",
      "toggleStateBeforeHr",
      "toggleHr",
      "toggled",
      "toggleStateAfter",
      "toggleStateAfterHr",
      "valuePatternId",
      "valueGetPatternHr",
      "valuePatternReturned",
      "valueBefore",
      "valueBeforeHr",
      "setValueHr",
      "setValueCalled",
      "requestedValue",
      "valueAfter",
      "valueAfterHr",
  };
  if (!ipcString(object, "elementFromHandleHr", elementFromHandleHr)) {
    error = "client IPC elementFromHandleHr must be a string for a skip";
    return false;
  }
  if (!isAllowedClientAttachmentSkipHr(elementFromHandleHr)) {
    error = "client IPC elementFromHandleHr is not an allowed attachment-skip HRESULT: " +
            elementFromHandleHr;
    return false;
  }
  std::string expectedReason =
      clientAttachmentSkipReason(elementFromHandleHr);
  if (!expectIpcString(object, "status", kClientIpcStatusSkipped, error) ||
      !expectIpcString(object, "stage", kClientAttachmentStage, error) ||
      !expectIpcString(object, "reason", expectedReason.c_str(), error) ||
      !expectIpcBool(object, "elementReturned", false, error) ||
      !expectIpcBool(object, "enumerationAttempted", true, error)) {
    return false;
  }
  for (const char *key : kNullObservationKeys) {
    const FlatJsonEntry *entry = findFlatJsonEntry(object, key);
    if (entry == NULL || entry->value.kind != FlatJsonKind::Null) {
      error = std::string("client IPC attachment-skip field ") + key +
              " must be null";
      return false;
    }
  }
  return true;
}

static bool validateClientIpcPassed(const FlatJsonObject &object,
                                    std::string &error) {
  static const ExpectedIpcScalar kExpected[] = {
      {"ipcVersion", IpcScalarKind::Number, NULL, 1, false},
      {"clientExecutable", IpcScalarKind::String, kClientExecutable, 0,
       false},
      {"serverExecutable", IpcScalarKind::String, kHostExecutable, 0, false},
      {"clientDistinctFromServerProcess", IpcScalarKind::Boolean, NULL, 0,
       true},
      {"clientApi", IpcScalarKind::String, kClientAttachmentApi, 0, false},
      {"retainedProviderPointerCalls", IpcScalarKind::Boolean, NULL, 0,
       false},
      {"serverProcessReused", IpcScalarKind::Boolean, NULL, 0, false},
      {"comApartment", IpcScalarKind::String, "STA", 0, false},
      {"coInitializeExResult", IpcScalarKind::String, "S_OK", 0, false},
      {"coCreateUiaResult", IpcScalarKind::String, "S_OK", 0, false},
      {"status", IpcScalarKind::String, kClientIpcStatusPassed, 0, false},
      {"stage", IpcScalarKind::Null, NULL, 0, false},
      {"reason", IpcScalarKind::String, kClientPassedReason, 0, false},
      {"elementFromHandleHr", IpcScalarKind::String, "S_OK", 0, false},
      {"elementReturned", IpcScalarKind::Boolean, NULL, 0, true},
      {"enumerationAttempted", IpcScalarKind::Boolean, NULL, 0, true},
      {"autoSetFocusQueryHr", IpcScalarKind::String, "S_OK", 0, false},
      {"autoSetFocusBeforeHr", IpcScalarKind::String, "S_OK", 0, false},
      {"autoSetFocusBeforeEnabled", IpcScalarKind::Boolean, NULL, 0, true},
      {"autoSetFocusDisableHr", IpcScalarKind::String, "S_OK", 0, false},
      {"autoSetFocusAfterHr", IpcScalarKind::String, "S_OK", 0, false},
      {"autoSetFocusAfterEnabled", IpcScalarKind::Boolean, NULL, 0, false},
      {"explicitSetFocusCalled", IpcScalarKind::Boolean, NULL, 0, false},
      {"rootName", IpcScalarKind::String, kRootName, 0, false},
      {"rootAutomationId", IpcScalarKind::String, kRootAutomationId, 0,
       false},
      {"rootControlType", IpcScalarKind::Number, NULL, kRootControlType,
       false},
      {"rootEnabled", IpcScalarKind::Boolean, NULL, 0, true},
      {"rootFocusable", IpcScalarKind::Boolean, NULL, 0, true},
      {"rootLeft", IpcScalarKind::Number, NULL, 0, false},
      {"rootTop", IpcScalarKind::Number, NULL, 0, false},
      {"rootWidth", IpcScalarKind::Number, NULL, 360, false},
      {"rootHeight", IpcScalarKind::Number, NULL, 140, false},
      {"rootPropertyGetHr", IpcScalarKind::String, "S_OK", 0, false},
      {"rootBoundsHr", IpcScalarKind::String, "S_OK", 0, false},
      {"buttonName", IpcScalarKind::String, kButtonName, 0, false},
      {"buttonAutomationId", IpcScalarKind::String, kButtonAutomationId, 0,
       false},
      {"buttonControlType", IpcScalarKind::Number, NULL, kButtonControlType,
       false},
      {"buttonEnabled", IpcScalarKind::Boolean, NULL, 0, true},
      {"buttonFocusable", IpcScalarKind::Boolean, NULL, 0, true},
      {"buttonLeft", IpcScalarKind::Number, NULL, 0, false},
      {"buttonTop", IpcScalarKind::Number, NULL, 0, false},
      {"buttonWidth", IpcScalarKind::Number, NULL, 360, false},
      {"buttonHeight", IpcScalarKind::Number, NULL, 34, false},
      {"buttonPropertyGetHr", IpcScalarKind::String, "S_OK", 0, false},
      {"buttonBoundsHr", IpcScalarKind::String, "S_OK", 0, false},
      {"toggleName", IpcScalarKind::String, kToggleName, 0, false},
      {"toggleAutomationId", IpcScalarKind::String, kToggleAutomationId, 0,
       false},
      {"toggleControlType", IpcScalarKind::Number, NULL, kToggleControlType,
       false},
      {"toggleEnabled", IpcScalarKind::Boolean, NULL, 0, true},
      {"toggleFocusable", IpcScalarKind::Boolean, NULL, 0, true},
      {"toggleLeft", IpcScalarKind::Number, NULL, 0, false},
      {"toggleTop", IpcScalarKind::Number, NULL, 40, false},
      {"toggleWidth", IpcScalarKind::Number, NULL, 360, false},
      {"toggleHeight", IpcScalarKind::Number, NULL, 28, false},
      {"togglePropertyGetHr", IpcScalarKind::String, "S_OK", 0, false},
      {"toggleBoundsHr", IpcScalarKind::String, "S_OK", 0, false},
      {"valueName", IpcScalarKind::String, kValueName, 0, false},
      {"valueAutomationId", IpcScalarKind::String, kValueAutomationId, 0,
       false},
      {"valueControlType", IpcScalarKind::Number, NULL, kValueControlType,
       false},
      {"valueEnabled", IpcScalarKind::Boolean, NULL, 0, true},
      {"valueFocusable", IpcScalarKind::Boolean, NULL, 0, true},
      {"valueLeft", IpcScalarKind::Number, NULL, 0, false},
      {"valueTop", IpcScalarKind::Number, NULL, 72, false},
      {"valueWidth", IpcScalarKind::Number, NULL, 360, false},
      {"valueHeight", IpcScalarKind::Number, NULL, 28, false},
      {"valuePropertyGetHr", IpcScalarKind::String, "S_OK", 0, false},
      {"valueBoundsHr", IpcScalarKind::String, "S_OK", 0, false},
      {"navigationWalkerHr", IpcScalarKind::String, "S_OK", 0, false},
      {"rootFirstChildHr", IpcScalarKind::String, "S_OK", 0, false},
      {"rootFirstChildAutomationId", IpcScalarKind::String, kButtonNodeId,
       0, false},
      {"buttonNextSiblingHr", IpcScalarKind::String, "S_OK", 0, false},
      {"buttonNextSiblingAutomationId", IpcScalarKind::String,
       kToggleNodeId, 0, false},
      {"toggleNextSiblingHr", IpcScalarKind::String, "S_OK", 0, false},
      {"toggleNextSiblingAutomationId", IpcScalarKind::String, kValueNodeId,
       0, false},
      {"toggleParentHr", IpcScalarKind::String, "S_OK", 0, false},
      {"toggleParentAutomationId", IpcScalarKind::String, kRootNodeId, 0,
       false},
      {"valueNextSiblingHr", IpcScalarKind::String, "S_OK", 0, false},
      {"valueNextSiblingAutomationId", IpcScalarKind::Null, NULL, 0, false},
      {"invokePatternId", IpcScalarKind::Number, NULL, kInvokePatternId,
       false},
      {"invokeGetPatternHr", IpcScalarKind::String, "S_OK", 0, false},
      {"invokePatternReturned", IpcScalarKind::Boolean, NULL, 0, true},
      {"invokeHr", IpcScalarKind::String, "S_OK", 0, false},
      {"invoked", IpcScalarKind::Boolean, NULL, 0, true},
      {"rootInvokePatternReturned", IpcScalarKind::Boolean, NULL, 0, false},
      {"togglePatternId", IpcScalarKind::Number, NULL, kTogglePatternId,
       false},
      {"toggleGetPatternHr", IpcScalarKind::String, "S_OK", 0, false},
      {"togglePatternReturned", IpcScalarKind::Boolean, NULL, 0, true},
      {"toggleStateBefore", IpcScalarKind::String, "Off", 0, false},
      {"toggleStateBeforeHr", IpcScalarKind::String, "S_OK", 0, false},
      {"toggleHr", IpcScalarKind::String, "S_OK", 0, false},
      {"toggled", IpcScalarKind::Boolean, NULL, 0, true},
      {"toggleStateAfter", IpcScalarKind::String, "Off", 0, false},
      {"toggleStateAfterHr", IpcScalarKind::String, "S_OK", 0, false},
      {"valuePatternId", IpcScalarKind::Number, NULL, kValuePatternId,
       false},
      {"valueGetPatternHr", IpcScalarKind::String, "S_OK", 0, false},
      {"valuePatternReturned", IpcScalarKind::Boolean, NULL, 0, true},
      {"valueBefore", IpcScalarKind::String, "initial", 0, false},
      {"valueBeforeHr", IpcScalarKind::String, "S_OK", 0, false},
      {"setValueHr", IpcScalarKind::String, "S_OK", 0, false},
      {"setValueCalled", IpcScalarKind::Boolean, NULL, 0, true},
      {"requestedValue", IpcScalarKind::String, "updated", 0, false},
      {"valueAfter", IpcScalarKind::String, "initial", 0, false},
      {"valueAfterHr", IpcScalarKind::String, "S_OK", 0, false},
  };
  if (!expectIpcScalarTable(object, kExpected,
                            sizeof(kExpected) / sizeof(kExpected[0]),
                            error)) {
    return false;
  }
  std::string rootInvokeHr;
  bool rootInvokeHrNull = false;
  if (!ipcNullableString(object, "rootInvokeGetPatternHr", rootInvokeHr,
                         rootInvokeHrNull) ||
      rootInvokeHrNull ||
      !isAllowedRootPatternDiscoveryHr(rootInvokeHr)) {
    error =
        "client IPC rootInvokeGetPatternHr must be S_OK, S_FALSE, or UIA_E_NOTSUPPORTED";
    return false;
  }
  return true;
}

static std::string flatJsonValueJson(const FlatJsonValue &value) {
  switch (value.kind) {
    case FlatJsonKind::String:
      return jsonQuote(value.stringValue);
    case FlatJsonKind::Number:
      return std::to_string(value.numberValue);
    case FlatJsonKind::Boolean:
      return jsonBool(value.booleanValue);
    case FlatJsonKind::Null:
      return "null";
  }
  return "null";
}

static std::string flatJsonObjectJson(const FlatJsonObject &object) {
  std::ostringstream out;
  out << "{";
  for (size_t index = 0; index < object.entries.size(); index++) {
    if (index > 0) {
      out << ",";
    }
    out << jsonQuote(object.entries[index].key) << ":"
        << flatJsonValueJson(object.entries[index].value);
  }
  out << "}";
  return out.str();
}

static bool validateClientIpcBasics(
    const FlatJsonObject &object, uint32_t expectedServerPid,
    uint32_t expectedClientPid, HWND expectedHwnd, std::string &error) {
  if (!validateFlatJsonKeys(object, error)) {
    return false;
  }
  if (!expectIpcInt(object, "ipcVersion", 1, error) ||
      !expectIpcString(object, "clientExecutable", kClientExecutable,
                       error) ||
      !expectIpcString(object, "serverExecutable", kHostExecutable,
                       error) ||
      !expectIpcBool(object, "clientDistinctFromServerProcess", true,
                     error) ||
      !expectIpcString(object, "clientApi", kClientAttachmentApi, error) ||
      !expectIpcBool(object, "retainedProviderPointerCalls", false,
                     error) ||
      !expectIpcBool(object, "serverProcessReused", false, error) ||
      !expectIpcString(object, "comApartment", "STA", error) ||
      !expectIpcString(object, "coInitializeExResult", "S_OK", error) ||
      !expectIpcString(object, "coCreateUiaResult", "S_OK", error) ||
      !expectIpcBool(object, "enumerationAttempted", true, error) ||
      !expectIpcString(object, "autoSetFocusQueryHr", "S_OK", error) ||
      !expectIpcString(object, "autoSetFocusBeforeHr", "S_OK", error) ||
      !expectIpcBool(object, "autoSetFocusBeforeEnabled", true, error) ||
      !expectIpcString(object, "autoSetFocusDisableHr", "S_OK", error) ||
      !expectIpcString(object, "autoSetFocusAfterHr", "S_OK", error) ||
      !expectIpcBool(object, "autoSetFocusAfterEnabled", false, error) ||
      !expectIpcBool(object, "explicitSetFocusCalled", false, error)) {
    return false;
  }

  int64_t clientPid = 0;
  int64_t serverPid = 0;
  if (!ipcInt(object, "clientProcessId", clientPid) ||
      !ipcInt(object, "serverProcessId", serverPid) ||
      clientPid <= 0 || clientPid > 0xffffffffLL ||
      serverPid <= 0 || serverPid > 0xffffffffLL) {
    error = "client IPC process IDs must be positive 32-bit integers";
    return false;
  }
  if (clientPid == serverPid) {
    error = "client IPC reported the same server and client process ID: " +
            std::to_string(clientPid);
    return false;
  }
  if (serverPid != static_cast<int64_t>(expectedServerPid)) {
    error = "client IPC serverProcessId " + std::to_string(serverPid) +
            " does not match host PID " +
            std::to_string(expectedServerPid);
    return false;
  }
  if (clientPid != static_cast<int64_t>(expectedClientPid)) {
    error = "client IPC clientProcessId " + std::to_string(clientPid) +
            " does not match launched client PID " +
            std::to_string(expectedClientPid);
    return false;
  }

  std::string hwndDecimal;
  std::string hwndHex;
  uint64_t hwndFromDecimal = 0;
  uint64_t hwndFromHex = 0;
  uint64_t actualHwnd = static_cast<uint64_t>(
      reinterpret_cast<uintptr_t>(expectedHwnd));
  if (!ipcString(object, "hostHwndDecimal", hwndDecimal) ||
      !ipcString(object, "hostHwndHex", hwndHex) ||
      !parseCanonicalDecimal(hwndDecimal, hwndFromDecimal) ||
      !parseCanonicalUint64Hex16(hwndHex, hwndFromHex) ||
      hwndFromDecimal != hwndFromHex) {
    error = "client IPC host HWND fields must be canonical, matching decimal and 16-digit lowercase hex strings";
    return false;
  }
  if (hwndFromDecimal != actualHwnd) {
    error = "client IPC host HWND " + hwndDecimal +
            " does not match host HWND " + uint64ToDecimal(actualHwnd);
    return false;
  }
  if (hwndDecimal != uint64ToDecimal(actualHwnd) ||
      hwndHex != uint64ToCanonicalHex16(actualHwnd)) {
    error = "client IPC host HWND strings must equal the canonical host HWND representation";
    return false;
  }
  return true;
}

class HostRootWrapper;
class HostChildWrapper;

static IRawElementProviderFragment *wrapHostChildProvider(
    IRawElementProviderFragment *ownedTarget, HostRootWrapper *hostRoot);

class HostRootWrapper : public IRawElementProviderFragmentRoot,
                        public IRawElementProviderFragment,
                        public IRawElementProviderSimple {
 public:
  explicit HostRootWrapper(IRawElementProviderSimple *ownedRootProvider)
      : refCount(1),
        hwnd(NULL),
        setFocusCalled(false),
        queryInterfaceOk(false) {
    underlyingSimple.attach(ownedRootProvider);
    if (underlyingSimple.get() == NULL) {
      return;
    }
    HRESULT fragmentHr = underlyingSimple.get()->QueryInterface(
        IID_IRawElementProviderFragment,
        reinterpret_cast<void **>(underlyingFragment.put()));
    HRESULT rootHr = underlyingSimple.get()->QueryInterface(
        IID_IRawElementProviderFragmentRoot,
        reinterpret_cast<void **>(underlyingFragmentRoot.put()));
    queryInterfaceOk =
        fragmentHr == S_OK && underlyingFragment.get() != NULL &&
        rootHr == S_OK && underlyingFragmentRoot.get() != NULL;
  }

  virtual ~HostRootWrapper() {
    underlyingFragmentRoot.reset();
    underlyingFragment.reset();
    underlyingSimple.reset();
  }

  bool valid() const { return queryInterfaceOk; }
  void SetHwnd(HWND value) { hwnd = value; }
  HWND GetHwnd() const { return hwnd; }
  bool WasSetFocusCalled() const { return setFocusCalled; }
  void NoteSetFocusCalled() { setFocusCalled = true; }
  ULONG CurrentRefCount() {
    return static_cast<ULONG>(InterlockedCompareExchange(&refCount, 0, 0));
  }

  ULONG STDMETHODCALLTYPE AddRef() override {
    return static_cast<ULONG>(InterlockedIncrement(&refCount));
  }

  ULONG STDMETHODCALLTYPE Release() override {
    ULONG remaining = static_cast<ULONG>(InterlockedDecrement(&refCount));
    if (remaining == 0) {
      delete this;
    }
    return remaining;
  }

  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void **ppv) override {
    if (ppv == NULL) {
      return E_POINTER;
    }
    *ppv = NULL;
    if (IsEqualIID(riid, IID_IUnknown)) {
      *ppv = static_cast<IUnknown *>(
          static_cast<IRawElementProviderFragmentRoot *>(this));
    } else if (IsEqualIID(riid, IID_IRawElementProviderSimple)) {
      *ppv = static_cast<IRawElementProviderSimple *>(this);
    } else if (IsEqualIID(riid, IID_IRawElementProviderFragment)) {
      *ppv = static_cast<IRawElementProviderFragment *>(this);
    } else if (IsEqualIID(riid, IID_IRawElementProviderFragmentRoot)) {
      *ppv = static_cast<IRawElementProviderFragmentRoot *>(this);
    } else {
      return E_NOINTERFACE;
    }
    AddRef();
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE
  get_ProviderOptions(ProviderOptions *pRetVal) override {
    if (underlyingSimple.get() == NULL) {
      return E_FAIL;
    }
    return underlyingSimple.get()->get_ProviderOptions(pRetVal);
  }

  HRESULT STDMETHODCALLTYPE GetPatternProvider(PATTERNID patternId,
                                               IUnknown **pRetVal) override {
    if (underlyingSimple.get() == NULL) {
      return E_FAIL;
    }
    return underlyingSimple.get()->GetPatternProvider(patternId, pRetVal);
  }

  HRESULT STDMETHODCALLTYPE GetPropertyValue(PROPERTYID propertyId,
                                             VARIANT *pRetVal) override {
    if (underlyingSimple.get() == NULL) {
      return E_FAIL;
    }
    return underlyingSimple.get()->GetPropertyValue(propertyId, pRetVal);
  }

  HRESULT STDMETHODCALLTYPE get_HostRawElementProvider(
      IRawElementProviderSimple **pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    *pRetVal = NULL;
    if (hwnd == NULL) {
      return E_FAIL;
    }
    return UiaHostProviderFromHwnd(hwnd, pRetVal);
  }

  HRESULT STDMETHODCALLTYPE Navigate(
      NavigateDirection direction,
      IRawElementProviderFragment **pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    *pRetVal = NULL;
    if (underlyingFragment.get() == NULL) {
      return E_FAIL;
    }
    ComRef<IRawElementProviderFragment> underlyingTarget;
    HRESULT hr = underlyingFragment.get()->Navigate(
        direction, underlyingTarget.put());
    if (hr != S_OK || underlyingTarget.get() == NULL) {
      return hr;
    }
    IRawElementProviderFragment *ownedTarget = underlyingTarget.detach();
    IRawElementProviderFragment *wrapped =
        wrapHostChildProvider(ownedTarget, this);
    if (wrapped == NULL) {
      return E_FAIL;
    }
    *pRetVal = wrapped;
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE GetRuntimeId(SAFEARRAY **pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    *pRetVal = NULL;
    if (underlyingFragment.get() == NULL) {
      return E_FAIL;
    }
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE
  get_BoundingRectangle(UiaRect *pRetVal) override {
    if (underlyingFragment.get() == NULL) {
      return E_FAIL;
    }
    return underlyingFragment.get()->get_BoundingRectangle(pRetVal);
  }

  HRESULT STDMETHODCALLTYPE
  GetEmbeddedFragmentRoots(SAFEARRAY **pRetVal) override {
    if (underlyingFragment.get() == NULL) {
      return E_FAIL;
    }
    return underlyingFragment.get()->GetEmbeddedFragmentRoots(pRetVal);
  }

  HRESULT STDMETHODCALLTYPE SetFocus() override {
    setFocusCalled = true;
    return E_NOTIMPL;
  }

  HRESULT STDMETHODCALLTYPE
  get_FragmentRoot(IRawElementProviderFragmentRoot **pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    *pRetVal = static_cast<IRawElementProviderFragmentRoot *>(this);
    AddRef();
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE ElementProviderFromPoint(
      double x, double y, IRawElementProviderFragment **pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    *pRetVal = NULL;
    if (underlyingFragmentRoot.get() == NULL) {
      return E_FAIL;
    }
    ComRef<IRawElementProviderFragment> underlyingTarget;
    HRESULT hr = underlyingFragmentRoot.get()->ElementProviderFromPoint(
        x, y, underlyingTarget.put());
    if (hr != S_OK || underlyingTarget.get() == NULL) {
      return hr;
    }
    IRawElementProviderFragment *ownedTarget = underlyingTarget.detach();
    IRawElementProviderFragment *wrapped =
        wrapHostChildProvider(ownedTarget, this);
    if (wrapped == NULL) {
      return E_FAIL;
    }
    *pRetVal = wrapped;
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE GetFocus(
      IRawElementProviderFragment **pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    *pRetVal = NULL;
    if (underlyingFragmentRoot.get() == NULL) {
      return E_FAIL;
    }
    ComRef<IRawElementProviderFragment> underlyingTarget;
    HRESULT hr = underlyingFragmentRoot.get()->GetFocus(
        underlyingTarget.put());
    if (hr != S_OK || underlyingTarget.get() == NULL) {
      return hr;
    }
    IRawElementProviderFragment *ownedTarget = underlyingTarget.detach();
    IRawElementProviderFragment *wrapped =
        wrapHostChildProvider(ownedTarget, this);
    if (wrapped == NULL) {
      return E_FAIL;
    }
    *pRetVal = wrapped;
    return S_OK;
  }

 private:
  LONG refCount;
  HWND hwnd;
  bool setFocusCalled;
  bool queryInterfaceOk;
  ComRef<IRawElementProviderSimple> underlyingSimple;
  ComRef<IRawElementProviderFragment> underlyingFragment;
  ComRef<IRawElementProviderFragmentRoot> underlyingFragmentRoot;
};

class HostChildWrapper : public IRawElementProviderFragment,
                         public IRawElementProviderSimple {
 public:
  HostChildWrapper(IRawElementProviderFragment *ownedFragment,
                   HostRootWrapper *hostRootWrapper)
      : refCount(1),
        hostRoot(hostRootWrapper),
        queryInterfaceOk(false) {
    underlyingFragment.attach(ownedFragment);
    if (hostRoot == NULL || underlyingFragment.get() == NULL) {
      return;
    }
    hostRoot->AddRef();
    HRESULT simpleHr = underlyingFragment.get()->QueryInterface(
        IID_IRawElementProviderSimple,
        reinterpret_cast<void **>(underlyingSimple.put()));
    queryInterfaceOk =
        simpleHr == S_OK && underlyingSimple.get() != NULL;
  }

  virtual ~HostChildWrapper() {
    underlyingSimple.reset();
    underlyingFragment.reset();
    if (hostRoot != NULL) {
      hostRoot->Release();
      hostRoot = NULL;
    }
  }

  bool valid() const { return queryInterfaceOk; }

  ULONG STDMETHODCALLTYPE AddRef() override {
    return static_cast<ULONG>(InterlockedIncrement(&refCount));
  }

  ULONG STDMETHODCALLTYPE Release() override {
    ULONG remaining = static_cast<ULONG>(InterlockedDecrement(&refCount));
    if (remaining == 0) {
      delete this;
    }
    return remaining;
  }

  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void **ppv) override {
    if (ppv == NULL) {
      return E_POINTER;
    }
    *ppv = NULL;
    if (IsEqualIID(riid, IID_IUnknown)) {
      *ppv = static_cast<IUnknown *>(
          static_cast<IRawElementProviderFragment *>(this));
    } else if (IsEqualIID(riid, IID_IRawElementProviderSimple)) {
      *ppv = static_cast<IRawElementProviderSimple *>(this);
    } else if (IsEqualIID(riid, IID_IRawElementProviderFragment)) {
      *ppv = static_cast<IRawElementProviderFragment *>(this);
    } else {
      return E_NOINTERFACE;
    }
    AddRef();
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE
  get_ProviderOptions(ProviderOptions *pRetVal) override {
    if (underlyingSimple.get() == NULL) {
      return E_FAIL;
    }
    return underlyingSimple.get()->get_ProviderOptions(pRetVal);
  }

  HRESULT STDMETHODCALLTYPE GetPatternProvider(PATTERNID patternId,
                                               IUnknown **pRetVal) override {
    if (underlyingSimple.get() == NULL) {
      return E_FAIL;
    }
    return underlyingSimple.get()->GetPatternProvider(patternId, pRetVal);
  }

  HRESULT STDMETHODCALLTYPE GetPropertyValue(PROPERTYID propertyId,
                                             VARIANT *pRetVal) override {
    if (underlyingSimple.get() == NULL) {
      return E_FAIL;
    }
    return underlyingSimple.get()->GetPropertyValue(propertyId, pRetVal);
  }

  HRESULT STDMETHODCALLTYPE get_HostRawElementProvider(
      IRawElementProviderSimple **pRetVal) override {
    if (underlyingSimple.get() == NULL) {
      return E_FAIL;
    }
    return underlyingSimple.get()->get_HostRawElementProvider(pRetVal);
  }

  HRESULT STDMETHODCALLTYPE Navigate(
      NavigateDirection direction,
      IRawElementProviderFragment **pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    *pRetVal = NULL;
    if (underlyingFragment.get() == NULL || hostRoot == NULL) {
      return E_FAIL;
    }
    ComRef<IRawElementProviderFragment> underlyingTarget;
    HRESULT hr = underlyingFragment.get()->Navigate(
        direction, underlyingTarget.put());
    if (hr != S_OK || underlyingTarget.get() == NULL) {
      return hr;
    }
    if (direction == NavigateDirection_Parent) {
      underlyingTarget.reset();
      hostRoot->AddRef();
      *pRetVal = static_cast<IRawElementProviderFragment *>(hostRoot);
      return S_OK;
    }
    IRawElementProviderFragment *ownedTarget = underlyingTarget.detach();
    IRawElementProviderFragment *wrapped =
        wrapHostChildProvider(ownedTarget, hostRoot);
    if (wrapped == NULL) {
      return E_FAIL;
    }
    *pRetVal = wrapped;
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE GetRuntimeId(SAFEARRAY **pRetVal) override {
    if (underlyingFragment.get() == NULL) {
      return E_FAIL;
    }
    return underlyingFragment.get()->GetRuntimeId(pRetVal);
  }

  HRESULT STDMETHODCALLTYPE
  get_BoundingRectangle(UiaRect *pRetVal) override {
    if (underlyingFragment.get() == NULL) {
      return E_FAIL;
    }
    return underlyingFragment.get()->get_BoundingRectangle(pRetVal);
  }

  HRESULT STDMETHODCALLTYPE
  GetEmbeddedFragmentRoots(SAFEARRAY **pRetVal) override {
    if (underlyingFragment.get() == NULL) {
      return E_FAIL;
    }
    return underlyingFragment.get()->GetEmbeddedFragmentRoots(pRetVal);
  }

  HRESULT STDMETHODCALLTYPE SetFocus() override {
    if (hostRoot != NULL) {
      hostRoot->NoteSetFocusCalled();
    }
    return E_NOTIMPL;
  }

  HRESULT STDMETHODCALLTYPE
  get_FragmentRoot(IRawElementProviderFragmentRoot **pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    *pRetVal = NULL;
    if (hostRoot == NULL) {
      return E_FAIL;
    }
    *pRetVal = static_cast<IRawElementProviderFragmentRoot *>(hostRoot);
    hostRoot->AddRef();
    return S_OK;
  }

 private:
  LONG refCount;
  HostRootWrapper *hostRoot;
  bool queryInterfaceOk;
  ComRef<IRawElementProviderSimple> underlyingSimple;
  ComRef<IRawElementProviderFragment> underlyingFragment;
};

static IRawElementProviderFragment *wrapHostChildProvider(
    IRawElementProviderFragment *ownedTarget, HostRootWrapper *hostRoot) {
  if (ownedTarget == NULL) {
    return NULL;
  }
  HostChildWrapper *wrapper =
      new (std::nothrow) HostChildWrapper(ownedTarget, hostRoot);
  if (wrapper == NULL) {
    ownedTarget->Release();
    return NULL;
  }
  if (!wrapper->valid()) {
    wrapper->Release();
    return NULL;
  }
  return static_cast<IRawElementProviderFragment *>(wrapper);
}

static const ULONGLONG kWrapperReleaseWaitBudgetMs = 5000ULL;

static bool waitForWrapperProviderReferencesRelease(
    HostRootWrapper *wrapper, bool &timedOut) {
  timedOut = false;
  const ULONGLONG deadline = GetTickCount64() + kWrapperReleaseWaitBudgetMs;
  while (wrapper != NULL && wrapper->CurrentRefCount() > 1) {
    if (GetTickCount64() >= deadline) {
      timedOut = true;
      return false;
    }
    MSG message;
    while (PeekMessageW(&message, NULL, 0, 0, PM_REMOVE)) {
      if (message.message == WM_QUIT) {
        continue;
      }
      TranslateMessage(&message);
      DispatchMessageW(&message);
    }
    if (GetTickCount64() >= deadline) {
      timedOut = true;
      return false;
    }
    Sleep(10);
  }
  return true;
}

struct HostWindowContext {
  HostRootWrapper *wrapper;
  HWND hwnd;
  bool hostWindowCreateObserved;
  bool wmGetObjectObserved;
  bool providerReturnObserved;
  std::string providerReturnResultHex;
  bool wmDestroyDetachObserved;
  std::string wmDestroyDetachResultHex;
  explicit HostWindowContext(HostRootWrapper *wrapperHandle)
      : wrapper(wrapperHandle),
        hwnd(NULL),
        hostWindowCreateObserved(false),
        wmGetObjectObserved(false),
        providerReturnObserved(false),
        providerReturnResultHex("0x0000000000000000"),
        wmDestroyDetachObserved(false),
        wmDestroyDetachResultHex("0x0000000000000000") {}
};

static const wchar_t *kHostWindowClass = L"MouiSunUiaSeparateHostWindow";
static const wchar_t *kHostWindowTitle = L"MoUI Sun UIA separate host";

static LRESULT CALLBACK hostWindowProc(HWND hwnd, UINT message, WPARAM wParam,
                                       LPARAM lParam) {
  if (message == WM_NCCREATE) {
    CREATESTRUCTW *create =
        reinterpret_cast<CREATESTRUCTW *>(lParam);
    HostWindowContext *context =
        create == NULL
            ? NULL
            : reinterpret_cast<HostWindowContext *>(create->lpCreateParams);
    SetWindowLongPtrW(hwnd, GWLP_USERDATA,
                      reinterpret_cast<LONG_PTR>(context));
    if (context != NULL) {
      context->hwnd = hwnd;
      context->hostWindowCreateObserved = true;
      if (context->wrapper != NULL) {
        context->wrapper->SetHwnd(hwnd);
      }
    }
    return DefWindowProcW(hwnd, message, wParam, lParam);
  }

  HostWindowContext *context = reinterpret_cast<HostWindowContext *>(
      GetWindowLongPtrW(hwnd, GWLP_USERDATA));
  if (message == WM_GETOBJECT && context != NULL &&
      context->wrapper != NULL && lParam == UiaRootObjectId) {
    context->wmGetObjectObserved = true;
    LRESULT result = UiaReturnRawElementProvider(
        hwnd, wParam, lParam, context->wrapper);
    context->providerReturnObserved = result != 0;
    context->providerReturnResultHex =
        uint64ToCanonicalHex16(static_cast<uint64_t>(result));
    return result;
  }
  if (message == WM_DESTROY && context != NULL) {
    LRESULT detach =
        UiaReturnRawElementProvider(hwnd, 0, 0, NULL);
    context->wmDestroyDetachObserved = true;
    context->wmDestroyDetachResultHex =
        uint64ToCanonicalHex16(static_cast<uint64_t>(detach));
    return detach;
  }
  return DefWindowProcW(hwnd, message, wParam, lParam);
}

struct DiagnosticEntry {
  std::string stage;
  std::string outcome;
  std::string result;
  std::string detail;
};

static DiagnosticEntry makeDiagnostic(const char *stage, const char *outcome,
                                      const std::string &result,
                                      const char *detail) {
  return {stage, outcome, result, detail};
}

static std::vector<DiagnosticEntry> passedDiagnostics() {
  std::vector<DiagnosticEntry> entries;
  entries.push_back(makeDiagnostic(
      "host-window", "passed", "CreateWindowExW",
      "bounded hidden top-level WS_POPUP host HWND created at 0,0 with size 360x140"));
  entries.push_back(makeDiagnostic(
      "wm-getobject-provider-return", "passed", "nonzero",
      "WM_GETOBJECT(UiaRootObjectId) returned a nonzero 64-bit connection-key LRESULT from UiaReturnRawElementProvider; the exact value is recorded in environment.providerReturnResultHex"));
  entries.push_back(makeDiagnostic(
      "host-provider-boundary", "passed", "S_OK",
      "root wrapper returned a non-null host provider from UiaHostProviderFromHwnd; child providers returned null host providers; SetFocus was not called"));
  entries.push_back(makeDiagnostic(
      "client-process", "passed", "0",
      "distinct client executable launched, exited with code 0, and reported matching server/client executable, PID, and host HWND identity"));
  entries.push_back(makeDiagnostic(
      "client-attachment-enumeration", "passed", "S_OK",
      "separate client IUIAutomation::ElementFromHandle returned a non-null provider element"));
  entries.push_back(makeDiagnostic(
      "client-properties", "passed", "S_OK",
      "four client elements returned deterministic name, automationId, controlType, enabled, focusable, and bounds properties"));
  entries.push_back(makeDiagnostic(
      "client-fragment-navigation", "passed", "S_OK",
      "client ControlViewWalker observed the four-node tree and parent/sibling relationships"));
  entries.push_back(makeDiagnostic(
      "client-patterns", "passed", "S_OK",
      "client IUIAutomationElement::GetCurrentPatternAs returned typed "
      "Invoke, Toggle, and Value patterns; root Invoke unavailable returned "
      "no pattern with S_OK, UIA_E_NOTSUPPORTED, or an allowed "
      "unavailable-pattern HRESULT"));
  entries.push_back(makeDiagnostic(
      "client-actions", "passed", "S_OK",
      "client performed bounded Invoke, Toggle, and SetValue actions and observed unchanged portable toggle and value state"));
  entries.push_back(makeDiagnostic(
      "server-observation", "passed", "0->3",
      "host observed shared engine action queue delta 0->3, focus request delta 0, and unchanged portable tree"));
  entries.push_back(makeDiagnostic(
      "cleanup", "passed", "complete",
      "host destroyed the HWND and observed WM_DESTROY/provider-map detach, unregistered the window class, waited for client exit, deleted the IPC file, released provider references, disposed bridge and engine, and uninitialized COM"));
  return entries;
}

static std::vector<DiagnosticEntry> attachmentSkipDiagnostics(
    const std::string &elementFromHandleHr) {
  std::vector<DiagnosticEntry> entries;
  entries.push_back(makeDiagnostic(
      "host-window", "passed", "CreateWindowExW",
      "bounded hidden top-level WS_POPUP host HWND created at 0,0 with size 360x140"));
  entries.push_back(makeDiagnostic(
      "wm-getobject-provider-return", "passed", "nonzero",
      "WM_GETOBJECT(UiaRootObjectId) returned a nonzero 64-bit connection-key LRESULT from UiaReturnRawElementProvider; the exact value is recorded in environment.providerReturnResultHex"));
  entries.push_back(makeDiagnostic(
      "host-provider-boundary", "passed", "S_OK",
      "root wrapper returned a non-null host provider from UiaHostProviderFromHwnd; child providers returned null host providers; SetFocus was not called"));
  entries.push_back(makeDiagnostic(
      "client-process", "passed", "0",
      "distinct client executable launched, exited with code 0, and reported validated client-attachment SKIP identity matching server/client executable, PID, and host HWND"));
  entries.push_back(makeDiagnostic(
      "client-attachment-enumeration", "skipped",
      elementFromHandleHr,
      "separate client attempted IUIAutomation::ElementFromHandle and did not receive a provider element; the exact HRESULT and bounded reason are recorded in environment.clientIpc"));
  entries.push_back(makeDiagnostic(
      "cleanup", "passed", "complete",
      "host destroyed the HWND and observed WM_DESTROY/provider-map detach, unregistered the window class, waited for client exit, deleted the IPC file, released provider references, disposed bridge and engine, and uninitialized COM"));
  return entries;
}

static std::string diagnosticsJson(const std::vector<DiagnosticEntry> &entries) {
  std::ostringstream out;
  out << "[";
  for (size_t index = 0; index < entries.size(); index++) {
    if (index > 0) {
      out << ",";
    }
    const DiagnosticEntry &entry = entries[index];
    out << "{\"stage\":" << jsonQuote(entry.stage)
        << ",\"outcome\":" << jsonQuote(entry.outcome)
        << ",\"result\":" << jsonQuote(entry.result)
        << ",\"detail\":" << jsonQuote(entry.detail) << "}";
  }
  out << "]";
  return out.str();
}

static std::string dllIdentityJson(const DllIdentity &identity,
                                   bool includeProductVersion) {
  std::ostringstream out;
  out << "{\"dllName\":" << jsonQuote(identity.dllName)
      << ",\"loadable\":" << jsonBool(identity.loadable)
      << ",\"fileVersion\":" << jsonQuote(identity.fileVersion);
  if (includeProductVersion) {
    out << ",\"productVersion\":" << jsonQuote(identity.productVersion);
  }
  out << ",\"modulePath\":" << jsonQuote(identity.modulePath) << "}";
  return out.str();
}

static std::string versionsJson(const VersionsObservation &versions) {
  std::ostringstream out;
  out << "{\"windows\":{\"productName\":" << jsonQuote(versions.productName)
      << ",\"displayVersion\":" << jsonQuote(versions.displayVersion)
      << ",\"version\":" << jsonQuote(versions.version)
      << ",\"build\":" << jsonQuote(versions.build)
      << ",\"architecture\":" << jsonQuote(versions.architecture) << "}"
      << ",\"com\":{\"initialized\":" << jsonBool(versions.comInitialized)
      << ",\"apartment\":" << jsonQuote(versions.apartment)
      << ",\"coInitializeExResult\":" << jsonQuote(versions.coInitializeExResult)
      << ",\"oleaut32\":" << dllIdentityJson(versions.oleAut32, false)
      << "}"
      << ",\"uiautomationCore\":"
      << dllIdentityJson(versions.uiautomationCore, true) << "}";
  return out.str();
}

static std::string hostProviderJson(
    const HostProviderObservation &observation) {
  std::ostringstream out;
  out << "{\"rootRuntimeIdNull\":" << jsonBool(observation.rootRuntimeIdNull)
      << ",\"rootRuntimeIdHr\":" << jsonQuote(observation.rootRuntimeIdHr)
      << ",\"hostWindowCreateObserved\":"
      << jsonBool(observation.hostWindowCreateObserved)
      << ",\"wmGetObjectObserved\":"
      << jsonBool(observation.wmGetObjectObserved)
      << ",\"providerReturnObserved\":"
      << jsonBool(observation.providerReturnObserved)
      << ",\"providerReturnResultNonZero\":"
      << jsonBool(observation.providerReturnResultNonZero)
      << ",\"rootHostRawElementProviderNull\":"
      << jsonBool(observation.rootHostRawElementProviderNull)
      << ",\"rootHostRawElementProviderHr\":"
      << jsonQuote(observation.rootHostRawElementProviderHr)
      << ",\"buttonHostRawElementProviderNull\":"
      << jsonBool(observation.buttonHostRawElementProviderNull)
      << ",\"buttonHostRawElementProviderHr\":"
      << jsonQuote(observation.buttonHostRawElementProviderHr)
      << ",\"toggleHostRawElementProviderNull\":"
      << jsonBool(observation.toggleHostRawElementProviderNull)
      << ",\"toggleHostRawElementProviderHr\":"
      << jsonQuote(observation.toggleHostRawElementProviderHr)
      << ",\"valueHostRawElementProviderNull\":"
      << jsonBool(observation.valueHostRawElementProviderNull)
      << ",\"valueHostRawElementProviderHr\":"
      << jsonQuote(observation.valueHostRawElementProviderHr)
      << ",\"hostHwndAttached\":" << jsonBool(observation.hostHwndAttached)
      << ",\"setFocusCalled\":" << jsonBool(observation.setFocusCalled)
      << ",\"osFocusDelivered\":" << jsonBool(observation.osFocusDelivered)
      << "}";
  return out.str();
}

static std::string processSeparationJson(bool providerInProcess,
                                         bool separateClient,
                                         bool distinctProcesses,
                                         bool hostExecutableVerified,
                                         bool clientExecutableVerified,
                                         bool serverPidMatches,
                                         bool serverExeMatches,
                                         bool clientPidMatches,
                                         bool clientExeMatches,
                                         bool hwndMatches,
                                         bool usedClientApi,
                                         bool usedRetainedPointers,
                                         bool reusedServerProcess) {
  std::ostringstream out;
  out << "{\"providerInProcess\":" << jsonBool(providerInProcess)
      << ",\"separateUiaClientProcess\":" << jsonBool(separateClient)
      << ",\"distinctServerClientProcesses\":"
      << jsonBool(distinctProcesses)
      << ",\"hostExecutableVerified\":" << jsonBool(hostExecutableVerified)
      << ",\"clientExecutableVerified\":" << jsonBool(clientExecutableVerified)
      << ",\"clientReportedServerProcessIdMatches\":"
      << jsonBool(serverPidMatches)
      << ",\"clientReportedServerExecutableMatches\":"
      << jsonBool(serverExeMatches)
      << ",\"clientReportedClientProcessIdMatches\":"
      << jsonBool(clientPidMatches)
      << ",\"clientReportedClientExecutableMatches\":"
      << jsonBool(clientExeMatches)
      << ",\"clientReportedHostHwndMatches\":" << jsonBool(hwndMatches)
      << ",\"clientUsedUiaClientApi\":" << jsonBool(usedClientApi)
      << ",\"clientUsedRetainedProviderPointers\":"
      << jsonBool(usedRetainedPointers) << ",\"clientReusedServerProcess\":"
      << jsonBool(reusedServerProcess) << "}";
  return out.str();
}

static std::string flagsJson(bool platformRoundtrip,
                             bool uiaClientObserved,
                             bool screenReaderObserved,
                             bool inspectorObserved,
                             bool hostHwndAttached,
                             bool osFocusDelivered,
                             bool physicalDesktopL3Observed,
                             bool timingClaimed,
                             bool gatePassClaimed,
                             bool superiorityClaimed) {
  std::ostringstream out;
  out << "{\"platformAccessibilityRoundtripObserved\":"
      << jsonBool(platformRoundtrip)
      << ",\"uiaClientObserved\":" << jsonBool(uiaClientObserved)
      << ",\"screenReaderObserved\":" << jsonBool(screenReaderObserved)
      << ",\"inspectorObserved\":" << jsonBool(inspectorObserved)
      << ",\"hostHwndAttached\":" << jsonBool(hostHwndAttached)
      << ",\"osFocusDelivered\":" << jsonBool(osFocusDelivered)
      << ",\"physicalDesktopL3Observed\":"
      << jsonBool(physicalDesktopL3Observed)
      << ",\"timingClaimed\":" << jsonBool(timingClaimed)
      << ",\"gatePassClaimed\":" << jsonBool(gatePassClaimed)
      << ",\"superiorityClaimed\":" << jsonBool(superiorityClaimed) << "}";
  return out.str();
}

static std::string nodeSnapshotJson(const NodeSnapshot &node) {
  std::ostringstream out;
  out << "{\"index\":" << node.index << ",\"id\":" << jsonQuote(node.id)
      << ",\"roleCode\":" << node.roleCode << ",\"role\":" << jsonQuote(node.role)
      << ",\"parentIndex\":" << node.parentIndex
      << ",\"childIndices\":" << jsonIntArray(node.childIndices)
      << ",\"label\":" << jsonQuote(node.label)
      << ",\"value\":" << jsonQuote(node.value)
      << ",\"bounds\":" << jsonBoundsArray(node.x, node.y, node.width, node.height)
      << ",\"stateFlags\":" << node.stateFlags << ",\"checked\":" << node.checked
      << ",\"expanded\":" << node.expanded << ",\"actionMask\":" << node.actionMask
      << "}";
  return out.str();
}

static std::string nodeSnapshotArrayJson(const std::vector<NodeSnapshot> &nodes) {
  std::ostringstream out;
  out << "[";
  for (size_t index = 0; index < nodes.size(); index++) {
    if (index > 0) {
      out << ",";
    }
    out << nodeSnapshotJson(nodes[index]);
  }
  out << "]";
  return out.str();
}

static std::string actionRecordJson(const ActionRecordObservation &record) {
  std::ostringstream out;
  out << "{\"index\":" << record.index << ",\"revision\":" << record.revision
      << ",\"nodeId\":" << jsonQuote(record.nodeId)
      << ",\"action\":" << record.action
      << ",\"actionName\":" << jsonQuote(record.actionName)
      << ",\"hasValue\":" << jsonBool(record.hasValue)
      << ",\"value\":"
      << (record.hasValue ? jsonQuote(record.value) : "null") << "}";
  return out.str();
}

static std::string actionQueueJson(const ActionQueueObservation &queue) {
  std::ostringstream out;
  out << "{\"countBefore\":" << queue.countBefore
      << ",\"countAfter\":" << queue.countAfter
      << ",\"delta\":" << queue.delta
      << ",\"focusRequestCountBefore\":" << queue.focusRequestCountBefore
      << ",\"focusRequestCountAfter\":" << queue.focusRequestCountAfter
      << ",\"focusRequestDelta\":" << queue.focusRequestDelta
      << ",\"records\":[";
  for (size_t index = 0; index < queue.records.size(); index++) {
    if (index > 0) {
      out << ",";
    }
    out << actionRecordJson(queue.records[index]);
  }
  out << "]}";
  return out.str();
}

static std::string engineTreeJson(const EngineTreeObservation &tree) {
  std::ostringstream out;
  out << "{\"revisionBefore\":" << tree.revisionBefore
      << ",\"revisionAfter\":" << tree.revisionAfter
      << ",\"publishCountBefore\":" << tree.publishCountBefore
      << ",\"publishCountAfter\":" << tree.publishCountAfter
      << ",\"nodeCountBefore\":" << tree.nodeCountBefore
      << ",\"nodeCountAfter\":" << tree.nodeCountAfter
      << ",\"unchanged\":" << jsonBool(tree.unchanged)
      << ",\"before\":" << nodeSnapshotArrayJson(tree.before)
      << ",\"after\":" << nodeSnapshotArrayJson(tree.after) << "}";
  return out.str();
}

struct ClientAttachmentObservation {
  std::string api;
  std::string autoSetFocusQueryHr;
  std::string autoSetFocusBeforeHr;
  bool autoSetFocusBeforeEnabled;
  std::string autoSetFocusDisableHr;
  std::string autoSetFocusAfterHr;
  bool autoSetFocusAfterEnabled;
  bool explicitSetFocusCalled;
  bool enumerationAttempted;
  std::string elementFromHandleHr;
  bool elementReturned;
};

struct ClientBoundsObservation {
  int64_t left;
  int64_t top;
  int64_t width;
  int64_t height;
};

struct ClientPropertyObservation {
  std::string name;
  std::string automationId;
  int64_t controlType;
  bool isEnabled;
  bool isKeyboardFocusable;
  ClientBoundsObservation bounds;
  std::string propertyGetHr;
  std::string boundingRectangleHr;
};

struct ClientPropertiesObservation {
  ClientPropertyObservation root;
  ClientPropertyObservation button;
  ClientPropertyObservation toggle;
  ClientPropertyObservation value;
};

struct ClientNavigationResultObservation {
  std::string hr;
  bool automationIdIsNull;
  std::string automationId;
};

struct ClientNavigationObservation {
  std::string walker;
  ClientNavigationResultObservation rootFirstChild;
  ClientNavigationResultObservation buttonNextSibling;
  ClientNavigationResultObservation toggleNextSibling;
  ClientNavigationResultObservation toggleParent;
  ClientNavigationResultObservation valueNextSibling;
  int64_t observedNodeCount;
};

struct ClientInvokePatternObservation {
  int64_t patternId;
  bool available;
  bool patternReturned;
  std::string getCurrentPatternAsHr;
  std::string invokeHr;
  bool invoked;
};

struct ClientTogglePatternObservation {
  int64_t patternId;
  bool available;
  bool patternReturned;
  std::string getCurrentPatternAsHr;
  std::string toggleHr;
  bool toggled;
  std::string toggleStateBefore;
  std::string toggleStateAfter;
  std::string getToggleStateBeforeHr;
  std::string getToggleStateAfterHr;
};

struct ClientValuePatternObservation {
  int64_t patternId;
  bool available;
  bool patternReturned;
  std::string getCurrentPatternAsHr;
  std::string setValueHr;
  bool setValueCalled;
  std::string requestedValue;
  std::string valueBefore;
  std::string valueAfter;
  std::string getValueBeforeHr;
  std::string getValueAfterHr;
};

struct ClientRootUnavailablePatternObservation {
  int64_t patternId;
  bool requested;
  bool available;
  bool patternNull;
  std::string getCurrentPatternAsHr;
};

struct ClientPatternsObservation {
  ClientInvokePatternObservation invoke;
  ClientTogglePatternObservation toggle;
  ClientValuePatternObservation value;
  ClientRootUnavailablePatternObservation rootInvokeUnavailable;
};

struct CleanupObservation {
  bool wmDestroyDetachObserved;
  std::string wmDestroyDetachResultHex;
  std::string uiaDisconnectProviderHr = "NOT_ATTEMPTED";
  bool uiaDisconnectProviderBeforeDestroy;
  bool providerReleaseWaitTimedOut;
  int64_t totalRefCountBeforeOwnerRelease;
  int64_t externalReferencesRemaining;
  bool hostWindowDestroyed;
  bool windowClassUnregistered;
  bool clientProcessExited;
  bool clientOutputFileCleaned;
  bool providerWrappersReleased;
  bool legacyBridgeDisposed;
  bool engineDisposed;
  bool comUninitialized;
  bool cleanupComplete;
};

static std::string clientAttachmentJson(
    const ClientAttachmentObservation &attachment) {
  std::ostringstream out;
  out << "{\"api\":" << jsonQuote(attachment.api)
      << ",\"autoSetFocusQueryHr\":"
      << jsonQuote(attachment.autoSetFocusQueryHr)
      << ",\"autoSetFocusBeforeHr\":"
      << jsonQuote(attachment.autoSetFocusBeforeHr)
      << ",\"autoSetFocusBeforeEnabled\":"
      << jsonBool(attachment.autoSetFocusBeforeEnabled)
      << ",\"autoSetFocusDisableHr\":"
      << jsonQuote(attachment.autoSetFocusDisableHr)
      << ",\"autoSetFocusAfterHr\":"
      << jsonQuote(attachment.autoSetFocusAfterHr)
      << ",\"autoSetFocusAfterEnabled\":"
      << jsonBool(attachment.autoSetFocusAfterEnabled)
      << ",\"explicitSetFocusCalled\":"
      << jsonBool(attachment.explicitSetFocusCalled)
      << ",\"enumerationAttempted\":"
      << jsonBool(attachment.enumerationAttempted)
      << ",\"elementFromHandleHr\":"
      << jsonQuote(attachment.elementFromHandleHr)
      << ",\"elementReturned\":" << jsonBool(attachment.elementReturned)
      << "}";
  return out.str();
}

static ClientPropertyObservation clientPropertyFromIpc(
    const FlatJsonObject &ipc, const char *prefix) {
  const std::string base(prefix);
  ClientPropertyObservation property;
  const FlatJsonEntry *entry =
      findFlatJsonEntry(ipc, (base + "Name").c_str());
  property.name = entry->value.stringValue;
  entry = findFlatJsonEntry(ipc, (base + "AutomationId").c_str());
  property.automationId = entry->value.stringValue;
  entry = findFlatJsonEntry(ipc, (base + "ControlType").c_str());
  property.controlType = entry->value.numberValue;
  entry = findFlatJsonEntry(ipc, (base + "Enabled").c_str());
  property.isEnabled = entry->value.booleanValue;
  entry = findFlatJsonEntry(ipc, (base + "Focusable").c_str());
  property.isKeyboardFocusable = entry->value.booleanValue;
  entry = findFlatJsonEntry(ipc, (base + "Left").c_str());
  property.bounds.left = entry->value.numberValue;
  entry = findFlatJsonEntry(ipc, (base + "Top").c_str());
  property.bounds.top = entry->value.numberValue;
  entry = findFlatJsonEntry(ipc, (base + "Width").c_str());
  property.bounds.width = entry->value.numberValue;
  entry = findFlatJsonEntry(ipc, (base + "Height").c_str());
  property.bounds.height = entry->value.numberValue;
  entry = findFlatJsonEntry(ipc, (base + "PropertyGetHr").c_str());
  property.propertyGetHr = entry->value.stringValue;
  entry = findFlatJsonEntry(ipc, (base + "BoundsHr").c_str());
  property.boundingRectangleHr = entry->value.stringValue;
  return property;
}

static ClientNavigationResultObservation navigationResultFromIpc(
    const FlatJsonObject &ipc, const char *hrKey, const char *idKey) {
  ClientNavigationResultObservation result;
  result.hr =
      findFlatJsonEntry(ipc, hrKey)->value.stringValue;
  const FlatJsonEntry *entry = findFlatJsonEntry(ipc, idKey);
  result.automationIdIsNull = entry->value.kind == FlatJsonKind::Null;
  result.automationId =
      result.automationIdIsNull ? "" : entry->value.stringValue;
  return result;
}

static ClientPropertiesObservation clientPropertiesFromIpc(
    const FlatJsonObject &ipc) {
  ClientPropertiesObservation properties;
  properties.root = clientPropertyFromIpc(ipc, "root");
  properties.button = clientPropertyFromIpc(ipc, "button");
  properties.toggle = clientPropertyFromIpc(ipc, "toggle");
  properties.value = clientPropertyFromIpc(ipc, "value");
  return properties;
}

static ClientNavigationObservation navigationFromIpc(
    const FlatJsonObject &ipc) {
  ClientNavigationObservation navigation;
  navigation.walker = "ControlViewWalker";
  navigation.rootFirstChild =
      navigationResultFromIpc(ipc, "rootFirstChildHr",
                              "rootFirstChildAutomationId");
  navigation.buttonNextSibling =
      navigationResultFromIpc(ipc, "buttonNextSiblingHr",
                              "buttonNextSiblingAutomationId");
  navigation.toggleNextSibling =
      navigationResultFromIpc(ipc, "toggleNextSiblingHr",
                              "toggleNextSiblingAutomationId");
  navigation.toggleParent =
      navigationResultFromIpc(ipc, "toggleParentHr",
                              "toggleParentAutomationId");
  navigation.valueNextSibling =
      navigationResultFromIpc(ipc, "valueNextSiblingHr",
                              "valueNextSiblingAutomationId");
  navigation.observedNodeCount = 4;
  return navigation;
}

static ClientPatternsObservation patternsFromIpc(
    const FlatJsonObject &ipc) {
  ClientPatternsObservation patterns;
  patterns.invoke.patternId =
      findFlatJsonEntry(ipc, "invokePatternId")->value.numberValue;
  patterns.invoke.available = true;
  patterns.invoke.patternReturned =
      findFlatJsonEntry(ipc, "invokePatternReturned")->value.booleanValue;
  patterns.invoke.getCurrentPatternAsHr =
      findFlatJsonEntry(ipc, "invokeGetPatternHr")->value.stringValue;
  patterns.invoke.invokeHr =
      findFlatJsonEntry(ipc, "invokeHr")->value.stringValue;
  patterns.invoke.invoked =
      findFlatJsonEntry(ipc, "invoked")->value.booleanValue;

  patterns.toggle.patternId =
      findFlatJsonEntry(ipc, "togglePatternId")->value.numberValue;
  patterns.toggle.available = true;
  patterns.toggle.patternReturned =
      findFlatJsonEntry(ipc, "togglePatternReturned")->value.booleanValue;
  patterns.toggle.getCurrentPatternAsHr =
      findFlatJsonEntry(ipc, "toggleGetPatternHr")->value.stringValue;
  patterns.toggle.toggleHr =
      findFlatJsonEntry(ipc, "toggleHr")->value.stringValue;
  patterns.toggle.toggled =
      findFlatJsonEntry(ipc, "toggled")->value.booleanValue;
  patterns.toggle.toggleStateBefore =
      findFlatJsonEntry(ipc, "toggleStateBefore")->value.stringValue;
  patterns.toggle.toggleStateAfter =
      findFlatJsonEntry(ipc, "toggleStateAfter")->value.stringValue;
  patterns.toggle.getToggleStateBeforeHr =
      findFlatJsonEntry(ipc, "toggleStateBeforeHr")->value.stringValue;
  patterns.toggle.getToggleStateAfterHr =
      findFlatJsonEntry(ipc, "toggleStateAfterHr")->value.stringValue;

  patterns.value.patternId =
      findFlatJsonEntry(ipc, "valuePatternId")->value.numberValue;
  patterns.value.available = true;
  patterns.value.patternReturned =
      findFlatJsonEntry(ipc, "valuePatternReturned")->value.booleanValue;
  patterns.value.getCurrentPatternAsHr =
      findFlatJsonEntry(ipc, "valueGetPatternHr")->value.stringValue;
  patterns.value.setValueHr =
      findFlatJsonEntry(ipc, "setValueHr")->value.stringValue;
  patterns.value.setValueCalled =
      findFlatJsonEntry(ipc, "setValueCalled")->value.booleanValue;
  patterns.value.requestedValue =
      findFlatJsonEntry(ipc, "requestedValue")->value.stringValue;
  patterns.value.valueBefore =
      findFlatJsonEntry(ipc, "valueBefore")->value.stringValue;
  patterns.value.valueAfter =
      findFlatJsonEntry(ipc, "valueAfter")->value.stringValue;
  patterns.value.getValueBeforeHr =
      findFlatJsonEntry(ipc, "valueBeforeHr")->value.stringValue;
  patterns.value.getValueAfterHr =
      findFlatJsonEntry(ipc, "valueAfterHr")->value.stringValue;

  patterns.rootInvokeUnavailable.patternId = kInvokePatternId;
  patterns.rootInvokeUnavailable.requested = true;
  patterns.rootInvokeUnavailable.available = false;
  patterns.rootInvokeUnavailable.patternNull =
      !findFlatJsonEntry(ipc, "rootInvokePatternReturned")->value.booleanValue;
  patterns.rootInvokeUnavailable.getCurrentPatternAsHr =
      findFlatJsonEntry(ipc, "rootInvokeGetPatternHr")->value.stringValue;
  return patterns;
}

static std::string clientPropertiesJson(
    const ClientPropertiesObservation &properties) {
  std::ostringstream out;
  auto propertyJson = [&](const ClientPropertyObservation &property) {
    std::ostringstream entry;
    entry << "{\"name\":" << jsonQuote(property.name)
          << ",\"automationId\":" << jsonQuote(property.automationId)
          << ",\"controlType\":" << property.controlType
          << ",\"isEnabled\":" << jsonBool(property.isEnabled)
          << ",\"isKeyboardFocusable\":"
          << jsonBool(property.isKeyboardFocusable)
          << ",\"bounds\":{\"left\":" << property.bounds.left
          << ",\"top\":" << property.bounds.top
          << ",\"width\":" << property.bounds.width
          << ",\"height\":" << property.bounds.height << "}"
          << ",\"propertyGetHr\":" << jsonQuote(property.propertyGetHr)
          << ",\"boundingRectangleHr\":"
          << jsonQuote(property.boundingRectangleHr) << "}";
    return entry.str();
  };
  out << "{\"root\":" << propertyJson(properties.root)
      << ",\"button\":" << propertyJson(properties.button)
      << ",\"toggle\":" << propertyJson(properties.toggle)
      << ",\"value\":" << propertyJson(properties.value) << "}";
  return out.str();
}

static std::string navigationResultJson(
    const ClientNavigationResultObservation &result) {
  std::ostringstream out;
  out << "{\"hr\":" << jsonQuote(result.hr)
      << ",\"automationId\":"
      << (result.automationIdIsNull ? "null" : jsonQuote(result.automationId))
      << "}";
  return out.str();
}

static std::string navigationJson(
    const ClientNavigationObservation &navigation) {
  std::ostringstream out;
  out << "{\"walker\":" << jsonQuote(navigation.walker)
      << ",\"rootFirstChild\":"
      << navigationResultJson(navigation.rootFirstChild)
      << ",\"buttonNextSibling\":"
      << navigationResultJson(navigation.buttonNextSibling)
      << ",\"toggleNextSibling\":"
      << navigationResultJson(navigation.toggleNextSibling)
      << ",\"toggleParent\":"
      << navigationResultJson(navigation.toggleParent)
      << ",\"valueNextSibling\":"
      << navigationResultJson(navigation.valueNextSibling)
      << ",\"observedNodeCount\":" << navigation.observedNodeCount << "}";
  return out.str();
}

static std::string patternsJson(const ClientPatternsObservation &patterns) {
  std::ostringstream out;
  out << "{\"invoke\":{\"patternId\":" << patterns.invoke.patternId
      << ",\"available\":" << jsonBool(patterns.invoke.available)
      << ",\"patternReturned\":"
      << jsonBool(patterns.invoke.patternReturned)
      << ",\"getCurrentPatternAsHr\":"
      << jsonQuote(patterns.invoke.getCurrentPatternAsHr)
      << ",\"invokeHr\":" << jsonQuote(patterns.invoke.invokeHr)
      << ",\"invoked\":" << jsonBool(patterns.invoke.invoked) << "}"
      << ",\"toggle\":{\"patternId\":" << patterns.toggle.patternId
      << ",\"available\":" << jsonBool(patterns.toggle.available)
      << ",\"patternReturned\":"
      << jsonBool(patterns.toggle.patternReturned)
      << ",\"getCurrentPatternAsHr\":"
      << jsonQuote(patterns.toggle.getCurrentPatternAsHr)
      << ",\"toggleHr\":" << jsonQuote(patterns.toggle.toggleHr)
      << ",\"toggled\":" << jsonBool(patterns.toggle.toggled)
      << ",\"toggleStateBefore\":"
      << jsonQuote(patterns.toggle.toggleStateBefore)
      << ",\"toggleStateAfter\":"
      << jsonQuote(patterns.toggle.toggleStateAfter)
      << ",\"getToggleStateBeforeHr\":"
      << jsonQuote(patterns.toggle.getToggleStateBeforeHr)
      << ",\"getToggleStateAfterHr\":"
      << jsonQuote(patterns.toggle.getToggleStateAfterHr) << "}"
      << ",\"value\":{\"patternId\":" << patterns.value.patternId
      << ",\"available\":" << jsonBool(patterns.value.available)
      << ",\"patternReturned\":"
      << jsonBool(patterns.value.patternReturned)
      << ",\"getCurrentPatternAsHr\":"
      << jsonQuote(patterns.value.getCurrentPatternAsHr)
      << ",\"setValueHr\":" << jsonQuote(patterns.value.setValueHr)
      << ",\"setValueCalled\":" << jsonBool(patterns.value.setValueCalled)
      << ",\"requestedValue\":"
      << jsonQuote(patterns.value.requestedValue)
      << ",\"valueBefore\":" << jsonQuote(patterns.value.valueBefore)
      << ",\"valueAfter\":" << jsonQuote(patterns.value.valueAfter)
      << ",\"getValueBeforeHr\":"
      << jsonQuote(patterns.value.getValueBeforeHr)
      << ",\"getValueAfterHr\":"
      << jsonQuote(patterns.value.getValueAfterHr) << "}"
      << ",\"rootInvokeUnavailable\":{\"patternId\":"
      << patterns.rootInvokeUnavailable.patternId
      << ",\"requested\":" << jsonBool(patterns.rootInvokeUnavailable.requested)
      << ",\"available\":" << jsonBool(patterns.rootInvokeUnavailable.available)
      << ",\"patternNull\":" << jsonBool(patterns.rootInvokeUnavailable.patternNull)
      << ",\"getCurrentPatternAsHr\":"
      << jsonQuote(patterns.rootInvokeUnavailable.getCurrentPatternAsHr)
      << "}}";
  return out.str();
}

static std::string cleanupJson(const CleanupObservation &cleanup) {
  std::ostringstream out;
  out << "{\"wmDestroyDetachObserved\":"
      << jsonBool(cleanup.wmDestroyDetachObserved)
      << ",\"wmDestroyDetachResultHex\":"
      << jsonQuote(cleanup.wmDestroyDetachResultHex)
      << ",\"uiaDisconnectProviderHr\":"
      << jsonQuote(cleanup.uiaDisconnectProviderHr)
      << ",\"uiaDisconnectProviderBeforeDestroy\":"
      << jsonBool(cleanup.uiaDisconnectProviderBeforeDestroy)
      << ",\"providerReleaseWaitTimedOut\":"
      << jsonBool(cleanup.providerReleaseWaitTimedOut)
      << ",\"totalRefCountBeforeOwnerRelease\":"
      << cleanup.totalRefCountBeforeOwnerRelease
      << ",\"externalReferencesRemaining\":"
      << cleanup.externalReferencesRemaining
      << ",\"hostWindowDestroyed\":" << jsonBool(cleanup.hostWindowDestroyed)
      << ",\"windowClassUnregistered\":"
      << jsonBool(cleanup.windowClassUnregistered)
      << ",\"clientProcessExited\":" << jsonBool(cleanup.clientProcessExited)
      << ",\"clientOutputFileCleaned\":"
      << jsonBool(cleanup.clientOutputFileCleaned)
      << ",\"providerWrappersReleased\":"
      << jsonBool(cleanup.providerWrappersReleased)
      << ",\"legacyBridgeDisposed\":" << jsonBool(cleanup.legacyBridgeDisposed)
      << ",\"engineDisposed\":" << jsonBool(cleanup.engineDisposed)
      << ",\"comUninitialized\":" << jsonBool(cleanup.comUninitialized)
      << ",\"cleanupComplete\":" << jsonBool(cleanup.cleanupComplete) << "}";
  return out.str();
}

static std::string hostHwndJson(HWND hwnd) {
  uint64_t value = static_cast<uint64_t>(reinterpret_cast<uintptr_t>(hwnd));
  std::ostringstream out;
  out << "{\"decimal\":" << jsonQuote(uint64ToDecimal(value))
      << ",\"hex\":" << jsonQuote(uint64ToCanonicalHex16(value)) << "}";
  return out.str();
}

static std::string environmentJson(
    uint32_t hostProcessId, HWND hostHwnd,
    const HostProviderObservation &hostProvider, uint32_t clientProcessId,
    bool clientExecutableVerified, const FlatJsonObject &clientIpc,
    bool cleanupComplete, const std::vector<DiagnosticEntry> &diagnostics) {
  std::ostringstream out;
  out << "{\"platform\":\"windows\",\"hostExecutable\":"
      << jsonQuote(kHostExecutable)
      << ",\"hostProcessId\":" << hostProcessId
      << ",\"providerInProcess\":true"
      << ",\"hostHwnd\":" << hostHwndJson(hostHwnd)
      << ",\"hostWindowCreateObserved\":"
      << jsonBool(hostProvider.hostWindowCreateObserved)
      << ",\"wmGetObjectObserved\":"
      << jsonBool(hostProvider.wmGetObjectObserved)
      << ",\"providerReturnObserved\":"
      << jsonBool(hostProvider.providerReturnObserved)
      << ",\"providerReturnResultHex\":"
      << jsonQuote(hostProvider.providerReturnResultHex)
      << ",\"separateUiaClientProcess\":true"
      << ",\"clientExecutable\":" << jsonQuote(kClientExecutable)
      << ",\"clientProcessId\":" << clientProcessId
      << ",\"clientLaunched\":true,\"clientExitCode\":0"
      << ",\"clientExecutableVerified\":"
      << jsonBool(clientExecutableVerified)
      << ",\"clientDistinctProcess\":true"
      << ",\"clientReportedServerExecutable\":"
      << jsonQuote(kHostExecutable)
      << ",\"clientReportedServerProcessId\":" << hostProcessId
      << ",\"clientReportedHostHwnd\":"
      << hostHwndJson(hostHwnd)
      << ",\"clientIpc\":" << flatJsonObjectJson(clientIpc)
      << ",\"separateInspectorProcess\":false"
      << ",\"separateScreenReaderProcess\":false"
      << ",\"cleanupComplete\":" << jsonBool(cleanupComplete)
      << ",\"enumerationAttempted\":true"
      << ",\"diagnostics\":" << diagnosticsJson(diagnostics) << "}";
  return out.str();
}

static std::string passedObservationJson(
    const VersionsObservation &versions,
    const HostProviderObservation &hostProvider,
    const ClientAttachmentObservation &attachment,
    const ClientPropertiesObservation &properties,
    const ClientNavigationObservation &navigation,
    const ClientPatternsObservation &patterns,
    const ActionQueueObservation &actionQueue,
    const EngineTreeObservation &engineTree,
    const CleanupObservation &cleanup) {
  std::ostringstream out;
  out << "{\"versions\":" << versionsJson(versions)
      << ",\"hostProvider\":" << hostProviderJson(hostProvider)
      << ",\"processSeparation\":"
      << processSeparationJson(true, true, true, true, true, true, true, true,
                               true, true, true, false, false)
      << ",\"clientAttachment\":" << clientAttachmentJson(attachment)
      << ",\"clientProperties\":" << clientPropertiesJson(properties)
      << ",\"clientFragmentNavigation\":" << navigationJson(navigation)
      << ",\"clientPatterns\":" << patternsJson(patterns)
      << ",\"actionQueue\":" << actionQueueJson(actionQueue)
      << ",\"engineTree\":" << engineTreeJson(engineTree)
      << ",\"cleanup\":" << cleanupJson(cleanup)
      << ",\"flags\":"
      << flagsJson(true, true, false, false,
                   hostProvider.hostHwndAttached, false, false, false, false,
                   false)
      << "}";
  return out.str();
}

static std::string attachmentSkipObservationJson(
    const VersionsObservation &versions,
    const HostProviderObservation &hostProvider,
    const ClientAttachmentObservation &attachment,
    const CleanupObservation &cleanup) {
  std::ostringstream out;
  out << "{\"versions\":" << versionsJson(versions)
      << ",\"hostProvider\":" << hostProviderJson(hostProvider)
      << ",\"processSeparation\":"
      << processSeparationJson(true, true, true, true, true, true, true, true,
                               true, true, true, false, false)
      << ",\"clientAttachment\":" << clientAttachmentJson(attachment)
      << ",\"clientProperties\":null"
      << ",\"clientFragmentNavigation\":null"
      << ",\"clientPatterns\":null"
      << ",\"actionQueue\":null"
      << ",\"engineTree\":null"
      << ",\"cleanup\":" << cleanupJson(cleanup)
      << ",\"flags\":"
      << flagsJson(false, false, false, false, false, false, false, false,
                   false, false)
      << "}";
  return out.str();
}

struct RawProbeResult {
  std::string status;
  std::string stage;
  std::string reason;
  bool enumerationAttempted;
  std::string environmentJson;
  std::string observationJson;
};

static RawProbeResult failedResult(const std::string &stage,
                                   const std::string &detail) {
  RawProbeResult result;
  result.status = "failed";
  result.stage = stage;
  result.reason = detail.rfind("FAIL:", 0) == 0 ? detail
                                                : "FAIL: " + detail;
  result.enumerationAttempted = false;
  return result;
}

static RawProbeResult preEnumerationSkipResult(const std::string &stage,
                                               const std::string &detail) {
  RawProbeResult result;
  result.status = "skipped";
  result.stage = stage;
  result.reason = detail.rfind("SKIP:", 0) == 0 ? detail
                                                : "SKIP: " + detail;
  result.enumerationAttempted = false;
  return result;
}

static RawProbeResult attachmentSkipResult(
    const std::string &elementFromHandleHr, const std::string &environment,
    const std::string &observation) {
  RawProbeResult result;
  result.status = "skipped";
  result.stage = kClientAttachmentStage;
  result.reason = clientAttachmentSkipReason(elementFromHandleHr);
  result.enumerationAttempted = true;
  result.environmentJson = environment;
  result.observationJson = observation;
  return result;
}

static RawProbeResult passedResult(const std::string &environment,
                                   const std::string &observation) {
  RawProbeResult result;
  result.status = "passed";
  result.stage.clear();
  result.reason = kHostPassedReason;
  result.enumerationAttempted = true;
  result.environmentJson = environment;
  result.observationJson = observation;
  return result;
}

static std::string rawProbeReportJson(const RawProbeResult &result) {
  int probeCode = result.status == "passed" ? 1
                  : result.status == "skipped" ? 2
                                                : 3;
  std::ostringstream out;
  out << "{\"schemaVersion\":1,\"kind\":" << jsonQuote(kRawReportKind)
      << ",\"probeCode\":" << probeCode << ",\"status\":"
      << jsonQuote(result.status) << ",\"stage\":";
  if (result.stage.empty()) {
    out << "null";
  } else {
    out << jsonQuote(result.stage);
  }
  out << ",\"reason\":" << jsonQuote(result.reason)
      << ",\"enumerationAttempted\":"
      << jsonBool(result.enumerationAttempted) << ",\"environment\":";
  if (result.environmentJson.empty()) {
    out << "null";
  } else {
    out << result.environmentJson;
  }
  out << ",\"observation\":";
  if (result.observationJson.empty()) {
    out << "null";
  } else {
    out << result.observationJson;
  }
  out << "}\n";
  return out.str();
}

static std::wstring asciiToWide(const std::string &text) {
  return std::wstring(text.begin(), text.end());
}

static std::wstring windowsPathDirectory(const std::wstring &path) {
  size_t separator = path.find_last_of(L"\\/");
  return separator == std::wstring::npos ? std::wstring()
                                         : path.substr(0, separator);
}

static std::wstring quoteWindowsArgument(const std::wstring &argument) {
  std::wstring quoted;
  quoted.push_back(L'"');
  size_t pendingBackslashes = 0;
  for (wchar_t ch : argument) {
    if (ch == L'\\') {
      pendingBackslashes++;
      continue;
    }
    if (ch == L'"') {
      quoted.append(pendingBackslashes * 2 + 1, L'\\');
      quoted.push_back(L'"');
      pendingBackslashes = 0;
      continue;
    }
    quoted.append(pendingBackslashes, L'\\');
    pendingBackslashes = 0;
    quoted.push_back(ch);
  }
  quoted.append(pendingBackslashes * 2, L'\\');
  quoted.push_back(L'"');
  return quoted;
}

static bool createIpcFilePath(const std::string &runId, DWORD hostPid,
                              std::wstring &ipcPath, std::string &error) {
  ipcPath.clear();
  std::vector<wchar_t> tempBuffer(32768, L'\0');
  SetLastError(0);
  DWORD length = GetTempPathW(static_cast<DWORD>(tempBuffer.size()),
                              tempBuffer.data());
  if (length == 0) {
    error = win32ErrorDetail("GetTempPathW", GetLastError());
    return false;
  }
  if (length >= tempBuffer.size()) {
    error = "GetTempPathW path exceeds the bounded 32768-character buffer";
    return false;
  }
  std::wstring tempDirectory(tempBuffer.data(), static_cast<size_t>(length));
  std::ostringstream name;
  name << "moui-sun-uia-separate-" << runId << "-" << hostPid << "-"
       << GetTickCount64() << ".json";
  ipcPath = tempDirectory + asciiToWide(name.str());
  return true;
}

static bool waitForClientWithMessagePump(HANDLE processHandle,
                                         bool &timedOut, DWORD &exitCode,
                                         std::string &error) {
  timedOut = false;
  exitCode = STILL_ACTIVE;
  const ULONGLONG deadline = GetTickCount64() + 25000ULL;
  while (true) {
    DWORD waitResult =
        MsgWaitForMultipleObjects(1, &processHandle, FALSE, 50,
                                  QS_ALLINPUT | QS_POSTMESSAGE);
    if (waitResult == WAIT_OBJECT_0) {
      break;
    }
    if (waitResult == WAIT_OBJECT_0 + 1) {
      MSG message;
      while (PeekMessageW(&message, NULL, 0, 0, PM_REMOVE)) {
        if (message.message == WM_QUIT) {
          continue;
        }
        TranslateMessage(&message);
        DispatchMessageW(&message);
      }
      continue;
    }
    if (waitResult == WAIT_TIMEOUT) {
      if (GetTickCount64() >= deadline) {
        timedOut = true;
        if (!TerminateProcess(processHandle, 1)) {
          error = win32ErrorDetail("TerminateProcess(client)", GetLastError());
          return false;
        }
        DWORD killedWait = WaitForSingleObject(processHandle, 5000);
        if (killedWait != WAIT_OBJECT_0) {
          error = "client process did not exit within 5000ms after TerminateProcess";
          return false;
        }
        break;
      }
      continue;
    }
    error = win32ErrorDetail("MsgWaitForMultipleObjects(client)", GetLastError());
    return false;
  }
  if (!GetExitCodeProcess(processHandle, &exitCode)) {
    error = win32ErrorDetail("GetExitCodeProcess(client)", GetLastError());
    return false;
  }
  if (exitCode == STILL_ACTIVE) {
    error = "client process remained active after the bounded wait";
    return false;
  }
  return true;
}

static RawProbeResult runHost(const std::string &runId) {
  std::wstring hostWidePath;
  std::string hostProcessPath;
  std::string error;
  if (!verifyHostExecutable(hostWidePath, hostProcessPath, error)) {
    return preEnumerationSkipResult(
        "tooling", error + "; the host probe executable identity is not verified");
  }
  std::wstring hostDirectory = windowsPathDirectory(hostWidePath);
  if (hostDirectory.empty()) {
    return failedResult("tooling", "host executable path has no parent directory");
  }
  std::wstring clientWidePath =
      hostDirectory + L"\\" + asciiToWide(kClientExecutable);
  std::string clientPathUtf8;
  if (!wideToUtf8(clientWidePath.data(), static_cast<int>(clientWidePath.size()),
                  clientPathUtf8)) {
    return failedResult("tooling",
                        "client executable path could not be converted to UTF-8");
  }
  DWORD clientAttributes = GetFileAttributesW(clientWidePath.c_str());
  bool clientExecutableVerified =
      clientAttributes != INVALID_FILE_ATTRIBUTES &&
      (clientAttributes & FILE_ATTRIBUTE_DIRECTORY) == 0 &&
      equalsIgnoreCase(pathBasename(clientPathUtf8), kClientExecutable);
  if (!clientExecutableVerified) {
    return failedResult(
        "tooling",
        "separate client executable is missing, is a directory, or has an unexpected basename: " +
            clientPathUtf8);
  }

  VersionsObservation versions = {};
  if (!collectWindowsVersion(versions, error)) {
    return failedResult("versions", "Windows version collection failed: " + error);
  }

  ComGuard com;
  DWORD oleError = 0;
  ModuleRef oleModule(loadRuntimeModule(L"OleAut32.dll", oleError));
  if (oleModule.get() == NULL) {
    std::string detail = "OleAut32.dll could not be loaded (Win32 error " +
                         win32ErrorHex(oleError) + ")";
    if (isMissingModuleError(oleError)) {
      return preEnumerationSkipResult(
          "com-runtime",
          detail + "; the Windows COM automation runtime is unavailable on this host");
    }
    return failedResult("com-runtime", detail);
  }

  HRESULT coHr = CoInitializeEx(NULL, COINIT_APARTMENTTHREADED);
  if (coHr != S_OK) {
    return failedResult(
        "com-init",
        "CoInitializeEx(COINIT_APARTMENTTHREADED) returned " +
            hresultName(coHr));
  }
  com.markInitialized();
  versions.comInitialized = true;
  versions.apartment = "STA";
  versions.coInitializeExResult = hresultName(coHr);

  DWORD uiaError = 0;
  ModuleRef uiaModule(loadRuntimeModule(L"UIAutomationCore.dll", uiaError));
  if (uiaModule.get() == NULL) {
    std::string detail =
        "UIAutomationCore.dll could not be loaded (Win32 error " +
        win32ErrorHex(uiaError) + ")";
    if (isMissingModuleError(uiaError)) {
      return preEnumerationSkipResult(
          "uia-runtime",
          detail + "; the Windows UI Automation runtime is unavailable on this host");
    }
    return failedResult("uia-runtime", detail);
  }

  if (!fillDllIdentity(oleModule.get(), "OleAut32.dll", false,
                       versions.oleAut32, error)) {
    return failedResult("versions", "OleAut32.dll identity failed: " + error);
  }
  if (!fillDllIdentity(uiaModule.get(), "UIAutomationCore.dll", true,
                       versions.uiautomationCore, error)) {
    return failedResult("versions",
                        "UIAutomationCore.dll identity failed: " + error);
  }

  MouiA11yEngine *engine =
      moui_a11y_core_create(MOUI_A11Y_PLATFORM_WINDOWS);
  EngineGuard engineGuard(engine);
  if (!seedDeterministicEngine(engine, error)) {
    return failedResult("engine", error);
  }

  uint64_t bridgeHandle = moui_windows_a11y_native_create(
      static_cast<uint64_t>(reinterpret_cast<uintptr_t>(engine)));
  BridgeGuard bridge(bridgeHandle);
  if (bridgeHandle == 0) {
    return failedResult("bridge", "moui_windows_a11y_native_create returned 0");
  }
  int32_t publishStatus = moui_windows_a11y_native_publish(bridge.get());
  if (publishStatus != MOUI_A11Y_OK) {
    return failedResult(
        "publish",
        "moui_windows_a11y_native_publish returned status " +
            std::to_string(publishStatus) + " with reason " +
            jsonQuote(bridgeReasonText(bridge.get())));
  }

  HANDLE clientProcessHandle = NULL;
  bool clientLaunched = false;
  bool clientWaitCompleted = false;
  bool clientTimedOut = false;
  DWORD clientExitCode = STILL_ACTIVE;
  HWND hostHwnd = NULL;
  HostRootWrapper *wrapper = NULL;
  HostWindowContext *windowContext = NULL;
  HINSTANCE hostInstance = NULL;
  bool classRegistered = false;
  std::wstring ipcPath;
  bool cleanupDone = false;

  auto cleanupResources = [&](CleanupObservation &cleanup,
                              std::string &cleanupError) -> bool {
    if (cleanupDone) {
      cleanupError = "cleanup routine was invoked more than once";
      return false;
    }
    cleanupDone = true;
    cleanup = CleanupObservation{};
    cleanup.wmDestroyDetachResultHex = "0x0000000000000000";
    cleanup.uiaDisconnectProviderHr = "NOT_ATTEMPTED";
    cleanup.uiaDisconnectProviderBeforeDestroy = false;
    cleanup.providerReleaseWaitTimedOut = false;
    cleanup.totalRefCountBeforeOwnerRelease = 0;
    cleanup.externalReferencesRemaining = 0;

    auto appendCleanupError = [&](const std::string &detail) {
      if (detail.empty()) {
        return;
      }
      if (cleanupError.empty()) {
        cleanupError = detail;
      } else {
        cleanupError += "; " + detail;
      }
    };

    const bool providerAttachedToWindow =
        windowContext != NULL && windowContext->wmGetObjectObserved &&
        windowContext->providerReturnObserved;
    const bool providerWrapperWasPresent = wrapper != NULL;
    bool providerDisconnectSucceeded = true;

    // UiaDisconnectProvider must run while the provider and its HWND are still
    // valid, and WM_GETOBJECT must not return this wrapper during disconnect.
    if (windowContext != NULL && wrapper != NULL) {
      windowContext->wrapper = NULL;
    }
    if (wrapper != NULL) {
      if (providerAttachedToWindow) {
        HRESULT disconnectHr = UiaDisconnectProvider(wrapper);
        cleanup.uiaDisconnectProviderHr = hresultName(disconnectHr);
        cleanup.uiaDisconnectProviderBeforeDestroy = true;
        providerDisconnectSucceeded = disconnectHr == S_OK;
        if (disconnectHr != S_OK) {
          appendCleanupError("UiaDisconnectProvider returned " +
                             cleanup.uiaDisconnectProviderHr);
        }
      }
      bool releaseWaitTimedOut = false;
      waitForWrapperProviderReferencesRelease(wrapper, releaseWaitTimedOut);
      cleanup.providerReleaseWaitTimedOut = releaseWaitTimedOut;
      ULONG refCountBeforeOwnerRelease = wrapper->CurrentRefCount();
      cleanup.totalRefCountBeforeOwnerRelease =
          static_cast<int64_t>(refCountBeforeOwnerRelease);
      if (refCountBeforeOwnerRelease == 0) {
        cleanup.providerWrappersReleased = false;
        appendCleanupError(
            "host root provider wrapper reference counter reached zero before owner release");
        wrapper = NULL;
      } else {
        ULONG remaining = wrapper->Release();
        cleanup.externalReferencesRemaining =
            static_cast<int64_t>(remaining);
        cleanup.providerWrappersReleased = remaining == 0;
        if (!cleanup.providerWrappersReleased) {
          std::ostringstream detail;
          detail << "host root provider wrapper retained external provider-manager "
                    "references after UiaDisconnectProvider before WM_DESTROY detach";
          if (releaseWaitTimedOut) {
            detail << " beyond the bounded "
                   << kWrapperReleaseWaitBudgetMs << "ms release wait";
          }
          detail << " (totalRefCountBeforeOwnerRelease="
                 << refCountBeforeOwnerRelease
                 << ", externalReferencesRemaining=" << remaining
                 << ", providerReleaseWaitTimedOut="
                 << jsonBool(releaseWaitTimedOut)
                 << ", uiaDisconnectProviderBeforeDestroy="
                 << jsonBool(cleanup.uiaDisconnectProviderBeforeDestroy)
                 << ", uiaDisconnectProviderHr="
                 << cleanup.uiaDisconnectProviderHr << ")";
          appendCleanupError(detail.str());
        } else if (releaseWaitTimedOut) {
          appendCleanupError(
              "host root provider wrapper provider-reference release wait timed out beyond the bounded 5000ms release wait even though owner release left no external references");
        }
        wrapper = NULL;
      }
    } else {
      cleanup.providerWrappersReleased = true;
    }

    bool windowWasCreated = hostHwnd != NULL;
    if (windowWasCreated) {
      SetLastError(0);
      BOOL destroyed = DestroyWindow(hostHwnd);
      cleanup.hostWindowDestroyed = destroyed != FALSE;
      if (!cleanup.hostWindowDestroyed) {
        appendCleanupError(win32ErrorDetail("DestroyWindow", GetLastError()));
      }
      cleanup.wmDestroyDetachObserved =
          windowContext != NULL && windowContext->wmDestroyDetachObserved;
      cleanup.wmDestroyDetachResultHex =
          windowContext != NULL ? windowContext->wmDestroyDetachResultHex
                                : "0x0000000000000000";
    } else {
      cleanup.hostWindowDestroyed = true;
      cleanup.wmDestroyDetachObserved = true;
    }

    if (windowContext != NULL) {
      delete windowContext;
      windowContext = NULL;
    }

    if (classRegistered) {
      SetLastError(0);
      cleanup.windowClassUnregistered =
          UnregisterClassW(kHostWindowClass, hostInstance) != 0;
      if (!cleanup.windowClassUnregistered) {
        appendCleanupError(win32ErrorDetail("UnregisterClassW", GetLastError()));
      }
      classRegistered = false;
    } else {
      cleanup.windowClassUnregistered = true;
    }

    if (clientProcessHandle != NULL) {
      if (!clientWaitCompleted) {
        DWORD initialWait = WaitForSingleObject(clientProcessHandle, 1000);
        if (initialWait == WAIT_TIMEOUT) {
          if (!TerminateProcess(clientProcessHandle, 1)) {
            appendCleanupError(
                win32ErrorDetail("TerminateProcess(client cleanup)",
                                 GetLastError()));
          } else if (WaitForSingleObject(clientProcessHandle, 5000) !=
                     WAIT_OBJECT_0) {
            appendCleanupError(
                "client process did not exit within 5000ms during cleanup");
          }
        }
      }
      DWORD exitCode = STILL_ACTIVE;
      if (GetExitCodeProcess(clientProcessHandle, &exitCode) == FALSE) {
        cleanup.clientProcessExited = false;
        appendCleanupError(
            win32ErrorDetail("GetExitCodeProcess(client cleanup)",
                             GetLastError()));
      } else {
        clientExitCode = exitCode;
        cleanup.clientProcessExited = exitCode != STILL_ACTIVE;
      }
      CloseHandle(clientProcessHandle);
      clientProcessHandle = NULL;
    } else {
      cleanup.clientProcessExited = true;
    }

    if (!ipcPath.empty()) {
      SetLastError(0);
      BOOL deleted = DeleteFileW(ipcPath.c_str());
      DWORD deleteError = GetLastError();
      cleanup.clientOutputFileCleaned =
          deleted != FALSE || deleteError == ERROR_FILE_NOT_FOUND ||
          deleteError == ERROR_PATH_NOT_FOUND;
      if (!cleanup.clientOutputFileCleaned) {
        appendCleanupError(
            win32ErrorDetail("DeleteFileW(client IPC)", deleteError));
      }
    } else {
      cleanup.clientOutputFileCleaned = true;
    }

    if (bridge.get() != 0) {
      uint64_t disposedHandle = bridge.dispose();
      cleanup.legacyBridgeDisposed =
          bridgeReasonText(disposedHandle) ==
          "Windows UIA bridge handle is not attached";
      if (!cleanup.legacyBridgeDisposed) {
        appendCleanupError(
            "moui_windows_a11y_native_dispose did not detach the bridge handle");
      }
    } else {
      cleanup.legacyBridgeDisposed = true;
    }

    MouiA11yEngine *rawEngine = engineGuard.get();
    if (rawEngine != NULL) {
      engineGuard.dispose();
      cleanup.engineDisposed = engineGuard.get() == NULL;
      if (!cleanup.engineDisposed) {
        appendCleanupError("engine guard did not clear ownership after dispose");
      }
    } else {
      cleanup.engineDisposed = true;
    }

    oleModule.reset();
    uiaModule.reset();
    com.uninitialize();
    cleanup.comUninitialized = !com.isInitialized();
    if (!cleanup.comUninitialized) {
      appendCleanupError("COM apartment remained initialized after cleanup");
    }

    const bool totalRefCountValid =
        !providerWrapperWasPresent ||
        cleanup.totalRefCountBeforeOwnerRelease >= 1;
    const bool providerDisconnectVerified =
        !providerWrapperWasPresent
            ? cleanup.uiaDisconnectProviderHr == "NOT_ATTEMPTED"
            : providerAttachedToWindow
                  ? cleanup.uiaDisconnectProviderBeforeDestroy &&
                        cleanup.uiaDisconnectProviderHr == "S_OK"
                  : cleanup.uiaDisconnectProviderHr == "NOT_ATTEMPTED" &&
                        !cleanup.uiaDisconnectProviderBeforeDestroy;

    cleanup.cleanupComplete =
        cleanup.wmDestroyDetachObserved &&
        cleanup.wmDestroyDetachResultHex == "0x0000000000000000" &&
        !cleanup.providerReleaseWaitTimedOut &&
        cleanup.externalReferencesRemaining == 0 &&
        totalRefCountValid &&
        providerDisconnectVerified &&
        cleanup.hostWindowDestroyed &&
        cleanup.windowClassUnregistered &&
        cleanup.clientProcessExited &&
        cleanup.clientOutputFileCleaned &&
        cleanup.providerWrappersReleased &&
        providerDisconnectSucceeded &&
        cleanup.legacyBridgeDisposed &&
        cleanup.engineDisposed &&
        cleanup.comUninitialized;
    if (!cleanup.cleanupComplete && cleanupError.empty()) {
      cleanupError =
          "cleanup incomplete: WM_DESTROY/provider-map detach, window/class teardown, client exit, IPC cleanup, provider disconnect before destroy and release accounting, bridge dispose, engine dispose, or COM uninitialization was not verified";
    }
    return cleanup.cleanupComplete;
  };

  auto failureAfterResources = [&](const std::string &stage,
                                   const std::string &detail,
                                   bool enumerationAttempted) {
    CleanupObservation cleanup;
    std::string cleanupError;
    bool cleanupComplete = cleanupResources(cleanup, cleanupError);
    RawProbeResult result = failedResult(stage, detail);
    if (!cleanupComplete) {
      std::string cleanupDetail =
          cleanupError.rfind("cleanup incomplete", 0) == 0
              ? cleanupError
              : "cleanup incomplete: " + cleanupError;
      result.reason += "; " + cleanupDetail;
    }
    result.enumerationAttempted = enumerationAttempted;
    return result;
  };

  hostInstance = GetModuleHandleW(NULL);
  if (hostInstance == NULL) {
    return failureAfterResources(
        "host-window",
        win32ErrorDetail("GetModuleHandleW(host executable)", GetLastError()),
        false);
  }
  WNDCLASSEXW windowClass = {};
  windowClass.cbSize = sizeof(windowClass);
  windowClass.lpfnWndProc = hostWindowProc;
  windowClass.hInstance = hostInstance;
  windowClass.lpszClassName = kHostWindowClass;
  SetLastError(0);
  ATOM classAtom = RegisterClassExW(&windowClass);
  if (classAtom == 0) {
    return failureAfterResources(
        "host-window",
        win32ErrorDetail("RegisterClassExW", GetLastError()), false);
  }
  classRegistered = true;

  IRawElementProviderSimple *ownedRootProvider =
      reinterpret_cast<IRawElementProviderSimple *>(
          static_cast<uintptr_t>(
              moui_windows_a11y_native_root_provider(bridge.get())));
  if (ownedRootProvider == NULL) {
    return failureAfterResources(
        "bridge", "moui_windows_a11y_native_root_provider returned null", false);
  }
  wrapper = new (std::nothrow) HostRootWrapper(ownedRootProvider);
  if (wrapper == NULL) {
    ownedRootProvider->Release();
    return failureAfterResources(
        "bridge", "host provider wrapper allocation failed", false);
  }
  if (!wrapper->valid()) {
    return failureAfterResources(
        "bridge",
        "host provider wrapper could not query its fragment and fragment-root interfaces",
        false);
  }
  windowContext = new (std::nothrow) HostWindowContext(wrapper);
  if (windowContext == NULL) {
    return failureAfterResources(
        "host-window", "host window context allocation failed", false);
  }

  SetLastError(0);
  hostHwnd = CreateWindowExW(
      0, kHostWindowClass, kHostWindowTitle, WS_POPUP, 0, 0, 360, 140, NULL,
      NULL, hostInstance, windowContext);
  if (hostHwnd == NULL) {
    return failureAfterResources(
        "host-window",
        win32ErrorDetail("CreateWindowExW", GetLastError()), false);
  }
  if (!windowContext->hostWindowCreateObserved || windowContext->hwnd != hostHwnd ||
      wrapper->GetHwnd() != hostHwnd) {
    return failureAfterResources(
        "host-window",
        "WM_NCCREATE did not record the created HWND and attach it to the provider wrapper",
        false);
  }

  SendMessageW(hostHwnd, WM_GETOBJECT, 0, UiaRootObjectId);
  if (!windowContext->wmGetObjectObserved ||
      !windowContext->providerReturnObserved) {
    return failureAfterResources(
        "wm-getobject-provider-return",
        "WM_GETOBJECT(UiaRootObjectId) did not produce a nonzero UiaReturnRawElementProvider result",
        false);
  }
  uint64_t providerConnectionKey = 0;
  if (!parseCanonicalUint64Hex16(windowContext->providerReturnResultHex,
                                 providerConnectionKey) ||
      providerConnectionKey == 0) {
    return failureAfterResources(
        "wm-getobject-provider-return",
        "provider return LRESULT was not recorded as a canonical nonzero 16-digit hex value",
        false);
  }

  HostProviderObservation hostProvider = {};
  hostProvider.hostWindowCreateObserved =
      windowContext->hostWindowCreateObserved;
  hostProvider.wmGetObjectObserved = windowContext->wmGetObjectObserved;
  hostProvider.providerReturnObserved = windowContext->providerReturnObserved;
  hostProvider.providerReturnResultNonZero = providerConnectionKey != 0;
  hostProvider.providerReturnResultHex =
      windowContext->providerReturnResultHex;
  hostProvider.osFocusDelivered = false;
  hostProvider.setFocusCalled = wrapper->WasSetFocusCalled();
  if (!queryHostProviderFacts(bridge, wrapper, hostProvider, error)) {
    return failureAfterResources("host-provider-boundary", error, false);
  }
  hostProvider.hostHwndAttached =
      hostProvider.wmGetObjectObserved &&
      hostProvider.providerReturnObserved &&
      !hostProvider.rootHostRawElementProviderNull;
  if (!hostProvider.rootRuntimeIdNull ||
      hostProvider.rootRuntimeIdHr != "S_OK" ||
      !hostProvider.hostHwndAttached ||
      hostProvider.rootHostRawElementProviderNull ||
      hostProvider.rootHostRawElementProviderHr != "S_OK" ||
      !hostProvider.buttonHostRawElementProviderNull ||
      hostProvider.buttonHostRawElementProviderHr != "S_OK" ||
      !hostProvider.toggleHostRawElementProviderNull ||
      hostProvider.toggleHostRawElementProviderHr != "S_OK" ||
      !hostProvider.valueHostRawElementProviderNull ||
      hostProvider.valueHostRawElementProviderHr != "S_OK" ||
      hostProvider.setFocusCalled) {
    return failureAfterResources(
        "host-provider-boundary",
        "host provider host-provider boundary facts did not match the bounded root/child expectation",
        false);
  }

  TreeSnapshot treeBefore;
  if (!snapshotTree(engine, treeBefore, error) ||
      !nodeSnapshotsMatchExpected(treeBefore, error)) {
    return failureAfterResources("engine-tree", error, false);
  }
  int32_t actionCountBefore = moui_a11y_core_action_request_count(engine);
  int32_t focusCountBefore = moui_a11y_core_focus_request_count(engine);
  if (actionCountBefore != 0 || focusCountBefore != 0) {
    return failureAfterResources(
        "action-queue",
        "shared engine queue was not empty before separate client execution (actions=" +
            std::to_string(actionCountBefore) + ", focus=" +
            std::to_string(focusCountBefore) + ")",
        false);
  }

  if (!createIpcFilePath(runId, GetCurrentProcessId(), ipcPath, error)) {
    return failureAfterResources("client-process", error, false);
  }
  uint64_t hwndValue =
      static_cast<uint64_t>(reinterpret_cast<uintptr_t>(hostHwnd));
  std::string hwndDecimal = uint64ToDecimal(hwndValue);
  std::string hwndHex = uint64ToCanonicalHex16(hwndValue);
  std::string serverPidText = std::to_string(GetCurrentProcessId());
  std::wstring commandLine = quoteWindowsArgument(clientWidePath);
  auto appendCommandArg = [&](const std::wstring &argument) {
    commandLine += L" ";
    commandLine += quoteWindowsArgument(argument);
  };
  appendCommandArg(L"--ipc-out");
  appendCommandArg(ipcPath);
  appendCommandArg(L"--server-pid");
  appendCommandArg(asciiToWide(serverPidText));
  appendCommandArg(L"--server-executable");
  appendCommandArg(asciiToWide(kHostExecutable));
  appendCommandArg(L"--host-hwnd-decimal");
  appendCommandArg(asciiToWide(hwndDecimal));
  appendCommandArg(L"--host-hwnd-hex");
  appendCommandArg(asciiToWide(hwndHex));
  appendCommandArg(L"--run-id");
  appendCommandArg(asciiToWide(runId));
  std::vector<wchar_t> commandBuffer(
      commandLine.begin(), commandLine.end());
  commandBuffer.push_back(L'\0');

  STARTUPINFOW startup = {};
  startup.cb = sizeof(startup);
  PROCESS_INFORMATION processInfo = {};
  SetLastError(0);
  BOOL created = CreateProcessW(
      clientWidePath.c_str(), commandBuffer.data(), NULL, NULL, FALSE,
      CREATE_NO_WINDOW | CREATE_UNICODE_ENVIRONMENT, NULL,
      hostDirectory.c_str(), &startup, &processInfo);
  DWORD createError = created ? 0 : GetLastError();
  if (created == FALSE) {
    return failureAfterResources(
        "client-process",
        win32ErrorDetail("CreateProcessW(separate client)", createError),
        false);
  }
  CloseHandle(processInfo.hThread);
  clientProcessHandle = processInfo.hProcess;
  clientLaunched = true;
  uint32_t clientProcessId = processInfo.dwProcessId;
  uint32_t hostProcessId = GetCurrentProcessId();
  if (clientProcessId == hostProcessId) {
    return failureAfterResources(
        "client-process",
        "CreateProcessW reported the same client PID as the host PID", false);
  }

  std::string waitError;
  if (!waitForClientWithMessagePump(clientProcessHandle, clientTimedOut,
                                    clientExitCode, waitError)) {
    return failureAfterResources("client-process", waitError, true);
  }
  clientWaitCompleted = true;
  if (clientTimedOut) {
    return failureAfterResources(
        "client-process",
        "separate client process exceeded the bounded 25000ms execution budget and was terminated",
        true);
  }

  std::string ipcBytes;
  if (!readFileBounded(ipcPath, 65536, ipcBytes, error)) {
    return failureAfterResources(
        "client-process",
        "client exited with code " + std::to_string(clientExitCode) +
            " and its bounded IPC report was unavailable: " + error,
        false);
  }
  FlatJsonObject clientIpc;
  if (!parseFlatJsonObject(ipcBytes, clientIpc, error)) {
    return failureAfterResources("client-process",
                                  "client IPC JSON parse failed: " + error,
                                  true);
  }
  std::string clientStatus;
  if (!validateFlatJsonKeys(clientIpc, error) ||
      !ipcString(clientIpc, "status", clientStatus)) {
    return failureAfterResources(
        "client-process",
        "client IPC report did not carry the required status and exact key set: " +
            error,
        true);
  }
  if (clientStatus == kClientIpcStatusFailed) {
    std::string clientStage;
    std::string clientReason;
    bool hasStage = ipcString(clientIpc, "stage", clientStage) &&
                    !clientStage.empty();
    bool hasReason = ipcString(clientIpc, "reason", clientReason) &&
                     !clientReason.empty();
    return failureAfterResources(
        hasStage ? clientStage : "client-process",
        hasReason ? clientReason
                  : "separate client reported status failed without a reason",
        true);
  }
  if (clientExitCode != 0) {
    return failureAfterResources(
        "client-process",
        "separate client exited with non-zero code " +
            std::to_string(clientExitCode),
        true);
  }
  if (!validateClientIpcBasics(clientIpc, hostProcessId, clientProcessId,
                               hostHwnd, error)) {
    return failureAfterResources(
        "client-process",
        "client IPC identity/basics validation failed: " + error, true);
  }

  ClientAttachmentObservation clientAttachment = {};
  clientAttachment.api = kClientAttachmentApi;
  if (!ipcBool(clientIpc, "enumerationAttempted",
               clientAttachment.enumerationAttempted) ||
      !ipcBool(clientIpc, "elementReturned",
               clientAttachment.elementReturned)) {
    return failureAfterResources(
        "client-process",
        "client IPC attachment enumeration fields have invalid types", true);
  }
  if (!ipcString(clientIpc, "autoSetFocusQueryHr",
                 clientAttachment.autoSetFocusQueryHr) ||
      !ipcString(clientIpc, "autoSetFocusBeforeHr",
                 clientAttachment.autoSetFocusBeforeHr) ||
      !ipcBool(clientIpc, "autoSetFocusBeforeEnabled",
               clientAttachment.autoSetFocusBeforeEnabled) ||
      !ipcString(clientIpc, "autoSetFocusDisableHr",
                 clientAttachment.autoSetFocusDisableHr) ||
      !ipcString(clientIpc, "autoSetFocusAfterHr",
                 clientAttachment.autoSetFocusAfterHr) ||
      !ipcBool(clientIpc, "autoSetFocusAfterEnabled",
               clientAttachment.autoSetFocusAfterEnabled) ||
      !ipcBool(clientIpc, "explicitSetFocusCalled",
               clientAttachment.explicitSetFocusCalled)) {
    return failureAfterResources(
        "client-process",
        "client IPC AutoSetFocus policy fields have invalid types", true);
  }
  std::string skipElementFromHandleHr;
  bool clientPassed = clientStatus == kClientIpcStatusPassed;
  bool clientAttachmentSkip = clientStatus == kClientIpcStatusSkipped;
  if (clientPassed) {
    if (!validateClientIpcPassed(clientIpc, error) ||
        !ipcString(clientIpc, "elementFromHandleHr",
                   clientAttachment.elementFromHandleHr)) {
      return failureAfterResources(
          "client-process",
          "client IPC passed report failed bounded value validation: " + error,
          true);
    }
  } else if (clientAttachmentSkip) {
    if (!validateClientIpcAttachmentSkip(clientIpc, skipElementFromHandleHr,
                                         error)) {
      return failureAfterResources(
          "client-process",
          "client IPC attachment-skip report failed bounded value validation: " +
              error,
          true);
    }
    clientAttachment.elementFromHandleHr = skipElementFromHandleHr;
  } else {
    return failureAfterResources(
        "client-process",
        "client IPC status was not passed or skipped: " + clientStatus, true);
  }

  TreeSnapshot treeAfter;
  if (!snapshotTree(engine, treeAfter, error) ||
      !nodeSnapshotsMatchExpected(treeAfter, error)) {
    return failureAfterResources("server-observation", error, true);
  }
  EngineTreeObservation engineTree = {};
  engineTree.revisionBefore = treeBefore.revision;
  engineTree.revisionAfter = treeAfter.revision;
  engineTree.publishCountBefore = treeBefore.publishCount;
  engineTree.publishCountAfter = treeAfter.publishCount;
  engineTree.nodeCountBefore = treeBefore.nodeCount;
  engineTree.nodeCountAfter = treeAfter.nodeCount;
  engineTree.unchanged = treeSnapshotsEqual(treeBefore, treeAfter);
  engineTree.before = treeBefore.nodes;
  engineTree.after = treeAfter.nodes;

  ActionQueueObservation actionQueue = {};
  actionQueue.countBefore = actionCountBefore;
  actionQueue.countAfter = moui_a11y_core_action_request_count(engine);
  actionQueue.focusRequestCountBefore = focusCountBefore;
  actionQueue.focusRequestCountAfter =
      moui_a11y_core_focus_request_count(engine);
  actionQueue.delta = actionQueue.countAfter - actionQueue.countBefore;
  actionQueue.focusRequestDelta =
      actionQueue.focusRequestCountAfter -
      actionQueue.focusRequestCountBefore;
  if (!engineTree.unchanged || actionQueue.focusRequestDelta != 0) {
    return failureAfterResources(
        "server-observation",
        "host observed unexpected portable-tree drift or focus request delta",
        true);
  }

  if (clientPassed) {
    if (actionQueue.delta != 3) {
      return failureAfterResources(
          "server-observation",
          "host did not observe the expected action-queue delta of 3 (observed " +
              std::to_string(actionQueue.delta) + ")",
          true);
    }
    for (int32_t index = 0; index < actionQueue.countAfter; index++) {
      ActionRecordObservation record;
      if (!readActionRecord(engine, index, record, error) ||
          !validateActionRecord(record,
                                kExpectedActions[index], error)) {
        return failureAfterResources("server-observation", error, true);
      }
      actionQueue.records.push_back(record);
    }
    if (actionQueue.records.size() !=
        sizeof(kExpectedActions) / sizeof(kExpectedActions[0])) {
      return failureAfterResources(
          "server-observation",
          "host action queue record count does not match the three bounded actions",
          true);
    }
  } else if (actionQueue.delta != 0) {
    return failureAfterResources(
        "server-observation",
        "attachment SKIP unexpectedly changed the shared engine action queue",
        true);
  }

  hostProvider.setFocusCalled = wrapper->WasSetFocusCalled();
  hostProvider.osFocusDelivered = false;
  if (hostProvider.setFocusCalled) {
    return failureAfterResources(
        "server-observation",
        "provider SetFocus path was invoked; OS focus must not be claimed",
        true);
  }

  ClientPropertiesObservation clientProperties = {};
  ClientNavigationObservation clientNavigation = {};
  ClientPatternsObservation clientPatterns = {};
  if (clientPassed) {
    clientProperties = clientPropertiesFromIpc(clientIpc);
    clientNavigation = navigationFromIpc(clientIpc);
    clientPatterns = patternsFromIpc(clientIpc);
  }

  CleanupObservation cleanup;
  std::string cleanupError;
  bool cleanupComplete = cleanupResources(cleanup, cleanupError);
  if (!cleanupComplete) {
    return failedResult(
        "cleanup",
        "cleanup incomplete after " +
            std::string(clientPassed ? "passed client observations"
                                     : "client-attachment SKIP") +
            ": " + cleanupError);
  }

  if (clientPassed) {
    std::vector<DiagnosticEntry> diagnostics = passedDiagnostics();
    std::string environment = environmentJson(
        hostProcessId, hostHwnd, hostProvider, clientProcessId,
        clientExecutableVerified, clientIpc, cleanup.cleanupComplete,
        diagnostics);
    std::string observation = passedObservationJson(
        versions, hostProvider, clientAttachment, clientProperties,
        clientNavigation, clientPatterns, actionQueue, engineTree, cleanup);
    return passedResult(environment, observation);
  }

  std::vector<DiagnosticEntry> diagnostics =
      attachmentSkipDiagnostics(skipElementFromHandleHr);
  std::string environment = environmentJson(
      hostProcessId, hostHwnd, hostProvider, clientProcessId,
      clientExecutableVerified, clientIpc, cleanup.cleanupComplete,
      diagnostics);
  std::string observation = attachmentSkipObservationJson(
      versions, hostProvider, clientAttachment, cleanup);
  return attachmentSkipResult(skipElementFromHandleHr, environment,
                              observation);
}

int main(int argc, char **argv) {
  std::string runId;
  if (argc == 3 && strcmp(argv[1], "--run-id") == 0) {
    runId = argv[2];
  }
  RawProbeResult result;
  if (runId != "run-1" && runId != "run-2") {
    result = failedResult(
        "invocation",
        "expected --run-id run-1 or --run-id run-2");
  } else {
    try {
      result = runHost(runId);
    } catch (const std::exception &exception) {
      result = failedResult(
          "exception", std::string("host exception: ") + exception.what());
    } catch (...) {
      result = failedResult("exception", "host threw a non-standard exception");
    }
  }
  std::cout << rawProbeReportJson(result);
  return result.status == "failed" ? 1 : 0;
}
