import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import {
  EVIDENCE_BOUNDARY,
  EXPECTED_FOCUS_CHANGED_PAYLOAD,
  EXPECTED_NOTIFICATION_PAYLOAD,
  FOCUS_STATE_PROPERTY_CHANNEL,
  SKIP_BOUNDARY,
  canonicalCallbackJson,
  canonicalJson,
  normalizedReportBytes,
} from "../../scripts/windows-accessibility-events/windows-uia-delivery-report-schema.mjs";
import {
  buildEnvironmentSkipReport,
  buildDeliveryReport,
} from "../../scripts/windows-accessibility-events/windows-uia-delivery-probe.mjs";
import {
  compareDeliveryReports,
  parseCallbackLines,
  parseCallbackJsonl,
  validateDeliveryReport,
} from "../../scripts/windows-accessibility-events/validate-windows-uia-delivery-report.mjs";
import {
  buildFixtureReport,
  callbackLines,
  makeClientResult,
  makeHostResult,
  unrelatedFocusCallback,
} from "./windows-delivery-fixture.mjs";

const validatorScript = resolve(
  "scripts/windows-accessibility-events/validate-windows-uia-delivery-report.mjs",
);

function writeReport(directory, name, report) {
  const path = join(directory, name);
  writeFileSync(path, `${JSON.stringify(report, null, 2)}\n`);
  return path;
}

test("positive passed report requires exact delivered notification and focus callbacks", () => {
  const assembled = buildFixtureReport();
  assert.equal(assembled.valid, true, assembled.errors.join("; "));
  const validation = validateDeliveryReport(assembled.report);
  assert.equal(validation.valid, true, validation.errors.join("; "));
  assert.equal(assembled.report.status, "passed");
  assert.equal(assembled.report.evidenceBoundary, EVIDENCE_BOUNDARY);
  assert.deepEqual(assembled.report.callbacks.callbackCounts, {
    notification: 1,
    focusChanged: 1,
    focusStateProperty: 1,
  });
  assert.deepEqual(
    assembled.report.deliveredEvents.notification.callbacks[0],
    { ...EXPECTED_NOTIFICATION_PAYLOAD },
  );
  assert.deepEqual(
    assembled.report.deliveredEvents.focus.focusChanged.callbacks[0],
    { ...EXPECTED_FOCUS_CHANGED_PAYLOAD },
  );
  assert.equal(assembled.report.observation.focusStatePropertyDeliveredObserved, true);
  assert.equal(assembled.report.claims.providerRaisedFocusStateObserved, true);
});

test("positive passed report with only focus-changed and notification callbacks remains honest", () => {
  const channels = ["notification", "focusChanged"];
  const assembled = buildFixtureReport({
    clientResult: makeClientResult({
      channels,
      registeredChannels: ["notification", "focusChanged", FOCUS_STATE_PROPERTY_CHANNEL],
    }),
    callbacksContent: callbackLines(channels),
  });
  assert.equal(assembled.valid, true, assembled.errors.join("; "));
  assert.equal(validateDeliveryReport(assembled.report).valid, true);
  assert.equal(assembled.report.status, "passed");
  assert.equal(assembled.report.observation.focusChangedDeliveredObserved, true);
  assert.equal(assembled.report.observation.focusStatePropertyDeliveredObserved, false);
  assert.equal(assembled.report.claims.providerRaisedFocusStateObserved, false);
  assert.equal(assembled.report.deliveredEvents.focus.focusStateProperty.count, 0);
});

test("passed report accepts delivered focus-state with an unrelated global focus callback", () => {
  const channels = ["notification", FOCUS_STATE_PROPERTY_CHANNEL];
  const unrelated = unrelatedFocusCallback();
  const assembled = buildFixtureReport({
    clientResult: makeClientResult({
      channels,
      registeredChannels: ["notification", "focusChanged", FOCUS_STATE_PROPERTY_CHANNEL],
      unrelatedFocusChangedCallbacks: [unrelated],
    }),
    callbacksContent: callbackLines(channels),
  });
  assert.equal(assembled.valid, true, assembled.errors.join("; "));
  const validation = validateDeliveryReport(assembled.report);
  assert.equal(validation.valid, true, validation.errors.join("; "));
  assert.equal(assembled.report.status, "passed");
  assert.deepEqual(assembled.report.callbacks.callbackCounts, {
    notification: 1,
    focusChanged: 0,
    focusStateProperty: 1,
  });
  assert.deepEqual(
    assembled.report.callbacks.unrelatedFocusChangedCallbacks,
    [unrelated],
  );
  assert.equal(assembled.report.observation.focusChangedDeliveredObserved, false);
  assert.equal(assembled.report.observation.focusStatePropertyDeliveredObserved, true);
  assert.equal(assembled.report.observation.focusDeliveredObserved, true);
  assert.equal(assembled.report.claims.focusDeliveredObserved, true);
  assert.equal(assembled.report.claims.providerRaisedFocusStateObserved, true);
});

