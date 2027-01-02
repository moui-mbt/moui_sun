// Fail-closed parser, validator, and report builder for the hosted macOS
// Metal shared non-stroke offscreen pixel proof.
import {
  gpuSmokeScopeClaims,
  parseU64,
  validateSmokeClaims,
} from "./gpu-smoke-features.mjs";

export const SCHEMA_VERSION = 1;
export const BACKEND = "metal";

export const SHARED_GEOMETRIC_IDS = Object.freeze([
  "fill_rect",
  "fill_rounded_rect",
  "fill_rounded_rect_brush_solid",
  "fill_rounded_rect_brush_linear",
  "fill_rounded_rect_brush_radial",
  "rect_clip",
  "clip_under_transform",
  "affine_transform",
  "opacity_nested",
  "nested_opacity_transform",
]);

export const TEXTURE_COMPOSITE_ID = "texture_composite";
export const EXPECTED_FEATURE_IDS = Object.freeze([
  ...SHARED_GEOMETRIC_IDS,
  TEXTURE_COMPOSITE_ID,
]);

export const EXPECTED_PROBE_COUNTS = Object.freeze({
  fill_rect: 4,
  fill_rounded_rect: 4,
  fill_rounded_rect_brush_solid: 3,
  fill_rounded_rect_brush_linear: 4,
  fill_rounded_rect_brush_radial: 5,
  rect_clip: 4,
  clip_under_transform: 3,
  affine_transform: 5,
  opacity_nested: 2,
  nested_opacity_transform: 3,
  texture_composite: 12,
});

export const PASSED_MECHANISMS = Object.freeze([
  "proof-rgba-upload",
  "public-image-draw",
]);

export const SKIP_REASON =
  "SKIP: MoUI Metal shared-features proof skipped: no Metal device";
export const UNAVAILABLE_REASON = "render-unavailable";

export const PASSED_BOUNDARY =
  "macos-hosted-runner-metal-offscreen-shared-features-proof-not-physical-hardware-not-physical-desktop-L3";
export const SKIPPED_BOUNDARY =
  "macos-metal-offscreen-shared-features-proof-not-run-on-host";
export const PARTIAL_BOUNDARY =
  "macos-hosted-runner-metal-offscreen-ten-geometric-features-proof-texture-composite-unobserved-not-physical-hardware-not-physical-desktop-L3";

export const SMOKE_COMMAND = Object.freeze([
  "moon",
  "run",
  "tests/macos_metal_shared_features_smoke",
  "--target",
  "native",
]);

const REPORT_KEYS = Object.freeze([
  "schemaVersion",
  "backend",
  "status",
  "boundary",
  "claims",
  "unsupportedCommands",
  "freshRunIdentical",
  "skipReason",
  "features",
  "mechanism",
  "runs",
  "errors",
]);

const RUN_KEYS = Object.freeze([
  "label",
  "command",
  "logPath",
  "exitCode",
  "signal",
  "timedOut",
  "status",
  "skipReason",
  "unsupportedCommands",
  "features",
  "mechanism",
  "errors",
]);

const PASSED_FEATURE_KEYS = Object.freeze([
  "id",
  "status",
  "non_clear",
  "fnv1a64_a",
  "fnv1a64_b",
  "repeat_identical",
  "probe_count",
]);

const UNAVAILABLE_FEATURE_KEYS = Object.freeze([
  ...PASSED_FEATURE_KEYS,
  "reason",
]);

const PASSED_FEATURE_PATTERN =
  /^id=([a-z0-9_]+) status=passed non_clear=(\d+) fnv1a64_a=(\d+) fnv1a64_b=(\d+) repeat_identical=(true|false) probe_count=(\d+)$/;
const UNAVAILABLE_FEATURE_PATTERN =
  /^id=([a-z0-9_]+) status=unavailable non_clear=null fnv1a64_a=null fnv1a64_b=null repeat_identical=false probe_count=(\d+) reason=([a-z0-9-]+)$/;

function exactKeys(value, expectedKeys) {
  return Object.keys(value).length === expectedKeys.length &&
    expectedKeys.every(key => Object.prototype.hasOwnProperty.call(value, key));
}

