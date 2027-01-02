import {
  ACTIVATION_BUDGET_MS,
  ACTIVATION_METHOD,
  ACTIVATION_RETRY_INTERVAL_MS,
  ALL_FALSE_CLAIMS,
  ALL_SKIP_STAGES,
  BUILD_LOG_PATH,
  BUILD_PASSED_REASON,
  BUILD_REPORT_KIND,
  BUILD_REPORT_SCHEMA_VERSION,
  BUILD_ROUTE,
  BUILD_SKIP_STAGES,
  CANCEL_KEY_SEQUENCE,
  CHECKSUM_ALGORITHM,
  CHECKSUM_SCOPE,
  COMMIT_KEY_SEQUENCE,
  DELIVERY_ROUTE,
  EDIT_CLASS_NAME,
  EDIT_POSITION,
  ENGINE_SOURCE,
  EVIDENCE_BOUNDARY,
  EVIDENCE_CLASS,
  EXPECTED_REPEAT_RUN_COUNT,
  EXPECTED_SYSTEM_LIBRARIES,
  GCS_COMPSTR_BIT,
  GCS_CURSORPOS_BIT,
  GCS_RESULTSTR_BIT,
  INPUT_LAYOUT_KLID,
  INITIAL_EDIT_TEXT,
  INITIAL_EDIT_TEXT_UTF16_UNITS,
  KEYBOARD_CATEGORY_GUID,
  KEY_INJECTION_METHOD,
  KEY_SEND_INPUT_RETURN_EXPECTED,
  MAX_ACTIVATION_ATTEMPTS,
  MAX_CAPTURED_MESSAGES,
  MESSAGE_CAPTURE_METHOD,
  MOUI_IME_OK,
  NATIVE_REPORT_KIND,
  NATIVE_REPORT_SCHEMA_VERSION,
  PASSED_CLAIMS,
  PASSED_REASON,
  PROBE_EXECUTABLE,
  PROBE_FAILURE_STAGES,
  PROBE_SKIP_STAGES,
  PROBE_SOURCE,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  ROUTE,
  SHIM_ATTACH_REASON,
  SHIM_MAPPED_REASON,
  SHIM_SOURCE,
  TARGET_LANGUAGE_ID_HEX,
  TARGET_PROFILE_CLSID,
  TARGET_PROFILE_GUID,
  TARGET_PROFILE_TYPE,
  TSF_ENUMERATION_METHOD,
  WINDOW_CLASS_NAME,
  WINDOW_POSITION,
  WINDOW_TITLE,
  WINDOWS_FLAG_CANCEL_BIT,
  WM_IME_COMPOSITION_CODE,
  WM_IME_COMPOSITION_NAME,
  WM_IME_ENDCOMPOSITION_CODE,
  WM_IME_ENDCOMPOSITION_NAME,
  WM_IME_STARTCOMPOSITION_CODE,
  WM_IME_STARTCOMPOSITION_NAME,
  observationChecksum,
} from "../../scripts/ime-windows/report-tsf-schema.mjs";

const clone = value => structuredClone(value);

export const COMPOSITION_TEXT = "に";
export const COMMIT_TEXT = "に";
export const COMMIT_EDIT_TEXT = INITIAL_EDIT_TEXT + COMMIT_TEXT;

export function makeEnvironment() {
  return {
    runnerOs: "Windows",
    runnerArch: "X64",
    runnerName: "tsf-fixture-runner",
    imageOs: "windows-2022",
    imageVersion: "20261215.1.0",
    osCaption: "Microsoft Windows Server 2022 Datacenter",
    osVersion: "10.0.20348",
    osBuildNumber: "20348",
  };
}

function keySequence(sequence) {
  return sequence.map(key => ({
    keyName: key.keyName,
    virtualKey: key.virtualKey,
    returned: KEY_SEND_INPUT_RETURN_EXPECTED,
  }));
}

