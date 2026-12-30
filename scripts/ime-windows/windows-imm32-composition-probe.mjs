#!/usr/bin/env node

// Node orchestrator for the bounded Windows hidden-window IMM32 composition
// probe. It reads the build prerequisite and environment evidence, executes
// the native probe twice into independent artifact directories, normalizes
// deterministic observation fields, and writes either a repeat-identical
// passed report with an honest external IME/TSF SKIP or an explicit
// prerequisite SKIP/failure report.
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  ALL_FALSE_CLAIMS,
  BUILD_REPORT_PATH,
  BUILD_ROUTE,
  CHECKSUM_ALGORITHM,
  CHECKSUM_SCOPE,
  ENGINE_SOURCE,
  ENVIRONMENT_PATH,
  EVIDENCE_BOUNDARY,
  EXPECTED_REPEAT_RUN_COUNT,
  NATIVE_REPORT_KIND,
  PASSED_CLAIMS,
  PASSED_REASON,
  PROBE_EXECUTABLE,
  PROBE_SOURCE,
  PROBE_SKIP_STAGES,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  ROUTE,
  SHIM_SOURCE,
  TSF_ONLY_COMPOSITION_SKIP_REASON,
  canonicalJson,
  observationChecksum,
} from "./report-schema.mjs";
import {
  exitCodeForReport,
  validateBuildReportObject,
  validateNativeReportObject,
  validateReportObject,
} from "./validate-report.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(scriptDir, "../..");
export const ARTIFACT_DIR = path.join(ROOT, "artifacts", "ime-windows");
export const DEFAULT_OUT = path.join(ARTIFACT_DIR, "report.json");
export const DEFAULT_EXE = path.join(ROOT, PROBE_EXECUTABLE);
export const DEFAULT_BUILD_REPORT = path.join(ROOT, BUILD_REPORT_PATH);
export const DEFAULT_ENVIRONMENT = path.join(ROOT, ENVIRONMENT_PATH);
export const DEFAULT_TIMEOUT_MS = 30_000;
export const MAX_TIMEOUT_MS = 120_000;

export const isoNow = () => new Date().toISOString();

export function compact(message) {
  const text = String(message ?? "").replace(/\s+/g, " ").trim();
  return text.length > 240 ? `${text.slice(0, 240)}...` : text;
}

export function toDisplayPath(absolutePath) {
  const resolved = path.resolve(absolutePath);
  const relative = path.relative(ROOT, resolved);
  if (relative.length > 0 && !relative.startsWith("..") && !path.isAbsolute(relative)) {
    return relative.split(path.sep).join("/");
  }
  return resolved;
}

function compareStrings(left, right) {
  const leftValue = typeof left === "string" ? left : "";
  const rightValue = typeof right === "string" ? right : "";
  if (leftValue < rightValue) {
    return -1;
  }
  if (leftValue > rightValue) {
    return 1;
  }
  return 0;
}

function compareBoolean(left, right) {
  if (left === right) {
    return 0;
  }
  return left ? 1 : -1;
}

function compareLayouts(left, right) {
  return (
    compareStrings(left?.languageIdHex, right?.languageIdHex) ||
    compareBoolean(left?.isIme, right?.isIme) ||
    compareStrings(left?.imeFileName, right?.imeFileName) ||
    compareBoolean(left?.isCurrent, right?.isCurrent)
  );
}

function compareTsfProfiles(left, right) {
  return (
    compareStrings(left?.langIdHex, right?.langIdHex) ||
    compareStrings(left?.profileType, right?.profileType) ||
    compareStrings(left?.clsid, right?.clsid) ||
    compareStrings(left?.profileGuid, right?.profileGuid) ||
    compareStrings(left?.categoryGuid, right?.categoryGuid) ||
    compareBoolean(left?.active, right?.active) ||
    compareStrings(left?.description, right?.description)
  );
}

