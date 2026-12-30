#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import {
  ACTION_ROUNDTRIP_KEYS,
  APPKIT_KEYS,
  CHECKSUM_ALGORITHM,
  ELEMENTS_KEYS,
  ELEMENT_KEYS,
  EVIDENCE_BOUNDARY,
  EXPECTED_ELEMENT_SPECS,
  EXPECTED_QUEUED_RECORD,
  EXPECTED_TREE_NODES,
  NOTIFICATION_BOUNDARY,
  NOTIFICATION_KEYS,
  OBSERVATION_KEYS,
  PORTABLE_NODE_KEYS,
  PORTABLE_TREE_KEYS,
  QUEUED_RECORD_KEYS,
  RAW_REPORT_KEYS,
  RAW_REPORT_KIND,
  REPORT_KEYS,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  RUNTIME_KEYS,
  SKIP_STAGES,
  ZERO_FLAG_KEYS,
  ZERO_FLAGS,
  canonicalJson,
  observationChecksum,
} from "./macos-runtime-schema.mjs";

const UINT64_MAX = 0xffffffffffffffffn;
const CANONICAL_UINT64 = /^(?:0|[1-9]\d*)$/;
const SEMVER = /^\d+\.\d+\.\d+$/;
const RAW_PROBE_CODES = Object.freeze({ passed: 1, skipped: 2, failed: 3 });

const isRecord = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isNonEmptyString = value =>
  typeof value === "string" && value.trim().length > 0;
const isNonNegativeInteger = value =>
  Number.isInteger(value) && value >= 0;
const isPositiveInteger = value => Number.isInteger(value) && value > 0;
const hasValidDate = value =>
  isNonEmptyString(value) && Number.isFinite(Date.parse(value));

const exactKeys = (value, keys, path, errors) => {
  if (!isRecord(value)) {
    errors.push(`${path} must be an object`);
    return false;
  }
  for (const key of keys) {
    if (!Object.hasOwn(value, key)) {
      errors.push(`${path}.${key} is missing`);
    }
  }
  for (const key of Object.keys(value)) {
    if (!keys.includes(key)) {
      errors.push(`${path}.${key} is not part of the schema`);
    }
  }
  return true;
};

const exactStringArray = (value, expected, path, errors) => {
  if (!Array.isArray(value)) {
    errors.push(`${path} must be an array`);
    return false;
  }
  if (value.length !== expected.length) {
    errors.push(`${path} must contain ${expected.length} entries`);
    return false;
  }
  for (let index = 0; index < expected.length; index++) {
    if (value[index] !== expected[index]) {
      errors.push(
        `${path}[${index}] must be ${JSON.stringify(expected[index])}`,
      );
    }
  }
  return true;
};

const validateFrame = (frame, expected, path, errors) => {
  if (!Array.isArray(frame) || frame.length !== 4) {
    errors.push(`${path} must be [x, y, width, height]`);
    return false;
  }
  if (!frame.every(value => typeof value === "number" && Number.isFinite(value))) {
    errors.push(`${path} entries must be finite numbers`);
    return false;
  }
  if (frame[2] <= 0 || frame[3] <= 0) {
    errors.push(`${path} width and height must be positive`);
  }
  if (expected && frame.some((value, index) => Math.abs(value - expected[index]) > 1e-6)) {
    errors.push(`${path} must be ${JSON.stringify(expected)}`);
  }
  return true;
};

const validateZeroFlags = (report, errors) => {
  for (const key of ZERO_FLAG_KEYS) {
    if (report[key] !== ZERO_FLAGS[key]) {
      errors.push(
        `report.${key} must be ${JSON.stringify(ZERO_FLAGS[key])}`,
      );
    }
  }
};

const validateChecksum = (report, observation, errors) => {
  if (report.checksumAlgorithm !== CHECKSUM_ALGORITHM) {
    errors.push(`report.checksumAlgorithm must be "${CHECKSUM_ALGORITHM}"`);
  }
  if (
    typeof report.checksum !== "string" ||
    !CANONICAL_UINT64.test(report.checksum)
  ) {
    errors.push(
      "report.checksum must be a canonical unsigned 64-bit decimal string",
    );
    return;
  }
  let numeric;
  try {
    numeric = BigInt(report.checksum);
  } catch {
    errors.push("report.checksum must parse as an unsigned 64-bit integer");
    return;
  }
  if (numeric > UINT64_MAX) {
    errors.push("report.checksum must fit in an unsigned 64-bit integer");
    return;
  }
  if (!isRecord(observation)) {
    return;
  }
  let expected;
  try {
    expected = observationChecksum(observation);
  } catch (error) {
    errors.push(`report.observation cannot be canonicalized: ${error.message}`);
    return;
  }
  if (report.checksum !== expected) {
    errors.push(
      `report.checksum ${report.checksum} does not equal FNV-1a64 of normalized observation fields (${expected})`,
    );
  }
};

