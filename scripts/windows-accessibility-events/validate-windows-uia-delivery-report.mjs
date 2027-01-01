#!/usr/bin/env node

import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  AUTOMATION_FOCUS_CHANGED_EVENT_ID,
  AUTOMATION_PROPERTY_CHANGED_EVENT_ID,
  CALLBACK_KEYS_BY_CHANNEL,
  CLEAR_CLAIMS,
  CLIENT_EXECUTABLE_NAME,
  CLIENT_RESULT_KIND,
  EVIDENCE_BOUNDARY,
  ENVIRONMENT_KEYS,
  EPHEMERAL_KEYS,
  EXPECTED_FOCUS_CHANGED_PAYLOAD,
  EXPECTED_FOCUS_STATE_PAYLOAD,
  EXPECTED_NOTIFICATION_PAYLOAD,
  EXPECTED_PAYLOADS,
  FOCUS_CHANGED_CHANNEL,
  FOCUS_STATE_PROPERTY_CHANNEL,
  HOST_EXECUTABLE_NAME,
  HOST_RESULT_KIND,
  NOTIFICATION_CHANNEL,
  OBSERVATION_KEYS,
  PASSED_CLAIM_FLAGS,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  SKIP_BOUNDARY,
  UNRELATED_FOCUS_CHANGED_CALLBACK_KEYS,
  UNRELATED_FOCUS_CLASSIFICATION,
  canonicalCallbackJson,
  canonicalJson,
  normalizedReportBytes,
} from "./windows-uia-delivery-report-schema.mjs";

const PASS_HOST_REASON =
  "host attached the bounded provider root to the hidden HWND, waited for separate-client handler registration, raised Sun adapter notification and provider automation focus/focus-state events, and observed clean provider cleanup; OS keyboard focus is not observed";
const PASS_CLIENT_REASON =
  "separate UIA client received one Sun adapter notification callback and focus/focus-state callback(s) with expected sender identity; no screen reader, inspector, OS keyboard focus, or physical desktop L3 observation claimed";
const FOCUS_SUCCESS_REASON =
  "validated focus raised provider automation focus-changed plus HasKeyboardFocus false-to-true notifications for the Sun node; OS keyboard focus is not observed";
const NO_HWND_FOCUS_REASON =
  "focus request was validated, but this bounded UIA provider has no attached host HWND and does not fabricate OS keyboard focus";
const HEX64 = /^0x[0-9A-Fa-f]{16}$/;
const DECIMAL64 = /^(?:0|[1-9]\d*)$/;
const SKIP_RANK = ["environment-unavailable"];

const isRecord = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isNonEmptyString = value =>
  typeof value === "string" && value.trim().length > 0;
const isInteger = value => Number.isInteger(value);
const isNonNegativeInteger = value => Number.isInteger(value) && value >= 0;
const isPositiveInteger = value => Number.isInteger(value) && value > 0;
const isStringArray = value =>
  Array.isArray(value) && value.every(item => typeof item === "string");
const validHrOrNull = value =>
  value === null || (typeof value === "string" && value.length > 0);

function exactKeys(value, keys, path, errors) {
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
}

function expect(condition, path, message, errors) {
  if (!condition) {
    errors.push(`${path}: ${message}`);
  }
}

function expectEqual(value, expected, path, errors) {
  if (canonicalJson(value) !== canonicalJson(expected)) {
    errors.push(
      `${path} must be ${JSON.stringify(expected)}, observed ${JSON.stringify(value)}`,
    );
  }
}

function parseHex64(value) {
  if (typeof value !== "string" || !HEX64.test(value)) {
    return null;
  }
  const parsed = BigInt(`0x${value.slice(2)}`);
  return parsed <= 0xffffffffffffffffn ? parsed : null;
}

function parseDecimal64(value) {
  if (typeof value !== "string" || !DECIMAL64.test(value)) {
    return null;
  }
  const parsed = BigInt(value);
  return parsed <= 0xffffffffffffffffn ? parsed : null;
}

function validateCallbackObject(callback, path, errors) {
  if (!isRecord(callback)) {
    errors.push(`${path} must be a callback object`);
    return false;
  }
  const keys = CALLBACK_KEYS_BY_CHANNEL[callback.channel];
  if (!keys) {
    errors.push(`${path}.channel is not a known UIA callback channel`);
    return false;
  }
  if (!exactKeys(callback, keys, path, errors)) {
    return false;
  }
  if (callback.callbackHr !== "S_OK" || callback.senderAutomationIdHr !== "S_OK" ||
      callback.senderNameHr !== "S_OK") {
    errors.push(`${path} callback HRESULT fields must all be S_OK`);
  }
  const expectedByChannel = {
    [NOTIFICATION_CHANNEL]: EXPECTED_NOTIFICATION_PAYLOAD,
    [FOCUS_CHANGED_CHANNEL]: EXPECTED_FOCUS_CHANGED_PAYLOAD,
    [FOCUS_STATE_PROPERTY_CHANNEL]: EXPECTED_FOCUS_STATE_PAYLOAD,
  };
  const expected = expectedByChannel[callback.channel];
  for (const key of keys) {
    expectEqual(callback[key], expected[key], `${path}.${key}`, errors);
  }
  if (callback.channel === NOTIFICATION_CHANNEL &&
      callback.eventId !== 20035) {
    errors.push(`${path}.eventId must be 20035`);
  }
  if (callback.channel === FOCUS_CHANGED_CHANNEL &&
      callback.eventId !== AUTOMATION_FOCUS_CHANGED_EVENT_ID) {
    errors.push(`${path}.eventId must be 20005`);
  }
  if (callback.channel === FOCUS_STATE_PROPERTY_CHANNEL &&
      callback.eventId !== AUTOMATION_PROPERTY_CHANGED_EVENT_ID) {
    errors.push(`${path}.eventId must be 20004 and propertyId 30008`);
  }
  return true;
}

export function parseCallbackLines(content) {
  const parsed = { callbacks: [], errors: [] };
  if (typeof content !== "string") {
    parsed.errors.push("callback content must be a string");
    return parsed;
  }
  if (content.length === 0) {
    return parsed;
  }
  if (!content.endsWith("\n")) {
    parsed.errors.push("callback JSONL must end with a newline");
  }
  if (content.includes("\r")) {
    parsed.errors.push("callback JSONL must use LF line endings");
  }
  const rawLines = content.split("\n");
  if (rawLines.length > 0 && rawLines[rawLines.length - 1] === "") {
    rawLines.pop();
  }
  const seenCanonical = new Set();
  for (let index = 0; index < rawLines.length; index += 1) {
    const line = rawLines[index].replace(/\r$/, "");
    if (line.trim().length === 0) {
      parsed.errors.push(`callback JSONL line ${index + 1} is blank`);
      continue;
    }
    let callback;
    try {
      callback = JSON.parse(line);
    } catch {
      parsed.errors.push(`callback JSONL line ${index + 1} is malformed JSON`);
      continue;
    }
    const before = parsed.errors.length;
    validateCallbackObject(callback, `callbacks.line${index + 1}`, parsed.errors);
    if (parsed.errors.length !== before) {
      continue;
    }
    let canonical;
    try {
      canonical = canonicalCallbackJson(callback);
    } catch (error) {
      parsed.errors.push(`callback JSONL line ${index + 1}: ${error.message}`);
      continue;
    }
    if (seenCanonical.has(canonical)) {
      parsed.errors.push(
        `callback JSONL line ${index + 1} duplicates an earlier canonical callback`,
      );
      continue;
    }
    seenCanonical.add(canonical);
    parsed.callbacks.push(callback);
  }
  return parsed;
}

export const parseCallbackJsonl = parseCallbackLines;

function validateCallbackSet(callbacks, path, errors) {
  if (!Array.isArray(callbacks)) {
    errors.push(`${path} must be an array`);
    return { counts: { notification: 0, focusChanged: 0, focusStateProperty: 0 } };
  }
  const counts = { notification: 0, focusChanged: 0, focusStateProperty: 0 };
  const canonicalSeen = new Set();
  callbacks.forEach((callback, index) => {
    const itemPath = `${path}[${index}]`;
    validateCallbackObject(callback, itemPath, errors);
    if (!isRecord(callback)) {
      return;
    }
    if (Object.hasOwn(counts, callback.channel)) {
      counts[callback.channel] += 1;
      if (counts[callback.channel] > 1) {
        errors.push(
          `${itemPath}: duplicate callback for channel ${callback.channel}`,
        );
      }
    }
    try {
      const canonical = canonicalCallbackJson(callback);
      if (canonicalSeen.has(canonical)) {
        errors.push(`${itemPath} duplicates an earlier callback line`);
      }
      canonicalSeen.add(canonical);
    } catch (error) {
      errors.push(`${itemPath}: ${error.message}`);
    }
  });
  return { counts };
}

function validateUnrelatedFocusChangedCallbacks(callbacks, path, errors) {
  if (!Array.isArray(callbacks)) {
    errors.push(`${path} must be an array`);
    return;
  }
  callbacks.forEach((callback, index) => {
    const itemPath = `${path}[${index}]`;
    if (!exactKeys(callback, UNRELATED_FOCUS_CHANGED_CALLBACK_KEYS, itemPath, errors)) {
      return;
    }
    expect(callback.classification === UNRELATED_FOCUS_CLASSIFICATION,
      `${itemPath}.classification`, `must be ${UNRELATED_FOCUS_CLASSIFICATION}`, errors);
    expect(callback.eventId === AUTOMATION_FOCUS_CHANGED_EVENT_ID,
      `${itemPath}.eventId`, `must be ${AUTOMATION_FOCUS_CHANGED_EVENT_ID}`, errors);
    expect(callback.callbackApi === EXPECTED_FOCUS_CHANGED_PAYLOAD.callbackApi,
      `${itemPath}.callbackApi`, "must identify the public focus callback API", errors);
    expect(callback.registrationApi === EXPECTED_FOCUS_CHANGED_PAYLOAD.registrationApi,
      `${itemPath}.registrationApi`, "must identify the public focus registration API", errors);
    expect(callback.callbackHr === "S_OK",
      `${itemPath}.callbackHr`, "must record the handler return HRESULT S_OK", errors);
    for (const key of ["senderAutomationId", "senderName"]) {
      expect(callback[key] === null || typeof callback[key] === "string",
        `${itemPath}.${key}`, "must be string or null", errors);
    }
    for (const key of ["senderAutomationIdHr", "senderNameHr"]) {
      expect(typeof callback[key] === "string" && callback[key].length > 0,
        `${itemPath}.${key}`, "must be a non-empty HRESULT string", errors);
    }
    const isSunFocusTarget =
      callback.senderAutomationId === EXPECTED_FOCUS_CHANGED_PAYLOAD.senderAutomationId &&
      callback.senderName === EXPECTED_FOCUS_CHANGED_PAYLOAD.senderName;
    expect(isSunFocusTarget === false,
      `${itemPath}.sender`, "must not classify the Sun focus target as unrelated", errors);
  });
}

