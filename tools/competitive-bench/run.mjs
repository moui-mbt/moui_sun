#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const REPORT_SCHEMA_VERSION = 1;
export const REPORT_KIND = "moui-sun-competitive-bench-report";
export const SUN_REPORT_KIND = "moui-sun-cpu-bench";
export const COMPETITOR_REPORT_KIND = "moui-sun-competitive-bench-report";
export const EXPECTED_SCENES = [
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
export const FIXED_SCENE_SIZE = 512;
export const FIXED_SCALE_FACTOR = 1;
export const DEFAULT_OUT = "artifacts/competitive-bench/report.json";
export const DEFAULT_SUN_BASELINE = "tests/cpu_bench/baseline.json";
export const KNOWN_COMPETITORS = [
  { id: "mygo", name: "MyGo" },
  { id: "nsgo", name: "NSGo" },
  { id: "cpui", name: "CPUI" },
  { id: "gpui", name: "GPUI" },
];

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export class BenchReportError extends Error {
  constructor(message) {
    super(message);
    this.name = "BenchReportError";
  }
}

function fail(message) {
  throw new BenchReportError(message);
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function requireObject(value, path) {
  if (!isObject(value)) fail(`${path} must be an object`);
  return value;
}

function requireString(value, path) {
  if (!isNonEmptyString(value)) fail(`${path} must be a non-empty string`);
  return value;
}

function requireFiniteNumber(value, path, minimum = 0) {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < minimum
  ) {
    fail(`${path} must be a finite number greater than or equal to ${minimum}`);
  }
  return value;
}

function requireInteger(value, path, minimum = 0) {
  if (!Number.isInteger(value) || value < minimum) {
    fail(`${path} must be an integer greater than or equal to ${minimum}`);
  }
  return value;
}

function requireIsoDate(value, path) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    fail(`${path} must be an ISO date`);
  }
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.valueOf()) || !date.toISOString().startsWith(value)) {
    fail(`${path} must be a valid ISO date`);
  }
  return value;
}

function normalizeToken(value) {
  return String(value).trim().toLowerCase().replace(/[\s_-]+/g, "");
}

function knownMetadata(value) {
  if (!isNonEmptyString(value)) return false;
  const normalized = normalizeToken(value);
  return normalized !== "unknown" && normalized !== "unspecified";
}

function readJsonFile(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    fail(`cannot read or parse ${path}: ${error.message}`);
  }
}

function validateStatistics(statistics, path, sampleCount) {
  requireObject(statistics, path);
  const median = requireFiniteNumber(statistics.medianMs, `${path}.medianMs`, 0.000001);
  const p95 = requireFiniteNumber(statistics.p95Ms, `${path}.p95Ms`, 0.000001);
  if (p95 < median) {
    fail(`${path}.p95Ms must be greater than or equal to medianMs`);
  }
  if (!Array.isArray(statistics.samplesMs)) {
    fail(`${path}.samplesMs must be an array`);
  }
  if (statistics.samplesMs.length !== sampleCount) {
    fail(`${path}.samplesMs must contain exactly ${sampleCount} samples`);
  }
  for (let index = 0; index < statistics.samplesMs.length; index += 1) {
    requireFiniteNumber(
      statistics.samplesMs[index],
      `${path}.samplesMs[${index}]`,
      0.000001,
    );
  }
  if (statistics.minMs !== undefined) {
    const min = requireFiniteNumber(statistics.minMs, `${path}.minMs`, 0.000001);
    if (min > median) fail(`${path}.minMs must not exceed medianMs`);
  }
  if (statistics.maxMs !== undefined) {
    const max = requireFiniteNumber(statistics.maxMs, `${path}.maxMs`, 0.000001);
    if (max < median) fail(`${path}.maxMs must not be below medianMs`);
  }
  return { medianMs: median, p95Ms: p95, samplesMs: statistics.samplesMs };
}