function parseRunOutput(output) {
  const errors = [];
  const failures = [];
  const skipLines = [];
  const commands = [];
  const features = [];
  const mechanisms = [];
  const sequence = [];
  const seenFeatureIds = new Set();

  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0) {
      continue;
    }
    if (line === SKIP_REASON) {
      skipLines.push(line);
      sequence.push("skip");
      continue;
    }
    if (line.startsWith("SKIP: MoUI Metal shared-features")) {
      errors.push(`non-canonical SKIP line: ${line}`);
      continue;
    }
    if (line.startsWith("FAIL:")) {
      failures.push(line);
      continue;
    }
    if (line.startsWith("MoUI Metal shared commands:")) {
      const body = line.slice("MoUI Metal shared commands:".length).trim();
      const match = body.match(/^unsupported_commands=(\d+)$/);
      if (!match) {
        errors.push(`malformed unsupported-commands line: ${line}`);
        continue;
      }
      const unsupportedCommands = Number(match[1]);
      if (!Number.isSafeInteger(unsupportedCommands)) {
        errors.push(`unsupported_commands value is out of range: ${match[1]}`);
        continue;
      }
      commands.push(unsupportedCommands);
      sequence.push("commands");
      continue;
    }
    if (line.startsWith("MoUI Metal shared:")) {
      const body = line.slice("MoUI Metal shared:".length).trim();
      const passed = body.match(PASSED_FEATURE_PATTERN);
      if (passed) {
        const feature = {
          id: passed[1],
          status: "passed",
          non_clear: Number(passed[2]),
          fnv1a64_a: passed[3],
          fnv1a64_b: passed[4],
          repeat_identical: passed[5] === "true",
          probe_count: Number(passed[6]),
        };
        recordFeature(feature);
        sequence.push(`feature:${feature.id}`);
        continue;
      }
      const unavailable = body.match(UNAVAILABLE_FEATURE_PATTERN);
      if (unavailable) {
        const feature = {
          id: unavailable[1],
          status: "unavailable",
          non_clear: null,
          fnv1a64_a: null,
          fnv1a64_b: null,
          repeat_identical: false,
          probe_count: Number(unavailable[2]),
          reason: unavailable[3],
        };
        recordFeature(feature);
        sequence.push(`feature:${feature.id}`);
        continue;
      }
      errors.push(`malformed or unknown-status feature line: ${line}`);
      continue;
    }
    if (line.startsWith("MoUI Metal texture mechanism:")) {
      const body = line
        .slice("MoUI Metal texture mechanism:".length)
        .trim();
      const match = body.match(/^texture_composite=([a-z0-9_-]+)$/);
      if (!match) {
        errors.push(`malformed texture-mechanism line: ${line}`);
        continue;
      }
      mechanisms.push(match[1]);
      sequence.push("mechanism");
      continue;
    }
    if (
      line.startsWith("MoUI ") ||
      line.startsWith("SKIP: MoUI ") ||
      line.startsWith("FAIL: ")
    ) {
      errors.push(`unexpected tag or malformed proof line: ${line}`);
      continue;
    }
  }

  function recordFeature(feature) {
    if (!EXPECTED_FEATURE_IDS.includes(feature.id)) {
      errors.push(`unexpected feature id ${feature.id}`);
    }
    if (seenFeatureIds.has(feature.id)) {
      errors.push(`duplicate feature id ${feature.id}`);
    }
    seenFeatureIds.add(feature.id);
    features.push(feature);
  }

  return {
    errors,
    failures,
    skipLines,
    commands,
    features,
    mechanisms,
    sequence,
  };
}

