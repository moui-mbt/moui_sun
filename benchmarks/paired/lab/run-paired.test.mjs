import assert from "node:assert/strict";
import { test } from "node:test";
import { buildPairedReport, parseArgs, renderMarkdown } from "./run-paired.mjs";

const SCENES = ["rect", "rounded", "gradient", "shadow", "text", "image", "clip", "transform", "layer"];
const HOST = { os: "Linux", arch: "x86_64", cpu: "Test CPU", gpu: "none", powerMode: "balanced", kernel: "6.8" };

function sunReport(p95 = 10, { checksumSuffix = "" } = {}) {
  return {
    schema_version: 1, kind: "moui-sun-cpu-bench", git_sha: "239973f", host_os: "Linux", host_arch: "x86_64",
    methodology: { scene_width: 512, scene_height: 512, scale_factor: 1, warmup_iterations: 1, measured_samples: 5, iterations_per_sample: 1, clock: "bench", statistic: "median" },
    scenes: SCENES.map(id => ({
      id, size: { width: 512, height: 512 }, iterations: 1, sample_count: 5,
      frame_checksum: `fnv1a32:${SCENES.indexOf(id)}${checksumSuffix}`, unsupported_commands: 0,
      statistics: { median_ms: p95, p95_ms: p95, min_ms: p95 - 2, max_ms: p95, mean_ms: p95, elapsed_ms: 50, iterations_per_second: 100, samples_ms: [p95 - 2, p95 - 1, p95, p95, p95] },
    })),
  };
}

function skiaReport(p95 = 10) {
  return {
    schemaVersion: 1, kind: "moui-sun-competitive-bench-report", observedAt: "2026-12-27", timezone: "Asia/Shanghai",
    framework: { id: "skia", name: "Skia", version: "dev-6d73578a36", commit: "6d73578a36506d10bc044e920cc71037982e481d", repository: "https://github.com/wzzc-dev/skia", toolchain: "g++ test" },
    hardware: { os: "Linux", arch: "x86_64", cpu: "Test CPU", gpu: "none", powerMode: "balanced" },
    methodology: { sceneWidth: 512, sceneHeight: 512, scaleFactor: 1, warmup: 1, samples: 5, iterations: 1, buildMode: "release", clock: "steady_clock", statistic: "median" },
    scenes: SCENES.map(id => ({
      id, size: { width: 512, height: 512 }, iterations: 1, sampleCount: 5,
      checksum: `skia-fnv1a32:${SCENES.indexOf(id)}`, unsupportedCommands: 0,
      correctness: { gate: "passed", reference: "test" },
      statistics: { medianMs: p95, p95Ms: p95, minMs: p95 - 2, maxMs: p95, samplesMs: [p95 - 2, p95 - 1, p95, p95, p95] },
    })),
  };
}

const base = {
  host: HOST, observedAt: "2026-12-27", warmup: 1, samples: 5, iterations: 1, rounds: 1, interleaving: "alternating",
};

test("paired report passes the gate when Sun p95 is within 1.1x Skia", () => {
  const report = buildPairedReport({ ...base, sunReports: [sunReport(10)], skiaReports: [skiaReport(10)] });
  assert.equal(report.status, "measured");
  assert.equal(report.gate.status, "pass");
  assert.equal(report.gate.perScene[0].ratio, 1);
  assert.equal(report.gate.present.sunPresentMs, null);
  assert.equal(report.gate.present.skiaPresentMs, null);
});

test("gate fails when Sun p95 exceeds 1.1x Skia, and pools samples across rounds", () => {
  const report = buildPairedReport({ ...base, rounds: 2, sunReports: [sunReport(11.5), sunReport(11.5)], skiaReports: [skiaReport(10), skiaReport(10)] });
  assert.equal(report.gate.status, "fail");
  assert.equal(report.sun.scenes[0].statistics.sampleCount, 10);
  assert.equal(report.sun.scenes[0].statistics.p95Ms, 11.5);
});

test("missing Skia produces an explicit skip, never a pass", () => {
  const report = buildPairedReport({
    ...base, sunReports: [sunReport(10)], skiaReports: [],
    skiaDiagnostics: ["SKIP: Skia prebuilt package unavailable (SKIA_PACKAGE not set)"],
  });
  assert.equal(report.status, "skip");
  assert.equal(report.gate.status, "unmeasured");
  assert.match(report.skipReason, /SKIA_PACKAGE/);
  assert.equal(report.skia.status, "unavailable");
  assert.equal(report.gate.perScene[0].skiaP95Ms, null);
});

test("checksum drift between rounds is rejected", () => {
  assert.throws(
    () => buildPairedReport({ ...base, sunReports: [sunReport(10), sunReport(10, { checksumSuffix: "X" })], skiaReports: [skiaReport(10)] }),
    /checksum changed/,
  );
});

test("parseArgs defaults and validation", () => {
  const options = parseArgs(["--host-cpu", "CPU", "--power-mode", "balanced"]);
  assert.equal(options.rounds, 1);
  assert.equal(options.samples, 7);
  assert.throws(() => parseArgs(["--samples", "4"]), /samples/);
  assert.throws(() => parseArgs(["--nope"]), /unknown argument/);
});

test("renderMarkdown keeps presentMs separate and shows the gate", () => {
  const report = buildPairedReport({ ...base, sunReports: [sunReport(10)], skiaReports: [skiaReport(10)] });
  const md = renderMarkdown(report);
  assert.match(md, /gate.*pass/i);
  assert.match(md, /presentMs: Sun=null/);
});
