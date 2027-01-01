#include <windows.h>
#include <objbase.h>
#include <oleauto.h>
#include <UIAutomation.h>
#include <UIAutomationCore.h>
#include <UIAutomationCoreApi.h>

#include "../../moui_sun_renderer/accessibility/host_engine/native/accessibility_engine.h"
#include "windows-uia-delivered-events-contract.h"
#include "windows-uia-delivered-events-exports.h"

#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <sstream>
#include <string>
#include <vector>

struct HostWindowContext {
  HWND hwnd;
  IRawElementProviderSimple *rootProvider;
  bool wmGetObjectObserved;
  bool providerReturnObserved;
  LRESULT providerReturnResult;
  bool wmDestroyDetachObserved;
  LRESULT wmDestroyDetachResult;
};

static HostWindowContext *host_context_from_hwnd(HWND hwnd) {
  return reinterpret_cast<HostWindowContext *>(
      GetWindowLongPtrW(hwnd, GWLP_USERDATA));
}

static LRESULT CALLBACK host_window_proc(HWND hwnd, UINT message,
                                         WPARAM wParam, LPARAM lParam) {
  if (message == WM_NCCREATE) {
    CREATESTRUCTW *create = reinterpret_cast<CREATESTRUCTW *>(lParam);
    HostWindowContext *context = create == NULL
                                     ? NULL
                                     : reinterpret_cast<HostWindowContext *>(
                                           create->lpCreateParams);
    SetWindowLongPtrW(hwnd, GWLP_USERDATA,
                      reinterpret_cast<LONG_PTR>(context));
    if (context != NULL) {
      context->hwnd = hwnd;
    }
    return DefWindowProcW(hwnd, message, wParam, lParam);
  }

  HostWindowContext *context = host_context_from_hwnd(hwnd);
  if (message == WM_GETOBJECT && context != NULL &&
      context->rootProvider != NULL && lParam == UiaRootObjectId) {
    context->wmGetObjectObserved = true;
    LRESULT result = UiaReturnRawElementProvider(
        hwnd, wParam, lParam, context->rootProvider);
    context->providerReturnObserved = result != 0;
    context->providerReturnResult = result;
    return result;
  }

  if (message == WM_DESTROY && context != NULL) {
    LRESULT detach = UiaReturnRawElementProvider(hwnd, 0, 0, NULL);
    context->wmDestroyDetachObserved = true;
    context->wmDestroyDetachResult = detach;
    return detach;
  }

  return DefWindowProcW(hwnd, message, wParam, lParam);
}

static void pump_messages_once() {
  MSG message;
  while (PeekMessageW(&message, NULL, 0, 0, PM_REMOVE)) {
    if (message.message == WM_QUIT) {
      return;
    }
    TranslateMessage(&message);
    DispatchMessageW(&message);
  }
}

static void pump_messages_for(uint64_t milliseconds) {
  uint64_t start = GetTickCount64();
  while (GetTickCount64() - start < milliseconds) {
    pump_messages_once();
    Sleep(5);
  }
}

static bool pump_until_path_exists(const std::string &path,
                                   uint64_t timeoutMs) {
  uint64_t start = GetTickCount64();
  while (GetTickCount64() - start < timeoutMs) {
    pump_messages_once();
    DWORD attributes = GetFileAttributesA(path.c_str());
    if (attributes != INVALID_FILE_ATTRIBUTES &&
        (attributes & FILE_ATTRIBUTE_DIRECTORY) == 0) {
      return true;
    }
    Sleep(5);
  }
  pump_messages_once();
  DWORD attributes = GetFileAttributesA(path.c_str());
  return attributes != INVALID_FILE_ATTRIBUTES &&
         (attributes & FILE_ATTRIBUTE_DIRECTORY) == 0;
}

static bool read_text_file(const std::string &path, std::string &content) {
  std::ifstream stream(path, std::ios::in | std::ios::binary);
  if (!stream.is_open()) {
    return false;
  }
  std::ostringstream buffer;
  buffer << stream.rdbuf();
  content = buffer.str();
  while (!content.empty() &&
         (content.back() == '\r' || content.back() == '\n' ||
          content.back() == ' ' || content.back() == '\t')) {
    content.pop_back();
  }
  return true;
}

static bool write_text_file(const std::string &path,
                            const std::string &content) {
  const std::string temporaryPath =
      path + ".tmp-" + std::to_string(GetCurrentProcessId());
  std::ofstream stream(temporaryPath,
                       std::ios::out | std::ios::binary | std::ios::trunc);
  if (!stream.is_open()) {
    return false;
  }
  stream << content;
  stream.close();
  if (stream.fail()) {
    DeleteFileA(temporaryPath.c_str());
    return false;
  }
  if (!MoveFileExA(temporaryPath.c_str(), path.c_str(),
                   MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH)) {
    DeleteFileA(temporaryPath.c_str());
    return false;
  }
  return true;
}

static std::wstring utf8_to_wide(const std::string &text) {
  if (text.empty()) {
    return std::wstring();
  }
  int needed = MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS,
                                   text.data(),
                                   static_cast<int>(text.size()), NULL, 0);
  if (needed <= 0) {
    return std::wstring();
  }
  std::wstring wide(static_cast<size_t>(needed), L'\0');
  MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, text.data(),
                      static_cast<int>(text.size()), &wide[0], needed);
  return wide;
}

static std::string module_basename() {
  wchar_t path[32768];
  DWORD length = GetModuleFileNameW(NULL, path, 32768);
  if (length == 0 || length >= 32768) {
    return "windows-uia-delivered-events-host.exe";
  }
  const wchar_t *basename = path;
  for (DWORD index = 0; index < length; ++index) {
    if (path[index] == L'\\' || path[index] == L'/') {
      basename = path + index + 1;
    }
  }
  int needed = WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, basename,
                                   -1, NULL, 0, NULL, NULL);
  if (needed <= 1) {
    return "windows-uia-delivered-events-host.exe";
  }
  std::string result(static_cast<size_t>(needed - 1), '\0');
  WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, basename, -1,
                      &result[0], needed, NULL, NULL);
  return result;
}

static std::string adapter_reason(uint64_t bridge) {
  uint8_t buffer[512];
  memset(buffer, 0, sizeof(buffer));
  moui_windows_a11y_native_reason(bridge, buffer, sizeof(buffer));
  return reinterpret_cast<const char *>(buffer);
}

static int32_t query_bool_property(IRawElementProviderSimple *provider,
                                   int32_t propertyId, bool &value,
                                   bool &wasBoolean) {
  VARIANT variant;
  VariantInit(&variant);
  HRESULT hr = provider->GetPropertyValue(propertyId, &variant);
  wasBoolean = SUCCEEDED(hr) && variant.vt == VT_BOOL;
  if (wasBoolean) {
    value = variant.boolVal != VARIANT_FALSE;
  }
  VariantClear(&variant);
  return static_cast<int32_t>(hr);
}

