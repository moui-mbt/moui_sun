import assert from "node:assert/strict";
import test from "node:test";

import {
  ACTIVATION_DIAGNOSTIC_CAP,
  ACTIVATION_MAX_ATTEMPTS,
  ACTIVATION_MAX_DIAGNOSTICS_TOTAL,
  ACTIVATION_MAX_ELAPSED_MS,
  ACTIVATION_MONITOR_BUDGET_MS,
  ACTIVATION_MONITOR_INTERVAL_MS,
  ALL_FALSE_CLAIMS,
  ANCHOR_ABSENT_REASON,
  BRIDGE_MAP_REASON,
  CHECKSUM_ALGORITHM,
  CHECKSUM_SCOPE,
  EVIDENCE_BOUNDARY,
  MAX_SELECTION_ATTEMPTS,
  PASSED_CLAIMS,
  PASSED_REASON,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  TIS_ENUMERATION_METHOD,
  canonicalJson,
  deterministicRepeatProjection,
  observationChecksum,
} from "../../scripts/ime-macos/report-schema.mjs";
import {
  validateExternalImeReport,
  validateRawReportObject,
  validateReportForRunner,
  validateReportObject,
  validateReportPair,
} from "../../scripts/ime-macos/validate-report.mjs";
import {
  APPKIT_INIT_REASON_DETAIL,
  APPKIT_INIT_SKIP_REASON,
  APPKIT_RESOURCE_FREE_REASON_DETAIL,
  APPKIT_RESOURCE_FREE_SKIP_REASON,
  FAILURE_DETAIL,
  NO_SOURCE_REASON_DETAIL,
  NO_SOURCE_SKIP_REASON,
  PLATFORM_SKIP_REASON,
  WINDOW_SESSION_SKIP_REASON,
  makeEmptyCallbackCounts,
  makeActivation,
  makeAppkitInitSkipEvidence,
  makeCleanup,
  makeFailedActivation,
  makeFailedReport,
  makeJapaneseSourceDescriptor,
  makeNoSourceSkipEvidence,
  makeObservation,
  makePassedReport,
  makePinyinSourceDescriptor,
  makeRawFailed,
  makeRawPassed,
  makeRawSkippedNoSource,
  makeRawSkippedAppkitInit,
  makeRawSkippedAppkitInitResourceFree,
  makeRawSkippedWindowSession,
  makeSkippedAppkitInitReport,
  makeSkippedAppkitInitResourceFreeReport,
  makeSkippedNoSourceReport,
  makeSkippedPlatformReport,
  makeSkippedWindowSessionReport,
  makeSourceDescriptor,
  makeWindowSessionSkipEvidence,
} from "./composition-fixture.mjs";

const clone = value => structuredClone(value);

function mutateObservationReport(mutator, options = {}) {
  const report = makePassedReport(options);
  mutator(report.observation);
  report.checksum = observationChecksum(report.observation);
  return report;
}

function mutateActivationReport(mutator, options = {}) {
  return mutateObservationReport(
    observation => mutator(observation.inputDelivery.activation),
    options,
  );
}

function expectValidationError(report, pattern) {
  assert.throws(
    () => validateReportObject(report),
    error => {
      assert.match(error.message, pattern);
      return true;
    },
  );
}

test("accepts a bounded external AppKit composition observation and repeat pair", () => {
  const report = makePassedReport();
  const validated = validateReportObject(report);
  assert.equal(validated.status, "passed");
  assert.equal(validated.evidenceBoundary, EVIDENCE_BOUNDARY);
  assert.equal(validated.checksum, observationChecksum(report.observation));
  assert.equal(
    validated.checksum,
    observationChecksum(makeObservation()),
  );
  assert.equal(validated.observation.composition.entryFinal.text, "あ");
  assert.equal(validated.observation.inputSources.selected.sourceId,
    "com.apple.inputmethod.Kotoeri.RomajiTyping.Japanese");

  assert.equal(validateRawReportObject(makeRawPassed()).status, "passed");
  assert.equal(validateReportForRunner(report).valid, true);

  const pair = validateReportPair(report, makePassedReport({ runId: "run-2" }));
  assert.equal(pair.valid, true);
  assert.equal(pair.status, "passed");
  assert.equal(pair.repeatStable, true);
  assert.equal(pair.observationsIdentical, true);
  assert.equal(pair.checksumsEqual, true);
  assert.deepEqual(pair.errors, []);
});

test("accepts explicit prerequisite SKIP reports and no-source enumeration evidence", () => {
  const skipped = makeSkippedNoSourceReport();
  const validated = validateReportObject(skipped);
  assert.equal(validated.status, "skipped");
  assert.equal(validated.reason, NO_SOURCE_SKIP_REASON);
  assert.equal(validated.stage, "input-source");
  assert.equal(validated.skipEvidence.enumeratedSources.length, 1);
  assert.deepEqual(validated.skipEvidence.compositionCandidates, []);
  assert.equal(validated.claims.externalInputMethodCompositionObserved, false);

  const platform = makeSkippedPlatformReport();
  assert.equal(validateReportObject(platform).status, "skipped");
  assert.equal(platform.reason, PLATFORM_SKIP_REASON);
  assert.equal(platform.skipEvidence.enumerationAttempted, false);
  assert.equal(platform.skipEvidence.cleanup, null);

  assert.equal(validateRawReportObject(makeRawSkippedNoSource()).status, "skipped");
  assert.equal(validateReportForRunner(platform).valid, true);

  const pair = validateReportPair(
    makeSkippedNoSourceReport({ runId: "run-1" }),
    makeSkippedNoSourceReport({ runId: "run-2" }),
  );
  assert.equal(pair.valid, true);
  assert.equal(pair.status, "skipped");
  assert.equal(pair.repeatStable, true);
  assert.equal(pair.skipEvidenceIdentical, true);
  assert.equal(pair.checksumsEqual, false);
  assert.deepEqual(pair.errors, []);
});

test("accepts appkit-init SKIP cleanup only when the probe client is cleared", () => {
  const appkit = makeSkippedAppkitInitReport();
  const validated = validateReportObject(appkit);
  assert.equal(validated.status, "skipped");
  assert.equal(validated.stage, "appkit-init");
  assert.equal(validated.reason, APPKIT_INIT_SKIP_REASON);
  assert.equal(validated.skipEvidence.reasonDetail, APPKIT_INIT_REASON_DETAIL);
  assert.equal(validated.skipEvidence.enumerationAttempted, false);
  assert.equal(validated.skipEvidence.activation.attemptCount, 33);
  assert.equal(
    validated.skipEvidence.activation.result.windowVisible,
    false,
  );
  assert.equal(validated.skipEvidence.cleanup.firstResponderCleared, true);
  assert.equal(validated.skipEvidence.cleanup.cleanupComplete, true);
  assert.equal(validateRawReportObject(makeRawSkippedAppkitInit()).status, "skipped");

  const incomplete = makeSkippedAppkitInitReport({
    skipEvidence: makeAppkitInitSkipEvidence({
      cleanup: {
        ...makeObservation().cleanup,
        firstResponderCleared: false,
        cleanupComplete: false,
      },
    }),
  });
  expectValidationError(incomplete, /firstResponderCleared must be true/);

  const completeButActivated = makeSkippedAppkitInitReport({
    skipEvidence: makeAppkitInitSkipEvidence({
      activation: makeActivation(),
    }),
  });
  expectValidationError(
    completeButActivated,
    /appkit-init SKIP with an activation record must record failed deterministic activation flags/,
  );
});

