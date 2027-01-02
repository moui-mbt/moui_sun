#!/usr/bin/env node
// Shared schema constants and deterministic observation serialization for the
// bounded in-process Android InputConnection IME proof.

export const REPORT_SCHEMA_VERSION = 1;
export const AGGREGATE_KIND = "moui-sun-android-ime-proof";
export const RUN_KIND = "moui-sun-android-ime-proof-run";
export const PLATFORM = "android";

export const PASSED_BOUNDARY =
  "android-emulator-software-tcg-sun-inputconnection-ime-bridge-in-process-composition-not-system-keyboard-not-external-ime-not-physical-device-L3";
export const SKIPPED_BOUNDARY =
  "android-inputconnection-ime-runtime-not-observed-on-host";

export const CHECKSUM_ALGORITHM = "fnv1a64";
export const CHECKSUM_SCOPE =
  "sorted canonical JSON of normalized in-process Android bridge and composition observation fields; runId, timestamps, paths, and managed-emulator identifiers excluded";
export const REPEAT_IDENTITY_PREFIX =
  "android-inputconnection-ime-observation-fnv1a64-";

export const REQUIRED_RUNS = 2;
export const PASSED_STAGE = "in-process-composition-proof";

export const KNOWN_SKIP_STAGES = Object.freeze([
  "tooling",
  "apk-build",
  "emulator-boot",
  "install",
  "device-proof",
  "acceleration-mode",
  "bridge-probe",
  "framework-inputconnection",
  "framework-editable",
  "bridge-allocation",
  "bridge-attach",
]);

export const PASSED_CLAIMS = Object.freeze({
  candidateWindowGeometryObserved: false,
  candidateWindowUiObserved: false,
  commitObserved: true,
  competitorParityObserved: false,
  compositionStartUpdateObserved: true,
  cleanupObserved: true,
  emulatorHardwareGpuObserved: false,
  emulatorSoftwareTcgAccelerationObserved: true,
  externalInputMethodSessionObserved: false,
  finishComposingObserved: true,
  fullMobileInputParityObserved: false,
  gatePassClaimed: false,
  hardwareGpuObserved: false,
  harmonyosMobileImeObserved: false,
  inProcessAndroidCompositionObserved: true,
  invalidRangeRejected: true,
  iosMobileImeObserved: false,
  osKeyboardFocusObserved: false,
  pairedTimingObserved: false,
  physicalDeviceL3Observed: false,
  queriesObserved: true,
  quietHostObserved: false,
  realAndroidEditTextFrameworkObserved: true,
  realAndroidInputConnectionObserved: true,
  releaseApprovalClaimed: false,
  screenReaderDeliveryObserved: false,
  staleRevisionRejected: true,
  sunInputConnectionBridgeObserved: true,
  superiorityClaimObserved: false,
  systemCursorAnchorDeliveryObserved: false,
  systemKeyboardDeliveryObserved: false,
});

export const ALL_FALSE_CLAIMS = Object.freeze(
  Object.fromEntries(Object.keys(PASSED_CLAIMS).map((key) => [key, false])),
);

export const PASSED_CLEANUP = Object.freeze({
  adapterCreated: true,
  adapterDisposed: true,
  bridgeAttached: true,
  bridgeDetached: true,
  callbackErrors: 0,
  cleanupErrors: 0,
  retainedHandles: 0,
});

export const EMPTY_SKIP_CLEANUP = Object.freeze({
  adapterCreated: false,
  adapterDisposed: false,
  bridgeAttached: false,
  bridgeDetached: false,
  callbackErrors: 0,
  cleanupErrors: 0,
  retainedHandles: 0,
});

export const RUN_KEYS = Object.freeze([
  "schemaVersion",
  "kind",
  "platform",
  "status",
  "evidenceBoundary",
  "runId",
  "stage",
  "reason",
  "observation",
  "checksumAlgorithm",
  "checksumScope",
  "checksum",
  "repeatIdentity",
  "claims",
  "cleanup",
]);

