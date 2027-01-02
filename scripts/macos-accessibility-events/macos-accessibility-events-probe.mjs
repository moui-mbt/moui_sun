#!/usr/bin/env node

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import process from "node:process";
import { spawnSync as nodeSpawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  ALL_FALSE_CLAIMS,
  BINARY_RELATIVE,
  CHECKSUM_ALGORITHM,
  CHECKSUM_SCOPE,
  PASSED_CLAIMS,
  PASS_BOUNDARY,
  PROBE_EXIT_CODES,
  RAW_REPORT_KIND,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  REQUIRED_RUNS,
  SKIP_BOUNDARY,
  SUMMARY_KIND,
  canonicalObservation,
  observationChecksum,
} from "./report-schema.mjs";
import {
  validateMacosAccessibilityEventsRawReport,
  validateMacosAccessibilityEventsReport,
  validateMacosAccessibilityEventsReportPair,
  validateMacosAccessibilityEventsSummary,
} from "./validate-report.mjs";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const defaultRepoRoot = resolve(scriptDir, "../..");
export const DEFAULT_OUT_RELATIVE = "artifacts/macos-accessibility-events";
export const DEFAULT_TIMEOUT_MS = 30_000;
const MAX_BUFFER_BYTES = 4 * 1024 * 1024;
const LOG_OUTPUT_LIMIT = 32_768;

const isRecord = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const clampText = (text, limit = LOG_OUTPUT_LIMIT) => {
  const normalized = String(text ?? "");
  if (normalized.length <= limit) {
    return normalized.trim();
  }
  return `${normalized.slice(0, limit)}...[truncated]`;
};

export function normalizeHostPlatform(value) {
  if (value === "darwin" || value === "macos") {
    return "macos";
  }
  if (value === "win32" || value === "windows") {
    return "windows";
  }
  return String(value ?? "unknown");
}

function writeJson(path, payload) {
  writeFileSync(path, `${JSON.stringify(payload, null, 2)}\n`);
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

function buildPassedReport({ runId, generatedAt, raw }) {
  const observation = canonicalObservation(raw.observation);
  const checksum = observationChecksum(observation);
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform: "macos",
    status: "passed",
    evidenceBoundary: PASS_BOUNDARY,
    generatedAt,
    runId,
    stage: null,
    reason: raw.reason,
    observation,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksumScope: CHECKSUM_SCOPE,
    checksum,
    claims: { ...PASSED_CLAIMS },
    skipEvidence: null,
    failureEvidence: null,
    activationEvidence: raw.activationEvidence,
  };
}

function buildSkippedReport({
  runId,
  generatedAt,
  platform,
  stage,
  reasonDetail,
  cleanup = null,
  activationEvidence = null,
}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform,
    status: "skipped",
    evidenceBoundary: SKIP_BOUNDARY,
    generatedAt,
    runId,
    stage,
    reason: `SKIP: ${reasonDetail}`,
    observation: null,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksumScope: CHECKSUM_SCOPE,
    checksum: null,
    claims: { ...ALL_FALSE_CLAIMS },
    skipEvidence: {
      reasonDetail,
      environmentUnavailable: true,
      cleanup,
    },
    failureEvidence: null,
    activationEvidence,
  };
}

function buildFailedReport({
  runId,
  generatedAt,
  platform,
  stage,
  detail,
  cleanup = null,
  activationEvidence = null,
}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform,
    status: "failed",
    evidenceBoundary: null,
    generatedAt,
    runId,
    stage,
    reason: detail,
    observation: null,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksumScope: CHECKSUM_SCOPE,
    checksum: null,
    claims: { ...ALL_FALSE_CLAIMS },
    skipEvidence: null,
    failureEvidence: { detail, cleanup },
    activationEvidence,
  };
}

function ensureValidated(report, cleanupForDowngrade) {
  const validation = validateMacosAccessibilityEventsReport(report);
  if (validation.valid) {
    return {
      report,
      valid: true,
      errors: [],
      downgraded: false,
    };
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
    platform: report.platform,
    stage: "validation",
    detail: `normalized ${report.status} report failed strict validation: ${validation.errors.join("; ")}`,
    cleanup: cleanupForDowngrade,
  });
  return {
    report: downgraded,
    valid: false,
    errors: validation.errors,
    downgraded: true,
  };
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
    return { raw: null, error: `probe stdout is not valid JSON: ${error.message}` };
  }
  if (!isRecord(parsed)) {
    return { raw: null, error: "raw probe JSON is not an object" };
  }
  return { raw: parsed, error: null };
}

