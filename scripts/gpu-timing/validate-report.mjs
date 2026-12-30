#!/usr/bin/env node
// Fail-closed validator for the displayless Sun GPU timing report
// (slice 3: Vulkan, six scenes: five pipeline-0 plus shadow blur passes).
// Recomputes medians/p95 from
// raw samples, requires every sample finite and gpu_ns > 0, requires
// exactly 7 samples per run entry (warmup 1, iterations 1) and exactly 2
// runs of the ordered five-scene list (10 run entries), requires the
// pinned llvmpipe/CPU identity with real timestamp support, and requires
// correctness hashes to agree. Never emits a pairedRatio or a superiority
// claim: both must be null/false in the report itself.
import { readFileSync } from "node:fs";

const EXPECTED_DEVICE = "llvmpipe (LLVM 20.1.2, 256 bits)";
const EXPECTED_SCENES = ["rect", "rounded", "gradient", "shadow", "clip", "transform"];
const EXPECTED_RUN_ENTRIES = EXPECTED_SCENES.length * 2;
const PIPELINE_STATS_QUERY_TYPE = "VK_QUERY_TYPE_PIPELINE_STATISTICS";
const PIPELINE_STATS_EVIDENCE_BOUNDARY =
  "llvmpipe-vulkan-pipeline-statistics-outside-window-not-hardware";
const PIPELINE_STATS_FLAG_MASK = 0x7ff;
const PIPELINE_STATS_FEATURE = "VkPhysicalDeviceFeatures.pipelineStatisticsQuery";
const PIPELINE_STATS_EXTENSION = "VK_EXT_pipeline_statistics_query";
const PIPELINE_STATS_ALLOWANCE_FORMULA =
  "per item: 2*(rasterWidth+rasterHeight)+4; software llvmpipe modeled bound, not hardware guarantee";
const PIPELINE_STATS_FLAGS = [
  "inputAssemblyVertices",
  "inputAssemblyPrimitives",
  "vertexShaderInvocations",
  "geometryShaderInvocations",
  "geometryShaderPrimitives",
  "clippingInvocations",
  "clippingPrimitives",
  "fragmentShaderInvocations",
  "tessellationControlShaderPatches",
  "tessellationEvaluationShaderInvocations",
  "computeShaderInvocations",
];
const PIPELINE_STATS_MODEL_FIELDS = [
  "expectedVertexInvocations",
  "expectedInputAssemblyPrimitives",
  "modeledItemRasterArea",
  "edgeOverdrawAllowance",
  "fragmentUpperBound",
];
const PIPELINE_STATS_DELTA_FIELDS = [
  "vertex",
  "inputAssemblyVertices",
  "inputAssemblyPrimitives",
  "clippingInvocations",
  "fragmentOverdraw",
  "fragmentUpperBoundMargin",
];
const PIPELINE_STATS_TOP_FIELDS = [
  "available",
  "reason",
  "queryType",
  "evidenceBoundary",
  "feature",
  "extension",
  "featureSupported",
  "extensionAdvertised",
  "flagMask",
  "flags",
  "queryCountPerFrame",
  "allowanceFormula",
  "scenes",
];
const PIPELINE_STATS_AVAILABLE_RUN_FIELDS = [
  "runIndex",
  "scene",
  "available",
  "reason",
  "queryType",
  "evidenceBoundary",
  "queryFlags",
  "sampleCount",
  "identicalAcrossSamples",
  "counts",
  "model",
  "deltas",
];
const PIPELINE_STATS_UNAVAILABLE_RUN_FIELDS = [
  "runIndex",
  "scene",
  "available",
  "reason",
  "queryType",
  "evidenceBoundary",
  "queryFlags",
  "sampleCount",
  "identicalAcrossSamples",
];
const PIPELINE_STATS_AVAILABLE_SCENE_FIELDS = [
  "scene",
  "available",
  "reason",
  "runCount",
  "identicalAcrossRuns",
  "queryFlags",
  "counts",
  "model",
  "deltas",
];
const PIPELINE_STATS_UNAVAILABLE_SCENE_FIELDS = [
  "scene",
  "available",
  "reason",
  "runCount",
  "identicalAcrossRuns",
  "queryFlags",
];

