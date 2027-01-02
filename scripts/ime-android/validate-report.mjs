#!/usr/bin/env node
// Fail-closed validator for the bounded Android InputConnection IME report.
// A pass requires two independent repeat-identical emulator runs. A skip is
// accepted only with an explicit bounded reason, null observation/checksum,
// all-false claims, and no fabricated runtime facts.

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import {
  AGGREGATE_KEYS,
  AGGREGATE_KIND,
  ALL_FALSE_CLAIMS,
  CHECKSUM_ALGORITHM,
  CHECKSUM_SCOPE,
  CLEANUP_KEYS,
  EMPTY_SKIP_CLEANUP,
  EXACT_OBSERVATION_FIELDS,
  KNOWN_SKIP_STAGES,
  OBSERVATION_KEYS,
  PASSED_BOUNDARY,
  PASSED_CLEANUP,
  PASSED_CLAIMS,
  PASSED_STAGE,
  PLATFORM,
  REPORT_SCHEMA_VERSION,
  REQUIRED_RUNS,
  REQUIRED_STRING_OBSERVATION_FIELDS,
  RUN_KEYS,
  RUN_KIND,
  SKIPPED_BOUNDARY,
  STATE_PREFIXES,
  canonicalJson,
  fnv1a64,
  repeatIdentityFor,
} from "./report-schema.mjs";

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function sameKeys(object, expectedKeys) {
  if (!isPlainObject(object)) {
    return false;
  }
  const actual = Object.keys(object).sort();
  const expected = [...expectedKeys].sort();
  return (
    actual.length === expected.length &&
    actual.every((key, index) => key === expected[index])
  );
}

function validateCleanup(cleanup, passed, errors, label = "cleanup") {
  if (!sameKeys(cleanup, CLEANUP_KEYS)) {
    errors.push(`${label} must contain exactly the bounded cleanup fields`);
    return;
  }
  for (const key of [
    "adapterCreated",
    "adapterDisposed",
    "bridgeAttached",
    "bridgeDetached",
  ]) {
    if (typeof cleanup[key] !== "boolean") {
      errors.push(`${label}.${key} must be a boolean`);
    }
  }
  for (const key of ["callbackErrors", "cleanupErrors", "retainedHandles"]) {
    if (!Number.isInteger(cleanup[key]) || cleanup[key] < 0) {
      errors.push(`${label}.${key} must be a non-negative integer`);
    }
  }
  if (cleanup.retainedHandles !== 0) {
    errors.push(`${label}.retainedHandles must be zero`);
  }
  if (cleanup.callbackErrors !== 0) {
    errors.push(`${label}.callbackErrors must be zero`);
  }
  if (cleanup.cleanupErrors !== 0) {
    errors.push(`${label}.cleanupErrors must be zero`);
  }
  if (cleanup.adapterDisposed && !cleanup.adapterCreated) {
    errors.push(`${label}.adapterDisposed cannot be true without adapterCreated`);
  }
  if (cleanup.adapterCreated && !cleanup.adapterDisposed) {
    errors.push(`${label}.adapterCreated requires adapterDisposed=true`);
  }
  if (cleanup.bridgeAttached !== cleanup.bridgeDetached) {
    errors.push(`${label}.bridgeAttached and bridgeDetached must be consistent`);
  }
  if (passed && canonicalJson(cleanup) !== canonicalJson(PASSED_CLEANUP)) {
    errors.push(`${label} must match the passed zero-retained cleanup contract`);
  }
}

function validateClaims(claims, passed, errors) {
  if (!sameKeys(claims, Object.keys(PASSED_CLAIMS))) {
    errors.push("claims must contain exactly the bounded claim keys");
    return;
  }
  const expected = passed ? PASSED_CLAIMS : ALL_FALSE_CLAIMS;
  if (canonicalJson(claims) !== canonicalJson(expected)) {
    errors.push(
      passed
        ? "passed run claims do not match the declared pass boundary"
        : "skipped/failed run claims must all be false",
    );
  }
}

function checkInteger(observation, key, predicate, description, errors) {
  const value = observation[key];
  if (!Number.isInteger(value) || !predicate(value)) {
    errors.push(`${key} must be ${description}, got ${String(value)}`);
  }
}

