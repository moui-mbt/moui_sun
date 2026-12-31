#!/usr/bin/env node

// Strict fail-closed validator for the bounded Linux GTK3 IM-context C shim
// composition probe. A passed report must prove the Sun C shim's own
// GtkIMContext drove a real IBus simple-engine preedit/commit/reset
// transaction, changed the GTK entry text, repeated identically in two
// private Xvfb/DBus sessions, and cleaned up. Explicit SKIP reports are
// accepted only when they pin the boundary and promote no observation claims.
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import {
  ALL_FALSE_CLAIMS,
  CANCEL_MAPPED_CALLBACK_TEMPLATE,
  CANCEL_SEQUENCE,
  CHECKSUM_ALGORITHM,
  CHECKSUM_SCOPE,
  COMMIT_MAPPED_CALLBACK_TEMPLATE,
  COMMIT_SEQUENCE,
  COMMITTED_ENTRY_SNAPSHOT,
  CONTEXT_HOOK,
  DETACHED_REASON,
  EMPTY_ENTRY_SNAPSHOT,
  ENGINE_BINARY,
  ENGINE_COMPONENT_NAME,
  ENGINE_COMPONENT_PATH,
  ENGINE_NAME,
  ENGINE_OBJECT_PREFIX,
  ENGINE_SIGNAL_INTERFACE,
  EPHEMERAL_FIELDS_EXCLUDED,
  EVIDENCE_BOUNDARY,
  EXPECTED_IM_CONTEXT_EVIDENCE,
  EXPECTED_KEY_DELIVERY_EVENT_SOURCE,
  EXPECTED_SHIM_MAPPING_EVIDENCE,
  EXPECTED_WINDOW_GEOMETRY,
  GENERIC_CALLBACK_REASON,
  HELPER_PATH,
  INITIAL_REASON,
  KNOWN_SKIP_STAGES,
  NATIVE_HELPER_KIND,
  NATIVE_HELPER_PATH,
  PASSED_CLAIMS,
  PASSED_REASON,
  PREFLIGHT_STAGE_IDS,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  REQUIRED_CANCEL_FIELDS,
  REQUIRED_CANCEL_SEQUENCE_FIELDS,
  REQUIRED_CLEANUP_STAGE_NAMES,
  REQUIRED_COMMIT_FIELDS,
  REQUIRED_COMMIT_SEQUENCE_FIELDS,
  REQUIRED_DIAGNOSTICS_FIELDS,
  REQUIRED_ENGINE_FIELDS,
  REQUIRED_ENTRY_SNAPSHOT_FIELDS,
  REQUIRED_GTK_FIELDS,
  REQUIRED_INPUT_COMMAND_FIELDS,
  REQUIRED_INPUT_SEQUENCE_FIELDS,
  REQUIRED_KEY_DELIVERY_FIELDS,
  REQUIRED_NATIVE_HELPER_FIELDS,
  REQUIRED_NATIVE_HELPER_REPORT_FIELDS,
  REQUIRED_OBSERVATION_KEYS,
  REQUIRED_PREFLIGHT_CHECK_FIELDS,
  REQUIRED_PREFLIGHT_FIELDS,
  REQUIRED_REPEAT_FIELDS,
  REQUIRED_REPORT_CLEANUP_FIELDS,
  REQUIRED_REPORT_FIELDS,
  REQUIRED_RUN_CLEANUP_FIELDS,
  REQUIRED_RUN_FIELDS,
  REQUIRED_RUN_RUNTIME_FIELDS,
  REQUIRED_RUN_SESSION_FIELDS,
  REQUIRED_SESSION_ENVIRONMENT,
  REQUIRED_SESSION_FLAGS,
  REQUIRED_SHIM_FIELDS,
  REQUIRED_VERSIONS_FIELDS,
  REQUIRED_WARNING_FIELDS,
  RESET_MAPPED_CALLBACK_TEMPLATE,
  RESET_METHOD,
  RESET_REASON,
  ROUTE,
  RUNTIME_STAGE_IDS,
  LEGACY_SHIM_SOURCE,
  SHIM_SOURCE,
  STATE_HOOK,
  WINDOW_TITLE,
  canonicalJson,
  observationChecksum,
} from "./report-schema.mjs";

const EMPTY_ENTRY = EMPTY_ENTRY_SNAPSHOT;
const COMMITTED_ENTRY = COMMITTED_ENTRY_SNAPSHOT;

