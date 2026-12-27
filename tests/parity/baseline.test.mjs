import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  evaluateBaseline,
  formatBaselineSummary,
  missingPairedArtifacts,
  readCheckedInGoldens,
  summarizeGateReport,
} from "./lib/baseline.mjs";
import { readMatrix } from "./lib/matrix.mjs";

const targets = { maxAvgPct: 3, maxWorstPct: 10 };
const baseline = readMatrix().baseline;

test("checked-in goldens are recognized as digest-only, not visual percentages", () => {
  const goldens = readCheckedInGoldens();
  assert.equal(goldens.kind, "digest-only");
  assert.equal(goldens.scenes, 4);
  assert.match(goldens.note, /cannot be converted into avg\/worst/);
});

test("gate reports are aggregated into avg/worst and target gaps", () => {
  const result = summarizeGateReport(
    {
      status: "pass",
      cells: 60,
      avgPct: 2.5,
      worstPct: 9.5,
      worstCell: "text_field/light/default",
      problems: [],
    },
    { targets, baseline },
  );
  assert.equal(result.status, "pass");
  assert.deepEqual(result.metrics, {
    cells: 60,
    avgPct: 2.5,
    worstPct: 9.5,
    worstCell: "text_field/light/default",
  });
  assert.deepEqual(result.targetGaps, { avgPct: 0.5, worstPct: 0.5 });
  assert.deepEqual(result.baselineDelta, { avgPct: -1.322, worstPct: -6.8331 });

  const miss = summarizeGateReport(
    {
      status: "fail",
      cells: 60,
      avgPct: 4.2,
      worstPct: 12,
      worstCell: "button/light/hover",
      problems: [],
    },
    { targets, baseline },
  );
  assert.equal(miss.status, "fail");
  assert.deepEqual(miss.targetGaps, { avgPct: -1.2, worstPct: -2 });
});

test("invalid gate reports do not produce fabricated metrics", () => {
  const result = summarizeGateReport(
    { status: "invalid", cells: 0, problems: ["missing cell"] },
    { targets, baseline },
  );
  assert.equal(result.status, "invalid");
  assert.equal(result.metrics, null);
  assert.equal(result.targetGaps, null);
  assert.deepEqual(result.problems, ["missing cell"]);
});

test("missing paired artifacts produce an explicit skip without spawning the gate", () => {
  const root = mkdtempSync(join(tmpdir(), "moui-parity-baseline-test-"));
  try {
    const result = evaluateBaseline({
      root,
      sunDir: "artifacts/vm-sun",
      referenceDir: "artifacts/vm-skia",
      targets,
      baseline,
      goldens: readCheckedInGoldens(),
      spawn: () => {
        throw new Error("gate must not run without artifacts");
      },
    });
    assert.equal(result.status, "skipped");
    assert.equal(result.reason, "missing-paired-pixel-goldens");
    assert.equal(result.metrics, null);
    assert.deepEqual(missingPairedArtifacts(root, "artifacts/vm-sun", "artifacts/vm-skia"), [
      { name: "sunReport", path: join(root, "artifacts/vm-sun/report.json") },
      { name: "referenceReport", path: join(root, "artifacts/vm-skia/report.json") },
    ]);
    const summary = formatBaselineSummary(result);
    assert.match(summary, /SKIPPED \(not verified\)/);
    assert.match(summary, /no percentages were inferred/);
    assert.match(summary, /last recorded baseline: avg 1\.178%/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("existing paired artifacts are measured through the visual parity gate", () => {
  const root = mkdtempSync(join(tmpdir(), "moui-parity-baseline-measured-"));
  try {
    for (const dir of ["artifacts/vm-sun", "artifacts/vm-skia"]) {
      const path = join(root, dir);
      mkdirSync(path, { recursive: true });
      writeFileSync(
        join(path, "report.json"),
        JSON.stringify({ schemaVersion: 1, controls: ["button"], states: ["default"], entries: [] }),
      );
    }
    const fakeGate = (_command, args) => {
      const reportIndex = args.indexOf("--report");
      writeFileSync(
        args[reportIndex + 1],
        JSON.stringify({
          status: "pass",
          cells: 60,
          avgPct: baseline.avgPct,
          worstPct: baseline.worstPct,
          worstCell: baseline.worstCell,
          problems: [],
          rows: [],
        }),
      );
      return { status: 0, stdout: "visual parity: PASS", stderr: "" };
    };
    const result = evaluateBaseline({
      root,
      sunDir: "artifacts/vm-sun",
      referenceDir: "artifacts/vm-skia",
      targets,
      baseline,
      goldens: readCheckedInGoldens(),
      spawn: fakeGate,
    });
    assert.equal(result.status, "pass");
    assert.deepEqual(result.metrics, {
      cells: 60,
      avgPct: 1.178,
      worstPct: 2.6669,
      worstCell: "text_field/light/pressed",
    });
    assert.deepEqual(result.targetGaps, { avgPct: 1.822, worstPct: 7.3331 });
    assert.deepEqual(result.baselineDelta, { avgPct: 0, worstPct: 0 });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
