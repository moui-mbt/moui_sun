#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import {
  ACTIVATION_BUDGET_MS,
  ACTIVATION_METHOD,
  ACTIVATION_RETRY_INTERVAL_MS,
  ALL_FALSE_CLAIMS,
  ALL_SKIP_STAGES,
  ALL_SKIP_STAGE_IDS,
  ALLOWED_EVENT_LABELS,
  BUILD_LOG_PATH,
  BUILD_PASSED_REASON,
  BUILD_REPORT_KIND,
  BUILD_REPORT_SCHEMA_VERSION,
  BUILD_ROUTE,
  BUILD_SKIP_STAGES,
  BUILD_SKIP_STAGE_IDS,
  CANCEL_KEY_SEQUENCE,
  CHECKSUM_ALGORITHM,
  CHECKSUM_SCOPE,
  COMMIT_KEY_SEQUENCE,
  DELIVERY_ROUTE,
  EDIT_CLASS_NAME,
  EDIT_POSITION,
  ENGINE_SOURCE,
  ENVIRONMENT_PATH,
  EVIDENCE_BOUNDARY,
  EVIDENCE_CLASS,
  EXPECTED_MESSAGE_MARKERS,
  EXPECTED_REPEAT_RUN_COUNT,
  EXPECTED_SYSTEM_LIBRARIES,
  GCS_COMPSTR_BIT,
  GCS_CURSORPOS_BIT,
  GCS_RESULTSTR_BIT,
  INPUT_LAYOUT_KLID,
  INITIAL_EDIT_TEXT,
  INITIAL_EDIT_TEXT_UTF16_UNITS,
  KEYBOARD_CATEGORY_GUID,
  KEY_INJECTION_METHOD,
  KEY_SEND_INPUT_RETURN_EXPECTED,
  MAX_ACTIVATION_ATTEMPTS,
  MAX_CAPTURED_MESSAGES,
  MESSAGE_CAPTURE_METHOD,
  MOUI_IME_OK,
  NATIVE_REPORT_KIND,
  NATIVE_REPORT_SCHEMA_VERSION,
  PASSED_CLAIMS,
  PASSED_REASON,
  PROBE_FAILURE_STAGES,
  PROBE_FAILURE_STAGE_IDS,
  PROBE_EXECUTABLE,
  PROBE_SKIP_STAGES,
  PROBE_SKIP_STAGE_IDS,
  PROBE_SOURCE,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  ROUTE,
  SHIM_ATTACH_REASON,
  SHIM_MAPPED_REASON,
  SHIM_SOURCE,
  TARGET_PROFILE_CLSID,
  TARGET_PROFILE_GUID,
  TARGET_PROFILE_TYPE,
  TARGET_LANGUAGE_ID_HEX,
  TSF_ENUMERATION_METHOD,
  WINDOW_CLASS_NAME,
  WINDOW_POSITION,
  WINDOW_TITLE,
  WM_IME_COMPOSITION_CODE,
  WM_IME_COMPOSITION_NAME,
  WM_IME_ENDCOMPOSITION_CODE,
  WM_IME_ENDCOMPOSITION_NAME,
  WM_IME_STARTCOMPOSITION_CODE,
  WM_IME_STARTCOMPOSITION_NAME,
  WINDOWS_FLAG_CANCEL_BIT,
  canonicalJson,
  observationChecksum,
} from "./report-tsf-schema.mjs";

const REPORT_KEYS = Object.freeze([
  "schemaVersion",
  "kind",
  "platform",
  "route",
  "probeSource",
  "shimSource",
  "engineSource",
  "buildRoute",
  "deliveryRoute",
  "evidenceClass",
  "evidenceBoundary",
  "checksumAlgorithm",
  "checksumScope",
  "artifactDir",
  "environment",
  "generatedAt",
  "command",
  "status",
  "reason",
  "observation",
  "observationChecksum",
  "repeat",
  "claims",
  "runs",
  "skippedStage",
  "failureStage",
]);
const NATIVE_REPORT_KEYS = Object.freeze([
  "schemaVersion",
  "kind",
  "platform",
  "route",
  "source",
  "buildRoute",
  "evidenceBoundary",
  "status",
  "skippedStage",
  "failureStage",
  "reason",
  "observation",
]);
const BUILD_REPORT_KEYS = Object.freeze([
  "schemaVersion",
  "kind",
  "platform",
  "status",
  "reason",
  "route",
  "probeSource",
  "shimSource",
  "engineSource",
  "evidenceBoundary",
  "compile",
  "environment",
  "generatedAt",
  "skippedStage",
  "failureStage",
  "claims",
]);
const COMPILE_KEYS = Object.freeze([
  "status",
  "compiler",
  "linker",
  "engineSource",
  "shimSource",
  "probeSource",
  "executable",
  "executableBuilt",
  "linked",
  "systemLibraries",
  "log",
]);
const ENVIRONMENT_KEYS = Object.freeze([
  "runnerOs",
  "runnerArch",
  "runnerName",
  "imageOs",
  "imageVersion",
  "osCaption",
  "osVersion",
  "osBuildNumber",
]);
const RUN_KEYS = Object.freeze([
  "runIndex",
  "status",
  "reason",
  "skippedStage",
  "failureStage",
  "exitCode",
  "signal",
  "timedOut",
  "executable",
  "artifactDir",
  "nativeJsonPath",
  "stdoutLog",
  "stderrLog",
  "observation",
  "observationChecksum",
]);
const REPEAT_KEYS = Object.freeze([
  "requestedCount",
  "attemptedRuns",
  "passedRuns",
  "identical",
  "observationFieldsIdentical",
  "checksumIdentical",
]);
const MESSAGE_KEYS = Object.freeze([
  "phase",
  "messageName",
  "messageCode",
  "flagsBits",
  "flags",
  "normalizedLabel",
  "compositionString",
  "resultString",
  "cursorReported",
  "cursorPosition",
]);
const DISPATCH_KEYS = Object.freeze([
  "phase",
  "messageName",
  "messageCode",
  "flagsBits",
  "flags",
  "returnCode",
  "normalizedLabel",
]);
const OBSERVATION_KEYS = Object.freeze([
  "window",
  "tsf",
  "focus",
  "imeState",
  "keyInput",
  "messages",
  "shim",
  "composition",
  "commit",
  "cancel",
  "cleanup",
]);
const NORMALIZED_FLAG_MASK =
  GCS_COMPSTR_BIT |
  GCS_CURSORPOS_BIT |
  GCS_RESULTSTR_BIT |
  WINDOWS_FLAG_CANCEL_BIT;

