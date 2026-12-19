#!/usr/bin/env node

// Run the native Vulkan proof entry and record honest evidence.
// A host without a loader/device is reported as skipped with its explicit
// reason; a failure or an unexplained zero exit is never reported as passed.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  parseGpuFeatureLines,
  validateFeatureSet,
} from "./lib/gpu-smoke-features.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = resolve(repoRoot, "artifacts/vulkan-smoke");
const evidenceBoundary = "offscreen-vulkan-proof-not-physical-desktop-L3";
const command = ["moon", "run", "tests/vulkan_smoke", "--target", "native"];

mkdirSync(outDir, { recursive: true });

const run = spawnSync(command[0], command.slice(1), {
  cwd: repoRoot,
  encoding: "utf8",
  timeout: 180_000,
  maxBuffer: 32 * 1024 * 1024,
  env: {
    ...process.env,
    MOUI_PDFIUM_DISABLE_PREBUILD_PDFIUM: "1",
  },
});

const output = `${run.stdout ?? ""}${run.stderr ?? ""}`;
writeFileSync(join(outDir, "vulkan-smoke.log"), output);
process.stdout.write(output);

const skipMatch = output.match(/^SKIP:\s*(.+)$/m);
const failMatch = output.match(/^FAIL:\s*(.+)$/m);
const passed = output.includes("MoUI Vulkan proof passed");
const timedOut = run.error?.code === "ETIMEDOUT";
const processFailed = Boolean(run.error) || run.status !== 0;
const featureOutput = parseGpuFeatureLines(output, "Vulkan");

let status = "passed";
let failureReason = failMatch?.[1] ?? null;
if (processFailed || failMatch) {
  status = "failed";
  failureReason =
    failureReason ?? run.error?.message ?? `Vulkan smoke exited with ${run.status}`;
} else if (skipMatch) {
  if (featureOutput.features.length > 0) {
    status = "failed";
    failureReason = "Vulkan smoke printed SKIP alongside per-feature proofs";
  } else {
    status = "skipped";
  }
} else if (!passed) {
  status = "failed";
  failureReason = "Vulkan smoke produced neither a SKIP nor a passing proof";
} else {
  const reasons = [...featureOutput.errors];
  const featureError = validateFeatureSet("Vulkan", featureOutput.features);
  if (featureError) {
    reasons.push(featureError);
  }
  if (reasons.length > 0) {
    status = "failed";
    failureReason = reasons.join("; ");
  }
}

const probeMatch = output.match(
  /MoUI Vulkan probe: device=(.+?) driver=(.+?) api=(.+?) type=(.+)$/m,
);
const nonClearMatch = output.match(/MoUI Vulkan proof: non_clear=(\d+)/);
const hashMatches = [...output.matchAll(/MoUI Vulkan proof: fnv1a64_[ab]=(\d+)/g)];

const report = {
  schemaVersion: 1,
  kind: "moui-sun-vulkan-smoke",
  evidenceBoundary,
  status,
  command: command.join(" "),
  exitCode: run.status,
  signal: run.signal,
  timedOut,
  skipReason: status === "skipped" ? skipMatch?.[1] ?? null : null,
  failureReason: status === "failed" ? failureReason : null,
  probe: probeMatch
    ? {
        deviceName: probeMatch[1],
        driverVersion: probeMatch[2],
        apiVersion: probeMatch[3],
        deviceType: probeMatch[4],
      }
    : null,
  proof:
    nonClearMatch && hashMatches.length >= 2
      ? {
          nonClearPixelCount: Number(nonClearMatch[1]),
          fnv1a64: hashMatches[0][1],
          repeatFnv1a64: hashMatches[1][1],
          repeatStable: hashMatches[0][1] === hashMatches[1][1],
        }
      : null,
  features: status === "skipped" ? [] : featureOutput.features,
  logPath: join(outDir, "vulkan-smoke.log"),
};

const reportPath = join(outDir, "report.json");
writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

console.log(`Vulkan smoke report: ${reportPath}`);
if (status === "skipped") {
  console.log(`Vulkan smoke: skipped (${report.skipReason})`);
  console.log(
    `::warning title=Vulkan smoke skipped::${report.skipReason}; see ${report.logPath}`,
  );
} else if (status === "failed") {
  console.error(
    `Vulkan smoke: failed (${report.failureReason ?? run.error?.message ?? `exit ${run.status}`})`,
  );
  process.exit(1);
} else {
  console.log(
    `Vulkan smoke: passed device=${report.probe?.deviceName} fnv1a64=${report.proof?.fnv1a64} features=${report.features.length}`,
  );
}
