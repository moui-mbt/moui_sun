import {
  makeVersions,
} from "./windows-roundtrip-fixture.mjs";
import {
  CHECKSUM_ALGORITHM,
  CLEAR_BOUNDARY_FLAGS,
  CLEANUP_EXPECTED,
  CLIENT_ATTACHMENT_EXPECTED,
  CLIENT_EXECUTABLE,
  CLIENT_IPC_PASSED_EXPECTED,
  CLIENT_IPC_REPORT_KEYS,
  CLIENT_NAVIGATION_EXPECTED,
  CLIENT_PROPERTY_EXPECTED,
  CLIENT_INVOKE_PATTERN_EXPECTED,
  CLIENT_TOGGLE_PATTERN_EXPECTED,
  CLIENT_VALUE_PATTERN_EXPECTED,
  CLIENT_ROOT_UNAVAILABLE_PATTERN_EXPECTED,
  EVIDENCE_BOUNDARY,
  EXPECTED_TREE_NODES,
  HOST_EXECUTABLE,
  HOST_PROVIDER_EXPECTED,
  PASSED_DIAGNOSTICS,
  PASSED_REASON,
  PROCESS_SEPARATION_EXPECTED,
  RAW_REPORT_KIND,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  REQUIRED_BOUNDARY_FLAGS,
  SERVER_ACTION_QUEUE_EXPECTED,
  clientAttachmentSkipDiagnostics,
  clientAttachmentSkipReason,
  clientIpcSkipExpected,
  observationChecksum,
  probeCommandForRun,
} from "../../scripts/accessibility-desktop/windows-uia-separate-client-report-schema.mjs";

const clone = value => structuredClone(value);

export const RUN_PROCESSES = Object.freeze({
  "run-1": Object.freeze({
    hostProcessId: 5001,
    clientProcessId: 5002,
    hostHwndDecimal: "123456",
    hostHwndHex: "0x000000000001e240",
    providerReturnResultHex: "0x0000000000001234",
  }),
  "run-2": Object.freeze({
    hostProcessId: 6001,
    clientProcessId: 6002,
    hostHwndDecimal: "234567",
    hostHwndHex: "0x0000000000039447",
    providerReturnResultHex: "0x0000000000005678",
  }),
});

export const SKIP_CLEANUP_REASON =
  "FAIL: cleanup incomplete: client process exit could not be confirmed within the bounded wait";

function runData(runId) {
  const data = RUN_PROCESSES[runId];
  if (!data) {
    throw new Error(`unknown separate-client run id: ${runId}`);
  }
  return data;
}

export function makeHostHwnd(runId = "run-1") {
  const data = runData(runId);
  return {
    decimal: data.hostHwndDecimal,
    hex: data.hostHwndHex,
  };
}

export function makeClientIpc({
  runId = "run-1",
  rootInvokeGetPatternHr = "S_OK",
} = {}) {
  const data = runData(runId);
  const base = clone(CLIENT_IPC_PASSED_EXPECTED);
  base.clientProcessId = data.clientProcessId;
  base.serverProcessId = data.hostProcessId;
  base.hostHwndDecimal = data.hostHwndDecimal;
  base.hostHwndHex = data.hostHwndHex;
  base.rootInvokeGetPatternHr = rootInvokeGetPatternHr;
  const ipc = {};
  for (const key of CLIENT_IPC_REPORT_KEYS) {
    ipc[key] = base[key];
  }
  return ipc;
}

export function makeAttachmentSkipClientIpc({
  runId = "run-1",
  elementFromHandleHr = "UIA_E_NOTSUPPORTED",
} = {}) {
  const data = runData(runId);
  const base = clone(clientIpcSkipExpected(elementFromHandleHr));
  base.clientProcessId = data.clientProcessId;
  base.serverProcessId = data.hostProcessId;
  base.hostHwndDecimal = data.hostHwndDecimal;
  base.hostHwndHex = data.hostHwndHex;
  const ipc = {};
  for (const key of CLIENT_IPC_REPORT_KEYS) {
    ipc[key] = base[key];
  }
  return ipc;
}

