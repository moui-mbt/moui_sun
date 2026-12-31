import {
  ACTIVATION_DIAGNOSTIC_CAP,
  ACTIVATION_MONITOR_BUDGET_MS,
  ACTIVATION_MONITOR_INTERVAL_MS,
  ALL_FALSE_CLAIMS,
  ANCHOR_ABSENT_REASON,
  BRIDGE_API_AVAILABLE_REASON,
  BRIDGE_DETACHED_REASON,
  BRIDGE_DETACHED_STATUS,
  BRIDGE_MAP_REASON,
  CHECKSUM_ALGORITHM,
  CHECKSUM_SCOPE,
  EVIDENCE_BOUNDARY,
  JAPANESE_SEQUENCE,
  PASSED_CLAIMS,
  PASSED_REASON,
  RAW_REPORT_KIND,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  TIS_ENUMERATION_METHOD,
  observationChecksum,
} from "../../scripts/ime-macos/report-schema.mjs";
import {
  CLIENT_CLASS,
  DELIVERY_METHOD,
} from "../../scripts/ime-macos/validate-report.mjs";

export const NO_SOURCE_REASON_DETAIL =
  "no composition-capable macOS TIS input source (Japanese Kotoeri/RomajiTyping or Simplified Chinese Pinyin) was present among 1 enumerated keyboard input source; English-only layouts cannot demonstrate external input-method composition";
export const NO_SOURCE_SKIP_REASON = `SKIP: ${NO_SOURCE_REASON_DETAIL}`;
export const PLATFORM_REASON_DETAIL =
  "macOS AppKit/TIS external input-method probe requires macOS; current host is linux";
export const PLATFORM_SKIP_REASON = `SKIP: ${PLATFORM_REASON_DETAIL}`;
export const WINDOW_SESSION_REASON_DETAIL =
  "NSWindow creation failed in the macOS session";
export const WINDOW_SESSION_SKIP_REASON = `SKIP: ${WINDOW_SESSION_REASON_DETAIL}`;
export const APPKIT_INIT_REASON_DETAIL =
  "AppKit window, key responder, or NSTextInputContext could not be activated in the macOS session";
export const APPKIT_INIT_SKIP_REASON = `SKIP: ${APPKIT_INIT_REASON_DETAIL}`;
export const APPKIT_RESOURCE_FREE_REASON_DETAIL =
  "NSApplication initialization failed in the macOS session";
export const APPKIT_RESOURCE_FREE_SKIP_REASON =
  `SKIP: ${APPKIT_RESOURCE_FREE_REASON_DETAIL}`;
export const FAILURE_DETAIL =
  "synthetic keyDown sequence produced no nonzero marked/preedit callback or commit text";

const clone = value => structuredClone(value);

export const DEFAULT_ACTIVATION_RESULT = Object.freeze({
  active: true,
  windowFound: true,
  windowVisible: true,
  windowKey: true,
  keyWindowMatches: true,
  firstResponderMatches: true,
  inputContextActivated: true,
  inputContextCurrentMatches: true,
});

export function makeActivation(overrides = {}) {
  const { result: resultOverrides = {}, ...rest } = overrides;
  return {
    activationPolicyOriginal: "accessory",
    activationPolicyRegular: true,
    windowOnScreen: true,
    windowAlphaOne: true,
    monitorIntervalMs: ACTIVATION_MONITOR_INTERVAL_MS,
    monitorBudgetMs: ACTIVATION_MONITOR_BUDGET_MS,
    diagnosticCap: ACTIVATION_DIAGNOSTIC_CAP,
    result: { ...DEFAULT_ACTIVATION_RESULT, ...resultOverrides },
    attemptCount: 1,
    elapsedMs: 0,
    diagnosticsEmitted: 1,
    diagnosticsSuppressed: 0,
    ...rest,
  };
}

