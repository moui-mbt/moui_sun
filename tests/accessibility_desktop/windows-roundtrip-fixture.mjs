import {
  ACTION_QUEUE_EXPECTED,
  CHECKSUM_ALGORITHM,
  CLEAR_BOUNDARY_FLAGS,
  EVIDENCE_BOUNDARY,
  EXPECTED_TREE_NODES,
  FRAGMENT_NAVIGATION_EXPECTED,
  HOST_BOUNDARY_EXPECTED,
  INVOKE_PATTERN_EXPECTED,
  PASSED_REASON,
  PROVIDER_PROPERTY_EXPECTED,
  QUERY_INTERFACE_EXPECTED,
  RAW_REPORT_KIND,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  REQUIRED_BOUNDARY_FLAGS,
  ROOT_UNAVAILABLE_PATTERN_EXPECTED,
  TOGGLE_PATTERN_EXPECTED,
  VALUE_PATTERN_EXPECTED,
  observationChecksum,
  probeCommandForRun,
} from "../../scripts/accessibility-desktop/windows-uia-report-schema.mjs";

const clone = value => structuredClone(value);

export const PASS_REASON = PASSED_REASON;
export const SKIP_REASON =
  "SKIP: UIAutomationCore.dll is unavailable on this Windows host (Win32 error 0x0000007E); the Windows UI Automation runtime is unavailable on this host";
export const FAIL_REASON =
  "FAIL: IInvokeProvider::Invoke returned E_FAIL and shared engine action count was 0, expected 1";

export function makeEnvironment(processId = 4242) {
  return {
    platform: "windows",
    probeProcess: "windows-uia-roundtrip-probe.exe",
    processId,
    providerInProcess: true,
    separateUiaClientProcess: false,
    separateInspectorProcess: false,
    separateScreenReaderProcess: false,
    cleanupComplete: true,
  };
}

export function makeVersions() {
  return {
    windows: {
      productName: "Windows Server 2022 Datacenter",
      displayVersion: "21H2",
      version: "10.0.20348",
      build: "20348.174",
      architecture: "x64",
    },
    com: {
      initialized: true,
      apartment: "STA",
      coInitializeExResult: "S_OK",
      oleaut32: {
        dllName: "OleAut32.dll",
        loadable: true,
        fileVersion: "10.0.19041.1",
        modulePath: "C:\\Windows\\System32\\OleAut32.dll",
      },
    },
    uiautomationCore: {
      dllName: "UIAutomationCore.dll",
      loadable: true,
      fileVersion: "7.0.19041.1",
      productVersion: "7.0.19041.1",
      modulePath: "C:\\Windows\\System32\\UIAutomationCore.dll",
    },
  };
}

export function makeObservation(overrides = {}) {
  return {
    versions: makeVersions(),
    queryInterface: clone(QUERY_INTERFACE_EXPECTED),
    providerProperties: clone(PROVIDER_PROPERTY_EXPECTED),
    fragmentNavigation: clone(FRAGMENT_NAVIGATION_EXPECTED),
    patterns: {
      invoke: clone(INVOKE_PATTERN_EXPECTED),
      toggle: clone(TOGGLE_PATTERN_EXPECTED),
      value: clone(VALUE_PATTERN_EXPECTED),
      rootInvokeUnavailable: clone(ROOT_UNAVAILABLE_PATTERN_EXPECTED),
    },
    actionQueue: clone(ACTION_QUEUE_EXPECTED),
    engineTree: {
      revisionBefore: 1,
      revisionAfter: 1,
      publishCountBefore: 1,
      publishCountAfter: 1,
      nodeCountBefore: 4,
      nodeCountAfter: 4,
      unchanged: true,
      before: clone(EXPECTED_TREE_NODES),
      after: clone(EXPECTED_TREE_NODES),
    },
    hostBoundary: clone(HOST_BOUNDARY_EXPECTED),
    flags: clone(REQUIRED_BOUNDARY_FLAGS),
    ...overrides,
  };
}

export function makePassedReport({
  runId = "run-1",
  generatedAt = "2026-12-30T00:00:00.000Z",
  observation = makeObservation(),
  environment = makeEnvironment(runId === "run-2" ? 4243 : 4242),
  reason = PASS_REASON,
  ...overrides
} = {}) {
  const flags = observation.flags;
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    status: "passed",
    evidenceBoundary: EVIDENCE_BOUNDARY,
    generatedAt,
    runId,
    stage: null,
    reason,
    command: probeCommandForRun(runId),
    environment: clone(environment),
    observation: clone(observation),
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksum: observationChecksum(observation),
    claims: clone(flags),
    screenReaderObserved: false,
    inspectorObserved: false,
    ...overrides,
  };
}

export function makeSkippedReport({
  runId = "run-1",
  generatedAt = "2026-12-30T00:00:00.000Z",
  stage = "uia-runtime",
  reason = SKIP_REASON,
  ...overrides
} = {}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    status: "skipped",
    evidenceBoundary: EVIDENCE_BOUNDARY,
    generatedAt,
    runId,
    stage,
    reason,
    command: probeCommandForRun(runId),
    environment: null,
    observation: null,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksum: null,
    claims: clone(CLEAR_BOUNDARY_FLAGS),
    screenReaderObserved: false,
    inspectorObserved: false,
    ...overrides,
  };
}

export function makeFailedReport({
  runId = "run-1",
  generatedAt = "2026-12-30T00:00:00.000Z",
  stage = "invoke",
  reason = FAIL_REASON,
  ...overrides
} = {}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    status: "failed",
    evidenceBoundary: EVIDENCE_BOUNDARY,
    generatedAt,
    runId,
    stage,
    reason,
    command: probeCommandForRun(runId),
    environment: null,
    observation: null,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksum: null,
    claims: clone(CLEAR_BOUNDARY_FLAGS),
    screenReaderObserved: false,
    inspectorObserved: false,
    ...overrides,
  };
}

export function makeRawPassed({
  observation = makeObservation(),
  environment = makeEnvironment(4242),
  reason = PASS_REASON,
  ...overrides
} = {}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: RAW_REPORT_KIND,
    probeCode: 1,
    status: "passed",
    stage: null,
    reason,
    environment: clone(environment),
    observation: clone(observation),
    ...overrides,
  };
}

export function makeRawSkipped({
  stage = "uia-runtime",
  reason = SKIP_REASON,
  ...overrides
} = {}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: RAW_REPORT_KIND,
    probeCode: 2,
    status: "skipped",
    stage,
    reason,
    environment: null,
    observation: null,
    ...overrides,
  };
}

export function makeRawFailed({
  stage = "invoke",
  reason = FAIL_REASON,
  ...overrides
} = {}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: RAW_REPORT_KIND,
    probeCode: 3,
    status: "failed",
    stage,
    reason,
    environment: null,
    observation: null,
    ...overrides,
  };
}
