export const REPORT_SCHEMA_VERSION = 1;
export const REPORT_KIND = "moui-sun-accessibility-windows-uia-roundtrip";
export const RAW_REPORT_KIND =
  "moui-sun-accessibility-windows-uia-roundtrip-raw";
export const RAW_REPORT_KEYS = Object.freeze([
  "schemaVersion",
  "kind",
  "probeCode",
  "status",
  "stage",
  "reason",
  "environment",
  "observation",
]);
export const RAW_PROBE_CODES = Object.freeze({
  passed: 1,
  skipped: 2,
  failed: 3,
});
export const EVIDENCE_BOUNDARY =
  "windows-uia-provider-in-process-query-invoke-not-uia-client-not-inspector-not-screen-reader-not-physical-desktop-L3";
export const PASSED_REASON =
  "in-process Windows UIA provider properties, fragment navigation, typed Invoke/Toggle/Value patterns, and shared-engine action queue observed through COM providers; portable tree unchanged; no UIA client, inspector, screen reader, host HWND, OS focus, or physical-desktop L3 observation claimed";
export const CHECKSUM_ALGORITHM = "fnv1a64";
export const PROBE_COMMAND =
  "artifacts/accessibility-hosts/windows-uia-roundtrip-probe.exe --run-id <run-id>";
