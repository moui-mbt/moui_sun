#!/usr/bin/env node

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { validateCapabilityReport } from "../../tools/validate-ios-capability-report.mjs";

const METADATA_KEYS = [
  "xcode",
  "sdk",
  "iosRuntime",
  "device",
  "deviceModel",
  "simulatorUdid",
  "runtimeIdentifier",
];
const PROOF_RUNTIME_PATTERN = /^iOS\s+(\d+(?:\.\d+)*)\s+\(([^)]+)\)$/;
const XCODE_PATTERN = /^Xcode\s+\d+(?:\.\d+)*$/;
const SDK_PATTERN = /^iphonesimulator\s+\d+(?:\.\d+)*$/;
const CHECKSUM_PATTERN = /^(?:0|[1-9][0-9]*)$/;

const isObject = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const nonEmptyString = value =>
  typeof value === "string" && value.trim().length > 0;

function fail(message) {
  throw new Error(message);
}

function readJson(path, label) {
  if (!existsSync(path)) fail(`${label} does not exist: ${path}`);
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    fail(`${label} is not valid JSON: ${error.message}`);
  }
}

function validateProofReport(proof) {
  const errors = [];
  if (!isObject(proof)) fail("proof report must be an object");
  if (proof.schemaVersion !== 1) errors.push("proof schemaVersion must be 1");
  if (proof.kind !== "moui-sun-ios-simulator-proof") {
    errors.push("proof kind must be moui-sun-ios-simulator-proof");
  }
  if (proof.status !== "passed") {
    errors.push(`proof status must be passed, got ${proof.status}`);
  }
  if (proof.logicalWidth !== 48 || proof.logicalHeight !== 32 || proof.scale !== 2) {
    errors.push("proof must observe the shared 48x32 scale-2 route fixture");
  }
  if (proof.presentStatus !== 0) {
    errors.push(`proof presentStatus must be 0, got ${proof.presentStatus}`);
  }
  if (!Number.isInteger(proof.coreTextStatus)) {
    errors.push("proof coreTextStatus must be an integer");
  }
  if (
    !CHECKSUM_PATTERN.test(proof.expectedChecksum ?? "") ||
    !CHECKSUM_PATTERN.test(proof.presentedChecksum ?? "") ||
    !CHECKSUM_PATTERN.test(proof.readbackChecksum ?? "") ||
    proof.expectedChecksum !== proof.presentedChecksum ||
    proof.expectedChecksum !== proof.readbackChecksum ||
    proof.readbackChecksum === "0"
  ) {
    errors.push("proof expected, presented, and CALayer readback checksums must match and be nonzero");
  }
  if (proof.readbackWidth !== 96 || proof.readbackHeight !== 64) {
    errors.push("proof CALayer readback must be 96x64 physical pixels");
  }
  if (proof.readbackOrientation !== "top-down") {
    errors.push("proof layer readback orientation must be top-down");
  }
  const runtimeMatch = PROOF_RUNTIME_PATTERN.exec(proof.runtime ?? "");
  if (!runtimeMatch) {
    errors.push("proof runtime must record iOS <version> (<device model>)");
  }
  if (errors.length > 0) fail(`route proof validation failed: ${errors.join("; ")}`);
  return runtimeMatch;
}

function validateBuildReport(build) {
  const errors = [];
  if (!isObject(build)) fail("build report must be an object");
  if (build.schemaVersion !== 1) errors.push("build schemaVersion must be 1");
  if (build.kind !== "moui-sun-ios-build") {
    errors.push("build kind must be moui-sun-ios-build");
  }
  if (build.status !== "passed") {
    errors.push(`build status must be passed, got ${build.status}`);
  }
  if (!XCODE_PATTERN.test(build.xcode ?? "")) {
    errors.push("build.xcode must record an observed Xcode version");
  }
  if (!SDK_PATTERN.test(build.sdk ?? "")) {
    errors.push("build.sdk must record an observed iphonesimulator SDK version");
  }
  if (errors.length > 0) fail(`iOS build validation failed: ${errors.join("; ")}`);
}

function validateDeviceReport(device) {
  const errors = [];
  if (!isObject(device)) fail("simulator device report must be an object");
  if (device.schemaVersion !== 1) errors.push("device schemaVersion must be 1");
  if (device.kind !== "moui-sun-ios-simulator-device") {
    errors.push("device kind must be moui-sun-ios-simulator-device");
  }
  for (const key of ["simulatorUdid", "runtimeIdentifier", "deviceName"]) {
    if (!nonEmptyString(device[key])) {
      errors.push(`device.${key} must record the observed simulator metadata`);
    }
  }
  if (errors.length > 0) fail(`simulator device validation failed: ${errors.join("; ")}`);
}

