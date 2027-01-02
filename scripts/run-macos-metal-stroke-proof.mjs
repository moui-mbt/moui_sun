#!/usr/bin/env node

// Run the macOS hosted-runner Metal offscreen stroke smoke twice and record
// honest evidence. Missing Metal devices are a bounded SKIP; malformed lines,
// draw failures, probe mismatches, repeat instability, or fresh-run drift fail
// closed and never become a pass. Observed checksums are recorded only, never
// compared against another driver's tessellation checksums.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  gpuSmokeScopeClaims,
  validateSmokeClaims,
} from "./lib/gpu-smoke-features.mjs";

const defaultRepoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const u64Max = (1n << 64n) - 1n;

export const passBoundary = Object.freeze(
  "macos-hosted-runner-metal-offscreen-stroke-proof-not-physical-hardware-not-physical-desktop-L3",
);
export const skipBoundary = Object.freeze(
  "macos-metal-offscreen-stroke-proof-not-run-on-host",
);
export const skipReasonText = Object.freeze(
  "MoUI Metal shared-stroke proof skipped: no Metal device",
);
export const command = Object.freeze([
  "moon",
  "run",
  "tests/macos_metal_stroke_smoke",
  "--target",
  "native",
]);
export const commandText = Object.freeze(command.join(" "));
export const strokeFeatureIds = Object.freeze([
  "stroke_rect",
  "stroke_rounded_rect",
  "stroke_rounded_rect_brush_solid",
  "stroke_rounded_rect_brush_linear",
  "stroke_rounded_rect_brush_radial",
]);
export const allowedBoundaries = new Set([passBoundary, skipBoundary]);
export const reportPath = "artifacts/macos-metal-strokes/report.json";

export const reportKeys = Object.freeze([
  "schemaVersion",
  "kind",
  "evidenceBoundary",
  "status",
  "command",
  "exitCode",
  "signal",
  "timedOut",
  "runs",
  "skipReason",
  "failureReason",
  "proof",
  "features",
  "checksums",
  "logPaths",
  "claims",
]);

const runKeys = Object.freeze([
  "run",
  "exitCode",
  "signal",
  "timedOut",
  "status",
  "skipReason",
  "failureReason",
  "featureLines",
  "features",
  "checksums",
  "logPath",
]);

const featureKeys = Object.freeze([
  "id",
  "status",
  "nonClearPixelCount",
  "fnv1a64",
  "repeatFnv1a64",
  "repeatStable",
  "pixelsIdentical",
  "probeCount",
]);

const checksumKeys = Object.freeze(["id", "fnv1a64", "repeatFnv1a64"]);
const proofKeys = Object.freeze([
  "featureCount",
  "probeCount",
  "repeatBytesIdentical",
  "repeatChecksumsEqual",
  "freshRunsIdentical",
]);

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function exactKeys(object, keys, label) {
  const actualKeys = Object.keys(object);
  for (const key of keys) {
    if (!actualKeys.includes(key)) {
      return `${label} is missing ${key}`;
    }
  }
  for (const key of actualKeys) {
    if (!keys.includes(key)) {
      return `${label} has unexpected field ${key}`;
    }
  }
  return null;
}

function parseCanonicalU64(value) {
  if (typeof value !== "string" || !/^(0|[1-9]\d*)$/.test(value)) {
    return null;
  }
  let parsed;
  try {
    parsed = BigInt(value);
  } catch {
    return null;
  }
  if (parsed < 0n || parsed > u64Max) {
    return null;
  }
  return parsed;
}

function parseCanonicalPositiveInt(value) {
  if (
    typeof value !== "string" ||
    !/^(0|[1-9]\d*)$/.test(value) ||
    value === "0"
  ) {
    return null;
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    return null;
  }
  return parsed;
}

