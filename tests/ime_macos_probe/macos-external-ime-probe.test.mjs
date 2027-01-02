import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  EXECUTION_SKIP_REASON_DETAIL,
  PLATFORM_SKIP_REASON_DETAIL,
  buildNormalizedReport,
  makeSyntheticFailedReport,
  makeSyntheticSkipReport,
  normalizeRawReport,
  runMacosExternalImeProbe,
} from "../../scripts/ime-macos/macos-external-ime-probe.mjs";
import {
  EVIDENCE_BOUNDARY,
  PASSED_REASON,
} from "../../scripts/ime-macos/report-schema.mjs";
import {
  validateReportObject,
  validateRawReportObject,
  validateReportForRunner,
} from "../../scripts/ime-macos/validate-report.mjs";
import {
  APPKIT_RESOURCE_FREE_SKIP_REASON,
  WINDOW_SESSION_SKIP_REASON,
  makeActivation,
  makeAppkitInitSkipEvidence,
  makeCleanup,
  makeFailedActivation,
  makeNoSourceSkipEvidence,
  makeObservation,
  makeRawFailed,
  makeRawPassed,
  makeRawSkippedNoSource,
  makeRawSkippedAppkitInit,
  makeRawSkippedAppkitInitResourceFree,
  makeRawSkippedWindowSession,
  makeResourceFreeAppkitInitSkipEvidence,
  makeWindowSessionSkipEvidence,
} from "./composition-fixture.mjs";

const GENERATED_AT = "2026-12-30T00:00:00.000Z";
const PROBE_SOURCE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../scripts/ime-macos/macos-external-ime-probe.mm",
);

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "moui-ime-macos-probe-"));
}

function rawWriteSpawn(raw, status = 0) {
  const calls = [];
  const spawn = (command, args, options) => {
    calls.push({ command, args, options });
    if (command === "bash") {
      fs.mkdirSync(path.dirname(args[1]), { recursive: true });
      fs.writeFileSync(
        path.join(args[1], "build-status.json"),
        '{"status":"built"}\n',
      );
      return { stdout: "", stderr: "", status: 0, signal: null };
    }
    const reportIndex = args.indexOf("--report");
    const payload =
      typeof raw === "function" ? raw(args[reportIndex + 1]) : raw;
    fs.writeFileSync(args[reportIndex + 1], JSON.stringify(payload));
    return { stdout: "", stderr: "", status, signal: null };
  };
  spawn.calls = calls;
  return spawn;
}