const HOST_RESULT_KEYS = [
  "schemaVersion", "kind", "runId", "platform", "hostExecutableName",
  "hostProcessId", "hostStatus", "stage", "reason", "hostHwndHex",
  "hostHwndDecimal", "windowCreated", "windowClassName", "windowShown",
  "windowVisible", "windowPresented", "wmGetObjectObserved",
  "providerReturnResultHex", "providerReturnResultDecimal",
  "providerBoundary", "actions", "cleanup",
];
const PROVIDER_BOUNDARY_KEYS = [
  "attachCalled", "publishCode", "rootHostRawBeforeAttachHr",
  "rootHostRawBeforeAttachNull", "rootHostRawAfterAttachHr",
  "rootHostRawAfterAttachNonNull", "childHostRawElementProviderHr",
  "childHostRawElementProviderNull", "attachHwndCode", "attachHwndReason",
];
const HOST_ACTION_KEYS = [
  "registrationMarkerObserved", "registrationMarkerContent",
  "hostActionsAfterRegistration", "engineAnnouncementCode",
  "nativeAnnounceCode", "announcementReason", "engineFocusCode",
  "nativeFocusCode", "focusReason", "announcementsQueuedDelta",
  "focusRequestsQueuedDelta", "actionRequestsQueuedDelta",
  "treeRevisionBefore", "treeRevisionAfter", "liveNodeCountBefore",
  "liveNodeCountAfter", "treeFingerprintBeforeHex",
  "treeFingerprintAfterHex", "treeUnchanged", "targetNodeIdentity",
  "targetEnabled", "targetKeyboardFocusable", "targetEnabledHr",
  "targetKeyboardFocusableHr", "hasKeyboardFocusBefore",
  "hasKeyboardFocusBeforeHr", "hasKeyboardFocusAfter",
  "hasKeyboardFocusAfterHr", "focusStateProviderRaised",
  "clientResultObserved",
];
const HOST_CLEANUP_KEYS = [
  "uiaDisconnectProviderCalled", "uiaDisconnectProviderBeforeDestroy",
  "uiaDisconnectProviderHr", "providerReleaseWaitTimedOut",
  "totalRefCountBeforeOwnerRelease", "wmDestroyDetachObserved",
  "wmDestroyDetachResultHex", "windowDestroyed", "bridgeDisposed",
  "rootProviderOwnerReleaseRemaining", "engineDisposed",
  "windowClassUnregistered", "comUninitialized", "cleanupComplete",
  "cleanupErrors",
];

export function validateHostResult(result) {
  const errors = [];
  if (!exactKeys(result, HOST_RESULT_KEYS, "hostResult", errors)) {
    return { valid: false, errors };
  }
  expect(result.schemaVersion === 1, "hostResult.schemaVersion", "must be 1", errors);
  expect(result.kind === HOST_RESULT_KIND, "hostResult.kind", `must be ${HOST_RESULT_KIND}`, errors);
  expect(isNonEmptyString(result.runId), "hostResult.runId", "must be a non-empty string", errors);
  expect(result.platform === "windows", "hostResult.platform", 'must be "windows"', errors);
  expect(result.hostExecutableName === HOST_EXECUTABLE_NAME, "hostResult.hostExecutableName", `must be ${HOST_EXECUTABLE_NAME}`, errors);
  expect(isPositiveInteger(result.hostProcessId), "hostResult.hostProcessId", "must be a positive integer", errors);
  expect(["completed", "skipped", "failed"].includes(result.hostStatus), "hostResult.hostStatus", "must be completed, skipped, or failed", errors);
  expect(result.stage === null || isNonEmptyString(result.stage), "hostResult.stage", "must be null or a non-empty string", errors);
  expect(isNonEmptyString(result.reason), "hostResult.reason", "must be a non-empty string", errors);
  expect(result.windowClassName === "MoUI.Sun.UiaEventsHost", "hostResult.windowClassName", "must match the bounded host window class", errors);
  expect(result.windowShown === false, "hostResult.windowShown", "must be false", errors);
  expect(result.windowPresented === false, "hostResult.windowPresented", "must be false", errors);
  expect(typeof result.windowCreated === "boolean" && typeof result.windowVisible === "boolean" && typeof result.wmGetObjectObserved === "boolean", "hostResult", "window/provider observation fields must be booleans", errors);
  expect(typeof result.hostHwndHex === "string" || result.hostHwndHex === null, "hostResult.hostHwndHex", "must be a hex string or null", errors);
  expect(typeof result.hostHwndDecimal === "string" || result.hostHwndDecimal === null, "hostResult.hostHwndDecimal", "must be a decimal string or null", errors);
  expect(typeof result.providerReturnResultHex === "string" && HEX64.test(result.providerReturnResultHex), "hostResult.providerReturnResultHex", "must be canonical 64-bit hex", errors);
  expect(typeof result.providerReturnResultDecimal === "string" && DECIMAL64.test(result.providerReturnResultDecimal), "hostResult.providerReturnResultDecimal", "must be canonical unsigned decimal", errors);
  const providerHex = parseHex64(result.providerReturnResultHex);
  const providerDec = parseDecimal64(result.providerReturnResultDecimal);
  expect(providerHex !== null && providerDec !== null && providerHex === providerDec, "hostResult.providerReturnResult", "hex and decimal must identify the same 64-bit value", errors);
  if (exactKeys(result.providerBoundary, PROVIDER_BOUNDARY_KEYS, "hostResult.providerBoundary", errors)) {
    const boundary = result.providerBoundary;
    expect(typeof boundary.attachCalled === "boolean" && typeof boundary.rootHostRawBeforeAttachNull === "boolean" &&
      typeof boundary.rootHostRawAfterAttachNonNull === "boolean" &&
      typeof boundary.childHostRawElementProviderNull === "boolean",
      "hostResult.providerBoundary", "boundary flags must be booleans", errors);
    for (const key of ["rootHostRawBeforeAttachHr", "rootHostRawAfterAttachHr", "childHostRawElementProviderHr", "attachHwndReason"]) {
      expect(validHrOrNull(boundary[key]), `hostResult.providerBoundary.${key}`, "must be null or a non-empty string", errors);
    }
    expect(boundary.publishCode === null || isInteger(boundary.publishCode), "hostResult.providerBoundary.publishCode", "must be null or an integer", errors);
    expect(boundary.attachHwndCode === null || isInteger(boundary.attachHwndCode), "hostResult.providerBoundary.attachHwndCode", "must be null or an integer", errors);
  }
  if (exactKeys(result.actions, HOST_ACTION_KEYS, "hostResult.actions", errors)) {
    const actions = result.actions;
    expect(typeof actions.registrationMarkerObserved === "boolean" &&
      typeof actions.hostActionsAfterRegistration === "boolean" &&
      typeof actions.treeUnchanged === "boolean" &&
      typeof actions.focusStateProviderRaised === "boolean" &&
      typeof actions.clientResultObserved === "boolean",
      "hostResult.actions", "action observation flags must be booleans", errors);
    expect(actions.registrationMarkerContent === null || typeof actions.registrationMarkerContent === "string", "hostResult.actions.registrationMarkerContent", "must be a string or null", errors);
    expect(actions.targetNodeIdentity === "focus-target", "hostResult.actions.targetNodeIdentity", 'must be "focus-target"', errors);
    for (const key of ["engineAnnouncementCode", "nativeAnnounceCode", "engineFocusCode", "nativeFocusCode", "treeRevisionBefore", "treeRevisionAfter", "liveNodeCountBefore", "liveNodeCountAfter"]) {
      expect(actions[key] === null || isInteger(actions[key]), `hostResult.actions.${key}`, "must be null or an integer", errors);
    }
    for (const key of ["announcementReason", "focusReason", "treeFingerprintBeforeHex", "treeFingerprintAfterHex", "targetEnabledHr", "targetKeyboardFocusableHr", "hasKeyboardFocusBeforeHr", "hasKeyboardFocusAfterHr"]) {
      expect(actions[key] === null || typeof actions[key] === "string", `hostResult.actions.${key}`, "must be a string or null", errors);
    }
    for (const key of ["targetEnabled", "targetKeyboardFocusable", "hasKeyboardFocusBefore", "hasKeyboardFocusAfter"]) {
      expect(actions[key] === null || typeof actions[key] === "boolean", `hostResult.actions.${key}`, "must be a boolean or null", errors);
    }
    for (const key of ["announcementsQueuedDelta", "focusRequestsQueuedDelta", "actionRequestsQueuedDelta"]) {
      expect(isInteger(actions[key]), `hostResult.actions.${key}`, "must be an integer", errors);
    }
  }
  if (exactKeys(result.cleanup, HOST_CLEANUP_KEYS, "hostResult.cleanup", errors)) {
    const cleanup = result.cleanup;
    for (const key of ["uiaDisconnectProviderCalled", "uiaDisconnectProviderBeforeDestroy", "providerReleaseWaitTimedOut", "wmDestroyDetachObserved", "windowDestroyed", "bridgeDisposed", "engineDisposed", "windowClassUnregistered", "comUninitialized", "cleanupComplete"]) {
      expect(typeof cleanup[key] === "boolean", `hostResult.cleanup.${key}`, "must be a boolean", errors);
    }
    expect(validHrOrNull(cleanup.uiaDisconnectProviderHr), "hostResult.cleanup.uiaDisconnectProviderHr", "must be null or a non-empty string", errors);
    expect(typeof cleanup.wmDestroyDetachResultHex === "string" && HEX64.test(cleanup.wmDestroyDetachResultHex), "hostResult.cleanup.wmDestroyDetachResultHex", "must be canonical 64-bit hex", errors);
    expect(isNonNegativeInteger(cleanup.totalRefCountBeforeOwnerRelease), "hostResult.cleanup.totalRefCountBeforeOwnerRelease", "must be a non-negative integer", errors);
    expect(isNonNegativeInteger(cleanup.rootProviderOwnerReleaseRemaining), "hostResult.cleanup.rootProviderOwnerReleaseRemaining", "must be a non-negative integer", errors);
    expect(isStringArray(cleanup.cleanupErrors), "hostResult.cleanup.cleanupErrors", "must be an array of strings", errors);
  }
  if (result.hostStatus === "completed") {
    const path = "hostResult.completed";
    const boundary = isRecord(result.providerBoundary) ? result.providerBoundary : {};
    const actions = isRecord(result.actions) ? result.actions : {};
    const cleanup = isRecord(result.cleanup) ? result.cleanup : {};
    expect(result.stage === null, `${path}.stage`, "must be null", errors);
    expectEqual(result.reason, PASS_HOST_REASON, `${path}.reason`, errors);
    expect(result.windowCreated === true && result.windowVisible === false, `${path}.window`, "must be created and hidden", errors);
    expect(result.wmGetObjectObserved === true, `${path}.wmGetObjectObserved`, "must be true", errors);
    expect(providerHex !== null && providerHex > 0n, `${path}.providerReturnResult`, "must be nonzero", errors);
    const hwndHex = parseHex64(result.hostHwndHex);
    const hwndDec = parseDecimal64(result.hostHwndDecimal);
    expect(hwndHex !== null && hwndDec !== null && hwndHex > 0n && hwndHex === hwndDec,
      `${path}.hostHwnd`, "must be a nonzero matching HWND key", errors);
    expect(boundary.attachCalled === true && boundary.publishCode === 0 &&
      boundary.rootHostRawBeforeAttachHr === "S_OK" &&
      boundary.rootHostRawBeforeAttachNull === true &&
      boundary.rootHostRawAfterAttachHr === "S_OK" &&
      boundary.rootHostRawAfterAttachNonNull === true &&
      boundary.childHostRawElementProviderHr === "S_OK" &&
      boundary.childHostRawElementProviderNull === true &&
      boundary.attachHwndCode === 0 &&
      typeof boundary.attachHwndReason === "string" &&
      boundary.attachHwndReason.includes("attached to a host HWND"),
      `${path}.providerBoundary`, "must record pre/post attachment provider boundaries", errors);
    expect(actions.registrationMarkerObserved === true &&
      ["REGISTERED", "REGISTERED_PARTIAL"].includes(actions.registrationMarkerContent) &&
      actions.hostActionsAfterRegistration === true,
      `${path}.actions.registration`, "must prove host actions followed handler registration", errors);
    expect(actions.engineAnnouncementCode === 0 && actions.nativeAnnounceCode === 0 &&
      typeof actions.announcementReason === "string" &&
      actions.announcementReason.includes("UiaRaiseNotificationEvent accepted"),
      `${path}.actions.announcement`, "must record engine and native announcement success", errors);
    expectEqual(actions.focusReason, FOCUS_SUCCESS_REASON,
      `${path}.actions.focusReason`, errors);
    expect(actions.focusReason !== NO_HWND_FOCUS_REASON,
      `${path}.actions.focusReason`, "must not claim no-HWND rejection", errors);
    expect(actions.engineFocusCode === 0 && actions.nativeFocusCode === 0,
      `${path}.actions.focus`, "must record engine and native focus success", errors);
    expect(actions.announcementsQueuedDelta === 1 && actions.focusRequestsQueuedDelta === 1 &&
      actions.actionRequestsQueuedDelta === 0,
      `${path}.actions.queueDeltas`, "must be announcement=1, focus=1, action=0", errors);
    expect(actions.treeRevisionBefore !== null && actions.treeRevisionAfter === actions.treeRevisionBefore &&
      actions.liveNodeCountBefore !== null && actions.liveNodeCountAfter === actions.liveNodeCountBefore &&
      actions.treeFingerprintBeforeHex !== null &&
      actions.treeFingerprintBeforeHex === actions.treeFingerprintAfterHex &&
      actions.treeUnchanged === true,
      `${path}.actions.tree`, "must prove the portable tree stayed unchanged", errors);
    expect(actions.targetEnabled === true && actions.targetKeyboardFocusable === true &&
      actions.targetEnabledHr === "S_OK" && actions.targetKeyboardFocusableHr === "S_OK",
      `${path}.actions.target`, "must observe an enabled focusable focus target", errors);
    expect(actions.hasKeyboardFocusBefore === false &&
      actions.hasKeyboardFocusAfter === true &&
      actions.hasKeyboardFocusBeforeHr === "S_OK" &&
      actions.hasKeyboardFocusAfterHr === "S_OK" &&
      actions.focusStateProviderRaised === true,
      `${path}.actions.focusState`, "must record false-to-true HasKeyboardFocus provider state transition", errors);
    expect(actions.clientResultObserved === true, `${path}.actions.clientResultObserved`, "must be true", errors);
    expect(cleanup.uiaDisconnectProviderCalled === true &&
      cleanup.uiaDisconnectProviderBeforeDestroy === true &&
      cleanup.uiaDisconnectProviderHr === "S_OK" &&
      cleanup.providerReleaseWaitTimedOut === false &&
      cleanup.totalRefCountBeforeOwnerRelease > 0 &&
      cleanup.totalRefCountBeforeOwnerRelease <= 2 &&
      cleanup.wmDestroyDetachObserved === true &&
      cleanup.wmDestroyDetachResultHex === "0x0000000000000000" &&
      cleanup.windowDestroyed === true && cleanup.bridgeDisposed === true &&
      cleanup.rootProviderOwnerReleaseRemaining === 0 &&
      cleanup.engineDisposed === true && cleanup.windowClassUnregistered === true &&
      cleanup.comUninitialized === true && cleanup.cleanupComplete === true &&
      cleanup.cleanupErrors.length === 0,
      `${path}.cleanup`, "must record complete provider/HWND/bridge/engine cleanup", errors);
  } else if (result.hostStatus === "skipped") {
    expect(typeof result.reason === "string" && result.reason.startsWith("SKIP:"), "hostResult.skipped.reason", "must start with SKIP:", errors);
    const cleanup = isRecord(result.cleanup) ? result.cleanup : {};
    expect(cleanup.cleanupComplete === true && cleanup.cleanupErrors?.length === 0,
      "hostResult.skipped.cleanup", "must be complete", errors);
  } else {
    expect(typeof result.reason === "string" && result.reason.startsWith("FAIL:"), "hostResult.failed.reason", "must start with FAIL:", errors);
    expect(isNonEmptyString(result.stage), "hostResult.failed.stage", "must be non-empty", errors);
  }
  return { valid: errors.length === 0, errors };
}

