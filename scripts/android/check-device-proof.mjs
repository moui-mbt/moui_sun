#!/usr/bin/env node
// CI/local gate for artifacts/android/device-proof.json: accept only an honest
// passed report with matching checksums, package-service readiness, and
// concrete android.text metrics, or an explicit skipped report with concrete
// bounded provenance (including the post-readiness software-TCG system_server
// instability SKIP only when service/liveness, Watchdog logcat, and stage
// bounds are recorded). Failed reports, mismatches, and invalid shapes fail the
// gate.

import { readFileSync } from "node:fs";
import { validateDeviceProofReport } from "./write-device-proof.mjs";

const reportPath = process.argv[2] ?? "artifacts/android/device-proof.json";

let report;
try {
  report = JSON.parse(readFileSync(reportPath, "utf8"));
} catch (error) {
  console.error(`Android device proof report could not be read: ${error.message}`);
  process.exit(1);
}

console.log(JSON.stringify(report, null, 2));
const errors = validateDeviceProofReport(report);
if (errors.length > 0) {
  console.error("Android device proof report is invalid:");
  for (const error of errors) {
    console.error(`  - ${error}`);
  }
  process.exit(1);
}

if (report.status === "passed") {
  console.log(
    `Android emulator proof PASSED: accelerationMode=${report.accelerationMode} accelerationFlag=${report.accelerationFlag} accelerationEnv=${report.accelerationEnv} image=${report.emulatorImage} api=${report.emulatorApi} abi=${report.emulatorAbi} packageServiceStatus=${report.packageServiceStatus} packageWaitSeconds=${report.packageServiceWaitSeconds} packageWaitBoundSeconds=${report.packageServiceWaitBoundSeconds} baseline=${report.baselineChecksum} presented=${report.presentedChecksum} pixelCopy=${report.pixelCopyReadbackChecksum} textStatus=${report.textStatus}`,
  );
  process.exit(0);
}
if (report.status === "skipped") {
  console.log(
    `Android device proof honest SKIP: bootStatus=${report.bootStatus} sysBootCompleted=${report.sysBootCompleted} packageServiceStatus=${report.packageServiceStatus} packageWaitSeconds=${report.packageServiceWaitSeconds} packageWaitBoundSeconds=${report.packageServiceWaitBoundSeconds} accelerationMode=${report.accelerationMode} accelerationFlag=${report.accelerationFlag} accelerationEnv=${report.accelerationEnv} image=${report.emulatorImage} api=${report.emulatorApi} abi=${report.emulatorAbi}; ${report.reason}`,
  );
  process.exit(0);
}

console.error(
  `Android device proof FAILED (real mismatch/error, not an honest SKIP): ${report.reason}`,
);
process.exit(1);