function validateFeatureEntry(feature) {
  if (!feature || typeof feature !== "object" || Array.isArray(feature)) {
    return "feature entry is not a JSON object";
  }
  if (!EXPECTED_FEATURE_IDS.includes(feature.id)) {
    return `unexpected feature id ${JSON.stringify(feature.id)}`;
  }
  const expectedProbeCount = EXPECTED_PROBE_COUNTS[feature.id];
  if (feature.status === "passed") {
    if (!exactKeys(feature, PASSED_FEATURE_KEYS)) {
      return `passed feature ${feature.id} has missing or unexpected fields`;
    }
    if (
      !Number.isSafeInteger(feature.non_clear) ||
      feature.non_clear <= 0
    ) {
      return `feature ${feature.id} non_clear must be a positive integer`;
    }
    const first = parseU64(feature.fnv1a64_a);
    const second = parseU64(feature.fnv1a64_b);
    if (first === null || second === null) {
      return `feature ${feature.id} checksum is not a valid UInt64 decimal`;
    }
    if (first !== second || feature.fnv1a64_a !== feature.fnv1a64_b) {
      return `feature ${feature.id} checksum contradiction: ${feature.fnv1a64_a} != ${feature.fnv1a64_b}`;
    }
    if (feature.repeat_identical !== true) {
      return `feature ${feature.id} repeat_identical must be true`;
    }
    if (feature.probe_count !== expectedProbeCount) {
      return `feature ${feature.id} probe_count must be ${expectedProbeCount}, got ${JSON.stringify(feature.probe_count)}`;
    }
    return null;
  }
  if (feature.status === "unavailable") {
    if (feature.id !== TEXTURE_COMPOSITE_ID) {
      return `geometric feature ${feature.id} cannot be unavailable`;
    }
    if (!exactKeys(feature, UNAVAILABLE_FEATURE_KEYS)) {
      return "unavailable texture_composite has missing or unexpected fields";
    }
    if (feature.reason !== UNAVAILABLE_REASON) {
      return `texture_composite unavailable reason must be ${UNAVAILABLE_REASON}`;
    }
    if (
      feature.non_clear !== null ||
      feature.fnv1a64_a !== null ||
      feature.fnv1a64_b !== null
    ) {
      return "unavailable texture_composite must carry null proof fields";
    }
    if (feature.repeat_identical !== false) {
      return "unavailable texture_composite must carry repeat_identical=false";
    }
    if (feature.probe_count !== EXPECTED_PROBE_COUNTS[TEXTURE_COMPOSITE_ID]) {
      return `texture_composite probe_count must be ${EXPECTED_PROBE_COUNTS[TEXTURE_COMPOSITE_ID]}`;
    }
    return null;
  }
  return `unknown feature status ${JSON.stringify(feature.status)}`;
}

function validateFeatureSet(features, mode) {
  if (!Array.isArray(features)) {
    return `${mode} report features must be an array`;
  }
  if (features.length !== EXPECTED_FEATURE_IDS.length) {
    return `${mode} report must carry exactly 11 features`;
  }
  for (let index = 0; index < features.length; index += 1) {
    const feature = features[index];
    const expectedId = EXPECTED_FEATURE_IDS[index];
    if (!feature || feature.id !== expectedId) {
      return `${mode} feature order/tag mismatch at index ${index}: expected ${expectedId}`;
    }
    const error = validateFeatureEntry(feature);
    if (error) {
      return error;
    }
    if (feature.id === TEXTURE_COMPOSITE_ID && mode === "passed" &&
        feature.status !== "passed") {
      return "passed report requires texture_composite status=passed";
    }
    if (feature.id === TEXTURE_COMPOSITE_ID && mode === "partial" &&
        feature.status !== "unavailable") {
      return "partial report requires texture_composite status=unavailable";
    }
    if (feature.id !== TEXTURE_COMPOSITE_ID && feature.status !== "passed") {
      return `${mode} report requires geometric feature ${feature.id} status=passed`;
    }
  }
  return null;
}

function validateMechanism(mechanism, mode) {
  if (mode === "passed") {
    if (!PASSED_MECHANISMS.includes(mechanism)) {
      return `unknown texture_composite mechanism ${JSON.stringify(mechanism)}`;
    }
    return null;
  }
  if (mechanism !== null) {
    return `${mode} report must carry null mechanism`;
  }
  return null;
}

export function exitCodeForReport(report) {
  return report?.status === "failed" ? 1 : 0;
}

