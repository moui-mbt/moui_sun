#!/usr/bin/env node

// Strict fail-closed validator for macOS AppKit external input-method reports.
// A passed report must prove a real composition-capable TIS source, synthetic
// NSEvent keyDown delivery through interpretKeyEvents:, nonempty marked/preedit
// and commit callbacks with normalized Sun bridge events, changed entry state,
// absent candidate anchor, complete cleanup, and repeat-identical observations.
// Explicit prerequisite SKIP reports are accepted only when they pin the
// boundary, enumerated sources, cleanup, and make no observation claims.
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import {
  ACTIVATION_DIAGNOSTIC_CAP,
  ACTIVATION_KEYS,
  ACTIVATION_MAX_ATTEMPTS,
  ACTIVATION_MAX_DIAGNOSTICS_TOTAL,
  ACTIVATION_MAX_ELAPSED_MS,
  ACTIVATION_MONITOR_BUDGET_MS,
  ACTIVATION_MONITOR_INTERVAL_MS,
  ACTIVATION_POLICIES,
  ACTIVATION_RESULT_KEYS,
  ALL_FALSE_CLAIMS,
  ANCHOR_ABSENT_REASON,
  BRIDGE_API_AVAILABLE_REASON,
  BRIDGE_KEYS,
  BRIDGE_DETACHED_REASON,
  BRIDGE_DETACHED_STATUS,
  BRIDGE_MAP_REASON,
  CALLBACK_COUNT_KEYS,
  CALLBACK_RECORD_KEYS,
  CHECKSUM_ALGORITHM,
  CHECKSUM_SCOPE,
  CLEANUP_KEYS,
  COMMAND_SELECTOR_KEYS,
  COMMIT_EVENT_KEYS,
  COMPOSITION_KEYS,
  DELIVERY_EVENT_KEYS,
  ENABLE_RESTORE_KEYS,
  ENTRY_KEYS,
  EVIDENCE_BOUNDARY,
  FAILURE_EVIDENCE_KEYS,
  FRAME_ANCHOR_KEYS,
  ANCHOR_QUERY_KEYS,
  INPUT_DELIVERY_KEYS,
  INPUT_SOURCES_KEYS,
  JAPANESE_SEQUENCE,
  KEY_EVENT_ATTEMPT_KEYS,
  KNOWN_FAILURE_STAGES,
  KNOWN_SKIP_STAGES,
  MAX_SELECTION_ATTEMPTS,
  OBSERVATION_KEYS,
  PASSED_CLAIMS,
  PINYIN_SEQUENCE,
  PREEDIT_UPDATE_KEYS,
  RANGE_KEYS,
  RANGE_QUERY_KEYS,
  RAW_REPORT_KEYS,
  RAW_REPORT_KIND,
  REPORT_KEYS,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  RESTORE_ATTEMPT_KEYS,
  RESTORE_SUMMARY_KEYS,
  RECT_KEYS,
  RUNTIME_KEYS,
  SKIP_EVIDENCE_KEYS,
  SOURCE_DESCRIPTOR_KEYS,
  TIS_ENUMERATION_METHOD,
  UNMARK_EVENT_KEYS,
  canonicalJson,
  deterministicRepeatProjection,
  observationChecksum,
} from "./report-schema.mjs";

export const CLIENT_CLASS = "MoUISunMacExternalIMEProbeClient";
export const DELIVERY_METHOD =
  "NSView interpretKeyEvents: synthetic NSEventTypeKeyDown events";

const CALLBACK_MAPPINGS = Object.freeze({
  setMarkedText: Object.freeze({ rawCode: 201, label: "update" }),
  unmarkText: Object.freeze({ rawCode: 202, label: "cancel" }),
  insertText: Object.freeze({ rawCode: 203, label: "commit" }),
  selectedRange: Object.freeze({ rawCode: 204, label: "selected-range" }),
  markedRange: Object.freeze({ rawCode: 205, label: "start" }),
  firstRectForCharacterRange: Object.freeze({ rawCode: 206, label: "anchor" }),
});

const ZERO_CALLBACK_COUNTS = Object.freeze({
  setMarkedText: 0,
  unmarkText: 0,
  insertText: 0,
  selectedRange: 0,
  markedRange: 0,
  firstRectForCharacterRange: 0,
  doCommandBySelector: 0,
});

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

