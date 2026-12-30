import {
  ALL_FALSE_CLAIMS,
  ALL_SKIP_STAGES,
  BUILD_PASSED_REASON,
  BUILD_REPORT_KIND,
  BUILD_REPORT_SCHEMA_VERSION,
  BUILD_ROUTE,
  BUILD_SKIP_STAGES,
  CHECKSUM_ALGORITHM,
  CHECKSUM_SCOPE,
  COMPOSITION_STRING,
  ENGINE_SOURCE,
  EVIDENCE_BOUNDARY,
  EXTERNAL_PRESENCE_CHECK_METHOD,
  EXTERNAL_PRESENT_SKIP_REASON,
  EXTERNAL_UNAVAILABLE_SKIP_REASON,
  EXPECTED_DISPATCH_MESSAGES,
  EXPECTED_EVENT_LABELS,
  EXPECTED_REPEAT_RUN_COUNT,
  EXPECTED_SYSTEM_LIBRARIES,
  GCS_COMPSTR_BIT,
  GCS_COMPSTR_FLAG,
  GCS_CURSORPOS_BIT,
  GCS_CURSORPOS_FLAG,
  INVALID_DISPATCH_MESSAGE_CODE,
  INVALID_DISPATCH_MESSAGE_NAME,
  MOUI_IME_ANCHOR_ABSENT,
  MOUI_IME_INVALID_PLATFORM_EVENT,
  MOUI_IME_OK,
  MOUI_IME_UNAVAILABLE,
  NATIVE_REPORT_KIND,
  NATIVE_REPORT_SCHEMA_VERSION,
  PASSED_CLAIMS,
  PASSED_REASON,
  PROBE_SKIP_STAGES,
  PROBE_EXECUTABLE,
  PROBE_SOURCE,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  ROUTE,
  SHIM_ANCHOR_ABSENT_REASON,
  SHIM_ATTACH_REASON,
  SHIM_INVALID_DISPATCH_REASON,
  SHIM_INVALID_RAW_REASON,
  SHIM_MAPPED_REASON,
  SHIM_RAW_MAPPED_REASON,
  SHIM_SOURCE,
  TSF_ONLY_COMPOSITION_SKIP_REASON,
  WINDOW_CLASS_NAME,
  ZERO_GUID,
  observationChecksum,
} from "../../scripts/ime-windows/report-schema.mjs";

const clone = value => structuredClone(value);

export const KEYBOARD_CATEGORY_GUID = "34745C63-B2F0-4784-8B67-5E12C8701A31";
export const KEYBOARD_PROFILE_GUID = "00000000-0000-0000-0000-000000000001";
export const KEYBOARD_PROFILE_GUID_0411 =
  "00000000-0000-0000-0000-000000000002";
export const INPUT_PROCESSOR_CLSID = "11111111-2222-3333-4444-555555555555";
export const INPUT_PROCESSOR_PROFILE_GUID =
  "AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE";

export function makeEnvironment() {
  return {
    runnerOs: "Windows",
    runnerArch: "X64",
    runnerName: "fixture-runner",
    imageOs: "windows-2022",
    imageVersion: "20261215.1.0",
    osCaption: "Microsoft Windows Server 2022 Datacenter",
    osVersion: "10.0.20348",
    osBuildNumber: "20348",
  };
}

function makeLoadedLayouts(externalPresent) {
  return [
    {
      languageIdHex: "0409",
      isIme: true,
      imeFileName: "",
      isCurrent: false,
    },
    {
      languageIdHex: "0411",
      isIme: true,
      imeFileName: externalPresent ? "imjp32.dll" : "",
      isCurrent: true,
    },
  ];
}

function makeTsfProfiles(externalPresent) {
  const keyboardProfile = {
    profileType: "keyboard-layout",
    langIdHex: "0409",
    clsid: ZERO_GUID,
    profileGuid: KEYBOARD_PROFILE_GUID,
    categoryGuid: KEYBOARD_CATEGORY_GUID,
    active: false,
    description: "",
  };
  if (!externalPresent) {
    return [];
  }
  return [
    keyboardProfile,
    {
      profileType: "input-processor",
      langIdHex: "0411",
      clsid: INPUT_PROCESSOR_CLSID,
      profileGuid: INPUT_PROCESSOR_PROFILE_GUID,
      categoryGuid: KEYBOARD_CATEGORY_GUID,
      active: true,
      description: "Microsoft Japanese IME",
    },
    {
      profileType: "keyboard-layout",
      langIdHex: "0411",
      clsid: ZERO_GUID,
      profileGuid: KEYBOARD_PROFILE_GUID_0411,
      categoryGuid: KEYBOARD_CATEGORY_GUID,
      active: false,
      description: "",
    },
  ];
}

