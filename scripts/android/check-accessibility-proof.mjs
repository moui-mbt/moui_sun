#!/usr/bin/env node
// CI/local gate for artifacts/android/accessibility-proof.json. A passed
// in-process provider observation exits 0 only when its two raw passes,
// node/action/cleanup invariants, and boundary are valid. An explicit honest
// TCG/emulator or provider-unavailable SKIP exits 0 without promoting runtime
// observability. Failed reports and invalid shapes/overclaims exit 1.

import { readFileSync } from "node:fs";
import { validateAccessibilityProofReport } from "./write-accessibility-proof.mjs";

const reportPath =
  process.argv[2] ?? "artifacts/android/accessibility-proof.json";

let report;
try {
  report = JSON.parse(readFileSync(reportPath, "utf8"));
} catch (error) {
  console.error(
    `Android accessibility provider report could not be read: ${error.message}`,
  );
  process.exit(1);
}

console.log(JSON.stringify(report, null, 2));
const errors = validateAccessibilityProofReport(report);
if (errors.length > 0) {
  console.error("Android accessibility provider report is invalid:");
  for (const error of errors) {
    console.error(`  - ${error}`);
  }
  process.exit(1);
}

if (report.status === "passed") {
  console.log(
    `Android accessibility provider in-process observation PASSED: passes=${report.passes} rawReportSha256=${report.rawReportSha256} repeatDigest=${report.repeatDigest} accelerationMode=${report.accelerationMode} boundary=${report.evidenceBoundary}`,
  );
  process.exit(0);
}
if (report.status === "skipped") {
  console.log(
    `Android accessibility provider honest SKIP: accelerationMode=${String(report.accelerationMode)} bootStatus=${String(report.bootStatus)} passes=${report.passes}; ${report.reason}`,
  );
  process.exit(0);
}
console.error(
  `Android accessibility provider observation FAILED (not an honest SKIP): ${report.reason}`,
);
process.exit(1);