export function normalizeObservation(rawObservation) {
  if (
    rawObservation === null ||
    typeof rawObservation !== "object" ||
    Array.isArray(rawObservation)
  ) {
    throw new Error("native observation must be an object");
  }
  const normalized = structuredClone(rawObservation);
  const external = normalized.externalSession;
  if (external === null || typeof external !== "object" || Array.isArray(external)) {
    throw new Error("native observation.externalSession must be an object");
  }
  if (!Array.isArray(external.loadedLayouts)) {
    throw new Error("native observation.externalSession.loadedLayouts must be an array");
  }
  if (!Array.isArray(external.tsfProfilesObserved)) {
    throw new Error(
      "native observation.externalSession.tsfProfilesObserved must be an array",
    );
  }
  external.loadedLayouts = [...external.loadedLayouts].sort(compareLayouts);
  external.tsfProfilesObserved = [...external.tsfProfilesObserved].sort(
    compareTsfProfiles,
  );
  return normalized;
}

function repeatMetadata({ requestedCount, runs }) {
  const passedRuns = runs.filter(run => run.status === "passed").length;
  const observationFieldsIdentical =
    requestedCount === EXPECTED_REPEAT_RUN_COUNT &&
    runs.length === EXPECTED_REPEAT_RUN_COUNT &&
    passedRuns === EXPECTED_REPEAT_RUN_COUNT &&
    canonicalJson(runs[0].observation) === canonicalJson(runs[1].observation);
  const checksumIdentical =
    requestedCount === EXPECTED_REPEAT_RUN_COUNT &&
    runs.length === EXPECTED_REPEAT_RUN_COUNT &&
    passedRuns === EXPECTED_REPEAT_RUN_COUNT &&
    typeof runs[0].observationChecksum === "string" &&
    runs[0].observationChecksum === runs[1].observationChecksum;
  return {
    requestedCount,
    attemptedRuns: runs.length,
    passedRuns,
    identical:
      requestedCount === EXPECTED_REPEAT_RUN_COUNT &&
      runs.length === EXPECTED_REPEAT_RUN_COUNT &&
      passedRuns === EXPECTED_REPEAT_RUN_COUNT &&
      observationFieldsIdentical &&
      checksumIdentical,
    observationFieldsIdentical,
    checksumIdentical,
  };
}

function skippedRepeatMetadata(requestedCount) {
  return {
    requestedCount,
    attemptedRuns: 0,
    passedRuns: 0,
    identical: false,
    observationFieldsIdentical: false,
    checksumIdentical: false,
  };
}

function skippedEvidenceRepeatMetadata({ requestedCount, runs }) {
  const skippedRuns = runs.filter(run => run.status === "skipped").length;
  const countMatches =
    requestedCount === EXPECTED_REPEAT_RUN_COUNT &&
    runs.length === EXPECTED_REPEAT_RUN_COUNT &&
    skippedRuns === EXPECTED_REPEAT_RUN_COUNT;
  const observationsRetained =
    countMatches &&
    runs.every(
      run =>
        run.observation !== null &&
        typeof run.observation === "object" &&
        !Array.isArray(run.observation) &&
        typeof run.observationChecksum === "string",
    );
  const observationFieldsIdentical =
    observationsRetained &&
    canonicalJson(runs[0].observation) === canonicalJson(runs[1].observation);
  const checksumIdentical =
    observationsRetained &&
    runs[0].observationChecksum === runs[1].observationChecksum &&
    runs[0].observationChecksum === observationChecksum(runs[0].observation) &&
    runs[1].observationChecksum === observationChecksum(runs[1].observation);
  return {
    requestedCount,
    attemptedRuns: runs.length,
    passedRuns: 0,
    identical: observationFieldsIdentical && checksumIdentical,
    observationFieldsIdentical,
    checksumIdentical,
  };
}

function reportEnvelope({
  artifactDir,
  environment,
  generatedAt,
  command,
}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform: "windows",
    route: ROUTE,
    probeSource: PROBE_SOURCE,
    shimSource: SHIM_SOURCE,
    engineSource: ENGINE_SOURCE,
    buildRoute: BUILD_ROUTE,
    evidenceBoundary: EVIDENCE_BOUNDARY,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksumScope: CHECKSUM_SCOPE,
    artifactDir: toDisplayPath(artifactDir),
    environment,
    generatedAt,
    command,
  };
}

