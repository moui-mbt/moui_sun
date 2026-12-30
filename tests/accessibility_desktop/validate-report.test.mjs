import assert from "node:assert/strict";
import test from "node:test";

import {
  EVIDENCE_BOUNDARY,
  NOTIFICATION_BOUNDARY,
  ZERO_FLAG_KEYS,
  observationChecksum,
} from "../../scripts/accessibility-desktop/macos-runtime-schema.mjs";
import {
  compareMacosRoundtripReports,
  validateMacosRawReport,
  validateMacosRoundtripReport,
} from "../../scripts/accessibility-desktop/macos-runtime-validate.mjs";
import {
  FAIL_REASON,
  PASS_REASON,
  SKIP_REASON,
  makeFailedReport,
  makeNotificationPosting,
  makeObservation,
  makePassedReport,
  makeRawFailed,
  makeRawPassed,
  makeRawSkipped,
  makeSkippedReport,
} from "./macos-roundtrip-fixture.mjs";

function recomputeChecksum(report) {
  report.checksum = observationChecksum(report.observation);
  return report;
}

function invalidIncluding(report, fragment) {
  const result = validateMacosRoundtripReport(report);
  assert.equal(result.valid, false);
  assert.ok(
    result.errors.some(error => error.includes(fragment)),
    `expected an error containing ${JSON.stringify(fragment)}; got ${JSON.stringify(result.errors)}`,
  );
  return result;
}

test("pins the exact in-process evidence and notification boundaries", () => {
  assert.equal(
    EVIDENCE_BOUNDARY,
    "macos-nsaccessibility-in-process-query-action-not-external-inspector-not-screen-reader-not-physical-desktop-L3",
  );
  assert.equal(
    NOTIFICATION_BOUNDARY,
    "notification-posted-only-not-delivered-not-screen-reader-observed",
  );

  const promoted = makePassedReport();
  promoted.evidenceBoundary =
    "macos-nsaccessibility-in-process-query-action-delivered-physical-desktop-L3";
  invalidIncluding(promoted, "report.evidenceBoundary");
});

test("accepts a complete passed report and honest optional notification states", () => {
  const passed = makePassedReport();
  assert.deepEqual(validateMacosRoundtripReport(passed), {
    valid: true,
    status: "passed",
    errors: [],
  });

  const windowless = makePassedReport({
    observation: {
      ...makeObservation(),
      notificationPosting: makeNotificationPosting({
        keyWindowAvailable: false,
        focusNotificationPosted: false,
        reason:
          "announcement notification posted through NSApplication; focus notification not posted because NSApplication has no key window; delivery and screen-reader observation are not claimed",
      }),
    },
  });
  assert.deepEqual(validateMacosRoundtripReport(windowless), {
    valid: true,
    status: "passed",
    errors: [],
  });

  const unavailable = makePassedReport({
    observation: {
      ...makeObservation(),
      notificationPosting: makeNotificationPosting({
        attempted: false,
        nsApplicationAvailable: false,
        keyWindowAvailable: false,
        announcementPosted: false,
        focusNotificationPosted: false,
        reason:
          "NSApplication shared instance was unavailable; announcement and focus notifications were not posted",
      }),
    },
  });
  assert.deepEqual(validateMacosRoundtripReport(unavailable), {
    valid: true,
    status: "passed",
    errors: [],
  });
});

