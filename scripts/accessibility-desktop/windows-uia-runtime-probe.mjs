#!/usr/bin/env node

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import process from "node:process";
import { spawnSync as nodeSpawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  CHECKSUM_ALGORITHM,
  CLEAR_BOUNDARY_FLAGS,
  EVIDENCE_BOUNDARY,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  REQUIRED_RUNS,
  observationChecksum,
  probeCommandForRun,
} from "./windows-uia-report-schema.mjs";
import {
  compareWindowsUiaReports,
  validateWindowsUiaRawReport,
  validateWindowsUiaReport,
} from "./validate-windows-uia-report.mjs";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const defaultRepoRoot = resolve(scriptDir, "../..");

export const DEFAULT_BINARY_RELATIVE =
  "artifacts/accessibility-hosts/windows-uia-roundtrip-probe.exe";
export const DEFAULT_OUT_RELATIVE =
  "artifacts/accessibility-hosts/windows-runtime";
export const DEFAULT_TIMEOUT_MS = 30_000;
const MAX_BUFFER_BYTES = 4 * 1024 * 1024;
const LOG_OUTPUT_LIMIT = 32_768;

const isRecord = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const clone = value => structuredClone(value);

const clampText = (text, limit = LOG_OUTPUT_LIMIT) => {
  const normalized = String(text ?? "");
  if (normalized.length <= limit) {
    return normalized.trim();
  }
  return `${normalized.slice(0, limit)}...[truncated]`;
};

function normalizeHostPlatform(value) {
  if (value === "win32" || value === "windows") {
    return "windows";
  }
  return String(value ?? "unknown");
}

function writeJson(path, payload) {
  writeFileSync(path, `${JSON.stringify(payload, null, 2)}\n`);
}

function failReason(detail) {
  const text = String(detail ?? "");
  if (text.startsWith("FAIL:") && text !== "FAIL:") {
    return text;
  }
  const body = text.startsWith("FAIL:") ? text.slice(5).trim() : text.trim();
  return `FAIL: ${body || "Windows UIA round-trip probe failed"}`;
}

function buildClaims(raw) {
  const flags = raw?.observation?.flags;
  return isRecord(flags) ? clone(flags) : clone(CLEAR_BOUNDARY_FLAGS);
}

function buildSkippedReport({
  runId,
  generatedAt,
  stage,
  reason,
  environment = null,
}) {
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
    environment,
    observation: null,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksum: null,
    claims: clone(CLEAR_BOUNDARY_FLAGS),
    screenReaderObserved: false,
    inspectorObserved: false,
  };
}

function buildFailedReport({
  runId,
  generatedAt,
  stage = null,
  reason,
  environment = null,
}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    status: "failed",
    evidenceBoundary: EVIDENCE_BOUNDARY,
    generatedAt,
    runId,
    stage,
    reason: failReason(reason),
    command: probeCommandForRun(runId),
    environment,
    observation: null,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksum: null,
    claims: clone(CLEAR_BOUNDARY_FLAGS),
    screenReaderObserved: false,
    inspectorObserved: false,
  };
}

function buildPassedReport({ runId, generatedAt, raw }) {
  let checksum = null;
  try {
    checksum = observationChecksum(raw.observation);
  } catch {
    checksum = null;
  }
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    status: "passed",
    evidenceBoundary: EVIDENCE_BOUNDARY,
    generatedAt,
    runId,
    stage: null,
    reason: raw.reason,
    command: probeCommandForRun(runId),
    environment: clone(raw.environment),
    observation: clone(raw.observation),
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksum,
    claims: buildClaims(raw),
    screenReaderObserved: false,
    inspectorObserved: false,
  };
}

function ensureValidatedReport(report, fallbackFailureReason) {
  const validation = validateWindowsUiaReport(report);
  if (validation.valid) {
    return { report, valid: true, errors: [], downgraded: false };
  }
  if (report.status === "failed") {
    return {
      report,
      valid: false,
      errors: validation.errors,
      downgraded: false,
    };
  }
  const downgraded = buildFailedReport({
    runId: report.runId,
    generatedAt: report.generatedAt,
    stage: "validation",
    reason: `${fallbackFailureReason}: ${validation.errors.join("; ")}`,
  });
  return {
    report: downgraded,
    valid: false,
    errors: validation.errors,
    downgraded: true,
  };
}

