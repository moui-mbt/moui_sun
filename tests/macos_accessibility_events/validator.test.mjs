import test from "node:test";
import assert from "node:assert/strict";

import {
  PASS_BOUNDARY,
  SKIP_BOUNDARY,
  canonicalObservation,
  observationChecksum,
} from "../../scripts/macos-accessibility-events/report-schema.mjs";
import {
  compareMacosAccessibilityEventsReports,
  validateMacosAccessibilityEventsRawReport,
  validateMacosAccessibilityEventsReport,
  validateMacosAccessibilityEventsReportPair,
  validateMacosAccessibilityEventsSummary,
} from "../../scripts/macos-accessibility-events/validate-report.mjs";
import {
  SKIP_DETAIL_BY_STAGE,
  activationRuntimeFailureEvidence,
  clone,
  failedReport,
  passedReport,
  skippedReport,
  summaryFor,
  validActivationEvidence,
  validObservation,
  validRawFailed,
  validRawPassed,
  validRawSkipped,
  windowOnlyCleanup,
  windowSessionActivationEvidence,
} from "./fixtures.mjs";

const invalid = result => !result.valid && result.errors.length > 0;
const hasError = (result, fragment) =>
  result.errors.some(error => error.includes(fragment));

const mutateObservation = mutator => {
  const observation = validObservation();
  mutator(observation);
  return observation;
};

const rawWithObservation = observation => {
  const raw = validRawPassed();
  raw.observation = observation;
  return raw;
};

test("raw passed fixture validates", () => {
  const result = validateMacosAccessibilityEventsRawReport(validRawPassed());
  assert.equal(result.valid, true, result.errors.join("; "));
});

test("raw skip fixtures validate for every declared environment stage", () => {
  for (const stage of [
    "platform",
    "tooling",
    "appkit-init",
    "window-session",
    "ax-permission",
    "observer-create",
    "observer-registration",
    "delivered-events-unobserved",
  ]) {
    const result = validateMacosAccessibilityEventsRawReport(
      validRawSkipped(stage),
    );
    assert.equal(result.valid, true, `${stage}: ${result.errors.join("; ")}`);
  }
});

test("raw failed fixture validates with cleanup and no event fields", () => {
  const result = validateMacosAccessibilityEventsRawReport(validRawFailed());
  assert.equal(result.valid, true, result.errors.join("; "));
});

test("passed activation evidence requires Regular on-screen alpha-one observed readiness", () => {
  assert.equal(
    validateMacosAccessibilityEventsRawReport(validRawPassed()).valid,
    true,
  );

  const accessoryPolicy = validRawPassed();
  accessoryPolicy.observation.hostSetup.activationPolicyAfter = "accessory";
  accessoryPolicy.activationEvidence.activationPolicyAfter = "accessory";
  const policyResult =
    validateMacosAccessibilityEventsRawReport(accessoryPolicy);
  assert.equal(invalid(policyResult), true);
  assert.equal(
    hasError(policyResult, "activationPolicyAfter must be \"regular\""),
    true,
  );

  const offscreenAlphaZero = validRawPassed();
  offscreenAlphaZero.observation.hostSetup.windowOnScreen = false;
  offscreenAlphaZero.observation.hostSetup.windowAlphaOne = false;
  offscreenAlphaZero.activationEvidence.windowOnScreen = false;
  offscreenAlphaZero.activationEvidence.windowAlphaOne = false;
  assert.equal(
    invalid(validateMacosAccessibilityEventsRawReport(offscreenAlphaZero)),
    true,
  );

  const unobservedReady = validRawPassed();
  unobservedReady.observation.hostSetup.keyWindowReadyObserved = false;
  unobservedReady.activationEvidence.keyWindowReadyObserved = false;
  assert.equal(
    hasError(
      validateMacosAccessibilityEventsRawReport(unobservedReady),
      "keyWindowReadyObserved must be true",
    ),
    true,
  );

  const missingRecheck = validRawPassed();
  missingRecheck.observation.hostSetup.keyWindowRecheckReady = false;
  missingRecheck.activationEvidence.keyWindowRecheckReady = false;
  missingRecheck.activationEvidence.keyWindowRecheckAttemptCount = 0;
  assert.equal(
    invalid(validateMacosAccessibilityEventsRawReport(missingRecheck)),
    true,
  );
});

