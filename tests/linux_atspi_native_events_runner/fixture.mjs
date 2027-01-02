import {
  ANNOUNCEMENT_TEXT,
  CHECKSUM_ALGORITHM,
  CLEAR_BOUNDARY_FLAGS,
  COMMAND,
  DBUS_WRAPPER,
  EVIDENCE_BOUNDARY,
  EVENT_INTERFACE,
  EVENT_SIGNATURE,
  EXACT_EXPECTED_OBJECTS,
  EXPECTED_CANONICAL_FACTS,
  EXPECTED_DELIVERED_CANONICAL,
  EXPECTED_NORMALIZED_PROBE_LINES,
  EXPECTED_PATHS,
  FOCUS_NODE_ID,
  GET_ADDRESS_METHOD,
  LIVE_POLITE,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  REQUIRED_BOUNDARY_FLAGS,
  SKIP_BOUNDARY,
  STATUS_NODE_ID,
  SUBSCRIPTION_SCOPE,
  XVFB_SCREEN,
  XVFB_WRAPPER,
  observationChecksum,
} from "../../scripts/linux-atspi-native-events/report-schema.mjs";

const clone = value => structuredClone(value);
const timestamp = "2026-12-31T23:59:58.000Z";
const runtimeDir = "/tmp/moui-linux-native-events-fixture";

export function makePassedReport({
  runId = "run-1",
  sender = ":1.3",
  generatedAt = timestamp,
} = {}) {
  const deliveredEvents = {
    focusState: {
      ...clone(EXPECTED_DELIVERED_CANONICAL.focusState),
      sender,
    },
    announcement: {
      ...clone(EXPECTED_DELIVERED_CANONICAL.announcement),
      sender,
    },
  };
  const canonicalFacts = clone(EXPECTED_CANONICAL_FACTS);
  const paths = clone(EXPECTED_PATHS);
  const stdoutLines = [
    `NATIVE_PROBE availability=native-ready sender=${sender}`,
    ...EXPECTED_NORMALIZED_PROBE_LINES.slice(1),
  ];
  const observation = {
    probe: {
      availability: "native-ready",
      sender,
      senderKind: "unique-dbus-bus-name",
      exitCode: 0,
      stdoutLines,
      normalizedLines: clone(EXPECTED_NORMALIZED_PROBE_LINES),
      paths,
      publish: clone(EXACT_EXPECTED_OBJECTS.publish),
      focus: clone(EXACT_EXPECTED_OBJECTS.focus),
      announcement: clone(EXACT_EXPECTED_OBJECTS.announcement),
      post: clone(EXACT_EXPECTED_OBJECTS.post),
      dispose: clone(EXACT_EXPECTED_OBJECTS.dispose),
      done: true,
    },
    listener: {
      pid: 900102,
      subscribed: true,
      readyAt: "2026-12-31T23:59:59.100Z",
      subscriptionScope: SUBSCRIPTION_SCOPE,
      readyBeforeProbeStart: true,
    },
    deliveredEvents,
    senderProvenance: {
      probeReportedSender: sender,
      focusStateSender: sender,
      announcementSender: sender,
      matchesProbeReportedSender: true,
      senderKind: "unique-dbus-bus-name",
    },
    callbackErrors: [],
    rawEventCount: 2,
    unrelatedEventCount: 0,
    unrelatedEvents: [],
    unrelatedEventsTruncated: false,
    unexpectedSunEvents: [],
    canonicalFacts,
  };
  const environment = {
    xvfb: {
      wrapper: "xvfb-run",
      version: "2:21.1.12-1ubuntu1.9",
      display: ":101",
      screen: XVFB_SCREEN,
      private: true,
    },
    dbus: {
      wrapper: DBUS_WRAPPER,
      version: "1.14.10",
      sessionBusAddress:
        "unix:path=/tmp/dbus-fixture-child,guid=0123456789abcdef0123456789abcdef",
      sessionBusPrivate: true,
      parentSessionBusAddress: "unix:path=/run/user/1000/bus",
      childSessionBusAddressDiffersFromParent: true,
      accessibilityBusAddress:
        "unix:path=/tmp/moui-linux-native-events-fixture/at-spi/bus_101,guid=abcdef0123456789abcdef0123456789",
      accessibilityBusAddressKind: "unix:path",
      accessibilityBusAddressUnderPrivateRuntimeDir: true,
      getAddressMethod: GET_ADDRESS_METHOD,
      registryActive: true,
      accessibilityDaemonPids: [900004, 900005],
      registryDaemonPids: [900006],
    },
    runtime: {
      privateRuntimeDir: runtimeDir,
      removedAfterRun: true,
      leftoverPidsAfterExit: [],
    },
    versions: {
      toolkitName: "gtk",
      toolkitVersion: "3.24.41",
      atspiVersion: "2.52.0",
      giVersion: "3.48.2",
      pythonVersion: "3.12.3",
    },
    processes: {
      helperPid: 900001,
      listenerPid: 900102,
      probePid: 900103,
      separateListenerProcess: true,
      helperStartedBeforeListener: true,
      listenerSubscribedBeforeProbe: true,
      listenerReadyAt: "2026-12-31T23:59:59.100Z",
      probeStartedAt: "2026-12-31T23:59:59.200Z",
      probeStderr: "",
      listenerExitCode: 0,
      helperExitCode: 0,
      probeExitCode: 0,
    },
    cleanup: {
      complete: true,
      cleanupComplete: true,
      killedPids: [900001, 900102],
      sessionLeftoverPids: [],
    },
  };
  const report = {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    status: "passed",
    evidenceBoundary: EVIDENCE_BOUNDARY,
    generatedAt,
    runId,
    stage: null,
    reason:
      "separate listener observed Sun adapter focus StateChanged and Announcement events; probe exited cleanly with zero retained nodes",
    command: COMMAND,
    environment,
    observation,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksum: observationChecksum(observation),
    claims: clone(REQUIRED_BOUNDARY_FLAGS),
  };
  return report;
}

