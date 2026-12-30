export const REPORT_SCHEMA_VERSION = 1;
export const REPORT_KIND =
  "moui-sun-accessibility-macos-nsaccessibility-roundtrip";
export const RAW_REPORT_KIND =
  "moui-sun-accessibility-macos-nsaccessibility-roundtrip-raw";
export const RAW_REPORT_KEYS = Object.freeze([
  "schemaVersion",
  "kind",
  "probeCode",
  "status",
  "stage",
  "reason",
  "observation",
]);
export const EVIDENCE_BOUNDARY =
  "macos-nsaccessibility-in-process-query-action-not-external-inspector-not-screen-reader-not-physical-desktop-L3";
export const NOTIFICATION_BOUNDARY =
  "notification-posted-only-not-delivered-not-screen-reader-observed";
export const CHECKSUM_ALGORITHM = "fnv1a64";
export const REQUIRED_RUNS = 2;
export const SKIP_STAGES = Object.freeze([
  "platform",
  "tooling",
  "appkit-class",
]);
export const ZERO_FLAGS = Object.freeze({
  screenReaderObserved: false,
  inspectorObserved: false,
  announcementDelivered: false,
  focusDelivered: false,
  physicalDesktopL3Observed: false,
  timingClaimed: false,
  gatePassClaimed: false,
  superiorityClaimed: false,
});
export const ZERO_FLAG_KEYS = Object.freeze(Object.keys(ZERO_FLAGS));
export const REPORT_KEYS = Object.freeze([
  "schemaVersion",
  "kind",
  "platform",
  "status",
  "evidenceBoundary",
  "generatedAt",
  "runId",
  "stage",
  "reason",
  "observation",
  "checksumAlgorithm",
  "checksum",
  ...ZERO_FLAG_KEYS,
]);
export const OBSERVATION_KEYS = Object.freeze([
  "runtime",
  "elements",
  "actionRoundTrip",
  "portableTree",
  "notificationPosting",
]);
export const RUNTIME_KEYS = Object.freeze([
  "macosVersion",
  "macosVersionString",
  "appKit",
]);
export const APPKIT_KEYS = Object.freeze([
  "available",
  "bundleIdentifier",
  "bundleVersion",
  "shortVersion",
  "nsAccessibilityElementClassAvailable",
  "nsApplicationClassAvailable",
]);
export const ELEMENTS_KEYS = Object.freeze(["root", "button", "label"]);
export const ELEMENT_KEYS = Object.freeze([
  "retained",
  "isNSAccessibilityElement",
  "isAccessibilityElement",
  "role",
  "label",
  "description",
  "frame",
  "childrenNodeIds",
  "childrenObjectIdentity",
  "enabled",
  "actions",
]);
export const ACTION_ROUNDTRIP_KEYS = Object.freeze([
  "invokedVia",
  "invokedActionName",
  "invoked",
  "queueBeforeCount",
  "queueAfterCount",
  "queueDeltaCount",
  "treeUnchanged",
  "queuedRecord",
]);
export const QUEUED_RECORD_KEYS = Object.freeze([
  "revision",
  "nodeId",
  "actionCode",
  "actionName",
  "hasValue",
  "value",
]);
export const PORTABLE_TREE_KEYS = Object.freeze([
  "revisionBefore",
  "revisionAfter",
  "nodeCountBefore",
  "nodeCountAfter",
  "before",
  "after",
]);
export const PORTABLE_NODE_KEYS = Object.freeze([
  "id",
  "role",
  "label",
  "description",
  "frame",
  "enabled",
  "visible",
  "actions",
]);
export const NOTIFICATION_KEYS = Object.freeze([
  "attempted",
  "nsApplicationAvailable",
  "keyWindowAvailable",
  "announcementPosted",
  "focusNotificationPosted",
  "deliveryObserved",
  "boundary",
  "reason",
]);
export const EXPECTED_ELEMENT_SPECS = Object.freeze({
  root: Object.freeze({
    role: "AXWindow",
    label: "MoUI Sun AX Probe",
    description: "",
    frame: Object.freeze([0, 0, 320, 240]),
    childrenNodeIds: Object.freeze(["save", "status"]),
    actions: Object.freeze([]),
  }),
  button: Object.freeze({
    role: "AXButton",
    label: "Save",
    description: "Save changes",
    frame: Object.freeze([10, 10, 80, 30]),
    childrenNodeIds: Object.freeze([]),
    actions: Object.freeze(["AXPress", "AXFocus"]),
  }),
  label: Object.freeze({
    role: "AXStaticText",
    label: "Status",
    description: "",
    frame: Object.freeze([10, 50, 180, 24]),
    childrenNodeIds: Object.freeze([]),
    actions: Object.freeze(["AXFocus"]),
  }),
});
export const EXPECTED_TREE_NODES = Object.freeze([
  Object.freeze({
    id: "window",
    role: "AXWindow",
    label: "MoUI Sun AX Probe",
    description: "",
    frame: Object.freeze([0, 0, 320, 240]),
    enabled: true,
    visible: true,
    actions: Object.freeze([]),
  }),
  Object.freeze({
    id: "save",
    role: "AXButton",
    label: "Save",
    description: "Save changes",
    frame: Object.freeze([10, 10, 80, 30]),
    enabled: true,
    visible: true,
    actions: Object.freeze(["press", "focus"]),
  }),
  Object.freeze({
    id: "status",
    role: "AXStaticText",
    label: "Status",
    description: "",
    frame: Object.freeze([10, 50, 180, 24]),
    enabled: true,
    visible: true,
    actions: Object.freeze(["focus"]),
  }),
]);
export const EXPECTED_QUEUED_RECORD = Object.freeze({
  revision: 1,
  nodeId: "save",
  actionCode: 0,
  actionName: "press",
  hasValue: false,
  value: null,
});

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

export function fnv1a64Text(text) {
  let hash = 0xcbf29ce484222325n;
  for (const byte of Buffer.from(text, "utf8")) {
    hash ^= BigInt(byte);
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return hash.toString();
}

export function observationChecksum(observation) {
  return fnv1a64Text(canonicalJson(observation));
}
