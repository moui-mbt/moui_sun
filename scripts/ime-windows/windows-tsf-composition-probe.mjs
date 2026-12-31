#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  ALL_FALSE_CLAIMS,
  ALL_SKIP_STAGES,
  BUILD_REPORT_PATH,
  BUILD_ROUTE,
  CHECKSUM_ALGORITHM,
  CHECKSUM_SCOPE,
  DELIVERY_ROUTE,
  ENGINE_SOURCE,
  ENVIRONMENT_PATH,
  EVIDENCE_BOUNDARY,
  EVIDENCE_CLASS,
  EXPECTED_REPEAT_RUN_COUNT,
  PASSED_CLAIMS,
  PASSED_REASON,
  PROBE_EXECUTABLE,
  PROBE_SOURCE,
  PROBE_SKIP_STAGES,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  ROUTE,
  SHIM_SOURCE,
  canonicalJson,
  observationChecksum,
} from "./report-tsf-schema.mjs";
import {
  exitCodeForReport,
  validateBuildReportObject,
  validateNativeReportObject,
} from "./validate-report-tsf.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(scriptDir, "../..");
export const ARTIFACT_DIR = path.join(ROOT, "artifacts", "ime-windows-tsf");
export const DEFAULT_OUT = path.join(ARTIFACT_DIR, "report.json");
export const DEFAULT_EXE = path.join(ROOT, PROBE_EXECUTABLE);
export const DEFAULT_BUILD_REPORT = path.join(ROOT, BUILD_REPORT_PATH);
export const DEFAULT_ENVIRONMENT = path.join(ROOT, ENVIRONMENT_PATH);
export const DEFAULT_TIMEOUT_MS = 30_000;
export const MIN_TIMEOUT_MS = 1_000;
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

export function fallbackEnvironment() {
  return {
    runnerOs: "unknown",
    runnerArch: "unknown",
    runnerName: "unknown",
    imageOs: "unknown",
    imageVersion: "unknown",
    osCaption: "unknown",
    osVersion: "unknown",
    osBuildNumber: "unknown",
  };
}

export function normalizeObservation(rawObservation) {
  if (
    rawObservation === null ||
    typeof rawObservation !== "object" ||
    Array.isArray(rawObservation)
  ) {
    throw new Error("native observation must be an object");
  }
  return structuredClone(rawObservation);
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
    deliveryRoute: DELIVERY_ROUTE,
    evidenceClass: EVIDENCE_CLASS,
    evidenceBoundary: EVIDENCE_BOUNDARY,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksumScope: CHECKSUM_SCOPE,
    artifactDir: toDisplayPath(artifactDir),
    environment,
    generatedAt,
    command,
  };
}

export function skippedRepeatMetadata(requestedCount = EXPECTED_REPEAT_RUN_COUNT) {
  return {
    requestedCount,
    attemptedRuns: 0,
    passedRuns: 0,
    identical: false,
    observationFieldsIdentical: false,
    checksumIdentical: false,
  };
}

export function repeatMetadata({ requestedCount, runs }) {
  const attemptedRuns = runs.length;
  const passedRuns = runs.filter(run => run.status === "passed").length;
  const allPassed =
    attemptedRuns === EXPECTED_REPEAT_RUN_COUNT &&
    attemptedRuns === requestedCount &&
    runs.every(run => run.status === "passed");
  const observationFieldsIdentical =
    allPassed &&
    canonicalJson(runs[0].observation) === canonicalJson(runs[1].observation);
  const checksumIdentical =
    allPassed &&
    typeof runs[0].observationChecksum === "string" &&
    runs[0].observationChecksum === runs[1].observationChecksum &&
    runs[0].observationChecksum === observationChecksum(runs[0].observation) &&
    runs[1].observationChecksum === observationChecksum(runs[1].observation);
  return {
    requestedCount,
    attemptedRuns,
    passedRuns,
    identical: observationFieldsIdentical && checksumIdentical,
    observationFieldsIdentical,
    checksumIdentical,
  };
}

export function buildFailedReport({
  reason,
  failureStage,
  environment = fallbackEnvironment(),
  requestedCount = EXPECTED_REPEAT_RUN_COUNT,
  artifactDir = ARTIFACT_DIR,
  generatedAt = isoNow(),
  command = `node ${ROUTE} --repeat ${requestedCount}`,
  runs = [],
}) {
  const resolvedReason =
    compact(reason) || "Windows TSF composition probe failed";
  const repeat =
    runs.length > 0
      ? repeatMetadata({ requestedCount, runs })
      : skippedRepeatMetadata(requestedCount);
  return {
    ...reportEnvelope({ artifactDir, environment, generatedAt, command }),
    status: "failed",
    reason: resolvedReason,
    observation: null,
    observationChecksum: null,
    repeat,
    claims: { ...ALL_FALSE_CLAIMS },
    runs,
    skippedStage: null,
    failureStage: failureStage ?? "native-probe",
  };
}

