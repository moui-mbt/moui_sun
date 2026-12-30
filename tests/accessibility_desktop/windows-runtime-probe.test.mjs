import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  CLEAR_BOUNDARY_FLAGS,
  EVIDENCE_BOUNDARY,
  REQUIRED_BOUNDARY_FLAGS,
  observationChecksum,
} from "../../scripts/accessibility-desktop/windows-uia-report-schema.mjs";
import {
  runWindowsRoundtripProbe,
} from "../../scripts/accessibility-desktop/windows-uia-runtime-probe.mjs";
import {
  validateWindowsUiaReport,
} from "../../scripts/accessibility-desktop/validate-windows-uia-report.mjs";
import {
  FAIL_REASON,
  PASS_REASON,
  SKIP_REASON,
  makeEnvironment,
  makeObservation,
  makeRawFailed,
  makeRawPassed,
  makeRawSkipped,
} from "./windows-roundtrip-fixture.mjs";

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "moui-windows-uia-probe-test-"));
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
  const binary = path.join(dir, "windows-uia-roundtrip-probe.exe");
  fs.writeFileSync(binary, "");
  return binary;
}

test("passes stable repeats and writes validated reports, logs, and summary", () => {
  const dir = tempDir();
  try {
    const binary = prepareBinary(dir);
    const outDir = path.join(dir, "windows-uia-runtime");
    const rawReports = [
      makeRawPassed({ environment: makeEnvironment(4242) }),
      makeRawPassed({ environment: makeEnvironment(4243) }),
    ];
    let index = 0;
    const spawn = mockSpawn(() =>
      runOk(`${JSON.stringify(rawReports[index++])}\n`),
    );
    const result = runWindowsRoundtripProbe({
      binary,
      outDir,
      repoRoot: dir,
      hostPlatform: "windows",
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
    assert.deepEqual(result.summary.reasons, [PASS_REASON, PASS_REASON]);

    assert.equal(result.reports.length, 2);
    for (const report of result.reports) {
      assert.equal(report.status, "passed");
      assert.equal(report.evidenceBoundary, EVIDENCE_BOUNDARY);
      assert.deepEqual(report.claims, REQUIRED_BOUNDARY_FLAGS);
      assert.equal(report.screenReaderObserved, false);
      assert.equal(report.inspectorObserved, false);
      assert.equal(validateWindowsUiaReport(report).valid, true);
    }
    assert.notEqual(result.reports[0].runId, result.reports[1].runId);
    assert.notEqual(result.reports[0].generatedAt, result.reports[1].generatedAt);
    assert.notEqual(
      result.reports[0].environment.processId,
      result.reports[1].environment.processId,
    );

    for (const reportPath of result.reportPaths) {
      assert.equal(fs.existsSync(reportPath), true);
      const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
      assert.equal(report.status, "passed");
      assert.equal(validateWindowsUiaReport(report).valid, true);
    }
    const summaryOnDisk = JSON.parse(
      fs.readFileSync(result.summaryPath, "utf8"),
    );
    assert.deepEqual(summaryOnDisk, result.summary);
    const log1 = fs.readFileSync(result.logPaths[0], "utf8");
    assert.match(log1, /runId: run-1/);
    assert.match(log1, /exit: status=0 signal=none timedOut=false error=none/);
    assert.match(log1, /validation: valid/);
    assert.match(log1, /moui-sun-accessibility-windows-uia-roundtrip-raw/);
    assert.match(log1, /"patterns":\{/);
    assert.match(log1, /"actionQueue":\{/);

    assert.equal(spawn.calls.length, 2);
    assert.equal(spawn.calls[0].command, binary);
    assert.deepEqual(spawn.calls[0].args, ["--run-id", "run-1"]);
    assert.deepEqual(spawn.calls[1].args, ["--run-id", "run-2"]);
    for (const call of spawn.calls) {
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
    const spawn = mockSpawn(() =>
      runOk(`${JSON.stringify(makeRawPassed())}\n`),
    );
    const result = runWindowsRoundtripProbe({
      binary,
      outDir,
      repoRoot: dir,
      hostPlatform: "windows",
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
    assert.equal(validateWindowsUiaReport(result.reports[0]).valid, true);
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
        throw new Error("probe binary must not run off Windows");
      });
      const result = runWindowsRoundtripProbe({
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
        assert.match(report.reason, /requires Windows/);
        assert.match(report.reason, /current host is linux/);
        assert.equal(report.observation, null);
        assert.equal(report.checksum, null);
        assert.deepEqual(report.claims, CLEAR_BOUNDARY_FLAGS);
        assert.equal(validateWindowsUiaReport(report).valid, true);
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("win32 host platform normalizes to Windows and runs instead of skipping", () => {
  const dir = tempDir();
  try {
    const binary = prepareBinary(dir);
    const spawn = mockSpawn(() =>
      runOk(`${JSON.stringify(makeRawPassed())}\n`),
    );
    const result = runWindowsRoundtripProbe({
      binary,
      outDir: path.join(dir, "win32"),
      repoRoot: dir,
      hostPlatform: "win32",
      runs: 1,
      now: nextTimestamp(),
      spawnSync: spawn,
    });
    assert.equal(result.status, "passed");
    assert.equal(spawn.calls.length, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("missing compiled binary emits explicit tooling SKIP, never a pass", () => {
  const dir = tempDir();
  try {
    const spawn = mockSpawn(() => {
      throw new Error("missing binary must not be spawned");
    });
    const result = runWindowsRoundtripProbe({
      binary: path.join(dir, "absent-probe.exe"),
      outDir: path.join(dir, "skip"),
      repoRoot: dir,
      hostPlatform: "windows",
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
      assert.match(report.reason, /compiled Windows UIA provider round-trip probe binary is missing/);
      assert.equal(report.observation, null);
      assert.equal(validateWindowsUiaReport(report).valid, true);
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
    const stable = runWindowsRoundtripProbe({
      binary,
      outDir: path.join(dir, "stable-skip"),
      repoRoot: dir,
      hostPlatform: "windows",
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
      assert.equal(report.stage, "uia-runtime");
      assert.equal(report.reason, SKIP_REASON);
      assert.equal(report.checksum, null);
      assert.equal(validateWindowsUiaReport(report).valid, true);
    }

    let index = 0;
    const mismatchSpawn = mockSpawn(() => {
      const raw =
        index++ === 0
          ? makeRawSkipped()
          : makeRawSkipped({
              stage: "tooling",
              reason: "SKIP: compiled probe binary unavailable on second run",
            });
      return runOk(`${JSON.stringify(raw)}\n`);
    });
    const mismatch = runWindowsRoundtripProbe({
      binary,
      outDir: path.join(dir, "mismatched-skip"),
      repoRoot: dir,
      hostPlatform: "windows",
      now: nextTimestamp(),
      spawnSync: mismatchSpawn,
    });
    assert.equal(mismatch.status, "failed");
    assert.equal(mismatch.exitCode, 1);
    assert.equal(mismatch.summary.status, "failed");
    assert.equal(mismatch.summary.pairValidation.valid, false);
    assert.ok(
      mismatch.summary.pairValidation.errors.some(error =>
        error.includes("skipped observations differ"),
      ),
    );
    assert.equal(
      validateWindowsUiaReport(mismatch.reports[0]).valid,
      true,
    );
    assert.equal(
      validateWindowsUiaReport(mismatch.reports[1]).valid,
      true,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("raw failures, malformed output, crashes, timeouts, and bad exit codes fail closed", () => {
  const scenarios = [
    {
      name: "raw failed",
      spawnResult: () =>
        runOk(`${JSON.stringify(makeRawFailed())}\n`, { status: 1 }),
      reportReason: FAIL_REASON,
      stage: "invoke",
      downgraded: false,
    },
    {
      name: "malformed JSON",
      spawnResult: () => runOk("{not-json\n"),
      reportReason: "output failed parsing",
      stage: "output",
      downgraded: false,
    },
    {
      name: "empty stdout",
      spawnResult: () => runOk("", { status: 134, signal: "SIGABRT" }),
      reportReason: "output failed parsing",
      stage: "output",
      downgraded: false,
    },
    {
      name: "execution error",
      spawnResult: () =>
        runOk("", {
          error: { code: "ENOEXEC", message: "exec format error" },
        }),
      reportReason: "exec format error",
      stage: "execution",
      downgraded: false,
    },
    {
      name: "timeout",
      spawnResult: () =>
        runOk("", {
          status: null,
          timedOut: true,
          error: { code: "ETIMEDOUT" },
        }),
      reportReason: "timed out after 7000ms",
      stage: "execution",
      downgraded: false,
    },
    {
      name: "passed raw report with nonzero exit",
      spawnResult: () =>
        runOk(`${JSON.stringify(makeRawPassed())}\n`, { status: 1 }),
      reportReason: "reported passed but exited with status=1",
      stage: "execution",
      downgraded: false,
    },
    {
      name: "skipped raw report with nonzero exit",
      spawnResult: () =>
        runOk(`${JSON.stringify(makeRawSkipped())}\n`, { status: 2 }),
      reportReason: "reported skipped but exited with status=2",
      stage: "execution",
      downgraded: false,
    },
    {
      name: "invalid raw envelope",
      spawnResult: () =>
        runOk(`${JSON.stringify(makeRawPassed({ probeCode: 2 }))}\n`),
      reportReason: "raw.probeCode must be 1",
      stage: "output",
      downgraded: false,
    },
  ];

  for (const scenario of scenarios) {
    const dir = tempDir();
    try {
      const binary = prepareBinary(dir);
      const spawn = mockSpawn(scenario.spawnResult);
      const result = runWindowsRoundtripProbe({
        binary,
        outDir: path.join(dir, "failure"),
        repoRoot: dir,
        hostPlatform: "windows",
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
      assert.deepEqual(report.claims, CLEAR_BOUNDARY_FLAGS, scenario.name);
      assert.ok(
        report.reason.startsWith("FAIL:"),
        `${scenario.name}: reason must start with FAIL:`,
      );
      assert.ok(
        report.reason.includes(scenario.reportReason),
        `${scenario.name}: expected reason to include ${JSON.stringify(scenario.reportReason)}; got ${JSON.stringify(report.reason)}`,
      );
      assert.equal(validateWindowsUiaReport(report).valid, false, scenario.name);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("passed raw observations with promoted or mismatched fields downgrade to explicit FAILURE", () => {
  const promotedObservation = makeObservation();
  promotedObservation.flags.uiaClientObserved = true;
  promotedObservation.hostBoundary.osFocusDelivered = true;

  const mismatchedObservation = makeObservation();
  mismatchedObservation.providerProperties.root.name = "Fabricated root";
  mismatchedObservation.patterns.invoke.invoked = false;

  for (const [name, raw] of [
    [
      "promoted flags",
      makeRawPassed({ observation: promotedObservation }),
    ],
    [
      "mismatched provider property",
      makeRawPassed({ observation: mismatchedObservation }),
    ],
  ]) {
    const dir = tempDir();
    try {
      const binary = prepareBinary(dir);
      const spawn = mockSpawn(() =>
        runOk(`${JSON.stringify(raw)}\n`),
      );
      const result = runWindowsRoundtripProbe({
        binary,
        outDir: path.join(dir, "downgrade"),
        repoRoot: dir,
        hostPlatform: "windows",
        runs: 1,
        now: nextTimestamp(),
        spawnSync: spawn,
      });
      assert.equal(result.status, "failed", name);
      assert.equal(result.exitCode, 1, name);
      const report = result.reports[0];
      assert.equal(report.status, "failed", name);
      assert.equal(report.stage, "validation", name);
      assert.equal(report.observation, null, name);
      assert.equal(report.checksum, null, name);
      assert.equal(report.screenReaderObserved, false, name);
      assert.equal(report.inspectorObserved, false, name);
      assert.deepEqual(report.claims, CLEAR_BOUNDARY_FLAGS, name);
      assert.match(report.reason, /^FAIL: /, name);
      assert.match(report.reason, /probe observation failed strict normalized validation/, name);
      assert.equal(validateWindowsUiaReport(report).valid, false, name);
      const logText = fs.readFileSync(result.logPaths[0], "utf8");
      assert.match(logText, /validation: downgraded:/, name);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("repeated passed raw observations with mutated fields fail pair validation", () => {
  const dir = tempDir();
  try {
    const binary = prepareBinary(dir);
    const rawReports = [
      makeRawPassed({ environment: makeEnvironment(4242) }),
      makeRawPassed({ environment: makeEnvironment(4243) }),
    ];
    rawReports[1].observation.actionQueue.records[0].action = 2;
    let index = 0;
    const spawn = mockSpawn(() =>
      runOk(`${JSON.stringify(rawReports[index++])}\n`),
    );
    const result = runWindowsRoundtripProbe({
      binary,
      outDir: path.join(dir, "drift"),
      repoRoot: dir,
      hostPlatform: "windows",
      now: nextTimestamp(),
      spawnSync: spawn,
    });
    assert.equal(result.status, "failed");
    assert.equal(result.exitCode, 1);
    assert.equal(result.summary.pairValidation.valid, false);
    assert.ok(
      result.summary.pairValidation.errors.some(error =>
        error.includes("repeat statuses differ"),
      ),
    );
    assert.equal(result.reports[1].status, "failed");
    assert.equal(result.reports[1].stage, "validation");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
