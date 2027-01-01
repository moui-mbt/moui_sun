#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  ACCESSIBILITY_EVENTS_PASS_BOUNDARY,
  ACCESSIBILITY_EVENTS_RAW_1_TAG,
  ACCESSIBILITY_EVENTS_RAW_2_TAG,
  ACCESSIBILITY_EVENTS_RAW_KIND,
  ACCESSIBILITY_EVENTS_REPEAT_MODE,
  ACCESSIBILITY_EVENTS_SERVICE_COMPONENT,
  ACCESSIBILITY_EVENTS_SERVICE_CLASS,
  ACCESSIBILITY_EVENTS_SKIP_BOUNDARY,
  eventFactsChecksumFor,
  observationChecksumFor,
  validateAccessibilityEventsProofReport,
  validateRawFailedReport,
  validateRawPassedReport,
  validateRawSkippedReport,
} from "./write-accessibility-events-proof.mjs";

const dir = dirname(fileURLToPath(import.meta.url));
const writerPath = join(dir, "write-accessibility-events-proof.mjs");
const checkPath = join(dir, "check-accessibility-events-proof.mjs");
const CLEANUP_BOUNDARY =
  "activity-detaches-posted-views-and-clears-bounded-service-records";

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function eventFacts() {
  return {
    announcementDelivered: true,
    focusDelivered: true,
    targetCallbackCount: 2,
    ignoredCallbackCount: 0,
    callbackErrorCount: 0,
    overflow: false,
    droppedCallbackCount: 0,
    orderingValid: true,
    announcementBeforeFocus: true,
    eventTimesNonDecreasing: true,
    payloadMatchesExpected: true,
    provenanceMatchesExpected: true,
    serviceRegistrationValid: true,
  };
}

function passedObservation(announcementTime, focusTime) {
  return {
    service: {
      className: ACCESSIBILITY_EVENTS_SERVICE_CLASS,
      isAccessibilityServiceSubclass: true,
      connected: true,
      onServiceConnectedCalls: 1,
      serviceInfoApplied: true,
      packageName: "com.moui.sun.proof",
      componentName: ACCESSIBILITY_EVENTS_SERVICE_COMPONENT,
      eventTypes: 49152,
      feedbackType: 16,
      notificationTimeout: 100,
      flags: 272,
    },
    posting: {
      announcementRoute: "android.view.View.announceForAccessibility",
      announcementPayloadText: "Sun announcement: Status ready",
      announcementSourceClassName: "android.widget.TextView",
      focusRoute:
        "android.view.View.sendAccessibilityEvent(" +
        "AccessibilityEvent.TYPE_VIEW_ACCESSIBILITY_FOCUSED)",
      focusPayloadContentDescription: "Sun focus: Name field",
      focusSourceClassName: "android.widget.Button",
      announcementAttempts: 1,
      focusAttempts: 1,
      focusSendInvoked: true,
      boundedPumpTimeoutMs: 10000,
      deliveryTimeoutMs: 10000,
    },
    events: [
      {
        order: 1,
        eventType: 16384,
        eventTypeName: "TYPE_ANNOUNCEMENT",
        text: ["Sun announcement: Status ready"],
        contentDescription: null,
        packageName: "com.moui.sun.proof",
        className: "android.widget.TextView",
        eventTimeMs: announcementTime,
        eventTimePresent: true,
        callbackError: null,
      },
      {
        order: 2,
        eventType: 32768,
        eventTypeName: "TYPE_VIEW_ACCESSIBILITY_FOCUSED",
        text: [],
        contentDescription: "Sun focus: Name field",
        packageName: "com.moui.sun.proof",
        className: "android.widget.Button",
        eventTimeMs: focusTime,
        eventTimePresent: true,
        callbackError: null,
      },
    ],
    counts: {
      callbackCount: 2,
      targetCallbackCount: 2,
      ignoredCallbackCount: 0,
      retainedCallbackRecordCount: 2,
      droppedCallbackCount: 0,
      overflow: false,
      callbackErrorCount: 0,
      callbackErrorMessages: [],
      maxRetainedRecords: 64,
    },
    ordering: {
      sequenceAscending: true,
      eventTimesNonDecreasing: true,
      announcementBeforeFocus: true,
    },
    runtime: {
      androidRelease: "15",
      sdkInt: 35,
      process: "same-app-process",
      boundary: ACCESSIBILITY_EVENTS_PASS_BOUNDARY,
    },
    cleanup: {
      postedViewsDetached: true,
      serviceStateCleared: true,
      retainedCallbackRecordCountAfterCleanup: 0,
      retainedEventObjectCount: 0,
      leakedProcessesObserved: false,
      cleanupBoundary: CLEANUP_BOUNDARY,
    },
    accessibilityManager: {
      managerEnabled: true,
      installedServiceContainsHarness: true,
      enabledServiceContainsHarness: true,
      harnessServiceComponent: ACCESSIBILITY_EVENTS_SERVICE_COMPONENT,
    },
  };
}

