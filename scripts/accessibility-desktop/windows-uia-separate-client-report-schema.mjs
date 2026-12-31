import {
  ACTION_QUEUE_EXPECTED as LEGACY_ACTION_QUEUE_EXPECTED,
  EXPECTED_TREE_NODES as LEGACY_EXPECTED_TREE_NODES,
  canonicalJson,
  fnv1a64Text,
} from "./windows-uia-report-schema.mjs";

export const REPORT_SCHEMA_VERSION = 1;
export const REPORT_KIND =
  "moui-sun-accessibility-windows-uia-separate-client-roundtrip";
export const RAW_REPORT_KIND =
  "moui-sun-accessibility-windows-uia-separate-client-roundtrip-raw";
export const RAW_REPORT_KEYS = Object.freeze([
  "schemaVersion",
  "kind",
  "probeCode",
  "status",
  "stage",
  "reason",
  "enumerationAttempted",
  "environment",
  "observation",
]);
export const RAW_PROBE_CODES = Object.freeze({
  passed: 1,
  skipped: 2,
  failed: 3,
});
export const EVIDENCE_BOUNDARY =
  "windows-uia-attached-host-hwnd-separate-uia-client-process-query-invoke-not-inspector-not-screen-reader-not-physical-desktop-L3";
export const PASSED_REASON =
  "Windows UI Automation provider root attached to a bounded hidden top-level host HWND through WM_GETOBJECT and UiaReturnRawElementProvider; a distinct separate executable client process obtained the element through IUIAutomation::ElementFromHandle, read properties and four-node ControlViewWalker navigation, requested typed Invoke/Toggle/Value patterns, and performed bounded actions; the host observed shared-engine action queue 0->3, portable tree unchanged, focus delta 0, and complete cleanup; no inspector, screen reader, OS focus, physical-desktop L3, timing, gate-pass, or superiority observation claimed";
export const CLIENT_PASSED_REASON =
  "separate executable IUIAutomation client process obtained the bounded host HWND provider root through ElementFromHandle, read four-node properties, ControlViewWalker navigation, and typed Invoke/Toggle/Value patterns, and completed bounded actions; no inspector, screen reader, OS focus, physical-desktop L3, timing, gate-pass, or superiority observation claimed";
export const CHECKSUM_ALGORITHM = "fnv1a64";
export const PROBE_COMMAND =
  "artifacts/accessibility-hosts/windows-uia-separate-host.exe --run-id <run-id>";
