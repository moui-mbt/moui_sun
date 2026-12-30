#!/usr/bin/env node

// Fail-closed validation for raw iOS simulator route proof reports. The proof
// app owns the report schema; this validator requires the observed 48x32
// scale-2 CPU/CoreText route fixture, matching nonzero checksums, the top-down
// 96x64 CALayer readback, and an iOS runtime/device string. Repeat reports are
// compared canonically because NSJSONSerialization object key order is not
// guaranteed across launches.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";

const ROUTE_REPORT_KEYS = [
  "schemaVersion",
  "kind",
  "status",
  "runtime",
  "logicalWidth",
  "logicalHeight",
  "scale",
  "presentStatus",
  "coreTextStatus",
  "expectedChecksum",
  "presentedChecksum",
  "readbackChecksum",
  "readbackWidth",
  "readbackHeight",
  "readbackOrientation",
];
const ROUTE_SKIP_KEYS = [
  "schemaVersion",
  "kind",
  "status",
  "reason",
  "evidenceBoundary",
];
const ROUTE_EMPTY_BOUNDARY =
  "compile-and-simulator-route-not-physical-device-L3";
const EXPECTED_ROUTE_CHECKSUM = "2412021406753178770";
const ROUTE_RUNTIME_PATTERN = /^iOS\s+(\d+(?:\.\d+)*)\s+\(([^)]+)\)$/;
const CHECKSUM_PATTERN = /^(?:0|[1-9][0-9]*)$/;
const SKIP_PREREQUISITE =
  /\b(?:macOS|Xcode|CoreSimulator|xcrun|simulator|runtime|device|build)\b/i;
const SKIP_UNAVAILABLE =
  /\b(?:unavailable|not available|no available|requires|missing|skipped|not found)\b/i;

const isObject = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export function canonicalJsonValue(value) {
  if (Array.isArray(value)) return value.map(canonicalJsonValue);
  if (isObject(value)) {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map(key => [key, canonicalJsonValue(value[key])]),
    );
  }
  return value;
}

export function canonicalJson(value) {
  return JSON.stringify(canonicalJsonValue(value));
}

export function validateIosRouteReport(report) {
  const errors = [];
  if (!isObject(report)) {
    return {
      errors: ["iOS route proof report must be a JSON object"],
      runtimeMatch: null,
    };
  }
  const keys = Object.keys(report);
  if (report.schemaVersion !== 1) {
    errors.push("proof schemaVersion must be 1");
  }
  if (report.kind !== "moui-sun-ios-simulator-proof") {
    errors.push("proof kind must be moui-sun-ios-simulator-proof");
  }
  if (report.status === "skipped") {
    if (!isDeepStrictEqual(keys, ROUTE_SKIP_KEYS)) {
      errors.push(
        `skipped proof keys/order must be exactly ${ROUTE_SKIP_KEYS.join(",")}, got ${keys.join(",")}`,
      );
    }
    if (report.evidenceBoundary !== ROUTE_EMPTY_BOUNDARY) {
      errors.push(
        `skipped proof evidenceBoundary must be exactly ${ROUTE_EMPTY_BOUNDARY}`,
      );
    }
    const reason = typeof report.reason === "string" ? report.reason : "";
    if (!reason.startsWith("SKIP:") || reason.slice(5).trim().length === 0) {
      errors.push("skipped proof must carry an explicit non-empty SKIP: reason");
    } else if (
      !SKIP_PREREQUISITE.test(reason) ||
      !SKIP_UNAVAILABLE.test(reason)
    ) {
      errors.push(
        "skipped proof reason must identify an unavailable simulator/Xcode prerequisite",
      );
    }
    return { errors, runtimeMatch: null };
  }
  if (
    keys.length !== ROUTE_REPORT_KEYS.length ||
    !isDeepStrictEqual([...keys].sort(), [...ROUTE_REPORT_KEYS].sort())
  ) {
    errors.push(
      `route proof keys must be exactly ${ROUTE_REPORT_KEYS.join(",")}, got ${keys.join(",")}`,
    );
  }
  if (report.status !== "passed") {
    errors.push(`proof status must be passed, got ${report.status ?? "missing"}`);
  }
  if (report.logicalWidth !== 48 || report.logicalHeight !== 32 || report.scale !== 2) {
    errors.push("proof must observe the shared 48x32 scale-2 route fixture");
  }
  if (report.presentStatus !== 0) {
    errors.push(`proof presentStatus must be 0, got ${report.presentStatus ?? "missing"}`);
  }
  if (!Number.isInteger(report.coreTextStatus) || report.coreTextStatus !== 0) {
    errors.push(`proof coreTextStatus must be 0, got ${report.coreTextStatus ?? "missing"}`);
  }
  if (
    !CHECKSUM_PATTERN.test(report.expectedChecksum ?? "") ||
    !CHECKSUM_PATTERN.test(report.presentedChecksum ?? "") ||
    !CHECKSUM_PATTERN.test(report.readbackChecksum ?? "") ||
    report.expectedChecksum !== report.presentedChecksum ||
    report.expectedChecksum !== report.readbackChecksum ||
    report.expectedChecksum !== EXPECTED_ROUTE_CHECKSUM ||
    report.readbackChecksum === "0"
  ) {
    errors.push(
      `proof expected checksum must be the fixed Sun CPU baseline ${EXPECTED_ROUTE_CHECKSUM}, and presented/CALayer readback checksums must match it`,
    );
  }
  if (report.readbackWidth !== 96 || report.readbackHeight !== 64) {
    errors.push("proof CALayer readback must be 96x64 physical pixels");
  }
  if (report.readbackOrientation !== "top-down") {
    errors.push("proof layer readback orientation must be top-down");
  }
  const runtimeMatch = ROUTE_RUNTIME_PATTERN.exec(report.runtime ?? "");
  if (!runtimeMatch) {
    errors.push("proof runtime must record iOS <version> (<device model>)");
  }
  return { errors, runtimeMatch };
}