const validateRuntime = (runtime, errors) => {
  const path = "report.observation.runtime";
  if (!exactKeys(runtime, RUNTIME_KEYS, path, errors)) {
    return;
  }
  if (
    typeof runtime.macosVersion !== "string" ||
    !SEMVER.test(runtime.macosVersion)
  ) {
    errors.push(`${path}.macosVersion must be a major.minor.patch numeric version`);
  }
  if (!isNonEmptyString(runtime.macosVersionString)) {
    errors.push(`${path}.macosVersionString must be a non-empty string`);
  }
  if (!exactKeys(runtime.appKit, APPKIT_KEYS, `${path}.appKit`, errors)) {
    return;
  }
  if (runtime.appKit.available !== true) {
    errors.push(`${path}.appKit.available must be true`);
  }
  if (!isNonEmptyString(runtime.appKit.bundleIdentifier)) {
    errors.push(`${path}.appKit.bundleIdentifier must be a non-empty string`);
  }
  if (!isNonEmptyString(runtime.appKit.bundleVersion)) {
    errors.push(`${path}.appKit.bundleVersion must be a non-empty string`);
  }
  if (!isNonEmptyString(runtime.appKit.shortVersion)) {
    errors.push(`${path}.appKit.shortVersion must be a non-empty string`);
  }
  if (runtime.appKit.nsAccessibilityElementClassAvailable !== true) {
    errors.push(
      `${path}.appKit.nsAccessibilityElementClassAvailable must be true`,
    );
  }
  if (runtime.appKit.nsApplicationClassAvailable !== true) {
    errors.push(`${path}.appKit.nsApplicationClassAvailable must be true`);
  }
};

const validateElement = (name, element, errors) => {
  const spec = EXPECTED_ELEMENT_SPECS[name];
  const path = `report.observation.elements.${name}`;
  if (!exactKeys(element, ELEMENT_KEYS, path, errors)) {
    return;
  }
  for (const key of [
    "retained",
    "isNSAccessibilityElement",
    "isAccessibilityElement",
    "childrenObjectIdentity",
    "enabled",
  ]) {
    if (element[key] !== true) {
      errors.push(`${path}.${key} must be true`);
    }
  }
  if (element.role !== spec.role) {
    errors.push(`${path}.role must be "${spec.role}"`);
  }
  if (element.label !== spec.label) {
    errors.push(`${path}.label must be ${JSON.stringify(spec.label)}`);
  }
  if (element.description !== spec.description) {
    errors.push(
      `${path}.description must be ${JSON.stringify(spec.description)}`,
    );
  }
  validateFrame(element.frame, spec.frame, `${path}.frame`, errors);
  exactStringArray(
    element.childrenNodeIds,
    spec.childrenNodeIds,
    `${path}.childrenNodeIds`,
    errors,
  );
  exactStringArray(element.actions, spec.actions, `${path}.actions`, errors);
};

const validateElements = (elements, errors) => {
  if (!exactKeys(elements, ELEMENTS_KEYS, "report.observation.elements", errors)) {
    return;
  }
  for (const name of ELEMENTS_KEYS) {
    validateElement(name, elements[name], errors);
  }
};

