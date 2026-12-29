#!/usr/bin/env node
// Fail-closed validator for the Sun/CPUI paired benchmark: pin, matched
// scene set, per-side correctness, interleaved raw samples, statistics,
// and the CPU gate (Sun p95 <= 1.1x CPUI p95) over matched scenes only.
// Pure Node, no network. A non-equivalent scene, a missing sample, a
// stale checksum, or a failed gate is reported, never silently passed.

import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const PAIRED_SCENES = ["rect", "rounded", "clip"];
export const UNMATCHED_SCENES = ["gradient", "image", "text"];
export const UNSUPPORTED_SCENES = ["shadow", "transform", "layer"];
export const GATE_RATIO = 1.1;
export const CPUI_COMMIT = "1ae45c625a4f63c00e7c4814a406711393dda7bc";
export const CPUI_RELEASE = "v0.4.3";
export const EXPECTED_ARCHIVE_SHA256 =
  "ec03bc562b9118043b9445204941614925db3b9aa1e7961e30c85af2c6db4a0f";
export const EXPECTED_ARCHIVE_SIZE = 3837911;

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(HERE, "../..");

export class PairedError extends Error {
  constructor(message) {
    super(message);
    this.name = "PairedError";
  }
}

function fail(message) {
  throw new PairedError(message);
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

function requireFnv(value, path) {
  if (typeof value !== "string" || !/^fnv1a32:\d+$/.test(value)) {
    fail(`${path} must be an fnv1a32:<decimal> checksum`);
  }
  return value;
}

export function readJson(path, label) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    fail(`cannot read or parse ${label} at ${path}: ${error.message}`);
  }
}

export function medianOf(sorted) {
  const count = sorted.length;
  return count % 2 === 1
    ? sorted[Math.floor(count / 2)]
    : (sorted[count / 2 - 1] + sorted[count / 2]) / 2;
}

export function nearestRank(sorted, percentile) {
  const rank = Math.ceil(percentile * sorted.length);
  const index = rank < 1 ? 0 : rank > sorted.length ? sorted.length - 1 : rank - 1;
  return sorted[index];
}

export function validatePinIdentity(pin, label = "pin") {
  requireObject(pin, label);
  if (pin.schemaVersion !== 1) fail(`${label}.schemaVersion must be 1`);
  if (pin.kind !== "moui-sun-cpui-probe-pin") {
    fail(`${label}.kind must be moui-sun-cpui-probe-pin`);
  }
  const framework = requireObject(pin.framework, `${label}.framework`);
  if (framework.release !== CPUI_RELEASE) fail(`${label}.framework.release must be ${CPUI_RELEASE}`);
  if (framework.tagCommit !== CPUI_COMMIT) fail(`${label}.framework.tagCommit must be ${CPUI_COMMIT}`);
  if (framework.workspaceRustVersion !== "1.89") {
    fail(`${label}.framework.workspaceRustVersion must be 1.89`);
  }
  if (framework.workspaceVersion !== "0.4.3") fail(`${label}.framework.workspaceVersion must be 0.4.3`);
  const archive = requireObject(pin.archive, `${label}.archive`);
  if (archive.sha256 !== EXPECTED_ARCHIVE_SHA256) fail(`${label}.archive.sha256 does not match the pinned archive digest`);
  if (archive.sizeBytes !== EXPECTED_ARCHIVE_SIZE) fail(`${label}.archive.sizeBytes must be ${EXPECTED_ARCHIVE_SIZE}`);
  if (!String(archive.url ?? "").includes(CPUI_COMMIT)) {
    fail(`${label}.archive.url must be pinned to ${CPUI_COMMIT}`);
  }
  return pin;
}