test("window-session skip telemetry stays honest and requires bounded exhaustion", () => {
  assert.equal(
    validateMacosAccessibilityEventsRawReport(
      validRawSkipped("window-session"),
    ).valid,
    true,
  );

  const missing = validRawSkipped("window-session");
  missing.activationEvidence = null;
  assert.equal(
    hasError(
      validateMacosAccessibilityEventsRawReport(missing),
      "must be present for window-session skip after window creation",
    ),
    true,
  );

  const missingBudget = validRawSkipped("window-session");
  missingBudget.activationEvidence.budgetExhausted = false;
  missingBudget.activationEvidence.keyWindowRecheckBudgetExhausted = false;
  assert.equal(
    hasError(
      validateMacosAccessibilityEventsRawReport(missingBudget),
      "must report initial or pre-action budget exhaustion",
    ),
    true,
  );

  const fabricatedReady = validRawSkipped("window-session");
  fabricatedReady.activationEvidence.keyWindowReadyObserved = true;
  assert.equal(
    hasError(
      validateMacosAccessibilityEventsRawReport(fabricatedReady),
      "keyWindowReadyObserved must be false",
    ),
    true,
  );

  const earlySessionSkip = validRawSkipped("window-session", {
    cleanup: windowOnlyCleanup(),
    activationEvidence: null,
  });
  earlySessionSkip.skipEvidence.cleanup = windowOnlyCleanup();
  earlySessionSkip.skipEvidence.cleanup.windowCreated = false;
  earlySessionSkip.skipEvidence.cleanup.windowClosed = false;
  assert.equal(
    validateMacosAccessibilityEventsRawReport(earlySessionSkip).valid,
    true,
    validateMacosAccessibilityEventsRawReport(earlySessionSkip).errors.join(
      "; ",
    ),
  );
});

test("activation runtime failures fail closed while unrelated failures may omit activation", () => {
  const runtime = validRawFailed({
    stage: "runtime",
    detail:
      "NSApplication setActivationPolicy:Regular returned false during bounded key-window activation",
    cleanup: windowOnlyCleanup(),
    activationEvidence: activationRuntimeFailureEvidence(),
  });
  assert.equal(
    validateMacosAccessibilityEventsRawReport(runtime).valid,
    true,
    validateMacosAccessibilityEventsRawReport(runtime).errors.join("; "),
  );

  const notFailed = clone(runtime);
  notFailed.activationEvidence.activationFailed = false;
  assert.equal(
    hasError(
      validateMacosAccessibilityEventsRawReport(notFailed),
      "activationFailed must be true for activation-runtime failure evidence",
    ),
    true,
  );

  const wrongStage = clone(runtime);
  wrongStage.stage = "announce";
  assert.equal(
    hasError(
      validateMacosAccessibilityEventsRawReport(wrongStage),
      "activationFailed must be paired with failure stage \"runtime\"",
    ),
    true,
  );

  const unrelatedRuntime = validRawFailed({
    stage: "runtime",
    detail: "NSProcessInfo operatingSystemVersionString was empty",
    cleanup: windowOnlyCleanup(),
    activationEvidence: null,
  });
  assert.equal(
    validateMacosAccessibilityEventsRawReport(unrelatedRuntime).valid,
    true,
  );
});

test("cleanup requires activation policy restoration and monitor invalidation", () => {
  const raw = validRawSkipped("observer-registration");
  raw.skipEvidence.cleanup.activationPolicyRestored = false;
  assert.equal(
    hasError(
      validateMacosAccessibilityEventsRawReport(raw),
      "activationPolicyRestored must be true",
    ),
    true,
  );
  raw.skipEvidence.cleanup.activationPolicyRestored = true;
  raw.skipEvidence.cleanup.activationMonitorInvalidated = false;
  assert.equal(
    hasError(
      validateMacosAccessibilityEventsRawReport(raw),
      "activationMonitorInvalidated must be true",
    ),
    true,
  );
});

test("raw passed without observation is rejected", () => {
  const raw = validRawPassed();
  raw.observation = null;
  const result = validateMacosAccessibilityEventsRawReport(raw);
  assert.equal(result.valid, false);
  assert.equal(hasError(result, "observation must be present"), true);
});

