#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  GLES_EVIDENCE_BOUNDARY,
  GLES_PROOF_KIND,
  MISSING_DRIVER_REASON,
  PROOF_FAILURE_REASONS,
  UNAVAILABLE_REASONS,
  ZERO_CHECKSUM_REASON,
  ZERO_NON_CLEAR_REASON,
  assembleGlesProofReport,
  parseTaggedGlesReport,
  validateGlesActivityReport,
} from "./write-gles-proof.mjs";

const dir = dirname(fileURLToPath(import.meta.url));

const REPEATED_CHECKSUM = "12594935763632078293";
const NON_CLEAR = 1376;
const DRIVER = {
  vendor: "Google Inc. (Google)",
  renderer: "Android Emulator OpenGL ES Translator (Google SwiftShader)",
  version: "OpenGL ES 3.2 (Google SwiftShader)",
};

function passedReport(overrides = {}) {
  return {
    schemaVersion: 1,
    kind: GLES_PROOF_KIND,
    status: "passed",
    reason: null,
    probeStatus: 1,
    runStatus: 0,
    glesChecksum: REPEATED_CHECKSUM,
    nonClearPixels: NON_CLEAR,
    repeatCount: 2,
    repeatEqual: true,
    driverInfo: { ...DRIVER },
    accelerationMode: "tcg-software",
    evidenceBoundary: GLES_EVIDENCE_BOUNDARY,
    ...overrides,
  };
}

function skippedReport(probeStatus, overrides = {}) {
  return {
    schemaVersion: 1,
    kind: GLES_PROOF_KIND,
    status: "skipped",
    reason: UNAVAILABLE_REASONS[probeStatus],
    probeStatus,
    runStatus: null,
    glesChecksum: null,
    nonClearPixels: null,
    repeatCount: null,
    repeatEqual: null,
    driverInfo: null,
    accelerationMode: "tcg-software",
    evidenceBoundary: GLES_EVIDENCE_BOUNDARY,
    ...overrides,
  };
}

function failureReport(runStatus, overrides = {}) {
  const repeatEqual =
    runStatus === 7 || runStatus === 8 || runStatus === 9
      ? null
      : runStatus === 13
        ? true
        : false;
  return {
    schemaVersion: 1,
    kind: GLES_PROOF_KIND,
    status: "failed",
    reason: PROOF_FAILURE_REASONS[runStatus],
    probeStatus: 1,
    runStatus,
    glesChecksum: null,
    nonClearPixels: null,
    repeatCount: 2,
    repeatEqual,
    driverInfo: { ...DRIVER },
    accelerationMode: "tcg-software",
    evidenceBoundary: GLES_EVIDENCE_BOUNDARY,
    ...overrides,
  };
}

function taggedLine(report) {
  return `12-30 12:00:00.000  1234  1234 I MOUI_ANDROID_GLES_PROOF: ${JSON.stringify(report)}`;
}

test("validator accepts a passed report with exact repeated checksum, non-clear count, and driver fields", () => {
  const report = passedReport();
  assert.deepEqual(validateGlesActivityReport(report), []);
  assert.equal(report.glesChecksum, REPEATED_CHECKSUM);
  assert.equal(report.nonClearPixels, NON_CLEAR);
  assert.equal(report.repeatCount, 2);
  assert.equal(report.repeatEqual, true);
  assert.deepEqual(report.driverInfo, DRIVER);
});

test("validator accepts each typed unavailable SKIP probe code 2..6 with its mapped reason and null proof fields", () => {
  for (const probeStatus of [2, 3, 4, 5, 6]) {
    const report = skippedReport(probeStatus);
    assert.deepEqual(validateGlesActivityReport(report), [], `probeStatus=${probeStatus}`);
    assert.equal(report.reason, UNAVAILABLE_REASONS[probeStatus]);
    assert.equal(report.runStatus, null);
    assert.equal(report.glesChecksum, null);
    assert.equal(report.nonClearPixels, null);
    assert.equal(report.repeatCount, null);
    assert.equal(report.repeatEqual, null);
    assert.equal(report.driverInfo, null);
  }
});

test("validator accepts ready-context proof failures 7..13 as honest failed reports", () => {
  for (const runStatus of [7, 8, 9, 10, 11, 12, 13]) {
    const report = failureReport(runStatus);
    assert.deepEqual(validateGlesActivityReport(report), [], `runStatus=${runStatus}`);
    assert.equal(report.status, "failed");
    assert.equal(report.reason, PROOF_FAILURE_REASONS[runStatus]);
    assert.equal(report.glesChecksum, null);
    assert.equal(report.nonClearPixels, null);
  }
});

