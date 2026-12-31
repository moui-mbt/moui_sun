// Windows in-process UI Automation provider query/invoke round-trip probe.
//
// Compiled by `scripts/accessibility-desktop/build-windows.ps1` against the
// Windows SDK and linked with the checked-in COM shim plus the shared
// deterministic accessibility engine. This probe is an in-process provider
// round trip only: it does not launch a UIA client, inspector, or screen
// reader and does not claim host HWND attachment, OS focus delivery, or
// physical-desktop L3 observation.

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
#include <UIAutomation.h>
#include <UIAutomationCore.h>

#include "../../moui_sun_renderer/accessibility/host_engine/native/accessibility_engine.h"
#include "windows_probe_exports.h"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <cwchar>
#include <exception>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

static const char *kRawReportKind =
    "moui-sun-accessibility-windows-uia-roundtrip-raw";
static const char *kHostFocusRejectedReason =
    "focus request was validated, but this bounded UIA provider has no "
    "attached host HWND and does not fabricate OS keyboard focus";

static const PROPERTYID kNamePropertyId = 30005;
static const PROPERTYID kAutomationIdPropertyId = 30011;
static const PROPERTYID kControlTypePropertyId = 30003;
static const PROPERTYID kBoundingRectanglePropertyId = 30001;
static const PROPERTYID kIsEnabledPropertyId = 30010;
static const PROPERTYID kIsKeyboardFocusablePropertyId = 30009;

static const PATTERNID kInvokePatternId = 10000;
static const PATTERNID kValuePatternId = 10002;
static const PATTERNID kTogglePatternId = 10015;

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
  void reset() {
    if (value != NULL) {
      value->Release();
      value = NULL;
    }
  }

 private:
  T *value;
};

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
  void dispose() {
    if (handle != 0) {
      moui_windows_a11y_native_dispose(handle);
      handle = 0;
    }
  }

 private:
  uint64_t handle;
};

