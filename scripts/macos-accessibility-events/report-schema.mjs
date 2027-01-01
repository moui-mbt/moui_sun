#!/usr/bin/env node

// Shared schema constants and deterministic serialization for the bounded
// macOS NSAccessibility delivered announcement/focus notification probe.
// Ephemeral run identifiers, timestamps, process identifiers, paths, and
// window numbers live outside the normalized observation checksum.
import { createHash } from "node:crypto";

export const REPORT_SCHEMA_VERSION = 1;
export const REPORT_KIND =
  "moui-sun-accessibility-macos-nsaccessibility-delivered-events";
export const RAW_REPORT_KIND =
  "moui-sun-accessibility-macos-nsaccessibility-delivered-events-raw";
export const SUMMARY_KIND = `${REPORT_KIND}-summary`;
export const RAW_PROBE_CODES = Object.freeze({
  passed: 1,
  skipped: 2,
  failed: 3,
});
export const PROBE_EXIT_CODES = Object.freeze({
  passed: 0,
  skipped: 0,
  failed: 3,
});

export const PASS_BOUNDARY =
  "macos-hosted-runner-sun-nsaccessibility-adapter-delivered-announcement-focus-notifications-not-voiceover-not-inspector-not-os-focus-not-physical-desktop-L3";
export const SKIP_BOUNDARY =
  "macos-nsaccessibility-adapter-delivered-events-not-observed-on-host";

export const CHECKSUM_ALGORITHM = "sha256";
export const CHECKSUM_SCOPE =
  "canonical normalized delivered-event observation facts; ephemeral run identifiers, timestamps, process identifiers, paths, and window numbers excluded";
export const REQUIRED_RUNS = 2;

export const ROUTE =
  "scripts/macos-accessibility-events/macos-accessibility-events-probe.mjs";
export const VALIDATOR_ROUTE =
  "scripts/macos-accessibility-events/validate-report.mjs";
export const BUILD_ROUTE =
  "scripts/macos-accessibility-events/build-macos.sh";
export const PROBE_SOURCE =
  "scripts/macos-accessibility-events/macos_accessibility_events_probe.mm";
export const ADAPTER_SOURCE =
  "moui_sun_renderer/accessibility/macos/native/macos_accessibility.mm";
export const ENGINE_SOURCE =
  "moui_sun_renderer/accessibility/host_engine/native/accessibility_engine.c";
export const EXPORT_HEADER_SOURCE =
  "scripts/accessibility-desktop/macos_probe_exports.h";
export const BINARY_RELATIVE =
  "artifacts/macos-accessibility-events/build/macos-accessibility-events-probe-macos";
export const BUILD_STATUS_RELATIVE =
  "artifacts/macos-accessibility-events/build/build-status.json";
export const REPORT_RELATIVE = "artifacts/macos-accessibility-events/report.json";
export const REPEAT_REPORT_RELATIVE =
  "artifacts/macos-accessibility-events/repeat-report.json";
export const SUMMARY_RELATIVE =
  "artifacts/macos-accessibility-events/summary.json";

export const ANNOUNCE_MESSAGE = "Status ready";
export const ANNOUNCE_PRIORITY_NAME = "polite";
export const ANNOUNCE_PRIORITY_CODE = 0;
export const ANNOUNCE_MAC_PRIORITY_CONSTANT = "NSAccessibilityPriorityMedium";
export const ANNOUNCE_PRIORITY_VALUE = 50;
export const ANNOUNCE_NOTIFICATION_NAME = "AXAnnouncementRequested";
export const FOCUS_NOTIFICATION_NAME = "AXFocusedUIElementChanged";
export const OBSERVER_METHOD = "AXObserverCreateWithInfoCallback";
export const OBSERVER_PROCESS_RELATION = "in-process-self-observer";
export const OBSERVER_PUMP_MAX_MS = 6000;
export const OBSERVER_SETTLE_AFTER_REQUIRED_MS = 1000;
export const BRIDGE_DETACHED_REASON = "macOS bridge handle is not attached";
export const ACTIVATION_PUMP_MAX_MS = 10000;
export const ACTIVATION_MONITOR_INTERVAL_MS = 150;
export const ACTIVATION_MAX_ATTEMPTS = 128;
export const ACTIVATION_DIAGNOSTIC_CAP = 12;
export const ACTIVATION_MAX_DIAGNOSTICS_TOTAL = 24;
export const KEY_WINDOW_RECHECK_MAX_MS = 3000;

