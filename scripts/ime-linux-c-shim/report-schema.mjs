#!/usr/bin/env node

// Shared schema constants and deterministic serialization for the bounded
// Linux GTK3 IM-context C shim composition probe. Ephemeral runtime details
// (displays, bus addresses, PIDs, timestamps, log paths) live outside the
// observation checksum.
import { createHash } from "node:crypto";

export const REPORT_KIND = "moui-sun-ime-linux-c-shim-composition";
export const REPORT_SCHEMA_VERSION = 1;
export const HELPER_KIND = "moui-sun-ime-linux-c-shim-helper";
export const NATIVE_HELPER_KIND = "moui-sun-ime-linux-c-shim-native-helper";
export const HELPER_SCHEMA_VERSION = 1;
export const CHECKSUM_ALGORITHM = "sha256";
export const CHECKSUM_SCOPE =
  "normalized deterministic observation fields; ephemeral session fields excluded";
export const EVIDENCE_BOUNDARY =
  "xvfb-private-dbus-gtk-ibus-c-shim-runtime-composition-not-physical-desktop-not-candidate-ui-not-full-ime-parity";
export const ROUTE = "scripts/ime-linux-c-shim/c-shim-probe.mjs";
export const HELPER_PATH = "scripts/ime-linux-c-shim/c-shim-compose-helper.py";
export const NATIVE_HELPER_PATH =
  "scripts/ime-linux-c-shim/c-shim-composition-probe.c";
export const SHIM_SOURCE = "moui_sun_renderer/input/ime/linux/native/linux_ime.c";
export const LEGACY_SHIM_SOURCE =
  "moui_sun/input/ime/linux/native/linux_ime.c";
export const ENGINE_SOURCE =
  "moui_sun_renderer/input/ime/host_engine/native/ime_engine.c";
export const HOST_ENGINE_HEADER =
  "moui_sun_renderer/input/ime/host_engine/native/ime_engine.h";
export const CONTEXT_HOOK = "moui_linux_ime_native_context";
export const STATE_HOOK = "moui_linux_ime_native_probe_state";
export const RESET_METHOD = "moui_linux_ime_native_reset";
export const ENGINE_NAME = "xkb:us::eng";
export const ENGINE_COMPONENT_NAME = "org.freedesktop.IBus.Simple";
export const ENGINE_BINARY = "/usr/libexec/ibus-engine-simple";
export const ENGINE_COMPONENT_PATH = "/usr/share/ibus/component/simple.xml";
export const ENGINE_SIGNAL_INTERFACE = "org.freedesktop.IBus.Engine";
export const ENGINE_OBJECT_PREFIX = "/org/freedesktop/IBus/engine/simple/";
export const WINDOW_TITLE = "MoUISunCShimProbeWindow";
export const EXPECTED_WINDOW_GEOMETRY = Object.freeze({
  x: 0,
  y: 0,
  width: 420,
  height: 100,
});
export const EXPECTED_KEY_DELIVERY_EVENT_SOURCE =
  "focused-gtk-capture-widget-key-events-forwarded-to-shim-gtk-im-context";
export const GTK_IM_MODULE_FILE_CANDIDATES = Object.freeze([
  "/usr/lib/x86_64-linux-gnu/gtk-3.0/3.0.0/immodules/im-ibus.so",
  "/usr/lib/aarch64-linux-gnu/gtk-3.0/3.0.0/immodules/im-ibus.so",
  "/usr/lib/gtk-3.0/3.0.0/immodules/im-ibus.so",
  "/usr/lib/x86_64-linux-gnu/gtk-3.0/immodules/im-ibus.so",
  "/usr/lib/gtk-3.0/immodules/im-ibus.so",
]);

export const EXPECTED_IM_CONTEXT_EVIDENCE =
  "sun-c-shim-gtk-im-context-client-window-focused-capture-widget-keypress-ibus-engine-preedit-commit-entry-text-and-reset-cancel";
export const EXPECTED_SHIM_MAPPING_EVIDENCE =
  "linux_ime.c-preedit-start-preedit-changed-preedit-end-commit-callbacks-and-gtk_im_context_reset-map-to-shim-status-zero-kinds-one-two-three-four-five";
export const GENERIC_CALLBACK_REASON =
  "GTK IM context signal mapped to a normalized event; no external input-method composition observation";
export const INITIAL_REASON =
  "GTK IM context allocated; no input-method session or composition observed";
export const RESET_REASON =
  "gtk_im_context_reset() mapped to a bounded cancel event; no external composition observation";
