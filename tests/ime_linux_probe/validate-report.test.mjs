import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  CHECKSUM_ALGORITHM,
  EVIDENCE_BOUNDARY,
  observationChecksum,
} from "../../scripts/ime-linux/report-schema.mjs";
import {
  exitCodeForReport,
  validateIbusCompositionReport,
  validateReportFile,
  validateReportObject,
} from "../../scripts/ime-linux/validate-report.mjs";
import {
  makeFailedRun,
  makeObservation,
  makePassedReport,
  makePassedRun,
  makePreflightSkipReport,
  makeRuntimeSkipReport,
  makeSkippedRun,
} from "./composition-fixture.mjs";

const clone = value => structuredClone(value);

function recomputeReportChecksums(report) {
  const checksum = observationChecksum(report.observation);
  report.observationChecksum = checksum;
  for (const run of report.runs) {
    run.observation = clone(report.observation);
    run.observationChecksum = checksum;
  }
  return report;
}

function mutateObservation(report, mutate) {
  const observation = clone(report.observation);
  mutate(observation);
  report.observation = observation;
  return recomputeReportChecksums(report);
}

function assertInvalid(report, pattern) {
  assert.throws(
    () => validateReportObject(report),
    error => {
      assert.match(error.message, pattern);
      return true;
    },
  );
}

test("pins the exact bounded evidence boundary", () => {
  assert.equal(
    EVIDENCE_BOUNDARY,
    "xvfb-private-dbus-gtk-ibus-real-engine-composition-not-physical-desktop-not-candidate-ui-not-full-ime-parity",
  );
  const wrongBoundary = makePassedReport();
  wrongBoundary.evidenceBoundary = "physical-desktop-L3";
  assertInvalid(wrongBoundary, /evidenceBoundary must be exactly/);

  const shortened = makePassedReport();
  shortened.evidenceBoundary =
    "xvfb-private-dbus-gtk-ibus-real-engine-composition";
  assertInvalid(shortened, /evidenceBoundary must be exactly/);
});

test("accepts passed reports with real engine, preedit, commit, cancel, and identical repeats", () => {
  const report = makePassedReport();
  assert.deepEqual(validateIbusCompositionReport(report), report);
  assert.equal(report.status, "passed");
  assert.equal(report.observationChecksum, observationChecksum(report.observation));
  assert.equal(report.checksumAlgorithm, CHECKSUM_ALGORITHM);
  assert.equal(report.runs.length, 2);
  assert.equal(report.runs[0].observationChecksum, report.runs[1].observationChecksum);
  assert.equal(validateReportObject(clone(report)).status, "passed");
  assert.equal(exitCodeForReport(report), 0);

  const differingEphemeral = makePassedReport({
    runs: [
      makePassedRun({
        runIndex: 1,
        display: ":181",
        xvfbPid: 930101,
        daemonPid: 930102,
        enginePid: 930103,
        tempRoot: "/tmp/moui-gtk-ibus-first",
      }),
      makePassedRun({
        runIndex: 2,
        display: ":182",
        xvfbPid: 940101,
        daemonPid: 940102,
        enginePid: 940103,
        tempRoot: "/tmp/moui-gtk-ibus-second",
      }),
    ],
    generatedAt: "2026-12-30T00:00:05.000Z",
  });
  assert.equal(validateReportObject(differingEphemeral).status, "passed");
  assert.equal(
    differingEphemeral.observationChecksum,
    "8d53c3246b76d6159c10d890b76b54c9c28cab923c41f6979949376ff9746ee7",
  );
});

