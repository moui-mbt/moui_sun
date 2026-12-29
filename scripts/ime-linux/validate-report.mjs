#!/usr/bin/env node

// Strict fail-closed validator for Linux GTK3 + IBus composition reports.
// A passed report must prove a real IBus engine, a genuine GTK IM-context
// transaction with preedit/commit/cancel observations, two repeat-identical
// deterministic observations, and complete cleanup. Explicit SKIP reports are
// accepted only when they pin the boundary and make no observation claims.
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import {
  ALL_FALSE_CLAIMS,
  CANCEL_SEQUENCE,
  CHECKSUM_ALGORITHM,
  CHECKSUM_SCOPE,
  COMMIT_SEQUENCE,
  ENGINE_BINARY,
  ENGINE_COMPONENT_NAME,
  ENGINE_NAME,
  ENGINE_OBJECT_PREFIX,
  ENGINE_SIGNAL_INTERFACE,
  EPHEMERAL_FIELDS_EXCLUDED,
  EVIDENCE_BOUNDARY,
  EXPECTED_GTK_IM_CONTEXT_EVIDENCE,
  HELPER_PATH,
  KNOWN_SKIP_STAGES,
  PASSED_CLAIMS,
  PREFLIGHT_STAGE_IDS,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  REQUIRED_SESSION_ENVIRONMENT,
  ROUTE,
  WINDOW_TITLE,
  canonicalJson,
  observationChecksum,
} from "./report-schema.mjs";

const EMPTY_ENTRY = { text: "", cursor: 0, selection: null };
const COMMITTED_ENTRY = { text: "é", cursor: 1, selection: null };

const EXPECTED_INPUT_COMMANDS = Object.freeze([
  { phase: "commit-chord", key: "ctrl+shift+u", chord: true },
  { phase: "commit-digit-0", key: "0", chord: false },
  { phase: "commit-digit-0", key: "0", chord: false },
  { phase: "commit-digit-e", key: "e", chord: false },
  { phase: "commit-digit-9", key: "9", chord: false },
  { phase: "commit-space", key: "space", chord: false },
  { phase: "cancel-chord", key: "ctrl+shift+u", chord: true },
  { phase: "cancel-digit-0", key: "0", chord: false },
  { phase: "cancel-digit-0", key: "0", chord: false },
  { phase: "cancel-digit-4", key: "4", chord: false },
  { phase: "cancel-digit-1", key: "1", chord: false },
  { phase: "cancel-escape", key: "Escape", chord: false },
]);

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

