#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  ACCESSIBILITY_EVIDENCE_BOUNDARY,
  ACCESSIBILITY_FINAL_TAG,
  ACCESSIBILITY_PROOF_KIND,
  ACCESSIBILITY_RAW_1_TAG,
  ACCESSIBILITY_RAW_2_TAG,
  assembleAccessibilityProofReport,
  recomputeRepeatDigest,
  validateAccessibilityProofReport,
  validateRawPassedReport,
} from "./write-accessibility-proof.mjs";

const dir = dirname(fileURLToPath(import.meta.url));

function node(
  virtualViewId,
  className,
  label,
  text,
  bounds,
  states,
  children,
  actions,
) {
  return {
    virtualViewId,
    nodeInfoObjectCreated: true,
    packageName: "com.moui.sun.proof",
    className,
    label,
    text,
    boundsInParent: bounds,
    boundsInScreen: bounds.map((value, index) =>
      value + (index < 2 ? 100 : 100),
    ),
    enabled: states.enabled,
    visibleToUser: states.visibleToUser,
    focused: states.focused,
    selected: states.selected,
    checkable: states.checkable,
    checked: states.checked,
    clickable: states.clickable,
    scrollable: states.scrollable,
    busyStateSupported: false,
    busyState: null,
    childCount: children.length,
    childVirtualIds: children,
    actionCodes: actions,
  };
}