test("rejects missing or fabricated real engine identity and D-Bus evidence", () => {
  const missingEngine = makePassedReport();
  delete missingEngine.observation.engine.activeName;
  recomputeReportChecksums(missingEngine);
  assertInvalid(missingEngine, /observation\.engine is missing fields: activeName/);

  const wrongEngine = mutateObservation(makePassedReport(), observation => {
    observation.engine.requestedName = "libpinyin";
    observation.engine.activeName = "libpinyin";
  });
  assertInvalid(wrongEngine, /active engine xkb:us::eng/);

  const wrongComponent = mutateObservation(makePassedReport(), observation => {
    observation.engine.componentName = "org.freedesktop.IBus.Fake";
  });
  assertInvalid(wrongComponent, /componentName must be org\.freedesktop\.IBus\.Simple/);

  const notLaunched = mutateObservation(makePassedReport(), observation => {
    observation.engine.engineProcessLaunched = false;
    observation.engine.engineDbusObjectObserved = false;
    observation.engine.engineSignalInterface = "org.freedesktop.IBus.Fake";
    observation.engine.engineObjectPrefix = "/fake/engine/";
  });
  assertInvalid(notLaunched, /engineProcessLaunched must be true/);
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.engine.engineDbusObjectObserved = false;
    }),
    /engineDbusObjectObserved must be true/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.engine.engineProcessExe = "/bin/true";
    }),
    /installed \/usr\/libexec\/ibus-engine-simple executable/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.engine.engineSignalInterface = "org.freedesktop.IBus.Fake";
    }),
    /real engine D-Bus interface/,
  );

  const missingEngineProcess = makePassedReport();
  missingEngineProcess.runs[0].runtime.enginePids = [];
  missingEngineProcess.runs[0].runtime.engineProcessExe = "";
  assertInvalid(missingEngineProcess, /runs\[0\]\.runtime.enginePids must record a real engine process/);
});

test("rejects missing GTK3 IM-context and focused X11 entry evidence", () => {
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.gtk.imModuleProperty = "";
    }),
    /record the ibus IM module property/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.gtk.imModuleFile = "/usr/lib/gtk-3.0/gtk-im-context-fake.so";
    }),
    /im-ibus\.so/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.gtk.windowFocusExitCode = 1;
      observation.gtk.entryFocusGained = false;
    }),
    /windowFocusExitCode must be 0/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.gtk.x11WindowIdObserved = false;
    }),
    /focused X11 GTK entry/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.gtk.imContextEvidence = "gtk-entry-focused-without-ibus-pre-edit";
    }),
    /GTK IM-context evidence/,
  );
});

test("rejects missing preedit update sequences and fabricated preedit state", () => {
  const missingPreedit = mutateObservation(makePassedReport(), observation => {
    delete observation.commit.preeditUpdates;
  });
  assertInvalid(missingPreedit, /observation\.commit is missing fields: preeditUpdates/);

  const truncated = mutateObservation(makePassedReport(), observation => {
    observation.commit.preeditUpdates.pop();
  });
  assertInvalid(truncated, /observation\.commit\.preeditUpdates must match the pinned observed value/);

  const wrongCursor = mutateObservation(makePassedReport(), observation => {
    observation.commit.preeditUpdates[0].cursor = 0;
  });
  assertInvalid(wrongCursor, /observation\.commit\.preeditUpdates must match/);

  const invisible = mutateObservation(makePassedReport(), observation => {
    observation.commit.preeditUpdates[1].visible = false;
  });
  assertInvalid(invisible, /observation\.commit\.preeditUpdates must match/);

  const notVisibleBeforeCommit = mutateObservation(makePassedReport(), observation => {
    observation.commit.preeditVisibleBeforeCommit = false;
  });
  assertInvalid(notVisibleBeforeCommit, /preeditVisibleBeforeCommit must be true/);

  const noHide = mutateObservation(makePassedReport(), observation => {
    observation.commit.hidePreeditEvents = 0;
    observation.commit.preeditHiddenAfterCommit = false;
  });
  assertInvalid(noHide, /real preedit hide after commit/);
});

test("rejects partial, fabricated, or unchanged commit observations", () => {
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.commit.commitEvents = [];
    }),
    /observation\.commit\.commitEvents must match the pinned observed value/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.commit.commitEvents[0].text = "u00e9";
      observation.commit.committedText = "u00e9";
    }),
    /observation\.commit\.commitEvents must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.commit.entryAfterCommit = { text: "", cursor: 0, selection: null };
      observation.commit.entryTextChanged = false;
    }),
    /entryAfterCommit must match the pinned observed value/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.commit.entryAfterCommit = { text: "é", cursor: 2, selection: [0, 1] };
      observation.commit.entryTextChanged = false;
    }),
    /entryAfterCommit must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.commit.entryTextChanged = false;
    }),
    /entry text changing to é/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.entrySnapshots.afterCommit = { text: "", cursor: 0, selection: null };
    }),
    /observation\.entrySnapshots must match the pinned observed value/,
  );
});

