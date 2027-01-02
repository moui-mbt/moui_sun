import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  EVIDENCE_BOUNDARY,
  EVENT_LISTENER_BUS,
  LABEL_TEXT_AFTER,
  LEGACY_CLEAR_BOUNDARY_FLAGS,
  LEGACY_EVIDENCE_BOUNDARY,
  LEGACY_REQUIRED_BOUNDARY_FLAGS,
  REQUIRED_BOUNDARY_FLAGS,
  observationChecksum,
} from "../../scripts/accessibility-atspi/report-schema.mjs";
import {
  makeLegacyPassedReport,
  makeObservation,
  makePartialEventSkippedReport,
  makePassedReport,
  makeSkippedReport,
} from "./roundtrip-fixture.mjs";
import {
  compareAtspiRoundtripReports,
  validateAtspiRoundtripReport,
} from "../../scripts/accessibility-atspi/validate-report.mjs";

const clone = value => structuredClone(value);

function readEvidence(name) {
  return JSON.parse(
    readFileSync(new URL(`./evidence/${name}`, import.meta.url), "utf8"),
  );
}

function recomputeChecksum(report) {
  report.checksum = observationChecksum(report.observation);
  return report;
}

function passedPair() {
  return [
    makePassedReport({
      runId: "run-1",
      runtimeDir: "/tmp/moui-atspi-first",
      display: ":101",
      appPid: 900101,
      clientPid: 900102,
      generatedAt: "2026-12-30T00:00:00.000Z",
    }),
    makePassedReport({
      runId: "run-2",
      runtimeDir: "/tmp/moui-atspi-second",
      display: ":102",
      appPid: 900201,
      clientPid: 900202,
      generatedAt: "2026-12-30T00:00:01.000Z",
    }),
  ];
}

test("pins the exact bounded evidence boundary", () => {
  assert.equal(
    EVIDENCE_BOUNDARY,
    "xvfb-private-dbus-atspi2-round-trip-and-event-delivery-not-physical-desktop-not-screen-reader-certification",
  );
  assert.equal(
    LEGACY_EVIDENCE_BOUNDARY,
    "xvfb-private-dbus-atspi2-round-trip-not-physical-desktop-not-screen-reader-certification",
  );
  const report = makePassedReport();
  report.evidenceBoundary = "physical-desktop-L3";
  const result = validateAtspiRoundtripReport(report);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes("report.evidenceBoundary")));
});

test("requires event-delivery boundary and claims for passed delivered-event reports", () => {
  const legacyObserved = makeLegacyPassedReport();
  assert.equal(validateAtspiRoundtripReport(legacyObserved).valid, true);
  assert.equal(legacyObserved.evidenceBoundary, LEGACY_EVIDENCE_BOUNDARY);
  assert.deepEqual(legacyObserved.claims, LEGACY_REQUIRED_BOUNDARY_FLAGS);

  const eventsAtLegacyBoundary = makePassedReport();
  eventsAtLegacyBoundary.evidenceBoundary = LEGACY_EVIDENCE_BOUNDARY;
  eventsAtLegacyBoundary.claims = clone(LEGACY_REQUIRED_BOUNDARY_FLAGS);
  eventsAtLegacyBoundary.observation.flags = clone(
    LEGACY_REQUIRED_BOUNDARY_FLAGS,
  );
  recomputeChecksum(eventsAtLegacyBoundary);
  const legacyResult = validateAtspiRoundtripReport(eventsAtLegacyBoundary);
  assert.equal(legacyResult.valid, false);
  assert.ok(
    legacyResult.errors.some(error => error.includes("must be an empty array")),
  );

  const legacyObservationAtNewBoundary = makeLegacyPassedReport();
  legacyObservationAtNewBoundary.evidenceBoundary = EVIDENCE_BOUNDARY;
  legacyObservationAtNewBoundary.claims = clone(REQUIRED_BOUNDARY_FLAGS);
  legacyObservationAtNewBoundary.observation.flags = clone(
    REQUIRED_BOUNDARY_FLAGS,
  );
  recomputeChecksum(legacyObservationAtNewBoundary);
  const newBoundaryResult = validateAtspiRoundtripReport(
    legacyObservationAtNewBoundary,
  );
  assert.equal(newBoundaryResult.valid, false);
  assert.ok(
    newBoundaryResult.errors.some(error =>
      error.includes("unrelatedEvents is missing"),
    ),
  );
});