test("raw passed carrying SKIP or FAIL reason or non-null stage is rejected", () => {
  const skipReason = validRawPassed();
  skipReason.reason = `SKIP: ${skipReason.reason}`;
  assert.equal(hasError(validateMacosAccessibilityEventsRawReport(skipReason), "must not carry a SKIP or FAIL prefix"), true);

  const failReason = validRawPassed();
  failReason.reason = `FAIL: ${failReason.reason}`;
  assert.equal(hasError(validateMacosAccessibilityEventsRawReport(failReason), "must not carry a SKIP or FAIL prefix"), true);

  const stage = validRawPassed();
  stage.stage = "runtime";
  assert.equal(hasError(validateMacosAccessibilityEventsRawReport(stage), "stage must be null for passed"), true);
});

test("raw passed probeCode must match passed status", () => {
  const raw = validRawPassed();
  raw.probeCode = 2;
  assert.equal(hasError(validateMacosAccessibilityEventsRawReport(raw), "probeCode must be 1"), true);
});

test("raw skipped carrying observation, checksum-era fields, or failure evidence is rejected", () => {
  const raw = validRawSkipped("window-session");
  raw.observation = validObservation();
  assert.equal(hasError(validateMacosAccessibilityEventsRawReport(raw), "observation must be null for skipped"), true);

  const withFailure = validRawSkipped("window-session");
  withFailure.failureEvidence = { detail: "x", cleanup: null };
  assert.equal(hasError(validateMacosAccessibilityEventsRawReport(withFailure), "failureEvidence must be null for skipped"), true);
});

test("raw skip reason must be explicit and consistent", () => {
  const raw = validRawSkipped("window-session");
  raw.reason = "environment unavailable";
  assert.equal(hasError(validateMacosAccessibilityEventsRawReport(raw), 'must start with "SKIP: "'), true);

  const unknownStage = validRawSkipped("window-session");
  unknownStage.stage = "not-a-stage";
  assert.equal(hasError(validateMacosAccessibilityEventsRawReport(unknownStage), "known skip stage"), true);

  const macStageWithPlatformReason = validRawSkipped("window-session", {
    reasonDetail: "requires a macOS host runner (platform=linux)",
  });
  assert.equal(hasError(validateMacosAccessibilityEventsRawReport(macStageWithPlatformReason), "contradicts macOS probe stage"), true);
});

test("raw skip cleanup must be recorded for non-null cleanup stages", () => {
  const raw = validRawSkipped("observer-registration");
  raw.skipEvidence.cleanup = null;
  assert.equal(hasError(validateMacosAccessibilityEventsRawReport(raw), "cleanup must be recorded"), true);
});

test("raw failed with SKIP reason or missing cleanup is rejected", () => {
  const raw = validRawFailed();
  raw.reason = "SKIP: environment unavailable";
  assert.equal(hasError(validateMacosAccessibilityEventsRawReport(raw), 'must start with "FAIL: "'), true);

  const noCleanup = validRawFailed();
  noCleanup.failureEvidence.cleanup = null;
  assert.equal(hasError(validateMacosAccessibilityEventsRawReport(noCleanup), "cleanup must be recorded"), true);
});

test("missing, duplicate, or unexpected delivered events fail closed", () => {
  const missing = mutateObservation(observation => {
    observation.deliveredEvents.events.pop();
    observation.deliveredEvents.callbackCount = 1;
    observation.deliveredEvents.events[0].callbackSequence = 1;
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(missing))), true);

  const duplicate = mutateObservation(observation => {
    observation.deliveredEvents.events = [
      clone(observation.deliveredEvents.events[0]),
      clone(observation.deliveredEvents.events[0]),
    ];
    observation.deliveredEvents.events[1].callbackSequence = 2;
  });
  const duplicateResult = validateMacosAccessibilityEventsRawReport(
    rawWithObservation(duplicate),
  );
  assert.equal(invalid(duplicateResult), true);
  assert.equal(hasError(duplicateResult, "notificationName must be"), true);

  const unexpected = mutateObservation(observation => {
    observation.deliveredEvents.events[1].notificationName = "AXFocusMoved";
    observation.deliveredEvents.events[1].correlation =
      clone(observation.deliveredEvents.events[0].correlation);
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(unexpected))), true);
});

