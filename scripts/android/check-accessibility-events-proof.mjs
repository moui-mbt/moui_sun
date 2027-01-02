#!/usr/bin/env node
// CI/local gate for artifacts/android/accessibility-events-proof.json.
import { existsSync, readFileSync } from "node:fs";
import { validateAccessibilityEventsProofReport } from "./write-accessibility-events-proof.mjs";

const reportPath =
  process.argv[2] ?? "artifacts/android/accessibility-events-proof.json";

if (!existsSync(reportPath)) {
  console.error(`Android accessibility delivered-events report is missing at ${reportPath}`);
  process.exit(1);
}

let report;
try {
  report = JSON.parse(readFileSync(reportPath, "utf8"));
} catch (error) {
  console.error(`Android accessibility delivered-events report did not parse: ${error.message}`);
  process.exit(1);
}

const errors = validateAccessibilityEventsProofReport(report);
if (errors.length > 0) {
  console.error("Android accessibility delivered-events observation FAILED:");
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

if (report.status === "passed") {
  console.log(
    "Android accessibility service delivered announcement/focus events PASSED: " +
      "boundary=" +
      report.evidenceBoundary +
      "; repeatIdentity=" +
      report.repeatIdentity +
      "; observationChecksum=" +
      report.observationChecksum +
      "; accessibility=partial",
  );
  process.exit(0);
}

if (report.status === "skipped") {
  console.log(
    "Android accessibility service delivered events honest SKIP: " +
      `boundary=${report.evidenceBoundary}; stage=${report.skippedStage}; reason=${report.reason}; accessibility=partial`,
  );
  process.exit(0);
}

console.error(
  `Android accessibility delivered-events observation FAILED: ${report.reason} stage=${report.failureStage}`,
);
process.exit(1);