function parseCanonicalInt(value) {
  if (typeof value !== "string" || !/^(0|[1-9]\d*)$/.test(value)) {
    return null;
  }
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function featureLineFor(feature) {
  return (
    `MoUI Metal stroke: id=${feature.id} status=${feature.status} ` +
    `non_clear=${feature.nonClearPixelCount} fnv1a64_a=${feature.fnv1a64} ` +
    `fnv1a64_b=${feature.repeatFnv1a64} ` +
    `repeat_identical=${feature.pixelsIdentical ? "true" : "false"} ` +
    `probe_count=${feature.probeCount}`
  );
}

export function parseStrokeFeatureLines(output) {
  const prefix = "MoUI Metal stroke: ";
  const passedPattern =
    /^id=([a-z0-9_]+) status=passed non_clear=([0-9]+) fnv1a64_a=([0-9]+) fnv1a64_b=([0-9]+) repeat_identical=(true|false) probe_count=([0-9]+)$/;
  const features = [];
  const lines = [];
  const errors = [];
  const seen = new Set();
  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith(prefix)) {
      continue;
    }
    const body = line.slice(prefix.length);
    const match = body.match(passedPattern);
    if (!match) {
      errors.push(`malformed Metal stroke feature line: ${line}`);
      continue;
    }
    const id = match[1];
    if (seen.has(id)) {
      errors.push(`duplicate Metal stroke feature id ${id}`);
      continue;
    }
    seen.add(id);
    features.push({
      id,
      status: "passed",
      nonClearPixelCount: parseCanonicalPositiveInt(match[2]),
      fnv1a64: match[3],
      repeatFnv1a64: match[4],
      repeatStable: match[5] === "true",
      pixelsIdentical: match[5] === "true",
      probeCount: parseCanonicalInt(match[6]),
    });
    lines.push(line);
  }
  return { features, lines, errors };
}

function validateFeatureEntry(feature) {
  if (!isObject(feature)) {
    return "Metal stroke feature entry is not an object";
  }
  const keyError = exactKeys(
    feature,
    featureKeys,
    `Metal stroke feature ${feature.id ?? "<unknown>"}`,
  );
  if (keyError) {
    return keyError;
  }
  if (
    typeof feature.id !== "string" ||
    !/^[a-z0-9_]+$/.test(feature.id) ||
    feature.id.length === 0
  ) {
    return "Metal stroke feature id is malformed";
  }
  if (feature.status !== "passed") {
    return `Metal stroke feature ${feature.id} status must be passed`;
  }
  if (
    !Number.isInteger(feature.nonClearPixelCount) ||
    feature.nonClearPixelCount <= 0
  ) {
    return `Metal stroke feature ${feature.id} non_clear pixel count must be a positive integer`;
  }
  if (feature.probeCount !== 4) {
    return `Metal stroke feature ${feature.id} probe_count must be 4`;
  }
  const first = parseCanonicalU64(feature.fnv1a64);
  const repeat = parseCanonicalU64(feature.repeatFnv1a64);
  if (first === null || repeat === null) {
    return `Metal stroke feature ${feature.id} checksum is not a valid UInt64 decimal string`;
  }
  if (first !== repeat) {
    return `Metal stroke feature ${feature.id} checksum mismatch: ${feature.fnv1a64} != ${feature.repeatFnv1a64}`;
  }
  if (feature.repeatStable !== true) {
    return `Metal stroke feature ${feature.id} repeat checksum was not stable`;
  }
  if (feature.pixelsIdentical !== true) {
    return `Metal stroke feature ${feature.id} repeat pixels were not byte-identical`;
  }
  return null;
}

export function validateFeatureEntries(features) {
  if (!Array.isArray(features)) {
    return "Metal stroke features must be an array";
  }
  const seen = new Set();
  for (const feature of features) {
    const error = validateFeatureEntry(feature);
    if (error) {
      return error;
    }
    if (seen.has(feature.id)) {
      return `Metal stroke report contains duplicate feature id ${feature.id}`;
    }
    seen.add(feature.id);
  }
  return null;
}

export function validateFeatureSet(features) {
  const entriesError = validateFeatureEntries(features);
  if (entriesError) {
    return entriesError;
  }
  if (features.length !== strokeFeatureIds.length) {
    return `Metal stroke report must contain five features, got ${features.length}`;
  }
  const actual = new Set(features.map(feature => feature.id));
  for (const id of strokeFeatureIds) {
    if (!actual.has(id)) {
      return `Metal stroke report is missing feature ${id}`;
    }
  }
  for (const id of actual) {
    if (!strokeFeatureIds.includes(id)) {
      return `Metal stroke report contains unexpected feature ${id}`;
    }
  }
  return null;
}

function checksumsFromFeatures(features) {
  return features.map(feature => ({
    id: feature.id,
    fnv1a64: feature.fnv1a64,
    repeatFnv1a64: feature.repeatFnv1a64,
  }));
}