function checkState(observation, state, errors) {
  const fields = {
    [`${state.prefix}Text`]: state.text,
    [`${state.prefix}ComposingStart`]: state.composingStart,
    [`${state.prefix}ComposingEnd`]: state.composingEnd,
    [`${state.prefix}SelectionStart`]: state.selectionStart,
    [`${state.prefix}SelectionEnd`]: state.selectionEnd,
  };
  for (const [key, expected] of Object.entries(fields)) {
    if (observation[key] !== expected) {
      errors.push(
        `${key} is ${String(observation[key])}, expected ${String(expected)}`,
      );
    }
  }
}

function validateObservation(observation, errors) {
  if (!isPlainObject(observation)) {
    errors.push("passed run observation must be a non-null JSON object");
    return;
  }
  if (!sameKeys(observation, OBSERVATION_KEYS)) {
    errors.push(
      "passed run observation must contain exactly the bounded observation fields",
    );
  }
  checkInteger(
    observation,
    "androidApi",
    (value) => value >= 28,
    "an Android API level of at least 28",
    errors,
  );
  for (const key of REQUIRED_STRING_OBSERVATION_FIELDS) {
    if (
      typeof observation[key] !== "string" ||
      observation[key].trim().length === 0
    ) {
      errors.push(`${key} must be a non-empty string`);
    }
  }
  const probeReason = observation.bridgeProbeReason;
  if (
    typeof probeReason !== "string" ||
    probeReason.trim().length === 0 ||
    !probeReason.includes("bridge allocation only") ||
    !probeReason.includes("no composition or system IME observed")
  ) {
    errors.push(
      "bridgeProbeReason must record class/JNI probe and allocation only, without composition or system IME observation",
    );
  }
  const frameworkClass = observation.frameworkInputConnectionClassName;
  if (
    typeof frameworkClass !== "string" ||
    !frameworkClass.includes("InputConnection")
  ) {
    errors.push(
      "frameworkInputConnectionClassName must identify an Android InputConnection class",
    );
  }
  for (const [key, expected] of Object.entries(EXACT_OBSERVATION_FIELDS)) {
    if (observation[key] !== expected) {
      errors.push(
        `${key} is ${String(observation[key])}, expected ${String(expected)}`,
      );
    }
  }
  checkInteger(
    observation,
    "cursorCapsModeRequested",
    (value) => value >= 0,
    "a non-negative integer",
    errors,
  );
  checkInteger(
    observation,
    "cursorCapsModeResult",
    (value) => value >= 0,
    "a non-negative integer",
    errors,
  );
  for (const state of STATE_PREFIXES) {
    checkState(observation, state, errors);
  }
}

function validateBaseRun(report, errors) {
  if (!isPlainObject(report)) {
    errors.push("the run report is not a JSON object");
    return false;
  }
  if (!sameKeys(report, RUN_KEYS)) {
    errors.push("the run report must contain exactly the bounded run keys");
  }
  if (report.schemaVersion !== REPORT_SCHEMA_VERSION) {
    errors.push(`run schemaVersion must be ${REPORT_SCHEMA_VERSION}`);
  }
  if (report.kind !== RUN_KIND) {
    errors.push(`run kind must be ${RUN_KIND}`);
  }
  if (report.platform !== PLATFORM) {
    errors.push(`run platform must be ${PLATFORM}`);
  }
  if (
    typeof report.runId !== "string" ||
    report.runId.trim().length === 0 ||
    report.runId.length > 80
  ) {
    errors.push("runId must be a bounded non-empty string");
  }
  if (report.checksumAlgorithm !== CHECKSUM_ALGORITHM) {
    errors.push(`checksumAlgorithm must be ${CHECKSUM_ALGORITHM}`);
  }
  if (report.checksumScope !== CHECKSUM_SCOPE) {
    errors.push("checksumScope must match the declared observation scope");
  }
  return true;
}

