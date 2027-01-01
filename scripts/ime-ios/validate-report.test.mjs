import assert from "node:assert/strict";
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  IOS_IME_PASS_BOUNDARY,
  IOS_IME_SKIP_BOUNDARY,
} from "./report-schema.mjs";
import {
  encodePassedPayload,
  passedReportPayload,
  passedReportText,
  skippedReportText,
} from "./test-fixtures.mjs";
import {
  IOS_IME_EXPECTED_OBSERVATION,
  IOS_IME_EXPECTED_RUNTIME,
  runCli,
  validateIosImeReport,
} from "./validate-report.mjs";

function assertRejected(report, rawText, expected) {
  const validation = validateIosImeReport(report, rawText);
  assert.ok(
    validation.errors.length > 0,
    "invalid IME report must be rejected",
  );
  assert.ok(
    validation.errors.some(error => error.includes(expected)),
    `expected error containing ${JSON.stringify(expected)}, got ${JSON.stringify(validation.errors)}`,
  );
  return validation;
}

test("accepts a repeat-valid UIKit UITextInput in-process composition fixture", () => {
  const fixture = encodePassedPayload(passedReportPayload());
  assert.deepEqual(
    validateIosImeReport(fixture.report, fixture.text).errors,
    [],
  );
  assert.match(
    fixture.payload.observationChecksum,
    /^fnv1a64:(?:0|[1-9][0-9]*)$/,
  );
  assert.match(
    fixture.report.repeatDigest,
    /^fnv1a64:(?:0|[1-9][0-9]*)$/,
  );
  assert.deepEqual(
    fixture.report.observation.cleanup,
    IOS_IME_EXPECTED_OBSERVATION.cleanup,
  );
  assert.equal(
    fixture.report.observation.lifecycle.systemKeyboardDelivered,
    false,
  );
  assert.equal(
    fixture.report.observation.lifecycle.portableFallbackClaimed,
    false,
  );
  assert.equal(
    fixture.report.observation.anchor.candidateUiRendered,
    false,
  );
  assert.equal(
    fixture.report.observation.composition.sharedEngine,
    "pure-c-ime-host-engine-platform-ios-4",
  );

  const dir = mkdtempSync(join(tmpdir(), "moui-ime-validator-passed-"));
  try {
    const first = join(dir, "ios-ime-run1.json");
    const second = join(dir, "ios-ime-run2.json");
    writeFileSync(first, fixture.text);
    writeFileSync(second, fixture.text);
    assert.equal(runCli([first, "--repeat", second]), 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("accepts only the bounded honest UIKit-unavailable SKIP with null facts", () => {
  const skippedText = skippedReportText();
  const skipped = JSON.parse(skippedText);
  assert.deepEqual(
    validateIosImeReport(skipped, skippedText).errors,
    [],
  );
  assert.equal(skipped.evidenceBoundary, IOS_IME_SKIP_BOUNDARY);
  assert.equal(skipped.observation, null);
  assert.equal(skipped.observationChecksum, null);
  assert.equal(skipped.repeatDigest, null);

  const negated = JSON.parse(
    skippedReportText(
      "SKIP: UIKit UITextInput runtime is unavailable on this host; system keyboard and external IME delivery were not observed",
    ),
  );
  assert.deepEqual(
    validateIosImeReport(negated, JSON.stringify(negated)).errors,
    [],
  );

  const responderSkip = JSON.parse(
    skippedReportText(
      "SKIP: UIKit UITextInput proof responder is unavailable on this host",
    ),
  );
  assert.deepEqual(
    validateIosImeReport(responderSkip, JSON.stringify(responderSkip)).errors,
    [],
  );

  for (const [reason, expected] of [
    ["SKIP: the proof was disabled deliberately", "unavailable on this host"],
    ["not skipped", "explicit SKIP"],
    ["SKIP:", "non-empty"],
  ]) {
    const report = JSON.parse(skippedReportText(reason));
    assertRejected(report, JSON.stringify(report), expected);
  }

  const wrongBoundary = JSON.parse(skippedReportText());
  wrongBoundary.evidenceBoundary = IOS_IME_PASS_BOUNDARY;
  assertRejected(
    wrongBoundary,
    JSON.stringify(wrongBoundary),
    "skipped report evidenceBoundary must be exactly",
  );

  for (const field of [
    "observation",
    "observationChecksum",
    "repeatDigest",
  ]) {
    const nonNull = JSON.parse(skippedReportText());
    nonNull[field] = {};
    assertRejected(
      nonNull,
      JSON.stringify(nonNull),
      "must carry null observation",
    );
  }

  assertRejected(
    JSON.parse(skippedReportText("SKIP: iOS UIKit UITextInput runtime is unavailable on this host: " + "x".repeat(512))),
    skippedReportText("SKIP: iOS UIKit UITextInput runtime is unavailable on this host: " + "x".repeat(512)),
    "bounded single-line explanation",
  );

  const falseClaim = JSON.parse(
    skippedReportText(
      "SKIP: iOS UIKit UITextInput runtime is unavailable on this host, but system keyboard delivery was observed",
    ),
  );
  assertRejected(
    falseClaim,
    JSON.stringify(falseClaim),
    "unsupported system keyboard delivery evidence",
  );
});

test("rejects failed, wrong-boundary, and legacy seam reports", () => {
  const failed = {
    schemaVersion: 1,
    kind: "moui-sun-ios-ime-proof",
    status: "failed",
    reason: "FAILED: UIKit UITextInput composition failed",
    evidenceBoundary: IOS_IME_PASS_BOUNDARY,
    observation: null,
    observationChecksum: null,
    repeatDigest: null,
  };
  assertRejected(failed, JSON.stringify(failed), "status must be passed or skipped");

  const wrongBoundary = encodePassedPayload(
    passedReportPayload({
      evidenceBoundary: `${IOS_IME_PASS_BOUNDARY}-physical-device`,
    }),
  );
  assertRejected(
    wrongBoundary.report,
    wrongBoundary.text,
    "passed report evidenceBoundary must be exactly",
  );

  const legacyObservation = {
    bridgeAttached: true,
    preedit: ["ni", "nihao"],
    committed: "hello nihao",
    callbackErrors: 0,
  };
  const legacy = encodePassedPayload(
    passedReportPayload({ observation: legacyObservation }),
  );
  assertRejected(
    legacy.report,
    legacy.text,
    "observation keys/order must be exactly",
  );
});

test("rejects duplicate keys, malformed JSON, partial observations, and pass with null facts", () => {
  const fixture = encodePassedPayload(passedReportPayload());
  const duplicateText = fixture.text.replace(
    "{\"schemaVersion\":1,",
    "{\"schemaVersion\":1,\"schemaVersion\":1,",
  );
  const duplicateReport = JSON.parse(duplicateText);
  assertRejected(
    duplicateReport,
    duplicateText,
    "duplicate JSON object key",
  );

  const dir = mkdtempSync(join(tmpdir(), "moui-ime-validator-malformed-"));
  try {
    const malformedPath = join(dir, "malformed.json");
    writeFileSync(malformedPath, "{\"schemaVersion\":1");
    assert.equal(runCli([malformedPath]), 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  const partialObservation = structuredClone(
    IOS_IME_EXPECTED_OBSERVATION,
  );
  delete partialObservation.cleanup;
  const partial = encodePassedPayload(
    passedReportPayload({ observation: partialObservation }),
  );
  assertRejected(
    partial.report,
    partial.text,
    "observation keys/order must be exactly",
  );

  const nullPayload = {
    schemaVersion: 1,
    kind: "moui-sun-ios-ime-proof",
    status: "passed",
    reason: "",
    evidenceBoundary: IOS_IME_PASS_BOUNDARY,
    observation: null,
    observationChecksum: "fnv1a64:0",
  };
  const nullFact = encodePassedPayload(nullPayload);
  assertRejected(
    nullFact.report,
    nullFact.text,
    "observation must be an object",
  );
});

test("rejects polluted observations, missing cleanup, false claims, and wrong runtime identifiers", () => {
  const observation = structuredClone(IOS_IME_EXPECTED_OBSERVATION);
  observation.lifecycle.systemKeyboardDelivered = true;
  const falseKeyboard = encodePassedPayload(
    passedReportPayload({ observation }),
  );
  assertRejected(
    falseKeyboard.report,
    falseKeyboard.text,
    "observation.lifecycle does not exactly match",
  );

  const cleanupObservation = structuredClone(
    IOS_IME_EXPECTED_OBSERVATION,
  );
  cleanupObservation.cleanup.retainedHandleCount = 1;
  cleanupObservation.cleanup.retainedResponderObjectCount = 1;
  const retained = encodePassedPayload(
    passedReportPayload({ observation: cleanupObservation }),
  );
  assertRejected(
    retained.report,
    retained.text,
    "observation.cleanup does not exactly match",
  );

  const missingCleanup = structuredClone(
    IOS_IME_EXPECTED_OBSERVATION,
  );
  delete missingCleanup.cleanup.bridgeDisposed;
  const unclean = encodePassedPayload(
    passedReportPayload({ observation: missingCleanup }),
  );
  assertRejected(
    unclean.report,
    unclean.text,
    "observation.cleanup keys/order must be exactly",
  );

  const extraClaim = structuredClone(IOS_IME_EXPECTED_OBSERVATION);
  extraClaim.lifecycle.vendorSuperiority = true;
  const fabricated = encodePassedPayload(
    passedReportPayload({ observation: extraClaim }),
  );
  assertRejected(
    fabricated.report,
    fabricated.text,
    "observation.lifecycle keys/order must be exactly",
  );

  for (const [runtimePatch, expected] of [
    [{ simulatorDeviceName: "unset" }, "simulatorDeviceName must be a non-empty runtime identifier"],
    [{ simulatorRuntimeIdentifier: "iOS runtime" }, "CoreSimulator iOS runtime identifier"],
    [{ iosVersion: "unset" }, "numeric iOS version"],
    [{ deviceModel: "iPad" }, "iPhone simulator model"],
    [{ uikitProtocolAvailable: false }, "uikitProtocolAvailable must be exactly true"],
  ]) {
    const runtime = {
      ...IOS_IME_EXPECTED_RUNTIME,
      ...runtimePatch,
    };
    const fixture = passedReportText({
      observation: {
        ...structuredClone(IOS_IME_EXPECTED_OBSERVATION),
        runtime,
      },
    });
    assertRejected(
      JSON.parse(fixture),
      fixture,
      expected,
    );
  }
});

test("rejects wrong observation checksum, repeat digest, checksum format, and trailing bytes", () => {
  const wrongChecksumPayload = passedReportPayload({
    observationChecksum: "fnv1a64:0",
  });
  const wrongChecksum = encodePassedPayload(wrongChecksumPayload);
  assertRejected(
    wrongChecksum.report,
    wrongChecksum.text,
    "observationChecksum mismatch",
  );

  const valid = encodePassedPayload(passedReportPayload());
  const wrongDigestText = valid.text.replace(
    /"repeatDigest":"fnv1a64:[0-9]+"\}$/,
    "\"repeatDigest\":\"fnv1a64:0\"}",
  );
  const wrongDigestReport = JSON.parse(wrongDigestText);
  assertRejected(
    wrongDigestReport,
    wrongDigestText,
    "repeatDigest mismatch",
  );

  const malformedDigestText = valid.text.replace(
    /"repeatDigest":"fnv1a64:[0-9]+"\}$/,
    "\"repeatDigest\":\"sha256:abc\"}",
  );
  assertRejected(
    JSON.parse(malformedDigestText),
    malformedDigestText,
    "deterministic repeatDigest suffix",
  );

  assertRejected(
    valid.report,
    `${valid.text}\n`,
    "compact deterministic JSON",
  );
});

test("rejects observation schema permutations and mismatched bridge/query facts", () => {
  const reorderedObservation = {};
  for (const key of [
    "lifecycle",
    "composition",
    "cleanup",
    "anchor",
    "steps",
    "runtime",
    "current",
    "bridge",
  ]) {
    reorderedObservation[key] = structuredClone(
      IOS_IME_EXPECTED_OBSERVATION[key],
    );
  }
  const reordered = encodePassedPayload(
    passedReportPayload({ observation: reorderedObservation }),
  );
  assertRejected(
    reordered.report,
    reordered.text,
    "observation keys/order must be exactly",
  );

  const wrongStepObservation = structuredClone(
    IOS_IME_EXPECTED_OBSERVATION,
  );
  wrongStepObservation.steps[2].selectedRange = { location: 0, length: 4 };
  const wrongStep = encodePassedPayload(
    passedReportPayload({ observation: wrongStepObservation }),
  );
  assertRejected(
    wrongStep.report,
    wrongStep.text,
    "observation.steps[2] differs",
  );

  const wrongCountObservation = structuredClone(
    IOS_IME_EXPECTED_OBSERVATION,
  );
  wrongCountObservation.bridge.mappedCallbackCounts.setMarkedText = 2;
  const wrongCount = encodePassedPayload(
    passedReportPayload({ observation: wrongCountObservation }),
  );
  assertRejected(
    wrongCount.report,
    wrongCount.text,
    "observation.bridge does not exactly match",
  );

  const wrongQueryObservation = structuredClone(
    IOS_IME_EXPECTED_OBSERVATION,
  );
  wrongQueryObservation.current.selectedRange = { location: 9, length: 2 };
  const wrongQuery = encodePassedPayload(
    passedReportPayload({ observation: wrongQueryObservation }),
  );
  assertRejected(
    wrongQuery.report,
    wrongQuery.text,
    "observation.current does not exactly match",
  );
});

