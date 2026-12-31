import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  CLEAR_BOUNDARY_FLAGS,
  EVIDENCE_BOUNDARY,
  REPORT_KIND,
  REQUIRED_BOUNDARY_FLAGS,
  observationChecksum,
} from "../../scripts/accessibility-desktop/windows-uia-separate-client-report-schema.mjs";
import {
  compareWindowsUiaSeparateClientReports,
  validateWindowsUiaSeparateClientRawReport,
  validateWindowsUiaSeparateClientReport,
} from "../../scripts/accessibility-desktop/validate-windows-uia-separate-client-report.mjs";
import {
  validateWindowsUiaReport,
} from "../../scripts/accessibility-desktop/validate-windows-uia-report.mjs";
import {
  PASS_REASON as LEGACY_PASS_REASON,
  makePassedReport as makeLegacyPassedReport,
  makeRawPassed as makeLegacyRawPassed,
} from "./windows-roundtrip-fixture.mjs";
import {
  SKIP_CLEANUP_REASON,
  makeAttachmentSkipReport,
  makeFailedReport,
  makeObservation,
  makePassedEnvironment,
  makePassedReport,
  makePreEnumerationSkipReport,
  makeRawAttachmentSkip,
  makeRawFailed,
  makeRawPassed,
  makeRawPreEnumerationSkip,
} from "./windows-separate-client-fixture.mjs";

const scriptPath = fileURLToPath(
  new URL(
    "../../scripts/accessibility-desktop/validate-windows-uia-separate-client-report.mjs",
    import.meta.url,
  ),
);
const genericValidatorPath = fileURLToPath(
  new URL("../../scripts/accessibility-desktop/validate-report.mjs", import.meta.url),
);

function invalidReportIncluding(report, fragment) {
  const result = validateWindowsUiaSeparateClientReport(report);
  assert.equal(result.valid, false);
  assert.ok(
    result.errors.some(error => error.includes(fragment)),
    `expected an error containing ${JSON.stringify(fragment)}; got ${JSON.stringify(result.errors)}`,
  );
  return result;
}

function invalidRawIncluding(raw, fragment) {
  const result = validateWindowsUiaSeparateClientRawReport(raw);
  assert.equal(result.valid, false);
  assert.ok(
    result.errors.some(error => error.includes(fragment)),
    `expected an error containing ${JSON.stringify(fragment)}; got ${JSON.stringify(result.errors)}`,
  );
  return result;
}

function recomputeChecksum(report) {
  report.checksum = observationChecksum(report.observation);
  return report;
}

test("pins the separate-client boundary and excludes ephemeral identities from checksum", () => {
  assert.equal(
    EVIDENCE_BOUNDARY,
    "windows-uia-attached-host-hwnd-separate-uia-client-process-query-invoke-not-inspector-not-screen-reader-not-physical-desktop-L3",
  );
  assert.equal(
    REPORT_KIND,
    "moui-sun-accessibility-windows-uia-separate-client-roundtrip",
  );
  assert.deepEqual(REQUIRED_BOUNDARY_FLAGS, {
    platformAccessibilityRoundtripObserved: true,
    uiaClientObserved: true,
    screenReaderObserved: false,
    inspectorObserved: false,
    hostHwndAttached: true,
    osFocusDelivered: false,
    physicalDesktopL3Observed: false,
    timingClaimed: false,
    gatePassClaimed: false,
    superiorityClaimed: false,
  });
  assert.deepEqual(CLEAR_BOUNDARY_FLAGS, {
    platformAccessibilityRoundtripObserved: false,
    uiaClientObserved: false,
    screenReaderObserved: false,
    inspectorObserved: false,
    hostHwndAttached: false,
    osFocusDelivered: false,
    physicalDesktopL3Observed: false,
    timingClaimed: false,
    gatePassClaimed: false,
    superiorityClaimed: false,
  });

  const first = makePassedReport({ runId: "run-1" });
  const second = makePassedReport({ runId: "run-2" });
  assert.notEqual(first.environment.hostProcessId, second.environment.hostProcessId);
  assert.notEqual(first.environment.clientProcessId, second.environment.clientProcessId);
  assert.notEqual(first.environment.hostHwnd.hex, second.environment.hostHwnd.hex);
  assert.notEqual(
    first.environment.providerReturnResultHex,
    second.environment.providerReturnResultHex,
  );
  assert.equal(first.checksum, "10687693381233364112");
  assert.equal(first.checksum, second.checksum);
  assert.equal(
    first.checksum,
    observationChecksum(second.observation),
  );
});

