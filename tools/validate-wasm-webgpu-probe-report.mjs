#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const REPORT_SCHEMA_VERSION = 1;
export const REPORT_KIND = "moui-sun-wasm-webgpu-probe";
export const EVIDENCE_BOUNDARY =
  "webgpu-unavailable-headless-chrome-not-hardware-gpu";
export const EVIDENCE_BOUNDARY_PASSED =
  "webgpu-headless-swiftshader-vulkan-software-adapter-not-hardware-gpu-not-physical-browser-L3";
export const PROBE_LABEL =
  "navigator.gpu+requestAdapter+shader+offscreen-readback";
export const READBACK_WIDTH = 4;
export const READBACK_HEIGHT = 4;
export const READBACK_BYTE_COUNT = READBACK_WIDTH * READBACK_HEIGHT * 4;
export const SYSTEM_BROWSER_CANDIDATES = Object.freeze([
  "google-chrome",
  "google-chrome-stable",
  "chromium",
  "chromium-browser",
  "chrome",
]);
export const REQUIRED_SKIP_SEARCHES = Object.freeze([
  "google-chrome",
  "chromium",
  "chromium-browser",
  "chrome",
]);
export const UNAVAILABLE_STAGES = Object.freeze([
  "navigator.gpu",
  "requestAdapter",
  "requestDevice",
  "queue",
  "createBuffer",
  "writeBuffer",
  "mapAsync",
  "getMappedRange",
  "unmap",
  "readback-mismatch",
  "checksum-mismatch",
]);

const isRecord = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const isNonEmptyString = value =>
  typeof value === "string" && value.trim().length > 0;

const hasValidDate = value =>
  isNonEmptyString(value) && Number.isFinite(Date.parse(value));

export const readbackPatternBytes = () => {
  const bytes = new Uint8Array(READBACK_BYTE_COUNT);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = index % 4 === 0 || index % 4 === 3 ? 255 : 0;
  }
  return bytes;
};

export const fnv1a64 = bytes => {
  let hash = 0xcbf29ce484222325n;
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return hash.toString();
};

export const EXPECTED_READBACK_CHECKSUM = fnv1a64(readbackPatternBytes());

export const WRITEBUFFER_PATTERN = Object.freeze([
  0xde, 0xad, 0xbe, 0xef, 0x00, 0x01, 0x02, 0x03,
  0x10, 0x20, 0x30, 0x40, 0x50, 0x60, 0x70, 0x80,
  0xff, 0xfe, 0xfd, 0xfc, 0x7f, 0x01, 0xa5, 0x5a,
  0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x03, 0x04,
]);

export const WRITEBUFFER_BYTE_COUNT = WRITEBUFFER_PATTERN.length;

export const EXPECTED_WRITEBUFFER_CHECKSUM = fnv1a64(WRITEBUFFER_PATTERN);

export const writeBufferPatternBytes = () => Uint8Array.from(WRITEBUFFER_PATTERN);
export const DEFAULT_REPORT_PATH = "artifacts/wasm-webgpu-probe/report.json";


const validateCommon = (report, errors) => {
  if (!isRecord(report)) {
    errors.push("report must be a JSON object");
    return false;
  }
  if (report.schemaVersion !== REPORT_SCHEMA_VERSION) {
    errors.push(`report.schemaVersion must be ${REPORT_SCHEMA_VERSION}`);
  }
  if (report.kind !== REPORT_KIND) {
    errors.push(`report.kind must be "${REPORT_KIND}"`);
  }
  if (!["passed", "unavailable", "skipped", "failed"].includes(report.status)) {
    errors.push(
      'report.status must be "passed", "unavailable", "skipped", or "failed"',
    );
  }
  const expectedBoundary =
    report.status === "passed" ? EVIDENCE_BOUNDARY_PASSED : EVIDENCE_BOUNDARY;
  if (report.evidenceBoundary !== expectedBoundary) {
    errors.push(`report.evidenceBoundary must be "${expectedBoundary}"`);
  }
  if (!hasValidDate(report.generatedAt)) {
    errors.push("report.generatedAt must be an ISO-8601 timestamp");
  }
  if (report.probe !== PROBE_LABEL) {
    errors.push(`report.probe must be "${PROBE_LABEL}"`);
  }
  if (!isRecord(report.browser)) {
    errors.push("report.browser must be an object");
    return true;
  }
  return true;
};

const validateBrowserSearches = (browser, errors) => {
  if (!Array.isArray(browser.searched) || browser.searched.length === 0) {
    errors.push("report.browser.searched must be a non-empty array");
    return;
  }
  for (const candidate of REQUIRED_SKIP_SEARCHES) {
    if (!browser.searched.includes(candidate)) {
      errors.push(`report.browser.searched must include "${candidate}"`);
    }
  }
};

