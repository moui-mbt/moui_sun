#!/usr/bin/env node

import assert from "node:assert/strict";
import test from "node:test";

import {
  buildPresentationConfig,
  buildPresentationFailedReport,
  buildPresentationLaunchArgs,
  buildPresentationSkipReport,
  normalizePresentationResult,
  PRESENTATION_ARTIFACT_DIR,
  PRESENTATION_REPORT_PATH,
  startPresentationServer,
  SYSTEM_BROWSER_SEARCHES,
} from "./run-wasm-webgpu-presentation-probe.mjs";
import {
  ASSET_EXPECTATIONS,
  CANONICAL_PATHS,
  CLAIM_SCOPE,
  EVIDENCE_BOUNDARY,
  EXPECTED_SCENE_CHECKSUM,
  EXPECTED_SCENE_HEIGHT,
  EXPECTED_SCENE_WIDTH,
  REQUIRED_WEBGPU_LAUNCH_ARGS,
  SYSTEM_BROWSER_CANDIDATES,
  UNAVAILABLE_STAGES,
  validateWasmWebGpuPresentationReport,
} from "../tools/validate-wasm-webgpu-presentation-report.mjs";
import {
  assetsEvidence,
  browserEvidence,
  passedReport,
  unavailableReport,
} from "../tests/wasm_webgpu_presentation_probe/report-fixtures.mjs";

const syntheticBrowser = fixture => ({
  binary: fixture.binary,
  binaryPath: fixture.binaryPath,
  binaryVersion: fixture.binaryVersion,
  headlessFlag: fixture.headlessFlag,
});

const syntheticChrome = fixture => ({
  versionInfo: {
    Browser: fixture.version,
    "User-Agent": fixture.userAgent,
  },
  port: fixture.remoteDebuggingPort,
  args: [...fixture.launchArgs],
});

const pageResultFromFixture = fixture => {
  const pageResult = {
    ok: true,
    page: fixture.page,
    userAgent: fixture.browser.userAgent,
    sunFrame: {
      ...fixture.sunFrame,
      domReadbackBase64: fixture.sunFrame.presentedBase64,
    },
  };
  if (fixture.unavailableStage !== undefined) {
    pageResult.unavailableStage = fixture.unavailableStage;
    pageResult.unavailableReason = fixture.unavailableReason;
  }
  for (const key of [
    "attempts",
    "adapter",
    "device",
    "upload",
    "shader",
    "pipeline",
    "render",
    "copy",
    "readback",
    "counters",
  ]) {
    if (fixture[key] !== undefined) pageResult[key] = fixture[key];
  }
  return pageResult;
};

const closeServer = async server => {
  await new Promise((resolveClose, rejectClose) => {
    server.close(error => {
      if (error) rejectClose(error);
      else resolveClose();
    });
  });
};

test("presentation launch args enable SwiftShader WebGPU and never disable the GPU", () => {
  const args = buildPresentationLaunchArgs({ headlessFlag: "--headless=new" });
  for (const flag of REQUIRED_WEBGPU_LAUNCH_ARGS) {
    assert.ok(args.includes(flag), `missing required launch flag ${flag}`);
  }
  assert.ok(args.includes("--headless=new"));
  assert.ok(args.includes("--remote-debugging-port=0"));
  assert.ok(args.includes("--remote-debugging-address=127.0.0.1"));
  assert.ok(args.includes("--remote-allow-origins=*"));
  assert.ok(args.includes("--no-sandbox"));
  assert.ok(args.includes("--disable-dev-shm-usage"));
  assert.ok(!args.includes("--disable-gpu"));
  assert.ok(!args.some(value => value === "--disable-gpu"));
});

test("presentation runner searches every required system browser candidate", () => {
  assert.deepEqual([...SYSTEM_BROWSER_SEARCHES], [...SYSTEM_BROWSER_CANDIDATES]);
  assert.deepEqual([...SYSTEM_BROWSER_CANDIDATES], [
    "google-chrome",
    "google-chrome-stable",
    "chromium",
    "chromium-browser",
    "chrome",
  ]);
});

test("presentation config and artifact paths match the bounded scene contract", () => {
  const config = buildPresentationConfig();
  assert.equal(config.width, EXPECTED_SCENE_WIDTH);
  assert.equal(config.height, EXPECTED_SCENE_HEIGHT);
  assert.equal(config.expectedChecksum, EXPECTED_SCENE_CHECKSUM);
  assert.equal(config.evidenceBoundary, EVIDENCE_BOUNDARY);
  assert.deepEqual(config.assetKeys, {
    font: ASSET_EXPECTATIONS.font.key,
    image: ASSET_EXPECTATIONS.image.key,
  });
  assert.deepEqual(config.assetHashes, {
    font: ASSET_EXPECTATIONS.font.hash,
    image: ASSET_EXPECTATIONS.image.hash,
  });
  assert.equal(PRESENTATION_ARTIFACT_DIR, "artifacts/wasm-webgpu-presentation-probe");
  assert.equal(PRESENTATION_REPORT_PATH, CANONICAL_PATHS.report);
});

