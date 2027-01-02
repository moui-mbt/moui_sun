#!/usr/bin/env node

// Independent validator for one or two normalization conformance artifact
// directories. With two directories, every evidence file and the manifest must
// be byte-identical, proving repeat determinism.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { validateArtifacts } from "./run-conformance.mjs";

function sha256File(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

function main() {
  const dirs = process.argv.slice(2);
  if (dirs.length < 1 || dirs.length > 2) {
    throw new Error("usage: validate-artifact.mjs <artifact-dir> [repeat-artifact-dir]");
  }
  const verified = validateArtifacts(dirs);
  const first = verified[0];
  const firstDir = path.resolve(dirs[0]);
  const reportSha256 = sha256File(path.join(firstDir, "report.json"));
  const manifestSha256 = sha256File(path.join(firstDir, "manifest.json"));
  const stdoutSha256 = sha256File(path.join(firstDir, "run-1.stdout.txt"));
  const runnerSha256 = sha256File(path.join(firstDir, "runner.log"));
  process.stdout.write(
    [
      "kind=moui-sun-text-normalization-artifact-validation",
      `directories=${dirs.length}`,
      "status=passed",
      `report.sha256=${reportSha256}`,
      `manifest.sha256=${manifestSha256}`,
      `run1.stdout.sha256=${stdoutSha256}`,
      `runner.sha256=${runnerSha256}`,
      `repeatByteIdentical=${dirs.length === 2 ? "true" : "not-checked"}`,
      `status.passed=${first.report.status === "passed" ? "true" : "false"}`,
    ].join("\n") + "\n",
  );
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    main();
  } catch (error) {
    process.stderr.write(
      `artifact validation error: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exitCode = 1;
  }
}
