export const REPORT_SCHEMA_VERSION = 1;
export const REPORT_KIND = "moui-sun-accessibility-atspi-roundtrip";
export const RUN_KIND = "moui-sun-accessibility-atspi-roundtrip-run";
export const EVIDENCE_BOUNDARY =
  "xvfb-private-dbus-atspi2-round-trip-and-event-delivery-not-physical-desktop-not-screen-reader-certification";
export const LEGACY_EVIDENCE_BOUNDARY =
  "xvfb-private-dbus-atspi2-round-trip-not-physical-desktop-not-screen-reader-certification";
export const CHECKSUM_ALGORITHM = "fnv1a64";
export const WINDOW_TITLE = "MoUI Sun AT-SPI Probe";
export const BUTTON_NAME = "Activate probe";
export const ACTION_NAME = "click";
export const LABEL_TEXT_BEFORE = "Probe status: idle";
export const LABEL_TEXT_AFTER = "Probe status: activated";
export const XVFB_SCREEN = "640x480x24";
export const XVFB_WRAPPER = "xvfb-run -a -s '-screen 0 640x480x24'";
export const DBUS_WRAPPER = "dbus-run-session";
export const GET_ADDRESS_METHOD = "org.a11y.Bus.GetAddress";
export const COMMAND =
  "xvfb-run -a -s '-screen 0 640x480x24' dbus-run-session -- python3 scripts/accessibility-atspi/roundtrip.py --result <session-result.json>";