test("accepts resource-free appkit-init and window-session SKIP cleanup boundaries", () => {
  const resourceFree = makeSkippedAppkitInitResourceFreeReport();
  const validatedResourceFree = validateReportObject(resourceFree);
  assert.equal(validatedResourceFree.status, "skipped");
  assert.equal(validatedResourceFree.stage, "appkit-init");
  assert.equal(validatedResourceFree.reason, APPKIT_RESOURCE_FREE_SKIP_REASON);
  assert.equal(
    validatedResourceFree.skipEvidence.reasonDetail,
    APPKIT_RESOURCE_FREE_REASON_DETAIL,
  );
  assert.equal(validatedResourceFree.skipEvidence.activation, null);
  assert.equal(validatedResourceFree.skipEvidence.cleanup, null);
  assert.equal(
    validateRawReportObject(makeRawSkippedAppkitInitResourceFree()).status,
    "skipped",
  );

  const resourceFreeWithCleanup = makeSkippedAppkitInitResourceFreeReport({
    skipEvidence: {
      ...resourceFree.skipEvidence,
      cleanup: makeCleanup(),
    },
  });
  expectValidationError(
    resourceFreeWithCleanup,
    /resource-free appkit-init SKIP must record NSApplication initialization failure/,
  );

  const resourceFreeWrongReason = makeSkippedAppkitInitResourceFreeReport({
    reason: "SKIP: AppKit prerequisite unavailable",
    skipEvidence: {
      ...resourceFree.skipEvidence,
      reasonDetail: "AppKit prerequisite unavailable",
    },
  });
  expectValidationError(
    resourceFreeWrongReason,
    /resource-free appkit-init SKIP must record NSApplication initialization failure/,
  );

  const windowSession = makeSkippedWindowSessionReport();
  const validatedWindow = validateReportObject(windowSession);
  assert.equal(validatedWindow.status, "skipped");
  assert.equal(validatedWindow.stage, "window-session");
  assert.equal(validatedWindow.reason, WINDOW_SESSION_SKIP_REASON);
  assert.equal(validatedWindow.skipEvidence.enumerationAttempted, false);
  assert.equal(validatedWindow.skipEvidence.activation, null);
  assert.equal(validatedWindow.skipEvidence.cleanup.cleanupComplete, true);
  assert.equal(
    validateRawReportObject(makeRawSkippedWindowSession()).status,
    "skipped",
  );

  const windowWithActivation = makeSkippedWindowSessionReport({
    skipEvidence: makeWindowSessionSkipEvidence({
      activation: makeActivation(),
    }),
  });
  expectValidationError(
    windowWithActivation,
    /window-session SKIP must stop before activation/,
  );

  const windowIncompleteCleanup = makeSkippedWindowSessionReport({
    skipEvidence: makeWindowSessionSkipEvidence({
      cleanup: makeCleanup({
        activationPolicyRestored: false,
        cleanupComplete: false,
      }),
    }),
  });
  expectValidationError(
    windowIncompleteCleanup,
    /activationPolicyRestored must be true/,
  );
});

test("rejects wrong boundary and promotion claims", () => {
  const wrongBoundary = makePassedReport({
    evidenceBoundary:
      "macos-ci-appkit-nstextinputcontext-external-input-method-composition-physical-desktop-L3",
  });
  expectValidationError(wrongBoundary, /evidenceBoundary must be exactly/);

  for (const key of [
    "candidateWindowUiObserved",
    "physicalDesktopL3Observed",
    "fullImeParityObserved",
    "fullCrossPlatformParity",
    "otherLanguageCoverageObserved",
    "fullGlyphInkCoverageObserved",
    "fixtureOnlyBehaviorObserved",
    "timingClaimObserved",
    "gatePassClaimed",
    "superiorityClaimObserved",
  ]) {
    const report = makePassedReport();
    report.claims[key] = true;
    expectValidationError(report, /claims/);
  }

  const missingClaim = makePassedReport();
  delete missingClaim.claims.preeditObserved;
  expectValidationError(missingClaim, /claims/);

  const raw = makeRawPassed();
  raw.claims = clone(PASSED_CLAIMS);
  raw.claims.candidateWindowUiObserved = true;
  raw.skipEvidence = null;
  raw.failureEvidence = null;
  // Raw probes carry no claims; unexpected fields must be rejected.
  assert.throws(
    () => validateRawReportObject(raw),
    /unexpected fields: claims/,
  );
});

test("rejects skipped-as-pass, pass-as-skip, and fabricated passes", () => {
  const noObservation = makePassedReport();
  noObservation.observation = null;
  noObservation.checksum = null;
  expectValidationError(noObservation, /observation|checksum/);

  const skipWithObservation = makeSkippedNoSourceReport();
  skipWithObservation.observation = makeObservation();
  expectValidationError(skipWithObservation, /skipped report must not carry an observation/);

  const passWithSkipReason = makePassedReport({ reason: NO_SOURCE_SKIP_REASON });
  expectValidationError(passWithSkipReason, /passed report reason/);

  const passWithAllFalseClaims = makePassedReport();
  passWithAllFalseClaims.claims = clone(ALL_FALSE_CLAIMS);
  expectValidationError(passWithAllFalseClaims, /claims/);

  const passWithFailureEvidence = makePassedReport({
    failureEvidence: { detail: "fabricated", cleanup: null },
  });
  expectValidationError(passWithFailureEvidence, /skip or failure evidence/);

  const skipAsPassStatus = makePassedReport();
  skipAsPassStatus.status = "skipped";
  expectValidationError(skipAsPassStatus, /skipped report|failure evidence|claims/);
});