export function makeFailedActivation(overrides = {}) {
  const { result: resultOverrides = {}, ...rest } = overrides;
  return makeActivation({
    result: {
      active: false,
      windowFound: false,
      windowVisible: false,
      windowKey: false,
      keyWindowMatches: false,
      firstResponderMatches: false,
      inputContextActivated: false,
      inputContextCurrentMatches: false,
      ...resultOverrides,
    },
    attemptCount: 33,
    elapsedMs: 8250,
    diagnosticsEmitted: 16,
    diagnosticsSuppressed: 17,
    ...rest,
  });
}

export function makeSourceDescriptor(overrides = {}) {
  return {
    sourceId: "com.apple.keylayout.ABC",
    modeId: null,
    bundleId: "com.apple.keylayout.ABC",
    category: "keyboardInputSource",
    sourceType: "keyboardLayout",
    parentId: null,
    languages: ["en"],
    enabled: true,
    selectable: true,
    enableCapable: true,
    asciiCapable: true,
    selected: true,
    ...overrides,
  };
}

export function makeJapaneseSourceDescriptor(overrides = {}) {
  return makeSourceDescriptor({
    sourceId: "com.apple.inputmethod.Kotoeri.RomajiTyping.Japanese",
    modeId: "com.apple.inputmethod.Kotoeri.RomajiTyping.Japanese",
    bundleId: "com.apple.inputmethod.Kotoeri.RomajiTyping.Japanese",
    category: "keyboardInputSource",
    sourceType: "keyboardInputMode",
    parentId: "com.apple.inputmethod.Kotoeri",
    languages: ["ja"],
    enabled: true,
    selectable: true,
    enableCapable: true,
    asciiCapable: false,
    selected: false,
    ...overrides,
  });
}

export function makePinyinSourceDescriptor(overrides = {}) {
  return makeSourceDescriptor({
    sourceId: "com.apple.inputmethod.SCIM.ITABC",
    modeId: "com.apple.inputmethod.SCIM.ITABC",
    bundleId: "com.apple.inputmethod.SCIM.ITABC",
    category: "keyboardInputSource",
    sourceType: "keyboardInputMode",
    parentId: "com.apple.inputmethod.SCIM",
    languages: ["zh-Hans"],
    enabled: true,
    selectable: true,
    enableCapable: true,
    asciiCapable: false,
    selected: false,
    ...overrides,
  });
}

export function makeRuntime(overrides = {}) {
  return {
    platform: "macos",
    macosVersion: "15.2.0",
    macosVersionString: "Version 15.2.0 (Build 24C101)",
    architecture: "arm64",
    appKitBundleIdentifier: "com.apple.AppKit",
    appKitVersion: "6.0",
    coreFoundationBundleIdentifier: "com.apple.CoreFoundation",
    coreFoundationVersion: "3706.0.0",
    coreFoundationShortVersion: "3706.0.0",
    windowServerSession: true,
    ...overrides,
  };
}

export function makeCallbackRecord(overrides = {}) {
  return {
    sequenceIndex: 0,
    callback: "setMarkedText",
    rawCode: 201,
    normalizedLabel: "update",
    normalizedStatus: 0,
    normalizedStatusName: "ok",
    reason: BRIDGE_MAP_REASON,
    ...overrides,
  };
}

export function makeCleanup(overrides = {}) {
  return {
    contextDeactivated: true,
    inputContextCleared: true,
    activationPolicyRestored: true,
    activationMonitorInvalidated: true,
    firstResponderCleared: true,
    windowClosed: true,
    clientDetached: true,
    bridgeDisposedVerified: true,
    sourceRestored: true,
    sourceRestoreVerified: true,
    probeEnabledSourcesDisabled: true,
    enabledSourceMutationsRestored: true,
    leakedProcesses: 0,
    cleanupComplete: true,
    ...overrides,
  };
}

