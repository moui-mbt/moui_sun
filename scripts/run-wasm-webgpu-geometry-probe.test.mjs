#!/usr/bin/env node

import assert from "node:assert/strict";
import test from "node:test";

import {
  buildGeometryConfig,
  buildGeometryFailedReport,
  buildGeometryLaunchArgs,
  buildGeometrySkipReport,
  GEOMETRY_ARTIFACT_DIR,
  GEOMETRY_REPORT_PATH,
  normalizeGeometryResult,
  startGeometryServer,
  SYSTEM_BROWSER_SEARCHES,
} from "./run-wasm-webgpu-geometry-probe.mjs";
import {
  CANONICAL_PATHS,
  CLAIM_SCOPE,
  EVIDENCE_BOUNDARY,
  EXPECTED_CPU_CHECKSUM,
  EXPECTED_SCENE_HEIGHT,
  EXPECTED_SCENE_WIDTH,
  REQUIRED_WEBGPU_LAUNCH_ARGS,
  SYSTEM_BROWSER_CANDIDATES,
  UNAVAILABLE_STAGES,
  bytesToBase64,
  decodeCanonicalBase64,
  validateWasmWebGpuGeometryReport,
} from "../tools/validate-wasm-webgpu-geometry-report.mjs";
import {
  browserEvidence,
  failedReport,
  fixtureBytes,
  passedReport,
  partialPassedReport,
  skippedReport,
  unavailableReport,
} from "../tests/wasm_webgpu_geometry_probe/report-fixtures.mjs";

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

const referencePageResult = fixture => {
  const referenceBytes = fixtureBytes();
  return {
    wordCount: referenceBytes.length / 4,
    byteCount: referenceBytes.length,
    checksum: EXPECTED_CPU_CHECKSUM,
    nonClearPixelCount: fixture.reference.nonClearPixelCount,
    probes: fixture.reference.probes,
    bytesBase64: bytesToBase64(referenceBytes),
  };
};

