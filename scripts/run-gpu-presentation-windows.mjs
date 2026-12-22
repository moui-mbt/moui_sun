#!/usr/bin/env node

// Run the Windows hidden-HWND WARP D3D12 presentation proof twice and validate
// deterministic report bytes. Hidden-HWND WARP evidence is virtual / headless
// behavior evidence only, never physical-desktop L3 or physical GPU hardware.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  extractPresentationReport,
  serializePresentationReport,
  validatePresentationReport,
} from "./lib/gpu-presentation-report.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = resolve(repoRoot, "artifacts/gpu-presentation-windows");
const hiddenWarpBoundary = "hidden-hwnd-warp-not-physical-desktop-L3";
const unavailableBoundary = "unavailable-no-runtime-evidence";
const compileOnlyBoundary = "compile-only-no-runtime-evidence";

const markers = {
  passed: "MoUI D3D12 presentation passed",
  framePrefix: "MoUI D3D12 presentation frame:",
  resizePrefix: "MoUI D3D12 presentation resize:",
  countersPrefix: "MoUI D3D12 presentation counters:",
};

function syntheticFailureReport(reason) {
  const report = {
    schemaVersion: 1,
    kind: "moui-sun-gpu-presentation",
    status: "incomplete",
    backend: "d3d12",
    evidenceBoundary: unavailableBoundary,
    compileRoute: true,
    driver: null,
    window: null,
    font: null,
    framesPresented: 0,
    readbackChecksum: null,
    repeatChecksum: null,
    repeatStable: false,
    pixelsIdentical: false,
    fallback: null,
    skipReason: null,
    failureReason: `init-failed: ${reason}`,
  };
  const errors = validatePresentationReport(report, {
    expectedBackend: "d3d12",
  });
  if (errors.length > 0) {
    throw new Error(`synthetic failure report invalid: ${errors.join("; ")}`);
  }
  return report;
}

function analyzeProofOutput(output, platform) {
  const extraction = extractPresentationReport(output, "d3d12");
  const errors = [...extraction.errors];
  const lines = String(output).split(/\r?\n/);
  const passedMarker = lines.some((line) => line.trim() === markers.passed);
  const skipLines = lines
    .filter((line) => line.startsWith("SKIP:"))
    .map((line) => line.slice("SKIP:".length).trim());
  const failLines = lines
    .filter((line) => line.startsWith("FAIL:"))
    .map((line) => line.slice("FAIL:".length).trim());

  if (errors.length === 0 && extraction.report) {
    const report = extraction.report;
    const canonicalErrors = validatePresentationReport(report);
    if (canonicalErrors.length === 0) {
      const canonical = serializePresentationReport(report);
      if (extraction.reportJson !== canonical) {
        errors.push(
          "D3D12 presentation report JSON is not in canonical deterministic order",
        );
      }
    } else {
      errors.push(...canonicalErrors);
    }

    if (report.status === "passed") {
      if (platform !== "win32") {
        errors.push(
          `passed D3D12 runtime proof is only valid on Windows, got platform ${JSON.stringify(platform)}`,
        );
      }
      if (!passedMarker) {
        errors.push("D3D12 passed report lacks the passed marker");
      }
      if (skipLines.length > 0 || failLines.length > 0) {
        errors.push("D3D12 passed report also printed SKIP/FAIL lines");
      }
      if (report.evidenceBoundary !== hiddenWarpBoundary) {
        errors.push(
          `passed D3D12 report must use boundary ${hiddenWarpBoundary}`,
        );
      }
      if (report.framesPresented !== 4) {
        errors.push("passed D3D12 proof must report framesPresented 4");
      }
      analyzeFrameLine(lines, report, errors);
      analyzeResizeLine(lines, errors);
      analyzeCountersLine(lines, report, errors);
    } else if (report.status === "skipped") {
      if (passedMarker) {
        errors.push("D3D12 skipped report must not claim passed");
      }
      if (failLines.length > 0) {
        errors.push("D3D12 skipped report printed a FAIL line");
      }
      if (skipLines.length !== 1) {
        errors.push("D3D12 skipped proof must print exactly one SKIP line");
      } else if (skipLines[0] !== report.skipReason) {
        errors.push("D3D12 SKIP line does not match report.skipReason");
      }
      if (
        !/^(?:loader-missing|surface-unavailable):/.test(
          String(report.skipReason ?? ""),
        )
      ) {
        errors.push(
          "skipped D3D12 proof must report loader-missing or surface-unavailable",
        );
      }
    } else if (report.status === "compile-only") {
      if (passedMarker) {
        errors.push("D3D12 compile-only report must not claim passed");
      }
      if (failLines.length > 0) {
        errors.push("D3D12 compile-only report printed a FAIL line");
      }
      if (skipLines.length !== 1) {
        errors.push(
          "D3D12 compile-only proof must print exactly one SKIP line",
        );
      } else if (skipLines[0] !== report.skipReason) {
        errors.push("D3D12 compile-only SKIP line does not match skipReason");
      }
      if (
        !/^swapchain-unsupported:/.test(String(report.skipReason ?? ""))
      ) {
        errors.push(
          "compile-only D3D12 proof must report a swapchain-unsupported SKIP",
        );
      }
      if (report.evidenceBoundary !== compileOnlyBoundary) {
        errors.push(
          `compile-only D3D12 report must use boundary ${compileOnlyBoundary}`,
        );
      }
    } else {
      errors.push(
        `D3D12 Windows proof must be passed, skipped, or compile-only, got ${report.status}`,
      );
    }
  }

  return {
    report: extraction.report,
    reportJson: extraction.reportJson,
    passedMarker,
    skipLines,
    failLines,
    errors,
  };
}