export function makeEmptyCallbackCounts(overrides = {}) {
  return {
    setMarkedText: 0,
    unmarkText: 0,
    insertText: 0,
    selectedRange: 0,
    markedRange: 0,
    firstRectForCharacterRange: 0,
    doCommandBySelector: 0,
    ...overrides,
  };
}

function makeInputSources() {
  const abc = makeSourceDescriptor();
  const japanese = makeJapaneseSourceDescriptor();
  const otherLayout = makeSourceDescriptor({
    sourceId: "com.apple.keylayout.US",
    bundleId: "com.apple.keylayout.US",
    selected: false,
  });
  return {
    enumerationMethod: TIS_ENUMERATION_METHOD,
    enumerationAttempted: true,
    enumeratedCount: 3,
    enumerated: [japanese, abc, otherLayout],
    currentBefore: clone(abc),
    currentAfter: clone(abc),
    candidates: [clone(japanese)],
    selectionAttempts: [
      {
        sourceId: japanese.sourceId,
        modeId: japanese.modeId,
        parentId: japanese.parentId,
        parentWasEnabled: true,
        parentEnableAttempted: false,
        parentEnableStatus: null,
        modeWasEnabled: true,
        modeEnableAttempted: false,
        modeEnableStatus: null,
        selectAttempted: true,
        selectStatus: 0,
        selectedVerified: true,
        currentRestoreAttempted: false,
        currentRestoreStatus: null,
        currentRestoreVerified: false,
        detail:
          "TISSelectInputSource returned 0 and TISCopyCurrentKeyboardInputSource matched the Japanese RomajiTyping.Japanese mode",
      },
    ],
    selected: clone(makeJapaneseSourceDescriptor({ selected: true })),
    selectedVerified: true,
    restored: {
      previousSourceId: abc.sourceId,
      previousModeId: abc.modeId,
      restoreCalled: true,
      restoreStatus: 0,
      verified: true,
      enabledStateRestored: true,
    },
    enableRestores: [],
  };
}

function makeInputDelivery() {
  return {
    clientClass: CLIENT_CLASS,
    activation: makeActivation(),
    method: DELIVERY_METHOD,
    events: [
      {
        sequenceIndex: 0,
        character: JAPANESE_SEQUENCE[0].character,
        keyCode: JAPANESE_SEQUENCE[0].keyCode,
        eventType: "NSEventTypeKeyDown",
        modifierFlags: 0,
        isRepeat: false,
        callbacksBefore: 0,
        callbacksAfter: 2,
        callbackDelta: 2,
      },
      {
        sequenceIndex: 1,
        character: JAPANESE_SEQUENCE[1].character,
        keyCode: JAPANESE_SEQUENCE[1].keyCode,
        eventType: "NSEventTypeKeyDown",
        modifierFlags: 0,
        isRepeat: false,
        callbacksBefore: 2,
        callbacksAfter: 5,
        callbackDelta: 3,
      },
    ],
  };
}

function makeBridge() {
  return {
    apiProbeCode: 1,
    apiProbeStatus: "available",
    apiProbeReason: BRIDGE_API_AVAILABLE_REASON,
    handleCreated: true,
    handleNonNull: true,
    callbackRecords: [
      makeCallbackRecord(),
      makeCallbackRecord({
        sequenceIndex: 0,
        callback: "selectedRange",
        rawCode: 204,
        normalizedLabel: "selected-range",
      }),
      makeCallbackRecord({
        sequenceIndex: 1,
        callback: "unmarkText",
        rawCode: 202,
        normalizedLabel: "cancel",
      }),
      makeCallbackRecord({
        sequenceIndex: 1,
        callback: "insertText",
        rawCode: 203,
        normalizedLabel: "commit",
      }),
      makeCallbackRecord({
        sequenceIndex: 1,
        callback: "markedRange",
        rawCode: 205,
        normalizedLabel: "start",
      }),
      makeCallbackRecord({
        sequenceIndex: 1,
        callback: "firstRectForCharacterRange",
        rawCode: 206,
        normalizedLabel: "anchor",
        reason: ANCHOR_ABSENT_REASON,
      }),
    ],
    disposeCalled: true,
    disposeDetachedStatus: BRIDGE_DETACHED_STATUS,
    disposeDetachedReason: BRIDGE_DETACHED_REASON,
  };
}

