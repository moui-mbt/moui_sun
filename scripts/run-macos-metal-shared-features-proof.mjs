#!/usr/bin/env node

// Run the macOS Metal shared non-stroke feature smoke twice as fresh
// invocations, persist both logs, and derive a fail-closed report. A host
// without Metal reports skipped and exits 0; malformed or failed observations
// write an honest failed report and exit 1.
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  SMOKE_COMMAND,
  deriveProofReport,
  exitCodeForReport,
  validateProofReport,
} from "./lib/macos-metal-shared-features-proof.mjs";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const defaultRepoRoot = resolve(scriptDir, "..");

export const DEFAULT_TIMEOUT_MS = 120_000;
export const DEFAULT_OUT_DIR = "artifacts/macos-metal-shared-features";

export function executeSmokeRun({
  command = [...SMOKE_COMMAND],
  cwd = defaultRepoRoot,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  env = process.env,
} = {}) {
  return new Promise(resolveExecution => {
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let spawnError = null;
    let settled = false;
    let exited = false;
    const child = spawn(command[0], command.slice(1), {
      cwd,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", chunk => {
      stdout += chunk;
    });
    child.stderr.on("data", chunk => {
      stderr += chunk;
    });

    let killTimer = null;
    const finish = (exitCode, signal) => {
      if (settled) {
        return;
      }
      settled = true;
      exited = true;
      clearTimeout(timeoutTimer);
      if (killTimer !== null) {
        clearTimeout(killTimer);
      }
      const output = stdout + stderr;
      if (spawnError !== null) {
        resolveExecution({
          exitCode: null,
          signal: null,
          timedOut,
          output: output + (output.length > 0 ? "\n" : "") +
            `spawn error: ${spawnError}`,
          spawnError,
        });
        return;
      }
      resolveExecution({
        exitCode,
        signal,
        timedOut,
        output,
        spawnError: null,
      });
    };

    const timeoutTimer = setTimeout(() => {
      timedOut = true;
      if (!exited) {
        child.kill("SIGTERM");
        killTimer = setTimeout(() => {
          if (!exited) {
            child.kill("SIGKILL");
          }
        }, 1_000);
      }
    }, timeoutMs);

    child.on("error", error => {
      spawnError = error?.message ?? String(error);
      finish(null, null);
    });
    child.on("close", (exitCode, signal) => finish(exitCode, signal));
  });
}

function failureReportFromValidation(report, error) {
  return {
    ...report,
    status: "failed",
    boundary: null,
    unsupportedCommands: null,
    freshRunIdentical: null,
    skipReason: null,
    features: null,
    mechanism: null,
    errors: [...report.errors, `report validation failed: ${error}`],
  };
}

export async function runMetalSharedFeaturesProof({
  cwd = defaultRepoRoot,
  outDir = DEFAULT_OUT_DIR,
  command = [...SMOKE_COMMAND],
  timeoutMs = DEFAULT_TIMEOUT_MS,
  execute = executeSmokeRun,
} = {}) {
  const absoluteOutDir = resolve(cwd, outDir);
  const logDir = join(absoluteOutDir, "logs");
  mkdirSync(logDir, { recursive: true });
  const logPaths = [
    join(logDir, "run-1.log"),
    join(logDir, "run-2.log"),
  ];
  const relativeLogPaths = [
    join(outDir, "logs", "run-1.log"),
    join(outDir, "logs", "run-2.log"),
  ];

  const observations = [];
  for (let index = 0; index < 2; index += 1) {
    const observation = await execute({ command, cwd, timeoutMs });
    const output = typeof observation?.output === "string"
      ? observation.output
      : "";
    writeFileSync(logPaths[index], output);
    observations.push({
      ...observation,
      output,
      logPath: relativeLogPaths[index],
    });
  }

  let report = deriveProofReport(observations[0], observations[1]);
  const validationError = validateProofReport(report);
  if (validationError !== null) {
    report = failureReportFromValidation(report, validationError);
  }
  const reportPath = join(absoluteOutDir, "report.json");
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

  const finalValidationError = validateProofReport(report);
  if (finalValidationError !== null) {
    throw new Error(
      `failed to write a valid fail-closed report: ${finalValidationError}`,
    );
  }
  return {
    report,
    reportPath,
    logPaths,
    exitCode: exitCodeForReport(report),
  };
}

function parseArguments(argv) {
  const options = {
    cwd: defaultRepoRoot,
    outDir: DEFAULT_OUT_DIR,
    timeoutMs: DEFAULT_TIMEOUT_MS,
    validateReportPath: null,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--out-dir") {
      options.outDir = argv[index + 1];
      index += 1;
    } else if (arg === "--cwd") {
      options.cwd = resolve(argv[index + 1]);
      index += 1;
    } else if (arg === "--timeout-ms") {
      options.timeoutMs = Number(argv[index + 1]);
      index += 1;
    } else if (arg === "--validate-report") {
      options.validateReportPath = argv[index + 1];
      index += 1;
    } else {
      throw new Error(`unknown argument ${arg}`);
    }
  }
  if (
    !Number.isSafeInteger(options.timeoutMs) ||
    options.timeoutMs <= 0
  ) {
    throw new Error("--timeout-ms must be a positive integer");
  }
  return options;
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseArguments(argv);
  if (options.validateReportPath !== null) {
    const reportPath = resolve(options.cwd, options.validateReportPath);
    const report = JSON.parse(readFileSync(reportPath, "utf8"));
    const error = validateProofReport(report);
    if (error) {
      process.stderr.write(`report validation failed: ${error}\n`);
      return 1;
    }
    process.stdout.write(
      `MoUI Metal shared-features report: status=${report.status} boundary=${report.boundary ?? "null"}\n`,
    );
    return exitCodeForReport(report);
  }

  const result = await runMetalSharedFeaturesProof(options);
  process.stdout.write(
    `MoUI Metal shared-features proof: status=${result.report.status} boundary=${result.report.boundary ?? "null"} report=${result.reportPath}\n`,
  );
  if (result.report.status === "failed") {
    for (const error of result.report.errors) {
      process.stderr.write(`${error}\n`);
    }
  }
  return result.exitCode;
}

const invokedPath = process.argv[1]
  ? pathToFileURL(resolve(process.argv[1])).href
  : null;
const entryPath = pathToFileURL(resolve(fileURLToPath(import.meta.url))).href;
if (invokedPath === entryPath) {
  main().then(code => {
    process.exitCode = code;
  }).catch(error => {
    process.stderr.write(`${error?.stack ?? String(error)}\n`);
    process.exitCode = 1;
  });
}