test("accepts a passed report with complete query and action evidence", () => {
  const first = makePassedReport({ runId: "run-1" });
  const second = makePassedReport({
    runId: "run-2",
    runtimeDir: "/tmp/moui-atspi-other",
    display: ":102",
  });
  assert.deepEqual(validateAtspiRoundtripReport(first), {
    valid: true,
    status: "passed",
    errors: [],
  });
  assert.deepEqual(validateAtspiRoundtripReport(second), {
    valid: true,
    status: "passed",
    errors: [],
  });
});

test("accepts the deterministic delivered-event list with exact gate counts", () => {
  const report = makePassedReport();
  const events = report.observation.events;
  assert.deepEqual(
    events.map(entry => entry.eventType),
    [
      "object:property-change:accessible-name",
      "object:text-changed:delete",
      "object:text-changed:insert",
    ],
  );
  assert.deepEqual(events[0].source, {
    scope: "probe-label",
    accessibleRoot: "0",
    treePath: "0/0/1",
    roleId: "label",
  });
  assert.deepEqual(events[0].payload, {
    value: LABEL_TEXT_AFTER,
    accessibleName: LABEL_TEXT_AFTER,
    accessibleText: LABEL_TEXT_AFTER,
    changeKind: "accessible-name",
    offset: null,
    length: null,
  });
  assert.deepEqual(events[1].payload, {
    value: "Probe status: idle",
    accessibleName: LABEL_TEXT_AFTER,
    accessibleText: LABEL_TEXT_AFTER,
    changeKind: "delete",
    offset: 0,
    length: "Probe status: idle".length,
  });
  assert.deepEqual(events[2].payload, {
    value: LABEL_TEXT_AFTER,
    accessibleName: LABEL_TEXT_AFTER,
    accessibleText: LABEL_TEXT_AFTER,
    changeKind: "insert",
    offset: 0,
    length: LABEL_TEXT_AFTER.length,
  });
  assert.deepEqual(report.observation.eventListener, {
    implementation: "Atspi.EventListener.new(callback)+register(eventType)",
    registeredBeforeAction: true,
    registrationStatus: [
      {
        eventType: "object:property-change:accessible-name",
        registered: true,
      },
      { eventType: "object:state-changed", registered: true },
      { eventType: "object:text-changed", registered: true },
    ],
    requiredEventTypes: [
      "object:property-change:accessible-name",
      "object:text-changed",
    ],
    allRequiredRegistrationsAccepted: true,
    listenerBus: EVENT_LISTENER_BUS,
    listenerBusVerified: true,
    pollingInferenceUsed: false,
    rawEventCount: 3,
    scopedEventCount: 3,
    unrelatedEventCount: 0,
    callbackErrorCount: 0,
    gateSatisfied: true,
    gateEventCount: 2,
    matchingEventTypes: [
      "object:property-change:accessible-name",
      "object:text-changed:insert",
    ],
  });
  assert.equal(report.observation.eventObservationUsed, true);
  assert.equal(report.claims.deliveredAccessibilityEventsObserved, true);
  assert.deepEqual(validateAtspiRoundtripReport(report), {
    valid: true,
    status: "passed",
    errors: [],
  });
});

test("records unrelated delivered events separately without using them as gate evidence", () => {
  const report = makePassedReport();
  const unrelated = {
    type: "object:property-change",
    eventType: "object:property-change:accessible-name",
    detail: "accessible-name",
    propertyName: "accessible-name",
    source: {
      scope: "probe-app-unrelated",
      accessibleRoot: "0",
      treePath: "0/0/0",
      roleId: "push-button",
    },
    payload: {
      value: "Activate probe",
      accessibleName: "Activate probe",
      accessibleText: null,
      changeKind: "accessible-name",
      offset: null,
      length: null,
    },
  };
  report.observation.unrelatedEvents = [unrelated];
  report.observation.eventListener.rawEventCount = 4;
  report.observation.eventListener.unrelatedEventCount = 1;
  recomputeChecksum(report);
  assert.deepEqual(validateAtspiRoundtripReport(report), {
    valid: true,
    status: "passed",
    errors: [],
  });
});