function commitMessages() {
  return [
    {
      phase: "commit",
      messageName: WM_IME_STARTCOMPOSITION_NAME,
      messageCode: WM_IME_STARTCOMPOSITION_CODE,
      flagsBits: 0,
      flags: [],
      normalizedLabel: "start",
      compositionString: "",
      resultString: "",
      cursorReported: false,
      cursorPosition: 0,
    },
    {
      phase: "commit",
      messageName: WM_IME_COMPOSITION_NAME,
      messageCode: WM_IME_COMPOSITION_CODE,
      flagsBits: GCS_COMPSTR_BIT | GCS_CURSORPOS_BIT,
      flags: ["GCS_COMPSTR", "GCS_CURSORPOS"],
      normalizedLabel: "update",
      compositionString: COMPOSITION_TEXT,
      resultString: "",
      cursorReported: true,
      cursorPosition: 1,
    },
    {
      phase: "commit",
      messageName: WM_IME_COMPOSITION_NAME,
      messageCode: WM_IME_COMPOSITION_CODE,
      flagsBits: GCS_RESULTSTR_BIT,
      flags: ["GCS_RESULTSTR"],
      normalizedLabel: "commit",
      compositionString: "",
      resultString: COMMIT_TEXT,
      cursorReported: false,
      cursorPosition: 0,
    },
    {
      phase: "commit",
      messageName: WM_IME_ENDCOMPOSITION_NAME,
      messageCode: WM_IME_ENDCOMPOSITION_CODE,
      flagsBits: 0,
      flags: [],
      normalizedLabel: "end-composition",
      compositionString: "",
      resultString: "",
      cursorReported: false,
      cursorPosition: 0,
    },
  ];
}

function cancelMessages() {
  return [
    {
      phase: "cancel",
      messageName: WM_IME_ENDCOMPOSITION_NAME,
      messageCode: WM_IME_ENDCOMPOSITION_CODE,
      flagsBits: WINDOWS_FLAG_CANCEL_BIT,
      flags: ["CANCEL"],
      normalizedLabel: "cancel",
      compositionString: "",
      resultString: "",
      cursorReported: false,
      cursorPosition: 0,
    },
  ];
}

function dispatchEvent(message) {
  return {
    phase: message.phase,
    messageName: message.messageName,
    messageCode: message.messageCode,
    flagsBits: message.flagsBits,
    flags: [...message.flags],
    returnCode: MOUI_IME_OK,
    normalizedLabel: message.normalizedLabel,
  };
}

function uniqueLabels(messages) {
  const labels = [];
  for (const message of messages) {
    if (message.normalizedLabel && !labels.includes(message.normalizedLabel)) {
      labels.push(message.normalizedLabel);
    }
  }
  return labels;
}