test("unexpected extra callback or stale callback counts fail closed", () => {
  const extra = mutateObservation(observation => {
    observation.deliveredEvents.callbackCount = 3;
  });
  assert.equal(hasError(validateMacosAccessibilityEventsRawReport(rawWithObservation(extra)), "callbackCount must be 2"), true);

  const noCount = mutateObservation(observation => {
    observation.deliveredEvents.callbackCount = 1;
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(noCount))), true);
});

test("announcement message and priority mismatches fail closed", () => {
  const message = mutateObservation(observation => {
    observation.deliveredEvents.events[0].payload.message = "Status ready now";
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(message))), true);

  const priority = mutateObservation(observation => {
    observation.deliveredEvents.events[0].payload.priorityValue = 90;
    observation.deliveredEvents.events[0].payload.priorityLevel = "high";
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(priority))), true);

  const legacyFloatPriority = mutateObservation(observation => {
    observation.deliveredEvents.events[0].payload.priorityValue = 0.5;
    observation.deliveredEvents.events[0].payload.priorityLevel = "medium";
  });
  assert.equal(
    invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(legacyFloatPriority))),
    true,
  );

  const badLevel = mutateObservation(observation => {
    observation.deliveredEvents.events[0].payload.priorityLevel = "low";
  });
  const badLevelResult = validateMacosAccessibilityEventsRawReport(rawWithObservation(badLevel));
  assert.equal(invalid(badLevelResult), true);
  assert.equal(hasError(badLevelResult, "priorityLevel must match priorityValue"), true);
});

test("unobserved payload keys are rejected when claimed announced payload differs", () => {
  const observation = mutateObservation(observation => {
    observation.deliveredEvents.events[0].payload.rawKeys = ["AXAnnouncementKey"];
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(observation))), true);
});

test("focus payload and element provenance mismatches fail closed", () => {
  const missingPayload = mutateObservation(observation => {
    observation.deliveredEvents.events[1].payload.infoDictionaryPresent = false;
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(missingPayload))), true);

  const payload = mutateObservation(observation => {
    observation.deliveredEvents.events[1].payload.infoDictionaryPresent = true;
    observation.deliveredEvents.events[1].payload.rawKeys = ["AXAnnouncementKey"];
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(payload))), true);

  const message = mutateObservation(observation => {
    observation.deliveredEvents.events[1].payload.messageObserved = true;
    observation.deliveredEvents.events[1].payload.message = "Status ready";
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(message))), true);

  const priority = mutateObservation(observation => {
    observation.deliveredEvents.events[1].payload.priorityObserved = true;
    observation.deliveredEvents.events[1].payload.priorityValue = 50;
    observation.deliveredEvents.events[1].payload.priorityType = "number";
    observation.deliveredEvents.events[1].payload.priorityLevel = "medium";
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(priority))), true);

  const role = mutateObservation(observation => {
    observation.deliveredEvents.events[1].affectedElement.role = "AXApplication";
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(role))), true);

  const title = mutateObservation(observation => {
    observation.deliveredEvents.events[1].affectedElement.title = "Save now";
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(title))), true);

  const focused = mutateObservation(observation => {
    observation.deliveredEvents.events[1].affectedElement.focused = false;
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(focused))), true);

  const pid = mutateObservation(observation => {
    observation.deliveredEvents.events[1].affectedElement.pidMatchesObserverTarget = false;
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(pid))), true);
});

test("callback errors fail closed and must equal the declared count", () => {
  const errorEvent = mutateObservation(observation => {
    const event = observation.deliveredEvents.events[0];
    event.callbackErrors = [{
      operation: "AXUIElementCopyAttributeValue(AXRole)",
      errorCode: -25212,
      errorName: "kAXErrorNoValue",
    }];
    event.callbackErrorCount = 1;
    observation.deliveredEvents.callbackErrorCount = 1;
  });
  const result = validateMacosAccessibilityEventsRawReport(
    rawWithObservation(errorEvent),
  );
  assert.equal(invalid(result), true);
  assert.equal(hasError(result, "callbackErrorCount must be 0"), true);

  const staleCount = mutateObservation(observation => {
    const event = observation.deliveredEvents.events[1];
    event.callbackErrors = [{
      operation: "AXUIElementCopyAttributeValue(AXTitle)",
      errorCode: -25205,
      errorName: "kAXErrorAttributeUnsupported",
    }];
    event.callbackErrorCount = 0;
    observation.deliveredEvents.callbackErrorCount = 1;
  });
  const staleResult = validateMacosAccessibilityEventsRawReport(
    rawWithObservation(staleCount),
  );
  assert.equal(hasError(staleResult, "callbackErrorCount must equal callbackErrors.length"), true);
});

