import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  ALL_FALSE_CLAIMS,
  ALL_SKIP_STAGES,
  COMPOSITION_STRING,
  EXTERNAL_UNAVAILABLE_SKIP_REASON,
  MOUI_IME_ANCHOR_ABSENT,
  MOUI_IME_INVALID_PLATFORM_EVENT,
  MOUI_IME_OK,
  MOUI_IME_UNAVAILABLE,
  PROBE_SKIP_STAGES,
  SHIM_INVALID_DISPATCH_REASON,
  SHIM_INVALID_RAW_REASON,
  TSF_ONLY_COMPOSITION_SKIP_REASON,
  observationChecksum,
} from "../../scripts/ime-windows/report-schema.mjs";
import {
  exitCodeForReport,
  validateBuildReportFile,
  validateBuildReportObject,
  validateNativeReportFile,
  validateNativeReportObject,
  validateReportFile,
  validateReportObject,
} from "../../scripts/ime-windows/validate-report.mjs";
import {
  makeBuildReport,
  makeEnvironment,
  makeNativeReport,
  makeObservation,
  makePassedReport,
  makeSkippedEvidenceRun,
  makeSkippedReport,
  makeTsfOnlyObservation,
  makeTsfOnlySkippedReport,
} from "./windows-probe-fixture.mjs";

const validatorPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../scripts/ime-windows/validate-report.mjs",
);

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "moui-windows-ime-validator-"));
}

function writeJson(dir, name, value) {
  const file = path.join(dir, name);
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  return file;
}

test("valid passed report with cursor absent or reported is accepted", () => {
  const report = makePassedReport();
  assert.equal(validateReportObject(report).status, "passed");
  assert.equal(report.observationChecksum, observationChecksum(report.observation));
  assert.equal(exitCodeForReport(report), 0);

  const cursorReported = makePassedReport({
    observation: makeObservation({ cursorReported: true }),
  });
  assert.equal(validateReportObject(cursorReported).status, "passed");
  assert.equal(
    cursorReported.observation.himc.osCursorPosition,
    1,
  );
  const noCursor = makePassedReport({
    observation: makeObservation({ cursorReported: false }),
  });
  assert.equal(validateReportObject(noCursor).observation.himc.osCursorPosition, null);
});

test("cancel return is observed honestly and empty-set read-back proves reset", () => {
  const cancelFalseButCleared = makePassedReport({
    observation: makeObservation({
      apply: observation => {
        observation.himc.cancelNotifyReturn = false;
      },
    }),
  });
  assert.equal(
    validateReportObject(cancelFalseButCleared).observation.himc.cancelNotifyReturn,
    false,
  );

  const cancelLeftComposition = makePassedReport({
    observation: makeObservation({
      apply: observation => {
        observation.himc.cancelNotifyReturn = false;
        observation.himc.compositionAfterCancelEmpty = false;
        observation.himc.compositionAfterCancelUtf16UnitCount = 1;
        observation.himc.emptyCompositionSetReturn = true;
        observation.himc.compositionAfterEmptySetEmpty = true;
      },
    }),
  });
  assert.equal(validateReportObject(cancelLeftComposition).status, "passed");
});

test("valid external present-but-SKIP observation keeps skipped status", () => {
  const observation = makeObservation({ externalPresent: true });
  const report = makePassedReport({ observation });
  const validated = validateReportObject(report);
  assert.equal(validated.observation.externalSession.status, "skipped");
  assert.match(
    validated.observation.externalSession.reason,
    /^SKIP: external Windows IME\/TSF input-method session is present/,
  );
  assert.equal(validated.observation.externalSession.tsfSessionObserved, false);
});

