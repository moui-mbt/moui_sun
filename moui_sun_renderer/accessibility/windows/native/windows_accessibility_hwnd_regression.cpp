#include <windows.h>
#include <objbase.h>
#include <oleauto.h>
#include <UIAutomation.h>
#include <UIAutomationCoreApi.h>

#include "../../host_engine/native/accessibility_engine.h"
#include "windows-uia-delivered-events-exports.h"

#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>

static bool expect(bool condition, const char *message) {
  if (!condition) {
    std::fprintf(stderr, "FAIL: %s\n", message);
  }
  return condition;
}

static std::string adapter_reason(uint64_t bridge) {
  char buffer[512] = {};
  moui_windows_a11y_native_reason(
      bridge, reinterpret_cast<uint8_t *>(buffer),
      static_cast<int32_t>(sizeof(buffer) - 1));
  buffer[sizeof(buffer) - 1] = 0;
  return std::string(buffer);
}

static IRawElementProviderSimple *regression_root_provider = NULL;

static LRESULT CALLBACK regression_window_proc(HWND hwnd, UINT message,
                                                WPARAM wParam, LPARAM lParam) {
  if (message == WM_GETOBJECT && lParam == UiaRootObjectId &&
      regression_root_provider != NULL) {
    return UiaReturnRawElementProvider(hwnd, wParam, lParam,
                                       regression_root_provider);
  }
  return DefWindowProcW(hwnd, message, wParam, lParam);
}

static bool publish_tree(MouiA11yEngine *engine) {
  const char *rootId = "root";
  const char *rootLabel = "MoUI Sun bounded UIA event host";
  const char *statusId = "status";
  const char *statusLabel = "Status";
  const char *targetId = "focus-target";
  const char *targetLabel = "Focus target";
  if (moui_a11y_core_publish_begin(engine, 1, 3) != MOUI_A11Y_OK) {
    return false;
  }
  if (moui_a11y_core_publish_add_node(
          engine, reinterpret_cast<const uint8_t *>(rootId),
          static_cast<int32_t>(std::strlen(rootId)), MOUI_A11Y_ROLE_GROUP,
          reinterpret_cast<const uint8_t *>(rootLabel),
          static_cast<int32_t>(std::strlen(rootLabel)),
          reinterpret_cast<const uint8_t *>(""), 0,
          reinterpret_cast<const uint8_t *>(""), 0,
          0.0, 0.0, 360.0, 140.0,
          MOUI_A11Y_STATE_ENABLED | MOUI_A11Y_STATE_VISIBLE,
          MOUI_A11Y_TRISTATE_NONE, MOUI_A11Y_TRISTATE_NONE, MOUI_A11Y_LIVE_OFF,
          0, -1) != MOUI_A11Y_OK) {
    return false;
  }
  if (moui_a11y_core_publish_add_node(
          engine, reinterpret_cast<const uint8_t *>(statusId),
          static_cast<int32_t>(std::strlen(statusId)),
          MOUI_A11Y_ROLE_STATIC_TEXT,
          reinterpret_cast<const uint8_t *>(statusLabel),
          static_cast<int32_t>(std::strlen(statusLabel)),
          reinterpret_cast<const uint8_t *>(""), 0,
          reinterpret_cast<const uint8_t *>(""), 0,
          10.0, 36.0, 220.0, 24.0,
          MOUI_A11Y_STATE_ENABLED | MOUI_A11Y_STATE_VISIBLE,
          MOUI_A11Y_TRISTATE_NONE, MOUI_A11Y_TRISTATE_NONE, MOUI_A11Y_LIVE_POLITE,
          (1 << MOUI_A11Y_ACTION_FOCUS), 0) != MOUI_A11Y_OK) {
    return false;
  }
  if (moui_a11y_core_publish_add_node(
          engine, reinterpret_cast<const uint8_t *>(targetId),
          static_cast<int32_t>(std::strlen(targetId)), MOUI_A11Y_ROLE_BUTTON,
          reinterpret_cast<const uint8_t *>(targetLabel),
          static_cast<int32_t>(std::strlen(targetLabel)),
          reinterpret_cast<const uint8_t *>(""), 0,
          reinterpret_cast<const uint8_t *>(""), 0,
          10.0, 72.0, 140.0, 30.0,
          MOUI_A11Y_STATE_ENABLED | MOUI_A11Y_STATE_VISIBLE,
          MOUI_A11Y_TRISTATE_NONE, MOUI_A11Y_TRISTATE_NONE, MOUI_A11Y_LIVE_OFF,
          (1 << MOUI_A11Y_ACTION_FOCUS), 0) != MOUI_A11Y_OK) {
    return false;
  }
  return moui_a11y_core_publish_commit(engine) == MOUI_A11Y_OK;
}

static bool focus_property(IRawElementProviderSimple *provider,
                           bool *valuePresent, bool *value) {
  VARIANT property;
  VariantInit(&property);
  HRESULT hr = provider->GetPropertyValue(30008, &property);
  bool ok = SUCCEEDED(hr) && property.vt == VT_BOOL;
  *valuePresent = ok;
  *value = ok ? property.boolVal != VARIANT_FALSE : false;
  VariantClear(&property);
  return ok;
}

