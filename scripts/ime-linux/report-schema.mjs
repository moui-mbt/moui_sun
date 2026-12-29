#!/usr/bin/env node

// Shared schema constants and deterministic serialization for the bounded
// Linux GTK3 + IBus composition probe. Ephemeral runtime details (displays,
// bus addresses, PIDs, timestamps, log paths) live outside the observation
// checksum.
import { createHash } from "node:crypto";

export const REPORT_KIND = "moui-sun-ime-linux-ibus-composition";
export const REPORT_SCHEMA_VERSION = 1;
export const HELPER_KIND = "moui-sun-ime-linux-ibus-compose-helper";
export const HELPER_SCHEMA_VERSION = 1;
export const CHECKSUM_ALGORITHM = "sha256";
export const CHECKSUM_SCOPE =
  "normalized deterministic observation fields; ephemeral session fields excluded";
export const EVIDENCE_BOUNDARY =
  "xvfb-private-dbus-gtk-ibus-real-engine-composition-not-physical-desktop-not-candidate-ui-not-full-ime-parity";
export const ROUTE = "scripts/ime-linux/ibus-composition-probe.mjs";
export const HELPER_PATH = "scripts/ime-linux/ibus-compose-helper.py";
export const ENGINE_NAME = "xkb:us::eng";
export const ENGINE_COMPONENT_NAME = "org.freedesktop.IBus.Simple";
export const ENGINE_BINARY = "/usr/libexec/ibus-engine-simple";
export const ENGINE_COMPONENT_PATH = "/usr/share/ibus/component/simple.xml";
export const ENGINE_SIGNAL_INTERFACE = "org.freedesktop.IBus.Engine";
export const ENGINE_OBJECT_PREFIX = "/org/freedesktop/IBus/engine/simple/";
export const WINDOW_TITLE = "MoUISunIBusProbeWindow";
export const GTK_IM_MODULE_FILE_CANDIDATES = Object.freeze([
  "/usr/lib/x86_64-linux-gnu/gtk-3.0/3.0.0/immodules/im-ibus.so",
  "/usr/lib/aarch64-linux-gnu/gtk-3.0/3.0.0/immodules/im-ibus.so",
  "/usr/lib/gtk-3.0/3.0.0/immodules/im-ibus.so",
  "/usr/lib/x86_64-linux-gnu/gtk-3.0/immodules/im-ibus.so",
  "/usr/lib/gtk-3.0/immodules/im-ibus.so",
]);

export const EXPECTED_GTK_IM_CONTEXT_EVIDENCE =
  "gtk-entry-im-module-ibus-x11-key-dispatch-drives-real-ibus-engine-preedit-commit-and-entry-text-change";
export const PASSED_REASON =
  "Private Xvfb DBus GTK3 entry received IBus simple-engine preedit updates, committed é, and cancelled preedit without changing the committed entry text.";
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
  gtkImContextObserved: true,
  preeditObserved: true,
  commitObserved: true,
  cancelObserved: true,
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
  expectedPreedit: Object.freeze(["u", "u0", "u00", "u004", "u0041"]),
});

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
  "ibusCli",
  "ibusDaemon",
  "gtk",
  "glib",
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
  "imModule",
  "imModuleProperty",
  "imModuleFile",
  "windowFocusExitCode",
  "entryFocusGained",
  "x11WindowIdObserved",
  "imContextEvidence",
]);

export const REQUIRED_ENTRY_SNAPSHOT_FIELDS = Object.freeze([
  "fixture",
  "midCommitPreedit",
  "beforeCommit",
  "afterCommit",
  "midCancelPreedit",
  "beforeCancel",
  "afterCancel",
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
  "helperStartedAt",
  "helperFinishedAt",
  "helperDurationMs",
  "xvfbStartedAt",
  "xvfbFinishedAt",
  "tempRoot",
  "tempRootRemoved",
  "rawHelperReportPath",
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
  "gtkConnectionClosed",
  "ibusObserverUnsubscribed",
  "tempRootRemoved",
  "leakedProcesses",
]);

export const PREFLIGHT_STAGE_IDS = Object.freeze([
  "python3",
  "python-gi",
  "gi-gtk-3.0",
  "gi-ibus-1.0",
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
  "gtk-window",
  "gtk-im-context",
  "preedit-updates",
  "commit",
  "cancel-reset",
  "cleanup",
]);

export const KNOWN_SKIP_STAGES = Object.freeze([
  ...PREFLIGHT_STAGE_IDS,
  ...RUNTIME_STAGE_IDS,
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
