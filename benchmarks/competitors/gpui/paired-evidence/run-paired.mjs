#!/usr/bin/env node
// Reproducible paired Sun vs GPUI llvmpipe Vulkan timing runner.
//
// Executes the block-alternated protocol on one quiet host and writes raw
// inputs (Sun JSON report + GPUI logs) to an output directory outside the
// repository by default. It does NOT build the evidence JSON: generation
// stays a deliberate, reviewed step (see paired-evidence.json), and the
// fail-closed validator re-derives every figure from the raw inputs.
//
// Order: GPUI run 1, Sun runs 1-2 (one moon run --runs 2 invocation),
// GPUI run 2. This is block-alternated, not per-sample interleaved: the
// Sun harness enforces --runs >= 2 in one invocation and the GPUI harness
// takes all requested scenes per process.
//
// Usage:
//   node run-paired.mjs --gpui-binary <path> [--out <dir>] [--repo-root <dir>]
// Environment: MOUI_PDFIUM_DISABLE_PREBUILD_PDFIUM=1 is set for the Sun run.
// GPUI binary: build benchmarks/competitors/gpui/harness/scene-timing
// against the pinned checkout dae5f999... (see GPUI README) and pass the
// resulting release binary. The runner fails closed if the binary is
// missing, either side exits nonzero, or a SKIP appears.

import { mkdirSync, writeFileSync, copyFileSync, existsSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
const GPUI_BINARY_SHA256 = "d390d5cbe2c707611b38bbaec118ba31d1c8ef5df2579c5c5d80a86e57dca7d8";

function parseArgs(argv) {
  const options = { gpuiBinary: null, out: "/tmp/paired-gpui-evidence" };
  for (let index = 0; index < argv.length; index++) {
    if (argv[index] === "--gpui-binary" && index + 1 < argv.length) options.gpuiBinary = resolve(argv[++index]);
    else if (argv[index] === "--out" && index + 1 < argv.length) options.out = resolve(argv[++index]);

    else { console.error(`unknown argument: ${argv[index]}`); process.exit(2); }
  }
  if (!options.gpuiBinary || !existsSync(options.gpuiBinary)) {
    console.error(`--gpui-binary <release binary> is required and must exist (expected SHA-256 ${GPUI_BINARY_SHA256})`);
    process.exit(2);
  }
  return options;
}

function runBlock(label, command, args, outPath, env) {
  const result = spawnSync(command, args, { cwd: repoRoot, encoding: "utf8", timeout: 300_000, maxBuffer: 32 * 1024 * 1024, env });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, output);
  process.stdout.write(`[${label}] exit=${result.status}\n`);
  if (result.error || result.status !== 0) {
    console.error(`paired run failed at ${label}: ${result.error?.message ?? `exit ${result.status}`}; see ${outPath}`);
    process.exit(1);
  }
  if (/^SKIP:/m.test(output)) {
    console.error(`paired run failed at ${label}: harness reported SKIP; see ${outPath}`);
    process.exit(1);
  }
  return output;
}

const options = parseArgs(process.argv.slice(2));
mkdirSync(options.out, { recursive: true });

runBlock("gpui-run1", options.gpuiBinary, ["1", "7", "rect,rounded,gradient"], join(options.out, "gpui-run1.log"), process.env);

const sunReport = join(options.out, "sun-report.json");
const sunLog = join(options.out, "sun-runs1-2.log");
const sunOutput = runBlock("sun-runs1-2",
  "moon", ["run", "--release", "tests/gpu_timing", "--target", "native", "--",
    "--backend", "vulkan", "--warmup", "1", "--samples", "7", "--runs", "2",
    "--iterations", "1", "--json-out", sunReport],
  sunLog, { ...process.env, MOUI_PDFIUM_DISABLE_PREBUILD_PDFIUM: "1" });
if (!sunOutput.includes("MoUI Vulkan timing passed") || !existsSync(sunReport)) {
  console.error(`paired run failed at sun-runs1-2: no passing report at ${sunReport}`);
  process.exit(1);
}

runBlock("gpui-run2", options.gpuiBinary, ["1", "7", "rect,rounded,gradient"], join(options.out, "gpui-run2.log"), process.env);

console.log(`paired raw inputs written to ${options.out}`);
console.log("Next: generate paired-evidence.json from these raw inputs and run validate-paired.mjs against it.");
