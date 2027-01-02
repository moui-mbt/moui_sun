export const REPORT_SCHEMA_VERSION = 1;
export const REPORT_KIND = "moui-sun-linux-atspi-native-events";
export const SUMMARY_KIND = "moui-sun-linux-atspi-native-events-summary";
export const EVIDENCE_BOUNDARY =
  "xvfb-private-dbus-sun-linux-atspi-native-adapter-delivered-focus-state-and-announcement-events-not-screen-reader-not-inspector-not-physical-desktop-L3";
export const SKIP_BOUNDARY = "linux-atspi-native-adapter-events-not-run-on-host";
export const CHECKSUM_ALGORITHM = "fnv1a64";
export const XVFB_SCREEN = "640x480x24";
export const XVFB_WRAPPER = "xvfb-run -a -s '-screen 0 640x480x24'";
export const DBUS_WRAPPER = "dbus-run-session";
export const COMMAND =
  "xvfb-run -a -s '-screen 0 640x480x24' dbus-run-session -- python3 scripts/linux-atspi-native-events/session.py --result <session-result.json>";
export const REQUIRED_RUNS = 2;
export const ROOT_ID = "root";
export const FOCUS_NODE_ID = "native-focus-button";
export const STATUS_NODE_ID = "native-status";
export const ANNOUNCEMENT_TEXT = "Sun native announcement ready";
export const EVENT_INTERFACE = "org.a11y.atspi.Event.Object";
export const EVENT_SIGNATURE = "(siiva{sv})";
export const FOCUS_STATE_BITSET = 1124079872;
export const LIVE_POLITE = 1;
export const SUBSCRIPTION_SCOPE = "all-signals-on-private-accessibility-bus";
export const GET_ADDRESS_METHOD = "org.a11y.Bus.GetAddress";
export const PATH_PREFIX = "/org/a11y/atspi/accessible/moui/";
export const UNIQUE_BUS_NAME_PATTERN = /^:[0-9]+(?:\.[0-9]+)?$/;

export const CLAIM_KEYS = Object.freeze([
  "nativeAdapterDeliveredEventsObserved",
  "screenReaderDeliveryObserved",
  "screenReaderCertified",
  "osKeyboardFocusObserved",
  "dedicatedAccessibilityInspectorObserved",
  "physicalDesktopL3Observed",
  "accessibilityParityObserved",
  "accessibilityPromotionClaimed",
  "timingClaimed",
  "gatePassClaimed",
  "superiorityClaimed",
  "releaseApprovalClaimed",
  "mobileBridgeObserved",
]);

export const REQUIRED_BOUNDARY_FLAGS = Object.freeze({
  nativeAdapterDeliveredEventsObserved: true,
  screenReaderDeliveryObserved: false,
  screenReaderCertified: false,
  osKeyboardFocusObserved: false,
  dedicatedAccessibilityInspectorObserved: false,
  physicalDesktopL3Observed: false,
  accessibilityParityObserved: false,
  accessibilityPromotionClaimed: false,
  timingClaimed: false,
  gatePassClaimed: false,
  superiorityClaimed: false,
  releaseApprovalClaimed: false,
  mobileBridgeObserved: false,
});

export const CLEAR_BOUNDARY_FLAGS = Object.freeze(
  Object.fromEntries(CLAIM_KEYS.map(key => [key, false])),
);