function runSpawn(spawnSync, binary, args, options) {
  try {
    return (
      spawnSync(binary, args, options) ?? {
        stdout: "",
        stderr: "",
        status: null,
        signal: null,
        error: { code: "ESPAWNNULL" },
        timedOut: false,
      }
    );
  } catch (error) {
    return {
      stdout: "",
      stderr: "",
      status: null,
      signal: null,
      error,
      timedOut: false,
    };
  }
}

function spawnErrorText(run) {
  if (!run.error) {
    return "";
  }
  if (typeof run.error === "string") {
    return run.error;
  }
  return run.error.message ?? run.error.code ?? String(run.error);
}

function parseRawProbeReport(stdout) {
  const text = String(stdout ?? "").replace(/^\ufeff/, "").trim();
  if (text.length === 0) {
    return { raw: null, error: "probe produced empty stdout" };
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return {
      raw: null,
      error: `probe stdout is not valid JSON: ${error.message}`,
    };
  }
  if (!isRecord(parsed)) {
    return { raw: null, error: "raw probe JSON is not an object" };
  }
  return { raw: parsed, error: null };
}

function normalizeRun({ run, runId, generatedAt, timeoutMs }) {
  const timedOut =
    run.timedOut === true || run.error?.code === "ETIMEDOUT";
  const exitStatus = run.status ?? null;
  const signal = run.signal ?? null;

  if (timedOut) {
    return ensureValidatedReport(
      buildFailedReport({
        runId,
        generatedAt,
        stage: "execution",
        reason: `Windows UIA runtime probe timed out after ${timeoutMs}ms`,
      }),
      "probe failure normalization failed",
    );
  }
  if (run.error) {
    return ensureValidatedReport(
      buildFailedReport({
        runId,
        generatedAt,
        stage: "execution",
        reason: `Windows UIA runtime probe failed to launch or execute: ${spawnErrorText(run)}`,
      }),
      "probe failure normalization failed",
    );
  }

  const parsed = parseRawProbeReport(run.stdout);
  if (parsed.error) {
    return ensureValidatedReport(
      buildFailedReport({
        runId,
        generatedAt,
        stage: "output",
        reason: `Windows UIA runtime probe output failed parsing: ${parsed.error}`,
      }),
      "probe failure normalization failed",
    );
  }

  const rawValidation = validateWindowsUiaRawReport(parsed.raw);
  if (!rawValidation.valid) {
    return ensureValidatedReport(
      buildFailedReport({
        runId,
        generatedAt,
        stage: "output",
        reason: `raw Windows UIA probe report failed strict schema validation: ${rawValidation.errors.join("; ")}`,
      }),
      "probe failure normalization failed",
    );
  }

  const raw = parsed.raw;
  if (raw.status === "failed") {
    return ensureValidatedReport(
      buildFailedReport({
        runId,
        generatedAt,
        stage: raw.stage,
        reason: raw.reason,
      }),
      "probe failure normalization failed",
    );
  }

  if (exitStatus !== 0 || signal !== null) {
    return ensureValidatedReport(
      buildFailedReport({
        runId,
        generatedAt,
        stage: "execution",
        reason: `raw probe reported ${raw.status} but exited with status=${exitStatus ?? "none"}, signal=${signal ?? "none"}`,
      }),
      "probe exit-code normalization failed",
    );
  }

  if (raw.status === "skipped") {
    return ensureValidatedReport(
      buildSkippedReport({
        runId,
        generatedAt,
        stage: raw.stage,
        reason: raw.reason,
      }),
      "probe skip evidence failed strict normalized validation",
    );
  }

  return ensureValidatedReport(
    buildPassedReport({ runId, generatedAt, raw }),
    "probe observation failed strict normalized validation",
  );
}

