#!/usr/bin/env node
// Fail-closed validator for Sun lab soak reports and configs.
//
// Lab-only/reference-only. A bounded-smoke report validates as evidence for
// the bounded smoke only; it never validates as a 72-hour observation.
// Missing, malformed, or inconsistent data is an error, never an implicit
// pass. Unknown capabilities stay unknown.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  SOAK_BACKENDS,
  SOAK_BOUNDED_SMOKE_MAX_SECONDS,
  SOAK_CAPABILITIES,
  SOAK_CLAIMS,
  SOAK_CONFIG_KIND,
  SOAK_CONFIG_SCHEMA_VERSION,
  SOAK_EVIDENCE_BOUNDARY,
  SOAK_EVENT_KINDS,
  SOAK_GATE_DURATION_SECONDS,
  SOAK_MEMORY_SOURCES,
  SOAK_MODES,
  SOAK_OUTCOMES,
  SOAK_RENDERER_PATHS,
  SOAK_REPORT_KIND,
  SOAK_RESULT_KINDS,
  SOAK_SCENARIOS,
  SOAK_SCHEMA_VERSION,
  SOAK_STATUSES,
  isSoakBackend,
  isSoakCapability,
  isSoakEventKind,
  isSoakMode,
  isSoakScenario,
} from "./report_schema.mjs";

export {
  SOAK_BACKENDS,
  SOAK_BOUNDED_SMOKE_MAX_SECONDS,
  SOAK_CAPABILITIES,
  SOAK_CLAIMS,
  SOAK_CONFIG_KIND,
  SOAK_CONFIG_SCHEMA_VERSION,
  SOAK_EVIDENCE_BOUNDARY,
  SOAK_EVENT_KINDS,
  SOAK_GATE_DURATION_SECONDS,
  SOAK_MEMORY_SOURCES,
  SOAK_MODES,
  SOAK_OUTCOMES,
  SOAK_RENDERER_PATHS,
  SOAK_REPORT_KIND,
  SOAK_RESULT_KINDS,
  SOAK_SCENARIOS,
  SOAK_SCHEMA_VERSION,
  SOAK_STATUSES,
};

const isRecord = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isNonEmptyString = value =>
  typeof value === "string" && value.trim().length > 0;
const isFiniteNumber = value => typeof value === "number" && Number.isFinite(value);
const isNonNegativeInteger = value => Number.isInteger(value) && value >= 0;
const isPositiveInteger = value => Number.isInteger(value) && value > 0;
const isNonNegativeNumber = value => isFiniteNumber(value) && value >= 0;

function medianOf(sorted) {
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle];
  return (sorted[middle - 1] + sorted[middle]) / 2;
}
function percentileOf(sorted, fraction) {
  const index = Math.ceil(fraction * sorted.length) - 1;
  return sorted[Math.min(Math.max(index, 0), sorted.length - 1)];
}

