#!/usr/bin/env node
import assert from "node:assert/strict";
import test from "node:test";
import {
  EXPECTED_CHECKSUM,
  assembleDeviceProofReport,
  parseTaggedActivityReport,
  validateActivityReport,
  validateDeviceProofReport,
} from "./write-device-proof.mjs";

function validActivityReport(overrides = {}) {
  return {
    schemaVersion: 1,
    kind: "moui-sun-android-device-proof",
    status: "passed",
    pixelWidth: 96,
    pixelHeight: 64,
    expectedChecksum: EXPECTED_CHECKSUM,
    baselineChecksum: EXPECTED_CHECKSUM,
    presentedChecksum: EXPECTED_CHECKSUM,
    pixelCopyReadbackChecksum: EXPECTED_CHECKSUM,
    readbackWidth: 96,
    readbackHeight: 64,
    surfacePresentationStatus: 0,
    textStatus: 0,
    textStatusMeaning:
      "android.text bridge resolved metrics and measured text on Android runtime",
    textMetrics: {
      text: "AB",
      family: "sans-serif",
      size: 14,
      width: 19.25,
      ascent: 13.0,
      descent: 3.0,
      height: 18.0,
      leading: 2.0,
      capHeight: 10.0,
      xHeight: 7.0,
      baseline: 13.0,
    },
    evidenceBoundary: "emulator-route-level-not-physical-device-L3",
    reason: null,
    ...overrides,
  };
}

function validMetadata(overrides = {}) {
  return {
    emulatorApi: 35,
    emulatorImage: "system-images;android-35;google_apis;x86_64",
    emulatorAbi: "x86_64",
    avdName: "moui-sun-proof-api35",
    bootStatus: "completed",
    bootDurationSeconds: 42,
    sysBootCompleted: "1",
    emulatorVersion: "Android emulator version 35.1.0",
    adbVersion: "Android Debug Bridge version 1.0.41",
    ...overrides,
  };
}

test("valid Activity report passes strict validation", () => {
  const report = validActivityReport();
  assert.deepEqual(validateActivityReport(report), []);
});

test("Activity checksum, presentation, text, and metrics mismatches fail", () => {
  assert.ok(
    validateActivityReport(
      validActivityReport({ pixelCopyReadbackChecksum: "1" }),
    ).some((error) => error.includes("pixelCopyReadbackChecksum")),
  );
  assert.ok(
    validateActivityReport(
      validActivityReport({ surfacePresentationStatus: 4 }),
    ).some((error) => error.includes("surfacePresentationStatus")),
  );
  assert.ok(
    validateActivityReport(validActivityReport({ textStatus: 2 })).some(
      (error) => error.includes("textStatus"),
    ),
  );
  assert.ok(
    validateActivityReport(
      validActivityReport({
        textMetrics: { ...validActivityReport().textMetrics, width: 0 },
      }),
    ).some((error) => error.includes("textMetrics.width")),
  );
  assert.ok(
    validateActivityReport(
      validActivityReport({ evidenceBoundary: "physical-device-L3" }),
    ).some((error) => error.includes("evidenceBoundary")),
  );
});

test("tagged logcat parser requires exactly one clean JSON report", () => {
  const log = `12-19 23:00:00.001  1234  1234 I MOUI_ANDROID_PROOF: ${JSON.stringify(validActivityReport())}\n`;
  const parsed = parseTaggedActivityReport(log);
  assert.equal(parsed.taggedLineCount, 1);
  assert.deepEqual(parsed.parsed, validActivityReport());
  assert.equal(parsed.parseError, null);

  assert.deepEqual(parseTaggedActivityReport("no proof here\n"), {
    taggedLineCount: 0,
    parsed: null,
    parseError: null,
  });
  const duplicated = parseTaggedActivityReport(log + log);
  assert.equal(duplicated.taggedLineCount, 2);
  assert.equal(duplicated.parsed, null);
  assert.match(duplicated.parseError, /exactly one/);
  const malformed = parseTaggedActivityReport(
    'I MOUI_ANDROID_PROOF: {"status":"passed"\n',
  );
  assert.equal(malformed.parsed, null);
  assert.match(malformed.parseError, /JSON object|did not parse/);
});

