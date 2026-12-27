#!/usr/bin/env node
// Validator for the standalone CPUI probe: pin, rendered evidence,
// determinism, measurements, equivalence classes, and host capture.
// Pure Node, no network, no competitor execution. Fails closed.

import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const PROBE_SCENES = [
  "rect",
  "rounded",
  "gradient",
  "clip",
  "image",
  "text",
];
export const UNSUPPORTED_SCENES = ["shadow", "transform", "layer"];
export const ALL_FIXED_SCENES = [
  ...PROBE_SCENES,
  ...UNSUPPORTED_SCENES,
];
export const CPUI_COMMIT = "1ae45c625a4f63c00e7c4814a406711393dda7bc";
export const CPUI_RELEASE = "v0.4.3";
export const CPUI_RUST_VERSION = "1.89";
export const EXPECTED_ARCHIVE_SHA256 =
  "ec03bc562b9118043b9445204941614925db3b9aa1e7961e30c85af2c6db4a0f";
export const EXPECTED_ARCHIVE_SIZE = 3837911;

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(HERE, "../..");

export class CpuiProbeError extends Error {
  constructor(message) {
    super(message);
    this.name = "CpuiProbeError";
  }
}

function fail(message) {
  throw new CpuiProbeError(message);
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function requireObject(value, path) {
  if (!isObject(value)) fail(`${path} must be an object`);
  return value;
}

function requireString(value, path) {
  if (typeof value !== "string" || value.trim().length === 0) {
    fail(`${path} must be a non-empty string`);
  }
  return value;
}

function requireSha256(value, path) {
  if (typeof value !== "string" || !/^[0-9a-f]{64}$/.test(value)) {
    fail(`${path} must be a lowercase SHA-256 hex digest`);
  }
  return value;
}

function readJson(path, label) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    fail(`cannot read or parse ${label} at ${path}: ${error.message}`);
  }
}

export function validatePin(pin, path = "pin.json") {
  requireObject(pin, path);
  if (pin.schemaVersion !== 1) fail(`${path}.schemaVersion must be 1`);
  if (pin.kind !== "moui-sun-cpui-probe-pin") {
    fail(`${path}.kind must be moui-sun-cpui-probe-pin`);
  }
  const framework = requireObject(pin.framework, `${path}.framework`);
  if (framework.id !== "cpui") fail(`${path}.framework.id must be cpui`);
  if (framework.name !== "CPUI") fail(`${path}.framework.name must be CPUI`);
  if (framework.repository !== "https://github.com/DEEIX-AI/cpui") {
    fail(`${path}.framework.repository must be the official DEEIX-AI/cpui repository`);
  }
  if (framework.release !== CPUI_RELEASE) {
    fail(`${path}.framework.release must be ${CPUI_RELEASE}`);
  }
  if (framework.tagCommit !== CPUI_COMMIT) {
    fail(`${path}.framework.tagCommit must be ${CPUI_COMMIT}`);
  }
  if (framework.workspaceRustVersion !== CPUI_RUST_VERSION) {
    fail(`${path}.framework.workspaceRustVersion must be ${CPUI_RUST_VERSION}`);
  }
  if (framework.workspaceVersion !== "0.4.3") {
    fail(`${path}.framework.workspaceVersion must be 0.4.3`);
  }
  const archive = requireObject(pin.archive, `${path}.archive`);
  if (archive.sha256 !== EXPECTED_ARCHIVE_SHA256) {
    fail(`${path}.archive.sha256 does not match the pinned archive digest`);
  }
  if (archive.sizeBytes !== EXPECTED_ARCHIVE_SIZE) {
    fail(`${path}.archive.sizeBytes must be ${EXPECTED_ARCHIVE_SIZE}`);
  }
  if (!String(archive.url ?? "").includes(CPUI_COMMIT)) {
    fail(`${path}.archive.url must be pinned to ${CPUI_COMMIT}`);
  }
  const probe = requireObject(pin.probe, `${path}.probe`);
  if (probe.crate !== "cpui-render") fail(`${path}.probe.crate must be cpui-render`);
  if (probe.renderer !== "cpui_render::Renderer::offscreen_with") {
    fail(`${path}.probe.renderer must be cpui_render::Renderer::offscreen_with`);
  }
  if (probe.sceneSize !== 512) fail(`${path}.probe.sceneSize must be 512`);
  if (probe.scaleFactor !== 1.0) fail(`${path}.probe.scaleFactor must be 1.0`);
  if (!Array.isArray(probe.fonts) || probe.fonts.length !== 3) {
    fail(`${path}.probe.fonts must list exactly three bundled fonts`);
  }
  for (const [index, font] of probe.fonts.entries()) {
    requireSha256(font.sha256, `${path}.probe.fonts[${index}].sha256`);
    requireString(font.path, `${path}.probe.fonts[${index}].path`);
    requireString(font.role, `${path}.probe.fonts[${index}].role`);
  }
  return pin;
}