static std::string jsonQuote(const std::string &text) {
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

static std::string jsonBool(bool value) {
  return value ? "true" : "false";
}

static std::string jsonNumber(double value) {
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

static std::string jsonIntArray(const std::vector<int32_t> &items) {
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

static std::string jsonBoundsArray(double x, double y, double width,
                                   double height) {
  std::ostringstream out;
  out << "[" << jsonNumber(x) << "," << jsonNumber(y) << ","
      << jsonNumber(width) << "," << jsonNumber(height) << "]";
  return out.str();
}

static std::string hresultName(HRESULT hr) {
  switch (hr) {
    case S_OK:
      return "S_OK";
    case S_FALSE:
      return "S_FALSE";
    case E_NOINTERFACE:
      return "E_NOINTERFACE";
    case E_POINTER:
      return "E_POINTER";
    case E_INVALIDARG:
      return "E_INVALIDARG";
    case E_OUTOFMEMORY:
      return "E_OUTOFMEMORY";
    case E_FAIL:
      return "E_FAIL";
    case E_NOTIMPL:
      return "E_NOTIMPL";
    default: {
      std::ostringstream out;
      out << "0x" << std::hex << std::uppercase << std::setw(8)
          << std::setfill('0')
          << static_cast<unsigned long>(static_cast<uint32_t>(hr));
      return out.str();
    }
  }
}

static bool wideToUtf8(const wchar_t *text, int length, std::string &out) {
  out.clear();
  if (text == NULL || length <= 0) {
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

static bool bstrToUtf8(BSTR value, std::string &out) {
  if (value == NULL) {
    out.clear();
    return true;
  }
  UINT length = SysStringLen(value);
  return wideToUtf8(value, static_cast<int>(length), out);
}

static std::string bytesToText(const uint8_t *bytes, int32_t length) {
  if (bytes == NULL || length <= 0) {
    return "";
  }
  return std::string(reinterpret_cast<const char *>(bytes),
                     static_cast<size_t>(length));
}

static std::string reasonText(uint64_t bridgeHandle) {
  uint8_t buffer[512] = {0};
  moui_windows_a11y_native_reason(bridgeHandle, buffer,
                                  static_cast<int32_t>(sizeof(buffer)));
  return reinterpret_cast<const char *>(buffer);
}

static bool equalsIgnoreCase(const std::string &left, const std::string &right) {
  if (left.size() != right.size()) {
    return false;
  }
  for (size_t index = 0; index < left.size(); index++) {
    char a = left[index];
    char b = right[index];
    if (a >= 'A' && a <= 'Z') {
      a = static_cast<char>(a - 'A' + 'a');
    }
    if (b >= 'A' && b <= 'Z') {
      b = static_cast<char>(b - 'A' + 'a');
    }
    if (a != b) {
      return false;
    }
  }
  return true;
}

struct BoundsObservation {
  double left;
  double top;
  double width;
  double height;
};

struct ProviderProperties {
  std::string name;
  std::string automationId;
  int32_t controlType;
  bool isEnabled;
  bool isKeyboardFocusable;
  BoundsObservation bounds;
  std::string propertyQueryHr;
  std::string boundingRectangleHr;
};

struct ProviderPropertySet {
  ProviderProperties root;
  ProviderProperties button;
  ProviderProperties toggle;
  ProviderProperties value;
};

struct ExpectedProviderSpec {
  const char *name;
  const char *automationId;
  int32_t controlType;
  double left;
  double top;
  double width;
  double height;
};

static const ExpectedProviderSpec kExpectedRootProvider = {
    "MoUI Sun UIA Probe", "root", 50032, 0, 0, 360, 140};
static const ExpectedProviderSpec kExpectedButtonProvider = {
    "Activate probe", "button.invoke", 50000, 0, 0, 360, 34};
static const ExpectedProviderSpec kExpectedToggleProvider = {
    "Probe toggle", "node.toggle", 50000, 0, 40, 360, 28};
static const ExpectedProviderSpec kExpectedValueProvider = {
    "Probe value", "node.value", 50004, 0, 72, 360, 28};

struct QueryInterfaceObservation {
  std::string rootFragmentRoot;
  std::string rootFragment;
  std::string rootSimple;
  std::string buttonFragmentRoot;
  std::string buttonFragment;
  std::string buttonSimple;
  std::string buttonInvoke;
  std::string toggleToggle;
  std::string valueValue;
};

struct NavigationResult {
  std::string hr;
  bool hasAutomationId;
  std::string automationId;
};

struct FragmentNavigationObservation {
  NavigationResult rootFirstChild;
  NavigationResult buttonNextSibling;
  NavigationResult toggleNextSibling;
  NavigationResult toggleParent;
  NavigationResult buttonFragmentRoot;
  NavigationResult valueFragmentRoot;
  NavigationResult valueNextSibling;
};

struct InvokePatternObservation {
  int32_t patternId;
  bool available;
  bool providerReturned;
  std::string getPatternProviderHr;
  std::string invokeHr;
  bool invoked;
};

struct TogglePatternObservation {
  int32_t patternId;
  bool available;
  bool providerReturned;
  std::string getPatternProviderHr;
  std::string toggleHr;
  bool toggled;
  std::string toggleStateBefore;
  std::string toggleStateAfter;
  std::string getToggleStateBeforeHr;
  std::string getToggleStateAfterHr;
};

struct ValuePatternObservation {
  int32_t patternId;
  bool available;
  bool providerReturned;
  std::string getPatternProviderHr;
  std::string setValueHr;
  bool setValueCalled;
  std::string requestedValue;
  std::string valueBefore;
  std::string valueAfter;
  std::string getValueBeforeHr;
  std::string getValueAfterHr;
};

struct RootUnavailablePatternObservation {
  int32_t patternId;
  bool available;
  bool providerNull;
  std::string getPatternProviderHr;
};

struct PatternObservationSet {
  InvokePatternObservation invoke;
  TogglePatternObservation toggle;
  ValuePatternObservation value;
  RootUnavailablePatternObservation rootInvokeUnavailable;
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
  int32_t countAfterInvoke;
  int32_t countAfterToggle;
  int32_t countAfterValue;
  int32_t countAfter;
  int32_t delta;
  int32_t focusRequestCountBefore;
  int32_t focusRequestCountAfter;
  int32_t focusRequestDelta;
  std::vector<ActionRecordObservation> records;
};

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

struct HostBoundaryObservation {
  bool rootHostRawElementProviderNull;
  std::string rootHostRawElementProviderHr;
  bool buttonHostRawElementProviderNull;
  std::string buttonHostRawElementProviderHr;
  int32_t hostFocusRequestCode;
  bool hostFocusRequestRejected;
  std::string hostFocusRequestReason;
  int32_t focusRequestsEnqueued;
  bool hostHwndAttached;
  bool osFocusDelivered;
};

struct FlagsObservation {
  bool platformAccessibilityRoundtripObserved;
  bool uiaClientObserved;
  bool screenReaderObserved;
  bool inspectorObserved;
  bool hostHwndAttached;
  bool osFocusDelivered;
  bool physicalDesktopL3Observed;
  bool timingClaimed;
  bool gatePassClaimed;
  bool superiorityClaimed;
};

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

struct EnvironmentObservation {
  std::string platform;
  std::string probeProcess;
  uint32_t processId;
  bool providerInProcess;
  bool separateUiaClientProcess;
  bool separateInspectorProcess;
  bool separateScreenReaderProcess;
  bool cleanupComplete;
};

struct ProbeResult {
  std::string status;
  std::string stage;
  std::string reason;
  std::string environmentJson;
  std::string observationJson;
};

static ProbeResult failResult(const std::string &stage,
                              const std::string &detail) {
  ProbeResult result;
  result.status = "failed";
  result.stage = stage;
  result.reason = "FAIL: " + detail;
  return result;
}

static ProbeResult skipResult(const std::string &stage,
                              const std::string &detail) {
  ProbeResult result;
  result.status = "skipped";
  result.stage = stage;
  result.reason = "SKIP: " + detail;
  return result;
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

static const int32_t kRootChildIndices[] = {1, 2, 3};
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

struct ExpectedActionSpec {
  int32_t revision;
  const char *nodeId;
  int32_t action;
  const char *actionName;
  bool hasValue;
  const char *value;
};

static const ExpectedActionSpec kExpectedActions[] = {
    {1, "button.invoke", MOUI_A11Y_ACTION_PRESS, "invoke", false, NULL},
    {1, "node.toggle", MOUI_A11Y_ACTION_TOGGLE, "toggle", false, NULL},
    {1, "node.value", MOUI_A11Y_ACTION_SET_VALUE, "setValue", true,
     "updated"},
};

static std::string queryInterfaceJson(const QueryInterfaceObservation &qi) {
  std::ostringstream out;
  out << "{\"rootFragmentRoot\":" << jsonQuote(qi.rootFragmentRoot)
      << ",\"rootFragment\":" << jsonQuote(qi.rootFragment)
      << ",\"rootSimple\":" << jsonQuote(qi.rootSimple)
      << ",\"buttonFragmentRoot\":" << jsonQuote(qi.buttonFragmentRoot)
      << ",\"buttonFragment\":" << jsonQuote(qi.buttonFragment)
      << ",\"buttonSimple\":" << jsonQuote(qi.buttonSimple)
      << ",\"buttonInvoke\":" << jsonQuote(qi.buttonInvoke)
      << ",\"toggleToggle\":" << jsonQuote(qi.toggleToggle)
      << ",\"valueValue\":" << jsonQuote(qi.valueValue) << "}";
  return out.str();
}

static std::string providerPropertiesJson(const ProviderProperties &properties) {
  std::ostringstream out;
  out << "{\"name\":" << jsonQuote(properties.name)
      << ",\"automationId\":" << jsonQuote(properties.automationId)
      << ",\"controlType\":" << properties.controlType
      << ",\"isEnabled\":" << jsonBool(properties.isEnabled)
      << ",\"isKeyboardFocusable\":"
      << jsonBool(properties.isKeyboardFocusable) << ",\"bounds\":{"
      << "\"left\":" << jsonNumber(properties.bounds.left)
      << ",\"top\":" << jsonNumber(properties.bounds.top)
      << ",\"width\":" << jsonNumber(properties.bounds.width)
      << ",\"height\":" << jsonNumber(properties.bounds.height)
      << "},\"propertyQueryHr\":" << jsonQuote(properties.propertyQueryHr)
      << ",\"boundingRectangleHr\":"
      << jsonQuote(properties.boundingRectangleHr) << "}";
  return out.str();
}

static std::string providerPropertiesJson(const ProviderPropertySet &set) {
  std::ostringstream out;
  out << "{\"root\":" << providerPropertiesJson(set.root)
      << ",\"button\":" << providerPropertiesJson(set.button)
      << ",\"toggle\":" << providerPropertiesJson(set.toggle)
      << ",\"value\":" << providerPropertiesJson(set.value) << "}";
  return out.str();
}

static std::string navigationResultJson(const NavigationResult &result) {
  std::ostringstream out;
  out << "{\"hr\":" << jsonQuote(result.hr) << ",\"automationId\":";
  if (result.hasAutomationId) {
    out << jsonQuote(result.automationId);
  } else {
    out << "null";
  }
  out << "}";
  return out.str();
}

static std::string fragmentNavigationJson(
    const FragmentNavigationObservation &navigation) {
  std::ostringstream out;
  out << "{\"rootFirstChild\":"
      << navigationResultJson(navigation.rootFirstChild)
      << ",\"buttonNextSibling\":"
      << navigationResultJson(navigation.buttonNextSibling)
      << ",\"toggleNextSibling\":"
      << navigationResultJson(navigation.toggleNextSibling)
      << ",\"toggleParent\":" << navigationResultJson(navigation.toggleParent)
      << ",\"buttonFragmentRoot\":"
      << navigationResultJson(navigation.buttonFragmentRoot)
      << ",\"valueFragmentRoot\":"
      << navigationResultJson(navigation.valueFragmentRoot)
      << ",\"valueNextSibling\":"
      << navigationResultJson(navigation.valueNextSibling) << "}";
  return out.str();
}

static std::string patternsJson(const PatternObservationSet &patterns) {
  std::ostringstream out;
  out << "{\"invoke\":{\"patternId\":" << patterns.invoke.patternId
      << ",\"available\":" << jsonBool(patterns.invoke.available)
      << ",\"providerReturned\":" << jsonBool(patterns.invoke.providerReturned)
      << ",\"getPatternProviderHr\":"
      << jsonQuote(patterns.invoke.getPatternProviderHr)
      << ",\"invokeHr\":" << jsonQuote(patterns.invoke.invokeHr)
      << ",\"invoked\":" << jsonBool(patterns.invoke.invoked) << "}"
      << ",\"toggle\":{\"patternId\":" << patterns.toggle.patternId
      << ",\"available\":" << jsonBool(patterns.toggle.available)
      << ",\"providerReturned\":" << jsonBool(patterns.toggle.providerReturned)
      << ",\"getPatternProviderHr\":"
      << jsonQuote(patterns.toggle.getPatternProviderHr)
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
      << ",\"providerReturned\":" << jsonBool(patterns.value.providerReturned)
      << ",\"getPatternProviderHr\":"
      << jsonQuote(patterns.value.getPatternProviderHr)
      << ",\"setValueHr\":" << jsonQuote(patterns.value.setValueHr)
      << ",\"setValueCalled\":" << jsonBool(patterns.value.setValueCalled)
      << ",\"requestedValue\":" << jsonQuote(patterns.value.requestedValue)
      << ",\"valueBefore\":" << jsonQuote(patterns.value.valueBefore)
      << ",\"valueAfter\":" << jsonQuote(patterns.value.valueAfter)
      << ",\"getValueBeforeHr\":"
      << jsonQuote(patterns.value.getValueBeforeHr)
      << ",\"getValueAfterHr\":"
      << jsonQuote(patterns.value.getValueAfterHr) << "}"
      << ",\"rootInvokeUnavailable\":{\"patternId\":"
      << patterns.rootInvokeUnavailable.patternId
      << ",\"available\":" << jsonBool(patterns.rootInvokeUnavailable.available)
      << ",\"providerNull\":"
      << jsonBool(patterns.rootInvokeUnavailable.providerNull)
      << ",\"getPatternProviderHr\":"
      << jsonQuote(patterns.rootInvokeUnavailable.getPatternProviderHr)
      << "}}";
  return out.str();
}

static std::string actionRecordJson(const ActionRecordObservation &record) {
  std::ostringstream out;
  out << "{\"index\":" << record.index << ",\"revision\":" << record.revision
      << ",\"nodeId\":" << jsonQuote(record.nodeId)
      << ",\"action\":" << record.action
      << ",\"actionName\":" << jsonQuote(record.actionName)
      << ",\"hasValue\":" << jsonBool(record.hasValue) << ",\"value\":";
  if (record.hasValue && record.valueIsString) {
    out << jsonQuote(record.value);
  } else {
    out << "null";
  }
  out << "}";
  return out.str();
}

static std::string actionQueueJson(const ActionQueueObservation &queue) {
  std::ostringstream out;
  out << "{\"countBefore\":" << queue.countBefore
      << ",\"countAfterInvoke\":" << queue.countAfterInvoke
      << ",\"countAfterToggle\":" << queue.countAfterToggle
      << ",\"countAfterValue\":" << queue.countAfterValue
      << ",\"countAfter\":" << queue.countAfter << ",\"delta\":" << queue.delta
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

static std::string nodeSnapshotJson(const NodeSnapshot &node) {
  std::ostringstream out;
  out << "{\"index\":" << node.index << ",\"id\":" << jsonQuote(node.id)
      << ",\"roleCode\":" << node.roleCode << ",\"role\":" << jsonQuote(node.role)
      << ",\"parentIndex\":" << node.parentIndex
      << ",\"childIndices\":" << jsonIntArray(node.childIndices)
      << ",\"label\":" << jsonQuote(node.label)
      << ",\"value\":" << jsonQuote(node.value)
      << ",\"bounds\":"
      << jsonBoundsArray(node.x, node.y, node.width, node.height)
      << ",\"stateFlags\":" << node.stateFlags
      << ",\"checked\":" << node.checked << ",\"expanded\":" << node.expanded
      << ",\"actionMask\":" << node.actionMask << "}";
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

static std::string hostBoundaryJson(const HostBoundaryObservation &host) {
  std::ostringstream out;
  out << "{\"rootHostRawElementProviderNull\":"
      << jsonBool(host.rootHostRawElementProviderNull)
      << ",\"rootHostRawElementProviderHr\":"
      << jsonQuote(host.rootHostRawElementProviderHr)
      << ",\"buttonHostRawElementProviderNull\":"
      << jsonBool(host.buttonHostRawElementProviderNull)
      << ",\"buttonHostRawElementProviderHr\":"
      << jsonQuote(host.buttonHostRawElementProviderHr)
      << ",\"hostFocusRequestCode\":" << host.hostFocusRequestCode
      << ",\"hostFocusRequestRejected\":"
      << jsonBool(host.hostFocusRequestRejected)
      << ",\"hostFocusRequestReason\":"
      << jsonQuote(host.hostFocusRequestReason)
      << ",\"focusRequestsEnqueued\":" << host.focusRequestsEnqueued
      << ",\"hostHwndAttached\":" << jsonBool(host.hostHwndAttached)
      << ",\"osFocusDelivered\":" << jsonBool(host.osFocusDelivered) << "}";
  return out.str();
}

static std::string flagsJson(const FlagsObservation &flags) {
  std::ostringstream out;
  out << "{\"platformAccessibilityRoundtripObserved\":"
      << jsonBool(flags.platformAccessibilityRoundtripObserved)
      << ",\"uiaClientObserved\":" << jsonBool(flags.uiaClientObserved)
      << ",\"screenReaderObserved\":" << jsonBool(flags.screenReaderObserved)
      << ",\"inspectorObserved\":" << jsonBool(flags.inspectorObserved)
      << ",\"hostHwndAttached\":" << jsonBool(flags.hostHwndAttached)
      << ",\"osFocusDelivered\":" << jsonBool(flags.osFocusDelivered)
      << ",\"physicalDesktopL3Observed\":"
      << jsonBool(flags.physicalDesktopL3Observed)
      << ",\"timingClaimed\":" << jsonBool(flags.timingClaimed)
      << ",\"gatePassClaimed\":" << jsonBool(flags.gatePassClaimed)
      << ",\"superiorityClaimed\":" << jsonBool(flags.superiorityClaimed)
      << "}";
  return out.str();
}

static std::string environmentJson(const EnvironmentObservation &environment) {
  std::ostringstream out;
  out << "{\"platform\":" << jsonQuote(environment.platform)
      << ",\"probeProcess\":" << jsonQuote(environment.probeProcess)
      << ",\"processId\":" << environment.processId
      << ",\"providerInProcess\":" << jsonBool(environment.providerInProcess)
      << ",\"separateUiaClientProcess\":"
      << jsonBool(environment.separateUiaClientProcess)
      << ",\"separateInspectorProcess\":"
      << jsonBool(environment.separateInspectorProcess)
      << ",\"separateScreenReaderProcess\":"
      << jsonBool(environment.separateScreenReaderProcess)
      << ",\"cleanupComplete\":" << jsonBool(environment.cleanupComplete) << "}";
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
      << ",\"coInitializeExResult\":"
      << jsonQuote(versions.coInitializeExResult) << ",\"oleaut32\":"
      << dllIdentityJson(versions.oleAut32, false) << "}"
      << ",\"uiautomationCore\":"
      << dllIdentityJson(versions.uiautomationCore, true) << "}";
  return out.str();
}

static std::string observationJson(
    const VersionsObservation &versions, const QueryInterfaceObservation &qi,
    const ProviderPropertySet &properties,
    const FragmentNavigationObservation &navigation,
    const PatternObservationSet &patterns,
    const ActionQueueObservation &actionQueue,
    const EngineTreeObservation &engineTree,
    const HostBoundaryObservation &hostBoundary, const FlagsObservation &flags) {
  std::ostringstream out;
  out << "{\"versions\":" << versionsJson(versions)
      << ",\"queryInterface\":" << queryInterfaceJson(qi)
      << ",\"providerProperties\":" << providerPropertiesJson(properties)
      << ",\"fragmentNavigation\":" << fragmentNavigationJson(navigation)
      << ",\"patterns\":" << patternsJson(patterns)
      << ",\"actionQueue\":" << actionQueueJson(actionQueue)
      << ",\"engineTree\":" << engineTreeJson(engineTree)
      << ",\"hostBoundary\":" << hostBoundaryJson(hostBoundary)
      << ",\"flags\":" << flagsJson(flags) << "}";
  return out.str();
}

static const char *kProbeProcessName = "windows-uia-roundtrip-probe.exe";
static const char *kRootNodeId = "root";
static const char *kButtonNodeId = "button.invoke";
static const char *kToggleNodeId = "node.toggle";
static const char *kValueNodeId = "node.value";
static const char *kPassedReason =
    "in-process Windows UIA provider properties, fragment navigation, typed "
    "Invoke/Toggle/Value patterns, and shared-engine action queue observed "
    "through COM providers; portable tree unchanged; no UIA client, "
    "inspector, screen reader, host HWND, OS focus, or physical-desktop L3 "
    "observation claimed";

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

static bool endsWithIgnoreCase(const std::string &text,
                                const std::string &suffix) {
  if (text.size() < suffix.size()) {
    return false;
  }
  return equalsIgnoreCase(text.substr(text.size() - suffix.size()), suffix);
}

static std::string win32ErrorDetail(const char *api, DWORD errorCode) {
  std::ostringstream out;
  out << api << " failed with Win32 error " << static_cast<unsigned long>(errorCode);
  return out.str();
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
    error = win32ErrorDetail("RegQueryValueExW(size)", static_cast<DWORD>(status));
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
    error = win32ErrorDetail("RegQueryValueExW(data)", static_cast<DWORD>(status));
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

static std::string win32ErrorHex(DWORD errorCode) {
  std::ostringstream out;
  out << "0x" << std::hex << std::uppercase << std::setw(8)
      << std::setfill('0') << static_cast<unsigned long>(errorCode);
  return out.str();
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
        formatFourPartVersion(fixed.dwProductVersionMS, fixed.dwProductVersionLS);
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

static bool verifyProbeExecutable(std::string &error) {
  std::wstring widePath;
  std::string processPath;
  if (!moduleFilePathUtf8(NULL, widePath, processPath, error)) {
    return false;
  }
  size_t separator = processPath.find_last_of("\\/");
  std::string basename =
      separator == std::string::npos ? processPath
                                     : processPath.substr(separator + 1);
  if (!equalsIgnoreCase(basename, kProbeProcessName)) {
    error = std::string("probe executable filename ") + basename +
            " does not match " + kProbeProcessName;
    return false;
  }
  return true;
}

static bool initializeEnvironment(EnvironmentObservation &environment,
                                  std::string &error) {
  environment.platform = "windows";
  environment.probeProcess = kProbeProcessName;
  environment.processId = static_cast<uint32_t>(GetCurrentProcessId());
  environment.providerInProcess = true;
  environment.separateUiaClientProcess = false;
  environment.separateInspectorProcess = false;
  environment.separateScreenReaderProcess = false;
  environment.cleanupComplete = false;
  if (environment.processId == 0) {
    error = "GetCurrentProcessId returned 0";
    return false;
  }
  return verifyProbeExecutable(error);
}

template <typename T>
static HRESULT queryInterfaceAs(IUnknown *source, REFIID iid, ComRef<T> &target) {
  return source->QueryInterface(iid, reinterpret_cast<void **>(target.put()));
}

static bool queryProviderString(IRawElementProviderSimple *provider,
                                PROPERTYID propertyId,
                                const char *propertyName,
                                std::string &value, std::string &error) {
  VARIANT result;
  VariantInit(&result);
  HRESULT hr = provider->GetPropertyValue(propertyId, &result);
  if (hr != S_OK) {
    error = std::string("GetPropertyValue(") + propertyName +
            ") returned " + hresultName(hr);
    VariantClear(&result);
    return false;
  }
  if (result.vt != VT_BSTR) {
    error = std::string("GetPropertyValue(") + propertyName +
            ") returned unexpected VARIANT type " +
            std::to_string(static_cast<int>(result.vt));
    VariantClear(&result);
    return false;
  }
  bool converted = bstrToUtf8(result.bstrVal, value);
  VariantClear(&result);
  if (!converted) {
    error = std::string("GetPropertyValue(") + propertyName +
            ") BSTR could not be converted from UTF-16 to UTF-8";
    return false;
  }
  return true;
}

static bool queryProviderInt(IRawElementProviderSimple *provider,
                             PROPERTYID propertyId, const char *propertyName,
                             int32_t &value, std::string &error) {
  VARIANT result;
  VariantInit(&result);
  HRESULT hr = provider->GetPropertyValue(propertyId, &result);
  if (hr != S_OK) {
    error = std::string("GetPropertyValue(") + propertyName +
            ") returned " + hresultName(hr);
    VariantClear(&result);
    return false;
  }
  if (result.vt != VT_I4) {
    error = std::string("GetPropertyValue(") + propertyName +
            ") returned unexpected VARIANT type " +
            std::to_string(static_cast<int>(result.vt));
    VariantClear(&result);
    return false;
  }
  value = static_cast<int32_t>(result.lVal);
  VariantClear(&result);
  return true;
}

static bool queryProviderBool(IRawElementProviderSimple *provider,
                              PROPERTYID propertyId, const char *propertyName,
                              bool &value, std::string &error) {
  VARIANT result;
  VariantInit(&result);
  HRESULT hr = provider->GetPropertyValue(propertyId, &result);
  if (hr != S_OK) {
    error = std::string("GetPropertyValue(") + propertyName +
            ") returned " + hresultName(hr);
    VariantClear(&result);
    return false;
  }
  if (result.vt != VT_BOOL) {
    error = std::string("GetPropertyValue(") + propertyName +
            ") returned unexpected VARIANT type " +
            std::to_string(static_cast<int>(result.vt));
    VariantClear(&result);
    return false;
  }
  value = result.boolVal != VARIANT_FALSE;
  VariantClear(&result);
  return true;
}

static bool boundsApproximatelyEqual(const BoundsObservation &observed,
                                     const ExpectedProviderSpec &expected) {
  const double tolerance = 1e-6;
  return std::fabs(observed.left - expected.left) <= tolerance &&
         std::fabs(observed.top - expected.top) <= tolerance &&
         std::fabs(observed.width - expected.width) <= tolerance &&
         std::fabs(observed.height - expected.height) <= tolerance;
}

static bool queryProviderProperties(IRawElementProviderSimple *provider,
                                    const ExpectedProviderSpec &expected,
                                    ProviderProperties &properties,
                                    std::string &error) {
  properties.propertyQueryHr = "S_OK";
  properties.boundingRectangleHr = "S_OK";
  if (!queryProviderString(provider, kNamePropertyId, "Name",
                           properties.name, error) ||
      !queryProviderString(provider, kAutomationIdPropertyId, "AutomationId",
                           properties.automationId, error) ||
      !queryProviderInt(provider, kControlTypePropertyId, "ControlType",
                        properties.controlType, error) ||
      !queryProviderBool(provider, kIsEnabledPropertyId, "IsEnabled",
                         properties.isEnabled, error) ||
      !queryProviderBool(provider, kIsKeyboardFocusablePropertyId,
                         "IsKeyboardFocusable", properties.isKeyboardFocusable,
                         error)) {
    properties.propertyQueryHr = "failed";
    return false;
  }
  VARIANT boundsVariant;
  VariantInit(&boundsVariant);
  HRESULT boundsHr = provider->GetPropertyValue(kBoundingRectanglePropertyId,
                                               &boundsVariant);
  properties.boundingRectangleHr = hresultName(boundsHr);
  if (boundsHr != S_OK) {
    properties.propertyQueryHr = "failed";
    error = "GetPropertyValue(BoundingRectangle) returned " +
            properties.boundingRectangleHr;
    VariantClear(&boundsVariant);
    return false;
  }
  if (boundsVariant.vt != (VT_R8 | VT_ARRAY) ||
      boundsVariant.parray == NULL) {
    properties.propertyQueryHr = "failed";
    error = "GetPropertyValue(BoundingRectangle) returned unexpected VARIANT "
            "type " +
            std::to_string(static_cast<int>(boundsVariant.vt));
    VariantClear(&boundsVariant);
    return false;
  }
  LONG lowerBound = 0;
  LONG upperBound = -1;
  if (FAILED(SafeArrayGetLBound(boundsVariant.parray, 1, &lowerBound)) ||
      FAILED(SafeArrayGetUBound(boundsVariant.parray, 1, &upperBound)) ||
      lowerBound != 0 || upperBound != 3) {
    properties.propertyQueryHr = "failed";
    error = "GetPropertyValue(BoundingRectangle) did not return a four-element "
            "one-dimensional SAFEARRAY";
    VariantClear(&boundsVariant);
    return false;
  }
  double rectangle[4] = {0.0, 0.0, 0.0, 0.0};
  for (LONG index = 0; index < 4; ++index) {
    HRESULT elementHr =
        SafeArrayGetElement(boundsVariant.parray, &index, &rectangle[index]);
    if (FAILED(elementHr)) {
      properties.propertyQueryHr = "failed";
      error = "GetPropertyValue(BoundingRectangle) SafeArrayGetElement failed "
              "with " +
              hresultName(elementHr);
      VariantClear(&boundsVariant);
      return false;
    }
  }
  VariantClear(&boundsVariant);
  properties.bounds.left = rectangle[0];
  properties.bounds.top = rectangle[1];
  properties.bounds.width = rectangle[2];
  properties.bounds.height = rectangle[3];
  if (!std::isfinite(rectangle[0]) || !std::isfinite(rectangle[1]) ||
      !std::isfinite(rectangle[2]) || !std::isfinite(rectangle[3])) {
    properties.propertyQueryHr = "failed";
    error = "GetPropertyValue(BoundingRectangle) returned non-finite values";
    return false;
  }
  if (properties.name != expected.name ||
      properties.automationId != expected.automationId ||
      properties.controlType != expected.controlType ||
      !properties.isEnabled || !properties.isKeyboardFocusable ||
      !boundsApproximatelyEqual(properties.bounds, expected)) {
    error = "provider properties do not match the deterministic node: name=" +
            jsonQuote(properties.name) + ", automationId=" +
            jsonQuote(properties.automationId) + ", controlType=" +
            std::to_string(properties.controlType) + ", isEnabled=" +
            jsonBool(properties.isEnabled) + ", isKeyboardFocusable=" +
            jsonBool(properties.isKeyboardFocusable) + ", bounds=[" +
            std::to_string(properties.bounds.left) + "," +
            std::to_string(properties.bounds.top) + "," +
            std::to_string(properties.bounds.width) + "," +
            std::to_string(properties.bounds.height) + "]";
    return false;
  }
  return true;
}

static bool automationIdFromSimpleProvider(IRawElementProviderSimple *simple,
                                           NavigationResult &result,
                                           std::string &error) {
  result.hasAutomationId = false;
  result.automationId.clear();
  if (simple == NULL) {
    error = "navigation returned a provider without IRawElementProviderSimple";
    return false;
  }
  VARIANT variant;
  VariantInit(&variant);
  HRESULT hr = simple->GetPropertyValue(kAutomationIdPropertyId, &variant);
  if (hr != S_OK) {
    error = "navigation provider AutomationId query returned " +
            hresultName(hr);
    VariantClear(&variant);
    return false;
  }
  if (variant.vt == VT_NULL || variant.vt == VT_EMPTY) {
    result.hasAutomationId = false;
    VariantClear(&variant);
    return true;
  }
  if (variant.vt != VT_BSTR) {
    error = "navigation provider AutomationId returned unexpected VARIANT "
            "type " +
            std::to_string(static_cast<int>(variant.vt));
    VariantClear(&variant);
    return false;
  }
  result.automationId.clear();
  bool isString = variant.vt == VT_BSTR;
  bool converted = bstrToUtf8(variant.bstrVal, result.automationId);
  VariantClear(&variant);
  if (!converted) {
    error = "navigation provider AutomationId BSTR could not be converted";
    return false;
  }
  result.hasAutomationId = isString;
  return true;
}

static bool navigateFragment(IRawElementProviderFragment *fragment,
                             NavigateDirection direction,
                             const char *directionName,
                             NavigationResult &result, std::string &error) {
  result.hr = "S_OK";
  result.hasAutomationId = false;
  result.automationId.clear();
  ComRef<IRawElementProviderFragment> target;
  HRESULT hr = fragment->Navigate(direction, target.put());
  result.hr = hresultName(hr);
  if (hr != S_OK) {
    error = std::string("Navigate(") + directionName + ") returned " + result.hr;
    return false;
  }
  if (target.get() == NULL) {
    return true;
  }
  ComRef<IRawElementProviderSimple> simple;
  HRESULT queryHr = queryInterfaceAs(target.get(), IID_IRawElementProviderSimple,
                                     simple);
  if (queryHr != S_OK || simple.get() == NULL) {
    error = std::string("Navigate(") + directionName +
            ") target QueryInterface(IRawElementProviderSimple) returned " +
            hresultName(queryHr);
    return false;
  }
  return automationIdFromSimpleProvider(simple.get(), result, error);
}

static bool fragmentRootNavigation(IRawElementProviderFragment *fragment,
                                   const char *directionName,
                                   NavigationResult &result,
                                   std::string &error) {
  result.hr = "S_OK";
  result.hasAutomationId = false;
  result.automationId.clear();
  ComRef<IRawElementProviderFragmentRoot> root;
  HRESULT hr = fragment->get_FragmentRoot(root.put());
  result.hr = hresultName(hr);
  if (hr != S_OK) {
    error = std::string("get_FragmentRoot(") + directionName +
            ") returned " + result.hr;
    return false;
  }
  if (root.get() == NULL) {
    error = std::string("get_FragmentRoot(") + directionName +
            ") returned a null root with S_OK";
    return false;
  }
  ComRef<IRawElementProviderSimple> simple;
  HRESULT queryHr = queryInterfaceAs(root.get(), IID_IRawElementProviderSimple,
                                     simple);
  if (queryHr != S_OK || simple.get() == NULL) {
    error = std::string("get_FragmentRoot(") + directionName +
            ") QueryInterface(IRawElementProviderSimple) returned " +
            hresultName(queryHr);
    return false;
  }
  return automationIdFromSimpleProvider(simple.get(), result, error);
}

static std::string toggleStateName(ToggleState state) {
  switch (state) {
    case ToggleState_On:
      return "On";
    case ToggleState_Off:
      return "Off";
    case ToggleState_Indeterminate:
      return "Indeterminate";
    default:
      return "Invalid";
  }
}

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
  const char *expectedValue =
      expected.hasValue ? expected.value : NULL;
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
        engine, id, idLen, node.roleCode, label, labelLen, description, 0, value,
        valueLen, node.x, node.y, node.width, node.height, node.stateFlags,
        node.checked, node.expanded, MOUI_A11Y_LIVE_OFF, node.actionMask,
        node.parentIndex);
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

static std::string queryInterfaceResult(IUnknown *source, REFIID iid) {
  ComRef<IUnknown> target;
  HRESULT hr =
      source->QueryInterface(iid, reinterpret_cast<void **>(target.put()));
  return hresultName(hr);
}

static bool expectQueryInterface(IUnknown *source, REFIID iid,
                                 const char *label,
                                 const std::string &expected,
                                 std::string &observed,
                                 std::string &error) {
  observed = queryInterfaceResult(source, iid);
  if (observed != expected) {
    error = std::string(label) + " QueryInterface returned " + observed +
            ", expected " + expected;
    return false;
  }
  return true;
}

static bool queryFragmentInterface(IRawElementProviderSimple *provider,
                                   REFIID iid, ComRef<IRawElementProviderFragment>
                                           &fragment,
                                   std::string &error) {
  HRESULT hr = provider->QueryInterface(
      iid, reinterpret_cast<void **>(fragment.put()));
  if (hr != S_OK || fragment.get() == NULL) {
    error = std::string("provider QueryInterface(IRawElementProviderFragment) "
                        "returned ") +
            hresultName(hr);
    return false;
  }
  return true;
}

template <typename T>
static bool acquirePatternProvider(IRawElementProviderSimple *provider,
                                   PATTERNID patternId,
                                   const char *patternName, REFIID targetIid,
                                   ComRef<T> &pattern,
                                   std::string &getPatternProviderHr,
                                   bool &providerReturned,
                                   std::string &error) {
  IUnknown *rawPattern = NULL;
  HRESULT getResult = provider->GetPatternProvider(patternId, &rawPattern);
  getPatternProviderHr = hresultName(getResult);
  providerReturned = rawPattern != NULL;
  ComRef<IUnknown> rawGuard;
  rawGuard.attach(rawPattern);
  if (getResult != S_OK) {
    error = std::string("GetPatternProvider(") + patternName +
            ") returned " + getPatternProviderHr;
    return false;
  }
  if (!providerReturned) {
    error = std::string("GetPatternProvider(") + patternName +
            ") returned S_OK with a null pattern provider";
    return false;
  }
  HRESULT queryHr = rawGuard.get()->QueryInterface(
      targetIid, reinterpret_cast<void **>(pattern.put()));
  if (queryHr != S_OK || pattern.get() == NULL) {
    error = std::string("GetPatternProvider(") + patternName +
            ") returned an object whose typed QueryInterface returned " +
            hresultName(queryHr);
    return false;
  }
  return true;
}

static bool readToggleState(IToggleProvider *provider, const char *label,
                            std::string &stateName, std::string &hrName,
                            std::string &error) {
  ToggleState state = ToggleState_Indeterminate;
  HRESULT hr = provider->get_ToggleState(&state);
  hrName = hresultName(hr);
  if (hr != S_OK) {
    error = std::string(label) + " get_ToggleState returned " + hrName;
    return false;
  }
  stateName = toggleStateName(state);
  if (stateName == "Invalid") {
    error = std::string(label) +
            " get_ToggleState returned an unrecognized ToggleState value";
    return false;
  }
  return true;
}

static bool readValue(IValueProvider *provider, const char *label,
                      std::string &value, std::string &hrName,
                      std::string &error) {
  BSTR rawValue = NULL;
  HRESULT hr = provider->get_Value(&rawValue);
  hrName = hresultName(hr);
  if (hr != S_OK) {
    if (rawValue != NULL) {
      SysFreeString(rawValue);
    }
    error = std::string(label) + " get_Value returned " + hrName;
    return false;
  }
  bool converted = bstrToUtf8(rawValue, value);
  SysFreeString(rawValue);
  if (!converted) {
    error = std::string(label) +
            " get_Value BSTR could not be converted from UTF-16 to UTF-8";
    return false;
  }
  return true;
}

static bool queryHostRawElementProvider(IRawElementProviderSimple *provider,
                                        const char *label, bool &isNull,
                                        std::string &hrName,
                                        std::string &error) {
  IRawElementProviderSimple *raw = NULL;
  HRESULT hr = provider->get_HostRawElementProvider(&raw);
  hrName = hresultName(hr);
  isNull = raw == NULL;
  if (raw != NULL) {
    raw->Release();
  }
  if (hr != S_OK) {
    error = std::string(label) +
            " get_HostRawElementProvider returned " + hrName;
    return false;
  }
  if (!isNull) {
    error = std::string(label) +
            " get_HostRawElementProvider returned a non-null provider; host "
            "HWND attachment must not be fabricated";
    return false;
  }
  return true;
}

static bool expectNavigationResult(const NavigationResult &result,
                                   const char *expectedAutomationId,
                                   const char *label, std::string &error) {
  if (result.hr != "S_OK") {
    error = std::string("fragment navigation ") + label +
            " returned " + result.hr;
    return false;
  }
  if (expectedAutomationId == NULL) {
    if (result.hasAutomationId || result.automationId != "") {
      error = std::string("fragment navigation ") + label +
              " unexpectedly returned automationId " +
              jsonQuote(result.automationId);
      return false;
    }
    return true;
  }
  if (!result.hasAutomationId || result.automationId != expectedAutomationId) {
    error = std::string("fragment navigation ") + label +
            " returned automationId " +
            (result.hasAutomationId ? jsonQuote(result.automationId) : "null") +
            ", expected " + jsonQuote(expectedAutomationId);
    return false;
  }
  return true;
}

static ProbeResult runProbe() {
  EnvironmentObservation environment = {};
  VersionsObservation versions = {};
  std::string error;
  if (!initializeEnvironment(environment, error)) {
    return failResult("tooling", error);
  }
  if (!collectWindowsVersion(versions, error)) {
    return failResult("windows-identity", error);
  }

  ComGuard com;
  DWORD oleError = 0;
  ModuleRef oleModule(loadRuntimeModule(L"OleAut32.dll", oleError));
  if (oleModule.get() == NULL) {
    std::string detail = "OleAut32.dll could not be loaded (Win32 error " +
                         win32ErrorHex(oleError) + ")";
    if (isMissingModuleError(oleError)) {
      return skipResult(
          "com-runtime",
          detail + "; the Windows COM automation runtime is unavailable on "
                   "this host");
    }
    return failResult("com-runtime", detail);
  }

  HRESULT coHr = CoInitializeEx(NULL, COINIT_APARTMENTTHREADED);
  if (coHr != S_OK && coHr != S_FALSE) {
    return failResult(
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
      return skipResult(
          "uia-runtime",
          detail + "; the Windows UI Automation runtime is unavailable on "
                   "this host");
    }
    return failResult("uia-runtime", detail);
  }

  if (!fillDllIdentity(oleModule.get(), "OleAut32.dll", false,
                       versions.oleAut32, error)) {
    return failResult("versions", "OleAut32.dll identity failed: " + error);
  }
  if (!fillDllIdentity(uiaModule.get(), "UIAutomationCore.dll", true,
                       versions.uiautomationCore, error)) {
    return failResult("versions",
                      "UIAutomationCore.dll identity failed: " + error);
  }

  MouiA11yEngine *engine =
      moui_a11y_core_create(MOUI_A11Y_PLATFORM_WINDOWS);
  EngineGuard engineGuard(engine);
  if (!seedDeterministicEngine(engine, error)) {
    return failResult("engine", error);
  }

  uint64_t bridgeHandle = moui_windows_a11y_native_create(
      static_cast<uint64_t>(reinterpret_cast<uintptr_t>(engine)));
  BridgeGuard bridge(bridgeHandle);
  if (bridgeHandle == 0) {
    return failResult("bridge", "moui_windows_a11y_native_create returned 0");
  }
  int32_t publishStatus = moui_windows_a11y_native_publish(bridge.get());
  if (publishStatus != MOUI_A11Y_OK) {
    return failResult(
        "publish",
        "moui_windows_a11y_native_publish returned status " +
            std::to_string(publishStatus) + " with reason " +
            jsonQuote(reasonText(bridge.get())));
  }

  QueryInterfaceObservation queryInterface = {};
  ProviderPropertySet properties = {};
  FragmentNavigationObservation navigation = {};
  PatternObservationSet patterns = {};
  ActionQueueObservation actionQueue = {};
  EngineTreeObservation engineTree = {};
  HostBoundaryObservation hostBoundary = {};
  FlagsObservation flags = {};

  {
    TreeSnapshot snapshotBefore;
    if (!snapshotTree(engine, snapshotBefore, error) ||
        !nodeSnapshotsMatchExpected(snapshotBefore, error)) {
      return failResult("engine-tree", error);
    }
    engineTree.revisionBefore = snapshotBefore.revision;
    engineTree.publishCountBefore = snapshotBefore.publishCount;
    engineTree.nodeCountBefore = snapshotBefore.nodeCount;
    engineTree.before = snapshotBefore.nodes;

    const uint64_t rootHandle =
        moui_windows_a11y_native_root_provider(bridge.get());
    const uint64_t buttonHandle = moui_windows_a11y_native_provider_for_node(
        bridge.get(), reinterpret_cast<const uint8_t *>(kButtonNodeId),
        static_cast<int32_t>(strlen(kButtonNodeId)));
    const uint64_t toggleHandle = moui_windows_a11y_native_provider_for_node(
        bridge.get(), reinterpret_cast<const uint8_t *>(kToggleNodeId),
        static_cast<int32_t>(strlen(kToggleNodeId)));
    const uint64_t valueHandle = moui_windows_a11y_native_provider_for_node(
        bridge.get(), reinterpret_cast<const uint8_t *>(kValueNodeId),
        static_cast<int32_t>(strlen(kValueNodeId)));
    if (rootHandle == 0 || buttonHandle == 0 || toggleHandle == 0 ||
        valueHandle == 0) {
      return failResult(
          "bridge",
          "published UIA provider handles were zero (root=" +
              std::to_string(rootHandle) + ", button=" +
              std::to_string(buttonHandle) + ", toggle=" +
              std::to_string(toggleHandle) + ", value=" +
              std::to_string(valueHandle) + ")");
    }

    ComRef<IRawElementProviderSimple> rootProvider;
    rootProvider.attach(reinterpret_cast<IRawElementProviderSimple *>(
        static_cast<uintptr_t>(rootHandle)));
    ComRef<IRawElementProviderSimple> buttonProvider;
    buttonProvider.attach(reinterpret_cast<IRawElementProviderSimple *>(
        static_cast<uintptr_t>(buttonHandle)));
    ComRef<IRawElementProviderSimple> toggleProvider;
    toggleProvider.attach(reinterpret_cast<IRawElementProviderSimple *>(
        static_cast<uintptr_t>(toggleHandle)));
    ComRef<IRawElementProviderSimple> valueProvider;
    valueProvider.attach(reinterpret_cast<IRawElementProviderSimple *>(
        static_cast<uintptr_t>(valueHandle)));

    IUnknown *rootUnknown = static_cast<IUnknown *>(rootProvider.get());
    IUnknown *buttonUnknown = static_cast<IUnknown *>(buttonProvider.get());
    IUnknown *toggleUnknown = static_cast<IUnknown *>(toggleProvider.get());
    IUnknown *valueUnknown = static_cast<IUnknown *>(valueProvider.get());

    if (!expectQueryInterface(rootUnknown, IID_IRawElementProviderFragmentRoot,
                              "root provider fragment root", "S_OK",
                              queryInterface.rootFragmentRoot, error) ||
        !expectQueryInterface(rootUnknown, IID_IRawElementProviderFragment,
                              "root provider fragment", "S_OK",
                              queryInterface.rootFragment, error) ||
        !expectQueryInterface(rootUnknown, IID_IRawElementProviderSimple,
                              "root provider simple", "S_OK",
                              queryInterface.rootSimple, error) ||
        !expectQueryInterface(buttonUnknown, IID_IRawElementProviderFragmentRoot,
                              "button provider fragment root",
                              "E_NOINTERFACE", queryInterface.buttonFragmentRoot,
                              error) ||
        !expectQueryInterface(buttonUnknown, IID_IRawElementProviderFragment,
                              "button provider fragment", "S_OK",
                              queryInterface.buttonFragment, error) ||
        !expectQueryInterface(buttonUnknown, IID_IRawElementProviderSimple,
                              "button provider simple", "S_OK",
                              queryInterface.buttonSimple, error) ||
        !expectQueryInterface(buttonUnknown, IID_IInvokeProvider,
                              "button provider invoke", "S_OK",
                              queryInterface.buttonInvoke, error) ||
        !expectQueryInterface(toggleUnknown, IID_IToggleProvider,
                              "toggle provider toggle", "S_OK",
                              queryInterface.toggleToggle, error) ||
        !expectQueryInterface(valueUnknown, IID_IValueProvider,
                              "value provider value", "S_OK",
                              queryInterface.valueValue, error)) {
      return failResult("query-interface", error);
    }

    if (!queryProviderProperties(rootProvider.get(), kExpectedRootProvider,
                                 properties.root, error) ||
        !queryProviderProperties(buttonProvider.get(), kExpectedButtonProvider,
                                 properties.button, error) ||
        !queryProviderProperties(toggleProvider.get(),
                                 kExpectedToggleProvider, properties.toggle,
                                 error) ||
        !queryProviderProperties(valueProvider.get(), kExpectedValueProvider,
                                 properties.value, error)) {
      return failResult("provider-properties", error);
    }

    ComRef<IRawElementProviderFragment> rootFragment;
    ComRef<IRawElementProviderFragment> buttonFragment;
    ComRef<IRawElementProviderFragment> toggleFragment;
    ComRef<IRawElementProviderFragment> valueFragment;
    if (!queryFragmentInterface(rootProvider.get(),
                                IID_IRawElementProviderFragment, rootFragment,
                                error) ||
        !queryFragmentInterface(buttonProvider.get(),
                                IID_IRawElementProviderFragment, buttonFragment,
                                error) ||
        !queryFragmentInterface(toggleProvider.get(),
                                IID_IRawElementProviderFragment, toggleFragment,
                                error) ||
        !queryFragmentInterface(valueProvider.get(),
                                IID_IRawElementProviderFragment, valueFragment,
                                error)) {
      return failResult("fragment-navigation", error);
    }

    if (!navigateFragment(rootFragment.get(), NavigateDirection_FirstChild,
                          "FirstChild", navigation.rootFirstChild, error) ||
        !navigateFragment(buttonFragment.get(),
                          NavigateDirection_NextSibling, "NextSibling",
                          navigation.buttonNextSibling, error) ||
        !navigateFragment(toggleFragment.get(),
                          NavigateDirection_NextSibling, "NextSibling",
                          navigation.toggleNextSibling, error) ||
        !navigateFragment(toggleFragment.get(), NavigateDirection_Parent,
                          "Parent", navigation.toggleParent, error) ||
        !fragmentRootNavigation(buttonFragment.get(), "buttonFragmentRoot",
                                navigation.buttonFragmentRoot, error) ||
        !fragmentRootNavigation(valueFragment.get(), "valueFragmentRoot",
                                navigation.valueFragmentRoot, error) ||
        !navigateFragment(valueFragment.get(),
                          NavigateDirection_NextSibling, "NextSibling",
                          navigation.valueNextSibling, error)) {
      return failResult("fragment-navigation", error);
    }
    if (!expectNavigationResult(navigation.rootFirstChild, kButtonNodeId,
                                "rootFirstChild", error) ||
        !expectNavigationResult(navigation.buttonNextSibling, kToggleNodeId,
                                "buttonNextSibling", error) ||
        !expectNavigationResult(navigation.toggleNextSibling, kValueNodeId,
                                "toggleNextSibling", error) ||
        !expectNavigationResult(navigation.toggleParent, kRootNodeId,
                                "toggleParent", error) ||
        !expectNavigationResult(navigation.buttonFragmentRoot, kRootNodeId,
                                "buttonFragmentRoot", error) ||
        !expectNavigationResult(navigation.valueFragmentRoot, kRootNodeId,
                                "valueFragmentRoot", error) ||
        !expectNavigationResult(navigation.valueNextSibling, NULL,
                                "valueNextSibling", error)) {
      return failResult("fragment-navigation", error);
    }

    actionQueue.countBefore = moui_a11y_core_action_request_count(engine);
    actionQueue.focusRequestCountBefore =
        moui_a11y_core_focus_request_count(engine);
    if (actionQueue.countBefore != 0 ||
        actionQueue.focusRequestCountBefore != 0) {
      return failResult(
          "action-queue",
          "shared engine queue was not empty before pattern calls "
          "(actions=" +
              std::to_string(actionQueue.countBefore) + ", focus=" +
              std::to_string(actionQueue.focusRequestCountBefore) + ")");
    }

    patterns.invoke.patternId = kInvokePatternId;
    patterns.invoke.available = true;
    bool invokeProviderReturned = false;
    ComRef<IInvokeProvider> invokeProvider;
    if (!acquirePatternProvider(
            buttonProvider.get(), kInvokePatternId, "InvokePatternId",
            IID_IInvokeProvider, invokeProvider,
            patterns.invoke.getPatternProviderHr, invokeProviderReturned,
            error)) {
      return failResult("patterns", error);
    }
    patterns.invoke.providerReturned = invokeProviderReturned;
    HRESULT invokeHr = invokeProvider.get()->Invoke();
    patterns.invoke.invokeHr = hresultName(invokeHr);
    patterns.invoke.invoked = invokeHr == S_OK;
    actionQueue.countAfterInvoke =
        moui_a11y_core_action_request_count(engine);
    if (!patterns.invoke.invoked || actionQueue.countAfterInvoke != 1) {
      return failResult(
          "invoke",
          "IInvokeProvider::Invoke returned " + patterns.invoke.invokeHr +
              " and shared engine action count was " +
              std::to_string(actionQueue.countAfterInvoke) + ", expected 1");
    }

    patterns.rootInvokeUnavailable.patternId = kInvokePatternId;
    IUnknown *rootInvokeUnknown = NULL;
    HRESULT rootInvokeGetHr = rootProvider.get()->GetPatternProvider(
        kInvokePatternId, &rootInvokeUnknown);
    patterns.rootInvokeUnavailable.getPatternProviderHr =
        hresultName(rootInvokeGetHr);
    patterns.rootInvokeUnavailable.available = rootInvokeUnknown != NULL;
    patterns.rootInvokeUnavailable.providerNull = rootInvokeUnknown == NULL;
    if (rootInvokeUnknown != NULL) {
      rootInvokeUnknown->Release();
    }
    if (rootInvokeGetHr != S_OK || rootInvokeUnknown != NULL ||
        patterns.rootInvokeUnavailable.available) {
      return failResult(
          "patterns",
          "root provider GetPatternProvider(InvokePatternId) did not return "
          "S_OK with null; hr=" +
              patterns.rootInvokeUnavailable.getPatternProviderHr +
              ", available=" +
              jsonBool(patterns.rootInvokeUnavailable.available));
    }

    patterns.toggle.patternId = kTogglePatternId;
    patterns.toggle.available = true;
    bool toggleProviderReturned = false;
    ComRef<IToggleProvider> togglePattern;
    if (!acquirePatternProvider(
            toggleProvider.get(), kTogglePatternId, "TogglePatternId",
            IID_IToggleProvider, togglePattern,
            patterns.toggle.getPatternProviderHr, toggleProviderReturned,
            error)) {
      return failResult("patterns", error);
    }
    patterns.toggle.providerReturned = toggleProviderReturned;
    if (!readToggleState(togglePattern.get(), "before Toggle",
                         patterns.toggle.toggleStateBefore,
                         patterns.toggle.getToggleStateBeforeHr, error)) {
      return failResult("patterns", error);
    }
    HRESULT toggleHr = togglePattern.get()->Toggle();
    patterns.toggle.toggleHr = hresultName(toggleHr);
    patterns.toggle.toggled = toggleHr == S_OK;
    actionQueue.countAfterToggle =
        moui_a11y_core_action_request_count(engine);
    if (!readToggleState(togglePattern.get(), "after Toggle",
                         patterns.toggle.toggleStateAfter,
                         patterns.toggle.getToggleStateAfterHr, error)) {
      return failResult("patterns", error);
    }
    if (!patterns.toggle.toggled || actionQueue.countAfterToggle != 2 ||
        patterns.toggle.toggleStateBefore != "Off" ||
        patterns.toggle.toggleStateAfter != "Off") {
      return failResult(
          "toggle",
          "IToggleProvider::Toggle returned " + patterns.toggle.toggleHr +
              " with action count " +
              std::to_string(actionQueue.countAfterToggle) +
              ", stateBefore=" + jsonQuote(patterns.toggle.toggleStateBefore) +
              ", stateAfter=" + jsonQuote(patterns.toggle.toggleStateAfter));
    }

    patterns.value.patternId = kValuePatternId;
    patterns.value.available = true;
    bool valueProviderReturned = false;
    ComRef<IValueProvider> valuePattern;
    if (!acquirePatternProvider(
            valueProvider.get(), kValuePatternId, "ValuePatternId",
            IID_IValueProvider, valuePattern,
            patterns.value.getPatternProviderHr, valueProviderReturned,
            error)) {
      return failResult("patterns", error);
    }
    patterns.value.providerReturned = valueProviderReturned;
    if (!readValue(valuePattern.get(), "before SetValue",
                   patterns.value.valueBefore,
                   patterns.value.getValueBeforeHr, error)) {
      return failResult("patterns", error);
    }
    patterns.value.requestedValue = "updated";
    HRESULT setValueHr = valuePattern.get()->SetValue(L"updated");
    patterns.value.setValueHr = hresultName(setValueHr);
    patterns.value.setValueCalled = setValueHr == S_OK;
    actionQueue.countAfterValue =
        moui_a11y_core_action_request_count(engine);
    if (!readValue(valuePattern.get(), "after SetValue",
                   patterns.value.valueAfter, patterns.value.getValueAfterHr,
                   error)) {
      return failResult("patterns", error);
    }
    if (!patterns.value.setValueCalled ||
        actionQueue.countAfterValue != 3 ||
        patterns.value.valueBefore != "initial" ||
        patterns.value.valueAfter != "initial") {
      return failResult(
          "value",
          "IValueProvider::SetValue returned " + patterns.value.setValueHr +
              " with action count " +
              std::to_string(actionQueue.countAfterValue) +
              ", valueBefore=" + jsonQuote(patterns.value.valueBefore) +
              ", valueAfter=" + jsonQuote(patterns.value.valueAfter));
    }

    actionQueue.countAfter = moui_a11y_core_action_request_count(engine);
    actionQueue.delta = actionQueue.countAfter - actionQueue.countBefore;
    if (actionQueue.countAfter != 3 || actionQueue.delta != 3) {
      return failResult(
          "action-queue",
          "shared engine action queue final count/delta was " +
              std::to_string(actionQueue.countAfter) + "/" +
              std::to_string(actionQueue.delta) + ", expected 3/3");
    }
    for (size_t index = 0; index < sizeof(kExpectedActions) /
                                      sizeof(kExpectedActions[0]);
         index++) {
      ActionRecordObservation record;
      if (!readActionRecord(engine, static_cast<int32_t>(index), record,
                            error) ||
          !validateActionRecord(record, kExpectedActions[index], error)) {
        return failResult("action-queue", error);
      }
      actionQueue.records.push_back(record);
    }

    TreeSnapshot snapshotAfter;
    if (!snapshotTree(engine, snapshotAfter, error) ||
        !nodeSnapshotsMatchExpected(snapshotAfter, error)) {
      return failResult("engine-tree", error);
    }
    engineTree.revisionAfter = snapshotAfter.revision;
    engineTree.publishCountAfter = snapshotAfter.publishCount;
    engineTree.nodeCountAfter = snapshotAfter.nodeCount;
    engineTree.after = snapshotAfter.nodes;
    engineTree.unchanged = treeSnapshotsEqual(snapshotBefore, snapshotAfter);
    if (!engineTree.unchanged) {
      return failResult(
          "engine-tree",
          "portable shared engine tree mutated after provider pattern actions");
    }

    if (!queryHostRawElementProvider(
            rootProvider.get(), "root",
            hostBoundary.rootHostRawElementProviderNull,
            hostBoundary.rootHostRawElementProviderHr, error) ||
        !queryHostRawElementProvider(
            buttonProvider.get(), "button",
            hostBoundary.buttonHostRawElementProviderNull,
            hostBoundary.buttonHostRawElementProviderHr, error)) {
      return failResult("host-boundary", error);
    }
    hostBoundary.hostFocusRequestCode = moui_windows_a11y_native_focus(
        bridge.get(), moui_a11y_core_live_revision(engine),
        reinterpret_cast<const uint8_t *>(kButtonNodeId),
        static_cast<int32_t>(strlen(kButtonNodeId)));
    hostBoundary.hostFocusRequestReason = reasonText(bridge.get());
    hostBoundary.hostFocusRequestRejected =
        hostBoundary.hostFocusRequestCode == MOUI_A11Y_HOST_REJECTED &&
        hostBoundary.hostFocusRequestReason == kHostFocusRejectedReason;
    actionQueue.focusRequestCountAfter =
        moui_a11y_core_focus_request_count(engine);
    actionQueue.focusRequestDelta =
        actionQueue.focusRequestCountAfter -
        actionQueue.focusRequestCountBefore;
    hostBoundary.focusRequestsEnqueued = actionQueue.focusRequestDelta;
    hostBoundary.hostHwndAttached = false;
    hostBoundary.osFocusDelivered = false;
    if (!hostBoundary.hostFocusRequestRejected ||
        hostBoundary.hostFocusRequestCode != MOUI_A11Y_HOST_REJECTED ||
        hostBoundary.hostFocusRequestReason != kHostFocusRejectedReason ||
        hostBoundary.focusRequestsEnqueued != 0 ||
        hostBoundary.hostHwndAttached || hostBoundary.osFocusDelivered) {
      return failResult(
          "host-boundary",
          "bounded host focus rejection did not match: code=" +
              std::to_string(hostBoundary.hostFocusRequestCode) +
              ", rejected=" +
              jsonBool(hostBoundary.hostFocusRequestRejected) +
              ", reason=" + jsonQuote(hostBoundary.hostFocusRequestReason) +
              ", focusRequestsEnqueued=" +
              std::to_string(hostBoundary.focusRequestsEnqueued));
    }

    flags.platformAccessibilityRoundtripObserved = true;
    flags.uiaClientObserved = false;
    flags.screenReaderObserved = false;
    flags.inspectorObserved = false;
    flags.hostHwndAttached = false;
    flags.osFocusDelivered = false;
    flags.physicalDesktopL3Observed = false;
    flags.timingClaimed = false;
    flags.gatePassClaimed = false;
    flags.superiorityClaimed = false;
  }

  uint64_t disposedHandle = bridge.get();
  bridge.dispose();
  if (reasonText(disposedHandle) !=
      "Windows UIA bridge handle is not attached") {
    return failResult(
        "cleanup",
        "moui_windows_a11y_native_dispose did not detach the bridge handle");
  }
  engineGuard.dispose();
  oleModule.reset();
  uiaModule.reset();
  com.uninitialize();
  environment.cleanupComplete = true;

  ProbeResult result;
  result.status = "passed";
  result.reason = kPassedReason;
  result.environmentJson = environmentJson(environment);
  result.observationJson = observationJson(
      versions, queryInterface, properties, navigation, patterns, actionQueue,
      engineTree, hostBoundary, flags);
  return result;
}

static std::string rawReportJson(const ProbeResult &result) {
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
  out << ",\"reason\":" << jsonQuote(result.reason) << ",\"environment\":";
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

int main(int argc, char **argv) {
  bool hasRunId = false;
  std::string runId;
  if (argc == 3 && strcmp(argv[1], "--run-id") == 0) {
    hasRunId = true;
    runId = argv[2];
  }
  if (!hasRunId || (runId != "run-1" && runId != "run-2")) {
    ProbeResult invalid =
        failResult("invocation",
                   "expected --run-id run-1 or --run-id run-2");
    std::cout << rawReportJson(invalid);
    return 1;
  }
  ProbeResult result;
  try {
    result = runProbe();
  } catch (const std::exception &exception) {
    result = failResult(
        "exception",
        std::string("probe exception: ") + exception.what());
  } catch (...) {
    result = failResult("exception", "probe threw a non-standard exception");
  }
  std::cout << rawReportJson(result);
  return result.status == "failed" ? 1 : 0;
}
