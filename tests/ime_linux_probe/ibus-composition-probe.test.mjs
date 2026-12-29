import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  ALL_FALSE_CLAIMS,
  ENGINE_BINARY,
  EVIDENCE_BOUNDARY,
  PREFLIGHT_STAGE_IDS,
  ROUTE,
  RUNTIME_STAGE_IDS,
  observationChecksum,
} from "../../scripts/ime-linux/report-schema.mjs";
import {
  buildReportFromRuns,
  buildSessionEnvironment,
  cleanupStagesForRun,
  delay,
  isProcessAlive,
  normalizeInputCommands,
  normalizeObservation,
  parseDiagnostics,
  runCleanupOk,
  runPreflight,
  runProbe,
  scanPrivateProcesses,
  toDisplayPath,
  waitForExitWithTimeout,
} from "../../scripts/ime-linux/ibus-composition-probe.mjs";
import {
  exitCodeForReport,
  validateIbusCompositionReport,
  validateReportObject,
} from "../../scripts/ime-linux/validate-report.mjs";
import {
  makeFailedRun,
  makeObservation,
  makePassedReport,
  makePassedRun,
  makePreflight,
  makeSkippedRun,
} from "./composition-fixture.mjs";

const FIXED_TIME = "2026-12-30T00:00:00.000Z";
const SYNTHETIC_COMMAND = `node ${ROUTE} --repeat 2`;
const PINNED_CHECKSUM =
  "8d53c3246b76d6159c10d890b76b54c9c28cab923c41f6979949376ff9746ee7";
const CLEANUP_FLAGS = [
  "xvfbStopped",
  "displaySocketRemoved",
  "dbusSessionExited",
  "privateBusSocketRemoved",
  "daemonStopped",
  "engineStopped",
  "windowDestroyed",
  "gtkConnectionClosed",
  "ibusObserverUnsubscribed",
  "tempRootRemoved",
];
const PREFLIGHT_TRIGGER_MODES = {
  python3: "missing",
  "python-gi": "check-failed",
  "gi-gtk-3.0": "check-failed",
  "gi-ibus-1.0": "check-failed",
  "ibus-daemon": "missing",
  "ibus-cli": "missing",
  xvfb: "missing",
  "dbus-run-session": "missing",
  xdotool: "missing",
  "ibus-engine-simple": "not-executable",
  "ibus-simple-component": "failed",
  "gtk-im-module": "missing",
};

function syntheticOptions() {
  return {
    repeatCount: 2,
    outPath: "/tmp/moui-ime-linux-synthetic-report.json",
    command: SYNTHETIC_COMMAND,
    generatedAt: FIXED_TIME,
  };
}