const validateLaunchedBrowser = (browser, errors) => {
  for (const key of [
    "binary",
    "binaryPath",
    "binaryVersion",
    "version",
    "userAgent",
    "headlessFlag",
  ]) {
    if (!isNonEmptyString(browser[key])) {
      errors.push(`report.browser.${key} must be a non-empty string`);
    }
  }
  if (
    isNonEmptyString(browser.binary) &&
    !SYSTEM_BROWSER_CANDIDATES.includes(browser.binary)
  ) {
    errors.push(
      `report.browser.binary must be one of ${SYSTEM_BROWSER_CANDIDATES.join(", ")}`,
    );
  }
  if (browser.headless !== true) {
    errors.push("report.browser.headless must be true");
  }
  if (browser.remoteDebugging !== true) {
    errors.push("report.browser.remoteDebugging must be true");
  }
  if (!["--headless", "--headless=new"].includes(browser.headlessFlag)) {
    errors.push(
      'report.browser.headlessFlag must be "--headless" or "--headless=new"',
    );
  }
  if (
    !Number.isInteger(browser.remoteDebuggingPort) ||
    browser.remoteDebuggingPort < 1 ||
    browser.remoteDebuggingPort > 65535
  ) {
    errors.push(
      "report.browser.remoteDebuggingPort must be an integer in 1..65535",
    );
  }
  if (
    isNonEmptyString(browser.userAgent) &&
    !/(?:Headless)?Chrome|Chromium/i.test(browser.userAgent)
  ) {
    errors.push("report.browser.userAgent must identify Chrome or Chromium");
  }
  if (
    !Array.isArray(browser.launchArgs) ||
    browser.launchArgs.length === 0 ||
    !browser.launchArgs.every(value => isNonEmptyString(value))
  ) {
    errors.push("report.browser.launchArgs must be a non-empty string array");
  } else {
    if (!browser.launchArgs.includes("--enable-unsafe-swiftshader")) {
      errors.push(
        "report.browser.launchArgs must include --enable-unsafe-swiftshader",
      );
    }
    if (browser.launchArgs.includes("--disable-gpu")) {
      errors.push(
        "report.browser.launchArgs must not include --disable-gpu (it would suppress the probe)",
      );
    }
  }
  validateBrowserSearches(browser, errors);
};

const validatePage = (report, errors) => {
  if (!isRecord(report.page)) {
    errors.push("report.page must be an object");
    return;
  }
  if (typeof report.page.secureContext !== "boolean") {
    errors.push("report.page.secureContext must be a boolean");
  }
  if (typeof report.page.hasGpu !== "boolean") {
    errors.push("report.page.hasGpu must be a boolean");
  }
  if (!["object", "undefined"].includes(report.page.gpuType)) {
    errors.push('report.page.gpuType must be "object" or "undefined"');
  }
};

const validateAttempts = (report, errors) => {
  if (!Array.isArray(report.attempts) || report.attempts.length === 0) {
    errors.push("report.attempts must be a non-empty array");
    return;
  }
  for (const [index, attempt] of report.attempts.entries()) {
    if (!isRecord(attempt)) {
      errors.push(`report.attempts[${index}] must be an object`);
      continue;
    }
    if (!["default", "low-power"].includes(attempt.powerPreference)) {
      errors.push(
        `report.attempts[${index}].powerPreference must be "default" or "low-power"`,
      );
    }
    if (typeof attempt.adapterFound !== "boolean") {
      errors.push(`report.attempts[${index}].adapterFound must be a boolean`);
    }
  }
};

