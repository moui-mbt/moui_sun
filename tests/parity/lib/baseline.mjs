import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { repoRoot } from "./matrix.mjs";

const numberOrNull = value => (Number.isFinite(value) ? Number(value.toFixed(4)) : null);

export function readCheckedInGoldens(root = repoRoot) {
  const path = join(root, "tests/golden/baselines.mbt");
  if (!existsSync(path)) {
    return {
      kind: "missing",
      path: "tests/golden/baselines.mbt",
      scenes: 0,
      note: "No checked-in golden hash baseline file was found.",
    };
  }
  const text = readFileSync(path, "utf8");
  const scenes = [...text.matchAll(/golden_baseline_[A-Za-z0-9_]+\s*:/g)].length;
  return {
    kind: "digest-only",
    path: "tests/golden/baselines.mbt",
    scenes,
    note: "FNV-1a RGBA hashes prove deterministic output but cannot be converted into avg/worst pixel differences.",
  };
}

export function pairedArtifactPaths(root, sunDir, referenceDir) {
  return {
    sunReport: resolve(root, sunDir, "report.json"),
    referenceReport: resolve(root, referenceDir, "report.json"),
  };
}

export function missingPairedArtifacts(root, sunDir, referenceDir) {
  const paths = pairedArtifactPaths(root, sunDir, referenceDir);
  return Object.entries(paths)
    .filter(([, path]) => !existsSync(path))
    .map(([name, path]) => ({ name, path }));
}

export function summarizeGateReport(report, { targets, baseline }) {
  if (!report || report.status === "invalid") {
    return {
      status: "invalid",
      metrics: null,
      targetGaps: null,
      baselineDelta: null,
      problems: report?.problems ?? ["The visual parity gate did not produce a valid measurement."],
    };
  }
  const cells = Number(report.cells ?? report.rows?.length ?? 0);
  const avgPct = Number(report.avgPct);
  const worstPct = Number(report.worstPct);
  if (!Number.isFinite(avgPct) || !Number.isFinite(worstPct) || cells === 0) {
    return {
      status: "invalid",
      metrics: null,
      targetGaps: null,
      baselineDelta: null,
      problems: ["The gate report has no usable cell averages."],
    };
  }
  const pass = avgPct <= targets.maxAvgPct && worstPct <= targets.maxWorstPct;
  return {
    status: pass ? "pass" : "fail",
    metrics: {
      cells,
      avgPct: numberOrNull(avgPct),
      worstPct: numberOrNull(worstPct),
      worstCell: report.worstCell ?? null,
    },
    targetGaps: {
      avgPct: numberOrNull(targets.maxAvgPct - avgPct),
      worstPct: numberOrNull(targets.maxWorstPct - worstPct),
    },
    baselineDelta: baseline
      ? {
          avgPct: numberOrNull(Number(baseline.avgPct) - avgPct),
          worstPct: numberOrNull(Number(baseline.worstPct) - worstPct),
        }
      : null,
    problems: report.problems ?? [],
  };
}

const tail = (text, lines = 24) =>
  String(text ?? "")
    .trim()
    .split(/\r?\n/)
    .slice(-lines)
    .join("\n");

