import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  EVIDENCE_BOUNDARY,
  ZERO_FLAGS,
  observationChecksum,
} from "../../scripts/accessibility-desktop/macos-runtime-schema.mjs";
import {
  runMacosRoundtripProbe,
} from "../../scripts/accessibility-desktop/macos-runtime-probe.mjs";
import {
  validateMacosRoundtripReport,
} from "../../scripts/accessibility-desktop/macos-runtime-validate.mjs";
import {
  FAIL_REASON,
  SKIP_REASON,
  makeObservation,
  makeRawFailed,
  makeRawPassed,
  makeRawSkipped,
} from "./macos-roundtrip-fixture.mjs";

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "moui-macos-a11y-probe-test-"));
}

function runOk(stdout, overrides = {}) {
  return {
    stdout,
    stderr: "",
    status: 0,
    signal: null,
    error: null,
    timedOut: false,
    ...overrides,
  };
}

function mockSpawn(handler) {
  const calls = [];
  const spawn = (command, args, options) => {
    calls.push({ command, args, options });
    return handler(command, args, options, calls.length - 1);
  };
  spawn.calls = calls;
  return spawn;
}

function nextTimestamp() {
  let tick = 0;
  return () => `2026-12-30T00:00:${String(tick++).padStart(2, "0")}.000Z`;
}

function prepareBinary(dir) {
  const binary = path.join(dir, "macos-runtime-probe-macos");
  fs.writeFileSync(binary, "#!/bin/sh\n");
  return binary;
}

