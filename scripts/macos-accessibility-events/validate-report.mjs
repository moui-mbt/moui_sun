#!/usr/bin/env node

import { readFileSync } from "node:fs";
import process from "node:process";

import {
  ADAPTER_KEYS,
  ACTIVATION_DIAGNOSTIC_CAP,
  ACTIVATION_EVIDENCE_KEYS,
  ACTIVATION_MAX_ATTEMPTS,
  ACTIVATION_MAX_DIAGNOSTICS_TOTAL,
  ACTIVATION_MONITOR_INTERVAL_MS,
  ACTIVATION_PUMP_MAX_MS,
  ALL_FALSE_CLAIMS,
  AFFECTED_ELEMENT_KEYS,
  ANNOUNCE_CORRELATION_KEYS,
  AX_PRIORITY_LEVEL_BY_VALUE,
  BRIDGE_DETACHED_REASON,
  CALLBACK_ERROR_KEYS,
  CHECKSUM_ALGORITHM,
  CHECKSUM_SCOPE,
  CLEANUP_KEYS,
  DELIVERED_EVENTS_KEYS,
  ELEMENT_QUERY_KEYS,
  EVENT_KEYS,
  EXPECTED_ANNOUNCE_ELEMENT,
  EXPECTED_ANNOUNCE_EVENT,
  EXPECTED_ANNOUNCE_PAYLOAD,
  EXPECTED_DELIVERED_EVENTS,
  EXPECTED_FOCUS_ELEMENT,
  EXPECTED_FOCUS_EVENT,
  EXPECTED_FOCUS_PAYLOAD,
  EXPECTED_PASS_CLEANUP,
  EXPECTED_REGISTRATIONS,
  EXPECTED_REQUESTS,
  EXPECTED_RETAINED_HANDLES_AFTER,
  EXPECTED_RETAINED_HANDLES_BEFORE,
  EXPECTED_RUNTIME_IDENTITIES,
  EXPECTED_TREE_NODES,
  FAILURE_EVIDENCE_KEYS,
  FOCUS_CORRELATION_KEYS,
  HOST_SETUP_KEYS,
  KEY_WINDOW_RECHECK_MAX_MS,
  KNOWN_FAILURE_STAGES,
  KNOWN_SKIP_STAGES,
  OBSERVATION_KEYS,
  OBSERVER_KEYS,
  OBSERVER_METHOD,
  OBSERVER_PROCESS_RELATION,
  OBSERVER_PUMP_MAX_MS,
  OBSERVER_SETTLE_AFTER_REQUIRED_MS,
  PASSED_CLAIMS,
  PASS_BOUNDARY,
  PAYLOAD_KEYS,
  RAW_PROBE_CODES,
  RAW_REPORT_KEYS,
  RAW_REPORT_KIND,
  REGISTRATION_KEYS,
  REPORT_KEYS,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  REQUESTS_KEYS,
  REQUIRED_RUNS,
  RETAINED_HANDLE_KEYS,
  RUNTIME_KEYS,
  SKIP_BOUNDARY,
  SKIP_EVIDENCE_KEYS,
  SKIP_CLEANUP_NULL_STAGES,
  SUMMARY_KEYS,
  SUMMARY_KIND,
  TREE_KEYS,
  TREE_NODE_KEYS,
  canonicalJson,
  canonicalActivationFacts,
  canonicalObservation,
  canonicalSkipFacts,
  canonicalFailureFacts,
  observationChecksum,
} from "./report-schema.mjs";

const isRecord = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isNonEmptyString = value =>
  typeof value === "string" && value.trim().length > 0;
const isNonNegativeInteger = value =>
  Number.isInteger(value) && value >= 0;
const isValidDate = value =>
  isNonEmptyString(value) && Number.isFinite(Date.parse(value));
const SHA256_HEX = /^[0-9a-f]{64}$/;
const MACOS_VERSION = /^\d+\.\d+\.\d+$/;

const equalJson = (first, second) => {
  try {
    return canonicalJson(first) === canonicalJson(second);
  } catch {
    return false;
  }
};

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

const requireEqual = (value, expected, path, errors) => {
  if (!equalJson(value, expected)) {
    errors.push(`${path} must equal ${JSON.stringify(expected)}`);
  }
};

const requireBoolean = (value, expected, path, errors) => {
  if (typeof value !== "boolean") {
    errors.push(`${path} must be a boolean`);
    return;
  }
  if (expected !== undefined && value !== expected) {
    errors.push(`${path} must be ${JSON.stringify(expected)}`);
  }
};

const requireString = (value, expected, path, errors) => {
  if (typeof value !== "string") {
    errors.push(`${path} must be a string`);
    return;
  }
  if (expected !== undefined && value !== expected) {
    errors.push(`${path} must be ${JSON.stringify(expected)}`);
  }
};

const validateRuntime = (runtime, errors) => {
  const path = "observation.runtime";
  if (!exactKeys(runtime, RUNTIME_KEYS, path, errors)) {
    return;
  }
  requireString(runtime.platform, EXPECTED_RUNTIME_IDENTITIES.platform, `${path}.platform`, errors);
  if (typeof runtime.macosVersion !== "string" || !MACOS_VERSION.test(runtime.macosVersion)) {
    errors.push(`${path}.macosVersion must be a dotted macOS version`);
  }
  if (!isNonEmptyString(runtime.macosVersionString)) {
    errors.push(`${path}.macosVersionString must be non-empty`);
  }
  if (!["arm64", "x86_64"].includes(runtime.architecture)) {
    errors.push(`${path}.architecture must be "arm64" or "x86_64"`);
  }
  requireString(
    runtime.appKitBundleIdentifier,
    EXPECTED_RUNTIME_IDENTITIES.appKitBundleIdentifier,
    `${path}.appKitBundleIdentifier`,
    errors,
  );
  if (!isNonEmptyString(runtime.appKitBundleVersion)) {
    errors.push(`${path}.appKitBundleVersion must be non-empty`);
  }
  if (!isNonEmptyString(runtime.appKitShortVersion)) {
    errors.push(`${path}.appKitShortVersion must be non-empty`);
  }
  requireBoolean(runtime.windowServerSessionAvailable, true, `${path}.windowServerSessionAvailable`, errors);
};

const validateHostSetup = (hostSetup, errors) => {
  const path = "observation.hostSetup";
  if (!exactKeys(hostSetup, HOST_SETUP_KEYS, path, errors)) {
    return;
  }
  requireBoolean(hostSetup.nsApplicationAvailable, true, `${path}.nsApplicationAvailable`, errors);
  if (!["prohibited", "accessory", "regular"].includes(hostSetup.activationPolicyOriginal)) {
    errors.push(`${path}.activationPolicyOriginal must be "prohibited", "accessory", or "regular"`);
  }
  requireString(hostSetup.activationPolicy, "regular", `${path}.activationPolicy`, errors);
  requireString(hostSetup.activationPolicyAfter, "regular", `${path}.activationPolicyAfter`, errors);
  requireBoolean(hostSetup.windowCreated, true, `${path}.windowCreated`, errors);
  requireBoolean(hostSetup.windowOnScreen, true, `${path}.windowOnScreen`, errors);
  requireBoolean(hostSetup.windowAlphaOne, true, `${path}.windowAlphaOne`, errors);
  requireBoolean(hostSetup.windowVisible, true, `${path}.windowVisible`, errors);
  requireBoolean(hostSetup.windowKey, true, `${path}.windowKey`, errors);
  requireBoolean(hostSetup.keyWindowMatches, true, `${path}.keyWindowMatches`, errors);
  requireBoolean(
    hostSetup.windowServerSessionAvailable,
    true,
    `${path}.windowServerSessionAvailable`,
    errors,
  );
  requireBoolean(hostSetup.activationBudgetExhausted, false, `${path}.activationBudgetExhausted`, errors);
  requireBoolean(hostSetup.activationFailed, false, `${path}.activationFailed`, errors);
  requireBoolean(hostSetup.keyWindowReadyObserved, true, `${path}.keyWindowReadyObserved`, errors);
  requireBoolean(hostSetup.keyWindowRecheckReady, true, `${path}.keyWindowRecheckReady`, errors);
};

