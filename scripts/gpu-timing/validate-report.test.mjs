import assert from "node:assert/strict";
import test from "node:test";
import { validateTimingReport, medianOf, p95Of } from "./validate-report.mjs";

const EXPECTED_SCENES = ["rect", "rounded", "gradient", "shadow", "clip", "transform"];

function validReport() {
  const identity = {
    deviceName: "llvmpipe (LLVM 20.1.2, 256 bits)",
    driverVersion: "104865800",
    apiVersion: "1.4.318",
    deviceType: "cpu",
    timestampPeriod: 1,
    timestampValidBits: 64,
  };
  const makeRun = (runIndex, scene, base) => ({
    runIndex,
    scene,
    width: 512,
    height: 512,
    scaleFactor: 1,
    gpuNs: Array.from({ length: 7 }, (_, index) => base + index * 1000),
    cpuSubmitNs: Array.from({ length: 7 }, () => 8000),
    captureNs: [17000000, 4500000, 4800000],
    queryCompleteCount: 7,
    sampleCount: 7,
    correctness: {
      hashA: "123456789",
      hashB: "123456789",
      hashFinal: "123456789",
      nonClearPixelCount: 20000,
      byteIdentical: true,
    },
    identity: { ...identity },
  });
  const runs = [];
  for (const runIndex of [1, 2]) {
    for (const [sceneIndex, scene] of EXPECTED_SCENES.entries()) {
      runs.push(makeRun(runIndex, scene, 2000000 + runIndex * 100000 + sceneIndex * 20000));
    }
  }
  return {
    schemaVersion: 1,
    kind: "moui-sun-gpu-timing",
    backend: "vulkan",
    evidenceBoundary: "llvmpipe-vulkan-timestamp-query-not-hardware",
    scenes: [...EXPECTED_SCENES],
    warmup: 1,
    iterations: 1,
    pairedRatio: null,
    superiorityClaim: false,
    identity,
    runs,
  };
}

test("valid six-scene report passes and recomputes statistics from raw samples", () => {
  const result = validateTimingReport(validReport());
  assert.equal(result.ok, true, result.errors.join("; "));
  assert.equal(result.summary.runs, 2);
  assert.equal(result.summary.runEntries, 12);
  assert.equal(result.summary.pooledSampleCount, 84);
  assert.equal(result.summary.perScene.length, 6);
  assert.deepEqual(
    result.summary.perScene.map((entry) => entry.scene),
    EXPECTED_SCENES,
  );
  for (const entry of result.summary.perScene) {
    assert.equal(entry.pooledSampleCount, 14);
    assert.equal(entry.runMediansNs.length, 2);
    assert.notEqual(entry.pooledMedianNs, null);
    assert.notEqual(entry.pooledP95Ns, null);
  }
  // rect run 1: base 2000000 + 100000 + 0 => median index 3 => 2103000
  assert.equal(result.summary.perScene[0].runMediansNs[0], 2103000);
  assert.equal(result.summary.runMediansNs[0], 2103000);
});

