#!/usr/bin/env node

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ACTION_QUEUE_EXPECTED,
  ACTION_QUEUE_KEYS,
  ACTION_RECORD_KEYS,
  BOUNDS_KEYS,
  CHECKSUM_ALGORITHM,
  CLAIM_KEYS,
  CLEAR_BOUNDARY_FLAGS,
  COM_VERSION_KEYS,
  ENVIRONMENT_EXPECTED,
  ENVIRONMENT_KEYS,
  ENGINE_TREE_KEYS,
  EVIDENCE_BOUNDARY,
  EXPECTED_TREE_NODES,
  FLAG_KEYS,
  FRAGMENT_NAVIGATION_EXPECTED,
  FRAGMENT_NAVIGATION_KEYS,
  HOST_BOUNDARY_EXPECTED,
  HOST_BOUNDARY_KEYS,
  INVOKE_PATTERN_EXPECTED,
  INVOKE_PATTERN_KEYS,
  NAVIGATION_RESULT_KEYS,
  NODE_SNAPSHOT_KEYS,
  OBSERVATION_KEYS,
  OLEAUT32_KEYS,
  PASSED_REASON,
  PATTERNS_KEYS,
  PROVIDER_KEYS,
  PROVIDER_PROPERTY_EXPECTED,
  PROVIDER_PROPERTY_KEYS,
  QUERY_INTERFACE_EXPECTED,
  QUERY_INTERFACE_KEYS,
  RAW_PROBE_CODES,
  RAW_REPORT_KEYS,
  RAW_REPORT_KIND,
  REPORT_KEYS,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  REQUIRED_BOUNDARY_FLAGS,
  ROOT_UNAVAILABLE_PATTERN_EXPECTED,
  ROOT_UNAVAILABLE_PATTERN_KEYS,
  RUN_IDS,
  RUN_ID_SET,
  SKIP_STAGES,
  TOGGLE_PATTERN_EXPECTED,
  TOGGLE_PATTERN_KEYS,
  UIA_CORE_KEYS,
  VALUE_PATTERN_EXPECTED,
  VALUE_PATTERN_KEYS,
  VERSION_KEYS,
  WINDOWS_VERSION_KEYS,
  canonicalJson,
  probeCommandForRun,
  observationChecksum,
} from "./windows-uia-report-schema.mjs";

const UINT64_MAX = 0xffffffffffffffffn;
const CANONICAL_UINT64 = /^(?:0|[1-9]\d*)$/;
const WINDOWS_VERSION = /^\d+\.\d+\.\d+$/;
const WINDOWS_BUILD = /^\d+\.\d+$/;
const FILE_VERSION = /^\d+\.\d+\.\d+\.\d+$/;
const ARCHITECTURES = ["x64", "arm64", "x86", "arm"];
const SYSTEM_MODULE_ROOT = /^[a-z]:\\windows\\(?:system32|syswow64)\\$/i;

const isRecord = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isNonEmptyString = value =>
  typeof value === "string" && value.trim().length > 0;
const isPositiveInteger = value =>
  Number.isInteger(value) && value > 0;
const isSystemModulePath = (modulePath, dllName) => {
  if (!isNonEmptyString(modulePath)) {
    return false;
  }
  const normalized = modulePath.toLowerCase();
  return (
    SYSTEM_MODULE_ROOT.test(normalized.slice(0, normalized.lastIndexOf("\\") + 1)) &&
    normalized.endsWith(`\\${dllName.toLowerCase()}`)
  );
};
const hasValidDate = value =>
  isNonEmptyString(value) && Number.isFinite(Date.parse(value));
const clone = value => structuredClone(value);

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

const expectEqual = (value, expected, path, errors) => {
  if (canonicalJson(value) !== canonicalJson(expected)) {
    errors.push(
      `${path} must be ${JSON.stringify(expected)}, observed ${JSON.stringify(value)}`,
    );
  }
};

const validateExactObject = (value, keys, expected, path, errors) => {
  if (!exactKeys(value, keys, path, errors)) {
    return;
  }
  for (const key of keys) {
    expectEqual(value[key], expected[key], `${path}.${key}`, errors);
  }
};