const validateActivationEvidenceShape = (evidence, path, errors) => {
  if (!exactKeys(evidence, ACTIVATION_EVIDENCE_KEYS, path, errors)) {
    return false;
  }
  if (!["prohibited", "accessory", "regular"].includes(evidence.activationPolicyOriginal)) {
    errors.push(`${path}.activationPolicyOriginal must be "prohibited", "accessory", or "regular"`);
  }
  if (!["prohibited", "accessory", "regular"].includes(evidence.activationPolicyAfter)) {
    errors.push(`${path}.activationPolicyAfter must be "prohibited", "accessory", or "regular"`);
  }
  requireBoolean(evidence.windowOnScreen, undefined, `${path}.windowOnScreen`, errors);
  requireBoolean(evidence.windowAlphaOne, undefined, `${path}.windowAlphaOne`, errors);
  if (evidence.pumpMaxMs !== ACTIVATION_PUMP_MAX_MS) {
    errors.push(`${path}.pumpMaxMs must be ${ACTIVATION_PUMP_MAX_MS}`);
  }
  if (evidence.monitorIntervalMs !== ACTIVATION_MONITOR_INTERVAL_MS) {
    errors.push(`${path}.monitorIntervalMs must be ${ACTIVATION_MONITOR_INTERVAL_MS}`);
  }
  if (evidence.maxAttempts !== ACTIVATION_MAX_ATTEMPTS) {
    errors.push(`${path}.maxAttempts must be ${ACTIVATION_MAX_ATTEMPTS}`);
  }
  if (evidence.diagnosticsCap !== ACTIVATION_DIAGNOSTIC_CAP) {
    errors.push(`${path}.diagnosticsCap must be ${ACTIVATION_DIAGNOSTIC_CAP}`);
  }
  if (!isNonNegativeInteger(evidence.attemptCount) || evidence.attemptCount > evidence.maxAttempts) {
    errors.push(`${path}.attemptCount must be an integer from 0 to maxAttempts`);
  }
  if (
    !isNonNegativeInteger(evidence.elapsedMs) ||
    evidence.elapsedMs > evidence.pumpMaxMs + 1000
  ) {
    errors.push(`${path}.elapsedMs must be an integer within the bounded pump budget allowance`);
  }
  if (!isNonNegativeInteger(evidence.diagnosticsEmitted)) {
    errors.push(`${path}.diagnosticsEmitted must be a non-negative integer`);
  } else if (evidence.diagnosticsEmitted > evidence.diagnosticsCap) {
    errors.push(`${path}.diagnosticsEmitted must not exceed diagnosticsCap`);
  }
  if (
    !isNonNegativeInteger(evidence.diagnosticsSuppressed) ||
    evidence.diagnosticsSuppressed > ACTIVATION_MAX_DIAGNOSTICS_TOTAL
  ) {
    errors.push(`${path}.diagnosticsSuppressed must be bounded by ${ACTIVATION_MAX_DIAGNOSTICS_TOTAL}`);
  }
  requireBoolean(evidence.budgetExhausted, undefined, `${path}.budgetExhausted`, errors);
  requireBoolean(evidence.activationFailed, undefined, `${path}.activationFailed`, errors);
  requireBoolean(
    evidence.timerMonitorScheduled,
    undefined,
    `${path}.timerMonitorScheduled`,
    errors,
  );
  requireBoolean(
    evidence.deadlineTimerScheduled,
    undefined,
    `${path}.deadlineTimerScheduled`,
    errors,
  );
  requireBoolean(evidence.appRunExecuted, undefined, `${path}.appRunExecuted`, errors);
  requireBoolean(
    evidence.keyWindowReadyObserved,
    undefined,
    `${path}.keyWindowReadyObserved`,
    errors,
  );
  if (
    !isNonNegativeInteger(evidence.keyWindowRecheckAttemptCount) ||
    evidence.keyWindowRecheckAttemptCount > evidence.maxAttempts
  ) {
    errors.push(`${path}.keyWindowRecheckAttemptCount must be an integer from 0 to maxAttempts`);
  }
  if (
    !isNonNegativeInteger(evidence.keyWindowRecheckElapsedMs) ||
    evidence.keyWindowRecheckElapsedMs > KEY_WINDOW_RECHECK_MAX_MS + 1000
  ) {
    errors.push(`${path}.keyWindowRecheckElapsedMs must be within the bounded recheck allowance`);
  }
  requireBoolean(
    evidence.keyWindowRecheckBudgetExhausted,
    undefined,
    `${path}.keyWindowRecheckBudgetExhausted`,
    errors,
  );
  requireBoolean(
    evidence.keyWindowRecheckReady,
    undefined,
    `${path}.keyWindowRecheckReady`,
    errors,
  );
  if (evidence.appRunExecuted && !evidence.deadlineTimerScheduled) {
    errors.push(`${path}.deadlineTimerScheduled must be true when appRunExecuted is true`);
  }
  return true;
};

const validatePassedActivationEvidence = (evidence, hostSetup, path, errors) => {
  if (evidence === null) {
    errors.push(`${path} must be present for passed`);
    return;
  }
  if (!validateActivationEvidenceShape(evidence, path, errors)) {
    return;
  }
  requireString(evidence.activationPolicyAfter, "regular", `${path}.activationPolicyAfter`, errors);
  requireBoolean(evidence.windowOnScreen, true, `${path}.windowOnScreen`, errors);
  requireBoolean(evidence.windowAlphaOne, true, `${path}.windowAlphaOne`, errors);
  requireBoolean(evidence.budgetExhausted, false, `${path}.budgetExhausted`, errors);
  requireBoolean(evidence.activationFailed, false, `${path}.activationFailed`, errors);
  requireBoolean(
    evidence.timerMonitorScheduled,
    true,
    `${path}.timerMonitorScheduled`,
    errors,
  );
  requireBoolean(
    evidence.keyWindowReadyObserved,
    true,
    `${path}.keyWindowReadyObserved`,
    errors,
  );
  requireBoolean(
    evidence.keyWindowRecheckBudgetExhausted,
    false,
    `${path}.keyWindowRecheckBudgetExhausted`,
    errors,
  );
  requireBoolean(
    evidence.keyWindowRecheckReady,
    true,
    `${path}.keyWindowRecheckReady`,
    errors,
  );
  if (evidence.attemptCount < 1) {
    errors.push(`${path}.attemptCount must be at least 1 for passed`);
  }
  if (evidence.keyWindowRecheckAttemptCount < 1) {
    errors.push(`${path}.keyWindowRecheckAttemptCount must be at least 1 for passed`);
  }
  requireString(
    evidence.activationPolicyOriginal,
    hostSetup.activationPolicyOriginal,
    `${path}.activationPolicyOriginal`,
    errors,
  );
  requireString(
    evidence.activationPolicyAfter,
    hostSetup.activationPolicyAfter,
    `${path}.activationPolicyAfter`,
    errors,
  );
  requireBoolean(
    evidence.windowOnScreen,
    hostSetup.windowOnScreen,
    `${path}.windowOnScreen`,
    errors,
  );
  requireBoolean(
    evidence.windowAlphaOne,
    hostSetup.windowAlphaOne,
    `${path}.windowAlphaOne`,
    errors,
  );
  requireBoolean(
    evidence.budgetExhausted,
    hostSetup.activationBudgetExhausted,
    `${path}.budgetExhausted`,
    errors,
  );
  requireBoolean(
    evidence.activationFailed,
    hostSetup.activationFailed,
    `${path}.activationFailed`,
    errors,
  );
  requireBoolean(
    evidence.keyWindowReadyObserved,
    hostSetup.keyWindowReadyObserved,
    `${path}.keyWindowReadyObserved`,
    errors,
  );
  requireBoolean(
    evidence.keyWindowRecheckReady,
    hostSetup.keyWindowRecheckReady,
    `${path}.keyWindowRecheckReady`,
    errors,
  );
};

