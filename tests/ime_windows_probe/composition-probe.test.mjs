import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  ALL_FALSE_CLAIMS,
  BUILD_SKIP_STAGES,
  EXTERNAL_UNAVAILABLE_SKIP_REASON,
  EXTERNAL_PRESENT_SKIP_REASON,
  PASSED_CLAIMS,
  PROBE_SKIP_STAGES,
  ROUTE,
  TSF_ONLY_COMPOSITION_SKIP_REASON,
  observationChecksum,
} from "../../scripts/ime-windows/report-schema.mjs";
import {
  executeNativeRun,
  normalizeObservation,
  runProbe,
} from "../../scripts/ime-windows/windows-imm32-composition-probe.mjs";
import {
  validateBuildReportObject,
  validateReportFile,
  validateReportObject,
} from "../../scripts/ime-windows/validate-report.mjs";
import {
  makeBuildReport,
  makeEnvironment,
  makeNativeReport,
  makeObservation,
  makeTsfOnlyObservation,
} from "./windows-probe-fixture.mjs";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const runnerPath = path.resolve(
  repoRoot,
  "scripts/ime-windows/windows-imm32-composition-probe.mjs",
);

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "moui-windows-ime-run-"));
}

function writeJson(dir, name, value) {
  const file = path.join(dir, name);
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  return file;
}

function makeContext() {
  const dir = makeTempDir();
  return {
    dir,
    artifactDir: path.join(dir, "artifacts"),
    outPath: path.join(dir, "report.json"),
    exePath: path.join(dir, "imm32-probe.exe"),
    buildReportPath: path.join(dir, "build-report.json"),
    environmentPath: path.join(dir, "environment.json"),
    timeoutMs: 5000,
    generatedAt: "2026-12-30T00:00:00.000Z",
  };
}

function passedResponse(observation = makeObservation()) {
  return {
    status: 0,
    stdout: JSON.stringify(makeNativeReport({ observation })),
    stderr: "",
    signal: null,
  };
}

function failedNativeResponse(reason, observation = makeObservation()) {
  return {
    status: 1,
    stdout: JSON.stringify(
      makeNativeReport({ status: "failed", reason, observation }),
    ),
    stderr: "",
    signal: null,
  };
}

function skippedNativeResponse() {
  return {
    status: 0,
    stdout: JSON.stringify(makeNativeReport({ status: "skipped" })),
    stderr: "",
    signal: null,
  };
}

function tsfOnlySkippedNativeResponse(observation = makeTsfOnlyObservation()) {
  return {
    status: 0,
    stdout: JSON.stringify(
      makeNativeReport({
        status: "skipped",
        reason: TSF_ONLY_COMPOSITION_SKIP_REASON,
        observation,
      }),
    ),
    stderr: "",
    signal: null,
  };
}

async function runScenario(options = {}) {
  const context = makeContext();
  const buildReport =
    options.buildReport ?? makeBuildReport();
  const environment =
    options.environment ?? makeEnvironment();
  const responses = options.responses ?? [passedResponse()];
  const calls = [];
  let responseIndex = 0;
  const spawnSyncStub = (exePath, args, spawnOptions) => {
    calls.push({ exePath, args, spawnOptions, callIndex: responseIndex + 1 });
    const response =
      typeof responses[responseIndex] === "function"
        ? responses[responseIndex]({ exePath, args, spawnOptions })
        : responses[responseIndex];
    responseIndex += 1;
    return response;
  };
  const result = await runProbe(
    {
      artifactDir: context.artifactDir,
      outPath: context.outPath,
      exePath: context.exePath,
      buildReportPath: context.buildReportPath,
      environmentPath: context.environmentPath,
      timeoutMs: context.timeoutMs,
      generatedAt: context.generatedAt,
    },
    {
      readBuildReport: () => structuredClone(buildReport),
      readEnvironment: () => structuredClone(environment),
      spawnSync: spawnSyncStub,
    },
  );
  return { result, context, calls };
}

async function expectNativeFailure(reason, expectedFailureStage) {
  const { result, context, calls } = await runScenario({
    responses: [failedNativeResponse(reason)],
  });
  assert.equal(result.exitCode, 1);
  assert.equal(result.report.status, "failed");
  assert.equal(result.report.reason, reason);
  assert.equal(result.report.failureStage, expectedFailureStage);
  assert.equal(result.report.observation, null);
  assert.equal(result.report.observationChecksum, null);
  assert.deepEqual(result.report.claims, ALL_FALSE_CLAIMS);
  assert.equal(result.report.runs.length, 1);
  assert.equal(result.report.runs[0].status, "failed");
  assert.equal(result.report.runs[0].reason, reason);
  assert.equal(result.report.repeat.attemptedRuns, 1);
  assert.equal(result.report.repeat.passedRuns, 0);
  assert.equal(result.report.repeat.identical, false);
  assert.equal(calls.length, 1);
  assert.equal(fs.existsSync(context.outPath), true);
  assert.throws(
    () => validateReportObject(result.report),
    /Windows hidden-window IMM32 composition probe failed/,
  );
  return result;
}