export function makeObservation(options = {}) {
  const cursorReported = options.cursorReported === true;
  const cursorPosition = cursorReported
    ? (options.cursorPosition ?? 1)
    : null;
  const externalPresent = options.externalPresent !== false;
  const updateFlags = cursorReported
    ? [GCS_COMPSTR_FLAG, GCS_CURSORPOS_FLAG]
    : [GCS_COMPSTR_FLAG];
  const updateBits = cursorReported
    ? GCS_COMPSTR_BIT | GCS_CURSORPOS_BIT
    : GCS_COMPSTR_BIT;
  const dispatchEvents = EXPECTED_DISPATCH_MESSAGES.map((pinned, index) => ({
    message: pinned.message,
    messageCode: pinned.messageCode,
    flags: index === 1 ? [...updateFlags] : [...pinned.baseFlags],
    flagBits: index === 1 ? updateBits : pinned.baseFlagBits,
    returnCode: MOUI_IME_OK,
    normalizedLabel: pinned.normalizedLabel,
  }));
  const loadedLayouts = makeLoadedLayouts(externalPresent);
  const tsfProfilesObserved = makeTsfProfiles(externalPresent);
  const currentLayout = loadedLayouts.find(layout => layout.isCurrent);
  const observation = {
    platform: "windows",
    probe: {
      route: ROUTE,
      source: PROBE_SOURCE,
      buildRoute: BUILD_ROUTE,
      deliveryRoute:
        "hidden-hwnd-real-himc-imm32-set-composition-string-sun-shim-direct-dispatch",
      evidenceClass: "api-only-imm32-himc-composition-string-roundtrip",
    },
    window: {
      className: WINDOW_CLASS_NAME,
      hiddenStyleObserved: true,
      classRegistered: true,
      realHwndObserved: true,
      messagePumpAttempted: true,
      messagePumpProcessed: true,
      messagePumpMessageCount: 1,
      destroyReturn: true,
      windowDestroyed: true,
      classUnregistered: true,
    },
    himc: {
      acquisitionApi: "ImmGetContext",
      realHimcObserved: true,
      immSetCompositionStringReturn: true,
      requestedCompositionString: COMPOSITION_STRING,
      observedCompositionString: COMPOSITION_STRING,
      compositionStringEqual: true,
      observedUtf16UnitCount: 1,
      observedUtf16ByteCount: 2,
      osCursorReported: cursorReported,
      osCursorPosition: cursorPosition,
      cancelNotifyReturn: true,
      compositionAfterCancelEmpty: true,
      compositionAfterCancelUtf16UnitCount: 0,
      emptyCompositionSetReturn: true,
      compositionAfterEmptySetEmpty: true,
      himcReleased: true,
    },
    shim: {
      handleCreated: true,
      attachReturnCode: MOUI_IME_OK,
      attachReasonStatus: MOUI_IME_OK,
      attachReason: SHIM_ATTACH_REASON,
      dispatchEvents,
      normalizedEventLabels: [...EXPECTED_EVENT_LABELS],
      sharedEngineAccepted: true,
      lastReasonStatus: MOUI_IME_OK,
      lastReasonAfterDispatch: SHIM_MAPPED_REASON,
      invalidDispatch: {
        messageName: INVALID_DISPATCH_MESSAGE_NAME,
        messageCode: INVALID_DISPATCH_MESSAGE_CODE,
        returnCode: MOUI_IME_INVALID_PLATFORM_EVENT,
        reasonStatus: MOUI_IME_OK,
        reason: SHIM_INVALID_DISPATCH_REASON,
      },
      mapRaw: {
        validRawCode: "WM_IME_COMPOSITION",
        validFlags: [...updateFlags],
        validReturnCode: MOUI_IME_OK,
        validNormalizedLabel: "update",
        validReasonStatus: MOUI_IME_OK,
        validReason: SHIM_RAW_MAPPED_REASON,
        invalidRawCode: "WM_KEYDOWN",
        invalidReturnCode: MOUI_IME_INVALID_PLATFORM_EVENT,
        invalidReasonStatus: MOUI_IME_OK,
        invalidReason: SHIM_INVALID_RAW_REASON,
      },
      anchorMapping: {
        availableGeometrySupplied: false,
        returnCode: MOUI_IME_ANCHOR_ABSENT,
        reasonStatus: MOUI_IME_OK,
        reason: SHIM_ANCHOR_ABSENT_REASON,
      },
      dispose: {
        disposeCalled: true,
        dispatchAfterDisposeReturnCode: MOUI_IME_UNAVAILABLE,
        attachAfterDisposeReturnCode: MOUI_IME_UNAVAILABLE,
        reasonAfterDisposeReturnCode: MOUI_IME_UNAVAILABLE,
      },
    },
    externalSession: {
      status: "skipped",
      reason: externalPresent
        ? EXTERNAL_PRESENT_SKIP_REASON
        : EXTERNAL_UNAVAILABLE_SKIP_REASON,
      presenceCheckAttempted: true,
      presenceCheckMethod: EXTERNAL_PRESENCE_CHECK_METHOD,
      loadedKeyboardLayoutCount: loadedLayouts.length,
      loadedImeLayoutCount: loadedLayouts.filter(
        layout => layout.imeFileName.length > 0,
      ).length,
      currentKeyboardLayoutKlid: "00000411",
      currentKeyboardLayoutIsIme: currentLayout.isIme,
      currentKeyboardLayoutImeFileName: currentLayout.imeFileName,
      loadedLayouts,
      tsfProfilesEnumerated: true,
      tsfProfileCount: tsfProfilesObserved.length,
      activeInputProcessorProfileCount: tsfProfilesObserved.filter(
        profile => profile.profileType === "input-processor" && profile.active,
      ).length,
      tsfProfilesObserved,
      tsfSessionObserved: false,
      externalCompositionObserved: false,
      keyInjectionAttempted: false,
      focusAttempted: false,
    },
    cleanup: {
      probeHimcReleased: true,
      shimDisposed: true,
      shimContextReleasedByDispose: true,
      windowDestroyed: true,
      windowClassUnregistered: true,
      bridgeHandleDetached: true,
      leakedBridgeHandleCount: 0,
      leakedWindowCount: 0,
      leakedWindowClassCount: 0,
      leakedHimcCount: 0,
      cleanupComplete: true,
    },
  };
  if (options.apply) {
    options.apply(observation);
  }
  return observation;
}

