import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CPUI_COMMIT,
  GATE_RATIO,
  PAIRED_SCENES,
  assertCpuiBenchChecksumsMatch,
  assertCpuiCorrectnessDeterministic,
  assertSunChecksumsMatch,
  evaluateGate,
  readJson,
  validateCpuiCorrectness,
  validateCpuiPairedBench,
  validateEvidence,
  validatePinIdentity,
  validateSunCorrectness,
  validateSunPaired,
  validateWorkloadContract,
} from "./validate-paired.mjs";

const load = (name) => readJson(new URL(`./${name}`, import.meta.url).pathname, name);

const SUN_CHECKSUMS = {
  rect: "fnv1a32:1441775045",
  rounded: "fnv1a32:4159197229",
  clip: "fnv1a32:753448133",
};
const CPUI_CHECKSUMS = {
  rect: "59c472869d7b4311c157f33675e83a2a6f4996e62970a354da4856b728ddc58d",
  rounded: "6850ffe3604fe2011e57b9f36b178cd70b85f78bf0c9f607edae6068ff8bac7c",
  clip: "42a399abc87c3fe3be42573051afecf2b99361dae43d5d026a079777cccf6189",
};

function makeSunCorrectness() {
  return {
    schema_version: 1,
    kind: "sun-paired-correctness",
    git_sha: "4f3dab6b43ad057f3df0017ce67a1bced16e405d",
    host_os: "linux",
    host_arch: "x86_64",
    build_mode: "release",
    methodology: {
      scene_width: 512,
      scene_height: 512,
      scale_factor: 1,
      warmup: 1,
      renderer: "SunRasterRenderer::render(commands) (retained renderer)",
    },
    scenes: PAIRED_SCENES.map((id) => ({
      id,
      description: "matched",
      size: { width: 512, height: 512 },
      frame_checksum: SUN_CHECKSUMS[id],
      repeat_checksum: SUN_CHECKSUMS[id],
      distinct_colors: id === "clip" ? 2 : 3,
      nonclear_pixels: 1000,
      unsupported_commands: 0,
    })),
  };
}

function makeCpuiCorrectness() {
  return {
    schemaVersion: 1,
    kind: "cpui-paired-correctness",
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
      renderer: "cpui_render::Renderer::offscreen_with + invalidate() before every draw, Renderer::with_threads(1)",
    },
    scenes: PAIRED_SCENES.map((id) => ({
      id,
      checksum: CPUI_CHECKSUMS[id],
      repeatChecksum: CPUI_CHECKSUMS[id],
      distinctColors: id === "clip" ? 2 : 3,
      nonclearPixels: 1000,
      width: 512,
      height: 512,
      scale: 1,
      background: "rgb(0.97,0.98,1)",
      unsupportedCommands: 0,
    })),
  };
}

function makeStats(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const median = sorted.length % 2 === 1
    ? sorted[Math.floor(sorted.length / 2)]
    : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
  const p95 = sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(0.95 * sorted.length) - 1))];
  return {
    median,
    p95,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    mean: samples.reduce((sum, v) => sum + v, 0) / samples.length,
    samples,
  };
}

function makeCpuiBench(sunP95Ms) {
  return {
    schemaVersion: 1,
    kind: "cpui-paired-bench",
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
      threads: 1,
      clock: "std::time::Instant (monotonic)",
      statistic: "median and nearest-rank p95 over per-iteration samples",
      matchedScenes: [...PAIRED_SCENES],
      renderer: "cpui_render::Renderer::offscreen_with + invalidate() before every draw, Renderer::with_threads(1) (retained renderer)",
    },
    scenes: PAIRED_SCENES.map((id) => {
      const samples = [1, 1.1, 1.2, sunP95Ms / 1.0, 1.4, 1.5, sunP95Ms];
      const stats = makeStats(samples);
      return {
        id,
        checksum: CPUI_CHECKSUMS[id],
        distinctColors: 3,
        nonclearPixels: 1000,
        iterations: 1,
        sampleCount: 7,
        unsupportedCommands: 0,
        statistics: {
          medianMs: stats.median,
          p95Ms: stats.p95,
          minMs: stats.min,
          maxMs: stats.max,
          meanMs: stats.mean,
          samplesMs: samples,
        },
      };
    }),
  };
}