static void fnv_update(uint64_t &hash, const void *bytes, size_t length) {
  const uint8_t *data = reinterpret_cast<const uint8_t *>(bytes);
  for (size_t index = 0; index < length; ++index) {
    hash ^= static_cast<uint64_t>(data[index]);
    hash *= 0x00000100000001B3ULL;
  }
}

static uint64_t tree_fingerprint(MouiA11yEngine *engine) {
  uint64_t hash = 0xCBF29CE484222325ULL;
  int32_t count = moui_a11y_core_live_node_count(engine);
  fnv_update(hash, &count, sizeof(count));
  for (int32_t index = 0; index < count; ++index) {
    const MouiA11yNodeView *node = moui_a11y_core_live_node(engine, index);
    if (node == NULL) {
      continue;
    }
    fnv_update(hash, node->id, static_cast<size_t>(node->id_len));
    fnv_update(hash, node->label, static_cast<size_t>(node->label_len));
    fnv_update(hash, &node->state_flags, sizeof(node->state_flags));
    fnv_update(hash, &node->action_mask, sizeof(node->action_mask));
    fnv_update(hash, &node->live_region, sizeof(node->live_region));
    fnv_update(hash, &node->role, sizeof(node->role));
    fnv_update(hash, &node->x, sizeof(node->x));
    fnv_update(hash, &node->y, sizeof(node->y));
    fnv_update(hash, &node->width, sizeof(node->width));
    fnv_update(hash, &node->height, sizeof(node->height));
  }
  return hash;
}

struct CleanupFacts {
  bool uiaDisconnectProviderCalled;
  bool uiaDisconnectProviderBeforeDestroy;
  int32_t uiaDisconnectProviderHr;
  bool providerReleaseWaitTimedOut;
  uint64_t totalRefCountBeforeOwnerRelease;
  bool wmDestroyDetachObserved;
  int32_t wmDestroyDetachResult;
  bool windowDestroyed;
  bool bridgeDisposed;
  uint64_t rootProviderOwnerReleaseRemaining;
  bool engineDisposed;
  bool windowClassUnregistered;
  bool comUninitialized;
  bool cleanupComplete;
  std::vector<std::string> errors;
};

static CleanupFacts cleanup_host(HostWindowContext &context,
                                 HWND hwnd, IRawElementProviderSimple *rootProvider,
                                 uint64_t bridge, MouiA11yEngine *engine,
                                 HINSTANCE instance, ATOM windowClass) {
  CleanupFacts facts;
  facts.uiaDisconnectProviderCalled = false;
  facts.uiaDisconnectProviderBeforeDestroy = false;
  facts.uiaDisconnectProviderHr = 0;
  facts.providerReleaseWaitTimedOut = false;
  facts.totalRefCountBeforeOwnerRelease = 0;
  facts.wmDestroyDetachObserved = false;
  facts.wmDestroyDetachResult = 0;
  facts.windowDestroyed = false;
  facts.bridgeDisposed = false;
  facts.rootProviderOwnerReleaseRemaining = 0;
  facts.engineDisposed = false;
  facts.windowClassUnregistered = false;
  facts.comUninitialized = false;
  facts.cleanupComplete = true;

  const bool providerAttached = context.wmGetObjectObserved &&
                                context.providerReturnObserved;
  context.rootProvider = NULL;
  if (rootProvider != NULL && providerAttached) {
    facts.uiaDisconnectProviderCalled = true;
    facts.uiaDisconnectProviderBeforeDestroy = true;
    HRESULT hr = UiaDisconnectProvider(rootProvider);
    facts.uiaDisconnectProviderHr = static_cast<int32_t>(hr);
    if (hr != S_OK) {
      facts.errors.push_back("UiaDisconnectProvider returned " +
                             hresult_name(static_cast<int32_t>(hr)));
    }
  }
  if (rootProvider != NULL && bridge != 0) {
    const uint64_t start = GetTickCount64();
    while (moui_windows_a11y_native_root_ref_count(bridge) > 2 &&
           GetTickCount64() - start < 5000) {
      pump_messages_for(25);
    }
    int32_t count = moui_windows_a11y_native_root_ref_count(bridge);
    facts.totalRefCountBeforeOwnerRelease =
        count < 0 ? 0 : static_cast<uint64_t>(count);
    facts.providerReleaseWaitTimedOut =
        count > 2 || GetTickCount64() - start >= 5000;
    if (facts.providerReleaseWaitTimedOut) {
      facts.errors.push_back(
          "root provider retained external UI Automation references after "
          "UiaDisconnectProvider beyond the bounded 5000ms release wait");
    }
  }

  if (hwnd != NULL && IsWindow(hwnd)) {
    BOOL destroyed = DestroyWindow(hwnd);
    facts.windowDestroyed = destroyed != FALSE;
    if (!facts.windowDestroyed) {
      facts.errors.push_back("DestroyWindow failed (Win32 error " +
                             std::to_string(GetLastError()) + ")");
    }
  } else {
    facts.windowDestroyed = hwnd == NULL;
  }
  pump_messages_for(250);
  facts.wmDestroyDetachObserved = context.wmDestroyDetachObserved;
  facts.wmDestroyDetachResult =
      static_cast<int32_t>(context.wmDestroyDetachResult);
  if (facts.windowDestroyed && !facts.wmDestroyDetachObserved) {
    facts.errors.push_back("WM_DESTROY provider detach was not observed");
  }
  if (facts.wmDestroyDetachObserved && facts.wmDestroyDetachResult != 0) {
    facts.errors.push_back("WM_DESTROY UiaReturnRawElementProvider detach "
                           "returned " + hex64(static_cast<uint64_t>(
                               context.wmDestroyDetachResult)));
  }

  if (bridge != 0) {
    moui_windows_a11y_native_dispose(bridge);
    facts.bridgeDisposed = true;
  }
  if (rootProvider != NULL) {
    facts.rootProviderOwnerReleaseRemaining =
        static_cast<uint64_t>(rootProvider->Release());
    if (facts.rootProviderOwnerReleaseRemaining != 0) {
      facts.errors.push_back("root provider retained external UI Automation "
                             "references after UiaDisconnectProvider and "
                             "WM_DESTROY detach");
    }
  }
  if (engine != NULL) {
    moui_a11y_core_dispose(engine);
    facts.engineDisposed = true;
  }
  if (windowClass != 0) {
    facts.windowClassUnregistered =
        UnregisterClassW(
            reinterpret_cast<LPCWSTR>(MAKEINTATOM(windowClass)),
            instance) != FALSE;
    if (!facts.windowClassUnregistered) {
      facts.errors.push_back("UnregisterClassW failed (Win32 error " +
                             std::to_string(GetLastError()) + ")");
    }
  }

  CoUninitialize();
  facts.comUninitialized = true;
  facts.cleanupComplete = facts.errors.empty();
  return facts;
}