test("runner normalizes reversed repeat observations to an identical checksum", async () => {
  const rawRun1 = makeObservation({ externalPresent: true });
  const rawRun2 = makeObservation({ externalPresent: true });
  rawRun2.externalSession.loadedLayouts.reverse();
  rawRun2.externalSession.tsfProfilesObserved.reverse();

  const { result, context, calls } = await runScenario({
    responses: [passedResponse(rawRun1), passedResponse(rawRun2)],
  });
  const { report } = result;
  assert.equal(calls.length, 2);
  assert.equal(result.exitCode, 0);
  assert.equal(report.status, "passed");
  assert.equal(report.repeat.requestedCount, 2);
  assert.equal(report.repeat.attemptedRuns, 2);
  assert.equal(report.repeat.passedRuns, 2);
  assert.equal(report.repeat.identical, true);
  assert.equal(report.repeat.observationFieldsIdentical, true);
  assert.equal(report.repeat.checksumIdentical, true);
  assert.deepEqual(
    report.observation.externalSession.loadedLayouts.map(layout => layout.languageIdHex),
    ["0409", "0411"],
  );
  assert.deepEqual(
    report.observation.externalSession.tsfProfilesObserved.map(
      profile => profile.langIdHex,
    ),
    ["0409", "0411", "0411"],
  );
  assert.equal(
    report.observation.externalSession.reason,
    EXTERNAL_PRESENT_SKIP_REASON,
  );
  assert.equal(report.observation.externalSession.status, "skipped");
  assert.equal(report.observation.externalSession.tsfSessionObserved, false);
  assert.equal(report.observation.externalSession.externalCompositionObserved, false);

  const expectedChecksum = observationChecksum(
    makeObservation({ externalPresent: true }),
  );
  assert.equal(report.observationChecksum, expectedChecksum);
  assert.equal(report.runs[0].observationChecksum, expectedChecksum);
  assert.equal(report.runs[1].observationChecksum, expectedChecksum);
  assert.deepEqual(report.claims, PASSED_CLAIMS);
  assert.notEqual(report.runs[0].artifactDir, report.runs[1].artifactDir);
  assert.match(report.runs[0].artifactDir, /run-1$/);
  assert.match(report.runs[1].artifactDir, /run-2$/);

  for (const run of report.runs) {
    assert.ok(fs.existsSync(run.stdoutLog));
    assert.ok(fs.existsSync(run.stderrLog));
    assert.ok(fs.existsSync(run.nativeJsonPath));
    const savedNative = JSON.parse(fs.readFileSync(run.nativeJsonPath, "utf8"));
    assert.equal(savedNative.kind, "moui-sun-ime-windows-imm32-composition-probe-native");
    assert.deepEqual(
      savedNative.observation.externalSession.loadedLayouts.map(
        layout => layout.languageIdHex,
      ),
      ["0409", "0411"],
    );
  }

  const validated = validateReportFile(context.outPath);
  assert.equal(validated.status, "passed");
  assert.equal(validated.observationChecksum, expectedChecksum);
});

test("runner rejects a passed observation without a real IME input processor", async () => {
  const unavailable = makeObservation({ externalPresent: false });
  assert.equal(
    unavailable.externalSession.reason,
    EXTERNAL_UNAVAILABLE_SKIP_REASON,
  );
  const { result, context } = await runScenario({
    responses: [passedResponse(unavailable), passedResponse(unavailable)],
  });
  assert.equal(result.exitCode, 1);
  assert.equal(result.report.status, "failed");
  assert.equal(result.report.failureStage, "validation");
  assert.match(
    result.report.reason,
    /passed observation requires a real IME file name or an active TSF input-processor profile for layout 00000411/,
  );
  assert.equal(result.report.observation, null);
  assert.deepEqual(result.report.claims, ALL_FALSE_CLAIMS);
  assert.throws(
    () => validateReportFile(context.outPath),
    /Windows hidden-window IMM32 composition probe failed/,
  );
});

test("runner accepts cancel return false when empty-set read-back clears composition", async () => {
  const observation = makeObservation({
    apply: value => {
      value.himc.cancelNotifyReturn = false;
      value.himc.compositionAfterCancelEmpty = false;
      value.himc.compositionAfterCancelUtf16UnitCount = 1;
      value.himc.emptyCompositionSetReturn = true;
      value.himc.compositionAfterEmptySetEmpty = true;
    },
  });
  const { result, context } = await runScenario({
    responses: [passedResponse(observation), passedResponse(observation)],
  });
  assert.equal(result.exitCode, 0);
  assert.equal(result.report.status, "passed");
  assert.equal(result.report.observation.himc.cancelNotifyReturn, false);
  assert.equal(result.report.observation.himc.compositionAfterCancelEmpty, false);
  assert.equal(result.report.observation.himc.compositionAfterEmptySetEmpty, true);
  assert.equal(validateReportFile(context.outPath).status, "passed");
});

test("runner rejects a native pass missing the external IME SKIP contract", async () => {
  const observation = makeObservation();
  observation.externalSession.status = "passed";
  const { result, context } = await runScenario({
    responses: [passedResponse(observation)],
  });
  assert.equal(result.exitCode, 1);
  assert.equal(result.report.status, "failed");
  assert.equal(result.report.failureStage, "validation");
  assert.match(result.report.reason, /strict native report validation failed/);
  assert.match(result.report.reason, /externalSession\.status must be skipped/);
  assert.equal(result.report.observation, null);
  assert.deepEqual(result.report.claims, ALL_FALSE_CLAIMS);
  assert.equal(result.report.runs[0].status, "failed");
  assert.equal(fs.existsSync(context.outPath), true);
});

