#!/usr/bin/env node

import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  buildBoundedSoakReport,
  runBoundedWorkload,
} from "./bounded.mjs";
import { assessBoundedSoakWindow, parseWorkloadProtocol } from "./protocol.mjs";
import {
  boundedSoakDefaultConfig,
  parseArgs,
  resolveConfig,
  runBoundedSoak,
} from "./run.mjs";
import {
  SOAK_BOUNDED_SOAK_BOUNDARY,
  SOAK_BOUNDED_SOAK_DEFAULT_SECONDS,
  SOAK_BOUNDED_SOAK_KILL_ESCALATION_SECONDS,
  SOAK_BOUNDED_SOAK_MAX_SECONDS,
  SOAK_BOUNDED_SOAK_MIN_SECONDS,
  SOAK_BOUNDED_SOAK_SAMPLE_SOURCE,
  SOAK_CONFIG_KIND,
  SOAK_CONFIG_SCHEMA_VERSION,
  SOAK_EVIDENCE_BOUNDARY,
  SOAK_REPORT_KIND,
  SOAK_SCHEMA_VERSION,
  SOAK_WORKLOAD_PROTOCOL,
} from "./report_schema.mjs";
import { validateSoakConfig, validateSoakReport } from "./validate.mjs";

const runPath = fileURLToPath(new URL("./run.mjs", import.meta.url));
const validatorPath = fileURLToPath(new URL("./validate.mjs", import.meta.url));
const checkedInConfigPath = fileURLToPath(
  new URL("./bounded-soak.json", import.meta.url),
);
const testRevision = "0123456789abcdef0123456789abcdef01234567";

function runNodeCli(args) {
  return spawnSync(process.execPath, [runPath, ...args], {
    encoding: "utf8",
  });
}

function runValidatorCli(args) {
  return spawnSync(process.execPath, [validatorPath, ...args], {
    encoding: "utf8",
  });
}

function tempOut(prefix = "soak-bounded-") {
  return mkdtempSync(join(tmpdir(), prefix));
}

function testConfig(overrides = {}) {
  return boundedSoakDefaultConfig({
    durationSeconds: 60,
    timeoutGraceSeconds: 10,
    ...overrides,
  });
}

function hostLoadSnapshot(observedAt, unrelatedProcesses = []) {
  return {
    observedAt,
    loadAverage: [1.25, 0.75, 0.5],
    cpuCount: 8,
    memoryAvailableBytes: 8 * 1024 * 1024 * 1024,
    memoryTotalBytes: 16 * 1024 * 1024 * 1024,
    platform: "linux",
    arch: "x64",
    processListStatus: "observed",
    processListNote: null,
    unrelatedProcesses,
  };
}

function hostLoadDisclosure() {
  return {
    before: hostLoadSnapshot("2026-12-29T23:59:59.800Z", [
      {
        pid: 1234,
        cpuPercent: 0.5,
        memoryPercent: 0.3,
        command: "node",
        args: "unrelated-worker.js",
      },
    ]),
    during: hostLoadSnapshot("2026-12-30T00:00:30.000Z"),
    after: hostLoadSnapshot("2026-12-30T00:01:00.000Z"),
  };
}

// Synthetic unit-test fixture only. It is never checked-in evidence and
// never represents a real lab observation.
function validBoundedSoakReport() {
  const config = testConfig();
  return {
    schemaVersion: SOAK_SCHEMA_VERSION,
    kind: SOAK_REPORT_KIND,
    mode: "bounded-soak",
    resultKind: "bounded-soak",
    status: "passed",
    evidenceBoundary: SOAK_BOUNDED_SOAK_BOUNDARY,
    sampleSource: SOAK_BOUNDED_SOAK_SAMPLE_SOURCE,
    metadata: {
      host: "lab-host.example/linux/x64",
      backend: "cpu",
      scenario: "cpu-raster",
      rendererPath: "cpu",
      build: "moon-native-lab",
      revision: testRevision,
      config: JSON.stringify(config),
      workloadProtocol: SOAK_WORKLOAD_PROTOCOL,
      observationWindow: {
        start: "2026-12-30T00:00:00.000Z",
        end: "2026-12-30T00:01:00.000Z",
        durationSeconds: 60,
        requestedDurationSeconds: 60,
        timeoutGraceSeconds: 10,
        killEscalationSeconds: SOAK_BOUNDED_SOAK_KILL_ESCALATION_SECONDS,
      },
      hostLoad: hostLoadDisclosure(),
      workload: {
        command: "moon",
        args: [
          "run",
          "tools/soak/workload",
          "--target",
          "native",
          "--",
          "--duration-seconds",
          "60",
        ],
        spawned: true,
        pid: 4242,
        rawExitCode: 0,
        exitCode: 0,
        signal: null,
        timedOut: false,
        killEscalated: false,
        terminationSignalRequested: null,
        terminationRequestedAt: null,
        spawnError: null,
        stdoutOverflow: false,
        stderrTruncated: false,
      },
      protocol: {
        version: SOAK_WORKLOAD_PROTOCOL,
        lineCount: 7,
        malformed: false,
        errors: [],
      },
    },
    framesAttempted: 4,
    framesPresented: 4,
    droppedPresents: 0,
    failedPresents: 0,
    gpuDeviceLossEvents: 0,
    cpuFallbackEvents: 0,
    exitCode: 0,
    capabilities: {
      "crash-termination": "observed",
      "dropped-present": "unknown",
      "failed-present": "unknown",
      "gpu-device-loss": "unknown",
      "cpu-fallback": "unknown",
      "memory-growth": "observed",
      "frame-timing": "observed",
      "real-window-presentation": "unknown",
      "physical-gpu": "unknown",
    },
    frameMsSamples: [10, 12, 14, 16],
    frameSamples: [
      { timestampSeconds: 0.02, frameMs: 10 },
      { timestampSeconds: 30, frameMs: 12 },
      { timestampSeconds: 59.99, frameMs: 14 },
      { timestampSeconds: 60, frameMs: 16 },
    ],
    frameSummary: { count: 4, median: 13, p95: 16, min: 10, max: 16 },
    memorySamples: [
      { timestampSeconds: 0.01, value: 5000000, source: "rss" },
      { timestampSeconds: 30, value: 5020000, source: "rss" },
      { timestampSeconds: 60, value: 5050000, source: "rss" },
    ],
    memorySummary: {
      source: "rss",
      first: 5000000,
      last: 5050000,
      growth: 50000,
    },
    events: [],
    summary: {
      outcome: "passed",
      claims: ["crash-free", "frame-timing", "bounded-memory-growth"],
      longRunClaimed: false,
      claims72h: false,
      boundary: SOAK_BOUNDED_SOAK_BOUNDARY,
    },
  };
}

function cloneValidReport() {
  return structuredClone(validBoundedSoakReport());
}