test("rejects missing or fabricated cancel/reset observations", () => {
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      delete observation.cancel.preeditUpdates;
    }),
    /observation\.cancel is missing fields: preeditUpdates/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.cancel.preeditUpdates.pop();
    }),
    /observation\.cancel\.preeditUpdates must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.cancel.hidePreeditEvents = 0;
      observation.cancel.preeditCleared = false;
    }),
    /real preedit hide\/reset/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.cancel.commitEvents = [{ text: "A", segments: [] }];
      observation.cancel.noCommitOnCancel = false;
    }),
    /observation\.cancel\.commitEvents must match the pinned observed value/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.cancel.noCommitOnCancel = false;
    }),
    /noCommitOnCancel must be true/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.cancel.entryAfterCancel = { text: "éA", cursor: 2, selection: null };
      observation.cancel.entryTextUnchanged = false;
    }),
    /entryAfterCancel must match the pinned observed value/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.cancel.entryTextUnchanged = false;
    }),
    /entryTextUnchanged must be true/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.entrySnapshots.afterCancel = { text: "", cursor: 0, selection: null };
      observation.entrySnapshots.midCancelPreedit = { text: "é", cursor: 1, selection: null };
    }),
    /observation\.entrySnapshots must match/,
  );
});

test("rejects altered input sequence, fake xdotool commands, and non-private session environment", () => {
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.inputSequence.commit.hexDigits = ["0", "0", "4", "1"];
    }),
    /observation\.inputSequence must match/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.session.privateDbusSessionConfigured = false;
    }),
    /privateDbusSessionConfigured must be true/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.session.gtkImModuleEnv = "xim";
    }),
    /gtkImModuleEnv must be "ibus"/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.session.xmodifiers = "@im=fcitx";
    }),
    /xmodifiers must be "@im=ibus"/,
  );
  assertInvalid(
    mutateObservation(makePassedReport(), observation => {
      observation.session.ibusEnableSyncMode = "0";
    }),
    /ibusEnableSyncMode must be "1"/,
  );

  const wrongCommand = makePassedReport();
  wrongCommand.runs[0].inputCommands[11].args[
    wrongCommand.runs[0].inputCommands[11].args.length - 1
  ] = "Enter";
  assertInvalid(wrongCommand, /record the real xdotool key invocation for Escape/);

  const missingClearmodifiers = makePassedReport();
  missingClearmodifiers.runs[0].inputCommands[0].args =
    ["key", "--delay", "120", "ctrl+shift+u"];
  assertInvalid(missingClearmodifiers, /chord command must include --clearmodifiers/);

  const nonzeroExit = makePassedReport();
  nonzeroExit.runs[0].inputCommands[3].exitCode = 1;
  assertInvalid(nonzeroExit, /inputCommands\[3\]\.exitCode must be 0/);

  const truncatedCommands = makePassedReport();
  truncatedCommands.runs[0].inputCommands.pop();
  assertInvalid(
    truncatedCommands,
    /inputCommands must contain exactly 12 xdotool commands/,
  );
});

test("rejects missing private bus, helper, runtime, and cleanup evidence", () => {
  const noCommand = makePassedReport();
  noCommand.runs[0].session.dbusRunSessionCommand = ["python3", "fake.py"];
  assertInvalid(noCommand, /dbus-run-session helper invocation/);

  const publicBus = makePassedReport();
  publicBus.runs[0].session.dbusSessionAddress = "tcp:host=example.com";
  assertInvalid(publicBus, /private unix bus address/);

  const helperExit = makePassedReport();
  helperExit.runs[0].session.helperExitCode = 1;
  helperExit.runs[0].cleanup.helperExitCode = 1;
  assertInvalid(
    helperExit,
    /session helper must exit 0 without timeout or signal/,
  );

  const helperTimeout = makePassedReport();
  helperTimeout.runs[0].cleanup.helperTimedOut = true;
  assertInvalid(helperTimeout, /cleanup helper must exit cleanly/);

  const missingRuntime = makePassedReport();
  missingRuntime.runs[0].runtime.ibusAddress = "";
  missingRuntime.runs[0].runtime.daemonPid = 0;
  missingRuntime.runs[0].runtime.tempRootRemoved = false;
  assertInvalid(missingRuntime, /runtime\.ibusAddress must be the private IBus unix address/);

  const missingRunnerLogs = makePassedReport();
  missingRunnerLogs.runs[0].runtime.logs = ["artifacts/ime-linux/helper.log"];
  assertInvalid(missingRunnerLogs, /runtime\.logs must record session logs/);

  const notRemoved = makePassedReport();
  notRemoved.runs[0].runtime.tempRootRemoved = false;
  assertInvalid(notRemoved, /removed private temp root/);

  const missingWindow = makePassedReport();
  missingWindow.runs[0].runtime.x11WindowId = null;
  assertInvalid(missingWindow, /runtime\.x11WindowId must be a positive integer/);
});