test("assembled passed report retains checksums, metrics, and evidence boundary", () => {
  const report = assembleDeviceProofReport({
    mode: "activity",
    activity: validActivityReport(),
    metadata: validMetadata(),
  });
  assert.equal(report.status, "passed");
  assert.equal(report.reason, null);
  assert.equal(report.baselineChecksum, EXPECTED_CHECKSUM);
  assert.equal(report.presentedChecksum, EXPECTED_CHECKSUM);
  assert.equal(report.pixelCopyReadbackChecksum, EXPECTED_CHECKSUM);
  assert.equal(report.textStatus, 0);
  assert.equal(report.textMetrics.width, 19.25);
  assert.equal(
    report.evidenceBoundary,
    "emulator-route-level-not-physical-device-L3",
  );
  assert.deepEqual(validateDeviceProofReport(report), []);
});

test("failed Activity report is a failure with the concrete check mismatch", () => {
  const report = assembleDeviceProofReport({
    mode: "activity",
    activity: validActivityReport({
      status: "failed",
      reason: "PixelCopy readback checksum 1 differs from native Sun baseline",
      pixelCopyReadbackChecksum: "1",
    }),
    metadata: validMetadata(),
  });
  assert.equal(report.status, "failed");
  assert.match(report.reason, /PixelCopy readback checksum/);
  assert.match(report.reason, /pixelCopyReadbackChecksum/);
});

test("explicit skip keeps proof fields null and starts reason with SKIP", () => {
  const report = assembleDeviceProofReport({
    mode: "skipped",
    reason: "/dev/kvm is absent",
    metadata: validMetadata({
      bootStatus: "not-booted",
      bootDurationSeconds: null,
      sysBootCompleted: null,
    }),
  });
  assert.equal(report.status, "skipped");
  assert.match(report.reason, /^SKIP: \/dev\/kvm is absent$/);
  assert.equal(report.baselineChecksum, null);
  assert.equal(report.presentedChecksum, null);
  assert.equal(report.pixelCopyReadbackChecksum, null);
  assert.equal(report.surfacePresentationStatus, null);
  assert.equal(report.textStatus, null);
  assert.equal(report.textMetrics, null);
  assert.deepEqual(validateDeviceProofReport(report), []);
});

test("invalid device-proof reports are rejected by the CI gate validator", () => {
  const unprefixed = assembleDeviceProofReport({
    mode: "skipped",
    reason: "unprefixed skip reason",
    metadata: validMetadata({ bootStatus: "not-booted" }),
  });
  unprefixed.reason = "unprefixed skip reason";
  assert.ok(validateDeviceProofReport(unprefixed).length > 0);

  const passed = assembleDeviceProofReport({
    mode: "activity",
    activity: validActivityReport(),
    metadata: validMetadata({ bootStatus: "timeout" }),
  });
  assert.ok(
    validateDeviceProofReport(passed).some((error) =>
      error.includes("bootStatus"),
    ),
  );
});

test("missing Activity log yields a failure, never a skip", () => {
  const missing = assembleDeviceProofReport({
    mode: "activity",
    activityLogPath: "/nonexistent/moui-proof.log",
    metadata: validMetadata(),
  });
  assert.equal(missing.status, "failed");
  assert.match(missing.reason, /no MOUI_ANDROID_PROOF/);
});

test("Activity report with mismatched checksum is converted to failure", () => {
  const bad = assembleDeviceProofReport({
    mode: "activity",
    activity: validActivityReport({ status: "passed", baselineChecksum: "999" }),
    metadata: validMetadata(),
  });
  assert.equal(bad.status, "failed");
  assert.match(bad.reason, /baselineChecksum/);
});
