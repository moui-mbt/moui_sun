#!/usr/bin/env node

// Shared schema constants and deterministic serialization for the bounded
// macOS AppKit external input-method session probe. Ephemeral run identifiers,
// timestamps, paths, and window numbers live outside the observation checksum.
import { createHash } from "node:crypto";

export const REPORT_SCHEMA_VERSION = 1;
export const REPORT_KIND = "moui-sun-ime-macos-external-appkit-composition";
export const RAW_REPORT_KIND =
  "moui-sun-ime-macos-external-appkit-probe-raw";
export const EVIDENCE_BOUNDARY =
  "macos-ci-appkit-nstextinputcontext-external-input-method-composition-not-candidate-ui-not-physical-desktop-L3";
export const CHECKSUM_ALGORITHM = "sha256";
export const CHECKSUM_SCOPE =
  "normalized deterministic observation fields; ephemeral session fields and activation retry telemetry excluded";
export const REQUIRED_RUNS = 2;
export const MAX_SELECTION_ATTEMPTS = 8;
export const ROUTE = "scripts/ime-macos/macos-external-ime-probe.mjs";
export const BINARY_RELATIVE =
  "artifacts/ime-macos/macos-external-ime-probe-macos";
export const BUILD_ROUTE = "scripts/ime-macos/build-macos.sh";
export const PROBE_SOURCE =
  "scripts/ime-macos/macos-external-ime-probe.mm";
export const SHIM_SOURCE =
  "moui_sun_renderer/input/ime/macos/native/macos_ime.mm";
export const TIS_ENUMERATION_METHOD = "TISCreateInputSourceList(NULL, true)";
export const PASSED_REASON =
  "Observed a bounded external macOS AppKit composition transaction through the Sun NSTextInputClient bridge: a real composition-capable TIS source was selected, synthetic keyDown events produced nonempty marked/preedit and commit callbacks with normalized bridge events and entry state changes, and cleanup restored the input source and disposed the bridge.";
export const ANCHOR_ABSENT_REASON =
  "firstRectForCharacterRange has no renderer geometry; anchor is typed absent";
export const BRIDGE_MAP_REASON =
  "NSTextInputClient raw callback mapped to normalized event; no external composition observed";
export const BRIDGE_DETACHED_REASON =
  "macOS NSTextInputClient bridge is not attached";
export const BRIDGE_DETACHED_STATUS = 2;
export const BRIDGE_API_AVAILABLE_REASON =
  "macOS AppKit NSTextInputContext and NSTextInputClient protocol available; bridge compiled and linked; no input-method session or composition observed";
export const ACTIVATION_MONITOR_INTERVAL_MS = 250;
export const ACTIVATION_MONITOR_BUDGET_MS = 8000;
export const ACTIVATION_DIAGNOSTIC_CAP = 16;
export const ACTIVATION_MAX_ATTEMPTS = 64;
export const ACTIVATION_MAX_ELAPSED_MS = 9000;
export const ACTIVATION_MAX_DIAGNOSTICS_TOTAL = 64;
export const ACTIVATION_POLICIES = Object.freeze([
  "prohibited",
  "accessory",
  "regular",
]);

export const JAPANESE_SEQUENCE = Object.freeze([
  Object.freeze({ character: "a", keyCode: 0 }),
  Object.freeze({ character: "Return", keyCode: 36 }),
]);
export const PINYIN_SEQUENCE = Object.freeze([
  Object.freeze({ character: "n", keyCode: 45 }),
  Object.freeze({ character: "i", keyCode: 34 }),
  Object.freeze({ character: "Space", keyCode: 49 }),
]);

export const KNOWN_SKIP_STAGES = Object.freeze([
  "platform",
  "tooling",
  "appkit-init",
  "window-session",
  "input-source-enumeration",
  "input-source",
  "key-delivery",
  "composition-unobserved",
]);

export const KNOWN_FAILURE_STAGES = Object.freeze([
  "execution",
  "output",
  "validation",
  "runtime",
  "bridge",
  "composition",
  "cleanup",
]);

export const PASSED_CLAIMS = Object.freeze({
  externalInputMethodCompositionObserved: true,
  appKitNSTextInputClientObserved: true,
  realTisInputSourceSelected: true,
  realKeyDownDeliveryObserved: true,
  preeditObserved: true,
  commitObserved: true,
  entryStateObserved: true,
  normalizedBridgeEventsObserved: true,
  cleanupObserved: true,
  candidateWindowUiObserved: false,
  physicalDesktopL3Observed: false,
  fullImeParityObserved: false,
  fullCrossPlatformParity: false,
  otherLanguageCoverageObserved: false,
  fullGlyphInkCoverageObserved: false,
  fixtureOnlyBehaviorObserved: false,
  timingClaimObserved: false,
  gatePassClaimed: false,
  superiorityClaimObserved: false,
});

export const ALL_FALSE_CLAIMS = Object.freeze(
  Object.fromEntries(Object.keys(PASSED_CLAIMS).map(key => [key, false])),
);