function buildSkippedReport({
  skippedStage,
  environment,
  requestedCount,
  artifactDir,
  generatedAt,
  command,
}) {
  return {
    ...reportEnvelope({
      artifactDir,
      environment,
      generatedAt,
      command,
    }),
    status: "skipped",
    reason: ALL_SKIP_STAGES[skippedStage],
    observation: null,
    observationChecksum: null,
    repeat: skippedRepeatMetadata(requestedCount),
    claims: { ...ALL_FALSE_CLAIMS },
    runs: [],
    skippedStage,
    failureStage: null,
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
  const resolvedEnvironment = environment ?? fallbackEnvironment();
  if (buildReport?.status === "skipped") {
    return buildSkippedReport({
      skippedStage: buildReport.skippedStage,
      environment: resolvedEnvironment,
      requestedCount,
      artifactDir,
      generatedAt,
      command,
    });
  }
  if (buildReport?.status !== "passed") {
    return buildFailedReport({
      reason:
        buildReport?.reason ?? "Windows TSF composition build report is missing or not passed",
      failureStage: buildReport?.failureStage ?? "build",
      environment: resolvedEnvironment,
      requestedCount,
      artifactDir,
      generatedAt,
      command,
      runs,
    });
  }

  const skippedRuns = runs.filter(run => run.status === "skipped");
  if (skippedRuns.length > 0) {
    const firstStage = skippedRuns[0].skippedStage;
    const firstReason = PROBE_SKIP_STAGES[firstStage];
    const allSkipped =
      runs.length === requestedCount &&
      runs.every(
        run =>
          run.status === "skipped" &&
          run.observation === null &&
          run.observationChecksum === null &&
          run.exitCode === 0 &&
          run.signal === null &&
          run.timedOut === false &&
          typeof run.skippedStage === "string" &&
          PROBE_SKIP_STAGES[run.skippedStage] === run.reason &&
          run.skippedStage === firstStage &&
          run.reason === firstReason,
      );
    if (allSkipped && typeof firstStage === "string" && firstReason) {
      return buildSkippedReport({
        skippedStage: firstStage,
        environment: resolvedEnvironment,
        requestedCount,
        artifactDir,
        generatedAt,
        command,
      });
    }
    return buildFailedReport({
      reason:
        "repeat native probe runs disagreed or did not retain identical bounded probe prerequisites",
      failureStage: "repeat",
      environment: resolvedEnvironment,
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
    return {
      ...reportEnvelope({
        artifactDir,
        environment: resolvedEnvironment,
        generatedAt,
        command,
      }),
      status: "passed",
      reason: PASSED_REASON,
      observation: runs[0].observation,
      observationChecksum: runs[0].observationChecksum,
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
    const failedRun = runs[failedIndex];
    failureStage =
      failedRun.failureStage ?? runStages[failedIndex] ?? "native-probe";
    const failedReasons = [
      ...new Set(
        runs
          .filter(run => run.status !== "passed")
          .map(run => run.reason)
          .filter(Boolean),
      ),
    ];
    failureReason =
      failedReasons.length > 0
        ? failedReasons.join("; ")
        : `native probe run ${failedRun.runIndex} did not pass`;
  } else if (allPassed && !cleanupComplete) {
    failureStage = "cleanup";
    failureReason =
      "repeat probe observations did not prove complete cleanup without leaks";
  } else if (!repeat.identical) {
    failureReason =
      `two repeat native probe runs did not produce repeat-identical passed observations (passed=${repeat.passedRuns}, attempted=${repeat.attemptedRuns})`;
  } else {
    failureReason = "repeat native probe runs did not satisfy bounded probe prerequisites";
  }
  return buildFailedReport({
    reason: failureReason,
    failureStage,
    environment: resolvedEnvironment,
    requestedCount,
    artifactDir,
    generatedAt,
    command,
    runs,
  });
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
  failureStage,
  reason,
}) {
  const paths = runRecordPaths({ runIndex, artifactDir, exePath });
  return {
    runIndex,
    status: "failed",
    reason: compact(reason) || "native probe run failed",
    skippedStage: null,
    failureStage: failureStage ?? "native-probe",
    exitCode: Number.isInteger(exitCode) ? exitCode : null,
    signal: signal ?? null,
    timedOut: timedOut === true,
    executable: paths.executable,
    artifactDir: toDisplayPath(paths.runDir),
    nativeJsonPath: toDisplayPath(paths.nativeJsonPath),
    stdoutLog: toDisplayPath(paths.stdoutLog),
    stderrLog: toDisplayPath(paths.stderrLog),
    observation: null,
    observationChecksum: null,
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
        failureStage: "native-probe",
        reason: `native probe execution threw: ${compact(error.message ?? error)}`,
      }),
      failureStage: "native-probe",
    };
  }

  const stdout = typeof result?.stdout === "string" ? result.stdout : "";
  const stderr = typeof result?.stderr === "string" ? result.stderr : "";
  writeTextFile(paths.stdoutLog, stdout);
  writeTextFile(paths.stderrLog, stderr);

  const timedOut =
    result?.error?.code === "ETIMEDOUT" ||
    /timed? out|ETIMEDOUT/i.test(result?.error?.message ?? "");
  const exitCode = Number.isInteger(result?.status) ? result.status : null;
  const signal = result?.signal ?? null;
  if (timedOut || result?.error) {
    const reason = timedOut
      ? `native probe timed out after ${timeoutMs} ms`
      : `native probe execution failed: ${compact(result?.error?.message ?? "unknown error")}`;
    writeTextFile(paths.nativeJsonPath, "");
    return {
      run: failedRunRecord({
        runIndex,
        artifactDir,
        exePath,
        exitCode,
        signal,
        timedOut,
        failureStage: "native-probe",
        reason,
      }),
      failureStage: "native-probe",
    };
  }

  const trimmedStdout = stdout.trim();
  if (trimmedStdout.length === 0) {
    writeTextFile(paths.nativeJsonPath, "");
    return {
      run: failedRunRecord({
        runIndex,
        artifactDir,
        exePath,
        exitCode,
        signal,
        timedOut,
        failureStage: "native-probe",
        reason: "native probe emitted empty stdout",
      }),
      failureStage: "native-probe",
    };
  }

  let nativeReport;
  try {
    nativeReport = JSON.parse(trimmedStdout);
  } catch (error) {
    writeTextFile(paths.nativeJsonPath, trimmedStdout);
    return {
      run: failedRunRecord({
        runIndex,
        artifactDir,
        exePath,
        exitCode,
        signal,
        timedOut,
        failureStage: "native-probe",
        reason: `native probe emitted malformed JSON: ${compact(error.message)}`,
      }),
      failureStage: "native-probe",
    };
  }
  writeTextFile(
    paths.nativeJsonPath,
    `${JSON.stringify(nativeReport, null, 2)}\n`,
  );

  if (
    nativeReport !== null &&
    typeof nativeReport === "object" &&
    !Array.isArray(nativeReport) &&
    nativeReport.status === "failed"
  ) {
    const failureStage =
      typeof nativeReport.failureStage === "string"
        ? nativeReport.failureStage
        : "native-probe";
    const reason =
      typeof nativeReport.reason === "string"
        ? nativeReport.reason
        : "native probe reported failed status without a reason";
    return {
      run: failedRunRecord({
        runIndex,
        artifactDir,
        exePath,
        exitCode,
        signal,
        timedOut,
        failureStage,
        reason,
      }),
      failureStage,
    };
  }

  try {
    const validated = validateNativeReportObject(nativeReport, paths.nativeJsonPath);
    if (validated.status === "skipped") {
      if (exitCode !== 0 || signal !== null || timedOut) {
        return {
          run: failedRunRecord({
            runIndex,
            artifactDir,
            exePath,
            exitCode,
            signal,
            timedOut,
            failureStage: "native-probe",
            reason: `native skipped report did not exit cleanly (exit=${exitCode}, signal=${signal ?? "none"}, timedOut=${timedOut})`,
          }),
          failureStage: "native-probe",
        };
      }
      const run = {
        runIndex,
        status: "skipped",
        reason: validated.reason,
        skippedStage: validated.skippedStage,
        failureStage: null,
        exitCode,
        signal,
        timedOut,
        executable: paths.executable,
        artifactDir: toDisplayPath(paths.runDir),
        nativeJsonPath: toDisplayPath(paths.nativeJsonPath),
        stdoutLog: toDisplayPath(paths.stdoutLog),
        stderrLog: toDisplayPath(paths.stderrLog),
        observation: null,
        observationChecksum: null,
      };
      return { run, failureStage: null };
    }
    if (exitCode !== 0 || signal !== null || timedOut) {
      return {
        run: failedRunRecord({
          runIndex,
          artifactDir,
          exePath,
          exitCode,
          signal,
          timedOut,
          failureStage: "native-probe",
          reason: `native passed report did not exit cleanly (exit=${exitCode}, signal=${signal ?? "none"}, timedOut=${timedOut})`,
        }),
        failureStage: "native-probe",
      };
    }
    let observation;
    try {
      observation = normalizeObservation(validated.observation);
    } catch (error) {
      return {
        run: failedRunRecord({
          runIndex,
          artifactDir,
          exePath,
          exitCode,
          signal,
          timedOut,
          failureStage: "native-probe",
          reason: `native observation normalization failed: ${compact(error.message)}`,
        }),
        failureStage: "native-probe",
      };
    }
    const run = {
      runIndex,
      status: "passed",
      reason: validated.reason,
      skippedStage: null,
      failureStage: null,
      exitCode,
      signal,
      timedOut,
      executable: paths.executable,
      artifactDir: toDisplayPath(paths.runDir),
      nativeJsonPath: toDisplayPath(paths.nativeJsonPath),
      stdoutLog: toDisplayPath(paths.stdoutLog),
      stderrLog: toDisplayPath(paths.stderrLog),
      observation,
      observationChecksum: observationChecksum(observation),
    };
    return { run, failureStage: null };
  } catch (error) {
    const failureStage =
      nativeReport?.failureStage ?? "native-probe";
    return {
      run: failedRunRecord({
        runIndex,
        artifactDir,
        exePath,
        exitCode,
        signal,
        timedOut,
        failureStage,
        reason: error.message,
      }),
      failureStage,
    };
  }
}