export const PASSED_REASON =
  "In-process self-pid AXObserver callbacks on the macOS host runner received Sun's posted NSAccessibility AXAnnouncementRequested and AXFocusedUIElementChanged notifications for the live-region announcement and revision-1 focus request, with the exact message/priority payload, retained button-element provenance, zero callback errors, and adapter/engine cleanup reporting zero retained element handles; not VoiceOver or another screen reader, not Accessibility Inspector/XCTest, not OS keyboard focus, not physical-desktop L3.";

export const KNOWN_SKIP_STAGES = Object.freeze([
  "platform",
  "tooling",
  "appkit-init",
  "window-session",
  "ax-permission",
  "observer-create",
  "observer-registration",
  "delivered-events-unobserved",
]);

export const KNOWN_FAILURE_STAGES = Object.freeze([
  "runtime",
  "engine",
  "publish",
  "bridge",
  "retained-elements",
  "observer-setup",
  "announce",
  "focus",
  "delivered-events-mismatch",
  "cleanup",
  "execution",
  "output",
  "validation",
]);

export const SKIP_CLEANUP_NULL_STAGES = Object.freeze([
  "platform",
  "tooling",
  "appkit-init",
]);

export const PASSED_CLAIMS = Object.freeze({
  deliveredAnnouncementObserved: true,
  deliveredFocusObserved: true,
  announcementPayloadObserved: true,
  announcementPriorityObserved: true,
  focusElementProvenanceObserved: true,
  observerRegistrationObserved: true,
  callbackErrorsZeroObserved: true,
  adapterCleanupObserved: true,
  voiceOverOrScreenReaderObserved: false,
  accessibilityInspectorObserved: false,
  osKeyboardFocusObserved: false,
  physicalDesktopL3Observed: false,
  accessibilityParityObserved: false,
  mobileBridgeObserved: false,
  timingClaimed: false,
  gatePassClaimed: false,
  superiorityClaimed: false,
});

export const ALL_FALSE_CLAIMS = Object.freeze(
  Object.fromEntries(Object.keys(PASSED_CLAIMS).map(key => [key, false])),
);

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
  "checksumScope",
  "checksum",
  "claims",
  "skipEvidence",
  "failureEvidence",
  "activationEvidence",
]);

export const RAW_REPORT_KEYS = Object.freeze([
  "schemaVersion",
  "kind",
  "probeCode",
  "status",
  "stage",
  "reason",
  "observation",
  "skipEvidence",
  "failureEvidence",
  "activationEvidence",
]);

export const SUMMARY_KEYS = Object.freeze([
  "schemaVersion",
  "kind",
  "platform",
  "status",
  "evidenceBoundary",
  "generatedAt",
  "runs",
  "report",
  "repeatReport",
  "logs",
  "checksumAlgorithm",
  "checksum",
  "repeatChecksum",
  "repeatStable",
  "repeatMismatch",
  "reason",
  "exitCode",
]);

export const SKIP_EVIDENCE_KEYS = Object.freeze([
  "reasonDetail",
  "environmentUnavailable",
  "cleanup",
]);

export const FAILURE_EVIDENCE_KEYS = Object.freeze(["detail", "cleanup"]);

export const OBSERVATION_KEYS = Object.freeze([
  "runtime",
  "hostSetup",
  "adapter",
  "tree",
  "requests",
  "observer",
  "deliveredEvents",
  "cleanup",
]);

export const RUNTIME_KEYS = Object.freeze([
  "platform",
  "macosVersion",
  "macosVersionString",
  "architecture",
  "appKitBundleIdentifier",
  "appKitBundleVersion",
  "appKitShortVersion",
  "windowServerSessionAvailable",
]);

export const HOST_SETUP_KEYS = Object.freeze([
  "nsApplicationAvailable",
  "activationPolicy",
  "activationPolicyOriginal",
  "activationPolicyAfter",
  "windowCreated",
  "windowOnScreen",
  "windowAlphaOne",
  "windowVisible",
  "windowKey",
  "keyWindowMatches",
  "windowServerSessionAvailable",
  "activationBudgetExhausted",
  "activationFailed",
  "keyWindowReadyObserved",
  "keyWindowRecheckReady",
]);

