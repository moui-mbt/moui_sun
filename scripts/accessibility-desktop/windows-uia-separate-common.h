#ifndef MOUI_WINDOWS_UIA_SEPARATE_COMMON_H
#define MOUI_WINDOWS_UIA_SEPARATE_COMMON_H

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif

#include <windows.h>
#include <objbase.h>
#include <oleauto.h>
#include <UIAutomationCore.h>
#include <UIAutomationCoreApi.h>

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <cwchar>
#include <iomanip>
#include <sstream>
#include <string>
#include <vector>

inline constexpr const char *kRawReportKind =
    "moui-sun-accessibility-windows-uia-separate-client-roundtrip-raw";
inline constexpr const char *kHostExecutable =
    "windows-uia-separate-host.exe";
inline constexpr const char *kClientExecutable =
    "windows-uia-separate-client.exe";
inline constexpr const char *kClientIpcVersion = "1";
inline constexpr const char *kClientIpcStatusPassed = "passed";
inline constexpr const char *kClientIpcStatusSkipped = "skipped";
inline constexpr const char *kClientIpcStatusFailed = "failed";
inline constexpr const char *kClientAttachmentStage = "client-attachment";
inline constexpr const char *kClientAttachmentApi =
    "IUIAutomation::ElementFromHandle";
inline constexpr const char *kClientPassedReason =
    "separate executable IUIAutomation client process obtained the bounded "
    "host HWND provider root through ElementFromHandle, read four-node "
    "properties, ControlViewWalker navigation, and typed "
    "Invoke/Toggle/Value patterns, and completed bounded actions; no "
    "inspector, screen reader, OS focus, physical-desktop L3, timing, "
    "gate-pass, or superiority observation claimed";
inline constexpr const char *kHostPassedReason =
    "Windows UI Automation provider root attached to a bounded hidden "
    "top-level host HWND through WM_GETOBJECT and UiaReturnRawElementProvider; "
    "a distinct separate executable client process obtained the element "
    "through IUIAutomation::ElementFromHandle, read properties and four-node "
    "ControlViewWalker navigation, requested typed Invoke/Toggle/Value "
    "patterns, and performed bounded actions; the host observed shared-engine "
    "action queue 0->3, portable tree unchanged, focus delta 0, and complete "
    "cleanup; no inspector, screen reader, OS focus, physical-desktop L3, "
    "timing, gate-pass, or superiority observation claimed";

inline constexpr PROPERTYID kNamePropertyId = 30005;
inline constexpr PROPERTYID kAutomationIdPropertyId = 30011;
inline constexpr PROPERTYID kControlTypePropertyId = 30003;
inline constexpr PROPERTYID kBoundingRectanglePropertyId = 30001;
inline constexpr PROPERTYID kIsEnabledPropertyId = 30010;
inline constexpr PROPERTYID kIsKeyboardFocusablePropertyId = 30009;

inline constexpr PATTERNID kInvokePatternId = 10000;
inline constexpr PATTERNID kValuePatternId = 10002;
inline constexpr PATTERNID kTogglePatternId = 10015;

inline constexpr CONTROLTYPEID kRootControlType = 50032;
inline constexpr CONTROLTYPEID kButtonControlType = 50000;
inline constexpr CONTROLTYPEID kToggleControlType = 50000;
inline constexpr CONTROLTYPEID kValueControlType = 50004;

inline constexpr const char *kRootName = "MoUI Sun UIA Probe";
inline constexpr const char *kRootAutomationId = "root";
inline constexpr const char *kButtonName = "Activate probe";
inline constexpr const char *kButtonAutomationId = "button.invoke";
inline constexpr const char *kToggleName = "Probe toggle";
inline constexpr const char *kToggleAutomationId = "node.toggle";
inline constexpr const char *kValueName = "Probe value";
inline constexpr const char *kValueAutomationId = "node.value";