test("passed observation requires layout 00000411 and real IME presence", () => {
  const baseline = validateReportObject(makePassedReport());
  assert.equal(baseline.status, "passed");
  assert.equal(
    baseline.observation.externalSession.currentKeyboardLayoutKlid,
    "00000411",
  );
  assert.equal(
    baseline.observation.externalSession.currentKeyboardLayoutIsIme,
    true,
  );
  assert.equal(
    baseline.observation.externalSession.currentKeyboardLayoutImeFileName,
    "imjp32.dll",
  );

  const unavailable = makePassedReport({
    observation: makeObservation({ externalPresent: false }),
  });
  const unavailableExternal = unavailable.observation.externalSession;
  assert.equal(unavailableExternal.reason, EXTERNAL_UNAVAILABLE_SKIP_REASON);
  assert.equal(unavailableExternal.loadedKeyboardLayoutCount, 2);
  assert.equal(unavailableExternal.loadedImeLayoutCount, 0);
  assert.equal(unavailableExternal.currentKeyboardLayoutKlid, "00000411");
  assert.equal(unavailableExternal.currentKeyboardLayoutIsIme, true);
  assert.equal(unavailableExternal.currentKeyboardLayoutImeFileName, "");
  assert.equal(unavailableExternal.activeInputProcessorProfileCount, 0);
  assert.throws(
    () => validateReportObject(unavailable),
    /requires a real IME file name or an active TSF input-processor profile for layout 00000411; ImmIsIME alone is insufficient/,
  );

  const wrongCurrent = makePassedReport();
  const wrongExternal = wrongCurrent.observation.externalSession;
  const current0409 = wrongExternal.loadedLayouts.find(
    layout => layout.languageIdHex === "0409",
  );
  const layout0411 = wrongExternal.loadedLayouts.find(
    layout => layout.languageIdHex === "0411",
  );
  current0409.isCurrent = true;
  layout0411.isCurrent = false;
  wrongExternal.currentKeyboardLayoutKlid = "00000409";
  wrongExternal.currentKeyboardLayoutIsIme = current0409.isIme;
  wrongExternal.currentKeyboardLayoutImeFileName = current0409.imeFileName;
  assert.throws(
    () => validateReportObject(wrongCurrent),
    /must record the composition-capable Microsoft Japanese IME layout 00000411 as current/,
  );

  const rawImmIsImeFalse = makePassedReport();
  const rawExternal = rawImmIsImeFalse.observation.externalSession;
  rawExternal.currentKeyboardLayoutIsIme = false;
  rawExternal.loadedLayouts.find(layout => layout.isCurrent).isIme = false;
  assert.throws(
    () => validateReportObject(rawImmIsImeFalse),
    /must record the composition-capable Microsoft Japanese IME layout 00000411 as current/,
  );
});

test("passed observation accepts active TSF profile or IMM32 filename as real presence", () => {
  const activeTsfOnly = makePassedReport({
    observation: makeObservation({
      apply: observation => {
        const external = observation.externalSession;
        external.loadedLayouts.find(layout => layout.languageIdHex === "0411").imeFileName =
          "";
        external.currentKeyboardLayoutImeFileName = "";
        external.loadedImeLayoutCount = 0;
      },
    }),
  });
  assert.equal(
    activeTsfOnly.observation.externalSession.activeInputProcessorProfileCount,
    1,
  );
  assert.equal(
    activeTsfOnly.observation.externalSession.reason,
    "SKIP: external Windows IME/TSF input-method session is present but deterministic focus and key injection are unavailable on this runner",
  );
  assert.equal(validateReportObject(activeTsfOnly).status, "passed");

  const imm32FilenameOnly = makePassedReport({
    observation: makeObservation({
      apply: observation => {
        const external = observation.externalSession;
        external.tsfProfilesObserved = [];
        external.tsfProfileCount = 0;
        external.activeInputProcessorProfileCount = 0;
      },
    }),
  });
  assert.equal(
    imm32FilenameOnly.observation.externalSession.currentKeyboardLayoutImeFileName,
    "imjp32.dll",
  );
  assert.equal(
    imm32FilenameOnly.observation.externalSession.activeInputProcessorProfileCount,
    0,
  );
  assert.equal(validateReportObject(imm32FilenameOnly).status, "passed");
});

test("valid prerequisite SKIP report is accepted and never claims a pass", () => {
  for (const skippedStage of Object.keys(ALL_SKIP_STAGES)) {
    const report = makeSkippedReport({ skippedStage });
    const validated = validateReportObject(report);
    assert.equal(validated.status, "skipped");
    assert.equal(validated.skippedStage, skippedStage);
    assert.equal(validated.reason, ALL_SKIP_STAGES[skippedStage]);
    assert.equal(validated.observation, null);
    assert.equal(validated.claims.apiCompositionStringObserved, false);
    assert.equal(exitCodeForReport(validated), 0);
  }
  const probeSkip = makeSkippedReport({ skippedStage: "windows-composition-ime" });
  assert.equal(
    probeSkip.reason,
    PROBE_SKIP_STAGES["windows-composition-ime"],
  );
});