function requireSnapshot(value, expected, file, label) {
  requireExact(value, expected, file, label);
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

const EXPECTED_GTK_WARNING = {
  tool: "IBUS",
  level: "WARNING",
  message: "ibus_input_context_post_process_key_event: Type 'h' is not supported.",
};

function validateVersions(versions, file) {
  requireKeys(
    versions,
    ["platform", "ibusCli", "ibusDaemon", "gtk", "glib", "gi", "python"],
    file,
    "observation.versions",
  );
  require(versions.platform === "linux", `${file}: observation.versions.platform must be linux`);
  require(
    nonEmpty(versions.ibusCli) && versions.ibusCli.includes("IBus"),
    `${file}: observation.versions.ibusCli must record the IBus CLI version`,
  );
  require(
    nonEmpty(versions.ibusDaemon) && versions.ibusDaemon.includes("ibus-daemon"),
    `${file}: observation.versions.ibusDaemon must record the ibus-daemon version`,
  );
  require(
    nonEmpty(versions.gtk) && /^3\.\d+(\.\d+)?/.test(versions.gtk),
    `${file}: observation.versions.gtk must record a GTK 3 version`,
  );
  require(nonEmpty(versions.glib), `${file}: observation.versions.glib is empty`);
  require(nonEmpty(versions.gi), `${file}: observation.versions.gi is empty`);
  require(
    nonEmpty(versions.python) && versions.python.startsWith("3."),
    `${file}: observation.versions.python must record a Python 3 version`,
  );
}

function validateSession(session, file) {
  requireKeys(
    session,
    [
      "xvfbDisplayConfigured",
      "privateDbusSessionConfigured",
      "ibusAddressFromIsolatedConfig",
      "isolatedHome",
      "isolatedXdgConfig",
      "isolatedXdgData",
      "isolatedXdgCache",
      "isolatedXdgRuntime",
      ...Object.keys(REQUIRED_SESSION_ENVIRONMENT),
    ],
    file,
    "observation.session",
  );
  for (const flag of [
    "xvfbDisplayConfigured",
    "privateDbusSessionConfigured",
    "ibusAddressFromIsolatedConfig",
    "isolatedHome",
    "isolatedXdgConfig",
    "isolatedXdgData",
    "isolatedXdgCache",
    "isolatedXdgRuntime",
  ]) {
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
    [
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
    ],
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
    nonEmpty(engine.componentDescription),
    `${file}: observation.engine.componentDescription is empty`,
  );
  require(
    nonEmpty(engine.componentVersion),
    `${file}: observation.engine.componentVersion is empty`,
  );
  require(
    nonEmpty(engine.componentFile),
    `${file}: observation.engine.componentFile is empty`,
  );
  require(
    engine.componentExec === engine.engineBinary &&
      engine.engineBinary === ENGINE_BINARY &&
      engine.engineProcessExe === ENGINE_BINARY &&
      engine.componentExec === ENGINE_BINARY,
    `${file}: observation.engine must record the installed ${ENGINE_BINARY} executable`,
  );
  for (const key of ["engineLongName", "engineDescription", "engineLanguage"]) {
    require(
      nonEmpty(engine[key]),
      `${file}: observation.engine.${key} is empty`,
    );
  }
  require(
    nonEmpty(engine.engineLayout),
    `${file}: observation.engine.engineLayout is empty`,
  );
  require(
    engine.engineProcessLaunched === true,
    `${file}: observation.engine.engineProcessLaunched must be true`,
  );
  require(
    engine.engineDbusObjectObserved === true,
    `${file}: observation.engine.engineDbusObjectObserved must be true`,
  );
  require(
    engine.engineSignalInterface === ENGINE_SIGNAL_INTERFACE &&
      engine.engineObjectPrefix === ENGINE_OBJECT_PREFIX,
    `${file}: observation.engine must record the real engine D-Bus interface and object path`,
  );
}

function validateGtk(gtk, file) {
  requireKeys(
    gtk,
    [
      "windowTitle",
      "widget",
      "imModule",
      "imModuleProperty",
      "imModuleFile",
      "windowFocusExitCode",
      "entryFocusGained",
      "x11WindowIdObserved",
      "imContextEvidence",
    ],
    file,
    "observation.gtk",
  );
  require(
    gtk.windowTitle === WINDOW_TITLE,
    `${file}: observation.gtk.windowTitle must be ${WINDOW_TITLE}`,
  );
  require(
    gtk.widget === "Gtk.Entry",
    `${file}: observation.gtk.widget must be Gtk.Entry`,
  );
  require(
    gtk.imModule === "ibus" && gtk.imModuleProperty === "ibus",
    `${file}: observation.gtk must record the ibus IM module property`,
  );
  require(
    nonEmpty(gtk.imModuleFile) && gtk.imModuleFile.endsWith("im-ibus.so"),
    `${file}: observation.gtk.imModuleFile must identify im-ibus.so`,
  );
  require(
    gtk.windowFocusExitCode === 0,
    `${file}: observation.gtk.windowFocusExitCode must be 0`,
  );
  require(
    gtk.entryFocusGained === true && gtk.x11WindowIdObserved === true,
    `${file}: observation.gtk must confirm the focused X11 GTK entry`,
  );
  require(
    gtk.imContextEvidence === EXPECTED_GTK_IM_CONTEXT_EVIDENCE,
    `${file}: observation.gtk.imContextEvidence must pin the GTK IM-context evidence`,
  );
}

function validatePreeditUpdates(updates, expectedTexts, file, label) {
  require(
    Array.isArray(updates),
    `${file}: ${label} must be an array`,
  );
  requireExact(
    updates,
    expectedPreeditUpdates(expectedTexts),
    file,
    label,
  );
}

function validateCommit(commit, file) {
  requireKeys(
    commit,
    [
      "preeditUpdates",
      "preeditVisibleBeforeCommit",
      "commitEvents",
      "hidePreeditEvents",
      "preeditHiddenAfterCommit",
      "entryBeforeCommit",
      "entryAfterCommit",
      "entryTextChanged",
      "committedText",
    ],
    file,
    "observation.commit",
  );
  validatePreeditUpdates(
    commit.preeditUpdates,
    COMMIT_SEQUENCE.expectedPreedit,
    file,
    "observation.commit.preeditUpdates",
  );
  require(
    commit.preeditVisibleBeforeCommit === true,
    `${file}: observation.commit.preeditVisibleBeforeCommit must be true`,
  );
  requireExact(
    commit.commitEvents,
    [
      {
        text: COMMIT_SEQUENCE.expectedCommitText,
        segments: [],
      },
    ],
    file,
    "observation.commit.commitEvents",
  );
  require(
    commit.hidePreeditEvents === 1 && commit.preeditHiddenAfterCommit === true,
    `${file}: observation.commit must record a real preedit hide after commit`,
  );
  requireSnapshot(
    commit.entryBeforeCommit,
    EMPTY_ENTRY,
    file,
    "observation.commit.entryBeforeCommit",
  );
  requireSnapshot(
    commit.entryAfterCommit,
    COMMITTED_ENTRY,
    file,
    "observation.commit.entryAfterCommit",
  );
  require(
    commit.entryTextChanged === true &&
      commit.committedText === COMMIT_SEQUENCE.expectedCommitText,
    `${file}: observation.commit must record the GTK entry text changing to é`,
  );
}

function validateCancel(cancel, file) {
  requireKeys(
    cancel,
    [
      "preeditUpdates",
      "preeditVisibleBeforeCancel",
      "hidePreeditEvents",
      "commitEvents",
      "noCommitOnCancel",
      "entryBeforeCancel",
      "entryAfterCancel",
      "entryTextUnchanged",
      "preeditCleared",
    ],
    file,
    "observation.cancel",
  );
  validatePreeditUpdates(
    cancel.preeditUpdates,
    CANCEL_SEQUENCE.expectedPreedit,
    file,
    "observation.cancel.preeditUpdates",
  );
  require(
    cancel.preeditVisibleBeforeCancel === true &&
      cancel.hidePreeditEvents === 1 &&
      cancel.preeditCleared === true,
    `${file}: observation.cancel must record a real preedit hide/reset`,
  );
  requireExact(
    cancel.commitEvents,
    [],
    file,
    "observation.cancel.commitEvents",
  );
  require(
    cancel.noCommitOnCancel === true,
    `${file}: observation.cancel.noCommitOnCancel must be true`,
  );
  requireSnapshot(
    cancel.entryBeforeCancel,
    COMMITTED_ENTRY,
    file,
    "observation.cancel.entryBeforeCancel",
  );
  requireSnapshot(
    cancel.entryAfterCancel,
    COMMITTED_ENTRY,
    file,
    "observation.cancel.entryAfterCancel",
  );
  require(
    cancel.entryTextUnchanged === true,
    `${file}: observation.cancel.entryTextUnchanged must be true`,
  );
}

function validateInputSequence(inputSequence, file) {
  requireKeys(
    inputSequence,
    ["commit", "cancel"],
    file,
    "observation.inputSequence",
  );
  requireKeys(
    inputSequence.commit,
    [
      "chord",
      "hexDigits",
      "commitKey",
      "expectedPreedit",
      "expectedCommitText",
    ],
    file,
    "observation.inputSequence.commit",
  );
  requireKeys(
    inputSequence.cancel,
    ["chord", "hexDigits", "cancelKey", "expectedPreedit"],
    file,
    "observation.inputSequence.cancel",
  );
  requireExact(
    inputSequence,
    {
      commit: {
        chord: COMMIT_SEQUENCE.chord,
        hexDigits: COMMIT_SEQUENCE.hexDigits,
        commitKey: COMMIT_SEQUENCE.commitKey,
        expectedPreedit: COMMIT_SEQUENCE.expectedPreedit,
        expectedCommitText: COMMIT_SEQUENCE.expectedCommitText,
      },
      cancel: {
        chord: CANCEL_SEQUENCE.chord,
        hexDigits: CANCEL_SEQUENCE.hexDigits,
        cancelKey: CANCEL_SEQUENCE.cancelKey,
        expectedPreedit: CANCEL_SEQUENCE.expectedPreedit,
      },
    },
    file,
    "observation.inputSequence",
  );
}

export function validateObservation(observation, file = "<observation>") {
  requireKeys(
    observation,
    [
      "platform",
      "session",
      "versions",
      "engine",
      "gtk",
      "fixture",
      "inputSequence",
      "commit",
      "cancel",
      "entrySnapshots",
    ],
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
  validateGtk(observation.gtk, file);
  requireSnapshot(
    observation.fixture,
    EMPTY_ENTRY,
    file,
    "observation.fixture",
  );
  validateInputSequence(observation.inputSequence, file);
  validateCommit(observation.commit, file);
  validateCancel(observation.cancel, file);
  requireKeys(
    observation.entrySnapshots,
    [
      "fixture",
      "midCommitPreedit",
      "beforeCommit",
      "afterCommit",
      "midCancelPreedit",
      "beforeCancel",
      "afterCancel",
    ],
    file,
    "observation.entrySnapshots",
  );
  requireExact(
    observation.entrySnapshots,
    {
      fixture: EMPTY_ENTRY,
      midCommitPreedit: EMPTY_ENTRY,
      beforeCommit: EMPTY_ENTRY,
      afterCommit: COMMITTED_ENTRY,
      midCancelPreedit: COMMITTED_ENTRY,
      beforeCancel: COMMITTED_ENTRY,
      afterCancel: COMMITTED_ENTRY,
    },
    file,
    "observation.entrySnapshots",
  );
  return observation;
}

function validateDiagnostics(diagnostics, file, label, passed) {
  requireKeys(
    diagnostics,
    ["gtkWarnings", "fatalLines", "lineCount"],
    file,
    label,
  );
  require(
    Array.isArray(diagnostics.gtkWarnings) &&
      diagnostics.gtkWarnings.every(
        warning =>
          isRecord(warning) &&
          nonEmpty(warning.tool) &&
          nonEmpty(warning.level) &&
          nonEmpty(warning.message) &&
          Number.isInteger(warning.occurrences) &&
          warning.occurrences > 0,
      ),
    `${file}: ${label}.gtkWarnings is malformed`,
  );
  require(
    Array.isArray(diagnostics.fatalLines) &&
      diagnostics.fatalLines.every(nonEmpty),
    `${file}: ${label}.fatalLines is malformed`,
  );
  require(
    Number.isInteger(diagnostics.lineCount) && diagnostics.lineCount >= 0,
    `${file}: ${label}.lineCount must be a non-negative integer`,
  );
  if (passed) {
    require(
      diagnostics.fatalLines.length === 0,
      `${file}: ${label}.fatalLines must be empty for a passed run`,
    );
  }
}

function validateInputCommands(commands, file, label) {
  require(
    Array.isArray(commands) && commands.length === EXPECTED_INPUT_COMMANDS.length,
    `${file}: ${label} must contain exactly ${EXPECTED_INPUT_COMMANDS.length} xdotool commands`,
  );
  for (const [index, command] of commands.entries()) {
    const expected = EXPECTED_INPUT_COMMANDS[index];
    requireKeys(command, ["phase", "args", "exitCode"], file, `${label}[${index}]`);
    require(
      command.phase === expected.phase,
      `${file}: ${label}[${index}].phase must be ${expected.phase}`,
    );
    require(
      Array.isArray(command.args) &&
        command.args.length >= 3 &&
        command.args[0] === "key" &&
        command.args.includes("--delay") &&
        command.args[command.args.length - 1] === expected.key,
      `${file}: ${label}[${index}] must record the real xdotool key invocation for ${expected.key}`,
    );
    if (expected.chord) {
      require(
        command.args.includes("--clearmodifiers"),
        `${file}: ${label}[${index}] chord command must include --clearmodifiers`,
      );
    }
    require(
      command.exitCode === 0,
      `${file}: ${label}[${index}].exitCode must be 0`,
    );
  }
}

function validateSessionEvidence(session, runtime, file, label) {
  requireKeys(
    session,
    [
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
    ],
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
      session.dbusRunSessionCommand.includes("python3") &&
      session.dbusRunSessionCommand.includes(HELPER_PATH),
    `${file}: ${label}.session must record the dbus-run-session helper invocation`,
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
    [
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
    ],
    file,
    `${label}.runtime`,
  );
  require(
    nonEmpty(runtime.ibusAddress) && runtime.ibusAddress.startsWith("unix:path="),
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
    Number.isInteger(runtime.helperDurationMs) && runtime.helperDurationMs >= 0,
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
    Array.isArray(runtime.logs) &&
      runtime.logs.length >= 2 &&
      runtime.logs.every(nonEmpty),
    `${file}: ${label}.runtime.logs must record session logs`,
  );
}

function validateRunCleanup(cleanup, file, label) {
  requireKeys(
    cleanup,
    [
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
    ],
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
    "gtkConnectionClosed",
    "ibusObserverUnsubscribed",
    "tempRootRemoved",
  ]) {
    require(
      cleanup[flag] === true,
      `${file}: ${label}.cleanup.${flag} must be true`,
    );
  }
  require(
    Array.isArray(cleanup.leakedProcesses) && cleanup.leakedProcesses.length === 0,
    `${file}: ${label}.cleanup must not record leaked processes`,
  );
}

function validateCleanup(cleanup, expectedSessions, file) {
  requireKeys(
    cleanup,
    ["sessionsAttempted", "allSessionsCleaned", "leakedProcesses", "stages"],
    file,
    "cleanup",
  );
  require(
    cleanup.sessionsAttempted === expectedSessions,
    `${file}: cleanup.sessionsAttempted must be ${expectedSessions}`,
  );
  require(
    cleanup.allSessionsCleaned === true,
    `${file}: cleanup.allSessionsCleaned must be true`,
  );
  require(
    Array.isArray(cleanup.leakedProcesses) && cleanup.leakedProcesses.length === 0,
    `${file}: cleanup.leakedProcesses must be empty`,
  );
  require(
    Array.isArray(cleanup.stages) && cleanup.stages.every(nonEmpty),
    `${file}: cleanup.stages must be an array of stage names`,
  );
}

function validatePassedRun(run, index, file) {
  const label = `runs[${index}]`;
  requireKeys(
    run,
    [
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
    ],
    file,
    label,
  );
  require(
    run.runIndex === index + 1,
    `${file}: ${label}.runIndex must be ${index + 1}`,
  );
  require(
    run.status === "passed",
    `${file}: ${label}.status must be passed`,
  );
  require(nonEmpty(run.reason), `${file}: ${label}.reason is empty`);
  require(
    run.stage === "complete",
    `${file}: ${label}.stage must be complete`,
  );
  validateObservation(run.observation, `${file}: ${label}`);
  const computed = observationChecksum(run.observation);
  require(
    run.observationChecksum === computed,
    `${file}: ${label}.observationChecksum does not match normalized observation fields`,
  );
  validateSessionEvidence(run.session, run.runtime, file, label);
  validateInputCommands(run.inputCommands, file, `${label}.inputCommands`);
  validateRunCleanup(run.cleanup, file, label);
  validateDiagnostics(run.diagnostics, file, `${label}.diagnostics`, true);
}

function validateSkippedRun(run, index, file) {
  const label = `runs[${index}]`;
  requireKeys(
    run,
    [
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
    ],
    file,
    label,
  );
  require(
    run.runIndex === index + 1,
    `${file}: ${label}.runIndex must be ${index + 1}`,
  );
  require(run.status === "skipped", `${file}: ${label}.status must be skipped`);
  require(
    nonEmpty(run.reason) && run.reason.startsWith("SKIP:"),
    `${file}: ${label}.reason must carry an explicit SKIP: reason`,
  );
  require(
    KNOWN_SKIP_STAGES.includes(run.stage),
    `${file}: ${label}.stage must be a known fail-closed stage`,
  );
  require(
    run.observation === null && run.observationChecksum === null,
    `${file}: skipped ${label} must not claim an observation or checksum`,
  );
  require(
    isRecord(run.session),
    `${file}: skipped ${label} must record session details`,
  );
  require(
    isRecord(run.runtime),
    `${file}: skipped ${label} must record runtime details`,
  );
  require(
    Array.isArray(run.inputCommands),
    `${file}: skipped ${label}.inputCommands must be an array`,
  );
  require(
    isRecord(run.cleanup),
    `${file}: skipped ${label}.cleanup must be an object`,
  );
  require(
    run.cleanup.leakedProcesses?.length === 0,
    `${file}: skipped ${label}.cleanup must record no leaked processes`,
  );
  validateDiagnostics(run.diagnostics, file, `${label}.diagnostics`, false);
}

function validatePreflight(preflight, file) {
  requireKeys(
    preflight,
    ["status", "stages", "skippedStage", "reason"],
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
      ["stage", "status", "detail"],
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
    [
      "requestedCount",
      "attemptedRuns",
      "passedRuns",
      "identical",
      "observationFieldsIdentical",
      "checksumIdentical",
      "comparedFields",
      "ephemeralFieldsExcluded",
    ],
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
  require(
    Array.isArray(repeat.ephemeralFieldsExcluded) &&
      EPHEMERAL_FIELDS_EXCLUDED.every(field =>
        repeat.ephemeralFieldsExcluded.includes(field),
      ),
    `${file}: repeat.ephemeralFieldsExcluded must list every ephemeral field`,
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

export function validateIbusCompositionReport(report, file = "<report>") {
  requireKeys(
    report,
    [
      "schemaVersion",
      "kind",
      "platform",
      "status",
      "reason",
      "route",
      "helper",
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
    ],
    file,
    "report",
  );
  require(
    report.schemaVersion === REPORT_SCHEMA_VERSION,
    `${file}: schemaVersion must be ${REPORT_SCHEMA_VERSION}`,
  );
  require(
    report.kind === REPORT_KIND,
    `${file}: unexpected kind ${report.kind}`,
  );
  require(report.platform === "linux", `${file}: platform must be linux`);
  require(
    ["passed", "skipped", "failed"].includes(report.status),
    `${file}: status must be passed, skipped, or failed`,
  );
  require(
    report.route === ROUTE && report.helper === HELPER_PATH,
    `${file}: report must identify the checked-in probe route and helper`,
  );
  require(
    nonEmpty(report.command) && report.command.includes(ROUTE),
    `${file}: report.command must name the probe route`,
  );
  require(
    Number.isInteger(report.repeatCount) && report.repeatCount > 0,
    `${file}: repeatCount must be a positive integer`,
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
    report.checksumAlgorithm === CHECKSUM_ALGORITHM,
    `${file}: checksumAlgorithm must be sha256`,
  );
  require(
    report.checksumScope === CHECKSUM_SCOPE,
    `${file}: checksumScope must be ${CHECKSUM_SCOPE}`,
  );
  require(
    Array.isArray(report.logs) && report.logs.every(nonEmpty),
    `${file}: logs must be an array of non-empty paths`,
  );
  validatePreflight(report.preflight, file);
  require(Array.isArray(report.runs), `${file}: runs must be an array`);
  require(
    isRecord(report.repeat),
    `${file}: repeat must be an object`,
  );

  if (report.status === "failed") {
    throw new Error(`${file}: Linux GTK/IBus composition probe failed: ${report.reason ?? "no reason"}`);
  }

  if (report.status === "skipped") {
    require(
      nonEmpty(report.reason) && report.reason.startsWith("SKIP:"),
      `${file}: skipped report must carry an explicit SKIP: reason`,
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
    if (report.preflight.status === "skipped") {
      require(
        report.preflight.skippedStage === report.skippedStage,
        `${file}: skippedStage must match the unavailable preflight stage`,
      );
      require(
        report.preflight.reason === report.reason,
        `${file}: skipped report reason must match preflight reason`,
      );
      require(
        report.runs.length === 0,
        `${file}: preflight SKIP report must not claim attempted sessions`,
      );
    } else {
      require(
        report.runs.length > 0 &&
          report.runs.every(run => run.stage === report.skippedStage),
        `${file}: runtime SKIP report must match a skipped session stage`,
      );
      const first = report.runs[0];
      require(
        first.stage === report.skippedStage &&
          report.reason === first.reason,
        `${file}: runtime skippedStage and reason must match the first skipped run`,
      );
    }
    validateRepeat(report.repeat, report.runs, file, false);
    validateCleanup(report.cleanup, report.runs.length, file);
    if (report.runs.length > 0) {
      require(
        report.cleanup.stages.length > 0,
        `${file}: attempted skipped sessions must record cleanup stages`,
      );
    }
    return report;
  }

  require(
    report.status === "passed",
    `${file}: status must be passed, skipped, or failed`,
  );
  require(
    nonEmpty(report.reason) &&
      !report.reason.startsWith("SKIP:") &&
      !report.reason.includes("timed out"),
    `${file}: passed report reason must describe bounded observed composition`,
  );
  require(
    report.skippedStage === null && report.failureStage === null,
    `${file}: passed report must not carry skippedStage or failureStage`,
  );
  require(
    report.repeatCount === 2,
    `${file}: passed report must request two repeat sessions`,
  );
  require(
    report.runs.length === 2,
    `${file}: passed report must contain two repeat runs`,
  );
  for (const [index, run] of report.runs.entries()) {
    validatePassedRun(run, index, file);
  }
  validateRepeat(report.repeat, report.runs, file, true);
  require(
    report.preflight.status === "passed",
    `${file}: passed report requires a passed prerequisite preflight`,
  );
  requireKeys(report.claims, Object.keys(PASSED_CLAIMS), file, "claims");
  requireExact(report.claims, PASSED_CLAIMS, file, "claims");
  validateObservation(report.observation, `${file}: observation`);
  require(
    reportsObservationsEqual(report.runs),
    `${file}: repeat runs must have identical deterministic observations`,
  );
  require(
    report.runs[0].observationChecksum === report.runs[1].observationChecksum,
    `${file}: repeat run checksums must be identical`,
  );
  require(
    canonicalJson(report.observation) === canonicalJson(report.runs[0].observation),
    `${file}: top-level observation must equal the first run observation`,
  );
  const computed = observationChecksum(report.observation);
  require(
    report.observationChecksum === computed &&
      report.runs.every(run => run.observationChecksum === computed),
    `${file}: observationChecksum must match every normalized observation`,
  );
  validateCleanup(report.cleanup, report.runs.length, file);
  const requiredCleanupStages = [
    "xvfb",
    "ibus-daemon",
    "ibus-engine-simple",
    "gtk-window",
    "dbus-run-session",
    "temp-root",
  ];
  require(
    requiredCleanupStages.every(stage =>
      report.cleanup.stages.includes(stage),
    ),
    `${file}: cleanup.stages must cover every started resource`,
  );
  require(
    report.logs.length >= 2,
    `${file}: passed report must record logs for both sessions`,
  );
  require(
    report.runs.every(
      run =>
        run.diagnostics.gtkWarnings.every(
          warning =>
            warning.tool !== "IBUS" ||
            warning.message !== EXPECTED_GTK_WARNING.message ||
            warning.level === EXPECTED_GTK_WARNING.level,
        ),
    ),
    `${file}: IBus context warnings must be recorded honestly`,
  );
  return report;
}

function reportsObservationsEqual(runs) {
  return canonicalJson(runs[0].observation) === canonicalJson(runs[1].observation);
}

export function validateReportObject(report, file = "<report>") {
  return validateIbusCompositionReport(report, file);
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

export function exitCodeForReport(report) {
  return report.status === "failed" ? 1 : 0;
}

function main() {
  const file = process.argv[2];
  if (!file) {
    console.error(
      "usage: node scripts/ime-linux/validate-report.mjs <report.json>",
    );
    process.exit(2);
  }
  try {
    const report = validateReportFile(file);
    console.log(`Linux GTK/IBus composition report: ${file}`);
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
      console.log(`repeats: ${report.repeat.passedRuns}/${report.repeat.attemptedRuns} identical`);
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