function require(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function nonEmpty(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isPositiveInteger(value) {
  return Number.isInteger(value) && value > 0;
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

function expectedPreeditUpdates(texts) {
  return texts.map(text => ({
    text,
    cursor: text.length,
    visible: true,
    segments: [
      {
        typeCode: 1,
        valueCode: 1,
        start: 0,
        end: text.length,
      },
    ],
    mode: 0,
  }));
}

function expectedSnapshot(value, cursorValue = value.length, selection = null) {
  return { text: value, cursor: cursorValue, selection };
}

function expectedState(status, eventKind, eventKindName, reason) {
  return { status, eventKind, eventKindName, reason };
}

function expectedInputSequence() {
  return {
    commit: {
      chord: [...COMMIT_SEQUENCE.chord],
      chordArguments: [...COMMIT_SEQUENCE.chordArguments],
      hexDigits: [...COMMIT_SEQUENCE.hexDigits],
      commitKey: COMMIT_SEQUENCE.commitKey,
      expectedPreedit: [...COMMIT_SEQUENCE.expectedPreedit],
      expectedCommitText: COMMIT_SEQUENCE.expectedCommitText,
    },
    cancel: {
      chord: [...CANCEL_SEQUENCE.chord],
      chordArguments: [...CANCEL_SEQUENCE.chordArguments],
      hexDigits: [...CANCEL_SEQUENCE.hexDigits],
      cancelKey: CANCEL_SEQUENCE.cancelKey,
      resetMethod: CANCEL_SEQUENCE.resetMethod,
      expectedPreedit: [...CANCEL_SEQUENCE.expectedPreedit],
    },
  };
}

function expectedEntrySnapshots() {
  return {
    fixture: { ...EMPTY_ENTRY },
    midCommitPreedit: { ...EMPTY_ENTRY },
    beforeCommit: { ...EMPTY_ENTRY },
    afterCommit: { ...COMMITTED_ENTRY },
    midCancelPreedit: { ...COMMITTED_ENTRY },
    beforeCancel: { ...COMMITTED_ENTRY },
    afterEscape: { ...COMMITTED_ENTRY },
    afterCancel: { ...COMMITTED_ENTRY },
  };
}

function expectedInputCommands(x11WindowId) {
  const commands = [
    {
      phase: "focus-window",
      args: ["windowfocus", "--sync", String(x11WindowId)],
      exitCode: 0,
    },
    {
      phase: "commit-chord",
      args: [...COMMIT_SEQUENCE.chordArguments],
      exitCode: 0,
    },
  ];
  for (const digit of COMMIT_SEQUENCE.hexDigits) {
    commands.push({
      phase: `commit-digit-${digit}`,
      args: ["key", "--delay", "120", digit],
      exitCode: 0,
    });
  }
  commands.push({
    phase: "commit-space",
    args: ["key", "--delay", "120", COMMIT_SEQUENCE.commitKey],
    exitCode: 0,
  });
  commands.push({
    phase: "cancel-chord",
    args: [...CANCEL_SEQUENCE.chordArguments],
    exitCode: 0,
  });
  for (const digit of CANCEL_SEQUENCE.hexDigits) {
    commands.push({
      phase: `cancel-digit-${digit}`,
      args: ["key", "--delay", "120", digit],
      exitCode: 0,
    });
  }
  commands.push({
    phase: "cancel-escape",
    args: ["key", "--delay", "120", CANCEL_SEQUENCE.cancelKey],
    exitCode: 0,
  });
  return commands;
}

function normalizeCommand(command) {
  return {
    phase: command?.phase ?? "",
    args: Array.isArray(command?.args) ? [...command.args] : [],
    exitCode: command?.exitCode ?? null,
  };
}

function normalizeCommands(commands) {
  if (!Array.isArray(commands)) return [];
  return commands.map(normalizeCommand);
}

function validateVersions(versions, file) {
  requireKeys(
    versions,
    REQUIRED_VERSIONS_FIELDS,
    file,
    "observation.versions",
  );
  require(
    versions.platform === "linux",
    `${file}: observation.versions.platform must be linux`,
  );
  for (const key of ["cCompiler", "glibRuntime", "gi", "python"]) {
    require(
      nonEmpty(versions[key]),
      `${file}: observation.versions.${key} is empty`,
    );
  }
  require(
    /\d+\.\d+/.test(versions.cCompiler),
    `${file}: observation.versions.cCompiler must record a compiler version`,
  );
  for (const key of ["gtkRuntime", "pkgConfigGtk"]) {
    require(
      versions[key].startsWith("3.") && /\d+\.\d+/.test(versions[key]),
      `${file}: observation.versions.${key} must record a GTK 3 version`,
    );
  }
  for (const key of ["glibRuntime", "pkgConfigGLib", "pkgConfigGio"]) {
    require(
      /\d+\.\d+/.test(versions[key]),
      `${file}: observation.versions.${key} must record a library version`,
    );
  }
  require(
    versions.ibusCli.includes("IBus"),
    `${file}: observation.versions.ibusCli must record the IBus CLI version`,
  );
  require(
    versions.ibusDaemon.includes("ibus-daemon"),
    `${file}: observation.versions.ibusDaemon must record the ibus-daemon version`,
  );
  require(
    versions.python.startsWith("3."),
    `${file}: observation.versions.python must record a Python 3 version`,
  );
}

function validateSession(session, file) {
  requireKeys(
    session,
    [...REQUIRED_SESSION_FLAGS, ...Object.keys(REQUIRED_SESSION_ENVIRONMENT)],
    file,
    "observation.session",
  );
  for (const flag of REQUIRED_SESSION_FLAGS) {
    require(
      session[flag] === true,
      `${file}: observation.session.${flag} must be true`,
    );
  }
  for (const [key, expected] of Object.entries(REQUIRED_SESSION_ENVIRONMENT)) {
    require(
      session[key] === expected,
      `${file}: observation.session.${key} must be ${JSON.stringify(expected)}`,
    );
  }
}

function validateEngine(engine, file) {
  requireKeys(
    engine,
    REQUIRED_ENGINE_FIELDS,
    file,
    "observation.engine",
  );
  require(
    engine.requestedName === ENGINE_NAME && engine.activeName === ENGINE_NAME,
    `${file}: observation.engine must identify active engine ${ENGINE_NAME}`,
  );
  require(
    engine.engineListObserved === true,
    `${file}: observation.engine.engineListObserved must be true`,
  );
  require(
    engine.componentName === ENGINE_COMPONENT_NAME,
    `${file}: observation.engine.componentName must be ${ENGINE_COMPONENT_NAME}`,
  );
  require(
    engine.componentFile === ENGINE_COMPONENT_PATH,
    `${file}: observation.engine.componentFile must be ${ENGINE_COMPONENT_PATH}`,
  );
  require(
    nonEmpty(engine.componentDescription) &&
      nonEmpty(engine.componentVersion),
    `${file}: observation.engine component description/version is empty`,
  );
  require(
    engine.componentExec === ENGINE_BINARY &&
      engine.engineBinary === ENGINE_BINARY &&
      engine.engineProcessExe === ENGINE_BINARY,
    `${file}: observation.engine must record ${ENGINE_BINARY}`,
  );
  for (const key of [
    "engineLongName",
    "engineDescription",
    "engineLayout",
    "engineLanguage",
  ]) {
    require(
      nonEmpty(engine[key]),
      `${file}: observation.engine.${key} is empty`,
    );
  }
  require(
    engine.engineProcessLaunched === true &&
      engine.engineDbusObjectObserved === true,
    `${file}: observation.engine must record a launched D-Bus engine process`,
  );
  require(
    engine.engineSignalInterface === ENGINE_SIGNAL_INTERFACE &&
      engine.engineObjectPrefix === ENGINE_OBJECT_PREFIX,
    `${file}: observation.engine D-Bus interface/object prefix mismatch`,
  );
}

function validateGtkProbe(gtk, file) {
  requireKeys(gtk, REQUIRED_GTK_FIELDS, file, "observation.gtk");
  require(
    gtk.windowTitle === WINDOW_TITLE,
    `${file}: observation.gtk.windowTitle must be ${WINDOW_TITLE}`,
  );
  require(
    gtk.widget === "Gtk.Entry",
    `${file}: observation.gtk.widget must be Gtk.Entry`,
  );
  require(
    gtk.imModuleEnv === "ibus" &&
      gtk.gdkBackend === "x11" &&
      gtk.imModuleProperty === "ibus",
    `${file}: observation.gtk must record the ibus X11 IM module`,
  );
  require(
    nonEmpty(gtk.imModuleFile) && gtk.imModuleFile.endsWith("im-ibus.so"),
    `${file}: observation.gtk.imModuleFile must identify im-ibus.so`,
  );
  require(
    gtk.windowX11IdObserved === true &&
      gtk.windowGeometryObserved === true,
    `${file}: observation.gtk must observe the X11 window id and geometry`,
  );
  requireExact(
    gtk.windowGeometry,
    EXPECTED_WINDOW_GEOMETRY,
    file,
    "observation.gtk.windowGeometry",
  );
  require(
    gtk.windowMapped === true &&
      gtk.windowFocusExitCode === 0 &&
      gtk.shimContextFocusIn === true,
    `${file}: observation.gtk must record a mapped focused shim context`,
  );
  require(
    gtk.entryCanFocus === false &&
      gtk.entryFocus === false &&
      gtk.captureWidget === "GtkDrawingArea" &&
      gtk.captureCanFocus === true &&
      gtk.captureFocus === true,
    `${file}: observation.gtk focused capture-widget evidence mismatch`,
  );
  require(
    gtk.imContextEvidence === EXPECTED_IM_CONTEXT_EVIDENCE,
    `${file}: observation.gtk.imContextEvidence must pin the shim IM-context evidence`,
  );
}

function validateShim(shim, file) {
  requireKeys(shim, REQUIRED_SHIM_FIELDS, file, "observation.shim");
  require(
    (shim.source === SHIM_SOURCE || shim.source === LEGACY_SHIM_SOURCE) &&
      shim.contextHook === CONTEXT_HOOK &&
      shim.stateHook === STATE_HOOK &&
      shim.resetMethod === RESET_METHOD,
    `${file}: observation.shim must identify the Sun C shim source and probe hooks`,
  );
  require(
    isPositiveInteger(shim.handleReturned),
    `${file}: observation.shim.handleReturned must be a positive integer`,
  );
  for (const key of [
    "attachedContextObserved",
    "attachedContextDistinctFromFreshContext",
    "clientWindowSet",
    "contextFocusedIn",
    "detachedContextNull",
    "invalidHandleContextNull",
    "disposed",
  ]) {
    require(
      shim[key] === true,
      `${file}: observation.shim.${key} must be true`,
    );
  }
  requireExact(
    shim.initialState,
    expectedState(0, 0, "unknown", INITIAL_REASON),
    file,
    "observation.shim.initialState",
  );
  requireExact(
    shim.commitState,
    expectedState(0, 3, "commit", GENERIC_CALLBACK_REASON),
    file,
    "observation.shim.commitState",
  );
  requireExact(
    shim.cancelAfterEscapeState,
    expectedState(0, 2, "update", GENERIC_CALLBACK_REASON),
    file,
    "observation.shim.cancelAfterEscapeState",
  );
  require(
    shim.resetReturnStatus === 0 && shim.resetReturnOutput === "cancel",
    `${file}: observation.shim reset must return OK and cancel`,
  );
  requireExact(
    shim.resetImmediateState,
    expectedState(0, 4, "cancel", RESET_REASON),
    file,
    "observation.shim.resetImmediateState",
  );
  requireExact(
    shim.resetPostPumpState,
    expectedState(0, 4, "cancel", RESET_REASON),
    file,
    "observation.shim.resetPostPumpState",
  );
  requireExact(
    shim.commitMappedCallbacks,
    COMMIT_MAPPED_CALLBACK_TEMPLATE,
    file,
    "observation.shim.commitMappedCallbacks",
  );
  requireExact(
    shim.cancelMappedCallbacks,
    CANCEL_MAPPED_CALLBACK_TEMPLATE,
    file,
    "observation.shim.cancelMappedCallbacks",
  );
  requireExact(
    shim.resetMappedCallbacks,
    RESET_MAPPED_CALLBACK_TEMPLATE,
    file,
    "observation.shim.resetMappedCallbacks",
  );
  require(
    shim.preeditEndEvents === 1 &&
      shim.detachedStateReturn === 2 &&
      shim.detachedReasonReturn === 2 &&
      shim.detachedReason === DETACHED_REASON &&
      shim.invalidHandleStateReturn === 2 &&
      shim.unphasedCallbacks === 0,
    `${file}: observation.shim detached/invalid handle evidence mismatch`,
  );
  require(
    shim.mappingEvidence === EXPECTED_SHIM_MAPPING_EVIDENCE &&
      shim.initialReason === INITIAL_REASON &&
      shim.genericCallbackReason === GENERIC_CALLBACK_REASON &&
      shim.resetReason === RESET_REASON,
    `${file}: observation.shim reason/mapping evidence mismatch`,
  );
}

function validateKeyDelivery(keyDelivery, file) {
  requireKeys(
    keyDelivery,
    REQUIRED_KEY_DELIVERY_FIELDS,
    file,
    "observation.keyDelivery",
  );
  require(
    keyDelivery.driver === "xdotool" &&
      keyDelivery.eventSource === EXPECTED_KEY_DELIVERY_EVENT_SOURCE,
    `${file}: observation.keyDelivery must record xdotool-driven shim key events`,
  );
  require(
    keyDelivery.windowFocusExitCode === 0 &&
      keyDelivery.widgetKeyPressEvents === 4 &&
      keyDelivery.widgetKeyReleaseEvents === 12 &&
      keyDelivery.directFilterCalls === 16 &&
      keyDelivery.directFilterHandled === 0 &&
      keyDelivery.allXdotoolCommandsExitedZero === true,
    `${file}: observation.keyDelivery real event counts mismatch`,
  );
  requireExact(
    keyDelivery.observedPressKeyvals,
    ["Control_L", "Shift_L", "Control_L", "Shift_L"],
    file,
    "observation.keyDelivery.observedPressKeyvals",
  );
  requireExact(
    keyDelivery.observedReleaseKeyvals,
    ["u", "0", "0", "e", "9", "space", "u", "0", "0", "4", "1", "Escape"],
    file,
    "observation.keyDelivery.observedReleaseKeyvals",
  );
}

function validateInputSequence(inputSequence, file) {
  requireKeys(
    inputSequence,
    REQUIRED_INPUT_SEQUENCE_FIELDS,
    file,
    "observation.inputSequence",
  );
  requireKeys(
    inputSequence.commit,
    REQUIRED_COMMIT_SEQUENCE_FIELDS,
    file,
    "observation.inputSequence.commit",
  );
  requireKeys(
    inputSequence.cancel,
    REQUIRED_CANCEL_SEQUENCE_FIELDS,
    file,
    "observation.inputSequence.cancel",
  );
  requireExact(
    inputSequence,
    expectedInputSequence(),
    file,
    "observation.inputSequence",
  );
}

function validateCommit(commit, file) {
  requireKeys(commit, REQUIRED_COMMIT_FIELDS, file, "observation.commit");
  requireExact(
    commit.preeditUpdates,
    expectedPreeditUpdates(COMMIT_SEQUENCE.expectedPreedit),
    file,
    "observation.commit.preeditUpdates",
  );
  require(
    commit.preeditVisibleBeforeCommit === true &&
      commit.hidePreeditEvents === 1 &&
      commit.preeditHiddenAfterCommit === true &&
      commit.entryTextChanged === true &&
      commit.committedText === COMMIT_SEQUENCE.expectedCommitText,
    `${file}: observation.commit must record a real commit changing entry text`,
  );
  requireExact(
    commit.commitEvents,
    [{ text: COMMIT_SEQUENCE.expectedCommitText, segments: [] }],
    file,
    "observation.commit.commitEvents",
  );
  requireExact(
    commit.entryBeforeCommit,
    EMPTY_ENTRY,
    file,
    "observation.commit.entryBeforeCommit",
  );
  requireExact(
    commit.entryAfterCommit,
    COMMITTED_ENTRY,
    file,
    "observation.commit.entryAfterCommit",
  );
  require(
    commit.preeditAfterCommit === "u00e9",
    `${file}: observation.commit.preeditAfterCommit must be u00e9`,
  );
  requireExact(
    commit.mappedCallbacks,
    COMMIT_MAPPED_CALLBACK_TEMPLATE,
    file,
    "observation.commit.mappedCallbacks",
  );
}

function validateCancel(cancel, file) {
  requireKeys(cancel, REQUIRED_CANCEL_FIELDS, file, "observation.cancel");
  requireExact(
    cancel.preeditUpdates,
    expectedPreeditUpdates(CANCEL_SEQUENCE.expectedPreedit),
    file,
    "observation.cancel.preeditUpdates",
  );
  require(
    cancel.preeditVisibleBeforeCancel === true &&
      cancel.escapeHidePreeditEvents === 1 &&
      cancel.resetHidePreeditEvents === 2 &&
      cancel.hidePreeditEvents === 3 &&
      cancel.noCommitOnCancel === true &&
      cancel.entryTextUnchanged === true &&
      cancel.preeditClearedAfterReset === true,
    `${file}: observation.cancel must record a real non-committing reset cancel`,
  );
  requireExact(
    cancel.commitEvents,
    [],
    file,
    "observation.cancel.commitEvents",
  );
  for (const key of [
    "entryBeforeCancel",
    "entryAfterEscape",
    "entryAfterCancel",
  ]) {
    requireExact(
      cancel[key],
      COMMITTED_ENTRY,
      file,
      `observation.cancel.${key}`,
    );
  }
  require(
    cancel.preeditAfterEscape === "u0041" &&
      cancel.preeditAfterResetImmediate === "" &&
      cancel.preeditAfterResetPump === "",
    `${file}: observation.cancel reset preedit state mismatch`,
  );
  requireExact(
    cancel.mappedCallbacks,
    CANCEL_MAPPED_CALLBACK_TEMPLATE,
    file,
    "observation.cancel.mappedCallbacks",
  );
  requireExact(
    cancel.resetMappedCallbacks,
    RESET_MAPPED_CALLBACK_TEMPLATE,
    file,
    "observation.cancel.resetMappedCallbacks",
  );
}

export function validateObservation(observation, file = "<observation>") {
  requireKeys(
    observation,
    REQUIRED_OBSERVATION_KEYS,
    file,
    "observation",
  );
  require(
    observation.platform === "linux",
    `${file}: observation.platform must be linux`,
  );
  validateSession(observation.session, file);
  validateVersions(observation.versions, file);
  validateEngine(observation.engine, file);
  validateGtkProbe(observation.gtk, file);
  validateShim(observation.shim, file);
  validateKeyDelivery(observation.keyDelivery, file);
  validateInputSequence(observation.inputSequence, file);
  validateCommit(observation.commit, file);
  validateCancel(observation.cancel, file);
  requireKeys(
    observation.entrySnapshots,
    REQUIRED_ENTRY_SNAPSHOT_FIELDS,
    file,
    "observation.entrySnapshots",
  );
  requireExact(
    observation.entrySnapshots,
    expectedEntrySnapshots(),
    file,
    "observation.entrySnapshots",
  );
  return observation;
}

function validateDiagnostics(diagnostics, file, label, passed) {
  requireKeys(
    diagnostics,
    REQUIRED_DIAGNOSTICS_FIELDS,
    file,
    label,
  );
  require(
    Array.isArray(diagnostics.gtkWarnings) &&
      diagnostics.gtkWarnings.every(warning => {
        if (!isRecord(warning)) return false;
        const keys = Object.keys(warning);
        if (
          keys.length !== REQUIRED_WARNING_FIELDS.length ||
          !REQUIRED_WARNING_FIELDS.every(key => keys.includes(key)) ||
          !nonEmpty(warning.tool) ||
          !nonEmpty(warning.level) ||
          !nonEmpty(warning.message)
        ) {
          return false;
        }
        if (!Number.isInteger(warning.occurrences) || warning.occurrences <= 0) {
          return false;
        }
        if (warning.tool === "IBUS" && warning.level !== "WARNING") {
          return false;
        }
        return true;
      }),
    `${file}: ${label}.gtkWarnings is malformed`,
  );
  require(
    Array.isArray(diagnostics.fatalLines) &&
      diagnostics.fatalLines.every(nonEmpty),
    `${file}: ${label}.fatalLines is malformed`,
  );
  require(
    isNonNegativeInteger(diagnostics.lineCount),
    `${file}: ${label}.lineCount must be a non-negative integer`,
  );
  if (passed) {
    require(
      diagnostics.fatalLines.length === 0,
      `${file}: ${label}.fatalLines must be empty for a passed run`,
    );
  }
}

function validateInputCommands(commands, runtime, file, label, strict) {
  if (!Array.isArray(commands)) {
    throw new Error(`${file}: ${label} must be an array`);
  }
  if (strict) {
    requireExact(
      commands,
      expectedInputCommands(runtime.x11WindowId),
      file,
      label,
    );
    return;
  }
  for (const [index, command] of commands.entries()) {
    requireKeys(
      command,
      REQUIRED_INPUT_COMMAND_FIELDS,
      file,
      `${label}[${index}]`,
    );
    require(
      typeof command.phase === "string" &&
        Array.isArray(command.args) &&
        command.args.every(arg => typeof arg === "string") &&
        Number.isInteger(command.exitCode),
      `${file}: ${label}[${index}] is malformed`,
    );
  }
  require(
    commands.length === 0 || commands.length === 13,
    `${file}: ${label} must be empty or contain the full 13-command sequence`,
  );
  if (commands.length === 13) {
    require(
      isPositiveInteger(runtime.x11WindowId),
      `${file}: ${label} requires a positive runtime.x11WindowId`,
    );
    requireExact(
      commands,
      expectedInputCommands(runtime.x11WindowId),
      file,
      label,
    );
  }
}

function validateSessionEvidence(session, runtime, file, label, strict) {
  requireKeys(
    session,
    REQUIRED_RUN_SESSION_FIELDS,
    file,
    `${label}.session`,
  );
  require(
    typeof session.display === "string" && /^:\d+$/.test(session.display),
    `${file}: ${label}.session.display must be an Xvfb display allocation`,
  );
  require(
    isPositiveInteger(session.xvfbPid),
    `${file}: ${label}.session.xvfbPid must be a positive integer`,
  );
  require(
    session.dbusRunSessionLaunched === true,
    `${file}: ${label}.session.dbusRunSessionLaunched must be true`,
  );
  require(
    Array.isArray(session.dbusRunSessionCommand) &&
      session.dbusRunSessionCommand[0] === "dbus-run-session" &&
      session.dbusRunSessionCommand.includes("--") &&
      session.dbusRunSessionCommand.includes("sh") &&
      session.dbusRunSessionCommand.includes("-c") &&
      session.dbusRunSessionCommand.includes("python3") &&
      session.dbusRunSessionCommand.includes(HELPER_PATH) &&
      session.dbusRunSessionCommand.includes("--raw-out") &&
      session.dbusRunSessionCommand.includes("--temp-root") &&
      session.dbusRunSessionCommand.includes("--probe-display") &&
      session.dbusRunSessionCommand.includes(session.display) &&
      session.dbusRunSessionCommand.includes("--native-binary") &&
      session.dbusRunSessionCommand.includes("--native-log"),
    `${file}: ${label}.session must record the dbus-run-session C-shim helper invocation`,
  );
  require(
    nonEmpty(session.dbusSessionAddress) &&
      session.dbusSessionAddress.startsWith("unix:path="),
    `${file}: ${label}.session.dbusSessionAddress must be a private unix bus address`,
  );
  for (const flag of [
    "dbusSessionExited",
    "privateBusSocketRemoved",
    "isolatedEnvironment",
  ]) {
    require(
      session[flag] === true,
      `${file}: ${label}.session.${flag} must be true`,
    );
  }
  require(
    session.helperExitCode === 0 &&
      session.helperSignal === null &&
      session.helperTimedOut === false,
    `${file}: ${label}.session helper must exit 0 without timeout or signal`,
  );

  requireKeys(
    runtime,
    REQUIRED_RUN_RUNTIME_FIELDS,
    file,
    `${label}.runtime`,
  );
  require(
    typeof runtime.ibusAddress === "string" &&
      runtime.ibusAddress.startsWith("unix:path="),
    `${file}: ${label}.runtime.ibusAddress must be the private IBus unix address`,
  );
  require(
    isPositiveInteger(runtime.daemonPid),
    `${file}: ${label}.runtime.daemonPid must be a positive integer`,
  );
  require(
    Array.isArray(runtime.enginePids) &&
      runtime.enginePids.length > 0 &&
      runtime.enginePids.every(isPositiveInteger),
    `${file}: ${label}.runtime.enginePids must record a real engine process`,
  );
  require(
    runtime.engineProcessExe === ENGINE_BINARY,
    `${file}: ${label}.runtime.engineProcessExe must be ${ENGINE_BINARY}`,
  );
  require(
    nonEmpty(runtime.engineSignalSender) &&
      runtime.engineSignalSender.startsWith(":"),
    `${file}: ${label}.runtime.engineSignalSender must record the D-Bus engine sender`,
  );
  require(
    isPositiveInteger(runtime.x11WindowId),
    `${file}: ${label}.runtime.x11WindowId must be a positive integer`,
  );
  for (const key of [
    "helperStartedAt",
    "helperFinishedAt",
    "xvfbStartedAt",
    "xvfbFinishedAt",
  ]) {
    require(
      nonEmpty(runtime[key]) && Number.isFinite(Date.parse(runtime[key])),
      `${file}: ${label}.runtime.${key} must be an ISO timestamp`,
    );
  }
  require(
    isNonNegativeInteger(runtime.helperDurationMs),
    `${file}: ${label}.runtime.helperDurationMs must be a non-negative integer`,
  );
  require(
    nonEmpty(runtime.tempRoot) && runtime.tempRootRemoved === true,
    `${file}: ${label}.runtime must record a removed private temp root`,
  );
  require(
    nonEmpty(runtime.rawHelperReportPath),
    `${file}: ${label}.runtime.rawHelperReportPath is empty`,
  );
  require(
    nonEmpty(runtime.cHelperBinaryPath),
    `${file}: ${label}.runtime.cHelperBinaryPath is empty`,
  );
  require(
    nonEmpty(runtime.nativeRawReportPath),
    `${file}: ${label}.runtime.nativeRawReportPath is empty`,
  );
  require(
    Array.isArray(runtime.logs) &&
      runtime.logs.length >= 2 &&
      runtime.logs.every(nonEmpty),
    `${file}: ${label}.runtime.logs must record session logs`,
  );

  if (!strict) {
    require(
      nonEmpty(runtime.cHelperBinaryPath),
      `${file}: ${label}.runtime.cHelperBinaryPath is empty`,
    );
    require(
      nonEmpty(runtime.rawHelperReportPath),
      `${file}: ${label}.runtime.rawHelperReportPath is empty`,
    );
    require(
      Array.isArray(runtime.logs) &&
        runtime.logs.length >= 2 &&
        runtime.logs.every(nonEmpty),
      `${file}: ${label}.runtime.logs must record session logs`,
    );
  }
}

function validateSkippedSessionEvidence(session, runtime, file, label) {
  requireKeys(
    session,
    REQUIRED_RUN_SESSION_FIELDS,
    file,
    `${label}.session`,
  );
  require(
    typeof session.display === "string" && /^:\d+$/.test(session.display) &&
      isPositiveInteger(session.xvfbPid),
    `${file}: ${label}.session must record the private Xvfb display`,
  );
  require(
    session.dbusRunSessionLaunched === true &&
      Array.isArray(session.dbusRunSessionCommand) &&
      session.dbusRunSessionCommand[0] === "dbus-run-session" &&
      session.dbusRunSessionCommand.includes("--") &&
      session.dbusRunSessionCommand.includes("python3") &&
      session.dbusRunSessionCommand.includes(HELPER_PATH) &&
      session.dbusRunSessionCommand.includes("--probe-display") &&
      session.dbusRunSessionCommand.includes(session.display) &&
      session.dbusRunSessionCommand.includes("--native-binary") &&
      session.dbusRunSessionCommand.includes("--native-log"),
    `${file}: ${label}.session must record the dbus-run-session helper invocation`,
  );
  require(
    nonEmpty(session.dbusSessionAddress) &&
      session.dbusSessionAddress.startsWith("unix:path=") &&
      session.dbusSessionExited === true &&
      session.privateBusSocketRemoved === true &&
      session.isolatedEnvironment === true,
    `${file}: ${label}.session must record a private cleaned DBus session`,
  );
  require(
    session.helperExitCode === 0 &&
      session.helperSignal === null &&
      session.helperTimedOut === false,
    `${file}: ${label}.session helper must exit 0 without timeout or signal`,
  );

  requireKeys(
    runtime,
    REQUIRED_RUN_RUNTIME_FIELDS,
    file,
    `${label}.runtime`,
  );
  require(
    typeof runtime.ibusAddress === "string" &&
      (runtime.ibusAddress.length === 0 ||
        runtime.ibusAddress.startsWith("unix:path=")),
    `${file}: ${label}.runtime.ibusAddress must be empty or a private unix address`,
  );
  require(
    runtime.daemonPid === null || isPositiveInteger(runtime.daemonPid),
    `${file}: ${label}.runtime.daemonPid must be null or a positive integer`,
  );
  require(
    Array.isArray(runtime.enginePids) &&
      runtime.enginePids.every(isPositiveInteger),
    `${file}: ${label}.runtime.enginePids must be an array of positive integers`,
  );
  require(
    typeof runtime.engineProcessExe === "string",
    `${file}: ${label}.runtime.engineProcessExe must be a string`,
  );
  require(
    typeof runtime.engineSignalSender === "string" &&
      (runtime.engineSignalSender.length === 0 ||
        runtime.engineSignalSender.startsWith(":")),
    `${file}: ${label}.runtime.engineSignalSender must be empty or a D-Bus sender`,
  );
  require(
    runtime.x11WindowId === null || isPositiveInteger(runtime.x11WindowId),
    `${file}: ${label}.runtime.x11WindowId must be null or a positive integer`,
  );
  for (const key of [
    "helperStartedAt",
    "helperFinishedAt",
    "xvfbStartedAt",
    "xvfbFinishedAt",
  ]) {
    require(
      nonEmpty(runtime[key]) && Number.isFinite(Date.parse(runtime[key])),
      `${file}: ${label}.runtime.${key} must be an ISO timestamp`,
    );
  }
  require(
    isNonNegativeInteger(runtime.helperDurationMs),
    `${file}: ${label}.runtime.helperDurationMs must be a non-negative integer`,
  );
  require(
    nonEmpty(runtime.tempRoot) && runtime.tempRootRemoved === true,
    `${file}: ${label}.runtime must record a removed private temp root`,
  );
  require(
    nonEmpty(runtime.cHelperBinaryPath) &&
      nonEmpty(runtime.rawHelperReportPath),
    `${file}: ${label}.runtime must record helper binary and raw report paths`,
  );
  require(
    typeof runtime.nativeRawReportPath === "string",
    `${file}: ${label}.runtime.nativeRawReportPath must be a string`,
  );
  require(
    Array.isArray(runtime.logs) &&
      runtime.logs.length >= 2 &&
      runtime.logs.every(nonEmpty),
    `${file}: ${label}.runtime.logs must record session logs`,
  );
}

function validateRunCleanup(cleanup, file, label) {
  requireKeys(
    cleanup,
    REQUIRED_RUN_CLEANUP_FIELDS,
    file,
    `${label}.cleanup`,
  );
  require(
    cleanup.helperExitCode === 0 &&
      cleanup.helperSignal === null &&
      cleanup.helperTimedOut === false,
    `${file}: ${label}.cleanup helper must exit cleanly`,
  );
  for (const flag of [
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
  ]) {
    require(
      cleanup[flag] === true,
      `${file}: ${label}.cleanup.${flag} must be true`,
    );
  }
  require(
    Array.isArray(cleanup.leakedProcesses) &&
      cleanup.leakedProcesses.length === 0,
    `${file}: ${label}.cleanup must not record leaked processes`,
  );
}

function validatePassedRun(run, index, file) {
  const label = `runs[${index}]`;
  requireKeys(run, REQUIRED_RUN_FIELDS, file, label);
  require(
    run.runIndex === index + 1,
    `${file}: ${label}.runIndex must be ${index + 1}`,
  );
  require(
    run.status === "passed" && run.stage === "complete" &&
      run.reason === PASSED_REASON,
    `${file}: ${label} must record a bounded passed composition reason`,
  );
  validateObservation(run.observation, `${file}: ${label}`);
  const computed = observationChecksum(run.observation);
  require(
    run.observationChecksum === computed,
    `${file}: ${label}.observationChecksum does not match normalized observation fields`,
  );
  validateSessionEvidence(run.session, run.runtime, file, label, true);
  validateInputCommands(
    run.inputCommands,
    run.runtime,
    file,
    `${label}.inputCommands`,
    true,
  );
  validateRunCleanup(run.cleanup, file, label);
  validateDiagnostics(run.diagnostics, file, `${label}.diagnostics`, true);
}

function validateSkippedRun(run, index, file) {
  const label = `runs[${index}]`;
  requireKeys(run, REQUIRED_RUN_FIELDS, file, label);
  require(
    run.runIndex === index + 1,
    `${file}: ${label}.runIndex must be ${index + 1}`,
  );
  require(
    run.status === "skipped" &&
      nonEmpty(run.reason) &&
      run.reason.startsWith("SKIP:"),
    `${file}: ${label} must carry an explicit SKIP: reason`,
  );
  require(
    KNOWN_SKIP_STAGES.includes(run.stage),
    `${file}: ${label}.stage must be a known fail-closed stage`,
  );
  require(
    run.observation === null && run.observationChecksum === null,
    `${file}: skipped ${label} must not claim an observation or checksum`,
  );
  validateSkippedSessionEvidence(
    run.session,
    run.runtime,
    file,
    label,
  );
  validateInputCommands(
    run.inputCommands,
    run.runtime,
    file,
    `${label}.inputCommands`,
    false,
  );
  validateRunCleanup(run.cleanup, file, label);
  validateDiagnostics(run.diagnostics, file, `${label}.diagnostics`, false);
  require(
    run.diagnostics.fatalLines.length === 0,
    `${file}: ${label}.diagnostics.fatalLines must be empty for an explicit SKIP run`,
  );
}

function validatePreflight(preflight, file) {
  requireKeys(
    preflight,
    REQUIRED_PREFLIGHT_FIELDS,
    file,
    "preflight",
  );
  require(
    ["passed", "skipped"].includes(preflight.status),
    `${file}: preflight.status must be passed or skipped`,
  );
  require(
    Array.isArray(preflight.stages) &&
      preflight.stages.length === PREFLIGHT_STAGE_IDS.length,
    `${file}: preflight.stages must contain exactly ${PREFLIGHT_STAGE_IDS.length} checks`,
  );
  const seen = new Set();
  for (const [index, check] of preflight.stages.entries()) {
    requireKeys(
      check,
      REQUIRED_PREFLIGHT_CHECK_FIELDS,
      file,
      `preflight.stages[${index}]`,
    );
    require(
      PREFLIGHT_STAGE_IDS.includes(check.stage),
      `${file}: preflight.stages[${index}].stage is invalid`,
    );
    require(
      !seen.has(check.stage),
      `${file}: duplicate preflight stage ${check.stage}`,
    );
    seen.add(check.stage);
    require(
      ["available", "unavailable"].includes(check.status),
      `${file}: preflight.stages[${index}].status is invalid`,
    );
    require(
      nonEmpty(check.detail),
      `${file}: preflight.stages[${index}].detail is empty`,
    );
  }
  for (const stage of PREFLIGHT_STAGE_IDS) {
    require(seen.has(stage), `${file}: preflight missing stage ${stage}`);
  }
  if (preflight.status === "passed") {
    require(
      preflight.stages.every(check => check.status === "available") &&
        preflight.skippedStage === null &&
        preflight.reason === null,
      `${file}: passed preflight must have all stages available`,
    );
  } else {
    require(
      PREFLIGHT_STAGE_IDS.includes(preflight.skippedStage) &&
        preflight.stages.some(
          check =>
            check.stage === preflight.skippedStage &&
            check.status === "unavailable",
        ) &&
        nonEmpty(preflight.reason) &&
        preflight.reason.startsWith("SKIP:"),
      `${file}: skipped preflight must identify an unavailable stage and SKIP: reason`,
    );
  }
}

function validateRepeat(repeat, runs, file, passed) {
  requireKeys(
    repeat,
    REQUIRED_REPEAT_FIELDS,
    file,
    "repeat",
  );
  require(
    repeat.attemptedRuns === runs.length,
    `${file}: repeat.attemptedRuns must equal runs.length`,
  );
  require(
    Number.isInteger(repeat.requestedCount) && repeat.requestedCount > 0,
    `${file}: repeat.requestedCount must be positive`,
  );
  require(
    repeat.passedRuns === runs.filter(run => run.status === "passed").length,
    `${file}: repeat.passedRuns must equal the passed run count`,
  );
  requireExact(
    repeat.comparedFields,
    ["observation", "observationChecksum"],
    file,
    "repeat.comparedFields",
  );
  requireExact(
    repeat.ephemeralFieldsExcluded,
    EPHEMERAL_FIELDS_EXCLUDED,
    file,
    "repeat.ephemeralFieldsExcluded",
  );
  if (passed) {
    require(
      repeat.requestedCount === 2 &&
        repeat.attemptedRuns === 2 &&
        repeat.passedRuns === 2 &&
        repeat.identical === true &&
        repeat.observationFieldsIdentical === true &&
        repeat.checksumIdentical === true,
      `${file}: passed report requires two repeat-identical runs`,
    );
  } else {
    require(
      repeat.passedRuns === 0 &&
        repeat.identical === false &&
        repeat.observationFieldsIdentical === false &&
        repeat.checksumIdentical === false,
      `${file}: skipped report must not claim repeat-identical passed evidence`,
    );
  }
}

function expectedCleanupStages(runs) {
  const stages = new Set();
  for (const run of runs) {
    if (isRecord(run.session) && typeof run.session.display === "string" &&
        /^:\d+$/.test(run.session.display) && isPositiveInteger(run.session.xvfbPid)) {
      stages.add("xvfb");
    }
    if (run.session?.dbusRunSessionLaunched === true) {
      stages.add("dbus-run-session");
    }
    if (isPositiveInteger(run.runtime?.daemonPid)) {
      stages.add("ibus-daemon");
    }
    if (Array.isArray(run.runtime?.enginePids) && run.runtime.enginePids.length > 0) {
      stages.add("ibus-engine-simple");
    }
    if (isPositiveInteger(run.runtime?.x11WindowId)) {
      stages.add("gtk-window");
    }
    if (
      nonEmpty(run.runtime?.cHelperBinaryPath) ||
      nonEmpty(run.runtime?.nativeRawReportPath) ||
      run.observation?.shim?.attachedContextObserved === true
    ) {
      stages.add("shim-bridge");
    }
    if (nonEmpty(run.runtime?.tempRoot)) {
      stages.add("temp-root");
    }
  }
  return [...stages];
}

function sameStringSet(left, right) {
  const leftSet = new Set(left);
  const rightSet = new Set(right);
  return (
    leftSet.size === rightSet.size &&
    [...leftSet].every(value => rightSet.has(value))
  );
}

function validateCleanup(cleanup, runs, file, passed) {
  requireKeys(
    cleanup,
    REQUIRED_REPORT_CLEANUP_FIELDS,
    file,
    "cleanup",
  );
  require(
    cleanup.sessionsAttempted === runs.length,
    `${file}: cleanup.sessionsAttempted must be ${runs.length}`,
  );
  require(
    cleanup.allSessionsCleaned === true,
    `${file}: cleanup.allSessionsCleaned must be true`,
  );
  require(
    Array.isArray(cleanup.leakedProcesses) &&
      cleanup.leakedProcesses.length === 0,
    `${file}: cleanup.leakedProcesses must be empty`,
  );
  require(
    Array.isArray(cleanup.stages) &&
      cleanup.stages.every(nonEmpty) &&
      new Set(cleanup.stages).size === cleanup.stages.length &&
      cleanup.stages.every(stage => REQUIRED_CLEANUP_STAGE_NAMES.includes(stage)),
    `${file}: cleanup.stages must be unique known cleanup stage names`,
  );
  const expectedStages = expectedCleanupStages(runs);
  require(
    sameStringSet(cleanup.stages, expectedStages),
    `${file}: cleanup.stages must match every resource recorded by the runs`,
  );
  if (passed) {
    require(
      REQUIRED_CLEANUP_STAGE_NAMES.every(stage =>
        cleanup.stages.includes(stage),
      ),
      `${file}: cleanup.stages must cover every started resource`,
    );
  } else if (runs.length > 0) {
    require(
      cleanup.stages.length > 0,
      `${file}: attempted skipped sessions must record cleanup stages`,
    );
  } else {
    require(
      cleanup.stages.length === 0,
      `${file}: preflight SKIP report must not claim cleanup stages`,
    );
  }
}

function validateNativeHelperMetadata(
  nativeHelper,
  reportStatus,
  runs,
  file,
) {
  requireKeys(
    nativeHelper,
    REQUIRED_NATIVE_HELPER_FIELDS,
    file,
    "nativeHelper",
  );
  require(
    nativeHelper.kind === NATIVE_HELPER_KIND &&
      nativeHelper.schemaVersion === 1 &&
      nativeHelper.source === NATIVE_HELPER_PATH,
    `${file}: nativeHelper must identify the checked-in native C helper`,
  );
  require(
    ["passed", "skipped", "not-run"].includes(nativeHelper.status),
    `${file}: nativeHelper.status must be passed, skipped, or not-run`,
  );
  require(
    typeof nativeHelper.reportPath === "string" &&
      typeof nativeHelper.logPath === "string",
    `${file}: nativeHelper reportPath/logPath must be strings`,
  );
  const firstRun = runs[0];
  const expectedStatus =
    reportStatus === "passed"
      ? "passed"
      : firstRun &&
          typeof firstRun.runtime?.nativeRawReportPath === "string" &&
          firstRun.runtime.nativeRawReportPath.length > 0
        ? "skipped"
        : "not-run";
  require(
    nativeHelper.status === expectedStatus,
    `${file}: nativeHelper.status must be ${expectedStatus} for this report outcome`,
  );
  if (expectedStatus === "not-run") {
    require(
      nativeHelper.reportPath === "" && nativeHelper.logPath === "",
      `${file}: not-run nativeHelper must have empty reportPath and logPath`,
    );
    return;
  }
  require(
    nonEmpty(nativeHelper.reportPath) &&
      nativeHelper.reportPath.endsWith("native.json") &&
      nonEmpty(nativeHelper.logPath) &&
      nativeHelper.logPath.endsWith("native.log"),
    `${file}: nativeHelper must record native.json and native.log paths`,
  );
  require(
    firstRun &&
      nativeHelper.reportPath === firstRun.runtime.nativeRawReportPath,
    `${file}: nativeHelper.reportPath must match the first run native report`,
  );
  require(
    firstRun &&
      Array.isArray(firstRun.runtime.logs) &&
      firstRun.runtime.logs.includes(nativeHelper.logPath),
    `${file}: nativeHelper.logPath must appear in the first run logs`,
  );
}

export function validateNativeHelperReport(
  native,
  observation,
  inputCommands,
  runRuntime,
  file = "<native-helper>",
) {
  requireKeys(
    native,
    REQUIRED_NATIVE_HELPER_REPORT_FIELDS,
    file,
    "native helper report",
  );
  require(
    native.schemaVersion === 1 &&
      native.kind === NATIVE_HELPER_KIND &&
      native.platform === "linux" &&
      native.status === "passed" &&
      native.stage === "complete" &&
      nonEmpty(native.reason),
    `${file}: native helper report must record a passed complete run`,
  );
  require(
    nonEmpty(native.generatedAt) &&
      Number.isFinite(Date.parse(native.generatedAt)),
    `${file}: native helper generatedAt must be an ISO timestamp`,
  );
  requireKeys(
    native.versions,
    ["gtkRuntime", "glibRuntime"],
    file,
    "native helper versions",
  );
  require(
    native.versions.gtkRuntime === observation.versions.gtkRuntime &&
      native.versions.glibRuntime === observation.versions.glibRuntime,
    `${file}: native helper runtime GTK/GLib versions must match observation`,
  );
  requireExact(native.gtk, observation.gtk, file, "native helper gtk");
  requireExact(native.shim, observation.shim, file, "native helper shim");
  requireExact(
    native.keyDelivery,
    observation.keyDelivery,
    file,
    "native helper keyDelivery",
  );
  require(
    isPositiveInteger(native.runtime?.x11WindowId) &&
      native.runtime.x11WindowId === runRuntime.x11WindowId,
    `${file}: native helper runtime x11WindowId must match the run`,
  );
  requireKeys(native.runtime, ["x11WindowId"], file, "native helper runtime");
  requireExact(
    native.preeditStrings,
    {
      commit: [...COMMIT_SEQUENCE.expectedPreedit],
      cancel: [...CANCEL_SEQUENCE.expectedPreedit],
      afterCommit: "u00e9",
      afterEscape: "u0041",
      afterResetImmediate: "",
      afterResetPump: "",
    },
    file,
    "native helper preeditStrings",
  );
  requireExact(
    native.entrySnapshots,
    expectedEntrySnapshots(),
    file,
    "native helper entrySnapshots",
  );
  requireExact(
    normalizeCommands(native.inputCommands),
    normalizeCommands(inputCommands),
    file,
    "native helper inputCommands",
  );
  requireExact(
    native.inputCommands,
    expectedInputCommands(native.runtime.x11WindowId),
    file,
    "native helper xdotool commands",
  );
  requireKeys(
    native.cleanup,
    ["windowDestroyed", "shimDisposed", "clientWindowCleared", "contextFocusedOut"],
    file,
    "native helper cleanup",
  );
  for (const flag of [
    "windowDestroyed",
    "shimDisposed",
    "clientWindowCleared",
    "contextFocusedOut",
  ]) {
    require(
      native.cleanup[flag] === true,
      `${file}: native helper cleanup.${flag} must be true`,
    );
  }
  return native;
}

export function validateCShimReport(report, file = "<report>") {
  requireKeys(
    report,
    REQUIRED_REPORT_FIELDS,
    file,
    "report",
  );
  require(
    report.schemaVersion === REPORT_SCHEMA_VERSION &&
      report.kind === REPORT_KIND &&
      report.platform === "linux",
    `${file}: report kind/schema/platform mismatch`,
  );
  require(
    ["passed", "skipped", "failed"].includes(report.status),
    `${file}: status must be passed, skipped, or failed`,
  );
  require(
    report.route === ROUTE && report.helper === HELPER_PATH,
    `${file}: report must identify the checked-in C-shim probe route and helper`,
  );
  require(
    nonEmpty(report.command) &&
      report.command.includes(ROUTE) &&
      /--repeat\s*=?\s*2\b/.test(report.command),
    `${file}: report.command must name the probe route and repeat 2`,
  );
  require(
    Number.isInteger(report.repeatCount) && report.repeatCount > 0 &&
      report.repeatCount === 2,
    `${file}: repeatCount must be 2 for this bounded repeat probe`,
  );
  require(
    nonEmpty(report.generatedAt) &&
      Number.isFinite(Date.parse(report.generatedAt)),
    `${file}: generatedAt must be an ISO timestamp`,
  );
  require(
    report.evidenceBoundary === EVIDENCE_BOUNDARY,
    `${file}: evidenceBoundary must be exactly ${EVIDENCE_BOUNDARY}`,
  );
  require(
    report.checksumAlgorithm === CHECKSUM_ALGORITHM &&
      report.checksumScope === CHECKSUM_SCOPE,
    `${file}: checksum algorithm/scope mismatch`,
  );
  require(
    Array.isArray(report.logs) && report.logs.every(nonEmpty),
    `${file}: logs must be an array of non-empty paths`,
  );
  validatePreflight(report.preflight, file);
  require(Array.isArray(report.runs), `${file}: runs must be an array`);
  require(isRecord(report.repeat), `${file}: repeat must be an object`);
  requireKeys(
    report.nativeHelper,
    REQUIRED_NATIVE_HELPER_FIELDS,
    file,
    "nativeHelper",
  );

  if (report.status === "failed") {
    throw new Error(
      `${file}: Linux C-shim IM-context composition probe failed: ${report.reason ?? "no reason"}`,
    );
  }

  if (report.status === "skipped") {
    require(
      nonEmpty(report.reason) &&
        report.reason.startsWith("SKIP:") &&
        !report.reason.includes("timed out"),
      `${file}: skipped report must carry an explicit non-timeout SKIP: reason`,
    );
    require(
      KNOWN_SKIP_STAGES.includes(report.skippedStage),
      `${file}: skipped report must identify a known fail-closed stage`,
    );
    require(
      report.failureStage === null,
      `${file}: skipped report must not record a failureStage`,
    );
    requireKeys(report.claims, Object.keys(ALL_FALSE_CLAIMS), file, "claims");
    requireExact(report.claims, ALL_FALSE_CLAIMS, file, "claims");
    require(
      report.observation === null && report.observationChecksum === null,
      `${file}: skipped report must not carry an observation checksum`,
    );
    require(
      report.runs.every(run => run.status === "skipped"),
      `${file}: skipped report must not contain passed or failed runs`,
    );
    for (const [index, run] of report.runs.entries()) {
      validateSkippedRun(run, index, file);
    }
    validateNativeHelperMetadata(
      report.nativeHelper,
      "skipped",
      report.runs,
      file,
    );
    if (report.preflight.status === "skipped") {
      require(
        report.preflight.skippedStage === report.skippedStage &&
          report.preflight.reason === report.reason,
        `${file}: preflight SKIP stage/reason must match the report`,
      );
      require(
        report.runs.length === 0 &&
          report.logs.length === 0 &&
          report.cleanup.stages.length === 0,
        `${file}: preflight SKIP report must not claim attempted sessions`,
      );
    } else {
      require(
        report.runs.length > 0 &&
          report.runs.every(run => run.stage === report.skippedStage),
        `${file}: runtime SKIP report must match a skipped session stage`,
      );
      require(
        report.reason === report.runs[0].reason,
        `${file}: runtime SKIP reason must match the first skipped run`,
      );
      require(
        report.logs.length >= 2,
        `${file}: runtime SKIP report must record session logs`,
      );
    }
    require(
      report.repeat.requestedCount === report.repeatCount,
      `${file}: repeat.requestedCount must match report.repeatCount`,
    );
    validateRepeat(report.repeat, report.runs, file, false);
    validateCleanup(report.cleanup, report.runs, file, false);
    return report;
  }

  require(
    report.status === "passed",
    `${file}: status must be passed, skipped, or failed`,
  );
  require(
    report.reason === PASSED_REASON &&
      !report.reason.startsWith("SKIP:") &&
      !report.reason.includes("timed out"),
    `${file}: passed report reason must describe bounded observed composition`,
  );
  require(
    report.skippedStage === null && report.failureStage === null,
    `${file}: passed report must not carry skippedStage or failureStage`,
  );
  require(
    report.runs.length === 2,
    `${file}: passed report must contain two repeat runs`,
  );
  for (const [index, run] of report.runs.entries()) {
    validatePassedRun(run, index, file);
  }
  require(
    report.repeat.requestedCount === report.repeatCount,
    `${file}: repeat.requestedCount must match report.repeatCount`,
  );
  validateRepeat(report.repeat, report.runs, file, true);
  require(
    report.preflight.status === "passed",
    `${file}: passed report requires a passed prerequisite preflight`,
  );
  requireKeys(report.claims, Object.keys(PASSED_CLAIMS), file, "claims");
  requireExact(report.claims, PASSED_CLAIMS, file, "claims");
  validateObservation(report.observation, `${file}: observation`);
  require(
    canonicalJson(report.runs[0].observation) ===
      canonicalJson(report.runs[1].observation),
    `${file}: repeat runs must have identical deterministic observations`,
  );
  require(
    report.runs[0].observationChecksum === report.runs[1].observationChecksum,
    `${file}: repeat run checksums must be identical`,
  );
  require(
    canonicalJson(report.observation) ===
      canonicalJson(report.runs[0].observation),
    `${file}: top-level observation must equal the first run observation`,
  );
  const computed = observationChecksum(report.observation);
  require(
    report.observationChecksum === computed &&
      report.runs.every(run => run.observationChecksum === computed),
    `${file}: observationChecksum must match every normalized observation`,
  );
  validateCleanup(report.cleanup, report.runs, file, true);
  require(
    report.logs.length >= 2 &&
      report.runs.every(run =>
        run.diagnostics.gtkWarnings.every(
          warning => warning.tool !== "IBUS" || warning.level === "WARNING",
        ),
      ),
    `${file}: passed report must record logs and honest IBus warnings`,
  );
  validateNativeHelperMetadata(
    report.nativeHelper,
    "passed",
    report.runs,
    file,
  );
  return report;
}

export const validateCShimReportObject = (report, file = "<report>") =>
  validateCShimReport(report, file);

export const validateReportObject = (report, file = "<report>") =>
  validateCShimReport(report, file);

export function validateReportFile(file) {
  const resolved = path.isAbsolute(file)
    ? file
    : path.resolve(process.cwd(), file);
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
  return validateCShimReport(report, file);
}

export function exitCodeForReport(report) {
  return report.status === "failed" ? 1 : 0;
}

function main() {
  const file = process.argv[2];
  if (!file) {
    console.error(
      "usage: node scripts/ime-linux-c-shim/validate-c-shim-report.mjs <report.json>",
    );
    process.exit(2);
  }
  try {
    const report = validateReportFile(file);
    console.log(`Linux C-shim GTK/IBus composition report: ${file}`);
    console.log(`status: ${report.status}`);
    console.log(`boundary: ${report.evidenceBoundary}`);
    if (report.status === "skipped") {
      console.log(`stage: ${report.skippedStage}`);
      console.log(report.reason);
    } else {
      console.log(`checksum: ${report.observationChecksum}`);
      console.log(
        `engine: ${report.observation.engine.activeName} (${report.observation.engine.componentName})`,
      );
      console.log(
        `repeat: ${report.repeat.passedRuns}/${report.repeat.attemptedRuns} identical=${report.repeat.identical}`,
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