test("valid TSF-only composition SKIP retains evidence and never claims a pass", () => {
  const report = makeTsfOnlySkippedReport();
  const validated = validateReportObject(report);
  assert.equal(validated.status, "skipped");
  assert.equal(validated.skippedStage, "windows-composition-ime");
  assert.equal(validated.reason, TSF_ONLY_COMPOSITION_SKIP_REASON);
  assert.equal(validated.failureStage, null);
  assert.equal(validated.observation.himc.requestedCompositionString, COMPOSITION_STRING);
  assert.equal(validated.observation.himc.observedCompositionString, "");
  assert.equal(validated.observation.himc.compositionStringEqual, false);
  assert.equal(validated.observation.himc.observedUtf16UnitCount, 0);
  assert.equal(validated.observation.himc.observedUtf16ByteCount, 0);
  assert.equal(validated.observation.himc.osCursorReported, true);
  assert.equal(validated.observation.himc.osCursorPosition, 0);
  assert.equal(validated.observation.externalSession.currentKeyboardLayoutKlid, "00000411");
  assert.equal(validated.observation.externalSession.currentKeyboardLayoutIsIme, true);
  assert.equal(validated.observation.externalSession.currentKeyboardLayoutImeFileName, "");
  assert.equal(validated.observation.externalSession.loadedImeLayoutCount, 0);
  assert.equal(validated.observation.externalSession.tsfProfileCount, 1);
  assert.equal(validated.observation.externalSession.activeInputProcessorProfileCount, 1);
  assert.equal(
    validated.observation.externalSession.tsfProfilesObserved[0].description,
    "Microsoft IME",
  );
  assert.equal(validated.observation.externalSession.tsfSessionObserved, false);
  assert.equal(validated.observation.externalSession.externalCompositionObserved, false);
  assert.equal(validated.observation.shim.sharedEngineAccepted, true);
  assert.deepEqual(
    validated.observation.shim.normalizedEventLabels,
    ["start", "update", "end-composition"],
  );
  assert.equal(validated.observation.cleanup.cleanupComplete, true);
  assert.equal(validated.observationChecksum, observationChecksum(validated.observation));
  assert.ok(validated.runs.every(run => run.observationChecksum === validated.observationChecksum));
  assert.equal(validated.repeat.attemptedRuns, 2);
  assert.equal(validated.repeat.passedRuns, 0);
  assert.equal(validated.repeat.identical, true);
  assert.equal(validated.repeat.observationFieldsIdentical, true);
  assert.equal(validated.repeat.checksumIdentical, true);
  assert.deepEqual(validated.claims, ALL_FALSE_CLAIMS);
  assert.equal(exitCodeForReport(validated), 0);

  const nativeSkip = makeNativeReport({
    status: "skipped",
    reason: TSF_ONLY_COMPOSITION_SKIP_REASON,
    observation: makeTsfOnlyObservation(),
  });
  assert.equal(validateNativeReportObject(nativeSkip).status, "skipped");
});

test("TSF-only composition SKIP rejects missing retained evidence and fabricated claims", () => {
  const nativeWithoutObservation = makeNativeReport({
    status: "skipped",
    reason: TSF_ONLY_COMPOSITION_SKIP_REASON,
    observation: null,
  });
  assert.throws(
    () => validateNativeReportObject(nativeWithoutObservation),
    /native TSF-only composition SKIP must retain its normalized observation/,
  );

  const reportWithoutObservation = makeTsfOnlySkippedReport();
  reportWithoutObservation.observation = null;
  assert.throws(
    () => validateReportObject(reportWithoutObservation),
    /observation must be an object/,
  );

  const reportWithoutRuns = makeTsfOnlySkippedReport();
  reportWithoutRuns.runs = [];
  assert.throws(
    () => validateReportObject(reportWithoutRuns),
    /must contain exactly 2 skipped evidence runs/,
  );

  const fabricatedPass = makeTsfOnlySkippedReport();
  fabricatedPass.claims.apiCompositionStringObserved = true;
  assert.throws(
    () => validateReportObject(fabricatedPass),
    /claims must match the pinned observed value/,
  );

  const earlyPrerequisiteWithObservation = makeSkippedReport({
    skippedStage: "windows-composition-ime",
  });
  earlyPrerequisiteWithObservation.observation = makeTsfOnlyObservation();
  assert.throws(
    () => validateReportObject(earlyPrerequisiteWithObservation),
    /skipped report must not carry an observation or checksum/,
  );

  const wrongStage = makeTsfOnlySkippedReport();
  wrongStage.skippedStage = "windows-host";
  assert.throws(
    () => validateReportObject(wrongStage),
    /skipped report reason must exactly match the prerequisite skip reason/,
  );
});

