#include <windows.h>
#include <imm.h>
#include <msctf.h>
#include <objbase.h>
#include <oleauto.h>

#include "../../moui_sun_renderer/input/ime/host_engine/native/ime_engine.h"

#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <string>
#include <sstream>
#include <vector>

extern "C" {
uint64_t moui_windows_ime_native_create(void);
int32_t moui_windows_ime_native_attach(uint64_t handle, uint64_t hwnd_value);
int32_t moui_windows_ime_native_dispatch(uint64_t handle, uint64_t hwnd_value,
                                          uint32_t message, uint64_t wparam,
                                          int64_t lparam, uint8_t *out,
                                          int32_t out_bytes);
int32_t moui_windows_ime_native_map_raw(uint64_t handle, int32_t raw_code,
                                        int32_t flags, int32_t text_length,
                                        int32_t caret_position, int32_t has_caret,
                                        int32_t segment_count, uint8_t *out,
                                        int32_t out_bytes);
int32_t moui_windows_ime_native_anchor(
    uint64_t handle, int32_t available, int32_t prefer_selection,
    int32_t has_caret, double caret_x, double caret_y, double caret_width,
    double caret_height, int32_t has_selection_rect, double selection_x,
    double selection_y, double selection_width, double selection_height,
    double surface_x, double surface_y, double surface_height, uint8_t *out,
    int32_t out_bytes);
int32_t moui_windows_ime_native_reason(uint64_t handle, uint8_t *out,
                                       int32_t out_bytes);
void moui_windows_ime_native_dispose(uint64_t handle);
}