export function makeTsfOnlyObservation(options = {}) {
  return makeObservation({
    cursorReported: options.cursorReported ?? true,
    cursorPosition: options.cursorPosition ?? 0,
    externalPresent: true,
    apply: observation => {
      const external = observation.externalSession;
      external.loadedLayouts.find(layout => layout.languageIdHex === "0411").imeFileName =
        "";
      external.currentKeyboardLayoutImeFileName = "";
      external.loadedImeLayoutCount = 0;
      external.tsfProfilesObserved = [
        {
          profileType: "input-processor",
          langIdHex: "0411",
          clsid: "03B5835F-F03C-411B-9CE2-AA23E1171E36",
          profileGuid: "A76C93D9-5523-4E90-AAFA-4DB112F9AC76",
          categoryGuid: "34745C63-B2F0-4784-8B67-5E12C8701A31",
          active: true,
          description: "Microsoft IME",
        },
      ];
      external.tsfProfileCount = 1;
      external.activeInputProcessorProfileCount = 1;
      observation.himc.requestedCompositionString = COMPOSITION_STRING;
      observation.himc.observedCompositionString = "";
      observation.himc.compositionStringEqual = false;
      observation.himc.observedUtf16UnitCount = 0;
      observation.himc.observedUtf16ByteCount = 0;
      if (typeof options.apply === "function") {
        options.apply(observation);
      }
    },
  });
}

export function makeNativeReport(options = {}) {
  const status = options.status ?? "passed";
  return {
    schemaVersion: NATIVE_REPORT_SCHEMA_VERSION,
    kind: NATIVE_REPORT_KIND,
    platform: "windows",
    route: ROUTE,
    source: PROBE_SOURCE,
    buildRoute: BUILD_ROUTE,
    evidenceBoundary: EVIDENCE_BOUNDARY,
    status,
    reason:
      options.reason ??
      (status === "passed"
        ? PASSED_REASON
        : status === "skipped"
          ? PROBE_SKIP_STAGES["windows-composition-ime"]
          : "native probe failed"),
    observation:
      options.observation === undefined
        ? status === "passed"
          ? makeObservation()
          : null
        : clone(options.observation),
  };
}