export function validateFontFiles(pin, root = REPO_ROOT) {
  for (const font of pin.probe.fonts) {
    const absolute = join(root, font.path);
    if (!existsSync(absolute)) fail(`bundled font is missing: ${font.path}`);
    const digest = createHash("sha256").update(readFileSync(absolute)).digest("hex");
    if (digest !== font.sha256) {
      fail(`bundled font ${font.path} SHA-256 ${digest} != pin ${font.sha256}`);
    }
  }
  for (const license of pin.probe.fontLicenseFiles ?? []) {
    if (!existsSync(join(root, license))) fail(`font license file is missing: ${license}`);
  }
  return true;
}

function validateSceneSet(report, kind, label) {
  if (!Array.isArray(report.scenes)) fail(`${label}.scenes must be an array`);
  const seen = new Set();
  for (const [index, scene] of report.scenes.entries()) {
    const path = `${label}.scenes[${index}]`;
    requireObject(scene, path);
    const id = requireString(scene.id, `${path}.id`);
    if (!PROBE_SCENES.includes(id)) {
      fail(`${path}.id ${id} is not one of the six probed scenes`);
    }
    if (seen.has(id)) fail(`${label}.scenes contains duplicate scene ${id}`);
    seen.add(id);
    requireSha256(scene.checksum, `${path}.checksum`);
    if (scene.unsupportedCommands !== 0) {
      fail(`${path}.unsupportedCommands must be 0 for a probed scene`);
    }
    if (kind === "cpui-probe-render") {
      requireSha256(scene.pngSha256, `${path}.pngSha256`);
      if (scene.width !== 512 || scene.height !== 512) {
        fail(`${path} must be 512x512`);
      }
      if (scene.scale !== 1) fail(`${path}.scale must be 1`);
    }
  }
  for (const id of PROBE_SCENES) {
    if (!seen.has(id)) fail(`${label}.scenes is missing probed scene ${id}`);
  }
  if (report.scenes.length !== PROBE_SCENES.length) {
    fail(`${label}.scenes must contain exactly the six probed scenes`);
  }
  return report;
}

function validateFramework(report, label) {
  const framework = requireObject(report.framework, `${label}.framework`);
  if (framework.id !== "cpui") fail(`${label}.framework.id must be cpui`);
  if (framework.name !== "CPUI") fail(`${label}.framework.name must be CPUI`);
  if (framework.version !== "0.4.3") fail(`${label}.framework.version must be 0.4.3`);
  if (framework.commit !== CPUI_COMMIT) {
    fail(`${label}.framework.commit must be ${CPUI_COMMIT}`);
  }
  if (framework.repository !== "https://github.com/DEEIX-AI/cpui") {
    fail(`${label}.framework.repository must be the official DEEIX-AI/cpui repository`);
  }
  if (!String(framework.renderer ?? "").includes("offscreen_with")) {
    fail(`${label}.framework.renderer must name cpui_render::Renderer::offscreen_with`);
  }
  if (!String(framework.renderer ?? "").includes("CPU")) {
    fail(`${label}.framework.renderer must state the CPU (no GPU) route`);
  }
}

export function validateRenderReport(report, label = "render report") {
  requireObject(report, label);
  if (report.schemaVersion !== 1) fail(`${label}.schemaVersion must be 1`);
  if (report.kind !== "cpui-probe-render") {
    fail(`${label}.kind must be cpui-probe-render`);
  }
  validateFramework(report, label);
  validateSceneSet(report, "cpui-probe-render", label);
  return report;
}

function medianOf(sorted) {
  const count = sorted.length;
  return count % 2 === 1
    ? sorted[Math.floor(count / 2)]
    : (sorted[count / 2 - 1] + sorted[count / 2]) / 2;
}

function nearestRank(sorted, percentile) {
  const rank = Math.ceil(percentile * sorted.length);
  const index = rank < 1 ? 0 : rank > sorted.length ? sorted.length - 1 : rank - 1;
  return sorted[index];
}

