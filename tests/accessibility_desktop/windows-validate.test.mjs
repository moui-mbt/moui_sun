import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  CHECKSUM_ALGORITHM,
  CLEAR_BOUNDARY_FLAGS,
  EVIDENCE_BOUNDARY,
  EXPECTED_TREE_NODES,
  HOST_BOUNDARY_EXPECTED,
  REQUIRED_BOUNDARY_FLAGS,
  observationChecksum,
} from "../../scripts/accessibility-desktop/windows-uia-report-schema.mjs";
import {
  compareWindowsUiaReports,
  validateWindowsUiaRawReport,
  validateWindowsUiaReport,
} from "../../scripts/accessibility-desktop/validate-windows-uia-report.mjs";
import {
  FAIL_REASON,
  PASS_REASON,
  SKIP_REASON,
  makeEnvironment,
  makeFailedReport,
  makeObservation,
  makePassedReport,
  makeRawFailed,
  makeRawPassed,
  makeRawSkipped,
  makeSkippedReport,
} from "./windows-roundtrip-fixture.mjs";

function recomputeChecksum(report) {
  report.checksum = observationChecksum(report.observation);
  return report;
}

function invalidReportIncluding(report, fragment) {
  const result = validateWindowsUiaReport(report);
  assert.equal(result.valid, false);
  assert.ok(
    result.errors.some(error => error.includes(fragment)),
    `expected an error containing ${JSON.stringify(fragment)}; got ${JSON.stringify(result.errors)}`,
  );
  return result;
}

function invalidRawIncluding(raw, fragment) {
  const result = validateWindowsUiaRawReport(raw);
  assert.equal(result.valid, false);
  assert.ok(
    result.errors.some(error => error.includes(fragment)),
    `expected an error containing ${JSON.stringify(fragment)}; got ${JSON.stringify(result.errors)}`,
  );
  return result;
}