test("accepts passed reports and honest SKIP variants, but rejects normalized failures", () => {
  assert.deepEqual(validateWindowsUiaSeparateClientReport(makePassedReport()), {
    valid: true,
    status: "passed",
    errors: [],
  });
  assert.deepEqual(
    validateWindowsUiaSeparateClientRawReport(makeRawPassed()),
    { valid: true, status: "passed", errors: [] },
  );

  for (const elementFromHandleHr of [
    "S_OK",
    "S_FALSE",
    "E_FAIL",
    "UIA_E_ELEMENTNOTAVAILABLE",
    "UIA_E_NOTSUPPORTED",
    "UIA_E_TIMEOUT",
    "RPC_E_CALL_FAILED",
    "RPC_E_TIMEOUT",
  ]) {
    const report = makeAttachmentSkipReport({
      runId: "run-1",
      elementFromHandleHr,
    });
    assert.equal(validateWindowsUiaSeparateClientReport(report).valid, true);
    assert.equal(report.stage, "client-attachment");
    assert.equal(report.enumerationAttempted, true);
    assert.equal(report.checksum, null);
    assert.deepEqual(report.claims, CLEAR_BOUNDARY_FLAGS);

    const raw = makeRawAttachmentSkip({
      runId: "run-1",
      elementFromHandleHr,
    });
    assert.equal(validateWindowsUiaSeparateClientRawReport(raw).valid, true);
    assert.equal(raw.enumerationAttempted, true);
  }

  const pre = makePreEnumerationSkipReport();
  assert.equal(validateWindowsUiaSeparateClientReport(pre).valid, true);
  assert.equal(pre.enumerationAttempted, false);
  assert.equal(validateWindowsUiaSeparateClientRawReport(makeRawPreEnumerationSkip()).valid, true);

  const rawFailed = makeRawFailed();
  assert.deepEqual(validateWindowsUiaSeparateClientRawReport(rawFailed), {
    valid: true,
    status: "failed",
    errors: [],
  });
  const normalizedFailed = validateWindowsUiaSeparateClientReport(makeFailedReport());
  assert.equal(normalizedFailed.valid, false);
  assert.equal(normalizedFailed.status, "failed");
  assert.ok(
    normalizedFailed.errors.some(error =>
      error.includes("failed Windows UIA separate-client round-trip reports"),
    ),
  );
});

test("rejects fabricated client, inspector, screen-reader, OS-focus, and promotion claims", () => {
  const mutations = [
    [report => {
      report.evidenceBoundary =
        "windows-uia-attached-host-hwnd-separate-uia-client-process-physical-desktop-L3";
    }, "report.evidenceBoundary"],
    [report => { report.claims.uiaClientObserved = false; }, "report.claims.uiaClientObserved"],
    [report => { report.claims.screenReaderObserved = true; }, "report.claims.screenReaderObserved"],
    [report => { report.claims.inspectorObserved = true; }, "report.claims.inspectorObserved"],
    [report => { report.claims.osFocusDelivered = true; }, "report.claims.osFocusDelivered"],
    [report => { report.claims.physicalDesktopL3Observed = true; }, "report.claims.physicalDesktopL3Observed"],
    [report => { report.claims.timingClaimed = true; }, "report.claims.timingClaimed"],
    [report => { report.claims.gatePassClaimed = true; }, "report.claims.gatePassClaimed"],
    [report => { report.claims.superiorityClaimed = true; }, "report.claims.superiorityClaimed"],
    [report => { report.claims.hostHwndAttached = false; }, "report.claims.hostHwndAttached"],
    [report => { report.claims.platformAccessibilityRoundtripObserved = false; }, "report.claims.platformAccessibilityRoundtripObserved"],
    [report => { report.claims.extraClaim = true; }, "report.claims.extraClaim"],
    [report => { report.screenReaderObserved = true; }, "screenReaderObserved and report.inspectorObserved"],
    [report => { report.inspectorObserved = true; }, "screenReaderObserved and report.inspectorObserved"],
    [report => { report.enumerationAttempted = false; }, "report.enumerationAttempted"],
  ];
  for (const [mutate, fragment] of mutations) {
    const report = makePassedReport();
    mutate(report);
    invalidReportIncluding(report, fragment);
  }

  for (const flags of [
    { screenReaderObserved: true },
    { inspectorObserved: true },
    { osFocusDelivered: true },
    { physicalDesktopL3Observed: true },
    { timingClaimed: true },
    { gatePassClaimed: true },
    { superiorityClaimed: true },
    { hostHwndAttached: false },
    { uiaClientObserved: false },
  ]) {
    const report = makePassedReport();
    Object.assign(report.observation.flags, flags);
    Object.assign(report.claims, flags);
    recomputeChecksum(report);
    invalidReportIncluding(report, "report.observation.flags");
  }
});