test("TSF-only composition SKIP rejects legacy IMM32 module or non-empty read-back", () => {
  const legacyCurrent = makeTsfOnlyObservation({
    apply: observation => {
      const external = observation.externalSession;
      external.loadedLayouts.find(layout => layout.isCurrent).imeFileName = "imjp32.dll";
      external.loadedImeLayoutCount = 1;
      external.currentKeyboardLayoutImeFileName = "imjp32.dll";
    },
  });
  assert.throws(
    () =>
      validateNativeReportObject(
        makeNativeReport({
          status: "skipped",
          reason: TSF_ONLY_COMPOSITION_SKIP_REASON,
          observation: legacyCurrent,
        }),
      ),
    /TSF-only composition SKIP requires an empty ImmGetIMEFileNameW and zero loaded legacy IMM32 IME layouts/,
  );

  const legacyOtherLayout = makeTsfOnlyObservation({
    apply: observation => {
      const external = observation.externalSession;
      external.loadedLayouts.find(layout => !layout.isCurrent).imeFileName =
        "imjp32.dll";
      external.loadedImeLayoutCount = 1;
    },
  });
  assert.equal(
    legacyOtherLayout.externalSession.currentKeyboardLayoutImeFileName,
    "",
  );
  assert.throws(
    () =>
      validateNativeReportObject(
        makeNativeReport({
          status: "skipped",
          reason: TSF_ONLY_COMPOSITION_SKIP_REASON,
          observation: legacyOtherLayout,
        }),
      ),
    /TSF-only composition SKIP requires an empty ImmGetIMEFileNameW and zero loaded legacy IMM32 IME layouts/,
  );

  const nonEmptyMismatch = makeTsfOnlyObservation({
    apply: observation => {
      observation.himc.observedCompositionString = "n";
      observation.himc.compositionStringEqual = false;
      observation.himc.observedUtf16UnitCount = 1;
      observation.himc.observedUtf16ByteCount = 2;
    },
  });
  assert.throws(
    () => validateReportObject(makeTsfOnlySkippedReport({ observation: nonEmptyMismatch })),
    /TSF-only composition SKIP must request "é" and record an empty observed composition string/,
  );

  const nonEmptyEqual = makeTsfOnlyObservation({
    apply: observation => {
      observation.himc.observedCompositionString = COMPOSITION_STRING;
      observation.himc.compositionStringEqual = true;
      observation.himc.observedUtf16UnitCount = 1;
      observation.himc.observedUtf16ByteCount = 2;
      observation.himc.osCursorPosition = 1;
    },
  });
  assert.throws(
    () => validateReportObject(makeTsfOnlySkippedReport({ observation: nonEmptyEqual })),
    /TSF-only composition SKIP must request "é" and record an empty observed composition string/,
  );

  const failedSet = makeTsfOnlyObservation({
    apply: observation => {
      observation.himc.immSetCompositionStringReturn = false;
    },
  });
  assert.throws(
    () => validateReportObject(makeTsfOnlySkippedReport({ observation: failedSet })),
    /immSetCompositionStringReturn must be true/,
  );
});

test("TSF-only composition SKIP requires active Microsoft TSF profile and external SKIP", () => {
  const otherProcessor = makeTsfOnlyObservation({
    apply: observation => {
      observation.externalSession.tsfProfilesObserved[0].description =
        "Other Input Processor";
    },
  });
  assert.throws(
    () => validateReportObject(makeTsfOnlySkippedReport({ observation: otherProcessor })),
    /TSF-only composition SKIP requires an active TSF Microsoft IME input-processor profile for layout 00000411/,
  );

  const inactiveProcessor = makeTsfOnlyObservation({
    apply: observation => {
      const external = observation.externalSession;
      external.tsfProfilesObserved[0].active = false;
      external.activeInputProcessorProfileCount = 0;
      external.reason = EXTERNAL_UNAVAILABLE_SKIP_REASON;
    },
  });
  assert.throws(
    () => validateReportObject(makeTsfOnlySkippedReport({ observation: inactiveProcessor })),
    /requires a real IME file name or an active TSF input-processor profile for layout 00000411/,
  );

  const unavailableReason = makeTsfOnlyObservation({
    apply: observation => {
      observation.externalSession.reason = EXTERNAL_UNAVAILABLE_SKIP_REASON;
    },
  });
  assert.throws(
    () => validateReportObject(makeTsfOnlySkippedReport({ observation: unavailableReason })),
    /externalSession.reason must match the enumerated presence state/,
  );
});

test("TSF-only composition SKIP repeat identity, checksums, and cleanup are strict", () => {
  const mismatch = makeTsfOnlySkippedReport();
  mismatch.runs[1].observation = makeTsfOnlyObservation({ cursorReported: false });
  mismatch.runs[1].observationChecksum = observationChecksum(
    mismatch.runs[1].observation,
  );
  assert.throws(
    () => validateReportObject(mismatch),
    /TSF-only composition SKIP repeat observations must be identical/,
  );

  const wrongRunChecksum = makeTsfOnlySkippedReport();
  wrongRunChecksum.runs[1].observationChecksum = "0".repeat(64);
  assert.throws(
    () => validateReportObject(wrongRunChecksum),
    /runs\[1\]\.observationChecksum must match its normalized observation/,
  );

  const wrongChecksum = makeTsfOnlySkippedReport();
  wrongChecksum.observationChecksum = "0".repeat(64);
  assert.throws(
    () => validateReportObject(wrongChecksum),
    /TSF-only composition SKIP checksum must match both repeat observations/,
  );

  const wrongRepeat = makeTsfOnlySkippedReport();
  wrongRepeat.repeat.passedRuns = 1;
  assert.throws(
    () => validateReportObject(wrongRepeat),
    /repeat must match the pinned observed value/,
  );

  const wrongRunStatus = makeTsfOnlySkippedReport();
  wrongRunStatus.runs[1].status = "passed";
  assert.throws(
    () => validateReportObject(wrongRunStatus),
    /runs\[1\]\.status must be skipped/,
  );

  const leakedCleanup = makeTsfOnlyObservation({
    apply: observation => {
      observation.cleanup.leakedHimcCount = 1;
    },
  });
  assert.throws(
    () => validateReportObject(makeTsfOnlySkippedReport({ observation: leakedCleanup })),
    /leakedHimcCount must prove zero leaks/,
  );
});