const CLIENT_RESULT_KEYS = [
  "schemaVersion", "kind", "runId", "platform", "clientExecutableName",
  "clientProcessId", "hostProcessId", "hostExecutableName", "hostHwndHex",
  "hostHwndDecimal", "hostReadyRead", "distinctExecutablePid",
  "distinctHostClientExecutables", "comApartment", "coInitializeExResult",
  "coCreateInstanceResult", "automationObjectReturned", "autoSetFocusQueryHr",
  "autoSetFocusBeforeHr", "autoSetFocusBeforeEnabled", "autoSetFocusDisableHr",
  "autoSetFocusAfterHr", "autoSetFocusAfterEnabled", "explicitSetFocusCalled",
  "attachmentApi", "elementFromHandleHr", "elementReturned", "registration",
  "notificationUnavailableReason", "focusUnavailableReason",
  "registrationMarkerWritten", "registrationMarkerContent",
  "actionMarkerObserved", "actionMarkerContent", "callbackWaitMs",
  "callbackCounts", "callbackWrites", "callbackErrors",
  "unrelatedFocusChangedCallbacks", "clientStatus",
  "stage", "reason", "cleanup",
];
const REGISTRATION_KEYS = [
  "notificationHandler", "focusChangedHandler", "focusStatePropertyHandler",
];
const NOTIFICATION_HANDLER_KEYS = [
  "api", "queryInterfaceHr", "handlerRegistrationHr", "registered", "scope",
];
const FOCUS_HANDLER_KEYS = [
  "api", "handlerRegistrationHr", "registered", "scope",
];
const PROPERTY_HANDLER_KEYS = [
  "api", "handlerRegistrationHr", "registered", "scope",
];
const UNAVAILABLE_KEYS = ["kind", "api", "hr", "detail"];
const CALLBACK_COUNT_KEYS = ["notification", "focusChanged", "focusStateProperty"];
const CLIENT_CLEANUP_KEYS = [
  "notificationHandlerRemoveHr", "focusChangedHandlerRemoveHr",
  "focusStatePropertyHandlerRemoveHr",
  "notificationHandlerOwnerReleaseRemaining",
  "focusChangedHandlerOwnerReleaseRemaining",
  "focusStatePropertyHandlerOwnerReleaseRemaining",
  "rootElementReleaseRemaining", "automation2ReleaseRemaining",
  "automationReleaseRemaining", "comUninitialized", "cleanupComplete",
  "cleanupErrors",
];

function validateUnavailableReason(reason, path, errors) {
  if (reason === null) {
    return;
  }
  if (!exactKeys(reason, UNAVAILABLE_KEYS, path, errors)) {
    return;
  }
  expect(["environment-unavailable", "uia-capability-unavailable", "uia-interface-unavailable"].includes(reason.kind),
    `${path}.kind`, "must be a typed unavailable reason", errors);
  for (const key of ["api", "hr", "detail"]) {
    expect(isNonEmptyString(reason[key]), `${path}.${key}`, "must be a non-empty string", errors);
  }
}

function validateClientHandlerSet(registration, path, errors) {
  if (!exactKeys(registration, REGISTRATION_KEYS, path, errors)) {
    return;
  }
  if (exactKeys(registration.notificationHandler, NOTIFICATION_HANDLER_KEYS, `${path}.notificationHandler`, errors)) {
    const handler = registration.notificationHandler;
    expect(handler.api === "IUIAutomation5::AddNotificationEventHandler", `${path}.notificationHandler.api`, "must identify the public notification registration API", errors);
    expect(validHrOrNull(handler.queryInterfaceHr) && validHrOrNull(handler.handlerRegistrationHr), `${path}.notificationHandler`, "HRESULT fields must be strings or null", errors);
    expect(typeof handler.registered === "boolean", `${path}.notificationHandler.registered`, "must be boolean", errors);
    expect(handler.scope === "TreeScope_Subtree", `${path}.notificationHandler.scope`, "must be TreeScope_Subtree", errors);
  }
  if (exactKeys(registration.focusChangedHandler, FOCUS_HANDLER_KEYS, `${path}.focusChangedHandler`, errors)) {
    const handler = registration.focusChangedHandler;
    expect(handler.api === "IUIAutomation::AddFocusChangedEventHandler", `${path}.focusChangedHandler.api`, "must identify the public focus registration API", errors);
    expect(validHrOrNull(handler.handlerRegistrationHr) && typeof handler.registered === "boolean", `${path}.focusChangedHandler`, "registration HR/flag must be typed", errors);
    expect(handler.scope === "global", `${path}.focusChangedHandler.scope`, "must be global", errors);
  }
  if (exactKeys(registration.focusStatePropertyHandler, PROPERTY_HANDLER_KEYS, `${path}.focusStatePropertyHandler`, errors)) {
    const handler = registration.focusStatePropertyHandler;
    expect(handler.api === "IUIAutomation::AddPropertyChangedEventHandler", `${path}.focusStatePropertyHandler.api`, "must identify the public property registration API", errors);
    expect(validHrOrNull(handler.handlerRegistrationHr) && typeof handler.registered === "boolean", `${path}.focusStatePropertyHandler`, "registration HR/flag must be typed", errors);
    expect(handler.scope === "TreeScope_Subtree", `${path}.focusStatePropertyHandler.scope`, "must be TreeScope_Subtree", errors);
  }
}