function validateMatchedSceneSet(scenes, label, checksumField) {
  if (!Array.isArray(scenes) || scenes.length !== PAIRED_SCENES.length) {
    fail(`${label}.scenes must contain exactly the ${PAIRED_SCENES.length} matched scenes`);
  }
  const seen = new Set();
  for (const scene of scenes) {
    requireObject(scene, `${label}.scenes[]`);
    if (!PAIRED_SCENES.includes(scene.id)) {
      fail(`${label} scene ${scene.id} is not a matched scene (matched: ${PAIRED_SCENES.join(", ")})`);
    }
    if (seen.has(scene.id)) fail(`${label}.scenes contains duplicate scene ${scene.id}`);
    seen.add(scene.id);
    const unsupported = scene.unsupportedCommands ?? scene.unsupported_commands;
    if (unsupported !== 0) {
      fail(`${label} scene ${scene.id} must report unsupportedCommands 0`);
    }
    if (typeof scene[checksumField] !== "string" || scene[checksumField].length === 0) {
      fail(`${label} scene ${scene.id} is missing ${checksumField}`);
    }
  }
  for (const id of PAIRED_SCENES) {
    if (!seen.has(id)) fail(`${label}.scenes is missing matched scene ${id}`);
  }
  return scenes;
}

export function validateCpuiCorrectness(report, label = "cpui correctness") {
  requireObject(report, label);
  if (report.schemaVersion !== 1) fail(`${label}.schemaVersion must be 1`);
  if (report.kind !== "cpui-paired-correctness") fail(`${label}.kind must be cpui-paired-correctness`);
  const framework = requireObject(report.framework, `${label}.framework`);
  if (framework.id !== "cpui" || framework.version !== "0.4.3" || framework.commit !== CPUI_COMMIT) {
    fail(`${label}.framework must identify pinned CPUI ${CPUI_RELEASE} (${CPUI_COMMIT})`);
  }
  const methodology = requireObject(report.methodology, `${label}.methodology`);
  if (methodology.sceneWidth !== 512 || methodology.sceneHeight !== 512) fail(`${label}.methodology must use 512x512`);
  if (methodology.scaleFactor !== 1) fail(`${label}.methodology.scaleFactor must be 1`);
  if (methodology.warmup !== 1) fail(`${label}.methodology.warmup must be 1`);
  const scenes = validateMatchedSceneSet(report.scenes, label, "checksum");
  for (const scene of scenes) {
    requireSha256(scene.checksum, `${label} scene ${scene.id} checksum`);
    requireSha256(scene.repeatChecksum, `${label} scene ${scene.id} repeatChecksum`);
    if (scene.checksum !== scene.repeatChecksum) {
      fail(`${label} scene ${scene.id} is not deterministic: ${scene.checksum} != ${scene.repeatChecksum}`);
    }
    if (scene.width !== 512 || scene.height !== 512) fail(`${label} scene ${scene.id} must be 512x512`);
    if (scene.scale !== 1) fail(`${label} scene ${scene.id} scale must be 1`);
    if (!Number.isInteger(scene.distinctColors) || scene.distinctColors < 2) {
      fail(`${label} scene ${scene.id} must report at least 2 distinct colours`);
    }
    if (!Number.isInteger(scene.nonclearPixels) || scene.nonclearPixels <= 0) {
      fail(`${label} scene ${scene.id} must report a non-blank frame`);
    }
  }
  return report;
}

export function validateSunCorrectness(report, label = "sun correctness") {
  requireObject(report, label);
  if (report.schema_version !== 1) fail(`${label}.schema_version must be 1`);
  if (report.kind !== "sun-paired-correctness") fail(`${label}.kind must be sun-paired-correctness`);
  const methodology = requireObject(report.methodology, `${label}.methodology`);
  if (methodology.scene_width !== 512 || methodology.scene_height !== 512) {
    fail(`${label}.methodology must use 512x512`);
  }
  if (methodology.scale_factor !== 1) fail(`${label}.methodology.scale_factor must be 1`);
  if (methodology.warmup !== 1) fail(`${label}.methodology.warmup must be 1`);
  const scenes = validateMatchedSceneSet(report.scenes, label, "frame_checksum");
  for (const scene of scenes) {
    requireFnv(scene.frame_checksum, `${label} scene ${scene.id} frame_checksum`);
    requireFnv(scene.repeat_checksum, `${label} scene ${scene.id} repeat_checksum`);
    if (scene.frame_checksum !== scene.repeat_checksum) {
      fail(`${label} scene ${scene.id} is not deterministic: ${scene.frame_checksum} != ${scene.repeat_checksum}`);
    }
    if (scene.size?.width !== 512 || scene.size?.height !== 512) {
      fail(`${label} scene ${scene.id} must be 512x512`);
    }
    if (!Number.isInteger(scene.distinct_colors) || scene.distinct_colors < 2) {
      fail(`${label} scene ${scene.id} must report at least 2 distinct colours`);
    }
    if (!Number.isInteger(scene.nonclear_pixels) || scene.nonclear_pixels <= 0) {
      fail(`${label} scene ${scene.id} must report a non-blank frame`);
    }
  }
  return report;
}