test("rejects polling-only and no-listener event claims", () => {
  const pollingOnly = makePassedReport();
  pollingOnly.observation.events = [];
  pollingOnly.observation.eventObservationUsed = false;
  pollingOnly.observation.eventListener.implementation = "poll-tree-reread";
  pollingOnly.observation.eventListener.registeredBeforeAction = false;
  pollingOnly.observation.eventListener.registrationStatus.forEach(entry => {
    entry.registered = false;
  });
  pollingOnly.observation.eventListener.allRequiredRegistrationsAccepted = false;
  pollingOnly.observation.eventListener.pollingInferenceUsed = true;
  pollingOnly.observation.eventListener.rawEventCount = 0;
  pollingOnly.observation.eventListener.scopedEventCount = 0;
  pollingOnly.observation.eventListener.gateSatisfied = false;
  pollingOnly.observation.eventListener.gateEventCount = 0;
  pollingOnly.observation.eventListener.matchingEventTypes = [];
  recomputeChecksum(pollingOnly);
  const result = validateAtspiRoundtripReport(pollingOnly);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes("pollingInferenceUsed must be false")));
  assert.ok(result.errors.some(error => error.includes("events must contain delivered")));
  assert.ok(result.errors.some(error => error.includes("eventObservationUsed must be true")));
});

test("rejects fabricated or non-bus event evidence", () => {
  const nonBus = makePassedReport();
  nonBus.observation.eventListener.listenerBus = "private-session-bus";
  nonBus.observation.eventListener.listenerBusVerified = false;
  nonBus.observation.eventListener.pollingInferenceUsed = true;
  recomputeChecksum(nonBus);
  const result = validateAtspiRoundtripReport(nonBus);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes("listenerBus must be")));
  assert.ok(result.errors.some(error => error.includes("listenerBusVerified must be true")));
  assert.ok(result.errors.some(error => error.includes("pollingInferenceUsed must be false")));
});

test("rejects probe-label events attributed to an unrelated source", () => {
  const report = makePassedReport();
  report.observation.events[0].source = {
    scope: "probe-app-unrelated",
    accessibleRoot: "0",
    treePath: "0/0/0",
    roleId: "push-button",
  };
  recomputeChecksum(report);
  const result = validateAtspiRoundtripReport(report);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes('scope must be "probe-label"')));
  assert.ok(result.errors.some(error => error.includes("observed label at 0/0/1")));
});

test("rejects duplicate and unstable normalized event ordering", () => {
  const duplicate = makePassedReport();
  duplicate.observation.events.push(clone(duplicate.observation.events[2]));
  duplicate.observation.eventListener.rawEventCount = 4;
  duplicate.observation.eventListener.scopedEventCount = 4;
  duplicate.observation.eventListener.gateEventCount = 3;
  recomputeChecksum(duplicate);
  const duplicateResult = validateAtspiRoundtripReport(duplicate);
  assert.equal(duplicateResult.valid, false);
  assert.ok(duplicateResult.errors.some(error => error.includes("duplicate normalized")));

  const unstable = makePassedReport();
  const [propertyChange, deleted, inserted] = unstable.observation.events;
  unstable.observation.events = [propertyChange, inserted, deleted];
  recomputeChecksum(unstable);
  const unstableResult = validateAtspiRoundtripReport(unstable);
  assert.equal(unstableResult.valid, false);
  assert.ok(unstableResult.errors.some(error => error.includes("strictly ascending")));
});

test("rejects delivered payloads that do not match the observed label transition", () => {
  const report = makePassedReport();
  report.observation.events[0].payload.value = "Probe status: idle";
  recomputeChecksum(report);
  const result = validateAtspiRoundtripReport(report);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes("payload.value must equal")));
  assert.ok(result.errors.some(error => error.includes("gateEventCount")));
});

test("rejects missing delivered-event claim flags and extra legacy claim keys", () => {
  const missingFlag = makePassedReport();
  missingFlag.claims.deliveredAccessibilityEventsObserved = false;
  missingFlag.observation.flags.deliveredAccessibilityEventsObserved = false;
  recomputeChecksum(missingFlag);
  const result = validateAtspiRoundtripReport(missingFlag);
  assert.equal(result.valid, false);
  assert.ok(
    result.errors.some(error =>
      error.includes("deliveredAccessibilityEventsObserved must be true"),
    ),
  );

  const extraLegacyFlag = makeLegacyPassedReport();
  extraLegacyFlag.claims.deliveredAccessibilityEventsObserved = false;
  extraLegacyFlag.observation.flags.deliveredAccessibilityEventsObserved = false;
  recomputeChecksum(extraLegacyFlag);
  const legacyResult = validateAtspiRoundtripReport(extraLegacyFlag);
  assert.equal(legacyResult.valid, false);
  assert.ok(legacyResult.errors.some(error => error.includes("not part of the schema")));
});