test("valid native and build reports are accepted", () => {
  assert.equal(
    validateNativeReportObject(makeNativeReport()).status,
    "passed",
  );
  assert.equal(validateBuildReportObject(makeBuildReport()).status, "passed");
  assert.equal(
    validateBuildReportObject(
      makeBuildReport({ status: "skipped", skippedStage: "msvc-build-tools" }),
    ).status,
    "skipped",
  );
});

test("file validators read passed, native, and build reports", () => {
  const dir = makeTempDir();
  const reportFile = writeJson(dir, "report.json", makePassedReport());
  const nativeFile = writeJson(dir, "native.json", makeNativeReport());
  const buildFile = writeJson(
    dir,
    "build.json",
    makeBuildReport({ status: "skipped", skippedStage: "windows-host" }),
  );
  assert.equal(validateReportFile(reportFile).status, "passed");
  assert.equal(validateNativeReportFile(nativeFile).status, "passed");
  assert.equal(validateBuildReportFile(buildFile).status, "skipped");
});

test("fabricated passed report is rejected", () => {
  const report = makePassedReport();
  report.claims.apiCompositionStringObserved = false;
  assert.throws(() => validateReportObject(report), /claims must match/);

  const missingShim = makePassedReport();
  delete missingShim.observation.shim.dispatchEvents;
  assert.throws(() => validateReportObject(missingShim), /missing fields: dispatchEvents/);

  const fakeHimc = makePassedReport();
  fakeHimc.observation.himc.realHimcObserved = false;
  assert.throws(() => validateReportObject(fakeHimc), /realHimcObserved must be true/);

  const fakeWindow = makePassedReport();
  fakeWindow.observation.window.realHwndObserved = false;
  assert.throws(() => validateReportObject(fakeWindow), /realHwndObserved must be true/);

  const noEngineAcceptance = makePassedReport();
  noEngineAcceptance.observation.shim.sharedEngineAccepted = false;
  assert.throws(
    () => validateReportObject(noEngineAcceptance),
    /sharedEngineAccepted must be true/,
  );
});

test("skipped-as-passed report is rejected", () => {
  const skippedAsPassed = makeSkippedReport();
  skippedAsPassed.status = "passed";
  assert.throws(() => validateReportObject(skippedAsPassed), /observation must be an object/);

  const skippedReportWithPassClaim = makeSkippedReport();
  skippedReportWithPassClaim.claims.apiCompositionStringObserved = true;
  assert.throws(
    () => validateReportObject(skippedReportWithPassClaim),
    /claims must match the pinned observed value/,
  );
});

test("wrong boundary and candidate-UI, TSF, or physical-L3 claims are rejected", () => {
  const wrongBoundary = makePassedReport();
  wrongBoundary.evidenceBoundary =
    "windows-hidden-window-imm32-himc-composition-string-roundtrip";
  assert.throws(() => validateReportObject(wrongBoundary), /evidenceBoundary must be exactly/);

  for (const claim of [
    "candidateWindowUiObserved",
    "tsfSessionObserved",
    "externalTsfSessionObserved",
    "physicalDesktopL3Observed",
    "fullImeParityObserved",
    "timingClaimObserved",
    "gatePassClaimed",
    "superiorityClaimObserved",
  ]) {
    const report = makePassedReport();
    report.claims[claim] = true;
    assert.throws(() => validateReportObject(report), /claims must match/);
  }
});

test("external IME session missing SKIP or claimed as passed is rejected", () => {
  const missingSkip = makePassedReport();
  missingSkip.observation.externalSession.status = "passed";
  assert.throws(
    () => validateReportObject(missingSkip),
    /externalSession.status must be skipped/,
  );

  const wrongReason = makePassedReport();
  wrongReason.observation.externalSession.reason =
    "SKIP: external IME session unavailable";
  assert.throws(
    () => validateReportObject(wrongReason),
    /externalSession.reason must match the enumerated presence state/,
  );

  const claimedComposition = makePassedReport();
  claimedComposition.observation.externalSession.externalCompositionObserved = true;
  assert.throws(
    () => validateReportObject(claimedComposition),
    /externalSession must never claim a TSF session, composition/,
  );

  const noProfiles = makePassedReport();
  noProfiles.observation.externalSession.tsfProfilesEnumerated = false;
  assert.throws(
    () => validateReportObject(noProfiles),
    /tsfProfilesEnumerated must be true/,
  );
});