function readReport(path, label) {
  if (!existsSync(path)) {
    throw new Error(`${label} does not exist: ${path}`);
  }
  let report;
  try {
    report = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(`${label} is not valid JSON: ${error.message}`);
  }
  return report;
}

export function parseArgs(argv) {
  const args = { reportPath: null, repeatPath: null };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--repeat") {
      if (args.repeatPath !== null) {
        throw new Error("--repeat may be supplied only once");
      }
      if (argv[index + 1] === undefined) {
        throw new Error("--repeat requires a path");
      }
      args.repeatPath = argv[index + 1];
      index += 1;
    } else if (!arg.startsWith("--") && args.reportPath === null) {
      args.reportPath = arg;
    } else {
      throw new Error(`unrecognized argument: ${arg}`);
    }
  }
  if (!args.reportPath) {
    throw new Error(
      "usage: validate-ios-route-report.mjs <route-report.json> [--repeat <repeat-route-report.json>]",
    );
  }
  return args;
}

export function runCli(argv = process.argv.slice(2)) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  let report;
  let repeatReport = null;
  const errors = [];
  try {
    report = readReport(resolve(args.reportPath), "iOS route proof report");
  } catch (error) {
    console.error(error.message);
    return 1;
  }
  const validation = validateIosRouteReport(report);
  errors.push(...validation.errors);
  if (args.repeatPath !== null) {
    try {
      repeatReport = readReport(resolve(args.repeatPath), "repeat iOS route proof report");
      errors.push(...validateIosRouteReport(repeatReport).errors);
      if (canonicalJson(report) !== canonicalJson(repeatReport)) {
        errors.push("repeat route proof reports are not canonically identical");
      }
    } catch (error) {
      errors.push(error.message);
    }
  }
  if (errors.length > 0) {
    for (const error of errors) console.error(`invalid: ${error}`);
    return 1;
  }
  if (report.status === "skipped") {
    console.log(
      `iOS route proof report valid: status=skipped reason=${report.reason}${repeatReport ? " repeat=identical" : ""}`,
    );
  } else {
    console.log(
      `iOS route proof report valid: status=passed runtime=${report.runtime} checksums=${report.expectedChecksum} readback=${report.readbackWidth}x${report.readbackHeight}${repeatReport ? " repeat=identical" : ""}`,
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