struct HostOptions {
  std::string runId;
  std::string ipcDir;
  std::string hostReadyPath;
  std::string registrationMarkerPath;
  std::string actionMarkerPath;
  std::string clientResultPath;
  std::string hostResultPath;
  uint64_t timeoutMs;
};

struct ActionFacts {
  bool registrationMarkerObserved;
  bool registrationMarkerContentPresent;
  std::string registrationMarkerContent;
  bool hostActionsAfterRegistration;
  bool engineAnnouncementKnown;
  int32_t engineAnnouncementCode;
  bool nativeAnnouncementKnown;
  int32_t nativeAnnouncementCode;
  bool announcementReasonPresent;
  std::string announcementReason;
  bool engineFocusKnown;
  int32_t engineFocusCode;
  bool nativeFocusKnown;
  int32_t nativeFocusCode;
  bool focusReasonPresent;
  std::string focusReason;
  int32_t announcementsQueuedDelta;
  int32_t focusRequestsQueuedDelta;
  int32_t actionRequestsQueuedDelta;
  bool treeRevisionKnown;
  int32_t treeRevisionBefore;
  int32_t treeRevisionAfter;
  bool liveNodeCountKnown;
  int32_t liveNodeCountBefore;
  int32_t liveNodeCountAfter;
  bool treeFingerprintKnown;
  uint64_t treeFingerprintBefore;
  uint64_t treeFingerprintAfter;
  bool treeUnchanged;
  bool targetEnabledKnown;
  bool targetEnabled;
  bool targetFocusableKnown;
  bool targetFocusable;
  std::string targetEnabledHr;
  std::string targetFocusableHr;
  bool focusBeforeKnown;
  bool focusBefore;
  std::string focusBeforeHr;
  bool focusAfterKnown;
  bool focusAfter;
  std::string focusAfterHr;
  bool focusStateProviderRaised;
  bool clientResultObserved;

  ActionFacts()
      : registrationMarkerObserved(false),
        registrationMarkerContentPresent(false),
        hostActionsAfterRegistration(false),
        engineAnnouncementKnown(false),
        engineAnnouncementCode(0),
        nativeAnnouncementKnown(false),
        nativeAnnouncementCode(0),
        announcementReasonPresent(false),
        engineFocusKnown(false),
        engineFocusCode(0),
        nativeFocusKnown(false),
        nativeFocusCode(0),
        focusReasonPresent(false),
        announcementsQueuedDelta(0),
        focusRequestsQueuedDelta(0),
        actionRequestsQueuedDelta(0),
        treeRevisionKnown(false),
        treeRevisionBefore(0),
        treeRevisionAfter(0),
        liveNodeCountKnown(false),
        liveNodeCountBefore(0),
        liveNodeCountAfter(0),
        treeFingerprintKnown(false),
        treeFingerprintBefore(0),
        treeFingerprintAfter(0),
        treeUnchanged(false),
        targetEnabledKnown(false),
        targetEnabled(false),
        targetFocusableKnown(false),
        targetFocusable(false),
        focusBeforeKnown(false),
        focusBefore(false),
        focusAfterKnown(false),
        focusAfter(false),
        focusStateProviderRaised(false),
        clientResultObserved(false) {}
};

static std::string action_facts_json(const ActionFacts &facts) {
  std::ostringstream out;
  out << "{\"registrationMarkerObserved\":"
      << (facts.registrationMarkerObserved ? "true" : "false")
      << ",\"registrationMarkerContent\":"
      << (facts.registrationMarkerContentPresent
              ? json_quote(facts.registrationMarkerContent)
              : "null")
      << ",\"hostActionsAfterRegistration\":"
      << (facts.hostActionsAfterRegistration ? "true" : "false")
      << ",\"engineAnnouncementCode\":"
      << (facts.engineAnnouncementKnown
              ? std::to_string(facts.engineAnnouncementCode)
              : "null")
      << ",\"nativeAnnounceCode\":"
      << (facts.nativeAnnouncementKnown
              ? std::to_string(facts.nativeAnnouncementCode)
              : "null")
      << ",\"announcementReason\":"
      << (facts.announcementReasonPresent
              ? json_quote(facts.announcementReason)
              : "null")
      << ",\"engineFocusCode\":"
      << (facts.engineFocusKnown ? std::to_string(facts.engineFocusCode)
                                 : "null")
      << ",\"nativeFocusCode\":"
      << (facts.nativeFocusKnown ? std::to_string(facts.nativeFocusCode)
                                 : "null")
      << ",\"focusReason\":"
      << (facts.focusReasonPresent ? json_quote(facts.focusReason) : "null")
      << ",\"announcementsQueuedDelta\":" << facts.announcementsQueuedDelta
      << ",\"focusRequestsQueuedDelta\":" << facts.focusRequestsQueuedDelta
      << ",\"actionRequestsQueuedDelta\":" << facts.actionRequestsQueuedDelta
      << ",\"treeRevisionBefore\":"
      << (facts.treeRevisionKnown ? std::to_string(facts.treeRevisionBefore)
                                  : "null")
      << ",\"treeRevisionAfter\":"
      << (facts.treeRevisionKnown ? std::to_string(facts.treeRevisionAfter)
                                  : "null")
      << ",\"liveNodeCountBefore\":"
      << (facts.liveNodeCountKnown
              ? std::to_string(facts.liveNodeCountBefore)
              : "null")
      << ",\"liveNodeCountAfter\":"
      << (facts.liveNodeCountKnown
              ? std::to_string(facts.liveNodeCountAfter)
              : "null")
      << ",\"treeFingerprintBeforeHex\":"
      << (facts.treeFingerprintKnown
              ? json_quote(hex64(facts.treeFingerprintBefore))
              : "null")
      << ",\"treeFingerprintAfterHex\":"
      << (facts.treeFingerprintKnown
              ? json_quote(hex64(facts.treeFingerprintAfter))
              : "null")
      << ",\"treeUnchanged\":" << (facts.treeUnchanged ? "true" : "false")
      << ",\"targetNodeIdentity\":" << json_quote(kFocusTargetNodeIdentity)
      << ",\"targetEnabled\":"
      << (facts.targetEnabledKnown
              ? (facts.targetEnabled ? "true" : "false")
              : "null")
      << ",\"targetKeyboardFocusable\":"
      << (facts.targetFocusableKnown
              ? (facts.targetFocusable ? "true" : "false")
              : "null")
      << ",\"targetEnabledHr\":"
      << (facts.targetEnabledKnown ? json_quote(facts.targetEnabledHr)
                                   : "null")
      << ",\"targetKeyboardFocusableHr\":"
      << (facts.targetFocusableKnown ? json_quote(facts.targetFocusableHr)
                                     : "null")
      << ",\"hasKeyboardFocusBefore\":"
      << (facts.focusBeforeKnown
              ? (facts.focusBefore ? "true" : "false")
              : "null")
      << ",\"hasKeyboardFocusBeforeHr\":"
      << (facts.focusBeforeKnown ? json_quote(facts.focusBeforeHr) : "null")
      << ",\"hasKeyboardFocusAfter\":"
      << (facts.focusAfterKnown
              ? (facts.focusAfter ? "true" : "false")
              : "null")
      << ",\"hasKeyboardFocusAfterHr\":"
      << (facts.focusAfterKnown ? json_quote(facts.focusAfterHr) : "null")
      << ",\"focusStateProviderRaised\":"
      << (facts.focusStateProviderRaised ? "true" : "false")
      << ",\"clientResultObserved\":"
      << (facts.clientResultObserved ? "true" : "false") << "}";
  return out.str();
}