test("passes stable repeats and writes validated reports, logs, and summary", () => {
  const dir = tempDir();
  try {
    const binary = prepareBinary(dir);
    const outDir = path.join(dir, "macos-runtime");
    const rawReports = [makeRawPassed(), makeRawPassed()];
    let index = 0;
    const spawn = mockSpawn(() => {
      const raw = rawReports[index++];
      return runOk(`${JSON.stringify(raw)}\n`);
    });
    const result = runMacosRoundtripProbe({
      binary,
      outDir,
      repoRoot: dir,
      hostPlatform: "macos",
      now: nextTimestamp(),
      timeoutMs: 5_000,
      spawnSync: spawn,
    });

    assert.equal(result.status, "passed");
    assert.equal(result.exitCode, 0);
    assert.equal(result.summary.status, "passed");
    assert.equal(result.summary.repeatStable, true);
    assert.equal(result.summary.observationsIdentical, true);
    assert.equal(result.summary.checksumsEqual, true);
    assert.equal(result.summary.checksum, result.summary.repeatChecksum);
    assert.equal(
      result.summary.checksum,
      observationChecksum(makeObservation()),
    );
    assert.equal(result.summary.pairValidation.valid, true);
    assert.equal(result.summary.pairValidation.status, "passed");
    assert.equal(result.summary.evidenceBoundary, EVIDENCE_BOUNDARY);
    assert.equal(result.summary.runs, 2);
    assert.equal(result.summary.report, "report.json");
    assert.equal(result.summary.repeatReport, "repeat-report.json");
    assert.deepEqual(result.summary.logs, ["run-1.log", "run-2.log"]);
    assert.deepEqual(result.summary.reasons, [makeRawPassed().reason, makeRawPassed().reason]);

    assert.equal(result.reports.length, 2);
    assert.equal(result.reports[0].status, "passed");
    assert.equal(result.reports[1].status, "passed");
    assert.notEqual(result.reports[0].runId, result.reports[1].runId);
    assert.notEqual(result.reports[0].generatedAt, result.reports[1].generatedAt);
    assert.equal(result.reports[0].evidenceBoundary, EVIDENCE_BOUNDARY);
    assert.deepEqual(
      Object.fromEntries(
        Object.keys(ZERO_FLAGS).map(key => [key, result.reports[0][key]]),
      ),
      ZERO_FLAGS,
    );
    assert.equal(validateMacosRoundtripReport(result.reports[0]).valid, true);
    assert.equal(validateMacosRoundtripReport(result.reports[1]).valid, true);

    for (const reportPath of result.reportPaths) {
      assert.equal(fs.existsSync(reportPath), true);
      const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
      assert.equal(report.status, "passed");
      assert.equal(validateMacosRoundtripReport(report).valid, true);
    }
    const summaryOnDisk = JSON.parse(
      fs.readFileSync(result.summaryPath, "utf8"),
    );
    assert.deepEqual(summaryOnDisk, result.summary);
    const log1 = fs.readFileSync(result.logPaths[0], "utf8");
    assert.match(log1, /runId: run-1/);
    assert.match(log1, /exit: status=0 signal=none timedOut=false error=none/);
    assert.match(log1, /validation: valid/);
    assert.match(log1, /moui-sun-accessibility-macos-nsaccessibility-roundtrip-raw/);
    assert.match(log1, /AXPress queued the press action for save/);

    assert.equal(spawn.calls.length, 2);
    for (const call of spawn.calls) {
      assert.equal(call.command, binary);
      assert.deepEqual(call.args, []);
      assert.equal(call.options.cwd, dir);
      assert.equal(call.options.timeout, 5_000);
      assert.equal(call.options.encoding, "utf8");
      assert.ok(call.options.maxBuffer >= 1024 * 1024);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("single-run mode writes one normalized report for build integration", () => {
  const dir = tempDir();
  try {
    const binary = prepareBinary(dir);
    const outDir = path.join(dir, "single");
    const spawn = mockSpawn(() => runOk(`${JSON.stringify(makeRawPassed())}\n`));
    const result = runMacosRoundtripProbe({
      binary,
      outDir,
      repoRoot: dir,
      hostPlatform: "macos",
      runs: 1,
      now: nextTimestamp(),
      spawnSync: spawn,
    });
    assert.equal(result.status, "passed");
    assert.equal(result.exitCode, 0);
    assert.equal(result.reports.length, 1);
    assert.equal(result.reportPaths.length, 1);
    assert.equal(result.logPaths.length, 1);
    assert.equal(fs.existsSync(path.join(outDir, "repeat-report.json")), false);
    assert.equal(result.summary.runs, 1);
    assert.equal(result.summary.repeatReport, null);
    assert.equal(result.summary.repeatStable, false);
    assert.equal(result.summary.observationsIdentical, false);
    assert.equal(result.summary.checksumsEqual, false);
    assert.equal(result.summary.repeatChecksum, null);
    assert.equal(result.summary.pairValidation, null);
    assert.equal(result.summary.checksum, observationChecksum(makeObservation()));
    assert.equal(validateMacosRoundtripReport(result.reports[0]).valid, true);
    assert.equal(spawn.calls.length, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("platform mismatch emits explicit SKIP pair and single SKIP without launching", () => {
  for (const runs of [2, 1]) {
    const dir = tempDir();
    try {
      const binary = prepareBinary(dir);
      const spawn = mockSpawn(() => {
        throw new Error("probe binary must not run off macOS");
      });
      const result = runMacosRoundtripProbe({
        binary,
        outDir: path.join(dir, "skip"),
        repoRoot: dir,
        hostPlatform: "linux",
        runs,
        now: nextTimestamp(),
        spawnSync: spawn,
      });
      assert.equal(result.status, "skipped");
      assert.equal(result.exitCode, 0);
      assert.equal(spawn.calls.length, 0);
      assert.equal(result.reports.length, runs);
      assert.equal(result.summary.status, "skipped");
      assert.equal(result.summary.checksum, null);
      assert.equal(result.summary.repeatChecksum, null);
      assert.equal(result.summary.stage, "platform");
      assert.equal(result.summary.repeatStable, false);
      if (runs === 2) {
        assert.equal(result.summary.pairValidation.valid, true);
        assert.equal(result.summary.pairValidation.status, "skipped");
      } else {
        assert.equal(result.summary.pairValidation, null);
      }
      for (const report of result.reports) {
        assert.equal(report.status, "skipped");
        assert.equal(report.stage, "platform");
        assert.match(report.reason, /^SKIP:/);
        assert.match(report.reason, /requires macOS/);
        assert.match(report.reason, /current host is linux/);
        assert.equal(report.observation, null);
        assert.equal(report.checksum, null);
        assert.equal(validateMacosRoundtripReport(report).valid, true);
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("missing compiled binary emits explicit tooling SKIP, never a pass", () => {
  const dir = tempDir();
  try {
    const spawn = mockSpawn(() => {
      throw new Error("missing binary must not be spawned");
    });
    const result = runMacosRoundtripProbe({
      binary: path.join(dir, "absent-probe"),
      outDir: path.join(dir, "skip"),
      repoRoot: dir,
      hostPlatform: "macos",
      now: nextTimestamp(),
      spawnSync: spawn,
    });
    assert.equal(result.status, "skipped");
    assert.equal(result.exitCode, 0);
    assert.equal(spawn.calls.length, 0);
    assert.equal(result.summary.status, "skipped");
    assert.equal(result.summary.stage, "tooling");
    for (const report of result.reports) {
      assert.equal(report.status, "skipped");
      assert.equal(report.stage, "tooling");
      assert.match(report.reason, /^SKIP:/);
      assert.match(report.reason, /compiled macOS NSAccessibility runtime probe binary is missing/);
      assert.equal(report.observation, null);
      assert.equal(validateMacosRoundtripReport(report).valid, true);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("raw explicit SKIP repeats must match stage and reason", () => {
  const dir = tempDir();
  try {
    const binary = prepareBinary(dir);

    const stableSpawn = mockSpawn(() =>
      runOk(`${JSON.stringify(makeRawSkipped())}\n`),
    );
    const stable = runMacosRoundtripProbe({
      binary,
      outDir: path.join(dir, "stable-skip"),
      repoRoot: dir,
      hostPlatform: "macos",
      now: nextTimestamp(),
      spawnSync: stableSpawn,
    });
    assert.equal(stable.status, "skipped");
    assert.equal(stable.exitCode, 0);
    assert.equal(stable.summary.status, "skipped");
    assert.equal(stable.summary.repeatStable, false);
    assert.equal(stable.summary.pairValidation.valid, true);
    for (const report of stable.reports) {
      assert.equal(report.status, "skipped");
      assert.equal(report.stage, "appkit-class");
      assert.equal(report.reason, SKIP_REASON);
      assert.equal(report.checksum, null);
      assert.equal(validateMacosRoundtripReport(report).valid, true);
    }

    let index = 0;
    const mismatchSpawn = mockSpawn(() => {
      const raw =
        index++ === 0
          ? makeRawSkipped()
          : makeRawSkipped({
              stage: "tooling",
              reason: "SKIP: compiled harness binary unavailable on second run",
            });
      return runOk(`${JSON.stringify(raw)}\n`);
    });
    const mismatch = runMacosRoundtripProbe({
      binary,
      outDir: path.join(dir, "mismatched-skip"),
      repoRoot: dir,
      hostPlatform: "macos",
      now: nextTimestamp(),
      spawnSync: mismatchSpawn,
    });
    assert.equal(mismatch.status, "failed");
    assert.equal(mismatch.exitCode, 1);
    assert.equal(mismatch.summary.status, "failed");
    assert.equal(mismatch.summary.pairValidation.valid, false);
    assert.ok(
      mismatch.summary.pairValidation.errors.some(error =>
        error.includes("skipped stages differ"),
      ),
    );
    assert.ok(
      mismatch.summary.pairValidation.errors.some(error =>
        error.includes("skipped reasons differ"),
      ),
    );
    assert.equal(validateMacosRoundtripReport(mismatch.reports[0]).valid, true);
    assert.equal(validateMacosRoundtripReport(mismatch.reports[1]).valid, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("raw failures, malformed output, crashes, timeouts, and bad exit codes fail closed", () => {
  const scenarios = [
    {
      name: "raw failed",
      spawnResult: () => runOk(`${JSON.stringify(makeRawFailed())}\n`, { status: 1 }),
      reportReason: FAIL_REASON,
      stage: "attribute-query",
    },
    {
      name: "malformed JSON",
      spawnResult: () => runOk("{not-json\n"),
      reportReason: "output failed parsing",
      stage: "output",
    },
    {
      name: "empty stdout",
      spawnResult: () => runOk("", { status: 134, signal: "SIGABRT" }),
      reportReason: "output failed parsing",
      stage: "output",
    },
    {
      name: "execution error",
      spawnResult: () => runOk("", { error: { code: "ENOEXEC", message: "exec format error" } }),
      reportReason: "exec format error",
      stage: "execution",
    },
    {
      name: "timeout",
      spawnResult: () => runOk("", { status: null, timedOut: true, error: { code: "ETIMEDOUT" } }),
      reportReason: "timed out after 7000ms",
      stage: "execution",
    },
    {
      name: "passed raw report with nonzero exit",
      spawnResult: () => runOk(`${JSON.stringify(makeRawPassed())}\n`, { status: 1 }),
      reportReason: "reported passed but exited with status=1",
      stage: "execution",
    },
    {
      name: "skipped raw report with nonzero exit",
      spawnResult: () => runOk(`${JSON.stringify(makeRawSkipped())}\n`, { status: 2 }),
      reportReason: "reported skipped but exited with status=2",
      stage: "execution",
    },
    {
      name: "invalid raw envelope",
      spawnResult: () =>
        runOk(`${JSON.stringify(makeRawPassed({ probeCode: 2 }))}\n`),
      reportReason: "raw.probeCode must be 1",
      stage: "output",
    },
  ];

  for (const scenario of scenarios) {
    const dir = tempDir();
    try {
      const binary = prepareBinary(dir);
      const spawn = mockSpawn(scenario.spawnResult);
      const result = runMacosRoundtripProbe({
        binary,
        outDir: path.join(dir, "failure"),
        repoRoot: dir,
        hostPlatform: "macos",
        runs: 1,
        timeoutMs: 7_000,
        now: nextTimestamp(),
        spawnSync: spawn,
      });
      assert.equal(result.status, "failed", scenario.name);
      assert.equal(result.exitCode, 1, scenario.name);
      assert.equal(result.summary.status, "failed", scenario.name);
      assert.equal(result.reports.length, 1, scenario.name);
      const report = result.reports[0];
      assert.equal(report.status, "failed", scenario.name);
      assert.equal(report.stage, scenario.stage, scenario.name);
      assert.equal(report.observation, null, scenario.name);
      assert.equal(report.checksum, null, scenario.name);
      assert.ok(
        report.reason.includes(scenario.reportReason),
        `${scenario.name}: expected reason to include ${JSON.stringify(scenario.reportReason)}; got ${JSON.stringify(report.reason)}`,
      );
      assert.deepEqual(
        Object.fromEntries(
          Object.keys(ZERO_FLAGS).map(key => [key, report[key]]),
        ),
        ZERO_FLAGS,
        scenario.name,
      );
      const validation = validateMacosRoundtripReport(report);
      assert.equal(validation.valid, false, scenario.name);
      assert.ok(
        validation.errors.some(error =>
          error.includes("failed macOS NSAccessibility reports are not accepted as evidence"),
        ),
        `${scenario.name}: expected failed-report rejection; got ${JSON.stringify(validation.errors)}`,
      );
      const log = fs.readFileSync(result.logPaths[0], "utf8");
      assert.match(log, /validation: failed-report-rejected/, scenario.name);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("partial observations reported as passed are downgraded and rejected", () => {
  const dir = tempDir();
  try {
    const binary = prepareBinary(dir);
    const observation = makeObservation();
    delete observation.elements.button.label;
    const spawn = mockSpawn(() =>
      runOk(`${JSON.stringify(makeRawPassed({ observation }))}\n`),
    );
    const result = runMacosRoundtripProbe({
      binary,
      outDir: path.join(dir, "downgraded"),
      repoRoot: dir,
      hostPlatform: "macos",
      runs: 1,
      now: nextTimestamp(),
      spawnSync: spawn,
    });
    assert.equal(result.status, "failed");
    assert.equal(result.exitCode, 1);
    assert.equal(result.summary.status, "failed");
    const report = result.reports[0];
    assert.equal(report.status, "failed");
    assert.equal(report.stage, "validation");
    assert.equal(report.observation, null);
    assert.equal(report.checksum, null);
    assert.match(report.reason, /probe observation failed strict normalized validation/);
    assert.match(report.reason, /elements\.button\.label is missing/);
    assert.equal(validateMacosRoundtripReport(report).valid, false);
    const log = fs.readFileSync(result.logPaths[0], "utf8");
    assert.match(log, /validation: downgraded/);
    assert.match(log, /elements\.button\.label is missing/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("repeat observation mismatch fails the pair even when each run is individually valid", () => {
  const dir = tempDir();
  try {
    const binary = prepareBinary(dir);
    let index = 0;
    const spawn = mockSpawn(() => {
      const observation = makeObservation();
      if (index++ === 1) {
        observation.runtime.macosVersion = "15.2.1";
        observation.runtime.macosVersionString = "Version 15.2.1";
      }
      return runOk(`${JSON.stringify(makeRawPassed({ observation }))}\n`);
    });
    const result = runMacosRoundtripProbe({
      binary,
      outDir: path.join(dir, "mismatch"),
      repoRoot: dir,
      hostPlatform: "macos",
      now: nextTimestamp(),
      spawnSync: spawn,
    });
    assert.equal(result.status, "failed");
    assert.equal(result.exitCode, 1);
    assert.equal(result.summary.status, "failed");
    assert.equal(result.summary.repeatStable, false);
    assert.equal(result.summary.observationsIdentical, false);
    assert.equal(result.summary.checksumsEqual, false);
    assert.notEqual(result.summary.checksum, result.summary.repeatChecksum);
    assert.equal(result.summary.pairValidation.valid, false);
    assert.ok(
      result.summary.pairValidation.errors.some(error =>
        error.includes("repeat checksums differ"),
      ),
    );
    assert.ok(
      result.summary.pairValidation.errors.some(error =>
        error.includes("repeat observations differ"),
      ),
    );
    assert.equal(validateMacosRoundtripReport(result.reports[0]).valid, true);
    assert.equal(validateMacosRoundtripReport(result.reports[1]).valid, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