function makeEnvironmentFromIpc(runId, clientIpc, diagnostics) {
  const data = runData(runId);
  const hostHwnd = makeHostHwnd(runId);
  return {
    platform: "windows",
    hostExecutable: HOST_EXECUTABLE,
    hostProcessId: data.hostProcessId,
    providerInProcess: true,
    hostHwnd: clone(hostHwnd),
    hostWindowCreateObserved: true,
    wmGetObjectObserved: true,
    providerReturnObserved: true,
    providerReturnResultHex: data.providerReturnResultHex,
    separateUiaClientProcess: true,
    clientExecutable: CLIENT_EXECUTABLE,
    clientProcessId: data.clientProcessId,
    clientLaunched: true,
    clientExitCode: 0,
    clientExecutableVerified: true,
    clientDistinctProcess: true,
    clientReportedServerExecutable: HOST_EXECUTABLE,
    clientReportedServerProcessId: data.hostProcessId,
    clientReportedHostHwnd: clone(hostHwnd),
    clientIpc: clone(clientIpc),
    separateInspectorProcess: false,
    separateScreenReaderProcess: false,
    cleanupComplete: true,
    enumerationAttempted: true,
    diagnostics: clone(diagnostics),
  };
}

export function makePassedEnvironment({
  runId = "run-1",
  rootInvokeGetPatternHr = "S_OK",
} = {}) {
  return makeEnvironmentFromIpc(
    runId,
    makeClientIpc({ runId, rootInvokeGetPatternHr }),
    PASSED_DIAGNOSTICS,
  );
}

export function makeAttachmentSkipEnvironment({
  runId = "run-1",
  elementFromHandleHr = "UIA_E_NOTSUPPORTED",
} = {}) {
  return makeEnvironmentFromIpc(
    runId,
    makeAttachmentSkipClientIpc({ runId, elementFromHandleHr }),
    clientAttachmentSkipDiagnostics(elementFromHandleHr),
  );
}

export function makeObservation({
  runId = "run-1",
  rootInvokeGetPatternHr = "S_OK",
} = {}) {
  return {
    versions: clone(makeVersions()),
    hostProvider: clone(HOST_PROVIDER_EXPECTED),
    processSeparation: clone(PROCESS_SEPARATION_EXPECTED),
    clientAttachment: clone(CLIENT_ATTACHMENT_EXPECTED),
    clientProperties: clone(CLIENT_PROPERTY_EXPECTED),
    clientFragmentNavigation: clone(CLIENT_NAVIGATION_EXPECTED),
    clientPatterns: {
      invoke: clone(CLIENT_INVOKE_PATTERN_EXPECTED),
      toggle: clone(CLIENT_TOGGLE_PATTERN_EXPECTED),
      value: clone(CLIENT_VALUE_PATTERN_EXPECTED),
      rootInvokeUnavailable: {
        ...clone(CLIENT_ROOT_UNAVAILABLE_PATTERN_EXPECTED),
        getCurrentPatternAsHr: rootInvokeGetPatternHr,
      },
    },
    actionQueue: clone(SERVER_ACTION_QUEUE_EXPECTED),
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
    cleanup: clone(CLEANUP_EXPECTED),
    flags: clone(REQUIRED_BOUNDARY_FLAGS),
  };
}

export function makeAttachmentSkipObservation({
  runId = "run-2",
  elementFromHandleHr = "UIA_E_NOTSUPPORTED",
} = {}) {
  return {
    versions: clone(makeVersions()),
    hostProvider: clone(HOST_PROVIDER_EXPECTED),
    processSeparation: clone(PROCESS_SEPARATION_EXPECTED),
    clientAttachment: {
      ...clone(CLIENT_ATTACHMENT_EXPECTED),
      enumerationAttempted: true,
      elementFromHandleHr,
      elementReturned: false,
    },
    clientProperties: null,
    clientFragmentNavigation: null,
    clientPatterns: null,
    actionQueue: null,
    engineTree: null,
    cleanup: clone(CLEANUP_EXPECTED),
    flags: clone(CLEAR_BOUNDARY_FLAGS),
  };
}

