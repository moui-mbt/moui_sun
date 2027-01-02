#!/usr/bin/env node
// Parse independent Android IME proof logcat captures and emit the bounded
// aggregate report. Partial, duplicated, out-of-order, malformed, or failed
// runs fail closed instead of being synthesized into a pass.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import {
  ALL_FALSE_CLAIMS,
  AGGREGATE_KIND,
  CHECKSUM_ALGORITHM,
  CHECKSUM_SCOPE,
  EMPTY_SKIP_CLEANUP,
  PASSED_BOUNDARY,
  PASSED_CLAIMS,
  PASSED_CLEANUP,
  PASSED_STAGE,
  PLATFORM,
  REPORT_SCHEMA_VERSION,
  REQUIRED_RUNS,
  SKIPPED_BOUNDARY,
  canonicalJson,
  fnv1a64,
  repeatIdentityFor,
} from "./report-schema.mjs";
import { validateAggregateReport } from "./validate-report.mjs";

const TAG_MARKER = "MOUI_ANDROID_IME_PROOF:";
const CHUNK_PREFIX = "CHUNKS|";
const MAX_CHUNK_COUNT = 32;
const MAX_CHUNK_LENGTH = 1024;
const MAX_REPORT_LENGTH = 32768;
const MAX_REASON_LENGTH = 400;

export class ImeLogParseError extends Error {
  constructor(message) {
    super(message);
    this.name = "ImeLogParseError";
  }
}

function boundedReason(value, fallback) {
  if (typeof value !== "string" || value.trim().length === 0) {
    return fallback;
  }
  const compact = value.replace(/\r?\n/g, " ").replace(/\r/g, " ").trim();
  return compact.length > MAX_REASON_LENGTH
    ? compact.slice(0, MAX_REASON_LENGTH)
    : compact;
}

function taggedPayload(line) {
  const marker = line.indexOf(TAG_MARKER);
  if (marker < 0) {
    return null;
  }
  let payload = line.slice(marker + TAG_MARKER.length);
  if (payload.startsWith(" ")) {
    payload = payload.slice(1);
  }
  if (payload.endsWith("\r")) {
    payload = payload.slice(0, -1);
  }
  return payload;
}

function parseJsonReport(payload, label) {
  if (payload.length === 0 || payload.length > MAX_REPORT_LENGTH) {
    throw new ImeLogParseError(`${label} payload is empty or exceeds its bound`);
  }
  let report;
  try {
    report = JSON.parse(payload);
  } catch (error) {
    throw new ImeLogParseError(
      `${label} JSON is malformed: ${error.message}`,
    );
  }
  if (report === null || typeof report !== "object" || Array.isArray(report)) {
    throw new ImeLogParseError(`${label} JSON is not a report object`);
  }
  return report;
}

export function parseLogcatReport(logcat) {
  if (typeof logcat !== "string" || logcat.length === 0) {
    throw new ImeLogParseError("IME proof logcat capture is empty");
  }
  const candidates = [];
  let activeChunks = null;
  let activeCount = null;
  let activeRun = null;

  for (const rawLine of logcat.split("\n")) {
    const payload = taggedPayload(rawLine);
    if (payload === null) {
      continue;
    }
    if (payload.startsWith(CHUNK_PREFIX)) {
      const match = payload.match(/^CHUNKS\|(\d+)\|(\d+)\|([\s\S]*)$/);
      if (match === null) {
        throw new ImeLogParseError("tagged chunk record is malformed");
      }
      const count = Number(match[1]);
      const index = Number(match[2]);
      const chunk = match[3];
      if (
        !Number.isInteger(count) ||
        count < 1 ||
        count > MAX_CHUNK_COUNT ||
        !Number.isInteger(index) ||
        index < 1 ||
        index > count ||
        chunk.length === 0 ||
        chunk.length > MAX_CHUNK_LENGTH
      ) {
        throw new ImeLogParseError("tagged chunk header or payload is out of bounds");
      }
      if (activeChunks === null) {
        if (index !== 1) {
          throw new ImeLogParseError(
            `tagged chunk sequence starts at ${index}, expected 1`,
          );
        }
        activeChunks = [];
        activeCount = count;
        activeRun = candidates.length;
      } else if (index !== activeChunks.length + 1) {
        throw new ImeLogParseError(
          `tagged chunk sequence expected ${activeChunks.length + 1}, got ${index}`,
        );
      } else if (count !== activeCount) {
        throw new ImeLogParseError("tagged chunk count changed within one report");
      }
      activeChunks.push(chunk);
      if (activeChunks.length > MAX_REPORT_LENGTH) {
        throw new ImeLogParseError("assembled chunked report exceeds its bound");
      }
      if (index === count) {
        candidates.push(
          parseJsonReport(
            activeChunks.join(""),
            `tagged chunked report ${activeRun + 1}`,
          ),
        );
        activeChunks = null;
        activeCount = null;
        activeRun = null;
      }
      continue;
    }
    if (activeChunks !== null) {
      throw new ImeLogParseError(
        "tagged chunk sequence was interrupted before completion",
      );
    }
    if (!payload.startsWith("{")) {
      throw new ImeLogParseError(
        "tagged report payload is neither a JSON object nor a bounded chunk sequence",
      );
    }
    candidates.push(
      parseJsonReport(payload, `tagged full report ${candidates.length + 1}`),
    );
  }

  if (activeChunks !== null) {
    throw new ImeLogParseError(
      `tagged chunk report is incomplete: received ${activeChunks.length} of ${activeCount} chunks`,
    );
  }
  if (candidates.length === 0) {
    throw new ImeLogParseError("logcat capture contains no tagged IME proof report");
  }
  if (candidates.length !== 1) {
    throw new ImeLogParseError(
      `logcat capture contains ${candidates.length} tagged reports; exactly one independent report is required`,
    );
  }
  return candidates[0];
}

