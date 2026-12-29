import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import {
  CPUI_COMMIT,
  PROBE_SCENES,
  UNSUPPORTED_SCENES,
  assertBenchChecksumsMatch,
  assertDeterministic,
  validateBenchReport,
  validateEquivalence,
  validateHost,
  validatePin,
  validateRenderReport,
} from "./validate.mjs";

const HERE = new URL(".", import.meta.url).pathname;

function load(name) {
  return JSON.parse(readFileSync(join(HERE, name), "utf8"));
}

function makeRenderReport() {
  return {
    schemaVersion: 1,
    kind: "cpui-probe-render",
    framework: {
      id: "cpui",
      name: "CPUI",
      version: "0.4.3",
      commit: CPUI_COMMIT,
      repository: "https://github.com/DEEIX-AI/cpui",
      renderer: "cpui_render::Renderer::offscreen_with (CPU, no GPU/display)",
    },
    scenes: PROBE_SCENES.map((id, index) => ({
      id,
      checksum: "a".repeat(64),
      pngSha256: "b".repeat(64),
      width: 512,
      height: 512,
      scale: 1,
      background: "rgb(1,1,1)",
      unsupportedCommands: 0,
    })),
  };
}

function makeBenchReport() {
  const samples = [1.0, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6];
  return {
    schemaVersion: 1,
    kind: "cpui-probe-bench",
    framework: {
      id: "cpui",
      name: "CPUI",
      version: "0.4.3",
      commit: CPUI_COMMIT,
      repository: "https://github.com/DEEIX-AI/cpui",
      renderer: "cpui_render::Renderer::offscreen_with (CPU, no GPU/display)",
    },
    methodology: {
      sceneWidth: 512,
      sceneHeight: 512,
      scaleFactor: 1,
      warmup: 1,
      samples: 7,
      iterations: 1,
      buildMode: "release",
      clock: "std::time::Instant (monotonic)",
      statistic: "median and nearest-rank p95 over per-iteration samples",
    },
    scenes: PROBE_SCENES.map((id) => ({
      id,
      checksum: "a".repeat(64),
      iterations: 1,
      sampleCount: 7,
      unsupportedCommands: 0,
      statistics: {
        medianMs: 1.3,
        p95Ms: 1.6,
        minMs: 1.0,
        maxMs: 1.6,
        meanMs: 1.3,
        samplesMs: samples,
      },
    })),
  };
}

function makeEquivalence() {
  return {
    schemaVersion: 1,
    kind: "moui-sun-cpui-probe-equivalence",
    classes: {
      matched: ["rect", "rounded", "clip"],
      unmatched: ["gradient", "image", "text"],
      unsupported: [...UNSUPPORTED_SCENES],
    },
    pairing: "Paired ratios are computed only for the matched scenes (rect, rounded, clip). No ratio is computed for any of them (gradient, image, text, shadow, transform, layer).",
  };
}

function makeHost() {
  return {
    schemaVersion: 1,
    kind: "moui-sun-cpui-probe-host",
    observedAt: "2026-12-27T19:22:10Z",
    os: "Ubuntu 24.04.3 LTS",
    arch: "x86_64",
    cpu: "Intel(R) Xeon(R) Gold 5218 CPU @ 2.30GHz",
    gpu: "none (CPU offscreen only)",
    powerMode: "unknown (headless VM)",
    rustc: "rustc 1.100.0 (0ef1bc386 2026-11-09)",
    cargo: "cargo 1.100.0 (3acc79c0c 2026-11-05)",
    binarySha256: "8add7bac6d247e609b64113e44db6432b3af950953e028b18717b0e24e29aa62",
    noGpuOrDisplay: true,
    cpuiCommit: CPUI_COMMIT,
  };
}

test("checked-in pin validates", () => {
  assert.equal(validatePin(load("pin.json")).framework.tagCommit, CPUI_COMMIT);
});

test("pin rejects a wrong commit and a wrong archive digest", () => {
  const wrongCommit = load("pin.json");
  wrongCommit.framework.tagCommit = "0".repeat(40);
  assert.throws(() => validatePin(wrongCommit), /tagCommit/);
  const wrongArchive = load("pin.json");
  wrongArchive.archive.sha256 = "0".repeat(64);
  assert.throws(() => validatePin(wrongArchive), /archive\.sha256/);
});

test("render report accepts the six probed scenes and rejects unsupported ids", () => {
  assert.equal(validateRenderReport(makeRenderReport()).kind, "cpui-probe-render");
  const bad = makeRenderReport();
  bad.scenes[0].id = "shadow";
  assert.throws(() => validateRenderReport(bad), /not one of the six probed scenes/);
  const missing = makeRenderReport();
  missing.scenes.pop();
  assert.throws(() => validateRenderReport(missing), /missing probed scene/);
});

test("determinism accepts identical runs and rejects any differing checksum", () => {
  assert.equal(assertDeterministic(makeRenderReport(), makeRenderReport()), true);
  const altered = makeRenderReport();
  altered.scenes[2].checksum = "c".repeat(64);
  assert.throws(() => assertDeterministic(makeRenderReport(), altered), /checksum differs/);
});

test("bench report recomputes median, nearest-rank p95, min, max and mean", () => {
  assert.equal(validateBenchReport(makeBenchReport()).kind, "cpui-probe-bench");
  const badMedian = makeBenchReport();
  badMedian.scenes[0].statistics.medianMs = 1.45;
  assert.throws(() => validateBenchReport(badMedian), /medianMs does not match/);
  const badP95 = makeBenchReport();
  badP95.scenes[0].statistics.p95Ms = 1.2;
  assert.throws(() => validateBenchReport(badP95), /p95Ms/);
  const badCount = makeBenchReport();
  badCount.scenes[0].statistics.samplesMs.pop();
  assert.throws(() => validateBenchReport(badCount), /samplesMs must contain exactly 7/);
});

test("bench checksums must match the render gate", () => {
  assert.equal(assertBenchChecksumsMatch(makeBenchReport(), makeRenderReport()), true);
  const altered = makeBenchReport();
  altered.scenes[4].checksum = "d".repeat(64);
  assert.throws(
    () => assertBenchChecksumsMatch(altered, makeRenderReport()),
    /bench checksum/,
  );
});

test("equivalence classes cover exactly the nine fixed scenes", () => {
  assert.equal(validateEquivalence(makeEquivalence()).kind, "moui-sun-cpui-probe-equivalence");
  const promoted = makeEquivalence();
  promoted.classes.unsupported = ["shadow", "transform"];
  promoted.classes.matched.push("layer");
  assert.throws(() => validateEquivalence(promoted), /classes\./);
  const ratioClaim = makeEquivalence();
  ratioClaim.pairing = "Ratios computed against Sun for all nine scenes.";
  assert.throws(() => validateEquivalence(ratioClaim), /matched scenes/);
});

test("host capture requires Rust >= 1.89 and a CPU-only route", () => {
  assert.equal(validateHost(makeHost()).cpuiCommit, CPUI_COMMIT);
  const oldRust = makeHost();
  oldRust.rustc = "rustc 1.85.0";
  assert.throws(() => validateHost(oldRust), /Rust >= 1\.89/);
  const gpu = makeHost();
  gpu.noGpuOrDisplay = false;
  assert.throws(() => validateHost(gpu), /noGpuOrDisplay/);
});