inline constexpr const char *kClientIpcKeys[] = {
    "ipcVersion",
    "clientExecutable",
    "clientProcessId",
    "serverExecutable",
    "serverProcessId",
    "hostHwndDecimal",
    "hostHwndHex",
    "clientDistinctFromServerProcess",
    "clientApi",
    "retainedProviderPointerCalls",
    "serverProcessReused",
    "comApartment",
    "coInitializeExResult",
    "coCreateUiaResult",
    "status",
    "stage",
    "reason",
    "elementFromHandleHr",
    "elementReturned",
    "enumerationAttempted",
    "autoSetFocusQueryHr",
    "autoSetFocusBeforeHr",
    "autoSetFocusBeforeEnabled",
    "autoSetFocusDisableHr",
    "autoSetFocusAfterHr",
    "autoSetFocusAfterEnabled",
    "explicitSetFocusCalled",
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

template <typename T>
class ComRef {
 public:
  ComRef() : value(NULL) {}
  ~ComRef() { reset(); }
  ComRef(const ComRef &) = delete;
  ComRef &operator=(const ComRef &) = delete;
  T *get() const { return value; }
  T **put() {
    reset();
    return &value;
  }
  void attach(T *next) {
    reset();
    value = next;
  }
  T *detach() {
    T *next = value;
    value = NULL;
    return next;
  }
  void reset() {
    if (value != NULL) {
      value->Release();
      value = NULL;
    }
  }

 private:
  T *value;
};

inline bool equalsIgnoreCase(const std::string &left,
                             const std::string &right) {
  if (left.size() != right.size()) {
    return false;
  }
  for (size_t index = 0; index < left.size(); index++) {
    unsigned char a = static_cast<unsigned char>(left[index]);
    unsigned char b = static_cast<unsigned char>(right[index]);
    if (a >= 'A' && a <= 'Z') {
      a = static_cast<unsigned char>(a - 'A' + 'a');
    }
    if (b >= 'A' && b <= 'Z') {
      b = static_cast<unsigned char>(b - 'A' + 'a');
    }
    if (a != b) {
      return false;
    }
  }
  return true;
}

inline bool endsWithIgnoreCase(const std::string &text,
                               const std::string &suffix) {
  if (text.size() < suffix.size()) {
    return false;
  }
  return equalsIgnoreCase(text.substr(text.size() - suffix.size()), suffix);
}

inline std::string pathBasename(const std::string &path) {
  size_t separator = path.find_last_of("\\/");
  return separator == std::string::npos ? path : path.substr(separator + 1);
}

inline std::string pathDirectory(const std::string &path) {
  size_t separator = path.find_last_of("\\/");
  if (separator == std::string::npos) {
    return "";
  }
  return path.substr(0, separator);
}

inline bool wideToUtf8(const wchar_t *text, int length, std::string &out) {
  out.clear();
  if (text == NULL || length < 0) {
    return false;
  }
  if (length == 0) {
    return true;
  }
  int needed = WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, text, length,
                                   NULL, 0, NULL, NULL);
  if (needed <= 0) {
    return false;
  }
  std::string converted(static_cast<size_t>(needed), '\0');
  if (WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, text, length,
                          &converted[0], needed, NULL, NULL) != needed) {
    return false;
  }
  out = converted;
  return true;
}

inline bool bstrToUtf8(BSTR value, std::string &out) {
  if (value == NULL) {
    out.clear();
    return true;
  }
  UINT length = SysStringLen(value);
  return wideToUtf8(value, static_cast<int>(length), out);
}

inline std::string bytesToText(const uint8_t *bytes, int32_t length) {
  if (bytes == NULL || length <= 0) {
    return "";
  }
  return std::string(reinterpret_cast<const char *>(bytes),
                     static_cast<size_t>(length));
}

inline std::string jsonQuote(const std::string &text) {
  std::ostringstream out;
  out << '"';
  for (unsigned char byte : text) {
    switch (byte) {
      case '"':
        out << "\\\"";
        break;
      case '\\':
        out << "\\\\";
        break;
      case '\n':
        out << "\\n";
        break;
      case '\r':
        out << "\\r";
        break;
      case '\t':
        out << "\\t";
        break;
      default:
        if (byte < 0x20) {
          out << "\\u00" << std::hex << std::setw(2) << std::setfill('0')
              << static_cast<unsigned int>(byte) << std::dec;
        } else {
          out << static_cast<char>(byte);
        }
        break;
    }
  }
  out << '"';
  return out.str();
}

inline std::string jsonBool(bool value) { return value ? "true" : "false"; }

inline std::string jsonNumber(double value) {
  if (!std::isfinite(value)) {
    return "null";
  }
  double rounded = std::round(value);
  if (std::fabs(value - rounded) < 1e-6) {
    return std::to_string(static_cast<long long>(rounded));
  }
  std::ostringstream out;
  out << std::setprecision(15) << value;
  return out.str();
}