// Independent static-geometry and llvmpipe software-raster attribution models.
// The validator never trusts expectations copied into a report: it recomputes
// vertex/primitive counts and the fragment upper bound from these constants.
const PIPELINE_STATS_SCENE_MODELS = {
  rect: {
    expectedVertexInvocations: 384,
    expectedInputAssemblyPrimitives: 128,
    modeledItemRasterArea: 200704,
    edgeOverdrawAllowance: 14592,
    fragmentUpperBound: 215296,
  },
  rounded: {
    expectedVertexInvocations: 270,
    expectedInputAssemblyPrimitives: 90,
    modeledItemRasterArea: 246420,
    edgeOverdrawAllowance: 13500,
    fragmentUpperBound: 259920,
  },
  gradient: {
    expectedVertexInvocations: 72,
    expectedInputAssemblyPrimitives: 24,
    modeledItemRasterArea: 306688,
    edgeOverdrawAllowance: 11856,
    fragmentUpperBound: 318544,
  },
  shadow: {
    expectedVertexInvocations: 78,
    expectedInputAssemblyPrimitives: 26,
    modeledItemRasterArea: 1035192,
    edgeOverdrawAllowance: 12928,
    fragmentUpperBound: 1048120,
  },
  clip: {
    expectedVertexInvocations: 432,
    expectedInputAssemblyPrimitives: 144,
    modeledItemRasterArea: 180960,
    edgeOverdrawAllowance: 16576,
    fragmentUpperBound: 197536,
  },
  transform: {
    expectedVertexInvocations: 66,
    expectedInputAssemblyPrimitives: 22,
    modeledItemRasterArea: 220670,
    edgeOverdrawAllowance: 6412,
    fragmentUpperBound: 227082,
  },
};

export function sortedCopy(values) {
  return [...values].sort((a, b) => a - b);
}

