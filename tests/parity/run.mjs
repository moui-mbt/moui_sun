#!/usr/bin/env node

import { mkdirSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { evaluateBaseline } from "./lib/baseline.mjs";
import {
  PLATFORM_IDS,
  readCapabilityCatalog,
  readMatrix,
  repoRoot,
  summarizeMatrix,
  validateMatrix,
} from "./lib/matrix.mjs";
import {
  detectHostPlatform,
  runSuites,
} from "./lib/runner.mjs";
import {
  buildReport,
  formatReportSummary,
  reportMarkdown,
} from "./lib/report.mjs";

const usage = () => {
  console.error(
    "Usage: node tests/parity/run.mjs [--matrix PATH] [--out DIR] [--platform ID] [--skip-suites] [--all-suites] [--require-complete] [--json]",
  );
};

const parseArgs = argv => {
  const options = {
    matrixPath: "tests/parity/matrix.json",
    outDir: "artifacts/parity",
    platform: null,
    skipSuites: false,
    allSuites: false,
    requireComplete: false,
    json: false,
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
      case "--matrix":
        options.matrixPath = next();
        break;
      case "--out":
        options.outDir = next();
        break;
      case "--platform":
        options.platform = next();
        break;
      case "--skip-suites":
        options.skipSuites = true;
        break;
      case "--all-suites":
        options.allSuites = true;
        break;
      case "--require-complete":
        options.requireComplete = true;
        break;
      case "--json":
        options.json = true;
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
  if (options.platform && !PLATFORM_IDS.includes(options.platform)) {
    console.error(
      `--platform must be one of ${PLATFORM_IDS.join(", ")}, got ${options.platform}`,
    );
    process.exit(2);
  }
  return options;
};

const main = () => {
  const options = parseArgs(process.argv.slice(2));
  const matrix = readMatrix(repoRoot, options.matrixPath);
  const catalog = readCapabilityCatalog(repoRoot);
  const validation = validateMatrix(matrix, catalog);
  const matrixSummary = summarizeMatrix(matrix);
  const hostPlatform = options.platform ?? detectHostPlatform();
  const outDir = resolve(repoRoot, options.outDir);
  const logsDir = join(outDir, "logs");
  mkdirSync(outDir, { recursive: true });

  const suites = validation.ok
    ? runSuites(matrix, {
        root: repoRoot,
        hostPlatform,
        skipSuites: options.skipSuites,
        allSuites: options.allSuites,
        logsDir,
      })
    : [];
  const visual = evaluateBaseline({
    root: repoRoot,
    sunDir: matrix.automation?.visual?.sunDir ?? "artifacts/vm-sun",
    referenceDir: matrix.automation?.visual?.referenceDir ?? "artifacts/vm-skia",
    targets: matrix.targets,
    baseline: matrix.baseline,
    goldens: matrix.goldens,
  });
  const report = buildReport({
    matrix,
    validation,
    matrixSummary,
    matrixPath: relative(repoRoot, resolve(repoRoot, options.matrixPath)).replaceAll("\\", "/"),
    host: {
      platform: hostPlatform,
      node: process.version,
    },
    suites,
    visual,
  });
  const reportPath = join(outDir, "report.json");
  const summaryPath = join(outDir, "summary.md");
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(summaryPath, reportMarkdown(report, matrix));
  if (options.json) {
    console.log(JSON.stringify(report));
  } else {
    console.log(formatReportSummary(report));
    console.log(`report: ${reportPath}`);
    console.log(`summary: ${summaryPath}`);
  }
  if (report.status === "fail") process.exit(1);
  if (options.requireComplete && report.status !== "pass") process.exit(1);
};

main();
