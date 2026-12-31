import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  ALL_FALSE_CLAIMS,
  BUILD_SKIP_STAGES,
  PROBE_FAILURE_STAGES,
  PROBE_SKIP_STAGES,
  ROUTE,
  observationChecksum,
} from "../../scripts/ime-windows/report-tsf-schema.mjs";
import {
  executeNativeRun,
  parseCliArgs,
  runProbe,
} from "../../scripts/ime-windows/windows-tsf-composition-probe.mjs";
import {
  validateBuildReportObject,
  validateReportObject,
} from "../../scripts/ime-windows/validate-report-tsf.mjs";
import {
  makeBuildReport,
  makeEnvironment,
  makeNativeFailedReport,
  makeNativePassedReport,
  makeNativeSkippedReport,
  makeObservation,
  makePassedRun,
} from "./tsf-fixture.mjs";

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "moui-windows-tsf-run-"));
}

function writeJson(dir, name, value) {
  const file = path.join(dir, name);
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  return file;
}

function makeContext(options = {}) {
  const dir = makeTempDir();
  const buildReport =
    options.buildReport ?? makeBuildReport({
      environment: options.environment ?? makeEnvironment(),
    });
  return {
    dir,
    artifactDir: path.join(dir, "artifacts"),
    outPath: path.join(dir, "report.json"),
    exePath: path.join(dir, "tsf-probe.exe"),
    buildReportPath: writeJson(dir, "build-report.json", buildReport),
    environmentPath: path.join(dir, "environment.json"),
    timeoutMs: 5000,
    repeat: 2,
    generatedAt: "2026-12-31T00:00:00.000Z",
  };
}

function skippedRun(runIndex, stage) {
  return {
    ...makePassedRun(runIndex),
    status: "skipped",
    reason: PROBE_SKIP_STAGES[stage],
    skippedStage: stage,
    failureStage: null,
    exitCode: 0,
    observation: null,
    observationChecksum: null,
  };
}

function failedRun(runIndex, stage) {
  return {
    ...makePassedRun(runIndex),
    status: "failed",
    reason: PROBE_FAILURE_STAGES[stage],
    skippedStage: null,
    failureStage: stage,
    exitCode: 1,
    observation: null,
    observationChecksum: null,
  };
}

function invokeRunProbe(context, executeRun, now = () => context.generatedAt) {
  return runProbe(
    {
      repeat: context.repeat,
      artifactDir: context.artifactDir,
      exePath: context.exePath,
      buildReportPath: context.buildReportPath,
      environmentPath: context.environmentPath,
      timeoutMs: context.timeoutMs,
    },
    { executeRun, now },
  );
}

test("two repeat-identical passed runs produce a valid passed wrapper", () => {
  const context = makeContext();
  const observation = makeObservation();
  const calls = [];
  const report = invokeRunProbe(context, runOptions => {
    calls.push(runOptions.runIndex);
    return {
      run: makePassedRun(runOptions.runIndex, observation),
      failureStage: null,
    };
  });
  assert.deepEqual(calls, [1, 2]);
  assert.equal(report.status, "passed");
  assert.equal(report.repeat.identical, true);
  assert.equal(report.repeat.attemptedRuns, 2);
  assert.equal(report.repeat.passedRuns, 2);
  assert.equal(report.observationChecksum, observationChecksum(observation));
  assert.deepEqual(report.claims, { ...report.claims });
  const validated = validateReportObject(report);
  assert.equal(validated.status, "passed");
});

test("repeat runs with different valid observations fail at repeat", () => {
  const context = makeContext();
  const first = makeObservation();
  const second = makeObservation({
    apply: observed => {
      observed.tsf.profileCount = 3;
    },
  });
  const report = invokeRunProbe(context, runOptions => ({
    run: makePassedRun(
      runOptions.runIndex,
      runOptions.runIndex === 1 ? first : second,
    ),
    failureStage: null,
  }));
  assert.equal(report.status, "failed");
  assert.equal(report.failureStage, "repeat");
  assert.equal(report.repeat.identical, false);
  assert.equal(report.observation, null);
  assert.equal(report.observationChecksum, null);
  assert.deepEqual(report.claims, { ...report.claims });
  assert.throws(
    () => validateReportObject(report),
    /failed at repeat/,
  );
});