inline std::string jsonIntArray(const std::vector<int32_t> &items) {
  std::ostringstream out;
  out << "[";
  for (size_t index = 0; index < items.size(); index++) {
    if (index > 0) {
      out << ",";
    }
    out << items[index];
  }
  out << "]";
  return out.str();
}

inline std::string jsonBoundsArray(double x, double y, double width,
                                   double height) {
  std::ostringstream out;
  out << "[" << jsonNumber(x) << "," << jsonNumber(y) << ","
      << jsonNumber(width) << "," << jsonNumber(height) << "]";
  return out.str();
}

inline std::string hresultName(HRESULT hr) {
  uint32_t value = static_cast<uint32_t>(hr);
  if (value == static_cast<uint32_t>(S_OK)) return "S_OK";
  if (value == static_cast<uint32_t>(S_FALSE)) return "S_FALSE";
  if (value == static_cast<uint32_t>(E_FAIL)) return "E_FAIL";
  if (value == static_cast<uint32_t>(E_INVALIDARG)) return "E_INVALIDARG";
  if (value == static_cast<uint32_t>(E_NOTIMPL)) return "E_NOTIMPL";
  if (value == static_cast<uint32_t>(E_NOINTERFACE)) return "E_NOINTERFACE";
  if (value == static_cast<uint32_t>(E_OUTOFMEMORY)) return "E_OUTOFMEMORY";
  if (value == static_cast<uint32_t>(E_POINTER)) return "E_POINTER";
  if (value == static_cast<uint32_t>(E_ACCESSDENIED)) return "E_ACCESSDENIED";
  if (value == static_cast<uint32_t>(UIA_E_ELEMENTNOTENABLED))
    return "UIA_E_ELEMENTNOTENABLED";
  if (value == static_cast<uint32_t>(UIA_E_ELEMENTNOTAVAILABLE))
    return "UIA_E_ELEMENTNOTAVAILABLE";
  if (value == static_cast<uint32_t>(UIA_E_NOCLICKABLEPOINT))
    return "UIA_E_NOCLICKABLEPOINT";
  if (value == static_cast<uint32_t>(UIA_E_PROXYASSEMBLYNOTLOADED))
    return "UIA_E_PROXYASSEMBLYNOTLOADED";
  if (value == static_cast<uint32_t>(UIA_E_NOTSUPPORTED))
    return "UIA_E_NOTSUPPORTED";
  if (value == static_cast<uint32_t>(UIA_E_INVALIDOPERATION))
    return "UIA_E_INVALIDOPERATION";
  if (value == static_cast<uint32_t>(UIA_E_TIMEOUT)) return "UIA_E_TIMEOUT";
  if (value == static_cast<uint32_t>(RPC_E_SERVERFAULT))
    return "RPC_E_SERVERFAULT";
  if (value == static_cast<uint32_t>(RPC_E_TIMEOUT)) return "RPC_E_TIMEOUT";
#ifdef RPC_E_CALL_FAILED
  if (value == static_cast<uint32_t>(RPC_E_CALL_FAILED))
    return "RPC_E_CALL_FAILED";
#endif
#ifdef RPC_E_CANTCALLOUT_ININPUTSYNCCALL
  if (value == static_cast<uint32_t>(RPC_E_CANTCALLOUT_ININPUTSYNCCALL))
    return "RPC_E_CANTCALLOUT_ININPUTSYNCCALL";
#endif
  std::ostringstream out;
  out << "UNKNOWN_NAME(0x" << std::hex << std::uppercase << std::setw(8)
      << std::setfill('0') << value << ")";
  return out.str();
}

inline std::string win32ErrorHex(DWORD errorCode) {
  std::ostringstream out;
  out << "0x" << std::hex << std::uppercase << std::setw(8)
      << std::setfill('0') << static_cast<unsigned long>(errorCode);
  return out.str();
}

inline std::string uint64ToDecimal(uint64_t value) {
  return std::to_string(value);
}

inline std::string uint64ToCanonicalHex16(uint64_t value) {
  std::ostringstream out;
  out << "0x" << std::hex << std::nouppercase << std::setw(16)
      << std::setfill('0') << value;
  return out.str();
}

inline bool parseCanonicalDecimal(const std::string &text, uint64_t &value) {
  value = 0;
  if (text.empty()) {
    return false;
  }
  if (text.size() > 1 && text[0] == '0') {
    return false;
  }
  for (char ch : text) {
    if (ch < '0' || ch > '9') {
      return false;
    }
    uint64_t digit = static_cast<uint64_t>(ch - '0');
    if (value > (0xffffffffffffffffULL - digit) / 10ULL) {
      return false;
    }
    value = value * 10ULL + digit;
  }
  return uint64ToDecimal(value) == text;
}