function analyzeFrameLine(lines, report, errors) {
  const frameLine = lines.find((line) => line.startsWith(markers.framePrefix));
  if (!frameLine) {
    errors.push("D3D12 passed proof lacks an observed frame line");
    return;
  }
  if (!frameLine.includes(`fnv1a64_a=${report.readbackChecksum}`)) {
    errors.push("D3D12 frame line checksum does not match report");
  }
  if (!frameLine.includes(`fnv1a64_b=${report.repeatChecksum}`)) {
    errors.push("D3D12 frame line repeat checksum does not match report");
  }
  if (!frameLine.includes("pixels_identical=true")) {
    errors.push("D3D12 frame line did not observe pixels_identical=true");
  }
  if (!frameLine.includes("non_clear=") || frameLine.includes("non_clear=0")) {
    errors.push("D3D12 frame line did not observe painted pixels");
  }
}

function analyzeResizeLine(lines, errors) {
  const resizeLine = lines.find((line) => line.startsWith(markers.resizePrefix));
  if (!resizeLine) {
    errors.push("D3D12 passed proof lacks an observed resize frame line");
    return;
  }
  const resizeA = resizeLine.match(/fnv1a64_a=(\d+)/);
  const resizeB = resizeLine.match(/fnv1a64_b=(\d+)/);
  if (!resizeA || !resizeB || resizeA[1] !== resizeB[1]) {
    errors.push(
      "D3D12 resize frame line did not observe repeat-identical checksums",
    );
  }
  if (!resizeLine.includes("pixels_identical=true")) {
    errors.push(
      "D3D12 resize frame line did not observe pixels_identical=true",
    );
  }
  if (!resizeLine.includes("size=40x24")) {
    errors.push("D3D12 resize frame line did not observe size 40x24");
  }
}

function analyzeCountersLine(lines, report, errors) {
  const countersLine = lines.find((line) =>
    line.startsWith(markers.countersPrefix),
  );
  if (!countersLine) {
    errors.push("D3D12 passed proof lacks an observed counters line");
    return;
  }
  for (const expected of [
    "frames_presented=4",
    "resize_count=1",
    "fallback_active=false",
    "fallback_count=0",
    "gpu_attempts=4",
  ]) {
    if (!countersLine.includes(expected)) {
      errors.push(`D3D12 counters line lacks ${expected}`);
    }
  }
  if (report.fallback.active !== false || report.fallback.count !== 0) {
    errors.push("passed D3D12 report must observe no CPU fallback");
  }
}

function summarize(report, reportJsonIdentical, reportJsonLength, platform) {
  return {
    schemaVersion: 1,
    kind: "moui-sun-gpu-presentation-windows-run",
    backend: "d3d12",
    platform,
    status: report.status,
    evidenceBoundary: report.evidenceBoundary,
    compileRoute: report.compileRoute,
    driver: report.driver,
    window: report.window,
    framesPresented: report.framesPresented,
    readbackChecksum: report.readbackChecksum,
    repeatChecksum: report.repeatChecksum,
    repeatStable: report.repeatStable,
    pixelsIdentical: report.pixelsIdentical,
    reportJsonIdentical,
    reportJsonLength,
    skipReason: report.skipReason,
    failureReason: report.failureReason,
    runtimeObserved: report.status === "passed" && platform === "win32",
    hiddenWarpBoundary,
    compileOnlyBoundary,
  };
}

function writeArtifacts(files) {
  mkdirSync(outDir, { recursive: true });
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(outDir, name), content);
  }
}