test("requires retained NSAccessibilityElement attribute observations", () => {
  for (const [label, mutate, fragment] of [
    [
      "missing AXLabel",
      observation => delete observation.elements.button.label,
      "report.observation.elements.button.label is missing",
    ],
    [
      "wrong AXRole",
      observation => {
        observation.elements.button.role = "AXStaticText";
      },
      "report.observation.elements.button.role",
    ],
    [
      "wrong AXLabel",
      observation => {
        observation.elements.button.label = "Fabricated";
      },
      "report.observation.elements.button.label",
    ],
    [
      "wrong AXDescription",
      observation => {
        observation.elements.button.description = "";
      },
      "report.observation.elements.button.description",
    ],
    [
      "wrong AXFrame",
      observation => {
        observation.elements.button.frame = [9, 10, 80, 30];
      },
      "report.observation.elements.button.frame",
    ],
    [
      "invalid AXFrame",
      observation => {
        observation.elements.button.frame = [10, 10, 0, 30];
      },
      "report.observation.elements.button.frame",
    ],
    [
      "wrong AXChildren ids",
      observation => {
        observation.elements.root.childrenNodeIds = ["status", "save"];
      },
      "report.observation.elements.root.childrenNodeIds",
    ],
    [
      "false child object identity",
      observation => {
        observation.elements.root.childrenObjectIdentity = false;
      },
      "childrenObjectIdentity must be true",
    ],
    [
      "wrong AXEnabled",
      observation => {
        observation.elements.button.enabled = false;
      },
      "enabled must be true",
    ],
    [
      "wrong AXActions",
      observation => {
        observation.elements.button.actions = ["AXFocus"];
      },
      "report.observation.elements.button.actions",
    ],
    [
      "element not retained",
      observation => {
        observation.elements.label.retained = false;
      },
      "retained must be true",
    ],
    [
      "not NSAccessibilityElement",
      observation => {
        observation.elements.label.isNSAccessibilityElement = false;
      },
      "isNSAccessibilityElement must be true",
    ],
    [
      "not an accessibility element",
      observation => {
        observation.elements.label.isAccessibilityElement = false;
      },
      "isAccessibilityElement must be true",
    ],
  ]) {
    const report = makePassedReport({ observation: makeObservation() });
    mutate(report.observation);
    recomputeChecksum(report);
    invalidIncluding(report, fragment);
  }
});

test("requires AppKit runtime and class identity evidence", () => {
  for (const [mutate, fragment] of [
    [
      observation => {
        observation.runtime.macosVersion = "15.1";
      },
      "macosVersion must be",
    ],
    [
      observation => {
        observation.runtime.macosVersionString = "";
      },
      "macosVersionString must be a non-empty string",
    ],
    [
      observation => {
        observation.runtime.appKit.available = false;
      },
      "appKit.available must be true",
    ],
    [
      observation => {
        observation.runtime.appKit.bundleIdentifier = "";
      },
      "appKit.bundleIdentifier must be a non-empty string",
    ],
    [
      observation => {
        observation.runtime.appKit.bundleVersion = "";
      },
      "appKit.bundleVersion must be a non-empty string",
    ],
    [
      observation => {
        observation.runtime.appKit.shortVersion = "";
      },
      "appKit.shortVersion must be a non-empty string",
    ],
    [
      observation => {
        observation.runtime.appKit.nsAccessibilityElementClassAvailable = false;
      },
      "nsAccessibilityElementClassAvailable must be true",
    ],
    [
      observation => {
        observation.runtime.appKit.nsApplicationClassAvailable = false;
      },
      "nsApplicationClassAvailable must be true",
    ],
  ]) {
    const report = makePassedReport({ observation: makeObservation() });
    mutate(report.observation);
    recomputeChecksum(report);
    invalidIncluding(report, fragment);
  }
});

test("requires the AXPress action queue delta and matching queued record", () => {
  for (const [mutate, fragment] of [
    [
      roundTrip => {
        roundTrip.invoked = false;
      },
      "invoked must be true",
    ],
    [
      roundTrip => {
        roundTrip.invokedVia = "accessibilityPerformPress";
      },
      "invokedVia must be",
    ],
    [
      roundTrip => {
        roundTrip.invokedActionName = "AXFocus";
      },
      "invokedActionName must be",
    ],
    [
      roundTrip => {
        roundTrip.queueBeforeCount = 1;
        roundTrip.queueAfterCount = 1;
        roundTrip.queueDeltaCount = 0;
      },
      "queueBeforeCount must be 0",
    ],
    [
      roundTrip => {
        roundTrip.queueAfterCount = 2;
        roundTrip.queueDeltaCount = 2;
      },
      "queueAfterCount must be 1",
    ],
    [
      roundTrip => {
        roundTrip.queueDeltaCount = 2;
      },
      "queueDeltaCount must equal queueAfterCount - queueBeforeCount",
    ],
    [
      roundTrip => {
        roundTrip.treeUnchanged = false;
      },
      "treeUnchanged must be true",
    ],
    [
      roundTrip => {
        roundTrip.queuedRecord.revision = 2;
      },
      "queuedRecord.revision must be 1",
    ],
    [
      roundTrip => {
        roundTrip.queuedRecord.nodeId = "status";
      },
      "queuedRecord.nodeId must be",
    ],
    [
      roundTrip => {
        roundTrip.queuedRecord.actionCode = 1;
      },
      "queuedRecord.actionCode must be 0",
    ],
    [
      roundTrip => {
        roundTrip.queuedRecord.actionName = "focus";
      },
      "queuedRecord.actionName must be",
    ],
    [
      roundTrip => {
        roundTrip.queuedRecord.hasValue = true;
      },
      "queuedRecord.hasValue must be false",
    ],
    [
      roundTrip => {
        roundTrip.queuedRecord.value = "pressed";
      },
      "queuedRecord.value must be null",
    ],
    [
      roundTrip => {
        delete roundTrip.queuedRecord.value;
      },
      "queuedRecord.value is missing",
    ],
  ]) {
    const report = makePassedReport({ observation: makeObservation() });
    mutate(report.observation.actionRoundTrip);
    recomputeChecksum(report);
    invalidIncluding(report, fragment);
  }
});