function normalizeRun({ run, runId, generatedAt, timeoutMs, platform }) {
  const timedOut =
    run.timedOut === true || run.error?.code === "ETIMEDOUT";
  const exitStatus = run.status ?? null;
  const signal = run.signal ?? null;

  if (timedOut) {
    return ensureValidated(
      buildFailedReport({
        runId,
        generatedAt,
        platform,
        stage: "execution",
        detail: `macOS NSAccessibility delivered-events probe timed out after ${timeoutMs}ms`,
      }),
      null,
    );
  }
  if (run.error) {
    return ensureValidated(
      buildFailedReport({
        runId,
        generatedAt,
        platform,
        stage: "execution",
        detail: `macOS NSAccessibility delivered-events probe failed to launch or execute: ${spawnErrorText(run)}`,
      }),
      null,
    );
  }

  const parsed = parseRawProbeReport(run.stdout);
  if (parsed.error) {
    return ensureValidated(
      buildFailedReport({
        runId,
        generatedAt,
        platform,
        stage: "output",
        detail: `macOS NSAccessibility delivered-events probe output failed parsing: ${parsed.error}`,
      }),
      null,
    );
  }

  const rawValidation = validateMacosAccessibilityEventsRawReport(parsed.raw);
  if (!rawValidation.valid) {
    return ensureValidated(
      buildFailedReport({
        runId,
        generatedAt,
        platform,
        stage: "output",
        detail: `raw macOS NSAccessibility delivered-events report failed strict schema validation: ${rawValidation.errors.join("; ")}`,
      }),
      null,
    );
  }

  const raw = parsed.raw;
  const rawCleanup =
    raw.status === "passed"
      ? raw.observation.cleanup
      : raw.status === "skipped"
        ? raw.skipEvidence.cleanup
        : raw.failureEvidence.cleanup;
  const expectedExit = PROBE_EXIT_CODES[raw.status];
  if (exitStatus !== expectedExit || signal !== null) {
    return ensureValidated(
      buildFailedReport({
        runId,
        generatedAt,
        platform,
        stage: "execution",
        detail: `raw probe reported "${raw.status}" (probeCode=${raw.probeCode}) but exited with status=${exitStatus ?? "none"}, signal=${signal ?? "none"}; expected exit status ${expectedExit} and no signal`,
        cleanup: rawCleanup,
      }),
      rawCleanup,
    );
  }

  if (raw.status === "failed") {
    return ensureValidated(
      buildFailedReport({
        runId,
        generatedAt,
        platform,
        stage: raw.stage,
        detail: raw.reason,
        cleanup: raw.failureEvidence.cleanup,
        activationEvidence: raw.activationEvidence,
      }),
      raw.failureEvidence.cleanup,
    );
  }
  if (raw.status === "skipped") {
    const skipped = buildSkippedReport({
      runId,
      generatedAt,
      platform: "macos",
      stage: raw.stage,
      reasonDetail: raw.skipEvidence.reasonDetail,
      cleanup: raw.skipEvidence.cleanup,
      activationEvidence: raw.activationEvidence,
    });
    return ensureValidated(skipped, raw.skipEvidence.cleanup);
  }
  const passed = buildPassedReport({ runId, generatedAt, raw });
  return ensureValidated(passed, raw.observation.cleanup);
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
  platform,
}) {
  const run = runSpawn(spawnSync, binaryPath, [], {
    cwd: repoRoot,
    encoding: "utf8",
    timeout: timeoutMs,
    maxBuffer: MAX_BUFFER_BYTES,
  });
  const normalized = normalizeRun({
    run,
    runId,
    generatedAt,
    timeoutMs,
    platform,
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
  };
}

function skippedReportsForAllRuns({
  runs,
  platform,
  stage,
  reasonDetail,
  now,
}) {
  const reports = [];
  for (let index = 0; index < runs; index++) {
    reports.push(
      buildSkippedReport({
        runId: `run-${index + 1}`,
        generatedAt: now(),
        platform,
        stage,
        reasonDetail,
        cleanup: null,
      }),
    );
  }
  return reports;
}

function skipLogText(runId, stage, reason) {
  return [
    `runId: ${runId}`,
    `stage: ${stage}`,
    `reason: ${reason}`,
    "probe execution skipped before launch",
  ].join("\n") + "\n";
}

function buildSummary({
  platform,
  reports,
  generatedAt,
  pair,
}) {
  const first = reports[0];
  const second = reports[1];
  let status;
  let exitCode;
  let repeatStable;
  let repeatMismatch;
  let reason;
  if (pair === null) {
    status = first.status;
    exitCode = status === "failed" ? 1 : 0;
    repeatStable = false;
    repeatMismatch = "single-run mode has no repeat identity";
    reason = first.reason;
  } else {
    status = pair.status;
    exitCode = pair.exitCode;
    repeatStable = pair.repeatStable;
    repeatMismatch = pair.repeatMismatch;
    if (status === "passed") {
      reason = first.reason;
    } else if (status === "skipped") {
      reason = first.reason;
    } else if (repeatMismatch) {
      reason = repeatMismatch;
    } else {
      const failedReport =
        first.status === "failed"
          ? first
          : second.status === "failed"
            ? second
            : null;
      reason =
        failedReport?.failureEvidence?.detail ??
        pair.errors.join("; ") ??
        "report pair failed validation";
      if (!isRecord(failedReport) && !reason) {
        reason = "report pair failed validation";
      }
    }
  }
  if (!reason || typeof reason !== "string") {
    reason = status === "failed" ? "probe pair failed validation" : "unspecified";
  }
  if (status === "failed" && reason.startsWith("SKIP:")) {
    reason = `pair failed: ${reason}`;
  }
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: SUMMARY_KIND,
    platform,
    status,
    evidenceBoundary:
      status === "passed"
        ? PASS_BOUNDARY
        : status === "skipped"
          ? SKIP_BOUNDARY
          : null,
    generatedAt,
    runs: reports.length,
    report: "report.json",
    repeatReport: reports.length === REQUIRED_RUNS ? "repeat-report.json" : null,
    logs: reports.map((_, index) => `run-${index + 1}.log`),
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksum: first.checksum ?? null,
    repeatChecksum: reports.length === REQUIRED_RUNS ? second.checksum ?? null : null,
    repeatStable,
    repeatMismatch,
    reason,
    exitCode,
  };
}