test("positive partial notification-only report keeps all claims false and skip boundary", () => {
  const channels = ["notification"];
  const assembled = buildFixtureReport({
    hostResult: makeHostResult({ markerContent: "REGISTERED_PARTIAL" }),
    clientResult: makeClientResult({
      channels,
      clientStatus: "partial",
      markerContent: "REGISTERED_PARTIAL",
    }),
    callbacksContent: callbackLines(channels),
  });
  assert.equal(assembled.valid, true, assembled.errors.join("; "));
  const report = assembled.report;
  assert.equal(report.status, "partial");
  assert.equal(report.evidenceBoundary, SKIP_BOUNDARY);
  assert.match(report.reason, /^PARTIAL:/);
  assert.equal(report.deliveredEvents.notification.delivered, true);
  assert.equal(report.deliveredEvents.focus.delivered, false);
  assert.equal(report.deliveredEvents.focus.unavailableReason.kind, "uia-capability-unavailable");
  assert.equal(report.observation.focusDeliveredObserved, false);
  for (const value of Object.values(report.claims)) {
    assert.equal(value, false);
  }
  assert.equal(validateDeliveryReport(report).valid, true);
});

test("positive synthetic and runtime SKIP reports retain null delivery fields", () => {
  const synthetic = buildEnvironmentSkipReport({
    platform: "linux",
    reason: "SKIP: Windows SDK and MSVC are unavailable on Linux",
    runId: "linux-run-1",
    generatedAt: "2026-01-01T00:00:00.000Z",
  });
  assert.equal(validateDeliveryReport(synthetic).valid, true);
  assert.equal(synthetic.status, "skipped");
  assert.equal(synthetic.deliveredEvents, null);
  assert.equal(synthetic.callbacks, null);
  assert.equal(synthetic.attachment, null);
  assert.equal(synthetic.registration, null);
  assert.equal(synthetic.actions, null);
  assert.equal(synthetic.cleanup, null);

  const runtimeSkip = buildFixtureReport({
    hostResult: makeHostResult({ hostStatus: "skipped" }),
    clientResult: makeClientResult({ clientStatus: "skipped", channels: [] }),
    callbacksContent: "",
  });
  assert.equal(runtimeSkip.valid, true, runtimeSkip.errors.join("; "));
  assert.equal(runtimeSkip.report.status, "skipped");
  assert.equal(runtimeSkip.report.evidenceBoundary, SKIP_BOUNDARY);
  assert.equal(runtimeSkip.report.deliveredEvents, null);
  assert.equal(runtimeSkip.report.callbacks, null);
  assert.equal(runtimeSkip.report.observation.notificationDeliveredObserved, false);
  assert.equal(runtimeSkip.report.observation.focusDeliveredObserved, false);
  assert.equal(runtimeSkip.report.environment.hostProcessId, 4100);
  assert.equal(runtimeSkip.report.registration.notificationUnavailableReason.kind, "environment-unavailable");
  for (const value of Object.values(runtimeSkip.report.claims)) {
    assert.equal(value, false);
  }
  assert.equal(validateDeliveryReport(runtimeSkip.report).valid, true);
});

test("claimed pass without callback evidence fails closed and cannot become passed", () => {
  const assembled = buildFixtureReport({
    clientResult: makeClientResult({ channels: [] }),
    callbacksContent: "",
  });
  assert.equal(assembled.valid, false);
  assert.equal(assembled.report.status, "failed");
  assert.match(assembled.report.reason, /^FAIL:/);
  assert.ok(assembled.errors.some(error => error.includes("callback")));

  const pass = buildFixtureReport().report;
  const mutated = structuredClone(pass);
  mutated.callbacks.notification = [];
  mutated.callbacks.callbackCounts.notification = 0;
  mutated.callbacks.callbackWrites.notification = 0;
  mutated.deliveredEvents.notification.callbacks = [];
  mutated.deliveredEvents.notification.count = 0;
  mutated.deliveredEvents.notification.writes = 0;
  mutated.deliveredEvents.notification.delivered = false;
  mutated.observation.notificationDeliveredObserved = false;
  const validation = validateDeliveryReport(mutated);
  assert.equal(validation.valid, false);
  assert.match(validation.errors.join("; "), /passed requires both channels delivered/);
});