export function validateRunReport(report) {
  const errors = [];
  if (!validateBaseRun(report, errors)) {
    return errors;
  }
  if (report.status === "passed") {
    if (report.evidenceBoundary !== PASSED_BOUNDARY) {
      errors.push("passed run evidenceBoundary is not the declared pass boundary");
    }
    if (report.stage !== PASSED_STAGE) {
      errors.push(`passed run stage must be ${PASSED_STAGE}`);
    }
    if (report.reason !== null) {
      errors.push("passed run reason must be null");
    }
    validateObservation(report.observation, errors);
    validateClaims(report.claims, true, errors);
    validateCleanup(report.cleanup, true, errors);
    const checksum =
      typeof report.checksum === "string" ? report.checksum : null;
    if (
      checksum === null ||
      !/^(0|[1-9]\d*)$/.test(checksum) ||
      BigInt(checksum) > 0xffffffffffffffffn
    ) {
      errors.push("passed run checksum must be an unsigned decimal FNV-1a64 value");
    } else if (isPlainObject(report.observation)) {
      const actual = fnv1a64(canonicalJson(report.observation));
      if (checksum !== actual) {
        errors.push(
          `passed run checksum is ${checksum}, expected ${actual} from canonical observation`,
        );
      }
    }
    if (
      typeof report.repeatIdentity !== "string" ||
      report.repeatIdentity !== repeatIdentityFor(String(report.checksum))
    ) {
      errors.push(
        "passed run repeatIdentity must equal the FNV-1a64 observation identity",
      );
    }
  } else if (report.status === "skipped") {
    if (report.evidenceBoundary !== SKIPPED_BOUNDARY) {
      errors.push("skipped run evidenceBoundary is not the honest skip boundary");
    }
    if (!KNOWN_SKIP_STAGES.includes(report.stage)) {
      errors.push(`skipped run stage ${String(report.stage)} is not bounded`);
    }
    if (
      typeof report.reason !== "string" ||
      report.reason.trim().length === 0 ||
      report.reason.length > 400
    ) {
      errors.push("skipped run reason must be a non-empty bounded string");
    }
    if (report.observation !== null) {
      errors.push("skipped run observation must be null");
    }
    if (report.checksum !== null || report.repeatIdentity !== null) {
      errors.push("skipped run checksum and repeatIdentity must be null");
    }
    validateClaims(report.claims, false, errors);
    validateCleanup(report.cleanup, false, errors);
  } else if (report.status === "failed") {
    if (
      typeof report.reason !== "string" ||
      report.reason.trim().length === 0 ||
      report.reason.length > 400
    ) {
      errors.push("failed run reason must be a non-empty bounded string");
    }
    validateClaims(report.claims, false, errors);
    validateCleanup(report.cleanup, false, errors);
  } else {
    errors.push(`run status ${String(report.status)} is invalid`);
  }
  return errors;
}

function validateSkipAggregateReport(report, errors) {
  if (report.evidenceBoundary !== SKIPPED_BOUNDARY) {
    errors.push("skipped aggregate evidenceBoundary is not the honest skip boundary");
  }
  if (!KNOWN_SKIP_STAGES.includes(report.stage)) {
    errors.push(`skipped aggregate stage ${String(report.stage)} is not bounded`);
  }
  if (
    typeof report.reason !== "string" ||
    report.reason.trim().length === 0 ||
    report.reason.length > 400
  ) {
    errors.push("skipped aggregate reason must be a non-empty bounded string");
  }
  if (
    report.observation !== null ||
    report.checksum !== null ||
    report.repeatIdentity !== null
  ) {
    errors.push(
      "skipped aggregate observation, checksum, and repeatIdentity must all be null",
    );
  }
  validateClaims(report.claims, false, errors);
  if (!Array.isArray(report.runs)) {
    errors.push("skipped aggregate runs must be an array");
    return;
  }
  if (!Array.isArray(report.runIds)) {
    errors.push("skipped aggregate runIds must be an array");
    return;
  }
  if (
    !["kvm", "tcg-software", "unknown"].includes(report.accelerationMode) &&
    report.accelerationMode !== null
  ) {
    errors.push("skipped aggregate accelerationMode is not bounded");
  }
  if (
    report.emulatorApi !== null &&
    (!Number.isInteger(report.emulatorApi) || report.emulatorApi < 28)
  ) {
    errors.push("skipped aggregate emulatorApi must be null or >= 28");
  }
  if (
    report.emulatorImage !== null &&
    (typeof report.emulatorImage !== "string" ||
      report.emulatorImage.trim().length === 0)
  ) {
    errors.push("skipped aggregate emulatorImage must be null or non-empty");
  }
  if (report.runs.length === 0) {
    if (report.runCount !== 0 || report.runIds.length !== 0) {
      errors.push("skipped aggregate without runs must record runCount=0");
    }
    validateCleanup(report.cleanup, false, errors, "aggregate cleanup");
    if (
      canonicalJson(report.cleanup) !== canonicalJson(EMPTY_SKIP_CLEANUP)
    ) {
      errors.push("runner-level skipped cleanup must record zero work and no bridge");
    }
    return;
  }
  if (report.runs.length !== REQUIRED_RUNS) {
    errors.push(
      `skipped aggregate must contain either zero runs or ${REQUIRED_RUNS} complete skipped runs`,
    );
    return;
  }
  if (
    report.runCount !== REQUIRED_RUNS ||
    report.runIds.length !== REQUIRED_RUNS
  ) {
    errors.push("skipped aggregate runCount and runIds must match two runs");
  }
  const ids = new Set();
  for (const run of report.runs) {
    errors.push(...validateRunReport(run));
    if (!run || run.status !== "skipped") {
      errors.push("every run in a skipped aggregate must be explicitly skipped");
      continue;
    }
    if (ids.has(run.runId)) {
      errors.push(`duplicate runId ${run.runId} in skipped aggregate`);
    }
    ids.add(run.runId);
  }
  if (
    report.runIds.length === REQUIRED_RUNS &&
    report.runIds[0] === report.runIds[1]
  ) {
    errors.push("skipped aggregate runIds must be independent and distinct");
  }
  if (
    report.runs.length === REQUIRED_RUNS &&
    report.runs.every((run) => run && typeof run.runId === "string") &&
    !report.runs.every((run, index) => run.runId === report.runIds[index])
  ) {
    errors.push("skipped aggregate runIds must match the embedded run order");
  }
  validateCleanup(report.cleanup, false, errors, "aggregate cleanup");
  if (isPlainObject(report.runs[0]?.cleanup)) {
    if (
      canonicalJson(report.cleanup) !== canonicalJson(report.runs[0].cleanup)
    ) {
      errors.push(
        "skipped aggregate cleanup must preserve the first run cleanup facts",
      );
    }
  }
}

