import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  CLEAR_BOUNDARY_FLAGS,
  EVIDENCE_BOUNDARY,
  REQUIRED_BOUNDARY_FLAGS,
  observationChecksum,
} from "../../scripts/accessibility-desktop/windows-uia-separate-client-report-schema.mjs";
import {
  runWindowsSeparateClientProbe,
} from "../../scripts/accessibility-desktop/windows-separate-client-runtime-probe.mjs";
import {
  validateWindowsUiaSeparateClientRawReport,
  validateWindowsUiaSeparateClientReport,
} from "../../scripts/accessibility-desktop/validate-windows-uia-separate-client-report.mjs";
import {
  SKIP_CLEANUP_REASON,
  makeAttachmentSkipEnvironment,
  makeObservation,
  makePassedEnvironment,
  makeRawAttachmentSkip,
  makeRawFailed,
  makeRawPassed,
  makeRawPreEnumerationSkip,
} from "./windows-separate-client-fixture.mjs";

function tempDir() {
  return fs.mkdtempSync(
    path.join(os.tmpdir(), "moui-windows-separate-client-probe-test-"),
  );
}

function runOk(stdout, overrides = {}) {
  return {
    stdout,
    stderr: "",
    status: 0,
    signal: null,
    error: null,
    timedOut: false,
    ...overrides,
  };
}

function mockSpawn(handler) {
  const calls = [];
  const spawn = (command, args, options) => {
    calls.push({ command, args, options });
    return handler(command, args, options, calls.length - 1);
  };
  spawn.calls = calls;
  return spawn;
}

function nextTimestamp() {
  let tick = 0;
  return () => `2026-12-31T00:00:${String(tick++).padStart(2, "0")}.000Z`;
}

function prepareBinary(dir) {
  const binary = path.join(dir, "windows-uia-separate-host.exe");
  fs.writeFileSync(binary, "");
  return binary;
}

function rawPassedFor(runId) {
  return makeRawPassed({
    environment: makePassedEnvironment({ runId }),
    observation: makeObservation({ runId }),
  });
}