function writeArtifacts({
  outDir,
  reports,
  logs,
  summary,
}) {
  mkdirSync(outDir, { recursive: true });
  writeJson(resolve(outDir, "report.json"), reports[0]);
  for (let index = 0; index < logs.length; index++) {
    writeFileSync(resolve(outDir, `run-${index + 1}.log`), logs[index]);
  }
  if (reports.length === REQUIRED_RUNS) {
    writeJson(resolve(outDir, "repeat-report.json"), reports[1]);
  }
  writeJson(resolve(outDir, "summary.json"), summary);
}

function finalizeSummaryValidation({
  summary,
  outDir,
}) {
  const validation = validateMacosAccessibilityEventsSummary(summary);
  if (validation.valid) {
    return summary;
  }
  const failedSummary = {
    ...summary,
    status: "failed",
    evidenceBoundary: null,
    checksum: null,
    repeatChecksum: null,
    repeatStable: false,
    repeatMismatch: `summary validation failed: ${validation.errors.join("; ")}`,
    reason: `summary validation failed: ${validation.errors.join("; ")}`,
    exitCode: 1,
  };
  writeJson(resolve(outDir, "summary.json"), failedSummary);
  return failedSummary;
}

export function runMacosAccessibilityEventsProbe(options = {}) {
  const repoRoot = resolve(options.repoRoot ?? defaultRepoRoot);
  const outDir = resolve(
    options.outDir ?? resolve(repoRoot, DEFAULT_OUT_RELATIVE),
  );
  const runs = options.runs ?? REQUIRED_RUNS;
  if (runs !== REQUIRED_RUNS) {
    throw new TypeError(
      `macOS accessibility delivered-events evidence requires exactly ${REQUIRED_RUNS} probe runs`,
    );
  }
  const hostPlatform = normalizeHostPlatform(
    options.hostPlatform ?? process.platform,
  );
  const now = options.now ?? (() => new Date().toISOString());
  const spawnSync = options.spawnSync ?? nodeSpawnSync;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const binaryPath = resolve(
    options.binary ?? resolve(repoRoot, BINARY_RELATIVE),
  );
  const generatedAt = now();
  mkdirSync(outDir, { recursive: true });

  if (hostPlatform !== "macos") {
    const reasonDetail =
      `macOS NSAccessibility delivered-events probe requires a macOS host runner (platform=${hostPlatform})`;
    const reports = skippedReportsForAllRuns({
      runs,
      platform: hostPlatform,
      stage: "platform",
      reasonDetail,
      now,
    });
    const logs = reports.map(report =>
      skipLogText(report.runId, report.stage, report.reason),
    );
    const pair = validateMacosAccessibilityEventsReportPair(reports[0], reports[1]);
    const summary = finalizeSummaryValidation({
      summary: buildSummary({
        platform: hostPlatform,
        reports,
        generatedAt,
        pair,
      }),
      outDir,
    });
    writeArtifacts({ outDir, reports, logs, summary });
    return {
      status: summary.status,
      exitCode: summary.exitCode,
      summary,
      reports,
      logs,
      outDir,
    };
  }

  if (!existsSync(binaryPath)) {
    const reasonDetail =
      `macOS NSAccessibility delivered-events probe binary is unavailable; build requires macOS toolchain (xcrun, clang++, AppKit SDK) and did not produce ${BINARY_RELATIVE}`;
    const reports = skippedReportsForAllRuns({
      runs,
      platform: "macos",
      stage: "tooling",
      reasonDetail,
      now,
    });
    const logs = reports.map(report =>
      skipLogText(report.runId, report.stage, report.reason),
    );
    const pair = validateMacosAccessibilityEventsReportPair(reports[0], reports[1]);
    const summary = finalizeSummaryValidation({
      summary: buildSummary({
        platform: "macos",
        reports,
        generatedAt,
        pair,
      }),
      outDir,
    });
    writeArtifacts({ outDir, reports, logs, summary });
    return {
      status: summary.status,
      exitCode: summary.exitCode,
      summary,
      reports,
      logs,
      outDir,
    };
  }

  const runsResults = [];
  for (let index = 0; index < runs; index++) {
    runsResults.push(
      runSingleRun({
        runId: `run-${index + 1}`,
        binaryPath,
        repoRoot,
        spawnSync,
        timeoutMs,
        generatedAt: now(),
        platform: "macos",
      }),
    );
  }
  const reports = runsResults.map(result => result.report);
  const logs = runsResults.map(result => result.logText);
  const pair = validateMacosAccessibilityEventsReportPair(
    reports[0],
    reports[1],
  );
  const summaryCandidate = buildSummary({
    platform: reports[0].platform,
    reports,
    generatedAt,
    pair,
  });
  const summary = finalizeSummaryValidation({
    summary: summaryCandidate,
    outDir,
  });
  writeArtifacts({ outDir, reports, logs, summary });
  return {
    status: summary.status,
    exitCode: summary.exitCode,
    summary,
    reports,
    logs,
    outDir,
    runValidation: runsResults.map(result => ({
      runId: result.runId,
      valid: result.reportValid,
      downgraded: result.reportDowngraded,
      errors: result.reportValidationErrors,
    })),
  };
}