const validateActionRoundTrip = (roundTrip, errors) => {
  const path = "report.observation.actionRoundTrip";
  if (!exactKeys(roundTrip, ACTION_ROUNDTRIP_KEYS, path, errors)) {
    return;
  }
  if (roundTrip.invokedVia !== "accessibilityPerformAction:AXPress") {
    errors.push(`${path}.invokedVia must be "accessibilityPerformAction:AXPress"`);
  }
  if (roundTrip.invokedActionName !== "AXPress") {
    errors.push(`${path}.invokedActionName must be "AXPress"`);
  }
  if (roundTrip.invoked !== true) {
    errors.push(`${path}.invoked must be true`);
  }
  if (!isNonNegativeInteger(roundTrip.queueBeforeCount)) {
    errors.push(`${path}.queueBeforeCount must be a non-negative integer`);
  }
  if (!isNonNegativeInteger(roundTrip.queueAfterCount)) {
    errors.push(`${path}.queueAfterCount must be a non-negative integer`);
  }
  if (!isNonNegativeInteger(roundTrip.queueDeltaCount)) {
    errors.push(`${path}.queueDeltaCount must be a non-negative integer`);
  }
  if (roundTrip.queueBeforeCount !== 0) {
    errors.push(`${path}.queueBeforeCount must be 0`);
  }
  if (roundTrip.queueAfterCount !== 1) {
    errors.push(`${path}.queueAfterCount must be 1`);
  }
  if (roundTrip.queueDeltaCount !== 1) {
    errors.push(`${path}.queueDeltaCount must be 1`);
  }
  if (
    Number.isInteger(roundTrip.queueAfterCount) &&
    Number.isInteger(roundTrip.queueBeforeCount) &&
    Number.isInteger(roundTrip.queueDeltaCount) &&
    roundTrip.queueDeltaCount !==
      roundTrip.queueAfterCount - roundTrip.queueBeforeCount
  ) {
    errors.push(
      `${path}.queueDeltaCount must equal queueAfterCount - queueBeforeCount`,
    );
  }
  if (roundTrip.treeUnchanged !== true) {
    errors.push(`${path}.treeUnchanged must be true`);
  }
  if (
    !exactKeys(
      roundTrip.queuedRecord,
      QUEUED_RECORD_KEYS,
      `${path}.queuedRecord`,
      errors,
    )
  ) {
    return;
  }
  const record = roundTrip.queuedRecord;
  if (record.revision !== EXPECTED_QUEUED_RECORD.revision) {
    errors.push(
      `${path}.queuedRecord.revision must be ${EXPECTED_QUEUED_RECORD.revision}`,
    );
  }
  if (record.nodeId !== EXPECTED_QUEUED_RECORD.nodeId) {
    errors.push(
      `${path}.queuedRecord.nodeId must be "${EXPECTED_QUEUED_RECORD.nodeId}"`,
    );
  }
  if (record.actionCode !== EXPECTED_QUEUED_RECORD.actionCode) {
    errors.push(
      `${path}.queuedRecord.actionCode must be ${EXPECTED_QUEUED_RECORD.actionCode}`,
    );
  }
  if (record.actionName !== EXPECTED_QUEUED_RECORD.actionName) {
    errors.push(
      `${path}.queuedRecord.actionName must be "${EXPECTED_QUEUED_RECORD.actionName}"`,
    );
  }
  if (record.hasValue !== EXPECTED_QUEUED_RECORD.hasValue) {
    errors.push(
      `${path}.queuedRecord.hasValue must be ${EXPECTED_QUEUED_RECORD.hasValue}`,
    );
  }
  if (record.value !== EXPECTED_QUEUED_RECORD.value) {
    errors.push(`${path}.queuedRecord.value must be null`);
  }
};

const validatePortableNode = (node, expected, index, path, errors) => {
  if (!exactKeys(node, PORTABLE_NODE_KEYS, path, errors)) {
    return;
  }
  if (node.id !== expected.id) {
    errors.push(`${path}.id must be "${expected.id}"`);
  }
  if (node.role !== expected.role) {
    errors.push(`${path}.role must be "${expected.role}"`);
  }
  if (node.label !== expected.label) {
    errors.push(`${path}.label must be ${JSON.stringify(expected.label)}`);
  }
  if (node.description !== expected.description) {
    errors.push(
      `${path}.description must be ${JSON.stringify(expected.description)}`,
    );
  }
  validateFrame(node.frame, expected.frame, `${path}.frame`, errors);
  if (node.enabled !== expected.enabled) {
    errors.push(`${path}.enabled must be ${expected.enabled}`);
  }
  if (node.visible !== expected.visible) {
    errors.push(`${path}.visible must be ${expected.visible}`);
  }
  exactStringArray(node.actions, expected.actions, `${path}.actions`, errors);
};