export const REQUIRED_RUNS = 2;
export const RUN_IDS = Object.freeze(["run-1", "run-2"]);
export const SKIP_STAGES = Object.freeze([
  "platform",
  "tooling",
  "com-runtime",
  "uia-runtime",
  "client-attachment",
]);
export const ENUMERATION_SKIP_STAGES = Object.freeze(["client-attachment"]);
export const CLIENT_IPC_SKIP_STAGE = "client-attachment";
export const HOST_EXECUTABLE = "windows-uia-separate-host.exe";
export const CLIENT_EXECUTABLE = "windows-uia-separate-client.exe";
export const CLIENT_IPC_VERSION = 1;
export const REPORT_KEYS = Object.freeze([
  "schemaVersion",
  "kind",
  "status",
  "evidenceBoundary",
  "generatedAt",
  "runId",
  "stage",
  "reason",
  "command",
  "enumerationAttempted",
  "environment",
  "observation",
  "checksumAlgorithm",
  "checksum",
  "claims",
  "screenReaderObserved",
  "inspectorObserved",
]);
export const CLAIM_KEYS = Object.freeze([
  "platformAccessibilityRoundtripObserved",
  "uiaClientObserved",
  "screenReaderObserved",
  "inspectorObserved",
  "hostHwndAttached",
  "osFocusDelivered",
  "physicalDesktopL3Observed",
  "timingClaimed",
  "gatePassClaimed",
  "superiorityClaimed",
]);
export const FLAG_KEYS = CLAIM_KEYS;
export const REQUIRED_BOUNDARY_FLAGS = Object.freeze({
  platformAccessibilityRoundtripObserved: true,
  uiaClientObserved: true,
  screenReaderObserved: false,
  inspectorObserved: false,
  hostHwndAttached: true,
  osFocusDelivered: false,
  physicalDesktopL3Observed: false,
  timingClaimed: false,
  gatePassClaimed: false,
  superiorityClaimed: false,
});
export const CLEAR_BOUNDARY_FLAGS = Object.freeze(
  Object.fromEntries(CLAIM_KEYS.map(key => [key, false])),
);
export const HOST_HWND_KEYS = Object.freeze(["decimal", "hex"]);
export const CLIENT_IPC_DYNAMIC_KEYS = Object.freeze([
  "clientProcessId",
  "serverProcessId",
  "hostHwndDecimal",
  "hostHwndHex",
]);
export const CLIENT_IPC_PASSED_DYNAMIC_KEYS = Object.freeze([
  ...CLIENT_IPC_DYNAMIC_KEYS,
  "rootInvokeGetPatternHr",
]);
export const CLIENT_IPC_ATTACHMENT_SKIP_ALLOWED_HR_NAMES = Object.freeze([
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
]);
export const CANONICAL_UINT64_HEX = /^0x[0-9a-f]{16}$/;
export const CANONICAL_HRESULT_HEX = /^0x[0-9A-F]{8}$/;
export const CANONICAL_PROVIDER_RETURN_HEX = CANONICAL_UINT64_HEX;
export const DIAGNOSTIC_KEYS = Object.freeze([
  "stage",
  "outcome",
  "result",
  "detail",
]);
export const DIAGNOSTIC_OUTCOMES = Object.freeze(["passed", "skipped", "failed"]);
export const DIAGNOSTIC_STAGES = Object.freeze([
  "host-window",
  "wm-getobject-provider-return",
  "host-provider-boundary",
  "client-process",
  "client-attachment-enumeration",
  "client-properties",
  "client-fragment-navigation",
  "client-patterns",
  "client-actions",
  "server-observation",
  "cleanup",
]);
export const PASSED_DIAGNOSTIC_STAGES = DIAGNOSTIC_STAGES;
export const CLIENT_SKIP_DIAGNOSTIC_STAGES = Object.freeze([
  "host-window",
  "wm-getobject-provider-return",
  "host-provider-boundary",
  "client-process",
  "client-attachment-enumeration",
  "cleanup",
]);
const diagnostic = (stage, outcome, result, detail) =>
  Object.freeze({ stage, outcome, result, detail });