test("mismatched composition string, UTF-16 counts, and cursor fields are rejected", () => {
  const mismatch = makePassedReport();
  mismatch.observation.himc.observedCompositionString = "n";
  assert.throws(() => validateReportObject(mismatch), /composition strings must both equal/);

  const wrongUnits = makePassedReport();
  wrongUnits.observation.himc.observedUtf16UnitCount = 2;
  assert.throws(() => validateReportObject(wrongUnits), /UTF-16 unit and 2 bytes/);

  const wrongCursor = makePassedReport();
  wrongCursor.observation.himc.osCursorReported = true;
  wrongCursor.observation.himc.osCursorPosition = 2;
  assert.throws(
    () => validateReportObject(wrongCursor),
    /osCursorPosition must be a bounded integer/,
  );

  const cursorWithoutPosition = makePassedReport();
  cursorWithoutPosition.observation.himc.osCursorReported = false;
  cursorWithoutPosition.observation.himc.osCursorPosition = 0;
  assert.throws(
    () => validateReportObject(cursorWithoutPosition),
    /osCursorPosition must be null/,
  );
});

test("reset evidence must record observed booleans and prove empty read-back", () => {
  const unobservedCancel = makePassedReport();
  unobservedCancel.observation.himc.cancelNotifyReturn = "false";
  assert.throws(
    () => validateReportObject(unobservedCancel),
    /cancel return and read-back must be observed booleans/,
  );

  const inconsistentCount = makePassedReport();
  inconsistentCount.observation.himc.compositionAfterCancelEmpty = false;
  inconsistentCount.observation.himc.compositionAfterCancelUtf16UnitCount = 0;
  assert.throws(
    () => validateReportObject(inconsistentCount),
    /compositionAfterCancelUtf16UnitCount must match the cancel read-back/,
  );

  const emptySetStillNonEmpty = makePassedReport();
  emptySetStillNonEmpty.observation.himc.compositionAfterEmptySetEmpty = false;
  assert.throws(
    () => validateReportObject(emptySetStillNonEmpty),
    /compositionAfterEmptySetEmpty must be true/,
  );

  const emptySetApiFailed = makePassedReport();
  emptySetApiFailed.observation.himc.emptyCompositionSetReturn = false;
  assert.throws(
    () => validateReportObject(emptySetApiFailed),
    /emptyCompositionSetReturn must be true/,
  );
});

test("dispatch evidence, labels, flags, reasons, map_raw, anchor, and dispose are strict", () => {
  const wrongLabel = makePassedReport();
  wrongLabel.observation.shim.dispatchEvents[2].normalizedLabel = "cancel";
  assert.throws(() => validateReportObject(wrongLabel), /normalizedLabel must be end-composition/);

  const wrongFlags = makePassedReport();
  wrongFlags.observation.shim.dispatchEvents[1].flags.push("GCS_CURSORPOS");
  assert.throws(() => validateReportObject(wrongFlags), /dispatchEvents\[1\]\.flags must be exactly/);

  const wrongCount = makePassedReport();
  wrongCount.observation.shim.dispatchEvents.pop();
  assert.throws(
    () => validateReportObject(wrongCount),
    /dispatchEvents must contain exactly 3 normalized events/,
  );

  const wrongReason = makePassedReport();
  wrongReason.observation.shim.lastReasonAfterDispatch = "mapped";
  assert.throws(() => validateReportObject(wrongReason), /dispatch reason must match/);

  const wrongInvalidDispatch = makePassedReport();
  wrongInvalidDispatch.observation.shim.invalidDispatch.reason = SHIM_INVALID_DISPATCH_REASON + "?";
  assert.throws(() => validateReportObject(wrongInvalidDispatch), /invalidDispatch must prove/);

  const wrongInvalidDispatchStatus = makePassedReport();
  wrongInvalidDispatchStatus.observation.shim.invalidDispatch.reasonStatus =
    MOUI_IME_INVALID_PLATFORM_EVENT;
  assert.throws(
    () => validateReportObject(wrongInvalidDispatchStatus),
    /invalidDispatch must prove/,
  );

  const wrongMapRaw = makePassedReport();
  wrongMapRaw.observation.shim.mapRaw.invalidReason = SHIM_INVALID_RAW_REASON + "?";
  assert.throws(() => validateReportObject(wrongMapRaw), /map_raw must prove rejected invalid callback/);

  const wrongInvalidRawStatus = makePassedReport();
  wrongInvalidRawStatus.observation.shim.mapRaw.invalidReasonStatus =
    MOUI_IME_INVALID_PLATFORM_EVENT;
  assert.throws(
    () => validateReportObject(wrongInvalidRawStatus),
    /map_raw must prove rejected invalid callback/,
  );

  const baseline = makePassedReport();
  assert.equal(
    baseline.observation.shim.invalidDispatch.returnCode,
    MOUI_IME_INVALID_PLATFORM_EVENT,
  );
  assert.equal(baseline.observation.shim.invalidDispatch.reasonStatus, MOUI_IME_OK);
  assert.equal(baseline.observation.shim.mapRaw.invalidReturnCode, MOUI_IME_INVALID_PLATFORM_EVENT);
  assert.equal(baseline.observation.shim.mapRaw.invalidReasonStatus, MOUI_IME_OK);

  const anchorPresent = makePassedReport();
  anchorPresent.observation.shim.anchorMapping.availableGeometrySupplied = true;
  assert.throws(() => validateReportObject(anchorPresent), /anchorMapping must type missing geometry absent/);

  const stillAttached = makePassedReport();
  stillAttached.observation.shim.dispose.dispatchAfterDisposeReturnCode = MOUI_IME_OK;
  assert.throws(() => validateReportObject(stillAttached), /dispose must prove the bridge handle is detached/);
});