function makeLogText({ runId, binaryPath, run, normalized, timeoutMs }) {
  const timedOut =
    run.timedOut === true || run.error?.code === "ETIMEDOUT";
  const stdout = clampText(run.stdout);
  const stderr = clampText(run.stderr);
  const validation = normalized.valid
    ? "valid"
    : normalized.downgraded
      ? `downgraded: ${normalized.errors.join("; ")}`
      : normalized.errors.length > 0
        ? `failed-report-rejected: ${normalized.errors.join("; ")}`
        : "invalid";
  const lines = [
    `runId: ${runId}`,
    `binary: ${binaryPath}`,
    `exit: status=${run.status ?? "none"} signal=${run.signal ?? "none"} timedOut=${timedOut} error=${spawnErrorText(run) || "none"}`,
    `report: status=${normalized.report.status} stage=${normalized.report.stage ?? "null"} checksum=${normalized.report.checksum ?? "null"}`,
    `validation: ${validation}`,
    `timeoutMs: ${timeoutMs}`,
    "--- probe stdout ---",
    stdout,
    "--- probe stderr ---",
    stderr || "(empty)",
    "--- end probe output ---",
  ];
  return `${lines.join("\n")}\n`;
}

function runSingleRun({
  runId,
  binaryPath,
  repoRoot,
  spawnSync,
  timeoutMs,
  generatedAt,
}) {
  const run = runSpawn(
    spawnSync,
    binaryPath,
    ["--run-id", runId],
    {
      cwd: repoRoot,
      encoding: "utf8",
      timeout: timeoutMs,
      maxBuffer: MAX_BUFFER_BYTES,
    },
  );
  const normalized = normalizeRun({
    run,
    runId,
    generatedAt,
    timeoutMs,
  });
  return {
    runId,
    report: normalized.report,
    reportValid: normalized.valid,
    reportDowngraded: normalized.downgraded,
    reportValidationErrors: normalized.errors,
    logText: makeLogText({
      runId,
      binaryPath,
      run,
      normalized,
      timeoutMs,
    }),
    exit: {
      status: run.status ?? null,
      signal: run.signal ?? null,
      timedOut:
        run.timedOut === true || run.error?.code === "ETIMEDOUT",
      error: spawnErrorText(run) || null,
    },
  };
}

function summaryBaseForRuns(runs) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: `${REPORT_KIND}-summary`,
    platform: "windows",
    evidenceBoundary: EVIDENCE_BOUNDARY,
    runs,
    report: "report.json",
    repeatReport: runs === 2 ? "repeat-report.json" : null,
    logs: runs === 2 ? ["run-1.log", "run-2.log"] : ["run-1.log"],
  };
}

function writeSkipped({ outDir, stage, reason, runs, now }) {
  const summaryBase = summaryBaseForRuns(runs);
  const generatedAt1 = now();
  const generatedAt2 = runs === 2 ? now() : null;
  const report1 = buildSkippedReport({
    runId: "run-1",
    generatedAt: generatedAt1,
    stage,
    reason,
  });
  const log1 =
    [
      "runId: run-1",
      `stage: ${stage}`,
      `reason: ${reason}`,
      "probe execution skipped before launch",
    ].join("\n") + "\n";
  writeFileSync(resolve(outDir, "run-1.log"), log1);

  if (runs === 1) {
    writeJson(resolve(outDir, "report.json"), report1);
    const summary = {
      ...summaryBase,
      generatedAt: generatedAt1,
      status: "skipped",
      repeatStable: false,
      observationsIdentical: false,
      checksumsEqual: false,
      checksum: null,
      repeatChecksum: null,
      pairValidation: null,
      reasons: [reason],
      stage,
      repeatStage: null,
    };
    writeJson(resolve(outDir, "summary.json"), summary);
    return {
      status: "skipped",
      exitCode: 0,
      summary,
      reports: [report1],
      reportPaths: [resolve(outDir, "report.json")],
      logPaths: [resolve(outDir, "run-1.log")],
      summaryPath: resolve(outDir, "summary.json"),
    };
  }

  const report2 = buildSkippedReport({
    runId: "run-2",
    generatedAt: generatedAt2,
    stage,
    reason,
  });
  const log2 =
    [
      "runId: run-2",
      `stage: ${stage}`,
      `reason: ${reason}`,
      "probe execution skipped before launch",
    ].join("\n") + "\n";
  writeJson(resolve(outDir, "report.json"), report1);
  writeJson(resolve(outDir, "repeat-report.json"), report2);
  writeFileSync(resolve(outDir, "run-2.log"), log2);
  const pair = compareWindowsUiaReports(report1, report2);
  const status = pair.valid ? pair.status : "failed";
  const summary = {
    ...summaryBase,
    generatedAt: generatedAt1,
    status,
    repeatStable: pair.repeatStable,
    observationsIdentical: pair.observationsIdentical,
    checksumsEqual: pair.checksumsEqual,
    checksum: null,
    repeatChecksum: null,
    pairValidation: pair,
    reasons: [reason],
    stage,
    repeatStage: stage,
  };
  writeJson(resolve(outDir, "summary.json"), summary);
  return {
    status,
    exitCode: status === "passed" || status === "skipped" ? 0 : 1,
    summary,
    reports: [report1, report2],
    reportPaths: [
      resolve(outDir, "report.json"),
      resolve(outDir, "repeat-report.json"),
    ],
    logPaths: [
      resolve(outDir, "run-1.log"),
      resolve(outDir, "run-2.log"),
    ],
    summaryPath: resolve(outDir, "summary.json"),
  };
}