test("observer registration failures or wrong targets fail closed", () => {
  const error = mutateObservation(observation => {
    observation.observer.registrations[1].errorCode = -25211;
    observation.observer.registrations[1].errorName = "kAXErrorAPIDisabled";
    observation.observer.registrations[1].succeeded = false;
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(error))), true);

  const target = mutateObservation(observation => {
    observation.observer.registrations[1].target = "retained-button-element";
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(target))), true);

  const missingRegistration = mutateObservation(observation => {
    observation.observer.registrations.pop();
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(missingRegistration))), true);
});

test("observer setup contradictions and callback overflow fail closed", () => {
  const overflow = mutateObservation(observation => {
    observation.observer.overflowed = true;
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(overflow))), true);

  const timedOut = mutateObservation(observation => {
    observation.observer.pumpTimedOut = true;
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(timedOut))), true);

  const pid = mutateObservation(observation => {
    observation.observer.observerTargetPidMatchesSelf = false;
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(pid))), true);

  const trustedType = mutateObservation(observation => {
    observation.observer.axIsProcessTrusted = "yes";
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(trustedType))), true);
});

test("cleanup retained handles, detach reason, observer/source/window state fail closed on pass", () => {
  const retained = mutateObservation(observation => {
    observation.cleanup.retainedHandlesAfterDispose[1].retained = true;
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(retained))), true);

  const count = mutateObservation(observation => {
    observation.cleanup.retainedElementsBeforeDispose = 2;
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(count))), true);

  const detach = mutateObservation(observation => {
    observation.cleanup.bridgeDetachReason = "still attached";
    observation.cleanup.bridgeDetachVerified = false;
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(detach))), true);

  const source = mutateObservation(observation => {
    observation.cleanup.runLoopSourceRemoved = false;
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(source))), true);

  const window = mutateObservation(observation => {
    observation.cleanup.windowClosed = false;
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(window))), true);

  const after = mutateObservation(observation => {
    observation.cleanup.retainedElementsAfterDispose = 1;
  });
  assert.equal(hasError(validateMacosAccessibilityEventsRawReport(rawWithObservation(after)), "retainedElementsAfterDispose must be 0"), true);
});

test("adapter publish/announce/focus return facts are recorded but cannot substitute for delivery", () => {
  const accepted = mutateObservation(observation => {
    observation.adapter.announceAccepted = false;
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(accepted))), true);

  const noBridge = mutateObservation(observation => {
    observation.adapter.bridgeHandleCreated = false;
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(noBridge))), true);

  const raw = validRawPassed();
  raw.observation.deliveredEvents.events = [];
  raw.observation.deliveredEvents.callbackCount = 0;
  raw.observation.observer.settleCompleted = true;
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(raw)), true);
});

test("tree, request, runtime and host setup facts must match the bounded contract", () => {
  const tree = mutateObservation(observation => {
    observation.tree.nodes[2].liveRegion = "assertive";
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(tree))), true);

  const request = mutateObservation(observation => {
    observation.requests.announce.priorityValue = 90;
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(request))), true);

  const host = mutateObservation(observation => {
    observation.hostSetup.windowKey = false;
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(host))), true);

  const runtime = mutateObservation(observation => {
    observation.runtime.macosVersion = "not-a-version";
  });
  assert.equal(invalid(validateMacosAccessibilityEventsRawReport(rawWithObservation(runtime))), true);
});

test("normalized passed report validates with canonical checksum", () => {
  const report = passedReport();
  const result = validateMacosAccessibilityEventsReport(report);
  assert.equal(result.valid, true, result.errors.join("; "));
  assert.equal(report.evidenceBoundary, PASS_BOUNDARY);
});

