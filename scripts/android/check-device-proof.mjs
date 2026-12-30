#!/usr/bin/env node
// CI/local gate for artifacts/android/device-proof.json: accept a passed report
// with matching checksums and concrete android.text metrics, or an explicit
// skipped report with a concrete SKIP reason. Anything else fails the gate.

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
    `Android emulator proof PASSED: accelerationMode=${report.accelerationMode} accelerationFlag=${report.accelerationFlag} accelerationEnv=${report.accelerationEnv} image=${report.emulatorImage} api=${report.emulatorApi} abi=${report.emulatorAbi} baseline=${report.baselineChecksum} presented=${report.presentedChecksum} pixelCopy=${report.pixelCopyReadbackChecksum} textStatus=${report.textStatus}`,
  );
  process.exit(0);
}
if (report.status === "skipped") {
  console.log(`Android device proof explicit SKIP: ${report.reason}`);
  process.exit(0);
}

console.error(`Android device proof FAILED: ${report.reason}`);
process.exit(1);