test("pins the exact Windows provider boundary and zero non-observed claims", () => {
  assert.equal(
    EVIDENCE_BOUNDARY,
    "windows-uia-provider-in-process-query-invoke-not-uia-client-not-inspector-not-screen-reader-not-physical-desktop-L3",
  );
  assert.deepEqual(REQUIRED_BOUNDARY_FLAGS, {
    platformAccessibilityRoundtripObserved: true,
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
  assert.equal(CHECKSUM_ALGORITHM, "fnv1a64");

  const promoted = makePassedReport();
  promoted.evidenceBoundary =
    "windows-uia-provider-in-process-query-invoke-physical-desktop-L3";
  invalidReportIncluding(promoted, "report.evidenceBoundary");
});

test("accepts complete passed and explicit skipped reports", () => {
  assert.deepEqual(validateWindowsUiaReport(makePassedReport()), {
    valid: true,
    status: "passed",
    errors: [],
  });
  assert.deepEqual(validateWindowsUiaReport(makeSkippedReport()), {
    valid: true,
    status: "skipped",
    errors: [],
  });
  assert.deepEqual(validateWindowsUiaRawReport(makeRawPassed()), {
    valid: true,
    status: "passed",
    errors: [],
  });
  assert.deepEqual(validateWindowsUiaRawReport(makeRawSkipped()), {
    valid: true,
    status: "skipped",
    errors: [],
  });
});

test("rejects failed reports and failed raw evidence as acceptable evidence", () => {
  const reportResult = validateWindowsUiaReport(makeFailedReport());
  assert.equal(reportResult.valid, false);
  assert.equal(reportResult.status, "failed");
  assert.ok(
    reportResult.errors.some(error =>
      error.includes("failed Windows UIA round-trip reports"),
    ),
  );
  assert.deepEqual(validateWindowsUiaRawReport(makeRawFailed()), {
    valid: true,
    status: "failed",
    errors: [],
  });

  for (const [mutate, fragment] of [
    [report => { report.reason = "invoke failed"; }, "report.reason"],
    [report => { report.stage = null; }, "report.stage"],
    [report => { report.claims.platformAccessibilityRoundtripObserved = true; }, "report.claims"],
    [report => { report.observation = makeObservation(); }, "failed report must not carry observation"],
    [report => { report.checksum = "123"; }, "failed report must not carry"],
    [report => { report.screenReaderObserved = true; }, "screenReaderObserved and report.inspectorObserved"],
  ]) {
    const failed = makeFailedReport();
    mutate(failed);
    invalidReportIncluding(failed, fragment);
  }
});

test("rejects skip reports with promoted flags, missing reasons, or evidence", () => {
  for (const [mutate, fragment] of [
    [report => { report.stage = "invoke"; }, "report.stage"],
    [report => { report.reason = "runtime missing"; }, "report.reason"],
    [report => { report.reason = "SKIP:"; }, "report.reason"],
    [report => { report.observation = makeObservation(); }, "report.observation"],
    [report => { report.checksum = "123"; }, "report.checksum"],
    [report => {
      report.claims.platformAccessibilityRoundtripObserved = true;
    }, "report.claims.platformAccessibilityRoundtripObserved"],
    [report => { report.screenReaderObserved = true; }, "screenReaderObserved and report.inspectorObserved"],
    [report => { report.environment = makeEnvironment(); report.environment.cleanupComplete = false; }, "cleanupComplete"],
  ]) {
    const skipped = makeSkippedReport();
    mutate(skipped);
    invalidReportIncluding(skipped, fragment);
  }
});

test("rejects raw reports with malformed envelope, environment, flags, or semantics", () => {
  for (const [mutate, fragment] of [
    [raw => { raw.schemaVersion = 2; }, "raw.schemaVersion"],
    [raw => { raw.extra = true; }, "raw.extra is not part of the schema"],
    [raw => { raw.probeCode = 2; }, "raw.probeCode"],
    [raw => { raw.stage = "invoke"; }, "raw.stage"],
    [raw => { raw.reason = "in-process round trip"; }, "raw.reason"],
    [raw => { raw.environment = null; }, "raw.environment"],
    [raw => { raw.environment.cleanupComplete = false; }, "raw.environment.cleanupComplete"],
    [raw => { raw.environment.processId = 0; }, "raw.environment.processId"],
    [raw => { raw.environment.separateUiaClientProcess = true; }, "raw.environment.separateUiaClientProcess"],
    [raw => { raw.observation = null; }, "raw.observation"],
    [raw => { delete raw.environment; }, "raw.environment is missing"],
  ]) {
    const raw = makeRawPassed();
    mutate(raw);
    invalidRawIncluding(raw, fragment);
  }
  for (const [mutate, fragment] of [
    [raw => { raw.stage = "uia-runtime"; raw.reason = "no library"; }, "raw.reason"],
    [raw => { raw.reason = "SKIP:"; }, "raw.reason"],
    [raw => { raw.stage = "invoke"; }, "raw.stage"],
    [raw => { raw.environment = makeEnvironment(); }, "raw.environment"],
    [raw => { raw.observation = makeObservation(); }, "raw.observation"],
    [raw => { raw.probeCode = 1; }, "raw.probeCode"],
  ]) {
    const raw = makeRawSkipped();
    mutate(raw);
    invalidRawIncluding(raw, fragment);
  }
  for (const [mutate, fragment] of [
    [raw => { raw.reason = "invoke failed"; }, "raw.reason"],
    [raw => { raw.stage = null; }, "raw.stage"],
    [raw => { raw.environment = makeEnvironment(); }, "raw.environment"],
    [raw => { raw.observation = makeObservation(); }, "raw.observation"],
    [raw => { raw.probeCode = 2; }, "raw.probeCode"],
  ]) {
    const raw = makeRawFailed();
    mutate(raw);
    invalidRawIncluding(raw, fragment);
  }
});

test("rejects promoted report claims and screen-reader or inspector flags", () => {
  for (const [mutate, fragment] of [
    [report => { report.claims.platformAccessibilityRoundtripObserved = false; }, "report.claims.platformAccessibilityRoundtripObserved"],
    [report => { report.claims.uiaClientObserved = true; }, "report.claims.uiaClientObserved"],
    [report => { report.claims.screenReaderObserved = true; }, "report.claims.screenReaderObserved"],
    [report => { report.claims.inspectorObserved = true; }, "report.claims.inspectorObserved"],
    [report => { report.claims.hostHwndAttached = true; }, "report.claims.hostHwndAttached"],
    [report => { report.claims.osFocusDelivered = true; }, "report.claims.osFocusDelivered"],
    [report => { report.claims.physicalDesktopL3Observed = true; }, "report.claims.physicalDesktopL3Observed"],
    [report => { report.claims.timingClaimed = true; }, "report.claims.timingClaimed"],
    [report => { report.claims.gatePassClaimed = true; }, "report.claims.gatePassClaimed"],
    [report => { report.claims.superiorityClaimed = true; }, "report.claims.superiorityClaimed"],
    [report => { report.claims.extraClaim = true; }, "report.claims.extraClaim"],
    [report => { report.screenReaderObserved = true; }, "report.screenReaderObserved and report.inspectorObserved"],
    [report => { report.inspectorObserved = true; }, "report.screenReaderObserved and report.inspectorObserved"],
    [report => {
      report.observation.flags.platformAccessibilityRoundtripObserved = false;
      report.claims.platformAccessibilityRoundtripObserved = false;
    }, "report.observation.flags.platformAccessibilityRoundtripObserved"],
    [report => {
      report.observation.flags.screenReaderObserved = true;
      report.claims.screenReaderObserved = true;
    }, "report.observation.flags.screenReaderObserved"],
    [report => {
      report.observation.flags.inspectorObserved = true;
      report.claims.inspectorObserved = true;
    }, "report.observation.flags.inspectorObserved"],
  ]) {
    const report = makePassedReport({ observation: makeObservation() });
    mutate(report);
    invalidReportIncluding(report, fragment);
  }
});

test("rejects checksum substitution, algorithm drift, and observation mutation", () => {
  const substituted = makePassedReport();
  substituted.checksum = "1234567890";
  invalidReportIncluding(substituted, "report.checksum");
  const algorithm = makePassedReport();
  algorithm.checksumAlgorithm = "sha256";
  invalidReportIncluding(algorithm, "report.checksumAlgorithm");
  const nonCanonical = makePassedReport();
  nonCanonical.checksum = `0${nonCanonical.checksum}`;
  invalidReportIncluding(nonCanonical, "canonical unsigned 64-bit decimal string");
  const stale = makePassedReport({ observation: makeObservation() });
  stale.observation.providerProperties.button.name = "Mutated";
  invalidReportIncluding(stale, "report.checksum");
  recomputeChecksum(stale);
  invalidReportIncluding(stale, "report.observation.providerProperties.button.name");
});

test("rejects wrong provider properties, bounds, and control types", () => {
  for (const [mutate, fragment] of [
    [observation => { observation.providerProperties.root.name = "Root"; }, "providerProperties.root.name"],
    [observation => { observation.providerProperties.button.automationId = "button"; }, "providerProperties.button.automationId"],
    [observation => { observation.providerProperties.toggle.controlType = 50007; }, "providerProperties.toggle.controlType"],
    [observation => { observation.providerProperties.value.isEnabled = false; }, "providerProperties.value.isEnabled"],
    [observation => { observation.providerProperties.value.isKeyboardFocusable = false; }, "providerProperties.value.isKeyboardFocusable"],
    [observation => { observation.providerProperties.button.bounds.height = 35; }, "providerProperties.button.bounds.height"],
    [observation => { observation.providerProperties.root.propertyQueryHr = "E_FAIL"; }, "providerProperties.root.propertyQueryHr"],
    [observation => { observation.providerProperties.value.boundingRectangleHr = "E_FAIL"; }, "providerProperties.value.boundingRectangleHr"],
    [observation => { delete observation.providerProperties; }, "report.observation.providerProperties is missing"],
  ]) {
    const report = makePassedReport({ observation: makeObservation() });
    mutate(report.observation);
    recomputeChecksum(report);
    invalidReportIncluding(report, fragment);
  }
});

test("rejects wrong COM QueryInterface and fragment-navigation observations", () => {
  for (const [mutate, fragment] of [
    [observation => { observation.queryInterface.buttonFragmentRoot = "S_OK"; }, "queryInterface.buttonFragmentRoot"],
    [observation => { observation.queryInterface.rootFragmentRoot = "E_NOINTERFACE"; }, "queryInterface.rootFragmentRoot"],
    [observation => { observation.queryInterface.buttonInvoke = "E_NOINTERFACE"; }, "queryInterface.buttonInvoke"],
    [observation => { observation.queryInterface.toggleToggle = "E_FAIL"; }, "queryInterface.toggleToggle"],
    [observation => { observation.queryInterface.valueValue = "E_FAIL"; }, "queryInterface.valueValue"],
    [observation => { observation.fragmentNavigation.rootFirstChild.automationId = "node.toggle"; }, "fragmentNavigation.rootFirstChild.automationId"],
    [observation => { observation.fragmentNavigation.buttonNextSibling.automationId = "node.value"; }, "fragmentNavigation.buttonNextSibling.automationId"],
    [observation => { observation.fragmentNavigation.toggleParent.automationId = null; }, "fragmentNavigation.toggleParent.automationId"],
    [observation => { observation.fragmentNavigation.buttonFragmentRoot.hr = "E_FAIL"; }, "fragmentNavigation.buttonFragmentRoot.hr"],
    [observation => { observation.fragmentNavigation.valueNextSibling.automationId = "root"; }, "fragmentNavigation.valueNextSibling.automationId"],
    [observation => { observation.fragmentNavigation.valueFragmentRoot.automationId = "node.value"; }, "fragmentNavigation.valueFragmentRoot.automationId"],
  ]) {
    const report = makePassedReport({ observation: makeObservation() });
    mutate(report.observation);
    recomputeChecksum(report);
    invalidReportIncluding(report, fragment);
  }
});

test("rejects missing or fabricated Invoke, Toggle, Value, and root pattern absence", () => {
  for (const [mutate, fragment] of [
    [observation => { observation.patterns.invoke.available = false; }, "patterns.invoke.available"],
    [observation => { observation.patterns.invoke.providerReturned = false; }, "patterns.invoke.providerReturned"],
    [observation => { observation.patterns.invoke.getPatternProviderHr = "E_FAIL"; }, "patterns.invoke.getPatternProviderHr"],
    [observation => { observation.patterns.invoke.invokeHr = "E_FAIL"; }, "patterns.invoke.invokeHr"],
    [observation => { observation.patterns.invoke.invoked = false; }, "patterns.invoke.invoked"],
    [observation => { observation.patterns.toggle.toggleStateAfter = "On"; }, "patterns.toggle.toggleStateAfter"],
    [observation => { observation.patterns.toggle.toggled = false; }, "patterns.toggle.toggled"],
    [observation => { observation.patterns.toggle.getToggleStateAfterHr = "E_FAIL"; }, "patterns.toggle.getToggleStateAfterHr"],
    [observation => { observation.patterns.value.requestedValue = "initial"; }, "patterns.value.requestedValue"],
    [observation => { observation.patterns.value.valueAfter = "updated"; }, "patterns.value.valueAfter"],
    [observation => { observation.patterns.value.setValueCalled = false; }, "patterns.value.setValueCalled"],
    [observation => { observation.patterns.value.setValueHr = "E_FAIL"; }, "patterns.value.setValueHr"],
    [observation => { observation.patterns.rootInvokeUnavailable.available = true; }, "patterns.rootInvokeUnavailable.available"],
    [observation => { observation.patterns.rootInvokeUnavailable.providerNull = false; }, "patterns.rootInvokeUnavailable.providerNull"],
    [observation => { observation.patterns.rootInvokeUnavailable.getPatternProviderHr = "E_FAIL"; }, "patterns.rootInvokeUnavailable.getPatternProviderHr"],
    [observation => { delete observation.patterns.toggle; }, "report.observation.patterns.toggle is missing"],
  ]) {
    const report = makePassedReport({ observation: makeObservation() });
    mutate(report.observation);
    recomputeChecksum(report);
    invalidReportIncluding(report, fragment);
  }
});

test("rejects wrong action queue records, counts, focus delta, or tree mutation", () => {
  for (const [mutate, fragment] of [
    [observation => { observation.actionQueue.countBefore = 1; }, "actionQueue.countBefore"],
    [observation => { observation.actionQueue.countAfterInvoke = 0; }, "actionQueue.countAfterInvoke"],
    [observation => { observation.actionQueue.countAfterToggle = 3; }, "actionQueue.countAfterToggle"],
    [observation => { observation.actionQueue.countAfterValue = 2; }, "actionQueue.countAfterValue"],
    [observation => { observation.actionQueue.delta = 2; }, "actionQueue.delta"],
    [observation => { observation.actionQueue.focusRequestCountAfter = 1; }, "actionQueue.focusRequestCountAfter"],
    [observation => { observation.actionQueue.focusRequestDelta = 1; }, "actionQueue.focusRequestDelta"],
    [observation => { observation.actionQueue.records[0].nodeId = "root"; }, "actionQueue.records[0].nodeId"],
    [observation => { observation.actionQueue.records[1].action = 0; }, "actionQueue.records[1].action"],
    [observation => { observation.actionQueue.records[2].value = "initial"; }, "actionQueue.records[2].value"],
    [observation => { observation.actionQueue.records[2].actionName = "invoke"; }, "actionQueue.records[2].actionName"],
    [observation => { observation.actionQueue.records.push({ ...observation.actionQueue.records[2], index: 3 }); }, "actionQueue.records must contain 3 records"],
    [observation => { observation.actionQueue.records[0].extra = true; }, "actionQueue.records[0].extra is not part of"],
    [observation => { observation.actionQueue.records[1].hasValue = true; observation.actionQueue.records[1].value = "x"; }, "actionQueue.records[1].hasValue"],
    [observation => { observation.engineTree.revisionAfter = 2; }, "engineTree.revisionAfter"],
    [observation => { observation.engineTree.publishCountAfter = 2; }, "engineTree.publishCountAfter"],
    [observation => { observation.engineTree.nodeCountAfter = 5; }, "engineTree.nodeCountAfter"],
    [observation => { observation.engineTree.unchanged = false; }, "engineTree.unchanged"],
    [observation => { observation.engineTree.before[0].actionMask = 3; }, "engineTree.before[0].actionMask"],
    [observation => { observation.engineTree.after[2].checked = 2; }, "engineTree.after[2].checked"],
    [observation => { observation.engineTree.after = observation.engineTree.before.slice(0, 3); }, "engineTree.after must contain 4 node snapshots"],
    [observation => { observation.engineTree.before[0].childIndices = [1, 2]; }, "engineTree.before[0].childIndices"],
    [observation => { observation.engineTree.before[3].value = "updated"; }, "engineTree.before[3].value"],
    [observation => { observation.engineTree.after = structuredClone(EXPECTED_TREE_NODES).map((node, index) => index === 3 ? { ...node, value: "updated" } : node); }, "engineTree.after[3].value"],
  ]) {
    const report = makePassedReport({ observation: makeObservation() });
    mutate(report.observation);
    recomputeChecksum(report);
    invalidReportIncluding(report, fragment);
  }
});

test("rejects host HWND/OS-focus fabrication and wrong rejection details", () => {
  for (const [mutate, fragment] of [
    [observation => { observation.hostBoundary.rootHostRawElementProviderNull = false; }, "hostBoundary.rootHostRawElementProviderNull"],
    [observation => { observation.hostBoundary.rootHostRawElementProviderHr = "E_FAIL"; }, "hostBoundary.rootHostRawElementProviderHr"],
    [observation => { observation.hostBoundary.buttonHostRawElementProviderNull = false; }, "hostBoundary.buttonHostRawElementProviderNull"],
    [observation => { observation.hostBoundary.buttonHostRawElementProviderHr = "E_FAIL"; }, "hostBoundary.buttonHostRawElementProviderHr"],
    [observation => { observation.hostBoundary.hostFocusRequestCode = 0; }, "hostBoundary.hostFocusRequestCode"],
    [observation => { observation.hostBoundary.hostFocusRequestRejected = false; }, "hostBoundary.hostFocusRequestRejected"],
    [observation => { observation.hostBoundary.hostFocusRequestReason = "focus delivered"; }, "hostBoundary.hostFocusRequestReason"],
    [observation => { observation.hostBoundary.focusRequestsEnqueued = 1; }, "hostBoundary.focusRequestsEnqueued"],
    [observation => { observation.hostBoundary.hostHwndAttached = true; }, "hostBoundary.hostHwndAttached"],
    [observation => { observation.hostBoundary.osFocusDelivered = true; }, "hostBoundary.osFocusDelivered"],
    [observation => { delete observation.hostBoundary; }, "report.observation.hostBoundary is missing"],
  ]) {
    const report = makePassedReport({ observation: makeObservation() });
    mutate(report.observation);
    recomputeChecksum(report);
    invalidReportIncluding(report, fragment);
  }
});

test("rejects incomplete Windows, COM, OleAut32, or UIAutomationCore identities", () => {
  for (const [mutate, fragment] of [
    [observation => { observation.versions.windows.productName = ""; }, "versions.windows.productName"],
    [observation => { observation.versions.windows.displayVersion = ""; }, "versions.windows.displayVersion"],
    [observation => { observation.versions.windows.version = "10.0"; }, "versions.windows.version"],
    [observation => { observation.versions.windows.build = "20348"; }, "versions.windows.build"],
    [observation => { observation.versions.windows.architecture = "wasm"; }, "versions.windows.architecture"],
    [observation => { observation.versions.com.initialized = false; }, "versions.com.initialized"],
    [observation => { observation.versions.com.apartment = "MTA"; }, "versions.com.apartment"],
    [observation => { observation.versions.com.coInitializeExResult = "E_FAIL"; }, "versions.com.coInitializeExResult"],
    [observation => { observation.versions.com.oleaut32.dllName = "OLEAUT32.DLL"; }, "versions.com.oleaut32.dllName"],
    [observation => { observation.versions.com.oleaut32.loadable = false; }, "versions.com.oleaut32.loadable"],
    [observation => { observation.versions.com.oleaut32.fileVersion = "10.0.19041"; }, "versions.com.oleaut32.fileVersion"],
    [observation => { observation.versions.com.oleaut32.modulePath = "C:\\Windows\\OleAut32.dll"; }, "oleaut32.modulePath"],
    [observation => { observation.versions.uiautomationCore.dllName = "Wrong.dll"; }, "versions.uiautomationCore.dllName"],
    [observation => { observation.versions.uiautomationCore.loadable = false; }, "versions.uiautomationCore.loadable"],
    [observation => { observation.versions.uiautomationCore.fileVersion = "7.0"; }, "versions.uiautomationCore.fileVersion"],
    [observation => { observation.versions.uiautomationCore.productVersion = "7.0"; }, "versions.uiautomationCore.productVersion"],
    [observation => { observation.versions.uiautomationCore.modulePath = "C:\\Windows\\UIAutomationCore.dll"; }, "uiautomationCore.modulePath"],
    [observation => { observation.versions.extra = {}; }, "versions.extra is not part of the schema"],
  ]) {
    const report = makePassedReport({ observation: makeObservation() });
    mutate(report.observation);
    recomputeChecksum(report);
    invalidReportIncluding(report, fragment);
  }
});

test("rejects environment drift, timestamps, reasons, command mismatches, and extra keys", () => {
  for (const [mutate, fragment] of [
    [report => { report.environment.cleanupComplete = false; }, "report.environment.cleanupComplete"],
    [report => { report.environment.separateInspectorProcess = true; }, "report.environment.separateInspectorProcess"],
    [report => { report.environment.processId = 0; }, "report.environment.processId"],
    [report => { report.environment.extra = true; }, "report.environment.extra is not part of"],
    [report => { report.generatedAt = "today"; }, "report.generatedAt"],
    [report => { report.reason = "FAIL: invoke failed"; }, "report.reason"],
    [report => { report.reason = "SKIP: no runtime"; }, "report.reason"],
    [report => { report.reason = ""; }, "report.reason"],
    [report => { report.command = "probe --run-id run-1"; }, "report.command"],
    [report => { report.runId = "run-3"; }, "report.runId"],
    [report => { report.extra = true; }, "report.extra is not part of the schema"],
    [report => { delete report.environment; }, "report.environment is missing"],
    [report => { delete report.claims; }, "report.claims is missing"],
  ]) {
    const report = makePassedReport();
    mutate(report);
    invalidReportIncluding(report, fragment);
  }
});

test("compares repeat reports and rejects identity, checksum, observation, or status drift", () => {
  const first = makePassedReport({ runId: "run-1", environment: makeEnvironment(4242) });
  const second = makePassedReport({ runId: "run-2", environment: makeEnvironment(4243) });
  const stable = compareWindowsUiaReports(first, second);
  assert.deepEqual(stable, {
    valid: true,
    status: "passed",
    repeatStable: true,
    observationsIdentical: true,
    checksumsEqual: true,
    errors: [],
  });

  invalidIncludingCompare(
    compareWindowsUiaReports(
      makePassedReport({ runId: "run-1" }),
      makePassedReport({ runId: "run-1", environment: makeEnvironment(4243) }),
    ),
    "different runId",
  );
  invalidIncludingCompare(
    compareWindowsUiaReports(
      makePassedReport({ runId: "run-1", environment: makeEnvironment(4242) }),
      makePassedReport({ runId: "run-2", environment: makeEnvironment(4242) }),
    ),
    "separate probe processes",
  );
  const changedObservation = makeObservation();
  changedObservation.hostBoundary.hostFocusRequestReason = "focus delivered";
  invalidIncludingCompare(
    compareWindowsUiaReports(
      first,
      makePassedReport({
        runId: "run-2",
        environment: makeEnvironment(4243),
        observation: changedObservation,
      }),
    ),
    "repeat checksums differ",
  );
  const staleChecksum = makePassedReport({
    runId: "run-2",
    environment: makeEnvironment(4243),
  });
  staleChecksum.checksum = "123";
  invalidIncludingCompare(
    compareWindowsUiaReports(first, staleChecksum),
    "second: report.checksum",
  );
  invalidIncludingCompare(
    compareWindowsUiaReports(
      first,
      makeSkippedReport({ runId: "run-2" }),
    ),
    "repeat statuses differ",
  );
  invalidIncludingCompare(
    compareWindowsUiaReports(first, makeFailedReport({ runId: "run-2" })),
    "second: failed Windows UIA round-trip reports",
  );
});

test("compares honest skip pairs without claiming a stable round-trip observation", () => {
  const first = makeSkippedReport({ runId: "run-1" });
  const second = makeSkippedReport({ runId: "run-2" });
  assert.deepEqual(compareWindowsUiaReports(first, second), {
    valid: true,
    status: "skipped",
    repeatStable: false,
    observationsIdentical: false,
    checksumsEqual: false,
    errors: [],
  });
  const drifted = makeSkippedReport({
    runId: "run-2",
    stage: "com-runtime",
    reason:
      "SKIP: OleAut32.dll is unavailable on this Windows host; COM automation runtime cannot be initialized",
  });
  invalidIncludingCompare(
    compareWindowsUiaReports(first, drifted),
    "skipped observations differ",
  );
});

function invalidIncludingCompare(result, fragment) {
  assert.equal(result.valid, false);
  assert.ok(
    result.errors.some(error => error.includes(fragment)),
    `expected an error containing ${JSON.stringify(fragment)}; got ${JSON.stringify(result.errors)}`,
  );
}

test("generic validate-report CLI dispatches Windows UIA reports with platform gating", () => {
  const repoRoot = resolve(fileURLToPath(import.meta.url), "../../..");
  const validator = resolve(
    repoRoot,
    "scripts/accessibility-desktop/validate-report.mjs",
  );
  const dir = mkdtempSync(join(tmpdir(), "moui-windows-uia-validator-"));
  try {
    const passedPath = join(dir, "passed.json");
    writeFileSync(passedPath, JSON.stringify(makePassedReport()));
    const accepted = spawnSync(
      process.execPath,
      [validator, passedPath, "--platform", "windows"],
      { cwd: repoRoot, encoding: "utf8" },
    );
    assert.equal(accepted.status, 0, accepted.stderr);
    assert.match(accepted.stdout, /valid accessibility report/);

    const wrongPlatform = spawnSync(
      process.execPath,
      [validator, passedPath, "--platform", "macos"],
      { cwd: repoRoot, encoding: "utf8" },
    );
    assert.equal(wrongPlatform.status, 1);
    assert.match(wrongPlatform.stderr, /requires platform windows/);

    const failedPath = join(dir, "failed.json");
    writeFileSync(failedPath, JSON.stringify(makeFailedReport()));
    const rejected = spawnSync(
      process.execPath,
      [validator, failedPath, "--platform", "windows"],
      { cwd: repoRoot, encoding: "utf8" },
    );
    assert.equal(rejected.status, 1);
    assert.match(rejected.stderr, /invalid accessibility report/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