test("normalized passed report checksum mismatch and non-claim claims fail closed", () => {
  const checksum = passedReport();
  checksum.checksum = "0".repeat(64);
  const checksumResult = validateMacosAccessibilityEventsReport(checksum);
  assert.equal(invalid(checksumResult), true);
  assert.equal(hasError(checksumResult, "checksum does not match"), true);

  const claims = passedReport();
  claims.claims.voiceOverOrScreenReaderObserved = true;
  assert.equal(invalid(validateMacosAccessibilityEventsReport(claims)), true);

  const boundary = passedReport();
  boundary.evidenceBoundary = SKIP_BOUNDARY;
  assert.equal(invalid(validateMacosAccessibilityEventsReport(boundary)), true);
});

test("normalized passed report recomputes canonical checksum over normalized events", () => {
  const observation = validObservation();
  observation.deliveredEvents.events = [...observation.deliveredEvents.events].reverse();
  observation.deliveredEvents.events[0].callbackSequence = 2;
  observation.deliveredEvents.events[1].callbackSequence = 1;
  const report = passedReport(observation);
  assert.equal(
    report.checksum,
    observationChecksum(canonicalObservation(observation)),
  );
  const result = validateMacosAccessibilityEventsReport(report);
  assert.equal(result.valid, true, result.errors.join("; "));
});

test("normalized skipped report validates with null events and no checksum", () => {
  const report = skippedReport({ stage: "tooling" });
  const result = validateMacosAccessibilityEventsReport(report);
  assert.equal(result.valid, true, report.errors?.join("; ") ?? result.errors.join("; "));
  assert.equal(report.observation, null);
  assert.equal(report.evidenceBoundary, SKIP_BOUNDARY);
});

test("normalized skipped report rejects event fields, checksum, non-false claims and contradictions", () => {
  const observation = skippedReport();
  observation.observation = validObservation();
  assert.equal(invalid(validateMacosAccessibilityEventsReport(observation)), true);

  const checksum = skippedReport();
  checksum.checksum = "a".repeat(64);
  assert.equal(invalid(validateMacosAccessibilityEventsReport(checksum)), true);

  const claims = skippedReport();
  claims.claims.deliveredAnnouncementObserved = true;
  assert.equal(invalid(validateMacosAccessibilityEventsReport(claims)), true);

  const contradiction = skippedReport({
    stage: "window-session",
    reasonDetail: "events were delivered to AXObserver callbacks; no key window",
  });
  const contradictionResult = validateMacosAccessibilityEventsReport(contradiction);
  assert.equal(invalid(contradictionResult), true);
  assert.equal(hasError(contradictionResult, "contradictory"), true);

  const stage = skippedReport({
    stage: "window-session",
    reasonDetail: "macOS probe requires a macOS host runner (platform=linux)",
  });
  const stageResult = validateMacosAccessibilityEventsReport(stage);
  assert.equal(invalid(stageResult), true);
  assert.equal(hasError(stageResult, "contradicts macOS stage"), true);

  const platform = skippedReport({
    stage: "platform",
    reasonDetail: "requires a macOS host runner (platform=macos)",
    platform: "macos",
  });
  assert.equal(invalid(validateMacosAccessibilityEventsReport(platform)), true);
});

test("normalized skipped cleanup must be consistent, and null only for allowed stages", () => {
  const window = skippedReport({ stage: "window-session", cleanup: null });
  assert.equal(invalid(validateMacosAccessibilityEventsReport(window)), true);

  const retained = skippedReport({
    stage: "delivered-events-unobserved",
    reasonDetail:
      "AXObserver callbacks did not observe any delivered notification within the bounded pump",
    cleanup: clone(validObservation().cleanup),
  });
  assert.equal(validateMacosAccessibilityEventsReport(retained).valid, true);
  retained.skipEvidence.cleanup.retainedElementsAfterDispose = 1;
  assert.equal(invalid(validateMacosAccessibilityEventsReport(retained)), true);

  const contradiction = skippedReport({
    stage: "appkit-init",
    reasonDetail: "macOS AppKit availability probe failed and events were delivered",
    cleanup: null,
  });
  assert.equal(invalid(validateMacosAccessibilityEventsReport(contradiction)), true);
});