test("missing, duplicate, malformed, wrong payload, and extra callback fields fail closed", () => {
  const missing = parseCallbackLines(`{"channel":"notification"}\n`);
  assert.match(missing.errors.join("; "), /is missing/);
  assert.equal(missing.callbacks.length, 0);

  const line = canonicalCallbackJson({ ...EXPECTED_NOTIFICATION_PAYLOAD });
  const duplicate = parseCallbackJsonl(`${line}\n${line}\n`);
  assert.match(duplicate.errors.join("; "), /duplicates an earlier canonical callback/);

  const malformed = parseCallbackLines(`${line}\nnot json\n`);
  assert.match(malformed.errors.join("; "), /malformed JSON/);

  const noNewline = parseCallbackLines(line);
  assert.match(noNewline.errors.join("; "), /must end with a newline/);

  const wrongPayload = sanitizeCallback({
    ...EXPECTED_NOTIFICATION_PAYLOAD,
    displayString: "different announcement",
  });
  const wrong = parseCallbackLines(`${canonicalCallbackJson(wrongPayload)}\n`);
  assert.match(wrong.errors.join("; "), /displayString must be/);

  const extraField = sanitizeCallback({
    ...EXPECTED_FOCUS_CHANGED_PAYLOAD,
    unexpected: true,
  });
  const extra = parseCallbackLines(`${JSON.stringify(extraField)}\n`);
  assert.match(extra.errors.join("; "), /is not part of the schema/);

  const wrongEventId = sanitizeCallback({
    ...EXPECTED_FOCUS_CHANGED_PAYLOAD,
    eventId: 20010,
  });
  const wrongId = parseCallbackLines(`${canonicalCallbackJson(wrongEventId)}\n`);
  assert.match(wrongId.errors.join("; "), /eventId must be 20005/);

  const duplicateAssembled = buildFixtureReport({
    clientResult: makeClientResult(),
    callbacksContent: `${callbackLines()}\n${line}\n`,
  });
  assert.equal(duplicateAssembled.valid, false);
  assert.equal(duplicateAssembled.report.status, "failed");
  assert.match(duplicateAssembled.errors.join("; "), /duplicate/);
});

test("unrelated focus diagnostics cannot misclassify Sun focus callbacks or wrong event ids", () => {
  const channels = ["notification", FOCUS_STATE_PROPERTY_CHANNEL];
  const misclassified = buildFixtureReport({
    clientResult: makeClientResult({
      channels,
      registeredChannels: ["notification", "focusChanged", FOCUS_STATE_PROPERTY_CHANNEL],
      unrelatedFocusChangedCallbacks: [
        unrelatedFocusCallback({
          senderAutomationId: "focus-target",
          senderName: "Focus target",
        }),
      ],
    }),
    callbacksContent: callbackLines(channels),
  });
  assert.equal(misclassified.valid, false);
  assert.equal(misclassified.report.status, "failed");
  assert.match(misclassified.errors.join("; "), /must not classify the Sun focus target as unrelated/);

  const wrongEventId = buildFixtureReport({
    clientResult: makeClientResult({
      channels,
      registeredChannels: ["notification", "focusChanged", FOCUS_STATE_PROPERTY_CHANNEL],
      unrelatedFocusChangedCallbacks: [
        { ...unrelatedFocusCallback(), eventId: 20010 },
      ],
    }),
    callbacksContent: callbackLines(channels),
  });
  assert.equal(wrongEventId.valid, false);
  assert.equal(wrongEventId.report.status, "failed");
  assert.match(wrongEventId.errors.join("; "), /eventId.*must be 20005/);
});

function sanitizeCallback(callback) {
  assert.equal(typeof callback.channel, "string");
  return callback;
}

test("contradictory statuses, reasons, claims, and reasons with wrong prefixes fail closed", () => {
  const pass = buildFixtureReport().report;
  const wrongReason = structuredClone(pass);
  wrongReason.reason = `FAIL: ${wrongReason.reason}`;
  assert.equal(validateDeliveryReport(wrongReason).valid, false);

  const contradictoryClaims = structuredClone(pass);
  contradictoryClaims.claims.notificationDeliveredObserved = false;
  assert.equal(validateDeliveryReport(contradictoryClaims).valid, false);

  const skipped = buildEnvironmentSkipReport({
    platform: "linux",
    reason: "PASSED: environment SKIP must not claim delivery",
    runId: "skip-run",
    generatedAt: "2026-01-01T00:00:00.000Z",
  });
  assert.equal(validateDeliveryReport(skipped).valid, false);

  const partial = buildFixtureReport({
    hostResult: makeHostResult({ markerContent: "REGISTERED_PARTIAL" }),
    clientResult: makeClientResult({
      channels: ["notification"],
      clientStatus: "partial",
      markerContent: "REGISTERED_PARTIAL",
    }),
    callbacksContent: callbackLines(["notification"]),
  }).report;
  partial.reason = "PASSED: contradictory partial reason";
  assert.equal(validateDeliveryReport(partial).valid, false);

  const skipWithDelivered = structuredClone(skipped);
  skipWithDelivered.reason = "SKIP: environment unavailable";
  skipWithDelivered.deliveredEvents = buildFixtureReport().report.deliveredEvents;
  assert.equal(validateDeliveryReport(skipWithDelivered).valid, false);

  const partialWithPassedMarkers = structuredClone(partial);
  partialWithPassedMarkers.reason = "PARTIAL: focus registration unavailable";
  partialWithPassedMarkers.registration.notificationHandler.registered = true;
  partialWithPassedMarkers.deliveredEvents.notification.delivered = false;
  assert.equal(validateDeliveryReport(partialWithPassedMarkers).valid, false);
});

