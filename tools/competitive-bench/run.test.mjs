import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  EXPECTED_SCENES,
  buildCompetitiveReport,
  loadCompetitorReport,
  main,
  renderMarkdown,
  validateCompetitorReport,
  validateSunReport,
} from "./run.mjs";

function makeSunScene(id, index) {
  const median = 10 + index;
  return {
    id,
    description: `synthetic ${id}`,
    size: { width: 512, height: 512 },
    iterations: 1,
    sample_count: 7,
    frame_checksum: `fnv1a32:${100 + index}`,
    unsupported_commands: 0,
    statistics: {
      median_ms: median,
      p95_ms: median + 1,
      min_ms: median - 1,
      max_ms: median + 2,
      mean_ms: median,
      elapsed_ms: median * 7,
      iterations_per_second: 1000 / median,
      samples_ms: Array.from({ length: 7 }, (_, sample) => median + sample * 0.1),
    },
  };
}

function makeSunReport() {
  return {
    schema_version: 1,
    kind: "moui-sun-cpu-bench",
    git_sha: "synthetic-sun-sha",
    host_os: "linux",
    host_arch: "x86_64",
    methodology: {
      scene_width: 512,
      scene_height: 512,
      scale_factor: 1,
      warmup_iterations: 2,
      measured_samples: 7,
      iterations_per_sample: 1,
      clock: "synthetic clock",
      statistic: "synthetic statistic",
    },
    scenes: EXPECTED_SCENES.map(makeSunScene),
  };
}

function makeCompetitorScene(id, index) {
  const median = 20 + index;
  return {
    id,
    size: { width: 512, height: 512 },
    iterations: 1,
    sampleCount: 7,
    checksum: `fnv1a32:${200 + index}`,
    unsupportedCommands: 0,
    correctness: {
      gate: "passed",
      reference: "synthetic correctness reference",
    },
    statistics: {
      medianMs: median,
      p95Ms: median + 1,
      minMs: median - 1,
      maxMs: median + 2,
      samplesMs: Array.from({ length: 7 }, (_, sample) => median + sample * 0.1),
    },
  };
}

function makeCompetitorReport() {
  return {
    schemaVersion: 1,
    kind: "moui-sun-competitive-bench-report",
    observedAt: "2026-12-19",
    timezone: "Asia/Shanghai",
    framework: {
      id: "mygo",
      name: "MyGo",
      version: "synthetic-version",
      commit: "synthetic-commit",
    },
    hardware: {
      os: "linux",
      arch: "x86_64",
      cpu: "Test CPU",
      gpu: "none",
      powerMode: "balanced",
    },
    methodology: {
      sceneWidth: 512,
      sceneHeight: 512,
      scaleFactor: 1,
      warmup: 2,
      samples: 7,
      iterations: 1,
      buildMode: "release",
      clock: "synthetic clock",
      statistic: "synthetic statistic",
    },
    scenes: EXPECTED_SCENES.map(makeCompetitorScene),
  };
}

test("the synthetic Sun and competitor reports satisfy the adapter schemas", () => {
  assert.doesNotThrow(() => validateSunReport(makeSunReport()));
  assert.doesNotThrow(() => validateCompetitorReport(makeCompetitorReport()));
});

test("no competitor report emits nine unknown scenes for each named framework", () => {
  const report = buildCompetitiveReport({ sunReport: makeSunReport() });
  assert.equal(report.summary.paired, 0);
  assert.equal(report.summary.rejected, 0);
  assert.equal(report.summary.unknown, 4);
  assert.equal(report.comparisons.length, 4);
  assert.deepEqual(
    report.comparisons.map(comparison => comparison.framework.name),
    ["MyGo", "NSGo", "CPUI", "GPUI"],
  );
  for (const comparison of report.comparisons) {
    assert.equal(comparison.status, "unknown");
    assert.equal(comparison.scenes.length, 9);
    assert.deepEqual(
      comparison.scenes.map(scene => scene.id),
      EXPECTED_SCENES,
    );
    for (const scene of comparison.scenes) {
      assert.equal(scene.status, "unknown");
      assert.equal(scene.competitor, null);
      assert.equal(scene.ratio, null);
    }
  }
  assert.ok(renderMarkdown(report).includes("No competitor report was supplied"));
});

test("a correctly paired competitor report produces raw values and ratios only", () => {
  const report = buildCompetitiveReport({
    sunReport: makeSunReport(),
    competitorReports: [makeCompetitorReport()],
    sunHost: { cpu: "Test CPU", gpu: "none", powerMode: "balanced" },
    buildMode: "release",
  });
  assert.equal(report.summary.paired, 1);
  assert.equal(report.summary.rejected, 0);
  assert.equal(report.summary.unknown, 3);
  const comparison = report.comparisons.find(entry => entry.framework.id === "mygo");
  assert.equal(comparison.status, "paired");
  assert.equal(comparison.scenes.length, 9);
  assert.deepEqual(comparison.scenes.map(scene => scene.id), EXPECTED_SCENES);
  assert.equal(comparison.scenes[0].status, "paired");
  assert.equal(comparison.scenes[0].ratio.competitorOverSun, 2);
  assert.equal(comparison.scenes[0].ratio.sunOverCompetitor, 0.5);
  assert.match(comparison.interpretation, /does not establish superiority/);
  const markdown = renderMarkdown(report);
  assert.ok(markdown.includes("| `rect` | 10.000 | 20.000 | 2.000x |"));
});

