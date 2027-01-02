#!/usr/bin/env node

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ACTION_RECORD_KEYS,
  ATTACHMENT_SKIP_CLIENT_ATTACHMENT_EXPECTED,
  ATTACHMENT_SKIP_NULL_OBSERVATION_KEYS,
  CANONICAL_PROVIDER_RETURN_HEX,
  CANONICAL_UINT64_HEX,
  CHECKSUM_ALGORITHM,
  CLAIM_KEYS,
  CLEANUP_EXPECTED,
  CLEANUP_KEYS,
  CLEAR_BOUNDARY_FLAGS,
  CLIENT_ATTACHMENT_EXPECTED,
  CLIENT_ATTACHMENT_KEYS,
  CLIENT_BOUNDS_KEYS,
  CLIENT_EXECUTABLE,
  CLIENT_INVOKE_PATTERN_EXPECTED,
  CLIENT_INVOKE_PATTERN_KEYS,
  CLIENT_IPC_ATTACHMENT_SKIP_ALLOWED_HR_NAMES,
  CLIENT_IPC_DYNAMIC_KEYS,
  CLIENT_IPC_OBSERVATION_KEYS,
  CLIENT_IPC_PASSED_DYNAMIC_KEYS,
  CLIENT_IPC_PASSED_EXPECTED,
  CLIENT_IPC_REPORT_KEYS,
  CLIENT_IPC_SKIP_STAGE,
  CLIENT_NAVIGATION_EXPECTED,
  CLIENT_NAVIGATION_KEYS,
  CLIENT_NAVIGATION_RESULT_KEYS,
  CLIENT_PATTERN_KEYS,
  CLIENT_PASSED_REASON,
  CLIENT_PROPERTY_EXPECTED,
  CLIENT_PROPERTY_KEYS,
  CLIENT_ROOT_UNAVAILABLE_PATTERN_KEYS,
  CLIENT_ROOT_UNAVAILABLE_PATTERN_EXPECTED,
  CLIENT_SKIP_DIAGNOSTIC_STAGES,
  CLIENT_TOGGLE_PATTERN_EXPECTED,
  CLIENT_TOGGLE_PATTERN_KEYS,
  CLIENT_VALUE_PATTERN_EXPECTED,
  CLIENT_VALUE_PATTERN_KEYS,
  COM_VERSION_KEYS,
  DIAGNOSTIC_KEYS,
  DIAGNOSTIC_OUTCOMES,
  DIAGNOSTIC_STAGES,
  ENUMERATION_SKIP_STAGES,
  ENGINE_TREE_KEYS,
  ENVIRONMENT_ATTACHMENT_SKIP_FIXED_EXPECTED,
  ENVIRONMENT_KEYS,
  ENVIRONMENT_PASSED_EXPECTED,
  ENVIRONMENT_PASSED_OR_ATTACHMENT_SKIP_DYNAMIC_KEYS,
  EVIDENCE_BOUNDARY,
  EXPECTED_TREE_NODES,
  FLAG_KEYS,
  HOST_EXECUTABLE,
  HOST_HWND_KEYS,
  HOST_PROVIDER_EXPECTED,
  HOST_PROVIDER_KEYS,
  NODE_SNAPSHOT_KEYS,
  OBSERVATION_KEYS,
  OLEAUT32_KEYS,
  PASSED_DIAGNOSTICS,
  PASSED_REASON,
  PROCESS_SEPARATION_EXPECTED,
  PROCESS_SEPARATION_KEYS,
  RAW_PROBE_CODES,
  RAW_REPORT_KEYS,
  RAW_REPORT_KIND,
  REPORT_KEYS,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  REQUIRED_BOUNDARY_FLAGS,
  ROOT_PATTERN_DISCOVERY_HR_ALLOWED,
  RUN_IDS,
  SERVER_ACTION_QUEUE_EXPECTED,
  SERVER_ACTION_QUEUE_KEYS,
  SKIP_STAGES,
  UIA_CORE_KEYS,
  VERSION_KEYS,
  WINDOWS_VERSION_KEYS,
  canonicalJson,
  clientAttachmentSkipDiagnostics,
  clientAttachmentSkipReason,
  clientIpcSkipExpected,
  observationChecksum,
  probeCommandForRun,
} from "./windows-uia-separate-client-report-schema.mjs";

const UINT64_MAX = 0xffffffffffffffffn;
const CANONICAL_UINT64_DECIMAL = /^(?:0|[1-9]\d*)$/;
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
const hasValidDate = value =>
  isNonEmptyString(value) && Number.isFinite(Date.parse(value));
const clone = value => structuredClone(value);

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