test("leaked cleanup fields and raw pointer handles are rejected", () => {
  const leakedWindow = makePassedReport();
  leakedWindow.observation.cleanup.leakedWindowCount = 1;
  assert.throws(() => validateReportObject(leakedWindow), /leakedWindowCount must prove zero leaks/);

  const incomplete = makePassedReport();
  incomplete.observation.cleanup.cleanupComplete = false;
  assert.throws(() => validateReportObject(incomplete), /cleanupComplete must be true/);

  const unreleased = makePassedReport();
  unreleased.observation.cleanup.probeHimcReleased = false;
  assert.throws(() => validateReportObject(unreleased), /probeHimcReleased must be true/);

  const rawPointer = makePassedReport();
  rawPointer.observation.externalSession.loadedLayouts[0].layoutHandleId = "1234";
  assert.throws(
    () => validateReportObject(rawPointer),
    /loaded layouts must not carry raw pointer or HKL handles/,
  );
});

test("repeat identity and checksums are enforced", () => {
  const mismatch = makePassedReport();
  mismatch.runs[1] = {
    ...mismatch.runs[1],
    observation: makeObservation({ cursorReported: true }),
  };
  mismatch.runs[1].observationChecksum = observationChecksum(
    mismatch.runs[1].observation,
  );
  assert.throws(
    () => validateReportObject(mismatch),
    /repeat runs must have identical deterministic observations/,
  );

  const wrongChecksum = makePassedReport();
  wrongChecksum.observationChecksum = "0".repeat(64);
  assert.throws(() => validateReportObject(wrongChecksum), /observationChecksum must match/);

  const wrongRepeat = makePassedReport();
  wrongRepeat.repeat.identical = false;
  assert.throws(() => validateReportObject(wrongRepeat), /repeat must match the pinned observed value/);
});

test("environment completeness and exact fields are enforced", () => {
  const missing = makePassedReport();
  delete missing.environment.osBuildNumber;
  assert.throws(() => validateReportObject(missing), /environment is missing fields: osBuildNumber/);

  const empty = makePassedReport();
  empty.environment.runnerOs = "";
  assert.throws(() => validateReportObject(empty), /environment\.runnerOs must be a non-empty string/);

  const extra = makePassedReport();
  extra.environment.extraField = "nope";
  assert.throws(() => validateReportObject(extra), /environment has unexpected fields: extraField/);
});

test("TSF profile and keyboard layout enumeration invariants are enforced", () => {
  const emptyDescription = makePassedReport({
    observation: makeObservation({ externalPresent: true }),
  });
  emptyDescription.observation.externalSession.tsfProfilesObserved[1].description = "";
  assert.throws(
    () => validateReportObject(emptyDescription),
    /input-processor profiles must carry a non-null CLSID and description/,
  );

  const keyboardClsid = makePassedReport();
  keyboardClsid.observation.externalSession.tsfProfilesObserved[0].clsid =
    "11111111-2222-3333-4444-555555555555";
  assert.throws(
    () => validateReportObject(keyboardClsid),
    /keyboard-layout profiles must use a null CLSID/,
  );

  const countMismatch = makePassedReport();
  countMismatch.observation.externalSession.loadedImeLayoutCount = 0;
  assert.throws(
    () => validateReportObject(countMismatch),
    /loadedImeLayoutCount mismatch/,
  );
});