export function makeSkippedReport({
  runId = "run-1",
  stage = "display",
  reason = "SKIP: GTK3 helper could not use the private Xvfb display",
  generatedAt = timestamp,
} = {}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    status: "skipped",
    evidenceBoundary: SKIP_BOUNDARY,
    generatedAt,
    runId,
    stage,
    reason,
    command: COMMAND,
    environment: null,
    observation: null,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksum: null,
    claims: clone(CLEAR_BOUNDARY_FLAGS),
  };
}

export function makeFailedReport({
  runId = "run-1",
  reason = "listener did not observe required Sun adapter events",
  generatedAt = timestamp,
} = {}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    status: "failed",
    evidenceBoundary: null,
    generatedAt,
    runId,
    stage: null,
    reason,
    command: COMMAND,
    environment: null,
    observation: null,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksum: null,
    claims: clone(CLEAR_BOUNDARY_FLAGS),
  };
}

export function makeUnrelatedEvent({
  sender = "org.freedesktop.DBus",
  path = "/org/freedesktop/DBus",
  interfaceName = "org.freedesktop.DBus",
  member = "NameOwnerChanged",
  signature = "(sss)",
  args = [
    { type: "s", value: ":1.3" },
    { type: "s", value: "" },
    { type: "s", value: ":1.3" },
  ],
} = {}) {
  return {
    arrivalOrder: 0,
    receivedAt: "2026-12-31T23:59:59.150Z",
    sender,
    path,
    interface: interfaceName,
    member,
    signature,
    args: clone(args),
  };
}

export const fixtureRuntimeDir = runtimeDir;
export const fixtureSender = ":1.3";
export const fixtureAnnouncement = ANNOUNCEMENT_TEXT;
export const fixtureFocusBitset = EXACT_EXPECTED_OBJECTS.deliveredEvents.focusState.args[3].value.value;
export const fixtureLivePolite = LIVE_POLITE;
export const fixtureFocusPath = EXPECTED_PATHS[FOCUS_NODE_ID];
export const fixtureStatusPath = EXPECTED_PATHS[STATUS_NODE_ID];
export const fixtureEventInterface = EVENT_INTERFACE;
export const fixtureEventSignature = EVENT_SIGNATURE;
export const fixtureCommand = COMMAND;
export const fixtureXvfbWrapper = XVFB_WRAPPER;
