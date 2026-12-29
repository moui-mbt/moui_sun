import {
  ALL_FALSE_CLAIMS,
  CANCEL_SEQUENCE,
  CHECKSUM_ALGORITHM,
  CHECKSUM_SCOPE,
  COMMIT_SEQUENCE,
  ENGINE_BINARY,
  ENGINE_COMPONENT_NAME,
  ENGINE_COMPONENT_PATH,
  ENGINE_NAME,
  ENGINE_OBJECT_PREFIX,
  ENGINE_SIGNAL_INTERFACE,
  EPHEMERAL_FIELDS_EXCLUDED,
  EVIDENCE_BOUNDARY,
  EXPECTED_GTK_IM_CONTEXT_EVIDENCE,
  HELPER_PATH,
  PASSED_CLAIMS,
  PASSED_REASON,
  PREFLIGHT_STAGE_IDS,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  REQUIRED_SESSION_ENVIRONMENT,
  ROUTE,
  WINDOW_TITLE,
  observationChecksum,
} from "../../scripts/ime-linux/report-schema.mjs";
import { cleanupStagesForRun } from "../../scripts/ime-linux/ibus-composition-probe.mjs";

const clone = value => structuredClone(value);

const EMPTY_ENTRY = { text: "", cursor: 0, selection: null };
const COMMITTED_ENTRY = { text: "é", cursor: 1, selection: null };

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

function makeInputSequence() {
  return {
    commit: {
      chord: [...COMMIT_SEQUENCE.chord],
      hexDigits: [...COMMIT_SEQUENCE.hexDigits],
      commitKey: COMMIT_SEQUENCE.commitKey,
      expectedPreedit: [...COMMIT_SEQUENCE.expectedPreedit],
      expectedCommitText: COMMIT_SEQUENCE.expectedCommitText,
    },
    cancel: {
      chord: [...CANCEL_SEQUENCE.chord],
      hexDigits: [...CANCEL_SEQUENCE.hexDigits],
      cancelKey: CANCEL_SEQUENCE.cancelKey,
      expectedPreedit: [...CANCEL_SEQUENCE.expectedPreedit],
    },
  };
}