export const DETACHED_REASON = "Linux GTK IM context bridge is not attached";
export const PASSED_REASON =
  "Private Xvfb DBus GTK3 host drove the Sun C shim's own GtkIMContext through real X11 key events and IBus simple-engine preedit updates; commit changed Gtk.Entry to é and shim reset cancelled u0041 without changing the committed entry text.";
export const EMPTY_ENTRY_SNAPSHOT = Object.freeze({
  text: "",
  cursor: 0,
  selection: null,
});
export const COMMITTED_ENTRY_SNAPSHOT = Object.freeze({
  text: "é",
  cursor: 1,
  selection: null,
});

export const PASSED_CLAIMS = Object.freeze({
  imeCompositionObserved: true,
  realIbusEngineObserved: true,
  sunNativeCShimRuntimeObserved: true,
  shimGtkContextHookObserved: true,
  shimCallbacksObserved: true,
  preeditObserved: true,
  commitObserved: true,
  resetCancelObserved: true,
  candidateWindowUiObserved: false,
  physicalDesktopL3Observed: false,
  fullImeParityObserved: false,
  fullCrossPlatformParity: false,
  externalMacosSessionObserved: false,
  windowsImeSessionObserved: false,
  mobileInputParityObserved: false,
  timingClaimObserved: false,
  gatePassClaimed: false,
  superiorityClaimObserved: false,
});

export const ALL_FALSE_CLAIMS = Object.freeze(
  Object.fromEntries(Object.keys(PASSED_CLAIMS).map(key => [key, false])),
);

export const COMMIT_SEQUENCE = Object.freeze({
  chord: Object.freeze(["ctrl+shift+u"]),
  chordArguments: Object.freeze([
    "key",
    "--clearmodifiers",
    "--delay",
    "120",
    "ctrl+shift+u",
  ]),
  hexDigits: Object.freeze(["0", "0", "e", "9"]),
  commitKey: "space",
  expectedPreedit: Object.freeze(["u", "u0", "u00", "u00e", "u00e9"]),
  expectedCommitText: "é",
});

export const CANCEL_SEQUENCE = Object.freeze({
  chord: Object.freeze(["ctrl+shift+u"]),
  chordArguments: Object.freeze([
    "key",
    "--clearmodifiers",
    "--delay",
    "120",
    "ctrl+shift+u",
  ]),
  hexDigits: Object.freeze(["0", "0", "4", "1"]),
  cancelKey: "Escape",
  resetMethod: RESET_METHOD,
  expectedPreedit: Object.freeze(["u", "u0", "u00", "u004", "u0041"]),
});

export const COMMIT_MAPPED_CALLBACK_TEMPLATE = Object.freeze([
  Object.freeze({
    callback: "preedit-start",
    status: 0,
    eventKind: 1,
    eventKindName: "start",
    reason: GENERIC_CALLBACK_REASON,
  }),
  Object.freeze({
    callback: "preedit-changed",
    preedit: "u",
    cursor: 1,
    status: 0,
    eventKind: 2,
    eventKindName: "update",
    reason: GENERIC_CALLBACK_REASON,
  }),
  Object.freeze({
    callback: "preedit-changed",
    preedit: "u0",
    cursor: 2,
    status: 0,
    eventKind: 2,
    eventKindName: "update",
    reason: GENERIC_CALLBACK_REASON,
  }),
  Object.freeze({
    callback: "preedit-changed",
    preedit: "u00",
    cursor: 3,
    status: 0,
    eventKind: 2,
    eventKindName: "update",
    reason: GENERIC_CALLBACK_REASON,
  }),
  Object.freeze({
    callback: "preedit-changed",
    preedit: "u00e",
    cursor: 4,
    status: 0,
    eventKind: 2,
    eventKindName: "update",
    reason: GENERIC_CALLBACK_REASON,
  }),
  Object.freeze({
    callback: "preedit-changed",
    preedit: "u00e9",
    cursor: 5,
    status: 0,
    eventKind: 2,
    eventKindName: "update",
    reason: GENERIC_CALLBACK_REASON,
  }),
  Object.freeze({
    callback: "commit",
    text: "é",
    status: 0,
    eventKind: 3,
    eventKindName: "commit",
    reason: GENERIC_CALLBACK_REASON,
  }),
]);