test("requires the observed accessible query tree and deterministic nodes", () => {
  const missingTree = makePassedReport();
  delete missingTree.observation.tree;
  recomputeChecksum(missingTree);
  assert.equal(validateAtspiRoundtripReport(missingTree).valid, false);
  assert.ok(
    validateAtspiRoundtripReport(missingTree).errors.some(error =>
      error.includes("report.observation.tree"),
    ),
  );

  const fabricatedRole = makePassedReport();
  fabricatedRole.observation.tree.before[2].roleId = "button";
  fabricatedRole.observation.tree.before[2].roleName = "button";
  recomputeChecksum(fabricatedRole);
  const roleResult = validateAtspiRoundtripReport(fabricatedRole);
  assert.equal(roleResult.valid, false);
  assert.ok(roleResult.errors.some(error => error.includes("roleId")));

  const fabricatedName = makePassedReport();
  fabricatedName.observation.tree.before[0].name = "Fabricated Window";
  fabricatedName.observation.tree.after[0].name = "Fabricated Window";
  recomputeChecksum(fabricatedName);
  const nameResult = validateAtspiRoundtripReport(fabricatedName);
  assert.equal(nameResult.valid, false);
  assert.ok(nameResult.errors.some(error => error.includes("root frame name")));
});

test("requires action invocation evidence through the button Action interface", () => {
  const notInvoked = makePassedReport();
  notInvoked.observation.buttonAction.invoked = false;
  recomputeChecksum(notInvoked);
  const notInvokedResult = validateAtspiRoundtripReport(notInvoked);
  assert.equal(notInvokedResult.valid, false);
  assert.ok(
    notInvokedResult.errors.some(error => error.includes("invoked must be true")),
  );

  const notReturned = makePassedReport();
  notReturned.observation.buttonAction.returned = false;
  recomputeChecksum(notReturned);
  assert.equal(validateAtspiRoundtripReport(notReturned).valid, false);

  const wrongAction = makePassedReport();
  wrongAction.observation.buttonAction.actionName = "trigger";
  recomputeChecksum(wrongAction);
  const wrongActionResult = validateAtspiRoundtripReport(wrongAction);
  assert.equal(wrongActionResult.valid, false);
  assert.ok(wrongActionResult.errors.some(error => error.includes('must be "click"')));

  const noActions = makePassedReport();
  noActions.observation.tree.before[2].actions = [];
  noActions.observation.tree.after[2].actions = [];
  noActions.observation.buttonAction.availableActions = [];
  noActions.observation.buttonAction.actionCount = 0;
  recomputeChecksum(noActions);
  assert.equal(validateAtspiRoundtripReport(noActions).valid, false);
});

test("requires observed label accessible name and text change after the action", () => {
  const unchangedOutput = makePassedReport();
  unchangedOutput.observation.tree.after[3].name = "Probe status: idle";
  unchangedOutput.observation.tree.after[3].text = "Probe status: idle";
  unchangedOutput.observation.stateChange.labelNameAfter = "Probe status: idle";
  unchangedOutput.observation.stateChange.labelTextAfter = "Probe status: idle";
  unchangedOutput.observation.stateChange.nameChanged = false;
  unchangedOutput.observation.stateChange.textChanged = false;
  unchangedOutput.observation.stateChange.changed = false;
  recomputeChecksum(unchangedOutput);
  const result = validateAtspiRoundtripReport(unchangedOutput);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes("label accessible name after action")));
  assert.ok(result.errors.some(error => error.includes("nameChanged must be true")));
  assert.ok(result.errors.some(error => error.includes("changed must be true")));

  const inconsistentStates = makePassedReport();
  inconsistentStates.observation.stateChange.labelStatesAfter = [
    "enabled",
    "sensitive",
    "visible",
  ];
  recomputeChecksum(inconsistentStates);
  assert.equal(validateAtspiRoundtripReport(inconsistentStates).valid, false);
});