test("normalized failed report validates and rejects SKIP reasons, pass boundaries, events and claims", () => {
  const report = failedReport({ stage: "validation", cleanup: null });
  assert.equal(validateMacosAccessibilityEventsReport(report).valid, true);

  const skipReason = failedReport();
  skipReason.reason = "SKIP: environment unavailable";
  assert.equal(validateMacosAccessibilityEventsReport(skipReason).valid, false);

  const boundary = failedReport();
  boundary.evidenceBoundary = PASS_BOUNDARY;
  assert.equal(validateMacosAccessibilityEventsReport(boundary).valid, false);

  const observation = failedReport();
  observation.observation = validObservation();
  assert.equal(validateMacosAccessibilityEventsReport(observation).valid, false);

  const claims = failedReport();
  claims.claims.deliveredFocusObserved = true;
  assert.equal(validateMacosAccessibilityEventsReport(claims).valid, false);
});

test("summary fixtures validate for passed, skipped and failed statuses", () => {
  const passed = summaryFor(passedReport());
  assert.equal(validateMacosAccessibilityEventsSummary(passed).valid, true, validateMacosAccessibilityEventsSummary(passed).errors.join("; "));

  const skipped = summaryFor(skippedReport(), "skipped");
  assert.equal(validateMacosAccessibilityEventsSummary(skipped).valid, true, validateMacosAccessibilityEventsSummary(skipped).errors.join("; "));

  const failed = summaryFor(failedReport(), "failed");
  const failedResult = validateMacosAccessibilityEventsSummary(failed);
  assert.equal(failedResult.valid, true, failedResult.errors.join("; "));
});

test("summary status semantics reject skipped-to-passed conversion and wrong exit codes", () => {
  const skipAsPassed = summaryFor(skippedReport(), "passed");
  skipAsPassed.evidenceBoundary = PASS_BOUNDARY;
  skipAsPassed.repeatStable = true;
  skipAsPassed.checksum = "a".repeat(64);
  skipAsPassed.repeatChecksum = "a".repeat(64);
  skipAsPassed.reason = "SKIP: macOS toolchain unavailable";
  skipAsPassed.exitCode = 0;
  assert.equal(validateMacosAccessibilityEventsSummary(skipAsPassed).valid, false);

  const failedExitZero = summaryFor(failedReport(), "failed");
  failedExitZero.exitCode = 0;
  assert.equal(validateMacosAccessibilityEventsSummary(failedExitZero).valid, false);

  const skippedWithChecksum = summaryFor(skippedReport(), "skipped");
  skippedWithChecksum.checksum = "a".repeat(64);
  assert.equal(validateMacosAccessibilityEventsSummary(skippedWithChecksum).valid, false);
});

test("report pair validates repeated passed events even when timestamps and run ids differ", () => {
  const first = passedReport();
  const second = passedReport();
  second.runId = "run-2";
  second.generatedAt = "2027-01-01T00:01:00.000Z";
  const pair = validateMacosAccessibilityEventsReportPair(first, second);
  assert.equal(pair.valid, true);
  assert.equal(pair.status, "passed");
  assert.equal(pair.repeatStable, true);
  assert.equal(pair.exitCode, 0);
});

test("repeat mismatch for checksum, canonical observation, status or skip facts fails closed", () => {
  const checksumPair = validateMacosAccessibilityEventsReportPair(
    passedReport(),
    { ...passedReport(), checksum: "b".repeat(64) },
  );
  assert.equal(checksumPair.valid, false);
  assert.equal(checksumPair.status, "failed");
  assert.equal(checksumPair.exitCode, 1);
  assert.match(checksumPair.repeatMismatch, /checksum/);

  const changedObservation = validObservation();
  changedObservation.hostSetup.activationPolicyOriginal = "regular";
  const observationPair = validateMacosAccessibilityEventsReportPair(
    passedReport(),
    passedReport(
      changedObservation,
      validActivationEvidence({ activationPolicyOriginal: "regular" }),
    ),
  );
  assert.equal(observationPair.valid, false);
  assert.match(observationPair.repeatMismatch, /checksum mismatch/);

  const statusPair = validateMacosAccessibilityEventsReportPair(
    passedReport(),
    skippedReport(),
  );
  assert.equal(statusPair.valid, false);
  assert.match(statusPair.repeatMismatch, /status mismatch/);

  const firstSkip = skippedReport({
    stage: "observer-registration",
    reasonDetail:
      "AXObserverAddNotification registration failed; AX API disabled/denied",
    cleanup: clone(validObservation().cleanup),
  });
  const secondSkip = skippedReport({
    stage: "observer-registration",
    reasonDetail:
      "AXObserverAddNotification registration failed; AX API disabled/denied",
    cleanup: clone(validObservation().cleanup),
  });
  secondSkip.generatedAt = "2027-01-01T00:05:00.000Z";
  assert.equal(validateMacosAccessibilityEventsReportPair(firstSkip, secondSkip).valid, true);
  firstSkip.skipEvidence.cleanup.retainedElementsAfterDispose = 1;
  assert.equal(validateMacosAccessibilityEventsReportPair(firstSkip, secondSkip).valid, false);
});

