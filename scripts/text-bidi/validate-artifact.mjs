#!/usr/bin/env node

// Independent validator for one or two text-bidi conformance artifact
// directories. With two directories, every evidence file and manifest must be
// byte-identical, proving repeat determinism.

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
  validateArtifacts(dirs);
  const first = path.resolve(dirs[0]);
  process.stdout.write(
    [
      "kind=moui-sun-text-bidi-artifact-validation",
      `directories=${dirs.length}`,
      "status=passed",
      `report.sha256=${sha256File(path.join(first, "report.json"))}`,
      `manifest.sha256=${sha256File(path.join(first, "manifest.json"))}`,
      `run1.stdout.sha256=${sha256File(path.join(first, "run-1.stdout.txt"))}`,
      `runner.sha256=${sha256File(path.join(first, "runner.log"))}`,
      `summary.sha256=${sha256File(path.join(first, "summary.txt"))}`,
      `repeatByteIdentical=${dirs.length === 2 ? "true" : "not-checked"}`,
      "status.passed=true",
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
