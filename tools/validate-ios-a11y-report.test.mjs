import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  IOS_A11Y_BOUNDARY,
  IOS_A11Y_EXPECTED_OBSERVATION,
  fnv1a64,
  runCli,
  validateIosA11yReport,
} from "./validate-ios-a11y-report.mjs";

function passedPayload() {
  return {
    schemaVersion: 1,
    kind: "moui-sun-ios-a11y-proof",
    status: "passed",
    reason: "",
    evidenceBoundary: IOS_A11Y_BOUNDARY,
    observation: structuredClone(IOS_A11Y_EXPECTED_OBSERVATION),
  };
}

function makePassed(payload = passedPayload()) {
  const payloadText = JSON.stringify(payload);
  const digest = fnv1a64(Buffer.from(payloadText, "utf8")).toString();
  const text = `${payloadText.slice(0, -1)},"repeatDigest":"fnv1a64:${digest}"}`;
  return { report: JSON.parse(text), text };
}

function skippedReport(reason) {
  return {
    schemaVersion: 1,
    kind: "moui-sun-ios-a11y-proof",
    status: "skipped",
    reason,
    evidenceBoundary: IOS_A11Y_BOUNDARY,
  };
}

function validate(report, rawText = null) {
  return validateIosA11yReport(report, rawText);
}

function assertRejected(report, rawText, expected) {
  const validation = validate(report, rawText);
  assert.ok(validation.errors.length > 0, "invalid report must be rejected");
  assert.ok(
    validation.errors.some(error => error.includes(expected)),
    `expected an error containing ${JSON.stringify(expected)}, got ${JSON.stringify(validation.errors)}`,
  );
  return validation;
}