function makePreflightDependencies({
  unavailableStage = null,
  mode = null,
} = {}) {
  const activeMode =
    mode ??
    (unavailableStage === null
      ? "baseline"
      : PREFLIGHT_TRIGGER_MODES[unavailableStage]);

  const findExecutable = name => {
    const missing = [
      ["python3", "python3"],
      ["ibus-daemon", "ibus-daemon"],
      ["ibus-cli", "ibus"],
      ["xvfb", "Xvfb"],
      ["dbus-run-session", "dbus-run-session"],
      ["xdotool", "xdotool"],
    ].some(
      ([stage, executable]) =>
        unavailableStage === stage &&
        name === executable &&
        activeMode === "missing",
    );
    return missing ? null : `/usr/bin/${name}`;
  };

  const isExecutableFile = filePath => {
    if (
      unavailableStage === "xvfb" &&
      activeMode === "not-executable" &&
      filePath === "/usr/bin/Xvfb"
    ) {
      return false;
    }
    if (
      unavailableStage === "ibus-engine-simple" &&
      activeMode === "not-executable" &&
      filePath === ENGINE_BINARY
    ) {
      return false;
    }
    return true;
  };

  const isRegularFile = filePath =>
    unavailableStage !== "gtk-im-module" && filePath.endsWith("im-ibus.so");

  const inspectComponent = () => {
    if (unavailableStage !== "ibus-simple-component") {
      return {
        ok: true,
        detail: "org.freedesktop.IBus.Simple declares xkb:us::eng",
      };
    }
    if (activeMode === "throw") {
      throw new Error("synthetic simple component parse failure");
    }
    return {
      ok: false,
      detail: "synthetic simple component unavailable",
    };
  };

  const runCommand = (command, args) => {
    const executable = path.basename(command);
    let stdout = "";
    if (args[0] === "--version") {
      if (executable === "python3") {
        stdout = "Python 3.12.3";
      } else if (executable === "ibus-daemon") {
        stdout = "ibus-daemon - Version 1.5.29-rc2";
      } else if (executable === "dbus-run-session") {
        stdout = "dbus-run-session 1.14.10";
      } else if (executable === "xdotool") {
        stdout = "xdotool version 3.20160805.1";
      }
    } else if (args[0] === "version") {
      stdout = "IBus 1.5.29-rc2";
    } else if (args[0] === "-c") {
      const script = args[1] ?? "";
      if (script.includes('require_version("Gtk"')) {
        stdout = "3.24.41";
      } else if (script.includes('require_version("IBus"')) {
        stdout = "IBus GI available";
      } else {
        stdout = "3.48.2";
      }
    }

    let checkFailed = false;
    if (activeMode === "check-failed") {
      if (
        unavailableStage === "python3" &&
        args[0] === "--version" &&
        executable === "python3"
      ) {
        checkFailed = true;
      } else if (
        unavailableStage === "python-gi" &&
        args[0] === "-c" &&
        !args[1]?.includes("require_version")
      ) {
        checkFailed = true;
      } else if (
        unavailableStage === "gi-gtk-3.0" &&
        args[0] === "-c" &&
        args[1]?.includes('require_version("Gtk"')
      ) {
        checkFailed = true;
      } else if (
        unavailableStage === "gi-ibus-1.0" &&
        args[0] === "-c" &&
        args[1]?.includes('require_version("IBus"')
      ) {
        checkFailed = true;
      } else if (
        unavailableStage === "ibus-daemon" &&
        args[0] === "--version" &&
        executable === "ibus-daemon"
      ) {
        checkFailed = true;
      } else if (
        unavailableStage === "dbus-run-session" &&
        args[0] === "--version" &&
        executable === "dbus-run-session"
      ) {
        checkFailed = true;
      } else if (
        unavailableStage === "xdotool" &&
        args[0] === "--version" &&
        executable === "xdotool"
      ) {
        checkFailed = true;
      } else if (
        unavailableStage === "ibus-cli" &&
        args[0] === "version"
      ) {
        checkFailed = true;
      }
    }

    return {
      exitCode: checkFailed ? 1 : 0,
      signal: null,
      stdout: checkFailed ? "" : stdout,
      stderr: checkFailed ? "synthetic preflight check failure" : "",
      error: null,
    };
  };

  return {
    findExecutable,
    isExecutableFile,
    isRegularFile,
    inspectComponent,
    runCommand,
  };
}

test("preflight baseline requires every prerequisite stage", () => {
  const preflight = runPreflight(makePreflightDependencies());
  assert.equal(preflight.status, "passed");
  assert.equal(preflight.skippedStage, null);
  assert.equal(preflight.reason, null);
  assert.equal(preflight.stages.length, PREFLIGHT_STAGE_IDS.length);
  assert.deepEqual(
    preflight.stages.map(check => check.stage),
    PREFLIGHT_STAGE_IDS,
  );
  for (const check of preflight.stages) {
    assert.equal(check.status, "available");
    assert.ok(check.detail.length > 0);
  }
});

test("fail-closed preflight triggers every prerequisite and pins SKIP reports", () => {
  for (const stage of PREFLIGHT_STAGE_IDS) {
    const preflight = runPreflight(
      makePreflightDependencies({ unavailableStage: stage }),
    );
    assert.equal(preflight.status, "skipped", stage);
    assert.equal(preflight.skippedStage, stage);
    assert.ok(preflight.reason.startsWith(`SKIP: ${stage} unavailable: `));
    const cascaded = new Set(
      stage === "python3"
        ? ["python-gi", "gi-gtk-3.0", "gi-ibus-1.0"]
        : [],
    );
    for (const check of preflight.stages) {
      const expectedUnavailable = check.stage === stage || cascaded.has(check.stage);
      assert.equal(
        check.status === "unavailable",
        expectedUnavailable,
        `${stage} trigger status for ${check.stage}`,
      );
    }

    const report = buildReportFromRuns({
      preflight,
      outcomes: [],
      requestedCount: 2,
      command: SYNTHETIC_COMMAND,
      generatedAt: FIXED_TIME,
    });
    assert.equal(report.status, "skipped");
    assert.equal(report.skippedStage, stage);
    assert.equal(report.evidenceBoundary, EVIDENCE_BOUNDARY);
    assert.deepEqual(report.claims, ALL_FALSE_CLAIMS);
    assert.equal(report.observation, null);
    assert.equal(report.observationChecksum, null);
    assert.equal(report.runs.length, 0);
    assert.equal(report.cleanup.sessionsAttempted, 0);
    assert.deepEqual(validateReportObject(report), report);
  }
});