const validateFlags = (flags, path, errors, expected) => {
  if (!exactKeys(flags, FLAG_KEYS, path, errors)) {
    return;
  }
  for (const key of FLAG_KEYS) {
    expectEqual(flags[key], expected[key], `${path}.${key}`, errors);
  }
};

const validateVersions = (versions, errors) => {
  const base = "report.observation.versions";
  if (!exactKeys(versions, VERSION_KEYS, base, errors)) {
    return;
  }
  const windowsPath = `${base}.windows`;
  if (exactKeys(versions.windows, WINDOWS_VERSION_KEYS, windowsPath, errors)) {
    for (const key of ["productName", "displayVersion"]) {
      if (!isNonEmptyString(versions.windows[key])) {
        errors.push(`${windowsPath}.${key} must be a non-empty string`);
      }
    }
    if (
      typeof versions.windows.version !== "string" ||
      !WINDOWS_VERSION.test(versions.windows.version)
    ) {
      errors.push(`${windowsPath}.version must be major.minor.build`);
    }
    if (
      typeof versions.windows.build !== "string" ||
      !WINDOWS_BUILD.test(versions.windows.build)
    ) {
      errors.push(`${windowsPath}.build must be build.ubr`);
    }
    if (!ARCHITECTURES.includes(versions.windows.architecture)) {
      errors.push(
        `${windowsPath}.architecture must be one of ${ARCHITECTURES.join(", ")}`,
      );
    }
  }
  const comPath = `${base}.com`;
  if (exactKeys(versions.com, COM_VERSION_KEYS, comPath, errors)) {
    if (versions.com.initialized !== true) {
      errors.push(`${comPath}.initialized must be true`);
    }
    if (versions.com.apartment !== "STA") {
      errors.push(`${comPath}.apartment must be "STA"`);
    }
    if (
      !["S_OK", "S_FALSE"].includes(versions.com.coInitializeExResult)
    ) {
      errors.push(
        `${comPath}.coInitializeExResult must be "S_OK" or "S_FALSE"`,
      );
    }
    const olePath = `${comPath}.oleaut32`;
    if (
      exactKeys(versions.com.oleaut32, OLEAUT32_KEYS, olePath, errors)
    ) {
      if (versions.com.oleaut32.dllName !== "OleAut32.dll") {
        errors.push(`${olePath}.dllName must be "OleAut32.dll"`);
      }
      if (versions.com.oleaut32.loadable !== true) {
        errors.push(`${olePath}.loadable must be true`);
      }
      if (
        typeof versions.com.oleaut32.fileVersion !== "string" ||
        !FILE_VERSION.test(versions.com.oleaut32.fileVersion)
      ) {
        errors.push(`${olePath}.fileVersion must be four dotted integers`);
      }
      if (!isSystemModulePath(versions.com.oleaut32.modulePath, "OleAut32.dll")) {
        errors.push(
          `${olePath}.modulePath must be a Windows System32 or SysWOW64 path ending with OleAut32.dll`,
        );
      }
    }
  }
  const uiaPath = `${base}.uiautomationCore`;
  if (
    exactKeys(
      versions.uiautomationCore,
      UIA_CORE_KEYS,
      uiaPath,
      errors,
    )
  ) {
    if (versions.uiautomationCore.dllName !== "UIAutomationCore.dll") {
      errors.push(`${uiaPath}.dllName must be "UIAutomationCore.dll"`);
    }
    if (versions.uiautomationCore.loadable !== true) {
      errors.push(`${uiaPath}.loadable must be true`);
    }
    for (const key of ["fileVersion", "productVersion"]) {
      if (
        typeof versions.uiautomationCore[key] !== "string" ||
        !FILE_VERSION.test(versions.uiautomationCore[key])
      ) {
        errors.push(`${uiaPath}.${key} must be four dotted integers`);
      }
    }
    if (
      !isSystemModulePath(
        versions.uiautomationCore.modulePath,
        "UIAutomationCore.dll",
      )
    ) {
      errors.push(
        `${uiaPath}.modulePath must be a Windows System32 or SysWOW64 path ending with UIAutomationCore.dll`,
      );
    }
  }
};