export function validateAggregateReport(report) {
  const errors = [];
  if (!isPlainObject(report)) {
    return ["the aggregate report is not a JSON object"];
  }
  if (!sameKeys(report, AGGREGATE_KEYS)) {
    errors.push(
      "the aggregate report must contain exactly the bounded aggregate keys",
    );
  }
  if (report.schemaVersion !== REPORT_SCHEMA_VERSION) {
    errors.push(`aggregate schemaVersion must be ${REPORT_SCHEMA_VERSION}`);
  }
  if (report.kind !== AGGREGATE_KIND) {
    errors.push(`aggregate kind must be ${AGGREGATE_KIND}`);
  }
  if (report.platform !== PLATFORM) {
    errors.push(`aggregate platform must be ${PLATFORM}`);
  }
  if (report.requiredRunCount !== REQUIRED_RUNS) {
    errors.push(`aggregate requiredRunCount must be ${REQUIRED_RUNS}`);
  }
  if (report.checksumAlgorithm !== CHECKSUM_ALGORITHM) {
    errors.push(`aggregate checksumAlgorithm must be ${CHECKSUM_ALGORITHM}`);
  }
  if (report.checksumScope !== CHECKSUM_SCOPE) {
    errors.push("aggregate checksumScope must match the declared observation scope");
  }
  if (report.status === "skipped") {
    validateSkipAggregateReport(report, errors);
    return errors;
  }
  if (report.status !== "passed") {
    errors.push("aggregate status is not passed or skipped; failed runs are rejected");
    return errors;
  }
  if (report.evidenceBoundary !== PASSED_BOUNDARY) {
    errors.push("passed aggregate evidenceBoundary is not the declared pass boundary");
  }
  if (report.accelerationMode !== "tcg-software") {
    errors.push("passed aggregate requires accelerationMode=tcg-software");
  }
  if (!Number.isInteger(report.emulatorApi) || report.emulatorApi < 28) {
    errors.push("passed aggregate requires an observed emulatorApi >= 28");
  }
  if (
    typeof report.emulatorImage !== "string" ||
    report.emulatorImage.trim().length === 0
  ) {
    errors.push("passed aggregate requires a bounded emulator image identifier");
  }
  if (report.stage !== PASSED_STAGE) {
    errors.push(`passed aggregate stage must be ${PASSED_STAGE}`);
  }
  if (report.reason !== null) {
    errors.push("passed aggregate reason must be null");
  }
  if (!Array.isArray(report.runs)) {
    errors.push("passed aggregate runs must be an array of two reports");
    return errors;
  }
  if (report.runs.length !== REQUIRED_RUNS) {
    errors.push(`passed aggregate requires exactly ${REQUIRED_RUNS} runs`);
    return errors;
  }
  if (report.runCount !== REQUIRED_RUNS || !Array.isArray(report.runIds)) {
    errors.push("passed aggregate runCount and runIds must record two runs");
    return errors;
  }
  if (report.runIds.length !== REQUIRED_RUNS) {
    errors.push("passed aggregate runIds must contain two identifiers");
  }
  const runIds = new Set();
  for (const run of report.runs) {
    errors.push(...validateRunReport(run));
    if (!run || run.status !== "passed") {
      errors.push("every run in a passed aggregate must be explicitly passed");
      continue;
    }
    if (runIds.has(run.runId)) {
      errors.push(`duplicate runId ${run.runId} cannot count as independent runs`);
    }
    runIds.add(run.runId);
  }
  if (new Set(report.runIds).size !== REQUIRED_RUNS) {
    errors.push("passed aggregate runIds must be distinct");
  }
  if (
    report.runs.every((run) => run && typeof run.runId === "string") &&
    !report.runs.every((run, index) => run.runId === report.runIds[index])
  ) {
    errors.push("passed aggregate runIds must match the embedded run order");
  }
  if (report.observation === null) {
    errors.push("passed aggregate must contain a non-null observation");
  } else {
    validateObservation(report.observation, errors);
  }
  if (report.checksum === null || report.repeatIdentity === null) {
    errors.push("passed aggregate checksum and repeatIdentity must be non-null");
  }
  validateClaims(report.claims, true, errors);
  validateCleanup(report.cleanup, true, errors, "aggregate cleanup");

  if (
    report.runs.length === REQUIRED_RUNS &&
    report.runs.every((run) => run && isPlainObject(run.observation))
  ) {
    const identity = canonicalJson(report.runs[0].observation);
    const secondIdentity = canonicalJson(report.runs[1].observation);
    if (identity !== secondIdentity) {
      errors.push(
        "two passed runs are not repeat-identical in canonical observation",
      );
    }
    if (
      isPlainObject(report.observation) &&
      canonicalJson(report.observation) !== identity
    ) {
      errors.push("aggregate observation does not equal the repeat observation");
    }
    const checksum = fnv1a64(identity);
    if (report.checksum !== checksum) {
      errors.push(`aggregate checksum must equal FNV-1a64 observation ${checksum}`);
    }
    if (
      report.runs[0].checksum !== checksum ||
      report.runs[1].checksum !== checksum ||
      report.repeatIdentity !== repeatIdentityFor(checksum)
    ) {
      errors.push(
        "repeat identity and checksums must be identical across both independent runs",
      );
    }
    if (
      canonicalJson(report.claims) !== canonicalJson(PASSED_CLAIMS) ||
      report.runs.some(
        (run) => canonicalJson(run.claims) !== canonicalJson(PASSED_CLAIMS),
      )
    ) {
      errors.push("all passed runs and aggregate must use the exact pass claims");
    }
    if (
      canonicalJson(report.cleanup) !== canonicalJson(PASSED_CLEANUP) ||
      report.runs.some(
        (run) => canonicalJson(run.cleanup) !== canonicalJson(PASSED_CLEANUP),
      )
    ) {
      errors.push("all passed runs and aggregate must record zero-retained cleanup");
    }
  }
  return errors;
}