export function buildFailedReport({
  reason,
  failureStage,
  environment = null,
  requestedCount = EXPECTED_REPEAT_RUN_COUNT,
  artifactDir = ARTIFACT_DIR,
  generatedAt = isoNow(),
  command = `node ${ROUTE} --repeat ${requestedCount}`,
  runs = [],
}) {
  const resolvedReason = compact(reason) || "Windows hidden-window IMM32 composition probe failed";
  return {
    ...reportEnvelope({ artifactDir, environment, generatedAt, command }),
    status: "failed",
    reason: resolvedReason,
    observation: null,
    observationChecksum: null,
    repeat:
      runs.length > 0
        ? repeatMetadata({ requestedCount, runs })
        : skippedRepeatMetadata(requestedCount),
    claims: { ...ALL_FALSE_CLAIMS },
    runs,
    skippedStage: null,
    failureStage: failureStage ?? "native-probe",
  };
}

export function buildReportFromRuns({
  buildReport,
  environment,
  runs = [],
  runStages = [],
  requestedCount = EXPECTED_REPEAT_RUN_COUNT,
  artifactDir = ARTIFACT_DIR,
  generatedAt = isoNow(),
  command = `node ${ROUTE} --repeat ${requestedCount}`,
}) {
  const envelope = reportEnvelope({
    artifactDir,
    environment,
    generatedAt,
    command,
  });

  if (buildReport?.status === "skipped") {
    return {
      ...envelope,
      status: "skipped",
      reason: buildReport.reason,
      observation: null,
      observationChecksum: null,
      repeat: skippedRepeatMetadata(requestedCount),
      claims: { ...ALL_FALSE_CLAIMS },
      runs: [],
      skippedStage: buildReport.skippedStage,
      failureStage: null,
    };
  }

  const skippedRuns = runs.filter(run => run.status === "skipped");
  if (skippedRuns.length > 0) {
    const allPrerequisiteSkipped =
      runs.length === requestedCount &&
      runs.every(
        run =>
          run.status === "skipped" &&
          run.reason === PROBE_SKIP_STAGES["windows-composition-ime"] &&
          run.observation === null,
      );
    if (allPrerequisiteSkipped) {
      return {
        ...envelope,
        status: "skipped",
        reason: PROBE_SKIP_STAGES["windows-composition-ime"],
        observation: null,
        observationChecksum: null,
        repeat: skippedRepeatMetadata(requestedCount),
        claims: { ...ALL_FALSE_CLAIMS },
        runs: [],
        skippedStage: "windows-composition-ime",
        failureStage: null,
      };
    }
    const allTsfOnlySkipped =
      runs.length === requestedCount &&
      runs.every(
        run =>
          run.status === "skipped" &&
          run.reason === TSF_ONLY_COMPOSITION_SKIP_REASON,
      );
    if (allTsfOnlySkipped) {
      const repeat = skippedEvidenceRepeatMetadata({
        requestedCount,
        runs,
      });
      const cleanupComplete = runs.every(
        run => run.observation?.cleanup?.cleanupComplete === true,
      );
      if (repeat.identical && repeat.checksumIdentical && cleanupComplete) {
        return {
          ...envelope,
          status: "skipped",
          reason: TSF_ONLY_COMPOSITION_SKIP_REASON,
          observation: runs[0].observation,
          observationChecksum: runs[0].observationChecksum,
          repeat,
          claims: { ...ALL_FALSE_CLAIMS },
          runs,
          skippedStage: "windows-composition-ime",
          failureStage: null,
        };
      }
      return buildFailedReport({
        reason:
          "two repeat TSF-only composition SKIP runs did not retain repeat-identical observation evidence and complete cleanup",
        failureStage: "repeat",
        environment,
        requestedCount,
        artifactDir,
        generatedAt,
        command,
        runs,
      });
    }
    return buildFailedReport({
      reason:
        "repeat native probe runs disagreed on the composition IME prerequisite SKIP status",
      failureStage: "repeat",
      environment,
      requestedCount,
      artifactDir,
      generatedAt,
      command,
      runs,
    });
  }

  const repeat = repeatMetadata({ requestedCount, runs });
  const allPassed =
    requestedCount === EXPECTED_REPEAT_RUN_COUNT &&
    runs.length === EXPECTED_REPEAT_RUN_COUNT &&
    runs.every(run => run.status === "passed");
  const cleanupComplete =
    allPassed && runs.every(run => run.observation?.cleanup?.cleanupComplete === true);

  if (allPassed && repeat.identical && cleanupComplete) {
    const observation = runs[0].observation;
    const checksum = runs[0].observationChecksum;
    return {
      ...envelope,
      status: "passed",
      reason: PASSED_REASON,
      observation,
      observationChecksum: checksum,
      repeat,
      claims: { ...PASSED_CLAIMS },
      runs,
      skippedStage: null,
      failureStage: null,
    };
  }

  const failedIndex = runs.findIndex(run => run.status !== "passed");
  let failureStage = "repeat";
  let failureReason;
  if (failedIndex >= 0) {
    failureStage = runStages[failedIndex] ?? "native-probe";
    const failedReasons = runs
      .filter(run => run.status !== "passed")
      .map(run => run.reason)
      .filter(Boolean);
    failureReason =
      failedReasons.length > 0
        ? failedReasons.join("; ")
        : `native probe run ${runs[failedIndex].runIndex} did not pass`;
  } else if (allPassed && !cleanupComplete) {
    failureStage = "cleanup";
    failureReason =
      "repeat probe observations did not prove complete cleanup with zero leaks";
  } else {
    failureReason =
      `two repeat native probe runs did not produce repeat-identical passed observations (passed=${repeat.passedRuns}, attempted=${repeat.attemptedRuns})`;
  }

  return {
    ...envelope,
    status: "failed",
    reason: compact(failureReason),
    observation: null,
    observationChecksum: null,
    repeat,
    claims: { ...ALL_FALSE_CLAIMS },
    runs,
    skippedStage: null,
    failureStage,
  };
}

