import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  EXECUTION_SKIP_REASON_DETAIL,
  PLATFORM_SKIP_REASON_DETAIL,
  buildNormalizedReport,
  makeSyntheticFailedReport,
  makeSyntheticSkipReport,
  normalizeRawReport,
  runMacosExternalImeProbe,
} from "../../scripts/ime-macos/macos-external-ime-probe.mjs";
import {
  EVIDENCE_BOUNDARY,
  PASSED_REASON,
} from "../../scripts/ime-macos/report-schema.mjs";
import {
  validateReportObject,
  validateRawReportObject,
  validateReportForRunner,
} from "../../scripts/ime-macos/validate-report.mjs";
import {
  makeObservation,
  makeRawFailed,
  makeRawPassed,
  makeRawSkippedNoSource,
} from "./composition-fixture.mjs";

const GENERATED_AT = "2026-12-30T00:00:00.000Z";

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "moui-ime-macos-probe-"));
}

function rawWriteSpawn(raw, status = 0) {
  const calls = [];
  const spawn = (command, args, options) => {
    calls.push({ command, args, options });
    if (command === "bash") {
      fs.mkdirSync(path.dirname(args[1]), { recursive: true });
      fs.writeFileSync(
        path.join(args[1], "build-status.json"),
        '{"status":"built"}\n',
      );
      return { stdout: "", stderr: "", status: 0, signal: null };
    }
    const reportIndex = args.indexOf("--report");
    fs.writeFileSync(args[reportIndex + 1], JSON.stringify(raw));
    return { stdout: "", stderr: "", status, signal: null };
  };
  spawn.calls = calls;
  return spawn;
}