export function validateProofReport(report) {
  if (!report || typeof report !== "object" || Array.isArray(report)) {
    return "report is not a JSON object";
  }
  if (!exactKeys(report, REPORT_KEYS)) {
    return "report has missing or unexpected top-level fields";
  }
  if (report.schemaVersion !== SCHEMA_VERSION) {
    return "report schemaVersion must be 1";
  }
  if (report.backend !== BACKEND) {
    return 'report backend must be "metal"';
  }
  const claimError = validateSmokeClaims(report);
  if (claimError) {
    return claimError;
  }
  if (!["passed", "partial", "skipped", "failed"].includes(report.status)) {
    return `unknown report status ${JSON.stringify(report.status)}`;
  }
  if (!Array.isArray(report.runs) || report.runs.length !== 2) {
    return "report must carry exactly two fresh-run observations";
  }

  const runErrors = report.runs.map(validateRunEntry);
  const firstRunError = runErrors.find(error => error !== null);
  if (firstRunError) {
    return firstRunError;
  }
  if (!Array.isArray(report.errors)) {
    return "report errors must be an array";
  }
  for (const error of report.errors) {
    if (typeof error !== "string" || error.length === 0) {
      return "report errors must contain non-empty strings";
    }
  }

  const derived = deriveStatusFromRuns(report.runs);
  if (report.status !== derived) {
    return `report status ${report.status} contradicts fresh-run status ${derived}`;
  }

  if (report.status === "passed" || report.status === "partial") {
    const featureError = validateFeatureSet(report.features, report.status);
    if (featureError) {
      return featureError;
    }
    for (const run of report.runs) {
      if (JSON.stringify(run.features) !== JSON.stringify(report.features)) {
        return "fresh-run feature facts differ from the report features";
      }
    }
    if (report.unsupportedCommands !== 0) {
      return "passed/partial report requires unsupported_commands=0";
    }
    if (report.freshRunIdentical !== true) {
      return "passed/partial report requires freshRunIdentical=true";
    }
    if (report.skipReason !== null) {
      return "passed/partial report must not carry a skip reason";
    }
    const mechanismError = validateMechanism(report.mechanism, report.status);
    if (mechanismError) {
      return mechanismError;
    }
    if (report.runs.some(run => run.mechanism !== report.mechanism)) {
      return "fresh-run mechanism facts differ";
    }
    if (report.errors.length !== 0) {
      return "passed/partial report must carry no failure facts";
    }
    if (report.status === "passed" && report.boundary !== PASSED_BOUNDARY) {
      return "passed report carries the wrong evidence boundary";
    }
    if (report.status === "partial" && report.boundary !== PARTIAL_BOUNDARY) {
      return "partial report carries the wrong evidence boundary";
    }
    return null;
  }

  if (report.status === "skipped") {
    if (report.boundary !== SKIPPED_BOUNDARY) {
      return "skipped report carries the wrong evidence boundary";
    }
    if (report.skipReason !== SKIP_REASON) {
      return "skipped report must carry the exact SKIP reason";
    }
    if (
      report.features !== null ||
      report.mechanism !== null ||
      report.unsupportedCommands !== null ||
      report.freshRunIdentical !== true
    ) {
      return "skipped report carries contradictory feature, mechanism, or command fields";
    }
    if (report.errors.length !== 0) {
      return "skipped report must carry no failure facts";
    }
    return null;
  }

  if (report.boundary !== null) {
    return "failed report must not claim a proof boundary";
  }
  if (report.features !== null || report.mechanism !== null) {
    return "failed report must not carry feature or mechanism proof fields";
  }
  if (report.errors.length === 0) {
    return "failed report must record failure facts";
  }
  if (report.freshRunIdentical !== null) {
    return "failed report must not claim fresh-run identity";
  }
  if (
    report.skipReason !== null &&
    report.skipReason !== SKIP_REASON
  ) {
    return "failed report carries a malformed skip reason";
  }
  if (
    report.unsupportedCommands !== null &&
    (!Number.isSafeInteger(report.unsupportedCommands) ||
      report.unsupportedCommands < 0)
  ) {
    return "failed report unsupportedCommands is malformed";
  }
  return null;
}

