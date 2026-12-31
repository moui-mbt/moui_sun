#!/usr/bin/env node
// Assemble artifacts/android/accessibility-proof.json from the managed Android
// emulator runner metadata and the three distinct in-process logcat reports:
// MOUI_ANDROID_A11Y_RAW_1, MOUI_ANDROID_A11Y_RAW_2, and MOUI_ANDROID_A11Y_PROOF.
// A pass requires two byte-identical provider passes over the shared engine,
// real AccessibilityNodeInfo observations, fail-closed action routing, clean
// disposal, and an honest in-process boundary. Missing or claimed evidence is a
// failure; an explicit bounded emulator/provider-unavailable SKIP is accepted
// without promotion to runtime parity.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const ACCESSIBILITY_PROOF_KIND = "moui-sun-android-a11y-proof";
export const ACCESSIBILITY_EVIDENCE_BOUNDARY =
  "android-emulator-accessibility-node-provider-in-process-query-action-" +
  "not-talkback-not-accessibility-service-not-inspector-not-physical-" +
  "device-L3";
export const ACCESSIBILITY_RAW_1_TAG = "MOUI_ANDROID_A11Y_RAW_1";
export const ACCESSIBILITY_RAW_2_TAG = "MOUI_ANDROID_A11Y_RAW_2";
export const ACCESSIBILITY_FINAL_TAG = "MOUI_ANDROID_A11Y_PROOF";
export const ACCESSIBILITY_REPEAT_MODE =
  "two-sequential-in-process-provider-passes-fresh-attached-views";
export const FORBIDDEN_CLAIM_FIELDS = [
  "talkback",
  "servicebinding",
  "inspector",
  "screenreader",
  "physicaldevicel3",
  "mobileaccessibilityparity",
  "accessibilitysupported",
];

const ACCELERATION_MODES = ["kvm", "tcg-software", "unknown"];
const EXPECTED_IDS = [
  "root",
  "save",
  "status",
  "field",
  "checkbox",
  "disabled",
];
const EXPECTED_CLASSES = [
  "android.view.ViewGroup",
  "android.widget.Button",
  "android.widget.TextView",
  "android.widget.EditText",
  "android.widget.CheckBox",
  "android.widget.Button",
];
const EXPECTED_LABELS = [
  "",
  "Save",
  "Status",
  "Name",
  "Enable animations",
  "Disabled",
];
const EXPECTED_TEXT = [null, null, null, "Ada", null, null];
const EXPECTED_BOUNDS = [
  [0, 0, 320, 240],
  [10, 10, 90, 40],
  [10, 50, 190, 74],
  [10, 90, 190, 120],
  [10, 130, 130, 160],
  [10, 170, 90, 200],
];
const EXPECTED_ENABLED = [true, true, true, true, true, false];
const EXPECTED_VISIBLE = [true, true, false, true, true, true];
const EXPECTED_FOCUSED = [false, false, false, true, false, false];
const EXPECTED_SELECTED = [false, false, false, true, false, false];
const EXPECTED_CHECKABLE = [false, false, false, false, true, false];
const EXPECTED_CHECKED = [false, false, false, false, true, false];
const EXPECTED_CLICKABLE = [false, true, false, false, true, true];
const EXPECTED_SCROLLABLE = [false, false, false, false, false, false];
const EXPECTED_ACTIONS = [
  [],
  [16, 64],
  [64],
  [64, 2097152],
  [16, 64],
  [16, 64],
];
const SUPPORTED_ACTION_CODES = [16, 64, 2097152];
const REJECTED_ACTION_CODES = [32, 16, 2097152, 16];

function finiteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalizedClaimKey(key) {
  return String(key)
    .replace(/[^A-Za-z0-9]/g, "")
    .toLowerCase();
}

function collectClaimFields(value, path, errors) {
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      collectClaimFields(value[index], `${path}[${index}]`, errors);
    }
    return;
  }
  if (!isPlainObject(value)) {
    return;
  }
  for (const [key, nested] of Object.entries(value)) {
    const normalized = normalizedClaimKey(key);
    if (FORBIDDEN_CLAIM_FIELDS.includes(normalized)) {
      errors.push(
        `forbidden capability claim field ${path}.${key} is present`,
      );
    }
    collectClaimFields(nested, `${path}.${key}`, errors);
  }
}

function fnv1a64BigInt(bytes) {
  let hash = 14695981039346656037n;
  const prime = 1099511628211n;
  const mask = 0xffffffffffffffffn;
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = (hash * prime) & mask;
  }
  return hash;
}

export function recomputeRepeatDigest(report) {
  const payload = { ...report };
  delete payload.repeatDigest;
  const bytes = Buffer.from(JSON.stringify(payload), "utf8");
  return `fnv1a64:${fnv1a64BigInt(bytes).toString(10)}`;
}