function rawPassedReport(announcementTime = 1000, focusTime = 1010) {
  const facts = eventFacts();
  return {
    schemaVersion: 1,
    kind: ACCESSIBILITY_EVENTS_RAW_KIND,
    status: "passed",
    reason: "",
    evidenceBoundary: ACCESSIBILITY_EVENTS_PASS_BOUNDARY,
    observation: passedObservation(announcementTime, focusTime),
    eventFacts: facts,
    eventFactsChecksum: eventFactsChecksumFor(facts),
    runtimeObserved: true,
  };
}

function rawSkippedReport(stage = "announcement-callback-absent") {
  return {
    schemaVersion: 1,
    kind: ACCESSIBILITY_EVENTS_RAW_KIND,
    status: "skipped",
    reason: "SKIP: delivered announcement callback remained absent within 10000 ms",
    evidenceBoundary: ACCESSIBILITY_EVENTS_SKIP_BOUNDARY,
    observation: null,
    observationChecksum: null,
    eventFacts: null,
    eventFactsChecksum: null,
    runtimeObserved: false,
    skippedStage: stage,
  };
}

function rawFailedReport(stage = "delivery-validation") {
  return {
    schemaVersion: 1,
    kind: ACCESSIBILITY_EVENTS_RAW_KIND,
    status: "failed",
    reason:
      "FAILED: service recorded unexpected callback counts total=1 target=1 ignored=0 retained=1",
    evidenceBoundary: ACCESSIBILITY_EVENTS_PASS_BOUNDARY,
    observation: null,
    observationChecksum: null,
    eventFacts: null,
    eventFactsChecksum: null,
    runtimeObserved: false,
    failureStage: stage,
  };
}

function tagged(tag, report) {
  return `12-30 12:00:00.000  1234  1234 I ${tag}: ${JSON.stringify(report)}`;
}

function taggedPair(raw1, raw2) {
  return [
    tagged(ACCESSIBILITY_EVENTS_RAW_1_TAG, raw1),
    tagged(ACCESSIBILITY_EVENTS_RAW_2_TAG, raw2),
  ].join("\n");
}