test("requires a real host HWND, distinct client process, and retained-pointer prohibition", () => {
  const mutations = [
    [report => { report.environment.separateUiaClientProcess = false; }, "report.environment.separateUiaClientProcess"],
    [report => { report.environment.providerInProcess = false; }, "report.environment.providerInProcess"],
    [report => { report.environment.hostWindowCreateObserved = false; }, "report.environment.hostWindowCreateObserved"],
    [report => { report.environment.wmGetObjectObserved = false; }, "report.environment.wmGetObjectObserved"],
    [report => { report.environment.providerReturnObserved = false; }, "report.environment.providerReturnObserved"],
    [report => { report.environment.providerReturnResultHex = "0x0000000000000000"; }, "nonzero"],
    [report => { report.environment.clientProcessId = report.environment.hostProcessId; }, "clientProcessId must be distinct"],
    [report => { report.environment.clientExecutableVerified = false; }, "report.environment.clientExecutableVerified"],
    [report => { report.environment.clientDistinctProcess = false; }, "report.environment.clientDistinctProcess"],
    [report => { report.environment.hostHwnd.hex = "0x0000000000039447"; }, "encode the same HWND"],
    [report => { report.environment.hostHwnd.decimal = "0"; }, "nonzero"],
    [report => { report.environment.clientReportedServerExecutable = "windows-uia-roundtrip-probe.exe"; }, "clientReportedServerExecutable"],
    [report => { report.environment.clientReportedServerProcessId = 9999; }, "clientReportedServerProcessId"],
    [report => { report.environment.clientReportedHostHwnd.decimal = "9999"; }, "clientReportedHostHwnd"],
  ];
  for (const [mutate, fragment] of mutations) {
    const report = makePassedReport();
    mutate(report);
    invalidReportIncluding(report, fragment);
  }

  const ipcMutations = [
    [ipc => { ipc.clientProcessId = ipc.serverProcessId; }, "distinct client and server process IDs"],
    [ipc => { ipc.clientProcessId = 9999; }, "clientIpc.clientProcessId"],
    [ipc => { ipc.serverProcessId = 9999; }, "clientIpc.serverProcessId"],
    [ipc => { ipc.hostHwndHex = "0x0000000000039447"; }, "encode the same HWND"],
    [ipc => { ipc.clientExecutable = "windows-uia-roundtrip-probe.exe"; }, "clientExecutable"],
    [ipc => { ipc.serverExecutable = "windows-uia-roundtrip-probe.exe"; }, "serverExecutable"],
    [ipc => { ipc.clientDistinctFromServerProcess = false; }, "clientDistinctFromServerProcess"],
    [ipc => { ipc.clientApi = "retained provider pointer"; }, "clientApi"],
    [ipc => { ipc.retainedProviderPointerCalls = true; }, "retainedProviderPointerCalls"],
    [ipc => { ipc.serverProcessReused = true; }, "serverProcessReused"],
    [ipc => { ipc.elementFromHandleHr = "E_FAIL"; }, "elementFromHandleHr"],
    [ipc => { ipc.elementReturned = false; }, "elementReturned"],
    [ipc => { ipc.rootName = "Fabricated root"; }, "rootName"],
  ];
  for (const [mutate, fragment] of ipcMutations) {
    const report = makePassedReport();
    mutate(report.environment.clientIpc);
    invalidReportIncluding(report, fragment);
  }

  const processMutations = [
    [field => { field.separateUiaClientProcess = false; }, "separateUiaClientProcess"],
    [field => { field.distinctServerClientProcesses = false; }, "distinctServerClientProcesses"],
    [field => { field.clientReportedClientProcessIdMatches = false; }, "clientReportedClientProcessIdMatches"],
    [field => { field.clientReportedHostHwndMatches = false; }, "clientReportedHostHwndMatches"],
    [field => { field.clientUsedUiaClientApi = false; }, "clientUsedUiaClientApi"],
    [field => { field.clientUsedRetainedProviderPointers = true; }, "clientUsedRetainedProviderPointers"],
    [field => { field.clientReusedServerProcess = true; }, "clientReusedServerProcess"],
  ];
  for (const [mutate, fragment] of processMutations) {
    const report = makePassedReport();
    mutate(report.observation.processSeparation);
    recomputeChecksum(report);
    invalidReportIncluding(report, `report.observation.processSeparation.${fragment}`);
  }

  for (const [mutate, fragment] of [
    [attachment => { attachment.elementReturned = false; }, "report.observation.clientAttachment.elementReturned"],
    [attachment => { attachment.elementFromHandleHr = "E_FAIL"; }, "report.observation.clientAttachment.elementFromHandleHr"],
  ]) {
    const report = makePassedReport();
    mutate(report.observation.clientAttachment);
    recomputeChecksum(report);
    invalidReportIncluding(report, fragment);
  }
  for (const [mutate, fragment] of [
    [host => { host.rootHostRawElementProviderNull = true; }, "report.observation.hostProvider.rootHostRawElementProviderNull"],
    [host => { host.setFocusCalled = true; }, "report.observation.hostProvider.setFocusCalled"],
    [host => { host.osFocusDelivered = true; }, "report.observation.hostProvider.osFocusDelivered"],
    [host => { host.hostHwndAttached = false; }, "report.observation.hostProvider.hostHwndAttached"],
  ]) {
    const report = makePassedReport();
    mutate(report.observation.hostProvider);
    recomputeChecksum(report);
    invalidReportIncluding(report, fragment);
  }
});