function rawPassedReport() {
  const observation = {
    provider: {
      className: "com.moui.sun.proof.SunAccessibilityNodeProvider",
      isAccessibilityNodeProviderSubclass: true,
      retrievedThroughHostView: true,
      attachedToWindow: true,
      virtualViewIdBase: 1,
      nodeCount: 6,
      snapshotRevision: 1,
    },
    nodes: {
      root: node(
        1,
        "android.view.ViewGroup",
        "",
        null,
        [0, 0, 320, 240],
        {
          enabled: true,
          visibleToUser: true,
          focused: false,
          selected: false,
          checkable: false,
          checked: false,
          clickable: false,
          scrollable: false,
        },
        [2, 3, 4, 5, 6],
        [],
      ),
      save: node(
        2,
        "android.widget.Button",
        "Save",
        null,
        [10, 10, 90, 40],
        {
          enabled: true,
          visibleToUser: true,
          focused: false,
          selected: false,
          checkable: false,
          checked: false,
          clickable: true,
          scrollable: false,
        },
        [],
        [16, 64],
      ),
      status: node(
        3,
        "android.widget.TextView",
        "Status",
        null,
        [10, 50, 190, 74],
        {
          enabled: true,
          visibleToUser: false,
          focused: false,
          selected: false,
          checkable: false,
          checked: false,
          clickable: false,
          scrollable: false,
        },
        [],
        [64],
      ),
      field: node(
        4,
        "android.widget.EditText",
        "Name",
        "Ada",
        [10, 90, 190, 120],
        {
          enabled: true,
          visibleToUser: true,
          focused: true,
          selected: true,
          checkable: false,
          checked: false,
          clickable: false,
          scrollable: false,
        },
        [],
        [64, 2097152],
      ),
      checkbox: node(
        5,
        "android.widget.CheckBox",
        "Enable animations",
        null,
        [10, 130, 130, 160],
        {
          enabled: true,
          visibleToUser: true,
          focused: false,
          selected: false,
          checkable: true,
          checked: true,
          clickable: true,
          scrollable: false,
        },
        [],
        [16, 64],
      ),
      disabled: node(
        6,
        "android.widget.Button",
        "Disabled",
        null,
        [10, 170, 90, 200],
        {
          enabled: false,
          visibleToUser: true,
          focused: false,
          selected: false,
          checkable: false,
          checked: false,
          clickable: true,
          scrollable: false,
        },
        [],
        [16, 64],
      ),
    },
    actions: {
      supported: [
        {
          nodeId: "save",
          androidActionCode: 16,
          attemptedRevision: 1,
          providerReturned: true,
          engineStatus: 0,
          engineReason: "action request queued",
          queueCountAfter: 1,
        },
        {
          nodeId: "field",
          androidActionCode: 64,
          attemptedRevision: 1,
          providerReturned: true,
          engineStatus: 0,
          engineReason: "action request queued",
          queueCountAfter: 2,
        },
        {
          nodeId: "field",
          androidActionCode: 2097152,
          attemptedRevision: 1,
          providerReturned: true,
          engineStatus: 0,
          engineReason: "action request queued",
          queueCountAfter: 3,
        },
      ],
      rejected: [
        {
          nodeId: "checkbox",
          androidActionCode: 32,
          attemptedRevision: 1,
          providerReturned: false,
          engineStatus: 5,
          engineReason: "unsupported Android action",
          queueCountAfter: 3,
        },
        {
          nodeId: "disabled",
          androidActionCode: 16,
          attemptedRevision: 1,
          providerReturned: false,
          engineStatus: 4,
          engineReason: "disabled node rejected action",
          queueCountAfter: 3,
        },
        {
          nodeId: "field",
          androidActionCode: 2097152,
          attemptedRevision: 1,
          providerReturned: false,
          engineStatus: 6,
          engineReason: "SetText action requires a value",
          queueCountAfter: 3,
        },
        {
          nodeId: "save",
          androidActionCode: 16,
          attemptedRevision: 0,
          providerReturned: false,
          engineStatus: 2,
          engineReason: "stale revision rejected action",
          queueCountAfter: 3,
        },
      ],
      queueCountBefore: 0,
      queueCountAfterSupported: 3,
      queueCountAfterRejected: 3,
      engineQueue: [
        { nodeId: "save", revision: 1, action: "Press", value: null },
        { nodeId: "field", revision: 1, action: "Focus", value: null },
        {
          nodeId: "field",
          revision: 1,
          action: "SetValue",
          value: "Ada Lovelace",
        },
      ],
    },
    announcements: {
      attempts: 2,
      deliveryClaimed: false,
      route: "android.view.View.announceForAccessibility",
    },
    focus: {
      attempts: 1,
      deliveryClaimed: false,
      route:
        "android.view.View.sendAccessibilityEvent(TYPE_VIEW_ACCESSIBILITY_FOCUSED)",
    },
    portableTree: {
      beforeRevision: 1,
      afterRevision: 1,
      beforeNodeCount: 6,
      afterNodeCount: 6,
      nodeOrder: ["root", "save", "status", "field", "checkbox", "disabled"],
      unchanged: true,
    },
    runtime: {
      androidRelease: "15",
      sdkInt: 35,
      process: "same-app-process",
      boundary: ACCESSIBILITY_EVIDENCE_BOUNDARY,
    },
    cleanup: {
      bridgeDisposed: true,
      containerDetached: true,
      containerElementCountAfterDispose: 0,
      leakedProcessesObserved: false,
      processCleanupBoundary:
        "android-emulator-runner-validates-launch-exit-status-and-terminates-uninstalls-proof-apk",
      registryRemoved: true,
      retainedBridgeObjectCount: 0,
      retainedElementObjectCount: 0,
      retainedRuntimeObjectCount: 0,
      spawnedProcessCount: 0,
    },
  };
  const report = {
    schemaVersion: 1,
    kind: ACCESSIBILITY_PROOF_KIND,
    status: "passed",
    reason: "",
    evidenceBoundary: ACCESSIBILITY_EVIDENCE_BOUNDARY,
    observation,
  };
  report.repeatDigest = recomputeRepeatDigest(report);
  return report;
}

function rawSkippedReport(reason) {
  return {
    schemaVersion: 1,
    kind: ACCESSIBILITY_PROOF_KIND,
    status: "skipped",
    reason,
    evidenceBoundary: ACCESSIBILITY_EVIDENCE_BOUNDARY,
  };
}

function taggedLog(raw1, raw2 = raw1, final = raw1) {
  return [
    `I ${ACCESSIBILITY_RAW_1_TAG}: ${raw1}`,
    `I ${ACCESSIBILITY_RAW_2_TAG}: ${raw2}`,
    `I ${ACCESSIBILITY_FINAL_TAG}: ${final}`,
  ].join("\n");
}