test("preflight command failures and component parse errors fail closed", () => {
  const extraTriggers = [
    ["python3", "check-failed"],
    ["ibus-daemon", "check-failed"],
    ["ibus-cli", "check-failed"],
    ["dbus-run-session", "check-failed"],
    ["xdotool", "check-failed"],
    ["xvfb", "not-executable"],
    ["ibus-simple-component", "throw"],
  ];
  for (const [stage, mode] of extraTriggers) {
    const preflight = runPreflight(
      makePreflightDependencies({ unavailableStage: stage, mode }),
    );
    assert.equal(preflight.status, "skipped", `${stage}/${mode}`);
    assert.equal(preflight.skippedStage, stage);
    assert.ok(preflight.reason.startsWith(`SKIP: ${stage} unavailable: `));
  }
});

test("runtime SKIP closes every stage with cleanup evidence and exit 0", async () => {
  for (const stage of RUNTIME_STAGE_IDS) {
    const reason = `SKIP: synthetic ${stage} unavailable`;
    const run = makeSkippedRun({ runIndex: 1, stage, reason });
    const report = buildReportFromRuns({
      preflight: makePreflight(),
      outcomes: [{ run, cleanupOk: true }],
      requestedCount: 2,
      command: SYNTHETIC_COMMAND,
      generatedAt: FIXED_TIME,
    });
    assert.equal(report.status, "skipped", stage);
    assert.equal(report.skippedStage, stage);
    assert.equal(report.reason, reason);
    assert.equal(report.evidenceBoundary, EVIDENCE_BOUNDARY);
    assert.deepEqual(report.claims, ALL_FALSE_CLAIMS);
    assert.equal(report.runs.length, 1);
    assert.equal(report.repeat.attemptedRuns, 1);
    assert.equal(report.repeat.passedRuns, 0);
    assert.equal(report.repeat.identical, false);
    assert.equal(report.cleanup.sessionsAttempted, 1);
    assert.deepEqual(validateReportObject(report), report);

    let executeCalls = 0;
    let captured = null;
    const result = await runProbe(syntheticOptions(), {
      preflight: () => makePreflight(),
      executeSession: async ({ runIndex }) => {
        executeCalls += 1;
        return {
          run: makeSkippedRun({ runIndex, stage, reason }),
          cleanupOk: true,
        };
      },
      writeReport: (outPath, written) => {
        captured = { outPath, written };
      },
    });
    assert.equal(executeCalls, 1);
    assert.equal(result.exitCode, 0);
    assert.equal(captured.outPath, syntheticOptions().outPath);
    assert.equal(captured.written.status, "skipped");
    assert.equal(captured.written.skippedStage, stage);
    assert.equal(captured.written.reason, reason);
    assert.equal(exitCodeForReport(captured.written), 0);
    assert.deepEqual(validateReportObject(captured.written), captured.written);
  }
});

test("runtime failure closes every stage with failureStage, reason, and exit 1", async () => {
  for (const stage of RUNTIME_STAGE_IDS) {
    const reason = `synthetic ${stage} failure`;
    const failedRun = makeFailedRun({ runIndex: 1, stage, reason });
    const report = buildReportFromRuns({
      preflight: makePreflight(),
      outcomes: [{ run: failedRun, cleanupOk: true }],
      requestedCount: 2,
      command: SYNTHETIC_COMMAND,
      generatedAt: FIXED_TIME,
    });
    assert.equal(report.status, "failed", stage);
    assert.equal(report.failureStage, stage);
    assert.equal(report.reason, reason);
    assert.deepEqual(report.claims, ALL_FALSE_CLAIMS);
    assert.equal(report.observation, null);
    assert.equal(report.observationChecksum, null);
    assert.throws(
      () => validateReportObject(report),
      error => {
        assert.match(
          error.message,
          /Linux GTK\/IBus composition probe failed: synthetic /,
        );
        assert.ok(error.message.includes(reason));
        return true;
      },
    );

    let executeCalls = 0;
    let captured = null;
    const result = await runProbe(syntheticOptions(), {
      preflight: () => makePreflight(),
      executeSession: async ({ runIndex }) => {
        executeCalls += 1;
        return {
          run: makeFailedRun({ runIndex, stage, reason }),
          cleanupOk: true,
        };
      },
      writeReport: (outPath, written) => {
        captured = { outPath, written };
      },
    });
    assert.equal(executeCalls, 1);
    assert.equal(result.exitCode, 1);
    assert.equal(captured.written.status, "failed");
    assert.equal(captured.written.failureStage, stage);
    assert.equal(captured.written.reason, reason);
    assert.equal(exitCodeForReport(captured.written), 1);
  }
});