test("non-macOS hosts emit a strict platform SKIP without spawning", () => {
  const dir = tempDir();
  try {
    const result = runMacosExternalImeProbe({
      outDir: dir,
      hostPlatform: "linux",
      generatedAt: GENERATED_AT,
    });
    assert.equal(result.status, "skipped");
    assert.equal(result.report.stage, "platform");
    assert.equal(result.report.reason, `SKIP: ${PLATFORM_SKIP_REASON_DETAIL}`);
    assert.equal(result.report.evidenceBoundary, EVIDENCE_BOUNDARY);
    assert.equal(result.report.checksum, null);
    assert.deepEqual(result.report.skipEvidence.enumeratedSources, []);
    assert.equal(result.report.skipEvidence.cleanup, null);
    validateReportObject(result.report);
    assert.deepEqual(JSON.parse(fs.readFileSync(result.reportPath, "utf8")), result.report);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("missing probe binary emits a strict tooling SKIP", () => {
  const dir = tempDir();
  try {
    const result = runMacosExternalImeProbe({
      outDir: dir,
      hostPlatform: "darwin",
      binary: path.join(dir, "missing-binary"),
      build: false,
      generatedAt: GENERATED_AT,
    });
    assert.equal(result.status, "skipped");
    assert.equal(result.report.stage, "tooling");
    assert.equal(result.report.reason, `SKIP: ${EXECUTION_SKIP_REASON_DETAIL}`);
    validateReportObject(result.report);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("raw passed and skipped reports normalize into strict reports", () => {
  const passed = buildNormalizedReport(makeRawPassed(), {
    runId: "run-1",
    generatedAt: GENERATED_AT,
  });
  assert.equal(passed.status, "passed");
  assert.equal(passed.reason, PASSED_REASON);
  assert.equal(passed.stage, "complete");
  assert.equal(passed.checksum, buildNormalizedReport(makeRawPassed(), { runId: "run-2", generatedAt: GENERATED_AT }).checksum);

  const skipped = buildNormalizedReport(makeRawSkippedNoSource(), {
    runId: "run-1",
    generatedAt: GENERATED_AT,
  });
  assert.equal(skipped.status, "skipped");
  assert.equal(skipped.stage, "input-source");
  assert.equal(skipped.checksum, null);
  assert.equal(skipped.skipEvidence.enumeratedSources.length, 1);
});

test("appkit-init SKIP normalizes to an accepted honest SKIP with complete cleanup", () => {
  const raw = makeRawSkippedAppkitInit();
  const normalized = buildNormalizedReport(raw, {
    runId: "run-1",
    generatedAt: GENERATED_AT,
  });
  assert.equal(normalized.status, "skipped");
  assert.equal(normalized.stage, "appkit-init");
  assert.equal(normalized.reason, raw.reason);
  assert.equal(normalized.skipEvidence.cleanup.firstResponderCleared, true);
  assert.equal(normalized.skipEvidence.cleanup.cleanupComplete, true);
  assert.equal(validateReportObject(normalized).status, "skipped");
});

test("appkit-init SKIP with incomplete first-responder cleanup fails closed", () => {
  const raw = makeRawSkippedAppkitInit({
    skipEvidence: makeAppkitInitSkipEvidence({
      cleanup: {
        ...makeObservation().cleanup,
        firstResponderCleared: false,
        cleanupComplete: false,
      },
    }),
  });
  assert.throws(
    () => buildNormalizedReport(raw, {
      runId: "run-1",
      generatedAt: GENERATED_AT,
    }),
    /skipEvidence\.cleanup\.firstResponderCleared must be true/,
  );

  const dir = tempDir();
  try {
    fs.writeFileSync(path.join(dir, "probe"), "");
    const result = runMacosExternalImeProbe({
      repoRoot: dir,
      outDir: dir,
      hostPlatform: "darwin",
      binary: path.join(dir, "probe"),
      build: false,
      spawnSync: rawWriteSpawn(raw, 0),
      generatedAt: GENERATED_AT,
    });
    assert.equal(result.status, "failed");
    assert.equal(result.report.stage, "validation");
    assert.match(
      result.report.reason,
      /skipEvidence\.cleanup\.firstResponderCleared must be true/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("window-session SKIP normalizes cleanup and rejects activation or incomplete cleanup", () => {
  const raw = makeRawSkippedWindowSession();
  const normalized = buildNormalizedReport(raw, {
    runId: "run-1",
    generatedAt: GENERATED_AT,
  });
  assert.equal(normalized.status, "skipped");
  assert.equal(normalized.stage, "window-session");
  assert.equal(normalized.reason, WINDOW_SESSION_SKIP_REASON);
  assert.equal(normalized.skipEvidence.activation, null);
  assert.equal(normalized.skipEvidence.cleanup.cleanupComplete, true);
  assert.equal(validateReportObject(normalized).status, "skipped");

  const withActivation = makeRawSkippedWindowSession({
    skipEvidence: makeWindowSessionSkipEvidence({
      activation: makeActivation(),
    }),
  });
  assert.throws(
    () => buildNormalizedReport(withActivation, {
      runId: "run-1",
      generatedAt: GENERATED_AT,
    }),
    /window-session SKIP must not claim activation evidence/,
  );

  const incompleteCleanup = makeRawSkippedWindowSession({
    skipEvidence: makeWindowSessionSkipEvidence({
      cleanup: makeCleanup({
        activationPolicyRestored: false,
        cleanupComplete: false,
      }),
    }),
  });
  assert.throws(
    () => buildNormalizedReport(incompleteCleanup, {
      runId: "run-1",
      generatedAt: GENERATED_AT,
    }),
    /skipEvidence\.cleanup\.activationPolicyRestored must be true/,
  );
});

test("resource-free appkit-init SKIP normalizes null evidence and rejects cleanup claims", () => {
  const raw = makeRawSkippedAppkitInitResourceFree();
  const normalized = buildNormalizedReport(raw, {
    runId: "run-1",
    generatedAt: GENERATED_AT,
  });
  assert.equal(normalized.status, "skipped");
  assert.equal(normalized.stage, "appkit-init");
  assert.equal(normalized.reason, APPKIT_RESOURCE_FREE_SKIP_REASON);
  assert.equal(normalized.skipEvidence.activation, null);
  assert.equal(normalized.skipEvidence.cleanup, null);
  assert.equal(validateReportObject(normalized).status, "skipped");

  const withCleanup = makeRawSkippedAppkitInitResourceFree({
    skipEvidence: makeResourceFreeAppkitInitSkipEvidence({
      cleanup: makeCleanup(),
    }),
  });
  assert.throws(
    () => buildNormalizedReport(withCleanup, {
      runId: "run-1",
      generatedAt: GENERATED_AT,
    }),
    /resource-free appkit-init SKIP must not claim cleanup/,
  );

  const wrongReasonSkip = makeResourceFreeAppkitInitSkipEvidence({
    reasonDetail: "AppKit prerequisite unavailable",
  });
  const wrongReasonRaw = makeRawSkippedAppkitInitResourceFree({
    skipEvidence: wrongReasonSkip,
    reason: "SKIP: AppKit prerequisite unavailable",
  });
  assert.throws(
    () => buildNormalizedReport(wrongReasonRaw, {
      runId: "run-1",
      generatedAt: GENERATED_AT,
    }),
    /resource-free appkit-init SKIP must record NSApplication initialization failure/,
  );
});

test("appkit-init SKIP rejects successful or malformed activation records", () => {
  const activated = makeRawSkippedAppkitInit({
    skipEvidence: makeAppkitInitSkipEvidence({
      activation: makeActivation(),
    }),
  });
  assert.throws(
    () => buildNormalizedReport(activated, {
      runId: "run-1",
      generatedAt: GENERATED_AT,
    }),
    /appkit-init SKIP with an activation record must record failed deterministic activation flags/,
  );

  const malformedTelemetry = makeRawSkippedAppkitInit({
    skipEvidence: makeAppkitInitSkipEvidence({
      activation: makeFailedActivation({ attemptCount: 65 }),
    }),
  });
  assert.throws(
    () => buildNormalizedReport(malformedTelemetry, {
      runId: "run-1",
      generatedAt: GENERATED_AT,
    }),
    /attemptCount must be an integer from 1 through 64/,
  );

  const malformedResult = makeRawSkippedAppkitInit({
    skipEvidence: makeAppkitInitSkipEvidence({
      activation: makeFailedActivation({
        result: { windowKey: "false" },
      }),
    }),
  });
  assert.throws(
    () => buildNormalizedReport(malformedResult, {
      runId: "run-1",
      generatedAt: GENERATED_AT,
    }),
    /activation\.result\.windowKey must be boolean/,
  );

  const activationWithoutCleanup = makeRawSkippedAppkitInit({
    skipEvidence: makeAppkitInitSkipEvidence({
      cleanup: null,
    }),
  });
  assert.throws(
    () => buildNormalizedReport(activationWithoutCleanup, {
      runId: "run-1",
      generatedAt: GENERATED_AT,
    }),
    /appkit-init activation failure must record cleanup/,
  );
});

test("raw cleanup failure normalizes as failed rather than skipped", () => {
  const raw = makeRawFailed({
    stage: "cleanup",
    reason:
      "window, input context, activation policy, monitor, or bridge cleanup could not be verified",
    cleanup: makeCleanup({
      activationPolicyRestored: false,
      activationMonitorInvalidated: false,
      cleanupComplete: false,
    }),
  });
  const normalized = buildNormalizedReport(raw, {
    runId: "run-1",
    generatedAt: GENERATED_AT,
  });
  assert.equal(normalized.status, "failed");
  assert.equal(normalized.stage, "cleanup");
  assert.equal(normalized.skipEvidence, null);
  assert.equal(
    normalized.failureEvidence.cleanup.activationPolicyRestored,
    false,
  );
  assert.equal(
    normalized.failureEvidence.cleanup.activationMonitorInvalidated,
    false,
  );
  assert.equal(normalized.failureEvidence.cleanup.cleanupComplete, false);
  assert.equal(validateReportForRunner(normalized).failed, true);
  assert.throws(
    () => validateReportObject(normalized),
    /probe failed/,
  );
});

test("probe cleanup proves client identity, active clearing, and detachment", () => {
  const source = fs.readFileSync(PROBE_SOURCE, "utf8");
  assert.match(source, /\[window makeFirstResponder:nil\];/);
  assert.match(source, /\[client resignFirstResponder\];/);
  assert.match(
    source,
    /cleanup\.firstResponderCleared = window\.firstResponder != client;/,
  );
  assert.match(source, /\[client removeFromSuperview\];/);
  assert.match(
    source,
    /cleanup\.clientDetached =\s*window\.contentView != client &&\s*client\.superview == nil;/,
  );
  assert.match(
    source,
    /cleanup\.contextDeactivated =\s*\[NSTextInputContext currentInputContext\] != probeContext;/,
  );
  const clearResponderIndex = source.indexOf(
    "cleanup.firstResponderCleared = window.firstResponder != client;",
  );
  const detachIndex = source.indexOf(
    "cleanup.clientDetached =\n      window.contentView != client && client.superview == nil;",
  );
  const deactivationCheckIndex = source.indexOf(
    "[NSTextInputContext currentInputContext] != probeContext",
  );
  assert.ok(clearResponderIndex >= 0);
  assert.ok(detachIndex >= 0);
  assert.ok(detachIndex > clearResponderIndex);
  assert.ok(
    deactivationCheckIndex > detachIndex,
    "probe context deactivation must be verified after clearing and detaching the client",
  );
  assert.doesNotMatch(
    source,
    /cleanup\.firstResponderCleared = window\.firstResponder == nil/,
  );
});

test("probe activates a visible Regular window with bounded main-loop diagnostics", () => {
  const source = fs.readFileSync(PROBE_SOURCE, "utf8");
  assert.match(source, /NSRect visible = \[screen visibleFrame\];/);
  assert.match(source, /ProbeWindowFrame\(screen, &probeFrame, &probeFrameOnScreen\)/);
  assert.doesNotMatch(source, /NSMakeRect\(-10000/);
  assert.doesNotMatch(source, /window\.alphaValue = 0\.0/);
  assert.match(source, /window\.alphaValue = 1\.0;/);
  assert.match(
    source,
    /setActivationPolicy:NSApplicationActivationPolicyRegular/,
  );
  assert.match(source, /\[app finishLaunching\];/);
  assert.match(
    source,
    /activateWithOptions:\(NSApplicationActivateAllWindows \|/,
  );
  assert.match(source, /activateIgnoringOtherApps:YES/);
  assert.match(source, /\[window orderFrontRegardless\];/);
  assert.match(source, /\[window makeKeyAndOrderFront:nil\];/);
  assert.match(source, /\[window makeFirstResponder:client\];/);
  assert.match(source, /\[client\.probeInputContext activate\];/);
  assert.match(source, /kActivationMonitorIntervalSeconds = 0\.25;/);
  assert.match(source, /kActivationMonitorIntervalMs = 250;/);
  assert.match(source, /kActivationMonitorBudgetMs = 8000;/);
  assert.match(source, /kActivationDiagnosticCap = 16;/);
  assert.match(source, /kActivationMaxAttempts = 64;/);
  assert.match(source, /kActivationMaxDiagnosticsTotal = 64;/);
  assert.match(source, /\[NSRunLoop mainRunLoop\] addTimer:timer/);
  assert.match(source, /RunBoundedActivationEventLoop\(gActivationMonitorApp\);/);
  assert.match(source, /\[app run\];/);
  assert.match(source, /\[app stop:nil\];/);
  assert.match(source, /\[app postEvent:wakeEvent atStart:YES\];/);
  assert.match(source, /gActivationRunDeadlineTimer/);
  assert.match(source, /StopActivationEventLoopIfRunning\(/);
  assert.match(source, /"moui-sun-macos-ime-activation-diagnostic "/);
  assert.match(source, /ActivationMonitorInvalidated\(\)/);
  assert.match(source, /RestoreActivationPolicy\(app, originalPolicy\)/);
  assert.match(
    source,
    /counts\.setMarkedText =\s*static_cast<int32_t>\(client\.preeditUpdates\.size\(\)\);/,
  );
  assert.match(source, /CallbackRecordsJson\(client\.callbackRecords\)/);
  assert.doesNotMatch(source, /frames=/);
});

test("probe source sort key uses an explicit NUL separator matching the validator", () => {
  const source = fs.readFileSync(PROBE_SOURCE, "utf8");
  const functionStart = source.indexOf("std::string SourceSortKey(");
  const functionEnd = source.indexOf("void SortAndDedupeSources(", functionStart);
  assert.ok(functionStart >= 0, "probe must define SourceSortKey");
  assert.ok(functionEnd > functionStart, "probe must sort sources through SourceSortKey");
  const sortKeyBody = source.slice(functionStart, functionEnd);
  assert.match(sortKeyBody, /std::string key = descriptor\.sourceId;/);
  assert.match(sortKeyBody, /key\.push_back\('\\0'\);/);
  assert.match(
    sortKeyBody,
    /key \+= descriptor\.hasModeId \? descriptor\.modeId : "";/,
  );
  assert.doesNotMatch(
    sortKeyBody,
    /\+ "\\0"/,
    "C-string concatenation treats \\0 as an empty terminator and loses the separator",
  );
});

test("probe bounds and prioritizes composition selection while accumulating restores", () => {
  const source = fs.readFileSync(PROBE_SOURCE, "utf8");
  assert.match(source, /constexpr size_t kMaxSelectionAttempts = 8;/);
  assert.match(
    source,
    /constexpr NSTimeInterval kSelectionVerificationPumpSeconds = 0\.1;/,
  );

  const priorityStart = source.indexOf(
    "int32_t CandidateSelectionPriority(",
  );
  const orderStart = source.indexOf(
    "std::vector<SourceDescriptor> OrderSelectionCandidates(",
    priorityStart,
  );
  const orderEnd = source.indexOf("struct CallbackRecord {", orderStart);
  assert.ok(priorityStart >= 0 && orderStart > priorityStart && orderEnd > orderStart);
  const priorityBody = source.slice(priorityStart, orderStart);
  assert.match(
    priorityBody,
    /if \(kind == CandidateKind::Pinyin\) \{\s*return 0;/,
  );
  assert.match(
    priorityBody,
    /modeId == kStandardJapaneseCompositionModeId \? 0 : 1;/,
  );
  const orderBody = source.slice(orderStart, orderEnd);
  assert.match(orderBody, /std::stable_sort\(/);
  assert.match(orderBody, /CandidateSelectionPriority\(left\)/);
  assert.match(orderBody, /CandidateSelectionPriority\(right\)/);
  assert.match(orderBody, /return SourceSortKey\(left\) < SourceSortKey\(right\);/);
  assert.match(orderBody, /ordered\.size\(\) > kMaxSelectionAttempts/);
  assert.match(orderBody, /ordered\.resize\(kMaxSelectionAttempts\);/);

  const loopStart = source.indexOf(
    "std::vector<SourceDescriptor> selectionPlan =",
  );
  const failureStart = source.indexOf("if (!selectionSucceeded) {", loopStart);
  const successStart = source.indexOf(
    "SourceDescriptor selected = successfulSelection.selected;",
    failureStart,
  );
  assert.ok(loopStart >= 0 && failureStart > loopStart && successStart > failureStart);
  const loopBody = source.slice(loopStart, failureStart);
  assert.match(loopBody, /OrderSelectionCandidates\(candidates\)/);
  assert.match(loopBody, /for \(const SourceDescriptor& candidate : selectionPlan\)/);
  assert.match(
    loopBody,
    /SelectCandidate\(candidate, DetectCandidate\(candidate\)\)/,
  );
  assert.match(loopBody, /selectionAttempts\.push_back\(selection\.attempt\);/);
  assert.match(
    loopBody,
    /AppendUniqueSource\(&probeEnabledSources, sourceId\);/,
  );
  assert.match(loopBody, /if \(selection\.ok\) \{[\s\S]*break;/);

  const failureBody = source.slice(failureStart, successStart);
  assert.match(failureBody, /SelectionFailureDetail\(selectionAttempts\)/);
  assert.match(
    failureBody,
    /FinishSourceState\(currentBefore, probeEnabledSources\)/,
  );
  assert.match(
    failureBody,
    /candidates, selectionAttempts, finish\.enableRestores, nullptr/,
  );
  assert.doesNotMatch(source, /selectedDescriptor/);
  assert.doesNotMatch(
    source,
    /FinishSourceState\(currentBefore, selection\.enabledByProbe\)/,
  );
  assert.equal(
    (source.match(/selection\.enabledByProbe/g) || []).length,
    1,
    "per-attempt enabled sources may only feed the shared accumulator",
  );
  assert.equal(
    (source.match(/FinishSourceState\(currentBefore, probeEnabledSources\)/g) || [])
      .length,
    5,
  );

  const selectStart = source.indexOf("SelectionResult SelectCandidate(");
  const selectEnd = source.indexOf("void PumpRunLoop(NSTimeInterval seconds) {", selectStart);
  assert.ok(selectStart >= 0 && selectEnd > selectStart);
  const selectBody = source.slice(selectStart, selectEnd);
  assert.match(
    selectBody,
    /result\.attempt\.selectStatus = TISSelectInputSource\(selectableTarget\);/,
  );
  assert.match(selectBody, /PumpRunLoop\(kSelectionVerificationPumpSeconds\);/);
  assert.equal((selectBody.match(/PumpRunLoop\(/g) || []).length, 2);
  assert.doesNotMatch(selectBody, /\b(?:for|while)\s*\(/);

  const detailStart = source.indexOf(
    "std::string SelectionFailureDetail(",
  );
  const detailEnd = source.indexOf("NSScreen* ProbeScreen()", detailStart);
  assert.ok(detailStart >= 0 && detailEnd > detailStart);
  const detailBody = source.slice(detailStart, detailEnd);
  assert.match(detailBody, /attempt\.sourceId/);
  assert.match(detailBody, /attempt\.selectStatus/);
  assert.match(detailBody, /attempt\.selectedVerified/);
});

test("probe selects and restores through the enabled selectable TIS list", () => {
  const source = fs.readFileSync(PROBE_SOURCE, "utf8");

  const finishStart = source.indexOf("SourceFinish FinishSourceState(");
  const finishEnd = source.indexOf("struct SelectionResult {", finishStart);
  assert.ok(finishStart >= 0, "probe must define FinishSourceState");
  assert.ok(finishEnd > finishStart, "FinishSourceState must precede SelectionResult");
  const finishBody = source.slice(finishStart, finishEnd);
  assert.match(
    finishBody,
    /CFArrayRef list = TISCreateInputSourceList\(nullptr, false\);/,
    "restoring the original source must select from the enabled list",
  );
  assert.match(
    finishBody,
    /CFArrayRef disableList = TISCreateInputSourceList\(nullptr, true\);/,
    "disabling probe-enabled sources must still use the all-installed list",
  );
  assert.match(
    finishBody,
    /TISSelectInputSource\(target\)/,
  );

  const selectStart = source.indexOf("SelectionResult SelectCandidate(");
  const selectEnd = source.indexOf(
    "void PumpRunLoop(NSTimeInterval seconds) {",
    selectStart,
  );
  assert.ok(selectStart >= 0, "probe must define SelectCandidate");
  assert.ok(selectEnd > selectStart, "SelectCandidate must precede PumpRunLoop definition");
  const selectBody = source.slice(selectStart, selectEnd);
  assert.match(
    selectBody,
    /CFArrayRef installedList = TISCreateInputSourceList\(nullptr, true\);/,
    "enable telemetry must enumerate installed sources including disabled modes",
  );
  assert.match(
    selectBody,
    /CFArrayRef enabledBeforeList =\s*TISCreateInputSourceList\(nullptr, false\);/,
    "pre-enable enabled state must use the selectable list",
  );
  assert.match(
    selectBody,
    /CFArrayRef selectableList =\s*TISCreateInputSourceList\(nullptr, false\);/,
    "selection must re-enumerate enabled selectable sources",
  );
  assert.match(
    selectBody,
    /result\.attempt\.selectStatus = TISSelectInputSource\(selectableTarget\);/,
    "TISSelectInputSource must receive the enabled-list handle",
  );
  assert.doesNotMatch(
    selectBody,
    /TISSelectInputSource\(target\)/,
    "the all-installed handle must not be passed to TISSelectInputSource",
  );
  assert.match(
    selectBody,
    /absent from fresh enabled\/selectable TIS enumeration after/,
  );
  assert.match(
    selectBody,
    /result\.attempt\.selectedVerified =\s*result\.attempt\.selectStatus == 0/,
  );
  assert.doesNotMatch(
    selectBody,
    /\b(?:for|while)\s*\(/,
    "selection retries are bounded by the outer deterministic candidate loop",
  );
});

test("normalization rejects a raw passed reason that is not pinned", () => {
  const raw = makeRawPassed({ reason: "observed something" });
  assert.equal(validateRawReportObject(raw).status, "passed");
  assert.throws(
    () => normalizeRawReport(raw, { runId: "run-1", generatedAt: GENERATED_AT }),
    /pinned passed reason/,
  );
});

test("normalization rejects a raw SKIP whose reason does not pin reasonDetail", () => {
  const raw = makeRawSkippedNoSource();
  raw.reason = "SKIP: something else entirely";
  assert.throws(
    () => buildNormalizedReport(raw, { runId: "run-1", generatedAt: GENERATED_AT }),
    /reasonDetail/,
  );
});

test("darwin run with a mock binary normalizes a no-source SKIP", () => {
  const dir = tempDir();
  try {
    fs.writeFileSync(path.join(dir, "probe"), "");
    const spawn = rawWriteSpawn(makeRawSkippedNoSource(), 0);
    const result = runMacosExternalImeProbe({
      repoRoot: dir,
      outDir: dir,
      hostPlatform: "darwin",
      binary: path.join(dir, "probe"),
      build: false,
      spawnSync: spawn,
      generatedAt: GENERATED_AT,
    });
    assert.equal(result.status, "skipped");
    assert.equal(result.report.stage, "input-source");
    assert.equal(spawn.calls.length, 1);
    assert.equal(spawn.calls[0].command, path.join(dir, "probe"));
    assert.deepEqual(spawn.calls[0].args, [
      "--report",
      path.join(dir, "raw-report-run-1.json"),
    ]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("darwin double run accepts an appkit-init SKIP pair with complete cleanup", () => {
  const dir = tempDir();
  try {
    fs.writeFileSync(path.join(dir, "probe"), "");
    const spawn = rawWriteSpawn(makeRawSkippedAppkitInit(), 0);
    const result = runMacosExternalImeProbe({
      repoRoot: dir,
      outDir: dir,
      hostPlatform: "darwin",
      binary: path.join(dir, "probe"),
      build: false,
      runs: 2,
      spawnSync: spawn,
      generatedAt: GENERATED_AT,
    });
    assert.equal(result.status, "skipped");
    assert.equal(result.pair.valid, true);
    assert.equal(result.pair.repeatStable, true);
    assert.equal(result.pair.skipEvidenceIdentical, true);
    assert.equal(result.reports.length, 2);
    assert.equal(result.report.stage, "appkit-init");
    assert.equal(result.report.skipEvidence.cleanup.cleanupComplete, true);
    assert.equal(fs.existsSync(path.join(dir, "summary.json")), true);
    const summary = JSON.parse(
      fs.readFileSync(path.join(dir, "summary.json"), "utf8"),
    );
    assert.equal(summary.status, "skipped");
    assert.equal(summary.repeatStable, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("darwin double run requires repeat-identical passed checksums", () => {
  const dir = tempDir();
  try {
    fs.writeFileSync(path.join(dir, "probe"), "");
    const spawn = rawWriteSpawn(makeRawPassed(), 0);
    const result = runMacosExternalImeProbe({
      repoRoot: dir,
      outDir: dir,
      hostPlatform: "darwin",
      binary: path.join(dir, "probe"),
      build: false,
      runs: 2,
      spawnSync: spawn,
      generatedAt: GENERATED_AT,
    });
    assert.equal(result.status, "passed");
    assert.equal(result.pair.valid, true);
    assert.equal(result.pair.repeatStable, true);
    assert.equal(result.pair.checksumsEqual, true);
    assert.equal(result.reports.length, 2);
    assert.equal(result.reports[0].checksum, result.reports[1].checksum);
    assert.equal(fs.existsSync(path.join(dir, "summary.json")), true);
    const summary = JSON.parse(fs.readFileSync(path.join(dir, "summary.json"), "utf8"));
    assert.equal(summary.status, "passed");
    assert.equal(summary.repeatStable, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("darwin double run excludes activation retry telemetry from repeat identity", () => {
  const dir = tempDir();
  try {
    fs.writeFileSync(path.join(dir, "probe"), "");
    const spawn = rawWriteSpawn(reportPath => {
      const runIndex = path.basename(reportPath).includes("run-1") ? 1 : 2;
      const observation = makeObservation();
      observation.inputDelivery.activation = makeActivation({
        attemptCount: runIndex,
        elapsedMs: runIndex === 1 ? 0 : 250,
        diagnosticsEmitted: runIndex,
        diagnosticsSuppressed: runIndex === 1 ? 0 : 2,
      });
      return makeRawPassed({ observation });
    }, 0);
    const result = runMacosExternalImeProbe({
      repoRoot: dir,
      outDir: dir,
      hostPlatform: "darwin",
      binary: path.join(dir, "probe"),
      build: false,
      runs: 2,
      spawnSync: spawn,
      generatedAt: GENERATED_AT,
    });
    assert.equal(result.status, "passed");
    assert.equal(result.pair.valid, true);
    assert.equal(result.pair.repeatStable, true);
    assert.equal(result.pair.observationsIdentical, true);
    assert.equal(result.pair.checksumsEqual, true);
    assert.equal(result.reports.length, 2);
    assert.equal(
      result.reports[0].observation.inputDelivery.activation.attemptCount,
      1,
    );
    assert.equal(
      result.reports[1].observation.inputDelivery.activation.attemptCount,
      2,
    );
    assert.equal(result.reports[0].checksum, result.reports[1].checksum);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a binary exit-code mismatch against its raw report fails closed", () => {
  const dir = tempDir();
  try {
    fs.writeFileSync(path.join(dir, "probe"), "");
    const spawn = rawWriteSpawn(makeRawPassed(), 1);
    const result = runMacosExternalImeProbe({
      repoRoot: dir,
      outDir: dir,
      hostPlatform: "darwin",
      binary: path.join(dir, "probe"),
      build: false,
      spawnSync: spawn,
      generatedAt: GENERATED_AT,
    });
    assert.equal(result.status, "failed");
    assert.equal(result.report.stage, "execution");
    assert.match(result.report.reason, /exited 1/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a raw failed report becomes a failed runner report, not a SKIP", () => {
  const dir = tempDir();
  try {
    fs.writeFileSync(path.join(dir, "probe"), "");
    const spawn = rawWriteSpawn(makeRawFailed(), 1);
    const result = runMacosExternalImeProbe({
      repoRoot: dir,
      outDir: dir,
      hostPlatform: "darwin",
      binary: path.join(dir, "probe"),
      build: false,
      spawnSync: spawn,
      generatedAt: GENERATED_AT,
    });
    assert.equal(result.status, "failed");
    assert.equal(result.report.stage, "composition");
    assert.equal(result.report.failureEvidence.detail, result.report.reason);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("synthetic failed reports validate and keep claims false", () => {
  const report = makeSyntheticFailedReport({
    runId: "run-1",
    generatedAt: GENERATED_AT,
    stage: "execution",
    detail: "macOS external IME probe exited 2 without writing a report",
  });
  assert.equal(report.status, "failed");
  assert.equal(report.failureEvidence.cleanup, null);
  assert.equal(report.claims.externalInputMethodCompositionObserved, false);
  const checked = validateReportForRunner(report);
  assert.equal(checked.valid, true);
  assert.equal(checked.failed, true);
  const skip = makeSyntheticSkipReport({
    runId: "run-1",
    generatedAt: GENERATED_AT,
    stage: "tooling",
    reasonDetail: "xcrun is unavailable on the macOS CI runner",
    enumerationMethod: "not attempted: xcrun prerequisite unavailable",
  });
  assert.equal(skip.stage, "tooling");
  validateReportObject(skip);
});

test("a passed observation with a forged checksum is rejected by the validator", () => {
  const raw = makeRawPassed();
  raw.observation = makeObservation();
  const normalized = normalizeRawReport(raw, {
    runId: "run-1",
    generatedAt: GENERATED_AT,
  });
  normalized.checksum = "0".repeat(64);
  assert.throws(() => validateReportObject(normalized), /checksum/);
});