function validateClientCleanup(cleanup, path, errors, expectedRegistered = []) {
  if (!exactKeys(cleanup, CLIENT_CLEANUP_KEYS, path, errors)) {
    return;
  }
  for (const key of ["notificationHandlerRemoveHr", "focusChangedHandlerRemoveHr", "focusStatePropertyHandlerRemoveHr"]) {
    expect(validHrOrNull(cleanup[key]), `${path}.${key}`, "must be null or a non-empty HRESULT string", errors);
  }
  for (const key of ["notificationHandlerOwnerReleaseRemaining", "focusChangedHandlerOwnerReleaseRemaining",
    "focusStatePropertyHandlerOwnerReleaseRemaining", "rootElementReleaseRemaining",
    "automation2ReleaseRemaining", "automationReleaseRemaining"]) {
    expect(isNonNegativeInteger(cleanup[key]), `${path}.${key}`, "must be a non-negative integer", errors);
  }
  expect(typeof cleanup.comUninitialized === "boolean" && typeof cleanup.cleanupComplete === "boolean", `${path}`, "cleanup flags must be boolean", errors);
  expect(isStringArray(cleanup.cleanupErrors), `${path}.cleanupErrors`, "must be an array of strings", errors);
  for (const channel of expectedRegistered) {
    const key = `${channel}HandlerRemoveHr`;
    expect(cleanup[key] === "S_OK", `${path}.${key}`,
      "must be S_OK for a registered handler", errors);
  }
}

export function validateClientResult(result) {
  const errors = [];
  if (!exactKeys(result, CLIENT_RESULT_KEYS, "clientResult", errors)) {
    return { valid: false, errors };
  }
  expect(result.schemaVersion === 1, "clientResult.schemaVersion", "must be 1", errors);
  expect(result.kind === CLIENT_RESULT_KIND, "clientResult.kind", `must be ${CLIENT_RESULT_KIND}`, errors);
  expect(isNonEmptyString(result.runId), "clientResult.runId", "must be non-empty", errors);
  expect(result.platform === "windows", "clientResult.platform", 'must be "windows"', errors);
  expect(result.clientExecutableName === CLIENT_EXECUTABLE_NAME, "clientResult.clientExecutableName", `must be ${CLIENT_EXECUTABLE_NAME}`, errors);
  expect(isPositiveInteger(result.clientProcessId) && isPositiveInteger(result.hostProcessId), "clientResult.processIds", "must be positive integers", errors);
  expect(result.distinctExecutablePid === true, "clientResult.distinctExecutablePid", "must be true", errors);
  expect(result.distinctHostClientExecutables === true, "clientResult.distinctHostClientExecutables", "must be true", errors);
  expect(result.comApartment === "STA", "clientResult.comApartment", "must be STA", errors);
  expect(result.attachmentApi === "IUIAutomation::ElementFromHandle", "clientResult.attachmentApi", "must identify ElementFromHandle", errors);
  expect(result.explicitSetFocusCalled === false, "clientResult.explicitSetFocusCalled", "must be false", errors);
  expect(result.autoSetFocusBeforeEnabled === true, "clientResult.autoSetFocusBeforeEnabled", "must be true before policy disable", errors);
  expect(result.autoSetFocusAfterEnabled === false, "clientResult.autoSetFocusAfterEnabled", "must be false after policy disable", errors);
  expect(isNonNegativeInteger(result.callbackCounts?.notification) &&
    isNonNegativeInteger(result.callbackCounts?.focusChanged) &&
    isNonNegativeInteger(result.callbackCounts?.focusStateProperty),
    "clientResult.callbackCounts", "all counts must be non-negative integers", errors);
  expect(exactKeys(result.callbackCounts, CALLBACK_COUNT_KEYS, "clientResult.callbackCounts", errors));
  expect(isNonNegativeInteger(result.callbackWrites?.notification) &&
    isNonNegativeInteger(result.callbackWrites?.focusChanged) &&
    isNonNegativeInteger(result.callbackWrites?.focusStateProperty),
    "clientResult.callbackWrites", "all writes must be non-negative integers", errors);
  expect(exactKeys(result.callbackWrites, CALLBACK_COUNT_KEYS, "clientResult.callbackWrites", errors));
  expect(isStringArray(result.callbackErrors), "clientResult.callbackErrors", "must be an array of strings", errors);
  validateUnrelatedFocusChangedCallbacks(
    result.unrelatedFocusChangedCallbacks,
    "clientResult.unrelatedFocusChangedCallbacks",
    errors,
  );
  expect(isInteger(result.callbackWaitMs) && result.callbackWaitMs > 0, "clientResult.callbackWaitMs", "must be a positive integer", errors);
  validateClientHandlerSet(result.registration, "clientResult.registration", errors);
  validateUnavailableReason(result.notificationUnavailableReason, "clientResult.notificationUnavailableReason", errors);
  validateUnavailableReason(result.focusUnavailableReason, "clientResult.focusUnavailableReason", errors);
  expect(typeof result.registrationMarkerWritten === "boolean" && typeof result.actionMarkerObserved === "boolean", "clientResult.markerFlags", "marker flags must be boolean", errors);
  expect(result.registrationMarkerContent === null || typeof result.registrationMarkerContent === "string", "clientResult.registrationMarkerContent", "must be string or null", errors);
  expect(result.actionMarkerContent === null || typeof result.actionMarkerContent === "string", "clientResult.actionMarkerContent", "must be string or null", errors);
  expect(result.stage === null || isNonEmptyString(result.stage), "clientResult.stage", "must be null or a non-empty string", errors);
  expect(isNonEmptyString(result.reason), "clientResult.reason", "must be non-empty", errors);
  expect(["passed", "partial", "skipped", "failed"].includes(result.clientStatus), "clientResult.clientStatus", "must be passed, partial, skipped, or failed", errors);
  const registration = isRecord(result.registration) ? result.registration : {};
  const notificationHandler = isRecord(registration.notificationHandler) ? registration.notificationHandler : {};
  const focusChangedHandler = isRecord(registration.focusChangedHandler) ? registration.focusChangedHandler : {};
  const focusStateHandler = isRecord(registration.focusStatePropertyHandler) ? registration.focusStatePropertyHandler : {};
  const expectedRegistered = [];
  if (notificationHandler.registered === true) {
    expectedRegistered.push("notification");
  }
  if (focusChangedHandler.registered === true) {
    expectedRegistered.push("focusChanged");
  }
  if (focusStateHandler.registered === true) {
    expectedRegistered.push("focusStateProperty");
  }
  validateClientCleanup(result.cleanup, "clientResult.cleanup", errors,
    expectedRegistered);
  const counts = isRecord(result.callbackCounts) ? result.callbackCounts : {};
  const writes = isRecord(result.callbackWrites) ? result.callbackWrites : {};
  const callbackErrors = Array.isArray(result.callbackErrors) ? result.callbackErrors : [];
  const cleanup = isRecord(result.cleanup) ? result.cleanup : {};
  expect(counts.notification === writes.notification &&
    counts.focusChanged === writes.focusChanged &&
    counts.focusStateProperty === writes.focusStateProperty,
    "clientResult.callbackCounts", "must equal append writes", errors);
  const requiredHrs = {
    coInitializeExResult: "S_OK",
    coCreateInstanceResult: "S_OK",
    autoSetFocusQueryHr: "S_OK",
    autoSetFocusBeforeHr: "S_OK",
    autoSetFocusDisableHr: "S_OK",
    autoSetFocusAfterHr: "S_OK",
  };
  if (result.clientStatus === "passed") {
    const path = "clientResult.passed";
    for (const [key, value] of Object.entries(requiredHrs)) {
      expect(result[key] === value, `clientResult.${key}`, `must be ${value} for a completed client runtime setup`, errors);
    }
    expect(result.automationObjectReturned === true, "clientResult.automationObjectReturned", "must be true", errors);
    expect(result.elementFromHandleHr === "S_OK" && result.elementReturned === true, "clientResult.attachment", "must be S_OK with a returned element", errors);
    expect(result.stage === null, `${path}.stage`, "must be null", errors);
    expectEqual(result.reason, PASS_CLIENT_REASON, `${path}.reason`, errors);
    expect(notificationHandler.registered === true &&
      focusChangedHandler.registered === true &&
      focusStateHandler.registered === true,
      `${path}.registration`, "all public UIA handlers must be registered", errors);
    expect(notificationHandler.queryInterfaceHr === "S_OK" &&
      notificationHandler.handlerRegistrationHr === "S_OK" &&
      focusChangedHandler.handlerRegistrationHr === "S_OK" &&
      focusStateHandler.handlerRegistrationHr === "S_OK",
      `${path}.registrationHrs`, "all registration HRESULTs must be S_OK", errors);
    expect(result.notificationUnavailableReason === null && result.focusUnavailableReason === null,
      `${path}.unavailableReasons`, "must be null for full registration", errors);
    expect(result.registrationMarkerWritten === true && result.registrationMarkerContent === "REGISTERED" &&
      result.actionMarkerObserved === true && result.actionMarkerContent === "ACTIONS_DONE",
      `${path}.markers`, "must record REGISTERED before ACTIONS_DONE", errors);
    expect(counts.notification === 1 &&
      counts.focusChanged <= 1 && counts.focusStateProperty <= 1 &&
      counts.focusChanged + counts.focusStateProperty >= 1,
      `${path}.callbacks`, "must observe one notification and at least one focus callback without duplicates", errors);
    expect(callbackErrors.length === 0, `${path}.callbackErrors`, "must be empty", errors);
    expect(cleanup.cleanupComplete === true &&
      cleanup.cleanupErrors.length === 0,
      `${path}.cleanup`, "must record complete handler and COM cleanup", errors);
  }
  if (result.clientStatus === "partial") {
    const path = "clientResult.partial";
    for (const [key, value] of Object.entries(requiredHrs)) {
      expect(result[key] === value, `clientResult.${key}`, `must be ${value} for a completed client runtime setup`, errors);
    }
    expect(result.automationObjectReturned === true, "clientResult.automationObjectReturned", "must be true", errors);
    expect(result.elementFromHandleHr === "S_OK" && result.elementReturned === true, "clientResult.attachment", "must be S_OK with a returned element", errors);
    expect(typeof result.reason === "string" && result.reason.startsWith("PARTIAL:"), `${path}.reason`, "must start with PARTIAL:", errors);
    expect(["focus-channel", "notification-channel"].includes(result.stage), `${path}.stage`, "must identify the unavailable channel", errors);
    expect(result.registrationMarkerWritten === true && result.registrationMarkerContent === "REGISTERED_PARTIAL",
      `${path}.registrationMarker`, "must record REGISTERED_PARTIAL", errors);
    expect(result.actionMarkerObserved === true && result.actionMarkerContent === "ACTIONS_DONE",
      `${path}.actionMarker`, "must record ACTIONS_DONE", errors);
    expect(callbackErrors.length === 0, `${path}.callbackErrors`, "must be empty", errors);
    expect(cleanup.cleanupComplete === true &&
      cleanup.cleanupErrors.length === 0,
      `${path}.cleanup`, "must record complete handler and COM cleanup", errors);
    expect(counts.notification <= 1 && counts.focusChanged <= 1 && counts.focusStateProperty <= 1,
      `${path}.callbacks`, "must not contain duplicate channel callbacks", errors);
    const notificationDelivered = counts.notification === 1 &&
      notificationHandler.registered === true;
    const focusDelivered = (counts.focusChanged === 1 && focusChangedHandler.registered === true) ||
      (counts.focusStateProperty === 1 && focusStateHandler.registered === true);
    expect(notificationDelivered !== focusDelivered, `${path}.delivery`, "exactly one channel must be delivered", errors);
    if (notificationDelivered) {
      expect(focusChangedHandler.registered === false &&
        focusStateHandler.registered === false,
        `${path}.focusRegistration`, "both focus handlers must be unregistered", errors);
      validateUnavailableReason(result.focusUnavailableReason, `${path}.focusUnavailableReason`, errors);
      expect(result.focusUnavailableReason !== null, `${path}.focusUnavailableReason`, "must be a typed unavailable reason", errors);
      expect(result.notificationUnavailableReason === null, `${path}.notificationUnavailableReason`, "must be null", errors);
    } else {
      expect(focusDelivered === true, `${path}.focusDelivery`, "must deliver the focus channel when notification is unavailable", errors);
      expect(notificationHandler.registered === false, `${path}.notificationRegistration`, "notification handler must be unregistered", errors);
      validateUnavailableReason(result.notificationUnavailableReason, `${path}.notificationUnavailableReason`, errors);
      expect(result.notificationUnavailableReason !== null, `${path}.notificationUnavailableReason`, "must be a typed unavailable reason", errors);
      expect(result.focusUnavailableReason === null, `${path}.focusUnavailableReason`, "must be null", errors);
    }
  }
  if (result.clientStatus === "skipped") {
    const path = "clientResult.skipped";
    expect(typeof result.reason === "string" && result.reason.startsWith("SKIP:"), `${path}.reason`, "must start with SKIP:", errors);
    expect(isNonEmptyString(result.stage), `${path}.stage`, "must be non-empty", errors);
    expect(counts.notification === 0 && counts.focusChanged === 0 && counts.focusStateProperty === 0,
      `${path}.callbacks`, "must observe zero callbacks", errors);
    expect(callbackErrors.length === 0, `${path}.callbackErrors`, "must be empty", errors);
    expect(result.registrationMarkerWritten === true &&
      typeof result.registrationMarkerContent === "string" &&
      result.registrationMarkerContent.startsWith("NOT_REGISTERED: SKIP:"),
      `${path}.registrationMarker`, "must record an explicit environment SKIP before registration", errors);
    expect(notificationHandler.registered === false &&
      focusChangedHandler.registered === false &&
      focusStateHandler.registered === false,
      `${path}.registration`, "no handler may be registered for a client registration SKIP", errors);
    expect(isRecord(result.notificationUnavailableReason) &&
      result.notificationUnavailableReason.kind === "environment-unavailable" &&
      isRecord(result.focusUnavailableReason) &&
      result.focusUnavailableReason.kind === "environment-unavailable",
      `${path}.unavailableReasons`, "both channels must carry explicit environment-unavailable reasons", errors);
    expect(cleanup.cleanupComplete === true && cleanup.cleanupErrors?.length === 0,
      `${path}.cleanup`, "must be complete", errors);
  }
  if (result.clientStatus === "failed") {
    const path = "clientResult.failed";
    expect(typeof result.reason === "string" && result.reason.startsWith("FAIL:"), `${path}.reason`, "must start with FAIL:", errors);
    expect(isNonEmptyString(result.stage), `${path}.stage`, "must be non-empty", errors);
    expect(counts.notification <= 1 && counts.focusChanged <= 1 && counts.focusStateProperty <= 1,
      `${path}.callbacks`, "duplicate callbacks must not be promoted as delivered", errors);
  }
  return { valid: errors.length === 0, errors };
}

