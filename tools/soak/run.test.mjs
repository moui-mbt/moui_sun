#!/usr/bin/env node

import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  buildDeterministicReport,
  collectHostMetadata,
  defaultSoakConfig,
  parseArgs,
  runSoak,
  resolveConfig,
} from "./run.mjs";
import {
  buildDeterministicMemorySamples,
  buildDeterministicSamples,
  summarizeFrameMs,
  percentile,
} from "./deterministic.mjs";
import { validateSoakReport } from "./validate.mjs";

const runPath = fileURLToPath(new URL("./run.mjs", import.meta.url));

function runCli(args, options = {}) {
  return spawnSync(process.execPath, [runPath, ...args], {
    encoding: "utf8",
    ...options,
  });
}

function tempOut() {
  return mkdtempSync(join(tmpdir(), "soak-run-"));
}

test("deterministic samples are repeat-identical", () => {
  const first = buildDeterministicSamples({
    seed: 20261227, frames: 24, durationSeconds: 12,
  });
  const second = buildDeterministicSamples({
    seed: 20261227, frames: 24, durationSeconds: 12,
  });
  assert.deepEqual(first, second);
  const otherSeed = buildDeterministicSamples({
    seed: 42, frames: 24, durationSeconds: 12,
  });
  assert.notDeepEqual(first.frameMs, otherSeed.frameMs);
});

test("deterministic memory samples grow monotonically in drift", () => {
  const samples = buildDeterministicMemorySamples({
    seed: 20261227, frames: 24, durationSeconds: 12,
  });
  assert.equal(samples.length, 24);
  assert.ok(samples.at(-1).value > samples[0].value);
  assert.ok(samples.every(sample => sample.source === "allocated"));
});

test("host metadata falls back to the actual hostname", () => {
  const previousHostname = process.env.HOSTNAME;
  const previousComputerName = process.env.COMPUTERNAME;
  delete process.env.HOSTNAME;
  delete process.env.COMPUTERNAME;
  try {
    const metadata = collectHostMetadata();
    assert.equal(
      metadata.host,
      `${hostname()}/${process.platform}/${process.arch}`,
    );
    assert.ok(!metadata.host.toLowerCase().startsWith("unknown/"));
  } finally {
    if (previousHostname === undefined) delete process.env.HOSTNAME;
    else process.env.HOSTNAME = previousHostname;
    if (previousComputerName === undefined) delete process.env.COMPUTERNAME;
    else process.env.COMPUTERNAME = previousComputerName;
  }
});

test("frame summary median and p95 recompute correctly", () => {
  const summary = summarizeFrameMs([10, 12, 14, 16]);
  assert.deepEqual(summary, {
    count: 4, median: 13, p95: 16, min: 10, max: 16,
  });
  assert.deepEqual(summarizeFrameMs([]), {
    count: 0, median: null, p95: null, min: null, max: null,
  });
  assert.equal(percentile([1, 2, 3, 4, 5], 0.95), 5);
});

test("deterministic report validates and never claims 72h", () => {
  const report = buildDeterministicReport({
    config: defaultSoakConfig(),
    host: "deterministic",
    build: "deterministic",
    revision: "deterministic",
    startedAt: "2026-12-27T00:00:00.000Z",
  });
  assert.deepEqual(validateSoakReport(report).errors, []);
  assert.equal(report.mode, "bounded-smoke");
  assert.equal(report.resultKind, "bounded-smoke");
  assert.equal(report.summary.claims72h, false);
  assert.equal(report.summary.longRunClaimed, false);
  assert.ok(!report.summary.claims.includes("72h-stable"));
  assert.equal(report.capabilities["physical-gpu"], "unknown");
  assert.equal(report.capabilities["real-window-presentation"], "unknown");
  assert.equal(report.cpuFallbackEvents, 1);
});

test("deterministic report is byte-identical across runs", () => {
  const first = tempOut();
  const second = tempOut();
  try {
    const a = runCli(["--deterministic", "--out", first]);
    const b = runCli(["--deterministic", "--out", second]);
    assert.equal(a.status, 0, a.stderr);
    assert.equal(b.status, 0, b.stderr);
    assert.equal(
      readFileSync(join(first, "report.json"), "utf8"),
      readFileSync(join(second, "report.json"), "utf8"),
    );
    assert.equal(
      readFileSync(join(first, "config.json"), "utf8"),
      readFileSync(join(second, "config.json"), "utf8"),
    );
  } finally {
    rmSync(first, { recursive: true, force: true });
    rmSync(second, { recursive: true, force: true });
  }
});