test("mixed outcomes fail at the skipped stage instead of passing partially", () => {
  const stage = "preedit-updates";
  const reason = `SKIP: synthetic ${stage} preedit unavailable`;
  const report = buildReportFromRuns({
    preflight: makePreflight(),
    outcomes: [
      { run: makePassedRun({ runIndex: 1 }), cleanupOk: true },
      {
        run: makeSkippedRun({ runIndex: 2, stage, reason }),
        cleanupOk: true,
      },
    ],
    requestedCount: 2,
    command: SYNTHETIC_COMMAND,
    generatedAt: FIXED_TIME,
  });
  assert.equal(report.status, "failed");
  assert.equal(report.failureStage, stage);
  assert.match(report.reason, /^mixed session outcomes after repeat attempt: /);
  assert.ok(report.reason.includes(reason));
  assert.deepEqual(report.claims, ALL_FALSE_CLAIMS);
  assert.equal(report.repeat.passedRuns, 1);
  assert.equal(report.repeat.attemptedRuns, 2);
  assert.equal(report.repeat.identical, false);
});

test("repeat-identical observations pass while repeat mismatch and tampered checksums fail", async () => {
  const first = makePassedRun({
    runIndex: 1,
    display: ":181",
    xvfbPid: 930101,
    daemonPid: 930102,
    enginePid: 930103,
    tempRoot: "/tmp/moui-gtk-ibus-first",
  });
  first.runtime.logs = [
    "artifacts/ime-linux/run-1-first/helper.log",
    "artifacts/ime-linux/run-1-first/xvfb.log",
  ];
  const second = makePassedRun({
    runIndex: 2,
    display: ":182",
    xvfbPid: 940101,
    daemonPid: 940102,
    enginePid: 940103,
    tempRoot: "/tmp/moui-gtk-ibus-second",
  });
  second.runtime.logs = [
    "artifacts/ime-linux/run-2-second/helper.log",
    "artifacts/ime-linux/run-2-second/xvfb.log",
  ];

  let passedCapture = null;
  const passedResult = await runProbe(syntheticOptions(), {
    preflight: () => makePreflight(),
    executeSession: async ({ runIndex }) =>
      runIndex === 1
        ? { run: first, cleanupOk: true }
        : { run: second, cleanupOk: true },
    writeReport: (outPath, report) => {
      passedCapture = report;
    },
  });
  assert.equal(passedResult.exitCode, 0);
  assert.equal(passedCapture.status, "passed");
  assert.equal(passedCapture.observationChecksum, PINNED_CHECKSUM);
  assert.equal(passedCapture.repeat.identical, true);
  assert.equal(passedCapture.repeat.observationFieldsIdentical, true);
  assert.equal(passedCapture.repeat.checksumIdentical, true);
  assert.notEqual(first.session.display, second.session.display);
  assert.notEqual(first.runtime.tempRoot, second.runtime.tempRoot);
  assert.deepEqual(validateIbusCompositionReport(passedCapture), passedCapture);

  const alteredSecond = makePassedRun({ runIndex: 2 });
  alteredSecond.observation.entrySnapshots.afterCommit = {
    text: "e",
    cursor: 1,
    selection: null,
  };
  alteredSecond.observationChecksum = observationChecksum(
    alteredSecond.observation,
  );
  let mismatchCapture = null;
  const mismatchResult = await runProbe(syntheticOptions(), {
    preflight: () => makePreflight(),
    executeSession: async ({ runIndex }) =>
      runIndex === 1
        ? { run: makePassedRun({ runIndex: 1 }), cleanupOk: true }
        : { run: alteredSecond, cleanupOk: true },
    writeReport: (outPath, report) => {
      mismatchCapture = report;
    },
  });
  assert.equal(mismatchResult.exitCode, 1);
  assert.equal(mismatchCapture.status, "failed");
  assert.equal(mismatchCapture.failureStage, "repeat");
  assert.match(
    mismatchCapture.reason,
    /did not produce repeat-identical passed observations/,
  );
  assert.equal(mismatchCapture.repeat.identical, false);
  assert.equal(mismatchCapture.repeat.observationFieldsIdentical, false);

  const tamperedFirst = makePassedRun({ runIndex: 1 });
  tamperedFirst.observationChecksum = "0".repeat(64);
  const tamperedSecond = makePassedRun({ runIndex: 2 });
  tamperedSecond.observationChecksum = "0".repeat(64);
  let tamperedCapture = null;
  const tamperedResult = await runProbe(syntheticOptions(), {
    preflight: () => makePreflight(),
    executeSession: async ({ runIndex }) =>
      runIndex === 1
        ? { run: tamperedFirst, cleanupOk: true }
        : { run: tamperedSecond, cleanupOk: true },
    writeReport: (outPath, report) => {
      tamperedCapture = report;
    },
  });
  assert.equal(tamperedResult.exitCode, 1);
  assert.equal(tamperedCapture.status, "failed");
  assert.equal(tamperedCapture.failureStage, "validation");
  assert.match(tamperedCapture.reason, /^strict report validation failed: /);
  assert.deepEqual(tamperedCapture.claims, ALL_FALSE_CLAIMS);
  assert.equal(tamperedCapture.observation, null);
  assert.equal(tamperedCapture.observationChecksum, null);
});