const REPORT_ENVIRONMENT_KEYS = ENVIRONMENT_KEYS;
const ATTACHMENT_KEYS = [
  "api", "elementFromHandleHr", "elementReturned", "hostWindowCreated",
  "hostWindowShown", "hostWindowVisible", "hostWindowPresented",
  "wmGetObjectObserved", "providerReturnResultHex",
  "providerReturnResultDecimal", "providerBoundary", "autoSetFocus",
  "explicitSetFocusCalled",
];
const AUTO_SET_FOCUS_KEYS = [
  "queryHr", "beforeHr", "beforeEnabled", "disableHr", "afterHr",
  "afterEnabled",
];
const REPORT_REGISTRATION_KEYS = [
  "notificationHandler", "focusChangedHandler", "focusStatePropertyHandler",
  "notificationUnavailableReason", "focusUnavailableReason", "markerWritten",
  "markerContent", "handlerRegistrationBeforeHostActions",
];
const REPORT_ACTIONS_KEYS = HOST_ACTION_KEYS;
const REPORT_CLEANUP_KEYS = ["host", "client"];
const DELIVERED_NOTIFICATION_KEYS = [
  "delivered", "count", "writes", "callbacks", "callbackErrors",
];
const DELIVERED_FOCUS_SUB_KEYS = ["delivered", "count", "writes", "callbacks"];
const DELIVERED_FOCUS_KEYS = [
  "delivered", "focusChanged", "focusStateProperty", "unavailableReason",
];
const REPORT_CALLBACK_KEYS = [
  "notification", "focusChanged", "focusStateProperty",
  "unrelatedFocusChangedCallbacks", "callbackCounts", "callbackWrites",
  "callbackErrors",
];
const REPEAT_KEYS = ["attemptedRuns", "normalizedStable"];
const REPORT_KEYS = [
  "schemaVersion", "kind", "status", "evidenceBoundary", "skipBoundary",
  "generatedAt", "runId", "stage", "reason", "command", "environment",
  "attachment", "registration", "actions", "cleanup", "deliveredEvents",
  "callbacks", "expectedPayloads", "observation", "repeat", "claims",
];

function validateObservation(observation, errors) {
  if (!exactKeys(observation, OBSERVATION_KEYS, "report.observation", errors)) {
    return;
  }
  for (const key of OBSERVATION_KEYS) {
    expect(typeof observation[key] === "boolean", `report.observation.${key}`, "must be boolean", errors);
  }
}

function validateClaims(claims, errors) {
  if (!exactKeys(claims, Object.keys(CLEAR_CLAIMS), "report.claims", errors)) {
    return;
  }
  for (const key of Object.keys(CLEAR_CLAIMS)) {
    expect(typeof claims[key] === "boolean", `report.claims.${key}`, "must be boolean", errors);
  }
}

function validateAttachment(attachment, errors, requireComplete) {
  if (!exactKeys(attachment, ATTACHMENT_KEYS, "report.attachment", errors)) {
    return;
  }
  expect(attachment.api === "IUIAutomation::ElementFromHandle", "report.attachment.api", "must identify ElementFromHandle", errors);
  expect(validHrOrNull(attachment.elementFromHandleHr), "report.attachment.elementFromHandleHr", "must be null or a string", errors);
  expect(attachment.elementFromHandleHr === "S_OK" && attachment.elementReturned === true,
    "report.attachment.elementFromHandle", "must record a successful attached client element", errors);
  for (const key of ["hostWindowCreated", "hostWindowShown", "hostWindowVisible", "hostWindowPresented", "wmGetObjectObserved", "explicitSetFocusCalled"]) {
    expect(typeof attachment[key] === "boolean", `report.attachment.${key}`, "must be boolean", errors);
  }
  expect(attachment.hostWindowCreated === true && attachment.hostWindowShown === false &&
    attachment.hostWindowVisible === false && attachment.hostWindowPresented === false &&
    attachment.wmGetObjectObserved === true && attachment.explicitSetFocusCalled === false,
    "report.attachment.hiddenHost", "must prove a hidden attached host HWND without explicit SetFocus", errors);
  expect(typeof attachment.providerReturnResultHex === "string" && HEX64.test(attachment.providerReturnResultHex) &&
    typeof attachment.providerReturnResultDecimal === "string" && DECIMAL64.test(attachment.providerReturnResultDecimal),
    "report.attachment.providerReturnResult", "must be canonical hex/decimal", errors);
  const hex = parseHex64(attachment.providerReturnResultHex);
  const dec = parseDecimal64(attachment.providerReturnResultDecimal);
  expect(hex !== null && dec !== null && hex > 0n && hex === dec,
    "report.attachment.providerReturnResult", "must be a nonzero matching provider connection key", errors);
  expect(exactKeys(attachment.providerBoundary, PROVIDER_BOUNDARY_KEYS, "report.attachment.providerBoundary", errors));
  expect(exactKeys(attachment.autoSetFocus, AUTO_SET_FOCUS_KEYS, "report.attachment.autoSetFocus", errors));
  const policy = attachment.autoSetFocus;
  expect(policy.queryHr === "S_OK" && policy.beforeHr === "S_OK" &&
    policy.beforeEnabled === true && policy.disableHr === "S_OK" &&
    policy.afterHr === "S_OK" && policy.afterEnabled === false,
    "report.attachment.autoSetFocus", "must record AutoSetFocus true-to-false before attachment", errors);
  const boundary = attachment.providerBoundary;
  expect(boundary.attachCalled === true && boundary.publishCode === 0 &&
    boundary.rootHostRawBeforeAttachHr === "S_OK" && boundary.rootHostRawBeforeAttachNull === true &&
    boundary.rootHostRawAfterAttachHr === "S_OK" && boundary.rootHostRawAfterAttachNonNull === true &&
    boundary.childHostRawElementProviderHr === "S_OK" && boundary.childHostRawElementProviderNull === true &&
    boundary.attachHwndCode === 0 && isNonEmptyString(boundary.attachHwndReason),
    "report.attachment.providerBoundary", "must match the host attachment boundary facts", errors);
  if (requireComplete) {
    expect(attachment.autoSetFocus.beforeEnabled === true && attachment.elementFromHandleHr === "S_OK", "report.attachment", "must be complete for delivered evidence", errors);
  }
}

