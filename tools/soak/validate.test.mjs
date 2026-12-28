#!/usr/bin/env node

import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { defaultSoakConfig } from "./run.mjs";
import {
  SOAK_EVIDENCE_BOUNDARY,
  SOAK_GATE_DURATION_SECONDS,
  SOAK_SCHEMA_VERSION,
} from "./report_schema.mjs";
import {
  validateSoakConfig,
  validateSoakReport,
} from "./validate.mjs";

const validatorPath = fileURLToPath(
  new URL("./validate.mjs", import.meta.url),
);

const baseConfig = () => defaultSoakConfig();

const passingReport = () => ({
  schemaVersion: SOAK_SCHEMA_VERSION,
  kind: "moui-sun-soak-report",
  mode: "bounded-smoke",
  resultKind: "bounded-smoke",
  status: "passed",
  evidenceBoundary: SOAK_EVIDENCE_BOUNDARY,
  metadata: {
    host: "deterministic",
    backend: "cpu",
    scenario: "cpu-raster",
    build: "deterministic",
    revision: "deterministic",
    seed: 20261227,
    config: JSON.stringify(defaultSoakConfig()),
    observationWindow: {
      start: "2026-12-27T00:00:00.000Z",
      end: "2026-12-27T00:00:12.000Z",
      durationSeconds: 12,
    },
  },
  framesAttempted: 24,
  framesPresented: 24,
  droppedPresents: 0,
  failedPresents: 0,
  gpuDeviceLossEvents: 0,
  cpuFallbackEvents: 1,
  exitCode: 0,
  capabilities: {
    "crash-termination": "observed",
    "dropped-present": "unknown",
    "failed-present": "unknown",
    "gpu-device-loss": "unknown",
    "cpu-fallback": "observed",
    "memory-growth": "observed",
    "frame-timing": "observed",
    "real-window-presentation": "unknown",
    "physical-gpu": "unknown",
  },
  frameMsSamples: [10, 12, 14, 16],
  frameSummary: { count: 4, median: 13, p95: 16, min: 10, max: 16 },
  memorySamples: [
    { frameIndex: 0, timestampSeconds: 0.5, value: 256, source: "allocated" },
    { frameIndex: 23, timestampSeconds: 12, value: 260, source: "allocated" },
  ],
  memorySummary: { source: "allocated", first: 256, last: 260, growth: 4 },
  events: [
    {
      kind: "cpu-fallback",
      frameIndex: 7,
      timestampSeconds: 4,
      backend: "cpu",
      rendererPath: "cpu",
      reason: "deterministic-smoke-injected-fallback",
      observed: true,
    },
  ],
  summary: {
    outcome: "passed",
    claims: ["frame-timing", "bounded-memory-growth"],
    longRunClaimed: false,
    claims72h: false,
    boundary: SOAK_EVIDENCE_BOUNDARY,
  },
});