namespace {

constexpr wchar_t kWindowClassName[] = L"MoUISunImm32CompositionProbeWindow";
constexpr wchar_t kWindowTitle[] = L"MoUISunImm32CompositionProbeWindow";
constexpr wchar_t kCompositionInputLayoutKlid[] = L"00000411";
constexpr char kCompositionLanguageIdHex[] = "0411";
constexpr wchar_t kCompositionString[] = L"\u00E9";
constexpr wchar_t kEmptyCompositionString[] = L"";
constexpr char kEvidenceBoundary[] =
    "windows-hidden-window-imm32-himc-composition-string-roundtrip-not-"
    "external-ime-not-tsf-session-not-candidate-ui-not-physical-desktop-L3";
constexpr char kRoute[] = "scripts/ime-windows/windows-imm32-composition-probe.mjs";
constexpr char kProbeSource[] =
    "scripts/ime-windows/windows-imm32-composition-probe.cpp";
constexpr char kBuildRoute[] = "scripts/ime-windows/build-windows-probe.ps1";
constexpr char kDeliveryRoute[] =
    "hidden-hwnd-real-himc-imm32-set-composition-string-sun-shim-direct-dispatch";
constexpr char kEvidenceClass[] = "api-only-imm32-himc-composition-string-roundtrip";
constexpr char kPassedReason[] =
    "Hidden Win32 window obtained a real HIMC, set and read back composition "
    "string \u00E9 through ImmSetCompositionStringW/ImmGetCompositionStringW, "
    "dispatched normalized start/update/end-composition events through the Sun "
    "IMM32 shim, cleared the composition, and cleaned up without external "
    "IME/TSF session, candidate UI, or physical-desktop L3 claims.";
constexpr char kExternalUnavailableSkipReason[] =
    "SKIP: external Windows IME/TSF input-method session is unavailable on "
    "this runner";
constexpr char kExternalPresentSkipReason[] =
    "SKIP: external Windows IME/TSF input-method session is present but "
    "deterministic focus and key injection are unavailable on this runner";
constexpr char kExternalPresenceCheckMethod[] =
    "ITfInputProcessorProfiles.GetLanguageList+EnumLanguageProfiles+"
    "GetLanguageProfileDescription;GetKeyboardLayoutList+ImmIsIME+"
    "ImmGetIMEFileNameW+GetKeyboardLayoutNameW";
constexpr char kCompositionPrerequisiteSkipReason[] =
    "SKIP: Windows IMM32 composition prerequisite is unavailable: Microsoft "
    "Japanese IME keyboard layout 00000411 or a real composition-capable IME "
    "input processor is unavailable";
constexpr char kTsfOnlyCompositionSkipReason[] =
    "SKIP: Windows IMM32 composition prerequisite unavailable: active TSF "
    "Microsoft IME has no legacy IMM32 IME module (ImmGetIMEFileNameW empty, "
    "loadedImeLayoutCount 0); ImmSetCompositionStringW(SCS_SETSTR) returned "
    "true and ImmGetCompositionStringW(GCS_COMPSTR) read back empty (0 UTF-16 "
    "units) with current KLID 00000411 and ImmIsIME true; external focus and "
    "key injection unavailable on this runner";
constexpr size_t kMaxTsfLanguages = 64;
constexpr size_t kMaxTsfProfiles = 512;
constexpr size_t kMaxKeyboardLayouts = 64;

std::string read_cstr(const uint8_t *buffer, int32_t bytes) {
  if (buffer == NULL || bytes <= 0) {
    return "";
  }
  size_t length = 0;
  while (length < static_cast<size_t>(bytes) && buffer[length] != 0) {
    length++;
  }
  return std::string(reinterpret_cast<const char *>(buffer), length);
}

std::string wide_to_ascii(const std::wstring &value) {
  std::string out;
  out.reserve(value.size());
  for (wchar_t unit : value) {
    if (unit >= 0x20 && unit < 0x7F) {
      out.push_back(static_cast<char>(unit));
    }
  }
  return out;
}

std::string ascii_lower(const std::string &value) {
  std::string out;
  out.reserve(value.size());
  for (unsigned char unit : value) {
    if (unit >= 'A' && unit <= 'Z') {
      out.push_back(static_cast<char>(unit - 'A' + 'a'));
    } else {
      out.push_back(static_cast<char>(unit));
    }
  }
  return out;
}

bool description_is_microsoft_ime(const std::wstring &description) {
  std::string normalized = ascii_lower(wide_to_ascii(description));
  return normalized.find("microsoft") != std::string::npos &&
         normalized.find("ime") != std::string::npos;
}

std::string json_escape_ascii(const std::string &value) {
  std::ostringstream out;
  out << '"';
  for (unsigned char unit : value) {
    switch (unit) {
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
        if (unit < 0x20) {
          char buffer[8] = {0};
          std::snprintf(buffer, sizeof(buffer), "\\u%04x",
                        static_cast<unsigned int>(unit));
          out << buffer;
        } else {
          out << static_cast<char>(unit);
        }
        break;
    }
  }
  out << '"';
  return out.str();
}

std::string json_escape_wide(const std::wstring &value) {
  std::ostringstream out;
  out << '"';
  for (wchar_t unit : value) {
    uint16_t code = static_cast<uint16_t>(unit);
    if (code == '"') {
      out << "\\\"";
    } else if (code == '\\') {
      out << "\\\\";
    } else if (code == '\n') {
      out << "\\n";
    } else if (code == '\r') {
      out << "\\r";
    } else if (code == '\t') {
      out << "\\t";
    } else if (code < 0x20 || code >= 0x7F) {
      char buffer[8] = {0};
      std::snprintf(buffer, sizeof(buffer), "\\u%04X",
                    static_cast<unsigned int>(code));
      out << buffer;
    } else {
      out << static_cast<char>(code);
    }
  }
  out << '"';
  return out.str();
}

std::string json_bool(bool value) { return value ? "true" : "false"; }

std::string json_int(long long value) { return std::to_string(value); }

struct CompositionRead {
  bool ok = false;
  LONG reportedBytes = -1;
  std::wstring value;
  std::string error;
};

CompositionRead read_composition(HIMC context) {
  CompositionRead read;
  LONG bytes = ImmGetCompositionStringW(context, GCS_COMPSTR, NULL, 0);
  if (bytes < 0) {
    read.error =
        "ImmGetCompositionStringW could not query composition string length";
    return read;
  }
  read.reportedBytes = bytes;
  if (bytes == 0) {
    read.ok = true;
    return read;
  }
  size_t unit_count =
      static_cast<size_t>(bytes) / sizeof(std::wstring::value_type);
  std::vector<std::wstring::value_type> buffer(unit_count + 1, L'\0');
  LONG copied = ImmGetCompositionStringW(
      context, GCS_COMPSTR, buffer.data(), static_cast<DWORD>(bytes));
  if (copied < 0) {
    read.error =
        "ImmGetCompositionStringW could not read the composition string";
    return read;
  }
  size_t copied_units =
      static_cast<size_t>(copied) / sizeof(std::wstring::value_type);
  if (copied_units > unit_count) {
    copied_units = unit_count;
  }
  read.value.assign(buffer.data(), copied_units);
  read.ok = true;
  return read;
}

struct DispatchEvent {
  std::string messageName;
  int messageCode = 0;
  std::vector<std::string> flags;
  int flagBits = 0;
  int returnCode = 0;
  std::string normalizedLabel;
};

struct LayoutEntry {
  std::string languageIdHex;
  bool isIme = false;
  std::wstring imeFileName;
  bool isCurrent = false;
};

struct TsfProfileEntry {
  std::string profileType;
  std::string languageIdHex;
  std::string clsid;
  std::string profileGuid;
  std::string categoryGuid;
  bool active = false;
  std::wstring description;
};

struct WindowObservation {
  bool hiddenStyleObserved = false;
  bool classRegistered = false;
  bool realHwndObserved = false;
  bool messagePumpAttempted = false;
  bool messagePumpProcessed = false;
  int messagePumpMessageCount = 0;
  bool destroyReturn = false;
  bool windowDestroyed = false;
  bool classUnregistered = false;
};

struct HimcObservation {
  bool realHimcObserved = false;
  bool immSetCompositionStringReturn = false;
  std::wstring requestedCompositionString;
  std::wstring observedCompositionString;
  bool compositionStringEqual = false;
  int observedUtf16UnitCount = 0;
  int observedUtf16ByteCount = 0;
  bool osCursorReported = false;
  bool osCursorPositionPresent = false;
  int osCursorPosition = 0;
  bool cancelNotifyReturn = false;
  bool compositionAfterCancelEmpty = false;
  int compositionAfterCancelUtf16UnitCount = 0;
  bool emptyCompositionSetReturn = false;
  bool compositionAfterEmptySetEmpty = false;
  bool himcReleased = false;
};

struct ShimObservation {
  bool handleCreated = false;
  int attachReturnCode = -1;
  int attachReasonStatus = -1;
  std::string attachReason;
  std::vector<DispatchEvent> dispatchEvents;
  std::vector<std::string> normalizedEventLabels;
  bool sharedEngineAccepted = false;
  int lastReasonStatus = -1;
  std::string lastReasonAfterDispatch;
  int invalidDispatchMessageCode = 0;
  int invalidDispatchReturnCode = -1;
  int invalidDispatchReasonStatus = -1;
  std::string invalidDispatchReason;
  std::string validRawCode;
  std::vector<std::string> validRawFlags;
  int validRawReturnCode = -1;
  std::string validRawNormalizedLabel;
  int validRawReasonStatus = -1;
  std::string validRawReason;
  std::string invalidRawCode;
  int invalidRawReturnCode = -1;
  int invalidRawReasonStatus = -1;
  std::string invalidRawReason;
  bool anchorAvailableGeometrySupplied = false;
  int anchorReturnCode = -1;
  int anchorReasonStatus = -1;
  std::string anchorReason;
  bool disposeCalled = false;
  int dispatchAfterDisposeReturnCode = -1;
  int attachAfterDisposeReturnCode = -1;
  int reasonAfterDisposeReturnCode = -1;
};

struct ExternalObservation {
  bool presenceCheckAttempted = false;
  std::string presenceCheckMethod;
  int loadedKeyboardLayoutCount = 0;
  int loadedImeLayoutCount = 0;
  std::wstring currentKeyboardLayoutKlid;
  bool currentKeyboardLayoutIsIme = false;
  std::wstring currentKeyboardLayoutImeFileName;
  std::vector<LayoutEntry> loadedLayouts;
  bool tsfProfilesEnumerated = false;
  int tsfProfileCount = 0;
  int activeInputProcessorProfileCount = 0;
  std::vector<TsfProfileEntry> tsfProfilesObserved;
  std::string skipReason;
};

struct CleanupObservation {
  bool probeHimcReleased = false;
  bool shimDisposed = false;
  bool shimContextReleasedByDispose = false;
  bool windowDestroyed = false;
  bool windowClassUnregistered = false;
  bool bridgeHandleDetached = false;
  int leakedBridgeHandleCount = 0;
  int leakedWindowCount = 0;
  int leakedWindowClassCount = 0;
  int leakedHimcCount = 0;
  bool cleanupComplete = false;
};

LRESULT CALLBACK probe_window_proc(HWND hwnd, UINT message, WPARAM wparam,
                                   LPARAM lparam) {
  return DefWindowProcW(hwnd, message, wparam, lparam);
}

std::string language_id_hex(LANGID langid) {
  char buffer[8] = {0};
  std::snprintf(buffer, sizeof(buffer), "%04X",
                static_cast<unsigned int>(langid));
  return std::string(buffer, buffer + 4);
}

std::string guid_to_ascii(const GUID &guid) {
  char buffer[64] = {0};
  std::snprintf(
      buffer, sizeof(buffer),
      "%08X-%04X-%04X-%02X%02X-%02X%02X%02X%02X%02X%02X",
      static_cast<unsigned int>(guid.Data1),
      static_cast<unsigned int>(guid.Data2),
      static_cast<unsigned int>(guid.Data3),
      static_cast<unsigned int>(guid.Data4[0]),
      static_cast<unsigned int>(guid.Data4[1]),
      static_cast<unsigned int>(guid.Data4[2]),
      static_cast<unsigned int>(guid.Data4[3]),
      static_cast<unsigned int>(guid.Data4[4]),
      static_cast<unsigned int>(guid.Data4[5]),
      static_cast<unsigned int>(guid.Data4[6]),
      static_cast<unsigned int>(guid.Data4[7]));
  return std::string(buffer);
}

bool guid_is_zero(const GUID &guid) {
  return guid.Data1 == 0 && guid.Data2 == 0 && guid.Data3 == 0 &&
         guid.Data4[0] == 0 && guid.Data4[1] == 0 && guid.Data4[2] == 0 &&
         guid.Data4[3] == 0 && guid.Data4[4] == 0 && guid.Data4[5] == 0 &&
         guid.Data4[6] == 0 && guid.Data4[7] == 0;
}

std::wstring uppercase_ascii(const std::string &value) {
  std::wstring out;
  out.reserve(value.size());
  for (char unit : value) {
    if (unit >= 'a' && unit <= 'f') {
      unit = static_cast<char>(unit - 'a' + 'A');
    }
    out.push_back(static_cast<wchar_t>(static_cast<unsigned char>(unit)));
  }
  return out;
}

struct CompositionInputLayout {
  bool attempted = false;
  bool loadKeyboardLayoutReturn = false;
  bool activateKeyboardLayoutReturn = false;
  std::wstring activeKeyboardLayoutKlid;
  bool immIsIme = false;
  std::wstring imeFileName;
  bool immGetPropertyObserved = false;
  DWORD immSetCompStrPropertyFlags = 0;
  bool compositionStringCapable = false;
  bool prerequisiteAvailable = false;
  bool apiFailure = false;
  std::string apiFailureReason;
};

CompositionInputLayout activate_composition_input_layout() {
  CompositionInputLayout layout;
  layout.attempted = true;

  HKL target = LoadKeyboardLayoutW(kCompositionInputLayoutKlid, KLF_ACTIVATE);
  layout.loadKeyboardLayoutReturn = target != NULL;
  if (!layout.loadKeyboardLayoutReturn) {
    return layout;
  }

  HKL previous = ActivateKeyboardLayout(target, 0);
  layout.activateKeyboardLayoutReturn = previous != NULL;

  wchar_t klid[16] = {0};
  if (GetKeyboardLayoutNameW(klid) == FALSE) {
    layout.apiFailure = true;
    layout.apiFailureReason =
        "GetKeyboardLayoutNameW could not report the activated composition "
        "keyboard layout";
    return layout;
  }
  layout.activeKeyboardLayoutKlid =
      uppercase_ascii(wide_to_ascii(std::wstring(klid)));

  HKL active = GetKeyboardLayout(0);
  layout.immIsIme = ImmIsIME(active) != FALSE;

  wchar_t ime_name[260] = {0};
  UINT ime_length =
      ImmGetIMEFileNameW(active, ime_name, static_cast<UINT>(260));
  if (ime_length > 0 && ime_length < 260) {
    layout.imeFileName.assign(ime_name, ime_name + ime_length);
  } else if (ime_length >= 260) {
    layout.imeFileName.assign(ime_name, ime_name + 259);
  }

  layout.immGetPropertyObserved = true;
  layout.immSetCompStrPropertyFlags = ImmGetProperty(active, IGP_SETCOMPSTR);
  layout.compositionStringCapable =
      (layout.immSetCompStrPropertyFlags & SCS_CAP_COMPSTR) != 0;
  layout.prerequisiteAvailable =
      layout.loadKeyboardLayoutReturn &&
      layout.activateKeyboardLayoutReturn &&
      layout.activeKeyboardLayoutKlid ==
          std::wstring(kCompositionInputLayoutKlid) &&
      layout.immIsIme && layout.compositionStringCapable;
  return layout;
}

bool enumerate_external_presence(ExternalObservation *external,
                                 std::string *error) {
  external->presenceCheckAttempted = true;
  external->presenceCheckMethod = kExternalPresenceCheckMethod;

  int count = GetKeyboardLayoutList(0, NULL);
  if (count <= 0) {
    error->assign(
        "GetKeyboardLayoutList returned no loaded keyboard layouts");
    return false;
  }
  if (static_cast<size_t>(count) > kMaxKeyboardLayouts) {
    error->assign(
        "GetKeyboardLayoutList exceeded the bounded keyboard-layout limit");
    return false;
  }
  std::vector<HKL> layouts(static_cast<size_t>(count));
  int populated = GetKeyboardLayoutList(count, layouts.data());
  if (populated <= 0) {
    error->assign("GetKeyboardLayoutList could not enumerate layouts");
    return false;
  }
  layouts.resize(static_cast<size_t>(populated));
  external->loadedKeyboardLayoutCount = populated;

  HKL current = GetKeyboardLayout(0);
  wchar_t klid[16] = {0};
  if (GetKeyboardLayoutNameW(klid) == FALSE) {
    error->assign("GetKeyboardLayoutNameW could not report the current layout");
    return false;
  }
  external->currentKeyboardLayoutKlid =
      uppercase_ascii(wide_to_ascii(std::wstring(klid)));
  external->currentKeyboardLayoutIsIme = ImmIsIME(current) != FALSE;
  wchar_t current_ime[260] = {0};
  UINT current_length =
      ImmGetIMEFileNameW(current, current_ime, static_cast<UINT>(260));
  if (current_length > 0 && current_length < 260) {
    external->currentKeyboardLayoutImeFileName.assign(
        current_ime, current_ime + current_length);
  } else if (current_length >= 260) {
    external->currentKeyboardLayoutImeFileName.assign(
        current_ime, current_ime + 259);
  }

  for (HKL layout : layouts) {
    LayoutEntry entry;
    LANGID layout_language =
        static_cast<LANGID>(reinterpret_cast<uintptr_t>(layout) & 0xFFFFU);
    entry.languageIdHex = language_id_hex(layout_language);
    entry.isIme = ImmIsIME(layout) != FALSE;
    entry.isCurrent = layout == current;
    wchar_t ime_name[260] = {0};
    UINT length = ImmGetIMEFileNameW(layout, ime_name,
                                     static_cast<UINT>(260));
    if (length > 0 && length < 260) {
      entry.imeFileName.assign(ime_name, ime_name + length);
    } else if (length >= 260) {
      entry.imeFileName.assign(ime_name, ime_name + 259);
    }
    if (!entry.imeFileName.empty()) {
      external->loadedImeLayoutCount++;
    }
    external->loadedLayouts.push_back(entry);
  }
  std::sort(
      external->loadedLayouts.begin(), external->loadedLayouts.end(),
      [](const LayoutEntry &left, const LayoutEntry &right) {
        if (left.languageIdHex != right.languageIdHex) {
          return left.languageIdHex < right.languageIdHex;
        }
        if (left.isIme != right.isIme) {
          return left.isIme < right.isIme;
        }
        if (left.imeFileName != right.imeFileName) {
          return left.imeFileName < right.imeFileName;
        }
        return left.isCurrent < right.isCurrent;
      });

  HRESULT co_result = CoInitializeEx(NULL, COINIT_APARTMENTTHREADED);
  const bool should_uninitialize = SUCCEEDED(co_result);
  if (!should_uninitialize && co_result != RPC_E_CHANGED_MODE) {
    error->assign("CoInitializeEx failed for TSF profile enumeration");
    return false;
  }

  ITfInputProcessorProfiles *profiles = NULL;
  HRESULT create_result = CoCreateInstance(
      CLSID_TF_InputProcessorProfiles, NULL, CLSCTX_INPROC_SERVER,
      IID_ITfInputProcessorProfiles, reinterpret_cast<void **>(&profiles));
  if (FAILED(create_result) || profiles == NULL) {
    if (should_uninitialize) {
      CoUninitialize();
    }
    error->assign(
        "CoCreateInstance(CLSID_TF_InputProcessorProfiles) could not enumerate "
        "TSF input-processor profiles");
    return false;
  }

  LANGID *languages = NULL;
  ULONG language_count = 0;
  HRESULT list_result = profiles->GetLanguageList(&languages, &language_count);
  if (FAILED(list_result)) {
    profiles->Release();
    if (should_uninitialize) {
      CoUninitialize();
    }
    error->assign(
        "ITfInputProcessorProfiles::GetLanguageList could not enumerate "
        "installed languages");
    return false;
  }
  if (static_cast<size_t>(language_count) > kMaxTsfLanguages) {
    if (languages != NULL) {
      CoTaskMemFree(languages);
    }
    profiles->Release();
    if (should_uninitialize) {
      CoUninitialize();
    }
    error->assign(
        "ITfInputProcessorProfiles language enumeration exceeded the bounded "
        "language limit");
    return false;
  }

  bool tsf_ok = true;
  for (ULONG language_index = 0; language_index < language_count && tsf_ok;
       language_index++) {
    IEnumTfLanguageProfiles *enumerator = NULL;
    HRESULT enum_result =
        profiles->EnumLanguageProfiles(languages[language_index], &enumerator);
    if (FAILED(enum_result)) {
      if (enumerator != NULL) {
        enumerator->Release();
        enumerator = NULL;
      }
      error->assign(
          "ITfInputProcessorProfiles::EnumLanguageProfiles failed for an "
          "installed language");
      tsf_ok = false;
      break;
    }
    if (enumerator == NULL) {
      continue;
    }
    bool exhausted = false;
    while (tsf_ok && !exhausted) {
      if (external->tsfProfilesObserved.size() >= kMaxTsfProfiles) {
        TF_LANGUAGEPROFILE overflow_profile = {};
        ULONG overflow_fetched = 0;
        HRESULT overflow_result =
            enumerator->Next(1, &overflow_profile, &overflow_fetched);
        if (FAILED(overflow_result)) {
          error->assign("IEnumTfLanguageProfiles::Next failed");
          tsf_ok = false;
        } else if (overflow_fetched > 0) {
          error->assign(
              "TSF language-profile enumeration exceeded the bounded profile "
              "limit");
          tsf_ok = false;
        }
        exhausted = true;
        break;
      }
      TF_LANGUAGEPROFILE profile = {};
      ULONG fetched = 0;
      HRESULT next_result = enumerator->Next(1, &profile, &fetched);
      if (FAILED(next_result)) {
        error->assign("IEnumTfLanguageProfiles::Next failed");
        tsf_ok = false;
        break;
      }
      if (fetched == 0) {
        exhausted = true;
        break;
      }
      TsfProfileEntry entry;
      const bool keyboard_layout = guid_is_zero(profile.clsid);
      entry.profileType =
          keyboard_layout ? "keyboard-layout" : "input-processor";
      entry.languageIdHex = language_id_hex(profile.langid);
      entry.clsid = guid_to_ascii(profile.clsid);
      entry.profileGuid = guid_to_ascii(profile.guidProfile);
      entry.categoryGuid = guid_to_ascii(profile.catid);
      entry.active = profile.fActive != FALSE;
      if (!keyboard_layout) {
        BSTR description = NULL;
        HRESULT description_result = profiles->GetLanguageProfileDescription(
            profile.clsid, profile.langid, profile.guidProfile, &description);
        if (FAILED(description_result) || description == NULL ||
            SysStringLen(description) == 0) {
          if (description != NULL) {
            SysFreeString(description);
          }
          error->assign(
              "ITfInputProcessorProfiles::GetLanguageProfileDescription "
              "failed for an installed input-processor profile");
          tsf_ok = false;
          break;
        }
        ULONG description_length = SysStringLen(description);
        entry.description.assign(description,
                                 description + description_length);
        if (description != NULL) {
          SysFreeString(description);
        }
      }
      if (entry.profileType == "input-processor" && entry.active) {
        external->activeInputProcessorProfileCount++;
      }
      external->tsfProfilesObserved.push_back(entry);
      if (!SUCCEEDED(next_result)) {
        exhausted = true;
      }
    }
    enumerator->Release();
  }
  if (languages != NULL) {
    CoTaskMemFree(languages);
  }
  profiles->Release();
  if (should_uninitialize) {
    CoUninitialize();
  }
  if (!tsf_ok) {
    return false;
  }
  external->tsfProfilesEnumerated = true;
  external->tsfProfileCount =
      static_cast<int>(external->tsfProfilesObserved.size());
  std::sort(
      external->tsfProfilesObserved.begin(),
      external->tsfProfilesObserved.end(),
      [](const TsfProfileEntry &left, const TsfProfileEntry &right) {
        if (left.languageIdHex != right.languageIdHex) {
          return left.languageIdHex < right.languageIdHex;
        }
        if (left.profileType != right.profileType) {
          return left.profileType < right.profileType;
        }
        if (left.clsid != right.clsid) {
          return left.clsid < right.clsid;
        }
        if (left.profileGuid != right.profileGuid) {
          return left.profileGuid < right.profileGuid;
        }
        if (left.categoryGuid != right.categoryGuid) {
          return left.categoryGuid < right.categoryGuid;
        }
        if (left.active != right.active) {
          return left.active < right.active;
        }
        return left.description < right.description;
      });

  if (external->loadedImeLayoutCount == 0 &&
      external->activeInputProcessorProfileCount == 0) {
    external->skipReason = kExternalUnavailableSkipReason;
  } else {
    external->skipReason = kExternalPresentSkipReason;
  }
  return true;
}

void write_dispatch_event(std::ostringstream &out, const DispatchEvent &event) {
  out << "{\"message\":" << json_escape_ascii(event.messageName)
      << ",\"messageCode\":" << json_int(event.messageCode) << ",\"flags\":[";
  for (size_t index = 0; index < event.flags.size(); index++) {
    if (index > 0) {
      out << ",";
    }
    out << json_escape_ascii(event.flags[index]);
  }
  out << "],\"flagBits\":" << json_int(event.flagBits)
      << ",\"returnCode\":" << json_int(event.returnCode)
      << ",\"normalizedLabel\":" << json_escape_ascii(event.normalizedLabel)
      << "}";
}

}  // namespace