test("requires an unchanged portable tree before and after AXPress", () => {
  const mutated = makePassedReport({ observation: makeObservation() });
  mutated.observation.portableTree.after[1].label = "Saved";
  recomputeChecksum(mutated);
  const result = invalidIncluding(
    mutated,
    "portableTree.before and after must be identical",
  );
  assert.ok(
    result.errors.some(error => error.includes("portableTree.after[1].label")),
  );

  const revisionChange = makePassedReport({ observation: makeObservation() });
  revisionChange.observation.portableTree.revisionAfter = 2;
  revisionChange.observation.actionRoundTrip.treeUnchanged = false;
  recomputeChecksum(revisionChange);
  invalidIncluding(revisionChange, "revisions before and after must both be 1");

  const droppedNode = makePassedReport({ observation: makeObservation() });
  droppedNode.observation.portableTree.nodeCountAfter = 2;
  droppedNode.observation.portableTree.after.pop();
  recomputeChecksum(droppedNode);
  invalidIncluding(
    droppedNode,
    "portableTree.after must contain 3 nodes",
  );
});

test("rejects notification delivery claims and inconsistent posting states", () => {
  for (const [mutate, fragment] of [
    [
      notification => {
        notification.deliveryObserved = true;
      },
      "deliveryObserved must be false",
    ],
    [
      notification => {
        notification.boundary = "notification-delivered-observed";
      },
      "notificationPosting.boundary must be",
    ],
    [
      notification => {
        notification.keyWindowAvailable = false;
        notification.focusNotificationPosted = true;
      },
      "focusNotificationPosted requires keyWindowAvailable=true",
    ],
    [
      notification => {
        notification.attempted = false;
      },
      "attempted must equal nsApplicationAvailable",
    ],
    [
      notification => {
        notification.attempted = false;
        notification.nsApplicationAvailable = false;
        notification.keyWindowAvailable = true;
      },
      "keyWindowAvailable requires attempted=true",
    ],
    [
      notification => {
        notification.attempted = false;
        notification.nsApplicationAvailable = false;
        notification.keyWindowAvailable = false;
        notification.announcementPosted = true;
      },
      "announcementPosted requires nsApplicationAvailable=true",
    ],
    [
      notification => {
        notification.reason = "";
      },
      "notificationPosting.reason must be a non-empty string",
    ],
    [
      notification => {
        delete notification.reason;
      },
      "notificationPosting.reason is missing",
    ],
  ]) {
    const report = makePassedReport({ observation: makeObservation() });
    mutate(report.observation.notificationPosting);
    recomputeChecksum(report);
    invalidIncluding(report, fragment);
  }
});

test("requires zero inspector, screen-reader, delivery, L3, gate, timing, and superiority flags", () => {
  for (const key of ZERO_FLAG_KEYS) {
    const passed = makePassedReport({ [key]: true });
    invalidIncluding(passed, `report.${key} must be false`);

    const skipped = makeSkippedReport({ [key]: true });
    invalidIncluding(skipped, `report.${key} must be false`);
  }
});