function validateRegistration(registration, errors) {
  if (!exactKeys(registration, REPORT_REGISTRATION_KEYS, "report.registration", errors)) {
    return;
  }
  validateClientHandlerSet(
    {
      notificationHandler: registration.notificationHandler,
      focusChangedHandler: registration.focusChangedHandler,
      focusStatePropertyHandler: registration.focusStatePropertyHandler,
    },
    "report.registration",
    errors,
  );
  validateUnavailableReason(registration.notificationUnavailableReason, "report.registration.notificationUnavailableReason", errors);
  validateUnavailableReason(registration.focusUnavailableReason, "report.registration.focusUnavailableReason", errors);
  expect(typeof registration.markerWritten === "boolean" &&
    typeof registration.handlerRegistrationBeforeHostActions === "boolean",
    "report.registration", "marker/ordering flags must be boolean", errors);
  expect(registration.markerContent === null || typeof registration.markerContent === "string",
    "report.registration.markerContent", "must be a string or null", errors);
}

function validateDeliveredSub(sub, path, errors) {
  if (!exactKeys(sub, DELIVERED_FOCUS_SUB_KEYS, path, errors)) {
    return;
  }
  expect(typeof sub.delivered === "boolean" && isNonNegativeInteger(sub.count) && isNonNegativeInteger(sub.writes),
    path, "delivery/count/writes must be typed", errors);
  validateCallbackSet(sub.callbacks, `${path}.callbacks`, errors);
  expect(sub.count === sub.callbacks.length && sub.writes === sub.callbacks.length,
    `${path}.count`, "must equal observed callback line count and append writes", errors);
}

function validateDeliveredEvents(delivered, status, errors) {
  if (!exactKeys(delivered, ["notification", "focus"], "report.deliveredEvents", errors)) {
    return { notificationDelivered: false, focusDelivered: false };
  }
  const notification = delivered.notification;
  const focus = delivered.focus;
  let notificationDelivered = false;
  let focusDelivered = false;
  if (exactKeys(notification, DELIVERED_NOTIFICATION_KEYS, "report.deliveredEvents.notification", errors)) {
    expect(typeof notification.delivered === "boolean" &&
      isNonNegativeInteger(notification.count) &&
      isNonNegativeInteger(notification.writes),
      "report.deliveredEvents.notification", "delivery/count/writes must be typed", errors);
    validateCallbackSet(notification.callbacks, "report.deliveredEvents.notification.callbacks", errors);
    expect(isStringArray(notification.callbackErrors), "report.deliveredEvents.notification.callbackErrors", "must be an array of strings", errors);
    expect(notification.count === notification.callbacks.length && notification.writes === notification.callbacks.length,
      "report.deliveredEvents.notification.count", "must equal observed callback line count and append writes", errors);
    notificationDelivered = notification.delivered === true && notification.count === 1 &&
      notification.callbacks.length === 1 && notification.callbacks[0].channel === NOTIFICATION_CHANNEL &&
      notification.callbackErrors.length === 0;
  }
  if (exactKeys(focus, DELIVERED_FOCUS_KEYS, "report.deliveredEvents.focus", errors)) {
    validateDeliveredSub(focus.focusChanged, "report.deliveredEvents.focus.focusChanged", errors);
    validateDeliveredSub(focus.focusStateProperty, "report.deliveredEvents.focus.focusStateProperty", errors);
    validateUnavailableReason(focus.unavailableReason, "report.deliveredEvents.focus.unavailableReason", errors);
    const focusChangedDelivered = focus.focusChanged.delivered === true &&
      focus.focusChanged.count === 1 && focus.focusChanged.callbacks.length === 1 &&
      focus.focusChanged.callbacks[0].channel === FOCUS_CHANGED_CHANNEL;
    const focusStateDelivered = focus.focusStateProperty.delivered === true &&
      focus.focusStateProperty.count === 1 && focus.focusStateProperty.callbacks.length === 1 &&
      focus.focusStateProperty.callbacks[0].channel === FOCUS_STATE_PROPERTY_CHANNEL;
    expect(focus.focusChanged.delivered === focusChangedDelivered &&
      focus.focusStateProperty.delivered === focusStateDelivered,
      "report.deliveredEvents.focus", "sub-channel delivered flags must match callback evidence", errors);
    focusDelivered = (focusChangedDelivered || focusStateDelivered) &&
      focus.unavailableReason === null && typeof focus.delivered === "boolean";
    expect(focus.delivered === focusDelivered, "report.deliveredEvents.focus.delivered", "must equal observed focus callback delivery", errors);
  }
  expect(typeof delivered.notification.delivered === "boolean", "report.deliveredEvents.notification.delivered", "must be boolean", errors);
  expect(delivered.notification.delivered === notificationDelivered, "report.deliveredEvents.notification.delivered", "must equal observed notification callback delivery", errors);
  if (status === "passed") {
    expect(notificationDelivered && focusDelivered, "report.deliveredEvents", "passed requires both channels delivered with exact callback payloads", errors);
  } else if (status === "partial") {
    expect(notificationDelivered !== focusDelivered, "report.deliveredEvents", "partial requires exactly one delivered channel and one typed unavailable channel", errors);
    if (notificationDelivered) {
      expect(focus.unavailableReason !== null && focus.focusChanged.delivered === false && focus.focusStateProperty.delivered === false,
        "report.deliveredEvents.focus", "must carry the typed unavailable focus reason", errors);
    } else {
      expect(notification.delivered === false && notification.callbacks.length === 0 &&
        notification.callbackErrors.length === 0,
        "report.deliveredEvents.notification", "must contain no notification callback when unavailable", errors);
    }
  } else {
    expect(notification.delivered === notificationDelivered && focus.delivered === focusDelivered,
      "report.deliveredEvents", "failed/skip evidence must not promote partial callbacks as delivered pass evidence", errors);
  }
  return { notificationDelivered, focusDelivered };
}

function validateCallbacks(callbacks, deliveredEvents, errors) {
  if (!exactKeys(callbacks, REPORT_CALLBACK_KEYS, "report.callbacks", errors)) {
    return { counts: { notification: 0, focusChanged: 0, focusStateProperty: 0 } };
  }
  const notification = validateCallbackSet(callbacks.notification, "report.callbacks.notification", errors);
  const focusChanged = validateCallbackSet(callbacks.focusChanged, "report.callbacks.focusChanged", errors);
  const focusState = validateCallbackSet(callbacks.focusStateProperty, "report.callbacks.focusStateProperty", errors);
  const counts = {
    notification: notification.counts.notification,
    focusChanged: focusChanged.counts.focusChanged,
    focusStateProperty: focusState.counts.focusStateProperty,
  };
  expect(exactKeys(callbacks.callbackCounts, CALLBACK_COUNT_KEYS, "report.callbacks.callbackCounts", errors));
  expect(exactKeys(callbacks.callbackWrites, CALLBACK_COUNT_KEYS, "report.callbacks.callbackWrites", errors));
  expectEqual(callbacks.callbackCounts, counts, "report.callbacks.callbackCounts", errors);
  expectEqual(callbacks.callbackWrites, counts, "report.callbacks.callbackWrites", errors);
  expect(isStringArray(callbacks.callbackErrors), "report.callbacks.callbackErrors", "must be an array of strings", errors);
  validateUnrelatedFocusChangedCallbacks(
    callbacks.unrelatedFocusChangedCallbacks,
    "report.callbacks.unrelatedFocusChangedCallbacks",
    errors,
  );
  if (deliveredEvents) {
    expectEqual(deliveredEvents.notification.callbacks, callbacks.notification,
      "report.deliveredEvents.notification.callbacks", errors);
    expectEqual(deliveredEvents.focus.focusChanged.callbacks, callbacks.focusChanged,
      "report.deliveredEvents.focus.focusChanged.callbacks", errors);
    expectEqual(deliveredEvents.focus.focusStateProperty.callbacks,
      callbacks.focusStateProperty,
      "report.deliveredEvents.focus.focusStateProperty.callbacks",
      errors);
    expectEqual(deliveredEvents.notification.callbackErrors, callbacks.callbackErrors,
      "report.deliveredEvents.notification.callbackErrors", errors);
  }
  return { counts };
}

function validateEnvironment(environment, status, errors) {
  if (!exactKeys(environment, REPORT_ENVIRONMENT_KEYS, "report.environment", errors)) {
    return;
  }
  expect(isNonEmptyString(environment.platform), "report.environment.platform", "must be non-empty", errors);
  for (const key of ["hostExecutableName", "clientExecutableName"]) {
    expect(environment[key] === null || isNonEmptyString(environment[key]), `report.environment.${key}`, "must be null or a non-empty string", errors);
  }
  for (const key of ["hostProcessId", "clientProcessId"]) {
    expect(environment[key] === null || isPositiveInteger(environment[key]), `report.environment.${key}`, "must be null or a positive integer", errors);
  }
  for (const key of ["hostHwndHex", "hostHwndDecimal", "providerReturnResultHex", "providerReturnResultDecimal"]) {
    expect(environment[key] === null || typeof environment[key] === "string", `report.environment.${key}`, "must be null or a string", errors);
  }
  for (const key of ["hostReadyRead", "distinctExecutablePid", "distinctHostClientExecutables", "cleanupComplete"]) {
    expect(typeof environment[key] === "boolean", `report.environment.${key}`, "must be boolean", errors);
  }
  for (const key of ["hostExitCode", "clientExitCode"]) {
    expect(environment[key] === null || isInteger(environment[key]), `report.environment.${key}`, "must be null or an integer", errors);
  }
  if (status === "passed" || status === "partial") {
    expect(environment.platform === "windows", "report.environment.platform", 'must be "windows"', errors);
    expect(environment.hostExecutableName === HOST_EXECUTABLE_NAME &&
      environment.clientExecutableName === CLIENT_EXECUTABLE_NAME,
      "report.environment.executables", "must identify distinct host/client executables", errors);
    expect(isPositiveInteger(environment.hostProcessId) &&
      isPositiveInteger(environment.clientProcessId) &&
      environment.hostProcessId !== environment.clientProcessId &&
      environment.distinctExecutablePid === true &&
      environment.distinctHostClientExecutables === true,
      "report.environment.processSeparation", "must prove distinct host/client PIDs and executables", errors);
    const hwndHex = parseHex64(environment.hostHwndHex);
    const hwndDec = parseDecimal64(environment.hostHwndDecimal);
    expect(hwndHex !== null && hwndDec !== null && hwndHex > 0n && hwndHex === hwndDec,
      "report.environment.hostHwnd", "must identify one nonzero hidden HWND", errors);
    const providerHex = parseHex64(environment.providerReturnResultHex);
    const providerDec = parseDecimal64(environment.providerReturnResultDecimal);
    expect(providerHex !== null && providerDec !== null && providerHex > 0n && providerHex === providerDec,
      "report.environment.providerReturnResult", "must identify one nonzero provider return key", errors);
    expect(environment.hostReadyRead === true && environment.hostExitCode === 0 &&
      environment.clientExitCode === 0 && environment.cleanupComplete === true,
      "report.environment.completion", "must record host readiness and clean zero exits", errors);
  }
  if (status === "skipped") {
    const synthetic = environment.hostProcessId === null;
    if (synthetic) {
      expect(environment.hostExitCode === null && environment.clientExitCode === null &&
        environment.hostReadyRead === false,
        "report.environment.syntheticSkip", "must not invent host/client execution facts", errors);
    } else {
      expect(environment.platform === "windows" &&
        environment.hostExitCode === 0 && environment.clientExitCode === 0 &&
        environment.cleanupComplete === true,
        "report.environment.runtimeSkip", "must record clean skipped process exits and cleanup", errors);
    }
  }
}

