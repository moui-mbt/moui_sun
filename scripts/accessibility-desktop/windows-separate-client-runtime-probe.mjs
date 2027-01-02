#!/usr/bin/env node

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import process from "node:process";
import { spawnSync as nodeSpawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  CHECKSUM_ALGORITHM,
  CLEAR_BOUNDARY_FLAGS,
  ENUMERATION_SKIP_STAGES,
  EVIDENCE_BOUNDARY,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  REQUIRED_RUNS,
  observationChecksum,
  probeCommandForRun,
} from "./windows-uia-separate-client-report-schema.mjs";
import {
  compareWindowsUiaSeparateClientReports,
  validateWindowsUiaSeparateClientRawReport,
  validateWindowsUiaSeparateClientReport,
} from "./validate-windows-uia-separate-client-report.mjs";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const defaultRepoRoot = resolve(scriptDir, "../..");

export const DEFAULT_BINARY_RELATIVE =
  "artifacts/accessibility-hosts/windows-uia-separate-host.exe";
export const DEFAULT_OUT_RELATIVE =
  "artifacts/accessibility-hosts/windows-separate-client-runtime";
export const DEFAULT_TIMEOUT_MS = 45_000;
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
  return `FAIL: ${body || "Windows UIA separate-client round-trip probe failed"}`;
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
  enumerationAttempted,
  environment = null,
  observation = null,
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
    enumerationAttempted,
    environment: environment === null ? null : clone(environment),
    observation: observation === null ? null : clone(observation),
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksum: null,
    claims: buildClaims({ observation }),
    screenReaderObserved: false,
    inspectorObserved: false,
  };
}

function buildFailedReport({
  runId,
  generatedAt,
  stage = null,
  reason,
  enumerationAttempted = false,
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
    enumerationAttempted,
    environment: null,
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
    enumerationAttempted: true,
    environment: clone(raw.environment),
    observation: clone(raw.observation),
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksum,
    claims: buildClaims(raw),
    screenReaderObserved: false,
    inspectorObserved: false,
  };
}