export const CANCEL_MAPPED_CALLBACK_TEMPLATE = Object.freeze(
  CANCEL_SEQUENCE.expectedPreedit.map((text, index) =>
    Object.freeze({
      callback: "preedit-changed",
      preedit: text,
      cursor: index + 1,
      status: 0,
      eventKind: 2,
      eventKindName: "update",
      reason: GENERIC_CALLBACK_REASON,
    }),
  ),
);

export const RESET_MAPPED_CALLBACK_TEMPLATE = Object.freeze([
  Object.freeze({
    callback: "preedit-changed",
    preedit: "",
    status: 0,
    eventKind: 2,
    eventKindName: "update",
    reason: GENERIC_CALLBACK_REASON,
  }),
  Object.freeze({
    callback: "preedit-changed",
    preedit: "",
    status: 0,
    eventKind: 2,
    eventKindName: "update",
    reason: GENERIC_CALLBACK_REASON,
  }),
  Object.freeze({
    callback: "preedit-changed",
    preedit: "",
    status: 0,
    eventKind: 2,
    eventKindName: "update",
    reason: GENERIC_CALLBACK_REASON,
  }),
  Object.freeze({
    callback: "preedit-end",
    status: 0,
    eventKind: 5,
    eventKindName: "end-composition",
    reason: GENERIC_CALLBACK_REASON,
  }),
]);

export const REQUIRED_SESSION_ENVIRONMENT = Object.freeze({
  gtkImModuleEnv: "ibus",
  gdkBackend: "x11",
  xmodifiers: "@im=ibus",
  qtImModule: "ibus",
  ibusEnableCtrlShiftU: "1",
  ibusEnableSyncMode: "1",
  noAtBridge: "1",
  locale: "C.UTF-8",
});

export const REQUIRED_SESSION_FLAGS = Object.freeze([
  "xvfbDisplayConfigured",
  "privateDbusSessionConfigured",
  "ibusAddressFromIsolatedConfig",
  "isolatedHome",
  "isolatedXdgConfig",
  "isolatedXdgData",
  "isolatedXdgCache",
  "isolatedXdgRuntime",
]);

export const REQUIRED_VERSIONS_FIELDS = Object.freeze([
  "platform",
  "cCompiler",
  "gtkRuntime",
  "glibRuntime",
  "pkgConfigGtk",
  "pkgConfigGLib",
  "pkgConfigGio",
  "ibusCli",
  "ibusDaemon",
  "gi",
  "python",
]);

export const REQUIRED_ENGINE_FIELDS = Object.freeze([
  "requestedName",
  "activeName",
  "engineListObserved",
  "componentName",
  "componentDescription",
  "componentVersion",
  "componentFile",
  "componentExec",
  "engineBinary",
  "engineLongName",
  "engineDescription",
  "engineLayout",
  "engineLanguage",
  "engineProcessLaunched",
  "engineProcessExe",
  "engineDbusObjectObserved",
  "engineSignalInterface",
  "engineObjectPrefix",
]);

export const REQUIRED_GTK_FIELDS = Object.freeze([
  "windowTitle",
  "widget",
  "imModuleEnv",
  "gdkBackend",
  "imModuleProperty",
  "imModuleFile",
  "windowX11IdObserved",
  "windowGeometryObserved",
  "windowGeometry",
  "windowMapped",
  "windowFocusExitCode",
  "shimContextFocusIn",
  "entryCanFocus",
  "entryFocus",
  "captureWidget",
  "captureCanFocus",
  "captureFocus",
  "imContextEvidence",
]);

export const REQUIRED_SHIM_FIELDS = Object.freeze([
  "source",
  "contextHook",
  "stateHook",
  "resetMethod",
  "handleReturned",
  "attachedContextObserved",
  "attachedContextDistinctFromFreshContext",
  "clientWindowSet",
  "contextFocusedIn",
  "initialState",
  "commitState",
  "cancelAfterEscapeState",
  "resetReturnStatus",
  "resetReturnOutput",
  "resetImmediateState",
  "resetPostPumpState",
  "commitMappedCallbacks",
  "cancelMappedCallbacks",
  "resetMappedCallbacks",
  "preeditEndEvents",
  "detachedContextNull",
  "detachedStateReturn",
  "detachedReasonReturn",
  "detachedReason",
  "invalidHandleContextNull",
  "invalidHandleStateReturn",
  "disposed",
  "mappingEvidence",
  "initialReason",
  "genericCallbackReason",
  "resetReason",
  "unphasedCallbacks",
]);

