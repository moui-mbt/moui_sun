import {
  ACTIVATION_DIAGNOSTIC_CAP,
  ACTIVATION_MAX_ATTEMPTS,
  ACTIVATION_MONITOR_INTERVAL_MS,
  ACTIVATION_PUMP_MAX_MS,
  ALL_FALSE_CLAIMS,
  ANNOUNCE_NOTIFICATION_NAME,
  ANNOUNCE_PRIORITY_CODE,
  ANNOUNCE_PRIORITY_NAME,
  ANNOUNCE_PRIORITY_VALUE,
  ANNOUNCE_MAC_PRIORITY_CONSTANT,
  ANNOUNCE_MESSAGE,
  CHECKSUM_ALGORITHM,
  CHECKSUM_SCOPE,
  EXPECTED_DELIVERED_EVENTS,
  EXPECTED_PASS_CLEANUP,
  EXPECTED_REGISTRATIONS,
  EXPECTED_REQUESTS,
  EXPECTED_RETAINED_HANDLES_BEFORE,
  EXPECTED_TREE_NODES,
  FOCUS_NOTIFICATION_NAME,
  KEY_WINDOW_RECHECK_MAX_MS,
  OBSERVER_METHOD,
  OBSERVER_PROCESS_RELATION,
  OBSERVER_PUMP_MAX_MS,
  OBSERVER_SETTLE_AFTER_REQUIRED_MS,
  PASSED_CLAIMS,
  PASSED_REASON,
  PASS_BOUNDARY,
  RAW_PROBE_CODES,
  RAW_REPORT_KEYS,
  RAW_REPORT_KIND,
  REPORT_KEYS,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  REQUIRED_RUNS,
  SKIP_BOUNDARY,
  SUMMARY_KIND,
  canonicalObservation,
  observationChecksum,
} from "../../scripts/macos-accessibility-events/report-schema.mjs";

export const clone = value => structuredClone(value);

export function validObservation() {
  return {
    runtime: {
      platform: "macos",
      macosVersion: "15.4.1",
      macosVersionString: "Version 15.4.1 (Build 24E263)",
      architecture: "arm64",
      appKitBundleIdentifier: "com.apple.AppKit",
      appKitBundleVersion: "2486.10",
      appKitShortVersion: "15.4",
      windowServerSessionAvailable: true,
    },
    hostSetup: {
      nsApplicationAvailable: true,
      activationPolicy: "regular",
      activationPolicyOriginal: "accessory",
      activationPolicyAfter: "regular",
      windowCreated: true,
      windowOnScreen: true,
      windowAlphaOne: true,
      windowVisible: true,
      windowKey: true,
      keyWindowMatches: true,
      windowServerSessionAvailable: true,
      activationBudgetExhausted: false,
      activationFailed: false,
      keyWindowReadyObserved: true,
      keyWindowRecheckReady: true,
    },
    adapter: {
      apiProbeCode: 1,
      apiProbeReason:
        "NSAccessibilityElement runtime class available; probe fixture",
      bridgeHandleCreated: true,
      retainedElementHandles: clone(EXPECTED_RETAINED_HANDLES_BEFORE),
      retainedElementCount: 3,
      publishStatus: 0,
      publishAccepted: true,
      announceStatus: 0,
      announceAccepted: true,
      focusStatus: 0,
      focusAccepted: true,
    },
    tree: {
      revision: 1,
      nodeCount: EXPECTED_TREE_NODES.length,
      nodes: clone(EXPECTED_TREE_NODES),
    },
    requests: clone(EXPECTED_REQUESTS),
    observer: {
      method: OBSERVER_METHOD,
      processRelation: OBSERVER_PROCESS_RELATION,
      observerTargetPidMatchesSelf: true,
      axIsProcessTrusted: true,
      observerCreated: true,
      applicationElementCreated: true,
      runLoopSourceAdded: true,
      pumpMaxMs: OBSERVER_PUMP_MAX_MS,
      settleAfterRequiredMs: OBSERVER_SETTLE_AFTER_REQUIRED_MS,
      settleCompleted: true,
      pumpTimedOut: false,
      overflowed: false,
      registrations: clone(EXPECTED_REGISTRATIONS),
    },
    deliveredEvents: clone(EXPECTED_DELIVERED_EVENTS),
    cleanup: clone(EXPECTED_PASS_CLEANUP),
  };
}