function failureStageForNativeReason(reason) {
  if (/cleanup|leak|ImmReleaseContext|dispose/i.test(reason)) {
    return "cleanup";
  }
  if (/ImmGetContext|HIMC|HWND|CreateWindow|RegisterClass|message pump/i.test(reason)) {
    return "window-himc";
  }
  if (/native_create|detached handle|dispatch|shim|map_raw|anchor|Sun IMM32/i.test(reason)) {
    return "shim";
  }
  if (/composition|ImmSetCompositionString|ImmGetCompositionString|ImmNotifyIME|CPS_CANCEL|UTF-16/i.test(reason)) {
    return "composition";
  }
  if (
    /KeyboardLayout|ImmGetProperty|IME prerequisite|ITfInputProcessorProfiles|TSF|external presence/i.test(
      reason,
    )
  ) {
    return "prerequisite";
  }
  return "native-probe";
}

function writeTextFile(targetPath, text) {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, text, "utf8");
}

function runRecordPaths({ runIndex, artifactDir, exePath }) {
  const runDir = path.join(artifactDir, `run-${runIndex}`);
  return {
    runDir,
    nativeJsonPath: path.join(runDir, "native-report.json"),
    stdoutLog: path.join(runDir, "stdout.log"),
    stderrLog: path.join(runDir, "stderr.log"),
    executable: toDisplayPath(exePath),
  };
}

function failedRunRecord({
  runIndex,
  artifactDir,
  exePath,
  exitCode,
  signal,
  timedOut,
  reason,
}) {
  const paths = runRecordPaths({ runIndex, artifactDir, exePath });
  return {
    runIndex,
    status: "failed",
    reason: compact(reason) || "native probe run failed",
    observation: null,
    observationChecksum: null,
    exitCode: Number.isInteger(exitCode) ? exitCode : null,
    signal: signal ?? null,
    timedOut: timedOut === true,
    executable: paths.executable,
    artifactDir: toDisplayPath(paths.runDir),
    nativeJsonPath: toDisplayPath(paths.nativeJsonPath),
    stdoutLog: toDisplayPath(paths.stdoutLog),
    stderrLog: toDisplayPath(paths.stderrLog),
  };
}