export const HOST_WINDOW_DIAGNOSTIC = diagnostic(
  "host-window",
  "passed",
  "CreateWindowExW",
  "bounded hidden top-level WS_POPUP host HWND created at 0,0 with size 360x140",
);
export const WM_GETOBJECT_DIAGNOSTIC = diagnostic(
  "wm-getobject-provider-return",
  "passed",
  "nonzero",
  "WM_GETOBJECT(UiaRootObjectId) returned a nonzero 64-bit connection-key LRESULT from UiaReturnRawElementProvider; the exact value is recorded in environment.providerReturnResultHex",
);
export const HOST_PROVIDER_DIAGNOSTIC = diagnostic(
  "host-provider-boundary",
  "passed",
  "S_OK",
  "root wrapper returned a non-null host provider from UiaHostProviderFromHwnd; child providers returned null host providers; SetFocus was not called",
);
export const CLIENT_PROCESS_DIAGNOSTIC = diagnostic(
  "client-process",
  "passed",
  "0",
  "distinct client executable launched, exited with code 0, and reported matching server/client executable, PID, and host HWND identity",
);
export const CLIENT_ATTACHMENT_DIAGNOSTIC = diagnostic(
  "client-attachment-enumeration",
  "passed",
  "S_OK",
  "separate client IUIAutomation::ElementFromHandle returned a non-null provider element",
);
export const CLIENT_PROPERTIES_DIAGNOSTIC = diagnostic(
  "client-properties",
  "passed",
  "S_OK",
  "four client elements returned deterministic name, automationId, controlType, enabled, focusable, and bounds properties",
);
export const CLIENT_FRAGMENT_NAVIGATION_DIAGNOSTIC = diagnostic(
  "client-fragment-navigation",
  "passed",
  "S_OK",
  "client ControlViewWalker observed the four-node tree and parent/sibling relationships",
);
export const CLIENT_PATTERNS_DIAGNOSTIC = diagnostic(
  "client-patterns",
  "passed",
  "S_OK",
  "client IUIAutomationElement::GetCurrentPatternAs returned typed Invoke, Toggle, and Value patterns; root Invoke unavailable returned no pattern with S_OK, UIA_E_NOTSUPPORTED, or an allowed unavailable-pattern HRESULT",
);
export const CLIENT_ACTIONS_DIAGNOSTIC = diagnostic(
  "client-actions",
  "passed",
  "S_OK",
  "client performed bounded Invoke, Toggle, and SetValue actions and observed unchanged portable toggle and value state",
);
export const SERVER_OBSERVATION_DIAGNOSTIC = diagnostic(
  "server-observation",
  "passed",
  "0->3",
  "host observed shared engine action queue delta 0->3, focus request delta 0, and unchanged portable tree",
);
export const CLEANUP_DIAGNOSTIC = diagnostic(
  "cleanup",
  "passed",
  "complete",
  "host destroyed the HWND and observed WM_DESTROY/provider-map detach, unregistered the window class, waited for client exit, deleted the IPC file, released provider references, disposed bridge and engine, and uninitialized COM",
);
export const PASSED_DIAGNOSTICS = Object.freeze([
  HOST_WINDOW_DIAGNOSTIC,
  WM_GETOBJECT_DIAGNOSTIC,
  HOST_PROVIDER_DIAGNOSTIC,
  CLIENT_PROCESS_DIAGNOSTIC,
  CLIENT_ATTACHMENT_DIAGNOSTIC,
  CLIENT_PROPERTIES_DIAGNOSTIC,
  CLIENT_FRAGMENT_NAVIGATION_DIAGNOSTIC,
  CLIENT_PATTERNS_DIAGNOSTIC,
  CLIENT_ACTIONS_DIAGNOSTIC,
  SERVER_OBSERVATION_DIAGNOSTIC,
  CLEANUP_DIAGNOSTIC,
]);
export function clientAttachmentSkipReason(elementFromHandleHr) {
  if (elementFromHandleHr === "S_OK") {
    return "SKIP: IUIAutomation::ElementFromHandle returned S_OK with a null element for the bounded host HWND; separate client could not enumerate the host provider";
  }
  return `SKIP: IUIAutomation::ElementFromHandle returned ${elementFromHandleHr} for the bounded host HWND; separate client could not enumerate the host provider`;
}
export function clientAttachmentSkipDiagnostics(elementFromHandleHr) {
  return Object.freeze([
    HOST_WINDOW_DIAGNOSTIC,
    WM_GETOBJECT_DIAGNOSTIC,
    HOST_PROVIDER_DIAGNOSTIC,
    diagnostic(
      "client-process",
      "passed",
      "0",
      "distinct client executable launched, exited with code 0, and reported validated client-attachment SKIP identity matching server/client executable, PID, and host HWND",
    ),
    diagnostic(
      "client-attachment-enumeration",
      "skipped",
      elementFromHandleHr,
      "separate client attempted IUIAutomation::ElementFromHandle and did not receive a provider element; the exact HRESULT and bounded reason are recorded in environment.clientIpc",
    ),
    CLEANUP_DIAGNOSTIC,
  ]);
}
export const ENVIRONMENT_KEYS = Object.freeze([
  "platform",
  "hostExecutable",
  "hostProcessId",
  "providerInProcess",
  "hostHwnd",
  "hostWindowCreateObserved",
  "wmGetObjectObserved",
  "providerReturnObserved",
  "providerReturnResultHex",
  "separateUiaClientProcess",
  "clientExecutable",
  "clientProcessId",
  "clientLaunched",
  "clientExitCode",
  "clientExecutableVerified",
  "clientDistinctProcess",
  "clientReportedServerExecutable",
  "clientReportedServerProcessId",
  "clientReportedHostHwnd",
  "clientIpc",
  "separateInspectorProcess",
  "separateScreenReaderProcess",
  "cleanupComplete",
  "enumerationAttempted",
  "diagnostics",
]);
export const CLIENT_IPC_REPORT_KEYS = Object.freeze([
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
]);
export const CLIENT_IPC_PASSED_EXPECTED = Object.freeze({
  ipcVersion: CLIENT_IPC_VERSION,
  clientExecutable: CLIENT_EXECUTABLE,
  serverExecutable: HOST_EXECUTABLE,
  clientDistinctFromServerProcess: true,
  clientApi: "IUIAutomation::ElementFromHandle",
  retainedProviderPointerCalls: false,
  serverProcessReused: false,
  comApartment: "STA",
  coInitializeExResult: "S_OK",
  coCreateUiaResult: "S_OK",
  status: "passed",
  stage: null,
  reason: CLIENT_PASSED_REASON,
  elementFromHandleHr: "S_OK",
  elementReturned: true,
  enumerationAttempted: true,
  autoSetFocusQueryHr: "S_OK",
  autoSetFocusBeforeHr: "S_OK",
  autoSetFocusBeforeEnabled: true,
  autoSetFocusDisableHr: "S_OK",
  autoSetFocusAfterHr: "S_OK",
  autoSetFocusAfterEnabled: false,
  explicitSetFocusCalled: false,
  rootName: "MoUI Sun UIA Probe",
  rootAutomationId: "root",
  rootControlType: 50032,
  rootEnabled: true,
  rootFocusable: true,
  rootLeft: 0,
  rootTop: 0,
  rootWidth: 360,
  rootHeight: 140,
  rootPropertyGetHr: "S_OK",
  rootBoundsHr: "S_OK",
  buttonName: "Activate probe",
  buttonAutomationId: "button.invoke",
  buttonControlType: 50000,
  buttonEnabled: true,
  buttonFocusable: true,
  buttonLeft: 0,
  buttonTop: 0,
  buttonWidth: 360,
  buttonHeight: 34,
  buttonPropertyGetHr: "S_OK",
  buttonBoundsHr: "S_OK",
  toggleName: "Probe toggle",
  toggleAutomationId: "node.toggle",
  toggleControlType: 50000,
  toggleEnabled: true,
  toggleFocusable: true,
  toggleLeft: 0,
  toggleTop: 40,
  toggleWidth: 360,
  toggleHeight: 28,
  togglePropertyGetHr: "S_OK",
  toggleBoundsHr: "S_OK",
  valueName: "Probe value",
  valueAutomationId: "node.value",
  valueControlType: 50004,
  valueEnabled: true,
  valueFocusable: true,
  valueLeft: 0,
  valueTop: 72,
  valueWidth: 360,
  valueHeight: 28,
  valuePropertyGetHr: "S_OK",
  valueBoundsHr: "S_OK",
  navigationWalkerHr: "S_OK",
  rootFirstChildHr: "S_OK",
  rootFirstChildAutomationId: "button.invoke",
  buttonNextSiblingHr: "S_OK",
  buttonNextSiblingAutomationId: "node.toggle",
  toggleNextSiblingHr: "S_OK",
  toggleNextSiblingAutomationId: "node.value",
  toggleParentHr: "S_OK",
  toggleParentAutomationId: "root",
  valueNextSiblingHr: "S_OK",
  valueNextSiblingAutomationId: null,
  invokePatternId: 10000,
  invokeGetPatternHr: "S_OK",
  invokePatternReturned: true,
  invokeHr: "S_OK",
  invoked: true,
  rootInvokeGetPatternHr: null,
  rootInvokePatternReturned: false,
  togglePatternId: 10015,
  toggleGetPatternHr: "S_OK",
  togglePatternReturned: true,
  toggleStateBefore: "Off",
  toggleStateBeforeHr: "S_OK",
  toggleHr: "S_OK",
  toggled: true,
  toggleStateAfter: "Off",
  toggleStateAfterHr: "S_OK",
  valuePatternId: 10002,
  valueGetPatternHr: "S_OK",
  valuePatternReturned: true,
  valueBefore: "initial",
  valueBeforeHr: "S_OK",
  setValueHr: "S_OK",
  setValueCalled: true,
  requestedValue: "updated",
  valueAfter: "initial",
  valueAfterHr: "S_OK",
});
export const CLIENT_IPC_OBSERVATION_KEYS = Object.freeze(
  CLIENT_IPC_REPORT_KEYS.slice(
    CLIENT_IPC_REPORT_KEYS.indexOf("rootName"),
  ),
);
export const CLIENT_IPC_SKIP_NULL_FIELDS = Object.freeze(
  Object.fromEntries(CLIENT_IPC_OBSERVATION_KEYS.map(key => [key, null])),
);
export const CLIENT_IPC_SKIP_FIXED_EXPECTED = Object.freeze({
  ipcVersion: CLIENT_IPC_VERSION,
  clientExecutable: CLIENT_EXECUTABLE,
  serverExecutable: HOST_EXECUTABLE,
  clientDistinctFromServerProcess: true,
  clientApi: "IUIAutomation::ElementFromHandle",
  retainedProviderPointerCalls: false,
  serverProcessReused: false,
  comApartment: "STA",
  coInitializeExResult: "S_OK",
  coCreateUiaResult: "S_OK",
  status: "skipped",
  stage: CLIENT_IPC_SKIP_STAGE,
  elementReturned: false,
  enumerationAttempted: true,
  autoSetFocusQueryHr: "S_OK",
  autoSetFocusBeforeHr: "S_OK",
  autoSetFocusBeforeEnabled: true,
  autoSetFocusDisableHr: "S_OK",
  autoSetFocusAfterHr: "S_OK",
  autoSetFocusAfterEnabled: false,
  explicitSetFocusCalled: false,
});
export function clientIpcSkipExpected(elementFromHandleHr) {
  return Object.freeze({
    ...CLIENT_IPC_SKIP_FIXED_EXPECTED,
    reason: clientAttachmentSkipReason(elementFromHandleHr),
    elementFromHandleHr,
    ...CLIENT_IPC_SKIP_NULL_FIELDS,
  });
}
export const VERSION_KEYS = Object.freeze([
  "windows",
  "com",
  "uiautomationCore",
]);
export const WINDOWS_VERSION_KEYS = Object.freeze([
  "productName",
  "displayVersion",
  "version",
  "build",
  "architecture",
]);
export const COM_VERSION_KEYS = Object.freeze([
  "initialized",
  "apartment",
  "coInitializeExResult",
  "oleaut32",
]);
export const OLEAUT32_KEYS = Object.freeze([
  "dllName",
  "loadable",
  "fileVersion",
  "modulePath",
]);
export const UIA_CORE_KEYS = Object.freeze([
  "dllName",
  "loadable",
  "fileVersion",
  "productVersion",
  "modulePath",
]);
export const HOST_PROVIDER_KEYS = Object.freeze([
  "rootRuntimeIdNull",
  "rootRuntimeIdHr",
  "hostWindowCreateObserved",
  "wmGetObjectObserved",
  "providerReturnObserved",
  "providerReturnResultNonZero",
  "rootHostRawElementProviderNull",
  "rootHostRawElementProviderHr",
  "buttonHostRawElementProviderNull",
  "buttonHostRawElementProviderHr",
  "toggleHostRawElementProviderNull",
  "toggleHostRawElementProviderHr",
  "valueHostRawElementProviderNull",
  "valueHostRawElementProviderHr",
  "hostHwndAttached",
  "setFocusCalled",
  "osFocusDelivered",
]);
export const HOST_PROVIDER_EXPECTED = Object.freeze({
  rootRuntimeIdNull: true,
  rootRuntimeIdHr: "S_OK",
  hostWindowCreateObserved: true,
  wmGetObjectObserved: true,
  providerReturnObserved: true,
  providerReturnResultNonZero: true,
  rootHostRawElementProviderNull: false,
  rootHostRawElementProviderHr: "S_OK",
  buttonHostRawElementProviderNull: true,
  buttonHostRawElementProviderHr: "S_OK",
  toggleHostRawElementProviderNull: true,
  toggleHostRawElementProviderHr: "S_OK",
  valueHostRawElementProviderNull: true,
  valueHostRawElementProviderHr: "S_OK",
  hostHwndAttached: true,
  setFocusCalled: false,
  osFocusDelivered: false,
});
export const PROCESS_SEPARATION_KEYS = Object.freeze([
  "providerInProcess",
  "separateUiaClientProcess",
  "distinctServerClientProcesses",
  "hostExecutableVerified",
  "clientExecutableVerified",
  "clientReportedServerProcessIdMatches",
  "clientReportedServerExecutableMatches",
  "clientReportedClientProcessIdMatches",
  "clientReportedClientExecutableMatches",
  "clientReportedHostHwndMatches",
  "clientUsedUiaClientApi",
  "clientUsedRetainedProviderPointers",
  "clientReusedServerProcess",
]);
export const PROCESS_SEPARATION_EXPECTED = Object.freeze({
  providerInProcess: true,
  separateUiaClientProcess: true,
  distinctServerClientProcesses: true,
  hostExecutableVerified: true,
  clientExecutableVerified: true,
  clientReportedServerProcessIdMatches: true,
  clientReportedServerExecutableMatches: true,
  clientReportedClientProcessIdMatches: true,
  clientReportedClientExecutableMatches: true,
  clientReportedHostHwndMatches: true,
  clientUsedUiaClientApi: true,
  clientUsedRetainedProviderPointers: false,
  clientReusedServerProcess: false,
});
export const ENVIRONMENT_PASSED_EXPECTED = Object.freeze({
  platform: "windows",
  hostExecutable: HOST_EXECUTABLE,
  providerInProcess: true,
  hostWindowCreateObserved: true,
  separateUiaClientProcess: true,
  clientExecutable: CLIENT_EXECUTABLE,
  clientLaunched: true,
  clientExitCode: 0,
  clientExecutableVerified: true,
  clientDistinctProcess: true,
  separateInspectorProcess: false,
  separateScreenReaderProcess: false,
  cleanupComplete: true,
  enumerationAttempted: true,
});
export const ENVIRONMENT_ATTACHMENT_SKIP_FIXED_EXPECTED = Object.freeze({
  platform: "windows",
  hostExecutable: HOST_EXECUTABLE,
  providerInProcess: true,
  hostWindowCreateObserved: true,
  separateUiaClientProcess: true,
  clientExecutable: CLIENT_EXECUTABLE,
  clientLaunched: true,
  clientExitCode: 0,
  clientExecutableVerified: true,
  clientDistinctProcess: true,
  separateInspectorProcess: false,
  separateScreenReaderProcess: false,
  cleanupComplete: true,
  enumerationAttempted: true,
});
export const ENVIRONMENT_PASSED_OR_ATTACHMENT_SKIP_DYNAMIC_KEYS = Object.freeze([
  "hostProcessId",
  "hostHwnd",
  "wmGetObjectObserved",
  "providerReturnObserved",
  "providerReturnResultHex",
  "clientProcessId",
  "clientReportedServerExecutable",
  "clientReportedServerProcessId",
  "clientReportedHostHwnd",
  "clientIpc",
  "diagnostics",
]);
export const CLIENT_ATTACHMENT_KEYS = Object.freeze([
  "api",
  "autoSetFocusQueryHr",
  "autoSetFocusBeforeHr",
  "autoSetFocusBeforeEnabled",
  "autoSetFocusDisableHr",
  "autoSetFocusAfterHr",
  "autoSetFocusAfterEnabled",
  "explicitSetFocusCalled",
  "enumerationAttempted",
  "elementFromHandleHr",
  "elementReturned",
]);
export const CLIENT_ATTACHMENT_EXPECTED = Object.freeze({
  api: "IUIAutomation::ElementFromHandle",
  autoSetFocusQueryHr: "S_OK",
  autoSetFocusBeforeHr: "S_OK",
  autoSetFocusBeforeEnabled: true,
  autoSetFocusDisableHr: "S_OK",
  autoSetFocusAfterHr: "S_OK",
  autoSetFocusAfterEnabled: false,
  explicitSetFocusCalled: false,
  enumerationAttempted: true,
  elementFromHandleHr: "S_OK",
  elementReturned: true,
});
export const CLIENT_PROPERTY_KEYS = Object.freeze([
  "name",
  "automationId",
  "controlType",
  "isEnabled",
  "isKeyboardFocusable",
  "bounds",
  "propertyGetHr",
  "boundingRectangleHr",
]);
export const CLIENT_BOUNDS_KEYS = Object.freeze([
  "left",
  "top",
  "width",
  "height",
]);
export const CLIENT_PROPERTY_EXPECTED = Object.freeze({
  root: Object.freeze({
    name: "MoUI Sun UIA Probe",
    automationId: "root",
    controlType: 50032,
    isEnabled: true,
    isKeyboardFocusable: true,
    bounds: Object.freeze({
      left: 0,
      top: 0,
      width: 360,
      height: 140,
    }),
    propertyGetHr: "S_OK",
    boundingRectangleHr: "S_OK",
  }),
  button: Object.freeze({
    name: "Activate probe",
    automationId: "button.invoke",
    controlType: 50000,
    isEnabled: true,
    isKeyboardFocusable: true,
    bounds: Object.freeze({
      left: 0,
      top: 0,
      width: 360,
      height: 34,
    }),
    propertyGetHr: "S_OK",
    boundingRectangleHr: "S_OK",
  }),
  toggle: Object.freeze({
    name: "Probe toggle",
    automationId: "node.toggle",
    controlType: 50000,
    isEnabled: true,
    isKeyboardFocusable: true,
    bounds: Object.freeze({
      left: 0,
      top: 40,
      width: 360,
      height: 28,
    }),
    propertyGetHr: "S_OK",
    boundingRectangleHr: "S_OK",
  }),
  value: Object.freeze({
    name: "Probe value",
    automationId: "node.value",
    controlType: 50004,
    isEnabled: true,
    isKeyboardFocusable: true,
    bounds: Object.freeze({
      left: 0,
      top: 72,
      width: 360,
      height: 28,
    }),
    propertyGetHr: "S_OK",
    boundingRectangleHr: "S_OK",
  }),
});
export const CLIENT_NAVIGATION_KEYS = Object.freeze([
  "walker",
  "rootFirstChild",
  "buttonNextSibling",
  "toggleNextSibling",
  "toggleParent",
  "valueNextSibling",
  "observedNodeCount",
]);
export const CLIENT_NAVIGATION_RESULT_KEYS = Object.freeze([
  "hr",
  "automationId",
]);
export const CLIENT_NAVIGATION_EXPECTED = Object.freeze({
  walker: "ControlViewWalker",
  rootFirstChild: Object.freeze({
    hr: "S_OK",
    automationId: "button.invoke",
  }),
  buttonNextSibling: Object.freeze({
    hr: "S_OK",
    automationId: "node.toggle",
  }),
  toggleNextSibling: Object.freeze({
    hr: "S_OK",
    automationId: "node.value",
  }),
  toggleParent: Object.freeze({
    hr: "S_OK",
    automationId: "root",
  }),
  valueNextSibling: Object.freeze({
    hr: "S_OK",
    automationId: null,
  }),
  observedNodeCount: 4,
});
export const CLIENT_PATTERN_KEYS = Object.freeze([
  "invoke",
  "toggle",
  "value",
  "rootInvokeUnavailable",
]);
export const CLIENT_INVOKE_PATTERN_KEYS = Object.freeze([
  "patternId",
  "available",
  "patternReturned",
  "getCurrentPatternAsHr",
  "invokeHr",
  "invoked",
]);
export const CLIENT_TOGGLE_PATTERN_KEYS = Object.freeze([
  "patternId",
  "available",
  "patternReturned",
  "getCurrentPatternAsHr",
  "toggleHr",
  "toggled",
  "toggleStateBefore",
  "toggleStateAfter",
  "getToggleStateBeforeHr",
  "getToggleStateAfterHr",
]);
export const CLIENT_VALUE_PATTERN_KEYS = Object.freeze([
  "patternId",
  "available",
  "patternReturned",
  "getCurrentPatternAsHr",
  "setValueHr",
  "setValueCalled",
  "requestedValue",
  "valueBefore",
  "valueAfter",
  "getValueBeforeHr",
  "getValueAfterHr",
]);
export const CLIENT_ROOT_UNAVAILABLE_PATTERN_KEYS = Object.freeze([
  "patternId",
  "requested",
  "available",
  "patternNull",
  "getCurrentPatternAsHr",
]);
export const CLIENT_INVOKE_PATTERN_EXPECTED = Object.freeze({
  patternId: 10000,
  available: true,
  patternReturned: true,
  getCurrentPatternAsHr: "S_OK",
  invokeHr: "S_OK",
  invoked: true,
});
export const CLIENT_TOGGLE_PATTERN_EXPECTED = Object.freeze({
  patternId: 10015,
  available: true,
  patternReturned: true,
  getCurrentPatternAsHr: "S_OK",
  toggleHr: "S_OK",
  toggled: true,
  toggleStateBefore: "Off",
  toggleStateAfter: "Off",
  getToggleStateBeforeHr: "S_OK",
  getToggleStateAfterHr: "S_OK",
});
export const CLIENT_VALUE_PATTERN_EXPECTED = Object.freeze({
  patternId: 10002,
  available: true,
  patternReturned: true,
  getCurrentPatternAsHr: "S_OK",
  setValueHr: "S_OK",
  setValueCalled: true,
  requestedValue: "updated",
  valueBefore: "initial",
  valueAfter: "initial",
  getValueBeforeHr: "S_OK",
  getValueAfterHr: "S_OK",
});
export const CLIENT_ROOT_UNAVAILABLE_PATTERN_EXPECTED = Object.freeze({
  patternId: 10000,
  requested: true,
  available: false,
  patternNull: true,
  getCurrentPatternAsHr: null,
});
export const ROOT_PATTERN_DISCOVERY_HR_ALLOWED = Object.freeze([
  "S_OK",
  "S_FALSE",
  "UIA_E_NOTSUPPORTED",
]);
export const SERVER_ACTION_QUEUE_KEYS = Object.freeze([
  "countBefore",
  "countAfter",
  "delta",
  "focusRequestCountBefore",
  "focusRequestCountAfter",
  "focusRequestDelta",
  "records",
]);
export const SERVER_ACTION_QUEUE_EXPECTED = Object.freeze({
  countBefore: 0,
  countAfter: 3,
  delta: 3,
  focusRequestCountBefore: 0,
  focusRequestCountAfter: 0,
  focusRequestDelta: 0,
  records: LEGACY_ACTION_QUEUE_EXPECTED.records,
});
export const ACTION_RECORD_KEYS = Object.freeze([
  "index",
  "revision",
  "nodeId",
  "action",
  "actionName",
  "hasValue",
  "value",
]);
export const ENGINE_TREE_KEYS = Object.freeze([
  "revisionBefore",
  "revisionAfter",
  "publishCountBefore",
  "publishCountAfter",
  "nodeCountBefore",
  "nodeCountAfter",
  "unchanged",
  "before",
  "after",
]);
export const NODE_SNAPSHOT_KEYS = Object.freeze([
  "index",
  "id",
  "roleCode",
  "role",
  "parentIndex",
  "childIndices",
  "label",
  "value",
  "bounds",
  "stateFlags",
  "checked",
  "expanded",
  "actionMask",
]);
export const EXPECTED_TREE_NODE_KEYS = NODE_SNAPSHOT_KEYS;
export const CLEANUP_KEYS = Object.freeze([
  "wmDestroyDetachObserved",
  "wmDestroyDetachResultHex",
  "uiaDisconnectProviderHr",
  "uiaDisconnectProviderBeforeDestroy",
  "providerReleaseWaitTimedOut",
  "totalRefCountBeforeOwnerRelease",
  "externalReferencesRemaining",
  "hostWindowDestroyed",
  "windowClassUnregistered",
  "clientProcessExited",
  "clientOutputFileCleaned",
  "providerWrappersReleased",
  "legacyBridgeDisposed",
  "engineDisposed",
  "comUninitialized",
  "cleanupComplete",
]);
export const CLEANUP_EXPECTED = Object.freeze({
  wmDestroyDetachObserved: true,
  wmDestroyDetachResultHex: "0x0000000000000000",
  uiaDisconnectProviderHr: "S_OK",
  uiaDisconnectProviderBeforeDestroy: true,
  providerReleaseWaitTimedOut: false,
  totalRefCountBeforeOwnerRelease: 1,
  externalReferencesRemaining: 0,
  hostWindowDestroyed: true,
  windowClassUnregistered: true,
  clientProcessExited: true,
  clientOutputFileCleaned: true,
  providerWrappersReleased: true,
  legacyBridgeDisposed: true,
  engineDisposed: true,
  comUninitialized: true,
  cleanupComplete: true,
});
export const ATTACHMENT_SKIP_NULL_OBSERVATION_KEYS = Object.freeze([
  "clientProperties",
  "clientFragmentNavigation",
  "clientPatterns",
  "actionQueue",
  "engineTree",
]);
export const ATTACHMENT_SKIP_CLIENT_ATTACHMENT_EXPECTED = Object.freeze({
  api: "IUIAutomation::ElementFromHandle",
  autoSetFocusQueryHr: "S_OK",
  autoSetFocusBeforeHr: "S_OK",
  autoSetFocusBeforeEnabled: true,
  autoSetFocusDisableHr: "S_OK",
  autoSetFocusAfterHr: "S_OK",
  autoSetFocusAfterEnabled: false,
  explicitSetFocusCalled: false,
  enumerationAttempted: true,
  elementReturned: false,
});
export const OBSERVATION_KEYS = Object.freeze([
  "versions",
  "hostProvider",
  "processSeparation",
  "clientAttachment",
  "clientProperties",
  "clientFragmentNavigation",
  "clientPatterns",
  "actionQueue",
  "engineTree",
  "cleanup",
  "flags",
]);
export const EXPECTED_TREE_NODES = LEGACY_EXPECTED_TREE_NODES;

export function probeCommandForRun(runId) {
  if (!RUN_IDS.includes(runId)) {
    throw new Error(`unknown Windows UIA separate-client probe run id: ${runId}`);
  }
  return PROBE_COMMAND.replace("<run-id>", runId);
}

export function observationChecksum(observation) {
  return fnv1a64Text(canonicalJson(observation));
}

export { canonicalJson };