test("rejects incomplete cleanup, leaked processes, and short evidence logs", () => {
  const leaked = makePassedReport();
  leaked.runs[0].cleanup.leakedProcesses = ["pid=910103 cmd=ibus-engine-simple"];
  assertInvalid(leaked, /must not record leaked processes/);

  const stillRunning = makePassedReport();
  stillRunning.runs[0].cleanup.daemonStopped = false;
  assertInvalid(stillRunning, /cleanup\.daemonStopped must be true/);

  const notCleaned = makePassedReport();
  notCleaned.cleanup.allSessionsCleaned = false;
  assertInvalid(notCleaned, /cleanup\.allSessionsCleaned must be true/);

  const wrongSessionCount = makePassedReport();
  wrongSessionCount.cleanup.sessionsAttempted = 1;
  assertInvalid(wrongSessionCount, /cleanup\.sessionsAttempted must be 2/);

  const missingStage = makePassedReport();
  missingStage.cleanup.stages = ["xvfb", "ibus-daemon", "ibus-engine-simple"];
  assertInvalid(missingStage, /cleanup\.stages must cover every started resource/);

  const shortLogs = makePassedReport();
  shortLogs.logs = ["artifacts/ime-linux/run-1-fixture/helper.log"];
  assertInvalid(shortLogs, /passed report must record logs for both sessions/);
});

test("rejects tampered checksums and non-repeat-identical runs", () => {
  const badChecksum = makePassedReport();
  badChecksum.observationChecksum = "0".repeat(64);
  assertInvalid(badChecksum, /observationChecksum must match every normalized observation/);

  const badRunChecksum = makePassedReport();
  badRunChecksum.runs[1].observationChecksum = "1".repeat(64);
  assertInvalid(
    badRunChecksum,
    /runs\[1\]\.observationChecksum does not match normalized observation fields/,
  );

  const alteredSecond = makePassedReport();
  alteredSecond.runs[1].observation.commit.entryAfterCommit = {
    text: "e",
    cursor: 1,
    selection: null,
  };
  alteredSecond.runs[1].observationChecksum = observationChecksum(
    alteredSecond.runs[1].observation,
  );
  assertInvalid(
    alteredSecond,
    /runs\[1\]: observation\.commit\.entryAfterCommit must match the pinned observed value/,
  );

  const duplicateFirst = makePassedReport();
  duplicateFirst.runs[1].observation = clone(duplicateFirst.runs[0].observation);
  duplicateFirst.runs[1].observationChecksum = "2".repeat(64);
  assertInvalid(
    duplicateFirst,
    /runs\[1\]\.observationChecksum does not match normalized observation fields/,
  );

  const falseRepeat = makePassedReport();
  falseRepeat.repeat.identical = false;
  falseRepeat.repeat.observationFieldsIdentical = false;
  falseRepeat.repeat.checksumIdentical = false;
  assertInvalid(falseRepeat, /passed report requires two repeat-identical runs/);

  const oneRepeat = makePassedReport({
    runs: [makePassedRun({ runIndex: 1 })],
    repeatCount: 1,
  });
  oneRepeat.repeat = {
    ...oneRepeat.repeat,
    requestedCount: 1,
    attemptedRuns: 1,
    passedRuns: 1,
    identical: false,
    observationFieldsIdentical: false,
    checksumIdentical: false,
  };
  assertInvalid(oneRepeat, /passed report must request two repeat sessions/);
});