export const REQUIRED_RUNS = 2;
export const RUN_IDS = Object.freeze(["run-1", "run-2"]);
export const RUN_ID_SET = Object.freeze(["run-1", "run-2"]);
export const SKIP_STAGES = Object.freeze([
  "platform",
  "tooling",
  "com-runtime",
  "uia-runtime",
]);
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
  uiaClientObserved: false,
  screenReaderObserved: false,
  inspectorObserved: false,
  hostHwndAttached: false,
  osFocusDelivered: false,
  physicalDesktopL3Observed: false,
  timingClaimed: false,
  gatePassClaimed: false,
  superiorityClaimed: false,
});
export const CLEAR_BOUNDARY_FLAGS = Object.freeze(
  Object.fromEntries(CLAIM_KEYS.map(key => [key, false])),
);
export const ENVIRONMENT_KEYS = Object.freeze([
  "platform",
  "probeProcess",
  "processId",
  "providerInProcess",
  "separateUiaClientProcess",
  "separateInspectorProcess",
  "separateScreenReaderProcess",
  "cleanupComplete",
]);
export const OBSERVATION_KEYS = Object.freeze([
  "versions",
  "queryInterface",
  "providerProperties",
  "fragmentNavigation",
  "patterns",
  "actionQueue",
  "engineTree",
  "hostBoundary",
  "flags",
]);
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
export const QUERY_INTERFACE_KEYS = Object.freeze([
  "rootFragmentRoot",
  "rootFragment",
  "rootSimple",
  "buttonFragmentRoot",
  "buttonFragment",
  "buttonSimple",
  "buttonInvoke",
  "toggleToggle",
  "valueValue",
]);
export const QUERY_INTERFACE_EXPECTED = Object.freeze({
  rootFragmentRoot: "S_OK",
  rootFragment: "S_OK",
  rootSimple: "S_OK",
  buttonFragmentRoot: "E_NOINTERFACE",
  buttonFragment: "S_OK",
  buttonSimple: "S_OK",
  buttonInvoke: "S_OK",
  toggleToggle: "S_OK",
  valueValue: "S_OK",
});
export const PROVIDER_KEYS = Object.freeze([
  "root",
  "button",
  "toggle",
  "value",
]);
export const PROVIDER_PROPERTY_KEYS = Object.freeze([
  "name",
  "automationId",
  "controlType",
  "isEnabled",
  "isKeyboardFocusable",
  "bounds",
  "propertyQueryHr",
  "boundingRectangleHr",
]);
export const BOUNDS_KEYS = Object.freeze([
  "left",
  "top",
  "width",
  "height",
]);
export const PROVIDER_PROPERTY_EXPECTED = Object.freeze({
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
    propertyQueryHr: "S_OK",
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
    propertyQueryHr: "S_OK",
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
    propertyQueryHr: "S_OK",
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
    propertyQueryHr: "S_OK",
    boundingRectangleHr: "S_OK",
  }),
});
export const FRAGMENT_NAVIGATION_KEYS = Object.freeze([
  "rootFirstChild",
  "buttonNextSibling",
  "toggleNextSibling",
  "toggleParent",
  "buttonFragmentRoot",
  "valueFragmentRoot",
  "valueNextSibling",
]);
export const NAVIGATION_RESULT_KEYS = Object.freeze([
  "hr",
  "automationId",
]);
export const FRAGMENT_NAVIGATION_EXPECTED = Object.freeze({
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
  buttonFragmentRoot: Object.freeze({
    hr: "S_OK",
    automationId: "root",
  }),
  valueFragmentRoot: Object.freeze({
    hr: "S_OK",
    automationId: "root",
  }),
  valueNextSibling: Object.freeze({
    hr: "S_OK",
    automationId: null,
  }),
});
export const PATTERNS_KEYS = Object.freeze([
  "invoke",
  "toggle",
  "value",
  "rootInvokeUnavailable",
]);
export const INVOKE_PATTERN_KEYS = Object.freeze([
  "patternId",
  "available",
  "providerReturned",
  "getPatternProviderHr",
  "invokeHr",
  "invoked",
]);
export const TOGGLE_PATTERN_KEYS = Object.freeze([
  "patternId",
  "available",
  "providerReturned",
  "getPatternProviderHr",
  "toggleHr",
  "toggled",
  "toggleStateBefore",
  "toggleStateAfter",
  "getToggleStateBeforeHr",
  "getToggleStateAfterHr",
]);
export const VALUE_PATTERN_KEYS = Object.freeze([
  "patternId",
  "available",
  "providerReturned",
  "getPatternProviderHr",
  "setValueHr",
  "setValueCalled",
  "requestedValue",
  "valueBefore",
  "valueAfter",
  "getValueBeforeHr",
  "getValueAfterHr",
]);
export const ROOT_UNAVAILABLE_PATTERN_KEYS = Object.freeze([
  "patternId",
  "available",
  "providerNull",
  "getPatternProviderHr",
]);
export const INVOKE_PATTERN_EXPECTED = Object.freeze({
  patternId: 10000,
  available: true,
  providerReturned: true,
  getPatternProviderHr: "S_OK",
  invokeHr: "S_OK",
  invoked: true,
});
export const TOGGLE_PATTERN_EXPECTED = Object.freeze({
  patternId: 10015,
  available: true,
  providerReturned: true,
  getPatternProviderHr: "S_OK",
  toggleHr: "S_OK",
  toggled: true,
  toggleStateBefore: "Off",
  toggleStateAfter: "Off",
  getToggleStateBeforeHr: "S_OK",
  getToggleStateAfterHr: "S_OK",
});
export const VALUE_PATTERN_EXPECTED = Object.freeze({
  patternId: 10002,
  available: true,
  providerReturned: true,
  getPatternProviderHr: "S_OK",
  setValueHr: "S_OK",
  setValueCalled: true,
  requestedValue: "updated",
  valueBefore: "initial",
  valueAfter: "initial",
  getValueBeforeHr: "S_OK",
  getValueAfterHr: "S_OK",
});
export const ROOT_UNAVAILABLE_PATTERN_EXPECTED = Object.freeze({
  patternId: 10000,
  available: false,
  providerNull: true,
  getPatternProviderHr: "S_OK",
});
export const ACTION_QUEUE_KEYS = Object.freeze([
  "countBefore",
  "countAfterInvoke",
  "countAfterToggle",
  "countAfterValue",
  "countAfter",
  "delta",
  "focusRequestCountBefore",
  "focusRequestCountAfter",
  "focusRequestDelta",
  "records",
]);
export const ACTION_RECORD_KEYS = Object.freeze([
  "index",
  "revision",
  "nodeId",
  "action",
  "actionName",
  "hasValue",
  "value",
]);
export const ACTION_QUEUE_EXPECTED = Object.freeze({
  countBefore: 0,
  countAfterInvoke: 1,
  countAfterToggle: 2,
  countAfterValue: 3,
  countAfter: 3,
  delta: 3,
  focusRequestCountBefore: 0,
  focusRequestCountAfter: 0,
  focusRequestDelta: 0,
  records: Object.freeze([
    Object.freeze({
      index: 0,
      revision: 1,
      nodeId: "button.invoke",
      action: 0,
      actionName: "invoke",
      hasValue: false,
      value: null,
    }),
    Object.freeze({
      index: 1,
      revision: 1,
      nodeId: "node.toggle",
      action: 2,
      actionName: "toggle",
      hasValue: false,
      value: null,
    }),
    Object.freeze({
      index: 2,
      revision: 1,
      nodeId: "node.value",
      action: 3,
      actionName: "setValue",
      hasValue: true,
      value: "updated",
    }),
  ]),
});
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
export const EXPECTED_TREE_NODES = Object.freeze([
  Object.freeze({
    index: 0,
    id: "root",
    roleCode: 9,
    role: "dialog",
    parentIndex: -1,
    childIndices: Object.freeze([1, 2, 3]),
    label: "MoUI Sun UIA Probe",
    value: "",
    bounds: Object.freeze([0, 0, 360, 140]),
    stateFlags: 3,
    checked: 0,
    expanded: 0,
    actionMask: 2,
  }),
  Object.freeze({
    index: 1,
    id: "button.invoke",
    roleCode: 0,
    role: "button",
    parentIndex: 0,
    childIndices: Object.freeze([]),
    label: "Activate probe",
    value: "",
    bounds: Object.freeze([0, 0, 360, 34]),
    stateFlags: 3,
    checked: 0,
    expanded: 0,
    actionMask: 3,
  }),
  Object.freeze({
    index: 2,
    id: "node.toggle",
    roleCode: 3,
    role: "toggle",
    parentIndex: 0,
    childIndices: Object.freeze([]),
    label: "Probe toggle",
    value: "",
    bounds: Object.freeze([0, 40, 360, 28]),
    stateFlags: 3,
    checked: 1,
    expanded: 0,
    actionMask: 6,
  }),
  Object.freeze({
    index: 3,
    id: "node.value",
    roleCode: 4,
    role: "text_field",
    parentIndex: 0,
    childIndices: Object.freeze([]),
    label: "Probe value",
    value: "initial",
    bounds: Object.freeze([0, 72, 360, 28]),
    stateFlags: 3,
    checked: 0,
    expanded: 0,
    actionMask: 10,
  }),
]);
export const HOST_BOUNDARY_KEYS = Object.freeze([
  "rootHostRawElementProviderNull",
  "rootHostRawElementProviderHr",
  "buttonHostRawElementProviderNull",
  "buttonHostRawElementProviderHr",
  "hostFocusRequestCode",
  "hostFocusRequestRejected",
  "hostFocusRequestReason",
  "focusRequestsEnqueued",
  "hostHwndAttached",
  "osFocusDelivered",
]);
export const HOST_FOCUS_REJECTED_REASON =
  "focus request was validated, but this bounded UIA provider has no attached host HWND and does not fabricate OS keyboard focus";
