#!/usr/bin/env node

// Validate two independent in-simulator Sun UIKit UITextInput IME reports.
// Only an identical repeat-valid pair may be finalized into ios-ime.json.
// The summary records the bounded observed facts and hashes so CI and parity
// evidence can cite exact run identity without promoting outside the boundary.
import {
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";

import { validateIosImeReport } from "./validate-report.mjs";

const sha256 = bytes =>
  createHash("sha256").update(bytes).digest("hex");

function canonicalValue(value) {
  if (Array.isArray(value)) {
    return value.map(canonicalValue);
  }
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map(key => [key, canonicalValue(value[key])]),
    );
  }
  return value;
}

function canonicalBytes(report) {
  return Buffer.from(
    JSON.stringify(canonicalValue(report)),
    "utf8",
  );
}

function optionError(errors, message) {
  errors.push(message);
}

function readRun(runPath, label, errors) {
  try {
    if (!existsSync(runPath) || !statSync(runPath).isFile()) {
      optionError(errors, `${label} is not a regular report file: ${runPath}`);
      return null;
    }
    const bytes = readFileSync(runPath);
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const report = JSON.parse(text);
    return { bytes, report, text };
  } catch (error) {
    optionError(errors, `${label} cannot be read as JSON: ${error.message}`);
    return null;
  }
}

function sameFile(firstPath, secondPath) {
  try {
    const first = statSync(firstPath);
    const second = statSync(secondPath);
    return first.dev === second.dev && first.ino === second.ino;
  } catch {
    return false;
  }
}

function validatePairPaths(firstPath, secondPath, errors) {
  const resolvedFirst = resolve(firstPath);
  const resolvedSecond = resolve(secondPath);
  if (
    resolvedFirst === resolvedSecond ||
    sameFile(resolvedFirst, resolvedSecond)
  ) {
    optionError(
      errors,
      "run1 and run2 must be two distinct simulator-run report files; duplicate runs are rejected",
    );
    return false;
  }
  return true;
}

function summaryRecord(runPath, run) {
  return {
    file: basename(runPath),
    bytes: run.bytes.length,
    sha256: sha256(run.bytes),
    canonicalSha256: sha256(canonicalBytes(run.report)),
  };
}