test("runner fails closed on a detached shim handle", async () => {
  const result = await expectNativeFailure(
    "moui_windows_ime_native_create returned a detached handle",
    "shim",
  );
  assert.equal(result.report.runs[0].exitCode, 1);
});

test("runner fails closed on attach to an invalid HWND", async () => {
  await expectNativeFailure(
    "moui_windows_ime_native_attach failed: ImmGetContext returned no real HIMC for the supplied HWND",
    "window-himc",
  );
});

test("runner fails closed on failed/empty composition set", async () => {
  await expectNativeFailure(
    "ImmSetCompositionStringW(SCS_SETSTR, empty) failed",
    "composition",
  );
  await expectNativeFailure(
    "ImmSetCompositionStringW(SCS_SETSTR) failed to set composition",
    "composition",
  );
});

test("runner fails closed on rejected dispatch and map_raw", async () => {
  await expectNativeFailure(
    "Sun IMM32 shim dispatch rejected or mis-normalized WM_IME_COMPOSITION",
    "shim",
  );
  await expectNativeFailure(
    "Sun IMM32 shim map_raw rejected or mis-normalized a valid composition callback",
    "shim",
  );
  await expectNativeFailure(
    "Sun IMM32 shim anchor mapping did not type missing geometry absent",
    "shim",
  );
});

test("runner fails closed on cleanup failure and leaked cleanup evidence", async () => {
  await expectNativeFailure(
    "probe cleanup did not prove every window, context, and handle released or destroyed",
    "cleanup",
  );

  const leakedObservation = makeObservation();
  leakedObservation.cleanup.cleanupComplete = false;
  leakedObservation.cleanup.leakedHimcCount = 1;
  const { result } = await runScenario({
    responses: [passedResponse(leakedObservation)],
  });
  assert.equal(result.exitCode, 1);
  assert.equal(result.report.status, "failed");
  assert.equal(result.report.failureStage, "validation");
  assert.match(result.report.reason, /strict native report validation failed/);
  assert.match(result.report.reason, /cleanupComplete must be true/);
  assert.equal(result.report.runs[0].status, "failed");
});

test("runner rejects composition string mismatch even when native reports passed", async () => {
  const mismatched = makeObservation();
  mismatched.himc.observedCompositionString = "n";
  mismatched.himc.compositionStringEqual = false;
  const { result } = await runScenario({
    responses: [passedResponse(mismatched)],
  });
  assert.equal(result.exitCode, 1);
  assert.equal(result.report.status, "failed");
  assert.equal(result.report.failureStage, "validation");
  assert.match(result.report.reason, /composition strings must both equal/);
  assert.deepEqual(result.report.claims, ALL_FALSE_CLAIMS);
});

test("runner fails closed on empty composition read-back and retains actual native fields", async () => {
  const emptyReadback = makeObservation({
    cursorReported: true,
    cursorPosition: 0,
    apply: observation => {
      observation.himc.observedCompositionString = "";
      observation.himc.compositionStringEqual = false;
      observation.himc.observedUtf16UnitCount = 0;
      observation.himc.observedUtf16ByteCount = 0;
    },
  });

  const fabricatedPass = await runScenario({
    responses: [passedResponse(emptyReadback)],
  });
  assert.equal(fabricatedPass.result.exitCode, 1);
  assert.equal(fabricatedPass.result.report.status, "failed");
  assert.equal(fabricatedPass.result.report.failureStage, "validation");
  assert.match(
    fabricatedPass.result.report.reason,
    /composition strings must both equal/,
  );
  assert.equal(fabricatedPass.result.report.observation, null);
  assert.deepEqual(fabricatedPass.result.report.claims, ALL_FALSE_CLAIMS);

  const failedRun = await runScenario({
    responses: [
      failedNativeResponse(
        "ImmGetCompositionStringW(GCS_COMPSTR) did not return the set UTF-16 composition string",
        emptyReadback,
      ),
    ],
  });
  assert.equal(failedRun.result.exitCode, 1);
  assert.equal(failedRun.result.report.status, "failed");
  assert.equal(failedRun.result.report.failureStage, "composition");
  assert.equal(failedRun.result.report.observation, null);
  assert.equal(failedRun.result.report.runs.length, 1);
  const savedNative = JSON.parse(
    fs.readFileSync(failedRun.result.report.runs[0].nativeJsonPath, "utf8"),
  );
  assert.equal(savedNative.observation.himc.observedCompositionString, "");
  assert.equal(savedNative.observation.himc.compositionStringEqual, false);
  assert.equal(savedNative.observation.himc.observedUtf16UnitCount, 0);
  assert.equal(savedNative.observation.himc.observedUtf16ByteCount, 0);
  assert.equal(savedNative.observation.himc.osCursorReported, true);
  assert.equal(savedNative.observation.himc.osCursorPosition, 0);
});

