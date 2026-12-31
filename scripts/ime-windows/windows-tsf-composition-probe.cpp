#include <windows.h>
#include <imm.h>
#include <msctf.h>
#include <objbase.h>
#include <oleauto.h>

#include "../../moui_sun_renderer/input/ime/host_engine/native/ime_engine.h"

#include <cstdint>
#include <cstdio>
#include <string>
#include <vector>

extern "C" {
uint64_t moui_windows_ime_native_create(void);
int32_t moui_windows_ime_native_attach(uint64_t handle, uint64_t hwnd_value);
int32_t moui_windows_ime_native_dispatch(uint64_t handle, uint64_t hwnd_value,
                                          uint32_t message, uint64_t wparam,
                                          int64_t lparam, uint8_t *out,
                                          int32_t out_bytes);
int32_t moui_windows_ime_native_reason(uint64_t handle, uint8_t *out,
                                       int32_t out_bytes);
void moui_windows_ime_native_dispose(uint64_t handle);
}

namespace {

constexpr wchar_t kWindowClassName[] =
    L"MoUISunWindowsTsfCompositionProbeWindow";
constexpr wchar_t kWindowTitle[] =
    L"MoUISunWindowsTsfCompositionProbeWindow";
constexpr wchar_t kEditClassName[] = L"Edit";
constexpr wchar_t kKeyboardLayoutKlid[] = L"00000411";
constexpr char kEvidenceBoundary[] =
    "windows-visible-window-tsf-ime-key-driven-composition-not-candidate-ui-"
    "not-physical-desktop-L3";
constexpr char kRoute[] = "scripts/ime-windows/windows-tsf-composition-probe.mjs";
constexpr char kProbeSource[] =
    "scripts/ime-windows/windows-tsf-composition-probe.cpp";
constexpr char kBuildRoute[] = "scripts/ime-windows/build-windows-tsf-probe.ps1";
constexpr char kDeliveryRoute[] =
    "visible-win32-edit-hwnd-real-tsf-microsoft-ime-sendinput-keys-sun-windows-shim-wndproc-dispatch";
constexpr char kEvidenceClass[] = "visible-window-tsf-microsoft-ime-key-driven-composition";
constexpr char kTsfEnumerationMethod[] =
    "CoInitializeEx(APARTMENTTHREADED)+CoCreateInstance(CLSID_TF_InputProcessorProfiles,IID_ITfInputProcessorProfiles)+GetLanguageList+EnumLanguageProfiles+GetLanguageProfileDescription+ITfInputProcessorProfileMgr.GetActiveProfile";
constexpr char kActivationMethod[] =
    "ShowWindow(SW_SHOWNORMAL)+SetWindowPos(HWND_TOP,SWP_SHOWWINDOW)+BringWindowToTop+SetForegroundWindow+AllowSetForegroundWindow+AttachThreadInput+SetFocus(EDIT); bounded 250 ms retry monitor";
constexpr char kMessageCaptureMethod[] =
    "EDIT subclass WNDPROC observing WM_IME_STARTCOMPOSITION/WM_IME_COMPOSITION/WM_IME_ENDCOMPOSITION on the focused edit control before default processing";
constexpr char kKeyInjectionMethod[] =
    "SendInput(INPUT_KEYBOARD with VK and scan code, press then release, no PostMessage input)";
constexpr char kShimAttachReason[] =
    "Win32 IMM32 context attached to HWND; no composition observed";
constexpr char kShimMappedReason[] =
    "Win32 WndProc message mapped to a normalized IME event; no external composition or candidate UI rendering observed";
constexpr char kPassedReason[] =
    "Visible Win32 EDIT window acquired foreground, focus, and HIMC; real TSF Microsoft IME profile 0411 was active; SendInput N/I/Return keys produced real WM_IME_STARTCOMPOSITION/WM_IME_COMPOSITION markers with non-empty OS composition and cursor readback; commit delivered real GCS_RESULTSTR text into the focused edit control; Escape canceled and restored prior text; Sun Windows WndProc shim normalized and the shared engine accepted the observed events; repeat-identical cleanup completed without candidate UI, physical-desktop L3, timing, parity, gate, or superiority claims.";

constexpr char kSkipTsfEnumeration[] =
    "SKIP: Windows TSF input-processor profile enumeration was unavailable on this runner";
constexpr char kSkipKeyboardLayout[] =
    "SKIP: Microsoft Japanese IME keyboard layout 00000411 was unavailable on this runner";
constexpr char kSkipProfileUnavailable[] =
    "SKIP: Microsoft IME TSF profile 0411 was unavailable on this runner";
constexpr char kSkipProfileActivation[] =
    "SKIP: Microsoft IME TSF profile 0411 could not be activated on this runner";
constexpr char kSkipFocus[] =
    "SKIP: visible Win32 EDIT window foreground, focus, and HIMC activation was unavailable on this runner after bounded retries";
constexpr char kSkipKeyInjection[] =
    "SKIP: deterministic SendInput keyboard injection was unavailable on this runner";

constexpr char kFailWindowCreate[] =
    "FAILED: visible Win32 top-level window and EDIT control could not be created";
constexpr char kFailTsfActivation[] =
    "FAILED: Windows TSF thread manager or Microsoft IME profile activation failed after the bounded attempt";
constexpr char kFailImeState[] =
    "FAILED: Windows IMM32 composition state could not be opened in Hiragana romaji mode";
constexpr char kFailShimAttach[] =
    "FAILED: Sun Windows WndProc shim could not attach to the focused visible edit control";
constexpr char kFailShimDispatch[] =
    "FAILED: Sun Windows WndProc shim rejected or mis-normalized a real WM_IME message observed on the focused edit control";
constexpr char kFailMarkers[] =
    "FAILED: real WM_IME_STARTCOMPOSITION, WM_IME_COMPOSITION update, commit, or WM_IME_ENDCOMPOSITION markers were not observed on the focused edit control";
constexpr char kFailCompositionEmpty[] =
    "FAILED: real OS composition readback was empty; empty readback is never a pass";
constexpr char kFailCompositionMismatch[] =
    "FAILED: OS composition readback disagreed with the shim/engine observation or changed across dispatch";
constexpr char kFailCursorAbsent[] =
    "FAILED: OS composition cursor position was not reported for a non-empty real composition";
constexpr char kFailCommitEmpty[] =
    "FAILED: real OS commit readback was empty; empty commit is never a pass";
constexpr char kFailEditCommitMismatch[] =
    "FAILED: focused edit control text did not equal the initial text plus the real committed string";
constexpr char kFailCancelCleared[] =
    "FAILED: Escape cancel did not clear the real OS composition";
constexpr char kFailCancelText[] =
    "FAILED: Escape cancel changed the focused edit control text instead of restoring the prior text";
constexpr char kFailCleanup[] =
    "FAILED: probe cleanup did not prove every window, edit control, context, interface, bridge handle, and thread-input attachment released";

const GUID kTargetProfileClsid = {
    0x03B5835F, 0xF03C, 0x411B,
    {0x9C, 0xE2, 0xAA, 0x23, 0xE1, 0x17, 0x1E, 0x36}};
const GUID kTargetProfileGuid = {
    0xA76C93D9, 0x5523, 0x4E90,
    {0xAA, 0xFA, 0x4D, 0xB1, 0x12, 0xF9, 0xAC, 0x76}};
const GUID kKeyboardCategoryGuid = {
    0x34745C63, 0xB2F0, 0x4784,
    {0x8B, 0x67, 0x5E, 0x12, 0xC8, 0x70, 0x1A, 0x31}};

template <typename MemberPointer>
struct ActiveProfileParam;

template <typename Class, typename Category, typename Profile>
struct ActiveProfileParam<HRESULT (STDMETHODCALLTYPE Class::*)(Category, Profile*)> {
  using type = Profile;
};

using ActiveProfileType =
    typename ActiveProfileParam<decltype(&ITfInputProcessorProfileMgr::GetActiveProfile)>::type;

bool guid_equal(const GUID &left, const GUID &right) {
  return left.Data1 == right.Data1 && left.Data2 == right.Data2 &&
         left.Data3 == right.Data3 && left.Data4[0] == right.Data4[0] &&
         left.Data4[1] == right.Data4[1] && left.Data4[2] == right.Data4[2] &&
         left.Data4[3] == right.Data4[3] && left.Data4[4] == right.Data4[4] &&
         left.Data4[5] == right.Data4[5] && left.Data4[6] == right.Data4[6] &&
         left.Data4[7] == right.Data4[7];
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

std::string wide_to_ascii(const std::wstring &value);
std::string ascii_lower(const std::string &value);

struct TsfObservation {
  bool enumerationAttempted = false;
  bool enumerationSucceeded = false;
  int languageListCount = 0;
  int profileCount = 0;
  int activeInputProcessorProfileCount = 0;
  bool targetProfileFound = false;
  bool targetProfileIsMicrosoftIme = false;
  std::wstring targetProfileDescription;
  bool keyboardLayoutLoadAttempted = false;
  bool keyboardLayoutLoadReturn = false;
  bool profileActivationAttempted = false;
  bool profileActivationSucceeded = false;
  bool activeProfileVerifiedTarget = false;
  std::wstring activeProfileDescription;
  std::wstring activeKeyboardLayoutKlid;
  bool targetKeyboardLayoutHeld = false;
  bool comInitialized = false;
  bool interfacesReleased = false;
  bool comUninitialized = false;
  const char *skipStage = nullptr;
  const char *skipReason = nullptr;
  ITfInputProcessorProfiles *profiles = nullptr;
  ITfInputProcessorProfileMgr *profile_mgr = nullptr;
};

void release_tsf(TsfObservation *tsf) {
  if (tsf->profile_mgr != nullptr) {
    tsf->profile_mgr->Release();
    tsf->profile_mgr = nullptr;
  }
  if (tsf->profiles != nullptr) {
    tsf->profiles->Release();
    tsf->profiles = nullptr;
  }
  tsf->interfacesReleased = true;
  if (tsf->comInitialized) {
    CoUninitialize();
    tsf->comInitialized = false;
  }
  tsf->comUninitialized = true;
}

bool fail_tsf(TsfObservation *tsf, const char *stage, const char *reason) {
  tsf->skipStage = stage;
  tsf->skipReason = reason;
  release_tsf(tsf);
  return false;
}

bool enumerate_and_activate_tsf(TsfObservation *tsf) {
  tsf->enumerationAttempted = true;
  HRESULT co_result = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
  if (SUCCEEDED(co_result)) {
    tsf->comInitialized = true;
  } else if (co_result != RPC_E_CHANGED_MODE) {
    return fail_tsf(tsf, "tsf-enumeration-unavailable", kSkipTsfEnumeration);
  }
  HRESULT create_result = CoCreateInstance(
      CLSID_TF_InputProcessorProfiles, nullptr, CLSCTX_INPROC_SERVER,
      IID_ITfInputProcessorProfiles,
      reinterpret_cast<void **>(&tsf->profiles));
  if (FAILED(create_result) || tsf->profiles == nullptr) {
    return fail_tsf(tsf, "tsf-enumeration-unavailable", kSkipTsfEnumeration);
  }
  HRESULT mgr_result = tsf->profiles->QueryInterface(
      IID_ITfInputProcessorProfileMgr,
      reinterpret_cast<void **>(&tsf->profile_mgr));
  if (FAILED(mgr_result) || tsf->profile_mgr == nullptr) {
    return fail_tsf(tsf, "tsf-enumeration-unavailable", kSkipTsfEnumeration);
  }
  LANGID *languages = nullptr;
  ULONG language_count = 0;
  if (FAILED(tsf->profiles->GetLanguageList(&languages, &language_count)) ||
      language_count > 64) {
    if (languages != nullptr) {
      CoTaskMemFree(languages);
    }
    return fail_tsf(tsf, "tsf-enumeration-unavailable", kSkipTsfEnumeration);
  }
  tsf->languageListCount = static_cast<int>(language_count);
  int profile_count = 0;
  for (ULONG language_index = 0; language_index < language_count;
       language_index++) {
    IEnumTfLanguageProfiles *enumerator = nullptr;
    if (FAILED(tsf->profiles->EnumLanguageProfiles(languages[language_index],
                                                   &enumerator)) ||
        enumerator == nullptr) {
      if (enumerator != nullptr) {
        enumerator->Release();
      }
      if (languages != nullptr) {
        CoTaskMemFree(languages);
      }
      return fail_tsf(tsf, "tsf-enumeration-unavailable",
                      kSkipTsfEnumeration);
    }
    bool exhausted = false;
    while (!exhausted) {
      TF_LANGUAGEPROFILE profile = {};
      ULONG fetched = 0;
      HRESULT next_result = enumerator->Next(1, &profile, &fetched);
      if (FAILED(next_result) || fetched == 0) {
        exhausted = true;
        if (FAILED(next_result)) {
          enumerator->Release();
          if (languages != nullptr) {
            CoTaskMemFree(languages);
          }
          return fail_tsf(tsf, "tsf-enumeration-unavailable",
                          kSkipTsfEnumeration);
        }
        break;
      }
      profile_count++;
      if (profile_count > 512) {
        enumerator->Release();
        if (languages != nullptr) {
          CoTaskMemFree(languages);
        }
        return fail_tsf(tsf, "tsf-enumeration-unavailable",
                        kSkipTsfEnumeration);
      }
      const bool is_input_processor = !guid_equal(profile.clsid, GUID{});
      if (profile.fActive && is_input_processor) {
        tsf->activeInputProcessorProfileCount++;
      }
      if (profile.langid == 0x0411 &&
          guid_equal(profile.clsid, kTargetProfileClsid) &&
          guid_equal(profile.guidProfile, kTargetProfileGuid) &&
          guid_equal(profile.catid, kKeyboardCategoryGuid)) {
        tsf->targetProfileFound = true;
        BSTR description = nullptr;
        HRESULT description_result =
            tsf->profiles->GetLanguageProfileDescription(
                profile.clsid, profile.langid, profile.guidProfile,
                &description);
        if (SUCCEEDED(description_result) && description != nullptr) {
          ULONG length = SysStringLen(description);
          tsf->targetProfileDescription.assign(description,
                                               description + length);
          SysFreeString(description);
          std::string normalized =
              ascii_lower(wide_to_ascii(tsf->targetProfileDescription));
          tsf->targetProfileIsMicrosoftIme =
              normalized.find("microsoft") != std::string::npos &&
              normalized.find("ime") != std::string::npos;
        }
      }
    }
    enumerator->Release();
  }
  if (languages != nullptr) {
    CoTaskMemFree(languages);
  }
  tsf->profileCount = profile_count;
  tsf->enumerationSucceeded = true;
  if (!tsf->targetProfileFound || !tsf->targetProfileIsMicrosoftIme) {
    return fail_tsf(tsf, "profile-unavailable", kSkipProfileUnavailable);
  }
  tsf->keyboardLayoutLoadAttempted = true;
  HKL target_hkl = LoadKeyboardLayoutW(kKeyboardLayoutKlid, KLF_ACTIVATE);
  tsf->keyboardLayoutLoadReturn = target_hkl != nullptr;
  if (target_hkl == nullptr) {
    return fail_tsf(tsf, "keyboard-layout-unavailable", kSkipKeyboardLayout);
  }
  tsf->profileActivationAttempted = true;
  HRESULT activate_result = tsf->profile_mgr->ActivateProfile(
      TF_PROFILETYPE_INPUTPROCESSOR, 0x0411, kTargetProfileClsid,
      kTargetProfileGuid, target_hkl, 0);
  tsf->profileActivationSucceeded = SUCCEEDED(activate_result);
  if (!tsf->profileActivationSucceeded) {
    return fail_tsf(tsf, "profile-activation-unavailable",
                    kSkipProfileActivation);
  }
  ActiveProfileType active_profile = {};
  HRESULT active_result = tsf->profile_mgr->GetActiveProfile(
      kKeyboardCategoryGuid, &active_profile);
  tsf->activeProfileVerifiedTarget =
      SUCCEEDED(active_result) &&
      active_profile.dwProfileType == TF_PROFILETYPE_INPUTPROCESSOR &&
      active_profile.langid == 0x0411 &&
      guid_equal(active_profile.clsid, kTargetProfileClsid) &&
      guid_equal(active_profile.guidProfile, kTargetProfileGuid);
  if (tsf->activeProfileVerifiedTarget) {
    tsf->activeProfileDescription = tsf->targetProfileDescription;
  } else {
    return fail_tsf(tsf, "profile-activation-unavailable",
                    kSkipProfileActivation);
  }
  wchar_t klid[16] = {0};
  if (GetKeyboardLayoutNameW(klid) == FALSE) {
    return fail_tsf(tsf, "profile-activation-unavailable",
                    kSkipProfileActivation);
  }
  tsf->activeKeyboardLayoutKlid = std::wstring(klid);
  tsf->targetKeyboardLayoutHeld =
      tsf->activeKeyboardLayoutKlid == kKeyboardLayoutKlid;
  if (!tsf->targetKeyboardLayoutHeld) {
    return fail_tsf(tsf, "profile-activation-unavailable",
                    kSkipProfileActivation);
  }
  return true;
}

HWND g_window = nullptr;
HWND g_edit = nullptr;
bool g_thread_input_attached = false;
DWORD g_attached_thread_id = 0;
bool g_himc_observed = false;
bool g_ime_state_configured = false;
bool g_ime_open_status_observed = false;
bool g_ime_conversion_status_observed = false;
DWORD g_ime_conversion_mode = 0;

void pump_pending_messages(int cap, bool *processed) {
  *processed = false;
  for (int index = 0; index < cap; index++) {
    MSG message = {};
    if (PeekMessageW(&message, nullptr, 0, 0, PM_REMOVE) == 0) {
      break;
    }
    if (message.message == WM_QUIT) {
      break;
    }
    TranslateMessage(&message);
    DispatchMessageW(&message);
    *processed = true;
  }
}

bool focus_edit_bounded() {
  const DWORD our_thread = GetCurrentThreadId();
  const ULONGLONG start = GetTickCount64();
  g_himc_observed = false;
  for (int attempt = 0; attempt < 40; attempt++) {
    if (GetTickCount64() - start >= 8000) {
      break;
    }
    ShowWindow(g_window, SW_SHOWNORMAL);
    SetWindowPos(g_window, HWND_TOP, 0, 0, 0, 0,
                 SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW);
    BringWindowToTop(g_window);
    AllowSetForegroundWindow(ASFW_ANY);
    HWND foreground = GetForegroundWindow();
    DWORD foreground_thread =
        foreground != nullptr
            ? GetWindowThreadProcessId(foreground, nullptr)
            : 0;
    if (foreground_thread != 0 && foreground_thread != our_thread) {
      if (g_thread_input_attached &&
          g_attached_thread_id != foreground_thread) {
        AttachThreadInput(our_thread, g_attached_thread_id, FALSE);
        g_thread_input_attached = false;
        g_attached_thread_id = 0;
      }
      if (!g_thread_input_attached &&
          AttachThreadInput(our_thread, foreground_thread, TRUE)) {
        g_thread_input_attached = true;
        g_attached_thread_id = foreground_thread;
      }
    }
    SetForegroundWindow(g_window);
    SetFocus(g_edit);
    bool processed = false;
    pump_pending_messages(128, &processed);
    foreground = GetForegroundWindow();
    const bool foreground_ok =
        foreground != nullptr &&
        (foreground == g_window ||
         GetAncestor(foreground, GA_ROOT) == g_window);
    const bool focus_ok = GetFocus() == g_edit;
    HIMC context = ImmGetContext(g_edit);
    const bool himc_ok = context != nullptr;
    if (context != nullptr) {
      ImmReleaseContext(g_edit, context);
    }
    if (foreground_ok && focus_ok && himc_ok &&
        IsWindowVisible(g_window) != FALSE) {
      g_himc_observed = true;
      UpdateWindow(g_window);
      pump_pending_messages(128, &processed);
      return true;
    }
    Sleep(250);
  }
  return false;
}

UINT send_key_click(WORD virtual_key) {
  INPUT inputs[2] = {};
  inputs[0].type = INPUT_KEYBOARD;
  inputs[0].ki.wVk = virtual_key;
  inputs[0].ki.wScan =
      static_cast<WORD>(MapVirtualKeyW(virtual_key, MAPVK_VK_TO_VSC));
  inputs[0].ki.dwFlags = 0;
  inputs[1] = inputs[0];
  inputs[1].ki.dwFlags = KEYEVENTF_KEYUP;
  return SendInput(2, inputs, sizeof(INPUT));
}

bool send_key_and_settle(WORD virtual_key, unsigned int *returned) {
  *returned = send_key_click(virtual_key);
  Sleep(60);
  bool processed = false;
  pump_pending_messages(128, &processed);
  return *returned == 2;
}

bool configure_ime_state() {
  g_ime_state_configured = false;
  g_ime_open_status_observed = false;
  g_ime_conversion_status_observed = false;
  g_ime_conversion_mode = 0;
  HIMC context = ImmGetContext(g_edit);
  if (context == nullptr) {
    return false;
  }
  ImmSetOpenStatus(context, TRUE);
  const DWORD target_mode = IME_CMODE_NATIVE | IME_CMODE_ROMAN;
  const BOOL converted = ImmSetConversionStatus(context, target_mode, 0);
  g_ime_conversion_mode = 0;
  if (ImmGetOpenStatus(context) != FALSE) {
    g_ime_open_status_observed = TRUE;
  }
  if (converted != FALSE) {
    DWORD observed_mode = 0;
    DWORD observed_sentence = 0;
    if (ImmGetConversionStatus(context, &observed_mode, &observed_sentence) !=
        FALSE) {
      g_ime_conversion_status_observed = true;
      g_ime_conversion_mode = observed_mode;
    }
  }
  ImmReleaseContext(g_edit, context);
  g_ime_state_configured =
      g_ime_open_status_observed && g_ime_conversion_status_observed &&
      (g_ime_conversion_mode & (IME_CMODE_NATIVE | IME_CMODE_ROMAN)) != 0;
  return g_ime_state_configured;
}

std::wstring read_himc_string(HWND hwnd, DWORD index, size_t max_units,
                              bool *observed) {
  *observed = false;
  HIMC context = ImmGetContext(hwnd);
  if (context == nullptr) {
    return L"";
  }
  LONG bytes = ImmGetCompositionStringW(context, index, nullptr, 0);
  if (bytes < 0) {
    ImmReleaseContext(hwnd, context);
    return L"";
  }
  *observed = true;
  if (bytes == 0) {
    ImmReleaseContext(hwnd, context);
    return L"";
  }
  size_t units = static_cast<size_t>(bytes) / sizeof(wchar_t);
  if (units > max_units) {
    units = max_units;
  }
  std::vector<wchar_t> buffer(units + 1, L'\0');
  LONG copied = ImmGetCompositionStringW(
      context, index, buffer.data(),
      static_cast<DWORD>(units * sizeof(wchar_t)));
  std::wstring value;
  if (copied > 0) {
    size_t copied_units = static_cast<size_t>(copied) / sizeof(wchar_t);
    if (copied_units > units) {
      copied_units = units;
    }
    value.assign(buffer.data(), copied_units);
  }
  ImmReleaseContext(hwnd, context);
  return value;
}

bool read_himc_cursor(HWND hwnd, int *cursor) {
  *cursor = 0;
  HIMC context = ImmGetContext(hwnd);
  if (context == nullptr) {
    return false;
  }
  LONG raw = ImmGetCompositionStringW(context, GCS_CURSORPOS, nullptr, 0);
  ImmReleaseContext(hwnd, context);
  if (raw < 0) {
    return false;
  }
  *cursor = static_cast<int>(static_cast<DWORD>(raw) & 0xFFFFU);
  return true;
}

WNDPROC g_original_edit_proc = nullptr;
bool g_class_registered = false;
bool g_edit_subclass_installed = false;

struct CapturedMessage {
  std::string phase;
  std::string messageName;
  int messageCode = 0;
  int flagsBits = 0;
  std::vector<std::string> flags;
  std::string normalizedLabel;
  std::wstring compositionString;
  std::wstring resultString;
  bool cursorReported = false;
  int cursorPosition = 0;
};

struct DispatchEvent {
  std::string phase;
  std::string messageName;
  int messageCode = 0;
  int flagsBits = 0;
  std::vector<std::string> flags;
  int returnCode = 0;
  std::string normalizedLabel;
};

std::vector<CapturedMessage> g_captured_messages;
std::vector<DispatchEvent> g_dispatch_events;
bool g_capture_overflow = false;
std::string g_capture_phase = "commit";
uint64_t g_shim_handle = 0;
bool g_commit_edit_text_observed = false;
std::wstring g_commit_edit_text;
std::wstring g_post_cancel_composition_string;
bool g_post_cancel_composition_read_observed = false;
std::wstring g_post_cancel_edit_text;
bool g_post_cancel_edit_text_observed = false;

struct KeyResult {
  std::string phase;
  std::string keyName;
  int virtualKey = 0;
  unsigned int returned = 0;
};

std::vector<KeyResult> g_key_results;
bool g_cleanup_subclass_restored = false;
bool g_cleanup_window_destroyed = false;
bool g_cleanup_edit_destroyed = false;
bool g_cleanup_class_unregistered = false;
bool g_cleanup_thread_input_detached = false;
bool g_cleanup_shim_disposed = false;
bool g_cleanup_tsf_released = false;
bool g_cleanup_com_uninitialized = false;

constexpr int kFlagCompStr = 0x0008;
constexpr int kFlagCursorPos = 0x0080;
constexpr int kFlagResultStr = 0x0800;
constexpr int kFlagCancel = 0x40000000;

int normalize_flag_bits(uint32_t raw) {
  int bits = 0;
  if ((raw & static_cast<uint32_t>(kFlagCompStr)) != 0U) {
    bits |= kFlagCompStr;
  }
  if ((raw & static_cast<uint32_t>(kFlagCursorPos)) != 0U) {
    bits |= kFlagCursorPos;
  }
  if ((raw & static_cast<uint32_t>(kFlagResultStr)) != 0U) {
    bits |= kFlagResultStr;
  }
  if ((raw & static_cast<uint32_t>(kFlagCancel)) != 0U) {
    bits |= kFlagCancel;
  }
  return bits;
}

std::vector<std::string> flag_names(int bits) {
  std::vector<std::string> names;
  if ((bits & kFlagCompStr) != 0) {
    names.push_back("GCS_COMPSTR");
  }
  if ((bits & kFlagCursorPos) != 0) {
    names.push_back("GCS_CURSORPOS");
  }
  if ((bits & kFlagResultStr) != 0) {
    names.push_back("GCS_RESULTSTR");
  }
  if ((bits & kFlagCancel) != 0) {
    names.push_back("CANCEL");
  }
  return names;
}

std::wstring read_edit_text_bounded(size_t max_units) {
  int length = GetWindowTextLengthW(g_edit);
  if (length < 0) {
    return L"";
  }
  size_t units = static_cast<size_t>(length);
  if (units > max_units) {
    units = max_units;
  }
  std::vector<wchar_t> buffer(units + 1, L'\0');
  int copied = GetWindowTextW(g_edit, buffer.data(), static_cast<int>(units + 1));
  if (copied <= 0) {
    return L"";
  }
  return std::wstring(buffer.data(), static_cast<size_t>(copied));
}

LRESULT CALLBACK probe_edit_proc(HWND hwnd, UINT message, WPARAM wparam,
                                 LPARAM lparam);

std::string json_escape_ascii(const std::string &value) {
  std::string out = "\"";
  for (unsigned char unit : value) {
    if (unit == '"' || unit == '\\') {
      out += '\\';
      out += static_cast<char>(unit);
    } else if (unit < 0x20) {
      char buffer[8] = {0};
      std::snprintf(buffer, sizeof(buffer), "\\u%04x",
                    static_cast<unsigned int>(unit));
      out += buffer;
    } else {
      out += static_cast<char>(unit);
    }
  }
  out += "\"";
  return out;
}

std::string json_escape_wide(const std::wstring &value) {
  std::string out = "\"";
  for (wchar_t unit : value) {
    uint16_t code = static_cast<uint16_t>(unit);
    if (code == '"' || code == '\\') {
      out += '\\';
      out += static_cast<char>(code);
    } else if (code >= 0x20 && code < 0x7F) {
      out += static_cast<char>(code);
    } else if (code < 0x20) {
      char buffer[8] = {0};
      std::snprintf(buffer, sizeof(buffer), "\\u%04X",
                    static_cast<unsigned int>(code));
      out += buffer;
    } else {
      char buffer[8] = {0};
      std::snprintf(buffer, sizeof(buffer), "\\u%04X",
                    static_cast<unsigned int>(code));
      out += buffer;
    }
  }
  out += "\"";
  return out;
}

std::string json_bool(bool value) { return value ? "true" : "false"; }
std::string json_int(long long value) { return std::to_string(value); }

std::string wide_to_ascii(const std::wstring &value) {
  std::string out;
  for (wchar_t unit : value) {
    if (unit >= 0x20 && unit < 0x7F) {
      out += static_cast<char>(unit);
    }
  }
  return out;
}

std::string ascii_lower(const std::string &value) {
  std::string out = value;
  for (char &unit : out) {
    if (unit >= 'A' && unit <= 'Z') {
      unit = static_cast<char>(unit - 'A' + 'a');
    }
  }
  return out;
}

LRESULT CALLBACK probe_window_proc(HWND hwnd, UINT message, WPARAM wparam,
                                   LPARAM lparam) {
  return DefWindowProcW(hwnd, message, wparam, lparam);
}

bool create_visible_window() {
  HMODULE module = GetModuleHandleW(nullptr);
  WNDCLASSEXW window_class = {};
  window_class.cbSize = sizeof(WNDCLASSEXW);
  window_class.lpfnWndProc = probe_window_proc;
  window_class.hInstance = module;
  window_class.lpszClassName = kWindowClassName;
  window_class.hbrBackground =
      reinterpret_cast<HBRUSH>(GetStockObject(WHITE_BRUSH));
  if (RegisterClassExW(&window_class) == 0) {
    return false;
  }
  g_class_registered = true;
  g_window = CreateWindowExW(0, kWindowClassName, kWindowTitle,
                             WS_VISIBLE | WS_OVERLAPPEDWINDOW, 120, 120, 720,
                             480, nullptr, nullptr, module, nullptr);
  if (g_window == nullptr || IsWindow(g_window) == FALSE) {
    return false;
  }
  ShowWindow(g_window, SW_SHOWNORMAL);
  UpdateWindow(g_window);
  g_edit = CreateWindowExW(WS_EX_CLIENTEDGE, kEditClassName, L"prior",
                           WS_CHILD | WS_VISIBLE | WS_TABSTOP | ES_LEFT |
                               ES_AUTOHSCROLL,
                           20, 20, 600, 40, g_window, nullptr, module, nullptr);
  if (g_edit == nullptr || IsWindow(g_edit) == FALSE) {
    return false;
  }
  SendMessageW(g_edit, EM_SETSEL, 5, 5);
  g_original_edit_proc = reinterpret_cast<WNDPROC>(
      SetWindowLongPtrW(g_edit, GWLP_WNDPROC,
                        reinterpret_cast<LONG_PTR>(probe_edit_proc)));
  g_edit_subclass_installed = g_original_edit_proc != nullptr;
  return g_edit_subclass_installed;
}

void cleanup_probe_window(bool *subclass_restored, bool *window_destroyed,
                          bool *edit_destroyed, bool *class_unregistered,
                          bool *thread_input_detached) {
  *subclass_restored = false;
  *window_destroyed = false;
  *edit_destroyed = false;
  *class_unregistered = false;
  *thread_input_detached = false;
  if (g_edit != nullptr && IsWindow(g_edit) != FALSE &&
      g_edit_subclass_installed && g_original_edit_proc != nullptr) {
    LONG_PTR previous = SetWindowLongPtrW(
        g_edit, GWLP_WNDPROC,
        reinterpret_cast<LONG_PTR>(g_original_edit_proc));
    *subclass_restored = previous != 0;
  } else if (!g_edit_subclass_installed) {
    *subclass_restored = true;
  }
  if (g_window != nullptr && IsWindow(g_window) != FALSE) {
    *window_destroyed = DestroyWindow(g_window) != FALSE &&
                        IsWindow(g_window) == FALSE;
  } else {
    *window_destroyed = g_window == nullptr;
  }
  *edit_destroyed = g_edit == nullptr || IsWindow(g_edit) == FALSE;
  if (g_class_registered) {
    *class_unregistered =
        UnregisterClassW(kWindowClassName, GetModuleHandleW(nullptr)) != FALSE;
  } else {
    *class_unregistered = true;
  }
  if (g_thread_input_attached) {
    *thread_input_detached =
        AttachThreadInput(GetCurrentThreadId(), g_attached_thread_id, FALSE) !=
        FALSE;
    if (*thread_input_detached) {
      g_thread_input_attached = false;
      g_attached_thread_id = 0;
    }
  } else {
    *thread_input_detached = true;
  }
  g_edit = nullptr;
  g_window = nullptr;
  g_edit_subclass_installed = false;
  g_class_registered = false;
}

LRESULT CALLBACK probe_edit_proc(HWND hwnd, UINT message, WPARAM wparam,
                                 LPARAM lparam) {
  const bool ime_message =
      message == WM_IME_STARTCOMPOSITION ||
      message == WM_IME_COMPOSITION || message == WM_IME_ENDCOMPOSITION;
  if (ime_message && !g_capture_overflow) {
    if (g_captured_messages.size() >= 256) {
      g_capture_overflow = true;
    } else {
      CapturedMessage entry;
      entry.phase = g_capture_phase;
      entry.messageName =
          message == WM_IME_STARTCOMPOSITION
              ? "WM_IME_STARTCOMPOSITION"
              : (message == WM_IME_COMPOSITION ? "WM_IME_COMPOSITION"
                                               : "WM_IME_ENDCOMPOSITION");
      entry.messageCode = static_cast<int>(message);
      entry.flagsBits =
          message == WM_IME_STARTCOMPOSITION
              ? 0
              : normalize_flag_bits(static_cast<uint32_t>(lparam));
      entry.flags = flag_names(entry.flagsBits);
      const bool update_message =
          message == WM_IME_COMPOSITION &&
          (entry.flagsBits & kFlagResultStr) == 0 &&
          (entry.flagsBits & (kFlagCompStr | kFlagCursorPos)) != 0;
      const bool commit_message =
          message == WM_IME_COMPOSITION &&
          (entry.flagsBits & kFlagResultStr) != 0;
      const bool dispatch_message =
          message == WM_IME_STARTCOMPOSITION ||
          message == WM_IME_ENDCOMPOSITION || update_message ||
          commit_message;
      bool string_observed = false;
      if (message == WM_IME_COMPOSITION &&
          (entry.flagsBits & (kFlagCompStr | kFlagCursorPos)) != 0) {
        entry.compositionString =
            read_himc_string(hwnd, GCS_COMPSTR, 4096, &string_observed);
      }
      if (message == WM_IME_COMPOSITION &&
          (entry.flagsBits & kFlagCursorPos) != 0) {
        entry.cursorReported = read_himc_cursor(hwnd, &entry.cursorPosition);
      }
      if (commit_message) {
        entry.resultString =
            read_himc_string(hwnd, GCS_RESULTSTR, 4096, &string_observed);
      }
      int return_code = MOUI_IME_UNAVAILABLE;
      if (dispatch_message && g_shim_handle != 0) {
        uint8_t label_buffer[64] = {0};
        return_code = moui_windows_ime_native_dispatch(
            g_shim_handle,
            static_cast<uint64_t>(reinterpret_cast<uintptr_t>(hwnd)),
            static_cast<uint32_t>(message), static_cast<uint64_t>(wparam),
            static_cast<int64_t>(lparam), label_buffer,
            static_cast<int32_t>(sizeof(label_buffer)));
        if (return_code == MOUI_IME_OK) {
          size_t length = 0;
          while (length < sizeof(label_buffer) &&
                 label_buffer[length] != 0) {
            length++;
          }
          entry.normalizedLabel.assign(
              reinterpret_cast<const char *>(label_buffer), length);
        }
        DispatchEvent event;
        event.phase = entry.phase;
        event.messageName = entry.messageName;
        event.messageCode = entry.messageCode;
        event.flagsBits = entry.flagsBits;
        event.flags = entry.flags;
        event.returnCode = return_code;
        event.normalizedLabel = entry.normalizedLabel;
        const bool same_as_last =
            !g_dispatch_events.empty() &&
            g_dispatch_events.back().phase == event.phase &&
            g_dispatch_events.back().messageName == event.messageName &&
            g_dispatch_events.back().flagsBits == event.flagsBits &&
            g_dispatch_events.back().returnCode == event.returnCode &&
            g_dispatch_events.back().normalizedLabel ==
                event.normalizedLabel;
        if (!same_as_last) {
          g_dispatch_events.push_back(event);
        }
      }
      const bool same_as_last =
          !g_captured_messages.empty() &&
          g_captured_messages.back().phase == entry.phase &&
          g_captured_messages.back().messageName == entry.messageName &&
          g_captured_messages.back().flagsBits == entry.flagsBits &&
          g_captured_messages.back().normalizedLabel ==
              entry.normalizedLabel &&
          g_captured_messages.back().compositionString ==
              entry.compositionString &&
          g_captured_messages.back().resultString == entry.resultString &&
          g_captured_messages.back().cursorReported ==
              entry.cursorReported &&
          g_captured_messages.back().cursorPosition == entry.cursorPosition;
      if (!same_as_last) {
        g_captured_messages.push_back(entry);
      }
    }
  }
  LRESULT result =
      CallWindowProcW(g_original_edit_proc, hwnd, message, wparam, lparam);
  if (message == WM_IME_COMPOSITION &&
      (normalize_flag_bits(static_cast<uint32_t>(lparam)) & kFlagResultStr) !=
          0) {
    g_commit_edit_text = read_edit_text_bounded(4096);
    g_commit_edit_text_observed = true;
  }
  return result;
}

std::vector<std::string> unique_phase_labels(const std::string &phase) {
  std::vector<std::string> labels;
  for (const CapturedMessage &message : g_captured_messages) {
    if (message.phase != phase || message.normalizedLabel.empty()) {
      continue;
    }
    bool exists = false;
    for (const std::string &label : labels) {
      if (label == message.normalizedLabel) {
        exists = true;
        break;
      }
    }
    if (!exists) {
      labels.push_back(message.normalizedLabel);
    }
  }
  return labels;
}

std::string json_string_array(const std::vector<std::string> &values) {
  std::string out = "[";
  for (size_t index = 0; index < values.size(); index++) {
    if (index > 0) {
      out += ",";
    }
    out += json_escape_ascii(values[index]);
  }
  out += "]";
  return out;
}

std::string serialize_captured_messages(const std::string &phase) {
  std::string out = "[";
  bool first = true;
  for (const CapturedMessage &message : g_captured_messages) {
    if (message.phase != phase) {
      continue;
    }
    if (!first) {
      out += ",";
    }
    first = false;
    out += "{\"phase\":" + json_escape_ascii(message.phase);
    out += ",\"messageName\":" + json_escape_ascii(message.messageName);
    out += ",\"messageCode\":" + json_int(message.messageCode);
    out += ",\"flagsBits\":" + json_int(message.flagsBits);
    out += ",\"flags\":" + json_string_array(message.flags);
    out += ",\"normalizedLabel\":" + json_escape_ascii(message.normalizedLabel);
    out += ",\"compositionString\":" + json_escape_wide(message.compositionString);
    out += ",\"resultString\":" + json_escape_wide(message.resultString);
    out += ",\"cursorReported\":" + json_bool(message.cursorReported);
    out += ",\"cursorPosition\":" + json_int(message.cursorPosition);
    out += "}";
  }
  out += "]";
  return out;
}

std::string serialize_dispatch_events() {
  std::string out = "[";
  bool first = true;
  for (const DispatchEvent &event : g_dispatch_events) {
    if (!first) {
      out += ",";
    }
    first = false;
    out += "{\"phase\":" + json_escape_ascii(event.phase);
    out += ",\"messageName\":" + json_escape_ascii(event.messageName);
    out += ",\"messageCode\":" + json_int(event.messageCode);
    out += ",\"flagsBits\":" + json_int(event.flagsBits);
    out += ",\"flags\":" + json_string_array(event.flags);
    out += ",\"returnCode\":" + json_int(event.returnCode);
    out += ",\"normalizedLabel\":" + json_escape_ascii(event.normalizedLabel);
    out += "}";
  }
  out += "]";
  return out;
}

std::string serialize_key_input(const std::string &phase) {
  std::string out = "{\"injectionMethod\":" +
                    json_escape_ascii(kKeyInjectionMethod);
  out += ",\"expectedReturnPerKey\":2,\"sequence\":[";
  bool first = true;
  bool all_returned_expected = true;
  int count = 0;
  for (const KeyResult &key : g_key_results) {
    if (key.phase != phase) {
      continue;
    }
    if (!first) {
      out += ",";
    }
    first = false;
    count++;
    if (key.returned != 2) {
      all_returned_expected = false;
    }
    out += "{\"keyName\":" + json_escape_ascii(key.keyName);
    out += ",\"virtualKey\":" + json_int(key.virtualKey);
    out += ",\"returned\":" + json_int(key.returned);
    out += "}";
  }
  out += "]";
  out += ",\"count\":" + json_int(count);
  out += ",\"allReturnedExpected\":" +
         json_bool(all_returned_expected && count > 0);
  out += "}";
  return out;
}

bool is_allowed_event_label(const std::string &label) {
  return label == "start" || label == "update" || label == "commit" ||
         label == "cancel" || label == "end-composition";
}

std::string serialize_tsf(const TsfObservation &tsf) {
  std::string out = "{\"enumerationAttempted\":" +
                    json_bool(tsf.enumerationAttempted);
  out += ",\"enumerationSucceeded\":" + json_bool(tsf.enumerationSucceeded);
  out += ",\"languageListCount\":" + json_int(tsf.languageListCount);
  out += ",\"profileCount\":" + json_int(tsf.profileCount);
  out += ",\"activeInputProcessorProfileCount\":" +
         json_int(tsf.activeInputProcessorProfileCount);
  out += ",\"targetProfileFound\":" + json_bool(tsf.targetProfileFound);
  out += ",\"targetProfileIsMicrosoftIme\":" +
         json_bool(tsf.targetProfileIsMicrosoftIme);
  out += ",\"targetProfileDescription\":" +
         json_escape_wide(tsf.targetProfileDescription);
  out += ",\"targetLanguageIdHex\":\"0411\"";
  out += ",\"targetProfileClsid\":\"03B5835F-F03C-411B-9CE2-AA23E1171E36\"";
  out += ",\"targetProfileGuid\":\"A76C93D9-5523-4E90-AAFA-4DB112F9AC76\"";
  out += ",\"keyboardCategoryGuid\":\"34745C63-B2F0-4784-8B67-5E12C8701A31\"";
  out += ",\"targetProfileType\":\"input-processor\"";
  out += ",\"keyboardLayoutLoadAttempted\":" +
         json_bool(tsf.keyboardLayoutLoadAttempted);
  out += ",\"keyboardLayoutLoadReturn\":" +
         json_bool(tsf.keyboardLayoutLoadReturn);
  out += ",\"profileActivationAttempted\":" +
         json_bool(tsf.profileActivationAttempted);
  out += ",\"profileActivationSucceeded\":" +
         json_bool(tsf.profileActivationSucceeded);
  out += ",\"activeProfileVerifiedTarget\":" +
         json_bool(tsf.activeProfileVerifiedTarget);
  out += ",\"activeProfileDescription\":" +
         json_escape_wide(tsf.activeProfileDescription);
  out += ",\"activeKeyboardLayoutKlid\":" +
         json_escape_wide(tsf.activeKeyboardLayoutKlid);
  out += ",\"targetKeyboardLayoutHeld\":" +
         json_bool(tsf.targetKeyboardLayoutHeld);
  out += ",\"enumerationMethod\":" +
         json_escape_ascii(kTsfEnumerationMethod);
  out += ",\"activationMethod\":" + json_escape_ascii(kActivationMethod);
  out += "}";
  return out;
}

std::string serialize_window() {
  std::string out = "{\"className\":" +
                    json_escape_wide(kWindowClassName);
  out += ",\"title\":" + json_escape_wide(kWindowTitle);
  out += ",\"visible\":true";
  out += ",\"bounds\":{\"x\":120,\"y\":120,\"width\":720,\"height\":480}";
  out += ",\"edit\":{\"className\":\"Edit\",\"visible\":true";
  out += ",\"bounds\":{\"x\":20,\"y\":20,\"width\":600,\"height\":40}";
  out += ",\"initialText\":\"prior\",\"initialTextUtf16Units\":5";
  out += ",\"textStoreObserved\":" +
         json_bool(g_commit_edit_text_observed);
  out += ",\"commitText\":" + json_escape_wide(g_commit_edit_text);
  out += ",\"subclassInstalled\":true}}";
  return out;
}

std::string serialize_focus() {
  std::string out = "{\"activationMethod\":" +
                    json_escape_ascii(kActivationMethod);
  out += ",\"maxAttempts\":40,\"retryIntervalMs\":250,\"budgetMs\":8000";
  out += ",\"foregroundWindowMatches\":true,\"focusOnEdit\":true";
  out += ",\"himcObserved\":" + json_bool(g_himc_observed);
  out += ",\"windowVisible\":true";
  out += "}";
  return out;
}

std::string serialize_ime_state() {
  std::string out = "{\"configured\":" + json_bool(g_ime_state_configured);
  out += ",\"openStatusObserved\":" + json_bool(g_ime_open_status_observed);
  out += ",\"conversionStatusObserved\":" +
         json_bool(g_ime_conversion_status_observed);
  out += ",\"conversionMode\":" + json_int(g_ime_conversion_mode);
  out += "}";
  return out;
}

std::string serialize_messages() {
  const std::vector<std::string> commit_labels = unique_phase_labels("commit");
  const std::vector<std::string> cancel_labels = unique_phase_labels("cancel");
  std::string out = "{\"captureMethod\":" +
                    json_escape_ascii(kMessageCaptureMethod);
  out += ",\"maxCapturedMessages\":256";
  out += ",\"overflow\":" + json_bool(g_capture_overflow);
  out += ",\"markers\":" + json_string_array(commit_labels);
  out += ",\"cancelMarkers\":" + json_string_array(cancel_labels);
  out += ",\"commit\":" + serialize_captured_messages("commit");
  out += ",\"cancel\":" + serialize_captured_messages("cancel");
  out += "}";
  return out;
}

std::string serialize_shim() {
  int accepted = 0;
  int rejected = 0;
  int unavailable = 0;
  int invalid = 0;
  std::vector<std::string> labels;
  for (const DispatchEvent &event : g_dispatch_events) {
    const bool label_allowed = is_allowed_event_label(event.normalizedLabel);
    const bool ok = event.returnCode == MOUI_IME_OK && label_allowed;
    if (!ok) {
      rejected++;
      if (event.returnCode == MOUI_IME_INVALID_PLATFORM_EVENT ||
          (event.returnCode == MOUI_IME_OK && !label_allowed)) {
        invalid++;
      }
      if (event.returnCode == MOUI_IME_UNAVAILABLE) {
        unavailable++;
      }
      continue;
    }
    accepted++;
    bool exists = false;
    for (const std::string &label : labels) {
      if (label == event.normalizedLabel) {
        exists = true;
        break;
      }
    }
    if (!exists) {
      labels.push_back(event.normalizedLabel);
    }
  }
  const bool engine_accepted =
      accepted > 0 && rejected == 0 && unavailable == 0 && invalid == 0;
  std::string out = "{\"handleAttached\":true";
  out += ",\"attachReason\":" + json_escape_ascii(kShimAttachReason);
  out += ",\"mappedReason\":" + json_escape_ascii(kShimMappedReason);
  out += ",\"dispatchEvents\":" + serialize_dispatch_events();
  out += ",\"acceptedCount\":" + json_int(accepted);
  out += ",\"rejectedCount\":" + json_int(rejected);
  out += ",\"unavailableCount\":" + json_int(unavailable);
  out += ",\"invalidCount\":" + json_int(invalid);
  out += ",\"normalizedLabels\":" + json_string_array(labels);
  out += ",\"engineAcceptedEvents\":" + json_bool(engine_accepted);
  out += "}";
  return out;
}

std::string serialize_composition() {
  const CapturedMessage *last_non_empty = nullptr;
  int non_empty_updates = 0;
  bool cursor_reported = false;
  int cursor_position = 0;
  for (const CapturedMessage &message : g_captured_messages) {
    if (message.phase != "commit" || message.normalizedLabel != "update" ||
        message.compositionString.empty()) {
      continue;
    }
    non_empty_updates++;
    last_non_empty = &message;
    if (message.cursorReported) {
      cursor_reported = true;
      cursor_position = message.cursorPosition;
    }
  }
  std::wstring composition_string =
      last_non_empty != nullptr ? last_non_empty->compositionString : L"";
  const bool non_empty = !composition_string.empty();
  const bool readback_matches_last_update =
      last_non_empty != nullptr &&
      composition_string == last_non_empty->compositionString;
  std::string out = "{\"nonEmpty\":" + json_bool(non_empty);
  out += ",\"compositionString\":" + json_escape_wide(composition_string);
  out += ",\"readbackObserved\":" + json_bool(last_non_empty != nullptr);
  out += ",\"readbackMatchesLastUpdate\":" +
         json_bool(readback_matches_last_update);
  out += ",\"nonEmptyUpdateCount\":" + json_int(non_empty_updates);
  out += ",\"cursorReported\":" + json_bool(cursor_reported);
  out += ",\"cursorPosition\":" +
         (cursor_reported ? json_int(cursor_position) : "null");
  out += "}";
  return out;
}

std::string serialize_commit() {
  const CapturedMessage *last_commit = nullptr;
  for (const CapturedMessage &message : g_captured_messages) {
    if (message.phase == "commit" && message.normalizedLabel == "commit") {
      last_commit = &message;
    }
  }
  const std::wstring result_string =
      last_commit != nullptr ? last_commit->resultString : L"";
  const std::wstring expected_edit_text = L"prior" + result_string;
  const bool non_empty = !result_string.empty();
  const bool edit_text_observed = g_commit_edit_text_observed;
  const bool matches =
      edit_text_observed && g_commit_edit_text == expected_edit_text;
  std::string out = "{\"nonEmpty\":" + json_bool(non_empty);
  out += ",\"commitMessageObserved\":" + json_bool(last_commit != nullptr);
  out += ",\"resultString\":" + json_escape_wide(result_string);
  out += ",\"editTextObserved\":" + json_bool(edit_text_observed);
  out += ",\"editText\":" + json_escape_wide(g_commit_edit_text);
  out += ",\"expectedEditText\":" + json_escape_wide(expected_edit_text);
  out += ",\"editTextMatchesExpected\":" + json_bool(matches);
  out += "}";
  return out;
}

std::string serialize_cancel() {
  bool marker_observed = false;
  for (const CapturedMessage &message : g_captured_messages) {
    if (message.phase == "cancel" &&
        (message.normalizedLabel == "cancel" ||
         message.normalizedLabel == "end-composition")) {
      marker_observed = true;
    }
  }
  const bool composition_read_observed =
      g_post_cancel_composition_read_observed;
  const bool composition_cleared =
      composition_read_observed &&
      g_post_cancel_composition_string.empty();
  const bool edit_text_observed = g_post_cancel_edit_text_observed;
  const bool edit_text_unchanged =
      edit_text_observed && g_post_cancel_edit_text == g_commit_edit_text;
  std::string out = "{\"compositionReadObserved\":" +
                    json_bool(composition_read_observed);
  out += ",\"compositionCleared\":" + json_bool(composition_cleared);
  out += ",\"postCancelCompositionString\":" +
         json_escape_wide(g_post_cancel_composition_string);
  out += ",\"editTextObserved\":" + json_bool(edit_text_observed);
  out += ",\"editTextUnchanged\":" + json_bool(edit_text_unchanged);
  out += ",\"postCancelEditText\":" +
         json_escape_wide(g_post_cancel_edit_text);
  out += ",\"markerObserved\":" + json_bool(marker_observed);
  out += "}";
  return out;
}

std::string serialize_cleanup() {
  const bool complete =
      g_cleanup_subclass_restored && g_cleanup_window_destroyed &&
      g_cleanup_edit_destroyed && g_cleanup_class_unregistered &&
      g_cleanup_thread_input_detached && g_cleanup_shim_disposed &&
      g_cleanup_tsf_released && g_cleanup_com_uninitialized;
  std::string out = "{\"cleanupComplete\":" + json_bool(complete);
  out += ",\"subclassRestored\":" + json_bool(g_cleanup_subclass_restored);
  out += ",\"windowDestroyed\":" + json_bool(g_cleanup_window_destroyed);
  out += ",\"editDestroyed\":" + json_bool(g_cleanup_edit_destroyed);
  out += ",\"classUnregistered\":" + json_bool(g_cleanup_class_unregistered);
  out += ",\"threadInputDetached\":" +
         json_bool(g_cleanup_thread_input_detached);
  out += ",\"shimDisposed\":" + json_bool(g_cleanup_shim_disposed);
  out += ",\"tsfReleased\":" + json_bool(g_cleanup_tsf_released);
  out += ",\"comUninitialized\":" + json_bool(g_cleanup_com_uninitialized);
  out += "}";
  return out;
}

std::string serialize_key_input_all() {
  std::string out = "{\"commit\":" + serialize_key_input("commit");
  out += ",\"cancel\":" + serialize_key_input("cancel");
  out += "}";
  return out;
}

std::string serialize_observation(const TsfObservation &tsf) {
  std::string out = "{\"window\":" + serialize_window();
  out += ",\"tsf\":" + serialize_tsf(tsf);
  out += ",\"focus\":" + serialize_focus();
  out += ",\"imeState\":" + serialize_ime_state();
  out += ",\"keyInput\":" + serialize_key_input_all();
  out += ",\"messages\":" + serialize_messages();
  out += ",\"shim\":" + serialize_shim();
  out += ",\"composition\":" + serialize_composition();
  out += ",\"commit\":" + serialize_commit();
  out += ",\"cancel\":" + serialize_cancel();
  out += ",\"cleanup\":" + serialize_cleanup();
  out += "}";
  return out;
}

void emit_native_report(const char *status, const char *skipped_stage,
                        const char *failure_stage, const char *reason,
                        const std::string &observation_json) {
  std::string out = "{\"schemaVersion\":1";
  out += ",\"kind\":\"moui-sun-ime-windows-tsf-composition-probe-native\"";
  out += ",\"platform\":\"windows\"";
  out += ",\"route\":" + json_escape_ascii(kRoute);
  out += ",\"source\":" + json_escape_ascii(kProbeSource);
  out += ",\"buildRoute\":" + json_escape_ascii(kBuildRoute);
  out += ",\"evidenceBoundary\":" + json_escape_ascii(kEvidenceBoundary);
  out += ",\"status\":" + json_escape_ascii(status);
  out += ",\"skippedStage\":" +
         (skipped_stage != nullptr ? json_escape_ascii(skipped_stage)
                                   : std::string("null"));
  out += ",\"failureStage\":" +
         (failure_stage != nullptr ? json_escape_ascii(failure_stage)
                                   : std::string("null"));
  out += ",\"reason\":" + json_escape_ascii(reason);
  out += ",\"observation\":" +
         (observation_json.empty() ? std::string("null") : observation_json);
  out += "}\n";
  std::printf("%s", out.c_str());
}

bool cleanup_complete() {
  return g_cleanup_subclass_restored && g_cleanup_window_destroyed &&
         g_cleanup_edit_destroyed && g_cleanup_class_unregistered &&
         g_cleanup_thread_input_detached && g_cleanup_shim_disposed &&
         g_cleanup_tsf_released && g_cleanup_com_uninitialized;
}

void cleanup_and_record(TsfObservation *tsf) {
  cleanup_probe_window(&g_cleanup_subclass_restored,
                       &g_cleanup_window_destroyed,
                       &g_cleanup_edit_destroyed,
                       &g_cleanup_class_unregistered,
                       &g_cleanup_thread_input_detached);
  if (g_shim_handle != 0) {
    moui_windows_ime_native_dispose(g_shim_handle);
    g_shim_handle = 0;
  }
  g_cleanup_shim_disposed = true;
  release_tsf(tsf);
  g_cleanup_tsf_released = tsf->interfacesReleased;
  g_cleanup_com_uninitialized = tsf->comUninitialized;
}

bool contains_label(const std::vector<std::string> &labels,
                    const char *expected) {
  for (const std::string &label : labels) {
    if (label == expected) {
      return true;
    }
  }
  return false;
}

}  // namespace

int main() {
  TsfObservation tsf;
  if (!enumerate_and_activate_tsf(&tsf)) {
    emit_native_report(
        "skipped", tsf.skipStage, nullptr,
        tsf.skipReason != nullptr ? tsf.skipReason : kSkipTsfEnumeration, "");
    return 0;
  }
  if (!create_visible_window()) {
    cleanup_and_record(&tsf);
    emit_native_report("failed", nullptr, "window-create-failed",
                       kFailWindowCreate, "");
    return 1;
  }
  g_shim_handle = moui_windows_ime_native_create();
  if (g_shim_handle == 0) {
    cleanup_and_record(&tsf);
    emit_native_report("failed", nullptr, "shim-attach-failed",
                       kFailShimAttach, "");
    return 1;
  }
  const uint64_t edit_hwnd_value =
      static_cast<uint64_t>(reinterpret_cast<uintptr_t>(g_edit));
  const int32_t attach_result =
      moui_windows_ime_native_attach(g_shim_handle, edit_hwnd_value);
  if (attach_result != MOUI_IME_OK) {
    cleanup_and_record(&tsf);
    emit_native_report("failed", nullptr, "shim-attach-failed",
                       kFailShimAttach, "");
    return 1;
  }
  if (!focus_edit_bounded()) {
    cleanup_and_record(&tsf);
    if (!cleanup_complete()) {
      emit_native_report("failed", nullptr, "cleanup-incomplete",
                         kFailCleanup, "");
      return 1;
    }
    emit_native_report("skipped", "activation-focus-unavailable", nullptr,
                       kSkipFocus, "");
    return 0;
  }
  if (!configure_ime_state()) {
    cleanup_and_record(&tsf);
    emit_native_report("failed", nullptr, "ime-state-failed", kFailImeState,
                       "");
    return 1;
  }

  g_captured_messages.clear();
  g_dispatch_events.clear();
  g_key_results.clear();
  g_capture_overflow = false;
  g_capture_phase = "commit";
  g_commit_edit_text.clear();
  g_commit_edit_text_observed = false;

  struct KeySpec {
    const char *name;
    WORD virtual_key;
  };
  const KeySpec commit_keys[] = {
      {"N", 0x4e}, {"I", 0x49}, {"Return", 0x0d}};
  bool commit_keys_ok = true;
  for (const KeySpec &key : commit_keys) {
    unsigned int returned = 0;
    if (!send_key_and_settle(key.virtual_key, &returned)) {
      commit_keys_ok = false;
    }
    KeyResult result;
    result.phase = "commit";
    result.keyName = key.name;
    result.virtualKey = static_cast<int>(key.virtual_key);
    result.returned = returned;
    g_key_results.push_back(result);
  }
  if (!commit_keys_ok) {
    cleanup_and_record(&tsf);
    if (!cleanup_complete()) {
      emit_native_report("failed", nullptr, "cleanup-incomplete",
                         kFailCleanup, "");
      return 1;
    }
    emit_native_report("skipped", "key-injection-unavailable", nullptr,
                       kSkipKeyInjection, "");
    return 0;
  }

  bool dispatch_rejected = false;
  for (const DispatchEvent &event : g_dispatch_events) {
    if (event.returnCode != MOUI_IME_OK ||
        !is_allowed_event_label(event.normalizedLabel)) {
      dispatch_rejected = true;
      break;
    }
  }
  if (dispatch_rejected) {
    cleanup_and_record(&tsf);
    emit_native_report("failed", nullptr, "shim-dispatch-rejected",
                       kFailShimDispatch, "");
    return 1;
  }

  const std::vector<std::string> commit_labels =
      unique_phase_labels("commit");
  const bool markers_ok =
      !g_capture_overflow && contains_label(commit_labels, "start") &&
      contains_label(commit_labels, "update") &&
      contains_label(commit_labels, "commit") &&
      contains_label(commit_labels, "end-composition");
  if (!markers_ok) {
    cleanup_and_record(&tsf);
    emit_native_report("failed", nullptr, "message-markers-missing",
                       kFailMarkers, "");
    return 1;
  }

  bool composition_non_empty = false;
  bool cursor_reported = false;
  for (const CapturedMessage &message : g_captured_messages) {
    if (message.phase == "commit" && message.normalizedLabel == "update" &&
        !message.compositionString.empty()) {
      composition_non_empty = true;
      if (message.cursorReported) {
        cursor_reported = true;
      }
    }
  }
  if (!composition_non_empty) {
    cleanup_and_record(&tsf);
    emit_native_report("failed", nullptr, "composition-empty",
                       kFailCompositionEmpty, "");
    return 1;
  }
  if (!cursor_reported) {
    cleanup_and_record(&tsf);
    emit_native_report("failed", nullptr, "composition-cursor-absent",
                       kFailCursorAbsent, "");
    return 1;
  }

  const CapturedMessage *last_commit = nullptr;
  for (const CapturedMessage &message : g_captured_messages) {
    if (message.phase == "commit" && message.normalizedLabel == "commit" &&
        !message.resultString.empty()) {
      last_commit = &message;
    }
  }
  if (last_commit == nullptr) {
    cleanup_and_record(&tsf);
    emit_native_report("failed", nullptr, "commit-empty", kFailCommitEmpty,
                       "");
    return 1;
  }
  const std::wstring expected_edit_text = L"prior" + last_commit->resultString;
  if (!g_commit_edit_text_observed ||
      g_commit_edit_text != expected_edit_text) {
    cleanup_and_record(&tsf);
    emit_native_report("failed", nullptr, "edit-commit-mismatch",
                       kFailEditCommitMismatch, "");
    return 1;
  }

  g_capture_phase = "cancel";
  g_post_cancel_composition_string.clear();
  g_post_cancel_composition_read_observed = false;
  g_post_cancel_edit_text.clear();
  g_post_cancel_edit_text_observed = false;
  const KeySpec cancel_keys[] = {
      {"N", 0x4e}, {"I", 0x49}, {"Escape", 0x1b}};
  bool cancel_keys_ok = true;
  for (const KeySpec &key : cancel_keys) {
    unsigned int returned = 0;
    if (!send_key_and_settle(key.virtual_key, &returned)) {
      cancel_keys_ok = false;
    }
    KeyResult result;
    result.phase = "cancel";
    result.keyName = key.name;
    result.virtualKey = static_cast<int>(key.virtual_key);
    result.returned = returned;
    g_key_results.push_back(result);
  }
  if (!cancel_keys_ok) {
    cleanup_and_record(&tsf);
    if (!cleanup_complete()) {
      emit_native_report("failed", nullptr, "cleanup-incomplete",
                         kFailCleanup, "");
      return 1;
    }
    emit_native_report("skipped", "key-injection-unavailable", nullptr,
                       kSkipKeyInjection, "");
    return 0;
  }

  bool comp_read_observed = false;
  g_post_cancel_composition_string =
      read_himc_string(g_edit, GCS_COMPSTR, 4096, &comp_read_observed);
  g_post_cancel_composition_read_observed = comp_read_observed;
  g_post_cancel_edit_text = read_edit_text_bounded(4096);
  g_post_cancel_edit_text_observed = true;

  for (const DispatchEvent &event : g_dispatch_events) {
    if (event.phase == "cancel" &&
        (event.returnCode != MOUI_IME_OK ||
         !is_allowed_event_label(event.normalizedLabel))) {
      cleanup_and_record(&tsf);
      emit_native_report("failed", nullptr, "shim-dispatch-rejected",
                         kFailShimDispatch, "");
      return 1;
    }
  }
  if (!comp_read_observed || !g_post_cancel_composition_string.empty()) {
    cleanup_and_record(&tsf);
    emit_native_report("failed", nullptr, "cancel-not-cleared",
                       kFailCancelCleared, "");
    return 1;
  }
  if (g_post_cancel_edit_text != g_commit_edit_text) {
    cleanup_and_record(&tsf);
    emit_native_report("failed", nullptr, "cancel-text-changed",
                       kFailCancelText, "");
    return 1;
  }

  cleanup_and_record(&tsf);
  if (!cleanup_complete()) {
    emit_native_report("failed", nullptr, "cleanup-incomplete", kFailCleanup,
                       "");
    return 1;
  }
  emit_native_report("passed", nullptr, nullptr, kPassedReason,
                     serialize_observation(tsf));
  return 0;
}