function require(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonEmpty(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function requireKeys(object, keys, file, label) {
  require(isRecord(object), `${file}: ${label} must be an object`);
  requireExactKeys(object, keys, file, label);
}

function requireExactKeys(object, keys, file, label) {
  const actual = Object.keys(object).sort();
  const expected = [...keys].sort();
  require(
    canonicalJson(actual) === canonicalJson(expected),
    `${file}: ${label} keys must be exactly ${expected.join(", ")}`,
  );
}

function requireExactValue(actual, expected, file, label) {
  require(
    canonicalJson(actual) === canonicalJson(expected),
    `${file}: ${label} must match the pinned value`,
  );
}

function requireStringArray(value, file, label, expected) {
  require(
    Array.isArray(value) && value.every(item => typeof item === "string"),
    `${file}: ${label} must be an array of strings`,
  );
  if (expected !== undefined) {
    requireExactValue(value, expected, file, label);
  }
}

function requireNonNegativeInteger(value, file, label) {
  require(
    Number.isInteger(value) && value >= 0,
    `${file}: ${label} must be a non-negative integer`,
  );
}

function requireIsoTimestamp(value, file, label) {
  require(
    nonEmpty(value) && Number.isFinite(Date.parse(value)),
    `${file}: ${label} must be an ISO timestamp`,
  );
}

function validateEnvironment(environment, file, label = "environment") {
  requireKeys(environment, ENVIRONMENT_KEYS, file, label);
  for (const key of ENVIRONMENT_KEYS) {
    require(
      nonEmpty(environment[key]),
      `${file}: ${label}.${key} must be a non-empty string`,
    );
  }
  return environment;
}

function flagNames(bits) {
  const names = [];
  if ((bits & GCS_COMPSTR_BIT) !== 0) {
    names.push("GCS_COMPSTR");
  }
  if ((bits & GCS_CURSORPOS_BIT) !== 0) {
    names.push("GCS_CURSORPOS");
  }
  if ((bits & GCS_RESULTSTR_BIT) !== 0) {
    names.push("GCS_RESULTSTR");
  }
  if ((bits & WINDOWS_FLAG_CANCEL_BIT) !== 0) {
    names.push("CANCEL");
  }
  return names;
}

function messageNameForCode(code) {
  if (code === WM_IME_STARTCOMPOSITION_CODE) {
    return WM_IME_STARTCOMPOSITION_NAME;
  }
  if (code === WM_IME_COMPOSITION_CODE) {
    return WM_IME_COMPOSITION_NAME;
  }
  if (code === WM_IME_ENDCOMPOSITION_CODE) {
    return WM_IME_ENDCOMPOSITION_NAME;
  }
  return null;
}

function expectedLabelForMessage(message) {
  if (message.messageName === WM_IME_STARTCOMPOSITION_NAME) {
    return "start";
  }
  if (message.messageName === WM_IME_ENDCOMPOSITION_NAME) {
    return (message.flagsBits & WINDOWS_FLAG_CANCEL_BIT) !== 0
      ? "cancel"
      : "end-composition";
  }
  if (message.messageName === WM_IME_COMPOSITION_NAME) {
    if ((message.flagsBits & GCS_RESULTSTR_BIT) !== 0) {
      return "commit";
    }
    if (
      (message.flagsBits & (GCS_COMPSTR_BIT | GCS_CURSORPOS_BIT)) !== 0
    ) {
      return "update";
    }
  }
  return "";
}

function validateMessageShape(message, file, label) {
  requireKeys(message, MESSAGE_KEYS, file, label);
  require(
    messageNameForCode(message.messageCode) === message.messageName,
    `${file}: ${label} messageCode/messageName mismatch`,
  );
  require(
    Number.isInteger(message.flagsBits) &&
      message.flagsBits >= 0 &&
      (message.flagsBits & ~NORMALIZED_FLAG_MASK) === 0,
    `${file}: ${label}.flagsBits must contain only normalized GMEM flags`,
  );
  require(
    message.messageName !== WM_IME_STARTCOMPOSITION_NAME ||
      message.flagsBits === 0,
    `${file}: ${label} STARTCOMPOSITION flagsBits must be zero`,
  );
  require(
    message.messageName !== WM_IME_ENDCOMPOSITION_NAME ||
      (message.flagsBits & ~WINDOWS_FLAG_CANCEL_BIT) === 0,
    `${file}: ${label} ENDCOMPOSITION flagsBits must contain only CANCEL`,
  );
  requireStringArray(message.flags, file, `${label}.flags`, flagNames(message.flagsBits));
  require(
    message.normalizedLabel === expectedLabelForMessage(message),
    `${file}: ${label}.normalizedLabel must match the WM_IME message mapping`,
  );
  require(
    typeof message.compositionString === "string" &&
      message.compositionString.length <= 4096 &&
      typeof message.resultString === "string" &&
      message.resultString.length <= 4096,
    `${file}: ${label} composition/result strings must be bounded strings`,
  );
  require(
    typeof message.cursorReported === "boolean",
    `${file}: ${label}.cursorReported must be boolean`,
  );
  require(
    Number.isInteger(message.cursorPosition),
    `${file}: ${label}.cursorPosition must be integer`,
  );
}

function uniqueLabels(messages) {
  const labels = [];
  for (const message of messages) {
    if (message.normalizedLabel && !labels.includes(message.normalizedLabel)) {
      labels.push(message.normalizedLabel);
    }
  }
  return labels;
}

function validateDispatchEvent(event, file, label) {
  requireKeys(event, DISPATCH_KEYS, file, label);
  require(
    event.phase === "commit" || event.phase === "cancel",
    `${file}: ${label}.phase must be commit or cancel`,
  );
  require(
    messageNameForCode(event.messageCode) === event.messageName,
    `${file}: ${label} messageCode/messageName mismatch`,
  );
  require(
    Number.isInteger(event.flagsBits) &&
      event.flagsBits >= 0 &&
      (event.flagsBits & ~NORMALIZED_FLAG_MASK) === 0,
    `${file}: ${label}.flagsBits must contain only normalized flags`,
  );
  requireStringArray(event.flags, file, `${label}.flags`, flagNames(event.flagsBits));
  require(
    ALLOWED_EVENT_LABELS.includes(event.normalizedLabel),
    `${file}: ${label}.normalizedLabel must be an allowed engine event label`,
  );
  require(
    event.normalizedLabel === expectedLabelForMessage(event),
    `${file}: ${label}.normalizedLabel must match the WndProc mapping`,
  );
  require(
    event.returnCode === MOUI_IME_OK,
    `${file}: ${label}.returnCode must be MOUI_IME_OK`,
  );
}

function validateWindowObservation(window, file) {
  requireKeys(
    window,
    [
      "className",
      "title",
      "visible",
      "bounds",
      "edit",
    ],
    file,
    "window",
  );
  require(window.className === WINDOW_CLASS_NAME, `${file}: window.className mismatch`);
  require(window.title === WINDOW_TITLE, `${file}: window.title mismatch`);
  require(window.visible === true, `${file}: window.visible must be true`);
  requireExactValue(window.bounds, WINDOW_POSITION, file, "window.bounds");
  requireKeys(
    window.edit,
    [
      "className",
      "visible",
      "bounds",
      "initialText",
      "initialTextUtf16Units",
      "textStoreObserved",
      "commitText",
      "subclassInstalled",
    ],
    file,
    "window.edit",
  );
  require(window.edit.className === EDIT_CLASS_NAME, `${file}: window.edit.className mismatch`);
  require(window.edit.visible === true, `${file}: window.edit.visible must be true`);
  requireExactValue(window.edit.bounds, EDIT_POSITION, file, "window.edit.bounds");
  require(window.edit.initialText === INITIAL_EDIT_TEXT, `${file}: window.edit.initialText mismatch`);
  require(
    window.edit.initialTextUtf16Units === INITIAL_EDIT_TEXT_UTF16_UNITS,
    `${file}: window.edit.initialTextUtf16Units mismatch`,
  );
  require(
    window.edit.textStoreObserved === true,
    `${file}: window.edit.textStoreObserved must be true`,
  );
  require(
    typeof window.edit.commitText === "string" && window.edit.commitText.length > 0,
    `${file}: window.edit.commitText must be non-empty`,
  );
  require(
    window.edit.subclassInstalled === true,
    `${file}: window.edit.subclassInstalled must be true`,
  );
}

function validateTsfObservation(tsf, file) {
  requireKeys(
    tsf,
    [
      "enumerationAttempted",
      "enumerationSucceeded",
      "languageListCount",
      "profileCount",
      "activeInputProcessorProfileCount",
      "targetProfileFound",
      "targetProfileIsMicrosoftIme",
      "targetProfileDescription",
      "targetLanguageIdHex",
      "targetProfileClsid",
      "targetProfileGuid",
      "keyboardCategoryGuid",
      "targetProfileType",
      "keyboardLayoutLoadAttempted",
      "keyboardLayoutLoadReturn",
      "profileActivationAttempted",
      "profileActivationSucceeded",
      "activeProfileVerifiedTarget",
      "activeProfileDescription",
      "activeKeyboardLayoutKlid",
      "targetKeyboardLayoutHeld",
      "enumerationMethod",
      "activationMethod",
    ],
    file,
    "tsf",
  );
  for (const key of [
    "enumerationAttempted",
    "enumerationSucceeded",
    "targetProfileFound",
    "targetProfileIsMicrosoftIme",
    "keyboardLayoutLoadAttempted",
    "keyboardLayoutLoadReturn",
    "profileActivationAttempted",
    "profileActivationSucceeded",
    "activeProfileVerifiedTarget",
    "targetKeyboardLayoutHeld",
  ]) {
    require(tsf[key] === true, `${file}: tsf.${key} must be true`);
  }
  require(
    Number.isInteger(tsf.languageListCount) && tsf.languageListCount > 0,
    `${file}: tsf.languageListCount must be positive`,
  );
  require(
    Number.isInteger(tsf.profileCount) && tsf.profileCount > 0,
    `${file}: tsf.profileCount must be positive`,
  );
  require(
    Number.isInteger(tsf.activeInputProcessorProfileCount) &&
      tsf.activeInputProcessorProfileCount > 0,
    `${file}: tsf.activeInputProcessorProfileCount must be positive`,
  );
  require(
    nonEmpty(tsf.targetProfileDescription),
    `${file}: tsf.targetProfileDescription must be non-empty`,
  );
  require(tsf.targetLanguageIdHex === TARGET_LANGUAGE_ID_HEX, `${file}: tsf.targetLanguageIdHex mismatch`);
  require(tsf.targetProfileClsid === TARGET_PROFILE_CLSID, `${file}: tsf.targetProfileClsid mismatch`);
  require(tsf.targetProfileGuid === TARGET_PROFILE_GUID, `${file}: tsf.targetProfileGuid mismatch`);
  require(tsf.keyboardCategoryGuid === KEYBOARD_CATEGORY_GUID, `${file}: tsf.keyboardCategoryGuid mismatch`);
  require(tsf.targetProfileType === TARGET_PROFILE_TYPE, `${file}: tsf.targetProfileType mismatch`);
  require(
    nonEmpty(tsf.activeProfileDescription),
    `${file}: tsf.activeProfileDescription must be non-empty`,
  );
  require(
    tsf.activeKeyboardLayoutKlid === INPUT_LAYOUT_KLID,
    `${file}: tsf.activeKeyboardLayoutKlid mismatch`,
  );
  require(tsf.enumerationMethod === TSF_ENUMERATION_METHOD, `${file}: tsf.enumerationMethod mismatch`);
  require(tsf.activationMethod === ACTIVATION_METHOD, `${file}: tsf.activationMethod mismatch`);
}

function validateFocusObservation(focus, file) {
  requireKeys(
    focus,
    [
      "activationMethod",
      "maxAttempts",
      "retryIntervalMs",
      "budgetMs",
      "foregroundWindowMatches",
      "focusOnEdit",
      "himcObserved",
      "windowVisible",
    ],
    file,
    "focus",
  );
  require(focus.activationMethod === ACTIVATION_METHOD, `${file}: focus.activationMethod mismatch`);
  require(focus.maxAttempts === MAX_ACTIVATION_ATTEMPTS, `${file}: focus.maxAttempts mismatch`);
  require(
    focus.retryIntervalMs === ACTIVATION_RETRY_INTERVAL_MS,
    `${file}: focus.retryIntervalMs mismatch`,
  );
  require(focus.budgetMs === ACTIVATION_BUDGET_MS, `${file}: focus.budgetMs mismatch`);
  for (const key of [
    "foregroundWindowMatches",
    "focusOnEdit",
    "himcObserved",
    "windowVisible",
  ]) {
    require(focus[key] === true, `${file}: focus.${key} must be true`);
  }
}

function validateImeStateObservation(imeState, file) {
  requireKeys(
    imeState,
    [
      "configured",
      "openStatusObserved",
      "conversionStatusObserved",
      "conversionMode",
    ],
    file,
    "imeState",
  );
  for (const key of [
    "configured",
    "openStatusObserved",
    "conversionStatusObserved",
  ]) {
    require(imeState[key] === true, `${file}: imeState.${key} must be true`);
  }
  require(
    Number.isInteger(imeState.conversionMode) &&
      imeState.conversionMode >= 0 &&
      (imeState.conversionMode & 0x1) === 0x1 &&
      (imeState.conversionMode & 0x10) === 0x10,
    `${file}: imeState.conversionMode must include native and romaji modes`,
  );
}

function validateKeySequence(sequence, expectedSequence, file, label) {
  require(
    Array.isArray(sequence) &&
      sequence.length === expectedSequence.length,
    `${file}: ${label} must contain ${expectedSequence.length} keys`,
  );
  for (let index = 0; index < expectedSequence.length; index += 1) {
    const key = sequence[index];
    const expected = expectedSequence[index];
    requireKeys(key, ["keyName", "virtualKey", "returned"], file, `${label}[${index}]`);
    require(key.keyName === expected.keyName, `${file}: ${label}[${index}].keyName mismatch`);
    require(key.virtualKey === expected.virtualKey, `${file}: ${label}[${index}].virtualKey mismatch`);
    require(
      key.returned === KEY_SEND_INPUT_RETURN_EXPECTED,
      `${file}: ${label}[${index}].returned must be ${KEY_SEND_INPUT_RETURN_EXPECTED}`,
    );
  }
}

function validateKeyInputObservation(keyInput, file) {
  requireKeys(keyInput, ["commit", "cancel"], file, "keyInput");
  for (const phase of ["commit", "cancel"]) {
    const value = keyInput[phase];
    requireKeys(
      value,
      [
        "injectionMethod",
        "expectedReturnPerKey",
        "sequence",
        "count",
        "allReturnedExpected",
      ],
      file,
      `keyInput.${phase}`,
    );
    require(
      value.injectionMethod === KEY_INJECTION_METHOD,
      `${file}: keyInput.${phase}.injectionMethod mismatch`,
    );
    require(
      value.expectedReturnPerKey === KEY_SEND_INPUT_RETURN_EXPECTED,
      `${file}: keyInput.${phase}.expectedReturnPerKey mismatch`,
    );
    require(
      value.count === value.sequence.length &&
        value.count ===
          (phase === "commit" ? COMMIT_KEY_SEQUENCE.length : CANCEL_KEY_SEQUENCE.length),
      `${file}: keyInput.${phase}.count mismatch`,
    );
    require(
      value.allReturnedExpected === true,
      `${file}: keyInput.${phase}.allReturnedExpected must be true`,
    );
    validateKeySequence(
      value.sequence,
      phase === "commit" ? COMMIT_KEY_SEQUENCE : CANCEL_KEY_SEQUENCE,
      file,
      `keyInput.${phase}.sequence`,
    );
  }
}

function validateMessagesObservation(messages, file) {
  requireKeys(
    messages,
    [
      "captureMethod",
      "maxCapturedMessages",
      "overflow",
      "markers",
      "cancelMarkers",
      "commit",
      "cancel",
    ],
    file,
    "messages",
  );
  require(
    messages.captureMethod === MESSAGE_CAPTURE_METHOD,
    `${file}: messages.captureMethod mismatch`,
  );
  require(
    messages.maxCapturedMessages === MAX_CAPTURED_MESSAGES,
    `${file}: messages.maxCapturedMessages mismatch`,
  );
  require(messages.overflow === false, `${file}: messages.overflow must be false`);
  require(Array.isArray(messages.commit), `${file}: messages.commit must be an array`);
  require(Array.isArray(messages.cancel), `${file}: messages.cancel must be an array`);
  require(
    messages.commit.length > 0 && messages.commit.length <= MAX_CAPTURED_MESSAGES,
    `${file}: messages.commit must contain bounded observed messages`,
  );
  require(
    messages.cancel.length <= MAX_CAPTURED_MESSAGES,
    `${file}: messages.cancel must be bounded`,
  );
  for (const phase of ["commit", "cancel"]) {
    for (let index = 0; index < messages[phase].length; index += 1) {
      const message = messages[phase][index];
      validateMessageShape(message, file, `messages.${phase}[${index}]`);
      require(
        message.phase === phase,
        `${file}: messages.${phase}[${index}].phase must be ${phase}`,
      );
    }
  }
  requireStringArray(messages.markers, file, "messages.markers", uniqueLabels(messages.commit));
  requireStringArray(
    messages.cancelMarkers,
    file,
    "messages.cancelMarkers",
    uniqueLabels(messages.cancel),
  );
  for (const marker of EXPECTED_MESSAGE_MARKERS) {
    require(
      messages.markers.includes(marker),
      `${file}: messages.markers must include ${marker}`,
    );
  }
  require(
    messages.commit.some(message => message.normalizedLabel === "start"),
    `${file}: messages.commit must contain a real start marker`,
  );
  require(
    messages.commit.some(
      message =>
        message.normalizedLabel === "update" &&
        message.messageName === WM_IME_COMPOSITION_NAME &&
        (message.flagsBits & (GCS_COMPSTR_BIT | GCS_CURSORPOS_BIT)) !== 0,
    ),
    `${file}: messages.commit must contain a real composition update marker`,
  );
  require(
    messages.commit.some(
      message =>
        message.normalizedLabel === "commit" &&
        message.messageName === WM_IME_COMPOSITION_NAME &&
        (message.flagsBits & GCS_RESULTSTR_BIT) !== 0 &&
        message.resultString.length > 0,
    ),
    `${file}: messages.commit must contain a real non-empty commit marker`,
  );
  require(
    messages.commit.some(
      message =>
        message.normalizedLabel === "end-composition" &&
        message.messageName === WM_IME_ENDCOMPOSITION_NAME,
    ),
    `${file}: messages.commit must contain a real end-composition marker`,
  );
}

function validateShimObservation(shim, file) {
  requireKeys(
    shim,
    [
      "handleAttached",
      "attachReason",
      "mappedReason",
      "dispatchEvents",
      "acceptedCount",
      "rejectedCount",
      "unavailableCount",
      "invalidCount",
      "normalizedLabels",
      "engineAcceptedEvents",
    ],
    file,
    "shim",
  );
  require(shim.handleAttached === true, `${file}: shim.handleAttached must be true`);
  require(shim.attachReason === SHIM_ATTACH_REASON, `${file}: shim.attachReason mismatch`);
  require(shim.mappedReason === SHIM_MAPPED_REASON, `${file}: shim.mappedReason mismatch`);
  require(
    Array.isArray(shim.dispatchEvents) && shim.dispatchEvents.length > 0,
    `${file}: shim.dispatchEvents must contain observed dispatch events`,
  );
  for (let index = 0; index < shim.dispatchEvents.length; index += 1) {
    validateDispatchEvent(shim.dispatchEvents[index], file, `shim.dispatchEvents[${index}]`);
  }
  require(
    shim.acceptedCount === shim.dispatchEvents.length,
    `${file}: shim.acceptedCount must equal dispatchEvents length`,
  );
  require(shim.rejectedCount === 0, `${file}: shim.rejectedCount must be zero`);
  require(shim.unavailableCount === 0, `${file}: shim.unavailableCount must be zero`);
  require(shim.invalidCount === 0, `${file}: shim.invalidCount must be zero`);
  const labels = [];
  for (const event of shim.dispatchEvents) {
    if (!labels.includes(event.normalizedLabel)) {
      labels.push(event.normalizedLabel);
    }
  }
  requireStringArray(shim.normalizedLabels, file, "shim.normalizedLabels", labels);
  require(
    shim.engineAcceptedEvents === true,
    `${file}: shim.engineAcceptedEvents must be true`,
  );
  const commitLabels = shim.dispatchEvents
    .filter(event => event.phase === "commit")
    .map(event => event.normalizedLabel);
  for (const marker of EXPECTED_MESSAGE_MARKERS) {
    require(
      commitLabels.includes(marker),
      `${file}: shim commit dispatch events must include ${marker}`,
    );
  }
}

function validateCompositionObservation(composition, messages, file) {
  requireKeys(
    composition,
    [
      "nonEmpty",
      "compositionString",
      "readbackObserved",
      "readbackMatchesLastUpdate",
      "nonEmptyUpdateCount",
      "cursorReported",
      "cursorPosition",
    ],
    file,
    "composition",
  );
  require(composition.nonEmpty === true, `${file}: composition.nonEmpty must be true`);
  require(
    typeof composition.compositionString === "string" &&
      composition.compositionString.length > 0,
    `${file}: composition.compositionString must be non-empty`,
  );
  require(
    composition.readbackObserved === true,
    `${file}: composition.readbackObserved must be true`,
  );
  require(
    composition.readbackMatchesLastUpdate === true,
    `${file}: composition.readbackMatchesLastUpdate must be true`,
  );
  require(
    Number.isInteger(composition.nonEmptyUpdateCount) &&
      composition.nonEmptyUpdateCount > 0,
    `${file}: composition.nonEmptyUpdateCount must be positive`,
  );
  require(
    composition.cursorReported === true,
    `${file}: composition.cursorReported must be true; cursor presence is mandatory`,
  );
  require(
    Number.isInteger(composition.cursorPosition) && composition.cursorPosition >= 0,
    `${file}: composition.cursorPosition must be a reported non-negative integer`,
  );
  const updates = messages.commit.filter(
    message =>
      message.normalizedLabel === "update" && message.compositionString.length > 0,
  );
  require(updates.length > 0, `${file}: composition requires non-empty update readback messages`);
  const last = updates[updates.length - 1];
  require(
    composition.compositionString === last.compositionString,
    `${file}: composition.compositionString must match the last non-empty update readback`,
  );
  require(
    updates.some(message => message.cursorReported === true),
    `${file}: composition update messages must report a cursor position`,
  );
}

function validateCommitObservation(commit, messages, file) {
  requireKeys(
    commit,
    [
      "nonEmpty",
      "commitMessageObserved",
      "resultString",
      "editTextObserved",
      "editText",
      "expectedEditText",
      "editTextMatchesExpected",
    ],
    file,
    "commit",
  );
  require(commit.nonEmpty === true, `${file}: commit.nonEmpty must be true`);
  require(commit.commitMessageObserved === true, `${file}: commit.commitMessageObserved must be true`);
  require(
    typeof commit.resultString === "string" && commit.resultString.length > 0,
    `${file}: commit.resultString must be non-empty`,
  );
  require(commit.editTextObserved === true, `${file}: commit.editTextObserved must be true`);
  const expectedText = INITIAL_EDIT_TEXT + commit.resultString;
  require(
    commit.expectedEditText === expectedText,
    `${file}: commit.expectedEditText must equal initial text plus committed string`,
  );
  require(
    commit.editText === expectedText,
    `${file}: commit.editText must equal initial text plus committed string`,
  );
  require(
    commit.editTextMatchesExpected === true,
    `${file}: commit.editTextMatchesExpected must be true`,
  );
  const commitMessages = messages.commit.filter(message => message.normalizedLabel === "commit");
  require(commitMessages.length > 0, `${file}: messages.commit must include a commit message`);
  const last = commitMessages[commitMessages.length - 1];
  require(
    last.resultString === commit.resultString,
    `${file}: commit.resultString must match the last commit message readback`,
  );
}

function validateCancelObservation(cancel, messages, commit, window, file) {
  requireKeys(
    cancel,
    [
      "compositionReadObserved",
      "compositionCleared",
      "postCancelCompositionString",
      "editTextObserved",
      "editTextUnchanged",
      "postCancelEditText",
      "markerObserved",
    ],
    file,
    "cancel",
  );
  require(
    cancel.compositionReadObserved === true,
    `${file}: cancel.compositionReadObserved must be true`,
  );
  require(
    cancel.compositionCleared === true,
    `${file}: cancel.compositionCleared must be true; Escape must clear composition`,
  );
  require(
    cancel.postCancelCompositionString === "",
    `${file}: cancel.postCancelCompositionString must be empty after cancel`,
  );
  require(cancel.editTextObserved === true, `${file}: cancel.editTextObserved must be true`);
  require(
    cancel.editTextUnchanged === true,
    `${file}: cancel.editTextUnchanged must be true`,
  );
  require(
    cancel.postCancelEditText === commit.editText,
    `${file}: cancel.postCancelEditText must equal the committed edit text`,
  );
  const markerObserved = messages.cancel.some(
    message =>
      message.normalizedLabel === "cancel" ||
      message.normalizedLabel === "end-composition",
  );
  require(
    cancel.markerObserved === markerObserved,
    `${file}: cancel.markerObserved must match observed cancel-phase messages`,
  );
  require(
    window.edit.commitText === commit.editText,
    `${file}: window.edit.commitText must equal the committed edit text`,
  );
}

function validateCleanupObservation(cleanup, file) {
  requireKeys(
    cleanup,
    [
      "cleanupComplete",
      "subclassRestored",
      "windowDestroyed",
      "editDestroyed",
      "classUnregistered",
      "threadInputDetached",
      "shimDisposed",
      "tsfReleased",
      "comUninitialized",
    ],
    file,
    "cleanup",
  );
  for (const key of Object.keys(cleanup)) {
    require(cleanup[key] === true, `${file}: cleanup.${key} must be true`);
  }
}

export function validateObservation(observation, file = "<observation>") {
  requireKeys(observation, OBSERVATION_KEYS, file, "observation");
  validateWindowObservation(observation.window, `${file}: window`);
  validateTsfObservation(observation.tsf, `${file}: tsf`);
  validateFocusObservation(observation.focus, `${file}: focus`);
  validateImeStateObservation(observation.imeState, `${file}: imeState`);
  validateKeyInputObservation(observation.keyInput, `${file}: keyInput`);
  validateMessagesObservation(observation.messages, `${file}: messages`);
  validateShimObservation(observation.shim, `${file}: shim`);
  validateCompositionObservation(
    observation.composition,
    observation.messages,
    `${file}: composition`,
  );
  validateCommitObservation(observation.commit, observation.messages, `${file}: commit`);
  validateCancelObservation(
    observation.cancel,
    observation.messages,
    observation.commit,
    observation.window,
    `${file}: cancel`,
  );
  validateCleanupObservation(observation.cleanup, `${file}: cleanup`);
  return observation;
}

function expectedPassedRepeat() {
  return {
    requestedCount: EXPECTED_REPEAT_RUN_COUNT,
    attemptedRuns: EXPECTED_REPEAT_RUN_COUNT,
    passedRuns: EXPECTED_REPEAT_RUN_COUNT,
    identical: true,
    observationFieldsIdentical: true,
    checksumIdentical: true,
  };
}

function expectedSkippedRepeat() {
  return {
    requestedCount: EXPECTED_REPEAT_RUN_COUNT,
    attemptedRuns: 0,
    passedRuns: 0,
    identical: false,
    observationFieldsIdentical: false,
    checksumIdentical: false,
  };
}

function validateRepeatMetadata(repeat, expected, file) {
  requireKeys(repeat, REPEAT_KEYS, file, "repeat");
  requireExactValue(repeat, expected, file, "repeat");
  requireNonNegativeInteger(repeat.requestedCount, file, "repeat.requestedCount");
  requireNonNegativeInteger(repeat.attemptedRuns, file, "repeat.attemptedRuns");
  requireNonNegativeInteger(repeat.passedRuns, file, "repeat.passedRuns");
}

function validatePassedRun(run, index, file) {
  requireKeys(run, RUN_KEYS, file, `runs[${index}]`);
  require(run.runIndex === index + 1, `${file}: runs[${index}].runIndex mismatch`);
  require(run.status === "passed", `${file}: runs[${index}].status must be passed`);
  require(
    run.reason === PASSED_REASON,
    `${file}: runs[${index}].reason must match the bounded observation reason`,
  );
  require(
    run.skippedStage === null && run.failureStage === null,
    `${file}: runs[${index}] passed run must not record skip/failure stages`,
  );
  require(
    run.exitCode === 0 && run.signal === null && run.timedOut === false,
    `${file}: runs[${index}] must record a bounded clean exit`,
  );
  for (const key of [
    "executable",
    "artifactDir",
    "nativeJsonPath",
    "stdoutLog",
    "stderrLog",
  ]) {
    require(nonEmpty(run[key]), `${file}: runs[${index}].${key} must be a non-empty path`);
  }
  require(
    run.artifactDir !== run.nativeJsonPath &&
      run.nativeJsonPath !== run.stdoutLog &&
      run.stdoutLog !== run.stderrLog,
    `${file}: runs[${index}] paths must be distinct`,
  );
  validateObservation(run.observation, `${file}: runs[${index}].observation`);
  require(
    run.observationChecksum === observationChecksum(run.observation),
    `${file}: runs[${index}].observationChecksum mismatch`,
  );
}

function validatePassedReport(report, file) {
  validateObservation(report.observation, `${file}: observation`);
  require(
    report.reason === PASSED_REASON,
    `${file}: passed report reason must match the bounded observation reason`,
  );
  require(
    report.skippedStage === null && report.failureStage === null,
    `${file}: passed report must not carry skippedStage or failureStage`,
  );
  requireExactValue(report.claims, PASSED_CLAIMS, file, "claims");
  require(
    Array.isArray(report.runs) && report.runs.length === EXPECTED_REPEAT_RUN_COUNT,
    `${file}: passed report must contain exactly two repeat runs`,
  );
  for (let index = 0; index < report.runs.length; index += 1) {
    validatePassedRun(report.runs[index], index, file);
  }
  validateRepeatMetadata(report.repeat, expectedPassedRepeat(), file);
  const first = canonicalJson(report.runs[0].observation);
  const second = canonicalJson(report.runs[1].observation);
  require(first === second, `${file}: repeat run observations must be identical`);
  require(
    first === canonicalJson(report.observation),
    `${file}: top-level observation must equal both repeat run observations`,
  );
  const checksum = observationChecksum(report.observation);
  require(
    report.observationChecksum === checksum &&
      report.runs.every(run => run.observationChecksum === checksum),
    `${file}: observationChecksum must match every normalized observation`,
  );
}

function validateSkippedReport(report, file) {
  require(
    ALL_SKIP_STAGE_IDS.includes(report.skippedStage),
    `${file}: skipped report must identify a known skip stage`,
  );
  require(
    report.failureStage === null,
    `${file}: skipped report must not record a failureStage`,
  );
  require(
    report.reason === ALL_SKIP_STAGES[report.skippedStage],
    `${file}: skipped report reason must exactly match the skip stage reason`,
  );
  requireExactValue(report.claims, ALL_FALSE_CLAIMS, file, "claims");
  require(
    report.observation === null && report.observationChecksum === null,
    `${file}: skipped report must not carry an observation or checksum`,
  );
  require(
    Array.isArray(report.runs) && report.runs.length === 0,
    `${file}: skipped report must not contain attempted runs`,
  );
  validateRepeatMetadata(report.repeat, expectedSkippedRepeat(), file);
}

export function validateReportObject(report, file = "<report>") {
  requireKeys(report, REPORT_KEYS, file, "report");
  require(
    report.schemaVersion === REPORT_SCHEMA_VERSION &&
      report.kind === REPORT_KIND,
    `${file}: report schemaVersion/kind mismatch`,
  );
  require(report.platform === "windows", `${file}: platform must be windows`);
  require(
    ["passed", "skipped", "failed"].includes(report.status),
    `${file}: status must be passed, skipped, or failed`,
  );
  require(
    report.route === ROUTE &&
      report.probeSource === PROBE_SOURCE &&
      report.shimSource === SHIM_SOURCE &&
      report.engineSource === ENGINE_SOURCE &&
      report.buildRoute === BUILD_ROUTE &&
      report.deliveryRoute === DELIVERY_ROUTE &&
      report.evidenceClass === EVIDENCE_CLASS,
    `${file}: report must pin the checked-in route, sources, delivery route, and class`,
  );
  require(
    report.evidenceBoundary === EVIDENCE_BOUNDARY,
    `${file}: evidenceBoundary must be exactly ${EVIDENCE_BOUNDARY}`,
  );
  require(report.checksumAlgorithm === CHECKSUM_ALGORITHM, `${file}: checksumAlgorithm mismatch`);
  require(report.checksumScope === CHECKSUM_SCOPE, `${file}: checksumScope mismatch`);
  require(nonEmpty(report.artifactDir), `${file}: artifactDir must be non-empty`);
  validateEnvironment(report.environment, file);
  requireIsoTimestamp(report.generatedAt, file, "generatedAt");
  require(
    nonEmpty(report.command) && report.command.includes(ROUTE),
    `${file}: command must name the probe route`,
  );
  require(Array.isArray(report.runs), `${file}: runs must be an array`);
  if (report.status === "failed") {
    throw new Error(
      `${file}: Windows TSF composition probe failed at ${report.failureStage ?? "unknown"}: ${report.reason ?? "no reason"}`,
    );
  }
  if (report.status === "skipped") {
    validateSkippedReport(report, file);
    return report;
  }
  validatePassedReport(report, file);
  return report;
}

export function validateNativeReportObject(nativeReport, file = "<native-report>") {
  requireKeys(nativeReport, NATIVE_REPORT_KEYS, file, "native report");
  require(
    nativeReport.schemaVersion === NATIVE_REPORT_SCHEMA_VERSION &&
      nativeReport.kind === NATIVE_REPORT_KIND,
    `${file}: native report schemaVersion/kind mismatch`,
  );
  require(nativeReport.platform === "windows", `${file}: native report platform mismatch`);
  require(
    nativeReport.route === ROUTE &&
      nativeReport.source === PROBE_SOURCE &&
      nativeReport.buildRoute === BUILD_ROUTE &&
      nativeReport.evidenceBoundary === EVIDENCE_BOUNDARY,
    `${file}: native report must pin route, source, build route, and boundary`,
  );
  if (nativeReport.status === "skipped") {
    require(
      PROBE_SKIP_STAGE_IDS.includes(nativeReport.skippedStage),
      `${file}: native skipped report must identify a known probe skip stage`,
    );
    require(
      nativeReport.failureStage === null,
      `${file}: native skipped report must not record a failureStage`,
    );
    require(
      nativeReport.reason === PROBE_SKIP_STAGES[nativeReport.skippedStage],
      `${file}: native skipped report reason must exactly match the skip stage reason`,
    );
    require(
      nativeReport.observation === null,
      `${file}: native skipped report must not carry an observation`,
    );
    return nativeReport;
  }
  if (nativeReport.status === "failed") {
    require(
      PROBE_FAILURE_STAGE_IDS.includes(nativeReport.failureStage),
      `${file}: native failed report must identify a known probe failure stage`,
    );
    require(
      nativeReport.skippedStage === null,
      `${file}: native failed report must not record a skippedStage`,
    );
    require(
      nativeReport.reason === PROBE_FAILURE_STAGES[nativeReport.failureStage],
      `${file}: native failed report reason must exactly match the failure stage reason`,
    );
    require(nativeReport.observation === null, `${file}: native failed report must not carry an observation`);
    throw new Error(
      `${file}: native Windows TSF composition probe failed at ${nativeReport.failureStage}: ${nativeReport.reason}`,
    );
  }
  require(nativeReport.status === "passed", `${file}: invalid native status`);
  require(
    nativeReport.reason === PASSED_REASON,
    `${file}: native passed report reason must match the pinned observation reason`,
  );
  require(
    nativeReport.skippedStage === null && nativeReport.failureStage === null,
    `${file}: native passed report must not carry skip/failure stages`,
  );
  validateObservation(nativeReport.observation, `${file}: observation`);
  return nativeReport;
}

export function validateBuildReportObject(buildReport, file = "<build-report>") {
  requireKeys(buildReport, BUILD_REPORT_KEYS, file, "build report");
  require(
    buildReport.schemaVersion === BUILD_REPORT_SCHEMA_VERSION &&
      buildReport.kind === BUILD_REPORT_KIND &&
      buildReport.platform === "windows",
    `${file}: build report schemaVersion/kind/platform mismatch`,
  );
  require(
    buildReport.route === BUILD_ROUTE &&
      buildReport.probeSource === PROBE_SOURCE &&
      buildReport.shimSource === SHIM_SOURCE &&
      buildReport.engineSource === ENGINE_SOURCE &&
      buildReport.evidenceBoundary === EVIDENCE_BOUNDARY,
    `${file}: build report route/source/boundary mismatch`,
  );
  requireKeys(buildReport.compile, COMPILE_KEYS, file, "compile");
  const compile = buildReport.compile;
  require(
    compile.compiler === "cl.exe" &&
      compile.linker === "link.exe" &&
      compile.engineSource === ENGINE_SOURCE &&
      compile.shimSource === SHIM_SOURCE &&
      compile.probeSource === PROBE_SOURCE &&
      compile.executable === PROBE_EXECUTABLE &&
      compile.log === BUILD_LOG_PATH,
    `${file}: compile must pin compiler, linker, sources, executable, and log`,
  );
  requireStringArray(
    compile.systemLibraries,
    file,
    "compile.systemLibraries",
    EXPECTED_SYSTEM_LIBRARIES,
  );
  validateEnvironment(buildReport.environment, file);
  requireIsoTimestamp(buildReport.generatedAt, file, "generatedAt");
  requireExactValue(buildReport.claims, ALL_FALSE_CLAIMS, file, "claims");
  if (buildReport.status === "failed") {
    throw new Error(
      `${file}: Windows TSF probe build failed at ${buildReport.failureStage ?? "unknown"}: ${buildReport.reason ?? "no reason"}`,
    );
  }
  if (buildReport.status === "skipped") {
    require(
      BUILD_SKIP_STAGE_IDS.includes(buildReport.skippedStage),
      `${file}: build skipped report must identify a known build skip stage`,
    );
    require(
      buildReport.failureStage === null &&
        buildReport.reason === BUILD_SKIP_STAGES[buildReport.skippedStage],
      `${file}: build skipped stage/reason mismatch`,
    );
    require(
      compile.status === "skipped" &&
        compile.executableBuilt === false &&
        compile.linked === false,
      `${file}: build skipped compile must be skipped with no executable or link`,
    );
    return buildReport;
  }
  require(buildReport.status === "passed", `${file}: invalid build status`);
  require(
    buildReport.skippedStage === null && buildReport.failureStage === null,
    `${file}: passed build must not record skip/failure stages`,
  );
  require(
    buildReport.reason === BUILD_PASSED_REASON,
    `${file}: build passed reason must match the build-only reason`,
  );
  require(
    compile.status === "passed" &&
      compile.executableBuilt === true &&
      compile.linked === true,
    `${file}: build passed compile must be passed with executable and link`,
  );
  return buildReport;
}

function readJsonFile(file, label) {
  const resolved = path.isAbsolute(file) ? file : path.resolve(process.cwd(), file);
  require(
    fs.existsSync(resolved) && fs.statSync(resolved).isFile(),
    `${label} file is missing: ${file}`,
  );
  let text = fs.readFileSync(resolved, "utf8");
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`malformed JSON in ${file}: ${error.message}`);
  }
}