const validatePortableTree = (tree, errors) => {
  const path = "report.observation.portableTree";
  if (!exactKeys(tree, PORTABLE_TREE_KEYS, path, errors)) {
    return;
  }
  if (tree.revisionBefore !== 1 || tree.revisionAfter !== 1) {
    errors.push(`${path} revisions before and after must both be 1`);
  }
  if (tree.nodeCountBefore !== 3 || tree.nodeCountAfter !== 3) {
    errors.push(`${path} node counts before and after must both be 3`);
  }
  for (const phase of ["before", "after"]) {
    const nodes = tree[phase];
    if (!Array.isArray(nodes) || nodes.length !== EXPECTED_TREE_NODES.length) {
      errors.push(
        `${path}.${phase} must contain ${EXPECTED_TREE_NODES.length} nodes`,
      );
      continue;
    }
    for (let index = 0; index < EXPECTED_TREE_NODES.length; index++) {
      validatePortableNode(
        nodes[index],
        EXPECTED_TREE_NODES[index],
        index,
        `${path}.${phase}[${index}]`,
        errors,
      );
    }
  }
  if (Array.isArray(tree.before) && Array.isArray(tree.after)) {
    let identical = false;
    try {
      identical =
        canonicalJson(tree.before) === canonicalJson(tree.after);
    } catch (error) {
      errors.push(`${path} cannot be canonicalized: ${error.message}`);
    }
    if (!identical) {
      errors.push(`${path}.before and after must be identical`);
    }
  }
};

const validateNotifications = (notification, errors) => {
  const path = "report.observation.notificationPosting";
  if (!exactKeys(notification, NOTIFICATION_KEYS, path, errors)) {
    return;
  }
  for (const key of [
    "attempted",
    "nsApplicationAvailable",
    "keyWindowAvailable",
    "announcementPosted",
    "focusNotificationPosted",
    "deliveryObserved",
  ]) {
    if (typeof notification[key] !== "boolean") {
      errors.push(`${path}.${key} must be a boolean`);
    }
  }
  if (notification.deliveryObserved !== false) {
    errors.push(`${path}.deliveryObserved must be false`);
  }
  if (notification.boundary !== NOTIFICATION_BOUNDARY) {
    errors.push(`${path}.boundary must be "${NOTIFICATION_BOUNDARY}"`);
  }
  if (!isNonEmptyString(notification.reason)) {
    errors.push(`${path}.reason must be a non-empty string`);
  }
  if (notification.attempted !== notification.nsApplicationAvailable) {
    errors.push(
      `${path}.attempted must equal nsApplicationAvailable`,
    );
  }
  if (notification.keyWindowAvailable === true && notification.attempted !== true) {
    errors.push(`${path}.keyWindowAvailable requires attempted=true`);
  }
  if (
    notification.announcementPosted === true &&
    notification.nsApplicationAvailable !== true
  ) {
    errors.push(
      `${path}.announcementPosted requires nsApplicationAvailable=true`,
    );
  }
  if (
    notification.focusNotificationPosted === true &&
    notification.keyWindowAvailable !== true
  ) {
    errors.push(
      `${path}.focusNotificationPosted requires keyWindowAvailable=true`,
    );
  }
  if (notification.attempted === false) {
    for (const key of [
      "nsApplicationAvailable",
      "keyWindowAvailable",
      "announcementPosted",
      "focusNotificationPosted",
    ]) {
      if (notification[key] !== false) {
        errors.push(`${path}.${key} must be false when attempted=false`);
      }
    }
  }
};

const validatePassedObservation = (observation, errors) => {
  if (!exactKeys(observation, OBSERVATION_KEYS, "report.observation", errors)) {
    return false;
  }
  validateRuntime(observation.runtime, errors);
  validateElements(observation.elements, errors);
  validateActionRoundTrip(observation.actionRoundTrip, errors);
  validatePortableTree(observation.portableTree, errors);
  validateNotifications(observation.notificationPosting, errors);
  return true;
};

