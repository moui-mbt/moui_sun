#!/usr/bin/env node
// CI/local gate for artifacts/android/gles-proof.json. Accept only a
// validator-clean passed offscreen software-GLES report or an explicit
// validator-clean unavailable SKIP. Ready-context failures, malformed reports,
// unknown codes, missing driver data, repeat mismatches, and claim fields fail.

import { readFileSync } from "node:fs";
import { validateGlesActivityReport } from "./write-gles-proof.mjs";

const reportPath = process.argv[2] ?? "artifacts/android/gles-proof.json";

let report;
try {
  report = JSON.parse(readFileSync(reportPath, "utf8"));
} catch (error) {
  console.error(`Android GLES proof report could not be read: ${error.message}`);
  process.exit(1);
}

console.log(JSON.stringify(report, null, 2));
const errors = validateGlesActivityReport(report);
if (errors.length > 0) {
  console.error("Android GLES proof report is invalid:");
  for (const error of errors) {
    console.error(`  - ${error}`);
  }
  process.exit(1);
}

if (report.status === "passed") {
  console.log(
    `Android emulator software-GLES proof PASSED: accelerationMode=${report.accelerationMode} probeStatus=${report.probeStatus} runStatus=${report.runStatus} checksum=${report.glesChecksum} nonClearPixels=${report.nonClearPixels} repeatCount=${report.repeatCount} repeatEqual=${report.repeatEqual} driverInfo=${JSON.stringify(report.driverInfo)} evidenceBoundary=${report.evidenceBoundary}`,
  );
  process.exit(0);
}
if (report.status === "skipped") {
  console.log(
    `Android emulator software-GLES proof honest SKIP: probeStatus=${report.probeStatus} accelerationMode=${report.accelerationMode} evidenceBoundary=${report.evidenceBoundary}; ${report.reason}`,
  );
  process.exit(0);
}

console.error(
  `Android emulator software-GLES proof FAILED (runtime or proof failure, not an unavailable SKIP): ${report.reason}`,
);
process.exit(1);