test("runner fails repeat mismatch instead of promoting two different runs", async () => {
  const { result, context } = await runScenario({
    responses: [
      passedResponse(makeObservation({ cursorReported: false })),
      passedResponse(makeObservation({ cursorReported: true })),
    ],
  });
  assert.equal(result.exitCode, 1);
  assert.equal(result.report.status, "failed");
  assert.equal(result.report.failureStage, "repeat");
  assert.match(result.report.reason, /repeat-identical/);
  assert.equal(result.report.repeat.requestedCount, 2);
  assert.equal(result.report.repeat.attemptedRuns, 2);
  assert.equal(result.report.repeat.passedRuns, 2);
  assert.equal(result.report.repeat.identical, false);
  assert.equal(result.report.repeat.observationFieldsIdentical, false);
  assert.equal(result.report.repeat.checksumIdentical, false);
  assert.equal(result.report.runs.length, 2);
  assert.ok(result.report.runs.every(run => run.status === "passed"));
  assert.equal(result.report.observation, null);
  assert.deepEqual(result.report.claims, ALL_FALSE_CLAIMS);
  assert.throws(
    () => validateReportFile(context.outPath),
    /Windows hidden-window IMM32 composition probe failed/,
  );
});

test("runner records native composition prerequisite SKIP twice without promoting to pass", async () => {
  const { result, context, calls } = await runScenario({
    responses: [skippedNativeResponse(), skippedNativeResponse()],
  });
  assert.equal(calls.length, 2);
  assert.equal(result.exitCode, 0);
  assert.equal(result.report.status, "skipped");
  assert.equal(result.report.skippedStage, "windows-composition-ime");
  assert.equal(
    result.report.reason,
    PROBE_SKIP_STAGES["windows-composition-ime"],
  );
  assert.equal(result.report.failureStage, null);
  assert.equal(result.report.observation, null);
  assert.equal(result.report.observationChecksum, null);
  assert.equal(result.report.runs.length, 0);
  assert.equal(result.report.repeat.requestedCount, 2);
  assert.equal(result.report.repeat.attemptedRuns, 0);
  assert.equal(result.report.repeat.passedRuns, 0);
  assert.equal(result.report.repeat.identical, false);
  assert.deepEqual(result.report.claims, ALL_FALSE_CLAIMS);
  assert.equal(validateReportFile(context.outPath).status, "skipped");
  for (const runIndex of [1, 2]) {
    const nativeFile = path.join(
      context.artifactDir,
      `run-${runIndex}`,
      "native-report.json",
    );
    assert.equal(fs.existsSync(nativeFile), true);
    const saved = JSON.parse(fs.readFileSync(nativeFile, "utf8"));
    assert.equal(saved.status, "skipped");
    assert.equal(saved.reason, PROBE_SKIP_STAGES["windows-composition-ime"]);
    assert.equal(saved.observation, null);
  }
});

test("runner retains two TSF-only composition SKIP observations and never promotes to pass", async () => {
  const rawRun1 = makeTsfOnlyObservation();
  const rawRun2 = makeTsfOnlyObservation();
  rawRun2.externalSession.loadedLayouts.reverse();

  const { result, context, calls } = await runScenario({
    responses: [
      tsfOnlySkippedNativeResponse(rawRun1),
      tsfOnlySkippedNativeResponse(rawRun2),
    ],
  });
  assert.equal(calls.length, 2);
  assert.equal(result.exitCode, 0);
  assert.equal(result.report.status, "skipped");
  assert.equal(result.report.skippedStage, "windows-composition-ime");
  assert.equal(result.report.reason, TSF_ONLY_COMPOSITION_SKIP_REASON);
  assert.equal(result.report.failureStage, null);
  assert.equal(result.report.observation.himc.requestedCompositionString, "é");
  assert.equal(result.report.observation.himc.observedCompositionString, "");
  assert.equal(result.report.observation.himc.compositionStringEqual, false);
  assert.equal(result.report.observation.himc.observedUtf16UnitCount, 0);
  assert.equal(result.report.observation.himc.observedUtf16ByteCount, 0);
  assert.equal(result.report.observation.himc.osCursorReported, true);
  assert.equal(result.report.observation.himc.osCursorPosition, 0);
  assert.equal(result.report.observation.externalSession.loadedImeLayoutCount, 0);
  assert.equal(
    result.report.observation.externalSession.currentKeyboardLayoutImeFileName,
    "",
  );
  assert.equal(
    result.report.observation.externalSession.currentKeyboardLayoutKlid,
    "00000411",
  );
  assert.equal(
    result.report.observation.externalSession.currentKeyboardLayoutIsIme,
    true,
  );
  assert.equal(
    result.report.observation.externalSession.tsfProfilesObserved[0].description,
    "Microsoft IME",
  );
  assert.equal(result.report.observation.externalSession.tsfSessionObserved, false);
  assert.equal(result.report.observation.shim.sharedEngineAccepted, true);
  assert.equal(result.report.observation.cleanup.cleanupComplete, true);
  assert.equal(result.report.repeat.requestedCount, 2);
  assert.equal(result.report.repeat.attemptedRuns, 2);
  assert.equal(result.report.repeat.passedRuns, 0);
  assert.equal(result.report.repeat.identical, true);
  assert.equal(result.report.repeat.observationFieldsIdentical, true);
  assert.equal(result.report.repeat.checksumIdentical, true);
  assert.deepEqual(result.report.claims, ALL_FALSE_CLAIMS);
  assert.deepEqual(
    result.report.observation.externalSession.loadedLayouts.map(
      layout => layout.languageIdHex,
    ),
    ["0409", "0411"],
  );
  const expectedChecksum = observationChecksum(makeTsfOnlyObservation());
  assert.equal(result.report.observationChecksum, expectedChecksum);
  assert.ok(
    result.report.runs.every(run => run.observationChecksum === expectedChecksum),
  );
  assert.equal(validateReportFile(context.outPath).status, "skipped");

  for (const run of result.report.runs) {
    assert.ok(fs.existsSync(run.stdoutLog));
    assert.ok(fs.existsSync(run.stderrLog));
    assert.ok(fs.existsSync(run.nativeJsonPath));
    const savedNative = JSON.parse(fs.readFileSync(run.nativeJsonPath, "utf8"));
    assert.equal(savedNative.status, "skipped");
    assert.equal(savedNative.reason, TSF_ONLY_COMPOSITION_SKIP_REASON);
    assert.equal(savedNative.observation.himc.observedCompositionString, "");
    assert.equal(
      savedNative.observation.externalSession.currentKeyboardLayoutImeFileName,
      "",
    );
  }
});