export function validateMacosRawReport(raw) {
  const errors = [];
  if (!exactKeys(raw, RAW_REPORT_KEYS, "raw", errors)) {
    return { valid: false, status: null, errors };
  }
  if (raw.schemaVersion !== REPORT_SCHEMA_VERSION) {
    errors.push(`raw.schemaVersion must be ${REPORT_SCHEMA_VERSION}`);
  }
  if (raw.kind !== RAW_REPORT_KIND) {
    errors.push(`raw.kind must be "${RAW_REPORT_KIND}"`);
  }
  if (!["passed", "skipped", "failed"].includes(raw.status)) {
    errors.push('raw.status must be "passed", "skipped", or "failed"');
  } else if (raw.probeCode !== RAW_PROBE_CODES[raw.status]) {
    errors.push(
      `raw.probeCode must be ${RAW_PROBE_CODES[raw.status]} for status "${raw.status}"`,
    );
  }
  if (raw.stage !== null && !isNonEmptyString(raw.stage)) {
    errors.push("raw.stage must be null or a non-empty string");
  }
  if (!isNonEmptyString(raw.reason)) {
    errors.push("raw.reason must be a non-empty string");
  }
  if (raw.status === "passed") {
    if (raw.stage !== null) {
      errors.push("raw.stage must be null for a passed raw probe report");
    }
    if (!isRecord(raw.observation)) {
      errors.push("raw.observation must be an object for a passed raw probe report");
    }
  } else if (raw.status === "skipped") {
    if (!SKIP_STAGES.includes(raw.stage)) {
      errors.push(
        `raw.stage must be one of ${SKIP_STAGES.join(", ")} for a skipped raw probe report`,
      );
    }
    if (typeof raw.reason === "string" && !raw.reason.startsWith("SKIP:")) {
      errors.push("raw.reason must start with SKIP: for a skipped raw probe report");
    }
    if (raw.observation !== null) {
      errors.push("raw.observation must be null for a skipped raw probe report");
    }
  } else if (raw.observation !== null) {
    errors.push("raw.observation must be null for a failed raw probe report");
  }
  return {
    valid: errors.length === 0,
    status: ["passed", "skipped", "failed"].includes(raw.status)
      ? raw.status
      : null,
    errors,
  };
}

export function validateMacosRoundtripReport(report) {
  const errors = [];
  if (!exactKeys(report, REPORT_KEYS, "report", errors)) {
    return { valid: false, status: null, errors };
  }
  if (report.schemaVersion !== REPORT_SCHEMA_VERSION) {
    errors.push(`report.schemaVersion must be ${REPORT_SCHEMA_VERSION}`);
  }
  if (report.kind !== REPORT_KIND) {
    errors.push(`report.kind must be "${REPORT_KIND}"`);
  }
  if (report.platform !== "macos") {
    errors.push('report.platform must be "macos"');
  }
  if (!["passed", "skipped", "failed"].includes(report.status)) {
    errors.push('report.status must be "passed", "skipped", or "failed"');
  }
  if (report.evidenceBoundary !== EVIDENCE_BOUNDARY) {
    errors.push(`report.evidenceBoundary must be "${EVIDENCE_BOUNDARY}"`);
  }
  if (!hasValidDate(report.generatedAt)) {
    errors.push("report.generatedAt must be an ISO-8601 timestamp");
  }
  if (!["run-1", "run-2"].includes(report.runId)) {
    errors.push('report.runId must be "run-1" or "run-2"');
  }
  if (report.checksumAlgorithm !== CHECKSUM_ALGORITHM) {
    errors.push(`report.checksumAlgorithm must be "${CHECKSUM_ALGORITHM}"`);
  }
  if (!isNonEmptyString(report.reason)) {
    errors.push("report.reason must be a non-empty string");
  }
  validateZeroFlags(report, errors);

  if (report.status === "passed") {
    if (report.stage !== null) {
      errors.push("report.stage must be null for a passed round trip");
    }
    if (!isRecord(report.observation)) {
      errors.push("report.observation must be an object for a passed round trip");
    } else {
      validatePassedObservation(report.observation, errors);
      validateChecksum(report, report.observation, errors);
    }
    return { valid: errors.length === 0, status: "passed", errors };
  }

  if (report.status === "skipped") {
    if (!SKIP_STAGES.includes(report.stage)) {
      errors.push(
        `report.stage must be one of ${SKIP_STAGES.join(", ")} for an explicit skip`,
      );
    }
    if (report.reason !== undefined && !report.reason.startsWith("SKIP:")) {
      errors.push("report.reason must start with SKIP: for an explicit skip");
    }
    if (report.observation !== null) {
      errors.push("report.observation must be null for an explicit skip");
    }
    if (report.checksum !== null) {
      errors.push("report.checksum must be null for an explicit skip");
    }
    return { valid: errors.length === 0, status: "skipped", errors };
  }

  if (report.observation !== null || report.checksum !== null) {
    errors.push("failed report must not carry observation or checksum evidence");
  }
  if (report.stage !== null && !isNonEmptyString(report.stage)) {
    errors.push("report.stage must be null or a non-empty string for a failure");
  }
  errors.push("failed macOS NSAccessibility reports are not accepted as evidence");
  return { valid: false, status: "failed", errors };
}

