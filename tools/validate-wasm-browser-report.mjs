#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const REPORT_SCHEMA_VERSION = 1;
export const REPORT_KIND = "moui-sun-wasm-browser-smoke";
export const EVIDENCE_BOUNDARY = "real-browser-canvas2d-dom-not-webgpu";
export const SCENE_LABEL = "rect+rounded_rect+linear_gradient+rgba_image+text";
export const PRESENTER_ROUTE =
  "WebHostSurface -> WebCpuRenderer -> Canvas2D putImageData/getImageData";
export const EXPECTED_SCENE_WIDTH = 96;
export const EXPECTED_SCENE_HEIGHT = 64;
export const EXPECTED_PIXEL_COUNT =
  EXPECTED_SCENE_WIDTH * EXPECTED_SCENE_HEIGHT;
export const EXPECTED_RGBA_BYTE_COUNT = EXPECTED_PIXEL_COUNT * 4;
export const EXPECTED_SCENE_CHECKSUM = "2412021406753178770";
export const EXPECTED_FONT_BYTE_COUNT = 692;
export const EXPECTED_FONT_ASSET_HASH = "11354955149119404786";
export const EXPECTED_IMAGE_BYTE_COUNT = 144;
export const EXPECTED_IMAGE_ASSET_HASH = "5414543918483125521";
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
export const DEFAULT_REPORT_PATH = "artifacts/wasm-browser-smoke/report.json";

const isRecord = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const isNonEmptyString = value =>
  typeof value === "string" && value.trim().length > 0;

const isNonNegativeInteger = value =>
  Number.isInteger(value) && value >= 0;

const isPositiveInteger = value => Number.isInteger(value) && value > 0;

const hasValidDate = value =>
  isNonEmptyString(value) && Number.isFinite(Date.parse(value));