test("build report strict skip/pass/fail contracts", () => {
  const skipClaim = makeBuildReport({ status: "skipped", skippedStage: "windows-host" });
  skipClaim.compile.executableBuilt = true;
  assert.throws(
    () => validateBuildReportObject(skipClaim),
    /skipped build report must not claim a built or linked probe/,
  );

  const wrongSkipReason = makeBuildReport({ status: "skipped", skippedStage: "windows-host" });
  wrongSkipReason.reason = "SKIP: unavailable";
  assert.throws(
    () => validateBuildReportObject(wrongSkipReason),
    /skipped build report reason must match/,
  );

  const apiClaim = makeBuildReport();
  apiClaim.claims.apiCompositionStringObserved = true;
  assert.throws(
    () => validateBuildReportObject(apiClaim),
    /claims must match the pinned observed value/,
  );

  const wrongLibraries = makeBuildReport();
  wrongLibraries.compile.systemLibraries = ["Imm32.lib", "User32.lib"];
  assert.throws(
    () => validateBuildReportObject(wrongLibraries),
    /compile\.systemLibraries must be exactly/,
  );

  const wrongExecutable = makeBuildReport();
  wrongExecutable.compile.executable = "artifacts/other.exe";
  assert.throws(
    () => validateBuildReportObject(wrongExecutable),
    /compile\.executable must match the pinned observed value/,
  );

  const failedBuild = makeBuildReport({ status: "failed", reason: "compile failed" });
  assert.throws(
    () => validateBuildReportObject(failedBuild),
    /Windows IMM32 composition probe build failed: compile failed/,
  );
});

test("native passed report requires pinned reason and strict observation", () => {
  const native = makeNativeReport();
  assert.equal(validateNativeReportObject(native).status, "passed");

  const nativeSkip = makeNativeReport({ status: "skipped" });
  assert.equal(validateNativeReportObject(nativeSkip).status, "skipped");
  assert.equal(
    nativeSkip.reason,
    PROBE_SKIP_STAGES["windows-composition-ime"],
  );
  assert.equal(nativeSkip.observation, null);

  const wrongSkipReason = makeNativeReport({
    status: "skipped",
    reason: "SKIP: unavailable",
  });
  assert.throws(
    () => validateNativeReportObject(wrongSkipReason),
    /native skipped report reason must exactly match/,
  );

  const observationOnSkip = makeNativeReport({
    status: "skipped",
    observation: makeObservation(),
  });
  assert.throws(
    () => validateNativeReportObject(observationOnSkip),
    /native prerequisite SKIP report must not carry an observation/,
  );

  const wrongReason = makeNativeReport();
  wrongReason.reason = "passed";
  assert.throws(
    () => validateNativeReportObject(wrongReason),
    /native passed report reason must match/,
  );

  const failedNative = makeNativeReport({
    status: "failed",
    reason: "moui_windows_ime_native_create returned a detached handle",
  });
  assert.throws(
    () => validateNativeReportObject(failedNative),
    /native Windows IMM32 composition probe failed: moui_windows_ime_native_create returned a detached handle/,
  );

  const badObservation = makeNativeReport();
  badObservation.observation.himc.observedCompositionString = "";
  assert.throws(() => validateNativeReportObject(badObservation), /composition strings must both equal/);
});

test("validator CLI validates reports/build reports and rejects failures", () => {
  const dir = makeTempDir();
  const validPath = writeJson(dir, "passed.json", makePassedReport());
  const skipBuildPath = writeJson(
    dir,
    "build-skip.json",
    makeBuildReport({ status: "skipped", skippedStage: "windows-sdk-imm32" }),
  );
  const invalidPath = writeJson(dir, "invalid.json", makeSkippedReport());
  const invalidReport = JSON.parse(fs.readFileSync(invalidPath, "utf8"));
  invalidReport.reason = "passed";
  invalidReport.skippedStage = "windows-host";
  fs.writeFileSync(invalidPath, JSON.stringify(invalidReport), "utf8");

  const validRun = spawnSync(process.execPath, [validatorPath, validPath], {
    encoding: "utf8",
  });
  assert.equal(validRun.status, 0);
  assert.match(validRun.stdout, /status: passed/);

  const skipBuildRun = spawnSync(
    process.execPath,
    [validatorPath, "--build", skipBuildPath],
    { encoding: "utf8" },
  );
  assert.equal(skipBuildRun.status, 0);
  assert.match(skipBuildRun.stdout, /status: skipped/);

  const invalidRun = spawnSync(process.execPath, [validatorPath, invalidPath], {
    encoding: "utf8",
  });
  assert.equal(invalidRun.status, 1);
  assert.match(invalidRun.stderr, /validation failed:/);

  const helpRun = spawnSync(process.execPath, [validatorPath, "--help"], {
    encoding: "utf8",
  });
  assert.equal(helpRun.status, 0);
  assert.match(
    helpRun.stdout,
    /usage: node scripts\/ime-windows\/validate-report\.mjs \[--build\] <report\.json>/,
  );
});

test("validator rejects malformed or missing report files", () => {
  const dir = makeTempDir();
  const malformedPath = path.join(dir, "malformed.json");
  fs.writeFileSync(malformedPath, "{", "utf8");
  assert.throws(() => validateReportFile(malformedPath), /malformed JSON/);
  assert.throws(
    () => validateReportFile(path.join(dir, "missing.json")),
    /report file is missing/,
  );
});
