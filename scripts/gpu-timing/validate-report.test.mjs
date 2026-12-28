import assert from "node:assert/strict";
import test from "node:test";
import { validateTimingReport, medianOf, p95Of } from "./validate-report.mjs";

function validReport() {
  const identity = {
    deviceName: "llvmpipe (LLVM 20.1.2, 256 bits)",
    driverVersion: "104865800",
    apiVersion: "1.4.318",
    deviceType: "cpu",
    timestampPeriod: 1,
    timestampValidBits: 64,
  };
  const makeRun = (runIndex, base) => ({
    runIndex,
    scene: "rect",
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
  return {
    schemaVersion: 1,
    kind: "moui-sun-gpu-timing",
    backend: "vulkan",
    evidenceBoundary: "llvmpipe-vulkan-timestamp-query-not-hardware",
    scenes: ["rect"],
    warmup: 1,
    iterations: 1,
    pairedRatio: null,
    superiorityClaim: false,
    identity,
    runs: [makeRun(1, 2000000), makeRun(2, 2100000)],
  };
}

test("valid report passes and recomputes statistics from raw samples", () => {
  const result = validateTimingReport(validReport());
  assert.equal(result.ok, true, result.errors.join("; "));
  assert.equal(result.summary.runs, 2);
  assert.equal(result.summary.pooledSampleCount, 14);
  assert.equal(result.summary.runMediansNs[0], 2003000);
  assert.equal(result.summary.runMediansNs[1], 2103000);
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
  oneRun.runs.pop();
  assert.equal(validateTimingReport(oneRun).ok, false);
  const warmup = validReport();
  warmup.warmup = 0;
  assert.equal(validateTimingReport(warmup).ok, false);
  const iterations = validReport();
  iterations.iterations = 2;
  assert.equal(validateTimingReport(iterations).ok, false);
});

test("extra scenes fail in slice 1", () => {
  const report = validReport();
  report.scenes = ["rect", "rounded"];
  assert.equal(validateTimingReport(report).ok, false);
});