test("rejects fixture-only or non-TIS composition markers", () => {
  const markerReason = mutateObservationReport(() => {}, {
    reason:
      "tests/macos_sun_ime_smoke fixture-hosted AppKit markers passed; composition visual marker observed",
  });
  expectValidationError(markerReason, /fixture-hosted markers/);

  const fixtureSource = mutateObservationReport(observation => {
    const fake = makeJapaneseSourceDescriptor({
      sourceId: "fixture.ime.Kotoeri.Japanese",
      modeId: "fixture.ime.Kotoeri.Japanese",
      bundleId: "fixture.ime",
      selected: true,
    });
    observation.inputSources.candidates = [fake];
    observation.inputSources.selected = clone(fake);
    observation.inputSources.selectionAttempts[0].sourceId = fake.sourceId;
    observation.inputSources.selectionAttempts[0].modeId = fake.modeId;
  });
  expectValidationError(fixtureSource, /real composition-capable/);

  const fixtureClaim = makePassedReport();
  fixtureClaim.claims.fixtureOnlyBehaviorObserved = true;
  expectValidationError(fixtureClaim, /claims/);

  const callbackOnly = mutateObservationReport(observation => {
    observation.bridge.callbackRecords = observation.bridge.callbackRecords.map(
      record => ({ ...record, callback: "fixtureCallback" }),
    );
  });
  expectValidationError(callbackOnly, /NSTextInputClient callback/);
});

test("rejects missing or empty preedit and commit observations", () => {
  const noPreedit = mutateObservationReport(observation => {
    observation.composition.preeditUpdates = [];
  });
  expectValidationError(noPreedit, /preeditUpdates must record/);

  const emptyPreedit = mutateObservationReport(observation => {
    observation.composition.preeditUpdates[0].text = "";
  });
  expectValidationError(emptyPreedit, /nonzero marked\/preedit text/);

  const preeditOutsideSequence = mutateObservationReport(observation => {
    observation.composition.preeditUpdates[0].sequenceIndex = -1;
  });
  expectValidationError(preeditOutsideSequence, /during the bounded key sequence/);

  const noCommit = mutateObservationReport(observation => {
    observation.composition.commitEvents = [];
  });
  expectValidationError(noCommit, /commitEvents must record|bounded commit/);

  const emptyCommit = mutateObservationReport(observation => {
    observation.composition.commitEvents[0].text = "";
  });
  expectValidationError(emptyCommit, /nonzero commit text|bounded commit/);

  const noBridgeUpdate = mutateObservationReport(observation => {
    observation.bridge.callbackRecords = observation.bridge.callbackRecords.filter(
      record => record.callback !== "insertText",
    );
  });
  expectValidationError(noBridgeUpdate, /mapped marked-text update and commit/);

  const zeroCallbackDelta = mutateObservationReport(observation => {
    for (const event of observation.inputDelivery.events) {
      event.callbacksAfter = event.callbacksBefore;
      event.callbackDelta = 0;
    }
  });
  expectValidationError(zeroCallbackDelta, /at least one NSTextInputClient callback/);

  const unchangedEntry = mutateObservationReport(observation => {
    observation.composition.entryFinal = { text: "", caret: 0, selection: null };
    observation.composition.commitEvents[0].text = "";
    observation.composition.commitEvents[0].entryAfter = {
      text: "",
      caret: 0,
      selection: null,
    };
    observation.composition.commitEvents[0].selectedRangeAfter = {
      location: 0,
      length: 0,
    };
  });
  expectValidationError(unchangedEntry, /nonzero commit text|bounded commit/);
});

test("rejects cleanup leaks and incomplete cleanup evidence", () => {
  const leaked = mutateObservationReport(observation => {
    observation.cleanup.leakedProcesses = 1;
    observation.cleanup.cleanupComplete = false;
  });
  expectValidationError(leaked, /no leaked processes|cleanupComplete/);

  const incomplete = mutateObservationReport(observation => {
    observation.cleanup.windowClosed = false;
    observation.cleanup.cleanupComplete = false;
  });
  expectValidationError(incomplete, /windowClosed must be true|cleanupComplete/);

  const unrestored = mutateObservationReport(observation => {
    observation.cleanup.sourceRestoreVerified = false;
    observation.cleanup.cleanupComplete = false;
  });
  expectValidationError(unrestored, /sourceRestoreVerified must be true/);

  const policyNotRestored = mutateObservationReport(observation => {
    observation.cleanup.activationPolicyRestored = false;
    observation.cleanup.cleanupComplete = false;
  });
  expectValidationError(
    policyNotRestored,
    /activationPolicyRestored must be true/,
  );

  const monitorStillActive = mutateObservationReport(observation => {
    observation.cleanup.activationMonitorInvalidated = false;
    observation.cleanup.cleanupComplete = false;
  });
  expectValidationError(
    monitorStillActive,
    /activationMonitorInvalidated must be true/,
  );

  const bridgeNotDetached = mutateObservationReport(observation => {
    observation.bridge.disposeCalled = false;
    observation.bridge.disposeDetachedStatus = 0;
    observation.bridge.disposeDetachedReason = "attached";
    observation.cleanup.bridgeDisposedVerified = false;
    observation.cleanup.cleanupComplete = false;
  });
  expectValidationError(bridgeNotDetached, /disposeCalled|detach|bridgeDisposedVerified/);

  const failedWithLeak = makeFailedReport({
    cleanup: {
      ...makeObservation().cleanup,
      leakedProcesses: 2,
      cleanupComplete: false,
    },
  });
  const runnerResult = validateReportForRunner(failedWithLeak);
  assert.equal(runnerResult.valid, true);
  assert.equal(runnerResult.failed, true);
  assert.equal(runnerResult.status, "failed");
  assert.throws(
    () => validateReportObject(failedWithLeak),
    /probe failed/,
  );
});

test("rejects mismatched repeat digests, observations, status, and SKIP evidence", () => {
  const first = makePassedReport({ runId: "run-1" });
  const checksumBad = makePassedReport({
    runId: "run-2",
    checksum: "0".repeat(64),
  });
  const checksumPair = validateReportPair(first, checksumBad);
  assert.equal(checksumPair.valid, false);
  assert.equal(checksumPair.status, "failed");
  assert.equal(checksumPair.repeatStable, false);
  assert.match(checksumPair.errors.join(" "), /checksum must match/);

  const secondObservation = makePassedReport({ runId: "run-2" });
  secondObservation.observation.composition.preeditUpdates[0].text = "aa";
  secondObservation.checksum = observationChecksum(secondObservation.observation);
  const observationPair = validateReportPair(first, secondObservation);
  assert.equal(observationPair.valid, false);
  assert.equal(observationPair.status, "failed");
  assert.equal(observationPair.observationsIdentical, false);
  assert.equal(observationPair.checksumsEqual, false);
  assert.match(observationPair.errors.join(" "), /observations differ|checksums differ/);

  const statusPair = validateReportPair(first, makeSkippedNoSourceReport({ runId: "run-2" }));
  assert.equal(statusPair.valid, false);
  assert.equal(statusPair.status, "failed");
  assert.match(statusPair.errors.join(" "), /repeat statuses differ/);

  const skipA = makeSkippedNoSourceReport({ runId: "run-1" });
  const skipB = makeSkippedNoSourceReport({ runId: "run-2" });
  skipB.skipEvidence.reasonDetail = PLATFORM_SKIP_REASON.slice(6);
  skipB.reason = PLATFORM_SKIP_REASON;
  skipB.skipEvidence.enumerationAttempted = false;
  skipB.skipEvidence.enumerationMethod =
    "not attempted: macOS host prerequisite unavailable";
  skipB.skipEvidence.enumeratedSources = [];
  skipB.skipEvidence.currentSource = null;
  skipB.skipEvidence.activation = null;
  skipB.skipEvidence.cleanup = null;
  skipB.skipEvidence.observedCallbackCounts = makeEmptyCallbackCounts();
  skipB.stage = "platform";
  const skipPair = validateReportPair(skipA, skipB);
  assert.equal(skipPair.valid, false);
  assert.equal(skipPair.status, "failed");
  assert.match(skipPair.errors.join(" "), /SKIP evidence differs|SKIP stage or reason differs/);
});

