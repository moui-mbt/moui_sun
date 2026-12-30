// JSONL stdout protocol shared by real bounded-soak workloads and the harness.
//
// Every emitted line is a JSON object with an exact key set. Malformed lines,
// unknown types, unknown keys, non-monotonic timestamps, and non-positive
// frame/ memory values are errors. The parser never fills missing values.

import {
  SOAK_BOUNDED_SOAK_END_TOLERANCE_SECONDS,
  SOAK_BOUNDED_SOAK_KILL_ESCALATION_SECONDS,
  SOAK_BOUNDED_SOAK_START_TOLERANCE_SECONDS,
  SOAK_PROTOCOL_EVENT_TYPES,
  SOAK_PROTOCOL_FRAME_TYPE,
  SOAK_PROTOCOL_MEMORY_TYPE,
  SOAK_RENDERER_PATHS,
} from "./report_schema.mjs";

const isRecord = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isFiniteNumber = value => typeof value === "number" && Number.isFinite(value);
const isNonEmptyString = value =>
  typeof value === "string" && value.trim().length > 0;

function checkKeys(object, required, optional) {
  const allowed = new Set([...required, ...optional]);
  const keys = Object.keys(object);
  for (const key of required) {
    if (!Object.hasOwn(object, key)) return `missing key "${key}"`;
  }
  for (const key of keys) {
    if (!allowed.has(key)) return `unknown key "${key}"`;
  }
  return null;
}

export function parseWorkloadProtocol(text) {
  const frames = [];
  const memorySamples = [];
  const events = [];
  const errors = [];
  if (typeof text !== "string") {
    return {
      frames, memorySamples, events, lineCount: 0,
      errors: ["workload stdout was not text"], malformed: true,
    };
  }
  const lines = text.split("\n");
  if (lines.length > 0 && lines.at(-1) === "") lines.pop();
  let lastTimestamp = -Infinity;
  for (let index = 0; index < lines.length; index += 1) {
    const lineNumber = index + 1;
    const raw = lines[index].endsWith("\r")
      ? lines[index].slice(0, -1)
      : lines[index];
    if (raw.trim() === "") {
      errors.push(`line ${lineNumber}: empty line`);
      continue;
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      errors.push(`line ${lineNumber}: invalid JSON (${error.message})`);
      continue;
    }
    if (!isRecord(parsed)) {
      errors.push(`line ${lineNumber}: protocol line must be a JSON object`);
      continue;
    }
    if (typeof parsed.type !== "string") {
      errors.push(`line ${lineNumber}: "type" must be a string`);
      continue;
    }

    if (parsed.type === SOAK_PROTOCOL_FRAME_TYPE) {
      const keyError = checkKeys(
        parsed,
        ["type", "timestampSeconds", "frameMs"],
        [],
      );
      if (keyError) {
        errors.push(`line ${lineNumber}: ${keyError}`);
        continue;
      }
      if (!isFiniteNumber(parsed.timestampSeconds) ||
          parsed.timestampSeconds < 0) {
        errors.push(
          `line ${lineNumber}: timestampSeconds must be a non-negative finite number`,
        );
        continue;
      }
      if (!isFiniteNumber(parsed.frameMs) || parsed.frameMs <= 0) {
        errors.push(
          `line ${lineNumber}: frameMs must be a positive finite number`,
        );
        continue;
      }
      if (parsed.timestampSeconds < lastTimestamp) {
        errors.push(
          `line ${lineNumber}: timestampSeconds ${parsed.timestampSeconds} precedes previous ${lastTimestamp}`,
        );
        continue;
      }
      lastTimestamp = parsed.timestampSeconds;
      frames.push({
        timestampSeconds: parsed.timestampSeconds,
        frameMs: parsed.frameMs,
      });
      continue;
    }

    if (parsed.type === SOAK_PROTOCOL_MEMORY_TYPE) {
      const keyError = checkKeys(
        parsed,
        ["type", "timestampSeconds", "rssBytes"],
        [],
      );
      if (keyError) {
        errors.push(`line ${lineNumber}: ${keyError}`);
        continue;
      }
      if (!isFiniteNumber(parsed.timestampSeconds) ||
          parsed.timestampSeconds < 0) {
        errors.push(
          `line ${lineNumber}: timestampSeconds must be a non-negative finite number`,
        );
        continue;
      }
      if (!Number.isSafeInteger(parsed.rssBytes) || parsed.rssBytes <= 0) {
        errors.push(
          `line ${lineNumber}: rssBytes must be a positive safe integer`,
        );
        continue;
      }
      if (parsed.timestampSeconds < lastTimestamp) {
        errors.push(
          `line ${lineNumber}: timestampSeconds ${parsed.timestampSeconds} precedes previous ${lastTimestamp}`,
        );
        continue;
      }
      lastTimestamp = parsed.timestampSeconds;
      memorySamples.push({
        timestampSeconds: parsed.timestampSeconds,
        rssBytes: parsed.rssBytes,
      });
      continue;
    }

    if (SOAK_PROTOCOL_EVENT_TYPES.includes(parsed.type)) {
      const optional =
        parsed.type === "non-zero-exit" ? ["exitCode"] :
        parsed.type === "cpu-fallback" ? ["rendererPath"] :
        [];
      const keyError = checkKeys(
        parsed,
        ["type", "timestampSeconds", "node", "reason"],
        optional,
      );
      if (keyError) {
        errors.push(`line ${lineNumber}: ${keyError}`);
        continue;
      }
      if (!isFiniteNumber(parsed.timestampSeconds) ||
          parsed.timestampSeconds < 0) {
        errors.push(
          `line ${lineNumber}: timestampSeconds must be a non-negative finite number`,
        );
        continue;
      }
      if (!isNonEmptyString(parsed.node)) {
        errors.push(`line ${lineNumber}: node must be a non-empty string`);
        continue;
      }
      if (!isNonEmptyString(parsed.reason)) {
        errors.push(`line ${lineNumber}: reason must be a non-empty string`);
        continue;
      }
      if (parsed.type === "non-zero-exit" && parsed.exitCode !== undefined &&
          (!Number.isInteger(parsed.exitCode) || parsed.exitCode < 0)) {
        errors.push(
          `line ${lineNumber}: exitCode must be a non-negative integer`,
        );
        continue;
      }
      if (parsed.type === "cpu-fallback" && parsed.rendererPath !== undefined &&
          (!isNonEmptyString(parsed.rendererPath) ||
           !SOAK_RENDERER_PATHS.includes(parsed.rendererPath))) {
        errors.push(
          `line ${lineNumber}: rendererPath must be one of ${SOAK_RENDERER_PATHS.join(", ")}`,
        );
        continue;
      }
      if (parsed.timestampSeconds < lastTimestamp) {
        errors.push(
          `line ${lineNumber}: timestampSeconds ${parsed.timestampSeconds} precedes previous ${lastTimestamp}`,
        );
        continue;
      }
      lastTimestamp = parsed.timestampSeconds;
      events.push(parsed);
      continue;
    }

    errors.push(`line ${lineNumber}: unknown protocol type "${parsed.type}"`);
  }
  return {
    frames,
    memorySamples,
    events,
    lineCount: lines.length,
    errors,
    malformed: errors.length > 0,
  };
}