function makeComposition() {
  const initial = { text: "", caret: 0, selection: null };
  const committed = { text: "あ", caret: 1, selection: null };
  return {
    entryInitial: clone(initial),
    preeditUpdates: [
      {
        sequenceIndex: 0,
        text: "a",
        selectedLocation: 1,
        selectedLength: 0,
        replacementLocation: null,
        replacementLength: null,
        entryBefore: clone(initial),
        entryAfter: clone(initial),
        markedRangeBefore: { location: null, length: null },
        markedRangeAfter: { location: 0, length: 1 },
        normalizedLabel: "update",
        normalizedStatus: 0,
      },
    ],
    unmarkEvents: [
      {
        sequenceIndex: 1,
        textBefore: "a",
        textAfter: "",
        normalizedLabel: "cancel",
        normalizedStatus: 0,
      },
    ],
    commitEvents: [
      {
        sequenceIndex: 1,
        text: "あ",
        replacementLocation: null,
        replacementLength: null,
        entryBefore: clone(initial),
        entryAfter: clone(committed),
        selectedRangeBefore: { location: 0, length: 0 },
        selectedRangeAfter: { location: 1, length: 0 },
        markedCleared: true,
        normalizedLabel: "commit",
        normalizedStatus: 0,
      },
    ],
    rangeQueries: [
      {
        sequenceIndex: 0,
        callback: "selectedRange",
        range: { location: 0, length: 0 },
        normalizedLabel: "selected-range",
        normalizedStatus: 0,
        reason: BRIDGE_MAP_REASON,
      },
      {
        sequenceIndex: 1,
        callback: "markedRange",
        range: { location: 0, length: 1 },
        normalizedLabel: "start",
        normalizedStatus: 0,
        reason: BRIDGE_MAP_REASON,
      },
    ],
    commandSelectors: [],
    entryFinal: clone(committed),
    entryTextChanged: true,
    preeditObserved: true,
    commitObserved: true,
  };
}

function makeFrameAnchor() {
  return {
    observed: true,
    anchorPresent: false,
    queries: [
      {
        sequenceIndex: 1,
        characterRange: { location: 0, length: 1 },
        actualRange: { location: 0, length: 1 },
        returnedRect: { x: 0, y: 0, width: 0, height: 0 },
        normalizedLabel: "anchor",
        normalizedStatus: 0,
        anchorStatus: 0,
        anchorStatusName: "absent",
        anchorPresent: false,
        reason: ANCHOR_ABSENT_REASON,
      },
    ],
  };
}

export function makeObservation() {
  return {
    runtime: makeRuntime(),
    inputSources: makeInputSources(),
    inputDelivery: makeInputDelivery(),
    bridge: makeBridge(),
    composition: makeComposition(),
    frameAnchor: makeFrameAnchor(),
    cleanup: makeCleanup(),
  };
}

export function makeRawPassed({
  observation = makeObservation(),
  reason = PASSED_REASON,
  ...overrides
} = {}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: RAW_REPORT_KIND,
    status: "passed",
    stage: "complete",
    reason,
    observation,
    skipEvidence: null,
    failureEvidence: null,
    ...overrides,
  };
}

export function makePassedReport({
  runId = "run-1",
  generatedAt = "2026-12-30T00:00:00.000Z",
  observation = makeObservation(),
  reason = PASSED_REASON,
  ...overrides
} = {}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform: "macos",
    status: "passed",
    evidenceBoundary: EVIDENCE_BOUNDARY,
    generatedAt,
    runId,
    stage: "complete",
    reason,
    observation,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksumScope: CHECKSUM_SCOPE,
    checksum: observationChecksum(observation),
    claims: clone(PASSED_CLAIMS),
    skipEvidence: null,
    failureEvidence: null,
    ...overrides,
  };
}

