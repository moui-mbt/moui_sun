import assert from "node:assert/strict";
import test from "node:test";
import { median, percentileNearestRank, poolSamples } from "./pool-paired.mjs";

const SCENES = ["rect", "rounded", "gradient", "shadow", "image", "clip", "layer"];

function sample(scene, side, round, sampleNs, order) {
  if (side === "sun") {
    return {
      scene,
      side,
      round,
      order,
      sample_ns: sampleNs,
      warmup: 1,
      iterations: 1,
      threads: 1,
      commands: 65,
    };
  }
  return {
    scene,
    side,
    round,
    order,
    sample_ns: sampleNs,
    warmup: 1,
    iterations: 1,
    threads: 1,
    instances: 64,
    checksum: "fnv64:0000000000000000:0000000000000000",
    gate: {
      identical_two_runs: true,
      nonblank: true,
      distinct_colors: 3,
      alpha255_pixels: 262144,
      pixels: 262144,
    },
  };
}

function fixture(sunNs, runeNs) {
  const samples = [];
  for (const scene of SCENES) {
    for (let round = 1; round <= 7; round += 1) {
      const order = round % 2 === 1 ? "sun-first" : "rune-first";
      samples.push(sample(scene, "sun", round, sunNs[round - 1], order));
      samples.push(sample(scene, "rune", round, runeNs[round - 1], order));
    }
  }
  return samples;
}

test("median and nearest-rank p95 match the Sun bench definitions", () => {
  assert.equal(median([1, 2, 3]), 2);
  assert.equal(median([1, 2, 3, 4]), 2.5);
  assert.equal(percentileNearestRank([1, 2, 3, 4, 5, 6, 7], 0.95), 7);
  assert.equal(percentileNearestRank([1, 2, 3, 4], 0.95), 4);
});

test("pools a complete interleaved fixture with honest gate outcomes", () => {
  const pooled = poolSamples(
    fixture([100, 110, 90, 105, 95, 115, 100], [120, 130, 110, 125, 115, 135, 120]),
  );
  assert.equal(pooled.workload, "cold-full-repaint");
  assert.equal(pooled.scenes.length, 7);
  const rect = pooled.scenes[0];
  assert.equal(rect.sun.median_ns, 100);
  assert.equal(rect.sun.p95_of_7_ns, 115);
  assert.equal(rect.rune.median_ns, 120);
  assert.equal(rect.median_ratio_rune_over_sun, 1.2);
  assert.equal(rect.gate.pass, true);
  assert.equal(rect.gate.outcome, "pass");
});

test("reports sun-slower when the gate fails instead of passing it", () => {
  const pooled = poolSamples(
    fixture([100, 110, 90, 105, 95, 115, 100], [60, 70, 55, 65, 58, 72, 60]),
  );
  assert.equal(pooled.scenes[0].gate.pass, false);
  assert.equal(pooled.scenes[0].gate.outcome, "sun-slower");
});

test("refuses incomplete, duplicated, or non-interleaved pairs", () => {
  const complete = fixture(
    [100, 110, 90, 105, 95, 115, 100],
    [120, 130, 110, 125, 115, 135, 120],
  );
  assert.throws(() => poolSamples(complete.slice(0, -1)), /has 6 samples/);
  const duplicated = [...complete];
  duplicated[0] = { ...duplicated[0], round: 2 };
  assert.throws(() => poolSamples(duplicated), /rounds are not exactly 1\.\.7/);
  const oneOrder = complete.map((record) => ({ ...record, order: "sun-first" }));
  assert.throws(() => poolSamples(oneOrder), /both sun-first and rune-first/);
  assert.throws(() => poolSamples(complete, 6), /at least 7 rounds/);
});

test("rejects a scene outside the jointly supported set", () => {
  const samples = fixture(
    [100, 110, 90, 105, 95, 115, 100],
    [120, 130, 110, 125, 115, 135, 120],
  );
  samples[0] = { ...samples[0], scene: "text" };
  assert.throws(() => poolSamples(samples), /unexpected scene: text/);
});
