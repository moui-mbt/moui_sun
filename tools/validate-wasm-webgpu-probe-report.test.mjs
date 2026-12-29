#!/usr/bin/env node

import assert from "node:assert/strict";
import test from "node:test";

import {
  EVIDENCE_BOUNDARY,
  EXPECTED_READBACK_CHECKSUM,
  EXPECTED_WRITEBUFFER_CHECKSUM,
  PROBE_LABEL,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  readbackPatternBytes,
  validateWasmWebGpuProbeReport,
  writeBufferPatternBytes,
} from "./validate-wasm-webgpu-probe-report.mjs";

const bytesToBase64 = bytes => Buffer.from(bytes).toString("base64");

const launchedBrowser = () => ({
  binary: "google-chrome",
  binaryPath: "/usr/bin/google-chrome",
  binaryVersion: "Google Chrome 158.0.8127.88",
  version: "Chrome/158.0.8127.88",
  userAgent: "Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/158.0.0.0",
  headless: true,
  headlessFlag: "--headless=new",
  remoteDebugging: true,
  remoteDebuggingPort: 9222,
  launchArgs: [
    "--headless=new",
    "--enable-unsafe-swiftshader",
    "--use-angle=swiftshader",
  ],
  searched: ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "chrome"],
});

const passedReport = () => ({
  schemaVersion: REPORT_SCHEMA_VERSION,
  kind: REPORT_KIND,
  status: "passed",
  evidenceBoundary: EVIDENCE_BOUNDARY,
  generatedAt: "2026-12-28T00:00:00.000Z",
  probe: PROBE_LABEL,
  paths: {
    page: "tests/wasm_webgpu_probe/probe.html",
    module: "tests/wasm_webgpu_probe/probe.mjs",
    report: "artifacts/wasm-webgpu-probe/report.json",
    summary: "artifacts/wasm-webgpu-probe/summary.md",
    log: "artifacts/wasm-webgpu-probe/webgpu-probe.log",
  },
  browser: launchedBrowser(),
  page: { secureContext: true, hasGpu: true, gpuType: "object" },
  attempts: [
    { powerPreference: "default", adapterFound: true, error: null },
    { powerPreference: "low-power", adapterFound: true, error: null },
  ],
  adapter: {
    isFallbackAdapter: true,
    features: [],
    limitsCount: 12,
    info: { vendor: "google", architecture: "", device: "", description: "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)" },
    infoError: null,
  },
  device: { present: true },
  shader: { compiled: true, pipelineCreated: true },
  writeBuffer: {
    byteOffset: 0,
    byteCount: 32,
    bytesBase64: bytesToBase64(writeBufferPatternBytes()),
    checksum: EXPECTED_WRITEBUFFER_CHECKSUM,
    expectedChecksum: EXPECTED_WRITEBUFFER_CHECKSUM,
    byteIdentical: true,
  },
  readback: {
    width: 4,
    height: 4,
    byteCount: 64,
    bytesBase64: bytesToBase64(readbackPatternBytes()),
    checksum: EXPECTED_READBACK_CHECKSUM,
    allRed: true,
  },
});

const unavailableReport = () => {
  const report = passedReport();
  delete report.adapter;
  delete report.device;
  delete report.shader;
  delete report.writeBuffer;
  delete report.readback;
  report.status = "unavailable";
  report.unavailableStage = "requestAdapter";
  report.unavailableReason =
    "navigator.gpu is present but requestAdapter() returned null for both default and low-power preferences (no adapter in this headless environment)";
  report.attempts = [
    { powerPreference: "default", adapterFound: false, error: null },
    { powerPreference: "low-power", adapterFound: false, error: null },
  ];
  return report;
};

const skippedReport = () => ({
  schemaVersion: REPORT_SCHEMA_VERSION,
  kind: REPORT_KIND,
  status: "skipped",
  evidenceBoundary: EVIDENCE_BOUNDARY,
  generatedAt: "2026-12-28T00:00:00.000Z",
  probe: PROBE_LABEL,
  paths: {
    page: "tests/wasm_webgpu_probe/probe.html",
    module: "tests/wasm_webgpu_probe/probe.mjs",
    report: "artifacts/wasm-webgpu-probe/report.json",
    summary: "artifacts/wasm-webgpu-probe/summary.md",
    log: "artifacts/wasm-webgpu-probe/webgpu-probe.log",
  },
  browser: {
    binary: null,
    binaryPath: null,
    binaryVersion: null,
    version: null,
    userAgent: null,
    headless: false,
    headlessFlag: null,
    remoteDebugging: false,
    remoteDebuggingPort: null,
    launchArgs: null,
    searched: ["google-chrome", "chromium", "chromium-browser", "chrome"],
  },
  skipCode: "no-system-browser-binary",
  skipReason:
    "No system Chrome/Chromium binary was found in PATH, so the WebGPU probe was not run and no adapter, shader, or readback evidence was observed",
});

const errorsFor = report => validateWasmWebGpuProbeReport(report).errors;

test("accepts a passed software-renderer probe report", () => {
  const result = validateWasmWebGpuProbeReport(passedReport());
  assert.deepEqual(result.errors, []);
  assert.equal(result.valid, true);
  assert.equal(result.status, "passed");
});

test("accepts an unavailable requestAdapter report without render evidence", () => {
  const result = validateWasmWebGpuProbeReport(unavailableReport());
  assert.deepEqual(result.errors, []);
  assert.equal(result.valid, true);
  assert.equal(result.status, "unavailable");
});