export function makeObservation(options = {}) {
  const commit = commitMessages();
  const cancel = cancelMessages();
  const dispatchEvents = [...commit, ...cancel].map(dispatchEvent);
  const observation = {
    window: {
      className: WINDOW_CLASS_NAME,
      title: WINDOW_TITLE,
      visible: true,
      bounds: clone(WINDOW_POSITION),
      edit: {
        className: EDIT_CLASS_NAME,
        visible: true,
        bounds: clone(EDIT_POSITION),
        initialText: INITIAL_EDIT_TEXT,
        initialTextUtf16Units: INITIAL_EDIT_TEXT_UTF16_UNITS,
        textStoreObserved: true,
        commitText: COMMIT_EDIT_TEXT,
        subclassInstalled: true,
      },
    },
    tsf: {
      enumerationAttempted: true,
      enumerationSucceeded: true,
      languageListCount: 1,
      profileCount: 2,
      activeInputProcessorProfileCount: 1,
      targetProfileFound: true,
      targetProfileIsMicrosoftIme: true,
      targetProfileDescription: "Microsoft IME",
      targetLanguageIdHex: TARGET_LANGUAGE_ID_HEX,
      targetProfileClsid: TARGET_PROFILE_CLSID,
      targetProfileGuid: TARGET_PROFILE_GUID,
      keyboardCategoryGuid: KEYBOARD_CATEGORY_GUID,
      targetProfileType: TARGET_PROFILE_TYPE,
      keyboardLayoutLoadAttempted: true,
      keyboardLayoutLoadReturn: true,
      profileActivationAttempted: true,
      profileActivationSucceeded: true,
      activeProfileVerifiedTarget: true,
      activeProfileDescription: "Microsoft IME",
      activeKeyboardLayoutKlid: INPUT_LAYOUT_KLID,
      targetKeyboardLayoutHeld: true,
      enumerationMethod: TSF_ENUMERATION_METHOD,
      activationMethod: ACTIVATION_METHOD,
    },
    focus: {
      activationMethod: ACTIVATION_METHOD,
      maxAttempts: MAX_ACTIVATION_ATTEMPTS,
      retryIntervalMs: ACTIVATION_RETRY_INTERVAL_MS,
      budgetMs: ACTIVATION_BUDGET_MS,
      foregroundWindowMatches: true,
      focusOnEdit: true,
      himcObserved: true,
      windowVisible: true,
    },
    imeState: {
      configured: true,
      openStatusObserved: true,
      conversionStatusObserved: true,
      conversionMode: 0x11,
    },
    keyInput: {
      commit: {
        injectionMethod: KEY_INJECTION_METHOD,
        expectedReturnPerKey: KEY_SEND_INPUT_RETURN_EXPECTED,
        sequence: keySequence(COMMIT_KEY_SEQUENCE),
        count: COMMIT_KEY_SEQUENCE.length,
        allReturnedExpected: true,
      },
      cancel: {
        injectionMethod: KEY_INJECTION_METHOD,
        expectedReturnPerKey: KEY_SEND_INPUT_RETURN_EXPECTED,
        sequence: keySequence(CANCEL_KEY_SEQUENCE),
        count: CANCEL_KEY_SEQUENCE.length,
        allReturnedExpected: true,
      },
    },
    messages: {
      captureMethod: MESSAGE_CAPTURE_METHOD,
      maxCapturedMessages: MAX_CAPTURED_MESSAGES,
      overflow: false,
      markers: uniqueLabels(commit),
      cancelMarkers: uniqueLabels(cancel),
      commit,
      cancel,
    },
    shim: {
      handleAttached: true,
      attachReason: SHIM_ATTACH_REASON,
      mappedReason: SHIM_MAPPED_REASON,
      dispatchEvents,
      acceptedCount: dispatchEvents.length,
      rejectedCount: 0,
      unavailableCount: 0,
      invalidCount: 0,
      normalizedLabels: uniqueLabels(dispatchEvents),
      engineAcceptedEvents: true,
    },
    composition: {
      nonEmpty: true,
      compositionString: COMPOSITION_TEXT,
      readbackObserved: true,
      readbackMatchesLastUpdate: true,
      nonEmptyUpdateCount: 1,
      cursorReported: true,
      cursorPosition: 1,
    },
    commit: {
      nonEmpty: true,
      commitMessageObserved: true,
      resultString: COMMIT_TEXT,
      editTextObserved: true,
      editText: COMMIT_EDIT_TEXT,
      expectedEditText: COMMIT_EDIT_TEXT,
      editTextMatchesExpected: true,
    },
    cancel: {
      compositionReadObserved: true,
      compositionCleared: true,
      postCancelCompositionString: "",
      editTextObserved: true,
      editTextUnchanged: true,
      postCancelEditText: COMMIT_EDIT_TEXT,
      markerObserved: true,
    },
    cleanup: {
      cleanupComplete: true,
      subclassRestored: true,
      windowDestroyed: true,
      editDestroyed: true,
      classUnregistered: true,
      threadInputDetached: true,
      shimDisposed: true,
      tsfReleased: true,
      comUninitialized: true,
    },
  };
  if (typeof options.apply === "function") {
    options.apply(observation);
  }
  return observation;
}

