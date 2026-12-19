#!/usr/bin/env node

import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  EVIDENCE_BOUNDARY,
  EXPECTED_FONT_ASSET_HASH,
  EXPECTED_FONT_BYTE_COUNT,
  EXPECTED_IMAGE_ASSET_HASH,
  EXPECTED_IMAGE_BYTE_COUNT,
  EXPECTED_PIXEL_COUNT,
  EXPECTED_RGBA_BYTE_COUNT,
  EXPECTED_SCENE_CHECKSUM,
  EXPECTED_SCENE_HEIGHT,
  EXPECTED_SCENE_WIDTH,
  PRESENTER_ROUTE,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  SCENE_LABEL,
  SYSTEM_BROWSER_CANDIDATES,
  validateWasmBrowserReport,
} from "./validate-wasm-browser-report.mjs";

const validatorPath = fileURLToPath(
  new URL("./validate-wasm-browser-report.mjs", import.meta.url),
);

const paths = {
  artifact: "_build/wasm-gc/debug/build/wzzc-dev/moui_sun_tests/wasm_smoke/wasm_smoke.wasm",
  runtime: "moui_sun_renderer/web/runtime.js",
  page: "tests/wasm_smoke/browser.html",
  module: "tests/wasm_smoke/browser.mjs",
  assetsDir: "artifacts/wasm-browser-smoke/assets",
  report: "artifacts/wasm-browser-smoke/report.json",
  summary: "artifacts/wasm-browser-smoke/summary.md",
};

const passingReport = () => ({
  schemaVersion: REPORT_SCHEMA_VERSION,
  kind: REPORT_KIND,
  status: "passed",
  evidenceBoundary: EVIDENCE_BOUNDARY,
  generatedAt: "2026-12-19T00:00:00.000Z",
  scene: SCENE_LABEL,
  target: "wasm-gc",
  presenterRoute: PRESENTER_ROUTE,
  sceneSize: { width: EXPECTED_SCENE_WIDTH, height: EXPECTED_SCENE_HEIGHT },
  pixelCount: EXPECTED_PIXEL_COUNT,
  rgbaByteCount: EXPECTED_RGBA_BYTE_COUNT,
  browser: {
    binary: "google-chrome",
    binaryPath: "/usr/bin/google-chrome",
    binaryVersion: "Google Chrome 131.0.6778.204",
    version: "Chrome/131.0.6778.204",
    userAgent:
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.6778.204 Safari/537.36",
    headless: true,
    remoteDebugging: true,
    headlessFlag: "--headless=new",
    remoteDebuggingPort: 9222,
    searched: [...SYSTEM_BROWSER_CANDIDATES],
  },
  nativeReference: {
    target: "native",
    width: EXPECTED_SCENE_WIDTH,
    height: EXPECTED_SCENE_HEIGHT,
    checksum: EXPECTED_SCENE_CHECKSUM,
  },
  checksums: {
    expected: EXPECTED_SCENE_CHECKSUM,
    wasmReported: EXPECTED_SCENE_CHECKSUM,
    presented: EXPECTED_SCENE_CHECKSUM,
    readback: EXPECTED_SCENE_CHECKSUM,
    repeatWasmReported: EXPECTED_SCENE_CHECKSUM,
    repeatPresented: EXPECTED_SCENE_CHECKSUM,
    repeatReadback: EXPECTED_SCENE_CHECKSUM,
  },
  repeatStability: {
    runs: 2,
    stable: true,
    presentedBytesIdentical: true,
    readbackBytesIdentical: true,
  },
  assets: {
    font: {
      key: "smoke-font.ttf",
      byteCount: EXPECTED_FONT_BYTE_COUNT,
      hash: EXPECTED_FONT_ASSET_HASH,
    },
    image: {
      key: "smoke-image.rgba",
      byteCount: EXPECTED_IMAGE_BYTE_COUNT,
      hash: EXPECTED_IMAGE_ASSET_HASH,
    },
  },
  bridge: {
    fontAssetHash: EXPECTED_FONT_ASSET_HASH,
    imageAssetHash: EXPECTED_IMAGE_ASSET_HASH,
    fallbackFontHash: EXPECTED_FONT_ASSET_HASH,
    bridgeEnabled: true,
    presentCount: 1,
    repeatPresentCount: 1,
  },
  canvas: {
    tagName: "CANVAS",
    domCanvas: true,
    inDom: true,
    fakeCanvas: false,
    contextType: "2d",
    contextIsCanvasRenderingContext2D: true,
    width: EXPECTED_SCENE_WIDTH,
    height: EXPECTED_SCENE_HEIGHT,
    putImageDataCalls: 2,
    putImageDataSmokeCanvasCalls: 2,
    getImageDataCalls: 2,
    presentedBytesLength: EXPECTED_RGBA_BYTE_COUNT,
    readbackBytesLength: EXPECTED_RGBA_BYTE_COUNT,
  },
  paths,
});