export function assertCpuiCorrectnessDeterministic(first, second, label = "cpui correctness determinism") {
  validateCpuiCorrectness(first, `${label} run 1`);
  validateCpuiCorrectness(second, `${label} run 2`);
  const byId = new Map(first.scenes.map((scene) => [scene.id, scene]));
  for (const scene of second.scenes) {
    const reference = byId.get(scene.id);
    if (!reference) fail(`${label}: run 2 has scene ${scene.id} absent from run 1`);
    if (scene.checksum !== reference.checksum) {
      fail(`${label}: ${scene.id} checksum differs between runs (${reference.checksum} != ${scene.checksum})`);
    }
    if (scene.nonclearPixels !== reference.nonclearPixels) {
      fail(`${label}: ${scene.id} nonclearPixels differs between runs`);
    }
  }
  return true;
}

export function assertSunCorrectnessDeterministic(first, second, label = "sun correctness determinism") {
  validateSunCorrectness(first, `${label} run 1`);
  validateSunCorrectness(second, `${label} run 2`);
  const byId = new Map(first.scenes.map((scene) => [scene.id, scene]));
  for (const scene of second.scenes) {
    const reference = byId.get(scene.id);
    if (!reference) fail(`${label}: run 2 has scene ${scene.id} absent from run 1`);
    if (scene.frame_checksum !== reference.frame_checksum) {
      fail(`${label}: ${scene.id} frame checksum differs between runs`);
    }
    if (scene.nonclear_pixels !== reference.nonclear_pixels) {
      fail(`${label}: ${scene.id} nonclear_pixels differs between runs`);
    }
  }
  return true;
}