test("rejects fabricated or malformed checksums and missing observation keys", () => {
  const fabricated = makePassedReport();
  fabricated.checksum = "123";
  invalidIncluding(fabricated, "does not equal FNV-1a64");

  const nonCanonical = makePassedReport();
  nonCanonical.checksum = `0${nonCanonical.checksum}`;
  invalidIncluding(nonCanonical, "canonical unsigned 64-bit decimal string");

  const missingObservationKey = makePassedReport();
  delete missingObservationKey.observation.elements;
  recomputeChecksum(missingObservationKey);
  invalidIncluding(missingObservationKey, "observation.elements is missing");

  const extraObservationKey = makePassedReport();
  extraObservationKey.observation.promoted = true;
  recomputeChecksum(extraObservationKey);
  invalidIncluding(extraObservationKey, "observation.promoted is not part of the schema");

  const missingTopLevelKey = makePassedReport();
  delete missingTopLevelKey.checksumAlgorithm;
  invalidIncluding(missingTopLevelKey, "report.checksumAlgorithm is missing");

  const checksumIgnoresMetadata = makePassedReport({
    runId: "run-2",
    generatedAt: "2026-12-30T00:00:01.000Z",
    reason: PASS_REASON,
  });
  assert.equal(
    checksumIgnoresMetadata.checksum,
    makePassedReport().checksum,
  );
  assert.equal(validateMacosRoundtripReport(checksumIgnoresMetadata).valid, true);
});

test("accepts schema-valid explicit SKIP reports and rejects promoted or malformed skips", () => {
  const skipped = makeSkippedReport();
  assert.deepEqual(validateMacosRoundtripReport(skipped), {
    valid: true,
    status: "skipped",
    errors: [],
  });

  invalidIncluding(
    makeSkippedReport({ stage: "unknown-stage" }),
    "report.stage must be one of",
  );
  invalidIncluding(
    makeSkippedReport({ stage: null }),
    "report.stage must be one of",
  );
  invalidIncluding(
    makeSkippedReport({ reason: "NSAccessibilityElement unavailable" }),
    "report.reason must start with SKIP:",
  );
  invalidIncluding(
    makeSkippedReport({ observation: makeObservation() }),
    "report.observation must be null",
  );
  invalidIncluding(
    makeSkippedReport({ checksum: "123" }),
    "report.checksum must be null",
  );
});

test("never accepts failed reports as evidence even with a complete failure envelope", () => {
  const failed = makeFailedReport();
  invalidIncluding(failed, "failed macOS NSAccessibility reports are not accepted as evidence");

  const failedWithObservation = makeFailedReport({
    observation: makeObservation(),
    checksum: "123",
  });
  const result = validateMacosRoundtripReport(failedWithObservation);
  assert.equal(result.valid, false);
  assert.ok(
    result.errors.some(error => error.includes("must not carry observation")),
  );
  assert.ok(
    result.errors.some(error => error.includes("not accepted as evidence")),
  );
});

test("validates the raw probe envelope strictly", () => {
  assert.deepEqual(validateMacosRawReport(makeRawPassed()), {
    valid: true,
    status: "passed",
    errors: [],
  });
  assert.deepEqual(validateMacosRawReport(makeRawSkipped()), {
    valid: true,
    status: "skipped",
    errors: [],
  });
  assert.deepEqual(validateMacosRawReport(makeRawFailed()), {
    valid: true,
    status: "failed",
    errors: [],
  });

  const rawValidationCases = [
    [makeRawPassed({ probeCode: 2 }), "raw.probeCode must be 1"],
    [makeRawSkipped({ probeCode: 1 }), "raw.probeCode must be 2"],
    [makeRawFailed({ probeCode: 0 }), "raw.probeCode must be 3"],
    [makeRawPassed({ schemaVersion: 2 }), "raw.schemaVersion must be 1"],
    [makeRawPassed({ kind: "fabricated" }), "raw.kind must be"],
    [makeRawPassed({ status: "available" }), "raw.status must be"],
    [makeRawPassed({ reason: "" }), "raw.reason must be a non-empty string"],
    [makeRawPassed({ stage: "attribute-query" }), "raw.stage must be null for a passed raw probe report"],
    [makeRawPassed({ observation: null }), "raw.observation must be an object for a passed raw probe report"],
    [makeRawSkipped({ stage: "action" }), "raw.stage must be one of"],
    [makeRawSkipped({ reason: "AppKit unavailable" }), "raw.reason must start with SKIP:"],
    [makeRawSkipped({ observation: makeObservation() }), "raw.observation must be null for a skipped raw probe report"],
    [makeRawFailed({ observation: {} }), "raw.observation must be null for a failed raw probe report"],
    [makeRawFailed({ reason: "" }), "raw.reason must be a non-empty string"],
    [makeRawFailed({ stage: 7 }), "raw.stage must be null or a non-empty string"],
    [makeRawPassed({ extra: true }), "raw.extra is not part of the schema"],
  ];
  for (const [raw, fragment] of rawValidationCases) {
    const result = validateMacosRawReport(raw);
    assert.equal(result.valid, false);
    assert.ok(
      result.errors.some(error => error.includes(fragment)),
      `expected ${JSON.stringify(fragment)}; got ${JSON.stringify(result.errors)}`,
    );
  }
  delete makeRawPassed().status;
});