export function validateSoakConfig(config, options = {}) {
  const errors = [];
  if (!isRecord(config)) {
    return { errors: ["config must be a JSON object"], normalized: null };
  }
  if (config.schemaVersion !== SOAK_CONFIG_SCHEMA_VERSION) {
    errors.push(`config.schemaVersion must be ${SOAK_CONFIG_SCHEMA_VERSION}`);
  }
  if (config.kind !== SOAK_CONFIG_KIND) {
    errors.push(`config.kind must be "${SOAK_CONFIG_KIND}"`);
  }
  if (!isSoakMode(config.mode)) {
    errors.push(`config.mode must be one of ${SOAK_MODES.join(", ")}`);
  }
  if (!isSoakBackend(config.backend)) {
    errors.push(`config.backend must be one of ${SOAK_BACKENDS.join(", ")}`);
  }
  if (!isSoakScenario(config.scenario)) {
    errors.push(`config.scenario must be one of ${SOAK_SCENARIOS.join(", ")}`);
  }
  if (!isNonEmptyString(config.rendererPath) ||
      !SOAK_RENDERER_PATHS.includes(config.rendererPath)) {
    errors.push(
      `config.rendererPath must be one of ${SOAK_RENDERER_PATHS.join(", ")}`,
    );
  }
  if (!isPositiveInteger(config.seed)) {
    errors.push("config.seed must be a positive integer");
  }
  if (!isPositiveInteger(config.frames)) {
    errors.push("config.frames must be a positive integer");
  }
  if (!isPositiveNumber(config.durationSeconds)) {
    errors.push("config.durationSeconds must be a positive number");
  }
  if (config.mode === "bounded-smoke") {
    if (isPositiveNumber(config.durationSeconds) &&
        config.durationSeconds > SOAK_BOUNDED_SMOKE_MAX_SECONDS) {
      errors.push(
        `config.mode bounded-smoke durationSeconds must be <= ${SOAK_BOUNDED_SMOKE_MAX_SECONDS}, got ${config.durationSeconds}`,
      );
    }
  }
  if (config.mode === "soak") {
    if (isPositiveNumber(config.durationSeconds) &&
        config.durationSeconds < SOAK_GATE_DURATION_SECONDS) {
      errors.push(
        `config.mode soak requires durationSeconds >= ${SOAK_GATE_DURATION_SECONDS} (72h gate), got ${config.durationSeconds}`,
      );
    }
  }
  if (!isNonEmptyString(config.boundary)) {
    errors.push("config.boundary must be a non-empty string");
  } else if (config.boundary !== SOAK_EVIDENCE_BOUNDARY) {
    errors.push(`config.boundary must be "${SOAK_EVIDENCE_BOUNDARY}"`);
  }
  if (!isRecord(config.capabilities)) {
    errors.push("config.capabilities must be an object");
  } else {
    for (const capability of SOAK_CAPABILITIES) {
      if (typeof config.capabilities[capability] !== "boolean") {
        errors.push(
          `config.capabilities.${capability} must be a boolean`,
        );
      }
    }
    for (const key of Object.keys(config.capabilities)) {
      if (!isSoakCapability(key)) {
        errors.push(`config.capabilities has unknown capability ${key}`);
      }
    }
  }
  if (options.expectMode && isSoakMode(config.mode) &&
      config.mode !== options.expectMode) {
    errors.push(
      `config.mode must be "${options.expectMode}", got "${config.mode}"`,
    );
  }
  return { errors, normalized: errors.length === 0 ? config : null };
}

function isPositiveNumber(value) {
  return isFiniteNumber(value) && value > 0;
}

function validateEvents(report, errors) {
  if (!Array.isArray(report.events)) {
    errors.push("report.events must be an array");
    return;
  }
  const counts = {
    crashes: 0,
    terminations: 0,
    nonZeroExits: 0,
    droppedPresents: 0,
    failedPresents: 0,
    deviceLoss: 0,
    cpuFallbacks: 0,
  };
  report.events.forEach((event, index) => {
    const at = `report.events[${index}]`;
    if (!isRecord(event)) {
      errors.push(`${at} must be an object`);
      return;
    }
    if (!isSoakEventKind(event.kind)) {
      errors.push(`${at}.kind must be one of ${SOAK_EVENT_KINDS.join(", ")}`);
      return;
    }
    if (!isNonNegativeNumber(event.timestampSeconds)) {
      errors.push(`${at}.timestampSeconds must be a non-negative number`);
    }
    if (event.frameIndex !== undefined &&
        !isNonNegativeInteger(event.frameIndex)) {
      errors.push(`${at}.frameIndex must be a non-negative integer`);
    }
    if (event.kind === "crash") counts.crashes += 1;
    if (event.kind === "termination") counts.terminations += 1;
    if (event.kind === "non-zero-exit") counts.nonZeroExits += 1;
    if (event.kind === "dropped-present") counts.droppedPresents += 1;
    if (event.kind === "failed-present") counts.failedPresents += 1;
    if (event.kind === "gpu-device-lost") counts.deviceLoss += 1;
    if (event.kind === "cpu-fallback") {
      counts.cpuFallbacks += 1;
      if (!isNonEmptyString(event.reason)) {
        errors.push(`${at}.reason must be a non-empty string for cpu-fallback`);
      }
      if (!isNonEmptyString(event.rendererPath) ||
          !SOAK_RENDERER_PATHS.includes(event.rendererPath)) {
        errors.push(
          `${at}.rendererPath must be one of ${SOAK_RENDERER_PATHS.join(", ")}`,
        );
      }
    }
    if (event.kind === "gpu-device-lost" && !isNonEmptyString(event.reason)) {
      errors.push(`${at}.reason must be a non-empty string for gpu-device-lost`);
    }
  });
  return counts;
}