export const REPORT_KEYS = Object.freeze([
  "schemaVersion",
  "kind",
  "platform",
  "status",
  "evidenceBoundary",
  "generatedAt",
  "runId",
  "stage",
  "reason",
  "observation",
  "checksumAlgorithm",
  "checksumScope",
  "checksum",
  "claims",
  "skipEvidence",
  "failureEvidence",
]);

export const RAW_REPORT_KEYS = Object.freeze([
  "schemaVersion",
  "kind",
  "status",
  "stage",
  "reason",
  "observation",
  "skipEvidence",
  "failureEvidence",
]);

export const OBSERVATION_KEYS = Object.freeze([
  "runtime",
  "inputSources",
  "inputDelivery",
  "bridge",
  "composition",
  "frameAnchor",
  "cleanup",
]);

export const RUNTIME_KEYS = Object.freeze([
  "platform",
  "macosVersion",
  "macosVersionString",
  "architecture",
  "appKitBundleIdentifier",
  "appKitVersion",
  "coreFoundationBundleIdentifier",
  "coreFoundationVersion",
  "coreFoundationShortVersion",
  "windowServerSession",
]);

export const SOURCE_DESCRIPTOR_KEYS = Object.freeze([
  "sourceId",
  "modeId",
  "bundleId",
  "category",
  "sourceType",
  "parentId",
  "languages",
  "enabled",
  "selectable",
  "enableCapable",
  "asciiCapable",
  "selected",
]);

export const RESTORE_ATTEMPT_KEYS = Object.freeze([
  "sourceId",
  "modeId",
  "parentId",
  "parentWasEnabled",
  "parentEnableAttempted",
  "parentEnableStatus",
  "modeWasEnabled",
  "modeEnableAttempted",
  "modeEnableStatus",
  "selectAttempted",
  "selectStatus",
  "selectedVerified",
  "currentRestoreAttempted",
  "currentRestoreStatus",
  "currentRestoreVerified",
  "detail",
]);

export const ENABLE_RESTORE_KEYS = Object.freeze([
  "sourceId",
  "disableAttempted",
  "disableStatus",
  "restoredEnabled",
]);

export const INPUT_SOURCES_KEYS = Object.freeze([
  "enumerationMethod",
  "enumerationAttempted",
  "enumeratedCount",
  "enumerated",
  "currentBefore",
  "currentAfter",
  "candidates",
  "selectionAttempts",
  "selected",
  "selectedVerified",
  "restored",
  "enableRestores",
]);

export const RESTORE_SUMMARY_KEYS = Object.freeze([
  "previousSourceId",
  "previousModeId",
  "restoreCalled",
  "restoreStatus",
  "verified",
  "enabledStateRestored",
]);

export const INPUT_DELIVERY_KEYS = Object.freeze([
  "clientClass",
  "activation",
  "method",
  "events",
]);

export const ACTIVATION_STATIC_KEYS = Object.freeze([
  "activationPolicyOriginal",
  "activationPolicyRegular",
  "windowOnScreen",
  "windowAlphaOne",
  "monitorIntervalMs",
  "monitorBudgetMs",
  "diagnosticCap",
]);

export const ACTIVATION_RESULT_KEYS = Object.freeze([
  "active",
  "windowFound",
  "windowVisible",
  "windowKey",
  "keyWindowMatches",
  "firstResponderMatches",
  "inputContextActivated",
  "inputContextCurrentMatches",
]);

export const ACTIVATION_TELEMETRY_KEYS = Object.freeze([
  "attemptCount",
  "elapsedMs",
  "diagnosticsEmitted",
  "diagnosticsSuppressed",
]);

export const ACTIVATION_KEYS = Object.freeze([
  ...ACTIVATION_STATIC_KEYS,
  "result",
  ...ACTIVATION_TELEMETRY_KEYS,
]);

export const DELIVERY_EVENT_KEYS = Object.freeze([
  "sequenceIndex",
  "character",
  "keyCode",
  "eventType",
  "modifierFlags",
  "isRepeat",
  "callbacksBefore",
  "callbacksAfter",
  "callbackDelta",
]);

export const BRIDGE_KEYS = Object.freeze([
  "apiProbeCode",
  "apiProbeStatus",
  "apiProbeReason",
  "handleCreated",
  "handleNonNull",
  "callbackRecords",
  "disposeCalled",
  "disposeDetachedStatus",
  "disposeDetachedReason",
]);

export const CALLBACK_RECORD_KEYS = Object.freeze([
  "sequenceIndex",
  "callback",
  "rawCode",
  "normalizedLabel",
  "normalizedStatus",
  "normalizedStatusName",
  "reason",
]);

export const COMPOSITION_KEYS = Object.freeze([
  "entryInitial",
  "preeditUpdates",
  "unmarkEvents",
  "commitEvents",
  "rangeQueries",
  "commandSelectors",
  "entryFinal",
  "entryTextChanged",
  "preeditObserved",
  "commitObserved",
]);

export const ENTRY_KEYS = Object.freeze(["text", "caret", "selection"]);

export const PREEDIT_UPDATE_KEYS = Object.freeze([
  "sequenceIndex",
  "text",
  "selectedLocation",
  "selectedLength",
  "replacementLocation",
  "replacementLength",
  "entryBefore",
  "entryAfter",
  "markedRangeBefore",
  "markedRangeAfter",
  "normalizedLabel",
  "normalizedStatus",
]);