export const SKIP_STAGES = Object.freeze([
  "platform",
  "tooling",
  "display",
  "bus",
  "bridge",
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

export const OBSERVATION_KEYS = Object.freeze([
  "probe",
  "listener",
  "deliveredEvents",
  "senderProvenance",
  "callbackErrors",
  "rawEventCount",
  "unrelatedEventCount",
  "unrelatedEvents",
  "unrelatedEventsTruncated",
  "unexpectedSunEvents",
  "canonicalFacts",
]);

export function adapterNodePath(nodeId) {
  let hash = 1469598103934665603n;
  const mask = (1n << 64n) - 1n;
  for (const byte of Buffer.from(nodeId, "utf8")) {
    hash ^= BigInt(byte);
    hash = (hash * 1099511628211n) & mask;
  }
  return `${PATH_PREFIX}${hash.toString(16).padStart(16, "0")}`;
}

export const EXPECTED_PATHS = Object.freeze({
  root: adapterNodePath(ROOT_ID),
  [FOCUS_NODE_ID]: adapterNodePath(FOCUS_NODE_ID),
  [STATUS_NODE_ID]: adapterNodePath(STATUS_NODE_ID),
});

const focusArgs = [
  { type: "s", value: "focused" },
  { type: "i", value: 1 },
  { type: "i", value: 0 },
  {
    type: "v",
    containedType: "u",
    value: { type: "u", value: FOCUS_STATE_BITSET },
  },
  {
    type: "a{sv}",
    entries: [
      {
        key: "state",
        containedType: "u",
        value: { type: "u", value: FOCUS_STATE_BITSET },
      },
    ],
  },
];

const announcementArgs = [
  { type: "s", value: ANNOUNCEMENT_TEXT },
  { type: "i", value: LIVE_POLITE },
  { type: "i", value: 0 },
  {
    type: "v",
    containedType: "s",
    value: { type: "s", value: ANNOUNCEMENT_TEXT },
  },
  {
    type: "a{sv}",
    entries: [
      {
        key: "live",
        containedType: "u",
        value: { type: "u", value: LIVE_POLITE },
      },
    ],
  },
];

export const EXPECTED_DELIVERED_CANONICAL = Object.freeze({
  focusState: {
    path: EXPECTED_PATHS[FOCUS_NODE_ID],
    interface: EVENT_INTERFACE,
    member: "StateChanged",
    signature: EVENT_SIGNATURE,
    args: focusArgs,
  },
  announcement: {
    path: EXPECTED_PATHS[STATUS_NODE_ID],
    interface: EVENT_INTERFACE,
    member: "Announcement",
    signature: EVENT_SIGNATURE,
    args: announcementArgs,
  },
});

export const EXPECTED_NORMALIZED_PROBE_LINES = Object.freeze([
  "NATIVE_PROBE availability=native-ready senderClass=unique-dbus-bus-name",
  `NATIVE_PATH node=${ROOT_ID} path=${EXPECTED_PATHS.root}`,
  `NATIVE_PATH node=${FOCUS_NODE_ID} path=${EXPECTED_PATHS[FOCUS_NODE_ID]}`,
  `NATIVE_PATH node=${STATUS_NODE_ID} path=${EXPECTED_PATHS[STATUS_NODE_ID]}`,
  "NATIVE_PUBLISH revision=1 nodes=3 result=ok",
  `NATIVE_FOCUS revision=1 node=${FOCUS_NODE_ID} result=ok`,
  `NATIVE_ANNOUNCE revision=1 node=${STATUS_NODE_ID} priority=polite message=${ANNOUNCEMENT_TEXT} result=ok`,
  "NATIVE_POST published_revision=1 live_nodes=3 publish_count=1 focus_requests=1 announcements=1 queued_actions=0 retained=0",
  "NATIVE_DISPOSE disposed=true retained=0 reason=disposed",
  "NATIVE_PROBE_DONE",
]);

export const EXPECTED_CANONICAL_FACTS = Object.freeze({
  normalizedProbeLines: EXPECTED_NORMALIZED_PROBE_LINES,
  deliveredEvents: EXPECTED_DELIVERED_CANONICAL,
});

export const EXACT_EXPECTED_OBJECTS = Object.freeze({
  probePaths: EXPECTED_PATHS,
  publish: { revision: 1, nodes: 3, result: "ok" },
  focus: { revision: 1, node: FOCUS_NODE_ID, result: "ok" },
  announcement: {
    revision: 1,
    node: STATUS_NODE_ID,
    priority: "polite",
    message: ANNOUNCEMENT_TEXT,
    result: "ok",
  },
  post: {
    published_revision: 1,
    live_nodes: 3,
    publish_count: 1,
    focus_requests: 1,
    announcements: 1,
    queued_actions: 0,
    retained: 0,
  },
  dispose: { disposed: true, retained: 0, reason: "disposed" },
  deliveredEvents: EXPECTED_DELIVERED_CANONICAL,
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
    return `[${value.map(item => canonicalJson(item)).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const keys = Object.keys(value).sort();
    return `{${keys
      .map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(",")}}`;
  }
  throw new Error(`canonical JSON cannot encode value of type ${typeof value}`);
}

export function fnv1a64Text(text) {
  let hash = 14695981039346656037n;
  const mask = (1n << 64n) - 1n;
  for (const byte of Buffer.from(text, "utf8")) {
    hash ^= BigInt(byte);
    hash = (hash * 1099511628211n) & mask;
  }
  return hash.toString(16).padStart(16, "0");
}

export function observationChecksum(observation) {
  return fnv1a64Text(canonicalJson(observation));
}

export function factsChecksum(facts) {
  return fnv1a64Text(canonicalJson(facts));
}