const validatePassed = (report, errors) => {
  validateLaunchedBrowser(report.browser, errors);
  validatePage(report, errors);
  validateAttempts(report, errors);
  if (report.page.hasGpu !== true) {
    errors.push("passed probe requires page.hasGpu to be true");
  }
  if (!report.attempts.some(attempt => attempt.adapterFound === true)) {
    errors.push("passed probe requires at least one adapterFound attempt");
  }
  if (!isRecord(report.adapter)) {
    errors.push("passed probe requires report.adapter to be an object");
  } else {
    if (typeof report.adapter.isFallbackAdapter !== "boolean") {
      errors.push("report.adapter.isFallbackAdapter must be a boolean");
    }
    if (!Array.isArray(report.adapter.features)) {
      errors.push("report.adapter.features must be an array");
    }
    if (!Number.isInteger(report.adapter.limitsCount)) {
      errors.push("report.adapter.limitsCount must be an integer");
    }
  }
  if (report.device?.present !== true) {
    errors.push("passed probe requires report.device.present to be true");
  }
  validateWriteBufferEvidence(report, errors);
  if (report.shader?.compiled !== true || report.shader?.pipelineCreated !== true) {
    errors.push(
      "passed probe requires shader.compiled and shader.pipelineCreated to be true",
    );
  }
  const readback = report.readback;
  if (!isRecord(readback)) {
    errors.push("passed probe requires report.readback to be an object");
    return;
  }
  if (
    readback.width !== READBACK_WIDTH ||
    readback.height !== READBACK_HEIGHT ||
    readback.byteCount !== READBACK_BYTE_COUNT
  ) {
    errors.push(
      `report.readback must be ${READBACK_WIDTH}x${READBACK_HEIGHT} (${READBACK_BYTE_COUNT} bytes)`,
    );
  }
  if (readback.allRed !== true) {
    errors.push("report.readback.allRed must be true");
  }
  const decoded =
    typeof readback.bytesBase64 === "string"
      ? Buffer.from(readback.bytesBase64, "base64")
      : null;
  if (!decoded || decoded.toString("base64") !== readback.bytesBase64) {
    errors.push("report.readback.bytesBase64 must be canonical base64");
  } else if (
    Buffer.compare(Buffer.from(readbackPatternBytes()), decoded) !== 0
  ) {
    errors.push(
      "report.readback bytes must equal the deterministic red clear pattern",
    );
  } else if (readback.checksum !== fnv1a64(decoded)) {
    errors.push("report.readback.checksum must match its decoded bytes");
  }
  if (readback.checksum !== EXPECTED_READBACK_CHECKSUM) {
    errors.push(
      `report.readback.checksum must equal "${EXPECTED_READBACK_CHECKSUM}"`,
    );
  }
};

const validateWriteBufferEvidence = (report, errors) => {
  const writeBuffer = report.writeBuffer;
  if (!isRecord(writeBuffer)) {
    errors.push("passed probe requires report.writeBuffer to be an object");
    return;
  }
  if (writeBuffer.byteOffset !== 0) {
    errors.push("report.writeBuffer.byteOffset must be 0");
  }
  if (writeBuffer.byteCount !== WRITEBUFFER_BYTE_COUNT) {
    errors.push(
      `report.writeBuffer.byteCount must be ${WRITEBUFFER_BYTE_COUNT}`,
    );
  }
  if (writeBuffer.byteIdentical !== true) {
    errors.push("report.writeBuffer.byteIdentical must be true");
  }
  const decoded =
    typeof writeBuffer.bytesBase64 === "string"
      ? Buffer.from(writeBuffer.bytesBase64, "base64")
      : null;
  if (!decoded || decoded.toString("base64") !== writeBuffer.bytesBase64) {
    errors.push("report.writeBuffer.bytesBase64 must be canonical base64");
  } else if (Buffer.compare(Buffer.from(writeBufferPatternBytes()), decoded) !== 0) {
    errors.push(
      "report.writeBuffer bytes must equal the deterministic writeBuffer pattern",
    );
  } else if (writeBuffer.checksum !== fnv1a64(decoded)) {
    errors.push("report.writeBuffer.checksum must match its decoded bytes");
  }
  if (writeBuffer.checksum !== EXPECTED_WRITEBUFFER_CHECKSUM) {
    errors.push(
      `report.writeBuffer.checksum must equal "${EXPECTED_WRITEBUFFER_CHECKSUM}"`,
    );
  }
  if (writeBuffer.expectedChecksum !== EXPECTED_WRITEBUFFER_CHECKSUM) {
    errors.push(
      `report.writeBuffer.expectedChecksum must equal "${EXPECTED_WRITEBUFFER_CHECKSUM}"`,
    );
  }
};

