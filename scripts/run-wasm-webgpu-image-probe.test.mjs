#!/usr/bin/env node

import assert from "node:assert/strict";
import test from "node:test";

import {
  buildImageConfig,
  buildImageFailedReport,
  buildImageLaunchArgs,
  buildImageSkipReport,
  IMAGE_ARTIFACT_DIR,
  IMAGE_REPORT_PATH,
  normalizeImageResult,
  startImageServer,
  SYSTEM_BROWSER_SEARCHES,
} from "./run-wasm-webgpu-image-probe.mjs";
import {
  CANONICAL_PATHS,
  CLAIM_SCOPE,
  EVIDENCE_BOUNDARY,
  EXPECTED_CPU_CHECKSUM,
  EXPECTED_IMAGE_CANVAS_ID,
  EXPECTED_SCENE_HEIGHT,
  EXPECTED_SCENE_WIDTH,
  EXPECTED_TEXTURE_UPLOAD_BYTE_COUNT,
  REQUIRED_WEBGPU_LAUNCH_ARGS,
  SYSTEM_BROWSER_CANDIDATES,
  UNAVAILABLE_STAGES,
  bytesToBase64,
  decodeCanonicalBase64,
  validateWasmWebGpuImageReport,
} from "../tools/validate-wasm-webgpu-image-report.mjs";
import {
  failedImageReport,
  imageFixtureBytes,
  passedImageReport,
  skippedImageReport,
  unavailableImageReport,
} from "../tests/wasm_webgpu_geometry_probe/image-report-fixtures.mjs";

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

const referencePageResult = fixture => ({
  ...fixture.reference,
  bytesBase64: bytesToBase64(imageFixtureBytes()),
});

const passedPageResult = fixture => {
  const readbackBytes = decodeCanonicalBase64(fixture.readback.bytesBase64);
  const encoded = bytesToBase64(readbackBytes);
  return {
    ok: true,
    config: buildImageConfig(),
    page: fixture.page,
    userAgent: fixture.browser.userAgent,
    startRoute: 0,
    finishRoute: fixture.routes.routeCode,
    routeCode: fixture.routes.routeCode,
    failureStage: fixture.routes.failureStage,
    failureStageName: fixture.routes.failureStageName,
    probe: { canvasPresentCount: 1 },
    reference: referencePageResult(fixture),
    readback: {
      byteCount: fixture.readback.byteCount,
      bytesBase64: fixture.readback.bytesBase64,
      checksum: fixture.readback.checksum,
    },
    platform: {
      statusCode: fixture.routes.routeCode,
      stageName: null,
      failureReason: null,
      counters: { ...fixture.image.counters },
      acquisitionEvidence: {
        attempts: fixture.attempts,
        adapter: fixture.adapter,
        devicePresent: fixture.device.present,
        queuePresent: fixture.device.queuePresent,
      },
      evidence: {
        ...fixture.image,
        readback: { ...fixture.readback },
        presentation: { ...fixture.presentation },
      },
      warnings: [],
      mappedBytesBase64: fixture.readback.bytesBase64,
    },
    dom: {
      ...fixture.presentation.canvas,
      frameCount: 1,
      presentedByteLength: readbackBytes.length,
      domReadbackByteLength: readbackBytes.length,
      presentedBase64: encoded,
      domReadbackBase64: encoded,
    },
  };
};

const unavailablePageResult = fixture => {
  const fallback = fixture.fallbackPresentation;
  const failedFallback = fixture.routes.failureStage === 15;
  const canvas = failedFallback
    ? {
        tagName: "CANVAS",
        domCanvas: true,
        inDom: true,
        contextType: "2d",
        contextIsCanvasRenderingContext2D: true,
        width: EXPECTED_SCENE_WIDTH,
        height: EXPECTED_SCENE_HEIGHT,
      }
    : fallback.canvas;
  return {
    ok: true,
    config: buildImageConfig(),
    page: fixture.page,
    userAgent: fixture.browser.userAgent,
    startRoute: 0,
    finishRoute: fixture.routes.routeCode,
    routeCode: fixture.routes.routeCode,
    failureStage: fixture.routes.failureStage,
    failureStageName: fixture.routes.failureStageName,
    probe: { canvasPresentCount: fallback.presentCount },
    reference: null,
    readback: null,
    platform: {
      statusCode: fixture.routes.routeCode,
      stageName: fixture.unavailableStage,
      failureReason: fixture.unavailableReason,
      counters: { ...fixture.observedCounters },
      acquisitionEvidence: {
        attempts: fixture.attempts,
        adapter: fixture.adapter,
        devicePresent: fixture.device.present,
        queuePresent: fixture.device.queuePresent,
      },
      evidence: null,
      warnings: [],
      mappedBytesBase64: null,
    },
    dom: {
      ...canvas,
      putImageDataCalls: failedFallback
        ? fallback.putImageDataCalls
        : fallback.canvas.putImageDataCalls,
      getImageDataCalls: failedFallback
        ? fallback.getImageDataCalls
        : fallback.canvas.getImageDataCalls,
      frameCount: fallback.presentCount,
      presentedByteLength:
        decodeCanonicalBase64(fallback.presentedBase64)?.length ?? null,
      domReadbackByteLength:
        decodeCanonicalBase64(fallback.domReadbackBase64)?.length ?? null,
      presentedBase64: fallback.presentedBase64 ?? null,
      domReadbackBase64: fallback.domReadbackBase64 ?? null,
    },
    unavailableStage: fixture.unavailableStage,
    unavailableReason: fixture.unavailableReason,
  };
};