const validateQueryInterface = (queryInterface, errors) => {
  const path = "report.observation.queryInterface";
  validateExactObject(
    queryInterface,
    QUERY_INTERFACE_KEYS,
    QUERY_INTERFACE_EXPECTED,
    path,
    errors,
  );
};

const validateProviderProperties = (providerProperties, errors) => {
  const path = "report.observation.providerProperties";
  if (!exactKeys(providerProperties, PROVIDER_KEYS, path, errors)) {
    return;
  }
  for (const provider of PROVIDER_KEYS) {
    const providerPath = `${path}.${provider}`;
    const expected = PROVIDER_PROPERTY_EXPECTED[provider];
    if (!exactKeys(providerProperties[provider], PROVIDER_PROPERTY_KEYS, providerPath, errors)) {
      continue;
    }
    for (const key of [
      "name",
      "automationId",
      "controlType",
      "isEnabled",
      "isKeyboardFocusable",
      "propertyQueryHr",
      "boundingRectangleHr",
    ]) {
      expectEqual(
        providerProperties[provider][key],
        expected[key],
        `${providerPath}.${key}`,
        errors,
      );
    }
    const boundsPath = `${providerPath}.bounds`;
    if (
      exactKeys(providerProperties[provider].bounds, BOUNDS_KEYS, boundsPath, errors)
    ) {
      for (const key of BOUNDS_KEYS) {
        expectEqual(
          providerProperties[provider].bounds[key],
          expected.bounds[key],
          `${boundsPath}.${key}`,
          errors,
        );
      }
    }
  }
};

const validateFragmentNavigation = (fragmentNavigation, errors) => {
  const path = "report.observation.fragmentNavigation";
  if (
    !exactKeys(fragmentNavigation, FRAGMENT_NAVIGATION_KEYS, path, errors)
  ) {
    return;
  }
  for (const key of FRAGMENT_NAVIGATION_KEYS) {
    const resultPath = `${path}.${key}`;
    const expected = FRAGMENT_NAVIGATION_EXPECTED[key];
    if (
      exactKeys(fragmentNavigation[key], NAVIGATION_RESULT_KEYS, resultPath, errors)
    ) {
      expectEqual(
        fragmentNavigation[key].hr,
        expected.hr,
        `${resultPath}.hr`,
        errors,
      );
      expectEqual(
        fragmentNavigation[key].automationId,
        expected.automationId,
        `${resultPath}.automationId`,
        errors,
      );
    }
  }
};

const validatePatterns = (patterns, errors) => {
  const path = "report.observation.patterns";
  if (!exactKeys(patterns, PATTERNS_KEYS, path, errors)) {
    return;
  }
  validateExactObject(
    patterns.invoke,
    INVOKE_PATTERN_KEYS,
    INVOKE_PATTERN_EXPECTED,
    `${path}.invoke`,
    errors,
  );
  validateExactObject(
    patterns.toggle,
    TOGGLE_PATTERN_KEYS,
    TOGGLE_PATTERN_EXPECTED,
    `${path}.toggle`,
    errors,
  );
  validateExactObject(
    patterns.value,
    VALUE_PATTERN_KEYS,
    VALUE_PATTERN_EXPECTED,
    `${path}.value`,
    errors,
  );
  validateExactObject(
    patterns.rootInvokeUnavailable,
    ROOT_UNAVAILABLE_PATTERN_KEYS,
    ROOT_UNAVAILABLE_PATTERN_EXPECTED,
    `${path}.rootInvokeUnavailable`,
    errors,
  );
};