function makeSunPaired() {
  return {
    schema_version: 1,
    kind: "moui-sun-cpui-paired",
    git_sha: "4f3dab6b43ad057f3df0017ce67a1bced16e405d",
    host_os: "linux",
    host_arch: "x86_64",
    build_mode: "release",
    methodology: {
      scene_width: 512,
      scene_height: 512,
      scale_factor: 1,
      warmup: 1,
      samples: 7,
      iterations: 1,
      rounds: 3,
      order: "sun-first",
      interleaving: "one warmup per side per round",
      clock: "moonbitlang/core/bench monotonic clock",
      statistic: "per-iteration median and nearest-rank p95 over per-iteration samples",
      sun_renderer: "SunRasterRenderer::render(commands) (retained renderer, warmup 1)",
      cpui_renderer: "cpui_render::Renderer::offscreen_with + invalidate() before every draw (retained renderer, warmup 1)",
      threads: "Sun: single-threaded native build. CPUI: Renderer::with_threads(1)",
    },
    matched_scenes: [...PAIRED_SCENES],
    gate: { name: "sun-p95 <= 1.1x cpui-p95", ratio_threshold: GATE_RATIO },
    correctness: {},
    sun: {
      scenes: PAIRED_SCENES.map((id) => {
        const samples = [2, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6];
        const stats = makeStats(samples);
        return {
          id,
          description: "matched",
          size: { width: 512, height: 512 },
          iterations: 1,
          sample_count: 7,
          frame_checksum: SUN_CHECKSUMS[id],
          repeat_checksum: SUN_CHECKSUMS[id],
          distinct_colors: 3,
          nonclear_pixels: 1000,
          unsupported_commands: 0,
          statistics: {
            median_ms: stats.median,
            p95_ms: stats.p95,
            min_ms: stats.min,
            max_ms: stats.max,
            mean_ms: stats.mean,
            elapsed_ms: stats.samples.reduce((a, b) => a + b, 0),
            iterations_per_second: 1000 / stats.median,
            samples_ms: samples,
          },
        };
      }),
    },
    cpui_bench: "",
  };
}

test("checked-in pin identity and workload contract validate", () => {
  assert.equal(validatePinIdentity(load("pin.json")).framework.tagCommit, CPUI_COMMIT);
  assert.equal(validateWorkloadContract(load("workload-contract.json")).matched.join(","), "rect,rounded,clip");
});

test("pin identity rejects a wrong commit and archive digest", () => {
  const wrongCommit = load("pin.json");
  wrongCommit.framework.tagCommit = "0".repeat(40);
  assert.throws(() => validatePinIdentity(wrongCommit), /tagCommit/);
  const wrongArchive = load("pin.json");
  wrongArchive.archive.sha256 = "0".repeat(64);
  assert.throws(() => validatePinIdentity(wrongArchive), /archive\.sha256/);
});

test("workload contract rejects promoting an unmatched scene", () => {
  const contract = load("workload-contract.json");
  contract.matched.push("gradient");
  contract.unmatched = contract.unmatched.filter((id) => id !== "gradient");
  assert.throws(() => validateWorkloadContract(contract), /matched/);
  const unsupported = load("workload-contract.json");
  unsupported.scenes.text.class = "matched";
  assert.throws(() => validateWorkloadContract(unsupported), /class must be unmatched/);
});

test("CPUI correctness accepts matched scenes and rejects unmatched or nondeterministic", () => {
  assert.equal(validateCpuiCorrectness(makeCpuiCorrectness()).kind, "cpui-paired-correctness");
  const unmatched = makeCpuiCorrectness();
  unmatched.scenes[0].id = "gradient";
  assert.throws(() => validateCpuiCorrectness(unmatched), /not a matched scene/);
  const nondet = makeCpuiCorrectness();
  nondet.scenes[1].repeatChecksum = "0".repeat(64);
  assert.throws(() => validateCpuiCorrectness(nondet), /not deterministic/);
  const missing = makeCpuiCorrectness();
  missing.scenes.pop();
  assert.throws(() => validateCpuiCorrectness(missing), /exactly the 3 matched scenes/);
});

test("CPUI correctness determinism compares two runs", () => {
  assert.equal(assertCpuiCorrectnessDeterministic(makeCpuiCorrectness(), makeCpuiCorrectness()), true);
  const altered = makeCpuiCorrectness();
  altered.scenes[2].checksum = "c".repeat(64);
  altered.scenes[2].repeatChecksum = "c".repeat(64);
  assert.throws(() => assertCpuiCorrectnessDeterministic(makeCpuiCorrectness(), altered), /checksum differs/);
});

test("Sun correctness accepts matched scenes and rejects nondeterministic", () => {
  assert.equal(validateSunCorrectness(makeSunCorrectness()).kind, "sun-paired-correctness");
  const nondet = makeSunCorrectness();
  nondet.scenes[0].repeat_checksum = "fnv1a32:1";
  assert.throws(() => validateSunCorrectness(nondet), /not deterministic/);
});

test("CPUI paired bench recomputes statistics and requires single-thread protocol", () => {
  assert.equal(validateCpuiPairedBench(makeCpuiBench(1.5)).kind, "cpui-paired-bench");
  const badP95 = makeCpuiBench(1.5);
  badP95.scenes[0].statistics.p95Ms = 1.2;
  assert.throws(() => validateCpuiPairedBench(badP95), /p95Ms/);
  const multiThread = makeCpuiBench(1.5);
  multiThread.methodology.threads = 0;
  assert.throws(() => validateCpuiPairedBench(multiThread), /threads must be 1/);
  const fewSamples = makeCpuiBench(1.5);
  fewSamples.methodology.samples = 5;
  assert.throws(() => validateCpuiPairedBench(fewSamples), /samples must be/);
});