function validateStatistics(statistics, sampleCount, path) {
  requireObject(statistics, path);
  for (const field of ["medianMs", "p95Ms", "minMs", "maxMs", "meanMs"]) {
    if (typeof statistics[field] !== "number" || !Number.isFinite(statistics[field]) ||
        statistics[field] <= 0) {
      fail(`${path}.${field} must be a finite positive number`);
    }
  }
  if (statistics.p95Ms < statistics.medianMs) fail(`${path}.p95Ms must be >= medianMs`);
  if (statistics.minMs > statistics.medianMs || statistics.medianMs > statistics.maxMs) {
    fail(`${path} min/median/max are inconsistent`);
  }
  if (!Array.isArray(statistics.samplesMs) ||
      statistics.samplesMs.length !== sampleCount) {
    fail(`${path}.samplesMs must contain exactly ${sampleCount} samples`);
  }
  for (const [index, sample] of statistics.samplesMs.entries()) {
    if (typeof sample !== "number" || !Number.isFinite(sample) || sample <= 0) {
      fail(`${path}.samplesMs[${index}] must be a finite positive number`);
    }
  }
  const sorted = [...statistics.samplesMs].sort((a, b) => a - b);
  const tolerance = 1e-9;
  if (Math.abs(medianOf(sorted) - statistics.medianMs) > tolerance) {
    fail(`${path}.medianMs does not match the median of samplesMs`);
  }
  if (Math.abs(nearestRank(sorted, 0.95) - statistics.p95Ms) > tolerance) {
    fail(`${path}.p95Ms does not match the nearest-rank p95 of samplesMs`);
  }
  if (Math.abs(sorted[0] - statistics.minMs) > tolerance ||
      Math.abs(sorted[sorted.length - 1] - statistics.maxMs) > tolerance) {
    fail(`${path} minMs/maxMs do not match samplesMs`);
  }
  const mean = statistics.samplesMs.reduce((sum, v) => sum + v, 0) / statistics.samplesMs.length;
  if (Math.abs(mean - statistics.meanMs) > 1e-6) {
    fail(`${path}.meanMs does not match samplesMs`);
  }
}

export function validateBenchReport(report, label = "bench report") {
  requireObject(report, label);
  if (report.schemaVersion !== 1) fail(`${label}.schemaVersion must be 1`);
  if (report.kind !== "cpui-probe-bench") fail(`${label}.kind must be cpui-probe-bench`);
  validateFramework(report, label);
  const methodology = requireObject(report.methodology, `${label}.methodology`);
  if (methodology.sceneWidth !== 512 || methodology.sceneHeight !== 512) {
    fail(`${label}.methodology must use 512x512 scenes`);
  }
  if (methodology.scaleFactor !== 1) fail(`${label}.methodology.scaleFactor must be 1`);
  if (!Number.isInteger(methodology.warmup) || methodology.warmup < 1) {
    fail(`${label}.methodology.warmup must be an integer >= 1`);
  }
  if (!Number.isInteger(methodology.samples) || methodology.samples < 5) {
    fail(`${label}.methodology.samples must be an integer >= 5`);
  }
  if (!Number.isInteger(methodology.iterations) || methodology.iterations < 1) {
    fail(`${label}.methodology.iterations must be an integer >= 1`);
  }
  if (methodology.buildMode !== "release") {
    fail(`${label}.methodology.buildMode must be release`);
  }
  requireString(methodology.clock, `${label}.methodology.clock`);
  requireString(methodology.statistic, `${label}.methodology.statistic`);
  validateSceneSet(report, "cpui-probe-bench", label);
  for (const [index, scene] of report.scenes.entries()) {
    const path = `${label}.scenes[${index}]`;
    if (scene.iterations !== methodology.iterations) {
      fail(`${path}.iterations must match methodology.iterations`);
    }
    if (scene.sampleCount !== methodology.samples) {
      fail(`${path}.sampleCount must match methodology.samples`);
    }
    validateStatistics(scene.statistics, scene.sampleCount, `${path}.statistics`);
  }
  return report;
}

export function assertDeterministic(renderA, renderB, label = "determinism") {
  validateRenderReport(renderA, `${label} run A`);
  validateRenderReport(renderB, `${label} run B`);
  const byIdA = new Map(renderA.scenes.map((scene) => [scene.id, scene]));
  for (const sceneB of renderB.scenes) {
    const sceneA = byIdA.get(sceneB.id);
    if (!sceneA) fail(`${label}: run B has scene ${sceneB.id} absent from run A`);
    if (sceneA.checksum !== sceneB.checksum) {
      fail(`${label}: ${sceneB.id} checksum differs between runs (${sceneA.checksum} != ${sceneB.checksum})`);
    }
    if (sceneA.pngSha256 !== sceneB.pngSha256) {
      fail(`${label}: ${sceneB.id} PNG SHA-256 differs between runs`);
    }
  }
  return true;
}

export function assertBenchChecksumsMatch(bench, render, label = "bench checksums") {
  validateBenchReport(bench, `${label} bench`);
  validateRenderReport(render, `${label} render`);
  const byId = new Map(render.scenes.map((scene) => [scene.id, scene]));
  for (const scene of bench.scenes) {
    const reference = byId.get(scene.id);
    if (!reference) fail(`${label}: bench scene ${scene.id} has no render reference`);
    if (scene.checksum !== reference.checksum) {
      fail(`${label}: ${scene.id} bench checksum ${scene.checksum} != render checksum ${reference.checksum}`);
    }
  }
  return true;
}