function validateChecksumEntries(checksums, features) {
  if (!Array.isArray(checksums)) {
    return "Metal stroke checksums must be an array";
  }
  if (checksums.length !== strokeFeatureIds.length) {
    return `Metal stroke report must contain five checksums, got ${checksums.length}`;
  }
  const byId = new Map(features.map(feature => [feature.id, feature]));
  const seen = new Set();
  for (const entry of checksums) {
    if (!isObject(entry)) {
      return "Metal stroke checksum entry is not an object";
    }
    const keyError = exactKeys(
      entry,
      checksumKeys,
      `Metal stroke checksum ${entry.id ?? "<unknown>"}`,
    );
    if (keyError) {
      return keyError;
    }
    if (
      typeof entry.id !== "string" ||
      !strokeFeatureIds.includes(entry.id)
    ) {
      return `Metal stroke checksum id ${JSON.stringify(entry.id)} is unexpected`;
    }
    if (seen.has(entry.id)) {
      return `Metal stroke report contains duplicate checksum id ${entry.id}`;
    }
    seen.add(entry.id);
    const first = parseCanonicalU64(entry.fnv1a64);
    const repeat = parseCanonicalU64(entry.repeatFnv1a64);
    if (first === null || repeat === null) {
      return `Metal stroke checksum ${entry.id} is not a valid UInt64 decimal string`;
    }
    if (first !== repeat) {
      return `Metal stroke checksum ${entry.id} mismatch: ${entry.fnv1a64} != ${entry.repeatFnv1a64}`;
    }
    const feature = byId.get(entry.id);
    if (!feature) {
      return `Metal stroke checksum ${entry.id} has no matching feature`;
    }
    if (
      entry.fnv1a64 !== feature.fnv1a64 ||
      entry.repeatFnv1a64 !== feature.repeatFnv1a64
    ) {
      return `Metal stroke checksum ${entry.id} contradicts its feature line`;
    }
  }
  for (const id of strokeFeatureIds) {
    if (!seen.has(id)) {
      return `Metal stroke checksum report is missing id ${id}`;
    }
  }
  return null;
}

function validateRunFeatureLines(lines, features) {
  if (!Array.isArray(lines) || lines.length !== features.length) {
    return "Metal stroke feature lines must match the feature entries";
  }
  for (let index = 0; index < features.length; index += 1) {
    if (typeof lines[index] !== "string") {
      return `Metal stroke feature line ${index} is malformed`;
    }
    if (lines[index] !== featureLineFor(features[index])) {
      return `Metal stroke feature line ${index} contradicts its feature entry`;
    }
  }
  return null;
}

function validateProof(proof) {
  if (!isObject(proof)) {
    return "Metal stroke proof is missing";
  }
  const keyError = exactKeys(proof, proofKeys, "Metal stroke proof");
  if (keyError) {
    return keyError;
  }
  if (proof.featureCount !== 5) {
    return "Metal stroke proof featureCount must be 5";
  }
  if (proof.probeCount !== 4) {
    return "Metal stroke proof probeCount must be 4";
  }
  for (const key of [
    "repeatBytesIdentical",
    "repeatChecksumsEqual",
    "freshRunsIdentical",
  ]) {
    if (proof[key] !== true) {
      return `Metal stroke proof ${key} must be true`;
    }
  }
  return null;
}

export function validateFreshRuns(first, second) {
  if (!isObject(first) || !isObject(second)) {
    return "fresh Metal stroke runs are missing";
  }
  if (first.status !== "passed" || second.status !== "passed") {
    return "fresh-run Metal stroke feature comparison requires two passed runs";
  }
  if (
    !Array.isArray(first.featureLines) ||
    !Array.isArray(second.featureLines) ||
    first.featureLines.length !== 5 ||
    second.featureLines.length !== 5
  ) {
    return "fresh-run Metal stroke feature lines must contain five lines";
  }
  for (let index = 0; index < 5; index += 1) {
    if (first.featureLines[index] !== second.featureLines[index]) {
      return `fresh-run Metal stroke feature lines differ at index ${index}`;
    }
  }
  if (JSON.stringify(first.features) !== JSON.stringify(second.features)) {
    return "fresh-run Metal stroke feature payloads differ";
  }
  if (JSON.stringify(first.checksums) !== JSON.stringify(second.checksums)) {
    return "fresh-run Metal stroke checksum payloads differ";
  }
  return null;
}