test("rejects fabricated checksums, promoted boundary claims, and inconsistent environment", () => {
  const badChecksum = makePassedReport();
  badChecksum.checksum = "123";
  const checksumResult = validateAtspiRoundtripReport(badChecksum);
  assert.equal(checksumResult.valid, false);
  assert.ok(checksumResult.errors.some(error => error.includes("does not equal FNV-1a64")));

  const promoted = makePassedReport();
  promoted.claims.screenReaderCertified = true;
  promoted.observation.flags.screenReaderCertified = true;
  recomputeChecksum(promoted);
  const promotedResult = validateAtspiRoundtripReport(promoted);
  assert.equal(promotedResult.valid, false);
  assert.ok(
    promotedResult.errors.some(error =>
      error.includes("screenReaderCertified must be false"),
    ),
  );

  const leftover = makePassedReport();
  leftover.environment.runtime.leftoverPidsAfterExit = [4242];
  leftover.environment.cleanup.complete = false;
  const leftoverResult = validateAtspiRoundtripReport(leftover);
  assert.equal(leftoverResult.valid, false);
  assert.ok(leftoverResult.errors.some(error => error.includes("leftoverPidsAfterExit")));
  assert.ok(leftoverResult.errors.some(error => error.includes("cleanup.complete")));

  const sharedBus = makePassedReport();
  sharedBus.environment.dbus.sessionBusAddress =
    sharedBus.environment.dbus.parentSessionBusAddress;
  sharedBus.environment.dbus.childSessionBusAddressDiffersFromParent = false;
  assert.equal(validateAtspiRoundtripReport(sharedBus).valid, false);

  const wrongRuntime = makePassedReport();
  wrongRuntime.environment.dbus.accessibilityBusAddress =
    "unix:path=/run/user/1000/at-spi/bus_101";
  wrongRuntime.environment.dbus.accessibilityBusAddressUnderPrivateRuntimeDir = false;
  assert.equal(validateAtspiRoundtripReport(wrongRuntime).valid, false);
});

test("does not accept missing evidence keys as a partial passed observation", () => {
  const partial = makePassedReport();
  partial.observation.buttonAction = null;
  partial.observation.stateChange = null;
  recomputeChecksum(partial);
  const result = validateAtspiRoundtripReport(partial);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes("buttonAction must be an object")));

  const missingKey = clone(makePassedReport());
  delete missingKey.observation.discovery;
  recomputeChecksum(missingKey);
  assert.equal(validateAtspiRoundtripReport(missingKey).valid, false);

  const extraObservedFlag = makePassedReport();
  extraObservedFlag.observation.flags.mobileBridgeObserved = true;
  extraObservedFlag.claims.mobileBridgeObserved = true;
  recomputeChecksum(extraObservedFlag);
  assert.equal(validateAtspiRoundtripReport(extraObservedFlag).valid, false);
});

test("accepts explicit SKIP reports and rejects malformed or promoted skips", () => {
  const skipped = makeSkippedReport();
  assert.equal(skipped.evidenceBoundary, LEGACY_EVIDENCE_BOUNDARY);
  assert.deepEqual(skipped.claims, LEGACY_CLEAR_BOUNDARY_FLAGS);
  assert.deepEqual(validateAtspiRoundtripReport(skipped), {
    valid: true,
    status: "skipped",
    errors: [],
  });

  const invalidStage = makeSkippedReport({ stage: "unknown-stage" });
  assert.equal(validateAtspiRoundtripReport(invalidStage).valid, false);

  const missingPrefix = makeSkippedReport({ reason: "display unavailable" });
  assert.equal(validateAtspiRoundtripReport(missingPrefix).valid, false);

  const withObservation = makeSkippedReport();
  withObservation.observation = makeObservation();
  assert.equal(validateAtspiRoundtripReport(withObservation).valid, false);

  const promotedSkip = makeSkippedReport();
  promotedSkip.claims.platformAccessibilityRoundtripObserved = true;
  assert.equal(validateAtspiRoundtripReport(promotedSkip).valid, false);
});