test("cleanup verification covers every flag, resource stage, leak, and cleanup failure", async () => {
  const run = makePassedRun({ runIndex: 1 });
  assert.equal(runCleanupOk(run), true);
  assert.deepEqual(cleanupStagesForRun(run), [
    "xvfb",
    "dbus-run-session",
    "ibus-daemon",
    "ibus-engine-simple",
    "gtk-window",
    "temp-root",
  ]);
  assert.deepEqual(cleanupStagesForRun({}), []);

  assert.equal(runCleanupOk(null), false);
  assert.equal(runCleanupOk({ cleanup: [] }), false);
  for (const flag of CLEANUP_FLAGS) {
    const mutated = structuredClone(run);
    mutated.cleanup[flag] = false;
    assert.equal(runCleanupOk(mutated), false, flag);
  }
  for (const [field, value] of [
    ["helperExitCode", 1],
    ["helperSignal", "SIGTERM"],
    ["helperTimedOut", true],
    ["leakedProcesses", ["pid=910103 cmd=ibus-engine-simple"]],
  ]) {
    const mutated = structuredClone(run);
    mutated.cleanup[field] = value;
    assert.equal(runCleanupOk(mutated), false, field);
  }

  const dropChecks = [
    ["xvfb", mutated => (mutated.session.display = "")],
    [
      "dbus-run-session",
      mutated => (mutated.session.dbusRunSessionLaunched = false),
    ],
    ["ibus-daemon", mutated => (mutated.runtime.daemonPid = 0)],
    ["ibus-engine-simple", mutated => (mutated.runtime.enginePids = [])],
    ["gtk-window", mutated => (mutated.runtime.x11WindowId = 0)],
    ["temp-root", mutated => (mutated.runtime.tempRoot = "")],
  ];
  for (const [stage, mutate] of dropChecks) {
    const mutated = structuredClone(run);
    mutate(mutated);
    assert.equal(
      cleanupStagesForRun(mutated).includes(stage),
      false,
      `cleanup stage ${stage} should disappear`,
    );
  }

  const cleanupFailureRuns = [
    { run: makePassedRun({ runIndex: 1 }), cleanupOk: true },
    { run: makePassedRun({ runIndex: 2 }), cleanupOk: false },
  ];
  let cleanupCapture = null;
  const cleanupResult = await runProbe(syntheticOptions(), {
    preflight: () => makePreflight(),
    executeSession: async ({ runIndex }) => cleanupFailureRuns[runIndex - 1],
    writeReport: (outPath, report) => {
      cleanupCapture = report;
    },
  });
  assert.equal(cleanupResult.exitCode, 1);
  assert.equal(cleanupCapture.status, "failed");
  assert.equal(cleanupCapture.failureStage, "cleanup");
  assert.match(cleanupCapture.reason, /deterministic cleanup or process termination failed/);
  assert.equal(cleanupCapture.cleanup.allSessionsCleaned, false);

  const leakedFirst = makePassedRun({ runIndex: 1 });
  const leakedSecond = makePassedRun({ runIndex: 2 });
  leakedSecond.cleanup.leakedProcesses = [
    "pid=920103 cmd=ibus-engine-simple",
  ];
  let leakCapture = null;
  const leakResult = await runProbe(syntheticOptions(), {
    preflight: () => makePreflight(),
    executeSession: async ({ runIndex }) =>
      runIndex === 1
        ? { run: leakedFirst, cleanupOk: true }
        : { run: leakedSecond, cleanupOk: true },
    writeReport: (outPath, report) => {
      leakCapture = report;
    },
  });
  assert.equal(leakResult.exitCode, 1);
  assert.equal(leakCapture.status, "failed");
  assert.equal(leakCapture.failureStage, "cleanup");
  assert.match(leakCapture.reason, /leaked=1/);
  assert.deepEqual(leakCapture.cleanup.leakedProcesses, [
    "pid=920103 cmd=ibus-engine-simple",
  ]);

  const missingStageFirst = makePassedRun({ runIndex: 1 });
  missingStageFirst.runtime.tempRoot = "";
  const missingStageSecond = makePassedRun({ runIndex: 2 });
  missingStageSecond.runtime.tempRoot = "";
  let missingStageCapture = null;
  const missingStageResult = await runProbe(syntheticOptions(), {
    preflight: () => makePreflight(),
    executeSession: async ({ runIndex }) =>
      runIndex === 1
        ? { run: missingStageFirst, cleanupOk: true }
        : { run: missingStageSecond, cleanupOk: true },
    writeReport: (outPath, report) => {
      missingStageCapture = report;
    },
  });
  assert.equal(missingStageResult.exitCode, 1);
  assert.equal(missingStageCapture.failureStage, "cleanup");
  assert.match(
    missingStageCapture.reason,
    /cleanup stages did not cover every started resource: missing temp-root/,
  );

  const skippedCleanup = makeSkippedRun({
    runIndex: 1,
    stage: "ibus-daemon-start",
    reason: "SKIP: synthetic daemon start unavailable",
  });
  let skippedCleanupCapture = null;
  const skippedCleanupResult = await runProbe(syntheticOptions(), {
    preflight: () => makePreflight(),
    executeSession: async ({ runIndex }) => ({
      run: { ...makeSkippedRun({ runIndex, stage: "ibus-daemon-start", reason: "SKIP: synthetic daemon start unavailable" }), ...skippedCleanup, runIndex },
      cleanupOk: false,
    }),
    writeReport: (outPath, report) => {
      skippedCleanupCapture = report;
    },
  });
  assert.equal(skippedCleanupResult.exitCode, 1);
  assert.equal(skippedCleanupCapture.status, "failed");
  assert.equal(skippedCleanupCapture.failureStage, "cleanup");
  assert.match(skippedCleanupCapture.reason, /SKIP: synthetic daemon start unavailable/);
});