export const HOST_BOUNDARY_EXPECTED = Object.freeze({
  rootHostRawElementProviderNull: true,
  rootHostRawElementProviderHr: "S_OK",
  buttonHostRawElementProviderNull: true,
  buttonHostRawElementProviderHr: "S_OK",
  hostFocusRequestCode: 10,
  hostFocusRequestRejected: true,
  hostFocusRequestReason: HOST_FOCUS_REJECTED_REASON,
  focusRequestsEnqueued: 0,
  hostHwndAttached: false,
  osFocusDelivered: false,
});
export const ENVIRONMENT_EXPECTED = Object.freeze({
  platform: "windows",
  probeProcess: "windows-uia-roundtrip-probe.exe",
  providerInProcess: true,
  separateUiaClientProcess: false,
  separateInspectorProcess: false,
  separateScreenReaderProcess: false,
  cleanupComplete: true,
});

export function probeCommandForRun(runId) {
  if (!RUN_ID_SET.includes(runId)) {
    throw new Error(`unknown Windows UIA probe run id: ${runId}`);
  }
  return PROBE_COMMAND.replace("<run-id>", runId);
}

export function canonicalJson(value) {
  if (value === null) {
    return "null";
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error("canonical JSON cannot encode a non-finite number");
    }
    return Object.is(value, -0) ? "0" : JSON.stringify(value);
  }
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  if (typeof value === "string") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (typeof value === "object") {
    const keys = Object.keys(value).sort();
    return `{${keys
      .map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(",")}}`;
  }
  throw new Error(`canonical JSON cannot encode ${typeof value}`);
}

export function fnv1a64Bytes(bytes) {
  let hash = 0xcbf29ce484222325n;
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return hash.toString();
}

export function fnv1a64Text(text) {
  return fnv1a64Bytes(Buffer.from(text, "utf8"));
}

export function observationChecksum(observation) {
  return fnv1a64Text(canonicalJson(observation));
}