test("repeat comparison ignores volatile activation telemetry but rejects deterministic changes", () => {
  const secondPassed = passedReport(
    validObservation(),
    validActivationEvidence({
      attemptCount: 7,
      elapsedMs: 900,
      diagnosticsEmitted: 3,
      diagnosticsSuppressed: 4,
      keyWindowRecheckAttemptCount: 5,
      keyWindowRecheckElapsedMs: 500,
    }),
  );
  const passedPair = validateMacosAccessibilityEventsReportPair(
    passedReport(),
    secondPassed,
  );
  assert.equal(passedPair.valid, true, passedPair.errors.join("; "));

  const changedPolicyObservation = validObservation();
  changedPolicyObservation.hostSetup.activationPolicyOriginal = "regular";
  const policyPair = validateMacosAccessibilityEventsReportPair(
    passedReport(),
    passedReport(
      changedPolicyObservation,
      validActivationEvidence({ activationPolicyOriginal: "regular" }),
    ),
  );
  assert.equal(policyPair.valid, false);
  assert.match(policyPair.repeatMismatch, /checksum mismatch/);

  const firstSkip = skippedReport({
    stage: "window-session",
    reasonDetail: SKIP_DETAIL_BY_STAGE["window-session"],
    cleanup: windowOnlyCleanup(),
    activationEvidence: windowSessionActivationEvidence(),
  });
  const secondSkip = clone(firstSkip);
  secondSkip.activationEvidence.attemptCount = 100;
  secondSkip.activationEvidence.elapsedMs = 8000;
  secondSkip.activationEvidence.diagnosticsEmitted = 6;
  secondSkip.activationEvidence.diagnosticsSuppressed = 9;
  assert.equal(
    validateMacosAccessibilityEventsReportPair(firstSkip, secondSkip).valid,
    true,
  );

  const changedSkipPolicy = clone(secondSkip);
  changedSkipPolicy.activationEvidence.activationPolicyOriginal = "regular";
  const skipPolicyPair = validateMacosAccessibilityEventsReportPair(
    firstSkip,
    changedSkipPolicy,
  );
  assert.equal(skipPolicyPair.valid, false);
  assert.match(
    skipPolicyPair.repeatMismatch,
    /activation evidence facts differ across repeating runs/,
  );
});

test("failed reports pair only when failure facts are identical", () => {
  const first = failedReport();
  const second = clone(first);
  second.generatedAt = "2027-01-01T00:03:00.000Z";
  const same = validateMacosAccessibilityEventsReportPair(first, second);
  assert.equal(same.valid, true);
  assert.equal(same.status, "failed");
  assert.equal(same.repeatStable, true);
  assert.equal(same.exitCode, 1);

  second.failureEvidence.detail = "different probe failure detail";
  const different = validateMacosAccessibilityEventsReportPair(first, second);
  assert.equal(different.valid, false);
  assert.equal(different.status, "failed");
});

test("compareMacosAccessibilityEventsReports rejects invalid normalized reports", () => {
  const invalidFirst = skippedReport({ stage: "window-session", cleanup: null });
  const comparison = compareMacosAccessibilityEventsReports(
    invalidFirst,
    skippedReport({ stage: "window-session", cleanup: null }),
  );
  assert.equal(comparison.valid, false);
  assert.equal(comparison.status, "failed");
});