test("accepts a fail-closed event SKIP that preserves legacy round-trip evidence", () => {
  const partial = makePartialEventSkippedReport();
  assert.equal(partial.stage, "event-delivery");
  assert.equal(partial.evidenceBoundary, LEGACY_EVIDENCE_BOUNDARY);
  assert.match(partial.reason, /^SKIP:/);
  assert.equal(partial.observation.eventObservationUsed, false);
  assert.deepEqual(partial.observation.events, []);
  assert.equal(partial.claims.platformAccessibilityRoundtripObserved, true);
  assert.equal(
    Object.hasOwn(partial.claims, "deliveredAccessibilityEventsObserved"),
    false,
  );
  assert.deepEqual(validateAtspiRoundtripReport(partial), {
    valid: true,
    status: "skipped",
    errors: [],
  });

  const promoted = makePartialEventSkippedReport();
  promoted.evidenceBoundary = EVIDENCE_BOUNDARY;
  assert.equal(validateAtspiRoundtripReport(promoted).valid, false);

  const deliveredClaim = makePartialEventSkippedReport();
  deliveredClaim.claims = clone(REQUIRED_BOUNDARY_FLAGS);
  assert.equal(validateAtspiRoundtripReport(deliveredClaim).valid, false);
});

test("failed reports are never accepted as evidence", () => {
  const failed = makePassedReport();
  failed.status = "failed";
  failed.stage = null;
  failed.reason = "timed out";
  failed.environment = null;
  failed.observation = null;
  failed.checksum = null;
  failed.claims = clone(LEGACY_CLEAR_BOUNDARY_FLAGS);
  failed.evidenceBoundary = LEGACY_EVIDENCE_BOUNDARY;
  const result = validateAtspiRoundtripReport(failed);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes("not accepted as evidence")));
});

test("repeat comparison accepts identical observations across separate sessions", () => {
  const [first, second] = passedPair();
  const result = compareAtspiRoundtripReports(first, second);
  assert.deepEqual(result, {
    valid: true,
    status: "passed",
    repeatStable: true,
    observationsIdentical: true,
    checksumsEqual: true,
    errors: [],
  });
  assert.equal(first.checksum, second.checksum);
  assert.notEqual(first.environment.xvfb.display, second.environment.xvfb.display);
  assert.notEqual(
    first.environment.dbus.sessionBusAddress,
    second.environment.dbus.sessionBusAddress,
  );
});

test("repeat comparison rejects mismatched observations, checksums, runIds, and sessions", () => {
  const [first, second] = passedPair();
  second.observation.versions.app.atspiVersion = "2.53.0";
  second.observation.versions.client.atspiVersion = "2.53.0";
  recomputeChecksum(second);
  const changed = compareAtspiRoundtripReports(first, second);
  assert.equal(changed.valid, false);
  assert.equal(changed.status, "failed");
  assert.equal(changed.repeatStable, false);
  assert.equal(changed.observationsIdentical, false);
  assert.equal(changed.checksumsEqual, false);
  assert.ok(changed.errors.some(error => error.includes("repeat checksums differ")));

  const [sameRunFirst, sameRunSecond] = passedPair();
  sameRunSecond.runId = sameRunFirst.runId;
  const sameRun = compareAtspiRoundtripReports(sameRunFirst, sameRunSecond);
  assert.equal(sameRun.valid, false);
  assert.ok(sameRun.errors.some(error => error.includes("different runId")));

  const [sharedFirst, sharedSecond] = passedPair();
  sharedSecond.environment.runtime.privateRuntimeDir =
    sharedFirst.environment.runtime.privateRuntimeDir;
  sharedSecond.environment.dbus.sessionBusAddress =
    sharedFirst.environment.dbus.sessionBusAddress;
  sharedSecond.environment.dbus.accessibilityBusAddress =
    sharedFirst.environment.dbus.accessibilityBusAddress;
  const shared = compareAtspiRoundtripReports(sharedFirst, sharedSecond);
  assert.equal(shared.valid, false);
  assert.ok(shared.errors.some(error => error.includes("separate private runtime")));
  assert.ok(shared.errors.some(error => error.includes("separate private session bus")));
  assert.ok(shared.errors.some(error => error.includes("separate private accessibility bus")));
});

test("repeat comparison accepts stable explicit skips only when stages match", () => {
  const first = makeSkippedReport({ runId: "run-1" });
  const second = makeSkippedReport({ runId: "run-2" });
  const result = compareAtspiRoundtripReports(first, second);
  assert.equal(result.valid, true);
  assert.equal(result.status, "skipped");
  assert.equal(result.repeatStable, false);
  assert.equal(result.observationsIdentical, false);
  assert.equal(result.checksumsEqual, false);

  const differentStage = makeSkippedReport({ runId: "run-2", stage: "bus" });
  assert.equal(
    compareAtspiRoundtripReports(first, differentStage).valid,
    false,
  );
});

