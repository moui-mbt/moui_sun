#!/usr/bin/env node

// Bounded report contract for the in-simulator iOS UIKit UITextInput IME
// proof. The MoonBit proof app emits the same compact JSON shape; the Node
// validator and two-run runner fail closed if any field, key, checksum,
// cleanup invariant, or evidence boundary differs from this contract.

export const IOS_IME_REPORT_SCHEMA_VERSION = 1;
export const IOS_IME_REPORT_KIND = "moui-sun-ios-ime-proof";
export const IOS_IME_EVIDENCE_STATUSES = ["passed", "skipped"];

export const IOS_IME_PASS_BOUNDARY =
  "ios-hosted-simulator-sun-uikit-text-input-ime-bridge-in-process-composition-not-system-keyboard-not-external-ime-not-physical-device-L3";
export const IOS_IME_SKIP_BOUNDARY =
  "ios-uikit-text-input-ime-runtime-not-observed-on-host";
export const IOS_IME_CLEANUP_BOUNDARY =
  "simulator-runner-validates-launch-exit-status-and-terminates-uninstalls-bundle";
export const IOS_IME_SHARED_ENGINE =
  "pure-c-ime-host-engine-platform-ios-4";
export const IOS_IME_ANCHOR_SOURCE =
  "UITextInput.firstRectForCharacterRange";

export const IOS_IME_TOP_LEVEL_PASSED_KEYS = [
  "schemaVersion",
  "kind",
  "status",
  "reason",
  "evidenceBoundary",
  "observation",
  "observationChecksum",
  "repeatDigest",
];

export const IOS_IME_TOP_LEVEL_SKIPPED_KEYS = [
  "schemaVersion",
  "kind",
  "status",
  "reason",
  "evidenceBoundary",
  "observation",
  "observationChecksum",
  "repeatDigest",
];

export const IOS_IME_OBSERVATION_KEYS = [
  "bridge",
  "current",
  "runtime",
  "steps",
  "anchor",
  "cleanup",
  "composition",
  "lifecycle",
];

export const IOS_IME_BRIDGE_KEYS = [
  "attached",
  "callbackErrorCount",
  "detachCount",
  "mappedCallbackCounts",
  "responderClass",
  "responderConformsToUITextInput",
];

export const IOS_IME_MAPPED_CALLBACK_COUNT_KEYS = [
  "firstRect",
  "insertText",
  "markedRange",
  "selectedRange",
  "setMarkedText",
  "unmarkText",
];

export const IOS_IME_CURRENT_KEYS = [
  "actualRange",
  "firstRect",
  "hasMarkedText",
  "markedRange",
  "markedText",
  "selectedRange",
  "selectedText",
];

export const IOS_IME_RUNTIME_KEYS = [
  "deviceModel",
  "iosVersion",
  "simulatorDeviceName",
  "simulatorRuntimeIdentifier",
  "uikitClass",
  "uikitClassAvailable",
  "uikitFieldClass",
  "uikitFieldClassAvailable",
  "uikitProtocol",
  "uikitProtocolAvailable",
];

export const IOS_IME_STEP_KEYS = [
  "actualRange",
  "callbackStatus",
  "eventKind",
  "firstRect",
  "hasMarkedText",
  "markedRange",
  "markedText",
  "selectedRange",
  "selectedText",
];

export const IOS_IME_ANCHOR_KEYS = [
  "candidateUiRendered",
  "firstRectMatchesLocal",
  "localRect",
  "screenRect",
  "source",
  "surface",
];

export const IOS_IME_CLEANUP_KEYS = [
  "bridgeDisposed",
  "callbackErrorCount",
  "detachObserved",
  "disposedHandleCount",
  "processCleanupBoundary",
  "registryRemoved",
  "retainedBridgeObjectCount",
  "retainedHandleCount",
  "retainedResponderObjectCount",
];

export const IOS_IME_COMPOSITION_KEYS = [
  "cancelCancelledSecondPreedit",
  "commitText",
  "commitViaInsertText",
  "finalActive",
  "finalCaret",
  "finalPreedit",
  "finalRevision",
  "finalSelection",
  "initialDocument",
  "preeditSequence",
  "secondPreedit",
  "selectedRangeQuery",
  "sharedEngine",
  "unmarkViaUITextInput",
];

export const IOS_IME_LIFECYCLE_KEYS = [
  "adapterCreated",
  "adapterDisposed",
  "bridgeAttached",
  "bridgeDetached",
  "callbackErrorCount",
  "nativeHandleZeroAfterDispose",
  "portableFallbackClaimed",
  "systemKeyboardDelivered",
  "uikitRuntimeObserved",
];

export const IOS_IME_RUNTIME_CONSTANTS = {
  uikitClass: "UIResponder",
  uikitClassAvailable: true,
  uikitFieldClass: "UITextField",
  uikitFieldClassAvailable: true,
  uikitProtocol: "UITextInput",
  uikitProtocolAvailable: true,
};