function optionsNow(options) {
  return () => {
    if (typeof options.now === "function") {
      return String(options.now());
    }
    return new Date().toISOString();
  };
}

export function runWindowsRoundtripProbe(options = {}) {
  const repoRoot = options.repoRoot
    ? resolve(options.repoRoot)
    : defaultRepoRoot;
  const outDir = resolve(repoRoot, options.outDir ?? DEFAULT_OUT_RELATIVE);
  const runs = options.runs ?? REQUIRED_RUNS;
  if (runs !== 1 && runs !== 2) {
    throw new Error("runs must be 1 or 2");
  }
  const spawnSync = options.spawnSync ?? nodeSpawnSync;
  const hostPlatform = normalizeHostPlatform(
    options.hostPlatform ?? process.platform,
  );
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const binaryPath = resolve(
    repoRoot,
    options.binary ?? DEFAULT_BINARY_RELATIVE,
  );
  const now = optionsNow(options);

  mkdirSync(outDir, { recursive: true });

  if (hostPlatform !== "windows") {
    return writeSkipped({
      outDir,
      stage: "platform",
      reason: `SKIP: Windows UIA in-process provider round-trip probe requires Windows; current host is ${hostPlatform}`,
      runs,
      now,
    });
  }

  if (!existsSync(binaryPath)) {
    return writeSkipped({
      outDir,
      stage: "tooling",
      reason: `SKIP: compiled Windows UIA provider round-trip probe binary is missing: ${binaryPath}`,
      runs,
      now,
    });
  }

  const generatedAt1 = now();
  const generatedAt2 = runs === 2 ? now() : null;
  const run1 = runSingleRun({
    runId: "run-1",
    binaryPath,
    repoRoot,
    spawnSync,
    timeoutMs,
    generatedAt: generatedAt1,
  });
  writeJson(resolve(outDir, "report.json"), run1.report);
  writeFileSync(resolve(outDir, "run-1.log"), run1.logText);

  if (runs === 1) {
    const summary = {
      ...summaryBaseForRuns(1),
      generatedAt: generatedAt1,
      status: run1.report.status,
      repeatStable: false,
      observationsIdentical: false,
      checksumsEqual: false,
      checksum: run1.report.checksum,
      repeatChecksum: null,
      pairValidation: null,
      reasons: [run1.report.reason],
      stage: run1.report.stage,
      repeatStage: null,
    };
    writeJson(resolve(outDir, "summary.json"), summary);
    return {
      status: run1.report.status,
      exitCode:
        run1.report.status === "passed" || run1.report.status === "skipped"
          ? 0
          : 1,
      summary,
      reports: [run1.report],
      reportPaths: [resolve(outDir, "report.json")],
      logPaths: [resolve(outDir, "run-1.log")],
      summaryPath: resolve(outDir, "summary.json"),
    };
  }

  const run2 = runSingleRun({
    runId: "run-2",
    binaryPath,
    repoRoot,
    spawnSync,
    timeoutMs,
    generatedAt: generatedAt2,
  });
  writeJson(resolve(outDir, "repeat-report.json"), run2.report);
  writeFileSync(resolve(outDir, "run-2.log"), run2.logText);

  const pair = compareWindowsUiaReports(run1.report, run2.report);
  const status = pair.valid ? pair.status : "failed";
  const summary = {
    ...summaryBaseForRuns(2),
    generatedAt: generatedAt1,
    status,
    repeatStable: pair.repeatStable,
    observationsIdentical: pair.observationsIdentical,
    checksumsEqual: pair.checksumsEqual,
    checksum: run1.report.checksum,
    repeatChecksum: run2.report.checksum,
    pairValidation: pair,
    reasons: [run1.report.reason, run2.report.reason],
    stage: run1.report.stage,
    repeatStage: run2.report.stage,
  };
  writeJson(resolve(outDir, "summary.json"), summary);

  return {
    status,
    exitCode: status === "passed" || status === "skipped" ? 0 : 1,
    summary,
    reports: [run1.report, run2.report],
    reportPaths: [
      resolve(outDir, "report.json"),
      resolve(outDir, "repeat-report.json"),
    ],
    logPaths: [
      resolve(outDir, "run-1.log"),
      resolve(outDir, "run-2.log"),
    ],
    summaryPath: resolve(outDir, "summary.json"),
  };
}

