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
  NATIVE_HELPER_PATH,
  PASSED_REASON,
  PREFLIGHT_STAGE_IDS,
  ROUTE,
  RUNTIME_STAGE_IDS,
  observationChecksum,
} from "../../scripts/ime-linux-c-shim/report-schema.mjs";
import {
  buildDirFor,
  buildHelperCommand,
  buildReportFromRuns,
  buildSessionEnvironment,
  cleanupStagesForRun,
  defaultBuildHelper,
  delay,
  isProcessAlive,
  nativeBinaryPathFor,
  normalizeInputCommands,
  normalizeObservation,
  parseDiagnostics,
  runCleanupOk,
  runPreflight,
  runProbe,
  scanPrivateProcesses,
  toDisplayPath,
  waitForExitWithTimeout,
} from "../../scripts/ime-linux-c-shim/c-shim-probe.mjs";
import {
  exitCodeForReport,
  validateCShimReport,
  validateReportObject,
} from "../../scripts/ime-linux-c-shim/validate-c-shim-report.mjs";
import {
  makeFailedRun,
  makeObservation,
  makePassedRun,
  makePreflight,
  makeSkippedRun,
} from "./composition-fixture.mjs";

const FIXED_TIME = "2026-12-30T00:00:00.000Z";
const SYNTHETIC_COMMAND = `node ${ROUTE} --repeat 2`;
const PINNED_CHECKSUM =
  "a3e0e3b9166c67fa3cc4fb677dca992b4318e81fad021786b70e18176d3f2371";
