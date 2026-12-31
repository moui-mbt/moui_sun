#!/usr/bin/env node

// Strict fail-closed validator for the bounded Windows hidden-window IMM32
// composition-string round-trip probe. A passed report must prove a real
// hidden HWND and HIMC, UTF-16 composition string equality, normalized Sun
// shim dispatch events, repeat-identical observations, honest external
// IME/TSF SKIP, and complete cleanup. Top-level SKIP reports are accepted only
// for exact prerequisite build stages; failed reports are rejected.
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import {
  ALL_FALSE_CLAIMS,
  ALL_SKIP_STAGE_IDS,
  ALL_SKIP_STAGES,
  BUILD_LOG_PATH,
  BUILD_PASSED_REASON,
  BUILD_REPORT_KIND,
  BUILD_REPORT_SCHEMA_VERSION,
  BUILD_ROUTE,
  BUILD_SKIP_STAGE_IDS,
  BUILD_SKIP_STAGES,
  CHECKSUM_ALGORITHM,
  CHECKSUM_SCOPE,
  COMPOSITION_STRING,
  COMPOSITION_INPUT_LAYOUT_KLID,
  COMPOSITION_UTF16_BYTES,
  COMPOSITION_UTF16_UNITS,
  DELIVERY_ROUTE,
  ENGINE_SOURCE,
  LEGACY_ENGINE_SOURCE,
  LEGACY_SHIM_SOURCE,
  EVIDENCE_BOUNDARY,
  EVIDENCE_CLASS,
  EXPECTED_DISPATCH_EVENT_COUNT,
  EXPECTED_DISPATCH_MESSAGES,
  EXPECTED_EVENT_LABELS,
  EXPECTED_REPEAT_RUN_COUNT,
  EXPECTED_SYSTEM_LIBRARIES,
  EXTERNAL_PRESENCE_CHECK_METHOD,
  EXTERNAL_PROFILE_TYPES,
  EXTERNAL_PROFILE_TYPE_INPUT_PROCESSOR,
  EXTERNAL_PROFILE_TYPE_KEYBOARD_LAYOUT,
  EXTERNAL_PRESENT_SKIP_REASON,
  EXTERNAL_SKIPPED_STATUS,
  EXTERNAL_UNAVAILABLE_SKIP_REASON,
  GCS_COMPSTR_BIT,
  GCS_COMPSTR_FLAG,
  GCS_CURSORPOS_BIT,
  GCS_CURSORPOS_FLAG,
  INVALID_DISPATCH_MESSAGE_CODE,
  INVALID_DISPATCH_MESSAGE_NAME,
  MIN_MESSAGE_PUMP_MESSAGE_COUNT,
  MOUI_IME_ANCHOR_ABSENT,
  MOUI_IME_INVALID_PLATFORM_EVENT,
  MOUI_IME_OK,
  MOUI_IME_UNAVAILABLE,
  NATIVE_REPORT_KIND,
  NATIVE_REPORT_SCHEMA_VERSION,
  PASSED_CLAIMS,
  PASSED_REASON,
  PROBE_SKIP_STAGES,
  PROBE_EXECUTABLE,
  PROBE_SOURCE,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  REQUIRED_ENVIRONMENT_FIELDS,
  ROUTE,
  SHIM_ANCHOR_ABSENT_REASON,
  SHIM_ATTACH_REASON,
  SHIM_INVALID_DISPATCH_REASON,
  SHIM_INVALID_RAW_REASON,
  SHIM_MAPPED_REASON,
  SHIM_RAW_MAPPED_REASON,
  SHIM_SOURCE,
  TSF_ONLY_COMPOSITION_SKIP_REASON,
  WINDOW_CLASS_NAME,
  ZERO_GUID,
  canonicalJson,
  observationChecksum,
} from "./report-schema.mjs";