const validateSkippedActivationEvidence = (
  evidence,
  stage,
  cleanup,
  path,
  errors,
) => {
  const windowCreated = isRecord(cleanup) && cleanup.windowCreated === true;
  if (evidence === null) {
    if (stage === "window-session" && windowCreated) {
      errors.push(
        `${path} must be present for window-session skip after window creation`,
      );
    }
    return;
  }
  if (!validateActivationEvidenceShape(evidence, path, errors)) {
    return;
  }
  requireBoolean(evidence.activationFailed, false, `${path}.activationFailed`, errors);
  if (stage !== "window-session") {
    return;
  }
  if (windowCreated) {
    requireString(
      evidence.activationPolicyAfter,
      "regular",
      `${path}.activationPolicyAfter`,
      errors,
    );
    requireBoolean(evidence.windowOnScreen, true, `${path}.windowOnScreen`, errors);
    requireBoolean(evidence.windowAlphaOne, true, `${path}.windowAlphaOne`, errors);
    if (evidence.attemptCount < 1) {
      errors.push(`${path}.attemptCount must be at least 1 when a window was created`);
    }
    if (
      !evidence.budgetExhausted &&
      !evidence.keyWindowRecheckBudgetExhausted
    ) {
      errors.push(`${path} must report initial or pre-action budget exhaustion`);
    }
    requireBoolean(
      evidence.keyWindowReadyObserved,
      false,
      `${path}.keyWindowReadyObserved`,
      errors,
    );
    requireBoolean(
      evidence.keyWindowRecheckReady,
      false,
      `${path}.keyWindowRecheckReady`,
      errors,
    );
    if (evidence.budgetExhausted) {
      requireBoolean(
        evidence.timerMonitorScheduled,
        true,
        `${path}.timerMonitorScheduled`,
        errors,
      );
      requireBoolean(
        evidence.deadlineTimerScheduled,
        true,
        `${path}.deadlineTimerScheduled`,
        errors,
      );
      requireBoolean(
        evidence.appRunExecuted,
        true,
        `${path}.appRunExecuted`,
        errors,
      );
    }
    if (evidence.keyWindowRecheckBudgetExhausted) {
      if (evidence.keyWindowRecheckAttemptCount < 1) {
        errors.push(
          `${path}.keyWindowRecheckAttemptCount must be at least 1 when the pre-action recheck expires`,
        );
      }
    }
  } else {
    if (evidence.budgetExhausted) {
      errors.push(`${path}.budgetExhausted must be false when no window was created`);
    }
  }
};

const validateFailedActivationEvidence = (evidence, stage, path, errors) => {
  if (evidence === null) {
    return;
  }
  if (!validateActivationEvidenceShape(evidence, path, errors)) {
    return;
  }
  if (evidence.activationFailed) {
    if (stage !== "runtime") {
      errors.push(`${path}.activationFailed must be paired with failure stage "runtime"`);
    }
  } else if (stage === "runtime") {
    errors.push(`${path}.activationFailed must be true for activation-runtime failure evidence`);
  }
};

const validateRetainedHandles = (handles, expected, path, errors) => {
  if (!Array.isArray(handles)) {
    errors.push(`${path} must be an array`);
    return;
  }
  if (handles.length !== expected.length) {
    errors.push(`${path} must contain ${expected.length} entries`);
    return;
  }
  for (let index = 0; index < expected.length; index++) {
    const handle = handles[index];
    if (!exactKeys(handle, RETAINED_HANDLE_KEYS, `${path}[${index}]`, errors)) {
      continue;
    }
    requireString(handle.nodeId, expected[index].nodeId, `${path}[${index}].nodeId`, errors);
    requireBoolean(handle.retained, expected[index].retained, `${path}[${index}].retained`, errors);
  }
};

const validateAdapter = (adapter, errors) => {
  const path = "observation.adapter";
  if (!exactKeys(adapter, ADAPTER_KEYS, path, errors)) {
    return;
  }
  if (adapter.apiProbeCode !== 1) {
    errors.push(`${path}.apiProbeCode must be 1`);
  }
  if (!isNonEmptyString(adapter.apiProbeReason)) {
    errors.push(`${path}.apiProbeReason must be non-empty`);
  }
  requireBoolean(adapter.bridgeHandleCreated, true, `${path}.bridgeHandleCreated`, errors);
  validateRetainedHandles(
    adapter.retainedElementHandles,
    EXPECTED_RETAINED_HANDLES_BEFORE,
    `${path}.retainedElementHandles`,
    errors,
  );
  if (adapter.retainedElementCount !== 3) {
    errors.push(`${path}.retainedElementCount must be 3`);
  }
  for (const field of ["publish", "announce", "focus"]) {
    if (adapter[`${field}Status`] !== 0) {
      errors.push(`${path}.${field}Status must be 0`);
    }
    requireBoolean(adapter[`${field}Accepted`], true, `${path}.${field}Accepted`, errors);
  }
};

const validateTree = (tree, errors) => {
  const path = "observation.tree";
  if (!exactKeys(tree, TREE_KEYS, path, errors)) {
    return;
  }
  if (tree.revision !== 1) {
    errors.push(`${path}.revision must be 1`);
  }
  if (tree.nodeCount !== EXPECTED_TREE_NODES.length) {
    errors.push(`${path}.nodeCount must be ${EXPECTED_TREE_NODES.length}`);
  }
  if (!Array.isArray(tree.nodes)) {
    errors.push(`${path}.nodes must be an array`);
    return;
  }
  if (tree.nodes.length !== EXPECTED_TREE_NODES.length) {
    errors.push(`${path}.nodes must contain ${EXPECTED_TREE_NODES.length} entries`);
    return;
  }
  for (let index = 0; index < EXPECTED_TREE_NODES.length; index++) {
    const nodePath = `${path}.nodes[${index}]`;
    if (!exactKeys(tree.nodes[index], TREE_NODE_KEYS, nodePath, errors)) {
      continue;
    }
    requireEqual(tree.nodes[index], EXPECTED_TREE_NODES[index], nodePath, errors);
  }
};

const validateRequests = (requests, errors) => {
  const path = "observation.requests";
  if (!exactKeys(requests, REQUESTS_KEYS, path, errors)) {
    return;
  }
  requireEqual(requests, EXPECTED_REQUESTS, path, errors);
};

const validateRegistrations = (registrations, errors) => {
  const path = "observation.observer.registrations";
  if (!Array.isArray(registrations)) {
    errors.push(`${path} must be an array`);
    return;
  }
  if (registrations.length !== EXPECTED_REGISTRATIONS.length) {
    errors.push(`${path} must contain ${EXPECTED_REGISTRATIONS.length} entries`);
    return;
  }
  for (let index = 0; index < EXPECTED_REGISTRATIONS.length; index++) {
    const entryPath = `${path}[${index}]`;
    if (!exactKeys(registrations[index], REGISTRATION_KEYS, entryPath, errors)) {
      continue;
    }
    requireEqual(registrations[index], EXPECTED_REGISTRATIONS[index], entryPath, errors);
  }
};

const validateObserver = (observer, errors) => {
  const path = "observation.observer";
  if (!exactKeys(observer, OBSERVER_KEYS, path, errors)) {
    return;
  }
  requireString(observer.method, OBSERVER_METHOD, `${path}.method`, errors);
  requireString(observer.processRelation, OBSERVER_PROCESS_RELATION, `${path}.processRelation`, errors);
  requireBoolean(observer.observerTargetPidMatchesSelf, true, `${path}.observerTargetPidMatchesSelf`, errors);
  requireBoolean(observer.axIsProcessTrusted, undefined, `${path}.axIsProcessTrusted`, errors);
  requireBoolean(observer.observerCreated, true, `${path}.observerCreated`, errors);
  requireBoolean(observer.applicationElementCreated, true, `${path}.applicationElementCreated`, errors);
  requireBoolean(observer.runLoopSourceAdded, true, `${path}.runLoopSourceAdded`, errors);
  if (observer.pumpMaxMs !== OBSERVER_PUMP_MAX_MS) {
    errors.push(`${path}.pumpMaxMs must be ${OBSERVER_PUMP_MAX_MS}`);
  }
  if (observer.settleAfterRequiredMs !== OBSERVER_SETTLE_AFTER_REQUIRED_MS) {
    errors.push(`${path}.settleAfterRequiredMs must be ${OBSERVER_SETTLE_AFTER_REQUIRED_MS}`);
  }
  requireBoolean(observer.settleCompleted, true, `${path}.settleCompleted`, errors);
  requireBoolean(observer.pumpTimedOut, false, `${path}.pumpTimedOut`, errors);
  requireBoolean(observer.overflowed, false, `${path}.overflowed`, errors);
  validateRegistrations(observer.registrations, errors);
};

const validateElementQueries = (queries, expected, path, errors) => {
  if (!Array.isArray(queries)) {
    errors.push(`${path} must be an array`);
    return;
  }
  if (queries.length !== expected.length) {
    errors.push(`${path} must contain ${expected.length} entries`);
    return;
  }
  for (let index = 0; index < expected.length; index++) {
    const queryPath = `${path}[${index}]`;
    if (!exactKeys(queries[index], ELEMENT_QUERY_KEYS, queryPath, errors)) {
      continue;
    }
    requireEqual(queries[index], expected[index], queryPath, errors);
  }
};

const validatePayload = (payload, expected, path, errors) => {
  if (!exactKeys(payload, PAYLOAD_KEYS, path, errors)) {
    return;
  }
  requireEqual(payload, expected, path, errors);
  if (payload.priorityObserved === true) {
    const derived = Object.hasOwn(AX_PRIORITY_LEVEL_BY_VALUE, String(payload.priorityValue))
      ? AX_PRIORITY_LEVEL_BY_VALUE[String(payload.priorityValue)]
      : null;
    if (payload.priorityLevel !== derived) {
      errors.push(`${path}.priorityLevel must match priorityValue ${JSON.stringify(payload.priorityValue)}`);
    }
  }
};