function validateRunEntry(run, index) {
  if (!run || typeof run !== "object" || Array.isArray(run)) {
    return `run ${index + 1} is not a JSON object`;
  }
  if (!exactKeys(run, RUN_KEYS)) {
    return `run ${index + 1} has missing or unexpected fields`;
  }
  if (run.label !== (index === 0 ? "first" : "second")) {
    return `run ${index + 1} has the wrong label`;
  }
  if (!Array.isArray(run.command) || run.command.length === 0 ||
      run.command.some(part => typeof part !== "string" || part.length === 0)) {
    return `run ${index + 1} command is malformed`;
  }
  if (typeof run.logPath !== "string" || run.logPath.length === 0) {
    return `run ${index + 1} logPath is malformed`;
  }
  if (
    run.exitCode !== null &&
    (!Number.isSafeInteger(run.exitCode) || run.exitCode < 0)
  ) {
    return `run ${index + 1} exitCode is malformed`;
  }
  if (run.signal !== null && typeof run.signal !== "string") {
    return `run ${index + 1} signal is malformed`;
  }
  if (typeof run.timedOut !== "boolean") {
    return `run ${index + 1} timedOut is malformed`;
  }
  if (!["passed", "partial", "skipped", "failed"].includes(run.status)) {
    return `run ${index + 1} has unknown status ${JSON.stringify(run.status)}`;
  }
  if (!Array.isArray(run.errors)) {
    return `run ${index + 1} errors must be an array`;
  }
  for (const error of run.errors) {
    if (typeof error !== "string" || error.length === 0) {
      return `run ${index + 1} errors must contain non-empty strings`;
    }
  }

  if (run.status === "skipped") {
    if (run.exitCode !== 0 || run.timedOut || run.signal !== null) {
      return `run ${index + 1} cannot claim skipped without exit 0`;
    }
    if (run.errors.length !== 0) {
      return `run ${index + 1} skipped status carries errors`;
    }
    if (
      run.skipReason !== SKIP_REASON ||
      run.features !== null ||
      run.unsupportedCommands !== null ||
      run.mechanism !== null
    ) {
      return `run ${index + 1} skipped status carries contradictory fields`;
    }
    return null;
  }

  if (run.status === "passed" || run.status === "partial") {
    if (run.exitCode !== 0 || run.timedOut || run.signal !== null) {
      return `run ${index + 1} cannot claim ${run.status} with nonzero exit or timeout`;
    }
    if (run.errors.length !== 0 || run.unsupportedCommands !== 0 ||
        run.skipReason !== null) {
      return `run ${index + 1} ${run.status} status carries errors, unsupported commands, or a skip reason`;
    }
    const featureError = validateFeatureSet(run.features, run.status);
    if (featureError) {
      return `run ${index + 1}: ${featureError}`;
    }
    const mechanismError = validateMechanism(run.mechanism, run.status);
    if (mechanismError) {
      return `run ${index + 1}: ${mechanismError}`;
    }
    return null;
  }

  if (run.errors.length === 0 && !run.timedOut && run.exitCode === 0) {
    return `run ${index + 1} failed status has no failure facts`;
  }
  if (run.features !== null || run.mechanism !== null) {
    return `run ${index + 1} failed status must not carry feature or mechanism fields`;
  }
  if (
    run.unsupportedCommands !== null &&
    (!Number.isSafeInteger(run.unsupportedCommands) ||
      run.unsupportedCommands < 0)
  ) {
    return `run ${index + 1} failed status unsupportedCommands is malformed`;
  }
  if (run.skipReason !== null && run.skipReason !== SKIP_REASON) {
    return `run ${index + 1} failed status skipReason is malformed`;
  }
  return null;
}

function deriveStatusFromRuns(runs) {
  if (runs.some(run => run.status === "failed")) {
    return "failed";
  }
  if (runs[0].status !== runs[1].status) {
    return "failed";
  }
  if (!sameFacts(runs[0], runs[1])) {
    return "failed";
  }
  return runs[0].status;
}