test("runProbe fails closed on preflight SKIP, thrown sessions, and invalid observations", async () => {
  let preflightExecuteCalls = 0;
  let preflightCapture = null;
  const skippedResult = await runProbe(syntheticOptions(), {
    preflight: () =>
      makePreflight({
        skippedStage: "gi-gtk-3.0",
        detail: "GTK 3.0 GI unavailable in synthetic preflight",
      }),
    executeSession: async () => {
      preflightExecuteCalls += 1;
      throw new Error("executeSession must not run after preflight SKIP");
    },
    writeReport: (outPath, report) => {
      preflightCapture = report;
    },
  });
  assert.equal(preflightExecuteCalls, 0);
  assert.equal(skippedResult.exitCode, 0);
  assert.equal(preflightCapture.status, "skipped");
  assert.equal(preflightCapture.skippedStage, "gi-gtk-3.0");
  assert.equal(preflightCapture.runs.length, 0);
  assert.equal(preflightCapture.cleanup.sessionsAttempted, 0);

  let thrownCalls = 0;
  let thrownCapture = null;
  const thrownResult = await runProbe(syntheticOptions(), {
    preflight: () => makePreflight(),
    executeSession: async () => {
      thrownCalls += 1;
      throw new Error("synthetic private bus failure");
    },
    writeReport: (outPath, report) => {
      thrownCapture = report;
    },
  });
  assert.equal(thrownCalls, 1);
  assert.equal(thrownResult.exitCode, 1);
  assert.equal(thrownCapture.status, "failed");
  assert.equal(thrownCapture.failureStage, "private-session");
  assert.match(thrownCapture.reason, /session execution threw: synthetic private bus failure/);
  assert.match(thrownCapture.reason, /cleanup: deterministic cleanup/);
  assert.deepEqual(thrownCapture.claims, ALL_FALSE_CLAIMS);

  const invalidRuns = [];
  for (const runIndex of [1, 2]) {
    const invalid = makePassedRun({ runIndex });
    delete invalid.observation.engine.activeName;
    invalid.observationChecksum = observationChecksum(invalid.observation);
    invalidRuns.push({ run: invalid, cleanupOk: true });
  }
  let validationCapture = null;
  const validationResult = await runProbe(syntheticOptions(), {
    preflight: () => makePreflight(),
    executeSession: async ({ runIndex }) => invalidRuns[runIndex - 1],
    writeReport: (outPath, report) => {
      validationCapture = report;
    },
  });
  assert.equal(validationResult.exitCode, 1);
  assert.equal(validationCapture.status, "failed");
  assert.equal(validationCapture.failureStage, "validation");
  assert.match(
    validationCapture.reason,
    /strict report validation failed: .*observation\.engine is missing fields: activeName/,
  );
  assert.equal(validationCapture.observation, null);
  assert.equal(validationCapture.observationChecksum, null);
});