static bool parse_args(int argc, char **argv, HostOptions &options) {
  options.timeoutMs = 15000;
  for (int index = 1; index < argc; ++index) {
    std::string key = argv[index];
    if (key == "--run-id" && index + 1 < argc) {
      options.runId = argv[++index];
    } else if (key == "--ipc-dir" && index + 1 < argc) {
      options.ipcDir = argv[++index];
    } else if (key == "--host-ready" && index + 1 < argc) {
      options.hostReadyPath = argv[++index];
    } else if (key == "--client-registered" && index + 1 < argc) {
      options.registrationMarkerPath = argv[++index];
    } else if (key == "--actions-done" && index + 1 < argc) {
      options.actionMarkerPath = argv[++index];
    } else if (key == "--client-result" && index + 1 < argc) {
      options.clientResultPath = argv[++index];
    } else if (key == "--host-result" && index + 1 < argc) {
      options.hostResultPath = argv[++index];
    } else if (key == "--timeout-ms" && index + 1 < argc) {
      options.timeoutMs =
          static_cast<uint64_t>(std::strtoull(argv[++index], NULL, 10));
    } else {
      return false;
    }
  }
  return !options.runId.empty() && !options.ipcDir.empty() &&
         !options.hostReadyPath.empty() &&
         !options.registrationMarkerPath.empty() &&
         !options.actionMarkerPath.empty() &&
         !options.clientResultPath.empty() &&
         !options.hostResultPath.empty();
}

static std::string host_result_json(const HostOptions &options,
                                    const std::string &hostStatus,
                                    const std::string &stage,
                                    const std::string &reason,
                                    uint64_t hostHwndValue,
                                    bool windowCreated,
                                    bool windowVisible,
                                    HostWindowContext &context,
                                    std::string &providerBoundaryJson,
                                    std::string &actionsJson,
                                    CleanupFacts &cleanup) {
  std::ostringstream out;
  out << "{\n"
      << "  \"schemaVersion\": 1,\n"
      << "  \"kind\": \"moui-sun-accessibility-windows-uia-delivered-events-host\",\n"
      << "  \"runId\": " << json_quote(options.runId) << ",\n"
      << "  \"platform\": \"windows\",\n"
      << "  \"hostExecutableName\": " << json_quote(module_basename()) << ",\n"
      << "  \"hostProcessId\": " << static_cast<uint64_t>(GetCurrentProcessId()) << ",\n"
      << "  \"hostStatus\": " << json_quote(hostStatus) << ",\n"
      << "  \"stage\": " << json_string_or_null(!stage.empty(), stage) << ",\n"
      << "  \"reason\": " << json_quote(reason) << ",\n"
      << "  \"hostHwndHex\": "
      << json_string_or_null(hostHwndValue != 0, hex64(hostHwndValue)) << ",\n"
      << "  \"hostHwndDecimal\": "
      << json_string_or_null(hostHwndValue != 0, decimal64(hostHwndValue)) << ",\n"
      << "  \"windowCreated\": " << (windowCreated ? "true" : "false") << ",\n"
      << "  \"windowClassName\": " << json_quote(kWindowClassName) << ",\n"
      << "  \"windowShown\": false,\n"
      << "  \"windowVisible\": " << (windowVisible ? "true" : "false") << ",\n"
      << "  \"windowPresented\": false,\n"
      << "  \"wmGetObjectObserved\": "
      << (context.wmGetObjectObserved ? "true" : "false") << ",\n"
      << "  \"providerReturnResultHex\": "
      << json_quote(hex64(static_cast<uint64_t>(context.providerReturnResult)))
      << ",\n"
      << "  \"providerReturnResultDecimal\": "
      << json_quote(decimal64(static_cast<uint64_t>(context.providerReturnResult)))
      << ",\n"
      << "  \"providerBoundary\": " << providerBoundaryJson << ",\n"
      << "  \"actions\": " << actionsJson << ",\n"
      << "  \"cleanup\": {\n"
      << "    \"uiaDisconnectProviderCalled\": "
      << (cleanup.uiaDisconnectProviderCalled ? "true" : "false") << ",\n"
      << "    \"uiaDisconnectProviderBeforeDestroy\": "
      << (cleanup.uiaDisconnectProviderBeforeDestroy ? "true" : "false")
      << ",\n"
      << "    \"uiaDisconnectProviderHr\": "
      << json_string_or_null(cleanup.uiaDisconnectProviderCalled,
                             hresult_name(cleanup.uiaDisconnectProviderHr))
      << ",\n"
      << "    \"providerReleaseWaitTimedOut\": "
      << (cleanup.providerReleaseWaitTimedOut ? "true" : "false") << ",\n"
      << "    \"totalRefCountBeforeOwnerRelease\": "
      << cleanup.totalRefCountBeforeOwnerRelease << ",\n"
      << "    \"wmDestroyDetachObserved\": "
      << (cleanup.wmDestroyDetachObserved ? "true" : "false") << ",\n"
      << "    \"wmDestroyDetachResultHex\": "
      << json_quote(hex64(static_cast<uint64_t>(
          static_cast<int64_t>(cleanup.wmDestroyDetachResult))))
      << ",\n"
      << "    \"windowDestroyed\": "
      << (cleanup.windowDestroyed ? "true" : "false") << ",\n"
      << "    \"bridgeDisposed\": "
      << (cleanup.bridgeDisposed ? "true" : "false") << ",\n"
      << "    \"rootProviderOwnerReleaseRemaining\": "
      << cleanup.rootProviderOwnerReleaseRemaining << ",\n"
      << "    \"engineDisposed\": "
      << (cleanup.engineDisposed ? "true" : "false") << ",\n"
      << "    \"windowClassUnregistered\": "
      << (cleanup.windowClassUnregistered ? "true" : "false") << ",\n"
      << "    \"comUninitialized\": "
      << (cleanup.comUninitialized ? "true" : "false") << ",\n"
      << "    \"cleanupComplete\": "
      << (cleanup.cleanupComplete ? "true" : "false") << ",\n"
      << "    \"cleanupErrors\": [";
  for (size_t index = 0; index < cleanup.errors.size(); ++index) {
    if (index > 0) {
      out << ", ";
    }
    out << json_quote(cleanup.errors[index]);
  }
  out << "]\n  }\n}\n";
  return out.str();
}