function ensureValidatedReport(report, fallbackFailureReason, enumerationAttempted) {
  const validation = validateWindowsUiaSeparateClientReport(report);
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
    enumerationAttempted,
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
        reason: `Windows UIA separate-client runtime probe timed out after ${timeoutMs}ms`,
      }),
      "separate-client probe failure normalization failed",
      false,
    );
  }
  if (run.error) {
    return ensureValidatedReport(
      buildFailedReport({
        runId,
        generatedAt,
        stage: "execution",
        reason: `Windows UIA separate-client runtime probe failed to launch or execute: ${spawnErrorText(run)}`,
      }),
      "separate-client probe failure normalization failed",
      false,
    );
  }

  const parsed = parseRawProbeReport(run.stdout);
  if (parsed.error) {
    return ensureValidatedReport(
      buildFailedReport({
        runId,
        generatedAt,
        stage: "output",
        reason: `Windows UIA separate-client runtime probe output failed parsing: ${parsed.error}`,
      }),
      "separate-client probe failure normalization failed",
      false,
    );
  }

  const rawValidation = validateWindowsUiaSeparateClientRawReport(parsed.raw);
  if (!rawValidation.valid) {
    return ensureValidatedReport(
      buildFailedReport({
        runId,
        generatedAt,
        stage: "output",
        reason: `raw Windows UIA separate-client probe report failed strict schema validation: ${rawValidation.errors.join("; ")}`,
        enumerationAttempted:
          typeof parsed.raw.enumerationAttempted === "boolean"
            ? parsed.raw.enumerationAttempted
            : false,
      }),
      "separate-client probe failure normalization failed",
      false,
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
        enumerationAttempted: raw.enumerationAttempted,
      }),
      "separate-client probe failure normalization failed",
      raw.enumerationAttempted,
    );
  }

  if (exitStatus !== 0 || signal !== null) {
    return ensureValidatedReport(
      buildFailedReport({
        runId,
        generatedAt,
        stage: "execution",
        reason: `raw probe reported ${raw.status} but exited with status=${exitStatus ?? "none"}, signal=${signal ?? "none"}`,
        enumerationAttempted: raw.enumerationAttempted,
      }),
      "separate-client probe exit-code normalization failed",
      raw.enumerationAttempted,
    );
  }

  if (raw.status === "skipped") {
    const attachmentSkip = ENUMERATION_SKIP_STAGES.includes(raw.stage);
    return ensureValidatedReport(
      buildSkippedReport({
        runId,
        generatedAt,
        stage: raw.stage,
        reason: raw.reason,
        enumerationAttempted: raw.enumerationAttempted,
        environment: attachmentSkip ? raw.environment : null,
        observation: attachmentSkip ? raw.observation : null,
      }),
      attachmentSkip
        ? "separate-client attachment SKIP evidence failed strict normalized validation"
        : "separate-client pre-enumeration SKIP evidence failed strict normalized validation",
      raw.enumerationAttempted,
    );
  }

  return ensureValidatedReport(
    buildPassedReport({ runId, generatedAt, raw }),
    "separate-client observation failed strict normalized validation",
    true,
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
  const environment = normalized.report.environment;
  const lines = [
    `runId: ${runId}`,
    `binary: ${binaryPath}`,
    `exit: status=${run.status ?? "none"} signal=${run.signal ?? "none"} timedOut=${timedOut} error=${spawnErrorText(run) || "none"}`,
    `report: status=${normalized.report.status} stage=${normalized.report.stage ?? "null"} checksum=${normalized.report.checksum ?? "null"} enumerationAttempted=${normalized.report.enumerationAttempted}`,
    `identity: hostPid=${environment?.hostProcessId ?? "null"} clientPid=${environment?.clientProcessId ?? "null"} hostHwnd=${environment?.hostHwnd?.decimal ?? "null"} elementFromHandleHr=${environment?.clientIpc?.elementFromHandleHr ?? "null"}`,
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

function buildSummary({ runs, generatedAt, reports, pair }) {
  const first = reports[0];
  const second = reports[1] ?? null;
  const status = pair ? (pair.valid ? pair.status : "failed") : first.status;
  return {
    ...summaryBaseForRuns(runs),
    generatedAt,
    status,
    repeatStable: pair?.repeatStable ?? false,
    observationsIdentical: pair?.observationsIdentical ?? false,
    checksumsEqual: pair?.checksumsEqual ?? false,
    checksum: first.checksum,
    repeatChecksum: second?.checksum ?? null,
    pairValidation: pair,
    reasons: pair
      ? [first.reason, second.reason]
      : [first.reason],
    stage: first.stage,
    repeatStage: second?.stage ?? null,
    enumerationAttempted: first.enumerationAttempted,
    repeatEnumerationAttempted: second?.enumerationAttempted ?? null,
    hostProcessId: first.environment?.hostProcessId ?? null,
    repeatHostProcessId: second?.environment?.hostProcessId ?? null,
    clientProcessId: first.environment?.clientProcessId ?? null,
    repeatClientProcessId: second?.environment?.clientProcessId ?? null,
    hostHwnd: first.environment?.hostHwnd ?? null,
    repeatHostHwnd: second?.environment?.hostHwnd ?? null,
    hostExecutable: first.environment?.hostExecutable ?? null,
    clientExecutable: first.environment?.clientExecutable ?? null,
    elementFromHandleHr:
      first.environment?.clientIpc?.elementFromHandleHr ?? null,
    repeatElementFromHandleHr:
      second?.environment?.clientIpc?.elementFromHandleHr ?? null,
  };
}

function writeSkipped({ outDir, stage, reason, runs, now }) {
  const generatedAt1 = now();
  const generatedAt2 = runs === 2 ? now() : null;
  const report1 = buildSkippedReport({
    runId: "run-1",
    generatedAt: generatedAt1,
    stage,
    reason,
    enumerationAttempted: false,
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
    const summary = buildSummary({
      runs: 1,
      generatedAt: generatedAt1,
      reports: [report1],
      pair: null,
    });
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
    enumerationAttempted: false,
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
  const pair = compareWindowsUiaSeparateClientReports(report1, report2);
  const summary = buildSummary({
    runs: 2,
    generatedAt: generatedAt1,
    reports: [report1, report2],
    pair,
  });
  writeJson(resolve(outDir, "summary.json"), summary);
  return {
    status: summary.status,
    exitCode: summary.status === "passed" || summary.status === "skipped" ? 0 : 1,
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

export function runWindowsSeparateClientProbe(options = {}) {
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
      reason: `SKIP: Windows UIA host-HWND separate-client provider round-trip probe requires Windows; current host is ${hostPlatform}`,
      runs,
      now,
    });
  }

  if (!existsSync(binaryPath)) {
    return writeSkipped({
      outDir,
      stage: "tooling",
      reason: `SKIP: compiled Windows UIA separate-client host binary is missing: ${binaryPath}`,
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
    const summary = buildSummary({
      runs: 1,
      generatedAt: generatedAt1,
      reports: [run1.report],
      pair: null,
    });
    writeJson(resolve(outDir, "summary.json"), summary);
    return {
      status: summary.status,
      exitCode: summary.status === "passed" || summary.status === "skipped" ? 0 : 1,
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

  const pair = compareWindowsUiaSeparateClientReports(
    run1.report,
    run2.report,
  );
  const summary = buildSummary({
    runs: 2,
    generatedAt: generatedAt1,
    reports: [run1.report, run2.report],
    pair,
  });
  writeJson(resolve(outDir, "summary.json"), summary);

  return {
    status: summary.status,
    exitCode: summary.status === "passed" || summary.status === "skipped" ? 0 : 1,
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
      "usage: node scripts/accessibility-desktop/windows-separate-client-runtime-probe.mjs [--out <dir>] [--runs 1|2] [--binary <path>] [--repo-root <path>] [--timeout-ms <ms>] [--host-platform <platform>]",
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
  const result = runWindowsSeparateClientProbe(options);
  console.log(`Windows UIA separate-client round-trip status: ${result.status}`);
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