test("contract-only: runner normalizes bounded passed fixture without real browser claims", () => {
  const fixture = passedReport();
  const browser = syntheticBrowser(fixture.browser);
  const chrome = syntheticChrome(fixture.browser);
  const report = normalizePresentationResult(
    pageResultFromFixture(fixture),
    browser,
    chrome,
    assetsEvidence(),
  );
  assert.equal(report.status, "passed");
  assert.equal(report.evidenceBoundary, EVIDENCE_BOUNDARY);
  assert.equal(report.claimsScope, CLAIM_SCOPE);
  assert.equal(report.readback.byteCount, 24576);
  assert.equal(report.readback.checksum, EXPECTED_SCENE_CHECKSUM);
  assert.equal(report.sunFrame.domReadbackBase64, undefined);
  const validation = validateWasmWebGpuPresentationReport(report);
  assert.equal(validation.valid, true, validation.errors.join("; "));
});

test("contract-only: runner normalizes every honest unavailable stage fixture", () => {
  for (const stage of UNAVAILABLE_STAGES) {
    const fixture = unavailableReport(stage);
    const report = normalizePresentationResult(
      pageResultFromFixture(fixture),
      syntheticBrowser(fixture.browser),
      syntheticChrome(fixture.browser),
      assetsEvidence(),
    );
    assert.equal(report.status, "unavailable", stage);
    assert.equal(report.unavailableStage, stage);
    assert.equal(report.readback, undefined);
    assert.equal(report.upload, undefined);
    const validation = validateWasmWebGpuPresentationReport(report);
    assert.equal(validation.valid, true, `${stage}: ${validation.errors.join("; ")}`);
  }
});

test("contract-only: runner skips honestly when no system browser is found", () => {
  const report = buildPresentationSkipReport();
  assert.equal(report.status, "skipped");
  assert.equal(report.skipCode, "no-system-browser-binary");
  assert.deepEqual(report.browser.searched, [...SYSTEM_BROWSER_CANDIDATES]);
  const validation = validateWasmWebGpuPresentationReport(report);
  assert.equal(validation.valid, true, validation.errors.join("; "));
});

test("contract-only: runner failure report is rejected by the validator", () => {
  const fixture = browserEvidence();
  const report = buildPresentationFailedReport(
    syntheticBrowser(fixture),
    new Error("copy failed closed"),
  );
  assert.equal(report.status, "failed");
  const validation = validateWasmWebGpuPresentationReport(report);
  assert.equal(validation.valid, false);
  assert.ok(validation.errors.some(error => /status/.test(error)));
});

test("presentation server serves wasm, assets, modules, and config with fail-closed routing", async () => {
  const fixtures = {
    pageHtml: Buffer.from("<!doctype html><canvas id=\"sun-wasm-smoke\"></canvas>"),
    module: Buffer.from("export const presentation = true;\n"),
    contractModule: Buffer.from("export const contract = true;\n"),
    runtimeModule: Buffer.from("export const runtime = true;\n"),
    config: buildPresentationConfig(),
    wasmBytes: Buffer.from([0x00, 0x61, 0x73, 0x6d]),
    fontBytes: Buffer.from([0x00, 0x01]),
    imageBytes: Buffer.from([0xff, 0x00, 0x00, 0xff]),
  };
  const { server, port } = await startPresentationServer(fixtures);
  const base = `http://127.0.0.1:${port}`;
  const expectations = [
    [CANONICAL_PATHS.page, fixtures.pageHtml, "text/html; charset=utf-8"],
    [CANONICAL_PATHS.module, fixtures.module, "text/javascript; charset=utf-8"],
    [CANONICAL_PATHS.contract, fixtures.contractModule, "text/javascript; charset=utf-8"],
    [CANONICAL_PATHS.runtime, fixtures.runtimeModule, "text/javascript; charset=utf-8"],
    ["/__presentation/config.json", fixtures.config, "application/json; charset=utf-8"],
    ["/__presentation/wasm.wasm", fixtures.wasmBytes, "application/wasm"],
    ["/__presentation/assets/font.ttf", fixtures.fontBytes, "application/octet-stream"],
    ["/__presentation/assets/image.rgba", fixtures.imageBytes, "application/octet-stream"],
  ];
  try {
    for (const [pathname, expected, contentType] of expectations) {
      const urlPath = pathname.startsWith("/") ? pathname : `/${pathname}`;
      const response = await fetch(`${base}${urlPath}`);
      assert.equal(response.status, 200, pathname);
      assert.equal(response.headers.get("content-type"), contentType, pathname);
      assert.equal(response.headers.get("cache-control"), "no-store", pathname);
      assert.equal(response.headers.get("x-content-type-options"), "nosniff", pathname);
      assertResponseBytes(await response.arrayBuffer(), expected, pathname);
    }
    const favicon = await fetch(`${base}/favicon.ico`);
    assert.equal(favicon.status, 204);
    assert.equal((await favicon.arrayBuffer()).byteLength, 0);
    const missing = await fetch(`${base}/not-a-route`);
    assert.equal(missing.status, 404);
    assert.match(await missing.text(), /unknown presentation probe route/);
    const method = await fetch(`${base}/${CANONICAL_PATHS.page}`, { method: "POST" });
    assert.equal(method.status, 405);
    assert.equal(await method.text(), "method not allowed");
  } finally {
    await closeServer(server);
  }
  assert.equal(server.listening, false);
});

const assertResponseBytes = (actual, expected, pathname) => {
  const actualBytes = Buffer.from(actual);
  const expectedBytes = Buffer.isBuffer(expected)
    ? expected
    : Buffer.from(`${JSON.stringify(expected, null, 2)}\n`, "utf8");
  assert.equal(actualBytes.length, expectedBytes.length, pathname);
  assert.equal(Buffer.compare(actualBytes, expectedBytes), 0, pathname);
};