function isIntegerOrNull(value) {
  return value === null || Number.isInteger(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function isBoolean(value) {
  return typeof value === "boolean";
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
  require(
    actual === canonicalJson(expected),
    `${file}: ${label} must match the pinned observed value`,
  );
}

function validateRange(range, file, label) {
  requireKeys(range, RANGE_KEYS, file, label);
  require(
    range.location === null || isNonNegativeInteger(range.location),
    `${file}: ${label}.location must be a non-negative integer or null`,
  );
  require(
    range.length === null || isNonNegativeInteger(range.length),
    `${file}: ${label}.length must be a non-negative integer or null`,
  );
}

function validateEntry(entry, file, label) {
  requireKeys(entry, ENTRY_KEYS, file, label);
  require(typeof entry.text === "string", `${file}: ${label}.text must be a string`);
  require(
    isNonNegativeInteger(entry.caret),
    `${file}: ${label}.caret must be a non-negative integer`,
  );
  if (entry.selection !== null) {
    requireKeys(entry.selection, RANGE_KEYS, file, `${label}.selection`);
    require(
      isNonNegativeInteger(entry.selection.location) &&
        isNonNegativeInteger(entry.selection.length),
      `${file}: ${label}.selection must be a valid range or null`,
    );
  }
}

function validateSourceDescriptor(descriptor, file, label) {
  requireKeys(descriptor, SOURCE_DESCRIPTOR_KEYS, file, label);
  for (const key of ["sourceId", "bundleId", "modeId", "parentId", "category", "sourceType"]) {
    require(
      descriptor[key] === null || typeof descriptor[key] === "string",
      `${file}: ${label}.${key} must be a string or null`,
    );
  }
  require(nonEmpty(descriptor.sourceId), `${file}: ${label}.sourceId is empty`);
  require(
    Array.isArray(descriptor.languages) &&
      descriptor.languages.every(nonEmpty),
    `${file}: ${label}.languages must be an array of non-empty TIS language codes`,
  );
  const sortedLanguages = [...descriptor.languages].sort();
  requireExact(
    descriptor.languages,
    sortedLanguages,
    file,
    `${label}.languages`,
  );
  for (const key of [
    "enabled",
    "selectable",
    "enableCapable",
    "asciiCapable",
    "selected",
  ]) {
    require(isBoolean(descriptor[key]), `${file}: ${label}.${key} must be boolean`);
  }
}

function sourceSortKey(descriptor) {
  return `${descriptor.sourceId}\u0000${descriptor.modeId ?? ""}`;
}

function validateSourceList(sources, file, label) {
  require(Array.isArray(sources), `${file}: ${label} must be an array`);
  let previous = null;
  sources.forEach((source, index) => {
    validateSourceDescriptor(source, file, `${label}[${index}]`);
    const key = sourceSortKey(source);
    require(
      previous === null || previous < key,
      `${file}: ${label} must be strictly sorted by sourceId then modeId without duplicates`,
    );
    previous = key;
  });
}

function candidateKind(descriptor) {
  const sourceId = descriptor.sourceId.toLowerCase();
  const modeId = (descriptor.modeId ?? "").toLowerCase();
  const languages = descriptor.languages.map(language => language.toLowerCase());
  if (
    sourceId.includes("fixture") ||
    sourceId.includes("fixture-") ||
    sourceId.includes("mock") ||
    sourceId.includes("fake") ||
    modeId.includes("fixture") ||
    modeId.includes("mock") ||
    modeId.includes("fake")
  ) {
    return null;
  }
  const hasJapanese = languages.some(
    language => language === "ja" || language.startsWith("ja-"),
  );
  const hasSimplifiedChinese = languages.some(
    language =>
      language === "zh-hans" ||
      language.startsWith("zh-hans") ||
      language === "zh-cn" ||
      language.startsWith("zh-cn"),
  );
  const mode = `${sourceId} ${modeId}`;
  const asciiRomanMode =
    modeId.length > 0 &&
    /(?:^|[.\s_-])(roman|ascii)(?:$|[.\s_-])/.test(modeId) &&
    !mode.includes("romajityping");
  if (
    hasJapanese &&
    (mode.includes("inputmethod.kotoeri") || mode.includes("romajityping")) &&
    descriptor.modeId !== null &&
    nonEmpty(descriptor.modeId) &&
    !asciiRomanMode
  ) {
    return { kind: "japanese-kotoeri", sequence: JAPANESE_SEQUENCE };
  }
  if (
    hasSimplifiedChinese &&
    (mode.includes("scim.itabc") ||
      mode.includes("scim.pinyin") ||
      mode.includes("inputmethod.pinyin")) &&
    descriptor.modeId !== null &&
    nonEmpty(descriptor.modeId)
  ) {
    return { kind: "simplified-chinese-pinyin", sequence: PINYIN_SEQUENCE };
  }
  return null;
}

function selectionPriority(descriptor) {
  const kind = candidateKind(descriptor);
  if (kind === null) {
    return null;
  }
  if (kind.kind === "simplified-chinese-pinyin") {
    return 0;
  }
  const modeId = (descriptor.modeId ?? "").toLowerCase();
  return modeId ===
    "com.apple.inputmethod.kotoeri.romajityping.japanese"
    ? 0
    : 1;
}

function orderedSelectionPlan(candidates) {
  return [...candidates]
    .sort((left, right) => {
      const leftPriority = selectionPriority(left);
      const rightPriority = selectionPriority(right);
      if (leftPriority !== rightPriority) {
        return leftPriority - rightPriority;
      }
      const leftKey = sourceSortKey(left);
      const rightKey = sourceSortKey(right);
      return leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0;
    })
    .slice(0, MAX_SELECTION_ATTEMPTS);
}

function validateSelectionAttempt(attempt, file, label) {
  requireKeys(attempt, RESTORE_ATTEMPT_KEYS, file, label);
  require(nonEmpty(attempt.sourceId), `${file}: ${label}.sourceId is empty`);
  require(
    attempt.modeId === null || typeof attempt.modeId === "string",
    `${file}: ${label}.modeId must be a string or null`,
  );
  require(
    attempt.parentId === null || typeof attempt.parentId === "string",
    `${file}: ${label}.parentId must be a string or null`,
  );
  for (const key of [
    "parentWasEnabled",
    "parentEnableAttempted",
    "modeWasEnabled",
    "modeEnableAttempted",
    "selectAttempted",
    "selectedVerified",
    "currentRestoreAttempted",
    "currentRestoreVerified",
  ]) {
    require(isBoolean(attempt[key]), `${file}: ${label}.${key} must be boolean`);
  }
  for (const key of [
    "parentEnableStatus",
    "modeEnableStatus",
    "selectStatus",
    "currentRestoreStatus",
  ]) {
    require(
      isIntegerOrNull(attempt[key]),
      `${file}: ${label}.${key} must be an integer OSStatus or null`,
    );
  }
  if (attempt.parentEnableAttempted) {
    require(
      Number.isInteger(attempt.parentEnableStatus),
      `${file}: ${label}.parentEnableAttempted requires parentEnableStatus`,
    );
  }
  if (attempt.modeEnableAttempted) {
    require(
      Number.isInteger(attempt.modeEnableStatus),
      `${file}: ${label}.modeEnableAttempted requires modeEnableStatus`,
    );
  }
  if (attempt.selectAttempted) {
    require(
      Number.isInteger(attempt.selectStatus),
      `${file}: ${label}.selectAttempted requires selectStatus`,
    );
  }
  if (!attempt.selectAttempted) {
    require(
      attempt.selectStatus === null && attempt.selectedVerified === false,
      `${file}: ${label} without selectAttempted must record null selectStatus and selectedVerified false`,
    );
  }
  if (attempt.selectedVerified) {
    require(
      attempt.selectAttempted === true &&
        attempt.selectStatus === 0,
      `${file}: ${label}.selectedVerified requires selectAttempted and selectStatus 0`,
    );
  }
  require(nonEmpty(attempt.detail), `${file}: ${label}.detail is empty`);
}

function validateSelectionAttemptPolicy(
  attempts,
  candidates,
  file,
  label,
) {
  require(
    attempts.length <= MAX_SELECTION_ATTEMPTS,
    `${file}: ${label}.selectionAttempts may attempt at most ${MAX_SELECTION_ATTEMPTS} candidates`,
  );
  if (candidates.length === 0) {
    return;
  }
  const plan = orderedSelectionPlan(candidates);
  require(
    attempts.length <= plan.length,
    `${file}: ${label}.selectionAttempts cannot exceed the deterministic preferred candidate plan`,
  );
  for (const [index, attempt] of attempts.entries()) {
    const expected = plan[index];
    require(
      expected !== undefined &&
        attempt.sourceId === expected.sourceId &&
        attempt.modeId === expected.modeId,
      `${file}: ${label}.selectionAttempts[${index}] must follow deterministic preferred candidate order`,
    );
  }
}

function validateEnableRestore(restore, file, label) {
  requireKeys(restore, ENABLE_RESTORE_KEYS, file, label);
  require(nonEmpty(restore.sourceId), `${file}: ${label}.sourceId is empty`);
  require(
    restore.disableAttempted === true &&
      Number.isInteger(restore.disableStatus),
    `${file}: ${label} must record an attempted TISDisableInputSource`,
  );
  require(
    restore.restoredEnabled === false,
    `${file}: ${label}.restoredEnabled must be false`,
  );
}

function validateEnableRestoreConsistency(
  attempts,
  restores,
  file,
  label,
) {
  const probeEnabledSources = [];
  for (const [index, attempt] of attempts.entries()) {
    if (attempt.parentEnableAttempted && attempt.parentEnableStatus === 0) {
      if (!probeEnabledSources.includes(attempt.parentId)) {
        probeEnabledSources.push(attempt.parentId);
      }
    }
    if (attempt.modeEnableAttempted && attempt.modeEnableStatus === 0) {
      if (!probeEnabledSources.includes(attempt.sourceId)) {
        probeEnabledSources.push(attempt.sourceId);
      }
    }
  }
  for (const [index, attempt] of attempts.entries()) {
    if (attempt.parentEnableAttempted && attempt.parentEnableStatus === 0) {
      require(
        restores.some(entry => entry.sourceId === attempt.parentId),
        `${file}: ${label}.selectionAttempts[${index}] enabled parent ${attempt.parentId} without recording its disable restore`,
      );
    }
    if (attempt.modeEnableAttempted && attempt.modeEnableStatus === 0) {
      require(
        restores.some(entry => entry.sourceId === attempt.sourceId),
        `${file}: ${label}.selectionAttempts[${index}] enabled source ${attempt.sourceId} without recording its disable restore`,
      );
    }
  }
  const sortedRestoreIds = restores
    .map(entry => entry.sourceId)
    .sort();
  require(
    new Set(sortedRestoreIds).size === sortedRestoreIds.length,
    `${file}: ${label}.enableRestores must not duplicate a source`,
  );
  for (const [index, restore] of restores.entries()) {
    require(
      probeEnabledSources.includes(restore.sourceId),
      `${file}: ${label}.enableRestores[${index}] restores a source the probe did not enable`,
    );
  }
  const expectedRestoreIds = [...probeEnabledSources].reverse();
  require(
    expectedRestoreIds.length === restores.length &&
      expectedRestoreIds.every((sourceId, index) =>
        restores[index].sourceId === sourceId,
      ),
    `${file}: ${label}.enableRestores must reverse the accumulated probe-enable order`,
  );
}

function validateRuntime(runtime, file) {
  requireKeys(runtime, RUNTIME_KEYS, file, "observation.runtime");
  require(
    runtime.platform === "macos",
    `${file}: observation.runtime.platform must be macos`,
  );
  require(
    typeof runtime.macosVersion === "string" &&
      /^\d+\.\d+\.\d+$/.test(runtime.macosVersion),
    `${file}: observation.runtime.macosVersion must record the OS version`,
  );
  require(nonEmpty(runtime.macosVersionString), `${file}: observation.runtime.macosVersionString is empty`);
  require(nonEmpty(runtime.architecture), `${file}: observation.runtime.architecture is empty`);
  require(
    runtime.appKitBundleIdentifier === "com.apple.AppKit",
    `${file}: observation.runtime.appKitBundleIdentifier must be com.apple.AppKit`,
  );
  require(nonEmpty(runtime.appKitVersion), `${file}: observation.runtime.appKitVersion is empty`);
  require(
    runtime.coreFoundationBundleIdentifier === "com.apple.CoreFoundation",
    `${file}: observation.runtime.coreFoundationBundleIdentifier must be com.apple.CoreFoundation`,
  );
  require(nonEmpty(runtime.coreFoundationVersion), `${file}: observation.runtime.coreFoundationVersion is empty`);
  require(
    nonEmpty(runtime.coreFoundationShortVersion),
    `${file}: observation.runtime.coreFoundationShortVersion is empty`,
  );
  require(
    runtime.windowServerSession === true,
    `${file}: observation.runtime.windowServerSession must be true for a passed AppKit session`,
  );
}

function validateInputSources(inputSources, file) {
  requireKeys(
    inputSources,
    INPUT_SOURCES_KEYS,
    file,
    "observation.inputSources",
  );
  require(
    inputSources.enumerationAttempted === true &&
      inputSources.enumerationMethod === TIS_ENUMERATION_METHOD,
    `${file}: observation.inputSources must enumerate TIS input sources through ${TIS_ENUMERATION_METHOD}`,
  );
  validateSourceList(
    inputSources.enumerated,
    file,
    "observation.inputSources.enumerated",
  );
  require(
    inputSources.enumerated.length > 0,
    `${file}: observation.inputSources.enumerated must not be empty`,
  );
  require(
    inputSources.enumeratedCount === inputSources.enumerated.length,
    `${file}: observation.inputSources.enumeratedCount must match enumerated array length`,
  );
  validateSourceDescriptor(
    inputSources.currentBefore,
    file,
    "observation.inputSources.currentBefore",
  );
  validateSourceDescriptor(
    inputSources.currentAfter,
    file,
    "observation.inputSources.currentAfter",
  );
  require(
    inputSources.currentBefore.selected === true &&
      inputSources.currentAfter.selected === true,
    `${file}: observation.inputSources current source must record TIS selected state`,
  );
  require(
    inputSources.currentAfter.sourceId === inputSources.currentBefore.sourceId &&
      inputSources.currentAfter.modeId === inputSources.currentBefore.modeId,
    `${file}: observation.inputSources current source was not restored to its pre-probe identity`,
  );
  require(
    inputSources.currentAfter.enabled === inputSources.currentBefore.enabled,
    `${file}: observation.inputSources restore must preserve current source enabled state`,
  );
  validateSourceList(
    inputSources.candidates,
    file,
    "observation.inputSources.candidates",
  );
  require(
    inputSources.candidates.length > 0,
    `${file}: observation.inputSources.candidates must record composition-capable sources`,
  );
  validateSourceDescriptor(
    inputSources.selected,
    file,
    "observation.inputSources.selected",
  );
  require(
    inputSources.selectedVerified === true,
    `${file}: observation.inputSources.selectedVerified must be true`,
  );
  const selectedCandidate = candidateKind(inputSources.selected);
  require(
    selectedCandidate !== null,
    `${file}: observation.inputSources.selected must be a real composition-capable Japanese or Pinyin TIS source`,
  );
  require(
    inputSources.candidates.some(
      candidate =>
        candidate.sourceId === inputSources.selected.sourceId &&
        candidate.modeId === inputSources.selected.modeId,
    ),
    `${file}: observation.inputSources.selected must come from the enumerated candidate list`,
  );
  require(
    Array.isArray(inputSources.selectionAttempts) &&
      inputSources.selectionAttempts.length > 0,
    `${file}: observation.inputSources.selectionAttempts must record source selection`,
  );
  inputSources.selectionAttempts.forEach((attempt, index) =>
    validateSelectionAttempt(
      attempt,
      file,
      `observation.inputSources.selectionAttempts[${index}]`,
    ),
  );
  validateSelectionAttemptPolicy(
    inputSources.selectionAttempts,
    inputSources.candidates,
    file,
    "observation.inputSources",
  );
  const verifiedAttempt = inputSources.selectionAttempts.find(
    attempt =>
      attempt.selectedVerified === true &&
      attempt.selectAttempted === true &&
      attempt.selectStatus === 0 &&
      attempt.sourceId === inputSources.selected.sourceId &&
      attempt.modeId === inputSources.selected.modeId,
  );
  require(
    verifiedAttempt !== undefined,
    `${file}: observation.inputSources.selectionAttempts must record a successful verified TIS selection`,
  );
  const verifiedAttemptIndex =
    inputSources.selectionAttempts.indexOf(verifiedAttempt);
  require(
    verifiedAttemptIndex === inputSources.selectionAttempts.length - 1 &&
      inputSources.selectionAttempts
        .slice(0, verifiedAttemptIndex)
        .every(attempt => attempt.selectedVerified === false),
    `${file}: observation.inputSources.selectionAttempts must stop at the final verified selection and retain only failed preceding attempts`,
  );
  require(
    Array.isArray(inputSources.enableRestores),
    `${file}: observation.inputSources.enableRestores must be an array`,
  );
  inputSources.enableRestores.forEach((restore, index) =>
    validateEnableRestore(
      restore,
      file,
      `observation.inputSources.enableRestores[${index}]`,
    ),
  );
  validateEnableRestoreConsistency(
    inputSources.selectionAttempts,
    inputSources.enableRestores,
    file,
    "observation.inputSources",
  );
  requireKeys(
    inputSources.restored,
    RESTORE_SUMMARY_KEYS,
    file,
    "observation.inputSources.restored",
  );
  require(
    inputSources.restored.previousSourceId === inputSources.currentBefore.sourceId &&
      inputSources.restored.previousModeId === inputSources.currentBefore.modeId,
    `${file}: observation.inputSources.restored must pin the previous source identity`,
  );
  require(
    inputSources.restored.restoreCalled === true &&
      inputSources.restored.restoreStatus === 0 &&
      inputSources.restored.verified === true &&
      inputSources.restored.enabledStateRestored === true,
    `${file}: observation.inputSources.restored must verify restored current source and enabled state`,
  );
  return selectedCandidate;
}

function validateInputDelivery(inputDelivery, selectedCandidate, file) {
  requireKeys(
    inputDelivery,
    INPUT_DELIVERY_KEYS,
    file,
    "observation.inputDelivery",
  );
  require(
    inputDelivery.clientClass === CLIENT_CLASS,
    `${file}: observation.inputDelivery.clientClass must be ${CLIENT_CLASS}`,
  );
  const activationResult = validateActivation(
    inputDelivery.activation,
    file,
    "observation.inputDelivery.activation",
  );
  require(
    activationReady(activationResult),
    `${file}: observation.inputDelivery.activation.result must prove the visible on-screen key window, first responder, and current NSTextInputContext were active`,
  );
  require(
    typeof inputDelivery.method === "string" &&
      inputDelivery.method === DELIVERY_METHOD,
    `${file}: observation.inputDelivery.method must be ${DELIVERY_METHOD}`,
  );
  require(
    Array.isArray(inputDelivery.events),
    `${file}: observation.inputDelivery.events must be an array`,
  );
  require(
    inputDelivery.events.length === selectedCandidate.sequence.length,
    `${file}: observation.inputDelivery.events must match the bounded ${selectedCandidate.kind} key sequence`,
  );
  let totalCallbackDelta = 0;
  inputDelivery.events.forEach((event, index) => {
    const expected = selectedCandidate.sequence[index];
    requireKeys(
      event,
      DELIVERY_EVENT_KEYS,
      file,
      `observation.inputDelivery.events[${index}]`,
    );
    require(
      event.sequenceIndex === index,
      `${file}: observation.inputDelivery.events[${index}].sequenceIndex must be ${index}`,
    );
    require(
      event.character === expected.character &&
        event.keyCode === expected.keyCode,
      `${file}: observation.inputDelivery.events[${index}] must record key ${expected.character} (keyCode ${expected.keyCode})`,
    );
    require(
      event.eventType === "NSEventTypeKeyDown" &&
        event.modifierFlags === 0 &&
        event.isRepeat === false,
      `${file}: observation.inputDelivery.events[${index}] must be a deterministic non-repeat keyDown`,
    );
    require(
      isNonNegativeInteger(event.callbacksBefore) &&
        isNonNegativeInteger(event.callbacksAfter),
      `${file}: observation.inputDelivery.events[${index}] callback counts must be non-negative integers`,
    );
    require(
      event.callbackDelta === event.callbacksAfter - event.callbacksBefore &&
        event.callbackDelta >= 0,
      `${file}: observation.inputDelivery.events[${index}].callbackDelta must match callbacksAfter - callbacksBefore`,
    );
    totalCallbackDelta += event.callbackDelta;
  });
  require(
    totalCallbackDelta > 0,
    `${file}: observation.inputDelivery must record at least one NSTextInputClient callback during keyDown delivery`,
  );
}

function validateActivationResult(result, file, label) {
  requireKeys(result, ACTIVATION_RESULT_KEYS, file, label);
  for (const key of ACTIVATION_RESULT_KEYS) {
    require(
      isBoolean(result[key]),
      `${file}: ${label}.${key} must be boolean`,
    );
  }
  return result;
}

function activationReady(result) {
  return ACTIVATION_RESULT_KEYS.every(key => result[key] === true);
}

function validateActivation(activation, file, label) {
  requireKeys(activation, ACTIVATION_KEYS, file, label);
  require(
    ACTIVATION_POLICIES.includes(activation.activationPolicyOriginal),
    `${file}: ${label}.activationPolicyOriginal must be one of prohibited, accessory, or regular`,
  );
  require(
    activation.activationPolicyRegular === true,
    `${file}: ${label}.activationPolicyRegular must prove the probe switched to the Regular activation policy`,
  );
  require(
    activation.windowOnScreen === true && activation.windowAlphaOne === true,
    `${file}: ${label} must prove a visible on-screen opaque window configuration`,
  );
  require(
    activation.monitorIntervalMs === ACTIVATION_MONITOR_INTERVAL_MS &&
      activation.monitorBudgetMs === ACTIVATION_MONITOR_BUDGET_MS &&
      activation.diagnosticCap === ACTIVATION_DIAGNOSTIC_CAP,
    `${file}: ${label} must pin the ${ACTIVATION_MONITOR_INTERVAL_MS}ms retry interval, ${ACTIVATION_MONITOR_BUDGET_MS}ms budget, and ${ACTIVATION_DIAGNOSTIC_CAP}-line diagnostic cap`,
  );
  validateActivationResult(
    activation.result,
    file,
    `${label}.result`,
  );
  require(
    isNonNegativeInteger(activation.attemptCount) &&
      activation.attemptCount >= 1 &&
      activation.attemptCount <= ACTIVATION_MAX_ATTEMPTS,
    `${file}: ${label}.attemptCount must be an integer from 1 through ${ACTIVATION_MAX_ATTEMPTS}`,
  );
  require(
    isNonNegativeInteger(activation.elapsedMs) &&
      activation.elapsedMs <= ACTIVATION_MAX_ELAPSED_MS,
    `${file}: ${label}.elapsedMs must be a non-negative integer within the bounded activation budget`,
  );
  require(
    isNonNegativeInteger(activation.diagnosticsEmitted) &&
      activation.diagnosticsEmitted >= 1 &&
      activation.diagnosticsEmitted <= ACTIVATION_DIAGNOSTIC_CAP,
    `${file}: ${label}.diagnosticsEmitted must be an integer from 1 through ${ACTIVATION_DIAGNOSTIC_CAP}`,
  );
  require(
    isNonNegativeInteger(activation.diagnosticsSuppressed) &&
      activation.diagnosticsEmitted + activation.diagnosticsSuppressed <=
        ACTIVATION_MAX_DIAGNOSTICS_TOTAL,
    `${file}: ${label}.diagnosticsSuppressed must keep emitted plus suppressed activation diagnostics bounded`,
  );
  return activation.result;
}

function validateCallbackRecords(records, file) {
  require(
    Array.isArray(records) && records.length > 0,
    `${file}: observation.bridge.callbackRecords must record normalized Sun bridge callbacks`,
  );
  records.forEach((record, index) => {
    requireKeys(
      record,
      CALLBACK_RECORD_KEYS,
      file,
      `observation.bridge.callbackRecords[${index}]`,
    );
    require(
      Number.isInteger(record.sequenceIndex) && record.sequenceIndex >= -1,
      `${file}: observation.bridge.callbackRecords[${index}].sequenceIndex must be an integer >= -1`,
    );
    const expected = CALLBACK_MAPPINGS[record.callback];
    require(
      expected !== undefined,
      `${file}: observation.bridge.callbackRecords[${index}].callback must be an NSTextInputClient callback`,
    );
    require(
      record.rawCode === expected.rawCode,
      `${file}: observation.bridge.callbackRecords[${index}].rawCode must be ${expected.rawCode}`,
    );
    require(
      record.normalizedLabel === expected.label,
      `${file}: observation.bridge.callbackRecords[${index}].normalizedLabel must be ${expected.label}`,
    );
    require(
      record.normalizedStatus === 0 &&
        record.normalizedStatusName === "ok",
      `${file}: observation.bridge.callbackRecords[${index}] must record Sun normalized status ok`,
    );
    const expectedReason =
      expected.label === "anchor"
        ? ANCHOR_ABSENT_REASON
        : BRIDGE_MAP_REASON;
    require(
      record.reason === expectedReason,
      `${file}: observation.bridge.callbackRecords[${index}].reason must match the Sun bridge reason`,
    );
  });
}

function validateBridge(bridge, file) {
  requireKeys(bridge, BRIDGE_KEYS, file, "observation.bridge");
  require(
    bridge.apiProbeCode === 1 &&
      bridge.apiProbeStatus === "available" &&
      bridge.apiProbeReason === BRIDGE_API_AVAILABLE_REASON,
    `${file}: observation.bridge.apiProbe must record the available AppKit NSTextInputClient bridge`,
  );
  require(
    bridge.handleCreated === true && bridge.handleNonNull === true,
    `${file}: observation.bridge must record a created Sun bridge handle`,
  );
  validateCallbackRecords(
    bridge.callbackRecords,
    file,
  );
  const hasUpdate = bridge.callbackRecords.some(
    record =>
      record.callback === "setMarkedText" &&
      record.rawCode === 201 &&
      record.normalizedLabel === "update",
  );
  const hasCommit = bridge.callbackRecords.some(
    record =>
      record.callback === "insertText" &&
      record.rawCode === 203 &&
      record.normalizedLabel === "commit",
  );
  require(
    hasUpdate && hasCommit,
    `${file}: observation.bridge.callbackRecords must include mapped marked-text update and commit callbacks`,
  );
  require(
    bridge.disposeCalled === true,
    `${file}: observation.bridge.disposeCalled must be true`,
  );
  require(
    bridge.disposeDetachedStatus === BRIDGE_DETACHED_STATUS &&
      bridge.disposeDetachedReason === BRIDGE_DETACHED_REASON,
    `${file}: observation.bridge must verify the disposed handle is detached`,
  );
}

function validatePreeditUpdate(update, file, label) {
  requireKeys(update, PREEDIT_UPDATE_KEYS, file, label);
  require(
    Number.isInteger(update.sequenceIndex) && update.sequenceIndex >= -1,
    `${file}: ${label}.sequenceIndex must be an integer >= -1`,
  );
  require(typeof update.text === "string", `${file}: ${label}.text must be a string`);
  require(
    isIntegerOrNull(update.selectedLocation) &&
      isIntegerOrNull(update.selectedLength) &&
      isIntegerOrNull(update.replacementLocation) &&
      isIntegerOrNull(update.replacementLength),
    `${file}: ${label} selected/replacement range fields must be integers or null`,
  );
  validateEntry(update.entryBefore, file, `${label}.entryBefore`);
  validateEntry(update.entryAfter, file, `${label}.entryAfter`);
  validateRange(update.markedRangeBefore, file, `${label}.markedRangeBefore`);
  validateRange(update.markedRangeAfter, file, `${label}.markedRangeAfter`);
  require(
    update.normalizedLabel === "update" && update.normalizedStatus === 0,
    `${file}: ${label} must map setMarkedText to normalized update with status 0`,
  );
}

function validateUnmarkEvent(event, file, label) {
  requireKeys(event, UNMARK_EVENT_KEYS, file, label);
  require(
    Number.isInteger(event.sequenceIndex) && event.sequenceIndex >= -1,
    `${file}: ${label}.sequenceIndex must be an integer >= -1`,
  );
  require(
    typeof event.textBefore === "string" &&
      event.textAfter === "" &&
      event.normalizedLabel === "cancel" &&
      event.normalizedStatus === 0,
    `${file}: ${label} must record an unmarkText cancel mapping`,
  );
}

function validateCommitEvent(event, file, label) {
  requireKeys(event, COMMIT_EVENT_KEYS, file, label);
  require(
    Number.isInteger(event.sequenceIndex) && event.sequenceIndex >= -1,
    `${file}: ${label}.sequenceIndex must be an integer >= -1`,
  );
  require(typeof event.text === "string", `${file}: ${label}.text must be a string`);
  require(
    isIntegerOrNull(event.replacementLocation) &&
      isIntegerOrNull(event.replacementLength),
    `${file}: ${label} replacement range fields must be integers or null`,
  );
  validateEntry(event.entryBefore, file, `${label}.entryBefore`);
  validateEntry(event.entryAfter, file, `${label}.entryAfter`);
  validateRange(event.selectedRangeBefore, file, `${label}.selectedRangeBefore`);
  validateRange(event.selectedRangeAfter, file, `${label}.selectedRangeAfter`);
  require(
    isBoolean(event.markedCleared) &&
      event.normalizedLabel === "commit" &&
      event.normalizedStatus === 0,
    `${file}: ${label} must map insertText to normalized commit with status 0`,
  );
}

function validateRangeQuery(query, file, label) {
  requireKeys(query, RANGE_QUERY_KEYS, file, label);
  require(
    Number.isInteger(query.sequenceIndex) && query.sequenceIndex >= -1,
    `${file}: ${label}.sequenceIndex must be an integer >= -1`,
  );
  require(
    query.callback === "selectedRange" || query.callback === "markedRange",
    `${file}: ${label}.callback must be selectedRange or markedRange`,
  );
  const expectedLabel =
    query.callback === "selectedRange" ? "selected-range" : "start";
  require(
    query.normalizedLabel === expectedLabel &&
      query.normalizedStatus === 0 &&
      query.reason === BRIDGE_MAP_REASON,
    `${file}: ${label} must record the Sun normalized range mapping`,
  );
  validateRange(query.range, file, `${label}.range`);
}

function validateComposition(composition, selectedCandidate, file) {
  requireKeys(
    composition,
    COMPOSITION_KEYS,
    file,
    "observation.composition",
  );
  validateEntry(
    composition.entryInitial,
    file,
    "observation.composition.entryInitial",
  );
  requireExact(
    composition.entryInitial,
    { text: "", caret: 0, selection: null },
    file,
    "observation.composition.entryInitial",
  );
  require(
    Array.isArray(composition.preeditUpdates) &&
      composition.preeditUpdates.length > 0,
    `${file}: observation.composition.preeditUpdates must record setMarkedText callbacks`,
  );
  composition.preeditUpdates.forEach((update, index) =>
    validatePreeditUpdate(
      update,
      file,
      `observation.composition.preeditUpdates[${index}]`,
    ),
  );
  const nonEmptyPreedit = composition.preeditUpdates.filter(
    update => update.text.length > 0,
  );
  require(
    nonEmptyPreedit.some(update => update.sequenceIndex >= 0),
    `${file}: observation.composition must record nonzero marked/preedit text during the bounded key sequence`,
  );
  const sequenceLength = selectedCandidate.sequence.length;
  for (const update of composition.preeditUpdates) {
    require(
      update.sequenceIndex < sequenceLength,
      `${file}: observation.composition preedit callbacks must occur no later than the bounded key sequence`,
    );
  }

  require(
    Array.isArray(composition.unmarkEvents),
    `${file}: observation.composition.unmarkEvents must be an array`,
  );
  composition.unmarkEvents.forEach((event, index) =>
    validateUnmarkEvent(
      event,
      file,
      `observation.composition.unmarkEvents[${index}]`,
    ),
  );

  require(
    Array.isArray(composition.commitEvents) &&
      composition.commitEvents.length > 0,
    `${file}: observation.composition.commitEvents must record insertText commit callbacks`,
  );
  composition.commitEvents.forEach((event, index) =>
    validateCommitEvent(
      event,
      file,
      `observation.composition.commitEvents[${index}]`,
    ),
  );
  const nonEmptyCommits = composition.commitEvents.filter(
    event => event.text.length > 0,
  );
  require(
    nonEmptyCommits.some(event => event.sequenceIndex >= 0),
    `${file}: observation.composition must record nonzero commit text during the bounded key sequence`,
  );
  for (const event of composition.commitEvents) {
    require(
      event.sequenceIndex < sequenceLength,
      `${file}: observation.composition commit callbacks must occur no later than the bounded key sequence`,
    );
  }

  require(
    Array.isArray(composition.rangeQueries),
    `${file}: observation.composition.rangeQueries must be an array`,
  );
  composition.rangeQueries.forEach((query, index) =>
    validateRangeQuery(
      query,
      file,
      `observation.composition.rangeQueries[${index}]`,
    ),
  );
  require(
    Array.isArray(composition.commandSelectors),
    `${file}: observation.composition.commandSelectors must be an array`,
  );
  composition.commandSelectors.forEach((command, index) => {
    requireKeys(
      command,
      COMMAND_SELECTOR_KEYS,
      file,
      `observation.composition.commandSelectors[${index}]`,
    );
    require(
      Number.isInteger(command.sequenceIndex) && command.sequenceIndex >= -1,
      `${file}: observation.composition.commandSelectors[${index}].sequenceIndex must be an integer >= -1`,
    );
    require(nonEmpty(command.selector), `${file}: observation.composition.commandSelectors[${index}].selector is empty`);
  });

  validateEntry(
    composition.entryFinal,
    file,
    "observation.composition.entryFinal",
  );
  const boundedCommits = composition.commitEvents.filter(
    event => event.sequenceIndex >= 0 && event.text.length > 0,
  );
  require(
    boundedCommits.length > 0,
    `${file}: observation.composition must record a bounded commit callback`,
  );
  const lastCommit = boundedCommits[boundedCommits.length - 1];
  require(
    lastCommit.text.length > 0,
    `${file}: observation.composition last bounded commit callback must carry nonzero text`,
  );
  requireExact(
    composition.entryFinal,
    lastCommit.entryAfter,
    file,
    "observation.composition.entryFinal",
  );
  require(
    composition.entryFinal.text.length > 0 &&
      composition.entryFinal.text !== composition.entryInitial.text &&
      composition.entryFinal.caret === lastCommit.selectedRangeAfter.location &&
      (composition.entryFinal.selection === null
        ? lastCommit.selectedRangeAfter.length === 0
        : composition.entryFinal.selection.location ===
            lastCommit.selectedRangeAfter.location &&
          composition.entryFinal.selection.length ===
            lastCommit.selectedRangeAfter.length),
    `${file}: observation.composition must record entry text and caret/selection changing through commit`,
  );
  require(
    composition.entryTextChanged === true &&
      composition.preeditObserved === true &&
      composition.commitObserved === true,
    `${file}: observation.composition observed flags must all be true`,
  );
}

function validateRect(rect, file, label) {
  requireKeys(rect, RECT_KEYS, file, label);
  for (const key of RECT_KEYS) {
    require(isFiniteNumber(rect[key]), `${file}: ${label}.${key} must be finite`);
  }
}

function validateFrameAnchor(frameAnchor, file) {
  requireKeys(frameAnchor, FRAME_ANCHOR_KEYS, file, "observation.frameAnchor");
  require(
    Array.isArray(frameAnchor.queries),
    `${file}: observation.frameAnchor.queries must be an array`,
  );
  require(
    frameAnchor.observed === (frameAnchor.queries.length > 0),
    `${file}: observation.frameAnchor.observed must match query count`,
  );
  require(
    frameAnchor.anchorPresent === false,
    `${file}: observation.frameAnchor must record no candidate anchor presentation`,
  );
  frameAnchor.queries.forEach((query, index) => {
    requireKeys(
      query,
      ANCHOR_QUERY_KEYS,
      file,
      `observation.frameAnchor.queries[${index}]`,
    );
    require(
      Number.isInteger(query.sequenceIndex) && query.sequenceIndex >= -1,
      `${file}: observation.frameAnchor.queries[${index}].sequenceIndex must be an integer >= -1`,
    );
    validateRange(
      query.characterRange,
      file,
      `observation.frameAnchor.queries[${index}].characterRange`,
    );
    validateRange(
      query.actualRange,
      file,
      `observation.frameAnchor.queries[${index}].actualRange`,
    );
    validateRect(
      query.returnedRect,
      file,
      `observation.frameAnchor.queries[${index}].returnedRect`,
    );
    requireExact(
      query.returnedRect,
      { x: 0, y: 0, width: 0, height: 0 },
      file,
      `observation.frameAnchor.queries[${index}].returnedRect`,
    );
    require(
      query.normalizedLabel === "anchor" &&
        query.normalizedStatus === 0 &&
        query.anchorStatus === 0 &&
        query.anchorStatusName === "absent" &&
        query.anchorPresent === false &&
        query.reason === ANCHOR_ABSENT_REASON,
      `${file}: observation.frameAnchor.queries[${index}] must record the typed absent anchor`,
    );
  });
}

function validateCleanup(cleanup, file, label, requireComplete = true) {
  requireKeys(cleanup, CLEANUP_KEYS, file, label);
  // firstResponderCleared records the probe client identity proof
  // (window.firstResponder !== client), not that the slot must equal nil.
  for (const key of [
    "contextDeactivated",
    "inputContextCleared",
    "activationPolicyRestored",
    "activationMonitorInvalidated",
    "firstResponderCleared",
    "windowClosed",
    "clientDetached",
    "bridgeDisposedVerified",
    "sourceRestored",
    "sourceRestoreVerified",
    "probeEnabledSourcesDisabled",
    "enabledSourceMutationsRestored",
  ]) {
    require(isBoolean(cleanup[key]), `${file}: ${label}.${key} must be boolean`);
  }
  require(
    isNonNegativeInteger(cleanup.leakedProcesses),
    `${file}: ${label}.leakedProcesses must be a non-negative integer`,
  );
  require(
    isBoolean(cleanup.cleanupComplete),
    `${file}: ${label}.cleanupComplete must be boolean`,
  );
  if (requireComplete) {
    for (const key of [
      "contextDeactivated",
      "inputContextCleared",
      "activationPolicyRestored",
      "activationMonitorInvalidated",
      "firstResponderCleared",
      "windowClosed",
      "clientDetached",
      "bridgeDisposedVerified",
      "sourceRestored",
      "sourceRestoreVerified",
      "probeEnabledSourcesDisabled",
      "enabledSourceMutationsRestored",
    ]) {
      require(cleanup[key] === true, `${file}: ${label}.${key} must be true`);
    }
    require(
      cleanup.leakedProcesses === 0 && cleanup.cleanupComplete === true,
      `${file}: ${label} must record complete cleanup with no leaked processes`,
    );
  }
}

function validateObservation(observation, file = "<observation>") {
  requireKeys(observation, OBSERVATION_KEYS, file, "observation");
  validateRuntime(observation.runtime, file);
  const selectedCandidate = validateInputSources(
    observation.inputSources,
    file,
  );
  validateInputDelivery(observation.inputDelivery, selectedCandidate, file);
  validateBridge(observation.bridge, file);
  validateComposition(observation.composition, selectedCandidate, file);
  validateFrameAnchor(observation.frameAnchor, file);
  validateCleanup(observation.cleanup, file, "observation.cleanup");
  return observation;
}

function validateCallbackCounts(counts, file, label) {
  requireKeys(counts, CALLBACK_COUNT_KEYS, file, label);
  for (const key of CALLBACK_COUNT_KEYS) {
    require(
      isNonNegativeInteger(counts[key]),
      `${file}: ${label}.${key} must be a non-negative integer`,
    );
  }
}

function validateKeyEventAttempts(events, file, label) {
  require(Array.isArray(events), `${file}: ${label} must be an array`);
  events.forEach((event, index) => {
    requireKeys(
      event,
      KEY_EVENT_ATTEMPT_KEYS,
      file,
      `${label}[${index}]`,
    );
    require(
      isNonNegativeInteger(event.sequenceIndex),
      `${file}: ${label}[${index}].sequenceIndex must be a non-negative integer`,
    );
    require(nonEmpty(event.character), `${file}: ${label}[${index}].character is empty`);
    require(
      Number.isInteger(event.keyCode) && event.keyCode >= 0,
      `${file}: ${label}[${index}].keyCode must be a non-negative integer`,
    );
    require(
      typeof event.method === "string" && event.method.includes("interpretKeyEvents:"),
      `${file}: ${label}[${index}].method must record interpretKeyEvents: delivery`,
    );
  });
}

function validateSkipEvidence(skipEvidence, stage, reason, file) {
  requireKeys(skipEvidence, SKIP_EVIDENCE_KEYS, file, "skipEvidence");
  require(
    isBoolean(skipEvidence.enumerationAttempted),
    `${file}: skipEvidence.enumerationAttempted must be boolean`,
  );
  require(
    nonEmpty(skipEvidence.enumerationMethod),
    `${file}: skipEvidence.enumerationMethod is empty`,
  );
  require(
    nonEmpty(skipEvidence.reasonDetail),
    `${file}: skipEvidence.reasonDetail is empty`,
  );
  require(
    reason === `SKIP: ${skipEvidence.reasonDetail}`,
    `${file}: skipped report reason must equal "SKIP: " plus skipEvidence.reasonDetail`,
  );
  if (skipEvidence.currentSource !== null) {
    validateSourceDescriptor(skipEvidence.currentSource, file, "skipEvidence.currentSource");
  }
  if (skipEvidence.selectedCandidate !== null) {
    validateSourceDescriptor(
      skipEvidence.selectedCandidate,
      file,
      "skipEvidence.selectedCandidate",
    );
  }
  validateSourceList(
    skipEvidence.enumeratedSources,
    file,
    "skipEvidence.enumeratedSources",
  );
  validateSourceList(
    skipEvidence.compositionCandidates,
    file,
    "skipEvidence.compositionCandidates",
  );
  require(
    Array.isArray(skipEvidence.selectionAttempts),
    `${file}: skipEvidence.selectionAttempts must be an array`,
  );
  skipEvidence.selectionAttempts.forEach((attempt, index) =>
    validateSelectionAttempt(
      attempt,
      file,
      `skipEvidence.selectionAttempts[${index}]`,
    ),
  );
  validateSelectionAttemptPolicy(
    skipEvidence.selectionAttempts,
    skipEvidence.compositionCandidates,
    file,
    "skipEvidence",
  );
  require(
    Array.isArray(skipEvidence.enableRestores),
    `${file}: skipEvidence.enableRestores must be an array`,
  );
  skipEvidence.enableRestores.forEach((restore, index) =>
    validateEnableRestore(
      restore,
      file,
      `skipEvidence.enableRestores[${index}]`,
    ),
  );
  validateEnableRestoreConsistency(
    skipEvidence.selectionAttempts,
    skipEvidence.enableRestores,
    file,
    "skipEvidence",
  );
  validateKeyEventAttempts(
    skipEvidence.keyEventsAttempted,
    file,
    "skipEvidence.keyEventsAttempted",
  );
  validateCallbackCounts(
    skipEvidence.observedCallbackCounts,
    file,
    "skipEvidence.observedCallbackCounts",
  );
  const activationResult =
    skipEvidence.activation === null
      ? null
      : validateActivation(
          skipEvidence.activation,
          file,
          "skipEvidence.activation",
        );
  if (skipEvidence.cleanup !== null) {
    validateCleanup(
      skipEvidence.cleanup,
      file,
      "skipEvidence.cleanup",
      true,
    );
  }

  if (skipEvidence.enumerationAttempted) {
    require(
      skipEvidence.enumerationMethod === TIS_ENUMERATION_METHOD,
      `${file}: skipEvidence.enumerationMethod must be ${TIS_ENUMERATION_METHOD}`,
    );
  } else {
    require(
      skipEvidence.enumeratedSources.length === 0 &&
        skipEvidence.compositionCandidates.length === 0 &&
        skipEvidence.selectionAttempts.length === 0 &&
        skipEvidence.enableRestores.length === 0 &&
        skipEvidence.currentSource === null &&
        skipEvidence.selectedCandidate === null &&
        skipEvidence.keyEventsAttempted.length === 0,
      `${file}: skipEvidence must not carry TIS or key-event observations when enumeration was not attempted`,
    );
  }

  if (stage === "platform" || stage === "tooling") {
    require(
      skipEvidence.enumerationAttempted === false &&
        skipEvidence.activation === null &&
        skipEvidence.cleanup === null,
      `${file}: ${stage} SKIP must not claim AppKit activation, TIS observations, or cleanup`,
    );
  } else if (stage === "window-session") {
    require(
      skipEvidence.enumerationAttempted === false &&
        skipEvidence.selectedCandidate === null &&
        skipEvidence.keyEventsAttempted.length === 0 &&
        skipEvidence.activation === null &&
        skipEvidence.cleanup !== null,
      `${file}: window-session SKIP must stop before activation, enumeration, and key delivery, and record bridge/policy cleanup`,
    );
  } else if (stage === "appkit-init") {
    require(
      skipEvidence.enumerationAttempted === false &&
        skipEvidence.selectedCandidate === null &&
        skipEvidence.keyEventsAttempted.length === 0,
      `${file}: appkit-init SKIP must stop before TIS source enumeration and key delivery`,
    );
    if (skipEvidence.activation === null) {
      require(
        skipEvidence.cleanup === null &&
          /NSApplication initialization failed/i.test(
            skipEvidence.reasonDetail,
          ),
        `${file}: resource-free appkit-init SKIP must record NSApplication initialization failure with no activation or cleanup claim`,
      );
    } else {
      require(
        skipEvidence.cleanup !== null && !activationReady(activationResult),
        `${file}: appkit-init SKIP with an activation record must record failed deterministic activation flags and complete cleanup`,
      );
    }
  } else if (stage === "input-source-enumeration") {
    require(
      skipEvidence.enumerationAttempted === true &&
        skipEvidence.selectedCandidate === null &&
        skipEvidence.keyEventsAttempted.length === 0 &&
        skipEvidence.activation !== null &&
        activationReady(activationResult) &&
        skipEvidence.cleanup !== null,
      `${file}: input-source-enumeration SKIP must record verified activation, attempted enumeration, and complete cleanup`,
    );
  } else {
    require(
      skipEvidence.enumerationAttempted === true &&
        skipEvidence.enumeratedSources.length > 0 &&
        skipEvidence.cleanup !== null &&
        skipEvidence.activation !== null,
      `${file}: ${stage} SKIP must record enumerated sources and complete cleanup`,
    );
    require(
      activationReady(activationResult),
      `${file}: ${stage} SKIP must record successful deterministic activation flags`,
    );
    require(
      skipEvidence.cleanup.cleanupComplete === true &&
        skipEvidence.cleanup.leakedProcesses === 0,
      `${file}: ${stage} SKIP must record complete cleanup with no leaked processes`,
    );
  }

  if (stage === "input-source") {
    require(
      skipEvidence.selectedCandidate === null,
      `${file}: input-source SKIP must not record a selected candidate`,
    );
    if (skipEvidence.compositionCandidates.length === 0) {
      require(
        skipEvidence.selectionAttempts.length === 0 &&
          /no composition-capable/i.test(skipEvidence.reasonDetail),
        `${file}: input-source SKIP with no candidates must record zero selection attempts and explain that no composition-capable source was present`,
      );
    } else {
      require(
        skipEvidence.selectionAttempts.length > 0 &&
          skipEvidence.selectionAttempts.every(
            attempt => attempt.selectedVerified === false,
          ),
        `${file}: input-source SKIP with candidates must record attempted selections and no verified selection`,
      );
      require(
        skipEvidence.selectionAttempts.length ===
          orderedSelectionPlan(skipEvidence.compositionCandidates).length,
        `${file}: input-source SKIP must attempt every candidate in the bounded deterministic preferred plan`,
      );
      skipEvidence.selectionAttempts.forEach((attempt, index) =>
        require(
          skipEvidence.reasonDetail.includes(attempt.sourceId),
          `${file}: input-source SKIP must name failed selectionAttempts[${index}] source ${attempt.sourceId}`,
        ),
      );
      require(
        /no composition-capable|none could be selected|could not select/i.test(
          skipEvidence.reasonDetail,
        ),
        `${file}: input-source SKIP reasonDetail must explain unavailable composition source selection`,
      );
    }
  } else if (stage === "key-delivery") {
    require(
      skipEvidence.enumerationAttempted === true &&
        skipEvidence.selectedCandidate !== null &&
        candidateKind(skipEvidence.selectedCandidate) !== null,
      `${file}: key-delivery SKIP must record a composition-capable selected source`,
    );
  } else if (stage === "composition-unobserved") {
    require(
      skipEvidence.enumerationAttempted === true &&
        skipEvidence.selectedCandidate !== null &&
        candidateKind(skipEvidence.selectedCandidate) !== null &&
        skipEvidence.keyEventsAttempted.length > 0,
      `${file}: composition-unobserved SKIP must record source selection and attempted synthetic keyDowns`,
    );
  }
}

function validateReportStructure(report, file) {
  requireKeys(report, REPORT_KEYS, file, "report");
  require(
    report.schemaVersion === REPORT_SCHEMA_VERSION,
    `${file}: schemaVersion must be ${REPORT_SCHEMA_VERSION}`,
  );
  require(report.kind === REPORT_KIND, `${file}: kind must be ${REPORT_KIND}`);
  require(report.platform === "macos", `${file}: platform must be macos`);
  require(
    ["passed", "skipped", "failed"].includes(report.status),
    `${file}: status must be passed, skipped, or failed`,
  );
  require(
    report.evidenceBoundary === EVIDENCE_BOUNDARY,
    `${file}: evidenceBoundary must be exactly ${EVIDENCE_BOUNDARY}`,
  );
  require(
    nonEmpty(report.generatedAt) &&
      Number.isFinite(Date.parse(report.generatedAt)),
    `${file}: generatedAt must be an ISO timestamp`,
  );
  require(nonEmpty(report.runId), `${file}: runId is empty`);
  require(
    report.checksumAlgorithm === CHECKSUM_ALGORITHM,
    `${file}: checksumAlgorithm must be ${CHECKSUM_ALGORITHM}`,
  );
  require(
    report.checksumScope === CHECKSUM_SCOPE,
    `${file}: checksumScope must be ${CHECKSUM_SCOPE}`,
  );
  requireKeys(report.claims, Object.keys(ALL_FALSE_CLAIMS), file, "claims");
}

function validateFailureEvidence(failureEvidence, file, label) {
  requireKeys(failureEvidence, FAILURE_EVIDENCE_KEYS, file, label);
  require(nonEmpty(failureEvidence.detail), `${file}: ${label}.detail is empty`);
  if (failureEvidence.cleanup !== null) {
    validateCleanup(
      failureEvidence.cleanup,
      file,
      `${label}.cleanup`,
      false,
    );
  }
}

function validateFailedReportShape(report, file) {
  require(
    KNOWN_FAILURE_STAGES.includes(report.stage),
    `${file}: failed report stage must be a known failure stage`,
  );
  require(nonEmpty(report.reason), `${file}: failed report reason is empty`);
  require(
    report.observation === null &&
      report.checksum === null &&
      report.skipEvidence === null,
    `${file}: failed report must not carry observation, checksum, or skip evidence`,
  );
  validateFailureEvidence(report.failureEvidence, file, "failureEvidence");
  requireExact(report.claims, ALL_FALSE_CLAIMS, file, "claims");
}

export function validateExternalImeReport(report, file = "<report>") {
  validateReportStructure(report, file);

  if (report.status === "failed") {
    validateFailedReportShape(report, file);
    throw new Error(
      `${file}: macOS AppKit external input-method probe failed: ${report.reason}`,
    );
  }

  if (report.status === "skipped") {
    require(
      KNOWN_SKIP_STAGES.includes(report.stage),
      `${file}: skipped report stage must be a known fail-closed SKIP stage`,
    );
    require(
      nonEmpty(report.reason) && report.reason.startsWith("SKIP:"),
      `${file}: skipped report must carry an explicit SKIP: reason`,
    );
    require(
      report.observation === null &&
        report.checksum === null &&
        report.failureEvidence === null,
      `${file}: skipped report must not carry an observation, checksum, or failure evidence`,
    );
    requireExact(report.claims, ALL_FALSE_CLAIMS, file, "claims");
    validateSkipEvidence(
      report.skipEvidence,
      report.stage,
      report.reason,
      file,
    );
    return report;
  }

  require(report.status === "passed", `${file}: status must be passed, skipped, or failed`);
  require(
    report.stage === "complete",
    `${file}: passed report stage must be complete`,
  );
  require(
    nonEmpty(report.reason) &&
      !report.reason.startsWith("SKIP:") &&
      !report.reason.toLowerCase().includes("timed out") &&
      !/fixture|macos_sun_ime_smoke|behavior-evidence-not-physical-desktop/i.test(
        report.reason,
      ),
    `${file}: passed report reason must describe bounded observed composition, not fixture-hosted markers`,
  );
  require(
    report.skipEvidence === null && report.failureEvidence === null,
    `${file}: passed report must not carry skip or failure evidence`,
  );
  requireExact(report.claims, PASSED_CLAIMS, file, "claims");
  require(
    isRecord(report.observation),
    `${file}: passed report must carry a normalized observation`,
  );
  validateObservation(report.observation, `${file}: observation`);
  const computed = observationChecksum(report.observation);
  require(
    report.checksum === computed,
    `${file}: checksum must match the normalized deterministic observation`,
  );
  return report;
}

export function validateReportForRunner(report, file = "<report>") {
  try {
    validateReportStructure(report, file);
  } catch (error) {
    return {
      valid: false,
      status: "failed",
      failed: false,
      errors: [error.message],
      report,
    };
  }
  if (report.status === "failed") {
    try {
      validateFailedReportShape(report, file);
      return {
        valid: true,
        status: "failed",
        failed: true,
        errors: [],
        report,
      };
    } catch (error) {
      return {
        valid: false,
        status: "failed",
        failed: false,
        errors: [error.message],
        report,
      };
    }
  }
  try {
    validateExternalImeReport(report, file);
    return {
      valid: true,
      status: report.status,
      failed: false,
      errors: [],
      report,
    };
  } catch (error) {
    return {
      valid: false,
      status: "failed",
      failed: false,
      errors: [error.message],
      report,
    };
  }
}

export function validateRawReportObject(raw, file = "<raw-report>") {
  requireKeys(raw, RAW_REPORT_KEYS, file, "raw report");
  require(
    raw.schemaVersion === REPORT_SCHEMA_VERSION,
    `${file}: schemaVersion must be ${REPORT_SCHEMA_VERSION}`,
  );
  require(
    raw.kind === RAW_REPORT_KIND,
    `${file}: kind must be ${RAW_REPORT_KIND}`,
  );
  require(
    ["passed", "skipped", "failed"].includes(raw.status),
    `${file}: raw status must be passed, skipped, or failed`,
  );
  require(nonEmpty(raw.reason), `${file}: raw reason is empty`);
  if (raw.status === "passed") {
    require(raw.stage === "complete", `${file}: raw passed stage must be complete`);
    require(
      !raw.reason.startsWith("SKIP:"),
      `${file}: raw passed reason must not be a SKIP`,
    );
    require(
      isRecord(raw.observation) &&
        raw.skipEvidence === null &&
        raw.failureEvidence === null,
      `${file}: raw passed report must carry observation and no skip/failure evidence`,
    );
  } else if (raw.status === "skipped") {
    require(
      KNOWN_SKIP_STAGES.includes(raw.stage),
      `${file}: raw skipped stage must be a known fail-closed SKIP stage`,
    );
    require(
      raw.reason.startsWith("SKIP:"),
      `${file}: raw skipped report must carry an explicit SKIP: reason`,
    );
    require(
      raw.observation === null &&
        isRecord(raw.skipEvidence) &&
        raw.failureEvidence === null,
      `${file}: raw skipped report must carry skipEvidence and no observation/failure evidence`,
    );
  } else {
    require(
      KNOWN_FAILURE_STAGES.includes(raw.stage),
      `${file}: raw failed stage must be a known failure stage`,
    );
    require(
      raw.observation === null &&
        raw.skipEvidence === null &&
        isRecord(raw.failureEvidence),
      `${file}: raw failed report must carry failureEvidence and no observation/skip evidence`,
    );
    validateFailureEvidence(raw.failureEvidence, file, "failureEvidence");
  }
  return raw;
}

export function validateReportObject(report, file = "<report>") {
  return validateExternalImeReport(report, file);
}

export function validateReportFile(file) {
  const resolved = path.isAbsolute(file) ? file : path.resolve(process.cwd(), file);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    throw new Error(`report file is missing: ${file}`);
  }
  let text = fs.readFileSync(resolved, "utf8");
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }
  let report;
  try {
    report = JSON.parse(text);
  } catch (error) {
    throw new Error(`malformed JSON in ${file}: ${error.message}`);
  }
  return validateReportObject(report, file);
}

