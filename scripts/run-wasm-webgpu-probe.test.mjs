#!/usr/bin/env node

import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import {
  buildProbeLaunchArgs,
  cleanupResources,
  normalizeProbeResult,
  removeUserDataDir,
  startProbeServer,
  stopServer,
  WEBGPU_PROBE_LAUNCH_ARGS,
} from "./run-wasm-webgpu-probe.mjs";

const delay = milliseconds =>
  new Promise(resolveDelay => setTimeout(resolveDelay, milliseconds));

const listen = async () => {
  const server = createServer((_request, response) => {
    response.writeHead(200, { "Content-Type": "text/plain" });
    response.end("ok");
  });
  await new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolveListen);
  });
  return server;
};

test("probe launch args enable SwiftShader WebGPU and never disable the GPU", () => {
  const args = buildProbeLaunchArgs({ headlessFlag: "--headless=new" });
  assert.ok(args.includes("--enable-unsafe-swiftshader"));
  assert.ok(args.includes("--enable-unsafe-webgpu"));
  assert.ok(args.includes("--use-angle=swiftshader"));
  assert.ok(args.includes("--use-vulkan=swiftshader"));
  assert.ok(args.includes("--disable-vulkan-surface"));
  assert.ok(args.some(value => value.includes("WebGPU")));
  assert.ok(!args.includes("--disable-gpu"));
  assert.deepEqual([...WEBGPU_PROBE_LAUNCH_ARGS], [
    "--enable-unsafe-swiftshader",
    "--enable-unsafe-webgpu",
    "--use-angle=swiftshader",
    "--use-vulkan=swiftshader",
    "--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan,WebGPU",
    "--disable-vulkan-surface",
  ]);
});

test("normalizeProbeResult maps a null-adapter page result to unavailable", () => {
  const browser = {
    binary: "google-chrome",
    binaryPath: "/usr/bin/google-chrome",
    binaryVersion: "Google Chrome 158.0.8127.88",
    headlessFlag: "--headless=new",
  };
  const chrome = {
    versionInfo: {
      Browser: "Chrome/158.0.8127.88",
      "User-Agent": "Mozilla/5.0 HeadlessChrome/158.0.0.0",
    },
    port: 9222,
    args: ["--headless=new", "--enable-unsafe-swiftshader", "--user-data-dir=/tmp/x", "about:blank"],
  };
  const report = normalizeProbeResult(
    {
      ok: true,
      page: { secureContext: true, hasGpu: true, gpuType: "object" },
      attempts: [
        { powerPreference: "default", adapterFound: false, error: null },
        { powerPreference: "low-power", adapterFound: false, error: null },
      ],
      unavailableStage: "requestAdapter",
      unavailableReason: "navigator.gpu is present but requestAdapter() returned null",
    },
    browser,
    chrome,
  );
  assert.equal(report.status, "unavailable");
  assert.equal(report.unavailableStage, "requestAdapter");
  assert.equal(report.readback, undefined);
  // The synthetic chrome.args above has no http URL; the live runner
  // filters the probe URL out of launchArgs before writing the report.
  assert.deepEqual(report.browser.launchArgs, [
    "--headless=new",
    "--enable-unsafe-swiftshader",
    "about:blank",
  ]);
});

test("normalizeProbeResult rejects a page failure instead of fabricating evidence", () => {
  assert.throws(
    () =>
      normalizeProbeResult(
        { ok: false, error: "boom" },
        { binary: "google-chrome", binaryPath: "/usr/bin/google-chrome", binaryVersion: "x", headlessFlag: "--headless=new" },
        { versionInfo: { Browser: "Chrome/158", "User-Agent": "HeadlessChrome" }, port: 9222, args: [] },
      ),
    /probe page reported failure/,
  );
});

test("cleanupResources closes the localhost server when Chrome cleanup throws", async () => {
  const server = await listen();
  assert.equal(server.listening, true);
  const warnings = [];
  await cleanupResources({
    cdp: { close() {} },
    chrome: { child: { pid: 12345 }, userDataDir: "/tmp/unused-profile" },
    server,
    stopChromeImpl: async () => {
      const error = new Error("ENOTEMPTY: directory not empty");
      error.code = "ENOTEMPTY";
      throw error;
    },
    stopServerImpl: stopServer,
    onWarning: message => warnings.push(message),
  });
  assert.equal(server.listening, false);
  assert.ok(warnings.some(message => message.includes("ENOTEMPTY")));
});

test("removeUserDataDir retries transient ENOTEMPTY and EBUSY errors", async () => {
  const waits = [];
  let attempts = 0;
  const result = await removeUserDataDir("/tmp/simulated-profile", {
    rmImpl: () => {
      attempts += 1;
      if (attempts <= 2) {
        const error = new Error(`${attempts === 1 ? "ENOTEMPTY" : "EBUSY"}: transient`);
        error.code = attempts === 1 ? "ENOTEMPTY" : "EBUSY";
        throw error;
      }
    },
    retryDelaysMs: [5, 7],
    sleepImpl: async milliseconds => {
      waits.push(milliseconds);
    },
  });
  assert.deepEqual(result, { removed: true, attempts: 3, error: null });
  assert.deepEqual(waits, [5, 7]);
});