function validateStatistics(statistics, sampleCount, path) {
  requireObject(statistics, path);
  for (const field of ["medianMs", "p95Ms", "minMs", "maxMs", "meanMs"]) {
    if (typeof statistics[field] !== "number" || !Number.isFinite(statistics[field]) || statistics[field] <= 0) {
      fail(`${path}.${field} must be a finite positive number`);
    }
  }
  if (statistics.p95Ms < statistics.medianMs) fail(`${path}.p95Ms must be >= medianMs`);
  if (statistics.minMs > statistics.medianMs || statistics.medianMs > statistics.maxMs) {
    fail(`${path} min/median/max are inconsistent`);
  }
  if (!Array.isArray(statistics.samplesMs) || statistics.samplesMs.length !== sampleCount) {
    fail(`${path}.samplesMs must contain exactly ${sampleCount} raw samples`);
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
  if (Math.abs(mean - statistics.meanMs) > 1e-6) fail(`${path}.meanMs does not match samplesMs`);
}

export function validateCpuiPairedBench(report, label = "cpui paired bench") {
  requireObject(report, label);
  if (report.schemaVersion !== 1) fail(`${label}.schemaVersion must be 1`);
  if (report.kind !== "cpui-paired-bench") fail(`${label}.kind must be cpui-paired-bench`);
  const framework = requireObject(report.framework, `${label}.framework`);
  if (framework.id !== "cpui" || framework.version !== "0.4.3" || framework.commit !== CPUI_COMMIT) {
    fail(`${label}.framework must identify pinned CPUI ${CPUI_RELEASE} (${CPUI_COMMIT})`);
  }
  const methodology = requireObject(report.methodology, `${label}.methodology`);
  if (methodology.sceneWidth !== 512 || methodology.sceneHeight !== 512) fail(`${label}.methodology must use 512x512`);
  if (methodology.scaleFactor !== 1) fail(`${label}.methodology.scaleFactor must be 1`);
  if (methodology.warmup !== 1) fail(`${label}.methodology.warmup must be 1`);
  if (!Number.isInteger(methodology.samples) || methodology.samples < 7) {
    fail(`${label}.methodology.samples must be an integer >= 7`);
  }
  if (methodology.iterations !== 1) fail(`${label}.methodology.iterations must be 1`);
  if (methodology.buildMode !== "release") fail(`${label}.methodology.buildMode must be release`);
  if (methodology.threads !== 1) fail(`${label}.methodology.threads must be 1`);
  if (!Array.isArray(methodology.matchedScenes) ||
      methodology.matchedScenes.length !== PAIRED_SCENES.length ||
      !PAIRED_SCENES.every((id) => methodology.matchedScenes.includes(id))) {
    fail(`${label}.methodology.matchedScenes must be exactly ${JSON.stringify(PAIRED_SCENES)}`);
  }
  const scenes = validateMatchedSceneSet(report.scenes, label, "checksum");
  for (const scene of scenes) {
    requireSha256(scene.checksum, `${label} scene ${scene.id} checksum`);
    if (!Number.isInteger(scene.distinctColors) || scene.distinctColors < 2) {
      fail(`${label} scene ${scene.id} must report at least 2 distinct colours`);
    }
    if (!Number.isInteger(scene.nonclearPixels) || scene.nonclearPixels <= 0) {
      fail(`${label} scene ${scene.id} must report a non-blank frame`);
    }
    if (scene.iterations !== 1) fail(`${label} scene ${scene.id} iterations must be 1`);
    if (scene.sampleCount !== methodology.samples) {
      fail(`${label} scene ${scene.id} sampleCount must match methodology.samples`);
    }
    validateStatistics(scene.statistics, scene.sampleCount, `${label} scene ${scene.id} statistics`);
  }
  return report;
}

function validateSunStatistics(statistics, sampleCount, path) {
  requireObject(statistics, path);
  for (const field of ["median_ms", "p95_ms", "min_ms", "max_ms", "mean_ms"]) {
    if (typeof statistics[field] !== "number" || !Number.isFinite(statistics[field]) || statistics[field] <= 0) {
      fail(`${path}.${field} must be a finite positive number`);
    }
  }
  if (statistics.p95_ms < statistics.median_ms) fail(`${path}.p95_ms must be >= median_ms`);
  if (statistics.min_ms > statistics.median_ms || statistics.median_ms > statistics.max_ms) {
    fail(`${path} min/median/max are inconsistent`);
  }
  if (!Array.isArray(statistics.samples_ms) || statistics.samples_ms.length !== sampleCount) {
    fail(`${path}.samples_ms must contain exactly ${sampleCount} raw samples`);
  }
  for (const [index, sample] of statistics.samples_ms.entries()) {
    if (typeof sample !== "number" || !Number.isFinite(sample) || sample <= 0) {
      fail(`${path}.samples_ms[${index}] must be a finite positive number`);
    }
  }
  const sorted = [...statistics.samples_ms].sort((a, b) => a - b);
  const tolerance = 1e-9;
  if (Math.abs(medianOf(sorted) - statistics.median_ms) > tolerance) {
    fail(`${path}.median_ms does not match the median of samples_ms`);
  }
  if (Math.abs(nearestRank(sorted, 0.95) - statistics.p95_ms) > tolerance) {
    fail(`${path}.p95_ms does not match the nearest-rank p95 of samples_ms`);
  }
  if (Math.abs(sorted[0] - statistics.min_ms) > tolerance ||
      Math.abs(sorted[sorted.length - 1] - statistics.max_ms) > tolerance) {
    fail(`${path} min_ms/max_ms do not match samples_ms`);
  }
  const mean = statistics.samples_ms.reduce((sum, v) => sum + v, 0) / statistics.samples_ms.length;
  if (Math.abs(mean - statistics.mean_ms) > 1e-6) fail(`${path}.mean_ms does not match samples_ms`);
}

export function validateSunPaired(report, label = "sun paired") {
  requireObject(report, label);
  if (report.schema_version !== 1) fail(`${label}.schema_version must be 1`);
  if (report.kind !== "moui-sun-cpui-paired") fail(`${label}.kind must be moui-sun-cpui-paired`);
  if (report.build_mode !== "release") fail(`${label}.build_mode must be release`);
  const methodology = requireObject(report.methodology, `${label}.methodology`);
  if (methodology.scene_width !== 512 || methodology.scene_height !== 512) {
    fail(`${label}.methodology must use 512x512`);
  }
  if (methodology.scale_factor !== 1) fail(`${label}.methodology.scale_factor must be 1`);
  if (methodology.warmup !== 1) fail(`${label}.methodology.warmup must be 1`);
  if (!Number.isInteger(methodology.samples) || methodology.samples < 7) {
    fail(`${label}.methodology.samples must be an integer >= 7`);
  }
  if (methodology.iterations !== 1) fail(`${label}.methodology.iterations must be 1`);
  if (!Number.isInteger(methodology.rounds) || methodology.rounds < 1) {
    fail(`${label}.methodology.rounds must be an integer >= 1`);
  }
  if (!["sun-first", "cpui-first"].includes(methodology.order)) {
    fail(`${label}.methodology.order must be sun-first or cpui-first`);
  }
  if (!Array.isArray(report.matched_scenes) ||
      report.matched_scenes.length !== PAIRED_SCENES.length ||
      !PAIRED_SCENES.every((id) => report.matched_scenes.includes(id))) {
    fail(`${label}.matched_scenes must be exactly ${JSON.stringify(PAIRED_SCENES)}`);
  }
  const gate = requireObject(report.gate, `${label}.gate`);
  if (gate.ratio_threshold !== GATE_RATIO) fail(`${label}.gate.ratio_threshold must be ${GATE_RATIO}`);
  const sun = requireObject(report.sun, `${label}.sun`);
  const scenes = validateMatchedSceneSet(sun.scenes, `${label}.sun`, "frame_checksum");
  for (const scene of scenes) {
    requireFnv(scene.frame_checksum, `${label} scene ${scene.id} frame_checksum`);
    requireFnv(scene.repeat_checksum, `${label} scene ${scene.id} repeat_checksum`);
    if (scene.frame_checksum !== scene.repeat_checksum) {
      fail(`${label} scene ${scene.id} is not deterministic`);
    }
    if (scene.size?.width !== 512 || scene.size?.height !== 512) {
      fail(`${label} scene ${scene.id} must be 512x512`);
    }
    if (!Number.isInteger(scene.distinct_colors) || scene.distinct_colors < 2) {
      fail(`${label} scene ${scene.id} must report at least 2 distinct colours`);
    }
    if (!Number.isInteger(scene.nonclear_pixels) || scene.nonclear_pixels <= 0) {
      fail(`${label} scene ${scene.id} must report a non-blank frame`);
    }
    if (scene.iterations !== 1) fail(`${label} scene ${scene.id} iterations must be 1`);
    if (scene.sample_count !== methodology.samples) {
      fail(`${label} scene ${scene.id} sample_count must match methodology.samples`);
    }
    validateSunStatistics(scene.statistics, scene.sample_count, `${label} scene ${scene.id} statistics`);
  }
  return report;
}

export function assertCpuiBenchChecksumsMatch(correctness, bench, label = "cpui paired bench checksums") {
  validateCpuiCorrectness(correctness, `${label} correctness`);
  validateCpuiPairedBench(bench, `${label} bench`);
  const byId = new Map(correctness.scenes.map((scene) => [scene.id, scene]));
  for (const scene of bench.scenes) {
    const reference = byId.get(scene.id);
    if (!reference) fail(`${label}: bench scene ${scene.id} has no correctness reference`);
    if (scene.checksum !== reference.checksum) {
      fail(`${label}: ${scene.id} bench checksum ${scene.checksum} != correctness checksum ${reference.checksum}`);
    }
    if (scene.nonclearPixels !== reference.nonclearPixels) {
      fail(`${label}: ${scene.id} bench nonclearPixels != correctness nonclearPixels`);
    }
  }
  return true;
}

export function assertSunChecksumsMatch(correctness, paired, label = "sun paired checksums") {
  validateSunCorrectness(correctness, `${label} correctness`);
  validateSunPaired(paired, `${label} paired`);
  const byId = new Map(correctness.scenes.map((scene) => [scene.id, scene]));
  for (const scene of paired.sun.scenes) {
    const reference = byId.get(scene.id);
    if (!reference) fail(`${label}: paired scene ${scene.id} has no correctness reference`);
    if (scene.frame_checksum !== reference.frame_checksum) {
      fail(`${label}: ${scene.id} paired checksum != correctness checksum`);
    }
  }
  return true;
}

/// Gate over one interleaved round: Sun p95 <= 1.1x CPUI p95 per matched
/// scene. Returns per-scene verdicts; a failed verdict is data, not an
/// exception, so honest failures stay visible in the evidence.
export function evaluateGate(sunReport, cpuiReport, label = "gate") {
  validateSunPaired(sunReport, `${label} sun`);
  validateCpuiPairedBench(cpuiReport, `${label} cpui`);
  const cpuiById = new Map(cpuiReport.scenes.map((scene) => [scene.id, scene]));
  const verdicts = [];
  for (const scene of sunReport.sun.scenes) {
    const cpui = cpuiById.get(scene.id);
    if (!cpui) fail(`${label}: CPUI report has no scene ${scene.id}`);
    const ratio = scene.statistics.p95_ms / cpui.statistics.p95Ms;
    verdicts.push({
      id: scene.id,
      sunP95Ms: scene.statistics.p95_ms,
      cpuiP95Ms: cpui.statistics.p95Ms,
      ratio,
      passed: ratio <= GATE_RATIO,
    });
  }
  return {
    threshold: GATE_RATIO,
    scenes: verdicts,
    passed: verdicts.every((verdict) => verdict.passed),
  };
}

export function validateWorkloadContract(contract, label = "workload contract") {
  requireObject(contract, label);
  if (contract.schemaVersion !== 1) fail(`${label}.schemaVersion must be 1`);
  if (contract.kind !== "moui-sun-cpui-paired-workload-contract") {
    fail(`${label}.kind must be moui-sun-cpui-paired-workload-contract`);
  }
  if (!Array.isArray(contract.matched) ||
      contract.matched.length !== PAIRED_SCENES.length ||
      !PAIRED_SCENES.every((id) => contract.matched.includes(id))) {
    fail(`${label}.matched must be exactly ${JSON.stringify(PAIRED_SCENES)}`);
  }
  if (!Array.isArray(contract.unmatched) ||
      contract.unmatched.length !== UNMATCHED_SCENES.length ||
      !UNMATCHED_SCENES.every((id) => contract.unmatched.includes(id))) {
    fail(`${label}.unmatched must be exactly ${JSON.stringify(UNMATCHED_SCENES)}`);
  }
  if (!Array.isArray(contract.unsupported) ||
      contract.unsupported.length !== UNSUPPORTED_SCENES.length ||
      !UNSUPPORTED_SCENES.every((id) => contract.unsupported.includes(id))) {
    fail(`${label}.unsupported must be exactly ${JSON.stringify(UNSUPPORTED_SCENES)}`);
  }
  const scenes = requireObject(contract.scenes, `${label}.scenes`);
  for (const id of [...PAIRED_SCENES, ...UNMATCHED_SCENES, ...UNSUPPORTED_SCENES]) {
    const entry = requireObject(scenes[id], `${label}.scenes.${id}`);
    requireString(entry.class, `${label}.scenes.${id}.class`);
    requireString(entry.reason, `${label}.scenes.${id}.reason`);
    if (PAIRED_SCENES.includes(id) && entry.class !== "matched") {
      fail(`${label}.scenes.${id}.class must be matched`);
    }
    if (UNMATCHED_SCENES.includes(id) && entry.class !== "unmatched") {
      fail(`${label}.scenes.${id}.class must be unmatched`);
    }
    if (UNSUPPORTED_SCENES.includes(id) && entry.class !== "unsupported") {
      fail(`${label}.scenes.${id}.class must be unsupported`);
    }
  }
  const protocol = requireObject(contract.protocol, `${label}.protocol`);
  if (protocol.warmup !== 1) fail(`${label}.protocol.warmup must be 1`);
  if (!Number.isInteger(protocol.samples) || protocol.samples < 7) {
    fail(`${label}.protocol.samples must be an integer >= 7`);
  }
  if (protocol.iterations !== 1) fail(`${label}.protocol.iterations must be 1`);
  if (protocol.sceneWidth !== 512 || protocol.sceneHeight !== 512) {
    fail(`${label}.protocol must use 512x512`);
  }
  if (protocol.threads !== 1) fail(`${label}.protocol.threads must be 1`);
  requireString(protocol.interleaving, `${label}.protocol.interleaving`);
  requireString(protocol.sunRenderer, `${label}.protocol.sunRenderer`);
  requireString(protocol.cpuiRenderer, `${label}.protocol.cpuiRenderer`);
  requireString(protocol.gate, `${label}.protocol.gate`);
  return contract;
}

export function validateEvidence(evidence, label = "paired evidence") {
  requireObject(evidence, label);
  if (evidence.schemaVersion !== 1) fail(`${label}.schemaVersion must be 1`);
  if (evidence.kind !== "moui-sun-cpui-paired-evidence") {
    fail(`${label}.kind must be moui-sun-cpui-paired-evidence`);
  }
  requireString(evidence.observedAt, `${label}.observedAt`);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(evidence.observedAt)) {
    fail(`${label}.observedAt must be a UTC timestamp`);
  }
  requireString(evidence.hostOs, `${label}.hostOs`);
  requireString(evidence.hostArch, `${label}.hostArch`);
  requireString(evidence.cpu, `${label}.cpu`);
  requireString(evidence.powerMode, `${label}.powerMode`);
  requireString(evidence.moon, `${label}.moon`);
  requireString(evidence.rustc, `${label}.rustc`);
  requireString(evidence.cargo, `${label}.cargo`);
  if (!/rustc 1\.(8[9]|9\d|\d{3})\./.test(evidence.rustc)) {
    fail(`${label}.rustc must report Rust >= 1.89`);
  }
  if (!/moon 0\.1\./.test(evidence.moon) && !/moonc/.test(evidence.moon)) {
    fail(`${label}.moon must report a MoonBit toolchain`);
  }
  if (!Array.isArray(evidence.commands) || evidence.commands.length === 0) {
    fail(`${label}.commands must list the exact measurement commands`);
  }
  for (const command of evidence.commands) requireString(command, `${label}.commands[]`);
  if (!Array.isArray(evidence.rounds) || evidence.rounds.length < 1) {
    fail(`${label}.rounds must contain at least one interleaved round`);
  }
  const seenOrders = new Set();
  for (const [index, round] of evidence.rounds.entries()) {
    requireObject(round, `${label}.rounds[${index}]`);
    if (!["sun-first", "cpui-first"].includes(round.order)) {
      fail(`${label}.rounds[${index}].order must be sun-first or cpui-first`);
    }
    seenOrders.add(round.order);
    requireString(round.sunReport, `${label}.rounds[${index}].sunReport`);
    requireString(round.cpuiReport, `${label}.rounds[${index}].cpuiReport`);
    const gate = requireObject(round.gate, `${label}.rounds[${index}].gate`);
    if (gate.threshold !== GATE_RATIO) fail(`${label}.rounds[${index}].gate.threshold must be ${GATE_RATIO}`);
    if (!Array.isArray(gate.scenes) || gate.scenes.length !== PAIRED_SCENES.length) {
      fail(`${label}.rounds[${index}].gate.scenes must cover the ${PAIRED_SCENES.length} matched scenes`);
    }
    for (const verdict of gate.scenes) {
      if (!PAIRED_SCENES.includes(verdict.id)) fail(`${label}.rounds[${index}].gate scene ${verdict.id} is not matched`);
      if (typeof verdict.ratio !== "number" || !Number.isFinite(verdict.ratio) || verdict.ratio <= 0) {
        fail(`${label}.rounds[${index}].gate ${verdict.id} ratio must be positive`);
      }
      if (typeof verdict.passed !== "boolean") fail(`${label}.rounds[${index}].gate ${verdict.id} passed must be boolean`);
      if (verdict.passed !== (verdict.ratio <= GATE_RATIO)) {
        fail(`${label}.rounds[${index}].gate ${verdict.id} passed flag is inconsistent with ratio`);
      }
    }
    if (typeof gate.passed !== "boolean" || gate.passed !== gate.scenes.every((v) => v.passed)) {
      fail(`${label}.rounds[${index}].gate.passed is inconsistent with its scenes`);
    }
  }
  if (evidence.rounds.length >= 2 && seenOrders.size < 2) {
    fail(`${label}.rounds must alternate side order across rounds`);
  }
  const summary = requireObject(evidence.summary, `${label}.summary`);
  if (typeof summary.gatePassed !== "boolean") fail(`${label}.summary.gatePassed must be boolean`);
  requireString(summary.claim, `${label}.summary.claim`);
  if (summary.gatePassed && !/passed/i.test(summary.claim)) {
    fail(`${label}.summary.claim must state the gate passed when gatePassed is true`);
  }
  if (!summary.gatePassed && !/fail/i.test(summary.claim)) {
    fail(`${label}.summary.claim must state the gate failed when gatePassed is false`);
  }
  return evidence;
}