export function validateSunReport(report, label = "Sun report") {
  requireObject(report, label);
  if (report.schema_version !== 1) {
    fail(`${label}.schema_version must be 1`);
  }
  if (report.kind !== SUN_REPORT_KIND) {
    fail(`${label}.kind must be ${SUN_REPORT_KIND}`);
  }
  requireString(report.git_sha, `${label}.git_sha`);
  requireString(report.host_os, `${label}.host_os`);
  requireString(report.host_arch, `${label}.host_arch`);
  const methodology = requireObject(report.methodology, `${label}.methodology`);
  if (
    methodology.scene_width !== FIXED_SCENE_SIZE ||
    methodology.scene_height !== FIXED_SCENE_SIZE
  ) {
    fail(`${label}.methodology must use ${FIXED_SCENE_SIZE}x${FIXED_SCENE_SIZE} scenes`);
  }
  if (methodology.scale_factor !== FIXED_SCALE_FACTOR) {
    fail(`${label}.methodology.scale_factor must be ${FIXED_SCALE_FACTOR}`);
  }
  requireInteger(methodology.warmup_iterations, `${label}.methodology.warmup_iterations`, 1);
  requireInteger(methodology.measured_samples, `${label}.methodology.measured_samples`, 5);
  requireInteger(methodology.iterations_per_sample, `${label}.methodology.iterations_per_sample`, 1);
  requireString(methodology.clock, `${label}.methodology.clock`);
  requireString(methodology.statistic, `${label}.methodology.statistic`);

  if (!Array.isArray(report.scenes)) {
    fail(`${label}.scenes must be an array`);
  }
  const seen = new Set();
  for (const [index, scene] of report.scenes.entries()) {
    const path = `${label}.scenes[${index}]`;
    requireObject(scene, path);
    const id = requireString(scene.id, `${path}.id`);
    if (!EXPECTED_SCENES.includes(id)) fail(`${path}.id is not a fixed scene`);
    if (seen.has(id)) fail(`${label}.scenes contains duplicate scene ${id}`);
    seen.add(id);
    requireObject(scene.size, `${path}.size`);
    if (
      scene.size.width !== FIXED_SCENE_SIZE ||
      scene.size.height !== FIXED_SCENE_SIZE
    ) {
      fail(`${path}.size must be ${FIXED_SCENE_SIZE}x${FIXED_SCENE_SIZE}`);
    }
    if (scene.iterations !== methodology.iterations_per_sample) {
      fail(`${path}.iterations must match methodology.iterations_per_sample`);
    }
    if (scene.sample_count !== methodology.measured_samples) {
      fail(`${path}.sample_count must match methodology.measured_samples`);
    }
    requireString(scene.frame_checksum, `${path}.frame_checksum`);
    if (!scene.frame_checksum.startsWith("fnv1a32:")) {
      fail(`${path}.frame_checksum must use the fnv1a32 prefix`);
    }
    if (scene.unsupported_commands !== 0) {
      fail(`${path}.unsupported_commands must be zero`);
    }
    requireObject(scene.statistics, `${path}.statistics`);
    requireFiniteNumber(scene.statistics.elapsed_ms, `${path}.statistics.elapsed_ms`, 0.000001);
    requireFiniteNumber(
      scene.statistics.iterations_per_second,
      `${path}.statistics.iterations_per_second`,
      0.000001,
    );
    const median = requireFiniteNumber(
      scene.statistics.median_ms,
      `${path}.statistics.median_ms`,
      0.000001,
    );
    const p95 = requireFiniteNumber(
      scene.statistics.p95_ms,
      `${path}.statistics.p95_ms`,
      0.000001,
    );
    const min = requireFiniteNumber(
      scene.statistics.min_ms,
      `${path}.statistics.min_ms`,
      0.000001,
    );
    const max = requireFiniteNumber(
      scene.statistics.max_ms,
      `${path}.statistics.max_ms`,
      0.000001,
    );
    if (min > median || median > max || p95 < median) {
      fail(`${path}.statistics are inconsistent`);
    }
    if (!Array.isArray(scene.statistics.samples_ms)) {
      fail(`${path}.statistics.samples_ms must be an array`);
    }
    if (scene.statistics.samples_ms.length !== scene.sample_count) {
      fail(`${path}.statistics.samples_ms must contain sample_count samples`);
    }
    for (let sampleIndex = 0; sampleIndex < scene.statistics.samples_ms.length; sampleIndex += 1) {
      requireFiniteNumber(
        scene.statistics.samples_ms[sampleIndex],
        `${path}.statistics.samples_ms[${sampleIndex}]`,
        0.000001,
      );
    }
  }
  for (const id of EXPECTED_SCENES) {
    if (!seen.has(id)) fail(`${label}.scenes is missing scene ${id}`);
  }
  return report;
}