const validateActionQueue = (actionQueue, errors) => {
  const path = "report.observation.actionQueue";
  if (!exactKeys(actionQueue, ACTION_QUEUE_KEYS, path, errors)) {
    return;
  }
  for (const key of ACTION_QUEUE_KEYS) {
    if (key === "records") {
      continue;
    }
    expectEqual(
      actionQueue[key],
      ACTION_QUEUE_EXPECTED[key],
      `${path}.${key}`,
      errors,
    );
  }
  if (!Array.isArray(actionQueue.records)) {
    errors.push(`${path}.records must be an array`);
    return;
  }
  if (actionQueue.records.length !== ACTION_QUEUE_EXPECTED.records.length) {
    errors.push(
      `${path}.records must contain ${ACTION_QUEUE_EXPECTED.records.length} records`,
    );
  }
  for (
    let index = 0;
    index < ACTION_QUEUE_EXPECTED.records.length;
    index++
  ) {
    const recordPath = `${path}.records[${index}]`;
    if (!exactKeys(actionQueue.records[index], ACTION_RECORD_KEYS, recordPath, errors)) {
      continue;
    }
    for (const key of ACTION_RECORD_KEYS) {
      expectEqual(
        actionQueue.records[index][key],
        ACTION_QUEUE_EXPECTED.records[index][key],
        `${recordPath}.${key}`,
        errors,
      );
    }
  }
};

const validateNodeSnapshot = (node, index, path, errors) => {
  if (!exactKeys(node, NODE_SNAPSHOT_KEYS, path, errors)) {
    return;
  }
  const expected = EXPECTED_TREE_NODES[index];
  for (const key of NODE_SNAPSHOT_KEYS) {
    expectEqual(
      node[key],
      expected[key],
      `${path}.${key}`,
      errors,
    );
  }
};

const validateEngineTree = (engineTree, errors) => {
  const path = "report.observation.engineTree";
  if (!exactKeys(engineTree, ENGINE_TREE_KEYS, path, errors)) {
    return;
  }
  for (const key of ["revisionBefore", "revisionAfter"]) {
    expectEqual(engineTree[key], 1, `${path}.${key}`, errors);
  }
  for (const key of ["publishCountBefore", "publishCountAfter"]) {
    expectEqual(engineTree[key], 1, `${path}.${key}`, errors);
  }
  for (const key of ["nodeCountBefore", "nodeCountAfter"]) {
    expectEqual(engineTree[key], 4, `${path}.${key}`, errors);
  }
  if (engineTree.unchanged !== true) {
    errors.push(`${path}.unchanged must be true`);
  }
  for (const phase of ["before", "after"]) {
    const phasePath = `${path}.${phase}`;
    if (!Array.isArray(engineTree[phase])) {
      errors.push(`${phasePath} must be an array`);
      continue;
    }
    if (engineTree[phase].length !== EXPECTED_TREE_NODES.length) {
      errors.push(
        `${phasePath} must contain ${EXPECTED_TREE_NODES.length} node snapshots`,
      );
    }
    for (let index = 0; index < EXPECTED_TREE_NODES.length; index++) {
      validateNodeSnapshot(
        engineTree[phase][index],
        index,
        `${phasePath}[${index}]`,
        errors,
      );
    }
  }
  try {
    if (
      Array.isArray(engineTree.before) &&
      Array.isArray(engineTree.after) &&
      canonicalJson(engineTree.before) !== canonicalJson(engineTree.after)
    ) {
      errors.push(`${path}.before and .after must be identical`);
    }
  } catch (error) {
    errors.push(`${path} cannot be canonicalized: ${error.message}`);
  }
};

const validateHostBoundary = (hostBoundary, errors) => {
  const path = "report.observation.hostBoundary";
  validateExactObject(
    hostBoundary,
    HOST_BOUNDARY_KEYS,
    HOST_BOUNDARY_EXPECTED,
    path,
    errors,
  );
};