test("exit, timeout, process scan, and environment helpers are deterministic", async () => {
  assert.equal(
    await waitForExitWithTimeout(null, 50).then(result => result.spawnFailed),
    true,
  );

  const exitChild = spawn(process.execPath, ["-e", "process.exit(7)"], {
    stdio: "ignore",
  });
  const exited = await waitForExitWithTimeout(exitChild, 2000);
  assert.equal(exited.exited, true);
  assert.equal(exited.timedOut, false);
  assert.equal(exited.exitCode, 7);
  assert.equal(exited.signal, null);
  assert.equal(exited.spawnFailed, false);
  assert.deepEqual(await waitForExitWithTimeout(exitChild, 2000), exited);

  const hangingChild = spawn(
    process.execPath,
    ["-e", "setInterval(() => {}, 1000)"],
    { detached: true, stdio: "ignore" },
  );
  try {
    const timedOut = await waitForExitWithTimeout(hangingChild, 50);
    assert.equal(timedOut.timedOut, true);
    assert.equal(timedOut.spawnFailed, false);
    assert.equal(timedOut.exited, true);
    assert.equal(isProcessAlive(hangingChild.pid), false);
  } finally {
    if (isProcessAlive(hangingChild.pid)) {
      try {
        process.kill(-hangingChild.pid, "SIGKILL");
      } catch {
        process.kill(hangingChild.pid, "SIGKILL");
      }
    }
  }

  const missingChild = spawn("moui-sun-definitely-missing-binary", [], {
    stdio: "ignore",
  });
  const spawnFailed = await waitForExitWithTimeout(missingChild, 500);
  assert.equal(spawnFailed.spawnFailed, true);
  assert.equal(spawnFailed.exited, false);
  assert.equal(spawnFailed.timedOut, false);

  assert.equal(isProcessAlive(process.pid), true);
  assert.equal(isProcessAlive(0), false);
  assert.equal(isProcessAlive(-1), false);
  assert.equal(isProcessAlive("1"), false);
  assert.equal(isProcessAlive(999999999), false);

  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "moui-ime-linux-scan-"));
  const privateEnv = {
    ...process.env,
    HOME: path.join(tempRoot, "home"),
    XDG_CONFIG_HOME: path.join(tempRoot, "config"),
    XDG_DATA_HOME: path.join(tempRoot, "data"),
    XDG_CACHE_HOME: path.join(tempRoot, "cache"),
    XDG_RUNTIME_DIR: path.join(tempRoot, "runtime"),
  };
  const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
    env: privateEnv,
    stdio: "ignore",
  });
  try {
    let leaks = [];
    for (let attempt = 0; attempt < 40; attempt += 1) {
      await delay(25);
      leaks = scanPrivateProcesses(tempRoot);
      if (leaks.some(item => item.pid === child.pid)) break;
    }
    const found = leaks.find(item => item.pid === child.pid);
    assert.ok(found, "private child process must be detected by environment markers");
    assert.match(found.description, new RegExp(`^pid=${child.pid} cmd=`));

    child.kill("SIGTERM");
    await waitForExitWithTimeout(child, 1000);
    assert.equal(
      scanPrivateProcesses(tempRoot).some(item => item.pid === child.pid),
      false,
    );
  } finally {
    if (isProcessAlive(child.pid)) {
      try {
        process.kill(child.pid, "SIGKILL");
      } catch {
        // already gone.
      }
    }
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }

  const env = buildSessionEnvironment({
    tempRoot: "/tmp/moui-gtk-ibus-private",
    display: ":181",
    inheritedEnv: {
      PATH: "/usr/bin",
      IBUS_ADDRESS: "unix:path=/tmp/user-bus",
      DBUS_SESSION_BUS_ADDRESS: "unix:path=/tmp/user-dbus",
      DISPLAY: ":0",
      WAYLAND_DISPLAY: "wayland-0",
      GTK_IM_MODULE: "xim",
      XMODIFIERS: "@im=fcitx",
      QT_IM_MODULE: "xim",
      NO_AT_BRIDGE: "0",
      LC_ALL: "C",
      XAUTHORITY: "/tmp/user-xauth",
      HOME: "/home/user",
      XDG_CONFIG_HOME: "/home/user/.config",
      XDG_DATA_HOME: "/home/user/.local/share",
      XDG_CACHE_HOME: "/home/user/.cache",
      XDG_RUNTIME_DIR: "/run/user/1000",
    },
  });
  assert.equal(env.PATH, "/usr/bin");
  for (const key of [
    "IBUS_ADDRESS",
    "DBUS_SESSION_BUS_ADDRESS",
    "WAYLAND_DISPLAY",
    "XAUTHORITY",
  ]) {
    assert.equal(key in env, false, key);
  }
  assert.equal(env.DISPLAY, ":181");
  assert.equal(env.GTK_IM_MODULE, "ibus");
  assert.equal(env.GDK_BACKEND, "x11");
  assert.equal(env.XMODIFIERS, "@im=ibus");
  assert.equal(env.QT_IM_MODULE, "ibus");
  assert.equal(env.IBUS_ENABLE_CTRL_SHIFT_U, "1");
  assert.equal(env.IBUS_ENABLE_SYNC_MODE, "1");
  assert.equal(env.NO_AT_BRIDGE, "1");
  assert.equal(env.LC_ALL, "C.UTF-8");
  assert.equal(env.LANG, "C.UTF-8");
  assert.equal(env.HOME, "/tmp/moui-gtk-ibus-private/home");
  assert.equal(env.XDG_CONFIG_HOME, "/tmp/moui-gtk-ibus-private/config");
  assert.equal(env.XDG_DATA_HOME, "/tmp/moui-gtk-ibus-private/data");
  assert.equal(env.XDG_CACHE_HOME, "/tmp/moui-gtk-ibus-private/cache");
  assert.equal(env.XDG_RUNTIME_DIR, "/tmp/moui-gtk-ibus-private/runtime");
});