test("repeat comparison accepts repeat-identical partial event SKIPs in separate sessions", () => {
  const first = makePartialEventSkippedReport({
    runId: "run-1",
    runtimeDir: "/tmp/moui-atspi-skip-first",
    display: ":101",
  });
  const second = makePartialEventSkippedReport({
    runId: "run-2",
    runtimeDir: "/tmp/moui-atspi-skip-second",
    display: ":102",
  });
  const result = compareAtspiRoundtripReports(first, second);
  assert.deepEqual(result, {
    valid: true,
    status: "skipped",
    repeatStable: true,
    observationsIdentical: true,
    checksumsEqual: true,
    errors: [],
  });
  assert.equal(first.checksum, second.checksum);
});

test("repeat comparison rejects mixed skipped and passed statuses", () => {
  const skipped = makeSkippedReport({ runId: "run-1" });
  const passed = makePassedReport({ runId: "run-2" });
  const result = compareAtspiRoundtripReports(skipped, passed);
  assert.equal(result.valid, false);
  assert.equal(result.status, "failed");
  assert.ok(result.errors.some(error => error.includes("repeat statuses differ")));
});

test("accepts checked-in 2026-12-30 repeat evidence with the pinned checksum", () => {
  const run1 = readEvidence("2026-12-30-run1.json");
  const run2 = readEvidence("2026-12-30-run2.json");
  assert.equal(validateAtspiRoundtripReport(run1).valid, true);
  assert.equal(validateAtspiRoundtripReport(run2).valid, true);
  assert.equal(run1.evidenceBoundary, LEGACY_EVIDENCE_BOUNDARY);
  assert.equal(run1.checksum, "8842732024795042871");
  assert.equal(run2.checksum, "8842732024795042871");
  assert.deepEqual(run1.claims, LEGACY_REQUIRED_BOUNDARY_FLAGS);
  assert.deepEqual(run2.claims, LEGACY_REQUIRED_BOUNDARY_FLAGS);
  const pair = compareAtspiRoundtripReports(run1, run2);
  assert.deepEqual(pair, {
    valid: true,
    status: "passed",
    repeatStable: true,
    observationsIdentical: true,
    checksumsEqual: true,
    errors: [],
  });
  assert.equal(run1.observation.tree.before[2].name, "Activate probe");
  assert.equal(run1.observation.tree.before[3].name, "Probe status: idle");
  assert.equal(run1.observation.tree.after[3].name, "Probe status: activated");
  assert.equal(run1.observation.buttonAction.actionName, "click");
});

test("accepts checked-in 2027-01-01 delivered-event repeat evidence", () => {
  const run1 = readEvidence("2027-01-01-run1.json");
  const run2 = readEvidence("2027-01-01-run2.json");
  assert.equal(validateAtspiRoundtripReport(run1).valid, true);
  assert.equal(validateAtspiRoundtripReport(run2).valid, true);
  assert.equal(run1.evidenceBoundary, EVIDENCE_BOUNDARY);
  assert.equal(run1.checksum, "8419143321331506454");
  assert.equal(run2.checksum, "8419143321331506454");
  assert.deepEqual(run1.claims, REQUIRED_BOUNDARY_FLAGS);
  assert.deepEqual(run2.claims, REQUIRED_BOUNDARY_FLAGS);
  assert.equal(run1.observation.eventObservationUsed, true);
  assert.equal(run1.observation.events.length, 3);
  assert.deepEqual(
    run1.observation.events.map(event => [
      event.eventType,
      event.detail,
      event.source.treePath,
      event.payload.value,
    ]),
    [
      ["object:property-change:accessible-name", "accessible-name", "0/0/1", LABEL_TEXT_AFTER],
      ["object:text-changed:delete", "delete", "0/0/1", "Probe status: idle"],
      ["object:text-changed:insert", "insert", "0/0/1", LABEL_TEXT_AFTER],
    ],
  );
  assert.equal(run1.observation.unrelatedEvents.length, 0);
  assert.equal(run1.observation.eventListener.gateEventCount, 2);
  assert.equal(run1.observation.eventListener.pollingInferenceUsed, false);
  assert.deepEqual(compareAtspiRoundtripReports(run1, run2), {
    valid: true,
    status: "passed",
    repeatStable: true,
    observationsIdentical: true,
    checksumsEqual: true,
    errors: [],
  });
});
