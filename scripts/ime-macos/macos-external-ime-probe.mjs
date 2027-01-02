#!/usr/bin/env node

// Node orchestrator for the bounded macOS AppKit external input-method
// probe. The native harness writes a raw report; this runner builds the
// harness (when needed), executes it once or twice in independent
// artifact directories, converts raw reports to the normalized strict
// envelope, and validates them with the shared validator. A passed
// report requires a real composition-capable TIS source, nonzero
// marked/preedit and commit callbacks, normalized Sun bridge events,
// repeat-identical checksums, and verified cleanup. Prerequisite gaps
// become explicit SKIP reports; nothing is promoted to a pass.
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { spawnSync as nodeSpawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  ALL_FALSE_CLAIMS,
  BUILD_ROUTE,
  BINARY_RELATIVE,
  CHECKSUM_ALGORITHM,
  CHECKSUM_SCOPE,
  EVIDENCE_BOUNDARY,
  KNOWN_FAILURE_STAGES,
  KNOWN_SKIP_STAGES,
  PASSED_CLAIMS,
  PASSED_REASON,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  ROUTE,
  observationChecksum,
} from "./report-schema.mjs";
import {
  validateRawReportObject,
  validateReportObject,
  validateReportPair,
  validateReportForRunner,
} from "./validate-report.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const defaultRepoRoot = path.resolve(scriptDir, "../..");

export const DEFAULT_OUT_RELATIVE = "artifacts/ime-macos";
export const DEFAULT_TIMEOUT_MS = 120_000;
export const BUILD_TIMEOUT_MS = 180_000;

export const PLATFORM_SKIP_REASON_DETAIL =
  "macOS AppKit/TIS external input-method probe requires macOS; current host is linux";
