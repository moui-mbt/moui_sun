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
