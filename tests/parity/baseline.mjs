#!/usr/bin/env node

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  evaluateBaseline,
  formatBaselineSummary,
  readCheckedInGoldens,
} from "./lib/baseline.mjs";
import { readMatrix, repoRoot } from "./lib/matrix.mjs";

const usage = () => {
  console.error(
    "Usage: node tests/parity/baseline.mjs [--sun DIR] [--reference DIR] [--max-avg PCT] [--max-worst PCT] [--out PATH] [--json] [--enforce] [--require-goldens]",
  );
};

const parseArgs = argv => {
  const matrix = readMatrix(repoRoot);
  const visual = matrix.automation?.visual ?? {};
  const options = {
    sunDir: visual.sunDir ?? "artifacts/vm-sun",
    referenceDir: visual.referenceDir ?? "artifacts/vm-skia",
    maxAvgPct: visual.maxAvgPct ?? matrix.targets?.maxAvgPct ?? 3,
    maxWorstPct: visual.maxWorstPct ?? matrix.targets?.maxWorstPct ?? 10,
    out: "artifacts/parity/baseline.json",
    json: false,
    enforce: false,
    requireGoldens: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = () => {
      const value = argv[index + 1];
      if (value === undefined) {
        console.error(`${arg} needs a value`);
        process.exit(2);
      }
      index += 1;
      return value;
    };
    switch (arg) {
      case "--sun":
        options.sunDir = next();
        break;
      case "--reference":
      case "--skia":
        options.referenceDir = next();
        break;
      case "--max-avg":
        options.maxAvgPct = Number(next());
        break;
      case "--max-worst":
        options.maxWorstPct = Number(next());
        break;
      case "--out":
        options.out = next();
        break;
      case "--json":
        options.json = true;
        break;
      case "--enforce":
        options.enforce = true;
        break;
      case "--require-goldens":
        options.requireGoldens = true;
        break;
      case "--help":
      case "-h":
        usage();
        process.exit(0);
      default:
        console.error(`Unknown argument: ${arg}`);
        usage();
        process.exit(2);
    }
  }
  for (const [name, value] of [
    ["--max-avg", options.maxAvgPct],
    ["--max-worst", options.maxWorstPct],
  ]) {
    if (!Number.isFinite(value) || value <= 0) {
      console.error(`${name} must be a positive number`);
      process.exit(2);
    }
  }
  return { options, matrix };
};

const main = () => {
  const { options, matrix } = parseArgs(process.argv.slice(2));
  const targets = {
    maxAvgPct: options.maxAvgPct,
    maxWorstPct: options.maxWorstPct,
  };
  const result = evaluateBaseline({
    root: repoRoot,
    sunDir: options.sunDir,
    referenceDir: options.referenceDir,
    targets,
    baseline: matrix.baseline,
    goldens: matrix.goldens ?? readCheckedInGoldens(repoRoot),
  });
  const report = {
    schemaVersion: 1,
    kind: "moui-sun-parity-baseline",
    generatedAt: new Date().toISOString(),
    ...result,
  };
  const outPath = resolve(repoRoot, options.out);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
  if (options.json) {
    console.log(JSON.stringify(report));
  } else {
    console.log(formatBaselineSummary(result));
    console.log(`report: ${outPath}`);
  }
  if (result.status === "invalid") process.exit(1);
  if (options.enforce && result.status === "fail") process.exit(1);
  if (options.requireGoldens && result.status === "skipped") process.exit(2);
};

main();