test("accepts an explicit no-browser skip", () => {
  const result = validateWasmWebGpuProbeReport(skippedReport());
  assert.deepEqual(result.errors, []);
  assert.equal(result.status, "skipped");
});

test("rejects fabricated adapter claims in an unavailable report", () => {
  const report = unavailableReport();
  report.attempts[0].adapterFound = true;
  assert.ok(errorsFor(report).some(error => error.includes("adapterFound")));
});

test("rejects a passed report missing shader or readback evidence", () => {
  const report = passedReport();
  delete report.shader;
  delete report.readback;
  assert.ok(errorsFor(report).some(error => error.includes("shader")));
  assert.ok(errorsFor(report).some(error => error.includes("readback")));
});

test("rejects a readback checksum that does not match the red pattern", () => {
  const report = passedReport();
  report.readback.checksum = "1";
  assert.ok(errorsFor(report).some(error => error.includes("checksum")));
});

test("rejects a tampered readback byte string", () => {
  const report = passedReport();
  const bytes = readbackPatternBytes();
  bytes[0] = 0;
  report.readback.bytesBase64 = bytesToBase64(bytes);
  report.readback.allRed = false;
  assert.ok(errorsFor(report).some(error => error.includes("red clear pattern")));
});

test("rejects a passed probe launched with --disable-gpu", () => {
  const report = passedReport();
  report.browser.launchArgs.push("--disable-gpu");
  assert.ok(errorsFor(report).some(error => error.includes("--disable-gpu")));
});

test("rejects a passed probe without --enable-unsafe-swiftshader", () => {
  const report = passedReport();
  report.browser.launchArgs = report.browser.launchArgs.filter(
    value => value !== "--enable-unsafe-swiftshader",
  );
  assert.ok(errorsFor(report).some(error => error.includes("swiftshader")));
});

test("rejects a hardware-GPU boundary claim", () => {
  const report = passedReport();
  report.evidenceBoundary = "hardware-gpu";
  assert.ok(errorsFor(report).some(error => error.includes("evidenceBoundary")));
});

test("rejects failed reports as evidence", () => {
  const report = skippedReport();
  report.status = "failed";
  report.failureReason = "probe crashed";
  delete report.skipCode;
  delete report.skipReason;
  assert.ok(errorsFor(report).some(error => error.includes("not accepted as evidence")));
});

test("rejects render evidence smuggled into an unavailable report", () => {
  const report = unavailableReport();
  report.readback = {
    width: 4,
    height: 4,
    byteCount: 64,
    bytesBase64: bytesToBase64(readbackPatternBytes()),
    checksum: EXPECTED_READBACK_CHECKSUM,
    allRed: true,
  };
  assert.ok(errorsFor(report).some(error => error.includes("report.readback must be absent")));
});

test("rejects a passed report whose page has no navigator.gpu", () => {
  const report = passedReport();
  report.page.hasGpu = false;
  report.page.gpuType = "undefined";
  assert.ok(errorsFor(report).some(error => error.includes("page.hasGpu")));
});

test("rejects a skip with a launched browser", () => {
  const report = skippedReport();
  report.browser.binary = "google-chrome";
  assert.ok(errorsFor(report).some(error => error.includes("report.browser.binary must be null")));
});

test("accepts an unavailable writeBuffer-stage report with adapter evidence", () => {
  const report = unavailableReport();
  report.attempts = [
    { powerPreference: "default", adapterFound: true, error: null },
  ];
  report.adapter = {
    isFallbackAdapter: true,
    features: [],
    limitsCount: 12,
    info: null,
    infoError: null,
  };
  report.unavailableStage = "writeBuffer";
  report.unavailableReason =
    "device.queue exists but the writeBuffer transfer probe stopped at stage writeBuffer";
  const result = validateWasmWebGpuProbeReport(report);
  assert.deepEqual(result.errors, []);
  assert.equal(result.valid, true);
  assert.equal(result.status, "unavailable");
});

test("rejects a passed report missing writeBuffer evidence", () => {
  const report = passedReport();
  delete report.writeBuffer;
  assert.ok(errorsFor(report).some(error => error.includes("report.writeBuffer")));
});

test("rejects a passed report with a tampered writeBuffer byte string", () => {
  const report = passedReport();
  const bytes = writeBufferPatternBytes();
  bytes[0] ^= 0xff;
  report.writeBuffer.bytesBase64 = bytesToBase64(bytes);
  assert.ok(errorsFor(report).some(error => error.includes("deterministic writeBuffer pattern")));
});

test("rejects a passed report whose writeBuffer checksum does not match the pattern", () => {
  const report = passedReport();
  report.writeBuffer.checksum = "1";
  assert.ok(errorsFor(report).some(error => error.includes("writeBuffer.checksum")));
});

test("rejects writeBuffer evidence smuggled into an unavailable report", () => {
  const report = unavailableReport();
  report.writeBuffer = {
    byteOffset: 0,
    byteCount: 32,
    bytesBase64: bytesToBase64(writeBufferPatternBytes()),
    checksum: EXPECTED_WRITEBUFFER_CHECKSUM,
    expectedChecksum: EXPECTED_WRITEBUFFER_CHECKSUM,
    byteIdentical: true,
  };
  assert.ok(errorsFor(report).some(error => error.includes("report.writeBuffer must be absent")));
});

test("rejects a queue-stage unavailable report without adapter evidence", () => {
  const report = unavailableReport();
  report.unavailableStage = "queue";
  report.unavailableReason = "device.queue is absent";
  report.attempts = [
    { powerPreference: "default", adapterFound: true, error: null },
  ];
  assert.ok(errorsFor(report).some(error => error.includes("report.adapter")));
});