export function validateReportPair(first, second, file = "<pair>") {
  const errors = [];
  let firstValid = true;
  let secondValid = true;
  try {
    validateReportObject(first, `${file}:first`);
  } catch (error) {
    firstValid = false;
    errors.push(error.message);
  }
  try {
    validateReportObject(second, `${file}:second`);
  } catch (error) {
    secondValid = false;
    errors.push(error.message);
  }

  if (!firstValid || !secondValid) {
    return {
      valid: false,
      status: "failed",
      repeatStable: false,
      observationsIdentical: false,
      checksumsEqual: false,
      skipEvidenceIdentical: false,
      stageIdentical: first.stage === second.stage,
      reasonIdentical: first.reason === second.reason,
      errors,
    };
  }

  if (first.status !== second.status) {
    errors.push(
      `${file}: repeat statuses differ: ${first.status} vs ${second.status}`,
    );
    return {
      valid: false,
      status: "failed",
      repeatStable: false,
      observationsIdentical: false,
      checksumsEqual: false,
      skipEvidenceIdentical: false,
      stageIdentical: first.stage === second.stage,
      reasonIdentical: first.reason === second.reason,
      errors,
    };
  }

  const observationsIdentical =
    first.status === "passed" &&
    canonicalJson(deterministicRepeatProjection(first.observation)) ===
      canonicalJson(deterministicRepeatProjection(second.observation));
  const checksumsEqual =
    first.status === "passed" && first.checksum === second.checksum;
  const skipEvidenceIdentical =
    first.status === "skipped" &&
    canonicalJson(deterministicRepeatProjection(first.skipEvidence)) ===
      canonicalJson(deterministicRepeatProjection(second.skipEvidence));
  const stageIdentical = first.stage === second.stage;
  const reasonIdentical = first.reason === second.reason;

  if (first.status === "passed") {
    if (!observationsIdentical) {
      errors.push(`${file}: normalized observations differ across repeats`);
    }
    if (!checksumsEqual) {
      errors.push(
        `${file}: checksums differ across repeats: ${first.checksum} vs ${second.checksum}`,
      );
    }
  } else {
    if (!skipEvidenceIdentical) {
      errors.push(`${file}: SKIP evidence differs across repeats`);
    }
    if (!stageIdentical || !reasonIdentical) {
      errors.push(`${file}: SKIP stage or reason differs across repeats`);
    }
  }

  const repeatStable =
    errors.length === 0 &&
    stageIdentical &&
    reasonIdentical &&
    (first.status === "passed"
      ? observationsIdentical && checksumsEqual
      : skipEvidenceIdentical);

  return {
    valid: repeatStable,
    status: repeatStable ? first.status : "failed",
    repeatStable,
    observationsIdentical,
    checksumsEqual,
    skipEvidenceIdentical,
    stageIdentical,
    reasonIdentical,
    errors,
  };
}