function validateRun(reportRun, expectedRunNumber, options) {
  if (!isObject(reportRun)) {
    return `Metal stroke run ${expectedRunNumber} is missing`;
  }
  const keyError = exactKeys(
    reportRun,
    runKeys,
    `Metal stroke run ${expectedRunNumber}`,
  );
  if (keyError) {
    return keyError;
  }
  if (reportRun.run !== expectedRunNumber) {
    return `Metal stroke run must be numbered ${expectedRunNumber}`;
  }
  if (!nonEmptyString(reportRun.logPath)) {
    return `Metal stroke run ${expectedRunNumber} logPath is missing`;
  }
  if (
    options.requireLogs !== false &&
    !existsSync(resolve(options.root, reportRun.logPath))
  ) {
    return `Metal stroke run ${expectedRunNumber} logPath must reference an existing log file`;
  }
  if (
    reportRun.exitCode !== null &&
    !Number.isInteger(reportRun.exitCode)
  ) {
    return `Metal stroke run ${expectedRunNumber} exitCode must be an integer or null`;
  }
  if (reportRun.signal !== null && typeof reportRun.signal !== "string") {
    return `Metal stroke run ${expectedRunNumber} signal must be a string or null`;
  }
  if (typeof reportRun.timedOut !== "boolean") {
    return `Metal stroke run ${expectedRunNumber} timedOut must be boolean`;
  }
  if (
    reportRun.skipReason !== null &&
    typeof reportRun.skipReason !== "string"
  ) {
    return `Metal stroke run ${expectedRunNumber} skipReason must be string or null`;
  }
  if (
    reportRun.failureReason !== null &&
    typeof reportRun.failureReason !== "string"
  ) {
    return `Metal stroke run ${expectedRunNumber} failureReason must be string or null`;
  }
  if (!["passed", "skipped", "failed"].includes(reportRun.status)) {
    return `Metal stroke run ${expectedRunNumber} status must be passed, skipped, or failed`;
  }

  if (reportRun.status === "passed") {
    if (
      reportRun.exitCode !== 0 ||
      reportRun.timedOut ||
      reportRun.signal !== null
    ) {
      return `Metal stroke run ${expectedRunNumber} claimed passed with a non-zero exit, timeout, signal, or failure`;
    }
    if (reportRun.skipReason !== null || reportRun.failureReason !== null) {
      return `Metal stroke run ${expectedRunNumber} passed run cannot carry skip or failure reasons`;
    }
    const featureError = validateFeatureSet(reportRun.features);
    if (featureError) {
      return featureError;
    }
    const checksumError = validateChecksumEntries(
      reportRun.checksums,
      reportRun.features,
    );
    if (checksumError) {
      return checksumError;
    }
    const linesError = validateRunFeatureLines(
      reportRun.featureLines,
      reportRun.features,
    );
    if (linesError) {
      return linesError;
    }
    return null;
  }

  if (reportRun.status === "skipped") {
    if (
      reportRun.exitCode !== 0 ||
      reportRun.timedOut ||
      reportRun.signal !== null
    ) {
      return `Metal stroke run ${expectedRunNumber} claimed skipped with a non-zero exit, timeout, signal, or failure`;
    }
    if (reportRun.skipReason !== skipReasonText) {
      return `Metal stroke run ${expectedRunNumber} skipped report must carry the explicit SKIP reason ${JSON.stringify(skipReasonText)}`;
    }
    if (
      reportRun.failureReason !== null ||
      reportRun.features !== null ||
      reportRun.checksums !== null ||
      reportRun.featureLines !== null
    ) {
      return `Metal stroke run ${expectedRunNumber} skipped report must not carry failure or proof fields`;
    }
    return null;
  }

  if (!nonEmptyString(reportRun.failureReason)) {
    return `Metal stroke run ${expectedRunNumber} failed report must include a non-empty failureReason`;
  }
  if (
    reportRun.skipReason !== null ||
    reportRun.features !== null ||
    reportRun.checksums !== null ||
    reportRun.featureLines !== null
  ) {
    return `Metal stroke run ${expectedRunNumber} failed report must not carry skip or proof fields`;
  }
  return null;
}