export function main(argv = process.argv.slice(2)) {
  const args = new Map();
  for (let i = 0; i < argv.length; i += 2) {
    if (!argv[i].startsWith("--") || argv[i + 1] === undefined) {
      fail("usage: validate-paired.mjs --pin <path> --contract <path> --evidence <path> --cpui-correctness <path> --cpui-correctness2 <path> --sun-correctness <path> --sun-correctness2 <path> --sun <path> --cpui <path> [more --sun/--cpui pairs]");
    }
    if (args.has(argv[i])) {
      args.get(argv[i]).push(argv[i + 1]);
    } else {
      args.set(argv[i], [argv[i + 1]]);
    }
  }
  for (const flag of ["--pin", "--contract", "--evidence", "--cpui-correctness", "--cpui-correctness2", "--sun-correctness", "--sun-correctness2", "--sun", "--cpui"]) {
    if (!args.has(flag)) fail(`missing required flag ${flag}`);
  }
  const single = (flag) => {
    if (args.get(flag).length !== 1) fail(`flag ${flag} must be given exactly once`);
    return args.get(flag)[0];
  };
  validatePinIdentity(readJson(resolve(single("--pin")), "pin"));
  validateWorkloadContract(readJson(resolve(single("--contract")), "workload contract"));
  const evidence = validateEvidence(readJson(resolve(single("--evidence")), "paired evidence"));
  const cpuiCorrectness = readJson(resolve(single("--cpui-correctness")), "cpui correctness 1");
  const cpuiCorrectness2 = readJson(resolve(single("--cpui-correctness2")), "cpui correctness 2");
  assertCpuiCorrectnessDeterministic(cpuiCorrectness, cpuiCorrectness2);
  const sunCorrectness = readJson(resolve(single("--sun-correctness")), "sun correctness 1");
  const sunCorrectness2 = readJson(resolve(single("--sun-correctness2")), "sun correctness 2");
  assertSunCorrectnessDeterministic(sunCorrectness, sunCorrectness2);
  const sunPaths = args.get("--sun");
  const cpuiPaths = args.get("--cpui");
  if (sunPaths.length !== cpuiPaths.length) fail("--sun and --cpui must be given the same number of rounds");
  if (sunPaths.length !== evidence.rounds.length) {
    fail(`evidence declares ${evidence.rounds.length} round(s) but ${sunPaths.length} --sun/--cpui pair(s) were given`);
  }
  const sunReports = sunPaths.map((path, index) => readJson(resolve(path), `sun round ${index + 1}`));
  const cpuiReports = cpuiPaths.map((path, index) => readJson(resolve(path), `cpui round ${index + 1}`));
  for (const [index, sunReport] of sunReports.entries()) {
    assertSunChecksumsMatch(sunCorrectness, sunReport, `round ${index + 1} sun`);
  }
  for (const [index, cpuiReport] of cpuiReports.entries()) {
    assertCpuiBenchChecksumsMatch(cpuiCorrectness, cpuiReport, `round ${index + 1} cpui`);
  }
  for (const [index, round] of evidence.rounds.entries()) {
    const gate = evaluateGate(sunReports[index], cpuiReports[index], `round ${index + 1}`);
    if (round.order !== sunReports[index].methodology.order) {
      fail(`evidence round ${index + 1} order ${round.order} != sun report order ${sunReports[index].methodology.order}`);
    }
    if (JSON.stringify(gate.scenes) !== JSON.stringify(round.gate.scenes)) {
      fail(`evidence round ${index + 1} gate does not match recomputed gate from raw reports`);
    }
    if (gate.passed !== round.gate.passed) {
      fail(`evidence round ${index + 1} gate.passed does not match recomputed gate`);
    }
  }
  const allRoundsPassed = evidence.rounds.every((round) => round.gate.passed);
  if (evidence.summary.gatePassed !== allRoundsPassed) {
    fail("evidence.summary.gatePassed is inconsistent with the round gates");
  }
  console.log("cpui-paired validation passed: pin, contract, correctness, raw samples, gates");
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    process.exit(main());
  } catch (error) {
    console.error(`cpui-paired validation FAILED: ${error.message}`);
    process.exit(1);
  }
}