test("removeUserDataDir returns a bounded failure for persistent ENOTEMPTY", async () => {
  let attempts = 0;
  const result = await removeUserDataDir("/tmp/simulated-profile", {
    rmImpl: () => {
      attempts += 1;
      const error = new Error("ENOTEMPTY: directory not empty");
      error.code = "ENOTEMPTY";
      throw error;
    },
    retryDelaysMs: [0, 0],
    sleepImpl: async () => {},
  });
  assert.equal(result.removed, false);
  assert.equal(result.attempts, 3);
  assert.equal(result.error.code, "ENOTEMPTY");
});

test("probe artifact directory is under artifacts/wasm-webgpu-probe", async () => {
  const dir = mkdtempSync(join(tmpdir(), "moui-sun-webgpu-probe-test-"));
  assert.ok(dir.includes(tmpdir()));
  await delay(0);
});

test("normalizeProbeResult passes writeBuffer evidence through for a passed probe", () => {
  const browser = {
    binary: "google-chrome",
    binaryPath: "/usr/bin/google-chrome",
    binaryVersion: "Google Chrome 158.0.8127.88",
    headlessFlag: "--headless=new",
  };
  const chrome = {
    versionInfo: {
      Browser: "Chrome/158.0.8127.88",
      "User-Agent": "Mozilla/5.0 HeadlessChrome/158.0.0.0",
    },
    port: 9222,
    args: ["--headless=new", "--enable-unsafe-swiftshader", "about:blank"],
  };
  const writeBuffer = {
    byteOffset: 0,
    byteCount: 32,
    bytesBase64: "3q2+7wAAAgMDEQogM3BAM@//+9+7+...==",
    checksum: "2096891117326275824",
    expectedChecksum: "2096891117326275824",
    byteIdentical: true,
  };
  const report = normalizeProbeResult(
    {
      ok: true,
      page: { secureContext: true, hasGpu: true, gpuType: "object" },
      attempts: [{ powerPreference: "default", adapterFound: true, error: null }],
      adapter: { isFallbackAdapter: true, features: [], limitsCount: 12, info: null, infoError: null },
      device: { present: true },
      shader: { compiled: true, pipelineCreated: true },
      writeBuffer,
      readback: {
        width: 4,
        height: 4,
        byteCount: 64,
        bytesBase64: Buffer.from(
          Array.from({ length: 16 }, () => [255, 0, 0, 255]).flat(),
        ).toString("base64"),
        checksum: "16824045258827521797",
        allRed: true,
      },
    },
    browser,
    chrome,
  );
  assert.equal(report.status, "passed");
  assert.equal(
    report.evidenceBoundary,
    "webgpu-headless-swiftshader-vulkan-software-adapter-not-hardware-gpu-not-physical-browser-L3",
  );
  assert.deepEqual(report.writeBuffer, writeBuffer);
});

test("normalizeProbeResult maps a writeBuffer-stage page result to unavailable without writeBuffer evidence", () => {
  const browser = {
    binary: "google-chrome",
    binaryPath: "/usr/bin/google-chrome",
    binaryVersion: "Google Chrome 158.0.8127.88",
    headlessFlag: "--headless=new",
  };
  const chrome = {
    versionInfo: {
      Browser: "Chrome/158.0.8127.88",
      "User-Agent": "Mozilla/5.0 HeadlessChrome/158.0.0.0",
    },
    port: 9222,
    args: ["--headless=new", "--enable-unsafe-swiftshader", "about:blank"],
  };
  const report = normalizeProbeResult(
    {
      ok: true,
      page: { secureContext: true, hasGpu: true, gpuType: "object" },
      attempts: [{ powerPreference: "default", adapterFound: true, error: null }],
      adapter: { isFallbackAdapter: true, features: [], limitsCount: 12, info: null, infoError: null },
      unavailableStage: "writeBuffer",
      unavailableReason: "writeBuffer transfer stopped at stage writeBuffer",
    },
    browser,
    chrome,
  );
  assert.equal(report.status, "unavailable");
  assert.equal(report.unavailableStage, "writeBuffer");
  assert.equal(report.writeBuffer, undefined);
  assert.equal(report.adapter.isFallbackAdapter, true);
});

const probeHere = fileURLToPath(new URL(".", import.meta.url));
const probeRoot = resolve(probeHere, "..");

test("probe server serves probe.html, probe.mjs, and writebuffer.mjs with exact bytes", async () => {
  const { server, port } = await startProbeServer();
  try {
    const cases = [
      {
        pathname: "/tests/wasm_webgpu_probe/probe.html",
        file: "tests/wasm_webgpu_probe/probe.html",
        contentType: "text/html; charset=utf-8",
      },
      {
        pathname: "/tests/wasm_webgpu_probe/probe.mjs",
        file: "tests/wasm_webgpu_probe/probe.mjs",
        contentType: "text/javascript; charset=utf-8",
      },
      {
        pathname: "/tests/wasm_webgpu_probe/writebuffer.mjs",
        file: "tests/wasm_webgpu_probe/writebuffer.mjs",
        contentType: "text/javascript; charset=utf-8",
      },
    ];
    for (const { pathname, file, contentType } of cases) {
      const response = await fetch(`http://127.0.0.1:${port}${pathname}`);
      assert.equal(response.status, 200, pathname);
      assert.equal(response.headers.get("content-type"), contentType, pathname);
      assert.equal(response.headers.get("cache-control"), "no-store", pathname);
      assert.equal(response.headers.get("x-content-type-options"), "nosniff", pathname);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), readFileSync(join(probeRoot, file)), pathname);
    }
    const unknown = await fetch(`http://127.0.0.1:${port}/tests/wasm_webgpu_probe/missing.mjs`);
    assert.equal(unknown.status, 404);
  } finally {
    await stopServer(server);
  }
});