export function runGateMeasurement({
  root = repoRoot,
  sunDir,
  referenceDir,
  maxAvgPct,
  maxWorstPct,
  spawn = spawnSync,
}) {
  const dir = mkdtempSync(join(tmpdir(), "moui-sun-parity-baseline-"));
  const reportPath = join(dir, "gate-report.json");
  try {
    const args = [
      join(root, "scripts/visual-parity-gate.mjs"),
      "--sun",
      resolve(root, sunDir),
      "--skia",
      resolve(root, referenceDir),
      "--max-avg",
      String(maxAvgPct),
      "--max-worst",
      String(maxWorstPct),
      "--report-only",
      "--report",
      reportPath,
    ];
    const run = spawn(process.execPath, args, {
      cwd: root,
      encoding: "utf8",
      shell: false,
      timeout: 30 * 60 * 1000,
    });
    if (run.error) {
      return { status: "invalid", problems: [`gate failed to start: ${run.error.message}`] };
    }
    if (!existsSync(reportPath)) {
      return {
        status: "invalid",
        problems: [
          `gate exited ${run.status ?? "unknown"} without writing a report`,
          tail(run.stderr),
        ].filter(Boolean),
      };
    }
    let report;
    try {
      report = JSON.parse(readFileSync(reportPath, "utf8"));
    } catch (error) {
      return {
        status: "invalid",
        problems: [`gate report is not valid JSON: ${error.message}`],
      };
    }
    return {
      status: "measured",
      report,
      gate: {
        exitCode: run.status,
        stdoutTail: tail(run.stdout),
        stderrTail: tail(run.stderr),
      },
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function evaluateBaseline({
  root = repoRoot,
  sunDir,
  referenceDir,
  targets,
  baseline,
  goldens = undefined,
  spawn = spawnSync,
}) {
  const checkedIn = goldens
    ? { ...readCheckedInGoldens(root), ...goldens }
    : readCheckedInGoldens(root);
  const missing = missingPairedArtifacts(root, sunDir, referenceDir);
  if (missing.length > 0) {
    return {
      status: "skipped",
      reason: "missing-paired-pixel-goldens",
      inputs: { sunDir, referenceDir },
      missingPaths: missing,
      goldens: checkedIn,
      targets,
      baseline,
      metrics: null,
      targetGaps: null,
      baselineDelta: null,
      nextSteps: [
        "Generate the Sun control matrix: node scripts/visual-control-matrix.mjs --renderer sun --out artifacts/vm-sun --keep-rgba",
        "Generate the optional Skia reference on a Skia-capable host: node scripts/visual-control-matrix.mjs --renderer skia --out artifacts/vm-skia --keep-rgba",
        "Re-run tests/parity/baseline.mjs after both report.json files exist.",
      ],
    };
  }
  const measured = runGateMeasurement({
    root,
    sunDir,
    referenceDir,
    maxAvgPct: targets.maxAvgPct,
    maxWorstPct: targets.maxWorstPct,
    spawn,
  });
  if (measured.status !== "measured") {
    return {
      status: "invalid",
      reason: "gate-invalid",
      inputs: { sunDir, referenceDir },
      goldens: checkedIn,
      targets,
      baseline,
      metrics: null,
      targetGaps: null,
      baselineDelta: null,
      problems: measured.problems ?? [],
    };
  }
  const summary = summarizeGateReport(measured.report, { targets, baseline });
  return {
    ...summary,
    reason: summary.status === "invalid" ? "gate-invalid" : undefined,
    inputs: { sunDir, referenceDir },
    goldens: checkedIn,
    targets,
    baseline,
    gate: measured.gate,
  };
}

const formatGap = gap =>
  gap === null
    ? "n/a"
    : `${gap >= 0 ? "headroom" : "miss"} ${Math.abs(gap).toFixed(2)} pp`;

export function formatBaselineSummary(result) {
  const lines = [];
  if (result.status === "skipped") {
    lines.push("visual baseline: SKIPPED (not verified)");
    lines.push("  no paired Sun/reference pixel goldens are present; no percentages were inferred.");
    if (result.goldens) {
      lines.push(
        `  checked-in goldens: ${result.goldens.path} (${result.goldens.scenes} digest baselines; ${result.goldens.kind})`,
      );
      if (result.goldens.note) lines.push(`  note: ${result.goldens.note}`);
    }
    for (const missing of result.missingPaths ?? []) {
      lines.push(`  missing: ${missing.path}`);
    }
    if (result.targets) {
      lines.push(
        `  target: avg <= ${result.targets.maxAvgPct}%, worst <= ${result.targets.maxWorstPct}%`,
      );
    }
    if (result.baseline) {
      lines.push(
        `  last recorded baseline: avg ${result.baseline.avgPct}%, worst ${result.baseline.worstPct}% (${result.baseline.worstCell})`,
      );
    }
    for (const step of result.nextSteps ?? []) lines.push(`  next: ${step}`);
    return lines.join("\n");
  }
  if (result.status === "invalid") {
    lines.push("visual baseline: INVALID (not a measurement)");
    for (const problem of result.problems ?? []) lines.push(`  - ${problem}`);
    return lines.join("\n");
  }
  const { metrics, targetGaps, targets, baselineDelta } = result;
  lines.push(`visual baseline: ${result.status.toUpperCase()}`);
  lines.push(
    `  cells ${metrics.cells} | avg ${metrics.avgPct.toFixed(2)}% (target <= ${targets.maxAvgPct}%, ${formatGap(targetGaps.avgPct)}) | worst ${metrics.worstPct.toFixed(2)}% ${metrics.worstCell ?? ""} (target <= ${targets.maxWorstPct}%, ${formatGap(targetGaps.worstPct)})`,
  );
  if (baselineDelta) {
    lines.push(
      `  vs recorded baseline: avg ${baselineDelta.avgPct >= 0 ? "-" : "+"}${Math.abs(baselineDelta.avgPct).toFixed(2)} pp, worst ${baselineDelta.worstPct >= 0 ? "-" : "+"}${Math.abs(baselineDelta.worstPct).toFixed(2)} pp`,
    );
  }
  if (result.problems?.length) {
    for (const problem of result.problems) lines.push(`  - ${problem}`);
  }
  return lines.join("\n");
}