function assertNoStatusMismatch(errors) {
  const text = errors.join("\n");
  assert.doesNotMatch(text, /report\.status must be/);
  assert.doesNotMatch(text, /summary\.outcome must be/);
}

function validRawObservation(config = testConfig()) {
  const protocolLines = [
    { type: "memory", timestampSeconds: 0.01, rssBytes: 5000000 },
    { type: "frame", timestampSeconds: 0.02, frameMs: 10 },
    { type: "frame", timestampSeconds: 30, frameMs: 12 },
    { type: "memory", timestampSeconds: 30.001, rssBytes: 5020000 },
    { type: "frame", timestampSeconds: 59.9, frameMs: 14 },
    { type: "frame", timestampSeconds: 60, frameMs: 16 },
    { type: "memory", timestampSeconds: 60.001, rssBytes: 5050000 },
  ];
  return {
    command: "moon",
    args: [
      "run",
      "tools/soak/workload",
      "--target",
      "native",
      "--",
      "--duration-seconds",
      "60",
    ],
    spawned: true,
    pid: 4242,
    rawExitCode: 0,
    signal: null,
    timedOut: false,
    killEscalated: false,
    terminationSignalRequested: null,
    terminationRequestedAt: null,
    spawnError: null,
    stdout: `${protocolLines.map(line => JSON.stringify(line)).join("\n")}\n`,
    stderr: "moon build warnings only\n",
    stdoutOverflow: false,
    stderrTruncated: false,
    exitCode: 0,
    window: {
      start: "2026-12-30T00:00:00.000Z",
      end: "2026-12-30T00:01:00.000Z",
      durationSeconds: 60,
    },
    hostLoad: hostLoadDisclosure(),
    config,
  };
}

test("checked-in bounded-soak config validates and keeps the bounded window", () => {
  const config = JSON.parse(readFileSync(checkedInConfigPath, "utf8"));
  const result = validateSoakConfig(config, { expectMode: "bounded-soak" });
  assert.deepEqual(result.errors, []);
  assert.equal(config.mode, "bounded-soak");
  assert.equal(config.kind, SOAK_CONFIG_KIND);
  assert.equal(config.schemaVersion, SOAK_CONFIG_SCHEMA_VERSION);
  assert.equal(config.durationSeconds, SOAK_BOUNDED_SOAK_DEFAULT_SECONDS);
  assert.ok(config.durationSeconds >= SOAK_BOUNDED_SOAK_MIN_SECONDS);
  assert.ok(config.durationSeconds <= SOAK_BOUNDED_SOAK_MAX_SECONDS);
  assert.ok(config.durationSeconds < 72 * 60 * 60);
  assert.equal(config.workloadProtocol, SOAK_WORKLOAD_PROTOCOL);
  assert.equal(config.boundary, SOAK_BOUNDED_SOAK_BOUNDARY);
  assert.equal(config.capabilities["real-window-presentation"], false);
  assert.equal(config.capabilities["physical-gpu"], false);

  const cli = runValidatorCli([
    "--expect-mode",
    "bounded-soak",
    "--config",
    checkedInConfigPath,
  ]);
  assert.equal(cli.status, 0, cli.stderr);
  assert.match(cli.stdout, /PASS:/);
});

test("bounded-soak config rejects unsafe bounds, synthetic seeds, and GPU claims", () => {
  const tooShort = testConfig({ durationSeconds: 59 });
  assert.match(
    validateSoakConfig(tooShort).errors.join("\n"),
    /requires durationSeconds >= 60/,
  );
  const tooLong = testConfig({ durationSeconds: 3601 });
  assert.match(
    validateSoakConfig(tooLong).errors.join("\n"),
    /durationSeconds must be <= 3600/,
  );
  const badGrace = testConfig({ timeoutGraceSeconds: 301 });
  assert.match(
    validateSoakConfig(badGrace).errors.join("\n"),
    /timeoutGraceSeconds must be <= 300/,
  );
  const wrongProtocol = testConfig({ workloadProtocol: "moui-sun-soak-jsonl-v0" });
  assert.match(
    validateSoakConfig(wrongProtocol).errors.join("\n"),
    /moui-sun-soak-jsonl-v1/,
  );
  const seeded = testConfig({ seed: 20261227, frames: 24 });
  const seededErrors = validateSoakConfig(seeded).errors.join("\n");
  assert.match(seededErrors, /config\.seed must be omitted/);
  assert.match(seededErrors, /config\.frames must be omitted/);
  const gpuClaims = testConfig({
    capabilities: {
      ...testConfig().capabilities,
      "physical-gpu": true,
      "real-window-presentation": true,
      "gpu-device-loss": true,
      "cpu-fallback": true,
    },
  });
  const gpuErrors = validateSoakConfig(gpuClaims).errors.join("\n");
  assert.match(gpuErrors, /physical-gpu.*must be false/);
  assert.match(gpuErrors, /real-window-presentation.*must be false/);
  assert.match(gpuErrors, /gpu-device-loss.*must be false/);
  assert.match(gpuErrors, /cpu-fallback.*must be false/);
  const wrongBoundary = testConfig({ boundary: SOAK_EVIDENCE_BOUNDARY });
  assert.match(
    validateSoakConfig(wrongBoundary).errors.join("\n"),
    /lab-only-real-process-bounded-soak-not-72h-observation/,
  );
});

test("complete bounded-soak report validates and keeps unknown capabilities honest", () => {
  const report = validBoundedSoakReport();
  const result = validateSoakReport(report, { expectMode: "bounded-soak" });
  assert.deepEqual(result.errors, []);
  assert.equal(result.normalized.mode, "bounded-soak");
  assert.equal(result.normalized.resultKind, "bounded-soak");
  assert.equal(result.normalized.evidenceBoundary, SOAK_BOUNDED_SOAK_BOUNDARY);
  assert.equal(result.normalized.sampleSource, SOAK_BOUNDED_SOAK_SAMPLE_SOURCE);
  assert.equal(result.normalized.capabilities["real-window-presentation"], "unknown");
  assert.equal(result.normalized.capabilities["physical-gpu"], "unknown");
  assert.equal(result.normalized.capabilities["gpu-device-loss"], "unknown");
  assert.equal(result.normalized.summary.claims72h, false);
  assert.equal(result.normalized.summary.longRunClaimed, false);
  assert.ok(!result.normalized.summary.claims.includes("72h-stable"));
});