export function makeNoSourceSkipEvidence(overrides = {}) {
  const abc = makeSourceDescriptor();
  return {
    enumerationAttempted: true,
    enumerationMethod: TIS_ENUMERATION_METHOD,
    reasonDetail: NO_SOURCE_REASON_DETAIL,
    currentSource: clone(abc),
    enumeratedSources: [abc],
    compositionCandidates: [],
    selectionAttempts: [],
    enableRestores: [],
    selectedCandidate: null,
    keyEventsAttempted: [],
    observedCallbackCounts: makeEmptyCallbackCounts(),
    activation: makeActivation(),
    cleanup: makeCleanup(),
    ...overrides,
  };
}

export function makeRawSkippedNoSource({ skipEvidence = makeNoSourceSkipEvidence(), ...overrides } = {}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: RAW_REPORT_KIND,
    status: "skipped",
    stage: "input-source",
    reason: NO_SOURCE_SKIP_REASON,
    observation: null,
    skipEvidence,
    failureEvidence: null,
    ...overrides,
  };
}

export function makeAppkitInitSkipEvidence(overrides = {}) {
  return {
    enumerationAttempted: false,
    enumerationMethod:
      "not attempted: AppKit window/session prerequisite failed",
    reasonDetail: APPKIT_INIT_REASON_DETAIL,
    currentSource: null,
    enumeratedSources: [],
    compositionCandidates: [],
    selectionAttempts: [],
    enableRestores: [],
    selectedCandidate: null,
    keyEventsAttempted: [],
    observedCallbackCounts: makeEmptyCallbackCounts(),
    activation: makeFailedActivation(),
    cleanup: makeCleanup(),
    ...overrides,
  };
}

export function makeResourceFreeAppkitInitSkipEvidence(overrides = {}) {
  return {
    enumerationAttempted: false,
    enumerationMethod:
      "not attempted: macOS AppKit prerequisite unavailable",
    reasonDetail: APPKIT_RESOURCE_FREE_REASON_DETAIL,
    currentSource: null,
    enumeratedSources: [],
    compositionCandidates: [],
    selectionAttempts: [],
    enableRestores: [],
    selectedCandidate: null,
    keyEventsAttempted: [],
    observedCallbackCounts: makeEmptyCallbackCounts(),
    activation: null,
    cleanup: null,
    ...overrides,
  };
}

export function makeWindowSessionSkipEvidence(overrides = {}) {
  return {
    enumerationAttempted: false,
    enumerationMethod:
      "not attempted: AppKit window prerequisite unavailable",
    reasonDetail: WINDOW_SESSION_REASON_DETAIL,
    currentSource: null,
    enumeratedSources: [],
    compositionCandidates: [],
    selectionAttempts: [],
    enableRestores: [],
    selectedCandidate: null,
    keyEventsAttempted: [],
    observedCallbackCounts: makeEmptyCallbackCounts(),
    activation: null,
    cleanup: makeCleanup(),
    ...overrides,
  };
}

export function makeRawSkippedWindowSession({
  skipEvidence = makeWindowSessionSkipEvidence(),
  ...overrides
} = {}) {
  return makeRawSkippedNoSource({
    skipEvidence,
    stage: "window-session",
    reason: WINDOW_SESSION_SKIP_REASON,
    ...overrides,
  });
}

export function makeSkippedWindowSessionReport({
  skipEvidence = makeWindowSessionSkipEvidence(),
  ...overrides
} = {}) {
  return makeSkippedNoSourceReport({
    skipEvidence,
    stage: "window-session",
    reason: WINDOW_SESSION_SKIP_REASON,
    ...overrides,
  });
}