test("non-macOS hosts emit a strict platform SKIP without spawning", () => {
  const dir = tempDir();
  try {
    const result = runMacosExternalImeProbe({
      outDir: dir,
      hostPlatform: "linux",
      generatedAt: GENERATED_AT,
    });
    assert.equal(result.status, "skipped");
    assert.equal(result.report.stage, "platform");
    assert.equal(result.report.reason, `SKIP: ${PLATFORM_SKIP_REASON_DETAIL}`);
    assert.equal(result.report.evidenceBoundary, EVIDENCE_BOUNDARY);
    assert.equal(result.report.checksum, null);
    assert.deepEqual(result.report.skipEvidence.enumeratedSources, []);
    assert.equal(result.report.skipEvidence.cleanup, null);
    validateReportObject(result.report);
    assert.deepEqual(JSON.parse(fs.readFileSync(result.reportPath, "utf8")), result.report);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("missing probe binary emits a strict tooling SKIP", () => {
  const dir = tempDir();
  try {
    const result = runMacosExternalImeProbe({
      outDir: dir,
      hostPlatform: "darwin",
      binary: path.join(dir, "missing-binary"),
      build: false,
      generatedAt: GENERATED_AT,
    });
    assert.equal(result.status, "skipped");
    assert.equal(result.report.stage, "tooling");
    assert.equal(result.report.reason, `SKIP: ${EXECUTION_SKIP_REASON_DETAIL}`);
    validateReportObject(result.report);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("raw passed and skipped reports normalize into strict reports", () => {
  const passed = buildNormalizedReport(makeRawPassed(), {
    runId: "run-1",
    generatedAt: GENERATED_AT,
  });
  assert.equal(passed.status, "passed");
  assert.equal(passed.reason, PASSED_REASON);
  assert.equal(passed.stage, "complete");
  assert.equal(passed.checksum, buildNormalizedReport(makeRawPassed(), { runId: "run-2", generatedAt: GENERATED_AT }).checksum);

  const skipped = buildNormalizedReport(makeRawSkippedNoSource(), {
    runId: "run-1",
    generatedAt: GENERATED_AT,
  });
  assert.equal(skipped.status, "skipped");
  assert.equal(skipped.stage, "input-source");
  assert.equal(skipped.checksum, null);
  assert.equal(skipped.skipEvidence.enumeratedSources.length, 1);
});

test("normalization rejects a raw passed reason that is not pinned", () => {
  const raw = makeRawPassed({ reason: "observed something" });
  assert.equal(validateRawReportObject(raw).status, "passed");
  assert.throws(
    () => normalizeRawReport(raw, { runId: "run-1", generatedAt: GENERATED_AT }),
    /pinned passed reason/,
  );
});

test("normalization rejects a raw SKIP whose reason does not pin reasonDetail", () => {
  const raw = makeRawSkippedNoSource();
  raw.reason = "SKIP: something else entirely";
  assert.throws(
    () => buildNormalizedReport(raw, { runId: "run-1", generatedAt: GENERATED_AT }),
    /reasonDetail/,
  );
});

test("darwin run with a mock binary normalizes a no-source SKIP", () => {
  const dir = tempDir();
  try {
    fs.writeFileSync(path.join(dir, "probe"), "");
    const spawn = rawWriteSpawn(makeRawSkippedNoSource(), 0);
    const result = runMacosExternalImeProbe({
      repoRoot: dir,
      outDir: dir,
      hostPlatform: "darwin",
      binary: path.join(dir, "probe"),
      build: false,
      spawnSync: spawn,
      generatedAt: GENERATED_AT,
    });
    assert.equal(result.status, "skipped");
    assert.equal(result.report.stage, "input-source");
    assert.equal(spawn.calls.length, 1);
    assert.equal(spawn.calls[0].command, path.join(dir, "probe"));
    assert.deepEqual(spawn.calls[0].args, [
      "--report",
      path.join(dir, "raw-report-run-1.json"),
    ]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("darwin double run requires repeat-identical passed checksums", () => {
  const dir = tempDir();
  try {
    fs.writeFileSync(path.join(dir, "probe"), "");
    const spawn = rawWriteSpawn(makeRawPassed(), 0);
    const result = runMacosExternalImeProbe({
      repoRoot: dir,
      outDir: dir,
      hostPlatform: "darwin",
      binary: path.join(dir, "probe"),
      build: false,
      runs: 2,
      spawnSync: spawn,
      generatedAt: GENERATED_AT,
    });
    assert.equal(result.status, "passed");
    assert.equal(result.pair.valid, true);
    assert.equal(result.pair.repeatStable, true);
    assert.equal(result.pair.checksumsEqual, true);
    assert.equal(result.reports.length, 2);
    assert.equal(result.reports[0].checksum, result.reports[1].checksum);
    assert.equal(fs.existsSync(path.join(dir, "summary.json")), true);
    const summary = JSON.parse(fs.readFileSync(path.join(dir, "summary.json"), "utf8"));
    assert.equal(summary.status, "passed");
    assert.equal(summary.repeatStable, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a binary exit-code mismatch against its raw report fails closed", () => {
  const dir = tempDir();
  try {
    fs.writeFileSync(path.join(dir, "probe"), "");
    const spawn = rawWriteSpawn(makeRawPassed(), 1);
    const result = runMacosExternalImeProbe({
      repoRoot: dir,
      outDir: dir,
      hostPlatform: "darwin",
      binary: path.join(dir, "probe"),
      build: false,
      spawnSync: spawn,
      generatedAt: GENERATED_AT,
    });
    assert.equal(result.status, "failed");
    assert.equal(result.report.stage, "execution");
    assert.match(result.report.reason, /exited 1/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a raw failed report becomes a failed runner report, not a SKIP", () => {
  const dir = tempDir();
  try {
    fs.writeFileSync(path.join(dir, "probe"), "");
    const spawn = rawWriteSpawn(makeRawFailed(), 1);
    const result = runMacosExternalImeProbe({
      repoRoot: dir,
      outDir: dir,
      hostPlatform: "darwin",
      binary: path.join(dir, "probe"),
      build: false,
      spawnSync: spawn,
      generatedAt: GENERATED_AT,
    });
    assert.equal(result.status, "failed");
    assert.equal(result.report.stage, "composition");
    assert.equal(result.report.failureEvidence.detail, result.report.reason);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("synthetic failed reports validate and keep claims false", () => {
  const report = makeSyntheticFailedReport({
    runId: "run-1",
    generatedAt: GENERATED_AT,
    stage: "execution",
    detail: "macOS external IME probe exited 2 without writing a report",
  });
  assert.equal(report.status, "failed");
  assert.equal(report.failureEvidence.cleanup, null);
  assert.equal(report.claims.externalInputMethodCompositionObserved, false);
  const checked = validateReportForRunner(report);
  assert.equal(checked.valid, true);
  assert.equal(checked.failed, true);
  const skip = makeSyntheticSkipReport({
    runId: "run-1",
    generatedAt: GENERATED_AT,
    stage: "tooling",
    reasonDetail: "xcrun is unavailable on the macOS CI runner",
    enumerationMethod: "not attempted: xcrun prerequisite unavailable",
  });
  assert.equal(skip.stage, "tooling");
  validateReportObject(skip);
});

test("a passed observation with a forged checksum is rejected by the validator", () => {
  const raw = makeRawPassed();
  raw.observation = makeObservation();
  const normalized = normalizeRawReport(raw, {
    runId: "run-1",
    generatedAt: GENERATED_AT,
  });
  normalized.checksum = "0".repeat(64);
  assert.throws(() => validateReportObject(normalized), /checksum/);
});