export function validateCompetitorReport(report, label = "competitor report") {
  requireObject(report, label);
  if (report.schemaVersion !== REPORT_SCHEMA_VERSION) {
    fail(`${label}.schemaVersion must be ${REPORT_SCHEMA_VERSION}`);
  }
  if (report.kind !== COMPETITOR_REPORT_KIND) {
    fail(`${label}.kind must be ${COMPETITOR_REPORT_KIND}`);
  }
  requireIsoDate(report.observedAt, `${label}.observedAt`);
  requireString(report.timezone, `${label}.timezone`);
  const framework = requireObject(report.framework, `${label}.framework`);
  const frameworkId = requireString(framework.id, `${label}.framework.id`);
  if (!/^[a-z0-9][a-z0-9._-]*$/.test(frameworkId)) {
    fail(`${label}.framework.id must use lowercase letters, digits, dots, or dashes`);
  }
  requireString(framework.name, `${label}.framework.name`);
  requireString(framework.version, `${label}.framework.version`);
  requireString(framework.commit, `${label}.framework.commit`);
  if (framework.binarySha256 !== undefined) {
    requireString(framework.binarySha256, `${label}.framework.binarySha256`);
  }

  const hardware = requireObject(report.hardware, `${label}.hardware`);
  for (const field of ["os", "arch", "cpu", "gpu", "powerMode"]) {
    requireString(hardware[field], `${label}.hardware.${field}`);
  }

  const methodology = requireObject(report.methodology, `${label}.methodology`);
  requireInteger(methodology.sceneWidth, `${label}.methodology.sceneWidth`, 1);
  requireInteger(methodology.sceneHeight, `${label}.methodology.sceneHeight`, 1);
  requireFiniteNumber(methodology.scaleFactor, `${label}.methodology.scaleFactor`, 0.000001);
  requireInteger(methodology.warmup, `${label}.methodology.warmup`, 1);
  requireInteger(methodology.samples, `${label}.methodology.samples`, 5);
  requireInteger(methodology.iterations, `${label}.methodology.iterations`, 1);
  requireString(methodology.buildMode, `${label}.methodology.buildMode`);
  if (!["release", "debug"].includes(normalizeToken(methodology.buildMode))) {
    fail(`${label}.methodology.buildMode must be release or debug`);
  }
  if (methodology.clock !== undefined) {
    requireString(methodology.clock, `${label}.methodology.clock`);
  }
  if (methodology.statistic !== undefined) {
    requireString(methodology.statistic, `${label}.methodology.statistic`);
  }

  if (!Array.isArray(report.scenes)) {
    fail(`${label}.scenes must be an array`);
  }
  const seen = new Set();
  for (const [index, scene] of report.scenes.entries()) {
    const path = `${label}.scenes[${index}]`;
    requireObject(scene, path);
    const id = requireString(scene.id, `${path}.id`);
    if (!EXPECTED_SCENES.includes(id)) fail(`${path}.id is not a fixed scene`);
    if (seen.has(id)) fail(`${label}.scenes contains duplicate scene ${id}`);
    seen.add(id);
    requireObject(scene.size, `${path}.size`);
    requireInteger(scene.size.width, `${path}.size.width`, 1);
    requireInteger(scene.size.height, `${path}.size.height`, 1);
    if (scene.iterations !== methodology.iterations) {
      fail(`${path}.iterations must match methodology.iterations`);
    }
    const sampleCount = requireInteger(scene.sampleCount, `${path}.sampleCount`, 5);
    if (sampleCount !== methodology.samples) {
      fail(`${path}.sampleCount must match methodology.samples`);
    }
    requireString(scene.checksum, `${path}.checksum`);
    requireInteger(scene.unsupportedCommands, `${path}.unsupportedCommands`, 0);
    const correctness = requireObject(scene.correctness, `${path}.correctness`);
    if (!["passed", "failed"].includes(correctness.gate)) {
      fail(`${path}.correctness.gate must be passed or failed`);
    }
    requireString(correctness.reference, `${path}.correctness.reference`);
    validateStatistics(scene.statistics, `${path}.statistics`, sampleCount);
  }
  for (const id of EXPECTED_SCENES) {
    if (!seen.has(id)) fail(`${label}.scenes is missing scene ${id}`);
  }
  return report;
}

export function loadCompetitorReport(path) {
  const absolutePath = resolve(path);
  const report = readJsonFile(absolutePath);
  return validateCompetitorReport(report, `competitor report ${absolutePath}`);
}

export function loadSunReport(path) {
  const absolutePath = resolve(path);
  const report = readJsonFile(absolutePath);
  validateSunReport(report, `Sun report ${absolutePath}`);
  return {
    report,
    source: { kind: "provided-report", path: absolutePath, command: null },
  };
}