test("validator rejects zero checksum and zero non-clear pixels in claimed passes and accepts honest typed failure shapes", () => {
  assert.ok(
    validateGlesActivityReport(
      passedReport({ glesChecksum: "0" }),
    ).some((error) => /nonzero glesChecksum/.test(error)),
  );
  assert.ok(
    validateGlesActivityReport(
      passedReport({ nonClearPixels: 0 }),
    ).some((error) => /positive integer/.test(error)),
  );
  assert.deepEqual(
    validateGlesActivityReport(
      passedReport({
        status: "failed",
        reason: ZERO_CHECKSUM_REASON,
        glesChecksum: "0",
      }),
    ),
    [],
  );
  assert.deepEqual(
    validateGlesActivityReport(
      passedReport({
        status: "failed",
        reason: ZERO_NON_CLEAR_REASON,
        nonClearPixels: 0,
      }),
    ),
    [],
  );
});

test("validator rejects repeated-frame mismatch claims and missing driver fields", () => {
  assert.ok(
    validateGlesActivityReport(
      passedReport({ repeatEqual: false }),
    ).some((error) => /repeatEqual=true/.test(error)),
  );
  assert.ok(
    validateGlesActivityReport(
      passedReport({ repeatCount: null }),
    ).some((error) => /repeatCount/.test(error)),
  );
  assert.ok(
    validateGlesActivityReport(
      passedReport({ driverInfo: null }),
    ).some((error) => /driverInfo/.test(error)),
  );
  assert.ok(
    validateGlesActivityReport(
      passedReport({ driverInfo: { ...DRIVER, renderer: "  " } }),
    ).some((error) => /driverInfo\.renderer/.test(error)),
  );
  assert.ok(
    validateGlesActivityReport(
      passedReport({ driverInfo: { vendor: "V", renderer: "R" } }),
    ).some((error) => /driverInfo\.version/.test(error)),
  );
  assert.deepEqual(
    validateGlesActivityReport(
      passedReport({
        status: "failed",
        reason: MISSING_DRIVER_REASON,
        driverInfo: null,
      }),
    ),
    [],
  );
});

test("validator rejects unknown status, probe, and run codes as well as contradictory reasons", () => {
  assert.ok(
    validateGlesActivityReport(
      passedReport({ status: "unknown" }),
    ).some((error) => /status/.test(error)),
  );
  assert.ok(
    validateGlesActivityReport(
      passedReport({ probeStatus: 8 }),
    ).some((error) => /unknown/.test(error)),
  );
  assert.ok(
    validateGlesActivityReport(
      passedReport({ runStatus: 99 }),
    ).some((error) => /unknown/.test(error)),
  );
  assert.ok(
    validateGlesActivityReport(
      passedReport({ reason: "looks good" }),
    ).some((error) => /null reason/.test(error)),
  );
  assert.ok(
    validateGlesActivityReport(
      skippedReport(3, { reason: UNAVAILABLE_REASONS[2] }),
    ).some((error) => /requires reason/.test(error)),
  );
  assert.ok(
    validateGlesActivityReport(
      failureReport(7, { reason: PROOF_FAILURE_REASONS[8] }),
    ).some((error) => /requires reason/.test(error)),
  );
});

test("validator rejects unavailable-but-claimed-pass and unmeasured or false claim fields", () => {
  const unavailableClaim = skippedReport(2, {
    status: "passed",
    reason: null,
  });
  assert.ok(
    validateGlesActivityReport(unavailableClaim).some((error) =>
      /must report status=skipped/.test(error),
    ),
  );
  for (const field of [
    "hardwareGpu",
    "physicalDesktopL3",
    "parity",
    "superiority",
    "gatePass",
    "presentMs",
    "promotion",
  ]) {
    assert.ok(
      validateGlesActivityReport(passedReport({ [field]: true })).some(
        (error) => /unexpected report field/.test(error),
      ),
      `${field} must be rejected`,
    );
    assert.ok(
      validateGlesActivityReport(passedReport({ [field]: false })).some(
        (error) => /unexpected report field/.test(error),
      ),
      `${field} claim field must be absent`,
    );
  }
  assert.ok(
    validateGlesActivityReport(passedReport({ extraClaim: "asserted" })).some(
      (error) => /unexpected report field extraClaim/.test(error),
    ),
  );
});