test("rejects any candidate-window UI, physical-desktop, full-parity, timing, or superiority promotion", () => {
  for (const claim of [
    "candidateWindowUiObserved",
    "physicalDesktopL3Observed",
    "fullImeParityObserved",
    "fullCrossPlatformParity",
    "externalMacosSessionObserved",
    "windowsImeSessionObserved",
    "mobileInputParityObserved",
    "timingClaimObserved",
    "gatePassClaimed",
    "superiorityClaimObserved",
  ]) {
    const promoted = makePassedReport();
    promoted.claims[claim] = true;
    assertInvalid(promoted, /claims must match the pinned observed value/);
  }

  const fabricatedClaim = makePassedReport();
  delete fabricatedClaim.claims.imeCompositionObserved;
  assertInvalid(fabricatedClaim, /claims is missing fields: imeCompositionObserved/);

  const extraClaim = makePassedReport();
  extraClaim.claims.candidateWindowRendered = true;
  assertInvalid(extraClaim, /claims has unexpected fields: candidateWindowRendered/);
});

test("rejects mixed, failed, or otherwise invalid passed-report run sets", () => {
  const mixed = makePassedReport();
  mixed.runs = [
    makePassedRun({ runIndex: 1 }),
    {
      ...makePassedRun({ runIndex: 2 }),
      status: "skipped",
      stage: "engine-activation",
      reason: "SKIP: engine activation unavailable",
      observation: null,
      observationChecksum: null,
    },
  ];
  assertInvalid(mixed, /runs\[1\]\.status must be passed/);

  const failedRun = makePassedReport();
  failedRun.runs[0] = makeFailedRun({
    runIndex: 1,
    stage: "commit",
    reason: "commit failed",
  });
  assertInvalid(failedRun, /runs\[0\]\.status must be passed/);
});

test("accepts explicit preflight SKIP reports and rejects promoted SKIP claims", () => {
  const report = makePreflightSkipReport();
  assert.deepEqual(validateReportObject(report), report);
  assert.equal(report.status, "skipped");
  assert.equal(report.observation, null);
  assert.equal(report.observationChecksum, null);
  assert.equal(report.runs.length, 0);
  assert.equal(report.cleanup.sessionsAttempted, 0);
  assert.equal(exitCodeForReport(report), 0);
  assert.match(report.reason, /^SKIP: gi-gtk-3\.0 unavailable: /);

  const promoted = clone(report);
  promoted.claims.imeCompositionObserved = true;
  assertInvalid(promoted, /claims must match the pinned observed value/);

  const partialObservation = clone(report);
  partialObservation.observation = makeObservation();
  partialObservation.observationChecksum = observationChecksum(
    partialObservation.observation,
  );
  assertInvalid(partialObservation, /skipped report must not carry an observation checksum/);

  const missingPrefix = clone(report);
  missingPrefix.reason = "gi-gtk-3.0 unavailable in fixture";
  assertInvalid(missingPrefix, /explicit SKIP: reason/);

  const unknownStage = clone(report);
  unknownStage.skippedStage = "made-up-stage";
  unknownStage.preflight.skippedStage = "made-up-stage";
  unknownStage.preflight.stages[2].status = "unavailable";
  unknownStage.reason = "SKIP: made-up-stage unavailable";
  unknownStage.preflight.reason = unknownStage.reason;
  assertInvalid(
    unknownStage,
    /skipped preflight must identify an unavailable stage and SKIP: reason/,
  );

  const unknownRuntimeStage = makeRuntimeSkipReport();
  unknownRuntimeStage.skippedStage = "made-up-stage";
  assertInvalid(unknownRuntimeStage, /known fail-closed stage/);

  const claimedRepeat = clone(report);
  claimedRepeat.repeat.identical = true;
  assertInvalid(
    claimedRepeat,
    /skipped report must not claim repeat-identical passed evidence/,
  );

  const attemptedSession = clone(report);
  attemptedSession.runs = [makeSkippedRun({ runIndex: 1, stage: "gi-gtk-3.0" })];
  assertInvalid(
    attemptedSession,
    /preflight SKIP report must not claim attempted sessions/,
  );
});