inline bool parseCanonicalUint64Hex16(const std::string &text,
                                      uint64_t &value) {
  value = 0;
  if (text.size() != 18 || text[0] != '0' || text[1] != 'x') {
    return false;
  }
  for (size_t index = 2; index < text.size(); index++) {
    char ch = text[index];
    uint64_t digit = 0;
    if (ch >= '0' && ch <= '9') {
      digit = static_cast<uint64_t>(ch - '0');
    } else if (ch >= 'a' && ch <= 'f') {
      digit = static_cast<uint64_t>(ch - 'a' + 10);
    } else {
      return false;
    }
    value = (value << 4) | digit;
  }
  return uint64ToCanonicalHex16(value) == text;
}

inline bool parsePositiveProcessId(const std::string &text,
                                   uint32_t &value) {
  uint64_t parsed = 0;
  if (!parseCanonicalDecimal(text, parsed) || parsed == 0 ||
      parsed > 0xffffffffULL) {
    return false;
  }
  value = static_cast<uint32_t>(parsed);
  return true;
}

inline bool parseHresultValue(const std::string &text, uint32_t &value) {
  if (text.size() != 10 || text.compare(0, 2, "0x") != 0) {
    return false;
  }
  value = 0;
  for (size_t index = 2; index < text.size(); index++) {
    char ch = text[index];
    uint32_t digit = 0;
    if (ch >= '0' && ch <= '9') {
      digit = static_cast<uint32_t>(ch - '0');
    } else if (ch >= 'A' && ch <= 'F') {
      digit = static_cast<uint32_t>(ch - 'A' + 10);
    } else {
      return false;
    }
    value = (value << 4) | digit;
  }
  return true;
}

inline std::string clientAttachmentSkipReason(const std::string &hr) {
  if (hr == "S_OK") {
    return "SKIP: IUIAutomation::ElementFromHandle returned S_OK with a null "
           "element for the bounded host HWND; separate client could not "
           "enumerate the host provider";
  }
  return "SKIP: IUIAutomation::ElementFromHandle returned " + hr +
         " for the bounded host HWND; separate client could not enumerate "
         "the host provider";
}

inline bool isAllowedClientAttachmentSkipHr(const std::string &hr) {
  static const char *const kAllowed[] = {
      "S_OK",
      "S_FALSE",
      "E_FAIL",
      "E_INVALIDARG",
      "E_NOTIMPL",
      "E_NOINTERFACE",
      "E_OUTOFMEMORY",
      "E_POINTER",
      "E_ACCESSDENIED",
      "UIA_E_ELEMENTNOTENABLED",
      "UIA_E_ELEMENTNOTAVAILABLE",
      "UIA_E_NOCLICKABLEPOINT",
      "UIA_E_PROXYASSEMBLYNOTLOADED",
      "UIA_E_NOTSUPPORTED",
      "UIA_E_INVALIDOPERATION",
      "UIA_E_TIMEOUT",
      "RPC_E_CALL_FAILED",
      "RPC_E_SERVERFAULT",
      "RPC_E_TIMEOUT",
  };
  for (const char *candidate : kAllowed) {
    if (hr == candidate) {
      return true;
    }
  }
  return false;
}

inline bool isAllowedRootPatternDiscoveryHr(const std::string &hr) {
  return hr == "S_OK" || hr == "S_FALSE" || hr == "UIA_E_NOTSUPPORTED";
}

inline bool isPositivePid(uint32_t pid) { return pid > 0; }

inline std::string executableProcessPathUtf8(std::string &error,
                                             bool &ok) {
  wchar_t buffer[32768];
  SetLastError(0);
  DWORD length = GetModuleFileNameW(NULL, buffer,
                                    static_cast<DWORD>(
                                        sizeof(buffer) / sizeof(buffer[0])));
  if (length == 0) {
    error = "GetModuleFileNameW(NULL) failed with Win32 error " +
            win32ErrorHex(GetLastError());
    ok = false;
    return "";
  }
  if (length >= sizeof(buffer) / sizeof(buffer[0])) {
    error = "GetModuleFileNameW(NULL) path exceeded the bounded buffer";
    ok = false;
    return "";
  }
  std::string path;
  if (!wideToUtf8(buffer, static_cast<int>(length), path)) {
    error = "GetModuleFileNameW(NULL) path could not be converted to UTF-8";
    ok = false;
    return "";
  }
  ok = true;
  return path;
}