function parseTaggedJson(logText, tag) {
  const lines = String(logText).split(/\r?\n/).filter((line) => line.includes(tag));
  if (lines.length === 0) {
    return { tag, count: 0, parsed: null, rawText: null, parseError: null };
  }
  if (lines.length !== 1) {
    return {
      tag,
      count: lines.length,
      parsed: null,
      rawText: null,
      parseError: `expected exactly one ${tag} line, found ${lines.length}`,
    };
  }
  const line = lines[0];
  const tagIndex = line.indexOf(tag);
  const start = line.indexOf("{", tagIndex);
  const end = line.lastIndexOf("}");
  if (start < 0 || end < start) {
    return {
      tag,
      count: 1,
      parsed: null,
      rawText: null,
      parseError: `${tag} logcat line did not contain one JSON object`,
    };
  }
  const rawText = line.slice(start, end + 1);
  try {
    return {
      tag,
      count: 1,
      parsed: JSON.parse(rawText),
      rawText,
      parseError: null,
    };
  } catch (error) {
    return {
      tag,
      count: 1,
      parsed: null,
      rawText,
      parseError: `${tag} JSON did not parse: ${error.message}`,
    };
  }
}

function arraysEqual(actual, expected) {
  return (
    Array.isArray(actual) &&
    actual.length === expected.length &&
    actual.every((value, index) => value === expected[index])
  );
}

function sha256(text) {
  return createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex");
}

function validateCommonRawReport(report, errors, prefix) {
  if (!isPlainObject(report)) {
    errors.push(`${prefix} is not a JSON object`);
    return;
  }
  if (report.schemaVersion !== 1) {
    errors.push(`${prefix}.schemaVersion is not 1`);
  }
  if (report.kind !== ACCESSIBILITY_PROOF_KIND) {
    errors.push(`${prefix}.kind is not ${ACCESSIBILITY_PROOF_KIND}`);
  }
  if (report.evidenceBoundary !== ACCESSIBILITY_EVIDENCE_BOUNDARY) {
    errors.push(`${prefix}.evidenceBoundary is not the bounded in-process boundary`);
  }
}

function validateRawSkippedReport(report, errors, prefix) {
  validateCommonRawReport(report, errors, prefix);
  if (!isPlainObject(report)) {
    return;
  }
  if (report.status !== "skipped") {
    errors.push(`${prefix}.status is not skipped`);
  }
  if (
    typeof report.reason !== "string" ||
    !report.reason.startsWith("SKIP:") ||
    report.reason.trim().length <= 5
  ) {
    errors.push(`${prefix}.reason is not an explicit SKIP reason`);
  }
}

function validateRawFailedReport(report, errors, prefix) {
  validateCommonRawReport(report, errors, prefix);
  if (!isPlainObject(report)) {
    return;
  }
  if (report.status !== "failed") {
    errors.push(`${prefix}.status is not failed`);
  }
  if (
    typeof report.reason !== "string" ||
    report.reason.trim().length === 0 ||
    report.reason.startsWith("SKIP:")
  ) {
    errors.push(`${prefix}.reason is not a concrete non-SKIP failure reason`);
  }
}

function validateProvider(provider, errors) {
  if (!isPlainObject(provider)) {
    errors.push("observation.provider is missing");
    return;
  }
  if (provider.className !== "com.moui.sun.proof.SunAccessibilityNodeProvider") {
    errors.push("observation.provider.className is not the bounded provider");
  }
  for (const field of [
    "isAccessibilityNodeProviderSubclass",
    "retrievedThroughHostView",
    "attachedToWindow",
  ]) {
    if (provider[field] !== true) {
      errors.push(`observation.provider.${field} is not true`);
    }
  }
  if (provider.virtualViewIdBase !== 1) {
    errors.push("observation.provider.virtualViewIdBase is not 1");
  }
  if (provider.nodeCount !== 6) {
    errors.push("observation.provider.nodeCount is not 6");
  }
  if (provider.snapshotRevision !== 1) {
    errors.push("observation.provider.snapshotRevision is not 1");
  }
}