export const AGGREGATE_KEYS = Object.freeze([
  "schemaVersion",
  "kind",
  "platform",
  "status",
  "evidenceBoundary",
  "accelerationMode",
  "emulatorApi",
  "emulatorImage",
  "stage",
  "reason",
  "requiredRunCount",
  "runCount",
  "runIds",
  "runs",
  "observation",
  "checksumAlgorithm",
  "checksumScope",
  "checksum",
  "repeatIdentity",
  "claims",
  "cleanup",
]);

export const CLEANUP_KEYS = Object.freeze([
  "adapterCreated",
  "adapterDisposed",
  "bridgeAttached",
  "bridgeDetached",
  "callbackErrors",
  "cleanupErrors",
  "retainedHandles",
]);

export const STATE_PREFIXES = Object.freeze([
  { prefix: "initial", text: "abcd", composingStart: -1, composingEnd: -1, selectionStart: 1, selectionEnd: 2 },
  { prefix: "afterStart", text: "axcd", composingStart: 1, composingEnd: 2, selectionStart: 2, selectionEnd: 2 },
  { prefix: "afterUpdate", text: "axycd", composingStart: 1, composingEnd: 3, selectionStart: 3, selectionEnd: 3 },
  { prefix: "afterDelete", text: "axycd", composingStart: 1, composingEnd: 3, selectionStart: 3, selectionEnd: 3 },
  { prefix: "afterRegion", text: "axycd", composingStart: 1, composingEnd: 3, selectionStart: 3, selectionEnd: 3 },
  { prefix: "afterSelection", text: "axycd", composingStart: 1, composingEnd: 3, selectionStart: 1, selectionEnd: 1 },
  { prefix: "afterCommit", text: "aXYcd", composingStart: -1, composingEnd: -1, selectionStart: 3, selectionEnd: 3 },
  { prefix: "afterSecondStart", text: "aXYzcd", composingStart: 3, composingEnd: 4, selectionStart: 4, selectionEnd: 4 },
  { prefix: "afterFinish", text: "aXYzcd", composingStart: -1, composingEnd: -1, selectionStart: 4, selectionEnd: 4 },
  { prefix: "afterSelectionQuery", text: "aXYzcd", composingStart: -1, composingEnd: -1, selectionStart: 0, selectionEnd: 2 },
  { prefix: "afterInvalidSelection", text: "aXYzcd", composingStart: -1, composingEnd: -1, selectionStart: 0, selectionEnd: 2 },
]);

export const EXACT_OBSERVATION_FIELDS = Object.freeze({
  bridgeAbi: 1,
  bridgeProbeCode: 1,
  bridgeAvailability: "NativeReady",
  moonbitAdapterProbeCode: 1,
  bridgeHandleCreated: true,
  editTextClassName: "android.widget.EditText",
  editableInterface: "android.text.Editable",
  frameworkInputConnectionFromOnCreate: true,
  jniRuntime: "android-art-jni",
  nativeLibrary: "libmoui_sun_device_proof.so",
  editorInfoInputType: 1,
  editorInfoImeOptions: 5,
  editorInfoInitialSelectionStart: 1,
  editorInfoInitialSelectionEnd: 2,
  startAccepted: true,
  startStatus: 0,
  startLabel: "start",
  startRevision: 1,
  updateAccepted: true,
  updateStatus: 0,
  updateLabel: "update",
  updateRevision: 2,
  deleteAccepted: true,
  deleteStatus: 0,
  deleteLabel: "update",
  deleteRevision: 3,
  composingRegionAccepted: true,
  composingRegionStatus: 0,
  composingRegionLabel: "selected-range",
  composingRegionRevision: 4,
  selectionAccepted: true,
  selectionStatus: 0,
  selectionLabel: "selected-range",
  selectionRevision: 5,
  commitAccepted: true,
  commitStatus: 0,
  commitLabel: "commit",
  commitRevision: 6,
  afterCommitComposingStart: -1,
  afterCommitComposingEnd: -1,
  secondStartAccepted: true,
  secondStartStatus: 0,
  secondStartLabel: "start",
  secondStartRevision: 7,
  finishAccepted: true,
  finishComposingStatus: 0,
  finishComposingLabel: "end-composition",
  finishRevision: 8,
  bridgeActiveAfterFinish: false,
  queryBeforeCursorStatus: 0,
  queryBeforeCursorLabel: "selected-range",
  queryBeforeCursor: "Yz",
  queryAfterCursorStatus: 0,
  queryAfterCursorLabel: "selected-range",
  queryAfterCursor: "cd",
  selectionQueryAccepted: true,
  selectionQueryStatus: 0,
  selectionQueryLabel: "selected-range",
  selectionQueryRevision: 9,
  querySelectedTextStatus: 0,
  querySelectedTextLabel: "selected-range",
  querySelectedText: "aX",
  queryCapsModeStatus: 0,
  queryCapsModeLabel: "selected-range",
  cursorAnchorRequestAccepted: false,
  cursorAnchorRequestsStubbed: 1,
  invalidSelectionStatus: 8,
  invalidSelectionLabel: "selected-range",
  invalidSelectionRevisionBefore: 9,
  invalidSelectionRevisionAfter: 9,
  staleRevisionStatus: 9,
  staleRevisionLabel: "update",
  staleRevisionAttempted: 8,
  staleRevisionAfter: 9,
  adapterCreated: true,
  adapterDisposed: true,
  bridgeAttached: true,
  bridgeDetached: true,
  callbackErrors: 0,
  cleanupErrors: 0,
  retainedHandles: 0,
});

