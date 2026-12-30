import {
  CHECKSUM_ALGORITHM,
  EVIDENCE_BOUNDARY,
  EXPECTED_QUEUED_RECORD,
  EXPECTED_TREE_NODES,
  NOTIFICATION_BOUNDARY,
  RAW_REPORT_KIND,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  ZERO_FLAGS,
  observationChecksum,
} from "../../scripts/accessibility-desktop/macos-runtime-schema.mjs";

const clone = value => structuredClone(value);

export const PASS_REASON =
  "retained NSAccessibilityElement attributes queried through AXRole, AXLabel, AXDescription, AXFrame, AXChildren, AXEnabled, and AXActions; accessibilityPerformAction:AXPress queued the press action for save; portable tree unchanged; no external inspector, screen-reader, or physical-desktop observation claimed";
export const SKIP_REASON =
  "SKIP: NSAccessibilityElement class is unavailable in the host AppKit runtime";
export const FAIL_REASON =
  "button save AXActions mismatch: observed [\"AXFocus\"], expected [\"AXPress\", \"AXFocus\"]";

export function makeRuntime() {
  return {
    macosVersion: "15.1.0",
    macosVersionString: "Version 15.1.0 (Build 24B91)",
    appKit: {
      available: true,
      bundleIdentifier: "com.apple.AppKit",
      bundleVersion: "6.0",
      shortVersion: "6.0",
      nsAccessibilityElementClassAvailable: true,
      nsApplicationClassAvailable: true,
    },
  };
}

export function makeElementSpec(overrides = {}) {
  return {
    retained: true,
    isNSAccessibilityElement: true,
    isAccessibilityElement: true,
    role: "AXWindow",
    label: "MoUI Sun AX Probe",
    description: "",
    frame: [0, 0, 320, 240],
    childrenNodeIds: ["save", "status"],
    childrenObjectIdentity: true,
    enabled: true,
    actions: [],
    ...overrides,
  };
}

export function makeNotificationPosting(overrides = {}) {
  return {
    attempted: true,
    nsApplicationAvailable: true,
    keyWindowAvailable: true,
    announcementPosted: true,
    focusNotificationPosted: true,
    deliveryObserved: false,
    boundary: NOTIFICATION_BOUNDARY,
    reason:
      "announcement notification posted through NSApplication; focus notification posted on the retained label element; delivery, OS focus, inspector observation, and screen-reader observation are not claimed",
    ...overrides,
  };
}

export function makeObservation() {
  const root = makeElementSpec();
  const button = makeElementSpec({
    role: "AXButton",
    label: "Save",
    description: "Save changes",
    frame: [10, 10, 80, 30],
    childrenNodeIds: [],
    actions: ["AXPress", "AXFocus"],
  });
  const label = makeElementSpec({
    role: "AXStaticText",
    label: "Status",
    description: "",
    frame: [10, 50, 180, 24],
    childrenNodeIds: [],
    actions: ["AXFocus"],
  });
  return {
    runtime: makeRuntime(),
    elements: { root, button, label },
    actionRoundTrip: {
      invokedVia: "accessibilityPerformAction:AXPress",
      invokedActionName: "AXPress",
      invoked: true,
      queueBeforeCount: 0,
      queueAfterCount: 1,
      queueDeltaCount: 1,
      treeUnchanged: true,
      queuedRecord: clone(EXPECTED_QUEUED_RECORD),
    },
    portableTree: {
      revisionBefore: 1,
      revisionAfter: 1,
      nodeCountBefore: 3,
      nodeCountAfter: 3,
      before: clone(EXPECTED_TREE_NODES),
      after: clone(EXPECTED_TREE_NODES),
    },
    notificationPosting: makeNotificationPosting(),
  };
}

export function makePassedReport({
  runId = "run-1",
  generatedAt = "2026-12-30T00:00:00.000Z",
  observation = makeObservation(),
  reason = PASS_REASON,
  ...overrides
} = {}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform: "macos",
    status: "passed",
    evidenceBoundary: EVIDENCE_BOUNDARY,
    generatedAt,
    runId,
    stage: null,
    reason,
    observation,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksum: observationChecksum(observation),
    ...ZERO_FLAGS,
    ...overrides,
  };
}

export function makeSkippedReport({
  runId = "run-1",
  generatedAt = "2026-12-30T00:00:00.000Z",
  stage = "appkit-class",
  reason = SKIP_REASON,
  ...overrides
} = {}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform: "macos",
    status: "skipped",
    evidenceBoundary: EVIDENCE_BOUNDARY,
    generatedAt,
    runId,
    stage,
    reason,
    observation: null,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksum: null,
    ...ZERO_FLAGS,
    ...overrides,
  };
}

export function makeFailedReport({
  runId = "run-1",
  generatedAt = "2026-12-30T00:00:00.000Z",
  stage = "attribute-query",
  reason = FAIL_REASON,
  ...overrides
} = {}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform: "macos",
    status: "failed",
    evidenceBoundary: EVIDENCE_BOUNDARY,
    generatedAt,
    runId,
    stage,
    reason,
    observation: null,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksum: null,
    ...ZERO_FLAGS,
    ...overrides,
  };
}

export function makeRawPassed({
  observation = makeObservation(),
  reason = PASS_REASON,
  ...overrides
} = {}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: RAW_REPORT_KIND,
    probeCode: 1,
    status: "passed",
    stage: null,
    reason,
    observation,
    ...overrides,
  };
}

export function makeRawSkipped({
  stage = "appkit-class",
  reason = SKIP_REASON,
  ...overrides
} = {}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: RAW_REPORT_KIND,
    probeCode: 2,
    status: "skipped",
    stage,
    reason,
    observation: null,
    ...overrides,
  };
}

export function makeRawFailed({
  stage = "attribute-query",
  reason = FAIL_REASON,
  ...overrides
} = {}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: RAW_REPORT_KIND,
    probeCode: 3,
    status: "failed",
    stage,
    reason,
    observation: null,
    ...overrides,
  };
}