const REPORT_KEYS = Object.freeze([
  "schemaVersion",
  "kind",
  "platform",
  "status",
  "reason",
  "route",
  "probeSource",
  "shimSource",
  "engineSource",
  "buildRoute",
  "evidenceBoundary",
  "observation",
  "observationChecksum",
  "checksumAlgorithm",
  "checksumScope",
  "repeat",
  "claims",
  "runs",
  "artifactDir",
  "environment",
  "generatedAt",
  "command",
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

const OBSERVATION_KEYS = Object.freeze([
  "platform",
  "probe",
  "window",
  "himc",
  "shim",
  "externalSession",
  "cleanup",
]);

const PROBE_KEYS = Object.freeze([
  "route",
  "source",
  "buildRoute",
  "deliveryRoute",
  "evidenceClass",
]);

const WINDOW_KEYS = Object.freeze([
  "className",
  "hiddenStyleObserved",
  "classRegistered",
  "realHwndObserved",
  "messagePumpAttempted",
  "messagePumpProcessed",
  "messagePumpMessageCount",
  "destroyReturn",
  "windowDestroyed",
  "classUnregistered",
]);

const HIMC_KEYS = Object.freeze([
  "acquisitionApi",
  "realHimcObserved",
  "immSetCompositionStringReturn",
  "requestedCompositionString",
  "observedCompositionString",
  "compositionStringEqual",
  "observedUtf16UnitCount",
  "observedUtf16ByteCount",
  "osCursorReported",
  "osCursorPosition",
  "cancelNotifyReturn",
  "compositionAfterCancelEmpty",
  "compositionAfterCancelUtf16UnitCount",
  "emptyCompositionSetReturn",
  "compositionAfterEmptySetEmpty",
  "himcReleased",
]);

const SHIM_KEYS = Object.freeze([
  "handleCreated",
  "attachReturnCode",
  "attachReasonStatus",
  "attachReason",
  "dispatchEvents",
  "normalizedEventLabels",
  "sharedEngineAccepted",
  "lastReasonStatus",
  "lastReasonAfterDispatch",
  "invalidDispatch",
  "mapRaw",
  "anchorMapping",
  "dispose",
]);

const DISPATCH_EVENT_KEYS = Object.freeze([
  "message",
  "messageCode",
  "flags",
  "flagBits",
  "returnCode",
  "normalizedLabel",
]);

const INVALID_DISPATCH_KEYS = Object.freeze([
  "messageName",
  "messageCode",
  "returnCode",
  "reasonStatus",
  "reason",
]);

const MAP_RAW_KEYS = Object.freeze([
  "validRawCode",
  "validFlags",
  "validReturnCode",
  "validNormalizedLabel",
  "validReasonStatus",
  "validReason",
  "invalidRawCode",
  "invalidReturnCode",
  "invalidReasonStatus",
  "invalidReason",
]);

const ANCHOR_MAPPING_KEYS = Object.freeze([
  "availableGeometrySupplied",
  "returnCode",
  "reasonStatus",
  "reason",
]);

const DISPOSE_KEYS = Object.freeze([
  "disposeCalled",
  "dispatchAfterDisposeReturnCode",
  "attachAfterDisposeReturnCode",
  "reasonAfterDisposeReturnCode",
]);

const EXTERNAL_SESSION_KEYS = Object.freeze([
  "status",
  "reason",
  "presenceCheckAttempted",
  "presenceCheckMethod",
  "loadedKeyboardLayoutCount",
  "loadedImeLayoutCount",
  "currentKeyboardLayoutKlid",
  "currentKeyboardLayoutIsIme",
  "currentKeyboardLayoutImeFileName",
  "loadedLayouts",
  "tsfProfilesEnumerated",
  "tsfProfileCount",
  "activeInputProcessorProfileCount",
  "tsfProfilesObserved",
  "tsfSessionObserved",
  "externalCompositionObserved",
  "keyInjectionAttempted",
  "focusAttempted",
]);

const LAYOUT_KEYS = Object.freeze([
  "languageIdHex",
  "isIme",
  "imeFileName",
  "isCurrent",
]);

const TSF_PROFILE_KEYS = Object.freeze([
  "profileType",
  "langIdHex",
  "clsid",
  "profileGuid",
  "categoryGuid",
  "active",
  "description",
]);

const CLEANUP_KEYS = Object.freeze([
  "probeHimcReleased",
  "shimDisposed",
  "shimContextReleasedByDispose",
  "windowDestroyed",
  "windowClassUnregistered",
  "bridgeHandleDetached",
  "leakedBridgeHandleCount",
  "leakedWindowCount",
  "leakedWindowClassCount",
  "leakedHimcCount",
  "cleanupComplete",
]);

const RUN_KEYS = Object.freeze([
  "runIndex",
  "status",
  "reason",
  "observation",
  "observationChecksum",
  "exitCode",
  "signal",
  "timedOut",
  "executable",
  "artifactDir",
  "nativeJsonPath",
  "stdoutLog",
  "stderrLog",
]);

const REPEAT_KEYS = Object.freeze([
  "requestedCount",
  "attemptedRuns",
  "passedRuns",
  "identical",
  "observationFieldsIdentical",
  "checksumIdentical",
]);

const LANGUAGE_ID_PATTERN = /^[0-9A-F]{4}$/;
const KLID_PATTERN = /^[0-9A-F]{8}$/;
const GUID_PATTERN =
  /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/;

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

function isNonNegativeInteger(value) {
  return Number.isInteger(value) && value >= 0;
}

function requireKeys(object, expectedKeys, file, label) {
  require(isRecord(object), `${file}: ${label} must be an object`);
  const keys = Object.keys(object);
  const missing = expectedKeys.filter(key => !keys.includes(key));
  const extra = keys.filter(key => !expectedKeys.includes(key));
  require(
    missing.length === 0,
    `${file}: ${label} is missing fields: ${missing.join(", ")}`,
  );
  require(
    extra.length === 0,
    `${file}: ${label} has unexpected fields: ${extra.join(", ")}`,
  );
}

function requireExact(value, expected, file, label) {
  let actual;
  try {
    actual = canonicalJson(value);
  } catch (error) {
    throw new Error(`${file}: ${label} is not deterministic JSON: ${error.message}`);
  }
  const wanted = canonicalJson(expected);
  require(
    actual === wanted,
    `${file}: ${label} must match the pinned observed value`,
  );
}

function requireStringArray(value, expected, file, label) {
  require(
    Array.isArray(value) &&
      value.length === expected.length &&
      value.every((entry, index) => entry === expected[index]),
    `${file}: ${label} must be exactly ${JSON.stringify(expected)}`,
  );
}

function validateEnvironment(environment, file, label = "environment") {
  requireKeys(environment, REQUIRED_ENVIRONMENT_FIELDS, file, label);
  for (const key of REQUIRED_ENVIRONMENT_FIELDS) {
    require(
      nonEmpty(environment[key]),
      `${file}: ${label}.${key} must be a non-empty string`,
    );
  }
}

function compareStrings(left, right) {
  if (left < right) {
    return -1;
  }
  if (left > right) {
    return 1;
  }
  return 0;
}

function compareBoolean(left, right) {
  if (left === right) {
    return 0;
  }
  return left ? 1 : -1;
}

function requireSorted(items, compare, file, label) {
  for (let index = 1; index < items.length; index += 1) {
    require(
      compare(items[index - 1], items[index]) <= 0,
      `${file}: ${label} must be deterministically sorted`,
    );
  }
}

function compareLayouts(left, right) {
  return (
    compareStrings(left.languageIdHex, right.languageIdHex) ||
    compareBoolean(left.isIme, right.isIme) ||
    compareStrings(left.imeFileName, right.imeFileName) ||
    compareBoolean(left.isCurrent, right.isCurrent)
  );
}

function compareTsfProfiles(left, right) {
  return (
    compareStrings(left.langIdHex, right.langIdHex) ||
    compareStrings(left.profileType, right.profileType) ||
    compareStrings(left.clsid, right.clsid) ||
    compareStrings(left.profileGuid, right.profileGuid) ||
    compareStrings(left.categoryGuid, right.categoryGuid) ||
    compareBoolean(left.active, right.active) ||
    compareStrings(left.description, right.description)
  );
}

function validateProbe(probe, file) {
  requireKeys(probe, PROBE_KEYS, file, "observation.probe");
  require(
    probe.route === ROUTE &&
      probe.source === PROBE_SOURCE &&
      probe.buildRoute === BUILD_ROUTE &&
      probe.deliveryRoute === DELIVERY_ROUTE &&
      probe.evidenceClass === EVIDENCE_CLASS,
    `${file}: observation.probe must pin the checked-in probe routes and API-only class`,
  );
}

function validateWindow(window, file) {
  requireKeys(window, WINDOW_KEYS, file, "observation.window");
  require(
    window.className === WINDOW_CLASS_NAME,
    `${file}: observation.window.className must be ${WINDOW_CLASS_NAME}`,
  );
  for (const key of [
    "hiddenStyleObserved",
    "classRegistered",
    "realHwndObserved",
    "messagePumpAttempted",
    "messagePumpProcessed",
    "destroyReturn",
    "windowDestroyed",
    "classUnregistered",
  ]) {
    require(
      window[key] === true,
      `${file}: observation.window.${key} must be true`,
    );
  }
  require(
    Number.isInteger(window.messagePumpMessageCount) &&
      window.messagePumpMessageCount >= MIN_MESSAGE_PUMP_MESSAGE_COUNT,
    `${file}: observation.window.messagePumpMessageCount must record at least ${MIN_MESSAGE_PUMP_MESSAGE_COUNT} processed message`,
  );
  require(
    window.messagePumpProcessed === window.messagePumpMessageCount > 0,
    `${file}: observation.window.messagePumpProcessed must match the processed message count`,
  );
}

function validateHimc(himc, file) {
  requireKeys(himc, HIMC_KEYS, file, "observation.himc");
  require(
    himc.acquisitionApi === "ImmGetContext",
    `${file}: observation.himc.acquisitionApi must be ImmGetContext`,
  );
  require(
    himc.requestedCompositionString === COMPOSITION_STRING &&
      himc.observedCompositionString === COMPOSITION_STRING,
    `${file}: observation.himc composition strings must both equal ${JSON.stringify(COMPOSITION_STRING)}`,
  );
  for (const key of [
    "realHimcObserved",
    "immSetCompositionStringReturn",
    "compositionStringEqual",
    "emptyCompositionSetReturn",
    "compositionAfterEmptySetEmpty",
    "himcReleased",
  ]) {
    require(
      himc[key] === true,
      `${file}: observation.himc.${key} must be true`,
    );
  }
  require(
    himc.observedUtf16UnitCount === COMPOSITION_UTF16_UNITS &&
      himc.observedUtf16ByteCount === COMPOSITION_UTF16_BYTES,
    `${file}: observation.himc must record ${COMPOSITION_UTF16_UNITS} UTF-16 unit and ${COMPOSITION_UTF16_BYTES} bytes`,
  );
  validateHimcCursorAndReset(himc, file);
}

function validateTsfOnlyHimc(himc, file) {
  requireKeys(himc, HIMC_KEYS, file, "observation.himc");
  require(
    himc.acquisitionApi === "ImmGetContext",
    `${file}: observation.himc.acquisitionApi must be ImmGetContext`,
  );
  require(
    himc.requestedCompositionString === COMPOSITION_STRING &&
      himc.observedCompositionString === "",
    `${file}: TSF-only composition SKIP must request ${JSON.stringify(COMPOSITION_STRING)} and record an empty observed composition string`,
  );
  require(
    himc.compositionStringEqual === false &&
      himc.observedUtf16UnitCount === 0 &&
      himc.observedUtf16ByteCount === 0,
    `${file}: TSF-only composition SKIP must record unequal empty read-back with 0 UTF-16 units and 0 bytes`,
  );
  for (const key of [
    "realHimcObserved",
    "immSetCompositionStringReturn",
    "emptyCompositionSetReturn",
    "compositionAfterEmptySetEmpty",
    "himcReleased",
  ]) {
    require(
      himc[key] === true,
      `${file}: observation.himc.${key} must be true`,
    );
  }
  validateHimcCursorAndReset(himc, file);
}

function validateHimcCursorAndReset(himc, file) {
  require(
    typeof himc.osCursorReported === "boolean",
    `${file}: observation.himc.osCursorReported must be a boolean`,
  );
  require(
    typeof himc.cancelNotifyReturn === "boolean" &&
      typeof himc.compositionAfterCancelEmpty === "boolean",
    `${file}: observation.himc cancel return and read-back must be observed booleans`,
  );
  if (himc.osCursorReported) {
    require(
      Number.isInteger(himc.osCursorPosition) &&
        himc.osCursorPosition >= 0 &&
        himc.osCursorPosition <= himc.observedUtf16UnitCount,
      `${file}: observation.himc.osCursorPosition must be a bounded integer when the OS reports a cursor`,
    );
  } else {
    require(
      himc.osCursorPosition === null,
      `${file}: observation.himc.osCursorPosition must be null when no OS cursor is reported`,
    );
  }
  require(
    himc.compositionAfterCancelEmpty
      ? himc.compositionAfterCancelUtf16UnitCount === 0
      : himc.compositionAfterCancelUtf16UnitCount > 0,
    `${file}: observation.himc.compositionAfterCancelUtf16UnitCount must match the cancel read-back`,
  );
  require(
    himc.compositionAfterCancelEmpty || himc.compositionAfterEmptySetEmpty,
    `${file}: observation.himc reset read-back must prove composition clearing`,
  );
}

function expectedUpdateFlags(himc) {
  return himc.osCursorReported
    ? [GCS_COMPSTR_FLAG, GCS_CURSORPOS_FLAG]
    : [GCS_COMPSTR_FLAG];
}

function expectedUpdateFlagBits(himc) {
  return himc.osCursorReported
    ? GCS_COMPSTR_BIT | GCS_CURSORPOS_BIT
    : GCS_COMPSTR_BIT;
}

function validateDispatchEvents(events, himc, file) {
  require(
    Array.isArray(events) && events.length === EXPECTED_DISPATCH_EVENT_COUNT,
    `${file}: observation.shim.dispatchEvents must contain exactly ${EXPECTED_DISPATCH_EVENT_COUNT} normalized events`,
  );
  const updateFlags = expectedUpdateFlags(himc);
  const updateBits = expectedUpdateFlagBits(himc);
  for (let index = 0; index < events.length; index += 1) {
    requireKeys(
      events[index],
      DISPATCH_EVENT_KEYS,
      file,
      `observation.shim.dispatchEvents[${index}]`,
    );
    const pinned = EXPECTED_DISPATCH_MESSAGES[index];
    require(
      events[index].message === pinned.message &&
        events[index].messageCode === pinned.messageCode,
      `${file}: dispatch event ${index} must name ${pinned.message}`,
    );
    const expectedFlags =
      index === 1 ? updateFlags : [...pinned.baseFlags];
    const expectedBits = index === 1 ? updateBits : pinned.baseFlagBits;
    requireStringArray(
      events[index].flags,
      expectedFlags,
      file,
      `observation.shim.dispatchEvents[${index}].flags`,
    );
    require(
      events[index].flagBits === expectedBits,
      `${file}: observation.shim.dispatchEvents[${index}].flagBits mismatch`,
    );
    require(
      events[index].returnCode === MOUI_IME_OK,
      `${file}: observation.shim.dispatchEvents[${index}].returnCode must be ${MOUI_IME_OK}`,
    );
    require(
      events[index].normalizedLabel === pinned.normalizedLabel,
      `${file}: observation.shim.dispatchEvents[${index}].normalizedLabel must be ${pinned.normalizedLabel}`,
    );
  }
}

function validateShim(shim, himc, file) {
  requireKeys(shim, SHIM_KEYS, file, "observation.shim");
  require(
    shim.handleCreated === true,
    `${file}: observation.shim.handleCreated must be true`,
  );
  require(
    shim.attachReturnCode === MOUI_IME_OK &&
      shim.attachReasonStatus === MOUI_IME_OK &&
      shim.attachReason === SHIM_ATTACH_REASON,
    `${file}: observation.shim attach status/reason mismatch`,
  );
  validateDispatchEvents(shim.dispatchEvents, himc, file);
  requireStringArray(
    shim.normalizedEventLabels,
    [...EXPECTED_EVENT_LABELS],
    file,
    "observation.shim.normalizedEventLabels",
  );
  require(
    shim.sharedEngineAccepted === true,
    `${file}: observation.shim.sharedEngineAccepted must be true`,
  );
  require(
    shim.lastReasonStatus === MOUI_IME_OK &&
      shim.lastReasonAfterDispatch === SHIM_MAPPED_REASON,
    `${file}: observation.shim dispatch reason must match the shared engine mapping`,
  );
  requireKeys(
    shim.invalidDispatch,
    INVALID_DISPATCH_KEYS,
    file,
    "observation.shim.invalidDispatch",
  );
  require(
    shim.invalidDispatch.messageName === INVALID_DISPATCH_MESSAGE_NAME &&
      shim.invalidDispatch.messageCode === INVALID_DISPATCH_MESSAGE_CODE &&
      shim.invalidDispatch.returnCode === MOUI_IME_INVALID_PLATFORM_EVENT &&
      shim.invalidDispatch.reasonStatus === MOUI_IME_OK &&
      shim.invalidDispatch.reason === SHIM_INVALID_DISPATCH_REASON,
    `${file}: observation.shim.invalidDispatch must prove rejected non-IME WndProc message with an attached reason query`,
  );
  validateMapRaw(shim.mapRaw, himc, file);
  validateAnchorMapping(shim.anchorMapping, file);
  requireKeys(shim.dispose, DISPOSE_KEYS, file, "observation.shim.dispose");
  require(
    shim.dispose.disposeCalled === true &&
      shim.dispose.dispatchAfterDisposeReturnCode === MOUI_IME_UNAVAILABLE &&
      shim.dispose.attachAfterDisposeReturnCode === MOUI_IME_UNAVAILABLE &&
      shim.dispose.reasonAfterDisposeReturnCode === MOUI_IME_UNAVAILABLE,
    `${file}: observation.shim.dispose must prove the bridge handle is detached`,
  );
}

function validateMapRaw(mapRaw, himc, file) {
  requireKeys(
    mapRaw,
    MAP_RAW_KEYS,
    file,
    "observation.shim.mapRaw",
  );
  require(
    mapRaw.validRawCode === "WM_IME_COMPOSITION",
    `${file}: observation.shim.mapRaw.validRawCode must be WM_IME_COMPOSITION`,
  );
  requireStringArray(
    mapRaw.validFlags,
    expectedUpdateFlags(himc),
    file,
    "observation.shim.mapRaw.validFlags",
  );
  require(
    mapRaw.validReturnCode === MOUI_IME_OK &&
      mapRaw.validNormalizedLabel === "update" &&
      mapRaw.validReasonStatus === MOUI_IME_OK &&
      mapRaw.validReason === SHIM_RAW_MAPPED_REASON,
    `${file}: observation.shim.mapRaw must prove a valid normalized callback`,
  );
  require(
    mapRaw.invalidRawCode === "WM_KEYDOWN" &&
      mapRaw.invalidReturnCode === MOUI_IME_INVALID_PLATFORM_EVENT &&
      mapRaw.invalidReasonStatus === MOUI_IME_OK &&
      mapRaw.invalidReason === SHIM_INVALID_RAW_REASON,
    `${file}: observation.shim.map_raw must prove rejected invalid callback with an attached reason query`,
  );
}

function validateAnchorMapping(anchorMapping, file) {
  requireKeys(
    anchorMapping,
    ANCHOR_MAPPING_KEYS,
    file,
    "observation.shim.anchorMapping",
  );
  require(
    anchorMapping.availableGeometrySupplied === false &&
      anchorMapping.returnCode === MOUI_IME_ANCHOR_ABSENT &&
      anchorMapping.reasonStatus === MOUI_IME_OK &&
      anchorMapping.reason === SHIM_ANCHOR_ABSENT_REASON,
    `${file}: observation.shim.anchorMapping must type missing geometry absent without claiming candidate UI`,
  );
}

function validateLoadedLayouts(external, file) {
  require(
    Array.isArray(external.loadedLayouts),
    `${file}: observation.externalSession.loadedLayouts must be an array`,
  );
  require(
    Number.isInteger(external.loadedKeyboardLayoutCount) &&
      external.loadedKeyboardLayoutCount >= 1 &&
      external.loadedKeyboardLayoutCount === external.loadedLayouts.length,
    `${file}: observation.externalSession.loadedKeyboardLayoutCount must match non-empty loadedLayouts`,
  );
  for (const [index, layout] of external.loadedLayouts.entries()) {
    require(
      isRecord(layout) &&
        !Object.prototype.hasOwnProperty.call(layout, "layoutHandleId") &&
        !Object.prototype.hasOwnProperty.call(layout, "hkl"),
      `${file}: loaded layouts must not carry raw pointer or HKL handles`,
    );
    requireKeys(
      layout,
      LAYOUT_KEYS,
      file,
      `observation.externalSession.loadedLayouts[${index}]`,
    );
    require(
      LANGUAGE_ID_PATTERN.test(layout.languageIdHex),
      `${file}: loaded layout languageIdHex must be four uppercase hex digits`,
    );
    require(
      typeof layout.isIme === "boolean" &&
        typeof layout.imeFileName === "string" &&
        typeof layout.isCurrent === "boolean",
      `${file}: loaded layout fields must have strict types`,
    );
  }
  requireSorted(
    external.loadedLayouts,
    compareLayouts,
    file,
    "observation.externalSession.loadedLayouts",
  );
  const computedImeCount = external.loadedLayouts.filter(
    layout => layout.imeFileName.length > 0,
  ).length;
  require(
    external.loadedImeLayoutCount === computedImeCount,
    `${file}: observation.externalSession.loadedImeLayoutCount mismatch`,
  );
  const currentLayouts = external.loadedLayouts.filter(
    layout => layout.isCurrent === true,
  );
  require(
    currentLayouts.length === 1,
    `${file}: loadedLayouts must contain exactly one current keyboard layout`,
  );
  const current = currentLayouts[0];
  require(
    KLID_PATTERN.test(external.currentKeyboardLayoutKlid),
    `${file}: currentKeyboardLayoutKlid must be eight uppercase hex digits`,
  );
  require(
    external.currentKeyboardLayoutKlid.slice(-4) === current.languageIdHex,
    `${file}: currentKeyboardLayoutKlid must match the current layout language`,
  );
  require(
    external.currentKeyboardLayoutIsIme === current.isIme &&
      external.currentKeyboardLayoutImeFileName === current.imeFileName,
    `${file}: current keyboard layout flags must match the current loaded layout`,
  );
}

function validateTsfProfiles(external, file) {
  require(
    Array.isArray(external.tsfProfilesObserved),
    `${file}: observation.externalSession.tsfProfilesObserved must be an array`,
  );
  require(
    Number.isInteger(external.tsfProfileCount) &&
      external.tsfProfileCount === external.tsfProfilesObserved.length,
    `${file}: observation.externalSession.tsfProfileCount mismatch`,
  );
  for (const [index, profile] of external.tsfProfilesObserved.entries()) {
    requireKeys(
      profile,
      TSF_PROFILE_KEYS,
      file,
      `observation.externalSession.tsfProfilesObserved[${index}]`,
    );
    require(
      EXTERNAL_PROFILE_TYPES.includes(profile.profileType),
      `${file}: TSF profileType must be input-processor or keyboard-layout`,
    );
    require(
      LANGUAGE_ID_PATTERN.test(profile.langIdHex),
      `${file}: TSF langIdHex must be four uppercase hex digits`,
    );
    require(
      GUID_PATTERN.test(profile.clsid) &&
        GUID_PATTERN.test(profile.profileGuid) &&
        GUID_PATTERN.test(profile.categoryGuid),
      `${file}: TSF profile GUIDs must be uppercase hyphenated GUID strings`,
    );
    require(
      typeof profile.active === "boolean" &&
        typeof profile.description === "string",
      `${file}: TSF active/description fields must have strict types`,
    );
    if (profile.profileType === EXTERNAL_PROFILE_TYPE_KEYBOARD_LAYOUT) {
      require(
        profile.clsid === ZERO_GUID && profile.description === "",
        `${file}: keyboard-layout profiles must use a null CLSID and empty description`,
      );
    } else if (profile.profileType === EXTERNAL_PROFILE_TYPE_INPUT_PROCESSOR) {
      require(
        profile.clsid !== ZERO_GUID && nonEmpty(profile.description),
        `${file}: input-processor profiles must carry a non-null CLSID and description`,
      );
    }
  }
  requireSorted(
    external.tsfProfilesObserved,
    compareTsfProfiles,
    file,
    "observation.externalSession.tsfProfilesObserved",
  );
  const computedActiveInputProcessors = external.tsfProfilesObserved.filter(
    profile =>
      profile.profileType === EXTERNAL_PROFILE_TYPE_INPUT_PROCESSOR &&
      profile.active === true,
  ).length;
  require(
    external.activeInputProcessorProfileCount === computedActiveInputProcessors,
    `${file}: activeInputProcessorProfileCount mismatch`,
  );
}

function validateExternalSession(external, file) {
  requireKeys(
    external,
    EXTERNAL_SESSION_KEYS,
    file,
    "observation.externalSession",
  );
  require(
    external.status === EXTERNAL_SKIPPED_STATUS,
    `${file}: observation.externalSession.status must be skipped, never passed`,
  );
  require(
    external.presenceCheckAttempted === true &&
      external.presenceCheckMethod === EXTERNAL_PRESENCE_CHECK_METHOD,
    `${file}: observation.externalSession must record the complete presence enumeration`,
  );
  validateLoadedLayouts(external, file);
  require(
    external.tsfProfilesEnumerated === true,
    `${file}: observation.externalSession.tsfProfilesEnumerated must be true`,
  );
  validateTsfProfiles(external, file);
  const expectedReason =
    external.activeInputProcessorProfileCount === 0 &&
    external.loadedImeLayoutCount === 0
      ? EXTERNAL_UNAVAILABLE_SKIP_REASON
      : EXTERNAL_PRESENT_SKIP_REASON;
  require(
    external.reason === expectedReason,
    `${file}: observation.externalSession.reason must match the enumerated presence state`,
  );
  require(
    external.tsfSessionObserved === false &&
      external.externalCompositionObserved === false &&
      external.keyInjectionAttempted === false &&
      external.focusAttempted === false,
    `${file}: observation.externalSession must never claim a TSF session, composition, focus injection, or key injection`,
  );
  require(
    external.currentKeyboardLayoutKlid === COMPOSITION_INPUT_LAYOUT_KLID &&
      external.currentKeyboardLayoutIsIme === true,
    `${file}: passed observation must record the composition-capable Microsoft Japanese IME layout 00000411 as current`,
  );
  const activeTargetInputProcessor = external.tsfProfilesObserved.some(
    profile =>
      profile.profileType === EXTERNAL_PROFILE_TYPE_INPUT_PROCESSOR &&
      profile.langIdHex === COMPOSITION_INPUT_LAYOUT_KLID.slice(-4) &&
      profile.active === true,
  );
  require(
    external.currentKeyboardLayoutImeFileName.length > 0 ||
      activeTargetInputProcessor,
    `${file}: passed observation requires a real IME file name or an active TSF input-processor profile for layout 00000411; ImmIsIME alone is insufficient`,
  );
}

function validateTsfOnlyCompositionPrerequisites(external, file) {
  require(
    external.currentKeyboardLayoutImeFileName === "" &&
      external.loadedImeLayoutCount === 0,
    `${file}: TSF-only composition SKIP requires an empty ImmGetIMEFileNameW and zero loaded legacy IMM32 IME layouts`,
  );
  const activeTargetMicrosoftIme = external.tsfProfilesObserved.some(
    profile =>
      profile.profileType === EXTERNAL_PROFILE_TYPE_INPUT_PROCESSOR &&
      profile.langIdHex === COMPOSITION_INPUT_LAYOUT_KLID.slice(-4) &&
      profile.active === true &&
      /microsoft/i.test(profile.description) &&
      /ime/i.test(profile.description),
  );
  require(
    activeTargetMicrosoftIme && external.activeInputProcessorProfileCount >= 1,
    `${file}: TSF-only composition SKIP requires an active TSF Microsoft IME input-processor profile for layout 00000411`,
  );
  require(
    external.reason === EXTERNAL_PRESENT_SKIP_REASON,
    `${file}: TSF-only composition SKIP must record the present-but-no-focus/key-injection external session SKIP`,
  );
}

function validateCleanup(cleanup, file) {
  requireKeys(
    cleanup,
    CLEANUP_KEYS,
    file,
    "observation.cleanup",
  );
  for (const key of [
    "probeHimcReleased",
    "shimDisposed",
    "shimContextReleasedByDispose",
    "windowDestroyed",
    "windowClassUnregistered",
    "bridgeHandleDetached",
    "cleanupComplete",
  ]) {
    require(
      cleanup[key] === true,
      `${file}: observation.cleanup.${key} must be true`,
    );
  }
  for (const key of [
    "leakedBridgeHandleCount",
    "leakedWindowCount",
    "leakedWindowClassCount",
    "leakedHimcCount",
  ]) {
    require(
      cleanup[key] === 0,
      `${file}: observation.cleanup.${key} must prove zero leaks`,
    );
  }
}

export function validateObservation(observation, file = "<observation>") {
  requireKeys(observation, OBSERVATION_KEYS, file, "observation");
  require(
    observation.platform === "windows",
    `${file}: observation.platform must be windows`,
  );
  validateProbe(observation.probe, file);
  validateWindow(observation.window, file);
  validateHimc(observation.himc, file);
  validateShim(observation.shim, observation.himc, file);
  validateExternalSession(observation.externalSession, file);
  validateCleanup(observation.cleanup, file);
  return observation;
}

export function validateObservationForSkippedEvidence(
  observation,
  file = "<observation>",
) {
  requireKeys(observation, OBSERVATION_KEYS, file, "observation");
  require(
    observation.platform === "windows",
    `${file}: observation.platform must be windows`,
  );
  validateProbe(observation.probe, file);
  validateWindow(observation.window, file);
  validateTsfOnlyHimc(observation.himc, file);
  validateShim(observation.shim, observation.himc, file);
  validateExternalSession(observation.externalSession, file);
  validateTsfOnlyCompositionPrerequisites(observation.externalSession, file);
  validateCleanup(observation.cleanup, file);
  return observation;
}

export function validateNativeReportObject(nativeReport, file = "<native-report>") {
  requireKeys(nativeReport, NATIVE_REPORT_KEYS, file, "native report");
  require(
    nativeReport.schemaVersion === NATIVE_REPORT_SCHEMA_VERSION &&
      nativeReport.kind === NATIVE_REPORT_KIND,
    `${file}: native report schemaVersion/kind mismatch`,
  );
  require(
    nativeReport.platform === "windows",
    `${file}: native report platform must be windows`,
  );
  require(
    nativeReport.route === ROUTE &&
      nativeReport.source === PROBE_SOURCE &&
      nativeReport.buildRoute === BUILD_ROUTE &&
      nativeReport.evidenceBoundary === EVIDENCE_BOUNDARY,
    `${file}: native report must pin the probe route, source, build route, and boundary`,
  );
  if (nativeReport.status === "skipped") {
    const prerequisiteSkip =
      nativeReport.reason === PROBE_SKIP_STAGES["windows-composition-ime"];
    const tsfOnlySkip =
      nativeReport.reason === TSF_ONLY_COMPOSITION_SKIP_REASON;
    require(
      prerequisiteSkip || tsfOnlySkip,
      `${file}: native skipped report reason must exactly match the pinned prerequisite or TSF-only composition skip reason`,
    );
    if (prerequisiteSkip) {
      require(
        nativeReport.observation === null,
        `${file}: native prerequisite SKIP report must not carry an observation`,
      );
    } else {
      require(
        isRecord(nativeReport.observation),
        `${file}: native TSF-only composition SKIP must retain its normalized observation`,
      );
      validateObservationForSkippedEvidence(
        nativeReport.observation,
        `${file}: observation`,
      );
    }
    return nativeReport;
  }
  if (nativeReport.status !== "passed") {
    throw new Error(
      `${file}: native Windows IMM32 composition probe failed: ${nativeReport.reason ?? "no reason"}`,
    );
  }
  require(
    nativeReport.reason === PASSED_REASON,
    `${file}: native passed report reason must match the pinned bounded observation reason`,
  );
  validateObservation(nativeReport.observation, `${file}: observation`);
  return nativeReport;
}

function validateRepeatMetadata(repeat, expected, file) {
  requireKeys(repeat, REPEAT_KEYS, file, "repeat");
  for (const key of ["requestedCount", "attemptedRuns", "passedRuns"]) {
    require(
      isNonNegativeInteger(repeat[key]),
      `${file}: repeat.${key} must be a non-negative integer`,
    );
  }
  for (const key of [
    "identical",
    "observationFieldsIdentical",
    "checksumIdentical",
  ]) {
    require(
      typeof repeat[key] === "boolean",
      `${file}: repeat.${key} must be a boolean`,
    );
  }
  require(
    repeat.attemptedRuns >= repeat.passedRuns,
    `${file}: repeat attemptedRuns must cover passedRuns`,
  );
  requireExact(repeat, expected, file, "repeat");
}

function expectedRepeatForPassed() {
  return {
    requestedCount: EXPECTED_REPEAT_RUN_COUNT,
    attemptedRuns: EXPECTED_REPEAT_RUN_COUNT,
    passedRuns: EXPECTED_REPEAT_RUN_COUNT,
    identical: true,
    observationFieldsIdentical: true,
    checksumIdentical: true,
  };
}

function expectedRepeatForSkip() {
  return {
    requestedCount: EXPECTED_REPEAT_RUN_COUNT,
    attemptedRuns: 0,
    passedRuns: 0,
    identical: false,
    observationFieldsIdentical: false,
    checksumIdentical: false,
  };
}

function expectedRepeatForTsfOnlySkip() {
  return {
    requestedCount: EXPECTED_REPEAT_RUN_COUNT,
    attemptedRuns: EXPECTED_REPEAT_RUN_COUNT,
    passedRuns: 0,
    identical: true,
    observationFieldsIdentical: true,
    checksumIdentical: true,
  };
}

function validatePassedRun(run, index, file) {
  requireKeys(run, RUN_KEYS, file, `runs[${index}]`);
  require(
    run.runIndex === index + 1,
    `${file}: runs[${index}].runIndex must be ${index + 1}`,
  );
  require(
    run.status === "passed",
    `${file}: runs[${index}].status must be passed`,
  );
  require(
    run.reason === PASSED_REASON,
    `${file}: runs[${index}].reason must match the pinned observed reason`,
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
    require(
      nonEmpty(run[key]),
      `${file}: runs[${index}].${key} must be a non-empty path`,
    );
  }
  require(
    run.artifactDir !== run.nativeJsonPath &&
      run.nativeJsonPath !== run.stdoutLog &&
      run.stdoutLog !== run.stderrLog,
    `${file}: runs[${index}] must record distinct artifact and log paths`,
  );
}

function validatePassedReport(report, file) {
  validateObservation(report.observation, `${file}: observation`);
  require(
    report.reason === PASSED_REASON,
    `${file}: passed report reason must match the pinned bounded observation reason`,
  );
  require(
    report.skippedStage === null && report.failureStage === null,
    `${file}: passed report must not carry skippedStage or failureStage`,
  );
  requireKeys(report.claims, Object.keys(PASSED_CLAIMS), file, "claims");
  requireExact(report.claims, PASSED_CLAIMS, file, "claims");
  require(
    Array.isArray(report.runs) &&
      report.runs.length === EXPECTED_REPEAT_RUN_COUNT,
    `${file}: passed report must contain exactly ${EXPECTED_REPEAT_RUN_COUNT} repeat runs`,
  );
  for (let index = 0; index < report.runs.length; index += 1) {
    validatePassedRun(report.runs[index], index, file);
  }
  validateRepeatMetadata(report.repeat, expectedRepeatForPassed(), file);
  const firstCanonical = canonicalJson(report.runs[0].observation);
  const secondCanonical = canonicalJson(report.runs[1].observation);
  require(
    firstCanonical === secondCanonical,
    `${file}: repeat runs must have identical deterministic observations`,
  );
  require(
    firstCanonical === canonicalJson(report.observation),
    `${file}: top-level observation must equal both repeat run observations`,
  );
  const checksum = observationChecksum(report.observation);
  require(
    report.observationChecksum === checksum &&
      report.runs.every(run => run.observationChecksum === checksum),
    `${file}: observationChecksum must match every normalized observation`,
  );
}

function validateSkippedEvidenceRun(run, index, file) {
  requireKeys(run, RUN_KEYS, file, `runs[${index}]`);
  require(
    run.runIndex === index + 1,
    `${file}: runs[${index}].runIndex must be ${index + 1}`,
  );
  require(
    run.status === "skipped",
    `${file}: runs[${index}].status must be skipped`,
  );
  require(
    run.reason === TSF_ONLY_COMPOSITION_SKIP_REASON,
    `${file}: runs[${index}].reason must match the pinned TSF-only composition skip reason`,
  );
  require(
    run.exitCode === 0 && run.signal === null && run.timedOut === false,
    `${file}: runs[${index}] must record a bounded clean skip exit`,
  );
  for (const key of [
    "executable",
    "artifactDir",
    "nativeJsonPath",
    "stdoutLog",
    "stderrLog",
  ]) {
    require(
      nonEmpty(run[key]),
      `${file}: runs[${index}].${key} must be a non-empty path`,
    );
  }
  require(
    run.artifactDir !== run.nativeJsonPath &&
      run.nativeJsonPath !== run.stdoutLog &&
      run.stdoutLog !== run.stderrLog,
    `${file}: runs[${index}] must record distinct artifact and log paths`,
  );
  require(
    isRecord(run.observation),
    `${file}: runs[${index}].observation must retain the normalized observation`,
  );
  validateObservationForSkippedEvidence(
    run.observation,
    `${file}: runs[${index}].observation`,
  );
  require(
    run.observationChecksum === observationChecksum(run.observation),
    `${file}: runs[${index}].observationChecksum must match its normalized observation`,
  );
}

function validateTsfOnlySkippedReport(report, file) {
  require(
    report.skippedStage === "windows-composition-ime",
    `${file}: TSF-only composition SKIP must use skippedStage windows-composition-ime`,
  );
  require(
    report.reason === TSF_ONLY_COMPOSITION_SKIP_REASON,
    `${file}: TSF-only composition SKIP reason must match the pinned observed provenance`,
  );
  require(
    report.failureStage === null,
    `${file}: TSF-only composition SKIP must not record a failureStage`,
  );
  validateObservationForSkippedEvidence(
    report.observation,
    `${file}: observation`,
  );
  require(
    Array.isArray(report.runs) &&
      report.runs.length === EXPECTED_REPEAT_RUN_COUNT,
    `${file}: TSF-only composition SKIP must contain exactly ${EXPECTED_REPEAT_RUN_COUNT} skipped evidence runs`,
  );
  for (let index = 0; index < report.runs.length; index += 1) {
    validateSkippedEvidenceRun(report.runs[index], index, file);
  }
  validateRepeatMetadata(report.repeat, expectedRepeatForTsfOnlySkip(), file);
  const firstCanonical = canonicalJson(report.runs[0].observation);
  const secondCanonical = canonicalJson(report.runs[1].observation);
  require(
    firstCanonical === secondCanonical,
    `${file}: TSF-only composition SKIP repeat observations must be identical`,
  );
  require(
    firstCanonical === canonicalJson(report.observation),
    `${file}: TSF-only composition SKIP top-level observation must equal both runs`,
  );
  const checksum = observationChecksum(report.observation);
  require(
    report.observationChecksum === checksum &&
      report.runs.every(run => run.observationChecksum === checksum),
    `${file}: TSF-only composition SKIP checksum must match both repeat observations`,
  );
}

export function validateBuildReportObject(buildReport, file = "<build-report>") {
  requireKeys(buildReport, BUILD_REPORT_KEYS, file, "build report");
  require(
    buildReport.schemaVersion === BUILD_REPORT_SCHEMA_VERSION &&
      buildReport.kind === BUILD_REPORT_KIND,
    `${file}: build report schemaVersion/kind mismatch`,
  );
  require(
    buildReport.platform === "windows" &&
      buildReport.route === BUILD_ROUTE &&
      buildReport.probeSource === PROBE_SOURCE &&
      (buildReport.shimSource === SHIM_SOURCE ||
        buildReport.shimSource === LEGACY_SHIM_SOURCE) &&
      (buildReport.engineSource === ENGINE_SOURCE ||
        buildReport.engineSource === LEGACY_ENGINE_SOURCE) &&
      buildReport.evidenceBoundary === EVIDENCE_BOUNDARY,
    `${file}: build report must pin the Windows probe sources and API-only boundary`,
  );
  require(
    nonEmpty(buildReport.generatedAt) &&
      Number.isFinite(Date.parse(buildReport.generatedAt)),
    `${file}: build report generatedAt must be an ISO timestamp`,
  );
  validateEnvironment(buildReport.environment, file);
  requireKeys(buildReport.compile, COMPILE_KEYS, file, "compile");
  require(
    buildReport.compile.engineSource === ENGINE_SOURCE ||
      buildReport.compile.engineSource === LEGACY_ENGINE_SOURCE,
    `${file}: compile.engineSource must be ${ENGINE_SOURCE}`,
  );
  require(
    buildReport.compile.shimSource === SHIM_SOURCE ||
      buildReport.compile.shimSource === LEGACY_SHIM_SOURCE,
    `${file}: compile.shimSource must be ${SHIM_SOURCE}`,
  );
  requireExact(buildReport.compile.probeSource, PROBE_SOURCE, file, "compile.probeSource");
  requireExact(buildReport.compile.executable, PROBE_EXECUTABLE, file, "compile.executable");
  requireStringArray(
    buildReport.compile.systemLibraries,
    [...EXPECTED_SYSTEM_LIBRARIES],
    file,
    "compile.systemLibraries",
  );
  requireExact(buildReport.compile.log, BUILD_LOG_PATH, file, "compile.log");
  require(
    nonEmpty(buildReport.compile.compiler) &&
      nonEmpty(buildReport.compile.linker),
    `${file}: compile must record compiler and linker tools`,
  );
  requireKeys(buildReport.claims, Object.keys(ALL_FALSE_CLAIMS), file, "claims");
  requireExact(buildReport.claims, ALL_FALSE_CLAIMS, file, "claims");

  if (buildReport.status === "failed") {
    throw new Error(
      `${file}: Windows IMM32 composition probe build failed: ${buildReport.reason ?? "no reason"}`,
    );
  }

  if (buildReport.status === "skipped") {
    require(
      BUILD_SKIP_STAGE_IDS.includes(buildReport.skippedStage),
      `${file}: skipped build report must identify a known prerequisite stage`,
    );
    require(
      buildReport.reason === BUILD_SKIP_STAGES[buildReport.skippedStage],
      `${file}: skipped build report reason must match the pinned prerequisite reason`,
    );
    require(
      buildReport.failureStage === null,
      `${file}: skipped build report must not record a failureStage`,
    );
    require(
      buildReport.compile.status === "skipped" &&
        buildReport.compile.executableBuilt === false &&
        buildReport.compile.linked === false,
      `${file}: skipped build report must not claim a built or linked probe`,
    );
    return buildReport;
  }

  require(
    buildReport.status === "passed",
    `${file}: build report status must be passed, skipped, or failed`,
  );
  require(
    buildReport.reason === BUILD_PASSED_REASON,
    `${file}: passed build report reason must describe compile/link only`,
  );
  require(
    buildReport.skippedStage === null && buildReport.failureStage === null,
    `${file}: passed build report must not carry skippedStage or failureStage`,
  );
  require(
    buildReport.compile.status === "passed" &&
      buildReport.compile.executableBuilt === true &&
      buildReport.compile.linked === true,
    `${file}: passed build report must prove the executable was built and linked`,
  );
  return buildReport;
}

export function validateWindowsImm32CompositionReport(report, file = "<report>") {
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
      (report.shimSource === SHIM_SOURCE ||
        report.shimSource === LEGACY_SHIM_SOURCE) &&
      (report.engineSource === ENGINE_SOURCE ||
        report.engineSource === LEGACY_ENGINE_SOURCE) &&
      report.buildRoute === BUILD_ROUTE,
    `${file}: report must pin the checked-in probe, shim, engine, and build routes`,
  );
  require(
    report.evidenceBoundary === EVIDENCE_BOUNDARY,
    `${file}: evidenceBoundary must be exactly ${EVIDENCE_BOUNDARY}`,
  );
  require(
    report.checksumAlgorithm === CHECKSUM_ALGORITHM,
    `${file}: checksumAlgorithm must be sha256`,
  );
  require(
    report.checksumScope === CHECKSUM_SCOPE,
    `${file}: checksumScope must match the pinned scope`,
  );
  require(
    nonEmpty(report.artifactDir),
    `${file}: artifactDir must be a non-empty path`,
  );
  require(
    nonEmpty(report.command) && report.command.includes(ROUTE),
    `${file}: report.command must name the probe route`,
  );
  require(
    nonEmpty(report.generatedAt) &&
      Number.isFinite(Date.parse(report.generatedAt)),
    `${file}: generatedAt must be an ISO timestamp`,
  );
  validateEnvironment(report.environment, file);
  require(Array.isArray(report.runs), `${file}: runs must be an array`);

  if (report.status === "failed") {
    throw new Error(
      `${file}: Windows hidden-window IMM32 composition probe failed: ${report.reason ?? "no reason"}`,
    );
  }

  if (report.status === "skipped") {
    require(
      ALL_SKIP_STAGE_IDS.includes(report.skippedStage),
      `${file}: skipped report must identify a known prerequisite skip stage`,
    );
    require(
      report.failureStage === null,
      `${file}: skipped report must not record a failureStage`,
    );
    requireKeys(report.claims, Object.keys(ALL_FALSE_CLAIMS), file, "claims");
    requireExact(report.claims, ALL_FALSE_CLAIMS, file, "claims");
    const tsfOnlyCompositionSkip =
      report.skippedStage === "windows-composition-ime" &&
      report.reason === TSF_ONLY_COMPOSITION_SKIP_REASON;
    if (tsfOnlyCompositionSkip) {
      validateTsfOnlySkippedReport(report, file);
      return report;
    }
    require(
      report.reason === ALL_SKIP_STAGES[report.skippedStage],
      `${file}: skipped report reason must exactly match the prerequisite skip reason`,
    );
    require(
      report.observation === null && report.observationChecksum === null,
      `${file}: skipped report must not carry an observation or checksum`,
    );
    require(
      report.runs.length === 0,
      `${file}: prerequisite SKIP report must not contain attempted runs`,
    );
    validateRepeatMetadata(report.repeat, expectedRepeatForSkip(), file);
    return report;
  }

  validatePassedReport(report, file);
  return report;
}

export function validateReportObject(report, file = "<report>") {
  return validateWindowsImm32CompositionReport(report, file);
}

function readJsonFile(file, label) {
  const resolved = path.isAbsolute(file) ? file : path.resolve(process.cwd(), file);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    throw new Error(`${label} file is missing: ${file}`);
  }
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
  const report = readJsonFile(file, options.build ? "build report" : "report");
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
  let file = "";
  for (const token of argv) {
    if (token === "--build") {
      build = true;
    } else if (token === "--help" || token === "-h") {
      return { help: true, build, file };
    } else if (token.startsWith("--")) {
      throw new Error(`unknown option: ${token}`);
    } else if (file.length === 0) {
      file = token;
    } else {
      throw new Error(`unexpected positional argument: ${token}`);
    }
  }
  return { help: false, build, file };
}