test("rejects fabricated AutoSetFocus policy and explicit SetFocus claims", () => {
  const policyMutations = [
    [object => { object.autoSetFocusQueryHr = "E_FAIL"; }, "autoSetFocusQueryHr"],
    [object => { object.autoSetFocusBeforeHr = "E_FAIL"; }, "autoSetFocusBeforeHr"],
    [object => { object.autoSetFocusBeforeEnabled = false; }, "autoSetFocusBeforeEnabled"],
    [object => { object.autoSetFocusDisableHr = "E_FAIL"; }, "autoSetFocusDisableHr"],
    [object => { object.autoSetFocusAfterHr = "E_FAIL"; }, "autoSetFocusAfterHr"],
    [object => { object.autoSetFocusAfterEnabled = true; }, "autoSetFocusAfterEnabled"],
    [object => { object.explicitSetFocusCalled = true; }, "explicitSetFocusCalled"],
  ];

  const builders = [
    {
      make: () => makePassedReport(),
      mutate: (report, mutate) => {
        mutate(report.observation.clientAttachment);
        recomputeChecksum(report);
      },
      validate: report => validateWindowsUiaSeparateClientReport(report),
    },
    {
      make: () => makePassedReport(),
      mutate: (report, mutate) => mutate(report.environment.clientIpc),
      validate: report => validateWindowsUiaSeparateClientReport(report),
    },
    {
      make: () => makeAttachmentSkipReport(),
      mutate: (report, mutate) => mutate(report.observation.clientAttachment),
      validate: report => validateWindowsUiaSeparateClientReport(report),
    },
    {
      make: () => makeAttachmentSkipReport(),
      mutate: (report, mutate) => mutate(report.environment.clientIpc),
      validate: report => validateWindowsUiaSeparateClientReport(report),
    },
    {
      make: () => makeRawPassed(),
      mutate: (raw, mutate) => mutate(raw.observation.clientAttachment),
      validate: raw => validateWindowsUiaSeparateClientRawReport(raw),
    },
    {
      make: () => makeRawPassed(),
      mutate: (raw, mutate) => mutate(raw.environment.clientIpc),
      validate: raw => validateWindowsUiaSeparateClientRawReport(raw),
    },
    {
      make: () => makeRawAttachmentSkip(),
      mutate: (raw, mutate) => mutate(raw.observation.clientAttachment),
      validate: raw => validateWindowsUiaSeparateClientRawReport(raw),
    },
    {
      make: () => makeRawAttachmentSkip(),
      mutate: (raw, mutate) => mutate(raw.environment.clientIpc),
      validate: raw => validateWindowsUiaSeparateClientRawReport(raw),
    },
  ];

  for (const [mutate, field] of policyMutations) {
    for (const builder of builders) {
      const report = builder.make();
      builder.mutate(report, mutate);
      const result = builder.validate(report);
      assert.equal(result.valid, false, `${builder.make().status}:${field}`);
      assert.ok(
        result.errors.some(error => error.includes(field)),
        `${field}: expected an error mentioning ${field}; got ${JSON.stringify(result.errors)}`,
      );
    }
  }
});

test("rejects fabricated host root RuntimeId facts and cleanup accounting", () => {
  const cases = [
    [host => { host.rootRuntimeIdNull = false; }, "rootRuntimeIdNull"],
    [host => { host.rootRuntimeIdHr = "E_FAIL"; }, "rootRuntimeIdHr"],
  ];
  for (const [mutate, field] of cases) {
    for (const builder of [
      {
        make: () => makePassedReport(),
        mutate: report => {
          mutate(report.observation.hostProvider);
          recomputeChecksum(report);
        },
        validate: report => validateWindowsUiaSeparateClientReport(report),
      },
      {
        make: () => makeAttachmentSkipReport(),
        mutate: report => mutate(report.observation.hostProvider),
        validate: report => validateWindowsUiaSeparateClientReport(report),
      },
      {
        make: () => makeRawPassed(),
        mutate: raw => mutate(raw.observation.hostProvider),
        validate: raw => validateWindowsUiaSeparateClientRawReport(raw),
      },
      {
        make: () => makeRawAttachmentSkip(),
        mutate: raw => mutate(raw.observation.hostProvider),
        validate: raw => validateWindowsUiaSeparateClientRawReport(raw),
      },
    ]) {
      const report = builder.make();
      builder.mutate(report);
      const result = builder.validate(report);
      assert.equal(result.valid, false, field);
      assert.ok(
        result.errors.some(error => error.includes(field)),
        `${field}: expected an error mentioning ${field}; got ${JSON.stringify(result.errors)}`,
      );
    }
  }
});

