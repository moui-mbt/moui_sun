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
  SOAK_BOUNDED_SOAK_BOUNDARY,
  SOAK_BOUNDED_SOAK_DEFAULT_GRACE_SECONDS,
  SOAK_BOUNDED_SOAK_DEFAULT_SECONDS,
  SOAK_BOUNDED_SOAK_END_TOLERANCE_SECONDS,
  SOAK_BOUNDED_SOAK_KILL_ESCALATION_SECONDS,
  SOAK_BOUNDED_SOAK_MAX_SECONDS,
  SOAK_BOUNDED_SOAK_MIN_SECONDS,
  SOAK_BOUNDED_SOAK_SAMPLE_SOURCE,
  SOAK_BOUNDED_SOAK_START_TOLERANCE_SECONDS,
  SOAK_BOUNDED_GPU_OFFSCREEN_BOUNDARY,
  SOAK_CAPABILITIES,
  SOAK_CLAIMS,
  SOAK_CONFIG_KIND,
  SOAK_CONFIG_SCHEMA_VERSION,
  SOAK_EVIDENCE_BOUNDARY,
  SOAK_EVENT_KINDS,
  SOAK_GPU_OFFSCREEN_FORBIDDEN_CLAIMS,
  SOAK_GPU_OFFSCREEN_FRAME_TIMING_SCOPE,
  SOAK_GPU_OFFSCREEN_SCALE_FACTOR,
  SOAK_GPU_OFFSCREEN_SCENE_HEIGHT,
  SOAK_GPU_OFFSCREEN_SCENE_WIDTH,
  SOAK_GPU_OFFSCREEN_SCENARIO,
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
  SOAK_WORKLOAD_PROTOCOL,
  isSoakBackend,
  isSoakCapability,
  isSoakEventKind,
  isSoakMode,
  isSoakScenario,
} from "./report_schema.mjs";
import { assessBoundedSoakWindow } from "./protocol.mjs";