export const ACTIVATION_EVIDENCE_KEYS = Object.freeze([
  "activationPolicyOriginal",
  "activationPolicyAfter",
  "windowOnScreen",
  "windowAlphaOne",
  "pumpMaxMs",
  "monitorIntervalMs",
  "maxAttempts",
  "attemptCount",
  "elapsedMs",
  "diagnosticsEmitted",
  "diagnosticsSuppressed",
  "diagnosticsCap",
  "budgetExhausted",
  "activationFailed",
  "timerMonitorScheduled",
  "deadlineTimerScheduled",
  "appRunExecuted",
  "keyWindowReadyObserved",
  "keyWindowRecheckAttemptCount",
  "keyWindowRecheckElapsedMs",
  "keyWindowRecheckBudgetExhausted",
  "keyWindowRecheckReady",
]);

export const ADAPTER_KEYS = Object.freeze([
  "apiProbeCode",
  "apiProbeReason",
  "bridgeHandleCreated",
  "retainedElementHandles",
  "retainedElementCount",
  "publishStatus",
  "publishAccepted",
  "announceStatus",
  "announceAccepted",
  "focusStatus",
  "focusAccepted",
]);

export const RETAINED_HANDLE_KEYS = Object.freeze(["nodeId", "retained"]);

export const TREE_KEYS = Object.freeze(["revision", "nodeCount", "nodes"]);
export const TREE_NODE_KEYS = Object.freeze([
  "id",
  "engineRole",
  "macRole",
  "label",
  "description",
  "enabled",
  "visible",
  "liveRegion",
  "actions",
]);

export const REQUESTS_KEYS = Object.freeze(["order", "announce", "focus"]);
export const ANNOUNCE_REQUEST_KEYS = Object.freeze([
  "sequence",
  "nodeId",
  "revision",
  "liveRegion",
  "priorityCode",
  "priorityName",
  "macPriorityConstant",
  "priorityValue",
  "message",
  "notificationName",
]);
export const FOCUS_REQUEST_KEYS = Object.freeze([
  "sequence",
  "nodeId",
  "revision",
  "engineRole",
  "macRole",
  "label",
  "description",
  "enabled",
  "focusable",
  "notificationName",
]);

export const OBSERVER_KEYS = Object.freeze([
  "method",
  "processRelation",
  "observerTargetPidMatchesSelf",
  "axIsProcessTrusted",
  "observerCreated",
  "applicationElementCreated",
  "runLoopSourceAdded",
  "pumpMaxMs",
  "settleAfterRequiredMs",
  "settleCompleted",
  "pumpTimedOut",
  "overflowed",
  "registrations",
]);

export const REGISTRATION_KEYS = Object.freeze([
  "order",
  "notificationName",
  "target",
  "api",
  "errorCode",
  "errorName",
  "succeeded",
]);

export const DELIVERED_EVENTS_KEYS = Object.freeze([
  "callbackCount",
  "callbackErrorCount",
  "events",
]);

export const EVENT_KEYS = Object.freeze([
  "callbackSequence",
  "notificationName",
  "correlation",
  "payload",
  "affectedElement",
  "callbackErrors",
  "callbackErrorCount",
]);

export const ANNOUNCE_CORRELATION_KEYS = Object.freeze([
  "request",
  "requestSequence",
  "requestNodeId",
  "requestRevision",
  "requestLiveRegion",
  "requestMessage",
  "requestPriorityName",
  "expectedNotificationName",
]);

export const FOCUS_CORRELATION_KEYS = Object.freeze([
  "request",
  "requestSequence",
  "requestNodeId",
  "requestRevision",
  "expectedNotificationName",
]);

export const PAYLOAD_KEYS = Object.freeze([
  "infoDictionaryPresent",
  "rawKeys",
  "messageObserved",
  "message",
  "priorityObserved",
  "priorityValue",
  "priorityType",
  "priorityLevel",
]);

export const AFFECTED_ELEMENT_KEYS = Object.freeze([
  "pidMatchesObserverTarget",
  "elementQueries",
  "roleObserved",
  "role",
  "titleObserved",
  "title",
  "descriptionObserved",
  "description",
  "focusedObserved",
  "focused",
]);