test("mismatched hardware rejects pairing and computes no ratios", () => {
  const competitor = makeCompetitorReport();
  competitor.hardware.cpu = "Different CPU";
  const report = buildCompetitiveReport({
    sunReport: makeSunReport(),
    competitorReports: [competitor],
    sunHost: { cpu: "Test CPU", gpu: "none", powerMode: "balanced" },
  });
  const comparison = report.comparisons.find(entry => entry.framework.id === "mygo");
  assert.equal(report.summary.rejected, 1);
  assert.equal(comparison.status, "rejected");
  assert.ok(
    comparison.gates.some(
      gate => gate.name === "hardware" && gate.status === "failed",
    ),
  );
  assert.ok(comparison.scenes.every(scene => scene.status === "unpaired"));
  assert.ok(comparison.scenes.every(scene => scene.ratio === null));
});

test("unknown Sun host metadata prevents a hardware pairing", () => {
  const report = buildCompetitiveReport({
    sunReport: makeSunReport(),
    competitorReports: [makeCompetitorReport()],
  });
  const comparison = report.comparisons.find(entry => entry.framework.id === "mygo");
  assert.equal(comparison.status, "rejected");
  assert.ok(
    comparison.gates.some(
      gate => gate.name === "hardware" && /cpu metadata is unknown/i.test(gate.detail),
    ),
  );
});

test("mismatched scene size or failed correctness rejects pairing", () => {
  const wrongSurface = makeCompetitorReport();
  wrongSurface.methodology.sceneWidth = 1024;
  wrongSurface.methodology.sceneHeight = 1024;
  for (const scene of wrongSurface.scenes) {
    scene.size.width = 1024;
    scene.size.height = 1024;
  }
  const surfaceReport = buildCompetitiveReport({
    sunReport: makeSunReport(),
    competitorReports: [wrongSurface],
    sunHost: { cpu: "Test CPU", gpu: "none", powerMode: "balanced" },
  });
  const surfaceComparison = surfaceReport.comparisons.find(
    entry => entry.framework.id === "mygo",
  );
  assert.equal(surfaceComparison.status, "rejected");
  assert.ok(
    surfaceComparison.gates.some(
      gate => gate.name === "surface" && gate.status === "failed",
    ),
  );
  assert.ok(surfaceComparison.scenes.every(scene => scene.ratio === null));

  const failedCorrectness = makeCompetitorReport();
  failedCorrectness.scenes[0].correctness.gate = "failed";
  const correctnessReport = buildCompetitiveReport({
    sunReport: makeSunReport(),
    competitorReports: [failedCorrectness],
    sunHost: { cpu: "Test CPU", gpu: "none", powerMode: "balanced" },
  });
  const correctnessComparison = correctnessReport.comparisons.find(
    entry => entry.framework.id === "mygo",
  );
  assert.equal(correctnessComparison.status, "rejected");
  assert.ok(
    correctnessComparison.gates.some(
      gate => gate.name === "correctness" && gate.status === "failed",
    ),
  );
  assert.ok(correctnessComparison.scenes.every(scene => scene.ratio === null));
});

test("parse failures and invalid adapter schemas are rejected", () => {
  const root = mkdtempSync(join(tmpdir(), "moui-sun-competitor-"));
  try {
    const malformed = join(root, "malformed.json");
    writeFileSync(malformed, "{");
    assert.throws(
      () => loadCompetitorReport(malformed),
      /cannot read or parse/,
    );

    const invalid = join(root, "invalid.json");
    writeFileSync(invalid, JSON.stringify({ ...makeCompetitorReport(), schemaVersion: 2 }));
    assert.throws(
      () => loadCompetitorReport(invalid),
      /schemaVersion must be 1/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the CLI accepts explicit Sun and competitor reports", () => {
  const root = mkdtempSync(join(tmpdir(), "moui-sun-cli-"));
  try {
    const sunPath = join(root, "sun.json");
    const competitorPath = join(root, "competitor.json");
    const outPath = join(root, "report.json");
    writeFileSync(sunPath, JSON.stringify(makeSunReport()));
    writeFileSync(competitorPath, JSON.stringify(makeCompetitorReport()));
    const status = main([
      "--sun-report",
      sunPath,
      "--competitor-report",
      competitorPath,
      "--host-cpu",
      "Test CPU",
      "--host-gpu",
      "none",
      "--power-mode",
      "balanced",
      "--out",
      outPath,
    ]);
    assert.equal(status, 0);
    const report = JSON.parse(readFileSync(outPath, "utf8"));
    assert.equal(report.summary.paired, 1);
    assert.equal(report.comparisons.find(entry => entry.framework.id === "mygo").status, "paired");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