int main(int argc, char **argv) {
  HostOptions options;
  if (!parse_args(argc, argv, options)) {
    std::fprintf(stderr,
                 "usage: windows-uia-delivered-events-host.exe --run-id <id> "
                 "--ipc-dir <dir> --host-ready <path> --client-registered <path> "
                 "--actions-done <path> --client-result <path> "
                 "--host-result <path> [--timeout-ms <ms>]\n");
    return 2;
  }

  HRESULT comHr = CoInitializeEx(NULL, COINIT_APARTMENTTHREADED);
  MouiA11yEngine *engine = NULL;
  uint64_t bridge = 0;
  uint64_t rootProviderHandle = 0;
  IRawElementProviderSimple *rootProvider = NULL;
  HWND hwnd = NULL;
  HINSTANCE instance = GetModuleHandleW(NULL);
  ATOM windowClass = 0;
  HostWindowContext context = {};

  bool hostReady = false;
  bool hostOk = true;
  std::string hostStatus = "completed";
  std::string stage;
  std::string reason;
  bool windowCreated = false;
  bool windowVisible = false;
  uint64_t hostHwndValue = 0;

  std::ostringstream providerBoundary;
  providerBoundary << "{\"attachCalled\":false,\"publishCode\":null,"
                   << "\"rootHostRawBeforeAttachHr\":null,"
                   << "\"rootHostRawBeforeAttachNull\":false,"
                   << "\"rootHostRawAfterAttachHr\":null,"
                   << "\"rootHostRawAfterAttachNonNull\":false,"
                   << "\"childHostRawElementProviderHr\":null,"
                   << "\"childHostRawElementProviderNull\":false,"
                   << "\"attachHwndCode\":null,\"attachHwndReason\":null}";
  ActionFacts actionFacts;

  auto fail_host = [&](const std::string &failedStage,
                       const std::string &failedReason) {
    hostOk = false;
    hostStatus = "failed";
    stage = failedStage;
    reason = failedReason;
  };

  if (FAILED(comHr)) {
    fail_host("host-com",
              "FAIL: CoInitializeEx(COINIT_APARTMENTTHREADED) returned " +
                  hresult_name(static_cast<int32_t>(comHr)));
  }

  if (hostOk) {
    engine = moui_a11y_core_create(MOUI_A11Y_PLATFORM_WINDOWS);
    if (engine == NULL) {
      fail_host("host-engine",
                "FAIL: shared Windows host engine allocation failed");
    }
  }

  int32_t publishCode = MOUI_A11Y_HOST_REJECTED;
  if (hostOk) {
    int32_t begin = moui_a11y_core_publish_begin(engine, 1, 3);
    int32_t addRoot = begin == MOUI_A11Y_OK
                          ? moui_a11y_core_publish_add_node(
                                engine,
                                reinterpret_cast<const uint8_t *>(kRootNodeIdentity),
                                static_cast<int32_t>(strlen(kRootNodeIdentity)),
                                MOUI_A11Y_ROLE_GROUP,
                                reinterpret_cast<const uint8_t *>(kRootNodeLabel),
                                static_cast<int32_t>(strlen(kRootNodeLabel)),
                                reinterpret_cast<const uint8_t *>(""), 0,
                                reinterpret_cast<const uint8_t *>(""), 0,
                                0.0, 0.0, 360.0, 140.0,
                                MOUI_A11Y_STATE_ENABLED | MOUI_A11Y_STATE_VISIBLE,
                                MOUI_A11Y_TRISTATE_NONE,
                                MOUI_A11Y_TRISTATE_NONE,
                                MOUI_A11Y_LIVE_OFF, 0, -1)
                          : begin;
    int32_t addStatus = addRoot == MOUI_A11Y_OK
                            ? moui_a11y_core_publish_add_node(
                                  engine,
                                  reinterpret_cast<const uint8_t *>(kStatusNodeIdentity),
                                  static_cast<int32_t>(strlen(kStatusNodeIdentity)),
                                  MOUI_A11Y_ROLE_STATIC_TEXT,
                                  reinterpret_cast<const uint8_t *>(kStatusNodeLabel),
                                  static_cast<int32_t>(strlen(kStatusNodeLabel)),
                                  reinterpret_cast<const uint8_t *>(""), 0,
                                  reinterpret_cast<const uint8_t *>(""), 0,
                                  10.0, 36.0, 220.0, 24.0,
                                  MOUI_A11Y_STATE_ENABLED | MOUI_A11Y_STATE_VISIBLE,
                                  MOUI_A11Y_TRISTATE_NONE,
                                  MOUI_A11Y_TRISTATE_NONE,
                                  MOUI_A11Y_LIVE_POLITE,
                                  (1 << MOUI_A11Y_ACTION_FOCUS), 0)
                            : addRoot;
    int32_t addTarget = addStatus == MOUI_A11Y_OK
                            ? moui_a11y_core_publish_add_node(
                                  engine,
                                  reinterpret_cast<const uint8_t *>(kFocusTargetNodeIdentity),
                                  static_cast<int32_t>(strlen(kFocusTargetNodeIdentity)),
                                  MOUI_A11Y_ROLE_BUTTON,
                                  reinterpret_cast<const uint8_t *>(kFocusTargetNodeLabel),
                                  static_cast<int32_t>(strlen(kFocusTargetNodeLabel)),
                                  reinterpret_cast<const uint8_t *>(""), 0,
                                  reinterpret_cast<const uint8_t *>(""), 0,
                                  10.0, 72.0, 140.0, 30.0,
                                  MOUI_A11Y_STATE_ENABLED | MOUI_A11Y_STATE_VISIBLE,
                                  MOUI_A11Y_TRISTATE_NONE,
                                  MOUI_A11Y_TRISTATE_NONE,
                                  MOUI_A11Y_LIVE_OFF,
                                  (1 << MOUI_A11Y_ACTION_FOCUS), 0)
                            : addStatus;
    int32_t commit = addTarget == MOUI_A11Y_OK
                         ? moui_a11y_core_publish_commit(engine)
                         : addTarget;
    if (commit != MOUI_A11Y_OK) {
      fail_host("host-engine-publish",
                "FAIL: bounded Windows accessibility tree publish failed: " +
                    std::string(moui_a11y_core_reason(engine)));
    } else {
      bridge = moui_windows_a11y_native_create(
          static_cast<uint64_t>(reinterpret_cast<uintptr_t>(engine)));
      if (bridge == 0) {
        fail_host("host-bridge",
                  "FAIL: moui_windows_a11y_native_create returned zero");
      } else {
        publishCode = moui_windows_a11y_native_publish(bridge);
        rootProviderHandle = moui_windows_a11y_native_root_provider(bridge);
        rootProvider = reinterpret_cast<IRawElementProviderSimple *>(
            static_cast<uintptr_t>(rootProviderHandle));
        if (publishCode != MOUI_A11Y_OK || rootProvider == NULL) {
          fail_host("host-bridge-publish",
                    "FAIL: bounded UIA provider snapshot publish returned code " +
                        std::to_string(publishCode) +
                        " with root provider handle zero=" +
                        (rootProviderHandle == 0 ? "true" : "false"));
        }
      }
    }
  }

  if (hostOk) {
    int32_t rootBeforeHr = 0;
    IRawElementProviderSimple *hostProviderBefore = NULL;
    HRESULT rootBefore = rootProvider->get_HostRawElementProvider(
        &hostProviderBefore);
    rootBeforeHr = static_cast<int32_t>(rootBefore);
    bool rootBeforeNull = hostProviderBefore == NULL;
    if (hostProviderBefore != NULL) {
      hostProviderBefore->Release();
    }

    WNDCLASSEXW windowClassInfo = {};
    windowClassInfo.cbSize = sizeof(windowClassInfo);
    windowClassInfo.lpfnWndProc = host_window_proc;
    windowClassInfo.hInstance = instance;
    windowClassInfo.lpszClassName = utf8_to_wide(kWindowClassName).c_str();
    windowClass = RegisterClassExW(&windowClassInfo);
    if (windowClass == 0) {
      fail_host("host-window-class",
                "FAIL: RegisterClassExW failed (Win32 error " +
                    std::to_string(GetLastError()) + ")");
    } else {
      std::wstring title = utf8_to_wide(kWindowTitle);
      hwnd = CreateWindowExW(0, reinterpret_cast<LPCWSTR>(
                                   static_cast<uintptr_t>(windowClass)),
                             title.c_str(), WS_POPUP, 0, 0, 360, 140, NULL,
                             NULL, instance, &context);
      if (hwnd == NULL) {
        fail_host("host-window-create",
                  "FAIL: CreateWindowExW failed (Win32 error " +
                      std::to_string(GetLastError()) + ")");
      } else {
        windowCreated = true;
        windowVisible = IsWindowVisible(hwnd) != FALSE;
        hostHwndValue = static_cast<uint64_t>(
            reinterpret_cast<uintptr_t>(hwnd));
        context.rootProvider = rootProvider;
        context.hwnd = hwnd;

        int32_t attachCode = moui_windows_a11y_native_attach_hwnd(
            bridge, hostHwndValue);
        std::string attachReason = adapter_reason(bridge);
        IRawElementProviderSimple *hostProviderAfter = NULL;
        HRESULT rootAfter = rootProvider->get_HostRawElementProvider(
            &hostProviderAfter);
        bool rootAfterNonNull = hostProviderAfter != NULL;
        if (hostProviderAfter != NULL) {
          hostProviderAfter->Release();
        }

        uint64_t childProviderHandle =
            moui_windows_a11y_native_provider_for_node(
                bridge,
                reinterpret_cast<const uint8_t *>(kFocusTargetNodeIdentity),
                static_cast<int32_t>(strlen(kFocusTargetNodeIdentity)));
        IRawElementProviderSimple *childProvider =
            reinterpret_cast<IRawElementProviderSimple *>(
                static_cast<uintptr_t>(childProviderHandle));
        IRawElementProviderSimple *childHostProvider = NULL;
        HRESULT childBefore =
            childProvider == NULL
                ? E_POINTER
                : childProvider->get_HostRawElementProvider(&childHostProvider);
        bool childNull = childHostProvider == NULL;
        if (childHostProvider != NULL) {
          childHostProvider->Release();
        }
        if (childProvider != NULL) {
          childProvider->Release();
        }

        providerBoundary.str("");
        providerBoundary
            << "{\"attachCalled\":true,"
            << "\"publishCode\":" << publishCode << ","
            << "\"rootHostRawBeforeAttachHr\":"
            << json_quote(hresult_name(rootBeforeHr)) << ","
            << "\"rootHostRawBeforeAttachNull\":"
            << (rootBeforeNull ? "true" : "false") << ","
            << "\"rootHostRawAfterAttachHr\":"
            << json_quote(hresult_name(static_cast<int32_t>(rootAfter))) << ","
            << "\"rootHostRawAfterAttachNonNull\":"
            << (rootAfterNonNull ? "true" : "false") << ","
            << "\"childHostRawElementProviderHr\":"
            << json_quote(hresult_name(static_cast<int32_t>(childBefore))) << ","
            << "\"childHostRawElementProviderNull\":"
            << (childNull ? "true" : "false") << ","
            << "\"attachHwndCode\":" << attachCode << ","
            << "\"attachHwndReason\":" << json_quote(attachReason) << "}";

        if (FAILED(rootBefore) || !rootBeforeNull) {
          fail_host("host-provider-boundary",
                    "FAIL: root get_HostRawElementProvider must return S_OK "
                    "with a null host provider before HWND attachment");
        } else if (attachCode != MOUI_A11Y_OK) {
          fail_host("host-hwnd-attach",
                    "FAIL: moui_windows_a11y_native_attach_hwnd returned code " +
                        std::to_string(attachCode));
        } else if (FAILED(rootAfter) || !rootAfterNonNull) {
          fail_host("host-provider-boundary",
                    "FAIL: root get_HostRawElementProvider did not return a "
                    "host provider after HWND attachment");
        } else if (childProvider == NULL) {
          fail_host("host-provider-boundary",
                    "FAIL: focus target provider lookup returned a null "
                    "provider for the child host-provider boundary check");
        } else if (FAILED(childBefore) || !childNull) {
          fail_host("host-provider-boundary",
                    "FAIL: child provider get_HostRawElementProvider did not "
                    "remain S_OK null with attached host HWND");
        }
      }
    }
  }

  if (hostOk) {
    std::ostringstream ready;
    ready << "{\n"
          << "  \"schemaVersion\": 1,\n"
          << "  \"kind\": \"moui-sun-accessibility-windows-uia-delivered-events-host-ready\",\n"
          << "  \"runId\": " << json_quote(options.runId) << ",\n"
          << "  \"hostProcessId\": "
          << static_cast<uint64_t>(GetCurrentProcessId()) << ",\n"
          << "  \"hostExecutableName\": " << json_quote(module_basename()) << ",\n"
          << "  \"hostHwndHex\": " << json_quote(hex64(hostHwndValue)) << ",\n"
          << "  \"hostHwndDecimal\": " << json_quote(decimal64(hostHwndValue)) << ",\n"
          << "  \"windowShown\": false,\n"
          << "  \"windowVisible\": "
          << (windowVisible ? "true" : "false") << ",\n"
          << "  \"bridgeAttached\": true,\n"
          << "  \"hostReady\": true\n"
          << "}\n";
    hostReady = write_text_file(options.hostReadyPath, ready.str());
    if (!hostReady) {
      fail_host("host-ready",
                "FAIL: could not write host-ready IPC file");
    }
  }

  bool actionsRan = false;
  bool clientResultObserved = false;
  if (hostOk) {
    bool markerSeen = pump_until_path_exists(options.registrationMarkerPath,
                                             options.timeoutMs);
    std::string markerContent;
    if (!markerSeen) {
      fail_host("host-registration-wait",
                "FAIL: timed out waiting for client handler registration "
                "confirmation before host actions");
      write_text_file(options.actionMarkerPath,
                      "ACTIONS_FAILED: FAIL: timed out waiting for client "
                      "handler registration\n");
    } else {
      read_text_file(options.registrationMarkerPath, markerContent);
      actionFacts.registrationMarkerObserved = true;
      actionFacts.registrationMarkerContentPresent = true;
      actionFacts.registrationMarkerContent = markerContent;
      if (markerContent == kRegistrationMarkerText ||
          markerContent == "REGISTERED_PARTIAL") {
        bool providerKeyOkay = context.wmGetObjectObserved &&
                               context.providerReturnObserved &&
                               context.providerReturnResult != 0;
        if (!providerKeyOkay) {
          fail_host("host-provider-attachment",
                    "FAIL: WM_GETOBJECT(UiaRootObjectId) did not return a "
                    "nonzero UiaReturnRawElementProvider connection key");
          write_text_file(options.actionMarkerPath,
                          "ACTIONS_FAILED: FAIL: WM_GETOBJECT did not attach "
                          "the provider root\n");
        } else {
          actionsRan = true;
          actionFacts.hostActionsAfterRegistration = true;
          int32_t announcementsBefore =
              moui_a11y_core_announcement_count(engine);
          int32_t focusBefore = moui_a11y_core_focus_request_count(engine);
          int32_t actionsBefore = moui_a11y_core_action_request_count(engine);
          int32_t revisionBefore = moui_a11y_core_live_revision(engine);
          int32_t countBefore = moui_a11y_core_live_node_count(engine);
          uint64_t fingerprintBefore = tree_fingerprint(engine);

          int32_t engineAnnounce =
              moui_a11y_core_announce(
                  engine,
                  reinterpret_cast<const uint8_t *>(kStatusNodeIdentity),
                  static_cast<int32_t>(strlen(kStatusNodeIdentity)), 1,
                  reinterpret_cast<const uint8_t *>(
                      kAnnouncementDisplayString),
                  static_cast<int32_t>(
                      strlen(kAnnouncementDisplayString)),
                  MOUI_A11Y_PRIORITY_POLITE);
          int32_t nativeAnnounce = MOUI_A11Y_HOST_REJECTED;
          std::string announcementReason;
          if (engineAnnounce == MOUI_A11Y_OK) {
            nativeAnnounce = moui_windows_a11y_native_announce(
                bridge,
                reinterpret_cast<const uint8_t *>(kStatusNodeIdentity),
                static_cast<int32_t>(strlen(kStatusNodeIdentity)), 1,
                reinterpret_cast<const uint8_t *>(
                    kAnnouncementDisplayString),
                static_cast<int32_t>(
                    strlen(kAnnouncementDisplayString)),
                MOUI_A11Y_PRIORITY_POLITE);
            announcementReason = adapter_reason(bridge);
            if (nativeAnnounce != MOUI_A11Y_OK) {
              moui_a11y_core_discard_last_announcement(engine);
            }
          } else {
            announcementReason = moui_a11y_core_reason(engine);
          }

          int32_t nativeFocus = MOUI_A11Y_HOST_REJECTED;
          int32_t engineFocus = MOUI_A11Y_HOST_REJECTED;
          std::string focusReason;
          uint64_t targetProviderHandle =
              moui_windows_a11y_native_provider_for_node(
                  bridge,
                  reinterpret_cast<const uint8_t *>(
                      kFocusTargetNodeIdentity),
                  static_cast<int32_t>(
                      strlen(kFocusTargetNodeIdentity)));
          IRawElementProviderSimple *targetProvider =
              reinterpret_cast<IRawElementProviderSimple *>(
                  static_cast<uintptr_t>(targetProviderHandle));
          bool targetEnabled = false;
          bool targetEnabledBoolean = false;
          bool targetFocusable = false;
          bool targetFocusableBoolean = false;
          bool focusBeforeValue = false;
          bool focusBeforeBoolean = false;
          bool focusAfterValue = false;
          bool focusAfterBoolean = false;
          int32_t targetEnabledHr = 0;
          int32_t targetFocusableHr = 0;
          int32_t focusBeforeHr = 0;
          int32_t focusAfterHr = 0;
          if (targetProvider != NULL) {
            targetEnabledHr = query_bool_property(
                targetProvider, 30010, targetEnabled, targetEnabledBoolean);
            targetFocusableHr = query_bool_property(
                targetProvider, 30009, targetFocusable,
                targetFocusableBoolean);
            focusBeforeHr = query_bool_property(
                targetProvider, kHasKeyboardFocusPropertyId, focusBeforeValue,
                focusBeforeBoolean);
          }

          engineFocus = moui_a11y_core_focus(
              engine, revisionBefore,
              reinterpret_cast<const uint8_t *>(kFocusTargetNodeIdentity),
              static_cast<int32_t>(strlen(kFocusTargetNodeIdentity)));
          if (engineFocus == MOUI_A11Y_OK) {
            nativeFocus = moui_windows_a11y_native_focus(
                bridge, revisionBefore,
                reinterpret_cast<const uint8_t *>(kFocusTargetNodeIdentity),
                static_cast<int32_t>(strlen(kFocusTargetNodeIdentity)));
            focusReason = adapter_reason(bridge);
            if (nativeFocus != MOUI_A11Y_OK) {
              moui_a11y_core_discard_last_focus_request(engine);
            }
          } else {
            focusReason = moui_a11y_core_reason(engine);
          }

          if (targetProvider != NULL) {
            focusAfterHr = query_bool_property(
                targetProvider, kHasKeyboardFocusPropertyId, focusAfterValue,
                focusAfterBoolean);
            targetProvider->Release();
          }

          int32_t announcementsAfter =
              moui_a11y_core_announcement_count(engine);
          int32_t focusAfter = moui_a11y_core_focus_request_count(engine);
          int32_t actionsAfter = moui_a11y_core_action_request_count(engine);
          int32_t revisionAfter = moui_a11y_core_live_revision(engine);
          int32_t countAfter = moui_a11y_core_live_node_count(engine);
          uint64_t fingerprintAfter = tree_fingerprint(engine);
          bool treeUnchanged =
              revisionBefore == revisionAfter && countBefore == countAfter &&
              fingerprintBefore == fingerprintAfter;

          actionFacts.engineAnnouncementKnown = true;
          actionFacts.engineAnnouncementCode = engineAnnounce;
          actionFacts.nativeAnnouncementKnown = true;
          actionFacts.nativeAnnouncementCode = nativeAnnounce;
          actionFacts.announcementReasonPresent = true;
          actionFacts.announcementReason = announcementReason;
          actionFacts.engineFocusKnown = true;
          actionFacts.engineFocusCode = engineFocus;
          actionFacts.nativeFocusKnown = true;
          actionFacts.nativeFocusCode = nativeFocus;
          actionFacts.focusReasonPresent = true;
          actionFacts.focusReason = focusReason;
          actionFacts.announcementsQueuedDelta =
              announcementsAfter - announcementsBefore;
          actionFacts.focusRequestsQueuedDelta = focusAfter - focusBefore;
          actionFacts.actionRequestsQueuedDelta = actionsAfter - actionsBefore;
          actionFacts.treeRevisionKnown = true;
          actionFacts.treeRevisionBefore = revisionBefore;
          actionFacts.treeRevisionAfter = revisionAfter;
          actionFacts.liveNodeCountKnown = true;
          actionFacts.liveNodeCountBefore = countBefore;
          actionFacts.liveNodeCountAfter = countAfter;
          actionFacts.treeFingerprintKnown = true;
          actionFacts.treeFingerprintBefore = fingerprintBefore;
          actionFacts.treeFingerprintAfter = fingerprintAfter;
          actionFacts.treeUnchanged = treeUnchanged;
          actionFacts.targetEnabledKnown = targetEnabledBoolean;
          actionFacts.targetEnabled = targetEnabled;
          actionFacts.targetFocusableKnown = targetFocusableBoolean;
          actionFacts.targetFocusable = targetFocusable;
          actionFacts.targetEnabledHr = hresult_name(targetEnabledHr);
          actionFacts.targetFocusableHr =
              hresult_name(targetFocusableHr);
          actionFacts.focusBeforeKnown = focusBeforeBoolean;
          actionFacts.focusBefore = focusBeforeValue;
          actionFacts.focusBeforeHr = hresult_name(focusBeforeHr);
          actionFacts.focusAfterKnown = focusAfterBoolean;
          actionFacts.focusAfter = focusAfterValue;
          actionFacts.focusAfterHr = hresult_name(focusAfterHr);
          actionFacts.focusStateProviderRaised =
              focusBeforeBoolean && focusAfterBoolean &&
              !focusBeforeValue && focusAfterValue;
          bool actionSuccess =
              engineAnnounce == MOUI_A11Y_OK && nativeAnnounce == MOUI_A11Y_OK &&
              engineFocus == MOUI_A11Y_OK && nativeFocus == MOUI_A11Y_OK &&
              treeUnchanged && targetEnabledBoolean && targetFocusableBoolean &&
              targetEnabled && targetFocusable && focusBeforeBoolean &&
              focusAfterBoolean && !focusBeforeValue && focusAfterValue &&
              targetProvider != NULL;
          if (!actionSuccess) {
            fail_host("host-actions",
                      "FAIL: bounded notification/focus host actions did not "
                      "produce a clean provider transition");
            write_text_file(options.actionMarkerPath,
                            "ACTIONS_FAILED: FAIL: host actions did not "
                            "produce a clean provider transition\n");
          } else {
            write_text_file(options.actionMarkerPath,
                            std::string(kActionMarkerDoneText) + "\n");
          }
        }
      } else if (markerContent.rfind("NOT_REGISTERED:", 0) == 0) {
        std::string detail = markerContent.substr(15);
        while (!detail.empty() && detail.front() == ' ') {
          detail.erase(detail.begin());
        }
        bool skip = detail.rfind("SKIP:", 0) == 0;
        if (skip) {
          hostStatus = "skipped";
          hostOk = false;
          stage = "host-registration";
          reason = detail;
          bool resultSeen =
              pump_until_path_exists(options.clientResultPath, options.timeoutMs);
          actionFacts.clientResultObserved = resultSeen;
        } else {
          fail_host("host-registration",
                    detail.empty()
                        ? "FAIL: client did not confirm handler registration"
                        : detail);
        }
        write_text_file(options.actionMarkerPath,
                        "ACTIONS_FAILED: " + hostStatus + ": " + reason +
                            "\n");
      } else {
        fail_host("host-registration",
                  "FAIL: client registration marker did not confirm handler "
                  "registration before host actions");
        write_text_file(options.actionMarkerPath,
                        "ACTIONS_FAILED: FAIL: client registration marker "
                        "content was not REGISTERED or REGISTERED_PARTIAL\n");
      }
    }
  }

  if (hostOk && actionsRan) {
    bool resultSeen = pump_until_path_exists(options.clientResultPath,
                                             options.timeoutMs);
    clientResultObserved = resultSeen;
    actionFacts.clientResultObserved = resultSeen;
    if (!resultSeen) {
      fail_host("host-client-result-wait",
                "FAIL: timed out waiting for the separate client result after "
                "host actions");
    }
  }

  CleanupFacts cleanup = cleanup_host(
      context, hwnd, rootProvider, bridge, engine, instance, windowClass);
  if (cleanup.errors.size() > 0) {
    if (hostStatus == "skipped") {
      hostOk = false;
      hostStatus = "failed";
      stage = "host-cleanup";
      reason = "FAIL: host cleanup incomplete after runtime SKIP: " +
               cleanup.errors[0];
    } else if (hostOk) {
      fail_host("host-cleanup",
                "FAIL: host cleanup incomplete: " +
                    cleanup.errors[0]);
    }
  }

  // Close the actions JSON object with the final client-result observation.
  actionFacts.clientResultObserved = clientResultObserved ||
                                     actionFacts.clientResultObserved;
  if (hostStatus == "completed" && reason.empty()) {
    reason =
        "host attached the bounded provider root to the hidden HWND, waited "
        "for separate-client handler registration, raised Sun adapter "
        "notification and provider automation focus/focus-state events, and "
        "observed clean provider cleanup; OS keyboard focus is not observed";
  }
  std::string actionsJson = action_facts_json(actionFacts);
  std::string providerBoundaryJson = providerBoundary.str();
  std::string resultJson = host_result_json(
      options, hostStatus, stage, reason, hostHwndValue, windowCreated,
      windowVisible, context, providerBoundaryJson, actionsJson, cleanup);
  bool resultWritten = write_text_file(options.hostResultPath, resultJson);
  if (!resultWritten) {
    std::fprintf(stderr, "failed to write host result file\n");
  }

  if (hostStatus == "failed" && !hostReady) {
    write_text_file(options.actionMarkerPath,
                    "ACTIONS_FAILED: FAIL: host did not become ready\n");
  }
  if (hostStatus == "skipped") {
    return 0;
  }
  return hostOk && resultWritten ? 0 : 1;
}