export function executeNativeRun(options = {}, dependencies = {}) {
  const runIndex = options.runIndex;
  const artifactDir = options.artifactDir ?? ARTIFACT_DIR;
  const exePath = options.exePath ?? DEFAULT_EXE;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const spawnSyncFn = dependencies.spawnSync ?? spawnSync;
  const paths = runRecordPaths({ runIndex, artifactDir, exePath });
  fs.mkdirSync(paths.runDir, { recursive: true });

  let result;
  try {
    result = spawnSyncFn(exePath, [], {
      encoding: "utf8",
      timeout: timeoutMs,
      maxBuffer: 8 * 1024 * 1024,
      windowsHide: true,
      cwd: ROOT,
    });
  } catch (error) {
    const reason = `native probe execution threw: ${compact(error.message ?? error)}`;
    writeTextFile(paths.stdoutLog, "");
    writeTextFile(paths.stderrLog, "");
    writeTextFile(paths.nativeJsonPath, "");
    return {
      run: failedRunRecord({
        runIndex,
        artifactDir,
        exePath,
        exitCode: null,
        signal: null,
        timedOut: false,
        reason,
      }),
      failureStage: "native-probe",
    };
  }

  const stdout = typeof result.stdout === "string" ? result.stdout : "";
  const stderr = typeof result.stderr === "string" ? result.stderr : "";
  writeTextFile(paths.stdoutLog, stdout);
  writeTextFile(paths.stderrLog, stderr);

  const timedOut =
    result.error?.code === "ETIMEDOUT" ||
    /timed? out|ETIMEDOUT/i.test(result.error?.message ?? "");
  const exitCode = Number.isInteger(result.status) ? result.status : null;
  const signal = result.signal ?? null;

  let nativeReport = null;
  let parseError = null;
  const trimmedStdout = stdout.trim();
  if (trimmedStdout.length === 0) {
    parseError = "native probe emitted empty stdout";
  } else {
    try {
      nativeReport = JSON.parse(trimmedStdout);
    } catch (error) {
      parseError = `native probe emitted malformed JSON: ${compact(error.message)}`;
    }
  }
  if (nativeReport !== null) {
    writeTextFile(
      paths.nativeJsonPath,
      `${JSON.stringify(nativeReport, null, 2)}\n`,
    );
  } else {
    writeTextFile(paths.nativeJsonPath, stdout);
  }

  const fail = (reason, failureStage, { timedOutOverride, exitCodeOverride, signalOverride } = {}) => ({
    run: failedRunRecord({
      runIndex,
      artifactDir,
      exePath,
      exitCode: exitCodeOverride ?? exitCode,
      signal: signalOverride ?? signal,
      timedOut: timedOutOverride ?? timedOut,
      reason,
    }),
    failureStage,
  });

  if (timedOut) {
    return fail(
      `Windows IMM32 composition probe timed out after ${timeoutMs}ms`,
      "timeout",
      { timedOutOverride: true },
    );
  }
  if (result.error) {
    return fail(
      `native probe execution error: ${compact(result.error.message ?? result.error)}`,
      "native-probe",
    );
  }
  if (nativeReport === null) {
    return fail(
      `${parseError ?? "native probe emitted no report"}; exit=${exitCode ?? "none"}, signal=${signal ?? "none"}`,
      "native-output",
    );
  }
  if (!isPlainObject(nativeReport) || nativeReport.kind !== NATIVE_REPORT_KIND) {
    return fail(
      "native probe emitted an unexpected or non-native report kind",
      "native-output",
    );
  }
  if (nativeReport.status === "skipped") {
    let normalizedObservation = null;
    try {
      normalizedObservation =
        nativeReport.observation === null
          ? null
          : normalizeObservation(nativeReport.observation);
      const normalizedNative = {
        ...nativeReport,
        observation: normalizedObservation,
      };
      validateNativeReportObject(normalizedNative, paths.nativeJsonPath);
      if (normalizedObservation !== null) {
        writeTextFile(
          paths.nativeJsonPath,
          `${JSON.stringify(normalizedNative, null, 2)}\n`,
        );
      }
    } catch (error) {
      return fail(
        `strict native report validation failed: ${compact(error.message ?? error)}`,
        "validation",
      );
    }
    if (exitCode !== 0) {
      return fail(
        `native probe reported skipped but exited with status ${exitCode ?? "none"} signal ${signal ?? "none"}`,
        "native-output",
      );
    }
    const retainedChecksum =
      normalizedObservation === null
        ? null
        : observationChecksum(normalizedObservation);
    return {
      run: {
        runIndex,
        status: "skipped",
        reason: nativeReport.reason,
        observation: normalizedObservation,
        observationChecksum: retainedChecksum,
        exitCode: 0,
        signal: null,
        timedOut: false,
        executable: paths.executable,
        artifactDir: toDisplayPath(paths.runDir),
        nativeJsonPath: toDisplayPath(paths.nativeJsonPath),
        stdoutLog: toDisplayPath(paths.stdoutLog),
        stderrLog: toDisplayPath(paths.stderrLog),
      },
      failureStage: null,
    };
  }
  if (nativeReport.status !== "passed") {
    const nativeReason =
      typeof nativeReport.reason === "string" && nativeReport.reason.trim().length > 0
        ? nativeReport.reason
        : "native probe reported failure without a reason";
    return fail(nativeReason, failureStageForNativeReason(nativeReason), {
      exitCodeOverride: exitCode,
      signalOverride: signal,
    });
  }
  if (exitCode !== 0) {
    return fail(
      `native probe reported passed but exited with status ${exitCode ?? "none"} signal ${signal ?? "none"}`,
      "native-output",
    );
  }

  try {
    const normalizedObservation = normalizeObservation(nativeReport.observation);
    const normalizedNative = {
      ...nativeReport,
      observation: normalizedObservation,
    };
    validateNativeReportObject(normalizedNative, paths.nativeJsonPath);
    writeTextFile(
      paths.nativeJsonPath,
      `${JSON.stringify(normalizedNative, null, 2)}\n`,
    );
    const checksum = observationChecksum(normalizedObservation);
    return {
      run: {
        runIndex,
        status: "passed",
        reason: nativeReport.reason,
        observation: normalizedObservation,
        observationChecksum: checksum,
        exitCode: 0,
        signal: null,
        timedOut: false,
        executable: paths.executable,
        artifactDir: toDisplayPath(paths.runDir),
        nativeJsonPath: toDisplayPath(paths.nativeJsonPath),
        stdoutLog: toDisplayPath(paths.stdoutLog),
        stderrLog: toDisplayPath(paths.stderrLog),
      },
      failureStage: null,
    };
  } catch (error) {
    return fail(
      `strict native report validation failed: ${compact(error.message ?? error)}`,
      "validation",
    );
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function readJsonIfPresent(targetPath, label) {
  if (!fs.existsSync(targetPath) || !fs.statSync(targetPath).isFile()) {
    throw new Error(`${label} file is missing: ${toDisplayPath(targetPath)}`);
  }
  let text = fs.readFileSync(targetPath, "utf8");
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`malformed JSON in ${label}: ${compact(error.message)}`);
  }
}