export function validateReport(report, options = {}) {
  const validationOptions = {
    root: resolve(options.root ?? defaultRepoRoot),
    requireLogs: options.requireLogs !== false,
  };
  if (!isObject(report)) {
    return "report is not a JSON object";
  }
  const keyError = exactKeys(report, reportKeys, "Metal stroke report");
  if (keyError) {
    return keyError;
  }
  if (report.schemaVersion !== 1) {
    return "schemaVersion must be 1";
  }
  if (report.kind !== "moui-sun-macos-metal-stroke-proof") {
    return "kind must be moui-sun-macos-metal-stroke-proof";
  }
  if (!allowedBoundaries.has(report.evidenceBoundary)) {
    return `evidenceBoundary must be one of ${[...allowedBoundaries].join(", ")}`;
  }
  if (report.command !== commandText) {
    return `command must be ${JSON.stringify(commandText)}`;
  }
  if (!["passed", "skipped", "failed"].includes(report.status)) {
    return "status must be passed, skipped, or failed";
  }
  if (!Number.isInteger(report.exitCode)) {
    return "exitCode must be an integer";
  }
  if (report.signal !== null && typeof report.signal !== "string") {
    return "signal must be a string or null";
  }
  if (typeof report.timedOut !== "boolean") {
    return "timedOut must be boolean";
  }
  if (
    report.skipReason !== null &&
    typeof report.skipReason !== "string"
  ) {
    return "skipReason must be string or null";
  }
  if (
    report.failureReason !== null &&
    typeof report.failureReason !== "string"
  ) {
    return "failureReason must be string or null";
  }
  const claimError = validateSmokeClaims(report);
  if (claimError) {
    return claimError;
  }

  if (!Array.isArray(report.runs) || report.runs.length !== 2) {
    return "runs must contain exactly two fresh smoke runs";
  }
  const firstRunError = validateRun(report.runs[0], 1, validationOptions);
  if (firstRunError) {
    return firstRunError;
  }
  const secondRunError = validateRun(report.runs[1], 2, validationOptions);
  if (secondRunError) {
    return secondRunError;
  }
  if (
    !Array.isArray(report.logPaths) ||
    report.logPaths.length !== 2 ||
    report.logPaths[0] !== report.runs[0].logPath ||
    report.logPaths[1] !== report.runs[1].logPath
  ) {
    return "logPaths must exactly list both fresh-run log files";
  }
  const firstRun = report.runs[0];
  const secondRun = report.runs[1];
  if (report.timedOut !== (firstRun.timedOut || secondRun.timedOut)) {
    return "timedOut must reflect the fresh smoke runs";
  }
  const firstSignal = firstRun.signal ?? secondRun.signal ?? null;
  if (report.signal !== firstSignal) {
    return "signal must reflect the fresh smoke runs";
  }

  if (report.status === "passed") {
    if (
      report.exitCode !== 0 ||
      report.timedOut ||
      report.signal !== null
    ) {
      return "passed report must have exitCode 0, timedOut false, and signal null";
    }
    if (report.skipReason !== null || report.failureReason !== null) {
      return "passed report cannot carry skip or failure reasons";
    }
    if (report.evidenceBoundary !== passBoundary) {
      return `passed report must use evidenceBoundary ${passBoundary}`;
    }
    if (firstRun.status !== "passed" || secondRun.status !== "passed") {
      return "passed report requires both fresh runs to pass";
    }
    if (report.proof === null || report.features === null || report.checksums === null) {
      return "passed report must include proof, features, and checksums";
    }
    const proofError = validateProof(report.proof);
    if (proofError) {
      return proofError;
    }
    const featureError = validateFeatureSet(report.features);
    if (featureError) {
      return featureError;
    }
    const checksumError = validateChecksumEntries(
      report.checksums,
      report.features,
    );
    if (checksumError) {
      return checksumError;
    }
    const freshError = validateFreshRuns(firstRun, secondRun);
    if (freshError) {
      return freshError;
    }
    if (
      JSON.stringify(report.features) !== JSON.stringify(firstRun.features) ||
      JSON.stringify(report.checksums) !== JSON.stringify(firstRun.checksums)
    ) {
      return "passed report feature and checksum fields must match the fresh runs";
    }
    return null;
  }

  if (report.status === "skipped") {
    if (
      report.exitCode !== 0 ||
      report.timedOut ||
      report.signal !== null
    ) {
      return "skipped report must have exitCode 0, timedOut false, and signal null";
    }
    if (report.skipReason !== skipReasonText) {
      return `skipped report must carry the explicit SKIP reason ${JSON.stringify(skipReasonText)}`;
    }
    if (report.failureReason !== null) {
      return "skipped report must not carry a failure reason";
    }
    if (report.evidenceBoundary !== skipBoundary) {
      return `skipped report must use evidenceBoundary ${skipBoundary}`;
    }
    if (firstRun.status !== "skipped" || secondRun.status !== "skipped") {
      return "skipped report requires both fresh runs to carry the explicit SKIP";
    }
    if (
      report.proof !== null ||
      report.features !== null ||
      report.checksums !== null
    ) {
      return "skipped report must keep proof, feature, and checksum fields null";
    }
    return null;
  }

  if (report.exitCode === 0) {
    return "failed report must exit non-zero";
  }
  if (!nonEmptyString(report.failureReason)) {
    return "failed report must include a non-empty failureReason";
  }
  if (report.skipReason !== null) {
    return "failed report must not carry a skipReason field value";
  }
  if (
    report.proof !== null ||
    report.features !== null ||
    report.checksums !== null
  ) {
    return "failed report must keep proof, feature, and checksum fields null";
  }
  if (
    firstRun.status === "passed" &&
    secondRun.status === "passed" &&
    validateFreshRuns(firstRun, secondRun) === null
  ) {
    return "failed report cannot contain two identically passed fresh runs";
  }
  if (firstRun.status === "skipped" && secondRun.status === "skipped") {
    return "failed report cannot contain only honest skipped runs";
  }
  return null;
}