export function validateReportFile(file, options = {}) {
  const report = readJsonFile(
    file,
    options.build ? "build report" : options.native ? "native report" : "report",
  );
  if (options.build) {
    return validateBuildReportObject(report, file);
  }
  if (options.native) {
    return validateNativeReportObject(report, file);
  }
  return validateReportObject(report, file);
}

export function validateBuildReportFile(file) {
  return validateReportFile(file, { build: true });
}

export function validateNativeReportFile(file) {
  return validateReportFile(file, { native: true });
}

export function exitCodeForReport(report) {
  return report.status === "failed" ? 1 : 0;
}

function parseCliArgs(argv) {
  let build = false;
  let native = false;
  let file = "";
  for (const token of argv) {
    if (token === "--build") {
      build = true;
    } else if (token === "--native") {
      native = true;
    } else if (token === "--help" || token === "-h") {
      return { help: true, build, native, file };
    } else if (token.startsWith("--")) {
      throw new Error(`unknown option: ${token}`);
    } else if (file.length === 0) {
      file = token;
    } else {
      throw new Error(`unexpected positional argument: ${token}`);
    }
  }
  if (build && native) {
    throw new Error("--build and --native are mutually exclusive");
  }
  return { help: false, build, native, file };
}

function main() {
  const usage =
    "usage: node scripts/ime-windows/validate-report-tsf.mjs [--build|--native] <report.json>";
  let args;
  try {
    args = parseCliArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`usage error: ${error.message}`);
    console.error(usage);
    process.exitCode = 2;
    return;
  }
  if (args.help) {
    console.log(usage);
    return;
  }
  if (!args.file) {
    console.error(usage);
    process.exitCode = 2;
    return;
  }
  try {
    const report = args.build
      ? validateBuildReportFile(args.file)
      : args.native
        ? validateNativeReportFile(args.file)
        : validateReportFile(args.file);
    const label = args.build
      ? "Windows TSF composition build report"
      : args.native
        ? "Windows TSF composition native report"
        : "Windows TSF composition report";
    console.log(`${label}: ${args.file}`);
    console.log(`status: ${report.status}`);
    console.log(`boundary: ${report.evidenceBoundary}`);
    if (report.status === "skipped") {
      console.log(`stage: ${report.skippedStage}`);
      console.log(report.reason);
      return;
    }
    if (!args.build && !args.native) {
      console.log(`checksum: ${report.observationChecksum}`);
      console.log(
        `composition: ${JSON.stringify(report.observation.composition.compositionString)} cursor=${report.observation.composition.cursorPosition}`,
      );
      console.log(
        `commit: ${JSON.stringify(report.observation.commit.resultString)} editText=${JSON.stringify(report.observation.commit.editText)}`,
      );
      console.log(
        `repeats: ${report.repeat.passedRuns}/${report.repeat.attemptedRuns} identical=${report.repeat.identical}`,
      );
    }
    process.exitCode = exitCodeForReport(report);
  } catch (error) {
    console.error(`validation failed: ${error.message}`);
    process.exitCode = 1;
  }
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
const modulePath = fileURLToPath(import.meta.url);
if (invokedPath === modulePath) {
  main();
}
