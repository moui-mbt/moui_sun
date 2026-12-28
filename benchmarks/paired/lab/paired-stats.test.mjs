import assert from "node:assert/strict";
import { test } from "node:test";
import {
  checkStatisticsConsistency,
  evaluateGate,
  gateRatio,
  medianOf,
  percentileNearestRank,
  presentEvidence,
  summarizeSamples,
} from "./paired-stats.mjs";

test("median matches the Sun bench definition for odd and even counts", () => {
  assert.equal(medianOf([3, 1, 2]), 2);
  assert.equal(medianOf([4, 1, 3, 2]), 2.5);
});

test("p95 uses nearest rank like cpu_bench_percentile_nearest_rank", () => {
  // ceil(0.95*7)=7 -> max; ceil(0.95*5)=5 -> max; ceil(0.95*20)=19.
  assert.equal(percentileNearestRank([1, 2, 3, 4, 5, 6, 7], 0.95), 7);
  assert.equal(percentileNearestRank([1, 2, 3, 4, 5], 0.95), 5);
  assert.equal(percentileNearestRank(Array.from({ length: 20 }, (_, i) => i + 1), 0.95), 19);
  assert.throws(() => percentileNearestRank([], 0.95), /at least one/);
});

test("summarizeSamples rejects too few or non-positive samples", () => {
  assert.throws(() => summarizeSamples([1, 2, 3, 4]), /at least 5/);
  assert.throws(() => summarizeSamples([1, 2, 3, 4, -1]), /finite positive/);
  assert.throws(() => summarizeSamples([1, 2, 3, 4, NaN]), /finite positive/);
  const summary = summarizeSamples([10, 20, 30, 40, 50, 60, 70]);
  assert.equal(summary.medianMs, 40);
  assert.equal(summary.p95Ms, 70);
  assert.equal(summary.minMs, 10);
  assert.equal(summary.maxMs, 70);
  assert.equal(summary.sampleCount, 7);
});

test("checkStatisticsConsistency catches tampered summaries", () => {
  const good = summarizeSamples([10, 20, 30, 40, 50, 60, 70]);
  assert.deepEqual(checkStatisticsConsistency(good), []);
  assert.ok(checkStatisticsConsistency({ ...good, medianMs: 41 }).some(p => p.includes("medianMs")));
  assert.ok(checkStatisticsConsistency({ ...good, p95Ms: 69 }).some(p => p.includes("p95Ms")));
  assert.ok(checkStatisticsConsistency({ ...good, sampleCount: 8 }).some(p => p.includes("sampleCount")));
  assert.ok(checkStatisticsConsistency({ ...good, samplesMs: [10, 20] }).length > 0);
});

test("gate is pass at exactly 1.1x, fail above, unmeasured when missing", () => {
  assert.equal(gateRatio(11, 10), 1.1);
  assert.equal(evaluateGate(11, 10).status, "pass");
  assert.equal(evaluateGate(11.01, 10).status, "fail");
  assert.equal(evaluateGate(9, 10).status, "pass");
  assert.deepEqual(evaluateGate(null, 10), { status: "unmeasured", ratio: null, limit: 1.1 });
  assert.deepEqual(evaluateGate(10, undefined), { status: "unmeasured", ratio: null, limit: 1.1 });
  assert.equal(gateRatio(0, 10), null);
});

test("presentEvidence keeps presentMs separate from frameMs", () => {
  assert.deepEqual(presentEvidence(2.5, 2.0), { sunPresentMs: 2.5, skiaPresentMs: 2.0, ratio: 1.25 });
  assert.deepEqual(presentEvidence(undefined, 2.0), { sunPresentMs: null, skiaPresentMs: 2.0, ratio: null });
});