const closeServer = async server => {
  await new Promise((resolveClose, rejectClose) => {
    server.close(error => {
      if (error) rejectClose(error);
      else resolveClose();
    });
  });
};

const assertResponseBytes = (actual, expected, pathname) => {
  const actualBytes = Buffer.from(actual);
  const expectedBytes = Buffer.isBuffer(expected)
    ? expected
    : Buffer.from(`${JSON.stringify(expected, null, 2)}\n`, "utf8");
  assert.equal(actualBytes.length, expectedBytes.length, pathname);
  assert.equal(Buffer.compare(actualBytes, expectedBytes), 0, pathname);
};

test("image launch args enable SwiftShader WebGPU and never disable the GPU", () => {
  const args = buildImageLaunchArgs({ headlessFlag: "--headless=new" });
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
});

test("image runner searches every required system browser candidate", () => {
  assert.deepEqual([...SYSTEM_BROWSER_SEARCHES], [...SYSTEM_BROWSER_CANDIDATES]);
  assert.deepEqual([...SYSTEM_BROWSER_CANDIDATES], [
    "google-chrome",
    "google-chrome-stable",
    "chromium",
    "chromium-browser",
    "chrome",
  ]);
});

test("image config and artifact paths match the bounded textured scene contract", () => {
  const config = buildImageConfig();
  assert.equal(config.width, EXPECTED_SCENE_WIDTH);
  assert.equal(config.height, EXPECTED_SCENE_HEIGHT);
  assert.equal(config.canvasId, EXPECTED_IMAGE_CANVAS_ID);
  assert.equal(config.evidenceBoundary, EVIDENCE_BOUNDARY);
  assert.equal(config.shaderPath, `/${CANONICAL_PATHS.shader}`);
  assert.equal(IMAGE_ARTIFACT_DIR, "artifacts/wasm-webgpu-image-probe");
  assert.equal(IMAGE_REPORT_PATH, CANONICAL_PATHS.report);
});

test("contract-only: runner normalizes the exact passed image fixture", () => {
  const fixture = passedImageReport();
  const report = normalizeImageResult(
    passedPageResult(fixture),
    syntheticBrowser(fixture.browser),
    syntheticChrome(fixture.browser),
  );
  assert.equal(report.status, "passed");
  assert.equal(report.evidenceBoundary, EVIDENCE_BOUNDARY);
  assert.equal(report.claimsScope, CLAIM_SCOPE);
  assert.equal(report.routes.failureStageName, null);
  assert.equal(report.routes.platformRouteObserved, true);
  assert.equal(report.routes.presentRouteObserved, true);
  assert.equal(report.readback.byteCount, 12288);
  assert.equal(report.readback.checksum, EXPECTED_CPU_CHECKSUM);
  assert.equal(report.readbackParity.imageParity, "exact");
  assert.equal(report.readbackParity.imageMaxDelta, 0);
  assert.equal(report.image.inputTexture.uploadByteCount, EXPECTED_TEXTURE_UPLOAD_BYTE_COUNT);
  assert.equal(report.image.counters.textureUploadCalls, 1);
  assert.equal(report.image.counters.imageDrawCalls, 1);
  assert.equal(report.image.counters.cpuFrameTextureUploads, 0);
  assert.equal(report.presentation.domReadbackChecksum, EXPECTED_CPU_CHECKSUM);
  const validation = validateWasmWebGpuImageReport(report);
  assert.equal(validation.valid, true, validation.errors.join("; "));
});

