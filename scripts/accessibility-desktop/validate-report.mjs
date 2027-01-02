#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { validateMacosRoundtripReport } from "./macos-runtime-validate.mjs";
import { validateWindowsUiaReport } from "./validate-windows-uia-report.mjs";
import { validateWindowsUiaSeparateClientReport } from "./validate-windows-uia-separate-client-report.mjs";

const args = process.argv.slice(2);
if (args.length === 0) {
  console.error(
    "usage: validate-report.mjs <report.json> [...] [--platform linux|macos|windows|ios|android|harmonyos]",
  );
  process.exit(2);
}

let expectedPlatform = null;
const reportPaths = [];
for (let index = 0; index < args.length; index++) {
  if (args[index] === "--platform") {
    expectedPlatform = args[++index];
    if (
      !["linux", "macos", "windows", "ios", "android", "harmonyos"].includes(
        expectedPlatform,
      )
    ) {
      console.error(
        "--platform must be linux, macos, windows, ios, android, or harmonyos",
      );
      process.exit(2);
    }
  } else {
    reportPaths.push(args[index]);
  }
}
if (reportPaths.length === 0) {
  console.error("no report paths were provided");
  process.exit(2);
}

function readJson(file) {
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    throw new Error(`report file is missing: ${file}`);
  }
  let text = fs.readFileSync(file, "utf8");
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`malformed JSON in ${file}: ${error.message}`);
  }
}