test("runner fails closed on mismatched TSF-only composition SKIP repeat evidence", async () => {
  const { result } = await runScenario({
    responses: [
      tsfOnlySkippedNativeResponse(
        makeTsfOnlyObservation({ cursorReported: true }),
      ),
      tsfOnlySkippedNativeResponse(
        makeTsfOnlyObservation({ cursorReported: false }),
      ),
    ],
  });
  assert.equal(result.exitCode, 1);
  assert.equal(result.report.status, "failed");
  assert.equal(result.report.failureStage, "repeat");
  assert.match(
    result.report.reason,
    /repeat-identical observation evidence and complete cleanup/,
  );
  assert.equal(result.report.observation, null);
  assert.equal(result.report.observationChecksum, null);
  assert.deepEqual(
    result.report.runs.map(run => run.status),
    ["skipped", "skipped"],
  );
  assert.deepEqual(result.report.claims, ALL_FALSE_CLAIMS);
});

test("runner rejects legacy IMM32 IME or non-empty read-back in a claimed TSF-only composition SKIP", async () => {
  const legacy = await runScenario({
    responses: [
      tsfOnlySkippedNativeResponse(
        makeTsfOnlyObservation({
          apply: observation => {
            const external = observation.externalSession;
            external.loadedLayouts.find(layout => layout.isCurrent).imeFileName =
              "imjp32.dll";
            external.loadedImeLayoutCount = 1;
            external.currentKeyboardLayoutImeFileName = "imjp32.dll";
          },
        }),
      ),
    ],
  });
  assert.equal(legacy.result.exitCode, 1);
  assert.equal(legacy.result.report.status, "failed");
  assert.equal(legacy.result.report.failureStage, "validation");
  assert.match(legacy.result.report.reason, /strict native report validation failed/);
  assert.match(
    legacy.result.report.reason,
    /empty ImmGetIMEFileNameW and zero loaded legacy IMM32 IME layouts/,
  );
  assert.equal(legacy.result.report.observation, null);
  assert.deepEqual(legacy.result.report.claims, ALL_FALSE_CLAIMS);
  assert.equal(legacy.result.report.runs[0].status, "failed");

  const nonEmptyReadback = await runScenario({
    responses: [
      tsfOnlySkippedNativeResponse(
        makeTsfOnlyObservation({
          apply: observation => {
            observation.himc.observedCompositionString = "n";
            observation.himc.compositionStringEqual = false;
            observation.himc.observedUtf16UnitCount = 1;
            observation.himc.observedUtf16ByteCount = 2;
          },
        }),
      ),
    ],
  });
  assert.equal(nonEmptyReadback.result.exitCode, 1);
  assert.equal(nonEmptyReadback.result.report.status, "failed");
  assert.equal(nonEmptyReadback.result.report.failureStage, "validation");
  assert.match(
    nonEmptyReadback.result.report.reason,
    /record an empty observed composition string/,
  );
  assert.equal(nonEmptyReadback.result.report.observation, null);

  const leaked = await runScenario({
    responses: [
      tsfOnlySkippedNativeResponse(
        makeTsfOnlyObservation({
          apply: observation => {
            observation.cleanup.leakedHimcCount = 1;
          },
        }),
      ),
    ],
  });
  assert.equal(leaked.result.exitCode, 1);
  assert.equal(leaked.result.report.status, "failed");
  assert.equal(leaked.result.report.failureStage, "validation");
  assert.match(leaked.result.report.reason, /leakedHimcCount must prove zero leaks/);
  assert.equal(leaked.result.report.observation, null);
});

