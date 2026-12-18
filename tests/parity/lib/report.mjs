import { formatBaselineSummary } from "./baseline.mjs";
import { matrixMarkdown } from "./matrix.mjs";

const pct = value => `${value.toFixed(1)}%`;

export function aggregateSuites(suites) {
  const counts = {
    passed: 0,
    failed: 0,
    skipped: 0,
    tests: 0,
    testsPassed: 0,
    testsFailed: 0,
  };
  for (const suite of suites) {
    if (suite.status === "passed") counts.passed += 1;
    if (suite.status === "failed") counts.failed += 1;
    if (suite.status === "skipped") counts.skipped += 1;
    if (suite.testCounts) {
      counts.tests += suite.testCounts.total;
      counts.testsPassed += suite.testCounts.passed;
      counts.testsFailed += suite.testCounts.failed;
    }
  }
  return counts;
}

export function buildReport({
  matrix,
  validation,
  matrixSummary,
  host,
  suites,
  visual,
  matrixPath = "tests/parity/matrix.json",
  generatedAt = new Date().toISOString(),
}) {
  const suiteCounts = aggregateSuites(suites);
  const selected = suites.filter(suite => suite.selected);
  const failures = [];
  for (const error of validation.errors) failures.push(`matrix: ${error}`);
  for (const suite of suites) {
    if (suite.status === "failed") {
      failures.push(`suite ${suite.id}: ${suite.reason ?? "failed"}`);
    }
  }
  if (visual.status === "failed" || visual.status === "fail") {
    failures.push(`visual: threshold miss (avg ${visual.metrics?.avgPct}%, worst ${visual.metrics?.worstPct}%)`);
  }
  if (visual.status === "invalid") {
    for (const problem of visual.problems ?? ["visual gate is invalid"]) {
      failures.push(`visual: ${problem}`);
    }
  }

  let status = "incomplete";
  if (!validation.ok || suiteCounts.failed > 0 || ["fail", "invalid"].includes(visual.status)) {
    status = "fail";
  } else if (
    visual.status === "pass" &&
    selected.length > 0 &&
    selected.every(suite => suite.status === "passed")
  ) {
    status = "pass";
  }

  return {
    schemaVersion: 1,
    kind: "moui-sun-parity-report",
    generatedAt,
    status,
    host,
    matrix: {
      path: matrixPath,
      validation,
      summary: matrixSummary,
      platforms: matrix.platforms,
    },
    targets: matrix.targets,
    baseline: matrix.baseline,
    suites,
    suiteSummary: suiteCounts,
    visual,
    failures,
  };
}

const suiteStatus = suite => suite.status.toUpperCase().padEnd(5);
const duration = ms => `${(ms / 1000).toFixed(1)}s`;

export function formatReportSummary(report) {
  const lines = [];
  lines.push(`MoUI-Sun parity skeleton: ${report.status.toUpperCase()}`);
  lines.push(`host: ${report.host.platform ?? "unknown"}`);
  const summary = report.matrix.summary;
  lines.push(
    `matrix: ${summary.capabilities} capabilities x ${summary.platforms} platforms = ${summary.cells} cells | ` +
      `supported ${summary.statuses.supported}, partial ${summary.statuses.partial}, ` +
      `unknown ${summary.statuses.unknown}, missing ${summary.statuses.missing}, ` +
      `not-applicable ${summary.statuses["not-applicable"]}`,
  );
  for (const platform of report.matrix.platforms ?? []) {
    const counts = summary.byPlatform[platform.id];
    lines.push(
      `  ${platform.label.padEnd(10)} route=${platform.routeStatus.padEnd(9)} ` +
        `supported ${counts.supported}, partial ${counts.partial}, unknown ${counts.unknown}, missing ${counts.missing}`,
    );
  }
  if (report.suites.length > 0) {
    lines.push("suites:");
    for (const suite of report.suites) {
      const tests = suite.testCounts
        ? ` ${suite.testCounts.passed}/${suite.testCounts.total} tests`
        : "";
      const reason = suite.reason ? ` (${suite.reason})` : "";
      lines.push(
        `  ${suiteStatus(suite)} ${suite.id}${tests} ${duration(suite.durationMs)}${reason}`,
      );
    }
  }
  lines.push(formatBaselineSummary(report.visual).replace(/^visual baseline:/, "visual:"));
  lines.push(
    `targets: avg <= ${report.targets.maxAvgPct}%, worst <= ${report.targets.maxWorstPct}%`,
  );
  if (report.baseline) {
    lines.push(
      `recorded baseline: avg ${report.baseline.avgPct}%, worst ${report.baseline.worstPct}% (${report.baseline.worstCell})`,
    );
  }
  if (report.failures.length > 0) {
    lines.push("failures:");
    for (const failure of report.failures) lines.push(`  - ${failure}`);
  } else {
    lines.push("failures: none");
  }
  return lines.join("\n");
}

export function reportMarkdown(report, matrix) {
  const summary = report.matrix.summary;
  const lines = [];
  lines.push(`# MoUI-Sun parity skeleton report`);
  lines.push("");
  lines.push(`Status: **${report.status}**`);
  lines.push("");
  lines.push(`Generated: ${report.generatedAt}`);
  lines.push("");
  lines.push(`Host: ${report.host.platform ?? "unknown"}`);
  lines.push("");
  lines.push("## Matrix coverage");
  lines.push("");
  lines.push(
    `${summary.capabilities} capabilities x ${summary.platforms} platforms = ${summary.cells} cells. ` +
      `Supported ${summary.statuses.supported} (${pct(summary.supportedPct)}), ` +
      `partial ${summary.statuses.partial}, unknown ${summary.statuses.unknown}, ` +
      `missing ${summary.statuses.missing}, not-applicable ${summary.statuses["not-applicable"]}.`,
  );
  lines.push("");
  lines.push("| Platform | Route status | Supported | Partial | Unknown | Missing |");
  lines.push("|---|---|---:|---:|---:|---:|");
  for (const platform of matrix.platforms) {
    const counts = summary.byPlatform[platform.id];
    lines.push(
      `| ${platform.label} | ${platform.routeStatus} | ${counts.supported} | ${counts.partial} | ${counts.unknown} | ${counts.missing} |`,
    );
  }
  lines.push("");
  lines.push(matrixMarkdown(matrix));
  lines.push("");
  lines.push("## Automation");
  lines.push("");
  lines.push("| Suite | Status | Tests | Time | Detail |");
  lines.push("|---|---|---|---:|---|");
  for (const suite of report.suites) {
    const tests = suite.testCounts ? `${suite.testCounts.passed}/${suite.testCounts.total}` : "-";
    lines.push(
      `| ${suite.id} | ${suite.status} | ${tests} | ${duration(suite.durationMs)} | ${suite.reason ?? suite.purpose ?? ""} |`,
    );
  }
  lines.push("");
  lines.push("## Visual baseline");
  lines.push("");
  lines.push("```");
  lines.push(formatBaselineSummary(report.visual));
  lines.push("```");
  lines.push("");
  lines.push("## Failures");
  lines.push("");
  if (report.failures.length === 0) {
    lines.push("None.");
  } else {
    for (const failure of report.failures) lines.push(`- ${failure}`);
  }
  lines.push("");
  return `${lines.join("\n")}\n`;
}
