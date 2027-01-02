#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  GLES_EVIDENCE_BOUNDARY,
  GLES_PROOF_KIND,
  PROOF_FAILURE_REASONS,
  UNAVAILABLE_REASONS,
} from "./write-gles-proof.mjs";

const dir = dirname(fileURLToPath(import.meta.url));
const gatePath = join(dir, "check-gles-proof.mjs");

function passedReport() {
  return {
    schemaVersion: 1,
    kind: GLES_PROOF_KIND,
    status: "passed",
    reason: null,
    probeStatus: 1,
    runStatus: 0,
    glesChecksum: "12594935763632078293",
    nonClearPixels: 1376,
    repeatCount: 2,
    repeatEqual: true,
    driverInfo: {
      vendor: "Google Inc. (Google)",
      renderer: "Android Emulator OpenGL ES Translator (Google SwiftShader)",
      version: "OpenGL ES 3.2 (Google SwiftShader)",
    },
    accelerationMode: "tcg-software",
    evidenceBoundary: GLES_EVIDENCE_BOUNDARY,
  };
}

function skippedReport(probeStatus) {
  return {
    ...passedReport(),
    status: "skipped",
    reason: UNAVAILABLE_REASONS[probeStatus],
    probeStatus,
    runStatus: null,
    glesChecksum: null,
    nonClearPixels: null,
    repeatCount: null,
    repeatEqual: null,
    driverInfo: null,
  };
}

function failedReport(runStatus, overrides = {}) {
  return {
    ...passedReport(),
    status: "failed",
    reason: PROOF_FAILURE_REASONS[runStatus],
    runStatus,
    glesChecksum: null,
    nonClearPixels: null,
    repeatCount: 2,
    repeatEqual:
      runStatus >= 10 && runStatus <= 12
        ? false
        : runStatus === 13
          ? true
          : null,
    ...overrides,
  };
}

function runGate(report) {
  const tempDir = mkdtempSync(join(tmpdir(), "moui-gles-gate-"));
  const reportPath = join(tempDir, "gles-proof.json");
  writeFileSync(
    reportPath,
    typeof report === "string" ? report : JSON.stringify(report, null, 2) + "\n",
  );
  try {
    return spawnSync(process.execPath, [gatePath, reportPath], {
      encoding: "utf8",
      timeout: 10000,
    });
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

test("GLES gate accepts validator-clean software-GLES pass and unavailable SKIPs", () => {
  const passed = runGate(passedReport());
  assert.equal(passed.status, 0, passed.stderr);
  assert.match(passed.stdout, /software-GLES proof PASSED/);
  assert.match(passed.stdout, /checksum=12594935763632078293/);
  assert.match(passed.stdout, /evidenceBoundary=android-emulator-software-gles/);

  for (const probeStatus of [2, 3, 4, 5, 6]) {
    const skipped = runGate(skippedReport(probeStatus));
    assert.equal(skipped.status, 0, skipped.stderr);
    assert.match(skipped.stdout, /software-GLES proof honest SKIP/);
    assert.match(skipped.stdout, new RegExp(`probeStatus=${probeStatus}`));
    assert.doesNotMatch(skipped.stdout, /PASSED/);
  }
});

test("GLES gate fails ready-context proof failures, zero checksum, zero non-clear, and repeat mismatches", () => {
  for (const runStatus of [7, 8, 9, 10, 11, 12, 13]) {
    const failed = runGate(failedReport(runStatus));
    assert.equal(failed.status, 1, failed.stderr);
    assert.match(failed.stderr, /software-GLES proof FAILED/);
    assert.doesNotMatch(failed.stdout, /proof PASSED/);
  }
  for (const report of [
    {
      ...passedReport(),
      status: "failed",
      reason: "GLES proof failed: checksum is zero (runStatus=0)",
      glesChecksum: "0",
    },
    {
      ...passedReport(),
      status: "failed",
      reason: "GLES proof failed: non-clear pixel count is 0 (runStatus=0)",
      nonClearPixels: 0,
    },
    {
      ...passedReport(),
      status: "failed",
      reason: "GLES proof failed: unknown runStatus=42",
      runStatus: 42,
    },
    { ...passedReport(), repeatEqual: false },
  ]) {
    const result = runGate(report);
    assert.equal(result.status, 1, result.stderr);
  }
});

test("GLES gate rejects missing driver, unknown status, contradictory reason, unavailable pass, and false claim flags", () => {
  const reports = [
    { ...passedReport(), driverInfo: null },
    { ...passedReport(), status: "weird" },
    { ...passedReport(), reason: "not really failed" },
    {
      ...skippedReport(2),
      status: "passed",
      reason: null,
      glesChecksum: "1",
      nonClearPixels: 1,
      repeatCount: 2,
      repeatEqual: true,
      driverInfo: passedReport().driverInfo,
    },
    { ...passedReport(), hardwareGpu: true },
    { ...passedReport(), physicalDesktopL3: true },
    { ...passedReport(), parity: true },
    { ...passedReport(), superiority: true },
    { ...passedReport(), gatePass: true },
    { ...passedReport(), presentMs: 0.01 },
    { ...passedReport(), promotion: true },
  ];
  for (const report of reports) {
    const result = runGate(report);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /invalid/);
  }
});

test("GLES gate fails closed on missing or malformed report files", () => {
  const missing = runGate("{not-json}");
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /could not be read/);

  const malformed = runGate({ ...passedReport(), kind: "wrong-kind" });
  assert.equal(malformed.status, 1);
  assert.match(malformed.stderr, /invalid/);
});
