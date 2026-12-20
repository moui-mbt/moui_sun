#!/usr/bin/env node

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  normalizeSkipReason,
  skippedCapabilityReport,
  validateCapabilityReport,
} from "../../tools/validate-ios-capability-report.mjs";

export function writeSkippedCapabilityReport(outputPath, reason) {
  const report = skippedCapabilityReport(normalizeSkipReason(reason));
  const { errors } = validateCapabilityReport(report);
  if (errors.length > 0) {
    throw new Error(`skipped capability report validation failed: ${errors.join("; ")}`);
  }
  const absolute = resolve(outputPath);
  mkdirSync(dirname(absolute), { recursive: true });
  writeFileSync(absolute, `${JSON.stringify(report, null, 2)}\n`);
  return report;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  const [outputPath, ...reasonParts] = process.argv.slice(2);
  if (!outputPath) {
    console.error(
      "usage: write-skipped-capability-report.mjs <output.json> <skip reason>",
    );
    process.exitCode = 2;
  } else {
    const reason = reasonParts.join(" ").trim();
    if (reason.length === 0) {
      console.error("a SKIP reason is required");
      process.exitCode = 2;
    } else {
      const report = writeSkippedCapabilityReport(outputPath, reason);
      console.log(
        `Wrote skipped iOS capability report (${report.capabilities.length} capabilities): ${report.capabilities[0].reason}`,
      );
    }
  }
}