const CLEANUP_FLAGS = [
  "xvfbStopped",
  "displaySocketRemoved",
  "dbusSessionExited",
  "privateBusSocketRemoved",
  "daemonStopped",
  "engineStopped",
  "windowDestroyed",
  "shimDisposed",
  "clientWindowCleared",
  "contextFocusedOut",
  "ibusObserverUnsubscribed",
  "ibusObserverConnectionClosed",
  "tempRootRemoved",
];
const PREFLIGHT_TRIGGER_MODES = {
  "c-compiler": "missing",
  "c-gtk-dev": "gtk",
  "c-shim-build": "failed",
  python3: "missing",
  "python-gi": "check-failed",
  "gi-gio-2.0": "check-failed",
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
    outPath: "/tmp/moui-cshim-synthetic-report.json",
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
      unavailableStage === "c-compiler" &&
      activeMode === "not-executable" &&
      filePath === "/usr/bin/cc"
    ) {
      return false;
    }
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

  const imModuleCandidates = ["/usr/lib/gtk-3.0/immodules/im-ibus.so"];
  const isRegularFile = filePath =>
    unavailableStage !== "gtk-im-module" &&
    imModuleCandidates.includes(filePath);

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

  const buildHelper = ({ buildDir, logPath }) => {
    if (unavailableStage !== "c-shim-build") {
      return {
        ok: true,
        detail: `cc built ${path.join(buildDir, "c-shim-probe")} with -Wall -Wextra -Werror`,
        binaryPath: path.join(buildDir, "c-shim-probe"),
        logPath,
      };
    }
    if (activeMode === "throw") {
      throw new Error("synthetic build helper failure");
    }
    return {
      ok: false,
      detail: "synthetic native C helper build failed",
      binaryPath: "",
      logPath,
    };
  };

  const runCommand = (command, args) => {
    const executable = path.basename(command);
    let stdout = "";
    let checkFailed = false;

    if (executable === "cc" && args[0] === "--version") {
      if (
        unavailableStage === "c-compiler" &&
        activeMode === "version-fail"
      ) {
        checkFailed = true;
      } else {
        stdout = "cc (Ubuntu 13.3.0-6ubuntu2~24.04.1) 13.3.0";
      }
    } else if (executable === "pkg-config" && args[0] === "--modversion") {
      const packageName = args[1];
      const failedPackage =
        activeMode === "glib"
          ? "glib-2.0"
          : activeMode === "gio"
            ? "gio-2.0"
            : "gtk+-3.0";
      if (
        unavailableStage === "c-gtk-dev" &&
        packageName === failedPackage
      ) {
        checkFailed = true;
      } else {
        stdout =
          packageName === "gtk+-3.0"
            ? "3.24.41"
            : packageName === "glib-2.0"
              ? "2.80.0"
              : "2.80.0";
      }
    } else if (executable === "python3" && args[0] === "--version") {
      if (
        unavailableStage === "python3" &&
        activeMode === "version-fail"
      ) {
        checkFailed = true;
      } else {
        stdout = "Python 3.12.3";
      }
    } else if (executable === "python3" && args[0] === "-c") {
      const script = args[1] ?? "";
      if (
        activeMode === "check-failed" &&
        unavailableStage === "python-gi" &&
        script.includes("import gi") &&
        !script.includes("require_version")
      ) {
        checkFailed = true;
      } else if (
        activeMode === "check-failed" &&
        unavailableStage === "gi-gio-2.0" &&
        script.includes('require_version("Gio"')
      ) {
        checkFailed = true;
      } else if (script.includes('require_version("Gio"')) {
        stdout = "Gio GI available";
      } else {
        stdout = "3.48.2";
      }
    } else if (executable === "ibus-daemon" && args[0] === "--version") {
      if (
        unavailableStage === "ibus-daemon" &&
        activeMode === "version-fail"
      ) {
        checkFailed = true;
      } else {
        stdout = "ibus-daemon - Version 1.5.29-rc2";
      }
    } else if (executable === "ibus" && args[0] === "version") {
      if (unavailableStage === "ibus-cli" && activeMode === "version-fail") {
        checkFailed = true;
      } else {
        stdout = "IBus 1.5.29-rc2";
      }
    } else if (
      executable === "dbus-run-session" &&
      args[0] === "--version"
    ) {
      if (
        unavailableStage === "dbus-run-session" &&
        activeMode === "version-fail"
      ) {
        checkFailed = true;
      } else {
        stdout = "dbus-run-session 1.14.10";
      }
    } else if (executable === "xdotool" && args[0] === "--version") {
      if (unavailableStage === "xdotool" && activeMode === "version-fail") {
        checkFailed = true;
      } else {
        stdout = "xdotool version 3.20160805.1";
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

  const compiler =
    unavailableStage === "c-compiler" && activeMode === "missing"
      ? ""
      : "/usr/bin/cc";

  return {
    artifactDir: "/tmp/moui-cshim-preflight",
    buildDir: "/tmp/moui-cshim-preflight/build",
    compiler,
    findExecutable,
    isExecutableFile,
    isRegularFile,
    imModuleCandidates,
    inspectComponent,
    buildHelper,
    runCommand,
  };
}

test("preflight baseline requires every C-shim prerequisite stage", () => {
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
  const cGtk = preflight.stages.find(check => check.stage === "c-gtk-dev");
  assert.match(cGtk.detail, /gtk\+-3\.0=3\.24\.41/);
  assert.match(cGtk.detail, /glib-2\.0=2\.80\.0/);
  assert.match(cGtk.detail, /gio-2\.0=2\.80\.0/);
  const build = preflight.stages.find(check => check.stage === "c-shim-build");
  assert.match(build.detail, /-Wall -Wextra -Werror/);
});

test("fail-closed preflight triggers every prerequisite and pins exact SKIP reports", () => {
  for (const stage of PREFLIGHT_STAGE_IDS) {
    const preflight = runPreflight(
      makePreflightDependencies({ unavailableStage: stage }),
    );
    assert.equal(preflight.status, "skipped", stage);
    assert.equal(preflight.skippedStage, stage);
    assert.ok(
      preflight.reason.startsWith(`SKIP: ${stage} unavailable: `),
      stage,
    );
    const expectedUnavailable = new Set([stage]);
    if (stage === "c-compiler" || stage === "c-gtk-dev") {
      expectedUnavailable.add("c-shim-build");
    }
    if (stage === "python3") {
      expectedUnavailable.add("python-gi");
      expectedUnavailable.add("gi-gio-2.0");
    }
    for (const check of preflight.stages) {
      assert.equal(
        check.status === "unavailable",
        expectedUnavailable.has(check.stage),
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

test("preflight command, package, build, component, and GTK-module misses fail closed", () => {
  const extraTriggers = [
    ["c-compiler", "not-executable", /compiler executable not found/i],
    ["c-compiler", "version-fail", /compiler version check failed/i],
    ["c-gtk-dev", "glib", /glib-2\.0 unavailable/],
    ["c-gtk-dev", "gio", /gio-2\.0 unavailable/],
    ["c-shim-build", "throw", /build helper threw: synthetic build helper failure/i],
    ["python3", "version-fail", /python3 version check failed/i],
    ["python-gi", "check-failed", /PyGObject unavailable/i],
    ["gi-gio-2.0", "check-failed", /Gio 2\.0 GI unavailable/i],
    ["ibus-daemon", "version-fail", /ibus-daemon version check failed/i],
    ["ibus-cli", "version-fail", /ibus version failed/i],
    ["xvfb", "not-executable", /Xvfb executable not found/i],
    ["dbus-run-session", "version-fail", /dbus-run-session version check failed/i],
    ["xdotool", "version-fail", /xdotool version check failed/i],
    ["ibus-simple-component", "throw", /component inspection threw/i],
    ["gtk-im-module", "missing", /im-ibus\.so module not found/i],
  ];
  for (const [stage, mode, pattern] of extraTriggers) {
    const preflight = runPreflight(
      makePreflightDependencies({ unavailableStage: stage, mode }),
    );
    assert.equal(preflight.status, "skipped", `${stage}/${mode}`);
    assert.equal(preflight.skippedStage, stage, `${stage}/${mode}`);
    assert.ok(
      preflight.reason.startsWith(`SKIP: ${stage} unavailable: `),
      `${stage}/${mode}`,
    );
    assert.match(preflight.reason, pattern, `${stage}/${mode}`);
    const report = buildReportFromRuns({
      preflight,
      outcomes: [],
      requestedCount: 2,
      command: SYNTHETIC_COMMAND,
      generatedAt: FIXED_TIME,
    });
    assert.deepEqual(validateReportObject(report), report);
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
    assert.equal(report.observation, null);
    assert.equal(report.observationChecksum, null);
    assert.equal(report.runs.length, 1);
    assert.equal(report.repeat.attemptedRuns, 1);
    assert.equal(report.repeat.passedRuns, 0);
    assert.equal(report.repeat.identical, false);
    assert.equal(report.cleanup.sessionsAttempted, 1);
    assert.ok(report.cleanup.stages.includes("temp-root"));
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

  const withNative = makeSkippedRun({
    runIndex: 1,
    stage: "gtk-init",
    reason: "SKIP: GTK init failed before composition in fixture",
    withNativeReport: true,
  });
  const report = buildReportFromRuns({
    preflight: makePreflight(),
    outcomes: [{ run: withNative, cleanupOk: true }],
    requestedCount: 2,
    command: SYNTHETIC_COMMAND,
    generatedAt: FIXED_TIME,
  });
  assert.equal(report.nativeHelper.status, "skipped");
  assert.match(report.nativeHelper.reportPath, /native\.json$/);
  assert.match(report.nativeHelper.logPath, /native\.log$/);
  assert.deepEqual(validateReportObject(report), report);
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
    assert.equal(report.evidenceBoundary, EVIDENCE_BOUNDARY);
    assert.deepEqual(report.claims, ALL_FALSE_CLAIMS);
    assert.equal(report.observation, null);
    assert.equal(report.observationChecksum, null);
    assert.throws(
      () => validateReportObject(report),
      error => {
        assert.match(
          error.message,
          /Linux C-shim IM-context composition probe failed: synthetic /,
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

test("mixed or partial outcomes fail closed without promoting observations", async () => {
  const stage = "preedit-updates";
  const reason = `SKIP: synthetic ${stage} preedit unavailable`;
  const report = buildReportFromRuns({
    preflight: makePreflight(),
    outcomes: [
      { run: makePassedRun({ runIndex: 1 }), cleanupOk: true },
      { run: makeSkippedRun({ runIndex: 2, stage, reason }), cleanupOk: true },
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
  assert.equal(report.observation, null);
  assert.equal(report.repeat.passedRuns, 1);
  assert.equal(report.repeat.attemptedRuns, 2);
  assert.equal(report.repeat.identical, false);
  assert.throws(
    () => validateReportObject(report),
    /Linux C-shim IM-context composition probe failed: mixed session outcomes/,
  );

  const failed = buildReportFromRuns({
    preflight: makePreflight(),
    outcomes: [
      { run: makePassedRun({ runIndex: 1 }), cleanupOk: true },
      {
        run: makeFailedRun({
          runIndex: 2,
          stage: "commit",
          reason: "commit did not change entry text",
        }),
        cleanupOk: true,
      },
    ],
    requestedCount: 2,
    command: SYNTHETIC_COMMAND,
    generatedAt: FIXED_TIME,
  });
  assert.equal(failed.status, "failed");
  assert.equal(failed.failureStage, "commit");
  assert.equal(failed.reason, "commit did not change entry text");
  assert.deepEqual(failed.claims, ALL_FALSE_CLAIMS);
  assert.equal(failed.repeat.passedRuns, 1);
  assert.equal(failed.repeat.attemptedRuns, 2);

  const singlePassed = buildReportFromRuns({
    preflight: makePreflight(),
    outcomes: [{ run: makePassedRun({ runIndex: 1 }), cleanupOk: true }],
    requestedCount: 2,
    command: SYNTHETIC_COMMAND,
    generatedAt: FIXED_TIME,
  });
  assert.equal(singlePassed.status, "failed");
  assert.equal(singlePassed.failureStage, "repeat");
  assert.match(singlePassed.reason, /did not produce repeat-identical passed observations/);
  assert.deepEqual(singlePassed.claims, ALL_FALSE_CLAIMS);

  let singleResult = null;
  const probe = await runProbe(syntheticOptions(), {
    preflight: () => makePreflight(),
    executeSession: async ({ runIndex }) => ({
      run: makeSkippedRun({
        runIndex,
        stage,
        reason,
      }),
      cleanupOk: true,
    }),
    writeReport: (outPath, written) => {
      singleResult = { outPath, written };
    },
  });
  assert.equal(probe.exitCode, 0);
  assert.equal(singleResult.written.status, "skipped");
  assert.equal(singleResult.written.skippedStage, stage);
  assert.equal(singleResult.written.runs.length, 1);
});

test("repeat-identical observations pass while repeat mismatch and tampered checksums fail", async () => {
  const first = makePassedRun({
    runIndex: 1,
    display: ":181",
    xvfbPid: 930101,
    daemonPid: 930102,
    enginePid: 930103,
    tempRoot: "/tmp/cshim-gtk-ibus-first",
    runDir: "run-1-first",
  });
  const second = makePassedRun({
    runIndex: 2,
    display: ":182",
    xvfbPid: 940101,
    daemonPid: 940102,
    enginePid: 940103,
    tempRoot: "/tmp/cshim-gtk-ibus-second",
    runDir: "run-2-second",
  });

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
  assert.equal(passedCapture.reason, PASSED_REASON);
  assert.equal(passedCapture.observationChecksum, PINNED_CHECKSUM);
  assert.equal(passedCapture.evidenceBoundary, EVIDENCE_BOUNDARY);
  assert.equal(passedCapture.repeat.identical, true);
  assert.equal(passedCapture.repeat.observationFieldsIdentical, true);
  assert.equal(passedCapture.repeat.checksumIdentical, true);
  assert.equal(passedCapture.claims.sunNativeCShimRuntimeObserved, true);
  assert.equal(passedCapture.claims.candidateWindowUiObserved, false);
  assert.equal(passedCapture.claims.physicalDesktopL3Observed, false);
  assert.equal(passedCapture.claims.fullImeParityObserved, false);
  assert.equal(passedCapture.cleanup.sessionsAttempted, 2);
  assert.equal(passedCapture.cleanup.stages.length, 7);
  assert.notEqual(first.session.display, second.session.display);
  assert.notEqual(first.runtime.tempRoot, second.runtime.tempRoot);
  assert.notEqual(first.runtime.nativeRawReportPath, second.runtime.nativeRawReportPath);
  assert.deepEqual(validateCShimReport(passedCapture), passedCapture);
  assert.deepEqual(validateReportObject(passedCapture), passedCapture);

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
  assert.equal(mismatchCapture.repeat.checksumIdentical, false);
  assert.deepEqual(mismatchCapture.claims, ALL_FALSE_CLAIMS);

  const checksumMismatchSecond = makePassedRun({ runIndex: 2 });
  checksumMismatchSecond.observationChecksum = "0".repeat(64);
  let checksumMismatchCapture = null;
  const checksumMismatchResult = await runProbe(syntheticOptions(), {
    preflight: () => makePreflight(),
    executeSession: async ({ runIndex }) =>
      runIndex === 1
        ? { run: makePassedRun({ runIndex: 1 }), cleanupOk: true }
        : { run: checksumMismatchSecond, cleanupOk: true },
    writeReport: (outPath, report) => {
      checksumMismatchCapture = report;
    },
  });
  assert.equal(checksumMismatchResult.exitCode, 1);
  assert.equal(checksumMismatchCapture.status, "failed");
  assert.equal(checksumMismatchCapture.failureStage, "repeat");
  assert.equal(checksumMismatchCapture.repeat.observationFieldsIdentical, true);
  assert.equal(checksumMismatchCapture.repeat.checksumIdentical, false);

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

  const malformedFirst = makePassedRun({ runIndex: 1 });
  malformedFirst.inputCommands[0].args[0] = "fake-windowfocus";
  const malformedSecond = makePassedRun({ runIndex: 2 });
  malformedSecond.inputCommands[0].args[0] = "fake-windowfocus";
  let malformedCapture = null;
  const malformedResult = await runProbe(syntheticOptions(), {
    preflight: () => makePreflight(),
    executeSession: async ({ runIndex }) =>
      runIndex === 1
        ? { run: malformedFirst, cleanupOk: true }
        : { run: malformedSecond, cleanupOk: true },
    writeReport: (outPath, report) => {
      malformedCapture = report;
    },
  });
  assert.equal(malformedResult.exitCode, 1);
  assert.equal(malformedCapture.failureStage, "validation");
  assert.match(
    malformedCapture.reason,
    /inputCommands must match the pinned observed value/,
  );
});

test("cleanup verification covers every C-shim flag, resource stage, leak, and cleanup failure", async () => {
  const run = makePassedRun({ runIndex: 1 });
  assert.equal(runCleanupOk(run), true);
  assert.deepEqual(cleanupStagesForRun(run), [
    "xvfb",
    "dbus-run-session",
    "ibus-daemon",
    "ibus-engine-simple",
    "gtk-window",
    "shim-bridge",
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
    ["leakedProcesses", ["pid=910103 cmd=/usr/libexec/ibus-engine-simple"]],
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
    [
      "shim-bridge",
      mutated => {
        mutated.runtime.cHelperBinaryPath = "";
        mutated.runtime.nativeRawReportPath = "";
        mutated.observation.shim.attachedContextObserved = false;
      },
    ],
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
  assert.match(
    cleanupCapture.reason,
    /deterministic cleanup or process termination failed/,
  );
  assert.equal(cleanupCapture.cleanup.allSessionsCleaned, false);
  assert.deepEqual(cleanupCapture.claims, ALL_FALSE_CLAIMS);

  const leakedFirst = makePassedRun({ runIndex: 1 });
  const leakedSecond = makePassedRun({ runIndex: 2 });
  leakedSecond.cleanup.leakedProcesses = [
    "pid=920103 cmd=/usr/libexec/ibus-engine-simple",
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
    "pid=920103 cmd=/usr/libexec/ibus-engine-simple",
  ]);
  assert.equal(leakCapture.cleanup.allSessionsCleaned, false);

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
  assert.equal(missingStageCapture.status, "failed");
  assert.equal(missingStageCapture.failureStage, "cleanup");
  assert.match(
    missingStageCapture.reason,
    /cleanup stages did not cover every started resource: missing temp-root/,
  );
  assert.deepEqual(missingStageCapture.claims, ALL_FALSE_CLAIMS);

  let skippedCleanupCapture = null;
  const skippedCleanupResult = await runProbe(syntheticOptions(), {
    preflight: () => makePreflight(),
    executeSession: async ({ runIndex }) => ({
      run: makeSkippedRun({
        runIndex,
        stage: "ibus-daemon-start",
        reason: "SKIP: synthetic daemon start unavailable",
      }),
      cleanupOk: false,
    }),
    writeReport: (outPath, report) => {
      skippedCleanupCapture = report;
    },
  });
  assert.equal(skippedCleanupResult.exitCode, 1);
  assert.equal(skippedCleanupCapture.status, "failed");
  assert.equal(skippedCleanupCapture.failureStage, "cleanup");
  assert.match(
    skippedCleanupCapture.reason,
    /SKIP: synthetic daemon start unavailable/,
  );
  assert.deepEqual(skippedCleanupCapture.claims, ALL_FALSE_CLAIMS);
});

test("runProbe fails closed on preflight SKIP, thrown sessions, and invalid observations", async () => {
  let preflightExecuteCalls = 0;
  let preflightCapture = null;
  const skippedResult = await runProbe(syntheticOptions(), {
    preflight: () =>
      makePreflight({
        skippedStage: "c-gtk-dev",
        detail: "GTK3/GLib/Gio pkg-config development files unavailable in synthetic preflight",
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
  assert.equal(preflightCapture.skippedStage, "c-gtk-dev");
  assert.equal(preflightCapture.runs.length, 0);
  assert.equal(preflightCapture.cleanup.sessionsAttempted, 0);
  assert.deepEqual(validateReportObject(preflightCapture), preflightCapture);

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
  assert.match(
    thrownCapture.reason,
    /session execution threw: synthetic private bus failure/,
  );
  assert.match(thrownCapture.reason, /cleanup: deterministic cleanup/);
  assert.deepEqual(thrownCapture.claims, ALL_FALSE_CLAIMS);
  assert.equal(thrownCapture.cleanup.allSessionsCleaned, false);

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
  assert.deepEqual(validationCapture.claims, ALL_FALSE_CLAIMS);
});

test("explicit GTK-init, no-engine, no-event, detached-shim-handle, and cleanup misses fail closed", async () => {
  const stageTriggers = [
    ["gtk-init", "failed"],
    ["gtk-init", "skipped"],
    ["engine-activation", "skipped"],
    ["ibus-engine-simple-process", "failed"],
    ["key-delivery", "skipped"],
    ["key-delivery", "failed"],
    ["shim-bridge", "skipped"],
    ["shim-bridge", "failed"],
  ];
  for (const [stage, outcome] of stageTriggers) {
    const reason =
      outcome === "failed"
        ? `synthetic ${stage} failure`
        : `SKIP: synthetic ${stage} unavailable`;
    let captured = null;
    const result = await runProbe(syntheticOptions(), {
      preflight: () => makePreflight(),
      executeSession: async ({ runIndex }) => ({
        run:
          outcome === "failed"
            ? makeFailedRun({ runIndex, stage, reason })
            : makeSkippedRun({ runIndex, stage, reason }),
        cleanupOk: true,
      }),
      writeReport: (outPath, report) => {
        captured = report;
      },
    });
    assert.equal(result.exitCode, outcome === "failed" ? 1 : 0, stage);
    assert.equal(
      captured.status,
      outcome === "failed" ? "failed" : "skipped",
      stage,
    );
    assert.equal(
      outcome === "failed" ? captured.failureStage : captured.skippedStage,
      stage,
    );
    assert.deepEqual(captured.claims, ALL_FALSE_CLAIMS, stage);
    assert.equal(captured.observation, null, stage);
  }

  const observationMisses = [
    [
      "gtk-init",
      observation => {
        observation.gtk.windowMapped = false;
      },
      /observation\.gtk must record a mapped focused shim context/,
    ],
    [
      "no-engine",
      observation => {
        observation.engine.engineDbusObjectObserved = false;
      },
      /observation\.engine must record a launched D-Bus engine process/,
    ],
    [
      "no-event-delivery",
      observation => {
        observation.keyDelivery.widgetKeyPressEvents = 0;
      },
      /observation\.keyDelivery real event counts mismatch/,
    ],
    [
      "shim-handle-detached",
      observation => {
        observation.shim.detachedContextNull = false;
      },
      /observation\.shim\.detachedContextNull must be true/,
    ],
  ];
  const missedRuns = [];
  for (const [name, mutate, pattern] of observationMisses) {
    let captured = null;
    const result = await runProbe(syntheticOptions(), {
      preflight: () => makePreflight(),
      executeSession: async ({ runIndex }) => {
        const run = makePassedRun({ runIndex });
        mutate(run.observation);
        run.observationChecksum = observationChecksum(run.observation);
        return { run, cleanupOk: true };
      },
      writeReport: (outPath, report) => {
        captured = report;
      },
    });
    assert.equal(result.exitCode, 1, name);
    assert.equal(captured.status, "failed", name);
    assert.equal(captured.failureStage, "validation", name);
    assert.match(captured.reason, pattern, name);
    assert.equal(captured.observation, null, name);
    assert.equal(captured.observationChecksum, null, name);
    assert.deepEqual(captured.claims, ALL_FALSE_CLAIMS, name);
    missedRuns.push({ name, captured });
  }
  assert.equal(missedRuns.length, observationMisses.length);

  let cleanupCaptured = null;
  const cleanupResult = await runProbe(syntheticOptions(), {
    preflight: () => makePreflight(),
    executeSession: async ({ runIndex }) => {
      const run = makePassedRun({ runIndex });
      run.cleanup.tempRootRemoved = false;
      return { run, cleanupOk: false };
    },
    writeReport: (outPath, report) => {
      cleanupCaptured = report;
    },
  });
  assert.equal(cleanupResult.exitCode, 1);
  assert.equal(cleanupCaptured.status, "failed");
  assert.equal(cleanupCaptured.failureStage, "cleanup");
  assert.match(
    cleanupCaptured.reason,
    /deterministic cleanup or process termination failed/,
  );
  assert.deepEqual(cleanupCaptured.claims, ALL_FALSE_CLAIMS);
  assert.equal(cleanupCaptured.observation, null);
});

test("exit, timeout, process scan, and private environment helpers are deterministic", async () => {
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

  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "cshim-ime-scan-"));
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
    tempRoot: "/tmp/cshim-gtk-ibus-private",
    display: ":181",
    inheritedEnv: {
      PATH: "/usr/bin",
      IBUS_ADDRESS: "unix:path=/tmp/user-bus",
      IBUS_SOMETHING: "user-value",
      DBUS_SESSION_BUS_ADDRESS: "unix:path=/tmp/user-dbus",
      DISPLAY: ":0",
      WAYLAND_DISPLAY: "wayland-0",
      GTK_IM_MODULE: "xim",
      GDK_BACKEND: "wayland",
      XMODIFIERS: "@im=fcitx",
      QT_IM_MODULE: "xim",
      IBUS_ENABLE_CTRL_SHIFT_U: "0",
      IBUS_ENABLE_SYNC_MODE: "0",
      NO_AT_BRIDGE: "0",
      LC_ALL: "C",
      LANG: "C",
      XAUTHORITY: "/tmp/user-xauth",
      HOME: "/home/user",
      XDG_CONFIG_HOME: "/home/user/.config",
      XDG_DATA_HOME: "/home/user/.local/share",
      XDG_CACHE_HOME: "/home/user/.cache",
      XDG_RUNTIME_DIR: "/run/user/1000",
      KEEP_ME: "yes",
    },
  });
  assert.equal(env.PATH, "/usr/bin");
  assert.equal(env.KEEP_ME, "yes");
  for (const key of [
    "IBUS_ADDRESS",
    "IBUS_SOMETHING",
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
  assert.equal(env.HOME, "/tmp/cshim-gtk-ibus-private/home");
  assert.equal(env.XDG_CONFIG_HOME, "/tmp/cshim-gtk-ibus-private/config");
  assert.equal(env.XDG_DATA_HOME, "/tmp/cshim-gtk-ibus-private/data");
  assert.equal(env.XDG_CACHE_HOME, "/tmp/cshim-gtk-ibus-private/cache");
  assert.equal(env.XDG_RUNTIME_DIR, "/tmp/cshim-gtk-ibus-private/runtime");
});

test("diagnostics, normalization, display paths, and commands match the bounded observation", () => {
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

  const raw = normalizeObservation({
    platform: "linux",
    extra: "dropped",
    session: { xvfbDisplayConfigured: true },
    versions: { gtkRuntime: "3.24.41" },
    engine: { engineListObserved: "yes", engineProcessLaunched: true },
    gtk: {
      windowGeometry: { x: 7, y: 8 },
      windowMapped: 1,
      windowFocusExitCode: 0,
    },
    shim: {
      handleReturned: 5,
      attachedContextObserved: 1,
      initialState: { status: 0, eventKind: 3, eventKindName: "commit" },
    },
    keyDelivery: {
      widgetKeyPressEvents: 4,
      observedPressKeyvals: ["Control_L"],
    },
    commit: {
      entryAfterCommit: { text: "x", cursor: 2, selection: null },
    },
    entrySnapshots: {
      fixture: { text: "", cursor: 0, selection: null },
    },
  });
  assert.equal("extra" in raw, false);
  assert.equal(raw.session.xvfbDisplayConfigured, true);
  assert.equal(raw.session.isolatedHome, false);
  assert.equal(raw.session.gtkImModuleEnv, "");
  assert.equal(raw.versions.gtkRuntime, "3.24.41");
  assert.equal(raw.versions.cCompiler, "");
  assert.equal(raw.engine.engineListObserved, false);
  assert.equal(raw.engine.engineProcessLaunched, true);
  assert.equal(raw.engine.activeName, "");
  assert.deepEqual(raw.gtk.windowGeometry, {
    x: 7,
    y: 8,
    width: null,
    height: null,
  });
  assert.equal(raw.gtk.windowMapped, false);
  assert.equal(raw.gtk.windowFocusExitCode, 0);
  assert.equal(raw.shim.handleReturned, 5);
  assert.equal(raw.shim.attachedContextObserved, false);
  assert.deepEqual(raw.shim.initialState, {
    status: 0,
    eventKind: 3,
    eventKindName: "commit",
    reason: "",
  });
  assert.equal(raw.keyDelivery.widgetKeyPressEvents, 4);
  assert.deepEqual(raw.keyDelivery.observedPressKeyvals, ["Control_L"]);
  assert.deepEqual(raw.commit.entryAfterCommit, {
    text: "x",
    cursor: 2,
    selection: null,
  });
  assert.deepEqual(raw.commit.entryBeforeCommit, {
    text: "",
    cursor: 0,
    selection: null,
  });
  assert.deepEqual(raw.cancel.entryAfterCancel, {
    text: "é",
    cursor: 1,
    selection: null,
  });
  assert.deepEqual(raw.entrySnapshots.afterCommit, {
    text: "",
    cursor: 0,
    selection: null,
  });

  const defaults = normalizeObservation(undefined);
  assert.equal(defaults.platform, "");
  assert.deepEqual(defaults.commit.entryAfterCommit, {
    text: "é",
    cursor: 1,
    selection: null,
  });
  assert.deepEqual(defaults.keyDelivery.observedPressKeyvals, []);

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
    toDisplayPath(
      path.join(process.cwd(), "artifacts", "ime-linux-c-shim", "x.json"),
    ),
    "artifacts/ime-linux-c-shim/x.json",
  );
  assert.equal(
    toDisplayPath("/tmp/outside-root/x.json"),
    "/tmp/outside-root/x.json",
  );
});

test("build command pins GTK/GLib/Gio pkg-config and strict compiler flags", () => {
  assert.equal(buildDirFor("/tmp/artifacts"), "/tmp/artifacts/build");
  assert.equal(buildDirFor("/tmp/artifacts", "/tmp/custom"), "/tmp/custom");
  assert.equal(
    nativeBinaryPathFor("/tmp/artifacts"),
    "/tmp/artifacts/build/c-shim-probe",
  );
  assert.equal(
    nativeBinaryPathFor("/tmp/artifacts", "/tmp/custom"),
    "/tmp/custom/c-shim-probe",
  );

  const build = buildHelperCommand({
    compiler: "cc",
    buildDir: "/tmp/cshim-build",
    cflags: ["-I/fake/gtk/include", "-I/fake/glib/include"],
    libs: ["-lgtk-3", "-lgobject-2.0"],
  });
  assert.equal(build.compiler, "cc");
  assert.equal(build.binaryPath, "/tmp/cshim-build/c-shim-probe");
  for (const token of [
    "-std=gnu11",
    "-O2",
    "-Wall",
    "-Wextra",
    "-Werror",
    "moui_sun_renderer/input/ime/host_engine/native",
    "moui_sun_renderer/input/ime/linux/native",
    "moui_sun_renderer/input/ime/host_engine/native/ime_engine.c",
    "moui_sun_renderer/input/ime/linux/native/linux_ime.c",
    NATIVE_HELPER_PATH,
    "-lm",
    "-pthread",
    "-o",
    build.binaryPath,
  ]) {
    assert.ok(build.args.includes(token), token);
  }
  assert.ok(build.args.includes("-I/fake/gtk/include"));
  assert.ok(build.args.includes("-lgtk-3"));

  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "cshim-build-test-"));
  try {
    const fakeBin = path.join(tempRoot, "bin");
    const buildDir = path.join(tempRoot, "build");
    fs.mkdirSync(fakeBin, { recursive: true });
    const pkgLog = path.join(tempRoot, "pkg-config.log");
    const compilerLog = path.join(tempRoot, "compiler.log");
    const pkgConfigPath = path.join(fakeBin, "pkg-config");
    const compilerPath = path.join(fakeBin, "cc");
    fs.writeFileSync(
      pkgConfigPath,
      [
        "#!/bin/sh",
        'printf "%s\\n" "$*" >> "$PKGCONFIG_LOG"',
        'case "$1" in',
        "  --cflags) printf '%s\\n' '-I/fake/gtk/include -I/fake/glib/include -I/fake/gio/include' ;;",
        "  --libs) printf '%s\\n' '-L/fake/lib -lgtk-3 -lgobject-2.0 -lgio-2.0' ;;",
        "esac",
        "",
      ].join("\n"),
      { mode: 0o755 },
    );
    fs.writeFileSync(
      compilerPath,
      [
        "#!/bin/sh",
        'printf "%s\\n" "$@" >> "$COMPILER_LOG"',
        'out=""',
        'prev=""',
        'for arg in "$@"; do',
        '  if [ "$prev" = "-o" ]; then out="$arg"; fi',
        '  prev="$arg"',
        "done",
        'printf \'#!/bin/sh\\nexit 0\\n\' > "$out"',
        '/bin/chmod +x "$out"',
        "",
      ].join("\n"),
      { mode: 0o755 },
    );
    const pathWithFakes = `${fakeBin}${path.delimiter}/usr/bin${path.delimiter}/bin`;
    const env = {
      PATH: pathWithFakes,
      PKGCONFIG_LOG: pkgLog,
      COMPILER_LOG: compilerLog,
    };
    const logPath = path.join(buildDir, "helper-build.log");
    const result = defaultBuildHelper({
      compiler: compilerPath,
      buildDir,
      logPath,
      env,
    });
    assert.equal(result.ok, true);
    assert.equal(result.exitCode, 0);
    assert.equal(result.binaryPath, path.join(buildDir, "c-shim-probe"));
    assert.ok(fs.existsSync(result.binaryPath));
    fs.accessSync(result.binaryPath, fs.constants.X_OK);
    assert.match(result.detail, /-Wall -Wextra -Werror/);

    const pkgLines = fs
      .readFileSync(pkgLog, "utf8")
      .trim()
      .split("\n");
    assert.deepEqual(pkgLines, [
      "--cflags gtk+-3.0 glib-2.0 gio-2.0",
      "--libs gtk+-3.0 glib-2.0 gio-2.0",
    ]);
    const compilerArgs = fs
      .readFileSync(compilerLog, "utf8")
      .trim()
      .split("\n");
    for (const token of [
      "-std=gnu11",
      "-O2",
      "-Wall",
      "-Wextra",
      "-Werror",
      "-I/fake/gtk/include",
      "-I/fake/glib/include",
      "-I/fake/gio/include",
      "-L/fake/lib",
      "-lgtk-3",
      "-lgobject-2.0",
      "-lgio-2.0",
      "moui_sun_renderer/input/ime/host_engine/native/ime_engine.c",
      "moui_sun_renderer/input/ime/linux/native/linux_ime.c",
      NATIVE_HELPER_PATH,
      "-lm",
      "-pthread",
      "-o",
    ]) {
      assert.ok(compilerArgs.includes(token), token);
    }
    const buildLog = fs.readFileSync(logPath, "utf8");
    assert.match(buildLog, /exitCode: 0/);
    assert.match(buildLog, /-Wall -Wextra -Werror/);
    assert.match(buildLog, /gtk\+-3\.0/);
    assert.match(buildLog, /glib-2\.0/);
    assert.match(buildLog, /gio-2\.0/);

    const badBin = path.join(tempRoot, "bad-bin");
    fs.mkdirSync(badBin, { recursive: true });
    const badPkgPath = path.join(badBin, "pkg-config");
    fs.writeFileSync(
      badPkgPath,
      [
        "#!/bin/sh",
        'printf "%s\\n" "$*" >> "$PKGCONFIG_LOG"',
        "printf '%s\\n' 'fake pkg-config unavailable' >&2",
        "exit 2",
        "",
      ].join("\n"),
      { mode: 0o755 },
    );
    const failedBuildDir = path.join(tempRoot, "failed-build");
    const failedLogPath = path.join(failedBuildDir, "helper-build.log");
    const pkgFailure = defaultBuildHelper({
      compiler: compilerPath,
      buildDir: failedBuildDir,
      logPath: failedLogPath,
      env: {
        PATH: `${badBin}${path.delimiter}/usr/bin${path.delimiter}/bin`,
        PKGCONFIG_LOG: pkgLog,
        COMPILER_LOG: compilerLog,
      },
    });
    assert.equal(pkgFailure.ok, false);
    assert.match(pkgFailure.detail, /pkg-config flags failed: fake pkg-config unavailable/);
    assert.equal(
      fs.existsSync(path.join(failedBuildDir, "c-shim-probe")),
      false,
    );
    assert.match(
      fs.readFileSync(failedLogPath, "utf8"),
      /pkg-config flags failed: fake pkg-config unavailable/,
    );

    const badCompilerPath = path.join(tempRoot, "bad-compiler");
    fs.writeFileSync(
      badCompilerPath,
      [
        "#!/bin/sh",
        'printf "%s\\n" "$@" >> "$COMPILER_LOG"',
        "printf '%s\\n' 'fake compile error' >&2",
        "exit 1",
        "",
      ].join("\n"),
      { mode: 0o755 },
    );
    const compileFailureDir = path.join(tempRoot, "compile-failure");
    const compileFailLog = path.join(compileFailureDir, "helper-build.log");
    const compileFailure = defaultBuildHelper({
      compiler: badCompilerPath,
      buildDir: compileFailureDir,
      logPath: compileFailLog,
      env,
    });
    assert.equal(compileFailure.ok, false);
    assert.match(compileFailure.detail, /fake compile error/);
    assert.equal(
      fs.existsSync(path.join(compileFailureDir, "c-shim-probe")),
      false,
    );
    assert.match(
      fs.readFileSync(compileFailLog, "utf8"),
      /exitCode: 1/,
    );
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});