function nonEmpty(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function require(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function validatePlatform(report, file) {
  require(
    ["linux", "macos", "windows", "ios", "android", "harmonyos"].includes(
      report.platform,
    ),
    `${file}: platform must be linux, macos, windows, ios, android, or harmonyos`,
  );
  if (expectedPlatform) {
    require(
      report.platform === expectedPlatform,
      `${file}: expected platform ${expectedPlatform}, observed ${report.platform}`,
    );
  }
}

function validateHostEngine(file, expectedPlatform) {
  const report = readJson(file);
  require(report.schemaVersion === 1, `${file}: schemaVersion must be 1`);
  require(
    report.kind === "moui-sun-accessibility-host-engine-test",
    `${file}: unexpected kind ${report.kind}`,
  );
  validatePlatform(report, file);
  if (expectedPlatform) {
    require(
      report.platform === expectedPlatform,
      `${file}: host-engine report platform ${report.platform} does not match ${expectedPlatform}`,
    );
  }
  require(
    Number.isInteger(report.checks) && report.checks > 0,
    `${file}: checks must be a positive integer`,
  );
  require(report.passed === report.checks, `${file}: passed must equal checks`);
  require(report.failed === 0, `${file}: failed must be 0`);
  require(
    Array.isArray(report.checkStatuses) &&
      report.checkStatuses.length === report.checks &&
      report.checkStatuses.every(
        entry =>
          entry && nonEmpty(entry.id) && entry.status === "pass",
      ),
    `${file}: every checkStatus must be pass`,
  );
}

function validateRuntimeProbe(file, expectedPlatform) {
  const report = readJson(file);
  if (report.kind === "moui-sun-accessibility-windows-uia-roundtrip") {
    const result = validateWindowsUiaReport(report);
    require(
      result.valid,
      `${file}: ${result.errors.length > 0 ? result.errors.join("; ") : "invalid Windows UIA round-trip report"}`,
    );
    require(
      expectedPlatform === "windows",
      `${file}: Windows UIA round-trip probe requires platform windows, observed ${expectedPlatform}`,
    );
    return report;
  }
  if (
    report.kind ===
    "moui-sun-accessibility-windows-uia-separate-client-roundtrip"
  ) {
    const result = validateWindowsUiaSeparateClientReport(report);
    require(
      result.valid,
      `${file}: ${result.errors.length > 0 ? result.errors.join("; ") : "invalid Windows UIA separate-client round-trip report"}`,
    );
    require(
      expectedPlatform === "windows",
      `${file}: Windows UIA separate-client round-trip probe requires platform windows, observed ${expectedPlatform}`,
    );
    return report;
  }
  if (
    report.kind ===
    "moui-sun-accessibility-macos-nsaccessibility-roundtrip"
  ) {
    const result = validateMacosRoundtripReport(report);
    require(
      result.valid,
      `${file}: ${result.errors.length > 0 ? result.errors.join("; ") : "invalid macOS round-trip report"}`,
    );
    require(
      report.platform === expectedPlatform,
      `${file}: runtime probe platform ${report.platform} does not match ${expectedPlatform}`,
    );
    return report;
  }
  require(report.schemaVersion === 1, `${file}: schemaVersion must be 1`);
  require(
    report.kind === "moui-sun-accessibility-native-runtime-probe",
    `${file}: unexpected kind ${report.kind}`,
  );
  validatePlatform(report, file);
  require(
    report.platform === expectedPlatform,
    `${file}: runtime probe platform ${report.platform} does not match ${expectedPlatform}`,
  );
  require(
    report.status === "available" || report.status === "unavailable",
    `${file}: runtime probe status must be available or unavailable`,
  );
  require(
    report.screenReaderObserved === false &&
      report.inspectorObserved === false,
    `${file}: runtime probe must not claim screen-reader or inspector observations`,
  );
  require(
    nonEmpty(report.evidenceBoundary) &&
      report.evidenceBoundary.includes("runtime-probe"),
    `${file}: runtime probe must declare its evidence boundary`,
  );
  if (report.status === "unavailable") {
    require(
      nonEmpty(report.reason) && report.reason.startsWith("SKIP:"),
      `${file}: unavailable runtime probe must carry an explicit SKIP: reason`,
    );
  } else {
    require(nonEmpty(report.reason), `${file}: runtime probe reason is empty`);
  }
  return report;
}

function validateDesktopBuild(file) {
  const report = readJson(file);
  require(report.schemaVersion === 1, `${file}: schemaVersion must be 1`);
  require(
    report.kind === "moui-sun-accessibility-desktop-build",
    `${file}: unexpected kind ${report.kind}`,
  );
  validatePlatform(report, file);
  require(
    ["passed", "skipped", "failed"].includes(report.status),
    `${file}: status must be passed, skipped, or failed`,
  );
  require(
    report.screenReaderObserved === false &&
      report.inspectorObserved === false,
    `${file}: build report must not claim screen-reader or inspector observations`,
  );
  require(
    report.screenReaderCertified !== true &&
      report.inspectorCertified !== true &&
      !String(report.status).toLowerCase().includes("supported"),
    `${file}: build report must not claim screen-reader certification`,
  );

  if (report.status === "failed") {
    throw new Error(`${file}: build failed: ${report.reason ?? "no reason"}`);
  }
  if (report.status === "skipped") {
    require(
      nonEmpty(report.reason) && report.reason.startsWith("SKIP:"),
      `${file}: skipped build must carry an explicit SKIP: reason`,
    );
    require(report.compile?.compiled === false, `${file}: skipped compile must be false`);
    require(report.compile?.linked === false, `${file}: skipped link must be false`);
    if (report.runtimeProbe?.status === "skipped") {
      require(
        nonEmpty(report.runtimeProbe.reason) &&
          report.runtimeProbe.reason.startsWith("SKIP:"),
        `${file}: skipped runtime probe must carry an explicit SKIP: reason`,
      );
    }
    return;
  }

  require(report.compile?.status === "passed", `${file}: compile status must be passed`);
  require(report.compile?.compiled === true, `${file}: compile.compiled must be true`);
  require(report.compile?.linked === true, `${file}: compile.linked must be true`);
  require(nonEmpty(report.compile?.archive), `${file}: compile.archive is empty`);
  require(
    fs.existsSync(report.compile.archive),
    `${file}: archive artifact is missing: ${report.compile.archive}`,
  );
  require(
    Array.isArray(report.compile.systemLibraries) &&
      report.compile.systemLibraries.length > 0 &&
      report.compile.systemLibraries.every(nonEmpty),
    `${file}: systemLibraries evidence is missing`,
  );
  require(
    report.hostEngineTest?.status === "passed",
    `${file}: hostEngineTest.status must be passed`,
  );
  require(
    nonEmpty(report.hostEngineTest?.report),
    `${file}: hostEngineTest.report is empty`,
  );
  validateHostEngine(report.hostEngineTest.report, report.platform);
  require(
    nonEmpty(report.runtimeProbe?.report),
    `${file}: runtimeProbe.report is empty`,
  );
  const runtimeReport = validateRuntimeProbe(
    report.runtimeProbe.report,
    report.platform,
  );
  if (
    report.platform === "macos" &&
    runtimeReport.kind ===
      "moui-sun-accessibility-macos-nsaccessibility-roundtrip"
  ) {
    if (runtimeReport.status === "passed") {
      require(
        report.runtimeProbe.status === "recorded",
        `${file}: passed macOS runtime probe requires runtimeProbe.status "recorded"`,
      );
    } else if (runtimeReport.status === "skipped") {
      require(
        report.runtimeProbe.status === "skipped",
        `${file}: skipped macOS runtime probe requires runtimeProbe.status "skipped"`,
      );
      require(
        nonEmpty(report.runtimeProbe.reason) &&
          report.runtimeProbe.reason.startsWith("SKIP:"),
        `${file}: skipped runtime probe must carry an explicit SKIP: reason`,
      );
    }
  }
}

function validateHostProof(file) {
  const report = readJson(file);
  require(report.schemaVersion === 1, `${file}: schemaVersion must be 1`);
  require(
    report.kind === "moui-sun-accessibility-host-proof",
    `${file}: unexpected kind ${report.kind}`,
  );
  require(report.status === "passed", `${file}: host proof status must be passed`);
  require(
    nonEmpty(report.evidenceBoundary) &&
      report.evidenceBoundary.includes("deterministic") &&
      report.evidenceBoundary.includes("not-native-runtime"),
    `${file}: host proof must declare deterministic and non-native boundary`,
  );
  require(
    report.evidenceBoundary.includes(
      "harmonyos-portable-host-engine-seam-not-runtime-arkui-not-physical-device-L3",
    ),
    `${file}: host proof must declare the HarmonyOS source-only non-runtime boundary`,
  );
  require(
    Number.isInteger(report.totals?.checks) && report.totals.checks > 0,
    `${file}: totals.checks must be positive`,
  );
  require(report.totals.passed === report.totals.checks, `${file}: totals.passed mismatch`);
  require(report.totals.failed === 0, `${file}: totals.failed must be 0`);
  require(
    Array.isArray(report.platforms) && report.platforms.length === 6,
    `${file}: expected six platform entries`,
  );
  const platforms = new Set();
  let sumChecks = 0;
  for (const entry of report.platforms) {
    require(
      [
        "linux",
        "macos",
        "windows",
        "ios",
        "android",
        "harmonyos",
      ].includes(entry.platform),
      `${file}: unknown proof platform ${entry.platform}`,
    );
    platforms.add(entry.platform);
    require(entry.status === "passed", `${file}: ${entry.platform} proof failed`);
    require(
      Number.isInteger(entry.totals?.checks) && entry.totals.checks === 20,
      `${file}: ${entry.platform} must report exactly 20 checks`,
    );
    require(
      entry.totals.passed === entry.totals.checks && entry.totals.failed === 0,
      `${file}: ${entry.platform} totals mismatch`,
    );
    require(
      Array.isArray(entry.checks) && entry.checks.length === entry.totals.checks,
      `${file}: ${entry.platform} checks array length mismatch`,
    );
    require(
      entry.checks.every(
        check => check && nonEmpty(check.id) && check.passed === true,
      ),
      `${file}: ${entry.platform} has a failed proof check`,
    );
    sumChecks += entry.totals.checks;
  }
  require(
    platforms.size === 6 &&
      platforms.has("linux") &&
      platforms.has("macos") &&
      platforms.has("windows") &&
      platforms.has("ios") &&
      platforms.has("android") &&
      platforms.has("harmonyos"),
    `${file}: proof must cover linux, macos, windows, ios, android, and harmonyos`,
  );
  require(report.totals.checks === 120, `${file}: host proof must total 120 checks`);
  require(sumChecks === report.totals.checks, `${file}: platform totals do not sum`);
}

function validateAny(file) {
  const report = readJson(file);
  switch (report.kind) {
    case "moui-sun-accessibility-desktop-build":
      validateDesktopBuild(file);
      break;
    case "moui-sun-accessibility-host-proof":
      validateHostProof(file);
      break;
    case "moui-sun-accessibility-host-engine-test":
      validateHostEngine(file, null);
      break;
    case "moui-sun-accessibility-native-runtime-probe":
      validateRuntimeProbe(file, report.platform);
      break;
    case "moui-sun-accessibility-macos-nsaccessibility-roundtrip":
      validateRuntimeProbe(file, "macos");
      break;
    case "moui-sun-accessibility-windows-uia-roundtrip":
      validateRuntimeProbe(file, expectedPlatform ?? "windows");
      break;
    case "moui-sun-accessibility-windows-uia-separate-client-roundtrip":
      validateRuntimeProbe(file, expectedPlatform ?? "windows");
      break;
    default:
      throw new Error(`${file}: unknown report kind ${report.kind}`);
  }
  console.log(`valid accessibility report: ${file} (${report.kind})`);
}

try {
  for (const file of reportPaths) {
    validateAny(path.resolve(file));
  }
} catch (error) {
  console.error(`invalid accessibility report: ${error.message}`);
  process.exit(1);
}