function parseCliArgs(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (!["--out", "--binary", "--runs", "--timeout-ms"].includes(arg)) {
      return { error: `unknown option ${arg}` };
    }
    const value = argv[index + 1];
    if (value === undefined) {
      return { error: `${arg} requires a value` };
    }
    index += 1;
    if (arg === "--out") {
      options.outDir = value;
    } else if (arg === "--binary") {
      options.binary = value;
    } else if (arg === "--runs") {
      const parsed = Number(value);
      if (!Number.isInteger(parsed)) {
        return { error: "--runs must be an integer" };
      }
      options.runs = parsed;
    } else {
      const parsed = Number(value);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        return { error: "--timeout-ms must be a positive integer" };
      }
      options.timeoutMs = parsed;
    }
  }
  return { options, error: null };
}

function runCli(argv) {
  const parsed = parseCliArgs(argv);
  if (parsed.error) {
    process.stderr.write(`FAIL: ${parsed.error}\n`);
    return 1;
  }
  try {
    const result = runMacosAccessibilityEventsProbe(parsed.options);
    if (result.status === "passed") {
      process.stdout.write(
        `PASSED: macOS NSAccessibility delivered-events probe; checksum=${result.summary.checksum}\n`,
      );
    } else if (result.status === "skipped") {
      process.stdout.write(
        `SKIPPED: ${result.summary.reason}\n`,
      );
    } else {
      process.stderr.write(
        `FAIL: ${result.summary.reason}\n`,
      );
    }
    return result.exitCode;
  } catch (error) {
    process.stderr.write(
      `FAIL: macOS NSAccessibility delivered-events probe orchestrator failed: ${error.message}\n`,
    );
    return 1;
  }
}

const invokedPath = process.argv[1] ?? "";
if (invokedPath.endsWith("macos-accessibility-events-probe.mjs")) {
  process.exitCode = runCli(process.argv.slice(2));
}