function main() {
  let args;
  try {
    args = parseCliArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`usage error: ${error.message}`);
    console.error(
      `usage: node scripts/ime-windows/validate-report.mjs [--build] <report.json>`,
    );
    process.exitCode = 2;
    return;
  }
  if (args.help) {
    console.log(
      `usage: node scripts/ime-windows/validate-report.mjs [--build] <report.json>`,
    );
    return;
  }
  if (!args.file) {
    console.error(
      `usage: node scripts/ime-windows/validate-report.mjs [--build] <report.json>`,
    );
    process.exitCode = 2;
    return;
  }
  try {
    if (args.build) {
      const buildReport = validateBuildReportFile(args.file);
      console.log(`Windows IMM32 composition build report: ${args.file}`);
      console.log(`status: ${buildReport.status}`);
      console.log(`boundary: ${buildReport.evidenceBoundary}`);
      if (buildReport.status === "skipped") {
        console.log(`stage: ${buildReport.skippedStage}`);
        console.log(buildReport.reason);
      } else {
        console.log(`compile: ${buildReport.compile.status}`);
        console.log(`executable: ${buildReport.compile.executable}`);
      }
      return;
    }
    const report = validateReportFile(args.file);
    console.log(`Windows hidden-window IMM32 composition report: ${args.file}`);
    console.log(`status: ${report.status}`);
    console.log(`boundary: ${report.evidenceBoundary}`);
    if (report.status === "skipped") {
      console.log(`stage: ${report.skippedStage}`);
      console.log(report.reason);
      if (report.observationChecksum !== null) {
        console.log(`checksum: ${report.observationChecksum}`);
        console.log(
          `observed composition: ${JSON.stringify(report.observation.himc.observedCompositionString)} (units=${report.observation.himc.observedUtf16UnitCount}, bytes=${report.observation.himc.observedUtf16ByteCount}, equal=${report.observation.himc.compositionStringEqual})`,
        );
        console.log(
          `external session: ${report.observation.externalSession.status} — ${report.observation.externalSession.reason}`,
        );
        console.log(
          `repeats: ${report.repeat.passedRuns}/${report.repeat.attemptedRuns} identical=${report.repeat.identical}`,
        );
      }
      return;
    }
    console.log(`checksum: ${report.observationChecksum}`);
    console.log(
      `composition: ${report.observation.himc.observedCompositionString} (units=${report.observation.himc.observedUtf16UnitCount})`,
    );
    console.log(
      `external session: ${report.observation.externalSession.status} — ${report.observation.externalSession.reason}`,
    );
    console.log(
      `repeats: ${report.repeat.passedRuns}/${report.repeat.attemptedRuns} identical=${report.repeat.identical}`,
    );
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