function processFailureDetail(result, timedOut) {
  if (timedOut) {
    return "Metal stroke smoke timed out";
  }
  if (result.error) {
    return result.error.message ?? String(result.error.code ?? "process error");
  }
  if (typeof result.status === "number") {
    return `Metal stroke smoke exited with ${result.status}`;
  }
  if (typeof result.signal === "string") {
    return `Metal stroke smoke terminated by signal ${result.signal}`;
  }
  return "Metal stroke smoke process failed without an exit code";
}

function classifyRun(runNumber, result, logPath) {
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  const lines = output.split(/\r?\n/).map(line => line.trim());
  const skipLines = lines.filter(line => line.startsWith("SKIP:"));
  const skipReasons = skipLines.map(line => line.slice(5).trim());
  const failLines = lines.filter(line => line.startsWith("FAIL:"));
  const failReasons = failLines.map(line => line.slice(5).trim());
  const passMarkers = lines.filter(
    line => line === "MoUI Metal shared-stroke proof passed",
  );
  const parsed = parseStrokeFeatureLines(output);
  const timedOut = result.error?.code === "ETIMEDOUT";
  const processFailed = Boolean(result.error) || result.status !== 0;
  const exitCode = Number.isInteger(result.status) ? result.status : null;
  const signal = typeof result.signal === "string" ? result.signal : null;
  const observedProofActivity =
    passMarkers.length > 0 ||
    failLines.length > 0 ||
    lines.some(line => line.startsWith("MoUI Metal stroke:"));

  let status = "failed";
  let skipReason = null;
  let failureReason = null;
  let featureLines = null;
  let features = null;
  let checksums = null;

  if (processFailed || failReasons.length > 0) {
    const reasons = [];
    if (processFailed) {
      reasons.push(processFailureDetail(result, timedOut));
    }
    for (const reason of failReasons) {
      reasons.push(reason || "FAIL marker without a reason");
    }
    status = "failed";
    failureReason = reasons.join("; ");
  } else if (skipLines.length > 0) {
    const reasons = [];
    if (skipLines.length !== 1) {
      reasons.push("Metal stroke smoke printed multiple SKIP markers");
    }
    if (skipReasons[0] !== skipReasonText) {
      reasons.push(`Metal stroke smoke SKIP reason must be ${JSON.stringify(skipReasonText)}`);
    }
    if (
      passMarkers.length > 0 ||
      failLines.length > 0 ||
      parsed.lines.length > 0 ||
      parsed.errors.length > 0
    ) {
      reasons.push("Metal stroke smoke printed SKIP alongside pass, failure, or feature lines");
    }
    if (reasons.length > 0) {
      status = "failed";
      failureReason = reasons.join("; ");
    } else {
      status = "skipped";
      skipReason = skipReasonText;
    }
  } else if (
    passMarkers.length > 0 ||
    parsed.lines.length > 0 ||
    parsed.errors.length > 0
  ) {
    const reasons = [];
    if (passMarkers.length === 0) {
      reasons.push("Metal stroke proof pass marker was missing");
    } else if (passMarkers.length !== 1) {
      reasons.push("Metal stroke smoke printed duplicate pass markers");
    }
    reasons.push(...parsed.errors);
    const featureError = validateFeatureSet(parsed.features);
    if (featureError) {
      reasons.push(featureError);
    } else {
      const runChecksums = checksumsFromFeatures(parsed.features);
      const checksumError = validateChecksumEntries(
        runChecksums,
        parsed.features,
      );
      if (checksumError) {
        reasons.push(checksumError);
      }
      const linesError = validateRunFeatureLines(
        parsed.lines,
        parsed.features,
      );
      if (linesError) {
        reasons.push(linesError);
      }
      if (reasons.length === 0) {
        status = "passed";
        featureLines = parsed.lines;
        features = parsed.features;
        checksums = runChecksums;
      }
    }
    if (status === "failed") {
      failureReason = reasons.join("; ");
    }
  } else {
    status = "failed";
    failureReason = "Metal stroke smoke produced neither SKIP nor proof lines";
  }

  return {
    observedProofActivity,
    report: {
      run: runNumber,
      exitCode,
      signal,
      timedOut,
      status,
      skipReason,
      failureReason,
      featureLines,
      features,
      checksums,
      logPath,
    },
  };
}