test("nonzero exits and failures are never promoted to passed and validator CLI exits nonzero", () => {
  const nonzero = buildFixtureReport({ hostExitCode: 1 });
  assert.equal(nonzero.valid, false);
  assert.equal(nonzero.report.status, "failed");
  assert.match(nonzero.errors.join("; "), /host process did not exit zero/);
  assert.equal(nonzero.report.evidenceBoundary, SKIP_BOUNDARY);

  const clientNonzero = buildFixtureReport({ clientExitCode: 7 });
  assert.equal(clientNonzero.valid, false);
  assert.equal(clientNonzero.report.status, "failed");
  assert.match(clientNonzero.errors.join("; "), /separate client process did not exit zero/);

  const directory = mkdtempSync(join(tmpdir(), "windows-uia-validator-"));
  const passedPath = writeReport(directory, "passed.json", buildFixtureReport().report);
  const passCli = spawnSync(process.execPath, [validatorScript, passedPath]);
  assert.equal(passCli.status, 0, passCli.stderr.toString());

  const failedPath = writeReport(directory, "failed.json", nonzero.report);
  const failedCli = spawnSync(process.execPath, [validatorScript, failedPath]);
  assert.equal(failedCli.status, 1);
  assert.match(failedCli.stderr.toString(), /not accepted evidence/);

  const skipPath = writeReport(
    directory,
    "skipped.json",
    buildEnvironmentSkipReport({
      platform: "linux",
      reason: "SKIP: Windows UIA runtime unavailable on Linux",
      runId: "skip-cli",
      generatedAt: "2026-01-01T00:00:00.000Z",
    }),
  );
  const skipCli = spawnSync(process.execPath, [validatorScript, skipPath]);
  assert.equal(skipCli.status, 0, skipCli.stderr.toString());
  assert.match(skipCli.stdout.toString(), /status=skipped/);
});

test("ephemeral fields normalize away while payload or action drift invalidates repeat identity", () => {
  const first = buildFixtureReport({
    runId: "run-a",
    generatedAt: "2026-01-01T00:00:00.000Z",
    command: "node runner --run-id run-a",
    hostResult: makeHostResult({ runId: "run-a", hostProcessId: 4100 }),
    clientResult: makeClientResult({ runId: "run-a", hostProcessId: 4100, clientProcessId: 5200 }),
  }).report;
  const second = buildFixtureReport({
    runId: "run-b",
    generatedAt: "2026-01-02T00:00:00.000Z",
    command: "node runner --run-id run-b",
    hostResult: makeHostResult({
      runId: "run-b",
      hostProcessId: 4200,
      hostHwndHex: "0x0000000000002345",
      hostHwndDecimal: "9029",
      providerReturnResultHex: "0x0000000000006789",
      providerReturnResultDecimal: "26505",
    }),
    clientResult: makeClientResult({
      runId: "run-b",
      hostProcessId: 4200,
      clientProcessId: 6200,
      hostHwndHex: "0x0000000000002345",
      hostHwndDecimal: "9029",
    }),
  }).report;
  assert.equal(validateDeliveryReport(first).valid, true);
  assert.equal(validateDeliveryReport(second).valid, true);
  assert.equal(normalizedReportBytes(first), normalizedReportBytes(second));
  const stable = compareDeliveryReports(first, second);
  assert.equal(stable.valid, true, stable.errors.join("; "));

  const payloadDrift = structuredClone(second);
  payloadDrift.deliveredEvents.notification.callbacks[0].displayString = "drifted";
  assert.notEqual(normalizedReportBytes(first), normalizedReportBytes(payloadDrift));
  assert.equal(validateDeliveryReport(payloadDrift).valid, false);
  assert.equal(compareDeliveryReports(first, payloadDrift).valid, false);

  const actionDrift = structuredClone(second);
  actionDrift.actions.treeRevisionBefore = 8;
  actionDrift.actions.treeRevisionAfter = 8;
  assert.equal(validateDeliveryReport(actionDrift).valid, true);
  assert.equal(compareDeliveryReports(first, actionDrift).valid, false);
  assert.equal(canonicalJson(first.callbacks), canonicalJson(second.callbacks));
});