test("fails closed when cleanup is incomplete or a SKIP lacks verified enumeration facts", () => {
  const cleanupMutations = [
    [report => { report.environment.cleanupComplete = false; }, "cleanupComplete"],
    [report => { report.observation.cleanup.cleanupComplete = false; }, "cleanup.cleanupComplete"],
    [report => { report.observation.cleanup.clientProcessExited = false; }, "cleanup.clientProcessExited"],
    [report => { report.observation.cleanup.windowClassUnregistered = false; }, "cleanup.windowClassUnregistered"],
    [report => { report.observation.cleanup.wmDestroyDetachObserved = false; }, "cleanup.wmDestroyDetachObserved"],
    [report => {
      report.observation.cleanup.wmDestroyDetachResultHex =
        "0x0000000000001234";
    }, "wmDestroyDetachResultHex"],
    [report => {
      report.observation.cleanup.uiaDisconnectProviderHr = "E_FAIL";
    }, "uiaDisconnectProviderHr"],
    [report => {
      report.observation.cleanup.uiaDisconnectProviderBeforeDestroy = false;
    }, "uiaDisconnectProviderBeforeDestroy"],
    [report => {
      report.observation.cleanup.providerReleaseWaitTimedOut = true;
    }, "providerReleaseWaitTimedOut"],
    [report => {
      report.observation.cleanup.totalRefCountBeforeOwnerRelease = 2;
    }, "totalRefCountBeforeOwnerRelease"],
    [report => {
      report.observation.cleanup.externalReferencesRemaining = 1;
    }, "externalReferencesRemaining"],
    [report => { report.observation.cleanup.comUninitialized = false; }, "cleanup.comUninitialized"],
  ];
  for (const [mutate, fragment] of cleanupMutations) {
    const passed = makePassedReport();
    mutate(passed);
    recomputeChecksum(passed);
    invalidReportIncluding(passed, fragment);

    const skipped = makeAttachmentSkipReport();
    mutate(skipped);
    invalidReportIncluding(skipped, fragment);

    const rawPassed = makeRawPassed();
    mutate(rawPassed);
    invalidRawIncluding(rawPassed, fragment);

    const rawSkip = makeRawAttachmentSkip();
    mutate(rawSkip);
    invalidRawIncluding(rawSkip, fragment);
  }

  for (const [mutate, fragment] of [
    [report => { report.enumerationAttempted = false; }, "enumerationAttempted must be true"],
    [report => { report.environment.enumerationAttempted = false; }, "report.environment.enumerationAttempted"],
    [report => { report.environment.clientIpc.enumerationAttempted = false; }, "clientIpc.enumerationAttempted"],
    [report => { report.environment.clientIpc.elementReturned = true; }, "clientIpc.elementReturned"],
    [report => { report.observation.clientAttachment.elementReturned = true; }, "clientAttachment.elementReturned"],
    [report => {
      report.environment.clientIpc.elementFromHandleHr = "RPC_E_NOT_ALLOWED_HR";
      report.environment.diagnostics[4].result = "RPC_E_NOT_ALLOWED_HR";
      report.reason =
        "SKIP: IUIAutomation::ElementFromHandle returned RPC_E_NOT_ALLOWED_HR";
    }, "elementFromHandleHr must be one of"],
    [report => { report.environment = null; report.observation = null; }, "objects for a client-attachment skip"],
    [report => { report.stage = "uia-runtime"; report.environment = null; report.observation = null; }, "enumerationAttempted must be false"],
  ]) {
    const skipped = makeAttachmentSkipReport();
    mutate(skipped);
    invalidReportIncluding(skipped, fragment);
  }

  for (const [mutate, fragment] of [
    [report => { report.enumerationAttempted = true; }, "enumerationAttempted must be false"],
    [report => { report.environment = makePassedEnvironment(); }, "environment must be null"],
    [report => { report.observation = makeObservation(); }, "observation must be null"],
    [report => { report.stage = "client-attachment"; }, "enumerationAttempted must be true"],
    [report => { report.reason = "runtime missing"; }, "report.reason"],
    [report => { report.stage = "invoke"; }, "report.stage"],
  ]) {
    const skipped = makePreEnumerationSkipReport();
    mutate(skipped);
    invalidReportIncluding(skipped, fragment);
  }

  const cleanupFailure = makeFailedReport({ reason: SKIP_CLEANUP_REASON });
  assert.equal(
    validateWindowsUiaSeparateClientReport(cleanupFailure).valid,
    false,
  );
  assert.match(cleanupFailure.reason, /^FAIL:/);
  assert.equal(validateWindowsUiaSeparateClientRawReport(makeRawFailed({
    stage: "cleanup",
    reason: SKIP_CLEANUP_REASON,
    enumerationAttempted: true,
  })).valid, true);
});