export function compareMacosRoundtripReports(first, second) {
  const errors = [];
  const firstResult = validateMacosRoundtripReport(first);
  const secondResult = validateMacosRoundtripReport(second);
  for (const error of firstResult.errors) {
    errors.push(`first: ${error}`);
  }
  for (const error of secondResult.errors) {
    errors.push(`second: ${error}`);
  }
  if (firstResult.errors.length > 0 || secondResult.errors.length > 0) {
    return {
      valid: false,
      status: null,
      repeatStable: false,
      observationsIdentical: false,
      checksumsEqual: false,
      errors,
    };
  }
  if (first.status !== second.status) {
    errors.push(`repeat statuses differ: ${first.status} vs ${second.status}`);
    return {
      valid: false,
      status: "failed",
      repeatStable: false,
      observationsIdentical: false,
      checksumsEqual: false,
      errors,
    };
  }
  if (first.status === "skipped") {
    if (first.stage !== second.stage) {
      errors.push(`skipped stages differ: ${first.stage} vs ${second.stage}`);
    }
    if (first.reason !== second.reason) {
      errors.push(`skipped reasons differ: ${first.reason} vs ${second.reason}`);
    }
    return {
      valid: errors.length === 0,
      status: errors.length === 0 ? "skipped" : "failed",
      repeatStable: false,
      observationsIdentical: false,
      checksumsEqual: false,
      errors,
    };
  }
  if (first.runId === second.runId) {
    errors.push("repeat reports must use different runId values");
  }
  if (first.checksum !== second.checksum) {
    errors.push(`repeat checksums differ: ${first.checksum} vs ${second.checksum}`);
  }
  let observationsIdentical = false;
  try {
    observationsIdentical =
      canonicalJson(first.observation) === canonicalJson(second.observation);
  } catch (error) {
    errors.push(`repeat observations cannot be canonicalized: ${error.message}`);
  }
  if (!observationsIdentical) {
    errors.push("repeat observations differ");
  }
  const checksumsEqual = first.checksum === second.checksum;
  const repeatStable =
    firstResult.valid &&
    secondResult.valid &&
    checksumsEqual &&
    observationsIdentical &&
    errors.length === 0;
  return {
    valid: errors.length === 0,
    status: repeatStable ? "passed" : "failed",
    repeatStable,
    observationsIdentical,
    checksumsEqual,
    errors,
  };
}

function readJson(file) {
  const text = readFileSync(resolve(file), "utf8");
  return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
}

function runCli(argv) {
  let firstPath = null;
  let repeatPath = null;
  let platform = null;
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === "--repeat" || arg === "--repeat-report") {
      repeatPath = argv[++index];
      if (!repeatPath) {
        console.error("--repeat requires a report path");
        return 2;
      }
    } else if (arg === "--platform") {
      platform = argv[++index];
      if (platform === undefined) {
        console.error("--platform requires a value");
        return 2;
      }
    } else if (arg.startsWith("-")) {
      console.error(`unknown argument ${arg}`);
      return 2;
    } else if (firstPath === null) {
      firstPath = arg;
    } else {
      console.error("only one primary report path is supported; use --repeat");
      return 2;
    }
  }
  if (firstPath === null) {
    console.error(
      "usage: node scripts/accessibility-desktop/macos-runtime-validate.mjs <report.json> [--repeat <repeat-report.json>] [--platform macos]",
    );
    return 2;
  }
  if (platform !== null && platform !== "macos") {
    console.error("--platform must be macos for this validator");
    return 2;
  }
  let first;
  let second = null;
  try {
    first = readJson(firstPath);
    if (repeatPath !== null) {
      second = readJson(repeatPath);
    }
  } catch (error) {
    console.error(`invalid macOS NSAccessibility report: ${error.message}`);
    return 1;
  }
  const result =
    second === null
      ? validateMacosRoundtripReport(first)
      : compareMacosRoundtripReports(first, second);
  if (!result.valid) {
    console.error(`invalid macOS NSAccessibility report: ${firstPath}`);
    for (const error of result.errors) {
      console.error(`  - ${error}`);
    }
    return 1;
  }
  if (second === null) {
    console.log(
      `valid macOS NSAccessibility report: ${firstPath} (${result.status})`,
    );
  } else {
    console.log(
      `valid macOS NSAccessibility repeat pair: ${firstPath} + ${repeatPath} (${result.status}, repeatStable=${result.repeatStable})`,
    );
  }
  return 0;
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : undefined;
const modulePath = fileURLToPath(import.meta.url);
if (invokedPath === modulePath) {
  process.exitCode = runCli(process.argv.slice(2));
}