test("excludes activation retry telemetry from repeat identity but keeps static and result evidence", () => {
  const firstObservation = makeObservation();
  const secondObservation = makeObservation();
  secondObservation.inputDelivery.activation = makeActivation({
    attemptCount: 7,
    elapsedMs: 1750,
    diagnosticsEmitted: 6,
    diagnosticsSuppressed: 3,
  });
  const firstPassed = makePassedReport({
    runId: "run-1",
    observation: firstObservation,
  });
  const secondPassed = makePassedReport({
    runId: "run-2",
    observation: secondObservation,
  });
  assert.notEqual(
    canonicalJson(firstObservation),
    canonicalJson(secondObservation),
  );
  assert.equal(
    canonicalJson(deterministicRepeatProjection(firstObservation)),
    canonicalJson(deterministicRepeatProjection(secondObservation)),
  );
  const passedPair = validateReportPair(firstPassed, secondPassed);
  assert.equal(passedPair.valid, true);
  assert.equal(passedPair.repeatStable, true);
  assert.equal(passedPair.observationsIdentical, true);
  assert.equal(passedPair.checksumsEqual, true);
  assert.equal(firstPassed.checksum, secondPassed.checksum);

  const policyObservation = makeObservation();
  policyObservation.inputDelivery.activation.activationPolicyOriginal =
    "prohibited";
  const policyPassed = makePassedReport({
    runId: "run-2",
    observation: policyObservation,
  });
  const policyPair = validateReportPair(firstPassed, policyPassed);
  assert.equal(policyPair.valid, false);
  assert.equal(policyPair.repeatStable, false);
  assert.equal(policyPair.observationsIdentical, false);
  assert.equal(policyPair.checksumsEqual, false);
  assert.match(policyPair.errors.join(" "), /observations differ|checksums differ/);

  const skipFirst = makeSkippedNoSourceReport({ runId: "run-1" });
  const skipSecond = makeSkippedNoSourceReport({
    runId: "run-2",
    skipEvidence: makeNoSourceSkipEvidence({
      activation: makeActivation({
        attemptCount: 4,
        elapsedMs: 750,
        diagnosticsEmitted: 3,
        diagnosticsSuppressed: 1,
      }),
    }),
  });
  const skipPair = validateReportPair(skipFirst, skipSecond);
  assert.equal(skipPair.valid, true);
  assert.equal(skipPair.status, "skipped");
  assert.equal(skipPair.repeatStable, true);
  assert.equal(skipPair.skipEvidenceIdentical, true);

  const staticSkipSecond = makeSkippedNoSourceReport({
    runId: "run-2",
    skipEvidence: makeNoSourceSkipEvidence({
      activation: makeActivation({ activationPolicyOriginal: "prohibited" }),
    }),
  });
  const staticSkipPair = validateReportPair(skipFirst, staticSkipSecond);
  assert.equal(staticSkipPair.valid, false);
  assert.equal(staticSkipPair.status, "failed");
  assert.equal(staticSkipPair.repeatStable, false);
  assert.equal(staticSkipPair.skipEvidenceIdentical, false);
  assert.match(staticSkipPair.errors.join(" "), /SKIP evidence differs/);
});

test("rejects wrong or unverified TIS source selection and restore state", () => {
  const notInCandidates = mutateObservationReport(observation => {
    const other = makeJapaneseSourceDescriptor({
      sourceId: "com.apple.inputmethod.Kotoeri.Japanese",
      modeId: "com.apple.inputmethod.Kotoeri.Japanese",
      selected: true,
    });
    observation.inputSources.selected = clone(other);
  });
  expectValidationError(notInCandidates, /selected must come from the enumerated candidate/);

  const englishSource = mutateObservationReport(observation => {
    observation.inputSources.selected = clone(makeSourceDescriptor());
  });
  expectValidationError(englishSource, /real composition-capable/);

  const emptyCandidates = mutateObservationReport(observation => {
    observation.inputSources.candidates = [];
  });
  expectValidationError(emptyCandidates, /candidates must record composition-capable/);

  const unverifiedSelection = mutateObservationReport(observation => {
    observation.inputSources.selectionAttempts[0].selectStatus = 9;
    observation.inputSources.selectionAttempts[0].selectedVerified = false;
  });
  expectValidationError(unverifiedSelection, /successful verified TIS selection/);

  const noAttempts = mutateObservationReport(observation => {
    observation.inputSources.selectionAttempts = [];
  });
  expectValidationError(noAttempts, /selectionAttempts must record source selection/);

  const currentNotRestored = mutateObservationReport(observation => {
    const after = makeSourceDescriptor({
      sourceId: "com.apple.keylayout.US",
      bundleId: "com.apple.keylayout.US",
    });
    observation.inputSources.currentAfter = after;
  });
  expectValidationError(currentNotRestored, /current source was not restored/);

  const enabledWithoutRestore = mutateObservationReport(observation => {
    const attempt = observation.inputSources.selectionAttempts[0];
    attempt.modeWasEnabled = false;
    attempt.modeEnableAttempted = true;
    attempt.modeEnableStatus = 0;
    observation.inputSources.enableRestores = [];
  });
  expectValidationError(enabledWithoutRestore, /without recording its disable restore/);

  const languagesUnsorted = mutateObservationReport(observation => {
    observation.inputSources.enumerated[0].languages = ["ja", "en"];
  });
  expectValidationError(languagesUnsorted, /languages must match|pinned|strictly|sorted/);
});