function validateMemorySamples(report, errors) {
  if (!Array.isArray(report.memorySamples)) {
    errors.push("report.memorySamples must be an array");
    return null;
  }
  report.memorySamples.forEach((sample, index) => {
    const at = `report.memorySamples[${index}]`;
    if (!isRecord(sample)) {
      errors.push(`${at} must be an object`);
      return;
    }
    if (!isNonNegativeNumber(sample.timestampSeconds)) {
      errors.push(`${at}.timestampSeconds must be a non-negative number`);
    }
    if (!isNonNegativeNumber(sample.value)) {
      errors.push(`${at}.value must be a non-negative number`);
    }
    if (!SOAK_MEMORY_SOURCES.includes(sample.source)) {
      errors.push(
        `${at}.source must be one of ${SOAK_MEMORY_SOURCES.join(", ")}`,
      );
    }
  });
  if (report.memorySamples.length > 0) {
    const first = report.memorySamples[0].value;
    const last = report.memorySamples[report.memorySamples.length - 1].value;
    if (isFiniteNumber(first) && isFiniteNumber(last)) {
      const growth = Math.round((last - first + Number.EPSILON) * 1000) / 1000;
      return { first, last, growth };
    }
  }
  return null;
}

function validateFrameSummary(report, errors) {
  const summary = report.frameSummary;
  if (!isRecord(summary)) {
    errors.push("report.frameSummary must be an object");
    return;
  }
  if (!isNonNegativeInteger(summary.count)) {
    errors.push("report.frameSummary.count must be a non-negative integer");
  }
  for (const key of ["median", "p95", "min", "max"]) {
    if (summary[key] !== null && !isNonNegativeNumber(summary[key])) {
      errors.push(`report.frameSummary.${key} must be null or a non-negative number`);
    }
  }
  if (summary.count === 0) {
    for (const key of ["median", "p95", "min", "max"]) {
      if (summary[key] !== null) {
        errors.push(`report.frameSummary.${key} must be null when count is 0`);
      }
    }
  } else {
    for (const key of ["median", "p95", "min", "max"]) {
      if (summary[key] === null) {
        errors.push(`report.frameSummary.${key} must not be null when count > 0`);
      }
    }
  }
  if (Array.isArray(report.frameMsSamples)) {
    const samples = report.frameMsSamples;
    if (isNonNegativeInteger(summary.count) && samples.length !== summary.count) {
      errors.push(
        `report.frameSummary.count (${summary.count}) must match frameMsSamples length (${samples.length})`,
      );
    }
    const bad = samples.findIndex(v => !isNonNegativeNumber(v));
    if (bad !== -1) {
      errors.push(`report.frameMsSamples[${bad}] must be a non-negative number`);
    } else if (samples.length > 0 && isNonNegativeInteger(summary.count) &&
               summary.count === samples.length) {
      const sorted = [...samples].sort((a, b) => a - b);
      const round3 = value => Math.round((value + Number.EPSILON) * 1000) / 1000;
      const expected = {
        median: round3(medianOf(sorted)),
        p95: round3(percentileOf(sorted, 0.95)),
        min: sorted[0],
        max: sorted[sorted.length - 1],
      };
      for (const [key, want] of Object.entries(expected)) {
        if (isFiniteNumber(summary[key]) &&
            Math.abs(summary[key] - want) > 1e-9) {
          errors.push(
            `report.frameSummary.${key} is ${summary[key]}, recomputed ${want} from frameMsSamples`,
          );
        }
      }
    }
  }
}