const validateAffectedElement = (affectedElement, expected, path, errors) => {
  if (!exactKeys(affectedElement, AFFECTED_ELEMENT_KEYS, path, errors)) {
    return;
  }
  requireBoolean(
    affectedElement.pidMatchesObserverTarget,
    expected.pidMatchesObserverTarget,
    `${path}.pidMatchesObserverTarget`,
    errors,
  );
  validateElementQueries(affectedElement.elementQueries, expected.elementQueries, `${path}.elementQueries`, errors);
  for (const field of ["roleObserved", "role", "titleObserved", "title", "descriptionObserved", "description", "focusedObserved", "focused"]) {
    requireEqual(affectedElement[field], expected[field], `${path}.${field}`, errors);
  }
};

const validateCallbackErrors = (callbackErrors, path, errors) => {
  if (!Array.isArray(callbackErrors)) {
    errors.push(`${path} must be an array`);
    return 0;
  }
  for (let index = 0; index < callbackErrors.length; index++) {
    const entryPath = `${path}[${index}]`;
    if (!exactKeys(callbackErrors[index], CALLBACK_ERROR_KEYS, entryPath, errors)) {
      continue;
    }
    if (!isNonEmptyString(callbackErrors[index].operation)) {
      errors.push(`${entryPath}.operation must be non-empty`);
    }
    if (!Number.isInteger(callbackErrors[index].errorCode)) {
      errors.push(`${entryPath}.errorCode must be an integer`);
    }
    if (!isNonEmptyString(callbackErrors[index].errorName)) {
      errors.push(`${entryPath}.errorName must be non-empty`);
    }
  }
  return callbackErrors.length;
};

const validateEvent = (event, expected, path, errors) => {
  if (!exactKeys(event, EVENT_KEYS, path, errors)) {
    return;
  }
  if (event.callbackSequence !== expected.callbackSequence) {
    errors.push(`${path}.callbackSequence must be ${expected.callbackSequence}`);
  }
  requireString(event.notificationName, expected.notificationName, `${path}.notificationName`, errors);
  const correlationKeys =
    expected.correlation.request === "announce"
      ? ANNOUNCE_CORRELATION_KEYS
      : FOCUS_CORRELATION_KEYS;
  if (exactKeys(event.correlation, correlationKeys, `${path}.correlation`, errors)) {
    requireEqual(event.correlation, expected.correlation, `${path}.correlation`, errors);
  }
  validatePayload(event.payload, expected.payload, `${path}.payload`, errors);
  validateAffectedElement(event.affectedElement, expected.affectedElement, `${path}.affectedElement`, errors);
  const errorCount = validateCallbackErrors(event.callbackErrors, `${path}.callbackErrors`, errors);
  if (event.callbackErrorCount !== errorCount) {
    errors.push(`${path}.callbackErrorCount must equal callbackErrors.length (${errorCount})`);
  }
  if (errorCount !== expected.callbackErrorCount) {
    errors.push(`${path}.callbackErrorCount must be ${expected.callbackErrorCount}`);
  }
};

const validateDeliveredEvents = (deliveredEvents, errors) => {
  const path = "observation.deliveredEvents";
  if (!exactKeys(deliveredEvents, DELIVERED_EVENTS_KEYS, path, errors)) {
    return;
  }
  if (deliveredEvents.callbackCount !== EXPECTED_DELIVERED_EVENTS.callbackCount) {
    errors.push(`${path}.callbackCount must be ${EXPECTED_DELIVERED_EVENTS.callbackCount}`);
  }
  if (deliveredEvents.callbackErrorCount !== EXPECTED_DELIVERED_EVENTS.callbackErrorCount) {
    errors.push(`${path}.callbackErrorCount must be ${EXPECTED_DELIVERED_EVENTS.callbackErrorCount}`);
  }
  if (!Array.isArray(deliveredEvents.events)) {
    errors.push(`${path}.events must be an array`);
    return;
  }
  const expectedEvents = [EXPECTED_ANNOUNCE_EVENT, EXPECTED_FOCUS_EVENT];
  if (deliveredEvents.events.length !== expectedEvents.length) {
    errors.push(`${path}.events must contain exactly ${expectedEvents.length} entries`);
    return;
  }
  validateEvent(deliveredEvents.events[0], expectedEvents[0], `${path}.events[0]`, errors);
  validateEvent(deliveredEvents.events[1], expectedEvents[1], `${path}.events[1]`, errors);
  const nestedErrors = deliveredEvents.events.reduce(
    (count, event, index) =>
      count +
      (isRecord(event) && Array.isArray(event.callbackErrors)
        ? event.callbackErrors.length
        : 0),
    0,
  );
  if (deliveredEvents.callbackErrorCount !== nestedErrors) {
    errors.push(`${path}.callbackErrorCount must equal the sum of event callback error counts (${nestedErrors})`);
  }
};

const validateCleanup = (cleanup, path, errors, mode = "any") => {
  if (!exactKeys(cleanup, CLEANUP_KEYS, path, errors)) {
    return false;
  }
  requireBoolean(cleanup.adapterCreated, undefined, `${path}.adapterCreated`, errors);
  requireBoolean(cleanup.adapterDisposed, undefined, `${path}.adapterDisposed`, errors);
  requireBoolean(cleanup.bridgeDetachVerified, undefined, `${path}.bridgeDetachVerified`, errors);
  requireString(cleanup.bridgeDetachReason, undefined, `${path}.bridgeDetachReason`, errors);
  requireBoolean(cleanup.engineCreated, undefined, `${path}.engineCreated`, errors);
  requireBoolean(cleanup.engineDisposed, undefined, `${path}.engineDisposed`, errors);
  if (!isNonNegativeInteger(cleanup.retainedElementsBeforeDispose)) {
    errors.push(`${path}.retainedElementsBeforeDispose must be a non-negative integer`);
  }
  if (!isNonNegativeInteger(cleanup.retainedElementsAfterDispose)) {
    errors.push(`${path}.retainedElementsAfterDispose must be a non-negative integer`);
  }
  if (!Array.isArray(cleanup.retainedHandlesAfterDispose)) {
    errors.push(`${path}.retainedHandlesAfterDispose must be an array`);
  } else {
    for (let index = 0; index < cleanup.retainedHandlesAfterDispose.length; index++) {
      const handlePath = `${path}.retainedHandlesAfterDispose[${index}]`;
      const handle = cleanup.retainedHandlesAfterDispose[index];
      if (!exactKeys(handle, RETAINED_HANDLE_KEYS, handlePath, errors)) {
        continue;
      }
      if (!isNonEmptyString(handle.nodeId)) {
        errors.push(`${handlePath}.nodeId must be non-empty`);
      }
      requireBoolean(handle.retained, false, `${handlePath}.retained`, errors);
    }
  }
  requireBoolean(cleanup.observerCreated, undefined, `${path}.observerCreated`, errors);
  requireBoolean(cleanup.observerNotificationsRemoved, undefined, `${path}.observerNotificationsRemoved`, errors);
  requireBoolean(cleanup.runLoopSourceRemoved, undefined, `${path}.runLoopSourceRemoved`, errors);
  requireBoolean(cleanup.observerReleased, undefined, `${path}.observerReleased`, errors);
  requireBoolean(cleanup.windowCreated, undefined, `${path}.windowCreated`, errors);
  requireBoolean(cleanup.windowClosed, undefined, `${path}.windowClosed`, errors);
  requireBoolean(
    cleanup.activationPolicyRestored,
    true,
    `${path}.activationPolicyRestored`,
    errors,
  );
  requireBoolean(
    cleanup.activationMonitorInvalidated,
    true,
    `${path}.activationMonitorInvalidated`,
    errors,
  );

  const adapterCreated = cleanup.adapterCreated === true;
  const engineCreated = cleanup.engineCreated === true;
  const observerCreated = cleanup.observerCreated === true;
  const windowCreated = cleanup.windowCreated === true;

  if (cleanup.retainedElementsAfterDispose !== 0) {
    errors.push(`${path}.retainedElementsAfterDispose must be 0`);
  }
  if (adapterCreated) {
    requireBoolean(cleanup.adapterDisposed, true, `${path}.adapterDisposed`, errors);
    requireBoolean(cleanup.bridgeDetachVerified, true, `${path}.bridgeDetachVerified`, errors);
    requireString(cleanup.bridgeDetachReason, BRIDGE_DETACHED_REASON, `${path}.bridgeDetachReason`, errors);
  } else {
    requireBoolean(cleanup.adapterDisposed, false, `${path}.adapterDisposed`, errors);
    requireBoolean(cleanup.bridgeDetachVerified, false, `${path}.bridgeDetachVerified`, errors);
    requireString(cleanup.bridgeDetachReason, "", `${path}.bridgeDetachReason`, errors);
    if (cleanup.retainedElementsBeforeDispose !== 0) {
      errors.push(`${path}.retainedElementsBeforeDispose must be 0 when no adapter was created`);
    }
    if (Array.isArray(cleanup.retainedHandlesAfterDispose) &&
        cleanup.retainedHandlesAfterDispose.length !== 0) {
      errors.push(`${path}.retainedHandlesAfterDispose must be empty when no adapter was created`);
    }
  }
  requireBoolean(cleanup.engineDisposed, engineCreated, `${path}.engineDisposed`, errors);
  requireBoolean(cleanup.observerNotificationsRemoved, observerCreated, `${path}.observerNotificationsRemoved`, errors);
  requireBoolean(cleanup.runLoopSourceRemoved, observerCreated, `${path}.runLoopSourceRemoved`, errors);
  requireBoolean(cleanup.observerReleased, observerCreated, `${path}.observerReleased`, errors);
  requireBoolean(cleanup.windowClosed, windowCreated, `${path}.windowClosed`, errors);

  if (mode === "pass") {
    requireBoolean(cleanup.adapterCreated, true, `${path}.adapterCreated`, errors);
    requireBoolean(cleanup.engineCreated, true, `${path}.engineCreated`, errors);
    requireBoolean(cleanup.observerCreated, true, `${path}.observerCreated`, errors);
    requireBoolean(cleanup.windowCreated, true, `${path}.windowCreated`, errors);
    if (cleanup.retainedElementsBeforeDispose !== 3) {
      errors.push(`${path}.retainedElementsBeforeDispose must be 3`);
    }
    validateRetainedHandles(
      cleanup.retainedHandlesAfterDispose,
      EXPECTED_RETAINED_HANDLES_AFTER,
      `${path}.retainedHandlesAfterDispose`,
      errors,
    );
    requireEqual(cleanup, EXPECTED_PASS_CLEANUP, path, errors);
  }
  return errors.length === 0;
};