const skippedReport = () => ({
  schemaVersion: REPORT_SCHEMA_VERSION,
  kind: REPORT_KIND,
  status: "skipped",
  evidenceBoundary: EVIDENCE_BOUNDARY,
  generatedAt: "2026-12-19T00:00:00.000Z",
  scene: SCENE_LABEL,
  target: "wasm-gc",
  presenterRoute: PRESENTER_ROUTE,
  sceneSize: { width: EXPECTED_SCENE_WIDTH, height: EXPECTED_SCENE_HEIGHT },
  pixelCount: EXPECTED_PIXEL_COUNT,
  rgbaByteCount: EXPECTED_RGBA_BYTE_COUNT,
  skipCode: "no-system-browser-binary",
  skipReason:
    "No supported system Chrome or Chromium binary was found in PATH (searched: google-chrome, google-chrome-stable, chromium, chromium-browser, chrome).",
  browser: {
    binary: null,
    binaryPath: null,
    binaryVersion: null,
    version: null,
    userAgent: null,
    headless: false,
    remoteDebugging: false,
    headlessFlag: null,
    remoteDebuggingPort: null,
    searched: [...SYSTEM_BROWSER_CANDIDATES],
  },
  paths,
});

const errorsFor = report => validateWasmBrowserReport(report).errors;

test("accepts a complete passing browser report", () => {
  const result = validateWasmBrowserReport(passingReport());
  assert.deepEqual(result, {
    valid: true,
    status: "passed",
    errors: [],
  });
});

test("accepts an explicit no-browser skip report", () => {
  const result = validateWasmBrowserReport(skippedReport());
  assert.deepEqual(result, {
    valid: true,
    status: "skipped",
    errors: [],
  });
});

test("rejects incomplete or missing passing evidence fields", () => {
  const report = passingReport();
  delete report.browser.version;
  delete report.nativeReference;
  delete report.checksums.readback;
  delete report.canvas.putImageDataCalls;
  const errors = errorsFor(report);
  assert.ok(errors.some(error => error.includes("browser.version")));
  assert.ok(errors.some(error => error.includes("nativeReference")));
  assert.ok(errors.some(error => error.includes("checksums.readback")));
  assert.ok(errors.some(error => error.includes("putImageDataCalls")));
});

test("rejects checksum mismatches and swapped or invented references", () => {
  const report = passingReport();
  report.nativeReference.checksum = "1";
  report.checksums.presented = "1";
  report.checksums.repeatReadback = "1";
  report.checksums.repeatWasmReported = "1";
  const errors = errorsFor(report);
  assert.ok(
    errors.some(error => error.includes("nativeReference.checksum")),
  );
  assert.ok(errors.some(error => error.includes("checksums.presented")));
  assert.ok(errors.some(error => error.includes("repeatReadback")));
  assert.ok(errors.some(error => error.includes("repeatWasmReported")));
});