function validateNodes(nodes, errors) {
  if (!isPlainObject(nodes)) {
    errors.push("observation.nodes is missing");
    return;
  }
  for (let index = 0; index < EXPECTED_IDS.length; index += 1) {
    const id = EXPECTED_IDS[index];
    const node = nodes[id];
    if (!isPlainObject(node)) {
      errors.push(`observation.nodes.${id} is missing`);
      continue;
    }
    const prefix = `observation.nodes.${id}`;
    if (node.virtualViewId !== index + 1) {
      errors.push(`${prefix}.virtualViewId is not ${index + 1}`);
    }
    if (node.nodeInfoObjectCreated !== true) {
      errors.push(`${prefix}.nodeInfoObjectCreated is not true`);
    }
    if (node.packageName !== "com.moui.sun.proof") {
      errors.push(`${prefix}.packageName is not com.moui.sun.proof`);
    }
    if (node.className !== EXPECTED_CLASSES[index]) {
      errors.push(`${prefix}.className mismatch`);
    }
    if (node.label !== EXPECTED_LABELS[index]) {
      errors.push(`${prefix}.label mismatch`);
    }
    if (node.text !== EXPECTED_TEXT[index]) {
      errors.push(`${prefix}.text mismatch`);
    }
    if (!arraysEqual(node.boundsInParent, EXPECTED_BOUNDS[index])) {
      errors.push(`${prefix}.boundsInParent mismatch`);
    }
    if (!Array.isArray(node.boundsInScreen) || node.boundsInScreen.length !== 4) {
      errors.push(`${prefix}.boundsInScreen is not a four-edge rect`);
    }
    if (node.enabled !== EXPECTED_ENABLED[index]) {
      errors.push(`${prefix}.enabled mismatch`);
    }
    if (node.visibleToUser !== EXPECTED_VISIBLE[index]) {
      errors.push(`${prefix}.visibleToUser mismatch`);
    }
    if (node.focused !== EXPECTED_FOCUSED[index]) {
      errors.push(`${prefix}.focused mismatch`);
    }
    if (node.selected !== EXPECTED_SELECTED[index]) {
      errors.push(`${prefix}.selected mismatch`);
    }
    if (node.checkable !== EXPECTED_CHECKABLE[index]) {
      errors.push(`${prefix}.checkable mismatch`);
    }
    if (node.checked !== EXPECTED_CHECKED[index]) {
      errors.push(`${prefix}.checked mismatch`);
    }
    if (node.clickable !== EXPECTED_CLICKABLE[index]) {
      errors.push(`${prefix}.clickable mismatch`);
    }
    if (node.scrollable !== EXPECTED_SCROLLABLE[index]) {
      errors.push(`${prefix}.scrollable mismatch`);
    }
    if (node.busyStateSupported !== false) {
      errors.push(`${prefix}.busyStateSupported must be false`);
    }
    if (node.busyState !== null) {
      errors.push(`${prefix}.busyState must be null`);
    }
    if (node.childCount !== (index === 0 ? 5 : 0)) {
      errors.push(`${prefix}.childCount mismatch`);
    }
    if (
      !arraysEqual(
        node.childVirtualIds,
        index === 0 ? [2, 3, 4, 5, 6] : [],
      )
    ) {
      errors.push(`${prefix}.childVirtualIds mismatch`);
    }
    if (!arraysEqual(node.actionCodes, EXPECTED_ACTIONS[index])) {
      errors.push(`${prefix}.actionCodes mismatch`);
    }
  }
  const rootScreen = nodes.root?.boundsInScreen;
  if (!Array.isArray(rootScreen) || rootScreen.length !== 4) {
    return;
  }
  const offsetX = rootScreen[0] - EXPECTED_BOUNDS[0][0];
  const offsetY = rootScreen[1] - EXPECTED_BOUNDS[0][1];
  for (let index = 0; index < EXPECTED_IDS.length; index += 1) {
    const node = nodes[EXPECTED_IDS[index]];
    if (!isPlainObject(node) || !Array.isArray(node.boundsInScreen)) {
      continue;
    }
    const expectedScreen = [
      EXPECTED_BOUNDS[index][0] + offsetX,
      EXPECTED_BOUNDS[index][1] + offsetY,
      EXPECTED_BOUNDS[index][2] + offsetX,
      EXPECTED_BOUNDS[index][3] + offsetY,
    ];
    if (!arraysEqual(node.boundsInScreen, expectedScreen)) {
      errors.push(
        `observation.nodes.${EXPECTED_IDS[index]}.boundsInScreen does not share the host View offset`,
      );
    }
  }
}

function validateSupportedAction(action, index, errors) {
  const prefix = `observation.actions.supported[${index}]`;
  if (!isPlainObject(action)) {
    errors.push(`${prefix} is missing`);
    return;
  }
  const expectedNode = ["save", "field", "field"][index];
  const expectedCode = SUPPORTED_ACTION_CODES[index];
  const expectedQueue = index + 1;
  if (action.nodeId !== expectedNode) {
    errors.push(`${prefix}.nodeId mismatch`);
  }
  if (action.androidActionCode !== expectedCode) {
    errors.push(`${prefix}.androidActionCode mismatch`);
  }
  if (action.attemptedRevision !== 1) {
    errors.push(`${prefix}.attemptedRevision is not 1`);
  }
  if (action.providerReturned !== true) {
    errors.push(`${prefix}.providerReturned is not true`);
  }
  if (action.engineStatus !== 0) {
    errors.push(`${prefix}.engineStatus is not 0`);
  }
  if (action.queueCountAfter !== expectedQueue) {
    errors.push(`${prefix}.queueCountAfter is not ${expectedQueue}`);
  }
  if (
    typeof action.engineReason !== "string" ||
    !action.engineReason.toLowerCase().includes("queued")
  ) {
    errors.push(`${prefix}.engineReason does not report a queued action`);
  }
}

function validateRejectedAction(action, index, errors) {
  const prefix = `observation.actions.rejected[${index}]`;
  if (!isPlainObject(action)) {
    errors.push(`${prefix} is missing`);
    return;
  }
  const expectedStatuses = [5, 4, 6, 2];
  const expectedNode = ["checkbox", "disabled", "field", "save"][index];
  const expectedRevision = index === 3 ? 0 : 1;
  if (action.nodeId !== expectedNode) {
    errors.push(`${prefix}.nodeId mismatch`);
  }
  if (action.androidActionCode !== REJECTED_ACTION_CODES[index]) {
    errors.push(`${prefix}.androidActionCode mismatch`);
  }
  if (action.attemptedRevision !== expectedRevision) {
    errors.push(`${prefix}.attemptedRevision mismatch`);
  }
  if (action.providerReturned !== false) {
    errors.push(`${prefix}.providerReturned must be false`);
  }
  if (action.engineStatus !== expectedStatuses[index]) {
    errors.push(`${prefix}.engineStatus mismatch`);
  }
  if (action.queueCountAfter !== 3) {
    errors.push(`${prefix}.queueCountAfter changed after rejection`);
  }
}