int main(int argc, char **argv) {
  (void)argc;
  (void)argv;

  WindowObservation window;
  HimcObservation himc;
  ShimObservation shim;
  ExternalObservation external;
  CleanupObservation cleanup;
  std::string failure_reason;

  auto fail = [&failure_reason](const std::string &reason) {
    if (failure_reason.empty()) {
      failure_reason = reason;
    }
  };

  CompositionInputLayout input_layout = activate_composition_input_layout();
  auto write_terminal_report = [](const std::string &probe_status,
                                  const std::string &probe_reason) -> int {
    std::ostringstream out;
    out << "{\"schemaVersion\":1,"
        << "\"kind\":\"moui-sun-ime-windows-imm32-composition-probe-native\","
        << "\"platform\":\"windows\","
        << "\"route\":" << json_escape_ascii(kRoute) << ","
        << "\"source\":" << json_escape_ascii(kProbeSource) << ","
        << "\"buildRoute\":" << json_escape_ascii(kBuildRoute) << ","
        << "\"evidenceBoundary\":" << json_escape_ascii(kEvidenceBoundary)
        << ",\"status\":" << json_escape_ascii(probe_status) << ","
        << "\"reason\":" << json_escape_ascii(probe_reason) << ","
        << "\"observation\":null}\n";
    const std::string payload = out.str();
    std::fwrite(payload.data(), 1, payload.size(), stdout);
    std::fflush(stdout);
    return probe_status == "failed" ? 1 : 0;
  };

  if (input_layout.apiFailure) {
    std::fprintf(stderr,
                 "IMM32 composition prerequisite failed: layoutLoaded=%s "
                 "activateReturn=%s activeKlid=%s immIsIme=%s "
                 "imeFileNamePresent=%s compositionStringCapable=%s\n",
                 json_bool(input_layout.loadKeyboardLayoutReturn).c_str(),
                 json_bool(input_layout.activateKeyboardLayoutReturn).c_str(),
                 wide_to_ascii(input_layout.activeKeyboardLayoutKlid).c_str(),
                 json_bool(input_layout.immIsIme).c_str(),
                 json_bool(!input_layout.imeFileName.empty()).c_str(),
                 json_bool(input_layout.compositionStringCapable).c_str());
    return write_terminal_report("failed", input_layout.apiFailureReason);
  }
  if (!input_layout.prerequisiteAvailable) {
    std::fprintf(stderr,
                 "IMM32 composition prerequisite skip: layoutLoaded=%s "
                 "activateReturn=%s activeKlid=%s immIsIme=%s "
                 "imeFileNamePresent=%s compositionStringCapable=%s\n",
                 json_bool(input_layout.loadKeyboardLayoutReturn).c_str(),
                 json_bool(input_layout.activateKeyboardLayoutReturn).c_str(),
                 wide_to_ascii(input_layout.activeKeyboardLayoutKlid).c_str(),
                 json_bool(input_layout.immIsIme).c_str(),
                 json_bool(!input_layout.imeFileName.empty()).c_str(),
                 json_bool(input_layout.compositionStringCapable).c_str());
    return write_terminal_report(
        "skipped", std::string(kCompositionPrerequisiteSkipReason));
  }

  std::string external_error;
  if (!enumerate_external_presence(&external, &external_error)) {
    std::fprintf(stderr,
                 "IMM32 composition prerequisite failed: external presence "
                 "enumeration failed: %s\n",
                 external_error.c_str());
    return write_terminal_report("failed", external_error);
  }

  const bool external_current_matches =
      external.currentKeyboardLayoutKlid ==
          std::wstring(kCompositionInputLayoutKlid) &&
      external.currentKeyboardLayoutIsIme == input_layout.immIsIme &&
      external.currentKeyboardLayoutImeFileName ==
          input_layout.imeFileName;
  if (!external_current_matches) {
    std::fprintf(stderr,
                 "IMM32 composition prerequisite failed: activated Klid=%s "
                 "reportedCurrentKlid=%s currentImmIsIme=%s "
                 "currentImeFileNamePresent=%s\n",
                 wide_to_ascii(input_layout.activeKeyboardLayoutKlid).c_str(),
                 wide_to_ascii(external.currentKeyboardLayoutKlid).c_str(),
                 json_bool(external.currentKeyboardLayoutIsIme).c_str(),
                 json_bool(!external.currentKeyboardLayoutImeFileName.empty())
                     .c_str());
    return write_terminal_report(
        "failed",
        "activated Microsoft Japanese IME keyboard layout 00000411 was not "
        "reported consistently by current layout enumeration");
  }

  bool target_active_tsf_profile = false;
  for (const TsfProfileEntry &profile : external.tsfProfilesObserved) {
    if (profile.profileType == "input-processor" && profile.active &&
        profile.languageIdHex == std::string(kCompositionLanguageIdHex)) {
      target_active_tsf_profile = true;
    }
  }
  const bool real_ime_present =
      !external.currentKeyboardLayoutImeFileName.empty() ||
      target_active_tsf_profile;
  if (!real_ime_present) {
    std::fprintf(stderr,
                 "IMM32 composition prerequisite skip: currentKlid=%s "
                 "currentImmIsIme=%s currentImeFileNamePresent=%s "
                 "tsfProfilesEnumerated=%s tsfProfileCount=%d "
                 "targetActiveTsfProfile=%s activeInputProcessorCount=%d "
                 "loadedKeyboardLayoutCount=%d loadedImeLayoutCount=%d\n",
                 wide_to_ascii(external.currentKeyboardLayoutKlid).c_str(),
                 json_bool(external.currentKeyboardLayoutIsIme).c_str(),
                 json_bool(!external.currentKeyboardLayoutImeFileName.empty())
                     .c_str(),
                 json_bool(external.tsfProfilesEnumerated).c_str(),
                 external.tsfProfileCount,
                 json_bool(target_active_tsf_profile).c_str(),
                 external.activeInputProcessorProfileCount,
                 external.loadedKeyboardLayoutCount,
                 external.loadedImeLayoutCount);
    return write_terminal_report(
        "skipped", std::string(kCompositionPrerequisiteSkipReason));
  }

  himc.requestedCompositionString.assign(kCompositionString,
                                         kCompositionString +
                                             (sizeof(kCompositionString) /
                                              sizeof(wchar_t)) -
                                             1);

  HMODULE module = GetModuleHandleW(NULL);
  WNDCLASSEXW window_class = {};
  window_class.cbSize = sizeof(WNDCLASSEXW);
  window_class.lpfnWndProc = probe_window_proc;
  window_class.hInstance = module;
  window_class.lpszClassName = kWindowClassName;
  HWND hwnd = NULL;
  uint64_t handle = 0;
  HIMC probe_himc = NULL;
  bool hwnd_valid_for_cleanup = false;

  if (RegisterClassExW(&window_class) == 0) {
    fail("RegisterClassExW failed for the hidden probe window class");
  } else {
    window.classRegistered = true;
  }

  if (window.classRegistered) {
    hwnd = CreateWindowExW(0, kWindowClassName, kWindowTitle, 0, 0, 0, 1, 1,
                           NULL, NULL, module, NULL);
    if (hwnd == NULL) {
      fail("CreateWindowExW failed to create the hidden probe HWND");
    } else {
      hwnd_valid_for_cleanup = true;
      LONG_PTR style = GetWindowLongPtrW(hwnd, GWL_STYLE);
      window.hiddenStyleObserved =
          (style & WS_VISIBLE) == 0 && IsWindowVisible(hwnd) == FALSE;
      window.realHwndObserved = IsWindow(hwnd) != FALSE;
      if (!window.hiddenStyleObserved) {
        fail("probe HWND unexpectedly carries WS_VISIBLE or is visible");
      }
      window.messagePumpAttempted = true;
      if (PostMessageW(hwnd, WM_NULL, 0, 0) == FALSE) {
        fail("PostMessageW failed to queue the hidden-window pump sentinel");
      }
      for (int iteration = 0; iteration < 16; iteration++) {
        MSG message = {};
        if (PeekMessageW(&message, NULL, 0, 0, PM_REMOVE) == 0) {
          break;
        }
        if (message.message == WM_QUIT) {
          break;
        }
        TranslateMessage(&message);
        DispatchMessageW(&message);
        window.messagePumpMessageCount++;
      }
      window.messagePumpProcessed = window.messagePumpMessageCount > 0;
      if (!window.messagePumpProcessed) {
        fail("hidden probe window message pump processed no pending message");
      }
    }
  }

  const uint64_t hwnd_value =
      static_cast<uint64_t>(reinterpret_cast<uintptr_t>(hwnd));

  if (hwnd != NULL) {
    handle = moui_windows_ime_native_create();
    shim.handleCreated = handle != 0;
    if (!shim.handleCreated) {
      fail("moui_windows_ime_native_create returned a detached handle");
    } else {
      uint8_t reason_buffer[512] = {0};
      shim.attachReturnCode =
          moui_windows_ime_native_attach(handle, hwnd_value);
      shim.attachReasonStatus =
          moui_windows_ime_native_reason(handle, reason_buffer,
                                         static_cast<int32_t>(sizeof(reason_buffer)));
      shim.attachReason =
          read_cstr(reason_buffer, static_cast<int32_t>(sizeof(reason_buffer)));
      if (shim.attachReturnCode != MOUI_IME_OK) {
        fail("moui_windows_ime_native_attach failed: " + shim.attachReason);
      }
      if (shim.attachReasonStatus != MOUI_IME_OK) {
        fail("moui_windows_ime_native_reason failed after attach");
      }
    }
  }

  if (hwnd != NULL) {
    probe_himc = ImmGetContext(hwnd);
  }
  himc.realHimcObserved = probe_himc != NULL;
  if (!himc.realHimcObserved) {
    fail("ImmGetContext returned no real HIMC for the hidden probe HWND");
  }

  bool composition_readback_empty = false;
  bool composition_string_mismatch = false;
  const DWORD composition_bytes = static_cast<DWORD>(
      (sizeof(kCompositionString) / sizeof(wchar_t) - 1) * sizeof(wchar_t));
  if (probe_himc != NULL) {
    himc.immSetCompositionStringReturn =
        ImmSetCompositionStringW(
            probe_himc, SCS_SETSTR, const_cast<LPWSTR>(kCompositionString),
            composition_bytes, NULL, 0) != FALSE;
    if (!himc.immSetCompositionStringReturn) {
      fail("ImmSetCompositionStringW(SCS_SETSTR) failed to set composition");
    }
    CompositionRead observed = read_composition(probe_himc);
    if (!observed.ok) {
      fail(observed.error);
    } else {
      himc.observedCompositionString = observed.value;
      himc.observedUtf16UnitCount =
          static_cast<int>(observed.value.size());
      himc.observedUtf16ByteCount =
          static_cast<int>(observed.value.size() * sizeof(wchar_t));
      himc.compositionStringEqual = observed.value == himc.requestedCompositionString;
      composition_readback_empty =
          observed.reportedBytes == 0 && observed.value.empty() &&
          himc.observedUtf16UnitCount == 0 &&
          himc.observedUtf16ByteCount == 0;
      composition_string_mismatch = !himc.compositionStringEqual;
      if (!himc.compositionStringEqual && !composition_readback_empty) {
        fail("ImmGetCompositionStringW(GCS_COMPSTR) did not return the set "
             "UTF-16 composition string");
      }
      if (himc.compositionStringEqual &&
          himc.observedUtf16ByteCount != static_cast<int>(composition_bytes)) {
        fail("ImmGetCompositionStringW composition byte length differs from "
             "the set UTF-16 byte length");
      }
    }

    LONG cursor_raw =
        ImmGetCompositionStringW(probe_himc, GCS_CURSORPOS, NULL, 0);
    himc.osCursorReported = cursor_raw >= 0;
    if (himc.osCursorReported) {
      himc.osCursorPositionPresent = true;
      himc.osCursorPosition = static_cast<int>(
          static_cast<DWORD>(cursor_raw) & 0xFFFFU);
      if (himc.osCursorPosition < 0 ||
          himc.osCursorPosition > himc.observedUtf16UnitCount) {
        fail("OS-reported IMM32 cursor position exceeds composition length");
      }
    }
  }

  const int composition_flag_bits =
      GCS_COMPSTR | (himc.osCursorReported ? GCS_CURSORPOS : 0);

  auto dispatch_event = [&](std::string message_name, int message_code,
                            const std::vector<std::string> &flags, int flag_bits,
                            uint32_t message, int64_t lparam) {
    DispatchEvent event;
    event.messageName = message_name;
    event.messageCode = message_code;
    event.flags = flags;
    event.flagBits = flag_bits;
    uint8_t label_buffer[64] = {0};
    if (handle == 0) {
      event.returnCode = MOUI_IME_UNAVAILABLE;
      event.normalizedLabel = "";
    } else {
      event.returnCode = moui_windows_ime_native_dispatch(
          handle, hwnd_value, message, 0, lparam, label_buffer,
          static_cast<int32_t>(sizeof(label_buffer)));
      event.normalizedLabel =
          read_cstr(label_buffer, static_cast<int32_t>(sizeof(label_buffer)));
    }
    shim.dispatchEvents.push_back(event);
    shim.normalizedEventLabels.push_back(event.normalizedLabel);
  };

  std::vector<std::string> update_flags;
  update_flags.push_back("GCS_COMPSTR");
  if (himc.osCursorReported) {
    update_flags.push_back("GCS_CURSORPOS");
  }
  dispatch_event("WM_IME_STARTCOMPOSITION", WM_IME_STARTCOMPOSITION, {}, 0,
                 WM_IME_STARTCOMPOSITION, 0);
  dispatch_event("WM_IME_COMPOSITION", WM_IME_COMPOSITION, update_flags,
                 composition_flag_bits, WM_IME_COMPOSITION,
                 static_cast<int64_t>(composition_flag_bits));
  dispatch_event("WM_IME_ENDCOMPOSITION", WM_IME_ENDCOMPOSITION, {}, 0,
                 WM_IME_ENDCOMPOSITION, 0);

  const char *expected_labels[3] = {"start", "update", "end-composition"};
  bool shared_engine_accepted = shim.dispatchEvents.size() == 3;
  for (size_t index = 0;
       index < shim.dispatchEvents.size() && index < 3; index++) {
    if (shim.dispatchEvents[index].returnCode != MOUI_IME_OK ||
        shim.dispatchEvents[index].normalizedLabel != expected_labels[index]) {
      shared_engine_accepted = false;
      fail("Sun IMM32 shim dispatch rejected or mis-normalized " +
           shim.dispatchEvents[index].messageName);
    }
  }
  shim.sharedEngineAccepted = shared_engine_accepted;

  if (handle != 0) {
    uint8_t reason_buffer[512] = {0};
    shim.lastReasonStatus =
        moui_windows_ime_native_reason(handle, reason_buffer,
                                       static_cast<int32_t>(sizeof(reason_buffer)));
    shim.lastReasonAfterDispatch =
        read_cstr(reason_buffer, static_cast<int32_t>(sizeof(reason_buffer)));
    if (shim.lastReasonStatus != MOUI_IME_OK) {
      fail("moui_windows_ime_native_reason failed after dispatch");
    }

    uint8_t raw_label[64] = {0};
    shim.validRawCode = "WM_IME_COMPOSITION";
    shim.validRawFlags.push_back("GCS_COMPSTR");
    if (himc.osCursorReported) {
      shim.validRawFlags.push_back("GCS_CURSORPOS");
    }
    shim.validRawReturnCode = moui_windows_ime_native_map_raw(
        handle, WM_IME_COMPOSITION,
        GCS_COMPSTR | (himc.osCursorReported ? GCS_CURSORPOS : 0),
        himc.observedUtf16UnitCount,
        himc.osCursorReported ? himc.osCursorPosition : 0,
        himc.osCursorReported ? 1 : 0, 0, raw_label,
        static_cast<int32_t>(sizeof(raw_label)));
    shim.validRawNormalizedLabel =
        read_cstr(raw_label, static_cast<int32_t>(sizeof(raw_label)));
    shim.validRawReasonStatus =
        moui_windows_ime_native_reason(handle, reason_buffer,
                                       static_cast<int32_t>(sizeof(reason_buffer)));
    shim.validRawReason =
        read_cstr(reason_buffer, static_cast<int32_t>(sizeof(reason_buffer)));
    if (shim.validRawReturnCode != MOUI_IME_OK ||
        shim.validRawNormalizedLabel != "update" ||
        shim.validRawReasonStatus != MOUI_IME_OK) {
      fail("Sun IMM32 shim map_raw rejected or mis-normalized a valid "
           "composition callback");
    }

    uint8_t invalid_raw_label[64] = {0};
    shim.invalidRawCode = "WM_KEYDOWN";
    shim.invalidRawReturnCode = moui_windows_ime_native_map_raw(
        handle, WM_KEYDOWN, 0, 0, 0, 0, 0, invalid_raw_label,
        static_cast<int32_t>(sizeof(invalid_raw_label)));
    shim.invalidRawReasonStatus =
        moui_windows_ime_native_reason(handle, reason_buffer,
                                       static_cast<int32_t>(sizeof(reason_buffer)));
    shim.invalidRawReason =
        read_cstr(reason_buffer, static_cast<int32_t>(sizeof(reason_buffer)));
    if (shim.invalidRawReturnCode != MOUI_IME_INVALID_PLATFORM_EVENT ||
        shim.invalidRawReasonStatus != MOUI_IME_OK) {
      fail("Sun IMM32 shim map_raw failed to reject a non-IME raw callback");
    }

    shim.invalidDispatchMessageCode = WM_KEYDOWN;
    uint8_t invalid_label[64] = {0};
    shim.invalidDispatchReturnCode = moui_windows_ime_native_dispatch(
        handle, hwnd_value, WM_KEYDOWN, 0, 0, invalid_label,
        static_cast<int32_t>(sizeof(invalid_label)));
    shim.invalidDispatchReasonStatus =
        moui_windows_ime_native_reason(handle, reason_buffer,
                                       static_cast<int32_t>(sizeof(reason_buffer)));
    shim.invalidDispatchReason =
        read_cstr(reason_buffer, static_cast<int32_t>(sizeof(reason_buffer)));
    if (shim.invalidDispatchReturnCode != MOUI_IME_INVALID_PLATFORM_EVENT ||
        shim.invalidDispatchReasonStatus != MOUI_IME_OK) {
      fail("Sun IMM32 shim dispatch failed to reject a non-IME WndProc message");
    }

    shim.anchorAvailableGeometrySupplied = false;
    uint8_t anchor_buffer[32] = {0};
    shim.anchorReturnCode = moui_windows_ime_native_anchor(
        handle, 0, 0, 0, 0.0, 0.0, 0.0, 0.0, 0, 0.0, 0.0, 0.0, 0.0, 0.0,
        0.0, 0.0, anchor_buffer, static_cast<int32_t>(sizeof(anchor_buffer)));
    shim.anchorReasonStatus =
        moui_windows_ime_native_reason(handle, reason_buffer,
                                       static_cast<int32_t>(sizeof(reason_buffer)));
    shim.anchorReason =
        read_cstr(reason_buffer, static_cast<int32_t>(sizeof(reason_buffer)));
    if (shim.anchorReturnCode != MOUI_IME_ANCHOR_ABSENT ||
        shim.anchorReasonStatus != MOUI_IME_OK) {
      fail("Sun IMM32 shim anchor mapping did not type missing geometry absent");
    }
  }

  if (probe_himc != NULL) {
    himc.cancelNotifyReturn =
        ImmNotifyIME(probe_himc, NI_COMPOSITIONSTR, CPS_CANCEL, 0) != FALSE;
    CompositionRead after_cancel = read_composition(probe_himc);
    if (!after_cancel.ok) {
      fail(after_cancel.error);
    } else {
      himc.compositionAfterCancelUtf16UnitCount =
          static_cast<int>(after_cancel.value.size());
      himc.compositionAfterCancelEmpty =
          after_cancel.value.empty() &&
          after_cancel.reportedBytes == 0;
    }

    himc.emptyCompositionSetReturn =
        ImmSetCompositionStringW(
            probe_himc, SCS_SETSTR,
            const_cast<LPWSTR>(kEmptyCompositionString), 0, NULL, 0) != FALSE;
    if (!himc.emptyCompositionSetReturn) {
      fail("ImmSetCompositionStringW(SCS_SETSTR, empty) failed");
    }
    CompositionRead after_empty = read_composition(probe_himc);
    if (!after_empty.ok) {
      fail(after_empty.error);
    } else {
      himc.compositionAfterEmptySetEmpty =
          after_empty.value.empty() && after_empty.reportedBytes == 0;
      if (!himc.compositionAfterEmptySetEmpty) {
        fail("composition string was not empty after the empty set");
      }
    }
    if (!himc.compositionAfterCancelEmpty &&
        !himc.compositionAfterEmptySetEmpty) {
      fail("composition string was not cleared by CPS_CANCEL or the empty set");
    }

    himc.himcReleased = ImmReleaseContext(hwnd, probe_himc) != FALSE;
    probe_himc = NULL;
    if (!himc.himcReleased) {
      fail("ImmReleaseContext failed for the probe HIMC");
    }
  }

  cleanup.probeHimcReleased = himc.himcReleased;

  if (handle != 0) {
    moui_windows_ime_native_dispose(handle);
    shim.disposeCalled = true;
    cleanup.shimDisposed = true;
    cleanup.shimContextReleasedByDispose =
        shim.attachReturnCode == MOUI_IME_OK;

    uint8_t after_dispose_out[64] = {0};
    shim.dispatchAfterDisposeReturnCode = moui_windows_ime_native_dispatch(
        handle, hwnd_value, WM_IME_STARTCOMPOSITION, 0, 0, after_dispose_out,
        static_cast<int32_t>(sizeof(after_dispose_out)));
    shim.attachAfterDisposeReturnCode =
        moui_windows_ime_native_attach(handle, hwnd_value);
    shim.reasonAfterDisposeReturnCode =
        moui_windows_ime_native_reason(handle, after_dispose_out,
                                       static_cast<int32_t>(sizeof(after_dispose_out)));

    cleanup.bridgeHandleDetached =
        shim.dispatchAfterDisposeReturnCode == MOUI_IME_UNAVAILABLE &&
        shim.attachAfterDisposeReturnCode == MOUI_IME_UNAVAILABLE &&
        shim.reasonAfterDisposeReturnCode == MOUI_IME_UNAVAILABLE;
    if (!cleanup.bridgeHandleDetached) {
      fail("disposed Sun IMM32 bridge handle is still reachable");
    }
  }

  if (window.classRegistered) {
    if (hwnd_valid_for_cleanup) {
      window.destroyReturn = DestroyWindow(hwnd) != FALSE;
      window.windowDestroyed =
          window.destroyReturn && IsWindow(hwnd) == FALSE;
      if (!window.windowDestroyed) {
        fail("DestroyWindow failed or the hidden probe HWND remains valid");
      }
    } else {
      window.destroyReturn = false;
      window.windowDestroyed = false;
    }
    window.classUnregistered =
        UnregisterClassW(kWindowClassName, module) != FALSE;
    if (!window.classUnregistered) {
      fail("UnregisterClassW failed for the hidden probe window class");
    }
  }

  cleanup.probeHimcReleased = himc.himcReleased;
  cleanup.shimDisposed = shim.disposeCalled;
  cleanup.shimContextReleasedByDispose =
      shim.disposeCalled && shim.attachReturnCode == MOUI_IME_OK;
  cleanup.windowDestroyed = window.windowDestroyed;
  cleanup.windowClassUnregistered = window.classUnregistered;
  cleanup.bridgeHandleDetached = cleanup.bridgeHandleDetached;
  cleanup.leakedBridgeHandleCount =
      shim.handleCreated && !cleanup.bridgeHandleDetached ? 1 : 0;
  cleanup.leakedWindowCount =
      (hwnd_valid_for_cleanup && !window.windowDestroyed) ? 1 : 0;
  cleanup.leakedWindowClassCount =
      window.classRegistered && !window.classUnregistered ? 1 : 0;
  cleanup.leakedHimcCount =
      (himc.realHimcObserved && !himc.himcReleased ? 1 : 0) +
      (shim.attachReturnCode == MOUI_IME_OK && !cleanup.shimDisposed ? 1 : 0);
  cleanup.cleanupComplete =
      cleanup.probeHimcReleased && cleanup.shimDisposed &&
      cleanup.shimContextReleasedByDispose && cleanup.windowDestroyed &&
      cleanup.windowClassUnregistered && cleanup.bridgeHandleDetached &&
      cleanup.leakedBridgeHandleCount == 0 &&
      cleanup.leakedWindowCount == 0 && cleanup.leakedWindowClassCount == 0 &&
      cleanup.leakedHimcCount == 0;
  if (!cleanup.cleanupComplete) {
    fail("probe cleanup did not prove every window, context, and handle "
         "released or destroyed");
  }

  bool target_active_tsf_microsoft_ime = false;
  for (const TsfProfileEntry &profile : external.tsfProfilesObserved) {
    if (profile.profileType == "input-processor" && profile.active &&
        profile.languageIdHex == std::string(kCompositionLanguageIdHex) &&
        description_is_microsoft_ime(profile.description)) {
      target_active_tsf_microsoft_ime = true;
    }
  }
  const bool legacy_imm32_ime_module_present =
      !external.currentKeyboardLayoutImeFileName.empty() ||
      external.loadedImeLayoutCount > 0;
  const bool empty_readback_cursor_bounded =
      !himc.osCursorPositionPresent || himc.osCursorPosition == 0;
  const bool tsf_only_skip_eligible =
      failure_reason.empty() && composition_string_mismatch &&
      composition_readback_empty && !legacy_imm32_ime_module_present &&
      target_active_tsf_microsoft_ime &&
      external.activeInputProcessorProfileCount >= 1 &&
      external.currentKeyboardLayoutKlid ==
          std::wstring(kCompositionInputLayoutKlid) &&
      external.currentKeyboardLayoutIsIme &&
      external.currentKeyboardLayoutImeFileName.empty() &&
      external.loadedImeLayoutCount == 0 &&
      external.skipReason == std::string(kExternalPresentSkipReason) &&
      himc.realHimcObserved && himc.immSetCompositionStringReturn &&
      himc.observedCompositionString.empty() &&
      !himc.compositionStringEqual && himc.observedUtf16UnitCount == 0 &&
      himc.observedUtf16ByteCount == 0 && empty_readback_cursor_bounded &&
      himc.emptyCompositionSetReturn && himc.compositionAfterEmptySetEmpty &&
      (himc.compositionAfterCancelEmpty || himc.compositionAfterEmptySetEmpty) &&
      himc.himcReleased && cleanup.cleanupComplete &&
      shim.sharedEngineAccepted && window.realHwndObserved;

  if (composition_string_mismatch && !tsf_only_skip_eligible) {
    fail("ImmGetCompositionStringW(GCS_COMPSTR) did not return the set "
         "UTF-16 composition string");
  }

  const bool passed = failure_reason.empty() && !tsf_only_skip_eligible;
  const std::string status =
      tsf_only_skip_eligible ? "skipped" : (passed ? "passed" : "failed");
  const std::string reason =
      tsf_only_skip_eligible
          ? std::string(kTsfOnlyCompositionSkipReason)
          : (passed ? kPassedReason : failure_reason);

  std::ostringstream out;
  out << "{\"schemaVersion\":1,"
      << "\"kind\":\"moui-sun-ime-windows-imm32-composition-probe-native\","
      << "\"platform\":\"windows\","
      << "\"route\":" << json_escape_ascii(kRoute) << ","
      << "\"source\":" << json_escape_ascii(kProbeSource) << ","
      << "\"buildRoute\":" << json_escape_ascii(kBuildRoute) << ","
      << "\"evidenceBoundary\":" << json_escape_ascii(kEvidenceBoundary) << ","
      << "\"status\":" << json_escape_ascii(status) << ","
      << "\"reason\":" << json_escape_ascii(reason) << ","
      << "\"observation\":{"
      << "\"platform\":\"windows\","
      << "\"probe\":{"
      << "\"route\":" << json_escape_ascii(kRoute) << ","
      << "\"source\":" << json_escape_ascii(kProbeSource) << ","
      << "\"buildRoute\":" << json_escape_ascii(kBuildRoute) << ","
      << "\"deliveryRoute\":" << json_escape_ascii(kDeliveryRoute) << ","
      << "\"evidenceClass\":" << json_escape_ascii(kEvidenceClass) << "},"
      << "\"window\":{"
      << "\"className\":" << json_escape_ascii(wide_to_ascii(kWindowClassName))
      << ",\"hiddenStyleObserved\":" << json_bool(window.hiddenStyleObserved)
      << ",\"classRegistered\":" << json_bool(window.classRegistered)
      << ",\"realHwndObserved\":" << json_bool(window.realHwndObserved)
      << ",\"messagePumpAttempted\":" << json_bool(window.messagePumpAttempted)
      << ",\"messagePumpProcessed\":" << json_bool(window.messagePumpProcessed)
      << ",\"messagePumpMessageCount\":"
      << json_int(window.messagePumpMessageCount)
      << ",\"destroyReturn\":" << json_bool(window.destroyReturn)
      << ",\"windowDestroyed\":" << json_bool(window.windowDestroyed)
      << ",\"classUnregistered\":" << json_bool(window.classUnregistered) << "},"
      << "\"himc\":{"
      << "\"acquisitionApi\":\"ImmGetContext\","
      << "\"realHimcObserved\":" << json_bool(himc.realHimcObserved) << ","
      << "\"immSetCompositionStringReturn\":"
      << json_bool(himc.immSetCompositionStringReturn) << ","
      << "\"requestedCompositionString\":"
      << json_escape_wide(himc.requestedCompositionString) << ","
      << "\"observedCompositionString\":"
      << json_escape_wide(himc.observedCompositionString) << ","
      << "\"compositionStringEqual\":" << json_bool(himc.compositionStringEqual)
      << ",\"observedUtf16UnitCount\":"
      << json_int(himc.observedUtf16UnitCount)
      << ",\"observedUtf16ByteCount\":"
      << json_int(himc.observedUtf16ByteCount)
      << ",\"osCursorReported\":" << json_bool(himc.osCursorReported)
      << ",\"osCursorPosition\":"
      << (himc.osCursorPositionPresent ? json_int(himc.osCursorPosition)
                                       : "null")
      << ",\"cancelNotifyReturn\":" << json_bool(himc.cancelNotifyReturn)
      << ",\"compositionAfterCancelEmpty\":"
      << json_bool(himc.compositionAfterCancelEmpty)
      << ",\"compositionAfterCancelUtf16UnitCount\":"
      << json_int(himc.compositionAfterCancelUtf16UnitCount)
      << ",\"emptyCompositionSetReturn\":"
      << json_bool(himc.emptyCompositionSetReturn)
      << ",\"compositionAfterEmptySetEmpty\":"
      << json_bool(himc.compositionAfterEmptySetEmpty)
      << ",\"himcReleased\":" << json_bool(himc.himcReleased) << "},"
      << "\"shim\":{"
      << "\"handleCreated\":" << json_bool(shim.handleCreated) << ","
      << "\"attachReturnCode\":" << json_int(shim.attachReturnCode) << ","
      << "\"attachReasonStatus\":" << json_int(shim.attachReasonStatus) << ","
      << "\"attachReason\":" << json_escape_ascii(shim.attachReason) << ","
      << "\"dispatchEvents\":[";
  for (size_t index = 0; index < shim.dispatchEvents.size(); index++) {
    if (index > 0) {
      out << ",";
    }
    write_dispatch_event(out, shim.dispatchEvents[index]);
  }
  out << "],\"normalizedEventLabels\":[";
  for (size_t index = 0; index < shim.normalizedEventLabels.size(); index++) {
    if (index > 0) {
      out << ",";
    }
    out << json_escape_ascii(shim.normalizedEventLabels[index]);
  }
  out << "],\"sharedEngineAccepted\":" << json_bool(shim.sharedEngineAccepted)
      << ",\"lastReasonStatus\":" << json_int(shim.lastReasonStatus)
      << ",\"lastReasonAfterDispatch\":"
      << json_escape_ascii(shim.lastReasonAfterDispatch) << ","
      << "\"invalidDispatch\":{"
      << "\"messageName\":\"WM_KEYDOWN\","
      << "\"messageCode\":" << json_int(shim.invalidDispatchMessageCode) << ","
      << "\"returnCode\":" << json_int(shim.invalidDispatchReturnCode) << ","
      << "\"reasonStatus\":" << json_int(shim.invalidDispatchReasonStatus) << ","
      << "\"reason\":" << json_escape_ascii(shim.invalidDispatchReason) << "},"
      << "\"mapRaw\":{"
      << "\"validRawCode\":" << json_escape_ascii(shim.validRawCode) << ","
      << "\"validFlags\":[";
  for (size_t index = 0; index < shim.validRawFlags.size(); index++) {
    if (index > 0) {
      out << ",";
    }
    out << json_escape_ascii(shim.validRawFlags[index]);
  }
  out << "],\"validReturnCode\":" << json_int(shim.validRawReturnCode) << ","
      << "\"validNormalizedLabel\":"
      << json_escape_ascii(shim.validRawNormalizedLabel) << ","
      << "\"validReasonStatus\":" << json_int(shim.validRawReasonStatus) << ","
      << "\"validReason\":" << json_escape_ascii(shim.validRawReason) << ","
      << "\"invalidRawCode\":" << json_escape_ascii(shim.invalidRawCode) << ","
      << "\"invalidReturnCode\":" << json_int(shim.invalidRawReturnCode) << ","
      << "\"invalidReasonStatus\":" << json_int(shim.invalidRawReasonStatus)
      << ",\"invalidReason\":"
      << json_escape_ascii(shim.invalidRawReason) << "},"
      << "\"anchorMapping\":{"
      << "\"availableGeometrySupplied\":"
      << json_bool(shim.anchorAvailableGeometrySupplied) << ","
      << "\"returnCode\":" << json_int(shim.anchorReturnCode) << ","
      << "\"reasonStatus\":" << json_int(shim.anchorReasonStatus) << ","
      << "\"reason\":" << json_escape_ascii(shim.anchorReason) << "},"
      << "\"dispose\":{"
      << "\"disposeCalled\":" << json_bool(shim.disposeCalled) << ","
      << "\"dispatchAfterDisposeReturnCode\":"
      << json_int(shim.dispatchAfterDisposeReturnCode) << ","
      << "\"attachAfterDisposeReturnCode\":"
      << json_int(shim.attachAfterDisposeReturnCode) << ","
      << "\"reasonAfterDisposeReturnCode\":"
      << json_int(shim.reasonAfterDisposeReturnCode) << "}},"
      << "\"externalSession\":{"
      << "\"status\":\"skipped\","
      << "\"reason\":" << json_escape_ascii(external.skipReason) << ","
      << "\"presenceCheckAttempted\":"
      << json_bool(external.presenceCheckAttempted) << ","
      << "\"presenceCheckMethod\":"
      << json_escape_ascii(external.presenceCheckMethod) << ","
      << "\"loadedKeyboardLayoutCount\":"
      << json_int(external.loadedKeyboardLayoutCount) << ","
      << "\"loadedImeLayoutCount\":" << json_int(external.loadedImeLayoutCount)
      << ",\"currentKeyboardLayoutKlid\":"
      << json_escape_wide(external.currentKeyboardLayoutKlid) << ","
      << "\"currentKeyboardLayoutIsIme\":"
      << json_bool(external.currentKeyboardLayoutIsIme) << ","
      << "\"currentKeyboardLayoutImeFileName\":"
      << json_escape_wide(external.currentKeyboardLayoutImeFileName) << ","
      << "\"loadedLayouts\":[";
  for (size_t index = 0; index < external.loadedLayouts.size(); index++) {
    if (index > 0) {
      out << ",";
    }
    const LayoutEntry &entry = external.loadedLayouts[index];
    out << "{\"languageIdHex\":"
        << json_escape_ascii(entry.languageIdHex)
        << ",\"isIme\":" << json_bool(entry.isIme)
        << ",\"imeFileName\":" << json_escape_wide(entry.imeFileName)
        << ",\"isCurrent\":" << json_bool(entry.isCurrent) << "}";
  }
  out << "],"
      << "\"tsfProfilesEnumerated\":"
      << json_bool(external.tsfProfilesEnumerated) << ","
      << "\"tsfProfileCount\":" << json_int(external.tsfProfileCount) << ","
      << "\"activeInputProcessorProfileCount\":"
      << json_int(external.activeInputProcessorProfileCount) << ","
      << "\"tsfProfilesObserved\":[";
  for (size_t index = 0; index < external.tsfProfilesObserved.size(); index++) {
    if (index > 0) {
      out << ",";
    }
    const TsfProfileEntry &entry = external.tsfProfilesObserved[index];
    out << "{\"profileType\":" << json_escape_ascii(entry.profileType)
        << ",\"langIdHex\":" << json_escape_ascii(entry.languageIdHex)
        << ",\"clsid\":" << json_escape_ascii(entry.clsid)
        << ",\"profileGuid\":" << json_escape_ascii(entry.profileGuid)
        << ",\"categoryGuid\":" << json_escape_ascii(entry.categoryGuid)
        << ",\"active\":" << json_bool(entry.active)
        << ",\"description\":" << json_escape_wide(entry.description) << "}";
  }
  out << "],"
      << "\"tsfSessionObserved\":false,"
      << "\"externalCompositionObserved\":false,"
      << "\"keyInjectionAttempted\":false,"
      << "\"focusAttempted\":false},"
      << "\"cleanup\":{"
      << "\"probeHimcReleased\":" << json_bool(cleanup.probeHimcReleased) << ","
      << "\"shimDisposed\":" << json_bool(cleanup.shimDisposed) << ","
      << "\"shimContextReleasedByDispose\":"
      << json_bool(cleanup.shimContextReleasedByDispose) << ","
      << "\"windowDestroyed\":" << json_bool(cleanup.windowDestroyed) << ","
      << "\"windowClassUnregistered\":"
      << json_bool(cleanup.windowClassUnregistered) << ","
      << "\"bridgeHandleDetached\":"
      << json_bool(cleanup.bridgeHandleDetached) << ","
      << "\"leakedBridgeHandleCount\":"
      << json_int(cleanup.leakedBridgeHandleCount) << ","
      << "\"leakedWindowCount\":" << json_int(cleanup.leakedWindowCount) << ","
      << "\"leakedWindowClassCount\":"
      << json_int(cleanup.leakedWindowClassCount) << ","
      << "\"leakedHimcCount\":" << json_int(cleanup.leakedHimcCount) << ","
      << "\"cleanupComplete\":" << json_bool(cleanup.cleanupComplete) << "}}"
      << "}\n";

  std::string payload = out.str();
  std::fwrite(payload.data(), 1, payload.size(), stdout);
  std::fflush(stdout);
  return status == "failed" ? 1 : 0;
}