function convertToValidationFailure(report, error) {
  return {
    ...report,
    status: "failed",
    reason: compact(`strict report validation failed: ${compact(error.message ?? error)}`),
    observation: null,
    observationChecksum: null,
    claims: { ...ALL_FALSE_CLAIMS },
    skippedStage: null,
    failureStage: "validation",
  };
}

export async function runProbe(options = {}, dependencies = {}) {
  const requestedCount = options.repeatCount ?? EXPECTED_REPEAT_RUN_COUNT;
  const artifactDir = options.artifactDir ?? ARTIFACT_DIR;
  const outPath = options.outPath ?? DEFAULT_OUT;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const exePath = options.exePath ?? DEFAULT_EXE;
  const buildReportPath = options.buildReportPath ?? DEFAULT_BUILD_REPORT;
  const environmentPath = options.environmentPath ?? DEFAULT_ENVIRONMENT;
  const generatedAt = options.generatedAt ?? isoNow();
  const command =
    options.command ??
    `node ${ROUTE} --repeat ${requestedCount} --out ${toDisplayPath(outPath)}`;

  const readBuildReport =
    dependencies.readBuildReport ??
    (() => readJsonIfPresent(buildReportPath, "build report"));
  const readEnvironment =
    dependencies.readEnvironment ??
    (() => readJsonIfPresent(environmentPath, "environment"));
  const executeRun =
    dependencies.executeRun ??
    ((runOptions) => executeNativeRun(runOptions, dependencies));
  const writeReport =
    dependencies.writeReport ??
    ((targetPath, report) => {
      writeTextFile(targetPath, `${JSON.stringify(report, null, 2)}\n`);
    });

  let environment = null;
  let environmentError = null;
  try {
    environment = readEnvironment();
  } catch (error) {
    environmentError = `environment prerequisite failed: ${compact(error.message ?? error)}`;
  }

  let buildReport = null;
  let prerequisiteError = null;
  try {
    buildReport = readBuildReport();
    validateBuildReportObject(buildReport, toDisplayPath(buildReportPath));
  } catch (error) {
    prerequisiteError = `build prerequisite failed: ${compact(error.message ?? error)}`;
    buildReport = null;
  }

  let report;
  if (environmentError !== null) {
    report = buildFailedReport({
      reason: environmentError,
      failureStage: "environment",
      environment: null,
      requestedCount,
      artifactDir,
      generatedAt,
      command,
    });
  } else if (prerequisiteError !== null) {
    report = buildFailedReport({
      reason: prerequisiteError,
      failureStage: "build-prerequisite",
      environment,
      requestedCount,
      artifactDir,
      generatedAt,
      command,
    });
  } else if (buildReport.status === "skipped") {
    report = buildReportFromRuns({
      buildReport,
      environment,
      requestedCount,
      artifactDir,
      generatedAt,
      command,
    });
  } else {
    const runs = [];
    const runStages = [];
    for (let runIndex = 1; runIndex <= requestedCount; runIndex += 1) {
      let outcome;
      try {
        outcome = await Promise.resolve(
          executeRun({ runIndex, artifactDir, exePath, timeoutMs }),
        );
      } catch (error) {
        const reason = `native probe run ${runIndex} threw: ${compact(error.message ?? error)}`;
        outcome = {
          run: failedRunRecord({
            runIndex,
            artifactDir,
            exePath,
            exitCode: null,
            signal: null,
            timedOut: false,
            reason,
          }),
          failureStage: "native-probe",
        };
      }
      const run = outcome?.run ?? outcome;
      if (!isPlainObject(run)) {
        const reason = `native probe run ${runIndex} returned a malformed run record`;
        outcome = {
          run: failedRunRecord({
            runIndex,
            artifactDir,
            exePath,
            exitCode: null,
            signal: null,
            timedOut: false,
            reason,
          }),
          failureStage: "native-probe",
        };
      }
      runs.push(outcome.run ?? run);
      runStages.push(outcome.failureStage ?? null);
      if ((outcome.run ?? run).status === "failed") {
        break;
      }
    }
    report = buildReportFromRuns({
      buildReport,
      environment,
      runs,
      runStages,
      requestedCount,
      artifactDir,
      generatedAt,
      command,
    });
  }

  if (report.status !== "failed") {
    try {
      validateReportObject(report, toDisplayPath(outPath));
    } catch (error) {
      report = convertToValidationFailure(report, error);
    }
  }

  writeReport(outPath, report);
  return {
    report,
    exitCode: exitCodeForReport(report),
    outPath,
  };
}