test("contract-only: runner normalizes every honest unavailable image stage", () => {
  for (const stage of UNAVAILABLE_STAGES) {
    const fixture = unavailableImageReport(stage);
    const report = normalizeImageResult(
      unavailablePageResult(fixture),
      syntheticBrowser(fixture.browser),
      syntheticChrome(fixture.browser),
    );
    assert.equal(report.status, "unavailable", stage);
    assert.equal(report.unavailableStage, stage);
    assert.equal(report.routes.failureStageName, stage);
    assert.equal(report.routes.platformRouteObserved, false);
    assert.equal(report.routes.presentRouteObserved, false);
    assert.equal(report.image, undefined);
    assert.equal(report.readback, undefined);
    assert.equal(report.reference, undefined);
    assert.equal(report.presentation, undefined);
    if (stage === "fallbackPresent") {
      assert.equal(report.routes.routeName, "failed");
      assert.equal(report.fallbackPresentation.attempted, true);
      assert.equal(report.fallbackPresentation.presented, false);
      assert.equal(report.fallbackPresentation.presentCount, 0);
      for (const token of ["fallback", "canvas", "present"]) {
        assert.ok(
          report.unavailableReason.toLowerCase().includes(token),
          `${stage} reason missing ${token}: ${report.unavailableReason}`,
        );
      }
    } else {
      assert.equal(report.routes.routeName, "fallback-canvas2d");
      assert.equal(report.routes.fallbackRouteObserved, true);
      assert.equal(report.fallbackPresentation.presented, true);
      assert.equal(report.fallbackPresentation.presentCount, 1);
    }
    const validation = validateWasmWebGpuImageReport(report);
    assert.equal(
      validation.valid,
      true,
      `${stage}: ${validation.errors.join("; ")}`,
    );
  }
});

test("contract-only: runner skips honestly when no system browser is found", () => {
  const report = buildImageSkipReport();
  assert.equal(report.status, "skipped");
  assert.equal(report.skipCode, "no-system-browser-binary");
  assert.deepEqual(report.browser.searched, [...SYSTEM_BROWSER_CANDIDATES]);
  const validation = validateWasmWebGpuImageReport(report);
  assert.equal(validation.valid, true, validation.errors.join("; "));
  assert.equal(
    validateWasmWebGpuImageReport(skippedImageReport()).valid,
    true,
  );
});

test("contract-only: runner failure report is rejected by the validator", () => {
  const fixture = passedImageReport();
  const report = buildImageFailedReport(
    syntheticBrowser(fixture.browser),
    new Error("image probe failed closed"),
  );
  assert.equal(report.status, "failed");
  const validation = validateWasmWebGpuImageReport(report);
  assert.equal(validation.valid, false);
  assert.ok(validation.errors.some(error => /status/.test(error)));
  assert.equal(validateWasmWebGpuImageReport(failedImageReport("image failed")).valid, false);
});

test("contract-only: runner rejects failed page results and malformed routes", () => {
  const fixture = passedImageReport();
  assert.throws(
    () =>
      normalizeImageResult(
        { ok: false, error: "texture upload failed" },
        syntheticBrowser(fixture.browser),
        syntheticChrome(fixture.browser),
      ),
    /reported failure/,
  );
  const mismatched = passedPageResult(fixture);
  mismatched.finishRoute = 2;
  assert.throws(
    () =>
      normalizeImageResult(
        mismatched,
        syntheticBrowser(fixture.browser),
        syntheticChrome(fixture.browser),
      ),
    /finish route/,
  );
  for (const failureStage of [16, 17, 18]) {
    const unsupported = unavailablePageResult(unavailableImageReport("draw"));
    unsupported.routeCode = 2;
    unsupported.finishRoute = 2;
    unsupported.failureStage = failureStage;
    unsupported.failureStageName = "sceneValidation";
    assert.throws(
      () =>
        normalizeImageResult(
          unsupported,
          syntheticBrowser(fixture.browser),
          syntheticChrome(fixture.browser),
        ),
      /unsupported-scene validation/,
    );
  }
});

test("contract-only: runner output cannot validate fabricated image or upload claims", () => {
  const fixture = passedImageReport();
  const assertRejected = mutate => {
    const pageResult = passedPageResult(fixture);
    mutate(pageResult);
    let report;
    try {
      report = normalizeImageResult(
        pageResult,
        syntheticBrowser(fixture.browser),
        syntheticChrome(fixture.browser),
      );
    } catch {
      return;
    }
    const validation = validateWasmWebGpuImageReport(report);
    assert.equal(validation.valid, false);
    assert.ok(validation.errors.length > 0);
  };
  assertRejected(pageResult => {
    pageResult.platform.evidence.inputTexture.cpuFrameTextureUpload = true;
    pageResult.platform.evidence.inputTexture.cpuFrameTextureUploads = 1;
  });
  assertRejected(pageResult => {
    pageResult.platform.evidence.inputTexture.textureUploadCalls = 0;
    pageResult.platform.evidence.inputTexture.writeTextureCalls = 0;
  });
  assertRejected(pageResult => {
    pageResult.platform.evidence.sampler.magFilter = "linear";
    pageResult.platform.evidence.sampler.nearestFiltering = false;
  });
  assertRejected(pageResult => {
    pageResult.platform.evidence.bindGroup.bindGroupCreates = 0;
  });
  assertRejected(pageResult => {
    pageResult.platform.evidence.render.imageDrawCalls = 0;
    pageResult.platform.evidence.counters.imageDrawCalls = 0;
  });
  assertRejected(pageResult => {
    pageResult.platform.evidence.render.geometryOnly = true;
    pageResult.platform.evidence.render.imageDrawOnly = false;
  });
  assertRejected(pageResult => {
    pageResult.platform.evidence.copy.copyOperations = 0;
    pageResult.platform.evidence.counters.copyOperations = 0;
  });
  assertRejected(pageResult => {
    pageResult.readback.checksum = "0";
  });
  assertRejected(pageResult => {
    pageResult.readback = null;
  });
  assertRejected(pageResult => {
    pageResult.dom.domCanvas = false;
    pageResult.dom.inDom = false;
  });
  assertRejected(pageResult => {
    pageResult.platform.evidence = null;
    pageResult.platform.mappedBytesBase64 = null;
  });
});

