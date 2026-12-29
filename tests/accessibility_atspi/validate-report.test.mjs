import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  EVIDENCE_BOUNDARY,
  REQUIRED_BOUNDARY_FLAGS,
  observationChecksum,
} from "../../scripts/accessibility-atspi/report-schema.mjs";
import {
  makeObservation,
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
    "xvfb-private-dbus-atspi2-round-trip-not-physical-desktop-not-screen-reader-certification",
  );
  const report = makePassedReport();
  report.evidenceBoundary = "physical-desktop-L3";
  const result = validateAtspiRoundtripReport(report);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes("report.evidenceBoundary")));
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

test("failed reports are never accepted as evidence", () => {
  const failed = makePassedReport();
  failed.status = "failed";
  failed.stage = null;
  failed.reason = "timed out";
  failed.environment = null;
  failed.observation = null;
  failed.checksum = null;
  failed.claims = Object.fromEntries(
    Object.keys(REQUIRED_BOUNDARY_FLAGS).map(key => [key, false]),
  );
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
  assert.equal(run1.evidenceBoundary, EVIDENCE_BOUNDARY);
  assert.equal(run1.checksum, "8842732024795042871");
  assert.equal(run2.checksum, "8842732024795042871");
  assert.deepEqual(run1.claims, REQUIRED_BOUNDARY_FLAGS);
  assert.deepEqual(run2.claims, REQUIRED_BOUNDARY_FLAGS);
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