test("enforces strict source ordering by sourceId then modeId and rejects duplicates", () => {
  const modeBase = {
    bundleId: "com.apple.inputmethod.Kotoeri.KanaTyping.Japanese",
    sourceType: "keyboardInputMode",
    category: "keyboardInputSource",
    parentId: "com.apple.inputmethod.Kotoeri",
    languages: ["ja"],
    selected: false,
    selectable: true,
    enableCapable: true,
    asciiCapable: false,
    enabled: true,
  };
  const parentMode = makeSourceDescriptor({
    ...modeBase,
    sourceId: "com.apple.inputmethod.Kotoeri.KanaTyping.Japanese",
    modeId: "com.apple.inputmethod.Kotoeri.KanaTyping.Japanese",
  });
  const descendantMode = makeSourceDescriptor({
    ...modeBase,
    sourceId: "com.apple.inputmethod.Kotoeri.KanaTyping.Japanese.Katakana",
    modeId: "com.apple.inputmethod.Kotoeri.KanaTyping.Japanese.Katakana",
  });
  const makeSkip = enumeratedSources =>
    makeSkippedNoSourceReport({
      skipEvidence: makeNoSourceSkipEvidence({ enumeratedSources }),
    });

  const sorted = makeSkip([parentMode, descendantMode]);
  assert.equal(validateReportObject(sorted).status, "skipped");

  const reversed = makeSkip([descendantMode, parentMode]);
  expectValidationError(
    reversed,
    /enumeratedSources must be strictly sorted by sourceId then modeId/,
  );

  const duplicated = makeSkip([parentMode, structuredClone(parentMode)]);
  expectValidationError(
    duplicated,
    /enumeratedSources must be strictly sorted by sourceId then modeId/,
  );
});

test("rejects fabricated runtime identity and invalid delivery configuration", () => {
  const wrongCoreFoundation = mutateObservationReport(observation => {
    observation.runtime.coreFoundationBundleIdentifier = "com.example.CoreFoundation";
  });
  expectValidationError(wrongCoreFoundation, /com\.apple\.CoreFoundation/);

  const noWindowServer = mutateObservationReport(observation => {
    observation.runtime.windowServerSession = false;
  });
  expectValidationError(noWindowServer, /windowServerSession must be true/);

  const noFirstResponder = mutateObservationReport(observation => {
    observation.inputDelivery.activation.result.firstResponderMatches = false;
  });
  expectValidationError(
    noFirstResponder,
    /activation\.result must prove/,
  );

  const noContext = mutateObservationReport(observation => {
    observation.inputDelivery.activation.result.inputContextCurrentMatches = false;
  });
  expectValidationError(noContext, /activation\.result must prove/);

  const wrongSequence = mutateObservationReport(observation => {
    observation.inputDelivery.events[0].character = "n";
    observation.inputDelivery.events[0].keyCode = 45;
  });
  expectValidationError(wrongSequence, /must record key a/);

  const wrongMethod = mutateObservationReport(observation => {
    observation.inputDelivery.method = "direct bridge fixture call";
  });
  expectValidationError(wrongMethod, /method must be/);
});

test("rejects malformed or unbounded activation configuration and retry telemetry", () => {
  const invalidPolicy = mutateActivationReport(activation => {
    activation.activationPolicyOriginal = "unknown";
  });
  expectValidationError(
    invalidPolicy,
    /activationPolicyOriginal must be one of prohibited, accessory, or regular/,
  );

  const notRegular = mutateActivationReport(activation => {
    activation.activationPolicyRegular = false;
  });
  expectValidationError(
    notRegular,
    /activationPolicyRegular must prove the probe switched/,
  );

  for (const key of ["windowOnScreen", "windowAlphaOne"]) {
    const report = mutateActivationReport(activation => {
      activation[key] = false;
    });
    expectValidationError(report, /visible on-screen opaque window configuration/);
  }

  for (const key of [
    "monitorIntervalMs",
    "monitorBudgetMs",
    "diagnosticCap",
  ]) {
    const report = mutateActivationReport(activation => {
      activation[key] += 1;
    });
    expectValidationError(report, /250ms retry interval, 8000ms budget, and 16-line diagnostic cap/);
  }

  const resultKeys = Object.keys(makeObservation().inputDelivery.activation.result);
  assert.equal(resultKeys.length, 8);
  for (const key of resultKeys) {
    const report = mutateActivationReport(activation => {
      activation.result[key] = false;
    });
    expectValidationError(
      report,
      /observation\.inputDelivery\.activation\.result must prove/,
    );
  }

  const nonBooleanResult = mutateActivationReport(activation => {
    activation.result.windowFound = "true";
  });
  expectValidationError(
    nonBooleanResult,
    /observation\.inputDelivery\.activation\.result\.windowFound must be boolean/,
  );

  const missingResultField = mutateActivationReport(activation => {
    delete activation.result.windowFound;
  });
  expectValidationError(
    missingResultField,
    /observation\.inputDelivery\.activation\.result is missing fields: windowFound/,
  );

  const extraResultField = mutateActivationReport(activation => {
    activation.result.fabricated = true;
  });
  expectValidationError(
    extraResultField,
    /observation\.inputDelivery\.activation\.result has unexpected fields: fabricated/,
  );

  const nullResult = mutateActivationReport(activation => {
    activation.result = null;
  });
  expectValidationError(
    nullResult,
    /observation\.inputDelivery\.activation\.result must be an object/,
  );

  const missingActivationField = mutateActivationReport(activation => {
    delete activation.diagnosticsSuppressed;
  });
  expectValidationError(
    missingActivationField,
    /observation\.inputDelivery\.activation is missing fields: diagnosticsSuppressed/,
  );

  const extraActivationField = mutateActivationReport(activation => {
    activation.fabricated = true;
  });
  expectValidationError(
    extraActivationField,
    /observation\.inputDelivery\.activation has unexpected fields: fabricated/,
  );

  const nullActivation = mutateObservationReport(observation => {
    observation.inputDelivery.activation = null;
  });
  expectValidationError(
    nullActivation,
    /observation\.inputDelivery\.activation must be an object/,
  );

  const zeroAttempts = mutateActivationReport(activation => {
    activation.attemptCount = 0;
  });
  expectValidationError(
    zeroAttempts,
    /attemptCount must be an integer from 1 through 64/,
  );

  const tooManyAttempts = mutateActivationReport(activation => {
    activation.attemptCount = ACTIVATION_MAX_ATTEMPTS + 1;
  });
  expectValidationError(
    tooManyAttempts,
    /attemptCount must be an integer from 1 through 64/,
  );

  const fractionalAttempts = mutateActivationReport(activation => {
    activation.attemptCount = 1.5;
  });
  expectValidationError(
    fractionalAttempts,
    /attemptCount must be an integer from 1 through 64/,
  );

  for (const elapsedMs of [-1, ACTIVATION_MAX_ELAPSED_MS + 1]) {
    const report = mutateActivationReport(activation => {
      activation.elapsedMs = elapsedMs;
    });
    expectValidationError(
      report,
      /elapsedMs must be a non-negative integer within the bounded activation budget/,
    );
  }

  for (const emitted of [0, ACTIVATION_DIAGNOSTIC_CAP + 1]) {
    const report = mutateActivationReport(activation => {
      activation.diagnosticsEmitted = emitted;
    });
    expectValidationError(
      report,
      /diagnosticsEmitted must be an integer from 1 through 16/,
    );
  }

  const negativeSuppressed = mutateActivationReport(activation => {
    activation.diagnosticsSuppressed = -1;
  });
  expectValidationError(
    negativeSuppressed,
    /diagnosticsSuppressed must keep emitted plus suppressed activation diagnostics bounded/,
  );

  const overCapSuppressed = mutateActivationReport(activation => {
    activation.diagnosticsEmitted = ACTIVATION_DIAGNOSTIC_CAP;
    activation.diagnosticsSuppressed =
      ACTIVATION_MAX_DIAGNOSTICS_TOTAL - ACTIVATION_DIAGNOSTIC_CAP + 1;
  });
  expectValidationError(
    overCapSuppressed,
    /diagnosticsSuppressed must keep emitted plus suppressed activation diagnostics bounded/,
  );

  const boundaryObservation = makeObservation();
  boundaryObservation.inputDelivery.activation = makeActivation({
    attemptCount: ACTIVATION_MAX_ATTEMPTS,
    elapsedMs: ACTIVATION_MAX_ELAPSED_MS,
    diagnosticsEmitted: ACTIVATION_DIAGNOSTIC_CAP,
    diagnosticsSuppressed:
      ACTIVATION_MAX_DIAGNOSTICS_TOTAL - ACTIVATION_DIAGNOSTIC_CAP,
  });
  assert.equal(
    validateReportObject(
      makePassedReport({ observation: boundaryObservation }),
    ).status,
    "passed",
  );
  const failedBoundary = makeSkippedAppkitInitReport({
    skipEvidence: makeAppkitInitSkipEvidence({
      activation: makeFailedActivation({
        attemptCount: ACTIVATION_MAX_ATTEMPTS,
        elapsedMs: ACTIVATION_MAX_ELAPSED_MS,
        diagnosticsEmitted: ACTIVATION_DIAGNOSTIC_CAP,
        diagnosticsSuppressed:
          ACTIVATION_MAX_DIAGNOSTICS_TOTAL - ACTIVATION_DIAGNOSTIC_CAP,
      }),
    }),
  });
  assert.equal(validateReportObject(failedBoundary).status, "skipped");

  const postActivationFailedSkip = makeSkippedNoSourceReport({
    skipEvidence: makeNoSourceSkipEvidence({
      activation: makeActivation({
        result: { windowKey: false },
      }),
    }),
  });
  expectValidationError(
    postActivationFailedSkip,
    /input-source SKIP must record successful deterministic activation flags/,
  );
  assert.equal(ACTIVATION_MONITOR_INTERVAL_MS, 250);
  assert.equal(ACTIVATION_MONITOR_BUDGET_MS, 8000);
});

