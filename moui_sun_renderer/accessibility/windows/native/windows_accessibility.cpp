// Windows UI Automation COM host shim.
//
// Compiled by `scripts/accessibility-desktop/build-windows.ps1` against the
// Windows SDK and linked to system UIAutomationCore.lib/dll. It implements a
// bounded IRawElementProviderFragmentRoot plus typed pattern interfaces on top
// of the shared deterministic engine. Platform actions are queued into the
// engine without mutating the portable tree. Without an attached host HWND,
// OS focus requests return HostRejected rather than fabricating success; with
// one, only provider-raised automation focus notification is emitted.

#include <windows.h>
#include <objbase.h>
#include <oleauto.h>
#include <UIAutomation.h>
#include <UIAutomationCore.h>
#include <UIAutomationCoreApi.h>

#include "../../host_engine/native/accessibility_engine.h"

#include <cstdio>
#include <cwchar>
#include <cstring>
#include <new>
#include <string>
#include <vector>

// Property IDs are stable UIA provider-side constants.
static const PROPERTYID kMouiUiaNamePropertyId = 30005;
static const PROPERTYID kMouiUiaAutomationIdPropertyId = 30011;
static const PROPERTYID kMouiUiaControlTypePropertyId = 30003;
static const PROPERTYID kMouiUiaBoundingRectanglePropertyId = 30001;
static const PROPERTYID kMouiUiaIsControlElementPropertyId = 30016;
static const PROPERTYID kMouiUiaIsContentElementPropertyId = 30017;
static const PROPERTYID kMouiUiaIsEnabledPropertyId = 30010;
static const PROPERTYID kMouiUiaIsKeyboardFocusablePropertyId = 30009;
static const PROPERTYID kMouiUiaHasKeyboardFocusPropertyId = 30008;
static const PROPERTYID kMouiUiaIsOffscreenPropertyId = 30022;
static const PROPERTYID kMouiUiaHelpTextPropertyId = 30013;
static const PROPERTYID kMouiUiaValueValuePropertyId = 30045;
static const PROPERTYID kMouiUiaLiveSettingPropertyId = 30135;
static const PROPERTYID kMouiUiaToggleToggleStatePropertyId = 30086;
static const PROPERTYID kMouiUiaExpandCollapseStatePropertyId = 30070;
static const PROPERTYID kMouiUiaSelectionItemIsSelectedPropertyId = 30079;

static const PATTERNID kMouiInvokePatternId = 10000;
static const PATTERNID kMouiValuePatternId = 10002;
static const PATTERNID kMouiRangeValuePatternId = 10003;
static const PATTERNID kMouiScrollPatternId = 10004;
static const PATTERNID kMouiExpandCollapsePatternId = 10005;
static const PATTERNID kMouiTogglePatternId = 10015;

static std::wstring moui_uia_utf8_to_wide(const uint8_t *bytes, int32_t length) {
  if (bytes == NULL || length <= 0) {
    return std::wstring();
  }
  int needed = MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS,
                                   reinterpret_cast<const char *>(bytes),
                                   length, NULL, 0);
  if (needed <= 0) {
    return std::wstring();
  }
  std::wstring result(static_cast<size_t>(needed), L'\0');
  MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS,
                      reinterpret_cast<const char *>(bytes), length,
                      &result[0], needed);
  return result;
}

static std::string moui_uia_wide_to_utf8(const wchar_t *wide) {
  if (wide == NULL) {
    return std::string();
  }
  int wide_length = static_cast<int>(wcslen(wide));
  if (wide_length <= 0) {
    return std::string();
  }
  int needed = WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, wide,
                                   wide_length, NULL, 0, NULL, NULL);
  if (needed <= 0) {
    return std::string();
  }
  std::string result(static_cast<size_t>(needed), '\0');
  WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, wide, wide_length,
                      &result[0], needed, NULL, NULL);
  return result;
}

static BSTR moui_uia_bstr_from_utf8(const uint8_t *bytes, int32_t length) {
  std::wstring wide = moui_uia_utf8_to_wide(bytes, length);
  return SysAllocStringLen(wide.data(), static_cast<UINT>(wide.size()));
}

static BSTR moui_uia_bstr_from_utf8_cstr(const char *text) {
  if (text == NULL) {
    text = "";
  }
  return moui_uia_bstr_from_utf8(reinterpret_cast<const uint8_t *>(text),
                                 static_cast<int32_t>(strlen(text)));
}

static void moui_uia_write_cstr(uint8_t *out, int32_t out_bytes,
                                const char *message) {
  if (out == NULL || out_bytes <= 0) {
    return;
  }
  if (message == NULL) {
    message = "";
  }
  size_t length = strlen(message);
  if (static_cast<int32_t>(length) > out_bytes - 1) {
    length = static_cast<size_t>(out_bytes - 1);
  }
  memcpy(out, message, length);
  out[length] = 0;
}

static void moui_uia_record_reason(char *buffer, size_t capacity,
                                   const char *message) {
  if (buffer == NULL || capacity == 0) {
    return;
  }
  if (message == NULL) {
    message = "";
  }
  strncpy(buffer, message, capacity - 1);
  buffer[capacity - 1] = '\0';
}

struct MouiUiaBridge;
class MouiUiaProvider;
class MouiPatternBundle;

struct MouiUiaBridge {
  MouiA11yEngine *engine;
  MouiUiaProvider *providers[MOUI_A11Y_MAX_NODES];
  MouiUiaProvider *root;
  HWND hwnd;
  uint8_t focusedNodeId[MOUI_A11Y_MAX_ID_BYTES + 1];
  int32_t focusedNodeIdLen;
  int32_t nextRuntimeId;
  int32_t providerCount;
  int32_t patternCount;
  bool disposing;
  bool inDispose;
  char lastReason[512];

  explicit MouiUiaBridge(MouiA11yEngine *engineHandle);
  void recordReason(const char *message);
  MouiUiaProvider *ensureProvider(const uint8_t *nodeId, int32_t nodeIdLength);
  MouiUiaProvider *providerForIndex(int32_t index, bool addRef);
  MouiUiaProvider *providerForId(const uint8_t *nodeId, int32_t nodeIdLength,
                                  bool addRef);
  bool publishSnapshot();
  bool announceMessage(const uint8_t *message, int32_t messageLength,
                       int32_t priority);
  bool requestFocusForNode(const uint8_t *nodeId, int32_t nodeIdLength,
                           int32_t revision);
  void dispose();
  void providerReleased();
  void patternReleased();
  void maybeDelete();
};