const validateObservation = (observation, errors) => {
  const path = "observation";
  if (!exactKeys(observation, OBSERVATION_KEYS, path, errors)) {
    return;
  }
  validateRuntime(observation.runtime, errors);
  validateHostSetup(observation.hostSetup, errors);
  validateAdapter(observation.adapter, errors);
  validateTree(observation.tree, errors);
  validateRequests(observation.requests, errors);
  validateObserver(observation.observer, errors);
  validateDeliveredEvents(observation.deliveredEvents, errors);
  validateCleanup(observation.cleanup, `${path}.cleanup`, errors, "pass");
};

const validateClaims = (claims, expected, errors) => {
  const path = "report.claims";
  if (!exactKeys(claims, Object.keys(expected), path, errors)) {
    return;
  }
  requireEqual(claims, expected, path, errors);
};

const validateChecksum = (report, observation, errors) => {
  if (report.checksumAlgorithm !== CHECKSUM_ALGORITHM) {
    errors.push(`report.checksumAlgorithm must be "${CHECKSUM_ALGORITHM}"`);
  }
  if (report.checksumScope !== CHECKSUM_SCOPE) {
    errors.push("report.checksumScope must match the canonical observation scope");
  }
  if (typeof report.checksum !== "string" || !SHA256_HEX.test(report.checksum)) {
    errors.push("report.checksum must be a lowercase 64-hex SHA-256 digest");
    return;
  }
  let computed = null;
  try {
    computed = observationChecksum(observation);
  } catch {
    errors.push("report.observation could not be canonicalized for checksum validation");
    return;
  }
  if (report.checksum !== computed) {
    errors.push(`report.checksum does not match the canonical observation (${computed})`);
  }
};

const STAGE_REASON_TOKENS = Object.freeze({
  platform: ["requires a macOS host runner", "platform="],
  tooling: ["toolchain", "compiler", "SDK", "binary is unavailable"],
  "appkit-init": ["AppKit", "NSApplication", "NSAccessibilityElement", "availability probe"],
  "window-session": ["GUI session", "WindowServer", "key window", "NSApplication"],
  "ax-permission": ["AXIsProcessTrusted", "AX API", "accessibility permission", "untrusted"],
  "observer-create": ["AXObserverCreate", "observer"],
  "observer-registration": ["AXObserverAddNotification", "register", "registration"],
  "delivered-events-unobserved": ["callback", "notification", "delivered", "observed"],
});

const validateSkipReasonConsistency = (stage, reasonDetail, platform, path, errors) => {
  if (!KNOWN_SKIP_STAGES.includes(stage)) {
    errors.push(`${path}.stage must be a known skip stage`);
    return;
  }
  const tokens = STAGE_REASON_TOKENS[stage];
  if (!tokens.some(token => reasonDetail.includes(token))) {
    errors.push(`${path}.reasonDetail does not match skip stage ${stage}`);
  }
  if (stage === "platform") {
    if (platform === "macos") {
      errors.push(`${path}.platform contradicts stage "platform": macOS host cannot be platform-skipped`);
    }
    if (!reasonDetail.includes(`platform=${platform}`)) {
      errors.push(`${path}.reasonDetail must state platform=${platform}`);
    }
  } else {
    if (platform !== "macos") {
      errors.push(`${path}.platform must be "macos" for stage ${stage}`);
    }
    if (reasonDetail.includes("requires a macOS host runner")) {
      errors.push(`${path}.reasonDetail contradicts macOS stage ${stage}`);
    }
  }
  if (reasonDetail.includes("FAIL:") || reasonDetail.includes("PASS:")) {
    errors.push(`${path}.reasonDetail must not claim failure or pass output`);
  }
  const contradictionPhrases = [
    "probe passed",
    "events were delivered",
    "callbacks received",
    "notifications received",
  ];
  if (contradictionPhrases.some(phrase => reasonDetail.toLowerCase().includes(phrase))) {
    errors.push(`${path}.reasonDetail is contradictory: skip reason claims delivered evidence`);
  }
};

