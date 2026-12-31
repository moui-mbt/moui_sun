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
  NATIVE_HELPER_KIND,
  NATIVE_HELPER_PATH,
  PASSED_CLAIMS,
  PASSED_REASON,
  PREFLIGHT_STAGE_IDS,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  REQUIRED_SESSION_ENVIRONMENT,
  REQUIRED_SESSION_FLAGS,
  RESET_MAPPED_CALLBACK_TEMPLATE,
  RESET_METHOD,
  RESET_REASON,
  ROUTE,
  SHIM_SOURCE,
  STATE_HOOK,
  WINDOW_TITLE,
  observationChecksum,
} from "../../scripts/ime-linux-c-shim/report-schema.mjs";
import {
  cleanupStagesForRun,
  normalizeInputCommands,
} from "../../scripts/ime-linux-c-shim/c-shim-probe.mjs";

const clone = value => structuredClone(value);

const EMPTY_ENTRY = { ...EMPTY_ENTRY_SNAPSHOT };
const COMMITTED_ENTRY = { ...COMMITTED_ENTRY_SNAPSHOT };

function preeditUpdates(texts) {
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

function makeSession() {
  const session = {};
  for (const flag of REQUIRED_SESSION_FLAGS) {
    session[flag] = true;
  }
  for (const [key, value] of Object.entries(REQUIRED_SESSION_ENVIRONMENT)) {
    session[key] = value;
  }
  return session;
}

function makeInputSequence() {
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

export function makeObservation() {
  return {
    platform: "linux",
    session: makeSession(),
    versions: {
      platform: "linux",
      cCompiler: "cc (Ubuntu 13.3.0-6ubuntu2~24.04.1) 13.3.0",
      gtkRuntime: "3.24.41",
      glibRuntime: "2.80.0",
      pkgConfigGtk: "3.24.41",
      pkgConfigGLib: "2.80.0",
      pkgConfigGio: "2.80.0",
      ibusCli: "IBus 1.5.29-rc2",
      ibusDaemon: "ibus-daemon - Version 1.5.29-rc2",
      gi: "3.48.2",
      python: "3.12.3",
    },
    engine: {
      requestedName: ENGINE_NAME,
      activeName: ENGINE_NAME,
      engineListObserved: true,
      componentName: ENGINE_COMPONENT_NAME,
      componentDescription: "A table based simple engine",
      componentVersion: "1.5.29-rc2.20231109",
      componentFile: ENGINE_COMPONENT_PATH,
      componentExec: ENGINE_BINARY,
      engineBinary: ENGINE_BINARY,
      engineLongName: "English (US)",
      engineDescription: "English (US)",
      engineLayout: "us",
      engineLanguage: "en",
      engineProcessLaunched: true,
      engineProcessExe: ENGINE_BINARY,
      engineDbusObjectObserved: true,
      engineSignalInterface: ENGINE_SIGNAL_INTERFACE,
      engineObjectPrefix: ENGINE_OBJECT_PREFIX,
    },
    gtk: {
      windowTitle: WINDOW_TITLE,
      widget: "Gtk.Entry",
      imModuleEnv: "ibus",
      gdkBackend: "x11",
      imModuleProperty: "ibus",
      imModuleFile:
        "/usr/lib/x86_64-linux-gnu/gtk-3.0/3.0.0/immodules/im-ibus.so",
      windowX11IdObserved: true,
      windowGeometryObserved: true,
      windowGeometry: { ...EXPECTED_WINDOW_GEOMETRY },
      windowMapped: true,
      windowFocusExitCode: 0,
      shimContextFocusIn: true,
      entryCanFocus: false,
      entryFocus: false,
      captureWidget: "GtkDrawingArea",
      captureCanFocus: true,
      captureFocus: true,
      imContextEvidence: EXPECTED_IM_CONTEXT_EVIDENCE,
    },
    shim: {
      source: SHIM_SOURCE,
      contextHook: CONTEXT_HOOK,
      stateHook: STATE_HOOK,
      resetMethod: RESET_METHOD,
      handleReturned: 1,
      attachedContextObserved: true,
      attachedContextDistinctFromFreshContext: true,
      clientWindowSet: true,
      contextFocusedIn: true,
      initialState: {
        status: 0,
        eventKind: 0,
        eventKindName: "unknown",
        reason: INITIAL_REASON,
      },
      commitState: {
        status: 0,
        eventKind: 3,
        eventKindName: "commit",
        reason: GENERIC_CALLBACK_REASON,
      },
      cancelAfterEscapeState: {
        status: 0,
        eventKind: 2,
        eventKindName: "update",
        reason: GENERIC_CALLBACK_REASON,
      },
      resetReturnStatus: 0,
      resetReturnOutput: "cancel",
      resetImmediateState: {
        status: 0,
        eventKind: 4,
        eventKindName: "cancel",
        reason: RESET_REASON,
      },
      resetPostPumpState: {
        status: 0,
        eventKind: 4,
        eventKindName: "cancel",
        reason: RESET_REASON,
      },
      commitMappedCallbacks: clone(COMMIT_MAPPED_CALLBACK_TEMPLATE),
      cancelMappedCallbacks: clone(CANCEL_MAPPED_CALLBACK_TEMPLATE),
      resetMappedCallbacks: clone(RESET_MAPPED_CALLBACK_TEMPLATE),
      preeditEndEvents: 1,
      detachedContextNull: true,
      detachedStateReturn: 2,
      detachedReasonReturn: 2,
      detachedReason: DETACHED_REASON,
      invalidHandleContextNull: true,
      invalidHandleStateReturn: 2,
      disposed: true,
      mappingEvidence: EXPECTED_SHIM_MAPPING_EVIDENCE,
      initialReason: INITIAL_REASON,
      genericCallbackReason: GENERIC_CALLBACK_REASON,
      resetReason: RESET_REASON,
      unphasedCallbacks: 0,
    },
    keyDelivery: {
      driver: "xdotool",
      eventSource: EXPECTED_KEY_DELIVERY_EVENT_SOURCE,
      windowFocusExitCode: 0,
      widgetKeyPressEvents: 4,
      widgetKeyReleaseEvents: 12,
      directFilterCalls: 16,
      directFilterHandled: 0,
      observedPressKeyvals: ["Control_L", "Shift_L", "Control_L", "Shift_L"],
      observedReleaseKeyvals: [
        "u",
        "0",
        "0",
        "e",
        "9",
        "space",
        "u",
        "0",
        "0",
        "4",
        "1",
        "Escape",
      ],
      allXdotoolCommandsExitedZero: true,
    },
    inputSequence: makeInputSequence(),
    commit: {
      preeditUpdates: preeditUpdates(COMMIT_SEQUENCE.expectedPreedit),
      preeditVisibleBeforeCommit: true,
      commitEvents: [{ text: COMMIT_SEQUENCE.expectedCommitText, segments: [] }],
      hidePreeditEvents: 1,
      preeditHiddenAfterCommit: true,
      entryBeforeCommit: { ...EMPTY_ENTRY },
      entryAfterCommit: { ...COMMITTED_ENTRY },
      entryTextChanged: true,
      committedText: COMMIT_SEQUENCE.expectedCommitText,
      preeditAfterCommit: "u00e9",
      mappedCallbacks: clone(COMMIT_MAPPED_CALLBACK_TEMPLATE),
    },
    cancel: {
      preeditUpdates: preeditUpdates(CANCEL_SEQUENCE.expectedPreedit),
      preeditVisibleBeforeCancel: true,
      escapeHidePreeditEvents: 1,
      resetHidePreeditEvents: 2,
      hidePreeditEvents: 3,
      commitEvents: [],
      noCommitOnCancel: true,
      entryBeforeCancel: { ...COMMITTED_ENTRY },
      entryAfterEscape: { ...COMMITTED_ENTRY },
      entryAfterCancel: { ...COMMITTED_ENTRY },
      entryTextUnchanged: true,
      preeditAfterEscape: "u0041",
      preeditAfterResetImmediate: "",
      preeditAfterResetPump: "",
      preeditClearedAfterReset: true,
      mappedCallbacks: clone(CANCEL_MAPPED_CALLBACK_TEMPLATE),
      resetMappedCallbacks: clone(RESET_MAPPED_CALLBACK_TEMPLATE),
    },
    entrySnapshots: {
      fixture: { ...EMPTY_ENTRY },
      midCommitPreedit: { ...EMPTY_ENTRY },
      beforeCommit: { ...EMPTY_ENTRY },
      afterCommit: { ...COMMITTED_ENTRY },
      midCancelPreedit: { ...COMMITTED_ENTRY },
      beforeCancel: { ...COMMITTED_ENTRY },
      afterEscape: { ...COMMITTED_ENTRY },
      afterCancel: { ...COMMITTED_ENTRY },
    },
  };
}

export function makePreflight({ skippedStage = null, detail = null } = {}) {
  const stages = PREFLIGHT_STAGE_IDS.map(stage => ({
    stage,
    status: skippedStage === stage ? "unavailable" : "available",
    detail:
      skippedStage === stage
        ? detail ?? `${stage} unavailable in fixture`
        : `${stage} available in fixture`,
  }));
  if (skippedStage === null) {
    return {
      status: "passed",
      stages,
      skippedStage: null,
      reason: null,
    };
  }
  const missing = stages.find(stage => stage.stage === skippedStage);
  return {
    status: "skipped",
    stages,
    skippedStage,
    reason: `SKIP: ${skippedStage} unavailable: ${missing.detail}`,
  };
}

export function makeInputCommands(x11WindowId = 2097155) {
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

const ADDRESS_FILE_SCRIPT =
  'printf "%s\\n" "$DBUS_SESSION_BUS_ADDRESS" > "$1"; shift; exec "$@"';

export function makeSessionEvidence({
  display = ":175",
  xvfbPid = 910101,
  tempRoot = "/tmp/cshim-gtk-ibus-fixture-1",
  runDir = "run-1-fixture",
  nativeBinaryPath = "artifacts/ime-linux-c-shim/build/c-shim-probe",
} = {}) {
  return {
    display,
    xvfbPid,
    dbusRunSessionLaunched: true,
    dbusRunSessionCommand: [
      "dbus-run-session",
      "--",
      "sh",
      "-c",
      ADDRESS_FILE_SCRIPT,
      "sh",
      `artifacts/ime-linux-c-shim/${runDir}/dbus-session-address.txt`,
      "python3",
      HELPER_PATH,
      "--raw-out",
      `artifacts/ime-linux-c-shim/${runDir}/raw-helper.json`,
      "--temp-root",
      tempRoot,
      "--probe-display",
      display,
      "--native-binary",
      nativeBinaryPath,
      "--native-log",
      `artifacts/ime-linux-c-shim/${runDir}/native.log`,
    ],
    dbusSessionAddress: `unix:path=/tmp/dbus-fixture-${display.slice(1)}`,
    dbusSessionExited: true,
    privateBusSocketRemoved: true,
    isolatedEnvironment: true,
    helperExitCode: 0,
    helperSignal: null,
    helperTimedOut: false,
  };
}

export function makeRuntimeEvidence({
  display = ":175",
  daemonPid = 910102,
  enginePid = 910103,
  tempRoot = "/tmp/cshim-gtk-ibus-fixture-1",
  runDir = "run-1-fixture",
  x11WindowId = 2097155,
  nativeRawReportPath = `artifacts/ime-linux-c-shim/${runDir}/native.json`,
  logs = [
    `artifacts/ime-linux-c-shim/${runDir}/helper.log`,
    `artifacts/ime-linux-c-shim/${runDir}/xvfb.log`,
    `artifacts/ime-linux-c-shim/${runDir}/native.log`,
  ],
} = {}) {
  return {
    ibusAddress: `unix:path=${tempRoot}/cache/ibus/dbus-fixture`,
    daemonPid,
    enginePids: [enginePid],
    engineProcessExe: ENGINE_BINARY,
    engineSignalSender: ":1.4",
    x11WindowId,
    cHelperBinaryPath: "artifacts/ime-linux-c-shim/build/c-shim-probe",
    helperStartedAt: "2026-12-30T06:28:12.108Z",
    helperFinishedAt: "2026-12-30T06:28:19.559Z",
    helperDurationMs: 7451,
    xvfbStartedAt: "2026-12-30T06:28:12.108Z",
    xvfbFinishedAt: "2026-12-30T06:28:19.569Z",
    tempRoot,
    tempRootRemoved: true,
    rawHelperReportPath: `artifacts/ime-linux-c-shim/${runDir}/raw-helper.json`,
    nativeRawReportPath,
    logs,
  };
}

export function makeCleanup() {
  return {
    helperExitCode: 0,
    helperSignal: null,
    helperTimedOut: false,
    xvfbStopped: true,
    displaySocketRemoved: true,
    dbusSessionExited: true,
    privateBusSocketRemoved: true,
    daemonStopped: true,
    engineStopped: true,
    windowDestroyed: true,
    shimDisposed: true,
    clientWindowCleared: true,
    contextFocusedOut: true,
    ibusObserverUnsubscribed: true,
    ibusObserverConnectionClosed: true,
    tempRootRemoved: true,
    leakedProcesses: [],
  };
}

export function makeDiagnostics() {
  return {
    gtkWarnings: [
      {
        tool: "IBUS",
        level: "WARNING",
        message:
          "ibus_input_context_post_process_key_event: Type 'h' is not supported.",
        occurrences: 2,
      },
    ],
    fatalLines: [],
    lineCount: 39,
  };
}

export function makeNativeHelperReport({
  observation = makeObservation(),
  inputCommands = makeInputCommands(),
  x11WindowId = 2097155,
  generatedAt = "2026-12-30T06:28:19.071Z",
} = {}) {
  return {
    schemaVersion: 1,
    kind: NATIVE_HELPER_KIND,
    platform: "linux",
    status: "passed",
    stage: "complete",
    reason:
      "Sun Linux C shim GtkIMContext drove IBus simple-engine preedit, commit, reset-cancel, and detached-handle checks under private Xvfb",
    generatedAt,
    versions: {
      gtkRuntime: observation.versions.gtkRuntime,
      glibRuntime: observation.versions.glibRuntime,
    },
    gtk: clone(observation.gtk),
    shim: clone(observation.shim),
    keyDelivery: clone(observation.keyDelivery),
    inputCommands: clone(inputCommands),
    preeditStrings: {
      commit: [...COMMIT_SEQUENCE.expectedPreedit],
      cancel: [...CANCEL_SEQUENCE.expectedPreedit],
      afterCommit: "u00e9",
      afterEscape: "u0041",
      afterResetImmediate: "",
      afterResetPump: "",
    },
    entrySnapshots: clone(observation.entrySnapshots),
    cleanup: {
      windowDestroyed: true,
      shimDisposed: true,
      clientWindowCleared: true,
      contextFocusedOut: true,
    },
    runtime: { x11WindowId },
  };
}

export function makeNativeHelperMetadata(run) {
  const nativeLogPath =
    run.runtime.logs.find(log => log.endsWith("native.log")) ?? "";
  return {
    kind: NATIVE_HELPER_KIND,
    schemaVersion: 1,
    source: NATIVE_HELPER_PATH,
    status: run.status === "passed" ? "passed" : "skipped",
    reportPath: run.runtime.nativeRawReportPath,
    logPath: nativeLogPath,
  };
}

export function makePassedRun({
  runIndex = 1,
  observation = makeObservation(),
  display = runIndex === 2 ? ":176" : ":175",
  xvfbPid = runIndex === 2 ? 920101 : 910101,
  daemonPid = runIndex === 2 ? 920102 : 910102,
  enginePid = runIndex === 2 ? 920103 : 910103,
  tempRoot = `/tmp/cshim-gtk-ibus-fixture-${runIndex}`,
  runDir = `run-${runIndex}-fixture`,
  x11WindowId = 2097155,
} = {}) {
  const runtime = makeRuntimeEvidence({
    display,
    daemonPid,
    enginePid,
    tempRoot,
    runDir,
    x11WindowId,
  });
  return {
    runIndex,
    status: "passed",
    reason: PASSED_REASON,
    stage: "complete",
    observation: clone(observation),
    observationChecksum: observationChecksum(observation),
    session: makeSessionEvidence({ display, xvfbPid, tempRoot, runDir }),
    runtime,
    inputCommands: clone(makeInputCommands(x11WindowId)),
    cleanup: makeCleanup(),
    diagnostics: makeDiagnostics(),
  };
}

const repeatMetadata = ({
  requestedCount = 2,
  attemptedRuns = 2,
  passedRuns = 2,
  identical = true,
  observationFieldsIdentical = true,
  checksumIdentical = true,
} = {}) => ({
  requestedCount,
  attemptedRuns,
  passedRuns,
  identical,
  observationFieldsIdentical,
  checksumIdentical,
  comparedFields: ["observation", "observationChecksum"],
  ephemeralFieldsExcluded: [...EPHEMERAL_FIELDS_EXCLUDED],
});

export function makePassedReport({
  runs = [makePassedRun({ runIndex: 1 }), makePassedRun({ runIndex: 2 })],
  generatedAt = "2026-12-30T06:28:09.797Z",
  repeatCount = 2,
  command = `node ${ROUTE} --repeat 2`,
} = {}) {
  const observation = clone(runs[0]?.observation ?? makeObservation());
  const checksum = observationChecksum(observation);
  const cleanupStages = [
    ...new Set(runs.flatMap(run => cleanupStagesForRun(run))),
  ];
  const logs = runs.flatMap(run => run.runtime.logs);
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform: "linux",
    status: "passed",
    reason: PASSED_REASON,
    route: ROUTE,
    helper: HELPER_PATH,
    nativeHelper: makeNativeHelperMetadata(runs[0]),
    command,
    repeatCount,
    generatedAt,
    evidenceBoundary: EVIDENCE_BOUNDARY,
    observation,
    observationChecksum: checksum,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksumScope: CHECKSUM_SCOPE,
    preflight: makePreflight(),
    runs,
    repeat: repeatMetadata(),
    claims: { ...PASSED_CLAIMS },
    cleanup: {
      sessionsAttempted: runs.length,
      allSessionsCleaned: true,
      leakedProcesses: [],
      stages: cleanupStages,
    },
    logs,
    skippedStage: null,
    failureStage: null,
  };
}

export function makeSkippedRun({
  runIndex = 1,
  stage = "gtk-init",
  reason = `SKIP: ${stage} unavailable in fixture`,
  display = ":175",
  x11WindowId = 2097155,
  withNativeReport = false,
  tempRoot = `/tmp/cshim-gtk-ibus-fixture-${runIndex}`,
  runDir = `run-${runIndex}-fixture`,
} = {}) {
  const runtime = makeRuntimeEvidence({
    display,
    tempRoot,
    runDir,
    x11WindowId,
    nativeRawReportPath: withNativeReport
      ? `artifacts/ime-linux-c-shim/${runDir}/native.json`
      : "",
  });
  return {
    runIndex,
    status: "skipped",
    reason,
    stage,
    observation: null,
    observationChecksum: null,
    session: makeSessionEvidence({
      display,
      xvfbPid: 910101,
      tempRoot,
      runDir,
    }),
    runtime,
    inputCommands: [],
    cleanup: makeCleanup(),
    diagnostics: { gtkWarnings: [], fatalLines: [], lineCount: 2 },
  };
}

const notRunNativeHelper = () => ({
  kind: NATIVE_HELPER_KIND,
  schemaVersion: 1,
  source: NATIVE_HELPER_PATH,
  status: "not-run",
  reportPath: "",
  logPath: "",
});

export function makePreflightSkipReport({
  skippedStage = "c-gtk-dev",
  detail = "GTK3/GLib/Gio pkg-config development files unavailable in fixture",
  generatedAt = "2026-12-30T06:28:09.797Z",
} = {}) {
  const preflight = makePreflight({ skippedStage, detail });
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform: "linux",
    status: "skipped",
    reason: preflight.reason,
    route: ROUTE,
    helper: HELPER_PATH,
    nativeHelper: notRunNativeHelper(),
    command: `node ${ROUTE} --repeat 2`,
    repeatCount: 2,
    generatedAt,
    evidenceBoundary: EVIDENCE_BOUNDARY,
    observation: null,
    observationChecksum: null,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksumScope: CHECKSUM_SCOPE,
    preflight,
    runs: [],
    repeat: repeatMetadata({
      attemptedRuns: 0,
      passedRuns: 0,
      identical: false,
      observationFieldsIdentical: false,
      checksumIdentical: false,
    }),
    claims: { ...ALL_FALSE_CLAIMS },
    cleanup: {
      sessionsAttempted: 0,
      allSessionsCleaned: true,
      leakedProcesses: [],
      stages: [],
    },
    logs: [],
    skippedStage,
    failureStage: null,
  };
}

export function makeRuntimeSkipReport({
  runIndex = 1,
  stage = "gtk-init",
  reason = `SKIP: ${stage} unavailable in fixture`,
  display = ":175",
  withNativeReport = false,
} = {}) {
  const run = makeSkippedRun({
    runIndex,
    stage,
    reason,
    display,
    withNativeReport,
  });
  const cleanupStages = cleanupStagesForRun(run);
  const nativeHelper = withNativeReport
    ? makeNativeHelperMetadata(run)
    : notRunNativeHelper();
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform: "linux",
    status: "skipped",
    reason,
    route: ROUTE,
    helper: HELPER_PATH,
    nativeHelper,
    command: `node ${ROUTE} --repeat 2`,
    repeatCount: 2,
    generatedAt: "2026-12-30T06:28:09.797Z",
    evidenceBoundary: EVIDENCE_BOUNDARY,
    observation: null,
    observationChecksum: null,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksumScope: CHECKSUM_SCOPE,
    preflight: makePreflight(),
    runs: [run],
    repeat: repeatMetadata({
      attemptedRuns: 1,
      passedRuns: 0,
      identical: false,
      observationFieldsIdentical: false,
      checksumIdentical: false,
    }),
    claims: { ...ALL_FALSE_CLAIMS },
    cleanup: {
      sessionsAttempted: 1,
      allSessionsCleaned: true,
      leakedProcesses: [],
      stages: cleanupStages,
    },
    logs: run.runtime.logs,
    skippedStage: stage,
    failureStage: null,
  };
}

export function makeFailedRun({
  runIndex = 1,
  stage = "gtk-init",
  reason = "GTK initialization failed in fixture",
} = {}) {
  return {
    runIndex,
    status: "failed",
    reason,
    stage,
    observation: null,
    observationChecksum: null,
    session: makeSessionEvidence(),
    runtime: makeRuntimeEvidence(),
    inputCommands: [],
    cleanup: makeCleanup(),
    diagnostics: {
      gtkWarnings: [],
      fatalLines: [reason],
      lineCount: 3,
    },
  };
}

export const fixturePinnedChecksum =
  "a3e0e3b9166c67fa3cc4fb677dca992b4318e81fad021786b70e18176d3f2371";

// Checked-in 2026-12-30 evidence was recorded before the IME sources moved
// from moui_sun to moui_sun_renderer, so its observation still names the
// legacy path and hashes to the historical observation checksum.
export const historicalEvidenceChecksum =
  "c284351f32cd6dc8e5d25835cfa40f60ae578edd9b5fd02171936e6e4323abac";

export const normalizedFixtureInputCommands = commands =>
  normalizeInputCommands(commands);