test("tagged line parser rejects missing, duplicate, and malformed MOUI_ANDROID_GLES_PROOF lines", () => {
  const missing = parseTaggedGlesReport("no proof line here");
  assert.equal(missing.taggedLineCount, 0);
  assert.equal(missing.parsed, null);
  assert.equal(missing.parseError, null);
  assert.match(
    assembleGlesProofReport({
      activityLogPath: "",
      accelerationMode: "tcg-software",
    }).reason,
    /no MOUI_ANDROID_GLES_PROOF report line/,
  );

  const line = taggedLine(passedReport());
  const duplicate = parseTaggedGlesReport(`${line}\n${line}`);
  assert.equal(duplicate.taggedLineCount, 2);
  assert.equal(duplicate.parsed, null);
  assert.match(duplicate.parseError, /expected exactly one/);
  const duplicatePath = join(tmpdir(), `moui-gles-duplicate-${process.pid}.log`);
  writeFileSync(duplicatePath, `${line}\n${line}\n`);
  try {
    assert.match(
      assembleGlesProofReport({
        activity: undefined,
        activityLogPath: duplicatePath,
        accelerationMode: "tcg-software",
      }).reason,
      /expected exactly one/,
    );
  } finally {
    rmSync(duplicatePath, { force: true });
  }

  const malformedObject = parseTaggedGlesReport(
    "I MOUI_ANDROID_GLES_PROOF: {not-json}",
  );
  assert.equal(malformedObject.taggedLineCount, 1);
  assert.equal(malformedObject.parsed, null);
  assert.match(malformedObject.parseError, /did not parse/);

  const malformedShape = parseTaggedGlesReport(
    "I MOUI_ANDROID_GLES_PROOF: no-json-object",
  );
  assert.equal(malformedShape.parsed, null);
  assert.match(malformedShape.parseError, /did not contain one JSON object/);
});

test("report assembler validates parsed tagged evidence and fails closed on invalid passes", () => {
  const accepted = assembleGlesProofReport({
    activity: passedReport(),
    accelerationMode: "tcg-software",
  });
  assert.equal(accepted.status, "passed");
  assert.equal(accepted.glesChecksum, REPEATED_CHECKSUM);

  const rejected = assembleGlesProofReport({
    activity: passedReport({ glesChecksum: "0" }),
    accelerationMode: "tcg-software",
  });
  assert.equal(rejected.status, "failed");
  assert.match(rejected.reason, /nonzero glesChecksum/);
});

test("GlesProofActivity emits one tagged offscreen report with process-wide guards and exact boundary", () => {
  const activitySource = readFileSync(
    join(dir, "harness", "GlesProofActivity.java"),
    "utf8",
  );
  assert.match(
    activitySource,
    /\bprivate static final AtomicBoolean\s+PROOF_STARTED\s*=\s*new AtomicBoolean\(false\);/,
  );
  assert.match(
    activitySource,
    /\bprivate static final AtomicBoolean\s+REPORT_EMITTED\s*=\s*new AtomicBoolean\(false\);/,
  );
  assert.doesNotMatch(activitySource, /\bprivate final AtomicBoolean\b/);
  assert.equal((activitySource.match(/Log\.i\(TAG,/g) ?? []).length, 1);
  assert.match(activitySource, /MOUI_ANDROID_GLES_PROOF/);
  assert.match(
    activitySource,
    /android-emulator-software-gles-offscreen-not-physical-device-not-hardware-gpu-L3/,
  );
  assert.match(activitySource, /private static native int probeStatus\(\);/);
  assert.match(activitySource, /private static native byte\[\] driverInfo\(\);/);
  assert.match(activitySource, /private static native int runProof\(\);/);
  assert.doesNotMatch(activitySource, /private void runProof\(\)/);
  assert.match(activitySource, /private void executeProof\(\)/);
  assert.match(activitySource, /private static native long checksum\(\);/);
  assert.match(activitySource, /private static native int nonClearPixels\(\);/);
  for (const field of [
    "hardwareGpu",
    "physicalDesktopL3",
    "parity",
    "superiority",
    "gatePass",
    "presentMs",
  ]) {
    assert.doesNotMatch(activitySource, new RegExp(`"${field}"`));
  }

  const manifest = readFileSync(
    join(dir, "harness", "AndroidManifest.xml"),
    "utf8",
  );
  assert.match(manifest, /android:name="\.DeviceProofActivity"/);
  assert.match(manifest, /android:name="\.GlesProofActivity"/);
});