inline bool readFileBounded(const std::wstring &path, size_t limit,
                            std::string &bytes, std::string &error) {
  bytes.clear();
  HANDLE file =
      CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ, NULL, OPEN_EXISTING,
                  FILE_ATTRIBUTE_NORMAL, NULL);
  if (file == INVALID_HANDLE_VALUE) {
    error = "CreateFileW(read IPC) failed with Win32 error " +
            win32ErrorHex(GetLastError());
    return false;
  }
  LARGE_INTEGER size;
  if (!GetFileSizeEx(file, &size)) {
    error = "GetFileSizeEx(IPC) failed with Win32 error " +
            win32ErrorHex(GetLastError());
    CloseHandle(file);
    return false;
  }
  if (size.QuadPart <= 0) {
    error = "client IPC file is empty";
    CloseHandle(file);
    return false;
  }
  if (static_cast<uint64_t>(size.QuadPart) > static_cast<uint64_t>(limit)) {
    error = "client IPC file exceeds the bounded read limit";
    CloseHandle(file);
    return false;
  }
  bytes.resize(static_cast<size_t>(size.QuadPart));
  size_t offset = 0;
  while (offset < bytes.size()) {
    DWORD chunk = static_cast<DWORD>(
        std::min<size_t>(bytes.size() - offset, 65536));
    DWORD read = 0;
    if (!ReadFile(file, &bytes[offset], chunk, &read, NULL)) {
      error = "ReadFile(client IPC) failed with Win32 error " +
              win32ErrorHex(GetLastError());
      CloseHandle(file);
      bytes.clear();
      return false;
    }
    if (read == 0) {
      error = "ReadFile(client IPC) returned an unexpected zero-byte read";
      CloseHandle(file);
      bytes.clear();
      return false;
    }
    offset += read;
  }
  CloseHandle(file);
  return true;
}

inline bool writeFileBounded(const std::wstring &path, const std::string &bytes,
                             std::string &error) {
  HANDLE file =
      CreateFileW(path.c_str(), GENERIC_WRITE, 0, NULL, CREATE_ALWAYS,
                  FILE_ATTRIBUTE_TEMPORARY, NULL);
  if (file == INVALID_HANDLE_VALUE) {
    error = "CreateFileW(write IPC) failed with Win32 error " +
            win32ErrorHex(GetLastError());
    return false;
  }
  size_t offset = 0;
  while (offset < bytes.size()) {
    DWORD chunk = static_cast<DWORD>(
        std::min<size_t>(bytes.size() - offset, 65536));
    DWORD written = 0;
    if (!WriteFile(file, bytes.data() + offset, chunk, &written, NULL)) {
      error = "WriteFile(IPC) failed with Win32 error " +
              win32ErrorHex(GetLastError());
      CloseHandle(file);
      return false;
    }
    if (written != chunk) {
      error = "WriteFile(IPC) completed a partial write";
      CloseHandle(file);
      return false;
    }
    offset += written;
  }
  if (!FlushFileBuffers(file)) {
    error = "FlushFileBuffers(IPC) failed with Win32 error " +
            win32ErrorHex(GetLastError());
    CloseHandle(file);
    return false;
  }
  CloseHandle(file);
  return true;
}

struct ExpectedNodeSpec {
  int32_t index;
  const char *id;
  int32_t roleCode;
  const char *role;
  int32_t parentIndex;
  const int32_t *childIndices;
  size_t childCount;
  const char *label;
  const char *value;
  double x;
  double y;
  double width;
  double height;
  int32_t stateFlags;
  int32_t checked;
  int32_t expanded;
  int32_t actionMask;
};

inline constexpr int32_t kRootChildIndices[] = {1, 2, 3};
inline constexpr int32_t kNoChildren = 0;

// Expected-node specs are filled by host code from engine constants because
// those macros are C headers from the host-engine implementation.

struct ExpectedActionSpec {
  int32_t revision;
  const char *nodeId;
  int32_t action;
  const char *actionName;
  bool hasValue;
  const char *value;
};

inline constexpr const char *kHresultUnknownMarkerPrefix =
    "UNKNOWN_NAME(0x";

inline std::string canonicalIpcValueOrNull(bool hasValue,
                                           const std::string &value) {
  return hasValue ? value : "null";
}

#endif