static const MouiA11yNodeView *moui_uia_node_at(MouiUiaBridge *bridge,
                                                int32_t index) {
  if (bridge == NULL || bridge->engine == NULL) {
    return NULL;
  }
  return moui_a11y_core_live_node(bridge->engine, index);
}

class MouiPatternBundle : public IInvokeProvider,
                          public IToggleProvider,
                          public IValueProvider,
                          public IRangeValueProvider,
                          public IScrollProvider,
                          public IExpandCollapseProvider {
 public:
  MouiPatternBundle(MouiUiaBridge *bridgeHandle, const uint8_t *nodeIdBytes,
                    int32_t nodeIdLength)
      : refCount(1), bridge(bridgeHandle), nodeIdLen(nodeIdLength) {
    memset(nodeId, 0, sizeof(nodeId));
    if (nodeIdBytes != NULL && nodeIdLength > 0 &&
        nodeIdLength <= MOUI_A11Y_MAX_ID_BYTES) {
      memcpy(nodeId, nodeIdBytes, static_cast<size_t>(nodeIdLength));
      nodeId[nodeIdLength] = 0;
    }
    if (bridge != NULL) {
      bridge->patternCount += 1;
    }
  }

  virtual ~MouiPatternBundle() {}

  const MouiA11yNodeView *node() const {
    if (bridge == NULL || bridge->engine == NULL || nodeIdLen <= 0) {
      return NULL;
    }
    int32_t index = moui_a11y_core_lookup_node(bridge->engine, nodeId,
                                               nodeIdLen);
    return moui_a11y_core_live_node(bridge->engine, index);
  }

  bool supportsPatternId(PATTERNID patternId) const {
    const MouiA11yNodeView *view = node();
    if (view == NULL) {
      return false;
    }
    switch (patternId) {
      case kMouiInvokePatternId:
        return (view->action_mask & (1 << MOUI_A11Y_ACTION_PRESS)) != 0;
      case kMouiTogglePatternId:
        return (view->action_mask & (1 << MOUI_A11Y_ACTION_TOGGLE)) != 0;
      case kMouiValuePatternId:
        return (view->action_mask & (1 << MOUI_A11Y_ACTION_SET_VALUE)) != 0;
      case kMouiRangeValuePatternId:
        return (view->action_mask & (1 << MOUI_A11Y_ACTION_INCREMENT)) != 0 ||
               (view->action_mask & (1 << MOUI_A11Y_ACTION_DECREMENT)) != 0;
      case kMouiScrollPatternId:
        return (view->action_mask & (1 << MOUI_A11Y_ACTION_SCROLL)) != 0;
      case kMouiExpandCollapsePatternId:
        return (view->action_mask & (1 << MOUI_A11Y_ACTION_SHOW_MENU)) != 0 ||
               (view->action_mask & (1 << MOUI_A11Y_ACTION_DISMISS)) != 0 ||
               view->expanded != MOUI_A11Y_TRISTATE_NONE;
      default:
        return false;
    }
  }

  HRESULT enqueueNodeAction(int32_t action, const std::string *value) {
    if (bridge == NULL || bridge->engine == NULL) {
      return E_FAIL;
    }
    const MouiA11yNodeView *view = node();
    if (view == NULL) {
      bridge->recordReason("UIA provider node is no longer in the live tree");
      return E_FAIL;
    }
    const uint8_t *value_bytes =
        value == NULL ? NULL
                      : reinterpret_cast<const uint8_t *>(value->data());
    int32_t value_len = value == NULL ? 0 : static_cast<int32_t>(value->size());
    int32_t status = moui_a11y_core_enqueue_action(
        bridge->engine, moui_a11y_core_live_revision(bridge->engine), view->id,
        view->id_len, action, value_bytes, value_len, value == NULL ? 0 : 1);
    if (status != MOUI_A11Y_OK) {
      bridge->recordReason(moui_a11y_core_reason(bridge->engine));
      return E_FAIL;
    }
    bridge->recordReason(
        "UIA pattern action queued in the shared engine; tree unchanged");
    return S_OK;
  }

  ULONG STDMETHODCALLTYPE AddRef() override {
    return static_cast<ULONG>(InterlockedIncrement(&refCount));
  }

  ULONG STDMETHODCALLTYPE Release() override {
    ULONG remaining = static_cast<ULONG>(InterlockedDecrement(&refCount));
    if (remaining == 0) {
      MouiUiaBridge *owner = bridge;
      delete this;
      if (owner != NULL) {
        owner->patternReleased();
      }
    }
    return remaining;
  }

  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void **ppv) override {
    if (ppv == NULL) {
      return E_POINTER;
    }
    *ppv = NULL;
    if (IsEqualIID(riid, IID_IUnknown)) {
      *ppv = static_cast<IUnknown *>(static_cast<IInvokeProvider *>(this));
    } else if (IsEqualIID(riid, IID_IInvokeProvider)) {
      *ppv = static_cast<IInvokeProvider *>(this);
    } else if (IsEqualIID(riid, IID_IToggleProvider)) {
      *ppv = static_cast<IToggleProvider *>(this);
    } else if (IsEqualIID(riid, IID_IValueProvider)) {
      *ppv = static_cast<IValueProvider *>(this);
    } else if (IsEqualIID(riid, IID_IRangeValueProvider)) {
      *ppv = static_cast<IRangeValueProvider *>(this);
    } else if (IsEqualIID(riid, IID_IScrollProvider)) {
      *ppv = static_cast<IScrollProvider *>(this);
    } else if (IsEqualIID(riid, IID_IExpandCollapseProvider)) {
      *ppv = static_cast<IExpandCollapseProvider *>(this);
    } else {
      return E_NOINTERFACE;
    }
    AddRef();
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE Invoke() override {
    if (!supportsPatternId(kMouiInvokePatternId)) {
      return E_FAIL;
    }
    return enqueueNodeAction(MOUI_A11Y_ACTION_PRESS, NULL);
  }

  HRESULT STDMETHODCALLTYPE Toggle() override {
    if (!supportsPatternId(kMouiTogglePatternId)) {
      return E_FAIL;
    }
    return enqueueNodeAction(MOUI_A11Y_ACTION_TOGGLE, NULL);
  }

  HRESULT STDMETHODCALLTYPE get_ToggleState(ToggleState *pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    const MouiA11yNodeView *view = node();
    if (view == NULL) {
      *pRetVal = ToggleState_Indeterminate;
      return E_FAIL;
    }
    if (view->checked == MOUI_A11Y_TRISTATE_TRUE) {
      *pRetVal = ToggleState_On;
    } else if (view->checked == MOUI_A11Y_TRISTATE_FALSE) {
      *pRetVal = ToggleState_Off;
    } else {
      *pRetVal = ToggleState_Indeterminate;
    }
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE SetValue(LPCWSTR val) override {
    if (!supportsPatternId(kMouiValuePatternId)) {
      return E_FAIL;
    }
    if (val == NULL) {
      return E_INVALIDARG;
    }
    std::string value = moui_uia_wide_to_utf8(val);
    return enqueueNodeAction(MOUI_A11Y_ACTION_SET_VALUE, &value);
  }

  HRESULT STDMETHODCALLTYPE get_IsReadOnly(BOOL *pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    const MouiA11yNodeView *view = node();
    if (view == NULL) {
      return E_FAIL;
    }
    *pRetVal =
        (view->action_mask & (1 << MOUI_A11Y_ACTION_SET_VALUE)) == 0
            ? VARIANT_TRUE
            : VARIANT_FALSE;
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE get_Value(BSTR *pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    *pRetVal = NULL;
    const MouiA11yNodeView *view = node();
    if (view == NULL) {
      return E_FAIL;
    }
    *pRetVal = moui_uia_bstr_from_utf8(view->value, view->value_len);
    return S_OK;
  }

  HRESULT enqueueRangeValue(double val) {
    if (!supportsPatternId(kMouiValuePatternId)) {
      if (bridge != NULL) {
        bridge->recordReason(
            "UIA RangeValue.SetValue requires the bounded SetValue action");
      }
      return E_FAIL;
    }
    wchar_t buffer[64];
    int written = swprintf_s(buffer, 64, L"%.6g", val);
    if (written < 0 || static_cast<size_t>(written) >= 64) {
      if (bridge != NULL) {
        bridge->recordReason("UIA RangeValue.SetValue could not format its value");
      }
      return E_FAIL;
    }
    std::string value = moui_uia_wide_to_utf8(buffer);
    return enqueueNodeAction(MOUI_A11Y_ACTION_SET_VALUE, &value);
  }

  HRESULT STDMETHODCALLTYPE SetValue(double val) override {
    return enqueueRangeValue(val);
  }

  HRESULT rangeValue(double *destination) const {
    if (destination == NULL) {
      return E_POINTER;
    }
    *destination = 0.0;
    const MouiA11yNodeView *view = node();
    if (view == NULL) {
      return E_FAIL;
    }
    std::wstring wide = moui_uia_utf8_to_wide(view->value, view->value_len);
    if (!wide.empty()) {
      wchar_t *end = NULL;
      double parsed = wcstod(wide.c_str(), &end);
      if (end != wide.c_str()) {
        *destination = parsed;
      }
    }
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE get_Value(double *pRetVal) override {
    return rangeValue(pRetVal);
  }

  HRESULT STDMETHODCALLTYPE get_Maximum(double *pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    *pRetVal = 100.0;
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE get_Minimum(double *pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    *pRetVal = 0.0;
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE get_LargeChange(double *pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    *pRetVal = 10.0;
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE get_SmallChange(double *pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    *pRetVal = 1.0;
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE Scroll(ScrollAmount horizontalAmount,
                                   ScrollAmount verticalAmount) override {
    (void)horizontalAmount;
    (void)verticalAmount;
    if (!supportsPatternId(kMouiScrollPatternId)) {
      return E_FAIL;
    }
    return enqueueNodeAction(MOUI_A11Y_ACTION_SCROLL, NULL);
  }

  HRESULT STDMETHODCALLTYPE SetScrollPercent(double horizontalPercent,
                                             double verticalPercent) override {
    if (horizontalPercent < -1.0 || horizontalPercent > 100.0 ||
        verticalPercent < -1.0 || verticalPercent > 100.0) {
      return E_INVALIDARG;
    }
    return Scroll(ScrollAmount_NoAmount, ScrollAmount_NoAmount);
  }

  HRESULT scrollBool(BOOL *pRetVal, double *percent, double *viewSize,
                     bool horizontal) const {
    if (pRetVal == NULL || percent == NULL || viewSize == NULL) {
      return E_POINTER;
    }
    const MouiA11yNodeView *view = node();
    bool scrollable =
        view != NULL &&
        ((view->action_mask & (1 << MOUI_A11Y_ACTION_SCROLL)) != 0);
    (void)horizontal;
    *pRetVal = scrollable ? VARIANT_TRUE : VARIANT_FALSE;
    *percent = 0.0;
    *viewSize = 100.0;
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE get_HorizontallyScrollable(BOOL *pRetVal) override {
    double percent = 0.0;
    double size = 100.0;
    return scrollBool(pRetVal, &percent, &size, true);
  }

  HRESULT STDMETHODCALLTYPE get_HorizontalScrollPercent(double *pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    *pRetVal = 0.0;
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE get_HorizontalViewSize(double *pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    *pRetVal = 100.0;
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE get_VerticallyScrollable(BOOL *pRetVal) override {
    double percent = 0.0;
    double size = 100.0;
    return scrollBool(pRetVal, &percent, &size, false);
  }

  HRESULT STDMETHODCALLTYPE get_VerticalScrollPercent(double *pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    *pRetVal = 0.0;
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE get_VerticalViewSize(double *pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    *pRetVal = 100.0;
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE Expand() override {
    if ((node() != NULL) &&
        (node()->action_mask & (1 << MOUI_A11Y_ACTION_SHOW_MENU)) != 0) {
      return enqueueNodeAction(MOUI_A11Y_ACTION_SHOW_MENU, NULL);
    }
    if ((node() != NULL) &&
        (node()->action_mask & (1 << MOUI_A11Y_ACTION_DISMISS)) != 0) {
      return enqueueNodeAction(MOUI_A11Y_ACTION_DISMISS, NULL);
    }
    bridge->recordReason("UIA expand/collapse node has no mapped action");
    return E_FAIL;
  }

  HRESULT STDMETHODCALLTYPE Collapse() override {
    if ((node() != NULL) &&
        (node()->action_mask & (1 << MOUI_A11Y_ACTION_DISMISS)) != 0) {
      return enqueueNodeAction(MOUI_A11Y_ACTION_DISMISS, NULL);
    }
    bridge->recordReason("UIA collapse node has no Dismiss action");
    return E_FAIL;
  }

  HRESULT STDMETHODCALLTYPE
  get_ExpandCollapseState(ExpandCollapseState *pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    const MouiA11yNodeView *view = node();
    if (view == NULL) {
      return E_FAIL;
    }
    if (view->expanded == MOUI_A11Y_TRISTATE_TRUE) {
      *pRetVal = ExpandCollapseState_Expanded;
    } else if (view->expanded == MOUI_A11Y_TRISTATE_FALSE) {
      *pRetVal = ExpandCollapseState_Collapsed;
    } else {
      *pRetVal = ExpandCollapseState_LeafNode;
    }
    return S_OK;
  }

 private:
  LONG refCount;
  MouiUiaBridge *bridge;
  uint8_t nodeId[MOUI_A11Y_MAX_ID_BYTES + 1];
  int32_t nodeIdLen;
};

class MouiUiaProvider : public IRawElementProviderFragmentRoot,
                        public IRawElementProviderFragment,
                        public IRawElementProviderSimple {
 public:
  MouiUiaProvider(MouiUiaBridge *bridgeHandle, const uint8_t *nodeIdBytes,
                  int32_t nodeIdLength)
      : refCount(1), bridge(bridgeHandle), nodeIdLen(nodeIdLength) {
    memset(nodeId, 0, sizeof(nodeId));
    if (nodeIdBytes != NULL && nodeIdLength > 0 &&
        nodeIdLength <= MOUI_A11Y_MAX_ID_BYTES) {
      memcpy(nodeId, nodeIdBytes, static_cast<size_t>(nodeIdLength));
      nodeId[nodeIdLength] = 0;
    }
    runtimeId = bridge != NULL ? bridge->nextRuntimeId++ : 0;
    patterns = new MouiPatternBundle(bridge, nodeId, nodeIdLen);
    if (bridge != NULL) {
      bridge->providerCount += 1;
    }
  }

  virtual ~MouiUiaProvider() {
    if (patterns != NULL) {
      patterns->Release();
      patterns = NULL;
    }
  }

  const MouiA11yNodeView *node() const {
    if (bridge == NULL || bridge->engine == NULL || nodeIdLen <= 0) {
      return NULL;
    }
    int32_t index = moui_a11y_core_lookup_node(bridge->engine, nodeId,
                                               nodeIdLen);
    return moui_uia_node_at(bridge, index);
  }

  int32_t currentIndex() const {
    if (bridge == NULL || bridge->engine == NULL || nodeIdLen <= 0) {
      return -1;
    }
    return moui_a11y_core_lookup_node(bridge->engine, nodeId, nodeIdLen);
  }

  ULONG STDMETHODCALLTYPE AddRef() override {
    return static_cast<ULONG>(InterlockedIncrement(&refCount));
  }

  ULONG CurrentRefCount() const {
    return static_cast<ULONG>(refCount);
  }

  ULONG STDMETHODCALLTYPE Release() override {
    ULONG remaining = static_cast<ULONG>(InterlockedDecrement(&refCount));
    if (remaining == 0) {
      MouiUiaBridge *owner = bridge;
      delete this;
      if (owner != NULL) {
        owner->providerReleased();
      }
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
      AddRef();
      return S_OK;
    }
    if (IsEqualIID(riid, IID_IRawElementProviderSimple)) {
      *ppv = static_cast<IRawElementProviderSimple *>(this);
      AddRef();
      return S_OK;
    }
    if (IsEqualIID(riid, IID_IRawElementProviderFragment)) {
      *ppv = static_cast<IRawElementProviderFragment *>(this);
      AddRef();
      return S_OK;
    }
    if ((currentIndex() == 0 &&
         IsEqualIID(riid, IID_IRawElementProviderFragmentRoot))) {
      *ppv = static_cast<IRawElementProviderFragmentRoot *>(this);
      AddRef();
      return S_OK;
    }
    return patterns == NULL ? E_NOINTERFACE
                             : patterns->QueryInterface(riid, ppv);
  }

  HRESULT STDMETHODCALLTYPE
  get_ProviderOptions(ProviderOptions *pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    *pRetVal = ProviderOptions_ServerSideProvider;
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE GetPatternProvider(PATTERNID patternId,
                                               IUnknown **pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    *pRetVal = NULL;
    if (patterns == NULL || !patterns->supportsPatternId(patternId)) {
      return S_OK;
    }
    switch (patternId) {
      case kMouiInvokePatternId:
        return patterns->QueryInterface(IID_IInvokeProvider,
                                        reinterpret_cast<void **>(pRetVal));
      case kMouiTogglePatternId:
        return patterns->QueryInterface(IID_IToggleProvider,
                                        reinterpret_cast<void **>(pRetVal));
      case kMouiValuePatternId:
        return patterns->QueryInterface(IID_IValueProvider,
                                        reinterpret_cast<void **>(pRetVal));
      case kMouiRangeValuePatternId:
        return patterns->QueryInterface(IID_IRangeValueProvider,
                                        reinterpret_cast<void **>(pRetVal));
      case kMouiScrollPatternId:
        return patterns->QueryInterface(IID_IScrollProvider,
                                        reinterpret_cast<void **>(pRetVal));
      case kMouiExpandCollapsePatternId:
        return patterns->QueryInterface(IID_IExpandCollapseProvider,
                                        reinterpret_cast<void **>(pRetVal));
      default:
        return S_OK;
    }
  }

  HRESULT STDMETHODCALLTYPE GetPropertyValue(PROPERTYID propertyId,
                                             VARIANT *pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    VariantInit(pRetVal);
    const MouiA11yNodeView *view = node();
    if (view == NULL) {
      return E_FAIL;
    }
    switch (propertyId) {
      case kMouiUiaNamePropertyId:
        pRetVal->vt = VT_BSTR;
        pRetVal->bstrVal = moui_uia_bstr_from_utf8(view->label, view->label_len);
        return S_OK;
      case kMouiUiaAutomationIdPropertyId:
        pRetVal->vt = VT_BSTR;
        pRetVal->bstrVal = moui_uia_bstr_from_utf8(view->id, view->id_len);
        return S_OK;
      case kMouiUiaControlTypePropertyId:
        pRetVal->vt = VT_I4;
        pRetVal->lVal =
            moui_a11y_core_windows_control_type(view->role);
        return S_OK;
      case kMouiUiaBoundingRectanglePropertyId: {
        SAFEARRAY *rectangle = SafeArrayCreateVector(VT_R8, 0, 4);
        if (rectangle == NULL) {
          return E_OUTOFMEMORY;
        }
        double values[4] = {view->x, view->y, view->width, view->height};
        for (LONG index = 0; index < 4; ++index) {
          if (FAILED(SafeArrayPutElement(rectangle, &index, &values[index]))) {
            SafeArrayDestroy(rectangle);
            return E_FAIL;
          }
        }
        pRetVal->vt = VT_R8 | VT_ARRAY;
        pRetVal->parray = rectangle;
        return S_OK;
      }
      case kMouiUiaIsControlElementPropertyId:
      case kMouiUiaIsContentElementPropertyId:
        pRetVal->vt = VT_BOOL;
        pRetVal->boolVal = VARIANT_TRUE;
        return S_OK;
      case kMouiUiaIsEnabledPropertyId:
        pRetVal->vt = VT_BOOL;
        pRetVal->boolVal =
            (view->state_flags & MOUI_A11Y_STATE_ENABLED) != 0
                ? VARIANT_TRUE
                : VARIANT_FALSE;
        return S_OK;
      case kMouiUiaIsKeyboardFocusablePropertyId:
        pRetVal->vt = VT_BOOL;
        pRetVal->boolVal =
            ((view->state_flags & MOUI_A11Y_STATE_ENABLED) != 0 &&
             (view->action_mask & (1 << MOUI_A11Y_ACTION_FOCUS)) != 0)
                ? VARIANT_TRUE
                : VARIANT_FALSE;
        return S_OK;
      case kMouiUiaHasKeyboardFocusPropertyId:
        pRetVal->vt = VT_BOOL;
        pRetVal->boolVal =
            (bridge->focusedNodeIdLen > 0 &&
             view->id_len == bridge->focusedNodeIdLen &&
             memcmp(view->id, bridge->focusedNodeId,
                    static_cast<size_t>(view->id_len)) == 0 ||
             (view->state_flags & MOUI_A11Y_STATE_FOCUSED) != 0)
                ? VARIANT_TRUE
                : VARIANT_FALSE;
        return S_OK;
      case kMouiUiaIsOffscreenPropertyId:
        pRetVal->vt = VT_BOOL;
        pRetVal->boolVal =
            (view->state_flags & MOUI_A11Y_STATE_VISIBLE) != 0
                ? VARIANT_FALSE
                : VARIANT_TRUE;
        return S_OK;
      case kMouiUiaHelpTextPropertyId:
        pRetVal->vt = VT_BSTR;
        pRetVal->bstrVal =
            moui_uia_bstr_from_utf8(view->description, view->description_len);
        return S_OK;
      case kMouiUiaValueValuePropertyId:
        pRetVal->vt = VT_BSTR;
        pRetVal->bstrVal = moui_uia_bstr_from_utf8(view->value, view->value_len);
        return S_OK;
      case kMouiUiaLiveSettingPropertyId:
        pRetVal->vt = VT_I4;
        pRetVal->lVal = view->live_region;
        return S_OK;
      case kMouiUiaToggleToggleStatePropertyId:
        pRetVal->vt = VT_I4;
        if (view->checked == MOUI_A11Y_TRISTATE_TRUE) {
          pRetVal->lVal = ToggleState_On;
        } else if (view->checked == MOUI_A11Y_TRISTATE_FALSE) {
          pRetVal->lVal = ToggleState_Off;
        } else {
          pRetVal->lVal = ToggleState_Indeterminate;
        }
        return S_OK;
      case kMouiUiaExpandCollapseStatePropertyId:
        pRetVal->vt = VT_I4;
        if (view->expanded == MOUI_A11Y_TRISTATE_TRUE) {
          pRetVal->lVal = ExpandCollapseState_Expanded;
        } else if (view->expanded == MOUI_A11Y_TRISTATE_FALSE) {
          pRetVal->lVal = ExpandCollapseState_Collapsed;
        } else {
          pRetVal->lVal = ExpandCollapseState_LeafNode;
        }
        return S_OK;
      case kMouiUiaSelectionItemIsSelectedPropertyId:
        pRetVal->vt = VT_BOOL;
        pRetVal->boolVal =
            (view->state_flags & MOUI_A11Y_STATE_SELECTED) != 0
                ? VARIANT_TRUE
                : VARIANT_FALSE;
        return S_OK;
      default:
        return S_OK;
    }
  }

  HRESULT STDMETHODCALLTYPE
  get_HostRawElementProvider(IRawElementProviderSimple **pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    *pRetVal = NULL;
    if (bridge != NULL && bridge->hwnd != NULL && currentIndex() == 0) {
      return UiaHostProviderFromHwnd(bridge->hwnd, pRetVal);
    }
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE Navigate(NavigateDirection direction,
                                     IRawElementProviderFragment **pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    *pRetVal = NULL;
    if (bridge == NULL || bridge->engine == NULL) {
      return E_FAIL;
    }
    int32_t current = currentIndex();
    if (current < 0) {
      return E_FAIL;
    }
    int32_t target = -1;
    switch (direction) {
      case NavigateDirection_Parent:
        target = moui_a11y_core_parent_index(bridge->engine, current);
        break;
      case NavigateDirection_FirstChild:
        target = moui_a11y_core_find_first_child(bridge->engine, current);
        break;
      case NavigateDirection_LastChild:
        target = moui_a11y_core_find_last_child(bridge->engine, current);
        break;
      case NavigateDirection_NextSibling:
        target = moui_a11y_core_find_next_sibling(bridge->engine, current);
        break;
      case NavigateDirection_PreviousSibling:
        target = moui_a11y_core_find_previous_sibling(bridge->engine, current);
        break;
      default:
        return E_INVALIDARG;
    }
    MouiUiaProvider *provider = bridge->providerForIndex(target, true);
    if (provider != NULL) {
      *pRetVal = static_cast<IRawElementProviderFragment *>(provider);
    }
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE GetRuntimeId(SAFEARRAY **pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    *pRetVal = NULL;
    SAFEARRAY *ids = SafeArrayCreateVector(VT_I4, 0, 2);
    if (ids == NULL) {
      return E_OUTOFMEMORY;
    }
    LONG slot = 0;
    LONG kind = UiaAppendRuntimeId;
    LONG local = runtimeId;
    if (FAILED(SafeArrayPutElement(ids, &slot, &kind))) {
      SafeArrayDestroy(ids);
      return E_FAIL;
    }
    slot = 1;
    if (FAILED(SafeArrayPutElement(ids, &slot, &local))) {
      SafeArrayDestroy(ids);
      return E_FAIL;
    }
    *pRetVal = ids;
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE get_BoundingRectangle(UiaRect *pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    const MouiA11yNodeView *view = node();
    if (view == NULL) {
      return E_FAIL;
    }
    pRetVal->left = view->x;
    pRetVal->top = view->y;
    pRetVal->width = view->width;
    pRetVal->height = view->height;
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE
  get_FragmentRoot(IRawElementProviderFragmentRoot **pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    *pRetVal = NULL;
    MouiUiaProvider *rootProvider =
        bridge == NULL ? NULL : bridge->providerForIndex(0, true);
    if (rootProvider == NULL) {
      return E_FAIL;
    }
    *pRetVal = static_cast<IRawElementProviderFragmentRoot *>(rootProvider);
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE
  GetEmbeddedFragmentRoots(SAFEARRAY **pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    *pRetVal = NULL;
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE SetFocus() override {
    if (bridge == NULL || bridge->engine == NULL) {
      return E_FAIL;
    }
    const MouiA11yNodeView *view = node();
    if (view == NULL ||
        (view->action_mask & (1 << MOUI_A11Y_ACTION_FOCUS)) == 0) {
      bridge->recordReason("UIA SetFocus node lacks the Focus action");
      return E_FAIL;
    }
    int32_t status = moui_a11y_core_enqueue_action(
        bridge->engine, moui_a11y_core_live_revision(bridge->engine), view->id,
        view->id_len, MOUI_A11Y_ACTION_FOCUS, NULL, 0, 0);
    if (status != MOUI_A11Y_OK) {
      bridge->recordReason(moui_a11y_core_reason(bridge->engine));
      return E_FAIL;
    }
    bridge->focusedNodeIdLen = view->id_len;
    memcpy(bridge->focusedNodeId, view->id, static_cast<size_t>(view->id_len));
    bridge->focusedNodeId[view->id_len] = 0;
    bridge->recordReason(
        "UIA SetFocus queued a Focus action; no attached HWND means OS focus "
        "is not observed");
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE
  ElementProviderFromPoint(double x, double y,
                           IRawElementProviderFragment **pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    *pRetVal = NULL;
    if (bridge == NULL || bridge->engine == NULL) {
      return E_FAIL;
    }
    int32_t hit = moui_a11y_core_hit_test(bridge->engine, x, y);
    MouiUiaProvider *provider = bridge->providerForIndex(hit, true);
    if (provider != NULL) {
      *pRetVal = static_cast<IRawElementProviderFragment *>(provider);
    }
    return S_OK;
  }

  HRESULT STDMETHODCALLTYPE
  GetFocus(IRawElementProviderFragment **pRetVal) override {
    if (pRetVal == NULL) {
      return E_POINTER;
    }
    *pRetVal = NULL;
    if (bridge == NULL || bridge->engine == NULL) {
      return E_FAIL;
    }
    int32_t focused = moui_a11y_core_find_focused_node(bridge->engine);
    if (focused < 0) {
      focused = bridge->focusedNodeIdLen == 0
                    ? -1
                    : moui_a11y_core_lookup_node(
                          bridge->engine, bridge->focusedNodeId,
                          bridge->focusedNodeIdLen);
    }
    MouiUiaProvider *provider = bridge->providerForIndex(focused, true);
    if (provider != NULL) {
      *pRetVal = static_cast<IRawElementProviderFragment *>(provider);
    }
    return S_OK;
  }

 private:
  LONG refCount;
  MouiUiaBridge *bridge;
  uint8_t nodeId[MOUI_A11Y_MAX_ID_BYTES + 1];
  int32_t nodeIdLen;
  MouiPatternBundle *patterns;
  int32_t runtimeId;
};

MouiUiaBridge::MouiUiaBridge(MouiA11yEngine *engineHandle)
    : engine(engineHandle),
      root(NULL),
      hwnd(NULL),
      focusedNodeIdLen(0),
      nextRuntimeId(1),
      providerCount(0),
      patternCount(0),
      disposing(false),
      inDispose(false) {
  memset(providers, 0, sizeof(providers));
  memset(focusedNodeId, 0, sizeof(focusedNodeId));
  moui_uia_record_reason(
      lastReason, sizeof(lastReason),
      "Windows UIA provider bridge ready; no inspector or screen-reader "
      "observation performed");
}

void MouiUiaBridge::recordReason(const char *message) {
  moui_uia_record_reason(lastReason, sizeof(lastReason), message);
}

MouiUiaProvider *MouiUiaBridge::ensureProvider(const uint8_t *nodeId,
                                                int32_t nodeIdLength) {
  if (nodeId == NULL || nodeIdLength <= 0 || engine == NULL) {
    return NULL;
  }
  int32_t index = moui_a11y_core_lookup_node(engine, nodeId, nodeIdLength);
  if (index < 0 || index >= MOUI_A11Y_MAX_NODES) {
    return NULL;
  }
  MouiUiaProvider *existing = providerForId(nodeId, nodeIdLength, false);
  if (existing != NULL) {
    return existing;
  }
  for (int32_t slot = 0; slot < MOUI_A11Y_MAX_NODES; slot++) {
    if (providers[slot] == NULL) {
      providers[slot] =
          new MouiUiaProvider(this, nodeId, nodeIdLength);
      return providers[slot];
    }
  }
  recordReason("UIA bounded native provider registry is full");
  return NULL;
}

MouiUiaProvider *MouiUiaBridge::providerForIndex(int32_t index, bool addRef) {
  if (index < 0 || index >= MOUI_A11Y_MAX_NODES || engine == NULL) {
    return NULL;
  }
  const MouiA11yNodeView *view = moui_a11y_core_live_node(engine, index);
  if (view == NULL) {
    return NULL;
  }
  for (int32_t slot = 0; slot < MOUI_A11Y_MAX_NODES; slot++) {
    MouiUiaProvider *provider = providers[slot];
    if (provider == NULL) {
      continue;
    }
    const MouiA11yNodeView *providerNode = provider->node();
    if (providerNode == NULL || providerNode->id_len != view->id_len ||
        (view->id_len > 0 &&
         memcmp(providerNode->id, view->id,
                static_cast<size_t>(view->id_len)) != 0)) {
      continue;
    }
    if (addRef) {
      provider->AddRef();
    }
    return provider;
  }
  return NULL;
}

MouiUiaProvider *MouiUiaBridge::providerForId(const uint8_t *nodeId,
                                               int32_t nodeIdLength,
                                               bool addRef) {
  if (engine == NULL || nodeId == NULL || nodeIdLength <= 0) {
    return NULL;
  }
  int32_t index = moui_a11y_core_lookup_node(engine, nodeId, nodeIdLength);
  if (index < 0) {
    return NULL;
  }
  MouiUiaProvider *provider = providerForIndex(index, false);
  if (provider != NULL && addRef) {
    provider->AddRef();
  }
  return provider;
}

bool MouiUiaBridge::publishSnapshot() {
  if (engine == NULL) {
    recordReason("shared host engine is null in native UIA bridge");
    return false;
  }
  int32_t count = moui_a11y_core_live_node_count(engine);
  if (count <= 0 || count > MOUI_A11Y_MAX_NODES) {
    recordReason("published tree has no bounded live engine nodes");
    return false;
  }
  for (int32_t index = 0; index < count; index++) {
    const MouiA11yNodeView *view = moui_a11y_core_live_node(engine, index);
    if (view == NULL) {
      recordReason("UIA publish lost a live engine node");
      return false;
    }
    if (ensureProvider(view->id, view->id_len) == NULL) {
      return false;
    }
  }
  for (int32_t slot = 0; slot < MOUI_A11Y_MAX_NODES; slot++) {
    MouiUiaProvider *provider = providers[slot];
    if (provider == NULL) {
      continue;
    }
    if (provider->currentIndex() < 0) {
      providers[slot] = NULL;
      provider->Release();
    }
  }
  root = providerForIndex(0, false);
  recordReason(
      "UIA provider snapshot published: retained IRawElementProviderFragment "
      "objects mapped to live engine nodes; pruned provider objects released");
  return root != NULL;
}

bool MouiUiaBridge::announceMessage(const uint8_t *message,
                                    int32_t messageLength, int32_t priority) {
  if (engine == NULL || root == NULL) {
    recordReason("UIA notification path unavailable: no published root provider");
    return false;
  }
  std::wstring wide = moui_uia_utf8_to_wide(message, messageLength);
  if (wide.empty() && messageLength > 0) {
    recordReason("announcement message is not valid UTF-8 for UIA");
    return false;
  }
  BSTR displayString =
      SysAllocStringLen(wide.data(), static_cast<UINT>(wide.size()));
  BSTR activityId = SysAllocString(L"moui.sun.accessibility.Announcement");
  NotificationProcessing processing =
      static_cast<NotificationProcessing>(
          moui_a11y_core_windows_notification_processing(priority));
  HRESULT result = UiaRaiseNotificationEvent(
      static_cast<IRawElementProviderSimple *>(root),
      NotificationKind_ActionCompleted, processing, displayString, activityId);
  SysFreeString(displayString);
  SysFreeString(activityId);
  if (FAILED(result)) {
    char buffer[128];
    snprintf(buffer, sizeof(buffer),
             "UiaRaiseNotificationEvent failed with HRESULT 0x%08lX",
             static_cast<unsigned long>(result));
    recordReason(buffer);
    return false;
  }
  recordReason(
      "UiaRaiseNotificationEvent accepted the notification; no screen-reader "
      "delivery observation is claimed");
  return true;
}

bool MouiUiaBridge::requestFocusForNode(const uint8_t *nodeId,
                                        int32_t nodeIdLength,
                                        int32_t revision) {
  if (engine == NULL) {
    recordReason("shared host engine is null in native UIA bridge");
    return false;
  }
  if (revision != moui_a11y_core_live_revision(engine)) {
    recordReason("focus request revision is stale at native UIA bridge");
    return false;
  }
  int32_t index = moui_a11y_core_lookup_node(engine, nodeId, nodeIdLength);
  if (index < 0) {
    recordReason("focus node id is not in the live engine tree");
    return false;
  }
  if (hwnd == NULL) {
    recordReason(
        "focus request was validated, but this bounded UIA provider has no "
        "attached host HWND and does not fabricate OS keyboard focus");
    return false;
  }
  const MouiA11yNodeView *view =
      moui_a11y_core_live_node(engine, index);
  if (view == NULL) {
    recordReason("focus node is no longer in the live engine tree");
    return false;
  }
  if ((view->state_flags & MOUI_A11Y_STATE_ENABLED) == 0) {
    recordReason("focus node is disabled");
    return false;
  }
  if ((view->action_mask & (1 << MOUI_A11Y_ACTION_FOCUS)) == 0) {
    recordReason("focus node does not support Focus");
    return false;
  }
  MouiUiaProvider *target = providerForId(nodeId, nodeIdLength, true);
  if (target == NULL) {
    recordReason("focus node is not retained by the published UIA provider");
    return false;
  }
  VARIANT oldValue;
  VariantInit(&oldValue);
  oldValue.vt = VT_BOOL;
  oldValue.boolVal = VARIANT_FALSE;
  VARIANT newValue;
  VariantInit(&newValue);
  newValue.vt = VT_BOOL;
  newValue.boolVal = VARIANT_TRUE;
  focusedNodeIdLen = nodeIdLength;
  memcpy(focusedNodeId, nodeId, static_cast<size_t>(nodeIdLength));
  focusedNodeId[nodeIdLength] = 0;
  HRESULT focusEventResult = UiaRaiseAutomationEvent(
      static_cast<IRawElementProviderSimple *>(target), 20005);
  HRESULT stateEventResult = UiaRaiseAutomationPropertyChangedEvent(
      static_cast<IRawElementProviderSimple *>(target),
      kMouiUiaHasKeyboardFocusPropertyId, oldValue, newValue);
  target->Release();
  if (FAILED(focusEventResult) || FAILED(stateEventResult)) {
    char buffer[256];
    snprintf(buffer, sizeof(buffer),
             "provider-raised automation focus event failed "
             "(focus HRESULT 0x%08lX, HasKeyboardFocus HRESULT 0x%08lX)",
             static_cast<unsigned long>(focusEventResult),
             static_cast<unsigned long>(stateEventResult));
    recordReason(buffer);
    return false;
  }
  recordReason(
      "validated focus raised provider automation focus-changed plus "
      "HasKeyboardFocus false-to-true notifications for the Sun node; OS "
      "keyboard focus is not observed");
  return true;
}

void MouiUiaBridge::dispose() {
  if (disposing) {
    return;
  }
  engine = NULL;
  root = NULL;
  hwnd = NULL;
  focusedNodeIdLen = 0;
  disposing = true;
  inDispose = true;
  MouiUiaProvider *detached[MOUI_A11Y_MAX_NODES];
  memset(detached, 0, sizeof(detached));
  for (int32_t slot = 0; slot < MOUI_A11Y_MAX_NODES; slot++) {
    detached[slot] = providers[slot];
    providers[slot] = NULL;
  }
  for (int32_t slot = 0; slot < MOUI_A11Y_MAX_NODES; slot++) {
    if (detached[slot] != NULL) {
      detached[slot]->Release();
    }
  }
  inDispose = false;
  maybeDelete();
}

void MouiUiaBridge::providerReleased() {
  providerCount -= 1;
  if (providerCount < 0) {
    providerCount = 0;
  }
  maybeDelete();
}

void MouiUiaBridge::patternReleased() {
  patternCount -= 1;
  if (patternCount < 0) {
    patternCount = 0;
  }
  maybeDelete();
}

void MouiUiaBridge::maybeDelete() {
  if (disposing && !inDispose && providerCount == 0 && patternCount == 0) {
    delete this;
  }
}

static std::vector<MouiUiaBridge *> *moui_uia_bridge_registry(void) {
  static std::vector<MouiUiaBridge *> registry;
  return &registry;
}

static MouiUiaBridge *moui_uia_find_bridge(uint64_t handle) {
  MouiUiaBridge *candidate = reinterpret_cast<MouiUiaBridge *>(uintptr_t(handle));
  std::vector<MouiUiaBridge *> *registry = moui_uia_bridge_registry();
  for (MouiUiaBridge *bridge : *registry) {
    if (bridge == candidate) {
      return bridge;
    }
  }
  return NULL;
}

extern "C" int32_t moui_windows_a11y_native_probe(uint8_t *out, int32_t out_bytes) {
  HMODULE module = LoadLibraryW(L"UIAutomationCore.dll");
  if (module == NULL) {
    char buffer[128];
    snprintf(buffer, sizeof(buffer),
             "runtime unavailable: UIAutomationCore.dll could not be loaded "
             "(Win32 error %lu)",
             static_cast<unsigned long>(GetLastError()));
    moui_uia_write_cstr(out, out_bytes, buffer);
    return 2;
  }
  FreeLibrary(module);
  moui_uia_write_cstr(
      out, out_bytes,
      "system UIAutomationCore.dll is loadable; Windows UIA COM provider shim "
      "compiled; no inspector or screen-reader observation performed");
  return 1;
}

extern "C" uint64_t moui_windows_a11y_native_create(uint64_t engine_handle) {
  MouiA11yEngine *engine = reinterpret_cast<MouiA11yEngine *>(uintptr_t(engine_handle));
  if (engine == NULL) {
    return 0;
  }
  MouiUiaBridge *bridge = new (std::nothrow) MouiUiaBridge(engine);
  if (bridge == NULL) {
    return 0;
  }
  moui_uia_bridge_registry()->push_back(bridge);
  return static_cast<uint64_t>(reinterpret_cast<uintptr_t>(bridge));
}

extern "C" uint64_t moui_windows_a11y_native_root_provider(uint64_t handle) {
  MouiUiaBridge *bridge = moui_uia_find_bridge(handle);
  if (bridge == NULL || bridge->root == NULL) {
    return 0;
  }
  bridge->root->AddRef();
  return static_cast<uint64_t>(reinterpret_cast<uintptr_t>(
      static_cast<IRawElementProviderSimple *>(bridge->root)));
}

extern "C" uint64_t moui_windows_a11y_native_provider_for_node(
    uint64_t handle, const uint8_t *node_id, int32_t node_id_len) {
  MouiUiaBridge *bridge = moui_uia_find_bridge(handle);
  if (bridge == NULL) {
    return 0;
  }
  MouiUiaProvider *provider =
      bridge->providerForId(node_id, node_id_len, true);
  if (provider == NULL) {
    return 0;
  }
  return static_cast<uint64_t>(reinterpret_cast<uintptr_t>(
      static_cast<IRawElementProviderSimple *>(provider)));
}

extern "C" int32_t moui_windows_a11y_native_publish(uint64_t handle) {
  MouiUiaBridge *bridge = moui_uia_find_bridge(handle);
  if (bridge == NULL) {
    return MOUI_A11Y_HOST_REJECTED;
  }
  return bridge->publishSnapshot() ? MOUI_A11Y_OK : MOUI_A11Y_HOST_REJECTED;
}

extern "C" int32_t moui_windows_a11y_native_attach_hwnd(uint64_t handle,
                                                        uint64_t host_hwnd) {
  MouiUiaBridge *bridge = moui_uia_find_bridge(handle);
  if (bridge == NULL) {
    return MOUI_A11Y_HOST_REJECTED;
  }
  HWND hwnd = reinterpret_cast<HWND>(static_cast<uintptr_t>(host_hwnd));
  if (hwnd == NULL || !IsWindow(hwnd)) {
    bridge->recordReason("host HWND attachment rejected: window handle is invalid");
    return MOUI_A11Y_HOST_REJECTED;
  }
  bridge->hwnd = hwnd;
  bridge->recordReason(
      "bounded UIA provider root attached to a host HWND; OS keyboard focus "
      "is not fabricated or observed");
  return MOUI_A11Y_OK;
}

extern "C" int32_t moui_windows_a11y_native_root_ref_count(uint64_t handle) {
  MouiUiaBridge *bridge = moui_uia_find_bridge(handle);
  if (bridge == NULL || bridge->root == NULL) {
    return 0;
  }
  return static_cast<int32_t>(bridge->root->CurrentRefCount());
}

extern "C" int32_t moui_windows_a11y_native_announce(
    uint64_t handle, const uint8_t *node_id, int32_t node_id_len,
    int32_t has_node, const uint8_t *message, int32_t message_len,
    int32_t priority) {
  MouiUiaBridge *bridge = moui_uia_find_bridge(handle);
  if (bridge == NULL) {
    return MOUI_A11Y_HOST_REJECTED;
  }
  if (has_node) {
    if (bridge->engine == NULL ||
        moui_a11y_core_lookup_node(bridge->engine, node_id, node_id_len) < 0) {
      bridge->recordReason("announcement node id is not in the live engine tree");
      return MOUI_A11Y_HOST_REJECTED;
    }
  }
  return bridge->announceMessage(message, message_len, priority)
             ? MOUI_A11Y_OK
             : MOUI_A11Y_HOST_REJECTED;
}

extern "C" int32_t moui_windows_a11y_native_focus(uint64_t handle,
                                                  int32_t revision,
                                                  const uint8_t *node_id,
                                                  int32_t node_id_len) {
  MouiUiaBridge *bridge = moui_uia_find_bridge(handle);
  if (bridge == NULL) {
    return MOUI_A11Y_HOST_REJECTED;
  }
  return bridge->requestFocusForNode(node_id, node_id_len, revision)
             ? MOUI_A11Y_OK
             : MOUI_A11Y_HOST_REJECTED;
}

extern "C" int32_t moui_windows_a11y_native_reason(uint64_t handle,
                                                   uint8_t *out,
                                                   int32_t out_bytes) {
  MouiUiaBridge *bridge = moui_uia_find_bridge(handle);
  if (bridge == NULL) {
    moui_uia_write_cstr(out, out_bytes,
                        "Windows UIA bridge handle is not attached");
    return 0;
  }
  moui_uia_write_cstr(out, out_bytes, bridge->lastReason);
  return 0;
}

extern "C" void moui_windows_a11y_native_dispose(uint64_t handle) {
  MouiUiaBridge *bridge = moui_uia_find_bridge(handle);
  if (bridge == NULL) {
    return;
  }
  std::vector<MouiUiaBridge *> *registry = moui_uia_bridge_registry();
  for (auto iterator = registry->begin(); iterator != registry->end();
       ++iterator) {
    if (*iterator == bridge) {
      registry->erase(iterator);
      break;
    }
  }
  bridge->dispose();
}