function runnerEnv(overrides = {}) {
  return {
    MOUI_EVENTS_SERVICE_COMPONENT: ACCESSIBILITY_EVENTS_SERVICE_COMPONENT,
    MOUI_EVENTS_ENABLE_ATTEMPTS: "1",
    MOUI_EVENTS_OBSERVATION_LAUNCHES: "2",
    MOUI_EVENTS_LAUNCH_ATTEMPTS: "2",
    MOUI_EVENTS_SETTINGS_COMMAND_TIMEOUT_SECONDS: "10",
    MOUI_EVENTS_OBSERVATION_TIMEOUT_SECONDS: "30",
    MOUI_EVENTS_ENABLED_SERVICES_BEFORE: "null",
    MOUI_EVENTS_ENABLED_SERVICES_AFTER_ENABLE:
      `null:${ACCESSIBILITY_EVENTS_SERVICE_COMPONENT}`,
    MOUI_EVENTS_ACCESSIBILITY_ENABLED_BEFORE: "0",
    MOUI_EVENTS_ACCESSIBILITY_ENABLED_AFTER_ENABLE: "1",
    MOUI_EVENTS_SERVICE_SETTINGS_VERIFIED: "1",
    MOUI_EVENTS_DUMPSYS_SERVICE_OBSERVED: "1",
    MOUI_EVENTS_CLEANUP_ATTEMPTS: "1",
    MOUI_EVENTS_ENABLED_SERVICES_AFTER_CLEANUP: "null",
    MOUI_EVENTS_ACCESSIBILITY_ENABLED_AFTER_CLEANUP: "0",
    MOUI_EVENTS_CLEANUP_SETTINGS_RESTORED: "1",
    MOUI_EVENTS_CLEANUP_ACCESSIBILITY_RESTORED: "1",
    MOUI_EVENTS_CLEANUP_SERVICE_REMOVED: "1",
    MOUI_EVENTS_CLEANUP_APP_FORCE_STOPPED: "1",
    MOUI_EMULATOR_API: "35",
    MOUI_EMULATOR_IMAGE: "system-images;android-35;google_apis;x86_64",
    MOUI_EMULATOR_ABI: "x86_64",
    MOUI_AVD_NAME: "moui-sun-proof-api35",
    MOUI_BOOT_STATUS: "completed",
    MOUI_BOOT_DURATION_SECONDS: "5",
    MOUI_SYS_BOOT_COMPLETED: "1",
    MOUI_ACCELERATION_MODE: "tcg-software",
    MOUI_ACCELERATION_FLAG: "-accel off",
    MOUI_ACCELERATION_ENV: "ANDROID_I_WANT_MY_TCG=yes",
    MOUI_ACCELERATION_REASON: "deterministic fixture",
    ...overrides,
  };
}