function passedMetadata() {
  return {
    emulatorApi: 35,
    emulatorImage: "system-images;android-35;google_apis;x86_64",
    emulatorAbi: "x86_64",
    avdName: "moui-sun-proof-api35",
    bootStatus: "completed",
    bootDurationSeconds: 12,
    sysBootCompleted: "1",
    accelerationMode: "tcg-software",
    accelerationFlag: "-accel off",
    accelerationEnv: "ANDROID_I_WANT_MY_TCG=yes",
    accelerationReason: "software TCG selected",
  };
}

function checkReport(report) {
  const root = mkdtempSync(join(tmpdir(), "moui-a11y-gate-"));
  try {
    const reportPath = join(root, "accessibility-proof.json");
    writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
    return spawnSync(
      process.execPath,
      [join(dir, "check-accessibility-proof.mjs"), reportPath],
      { encoding: "utf8", timeout: 10000 },
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("passed two-pass raw provider report is byte-identical and validates", () => {
  const raw = rawPassedReport();
  assert.deepEqual(validateRawPassedReport(raw), []);
  const report = assembleAccessibilityProofReport({
    logText: taggedLog(JSON.stringify(raw)),
    metadata: passedMetadata(),
  });
  assert.deepEqual(validateAccessibilityProofReport(report), []);
  assert.equal(report.status, "passed");
  assert.equal(report.passes, 2);
  assert.equal(report.rawReportsByteIdentical, true);
  assert.equal(report.repeatIdentity, true);
  assert.equal(report.runtimeObserved, true);
  assert.equal(report.repeatDigest, raw.repeatDigest);
  assert.match(report.rawReportSha256, /^[0-9a-f]{64}$/);
  const gate = checkReport(report);
  assert.equal(gate.status, 0, gate.stderr);
  assert.match(gate.stdout, /Android accessibility provider in-process observation PASSED/);
  assert.doesNotMatch(gate.stdout, /honest SKIP/);
});

test("repeat-identity mismatch fails closed and cannot become a pass", () => {
  const raw1 = rawPassedReport();
  const raw2 = rawPassedReport();
  raw2.repeatDigest = "fnv1a64:1";
  const report = assembleAccessibilityProofReport({
    logText: taggedLog(JSON.stringify(raw1), JSON.stringify(raw2)),
    metadata: passedMetadata(),
  });
  assert.deepEqual(validateAccessibilityProofReport(report), []);
  assert.equal(report.status, "failed");
  assert.equal(report.runtimeObserved, false);
  assert.equal(report.rawReportsByteIdentical, false);
  assert.match(report.reason, /validation failed/);
  const gate = checkReport(report);
  assert.equal(gate.status, 1);
  assert.match(gate.stderr, /observation FAILED/);
});

test("provider-unavailable SKIP requires identical raw pairs and does not promote runtime", () => {
  const raw = rawSkippedReport(
    "SKIP: Android AccessibilityNodeProvider runtime unavailable",
  );
  const report = assembleAccessibilityProofReport({
    logText: taggedLog(JSON.stringify(raw)),
    metadata: {
      ...passedMetadata(),
      bootStatus: "completed",
    },
  });
  assert.deepEqual(validateAccessibilityProofReport(report), []);
  assert.equal(report.status, "skipped");
  assert.equal(report.passes, 2);
  assert.equal(report.rawReportsByteIdentical, true);
  assert.equal(report.runtimeObserved, false);
  assert.equal(report.observation, null);
  assert.equal(report.repeatDigest, null);
  const gate = checkReport(report);
  assert.equal(gate.status, 0, gate.stderr);
  assert.match(gate.stdout, /honest SKIP/);
  assert.doesNotMatch(gate.stdout, /PASSED/);
});

test("honest managed-emulator TCG timeout SKIP is accepted without promotion", () => {
  const report = assembleAccessibilityProofReport({
    mode: "skipped",
    reason:
      "SKIP: managed software-TCG emulator did not boot within 900s; accelerationMode=tcg-software; bootStatus=timeout",
    metadata: {
      emulatorApi: 35,
      emulatorImage: "system-images;android-35;google_apis;x86_64",
      emulatorAbi: "x86_64",
      avdName: "moui-sun-proof-api35",
      bootStatus: "timeout",
      bootDurationSeconds: 901,
      sysBootCompleted: null,
      accelerationMode: "tcg-software",
      accelerationFlag: "-accel off",
      accelerationEnv: "ANDROID_I_WANT_MY_TCG=yes",
      accelerationReason: "software TCG selected",
    },
  });
  assert.deepEqual(validateAccessibilityProofReport(report), []);
  assert.equal(report.status, "skipped");
  assert.equal(report.passes, 0);
  assert.equal(report.runtimeObserved, false);
  assert.equal(report.rawReport, null);
  const gate = checkReport(report);
  assert.equal(gate.status, 0, gate.stderr);
  assert.match(gate.stdout, /honest SKIP/);
});

test("claimed TalkBack/service/inspector/screen-reader/physical-device/parity/support fields are rejected", () => {
  const raw = rawPassedReport();
  const report = assembleAccessibilityProofReport({
    logText: taggedLog(JSON.stringify(raw)),
    metadata: passedMetadata(),
  });
  const claimFields = [
    "talkback",
    "serviceBinding",
    "inspector",
    "screenReader",
    "physicalDeviceL3",
    "mobileAccessibilityParity",
    "accessibilitySupported",
  ];
  for (const field of claimFields) {
    const claimed = structuredClone(report);
    claimed.capabilities = { [field]: true };
    const errors = validateAccessibilityProofReport(claimed);
    assert.ok(
      errors.some((error) => /forbidden capability claim field/.test(error)),
      `expected claim field ${field} to be rejected`,
    );
    const gate = checkReport(claimed);
    assert.equal(gate.status, 1, `claim field ${field} must fail the CI gate`);
  }
  const claimedRaw = structuredClone(raw);
  claimedRaw.observation.runtime.claims = { serviceBinding: true };
  assert.ok(
    validateRawPassedReport(claimedRaw).some((error) =>
      /forbidden capability claim field/.test(error),
    ),
  );
});

test("missing or malformed accessibility tags fail closed, never as SKIP", () => {
  const raw = rawPassedReport();
  const missingFinal = taggedLog(JSON.stringify(raw), JSON.stringify(raw))
    .split("\n")
    .slice(0, 2)
    .join("\n");
  const missing = assembleAccessibilityProofReport({
    logText: missingFinal,
    metadata: passedMetadata(),
  });
  assert.equal(missing.status, "failed");
  assert.equal(missing.runtimeObserved, false);
  assert.match(missing.reason, /missing MOUI_ANDROID_A11Y_PROOF/);
  assert.doesNotMatch(missing.reason, /^SKIP:/);
  const gate = checkReport(missing);
  assert.equal(gate.status, 1);
  assert.match(gate.stderr, /observation FAILED/);

  const malformed = assembleAccessibilityProofReport({
    logText: taggedLog("{not-json}"),
    metadata: passedMetadata(),
  });
  assert.equal(malformed.status, "failed");
  assert.match(malformed.reason, /JSON did not parse/);
});

test("provider fail-closed raw report is preserved as failure and rejected by the gate", () => {
  const raw = {
    schemaVersion: 1,
    kind: ACCESSIBILITY_PROOF_KIND,
    status: "failed",
    reason: "FAILED: Android provider observation did not meet expectations",
    evidenceBoundary: ACCESSIBILITY_EVIDENCE_BOUNDARY,
  };
  const report = assembleAccessibilityProofReport({
    logText: taggedLog(JSON.stringify(raw)),
    metadata: passedMetadata(),
  });
  assert.deepEqual(validateAccessibilityProofReport(report), []);
  assert.equal(report.status, "failed");
  assert.equal(report.runtimeObserved, false);
  assert.equal(report.observation, null);
  const gate = checkReport(report);
  assert.equal(gate.status, 1);
  assert.match(gate.stderr, /observation FAILED/);
});