test("runner fails closed on malformed retained TSF-only composition SKIP reports", async () => {
  const missingObservation = await runScenario({
    responses: [
      {
        status: 0,
        stdout: JSON.stringify(
          makeNativeReport({
            status: "skipped",
            reason: TSF_ONLY_COMPOSITION_SKIP_REASON,
            observation: null,
          }),
        ),
        stderr: "",
        signal: null,
      },
    ],
  });
  assert.equal(missingObservation.result.exitCode, 1);
  assert.equal(missingObservation.result.report.status, "failed");
  assert.equal(missingObservation.result.report.failureStage, "validation");
  assert.match(
    missingObservation.result.report.reason,
    /native TSF-only composition SKIP must retain its normalized observation/,
  );
  assert.equal(missingObservation.result.report.runs[0].status, "failed");
  assert.equal(missingObservation.result.report.observation, null);
  assert.deepEqual(missingObservation.result.report.claims, ALL_FALSE_CLAIMS);
});

test("runner rejects mixed TSF-only SKIP and passed or failed repeat runs", async () => {
  const mixedPassed = await runScenario({
    responses: [tsfOnlySkippedNativeResponse(), passedResponse()],
  });
  assert.equal(mixedPassed.result.exitCode, 1);
  assert.equal(mixedPassed.result.report.status, "failed");
  assert.equal(mixedPassed.result.report.failureStage, "repeat");
  assert.match(
    mixedPassed.result.report.reason,
    /disagreed on the composition IME prerequisite SKIP status/,
  );
  assert.deepEqual(
    mixedPassed.result.report.runs.map(run => run.status),
    ["skipped", "passed"],
  );
  assert.equal(mixedPassed.result.report.observation, null);
  assert.deepEqual(mixedPassed.result.report.claims, ALL_FALSE_CLAIMS);

  const mixedFailed = await runScenario({
    responses: [
      tsfOnlySkippedNativeResponse(),
      failedNativeResponse("native probe failed"),
    ],
  });
  assert.equal(mixedFailed.result.exitCode, 1);
  assert.equal(mixedFailed.result.report.status, "failed");
  assert.equal(mixedFailed.result.report.failureStage, "repeat");
  assert.match(
    mixedFailed.result.report.reason,
    /disagreed on the composition IME prerequisite SKIP status/,
  );
  assert.deepEqual(
    mixedFailed.result.report.runs.map(run => run.status),
    ["skipped", "failed"],
  );
  assert.equal(mixedFailed.result.report.observation, null);
  assert.deepEqual(mixedFailed.result.report.claims, ALL_FALSE_CLAIMS);
});

test("runner fails closed on malformed prerequisite SKIP reports", async () => {
  const wrongReason = await runScenario({
    responses: [
      {
        status: 0,
        stdout: JSON.stringify(
          makeNativeReport({ status: "skipped", reason: "SKIP: unavailable" }),
        ),
        stderr: "",
        signal: null,
      },
    ],
  });
  assert.equal(wrongReason.result.exitCode, 1);
  assert.equal(wrongReason.result.report.status, "failed");
  assert.equal(wrongReason.result.report.failureStage, "validation");
  assert.match(wrongReason.result.report.reason, /strict native report validation failed/);

  const nonzeroExit = await runScenario({
    responses: [
      {
        ...skippedNativeResponse(),
        status: 1,
      },
    ],
  });
  assert.equal(nonzeroExit.result.exitCode, 1);
  assert.equal(nonzeroExit.result.report.status, "failed");
  assert.equal(nonzeroExit.result.report.failureStage, "native-output");
  assert.match(nonzeroExit.result.report.reason, /reported skipped but exited with status 1/);

  const observationOnSkip = await runScenario({
    responses: [
      {
        status: 0,
        stdout: JSON.stringify(
          makeNativeReport({
            status: "skipped",
            observation: makeObservation(),
          }),
        ),
        stderr: "",
        signal: null,
      },
    ],
  });
  assert.equal(observationOnSkip.result.exitCode, 1);
  assert.equal(observationOnSkip.result.report.failureStage, "validation");
  assert.match(
    observationOnSkip.result.report.reason,
    /native prerequisite SKIP report must not carry an observation/,
  );
});

test("runner rejects mixed prerequisite SKIP and passed repeat runs", async () => {
  const { result } = await runScenario({
    responses: [skippedNativeResponse(), passedResponse()],
  });
  assert.equal(result.exitCode, 1);
  assert.equal(result.report.status, "failed");
  assert.equal(result.report.failureStage, "repeat");
  assert.match(
    result.report.reason,
    /repeat native probe runs disagreed on the composition IME prerequisite SKIP status/,
  );
  assert.deepEqual(
    result.report.runs.map(run => run.status),
    ["skipped", "passed"],
  );
  assert.equal(result.report.observation, null);
  assert.deepEqual(result.report.claims, ALL_FALSE_CLAIMS);
});

test("runner fails on malformed native output", async () => {
  const { result } = await runScenario({
    responses: [{ status: 0, stdout: "{not json", stderr: "", signal: null }],
  });
  assert.equal(result.exitCode, 1);
  assert.equal(result.report.status, "failed");
  assert.equal(result.report.failureStage, "native-output");
  assert.match(result.report.reason, /malformed JSON/);
  assert.equal(result.report.runs[0].status, "failed");
  assert.equal(result.report.runs[0].exitCode, 0);
  assert.equal(result.report.runs[0].timedOut, false);
});