export function runEvidencePair({
  run1Path,
  run2Path,
  outPath,
  summaryPath,
}) {
  const errors = [];
  for (const [label, value] of [
    ["run1Path", run1Path],
    ["run2Path", run2Path],
    ["outPath", outPath],
    ["summaryPath", summaryPath],
  ]) {
    if (typeof value !== "string" || value.trim().length === 0) {
      optionError(errors, `${label} must be a non-empty path`);
    }
  }
  if (errors.length > 0) {
    return { errors, summary: null, status: "failed" };
  }

  const resolvedRun1 = resolve(run1Path);
  const resolvedRun2 = resolve(run2Path);
  const resolvedOut = resolve(outPath);
  const resolvedSummary = resolve(summaryPath);
  if (resolvedOut === resolvedRun1 || resolvedOut === resolvedRun2) {
    optionError(
      errors,
      "the finalized report output must not overwrite a raw simulator run report",
    );
  }
  if (resolvedSummary === resolvedRun1 || resolvedSummary === resolvedRun2) {
    optionError(
      errors,
      "the summary output must not overwrite a raw simulator run report",
    );
  }
  const distinctRuns = validatePairPaths(
    resolvedRun1,
    resolvedRun2,
    errors,
  );
  if (!distinctRuns || errors.length > 0) {
    return { errors, summary: null, status: "failed" };
  }

  const first = readRun(resolvedRun1, "run1", errors);
  const second = readRun(resolvedRun2, "run2", errors);
  if (first === null || second === null) {
    return { errors, summary: null, status: "failed" };
  }

  const firstValidation = validateIosImeReport(first.report, first.text);
  const secondValidation = validateIosImeReport(second.report, second.text);
  for (const error of firstValidation.errors) {
    errors.push(`run1: ${error}`);
  }
  for (const error of secondValidation.errors) {
    errors.push(`run2: ${error}`);
  }
  if (firstValidation.status !== secondValidation.status) {
    errors.push(
      `run statuses differ: run1=${firstValidation.status ?? "missing"} run2=${secondValidation.status ?? "missing"}; mixed passed/skipped evidence is rejected`,
    );
  }
  if (
    first.report.status === "passed" &&
    second.report.status === "passed"
  ) {
    if (first.report.repeatDigest !== second.report.repeatDigest) {
      errors.push(
        `repeatDigest differs between simulator runs: ${first.report.repeatDigest} vs ${second.report.repeatDigest}`,
      );
    }
    if (
      first.report.observationChecksum !==
      second.report.observationChecksum
    ) {
      errors.push(
        "observationChecksum differs between simulator runs",
      );
    }
  }
  if (
    first.report.status === "skipped" &&
    second.report.status === "skipped"
  ) {
    if (first.report.reason !== second.report.reason) {
      errors.push(
        "honest skip reasons differ between simulator runs",
      );
    }
  }
  if (!first.bytes.equals(second.bytes)) {
    errors.push(
      "raw simulator IME report bytes differ between run1 and run2; repeat identity requires identical evidence",
    );
  }
  const canonicalFirst = canonicalBytes(first.report);
  const canonicalSecond = canonicalBytes(second.report);
  if (!canonicalFirst.equals(canonicalSecond)) {
    errors.push(
      "canonical simulator IME report bytes differ between run1 and run2",
    );
  }

  if (errors.length > 0) {
    return { errors, summary: null, status: "failed" };
  }

  const report = first.report;
  const summary = {
    schemaVersion: 1,
    kind: "moui-sun-ios-ime-evidence-summary",
    status: report.status,
    reason: report.reason,
    evidenceBoundary: report.evidenceBoundary,
    observationChecksum: report.observationChecksum ?? null,
    repeatDigest: report.repeatDigest ?? null,
    runtime:
      report.status === "passed"
        ? structuredClone(report.observation.runtime)
        : null,
    cleanup:
      report.status === "passed"
        ? structuredClone(report.observation.cleanup)
        : null,
    lifecycle:
      report.status === "passed"
        ? structuredClone(report.observation.lifecycle)
        : null,
    composition:
      report.status === "passed"
        ? structuredClone(report.observation.composition)
        : null,
    anchor:
      report.status === "passed"
        ? structuredClone(report.observation.anchor)
        : null,
    runs: [
      summaryRecord(resolvedRun1, first),
      summaryRecord(resolvedRun2, second),
    ],
    finalized: {
      file: basename(resolvedOut),
      bytes: first.bytes.length,
      sha256: sha256(first.bytes),
      canonicalSha256: sha256(canonicalFirst),
    },
    rawBytesIdentical: true,
    canonicalIdentical: true,
  };

  try {
    mkdirSync(dirname(resolvedOut), { recursive: true });
    mkdirSync(dirname(resolvedSummary), { recursive: true });
    writeFileSync(resolvedOut, first.bytes);
    writeFileSync(
      resolvedSummary,
      `${JSON.stringify(summary, null, 2)}\n`,
    );
  } catch (error) {
    return {
      errors: [`cannot write finalized evidence: ${error.message}`],
      summary: null,
      status: "failed",
    };
  }
  return {
    errors: [],
    summary,
    status: "success",
  };
}

export function parseArgs(argv) {
  const args = {
    run1Path: null,
    run2Path: null,
    outPath: null,
    summaryPath: null,
  };
  const flags = new Map([
    ["--run1", "run1Path"],
    ["--run2", "run2Path"],
    ["--out", "outPath"],
    ["--summary", "summaryPath"],
  ]);
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    const key = flags.get(flag);
    if (!key) {
      throw new Error(`unrecognized argument: ${flag}`);
    }
    if (args[key] !== null) {
      throw new Error(`${flag} may be supplied only once`);
    }
    if (argv[index + 1] === undefined) {
      throw new Error(`${flag} requires a path`);
    }
    args[key] = argv[index + 1];
    index += 1;
  }
  for (const key of Object.keys(args)) {
    if (args[key] === null) {
      throw new Error(
        `usage: run-simulator-evidence.mjs --run1 <json> --run2 <json> --out <final.json> --summary <summary.json>; missing ${key}`,
      );
    }
  }
  return args;
}

export function runCli(argv = process.argv.slice(2)) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  const result = runEvidencePair(args);
  if (result.status !== "success") {
    for (const error of result.errors) console.error(`invalid: ${error}`);
    return 1;
  }
  const report = result.summary;
  if (report.status === "passed") {
    console.log(
      `iOS IME two-run evidence finalized: status=passed boundary=${report.evidenceBoundary} observationChecksum=${report.observationChecksum} repeatDigest=${report.repeatDigest} rawBytesIdentical=${report.rawBytesIdentical} canonicalIdentical=${report.canonicalIdentical}`,
    );
  } else {
    console.log(
      `iOS IME two-run evidence finalized: status=skipped boundary=${report.evidenceBoundary} reason=${report.reason}`,
    );
  }
  return 0;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  process.exitCode = runCli();
}