export function assessBoundedSoakWindow({
  frames,
  memorySamples,
  requestedDurationSeconds,
  actualDurationSeconds,
  graceSeconds,
}) {
  const errors = [];
  const timestamps = [
    ...frames.map(sample => sample.timestampSeconds),
    ...memorySamples.map(sample => sample.timestampSeconds),
  ];
  const startTolerance = SOAK_BOUNDED_SOAK_START_TOLERANCE_SECONDS;
  const endTolerance = SOAK_BOUNDED_SOAK_END_TOLERANCE_SECONDS;
  const killEscalation = SOAK_BOUNDED_SOAK_KILL_ESCALATION_SECONDS;
  const minimumActual = requestedDurationSeconds - startTolerance;
  const maximumActual =
    requestedDurationSeconds + graceSeconds + killEscalation + endTolerance;
  const maximumSampleTime =
    requestedDurationSeconds + graceSeconds + killEscalation + endTolerance;
  const minimumEndTime = requestedDurationSeconds - endTolerance;

  if (!isFiniteNumber(actualDurationSeconds) ||
      actualDurationSeconds < 0) {
    errors.push("actual wall-clock duration must be a non-negative finite number");
  } else {
    if (actualDurationSeconds < minimumActual) {
      errors.push(
        `actual wall-clock duration ${actualDurationSeconds}s is shorter than requested ${requestedDurationSeconds}s minus ${startTolerance}s tolerance`,
      );
    }
    if (actualDurationSeconds > maximumActual) {
      errors.push(
        `actual wall-clock duration ${actualDurationSeconds}s exceeds requested ${requestedDurationSeconds}s plus grace ${graceSeconds}s, kill escalation ${killEscalation}s, and ${endTolerance}s tolerance`,
      );
    }
  }
  if (timestamps.length === 0) {
    errors.push("no frame or memory observations are present");
  } else {
    const first = Math.min(...timestamps);
    const last = Math.max(...timestamps);
    if (first > startTolerance) {
      errors.push(
        `first sample timestamp ${first}s exceeds start tolerance ${startTolerance}s`,
      );
    }
    if (last < minimumEndTime) {
      errors.push(
        `last sample timestamp ${last}s does not reach requested ${requestedDurationSeconds}s minus ${endTolerance}s end tolerance`,
      );
    }
    if (last > maximumSampleTime) {
      errors.push(
        `last sample timestamp ${last}s exceeds requested ${requestedDurationSeconds}s plus grace ${graceSeconds}s, kill escalation ${killEscalation}s, and ${endTolerance}s tolerance`,
      );
    }
  }
  return { errors, covered: errors.length === 0 };
}