function sunMethodology(report) {
  return {
    sceneWidth: report.methodology.scene_width,
    sceneHeight: report.methodology.scene_height,
    scaleFactor: report.methodology.scale_factor,
    warmup: report.methodology.warmup_iterations,
    samples: report.methodology.measured_samples,
    iterations: report.methodology.iterations_per_sample,
    clock: report.methodology.clock,
    statistic: report.methodology.statistic,
  };
}

function sunSceneSummary(scene) {
  return {
    id: scene.id,
    medianMs: scene.statistics.median_ms,
    p95Ms: scene.statistics.p95_ms,
    samplesMs: scene.statistics.samples_ms,
    sampleCount: scene.sample_count,
    checksum: scene.frame_checksum,
    unsupportedCommands: scene.unsupported_commands,
  };
}

function competitorSceneSummary(scene) {
  return {
    medianMs: scene.statistics.medianMs,
    p95Ms: scene.statistics.p95Ms,
    samplesMs: scene.statistics.samplesMs,
    sampleCount: scene.sampleCount,
    checksum: scene.checksum,
    unsupportedCommands: scene.unsupportedCommands,
    correctnessGate: scene.correctness.gate,
  };
}

function addGate(gates, name, passed, detail) {
  gates.push({ name, status: passed ? "passed" : "failed", detail });
}

