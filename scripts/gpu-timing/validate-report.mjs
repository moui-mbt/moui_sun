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
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
