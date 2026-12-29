#!/usr/bin/env node

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import {
  EVIDENCE_BOUNDARY,
  EVIDENCE_BOUNDARY_PASSED,
  EXPECTED_READBACK_CHECKSUM,
  EXPECTED_WRITEBUFFER_CHECKSUM,
  PROBE_LABEL,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  readbackPatternBytes,
  validateWasmWebGpuProbeReport,
  writeBufferPatternBytes,
} from "./validate-wasm-webgpu-probe-report.mjs";

const repositoryRoot = resolve(
  fileURLToPath(new URL(".", import.meta.url)),
  "..",
);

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
    "--enable-unsafe-webgpu",
    "--use-angle=swiftshader",
    "--use-vulkan=swiftshader",
    "--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan,WebGPU",
    "--disable-vulkan-surface",
  ],
  searched: ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "chrome"],
});

const passedReport = () => ({
  schemaVersion: REPORT_SCHEMA_VERSION,
  kind: REPORT_KIND,
  status: "passed",
  evidenceBoundary: EVIDENCE_BOUNDARY_PASSED,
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
    rowStrideBytes: 256,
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
  report.evidenceBoundary = EVIDENCE_BOUNDARY;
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

test("rejects a passed report carrying the unavailable boundary label", () => {
  const report = passedReport();
  report.evidenceBoundary = EVIDENCE_BOUNDARY;
  assert.ok(
    errorsFor(report).some(error =>
      error.includes(EVIDENCE_BOUNDARY_PASSED),
    ),
  );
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

const CHROMIUM_161_FLAGS = [
  "--enable-unsafe-swiftshader",
  "--enable-unsafe-webgpu",
  "--use-angle=swiftshader",
  "--use-vulkan=swiftshader",
  "--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan,WebGPU",
  "--disable-vulkan-surface",
];

const readCheckedInReport = name =>
  JSON.parse(
    readFileSync(
      resolve(
        repositoryRoot,
        `tests/wasm_webgpu_probe/evidence/${name}`,
      ),
      "utf8",
    ),
  );

const repeatEvidence = report => {
  const normalized = structuredClone(report);
  delete normalized.generatedAt;
  delete normalized.browser.remoteDebuggingPort;
  return normalized;
};

test("accepts both checked-in Chromium 161 repeat reports with pinned passed evidence", () => {
  const run1 = readCheckedInReport("2026-12-30-run1.json");
  const run2 = readCheckedInReport("2026-12-30-run2.json");
  const expectedAdapterInfo = {
    vendor: "google",
    architecture: "swiftshader",
    device: "",
    description: "",
    subgroupMinSize: 4,
    subgroupMaxSize: 4,
    isFallbackAdapter: true,
  };

  for (const [report, expected] of [
    [run1, { generatedAt: "2026-12-29T20:28:54.703Z", port: 35679 }],
    [run2, { generatedAt: "2026-12-29T20:29:20.353Z", port: 39423 }],
  ]) {
    const validation = validateWasmWebGpuProbeReport(report);
    assert.deepEqual(validation.errors, []);
    assert.equal(validation.valid, true);
    assert.equal(validation.status, "passed");
    assert.equal(report.generatedAt, expected.generatedAt);
    assert.equal(report.evidenceBoundary, EVIDENCE_BOUNDARY_PASSED);
    assert.equal(report.browser.binary, "chrome");
    assert.equal(report.browser.binaryPath, "/tmp/moui-chrome-path/chrome");
    assert.equal(
      report.browser.binaryVersion,
      "Google Chrome for Testing 161.0.8219.4",
    );
    assert.equal(report.browser.version, "Chrome/161.0.8219.4");
    assert.equal(report.browser.headless, true);
    assert.equal(report.browser.remoteDebuggingPort, expected.port);
    assert.deepEqual(report.browser.searched, [
      "google-chrome",
      "google-chrome-stable",
      "chromium",
      "chromium-browser",
      "chrome",
    ]);
    for (const flag of CHROMIUM_161_FLAGS) {
      assert.ok(report.browser.launchArgs.includes(flag), flag);
    }
    assert.ok(!report.browser.launchArgs.includes("--disable-gpu"));
    assert.equal(report.page.hasGpu, true);
    assert.deepEqual(report.attempts, [
      { powerPreference: "default", adapterFound: true, error: null },
    ]);
    assert.equal(report.adapter.isFallbackAdapter, true);
    assert.equal(report.adapter.features.length, 21);
    assert.equal(report.adapter.limitsCount, 31);
    assert.deepEqual(report.adapter.info, expectedAdapterInfo);
    assert.equal(report.adapter.infoSource, "adapter.info");
    assert.equal(report.adapter.infoError, null);
    assert.deepEqual(report.device, { present: true });
    assert.deepEqual(report.shader, { compiled: true, pipelineCreated: true });
    assert.equal(report.writeBuffer.byteOffset, 0);
    assert.equal(report.writeBuffer.byteCount, 32);
    assert.equal(report.writeBuffer.byteIdentical, true);
    assert.equal(
      report.writeBuffer.checksum,
      EXPECTED_WRITEBUFFER_CHECKSUM,
    );
    assert.equal(
      report.writeBuffer.expectedChecksum,
      EXPECTED_WRITEBUFFER_CHECKSUM,
    );
    assert.deepEqual(
      Buffer.from(report.writeBuffer.bytesBase64, "base64"),
      Buffer.from(writeBufferPatternBytes()),
    );
    assert.equal(report.readback.width, 4);
    assert.equal(report.readback.height, 4);
    assert.equal(report.readback.rowStrideBytes, 256);
    assert.equal(report.readback.byteCount, 64);
    assert.equal(report.readback.allRed, true);
    assert.equal(report.readback.checksum, EXPECTED_READBACK_CHECKSUM);
    assert.deepEqual(
      Buffer.from(report.readback.bytesBase64, "base64"),
      Buffer.from(readbackPatternBytes()),
    );
  }

  assert.deepEqual(repeatEvidence(run1), repeatEvidence(run2));
});