export function validateEquivalence(doc, label = "equivalence") {
  requireObject(doc, label);
  if (doc.schemaVersion !== 1) fail(`${label}.schemaVersion must be 1`);
  if (doc.kind !== "moui-sun-cpui-probe-equivalence") {
    fail(`${label}.kind must be moui-sun-cpui-probe-equivalence`);
  }
  const classes = requireObject(doc.classes, `${label}.classes`);
  const required = {
    "matched": ["rect", "rounded", "clip"],
    "unmatched": ["gradient", "image", "text"],
    "unsupported": UNSUPPORTED_SCENES,
  };
  const seen = new Set();
  for (const [name, ids] of Object.entries(required)) {
    if (!Array.isArray(classes[name])) fail(`${label}.classes.${name} must be an array`);
    if (classes[name].length !== ids.length ||
        !ids.every((id) => classes[name].includes(id))) {
      fail(`${label}.classes.${name} must be exactly ${JSON.stringify(ids)}`);
    }
    for (const id of ids) {
      if (seen.has(id)) fail(`${label}: scene ${id} appears in more than one class`);
      seen.add(id);
    }
  }
  if (seen.size !== 9) fail(`${label}: classes must cover exactly the nine fixed scenes`);
  requireString(doc.pairing, `${label}.pairing`);
  if (!/paired ratios are computed only for the matched scenes/i.test(doc.pairing)) {
    fail(`${label}.pairing must restrict paired ratios to the matched scenes`);
  }
  if (!/no ratio is computed for any of them/i.test(doc.pairing)) {
    fail(`${label}.pairing must state that no ratio is computed for unmatched/unsupported scenes`);
  }
  return doc;
}

export function validateHost(host, label = "host") {
  requireObject(host, label);
  if (host.schemaVersion !== 1) fail(`${label}.schemaVersion must be 1`);
  if (host.kind !== "moui-sun-cpui-probe-host") {
    fail(`${label}.kind must be moui-sun-cpui-probe-host`);
  }
  requireString(host.observedAt, `${label}.observedAt`);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(host.observedAt)) {
    fail(`${label}.observedAt must be a UTC timestamp`);
  }
  requireString(host.os, `${label}.os`);
  requireString(host.arch, `${label}.arch`);
  requireString(host.cpu, `${label}.cpu`);
  requireString(host.gpu, `${label}.gpu`);
  requireString(host.powerMode, `${label}.powerMode`);
  requireString(host.rustc, `${label}.rustc`);
  requireString(host.cargo, `${label}.cargo`);
  if (!/rustc 1\.(8[9]|9\d|\d{3})\./.test(host.rustc)) {
    fail(`${label}.rustc must report Rust >= 1.89`);
  }
  requireSha256(host.binarySha256, `${label}.binarySha256`);
  if (host.noGpuOrDisplay !== true) fail(`${label}.noGpuOrDisplay must be true`);
  if (host.cpuiCommit !== CPUI_COMMIT) fail(`${label}.cpuiCommit must be ${CPUI_COMMIT}`);
  return host;
}

export function loadJson(path, label) {
  return readJson(resolve(path), label);
}

export function main(argv = process.argv.slice(2)) {
  const args = new Map();
  for (let i = 0; i < argv.length; i += 2) {
    if (!argv[i].startsWith("--") || argv[i + 1] === undefined) {
      fail(`usage: validate.mjs --pin <path> --render <path> --render2 <path> --bench <path> --equivalence <path> --host <path>`);
    }
    args.set(argv[i], argv[i + 1]);
  }
  for (const flag of ["--pin", "--render", "--render2", "--bench", "--equivalence", "--host"]) {
    if (!args.has(flag)) fail(`missing required flag ${flag}`);
  }
  const pin = validatePin(loadJson(args.get("--pin"), "pin"));
  validateFontFiles(pin);
  const renderA = validateRenderReport(loadJson(args.get("--render"), "render run 1"));
  const renderB = validateRenderReport(loadJson(args.get("--render2"), "render run 2"));
  assertDeterministic(renderA, renderB);
  const bench = validateBenchReport(loadJson(args.get("--bench"), "bench"));
  assertBenchChecksumsMatch(bench, renderA);
  validateEquivalence(loadJson(args.get("--equivalence"), "equivalence"));
  validateHost(loadJson(args.get("--host"), "host"));
  console.log("cpui-probe validation passed: pin, fonts, determinism, bench, equivalence, host");
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    process.exit(main());
  } catch (error) {
    console.error(`cpui-probe validation FAILED: ${error.message}`);
    process.exit(1);
  }
}