function validateActions(actions, errors) {
  if (!isPlainObject(actions)) {
    errors.push("observation.actions is missing");
    return;
  }
  if (!Array.isArray(actions.supported) || actions.supported.length !== 3) {
    errors.push("observation.actions.supported must contain 3 entries");
  } else {
    for (let index = 0; index < 3; index += 1) {
      validateSupportedAction(actions.supported[index], index, errors);
    }
  }
  if (!Array.isArray(actions.rejected) || actions.rejected.length !== 4) {
    errors.push("observation.actions.rejected must contain 4 entries");
  } else {
    for (let index = 0; index < 4; index += 1) {
      validateRejectedAction(actions.rejected[index], index, errors);
    }
  }
  if (actions.queueCountBefore !== 0) {
    errors.push("observation.actions.queueCountBefore is not 0");
  }
  if (actions.queueCountAfterSupported !== 3) {
    errors.push("observation.actions.queueCountAfterSupported is not 3");
  }
  if (actions.queueCountAfterRejected !== 3) {
    errors.push("observation.actions.queueCountAfterRejected is not 3");
  }
  if (!Array.isArray(actions.engineQueue) || actions.engineQueue.length !== 3) {
    errors.push("observation.actions.engineQueue must contain 3 entries");
  } else {
    const expectedQueue = [
      { nodeId: "save", revision: 1, action: "Press", value: null },
      { nodeId: "field", revision: 1, action: "Focus", value: null },
      {
        nodeId: "field",
        revision: 1,
        action: "SetValue",
        value: "Ada Lovelace",
      },
    ];
    for (let index = 0; index < 3; index += 1) {
      const actual = actions.engineQueue[index];
      const expected = expectedQueue[index];
      if (
        !isPlainObject(actual) ||
        actual.nodeId !== expected.nodeId ||
        actual.revision !== expected.revision ||
        actual.action !== expected.action ||
        actual.value !== expected.value
      ) {
        errors.push(`observation.actions.engineQueue[${index}] mismatch`);
      }
    }
  }
}

function validateAnnouncementsAndFocus(announcements, focus, errors) {
  if (!isPlainObject(announcements)) {
    errors.push("observation.announcements is missing");
  } else {
    if (announcements.attempts !== 2) {
      errors.push("observation.announcements.attempts is not 2");
    }
    if (announcements.deliveryClaimed !== false) {
      errors.push("observation.announcements.deliveryClaimed must be false");
    }
    if (
      announcements.route !== "android.view.View.announceForAccessibility"
    ) {
      errors.push("observation.announcements.route mismatch");
    }
  }
  if (!isPlainObject(focus)) {
    errors.push("observation.focus is missing");
  } else {
    if (focus.attempts !== 1) {
      errors.push("observation.focus.attempts is not 1");
    }
    if (focus.deliveryClaimed !== false) {
      errors.push("observation.focus.deliveryClaimed must be false");
    }
    if (
      focus.route !==
      "android.view.View.sendAccessibilityEvent(TYPE_VIEW_ACCESSIBILITY_FOCUSED)"
    ) {
      errors.push("observation.focus.route mismatch");
    }
  }
}

function validatePortableTree(tree, errors) {
  if (!isPlainObject(tree)) {
    errors.push("observation.portableTree is missing");
    return;
  }
  if (tree.unchanged !== true) {
    errors.push("observation.portableTree.unchanged is not true");
  }
  for (const field of ["beforeRevision", "afterRevision"]) {
    if (tree[field] !== 1) {
      errors.push(`observation.portableTree.${field} is not 1`);
    }
  }
  for (const field of ["beforeNodeCount", "afterNodeCount"]) {
    if (tree[field] !== 6) {
      errors.push(`observation.portableTree.${field} is not 6`);
    }
  }
  if (!arraysEqual(tree.nodeOrder, EXPECTED_IDS)) {
    errors.push("observation.portableTree.nodeOrder mismatch");
  }
}

function validateCleanup(cleanup, errors) {
  if (!isPlainObject(cleanup)) {
    errors.push("observation.cleanup is missing");
    return;
  }
  for (const field of [
    "bridgeDisposed",
    "containerDetached",
    "leakedProcessesObserved",
  ]) {
    const expected = field === "leakedProcessesObserved" ? false : true;
    if (cleanup[field] !== expected) {
      errors.push(`observation.cleanup.${field} mismatch`);
    }
  }
  if (cleanup.containerElementCountAfterDispose !== 0) {
    errors.push(
      "observation.cleanup.containerElementCountAfterDispose is not 0",
    );
  }
  if (cleanup.registryRemoved !== true) {
    errors.push("observation.cleanup.registryRemoved is not true");
  }
  if (
    cleanup.processCleanupBoundary !==
    "android-emulator-runner-validates-launch-exit-status-and-terminates-uninstalls-proof-apk"
  ) {
    errors.push("observation.cleanup.processCleanupBoundary mismatch");
  }
  for (const field of [
    "retainedBridgeObjectCount",
    "retainedElementObjectCount",
    "retainedRuntimeObjectCount",
    "spawnedProcessCount",
  ]) {
    if (cleanup[field] !== 0) {
      errors.push(`observation.cleanup.${field} is not 0`);
    }
  }
}