function readJsonFile(file, label) {
  const resolved = path.isAbsolute(file) ? file : path.resolve(process.cwd(), file);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    throw new Error(`${label} file is missing: ${file}`);
  }
  try {
    return JSON.parse(fs.readFileSync(resolved, "utf8"));
  } catch (error) {
    throw new Error(`malformed JSON in ${label} ${file}: ${error.message}`);
  }
}

function writeJsonFile(file, value) {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(path.resolve(file), `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

export function parseCliArgs(argv) {
  let repeat = EXPECTED_REPEAT_RUN_COUNT;
  let artifactDir = ARTIFACT_DIR;
  let out = "";
  let exePath = DEFAULT_EXE;
  let buildReportPath = DEFAULT_BUILD_REPORT;
  let environmentPath = DEFAULT_ENVIRONMENT;
  let timeoutMs = DEFAULT_TIMEOUT_MS;
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    const next = () => {
      if (index + 1 >= argv.length) {
        throw new Error(`missing value for ${token}`);
      }
      index += 1;
      return argv[index];
    };
    if (token === "--help" || token === "-h") {
      return { help: true };
    }
    if (token === "--repeat") {
      repeat = Number(next());
    } else if (token === "--artifact-dir") {
      artifactDir = path.resolve(next());
    } else if (token === "--out") {
      out = path.resolve(next());
    } else if (token === "--exe") {
      exePath = path.resolve(next());
    } else if (token === "--build-report") {
      buildReportPath = path.resolve(next());
    } else if (token === "--environment") {
      environmentPath = path.resolve(next());
    } else if (token === "--timeout-ms") {
      timeoutMs = Number(next());
    } else {
      throw new Error(`unknown option: ${token}`);
    }
  }
  if (!Number.isInteger(repeat) || repeat < 1 || repeat > 8) {
    throw new Error("--repeat must be an integer between 1 and 8");
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs < MIN_TIMEOUT_MS || timeoutMs > MAX_TIMEOUT_MS) {
    throw new Error(`--timeout-ms must be between ${MIN_TIMEOUT_MS} and ${MAX_TIMEOUT_MS}`);
  }
  return {
    help: false,
    repeat,
    artifactDir,
    out: out || path.join(artifactDir, "report.json"),
    exePath,
    buildReportPath,
    environmentPath,
    timeoutMs,
  };
}

export function runProbe(options, dependencies = {}) {
  const requestedCount = options.repeat ?? EXPECTED_REPEAT_RUN_COUNT;
  const artifactDir = options.artifactDir ?? ARTIFACT_DIR;
  const generatedAt = dependencies.now ? dependencies.now() : isoNow();
  const command = `node ${ROUTE} --repeat ${requestedCount}`;
  const envFallback = fallbackEnvironment();
  let buildReport;
  try {
    buildReport = readJsonFile(options.buildReportPath ?? DEFAULT_BUILD_REPORT, "build report");
  } catch (error) {
    return buildFailedReport({
      reason: error.message,
      failureStage: "build",
      environment: envFallback,
      requestedCount,
      artifactDir,
      generatedAt,
      command,
      runs: [],
    });
  }

  let environment = buildReport?.environment ?? envFallback;
  try {
    const explicitEnvironment = readJsonFile(
      options.environmentPath ?? DEFAULT_ENVIRONMENT,
      "environment",
    );
    if (
      explicitEnvironment !== null &&
      typeof explicitEnvironment === "object" &&
      !Array.isArray(explicitEnvironment)
    ) {
      environment = explicitEnvironment;
    }
  } catch {
    environment = buildReport?.environment ?? envFallback;
  }

  if (buildReport?.status === "skipped") {
    try {
      validateBuildReportObject(buildReport, options.buildReportPath ?? DEFAULT_BUILD_REPORT);
      return buildReportFromRuns({
        buildReport,
        environment,
        runs: [],
        requestedCount,
        artifactDir,
        generatedAt,
        command,
      });
    } catch (error) {
      return buildFailedReport({
        reason: `build skipped report validation failed: ${error.message}`,
        failureStage: "build",
        environment,
        requestedCount,
        artifactDir,
        generatedAt,
        command,
        runs: [],
      });
    }
  }
  if (buildReport?.status === "failed") {
    return buildReportFromRuns({
      buildReport,
      environment,
      runs: [],
      requestedCount,
      artifactDir,
      generatedAt,
      command,
    });
  }
  try {
    validateBuildReportObject(buildReport, options.buildReportPath ?? DEFAULT_BUILD_REPORT);
  } catch (error) {
    return buildFailedReport({
      reason: `build report validation failed: ${error.message}`,
      failureStage: "build",
      environment,
      requestedCount,
      artifactDir,
      generatedAt,
      command,
      runs: [],
    });
  }

  const executeRun =
    dependencies.executeRun ??
    ((runOptions) => executeNativeRun(runOptions, dependencies));
  const runs = [];
  const runStages = [];
  for (let runIndex = 1; runIndex <= requestedCount; runIndex += 1) {
    let result;
    try {
      result = executeRun({
        runIndex,
        artifactDir,
        exePath: options.exePath ?? DEFAULT_EXE,
        timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      });
    } catch (error) {
      const paths = runRecordPaths({
        runIndex,
        artifactDir,
        exePath: options.exePath ?? DEFAULT_EXE,
      });
      result = {
        run: failedRunRecord({
          runIndex,
          artifactDir,
          exePath: options.exePath ?? DEFAULT_EXE,
          exitCode: null,
          signal: null,
          timedOut: false,
          failureStage: "native-probe",
          reason: `native probe execution threw: ${compact(error.message ?? error)}`,
        }),
        failureStage: "native-probe",
      };
      writeTextFile(paths.stdoutLog, "");
      writeTextFile(paths.stderrLog, "");
      writeTextFile(paths.nativeJsonPath, "");
    }
    runs.push(result.run);
    runStages.push(result.failureStage ?? null);
  }
  return buildReportFromRuns({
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

function main() {
  const usage =
    "usage: node scripts/ime-windows/windows-tsf-composition-probe.mjs [--repeat 2] [--artifact-dir DIR] [--out FILE]";
  let options;
  try {
    options = parseCliArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`usage error: ${error.message}`);
    console.error(usage);
    process.exitCode = 2;
    return;
  }
  if (options.help) {
    console.log(usage);
    return;
  }
  const report = runProbe(options);
  writeJsonFile(options.out, report);
  console.log(`Windows TSF composition report: ${toDisplayPath(options.out)}`);
  console.log(`status: ${report.status}`);
  if (report.status === "skipped") {
    console.log(`stage: ${report.skippedStage}`);
    console.log(report.reason);
  } else if (report.status === "failed") {
    console.error(`failure stage: ${report.failureStage}`);
    console.error(report.reason);
  } else {
    console.log(`checksum: ${report.observationChecksum}`);
    console.log(
      `repeats: ${report.repeat.passedRuns}/${report.repeat.attemptedRuns} identical=${report.repeat.identical}`,
    );
  }
  process.exitCode = exitCodeForReport(report);
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
const modulePath = fileURLToPath(import.meta.url);
if (invokedPath === modulePath) {
  main();
}