export const REQUIRED_KEY_DELIVERY_FIELDS = Object.freeze([
  "driver",
  "eventSource",
  "windowFocusExitCode",
  "widgetKeyPressEvents",
  "widgetKeyReleaseEvents",
  "directFilterCalls",
  "directFilterHandled",
  "observedPressKeyvals",
  "observedReleaseKeyvals",
  "allXdotoolCommandsExitedZero",
]);

export const REQUIRED_ENTRY_SNAPSHOT_FIELDS = Object.freeze([
  "fixture",
  "midCommitPreedit",
  "beforeCommit",
  "afterCommit",
  "midCancelPreedit",
  "beforeCancel",
  "afterEscape",
  "afterCancel",
]);

export const REQUIRED_OBSERVATION_KEYS = Object.freeze([
  "platform",
  "session",
  "versions",
  "engine",
  "gtk",
  "shim",
  "keyDelivery",
  "inputSequence",
  "commit",
  "cancel",
  "entrySnapshots",
]);

export const REQUIRED_COMMIT_FIELDS = Object.freeze([
  "preeditUpdates",
  "preeditVisibleBeforeCommit",
  "commitEvents",
  "hidePreeditEvents",
  "preeditHiddenAfterCommit",
  "entryBeforeCommit",
  "entryAfterCommit",
  "entryTextChanged",
  "committedText",
  "preeditAfterCommit",
  "mappedCallbacks",
]);

export const REQUIRED_CANCEL_FIELDS = Object.freeze([
  "preeditUpdates",
  "preeditVisibleBeforeCancel",
  "escapeHidePreeditEvents",
  "resetHidePreeditEvents",
  "hidePreeditEvents",
  "commitEvents",
  "noCommitOnCancel",
  "entryBeforeCancel",
  "entryAfterEscape",
  "entryAfterCancel",
  "entryTextUnchanged",
  "preeditAfterEscape",
  "preeditAfterResetImmediate",
  "preeditAfterResetPump",
  "preeditClearedAfterReset",
  "mappedCallbacks",
  "resetMappedCallbacks",
]);

export const REQUIRED_INPUT_SEQUENCE_FIELDS = Object.freeze([
  "commit",
  "cancel",
]);

export const REQUIRED_COMMIT_SEQUENCE_FIELDS = Object.freeze([
  "chord",
  "chordArguments",
  "hexDigits",
  "commitKey",
  "expectedPreedit",
  "expectedCommitText",
]);

export const REQUIRED_CANCEL_SEQUENCE_FIELDS = Object.freeze([
  "chord",
  "chordArguments",
  "hexDigits",
  "cancelKey",
  "resetMethod",
  "expectedPreedit",
]);

export const REQUIRED_CLEANUP_STAGE_NAMES = Object.freeze([
  "xvfb",
  "dbus-run-session",
  "ibus-daemon",
  "ibus-engine-simple",
  "gtk-window",
  "shim-bridge",
  "temp-root",
]);

export const REQUIRED_RUN_SESSION_FIELDS = Object.freeze([
  "display",
  "xvfbPid",
  "dbusRunSessionLaunched",
  "dbusRunSessionCommand",
  "dbusSessionAddress",
  "dbusSessionExited",
  "privateBusSocketRemoved",
  "isolatedEnvironment",
  "helperExitCode",
  "helperSignal",
  "helperTimedOut",
]);

export const REQUIRED_RUN_RUNTIME_FIELDS = Object.freeze([
  "ibusAddress",
  "daemonPid",
  "enginePids",
  "engineProcessExe",
  "engineSignalSender",
  "x11WindowId",
  "cHelperBinaryPath",
  "helperStartedAt",
  "helperFinishedAt",
  "helperDurationMs",
  "xvfbStartedAt",
  "xvfbFinishedAt",
  "tempRoot",
  "tempRootRemoved",
  "rawHelperReportPath",
  "nativeRawReportPath",
  "logs",
]);

export const REQUIRED_RUN_CLEANUP_FIELDS = Object.freeze([
  "helperExitCode",
  "helperSignal",
  "helperTimedOut",
  "xvfbStopped",
  "displaySocketRemoved",
  "dbusSessionExited",
  "privateBusSocketRemoved",
  "daemonStopped",
  "engineStopped",
  "windowDestroyed",
  "shimDisposed",
  "clientWindowCleared",
  "contextFocusedOut",
  "ibusObserverUnsubscribed",
  "ibusObserverConnectionClosed",
  "tempRootRemoved",
  "leakedProcesses",
]);