function validateRuntime(runtime, errors) {
  if (!isPlainObject(runtime)) {
    errors.push("observation.runtime is missing");
    return;
  }
  if (
    typeof runtime.androidRelease !== "string" ||
    runtime.androidRelease.trim().length === 0
  ) {
    errors.push("observation.runtime.androidRelease is empty");
  }
  if (
    !Number.isInteger(runtime.sdkInt) ||
    runtime.sdkInt <= 0
  ) {
    errors.push("observation.runtime.sdkInt is not a positive integer");
  }
  if (runtime.process !== "same-app-process") {
    errors.push("observation.runtime.process is not same-app-process");
  }
  if (runtime.boundary !== ACCESSIBILITY_EVIDENCE_BOUNDARY) {
    errors.push("observation.runtime.boundary is not the bounded in-process boundary");
  }
}

export function validateRawPassedReport(report) {
  const errors = [];
  validateCommonRawReport(report, errors, "report");
  if (!isPlainObject(report)) {
    return errors;
  }
  if (report.status !== "passed") {
    errors.push("report.status is not passed");
  }
  if (report.reason !== "") {
    errors.push("a passed raw report must have an empty reason");
  }
  collectClaimFields(report, "report", errors);
  const observation = report.observation;
  if (!isPlainObject(observation)) {
    errors.push("report.observation is missing");
    return errors;
  }
  if (Object.keys(observation).length !== 8) {
    errors.push("report.observation must contain exactly 8 merged keys");
  }
  validateProvider(observation.provider, errors);
  validateNodes(observation.nodes, errors);
  validateActions(observation.actions, errors);
  validateAnnouncementsAndFocus(
    observation.announcements,
    observation.focus,
    errors,
  );
  validatePortableTree(observation.portableTree, errors);
  validateRuntime(observation.runtime, errors);
  validateCleanup(observation.cleanup, errors);
  const expectedDigest = recomputeRepeatDigest(report);
  if (
    typeof report.repeatDigest !== "string" ||
    !/^fnv1a64:[0-9]+$/.test(report.repeatDigest)
  ) {
    errors.push("report.repeatDigest is not an fnv1a64 checksum");
  } else if (report.repeatDigest !== expectedDigest) {
    errors.push(
      `report.repeatDigest is ${report.repeatDigest}, recomputed ${expectedDigest}`,
    );
  }
  return errors;
}

function envStringOrNull(name) {
  const raw = process.env[name];
  return raw === undefined || raw === "" ? null : raw;
}

function envNumberOrNull(name) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") {
    return null;
  }
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

export function accessibilityMetadataFromEnv() {
  return {
    emulatorApi: envNumberOrNull("MOUI_EMULATOR_API"),
    emulatorImage: envStringOrNull("MOUI_EMULATOR_IMAGE"),
    emulatorAbi: envStringOrNull("MOUI_EMULATOR_ABI"),
    avdName: envStringOrNull("MOUI_AVD_NAME"),
    bootStatus: envStringOrNull("MOUI_BOOT_STATUS"),
    bootDurationSeconds: envNumberOrNull("MOUI_BOOT_DURATION_SECONDS"),
    sysBootCompleted: envStringOrNull("MOUI_SYS_BOOT_COMPLETED"),
    accelerationMode: envStringOrNull("MOUI_ACCELERATION_MODE"),
    accelerationFlag: envStringOrNull("MOUI_ACCELERATION_FLAG"),
    accelerationEnv: envStringOrNull("MOUI_ACCELERATION_ENV"),
    accelerationReason: envStringOrNull("MOUI_ACCELERATION_REASON"),
  };
}

function defaultMetadata() {
  return {
    emulatorApi: null,
    emulatorImage: null,
    emulatorAbi: null,
    avdName: null,
    bootStatus: null,
    bootDurationSeconds: null,
    sysBootCompleted: null,
    accelerationMode: null,
    accelerationFlag: null,
    accelerationEnv: null,
    accelerationReason: null,
  };
}

function rawActivityFailure(mode, finalTag, raw1, raw2, reason, metadata) {
  const rawTextsPresent =
    raw1.count > 0 && raw2.count > 0 && raw1.rawText && raw2.rawText;
  const byteIdentical = rawTextsPresent
    ? raw1.rawText === raw2.rawText
    : null;
  const passes = Number(raw1.count > 0) + Number(raw2.count > 0);
  return {
    schemaVersion: 1,
    kind: ACCESSIBILITY_PROOF_KIND,
    status: "failed",
    activityReportStatus:
      finalTag.parsed?.status === "passed" ? null : finalTag.parsed?.status ?? null,
    passes,
    rawReportCount: passes,
    rawReportsByteIdentical: byteIdentical,
    repeatIdentity: byteIdentical,
    repeatMode:
      passes === 2 ? ACCESSIBILITY_REPEAT_MODE : null,
    rawReport: null,
    observation: null,
    repeatDigest: null,
    rawReportSha256: rawTextsPresent ? sha256(raw1.rawText) : null,
    runtimeObserved: false,
    emulatorApi: metadata.emulatorApi,
    emulatorImage: metadata.emulatorImage,
    emulatorAbi: metadata.emulatorAbi,
    avdName: metadata.avdName,
    bootStatus: metadata.bootStatus,
    bootDurationSeconds: metadata.bootDurationSeconds,
    sysBootCompleted: metadata.sysBootCompleted,
    accelerationMode: metadata.accelerationMode,
    accelerationFlag: metadata.accelerationFlag,
    accelerationEnv: metadata.accelerationEnv,
    accelerationReason: metadata.accelerationReason,
    evidenceBoundary: ACCESSIBILITY_EVIDENCE_BOUNDARY,
    reason: "FAILED: " + reason,
  };
}