function validateParsedRun(runObservation) {
  const errors = [];
  if (!runObservation || typeof runObservation !== "object") {
    return {
      status: "failed",
      errors: ["run observation is not an object"],
      skipReason: null,
      unsupportedCommands: null,
      features: null,
      mechanism: null,
    };
  }
  const output = typeof runObservation.output === "string"
    ? runObservation.output
    : "";
  if (typeof runObservation.output !== "string") {
    errors.push("run output is missing or not a string");
  }
  if (runObservation.timedOut === true) {
    errors.push("smoke invocation timed out");
  } else if (runObservation.timedOut !== false) {
    errors.push("timedOut fact is malformed");
  }
  if (runObservation.exitCode !== 0) {
    if (runObservation.exitCode === null) {
      errors.push("smoke invocation did not produce an exit code");
    } else {
      errors.push(`smoke invocation exited with code ${runObservation.exitCode}`);
    }
  }
  if (
    runObservation.signal !== undefined &&
    runObservation.signal !== null
  ) {
    errors.push(`smoke invocation terminated by signal ${runObservation.signal}`);
  }

  const parsed = parseRunOutput(output);
  errors.push(...parsed.errors);
  for (const failure of parsed.failures) {
    errors.push(failure);
  }

  if (parsed.skipLines.length > 0) {
    if (parsed.skipLines.length !== 1) {
      errors.push("SKIP reason was emitted more than once");
    }
    if (parsed.sequence.some(kind => kind !== "skip")) {
      errors.push("SKIP output carries contradictory proof lines");
    }
    if (
      /\b(?:id=|non_clear=|fnv1a64(?:_a|_b)?=|probe_count=|unsupported_commands=|texture_composite=)/.test(output)
    ) {
      errors.push("SKIP output carries feature or checksum fields");
    }
    if (errors.length > 0) {
      return {
        status: "failed",
        errors,
        skipReason: SKIP_REASON,
        unsupportedCommands: null,
        features: null,
        mechanism: null,
      };
    }
    return {
      status: "skipped",
      errors: [],
      skipReason: SKIP_REASON,
      unsupportedCommands: null,
      features: null,
      mechanism: null,
    };
  }

  if (parsed.commands.length !== 1) {
    errors.push("canonical unsupported-commands line must appear exactly once");
  }
  const unsupportedCommands = parsed.commands.length === 1
    ? parsed.commands[0]
    : parsed.commands.length > 1
      ? Math.max(...parsed.commands)
      : null;
  if (unsupportedCommands !== null && unsupportedCommands !== 0) {
    errors.push(`unsupported_commands=${unsupportedCommands} is nonzero`);
  }

  for (const id of EXPECTED_FEATURE_IDS) {
    const count = parsed.features.filter(feature => feature.id === id).length;
    if (count === 0) {
      errors.push(`missing canonical feature line for ${id}`);
    }
  }

  const byId = new Map();
  for (const feature of parsed.features) {
    if (EXPECTED_FEATURE_IDS.includes(feature.id)) {
      byId.set(feature.id, feature);
    }
  }

  const featureErrors = [];
  for (const feature of parsed.features) {
    if (EXPECTED_FEATURE_IDS.includes(feature.id)) {
      const error = validateFeatureEntry(feature);
      if (error) {
        featureErrors.push(error);
      }
    }
  }
  errors.push(...featureErrors);

  if (parsed.mechanisms.length > 1) {
    errors.push("texture mechanism line was emitted more than once");
  }
  const mechanism = parsed.mechanisms.length === 1
    ? parsed.mechanisms[0]
    : null;
  if (mechanism !== null && !PASSED_MECHANISMS.includes(mechanism)) {
    errors.push(`unknown texture_composite mechanism ${mechanism}`);
  }

  const geometricAllPassed = SHARED_GEOMETRIC_IDS.every(id =>
    byId.get(id)?.status === "passed");
  const texture = byId.get(TEXTURE_COMPOSITE_ID);
  const allElevenPassed = geometricAllPassed && texture?.status === "passed";
  const partialCandidate =
    geometricAllPassed && texture?.status === "unavailable";

  let candidateStatus = "failed";
  let expectedSequence = null;
  if (allElevenPassed) {
    candidateStatus = "passed";
    if (mechanism === null) {
      errors.push("passed texture_composite is missing its mechanism line");
    }
    expectedSequence = [
      "commands",
      ...EXPECTED_FEATURE_IDS.map(id => `feature:${id}`),
      "mechanism",
    ];
  } else if (partialCandidate) {
    candidateStatus = "partial";
    if (mechanism !== null) {
      errors.push("unavailable texture_composite must not carry a mechanism line");
    }
    expectedSequence = [
      "commands",
      ...EXPECTED_FEATURE_IDS.map(id => `feature:${id}`),
    ];
  } else {
    errors.push("canonical feature status set matches neither passed nor partial");
  }

  if (expectedSequence !== null) {
    const sameLength = parsed.sequence.length === expectedSequence.length;
    const sameEntries = sameLength &&
      expectedSequence.every((entry, index) => parsed.sequence[index] === entry);
    if (!sameEntries) {
      errors.push(
        `canonical line tag/order mismatch: expected ${expectedSequence.join(" > ")}, got ${parsed.sequence.join(" > ")}`,
      );
    }
  }

  if (candidateStatus === "failed" || errors.length > 0) {
    return {
      status: "failed",
      errors,
      skipReason: null,
      unsupportedCommands,
      features: null,
      mechanism: null,
    };
  }
  const features = EXPECTED_FEATURE_IDS.map(id => byId.get(id));
  return {
    status: candidateStatus,
    errors: [],
    skipReason: null,
    unsupportedCommands,
    features: JSON.parse(JSON.stringify(features)),
    mechanism,
  };
}