test("runner fails on timeout", async () => {
  const { result } = await runScenario({
    responses: [
      {
        status: null,
        stdout: "",
        stderr: "",
        signal: "SIGTERM",
        error: { code: "ETIMEDOUT", message: "timed out" },
      },
    ],
  });
  assert.equal(result.exitCode, 1);
  assert.equal(result.report.status, "failed");
  assert.equal(result.report.failureStage, "timeout");
  assert.match(result.report.reason, /timed out after 5000ms/);
  assert.equal(result.report.runs[0].timedOut, true);
  assert.equal(result.report.runs[0].exitCode, null);
  assert.equal(result.report.runs[0].signal, "SIGTERM");
});

test("runner fails on exit-code mismatch and unexpected native kind", async () => {
  const exitMismatch = await runScenario({
    responses: [
      {
        status: 2,
        stdout: JSON.stringify(makeNativeReport()),
        stderr: "",
        signal: null,
      },
    ],
  });
  assert.equal(exitMismatch.result.exitCode, 1);
  assert.equal(exitMismatch.result.report.failureStage, "native-output");
  assert.match(exitMismatch.result.report.reason, /exited with status 2/);
  assert.equal(exitMismatch.result.report.runs[0].exitCode, 2);

  const unexpectedKind = await runScenario({
    responses: [
      {
        status: 0,
        stdout: JSON.stringify({ ...makeNativeReport(), kind: "other-kind" }),
        stderr: "",
        signal: null,
      },
    ],
  });
  assert.equal(unexpectedKind.result.exitCode, 1);
  assert.equal(unexpectedKind.result.report.failureStage, "native-output");
  assert.match(
    unexpectedKind.result.report.reason,
    /unexpected or non-native report kind/,
  );
});

test("runner prerequisite SKIP passes through without executing the probe", async () => {
  for (const skippedStage of Object.keys(BUILD_SKIP_STAGES)) {
    const buildReport = makeBuildReport({ status: "skipped", skippedStage });
    const { result, context, calls } = await runScenario({
      buildReport,
      responses: [passedResponse()],
    });
    assert.equal(calls.length, 0);
    assert.equal(result.exitCode, 0);
    assert.equal(result.report.status, "skipped");
    assert.equal(result.report.reason, BUILD_SKIP_STAGES[skippedStage]);
    assert.equal(result.report.skippedStage, skippedStage);
    assert.equal(result.report.failureStage, null);
    assert.equal(result.report.observation, null);
    assert.equal(result.report.observationChecksum, null);
    assert.equal(result.report.runs.length, 0);
    assert.equal(result.report.repeat.requestedCount, 2);
    assert.equal(result.report.repeat.attemptedRuns, 0);
    assert.equal(result.report.repeat.passedRuns, 0);
    assert.equal(result.report.repeat.identical, false);
    assert.deepEqual(result.report.claims, ALL_FALSE_CLAIMS);
    assert.equal(validateReportFile(context.outPath).status, "skipped");
    assert.equal(validateBuildReportObject(buildReport).status, "skipped");
  }
});

test("runner fails closed when build or environment prerequisites are missing", async () => {
  const missingBuildDir = makeTempDir();
  const missingBuildEnvPath = writeJson(
    missingBuildDir,
    "environment.json",
    makeEnvironment(),
  );
  const missingBuild = await runProbe({
    artifactDir: path.join(missingBuildDir, "artifacts"),
    outPath: path.join(missingBuildDir, "report.json"),
    buildReportPath: path.join(missingBuildDir, "missing-build.json"),
    environmentPath: missingBuildEnvPath,
    generatedAt: "2026-12-30T00:00:00.000Z",
  });
  assert.equal(missingBuild.exitCode, 1);
  assert.equal(missingBuild.report.status, "failed");
  assert.equal(missingBuild.report.failureStage, "build-prerequisite");
  assert.match(missingBuild.report.reason, /build report file is missing/);
  assert.equal(missingBuild.report.runs.length, 0);
  assert.deepEqual(missingBuild.report.environment, makeEnvironment());
  assert.deepEqual(missingBuild.report.claims, ALL_FALSE_CLAIMS);

  const missingEnvDir = makeTempDir();
  const missingEnvBuildPath = writeJson(
    missingEnvDir,
    "build-report.json",
    makeBuildReport(),
  );
  const missingEnv = await runProbe({
    artifactDir: path.join(missingEnvDir, "artifacts"),
    outPath: path.join(missingEnvDir, "report.json"),
    buildReportPath: missingEnvBuildPath,
    environmentPath: path.join(missingEnvDir, "missing-environment.json"),
    generatedAt: "2026-12-30T00:00:00.000Z",
  });
  assert.equal(missingEnv.exitCode, 1);
  assert.equal(missingEnv.report.status, "failed");
  assert.equal(missingEnv.report.failureStage, "environment");
  assert.match(missingEnv.report.reason, /environment prerequisite failed/);
  assert.equal(missingEnv.report.environment, null);
  assert.equal(missingEnv.report.runs.length, 0);

  const malformedEnvDir = makeTempDir();
  const malformedBuildPath = writeJson(
    malformedEnvDir,
    "build-report.json",
    makeBuildReport(),
  );
  const malformedEnvPath = path.join(malformedEnvDir, "environment.json");
  fs.writeFileSync(malformedEnvPath, "{", "utf8");
  const malformedEnv = await runProbe({
    artifactDir: path.join(malformedEnvDir, "artifacts"),
    outPath: path.join(malformedEnvDir, "report.json"),
    buildReportPath: malformedBuildPath,
    environmentPath: malformedEnvPath,
    generatedAt: "2026-12-30T00:00:00.000Z",
  });
  assert.equal(malformedEnv.exitCode, 1);
  assert.equal(malformedEnv.report.failureStage, "environment");
  assert.match(malformedEnv.report.reason, /malformed JSON in environment/);
});