export function validateMacosAccessibilityEventsRawReport(raw) {
  const errors = [];
  if (!exactKeys(raw, RAW_REPORT_KEYS, "raw", errors)) {
    return { valid: false, errors };
  }
  if (raw.schemaVersion !== REPORT_SCHEMA_VERSION) {
    errors.push(`raw.schemaVersion must be ${REPORT_SCHEMA_VERSION}`);
  }
  if (raw.kind !== RAW_REPORT_KIND) {
    errors.push(`raw.kind must be "${RAW_REPORT_KIND}"`);
  }
  if (!["passed", "skipped", "failed"].includes(raw.status)) {
    errors.push('raw.status must be "passed", "skipped", or "failed"');
    return { valid: false, errors };
  }
  if (raw.probeCode !== RAW_PROBE_CODES[raw.status]) {
    errors.push(`raw.probeCode must be ${RAW_PROBE_CODES[raw.status]} for status "${raw.status}"`);
  }
  if (!isNonEmptyString(raw.reason)) {
    errors.push("raw.reason must be non-empty");
  }
  if (raw.stage !== null && typeof raw.stage !== "string") {
    errors.push("raw.stage must be null or a string");
  }

  if (raw.status === "passed") {
    if (raw.stage !== null) {
      errors.push("raw.stage must be null for passed");
    }
    if (raw.reason.startsWith("SKIP:") || raw.reason.startsWith("FAIL:")) {
      errors.push("raw.reason for passed must not carry a SKIP or FAIL prefix");
    }
    if (raw.observation === null) {
      errors.push("raw.observation must be present for passed");
    } else {
      validateObservation(raw.observation, errors);
    }
    if (raw.observation !== null) {
      validatePassedActivationEvidence(
        raw.activationEvidence,
        raw.observation.hostSetup,
        "raw.activationEvidence",
        errors,
      );
    }
    if (raw.skipEvidence !== null) {
      errors.push("raw.skipEvidence must be null for passed");
    }
    if (raw.failureEvidence !== null) {
      errors.push("raw.failureEvidence must be null for passed");
    }
  } else if (raw.status === "skipped") {
    if (raw.observation !== null) {
      errors.push("raw.observation must be null for skipped");
    }
    if (raw.failureEvidence !== null) {
      errors.push("raw.failureEvidence must be null for skipped");
    }
    if (!raw.reason.startsWith("SKIP: ")) {
      errors.push('raw.reason must start with "SKIP: " for skipped');
    }
    if (!KNOWN_SKIP_STAGES.includes(raw.stage)) {
      errors.push('raw.stage must be a known skip stage for skipped');
    }
    if (raw.skipEvidence === null) {
      errors.push("raw.skipEvidence must be present for skipped");
    } else if (exactKeys(raw.skipEvidence, SKIP_EVIDENCE_KEYS, "raw.skipEvidence", errors)) {
      if (!isNonEmptyString(raw.skipEvidence.reasonDetail)) {
        errors.push("raw.skipEvidence.reasonDetail must be non-empty");
      } else {
        if (raw.skipEvidence.reasonDetail.startsWith("SKIP:")) {
          errors.push("raw.skipEvidence.reasonDetail must not repeat the SKIP prefix");
        }
        if (raw.reason !== `SKIP: ${raw.skipEvidence.reasonDetail}`) {
          errors.push("raw.reason must equal SKIP: plus raw.skipEvidence.reasonDetail");
        }
      }
      if (raw.skipEvidence.environmentUnavailable !== true) {
        errors.push("raw.skipEvidence.environmentUnavailable must be true");
      }
      const cleanup = raw.skipEvidence.cleanup;
      if (cleanup === null) {
        if (!SKIP_CLEANUP_NULL_STAGES.includes(raw.stage)) {
          errors.push(`raw.skipEvidence.cleanup must be recorded for skip stage ${raw.stage}`);
        }
      } else {
        validateCleanup(cleanup, "raw.skipEvidence.cleanup", errors, "skip");
      }
    }
    if (isNonEmptyString(raw.skipEvidence?.reasonDetail) && typeof raw.stage === "string") {
      // Platform is recorded separately in normalized reports; raw skip reasons
      // carry platform text so this check only guards the macOS-only probe stages.
      if (raw.stage !== "platform" && raw.skipEvidence.reasonDetail.includes("requires a macOS host runner")) {
        errors.push(`raw.skipEvidence.reasonDetail contradicts macOS probe stage ${raw.stage}`);
      }
    }
    validateSkippedActivationEvidence(
      raw.activationEvidence,
      raw.stage,
      raw.skipEvidence?.cleanup ?? null,
      "raw.activationEvidence",
      errors,
    );
  } else {
    if (raw.observation !== null) {
      errors.push("raw.observation must be null for failed");
    }
    if (raw.skipEvidence !== null) {
      errors.push("raw.skipEvidence must be null for failed");
    }
    if (!raw.reason.startsWith("FAIL: ")) {
      errors.push('raw.reason must start with "FAIL: " for failed');
    }
    if (!KNOWN_FAILURE_STAGES.includes(raw.stage)) {
      errors.push("raw.stage must be a known failure stage for failed");
    }
    if (raw.failureEvidence === null) {
      errors.push("raw.failureEvidence must be present for failed");
    } else if (exactKeys(raw.failureEvidence, FAILURE_EVIDENCE_KEYS, "raw.failureEvidence", errors)) {
      if (!isNonEmptyString(raw.failureEvidence.detail)) {
        errors.push("raw.failureEvidence.detail must be non-empty");
      }
      if (raw.failureEvidence.cleanup === null) {
        errors.push("raw.failureEvidence.cleanup must be recorded by the probe for failed");
      } else {
        validateCleanup(raw.failureEvidence.cleanup, "raw.failureEvidence.cleanup", errors, "fail");
      }
    }
    validateFailedActivationEvidence(
      raw.activationEvidence,
      raw.stage,
      "raw.activationEvidence",
      errors,
    );
  }
  return { valid: errors.length === 0, errors };
}

export function validateMacosAccessibilityEventsReport(report) {
  const errors = [];
  if (!exactKeys(report, REPORT_KEYS, "report", errors)) {
    return { valid: false, errors };
  }
  if (report.schemaVersion !== REPORT_SCHEMA_VERSION) {
    errors.push(`report.schemaVersion must be ${REPORT_SCHEMA_VERSION}`);
  }
  if (report.kind !== REPORT_KIND) {
    errors.push(`report.kind must be "${REPORT_KIND}"`);
  }
  if (!isNonEmptyString(report.platform)) {
    errors.push("report.platform must be a non-empty string");
  }
  if (!["passed", "skipped", "failed"].includes(report.status)) {
    errors.push('report.status must be "passed", "skipped", or "failed"');
    return { valid: false, errors };
  }
  if (!isValidDate(report.generatedAt)) {
    errors.push("report.generatedAt must be an ISO timestamp");
  }
  if (!isNonEmptyString(report.runId)) {
    errors.push("report.runId must be non-empty");
  }
  if (report.stage !== null && typeof report.stage !== "string") {
    errors.push("report.stage must be null or a string");
  }
  if (!isNonEmptyString(report.reason)) {
    errors.push("report.reason must be non-empty");
  }

  if (report.status === "passed") {
    if (report.platform !== "macos") {
      errors.push('report.platform must be "macos" for passed');
    }
    if (report.evidenceBoundary !== PASS_BOUNDARY) {
      errors.push(`report.evidenceBoundary must be "${PASS_BOUNDARY}" for passed`);
    }
    if (report.stage !== null) {
      errors.push("report.stage must be null for passed");
    }
    if (report.reason.startsWith("SKIP:") || report.reason.startsWith("FAIL:")) {
      errors.push("report.reason must not carry SKIP or FAIL prefixes for passed");
    }
    if (report.observation === null) {
      errors.push("report.observation must be present for passed");
    } else {
      const before = errors.length;
      validateObservation(report.observation, errors);
      if (errors.length === before) {
        validateChecksum(report, report.observation, errors);
      }
      validatePassedActivationEvidence(
        report.activationEvidence,
        report.observation.hostSetup,
        "report.activationEvidence",
        errors,
      );
    }
    if (report.skipEvidence !== null) {
      errors.push("report.skipEvidence must be null for passed");
    }
    if (report.failureEvidence !== null) {
      errors.push("report.failureEvidence must be null for passed");
    }
    validateClaims(report.claims, PASSED_CLAIMS, errors);
  } else if (report.status === "skipped") {
    if (report.evidenceBoundary !== SKIP_BOUNDARY) {
      errors.push(`report.evidenceBoundary must be "${SKIP_BOUNDARY}" for skipped`);
    }
    if (report.observation !== null) {
      errors.push("report.observation must be null for skipped; skip must never carry event fields");
    }
    if (report.checksumAlgorithm !== CHECKSUM_ALGORITHM) {
      errors.push(`report.checksumAlgorithm must be "${CHECKSUM_ALGORITHM}"`);
    }
    if (report.checksumScope !== CHECKSUM_SCOPE) {
      errors.push("report.checksumScope must match the canonical observation scope");
    }
    if (report.checksum !== null) {
      errors.push("report.checksum must be null for skipped");
    }
    if (report.failureEvidence !== null) {
      errors.push("report.failureEvidence must be null for skipped");
    }
    if (!KNOWN_SKIP_STAGES.includes(report.stage)) {
      errors.push("report.stage must be a known skip stage for skipped");
    }
    if (!report.reason.startsWith("SKIP: ")) {
      errors.push('report.reason must start with "SKIP: " for skipped');
    }
    if (report.skipEvidence === null) {
      errors.push("report.skipEvidence must be present for skipped");
    } else if (exactKeys(report.skipEvidence, SKIP_EVIDENCE_KEYS, "report.skipEvidence", errors)) {
      if (!isNonEmptyString(report.skipEvidence.reasonDetail)) {
        errors.push("report.skipEvidence.reasonDetail must be non-empty");
      } else {
        if (report.skipEvidence.reasonDetail.startsWith("SKIP:")) {
          errors.push("report.skipEvidence.reasonDetail must not repeat the SKIP prefix");
        }
        if (report.reason !== `SKIP: ${report.skipEvidence.reasonDetail}`) {
          errors.push("report.reason must equal SKIP: plus skipEvidence.reasonDetail");
        }
      }
      if (report.skipEvidence.environmentUnavailable !== true) {
        errors.push("report.skipEvidence.environmentUnavailable must be true");
      }
      if (isNonEmptyString(report.skipEvidence.reasonDetail) && typeof report.stage === "string") {
        validateSkipReasonConsistency(
          report.stage,
          report.skipEvidence.reasonDetail,
          report.platform,
          "report.skipEvidence",
          errors,
        );
      }
      const cleanup = report.skipEvidence.cleanup;
      if (cleanup === null) {
        if (!SKIP_CLEANUP_NULL_STAGES.includes(report.stage)) {
          errors.push(`report.skipEvidence.cleanup must be recorded for skip stage ${report.stage}`);
        }
      } else {
        validateCleanup(cleanup, "report.skipEvidence.cleanup", errors, "skip");
      }
    }
    validateSkippedActivationEvidence(
      report.activationEvidence,
      report.stage,
      report.skipEvidence?.cleanup ?? null,
      "report.activationEvidence",
      errors,
    );
    validateClaims(report.claims, ALL_FALSE_CLAIMS, errors);
  } else {
    if (report.evidenceBoundary !== null) {
      errors.push("report.evidenceBoundary must be null for failed");
    }
    if (report.observation !== null) {
      errors.push("report.observation must be null for failed");
    }
    if (report.checksumAlgorithm !== CHECKSUM_ALGORITHM) {
      errors.push(`report.checksumAlgorithm must be "${CHECKSUM_ALGORITHM}"`);
    }
    if (report.checksumScope !== CHECKSUM_SCOPE) {
      errors.push("report.checksumScope must match the canonical observation scope");
    }
    if (report.checksum !== null) {
      errors.push("report.checksum must be null for failed");
    }
    if (report.skipEvidence !== null) {
      errors.push("report.skipEvidence must be null for failed");
    }
    if (!KNOWN_FAILURE_STAGES.includes(report.stage)) {
      errors.push("report.stage must be a known failure stage for failed");
    }
    if (report.reason.startsWith("SKIP:")) {
      errors.push("report.reason must not be a SKIP reason for failed");
    }
    if (report.failureEvidence === null) {
      errors.push("report.failureEvidence must be present for failed");
    } else if (exactKeys(report.failureEvidence, FAILURE_EVIDENCE_KEYS, "report.failureEvidence", errors)) {
      if (!isNonEmptyString(report.failureEvidence.detail)) {
        errors.push("report.failureEvidence.detail must be non-empty");
      }
      const cleanup = report.failureEvidence.cleanup;
      if (cleanup === null) {
        if (!["execution", "output", "validation"].includes(report.stage)) {
          errors.push(`report.failureEvidence.cleanup must be recorded for failure stage ${report.stage}`);
        }
      } else {
        validateCleanup(cleanup, "report.failureEvidence.cleanup", errors, "fail");
      }
    }
    validateFailedActivationEvidence(
      report.activationEvidence,
      report.stage,
      "report.activationEvidence",
      errors,
    );
    validateClaims(report.claims, ALL_FALSE_CLAIMS, errors);
  }
  return { valid: errors.length === 0, errors };
}