const parseCliArgs = argv => {
  const args = {
    outPath: DEFAULT_OUT,
    artifactDir: ARTIFACT_DIR,
    repeatCount: EXPECTED_REPEAT_RUN_COUNT,
    timeoutMs: DEFAULT_TIMEOUT_MS,
    exePath: DEFAULT_EXE,
    buildReportPath: DEFAULT_BUILD_REPORT,
    environmentPath: DEFAULT_ENVIRONMENT,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === "--help" || token === "-h") {
      args.help = true;
      continue;
    }
    if (!token.startsWith("--")) {
      throw new Error(`unexpected positional argument: ${token}`);
    }
    const value = argv[index + 1];
    if (value === undefined) {
      throw new Error(`missing value for ${token}`);
    }
    index += 1;
    if (token === "--out") {
      args.outPath = path.resolve(ROOT, value);
    } else if (token === "--artifact-dir") {
      args.artifactDir = path.resolve(ROOT, value);
    } else if (token === "--repeat") {
      const repeat = Number(value);
      if (!Number.isInteger(repeat) || repeat !== EXPECTED_REPEAT_RUN_COUNT) {
        throw new Error(
          `--repeat must be exactly ${EXPECTED_REPEAT_RUN_COUNT} for a repeat-identical claim`,
        );
      }
      args.repeatCount = repeat;
    } else if (token === "--timeout-ms") {
      const timeout = Number(value);
      if (!Number.isFinite(timeout) || timeout <= 0 || timeout > MAX_TIMEOUT_MS) {
        throw new Error(`--timeout-ms must be a positive bounded integer up to ${MAX_TIMEOUT_MS}`);
      }
      args.timeoutMs = Math.round(timeout);
    } else if (token === "--exe") {
      args.exePath = path.resolve(ROOT, value);
    } else if (token === "--build-report") {
      args.buildReportPath = path.resolve(ROOT, value);
    } else if (token === "--environment") {
      args.environmentPath = path.resolve(ROOT, value);
    } else {
      throw new Error(`unknown option: ${token}`);
    }
  }
  return args;
};