const runValidator = (text) => {
  const dir = mkdtempSync(join(tmpdir(), "soak-validate-"));
  try {
    const path = join(dir, "report.json");
    writeFileSync(path, text, "utf8");
    return spawnSync(process.execPath, [validatorPath, path], {
      encoding: "utf8",
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

test("default config validates", () => {
  assert.deepEqual(validateSoakConfig(baseConfig()).errors, []);
});

test("passing bounded-smoke report validates", () => {
  const result = validateSoakReport(passingReport());
  assert.deepEqual(result.errors, []);
  assert.equal(result.normalized.kind, "moui-sun-soak-report");
});

test("config rejects bounded-smoke above the bounded cap", () => {
  const config = { ...baseConfig(), durationSeconds: 61 };
  assert.match(
    validateSoakConfig(config).errors.join("\n"),
    /bounded-smoke durationSeconds must be <= 60/,
  );
});

test("config rejects soak below the 72h gate", () => {
  const config = {
    ...baseConfig(), mode: "soak", durationSeconds: 3600,
  };
  assert.match(
    validateSoakConfig(config).errors.join("\n"),
    /soak requires durationSeconds >= 259200/,
  );
});

test("config rejects unknown backend and missing capability", () => {
  const config = { ...baseConfig(), backend: "skia" };
  assert.match(
    validateSoakConfig(config).errors.join("\n"), /config\.backend/,
  );
  const missing = baseConfig();
  delete missing.capabilities["physical-gpu"];
  assert.match(
    validateSoakConfig(missing).errors.join("\n"),
    /capabilities\.physical-gpu/,
  );
});

test("report rejects wrong schema version and kind", () => {
  const report = { ...passingReport(), schemaVersion: 2 };
  assert.match(
    validateSoakReport(report).errors.join("\n"), /schemaVersion/,
  );
  const wrongKind = { ...passingReport(), kind: "soak" };
  assert.match(
    validateSoakReport(wrongKind).errors.join("\n"), /report\.kind/,
  );
});

test("report rejects missing metadata and bad observation window", () => {
  const report = passingReport();
  delete report.metadata;
  assert.match(
    validateSoakReport(report).errors.join("\n"), /metadata/,
  );
  const badWindow = passingReport();
  badWindow.metadata.observationWindow.end = "2026-12-26T00:00:00.000Z";
  assert.match(
    validateSoakReport(badWindow).errors.join("\n"), /must not precede start/,
  );
});

test("bounded-smoke report cannot claim 72h or long-run stability", () => {
  const report = passingReport();
  report.summary.claims72h = true;
  report.summary.longRunClaimed = true;
  report.summary.claims.push("72h-stable");
  const errors = validateSoakReport(report).errors.join("\n");
  assert.match(errors, /claims72h must be false/);
  assert.match(errors, /longRunClaimed must be false/);
  assert.match(errors, /must not include "72h-stable"/);
});

test("bounded-smoke report cannot use soak resultKind or long duration", () => {
  const report = passingReport();
  report.resultKind = "soak";
  assert.match(
    validateSoakReport(report).errors.join("\n"), /resultKind must be "bounded-smoke"/);
  const long = passingReport();
  long.metadata.observationWindow.durationSeconds = 3600;
  assert.match(
    validateSoakReport(long).errors.join("\n"),
    /durationSeconds must be <= 60/,
  );
});

test("soak report requires a full 72h window and soak resultKind", () => {
  const report = passingReport();
  report.mode = "soak";
  report.resultKind = "soak";
  assert.match(
    validateSoakReport(report).errors.join("\n"),
    /durationSeconds must be >= 259200/,
  );
  const longEnough = passingReport();
  longEnough.mode = "soak";
  longEnough.resultKind = "soak";
  longEnough.metadata.observationWindow.durationSeconds =
    SOAK_GATE_DURATION_SECONDS;
  assert.deepEqual(validateSoakReport(longEnough).errors, []);
});

test("event counts must match the counters", () => {
  const report = passingReport();
  report.droppedPresents = 1;
  assert.match(
    validateSoakReport(report).errors.join("\n"),
    /droppedPresents \(1\) must equal dropped-present event count \(0\)/,
  );
  const report2 = passingReport();
  report2.cpuFallbackEvents = 0;
  assert.match(
    validateSoakReport(report2).errors.join("\n"),
    /cpuFallbackEvents \(0\) must equal cpu-fallback event count \(1\)/,
  );
});

test("cpu-fallback events require reason and renderer path", () => {
  const report = passingReport();
  delete report.events[0].reason;
  assert.match(
    validateSoakReport(report).errors.join("\n"), /reason must be a non-empty string/,
  );
  const report2 = passingReport();
  report2.events[0].rendererPath = "skia";
  assert.match(
    validateSoakReport(report2).errors.join("\n"), /rendererPath/,
  );
});

test("frame summary must be recomputed from samples", () => {
  const report = passingReport();
  report.frameSummary.median = 99;
  assert.match(
    validateSoakReport(report).errors.join("\n"), /recomputed/,
  );
  const empty = passingReport();
  empty.frameMsSamples = [];
  empty.frameSummary = { count: 0, median: null, p95: null, min: null, max: null };
  assert.deepEqual(validateSoakReport(empty).errors, []);
  const badNull = passingReport();
  badNull.frameSummary.median = null;
  assert.match(
    validateSoakReport(badNull).errors.join("\n"), /must not be null when count > 0/,
  );
});

test("memory summary must match samples", () => {
  const report = passingReport();
  report.memorySummary.growth = 99;
  assert.match(
    validateSoakReport(report).errors.join("\n"), /memorySummary must match/,
  );
});

test("crash or non-zero exit cannot pass", () => {
  const report = passingReport();
  report.exitCode = 3;
  report.events.push({
    kind: "non-zero-exit", timestampSeconds: 12, exitCode: 3,
  });
  assert.match(
    validateSoakReport(report).errors.join("\n"),
    /must not be "passed" when a crash/,
  );
});

test("unknown capabilities stay unknown on a CPU backend", () => {
  const report = passingReport();
  report.capabilities["physical-gpu"] = "observed";
  assert.deepEqual(validateSoakReport(report).errors, []);
  // A GPU backend that claims cpu-fallback without an event fails closed.
  const gpu = passingReport();
  gpu.metadata.backend = "vulkan";
  gpu.events = [];
  gpu.cpuFallbackEvents = 0;
  gpu.capabilities["cpu-fallback"] = "observed";
  assert.match(
    validateSoakReport(gpu).errors.join("\n"),
    /cpu-fallback.*must be "unknown"/,
  );
});

test("CLI fails closed on malformed JSON and accepts a valid report", () => {
  const bad = runValidator("{not json");
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /not valid JSON/);
  const good = runValidator(JSON.stringify(passingReport(), null, 2));
  assert.equal(good.status, 0, good.stderr);
  assert.match(good.stdout, /PASS:/);
});