export function validateMacosAccessibilityEventsSummary(summary) {
  const errors = [];
  if (!exactKeys(summary, SUMMARY_KEYS, "summary", errors)) {
    return { valid: false, errors };
  }
  if (summary.schemaVersion !== REPORT_SCHEMA_VERSION) {
    errors.push(`summary.schemaVersion must be ${REPORT_SCHEMA_VERSION}`);
  }
  if (summary.kind !== SUMMARY_KIND) {
    errors.push(`summary.kind must be "${SUMMARY_KIND}"`);
  }
  if (!isNonEmptyString(summary.platform)) {
    errors.push("summary.platform must be non-empty");
  }
  if (!["passed", "skipped", "failed"].includes(summary.status)) {
    errors.push('summary.status must be "passed", "skipped", or "failed"');
    return { valid: false, errors };
  }
  if (!isValidDate(summary.generatedAt)) {
    errors.push("summary.generatedAt must be an ISO timestamp");
  }
  if (![1, REQUIRED_RUNS].includes(summary.runs)) {
    errors.push(`summary.runs must be 1 or ${REQUIRED_RUNS}`);
  }
  if (summary.report !== "report.json") {
    errors.push('summary.report must be "report.json"');
  }
  if (summary.runs === REQUIRED_RUNS) {
    if (summary.repeatReport !== "repeat-report.json") {
      errors.push('summary.repeatReport must be "repeat-report.json"');
    }
    if (!equalJson(summary.logs, ["run-1.log", "run-2.log"])) {
      errors.push('summary.logs must be ["run-1.log", "run-2.log"]');
    }
  } else {
    if (summary.repeatReport !== null) {
      errors.push("summary.repeatReport must be null for a single run");
    }
    if (!equalJson(summary.logs, ["run-1.log"])) {
      errors.push('summary.logs must be ["run-1.log"] for a single run');
    }
  }
  if (summary.checksumAlgorithm !== CHECKSUM_ALGORITHM) {
    errors.push(`summary.checksumAlgorithm must be "${CHECKSUM_ALGORITHM}"`);
  }
  const checksumValid = value =>
    value === null || (typeof value === "string" && SHA256_HEX.test(value));
  if (!checksumValid(summary.checksum)) {
    errors.push("summary.checksum must be null or a lowercase 64-hex SHA-256 digest");
  }
  if (!checksumValid(summary.repeatChecksum)) {
    errors.push("summary.repeatChecksum must be null or a lowercase 64-hex SHA-256 digest");
  }
  requireBoolean(summary.repeatStable, undefined, "summary.repeatStable", errors);
  if (summary.repeatMismatch !== null && typeof summary.repeatMismatch !== "string") {
    errors.push("summary.repeatMismatch must be null or a string");
  }
  if (summary.repeatStable === true && summary.repeatMismatch !== null) {
    errors.push("summary.repeatMismatch must be null when repeatStable is true");
  }
  if (summary.repeatStable === false && !isNonEmptyString(summary.repeatMismatch)) {
    errors.push("summary.repeatMismatch must describe the mismatch when repeatStable is false");
  }
  if (!isNonEmptyString(summary.reason)) {
    errors.push("summary.reason must be non-empty");
  }

  if (summary.status === "passed") {
    if (summary.evidenceBoundary !== PASS_BOUNDARY) {
      errors.push(`summary.evidenceBoundary must be "${PASS_BOUNDARY}" for passed`);
    }
    if (summary.exitCode !== 0) {
      errors.push("summary.exitCode must be 0 for passed");
    }
    if (summary.runs !== REQUIRED_RUNS) {
      errors.push(`summary.runs must be ${REQUIRED_RUNS} for passed evidence`);
    }
    if (summary.repeatStable !== true) {
      errors.push("summary.repeatStable must be true for passed");
    }
    if (typeof summary.checksum !== "string" ||
        typeof summary.repeatChecksum !== "string" ||
        summary.checksum !== summary.repeatChecksum) {
      errors.push("summary.checksum and summary.repeatChecksum must be equal SHA-256 digests for passed");
    }
    if (summary.reason.startsWith("SKIP:")) {
      errors.push("summary.reason for passed must not be a SKIP reason");
    }
  } else if (summary.status === "skipped") {
    if (summary.evidenceBoundary !== SKIP_BOUNDARY) {
      errors.push(`summary.evidenceBoundary must be "${SKIP_BOUNDARY}" for skipped`);
    }
    if (summary.exitCode !== 0) {
      errors.push("summary.exitCode must be 0 for skipped");
    }
    if (summary.runs !== REQUIRED_RUNS) {
      errors.push(`summary.runs must be ${REQUIRED_RUNS} for skipped evidence`);
    }
    if (summary.repeatStable !== true) {
      errors.push("summary.repeatStable must be true for skipped");
    }
    if (summary.checksum !== null || summary.repeatChecksum !== null) {
      errors.push("summary checksums must be null for skipped");
    }
    if (!summary.reason.startsWith("SKIP: ")) {
      errors.push('summary.reason must start with "SKIP: " for skipped');
    }
  } else {
    if (summary.evidenceBoundary !== null) {
      errors.push("summary.evidenceBoundary must be null for failed");
    }
    if (summary.exitCode !== 1) {
      errors.push("summary.exitCode must be 1 for failed");
    }
    if (summary.reason.startsWith("SKIP:")) {
      errors.push("summary.reason must not be a SKIP reason for failed");
    }
  }
  return { valid: errors.length === 0, errors };
}