const validateChecksum = (report, errors) => {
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
  let expected;
  try {
    expected = observationChecksum(report.observation);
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

const validateEnvironment = (
  environment,
  errors,
  path = "report.environment",
) => {
  const errorsBefore = errors.length;
  if (!exactKeys(environment, ENVIRONMENT_KEYS, path, errors)) {
    return false;
  }
  for (const key of ENVIRONMENT_KEYS) {
    if (key === "processId") {
      if (!isPositiveInteger(environment.processId)) {
        errors.push(`${path}.processId must be a positive integer`);
      }
      continue;
    }
    expectEqual(
      environment[key],
      ENVIRONMENT_EXPECTED[key],
      `${path}.${key}`,
      errors,
    );
  }
  return errors.length === errorsBefore;
};

const validateOptionalEnvironment = (environment, errors, path) => {
  if (environment === null) {
    return true;
  }
  return validateEnvironment(environment, errors, path);
};

export function validateWindowsUiaRawReport(raw) {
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
    if (
      typeof raw.reason === "string" &&
      (raw.reason.startsWith("SKIP:") || raw.reason.startsWith("FAIL:"))
    ) {
      errors.push(
        "raw.reason must describe the observed round trip for a passed raw probe report, not SKIP: or FAIL:",
      );
    }
    if (raw.reason !== PASSED_REASON) {
      errors.push(
        `raw.reason must equal the bounded passed round-trip reason: ${JSON.stringify(PASSED_REASON)}`,
      );
    }
    if (!isRecord(raw.observation)) {
      errors.push(
        "raw.observation must be an object for a passed raw probe report",
      );
    }
    validateEnvironment(raw.environment, errors, "raw.environment");
  } else if (raw.status === "skipped") {
    if (!SKIP_STAGES.includes(raw.stage)) {
      errors.push(
        `raw.stage must be one of ${SKIP_STAGES.join(", ")} for a skipped raw probe report`,
      );
    }
    if (
      typeof raw.reason === "string" &&
      (!raw.reason.startsWith("SKIP:") || raw.reason === "SKIP:")
    ) {
      errors.push(
        "raw.reason must start with SKIP: and explain the skip",
      );
    }
    if (raw.observation !== null) {
      errors.push("raw.observation must be null for a skipped raw probe report");
    }
    if (raw.environment !== null) {
      errors.push("raw.environment must be null for a skipped raw probe report");
    }
  } else {
    if (raw.stage === null) {
      errors.push("raw.stage must be concrete for a failed raw probe report");
    }
    if (
      typeof raw.reason === "string" &&
      (!raw.reason.startsWith("FAIL:") || raw.reason === "FAIL:")
    ) {
      errors.push(
        "raw.reason must start with FAIL: and explain the failure",
      );
    }
    if (raw.observation !== null) {
      errors.push("raw.observation must be null for a failed raw probe report");
    }
    if (raw.environment !== null) {
      errors.push("raw.environment must be null for a failed raw probe report");
    }
  }
  return {
    valid: errors.length === 0,
    status: ["passed", "skipped", "failed"].includes(raw.status)
      ? raw.status
      : null,
    errors,
  };
}

const validatePassedObservation = (report, errors) => {
  const observation = report.observation;
  if (!exactKeys(observation, OBSERVATION_KEYS, "report.observation", errors)) {
    return;
  }
  validateVersions(observation.versions, errors);
  validateQueryInterface(observation.queryInterface, errors);
  validateProviderProperties(observation.providerProperties, errors);
  validateFragmentNavigation(observation.fragmentNavigation, errors);
  validatePatterns(observation.patterns, errors);
  validateActionQueue(observation.actionQueue, errors);
  validateEngineTree(observation.engineTree, errors);
  validateHostBoundary(observation.hostBoundary, errors);
  validateFlags(
    observation.flags,
    "report.observation.flags",
    errors,
    REQUIRED_BOUNDARY_FLAGS,
  );
  if (
    isRecord(observation.flags) &&
    isRecord(report.claims) &&
    canonicalJson(report.claims) !== canonicalJson(observation.flags)
  ) {
    errors.push("report.claims must equal report.observation.flags");
  }
};

export function validateWindowsUiaReport(report) {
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
  if (!["passed", "skipped", "failed"].includes(report.status)) {
    errors.push('report.status must be "passed", "skipped", or "failed"');
  }
  if (report.evidenceBoundary !== EVIDENCE_BOUNDARY) {
    errors.push(`report.evidenceBoundary must be "${EVIDENCE_BOUNDARY}"`);
  }
  if (!hasValidDate(report.generatedAt)) {
    errors.push("report.generatedAt must be an ISO-8601 timestamp");
  }
  if (!RUN_IDS.includes(report.runId)) {
    errors.push('report.runId must be "run-1" or "run-2"');
  } else {
    const expectedCommand = probeCommandForRun(report.runId);
    if (report.command !== expectedCommand) {
      errors.push(`report.command must be "${expectedCommand}"`);
    }
  }
  if (!isNonEmptyString(report.reason)) {
    errors.push("report.reason must be a non-empty string");
  }
  if (report.checksumAlgorithm !== CHECKSUM_ALGORITHM) {
    errors.push(`report.checksumAlgorithm must be "${CHECKSUM_ALGORITHM}"`);
  }
  if (
    report.screenReaderObserved !== false ||
    report.inspectorObserved !== false
  ) {
    errors.push(
      "report.screenReaderObserved and report.inspectorObserved must be false",
    );
  }

  if (report.status === "passed") {
    if (
      typeof report.reason === "string" &&
      (report.reason.startsWith("SKIP:") ||
        report.reason.startsWith("FAIL:"))
    ) {
      errors.push(
        "report.reason must describe the observed round trip for a passed report, not SKIP: or FAIL:",
      );
    }
    if (report.reason !== PASSED_REASON) {
      errors.push(
        `report.reason must equal the bounded passed round-trip reason: ${JSON.stringify(PASSED_REASON)}`,
      );
    }
    if (report.stage !== null) {
      errors.push("report.stage must be null for a passed round trip");
    }
    validateEnvironment(report.environment, errors);
    validateFlags(
      report.claims,
      "report.claims",
      errors,
      REQUIRED_BOUNDARY_FLAGS,
    );
    if (!isRecord(report.observation)) {
      errors.push("report.observation must be an object for a passed round trip");
    } else {
      validateChecksum(report, errors);
      validatePassedObservation(report, errors);
    }
    return {
      valid: errors.length === 0,
      status: report.status,
      errors,
    };
  }

  if (report.status === "skipped") {
    if (!SKIP_STAGES.includes(report.stage)) {
      errors.push(
        `report.stage must be one of ${SKIP_STAGES.join(", ")} for an explicit skip`,
      );
    }
    if (
      typeof report.reason === "string" &&
      (!report.reason.startsWith("SKIP:") || report.reason === "SKIP:")
    ) {
      errors.push("report.reason must start with SKIP: and explain the skip");
    }
    if (report.observation !== null) {
      errors.push("report.observation must be null for an explicit skip");
    }
    if (report.checksum !== null) {
      errors.push("report.checksum must be null for an explicit skip");
    }
    validateOptionalEnvironment(
      report.environment,
      errors,
      "report.environment",
    );
    validateFlags(
      report.claims,
      "report.claims",
      errors,
      CLEAR_BOUNDARY_FLAGS,
    );
    return {
      valid: errors.length === 0,
      status: report.status,
      errors,
    };
  }

  if (report.status === "failed") {
    if (!isNonEmptyString(report.stage)) {
      errors.push("report.stage must be a non-empty concrete stage for a failure");
    }
    if (
      typeof report.reason === "string" &&
      (!report.reason.startsWith("FAIL:") || report.reason === "FAIL:")
    ) {
      errors.push("report.reason must start with FAIL: and explain the failure");
    }
    if (report.observation !== null || report.checksum !== null) {
      errors.push("failed report must not carry observation or checksum evidence");
    }
    validateOptionalEnvironment(
      report.environment,
      errors,
      "report.environment",
    );
    validateFlags(
      report.claims,
      "report.claims",
      errors,
      CLEAR_BOUNDARY_FLAGS,
    );
    errors.push("failed Windows UIA round-trip reports are not accepted as evidence");
    return {
      valid: false,
      status: report.status,
      errors,
    };
  }

  return {
    valid: false,
    status: report.status,
    errors,
  };
}

export function compareWindowsUiaReports(first, second) {
  const errors = [];
  const firstResult = validateWindowsUiaReport(first);
  const secondResult = validateWindowsUiaReport(second);
  for (const error of firstResult.errors) {
    errors.push(`first: ${error}`);
  }
  for (const error of secondResult.errors) {
    errors.push(`second: ${error}`);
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
    if (first.stage !== second.stage || first.reason !== second.reason) {
      errors.push(
        `skipped observations differ: ${first.stage} (${first.reason}) vs ${second.stage} (${second.reason})`,
      );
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
  if (first.status === "failed") {
    errors.push("repeat failed Windows UIA round-trip reports cannot qualify");
    return {
      valid: false,
      status: "failed",
      repeatStable: false,
      observationsIdentical: false,
      checksumsEqual: false,
      errors,
    };
  }
  if (first.runId === second.runId) {
    errors.push("repeat reports must use different runId values");
  }
  if (
    first.environment != null &&
    second.environment != null &&
    first.environment.processId === second.environment.processId
  ) {
    errors.push("repeat runs must execute in separate probe processes");
  }
  const checksumsEqual =
    typeof first.checksum === "string" &&
    typeof second.checksum === "string" &&
    first.checksum === second.checksum;
  if (!checksumsEqual) {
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
  const repeatStable =
    errors.length === 0 && checksumsEqual && observationsIdentical;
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
  if (!existsSync(resolve(file))) {
    throw new Error(`report file is missing: ${file}`);
  }
  let text = readFileSync(resolve(file), "utf8");
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }
  return JSON.parse(text);
}

function writeValidationSummary(path, result, first, second) {
  const payload = {
    schemaVersion: 1,
    kind: "moui-sun-accessibility-windows-uia-roundtrip-validation-summary",
    generatedAt: new Date().toISOString(),
    status: result.status ?? "failed",
    valid: result.valid,
    repeatStable: result.repeatStable ?? null,
    observationsIdentical: result.observationsIdentical ?? null,
    checksumsEqual: result.checksumsEqual ?? null,
    checksum: first?.checksum ?? null,
    repeatChecksum: second?.checksum ?? null,
    errors: result.errors,
  };
  writeFileSync(path, `${JSON.stringify(payload, null, 2)}\n`);
}

function runCli(argv) {
  let firstPath = null;
  let repeatPath = null;
  let summaryPath = null;
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === "--repeat" || arg === "--repeat-report") {
      repeatPath = argv[++index];
      if (!repeatPath) {
        console.error("--repeat requires a report path");
        return 2;
      }
    } else if (arg === "--summary") {
      summaryPath = argv[++index];
      if (!summaryPath) {
        console.error("--summary requires a destination path");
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
      "usage: node scripts/accessibility-desktop/validate-windows-uia-report.mjs <report.json> [--repeat <repeat-report.json>] [--summary <summary.json>]",
    );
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
    console.error(`invalid accessibility Windows UIA report: ${error.message}`);
    return 1;
  }
  const result =
    second === null
      ? validateWindowsUiaReport(first)
      : compareWindowsUiaReports(first, second);
  if (summaryPath !== null) {
    writeValidationSummary(resolve(summaryPath), result, first, second);
  }
  if (!result.valid) {
    console.error(`invalid accessibility Windows UIA report: ${firstPath}`);
    for (const error of result.errors) {
      console.error(`  - ${error}`);
    }
    return 1;
  }
  if (second === null) {
    console.log(
      `valid accessibility Windows UIA report: ${firstPath} (${result.status})`,
    );
  } else {
    console.log(
      `valid accessibility Windows UIA repeat pair: ${firstPath} + ${repeatPath} (${result.status}, repeatStable=${result.repeatStable})`,
    );
  }
  return 0;
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : undefined;
const modulePath = fileURLToPath(import.meta.url);
if (invokedPath === modulePath) {
  process.exitCode = runCli(process.argv.slice(2));
}

export { clone };