export function assembleAccessibilityProofReport({
  mode = "activity",
  reason = "",
  logText = "",
  metadata = {},
}) {
  const normalizedMetadata = { ...defaultMetadata(), ...metadata };
  if (mode === "skipped") {
    const base = reason && reason.trim() ? reason.trim() : "managed Android emulator is unavailable";
    const skipReason = base.startsWith("SKIP:") ? base : "SKIP: " + base;
    return {
      schemaVersion: 1,
      kind: ACCESSIBILITY_PROOF_KIND,
      status: "skipped",
      activityReportStatus: null,
      passes: 0,
      rawReportCount: 0,
      rawReportsByteIdentical: null,
      repeatIdentity: null,
      repeatMode: null,
      rawReport: null,
      observation: null,
      repeatDigest: null,
      rawReportSha256: null,
      runtimeObserved: false,
      emulatorApi: normalizedMetadata.emulatorApi,
      emulatorImage: normalizedMetadata.emulatorImage,
      emulatorAbi: normalizedMetadata.emulatorAbi,
      avdName: normalizedMetadata.avdName,
      bootStatus: normalizedMetadata.bootStatus,
      bootDurationSeconds: normalizedMetadata.bootDurationSeconds,
      sysBootCompleted: normalizedMetadata.sysBootCompleted,
      accelerationMode: normalizedMetadata.accelerationMode,
      accelerationFlag: normalizedMetadata.accelerationFlag,
      accelerationEnv: normalizedMetadata.accelerationEnv,
      accelerationReason: normalizedMetadata.accelerationReason,
      evidenceBoundary: ACCESSIBILITY_EVIDENCE_BOUNDARY,
      reason: skipReason,
    };
  }
  if (mode === "failed") {
    const failureReason =
      reason && reason.trim()
        ? reason.trim()
        : "Android accessibility provider observation failed without a concrete reason";
    return {
      schemaVersion: 1,
      kind: ACCESSIBILITY_PROOF_KIND,
      status: "failed",
      activityReportStatus: null,
      passes: 0,
      rawReportCount: 0,
      rawReportsByteIdentical: null,
      repeatIdentity: null,
      repeatMode: null,
      rawReport: null,
      observation: null,
      repeatDigest: null,
      rawReportSha256: null,
      runtimeObserved: false,
      emulatorApi: normalizedMetadata.emulatorApi,
      emulatorImage: normalizedMetadata.emulatorImage,
      emulatorAbi: normalizedMetadata.emulatorAbi,
      avdName: normalizedMetadata.avdName,
      bootStatus: normalizedMetadata.bootStatus,
      bootDurationSeconds: normalizedMetadata.bootDurationSeconds,
      sysBootCompleted: normalizedMetadata.sysBootCompleted,
      accelerationMode: normalizedMetadata.accelerationMode,
      accelerationFlag: normalizedMetadata.accelerationFlag,
      accelerationEnv: normalizedMetadata.accelerationEnv,
      accelerationReason: normalizedMetadata.accelerationReason,
      evidenceBoundary: ACCESSIBILITY_EVIDENCE_BOUNDARY,
      reason: failureReason.startsWith("FAILED:")
        ? failureReason
        : "FAILED: " + failureReason,
    };
  }

  const raw1 = parseTaggedJson(logText, ACCESSIBILITY_RAW_1_TAG);
  const raw2 = parseTaggedJson(logText, ACCESSIBILITY_RAW_2_TAG);
  const finalTag = parseTaggedJson(logText, ACCESSIBILITY_FINAL_TAG);
  for (const parsed of [raw1, raw2, finalTag]) {
    if (parsed.count !== 1) {
      return rawActivityFailure(
        mode,
        finalTag,
        raw1,
        raw2,
        parsed.parseError ?? `missing ${parsed.tag} report line`,
        normalizedMetadata,
      );
    }
    if (parsed.parseError !== null || parsed.parsed === null) {
      return rawActivityFailure(
        mode,
        finalTag,
        raw1,
        raw2,
        parsed.parseError ?? `${parsed.tag} report was malformed`,
        normalizedMetadata,
      );
    }
  }
  const rawReportsIdentical = raw1.rawText === raw2.rawText;
  const finalMatchesRaw = finalTag.rawText === raw1.rawText;
  const repeatIdentity = rawReportsIdentical;
  const report = finalTag.parsed;
  const base = {
    schemaVersion: 1,
    kind: ACCESSIBILITY_PROOF_KIND,
    activityReportStatus: report.status ?? null,
    passes: 2,
    rawReportCount: 2,
    rawReportsByteIdentical: repeatIdentity,
    repeatIdentity,
    repeatMode: ACCESSIBILITY_REPEAT_MODE,
    rawReport: report,
    observation: null,
    repeatDigest: null,
    rawReportSha256: sha256(raw1.rawText),
    runtimeObserved: false,
    emulatorApi: normalizedMetadata.emulatorApi,
    emulatorImage: normalizedMetadata.emulatorImage,
    emulatorAbi: normalizedMetadata.emulatorAbi,
    avdName: normalizedMetadata.avdName,
    bootStatus: normalizedMetadata.bootStatus,
    bootDurationSeconds: normalizedMetadata.bootDurationSeconds,
    sysBootCompleted: normalizedMetadata.sysBootCompleted,
    accelerationMode: normalizedMetadata.accelerationMode,
    accelerationFlag: normalizedMetadata.accelerationFlag,
    accelerationEnv: normalizedMetadata.accelerationEnv,
    accelerationReason: normalizedMetadata.accelerationReason,
    evidenceBoundary: ACCESSIBILITY_EVIDENCE_BOUNDARY,
    reason: null,
  };

  if (report.status === "passed") {
    const errors = validateRawPassedReport(report);
    if (!rawReportsIdentical) {
      errors.push("RAW_1 and RAW_2 reports are not byte-identical");
    }
    if (!finalMatchesRaw) {
      errors.push("MOUI_ANDROID_A11Y_PROOF is not byte-identical to the raw passes");
    }
    if (errors.length > 0) {
      return {
        ...base,
        ...rawActivityFailure(
          mode,
          finalTag,
          raw1,
          raw2,
          "provider report validation failed: " + errors.join("; "),
          normalizedMetadata,
        ),
      };
    }
    return {
      ...base,
      status: "passed",
      observation: report.observation,
      repeatDigest: report.repeatDigest,
      runtimeObserved: true,
      reason: null,
    };
  }

  if (report.status === "skipped") {
    const errors = [];
    validateRawSkippedReport(report, errors, "finalReport");
    collectClaimFields(report, "finalReport", errors);
    if (!rawReportsIdentical) {
      errors.push("RAW_1 and RAW_2 reports are not byte-identical");
    }
    if (!finalMatchesRaw) {
      errors.push("MOUI_ANDROID_A11Y_PROOF is not byte-identical to the raw passes");
    }
    if (errors.length > 0) {
      return rawActivityFailure(
        mode,
        finalTag,
        raw1,
        raw2,
        "provider SKIP report validation failed: " + errors.join("; "),
        normalizedMetadata,
      );
    }
    return {
      ...base,
      status: "skipped",
      repeatIdentity: true,
      rawReportsByteIdentical: true,
      reason: report.reason,
    };
  }

  if (report.status === "failed") {
    const errors = [];
    validateRawFailedReport(report, errors, "finalReport");
    collectClaimFields(report, "finalReport", errors);
    if (errors.length > 0) {
      return rawActivityFailure(
        mode,
        finalTag,
        raw1,
        raw2,
        "provider fail-closed report validation failed: " + errors.join("; "),
        normalizedMetadata,
      );
    }
    return {
      ...base,
      status: "failed",
      reason: report.reason,
      rawReport: report,
    };
  }

  return rawActivityFailure(
    mode,
    finalTag,
    raw1,
    raw2,
    `provider report status ${String(report.status)} is not passed, skipped, or failed`,
    normalizedMetadata,
  );
}