test("deterministic mode refuses soak mode", () => {
  const dir = tempOut();
  try {
    const result = runCli([
      "--deterministic", "--mode", "soak",
      "--duration-seconds", "259200", "--frames", "100",
      "--out", dir,
    ]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /bounded-smoke only/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI rejects a short soak config and a missing workload source", () => {
  const short = runCli([
    "--deterministic", "--mode", "soak",
    "--duration-seconds", "100", "--out", tempOut(),
  ]);
  assert.notEqual(short.status, 0);
  assert.match(short.stderr, /72h gate/);
  const noSource = runCli(["--out", tempOut()]);
  assert.notEqual(noSource.status, 0);
  assert.match(noSource.stderr, /provide --deterministic or a workload command/);
});

test("command mode records exit status without synthesised timing", () => {
  const dir = tempOut();
  try {
    const result = runCli(["--out", dir, "--", "sh", "-c", "exit 3"]);
    assert.equal(result.status, 1, result.stderr);
    const report = JSON.parse(readFileSync(join(dir, "report.json"), "utf8"));
    assert.equal(report.status, "failed");
    assert.equal(report.resultKind, "unknown");
    assert.equal(report.summary.outcome, "unknown");
    assert.equal(report.framesAttempted, 0);
    assert.equal(report.capabilities["crash-termination"], "unknown");
    assert.equal(report.exitCode, 3);
    assert.equal(report.events[0].kind, "non-zero-exit");
    assert.deepEqual(report.frameMsSamples, []);
    assert.equal(report.capabilities["frame-timing"], "unknown");
    assert.equal(report.memorySummary.source, "unknown");
    assert.deepEqual(validateSoakReport(report).errors, []);

    const okDir = tempOut();
    try {
      const ok = runCli(["--out", okDir, "--", "sh", "-c", "exit 0"]);
      // Unobserved is not passed: command mode exits 1 even on exit 0.
      assert.equal(ok.status, 1, ok.stderr);
      const okReport = JSON.parse(readFileSync(join(okDir, "report.json"), "utf8"));
      // Exit 0 is evidence, not a soak pass: no frames, timing, or memory
      // were observed, so the result stays unknown.
      assert.equal(okReport.resultKind, "unknown");
      assert.equal(okReport.summary.outcome, "unknown");
      assert.equal(okReport.capabilities["crash-termination"], "unknown");
      assert.equal(okReport.status, "unknown");
      assert.deepEqual(okReport.summary.claims, []);
      assert.deepEqual(validateSoakReport(okReport).errors, []);
    } finally {
      rmSync(okDir, { recursive: true, force: true });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("parseArgs and resolveConfig apply flag overrides", () => {
  const args = parseArgs([
    "--mode", "bounded-smoke", "--backend", "vulkan",
    "--scenario", "gpu-presentation", "--seed", "7",
    "--frames", "10", "--duration-seconds", "5",
    "--out", "artifacts/soak-test",
  ]);
  const config = resolveConfig(args);
  assert.equal(config.backend, "vulkan");
  assert.equal(config.scenario, "gpu-presentation");
  assert.equal(config.seed, 7);
  assert.equal(config.frames, 10);
  assert.equal(config.durationSeconds, 5);
  assert.throws(() => parseArgs(["--backend", "skia"]), /--backend must be/);
  assert.throws(() => parseArgs(["--bogus"]), /unknown argument/);
});

test("runSoak writes config and report for a deterministic run", () => {
  const dir = tempOut();
  try {
    const result = runSoak(
      parseArgs(["--deterministic", "--out", dir]),
      {
        metadata: {
          host: "test-host", build: "test", revision: "abc123",
          startedAt: "2026-12-27T00:00:00.000Z",
        },
      },
    );
    assert.equal(result.exitCode, 0);
    assert.equal(result.report.mode, "bounded-smoke");
    assert.ok(readFileSync(join(dir, "config.json"), "utf8").includes("bounded-smoke"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