test("repeat comparison requires identical observations, checksums, and distinct runIds", () => {
  const first = makePassedReport({
    runId: "run-1",
    generatedAt: "2026-12-30T00:00:00.000Z",
  });
  const second = makePassedReport({
    runId: "run-2",
    generatedAt: "2026-12-30T00:00:01.000Z",
  });
  const stable = compareMacosRoundtripReports(first, second);
  assert.deepEqual(stable, {
    valid: true,
    status: "passed",
    repeatStable: true,
    observationsIdentical: true,
    checksumsEqual: true,
    errors: [],
  });
  assert.equal(first.checksum, second.checksum);

  const secondObservation = makeObservation();
  secondObservation.runtime.macosVersion = "15.2.0";
  secondObservation.runtime.macosVersionString = "Version 15.2.0";
  const changed = makePassedReport({ runId: "run-2", observation: secondObservation });
  const changedPair = compareMacosRoundtripReports(first, changed);
  assert.equal(changedPair.valid, false);
  assert.equal(changedPair.status, "failed");
  assert.equal(changedPair.repeatStable, false);
  assert.equal(changedPair.observationsIdentical, false);
  assert.equal(changedPair.checksumsEqual, false);
  assert.ok(changedPair.errors.some(error => error.includes("repeat checksums differ")));
  assert.ok(changedPair.errors.some(error => error.includes("repeat observations differ")));

  const sameRun = makePassedReport({ runId: "run-1" });
  const sameRunPair = compareMacosRoundtripReports(first, sameRun);
  assert.equal(sameRunPair.valid, false);
  assert.ok(sameRunPair.errors.some(error => error.includes("different runId")));

  const tampered = makePassedReport({ runId: "run-2" });
  tampered.checksum = "123";
  const tamperedPair = compareMacosRoundtripReports(first, tampered);
  assert.equal(tamperedPair.valid, false);
  assert.ok(tamperedPair.errors.some(error => error.includes("does not equal FNV-1a64")));
});

test("repeat comparison accepts stable explicit skips and rejects mismatched or mixed states", () => {
  const firstSkip = makeSkippedReport({ runId: "run-1" });
  const secondSkip = makeSkippedReport({
    runId: "run-2",
    generatedAt: "2026-12-30T00:00:01.000Z",
  });
  const stableSkip = compareMacosRoundtripReports(firstSkip, secondSkip);
  assert.deepEqual(stableSkip, {
    valid: true,
    status: "skipped",
    repeatStable: false,
    observationsIdentical: false,
    checksumsEqual: false,
    errors: [],
  });

  const differentStage = makeSkippedReport({ runId: "run-2", stage: "tooling" });
  const stagePair = compareMacosRoundtripReports(firstSkip, differentStage);
  assert.equal(stagePair.valid, false);
  assert.ok(stagePair.errors.some(error => error.includes("skipped stages differ")));

  const differentReason = makeSkippedReport({
    runId: "run-2",
    reason: `${SKIP_REASON}; different host detail`,
  });
  const reasonPair = compareMacosRoundtripReports(firstSkip, differentReason);
  assert.equal(reasonPair.valid, false);
  assert.ok(reasonPair.errors.some(error => error.includes("skipped reasons differ")));

  const mixed = compareMacosRoundtripReports(
    firstSkip,
    makePassedReport({ runId: "run-2" }),
  );
  assert.equal(mixed.valid, false);
  assert.equal(mixed.status, "failed");
  assert.ok(mixed.errors.some(error => error.includes("repeat statuses differ")));

  const failedPair = compareMacosRoundtripReports(
    makeFailedReport({ runId: "run-1" }),
    makeFailedReport({ runId: "run-2" }),
  );
  assert.equal(failedPair.valid, false);
  assert.equal(failedPair.repeatStable, false);
});

test("fixture reason constants remain non-empty and schema-valid", () => {
  assert.equal(typeof PASS_REASON, "string");
  assert.ok(PASS_REASON.trim().length > 0);
  assert.ok(SKIP_REASON.startsWith("SKIP:"));
  assert.ok(FAIL_REASON.trim().length > 0);
});