function reportRelativePath(root, filePath) {
  const relativePath = relative(root, filePath);
  if (
    relativePath.length > 0 &&
    !relativePath.startsWith("..") &&
    !isAbsolute(relativePath)
  ) {
    return relativePath.replaceAll("\\", "/");
  }
  return filePath;
}

function fallbackFailedReport(reason, logPaths) {
  const failedRun = (runNumber, logPath) => ({
    run: runNumber,
    exitCode: null,
    signal: null,
    timedOut: false,
    status: "failed",
    skipReason: null,
    failureReason: reason,
    featureLines: null,
    features: null,
    checksums: null,
    logPath,
  });
  return {
    schemaVersion: 1,
    kind: "moui-sun-macos-metal-stroke-proof",
    evidenceBoundary: skipBoundary,
    status: "failed",
    command: commandText,
    exitCode: 1,
    signal: null,
    timedOut: false,
    runs: [
      failedRun(1, logPaths[0]),
      failedRun(2, logPaths[1]),
    ],
    skipReason: null,
    failureReason: reason,
    proof: null,
    features: null,
    checksums: null,
    logPaths: [...logPaths],
    claims: { ...gpuSmokeScopeClaims },
  };
}

function aggregateRuns(internals) {
  const runs = internals.map(entry => entry.report);
  const observedProofActivity = internals.some(
    entry => entry.observedProofActivity,
  );
  const timedOut = runs.some(run => run.timedOut);
  const signal = runs.find(run => typeof run.signal === "string")?.signal ?? null;
  const logPaths = runs.map(run => run.logPath);

  if (
    runs.every(run => run.status === "passed") &&
    validateFreshRuns(runs[0], runs[1]) === null
  ) {
    return {
      schemaVersion: 1,
      kind: "moui-sun-macos-metal-stroke-proof",
      evidenceBoundary: passBoundary,
      status: "passed",
      command: commandText,
      exitCode: 0,
      signal: null,
      timedOut: false,
      runs,
      skipReason: null,
      failureReason: null,
      proof: {
        featureCount: 5,
        probeCount: 4,
        repeatBytesIdentical: true,
        repeatChecksumsEqual: true,
        freshRunsIdentical: true,
      },
      features: runs[0].features,
      checksums: runs[0].checksums,
      logPaths,
      claims: { ...gpuSmokeScopeClaims },
    };
  }

  let failureReason = null;
  if (runs.every(run => run.status === "passed")) {
    failureReason = validateFreshRuns(runs[0], runs[1]) ?? "fresh-run Metal stroke proof differs";
  } else if (runs.every(run => run.status === "skipped")) {
    return {
      schemaVersion: 1,
      kind: "moui-sun-macos-metal-stroke-proof",
      evidenceBoundary: skipBoundary,
      status: "skipped",
      command: commandText,
      exitCode: 0,
      signal: null,
      timedOut: false,
      runs,
      skipReason: skipReasonText,
      failureReason: null,
      proof: null,
      features: null,
      checksums: null,
      logPaths,
      claims: { ...gpuSmokeScopeClaims },
    };
  } else {
    const details = [];
    for (const [index, run] of runs.entries()) {
      if (run.status === "failed") {
        details.push(`run ${index + 1}: ${run.failureReason}`);
      } else if (run.status === "skipped") {
        details.push(`run ${index + 1}: skipped (${run.skipReason})`);
      } else {
        details.push(`run ${index + 1}: passed`);
      }
    }
    failureReason = `fresh-run Metal stroke proof runs disagreed: ${details.join("; ")}`;
  }

  return {
    schemaVersion: 1,
    kind: "moui-sun-macos-metal-stroke-proof",
    evidenceBoundary: observedProofActivity ? passBoundary : skipBoundary,
    status: "failed",
    command: commandText,
    exitCode: 1,
    signal,
    timedOut,
    runs,
    skipReason: null,
    failureReason,
    proof: null,
    features: null,
    checksums: null,
    logPaths,
    claims: { ...gpuSmokeScopeClaims },
  };
}