export function validActivationEvidence(overrides = {}) {
  return {
    activationPolicyOriginal: "accessory",
    activationPolicyAfter: "regular",
    windowOnScreen: true,
    windowAlphaOne: true,
    pumpMaxMs: ACTIVATION_PUMP_MAX_MS,
    monitorIntervalMs: ACTIVATION_MONITOR_INTERVAL_MS,
    maxAttempts: ACTIVATION_MAX_ATTEMPTS,
    attemptCount: 1,
    elapsedMs: 120,
    diagnosticsEmitted: 1,
    diagnosticsSuppressed: 0,
    diagnosticsCap: ACTIVATION_DIAGNOSTIC_CAP,
    budgetExhausted: false,
    activationFailed: false,
    timerMonitorScheduled: true,
    deadlineTimerScheduled: false,
    appRunExecuted: false,
    keyWindowReadyObserved: true,
    keyWindowRecheckAttemptCount: 1,
    keyWindowRecheckElapsedMs: 120,
    keyWindowRecheckBudgetExhausted: false,
    keyWindowRecheckReady: true,
    ...overrides,
  };
}

export function windowSessionActivationEvidence(overrides = {}) {
  return validActivationEvidence({
    attemptCount: 68,
    elapsedMs: 10050,
    diagnosticsEmitted: 12,
    diagnosticsSuppressed: 12,
    budgetExhausted: true,
    timerMonitorScheduled: true,
    deadlineTimerScheduled: true,
    appRunExecuted: true,
    keyWindowReadyObserved: false,
    keyWindowRecheckAttemptCount: 0,
    keyWindowRecheckElapsedMs: 0,
    keyWindowRecheckBudgetExhausted: false,
    keyWindowRecheckReady: false,
    ...overrides,
  });
}

export function activationRuntimeFailureEvidence(overrides = {}) {
  return validActivationEvidence({
    attemptCount: 1,
    elapsedMs: 150,
    diagnosticsEmitted: 1,
    budgetExhausted: false,
    activationFailed: true,
    timerMonitorScheduled: false,
    deadlineTimerScheduled: false,
    appRunExecuted: false,
    keyWindowReadyObserved: false,
    keyWindowRecheckAttemptCount: 0,
    keyWindowRecheckElapsedMs: 0,
    keyWindowRecheckBudgetExhausted: false,
    keyWindowRecheckReady: false,
    ...overrides,
  });
}

export const ACTIVATION_RECHECK_MAX_MS = KEY_WINDOW_RECHECK_MAX_MS;

export function validRawPassed() {
  const observation = validObservation();
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: RAW_REPORT_KIND,
    probeCode: RAW_PROBE_CODES.passed,
    status: "passed",
    stage: null,
    reason: PASSED_REASON,
    observation,
    skipEvidence: null,
    failureEvidence: null,
    activationEvidence: clone(validActivationEvidence()),
  };
}

export function validCleanup() {
  return clone(EXPECTED_PASS_CLEANUP);
}

export function windowOnlyCleanup() {
  return {
    adapterCreated: false,
    adapterDisposed: false,
    bridgeDetachVerified: false,
    bridgeDetachReason: "",
    engineCreated: false,
    engineDisposed: false,
    retainedElementsBeforeDispose: 0,
    retainedElementsAfterDispose: 0,
    retainedHandlesAfterDispose: [],
    observerCreated: false,
    observerNotificationsRemoved: false,
    runLoopSourceRemoved: false,
    observerReleased: false,
    windowCreated: true,
    windowClosed: true,
    activationPolicyRestored: true,
    activationMonitorInvalidated: true,
  };
}