const passedPageResult = fixture => {
  const readbackBytes = decodeCanonicalBase64(fixture.readback.bytesBase64);
  const encoded = bytesToBase64(readbackBytes);
  return {
    ok: true,
    config: buildGeometryConfig(),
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
      counters: { ...fixture.geometry.counters },
      acquisitionEvidence: {
        attempts: fixture.attempts,
        adapter: fixture.adapter,
        devicePresent: fixture.device.present,
        queuePresent: fixture.device.queuePresent,
      },
      evidence: {
        ...fixture.geometry,
        readback: fixture.readback,
        presentation: fixture.presentation,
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
    config: buildGeometryConfig(),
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

test("geometry launch args enable SwiftShader WebGPU and never disable the GPU", () => {
  const args = buildGeometryLaunchArgs({ headlessFlag: "--headless=new" });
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

test("geometry runner searches every required system browser candidate", () => {
  assert.deepEqual([...SYSTEM_BROWSER_SEARCHES], [...SYSTEM_BROWSER_CANDIDATES]);
  assert.deepEqual([...SYSTEM_BROWSER_CANDIDATES], [
    "google-chrome",
    "google-chrome-stable",
    "chromium",
    "chromium-browser",
    "chrome",
  ]);
});

test("geometry config and artifact paths match the bounded scene contract", () => {
  const config = buildGeometryConfig();
  assert.equal(config.width, EXPECTED_SCENE_WIDTH);
  assert.equal(config.height, EXPECTED_SCENE_HEIGHT);
  assert.equal(config.canvasId, "sun-wasm-webgpu-geometry");
  assert.equal(config.evidenceBoundary, EVIDENCE_BOUNDARY);
  assert.equal(config.shaderPath, `/${CANONICAL_PATHS.shader}`);
  assert.equal(GEOMETRY_ARTIFACT_DIR, "artifacts/wasm-webgpu-geometry-probe");
  assert.equal(GEOMETRY_REPORT_PATH, CANONICAL_PATHS.report);
});

test("contract-only: runner normalizes bounded passed fixture without real browser claims", () => {
  const fixture = passedReport();
  const report = normalizeGeometryResult(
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
  assert.equal(report.readbackParity.gradientParity, "exact");
  assert.equal(report.presentation.domReadbackChecksum, EXPECTED_CPU_CHECKSUM);
  const validation = validateWasmWebGpuGeometryReport(report);
  assert.equal(validation.valid, true, validation.errors.join("; "));
});

test("contract-only: runner normalizes partial-gradient fixture with explicit delta", () => {
  const fixture = partialPassedReport();
  const report = normalizeGeometryResult(
    passedPageResult(fixture),
    syntheticBrowser(fixture.browser),
    syntheticChrome(fixture.browser),
  );
  assert.equal(report.status, "passed");
  assert.equal(report.readbackParity.gradientParity, "partial");
  assert.equal(report.readbackParity.gradientExact, false);
  assert.equal(report.readbackParity.gradientMaxDelta, 1);
  assert.notEqual(report.readback.checksum, EXPECTED_CPU_CHECKSUM);
  const validation = validateWasmWebGpuGeometryReport(report);
  assert.equal(validation.valid, true, validation.errors.join("; "));
});

test("contract-only: runner normalizes every honest unavailable stage fixture", () => {
  for (const stage of UNAVAILABLE_STAGES) {
    const fixture = unavailableReport(stage);
    const report = normalizeGeometryResult(
      unavailablePageResult(fixture),
      syntheticBrowser(fixture.browser),
      syntheticChrome(fixture.browser),
    );
    assert.equal(report.status, "unavailable", stage);
    assert.equal(report.unavailableStage, stage);
    assert.equal(report.routes.failureStageName, stage);
    assert.equal(report.routes.platformRouteObserved, false);
    assert.equal(report.routes.presentRouteObserved, false);
    assert.equal(report.geometry, undefined);
    assert.equal(report.readback, undefined);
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
    const validation = validateWasmWebGpuGeometryReport(report);
    assert.equal(
      validation.valid,
      true,
      `${stage}: ${validation.errors.join("; ")}`,
    );
  }
});

test("contract-only: runner skips honestly when no system browser is found", () => {
  const report = buildGeometrySkipReport();
  assert.equal(report.status, "skipped");
  assert.equal(report.skipCode, "no-system-browser-binary");
  assert.deepEqual(report.browser.searched, [...SYSTEM_BROWSER_CANDIDATES]);
  const validation = validateWasmWebGpuGeometryReport(report);
  assert.equal(validation.valid, true, validation.errors.join("; "));
});

test("contract-only: runner failure report is rejected by the validator", () => {
  const fixture = browserEvidence();
  const report = buildGeometryFailedReport(
    syntheticBrowser(fixture),
    new Error("geometry probe failed closed"),
  );
  assert.equal(report.status, "failed");
  const validation = validateWasmWebGpuGeometryReport(report);
  assert.equal(validation.valid, false);
  assert.ok(validation.errors.some(error => /status/.test(error)));
});

test("contract-only: runner rejects failed page results and malformed routes", () => {
  const fixture = passedReport();
  assert.throws(
    () =>
      normalizeGeometryResult(
        { ok: false, error: "draw failed" },
        syntheticBrowser(fixture.browser),
        syntheticChrome(fixture.browser),
      ),
    /reported failure/,
  );
  const mismatched = passedPageResult(fixture);
  mismatched.finishRoute = 2;
  assert.throws(
    () =>
      normalizeGeometryResult(
        mismatched,
        syntheticBrowser(fixture.browser),
        syntheticChrome(fixture.browser),
      ),
    /finish route/,
  );
  const unsupported = unavailablePageResult(unavailableReport("draw"));
  unsupported.routeCode = 2;
  unsupported.finishRoute = 2;
  unsupported.failureStage = 16;
  unsupported.failureStageName = "sceneValidation";
  assert.throws(
    () =>
      normalizeGeometryResult(
        unsupported,
        syntheticBrowser(fixture.browser),
        syntheticChrome(fixture.browser),
      ),
    /unsupported-scene validation/,
  );
});

test("contract-only: runner output cannot validate fabricated GPU or CPU-texture claims", () => {
  const fixture = passedReport();
  const assertRejected = mutate => {
    const pageResult = passedPageResult(fixture);
    mutate(pageResult);
    let report;
    try {
      report = normalizeGeometryResult(
        pageResult,
        syntheticBrowser(fixture.browser),
        syntheticChrome(fixture.browser),
      );
    } catch {
      return;
    }
    const validation = validateWasmWebGpuGeometryReport(report);
    assert.equal(validation.valid, false);
    assert.ok(validation.errors.length > 0);
  };
  assertRejected(pageResult => {
    pageResult.platform.evidence.texture.cpuFrameTextureUpload = true;
    pageResult.platform.evidence.texture.textureUploadCalls = 1;
  });
  assertRejected(pageResult => {
    pageResult.platform.evidence.shader.geometryShaderUsesVertexIndexBuffers =
      false;
  });
  assertRejected(pageResult => {
    pageResult.platform.evidence.render.drawCalls = 0;
    pageResult.platform.evidence.counters.drawCalls = 0;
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

test("geometry server serves wasm, modules, shader, and config with fail-closed routing", async () => {
  const fixtures = {
    pageHtml: Buffer.from(
      '<!doctype html><canvas id="sun-wasm-webgpu-geometry"></canvas>',
    ),
    module: Buffer.from("export const geometry = true;\n"),
    contractModule: Buffer.from("export const contract = true;\n"),
    runtimeModule: Buffer.from("export const runtime = true;\n"),
    canvasRuntimeModule: Buffer.from("export const canvas = true;\n"),
    platformModule: Buffer.from("export const platform = true;\n"),
    shaderSource: Buffer.from("fn vertex_main() {}\nfn fragment_main() {}\n"),
    config: buildGeometryConfig(),
    wasmBytes: Buffer.from([0x00, 0x61, 0x73, 0x6d]),
  };
  const { server, port } = await startGeometryServer(fixtures);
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
      CANONICAL_PATHS.shader,
      fixtures.shaderSource,
      "text/plain; charset=utf-8",
    ],
    ["__geometry/config.json", fixtures.config, "application/json; charset=utf-8"],
    ["__geometry/wasm.wasm", fixtures.wasmBytes, "application/wasm"],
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
    assert.match(await missing.text(), /unknown geometry probe route/);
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

test("contract-only: fixture skipped and failed reports remain pinned by validator", () => {
  const skippedValidation = validateWasmWebGpuGeometryReport(skippedReport());
  assert.equal(skippedValidation.valid, true, skippedValidation.errors.join("; "));
  const failedValidation = validateWasmWebGpuGeometryReport(
    failedReport("copy failed closed"),
  );
  assert.equal(failedValidation.valid, false);
});