test("repeat comparison normalizes ephemeral values while rejecting identity reuse and observation drift", () => {
  const first = makePassedReport({ runId: "run-1" });
  const second = makePassedReport({ runId: "run-2" });
  assert.deepEqual(compareWindowsUiaSeparateClientReports(first, second), {
    valid: true,
    status: "passed",
    repeatStable: true,
    observationsIdentical: true,
    checksumsEqual: true,
    errors: [],
  });

  const sameRunId = compareWindowsUiaSeparateClientReports(
    makePassedReport({ runId: "run-1" }),
    makePassedReport({ runId: "run-1", environment: makePassedEnvironment({ runId: "run-2" }) }),
  );
  assert.equal(sameRunId.valid, false);
  assert.ok(sameRunId.errors.some(error => error.includes("different runId")));

  for (const key of ["hostProcessId", "clientProcessId"]) {
    const reused = makePassedReport({ runId: "run-2" });
    reused.environment[key] = first.environment[key];
    reused.environment.clientIpc[key === "hostProcessId" ? "serverProcessId" : "clientProcessId"] =
      first.environment[key];
    reused.environment.clientReportedServerProcessId =
      reused.environment.hostProcessId;
    const result = compareWindowsUiaSeparateClientReports(first, reused);
    assert.equal(result.valid, false);
    assert.ok(
      result.errors.some(error => error.includes(`${key} repeated`)),
      JSON.stringify(result.errors),
    );
  }

  const sameHwnd = makePassedReport({ runId: "run-2" });
  sameHwnd.environment.hostHwnd = structuredClone(first.environment.hostHwnd);
  sameHwnd.environment.clientReportedHostHwnd = structuredClone(first.environment.hostHwnd);
  sameHwnd.environment.clientIpc.hostHwndDecimal = first.environment.hostHwnd.decimal;
  sameHwnd.environment.clientIpc.hostHwndHex = first.environment.hostHwnd.hex;
  const hwndResult = compareWindowsUiaSeparateClientReports(first, sameHwnd);
  assert.equal(hwndResult.valid, false);
  assert.ok(hwndResult.errors.some(error => error.includes("distinct ephemeral host HWND")));

  const driftedObservation = makeObservation();
  driftedObservation.clientProperties.button.bounds.height = 35;
  const drifted = makePassedReport({
    runId: "run-2",
    observation: driftedObservation,
  });
  recomputeChecksum(drifted);
  const driftResult = compareWindowsUiaSeparateClientReports(first, drifted);
  assert.equal(driftResult.valid, false);
  assert.ok(driftResult.errors.some(error => error.includes("repeat normalized observations differ")));
  assert.ok(driftResult.errors.some(error => error.includes("repeat checksums differ")));

  const badChecksum = makePassedReport({ runId: "run-2" });
  badChecksum.checksum = "1234567890";
  const checksumResult = compareWindowsUiaSeparateClientReports(first, badChecksum);
  assert.equal(checksumResult.valid, false);
  assert.ok(checksumResult.errors.some(error => error.includes("repeat checksums differ")));

  const rootHrDiffer = makePassedReport({
    runId: "run-2",
    rootInvokeGetPatternHr: "UIA_E_NOTSUPPORTED",
  });
  const rootHrResult = compareWindowsUiaSeparateClientReports(first, rootHrDiffer);
  assert.equal(rootHrResult.valid, false);
  assert.ok(rootHrResult.errors.some(error => error.includes("repeat normalized observations differ")));

  for (const [name, mutate] of [
    ["AutoSetFocus policy", observation => {
      observation.clientAttachment.autoSetFocusAfterEnabled = true;
    }],
    ["cleanup accounting", observation => {
      observation.cleanup.providerReleaseWaitTimedOut = true;
    }],
    ["root runtime ID", observation => {
      observation.hostProvider.rootRuntimeIdNull = false;
    }],
  ]) {
    const changedObservation = makeObservation();
    mutate(changedObservation);
    const changed = makePassedReport({
      runId: "run-2",
      observation: changedObservation,
    });
    assert.notEqual(
      changed.checksum,
      first.checksum,
      `${name} must participate in the normalized observation checksum`,
    );
    const result = compareWindowsUiaSeparateClientReports(first, changed);
    assert.equal(result.valid, false, name);
    assert.ok(
      result.errors.some(error => error.includes("repeat normalized observations differ")),
      `${name}: ${JSON.stringify(result.errors)}`,
    );
    assert.ok(
      result.errors.some(error => error.includes("repeat checksums differ")),
      `${name}: ${JSON.stringify(result.errors)}`,
    );
  }
});