export function nothingCleanup() {
  return {
    adapterCreated: false,
    adapterDisposed: false,
    bridgeDetachVerified: false,
    bridgeDetachReason: "",
    engineCreated: false,
    engineDisposed: false,
    retainedElementsBeforeDispose: 0,
    retainedElementsAfterDispose: 0,
    retainedHandlesAfterDispose: [],
    observerCreated: false,
    observerNotificationsRemoved: false,
    runLoopSourceRemoved: false,
    observerReleased: false,
    windowCreated: false,
    windowClosed: false,
    activationPolicyRestored: true,
    activationMonitorInvalidated: true,
  };
}

export const SKIP_DETAIL_BY_STAGE = Object.freeze({
  platform:
    "macOS NSAccessibility delivered-events probe requires a macOS host runner (platform=linux)",
  tooling:
    "macOS toolchain (xcrun, clang++, AppKit SDK) is unavailable and the probe binary is unavailable",
  "appkit-init":
    "macOS AppKit availability probe failed; NSApplication availability is unavailable",
  "window-session":
    "NSApplication could not establish a visible key window in the macOS GUI session/WindowServer context",
  "ax-permission":
    "AXIsProcessTrusted returned false; AX API accessibility permission is unavailable or untrusted",
  "observer-create":
    "AXObserverCreateWithInfoCallback failed; AX observer creation is unavailable",
  "observer-registration":
    "AXObserverAddNotification registration failed; AX API disabled/denied and registration unavailable",
  "delivered-events-unobserved":
    "AXObserver callbacks did not observe any delivered notification within the bounded pump; callback count was 0",
});

export function cleanupForSkipStage(stage) {
  if (["platform", "tooling", "appkit-init"].includes(stage)) {
    return null;
  }
  if (stage === "window-session" || stage === "ax-permission") {
    return windowOnlyCleanup();
  }
  return validCleanup();
}

export function activationEvidenceForSkipStage(stage, cleanup) {
  if (["platform", "tooling", "appkit-init"].includes(stage) || cleanup === null) {
    return null;
  }
  if (stage === "window-session" && cleanup.windowCreated === true) {
    return windowSessionActivationEvidence();
  }
  return validActivationEvidence({
    keyWindowReadyObserved: true,
    keyWindowRecheckAttemptCount: 0,
    keyWindowRecheckElapsedMs: 0,
    keyWindowRecheckBudgetExhausted: false,
    keyWindowRecheckReady: false,
  });
}

export function validRawSkipped(stage = "window-session", overrides = {}) {
  const reasonDetail = overrides.reasonDetail ?? SKIP_DETAIL_BY_STAGE[stage];
  const cleanup =
    overrides.cleanup !== undefined
      ? overrides.cleanup
      : cleanupForSkipStage(stage);
  const activationEvidence =
    overrides.activationEvidence !== undefined
      ? overrides.activationEvidence
      : activationEvidenceForSkipStage(stage, cleanup);
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: RAW_REPORT_KIND,
    probeCode: RAW_PROBE_CODES.skipped,
    status: "skipped",
    stage,
    reason: `SKIP: ${reasonDetail}`,
    observation: null,
    skipEvidence: {
      reasonDetail,
      environmentUnavailable: true,
      cleanup,
    },
    failureEvidence: null,
    activationEvidence,
  };
}

export function validRawFailed(overrides = {}) {
  const detail =
    overrides.detail ??
    "Observer callbacks did not match the requested Sun announcement/focus delivery: callbackCount=1";
  const stage = overrides.stage ?? "delivered-events-mismatch";
  const cleanup =
    overrides.cleanup !== undefined ? overrides.cleanup : nothingCleanup();
  const activationEvidence =
    overrides.activationEvidence !== undefined
      ? overrides.activationEvidence
      : null;
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: RAW_REPORT_KIND,
    probeCode: RAW_PROBE_CODES.failed,
    status: "failed",
    stage,
    reason: `FAIL: ${detail}`,
    observation: null,
    skipEvidence: null,
    failureEvidence: {
      detail,
      cleanup,
    },
    activationEvidence,
  };
}