export const REQUIRED_RUNS = 2;
export const OBSERVATION_KEYS = Object.freeze([
  "versions",
  "environment",
  "processSeparation",
  "discovery",
  "tree",
  "buttonAction",
  "stateChange",
  "events",
  "unrelatedEvents",
  "eventListener",
  "eventObservationUsed",
  "flags",
]);
export const LEGACY_OBSERVATION_KEYS = Object.freeze([
  "versions",
  "environment",
  "processSeparation",
  "discovery",
  "tree",
  "buttonAction",
  "stateChange",
  "events",
  "eventObservationUsed",
  "flags",
]);
export const CLAIM_KEYS = Object.freeze([
  "platformAccessibilityRoundtripObserved",
  "deliveredAccessibilityEventsObserved",
  "screenReaderCertified",
  "screenReaderInteractionObserved",
  "dedicatedAccessibilityInspectorAppObserved",
  "physicalDesktopL3Observed",
  "mobileBridgeObserved",
  "macosWindowsRuntimeRoundTripObserved",
  "timingClaimed",
  "gatePassClaimed",
  "superiorityClaimed",
]);
export const LEGACY_CLAIM_KEYS = Object.freeze([
  "platformAccessibilityRoundtripObserved",
  "screenReaderCertified",
  "screenReaderInteractionObserved",
  "dedicatedAccessibilityInspectorAppObserved",
  "physicalDesktopL3Observed",
  "mobileBridgeObserved",
  "macosWindowsRuntimeRoundTripObserved",
  "timingClaimed",
  "gatePassClaimed",
  "superiorityClaimed",
]);
export const REQUIRED_STATES = Object.freeze([
  "enabled",
  "sensitive",
  "visible",
  "showing",
]);
export const STATE_ORDER = Object.freeze([
  "enabled",
  "sensitive",
  "visible",
  "showing",
  "focusable",
  "focused",
  "selectable",
  "selected",
  "checked",
  "pressed",
]);
export const SKIP_STAGES = Object.freeze([
  "platform",
  "tooling",
  "display",
  "bus",
  "bridge",
  "app-discovery",
  "action-invocation",
  "event-delivery",
]);
export const NODE_KEYS = Object.freeze([
  "path",
  "depth",
  "roleName",
  "roleId",
  "name",
  "states",
  "bounds",
  "interfaces",
  "text",
  "actions",
]);
export const ACTION_KEYS = Object.freeze([
  "index",
  "name",
  "description",
  "keyBinding",
]);
export const VERSION_KEYS = Object.freeze([
  "toolkitName",
  "toolkitVersion",
  "gtkVersion",
  "atspiVersion",
  "giVersion",
  "pythonVersion",
  "process",
]);
export const CLIENT_VERSION_KEYS = Object.freeze([
  "toolkitName",
  "toolkitVersion",
  "atspiVersion",
  "giVersion",
  "pythonVersion",
  "process",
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
]);
export const ENVIRONMENT_KEYS = Object.freeze([
  "platform",
  "xvfb",
  "dbus",
  "runtime",
  "processes",
  "cleanup",
]);
export const XVFB_ENVIRONMENT_KEYS = Object.freeze([
  "wrapper",
  "display",
  "screen",
  "version",
  "private",
]);
export const DBUS_ENVIRONMENT_KEYS = Object.freeze([
  "wrapper",
  "version",
  "sessionBusAddress",
  "sessionBusPrivate",
  "parentSessionBusAddress",
  "childSessionBusAddressDiffersFromParent",
  "accessibilityBusAddress",
  "accessibilityBusAddressKind",
  "accessibilityBusAddressUnderPrivateRuntimeDir",
  "getAddressMethod",
  "registryActive",
]);
export const RUNTIME_ENVIRONMENT_KEYS = Object.freeze([
  "privateRuntimeDir",
  "removedAfterRun",
  "leftoverPidsAfterExit",
]);
export const PROCESS_ENVIRONMENT_KEYS = Object.freeze([
  "appPid",
  "clientPid",
  "separateProcesses",
  "appStartedBeforeClient",
]);
export const CLEANUP_ENVIRONMENT_KEYS = Object.freeze([
  "complete",
  "killedPids",
]);
export const OBSERVATION_ENVIRONMENT_KEYS = Object.freeze([
  "xvfb",
  "dbus",
  "cleanupComplete",
]);
export const OBSERVATION_XVFB_KEYS = Object.freeze([
  "wrapper",
  "version",
  "screen",
  "private",
]);
export const OBSERVATION_DBUS_KEYS = Object.freeze([
  "wrapper",
  "version",
  "sessionBusPrivate",
  "accessibilityBusAddressKind",
  "accessibilityBusAddressUnderPrivateRuntimeDir",
  "getAddressMethod",
  "registryActive",
]);
export const PROCESS_SEPARATION_KEYS = Object.freeze([
  "appProcess",
  "clientProcess",
  "appStartedBeforeClient",
  "separateProcesses",
  "appUsesGtk3",
  "clientUsesAtspi2Client",
]);
export const DISCOVERY_KEYS = Object.freeze([
  "desktopApplicationCount",
  "matchedApplicationIndex",
  "matchedFrameIndex",
  "applicationName",
  "windowTitle",
  "toolkitName",
  "toolkitVersion",
]);
export const TREE_KEYS = Object.freeze(["before", "after"]);
export const BUTTON_ACTION_KEYS = Object.freeze([
  "buttonPath",
  "interface",
  "actionCount",
  "actionIndex",
  "actionName",
  "actionDescription",
  "actionKeyBinding",
  "availableActions",
  "invoked",
  "returned",
  "clientProcessSeparateFromApp",
]);
export const STATE_CHANGE_KEYS = Object.freeze([
  "observed",
  "changed",
  "nameChanged",
  "textChanged",
  "labelPath",
  "labelNameBefore",
  "labelNameAfter",
  "labelTextBefore",
  "labelTextAfter",
  "labelStatesBefore",
  "labelStatesAfter",
  "buttonStatesBefore",
  "buttonStatesAfter",
]);
export const FLAG_KEYS = CLAIM_KEYS;
export const REQUIRED_BOUNDARY_FLAGS = Object.freeze({
  platformAccessibilityRoundtripObserved: true,
  deliveredAccessibilityEventsObserved: true,
  screenReaderCertified: false,
  screenReaderInteractionObserved: false,
  dedicatedAccessibilityInspectorAppObserved: false,
  physicalDesktopL3Observed: false,
  mobileBridgeObserved: false,
  macosWindowsRuntimeRoundTripObserved: false,
  timingClaimed: false,
  gatePassClaimed: false,
  superiorityClaimed: false,
});
export const LEGACY_REQUIRED_BOUNDARY_FLAGS = Object.freeze({
  platformAccessibilityRoundtripObserved: true,
  screenReaderCertified: false,
  screenReaderInteractionObserved: false,
  dedicatedAccessibilityInspectorAppObserved: false,
  physicalDesktopL3Observed: false,
  mobileBridgeObserved: false,
  macosWindowsRuntimeRoundTripObserved: false,
  timingClaimed: false,
  gatePassClaimed: false,
  superiorityClaimed: false,
});
export const CLEAR_BOUNDARY_FLAGS = Object.freeze(
  Object.fromEntries(CLAIM_KEYS.map(key => [key, false])),
);
export const LEGACY_CLEAR_BOUNDARY_FLAGS = Object.freeze(
  Object.fromEntries(LEGACY_CLAIM_KEYS.map(key => [key, false])),
);
export const EVENT_TYPES = Object.freeze([
  "object:property-change",
  "object:state-changed",
  "object:text-changed",
]);
export const EVENT_REGISTRATION_TYPES = Object.freeze([
  "object:property-change:accessible-name",
  "object:state-changed",
  "object:text-changed",
]);
export const REQUIRED_EVENT_REGISTRATIONS = Object.freeze([
  "object:property-change:accessible-name",
  "object:text-changed",
]);
export const EVENT_TEXT_CHANGE_DETAILS = Object.freeze(["delete", "insert"]);
export const EVENT_PROPERTY_NAMES = Object.freeze(["accessible-name"]);
export const EVENT_STATE_DETAILS = Object.freeze(STATE_ORDER);
export const EVENT_SOURCE_SCOPES = Object.freeze([
  "probe-label",
  "probe-app-unrelated",
  "outside-probe-app",
  "unattributed",
]);
export const EVENT_LISTENER_IMPLEMENTATION =
  "Atspi.EventListener.new(callback)+register(eventType)";
export const EVENT_LISTENER_BUS =
  "atspi2-accessibility-bus-from-org.a11y.Bus.GetAddress";
export const EVENT_KEY_KEYS = Object.freeze([
  "type",
  "eventType",
  "detail",
  "propertyName",
  "source",
  "payload",
]);
export const EVENT_SOURCE_KEYS = Object.freeze([
  "scope",
  "accessibleRoot",
  "treePath",
  "roleId",
]);
export const EVENT_PAYLOAD_KEYS = Object.freeze([
  "value",
  "accessibleName",
  "accessibleText",
  "changeKind",
  "offset",
  "length",
]);
export const EVENT_LISTENER_KEYS = Object.freeze([
  "implementation",
  "registeredBeforeAction",
  "registrationStatus",
  "requiredEventTypes",
  "allRequiredRegistrationsAccepted",
  "listenerBus",
  "listenerBusVerified",
  "pollingInferenceUsed",
  "rawEventCount",
  "scopedEventCount",
  "unrelatedEventCount",
  "callbackErrorCount",
  "gateSatisfied",
  "gateEventCount",
  "matchingEventTypes",
]);
export const EVENT_REGISTRATION_KEYS = Object.freeze([
  "eventType",
  "registered",
]);
export const EVENT_GATE_TYPES = Object.freeze([
  "object:property-change:accessible-name",
  "object:text-changed:insert",
]);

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