test("accepts input-source SKIP after failed selection attempts and rejects inconsistent SKIP evidence", () => {
  const pinyin = makeJapaneseSourceDescriptor({
    sourceId: "com.apple.inputmethod.SCIM.ITABC",
    modeId: "com.apple.inputmethod.SCIM.ITABC",
    parentId: "com.apple.inputmethod.SCIM",
    languages: ["zh-Hans"],
  });
  const failedAttempt = {
    sourceId: pinyin.sourceId,
    modeId: pinyin.modeId,
    parentId: pinyin.parentId,
    parentWasEnabled: false,
    parentEnableAttempted: true,
    parentEnableStatus: 0,
    modeWasEnabled: false,
    modeEnableAttempted: true,
    modeEnableStatus: 0,
    selectAttempted: true,
    selectStatus: 9,
    selectedVerified: false,
    currentRestoreAttempted: true,
    currentRestoreStatus: 0,
    currentRestoreVerified: true,
    detail: "TISSelectInputSource returned OSStatus 9; source not selected",
  };
  const skipEvidence = makeNoSourceSkipEvidence({
    reasonDetail:
      "no composition-capable macOS TIS input source could be selected after a bounded attempt on " +
      pinyin.sourceId +
      " (OSStatus 9)",
    compositionCandidates: [pinyin],
    selectionAttempts: [failedAttempt],
    enableRestores: [
      {
        sourceId: pinyin.sourceId,
        disableAttempted: true,
        disableStatus: 0,
        restoredEnabled: false,
      },
      {
        sourceId: pinyin.parentId,
        disableAttempted: true,
        disableStatus: 0,
        restoredEnabled: false,
      },
    ],
  });
  const skipReport = makeSkippedNoSourceReport({
    skipEvidence,
    reason: `SKIP: ${skipEvidence.reasonDetail}`,
  });
  assert.equal(validateReportObject(skipReport).status, "skipped");

  const candidatesWithoutAttempts = makeNoSourceSkipEvidence({
    reasonDetail:
      "no composition-capable macOS TIS input source could be selected",
    compositionCandidates: [pinyin],
    selectionAttempts: [],
  });
  expectValidationError(
    makeSkippedNoSourceReport({
      skipEvidence: candidatesWithoutAttempts,
      reason: `SKIP: ${candidatesWithoutAttempts.reasonDetail}`,
    }),
    /must record attempted selections/,
  );

  const noCandidatesWithAttempts = makeNoSourceSkipEvidence({
    selectionAttempts: [failedAttempt],
    enableRestores: [
      {
        sourceId: pinyin.modeId,
        disableAttempted: true,
        disableStatus: 0,
        restoredEnabled: false,
      },
      {
        sourceId: pinyin.parentId,
        disableAttempted: true,
        disableStatus: 0,
        restoredEnabled: false,
      },
    ],
  });
  expectValidationError(
    makeSkippedNoSourceReport({
      skipEvidence: noCandidatesWithAttempts,
      reason: NO_SOURCE_SKIP_REASON,
    }),
    /zero selection attempts/,
  );

  const mismatchedReason = makeSkippedNoSourceReport({
    reason: "SKIP: a different reason",
  });
  expectValidationError(mismatchedReason, /reason must equal "SKIP: "/);

  const cleanupLeakSkip = makeNoSourceSkipEvidence({
    cleanup: { ...makeObservation().cleanup, leakedProcesses: 1, cleanupComplete: false },
  });
  expectValidationError(
    makeSkippedNoSourceReport({
      skipEvidence: cleanupLeakSkip,
      reason: NO_SOURCE_SKIP_REASON,
    }),
    /complete cleanup with no leaked processes/,
  );

  const platformWithEnumeration = makeSkippedPlatformReport({
    reason: NO_SOURCE_SKIP_REASON,
    skipEvidence: makeNoSourceSkipEvidence({
      enumerationAttempted: false,
      cleanup: null,
    }),
  });
  expectValidationError(
    platformWithEnumeration,
    /must not carry TIS or key-event observations/,
  );
});