export function validateSoakReport(report, options = {}) {
  const errors = [];
  const warnings = [];
  if (!isRecord(report)) {
    return { errors: ["report must be a JSON object"], normalized: null, warnings };
  }
  if (report.schemaVersion !== SOAK_SCHEMA_VERSION) {
    errors.push(`report.schemaVersion must be ${SOAK_SCHEMA_VERSION}`);
  }
  if (report.kind !== SOAK_REPORT_KIND) {
    errors.push(`report.kind must be "${SOAK_REPORT_KIND}"`);
  }
  if (!SOAK_STATUSES.includes(report.status)) {
    errors.push(`report.status must be one of ${SOAK_STATUSES.join(", ")}`);
  }
  if (!SOAK_RESULT_KINDS.includes(report.resultKind)) {
    errors.push(`report.resultKind must be one of ${SOAK_RESULT_KINDS.join(", ")}`);
  }
  if (!isSoakMode(report.mode)) {
    errors.push(`report.mode must be one of ${SOAK_MODES.join(", ")}`);
  }
  if (options.expectMode && isSoakMode(report.mode) &&
      report.mode !== options.expectMode) {
    errors.push(
      `report.mode must be "${options.expectMode}", got "${report.mode}"`,
    );
  }
  if (report.evidenceBoundary !== SOAK_EVIDENCE_BOUNDARY) {
    errors.push(`report.evidenceBoundary must be "${SOAK_EVIDENCE_BOUNDARY}"`);
  }

  // Metadata: host, backend, scenario, build/revision, seed/config, window.
  const meta = report.metadata;
  if (!isRecord(meta)) {
    errors.push("report.metadata must be an object");
  } else {
    for (const key of [
      "host", "backend", "scenario", "build", "revision", "seed", "config",
    ]) {
      if (key === "seed") {
        if (!isPositiveInteger(meta.seed)) {
          errors.push("report.metadata.seed must be a positive integer");
        }
      } else if (!isNonEmptyString(meta[key])) {
        errors.push(`report.metadata.${key} must be a non-empty string`);
      }
    }
    if (isNonEmptyString(meta.backend) && !isSoakBackend(meta.backend)) {
      errors.push(`report.metadata.backend must be one of ${SOAK_BACKENDS.join(", ")}`);
    }
    if (isNonEmptyString(meta.scenario) && !isSoakScenario(meta.scenario)) {
      errors.push(`report.metadata.scenario must be one of ${SOAK_SCENARIOS.join(", ")}`);
    }
    if (!isRecord(meta.observationWindow)) {
      errors.push("report.metadata.observationWindow must be an object");
    } else {
      const window = meta.observationWindow;
      for (const key of ["start", "end"]) {
        if (!isNonEmptyString(window[key]) || !Number.isFinite(Date.parse(window[key]))) {
          errors.push(
            `report.metadata.observationWindow.${key} must be an ISO-8601 timestamp`,
          );
        }
      }
      if (isNonEmptyString(window.start) && isNonEmptyString(window.end) &&
          Number.isFinite(Date.parse(window.start)) &&
          Number.isFinite(Date.parse(window.end)) &&
          Date.parse(window.end) < Date.parse(window.start)) {
        errors.push("report.metadata.observationWindow.end must not precede start");
      }
      if (!isPositiveNumber(window.durationSeconds)) {
        errors.push(
          "report.metadata.observationWindow.durationSeconds must be a positive number",
        );
      }
    }
  }

  if (!isNonNegativeInteger(report.framesAttempted)) {
    errors.push("report.framesAttempted must be a non-negative integer");
  }
  if (!isNonNegativeInteger(report.framesPresented)) {
    errors.push("report.framesPresented must be a non-negative integer");
  }
  if (!isNonNegativeInteger(report.droppedPresents)) {
    errors.push("report.droppedPresents must be a non-negative integer");
  }
  if (!isNonNegativeInteger(report.failedPresents)) {
    errors.push("report.failedPresents must be a non-negative integer");
  }
  if (!isNonNegativeInteger(report.gpuDeviceLossEvents)) {
    errors.push("report.gpuDeviceLossEvents must be a non-negative integer");
  }
  if (!isNonNegativeInteger(report.cpuFallbackEvents)) {
    errors.push("report.cpuFallbackEvents must be a non-negative integer");
  }
  if (!isNonNegativeInteger(report.exitCode)) {
    errors.push("report.exitCode must be a non-negative integer");
  }
  if (!isRecord(report.capabilities)) {
    errors.push("report.capabilities must be an object");
  } else {
    for (const capability of SOAK_CAPABILITIES) {
      if (!["observed", "unknown"].includes(report.capabilities[capability])) {
        errors.push(
          `report.capabilities.${capability} must be "observed" or "unknown"`,
        );
      }
    }
    for (const key of Object.keys(report.capabilities)) {
      if (!isSoakCapability(key)) {
        errors.push(`report.capabilities has unknown capability ${key}`);
      }
    }
  }
  if (!Array.isArray(report.frameMsSamples)) {
    errors.push("report.frameMsSamples must be an array");
  }
  if (!isRecord(report.memorySummary)) {
    errors.push("report.memorySummary must be an object");
  } else {
    if (!["rss", "allocated", "unknown"].includes(report.memorySummary.source)) {
      errors.push(
        `report.memorySummary.source must be one of rss, allocated, unknown`,
      );
    }
    for (const key of ["first", "last", "growth"]) {
      if (report.memorySummary[key] !== null &&
          !isFiniteNumber(report.memorySummary[key])) {
        errors.push(`report.memorySummary.${key} must be null or a finite number`);
      }
    }
  }
  if (!isRecord(report.summary)) {
    errors.push("report.summary must be an object");
  } else {
    if (!SOAK_OUTCOMES.includes(report.summary.outcome)) {
      errors.push(`report.summary.outcome must be one of ${SOAK_OUTCOMES.join(", ")}`);
    }
    if (!isNonEmptyString(report.summary.boundary)) {
      errors.push("report.summary.boundary must be a non-empty string");
    } else if (report.summary.boundary !== SOAK_EVIDENCE_BOUNDARY) {
      errors.push(`report.summary.boundary must be "${SOAK_EVIDENCE_BOUNDARY}"`);
    }
    if (report.summary.longRunClaimed === true) {
      errors.push("report.summary.longRunClaimed must be false");
    }
    if (report.summary.claims72h === true) {
      errors.push("report.summary.claims72h must be false");
    }
    if (!Array.isArray(report.summary.claims)) {
      errors.push("report.summary.claims must be an array");
    } else {
      for (const claim of report.summary.claims) {
        if (!SOAK_CLAIMS.includes(claim)) {
          errors.push(`report.summary.claims has unknown claim ${claim}`);
        }
      }
      if (report.summary.claims.includes("72h-stable")) {
        errors.push('report.summary.claims must not include "72h-stable"');
      }
    }
  }

  const eventCounts = validateEvents(report, errors);
  const memoryStats = validateMemorySamples(report, errors);
  validateFrameSummary(report, errors);

  // Cross-field consistency, fail closed.
  if (eventCounts && isNonNegativeInteger(report.droppedPresents) &&
      eventCounts.droppedPresents !== report.droppedPresents) {
    errors.push(
      `report.droppedPresents (${report.droppedPresents}) must equal dropped-present event count (${eventCounts.droppedPresents})`,
    );
  }
  if (eventCounts && isNonNegativeInteger(report.failedPresents) &&
      eventCounts.failedPresents !== report.failedPresents) {
    errors.push(
      `report.failedPresents (${report.failedPresents}) must equal failed-present event count (${eventCounts.failedPresents})`,
    );
  }
  if (eventCounts && isNonNegativeInteger(report.gpuDeviceLossEvents) &&
      eventCounts.deviceLoss !== report.gpuDeviceLossEvents) {
    errors.push(
      `report.gpuDeviceLossEvents (${report.gpuDeviceLossEvents}) must equal gpu-device-lost event count (${eventCounts.deviceLoss})`,
    );
  }
  if (eventCounts && isNonNegativeInteger(report.cpuFallbackEvents) &&
      eventCounts.cpuFallbacks !== report.cpuFallbackEvents) {
    errors.push(
      `report.cpuFallbackEvents (${report.cpuFallbackEvents}) must equal cpu-fallback event count (${eventCounts.cpuFallbacks})`,
    );
  }
  const hasCrash =
    (eventCounts && (eventCounts.crashes > 0 || eventCounts.terminations > 0 ||
      eventCounts.nonZeroExits > 0)) ||
    (isNonNegativeInteger(report.exitCode) && report.exitCode !== 0);
  if (hasCrash && isRecord(report.summary) &&
      report.summary.outcome === "passed") {
    errors.push(
      'report.summary.outcome must not be "passed" when a crash, termination, or non-zero exit is recorded',
    );
  }
  if (memoryStats && isRecord(report.memorySummary)) {
    if (report.memorySummary.first !== memoryStats.first ||
        report.memorySummary.last !== memoryStats.last ||
        report.memorySummary.growth !== memoryStats.growth) {
      errors.push(
        "report.memorySummary must match first/last/growth recomputed from memorySamples",
      );
    }
    if (Array.isArray(report.memorySamples) && report.memorySamples.length > 0 &&
        report.memorySummary.source !== report.memorySamples[0].source) {
      errors.push("report.memorySummary.source must match memorySamples source");
    }
  }

  // Mode / result-kind honesty.
  if (isSoakMode(report.mode) && isRecord(meta) &&
      isPositiveNumber(meta.observationWindow?.durationSeconds)) {
    const duration = meta.observationWindow.durationSeconds;
    if (report.mode === "bounded-smoke") {
      if (duration > SOAK_BOUNDED_SMOKE_MAX_SECONDS) {
        errors.push(
          `bounded-smoke observationWindow.durationSeconds must be <= ${SOAK_BOUNDED_SMOKE_MAX_SECONDS}, got ${duration}`,
        );
      }
      // Command-mode reports are resultKind "unknown" by design: the
      // harness observed only an exit code, not a bounded smoke run.
      if (report.resultKind !== "bounded-smoke" &&
          report.resultKind !== "unknown") {
        errors.push(
          `bounded-smoke report.resultKind must be "bounded-smoke", got "${report.resultKind}"`,
        );
      }
      if (report.resultKind === "bounded-smoke" &&
          report.status === "passed" && isRecord(report.summary) &&
          report.summary.outcome !== "passed") {
        errors.push('bounded-smoke passed status requires summary.outcome "passed"');
      }
    } else if (report.mode === "soak") {
      if (duration < SOAK_GATE_DURATION_SECONDS) {
        errors.push(
          `soak observationWindow.durationSeconds must be >= ${SOAK_GATE_DURATION_SECONDS} (72h gate), got ${duration}`,
        );
      }
      if (report.resultKind !== "soak" && report.resultKind !== "unknown") {
        errors.push(`soak report.resultKind must be "soak", got "${report.resultKind}"`);
      }
    }
  }
  if (report.mode === "bounded-smoke" && report.resultKind === "soak") {
    errors.push('bounded-smoke report must not use resultKind "soak"');
  }
  if (report.resultKind === "unknown" && isRecord(report.summary) &&
      report.summary.outcome !== "unknown") {
    errors.push('resultKind "unknown" requires summary.outcome "unknown"');
  }

  // Capabilities that were not observed must stay unknown.
  if (isRecord(report.capabilities)) {
    const cpuFallbackObserved =
      isNonNegativeInteger(report.cpuFallbackEvents) &&
      report.cpuFallbackEvents > 0;
    if (!cpuFallbackObserved &&
        report.capabilities["cpu-fallback"] === "observed" &&
        isRecord(meta) && meta.backend !== "cpu") {
      // A GPU backend that never fell back has not observed the fallback
      // capability; an explicit injection is required to mark it observed.
      const injected = Array.isArray(report.events) &&
        report.events.some(event =>
          event?.kind === "cpu-fallback" && event?.observed === true);
      if (!injected) {
        errors.push(
          'report.capabilities["cpu-fallback"] must be "unknown" when no fallback event was observed on a non-CPU backend',
        );
      }
    }
  }

  if (errors.length === 0 && report.status === "passed" &&
      report.resultKind !== "bounded-smoke") {
    warnings.push("passed soak status without bounded-smoke resultKind; treat as a real long-run claim and audit duration");
  }

  return { errors, warnings, normalized: errors.length === 0 ? report : null };
}

