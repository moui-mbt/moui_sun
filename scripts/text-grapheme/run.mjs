#!/usr/bin/env node

import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  REPORT_KIND,
  SCHEMA_VERSION,
  SOURCE_IDENTITY,
  parseCanonicalOutput,
} from "./contract.mjs";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const DEFAULT_OUT_DIR = "artifacts/text-grapheme-conformance";
const EXECUTABLE = "tests/text_grapheme";
const TARGET = "native";
const EXECUTION_COMMAND = `moon run ${EXECUTABLE} --target ${TARGET}`;

const EVIDENCE_BOUNDARY =
  "Unicode 16.0.0 UAX #29 grapheme boundary conformance against the official GraphemeBreakTest.txt 16.0.0 file only; text remains partial.";

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function asBuffer(value) {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value);
  if (typeof value === "string") return Buffer.from(value, "utf8");
  return Buffer.alloc(0);
}

export function defaultExecute() {
  return spawnSync(
    "moon",
    ["run", EXECUTABLE, "--target", TARGET],
    {
      cwd: REPO_ROOT,
      encoding: null,
      maxBuffer: 16 * 1024 * 1024,
    },
  );
}

function captureRun(execute) {
  try {
    const result = execute();
    const exitCode =
      typeof result.exitCode === "number"
        ? result.exitCode
        : typeof result.status === "number"
          ? result.status
          : null;
    return {
      exitCode,
      signal: typeof result.signal === "string" ? result.signal : "",
      error: result.error ? String(result.error.message ?? result.error) : "",
      stdout: asBuffer(result.stdout),
      stderr: asBuffer(result.stderr),
    };
  } catch (error) {
    return {
      exitCode: null,
      signal: "",
      error: String(error.message ?? error),
      stdout: Buffer.alloc(0),
      stderr: Buffer.alloc(0),
    };
  }
}

function runFact(run) {
  return {
    exitCode: run.exitCode,
    signal: run.signal,
    error: run.error,
    stdoutBytes: run.stdout.length,
    stdoutSha256: sha256(run.stdout),
    stderrBytes: run.stderr.length,
    stderrSha256: sha256(run.stderr),
  };
}

export function runConformance(options = {}) {
  const outDir = options.outDir ?? DEFAULT_OUT_DIR;
  const outputDirectory = resolve(REPO_ROOT, outDir);
  const execute = options.execute ?? defaultExecute;
  const errors = [];
  const captured = [];
  const parsed = [];

  mkdirSync(outputDirectory, { recursive: true });

  for (let index = 0; index < 2; index += 1) {
    const run = captureRun(execute);
    captured.push(run);
    const runDirectory = resolve(outputDirectory, `run${index + 1}`);
    mkdirSync(runDirectory, { recursive: true });
    writeFileSync(resolve(runDirectory, "stdout.log"), run.stdout);
    writeFileSync(resolve(runDirectory, "stderr.log"), run.stderr);

    if (run.error.length > 0) {
      errors.push(`run ${index + 1} execution error: ${run.error}`);
    }
    if (run.exitCode === null) {
      errors.push(`run ${index + 1} did not report an exit code`);
    } else if (run.exitCode !== 0) {
      errors.push(`run ${index + 1} exited with code ${run.exitCode}`);
    }

    const result = parseCanonicalOutput(run.stdout.toString("utf8"));
    parsed.push(result);
    if (!result.ok) {
      for (const error of result.errors) {
        errors.push(`run ${index + 1}: ${error}`);
      }
    }
  }

  const byteIdentical =
    captured[0].stdout.length === captured[1].stdout.length &&
    captured[0].stdout.equals(captured[1].stdout);
  if (!byteIdentical) {
    errors.push("run 1 and run 2 canonical stdout are not byte-identical");
  }

  const completedPassingRuns = captured.filter(
    (run, index) =>
      run.exitCode === 0 &&
      run.error.length === 0 &&
      parsed[index].ok,
  ).length;
  if (completedPassingRuns !== 2) {
    errors.push(
      `completed passing runs must be 2, observed ${completedPassingRuns}`,
    );
  }

  const passed = errors.length === 0;
  const summary = passed ? parsed[0].summary : null;
  const report = {
    schemaVersion: SCHEMA_VERSION,
    kind: REPORT_KIND,
    status: passed ? "passed" : "failed",
    reason: passed ? "" : errors.join("; "),
    sourceIdentity: SOURCE_IDENTITY,
    executable: EXECUTABLE,
    target: TARGET,
    command: EXECUTION_COMMAND,
    repeat: {
      attemptedRuns: 2,
      completedPassingRuns,
      byteIdentical,
      stdoutSha256: byteIdentical ? sha256(captured[0].stdout) : null,
    },
    caseCount: summary ? summary.caseCount : null,
    passed: summary ? summary.passed : null,
    failed: summary ? summary.failed : null,
    checksumAlgorithm: summary ? summary.checksumAlgorithm : null,
    checksumHex: summary ? summary.checksumHex : null,
    unicodeSources: summary ? summary.unicodeSources : [],
    runs: captured.map(runFact),
    logs: [
      "run1/stdout.log",
      "run1/stderr.log",
      "run2/stdout.log",
      "run2/stderr.log",
    ],
    evidenceBoundary: EVIDENCE_BOUNDARY,
  };

  writeFileSync(
    resolve(outputDirectory, "report.json"),
    `${JSON.stringify(report, null, 2)}\n`,
    "utf8",
  );
  return report;
}

export function parseRunArgs(argv) {
  let outDir = DEFAULT_OUT_DIR;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--out") {
      if (!argv[index + 1]) {
        throw new Error("--out requires a directory");
      }
      outDir = argv[index + 1];
      index += 1;
    } else if (argument === "--help" || argument === "-h") {
      return { help: true, outDir };
    } else {
      throw new Error(`unknown argument: ${argument}`);
    }
  }
  return { help: false, outDir };
}

function main(argv) {
  let parsed;
  try {
    parsed = parseRunArgs(argv);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.stderr.write(
      "usage: node scripts/text-grapheme/run.mjs [--out artifacts/text-grapheme-conformance]\n",
    );
    return 2;
  }
  if (parsed.help) {
    process.stdout.write(
      "usage: node scripts/text-grapheme/run.mjs [--out artifacts/text-grapheme-conformance]\n",
    );
    return 0;
  }

  const report = runConformance({ outDir: parsed.outDir });
  if (report.status === "passed") {
    process.stdout.write(
      `text grapheme conformance passed: cases=${report.caseCount} checksum=${report.checksumHex} stdoutSha256=${report.repeat.stdoutSha256}\n`,
    );
    return 0;
  }
  process.stderr.write(`text grapheme conformance failed: ${report.reason}\n`);
  return 1;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exitCode = main(process.argv.slice(2));
}