test("accepts a bounded multi-attempt selection SKIP with accumulated restore accounting", () => {
  const kana = makeJapaneseSourceDescriptor({
    sourceId: "com.apple.inputmethod.Kotoeri.KanaTyping.Japanese",
    modeId: "com.apple.inputmethod.Kotoeri.KanaTyping.Japanese",
    bundleId: "com.apple.inputmethod.Kotoeri.KanaTyping.Japanese",
  });
  const romaji = makeJapaneseSourceDescriptor();
  const pinyin = makePinyinSourceDescriptor();
  const failedAttempt = ({
    sourceId,
    modeId,
    parentId,
    parentWasEnabled,
    parentEnableAttempted,
    parentEnableStatus,
    selectStatus,
  }) => ({
    sourceId,
    modeId,
    parentId,
    parentWasEnabled,
    parentEnableAttempted,
    parentEnableStatus,
    modeWasEnabled: false,
    modeEnableAttempted: true,
    modeEnableStatus: 0,
    selectAttempted: true,
    selectStatus,
    selectedVerified: false,
    currentRestoreAttempted: false,
    currentRestoreStatus: null,
    currentRestoreVerified: false,
    detail: `TISSelectInputSource returned OSStatus ${selectStatus}; source not selected`,
  });
  const attempts = [
    failedAttempt({
      sourceId: romaji.sourceId,
      modeId: romaji.modeId,
      parentId: romaji.parentId,
      parentWasEnabled: false,
      parentEnableAttempted: true,
      parentEnableStatus: 0,
      selectStatus: -50,
    }),
    failedAttempt({
      sourceId: pinyin.sourceId,
      modeId: pinyin.modeId,
      parentId: pinyin.parentId,
      parentWasEnabled: false,
      parentEnableAttempted: true,
      parentEnableStatus: 0,
      selectStatus: 9,
    }),
    failedAttempt({
      sourceId: kana.sourceId,
      modeId: kana.modeId,
      parentId: kana.parentId,
      parentWasEnabled: true,
      parentEnableAttempted: false,
      parentEnableStatus: null,
      selectStatus: -50,
    }),
  ];
  const enableRestores = [
    kana.sourceId,
    pinyin.sourceId,
    pinyin.parentId,
    romaji.sourceId,
    romaji.parentId,
  ].map(sourceId => ({
    sourceId,
    disableAttempted: true,
    disableStatus: 0,
    restoredEnabled: false,
  }));
  const reasonDetail =
    "no composition-capable macOS TIS input source could be selected after 3 bounded candidate attempts: " +
    attempts
      .map(
        attempt =>
          `${attempt.sourceId} (OSStatus ${attempt.selectStatus}, selectedVerified=false)`,
      )
      .join("; ");
  const skipEvidence = makeNoSourceSkipEvidence({
    reasonDetail,
    compositionCandidates: [kana, romaji, pinyin],
    selectionAttempts: attempts,
    enableRestores,
  });
  const report = makeSkippedNoSourceReport({
    skipEvidence,
    reason: `SKIP: ${reasonDetail}`,
  });
  const validated = validateReportObject(report);
  assert.equal(validated.status, "skipped");
  assert.equal(validated.stage, "input-source");
  assert.equal(validated.skipEvidence.selectionAttempts.length, 3);
  assert.equal(
    validated.skipEvidence.selectionAttempts.every(
      attempt => attempt.selectedVerified === false,
    ),
    true,
  );
  assert.equal(validated.skipEvidence.enableRestores.length, 5);
  assert.deepEqual(
    validated.skipEvidence.enableRestores.map(restore => restore.sourceId),
    enableRestores.map(restore => restore.sourceId),
  );

  const incompleteSkipEvidence = clone(skipEvidence);
  incompleteSkipEvidence.selectionAttempts = [clone(attempts[0])];
  incompleteSkipEvidence.enableRestores = [
    enableRestores[3],
    enableRestores[4],
  ].map(clone);
  expectValidationError(
    makeSkippedNoSourceReport({
      skipEvidence: incompleteSkipEvidence,
      reason: `SKIP: ${incompleteSkipEvidence.reasonDetail}`,
    }),
    /attempt every candidate in the bounded deterministic preferred plan/,
  );
});

test("rejects a passed report claiming source success without a verified selection attempt", () => {
  const report = mutateObservationReport(observation => {
    const attempt = observation.inputSources.selectionAttempts[0];
    attempt.selectStatus = -50;
    attempt.selectedVerified = false;
    observation.inputSources.selectedVerified = true;
  });
  expectValidationError(report, /successful verified TIS selection/);
});

test("enforces the preferred selection cap/order and accumulated restore accounting", () => {
  const kana = makeJapaneseSourceDescriptor({
    sourceId: "com.apple.inputmethod.Kotoeri.KanaTyping.Japanese",
    modeId: "com.apple.inputmethod.Kotoeri.KanaTyping.Japanese",
    bundleId: "com.apple.inputmethod.Kotoeri.KanaTyping.Japanese",
  });
  const reversedOrder = mutateObservationReport(observation => {
    observation.inputSources.enumerated.unshift(clone(kana));
    observation.inputSources.enumeratedCount =
      observation.inputSources.enumerated.length;
    observation.inputSources.candidates.unshift(clone(kana));
    observation.inputSources.selectionAttempts.unshift({
      sourceId: kana.sourceId,
      modeId: kana.modeId,
      parentId: kana.parentId,
      parentWasEnabled: true,
      parentEnableAttempted: false,
      parentEnableStatus: null,
      modeWasEnabled: true,
      modeEnableAttempted: false,
      modeEnableStatus: null,
      selectAttempted: true,
      selectStatus: -50,
      selectedVerified: false,
      currentRestoreAttempted: false,
      currentRestoreStatus: null,
      currentRestoreVerified: false,
      detail: "TISSelectInputSource returned OSStatus -50; kana mode not selected",
    });
  });
  expectValidationError(reversedOrder, /preferred candidate order/);

  const omittedPreferredAttempt = mutateObservationReport(observation => {
    observation.inputSources.enumerated.unshift(clone(kana));
    observation.inputSources.enumeratedCount =
      observation.inputSources.enumerated.length;
    observation.inputSources.candidates.unshift(clone(kana));
    const attempt = observation.inputSources.selectionAttempts[0];
    attempt.sourceId = kana.sourceId;
    attempt.modeId = kana.modeId;
    attempt.parentId = kana.parentId;
    attempt.parentWasEnabled = true;
    attempt.detail =
      "TISSelectInputSource returned 0 and TISCopyCurrentKeyboardInputSource matched KanaTyping.Japanese";
    observation.inputSources.selected = clone({
      ...kana,
      selected: true,
    });
  });
  expectValidationError(omittedPreferredAttempt, /preferred candidate order/);

  const overCap = mutateObservationReport(observation => {
    observation.inputSources.selectionAttempts = Array.from(
      { length: MAX_SELECTION_ATTEMPTS + 1 },
      () => clone(observation.inputSources.selectionAttempts[0]),
    );
  });
  expectValidationError(
    overCap,
    new RegExp(`at most ${MAX_SELECTION_ATTEMPTS} candidates`),
  );

  const orphanRestore = mutateObservationReport(observation => {
    observation.inputSources.enableRestores.push({
      sourceId: "com.apple.inputmethod.NotEnabledByProbe",
      disableAttempted: true,
      disableStatus: 0,
      restoredEnabled: false,
    });
  });
  expectValidationError(orphanRestore, /source the probe did not enable/);

  const enableBase = observation => {
    const attempt = observation.inputSources.selectionAttempts[0];
    attempt.parentWasEnabled = false;
    attempt.parentEnableAttempted = true;
    attempt.parentEnableStatus = 0;
    attempt.modeWasEnabled = false;
    attempt.modeEnableAttempted = true;
    attempt.modeEnableStatus = 0;
  };
  const reversedRestores = mutateObservationReport(observation => {
    enableBase(observation);
    observation.inputSources.enableRestores = [
      {
        sourceId: observation.inputSources.selected.parentId,
        disableAttempted: true,
        disableStatus: 0,
        restoredEnabled: false,
      },
      {
        sourceId: observation.inputSources.selected.sourceId,
        disableAttempted: true,
        disableStatus: 0,
        restoredEnabled: false,
      },
    ];
  });
  expectValidationError(
    reversedRestores,
    /reverse the accumulated probe-enable order/,
  );

  const duplicateRestore = mutateObservationReport(observation => {
    enableBase(observation);
    observation.inputSources.enableRestores = [
      {
        sourceId: observation.inputSources.selected.sourceId,
        disableAttempted: true,
        disableStatus: 0,
        restoredEnabled: false,
      },
      {
        sourceId: observation.inputSources.selected.parentId,
        disableAttempted: true,
        disableStatus: 0,
        restoredEnabled: false,
      },
      {
        sourceId: observation.inputSources.selected.sourceId,
        disableAttempted: true,
        disableStatus: 0,
        restoredEnabled: false,
      },
    ];
  });
  expectValidationError(duplicateRestore, /must not duplicate a source/);
});