export {
  SOAK_BACKENDS,
  SOAK_BOUNDED_SMOKE_MAX_SECONDS,
  SOAK_BOUNDED_SOAK_BOUNDARY,
  SOAK_BOUNDED_SOAK_DEFAULT_GRACE_SECONDS,
  SOAK_BOUNDED_SOAK_DEFAULT_SECONDS,
  SOAK_BOUNDED_SOAK_END_TOLERANCE_SECONDS,
  SOAK_BOUNDED_SOAK_KILL_ESCALATION_SECONDS,
  SOAK_BOUNDED_SOAK_MAX_SECONDS,
  SOAK_BOUNDED_SOAK_MIN_SECONDS,
  SOAK_BOUNDED_SOAK_SAMPLE_SOURCE,
  SOAK_BOUNDED_SOAK_START_TOLERANCE_SECONDS,
  SOAK_BOUNDED_GPU_OFFSCREEN_BOUNDARY,
  SOAK_CAPABILITIES,
  SOAK_CLAIMS,
  SOAK_CONFIG_KIND,
  SOAK_CONFIG_SCHEMA_VERSION,
  SOAK_EVIDENCE_BOUNDARY,
  SOAK_EVENT_KINDS,
  SOAK_GPU_OFFSCREEN_FORBIDDEN_CLAIMS,
  SOAK_GPU_OFFSCREEN_FRAME_TIMING_SCOPE,
  SOAK_GPU_OFFSCREEN_SCALE_FACTOR,
  SOAK_GPU_OFFSCREEN_SCENE_HEIGHT,
  SOAK_GPU_OFFSCREEN_SCENE_WIDTH,
  SOAK_GPU_OFFSCREEN_SCENARIO,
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
  SOAK_WORKLOAD_PROTOCOL,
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
const round3 = value => Math.round((value + Number.EPSILON) * 1000) / 1000;

function isForbiddenGpuOffscreenClaim(claim) {
  if (typeof claim !== "string") return false;
  const normalized = claim.trim().toLowerCase().replace(/\s+/g, "-");
  if (SOAK_GPU_OFFSCREEN_FORBIDDEN_CLAIMS.some(
    forbidden => normalized === forbidden.toLowerCase(),
  )) {
    return true;
  }
  return /superior|presentms|promot|physical.*l3|gate.?pass|hardware.*gpu/.test(
    normalized,
  );
}

function validateGpuOffscreenPresentationFields(report, errors) {
  if (!isNonNegativeInteger(report.framesRendered)) {
    errors.push(
      "report.framesRendered must be a non-negative integer for GPU offscreen evidence",
    );
  }
  for (const field of ["framesPresented", "droppedPresents", "failedPresents"]) {
    if (report[field] !== null && report[field] !== 0) {
      errors.push(
        `report.${field} must be null or 0 for GPU offscreen evidence because no window presentation was observed`,
      );
    }
  }
  if (report.presentationObserved !== false) {
    errors.push(
      "report.presentationObserved must be false for GPU offscreen evidence",
    );
  }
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
  const gpuOffscreen = config.scenario === SOAK_GPU_OFFSCREEN_SCENARIO;
  if (gpuOffscreen) {
    if (config.mode !== "bounded-soak") {
      errors.push(
        'config.scenario "gpu-offscreen" is valid only in bounded-soak mode',
      );
    }
    if (config.backend !== "vulkan") {
      errors.push(
        'config.scenario "gpu-offscreen" requires config.backend "vulkan"',
      );
    }
    if (config.rendererPath !== "vulkan") {
      errors.push(
        'config.scenario "gpu-offscreen" requires config.rendererPath "vulkan"',
      );
    }
  }
  if (config.mode !== "bounded-soak") {
    if (!isPositiveInteger(config.seed)) {
      errors.push("config.seed must be a positive integer");
    }
    if (!isPositiveInteger(config.frames)) {
      errors.push("config.frames must be a positive integer");
    }
  } else {
    if (Object.hasOwn(config, "seed")) {
      errors.push("config.seed must be omitted in bounded-soak mode");
    }
    if (Object.hasOwn(config, "frames")) {
      errors.push("config.frames must be omitted in bounded-soak mode");
    }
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
  if (config.mode === "bounded-soak") {
    if (isPositiveNumber(config.durationSeconds)) {
      if (config.durationSeconds < SOAK_BOUNDED_SOAK_MIN_SECONDS) {
        errors.push(
          `config.mode bounded-soak requires durationSeconds >= ${SOAK_BOUNDED_SOAK_MIN_SECONDS}, got ${config.durationSeconds}`,
        );
      }
      if (config.durationSeconds > SOAK_BOUNDED_SOAK_MAX_SECONDS) {
        errors.push(
          `config.mode bounded-soak durationSeconds must be <= ${SOAK_BOUNDED_SOAK_MAX_SECONDS}, got ${config.durationSeconds}`,
        );
      }
    }
    if (!isNonEmptyString(config.workloadProtocol) ||
        config.workloadProtocol !== SOAK_WORKLOAD_PROTOCOL) {
      errors.push(
        `config.workloadProtocol must be "${SOAK_WORKLOAD_PROTOCOL}"`,
      );
    }
    if (!isPositiveNumber(config.timeoutGraceSeconds)) {
      errors.push(
        "config.timeoutGraceSeconds must be a positive number",
      );
    } else if (config.timeoutGraceSeconds > 300) {
      errors.push(
        "config.timeoutGraceSeconds must be <= 300 seconds",
      );
    }
  }
  if (!isNonEmptyString(config.boundary)) {
    errors.push("config.boundary must be a non-empty string");
  } else {
    const expectedBoundary = config.mode === "bounded-soak"
      ? gpuOffscreen
        ? SOAK_BOUNDED_GPU_OFFSCREEN_BOUNDARY
        : SOAK_BOUNDED_SOAK_BOUNDARY
      : SOAK_EVIDENCE_BOUNDARY;
    if (config.boundary !== expectedBoundary) {
      errors.push(`config.boundary must be "${expectedBoundary}"`);
    }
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
    if (config.mode === "bounded-soak") {
      for (const capability of ["real-window-presentation", "physical-gpu"]) {
        if (config.capabilities[capability] !== false) {
          errors.push(
            `config.capabilities.${capability} must be false in bounded-soak mode`,
          );
        }
      }
      if (config.backend === "cpu") {
        for (const capability of ["gpu-device-loss", "cpu-fallback"]) {
          if (config.capabilities[capability] !== false) {
            errors.push(
              `config.capabilities.${capability} must be false for a CPU bounded-soak workload`,
            );
          }
        }
      }
      if (gpuOffscreen) {
        for (const capability of [
          "dropped-present",
          "failed-present",
          "gpu-device-loss",
          "cpu-fallback",
          "real-window-presentation",
          "physical-gpu",
        ]) {
          if (config.capabilities[capability] !== false) {
            errors.push(
              `config.capabilities.${capability} must be false for a GPU offscreen bounded-soak workload`,
            );
          }
        }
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
      return { first, last, growth: round3(last - first) };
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

function validateHostLoadSnapshot(snapshot, phase, errors) {
  const at = `report.metadata.hostLoad.${phase}`;
  let valid = false;
  if (!isRecord(snapshot)) {
    errors.push(`${at} must be an object`);
    return valid;
  }
  if (!isNonEmptyString(snapshot.observedAt) ||
      !Number.isFinite(Date.parse(snapshot.observedAt))) {
    errors.push(`${at}.observedAt must be an ISO-8601 timestamp`);
  }
  if (!Array.isArray(snapshot.loadAverage) ||
      snapshot.loadAverage.length !== 3 ||
      snapshot.loadAverage.some(value => !isNonNegativeNumber(value))) {
    errors.push(`${at}.loadAverage must be three non-negative finite numbers`);
  }
  if (!isPositiveInteger(snapshot.cpuCount)) {
    errors.push(`${at}.cpuCount must be a positive integer`);
  }
  if (!isNonNegativeNumber(snapshot.memoryAvailableBytes)) {
    errors.push(`${at}.memoryAvailableBytes must be a non-negative finite number`);
  }
  if (snapshot.memoryTotalBytes !== undefined &&
      !isPositiveNumber(snapshot.memoryTotalBytes)) {
    errors.push(`${at}.memoryTotalBytes must be a positive finite number`);
  }
  if (snapshot.processListStatus !== "observed" &&
      snapshot.processListStatus !== "unavailable") {
    errors.push(`${at}.processListStatus must be "observed" or "unavailable"`);
  }
  if (snapshot.processListStatus === "unavailable") {
    if (!isNonEmptyString(snapshot.processListNote)) {
      errors.push(`${at}.processListNote must explain an unavailable process list`);
    }
  } else if (snapshot.processListNote !== null &&
             snapshot.processListNote !== undefined &&
             typeof snapshot.processListNote !== "string") {
    errors.push(`${at}.processListNote must be null or a string`);
  }
  if (!Array.isArray(snapshot.unrelatedProcesses)) {
    errors.push(`${at}.unrelatedProcesses must be an array`);
  } else {
    snapshot.unrelatedProcesses.forEach((row, index) => {
      const rowAt = `${at}.unrelatedProcesses[${index}]`;
      if (!isRecord(row)) {
        errors.push(`${rowAt} must be an object`);
        return;
      }
      if (!isPositiveInteger(row.pid)) {
        errors.push(`${rowAt}.pid must be a positive integer`);
      }
      if (!isNonNegativeNumber(row.cpuPercent)) {
        errors.push(`${rowAt}.cpuPercent must be a non-negative finite number`);
      }
      if (!isNonNegativeNumber(row.memoryPercent)) {
        errors.push(`${rowAt}.memoryPercent must be a non-negative finite number`);
      }
      if (!isNonEmptyString(row.command)) {
        errors.push(`${rowAt}.command must be a non-empty string`);
      }
      if (row.args !== undefined && typeof row.args !== "string") {
        errors.push(`${rowAt}.args must be a string`);
      }
    });
    if (snapshot.processListStatus === "unavailable" &&
        snapshot.unrelatedProcesses.length > 0) {
      errors.push(`${at}.unrelatedProcesses must be empty when unavailable`);
    }
  }
  valid = true;
  return valid;
}

function validateHostLoadDisclosure(report, errors) {
  const meta = report.metadata;
  if (!isRecord(meta.hostLoad)) {
    errors.push("report.metadata.hostLoad must disclose before/during/after host load");
    return;
  }
  validateHostLoadSnapshot(meta.hostLoad.before, "before", errors);
  validateHostLoadSnapshot(meta.hostLoad.during, "during", errors);
  validateHostLoadSnapshot(meta.hostLoad.after, "after", errors);
  const window = meta.observationWindow;
  if (!isRecord(window) ||
      !isNonEmptyString(window.start) || !isNonEmptyString(window.end) ||
      !Number.isFinite(Date.parse(window.start)) ||
      !Number.isFinite(Date.parse(window.end))) {
    return;
  }
  const startMs = Date.parse(window.start);
  const endMs = Date.parse(window.end);
  const beforeAt = Date.parse(meta.hostLoad.before?.observedAt);
  const duringAt = Date.parse(meta.hostLoad.during?.observedAt);
  const afterAt = Date.parse(meta.hostLoad.after?.observedAt);
  if (Number.isFinite(beforeAt) && Number.isFinite(duringAt) &&
      Number.isFinite(afterAt) &&
      !(beforeAt <= duringAt && duringAt <= afterAt)) {
    errors.push(
      "report.metadata.hostLoad snapshots must be ordered before <= during <= after",
    );
  }
  if (Number.isFinite(beforeAt) && beforeAt > startMs + 5000) {
    errors.push(
      "report.metadata.hostLoad.before snapshot must precede or be within 5s of observation start",
    );
  }
  if (Number.isFinite(duringAt) &&
      (duringAt < startMs - 5000 || duringAt > endMs + 5000)) {
    errors.push(
      "report.metadata.hostLoad.during snapshot must fall within the observation window",
    );
  }
  if (Number.isFinite(afterAt) &&
      (afterAt < endMs - 5000 || afterAt > endMs + 5000)) {
    errors.push(
      "report.metadata.hostLoad.after snapshot must fall within 5s of observation end",
    );
  }
}

function validateBoundedWorkloadMetadata(report, config, errors) {
  const meta = report.metadata;
  const workload = meta.workload;
  let terminalFailure = false;
  if (!isRecord(workload)) {
    errors.push("report.metadata.workload lifecycle disclosure must be an object");
    terminalFailure = true;
    return { terminalFailure, protocolMalformed: false };
  }
  if (!isNonEmptyString(workload.command)) {
    errors.push("report.metadata.workload.command must be a non-empty string");
    terminalFailure = true;
  }
  if (!Array.isArray(workload.args) ||
      workload.args.some(value => typeof value !== "string")) {
    errors.push("report.metadata.workload.args must be an array of strings");
  }
  if (typeof workload.spawned !== "boolean") {
    errors.push("report.metadata.workload.spawned must be a boolean");
  }
  if (workload.pid !== null && !isPositiveInteger(workload.pid)) {
    errors.push("report.metadata.workload.pid must be a positive integer or null");
  }
  if (!isNonNegativeInteger(workload.exitCode) ||
      workload.exitCode !== report.exitCode) {
    errors.push(
      "report.metadata.workload.exitCode must match report.exitCode",
    );
  }
  if (workload.rawExitCode !== null &&
      !isNonNegativeInteger(workload.rawExitCode)) {
    errors.push(
      "report.metadata.workload.rawExitCode must be a non-negative integer or null",
    );
  }
  if (workload.signal !== null && !isNonEmptyString(workload.signal)) {
    errors.push("report.metadata.workload.signal must be a non-empty string or null");
  }
  if (typeof workload.timedOut !== "boolean") {
    errors.push("report.metadata.workload.timedOut must be a boolean");
  }
  if (typeof workload.killEscalated !== "boolean") {
    errors.push("report.metadata.workload.killEscalated must be a boolean");
  }
  if (workload.terminationSignalRequested !== null &&
      workload.terminationSignalRequested !== undefined &&
      !isNonEmptyString(workload.terminationSignalRequested)) {
    errors.push(
      "report.metadata.workload.terminationSignalRequested must be a signal string or null",
    );
  }
  if (workload.terminationRequestedAt !== null &&
      workload.terminationRequestedAt !== undefined &&
      (!isNonEmptyString(workload.terminationRequestedAt) ||
       !Number.isFinite(Date.parse(workload.terminationRequestedAt)))) {
    errors.push(
      "report.metadata.workload.terminationRequestedAt must be an ISO-8601 timestamp or null",
    );
  }
  if (workload.spawnError !== null &&
      workload.spawnError !== undefined &&
      !isNonEmptyString(workload.spawnError)) {
    errors.push("report.metadata.workload.spawnError must be a string or null");
  }
  if (workload.stdoutOverflow !== undefined &&
      typeof workload.stdoutOverflow !== "boolean") {
    errors.push("report.metadata.workload.stdoutOverflow must be a boolean");
  }
  if (workload.stderrTruncated !== undefined &&
      typeof workload.stderrTruncated !== "boolean") {
    errors.push("report.metadata.workload.stderrTruncated must be a boolean");
  }

  if (workload.spawnError || workload.timedOut || workload.signal ||
      workload.stdoutOverflow ||
      report.exitCode !== 0 ||
      (typeof workload.rawExitCode === "number" && workload.rawExitCode !== 0)) {
    terminalFailure = true;
  }
  if (workload.spawnError) {
    errors.push(`bounded-soak workload spawn error: ${workload.spawnError}`);
  }
  if (workload.timedOut) {
    errors.push("bounded-soak workload exceeded its hard timeout");
  }
  if (workload.signal) {
    errors.push(`bounded-soak workload terminated by signal ${workload.signal}`);
  }
  if (workload.stdoutOverflow) {
    errors.push("bounded-soak workload stdout exceeded the documented capture cap");
  }
  if (report.exitCode !== 0) {
    errors.push(`bounded-soak validator requires exitCode 0, got ${report.exitCode}`);
  }
  if (typeof workload.rawExitCode === "number" &&
      workload.rawExitCode !== 0 &&
      workload.rawExitCode !== report.exitCode) {
    errors.push(
      `bounded-soak workload.rawExitCode (${workload.rawExitCode}) must match report.exitCode (${report.exitCode})`,
    );
  }
  if (report.status === "passed") {
    if (!workload.spawned || workload.pid === null) {
      errors.push("bounded-soak passed report requires a spawned real workload pid");
    }
    if (report.exitCode !== 0) {
      errors.push("bounded-soak validator requires exitCode 0 for a passed observation");
    }
    if (workload.timedOut) {
      errors.push("bounded-soak passed report must not be timed out");
    }
    if (workload.signal) {
      errors.push("bounded-soak passed report must not record a terminating signal");
    }
    if (workload.spawnError) {
      errors.push("bounded-soak passed report must not record a spawn error");
    }
    if (workload.stdoutOverflow) {
      errors.push("bounded-soak passed report must not truncate stdout");
    }
  }

  const protocolMeta = meta.protocol;
  let protocolMalformed = false;
  if (!isRecord(protocolMeta)) {
    errors.push("report.metadata.protocol must be an object");
    protocolMalformed = true;
    terminalFailure = true;
  } else {
    if (protocolMeta.version !== SOAK_WORKLOAD_PROTOCOL) {
      errors.push(
        `report.metadata.protocol.version must be "${SOAK_WORKLOAD_PROTOCOL}"`,
      );
    }
    if (!isNonNegativeInteger(protocolMeta.lineCount)) {
      errors.push("report.metadata.protocol.lineCount must be a non-negative integer");
    }
    if (typeof protocolMeta.malformed !== "boolean") {
      errors.push("report.metadata.protocol.malformed must be a boolean");
    }
    if (!Array.isArray(protocolMeta.errors)) {
      errors.push("report.metadata.protocol.errors must be an array");
      protocolMalformed = true;
      terminalFailure = true;
    } else if (protocolMeta.errors.some(error => typeof error !== "string")) {
      errors.push("report.metadata.protocol.errors entries must be strings");
      protocolMalformed = true;
      terminalFailure = true;
    } else {
      protocolMalformed = protocolMeta.errors.length > 0 ||
        protocolMeta.malformed === true;
      if (protocolMeta.malformed !== (protocolMeta.errors.length > 0)) {
        errors.push(
          "report.metadata.protocol.malformed must match whether protocol errors are present",
        );
      }
      for (const error of protocolMeta.errors) {
        errors.push(`bounded-soak protocol rejected a malformed/unknown workload line: ${error}`);
      }
    }
  }
  if (protocolMalformed) terminalFailure = true;
  return { terminalFailure, protocolMalformed };
}

function validateGpuOffscreenObservation(meta, report, errors) {
  const observation = meta.offscreenObservation;
  if (!isRecord(observation)) {
    errors.push(
      "report.metadata.offscreenObservation must record real adapter, checksum, and timing-scope facts",
    );
    return;
  }
  const adapter = observation.adapter;
  if (!isRecord(adapter)) {
    errors.push(
      "report.metadata.offscreenObservation.adapter must be an object",
    );
    return;
  }
  for (const key of [
    "deviceName",
    "driverVersion",
    "apiVersion",
    "deviceType",
  ]) {
    if (!isNonEmptyString(adapter[key])) {
      errors.push(
        `report.metadata.offscreenObservation.adapter.${key} must be a non-empty string`,
      );
    }
  }
  if (isNonEmptyString(adapter.deviceName) &&
      !adapter.deviceName.toLowerCase().includes("llvmpipe")) {
    errors.push(
      'report.metadata.offscreenObservation.adapter.deviceName must record the llvmpipe software Vulkan adapter, never a hardware-GPU claim',
    );
  }
  if (adapter.deviceType !== "cpu") {
    errors.push(
      'report.metadata.offscreenObservation.adapter.deviceType must be "cpu" for the lab software Vulkan path',
    );
  }
  if (observation.frameCount !== report.framesRendered) {
    errors.push(
      "report.metadata.offscreenObservation.frameCount must equal report.framesRendered",
    );
  }
  if (!isNonEmptyString(observation.checksum) ||
      !/^\d+$/.test(observation.checksum)) {
    errors.push(
      "report.metadata.offscreenObservation.checksum must be the workload's decimal FNV-1a64 checksum",
    );
  }
  if (observation.frameTimingScope !== SOAK_GPU_OFFSCREEN_FRAME_TIMING_SCOPE) {
    errors.push(
      `report.metadata.offscreenObservation.frameTimingScope must be "${SOAK_GPU_OFFSCREEN_FRAME_TIMING_SCOPE}"`,
    );
  }
  const scene = observation.scene;
  if (!isRecord(scene) ||
      scene.width !== SOAK_GPU_OFFSCREEN_SCENE_WIDTH ||
      scene.height !== SOAK_GPU_OFFSCREEN_SCENE_HEIGHT) {
    errors.push(
      `report.metadata.offscreenObservation.scene must record ${SOAK_GPU_OFFSCREEN_SCENE_WIDTH}x${SOAK_GPU_OFFSCREEN_SCENE_HEIGHT}`,
    );
  }
  if (observation.scaleFactor !== SOAK_GPU_OFFSCREEN_SCALE_FACTOR) {
    errors.push(
      `report.metadata.offscreenObservation.scaleFactor must be ${SOAK_GPU_OFFSCREEN_SCALE_FACTOR}`,
    );
  }
}

function validateBoundedSoakEvidence(report, errors, eventCounts, warnings) {
  const meta = report.metadata;
  if (!isRecord(meta)) return "failed";
  const gpuOffscreen = meta.scenario === SOAK_GPU_OFFSCREEN_SCENARIO;

  if (report.sampleSource !== SOAK_BOUNDED_SOAK_SAMPLE_SOURCE) {
    errors.push(
      `report.sampleSource must be "${SOAK_BOUNDED_SOAK_SAMPLE_SOURCE}"`,
    );
  }
  if (meta.workloadProtocol !== SOAK_WORKLOAD_PROTOCOL) {
    errors.push(
      `report.metadata.workloadProtocol must be "${SOAK_WORKLOAD_PROTOCOL}"`,
    );
  }
  for (const key of ["host", "build", "revision"]) {
    if (isNonEmptyString(meta[key]) &&
        (["unknown", "deterministic", "synthetic", "fake"].includes(
          meta[key].trim().toLowerCase(),
        ) || meta[key].trim().toLowerCase().startsWith("unknown/"))) {
      errors.push(
        `report.metadata.${key} must record the real host/build/revision, not "${meta[key]}"`,
      );
    }
  }

  let config = null;
  if (isNonEmptyString(meta.config)) {
    let parsedConfig;
    try {
      parsedConfig = JSON.parse(meta.config);
    } catch (error) {
      errors.push(`report.metadata.config is not valid JSON: ${error.message}`);
    }
    if (parsedConfig !== undefined) {
      const configResult = validateSoakConfig(parsedConfig);
      for (const error of configResult.errors) {
        errors.push(`report.metadata.config: ${error}`);
      }
      if (isRecord(parsedConfig)) {
        config = parsedConfig;
        if (parsedConfig.mode !== "bounded-soak") {
          errors.push('report.metadata.config.mode must be "bounded-soak"');
        }
        if (parsedConfig.backend !== meta.backend ||
            parsedConfig.scenario !== meta.scenario ||
            parsedConfig.rendererPath !== meta.rendererPath) {
          errors.push(
            "report.metadata backend/scenario/rendererPath must match metadata.config",
          );
        }
      }
    }
  }
  if (!isNonEmptyString(meta.rendererPath) ||
      !SOAK_RENDERER_PATHS.includes(meta.rendererPath)) {
    errors.push(
      `report.metadata.rendererPath must be one of ${SOAK_RENDERER_PATHS.join(", ")}`,
    );
  }

  validateHostLoadDisclosure(report, errors);
  const workloadResult = validateBoundedWorkloadMetadata(report, config, errors);
  let terminalFailure = workloadResult.terminalFailure;
  if (gpuOffscreen) {
    validateGpuOffscreenObservation(meta, report, errors);
  }

  // Observation window: requested/config consistency, exact wall-clock
  // duration, and documented tolerance for workload-relative timestamps.
  const window = meta.observationWindow;
  let windowErrors = [];
  if (isRecord(window)) {
    if (config) {
      if (window.requestedDurationSeconds !== config.durationSeconds) {
        errors.push(
          "report.metadata.observationWindow.requestedDurationSeconds must match metadata.config.durationSeconds",
        );
      }
      if (window.timeoutGraceSeconds !== config.timeoutGraceSeconds) {
        errors.push(
          "report.metadata.observationWindow.timeoutGraceSeconds must match metadata.config.timeoutGraceSeconds",
        );
      }
    }
    if (!isPositiveNumber(window.requestedDurationSeconds)) {
      errors.push(
        "report.metadata.observationWindow.requestedDurationSeconds must be a positive number",
      );
    }
    if (!isPositiveNumber(window.timeoutGraceSeconds)) {
      errors.push(
        "report.metadata.observationWindow.timeoutGraceSeconds must be a positive number",
      );
    }
    if (window.killEscalationSeconds !==
        SOAK_BOUNDED_SOAK_KILL_ESCALATION_SECONDS) {
      errors.push(
        `report.metadata.observationWindow.killEscalationSeconds must be ${SOAK_BOUNDED_SOAK_KILL_ESCALATION_SECONDS}`,
      );
    }
    if (isPositiveNumber(window.durationSeconds)) {
      if (isNonEmptyString(window.start) && isNonEmptyString(window.end) &&
          Number.isFinite(Date.parse(window.start)) &&
          Number.isFinite(Date.parse(window.end))) {
        const computedDuration = round3(
          (Date.parse(window.end) - Date.parse(window.start)) / 1000,
        );
        if (Math.abs(computedDuration - window.durationSeconds) > 0.01) {
          errors.push(
            `report.metadata.observationWindow.durationSeconds (${window.durationSeconds}) must match wall-clock start/end (${computedDuration}s)`,
          );
        }
      }
      if (window.durationSeconds > SOAK_BOUNDED_SOAK_MAX_SECONDS + 300) {
        errors.push(
          `bounded-soak actual duration ${window.durationSeconds}s exceeds bounded maximum plus grace tolerance`,
        );
      }
      if (window.durationSeconds < SOAK_BOUNDED_SOAK_MIN_SECONDS) {
        errors.push(
          `bounded-soak actual duration ${window.durationSeconds}s must cover at least ${SOAK_BOUNDED_SOAK_MIN_SECONDS}s`,
        );
      }
    }
  }

  // Frame samples with timestamps (the protocol's frame records).
  let framesMissing = false;
  let observationInvalid = false;
  const frameSamples = report.frameSamples;
  let frameValuesValid = true;
  if (!Array.isArray(frameSamples)) {
    errors.push(
      "report.frameSamples must be an array of {timestampSeconds, frameMs} real protocol frames",
    );
    framesMissing = true;
    observationInvalid = true;
    frameValuesValid = false;
  } else {
    framesMissing = frameSamples.length === 0;
    let lastTimestamp = -Infinity;
    frameSamples.forEach((sample, index) => {
      const at = `report.frameSamples[${index}]`;
      if (!isRecord(sample)) {
        errors.push(`${at} must be an object`);
        observationInvalid = true;
        frameValuesValid = false;
        return;
      }
      const keys = Object.keys(sample);
      if (!Object.hasOwn(sample, "timestampSeconds") ||
          !Object.hasOwn(sample, "frameMs")) {
        errors.push(`${at} must have timestampSeconds and frameMs`);
        observationInvalid = true;
        frameValuesValid = false;
        return;
      }
      if (keys.some(key => !["timestampSeconds", "frameMs"].includes(key))) {
        errors.push(`${at} has unknown keys`);
        observationInvalid = true;
        frameValuesValid = false;
      }
      if (!isNonNegativeNumber(sample.timestampSeconds)) {
        errors.push(`${at}.timestampSeconds must be a non-negative finite number`);
        observationInvalid = true;
        frameValuesValid = false;
      } else if (sample.timestampSeconds < lastTimestamp) {
        errors.push(
          `${at}.timestampSeconds (${sample.timestampSeconds}) must be monotonic; previous ${lastTimestamp}`,
        );
        observationInvalid = true;
      } else {
        lastTimestamp = sample.timestampSeconds;
      }
      if (!isPositiveNumber(sample.frameMs)) {
        errors.push(`${at}.frameMs must be a positive finite number`);
        observationInvalid = true;
        frameValuesValid = false;
      }
    });
  }
  if (Array.isArray(report.frameMsSamples)) {
    if (report.frameMsSamples.length !== (frameSamples?.length ?? 0)) {
      errors.push(
        "report.frameMsSamples length must match report.frameSamples length",
      );
      observationInvalid = true;
    } else {
      report.frameMsSamples.forEach((value, index) => {
        if (!isPositiveNumber(value)) {
          errors.push(
            `report.frameMsSamples[${index}] must be a positive finite number`,
          );
          observationInvalid = true;
          frameValuesValid = false;
        } else if (frameSamples?.[index]?.frameMs !== value) {
          errors.push(
            `report.frameMsSamples[${index}] must match frameSamples[${index}].frameMs`,
          );
          observationInvalid = true;
        }
      });
    }
  }
  if (isNonNegativeInteger(report.framesAttempted) &&
      report.framesAttempted !== (frameSamples?.length ?? 0)) {
    errors.push("report.framesAttempted must equal frameSamples length");
    observationInvalid = true;
  }
  if (gpuOffscreen) {
    if (report.framesRendered !== (frameSamples?.length ?? 0)) {
      errors.push("report.framesRendered must equal frameSamples length");
      observationInvalid = true;
    }
  } else {
    if (isNonNegativeInteger(report.framesPresented) &&
        report.framesPresented !== (frameSamples?.length ?? 0)) {
      errors.push("report.framesPresented must equal frameSamples length");
      observationInvalid = true;
    }
    if (report.framesAttempted !== report.framesPresented) {
      errors.push("report.framesAttempted must equal report.framesPresented");
    }
  }
  if (isRecord(report.frameSummary) &&
      report.frameSummary.count !== (frameSamples?.length ?? 0)) {
    errors.push(
      "report.frameSummary.count must equal the real frame sample count",
    );
    observationInvalid = true;
  }
  if (framesMissing) {
    errors.push("bounded-soak report contains no real frame samples");
  }

  // Real process RSS memory samples.
  let memoryMissing = false;
  const memorySamples = report.memorySamples;
  let memoryValuesValid = true;
  if (!Array.isArray(memorySamples)) {
    errors.push("report.memorySamples must be an array of real RSS samples");
    memoryMissing = true;
    observationInvalid = true;
    memoryValuesValid = false;
  } else {
    memoryMissing = memorySamples.length === 0;
    let lastTimestamp = -Infinity;
    memorySamples.forEach((sample, index) => {
      const at = `report.memorySamples[${index}]`;
      if (!isRecord(sample)) {
        errors.push(`${at} must be an object`);
        observationInvalid = true;
        memoryValuesValid = false;
        return;
      }
      if (Object.keys(sample).some(key =>
        !["timestampSeconds", "value", "source"].includes(key))) {
        errors.push(`${at} has unknown keys`);
        observationInvalid = true;
      }
      if (!Object.hasOwn(sample, "timestampSeconds") ||
          !Object.hasOwn(sample, "value") ||
          !Object.hasOwn(sample, "source")) {
        errors.push(`${at} must have timestampSeconds, value, and source`);
        observationInvalid = true;
        memoryValuesValid = false;
        return;
      }
      if (!isNonNegativeNumber(sample.timestampSeconds)) {
        errors.push(`${at}.timestampSeconds must be a non-negative finite number`);
        observationInvalid = true;
        memoryValuesValid = false;
      } else if (sample.timestampSeconds < lastTimestamp) {
        errors.push(
          `${at}.timestampSeconds (${sample.timestampSeconds}) must be monotonic; previous ${lastTimestamp}`,
        );
        observationInvalid = true;
      } else {
        lastTimestamp = sample.timestampSeconds;
      }
      if (!Number.isSafeInteger(sample.value) || sample.value <= 0) {
        errors.push(`${at}.value must be a positive safe-integer RSS byte count`);
        observationInvalid = true;
        memoryValuesValid = false;
      }
      if (sample.source !== "rss") {
        errors.push(`${at}.source must be "rss" for a real-process RSS sample`);
        observationInvalid = true;
        memoryValuesValid = false;
      }
    });
    if (!memoryMissing && memorySamples.length < 2) {
      errors.push("bounded-soak report requires at least two valid RSS memory samples");
      observationInvalid = true;
      memoryValuesValid = false;
    }
  }
  if (memoryMissing) {
    errors.push("bounded-soak report contains no real RSS memory samples");
  }
  if (isRecord(report.memorySummary)) {
    if (report.memorySummary.source !== "rss") {
      errors.push('report.memorySummary.source must be "rss" for bounded-soak');
      observationInvalid = true;
    }
    if (memoryValuesValid && memorySamples.length >= 2) {
      const first = memorySamples[0].value;
      const last = memorySamples.at(-1).value;
      const expectedGrowth = round3(last - first);
      if (report.memorySummary.first !== first ||
          report.memorySummary.last !== last ||
          report.memorySummary.growth !== expectedGrowth) {
        errors.push(
          `report.memorySummary must match computed RSS first=${first}, last=${last}, growth=${expectedGrowth}`,
        );
        observationInvalid = true;
      }
    }
  }

  // Window coverage uses the real protocol frame/memory timestamps. Never
  // infer coverage from requested duration alone.
  let computedWindowAssessment = null;
  if (config && isPositiveNumber(window?.requestedDurationSeconds) &&
      isPositiveNumber(window?.timeoutGraceSeconds) &&
      isPositiveNumber(window?.durationSeconds)) {
    const frameTimes = Array.isArray(frameSamples)
      ? frameSamples
        .filter(sample => isRecord(sample) &&
          isNonNegativeNumber(sample.timestampSeconds))
        .map(sample => ({ timestampSeconds: sample.timestampSeconds }))
      : [];
    const memoryTimes = Array.isArray(memorySamples)
      ? memorySamples
        .filter(sample => isRecord(sample) &&
          isNonNegativeNumber(sample.timestampSeconds))
        .map(sample => ({ timestampSeconds: sample.timestampSeconds }))
      : [];
    const assessment = assessBoundedSoakWindow({
      frames: frameTimes,
      memorySamples: memoryTimes,
      requestedDurationSeconds: config.durationSeconds,
      actualDurationSeconds: window.durationSeconds,
      graceSeconds: config.timeoutGraceSeconds,
    });
    computedWindowAssessment = assessment;
    windowErrors = assessment.errors;
    for (const error of windowErrors) {
      errors.push(`bounded-soak observation window: ${error}`);
    }
  }
  if (gpuOffscreen) {
    if (!isRecord(report.windowAssessment)) {
      errors.push(
        "report.windowAssessment must record the bounded GPU offscreen window verdict",
      );
    } else if (!computedWindowAssessment) {
      errors.push(
        "report.windowAssessment cannot be checked without valid config and observation timing",
      );
    } else {
      const recorded = report.windowAssessment;
      const expectedVerdict = computedWindowAssessment.covered
        ? "covered"
        : "not-covered";
      if (recorded.verdict !== expectedVerdict ||
          recorded.covered !== computedWindowAssessment.covered ||
          !Array.isArray(recorded.errors) ||
          JSON.stringify(recorded.errors) !==
            JSON.stringify(computedWindowAssessment.errors)) {
        errors.push(
          "report.windowAssessment must match recomputed coverage verdict and errors",
        );
      }
    }
  }

  // Bounded-soak events are protocol/harness observations. Every real event
  // must carry node/reason and monotonic timestamps; crashes/terminations/
  // non-zero exits can never be a passed observation.
  let eventFailure = false;
  const maximumEventTime =
    (isPositiveNumber(window?.requestedDurationSeconds)
      ? window.requestedDurationSeconds
      : 0) +
    (isPositiveNumber(window?.timeoutGraceSeconds)
      ? window.timeoutGraceSeconds
      : 0) +
    SOAK_BOUNDED_SOAK_KILL_ESCALATION_SECONDS +
    SOAK_BOUNDED_SOAK_END_TOLERANCE_SECONDS;
  if (Array.isArray(report.events)) {
    let lastTimestamp = -Infinity;
    report.events.forEach((event, index) => {
      const at = `report.events[${index}]`;
      if (!isRecord(event)) return;
      const allowedKeys = [
        "kind", "timestampSeconds", "node", "reason", "frameIndex",
        "exitCode", "rendererPath", "signal",
      ];
      for (const key of Object.keys(event)) {
        if (!allowedKeys.includes(key)) {
          errors.push(`${at} has unknown key "${key}"`);
        }
      }
      if (!["crash", "non-zero-exit", "cpu-fallback", "dropped-present",
            "failed-present", "gpu-device-lost", "termination"].includes(event.kind)) {
        errors.push(
          `${at}.kind must be a real bounded-soak lifecycle/presentation event`,
        );
      }
      if (!isNonEmptyString(event.node)) {
        errors.push(`${at}.node must be a non-empty protocol node`);
      }
      if (!isNonEmptyString(event.reason)) {
        errors.push(`${at}.reason must be a non-empty observed reason`);
      }
      if (isNonNegativeNumber(event.timestampSeconds)) {
        if (event.timestampSeconds > maximumEventTime) {
          errors.push(
            `${at}.timestampSeconds (${event.timestampSeconds}) exceeds the bounded observation tolerance (${maximumEventTime}s)`,
          );
        }
        if (event.timestampSeconds < lastTimestamp) {
          errors.push(
            `${at}.timestampSeconds must be monotonic; previous ${lastTimestamp}`,
          );
        } else {
          lastTimestamp = event.timestampSeconds;
        }
      }
      if (event.kind === "crash" || event.kind === "non-zero-exit" ||
          event.kind === "termination") {
        eventFailure = true;
        errors.push(
          `${at}.kind "${event.kind}" cannot be part of a bounded-soak observation`,
        );
      }
    });
  }
  if (eventCounts?.crashes > 0 || eventCounts?.terminations > 0 ||
      eventCounts?.nonZeroExits > 0) {
    eventFailure = true;
  }
  if (eventFailure) terminalFailure = true;
  if (report.status === "passed" && terminalFailure) {
    errors.push(
      "bounded-soak passed observation must have exit 0, no crash, no termination, no non-zero exit, and an unmalformed protocol",
    );
  }
  if (meta.backend === "cpu" &&
      (eventCounts?.deviceLoss > 0 || eventCounts?.cpuFallbacks > 0)) {
    errors.push(
      "bounded-soak CPU workload cannot claim GPU device loss or CPU fallback events",
    );
  }
  if (gpuOffscreen &&
      (eventCounts?.droppedPresents > 0 ||
       eventCounts?.failedPresents > 0 ||
       eventCounts?.deviceLoss > 0 ||
       eventCounts?.cpuFallbacks > 0)) {
    errors.push(
      "GPU offscreen bounded soak must not record dropped/failed presentation, GPU device loss, or CPU fallback observations",
    );
    terminalFailure = true;
  }

  // Honest capability map. Real frame/RSS/exit observations may be observed;
  // real-window presentation and physical GPU stay unknown in this protocol.
  if (isRecord(report.capabilities)) {
    const expectedCapabilities = {
      "crash-termination":
        meta.workload?.spawned === true && !meta.workload?.spawnError
          ? "observed"
          : "unknown",
      "dropped-present": !gpuOffscreen &&
          (eventCounts?.droppedPresents ?? 0) > 0
        ? "observed" : "unknown",
      "failed-present": !gpuOffscreen &&
          (eventCounts?.failedPresents ?? 0) > 0
        ? "observed" : "unknown",
      "gpu-device-loss": !gpuOffscreen && (eventCounts?.deviceLoss ?? 0) > 0
        ? "observed" : "unknown",
      "cpu-fallback": !gpuOffscreen && (eventCounts?.cpuFallbacks ?? 0) > 0
        ? "observed" : "unknown",
      "memory-growth": (memorySamples?.length ?? 0) >= 2
        ? "observed" : "unknown",
      "frame-timing": (frameSamples?.length ?? 0) > 0
        ? "observed" : "unknown",
      "real-window-presentation": "unknown",
      "physical-gpu": "unknown",
    };
    for (const capability of SOAK_CAPABILITIES) {
      if (report.capabilities[capability] !== expectedCapabilities[capability]) {
        errors.push(
          `report.capabilities["${capability}"] must be "${expectedCapabilities[capability]}" for this bounded-soak observation`,
        );
      }
    }
  }

  // Claims must follow observed capabilities and never imply 72h or window/GPU
  // evidence this protocol did not observe.
  if (isRecord(report.summary) && Array.isArray(report.summary.claims)) {
    if (report.status !== "passed" && report.summary.claims.length > 0) {
      errors.push(
        "bounded-soak failed/unknown observation must not make stability claims",
      );
    }
    const allowedClaims = new Set();
    if (report.capabilities?.["frame-timing"] === "observed") {
      allowedClaims.add("frame-timing");
    }
    if (report.capabilities?.["memory-growth"] === "observed") {
      allowedClaims.add("bounded-memory-growth");
    }
    if (report.capabilities?.["crash-termination"] === "observed" &&
        !terminalFailure) {
      allowedClaims.add("crash-free");
    }
    if (report.capabilities?.["dropped-present"] === "observed" &&
        eventCounts?.droppedPresents === 0) {
      allowedClaims.add("no-dropped-presents");
    }
    if (report.capabilities?.["gpu-device-loss"] === "observed" &&
        eventCounts?.deviceLoss === 0) {
      allowedClaims.add("no-gpu-device-loss");
    }
    if (report.capabilities?.["cpu-fallback"] === "observed" &&
        eventCounts?.cpuFallbacks === 0) {
      allowedClaims.add("no-cpu-fallback");
    }
    for (const claim of report.summary.claims) {
      if (!allowedClaims.has(claim)) {
        errors.push(
          `report.summary claim "${claim}" is not supported by the observed bounded-soak capabilities`,
        );
      }
    }
  }
  if (report.status === "passed" && report.summary?.outcome !== "passed") {
    errors.push('bounded-soak passed status requires summary.outcome "passed"');
  }
  if (report.status !== "passed" && report.summary?.outcome !== report.status) {
    errors.push('bounded-soak summary.outcome must match report.status');
  }

  let outcome;
  if (terminalFailure) {
    outcome = "failed";
  } else if (framesMissing || memoryMissing) {
    outcome = "unknown";
  } else if (observationInvalid || windowErrors.length > 0) {
    outcome = "failed";
  } else if (errors.length === 0) {
    outcome = "passed";
  } else {
    outcome = "failed";
  }
  if (report.status !== outcome) {
    errors.push(
      `bounded-soak report.status must be "${outcome}" for the observed data, got "${report.status}"`,
    );
  }
  if (report.summary?.outcome !== outcome) {
    errors.push(
      `bounded-soak summary.outcome must be "${outcome}" for the observed data, got "${report.summary?.outcome}"`,
    );
  }
  return outcome;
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
  const boundedSoak = report.mode === "bounded-soak";
  const meta = report.metadata;
  const gpuOffscreen = isRecord(meta) &&
    meta.scenario === SOAK_GPU_OFFSCREEN_SCENARIO;
  const expectedBoundary = boundedSoak
    ? gpuOffscreen
      ? SOAK_BOUNDED_GPU_OFFSCREEN_BOUNDARY
      : SOAK_BOUNDED_SOAK_BOUNDARY
    : SOAK_EVIDENCE_BOUNDARY;
  if (report.evidenceBoundary !== expectedBoundary) {
    errors.push(`report.evidenceBoundary must be "${expectedBoundary}"`);
  }

  // Metadata: host, backend, scenario, build/revision, seed/config, window.
  if (!isRecord(meta)) {
    errors.push("report.metadata must be an object");
  } else {
    for (const key of [
      "host", "backend", "scenario", "build", "revision", "seed", "config",
    ]) {
      if (key === "seed") {
        if (boundedSoak) {
          if (Object.hasOwn(meta, "seed")) {
            errors.push(
              "report.metadata.seed must be omitted for bounded-soak evidence",
            );
          }
        } else if (!isPositiveInteger(meta.seed)) {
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
    if (gpuOffscreen) {
      if (report.mode !== "bounded-soak") {
        errors.push(
          'report.metadata.scenario "gpu-offscreen" is valid only in bounded-soak mode',
        );
      }
      if (meta.backend !== "vulkan") {
        errors.push(
          'report.metadata.scenario "gpu-offscreen" requires backend "vulkan"',
        );
      }
      if (meta.rendererPath !== "vulkan") {
        errors.push(
          'report.metadata.scenario "gpu-offscreen" requires rendererPath "vulkan"',
        );
      }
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
  if (gpuOffscreen) {
    validateGpuOffscreenPresentationFields(report, errors);
  } else {
    if (!isNonNegativeInteger(report.framesPresented)) {
      errors.push("report.framesPresented must be a non-negative integer");
    }
    if (!isNonNegativeInteger(report.droppedPresents)) {
      errors.push("report.droppedPresents must be a non-negative integer");
    }
    if (!isNonNegativeInteger(report.failedPresents)) {
      errors.push("report.failedPresents must be a non-negative integer");
    }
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
    if (gpuOffscreen) {
      for (const capability of [
        "dropped-present",
        "failed-present",
        "gpu-device-loss",
        "cpu-fallback",
        "real-window-presentation",
        "physical-gpu",
      ]) {
        if (report.capabilities[capability] === "observed") {
          errors.push(
            `report.capabilities["${capability}"] must stay unknown for a GPU offscreen bounded soak`,
          );
        }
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
    } else if (report.summary.boundary !== expectedBoundary) {
      errors.push(`report.summary.boundary must be "${expectedBoundary}"`);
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
        if (gpuOffscreen && isForbiddenGpuOffscreenClaim(claim)) {
          errors.push(
            `report.summary.claims must not make the GPU offscreen-incompatible claim "${claim}"`,
          );
        }
      }
      if (report.summary.claims.includes("72h-stable")) {
        errors.push('report.summary.claims must not include "72h-stable"');
      }
    }
    if (gpuOffscreen) {
      for (const key of [
        "presentMs",
        "hardwareGpu",
        "physicalDesktopL3",
        "gatePass",
        "superiority",
        "promotion",
        "performancePromotion",
      ]) {
        if (Object.hasOwn(report.summary, key)) {
          errors.push(
            `report.summary.${key} must not be present for a GPU offscreen bounded soak`,
          );
        }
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
  if (report.mode === "bounded-soak" && report.resultKind !== "bounded-soak") {
    errors.push(
      `bounded-soak report.resultKind must be "bounded-soak", got "${report.resultKind}"`,
    );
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

  if (report.mode === "bounded-soak") {
    validateBoundedSoakEvidence(report, errors, eventCounts, warnings);
  }

  if (errors.length === 0 && report.status === "passed" &&
      report.resultKind !== "bounded-smoke" && report.mode !== "bounded-soak") {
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
  "Usage: node tools/soak/validate.mjs [--expect-mode bounded-smoke|bounded-soak|soak] [--config] <report.json> [...]\n" +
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