test("median and p95 use the pinned definitions", () => {
  assert.equal(medianOf([7, 1, 4, 2, 3]), 3);
  assert.equal(medianOf([1, 2, 3, 4]), 2.5);
  assert.equal(p95Of([1, 2, 3, 4, 5, 6, 7]), 7);
  assert.equal(p95Of([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), 10);
});

test("wrong sample count fails", () => {
  const report = validReport();
  report.runs[0].gpuNs.pop();
  assert.equal(validateTimingReport(report).ok, false);
});

test("non-positive gpu_ns fails", () => {
  const report = validReport();
  report.runs[1].gpuNs[3] = 0;
  assert.equal(validateTimingReport(report).ok, false);
});

test("non-finite gpu_ns fails", () => {
  const report = validReport();
  report.runs[0].gpuNs[0] = Number.POSITIVE_INFINITY;
  assert.equal(validateTimingReport(report).ok, false);
});

test("incomplete query fails", () => {
  const report = validReport();
  report.runs[4].queryCompleteCount = 6;
  assert.equal(validateTimingReport(report).ok, false);
});

test("pairedRatio must be null and superiorityClaim false", () => {
  const ratio = validReport();
  ratio.pairedRatio = 1.2;
  assert.equal(validateTimingReport(ratio).ok, false);
  const claim = validReport();
  claim.superiorityClaim = true;
  assert.equal(validateTimingReport(claim).ok, false);
});

test("identity must be the pinned llvmpipe CPU device with real timestamps", () => {
  const hardware = validReport();
  hardware.identity.deviceName = "NVIDIA GeForce RTX 4090";
  hardware.runs.forEach((run) => { run.identity = { ...hardware.identity }; });
  assert.equal(validateTimingReport(hardware).ok, false);
  const noPeriod = validReport();
  noPeriod.identity.timestampPeriod = 0;
  noPeriod.runs.forEach((run) => { run.identity = { ...noPeriod.identity }; });
  assert.equal(validateTimingReport(noPeriod).ok, false);
  const noBits = validReport();
  noBits.identity.timestampValidBits = 0;
  noBits.runs.forEach((run) => { run.identity = { ...noBits.identity }; });
  assert.equal(validateTimingReport(noBits).ok, false);
});

test("identity drift between runs fails", () => {
  const report = validReport();
  report.runs[9].identity = { ...report.runs[9].identity, timestampPeriod: 2 };
  assert.equal(validateTimingReport(report).ok, false);
});

test("correctness hashes must agree and be non-clear", () => {
  const report = validReport();
  report.runs[0].correctness.hashFinal = "999";
  assert.equal(validateTimingReport(report).ok, false);
  const blank = validReport();
  blank.runs[1].correctness.nonClearPixelCount = 0;
  assert.equal(validateTimingReport(blank).ok, false);
});

test("two runs and warmup/iterations protocol are enforced", () => {
  const oneRun = validReport();
  oneRun.runs = oneRun.runs.slice(0, 6);
  assert.equal(validateTimingReport(oneRun).ok, false);
  const warmup = validReport();
  warmup.warmup = 0;
  assert.equal(validateTimingReport(warmup).ok, false);
  const iterations = validReport();
  iterations.iterations = 2;
  assert.equal(validateTimingReport(iterations).ok, false);
});

test("wrong scene order fails", () => {
  const swapped = validReport();
  swapped.scenes = ["rounded", "rect", "gradient", "shadow", "clip", "transform"];
  assert.equal(validateTimingReport(swapped).ok, false);
  const misplaced = validReport();
  misplaced.runs[1].scene = "rect";
  assert.equal(validateTimingReport(misplaced).ok, false);
});

test("missing scene fails", () => {
  const report = validReport();
  report.scenes = ["rect", "rounded", "gradient", "shadow", "clip"];
  report.runs = report.runs.filter((run) => run.scene !== "transform");
  assert.equal(validateTimingReport(report).ok, false);
});

test("extra scenes fail", () => {
  const report = validReport();
  report.scenes = [...EXPECTED_SCENES, "text"];
  assert.equal(validateTimingReport(report).ok, false);
  const duplicate = validReport();
  duplicate.scenes = [...EXPECTED_SCENES, "shadow"];
  assert.equal(validateTimingReport(duplicate).ok, false);
});

test("missing shadow scene fails", () => {
  const report = validReport();
  report.scenes = ["rect", "rounded", "gradient", "clip", "transform"];
  report.runs = report.runs.filter((run) => run.scene !== "shadow");
  assert.equal(validateTimingReport(report).ok, false);
});

test("shadow run with incomplete queries fails", () => {
  const report = validReport();
  const shadowRun = report.runs.find((run) => run.scene === "shadow");
  shadowRun.queryCompleteCount = 6;
  assert.equal(validateTimingReport(report).ok, false);
});

test("shadow hash mismatch fails", () => {
  const report = validReport();
  const shadowRun = report.runs.find((run) => run.scene === "shadow");
  shadowRun.correctness.hashFinal = "42";
  assert.equal(validateTimingReport(report).ok, false);
});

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
const PIPELINE_STATS_META = {
  queryType: "VK_QUERY_TYPE_PIPELINE_STATISTICS",
  evidenceBoundary: "llvmpipe-vulkan-pipeline-statistics-outside-window-not-hardware",
  feature: "VkPhysicalDeviceFeatures.pipelineStatisticsQuery",
  extension: "VK_EXT_pipeline_statistics_query",
  flagMask: 0x7ff,
  flags: PIPELINE_STATS_FLAGS,
  queryCountPerFrame: 1,
  allowanceFormula:
    "per item: 2*(rasterWidth+rasterHeight)+4; software llvmpipe modeled bound, not hardware guarantee",
};
const PIPELINE_STATS_SCENES = {
  rect: {
    model: {
      expectedVertexInvocations: 384,
      expectedInputAssemblyPrimitives: 128,
      modeledItemRasterArea: 200704,
      edgeOverdrawAllowance: 14592,
      fragmentUpperBound: 215296,
    },
    counts: {
      inputAssemblyVertices: 384,
      inputAssemblyPrimitives: 128,
      vertexShaderInvocations: 384,
      geometryShaderInvocations: 0,
      geometryShaderPrimitives: 0,
      clippingInvocations: 128,
      clippingPrimitives: 0,
      fragmentShaderInvocations: 200704,
      tessellationControlShaderPatches: 0,
      tessellationEvaluationShaderInvocations: 0,
      computeShaderInvocations: 0,
    },
  },
  rounded: {
    model: {
      expectedVertexInvocations: 270,
      expectedInputAssemblyPrimitives: 90,
      modeledItemRasterArea: 246420,
      edgeOverdrawAllowance: 13500,
      fragmentUpperBound: 259920,
    },
    counts: {
      inputAssemblyVertices: 270,
      inputAssemblyPrimitives: 90,
      vertexShaderInvocations: 270,
      geometryShaderInvocations: 0,
      geometryShaderPrimitives: 0,
      clippingInvocations: 90,
      clippingPrimitives: 0,
      fragmentShaderInvocations: 246420,
      tessellationControlShaderPatches: 0,
      tessellationEvaluationShaderInvocations: 0,
      computeShaderInvocations: 0,
    },
  },
  gradient: {
    model: {
      expectedVertexInvocations: 72,
      expectedInputAssemblyPrimitives: 24,
      modeledItemRasterArea: 306688,
      edgeOverdrawAllowance: 11856,
      fragmentUpperBound: 318544,
    },
    counts: {
      inputAssemblyVertices: 72,
      inputAssemblyPrimitives: 24,
      vertexShaderInvocations: 72,
      geometryShaderInvocations: 0,
      geometryShaderPrimitives: 0,
      clippingInvocations: 24,
      clippingPrimitives: 0,
      fragmentShaderInvocations: 306688,
      tessellationControlShaderPatches: 0,
      tessellationEvaluationShaderInvocations: 0,
      computeShaderInvocations: 0,
    },
  },
  shadow: {
    model: {
      expectedVertexInvocations: 78,
      expectedInputAssemblyPrimitives: 26,
      modeledItemRasterArea: 1035192,
      edgeOverdrawAllowance: 12928,
      fragmentUpperBound: 1048120,
    },
    counts: {
      inputAssemblyVertices: 78,
      inputAssemblyPrimitives: 26,
      vertexShaderInvocations: 78,
      geometryShaderInvocations: 0,
      geometryShaderPrimitives: 0,
      clippingInvocations: 26,
      clippingPrimitives: 0,
      fragmentShaderInvocations: 1035192,
      tessellationControlShaderPatches: 0,
      tessellationEvaluationShaderInvocations: 0,
      computeShaderInvocations: 0,
    },
  },
  clip: {
    model: {
      expectedVertexInvocations: 432,
      expectedInputAssemblyPrimitives: 144,
      modeledItemRasterArea: 180960,
      edgeOverdrawAllowance: 16576,
      fragmentUpperBound: 197536,
    },
    counts: {
      inputAssemblyVertices: 432,
      inputAssemblyPrimitives: 144,
      vertexShaderInvocations: 432,
      geometryShaderInvocations: 0,
      geometryShaderPrimitives: 0,
      clippingInvocations: 144,
      clippingPrimitives: 0,
      fragmentShaderInvocations: 180960,
      tessellationControlShaderPatches: 0,
      tessellationEvaluationShaderInvocations: 0,
      computeShaderInvocations: 0,
    },
  },
  transform: {
    model: {
      expectedVertexInvocations: 66,
      expectedInputAssemblyPrimitives: 22,
      modeledItemRasterArea: 220670,
      edgeOverdrawAllowance: 6412,
      fragmentUpperBound: 227082,
    },
    counts: {
      inputAssemblyVertices: 66,
      inputAssemblyPrimitives: 22,
      vertexShaderInvocations: 66,
      geometryShaderInvocations: 0,
      geometryShaderPrimitives: 0,
      clippingInvocations: 22,
      clippingPrimitives: 4,
      fragmentShaderInvocations: 220670,
      tessellationControlShaderPatches: 0,
      tessellationEvaluationShaderInvocations: 0,
      computeShaderInvocations: 0,
    },
  },
};

function pipelineModel(scene) {
  return structuredClone(PIPELINE_STATS_SCENES[scene].model);
}

function pipelineCounts(scene) {
  return structuredClone(PIPELINE_STATS_SCENES[scene].counts);
}

function pipelineDeltas(counts, model) {
  return {
    vertex: counts.vertexShaderInvocations - model.expectedVertexInvocations,
    inputAssemblyVertices:
      counts.inputAssemblyVertices - model.expectedVertexInvocations,
    inputAssemblyPrimitives:
      counts.inputAssemblyPrimitives - model.expectedInputAssemblyPrimitives,
    clippingInvocations:
      counts.clippingInvocations - model.expectedInputAssemblyPrimitives,
    fragmentOverdraw: counts.fragmentShaderInvocations - model.modeledItemRasterArea,
    fragmentUpperBoundMargin:
      model.fragmentUpperBound - counts.fragmentShaderInvocations,
  };
}

function availablePipelineReport() {
  const report = validReport();
  report.pipelineStatistics = {
    available: true,
    reason: null,
    ...structuredClone(PIPELINE_STATS_META),
    featureSupported: true,
    extensionAdvertised: false,
    scenes: EXPECTED_SCENES.map((scene) => {
      const model = pipelineModel(scene);
      const counts = pipelineCounts(scene);
      return {
        scene,
        available: true,
        reason: null,
        runCount: 2,
        identicalAcrossRuns: true,
        queryFlags: 0x7ff,
        counts,
        model,
        deltas: pipelineDeltas(counts, model),
      };
    }),
  };
  for (const run of report.runs) {
    const model = pipelineModel(run.scene);
    const counts = pipelineCounts(run.scene);
    run.pipelineStatistics = {
      runIndex: run.runIndex,
      scene: run.scene,
      available: true,
      reason: null,
      queryType: PIPELINE_STATS_META.queryType,
      evidenceBoundary: PIPELINE_STATS_META.evidenceBoundary,
      queryFlags: 0x7ff,
      sampleCount: run.sampleCount,
      identicalAcrossSamples: true,
      counts,
      model,
      deltas: pipelineDeltas(counts, model),
    };
  }
  return report;
}

function unavailablePipelineReport() {
  const reason =
    "SKIP: pipeline statistics unavailable: VkPhysicalDeviceFeatures.pipelineStatisticsQuery is not advertised";
  const report = validReport();
  report.pipelineStatistics = {
    available: false,
    reason,
    ...structuredClone(PIPELINE_STATS_META),
    featureSupported: false,
    extensionAdvertised: false,
    scenes: EXPECTED_SCENES.map((scene) => ({
      scene,
      available: false,
      reason,
      runCount: 2,
      identicalAcrossRuns: true,
      queryFlags: 0,
    })),
  };
  for (const run of report.runs) {
    run.pipelineStatistics = {
      runIndex: run.runIndex,
      scene: run.scene,
      available: false,
      reason,
      queryType: PIPELINE_STATS_META.queryType,
      evidenceBoundary: PIPELINE_STATS_META.evidenceBoundary,
      queryFlags: 0,
      sampleCount: run.sampleCount,
      identicalAcrossSamples: true,
    };
  }
  return report;
}

function expectInvalid(report, expectedText) {
  const result = validateTimingReport(report);
  assert.equal(result.ok, false, "report unexpectedly validated");
  if (expectedText) {
    assert.ok(
      result.errors.some((error) => error.includes(expectedText)),
      `expected error containing '${expectedText}', got: ${result.errors.join("; ")}`,
    );
  }
  return result;
}

function sceneSummary(report, scene) {
  return report.pipelineStatistics.scenes.find((entry) => entry.scene === scene);
}

test("historical reports without pipeline statistics remain valid", () => {
  const result = validateTimingReport(validReport());
  assert.equal(result.ok, true, result.errors.join("; "));
  assert.deepEqual(result.summary.pipelineStatistics, { present: false });
});

test("available counters validate, repeat, and preserve timing summary", () => {
  const report = availablePipelineReport();
  const result = validateTimingReport(report);
  assert.equal(result.ok, true, result.errors.join("; "));
  const stats = result.summary.pipelineStatistics;
  assert.equal(stats.present, true);
  assert.equal(stats.available, true);
  assert.equal(stats.queryType, PIPELINE_STATS_META.queryType);
  assert.equal(stats.scenes.length, EXPECTED_SCENES.length);
  for (const expectedScene of EXPECTED_SCENES) {
    const entry = stats.scenes.find((item) => item.scene === expectedScene);
    assert.deepEqual(entry.counts, PIPELINE_STATS_SCENES[expectedScene].counts);
    assert.deepEqual(entry.model, PIPELINE_STATS_SCENES[expectedScene].model);
  }
  const base = validateTimingReport(validReport());
  assert.equal(result.summary.pooledMedianNs, base.summary.pooledMedianNs);
  assert.equal(result.summary.pooledP95Ns, base.summary.pooledP95Ns);
  assert.deepEqual(result.summary.perScene, base.summary.perScene);
  assert.deepEqual(result.summary.runMediansNs, base.summary.runMediansNs);
});

test("explicit unavailable report validates with SKIP reason and no counters", () => {
  const report = unavailablePipelineReport();
  const result = validateTimingReport(report);
  assert.equal(result.ok, true, result.errors.join("; "));
  const stats = result.summary.pipelineStatistics;
  assert.equal(stats.present, true);
  assert.equal(stats.available, false);
  assert.equal(stats.featureSupported, false);
  assert.match(stats.reason, /^SKIP: pipeline statistics unavailable:/);
  assert.equal(stats.scenes.length, EXPECTED_SCENES.length);
  for (const entry of stats.scenes) {
    assert.equal("counts" in entry, false);
    assert.equal("model" in entry, false);
    assert.equal("deltas" in entry, false);
  }
});

test("extension-advertised availability is accepted without the core feature", () => {
  const report = availablePipelineReport();
  report.pipelineStatistics.featureSupported = false;
  report.pipelineStatistics.extensionAdvertised = true;
  const result = validateTimingReport(report);
  assert.equal(result.ok, true, result.errors.join("; "));
});

test("partial or mixed pipeline-statistics presence fails", () => {
  const missingTop = availablePipelineReport();
  delete missingTop.pipelineStatistics;
  expectInvalid(missingTop, "top-level section is missing");

  const missingRun = availablePipelineReport();
  delete missingRun.runs[3].pipelineStatistics;
  expectInvalid(missingRun, "present on every run entry");

  const extraRun = validReport();
  extraRun.runs[0].pipelineStatistics = {
    ...availablePipelineReport().runs[0].pipelineStatistics,
  };
  expectInvalid(extraRun, "top-level section is missing");

  const nonObjectTop = availablePipelineReport();
  nonObjectTop.pipelineStatistics = [];
  expectInvalid(nonObjectTop, "must be an object");
});

test("availability, reason, and advertised-support flags fail closed", () => {
  const mixedRun = availablePipelineReport();
  mixedRun.runs[2].pipelineStatistics.available = false;
  expectInvalid(mixedRun, "must match top-level available");

  const mixedSummary = availablePipelineReport();
  sceneSummary(mixedSummary, "rounded").available = false;
  expectInvalid(mixedSummary, "must match top-level available");

  const missingAvailable = availablePipelineReport();
  delete missingAvailable.pipelineStatistics.available;
  expectInvalid(missingAvailable, "available must be a boolean");

  const availableWithReason = availablePipelineReport();
  availableWithReason.pipelineStatistics.reason = "SKIP: stale";
  expectInvalid(availableWithReason, "reason must be null when available is true");

  for (const reason of [
    "unavailable",
    "SKIP: pipeline statistics unavailable:",
    "SKIP: pipeline statistics unavailable:   ",
    null,
  ]) {
    const report = unavailablePipelineReport();
    report.pipelineStatistics.reason = reason;
    expectInvalid(report, "reason must be a non-empty");
  }

  const reasonDrift = unavailablePipelineReport();
  reasonDrift.runs[0].pipelineStatistics.reason =
    "SKIP: pipeline statistics unavailable: other";
  expectInvalid(reasonDrift, "reason must match top-level reason");

  const noSupportAvailable = availablePipelineReport();
  noSupportAvailable.pipelineStatistics.featureSupported = false;
  noSupportAvailable.pipelineStatistics.extensionAdvertised = false;
  expectInvalid(noSupportAvailable, "feature or extension");

  const featureWhenUnavailable = unavailablePipelineReport();
  featureWhenUnavailable.pipelineStatistics.featureSupported = true;
  expectInvalid(featureWhenUnavailable, "must be false when available is false");

  const extensionWhenUnavailable = unavailablePipelineReport();
  extensionWhenUnavailable.pipelineStatistics.extensionAdvertised = true;
  expectInvalid(extensionWhenUnavailable, "must be false when available is false");

  const stringSupport = availablePipelineReport();
  stringSupport.pipelineStatistics.featureSupported = "true";
  expectInvalid(stringSupport, "featureSupported must be a boolean");
});

test("counters reject missing, malformed, fabricated, and out-of-bound values", () => {
  const missing = availablePipelineReport();
  delete missing.runs[0].pipelineStatistics.counts.inputAssemblyVertices;
  expectInvalid(missing, "inputAssemblyVertices is missing");

  const extra = availablePipelineReport();
  extra.runs[0].pipelineStatistics.counts.fabricatedCount = 1;
  expectInvalid(extra, "unexpected counter fabricatedCount");

  const negative = availablePipelineReport();
  negative.runs[0].pipelineStatistics.counts.fragmentShaderInvocations = -1;
  expectInvalid(negative, "non-negative safe integer");

  const nonInteger = availablePipelineReport();
  nonInteger.runs[0].pipelineStatistics.counts.vertexShaderInvocations = 384.5;
  expectInvalid(nonInteger, "non-negative safe integer");

  const unsafe = availablePipelineReport();
  unsafe.runs[0].pipelineStatistics.counts.fragmentShaderInvocations =
    Number.MAX_SAFE_INTEGER + 1;
  expectInvalid(unsafe, "non-negative safe integer");

  const stringCount = availablePipelineReport();
  stringCount.runs[0].pipelineStatistics.counts.fragmentShaderInvocations = "200704";
  expectInvalid(stringCount, "non-negative safe integer");

  const zeroFragment = availablePipelineReport();
  zeroFragment.runs[0].pipelineStatistics.counts.fragmentShaderInvocations = 0;
  expectInvalid(zeroFragment, "fragmentShaderInvocations must be positive");

  const zeroVertex = availablePipelineReport();
  zeroVertex.runs[0].pipelineStatistics.counts.inputAssemblyVertices = 0;
  zeroVertex.runs[0].pipelineStatistics.counts.vertexShaderInvocations = 0;
  zeroVertex.runs[0].pipelineStatistics.counts.inputAssemblyPrimitives = 0;
  zeroVertex.runs[0].pipelineStatistics.counts.clippingInvocations = 0;
  expectInvalid(zeroVertex, "static geometry expectation");

  const vertexMismatch = availablePipelineReport();
  vertexMismatch.runs[1].pipelineStatistics.counts.vertexShaderInvocations = 271;
  expectInvalid(vertexMismatch, "static geometry expectation 270");

  const iaVertexSplit = availablePipelineReport();
  iaVertexSplit.runs[0].pipelineStatistics.counts.vertexShaderInvocations = 385;
  expectInvalid(iaVertexSplit, "static geometry expectation 384");

  const primitiveMismatch = availablePipelineReport();
  primitiveMismatch.runs[0].pipelineStatistics.counts.inputAssemblyPrimitives = 127;
  expectInvalid(primitiveMismatch, "expected 128");

  const geometryWork = availablePipelineReport();
  geometryWork.runs[0].pipelineStatistics.counts.geometryShaderInvocations = 1;
  expectInvalid(geometryWork, "geometry-shader work");

  const geometryPrimitives = availablePipelineReport();
  geometryPrimitives.runs[0].pipelineStatistics.counts.geometryShaderPrimitives = 1;
  expectInvalid(geometryPrimitives, "geometry-shader work");

  const clippingInvoke = availablePipelineReport();
  clippingInvoke.runs[0].pipelineStatistics.counts.clippingInvocations = 127;
  expectInvalid(clippingInvoke, "clippingInvocations must equal input primitives");

  const clippingPrimitives = availablePipelineReport();
  clippingPrimitives.runs[0].pipelineStatistics.counts.clippingPrimitives = 129;
  expectInvalid(clippingPrimitives, "clippingPrimitives must not exceed");

  const tessellation = availablePipelineReport();
  tessellation.runs[0].pipelineStatistics.counts.tessellationControlShaderPatches = 1;
  expectInvalid(tessellation, "tessellation work");

  const tessellationEval = availablePipelineReport();
  tessellationEval.runs[0].pipelineStatistics.counts
    .tessellationEvaluationShaderInvocations = 1;
  expectInvalid(tessellationEval, "tessellation work");

  const compute = availablePipelineReport();
  compute.runs[0].pipelineStatistics.counts.computeShaderInvocations = 1;
  expectInvalid(compute, "computeShaderInvocations must be 0");

  const overBound = availablePipelineReport();
  overBound.runs[0].pipelineStatistics.counts.fragmentShaderInvocations = 215297;
  expectInvalid(overBound, "modeled upper bound 215296");

  const underArea = availablePipelineReport();
  underArea.runs[0].pipelineStatistics.counts.fragmentShaderInvocations = 200703;
  expectInvalid(underArea, "below modeled item raster area 200704");

  const summaryTamper = availablePipelineReport();
  const tamperedSummary = sceneSummary(summaryTamper, "rect");
  tamperedSummary.counts.fragmentShaderInvocations = 200705;
  tamperedSummary.deltas.fragmentOverdraw = 1;
  tamperedSummary.deltas.fragmentUpperBoundMargin = 14591;
  expectInvalid(summaryTamper, "must match per-run observed counts");

  const runDrift = availablePipelineReport();
  runDrift.runs[7].pipelineStatistics.counts.fragmentShaderInvocations = 200705;
  expectInvalid(runDrift, "repeat identically across runs");
});

test("models, deltas, bounds, and query metadata fail closed", () => {
  const badModel = availablePipelineReport();
  sceneSummary(badModel, "rect").model.fragmentUpperBound = 215297;
  expectInvalid(badModel, "fragmentUpperBound must be 215296");

  const missingModel = availablePipelineReport();
  delete missingModel.runs[0].pipelineStatistics.model;
  expectInvalid(missingModel, "model must be an object");

  const extraModel = availablePipelineReport();
  extraModel.runs[0].pipelineStatistics.model.extra = 1;
  expectInvalid(extraModel, "unexpected field extra");

  const badDelta = availablePipelineReport();
  badDelta.runs[0].pipelineStatistics.deltas.fragmentOverdraw = 1;
  expectInvalid(badDelta, "fragmentOverdraw must be 0");

  const badMargin = availablePipelineReport();
  sceneSummary(badMargin, "rounded").deltas.fragmentUpperBoundMargin = 13499;
  expectInvalid(badMargin, "fragmentUpperBoundMargin must be 13500");

  const missingDeltas = availablePipelineReport();
  delete missingDeltas.runs[0].pipelineStatistics.deltas;
  expectInvalid(missingDeltas, "deltas is missing");

  const extraDelta = availablePipelineReport();
  extraDelta.runs[0].pipelineStatistics.deltas.extra = 0;
  expectInvalid(extraDelta, "unexpected field extra");

  const badMask = availablePipelineReport();
  badMask.pipelineStatistics.flagMask = 0x7fe;
  expectInvalid(badMask, "flagMask must be 2047");

  const badFlags = availablePipelineReport();
  badFlags.pipelineStatistics.flags.reverse();
  expectInvalid(badFlags, "flags must be exactly");

  const badQueryCount = availablePipelineReport();
  badQueryCount.pipelineStatistics.queryCountPerFrame = 2;
  expectInvalid(badQueryCount, "queryCountPerFrame must be 1");

  const badFormula = availablePipelineReport();
  badFormula.pipelineStatistics.allowanceFormula = "per item: 1";
  expectInvalid(badFormula, "allowanceFormula mismatch");

  const badQueryType = availablePipelineReport();
  badQueryType.pipelineStatistics.queryType = "VK_QUERY_TYPE_TIMESTAMP";
  expectInvalid(badQueryType, "queryType must be VK_QUERY_TYPE_PIPELINE_STATISTICS");

  const badBoundary = availablePipelineReport();
  badBoundary.pipelineStatistics.evidenceBoundary = "llvmpipe-vulkan-timestamp-query-not-hardware";
  expectInvalid(badBoundary, "evidenceBoundary must be");

  const badFeature = availablePipelineReport();
  badFeature.pipelineStatistics.feature = "pipelineStatisticsQuery";
  expectInvalid(badFeature, "feature must be");

  const badExtension = availablePipelineReport();
  badExtension.pipelineStatistics.extension = "VK_EXT_other";
  expectInvalid(badExtension, "extension must be");

  const badRunFlags = availablePipelineReport();
  badRunFlags.runs[0].pipelineStatistics.queryFlags = 0;
  expectInvalid(badRunFlags, "queryFlags must be 2047");

  const badSummaryFlags = availablePipelineReport();
  sceneSummary(badSummaryFlags, "rect").queryFlags = 0;
  expectInvalid(badSummaryFlags, "queryFlags must be 2047");

  const unavailableFlags = unavailablePipelineReport();
  unavailableFlags.runs[0].pipelineStatistics.queryFlags = 0x7ff;
  expectInvalid(unavailableFlags, "queryFlags must be 0");

  const topExtra = availablePipelineReport();
  topExtra.pipelineStatistics.fabricated = true;
  expectInvalid(topExtra, "unexpected field fabricated");
});

test("repeatability, protocol, and unavailable-record fields fail closed", () => {
  const sampleCount = availablePipelineReport();
  sampleCount.runs[0].pipelineStatistics.sampleCount = 6;
  expectInvalid(sampleCount, "sampleCount must match 7 samples");

  const sampleRepeat = availablePipelineReport();
  sampleRepeat.runs[0].pipelineStatistics.identicalAcrossSamples = false;
  expectInvalid(sampleRepeat, "identicalAcrossSamples must be true");

  const runRepeat = availablePipelineReport();
  sceneSummary(runRepeat, "rect").identicalAcrossRuns = false;
  expectInvalid(runRepeat, "identicalAcrossRuns must be true");

  const runCount = availablePipelineReport();
  sceneSummary(runCount, "rect").runCount = 1;
  expectInvalid(runCount, "runCount must be 2");

  const runIndex = availablePipelineReport();
  runIndex.runs[0].pipelineStatistics.runIndex = 2;
  expectInvalid(runIndex, "runIndex must equal runIndex 1");

  const runScene = availablePipelineReport();
  runScene.runs[0].pipelineStatistics.scene = "rounded";
  expectInvalid(runScene, "scene must equal run scene rect");

  const summaryScene = availablePipelineReport();
  sceneSummary(summaryScene, "rect").scene = "rounded";
  expectInvalid(summaryScene, "scene must be rect");

  const summaryOrder = availablePipelineReport();
  summaryOrder.pipelineStatistics.scenes.reverse();
  expectInvalid(summaryOrder, "scene must be rect");

  const missingCounts = availablePipelineReport();
  delete missingCounts.runs[0].pipelineStatistics.counts;
  expectInvalid(missingCounts, "counts is missing");

  const missingSummaryCounts = availablePipelineReport();
  delete sceneSummary(missingSummaryCounts, "rect").counts;
  expectInvalid(missingSummaryCounts, "counts is missing");

  const unavailableWithCounts = unavailablePipelineReport();
  unavailableWithCounts.runs[0].pipelineStatistics.counts = pipelineCounts("rect");
  expectInvalid(unavailableWithCounts, "counts must not be present");

  const unavailableWithModel = unavailablePipelineReport();
  sceneSummary(unavailableWithModel, "rect").model = pipelineModel("rect");
  expectInvalid(unavailableWithModel, "model must not be present");

  const unavailableWithDeltas = unavailablePipelineReport();
  sceneSummary(unavailableWithDeltas, "rect").deltas = {};
  expectInvalid(unavailableWithDeltas, "deltas must not be present");

  const unavailableWithFlag = unavailablePipelineReport();
  unavailableWithFlag.runs[0].pipelineStatistics.vertexShaderInvocations = 384;
  expectInvalid(unavailableWithFlag, "vertexShaderInvocations must not be present");
});
