#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const args = process.argv.slice(2);
if (args.length === 0) {
  console.error(
    "usage: validate-report.mjs <report.json> [...] [--platform ios]",
  );
  process.exit(2);
}

let expectedPlatform = null;
const reportPaths = [];
for (let index = 0; index < args.length; index++) {
  if (args[index] === "--platform") {
    expectedPlatform = args[++index];
    if (expectedPlatform !== "ios") {
      console.error("--platform must be ios");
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

function validateHostEngine(file) {
  const report = readJson(file);
  require(report.schemaVersion === 1, `${file}: schemaVersion must be 1`);
  require(
    report.kind === "moui-sun-accessibility-host-engine-test",
    `${file}: unexpected kind ${report.kind}`,
  );
  require(report.platform === "ios", `${file}: host-engine report platform must be ios`);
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
        entry => entry && nonEmpty(entry.id) && entry.status === "pass",
      ),
    `${file}: every checkStatus must be pass`,
  );
}

function validateRuntimeProbe(file) {
  const report = readJson(file);
  require(report.schemaVersion === 1, `${file}: schemaVersion must be 1`);
  require(
    report.kind === "moui-sun-accessibility-native-runtime-probe",
    `${file}: unexpected kind ${report.kind}`,
  );
  require(report.platform === "ios", `${file}: runtime probe platform must be ios`);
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
}

function validateIosBuild(file) {
  const report = readJson(file);
  require(report.schemaVersion === 1, `${file}: schemaVersion must be 1`);
  require(
    report.kind === "moui-sun-accessibility-ios-build",
    `${file}: unexpected kind ${report.kind}`,
  );
  require(report.platform === "ios", `${file}: platform must be ios`);
  if (expectedPlatform) {
    require(report.platform === expectedPlatform, `${file}: expected platform ${expectedPlatform}`);
  }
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
  require(nonEmpty(report.hostEngineTest?.report), `${file}: hostEngineTest.report is empty`);
  validateHostEngine(report.hostEngineTest.report);
  require(nonEmpty(report.runtimeProbe?.report), `${file}: runtimeProbe.report is empty`);
  validateRuntimeProbe(report.runtimeProbe.report);
}

try {
  for (const file of reportPaths) {
    const report = readJson(file);
    if (report.kind === "moui-sun-accessibility-ios-build") {
      validateIosBuild(file);
    } else if (report.kind === "moui-sun-accessibility-host-engine-test") {
      validateHostEngine(file);
    } else if (report.kind === "moui-sun-accessibility-native-runtime-probe") {
      validateRuntimeProbe(file);
    } else {
      throw new Error(`${file}: unknown report kind ${report.kind}`);
    }
    console.log(`valid accessibility report: ${file} (${report.kind})`);
  }
} catch (error) {
  console.error(`invalid accessibility report: ${error.message}`);
  process.exit(1);
}