function main() {
  const platform = process.platform;
  const command = [
    "run",
    "tests/d3d12_presentation",
    "--target",
    "native",
  ];
  const runs = [];
  for (let repeat = 0; repeat < 2; repeat++) {
    mkdirSync(outDir, { recursive: true });
    const run = spawnSync("moon", command, {
      cwd: repoRoot,
      encoding: "utf8",
      timeout: 180_000,
      maxBuffer: 32 * 1024 * 1024,
      env: process.env,
    });
    const output = `${run.stdout ?? ""}${run.stderr ?? ""}`;
    writeFileSync(join(outDir, `run-${repeat + 1}.log`), output);
    runs.push({
      repeat: repeat + 1,
      run,
      output,
      analysis: analyzeProofOutput(output, platform),
    });
  }

  const failures = [];
  for (const item of runs) {
    const { run, analysis } = item;
    if (run.error) {
      failures.push(
        `run ${item.repeat} process error: ${run.error.message ?? run.error.code}`,
      );
    }
    if (
      run.status !== 0 &&
      analysis.report?.status !== "skipped" &&
      analysis.report?.status !== "compile-only"
    ) {
      failures.push(
        `run ${item.repeat} exited with status ${run.status}`,
      );
    }
    for (const error of analysis.errors) {
      failures.push(`run ${item.repeat}: ${error}`);
    }
    if (!analysis.report) {
      failures.push(`run ${item.repeat}: no parseable presentation report`);
    }
  }
  if (failures.length === 0) {
    const firstReport = runs[0].analysis.report;
    const secondReport = runs[1].analysis.report;
    if (runs[0].analysis.reportJson !== runs[1].analysis.reportJson) {
      failures.push(
        "two presentation runs did not produce byte-identical report JSON",
      );
    }
    if (firstReport.status !== secondReport.status) {
      failures.push(
        `two runs reported different statuses: ${firstReport.status} vs ${secondReport.status}`,
      );
    }
    if (firstReport.skipReason !== secondReport.skipReason) {
      failures.push(
        `two runs reported different skip reasons: ${firstReport.skipReason} vs ${secondReport.skipReason}`,
      );
    }
    if (firstReport.status === "passed") {
      if (firstReport.evidenceBoundary !== hiddenWarpBoundary) {
        failures.push(
          `passed D3D12 proof did not use hidden WARP boundary ${hiddenWarpBoundary}`,
        );
      }
      if (
        firstReport.repeatStable !== true ||
        firstReport.pixelsIdentical !== true
      ) {
        failures.push("passed D3D12 proof did not report repeat parity");
      }
    }
  }

  if (failures.length > 0 || !runs[0].analysis.report) {
    const reason = failures.join("; ");
    const existing = runs[0]?.analysis?.report;
    const report =
      existing &&
      validatePresentationReport(existing, { expectedBackend: "d3d12" }).length ===
        0
        ? existing
        : syntheticFailureReport(reason);
    const reportJson = serializePresentationReport(report);
    writeArtifacts({
      "report.json": `${reportJson}\n`,
      "repeat-report.json": `${reportJson}\n`,
      "summary.json": `${JSON.stringify(
        {
          schemaVersion: 1,
          kind: "moui-sun-gpu-presentation-windows-run",
          backend: "d3d12",
          platform,
          status: "failed",
          command: `moon ${command.join(" ")}`,
          failures,
        },
        null,
        2,
      )}\n`,
    });
    console.error("GPU presentation Windows d3d12: FAILED");
    for (const failure of failures) {
      console.error(`  ${failure}`);
    }
    process.exit(1);
  }

  const first = runs[0].analysis;
  const reportJson = first.reportJson;
  writeArtifacts({
    "report.json": `${reportJson}\n`,
    "repeat-report.json": `${runs[1].analysis.reportJson}\n`,
    "summary.json": `${JSON.stringify(
      summarize(first.report, true, reportJson.length, platform),
      null,
      2,
    )}\n`,
  });
  const runtimeObserved =
    first.report.status === "passed" && platform === "win32";
  const statusLine =
    first.report.status === "passed"
      ? `passed frames=${first.report.framesPresented} checksum=${first.report.readbackChecksum} repeat-identical=true runtime-observed=${runtimeObserved}`
      : `${first.report.status} reason=${first.report.skipReason} runtime-observed=false`;
  console.log(`GPU presentation Windows d3d12: ${statusLine}`);
  console.log(`evidence boundary: ${first.report.evidenceBoundary}`);
  console.log(`artifacts: ${outDir}`);
  process.exit(0);
}

main();
