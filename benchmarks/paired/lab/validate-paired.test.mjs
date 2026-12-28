import assert from "node:assert/strict";
import { test } from "node:test";
import { PairedValidationError, validatePairedReport } from "./validate-paired.mjs";
import { summarizeSamples } from "./paired-stats.mjs";

const SCENES = ["rect", "rounded", "gradient", "shadow", "text", "image", "clip", "transform", "layer"];

function scene(id, p95) {
  const samplesMs = Array.from({ length: 7 }, (_, i) => p95 - 3 + i);
  return {
    id,
    frameChecksum: `fnv1a32:${1000 + SCENES.indexOf(id)}`,
    unsupportedCommands: 0,
    correctnessGate: "passed",
    statistics: summarizeSamples(samplesMs),
  };
}

function side(id, name, version, commit, p95s, { status = "measured" } = {}) {
  return {
    status,
    identity: {
      id, name, version, commit,
      repository: `https://github.com/example/${id}`,
      toolchain: "test-toolchain",
      binarySha256: "a".repeat(64),
    },
    scenes: status === "measured" ? SCENES.map((s, i) => scene(s, p95s[i] ?? 10)) : [],
    presentMs: status === "measured" ? 2 : null,
    diagnostics: status === "measured" ? [] : [`${id} unavailable: test stage diagnostic`],
  };
}

function measuredReport() {
  const sun = side("moui-sun", "MoUI/Sun", "0.12.0", "239973f", SCENES.map(() => 10));
  const skia = side("skia", "Skia", "dev-6d73578a36", "6d73578a36", SCENES.map(() => 10));
  return {
    schemaVersion: 1,
    kind: "moui-sun-paired-perf-report",
    protocol: {
      id: "sun-vs-skia-512-interleaved", sceneWidth: 512, sceneHeight: 512, scaleFactor: 1,
      warmup: 1, samples: 7, iterations: 1, rounds: 1, interleaving: "alternating",
      clock: "monotonic", statistic: "median and p95 nearest-rank", gateRatioLimit: 1.1,
    },
    observedAt: "2026-12-27", timezone: "Asia/Shanghai",
    host: { os: "Linux", arch: "x86_64", cpu: "Test CPU", gpu: "none", powerMode: "balanced", kernel: "6.8" },
    sun, skia,
    gate: {
      status: "pass",
      perScene: SCENES.map(id => ({ id, sunP95Ms: 13, skiaP95Ms: 13, ratio: 1, status: "pass" })),
      present: { sunPresentMs: 2, skiaPresentMs: 2, ratio: 1 },
    },
    status: "measured", skipReason: null,
  };
}

function expectProblems(report, pattern) {
  assert.throws(
    () => validatePairedReport(report),
    error => error instanceof PairedValidationError && pattern.test(error.message),
  );
}

test("a fully measured paired report validates", () => {
  assert.equal(validatePairedReport(measuredReport()).status, "measured");
});

test("sample order is irrelevant: statistics are recomputed from raw samples", () => {
  const report = measuredReport();
  const reversed = [...report.sun.scenes[0].statistics.samplesMs].reverse();
  report.sun.scenes[0].statistics.samplesMs = reversed;
  assert.equal(validatePairedReport(report).status, "measured");
});

test("tampered p95, wrong scene set, and unsupported commands are rejected", () => {
  const tampered = measuredReport();
  tampered.sun.scenes[0].statistics.p95Ms += 1;
  expectProblems(tampered, /statistics: p95Ms/);

  const missing = measuredReport();
  missing.skia.scenes.pop();
  expectProblems(missing, /missing scene layer/);

  const unsupported = measuredReport();
  unsupported.sun.scenes[1].unsupportedCommands = 1;
  expectProblems(unsupported, /unsupportedCommands/);
});

test("gate status is recomputed from per-scene p95 ratios", () => {
  const report = measuredReport();
  report.gate.perScene[0] = { id: "rect", sunP95Ms: 12, skiaP95Ms: 10, ratio: 1.2, status: "pass" };
  expectProblems(report, /recomputed gate/);

  const failing = measuredReport();
  failing.gate.perScene[0] = { id: "rect", sunP95Ms: 12, skiaP95Ms: 10, ratio: 1.2, status: "fail" };
  failing.gate.status = "pass";
  expectProblems(failing, /gate\.status must be fail/);
});

test("skip is explicit and fail-closed when Skia is unavailable", () => {
  const report = measuredReport();
  report.skia = side("skia", "Skia", "dev-6d73578a36", "6d73578a36", [], { status: "unavailable" });
  report.status = "skip";
  report.skipReason = "SKIP: Skia prebuilt not found";
  report.gate = { status: "unmeasured", perScene: SCENES.map(id => ({ id, sunP95Ms: 13, skiaP95Ms: null, ratio: null, status: "unmeasured" })), present: { sunPresentMs: 2, skiaPresentMs: null, ratio: null } };
  assert.equal(validatePairedReport(report).status, "skip");

  const noReason = structuredClone(report);
  noReason.skipReason = null;
  expectProblems(noReason, /skipReason/);

  const bothMeasured = structuredClone(report);
  bothMeasured.skia = side("skia", "Skia", "dev-6d73578a36", "6d73578a36", SCENES.map(() => 10));
  expectProblems(bothMeasured, /at least one side unavailable/);
});

test("measured reports reject unknown host metadata and non-alternating claims", () => {
  const report = measuredReport();
  report.host.cpu = "unknown";
  expectProblems(report, /host\.cpu must not be unknown/);

  const proto = measuredReport();
  proto.protocol.interleaving = "sun-only";
  expectProblems(proto, /interleaving/);
});