function runWriterAndGate({
  mode = "activity",
  logText = "",
  reason = "",
  skippedStage = "",
  failureStage = "",
  env = {},
} = {}) {
  const root = mkdtempSync(join(tmpdir(), "moui-a11y-events-writer-"));
  const logPath = join(root, "logcat.txt");
  const reportPath = join(root, "report.json");
  writeFileSync(logPath, logText);
  const processEnv = {
    PATH: process.env.PATH ?? "",
    MOUI_A11Y_EVENTS_MODE: mode,
    MOUI_A11Y_EVENTS_REASON: reason,
    MOUI_A11Y_EVENTS_ACTIVITY_LOG: logPath,
    MOUI_EVENTS_SKIPPED_STAGE: skippedStage,
    MOUI_EVENTS_FAILURE_STAGE: failureStage,
    ...runnerEnv(env),
  };
  try {
    const writer = spawnSync(process.execPath, [writerPath, reportPath], {
      env: processEnv,
      encoding: "utf8",
      timeout: 10000,
    });
    assert.equal(writer.error, undefined);
    assert.equal(
      existsSync(reportPath),
      true,
      `writer did not produce report: ${writer.stderr}`,
    );
    const report = JSON.parse(readFileSync(reportPath, "utf8"));
    const gate = spawnSync(process.execPath, [checkPath, reportPath], {
      env: processEnv,
      encoding: "utf8",
      timeout: 10000,
    });
    assert.equal(gate.error, undefined);
    return { writer, gate, report };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("writer and gate accept two byte-distinct observations with normalized repeat identity", () => {
  const raw1 = rawPassedReport(1000, 1010);
  const raw2 = rawPassedReport(2000, 2010);
  const result = runWriterAndGate({
    logText: taggedPair(raw1, raw2),
  });
  assert.equal(result.writer.status, 0, result.writer.stderr);
  assert.equal(result.gate.status, 0, result.gate.stderr);
  assert.equal(result.report.status, "passed");
  assert.equal(result.report.passes, 2);
  assert.equal(result.report.rawReportCount, 2);
  assert.equal(result.report.rawReportsByteIdentical, false);
  assert.equal(result.report.repeatIdentity, true);
  assert.equal(result.report.repeatMode, ACCESSIBILITY_EVENTS_REPEAT_MODE);
  assert.equal(result.report.observationChecksum, observationChecksumFor(raw1.observation));
  assert.deepEqual(
    result.report.rawNormalizedObservationChecksums,
    [observationChecksumFor(raw1.observation), observationChecksumFor(raw2.observation)],
  );
  assert.equal(result.report.eventFactsChecksum, eventFactsChecksumFor(raw1.eventFacts));
  assert.equal(result.report.runtimeObserved, true);
  assert.equal(result.report.evidenceBoundary, ACCESSIBILITY_EVENTS_PASS_BOUNDARY);
  assert.equal(result.report.observation.counts.callbackCount, 2);
  assert.equal(result.report.observation.events.length, 2);
  assert.equal(result.report.claims.status, "partial");
  assert.equal(result.report.claims.boundedDeliveryClaim, ACCESSIBILITY_EVENTS_PASS_BOUNDARY);
  assert.equal(result.report.claims.talkbackDeliveredClaim, false);
  assert.equal(result.report.validationErrors.length, 0);
  assert.match(result.gate.stdout, /delivered announcement\/focus events PASSED/);
  assert.match(result.gate.stdout, /accessibility=partial/);
});

test("runner SKIP mode emits an honest null-fact boundary accepted by the gate", () => {
  const result = runWriterAndGate({
    mode: "skipped",
    reason:
      "SKIP: harness AccessibilityService was not enabled on the managed emulator",
    skippedStage: "service-enable-verification",
    env: {
      MOUI_EVENTS_ENABLE_ATTEMPTS: "5",
      MOUI_EVENTS_OBSERVATION_LAUNCHES: "0",
      MOUI_EVENTS_LAUNCH_ATTEMPTS: "0",
      MOUI_EVENTS_SERVICE_SETTINGS_VERIFIED: "0",
      MOUI_EVENTS_DUMPSYS_SERVICE_OBSERVED: "0",
      MOUI_EVENTS_CLEANUP_SETTINGS_RESTORED: "1",
      MOUI_EVENTS_CLEANUP_ACCESSIBILITY_RESTORED: "1",
      MOUI_EVENTS_CLEANUP_SERVICE_REMOVED: "1",
      MOUI_EVENTS_CLEANUP_APP_FORCE_STOPPED: "1",
    },
  });
  assert.equal(result.writer.status, 0, result.writer.stderr);
  assert.equal(result.gate.status, 0, result.gate.stderr);
  assert.equal(result.report.status, "skipped");
  assert.equal(result.report.evidenceBoundary, ACCESSIBILITY_EVENTS_SKIP_BOUNDARY);
  assert.equal(result.report.skippedStage, "service-enable-verification");
  assert.equal(result.report.passes, 0);
  assert.equal(result.report.rawReportCount, 0);
  assert.equal(result.report.rawReportSha256s, null);
  assert.equal(result.report.rawReportsByteIdentical, null);
  for (const field of [
    "observation",
    "observationChecksum",
    "eventFacts",
    "eventFactsChecksum",
    "repeatIdentity",
    "repeatDigest",
    "rawNormalizedObservationChecksums",
    "repeatMode",
  ]) {
    assert.equal(result.report[field], null, `${field} must remain null on SKIP`);
  }
  assert.equal(result.report.runtimeObserved, false);
  assert.equal(result.report.claims.boundedDeliveryClaim, null);
  assert.match(result.gate.stdout, /honest SKIP/);
  assert.match(result.gate.stdout, /accessibility=partial/);
});

test("a raw SKIP pair preserves two raw report hashes but null runtime facts", () => {
  const raw1 = rawSkippedReport();
  const raw2 = rawSkippedReport();
  const result = runWriterAndGate({ logText: taggedPair(raw1, raw2) });
  assert.equal(result.writer.status, 0, result.writer.stderr);
  assert.equal(result.gate.status, 0, result.gate.stderr);
  assert.equal(result.report.status, "skipped");
  assert.equal(result.report.skippedStage, raw1.skippedStage);
  assert.equal(result.report.passes, 2);
  assert.equal(result.report.rawReportCount, 2);
  assert.equal(result.report.rawReportSha256s.length, 2);
  assert.equal(result.report.rawReportsByteIdentical, true);
  assert.equal(result.report.observation, null);
  assert.equal(result.report.observationChecksum, null);
  assert.equal(result.report.eventFacts, null);
  assert.equal(result.report.eventFactsChecksum, null);
  assert.equal(result.report.repeatIdentity, null);
  assert.equal(result.report.repeatMode, null);
  assert.equal(result.report.runtimeObserved, false);
  assert.equal(result.report.claims.boundedDeliveryClaim, null);
});

test("raw pass validation rejects null, missing, wrong-count, error, overflow, ordering, cleanup, and provenance evidence", () => {
  const valid = rawPassedReport();
  assert.deepEqual(validateRawPassedReport(valid), []);
  const cases = [
    ["null observation", (report) => { report.observation = null; }],
    ["missing observation", (report) => { delete report.observation; }],
    ["missing eventFacts payload", (report) => { delete report.eventFacts; }],
    ["missing announcement text", (report) => {
      report.observation.events[0].text = null;
    }],
    ["missing focus description", (report) => {
      report.observation.events[1].contentDescription = null;
    }],
    ["wrong callback count", (report) => {
      report.observation.counts.callbackCount = 1;
    }],
    ["wrong target count", (report) => {
      report.observation.counts.targetCallbackCount = 1;
    }],
    ["retained callback count", (report) => {
      report.observation.counts.retainedCallbackRecordCount = 1;
    }],
    ["callback errors", (report) => {
      report.observation.counts.callbackErrorCount = 1;
      report.observation.counts.callbackErrorMessages = ["callback failed"];
    }],
    ["overflow", (report) => {
      report.observation.counts.overflow = true;
      report.observation.counts.droppedCallbackCount = 1;
    }],
    ["callback error field", (report) => {
      report.observation.events[0].callbackError = "callback failed";
    }],
    ["ordering claim", (report) => {
      report.observation.ordering.announcementBeforeFocus = false;
    }],
    ["non-monotonic event time", (report) => {
      report.observation.events[0].eventTimeMs = 1011;
      report.observation.events[1].eventTimeMs = 1010;
    }],
    ["focus payload null", (report) => {
      report.observation.events[1].contentDescription = null;
    }],
    ["announcement payload", (report) => {
      report.observation.events[0].text = ["wrong"];
    }],
    ["unexpected event package", (report) => {
      report.observation.events[0].packageName = "com.other";
    }],
    ["unexpected event class", (report) => {
      report.observation.events[1].className = "android.widget.EditText";
    }],
    ["unexpected event type", (report) => {
      report.observation.events[1].eventType = 8;
    }],
    ["unexpected service class", (report) => {
      report.observation.service.className = "com.other.Service";
    }],
    ["unexpected service component", (report) => {
      report.observation.service.componentName = "com.other/.Service";
    }],
    ["unexpected service flags", (report) => {
      report.observation.service.flags = 0;
    }],
    ["unexpected service event types", (report) => {
      report.observation.service.eventTypes = 0;
    }],
    ["service not connected", (report) => {
      report.observation.service.connected = false;
    }],
    ["manager disabled", (report) => {
      report.observation.accessibilityManager.managerEnabled = false;
    }],
    ["manager enabled list missing harness", (report) => {
      report.observation.accessibilityManager.enabledServiceContainsHarness =
        false;
    }],
    ["unexpected runtime boundary", (report) => {
      report.observation.runtime.boundary = ACCESSIBILITY_EVENTS_SKIP_BOUNDARY;
    }],
    ["cleanup retained views", (report) => {
      report.observation.cleanup.postedViewsDetached = false;
    }],
    ["cleanup retained records", (report) => {
      report.observation.cleanup.retainedCallbackRecordCountAfterCleanup = 1;
    }],
    ["cleanup leaked process", (report) => {
      report.observation.cleanup.leakedProcessesObserved = true;
    }],
    ["forbidden talkback claim", (report) => {
      report.observation.talkback = true;
    }],
  ];
  for (const [name, mutate] of cases) {
    const malformed = clone(valid);
    mutate(malformed);
    const errors = validateRawPassedReport(malformed);
    assert.ok(errors.length > 0, `${name} must fail raw validation`);
  }
});

test("raw SKIP and FAILED reports reject retained facts and wrong boundaries", () => {
  assert.deepEqual(validateRawSkippedReport(rawSkippedReport()), []);
  assert.deepEqual(validateRawFailedReport(rawFailedReport()), []);
  const skipped = clone(rawSkippedReport());
  skipped.observation = passedObservation(1, 2);
  assert.ok(validateRawSkippedReport(skipped).length > 0);

  const skippedClaims = clone(rawSkippedReport());
  skippedClaims.screenReader = true;
  assert.ok(
    validateRawSkippedReport(skippedClaims).some((error) =>
      /forbidden capability claim field/.test(error),
    ),
  );

  const failed = clone(rawFailedReport());
  failed.observation = passedObservation(1, 2);
  assert.ok(validateRawFailedReport(failed).length > 0);

  const failedSkipReason = clone(rawFailedReport());
  failedSkipReason.reason = "SKIP: not actually a failure";
  assert.ok(validateRawFailedReport(failedSkipReason).length > 0);
});

test("writer fails closed on wrong counts, callback errors, overflow, and unexpected provenance", () => {
  const mutations = [
    ["wrong counts", (report) => {
      report.observation.counts.callbackCount = 3;
      report.observation.counts.targetCallbackCount = 3;
    }],
    ["callback errors", (report) => {
      report.observation.counts.callbackErrorCount = 1;
      report.observation.counts.callbackErrorMessages = ["callback failed"];
    }],
    ["overflow", (report) => {
      report.observation.counts.overflow = true;
      report.observation.counts.droppedCallbackCount = 1;
    }],
    ["unexpected provenance", (report) => {
      report.observation.events[0].packageName = "com.unexpected";
    }],
  ];
  for (const [name, mutate] of mutations) {
    const raw1 = rawPassedReport(1000, 1010);
    const raw2 = rawPassedReport(2000, 2010);
    mutate(raw1);
    const result = runWriterAndGate({ logText: taggedPair(raw1, raw2) });
    assert.equal(result.writer.status, 1, `${name} writer must fail closed`);
    assert.equal(result.gate.status, 1, `${name} gate must fail closed`);
    assert.equal(result.report.status, "failed");
    assert.equal(result.report.failureStage, "raw-validation");
    assert.equal(result.report.observation, null);
    assert.equal(result.report.observationChecksum, null);
    assert.equal(result.report.eventFacts, null);
    assert.equal(result.report.eventFactsChecksum, null);
    assert.equal(result.report.runtimeObserved, false);
    assert.equal(result.report.claims.boundedDeliveryClaim, null);
    assert.match(result.report.reason, /raw delivered-events validation failed/);
  }
});

test("writer fails closed on malformed, missing, duplicate, mixed, and failed raw reports", () => {
  const raw1 = rawPassedReport(1000, 1010);
  const raw2 = rawPassedReport(2000, 2010);
  const cases = [
    {
      name: "missing raw 2",
      logText: tagged(ACCESSIBILITY_EVENTS_RAW_1_TAG, raw1),
      expectedStage: "raw-tags",
    },
    {
      name: "duplicate raw 1",
      logText: [
        tagged(ACCESSIBILITY_EVENTS_RAW_1_TAG, raw1),
        tagged(ACCESSIBILITY_EVENTS_RAW_1_TAG, raw1),
        tagged(ACCESSIBILITY_EVENTS_RAW_2_TAG, raw2),
      ].join("\n"),
      expectedStage: "raw-tags",
    },
    {
      name: "malformed raw JSON",
      logText: [
        tagged(ACCESSIBILITY_EVENTS_RAW_1_TAG, raw1),
        `${ACCESSIBILITY_EVENTS_RAW_2_TAG}: {"not-json"`,
      ].join("\n"),
      expectedStage: "raw-tags",
    },
    {
      name: "raw status mismatch",
      logText: taggedPair(raw1, rawSkippedReport()),
      expectedStage: "raw-status",
    },
    {
      name: "raw failed observation",
      logText: taggedPair(raw1, rawFailedReport()),
      expectedStage: "raw-observation",
    },
  ];
  for (const scenario of cases) {
    const result = runWriterAndGate({ logText: scenario.logText });
    assert.equal(result.writer.status, 1, `${scenario.name} writer must exit 1`);
    assert.equal(result.gate.status, 1, `${scenario.name} gate must exit 1`);
    assert.equal(result.report.status, "failed");
    assert.equal(result.report.failureStage, scenario.expectedStage);
    assert.equal(result.report.runtimeObserved, false);
    assert.equal(result.report.observationChecksum, null);
  }
});

test("writer fails closed on non-repeat-identical passed observations", () => {
  const raw1 = rawPassedReport(1000, 1010);
  const raw2 = rawPassedReport(2000, 2010);
  raw2.observation.runtime.androidRelease = "16";
  const result = runWriterAndGate({ logText: taggedPair(raw1, raw2) });
  assert.equal(result.writer.status, 1);
  assert.equal(result.gate.status, 1);
  assert.equal(result.report.status, "failed");
  assert.equal(result.report.failureStage, "repeat-validation");
  assert.equal(result.report.passes, 2);
  assert.equal(result.report.observation, null);
  assert.equal(result.report.observationChecksum, null);
  assert.equal(result.report.runtimeObserved, false);
  assert.match(result.report.reason, /not repeat-identical/);
});

test("runner failure mode and malformed final repeat/checksum claims fail closed", () => {
  const runnerFailure = runWriterAndGate({
    mode: "failed",
    reason: "FAILED: bounded cleanup did not restore the secure settings",
    failureStage: "cleanup",
  });
  assert.equal(runnerFailure.writer.status, 1);
  assert.equal(runnerFailure.gate.status, 1);
  assert.equal(runnerFailure.report.status, "failed");
  assert.equal(runnerFailure.report.passes, 0);
  assert.equal(runnerFailure.report.observation, null);
  assert.equal(runnerFailure.report.eventFacts, null);
  assert.equal(runnerFailure.report.runtimeObserved, false);

  const raw1 = rawPassedReport(1000, 1010);
  const raw2 = rawPassedReport(2000, 2010);
  const passed = runWriterAndGate({ logText: taggedPair(raw1, raw2) }).report;
  assert.deepEqual(validateAccessibilityEventsProofReport(passed), []);

  const tamperedCases = [
    ["repeat identity false", (report) => {
      report.repeatIdentity = false;
    }],
    ["repeat digest mismatch", (report) => {
      report.repeatDigest = "fnv1a64:1";
    }],
    ["observation checksum mismatch", (report) => {
      report.observationChecksum = "fnv1a64:1";
    }],
    ["event facts checksum mismatch", (report) => {
      report.eventFactsChecksum = "fnv1a64:1";
    }],
    ["raw normalized checksum mismatch", (report) => {
      report.rawNormalizedObservationChecksums = ["fnv1a64:1", "fnv1a64:1"];
    }],
    ["forbidden talkback field", (report) => {
      report.talkback = true;
    }],
    ["capability claim true", (report) => {
      report.claims.accessibilitySupported = true;
    }],
  ];
  for (const [name, mutate] of tamperedCases) {
    const tampered = clone(passed);
    mutate(tampered);
    assert.ok(
      validateAccessibilityEventsProofReport(tampered).length > 0,
      `${name} must fail final validation`,
    );
  }

  const validSkip = runWriterAndGate({
    mode: "skipped",
    reason: "SKIP: callback absent",
    skippedStage: "observation-timeout",
  }).report;
  const skipOverclaim = clone(validSkip);
  skipOverclaim.claims.boundedDeliveryClaim = ACCESSIBILITY_EVENTS_PASS_BOUNDARY;
  assert.ok(validateAccessibilityEventsProofReport(skipOverclaim).length > 0);
  const skipFacts = clone(validSkip);
  skipFacts.observation = passedObservation(1, 2);
  assert.ok(validateAccessibilityEventsProofReport(skipFacts).length > 0);
  const skipNullChecksum = clone(validSkip);
  skipNullChecksum.observationChecksum = "fnv1a64:1";
  assert.ok(validateAccessibilityEventsProofReport(skipNullChecksum).length > 0);
});