export function makeBuildReport(options = {}) {
  const status = options.status ?? "passed";
  const skippedStage = status === "skipped"
    ? (options.skippedStage ?? "windows-host")
    : null;
  const reason = status === "skipped"
    ? BUILD_SKIP_STAGES[skippedStage]
    : status === "passed"
      ? BUILD_PASSED_REASON
      : (options.reason ?? "Windows IMM32 composition probe build failed");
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
      status,
      compiler: "cl.exe",
      linker: "link.exe",
      engineSource: ENGINE_SOURCE,
      shimSource: SHIM_SOURCE,
      probeSource: PROBE_SOURCE,
      executable: PROBE_EXECUTABLE,
      executableBuilt: status === "passed",
      linked: status === "passed",
      systemLibraries: [...EXPECTED_SYSTEM_LIBRARIES],
      log: "artifacts/ime-windows/native/build.log",
    },
    environment: clone(options.environment ?? makeEnvironment()),
    generatedAt: options.generatedAt ?? "2026-12-30T00:00:00.000Z",
    skippedStage,
    failureStage: status === "failed" ? (options.failureStage ?? "compile") : null,
    claims: clone(ALL_FALSE_CLAIMS),
  };
}

function repeatMetadata({
  requestedCount = EXPECTED_REPEAT_RUN_COUNT,
  attemptedRuns = EXPECTED_REPEAT_RUN_COUNT,
  passedRuns = EXPECTED_REPEAT_RUN_COUNT,
  identical = true,
  observationFieldsIdentical = true,
  checksumIdentical = true,
} = {}) {
  return {
    requestedCount,
    attemptedRuns,
    passedRuns,
    identical,
    observationFieldsIdentical,
    checksumIdentical,
  };
}

export function makePassedRun(options = {}) {
  const runIndex = options.runIndex ?? 1;
  const observation = clone(options.observation ?? makeObservation());
  const checksum = options.observationChecksum ?? observationChecksum(observation);
  const artifactDir = options.artifactDir ?? "artifacts/ime-windows/run-a";
  const runDir = `${artifactDir}/run-${runIndex}`;
  return {
    runIndex,
    status: options.status ?? "passed",
    reason: options.reason ?? PASSED_REASON,
    observation,
    observationChecksum: checksum,
    exitCode: options.exitCode ?? 0,
    signal: options.signal ?? null,
    timedOut: options.timedOut ?? false,
    executable: options.executable ?? PROBE_EXECUTABLE,
    artifactDir: runDir,
    nativeJsonPath: `${runDir}/native-report.json`,
    stdoutLog: `${runDir}/stdout.log`,
    stderrLog: `${runDir}/stderr.log`,
  };
}

export function makePassedReport(options = {}) {
  const runs = options.runs
    ? clone(options.runs)
    : [
        makePassedRun({ runIndex: 1, observation: options.observation }),
        makePassedRun({ runIndex: 2, observation: options.observation }),
      ];
  const observation = clone(
    options.observation ?? runs[0].observation ?? makeObservation(),
  );
  const checksum = observationChecksum(observation);
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform: "windows",
    status: "passed",
    reason: PASSED_REASON,
    route: ROUTE,
    probeSource: PROBE_SOURCE,
    shimSource: SHIM_SOURCE,
    engineSource: ENGINE_SOURCE,
    buildRoute: BUILD_ROUTE,
    evidenceBoundary: EVIDENCE_BOUNDARY,
    observation,
    observationChecksum: checksum,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksumScope: CHECKSUM_SCOPE,
    repeat: repeatMetadata(),
    claims: clone(PASSED_CLAIMS),
    runs,
    artifactDir: options.artifactDir ?? "artifacts/ime-windows/run-a",
    environment: clone(options.environment ?? makeEnvironment()),
    generatedAt: options.generatedAt ?? "2026-12-30T00:00:00.000Z",
    command: options.command ??
      `node ${ROUTE} --repeat 2 --out artifacts/ime-windows/report.json`,
    skippedStage: null,
    failureStage: null,
  };
}

export function makeSkippedReport(options = {}) {
  const skippedStage = options.skippedStage ?? "windows-host";
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform: "windows",
    status: "skipped",
    reason: ALL_SKIP_STAGES[skippedStage],
    route: ROUTE,
    probeSource: PROBE_SOURCE,
    shimSource: SHIM_SOURCE,
    engineSource: ENGINE_SOURCE,
    buildRoute: BUILD_ROUTE,
    evidenceBoundary: EVIDENCE_BOUNDARY,
    observation: null,
    observationChecksum: null,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksumScope: CHECKSUM_SCOPE,
    repeat: repeatMetadata({
      attemptedRuns: 0,
      passedRuns: 0,
      identical: false,
      observationFieldsIdentical: false,
      checksumIdentical: false,
    }),
    claims: clone(ALL_FALSE_CLAIMS),
    runs: [],
    artifactDir: options.artifactDir ?? "artifacts/ime-windows/run-a",
    environment: clone(options.environment ?? makeEnvironment()),
    generatedAt: options.generatedAt ?? "2026-12-30T00:00:00.000Z",
    command: options.command ??
      `node ${ROUTE} --repeat 2 --out artifacts/ime-windows/report.json`,
    skippedStage,
    failureStage: null,
  };
}