export function compareMacosAccessibilityEventsReports(first, second) {
  const errors = [];
  const firstValidation = validateMacosAccessibilityEventsReport(first);
  const secondValidation = validateMacosAccessibilityEventsReport(second);
  if (!firstValidation.valid) {
    errors.push(`first report invalid: ${firstValidation.errors.join("; ")}`);
  }
  if (!secondValidation.valid) {
    errors.push(`second report invalid: ${secondValidation.errors.join("; ")}`);
  }
  if (!firstValidation.valid || !secondValidation.valid) {
    return {
      status: "failed",
      repeatStable: false,
      repeatMismatch: errors.join(" | "),
      errors,
      valid: false,
    };
  }
  if (first.status !== second.status) {
    const mismatch = `cross-run status mismatch: ${first.status} vs ${second.status}`;
    errors.push(mismatch);
    return {
      status: "failed",
      repeatStable: false,
      repeatMismatch: mismatch,
      errors,
      valid: false,
    };
  }
  if (first.status === "passed") {
    if (first.checksum === null || second.checksum === null || first.checksum !== second.checksum) {
      const mismatch = `delivered-event checksum mismatch: ${first.checksum ?? "null"} vs ${second.checksum ?? "null"}`;
      errors.push(mismatch);
      return {
        status: "failed",
        repeatStable: false,
        repeatMismatch: mismatch,
        errors,
        valid: false,
      };
    }
    const sameObservation =
      canonicalJson(canonicalObservation(first.observation)) ===
      canonicalJson(canonicalObservation(second.observation));
    const sameActivation =
      canonicalJson(canonicalActivationFacts(first.activationEvidence)) ===
      canonicalJson(canonicalActivationFacts(second.activationEvidence));
    if (!sameObservation || !sameActivation) {
      const mismatch = "canonical normalized observations differ across repeating runs";
      errors.push(mismatch);
      return {
        status: "failed",
        repeatStable: false,
        repeatMismatch: mismatch,
        errors,
        valid: false,
      };
    }
    return {
      status: "passed",
      repeatStable: true,
      repeatMismatch: null,
      errors: [],
      valid: true,
    };
  }
  if (first.status === "skipped") {
    const mismatches = [];
    if (first.stage !== second.stage) {
      mismatches.push(`skip stage mismatch: ${first.stage} vs ${second.stage}`);
    }
    if (first.reason !== second.reason) {
      mismatches.push(`skip reason mismatch: ${first.reason} vs ${second.reason}`);
    }
    const firstFacts = canonicalSkipFacts(first.skipEvidence);
    const secondFacts = canonicalSkipFacts(second.skipEvidence);
    if (!equalJson(firstFacts, secondFacts)) {
      mismatches.push("skip evidence/cleanup facts differ across repeating runs");
    }
    if (
      !equalJson(
        canonicalActivationFacts(first.activationEvidence),
        canonicalActivationFacts(second.activationEvidence),
      )
    ) {
      mismatches.push("activation evidence facts differ across repeating runs");
    }
    if (mismatches.length > 0) {
      const mismatch = mismatches.join(" | ");
      return {
        status: "failed",
        repeatStable: false,
        repeatMismatch: mismatch,
        errors: [mismatch],
        valid: false,
      };
    }
    return {
      status: "skipped",
      repeatStable: true,
      repeatMismatch: null,
      errors: [],
      valid: true,
    };
  }
  const sameFailureFacts = equalJson(
    canonicalFailureFacts(first.failureEvidence),
    canonicalFailureFacts(second.failureEvidence),
  );
  const sameActivationFacts = equalJson(
    canonicalActivationFacts(first.activationEvidence),
    canonicalActivationFacts(second.activationEvidence),
  );
  if (!sameFailureFacts || !sameActivationFacts) {
    const mismatch = "failure evidence differs across repeating failed runs";
    return {
      status: "failed",
      repeatStable: false,
      repeatMismatch: mismatch,
      errors: [mismatch],
      valid: false,
    };
  }
  return {
    status: "failed",
    repeatStable: true,
    repeatMismatch: null,
    errors: [],
    valid: true,
  };
}

export function validateMacosAccessibilityEventsReportPair(report, repeat) {
  const comparison = compareMacosAccessibilityEventsReports(report, repeat);
  return {
    valid: comparison.valid,
    status: comparison.status,
    repeatStable: comparison.repeatStable,
    repeatMismatch: comparison.repeatMismatch,
    exitCode: comparison.status === "failed" ? 1 : 0,
    errors: comparison.errors,
  };
}

function readJson(file) {
  try {
    const text = readFileSync(file, "utf8");
    return { value: JSON.parse(text), error: null };
  } catch (error) {
    return { value: null, error: error.message };
  }
}

function parseArgs(argv) {
  const options = { report: null, repeat: null, summary: null };
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === "--repeat" || arg === "--summary") {
      const value = argv[index + 1];
      if (value === undefined) {
        return { error: `${arg} requires a path argument` };
      }
      if (arg === "--repeat") {
        options.repeat = value;
      } else {
        options.summary = value;
      }
      index += 1;
    } else if (arg.startsWith("--")) {
      return { error: `unknown option ${arg}` };
    } else if (options.report === null) {
      options.report = arg;
    } else {
      return { error: `unexpected extra argument ${arg}` };
    }
  }
  if (options.report === null) {
    return { error: "usage: validate-report.mjs report.json [--repeat repeat-report.json] [--summary summary.json]" };
  }
  return { options, error: null };
}

function runCli(argv) {
  const parsedArgs = parseArgs(argv);
  if (parsedArgs.error) {
    process.stderr.write(`FAIL: ${parsedArgs.error}\n`);
    return 1;
  }
  const { report: reportPath, repeat: repeatPath, summary: summaryPath } =
    parsedArgs.options;
  const reportRead = readJson(reportPath);
  if (reportRead.error) {
    process.stderr.write(`FAIL: report JSON could not be read: ${reportRead.error}\n`);
    return 1;
  }
  const reportValidation = validateMacosAccessibilityEventsReport(reportRead.value);
  if (!reportValidation.valid) {
    process.stderr.write(
      `FAIL: normalized report ${reportPath} failed strict validation: ${reportValidation.errors.join("; ")}\n`,
    );
    return 1;
  }

  if (repeatPath === null) {
    if (reportRead.value.status === "passed") {
      process.stdout.write(
        `PASSED: ${REPORT_KIND} checksum=${reportRead.value.checksum}\n`,
      );
      return 0;
    }
    if (reportRead.value.status === "skipped") {
      process.stdout.write(`SKIPPED: ${reportRead.value.reason}\n`);
      return 0;
    }
    process.stderr.write(`FAIL: ${reportRead.value.failureEvidence.detail}\n`);
    return 1;
  }

  const repeatRead = readJson(repeatPath);
  if (repeatRead.error) {
    process.stderr.write(`FAIL: repeat report JSON could not be read: ${repeatRead.error}\n`);
    return 1;
  }
  const pair = validateMacosAccessibilityEventsReportPair(
    reportRead.value,
    repeatRead.value,
  );

  if (summaryPath !== null) {
    const summaryRead = readJson(summaryPath);
    if (summaryRead.error) {
      process.stderr.write(`FAIL: summary JSON could not be read: ${summaryRead.error}\n`);
      return 1;
    }
    const summaryValidation = validateMacosAccessibilityEventsSummary(summaryRead.value);
    if (!summaryValidation.valid) {
      process.stderr.write(
        `FAIL: summary ${summaryPath} failed strict validation: ${summaryValidation.errors.join("; ")}\n`,
      );
      return 1;
    }
    if (summaryRead.value.status !== pair.status) {
      process.stderr.write(
        `FAIL: summary status ${summaryRead.value.status} does not match pair validation status ${pair.status}\n`,
      );
      return 1;
    }
    if (pair.status === "passed" &&
        summaryRead.value.checksum !== reportRead.value.checksum) {
      process.stderr.write("FAIL: summary checksum does not match the report checksum\n");
      return 1;
    }
    if (pair.status === "skipped" &&
        summaryRead.value.reason !== reportRead.value.reason) {
      process.stderr.write("FAIL: summary skip reason does not match the report skip reason\n");
      return 1;
    }
  }

  if (pair.status === "passed") {
    process.stdout.write(
      `PASSED: repeat-stable delivered events checksum=${reportRead.value.checksum}\n`,
    );
    return 0;
  }
  if (pair.status === "skipped") {
    process.stdout.write(`SKIPPED: repeat-stable ${reportRead.value.reason}\n`);
    return 0;
  }
  const detail = [
    ...pair.errors,
    ...(reportRead.value.status === "failed"
      ? [reportRead.value.failureEvidence.detail]
      : []),
  ].filter(Boolean);
  process.stderr.write(
    `FAIL: report pair did not establish delivered-event evidence: ${detail.join("; ")}\n`,
  );
  return 1;
}

const invokedPath = process.argv[1] ?? "";
if (invokedPath.endsWith("validate-report.mjs")) {
  process.exitCode = runCli(process.argv.slice(2));
}