export const REQUIRED_STRING_OBSERVATION_FIELDS = Object.freeze([
  "androidRelease",
  "androidCodename",
  "editableClassName",
  "frameworkInputConnectionClassName",
]);

export const OBSERVATION_KEYS = Object.freeze(
  [
    ...new Set([
      ...Object.keys(EXACT_OBSERVATION_FIELDS),
      ...REQUIRED_STRING_OBSERVATION_FIELDS,
      "androidApi",
      "bridgeProbeReason",
      "cursorCapsModeRequested",
      "cursorCapsModeResult",
      ...STATE_PREFIXES.flatMap((state) => [
        `${state.prefix}Text`,
        `${state.prefix}ComposingStart`,
        `${state.prefix}ComposingEnd`,
        `${state.prefix}SelectionStart`,
        `${state.prefix}SelectionEnd`,
      ]),
    ]),
  ],
);

export function escapeJsonString(value) {
  let escaped = '"';
  for (let index = 0; index < value.length; index++) {
    const character = value.charCodeAt(index);
    switch (character) {
      case 0x22:
        escaped += '\\"';
        break;
      case 0x5c:
        escaped += "\\\\";
        break;
      case 0x08:
        escaped += "\\b";
        break;
      case 0x0c:
        escaped += "\\f";
        break;
      case 0x0a:
        escaped += "\\n";
        break;
      case 0x0d:
        escaped += "\\r";
        break;
      case 0x09:
        escaped += "\\t";
        break;
      default:
        if (character < 0x20) {
          escaped += `\\u${character.toString(16).padStart(4, "0")}`;
        } else {
          escaped += value[index];
        }
    }
  }
  return escaped + '"';
}

export function canonicalJson(value) {
  if (value === null) {
    return "null";
  }
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value) || !Number.isInteger(value)) {
      throw new Error(`canonical JSON expected a finite integer, got ${value}`);
    }
    return String(value);
  }
  if (typeof value === "string") {
    return escapeJsonString(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (typeof value === "object") {
    const keys = Object.keys(value).sort();
    const entries = keys.map(
      (key) => `${escapeJsonString(key)}:${canonicalJson(value[key])}`,
    );
    return `{${entries.join(",")}}`;
  }
  throw new Error(`canonical JSON received unsupported value ${typeof value}`);
}

export function fnv1a64(value) {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x00000100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (const byte of Buffer.from(value, "utf8")) {
    hash ^= BigInt(byte);
    hash = (hash * prime) & mask;
  }
  return hash.toString();
}

export function repeatIdentityFor(checksum) {
  return REPEAT_IDENTITY_PREFIX + checksum;
}