test("attachment-SKIP repeats require stable normalized facts and distinct ephemeral identities", () => {
  const first = makeAttachmentSkipReport({
    runId: "run-1",
    elementFromHandleHr: "UIA_E_NOTSUPPORTED",
  });
  const second = makeAttachmentSkipReport({
    runId: "run-2",
    elementFromHandleHr: "UIA_E_NOTSUPPORTED",
  });
  assert.deepEqual(compareWindowsUiaSeparateClientReports(first, second), {
    valid: true,
    status: "skipped",
    repeatStable: true,
    observationsIdentical: true,
    checksumsEqual: false,
    errors: [],
  });

  const reusedPid = makeAttachmentSkipReport({
    runId: "run-2",
    elementFromHandleHr: "UIA_E_NOTSUPPORTED",
  });
  reusedPid.environment.hostProcessId = first.environment.hostProcessId;
  reusedPid.environment.clientReportedServerProcessId = first.environment.hostProcessId;
  reusedPid.environment.clientIpc.serverProcessId = first.environment.hostProcessId;
  const reusedResult = compareWindowsUiaSeparateClientReports(first, reusedPid);
  assert.equal(reusedResult.valid, false);
  assert.ok(reusedResult.errors.some(error => error.includes("hostProcessId repeated")));

  const reusedHwnd = makeAttachmentSkipReport({
    runId: "run-2",
    elementFromHandleHr: "UIA_E_NOTSUPPORTED",
  });
  reusedHwnd.environment.hostHwnd = structuredClone(first.environment.hostHwnd);
  reusedHwnd.environment.clientReportedHostHwnd = structuredClone(first.environment.hostHwnd);
  reusedHwnd.environment.clientIpc.hostHwndDecimal = first.environment.hostHwnd.decimal;
  reusedHwnd.environment.clientIpc.hostHwndHex = first.environment.hostHwnd.hex;
  const hwndResult = compareWindowsUiaSeparateClientReports(first, reusedHwnd);
  assert.equal(hwndResult.valid, false);
  assert.ok(hwndResult.errors.some(error => error.includes("distinct ephemeral host HWND")));

  const changedHr = makeAttachmentSkipReport({
    runId: "run-2",
    elementFromHandleHr: "UIA_E_TIMEOUT",
  });
  const hrResult = compareWindowsUiaSeparateClientReports(first, changedHr);
  assert.equal(hrResult.valid, false);
  assert.ok(hrResult.errors.some(error => error.includes("skipped observations differ")));

  const changedDiagnostics = makeAttachmentSkipReport({
    runId: "run-2",
    elementFromHandleHr: "UIA_E_NOTSUPPORTED",
  });
  changedDiagnostics.environment.diagnostics[4].detail =
    "incomplete cleanup occurred after enumeration";
  changedDiagnostics.environment.diagnostics[4].outcome = "failed";
  const diagnosticsResult = compareWindowsUiaSeparateClientReports(
    first,
    changedDiagnostics,
  );
  assert.equal(diagnosticsResult.valid, false);
  assert.ok(
    diagnosticsResult.errors.some(error =>
      error.includes("repeat attachment-skip diagnostics differ"),
    ),
  );

  const preEnumStable = compareWindowsUiaSeparateClientReports(
    makePreEnumerationSkipReport({ runId: "run-1" }),
    makePreEnumerationSkipReport({ runId: "run-2" }),
  );
  assert.equal(preEnumStable.valid, true);
  assert.equal(preEnumStable.status, "skipped");
  assert.equal(preEnumStable.repeatStable, false);
  assert.equal(preEnumStable.observationsIdentical, false);
});

test("raw attachment SKIP reports preserve exact HR, identity, diagnostics, and cleanup facts", () => {
  const validRaw = makeRawAttachmentSkip({
    runId: "run-2",
    elementFromHandleHr: "RPC_E_TIMEOUT",
  });
  assert.deepEqual(validateWindowsUiaSeparateClientRawReport(validRaw), {
    valid: true,
    status: "skipped",
    errors: [],
  });

  for (const [mutate, fragment] of [
    [raw => { raw.extra = true; }, "raw.extra is not part of the schema"],
    [raw => { raw.probeCode = 1; }, "raw.probeCode"],
    [raw => { raw.stage = "client-attachment"; raw.reason = "failed"; }, "raw.reason"],
    [raw => { raw.enumerationAttempted = false; }, "raw.enumerationAttempted"],
    [raw => { raw.environment.cleanupComplete = false; }, "raw.environment.cleanupComplete"],
    [raw => { raw.environment.clientIpc.reason = "SKIP: invented"; }, "clientIpc.reason"],
    [raw => { raw.environment.clientIpc.elementReturned = true; }, "clientIpc.elementReturned"],
    [raw => { raw.observation.clientAttachment.elementReturned = true; }, "clientAttachment.elementReturned"],
    [raw => { raw.observation.clientProperties = makeObservation().clientProperties; }, "clientProperties"],
    [raw => { raw.observation.actionQueue = makeObservation().actionQueue; }, "actionQueue"],
    [raw => { raw.observation.flags.uiaClientObserved = true; }, "observation.flags.uiaClientObserved"],
    [raw => { raw.environment.diagnostics.pop(); }, "diagnostics must contain"],
  ]) {
    const raw = makeRawAttachmentSkip();
    mutate(raw);
    invalidRawIncluding(raw, fragment);
  }
});