export const PREFLIGHT_STAGE_IDS = Object.freeze([
  "c-compiler",
  "c-gtk-dev",
  "c-shim-build",
  "python3",
  "python-gi",
  "gi-gio-2.0",
  "ibus-daemon",
  "ibus-cli",
  "xvfb",
  "dbus-run-session",
  "xdotool",
  "ibus-engine-simple",
  "ibus-simple-component",
  "gtk-im-module",
]);

export const RUNTIME_STAGE_IDS = Object.freeze([
  "private-session",
  "xvfb-start",
  "ibus-daemon-start",
  "ibus-engine-simple-process",
  "engine-activation",
  "ibus-dbus-observer",
  "c-shim-runtime",
  "gtk-init",
  "gtk-im-module",
  "gtk-window",
  "shim-bridge",
  "key-delivery",
  "preedit-updates",
  "commit",
  "cancel-reset",
  "cleanup",
]);

export const KNOWN_SKIP_STAGES = Object.freeze(
  [...new Set([...PREFLIGHT_STAGE_IDS, ...RUNTIME_STAGE_IDS])],
);

export const REQUIRED_REPORT_FIELDS = Object.freeze([
  "schemaVersion",
  "kind",
  "platform",
  "status",
  "reason",
  "route",
  "helper",
  "nativeHelper",
  "command",
  "repeatCount",
  "generatedAt",
  "evidenceBoundary",
  "observation",
  "observationChecksum",
  "checksumAlgorithm",
  "checksumScope",
  "preflight",
  "runs",
  "repeat",
  "claims",
  "cleanup",
  "logs",
  "skippedStage",
  "failureStage",
]);

export const REQUIRED_RUN_FIELDS = Object.freeze([
  "runIndex",
  "status",
  "reason",
  "stage",
  "observation",
  "observationChecksum",
  "session",
  "runtime",
  "inputCommands",
  "cleanup",
  "diagnostics",
]);

export const REQUIRED_NATIVE_HELPER_FIELDS = Object.freeze([
  "kind",
  "schemaVersion",
  "source",
  "status",
  "reportPath",
  "logPath",
]);

export const REQUIRED_NATIVE_HELPER_REPORT_FIELDS = Object.freeze([
  "schemaVersion",
  "kind",
  "platform",
  "status",
  "stage",
  "reason",
  "generatedAt",
  "versions",
  "gtk",
  "shim",
  "keyDelivery",
  "inputCommands",
  "preeditStrings",
  "entrySnapshots",
  "cleanup",
  "runtime",
]);

export const REQUIRED_PREFLIGHT_FIELDS = Object.freeze([
  "status",
  "stages",
  "skippedStage",
  "reason",
]);

export const REQUIRED_PREFLIGHT_CHECK_FIELDS = Object.freeze([
  "stage",
  "status",
  "detail",
]);

export const REQUIRED_REPEAT_FIELDS = Object.freeze([
  "requestedCount",
  "attemptedRuns",
  "passedRuns",
  "identical",
  "observationFieldsIdentical",
  "checksumIdentical",
  "comparedFields",
  "ephemeralFieldsExcluded",
]);

export const REQUIRED_REPORT_CLEANUP_FIELDS = Object.freeze([
  "sessionsAttempted",
  "allSessionsCleaned",
  "leakedProcesses",
  "stages",
]);

export const REQUIRED_INPUT_COMMAND_FIELDS = Object.freeze([
  "phase",
  "args",
  "exitCode",
]);

export const REQUIRED_DIAGNOSTICS_FIELDS = Object.freeze([
  "gtkWarnings",
  "fatalLines",
  "lineCount",
]);

export const REQUIRED_WARNING_FIELDS = Object.freeze([
  "tool",
  "level",
  "message",
  "occurrences",
]);

export const EPHEMERAL_FIELDS_EXCLUDED = Object.freeze([
  "generatedAt",
  "display",
  "xvfbPid",
  "dbusRunSessionCommand",
  "dbusSessionAddress",
  "ibusAddress",
  "daemonPid",
  "enginePids",
  "engineSignalSender",
  "x11WindowId",
  "helperStartedAt",
  "helperFinishedAt",
  "helperDurationMs",
  "xvfbStartedAt",
  "xvfbFinishedAt",
  "tempRoot",
  "logs",
  "rawHelperReportPath",
  "nativeRawReportPath",
  "cHelperBinaryPath",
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

export const sha256Hex = text =>
  createHash("sha256").update(text, "utf8").digest("hex");

export const observationChecksum = observation =>
  sha256Hex(canonicalJson(observation));