export const RANGE_KEYS = Object.freeze(["location", "length"]);

export const UNMARK_EVENT_KEYS = Object.freeze([
  "sequenceIndex",
  "textBefore",
  "textAfter",
  "normalizedLabel",
  "normalizedStatus",
]);

export const COMMIT_EVENT_KEYS = Object.freeze([
  "sequenceIndex",
  "text",
  "replacementLocation",
  "replacementLength",
  "entryBefore",
  "entryAfter",
  "selectedRangeBefore",
  "selectedRangeAfter",
  "markedCleared",
  "normalizedLabel",
  "normalizedStatus",
]);

export const RANGE_QUERY_KEYS = Object.freeze([
  "sequenceIndex",
  "callback",
  "range",
  "normalizedLabel",
  "normalizedStatus",
  "reason",
]);

export const COMMAND_SELECTOR_KEYS = Object.freeze([
  "sequenceIndex",
  "selector",
]);

export const FRAME_ANCHOR_KEYS = Object.freeze([
  "observed",
  "anchorPresent",
  "queries",
]);

export const ANCHOR_QUERY_KEYS = Object.freeze([
  "sequenceIndex",
  "characterRange",
  "actualRange",
  "returnedRect",
  "normalizedLabel",
  "normalizedStatus",
  "anchorStatus",
  "anchorStatusName",
  "anchorPresent",
  "reason",
]);

export const RECT_KEYS = Object.freeze(["x", "y", "width", "height"]);

export const CLEANUP_KEYS = Object.freeze([
  "contextDeactivated",
  "inputContextCleared",
  "activationPolicyRestored",
  "activationMonitorInvalidated",
  // firstResponderCleared proves the probe client no longer owns the
  // window's first-responder slot after active clearing. A nil or window
  // responder is acceptable; requiring nil is not.
  "firstResponderCleared",
  "windowClosed",
  "clientDetached",
  "bridgeDisposedVerified",
  "sourceRestored",
  "sourceRestoreVerified",
  "probeEnabledSourcesDisabled",
  "enabledSourceMutationsRestored",
  "leakedProcesses",
  "cleanupComplete",
]);

export const SKIP_EVIDENCE_KEYS = Object.freeze([
  "enumerationAttempted",
  "enumerationMethod",
  "reasonDetail",
  "currentSource",
  "enumeratedSources",
  "compositionCandidates",
  "selectionAttempts",
  "enableRestores",
  "selectedCandidate",
  "keyEventsAttempted",
  "observedCallbackCounts",
  "activation",
  "cleanup",
]);

export const KEY_EVENT_ATTEMPT_KEYS = Object.freeze([
  "sequenceIndex",
  "character",
  "keyCode",
  "method",
]);

export const CALLBACK_COUNT_KEYS = Object.freeze([
  "setMarkedText",
  "unmarkText",
  "insertText",
  "selectedRange",
  "markedRange",
  "firstRectForCharacterRange",
  "doCommandBySelector",
]);

export const FAILURE_EVIDENCE_KEYS = Object.freeze(["detail", "cleanup"]);

export const EPHEMERAL_FIELDS_EXCLUDED = Object.freeze([
  "generatedAt",
  "runId",
  "logs",
  "rawProbeStdout",
  "rawProbeStderr",
  "binaryPath",
  "outDir",
  "activation.attemptCount",
  "activation.elapsedMs",
  "activation.diagnosticsEmitted",
  "activation.diagnosticsSuppressed",
]);

const canonicalize = value => {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalize).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const keys = Object.keys(value).sort();
    return `{${keys
      .map(key => `${JSON.stringify(key)}:${canonicalize(value[key])}`)
      .join(",")}}`;
  }
  if (value === undefined) {
    throw new Error("cannot canonicalize undefined value");
  }
  return JSON.stringify(value);
};

export const canonicalJson = value => canonicalize(value);

const repeatDeterministicProjection = value => {
  if (Array.isArray(value)) {
    return value.map(repeatDeterministicProjection);
  }
  if (value !== null && typeof value === "object") {
    const projected = {};
    for (const key of Object.keys(value)) {
      const child = value[key];
      if (
        key === "activation" &&
        child !== null &&
        typeof child === "object" &&
        !Array.isArray(child)
      ) {
        const deterministicActivation = {};
        for (const activationKey of Object.keys(child)) {
          if (!ACTIVATION_TELEMETRY_KEYS.includes(activationKey)) {
            deterministicActivation[activationKey] =
              repeatDeterministicProjection(child[activationKey]);
          }
        }
        projected[key] = deterministicActivation;
      } else {
        projected[key] = repeatDeterministicProjection(child);
      }
    }
    return projected;
  }
  return value;
};

export const deterministicRepeatProjection = value =>
  repeatDeterministicProjection(value);

export const sha256Hex = text =>
  createHash("sha256").update(text, "utf8").digest("hex");

export const observationChecksum = observation =>
  sha256Hex(canonicalJson(deterministicRepeatProjection(observation)));