function sameFacts(first, second) {
  return first.status === second.status &&
    first.skipReason === second.skipReason &&
    first.unsupportedCommands === second.unsupportedCommands &&
    first.mechanism === second.mechanism &&
    JSON.stringify(first.features) === JSON.stringify(second.features);
}

export function deriveProofReport(firstObservation, secondObservation) {
  const first = validateParsedRun(firstObservation);
  const second = validateParsedRun(secondObservation);
  const firstErrors = Array.isArray(firstObservation?.errors)
    ? firstObservation.errors
    : [];
  const secondErrors = Array.isArray(secondObservation?.errors)
    ? secondObservation.errors
    : [];
  first.errors.push(...firstErrors);
  second.errors.push(...secondErrors);

  const runFacts = [first, second];
  let status = deriveStatusFromRuns(runFacts);
  const errors = [];
  if (!runFacts.some(run => run.status === "failed")) {
    if (first.status !== second.status) {
      status = "failed";
      errors.push("fresh-run status/facts differ");
    } else if (!sameFacts(first, second)) {
      status = "failed";
      errors.push("fresh-run per-feature facts differ");
    }
  }
  if (status === "failed") {
    for (const error of first.errors) {
      errors.push(`first run: ${error}`);
    }
    for (const error of second.errors) {
      errors.push(`second run: ${error}`);
    }
    if (errors.length === 0) {
      errors.push("fresh runs did not satisfy the proof contract");
    }
  }

  const boundary = status === "passed"
    ? PASSED_BOUNDARY
    : status === "partial"
      ? PARTIAL_BOUNDARY
      : status === "skipped"
        ? SKIPPED_BOUNDARY
        : null;
  const freshRunIdentical = status === "passed" || status === "partial" ||
      status === "skipped"
    ? true
    : null;
  const unsupportedCommands = status === "passed" || status === "partial"
    ? 0
    : status === "failed"
      ? first.unsupportedCommands === second.unsupportedCommands
        ? first.unsupportedCommands
        : null
      : null;

  const runs = [
    {
      label: "first",
      command: [...SMOKE_COMMAND],
      logPath: firstObservation?.logPath ?? "logs/run-1.log",
      exitCode: firstObservation?.exitCode ?? null,
      signal: firstObservation?.signal ?? null,
      timedOut: firstObservation?.timedOut === true,
      status: first.status,
      skipReason: first.status === "skipped" ? first.skipReason : null,
      unsupportedCommands: first.status === "failed"
        ? first.unsupportedCommands
        : first.status === "skipped" ? null : first.unsupportedCommands,
      features: first.status === "passed" || first.status === "partial"
        ? first.features
        : null,
      mechanism: first.status === "passed" ? first.mechanism : null,
      errors: status === "failed" ? first.errors : [],
    },
    {
      label: "second",
      command: [...SMOKE_COMMAND],
      logPath: secondObservation?.logPath ?? "logs/run-2.log",
      exitCode: secondObservation?.exitCode ?? null,
      signal: secondObservation?.signal ?? null,
      timedOut: secondObservation?.timedOut === true,
      status: second.status,
      skipReason: second.status === "skipped" ? second.skipReason : null,
      unsupportedCommands: second.status === "failed"
        ? second.unsupportedCommands
        : second.status === "skipped" ? null : second.unsupportedCommands,
      features: second.status === "passed" || second.status === "partial"
        ? second.features
        : null,
      mechanism: second.status === "passed" ? second.mechanism : null,
      errors: status === "failed" ? second.errors : [],
    },
  ];

  return {
    schemaVersion: SCHEMA_VERSION,
    backend: BACKEND,
    status,
    boundary,
    claims: { ...gpuSmokeScopeClaims },
    unsupportedCommands,
    freshRunIdentical,
    skipReason: status === "skipped" ? SKIP_REASON : null,
    features: status === "passed" || status === "partial"
      ? JSON.parse(JSON.stringify(first.features))
      : null,
    mechanism: status === "passed" ? first.mechanism : null,
    runs,
    errors,
  };
}

export function validateSmokeOutput(output) {
  return parseRunOutput(output);
}