function validateEmulatorMetadata(report, errors) {
  if (report.accelerationMode !== null && !ACCELERATION_MODES.includes(report.accelerationMode)) {
    errors.push(
      `accelerationMode is ${String(report.accelerationMode)}, expected kvm, tcg-software, unknown, or null for an honest runner SKIP`,
    );
  }
  if (
    report.bootDurationSeconds !== null &&
    (!finiteNumber(report.bootDurationSeconds) || report.bootDurationSeconds < 0)
  ) {
    errors.push("bootDurationSeconds must be a non-negative finite number or null");
  }
}

export function validateAccessibilityProofReport(report) {
  const errors = [];
  if (!isPlainObject(report)) {
    return ["the accessibility-proof report is not a JSON object"];
  }
  if (report.schemaVersion !== 1) {
    errors.push("schemaVersion is not 1");
  }
  if (report.kind !== ACCESSIBILITY_PROOF_KIND) {
    errors.push("kind is not " + ACCESSIBILITY_PROOF_KIND);
  }
  if (!["passed", "skipped", "failed"].includes(report.status)) {
    errors.push("status is not passed, skipped, or failed");
    return errors;
  }
  if (report.evidenceBoundary !== ACCESSIBILITY_EVIDENCE_BOUNDARY) {
    errors.push(
      `evidenceBoundary is ${String(report.evidenceBoundary)}, expected ${ACCESSIBILITY_EVIDENCE_BOUNDARY}`,
    );
  }
  collectClaimFields(report, "report", errors);
  validateEmulatorMetadata(report, errors);
  if (report.status === "passed") {
    if (report.activityReportStatus !== "passed") {
      errors.push("activityReportStatus is not passed");
    }
    if (report.passes !== 2 || report.rawReportCount !== 2) {
      errors.push("a passed report requires exactly two raw provider passes");
    }
    if (report.repeatIdentity !== true || report.rawReportsByteIdentical !== true) {
      errors.push("a passed report requires byte-identical RAW_1 and RAW_2 passes");
    }
    if (report.repeatMode !== ACCESSIBILITY_REPEAT_MODE) {
      errors.push("repeatMode is not " + ACCESSIBILITY_REPEAT_MODE);
    }
    if (report.runtimeObserved !== true) {
      errors.push("runtimeObserved is not true for a passed report");
    }
    if (report.reason !== null) {
      errors.push("a passed report must have a null reason");
    }
    if (
      typeof report.rawReportSha256 !== "string" ||
      !/^[0-9a-f]{64}$/.test(report.rawReportSha256)
    ) {
      errors.push("rawReportSha256 is not a 64-hex SHA-256 digest");
    }
    const rawErrors = validateRawPassedReport(report.rawReport);
    errors.push(...rawErrors.map((error) => `rawReport: ${error}`));
    if (isPlainObject(report.rawReport)) {
      if (report.repeatDigest !== report.rawReport.repeatDigest) {
        errors.push("top-level repeatDigest does not match rawReport.repeatDigest");
      }
      if (JSON.stringify(report.observation) !== JSON.stringify(report.rawReport.observation)) {
        errors.push("top-level observation does not match rawReport.observation");
      }
    }
    if (
      report.accelerationMode === "unknown" ||
      report.bootStatus !== "completed" ||
      report.sysBootCompleted !== "1"
    ) {
      errors.push(
        "a passed report requires a completed booted emulator with known accelerationMode",
      );
    }
    for (const field of ["emulatorImage", "emulatorAbi", "avdName"]) {
      if (
        typeof report[field] !== "string" ||
        report[field].trim().length === 0
      ) {
        errors.push(`${field} is missing`);
      }
    }
    if (
      !Number.isInteger(report.emulatorApi) ||
      report.emulatorApi <= 0
    ) {
      errors.push("emulatorApi is missing or invalid");
    }
  } else if (report.status === "skipped") {
    if (
      typeof report.reason !== "string" ||
      !report.reason.startsWith("SKIP:") ||
      report.reason.trim().length <= 5
    ) {
      errors.push("a skipped report must carry an explicit SKIP reason");
    }
    if (report.runtimeObserved !== false) {
      errors.push("runtimeObserved must be false in a skipped report");
    }
    if (report.activityReportStatus === "passed") {
      errors.push("a skipped report cannot carry a passed activityReportStatus");
    }
    if (report.observation !== null) {
      errors.push("observation must be null in a skipped report");
    }
    if (report.repeatDigest !== null) {
      errors.push("repeatDigest must be null in a skipped report");
    }
    if (report.passes === 2) {
      if (
        report.rawReportCount !== 2 ||
        report.repeatIdentity !== true ||
        report.rawReportsByteIdentical !== true
      ) {
        errors.push(
          "a two-pass provider-unavailable skip requires byte-identical raw reports",
        );
      }
      const rawErrors = [];
      if (isPlainObject(report.rawReport)) {
        validateRawSkippedReport(report.rawReport, rawErrors, "rawReport");
      } else {
        rawErrors.push("rawReport is missing for a two-pass provider-unavailable skip");
      }
      errors.push(...rawErrors);
    } else if (report.passes === 0) {
      if (
        report.rawReportCount !== 0 ||
        report.rawReport !== null ||
        report.repeatIdentity !== null
      ) {
        errors.push(
          "a runner/emulator skip before provider observation must have zero raw passes",
        );
      }
    } else {
      errors.push("skipped report passes must be 0 or 2");
    }
  } else {
    if (
      typeof report.reason !== "string" ||
      report.reason.trim().length === 0 ||
      report.reason.startsWith("SKIP:")
    ) {
      errors.push("a failed report must have a concrete non-SKIP reason");
    }
    if (report.activityReportStatus === "passed") {
      errors.push("a failed report cannot carry a passed activityReportStatus");
    }
    if (report.observation !== null) {
      errors.push("observation must be null in a failed report");
    }
    if (report.repeatDigest !== null) {
      errors.push("repeatDigest must be null in a failed report");
    }
    if (report.runtimeObserved !== false) {
      errors.push("runtimeObserved must be false in a failed report");
    }
    if (
      isPlainObject(report.rawReport) &&
      report.rawReport.status === "passed" &&
      report.repeatIdentity !== false
    ) {
      errors.push(
        "a failed report cannot preserve a passed rawReport without a repeat-identity failure",
      );
    }
  }
  return errors;
}