test("accepts explicit runtime SKIP reports with cleanup and pins their boundary", () => {
  const report = makeRuntimeSkipReport({
    stage: "ibus-dbus-observer",
    reason: "SKIP: could not observe IBus engine D-Bus signals in fixture",
  });
  assert.deepEqual(validateReportObject(report), report);
  assert.equal(report.status, "skipped");
  assert.equal(report.runs.length, 1);
  assert.equal(report.runs[0].stage, "ibus-dbus-observer");
  assert.equal(report.runs[0].observation, null);
  assert.equal(report.cleanup.sessionsAttempted, 1);
  assert.ok(report.cleanup.stages.includes("ibus-daemon"));
  assert.ok(report.cleanup.stages.includes("temp-root"));

  const wrongStage = clone(report);
  wrongStage.skippedStage = "engine-activation";
  assertInvalid(wrongStage, /runtime SKIP report must match a skipped session stage/);

  const mismatchReason = clone(report);
  mismatchReason.reason = "SKIP: different reason";
  assertInvalid(mismatchReason, /runtime skippedStage and reason must match the first skipped run/);

  const noCleanupStages = clone(report);
  noCleanupStages.cleanup.stages = [];
  assertInvalid(noCleanupStages, /must record cleanup stages/);

  const leaked = clone(report);
  leaked.runs[0].cleanup.leakedProcesses = ["pid=910102 cmd=ibus-daemon"];
  assertInvalid(leaked, /skipped runs\[0\]\.cleanup must record no leaked processes/);

  const mixed = clone(report);
  mixed.runs = [
    makePassedRun({ runIndex: 1 }),
    makeSkippedRun({ runIndex: 2, stage: report.skippedStage, reason: report.reason }),
  ];
  assertInvalid(mixed, /skipped report must not contain passed or failed runs/);
});

test("rejects failed reports outright with their failure reason", () => {
  const report = makePreflightSkipReport();
  report.status = "failed";
  report.reason = "engine activation exited 1";
  report.skippedStage = null;
  report.failureStage = "engine-activation";
  report.claims = { ...report.claims };
  report.repeat = {
    ...report.repeat,
    attemptedRuns: 1,
    passedRuns: 0,
  };
  report.runs = [makeFailedRun({ runIndex: 1 })];
  report.cleanup = {
    sessionsAttempted: 1,
    allSessionsCleaned: true,
    leakedProcesses: [],
    stages: ["temp-root"],
  };
  assert.throws(
    () => validateIbusCompositionReport(report),
    /Linux GTK\/IBus composition probe failed: engine activation exited 1/,
  );
  assert.equal(exitCodeForReport(report), 1);
});

test("validateReportFile reads JSON, rejects malformed or missing reports, and validates evidence files", () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "moui-ime-linux-test-"));
  try {
    const report = makePassedReport();
    const validPath = path.join(temp, "report.json");
    fs.writeFileSync(validPath, JSON.stringify(report));
    assert.equal(validateReportFile(validPath).status, "passed");

    const malformedPath = path.join(temp, "malformed.json");
    fs.writeFileSync(malformedPath, "{");
    assert.throws(() => validateReportFile(malformedPath), /malformed JSON/);
    assert.throws(
      () => validateReportFile(path.join(temp, "missing.json")),
      /report file is missing/,
    );
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }

  for (const name of ["2026-12-30-run1.json", "2026-12-30-run2.json"]) {
    const evidence = JSON.parse(
      fs.readFileSync(
        new URL(`./evidence/${name}`, import.meta.url),
        "utf8",
      ),
    );
    const validated = validateIbusCompositionReport(evidence, name);
    assert.equal(validated.status, "passed");
    assert.equal(
      validated.observationChecksum,
      "8d53c3246b76d6159c10d890b76b54c9c28cab923c41f6979949376ff9746ee7",
    );
    assert.equal(validated.evidenceBoundary, EVIDENCE_BOUNDARY);
    assert.equal(validated.claims.imeCompositionObserved, true);
    assert.equal(validated.claims.candidateWindowUiObserved, false);
    assert.equal(validated.claims.physicalDesktopL3Observed, false);
    assert.equal(validated.claims.fullImeParityObserved, false);
  }
});