export function medianOf(values) {
  const sorted = sortedCopy(values);
  const n = sorted.length;
  if (n === 0) return null;
  if (n % 2 === 1) return sorted[Math.floor(n / 2)];
  return (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
}

export function p95Of(values) {
  const sorted = sortedCopy(values);
  const n = sorted.length;
  if (n === 0) return null;
  const rank = Math.ceil(0.95 * n) - 1;
  return sorted[Math.min(Math.max(rank, 0), n - 1)];
}

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonNegativeSafeInteger(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function validateExactFields(object, expectedFields, prefix, fail) {
  if (!isPlainObject(object)) {
    fail(`${prefix} must be an object`);
    return false;
  }
  let valid = true;
  for (const field of expectedFields) {
    if (!hasOwn(object, field)) {
      fail(`${prefix}.${field} is missing`);
      valid = false;
    }
  }
  for (const key of Object.keys(object)) {
    if (!expectedFields.includes(key)) {
      fail(`${prefix} has unexpected field ${key}`);
      valid = false;
    }
  }
  return valid;
}

function validateModelFields(model, scene, prefix, fail) {
  const expected = PIPELINE_STATS_SCENE_MODELS[scene];
  if (!isPlainObject(model)) {
    fail(`${prefix} must be an object`);
    return false;
  }
  let valid = true;
  for (const field of PIPELINE_STATS_MODEL_FIELDS) {
    if (!hasOwn(model, field)) {
      fail(`${prefix}.${field} is missing`);
      valid = false;
    } else if (model[field] !== expected[field]) {
      fail(`${prefix}.${field} must be ${expected[field]}, got ${model[field]}`);
      valid = false;
    }
  }
  for (const key of Object.keys(model)) {
    if (!PIPELINE_STATS_MODEL_FIELDS.includes(key)) {
      fail(`${prefix} has unexpected field ${key}`);
      valid = false;
    }
  }
  return valid;
}

function validateCountSet(counts, scene, prefix, fail) {
  const expected = PIPELINE_STATS_SCENE_MODELS[scene];
  if (!isPlainObject(counts)) {
    fail(`${prefix} must be an object`);
    return false;
  }
  let safe = true;
  for (const field of PIPELINE_STATS_FLAGS) {
    if (!hasOwn(counts, field)) {
      fail(`${prefix}.${field} is missing`);
      safe = false;
    } else if (!isNonNegativeSafeInteger(counts[field])) {
      fail(`${prefix}.${field} must be a non-negative safe integer, got ${counts[field]}`);
      safe = false;
    }
  }
  for (const key of Object.keys(counts)) {
    if (!PIPELINE_STATS_FLAGS.includes(key)) {
      fail(`${prefix} has unexpected counter ${key}`);
      safe = false;
    }
  }
  if (!safe) return false;

  if (counts.inputAssemblyVertices !== expected.expectedVertexInvocations) {
    fail(
      `${prefix}.inputAssemblyVertices must equal static geometry expectation ` +
      `${expected.expectedVertexInvocations}, got ${counts.inputAssemblyVertices}`,
    );
  }
  if (counts.vertexShaderInvocations !== expected.expectedVertexInvocations) {
    fail(
      `${prefix}.vertexShaderInvocations must equal static geometry expectation ` +
      `${expected.expectedVertexInvocations}, got ${counts.vertexShaderInvocations}`,
    );
  }
  if (counts.inputAssemblyPrimitives !== expected.expectedInputAssemblyPrimitives) {
    fail(
      `${prefix}.inputAssemblyPrimitives must equal expected ` +
      `${expected.expectedInputAssemblyPrimitives}, got ${counts.inputAssemblyPrimitives}`,
    );
  }
  if (counts.geometryShaderInvocations !== 0 ||
      counts.geometryShaderPrimitives !== 0) {
    fail(`${prefix} reported geometry-shader work without a geometry shader`);
  }
  if (counts.clippingInvocations !== expected.expectedInputAssemblyPrimitives) {
    fail(
      `${prefix}.clippingInvocations must equal input primitives ` +
      `${expected.expectedInputAssemblyPrimitives}, got ${counts.clippingInvocations}`,
    );
  }
  if (counts.clippingPrimitives > expected.expectedInputAssemblyPrimitives) {
    fail(
      `${prefix}.clippingPrimitives must not exceed input primitives ` +
      `${expected.expectedInputAssemblyPrimitives}, got ${counts.clippingPrimitives}`,
    );
  }
  if (counts.tessellationControlShaderPatches !== 0 ||
      counts.tessellationEvaluationShaderInvocations !== 0) {
    fail(`${prefix} reported tessellation work without tessellation shaders`);
  }
  if (counts.computeShaderInvocations !== 0) {
    fail(`${prefix}.computeShaderInvocations must be 0 without a compute dispatch`);
  }
  if (counts.fragmentShaderInvocations <= 0) {
    fail(`${prefix}.fragmentShaderInvocations must be positive`);
  }
  if (counts.fragmentShaderInvocations < expected.modeledItemRasterArea) {
    fail(
      `${prefix}.fragmentShaderInvocations must not fall below modeled item raster area ` +
      `${expected.modeledItemRasterArea}, got ${counts.fragmentShaderInvocations}`,
    );
  }
  if (counts.fragmentShaderInvocations > expected.fragmentUpperBound) {
    fail(
      `${prefix}.fragmentShaderInvocations must not exceed modeled upper bound ` +
      `${expected.fragmentUpperBound}, got ${counts.fragmentShaderInvocations}`,
    );
  }
  return true;
}

function validateDeltaSet(deltas, counts, scene, prefix, fail) {
  const expected = PIPELINE_STATS_SCENE_MODELS[scene];
  if (!isPlainObject(deltas)) {
    fail(`${prefix} must be an object`);
    return false;
  }
  const expectedDeltas = {
    vertex: counts.vertexShaderInvocations - expected.expectedVertexInvocations,
    inputAssemblyVertices:
      counts.inputAssemblyVertices - expected.expectedVertexInvocations,
    inputAssemblyPrimitives:
      counts.inputAssemblyPrimitives - expected.expectedInputAssemblyPrimitives,
    clippingInvocations:
      counts.clippingInvocations - expected.expectedInputAssemblyPrimitives,
    fragmentOverdraw:
      counts.fragmentShaderInvocations - expected.modeledItemRasterArea,
    fragmentUpperBoundMargin:
      expected.fragmentUpperBound - counts.fragmentShaderInvocations,
  };
  let valid = true;
  for (const field of PIPELINE_STATS_DELTA_FIELDS) {
    if (!hasOwn(deltas, field)) {
      fail(`${prefix}.${field} is missing`);
      valid = false;
    } else if (!(typeof deltas[field] === "number" &&
                 Number.isFinite(deltas[field]) &&
                 deltas[field] === expectedDeltas[field])) {
      fail(
        `${prefix}.${field} must be ${expectedDeltas[field]}, got ${deltas[field]}`,
      );
      valid = false;
    }
  }
  for (const key of Object.keys(deltas)) {
    if (!PIPELINE_STATS_DELTA_FIELDS.includes(key)) {
      fail(`${prefix} has unexpected field ${key}`);
      valid = false;
    }
  }
  return valid;
}

function rejectObservedCounterFields(record, prefix, fail) {
  for (const key of ["counts", "model", "deltas"]) {
    if (hasOwn(record, key)) {
      fail(`${prefix}.${key} must not be present when available is false`);
    }
  }
  for (const field of PIPELINE_STATS_FLAGS) {
    if (hasOwn(record, field)) {
      fail(`${prefix}.${field} must not be present when available is false`);
    }
  }
}

function validateAvailableRecord(record, scene, prefix, fail) {
  const modelOk = validateModelFields(record.model, scene, `${prefix}.model`, fail);
  if (!hasOwn(record, "counts")) {
    fail(`${prefix}.counts is missing`);
    return false;
  }
  const countsOk = validateCountSet(record.counts, scene, `${prefix}.counts`, fail);
  if (!hasOwn(record, "deltas")) {
    fail(`${prefix}.deltas is missing`);
    return false;
  }
  const deltasOk = countsOk &&
    validateDeltaSet(record.deltas, record.counts, scene, `${prefix}.deltas`, fail);
  return modelOk && countsOk && deltasOk;
}

function validatePipelineStatistics(report, fail) {
  const hasTop = hasOwn(report, "pipelineStatistics");
  const runs = report.runs;
  const runStatsPresence = runs.map((run) =>
    isPlainObject(run) && hasOwn(run, "pipelineStatistics"),
  );
  const anyRunStats = runStatsPresence.some(Boolean);

  if (!hasTop && !anyRunStats) {
    return { present: false };
  }
  if (hasTop && runStatsPresence.some((present) => !present)) {
    fail("pipelineStatistics must be present on every run entry when supplied");
  }
  if (!hasTop && anyRunStats) {
    fail("run entries supply pipelineStatistics but top-level section is missing");
    return { present: true };
  }
  if (!hasTop) return { present: false };

  const stats = report.pipelineStatistics;
  if (!isPlainObject(stats)) {
    fail("pipelineStatistics must be an object");
    return { present: true };
  }
  validateExactFields(stats, PIPELINE_STATS_TOP_FIELDS, "pipelineStatistics", fail);

  const available = stats.available;
  const availableKnown = available === true || available === false;
  if (!availableKnown) {
    fail("pipelineStatistics.available must be a boolean");
  }
  if (stats.queryType !== PIPELINE_STATS_QUERY_TYPE) {
    fail(`pipelineStatistics.queryType must be ${PIPELINE_STATS_QUERY_TYPE}`);
  }
  if (stats.evidenceBoundary !== PIPELINE_STATS_EVIDENCE_BOUNDARY) {
    fail(
      `pipelineStatistics.evidenceBoundary must be ${PIPELINE_STATS_EVIDENCE_BOUNDARY}`,
    );
  }
  if (stats.feature !== PIPELINE_STATS_FEATURE) {
    fail(`pipelineStatistics.feature must be ${PIPELINE_STATS_FEATURE}`);
  }
  if (stats.extension !== PIPELINE_STATS_EXTENSION) {
    fail(`pipelineStatistics.extension must be ${PIPELINE_STATS_EXTENSION}`);
  }
  if (typeof stats.featureSupported !== "boolean") {
    fail("pipelineStatistics.featureSupported must be a boolean");
  }
  if (typeof stats.extensionAdvertised !== "boolean") {
    fail("pipelineStatistics.extensionAdvertised must be a boolean");
  }
  if (stats.flagMask !== PIPELINE_STATS_FLAG_MASK) {
    fail(`pipelineStatistics.flagMask must be ${PIPELINE_STATS_FLAG_MASK}`);
  }
  if (!Array.isArray(stats.flags) ||
      JSON.stringify(stats.flags) !== JSON.stringify(PIPELINE_STATS_FLAGS)) {
    fail(
      `pipelineStatistics.flags must be exactly ${JSON.stringify(PIPELINE_STATS_FLAGS)}`,
    );
  }
  if (stats.queryCountPerFrame !== 1) {
    fail("pipelineStatistics.queryCountPerFrame must be 1");
  }
  if (stats.allowanceFormula !== PIPELINE_STATS_ALLOWANCE_FORMULA) {
    fail("pipelineStatistics.allowanceFormula mismatch");
  }

  const unavailablePrefix = "SKIP: pipeline statistics unavailable:";
  if (available === true) {
    if (stats.reason !== null) {
      fail("pipelineStatistics.reason must be null when available is true");
    }
    if (stats.featureSupported !== true && stats.extensionAdvertised !== true) {
      fail(
        "pipelineStatistics must advertise the feature or extension when available is true",
      );
    }
  } else if (available === false) {
    if (
      typeof stats.reason !== "string" ||
      !stats.reason.startsWith(unavailablePrefix) ||
      stats.reason.slice(unavailablePrefix.length).trim().length === 0
    ) {
      fail(
        "pipelineStatistics.reason must be a non-empty " +
        "`SKIP: pipeline statistics unavailable:` string",
      );
    }
    if (stats.featureSupported !== false ||
        stats.extensionAdvertised !== false) {
      fail(
        "pipelineStatistics.featureSupported and extensionAdvertised must be false when available is false",
      );
    }
  }

  const pipelineSummary = {
    present: true,
    available: availableKnown ? available : null,
    reason: typeof stats.reason === "string" ? stats.reason : null,
    queryType: stats.queryType ?? null,
    evidenceBoundary: stats.evidenceBoundary ?? null,
    featureSupported: stats.featureSupported ?? null,
    extensionAdvertised: stats.extensionAdvertised ?? null,
    flagMask: stats.flagMask ?? null,
    scenes: [],
  };

  const expectedQueryFlags =
    available === true ? PIPELINE_STATS_FLAG_MASK : 0;
  const seenCountsByScene = new Map(EXPECTED_SCENES.map((scene) => [scene, []]));

  for (const [index, run] of runs.entries()) {
    const prefix = `runs[${index}].pipelineStatistics`;
    if (!isPlainObject(run) || !hasOwn(run, "pipelineStatistics")) {
      continue;
    }
    const record = run.pipelineStatistics;
    if (!isPlainObject(record)) {
      fail(`${prefix} must be an object`);
      continue;
    }
    if (availableKnown) {
      validateExactFields(
        record,
        available === true
          ? PIPELINE_STATS_AVAILABLE_RUN_FIELDS
          : PIPELINE_STATS_UNAVAILABLE_RUN_FIELDS,
        prefix,
        fail,
      );
    }
    if (record.runIndex !== run.runIndex) {
      fail(`${prefix}.runIndex must equal runIndex ${run.runIndex}`);
    }
    if (record.scene !== run.scene) {
      fail(`${prefix}.scene must equal run scene ${run.scene}`);
    }
    if (record.available !== available) {
      fail(`${prefix}.available must match top-level available ${available}`);
    }
    if (record.reason !== stats.reason) {
      fail(`${prefix}.reason must match top-level reason`);
    }
    if (record.queryType !== PIPELINE_STATS_QUERY_TYPE) {
      fail(`${prefix}.queryType must be ${PIPELINE_STATS_QUERY_TYPE}`);
    }
    if (record.evidenceBoundary !== PIPELINE_STATS_EVIDENCE_BOUNDARY) {
      fail(`${prefix}.evidenceBoundary must be ${PIPELINE_STATS_EVIDENCE_BOUNDARY}`);
    }
    if (availableKnown && record.queryFlags !== expectedQueryFlags) {
      fail(`${prefix}.queryFlags must be ${expectedQueryFlags}`);
    }
    if (record.sampleCount !== run.sampleCount || record.sampleCount !== 7) {
      fail(`${prefix}.sampleCount must match 7 samples`);
    }
    if (record.identicalAcrossSamples !== true) {
      fail(`${prefix}.identicalAcrossSamples must be true`);
    }
    if (available === true) {
      validateAvailableRecord(record, run.scene, prefix, fail);
      if (hasOwn(record, "counts") && isPlainObject(record.counts)) {
        seenCountsByScene.get(run.scene)?.push(record.counts);
      }
    } else {
      rejectObservedCounterFields(record, prefix, fail);
    }
  }

  if (!Array.isArray(stats.scenes) || stats.scenes.length !== EXPECTED_SCENES.length) {
    fail(
      `pipelineStatistics.scenes must be exactly ${JSON.stringify(EXPECTED_SCENES)}`,
    );
  } else {
    for (const [index, scene] of EXPECTED_SCENES.entries()) {
      const prefix = `pipelineStatistics.scenes[${index}]`;
      const summary = stats.scenes[index];
      if (!isPlainObject(summary)) {
        fail(`${prefix} must be an object`);
        continue;
      }
      if (availableKnown) {
        validateExactFields(
          summary,
          available === true
            ? PIPELINE_STATS_AVAILABLE_SCENE_FIELDS
            : PIPELINE_STATS_UNAVAILABLE_SCENE_FIELDS,
          prefix,
          fail,
        );
      }
      if (summary.scene !== scene) {
        fail(`${prefix}.scene must be ${scene}`);
      }
      if (summary.available !== available) {
        fail(`${prefix}.available must match top-level available ${available}`);
      }
      if (summary.reason !== stats.reason) {
        fail(`${prefix}.reason must match top-level reason`);
      }
      if (summary.runCount !== 2) {
        fail(`${prefix}.runCount must be 2`);
      }
      if (summary.queryFlags !== expectedQueryFlags) {
        fail(`${prefix}.queryFlags must be ${expectedQueryFlags}`);
      }
      if (summary.identicalAcrossRuns !== true) {
        fail(`${prefix}.identicalAcrossRuns must be true`);
      }
      if (available === true) {
        if (validateAvailableRecord(summary, scene, prefix, fail)) {
          const runCounts = seenCountsByScene.get(scene) ?? [];
          if (runCounts.length !== 2) {
            fail(`scene ${scene} must carry pipeline statistics in both runs`);
          }
          for (const runCount of runCounts) {
            for (const field of PIPELINE_STATS_FLAGS) {
              if (summary.counts[field] !== runCount[field]) {
                fail(
                  `${prefix}.counts.${field} must match per-run observed counts ` +
                  `(summary ${summary.counts[field]}, run ${runCount[field]})`,
                );
              }
            }
          }
          pipelineSummary.scenes.push({
            scene,
            counts: { ...summary.counts },
            model: { ...summary.model },
            deltas: { ...summary.deltas },
          });
        }
      } else {
        rejectObservedCounterFields(summary, prefix, fail);
        pipelineSummary.scenes.push({
          scene,
          available: false,
          reason: stats.reason ?? null,
          runCount: summary.runCount,
        });
      }
    }
  }

  if (available === true) {
    for (const scene of EXPECTED_SCENES) {
      const runCounts = seenCountsByScene.get(scene) ?? [];
      if (runCounts.length !== 2) {
        fail(`scene ${scene} must carry observed counters in both runs`);
        continue;
      }
      for (let otherIndex = 1; otherIndex < runCounts.length; otherIndex++) {
        for (const field of PIPELINE_STATS_FLAGS) {
          if (runCounts[otherIndex][field] !== runCounts[0][field]) {
            fail(
              `scene ${scene} ${field} must repeat identically across runs ` +
              `(${runCounts[0][field]} vs ${runCounts[otherIndex][field]})`,
            );
          }
        }
      }
    }
  }

  return pipelineSummary;
}

export function validateTimingReport(report) {
  const errors = [];
  const fail = (message) => errors.push(message);

  if (typeof report !== "object" || report === null) {
    return { ok: false, errors: ["report is not an object"] };
  }
  if (report.schemaVersion !== 1) fail("schemaVersion must be 1");
  if (report.kind !== "moui-sun-gpu-timing") {
    fail("kind must be moui-sun-gpu-timing");
  }
  if (report.backend !== "vulkan") fail("backend must be vulkan");
  if (report.evidenceBoundary !== "llvmpipe-vulkan-timestamp-query-not-hardware") {
    fail("evidenceBoundary mismatch");
  }
  if (JSON.stringify(report.scenes) !== JSON.stringify(EXPECTED_SCENES)) {
    fail(`scenes must be exactly ${JSON.stringify(EXPECTED_SCENES)} in order`);
  }
  if (report.warmup !== 1) fail("warmup must be 1");
  if (report.iterations !== 1) fail("iterations must be 1");
  if (report.pairedRatio !== null) {
    fail("pairedRatio must be null in slice 3 (no paired comparison exists)");
  }
  if (report.superiorityClaim !== false) {
    fail("superiorityClaim must be false in slice 3");
  }

  const identity = report.identity;
  if (typeof identity !== "object" || identity === null) {
    fail("identity is missing");
  } else {
    if (identity.deviceName !== EXPECTED_DEVICE) {
      fail(`identity.deviceName must be ${EXPECTED_DEVICE}, got ${identity.deviceName}`);
    }
    if (identity.deviceType !== "cpu") fail("identity.deviceType must be cpu");
    if (!(typeof identity.timestampPeriod === "number" &&
          Number.isFinite(identity.timestampPeriod) &&
          identity.timestampPeriod > 0)) {
      fail("identity.timestampPeriod must be finite and > 0");
    }
    if (!(typeof identity.timestampValidBits === "number" &&
          Number.isInteger(identity.timestampValidBits) &&
          identity.timestampValidBits > 0)) {
      fail("identity.timestampValidBits must be a positive integer");
    }
    if (typeof identity.driverVersion !== "string" || !identity.driverVersion) {
      fail("identity.driverVersion is missing");
    }
    if (typeof identity.apiVersion !== "string" || !identity.apiVersion) {
      fail("identity.apiVersion is missing");
    }
  }

  if (!Array.isArray(report.runs) || report.runs.length !== EXPECTED_RUN_ENTRIES) {
    fail(`runs must be an array of exactly ${EXPECTED_RUN_ENTRIES} run entries (2 runs x ${EXPECTED_SCENES.length} scenes)`);
    return { ok: errors.length === 0, errors };
  }

  const pooledGpu = [];
  for (const [index, run] of report.runs.entries()) {
    const prefix = `runs[${index}]`;
    const expectedScene = EXPECTED_SCENES[index % EXPECTED_SCENES.length];
    const expectedRunIndex = Math.floor(index / EXPECTED_SCENES.length) + 1;
    if (run.runIndex !== expectedRunIndex) {
      fail(`${prefix}.runIndex must be ${expectedRunIndex}`);
    }
    if (run.scene !== expectedScene) {
      fail(`${prefix}.scene must be ${expectedScene}`);
    }
    if (run.width !== 512 || run.height !== 512) {
      fail(`${prefix} must be 512x512`);
    }
    if (run.scaleFactor !== 1) fail(`${prefix}.scaleFactor must be 1`);
    if (!Array.isArray(run.gpuNs) || run.gpuNs.length !== 7) {
      fail(`${prefix}.gpuNs must have exactly 7 samples`);
    } else {
      for (const [sampleIndex, value] of run.gpuNs.entries()) {
        if (!(typeof value === "number" && Number.isFinite(value) && value > 0)) {
          fail(`${prefix}.gpuNs[${sampleIndex}] must be finite and > 0`);
        }
      }
      pooledGpu.push(...run.gpuNs);
    }
    if (!Array.isArray(run.cpuSubmitNs) || run.cpuSubmitNs.length !== 7) {
      fail(`${prefix}.cpuSubmitNs must have exactly 7 samples`);
    } else {
      for (const [sampleIndex, value] of run.cpuSubmitNs.entries()) {
        if (!(typeof value === "number" && Number.isFinite(value) && value >= 0)) {
          fail(`${prefix}.cpuSubmitNs[${sampleIndex}] must be finite and >= 0`);
        }
      }
    }
    if (run.queryCompleteCount !== 7) {
      fail(`${prefix}.queryCompleteCount must be 7`);
    }
    if (run.sampleCount !== 7) fail(`${prefix}.sampleCount must be 7`);
    if (!Array.isArray(run.captureNs) || run.captureNs.length !== 3) {
      fail(`${prefix}.captureNs must have exactly 3 entries (A, B, final)`);
    } else {
      for (const [captureIndex, value] of run.captureNs.entries()) {
        if (!(typeof value === "number" && Number.isFinite(value) && value > 0)) {
          fail(`${prefix}.captureNs[${captureIndex}] must be finite and > 0`);
        }
      }
    }
    const correctness = run.correctness;
    if (typeof correctness !== "object" || correctness === null) {
      fail(`${prefix}.correctness is missing`);
    } else {
      if (correctness.byteIdentical !== true) {
        fail(`${prefix}.correctness.byteIdentical must be true`);
      }
      for (const key of ["hashA", "hashB", "hashFinal"]) {
        if (typeof correctness[key] !== "string" || !/^\d+$/.test(correctness[key])) {
          fail(`${prefix}.correctness.${key} must be a decimal hash string`);
        }
      }
      if (correctness.hashA !== correctness.hashB ||
          correctness.hashA !== correctness.hashFinal) {
        fail(`${prefix} correctness hashes must agree (A == B == final)`);
      }
      if (!(typeof correctness.nonClearPixelCount === "number" &&
            correctness.nonClearPixelCount > 0)) {
        fail(`${prefix}.correctness.nonClearPixelCount must be > 0`);
      }
    }
    const runIdentity = run.identity;
    if (typeof runIdentity !== "object" || runIdentity === null) {
      fail(`${prefix}.identity is missing`);
    } else if (JSON.stringify(runIdentity) !== JSON.stringify(identity)) {
      fail(`${prefix}.identity must be byte-identical to the top-level identity`);
    }
  }

  const pipelineStatistics = validatePipelineStatistics(report, fail);

  const perScene = EXPECTED_SCENES.map((scene) => {
    const sceneGpu = [];
    for (const run of report.runs) {
      if (run.scene === scene && Array.isArray(run.gpuNs) && run.gpuNs.length === 7) {
        sceneGpu.push(...run.gpuNs);
      }
    }
    return {
      scene,
      pooledSampleCount: sceneGpu.length,
      pooledMedianNs: sceneGpu.length === 14 ? medianOf(sceneGpu) : null,
      pooledP95Ns: sceneGpu.length === 14 ? p95Of(sceneGpu) : null,
      runMediansNs: report.runs
        .filter((run) => run.scene === scene)
        .map((run) =>
          Array.isArray(run.gpuNs) && run.gpuNs.length === 7
            ? medianOf(run.gpuNs)
            : null,
        ),
    };
  });
  const summary = {
    runs: 2,
    runEntries: report.runs.length,
    scenes: [...EXPECTED_SCENES],
    samplesPerRun: 7,
    pooledSampleCount: pooledGpu.length,
    pooledMedianNs: pooledGpu.length === 7 * EXPECTED_RUN_ENTRIES ? medianOf(pooledGpu) : null,
    pooledP95Ns: pooledGpu.length === 7 * EXPECTED_RUN_ENTRIES ? p95Of(pooledGpu) : null,
    runMediansNs: report.runs.map((run) =>
      Array.isArray(run.gpuNs) && run.gpuNs.length === 7
        ? medianOf(run.gpuNs)
        : null,
    ),
    perScene,
    pipelineStatistics,
  };
  if (pooledGpu.length !== 7 * EXPECTED_RUN_ENTRIES) {
    fail(`pooled sample count must be ${7 * EXPECTED_RUN_ENTRIES}`);
  }
  for (const entry of perScene) {
    if (entry.pooledSampleCount !== 14) {
      fail(`scene ${entry.scene} must have exactly 14 pooled samples`);
    }
  }

  return { ok: errors.length === 0, errors, summary };
}

function main() {
  const path = process.argv[2];
  if (!path) {
    console.error("usage: node scripts/gpu-timing/validate-report.mjs <report.json>");
    process.exit(2);
  }
  let report;
  try {
    report = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    console.error(`gpu timing report invalid: cannot read ${path}: ${error.message}`);
    process.exit(1);
  }
  const result = validateTimingReport(report);
  if (!result.ok) {
    for (const error of result.errors) {
      console.error(`gpu timing report invalid: ${error}`);
    }
    process.exit(1);
  }
  console.log(
    `gpu timing report valid: runs=${result.summary.runs} ` +
    `runEntries=${result.summary.runEntries} ` +
    `scenes=${result.summary.scenes.join(",")} ` +
    `samplesPerRun=${result.summary.samplesPerRun} ` +
    `pooledMedianNs=${result.summary.pooledMedianNs} ` +
    `pooledP95Ns=${result.summary.pooledP95Ns} ` +
    `runMediansNs=${result.summary.runMediansNs.join(",")} ` +
    `identity=${report.identity.deviceName} ` +
    `timestampPeriod=${report.identity.timestampPeriod} ` +
    `timestampValidBits=${report.identity.timestampValidBits}`,
  );
  for (const entry of result.summary.perScene ?? []) {
    console.log(
      `gpu timing scene ${entry.scene}: pooledMedianNs=${entry.pooledMedianNs} ` +
      `pooledP95Ns=${entry.pooledP95Ns} runMediansNs=${entry.runMediansNs.join(",")}`,
    );
  }
  const pipelineStatistics = result.summary.pipelineStatistics;
  if (pipelineStatistics?.present === true) {
    if (pipelineStatistics.available === true) {
      console.log(
        `gpu timing pipeline statistics: available=true ` +
        `queryType=${pipelineStatistics.queryType} ` +
        `featureSupported=${pipelineStatistics.featureSupported} ` +
        `extensionAdvertised=${pipelineStatistics.extensionAdvertised} ` +
        `flagMask=${pipelineStatistics.flagMask}`,
      );
      for (const entry of pipelineStatistics.scenes) {
        const counts = entry.counts ?? {};
        console.log(
          `gpu timing pipeline statistics scene ${entry.scene}: ` +
          `vertexShaderInvocations=${counts.vertexShaderInvocations} ` +
          `fragmentShaderInvocations=${counts.fragmentShaderInvocations} ` +
          `fragmentUpperBound=${entry.model?.fragmentUpperBound}`,
        );
      }
    } else {
      console.log(
        `gpu timing pipeline statistics: available=false ` +
        `reason=${pipelineStatistics.reason} ` +
        `featureSupported=${pipelineStatistics.featureSupported} ` +
        `extensionAdvertised=${pipelineStatistics.extensionAdvertised}`,
      );
    }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