export function makePassedReport({
  runId = "run-1",
  generatedAt = "2026-12-31T00:00:00.000Z",
  rootInvokeGetPatternHr = "S_OK",
  observation = makeObservation({ runId, rootInvokeGetPatternHr }),
  environment = makePassedEnvironment({ runId, rootInvokeGetPatternHr }),
  reason = PASSED_REASON,
  ...overrides
} = {}) {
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
    enumerationAttempted: true,
    environment: clone(environment),
    observation: clone(observation),
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksum: observationChecksum(observation),
    claims: clone(observation.flags),
    screenReaderObserved: false,
    inspectorObserved: false,
    ...overrides,
  };
}

export function makeAttachmentSkipReport({
  runId = "run-1",
  generatedAt = "2026-12-31T00:00:00.000Z",
  elementFromHandleHr = "UIA_E_NOTSUPPORTED",
  environment = makeAttachmentSkipEnvironment({ runId, elementFromHandleHr }),
  observation = makeAttachmentSkipObservation({ runId, elementFromHandleHr }),
  ...overrides
} = {}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    status: "skipped",
    evidenceBoundary: EVIDENCE_BOUNDARY,
    generatedAt,
    runId,
    stage: "client-attachment",
    reason: clientAttachmentSkipReason(elementFromHandleHr),
    command: probeCommandForRun(runId),
    enumerationAttempted: true,
    environment: clone(environment),
    observation: clone(observation),
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksum: null,
    claims: clone(CLEAR_BOUNDARY_FLAGS),
    screenReaderObserved: false,
    inspectorObserved: false,
    ...overrides,
  };
}

export function makePreEnumerationSkipReport({
  runId = "run-1",
  generatedAt = "2026-12-31T00:00:00.000Z",
  stage = "uia-runtime",
  reason = "SKIP: UIAutomationCore.dll is unavailable on this Windows host",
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
    enumerationAttempted: false,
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
  generatedAt = "2026-12-31T00:00:00.000Z",
  stage = "cleanup",
  reason = SKIP_CLEANUP_REASON,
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
    enumerationAttempted: false,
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
  rootInvokeGetPatternHr = "S_OK",
  environment = makePassedEnvironment({ runId: "run-1", rootInvokeGetPatternHr }),
  observation = makeObservation({ runId: "run-1", rootInvokeGetPatternHr }),
  reason = PASSED_REASON,
  ...overrides
} = {}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: RAW_REPORT_KIND,
    probeCode: 1,
    status: "passed",
    stage: null,
    reason,
    enumerationAttempted: true,
    environment: clone(environment),
    observation: clone(observation),
    ...overrides,
  };
}

export function makeRawAttachmentSkip({
  runId = "run-1",
  elementFromHandleHr = "UIA_E_NOTSUPPORTED",
  environment = makeAttachmentSkipEnvironment({ runId, elementFromHandleHr }),
  observation = makeAttachmentSkipObservation({ runId, elementFromHandleHr }),
  ...overrides
} = {}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: RAW_REPORT_KIND,
    probeCode: 2,
    status: "skipped",
    stage: "client-attachment",
    reason: clientAttachmentSkipReason(elementFromHandleHr),
    enumerationAttempted: true,
    environment: clone(environment),
    observation: clone(observation),
    ...overrides,
  };
}

export function makeRawFailed({
  stage = "cleanup",
  reason = SKIP_CLEANUP_REASON,
  enumerationAttempted = false,
  ...overrides
} = {}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: RAW_REPORT_KIND,
    probeCode: 3,
    status: "failed",
    stage,
    reason,
    enumerationAttempted,
    environment: null,
    observation: null,
    ...overrides,
  };
}

export function makeRawPreEnumerationSkip({
  stage = "uia-runtime",
  reason = "SKIP: UIAutomationCore.dll is unavailable on this Windows host",
  ...overrides
} = {}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: RAW_REPORT_KIND,
    probeCode: 2,
    status: "skipped",
    stage,
    reason,
    enumerationAttempted: false,
    environment: null,
    observation: null,
    ...overrides,
  };
}