export function makeNativeReport(options = {}) {
  return {
    schemaVersion: NATIVE_REPORT_SCHEMA_VERSION,
    kind: NATIVE_REPORT_KIND,
    platform: "windows",
    route: ROUTE,
    source: PROBE_SOURCE,
    buildRoute: BUILD_ROUTE,
    evidenceBoundary: EVIDENCE_BOUNDARY,
    status: options.status ?? "passed",
    skippedStage: options.skippedStage ?? null,
    failureStage: options.failureStage ?? null,
    reason: options.reason ?? PASSED_REASON,
    observation: options.observation === undefined ? makeObservation() : options.observation,
  };
}

export function makeNativePassedReport(observation = makeObservation()) {
  return makeNativeReport({ observation });
}

export function makeNativeSkippedReport(stage) {
  return makeNativeReport({
    status: "skipped",
    skippedStage: stage,
    reason: PROBE_SKIP_STAGES[stage],
    observation: null,
  });
}

export function makeNativeFailedReport(stage) {
  return makeNativeReport({
    status: "failed",
    failureStage: stage,
    reason: PROBE_FAILURE_STAGES[stage],
    observation: null,
  });
}

export function makeBuildReport(options = {}) {
  const status = options.status ?? "passed";
  const skippedStage = options.skippedStage ?? null;
  const failureStage = options.failureStage ?? null;
  const reason =
    options.reason ??
    (status === "skipped"
      ? BUILD_SKIP_STAGES[skippedStage]
      : status === "failed"
        ? "Windows TSF composition probe build failed"
        : BUILD_PASSED_REASON);
  return {
    schemaVersion: BUILD_REPORT_SCHEMA_VERSION,
    kind: BUILD_REPORT_KIND,
    platform: "windows",
    status,
    reason,
    route: BUILD_ROUTE,
    probeSource: PROBE_SOURCE,
    shimSource: SHIM_SOURCE,
    engineSource: ENGINE_SOURCE,
    evidenceBoundary: EVIDENCE_BOUNDARY,
    compile: {
      status:
        status === "passed"
          ? "passed"
          : status === "skipped"
            ? "skipped"
            : "failed",
      compiler: options.compiler ?? "cl.exe",
      linker: options.linker ?? "link.exe",
      engineSource: ENGINE_SOURCE,
      shimSource: SHIM_SOURCE,
      probeSource: PROBE_SOURCE,
      executable: options.executable ?? PROBE_EXECUTABLE,
      executableBuilt: status === "passed",
      linked: status === "passed",
      systemLibraries: options.systemLibraries ?? [...EXPECTED_SYSTEM_LIBRARIES],
      log: BUILD_LOG_PATH,
    },
    environment: options.environment ?? makeEnvironment(),
    generatedAt: options.generatedAt ?? "2026-12-31T00:00:00.000Z",
    skippedStage,
    failureStage,
    claims: clone(ALL_FALSE_CLAIMS),
  };
}

function runPaths(runIndex, observation, artifactDir) {
  const base = artifactDir ?? `artifacts/ime-windows-tsf/run-a`;
  const runDir = `${base}/run-${runIndex}`;
  return {
    runIndex,
    status: "passed",
    reason: PASSED_REASON,
    skippedStage: null,
    failureStage: null,
    exitCode: 0,
    signal: null,
    timedOut: false,
    executable: PROBE_EXECUTABLE,
    artifactDir: runDir,
    nativeJsonPath: `${runDir}/native-report.json`,
    stdoutLog: `${runDir}/stdout.log`,
    stderrLog: `${runDir}/stderr.log`,
    observation: clone(observation),
    observationChecksum: observationChecksum(observation),
  };
}

export function makePassedRun(runIndex, observation = makeObservation(), artifactDir) {
  return runPaths(runIndex, observation, artifactDir);
}