export function passedReport(
  observation = validObservation(),
  activationEvidence = validActivationEvidence(),
) {
  const canonical = canonicalObservation(observation);
  const checksum = observationChecksum(canonical);
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform: "macos",
    status: "passed",
    evidenceBoundary: PASS_BOUNDARY,
    generatedAt: "2027-01-01T00:00:00.000Z",
    runId: "run-1",
    stage: null,
    reason: PASSED_REASON,
    observation: canonical,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksumScope: CHECKSUM_SCOPE,
    checksum,
    claims: clone(PASSED_CLAIMS),
    skipEvidence: null,
    failureEvidence: null,
    activationEvidence: clone(activationEvidence),
  };
}

export function skippedReport({
  stage = "tooling",
  reasonDetail = SKIP_DETAIL_BY_STAGE.tooling,
  cleanup = null,
  platform = "macos",
  activationEvidence,
} = {}) {
  const resolvedActivationEvidence =
    activationEvidence === undefined
      ? activationEvidenceForSkipStage(stage, cleanup)
      : activationEvidence === null
        ? null
        : clone(activationEvidence);
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform,
    status: "skipped",
    evidenceBoundary: SKIP_BOUNDARY,
    generatedAt: "2027-01-01T00:00:00.000Z",
    runId: "run-1",
    stage,
    reason: `SKIP: ${reasonDetail}`,
    observation: null,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksumScope: CHECKSUM_SCOPE,
    checksum: null,
    claims: clone(ALL_FALSE_CLAIMS),
    skipEvidence: {
      reasonDetail,
      environmentUnavailable: true,
      cleanup,
    },
    failureEvidence: null,
    activationEvidence: resolvedActivationEvidence,
  };
}

export function failedReport({
  stage = "validation",
  detail = "probe output failed strict validation",
  cleanup = null,
  activationEvidence = null,
} = {}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform: "macos",
    status: "failed",
    evidenceBoundary: null,
    generatedAt: "2027-01-01T00:00:00.000Z",
    runId: "run-1",
    stage,
    reason: `FAIL: ${detail}`,
    observation: null,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksumScope: CHECKSUM_SCOPE,
    checksum: null,
    claims: clone(ALL_FALSE_CLAIMS),
    skipEvidence: null,
    failureEvidence: { detail, cleanup },
    activationEvidence: clone(activationEvidence),
  };
}

export function summaryFor(report, status = report.status) {
  const passed = status === "passed";
  const skipped = status === "skipped";
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: SUMMARY_KIND,
    platform: report.platform,
    status,
    evidenceBoundary: passed
      ? PASS_BOUNDARY
      : skipped
        ? SKIP_BOUNDARY
        : null,
    generatedAt: "2027-01-01T00:00:00.000Z",
    runs: REQUIRED_RUNS,
    report: "report.json",
    repeatReport: "repeat-report.json",
    logs: ["run-1.log", "run-2.log"],
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksum: passed ? report.checksum : null,
    repeatChecksum: passed ? report.checksum : null,
    repeatStable: true,
    repeatMismatch: null,
    reason: passed || skipped ? report.reason : report.failureEvidence.detail,
    exitCode: status === "failed" ? 1 : 0,
  };
}

export const REQUIRED_RAW_KEYS = RAW_REPORT_KEYS;
export const REQUIRED_REPORT_KEYS = REPORT_KEYS;

export const REQUEST_FACTS = Object.freeze({
  announcement: ANNOUNCE_NOTIFICATION_NAME,
  announcementMessage: ANNOUNCE_MESSAGE,
  announcementPriorityCode: ANNOUNCE_PRIORITY_CODE,
  announcementPriorityName: ANNOUNCE_PRIORITY_NAME,
  announcementPriorityValue: ANNOUNCE_PRIORITY_VALUE,
  announcementMacPriorityConstant: ANNOUNCE_MAC_PRIORITY_CONSTANT,
  focus: FOCUS_NOTIFICATION_NAME,
});