test("accepts a deterministic passed UIKit runtime query/action round-trip", () => {
  const fixture = makePassed();
  assert.deepEqual(validate(fixture.report, fixture.text).errors, []);
  assert.equal(fixture.report.repeatDigest, "fnv1a64:16308198662497086047");

  const dir = mkdtempSync(join(tmpdir(), "moui-ios-a11y-validator-passed-"));
  try {
    const first = join(dir, "a11y-run1.json");
    const second = join(dir, "a11y-run2.json");
    writeFileSync(first, fixture.text);
    writeFileSync(second, fixture.text);
    assert.equal(runCli([first, "--repeat", second]), 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("accepts only an explicit UIKit-unavailable SKIP with the exact runtime boundary", () => {
  const report = skippedReport(
    "SKIP: iOS UIKit runtime unavailable: runtime unavailable: UIAccessibilityElement class is not present",
  );
  assert.deepEqual(validate(report, JSON.stringify(report)).errors, []);

  const negated = skippedReport(
    "SKIP: UIKit runtime unavailable; VoiceOver delivery was not observed and Accessibility Inspector was not used",
  );
  assert.deepEqual(validate(negated, JSON.stringify(negated)).errors, []);

  const unsupportedPrerequisite = skippedReport(
    "SKIP: UIKit runtime unavailable: the simulator could not be booted",
  );
  assert.deepEqual(validate(unsupportedPrerequisite, JSON.stringify(unsupportedPrerequisite)).errors, []);

  const notUnavailable = skippedReport("SKIP: test was disabled deliberately");
  assertRejected(
    notUnavailable,
    JSON.stringify(notUnavailable),
    "UIKit runtime is genuinely unavailable",
  );
});

test("rejects failed reports, legacy seam evidence, and wrong boundaries", () => {
  const failed = {
    schemaVersion: 1,
    kind: "moui-sun-ios-a11y-proof",
    status: "failed",
    reason: "FAILED: UIKit activation mismatched",
    evidenceBoundary: IOS_A11Y_BOUNDARY,
  };
  assertRejected(failed, JSON.stringify(failed), "status must be passed or skipped");

  const legacyPayload = {
    schemaVersion: 1,
    kind: "moui-sun-ios-a11y-proof",
    status: "passed",
    reason: "",
    evidenceBoundary:
      "ios-simulator-uikit-accessibility-seam-not-voiceover-inspector-or-screen-reader",
    observation: {
      liveNodes: 6,
      announcements: 2,
      focusRequests: 1,
      queuedActions: 1,
    },
  };
  const legacy = makePassed(legacyPayload);
  const legacyValidation = assertRejected(
    legacy.report,
    legacy.text,
    "evidenceBoundary must be exactly",
  );
  assert.ok(
    legacyValidation.errors.some(error => error.includes("observation keys/order")),
  );

  const wrongBoundary = passedPayload();
  wrongBoundary.evidenceBoundary = `${IOS_A11Y_BOUNDARY}-physical-device`;
  const wrong = makePassed(wrongBoundary);
  assertRejected(wrong.report, wrong.text, "evidenceBoundary must be exactly");

  const skippedWrongBoundary = skippedReport("SKIP: UIKit runtime unavailable");
  skippedWrongBoundary.evidenceBoundary =
    "ios-simulator-uikit-accessibility-seam-not-voiceover-inspector-or-screen-reader";
  assertRejected(
    skippedWrongBoundary,
    JSON.stringify(skippedWrongBoundary),
    "evidenceBoundary must be exactly",
  );
});

test("rejects missing, extra, or contradictory observed UIKit fields", () => {
  const missingFocus = passedPayload();
  delete missingFocus.observation.focus;
  const missingFocusFixture = makePassed(missingFocus);
  assertRejected(
    missingFocusFixture.report,
    missingFocusFixture.text,
    "observation keys/order must be exactly",
  );

  const extraElement = passedPayload();
  extraElement.observation.elements.ghost = structuredClone(
    extraElement.observation.elements.save,
  );
  const extraElementFixture = makePassed(extraElement);
  assertRejected(
    extraElementFixture.report,
    extraElementFixture.text,
    "observation.elements keys/order must be exactly",
  );

  const wrongLabel = passedPayload();
  wrongLabel.observation.elements.field.label = "Wrong";
  const wrongLabelFixture = makePassed(wrongLabel);
  assertRejected(
    wrongLabelFixture.report,
    wrongLabelFixture.text,
    "observation.elements.field UIKit query fields differ",
  );

  const wrongContainer = passedPayload();
  wrongContainer.observation.container.elementCount = 5;
  wrongContainer.observation.container.nodeIds = [
    "root",
    "save",
    "status",
    "field",
    "checkbox",
  ];
  const wrongContainerFixture = makePassed(wrongContainer);
  assertRejected(
    wrongContainerFixture.report,
    wrongContainerFixture.text,
    "observation.container does not exactly match",
  );

  const wrongFocus = passedPayload();
  wrongFocus.observation.focus.elementIsFocused.field = false;
  wrongFocus.observation.focus.runtimeFocusedNodeIds = [];
  const wrongFocusFixture = makePassed(wrongFocus);
  assertRejected(
    wrongFocusFixture.report,
    wrongFocusFixture.text,
    "observation.focus does not exactly match",
  );

  const wrongRuntime = passedPayload();
  wrongRuntime.observation.runtime.deviceModel = "iPad";
  wrongRuntime.observation.runtime.iosVersion = "unknown";
  wrongRuntime.observation.runtime.uikitElementClassAvailable = false;
  const wrongRuntimeFixture = makePassed(wrongRuntime);
  assertRejected(
    wrongRuntimeFixture.report,
    wrongRuntimeFixture.text,
    "deviceModel must be iPhone",
  );
});

test("rejects fabricated activation, queue, and unchanged-tree claims", () => {
  const directEngine = passedPayload();
  directEngine.observation.activation.invokedVia = "engine.dispatch_platform_action";
  const directFixture = makePassed(directEngine);
  assertRejected(
    directFixture.report,
    directFixture.text,
    "observation.activation does not exactly match",
  );

  const falseActivation = passedPayload();
  falseActivation.observation.activation.result = false;
  falseActivation.observation.activation.queueAfterCount = 0;
  falseActivation.observation.activation.queueDeltaCount = 0;
  falseActivation.observation.activation.queuedRecord = null;
  const falseFixture = makePassed(falseActivation);
  assertRejected(
    falseFixture.report,
    falseFixture.text,
    "observation.activation does not exactly match",
  );

  const wrongQueue = passedPayload();
  wrongQueue.observation.activation.queueBeforeCount = 1;
  wrongQueue.observation.activation.queuedRecord.revision = 2;
  wrongQueue.observation.activation.queuedRecord.actionName = "activate";
  const queueFixture = makePassed(wrongQueue);
  assertRejected(
    queueFixture.report,
    queueFixture.text,
    "observation.activation does not exactly match",
  );

  const treeMutated = passedPayload();
  treeMutated.observation.activation.treeUnchanged = false;
  treeMutated.observation.portableTree.unchanged = false;
  treeMutated.observation.portableTree.revisionAfter = 2;
  treeMutated.observation.portableTree.snapshotHashAfter = "0";
  const treeFixture = makePassed(treeMutated);
  assertRejected(
    treeFixture.report,
    treeFixture.text,
    "observation.activation does not exactly match",
  );
});

test("rejects cleanup leaks, unposted notifications, and unsupported runtime claims", () => {
  const cleanupLeak = passedPayload();
  cleanupLeak.observation.cleanup.retainedBridgeObjectCount = 1;
  cleanupLeak.observation.cleanup.retainedRuntimeObjectCount = 1;
  cleanupLeak.observation.cleanup.containerDetached = false;
  const cleanupFixture = makePassed(cleanupLeak);
  assertRejected(
    cleanupFixture.report,
    cleanupFixture.text,
    "observation.cleanup does not exactly match",
  );

  const unposted = passedPayload();
  unposted.observation.notificationPosting.posted = false;
  unposted.observation.notificationPosting.delivered = true;
  const notificationFixture = makePassed(unposted);
  assertRejected(
    notificationFixture.report,
    notificationFixture.text,
    "observation.notificationPosting does not exactly match",
  );

  const evidenceClaim = skippedReport(
    "SKIP: UIKit runtime unavailable; VoiceOver delivery was verified",
  );
  assertRejected(
    evidenceClaim,
    JSON.stringify(evidenceClaim),
    "unsupported VoiceOver evidence",
  );
  const inspectorClaim = skippedReport(
    "SKIP: UIKit runtime unavailable; Accessibility Inspector observed the tree",
  );
  assertRejected(
    inspectorClaim,
    JSON.stringify(inspectorClaim),
    "unsupported accessibility inspector evidence",
  );
  const screenReaderClaim = skippedReport(
    "SKIP: UIKit runtime unavailable; screen reader delivery passed",
  );
  assertRejected(
    screenReaderClaim,
    JSON.stringify(screenReaderClaim),
    "unsupported screen reader evidence",
  );
  const physicalDeviceClaim = skippedReport(
    "SKIP: UIKit runtime unavailable; physical iPhone L3 was tested",
  );
  assertRejected(
    physicalDeviceClaim,
    JSON.stringify(physicalDeviceClaim),
    "unsupported physical iOS device evidence",
  );
});

test("rejects digest fabrication, non-compact bytes, and non-identical repeats", () => {
  const fixture = makePassed();
  const digestValue = BigInt(fixture.report.repeatDigest.slice("fnv1a64:".length));
  const mismatch = `fnv1a64:${(digestValue + 1n).toString()}`;
  const tampered = fixture.text.replace(fixture.report.repeatDigest, mismatch);
  assertRejected(JSON.parse(tampered), tampered, "repeatDigest mismatch");

  const trailingBytes = `${fixture.text}\n`;
  assertRejected(fixture.report, trailingBytes, "deterministic repeatDigest suffix");

  const pretty = JSON.stringify(fixture.report, null, 2);
  assertRejected(fixture.report, pretty, "compact deterministic JSON");

  const dir = mkdtempSync(join(tmpdir(), "moui-ios-a11y-validator-repeat-"));
  try {
    const firstPayload = passedPayload();
    const secondPayload = passedPayload();
    secondPayload.observation.runtime.iosVersion = "26.3";
    const first = makePassed(firstPayload);
    const second = makePassed(secondPayload);
    assert.deepEqual(validate(second.report, second.text).errors, []);
    const firstPath = join(dir, "a11y-run1.json");
    const secondPath = join(dir, "a11y-run2.json");
    writeFileSync(firstPath, first.text);
    writeFileSync(secondPath, second.text);
    assert.equal(runCli([firstPath, "--repeat", secondPath]), 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