export function exitCodeForReport(report) {
  return report.status === "failed" ? 1 : 0;
}

function main() {
  let reportPaths = [];
  let repeatPath = null;
  for (let index = 2; index < process.argv.length; index++) {
    if (process.argv[index] === "--repeat") {
      repeatPath = process.argv[++index];
      if (!repeatPath) {
        console.error("--repeat requires a report path");
        process.exit(2);
      }
    } else {
      reportPaths.push(process.argv[index]);
    }
  }
  if (reportPaths.length !== 1) {
    console.error(
      "usage: node scripts/ime-macos/validate-report.mjs <report.json> [--repeat <repeat-report.json>]",
    );
    process.exit(2);
  }

  try {
    const report = validateReportFile(reportPaths[0]);
    if (repeatPath !== null) {
      let repeat;
      try {
        repeat = validateReportFile(repeatPath);
      } catch (error) {
        throw new Error(`repeat report is invalid: ${error.message}`);
      }
      const pair = validateReportPair(report, repeat, "repeat pair");
      if (!pair.valid) {
        throw new Error(pair.errors.join("; "));
      }
      console.log(
        `macOS AppKit external IME report pair: ${reportPaths[0]} + ${repeatPath}`,
      );
      console.log(`status: ${pair.status}`);
      console.log(`repeatStable: ${pair.repeatStable}`);
    } else {
      console.log(`macOS AppKit external IME report: ${reportPaths[0]}`);
      console.log(`status: ${report.status}`);
    }
    console.log(`boundary: ${report.evidenceBoundary}`);
    if (report.status === "skipped") {
      console.log(`stage: ${report.stage}`);
      console.log(report.reason);
    } else {
      console.log(`checksum: ${report.checksum}`);
      console.log(
        `selected source: ${report.observation.inputSources.selected.sourceId} (${report.observation.inputSources.selected.languages.join(",")})`,
      );
    }
  } catch (error) {
    console.error(`validation failed: ${error.message}`);
    process.exit(1);
  }
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
const modulePath = fileURLToPath(import.meta.url);
if (invokedPath === modulePath) {
  main();
}