const exactKeys = (value, keys, path, errors) => {
  if (!isRecord(value)) {
    errors.push(`${path} must be an object`);
    return false;
  }
  let valid = true;
  for (const key of keys) {
    if (!Object.hasOwn(value, key)) {
      errors.push(`${path}.${key} is missing`);
      valid = false;
    }
  }
  for (const key of Object.keys(value)) {
    if (!keys.includes(key)) {
      errors.push(`${path}.${key} is not part of the schema`);
      valid = false;
    }
  }
  return valid;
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

const parseCanonicalUint64Decimal = (value, path, errors, allowZero = true) => {
  if (
    typeof value !== "string" ||
    !CANONICAL_UINT64_DECIMAL.test(value)
  ) {
    errors.push(`${path} must be a canonical unsigned decimal integer string`);
    return null;
  }
  let numeric;
  try {
    numeric = BigInt(value);
  } catch {
    errors.push(`${path} must parse as an unsigned 64-bit integer`);
    return null;
  }
  if (numeric > UINT64_MAX) {
    errors.push(`${path} must fit in an unsigned 64-bit integer`);
    return null;
  }
  if (!allowZero && numeric === 0n) {
    errors.push(`${path} must be nonzero`);
    return null;
  }
  return numeric;
};

const parseCanonicalUint64Hex = (value, pattern, path, errors, allowZero = false) => {
  if (typeof value !== "string" || !pattern.test(value)) {
    errors.push(`${path} must match ${pattern}`);
    return null;
  }
  const numeric = BigInt(`0x${value.slice(2)}`);
  if (!allowZero && numeric === 0n) {
    errors.push(`${path} must be nonzero`);
    return null;
  }
  return numeric;
};

const canonical = (value, path, errors) => {
  try {
    return canonicalJson(value);
  } catch (error) {
    errors.push(`${path} cannot be canonicalized: ${error.message}`);
    return null;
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
    if (!["S_OK", "S_FALSE"].includes(versions.com.coInitializeExResult)) {
      errors.push(
        `${comPath}.coInitializeExResult must be "S_OK" or "S_FALSE"`,
      );
    }
    const olePath = `${comPath}.oleaut32`;
    if (exactKeys(versions.com.oleaut32, OLEAUT32_KEYS, olePath, errors)) {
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

const validateHostHwnd = (hostHwnd, path, errors) => {
  if (!exactKeys(hostHwnd, HOST_HWND_KEYS, path, errors)) {
    return null;
  }
  const decimal = parseCanonicalUint64Decimal(
    hostHwnd.decimal,
    `${path}.decimal`,
    errors,
    false,
  );
  const hex = parseCanonicalUint64Hex(
    hostHwnd.hex,
    CANONICAL_UINT64_HEX,
    `${path}.hex`,
    errors,
    false,
  );
  if (decimal !== null && hex !== null && decimal !== hex) {
    errors.push(`${path}.decimal and ${path}.hex must encode the same HWND value`);
  }
  return decimal === null || hex === null || decimal !== hex
    ? null
    : decimal;
};

const validateClientProperties = (properties, errors) => {
  const path = "report.observation.clientProperties";
  if (!exactKeys(properties, Object.keys(CLIENT_PROPERTY_EXPECTED), path, errors)) {
    return;
  }
  for (const provider of Object.keys(CLIENT_PROPERTY_EXPECTED)) {
    const providerPath = `${path}.${provider}`;
    const expected = CLIENT_PROPERTY_EXPECTED[provider];
    if (
      !exactKeys(properties[provider], CLIENT_PROPERTY_KEYS, providerPath, errors)
    ) {
      continue;
    }
    for (const key of CLIENT_PROPERTY_KEYS) {
      if (key === "bounds") {
        continue;
      }
      expectEqual(
        properties[provider][key],
        expected[key],
        `${providerPath}.${key}`,
        errors,
      );
    }
    const boundsPath = `${providerPath}.bounds`;
    if (
      exactKeys(properties[provider].bounds, CLIENT_BOUNDS_KEYS, boundsPath, errors)
    ) {
      for (const key of CLIENT_BOUNDS_KEYS) {
        expectEqual(
          properties[provider].bounds[key],
          expected.bounds[key],
          `${boundsPath}.${key}`,
          errors,
        );
      }
    }
  }
};

const validateClientNavigation = (navigation, errors) => {
  const path = "report.observation.clientFragmentNavigation";
  if (!exactKeys(navigation, CLIENT_NAVIGATION_KEYS, path, errors)) {
    return;
  }
  if (navigation.walker !== CLIENT_NAVIGATION_EXPECTED.walker) {
    errors.push(`${path}.walker must be "ControlViewWalker"`);
  }
  if (navigation.observedNodeCount !== CLIENT_NAVIGATION_EXPECTED.observedNodeCount) {
    errors.push(`${path}.observedNodeCount must be 4`);
  }
  for (const key of CLIENT_NAVIGATION_KEYS) {
    if (key === "walker" || key === "observedNodeCount") {
      continue;
    }
    validateExactObject(
      navigation[key],
      CLIENT_NAVIGATION_RESULT_KEYS,
      CLIENT_NAVIGATION_EXPECTED[key],
      `${path}.${key}`,
      errors,
    );
  }
};

const validateClientPatterns = (patterns, errors) => {
  const path = "report.observation.clientPatterns";
  if (!exactKeys(patterns, CLIENT_PATTERN_KEYS, path, errors)) {
    return;
  }
  validateExactObject(
    patterns.invoke,
    CLIENT_INVOKE_PATTERN_KEYS,
    CLIENT_INVOKE_PATTERN_EXPECTED,
    `${path}.invoke`,
    errors,
  );
  validateExactObject(
    patterns.toggle,
    CLIENT_TOGGLE_PATTERN_KEYS,
    CLIENT_TOGGLE_PATTERN_EXPECTED,
    `${path}.toggle`,
    errors,
  );
  validateExactObject(
    patterns.value,
    CLIENT_VALUE_PATTERN_KEYS,
    CLIENT_VALUE_PATTERN_EXPECTED,
    `${path}.value`,
    errors,
  );
  if (
    !exactKeys(
      patterns.rootInvokeUnavailable,
      CLIENT_ROOT_UNAVAILABLE_PATTERN_KEYS,
      `${path}.rootInvokeUnavailable`,
      errors,
    )
  ) {
    return;
  }
  for (const key of CLIENT_ROOT_UNAVAILABLE_PATTERN_KEYS) {
    if (key === "getCurrentPatternAsHr") {
      continue;
    }
    expectEqual(
      patterns.rootInvokeUnavailable[key],
      CLIENT_ROOT_UNAVAILABLE_PATTERN_EXPECTED[key],
      `${path}.rootInvokeUnavailable.${key}`,
      errors,
    );
  }
  if (
    !ROOT_PATTERN_DISCOVERY_HR_ALLOWED.includes(
      patterns.rootInvokeUnavailable.getCurrentPatternAsHr,
    )
  ) {
    errors.push(
      `${path}.rootInvokeUnavailable.getCurrentPatternAsHr must be one of ${ROOT_PATTERN_DISCOVERY_HR_ALLOWED.join(", ")}`,
    );
  }
};

const validateActionQueue = (actionQueue, errors) => {
  const path = "report.observation.actionQueue";
  if (!exactKeys(actionQueue, SERVER_ACTION_QUEUE_KEYS, path, errors)) {
    return;
  }
  for (const key of SERVER_ACTION_QUEUE_KEYS) {
    if (key !== "records") {
      expectEqual(
        actionQueue[key],
        SERVER_ACTION_QUEUE_EXPECTED[key],
        `${path}.${key}`,
        errors,
      );
    }
  }
  if (!Array.isArray(actionQueue.records)) {
    errors.push(`${path}.records must be an array`);
    return;
  }
  if (actionQueue.records.length !== SERVER_ACTION_QUEUE_EXPECTED.records.length) {
    errors.push(
      `${path}.records must contain ${SERVER_ACTION_QUEUE_EXPECTED.records.length} records`,
    );
  }
  for (let index = 0; index < SERVER_ACTION_QUEUE_EXPECTED.records.length; index++) {
    validateExactObject(
      actionQueue.records[index],
      ACTION_RECORD_KEYS,
      SERVER_ACTION_QUEUE_EXPECTED.records[index],
      `${path}.records[${index}]`,
      errors,
    );
  }
};

const validateNodeSnapshot = (node, index, path, errors) => {
  const expected = EXPECTED_TREE_NODES[index];
  validateExactObject(node, NODE_SNAPSHOT_KEYS, expected, path, errors);
};

const validateEngineTree = (engineTree, errors) => {
  const path = "report.observation.engineTree";
  if (!exactKeys(engineTree, ENGINE_TREE_KEYS, path, errors)) {
    return;
  }
  for (const key of [
    "revisionBefore",
    "revisionAfter",
    "publishCountBefore",
    "publishCountAfter",
  ]) {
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
  if (
    Array.isArray(engineTree.before) &&
    Array.isArray(engineTree.after) &&
    canonical(engineTree.before, `${path}.before`, errors) !==
      canonical(engineTree.after, `${path}.after`, errors)
  ) {
    errors.push(`${path}.before and .after must be identical`);
  }
};

const validateDiagnostics = (diagnostics, expected, path, errors) => {
  if (!Array.isArray(diagnostics)) {
    errors.push(`${path} must be an array`);
    return;
  }
  if (diagnostics.length !== expected.length) {
    errors.push(`${path} must contain ${expected.length} diagnostics`);
  }
  for (let index = 0; index < expected.length; index++) {
    const entryPath = `${path}[${index}]`;
    if (!exactKeys(diagnostics[index], DIAGNOSTIC_KEYS, entryPath, errors)) {
      continue;
    }
    expectEqual(diagnostics[index], expected[index], entryPath, errors);
    if (!DIAGNOSTIC_OUTCOMES.includes(diagnostics[index].outcome)) {
      errors.push(`${entryPath}.outcome is not an allowed diagnostic outcome`);
    }
    if (!DIAGNOSTIC_STAGES.includes(diagnostics[index].stage)) {
      errors.push(`${entryPath}.stage is not an allowed diagnostic stage`);
    }
  }
};

const validateClientIpcIdentity = (
  clientIpc,
  env,
  envPath,
  errors,
) => {
  const ipcPath = `${envPath}.clientIpc`;
  if (!isPositiveInteger(clientIpc.clientProcessId)) {
    errors.push(`${ipcPath}.clientProcessId must be a positive integer`);
  }
  if (!isPositiveInteger(clientIpc.serverProcessId)) {
    errors.push(`${ipcPath}.serverProcessId must be a positive integer`);
  }
  if (
    isPositiveInteger(clientIpc.clientProcessId) &&
    isPositiveInteger(clientIpc.serverProcessId) &&
    clientIpc.clientProcessId === clientIpc.serverProcessId
  ) {
    errors.push(`${ipcPath} must report distinct client and server process IDs`);
  }
  const ipcHwnd = validateHostHwnd(
    { decimal: clientIpc.hostHwndDecimal, hex: clientIpc.hostHwndHex },
    ipcPath,
    errors,
  );
  const envHwnd = validateHostHwnd(env.hostHwnd, `${envPath}.hostHwnd`, errors);
  if (ipcHwnd !== null && envHwnd !== null && ipcHwnd !== envHwnd) {
    errors.push(`${ipcPath} host HWND must match ${envPath}.hostHwnd`);
  }
  expectEqual(clientIpc.clientProcessId, env.clientProcessId, `${ipcPath}.clientProcessId`, errors);
  expectEqual(clientIpc.serverProcessId, env.hostProcessId, `${ipcPath}.serverProcessId`, errors);
  expectEqual(clientIpc.clientExecutable, CLIENT_EXECUTABLE, `${ipcPath}.clientExecutable`, errors);
  expectEqual(clientIpc.serverExecutable, HOST_EXECUTABLE, `${ipcPath}.serverExecutable`, errors);
};

const validateClientIpcPassed = (clientIpc, errors, path) => {
  if (!exactKeys(clientIpc, CLIENT_IPC_REPORT_KEYS, path, errors)) {
    return;
  }
  for (const key of CLIENT_IPC_REPORT_KEYS) {
    if (CLIENT_IPC_PASSED_DYNAMIC_KEYS.includes(key)) {
      continue;
    }
    expectEqual(
      clientIpc[key],
      CLIENT_IPC_PASSED_EXPECTED[key],
      `${path}.${key}`,
      errors,
    );
  }
  if (!ROOT_PATTERN_DISCOVERY_HR_ALLOWED.includes(clientIpc.rootInvokeGetPatternHr)) {
    errors.push(
      `${path}.rootInvokeGetPatternHr must be one of ${ROOT_PATTERN_DISCOVERY_HR_ALLOWED.join(", ")}`,
    );
  }
  if (clientIpc.rootInvokePatternReturned !== false) {
    errors.push(`${path}.rootInvokePatternReturned must be false`);
  }
};

const validateClientIpcSkip = (clientIpc, hr, errors, path) => {
  if (!CLIENT_IPC_ATTACHMENT_SKIP_ALLOWED_HR_NAMES.includes(hr)) {
    errors.push(
      `${path}.elementFromHandleHr must be one of ${CLIENT_IPC_ATTACHMENT_SKIP_ALLOWED_HR_NAMES.join(", ")}`,
    );
    return;
  }
  const expected = clientIpcSkipExpected(hr);
  if (!exactKeys(clientIpc, CLIENT_IPC_REPORT_KEYS, path, errors)) {
    return;
  }
  for (const key of CLIENT_IPC_REPORT_KEYS) {
    if (CLIENT_IPC_DYNAMIC_KEYS.includes(key)) {
      continue;
    }
    expectEqual(
      clientIpc[key],
      expected[key],
      `${path}.${key}`,
      errors,
    );
  }
  if (hr === "S_OK") {
    expectEqual(clientIpc.reason, clientAttachmentSkipReason(hr), `${path}.reason`, errors);
  }
};

const validateEnvironment = (
  environment,
  mode,
  errors,
  path = "report.environment",
) => {
  if (!exactKeys(environment, ENVIRONMENT_KEYS, path, errors)) {
    return null;
  }
  const fixedExpected =
    mode === "passed"
      ? ENVIRONMENT_PASSED_EXPECTED
      : ENVIRONMENT_ATTACHMENT_SKIP_FIXED_EXPECTED;
  for (const key of ENVIRONMENT_KEYS) {
    if (
      key === "hostProcessId" ||
      key === "hostHwnd" ||
      key === "clientProcessId" ||
      key === "clientIpc" ||
      key === "diagnostics" ||
      ENVIRONMENT_PASSED_OR_ATTACHMENT_SKIP_DYNAMIC_KEYS.includes(key)
    ) {
      continue;
    }
    expectEqual(
      environment[key],
      fixedExpected[key],
      `${path}.${key}`,
      errors,
    );
  }
  if (!isPositiveInteger(environment.hostProcessId)) {
    errors.push(`${path}.hostProcessId must be a positive integer`);
  }
  if (!isPositiveInteger(environment.clientProcessId)) {
    errors.push(`${path}.clientProcessId must be a positive integer`);
  }
  if (
    isPositiveInteger(environment.hostProcessId) &&
    isPositiveInteger(environment.clientProcessId) &&
    environment.hostProcessId === environment.clientProcessId
  ) {
    errors.push(`${path}.hostProcessId and clientProcessId must be distinct`);
  }
  validateHostHwnd(environment.hostHwnd, `${path}.hostHwnd`, errors);
  expectEqual(environment.wmGetObjectObserved, true, `${path}.wmGetObjectObserved`, errors);
  expectEqual(environment.providerReturnObserved, true, `${path}.providerReturnObserved`, errors);
  parseCanonicalUint64Hex(
    environment.providerReturnResultHex,
    CANONICAL_PROVIDER_RETURN_HEX,
    `${path}.providerReturnResultHex`,
    errors,
    false,
  );
  expectEqual(
    environment.clientReportedServerExecutable,
    HOST_EXECUTABLE,
    `${path}.clientReportedServerExecutable`,
    errors,
  );
  expectEqual(
    environment.clientReportedServerProcessId,
    environment.hostProcessId,
    `${path}.clientReportedServerProcessId`,
    errors,
  );
  expectEqual(
    environment.clientReportedHostHwnd,
    environment.hostHwnd,
    `${path}.clientReportedHostHwnd`,
    errors,
  );
  const clientIpcPath = `${path}.clientIpc`;
  if (!exactKeys(environment.clientIpc, CLIENT_IPC_REPORT_KEYS, clientIpcPath, errors)) {
    return null;
  }
  validateClientIpcIdentity(environment.clientIpc, environment, path, errors);
  let elementFromHandleHr = null;
  if (mode === "passed") {
    validateClientIpcPassed(environment.clientIpc, errors, clientIpcPath);
  } else {
    elementFromHandleHr = environment.clientIpc.elementFromHandleHr;
    validateClientIpcSkip(
      environment.clientIpc,
      elementFromHandleHr,
      errors,
      clientIpcPath,
    );
    validateDiagnostics(
      environment.diagnostics,
      clientAttachmentSkipDiagnostics(elementFromHandleHr),
      `${path}.diagnostics`,
      errors,
    );
  }
  if (mode === "passed") {
    validateDiagnostics(
      environment.diagnostics,
      PASSED_DIAGNOSTICS,
      `${path}.diagnostics`,
      errors,
    );
  }
  return mode === "attachment-skip"
    ? { elementFromHandleHr }
    : {};
};

const validateIpcAgainstObservation = (
  clientIpc,
  observation,
  errors,
) => {
  const ipcPath = "report.environment.clientIpc";
  const propertiesPath = "report.observation.clientProperties";
  const ipcPropertySuffixes = {
    name: "Name",
    automationId: "AutomationId",
    controlType: "ControlType",
    isEnabled: "Enabled",
    isKeyboardFocusable: "Focusable",
  };
  for (const node of Object.keys(CLIENT_PROPERTY_EXPECTED)) {
    for (const key of ["name", "automationId", "controlType", "isEnabled", "isKeyboardFocusable"]) {
      expectEqual(
        observation.clientProperties[node][key],
        clientIpc[`${node}${ipcPropertySuffixes[key]}`],
        `${propertiesPath}.${node}.${key}`,
        errors,
      );
    }
    for (const key of CLIENT_BOUNDS_KEYS) {
      expectEqual(
        observation.clientProperties[node].bounds[key],
        clientIpc[`${node}${key[0].toUpperCase()}${key.slice(1)}`],
        `${propertiesPath}.${node}.bounds.${key}`,
        errors,
      );
    }
    expectEqual(
      observation.clientProperties[node].propertyGetHr,
      clientIpc[`${node}PropertyGetHr`],
      `${propertiesPath}.${node}.propertyGetHr`,
      errors,
    );
    expectEqual(
      observation.clientProperties[node].boundingRectangleHr,
      clientIpc[`${node}BoundsHr`],
      `${propertiesPath}.${node}.boundingRectangleHr`,
      errors,
    );
  }
  expectEqual(
    observation.clientFragmentNavigation.walker,
    "ControlViewWalker",
    "report.observation.clientFragmentNavigation.walker",
    errors,
  );
  expectEqual(
    observation.clientFragmentNavigation.rootFirstChild.hr,
    clientIpc.rootFirstChildHr,
    "report.observation.clientFragmentNavigation.rootFirstChild.hr",
    errors,
  );
  expectEqual(
    observation.clientFragmentNavigation.rootFirstChild.automationId,
    clientIpc.rootFirstChildAutomationId,
    "report.observation.clientFragmentNavigation.rootFirstChild.automationId",
    errors,
  );
  expectEqual(
    observation.clientFragmentNavigation.buttonNextSibling.hr,
    clientIpc.buttonNextSiblingHr,
    "report.observation.clientFragmentNavigation.buttonNextSibling.hr",
    errors,
  );
  expectEqual(
    observation.clientFragmentNavigation.buttonNextSibling.automationId,
    clientIpc.buttonNextSiblingAutomationId,
    "report.observation.clientFragmentNavigation.buttonNextSibling.automationId",
    errors,
  );
  expectEqual(
    observation.clientFragmentNavigation.toggleNextSibling.hr,
    clientIpc.toggleNextSiblingHr,
    "report.observation.clientFragmentNavigation.toggleNextSibling.hr",
    errors,
  );
  expectEqual(
    observation.clientFragmentNavigation.toggleNextSibling.automationId,
    clientIpc.toggleNextSiblingAutomationId,
    "report.observation.clientFragmentNavigation.toggleNextSibling.automationId",
    errors,
  );
  expectEqual(
    observation.clientFragmentNavigation.toggleParent.hr,
    clientIpc.toggleParentHr,
    "report.observation.clientFragmentNavigation.toggleParent.hr",
    errors,
  );
  expectEqual(
    observation.clientFragmentNavigation.toggleParent.automationId,
    clientIpc.toggleParentAutomationId,
    "report.observation.clientFragmentNavigation.toggleParent.automationId",
    errors,
  );
  expectEqual(
    observation.clientFragmentNavigation.valueNextSibling.hr,
    clientIpc.valueNextSiblingHr,
    "report.observation.clientFragmentNavigation.valueNextSibling.hr",
    errors,
  );
  expectEqual(
    observation.clientFragmentNavigation.valueNextSibling.automationId,
    clientIpc.valueNextSiblingAutomationId,
    "report.observation.clientFragmentNavigation.valueNextSibling.automationId",
    errors,
  );
  expectEqual(
    observation.clientPatterns.invoke.patternId,
    clientIpc.invokePatternId,
    "report.observation.clientPatterns.invoke.patternId",
    errors,
  );
  expectEqual(
    observation.clientPatterns.invoke.patternReturned,
    clientIpc.invokePatternReturned,
    "report.observation.clientPatterns.invoke.patternReturned",
    errors,
  );
  expectEqual(
    observation.clientPatterns.invoke.getCurrentPatternAsHr,
    clientIpc.invokeGetPatternHr,
    "report.observation.clientPatterns.invoke.getCurrentPatternAsHr",
    errors,
  );
  expectEqual(
    observation.clientPatterns.invoke.invokeHr,
    clientIpc.invokeHr,
    "report.observation.clientPatterns.invoke.invokeHr",
    errors,
  );
  expectEqual(
    observation.clientPatterns.invoke.invoked,
    clientIpc.invoked,
    "report.observation.clientPatterns.invoke.invoked",
    errors,
  );
  expectEqual(
    observation.clientPatterns.toggle.patternId,
    clientIpc.togglePatternId,
    "report.observation.clientPatterns.toggle.patternId",
    errors,
  );
  expectEqual(
    observation.clientPatterns.toggle.patternReturned,
    clientIpc.togglePatternReturned,
    "report.observation.clientPatterns.toggle.patternReturned",
    errors,
  );
  expectEqual(
    observation.clientPatterns.toggle.getCurrentPatternAsHr,
    clientIpc.toggleGetPatternHr,
    "report.observation.clientPatterns.toggle.getCurrentPatternAsHr",
    errors,
  );
  expectEqual(
    observation.clientPatterns.toggle.toggleHr,
    clientIpc.toggleHr,
    "report.observation.clientPatterns.toggle.toggleHr",
    errors,
  );
  expectEqual(
    observation.clientPatterns.toggle.toggled,
    clientIpc.toggled,
    "report.observation.clientPatterns.toggle.toggled",
    errors,
  );
  expectEqual(
    observation.clientPatterns.toggle.toggleStateBefore,
    clientIpc.toggleStateBefore,
    "report.observation.clientPatterns.toggle.toggleStateBefore",
    errors,
  );
  expectEqual(
    observation.clientPatterns.toggle.toggleStateAfter,
    clientIpc.toggleStateAfter,
    "report.observation.clientPatterns.toggle.toggleStateAfter",
    errors,
  );
  expectEqual(
    observation.clientPatterns.toggle.getToggleStateBeforeHr,
    clientIpc.toggleStateBeforeHr,
    "report.observation.clientPatterns.toggle.getToggleStateBeforeHr",
    errors,
  );
  expectEqual(
    observation.clientPatterns.toggle.getToggleStateAfterHr,
    clientIpc.toggleStateAfterHr,
    "report.observation.clientPatterns.toggle.getToggleStateAfterHr",
    errors,
  );
  expectEqual(
    observation.clientPatterns.value.patternId,
    clientIpc.valuePatternId,
    "report.observation.clientPatterns.value.patternId",
    errors,
  );
  expectEqual(
    observation.clientPatterns.value.patternReturned,
    clientIpc.valuePatternReturned,
    "report.observation.clientPatterns.value.patternReturned",
    errors,
  );
  expectEqual(
    observation.clientPatterns.value.getCurrentPatternAsHr,
    clientIpc.valueGetPatternHr,
    "report.observation.clientPatterns.value.getCurrentPatternAsHr",
    errors,
  );
  expectEqual(
    observation.clientPatterns.value.setValueHr,
    clientIpc.setValueHr,
    "report.observation.clientPatterns.value.setValueHr",
    errors,
  );
  expectEqual(
    observation.clientPatterns.value.setValueCalled,
    clientIpc.setValueCalled,
    "report.observation.clientPatterns.value.setValueCalled",
    errors,
  );
  expectEqual(
    observation.clientPatterns.value.requestedValue,
    clientIpc.requestedValue,
    "report.observation.clientPatterns.value.requestedValue",
    errors,
  );
  expectEqual(
    observation.clientPatterns.value.valueBefore,
    clientIpc.valueBefore,
    "report.observation.clientPatterns.value.valueBefore",
    errors,
  );
  expectEqual(
    observation.clientPatterns.value.valueAfter,
    clientIpc.valueAfter,
    "report.observation.clientPatterns.value.valueAfter",
    errors,
  );
  expectEqual(
    observation.clientPatterns.value.getValueBeforeHr,
    clientIpc.valueBeforeHr,
    "report.observation.clientPatterns.value.getValueBeforeHr",
    errors,
  );
  expectEqual(
    observation.clientPatterns.value.getValueAfterHr,
    clientIpc.valueAfterHr,
    "report.observation.clientPatterns.value.getValueAfterHr",
    errors,
  );
  expectEqual(
    observation.clientPatterns.rootInvokeUnavailable.patternId,
    10000,
    "report.observation.clientPatterns.rootInvokeUnavailable.patternId",
    errors,
  );
  expectEqual(
    observation.clientPatterns.rootInvokeUnavailable.getCurrentPatternAsHr,
    clientIpc.rootInvokeGetPatternHr,
    "report.observation.clientPatterns.rootInvokeUnavailable.getCurrentPatternAsHr",
    errors,
  );
  expectEqual(
    observation.clientPatterns.rootInvokeUnavailable.patternNull,
    !clientIpc.rootInvokePatternReturned,
    "report.observation.clientPatterns.rootInvokeUnavailable.patternNull",
    errors,
  );
};

const validatePassedObservation = (report, errors) => {
  const observation = report.observation;
  if (!exactKeys(observation, OBSERVATION_KEYS, "report.observation", errors)) {
    return;
  }
  validateVersions(observation.versions, errors);
  validateExactObject(
    observation.hostProvider,
    HOST_PROVIDER_KEYS,
    HOST_PROVIDER_EXPECTED,
    "report.observation.hostProvider",
    errors,
  );
  validateExactObject(
    observation.processSeparation,
    PROCESS_SEPARATION_KEYS,
    PROCESS_SEPARATION_EXPECTED,
    "report.observation.processSeparation",
    errors,
  );
  validateExactObject(
    observation.clientAttachment,
    CLIENT_ATTACHMENT_KEYS,
    CLIENT_ATTACHMENT_EXPECTED,
    "report.observation.clientAttachment",
    errors,
  );
  validateClientProperties(observation.clientProperties, errors);
  validateClientNavigation(observation.clientFragmentNavigation, errors);
  validateClientPatterns(observation.clientPatterns, errors);
  validateActionQueue(observation.actionQueue, errors);
  validateEngineTree(observation.engineTree, errors);
  validateExactObject(
    observation.cleanup,
    CLEANUP_KEYS,
    CLEANUP_EXPECTED,
    "report.observation.cleanup",
    errors,
  );
  validateFlags(
    observation.flags,
    "report.observation.flags",
    errors,
    REQUIRED_BOUNDARY_FLAGS,
  );
  if (
    isRecord(observation.flags) &&
    isRecord(report.claims) &&
    canonical(observation.flags, "report.observation.flags", errors) !==
      canonical(report.claims, "report.claims", errors)
  ) {
    errors.push("report.claims must equal report.observation.flags");
  }
  validateIpcAgainstObservation(report.environment.clientIpc, observation, errors);
};

const validateAttachmentSkipObservation = (
  report,
  elementFromHandleHr,
  errors,
) => {
  const observation = report.observation;
  if (!exactKeys(observation, OBSERVATION_KEYS, "report.observation", errors)) {
    return;
  }
  validateVersions(observation.versions, errors);
  validateExactObject(
    observation.hostProvider,
    HOST_PROVIDER_KEYS,
    HOST_PROVIDER_EXPECTED,
    "report.observation.hostProvider",
    errors,
  );
  validateExactObject(
    observation.processSeparation,
    PROCESS_SEPARATION_KEYS,
    PROCESS_SEPARATION_EXPECTED,
    "report.observation.processSeparation",
    errors,
  );
  const attachmentPath = "report.observation.clientAttachment";
  if (
    exactKeys(
      observation.clientAttachment,
      CLIENT_ATTACHMENT_KEYS,
      attachmentPath,
      errors,
    )
  ) {
    for (const key of CLIENT_ATTACHMENT_KEYS) {
      if (key === "elementFromHandleHr") {
        continue;
      }
      expectEqual(
        observation.clientAttachment[key],
        ATTACHMENT_SKIP_CLIENT_ATTACHMENT_EXPECTED[key],
        `${attachmentPath}.${key}`,
        errors,
      );
    }
    expectEqual(
      observation.clientAttachment.elementFromHandleHr,
      elementFromHandleHr,
      `${attachmentPath}.elementFromHandleHr`,
      errors,
    );
  }
  for (const key of ATTACHMENT_SKIP_NULL_OBSERVATION_KEYS) {
    expectEqual(observation[key], null, `report.observation.${key}`, errors);
  }
  validateExactObject(
    observation.cleanup,
    CLEANUP_KEYS,
    CLEANUP_EXPECTED,
    "report.observation.cleanup",
    errors,
  );
  validateFlags(
    observation.flags,
    "report.observation.flags",
    errors,
    CLEAR_BOUNDARY_FLAGS,
  );
  if (
    isRecord(observation.flags) &&
    isRecord(report.claims) &&
    canonical(observation.flags, "report.observation.flags", errors) !==
      canonical(report.claims, "report.claims", errors)
  ) {
    errors.push("report.claims must equal report.observation.flags");
  }
};

const validateChecksum = (report, errors) => {
  if (report.checksumAlgorithm !== CHECKSUM_ALGORITHM) {
    errors.push(`report.checksumAlgorithm must be "${CHECKSUM_ALGORITHM}"`);
  }
  if (
    typeof report.checksum !== "string" ||
    !CANONICAL_UINT64_DECIMAL.test(report.checksum)
  ) {
    errors.push(
      "report.checksum must be a canonical unsigned 64-bit decimal string",
    );
    return;
  }
  const numeric = parseCanonicalUint64Decimal(
    report.checksum,
    "report.checksum",
    errors,
  );
  if (numeric === null) {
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

const validateReportEnvelope = (report, errors, label = "report") => {
  if (!exactKeys(report, REPORT_KEYS, label, errors)) {
    return false;
  }
  if (report.schemaVersion !== REPORT_SCHEMA_VERSION) {
    errors.push(`${label}.schemaVersion must be ${REPORT_SCHEMA_VERSION}`);
  }
  if (report.kind !== REPORT_KIND) {
    errors.push(`${label}.kind must be "${REPORT_KIND}"`);
  }
  if (!["passed", "skipped", "failed"].includes(report.status)) {
    errors.push(`${label}.status must be "passed", "skipped", or "failed"`);
  }
  if (report.evidenceBoundary !== EVIDENCE_BOUNDARY) {
    errors.push(`${label}.evidenceBoundary must be "${EVIDENCE_BOUNDARY}"`);
  }
  if (!hasValidDate(report.generatedAt)) {
    errors.push(`${label}.generatedAt must be an ISO-8601 timestamp`);
  }
  if (!RUN_IDS.includes(report.runId)) {
    errors.push(`${label}.runId must be "run-1" or "run-2"`);
  } else {
    const expectedCommand = probeCommandForRun(report.runId);
    if (report.command !== expectedCommand) {
      errors.push(`${label}.command must be "${expectedCommand}"`);
    }
  }
  if (!isNonEmptyString(report.reason)) {
    errors.push(`${label}.reason must be a non-empty string`);
  }
  if (report.checksumAlgorithm !== CHECKSUM_ALGORITHM) {
    errors.push(`${label}.checksumAlgorithm must be "${CHECKSUM_ALGORITHM}"`);
  }
  if (
    report.screenReaderObserved !== false ||
    report.inspectorObserved !== false
  ) {
    errors.push(
      `${label}.screenReaderObserved and ${label}.inspectorObserved must be false`,
    );
  }
  if (typeof report.enumerationAttempted !== "boolean") {
    errors.push(`${label}.enumerationAttempted must be a boolean`);
  }
  return true;
};

export function validateWindowsUiaSeparateClientRawReport(raw) {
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
  if (typeof raw.stage !== "string" && raw.stage !== null) {
    errors.push("raw.stage must be null or a concrete string");
  }
  if (!isNonEmptyString(raw.reason)) {
    errors.push("raw.reason must be a non-empty string");
  }
  if (typeof raw.enumerationAttempted !== "boolean") {
    errors.push("raw.enumerationAttempted must be a boolean");
  }
  if (raw.status === "passed") {
    if (raw.stage !== null) {
      errors.push("raw.stage must be null for a passed raw probe report");
    }
    if (
      raw.reason !== PASSED_REASON
    ) {
      errors.push(
        `raw.reason must equal the bounded passed round-trip reason: ${JSON.stringify(PASSED_REASON)}`,
      );
    }
    if (raw.enumerationAttempted !== true) {
      errors.push("raw.enumerationAttempted must be true for a passed raw probe report");
    }
    if (!isRecord(raw.environment) || !isRecord(raw.observation)) {
      errors.push(
        "raw.environment and raw.observation must be objects for a passed raw probe report",
      );
    } else {
      validateEnvironment(raw.environment, "passed", errors, "raw.environment");
      validatePassedObservation(
        { environment: raw.environment, observation: raw.observation, claims: raw.observation?.flags },
        errors,
      );
    }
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
      errors.push("raw.reason must start with SKIP: and explain the skip");
    }
    if (ENUMERATION_SKIP_STAGES.includes(raw.stage)) {
      if (raw.enumerationAttempted !== true) {
        errors.push(
          "raw.enumerationAttempted must be true for a client-attachment skip",
        );
      }
      if (!isRecord(raw.environment) || !isRecord(raw.observation)) {
        errors.push(
          "raw.environment and raw.observation must be objects for a client-attachment skip",
        );
      } else {
        const ipc = raw.environment.clientIpc;
        const hr = isRecord(ipc) ? ipc.elementFromHandleHr : null;
        if (isNonEmptyString(raw.reason) && typeof hr === "string" && hr !== "S_OK") {
          expectEqual(
            raw.reason,
            clientAttachmentSkipReason(hr),
            "raw.reason",
            errors,
          );
        }
        const envInfo = validateEnvironment(
          raw.environment,
          "attachment-skip",
          errors,
          "raw.environment",
        );
        if (envInfo) {
          validateAttachmentSkipObservation(
            {
              environment: raw.environment,
              observation: raw.observation,
              claims: raw.observation?.flags,
            },
            envInfo.elementFromHandleHr,
            errors,
          );
        }
      }
    } else {
      if (raw.enumerationAttempted !== false) {
        errors.push(
          "raw.enumerationAttempted must be false before client enumeration is attempted",
        );
      }
      if (raw.environment !== null) {
        errors.push("raw.environment must be null for a pre-enumeration skip");
      }
      if (raw.observation !== null) {
        errors.push("raw.observation must be null for a pre-enumeration skip");
      }
    }
  } else {
    if (raw.stage === null) {
      errors.push("raw.stage must be concrete for a failed raw probe report");
    }
    if (
      typeof raw.reason === "string" &&
      (!raw.reason.startsWith("FAIL:") || raw.reason === "FAIL:")
    ) {
      errors.push("raw.reason must start with FAIL: and explain the failure");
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

export function validateWindowsUiaSeparateClientReport(report) {
  const errors = [];
  if (!validateReportEnvelope(report, errors)) {
    return { valid: false, status: null, errors };
  }
  if (report.status === "passed") {
    if (report.reason !== PASSED_REASON) {
      errors.push(
        `report.reason must equal the bounded passed round-trip reason: ${JSON.stringify(PASSED_REASON)}`,
      );
    }
    if (report.stage !== null) {
      errors.push("report.stage must be null for a passed round trip");
    }
    if (report.enumerationAttempted !== true) {
      errors.push("report.enumerationAttempted must be true for a passed round trip");
    }
    if (!isRecord(report.environment)) {
      errors.push("report.environment must be an object for a passed round trip");
    } else {
      validateEnvironment(report.environment, "passed", errors);
    }
    validateFlags(report.claims, "report.claims", errors, REQUIRED_BOUNDARY_FLAGS);
    if (!isRecord(report.observation)) {
      errors.push("report.observation must be an object for a passed round trip");
    } else if (isRecord(report.environment)) {
      validateChecksum(report, errors);
      validatePassedObservation(report, errors);
    }
    return { valid: errors.length === 0, status: report.status, errors };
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
    if (report.checksum !== null) {
      errors.push("report.checksum must be null for an explicit skip");
    }
    validateFlags(report.claims, "report.claims", errors, CLEAR_BOUNDARY_FLAGS);
    if (ENUMERATION_SKIP_STAGES.includes(report.stage)) {
      if (report.enumerationAttempted !== true) {
        errors.push(
          "report.enumerationAttempted must be true for a client-attachment skip",
        );
      }
      if (!isRecord(report.environment) || !isRecord(report.observation)) {
        errors.push(
          "report.environment and report.observation must be objects for a client-attachment skip",
        );
      } else {
        const envInfo = validateEnvironment(
          report.environment,
          "attachment-skip",
          errors,
        );
        if (envInfo) {
          const hr = envInfo.elementFromHandleHr;
          expectEqual(
            report.reason,
            clientAttachmentSkipReason(hr),
            "report.reason",
            errors,
          );
          validateAttachmentSkipObservation(report, hr, errors);
        }
      }
      return { valid: errors.length === 0, status: report.status, errors };
    }
    if (report.enumerationAttempted !== false) {
      errors.push(
        "report.enumerationAttempted must be false for a pre-enumeration skip",
      );
    }
    if (report.environment !== null) {
      errors.push("report.environment must be null for a pre-enumeration skip");
    }
    if (report.observation !== null) {
      errors.push("report.observation must be null for a pre-enumeration skip");
    }
    return { valid: errors.length === 0, status: report.status, errors };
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
    if (report.environment !== null) {
      errors.push("failed report must not carry unvalidated environment evidence");
    }
    validateFlags(report.claims, "report.claims", errors, CLEAR_BOUNDARY_FLAGS);
    errors.push(
      "failed Windows UIA separate-client round-trip reports are not accepted as evidence",
    );
    return { valid: false, status: report.status, errors };
  }
  return { valid: false, status: report.status, errors };
}

export function compareWindowsUiaSeparateClientReports(first, second) {
  const errors = [];
  const firstResult = validateWindowsUiaSeparateClientReport(first);
  const secondResult = validateWindowsUiaSeparateClientReport(second);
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
  if (first.status === "failed") {
    errors.push(
      "repeat failed Windows UIA separate-client round-trip reports cannot qualify",
    );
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
  if (first.status === "passed") {
    if (first.runId === second.runId) {
      errors.push("repeat reports must use different runId values");
    }
    for (const key of ["hostProcessId", "clientProcessId"]) {
      if (
        isRecord(first.environment) &&
        isRecord(second.environment) &&
        first.environment[key] === second.environment[key]
      ) {
        errors.push(
          `repeat runs must execute in separate host/client processes (${key} repeated)`,
        );
      }
    }
    if (
      isRecord(first.environment) &&
      isRecord(second.environment) &&
      canonical(first.environment.hostHwnd) === canonical(second.environment.hostHwnd)
    ) {
      errors.push(
        "repeat runs must use distinct ephemeral host HWND values (recorded outside normalized observation)",
      );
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
      errors.push("repeat normalized observations differ");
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
  if (first.status !== "skipped" || second.status !== "skipped") {
    return {
      valid: false,
      status: "failed",
      repeatStable: false,
      observationsIdentical: false,
      checksumsEqual: false,
      errors,
    };
  }
  if (first.stage !== second.stage || first.reason !== second.reason) {
    errors.push(
      `skipped observations differ: ${first.stage} (${first.reason}) vs ${second.stage} (${second.reason})`,
    );
  }
  if (!ENUMERATION_SKIP_STAGES.includes(first.stage)) {
    return {
      valid: errors.length === 0,
      status: errors.length === 0 ? "skipped" : "failed",
      repeatStable: false,
      observationsIdentical: false,
      checksumsEqual: false,
      errors,
    };
  }
  for (const key of ["hostProcessId", "clientProcessId"]) {
    if (
      isRecord(first.environment) &&
      isRecord(second.environment) &&
      first.environment[key] === second.environment[key]
    ) {
      errors.push(
        `repeat attachment-skip runs must execute in separate host/client processes (${key} repeated)`,
      );
    }
  }
  if (
    isRecord(first.environment) &&
    isRecord(second.environment) &&
    canonical(first.environment.hostHwnd) === canonical(second.environment.hostHwnd)
  ) {
    errors.push(
      "repeat attachment-skip runs must use distinct ephemeral host HWND values",
    );
  }
  let observationsIdentical = false;
  try {
    observationsIdentical =
      canonicalJson(first.observation) === canonicalJson(second.observation);
  } catch (error) {
    errors.push(`repeat observations cannot be canonicalized: ${error.message}`);
  }
  if (!observationsIdentical) {
    errors.push("repeat normalized attachment-skip observations differ");
  }
  const firstDiagnostics = canonical(first.environment?.diagnostics, "first.environment.diagnostics", errors);
  const secondDiagnostics = canonical(second.environment?.diagnostics, "second.environment.diagnostics", errors);
  if (
    firstDiagnostics !== null &&
    secondDiagnostics !== null &&
    firstDiagnostics !== secondDiagnostics
  ) {
    errors.push("repeat attachment-skip diagnostics differ");
  }
  const repeatStable =
    errors.length === 0 && observationsIdentical && firstDiagnostics === secondDiagnostics;
  if (!repeatStable) {
    errors.push("repeat attachment-skip evidence is not stable");
  }
  return {
    valid: repeatStable,
    status: repeatStable ? "skipped" : "failed",
    repeatStable,
    observationsIdentical,
    checksumsEqual: false,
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
    kind: "moui-sun-accessibility-windows-uia-separate-client-roundtrip-validation-summary",
    generatedAt: new Date().toISOString(),
    status: result.status ?? "failed",
    valid: result.valid,
    repeatStable: result.repeatStable ?? null,
    observationsIdentical: result.observationsIdentical ?? null,
    checksumsEqual: result.checksumsEqual ?? null,
    checksum: first?.checksum ?? null,
    repeatChecksum: second?.checksum ?? null,
    enumerationAttempted: first?.enumerationAttempted ?? null,
    repeatEnumerationAttempted: second?.enumerationAttempted ?? null,
    hostProcessId: first?.environment?.hostProcessId ?? null,
    repeatHostProcessId: second?.environment?.hostProcessId ?? null,
    clientProcessId: first?.environment?.clientProcessId ?? null,
    repeatClientProcessId: second?.environment?.clientProcessId ?? null,
    hostHwnd: first?.environment?.hostHwnd ?? null,
    repeatHostHwnd: second?.environment?.hostHwnd ?? null,
    clientAttachmentElementFromHandleHr:
      first?.environment?.clientIpc?.elementFromHandleHr ?? null,
    repeatClientAttachmentElementFromHandleHr:
      second?.environment?.clientIpc?.elementFromHandleHr ?? null,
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
      "usage: node scripts/accessibility-desktop/validate-windows-uia-separate-client-report.mjs <report.json> [--repeat <repeat-report.json>] [--summary <summary.json>]",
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
    console.error(`invalid accessibility Windows UIA separate-client report: ${error.message}`);
    return 1;
  }
  const result =
    second === null
      ? validateWindowsUiaSeparateClientReport(first)
      : compareWindowsUiaSeparateClientReports(first, second);
  if (summaryPath !== null) {
    writeValidationSummary(resolve(summaryPath), result, first, second);
  }
  if (!result.valid) {
    console.error(`invalid accessibility Windows UIA separate-client report: ${firstPath}`);
    for (const error of result.errors) {
      console.error(`  - ${error}`);
    }
    return 1;
  }
  if (second === null) {
    console.log(
      `valid accessibility Windows UIA separate-client report: ${firstPath} (${result.status})`,
    );
  } else {
    console.log(
      `valid accessibility Windows UIA separate-client repeat pair: ${firstPath} + ${repeatPath} (${result.status}, repeatStable=${result.repeatStable})`,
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
