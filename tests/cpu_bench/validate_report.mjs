import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const expectedScenes = [
  "rect",
  "rounded",
  "gradient",
  "shadow",
  "text",
  "image",
  "clip",
  "transform",
  "layer",
];

function fail(message) {
  console.error(`cpu bench report invalid: ${message}`);
  process.exit(1);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function requireString(value, field) {
  if (typeof value !== "string" || value.length === 0) {
    fail(`${field} must be a non-empty string`);
  }
  return value;
}

function requireNumber(value, field) {
  if (!isFiniteNumber(value)) {
    fail(`${field} must be a finite number`);
  }
  return value;
}

const args = process.argv.slice(2);
if (args.length < 1) {
  fail("usage: node tests/cpu_bench/validate_report.mjs <report.json> [report.md] [--smoke]");
}
const jsonPath = resolve(args[0]);
const mdPath = args[1] && args[1] !== "--smoke" ? resolve(args[1]) : null;
const smoke = args.includes("--smoke");

let report;
try {
  report = JSON.parse(readFileSync(jsonPath, "utf8"));
} catch (error) {
  fail(`cannot read or parse ${jsonPath}: ${error.message}`);
}

if (report.schema_version !== 1) {
  fail("schema_version must be 1");
}
if (report.kind !== "moui-sun-cpu-bench") {
  fail("kind must be moui-sun-cpu-bench");
}
requireString(report.git_sha, "git_sha");
requireString(report.host_os, "host_os");
requireString(report.host_arch, "host_arch");
if (!report.methodology || typeof report.methodology !== "object") {
  fail("methodology must be an object");
}
if (report.methodology.scene_width !== 512 || report.methodology.scene_height !== 512) {
  fail("benchmark scenes must stay fixed at 512x512");
}
if (report.methodology.scale_factor !== 1) {
  fail("benchmark scale_factor must stay fixed at 1");
}
if (!Array.isArray(report.scenes)) {
  fail("scenes must be an array");
}

const seen = new Set();
for (const scene of report.scenes) {
  const id = requireString(scene.id, "scene.id");
  if (seen.has(id)) {
    fail(`duplicate scene ${id}`);
  }
  seen.add(id);
  if (!expectedScenes.includes(id)) {
    fail(`unexpected scene ${id}`);
  }
  if (!scene.size || scene.size.width !== 512 || scene.size.height !== 512) {
    fail(`${id} scene size must be 512x512`);
  }
  if (!Number.isInteger(scene.sample_count) || scene.sample_count < 5) {
    fail(`${id} sample_count must be at least 5`);
  }
  if (smoke && (scene.sample_count !== 5 || scene.iterations !== 1)) {
    fail(`${id} smoke run must use 5 samples and 1 iteration`);
  }
  if (scene.unsupported_commands !== 0) {
    fail(`${id} rendered unsupported commands`);
  }
  if (typeof scene.frame_checksum !== "string" || !scene.frame_checksum.startsWith("fnv1a32:")) {
    fail(`${id} frame_checksum is missing`);
  }
  const stats = scene.statistics;
  if (!stats || typeof stats !== "object") {
    fail(`${id} statistics must be an object`);
  }
  const median = requireNumber(stats.median_ms, `${id}.statistics.median_ms`);
  const p95 = requireNumber(stats.p95_ms, `${id}.statistics.p95_ms`);
  const min = requireNumber(stats.min_ms, `${id}.statistics.min_ms`);
  const max = requireNumber(stats.max_ms, `${id}.statistics.max_ms`);
  const mean = requireNumber(stats.mean_ms, `${id}.statistics.mean_ms`);
  requireNumber(stats.elapsed_ms, `${id}.statistics.elapsed_ms`);
  requireNumber(stats.iterations_per_second, `${id}.statistics.iterations_per_second`);
  if (!Array.isArray(stats.samples_ms) || stats.samples_ms.length !== scene.sample_count) {
    fail(`${id} samples_ms must contain sample_count finite samples`);
  }
  for (const sample of stats.samples_ms) {
    requireNumber(sample, `${id}.statistics.samples_ms[]`);
  }
  if (median <= 0 || p95 <= 0 || min <= 0 || max <= 0 || mean <= 0) {
    fail(`${id} timing statistics must be positive`);
  }
  if (min > median || median > max || p95 < median) {
    fail(`${id} timing statistics are inconsistent`);
  }
}

for (const id of expectedScenes) {
  if (!seen.has(id)) {
    fail(`missing scene ${id}`);
  }
}

if (mdPath) {
  let markdown;
  try {
    markdown = readFileSync(mdPath, "utf8");
  } catch (error) {
    fail(`cannot read ${mdPath}: ${error.message}`);
  }
  if (markdown.includes("NaN")) {
    fail("Markdown report contains NaN");
  }
  for (const id of expectedScenes) {
    if (!markdown.includes(`| ${id} |`)) {
      fail(`Markdown report is missing ${id}`);
    }
  }
}

console.log(
  `cpu bench report ok: ${report.scenes.length} scenes, ` +
  `${report.methodology.scene_width}x${report.methodology.scene_height}, ` +
  `${report.scenes[0].sample_count} samples`,
);