export const ELEMENT_QUERY_KEYS = Object.freeze([
  "attribute",
  "errorCode",
  "errorName",
  "observed",
]);

export const CALLBACK_ERROR_KEYS = Object.freeze([
  "operation",
  "errorCode",
  "errorName",
]);

export const CLEANUP_KEYS = Object.freeze([
  "adapterCreated",
  "adapterDisposed",
  "bridgeDetachVerified",
  "bridgeDetachReason",
  "engineCreated",
  "engineDisposed",
  "retainedElementsBeforeDispose",
  "retainedElementsAfterDispose",
  "retainedHandlesAfterDispose",
  "observerCreated",
  "observerNotificationsRemoved",
  "runLoopSourceRemoved",
  "observerReleased",
  "windowCreated",
  "windowClosed",
  "activationPolicyRestored",
  "activationMonitorInvalidated",
]);

export const EXPECTED_RUNTIME_IDENTITIES = Object.freeze({
  platform: "macos",
  appKitBundleIdentifier: "com.apple.AppKit",
});

export const EXPECTED_TREE_NODES = Object.freeze([
  Object.freeze({
    id: "root",
    engineRole: "dialog",
    macRole: "AXWindow",
    label: "MoUI Sun macOS Accessibility Events Probe",
    description: "",
    enabled: true,
    visible: true,
    liveRegion: "off",
    actions: Object.freeze([]),
  }),
  Object.freeze({
    id: "button",
    engineRole: "button",
    macRole: "AXButton",
    label: "Save",
    description: "Save changes",
    enabled: true,
    visible: true,
    liveRegion: "off",
    actions: Object.freeze(["press", "focus"]),
  }),
  Object.freeze({
    id: "status",
    engineRole: "static_text",
    macRole: "AXStaticText",
    label: "Status",
    description: "",
    enabled: true,
    visible: true,
    liveRegion: "polite",
    actions: Object.freeze(["focus"]),
  }),
]);

export const EXPECTED_REQUESTS = Object.freeze({
  order: Object.freeze(["announce", "focus"]),
  announce: Object.freeze({
    sequence: 1,
    nodeId: "status",
    revision: 1,
    liveRegion: "polite",
    priorityCode: ANNOUNCE_PRIORITY_CODE,
    priorityName: ANNOUNCE_PRIORITY_NAME,
    macPriorityConstant: ANNOUNCE_MAC_PRIORITY_CONSTANT,
    priorityValue: ANNOUNCE_PRIORITY_VALUE,
    message: ANNOUNCE_MESSAGE,
    notificationName: ANNOUNCE_NOTIFICATION_NAME,
  }),
  focus: Object.freeze({
    sequence: 2,
    nodeId: "button",
    revision: 1,
    engineRole: "button",
    macRole: "AXButton",
    label: "Save",
    description: "Save changes",
    enabled: true,
    focusable: true,
    notificationName: FOCUS_NOTIFICATION_NAME,
  }),
});

export const EXPECTED_REGISTRATIONS = Object.freeze([
  Object.freeze({
    order: 1,
    notificationName: ANNOUNCE_NOTIFICATION_NAME,
    target: "application-element",
    api: "AXObserverAddNotification",
    errorCode: 0,
    errorName: "kAXErrorSuccess",
    succeeded: true,
  }),
  Object.freeze({
    order: 2,
    notificationName: FOCUS_NOTIFICATION_NAME,
    target: "application-element",
    api: "AXObserverAddNotification",
    errorCode: 0,
    errorName: "kAXErrorSuccess",
    succeeded: true,
  }),
]);

export const AX_PRIORITY_LEVEL_BY_VALUE = Object.freeze({
  10: "low",
  50: "medium",
  90: "high",
});

export function accessibilityPriorityLevel(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }
  return Object.hasOwn(AX_PRIORITY_LEVEL_BY_VALUE, String(value))
    ? AX_PRIORITY_LEVEL_BY_VALUE[String(value)]
    : null;
}

const elementQuery = (attribute, observed) =>
  Object.freeze({
    attribute,
    errorCode: 0,
    errorName: "kAXErrorSuccess",
    observed,
  });