const validateUnavailable = (report, errors) => {
  validateLaunchedBrowser(report.browser, errors);
  validatePage(report, errors);
  if (!UNAVAILABLE_STAGES.includes(report.unavailableStage)) {
    errors.push(
      `report.unavailableStage must be one of ${UNAVAILABLE_STAGES.join(", ")}`,
    );
  }
  if (!isNonEmptyString(report.unavailableReason)) {
    errors.push("report.unavailableReason must explain the unavailability");
  }
  if (report.unavailableStage === "navigator.gpu" && report.page.hasGpu !== false) {
    errors.push('unavailableStage "navigator.gpu" requires page.hasGpu false');
  }
  if (report.unavailableStage === "requestAdapter") {
    validateAttempts(report, errors);
    if (report.attempts.some(attempt => attempt.adapterFound === true)) {
      errors.push(
        'unavailableStage "requestAdapter" requires no adapterFound attempt',
      );
    }
  }
  for (const key of ["readback", "shader", "writeBuffer"]) {
    if (report[key] !== undefined) {
      errors.push(
        `report.${key} must be absent from an unavailable probe (no ${key} was observed)`,
      );
    }
  }
  if (
    ["queue", "createBuffer", "writeBuffer", "mapAsync", "getMappedRange", "unmap", "readback-mismatch", "checksum-mismatch"].includes(report.unavailableStage) &&
    !isRecord(report.adapter)
  ) {
    errors.push(
      `unavailableStage "${report.unavailableStage}" requires report.adapter to be an object`,
    );
  }
  if (
    ["queue", "createBuffer", "writeBuffer", "mapAsync", "getMappedRange", "unmap", "readback-mismatch", "checksum-mismatch"].includes(report.unavailableStage)
  ) {
    if (!Array.isArray(report.attempts) || report.attempts.length === 0) {
      errors.push("report.attempts must be a non-empty array");
    } else if (!report.attempts.some(attempt => attempt.adapterFound === true)) {
      errors.push(
        `unavailableStage "${report.unavailableStage}" requires an adapterFound attempt`,
      );
    }
  }
};

const validateSkipped = (report, errors) => {
  if (report.skipCode !== "no-system-browser-binary") {
    errors.push('report.skipCode must be "no-system-browser-binary"');
  }
  if (
    !isNonEmptyString(report.skipReason) ||
    report.skipReason.length < 40 ||
    !/(Chrome|Chromium)/i.test(report.skipReason) ||
    !/\bPATH\b/i.test(report.skipReason)
  ) {
    errors.push(
      "report.skipReason must explain the missing system Chrome/Chromium binary in PATH",
    );
  }
  const browser = report.browser;
  if (isRecord(browser)) {
    validateBrowserSearches(browser, errors);
    for (const key of [
      "binary",
      "binaryPath",
      "binaryVersion",
      "version",
      "userAgent",
      "headlessFlag",
      "remoteDebuggingPort",
    ]) {
      if (browser[key] !== null) {
        errors.push(`report.browser.${key} must be null for an explicit skip`);
      }
    }
    if (browser.headless !== false || browser.remoteDebugging !== false) {
      errors.push(
        "report.browser.headless and remoteDebugging must be false for an explicit skip",
      );
    }
    if (browser.launchArgs !== null) {
      errors.push("report.browser.launchArgs must be null for an explicit skip");
    }
  }
  for (const key of ["page", "attempts", "adapter", "device", "readback", "shader", "writeBuffer"]) {
    if (report[key] !== undefined) {
      errors.push(`report.${key} must be absent from an explicit skip report`);
    }
  }
};

export function validateWasmWebGpuProbeReport(report) {
  const errors = [];
  if (!validateCommon(report, errors)) {
    return { valid: false, status: null, errors };
  }
  if (report.status === "passed") {
    validatePassed(report, errors);
  } else if (report.status === "unavailable") {
    validateUnavailable(report, errors);
  } else if (report.status === "skipped") {
    validateSkipped(report, errors);
  } else if (report.status === "failed") {
    if (!isNonEmptyString(report.failureReason)) {
      errors.push("report.failureReason must explain the failed probe");
    }
    errors.push("failed WebGPU probe reports are not accepted as evidence");
  }
  return {
    valid: errors.length === 0,
    status: report.status,
    errors,
  };
}

const usage = "Usage: node tools/validate-wasm-webgpu-probe-report.mjs [report.json]";

const runCli = argv => {
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(usage);
    return 0;
  }
  const unknownFlags = argv.filter(value => value.startsWith("-"));
  if (unknownFlags.length > 0 || argv.length > 1) {
    console.error(usage);
    return 1;
  }
  const reportPath = resolve(argv[0] ?? DEFAULT_REPORT_PATH);
  let report;
  try {
    report = JSON.parse(readFileSync(reportPath, "utf8"));
  } catch (error) {
    console.error(`wasm-webgpu-probe-report: ${reportPath}: ${error.message}`);
    return 1;
  }
  const result = validateWasmWebGpuProbeReport(report);
  if (!result.valid) {
    console.error(`wasm-webgpu-probe-report: invalid report at ${reportPath}`);
    for (const error of result.errors) {
      console.error(`  - ${error}`);
    }
    return 1;
  }
  console.log(`wasm-webgpu-probe-report: ${result.status} (valid)`);
  return 0;
};

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : undefined;
const modulePath = fileURLToPath(import.meta.url);

if (invokedPath === modulePath) {
  process.exitCode = runCli(process.argv.slice(2));
}
