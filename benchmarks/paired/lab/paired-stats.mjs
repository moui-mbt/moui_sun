// Shared statistics for the paired Sun/Skia benchmark protocol.
//
// The definitions intentionally mirror tests/cpu_bench/main.mbt:
// median of the sorted per-iteration samples, p95 by the nearest-rank
// rule (ceil(0.95 * n), 1-based), and mean/min/max over the same samples.
// frameMs is the render-to-presentable-frame time only; presentMs is the
// separate submit-to-present interval and is never folded into frameMs.

export const PAIRING_GATE_RATIO = 1.1;

export function sortedCopy(values) {
  return [...values].sort((a, b) => a - b);
}

export function medianOf(values) {
  if (values.length === 0) throw new Error("medianOf requires at least one sample");
  const sorted = sortedCopy(values);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function percentileNearestRank(values, percentile) {
  if (values.length === 0) throw new Error("percentileNearestRank requires at least one sample");
  if (!(percentile > 0 && percentile <= 1)) throw new Error("percentile must be in (0, 1]");
  const sorted = sortedCopy(values);
  const rank = Math.ceil(percentile * sorted.length);
  const index = Math.min(Math.max(rank, 1), sorted.length) - 1;
  return sorted[index];
}

export function summarizeSamples(samplesMs, { minSamples = 5 } = {}) {
  if (!Array.isArray(samplesMs) || samplesMs.length < minSamples) {
    throw new Error(`at least ${minSamples} samples are required`);
  }
  for (const value of samplesMs) {
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
      throw new Error("every sample must be a finite positive number");
    }
  }
  const sorted = sortedCopy(samplesMs);
  const median = medianOf(sorted);
  const p95 = percentileNearestRank(sorted, 0.95);
  const mean = sorted.reduce((sum, value) => sum + value, 0) / sorted.length;
  return {
    sampleCount: samplesMs.length,
    medianMs: median,
    p95Ms: p95,
    minMs: sorted[0],
    maxMs: sorted[sorted.length - 1],
    meanMs: mean,
    samplesMs: [...samplesMs],
  };
}

// Recompute statistics from raw samples and compare against a reported
// summary. Returns a list of mismatch descriptions (empty when consistent).
export function checkStatisticsConsistency(summary, { tolerance = 1e-9, minSamples = 5 } = {}) {
  const problems = [];
  if (!summary || typeof summary !== "object") return ["statistics summary is missing"];
  if (!Array.isArray(summary.samplesMs)) {
    problems.push("samplesMs must be an array");
    return problems;
  }
  if (summary.sampleCount !== undefined && summary.sampleCount !== summary.samplesMs.length) {
    problems.push(`sampleCount ${summary.sampleCount} != samplesMs length ${summary.samplesMs.length}`);
  }
  let expected;
  try {
    expected = summarizeSamples(summary.samplesMs, { minSamples });
  } catch (error) {
    problems.push(error.message);
    return problems;
  }
  for (const field of ["medianMs", "p95Ms", "minMs", "maxMs", "meanMs"]) {
    if (typeof summary[field] !== "number" || !Number.isFinite(summary[field])) {
      problems.push(`${field} must be a finite number`);
    } else if (Math.abs(summary[field] - expected[field]) > tolerance) {
      problems.push(`${field} reported ${summary[field]} but recomputed ${expected[field]}`);
    }
  }
  return problems;
}

// ADR 0084 performance gate: Sun frameMs p95 must be <= 1.1x Skia frameMs
// p95 on like hosts/scenarios. Returns null when either side is missing or
// non-positive; the caller must then report the gate as unmeasured, never pass.
export function gateRatio(sunP95, skiaP95) {
  if (
    typeof sunP95 !== "number" || typeof skiaP95 !== "number" ||
    !Number.isFinite(sunP95) || !Number.isFinite(skiaP95) ||
    sunP95 <= 0 || skiaP95 <= 0
  ) {
    return null;
  }
  return sunP95 / skiaP95;
}

export function evaluateGate(sunP95, skiaP95) {
  const ratio = gateRatio(sunP95, skiaP95);
  if (ratio === null) return { status: "unmeasured", ratio: null, limit: PAIRING_GATE_RATIO };
  return { status: ratio <= PAIRING_GATE_RATIO ? "pass" : "fail", ratio, limit: PAIRING_GATE_RATIO };
}

// presentMs is evidence only: a hidden present regression blocks
// qualification separately from the frameMs gate (ADR 0084). When both
// sides report presentMs, surface the ratio; never fold it into frameMs.
export function presentEvidence(sunPresent, skiaPresent) {
  const ratio = gateRatio(sunPresent, skiaPresent);
  return { sunPresentMs: sunPresent ?? null, skiaPresentMs: skiaPresent ?? null, ratio };
}