function validateRepeat(repeat, status, errors) {
  if (!exactKeys(repeat, REPEAT_KEYS, "report.repeat", errors)) {
    return;
  }
  expect(repeat.attemptedRuns === 2, "report.repeat.attemptedRuns", "must be 2", errors);
  expect(typeof repeat.normalizedStable === "boolean", "report.repeat.normalizedStable", "must be boolean", errors);
  if (status === "passed" || status === "partial" || status === "skipped") {
    expect(repeat.normalizedStable === true, "report.repeat.normalizedStable", "must be true for accepted evidence", errors);
  }
}

function validateClaimsMatchObservation(claims, observation, status, errors) {
  if (status === "passed") {
    const expectedClaims = {
      ...PASSED_CLAIM_FLAGS,
      providerRaisedFocusStateObserved:
        observation.focusStatePropertyDeliveredObserved === true,
    };
    expectEqual(claims, expectedClaims, "report.claims", errors);
    expect(observation.notificationDeliveredObserved === true &&
      observation.focusDeliveredObserved === true &&
      observation.separateUiaClientProcessObserved === true &&
      observation.attachedHiddenHostHwndObserved === true &&
      observation.providerRaisedNotificationObserved === true &&
      observation.providerRaisedFocusStateObserved ===
        observation.focusStatePropertyDeliveredObserved &&
      observation.osKeyboardFocusObserved === false &&
      observation.screenReaderObserved === false &&
      observation.inspectorObserved === false &&
      observation.physicalDesktopL3Observed === false &&
      observation.windowPresented === false,
      "report.observation.passed", "must match the exact pass boundary observations", errors);
  } else {
    expectEqual(claims, CLEAR_CLAIMS, "report.claims", errors);
  }
}

export function validateDeliveryReport(report) {
  const errors = [];
  if (!exactKeys(report, REPORT_KEYS, "report", errors)) {
    return { valid: false, errors };
  }
  expect(report.schemaVersion === REPORT_SCHEMA_VERSION, "report.schemaVersion", "must be 1", errors);
  expect(report.kind === REPORT_KIND, "report.kind", `must be ${REPORT_KIND}`, errors);
  expect(["passed", "partial", "skipped", "failed"].includes(report.status), "report.status", "must be passed, partial, skipped, or failed", errors);
  expect(report.skipBoundary === SKIP_BOUNDARY, "report.skipBoundary", `must be ${SKIP_BOUNDARY}`, errors);
  expect(isNonEmptyString(report.generatedAt) && Number.isFinite(Date.parse(report.generatedAt)), "report.generatedAt", "must be an ISO-compatible timestamp", errors);
  expect(isNonEmptyString(report.runId), "report.runId", "must be non-empty", errors);
  expect(report.stage === null || isNonEmptyString(report.stage), "report.stage", "must be null or non-empty", errors);
  expect(isNonEmptyString(report.reason), "report.reason", "must be non-empty", errors);
  expect(isNonEmptyString(report.command), "report.command", "must be non-empty", errors);
  validateEnvironment(report.environment, report.status, errors);
  validateClaimFlags(report.claims, errors);
  validateObservation(report.observation, errors);
  validateRepeat(report.repeat, report.status, errors);
  expectEqual(report.expectedPayloads, EXPECTED_PAYLOADS, "report.expectedPayloads", errors);
  if (report.status === "passed") {
    expect(report.evidenceBoundary === EVIDENCE_BOUNDARY, "report.evidenceBoundary", `passed must use ${EVIDENCE_BOUNDARY}`, errors);
    expect(report.reason.startsWith("PASSED:"), "report.passed.reason", "must start with PASSED:", errors);
    validateAttachment(report.attachment, errors, true);
    validateRegistration(report.registration, errors);
    expect(exactKeys(report.actions, REPORT_ACTIONS_KEYS, "report.actions", errors));
    validateHostActionsForCompleted(report.actions, errors);
    expect(exactKeys(report.cleanup, REPORT_CLEANUP_KEYS, "report.cleanup", errors));
    validateHostCleanup(report.cleanup.host, "report.cleanup.host", errors);
    validateClientCleanup(report.cleanup.client, "report.cleanup.client", errors);
    expect(report.registration.notificationHandler.registered === true &&
      report.registration.focusChangedHandler.registered === true &&
      report.registration.focusStatePropertyHandler.registered === true &&
      report.registration.notificationHandler.queryInterfaceHr === "S_OK" &&
      report.registration.notificationHandler.handlerRegistrationHr === "S_OK" &&
      report.registration.focusChangedHandler.handlerRegistrationHr === "S_OK" &&
      report.registration.focusStatePropertyHandler.handlerRegistrationHr === "S_OK" &&
      report.registration.notificationUnavailableReason === null &&
      report.registration.focusUnavailableReason === null &&
      report.registration.markerWritten === true &&
      report.registration.markerContent === "REGISTERED" &&
      report.registration.handlerRegistrationBeforeHostActions === true,
      "report.registration.passed", "must prove all public handlers registered before host actions", errors);
    validateDeliveredEvents(report.deliveredEvents, "passed", errors);
    const callbackResult = validateCallbacks(report.callbacks, report.deliveredEvents, errors);
    expect(callbackResult.counts.notification === 1 &&
      callbackResult.counts.focusChanged <= 1 &&
      callbackResult.counts.focusStateProperty <= 1 &&
      callbackResult.counts.focusChanged + callbackResult.counts.focusStateProperty >= 1 &&
      report.callbacks.callbackErrors.length === 0,
      "report.callbacks", "must contain one notification and at least one focus callback, with no errors", errors);
    validateClientCleanup(report.cleanup.client, "report.cleanup.client",
      errors, ["notification", "focusChanged", "focusStateProperty"]);
    expect(report.observation.notificationDeliveredObserved === true &&
      report.observation.focusChangedDeliveredObserved === (callbackResult.counts.focusChanged === 1) &&
      report.observation.focusStatePropertyDeliveredObserved === (callbackResult.counts.focusStateProperty === 1) &&
      report.observation.focusDeliveredObserved === true,
      "report.observation.delivery", "must match the exact callback channels delivered", errors);
  } else if (report.status === "partial") {
    expect(report.evidenceBoundary === SKIP_BOUNDARY, "report.evidenceBoundary", "partial must not use the full delivered pass boundary", errors);
    expect(report.reason.startsWith("PARTIAL:"), "report.partial.reason", "must start with PARTIAL:", errors);
    validateAttachment(report.attachment, errors, true);
    validateRegistration(report.registration, errors);
    expect(exactKeys(report.actions, REPORT_ACTIONS_KEYS, "report.actions", errors));
    validateHostActionsForCompleted(report.actions, errors);
    expect(exactKeys(report.cleanup, REPORT_CLEANUP_KEYS, "report.cleanup", errors));
    validateHostCleanup(report.cleanup.host, "report.cleanup.host", errors);
    validateClientCleanup(report.cleanup.client, "report.cleanup.client", errors);
    expect(report.registration.markerWritten === true &&
      report.registration.markerContent === "REGISTERED_PARTIAL" &&
      report.registration.handlerRegistrationBeforeHostActions === true,
      "report.registration.partial", "must prove partial handler registration before host actions", errors);
    const expectedPartialRegistered = [];
    if (report.registration.notificationHandler.registered === true) {
      expectedPartialRegistered.push("notification");
    }
    if (report.registration.focusChangedHandler.registered === true) {
      expectedPartialRegistered.push("focusChanged");
    }
    if (report.registration.focusStatePropertyHandler.registered === true) {
      expectedPartialRegistered.push("focusStateProperty");
    }
    validateClientCleanup(report.cleanup.client, "report.cleanup.client",
      errors, expectedPartialRegistered);
    validateDeliveredEvents(report.deliveredEvents, "partial", errors);
    const callbackResult = validateCallbacks(report.callbacks, report.deliveredEvents, errors);
    expect(callbackResult.counts.notification <= 1 &&
      callbackResult.counts.focusChanged <= 1 &&
      callbackResult.counts.focusStateProperty <= 1 &&
      report.callbacks.callbackErrors.length === 0 &&
      report.deliveredEvents.notification.callbackErrors.length === 0,
      "report.callbacks", "must contain at most one callback per channel and no callback errors", errors);
    expect(report.observation.notificationDeliveredObserved ===
      (report.deliveredEvents.notification.delivered === true) &&
      report.observation.focusChangedDeliveredObserved ===
      (report.deliveredEvents.focus.focusChanged.delivered === true) &&
      report.observation.focusStatePropertyDeliveredObserved ===
      (report.deliveredEvents.focus.focusStateProperty.delivered === true) &&
      report.observation.focusDeliveredObserved ===
      (report.deliveredEvents.focus.delivered === true),
      "report.observation.delivery", "must match the exactly one delivered channel", errors);
  } else if (report.status === "skipped") {
    expect(report.evidenceBoundary === SKIP_BOUNDARY, "report.evidenceBoundary", `skipped must use ${SKIP_BOUNDARY}`, errors);
    expect(report.reason.startsWith("SKIP:"), "report.skipped.reason", "must explicitly identify an environment-unavailable reason with SKIP:", errors);
    expect(report.deliveredEvents === null, "report.deliveredEvents", "must be null for explicit SKIP", errors);
    expect(report.callbacks === null, "report.callbacks", "must be null for explicit SKIP", errors);
    for (const key of OBSERVATION_KEYS) {
      expect(report.observation[key] === false, `report.observation.${key}`, "must be false for explicit SKIP", errors);
    }
    if (report.environment.hostProcessId !== null) {
      expect(report.attachment !== null && isRecord(report.attachment),
        "report.attachment", "runtime SKIP must retain observed attachment facts", errors);
      expect(report.registration !== null && isRecord(report.registration),
        "report.registration", "runtime SKIP must retain typed unavailable reasons", errors);
      expect(report.cleanup !== null && isRecord(report.cleanup),
        "report.cleanup", "runtime SKIP must retain cleanup facts", errors);
      expect(report.cleanup.host?.cleanupComplete === true &&
        report.cleanup.host?.cleanupErrors?.length === 0 &&
        report.cleanup.client?.cleanupComplete === true &&
        report.cleanup.client?.cleanupErrors?.length === 0,
        "report.cleanup", "runtime SKIP must record clean cleanup", errors);
      expect(report.registration.notificationUnavailableReason?.kind === "environment-unavailable" &&
        report.registration.focusUnavailableReason?.kind === "environment-unavailable",
        "report.registration", "runtime SKIP must carry explicit environment-unavailable reasons for both channels", errors);
    } else {
      expect(report.attachment === null && report.registration === null &&
        report.actions === null && report.cleanup === null,
        "report.skipped.nullFields", "synthetic environment SKIP must not fabricate runtime sub-reports", errors);
    }
  } else {
    expect(report.evidenceBoundary === SKIP_BOUNDARY, "report.evidenceBoundary", "failed report must not use the delivered pass boundary", errors);
    expect(report.reason.startsWith("FAIL:"), "report.failed.reason", "must start with FAIL:", errors);
    expect(report.deliveredEvents === null || isRecord(report.deliveredEvents),
      "report.deliveredEvents", "must be null or an observed-error object", errors);
    if (report.callbacks !== null) {
      expect(isRecord(report.callbacks), "report.callbacks", "failed runtime report must retain callback arrays as an object or null", errors);
      if (isRecord(report.callbacks)) {
        validateCallbacks(report.callbacks, report.deliveredEvents, errors);
      }
    }
    expect(report.observation.notificationDeliveredObserved === false ||
      report.observation.focusDeliveredObserved === false,
      "report.observation.failed", "a failed report must not claim both delivery channels", errors);
  }
  validateClaimsMatchObservation(report.claims, report.observation, report.status, errors);
  return { valid: errors.length === 0, errors };
}