export function finalizeCapabilityReport({
  capabilitiesRun1Path,
  capabilitiesRun2Path,
  proofPath,
  buildPath,
  devicePath,
  outputPath,
}) {
  const bytes1 = readFileSync(capabilitiesRun1Path);
  const bytes2 = readFileSync(capabilitiesRun2Path);
  if (!bytes1.equals(bytes2)) {
    fail(
      "capability report bytes differ between the two simulator launch runs",
    );
  }
  let raw;
  try {
    raw = JSON.parse(bytes1.toString("utf8"));
  } catch (error) {
    fail(`raw capability report is not valid JSON: ${error.message}`);
  }
  const rawValidation = validateCapabilityReport(raw, {
    allowRawRuntime: true,
  });
  if (rawValidation.errors.length > 0) {
    fail(
      `raw capability report validation failed: ${rawValidation.errors.join("; ")}`,
    );
  }
  if (
    raw.runtime.platform !== "ios-simulator-capability-run" ||
    raw.status === "skipped"
  ) {
    fail("raw capability report did not execute on the iOS simulator");
  }
  for (const key of METADATA_KEYS) {
    if (raw.runtime[key] !== "") {
      fail(`raw capability report runtime.${key} must be filled by the runner, not the app`);
    }
  }
  if (raw.repeat.runnerTwoLaunchReportsEqual !== false) {
    fail("raw capability report must leave runnerTwoLaunchReportsEqual false for the runner");
  }

  const proof = readJson(proofPath, "route proof report");
  const runtimeMatch = validateProofReport(proof);
  const build = readJson(buildPath, "iOS build report");
  validateBuildReport(build);
  const device = readJson(devicePath, "simulator device report");
  validateDeviceReport(device);

  if (!Number.isInteger(raw.runtime.coreTextStatus) ||
      raw.runtime.coreTextStatus !== proof.coreTextStatus) {
    fail(
      `capability CoreText status ${raw.runtime.coreTextStatus} differs from route proof coreTextStatus ${proof.coreTextStatus}`,
    );
  }

  const finalReport = structuredClone(raw);
  finalReport.runtime.xcode = build.xcode;
  finalReport.runtime.sdk = build.sdk;
  finalReport.runtime.iosRuntime = `iOS ${runtimeMatch[1]}`;
  finalReport.runtime.device = device.deviceName;
  finalReport.runtime.deviceModel = runtimeMatch[2];
  finalReport.runtime.simulatorUdid = device.simulatorUdid;
  finalReport.runtime.runtimeIdentifier = device.runtimeIdentifier;
  finalReport.repeat.runnerTwoLaunchReportsEqual = true;

  const finalValidation = validateCapabilityReport(finalReport);
  if (finalValidation.errors.length > 0) {
    fail(
      `final capability report validation failed: ${finalValidation.errors.join("; ")}`,
    );
  }
  mkdirSync(dirname(resolve(outputPath)), { recursive: true });
  writeFileSync(outputPath, `${JSON.stringify(finalReport, null, 2)}\n`);
  return finalReport;
}

function parseArgs(argv) {
  const options = {
    capabilitiesRun1Path: null,
    capabilitiesRun2Path: null,
    proofPath: null,
    buildPath: null,
    devicePath: null,
    outputPath: null,
  };
  const keys = {
    "--capabilities-run1": "capabilitiesRun1Path",
    "--capabilities-run2": "capabilitiesRun2Path",
    "--proof": "proofPath",
    "--build": "buildPath",
    "--device": "devicePath",
    "--out": "outputPath",
  };
  for (let index = 0; index < argv.length; index += 1) {
    const key = keys[argv[index]];
    if (!key || argv[index + 1] === undefined) {
      throw new Error(`unrecognized argument: ${argv[index]}`);
    }
    options[key] = argv[index + 1];
    index += 1;
  }
  for (const [key, value] of Object.entries(options)) {
    if (!value) {
      throw new Error(
        `usage: finalize-capability-report.mjs --capabilities-run1 <json> --capabilities-run2 <json> --proof <json> --build <json> --device <json> --out <json> (missing ${key})`,
      );
    }
  }
  return options;
}

export function runCli(argv = process.argv.slice(2)) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  let report;
  try {
    report = finalizeCapabilityReport(options);
  } catch (error) {
    console.error(`iOS capability report finalization failed: ${error.message}`);
    return 1;
  }
  console.log(
    `Finalized iOS capability report: status=${report.status} observed=${report.summary.observed} partial=${report.summary.partial} unsupported=${report.summary.unsupported} skipped=${report.summary.skipped}`,
  );
  console.log(
    `  runtime=${report.runtime.iosRuntime} device=${report.runtime.device} (${report.runtime.deviceModel}) xcode=${report.runtime.xcode} sdk=${report.runtime.sdk}`,
  );
  console.log(
    `  scale=${report.runtime.scale} logical=${report.runtime.logicalWidth}x${report.runtime.logicalHeight} orientation=${report.runtime.orientation} coreTextStatus=${report.runtime.coreTextStatus}`,
  );
  console.log(
    `  repeat sceneChecksumsEqualAcrossFreshRenderers=${report.repeat.sceneChecksumsEqualAcrossFreshRenderers} runnerTwoLaunchReportsEqual=${report.repeat.runnerTwoLaunchReportsEqual}`,
  );
  for (const entry of report.capabilities) {
    console.log(
      `  ${entry.id}: ${entry.status} checksum=${entry.sceneChecksum} nonClear=${entry.nonClearPixels} probes=${entry.probes.length} repeatEqual=${entry.repeatEqual}`,
    );
  }
  return 0;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  process.exitCode = runCli();
}