export const EXECUTION_SKIP_REASON_DETAIL =
  "macOS AppKit external input-method probe binary is unavailable; the native build emitted no runnable probe";

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function runSpawn(spawn, command, args, options) {
  try {
    return spawn(command, args, options) ?? {
      stdout: "",
      stderr: "",
      status: null,
      signal: null,
      error: { code: "ESPAWNNULL" },
      timedOut: false,
    };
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

function writeJson(filePath, payload) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`);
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

export function emptySkipEvidence(reasonDetail, enumerationMethod) {
  return {
    enumerationAttempted: false,
    enumerationMethod,
    reasonDetail,
    currentSource: null,
    enumeratedSources: [],
    compositionCandidates: [],
    selectionAttempts: [],
    enableRestores: [],
    selectedCandidate: null,
    keyEventsAttempted: [],
    observedCallbackCounts: {
      setMarkedText: 0,
      unmarkText: 0,
      insertText: 0,
      selectedRange: 0,
      markedRange: 0,
      firstRectForCharacterRange: 0,
      doCommandBySelector: 0,
    },
    activation: null,
    cleanup: null,
  };
}

export function normalizeRawReport(raw, { runId, generatedAt }) {
  validateRawReportObject(raw);
  if (raw.status === "passed") {
    if (raw.reason !== PASSED_REASON) {
      throw new Error(
        `raw passed report reason must match the pinned passed reason`,
      );
    }
    return {
      schemaVersion: REPORT_SCHEMA_VERSION,
      kind: REPORT_KIND,
      platform: "macos",
      status: "passed",
      evidenceBoundary: EVIDENCE_BOUNDARY,
      generatedAt,
      runId,
      stage: "complete",
      reason: PASSED_REASON,
      observation: raw.observation,
      checksumAlgorithm: CHECKSUM_ALGORITHM,
      checksumScope: CHECKSUM_SCOPE,
      checksum: observationChecksum(raw.observation),
      claims: { ...PASSED_CLAIMS },
      skipEvidence: null,
      failureEvidence: null,
    };
  }
  if (raw.status === "skipped") {
    if (raw.reason !== `SKIP: ${raw.skipEvidence.reasonDetail}`) {
      throw new Error(
        `raw skipped report reason must equal "SKIP: " plus skipEvidence.reasonDetail`,
      );
    }
    if (raw.stage === "platform" || raw.stage === "tooling") {
      if (raw.skipEvidence.enumerationAttempted !== false) {
        throw new Error(
          `${raw.stage} SKIP must not attempt TIS enumeration`,
        );
      }
      if (raw.skipEvidence.activation !== null) {
        throw new Error(
          `${raw.stage} SKIP must not claim AppKit activation evidence`,
        );
      }
      if (raw.skipEvidence.cleanup !== null) {
        throw new Error(`${raw.stage} SKIP must not claim cleanup`);
      }
    } else if (raw.stage === "window-session") {
      if (raw.skipEvidence.enumerationAttempted !== false) {
        throw new Error(
          `window-session SKIP must stop before TIS enumeration`,
        );
      }
      if (raw.skipEvidence.activation !== null) {
        throw new Error(
          `window-session SKIP must not claim activation evidence`,
        );
      }
      if (!isRecord(raw.skipEvidence.cleanup)) {
        throw new Error(
          `window-session SKIP must record bridge, monitor, and policy cleanup`,
        );
      }
    } else if (raw.stage === "appkit-init") {
      if (raw.skipEvidence.enumerationAttempted !== false) {
        throw new Error(
          `appkit-init SKIP must stop before TIS enumeration`,
        );
      }
      const hasActivation = isRecord(raw.skipEvidence.activation);
      const hasCleanup = isRecord(raw.skipEvidence.cleanup);
      if (raw.skipEvidence.activation === null) {
        if (raw.skipEvidence.cleanup !== null) {
          throw new Error(
            `resource-free appkit-init SKIP must not claim cleanup`,
          );
        }
      } else if (!hasActivation) {
        throw new Error(
          `appkit-init SKIP activation evidence must be an object or null`,
        );
      } else if (!hasCleanup) {
        throw new Error(
          `appkit-init activation failure must record cleanup`,
        );
      }
    } else {
      if (
        !isRecord(raw.skipEvidence.activation) ||
        !isRecord(raw.skipEvidence.cleanup)
      ) {
        throw new Error(
          `${raw.stage} SKIP must record verified activation and cleanup evidence`,
        );
      }
    }
    return {
      schemaVersion: REPORT_SCHEMA_VERSION,
      kind: REPORT_KIND,
      platform: "macos",
      status: "skipped",
      evidenceBoundary: EVIDENCE_BOUNDARY,
      generatedAt,
      runId,
      stage: raw.stage,
      reason: raw.reason,
      observation: null,
      checksumAlgorithm: CHECKSUM_ALGORITHM,
      checksumScope: CHECKSUM_SCOPE,
      checksum: null,
      claims: { ...ALL_FALSE_CLAIMS },
      skipEvidence: raw.skipEvidence,
      failureEvidence: null,
    };
  }
  if (!KNOWN_FAILURE_STAGES.includes(raw.stage)) {
    throw new Error(`raw failed report stage must be a known failure stage`);
  }
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform: "macos",
    status: "failed",
    evidenceBoundary: EVIDENCE_BOUNDARY,
    generatedAt,
    runId,
    stage: raw.stage,
    reason: raw.reason,
    observation: null,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksumScope: CHECKSUM_SCOPE,
    checksum: null,
    claims: { ...ALL_FALSE_CLAIMS },
    skipEvidence: null,
    failureEvidence: raw.failureEvidence,
  };
}

export function buildNormalizedReport(raw, options = {}) {
  const runId = options.runId ?? "run-1";
  const generatedAt = options.generatedAt ?? new Date().toISOString();
  const report = normalizeRawReport(raw, { runId, generatedAt });
  if (report.status === "failed") {
    const checked = validateReportForRunner(
      report,
      `normalized report (${runId})`,
    );
    if (!checked.valid || !checked.failed) {
      throw new Error(
        `normalized failed report (${runId}) failed shape validation: ${checked.errors.join("; ")}`,
      );
    }
  } else {
    validateReportObject(report, `normalized report (${runId})`);
  }
  return report;
}

export function makeSyntheticSkipReport({
  runId = "run-1",
  generatedAt,
  stage,
  reasonDetail,
  enumerationMethod,
}) {
  const report = {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform: "macos",
    status: "skipped",
    evidenceBoundary: EVIDENCE_BOUNDARY,
    generatedAt: generatedAt ?? new Date().toISOString(),
    runId,
    stage,
    reason: `SKIP: ${reasonDetail}`,
    observation: null,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksumScope: CHECKSUM_SCOPE,
    checksum: null,
    claims: { ...ALL_FALSE_CLAIMS },
    skipEvidence: emptySkipEvidence(reasonDetail, enumerationMethod),
    failureEvidence: null,
  };
  validateReportObject(report, `synthetic SKIP report (${runId})`);
  return report;
}

export function makeSyntheticFailedReport({
  runId = "run-1",
  generatedAt,
  stage,
  detail,
  cleanup = null,
}) {
  const report = {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform: "macos",
    status: "failed",
    evidenceBoundary: EVIDENCE_BOUNDARY,
    generatedAt: generatedAt ?? new Date().toISOString(),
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
  };
  const checked = validateReportForRunner(
    report,
    `synthetic failed report (${runId})`,
  );
  if (!checked.valid || !checked.failed) {
    throw new Error(
      `synthetic failed report (${runId}) failed shape validation: ${checked.errors.join("; ")}`,
    );
  }
  return report;
}

function buildHarness(repoRoot, outDir, spawn, timeout) {
  const buildScript = path.join(repoRoot, BUILD_ROUTE);
  const run = runSpawn(spawn, "bash", [buildScript, outDir], {
    cwd: repoRoot,
    encoding: "utf8",
    timeout,
    maxBuffer: 16 * 1024 * 1024,
    env: { ...process.env, MOUI_PDFIUM_DISABLE_PREBUILD_PDFIUM: "1" },
  });
  const buildStatusPath = path.join(outDir, "build-status.json");
  let buildStatus = null;
  if (fs.existsSync(buildStatusPath)) {
    try {
      buildStatus = JSON.parse(fs.readFileSync(buildStatusPath, "utf8"));
    } catch {
      buildStatus = null;
    }
  }
  return { run, buildStatus };
}

function executeRawProbe({ repoRoot, outDir, binary, spawn, timeout, runId }) {
  const rawPath = path.join(outDir, `raw-report-${runId}.json`);
  const stdoutPath = path.join(outDir, `raw-probe-${runId}.stdout.log`);
  const stderrPath = path.join(outDir, `raw-probe-${runId}.stderr.log`);
  const run = runSpawn(spawn, binary, ["--report", rawPath], {
    cwd: repoRoot,
    encoding: "utf8",
    timeout,
    maxBuffer: 16 * 1024 * 1024,
    env: { ...process.env, MOUI_PDFIUM_DISABLE_PREBUILD_PDFIUM: "1" },
  });
  fs.writeFileSync(stdoutPath, String(run.stdout ?? ""));
  fs.writeFileSync(stderrPath, String(run.stderr ?? ""));
  const outcome = {
    rawPath,
    stdoutPath,
    stderrPath,
    status: run.status,
    signal: run.signal,
    timedOut: Boolean(run.timedOut),
    error: spawnErrorText(run),
  };
  if (outcome.timedOut || outcome.error) {
    outcome.failure = {
      stage: "execution",
      detail: `macOS external IME probe execution timed out or failed to launch (${outcome.error || "timeout"})`,
    };
    return outcome;
  }
  if (!fs.existsSync(rawPath)) {
    outcome.failure = {
      stage: "output",
      detail: `macOS external IME probe exited ${run.status} without writing ${rawPath}`,
    };
    return outcome;
  }
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(rawPath, "utf8"));
  } catch (error) {
    outcome.failure = {
      stage: "output",
      detail: `macOS external IME probe report is not valid JSON: ${error.message}`,
    };
    return outcome;
  }
  outcome.raw = raw;
  if (raw.status === "failed" && run.status !== 1) {
    outcome.failure = {
      stage: "execution",
      detail: `macOS external IME probe reported failed but exited ${run.status}`,
    };
  } else if (raw.status !== "failed" && run.status !== 0) {
    outcome.failure = {
      stage: "execution",
      detail: `macOS external IME probe reported ${raw.status} but exited ${run.status}`,
    };
  }
  return outcome;
}

export function runMacosExternalImeProbe(options = {}) {
  const repoRoot = options.repoRoot ?? defaultRepoRoot;
  const outDir =
    options.outDir ?? path.join(repoRoot, DEFAULT_OUT_RELATIVE);
  const spawn = options.spawnSync ?? nodeSpawnSync;
  const timeout = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const hostPlatform = options.hostPlatform ?? process.platform;
  const runs = options.runs ?? 1;
  const build = options.build !== false;
  const generatedAt =
    options.generatedAt ?? new Date().toISOString();

  if (hostPlatform !== "darwin") {
    const report = makeSyntheticSkipReport({
      runId: "run-1",
      generatedAt,
      stage: "platform",
      reasonDetail: PLATFORM_SKIP_REASON_DETAIL,
      enumerationMethod:
        "not attempted: macOS host prerequisite unavailable",
    });
    const reportPath = path.join(outDir, "report.json");
    writeJson(reportPath, report);
    return {
      status: "skipped",
      reports: [report],
      report,
      reportPath,
      outDir,
      pair: null,
      route: ROUTE,
    };
  }

  if (build) {
    buildHarness(repoRoot, outDir, spawn, BUILD_TIMEOUT_MS);
  }
  const binary = options.binary ?? path.join(repoRoot, BINARY_RELATIVE);
  if (!fs.existsSync(binary)) {
    const report = makeSyntheticSkipReport({
      runId: "run-1",
      generatedAt,
      stage: "tooling",
      reasonDetail: EXECUTION_SKIP_REASON_DETAIL,
      enumerationMethod:
        "not attempted: macOS probe binary prerequisite unavailable",
    });
    const reportPath = path.join(outDir, "report.json");
    writeJson(reportPath, report);
    return {
      status: "skipped",
      reports: [report],
      report,
      reportPath,
      outDir,
      pair: null,
      route: ROUTE,
    };
  }

  const reports = [];
  const reportPaths = [];
  for (let index = 1; index <= runs; index += 1) {
    const runDir = runs > 1 ? path.join(outDir, `run-${index}`) : outDir;
    fs.mkdirSync(runDir, { recursive: true });
    const outcome = executeRawProbe({
      repoRoot,
      outDir: runDir,
      binary,
      spawn,
      timeout,
      runId: `run-${index}`,
    });
    if (outcome.failure) {
      const report = makeSyntheticFailedReport({
        runId: `run-${index}`,
        generatedAt,
        stage: outcome.failure.stage,
        detail: outcome.failure.detail,
      });
      const reportPath = path.join(runDir, "report.json");
      writeJson(reportPath, report);
      return {
        status: "failed",
        reports: [report],
        report,
        reportPath,
        outDir,
        pair: null,
        route: ROUTE,
      };
    }
    let normalized;
    try {
      normalized = buildNormalizedReport(outcome.raw, {
        runId: `run-${index}`,
        generatedAt,
      });
    } catch (error) {
      const report = makeSyntheticFailedReport({
        runId: `run-${index}`,
        generatedAt,
        stage: "validation",
        detail: `raw macOS external IME probe report failed strict validation: ${error.message}`,
      });
      const reportPath = path.join(runDir, "report.json");
      writeJson(reportPath, report);
      return {
        status: "failed",
        reports: [report],
        report,
        reportPath,
        outDir,
        pair: null,
        route: ROUTE,
      };
    }
    const reportPath = path.join(runDir, "report.json");
    writeJson(reportPath, normalized);
    reports.push(normalized);
    reportPaths.push(reportPath);
  }

  const report = reports[0];
  const reportPath = reportPaths[0];
  if (reports.length === 1) {
    return {
      status: report.status,
      reports,
      report,
      reportPath,
      outDir,
      pair: null,
      route: ROUTE,
    };
  }
  const pair = validateReportPair(reports[0], reports[1], "macos-external-ime-probe");
  const summary = {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform: "macos",
    evidenceBoundary: EVIDENCE_BOUNDARY,
    status: pair.valid ? pair.status : "failed",
    repeatStable: pair.repeatStable,
    observationsIdentical: pair.observationsIdentical,
    checksumsEqual: pair.checksumsEqual,
    skipEvidenceIdentical: pair.skipEvidenceIdentical,
    stageIdentical: pair.stageIdentical,
    reasonIdentical: pair.reasonIdentical,
    checksum: report.checksum,
    reports: reportPaths,
    errors: pair.errors,
    route: ROUTE,
  };
  writeJson(path.join(outDir, "summary.json"), summary);
  return {
    status: summary.status,
    reports,
    report,
    reportPath,
    outDir,
    pair,
    summary,
    route: ROUTE,
  };
}

function parseArgs(argv) {
  const parsed = {
    out: path.join(defaultRepoRoot, DEFAULT_OUT_RELATIVE),
    runs: 1,
    binary: null,
    timeoutMs: DEFAULT_TIMEOUT_MS,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--out") {
      parsed.out = argv[++index];
    } else if (arg === "--runs") {
      parsed.runs = Number(argv[++index]);
    } else if (arg === "--binary") {
      parsed.binary = argv[++index];
    } else if (arg === "--timeout-ms") {
      parsed.timeoutMs = Number(argv[++index]);
    } else if (arg === "--no-build") {
      parsed.build = false;
    } else {
      console.error(`unknown argument: ${arg}`);
      process.exit(2);
    }
  }
  if (!Number.isInteger(parsed.runs) || parsed.runs < 1 || parsed.runs > 2) {
    console.error("--runs must be 1 or 2");
    process.exit(2);
  }
  return parsed;
}

function main() {
  const parsed = parseArgs(process.argv.slice(2));
  const result = runMacosExternalImeProbe({
    outDir: path.isAbsolute(parsed.out)
      ? parsed.out
      : path.join(defaultRepoRoot, parsed.out),
    runs: parsed.runs,
    binary: parsed.binary
      ? path.isAbsolute(parsed.binary)
        ? parsed.binary
        : path.join(defaultRepoRoot, parsed.binary)
      : undefined,
    timeoutMs: parsed.timeoutMs,
    build: parsed.build !== false,
  });
  console.log(
    `macOS external IME probe: ${result.status} (${result.reportPath})`,
  );
  if (result.pair) {
    console.log(`repeatStable: ${result.pair.repeatStable}`);
    console.log(`checksum: ${result.report.checksum ?? "null"}`);
  }
  if (result.status === "failed") {
    process.exit(1);
  }
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
const modulePath = fileURLToPath(import.meta.url);
if (invokedPath === modulePath) {
  main();
}