export const EXPECTED_ANNOUNCE_PAYLOAD = Object.freeze({
  infoDictionaryPresent: true,
  rawKeys: Object.freeze(["AXAnnouncementKey", "AXPriorityKey"]),
  messageObserved: true,
  message: ANNOUNCE_MESSAGE,
  priorityObserved: true,
  priorityValue: ANNOUNCE_PRIORITY_VALUE,
  priorityType: "number",
  priorityLevel: "medium",
});

export const EXPECTED_FOCUS_PAYLOAD = Object.freeze({
  infoDictionaryPresent: false,
  rawKeys: Object.freeze([]),
  messageObserved: false,
  message: null,
  priorityObserved: false,
  priorityValue: null,
  priorityType: null,
  priorityLevel: null,
});

export const EXPECTED_ANNOUNCE_ELEMENT = Object.freeze({
  pidMatchesObserverTarget: true,
  elementQueries: Object.freeze([
    elementQuery("AXUIElementGetPid", true),
    elementQuery("AXRole", true),
  ]),
  roleObserved: true,
  role: "AXApplication",
  titleObserved: false,
  title: null,
  descriptionObserved: false,
  description: null,
  focusedObserved: false,
  focused: null,
});

export const EXPECTED_FOCUS_ELEMENT = Object.freeze({
  pidMatchesObserverTarget: true,
  elementQueries: Object.freeze([
    elementQuery("AXUIElementGetPid", true),
    elementQuery("AXRole", true),
    elementQuery("AXTitle", true),
    elementQuery("AXDescription", true),
    elementQuery("AXFocused", true),
  ]),
  roleObserved: true,
  role: "AXButton",
  titleObserved: true,
  title: "Save",
  descriptionObserved: true,
  description: "Save changes",
  focusedObserved: true,
  focused: true,
});

export const EXPECTED_ANNOUNCE_CORRELATION = Object.freeze({
  request: "announce",
  requestSequence: 1,
  requestNodeId: "status",
  requestRevision: 1,
  requestLiveRegion: "polite",
  requestMessage: ANNOUNCE_MESSAGE,
  requestPriorityName: ANNOUNCE_PRIORITY_NAME,
  expectedNotificationName: ANNOUNCE_NOTIFICATION_NAME,
});

export const EXPECTED_FOCUS_CORRELATION = Object.freeze({
  request: "focus",
  requestSequence: 2,
  requestNodeId: "button",
  requestRevision: 1,
  expectedNotificationName: FOCUS_NOTIFICATION_NAME,
});

export const EXPECTED_ANNOUNCE_EVENT = Object.freeze({
  callbackSequence: 1,
  notificationName: ANNOUNCE_NOTIFICATION_NAME,
  correlation: EXPECTED_ANNOUNCE_CORRELATION,
  payload: EXPECTED_ANNOUNCE_PAYLOAD,
  affectedElement: EXPECTED_ANNOUNCE_ELEMENT,
  callbackErrors: Object.freeze([]),
  callbackErrorCount: 0,
});

export const EXPECTED_FOCUS_EVENT = Object.freeze({
  callbackSequence: 2,
  notificationName: FOCUS_NOTIFICATION_NAME,
  correlation: EXPECTED_FOCUS_CORRELATION,
  payload: EXPECTED_FOCUS_PAYLOAD,
  affectedElement: EXPECTED_FOCUS_ELEMENT,
  callbackErrors: Object.freeze([]),
  callbackErrorCount: 0,
});

export const EXPECTED_DELIVERED_EVENTS = Object.freeze({
  callbackCount: 2,
  callbackErrorCount: 0,
  events: Object.freeze([EXPECTED_ANNOUNCE_EVENT, EXPECTED_FOCUS_EVENT]),
});

export const EXPECTED_RETAINED_HANDLES_BEFORE = Object.freeze([
  Object.freeze({ nodeId: "root", retained: true }),
  Object.freeze({ nodeId: "button", retained: true }),
  Object.freeze({ nodeId: "status", retained: true }),
]);

export const EXPECTED_RETAINED_HANDLES_AFTER = Object.freeze([
  Object.freeze({ nodeId: "root", retained: false }),
  Object.freeze({ nodeId: "button", retained: false }),
  Object.freeze({ nodeId: "status", retained: false }),
]);