test("rejects fake, detached, or non-CanvasRenderingContext2D canvas claims", () => {
  const report = passingReport();
  report.canvas.fakeCanvas = true;
  report.canvas.inDom = false;
  report.canvas.contextIsCanvasRenderingContext2D = false;
  report.canvas.getImageDataCalls = 1;
  const errors = errorsFor(report);
  assert.ok(errors.some(error => error.includes("fakeCanvas")));
  assert.ok(errors.some(error => error.includes("inDom")));
  assert.ok(
    errors.some(error => error.includes("contextIsCanvasRenderingContext2D")),
  );
  assert.ok(errors.some(error => error.includes("getImageDataCalls")));
});

test("rejects unstable repeats and mismatched asset bridge evidence", () => {
  const report = passingReport();
  report.repeatStability.stable = false;
  report.repeatStability.presentedBytesIdentical = false;
  report.assets.font.hash = "1";
  report.bridge.imageAssetHash = "1";
  report.bridge.presentCount = 0;
  const errors = errorsFor(report);
  assert.ok(errors.some(error => error.includes("repeatStability.stable")));
  assert.ok(
    errors.some(error => error.includes("presentedBytesIdentical")),
  );
  assert.ok(errors.some(error => error.includes("assets.font")));
  assert.ok(errors.some(error => error.includes("bridge.imageAssetHash")));
  assert.ok(errors.some(error => error.includes("bridge.presentCount")));
});

test("rejects evidence-boundary promotion beyond DOM Canvas2D", () => {
  const report = passingReport();
  report.evidenceBoundary = "real-browser-webgpu";
  report.target = "webgpu";
  report.presenterRoute = "WebHostSurface -> WebGPU";
  const errors = errorsFor(report);
  assert.ok(errors.some(error => error.includes("evidenceBoundary")));
  assert.ok(errors.some(error => error.includes("report.target")));
  assert.ok(errors.some(error => error.includes("presenterRoute")));
});

test("rejects a skip report without a concrete reason or complete search", () => {
  const report = skippedReport();
  report.skipReason = "skipped";
  report.browser.searched = ["google-chrome"];
  report.skipCode = "unsupported";
  const errors = errorsFor(report);
  assert.ok(errors.some(error => error.includes("skipCode")));
  assert.ok(errors.some(error => error.includes("skipReason")));
  assert.ok(errors.some(error => error.includes("chromium")));
});

test("rejects a skip report that fabricates passing browser evidence", () => {
  const report = skippedReport();
  report.checksums = passingReport().checksums;
  report.canvas = passingReport().canvas;
  report.browser.version = "Chrome/131.0.6778.204";
  report.browser.remoteDebugging = true;
  const errors = errorsFor(report);
  assert.ok(errors.some(error => error.includes("checksums")));
  assert.ok(errors.some(error => error.includes("canvas")));
  assert.ok(errors.some(error => error.includes("browser.version")));
  assert.ok(errors.some(error => error.includes("remoteDebugging")));
});

test("rejects failed status reports", () => {
  const report = skippedReport();
  report.status = "failed";
  report.failureReason = "simulated failure";
  const result = validateWasmBrowserReport(report);
  assert.equal(result.valid, false);
  assert.equal(result.status, "failed");
  assert.ok(
    result.errors.some(error => error.includes("failed browser smoke")),
  );
});

test("CLI exits zero for passed and skipped reports and nonzero for invalid", () => {
  const directory = mkdtempSync(join(tmpdir(), "moui-sun-validator-"));
  try {
    const cases = [
      { name: "pass.json", report: passingReport(), status: 0 },
      { name: "skip.json", report: skippedReport(), status: 0 },
      {
        name: "invalid.json",
        report: { ...passingReport(), status: "failed", failureReason: "bad" },
        status: 1,
      },
    ];
    for (const testCase of cases) {
      const filePath = join(directory, testCase.name);
      writeFileSync(filePath, `${JSON.stringify(testCase.report)}\n`);
      const result = spawnSync(
        process.execPath,
        [validatorPath, filePath],
        { encoding: "utf8" },
      );
      assert.equal(result.status, testCase.status);
      if (testCase.status === 0) {
        assert.match(result.stdout, /(passed|skipped) \(valid\)/);
      } else {
        assert.match(result.stderr, /invalid report/);
      }
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