const validateCommon = (report, errors) => {
  if (!isRecord(report)) {
    errors.push("report must be a JSON object");
    return false;
  }
  if (report.schemaVersion !== REPORT_SCHEMA_VERSION) {
    errors.push(
      `report.schemaVersion must be ${REPORT_SCHEMA_VERSION}`,
    );
  }
  if (report.kind !== REPORT_KIND) {
    errors.push(`report.kind must be "${REPORT_KIND}"`);
  }
  if (!["passed", "skipped", "failed"].includes(report.status)) {
    errors.push('report.status must be "passed", "skipped", or "failed"');
  }
  if (report.evidenceBoundary !== EVIDENCE_BOUNDARY) {
    errors.push(`report.evidenceBoundary must be "${EVIDENCE_BOUNDARY}"`);
  }
  if (!hasValidDate(report.generatedAt)) {
    errors.push("report.generatedAt must be an ISO-8601 timestamp");
  }
  if (report.scene !== SCENE_LABEL) {
    errors.push(`report.scene must be "${SCENE_LABEL}"`);
  }
  if (report.target !== "wasm-gc") {
    errors.push('report.target must be "wasm-gc"');
  }
  if (report.presenterRoute !== PRESENTER_ROUTE) {
    errors.push(`report.presenterRoute must be "${PRESENTER_ROUTE}"`);
  }
  if (
    !isRecord(report.sceneSize) ||
    report.sceneSize.width !== EXPECTED_SCENE_WIDTH ||
    report.sceneSize.height !== EXPECTED_SCENE_HEIGHT
  ) {
    errors.push(
      `report.sceneSize must be { width: ${EXPECTED_SCENE_WIDTH}, height: ${EXPECTED_SCENE_HEIGHT} }`,
    );
  }
  if (report.pixelCount !== EXPECTED_PIXEL_COUNT) {
    errors.push(`report.pixelCount must be ${EXPECTED_PIXEL_COUNT}`);
  }
  if (report.rgbaByteCount !== EXPECTED_RGBA_BYTE_COUNT) {
    errors.push(`report.rgbaByteCount must be ${EXPECTED_RGBA_BYTE_COUNT}`);
  }
  if (!isRecord(report.paths)) {
    errors.push("report.paths must be an object");
  } else {
    for (const key of [
      "artifact",
      "runtime",
      "page",
      "module",
      "assetsDir",
      "report",
      "summary",
    ]) {
      if (!isNonEmptyString(report.paths[key])) {
        errors.push(`report.paths.${key} must be a non-empty string`);
      }
    }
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

const validatePassed = (report, errors) => {
  const browser = report.browser;
  if (!isRecord(browser)) {
    errors.push("report.browser must be an object");
  } else {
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
    if (
      !["--headless", "--headless=new"].includes(browser.headlessFlag)
    ) {
      errors.push(
        'report.browser.headlessFlag must be "--headless" or "--headless=new"',
      );
    }
    if (
      !isPositiveInteger(browser.remoteDebuggingPort) ||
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
    validateBrowserSearches(browser, errors);
  }

  const native = report.nativeReference;
  if (!isRecord(native)) {
    errors.push("report.nativeReference must be an object");
  } else {
    if (native.target !== "native") {
      errors.push('report.nativeReference.target must be "native"');
    }
    if (
      native.width !== EXPECTED_SCENE_WIDTH ||
      native.height !== EXPECTED_SCENE_HEIGHT
    ) {
      errors.push(
        `report.nativeReference dimensions must be ${EXPECTED_SCENE_WIDTH}x${EXPECTED_SCENE_HEIGHT}`,
      );
    }
    if (native.checksum !== EXPECTED_SCENE_CHECKSUM) {
      errors.push(
        `report.nativeReference.checksum must be "${EXPECTED_SCENE_CHECKSUM}"`,
      );
    }
  }

  const checksums = report.checksums;
  if (!isRecord(checksums)) {
    errors.push("report.checksums must be an object");
  } else {
    for (const key of [
      "expected",
      "wasmReported",
      "presented",
      "readback",
      "repeatWasmReported",
      "repeatPresented",
      "repeatReadback",
    ]) {
      if (checksums[key] !== EXPECTED_SCENE_CHECKSUM) {
        errors.push(
          `report.checksums.${key} must equal "${EXPECTED_SCENE_CHECKSUM}"`,
        );
      }
    }
  }

  const repeat = report.repeatStability;
  if (!isRecord(repeat)) {
    errors.push("report.repeatStability must be an object");
  } else {
    if (repeat.runs !== 2) {
      errors.push("report.repeatStability.runs must be 2");
    }
    if (repeat.stable !== true) {
      errors.push("report.repeatStability.stable must be true");
    }
    if (repeat.presentedBytesIdentical !== true) {
      errors.push(
        "report.repeatStability.presentedBytesIdentical must be true",
      );
    }
    if (repeat.readbackBytesIdentical !== true) {
      errors.push("report.repeatStability.readbackBytesIdentical must be true");
    }
  }

  const assets = report.assets;
  if (!isRecord(assets) || !isRecord(assets.font) || !isRecord(assets.image)) {
    errors.push("report.assets must contain font and image objects");
  } else {
    if (
      assets.font.key !== "smoke-font.ttf" ||
      assets.font.byteCount !== EXPECTED_FONT_BYTE_COUNT ||
      assets.font.hash !== EXPECTED_FONT_ASSET_HASH
    ) {
      errors.push(
        `report.assets.font must be { key: "smoke-font.ttf", byteCount: ${EXPECTED_FONT_BYTE_COUNT}, hash: "${EXPECTED_FONT_ASSET_HASH}" }`,
      );
    }
    if (
      assets.image.key !== "smoke-image.rgba" ||
      assets.image.byteCount !== EXPECTED_IMAGE_BYTE_COUNT ||
      assets.image.hash !== EXPECTED_IMAGE_ASSET_HASH
    ) {
      errors.push(
        `report.assets.image must be { key: "smoke-image.rgba", byteCount: ${EXPECTED_IMAGE_BYTE_COUNT}, hash: "${EXPECTED_IMAGE_ASSET_HASH}" }`,
      );
    }
  }

  const bridge = report.bridge;
  if (!isRecord(bridge)) {
    errors.push("report.bridge must be an object");
  } else {
    if (bridge.fontAssetHash !== EXPECTED_FONT_ASSET_HASH) {
      errors.push(
        `report.bridge.fontAssetHash must be "${EXPECTED_FONT_ASSET_HASH}"`,
      );
    }
    if (bridge.imageAssetHash !== EXPECTED_IMAGE_ASSET_HASH) {
      errors.push(
        `report.bridge.imageAssetHash must be "${EXPECTED_IMAGE_ASSET_HASH}"`,
      );
    }
    if (bridge.fallbackFontHash !== EXPECTED_FONT_ASSET_HASH) {
      errors.push(
        `report.bridge.fallbackFontHash must be "${EXPECTED_FONT_ASSET_HASH}"`,
      );
    }
    if (bridge.bridgeEnabled !== true) {
      errors.push("report.bridge.bridgeEnabled must be true");
    }
    if (bridge.presentCount !== 1) {
      errors.push("report.bridge.presentCount must be 1");
    }
    if (bridge.repeatPresentCount !== 1) {
      errors.push("report.bridge.repeatPresentCount must be 1");
    }
  }

  const canvas = report.canvas;
  if (!isRecord(canvas)) {
    errors.push("report.canvas must be an object");
  } else {
    if (canvas.tagName !== "CANVAS") {
      errors.push('report.canvas.tagName must be "CANVAS"');
    }
    if (canvas.domCanvas !== true) {
      errors.push("report.canvas.domCanvas must be true");
    }
    if (canvas.inDom !== true) {
      errors.push("report.canvas.inDom must be true");
    }
    if (canvas.fakeCanvas !== false) {
      errors.push("report.canvas.fakeCanvas must be false");
    }
    if (canvas.contextType !== "2d") {
      errors.push('report.canvas.contextType must be "2d"');
    }
    if (canvas.contextIsCanvasRenderingContext2D !== true) {
      errors.push(
        "report.canvas.contextIsCanvasRenderingContext2D must be true",
      );
    }
    if (
      canvas.width !== EXPECTED_SCENE_WIDTH ||
      canvas.height !== EXPECTED_SCENE_HEIGHT
    ) {
      errors.push(
        `report.canvas dimensions must be ${EXPECTED_SCENE_WIDTH}x${EXPECTED_SCENE_HEIGHT}`,
      );
    }
    if (canvas.putImageDataCalls !== 2) {
      errors.push("report.canvas.putImageDataCalls must be 2");
    }
    if (canvas.putImageDataSmokeCanvasCalls !== 2) {
      errors.push("report.canvas.putImageDataSmokeCanvasCalls must be 2");
    }
    if (canvas.getImageDataCalls !== 2) {
      errors.push("report.canvas.getImageDataCalls must be 2");
    }
    if (canvas.presentedBytesLength !== EXPECTED_RGBA_BYTE_COUNT) {
      errors.push(
        `report.canvas.presentedBytesLength must be ${EXPECTED_RGBA_BYTE_COUNT}`,
      );
    }
    if (canvas.readbackBytesLength !== EXPECTED_RGBA_BYTE_COUNT) {
      errors.push(
        `report.canvas.readbackBytesLength must be ${EXPECTED_RGBA_BYTE_COUNT}`,
      );
    }
  }
};

const validateSkipped = (report, errors) => {
  if (report.skipCode !== "no-system-browser-binary") {
    errors.push(
      'report.skipCode must be "no-system-browser-binary"',
    );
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
  if (!isRecord(browser)) {
    errors.push("report.browser must be an object");
  } else {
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
  }
  for (const key of [
    "nativeReference",
    "checksums",
    "repeatStability",
    "assets",
    "bridge",
    "canvas",
  ]) {
    if (report[key] !== undefined) {
      errors.push(
        `report.${key} must be absent from an explicit skip report`,
      );
    }
  }
};

export function validateWasmBrowserReport(report) {
  const errors = [];
  if (!validateCommon(report, errors)) {
    return { valid: false, status: null, errors };
  }
  if (report.status === "passed") {
    validatePassed(report, errors);
  } else if (report.status === "skipped") {
    validateSkipped(report, errors);
  } else if (report.status === "failed") {
    if (!isNonEmptyString(report.failureReason)) {
      errors.push("report.failureReason must explain the failed run");
    }
    errors.push("failed browser smoke reports are not accepted as evidence");
  }
  return {
    valid: errors.length === 0,
    status: report.status,
    errors,
  };
}

const usage = "Usage: node tools/validate-wasm-browser-report.mjs [report.json]";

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
    console.error(`wasm-browser-report: ${reportPath}: ${error.message}`);
    return 1;
  }
  const result = validateWasmBrowserReport(report);
  if (!result.valid) {
    console.error(`wasm-browser-report: invalid report at ${reportPath}`);
    for (const error of result.errors) {
      console.error(`  - ${error}`);
    }
    return 1;
  }
  console.log(`wasm-browser-report: ${result.status} (valid)`);
  return 0;
};

const invokedPath = process.argv[1]
  ? resolve(process.argv[1])
  : undefined;
const modulePath = fileURLToPath(import.meta.url);

if (invokedPath === modulePath) {
  process.exitCode = runCli(process.argv.slice(2));
}
