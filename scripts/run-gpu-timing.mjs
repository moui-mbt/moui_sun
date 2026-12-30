#!/usr/bin/env node

// Run the displayless Sun GPU timing harness (slice 3: Vulkan, six scenes) and
// validate the report fail-closed. A host without a CPU llvmpipe device or
// usable timestamp support is reported as skipped with its explicit reason;
// a failure is never reported as passed.
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { validateTimingReport } from "./gpu-timing/validate-report.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = resolve(repoRoot, "artifacts/gpu-timing/vulkan");
const evidenceBoundary = "llvmpipe-vulkan-timestamp-query-not-hardware";

function parseArgs(argv) {
  const options = { backend: "vulkan" };
  for (let index = 0; index < argv.length; index++) {
    if (argv[index] === "--backend" && index + 1 < argv.length) {
      options.backend = argv[index + 1];
      index++;
    } else {
      console.error(`unknown argument: ${argv[index]}`);
      process.exit(2);
    }
  }
  return options;
}

const { backend } = parseArgs(process.argv.slice(2));
if (backend !== "vulkan") {
  console.error(
    `gpu timing: backend '${backend}' is not implemented in slice 3 (Vulkan only)`,
  );
  process.exit(2);
}

const command = [
  "moon", "run", "tests/gpu_timing", "--target", "native", "--",
  "--backend", backend, "--warmup", "1", "--samples", "7", "--runs", "2",
  "--json-out", join(outDir, "report.json"),
];
mkdirSync(outDir, { recursive: true });

const run = spawnSync(command[0], command.slice(1), {
  cwd: repoRoot,
  encoding: "utf8",
  timeout: 300_000,
  maxBuffer: 32 * 1024 * 1024,
  env: {
    ...process.env,
    MOUI_PDFIUM_DISABLE_PREBUILD_PDFIUM: "1",
  },
});

const output = `${run.stdout ?? ""}${run.stderr ?? ""}`;
writeFileSync(join(outDir, "gpu-timing.log"), output);
process.stdout.write(output);

const skipMatch = output.match(/^SKIP:\s*(.+)$/m);
const failMatch = output.match(/^FAIL:\s*(.+)$/m);
const passed = output.includes("MoUI Vulkan timing passed");
const timedOut = run.error?.code === "ETIMEDOUT";
const processFailed = Boolean(run.error) || run.status !== 0;

function validateReportFile() {
  try {
    return validateTimingReport(
      JSON.parse(readFileSync(join(outDir, "report.json"), "utf8")),
    );
  } catch (error) {
    return { ok: false, errors: [`report unreadable: ${error.message}`] };
  }
}

let status = "passed";
let failureReason = failMatch?.[1] ?? null;
let validation = null;
if (processFailed || failMatch) {
  status = "failed";
  failureReason =
    failureReason ?? run.error?.message ?? `gpu timing exited with ${run.status}`;
} else if (skipMatch) {
  if (skipMatch[1].startsWith("pipeline statistics unavailable:")) {
    validation = validateReportFile();
    const stats = validation.summary?.pipelineStatistics;
    if (!validation.ok) {
      status = "failed";
      failureReason = validation.errors.join("; ");
    } else if (
      stats?.present !== true ||
      stats.available !== false ||
      typeof stats.reason !== "string" ||
      !stats.reason.startsWith("SKIP: pipeline statistics unavailable:")
    ) {
      status = "failed";
      failureReason =
        "SKIP output must be backed by an explicit unavailable pipelineStatistics report";
    } else if (stats.reason.trim() !== `SKIP: ${skipMatch[1].trim()}`) {
      status = "failed";
      failureReason =
        "SKIP output reason does not match the report's explicit unavailable reason";
    } else {
      status = "skipped";
    }
  } else {
    status = "skipped";
  }
} else if (!passed) {
  status = "failed";
  failureReason = "gpu timing produced neither a SKIP nor a passing run";
} else {
  validation = validateReportFile();
  const stats = validation.summary?.pipelineStatistics;
  if (!validation.ok) {
    status = "failed";
    failureReason = validation.errors.join("; ");
  } else if (stats?.present !== true || stats.available !== true) {
    status = "failed";
    failureReason =
      "passing timing output lacks observed pipeline-statistics attribution";
  }
}

const report = {
  schemaVersion: 1,
  kind: "moui-sun-gpu-timing-run",
  evidenceBoundary,
  status,
  command: command.join(" "),
  exitCode: run.status,
  signal: run.signal,
  timedOut,
  skipReason: status === "skipped" ? skipMatch?.[1] ?? null : null,
  failureReason: status === "failed" ? failureReason : null,
  validation: validation
    ? { ok: validation.ok, errors: validation.errors ?? [], summary: validation.summary ?? null }
    : null,
  logPath: join(outDir, "gpu-timing.log"),
};

const reportPath = join(outDir, "run-report.json");
writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

console.log(`GPU timing run report: ${reportPath}`);
if (status === "skipped") {
  console.log(`GPU timing: skipped (${report.skipReason})`);
  console.log(
    `::warning title=GPU timing skipped::${report.skipReason}; see ${report.logPath}`,
  );
} else if (status === "failed") {
  console.error(
    `GPU timing: failed (${failureReason ?? run.error?.message ?? `exit ${run.status}`})`,
  );
  process.exit(1);
} else {
  console.log(
    `GPU timing: passed pooledMedianNs=${validation.summary.pooledMedianNs} ` +
    `pooledP95Ns=${validation.summary.pooledP95Ns} ` +
    `pipelineStatistics=available`,
  );
}