test("image server serves wasm, modules, shader, config, and fail-closed errors", async () => {
  const fixtures = {
    pageHtml: Buffer.from(
      '<!doctype html><canvas id="sun-wasm-webgpu-image"></canvas>',
    ),
    module: Buffer.from("export const image = true;\n"),
    contractModule: Buffer.from("export const contract = true;\n"),
    fixtureModule: Buffer.from("export const fixture = true;\n"),
    runtimeModule: Buffer.from("export const runtime = true;\n"),
    canvasRuntimeModule: Buffer.from("export const canvas = true;\n"),
    platformModule: Buffer.from("export const platform = true;\n"),
    legacyPlatformModule: Buffer.from("export const legacyPlatform = true;\n"),
    shaderSource: Buffer.from("fn vertex_main() {}\nfn fragment_main() {}\n"),
    config: buildImageConfig(),
    wasmBytes: Buffer.from([0x00, 0x61, 0x73, 0x6d]),
  };
  const { server, port } = await startImageServer(fixtures);
  const base = `http://127.0.0.1:${port}`;
  const expectations = [
    [CANONICAL_PATHS.page, fixtures.pageHtml, "text/html; charset=utf-8"],
    [CANONICAL_PATHS.module, fixtures.module, "text/javascript; charset=utf-8"],
    [
      CANONICAL_PATHS.contract,
      fixtures.contractModule,
      "text/javascript; charset=utf-8",
    ],
    [
      CANONICAL_PATHS.fixture,
      fixtures.fixtureModule,
      "text/javascript; charset=utf-8",
    ],
    [
      CANONICAL_PATHS.runtime,
      fixtures.runtimeModule,
      "text/javascript; charset=utf-8",
    ],
    [
      CANONICAL_PATHS.canvasRuntime,
      fixtures.canvasRuntimeModule,
      "text/javascript; charset=utf-8",
    ],
    [
      CANONICAL_PATHS.platform,
      fixtures.platformModule,
      "text/javascript; charset=utf-8",
    ],
    [
      CANONICAL_PATHS.legacyPlatform,
      fixtures.legacyPlatformModule,
      "text/javascript; charset=utf-8",
    ],
    [
      CANONICAL_PATHS.shader,
      fixtures.shaderSource,
      "text/plain; charset=utf-8",
    ],
    ["__image/config.json", fixtures.config, "application/json; charset=utf-8"],
    ["__image/wasm.wasm", fixtures.wasmBytes, "application/wasm"],
  ];
  try {
    for (const [pathname, expected, contentType] of expectations) {
      const urlPath = pathname.startsWith("/") ? pathname : `/${pathname}`;
      const response = await fetch(`${base}${urlPath}`);
      assert.equal(response.status, 200, pathname);
      assert.equal(response.headers.get("content-type"), contentType, pathname);
      assert.equal(response.headers.get("cache-control"), "no-store", pathname);
      assert.equal(
        response.headers.get("x-content-type-options"),
        "nosniff",
        pathname,
      );
      assertResponseBytes(await response.arrayBuffer(), expected, pathname);
    }
    const favicon = await fetch(`${base}/favicon.ico`);
    assert.equal(favicon.status, 204);
    assert.equal((await favicon.arrayBuffer()).byteLength, 0);
    const missing = await fetch(`${base}/not-a-route`);
    assert.equal(missing.status, 404);
    assert.match(await missing.text(), /unknown image probe route/);
    const method = await fetch(`${base}/${CANONICAL_PATHS.page}`, {
      method: "POST",
    });
    assert.equal(method.status, 405);
    assert.equal(await method.text(), "method not allowed");
  } finally {
    await closeServer(server);
  }
  assert.equal(server.listening, false);
});
