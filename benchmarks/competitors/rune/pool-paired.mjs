// Pool interleaved paired-benchmark raw samples into per-scene
// statistics and Sun/Rune ratios.
//
// Input: JSONL from run-paired.sh. One line per sample, each with
// `scene`, `side` ("sun" | "rune"), `round`, `order`, `sample_ns`,
// and the side's measured-quantity string. Sun lines also carry
// `commands`; Rune lines carry `instances`, `checksum`, and a `gate`
// object. Every line is a single cold/full-repaint sample in the
// matched workload class; anything else fails closed.
//
// Output: JSON with per-scene Sun/Rune medians, p95s (nearest rank),
// raw samples, ratio (Rune median / Sun median), and the CPU gate
// outcome. The gate is `Sun p95 <= 1.1 * Rune p95` per scene, judged
// only because the workload class is matched; a failed gate is
// reported honestly as `sun-slower`, never as a pass.
//
// Usage: node pool-paired.mjs <samples.jsonl> [out.json]

const EXPECTED_SCENES = [
  "rect",
  "rounded",
  "gradient",
  "shadow",
  "image",
  "clip",
  "layer",
];

export function median(sorted) {
  const count = sorted.length;
  if (count === 0) throw new Error("median of empty samples");
  if (count % 2 === 1) return sorted[Math.floor(count / 2)];
  return (sorted[count / 2 - 1] + sorted[count / 2]) / 2;
}

export function percentileNearestRank(sorted, percentile) {
  if (sorted.length === 0) throw new Error("percentile of empty samples");
  const rank = Math.ceil(percentile * sorted.length);
  const index = Math.min(Math.max(rank, 1), sorted.length) - 1;
  return sorted[index];
}

function statsFor(samplesNs) {
  const sorted = [...samplesNs].sort((a, b) => a - b);
  const total = sorted.reduce((acc, value) => acc + value, 0);
  return {
    samples_ns: [...samplesNs],
    median_ns: median(sorted),
    p95_of_7_ns: percentileNearestRank(sorted, 0.95),
    min_ns: sorted[0],
    max_ns: sorted[sorted.length - 1],
    mean_ns: total / sorted.length,
  };
}

function isPositiveInteger(value) {
  return Number.isInteger(value) && value > 0;
}

function parseSamples(text) {
  const samples = [];
  const lines = text.split("\n").filter((line) => line.trim() !== "");
  for (const line of lines) {
    let record;
    try {
      record = JSON.parse(line);
    } catch {
      throw new Error(`invalid JSONL sample line: ${line.slice(0, 80)}`);
    }
    if (typeof record !== "object" || record === null) {
      throw new Error("sample line is not a JSON object");
    }
    if (!EXPECTED_SCENES.includes(record.scene)) {
      throw new Error(`unexpected scene: ${String(record.scene)}`);
    }
    if (record.side !== "sun" && record.side !== "rune") {
      throw new Error(`sample for ${record.scene} has side ${String(record.side)}`);
    }
    if (!isPositiveInteger(record.round)) {
      throw new Error(`sample for ${record.scene}/${record.side} has bad round`);
    }
    if (record.order !== "sun-first" && record.order !== "rune-first") {
      throw new Error(`sample for ${record.scene}/${record.side} has bad order`);
    }
    if (!isPositiveInteger(record.sample_ns)) {
      throw new Error(`sample for ${record.scene}/${record.side} has non-positive sample_ns`);
    }
    if (record.warmup !== 1 || record.iterations !== 1 || record.threads !== 1) {
      throw new Error(
        `sample for ${record.scene}/${record.side} must be warmup=1, iterations=1, threads=1`,
      );
    }
    if (record.side === "sun" && !isPositiveInteger(record.commands)) {
      throw new Error(`Sun sample for ${record.scene} lacks a positive commands count`);
    }
    if (record.side === "rune") {
      if (!isPositiveInteger(record.instances)) {
        throw new Error(`Rune sample for ${record.scene} lacks a positive instances count`);
      }
      const gate = record.gate;
      if (
        typeof gate !== "object" ||
        gate === null ||
        gate.identical_two_runs !== true ||
        gate.nonblank !== true ||
        !(gate.distinct_colors >= 2) ||
        gate.pixels !== 262144 ||
        gate.alpha255_pixels !== 262144
      ) {
        throw new Error(`Rune sample for ${record.scene} failed its correctness gate`);
      }
    }
    samples.push(record);
  }
  return samples;
}

export function poolSamples(samples, rounds = 7) {
  for (const record of samples) {
    if (!EXPECTED_SCENES.includes(record.scene)) {
      throw new Error(`unexpected scene: ${String(record.scene)}`);
    }
  }
  if (!Number.isInteger(rounds) || rounds < 7) {
    throw new Error("paired pooling requires at least 7 rounds");
  }
  const scenes = [];
  for (const scene of EXPECTED_SCENES) {
    const bySide = { sun: [], rune: [] };
    for (const record of samples) {
      if (record.scene === scene) bySide[record.side].push(record);
    }
    for (const side of ["sun", "rune"]) {
      if (bySide[side].length !== rounds) {
        throw new Error(
          `${scene}/${side} has ${bySide[side].length} samples, expected ${rounds} (no pooling of incomplete pairs)`,
        );
      }
      const roundNumbers = bySide[side].map((r) => r.round).sort((a, b) => a - b);
      for (let index = 0; index < rounds; index += 1) {
        if (roundNumbers[index] !== index + 1) {
          throw new Error(`${scene}/${side} rounds are not exactly 1..${rounds}`);
        }
      }
      const orders = new Set(bySide[side].map((r) => r.order));
      if (orders.size !== 2) {
        throw new Error(
          `${scene}/${side} must have both sun-first and rune-first rounds (interleaving)`,
        );
      }
    }
    const sun = statsFor(bySide.sun.map((r) => r.sample_ns));
    const rune = statsFor(bySide.rune.map((r) => r.sample_ns));
    const gatePass = sun.p95_of_7_ns <= 1.1 * rune.p95_of_7_ns;
    scenes.push({
      id: scene,
      sun,
      rune,
      median_ratio_rune_over_sun: rune.median_ns / sun.median_ns,
      p95_ratio_rune_over_sun: rune.p95_of_7_ns / sun.p95_of_7_ns,
      gate: {
        rule: "sun p95 <= 1.1 * rune p95",
        pass: gatePass,
        outcome: gatePass ? "pass" : "sun-slower",
      },
    });
  }
  return {
    kind: "rune-paired-pooled",
    workload: "cold-full-repaint",
    rounds,
    warmup: 1,
    iterations: 1,
    threads: 1,
    scene_size_px: 512,
    scale_factor: 1,
    scenes,
  };
}

function main(argv) {
  if (argv.length < 1 || argv.length > 2) {
    console.error("usage: node pool-paired.mjs <samples.jsonl> [out.json]");
    process.exitCode = 2;
    return;
  }
  const samples = parseSamples(readFileSync(argv[0], "utf8"));
  const pooled = poolSamples(samples);
  const text = `${JSON.stringify(pooled, null, 2)}\n`;
  if (argv[1]) writeFileSync(argv[1], text);
  else process.stdout.write(text);
}

import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) main(process.argv.slice(2));