test("diagnostics, normalization, and display paths match the pinned observation", () => {
  const warning =
    "(ibus-compose-helper.py:1234): IBUS-WARNING **: 06:34:07.989: ibus_input_context_post_process_key_event: Type 'h' is not supported.";
  const diagnostics = parseDiagnostics(
    [
      warning,
      warning,
      "A connection to the bus can't be made",
      "Traceback (most recent call last)",
      "ERROR: synthetic fatal line",
      "",
    ].join("\n"),
    "failed",
    "",
  );
  assert.equal(diagnostics.gtkWarnings.length, 1);
  assert.deepEqual(diagnostics.gtkWarnings[0], {
    tool: "IBUS",
    level: "WARNING",
    message:
      "ibus_input_context_post_process_key_event: Type 'h' is not supported.",
    occurrences: 2,
  });
  assert.deepEqual(diagnostics.fatalLines, [
    "Traceback (most recent call last)",
    "ERROR: synthetic fatal line",
  ]);
  assert.equal(diagnostics.lineCount, 5);

  const failedWithoutFatal = parseDiagnostics(
    "benign line only\n",
    "failed",
    "helper failed at synthetic stage",
  );
  assert.deepEqual(failedWithoutFatal.fatalLines, [
    "helper failed at synthetic stage",
  ]);

  const passedFatal = parseDiagnostics("ERROR: should fail closed\n", "passed");
  assert.deepEqual(passedFatal.fatalLines, ["ERROR: should fail closed"]);

  const observation = normalizeObservation(makeObservation());
  assert.deepEqual(observation, makeObservation());
  assert.equal(observationChecksum(observation), PINNED_CHECKSUM);
  assert.equal(
    makePassedReport().observationChecksum,
    PINNED_CHECKSUM,
  );

  const normalizedCommands = normalizeInputCommands([
    { phase: "commit-chord", args: ["key", "ctrl+shift+u"], exitCode: 0 },
    null,
    { args: ["key", "space"] },
  ]);
  assert.deepEqual(normalizedCommands, [
    {
      phase: "commit-chord",
      args: ["key", "ctrl+shift+u"],
      exitCode: 0,
    },
    { phase: "", args: [], exitCode: null },
    { phase: "", args: ["key", "space"], exitCode: null },
  ]);
  assert.deepEqual(normalizeInputCommands(null), []);

  assert.equal(
    toDisplayPath(path.join(process.cwd(), "artifacts", "ime-linux", "x.json")),
    "artifacts/ime-linux/x.json",
  );
  assert.equal(toDisplayPath("/tmp/outside-root/x.json"), "/tmp/outside-root/x.json");
});