test("identical fail-closed skips produce a bounded skip with zero runs", () => {
  const context = makeContext();
  const stage = "profile-unavailable";
  const report = invokeRunProbe(context, runOptions => ({
    run: skippedRun(runOptions.runIndex, stage),
    failureStage: null,
  }));
  assert.equal(report.status, "skipped");
  assert.equal(report.skippedStage, stage);
  assert.equal(report.reason, PROBE_SKIP_STAGES[stage]);
  assert.equal(report.runs.length, 0);
  assert.equal(report.repeat.attemptedRuns, 0);
  assert.equal(report.repeat.passedRuns, 0);
  assert.equal(report.repeat.identical, false);
  assert.deepEqual(report.claims, { ...ALL_FALSE_CLAIMS });
  assert.equal(validateReportObject(report).status, "skipped");
});

test("skips disagreeing across repeats fail closed as a repeat failure", () => {
  const context = makeContext();
  const report = invokeRunProbe(context, runOptions => ({
    run: skippedRun(
      runOptions.runIndex,
      runOptions.runIndex === 1 ? "profile-unavailable" : "activation-focus-unavailable",
    ),
    failureStage: null,
  }));
  assert.equal(report.status, "failed");
  assert.equal(report.failureStage, "repeat");
});

test("a failed native stage preserves the exact failure stage and reason", () => {
  const context = makeContext();
  const stage = "composition-empty";
  const report = invokeRunProbe(context, runOptions => ({
    run: failedRun(runOptions.runIndex, stage),
    failureStage: stage,
  }));
  assert.equal(report.status, "failed");
  assert.equal(report.failureStage, stage);
  assert.equal(report.reason, PROBE_FAILURE_STAGES[stage]);
  assert.equal(report.runs.length, 2);
  assert.equal(report.runs[0].observation, null);
  assert.deepEqual(report.claims, { ...report.claims });
  assert.equal(report.claims.visibleWindowTsfImeCompositionObserved, false);
});

test("build skip returns its exact stage before attempting native runs", () => {
  const context = makeContext({
    buildReport: makeBuildReport({
      status: "skipped",
      skippedStage: "msvc-build-tools",
      environment: makeEnvironment(),
    }),
  });
  let invoked = false;
  const report = invokeRunProbe(context, () => {
    invoked = true;
    throw new Error("executeRun must not be called for a skipped build");
  });
  assert.equal(invoked, false);
  assert.equal(report.status, "skipped");
  assert.equal(report.skippedStage, "msvc-build-tools");
  assert.equal(report.reason, BUILD_SKIP_STAGES["msvc-build-tools"]);
  assert.equal(report.runs.length, 0);
  assert.equal(validateReportObject(report).status, "skipped");
});

test("build failure preserves build failure stage and reason", () => {
  const context = makeContext({
    buildReport: makeBuildReport({
      status: "failed",
      failureStage: "compile",
      reason: "Windows TSF composition probe compile failed",
      environment: makeEnvironment(),
    }),
  });
  const report = invokeRunProbe(context, () => {
    throw new Error("executeRun must not be called for a failed build");
  });
  assert.equal(report.status, "failed");
  assert.equal(report.failureStage, "compile");
  assert.equal(report.reason, "Windows TSF composition probe compile failed");
});

test("missing or invalid build report fails closed with build stage", () => {
  const context = makeContext();
  const missing = runProbe(
    {
      repeat: context.repeat,
      artifactDir: context.artifactDir,
      exePath: context.exePath,
      buildReportPath: path.join(context.dir, "missing.json"),
      environmentPath: context.environmentPath,
      timeoutMs: context.timeoutMs,
    },
    { executeRun: () => { throw new Error("must not execute"); } },
  );
  assert.equal(missing.status, "failed");
  assert.equal(missing.failureStage, "build");
  assert.match(missing.reason, /build report file is missing/);

  const invalidReport = makeBuildReport({ environment: makeEnvironment() });
  invalidReport.compile.linked = false;
  const invalid = invokeRunProbe(
    makeContext({ buildReport: invalidReport }),
    () => { throw new Error("must not execute"); },
  );
  assert.equal(invalid.status, "failed");
  assert.equal(invalid.failureStage, "build");
  assert.match(invalid.reason, /build report validation failed/);
});