export const EXPECTED_PASS_CLEANUP = Object.freeze({
  adapterCreated: true,
  adapterDisposed: true,
  bridgeDetachVerified: true,
  bridgeDetachReason: BRIDGE_DETACHED_REASON,
  engineCreated: true,
  engineDisposed: true,
  retainedElementsBeforeDispose: 3,
  retainedElementsAfterDispose: 0,
  retainedHandlesAfterDispose: EXPECTED_RETAINED_HANDLES_AFTER,
  observerCreated: true,
  observerNotificationsRemoved: true,
  runLoopSourceRemoved: true,
  observerReleased: true,
  windowCreated: true,
  windowClosed: true,
  activationPolicyRestored: true,
  activationMonitorInvalidated: true,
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

export function canonicalObservation(observation) {
  if (
    observation === null ||
    typeof observation !== "object" ||
    Array.isArray(observation)
  ) {
    return observation;
  }
  const copy =
    typeof structuredClone === "function"
      ? structuredClone(observation)
      : JSON.parse(JSON.stringify(observation));
  const deliveredEvents = copy.deliveredEvents;
  if (
    deliveredEvents === null ||
    typeof deliveredEvents !== "object" ||
    Array.isArray(deliveredEvents) ||
    !Array.isArray(deliveredEvents.events)
  ) {
    return copy;
  }
  const ordered = deliveredEvents.events
    .map((event, index) => ({ event, index }))
    .sort((first, second) => {
      const firstSequence =
        first.event?.correlation?.requestSequence ?? Number.MAX_SAFE_INTEGER;
      const secondSequence =
        second.event?.correlation?.requestSequence ?? Number.MAX_SAFE_INTEGER;
      if (firstSequence !== secondSequence) {
        return firstSequence - secondSequence;
      }
      return first.index - second.index;
    })
    .map(({ event }, index) => ({
      ...event,
      callbackSequence: index + 1,
    }));
  deliveredEvents.events = ordered;
  return copy;
}

export function observationChecksum(observation) {
  return createHash("sha256")
    .update(Buffer.from(canonicalJson(canonicalObservation(observation)), "utf8"))
    .digest("hex");
}

export function canonicalSkipFacts(skipEvidence) {
  if (skipEvidence === null || skipEvidence === undefined) {
    return null;
  }
  return {
    reasonDetail: skipEvidence.reasonDetail,
    environmentUnavailable: skipEvidence.environmentUnavailable,
    cleanup: skipEvidence.cleanup ?? null,
  };
}

export function canonicalActivationFacts(activationEvidence) {
  if (
    activationEvidence === null ||
    activationEvidence === undefined ||
    typeof activationEvidence !== "object" ||
    Array.isArray(activationEvidence)
  ) {
    return activationEvidence ?? null;
  }
  return {
    activationPolicyOriginal: activationEvidence.activationPolicyOriginal,
    activationPolicyAfter: activationEvidence.activationPolicyAfter,
    windowOnScreen: activationEvidence.windowOnScreen,
    windowAlphaOne: activationEvidence.windowAlphaOne,
    pumpMaxMs: activationEvidence.pumpMaxMs,
    monitorIntervalMs: activationEvidence.monitorIntervalMs,
    maxAttempts: activationEvidence.maxAttempts,
    diagnosticsCap: activationEvidence.diagnosticsCap,
    budgetExhausted: activationEvidence.budgetExhausted,
    activationFailed: activationEvidence.activationFailed,
    timerMonitorScheduled: activationEvidence.timerMonitorScheduled,
    deadlineTimerScheduled: activationEvidence.deadlineTimerScheduled,
    appRunExecuted: activationEvidence.appRunExecuted,
    keyWindowReadyObserved: activationEvidence.keyWindowReadyObserved,
    keyWindowRecheckBudgetExhausted:
      activationEvidence.keyWindowRecheckBudgetExhausted,
    keyWindowRecheckReady: activationEvidence.keyWindowRecheckReady,
  };
}

export function canonicalFailureFacts(failureEvidence) {
  if (failureEvidence === null || failureEvidence === undefined) {
    return null;
  }
  return {
    detail: failureEvidence.detail,
    cleanup: failureEvidence.cleanup ?? null,
  };
}