export function runProof(options = {}) {
  const repoRoot = resolve(options.repoRoot ?? defaultRepoRoot);
  const outDir = resolve(
    options.outDir ?? join(repoRoot, "artifacts/macos-metal-strokes"),
  );
  const env = options.env ?? process.env;
  const spawnImpl = options.spawn ?? spawnSync;
  const stdio = options.stdio ?? process;
  mkdirSync(outDir, { recursive: true });
  const logPaths = [join(outDir, "run1.log"), join(outDir, "run2.log")];
  const internals = [];
  for (let index = 0; index < 2; index += 1) {
    const result = spawnImpl(command[0], command.slice(1), {
      cwd: repoRoot,
      encoding: "utf8",
      timeout: 180_000,
      maxBuffer: 32 * 1024 * 1024,
      env: {
        ...env,
        MOUI_PDFIUM_DISABLE_PREBUILD_PDFIUM: "1",
      },
    });
    const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
    writeFileSync(logPaths[index], output);
    stdio.stdout.write(output);
    internals.push(
      classifyRun(
        index + 1,
        result,
        reportRelativePath(repoRoot, logPaths[index]),
      ),
    );
  }

  let report = aggregateRuns(internals);
  const absoluteReportPath = resolve(repoRoot, reportPath);
  writeFileSync(absoluteReportPath, `${JSON.stringify(report, null, 2)}\n`);
  const serialized = JSON.parse(readFileSync(absoluteReportPath, "utf8"));
  const validationError = validateReport(serialized, { root: repoRoot });
  let exitCode = report.status === "failed" ? 1 : 0;

  if (validationError) {
    const reason = `Metal stroke proof report validation failed: ${validationError}`;
    report = fallbackFailedReport(reason, serialized.logPaths);
    writeFileSync(absoluteReportPath, `${JSON.stringify(report, null, 2)}\n`);
    const fallbackSerialized = JSON.parse(
      readFileSync(absoluteReportPath, "utf8"),
    );
    const fallbackError = validateReport(fallbackSerialized, {
      root: repoRoot,
    });
    stdio.stderr.write(
      `Metal stroke proof: malformed report (${validationError})\n`,
    );
    exitCode = 1;
    if (fallbackError) {
      stdio.stderr.write(
        `Metal stroke proof: failed report fallback was invalid (${fallbackError})\n`,
      );
    }
    return {
      exitCode,
      report: fallbackSerialized,
      reportPath: absoluteReportPath,
    };
  }

  if (serialized.status === "passed") {
    stdio.stdout.write(
      `MoUI Metal stroke proof: passed boundary=${serialized.evidenceBoundary} runs=2 features=${serialized.features.length}\n`,
    );
  } else if (serialized.status === "skipped") {
    stdio.stdout.write(`SKIP: ${serialized.skipReason}\n`);
  } else {
    stdio.stderr.write(
      `Metal stroke proof: failed (${serialized.failureReason})\n`,
    );
  }
  stdio.stdout.write(`Metal stroke proof report: ${absoluteReportPath}\n`);
  return {
    exitCode,
    report: serialized,
    reportPath: absoluteReportPath,
  };
}

export {
  validateFeatureEntry,
  validateProof,
  validateRunFeatureLines,
  validateChecksumEntries,
};

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runProof().exitCode);
}