export function makePassedReport(options = {}) {
  const observation = options.observation ?? makeObservation();
  const runs = [
    makePassedRun(1, observation, "artifacts/ime-windows-tsf/run-a"),
    makePassedRun(2, observation, "artifacts/ime-windows-tsf/run-a"),
  ];
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform: "windows",
    route: ROUTE,
    probeSource: PROBE_SOURCE,
    shimSource: SHIM_SOURCE,
    engineSource: ENGINE_SOURCE,
    buildRoute: BUILD_ROUTE,
    deliveryRoute: DELIVERY_ROUTE,
    evidenceClass: EVIDENCE_CLASS,
    evidenceBoundary: EVIDENCE_BOUNDARY,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksumScope: CHECKSUM_SCOPE,
    artifactDir: options.artifactDir ?? "artifacts/ime-windows-tsf/run-a",
    environment: options.environment ?? makeEnvironment(),
    generatedAt: options.generatedAt ?? "2026-12-31T00:00:00.000Z",
    command: options.command ?? `node ${ROUTE} --repeat ${EXPECTED_REPEAT_RUN_COUNT}`,
    status: "passed",
    reason: PASSED_REASON,
    observation,
    observationChecksum: observationChecksum(observation),
    repeat: {
      requestedCount: EXPECTED_REPEAT_RUN_COUNT,
      attemptedRuns: EXPECTED_REPEAT_RUN_COUNT,
      passedRuns: EXPECTED_REPEAT_RUN_COUNT,
      identical: true,
      observationFieldsIdentical: true,
      checksumIdentical: true,
    },
    claims: clone(options.claims ?? PASSED_CLAIMS),
    runs,
    skippedStage: null,
    failureStage: null,
  };
}

export function makeSkippedReport(stage) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform: "windows",
    route: ROUTE,
    probeSource: PROBE_SOURCE,
    shimSource: SHIM_SOURCE,
    engineSource: ENGINE_SOURCE,
    buildRoute: BUILD_ROUTE,
    deliveryRoute: DELIVERY_ROUTE,
    evidenceClass: EVIDENCE_CLASS,
    evidenceBoundary: EVIDENCE_BOUNDARY,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksumScope: CHECKSUM_SCOPE,
    artifactDir: "artifacts/ime-windows-tsf/run-a",
    environment: makeEnvironment(),
    generatedAt: "2026-12-31T00:00:00.000Z",
    command: `node ${ROUTE} --repeat ${EXPECTED_REPEAT_RUN_COUNT}`,
    status: "skipped",
    reason: ALL_SKIP_STAGES[stage],
    observation: null,
    observationChecksum: null,
    repeat: {
      requestedCount: EXPECTED_REPEAT_RUN_COUNT,
      attemptedRuns: 0,
      passedRuns: 0,
      identical: false,
      observationFieldsIdentical: false,
      checksumIdentical: false,
    },
    claims: clone(ALL_FALSE_CLAIMS),
    runs: [],
    skippedStage: stage,
    failureStage: null,
  };
}

export function makeFailedReport(options = {}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform: "windows",
    route: ROUTE,
    probeSource: PROBE_SOURCE,
    shimSource: SHIM_SOURCE,
    engineSource: ENGINE_SOURCE,
    buildRoute: BUILD_ROUTE,
    deliveryRoute: DELIVERY_ROUTE,
    evidenceClass: EVIDENCE_CLASS,
    evidenceBoundary: EVIDENCE_BOUNDARY,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksumScope: CHECKSUM_SCOPE,
    artifactDir: "artifacts/ime-windows-tsf/run-a",
    environment: makeEnvironment(),
    generatedAt: "2026-12-31T00:00:00.000Z",
    command: `node ${ROUTE} --repeat ${EXPECTED_REPEAT_RUN_COUNT}`,
    status: "failed",
    reason: options.reason ?? "native probe failed",
    observation: null,
    observationChecksum: null,
    repeat: {
      requestedCount: EXPECTED_REPEAT_RUN_COUNT,
      attemptedRuns: 0,
      passedRuns: 0,
      identical: false,
      observationFieldsIdentical: false,
      checksumIdentical: false,
    },
    claims: clone(ALL_FALSE_CLAIMS),
    runs: [],
    skippedStage: null,
    failureStage: options.failureStage ?? "composition-empty",
  };
}