export function makeSkippedEvidenceRun(options = {}) {
  const runIndex = options.runIndex ?? 1;
  const observation = clone(options.observation ?? makeTsfOnlyObservation());
  const checksum = options.observationChecksum ?? observationChecksum(observation);
  const artifactDir = options.artifactDir ?? "artifacts/ime-windows/run-a";
  const runDir = `${artifactDir}/run-${runIndex}`;
  return {
    runIndex,
    status: options.status ?? "skipped",
    reason: options.reason ?? TSF_ONLY_COMPOSITION_SKIP_REASON,
    observation,
    observationChecksum: checksum,
    exitCode: options.exitCode ?? 0,
    signal: options.signal ?? null,
    timedOut: options.timedOut ?? false,
    executable: options.executable ?? PROBE_EXECUTABLE,
    artifactDir: runDir,
    nativeJsonPath: `${runDir}/native-report.json`,
    stdoutLog: `${runDir}/stdout.log`,
    stderrLog: `${runDir}/stderr.log`,
  };
}

export function makeTsfOnlySkippedReport(options = {}) {
  const runs = options.runs
    ? clone(options.runs)
    : [
        makeSkippedEvidenceRun({
          runIndex: 1,
          observation: options.observation,
          artifactDir: options.artifactDir,
        }),
        makeSkippedEvidenceRun({
          runIndex: 2,
          observation: options.observation,
          artifactDir: options.artifactDir,
        }),
      ];
  const observation = clone(
    options.observation ?? runs[0].observation ?? makeTsfOnlyObservation(),
  );
  const checksum = observationChecksum(observation);
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform: "windows",
    status: "skipped",
    reason: TSF_ONLY_COMPOSITION_SKIP_REASON,
    route: ROUTE,
    probeSource: PROBE_SOURCE,
    shimSource: SHIM_SOURCE,
    engineSource: ENGINE_SOURCE,
    buildRoute: BUILD_ROUTE,
    evidenceBoundary: EVIDENCE_BOUNDARY,
    observation,
    observationChecksum: checksum,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksumScope: CHECKSUM_SCOPE,
    repeat: repeatMetadata({
      attemptedRuns: 2,
      passedRuns: 0,
      identical: true,
      observationFieldsIdentical: true,
      checksumIdentical: true,
    }),
    claims: clone(ALL_FALSE_CLAIMS),
    runs,
    artifactDir: options.artifactDir ?? "artifacts/ime-windows/run-a",
    environment: clone(options.environment ?? makeEnvironment()),
    generatedAt: options.generatedAt ?? "2026-12-30T00:00:00.000Z",
    command: options.command ??
      `node ${ROUTE} --repeat 2 --out artifacts/ime-windows/report.json`,
    skippedStage: "windows-composition-ime",
    failureStage: null,
  };
}

export function makeFailedReport(options = {}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform: "windows",
    status: "failed",
    reason: options.reason ?? "Windows hidden-window IMM32 composition probe failed",
    route: ROUTE,
    probeSource: PROBE_SOURCE,
    shimSource: SHIM_SOURCE,
    engineSource: ENGINE_SOURCE,
    buildRoute: BUILD_ROUTE,
    evidenceBoundary: EVIDENCE_BOUNDARY,
    observation: null,
    observationChecksum: null,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksumScope: CHECKSUM_SCOPE,
    repeat: options.repeat ?? repeatMetadata({
      attemptedRuns: 0,
      passedRuns: 0,
      identical: false,
      observationFieldsIdentical: false,
      checksumIdentical: false,
    }),
    claims: clone(ALL_FALSE_CLAIMS),
    runs: options.runs ?? [],
    artifactDir: options.artifactDir ?? "artifacts/ime-windows/run-a",
    environment: clone(options.environment ?? makeEnvironment()),
    generatedAt: options.generatedAt ?? "2026-12-30T00:00:00.000Z",
    command: options.command ??
      `node ${ROUTE} --repeat 2 --out artifacts/ime-windows/report.json`,
    skippedStage: null,
    failureStage: options.failureStage ?? "native-probe",
  };
}