export function makeObservation() {
  return {
    platform: "linux",
    session: {
      xvfbDisplayConfigured: true,
      privateDbusSessionConfigured: true,
      ibusAddressFromIsolatedConfig: true,
      isolatedHome: true,
      isolatedXdgConfig: true,
      isolatedXdgData: true,
      isolatedXdgCache: true,
      isolatedXdgRuntime: true,
      gtkImModuleEnv: REQUIRED_SESSION_ENVIRONMENT.gtkImModuleEnv,
      gdkBackend: REQUIRED_SESSION_ENVIRONMENT.gdkBackend,
      xmodifiers: REQUIRED_SESSION_ENVIRONMENT.xmodifiers,
      qtImModule: REQUIRED_SESSION_ENVIRONMENT.qtImModule,
      ibusEnableCtrlShiftU: REQUIRED_SESSION_ENVIRONMENT.ibusEnableCtrlShiftU,
      ibusEnableSyncMode: REQUIRED_SESSION_ENVIRONMENT.ibusEnableSyncMode,
      noAtBridge: REQUIRED_SESSION_ENVIRONMENT.noAtBridge,
      locale: REQUIRED_SESSION_ENVIRONMENT.locale,
    },
    versions: {
      platform: "linux",
      ibusCli: "IBus 1.5.29-rc2",
      ibusDaemon: "ibus-daemon - Version 1.5.29-rc2",
      gtk: "3.24.41",
      glib: "2.80.0",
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
      imModule: "ibus",
      imModuleProperty: "ibus",
      imModuleFile: "/usr/lib/x86_64-linux-gnu/gtk-3.0/3.0.0/immodules/im-ibus.so",
      windowFocusExitCode: 0,
      entryFocusGained: true,
      x11WindowIdObserved: true,
      imContextEvidence: EXPECTED_GTK_IM_CONTEXT_EVIDENCE,
    },
    fixture: { ...EMPTY_ENTRY },
    inputSequence: makeInputSequence(),
    commit: {
      preeditUpdates: preeditUpdates(COMMIT_SEQUENCE.expectedPreedit),
      preeditVisibleBeforeCommit: true,
      commitEvents: [
        {
          text: COMMIT_SEQUENCE.expectedCommitText,
          segments: [],
        },
      ],
      hidePreeditEvents: 1,
      preeditHiddenAfterCommit: true,
      entryBeforeCommit: { ...EMPTY_ENTRY },
      entryAfterCommit: { ...COMMITTED_ENTRY },
      entryTextChanged: true,
      committedText: COMMIT_SEQUENCE.expectedCommitText,
    },
    cancel: {
      preeditUpdates: preeditUpdates(CANCEL_SEQUENCE.expectedPreedit),
      preeditVisibleBeforeCancel: true,
      hidePreeditEvents: 1,
      commitEvents: [],
      noCommitOnCancel: true,
      entryBeforeCancel: { ...COMMITTED_ENTRY },
      entryAfterCancel: { ...COMMITTED_ENTRY },
      entryTextUnchanged: true,
      preeditCleared: true,
    },
    entrySnapshots: {
      fixture: { ...EMPTY_ENTRY },
      midCommitPreedit: { ...EMPTY_ENTRY },
      beforeCommit: { ...EMPTY_ENTRY },
      afterCommit: { ...COMMITTED_ENTRY },
      midCancelPreedit: { ...COMMITTED_ENTRY },
      beforeCancel: { ...COMMITTED_ENTRY },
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

export function makeInputCommands() {
  const commands = [];
  const push = (phase, args) => {
    commands.push({ phase, args, exitCode: 0 });
  };
  push("commit-chord", [...COMMIT_SEQUENCE.chordArguments]);
  for (const digit of COMMIT_SEQUENCE.hexDigits) {
    push(`commit-digit-${digit}`, ["key", "--delay", "120", digit]);
  }
  push("commit-space", ["key", "--delay", "120", COMMIT_SEQUENCE.commitKey]);
  push("cancel-chord", [...CANCEL_SEQUENCE.chordArguments]);
  for (const digit of CANCEL_SEQUENCE.hexDigits) {
    push(`cancel-digit-${digit}`, ["key", "--delay", "120", digit]);
  }
  push("cancel-escape", ["key", "--delay", "120", CANCEL_SEQUENCE.cancelKey]);
  return commands;
}

export function makeSessionEvidence({
  display = ":171",
  xvfbPid = 910101,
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
      "printf address",
      "sh",
      "/tmp/moui-gtk-ibus-fixture/dbus-address.txt",
      "python3",
      HELPER_PATH,
      "--raw-out",
      "/tmp/moui-gtk-ibus-fixture/raw-helper.json",
      "--temp-root",
      "/tmp/moui-gtk-ibus-fixture",
      "--probe-display",
      display,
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
  display = ":171",
  daemonPid = 910102,
  enginePid = 910103,
} = {}) {
  const runLabel = display === ":171" ? "run-1" : "run-2";
  return {
    ibusAddress: "unix:path=/tmp/moui-gtk-ibus-fixture/cache/ibus/dbus-fixture",
    daemonPid,
    enginePids: [enginePid],
    engineProcessExe: ENGINE_BINARY,
    engineSignalSender: ":1.4",
    x11WindowId: 4194305,
    helperStartedAt: "2026-12-30T00:00:00.000Z",
    helperFinishedAt: "2026-12-30T00:00:01.500Z",
    helperDurationMs: 1500,
    xvfbStartedAt: "2026-12-30T00:00:00.000Z",
    xvfbFinishedAt: "2026-12-30T00:00:01.600Z",
    tempRoot: "/tmp/moui-gtk-ibus-fixture",
    tempRootRemoved: true,
    rawHelperReportPath: `artifacts/ime-linux/${runLabel}-fixture/raw-helper.json`,
    logs: [
      `artifacts/ime-linux/${runLabel}-fixture/helper.log`,
      `artifacts/ime-linux/${runLabel}-fixture/xvfb.log`,
    ],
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
    gtkConnectionClosed: true,
    ibusObserverUnsubscribed: true,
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
        message: "ibus_input_context_post_process_key_event: Type 'h' is not supported.",
        occurrences: 2,
      },
    ],
    fatalLines: [],
    lineCount: 20,
  };
}

const SESSION_ADDRESS_LINES = [
  "unix:path=/tmp/dbus-fixture-171",
  "unix:path=/tmp/dbus-fixture-172",
];

export const sessionAddressLines = SESSION_ADDRESS_LINES;

export function makePassedRun({
  runIndex = 1,
  observation = makeObservation(),
  display = runIndex === 2 ? ":172" : ":171",
  xvfbPid = runIndex === 2 ? 920101 : 910101,
  daemonPid = runIndex === 2 ? 920102 : 910102,
  enginePid = runIndex === 2 ? 920103 : 910103,
  tempRoot = `/tmp/moui-gtk-ibus-fixture-${runIndex}`,
} = {}) {
  const runtime = makeRuntimeEvidence({ display, daemonPid, enginePid });
  runtime.tempRoot = tempRoot;
  return {
    runIndex,
    status: "passed",
    reason: PASSED_REASON,
    stage: "complete",
    observation: clone(observation),
    observationChecksum: observationChecksum(observation),
    session: makeSessionEvidence({ display, xvfbPid }),
    runtime,
    inputCommands: clone(makeInputCommands()),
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
  generatedAt = "2026-12-30T00:00:00.000Z",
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
  stage = "ibus-engine-simple",
  reason = `SKIP: ${stage} unavailable in fixture`,
  display = ":171",
} = {}) {
  return {
    runIndex,
    status: "skipped",
    reason,
    stage,
    observation: null,
    observationChecksum: null,
    session: makeSessionEvidence({ display, xvfbPid: 910101 }),
    runtime: makeRuntimeEvidence({ display }),
    inputCommands: [],
    cleanup: makeCleanup(),
    diagnostics: { gtkWarnings: [], fatalLines: [], lineCount: 2 },
  };
}

export function makePreflightSkipReport({
  skippedStage = "gi-gtk-3.0",
  detail = "GTK 3.0 GI unavailable in fixture",
  generatedAt = "2026-12-30T00:00:00.000Z",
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
  stage = "engine-activation",
  reason = `SKIP: ${stage} unavailable in fixture`,
  display = ":171",
} = {}) {
  const run = makeSkippedRun({ runIndex, stage, reason, display });
  const cleanupStages = cleanupStagesForRun(run);
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform: "linux",
    status: "skipped",
    reason,
    route: ROUTE,
    helper: HELPER_PATH,
    command: `node ${ROUTE} --repeat 2`,
    repeatCount: 2,
    generatedAt: "2026-12-30T00:00:00.000Z",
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
  stage = "engine-activation",
  reason = "engine activation exited 1",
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