test("CPUI bench checksums must match the correctness gate", () => {
  assert.equal(assertCpuiBenchChecksumsMatch(makeCpuiCorrectness(), makeCpuiBench(1.5)), true);
  const altered = makeCpuiBench(1.5);
  altered.scenes[1].checksum = "d".repeat(64);
  assert.throws(() => assertCpuiBenchChecksumsMatch(makeCpuiCorrectness(), altered), /bench checksum/);
});

test("Sun paired report recomputes statistics and enforces the protocol", () => {
  assert.equal(validateSunPaired(makeSunPaired()).kind, "moui-sun-cpui-paired");
  const badMedian = makeSunPaired();
  badMedian.sun.scenes[0].statistics.median_ms = 9.9;
  assert.throws(() => validateSunPaired(badMedian), /median_ms/);
  const wrongOrder = makeSunPaired();
  wrongOrder.methodology.order = "random";
  assert.throws(() => validateSunPaired(wrongOrder), /order/);
});

test("Sun paired checksums must match the Sun correctness gate", () => {
  assert.equal(assertSunChecksumsMatch(makeSunCorrectness(), makeSunPaired()), true);
  const altered = makeSunPaired();
  altered.sun.scenes[2].frame_checksum = "fnv1a32:42";
  altered.sun.scenes[2].repeat_checksum = "fnv1a32:42";
  assert.throws(() => assertSunChecksumsMatch(makeSunCorrectness(), altered), /paired checksum/);
});

test("gate passes when Sun p95 is within 1.1x and fails honestly when slower", () => {
  const sun = makeSunPaired();
  sun.sun.scenes.forEach((scene) => {
    scene.statistics.samples_ms = [1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5];
    scene.statistics.median_ms = 1.5;
    scene.statistics.p95_ms = 1.5;
    scene.statistics.min_ms = 1.5;
    scene.statistics.max_ms = 1.5;
    scene.statistics.mean_ms = 1.5;
    scene.statistics.elapsed_ms = 10.5;
    scene.statistics.iterations_per_second = 1000 / 1.5;
  });
  const passing = evaluateGate(sun, makeCpuiBench(1.5));
  assert.equal(passing.passed, true);
  assert.equal(passing.scenes[0].ratio, 1);
  const failing = evaluateGate(makeSunPaired(), makeCpuiBench(1.5));
  assert.equal(failing.passed, false);
  assert.equal(failing.scenes[0].passed, false);
});

test("evidence requires alternating orders and a claim matching the gate outcome", () => {
  const gateScenes = PAIRED_SCENES.map((id) => ({ id, sunP95Ms: 2, cpuiP95Ms: 2, ratio: 1, passed: true }));
  const evidence = {
    schemaVersion: 1,
    kind: "moui-sun-cpui-paired-evidence",
    observedAt: "2026-12-28T08:00:00Z",
    hostOs: "linux",
    hostArch: "x86_64",
    cpu: "Intel(R) Xeon(R) Gold 5218 CPU @ 2.30GHz",
    powerMode: "unknown (headless VM)",
    moon: "moon 0.1.20261126",
    rustc: "rustc 1.100.0 (0ef1bc386 2026-11-09)",
    cargo: "cargo 1.100.0 (3acc79c0c 2026-11-05)",
    commands: ["moon run --release tests/cpui_paired --target native -- --warmup 1 --samples 7 --iterations 1"],
    rounds: [
      { order: "sun-first", sunReport: "sun-round-1.json", cpuiReport: "cpui-round-1.json", gate: { threshold: GATE_RATIO, scenes: gateScenes, passed: true } },
      { order: "cpui-first", sunReport: "sun-round-2.json", cpuiReport: "cpui-round-2.json", gate: { threshold: GATE_RATIO, scenes: gateScenes, passed: true } },
    ],
    summary: { gatePassed: true, claim: "Gate passed on every interleaved round." },
  };
  assert.equal(validateEvidence(evidence).summary.gatePassed, true);
  const sameOrder = structuredClone(evidence);
  sameOrder.rounds[1].order = "sun-first";
  assert.throws(() => validateEvidence(sameOrder), /alternate/);
  const lying = structuredClone(evidence);
  lying.summary.gatePassed = false;
  lying.summary.claim = "Gate passed on every interleaved round.";
  assert.throws(() => validateEvidence(lying), /state the gate failed/);
  const inconsistent = structuredClone(evidence);
  inconsistent.rounds[1].gate.passed = false;
  assert.throws(() => validateEvidence(inconsistent), /inconsistent with its scenes/);
});