export function pairReports({
  sunReport,
  competitorReport,
  sunHost = {},
  buildMode = "release",
}) {
  validateSunReport(sunReport);
  validateCompetitorReport(competitorReport);
  const sunMethod = sunMethodology(sunReport);
  const competitorMethod = competitorReport.methodology;
  const sunScenes = new Map(sunReport.scenes.map(scene => [scene.id, scene]));
  const competitorScenes = new Map(
    competitorReport.scenes.map(scene => [scene.id, scene]),
  );
  const gates = [];

  addGate(
    gates,
    "framework-identity",
    competitorReport.framework.id !== "moui-sun",
    `competitor framework id is ${competitorReport.framework.id}`,
  );
  const missingScenes = EXPECTED_SCENES.filter(
    id => !sunScenes.has(id) || !competitorScenes.has(id),
  );
  addGate(
    gates,
    "scene-set",
    missingScenes.length === 0,
    missingScenes.length === 0
      ? "both reports contain the same nine fixed scenes"
      : `missing scenes: ${missingScenes.join(", ")}`,
  );

  const surfaceProblems = [];
  if (
    competitorMethod.sceneWidth !== FIXED_SCENE_SIZE ||
    competitorMethod.sceneHeight !== FIXED_SCENE_SIZE
  ) {
    surfaceProblems.push(
      `competitor methodology is ${competitorMethod.sceneWidth}x${competitorMethod.sceneHeight}`,
    );
  }
  if (competitorMethod.scaleFactor !== FIXED_SCALE_FACTOR) {
    surfaceProblems.push(`competitor scale factor is ${competitorMethod.scaleFactor}`);
  }
  for (const id of EXPECTED_SCENES) {
    const scene = competitorScenes.get(id);
    if (
      scene &&
      (scene.size.width !== FIXED_SCENE_SIZE ||
        scene.size.height !== FIXED_SCENE_SIZE)
    ) {
      surfaceProblems.push(
        `${id} scene is ${scene.size.width}x${scene.size.height}`,
      );
    }
  }
  addGate(
    gates,
    "surface",
    surfaceProblems.length === 0,
    surfaceProblems.length === 0
      ? `${FIXED_SCENE_SIZE}x${FIXED_SCENE_SIZE} at scale ${FIXED_SCALE_FACTOR}`
      : surfaceProblems.join("; "),
  );

  const methodologyProblems = [];
  if (competitorMethod.warmup !== sunMethod.warmup) {
    methodologyProblems.push(
      `warmup ${competitorMethod.warmup} != ${sunMethod.warmup}`,
    );
  }
  if (competitorMethod.samples !== sunMethod.samples) {
    methodologyProblems.push(
      `samples ${competitorMethod.samples} != ${sunMethod.samples}`,
    );
  }
  if (competitorMethod.iterations !== sunMethod.iterations) {
    methodologyProblems.push(
      `iterations ${competitorMethod.iterations} != ${sunMethod.iterations}`,
    );
  }
  addGate(
    gates,
    "methodology",
    methodologyProblems.length === 0,
    methodologyProblems.length === 0
      ? `warmup=${sunMethod.warmup}, samples=${sunMethod.samples}, iterations=${sunMethod.iterations}`
      : methodologyProblems.join("; "),
  );

  addGate(
    gates,
    "build-mode",
    normalizeToken(competitorMethod.buildMode) === normalizeToken(buildMode),
    `Sun=${buildMode}, competitor=${competitorMethod.buildMode}`,
  );

  const sunHardware = {
    os: sunReport.host_os,
    arch: sunReport.host_arch,
    cpu: sunHost.cpu ?? "unknown",
    gpu: sunHost.gpu ?? "unknown",
    powerMode: sunHost.powerMode ?? "unknown",
  };
  const hardwareProblems = [];
  for (const field of ["os", "arch", "cpu", "gpu", "powerMode"]) {
    const sunValue = sunHardware[field];
    const competitorValue = competitorReport.hardware[field];
    if (!knownMetadata(sunValue)) {
      hardwareProblems.push(`Sun ${field} metadata is unknown`);
    } else if (!knownMetadata(competitorValue)) {
      hardwareProblems.push(`competitor ${field} metadata is unknown`);
    } else if (normalizeToken(sunValue) !== normalizeToken(competitorValue)) {
      hardwareProblems.push(
        `${field} ${sunValue} != ${competitorValue}`,
      );
    }
  }
  addGate(
    gates,
    "hardware",
    hardwareProblems.length === 0,
    hardwareProblems.length === 0
      ? "OS, architecture, CPU, GPU, and power mode match"
      : hardwareProblems.join("; "),
  );

  const sampleProblems = [];
  for (const id of EXPECTED_SCENES) {
    const sunScene = sunScenes.get(id);
    const competitorScene = competitorScenes.get(id);
    if (!sunScene || !competitorScene) continue;
    if (
      competitorScene.sampleCount !== sunScene.sample_count ||
      competitorScene.sampleCount !== competitorMethod.samples
    ) {
      sampleProblems.push(`${id} sample count differs`);
    }
  }
  addGate(
    gates,
    "samples",
    sampleProblems.length === 0,
    sampleProblems.length === 0
      ? `${sunMethod.samples} samples per scene`
      : sampleProblems.join("; "),
  );

  const correctnessProblems = [];
  for (const id of EXPECTED_SCENES) {
    const scene = competitorScenes.get(id);
    if (!scene) continue;
    if (scene.correctness.gate !== "passed") {
      correctnessProblems.push(`${id} correctness gate is ${scene.correctness.gate}`);
    }
    if (scene.unsupportedCommands !== 0) {
      correctnessProblems.push(
        `${id} has ${scene.unsupportedCommands} unsupported commands`,
      );
    }
  }
  addGate(
    gates,
    "correctness",
    correctnessProblems.length === 0,
    correctnessProblems.length === 0
      ? "all nine correctness gates passed"
      : correctnessProblems.join("; "),
  );

  const paired = gates.every(gate => gate.status === "passed");
  const scenes = EXPECTED_SCENES.map(id => {
    const sunScene = sunScenes.get(id);
    const competitorScene = competitorScenes.get(id);
    const sun = sunScene ? sunSceneSummary(sunScene) : null;
    const competitor = competitorScene
      ? competitorSceneSummary(competitorScene)
      : null;
    const result = {
      id,
      status: paired ? "paired" : "unpaired",
      sun,
      competitor,
      ratio: null,
    };
    if (paired && sun && competitor) {
      result.ratio = {
        competitorOverSun: competitor.medianMs / sun.medianMs,
        sunOverCompetitor: sun.medianMs / competitor.medianMs,
      };
    }
    return result;
  });

  return {
    framework: {
      id: competitorReport.framework.id,
      name: competitorReport.framework.name,
      version: competitorReport.framework.version,
      commit: competitorReport.framework.commit,
    },
    status: paired ? "paired" : "rejected",
    interpretation: paired
      ? "A single paired run supplies median-time ratios only; it does not establish superiority."
      : "No ratio is computed because at least one pairing gate failed.",
    gates,
    scenes,
  };
}

function unknownComparison(framework, sunScenes, reason) {
  return {
    framework: { id: framework.id, name: framework.name },
    status: "unknown",
    interpretation: reason,
    gates: [
      {
        name: "competitor-report",
        status: "not-run",
        detail: reason,
      },
    ],
    scenes: sunScenes.map(scene => ({
      id: scene.id,
      status: "unknown",
      sun: scene,
      competitor: null,
      ratio: null,
    })),
  };
}