function validateClaimFlags(claims, errors) {
  if (!exactKeys(claims, Object.keys(CLEAR_CLAIMS), "report.claims", errors)) {
    return;
  }
  for (const key of Object.keys(CLEAR_CLAIMS)) {
    expect(typeof claims[key] === "boolean", `report.claims.${key}`, "must be boolean", errors);
  }
}

function validateHostActionsForCompleted(actions, errors) {
  expect(actions.registrationMarkerObserved === true &&
    ["REGISTERED", "REGISTERED_PARTIAL"].includes(actions.registrationMarkerContent) &&
    actions.hostActionsAfterRegistration === true,
    "report.actions.registration", "must prove actions after handler registration", errors);
  expect(actions.engineAnnouncementCode === 0 && actions.nativeAnnounceCode === 0 &&
    typeof actions.announcementReason === "string" &&
    actions.announcementReason.includes("UiaRaiseNotificationEvent accepted"),
    "report.actions.announcement", "must prove native announcement action", errors);
  expectEqual(actions.focusReason, FOCUS_SUCCESS_REASON,
    "report.actions.focusReason", errors);
  expect(actions.engineFocusCode === 0 && actions.nativeFocusCode === 0 &&
    actions.announcementsQueuedDelta === 1 && actions.focusRequestsQueuedDelta === 1 &&
    actions.actionRequestsQueuedDelta === 0 &&
    actions.treeUnchanged === true &&
    actions.treeRevisionBefore !== null && actions.treeRevisionAfter === actions.treeRevisionBefore &&
    actions.liveNodeCountBefore !== null && actions.liveNodeCountAfter === actions.liveNodeCountBefore &&
    actions.treeFingerprintBeforeHex !== null &&
    actions.treeFingerprintBeforeHex === actions.treeFingerprintAfterHex,
    "report.actions", "must prove clean bounded notification/focus actions and unchanged tree", errors);
  expect(actions.targetNodeIdentity === "focus-target" &&
    actions.targetEnabled === true && actions.targetKeyboardFocusable === true &&
    actions.targetEnabledHr === "S_OK" && actions.targetKeyboardFocusableHr === "S_OK" &&
    actions.hasKeyboardFocusBefore === false && actions.hasKeyboardFocusAfter === true &&
    actions.hasKeyboardFocusBeforeHr === "S_OK" && actions.hasKeyboardFocusAfterHr === "S_OK" &&
    actions.focusStateProviderRaised === true &&
    actions.clientResultObserved === true,
    "report.actions.focusState", "must prove provider-raised focus state transition and client result", errors);
}

function validateHostCleanup(cleanup, path, errors) {
  if (!exactKeys(cleanup, HOST_CLEANUP_KEYS, path, errors)) {
    return;
  }
  expect(cleanup.uiaDisconnectProviderCalled === true &&
    cleanup.uiaDisconnectProviderBeforeDestroy === true &&
    cleanup.uiaDisconnectProviderHr === "S_OK" &&
    cleanup.providerReleaseWaitTimedOut === false &&
    cleanup.totalRefCountBeforeOwnerRelease > 0 &&
    cleanup.totalRefCountBeforeOwnerRelease <= 2 &&
    cleanup.wmDestroyDetachObserved === true &&
    cleanup.wmDestroyDetachResultHex === "0x0000000000000000" &&
    cleanup.windowDestroyed === true && cleanup.bridgeDisposed === true &&
    cleanup.rootProviderOwnerReleaseRemaining === 0 &&
    cleanup.engineDisposed === true && cleanup.windowClassUnregistered === true &&
    cleanup.comUninitialized === true && cleanup.cleanupComplete === true &&
    cleanup.cleanupErrors.length === 0,
    path, "must prove disconnected/detached provider and complete host cleanup", errors);
}

export function compareDeliveryReports(first, second) {
  const errors = [];
  if (!isRecord(first) || !isRecord(second)) {
    return { valid: false, errors: ["both reports must be objects"] };
  }
  const firstBytes = normalizedReportBytes(first);
  const secondBytes = normalizedReportBytes(second);
  if (firstBytes !== secondBytes) {
    errors.push("normalized delivery report bytes differ between repeat runs");
  }
  if (first.status !== second.status) {
    errors.push(`status differs between repeat runs: ${first.status} vs ${second.status}`);
  }
  if (first.status === "failed" || second.status === "failed") {
    errors.push("failed delivery report is not repeat-valid evidence");
  }
  return { valid: errors.length === 0, errors, bytes: firstBytes };
}

function validateRepeatPair(firstPath, secondPath) {
  const firstRaw = readFileSync(firstPath, "utf8");
  const secondRaw = readFileSync(secondPath, "utf8");
  let first;
  let second;
  try {
    first = JSON.parse(firstRaw);
  } catch {
    return { valid: false, status: "failed", errors: [`${firstPath} is not valid JSON`], normalizedSha256: null, bytesLength: 0 };
  }
  try {
    second = JSON.parse(secondRaw);
  } catch {
    return { valid: false, status: "failed", errors: [`${secondPath} is not valid JSON`], normalizedSha256: null, bytesLength: 0 };
  }
  const errors = [];
  const firstResult = validateDeliveryReport(first);
  const secondResult = validateDeliveryReport(second);
  errors.push(...firstResult.errors.map(error => `report.json: ${error}`));
  errors.push(...secondResult.errors.map(error => `repeat-report.json: ${error}`));
  const comparison = compareDeliveryReports(first, second);
  errors.push(...comparison.errors);
  const normalizedSha256 =
    errors.length === 0
      ? createHash("sha256")
          .update(normalizedReportBytes(first), "utf8")
          .digest("hex")
      : null;
  return {
    valid: errors.length === 0,
    status: first.status,
    errors,
    normalizedSha256,
    bytesLength: comparison.bytes?.length ?? 0,
  };
}

function runCli(argv) {
  const args = argv.slice(2);
  let reportArg = null;
  let repeatArg = null;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--repeat") {
      if (repeatArg !== null || index + 1 >= args.length) {
        console.error(
          "usage: validate-windows-uia-delivery-report.mjs <report.json> [--repeat <repeat-report.json>]",
        );
        return 2;
      }
      repeatArg = args[index + 1];
      index += 1;
    } else if (arg.startsWith("--")) {
      console.error(
        "usage: validate-windows-uia-delivery-report.mjs <report.json> [--repeat <repeat-report.json>]",
      );
      return 2;
    } else if (reportArg === null) {
      reportArg = arg;
    } else {
      console.error(
        "usage: validate-windows-uia-delivery-report.mjs <report.json> [--repeat <repeat-report.json>]",
      );
      return 2;
    }
  }
  if (reportArg === null) {
    console.error(
      "usage: validate-windows-uia-delivery-report.mjs <report.json> [--repeat <repeat-report.json>]",
    );
    return 2;
  }
  const reportPath = resolve(reportArg);
  if (!existsSync(reportPath)) {
    console.error(`FAIL: report file does not exist: ${reportPath}`);
    return 1;
  }
  let report;
  try {
    report = JSON.parse(readFileSync(reportPath, "utf8"));
  } catch {
    console.error(`${reportPath} is malformed JSON`);
    return 1;
  }
  const result = validateDeliveryReport(report);
  const errors = [...result.errors];
  if (repeatArg !== null) {
    const repeatPath = resolve(repeatArg);
    if (!existsSync(repeatPath)) {
      console.error(`FAIL: repeat report file does not exist: ${repeatPath}`);
      return 1;
    }
    let repeatReport;
    try {
      repeatReport = JSON.parse(readFileSync(repeatPath, "utf8"));
    } catch {
      console.error(`${repeatPath} is malformed JSON`);
      return 1;
    }
    const repeatResult = validateDeliveryReport(repeatReport);
    errors.push(...repeatResult.errors.map(error => `repeat-report: ${error}`));
    errors.push(...compareDeliveryReports(report, repeatReport).errors);
  }
  if (errors.length > 0) {
    for (const error of errors) {
      console.error(error);
    }
    return 1;
  }
  console.log(
    `Windows UIA delivered-events report accepted: status=${report.status}; boundary=${report.evidenceBoundary}; repeat=${repeatArg !== null ? report.repeat.normalizedStable : "not-checked"}`,
  );
  if (report.status === "failed") {
    console.error("FAIL: structurally valid failed delivery report is not accepted evidence");
    return 1;
  }
  return 0;
}

const isMain = process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  process.exitCode = runCli(process.argv);
}