function normalizeAccelerationMode(value) {
  return ["kvm", "tcg-software", "unknown"].includes(value) ? value : "unknown";
}

function normalizeEmulatorApi(value) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 28 ? parsed : null;
}

function normalizeEmulatorImage(value) {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

function aggregateBase(metadata) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: AGGREGATE_KIND,
    platform: PLATFORM,
    accelerationMode: normalizeAccelerationMode(metadata.accelerationMode),
    emulatorApi: normalizeEmulatorApi(metadata.emulatorApi),
    emulatorImage: normalizeEmulatorImage(metadata.emulatorImage),
    requiredRunCount: REQUIRED_RUNS,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksumScope: CHECKSUM_SCOPE,
  };
}

export function buildAggregateSkip(metadata, stage, reason) {
  return {
    ...aggregateBase(metadata),
    status: "skipped",
    evidenceBoundary: SKIPPED_BOUNDARY,
    stage,
    reason: boundedReason(
      reason,
      "Android InputConnection IME runtime proof prerequisites were unavailable",
    ),
    runCount: 0,
    runIds: [],
    runs: [],
    observation: null,
    checksum: null,
    repeatIdentity: null,
    claims: { ...ALL_FALSE_CLAIMS },
    cleanup: { ...EMPTY_SKIP_CLEANUP },
  };
}

function buildFailedAggregate(metadata, reports, reason) {
  const runIds = reports.map((report, index) =>
    report && typeof report.runId === "string"
      ? report.runId
      : `unparsed-run-${index + 1}`,
  );
  return {
    ...aggregateBase(metadata),
    status: "failed",
    evidenceBoundary: PASSED_BOUNDARY,
    stage: PASSED_STAGE,
    reason: boundedReason(
      reason,
      "independent Android InputConnection IME runs did not validate",
    ),
    runCount: REQUIRED_RUNS,
    runIds,
    runs: reports,
    observation: null,
    checksum: null,
    repeatIdentity: null,
    claims: { ...ALL_FALSE_CLAIMS },
    cleanup: { ...EMPTY_SKIP_CLEANUP },
  };
}

export function buildAggregateFromReports(metadata, reports) {
  if (
    !Array.isArray(reports) ||
    reports.length !== REQUIRED_RUNS ||
    reports.some((report) => report === null)
  ) {
    return buildFailedAggregate(
      metadata,
      Array.isArray(reports) ? reports : [],
      "one or more independent tagged Android InputConnection IME run reports are missing or malformed",
    );
  }

  const runIds = reports.map((report) =>
    typeof report.runId === "string" ? report.runId : "unparsed-run",
  );
  const bothPassed = reports.every((report) => report.status === "passed");
  const bothSkipped = reports.every((report) => report.status === "skipped");

  if (bothPassed) {
    const observation = reports[0].observation;
    const checksum =
      observation !== null &&
      typeof observation === "object" &&
      !Array.isArray(observation)
        ? fnv1a64(canonicalJson(observation))
        : null;
    const repeatIdentity =
      checksum === null ? null : repeatIdentityFor(checksum);
    return {
      ...aggregateBase(metadata),
      status: "passed",
      evidenceBoundary: PASSED_BOUNDARY,
      stage: PASSED_STAGE,
      reason: null,
      runCount: REQUIRED_RUNS,
      runIds,
      runs: reports,
      observation,
      checksum,
      repeatIdentity,
      claims: { ...PASSED_CLAIMS },
      cleanup:
        reports[0].cleanup !== null &&
        typeof reports[0].cleanup === "object" &&
        !Array.isArray(reports[0].cleanup)
          ? { ...reports[0].cleanup }
          : { ...EMPTY_SKIP_CLEANUP },
    };
  }

  if (bothSkipped) {
    return {
      ...aggregateBase(metadata),
      status: "skipped",
      evidenceBoundary: SKIPPED_BOUNDARY,
      stage: reports[0].stage,
      reason: reports[0].reason,
      runCount: REQUIRED_RUNS,
      runIds,
      runs: reports,
      observation: null,
      checksum: null,
      repeatIdentity: null,
      claims: { ...ALL_FALSE_CLAIMS },
      cleanup:
        reports[0].cleanup !== null &&
        typeof reports[0].cleanup === "object" &&
        !Array.isArray(reports[0].cleanup)
          ? { ...reports[0].cleanup }
          : { ...EMPTY_SKIP_CLEANUP },
    };
  }

  return buildFailedAggregate(
    metadata,
    reports,
    "independent Android InputConnection IME runs were not both passed or both honestly skipped",
  );
}