export function observedDateInShanghai(date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(date)
      .filter(part => part.type !== "literal")
      .map(part => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function buildCompetitiveReport({
  sunReport,
  sunSource = { kind: "provided-report", path: null, command: null },
  competitorReports = [],
  sunHost = {},
  buildMode = "release",
  observedAt = observedDateInShanghai(),
}) {
  validateSunReport(sunReport);
  requireIsoDate(observedAt, "observedAt");
  const sunSceneById = new Map(sunReport.scenes.map(scene => [scene.id, scene]));
  const sunScenes = EXPECTED_SCENES.map(id => sunSceneSummary(sunSceneById.get(id)));
  const sunMethod = sunMethodology(sunReport);
  const sun = {
    status: "measured",
    framework: { id: "moui-sun", name: "MoUI/Sun" },
    source: sunSource,
    report: {
      gitSha: sunReport.git_sha,
      hostOs: sunReport.host_os,
      hostArch: sunReport.host_arch,
    },
    methodology: sunMethod,
    scenes: sunScenes,
  };

  for (const report of competitorReports) {
    validateCompetitorReport(report);
  }
  const providedIds = competitorReports.map(report => report.framework.id);
  if (new Set(providedIds).size !== providedIds.length) {
    fail("competitor reports contain duplicate framework ids");
  }
  const providedSet = new Set(providedIds);
  const comparisons = [];
  for (const framework of KNOWN_COMPETITORS) {
    if (providedSet.has(framework.id)) continue;
    comparisons.push(
      unknownComparison(
        framework,
        sunScenes,
        "No competitor report was supplied and this harness does not install, download, or execute competitor binaries.",
      ),
    );
  }
  for (const report of competitorReports) {
    comparisons.push(pairReports({ sunReport, competitorReport: report, sunHost, buildMode }));
  }

  const paired = comparisons.filter(comparison => comparison.status === "paired").length;
  const rejected = comparisons.filter(comparison => comparison.status === "rejected").length;
  const unknown = comparisons.filter(comparison => comparison.status === "unknown").length;
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    observedAt,
    timezone: "Asia/Shanghai",
    policy: {
      competitorExecution:
        "This harness never downloads or executes competitor binaries. Competitor data enters only through explicit --competitor-report files.",
      pairing:
        "Ratios are emitted only after scene, surface, methodology, build-mode, hardware, sample-count, and correctness gates pass.",
      superiority:
        "A single paired run is not a superiority claim. Repeated correctness-gated measurements are required.",
    },
    sunHost: {
      os: sunReport.host_os,
      arch: sunReport.host_arch,
      cpu: sunHost.cpu ?? "unknown",
      gpu: sunHost.gpu ?? "unknown",
      powerMode: sunHost.powerMode ?? "unknown",
    },
    buildMode,
    sun,
    comparisons,
    summary: {
      sunScenes: sunScenes.length,
      comparisons: comparisons.length,
      paired,
      rejected,
      unknown,
    },
  };
}

function formatNumber(value) {
  return Number(value).toFixed(3);
}

function formatRatio(value) {
  return value === null ? "not computed" : `${value.toFixed(3)}x`;
}

export function renderMarkdown(report) {
  validateReportShape(report);
  const lines = [
    "# Sun competitive bench report",
    "",
    `Observed **${report.observedAt}** in Asia/Shanghai.`,
    "",
    report.policy.competitorExecution,
    "",
    report.policy.superiority,
    "",
    "## Sun Baseline",
    "",
    `- Git commit: \`${report.sun.report.gitSha}\``,
    `- Host: \`${report.sun.report.hostOs}\` / \`${report.sun.report.hostArch}\``,
    `- Scene size: ${report.sun.methodology.sceneWidth}x${report.sun.methodology.sceneHeight}, scale ${report.sun.methodology.scaleFactor}`,
    `- Protocol: warmup=${report.sun.methodology.warmup}, samples=${report.sun.methodology.samples}, iterations=${report.sun.methodology.iterations}`,
    `- Build mode: \`${report.buildMode}\``,
    "",
    "| scene | median ms | p95 ms | checksum |",
    "| --- | ---: | ---: | --- |",
  ];
  for (const scene of report.sun.scenes) {
    lines.push(
      `| \`${scene.id}\` | ${formatNumber(scene.medianMs)} | ${formatNumber(scene.p95Ms)} | \`${scene.checksum}\` |`,
    );
  }
  lines.push("", "## Comparisons", "");
  for (const comparison of report.comparisons) {
    lines.push(`### ${comparison.framework.name}`, "");
    lines.push(`Status: **${comparison.status}**`, "");
    lines.push(comparison.interpretation, "");
    if (comparison.status !== "paired") {
      lines.push("| gate | status | detail |", "| --- | --- | --- |");
      for (const gate of comparison.gates) {
        lines.push(
          `| \`${gate.name}\` | ${gate.status} | ${gate.detail.replaceAll("|", "\\|")} |`,
        );
      }
      lines.push("");
    }
    lines.push(
      "| scene | Sun median ms | competitor median ms | competitor / Sun |",
      "| --- | ---: | ---: | ---: |",
    );
    for (const scene of comparison.scenes) {
      lines.push(
        `| \`${scene.id}\` | ${formatNumber(scene.sun.medianMs)} | ` +
          `${scene.competitor ? formatNumber(scene.competitor.medianMs) : "unknown"} | ` +
          `${scene.ratio ? formatRatio(scene.ratio.competitorOverSun) : "not computed"} |`,
      );
    }
    lines.push("");
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

function validateReportShape(report) {
  requireObject(report, "report");
  if (report.schemaVersion !== REPORT_SCHEMA_VERSION) {
    fail(`report.schemaVersion must be ${REPORT_SCHEMA_VERSION}`);
  }
  if (report.kind !== REPORT_KIND) fail(`report.kind must be ${REPORT_KIND}`);
  if (!Array.isArray(report.comparisons)) fail("report.comparisons must be an array");
  if (!isObject(report.sun)) fail("report.sun must be an object");
}

export function writeReport(report, outPath) {
  const absolutePath = resolve(REPO_ROOT, outPath);
  mkdirSync(dirname(absolutePath), { recursive: true });
  writeFileSync(absolutePath, `${JSON.stringify(report, null, 2)}\n`);
  return absolutePath;
}

export function writeMarkdown(report, outPath) {
  const absolutePath = resolve(REPO_ROOT, outPath);
  mkdirSync(dirname(absolutePath), { recursive: true });
  writeFileSync(absolutePath, renderMarkdown(report));
  return absolutePath;
}

function formatCommand(command, args) {
  return [command, ...args]
    .map(part => (/^[A-Za-z0-9_./:@=+-]+$/.test(part) ? part : JSON.stringify(part)))
    .join(" ");
}

export function runSunBenchmark({
  warmup = 1,
  samples = 7,
  iterations = 1,
  buildMode = "release",
  baseline = DEFAULT_SUN_BASELINE,
  root = REPO_ROOT,
}) {
  const baselinePath = resolve(root, baseline);
  if (!existsSync(baselinePath)) {
    fail(`missing Sun benchmark baseline: ${baselinePath}`);
  }
  const temporary = mkdtempSync(join(tmpdir(), "moui-sun-competitive-bench-"));
  const reportPath = join(temporary, "sun.json");
  const markdownPath = join(temporary, "sun.md");
  const args = ["run", "--target", "native"];
  if (buildMode === "release") args.push("--release");
  args.push(
    "tests/cpu_bench",
    "--",
    "--warmup",
    String(warmup),
    "--samples",
    String(samples),
    "--iterations",
    String(iterations),
    "--json-out",
    reportPath,
    "--md-out",
    markdownPath,
    "--compare-baseline",
    baselinePath,
  );
  try {
    const result = spawnSync("moon", args, {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 20 * 1024 * 1024,
      timeout: 10 * 60 * 1000,
    });
    if (result.error) {
      fail(`cannot run moon: ${result.error.message}`);
    }
    if (result.status !== 0) {
      const detail = [result.stdout, result.stderr]
        .filter(text => isNonEmptyString(text))
        .join("\n")
        .trim();
      fail(
        `moon benchmark exited with status ${String(result.status)}` +
          (detail ? `\n${detail}` : ""),
      );
    }
    if (!existsSync(reportPath)) {
      fail("moon benchmark did not write the requested JSON report");
    }
    const report = readJsonFile(reportPath);
    validateSunReport(report, "generated Sun report");
    return {
      report,
      source: {
        kind: "local-run",
        path: null,
        command: formatCommand("moon", args),
      },
    };
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

function usage() {
  return [
    "usage: node tools/competitive-bench/run.mjs [options]",
    "",
    "options:",
    `  --out <path>                 report path (default: ${DEFAULT_OUT})`,
    "  --md-out <path>              optional Markdown summary",
    "  --sun-report <path>          use an existing Sun cpu_bench report",
    "  --competitor-report <path>   explicit competitor adapter report; repeatable",
    "  --sun-baseline <path>        Sun checksum baseline",
    "  --warmup <n>                 Sun warmup iterations (default: 1)",
    "  --samples <n>                Sun measured samples (default: 7, minimum 5)",
    "  --iterations <n>             render iterations per sample (default: 1)",
    "  --build-mode <release|debug> Sun build mode (default: release)",
    "  --host-cpu <label>           Sun host CPU label for hardware pairing",
    "  --host-gpu <label>           Sun host GPU label for hardware pairing",
    "  --power-mode <label>         Sun power mode label for hardware pairing",
    "  --sun-only                   run only the Sun side (default when no competitor report is supplied)",
    "  --help                       show this help",
  ].join("\n");
}

function parsePositiveInteger(value, flag, minimum = 1) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum) {
    fail(`${flag} must be an integer greater than or equal to ${minimum}`);
  }
  return parsed;
}

function requireValue(args, index, flag) {
  const value = args[index + 1];
  if (!isNonEmptyString(value) || value.startsWith("--")) {
    fail(`${flag} requires a value`);
  }
  return value;
}

export function parseArgs(args = process.argv.slice(2)) {
  const options = {
    out: DEFAULT_OUT,
    mdOut: null,
    sunReport: null,
    competitorReports: [],
    sunBaseline: DEFAULT_SUN_BASELINE,
    warmup: 1,
    samples: 7,
    iterations: 1,
    buildMode: "release",
    host: { cpu: "unknown", gpu: "unknown", powerMode: "unknown" },
    help: false,
  };
  for (let index = 0; index < args.length; index += 1) {
    const flag = args[index];
    switch (flag) {
      case "--out":
        options.out = requireValue(args, index, flag);
        index += 1;
        break;
      case "--md-out":
        options.mdOut = requireValue(args, index, flag);
        index += 1;
        break;
      case "--sun-report":
        options.sunReport = requireValue(args, index, flag);
        index += 1;
        break;
      case "--competitor-report":
        options.competitorReports.push(requireValue(args, index, flag));
        index += 1;
        break;
      case "--sun-baseline":
        options.sunBaseline = requireValue(args, index, flag);
        index += 1;
        break;
      case "--warmup":
        options.warmup = parsePositiveInteger(
          requireValue(args, index, flag),
          flag,
          1,
        );
        index += 1;
        break;
      case "--samples":
        options.samples = parsePositiveInteger(
          requireValue(args, index, flag),
          flag,
          5,
        );
        index += 1;
        break;
      case "--iterations":
        options.iterations = parsePositiveInteger(
          requireValue(args, index, flag),
          flag,
          1,
        );
        index += 1;
        break;
      case "--build-mode": {
        const value = requireValue(args, index, flag);
        if (!["release", "debug"].includes(value)) {
          fail("--build-mode must be release or debug");
        }
        options.buildMode = value;
        index += 1;
        break;
      }
      case "--host-cpu":
        options.host.cpu = requireValue(args, index, flag);
        index += 1;
        break;
      case "--host-gpu":
        options.host.gpu = requireValue(args, index, flag);
        index += 1;
        break;
      case "--power-mode":
        options.host.powerMode = requireValue(args, index, flag);
        index += 1;
        break;
      case "--sun-only":
        break;
      case "--help":
      case "-h":
        options.help = true;
        break;
      default:
        fail(`unknown argument: ${flag}`);
    }
  }
  return options;
}

export function main(argv = process.argv.slice(2)) {
  let options;
  try {
    options = parseArgs(argv);
    if (options.help) {
      console.log(usage());
      return 0;
    }
    const sunResult = options.sunReport
      ? loadSunReport(options.sunReport)
      : runSunBenchmark({
          warmup: options.warmup,
          samples: options.samples,
          iterations: options.iterations,
          buildMode: options.buildMode,
          baseline: options.sunBaseline,
        });
    const competitorReports = options.competitorReports.map(loadCompetitorReport);
    const report = buildCompetitiveReport({
      sunReport: sunResult.report,
      sunSource: sunResult.source,
      competitorReports,
      sunHost: options.host,
      buildMode: options.buildMode,
    });
    const outPath = writeReport(report, options.out);
    const mdPath = options.mdOut
      ? writeMarkdown(report, options.mdOut)
      : null;
    console.log(
      `competitive bench: ${report.sun.scenes.length} Sun scenes, ` +
        `${report.summary.paired} paired, ${report.summary.rejected} rejected, ` +
        `${report.summary.unknown} unknown comparisons`,
    );
    console.log(`wrote ${outPath}`);
    if (mdPath) console.log(`wrote ${mdPath}`);
    return 0;
  } catch (error) {
    console.error(`competitive bench failed: ${error.message}`);
    return 1;
  }
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  process.exitCode = main();
}