test("validator CLI accepts a complete bounded-soak report and rejects wrong mode", () => {
  const dir = tempOut();
  try {
    const validPath = join(dir, "report.json");
    writeFileSync(validPath, JSON.stringify(validBoundedSoakReport(), null, 2));
    const valid = runValidatorCli([
      "--expect-mode",
      "bounded-soak",
      validPath,
    ]);
    assert.equal(valid.status, 0, valid.stderr);
    assert.match(valid.stdout, /PASS:/);

    const wrongExpect = runValidatorCli([
      "--expect-mode",
      "bounded-smoke",
      validPath,
    ]);
    assert.equal(wrongExpect.status, 1);
    assert.match(wrongExpect.stderr, /report\.mode must be "bounded-smoke"/);

    const invalidReport = cloneValidReport();
    invalidReport.resultKind = "soak";
    const invalidPath = join(dir, "invalid.json");
    writeFileSync(invalidPath, JSON.stringify(invalidReport, null, 2));
    const invalid = runValidatorCli([
      "--expect-mode",
      "bounded-soak",
      invalidPath,
    ]);
    assert.equal(invalid.status, 1);
    assert.match(invalid.stderr, /resultKind must be "bounded-soak"/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("bounded-soak report rejects wrong mode, boundary, seeds, and synthetic metadata", () => {
  const wrongResultKind = cloneValidReport();
  wrongResultKind.resultKind = "soak";
  assert.match(
    validateSoakReport(wrongResultKind).errors.join("\n"),
    /resultKind must be "bounded-soak"/,
  );

  const wrongBoundary = cloneValidReport();
  wrongBoundary.evidenceBoundary = SOAK_EVIDENCE_BOUNDARY;
  wrongBoundary.summary.boundary = SOAK_EVIDENCE_BOUNDARY;
  const boundaryErrors = validateSoakReport(wrongBoundary).errors.join("\n");
  assert.match(boundaryErrors, /report\.evidenceBoundary must be/);
  assert.match(boundaryErrors, /report\.summary\.boundary must be/);

  const seeded = cloneValidReport();
  seeded.metadata.seed = 20261227;
  assert.match(
    validateSoakReport(seeded).errors.join("\n"),
    /metadata\.seed must be omitted/,
  );

  const syntheticMetadata = cloneValidReport();
  syntheticMetadata.metadata.host = "deterministic";
  syntheticMetadata.metadata.build = "synthetic";
  syntheticMetadata.metadata.revision = "fake";
  syntheticMetadata.status = "failed";
  syntheticMetadata.summary.outcome = "failed";
  syntheticMetadata.summary.claims = [];
  const metadataErrors = validateSoakReport(syntheticMetadata).errors.join("\n");
  assert.match(metadataErrors, /metadata\.host must record the real host/);
  assert.match(metadataErrors, /metadata\.build must record the real host/);
  assert.match(metadataErrors, /metadata\.revision must record the real host/);

  const unknownHost = cloneValidReport();
  unknownHost.metadata.host = "unknown/linux/x64";
  unknownHost.status = "failed";
  unknownHost.summary.outcome = "failed";
  unknownHost.summary.claims = [];
  assert.match(
    validateSoakReport(unknownHost).errors.join("\n"),
    /metadata\.host must record the real host\/build\/revision, not "unknown\/linux\/x64"/,
  );

  const wrongConfig = cloneValidReport();
  wrongConfig.metadata.config = JSON.stringify(
    boundedSoakDefaultConfig({ mode: "bounded-smoke" }),
  );
  wrongConfig.status = "failed";
  wrongConfig.summary.outcome = "failed";
  wrongConfig.summary.claims = [];
  assert.match(
    validateSoakReport(wrongConfig).errors.join("\n"),
    /metadata\.config\.mode must be "bounded-soak"/,
  );
});

test("bounded-soak report rejects synthetic sample sources and non-RSS memory", () => {
  const syntheticSource = cloneValidReport();
  syntheticSource.sampleSource = "synthetic-fixture";
  syntheticSource.status = "failed";
  syntheticSource.summary.outcome = "failed";
  syntheticSource.summary.claims = [];
  assert.match(
    validateSoakReport(syntheticSource).errors.join("\n"),
    /sampleSource must be "real-process-stdout"/,
  );

  const allocated = cloneValidReport();
  allocated.memorySamples.forEach((sample, index) => {
    sample.source = "allocated";
    sample.value += index * 10;
  });
  allocated.memorySummary = {
    source: "allocated",
    first: 5000000,
    last: 5050020,
    growth: 50020,
  };
  allocated.status = "failed";
  allocated.summary.outcome = "failed";
  allocated.summary.claims = [];
  const sourceErrors = validateSoakReport(allocated).errors.join("\n");
  assert.match(sourceErrors, /source must be "rss" for a real-process RSS sample/);
  assert.match(sourceErrors, /memorySummary\.source must be "rss"/);
});

test("bounded-soak report rejects non-monotonic timestamps and invalid frameMs", () => {
  const nonMonotonicFrame = cloneValidReport();
  nonMonotonicFrame.frameSamples[1].timestampSeconds = 0.01;
  assert.match(
    validateSoakReport(nonMonotonicFrame).errors.join("\n"),
    /frameSamples\[1\]\.timestampSeconds \(0\.01\) must be monotonic/,
  );

  const nonMonotonicMemory = cloneValidReport();
  nonMonotonicMemory.memorySamples[1].timestampSeconds = 0.005;
  assert.match(
    validateSoakReport(nonMonotonicMemory).errors.join("\n"),
    /memorySamples\[1\]\.timestampSeconds \(0\.005\) must be monotonic/,
  );

  const zeroFrame = cloneValidReport();
  zeroFrame.frameSamples[0].frameMs = 0;
  zeroFrame.frameMsSamples[0] = 0;
  zeroFrame.status = "failed";
  zeroFrame.summary.outcome = "failed";
  zeroFrame.summary.claims = [];
  assert.match(
    validateSoakReport(zeroFrame).errors.join("\n"),
    /frameSamples\[0\]\.frameMs must be a positive finite number/,
  );

  const nonFiniteFrame = cloneValidReport();
  nonFiniteFrame.frameSamples[1].frameMs = Number.NaN;
  nonFiniteFrame.frameMsSamples[1] = Number.NaN;
  nonFiniteFrame.status = "failed";
  nonFiniteFrame.summary.outcome = "failed";
  nonFiniteFrame.summary.claims = [];
  assert.match(
    validateSoakReport(nonFiniteFrame).errors.join("\n"),
    /frameSamples\[1\]\.frameMs must be a positive finite number/,
  );
});

test("frame summary and memory growth must match recomputed real samples", () => {
  const badFrameSummary = cloneValidReport();
  badFrameSummary.frameSummary.median = 99;
  const frameErrors = validateSoakReport(badFrameSummary).errors.join("\n");
  assert.match(frameErrors, /frameSummary\.median is 99, recomputed 13/);

  const badMemoryGrowth = cloneValidReport();
  badMemoryGrowth.memorySummary.growth = 50001;
  const growthErrors = validateSoakReport(badMemoryGrowth).errors.join("\n");
  assert.match(
    growthErrors,
    /memorySummary must match computed RSS first=5000000, last=5050000, growth=50000/,
  );

  const badFrameSampleMirror = cloneValidReport();
  badFrameSampleMirror.frameMsSamples[2] = 14.5;
  assert.match(
    validateSoakReport(badFrameSampleMirror).errors.join("\n"),
    /frameMsSamples\[2\] must match frameSamples\[2\]\.frameMs/,
  );
});

test("bounded-soak report requires at least two valid RSS memory samples", () => {
  const singleSample = cloneValidReport();
  singleSample.memorySamples = [
    { timestampSeconds: 0.01, value: 5000000, source: "rss" },
  ];
  singleSample.memorySummary = {
    source: "rss",
    first: 5000000,
    last: 5000000,
    growth: 0,
  };
  singleSample.capabilities["memory-growth"] = "unknown";
  singleSample.summary.claims = ["crash-free", "frame-timing"];
  singleSample.status = "failed";
  singleSample.summary.outcome = "failed";
  const singleErrors = validateSoakReport(singleSample).errors.join("\n");
  assert.match(singleErrors, /requires at least two valid RSS memory samples/);
  assertNoStatusMismatch(validateSoakReport(singleSample).errors);

  const zeroRss = cloneValidReport();
  zeroRss.memorySamples[0].value = 0;
  zeroRss.status = "failed";
  zeroRss.summary.outcome = "failed";
  zeroRss.summary.claims = [];
  assert.match(
    validateSoakReport(zeroRss).errors.join("\n"),
    /value must be a positive safe-integer RSS byte count/,
  );

  const fractionalRss = cloneValidReport();
  fractionalRss.memorySamples[1].value = 5020000.5;
  fractionalRss.status = "failed";
  fractionalRss.summary.outcome = "failed";
  fractionalRss.summary.claims = [];
  assert.match(
    validateSoakReport(fractionalRss).errors.join("\n"),
    /memorySamples\[1\]\.value must be a positive safe-integer RSS byte count/,
  );
});

test("bounded-soak report rejects truncated or malformed protocol metadata", () => {
  const truncated = cloneValidReport();
  truncated.metadata.protocol.lineCount = 6;
  truncated.metadata.protocol.malformed = true;
  truncated.metadata.protocol.errors = [
    "line 7: invalid JSON (Unexpected end of JSON input)",
  ];
  truncated.status = "failed";
  truncated.summary.outcome = "failed";
  truncated.summary.claims = [];
  const truncatedErrors = validateSoakReport(truncated).errors.join("\n");
  assert.match(
    truncatedErrors,
    /bounded-soak protocol rejected a malformed\/unknown workload line: line 7: invalid JSON/,
  );
  assertNoStatusMismatch(validateSoakReport(truncated).errors);

  const mismatchFlag = cloneValidReport();
  mismatchFlag.metadata.protocol.errors = ["line 7: invalid JSON"];
  mismatchFlag.metadata.protocol.malformed = false;
  mismatchFlag.status = "failed";
  mismatchFlag.summary.outcome = "failed";
  mismatchFlag.summary.claims = [];
  assert.match(
    validateSoakReport(mismatchFlag).errors.join("\n"),
    /protocol\.malformed must match whether protocol errors are present/,
  );
});

test("non-zero exit and crash events fail closed and can never pass", () => {
  const exited = cloneValidReport();
  exited.metadata.workload.rawExitCode = 3;
  exited.metadata.workload.exitCode = 3;
  exited.exitCode = 3;
  exited.events = [
    {
      kind: "non-zero-exit",
      timestampSeconds: 60,
      node: "workload",
      reason: "real render failed and workload exited 3",
      exitCode: 3,
    },
  ];
  exited.status = "failed";
  exited.summary.outcome = "failed";
  exited.summary.claims = [];
  const exitErrors = validateSoakReport(exited).errors.join("\n");
  assert.match(exitErrors, /validator requires exitCode 0, got 3/);
  assert.match(exitErrors, /kind "non-zero-exit" cannot be part of a bounded-soak observation/);
  assertNoStatusMismatch(validateSoakReport(exited).errors);

  const crashed = cloneValidReport();
  crashed.metadata.workload.rawExitCode = 1;
  crashed.metadata.workload.exitCode = 1;
  crashed.exitCode = 1;
  crashed.events = [
    {
      kind: "crash",
      timestampSeconds: 12.5,
      node: "workload",
      reason: "real CPU raster render failed",
    },
  ];
  crashed.status = "failed";
  crashed.summary.outcome = "failed";
  crashed.summary.claims = [];
  const crashErrors = validateSoakReport(crashed).errors.join("\n");
  assert.match(crashErrors, /kind "crash" cannot be part of a bounded-soak observation/);
  assert.match(crashErrors, /validator requires exitCode 0, got 1/);
});

test("missing frame or memory observations classify unknown rather than passed", () => {
  const noFrames = cloneValidReport();
  noFrames.frameSamples = [];
  noFrames.frameMsSamples = [];
  noFrames.framesAttempted = 0;
  noFrames.framesPresented = 0;
  noFrames.frameSummary = {
    count: 0,
    median: null,
    p95: null,
    min: null,
    max: null,
  };
  noFrames.capabilities["frame-timing"] = "unknown";
  noFrames.status = "unknown";
  noFrames.summary.outcome = "unknown";
  noFrames.summary.claims = [];
  const noFramesErrors = validateSoakReport(noFrames).errors;
  assert.match(
    noFramesErrors.join("\n"),
    /contains no real frame samples/,
  );
  assertNoStatusMismatch(noFramesErrors);

  const noMemory = cloneValidReport();
  noMemory.memorySamples = [];
  noMemory.memorySummary = {
    source: "rss",
    first: null,
    last: null,
    growth: null,
  };
  noMemory.capabilities["memory-growth"] = "unknown";
  noMemory.status = "unknown";
  noMemory.summary.outcome = "unknown";
  noMemory.summary.claims = [];
  const noMemoryErrors = validateSoakReport(noMemory).errors;
  assert.match(
    noMemoryErrors.join("\n"),
    /contains no real RSS memory samples/,
  );
  assertNoStatusMismatch(noMemoryErrors);

  const noObservations = cloneValidReport();
  noObservations.frameSamples = [];
  noObservations.frameMsSamples = [];
  noObservations.framesAttempted = 0;
  noObservations.framesPresented = 0;
  noObservations.frameSummary = {
    count: 0,
    median: null,
    p95: null,
    min: null,
    max: null,
  };
  noObservations.memorySamples = [];
  noObservations.memorySummary = {
    source: "rss",
    first: null,
    last: null,
    growth: null,
  };
  noObservations.capabilities["frame-timing"] = "unknown";
  noObservations.capabilities["memory-growth"] = "unknown";
  noObservations.status = "unknown";
  noObservations.summary.outcome = "unknown";
  noObservations.summary.claims = [];
  const emptyErrors = validateSoakReport(noObservations).errors;
  const emptyText = emptyErrors.join("\n");
  assert.match(emptyText, /contains no real frame samples/);
  assert.match(emptyText, /contains no real RSS memory samples/);
  assertNoStatusMismatch(emptyErrors);
});

test("short wall-clock duration or timestamp coverage fails closed", () => {
  const shortDuration = cloneValidReport();
  shortDuration.metadata.observationWindow.end = "2026-12-30T00:00:30.000Z";
  shortDuration.metadata.observationWindow.durationSeconds = 30;
  shortDuration.status = "failed";
  shortDuration.summary.outcome = "failed";
  shortDuration.summary.claims = [];
  const durationErrors = validateSoakReport(shortDuration).errors.join("\n");
  assert.match(
    durationErrors,
    /actual wall-clock duration 30s is shorter than requested 60s minus 5s tolerance/,
  );
  assertNoStatusMismatch(validateSoakReport(shortDuration).errors);

  const shortCoverage = cloneValidReport();
  shortCoverage.frameSamples[2].timestampSeconds = 40;
  shortCoverage.frameSamples[3].timestampSeconds = 50;
  shortCoverage.memorySamples[2].timestampSeconds = 50;
  shortCoverage.status = "failed";
  shortCoverage.summary.outcome = "failed";
  shortCoverage.summary.claims = [];
  const coverageErrors = validateSoakReport(shortCoverage).errors.join("\n");
  assert.match(
    coverageErrors,
    /last sample timestamp 50s does not reach requested 60s minus 5s end tolerance/,
  );
  assertNoStatusMismatch(validateSoakReport(shortCoverage).errors);

  const lateStart = cloneValidReport();
  lateStart.frameSamples[0].timestampSeconds = 6.5;
  lateStart.memorySamples[0].timestampSeconds = 6.4;
  lateStart.status = "failed";
  lateStart.summary.outcome = "failed";
  lateStart.summary.claims = [];
  assert.match(
    validateSoakReport(lateStart).errors.join("\n"),
    /first sample timestamp 6\.4s exceeds start tolerance 5s/,
  );
});

test("unsupported capabilities, CPU fallback, and 72h claims are rejected", () => {
  const overstated = cloneValidReport();
  overstated.capabilities["physical-gpu"] = "observed";
  overstated.capabilities["real-window-presentation"] = "observed";
  overstated.summary.claims.push("no-dropped-presents", "72h-stable");
  overstated.summary.claims72h = true;
  overstated.summary.longRunClaimed = true;
  const overstatedErrors = validateSoakReport(overstated).errors.join("\n");
  assert.match(
    overstatedErrors,
    /capabilities\["physical-gpu"\] must be "unknown"/,
  );
  assert.match(
    overstatedErrors,
    /capabilities\["real-window-presentation"\] must be "unknown"/,
  );
  assert.match(
    overstatedErrors,
    /claim "no-dropped-presents" is not supported/,
  );
  assert.match(overstatedErrors, /must not include "72h-stable"/);
  assert.match(overstatedErrors, /claims72h must be false/);
  assert.match(overstatedErrors, /longRunClaimed must be false/);
  assert.match(overstatedErrors, /report\.status must be "failed"/);

  const cpuFallback = cloneValidReport();
  cpuFallback.events = [
    {
      kind: "cpu-fallback",
      timestampSeconds: 10,
      node: "renderer",
      reason: "unsupported command fell back",
      rendererPath: "cpu",
    },
  ];
  cpuFallback.cpuFallbackEvents = 1;
  cpuFallback.capabilities["cpu-fallback"] = "observed";
  assert.match(
    validateSoakReport(cpuFallback).errors.join("\n"),
    /CPU workload cannot claim GPU device loss or CPU fallback events/,
  );

  const deviceLoss = cloneValidReport();
  deviceLoss.events = [
    {
      kind: "gpu-device-lost",
      timestampSeconds: 20,
      node: "gpu",
      reason: "fabricated device loss",
    },
  ];
  deviceLoss.gpuDeviceLossEvents = 1;
  deviceLoss.capabilities["gpu-device-loss"] = "observed";
  assert.match(
    validateSoakReport(deviceLoss).errors.join("\n"),
    /CPU workload cannot claim GPU device loss or CPU fallback events/,
  );
});

test("host load disclosure requires ordered before/during/after snapshots", () => {
  const missingDuring = cloneValidReport();
  delete missingDuring.metadata.hostLoad.during;
  missingDuring.status = "failed";
  missingDuring.summary.outcome = "failed";
  missingDuring.summary.claims = [];
  assert.match(
    validateSoakReport(missingDuring).errors.join("\n"),
    /hostLoad\.during must be an object/,
  );

  const outOfOrder = cloneValidReport();
  outOfOrder.metadata.hostLoad.during.observedAt = "2026-12-30T00:01:05.000Z";
  outOfOrder.status = "failed";
  outOfOrder.summary.outcome = "failed";
  outOfOrder.summary.claims = [];
  assert.match(
    validateSoakReport(outOfOrder).errors.join("\n"),
    /snapshots must be ordered before <= during <= after/,
  );

  const lateBefore = cloneValidReport();
  lateBefore.metadata.hostLoad.before.observedAt = "2026-12-30T00:00:10.000Z";
  lateBefore.status = "failed";
  lateBefore.summary.outcome = "failed";
  lateBefore.summary.claims = [];
  assert.match(
    validateSoakReport(lateBefore).errors.join("\n"),
    /before snapshot must precede or be within 5s of observation start/,
  );
});

test("protocol parser accepts strict JSONL and rejects malformed or unknown lines", () => {
  const validText = [
    '{"type":"frame","timestampSeconds":0.1,"frameMs":12.5}',
    '{"type":"memory","timestampSeconds":0.2,"rssBytes":5000000}',
    '{"type":"non-zero-exit","timestampSeconds":1,"node":"workload","reason":"exit 2","exitCode":2}',
    '{"type":"cpu-fallback","timestampSeconds":1.2,"node":"renderer","reason":"unsupported path","rendererPath":"cpu"}',
    '{"type":"gpu-device-loss","timestampSeconds":2,"node":"gpu","reason":"adapter lost"}',
  ].join("\r\n") + "\r\n";
  const valid = parseWorkloadProtocol(validText);
  assert.deepEqual(valid.errors, []);
  assert.equal(valid.malformed, false);
  assert.equal(valid.lineCount, 5);
  assert.deepEqual(valid.frames, [
    { timestampSeconds: 0.1, frameMs: 12.5 },
  ]);
  assert.deepEqual(valid.memorySamples, [
    { timestampSeconds: 0.2, rssBytes: 5000000 },
  ]);
  assert.equal(valid.events.length, 3);
  assert.deepEqual(valid.events.map(event => event.type), [
    "non-zero-exit",
    "cpu-fallback",
    "gpu-device-loss",
  ]);

  const malformedLines = [
    "",
    "not-json",
    '{"type":"frame","timestampSeconds":0.3,"frameMs":8}',
    "[]",
    '{"type":"frame","timestampSeconds":0.4,"frameMs":0}',
    '{"type":"frame","timestampSeconds":0.5,"frameMs":9,"extra":1}',
    '{"type":"unknown","timestampSeconds":0.6,"value":1}',
    '{"type":"memory","timestampSeconds":0.7,"rssBytes":0}',
    '{"type":"memory","timestampSeconds":0.8,"rssBytes":1.5}',
    '{"type":"memory","timestampSeconds":0.2,"rssBytes":5000}',
    '{"type":"memory","timestampSeconds":0.9}',
    '{"type":"crash","timestampSeconds":1.0,"node":"workload"}',
    '{"type":"non-zero-exit","timestampSeconds":1.1,"node":"workload","reason":"exit","exitCode":-1}',
    '{"type":"cpu-fallback","timestampSeconds":1.2,"node":"renderer","reason":"fallback","rendererPath":"skia"}',
    '{"type":"frame","timestampSeconds":-1,"frameMs":5}',
    '{"type":"frame","timestampSeconds":1.3,"frameMs":',
  ];
  const malformed = parseWorkloadProtocol(malformedLines.join("\n"));
  assert.equal(malformed.malformed, true);
  assert.equal(malformed.lineCount, malformedLines.length);
  assert.equal(malformed.frames.length, 1);
  assert.equal(malformed.memorySamples.length, 0);
  assert.equal(malformed.events.length, 0);
  const errorText = malformed.errors.join("\n");
  assert.match(errorText, /line 1: empty line/);
  assert.match(errorText, /line 2: invalid JSON/);
  assert.match(errorText, /line 4: protocol line must be a JSON object/);
  assert.match(errorText, /line 5: frameMs must be a positive finite number/);
  assert.match(errorText, /line 6: unknown key "extra"/);
  assert.match(errorText, /line 7: unknown protocol type "unknown"/);
  assert.match(errorText, /line 8: rssBytes must be a positive safe integer/);
  assert.match(errorText, /line 9: rssBytes must be a positive safe integer/);
  assert.match(errorText, /line 10: timestampSeconds 0\.2 precedes previous 0\.3/);
  assert.match(errorText, /line 11: missing key "rssBytes"/);
  assert.match(errorText, /line 12: missing key "reason"/);
  assert.match(errorText, /line 13: exitCode must be a non-negative integer/);
  assert.match(errorText, /line 14: rendererPath must be one of/);
  assert.match(errorText, /line 15: timestampSeconds must be a non-negative finite number/);
  assert.match(errorText, /line 16: invalid JSON/);

  const empty = parseWorkloadProtocol("");
  assert.deepEqual(empty.errors, []);
  assert.equal(empty.lineCount, 0);
  assert.equal(parseWorkloadProtocol(null).malformed, true);
});

test("window assessment enforces wall-clock tolerance and sample coverage", () => {
  const coveredFrames = [
    { timestampSeconds: 0.02 },
    { timestampSeconds: 60 },
  ];
  const coveredMemory = [
    { timestampSeconds: 0.01 },
    { timestampSeconds: 30 },
    { timestampSeconds: 60 },
  ];
  const valid = assessBoundedSoakWindow({
    frames: coveredFrames,
    memorySamples: coveredMemory,
    requestedDurationSeconds: 60,
    actualDurationSeconds: 60,
    graceSeconds: 10,
  });
  assert.deepEqual(valid.errors, []);
  assert.equal(valid.covered, true);

  const tooShort = assessBoundedSoakWindow({
    frames: coveredFrames,
    memorySamples: coveredMemory,
    requestedDurationSeconds: 60,
    actualDurationSeconds: 30,
    graceSeconds: 10,
  });
  assert.match(
    tooShort.errors.join("\n"),
    /actual wall-clock duration 30s is shorter than requested 60s minus 5s tolerance/,
  );

  const tooLong = assessBoundedSoakWindow({
    frames: coveredFrames,
    memorySamples: coveredMemory,
    requestedDurationSeconds: 60,
    actualDurationSeconds: 80.5,
    graceSeconds: 10,
  });
  assert.match(
    tooLong.errors.join("\n"),
    /actual wall-clock duration 80\.5s exceeds requested 60s plus grace 10s, kill escalation 5s, and 5s tolerance/,
  );

  const early = assessBoundedSoakWindow({
    frames: [{ timestampSeconds: 5.5 }],
    memorySamples: [
      { timestampSeconds: 5.5 },
      { timestampSeconds: 30 },
      { timestampSeconds: 60 },
    ],
    requestedDurationSeconds: 60,
    actualDurationSeconds: 60,
    graceSeconds: 10,
  });
  assert.match(
    early.errors.join("\n"),
    /first sample timestamp 5\.5s exceeds start tolerance 5s/,
  );

  const unfinished = assessBoundedSoakWindow({
    frames: [{ timestampSeconds: 0.02 }],
    memorySamples: [{ timestampSeconds: 54.9 }],
    requestedDurationSeconds: 60,
    actualDurationSeconds: 60,
    graceSeconds: 10,
  });
  assert.match(
    unfinished.errors.join("\n"),
    /last sample timestamp 54\.9s does not reach requested 60s minus 5s end tolerance/,
  );

  const lateEnd = assessBoundedSoakWindow({
    frames: [{ timestampSeconds: 0.02 }],
    memorySamples: [{ timestampSeconds: 81 }],
    requestedDurationSeconds: 60,
    actualDurationSeconds: 60,
    graceSeconds: 10,
  });
  assert.match(
    lateEnd.errors.join("\n"),
    /last sample timestamp 81s exceeds requested 60s plus grace 10s, kill escalation 5s, and 5s tolerance/,
  );

  const missing = assessBoundedSoakWindow({
    frames: [],
    memorySamples: [],
    requestedDurationSeconds: 60,
    actualDurationSeconds: 60,
    graceSeconds: 10,
  });
  assert.match(
    missing.errors.join("\n"),
    /no frame or memory observations are present/,
  );
});

// Synthetic builder fixture, not a real observation.
test("builder produces a valid report only from a complete bounded window fixture", () => {
  const config = testConfig();
  const raw = validRawObservation(config);
  const report = buildBoundedSoakReport({
    config,
    raw,
    host: "lab-host.example/linux/x64",
    build: "moon-native-lab",
    revision: testRevision,
  });
  assert.equal(report.status, "passed");
  assert.equal(report.summary.outcome, "passed");
  assert.equal(report.mode, "bounded-soak");
  assert.equal(report.resultKind, "bounded-soak");
  assert.equal(report.evidenceBoundary, SOAK_BOUNDED_SOAK_BOUNDARY);
  assert.equal(report.sampleSource, "real-process-stdout");
  assert.equal(report.metadata.protocol.malformed, false);
  assert.equal(report.metadata.protocol.lineCount, 7);
  assert.deepEqual(report.frameSummary, {
    count: 4,
    median: 13,
    p95: 16,
    min: 10,
    max: 16,
  });
  assert.deepEqual(report.memorySummary, {
    source: "rss",
    first: 5000000,
    last: 5050000,
    growth: 50000,
  });
  assert.equal(report.capabilities["frame-timing"], "observed");
  assert.equal(report.capabilities["memory-growth"], "observed");
  assert.equal(report.capabilities["crash-termination"], "observed");
  assert.equal(report.capabilities["real-window-presentation"], "unknown");
  assert.equal(report.capabilities["physical-gpu"], "unknown");
  assert.deepEqual(report.events, []);
  assert.deepEqual(report.summary, {
    outcome: "passed",
    claims: ["crash-free", "frame-timing", "bounded-memory-growth"],
    longRunClaimed: false,
    claims72h: false,
    boundary: SOAK_BOUNDED_SOAK_BOUNDARY,
  });
  assert.deepEqual(validateSoakReport(report).errors, []);
});

test("harness hard timeout sends SIGTERM then SIGKILL and fails closed", async () => {
  const script = [
    "console.log(JSON.stringify({type:'frame',timestampSeconds:0.01,frameMs:1.25}));",
    "process.on('SIGTERM', () => {});",
    "setInterval(() => {}, 1000);",
  ].join(" ");
  const raw = await runBoundedWorkload({
    command: process.execPath,
    args: ["-e", script],
    durationSeconds: 60,
    graceSeconds: 10,
    hardTimeoutMs: 180,
    killEscalationMs: 90,
    duringSnapshotDelayMs: 30,
  });
  assert.equal(raw.timedOut, true);
  assert.equal(raw.killEscalated, true);
  assert.equal(raw.exitCode, 124);
  assert.equal(raw.terminationSignalRequested, "SIGKILL");
  assert.ok(
    raw.window.durationSeconds >= 0.25,
    `expected hard timeout window >= 0.25s, got ${raw.window.durationSeconds}`,
  );
  assert.ok(raw.hostLoad.before && raw.hostLoad.during && raw.hostLoad.after);
  assert.equal(typeof raw.stdout, "string");
  assert.equal(typeof raw.stderr, "string");
});

test("runBoundedSoak records timeout lifecycle, logs, and exits 1 fail-closed", async () => {
  const outDir = tempOut();
  try {
    const script = [
      "console.log(JSON.stringify({type:'frame',timestampSeconds:0.01,frameMs:1.25}));",
      "console.log(JSON.stringify({type:'memory',timestampSeconds:0.02,rssBytes:5000000}));",
      "console.log(JSON.stringify({type:'memory',timestampSeconds:0.03,rssBytes:5001000}));",
      "process.on('SIGTERM', () => {});",
      "setInterval(() => {}, 1000);",
    ].join(" ");
    const args = parseArgs([
      "--mode",
      "bounded-soak",
      "--out",
      outDir,
      "--",
      process.execPath,
      "-e",
      script,
    ]);
    const result = await runBoundedSoak(args, testConfig(), {
      metadata: {
        host: "lab-host.example/linux/x64",
        build: "moon-native-lab",
        revision: testRevision,
      },
      processOptions: {
        hardTimeoutMs: 180,
        killEscalationMs: 90,
        duringSnapshotDelayMs: 30,
      },
    });
    assert.equal(result.exitCode, 1);
    assert.equal(result.report.status, "failed");
    assert.equal(result.report.summary.outcome, "failed");
    assert.deepEqual(result.report.summary.claims, []);
    assert.equal(result.report.exitCode, 124);
    assert.equal(result.report.metadata.workload.timedOut, true);
    assert.equal(result.report.metadata.workload.killEscalated, true);
    assert.match(
      result.validation.errors.join("\n"),
      /bounded-soak workload exceeded its hard timeout/,
    );
    for (const file of [
      "config.json",
      "report.json",
      "workload.stdout.jsonl",
      "workload.stderr.log",
      "run.log",
    ]) {
      assert.ok(existsSync(join(outDir, file)), file);
    }
    assert.ok(readFileSync(join(outDir, "report.json"), "utf8").length > 0);
    assert.ok(readFileSync(join(outDir, "workload.stdout.jsonl"), "utf8").length > 0);
    assert.ok(readFileSync(join(outDir, "run.log"), "utf8").length > 0);
    const log = readFileSync(join(outDir, "run.log"), "utf8");
    assert.match(log, /boundary=lab-only-real-process-bounded-soak-not-72h-observation/);
    assert.match(log, /workload\.timedOut=true/);
    assert.match(log, /workload\.killEscalated=true/);
    assert.match(log, /hostLoad\.before\.observedAt=/);
    assert.match(log, /hostLoad\.during\.observedAt=/);
    assert.match(log, /hostLoad\.after\.observedAt=/);
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
});

test("runBoundedSoak rejects malformed workload protocol with exit 0", async () => {
  const outDir = tempOut();
  try {
    const script = [
      "console.log(JSON.stringify({type:'frame',timestampSeconds:0.01,frameMs:2}));",
      "console.log('not JSON protocol');",
      "console.log(JSON.stringify({type:'memory',timestampSeconds:0.02,rssBytes:5000000}));",
      "console.log(JSON.stringify({type:'memory',timestampSeconds:0.03,rssBytes:5001000}));",
    ].join(" ");
    const args = parseArgs([
      "--mode",
      "bounded-soak",
      "--out",
      outDir,
      "--",
      process.execPath,
      "-e",
      script,
    ]);
    const result = await runBoundedSoak(args, testConfig(), {
      metadata: {
        host: "lab-host.example/linux/x64",
        build: "moon-native-lab",
        revision: testRevision,
      },
    });
    assert.equal(result.exitCode, 1);
    assert.equal(result.report.status, "failed");
    assert.equal(result.report.exitCode, 0);
    assert.equal(result.report.metadata.protocol.malformed, true);
    assert.match(
      result.report.metadata.protocol.errors.join("\n"),
      /line 2: invalid JSON/,
    );
    assert.match(
      result.validation.errors.join("\n"),
      /protocol rejected a malformed\/unknown workload line: line 2: invalid JSON/,
    );
    const stdoutLog = readFileSync(
      join(outDir, "workload.stdout.jsonl"),
      "utf8",
    );
    assert.match(stdoutLog, /not JSON protocol/);
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
});

test("runBoundedSoak records non-zero exit failure without synthesising data", async () => {
  const outDir = tempOut();
  try {
    const script = [
      "console.log(JSON.stringify({type:'frame',timestampSeconds:0.01,frameMs:2}));",
      "console.log(JSON.stringify({type:'memory',timestampSeconds:0.02,rssBytes:5000000}));",
      "console.log(JSON.stringify({type:'memory',timestampSeconds:0.03,rssBytes:5001000}));",
      "process.exit(3);",
    ].join(" ");
    const args = parseArgs([
      "--mode",
      "bounded-soak",
      "--out",
      outDir,
      "--",
      process.execPath,
      "-e",
      script,
    ]);
    const result = await runBoundedSoak(args, testConfig(), {
      metadata: {
        host: "lab-host.example/linux/x64",
        build: "moon-native-lab",
        revision: testRevision,
      },
    });
    assert.equal(result.exitCode, 1);
    assert.equal(result.report.status, "failed");
    assert.equal(result.report.exitCode, 3);
    assert.equal(result.report.metadata.workload.rawExitCode, 3);
    assert.deepEqual(result.report.summary.claims, []);
    const exitEvent = result.report.events.find(
      event => event.kind === "non-zero-exit",
    );
    assert.ok(exitEvent, "expected a real non-zero-exit lifecycle event");
    assert.equal(exitEvent.exitCode, 3);
    assert.equal(exitEvent.node, "harness");
    assert.match(
      result.validation.errors.join("\n"),
      /validator requires exitCode 0, got 3/,
    );
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
});

test("runBoundedSoak classifies empty stdout as unknown, not passed", async () => {
  const outDir = tempOut();
  try {
    const args = parseArgs([
      "--mode",
      "bounded-soak",
      "--out",
      outDir,
      "--",
      process.execPath,
      "-e",
      "process.exit(0);",
    ]);
    const result = await runBoundedSoak(args, testConfig(), {
      metadata: {
        host: "lab-host.example/linux/x64",
        build: "moon-native-lab",
        revision: testRevision,
      },
    });
    assert.equal(result.exitCode, 1);
    assert.equal(result.report.status, "unknown");
    assert.equal(result.report.summary.outcome, "unknown");
    assert.deepEqual(result.report.summary.claims, []);
    assert.equal(result.report.exitCode, 0);
    assert.equal(result.report.metadata.protocol.lineCount, 0);
    assert.equal(result.report.metadata.protocol.malformed, false);
    assert.equal(result.report.capabilities["frame-timing"], "unknown");
    assert.equal(result.report.capabilities["memory-growth"], "unknown");
    assert.equal(result.report.capabilities["real-window-presentation"], "unknown");
    assert.equal(result.report.capabilities["physical-gpu"], "unknown");
    const errors = result.validation.errors.join("\n");
    assert.match(errors, /contains no real frame samples/);
    assert.match(errors, /contains no real RSS memory samples/);
    assert.doesNotMatch(errors, /report\.status must be/);
    assert.doesNotMatch(errors, /summary\.outcome must be/);
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
});

test("bounded-soak CLI refuses deterministic mode, missing command, and bad bounds", () => {
  const dir = tempOut();
  try {
    const deterministic = runNodeCli([
      "--mode",
      "bounded-soak",
      "--deterministic",
      "--out",
      dir,
      "--",
      "sh",
      "-c",
      "exit 0",
    ]);
    assert.equal(deterministic.status, 2);
    assert.match(deterministic.stderr, /bounded-smoke only/);

    const missingCommand = runNodeCli([
      "--mode",
      "bounded-soak",
      "--out",
      dir,
    ]);
    assert.equal(missingCommand.status, 2);
    assert.match(
      missingCommand.stderr,
      /requires a real workload command after --/,
    );

    const tooShort = runNodeCli([
      "--mode",
      "bounded-soak",
      "--duration-seconds",
      "59",
      "--out",
      dir,
      "--",
      "sh",
      "-c",
      "exit 0",
    ]);
    assert.equal(tooShort.status, 2);
    assert.match(tooShort.stderr, /requires durationSeconds >= 60/);

    const tooLong = runNodeCli([
      "--mode",
      "bounded-soak",
      "--duration-seconds",
      "3601",
      "--out",
      dir,
      "--",
      "sh",
      "-c",
      "exit 0",
    ]);
    assert.equal(tooLong.status, 2);
    assert.match(tooLong.stderr, /durationSeconds must be <= 3600/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("bounded-soak flags resolve without inheriting synthetic seed or frame counts", () => {
  const args = parseArgs([
    "--mode",
    "bounded-soak",
    "--duration-seconds",
    "900",
    "--timeout-grace-seconds",
    "15",
    "--out",
    "artifacts/soak-bounded",
    "--",
    "moon",
    "run",
    "tools/soak/workload",
    "--target",
    "native",
    "--",
    "--duration-seconds",
    "900",
  ]);
  const config = resolveConfig(args);
  assert.equal(config.mode, "bounded-soak");
  assert.equal(config.durationSeconds, 900);
  assert.equal(config.timeoutGraceSeconds, 15);
  assert.equal(config.workloadProtocol, SOAK_WORKLOAD_PROTOCOL);
  assert.equal(config.boundary, SOAK_BOUNDED_SOAK_BOUNDARY);
  assert.equal(Object.hasOwn(config, "seed"), false);
  assert.equal(Object.hasOwn(config, "frames"), false);
  assert.deepEqual(validateSoakConfig(config).errors, []);
  assert.equal(args.command, "moon");
  assert.deepEqual(args.commandArgs, [
    "run",
    "tools/soak/workload",
    "--target",
    "native",
    "--",
    "--duration-seconds",
    "900",
  ]);
});

test("bounded-soak protocol boundary is distinct from bounded-smoke", () => {
  const config = testConfig();
  assert.equal(config.boundary, SOAK_BOUNDED_SOAK_BOUNDARY);
  assert.notEqual(SOAK_BOUNDED_SOAK_BOUNDARY, SOAK_EVIDENCE_BOUNDARY);

  const smokeReport = cloneValidReport();
  smokeReport.evidenceBoundary = SOAK_EVIDENCE_BOUNDARY;
  smokeReport.status = "failed";
  smokeReport.summary.outcome = "failed";
  smokeReport.summary.boundary = SOAK_EVIDENCE_BOUNDARY;
  smokeReport.summary.claims = [];
  const smokeErrors = validateSoakReport(
    smokeReport,
    { expectMode: "bounded-smoke" },
  ).errors.join("\n");
  assert.match(smokeErrors, /report\.mode must be "bounded-smoke"/);
  assert.match(smokeErrors, /report\.evidenceBoundary must be/);
});