export function buildAggregateFromLogcats(metadata, logcats) {
  const reports = [];
  const parseErrors = [];
  logcats.forEach((logcat, index) => {
    if (typeof logcat !== "string" || logcat.length === 0) {
      reports.push(null);
      parseErrors.push(`run ${index + 1} logcat capture is missing or empty`);
      return;
    }
    try {
      reports.push(parseLogcatReport(logcat));
    } catch (error) {
      reports.push(null);
      parseErrors.push(`run ${index + 1}: ${error.message}`);
    }
  });
  if (parseErrors.length > 0) {
    return buildFailedAggregate(
      metadata,
      reports,
      parseErrors.join("; "),
    );
  }
  return buildAggregateFromReports(metadata, reports);
}

export function parseWriterArguments(argv) {
  const result = {
    output: null,
    mode: null,
    stage: null,
    reason: null,
    accelerationMode: "unknown",
    emulatorApi: null,
    emulatorImage: null,
    runLogs: [],
    runOutputDir: null,
  };
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index];
    const next = () => {
      if (index + 1 >= argv.length) {
        throw new Error(`${argument} requires a value`);
      }
      return argv[++index];
    };
    switch (argument) {
      case "--output":
        result.output = next();
        break;
      case "--mode":
        result.mode = next();
        break;
      case "--stage":
        result.stage = next();
        break;
      case "--reason":
        result.reason = next();
        break;
      case "--acceleration-mode":
        result.accelerationMode = next();
        break;
      case "--emulator-api":
        result.emulatorApi = next();
        break;
      case "--emulator-image":
        result.emulatorImage = next();
        break;
      case "--run-log":
        result.runLogs.push(next());
        break;
      case "--run-output-dir":
        result.runOutputDir = next();
        break;
      default:
        throw new Error(`unknown argument ${argument}`);
    }
  }
  return result;
}

function main(argv = process.argv.slice(2)) {
  let args;
  try {
    args = parseWriterArguments(argv);
  } catch (error) {
    console.error(`Android IME proof writer arguments are invalid: ${error.message}`);
    process.exit(1);
  }
  if (!args.output || !["runs", "skip"].includes(args.mode)) {
    console.error(
      "usage: write-ime-proof.mjs --output <path> --mode runs|skip ...",
    );
    process.exit(1);
  }
  const metadata = {
    accelerationMode: args.accelerationMode,
    emulatorApi: args.emulatorApi,
    emulatorImage: args.emulatorImage,
  };
  let aggregate;
  if (args.mode === "skip") {
    aggregate = buildAggregateSkip(metadata, args.stage, args.reason);
  } else {
    if (args.runLogs.length !== REQUIRED_RUNS) {
      aggregate = buildFailedAggregate(
        metadata,
        [],
        `expected exactly ${REQUIRED_RUNS} --run-log captures, got ${args.runLogs.length}`,
      );
    } else {
      const logcats = args.runLogs.map((path) => {
        try {
          return readFileSync(path, "utf8");
        } catch (error) {
          return "";
        }
      });
      aggregate = buildAggregateFromLogcats(metadata, logcats);
      if (
        args.runOutputDir &&
        aggregate.runs.every(
          (run) =>
            run !== null &&
            typeof run === "object" &&
            !Array.isArray(run),
        )
      ) {
        mkdirSync(args.runOutputDir, { recursive: true });
        aggregate.runs.forEach((run, index) => {
          writeFileSync(
            `${args.runOutputDir}/ime-run-${index + 1}.json`,
            `${JSON.stringify(run, null, 2)}\n`,
          );
        });
      }
    }
  }

  mkdirSync(args.output.replace(/[/\\][^/\\]+$/, "") || ".", { recursive: true });
  writeFileSync(args.output, `${JSON.stringify(aggregate, null, 2)}\n`);
  const errors = validateAggregateReport(aggregate);
  if (errors.length > 0) {
    console.error("Android InputConnection IME proof report is invalid:");
    for (const error of errors) {
      console.error(`  - ${error}`);
    }
    process.exit(1);
  }
  if (aggregate.status === "passed") {
    console.log(
      `Android emulator InputConnection IME proof PASSED: runs=${aggregate.runCount} checksum=${aggregate.checksum} repeatIdentity=${aggregate.repeatIdentity} accelerationMode=${aggregate.accelerationMode} emulatorApi=${aggregate.emulatorApi}`,
    );
  } else {
    console.log(
      `Android InputConnection IME proof honest SKIP: stage=${aggregate.stage}; ${aggregate.reason}`,
    );
  }
  process.exit(0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}

export { main };
