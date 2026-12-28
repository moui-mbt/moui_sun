import assert from "node:assert/strict";
import test from "node:test";
import {
  readCapabilityCatalog,
  readMatrix,
  summarizeMatrix,
  validateMatrix,
} from "./lib/matrix.mjs";
import { aggregateSuites, buildReport, formatReportSummary, reportMarkdown } from "./lib/report.mjs";
import { parseMoonTestCounts } from "./lib/runner.mjs";

const matrix = readMatrix();
const catalog = readCapabilityCatalog();
const validation = validateMatrix(matrix, catalog);
const matrixSummary = summarizeMatrix(matrix);

const suite = (id, status, extra = {}) => ({
  id,
  status,
  selected: true,
  durationMs: 1000,
  reason: null,
  testCounts: status === "passed" ? { total: 2, passed: 2, failed: 0 } : null,
  ...extra,
});

const passingVisual = {
  status: "pass",
  metrics: { cells: 60, avgPct: 1.178, worstPct: 2.6669, worstCell: "text_field/light/pressed" },
  targetGaps: { avgPct: 1.822, worstPct: 7.3331 },
  problems: [],
  targets: { maxAvgPct: 3, maxWorstPct: 10 },
};

const makeReport = ({ suites, visual = passingVisual, matrixValidation = validation }) =>
  buildReport({
    matrix,
    validation: matrixValidation,
    matrixSummary,
    host: { platform: "linux", node: "v26" },
    suites,
    visual,
  });

test("suite aggregation sums test counts without treating skips as passes", () => {
  const counts = aggregateSuites([
    suite("a", "passed"),
    suite("b", "skipped", { selected: false, testCounts: null }),
    suite("c", "failed", { testCounts: { total: 3, passed: 2, failed: 1 } }),
  ]);
  assert.deepEqual(counts, {
    passed: 1,
    failed: 1,
    skipped: 1,
    tests: 5,
    testsPassed: 4,
    testsFailed: 1,
  });
});

test("a passing visual plus passing selected suites is the only pass path", () => {
  const report = makeReport({ suites: [suite("a", "passed")] });
  assert.equal(report.status, "pass");
  assert.deepEqual(report.failures, []);
});

test("a skipped suite keeps the overall status incomplete, not pass", () => {
  const report = makeReport({ suites: [suite("a", "skipped")] });
  assert.equal(report.status, "incomplete");
  assert.equal(report.failures.length, 0);
  assert.match(formatReportSummary(report), /INCOMPLETE/);
});

test("a missing visual check keeps passing tests incomplete, not pass", () => {
  const report = makeReport({
    suites: [suite("a", "passed")],
    visual: {
      status: "skipped",
      reason: "missing-paired-pixel-goldens",
      metrics: null,
      targetGaps: null,
      problems: [],
      targets: { maxAvgPct: 3, maxWorstPct: 10 },
    },
  });
  assert.equal(report.status, "incomplete");
  assert.match(formatReportSummary(report), /visual: SKIPPED/);
});

test("a suite failure or invalid matrix fails the report", () => {
  const suiteFailure = makeReport({
    suites: [suite("a", "failed", { reason: "exit code 1" })],
  });
  assert.equal(suiteFailure.status, "fail");
  assert.ok(suiteFailure.failures.some(failure => failure.includes("suite a")));

  const matrixFailure = makeReport({
    suites: [suite("a", "passed")],
    matrixValidation: { ok: false, errors: ["bad row"] },
  });
  assert.equal(matrixFailure.status, "fail");
  assert.ok(matrixFailure.failures.some(failure => failure.includes("matrix: bad row")));
});

test("a visual threshold miss fails the report", () => {
  const report = makeReport({
    suites: [suite("a", "passed")],
    visual: {
      status: "fail",
      metrics: { cells: 60, avgPct: 4.2, worstPct: 12, worstCell: "button/light/hover" },
      targetGaps: { avgPct: -1.2, worstPct: -2 },
      problems: [],
    },
  });
  assert.equal(report.status, "fail");
  assert.ok(report.failures.some(failure => failure.includes("visual: threshold miss")));
});

test("MoonBit test totals are summed from multiple package lines", () => {
  const text = [
    "Total tests: 1, passed: 1, failed: 0.",
    "Total tests: 4, passed: 3, failed: 1.",
  ].join("\n");
  assert.deepEqual(parseMoonTestCounts(text), { total: 5, passed: 4, failed: 1 });
  assert.equal(parseMoonTestCounts("no totals"), null);
});

test("the markdown report carries the matrix table and suite status", () => {
  const report = makeReport({ suites: [suite("sun-golden", "passed")] });
  const markdown = reportMarkdown(report, matrix);
  assert.match(markdown, /17 capabilities x 6 platforms = 102 cells/);
  assert.match(markdown, /\| Rect \| supported \|/);
  assert.match(markdown, /\| sun-golden \| passed \| 2\/2 \|/);
});