test("preserves the legacy in-process report contract and validator unchanged", () => {
  assert.equal(
    validateWindowsUiaReport(makeLegacyPassedReport()).valid,
    true,
  );
  assert.equal(
    validateWindowsUiaReport(makeLegacyPassedReport()).status,
    "passed",
  );
  assert.equal(
    validateWindowsUiaReport({
      ...makeLegacyPassedReport(),
      evidenceBoundary:
        "windows-uia-attached-host-hwnd-separate-uia-client-process-query-invoke-not-inspector-not-screen-reader-not-physical-desktop-L3",
    }).valid,
    false,
  );
  assert.ok(LEGACY_PASS_REASON.includes("in-process Windows UIA provider"));
  const legacyRaw = validateWindowsUiaSeparateClientRawReport(makeLegacyRawPassed());
  assert.equal(legacyRaw.valid, false);
  assert.equal(validateWindowsUiaReport(makeLegacyPassedReport()).valid, true);
});

test("CLI validates report pairs and writes a machine-readable validation summary", () => {
  const dir = mkdtempSync(join(tmpdir(), "moui-windows-separate-client-validate-"));
  try {
    const firstPath = join(dir, "report.json");
    const secondPath = join(dir, "repeat-report.json");
    const summaryPath = join(dir, "validation-summary.json");
    writeFileSync(firstPath, JSON.stringify(makePassedReport({ runId: "run-1" })));
    writeFileSync(secondPath, JSON.stringify(makePassedReport({ runId: "run-2" })));
    const valid = spawnSync(
      process.execPath,
      [scriptPath, firstPath, "--repeat", secondPath, "--summary", summaryPath],
      { encoding: "utf8" },
    );
    assert.equal(valid.status, 0, valid.stderr);
    assert.match(valid.stdout, /repeatStable=true/);
    const summary = JSON.parse(readFileSync(summaryPath, "utf8"));
    assert.equal(summary.valid, true);
    assert.equal(summary.status, "passed");
    assert.equal(summary.repeatStable, true);
    assert.equal(summary.observationsIdentical, true);
    assert.equal(summary.checksumsEqual, true);
    assert.equal(summary.hostProcessId, 5001);
    assert.equal(summary.repeatHostProcessId, 6001);
    assert.equal(summary.clientProcessId, 5002);
    assert.equal(summary.repeatClientProcessId, 6002);
    assert.deepEqual(summary.errors, []);

    const invalid = spawnSync(
      process.execPath,
      [
        scriptPath,
        firstPath,
        "--repeat",
        join(dir, "missing.json"),
      ],
      { encoding: "utf8" },
    );
    assert.equal(invalid.status, 1);
    assert.match(invalid.stderr, /report file is missing/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("generic accessibility validator dispatches the new kind without altering legacy dispatch", () => {
  const dir = mkdtempSync(join(tmpdir(), "moui-windows-separate-client-dispatch-"));
  try {
    const newPath = join(dir, "separate-client.json");
    const legacyPath = join(dir, "in-process.json");
    writeFileSync(newPath, JSON.stringify(makePassedReport({ runId: "run-1" })));
    writeFileSync(legacyPath, JSON.stringify(makeLegacyPassedReport({ runId: "run-1" })));

    const next = spawnSync(
      process.execPath,
      [genericValidatorPath, newPath],
      { encoding: "utf8" },
    );
    assert.equal(next.status, 0, next.stderr);
    assert.match(next.stdout, /windows-uia-separate-client-roundtrip/);

    const wrongPlatform = spawnSync(
      process.execPath,
      [genericValidatorPath, newPath, "--platform", "macos"],
      { encoding: "utf8" },
    );
    assert.equal(wrongPlatform.status, 1);
    assert.match(wrongPlatform.stderr, /requires platform windows/);

    const legacy = spawnSync(
      process.execPath,
      [genericValidatorPath, legacyPath, "--platform", "windows"],
      { encoding: "utf8" },
    );
    assert.equal(legacy.status, 0, legacy.stderr);
    assert.match(legacy.stdout, /windows-uia-roundtrip/);

    const legacyDefaultPlatform = spawnSync(
      process.execPath,
      [genericValidatorPath, legacyPath],
      { encoding: "utf8" },
    );
    assert.equal(
      legacyDefaultPlatform.status,
      0,
      legacyDefaultPlatform.stderr,
    );
    assert.match(legacyDefaultPlatform.stdout, /windows-uia-roundtrip/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