int main() {
  bool ok = true;
  HRESULT comHr = CoInitializeEx(NULL, COINIT_APARTMENTTHREADED);
  bool comInitialized = SUCCEEDED(comHr);
  ok &= expect(comInitialized, "CoInitializeEx(COINIT_APARTMENTTHREADED) failed");

  HINSTANCE instance = GetModuleHandleW(NULL);
  const wchar_t *windowClass = L"MoUI.Sun.UiaEventsHostRegression";
  WNDCLASSEXW windowClassInfo = {};
  windowClassInfo.cbSize = sizeof(windowClassInfo);
  windowClassInfo.lpfnWndProc = regression_window_proc;
  windowClassInfo.hInstance = instance;
  windowClassInfo.lpszClassName = windowClass;
  ATOM atom = RegisterClassExW(&windowClassInfo);
  ok &= expect(atom != 0, "RegisterClassExW failed");
  HWND hwnd = NULL;
  if (atom != 0) {
    hwnd = CreateWindowExW(0, windowClass, L"MoUI UIA event regression",
                           WS_POPUP, 0, 0, 360, 140, NULL, NULL, instance, NULL);
    ok &= expect(hwnd != NULL, "CreateWindowExW failed");
  }
  if (hwnd != NULL) {
    ok &= expect(IsWindowVisible(hwnd) == FALSE,
                 "regression host HWND must be hidden and not shown");
  }

  MouiA11yEngine *engine = comInitialized
                               ? moui_a11y_core_create(MOUI_A11Y_PLATFORM_WINDOWS)
                               : NULL;
  ok &= expect(engine != NULL, "shared Windows host engine allocation failed");
  uint64_t bridge = 0;
  IRawElementProviderSimple *rootProvider = NULL;
  IRawElementProviderSimple *targetProvider = NULL;
  if (engine != NULL) {
    ok &= expect(publish_tree(engine), "bounded accessibility tree publish failed");
    bridge = moui_windows_a11y_native_create(
        static_cast<uint64_t>(reinterpret_cast<uintptr_t>(engine)));
    ok &= expect(bridge != 0, "native UIA bridge create returned zero");
  }
  if (bridge != 0) {
    ok &= expect(moui_windows_a11y_native_publish(bridge) == MOUI_A11Y_OK,
                 "native UIA provider snapshot publish returned a non-OK code");
    uint64_t rootHandle = moui_windows_a11y_native_root_provider(bridge);
    rootProvider = reinterpret_cast<IRawElementProviderSimple *>(
        static_cast<uintptr_t>(rootHandle));
    ok &= expect(rootProvider != NULL, "root provider lookup returned null");
    ok &= expect(moui_windows_a11y_native_root_ref_count(bridge) > 0,
                 "root provider ref count must be positive after publication");
  }

  if (rootProvider != NULL) {
    IRawElementProviderSimple *hostBefore = NULL;
    HRESULT hrBefore = rootProvider->get_HostRawElementProvider(&hostBefore);
    ok &= expect(SUCCEEDED(hrBefore) && hostBefore == NULL,
                 "root host provider must be null before HWND attachment");
    if (hostBefore != NULL) {
      hostBefore->Release();
    }
  }

  const char *targetId = "focus-target";
  if (bridge != 0) {
    uint64_t targetHandle = moui_windows_a11y_native_provider_for_node(
        bridge, reinterpret_cast<const uint8_t *>(targetId),
        static_cast<int32_t>(std::strlen(targetId)));
    targetProvider = reinterpret_cast<IRawElementProviderSimple *>(
        static_cast<uintptr_t>(targetHandle));
    ok &= expect(targetProvider != NULL, "focus target provider lookup returned null");
  }

  bool beforePresent = false;
  bool beforeValue = true;
  if (targetProvider != NULL) {
    ok &= expect(focus_property(targetProvider, &beforePresent, &beforeValue) &&
                     beforeValue == false,
                 "HasKeyboardFocus must be false before provider focus action");
  }
  if (bridge != 0 && engine != NULL) {
    int32_t queueCode = moui_a11y_core_focus(
        engine, 1, reinterpret_cast<const uint8_t *>(targetId),
        static_cast<int32_t>(std::strlen(targetId)));
    ok &= expect(queueCode == MOUI_A11Y_OK,
                 "host engine did not enqueue the bounded focus request");
    int32_t rejected = moui_windows_a11y_native_focus(
        bridge, 1, reinterpret_cast<const uint8_t *>(targetId),
        static_cast<int32_t>(std::strlen(targetId)));
    ok &= expect(rejected == MOUI_A11Y_HOST_REJECTED,
                 "focus without an attached HWND must remain rejected");
    ok &= expect(adapter_reason(bridge) ==
                     "focus request was validated, but this bounded UIA "
                     "provider has no attached host HWND and does not fabricate "
                     "OS keyboard focus",
                 "no-HWND focus rejection reason must remain intact");
    ok &= expect(moui_a11y_core_discard_last_focus_request(engine) == MOUI_A11Y_OK,
                 "failed no-HWND focus request could not be discarded");
  }
  if (bridge != 0) {
    int32_t invalidAttach = moui_windows_a11y_native_attach_hwnd(bridge, 0);
    ok &= expect(invalidAttach == MOUI_A11Y_HOST_REJECTED,
                 "attach_hwnd must reject a null window handle");
    ok &= expect(adapter_reason(bridge).find("window handle is invalid") !=
                     std::string::npos,
                 "invalid HWND attachment must record its typed rejection reason");
  }
  if (bridge != 0 && hwnd != NULL) {
    uint64_t hwndValue = static_cast<uint64_t>(
        reinterpret_cast<uintptr_t>(hwnd));
    ok &= expect(moui_windows_a11y_native_attach_hwnd(bridge, hwndValue) ==
                     MOUI_A11Y_OK,
                 "attach_hwnd must accept a real hidden host HWND");
    ok &= expect(adapter_reason(bridge).find("attached to a host HWND") !=
                     std::string::npos,
                 "valid HWND attachment must record its provider-boundary reason");
  }

  if (rootProvider != NULL) {
    IRawElementProviderSimple *hostAfter = NULL;
    HRESULT hrAfter = rootProvider->get_HostRawElementProvider(&hostAfter);
    ok &= expect(SUCCEEDED(hrAfter) && hostAfter != NULL,
                 "root host provider must become non-null after HWND attachment");
    if (hostAfter != NULL) {
      hostAfter->Release();
    }
  }
  if (targetProvider != NULL) {
    IRawElementProviderSimple *childHost = NULL;
    HRESULT childHr = targetProvider->get_HostRawElementProvider(&childHost);
    ok &= expect(SUCCEEDED(childHr) && childHost == NULL,
                 "non-root Sun UIA provider must keep a null host provider");
    if (childHost != NULL) {
      childHost->Release();
    }
  }

  bool providerConnected = false;
  if (hwnd != NULL && rootProvider != NULL) {
    regression_root_provider = rootProvider;
    LRESULT connectionKey =
        SendMessageW(hwnd, WM_GETOBJECT, 0, UiaRootObjectId);
    regression_root_provider = NULL;
    providerConnected = connectionKey != 0;
    ok &= expect(providerConnected,
                 "root provider attachment must return a nonzero "
                 "UiaReturnRawElementProvider connection key");
  }

  if (bridge != 0 && engine != NULL) {
    int32_t queueCode = moui_a11y_core_focus(
        engine, 1, reinterpret_cast<const uint8_t *>(targetId),
        static_cast<int32_t>(std::strlen(targetId)));
    ok &= expect(queueCode == MOUI_A11Y_OK,
                 "host engine did not enqueue the attached focus request");
    int32_t raised = moui_windows_a11y_native_focus(
        bridge, 1, reinterpret_cast<const uint8_t *>(targetId),
        static_cast<int32_t>(std::strlen(targetId)));
    ok &= expect(raised == MOUI_A11Y_OK,
                 "attached focus action must raise provider automation events");
    ok &= expect(adapter_reason(bridge) ==
                     "validated focus raised provider automation focus-changed "
                     "plus HasKeyboardFocus false-to-true notifications for the "
                     "Sun node; OS keyboard focus is not observed",
                 "provider-raised focus reason must not claim OS keyboard focus");
  }
  if (targetProvider != NULL) {
    bool afterPresent = false;
    bool afterValue = false;
    ok &= expect(focus_property(targetProvider, &afterPresent, &afterValue) &&
                     afterValue == true,
                 "HasKeyboardFocus provider state must transition false-to-true");
  }

  if (targetProvider != NULL) {
    targetProvider->Release();
    targetProvider = NULL;
  }
  if (providerConnected && rootProvider != NULL) {
    HRESULT disconnectHr = UiaDisconnectProvider(rootProvider);
    ok &= expect(SUCCEEDED(disconnectHr),
                 "UiaDisconnectProvider must disconnect the root provider");
  }
  if (rootProvider != NULL) {
    rootProvider->Release();
    rootProvider = NULL;
  }
  if (hwnd != NULL) {
    UiaReturnRawElementProvider(hwnd, 0, 0, NULL);
    DestroyWindow(hwnd);
    hwnd = NULL;
  }
  if (atom != 0) {
    UnregisterClassW(windowClass, instance);
  }
  if (bridge != 0) {
    ok &= expect(moui_windows_a11y_native_root_ref_count(bridge) > 0,
                 "bridge must retain its root provider before disposal");
    moui_windows_a11y_native_dispose(bridge);
    bridge = 0;
  }
  if (engine != NULL) {
    moui_a11y_core_dispose(engine);
    engine = NULL;
  }
  if (comInitialized) {
    CoUninitialize();
  }
  if (!ok) {
    std::fprintf(stderr, "FAIL: Windows UIA delivered-events HWND regression\n");
    return 1;
  }
  std::printf("Windows UIA delivered-events HWND regression passed\n");
  return 0;
}