function parseCliArgs(argv) {
  const parsed = {
    outDir: null,
    runs: REQUIRED_RUNS,
    binary: null,
    repoRoot: null,
    timeoutMs: DEFAULT_TIMEOUT_MS,
    hostPlatform: null,
  };
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === "--out") {
      parsed.outDir = argv[++index];
      if (!parsed.outDir) {
        return { error: "--out requires a directory" };
      }
    } else if (arg === "--runs") {
      const raw = argv[++index];
      if (raw !== "1" && raw !== "2") {
        return { error: "--runs must be 1 or 2" };
      }
      parsed.runs = Number(raw);
    } else if (arg === "--binary") {
      parsed.binary = argv[++index];
      if (!parsed.binary) {
        return { error: "--binary requires a path" };
      }
    } else if (arg === "--repo-root") {
      parsed.repoRoot = argv[++index];
      if (!parsed.repoRoot) {
        return { error: "--repo-root requires a path" };
      }
    } else if (arg === "--timeout-ms") {
      const raw = argv[++index];
      const value = Number(raw);
      if (!Number.isInteger(value) || value <= 0) {
        return { error: "--timeout-ms requires a positive integer" };
      }
      parsed.timeoutMs = value;
    } else if (arg === "--host-platform") {
      parsed.hostPlatform = argv[++index];
      if (!parsed.hostPlatform) {
        return { error: "--host-platform requires a value" };
      }
    } else if (arg === "--help" || arg === "-h") {
      return { help: true };
    } else {
      return { error: `unknown argument ${arg}` };
    }
  }
  return parsed;
}

function main() {
  const parsed = parseCliArgs(process.argv.slice(2));
  if (parsed.help) {
    console.log(
      "usage: node scripts/accessibility-desktop/windows-uia-runtime-probe.mjs [--out <dir>] [--runs 1|2] [--binary <path>] [--repo-root <path>] [--timeout-ms <ms>] [--host-platform <platform>]",
    );
    return 0;
  }
  if (parsed.error) {
    console.error(parsed.error);
    return 2;
  }
  const options = {
    runs: parsed.runs,
    timeoutMs: parsed.timeoutMs,
    ...(parsed.outDir ? { outDir: parsed.outDir } : {}),
    ...(parsed.binary ? { binary: parsed.binary } : {}),
    ...(parsed.repoRoot ? { repoRoot: parsed.repoRoot } : {}),
    ...(parsed.hostPlatform ? { hostPlatform: parsed.hostPlatform } : {}),
  };
  const result = runWindowsRoundtripProbe(options);
  console.log(`Windows UIA provider round-trip status: ${result.status}`);
  console.log(`report: ${result.reportPaths[0]}`);
  if (result.reportPaths.length > 1) {
    console.log(`repeat report: ${result.reportPaths[1]}`);
  }
  console.log(`summary: ${result.summaryPath}`);
  if (result.status === "passed") {
    console.log(
      `checksum: ${result.summary.checksum} repeatStable=${result.summary.repeatStable}`,
    );
  } else {
    for (const reason of result.summary.reasons) {
      console.log(reason);
    }
  }
  console.log(`logs: ${result.logPaths.join(", ")}`);
  return result.exitCode;
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : "";
const modulePath = fileURLToPath(import.meta.url);
if (invokedPath === modulePath) {
  process.exitCode = main();
}