test("executeNativeRun emits skipped, passed, malformed, and timeout failure records", () => {
  const dir = makeTempDir();
  const observation = makeObservation();

  const skipped = executeNativeRun(
    { runIndex: 1, artifactDir: path.join(dir, "skip"), exePath: "/tmp/fake.exe", timeoutMs: 5000 },
    {
      spawnSync: () => ({
        status: 0,
        stdout: JSON.stringify(makeNativeSkippedReport("profile-unavailable")),
        stderr: "",
        signal: null,
      }),
    },
  );
  assert.equal(skipped.run.status, "skipped");
  assert.equal(skipped.run.skippedStage, "profile-unavailable");
  assert.equal(skipped.run.observation, null);
  assert.equal(skipped.run.observationChecksum, null);

  const passed = executeNativeRun(
    { runIndex: 2, artifactDir: path.join(dir, "pass"), exePath: "/tmp/fake.exe", timeoutMs: 5000 },
    {
      spawnSync: () => ({
        status: 0,
        stdout: JSON.stringify(makeNativePassedReport(observation)),
        stderr: "",
        signal: null,
      }),
    },
  );
  assert.equal(passed.run.status, "passed");
  assert.equal(passed.run.observationChecksum, observationChecksum(observation));
  assert.equal(passed.run.timedOut, false);
  assert.equal(passed.run.exitCode, 0);

  const malformed = executeNativeRun(
    { runIndex: 3, artifactDir: path.join(dir, "malformed"), exePath: "/tmp/fake.exe", timeoutMs: 5000 },
    {
      spawnSync: () => ({
        status: 0,
        stdout: "{not json",
        stderr: "probe diagnostic",
        signal: null,
      }),
    },
  );
  assert.equal(malformed.run.status, "failed");
  assert.equal(malformed.failureStage, "native-probe");
  assert.match(malformed.run.reason, /malformed JSON/);
  assert.equal(malformed.run.observation, null);
  assert.equal(
    fs.readFileSync(path.join(dir, "malformed", "run-3", "native-report.json"), "utf8"),
    "{not json",
  );

  const timedOut = executeNativeRun(
    { runIndex: 4, artifactDir: path.join(dir, "timeout"), exePath: "/tmp/fake.exe", timeoutMs: 5000 },
    {
      spawnSync: () => ({
        status: null,
        stdout: "",
        stderr: "",
        signal: null,
        error: { code: "ETIMEDOUT", message: "ETIMEDOUT" },
      }),
    },
  );
  assert.equal(timedOut.run.status, "failed");
  assert.equal(timedOut.run.timedOut, true);
  assert.equal(timedOut.failureStage, "native-probe");

  const nativeFailed = executeNativeRun(
    { runIndex: 5, artifactDir: path.join(dir, "failed"), exePath: "/tmp/fake.exe", timeoutMs: 5000 },
    {
      spawnSync: () => ({
        status: 1,
        stdout: JSON.stringify(makeNativeFailedReport("commit-empty")),
        stderr: "",
        signal: null,
      }),
    },
  );
  assert.equal(nativeFailed.run.status, "failed");
  assert.equal(nativeFailed.run.failureStage, "commit-empty");
  assert.equal(nativeFailed.run.reason, PROBE_FAILURE_STAGES["commit-empty"]);
});

test("executeNativeRun rejects a passed report that did not exit cleanly", () => {
  const dir = makeTempDir();
  const result = executeNativeRun(
    { runIndex: 1, artifactDir: dir, exePath: "/tmp/fake.exe", timeoutMs: 5000 },
    {
      spawnSync: () => ({
        status: 7,
        stdout: JSON.stringify(makeNativePassedReport()),
        stderr: "",
        signal: null,
      }),
    },
  );
  assert.equal(result.run.status, "failed");
  assert.equal(result.failureStage, "native-probe");
  assert.match(result.run.reason, /did not exit cleanly/);
});

test("CLI parser bounds repeat and timeout options", () => {
  const parsed = parseCliArgs(["--repeat", "4", "--timeout-ms", "5000"]);
  assert.equal(parsed.repeat, 4);
  assert.equal(parsed.timeoutMs, 5000);
  assert.equal(parsed.command, undefined);
  assert.throws(() => parseCliArgs(["--repeat", "0"]), /between 1 and 8/);
  assert.throws(() => parseCliArgs(["--timeout-ms", "10"]), /between 1000 and 120000/);
  assert.throws(() => parseCliArgs(["--unknown"]), /unknown option/);
});