function main() {
  const reportPath = process.argv[2] ?? "artifacts/android/ime-proof.json";
  let report;
  try {
    report = JSON.parse(readFileSync(reportPath, "utf8"));
  } catch (error) {
    console.error(`Android IME proof report could not be read: ${error.message}`);
    process.exit(1);
  }
  console.log(JSON.stringify(report, null, 2));
  const errors = validateAggregateReport(report);
  if (errors.length > 0) {
    console.error("Android InputConnection IME proof report is invalid:");
    for (const error of errors) {
      console.error(`  - ${error}`);
    }
    process.exit(1);
  }
  if (report.status === "passed") {
    console.log(
      `Android emulator InputConnection IME proof PASSED: runs=${report.runCount} checksum=${report.checksum} repeatIdentity=${report.repeatIdentity} accelerationMode=${report.accelerationMode} emulatorApi=${report.emulatorApi} emulatorImage=${report.emulatorImage} retainedHandles=${report.cleanup.retainedHandles} callbackErrors=${report.cleanup.callbackErrors} cleanupErrors=${report.cleanup.cleanupErrors}`,
    );
    process.exit(0);
  }
  console.log(
    `Android InputConnection IME proof honest SKIP: stage=${report.stage}; ${report.reason}`,
  );
  process.exit(0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