test("passes stable repeats, preserves distinct identities, and writes strict artifacts", () => {
  const dir = tempDir();
  try {
    const binary = prepareBinary(dir);
    const outDir = path.join(dir, "windows-separate-client-runtime");
    const rawReports = [rawPassedFor("run-1"), rawPassedFor("run-2")];
    let index = 0;
    const spawn = mockSpawn(() =>
      runOk(`${JSON.stringify(rawReports[index++])}\n`),
    );
    const result = runWindowsSeparateClientProbe({
      binary,
      outDir,
      repoRoot: dir,
      hostPlatform: "windows",
      now: nextTimestamp(),
      timeoutMs: 9_000,
      spawnSync: spawn,
    });

    assert.equal(result.status, "passed");
    assert.equal(result.exitCode, 0);
    assert.equal(result.summary.status, "passed");
    assert.equal(result.summary.repeatStable, true);
    assert.equal(result.summary.observationsIdentical, true);
    assert.equal(result.summary.checksumsEqual, true);
    assert.equal(result.summary.checksum, "10687693381233364112");
    assert.equal(result.summary.checksum, result.summary.repeatChecksum);
    assert.equal(result.summary.pairValidation.valid, true);
    assert.equal(result.summary.pairValidation.status, "passed");
    assert.equal(result.summary.hostProcessId, 5001);
    assert.equal(result.summary.repeatHostProcessId, 6001);
    assert.equal(result.summary.clientProcessId, 5002);
    assert.equal(result.summary.repeatClientProcessId, 6002);
    assert.notEqual(result.summary.hostHwnd.decimal, result.summary.repeatHostHwnd.decimal);
    assert.equal(result.summary.hostExecutable, "windows-uia-separate-host.exe");
    assert.equal(result.summary.clientExecutable, "windows-uia-separate-client.exe");
    assert.equal(result.summary.elementFromHandleHr, "S_OK");
    assert.equal(result.summary.repeatElementFromHandleHr, "S_OK");

    assert.equal(result.reports.length, 2);
    for (const report of result.reports) {
      assert.equal(report.status, "passed");
      assert.equal(report.evidenceBoundary, EVIDENCE_BOUNDARY);
      assert.equal(report.enumerationAttempted, true);
      assert.deepEqual(report.claims, REQUIRED_BOUNDARY_FLAGS);
      assert.equal(validateWindowsUiaSeparateClientReport(report).valid, true);
    }
    assert.equal(result.reports[0].checksum, observationChecksum(makeObservation()));
    assert.equal(result.reports[1].checksum, result.reports[0].checksum);
    assert.notEqual(result.reports[0].runId, result.reports[1].runId);
    assert.notEqual(result.reports[0].generatedAt, result.reports[1].generatedAt);

    const report1 = JSON.parse(fs.readFileSync(result.reportPaths[0], "utf8"));
    const report2 = JSON.parse(fs.readFileSync(result.reportPaths[1], "utf8"));
    assert.equal(validateWindowsUiaSeparateClientReport(report1).valid, true);
    assert.equal(validateWindowsUiaSeparateClientReport(report2).valid, true);
    assert.deepEqual(
      JSON.parse(fs.readFileSync(result.summaryPath, "utf8")),
      result.summary,
    );

    const log1 = fs.readFileSync(result.logPaths[0], "utf8");
    const log2 = fs.readFileSync(result.logPaths[1], "utf8");
    assert.match(log1, /runId: run-1/);
    assert.match(log1, /identity: hostPid=5001 clientPid=5002 hostHwnd=123456 elementFromHandleHr=S_OK/);
    assert.match(log2, /identity: hostPid=6001 clientPid=6002 hostHwnd=234567 elementFromHandleHr=S_OK/);
    assert.match(log1, /validation: valid/);
    assert.match(log1, /moui-sun-accessibility-windows-uia-separate-client-roundtrip-raw/);
    assert.match(log1, /"clientFragmentNavigation":\{/);

    assert.equal(spawn.calls.length, 2);
    assert.equal(spawn.calls[0].command, binary);
    assert.deepEqual(spawn.calls[0].args, ["--run-id", "run-1"]);
    assert.deepEqual(spawn.calls[1].args, ["--run-id", "run-2"]);
    for (const call of spawn.calls) {
      assert.equal(call.options.cwd, dir);
      assert.equal(call.options.timeout, 9_000);
      assert.equal(call.options.encoding, "utf8");
      assert.ok(call.options.maxBuffer >= 1024 * 1024);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("preserves validated attachment-SKIP evidence and stable repeat semantics", () => {
  const dir = tempDir();
  try {
    const binary = prepareBinary(dir);
    const rawReports = [
      makeRawAttachmentSkip({
        runId: "run-1",
        elementFromHandleHr: "UIA_E_NOTSUPPORTED",
      }),
      makeRawAttachmentSkip({
        runId: "run-2",
        elementFromHandleHr: "UIA_E_NOTSUPPORTED",
      }),
    ];
    let index = 0;
    const spawn = mockSpawn(() =>
      runOk(`${JSON.stringify(rawReports[index++])}\n`),
    );
    const result = runWindowsSeparateClientProbe({
      binary,
      outDir: path.join(dir, "skip"),
      repoRoot: dir,
      hostPlatform: "windows",
      now: nextTimestamp(),
      spawnSync: spawn,
    });

    assert.equal(result.status, "skipped");
    assert.equal(result.exitCode, 0);
    assert.equal(result.summary.status, "skipped");
    assert.equal(result.summary.repeatStable, true);
    assert.equal(result.summary.observationsIdentical, true);
    assert.equal(result.summary.checksumsEqual, false);
    assert.equal(result.summary.checksum, null);
    assert.equal(result.summary.repeatChecksum, null);
    assert.equal(result.summary.enumerationAttempted, true);
    assert.equal(result.summary.repeatEnumerationAttempted, true);
    assert.equal(result.summary.stage, "client-attachment");
    assert.equal(result.summary.repeatStage, "client-attachment");
    assert.equal(result.summary.elementFromHandleHr, "UIA_E_NOTSUPPORTED");
    assert.equal(result.summary.repeatElementFromHandleHr, "UIA_E_NOTSUPPORTED");
    assert.equal(result.summary.hostProcessId, 5001);
    assert.equal(result.summary.repeatHostProcessId, 6001);
    assert.equal(result.summary.pairValidation.valid, true);
    assert.equal(result.summary.pairValidation.status, "skipped");

    for (const report of result.reports) {
      assert.equal(report.status, "skipped");
      assert.equal(report.stage, "client-attachment");
      assert.equal(report.enumerationAttempted, true);
      assert.equal(report.checksum, null);
      assert.equal(report.environment.cleanupComplete, true);
      assert.equal(report.environment.clientIpc.elementReturned, false);
      assert.equal(report.observation.clientProperties, null);
      assert.equal(report.observation.cleanup.cleanupComplete, true);
      assert.deepEqual(report.claims, CLEAR_BOUNDARY_FLAGS);
      assert.equal(validateWindowsUiaSeparateClientReport(report).valid, true);
    }
    assert.equal(
      result.reports[0].environment.clientIpc.reason,
      result.reports[0].reason,
    );
    assert.equal(
      result.reports[0].observation.clientAttachment.elementFromHandleHr,
      "UIA_E_NOTSUPPORTED",
    );
    assert.match(
      fs.readFileSync(result.logPaths[0], "utf8"),
      /elementFromHandleHr=UIA_E_NOTSUPPORTED/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("pre-enumeration platform/tooling SKIPs never launch and raw pre-enum SKIPs stay evidence-free", () => {
  for (const [name, resolveOptions, stage, pattern] of [
    [
      "platform",
      dir => ({ hostPlatform: "linux", binary: path.join(dir, "unused.exe") }),
      "platform",
      /current host is linux/,
    ],
    [
      "tooling",
      dir => ({
        hostPlatform: "windows",
        binary: path.join(dir, "missing-host.exe"),
      }),
      "tooling",
      /separate-client host binary is missing/,
    ],
  ]) {
    const dir = tempDir();
    try {
      const spawn = mockSpawn(() => {
        throw new Error("probe binary must not launch");
      });
      const result = runWindowsSeparateClientProbe({
        outDir: path.join(dir, name),
        repoRoot: dir,
        now: nextTimestamp(),
        spawnSync: spawn,
        ...resolveOptions(dir),
      });
      assert.equal(result.status, "skipped", name);
      assert.equal(result.exitCode, 0, name);
      assert.equal(spawn.calls.length, 0, name);
      assert.equal(result.summary.stage, stage, name);
      assert.equal(result.summary.repeatStable, false, name);
      assert.equal(result.summary.enumerationAttempted, false, name);
      assert.equal(result.summary.hostProcessId, null, name);
      for (const report of result.reports) {
        assert.equal(report.status, "skipped", name);
        assert.equal(report.stage, stage, name);
        assert.equal(report.enumerationAttempted, false, name);
        assert.equal(report.environment, null, name);
        assert.equal(report.observation, null, name);
        assert.equal(report.checksum, null, name);
        assert.match(report.reason, pattern, name);
        assert.equal(validateWindowsUiaSeparateClientReport(report).valid, true, name);
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  const dir = tempDir();
  try {
    const binary = prepareBinary(dir);
    const spawn = mockSpawn(() =>
      runOk(`${JSON.stringify(makeRawPreEnumerationSkip({ stage: "uia-runtime", reason: "SKIP: UIA runtime unavailable" }))}\n`),
    );
    const result = runWindowsSeparateClientProbe({
      binary,
      outDir: path.join(dir, "raw-pre-enum"),
      repoRoot: dir,
      hostPlatform: "windows",
      now: nextTimestamp(),
      spawnSync: spawn,
    });
    assert.equal(result.status, "skipped");
    assert.equal(result.summary.pairValidation.valid, true);
    assert.equal(result.summary.pairValidation.status, "skipped");
    assert.equal(result.summary.repeatStable, false);
    assert.equal(result.summary.observationsIdentical, false);
    assert.equal(result.summary.enumerationAttempted, false);
    assert.equal(result.summary.repeatEnumerationAttempted, false);
    assert.equal(result.summary.hostProcessId, null);
    assert.equal(result.summary.repeatHostProcessId, null);
    for (const report of result.reports) {
      assert.equal(report.status, "skipped");
      assert.equal(report.stage, "uia-runtime");
      assert.equal(report.enumerationAttempted, false);
      assert.equal(report.environment, null);
      assert.equal(report.observation, null);
      assert.equal(validateWindowsUiaSeparateClientReport(report).valid, true);
    }
    assert.equal(spawn.calls.length, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("cleanup failures, raw failures, malformed output, crashes, and timeouts fail closed", () => {
  const cleanupFailure = makeRawFailed({
    stage: "cleanup",
    reason: SKIP_CLEANUP_REASON,
    enumerationAttempted: true,
  });

  const scenarios = [
    {
      name: "raw cleanup failure after enumeration",
      spawnResult: () => runOk(`${JSON.stringify(cleanupFailure)}\n`, { status: 1 }),
      stage: "cleanup",
      reasonFragment: SKIP_CLEANUP_REASON,
      enumerationAttempted: true,
    },
    {
      name: "malformed JSON",
      spawnResult: () => runOk("{not-json\n"),
      stage: "output",
      reasonFragment: "output failed parsing",
      enumerationAttempted: false,
    },
    {
      name: "empty stdout",
      spawnResult: () => runOk("", { status: 134, signal: "SIGABRT" }),
      stage: "output",
      reasonFragment: "output failed parsing",
      enumerationAttempted: false,
    },
    {
      name: "execution error",
      spawnResult: () =>
        runOk("", { error: { code: "ENOEXEC", message: "exec format error" } }),
      stage: "execution",
      reasonFragment: "exec format error",
      enumerationAttempted: false,
    },
    {
      name: "timeout",
      spawnResult: () =>
        runOk("", {
          status: null,
          timedOut: true,
          error: { code: "ETIMEDOUT" },
        }),
      stage: "execution",
      reasonFragment: "timed out after 7000ms",
      enumerationAttempted: false,
    },
    {
      name: "passed raw report with nonzero exit",
      spawnResult: () =>
        runOk(`${JSON.stringify(rawPassedFor("run-1"))}\n`, { status: 1 }),
      stage: "execution",
      reasonFragment: "reported passed but exited with status=1",
      enumerationAttempted: true,
    },
    {
      name: "skipped raw report with nonzero exit",
      spawnResult: () =>
        runOk(`${JSON.stringify(makeRawAttachmentSkip())}\n`, { status: 2 }),
      stage: "execution",
      reasonFragment: "reported skipped but exited with status=2",
      enumerationAttempted: true,
    },
    {
      name: "invalid raw envelope",
      spawnResult: () =>
        runOk(`${JSON.stringify(makeRawPassed({ probeCode: 2 }))}\n`),
      stage: "output",
      reasonFragment: "raw.probeCode must be 1",
      enumerationAttempted: true,
    },
  ];

  for (const scenario of scenarios) {
    const dir = tempDir();
    try {
      const binary = prepareBinary(dir);
      const spawn = mockSpawn(scenario.spawnResult);
      const result = runWindowsSeparateClientProbe({
        binary,
        outDir: path.join(dir, "failure"),
        repoRoot: dir,
        hostPlatform: "windows",
        runs: 1,
        timeoutMs: 7_000,
        now: nextTimestamp(),
        spawnSync: spawn,
      });
      assert.equal(result.status, "failed", scenario.name);
      assert.equal(result.exitCode, 1, scenario.name);
      assert.equal(result.summary.status, "failed", scenario.name);
      const report = result.reports[0];
      assert.equal(report.status, "failed", scenario.name);
      assert.equal(report.stage, scenario.stage, scenario.name);
      assert.equal(
        report.enumerationAttempted,
        scenario.enumerationAttempted,
        scenario.name,
      );
      assert.equal(report.environment, null, scenario.name);
      assert.equal(report.observation, null, scenario.name);
      assert.equal(report.checksum, null, scenario.name);
      assert.deepEqual(report.claims, CLEAR_BOUNDARY_FLAGS, scenario.name);
      assert.ok(report.reason.startsWith("FAIL:"), scenario.name);
      assert.ok(
        report.reason.includes(scenario.reasonFragment),
        `${scenario.name}: expected ${JSON.stringify(scenario.reasonFragment)} in ${JSON.stringify(report.reason)}`,
      );
      assert.equal(
        validateWindowsUiaSeparateClientReport(report).valid,
        false,
        scenario.name,
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("preserves primary client-navigation detail and refcount accounting when cleanup also fails", () => {
  const primaryReason =
    'FAIL: client navigation toggleParent automationId observed null, expected "root"';
  const cleanupReason =
    "cleanup incomplete: host root provider wrapper retained external provider-manager references after UiaDisconnectProvider before WM_DESTROY detach beyond the bounded 5000ms release wait (totalRefCountBeforeOwnerRelease=4, externalReferencesRemaining=3, providerReleaseWaitTimedOut=true, uiaDisconnectProviderBeforeDestroy=true, uiaDisconnectProviderHr=S_OK)";
  const raw = makeRawFailed({
    stage: "client-navigation",
    reason: `${primaryReason}; ${cleanupReason}`,
    enumerationAttempted: true,
  });
  const dir = tempDir();
  try {
    const binary = prepareBinary(dir);
    const spawn = mockSpawn(() => runOk(`${JSON.stringify(raw)}\n`, { status: 1 }));
    const result = runWindowsSeparateClientProbe({
      binary,
      outDir: path.join(dir, "combined-failure"),
      repoRoot: dir,
      hostPlatform: "windows",
      runs: 2,
      now: nextTimestamp(),
      spawnSync: spawn,
    });

    assert.deepEqual(validateWindowsUiaSeparateClientRawReport(raw), {
      valid: true,
      status: "failed",
      errors: [],
    });
    assert.equal(result.status, "failed");
    assert.equal(result.summary.status, "failed");
    assert.equal(result.summary.stage, "client-navigation");
    assert.equal(result.summary.repeatStage, "client-navigation");
    assert.equal(result.summary.reasons[0], raw.reason);
    assert.equal(result.summary.reasons[1], raw.reason);

    const report = result.reports[0];
    assert.equal(report.status, "failed");
    assert.equal(report.stage, "client-navigation");
    assert.equal(report.reason, raw.reason);
    assert.match(report.reason, /toggleParent automationId observed null/);
    assert.match(report.reason, /after UiaDisconnectProvider before WM_DESTROY detach/);
    assert.match(report.reason, /bounded 5000ms release wait/);
    assert.match(report.reason, /totalRefCountBeforeOwnerRelease=4/);
    assert.match(report.reason, /externalReferencesRemaining=3/);
    assert.match(report.reason, /providerReleaseWaitTimedOut=true/);
    assert.match(report.reason, /uiaDisconnectProviderBeforeDestroy=true/);
    assert.match(report.reason, /uiaDisconnectProviderHr=S_OK/);
    assert.match(report.reason, /uiaDisconnectProviderHr=S_OK/);
    assert.equal(report.enumerationAttempted, true);
    assert.equal(report.environment, null);
    assert.equal(report.observation, null);
    assert.equal(report.checksum, null);
    assert.deepEqual(report.claims, CLEAR_BOUNDARY_FLAGS);
    assert.equal(validateWindowsUiaSeparateClientReport(report).valid, false);

    const log = fs.readFileSync(result.logPaths[0], "utf8");
    assert.match(log, /report: status=failed stage=client-navigation /);
    assert.match(log, /externalReferencesRemaining=3/);
    assert.match(log, /validation: failed-report-rejected:/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("native sources enforce AutoSetFocus policy and disconnect-before-destroy cleanup", () => {
  const hostPath = fileURLToPath(
    new URL(
      "../../scripts/accessibility-desktop/windows-uia-separate-host.cpp",
      import.meta.url,
    ),
  );
  const clientPath = fileURLToPath(
    new URL(
      "../../scripts/accessibility-desktop/windows-uia-separate-client.cpp",
      import.meta.url,
    ),
  );
  const hostSource = fs.readFileSync(hostPath, "utf8");
  const clientSource = fs.readFileSync(clientPath, "utf8");

  const cleanupStart = hostSource.indexOf("auto cleanupResources =");
  const cleanupEnd = hostSource.indexOf("auto failureAfterResources =", cleanupStart);
  assert.ok(cleanupStart >= 0 && cleanupEnd > cleanupStart);
  const cleanupSection = hostSource.slice(cleanupStart, cleanupEnd);
  const disconnectIndex = cleanupSection.indexOf(
    "HRESULT disconnectHr = UiaDisconnectProvider(wrapper)",
  );
  const destroyIndex = cleanupSection.indexOf(
    "BOOL destroyed = DestroyWindow(hostHwnd)",
  );
  assert.ok(disconnectIndex >= 0, "cleanup must call UiaDisconnectProvider");
  assert.ok(
    destroyIndex > disconnectIndex,
    "UiaDisconnectProvider must run before DestroyWindow/WM_DESTROY",
  );
  assert.match(cleanupSection, /windowContext->wrapper = NULL;/);
  assert.match(cleanupSection, /providerReleaseWaitTimedOut/);
  assert.match(cleanupSection, /totalRefCountBeforeOwnerRelease/);
  assert.match(cleanupSection, /externalReferencesRemaining/);
  assert.match(cleanupSection, /appendCleanupError\(detail\.str\(\)\)/);
  assert.match(hostSource, /providerReleaseWaitTimedOut/);
  assert.match(hostSource, /uiaDisconnectProviderBeforeDestroy/);
  assert.match(hostSource, /rootRuntimeIdNull/);
  assert.match(hostSource, /provider SetFocus path was invoked; OS focus must not be claimed/);
  assert.match(hostSource, /hostProvider\.setFocusCalled/);
  assert.match(hostSource, /setFocusCalled = true;\s*return E_NOTIMPL;/);
  assert.match(hostSource, /failureAfterResources[\s\S]*result\.reason \+= "; " \+ cleanupDetail/);

  const policyStart = clientSource.indexOf(
    "IUIAutomation::QueryInterface(IID_IUIAutomation2)",
  );
  const beforeIndex = clientSource.indexOf("get_AutoSetFocus(&autoSetFocusBefore)");
  const disableIndex = clientSource.indexOf("put_AutoSetFocus(FALSE)");
  const afterIndex = clientSource.indexOf("get_AutoSetFocus(&autoSetFocusAfter)");
  const attachIndex = clientSource.indexOf("automation.get()->ElementFromHandle(");
  assert.ok(policyStart >= 0, "client must query IUIAutomation2");
  assert.ok(beforeIndex > policyStart, "client must read AutoSetFocus before disabling");
  assert.ok(disableIndex > beforeIndex, "client must disable AutoSetFocus");
  assert.ok(afterIndex > disableIndex, "client must verify AutoSetFocus was disabled");
  assert.ok(
    attachIndex > afterIndex,
    "ElementFromHandle must run after AutoSetFocus is disabled and verified",
  );
  assert.match(clientSource, /CLSID_CUIAutomation8/);
  assert.match(clientSource, /BOOL autoSetFocusBefore/);
  assert.match(clientSource, /BOOL autoSetFocusAfter/);
  assert.doesNotMatch(clientSource, /VARIANT_BOOL autoSetFocus/);
  assert.doesNotMatch(clientSource, /\.SetFocus\s*\(/);
});

test("incomplete cleanup in otherwise valid pass or attachment-SKIP raw evidence downgrades to FAILURE", () => {
  for (const [name, raw] of [
    [
      "passed raw cleanup bit",
      makeRawPassed({
        environment: makePassedEnvironment({ runId: "run-1" }),
        observation: {
          ...makeObservation({ runId: "run-1" }),
          cleanup: {
            ...makeObservation().cleanup,
            clientProcessExited: false,
            cleanupComplete: false,
          },
        },
      }),
    ],
    [
      "passed raw environment cleanup bit",
      makeRawPassed({
        environment: {
          ...makePassedEnvironment({ runId: "run-1" }),
          cleanupComplete: false,
        },
      }),
    ],
    [
      "attachment skip raw cleanup bit",
      makeRawAttachmentSkip({
        runId: "run-1",
        environment: {
          ...makeAttachmentSkipEnvironment({ runId: "run-1" }),
          cleanupComplete: false,
        },
      }),
    ],
  ]) {
    const dir = tempDir();
    try {
      const binary = prepareBinary(dir);
      const spawn = mockSpawn(() => runOk(`${JSON.stringify(raw)}\n`));
      const result = runWindowsSeparateClientProbe({
        binary,
        outDir: path.join(dir, "cleanup-downgrade"),
        repoRoot: dir,
        hostPlatform: "windows",
        runs: 1,
        now: nextTimestamp(),
        spawnSync: spawn,
      });
      assert.equal(result.status, "failed", name);
      assert.equal(result.exitCode, 1, name);
      assert.equal(result.summary.status, "failed", name);
      const report = result.reports[0];
      assert.equal(report.status, "failed", name);
      assert.equal(report.stage, "output", name);
      assert.equal(report.enumerationAttempted, raw.enumerationAttempted, name);
      assert.equal(report.environment, null, name);
      assert.equal(report.observation, null, name);
      assert.match(report.reason, /cleanup/, name);
      assert.equal(
        validateWindowsUiaSeparateClientReport(report).valid,
        false,
        name,
      );
      assert.match(
        fs.readFileSync(result.logPaths[0], "utf8"),
        /validation: failed-report-rejected:/,
        name,
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("promoted, fabricated, or weakly separated raw observations downgrade to explicit FAILURE", () => {
  const promotedObservation = makeObservation();
  promotedObservation.flags.screenReaderObserved = true;
  promotedObservation.flags.inspectorObserved = true;
  promotedObservation.flags.osFocusDelivered = true;
  promotedObservation.flags.physicalDesktopL3Observed = true;
  promotedObservation.flags.timingClaimed = true;
  promotedObservation.flags.gatePassClaimed = true;
  promotedObservation.flags.superiorityClaimed = true;

  const fabricatedObservation = makeObservation();
  fabricatedObservation.clientProperties.button.bounds.height = 35;
  fabricatedObservation.clientPatterns.invoke.invoked = false;
  fabricatedObservation.actionQueue.countAfter = 2;
  fabricatedObservation.actionQueue.delta = 2;

  const weakEnvironment = makePassedEnvironment();
  weakEnvironment.clientIpc.serverProcessReused = true;
  weakEnvironment.clientIpc.retainedProviderPointerCalls = true;

  for (const [name, raw] of [
    [
      "promoted observation flags",
      makeRawPassed({ observation: promotedObservation }),
    ],
    [
      "fabricated client/action observations",
      makeRawPassed({ observation: fabricatedObservation }),
    ],
    [
      "weak process separation",
      makeRawPassed({ environment: weakEnvironment }),
    ],
  ]) {
    const dir = tempDir();
    try {
      const binary = prepareBinary(dir);
      const spawn = mockSpawn(() => runOk(`${JSON.stringify(raw)}\n`));
      const result = runWindowsSeparateClientProbe({
        binary,
        outDir: path.join(dir, "downgrade"),
        repoRoot: dir,
        hostPlatform: "windows",
        runs: 1,
        now: nextTimestamp(),
        spawnSync: spawn,
      });
      assert.equal(result.status, "failed", name);
      assert.equal(result.exitCode, 1, name);
      const report = result.reports[0];
      assert.equal(report.status, "failed", name);
      assert.equal(report.stage, "output", name);
      assert.equal(report.environment, null, name);
      assert.equal(report.observation, null, name);
      assert.equal(report.checksum, null, name);
      assert.equal(report.enumerationAttempted, true, name);
      assert.deepEqual(report.claims, CLEAR_BOUNDARY_FLAGS, name);
      assert.match(report.reason, /^FAIL: /, name);
      assert.match(report.reason, /failed strict schema validation/, name);
      assert.equal(
        validateWindowsUiaSeparateClientReport(report).valid,
        false,
        name,
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("repeat drift, reused PIDs, and attachment-HR drift fail the pair", () => {
  const scenarios = [
    {
      name: "observation drift",
      makePair: () => {
        const rawReports = [rawPassedFor("run-1"), rawPassedFor("run-2")];
        rawReports[1].observation.actionQueue.records[0].action = 2;
        return rawReports;
      },
      fragment: "repeat statuses differ",
    },
    {
      name: "reused host PID",
      makePair: () => {
        const first = rawPassedFor("run-1");
        const second = rawPassedFor("run-2");
        second.environment.hostProcessId = first.environment.hostProcessId;
        second.environment.clientReportedServerProcessId =
          first.environment.hostProcessId;
        second.environment.clientIpc.serverProcessId =
          first.environment.hostProcessId;
        return [first, second];
      },
      fragment: "hostProcessId repeated",
    },
    {
      name: "reused host HWND",
      makePair: () => {
        const first = rawPassedFor("run-1");
        const second = rawPassedFor("run-2");
        second.environment.hostHwnd = structuredClone(first.environment.hostHwnd);
        second.environment.clientReportedHostHwnd =
          structuredClone(first.environment.hostHwnd);
        second.environment.clientIpc.hostHwndDecimal =
          first.environment.hostHwnd.decimal;
        second.environment.clientIpc.hostHwndHex =
          first.environment.hostHwnd.hex;
        return [first, second];
      },
      fragment: "distinct ephemeral host HWND",
    },
    {
      name: "attachment HR mismatch",
      makePair: () => [
        makeRawAttachmentSkip({
          runId: "run-1",
          elementFromHandleHr: "UIA_E_NOTSUPPORTED",
        }),
        makeRawAttachmentSkip({
          runId: "run-2",
          elementFromHandleHr: "UIA_E_TIMEOUT",
        }),
      ],
      fragment: "skipped observations differ",
    },
    {
      name: "attachment cleanup drift",
      makePair: () => {
        const rawReports = [
          makeRawAttachmentSkip({
            runId: "run-1",
            elementFromHandleHr: "UIA_E_NOTSUPPORTED",
          }),
          makeRawAttachmentSkip({
            runId: "run-2",
            elementFromHandleHr: "UIA_E_NOTSUPPORTED",
          }),
        ];
        rawReports[1].environment.diagnostics[4].detail =
          "cleanup failed after enumeration";
        rawReports[1].environment.diagnostics[4].outcome = "failed";
        return rawReports;
      },
      fragment: "repeat statuses differ",
    },
  ];

  for (const scenario of scenarios) {
    const dir = tempDir();
    try {
      const binary = prepareBinary(dir);
      const rawReports = scenario.makePair();
      let index = 0;
      const spawn = mockSpawn(() =>
        runOk(`${JSON.stringify(rawReports[index++])}\n`),
      );
      const result = runWindowsSeparateClientProbe({
        binary,
        outDir: path.join(dir, "drift"),
        repoRoot: dir,
        hostPlatform: "windows",
        now: nextTimestamp(),
        spawnSync: spawn,
      });
      assert.equal(result.status, "failed", scenario.name);
      assert.equal(result.exitCode, 1, scenario.name);
      assert.equal(result.summary.status, "failed", scenario.name);
      assert.equal(result.summary.pairValidation.valid, false, scenario.name);
      assert.ok(
        result.summary.pairValidation.errors.some(error =>
          error.includes(scenario.fragment),
        ),
        `${scenario.name}: expected ${JSON.stringify(scenario.fragment)} in ${JSON.stringify(result.summary.pairValidation.errors)}`,
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("single-run mode writes one validated normalized report", () => {
  const dir = tempDir();
  try {
    const binary = prepareBinary(dir);
    const spawn = mockSpawn(() => runOk(`${JSON.stringify(rawPassedFor("run-1"))}\n`));
    const result = runWindowsSeparateClientProbe({
      binary,
      outDir: path.join(dir, "single"),
      repoRoot: dir,
      hostPlatform: "windows",
      runs: 1,
      now: nextTimestamp(),
      spawnSync: spawn,
    });
    assert.equal(result.status, "passed");
    assert.equal(result.exitCode, 0);
    assert.equal(result.reports.length, 1);
    assert.equal(result.reportPaths.length, 1);
    assert.equal(result.logPaths.length, 1);
    assert.equal(fs.existsSync(path.join(dir, "single", "repeat-report.json")), false);
    assert.equal(result.summary.runs, 1);
    assert.equal(result.summary.repeatReport, null);
    assert.equal(result.summary.repeatStable, false);
    assert.equal(result.summary.pairValidation, null);
    assert.equal(result.summary.repeatChecksum, null);
    assert.equal(result.summary.repeatHostProcessId, null);
    assert.equal(result.summary.hostProcessId, 5001);
    assert.equal(validateWindowsUiaSeparateClientReport(result.reports[0]).valid, true);
    assert.equal(spawn.calls.length, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