function printReportSummary(report, outPath) {
  console.log(`Windows hidden-window IMM32 composition probe report: ${toDisplayPath(outPath)}`);
  console.log(`status: ${report.status}`);
  console.log(`boundary: ${report.evidenceBoundary}`);
  if (report.status === "passed") {
    console.log(`checksum: ${report.observationChecksum}`);
    console.log(
      `composition: ${report.observation.himc.observedCompositionString} (units=${report.observation.himc.observedUtf16UnitCount}, bytes=${report.observation.himc.observedUtf16ByteCount})`,
    );
    console.log(
      `external session: ${report.observation.externalSession.status} — ${report.observation.externalSession.reason}`,
    );
    console.log(
      `repeat: ${report.repeat.passedRuns}/${report.repeat.attemptedRuns} identical=${report.repeat.identical}`,
    );
  } else if (report.status === "skipped") {
    console.log(`stage: ${report.skippedStage}`);
    console.log(report.reason);
    if (report.observationChecksum !== null) {
      console.log(`checksum: ${report.observationChecksum}`);
      console.log(
        `observed composition: ${JSON.stringify(report.observation.himc.observedCompositionString)} (units=${report.observation.himc.observedUtf16UnitCount}, bytes=${report.observation.himc.observedUtf16ByteCount}, equal=${report.observation.himc.compositionStringEqual})`,
      );
      console.log(
        `external session: ${report.observation.externalSession.status} — ${report.observation.externalSession.reason}`,
      );
      console.log(
        `repeat: ${report.repeat.passedRuns}/${report.repeat.attemptedRuns} identical=${report.repeat.identical}`,
      );
    }
  } else {
    console.log(`stage: ${report.failureStage ?? "unknown"}`);
    console.log(report.reason);
  }
}

async function main() {
  let args;
  try {
    args = parseCliArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`usage error: ${error.message}`);
    console.error(
      `usage: node ${ROUTE} [--repeat 2] [--out <report.json>] [--artifact-dir <dir>] [--exe <exe>] [--build-report <json>] [--environment <json>] [--timeout-ms <ms>]`,
    );
    process.exitCode = 2;
    return;
  }
  if (args.help) {
    console.log(
      `usage: node ${ROUTE} [--repeat 2] [--out <report.json>] [--artifact-dir <dir>] [--exe <exe>] [--build-report <json>] [--environment <json>] [--timeout-ms <ms>]`,
    );
    return;
  }
  try {
    const result = await runProbe(args);
    printReportSummary(result.report, result.outPath);
    process.exitCode = result.exitCode;
  } catch (error) {
    console.error(`probe crashed: ${compact(error.message ?? error)}`);
    process.exitCode = 1;
  }
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
const modulePath = fileURLToPath(import.meta.url);
if (invokedPath === modulePath) {
  main();
}