test("validates raw report envelopes fail-closed", () => {
  const rawSkip = makeRawSkippedNoSource();
  assert.equal(validateRawReportObject(rawSkip).status, "skipped");

  const rawFailed = makeRawFailed();
  assert.equal(validateRawReportObject(rawFailed).status, "failed");

  const rawFailedLeak = makeRawFailed({
    cleanup: { ...makeObservation().cleanup, leakedProcesses: 1, cleanupComplete: false },
  });
  assert.equal(validateRawReportObject(rawFailedLeak).status, "failed");
  const normalized = makeFailedReport({
    cleanup: rawFailedLeak.failureEvidence.cleanup,
  });
  assert.equal(validateReportForRunner(normalized).failed, true);

  const rawPassSkipReason = makeRawPassed({ reason: NO_SOURCE_SKIP_REASON });
  assert.throws(
    () => validateRawReportObject(rawPassSkipReason),
    /raw passed reason must not be a SKIP/,
  );

  const rawPassWrongStage = makeRawPassed({ stage: "input-source" });
  assert.throws(
    () => validateRawReportObject(rawPassWrongStage),
    /raw passed stage must be complete/,
  );

  const rawPassWithSkipEvidence = makeRawPassed({
    skipEvidence: makeNoSourceSkipEvidence(),
  });
  assert.throws(
    () => validateRawReportObject(rawPassWithSkipEvidence),
    /raw passed report must carry observation and no skip\/failure evidence/,
  );

  const rawSkipWithoutEvidence = makeRawSkippedNoSource({ skipEvidence: null });
  assert.throws(
    () => validateRawReportObject(rawSkipWithoutEvidence),
    /raw skipped report must carry skipEvidence/,
  );

  const rawFailedWithoutCleanupDetail = makeRawFailed({
    failureEvidence: { detail: "", cleanup: null },
  });
  assert.throws(
    () => validateRawReportObject(rawFailedWithoutCleanupDetail),
    /detail is empty/,
  );

  const rawMissingKind = clone(makeRawPassed());
  delete rawMissingKind.kind;
  assert.throws(
    () => validateRawReportObject(rawMissingKind),
    /missing fields: kind/,
  );
});

test("pins report constants and rejects altered checksum scope or algorithm", () => {
  const report = makePassedReport();
  assert.equal(report.schemaVersion, REPORT_SCHEMA_VERSION);
  assert.equal(report.kind, REPORT_KIND);
  assert.equal(report.checksumAlgorithm, CHECKSUM_ALGORITHM);
  assert.equal(report.checksumScope, CHECKSUM_SCOPE);
  assert.equal(
    EVIDENCE_BOUNDARY,
    "macos-ci-appkit-nstextinputcontext-external-input-method-composition-not-candidate-ui-not-physical-desktop-L3",
  );
  assert.deepEqual(report.claims, PASSED_CLAIMS);

  const wrongAlgorithm = makePassedReport({ checksumAlgorithm: "fnv1a64" });
  expectValidationError(wrongAlgorithm, /checksumAlgorithm/);

  const wrongScope = makePassedReport({ checksumScope: "all fields" });
  expectValidationError(wrongScope, /checksumScope/);

  const wrongKind = makePassedReport({ kind: "moui-sun-ime-desktop-build" });
  expectValidationError(wrongKind, /kind must be/);

  const wrongReason = makePassedReport({
    reason: `${PASSED_REASON} timed out after 120000ms`,
  });
  expectValidationError(wrongReason, /passed report reason/);

  const bridgeReason = mutateObservationReport(observation => {
    observation.bridge.callbackRecords[0].reason = BRIDGE_MAP_REASON.replace(
      "raw callback",
      "callback",
    );
  });
  expectValidationError(bridgeReason, /reason must match the Sun bridge reason/);

  const anchorWrong = mutateObservationReport(observation => {
    observation.frameAnchor.queries[0].reason = BRIDGE_MAP_REASON;
  });
  expectValidationError(anchorWrong, /typed absent anchor/);

  const anchorPresent = mutateObservationReport(observation => {
    observation.frameAnchor.anchorPresent = true;
    observation.frameAnchor.queries[0].anchorPresent = true;
    observation.frameAnchor.queries[0].anchorStatus = 1;
    observation.frameAnchor.queries[0].anchorStatusName = "present";
    observation.frameAnchor.queries[0].reason = ANCHOR_ABSENT_REASON;
  });
  expectValidationError(anchorPresent, /no candidate anchor|typed absent anchor/);

  const bridgeMapWrong = mutateObservationReport(observation => {
    observation.bridge.callbackRecords[0].normalizedLabel = "commit";
  });
  expectValidationError(bridgeMapWrong, /normalizedLabel must be update/);

  assert.equal(FAILURE_DETAIL.length > 0, true);
  assert.equal(NO_SOURCE_REASON_DETAIL.length > 0, true);
  assert.equal(TIS_ENUMERATION_METHOD.includes("TISCreateInputSourceList"), true);
});