function main() {
  const outputPath = process.argv[2];
  if (!outputPath) {
    console.error("usage: write-accessibility-proof.mjs <output-json>");
    process.exit(2);
  }
  const logPath =
    process.env.MOUI_A11Y_ACTIVITY_LOG ?? "";
  const logText = logPath && existsSync(logPath)
    ? readFileSync(logPath, "utf8")
    : "";
  const report = assembleAccessibilityProofReport({
    mode: process.env.MOUI_A11Y_MODE ?? "activity",
    reason: process.env.MOUI_A11Y_REASON ?? "",
    logText,
    metadata: accessibilityMetadataFromEnv(),
  });
  writeFileSync(outputPath, JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report, null, 2));
  const errors = validateAccessibilityProofReport(report);
  if (errors.length > 0) {
    console.error("Android accessibility provider report is invalid:");
    for (const error of errors) {
      console.error(`  - ${error}`);
    }
  }
  if (errors.length > 0 || report.status === "failed") {
    console.error(
      `Android accessibility provider observation FAILED (status=${report.status}): ${report.reason ?? "validation failed"}`,
    );
  } else if (report.status === "skipped") {
    console.error(`SKIP: ${report.reason}`);
  } else {
    console.log(
      `Android accessibility provider in-process observation passed: passes=${report.passes} rawReportSha256=${report.rawReportSha256} repeatDigest=${report.repeatDigest} boundary=${report.evidenceBoundary}`,
    );
  }
  process.exit(errors.length > 0 || report.status === "failed" ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