export function makeRawSkippedAppkitInit({
  skipEvidence = makeAppkitInitSkipEvidence(),
  ...overrides
} = {}) {
  return makeRawSkippedNoSource({
    skipEvidence,
    stage: "appkit-init",
    reason: APPKIT_INIT_SKIP_REASON,
    ...overrides,
  });
}

export function makeRawSkippedAppkitInitResourceFree({
  skipEvidence = makeResourceFreeAppkitInitSkipEvidence(),
  ...overrides
} = {}) {
  return makeRawSkippedNoSource({
    skipEvidence,
    stage: "appkit-init",
    reason: APPKIT_RESOURCE_FREE_SKIP_REASON,
    ...overrides,
  });
}

export function makeSkippedNoSourceReport({
  runId = "run-1",
  generatedAt = "2026-12-30T00:00:00.000Z",
  skipEvidence = makeNoSourceSkipEvidence(),
  ...overrides
} = {}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform: "macos",
    status: "skipped",
    evidenceBoundary: EVIDENCE_BOUNDARY,
    generatedAt,
    runId,
    stage: "input-source",
    reason: NO_SOURCE_SKIP_REASON,
    observation: null,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksumScope: CHECKSUM_SCOPE,
    checksum: null,
    claims: clone(ALL_FALSE_CLAIMS),
    skipEvidence,
    failureEvidence: null,
    ...overrides,
  };
}

export function makeSkippedAppkitInitReport({
  skipEvidence = makeAppkitInitSkipEvidence(),
  ...overrides
} = {}) {
  return makeSkippedNoSourceReport({
    skipEvidence,
    stage: "appkit-init",
    reason: APPKIT_INIT_SKIP_REASON,
    ...overrides,
  });
}

export function makeSkippedAppkitInitResourceFreeReport({
  skipEvidence = makeResourceFreeAppkitInitSkipEvidence(),
  ...overrides
} = {}) {
  return makeSkippedNoSourceReport({
    skipEvidence,
    stage: "appkit-init",
    reason: APPKIT_RESOURCE_FREE_SKIP_REASON,
    ...overrides,
  });
}

export function makePlatformSkipEvidence(overrides = {}) {
  return {
    enumerationAttempted: false,
    enumerationMethod: "not attempted: macOS host prerequisite unavailable",
    reasonDetail: PLATFORM_REASON_DETAIL,
    currentSource: null,
    enumeratedSources: [],
    compositionCandidates: [],
    selectionAttempts: [],
    enableRestores: [],
    selectedCandidate: null,
    keyEventsAttempted: [],
    observedCallbackCounts: makeEmptyCallbackCounts(),
    activation: null,
    cleanup: null,
    ...overrides,
  };
}

export function makeSkippedPlatformReport(overrides = {}) {
  return makeSkippedNoSourceReport({
    stage: "platform",
    reason: PLATFORM_SKIP_REASON,
    skipEvidence: makePlatformSkipEvidence(),
    ...overrides,
  });
}

export function makeFailedReport({
  runId = "run-1",
  generatedAt = "2026-12-30T00:00:00.000Z",
  stage = "composition",
  reason = FAILURE_DETAIL,
  cleanup = makeCleanup(),
  ...overrides
} = {}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform: "macos",
    status: "failed",
    evidenceBoundary: EVIDENCE_BOUNDARY,
    generatedAt,
    runId,
    stage,
    reason,
    observation: null,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksumScope: CHECKSUM_SCOPE,
    checksum: null,
    claims: clone(ALL_FALSE_CLAIMS),
    skipEvidence: null,
    failureEvidence: { detail: reason, cleanup },
    ...overrides,
  };
}

export function makeRawFailed({
  stage = "composition",
  reason = FAILURE_DETAIL,
  cleanup = makeCleanup(),
  ...overrides
} = {}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: RAW_REPORT_KIND,
    status: "failed",
    stage,
    reason,
    observation: null,
    skipEvidence: null,
    failureEvidence: { detail: reason, cleanup },
    ...overrides,
  };
}