export function validateSoakReportJson(text, options = {}) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { errors: [`report is not valid JSON: ${error.message}`], normalized: null, warnings: [] };
  }
  return validateSoakReport(parsed, options);
}

export function validateSoakConfigJson(text, options = {}) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { errors: [`config is not valid JSON: ${error.message}`], normalized: null };
  }
  return validateSoakConfig(parsed, options);
}

function parseArgs(argv) {
  const args = { expectMode: null, config: false, files: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--expect-mode") {
      const value = argv[index + 1];
      if (!value || value.startsWith("--")) throw new Error("--expect-mode requires a value");
      if (!isSoakMode(value)) throw new Error(`--expect-mode must be one of ${SOAK_MODES.join(", ")}`);
      args.expectMode = value;
      index += 1;
    } else if (argument.startsWith("--expect-mode=")) {
      const value = argument.slice("--expect-mode=".length);
      if (!isSoakMode(value)) throw new Error(`--expect-mode must be one of ${SOAK_MODES.join(", ")}`);
      args.expectMode = value;
    } else if (argument === "--config") {
      args.config = true;
    } else if (argument === "--help" || argument === "-h") {
      return { help: true };
    } else if (argument.startsWith("--")) {
      throw new Error(`unknown argument: ${argument}`);
    } else {
      args.files.push(argument);
    }
  }
  if (!args.help && args.files.length === 0) {
    throw new Error("at least one report or config file is required");
  }
  return args;
}

const USAGE =
  "Usage: node tools/soak/validate.mjs [--expect-mode bounded-smoke|soak] [--config] <report.json> [...]\n" +
  "       node tools/soak/validate.mjs --config <config.json> [...]";

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`FAIL: ${error.message}`);
    console.error(USAGE);
    process.exit(2);
  }
  if (args.help) {
    console.log(USAGE);
    process.exit(0);
  }
  let failed = false;
  for (const file of args.files) {
    let text;
    try {
      text = readFileSync(file, "utf8");
    } catch (error) {
      console.error(`FAIL: ${file}: cannot read file (${error.message})`);
      failed = true;
      continue;
    }
    const result = args.config
      ? validateSoakConfigJson(text, { expectMode: args.expectMode })
      : validateSoakReportJson(text, { expectMode: args.expectMode });
    if (result.errors.length > 0) {
      failed = true;
      for (const error of result.errors) console.error(`FAIL: ${file}: ${error}`);
    } else {
      console.log(`PASS: ${file}`);
      for (const warning of result.warnings ?? []) {
        console.warn(`WARN: ${file}: ${warning}`);
      }
    }
  }
  process.exit(failed ? 1 : 0);
}