test("runner rejects a failed build report before executing the probe", async () => {
  const failedBuild = makeBuildReport({
    status: "failed",
    reason: "Windows IMM32 composition probe compile failed",
  });
  const { result, context, calls } = await runScenario({
    buildReport: failedBuild,
    responses: [passedResponse()],
  });
  assert.equal(calls.length, 0);
  assert.equal(result.exitCode, 1);
  assert.equal(result.report.status, "failed");
  assert.equal(result.report.failureStage, "build-prerequisite");
  assert.match(result.report.reason, /Windows IMM32 composition probe build failed/);
  assert.deepEqual(result.report.claims, ALL_FALSE_CLAIMS);
  assert.equal(fs.existsSync(context.outPath), true);
});

test("runner CLI propagates prerequisite SKIP and validates input flags", () => {
  const dir = makeTempDir();
  const buildReportPath = writeJson(
    dir,
    "build-report.json",
    makeBuildReport({ status: "skipped", skippedStage: "windows-sdk-imm32" }),
  );
  const environmentPath = writeJson(dir, "environment.json", makeEnvironment());
  const outPath = path.join(dir, "report.json");
  const artifactDir = path.join(dir, "artifacts");

  const skippedRun = spawnSync(
    process.execPath,
    [
      runnerPath,
      "--repeat",
      "2",
      "--out",
      outPath,
      "--artifact-dir",
      artifactDir,
      "--exe",
      path.join(dir, "probe.exe"),
      "--build-report",
      buildReportPath,
      "--environment",
      environmentPath,
      "--timeout-ms",
      "5000",
    ],
    { encoding: "utf8", cwd: repoRoot },
  );
  assert.equal(skippedRun.status, 0);
  assert.match(skippedRun.stdout, /status: skipped/);
  assert.match(skippedRun.stdout, /stage: windows-sdk-imm32/);
  assert.match(
    skippedRun.stdout,
    /SKIP: Windows SDK IMM32\/Win32\/TSF headers or import libraries are unavailable/,
  );
  const validated = validateReportFile(outPath);
  assert.equal(validated.status, "skipped");
  assert.equal(validated.skippedStage, "windows-sdk-imm32");
  assert.equal(validated.reason, BUILD_SKIP_STAGES["windows-sdk-imm32"]);
  assert.deepEqual(validated.claims, ALL_FALSE_CLAIMS);
  assert.ok(validated.command.includes(ROUTE));

  const badRepeat = spawnSync(
    process.execPath,
    [runnerPath, "--repeat", "3"],
    { encoding: "utf8", cwd: repoRoot },
  );
  assert.equal(badRepeat.status, 2);
  assert.match(badRepeat.stderr, /--repeat must be exactly 2/);
  assert.match(badRepeat.stderr, /usage: node scripts\/ime-windows\/windows-imm32-composition-probe\.mjs/);
});

test("normalizeObservation is deterministic and checksum ignores ephemeral fields", () => {
  assert.throws(() => normalizeObservation(null), /native observation must be an object/);
  assert.throws(
    () => normalizeObservation(makeObservation({ apply: observation => {
      delete observation.externalSession.loadedLayouts;
    } })),
    /loadedLayouts must be an array/,
  );

  const reversed = makeObservation({ externalPresent: true });
  reversed.externalSession.loadedLayouts.reverse();
  reversed.externalSession.tsfProfilesObserved.reverse();
  const normalized = normalizeObservation(reversed);
  assert.deepEqual(
    normalized.externalSession.loadedLayouts.map(layout => layout.languageIdHex),
    ["0409", "0411"],
  );
  assert.deepEqual(
    normalized.externalSession.tsfProfilesObserved.map(profile => profile.langIdHex),
    ["0409", "0411", "0411"],
  );
  assert.equal(
    observationChecksum(normalized),
    observationChecksum(makeObservation({ externalPresent: true })),
  );

  const reportA = structuredClone({
    observation: normalized,
    artifactDir: "artifacts/ime-windows/run-a",
    environment: makeEnvironment(),
    generatedAt: "2026-12-30T00:00:01.000Z",
  });
  const reportB = structuredClone({
    observation: makeObservation({ externalPresent: true }),
    artifactDir: "artifacts/ime-windows/run-b",
    environment: { ...makeEnvironment(), runnerName: "other-runner" },
    generatedAt: "2026-12-30T00:00:02.000Z",
  });
  assert.equal(
    observationChecksum(reportA.observation),
    observationChecksum(reportB.observation),
  );
});
