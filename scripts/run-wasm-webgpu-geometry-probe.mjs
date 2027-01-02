#!/usr/bin/env node

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join, relative, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  CANONICAL_PATHS,
  CLAIM_KEYS,
  CLAIM_SCOPE,
  EVIDENCE_BOUNDARY,
  EXPECTED_CPU_CHECKSUM,
  EXPECTED_DRAW_COUNT,
  EXPECTED_PIXEL_COUNT,
  EXPECTED_RGBA_BYTE_COUNT,
  EXPECTED_ROW_BYTES,
  EXPECTED_SCENE_HEIGHT,
  EXPECTED_SCENE_WIDTH,
  EXPECTED_NON_CLEAR_PIXEL_COUNT,
  EXPECTED_OPAQUE_PIXEL_COUNT,
  EXPECTED_GRADIENT_PIXEL_COUNT,
  FALLBACK_ROUTE,
  PLATFORM_ROUTE,
  PRESENT_ROUTE,
  PROBE_LABEL,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  SCENE_LABEL,
  SYSTEM_BROWSER_CANDIDATES,
  UNAVAILABLE_STAGE_CODES,
  analyzeGeometryReadback,
  bytesToBase64,
  decodeCanonicalBase64,
  fnv1a64,
  validateWasmWebGpuGeometryReport,
} from "../tools/validate-wasm-webgpu-geometry-report.mjs";
import { RESULT_KEY as PROBE_RESULT_KEY } from "../tests/wasm_webgpu_geometry_probe/contract.mjs";
import {
  buildProbeLaunchArgs,
  CdpClient,
  cleanupResources,
  findSystemBrowser,
  launchChrome,
  waitForProbeResult,
} from "./run-wasm-webgpu-probe.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const root = resolve(here, "..");
const artifactDir = join(root, "artifacts", "wasm-webgpu-geometry-probe");
const wasmPath = join(
  root,
  "_build",
  "wasm-gc",
  "debug",
  "build",
  "wzzc-dev",
  "moui_sun_tests",
  "wasm_webgpu_geometry_probe",
  "wasm_webgpu_geometry_probe.wasm",
);

export const GEOMETRY_RESULT_KEY = PROBE_RESULT_KEY;
export const GEOMETRY_REPORT_PATH = CANONICAL_PATHS.report;
export const GEOMETRY_ARTIFACT_DIR = "artifacts/wasm-webgpu-geometry-probe";
export const SYSTEM_BROWSER_SEARCHES = Object.freeze([
  ...SYSTEM_BROWSER_CANDIDATES,
]);

const CANVAS_ID = "sun-wasm-webgpu-geometry";
const DOM_PRESENTATION_ROUTE =
  "DOM Canvas2D putImageData from mapped WebGPU geometry readback";

const reportPath = join(root, CANONICAL_PATHS.report);
const summaryPath = join(root, CANONICAL_PATHS.summary);
const logPath = join(root, CANONICAL_PATHS.log);

const toRepoPath = path => relative(root, path).replaceAll("\\", "/");
const paths = Object.freeze({ ...CANONICAL_PATHS });

const isRecord = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isNonEmptyString = value =>
  typeof value === "string" && value.trim().length > 0;

export const buildGeometryLaunchArgs = browser =>
  buildProbeLaunchArgs(browser);

export const buildGeometryConfig = () => ({
  width: EXPECTED_SCENE_WIDTH,
  height: EXPECTED_SCENE_HEIGHT,
  canvasId: CANVAS_ID,
  evidenceBoundary: EVIDENCE_BOUNDARY,
  shaderPath: `/${CANONICAL_PATHS.shader}`,
});

const assertGeometryConfig = config => {
  if (!isRecord(config)) {
    throw new Error("geometry probe config must be an object");
  }
  if (
    config.width !== EXPECTED_SCENE_WIDTH ||
    config.height !== EXPECTED_SCENE_HEIGHT ||
    config.canvasId !== CANVAS_ID ||
    config.evidenceBoundary !== EVIDENCE_BOUNDARY ||
    config.shaderPath !== `/${CANONICAL_PATHS.shader}`
  ) {
    throw new Error(
      "geometry probe config does not match the bounded 64x48 scene contract",
    );
  }
};

const runCommand = (command, args, options = {}) => {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    timeout: 120000,
    ...options,
  });
  if (result.error) {
    throw new Error(
      `${command} ${args.join(" ")} failed to launch: ${result.error.message}`,
    );
  }
  if (result.status !== 0) {
    const stderr = String(result.stderr ?? "").trim().slice(0, 4000);
    const stdout = String(result.stdout ?? "").trim().slice(0, 4000);
    throw new Error(
      `${command} ${args.join(" ")} failed with status ${result.status}${stderr ? `\n${stderr}` : ""}${stdout ? `\n${stdout}` : ""}`,
    );
  }
  return result;
};

export const prepareGeometryFixtures = () => {
  runCommand("moon", [
    "build",
    "tests/wasm_webgpu_geometry_probe",
    "--target",
    "wasm-gc",
  ]);
  const wasmBytes = readFileSync(wasmPath);
  if (
    wasmBytes.length <= 8 ||
    wasmBytes[0] !== 0x00 ||
    wasmBytes[1] !== 0x61 ||
    wasmBytes[2] !== 0x73 ||
    wasmBytes[3] !== 0x6d
  ) {
    throw new Error(
      "built wasm-gc geometry probe artifact is missing the wasm binary header",
    );
  }
  return {
    pageHtml: readFileSync(join(root, CANONICAL_PATHS.page)),
    module: readFileSync(join(root, CANONICAL_PATHS.module)),
    contractModule: readFileSync(join(root, CANONICAL_PATHS.contract)),
    runtimeModule: readFileSync(join(root, CANONICAL_PATHS.runtime)),
    canvasRuntimeModule: readFileSync(join(root, CANONICAL_PATHS.canvasRuntime)),
    platformModule: readFileSync(join(root, CANONICAL_PATHS.platform)),
    shaderSource: readFileSync(join(root, CANONICAL_PATHS.shader)),
    wasmBytes,
  };
};

const serverError = message => ({
  body: Buffer.from(message, "utf8"),
  contentType: "text/plain; charset=utf-8",
});

export const startGeometryServer = async fixtures => {
  const routes = new Map([
    [
      `/${CANONICAL_PATHS.page}`,
      {
        body: fixtures.pageHtml,
        contentType: "text/html; charset=utf-8",
      },
    ],
    [
      `/${CANONICAL_PATHS.module}`,
      {
        body: fixtures.module,
        contentType: "text/javascript; charset=utf-8",
      },
    ],
    [
      `/${CANONICAL_PATHS.contract}`,
      {
        body: fixtures.contractModule,
        contentType: "text/javascript; charset=utf-8",
      },
    ],
    [
      `/${CANONICAL_PATHS.runtime}`,
      {
        body: fixtures.runtimeModule,
        contentType: "text/javascript; charset=utf-8",
      },
    ],
    [
      `/${CANONICAL_PATHS.canvasRuntime}`,
      {
        body: fixtures.canvasRuntimeModule,
        contentType: "text/javascript; charset=utf-8",
      },
    ],
    [
      `/${CANONICAL_PATHS.platform}`,
      {
        body: fixtures.platformModule,
        contentType: "text/javascript; charset=utf-8",
      },
    ],
    [
      `/${CANONICAL_PATHS.shader}`,
      {
        body: fixtures.shaderSource,
        contentType: "text/plain; charset=utf-8",
      },
    ],
    [
      "/__geometry/config.json",
      {
        body: Buffer.from(
          `${JSON.stringify(fixtures.config, null, 2)}\n`,
          "utf8",
        ),
        contentType: "application/json; charset=utf-8",
      },
    ],
    [
      "/__geometry/wasm.wasm",
      {
        body: fixtures.wasmBytes,
        contentType: "application/wasm",
      },
    ],
  ]);

  const server = createServer((request, response) => {
    if (request.method !== "GET") {
      response.writeHead(405, {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      response.end("method not allowed");
      return;
    }
    const pathname = new URL(
      request.url ?? "/",
      "http://127.0.0.1",
    ).pathname;
    if (pathname === "/favicon.ico") {
      response.writeHead(204, { "Cache-Control": "no-store" });
      response.end();
      return;
    }
    const entry = routes.get(pathname);
    if (!entry) {
      const error = serverError(`unknown geometry probe route: ${pathname}`);
      response.writeHead(404, {
        "Content-Type": error.contentType,
        "Content-Length": error.body.length,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      response.end(error.body);
      return;
    }
    response.writeHead(200, {
      "Content-Type": entry.contentType,
      "Content-Length": entry.body.length,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    response.end(entry.body);
  });

  return new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        reject(new Error("geometry probe server did not bind an IPv4 port"));
        return;
      }
      resolveListen({ server, port: address.port });
    });
  });
};

const claimsEvidence = () =>
  Object.fromEntries(CLAIM_KEYS.map(key => [key, false]));

const baseReport = () => ({
  schemaVersion: REPORT_SCHEMA_VERSION,
  kind: REPORT_KIND,
  evidenceBoundary: EVIDENCE_BOUNDARY,
  generatedAt: new Date().toISOString(),
  probe: PROBE_LABEL,
  scene: SCENE_LABEL,
  target: "wasm-gc",
  sceneSize: {
    width: EXPECTED_SCENE_WIDTH,
    height: EXPECTED_SCENE_HEIGHT,
  },
  pixelCount: EXPECTED_PIXEL_COUNT,
  rgbaByteCount: EXPECTED_RGBA_BYTE_COUNT,
  rowBytes: EXPECTED_ROW_BYTES,
  claimsScope: CLAIM_SCOPE,
  claims: claimsEvidence(),
  paths: { ...paths },
});

const browserEvidence = (browser, chrome, pageResult) => {
  const userAgent =
    isNonEmptyString(pageResult.userAgent)
      ? pageResult.userAgent
      : chrome.versionInfo?.["User-Agent"];
  if (!isNonEmptyString(userAgent)) {
    throw new Error("browser evidence omitted navigator.userAgent");
  }
  if (!isNonEmptyString(chrome.versionInfo?.Browser)) {
    throw new Error("CDP /json/version omitted the browser version");
  }
  const launchArgs = chrome.args.filter(
    value =>
      typeof value === "string" &&
      value.startsWith("--") &&
      !value.startsWith("--user-data-dir="),
  );
  return {
    binary: browser.binary,
    binaryPath: browser.binaryPath,
    binaryVersion: browser.binaryVersion,
    version: chrome.versionInfo.Browser,
    userAgent,
    headless: true,
    headlessFlag: browser.headlessFlag,
    remoteDebugging: true,
    remoteDebuggingPort: chrome.port,
    launchArgs,
    searched: [...SYSTEM_BROWSER_SEARCHES],
  };
};

const bytesEqual = (left, right) => {
  if (!left || !right || left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
};

const cloneRecord = value =>
  value === null || value === undefined ? value : structuredClone(value);

const acquisitionEvidence = platform => {
  const acquisition = platform.acquisitionEvidence;
  if (!isRecord(acquisition)) {
    throw new Error("geometry probe omitted platform acquisition evidence");
  }
  return {
    attempts: Array.isArray(acquisition.attempts)
      ? acquisition.attempts.map(attempt => cloneRecord(attempt))
      : acquisition.attempts,
    adapter:
      acquisition.adapter === undefined || acquisition.adapter === null
        ? null
        : cloneRecord(acquisition.adapter),
    device: {
      present: acquisition.devicePresent === true,
      queuePresent: acquisition.queuePresent === true,
    },
  };
};

const canvasDetails = dom => ({
  tagName: dom.tagName,
  domCanvas: dom.domCanvas,
  inDom: dom.inDom,
  contextType: dom.contextType,
  contextIsCanvasRenderingContext2D:
    dom.contextIsCanvasRenderingContext2D,
  width: dom.width,
  height: dom.height,
  putImageDataCalls: dom.putImageDataCalls,
  getImageDataCalls: dom.getImageDataCalls,
});

const isRealDomCanvas = dom =>
  dom.tagName === "CANVAS" &&
  dom.domCanvas === true &&
  dom.inDom === true &&
  dom.contextType === "2d" &&
  dom.contextIsCanvasRenderingContext2D === true;

const canvasPresentCount = (pageResult, dom) => {
  if (Number.isInteger(pageResult.probe?.canvasPresentCount)) {
    return pageResult.probe.canvasPresentCount;
  }
  if (Number.isInteger(dom.frameCount)) return dom.frameCount;
  return 0;
};

const stageForCode = code => {
  for (const [stage, stageCode] of Object.entries(UNAVAILABLE_STAGE_CODES)) {
    if (stageCode === code) return stage;
  }
  return null;
};

const UNAVAILABLE_REASON_FALLBACKS = Object.freeze({
  "navigator.gpu":
    "navigator.gpu is absent or does not expose requestAdapter(), so no adapter was requested and the WebGPU geometry route was unavailable",
  requestAdapter:
    "requestAdapter() returned null for both default and low-power preferences, so no adapter/device or GPU geometry route could start",
  requestDevice:
    "requestAdapter() returned an adapter but requestDevice() failed before a device/queue was created",
  queue:
    "requestDevice() returned a device but device.queue was absent, so no geometry buffers or commands could be submitted",
  buffer:
    "device.createBuffer failed while building the encoded vertex/index/readback GPU buffers",
  texture:
    "device.createTexture failed for the offscreen rgba8unorm geometry render target",
  shader:
    "WGSL shader module compilation failed, so the geometry render pipeline could not be created",
  pipeline:
    "device.createRenderPipeline failed for the geometry vertex/fragment pipeline",
  draw:
    "GPU geometry draw encoding failed before the two indexed draws were recorded",
  copy:
    "copyTextureToBuffer failed while copying the rendered offscreen texture into the mapped readback buffer",
  map:
    "readback buffer.mapAsync failed before the rendered texture could be mapped for readback",
  readback:
    "getMappedRange/unmap failed: mapped readback did not return the full 12288 rendered bytes",
  checksum:
    "readback checksum mismatch against CPU reference: opaque rectangle/background pixel comparison failed, so WebGPU presentation was rejected",
  present:
    "DOM canvas presentation failed for mapped GPU readback; renderer fell back to Canvas2D CPU reference presentation",
  fallbackPresent:
    "fallback Canvas2D presentation failed at fallbackPresent, so the bounded scene was not presented by either WebGPU or Canvas2D fallback",
});

const unavailableReasonFor = (stage, pageResult, platform) => {
  const candidate = isNonEmptyString(pageResult.unavailableReason)
    ? pageResult.unavailableReason
    : isNonEmptyString(platform.failureReason)
      ? platform.failureReason
      : null;
  if (stage === "fallbackPresent") {
    const required = ["fallback", "canvas", "present"];
    if (
      candidate &&
      required.every(token => candidate.toLowerCase().includes(token))
    ) {
      return candidate;
    }
    const detail = candidate ? ` (detail: ${candidate})` : "";
    return `${UNAVAILABLE_REASON_FALLBACKS.fallbackPresent}${detail}`;
  }
  return candidate ?? UNAVAILABLE_REASON_FALLBACKS[stage];
};

const classifyProbeRoute = pageResult => {
  if (!Number.isInteger(pageResult.routeCode)) {
    throw new Error("geometry probe result omitted a numeric routeCode");
  }
  if (!Number.isInteger(pageResult.failureStage)) {
    throw new Error("geometry probe result omitted a numeric failureStage");
  }
  if (!Number.isInteger(pageResult.startRoute)) {
    throw new Error("geometry probe result omitted a numeric startRoute");
  }
  if (pageResult.finishRoute !== pageResult.routeCode) {
    throw new Error(
      `geometry probe finish route ${pageResult.finishRoute} does not match routeCode ${pageResult.routeCode}`,
    );
  }
  if (pageResult.routeCode === 1 && pageResult.failureStage === 0) {
    if (pageResult.startRoute !== 0) {
      throw new Error(
        "passed WebGPU geometry route did not start with routeCode 0 (submitted)",
      );
    }
    return { status: "passed", stage: null };
  }
  const stage = stageForCode(pageResult.failureStage);
  const reportedName = pageResult.failureStageName;
  if (
    pageResult.routeCode === 2 &&
    stage !== null &&
    UNAVAILABLE_STAGE_CODES[stage] >= 1 &&
    UNAVAILABLE_STAGE_CODES[stage] <= 14
  ) {
    if (
      isNonEmptyString(reportedName) &&
      reportedName !== stage
    ) {
      throw new Error(
        `geometry probe failureStageName ${JSON.stringify(reportedName)} does not match stage ${stage} for failureStage ${pageResult.failureStage}`,
      );
    }
    if (
      pageResult.unavailableStage !== undefined &&
      pageResult.unavailableStage !== stage
    ) {
      throw new Error(
        `geometry probe unavailableStage ${JSON.stringify(pageResult.unavailableStage)} does not match stage ${stage}`,
      );
    }
    return { status: "unavailable", stage };
  }
  if (pageResult.routeCode === 3 && pageResult.failureStage === 15) {
    if (
      isNonEmptyString(reportedName) &&
      reportedName !== "fallbackPresent"
    ) {
      throw new Error(
        `geometry probe failureStageName ${JSON.stringify(reportedName)} does not match fallbackPresent`,
      );
    }
    if (
      pageResult.unavailableStage !== undefined &&
      pageResult.unavailableStage !== "fallbackPresent"
    ) {
      throw new Error(
        `geometry probe unavailableStage ${JSON.stringify(pageResult.unavailableStage)} does not match fallbackPresent`,
      );
    }
    return { status: "unavailable", stage: "fallbackPresent" };
  }
  if (
    pageResult.failureStage === 16 &&
    (pageResult.routeCode === 2 || pageResult.routeCode === 3)
  ) {
    const name = stageForCode(16) ?? "sceneValidation";
    throw new Error(
      `geometry probe observed unsupported-scene validation instead of the bounded fixture route (routeCode=${pageResult.routeCode}, failureStage=16, stage=${name})`,
    );
  }
  throw new Error(
    `geometry probe reported an unaccepted route/stage combination: routeCode=${pageResult.routeCode}, failureStage=${pageResult.failureStage}, failureStageName=${JSON.stringify(reportedName ?? null)}`,
  );
};

const extractPassedReadbackBytes = pageResult => {
  if (!isRecord(pageResult.readback)) {
    throw new Error(
      "passed WebGPU geometry route did not publish mapped readback evidence",
    );
  }
  const readbackBytes = decodeCanonicalBase64(
    pageResult.readback.bytesBase64,
  );
  if (!readbackBytes) {
    throw new Error("passed geometry readback bytesBase64 is not canonical base64");
  }
  if (readbackBytes.length !== EXPECTED_RGBA_BYTE_COUNT) {
    throw new Error(
      `passed geometry readback must contain ${EXPECTED_RGBA_BYTE_COUNT} bytes, got ${readbackBytes.length}`,
    );
  }
  if (pageResult.readback.byteCount !== readbackBytes.length) {
    throw new Error(
      `passed geometry readback byteCount ${pageResult.readback.byteCount} does not match decoded length ${readbackBytes.length}`,
    );
  }
  const checksum = fnv1a64(readbackBytes);
  if (pageResult.readback.checksum !== checksum) {
    throw new Error(
      `passed geometry readback checksum ${JSON.stringify(pageResult.readback.checksum)} does not match decoded bytes checksum ${checksum}`,
    );
  }
  const mappedBytes = decodeCanonicalBase64(
    pageResult.platform?.mappedBytesBase64,
  );
  if (!mappedBytes || !bytesEqual(readbackBytes, mappedBytes)) {
    throw new Error(
      "passed geometry readback bytes differ from the mapped GPU buffer bytes",
    );
  }
  return readbackBytes;
};

const referenceEvidence = reference => {
  if (!isRecord(reference)) {
    throw new Error("passed WebGPU geometry route omitted the MoonBit CPU reference");
  }
  const referenceBytes = decodeCanonicalBase64(reference.bytesBase64);
  if (!referenceBytes) {
    throw new Error("MoonBit CPU reference bytesBase64 is not canonical base64");
  }
  if (
    reference.wordCount !== referenceBytes.length / 4 ||
    reference.byteCount !== referenceBytes.length
  ) {
    throw new Error(
      "MoonBit CPU reference word/byte counts do not match its encoded RGBA bytes",
    );
  }
  if (fnv1a64(referenceBytes) !== reference.checksum) {
    throw new Error(
      "MoonBit CPU reference checksum does not match its encoded RGBA bytes",
    );
  }
  if (!Array.isArray(reference.probes)) {
    throw new Error("MoonBit CPU reference omitted deterministic probe pixels");
  }
  return {
    width: EXPECTED_SCENE_WIDTH,
    height: EXPECTED_SCENE_HEIGHT,
    pixelCount: EXPECTED_PIXEL_COUNT,
    rgbaByteCount: EXPECTED_RGBA_BYTE_COUNT,
    rowBytes: EXPECTED_ROW_BYTES,
    checksum: reference.checksum,
    nonClearPixelCount: reference.nonClearPixelCount,
    probes: reference.probes.map(probe => ({
      label: probe.label,
      x: probe.x,
      y: probe.y,
      kind: probe.kind,
      rgba: Array.isArray(probe.rgba) ? [...probe.rgba] : probe.rgba,
    })),
  };
};

const passedPresentation = (
  dom,
  config,
  counters,
  platformPresentation,
  readbackBytes,
) => {
  const presentedBytes = decodeCanonicalBase64(dom.presentedBase64);
  const domReadbackBytes = decodeCanonicalBase64(dom.domReadbackBase64);
  const presentedMatchesDomReadback = bytesEqual(
    presentedBytes,
    domReadbackBytes,
  );
  return {
    route: isRecord(platformPresentation)
      ? platformPresentation.route
      : null,
    presentCalls: counters.presentCalls,
    domCanvas: dom.domCanvas === true,
    canvasId: config.canvasId,
    fakeCanvas: !isRealDomCanvas(dom),
    presentedMatchesDomReadback,
    domReadbackByteLength: domReadbackBytes ? domReadbackBytes.length : 0,
    domReadbackChecksum: domReadbackBytes ? fnv1a64(domReadbackBytes) : null,
    domReadbackBase64: dom.domReadbackBase64 ?? null,
    canvas: canvasDetails(dom),
  };
};

const passedRoutes = (
  pageResult,
  geometry,
  counters,
  presentation,
  dom,
  readbackBytes,
) => {
  const geometryShaped =
    geometry.route === PLATFORM_ROUTE &&
    geometry.shader?.geometryShaderUsesVertexIndexBuffers === true &&
    geometry.shader?.fullscreenQuadShader === false &&
    geometry.shader?.textureLoadCalls === 0 &&
    geometry.shader?.cpuFrameTextureUpload === false &&
    geometry.texture?.textureUploadCalls === 0 &&
    geometry.texture?.cpuFrameTextureUploads === 0 &&
    geometry.texture?.cpuFrameTextureUpload === false &&
    geometry.buffers?.vertex?.writeBufferCalls === 1 &&
    geometry.buffers?.index?.writeBufferCalls === 1 &&
    geometry.render?.geometryOnly === true &&
    geometry.render?.fullscreenQuad === false;
  const gpuCountersShaped =
    counters.renderPipelinesCreated === 1 &&
    counters.renderPasses === 1 &&
    counters.drawCalls === EXPECTED_DRAW_COUNT &&
    counters.copyOperations === 1 &&
    counters.submittedCommandBuffers === 1 &&
    counters.mapCalls === 1 &&
    counters.readbackBytesRead === EXPECTED_RGBA_BYTE_COUNT &&
    counters.textureUploadCalls === 0 &&
    counters.cpuFrameTextureUploads === 0;
  const domReadbackBytes = decodeCanonicalBase64(dom.domReadbackBase64);
  const presentedBytes = decodeCanonicalBase64(dom.presentedBase64);
  const presentRouteObserved =
    presentation.route === DOM_PRESENTATION_ROUTE &&
    counters.presentCalls === 1 &&
    dom.domCanvas === true &&
    dom.inDom === true &&
    dom.contextType === "2d" &&
    dom.contextIsCanvasRenderingContext2D === true &&
    presentation.fakeCanvas === false &&
    bytesEqual(presentedBytes, domReadbackBytes) &&
    bytesEqual(domReadbackBytes, readbackBytes);
  return {
    routeCode: pageResult.routeCode,
    routeName: "webgpu-passed",
    failureStage: pageResult.failureStage,
    failureStageName: null,
    platformRouteObserved: geometryShaped && gpuCountersShaped,
    presentRouteObserved,
    fallbackRouteObserved: false,
    platformRoute: PLATFORM_ROUTE,
    presentRoute: PRESENT_ROUTE,
    fallbackRoute: null,
  };
};

const fallbackPresentation = (pageResult, dom) => {
  const presentedBytes = decodeCanonicalBase64(dom.presentedBase64);
  const domReadbackBytes = decodeCanonicalBase64(dom.domReadbackBase64);
  const presentedMatchesDomReadback = bytesEqual(
    presentedBytes,
    domReadbackBytes,
  );
  const presented =
    presentedBytes !== null &&
    domReadbackBytes !== null &&
    presentedMatchesDomReadback &&
    dom.frameCount >= 1;
  const failed = pageResult.failureStage === 15;
  if (failed) {
    return {
      route: FALLBACK_ROUTE,
      attempted: true,
      presented,
      presentCount: canvasPresentCount(pageResult, dom),
      putImageDataCalls: dom.putImageDataCalls,
      getImageDataCalls: dom.getImageDataCalls,
      presentedBase64: dom.presentedBase64 ?? null,
      domReadbackBase64: dom.domReadbackBase64 ?? null,
      presentedChecksum: presentedBytes ? fnv1a64(presentedBytes) : null,
      domReadbackChecksum: domReadbackBytes ? fnv1a64(domReadbackBytes) : null,
      presentedMatchesDomReadback,
    };
  }
  return {
    route: FALLBACK_ROUTE,
    presented,
    presentCount: canvasPresentCount(pageResult, dom),
    fakeCanvas: !isRealDomCanvas(dom),
    presentedMatchesDomReadback,
    presentedChecksum: presentedBytes ? fnv1a64(presentedBytes) : null,
    domReadbackChecksum: domReadbackBytes ? fnv1a64(domReadbackBytes) : null,
    presentedBase64: dom.presentedBase64 ?? null,
    domReadbackBase64: dom.domReadbackBase64 ?? null,
    canvas: canvasDetails(dom),
  };
};

const unavailableRoutes = (pageResult, stage, fallback) => {
  const failedFallback = stage === "fallbackPresent";
  const fallbackObserved =
    !failedFallback &&
    fallback.presented === true &&
    fallback.presentedMatchesDomReadback === true &&
    fallback.presentCount === 1 &&
    fallback.fakeCanvas === false;
  return {
    routeCode: pageResult.routeCode,
    routeName: failedFallback ? "failed" : "fallback-canvas2d",
    failureStage: pageResult.failureStage,
    failureStageName: stage,
    platformRouteObserved: false,
    presentRouteObserved: false,
    fallbackRouteObserved: fallbackObserved,
    platformRoute: null,
    presentRoute: null,
    fallbackRoute: failedFallback ? null : FALLBACK_ROUTE,
  };
};

const platformCounters = platform => {
  if (!isRecord(platform.counters)) {
    throw new Error("geometry probe omitted platform counters");
  }
  return structuredClone(platform.counters);
};

const pageEvidence = pageResult => {
  if (!isRecord(pageResult.page)) {
    throw new Error("geometry probe omitted browser page capability evidence");
  }
  return structuredClone(pageResult.page);
};

const probeDomEvidence = pageResult => {
  if (!isRecord(pageResult.dom)) {
    throw new Error("geometry probe omitted DOM Canvas2D evidence");
  }
  return structuredClone(pageResult.dom);
};

export const normalizeGeometryResult = (pageResult, browser, chrome) => {
  if (!pageResult || pageResult.ok !== true) {
    throw new Error(
      `WebGPU geometry probe page reported failure: ${pageResult?.error ?? "unknown error"}`,
    );
  }
  if (!isRecord(pageResult.platform)) {
    throw new Error("geometry probe omitted the SunWebGpuPlatform snapshot");
  }
  assertGeometryConfig(pageResult.config);
  const platform = pageResult.platform;
  const dom = probeDomEvidence(pageResult);
  const page = pageEvidence(pageResult);
  const acquisition = acquisitionEvidence(platform);
  const counters = platformCounters(platform);
  const browserReport = browserEvidence(browser, chrome, pageResult);
  const classification = classifyProbeRoute(pageResult);
  const common = {
    ...baseReport(),
    browser: browserReport,
    page,
  };

  if (classification.status === "passed") {
    if (!isRecord(platform.evidence)) {
      throw new Error(
        "passed WebGPU geometry route omitted platform geometry evidence",
      );
    }
    const evidence = platform.evidence;
    const geometry = {
      route: evidence.route,
      shader: cloneRecord(evidence.shader),
      buffers: cloneRecord(evidence.buffers),
      texture: cloneRecord(evidence.texture),
      render: cloneRecord(evidence.render),
      copy: cloneRecord(evidence.copy),
      counters: cloneRecord(evidence.counters),
      cleanup: cloneRecord(evidence.cleanup),
    };
    const geometryCounters = isRecord(geometry.counters)
      ? geometry.counters
      : counters;
    const readbackBytes = extractPassedReadbackBytes(pageResult);
    const evidenceReadback = isRecord(evidence.readback)
      ? evidence.readback
      : {};
    const readback = {
      byteCount: readbackBytes.length,
      bytesBase64: bytesToBase64(readbackBytes),
      checksum: fnv1a64(readbackBytes),
      mapped: evidenceReadback.mapped,
      bytesRead: evidenceReadback.bytesRead,
      byteLength: evidenceReadback.byteLength,
      mapCalls: evidenceReadback.mapCalls,
    };
    const presentation = passedPresentation(
      dom,
      pageResult.config,
      geometryCounters,
      evidence.presentation,
      readbackBytes,
    );
    const routes = passedRoutes(
      pageResult,
      geometry,
      geometryCounters,
      presentation,
      dom,
      readbackBytes,
    );
    return {
      ...common,
      status: "passed",
      attempts: acquisition.attempts,
      adapter: acquisition.adapter,
      device: acquisition.device,
      routes,
      geometry,
      reference: referenceEvidence(pageResult.reference),
      readback,
      readbackParity: analyzeGeometryReadback(readbackBytes),
      presentation,
    };
  }

  const stage = classification.stage;
  const fallback = fallbackPresentation(pageResult, dom);
  return {
    ...common,
    status: "unavailable",
    attempts: acquisition.attempts,
    adapter: acquisition.adapter,
    device: acquisition.device,
    routes: unavailableRoutes(pageResult, stage, fallback),
    unavailableStage: stage,
    unavailableReason: unavailableReasonFor(stage, pageResult, platform),
    observedCounters: counters,
    fallbackPresentation: fallback,
  };
};

const skippedBrowser = () => ({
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
  searched: [...SYSTEM_BROWSER_SEARCHES],
});

export const buildGeometrySkipReport = () => ({
  ...baseReport(),
  status: "skipped",
  browser: skippedBrowser(),
  skipCode: "no-system-browser-binary",
  skipReason:
    "No system Chrome/Chromium binary was found in PATH among google-chrome, google-chrome-stable, chromium, chromium-browser, or chrome, so the WebGPU geometry probe was not run and no adapter, device, pipeline, draw, readback, or presentation evidence was observed",
});

export const buildGeometryFailedReport = (browser, error) => ({
  ...baseReport(),
  status: "failed",
  browser: {
    binary: browser?.binary ?? null,
    binaryPath: browser?.binaryPath ?? null,
    binaryVersion: browser?.binaryVersion ?? null,
    version: null,
    userAgent: null,
    headless: false,
    headlessFlag: browser?.headlessFlag ?? null,
    remoteDebugging: false,
    remoteDebuggingPort: null,
    launchArgs: null,
    searched: [...SYSTEM_BROWSER_SEARCHES],
  },
  failureReason: String(error?.stack ?? error).slice(0, 8000),
});

const clipLogText = (value, limit = 4000) => {
  const text = String(value ?? "").trim() || "<empty>";
  return text.length > limit ? `${text.slice(0, limit)}\n<truncated>` : text;
};

export const collectLiveEvidence = async browser => {
  collectLiveEvidence.lastWarnings = [];
  collectLiveEvidence.lastDiagnostics = null;
  let server = null;
  let chrome = null;
  let cdp = null;
  try {
    const prepared = prepareGeometryFixtures();
    const fixtures = {
      ...prepared,
      config: buildGeometryConfig(),
    };
    const serverInfo = await startGeometryServer(fixtures);
    server = serverInfo.server;
    const pageUrl = `http://127.0.0.1:${serverInfo.port}/${CANONICAL_PATHS.page}`;
    chrome = await launchChrome(browser, pageUrl);
    cdp = new CdpClient(chrome.target.webSocketDebuggerUrl);
    await cdp.connect();
    const pageResult = await waitForProbeResult(cdp, {
      resultKey: GEOMETRY_RESULT_KEY,
      timeoutMs: 45000,
      label: "WebGPU geometry probe",
    });
    const report = normalizeGeometryResult(pageResult, browser, chrome);
    const validation = validateWasmWebGpuGeometryReport(report);
    if (!validation.valid) {
      throw new Error(
        `generated WebGPU geometry report failed validation: ${validation.errors.join("; ")}`,
      );
    }
    return {
      report,
      chromeInfo: {
        versionInfo: chrome.versionInfo,
        port: chrome.port,
        args: chrome.args,
        stdout: chrome.stdout(),
        stderr: chrome.stderr(),
      },
    };
  } finally {
    collectLiveEvidence.lastDiagnostics = chrome
      ? {
          port: chrome.port,
          versionInfo: chrome.versionInfo,
          stdout: chrome.stdout(),
          stderr: chrome.stderr(),
        }
      : null;
    collectLiveEvidence.lastWarnings = await cleanupResources({
      cdp,
      chrome,
      server,
    });
  }
};

const cleanupWarningLine = () =>
  collectLiveEvidence.lastWarnings?.length
    ? `- Harness cleanup warnings: ${collectLiveEvidence.lastWarnings.join("; ")}`
    : "- Harness cleanup warnings: none";

const summaryForPassed = report => {
  const parity = report.readbackParity;
  const gradientLine =
    parity.gradientParity === "exact"
      ? "exact byte equality with the CPU reference"
      : `partial gradient handling only, recorded max channel delta ${parity.gradientMaxDelta}`;
  return `# MoUI-Sun wasm-gc bounded WebGPU geometry probe

Status: **PASSED** (bounded Sun-owned WebGPU geometry rect/linear-gradient slice only)

- Evidence boundary: \`${report.evidenceBoundary}\`
- Browser: \`${report.browser.binary}\` \`${report.browser.version}\` (\`${report.browser.binaryVersion}\`), headless via CDP
- Launch args: ${report.browser.launchArgs.map(value => "`" + value + "`").join(", ")}
- Adapter: vendor \`${report.adapter.info.vendor}\`, architecture \`${report.adapter.info.architecture}\`, fallback=${report.adapter.isFallbackAdapter}, features=${report.adapter.features.length}, limits=${report.adapter.limitsCount}
- Adapter info: ${JSON.stringify(report.adapter.info)}
- Scene: ${report.scene}; ${report.sceneSize.width}x${report.sceneSize.height} = ${report.pixelCount} pixels / ${report.rgbaByteCount} RGBA bytes
- GPU geometry buffers: vertex ${report.geometry.buffers.vertex.byteLength} bytes stride ${report.geometry.buffers.vertex.stride}, index ${report.geometry.buffers.index.byteLength} bytes \`${report.geometry.buffers.index.format}\`, readback ${report.geometry.buffers.readback.byteLength} bytes
- WGSL geometry pipeline: \`${report.geometry.shader.source}\`, entry points ${report.geometry.shader.entryPoints.join(" / ")}, geometryShaderUsesVertexIndexBuffers=${report.geometry.shader.geometryShaderUsesVertexIndexBuffers}, fullscreenQuadShader=${report.geometry.shader.fullscreenQuadShader}, textureLoadCalls=${report.geometry.shader.textureLoadCalls}
- Draws: renderPasses=${report.geometry.render.renderPasses}, drawCalls=${report.geometry.render.drawCalls}, draws=${JSON.stringify(report.geometry.render.draws)}, clearBackground=${JSON.stringify(report.geometry.render.clearBackground)}
- Copy/readback: copyOperations=${report.geometry.copy.copyOperations}, bytesPerRow=${report.geometry.copy.bytesPerRow}, rowsPerImage=${report.geometry.copy.rowsPerImage}; mapped=${report.readback.mapped}, mapCalls=${report.readback.mapCalls}, bytesRead=${report.readback.bytesRead}; checksum \`${report.readback.checksum}\`
- CPU reference: ${report.reference.width}x${report.reference.height}, ${report.reference.rgbaByteCount} bytes, checksum \`${report.reference.checksum}\`, nonClearPixelCount=${report.reference.nonClearPixelCount}
- Pixel checks: backgroundExact=${parity.backgroundExact}, opaqueRectExact=${parity.opaqueRectExact}, opaquePixelCount=${parity.opaquePixelCount}, gradientPixelCount=${parity.gradientPixelCount}, gradient=${gradientLine}; probes=${JSON.stringify(parity.probes)}
- Presentation: ${report.presentation.route}; presentCalls=${report.presentation.presentCalls}, domCanvas=${report.presentation.domCanvas}, canvasId=\`${report.presentation.canvasId}\`, fakeCanvas=${report.presentation.fakeCanvas}, putImageDataCalls=${report.presentation.canvas.putImageDataCalls}, getImageDataCalls=${report.presentation.canvas.getImageDataCalls}, DOM checksum \`${report.presentation.domReadbackChecksum}\`
- Counters: buffers=${report.geometry.counters.bufferCreates}, writes=${report.geometry.counters.writeBufferCalls}, textures=${report.geometry.counters.textureCreates}, shaders=${report.geometry.counters.shaderModulesCreated}, pipelines=${report.geometry.counters.renderPipelinesCreated}, drawCalls=${report.geometry.counters.drawCalls}, copies=${report.geometry.counters.copyOperations}, mapCalls=${report.geometry.counters.mapCalls}, presentCalls=${report.geometry.counters.presentCalls}, textureUploads=${report.geometry.counters.textureUploadCalls}, cpuFrameTextureUploads=${report.geometry.counters.cpuFrameTextureUploads}
- Cleanup: cleanupCalls=${report.geometry.cleanup.cleanupCalls}, destroyedBuffers=${report.geometry.cleanup.destroyedBuffers}, destroyedTextures=${report.geometry.cleanup.destroyedTextures}, destroyedDevices=${report.geometry.cleanup.destroyedDevices}, warnings=${JSON.stringify(report.geometry.cleanup.warnings)}
${cleanupWarningLine()}

This observation covers only the bounded 64x48 Sun scene subset: an opaque solid
rectangle and a horizontal two-stop linear-gradient rectangle over a fixed
background, rendered from MoonBit-encoded vertex/index buffers by a WGSL geometry
pipeline on the reported headless SwiftShader software adapter. The GPU
readback is presented through a real DOM Canvas2D context. There is no hardware
GPU evidence, no physical-browser L3 evidence, no presentMs or timing
measurement, no full Sun WebGPU renderer/host surface, no claim for
paths/text/images/layers/transforms/filters/clips/strokes or rounded rectangles,
no parity beyond the recorded subset, no gate pass, and no superiority. The
Canvas2D route remains the production fallback for unsupported scenes.
`;
};

const summaryForUnavailable = report => {
  const attempts = report.attempts
    ? report.attempts
        .map(
          attempt =>
            `${attempt.powerPreference}=adapterFound:${attempt.adapterFound}`,
        )
        .join(", ")
    : "not requested";
  const adapter = report.adapter
    ? `vendor=${report.adapter.info?.vendor ?? "unknown"}, architecture=${report.adapter.info?.architecture ?? "unknown"}, fallback=${report.adapter.isFallbackAdapter}`
    : "none recorded";
  const fallbackLine =
    report.unavailableStage === "fallbackPresent"
      ? "- Canvas2D fallback presentation: attempted and failed; neither WebGPU nor Canvas2D presentation completed"
      : `- Canvas2D fallback presentation: presented=${report.fallbackPresentation.presented}, presentCount=${report.fallbackPresentation.presentCount}, checksum \`${report.fallbackPresentation.presentedChecksum}\`, DOM checksum \`${report.fallbackPresentation.domReadbackChecksum}\`, putImageDataCalls=${report.fallbackPresentation.canvas.putImageDataCalls}, getImageDataCalls=${report.fallbackPresentation.canvas.getImageDataCalls}`;
  return `# MoUI-Sun wasm-gc bounded WebGPU geometry probe

Status: **UNAVAILABLE** (fail-closed at stage \`${report.unavailableStage}\`)

- Evidence boundary: \`${report.evidenceBoundary}\`
- Browser: \`${report.browser.binary}\` \`${report.browser.version}\` (\`${report.browser.binaryVersion}\`), headless via CDP
- Launch args: ${report.browser.launchArgs.map(value => "`" + value + "`").join(", ")}
- Secure context: ${report.page.secureContext}; navigator.gpu present: ${report.page.hasGpu} (${report.page.gpuType})
- Unavailable stage: \`${report.unavailableStage}\`
- Reason: ${report.unavailableReason}
- requestAdapter attempts: ${attempts}
- Adapter observation: ${adapter}
- Device observation: present=${report.device.present}, queuePresent=${report.device.queuePresent}
- Observed counters: bufferCreates=${report.observedCounters.bufferCreates}, textureCreates=${report.observedCounters.textureCreates}, shaderModulesCreated=${report.observedCounters.shaderModulesCreated}, renderPipelinesCreated=${report.observedCounters.renderPipelinesCreated}, drawCalls=${report.observedCounters.drawCalls}, copyOperations=${report.observedCounters.copyOperations}, mapCalls=${report.observedCounters.mapCalls}, readbackBytesRead=${report.observedCounters.readbackBytesRead}, presentCalls=${report.observedCounters.presentCalls}, textureUploadCalls=${report.observedCounters.textureUploadCalls}, cpuFrameTextureUploads=${report.observedCounters.cpuFrameTextureUploads}, cleanupCalls=${report.observedCounters.cleanupCalls}, destroyedDevices=${report.observedCounters.destroyedDevices}
${fallbackLine}
${cleanupWarningLine()}

This is honest fail-closed evidence at the recorded stage only. A GPU pass is
not claimed; the geometry, reference, readback, and GPU presentation fields are
absent from the normalized report. Any stage 1..14 fallback records the actual
Canvas2D CPU reference presentation and its DOM readback. There is no hardware
GPU evidence, no physical-browser L3 evidence, no presentMs or timing, no full
Sun WebGPU renderer, no parity beyond the recorded subset, no gate pass, and no
superiority.
`;
};

const summaryForSkipped = () => `# MoUI-Sun wasm-gc bounded WebGPU geometry probe

Status: **SKIPPED**

- Skip code: \`no-system-browser-binary\`
- Browser candidates searched in PATH: ${SYSTEM_BROWSER_SEARCHES.map(value => `\`${value}\``).join(", ")}
- Evidence boundary: \`${EVIDENCE_BOUNDARY}\`

No system Chrome/Chromium binary was found in PATH, so the bounded WebGPU
geometry probe was **not observed**. This explicit SKIP is absence evidence
only: no browser, adapter, device, pipeline, draw, readback, or DOM presentation
evidence exists. It is not a passed claim and does not imply a hardware GPU,
physical-browser L3, presentMs/timing, full WebGPU renderer, parity, gate pass,
or superiority.
`;

const summaryForFailed = report => `# MoUI-Sun wasm-gc bounded WebGPU geometry probe

Status: **FAILED**

- Failure reason: ${report.failureReason}
- Evidence boundary: \`${report.evidenceBoundary}\`

The runner failed before producing validated passed/unavailable/skipped
evidence. The failed report is intentionally rejected by the validator and CI
fails closed.
`;

const writeReportPair = report => {
  mkdirSync(artifactDir, { recursive: true });
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  const summary =
    report.status === "passed"
      ? summaryForPassed(report)
      : report.status === "unavailable"
        ? summaryForUnavailable(report)
        : report.status === "skipped"
          ? summaryForSkipped()
          : summaryForFailed(report);
  writeFileSync(summaryPath, summary);
};

const writeRunLog = lines => {
  mkdirSync(artifactDir, { recursive: true });
  writeFileSync(
    logPath,
    `${lines.map(line => clipLogText(line, 4000)).join("\n")}\n`,
  );
};

const runLogForLaunched = (report, chromeInfo) => [
  `Status: ${report.status}${report.unavailableStage ? ` (${report.unavailableStage})` : ""}`,
  `Binary: ${report.browser.binaryPath}`,
  `Binary version: ${report.browser.binaryVersion}`,
  `CDP version: ${report.browser.version}`,
  `User-Agent: ${report.browser.userAgent}`,
  `Headless flag: ${report.browser.headlessFlag}`,
  `Remote debugging port: ${chromeInfo.port}`,
  `Chrome arguments: ${chromeInfo.args.join(" ")}`,
  `Launched page URL: http://127.0.0.1:<server-port>/${paths.page}`,
  `Scene: ${EXPECTED_SCENE_WIDTH}x${EXPECTED_SCENE_HEIGHT}, ${EXPECTED_PIXEL_COUNT} pixels, ${EXPECTED_RGBA_BYTE_COUNT} RGBA bytes, CPU reference checksum ${EXPECTED_CPU_CHECKSUM}`,
  "Chrome stdout:",
  clipLogText(chromeInfo.stdout),
  "Chrome stderr:",
  clipLogText(chromeInfo.stderr),
  `Harness cleanup warnings: ${collectLiveEvidence.lastWarnings?.length ? collectLiveEvidence.lastWarnings.join("; ") : "<none>"}`,
  report.status === "passed"
    ? `Readback checksum: ${report.readback.checksum}; gradientParity=${report.readbackParity.gradientParity}; gradientMaxDelta=${report.readbackParity.gradientMaxDelta}; opaqueRectExact=${report.readbackParity.opaqueRectExact}; counters: draws=${report.geometry.counters.drawCalls}, copies=${report.geometry.counters.copyOperations}, mapCalls=${report.geometry.counters.mapCalls}, presentCalls=${report.geometry.counters.presentCalls}, textureUploads=${report.geometry.counters.textureUploadCalls}`
    : report.status === "unavailable"
      ? `Unavailable stage: ${report.unavailableStage}; reason: ${report.unavailableReason}`
      : "",
  report.status === "passed"
    ? `Platform cleanup warnings: ${report.geometry.cleanup.warnings.length ? report.geometry.cleanup.warnings.join("; ") : "<none>"}`
    : "",
];

const main = async () => {
  mkdirSync(artifactDir, { recursive: true });
  const browser = findSystemBrowser();
  if (!browser) {
    const report = buildGeometrySkipReport();
    const validation = validateWasmWebGpuGeometryReport(report);
    if (!validation.valid) {
      console.error(
        `wasm-webgpu-geometry-probe: generated skip report failed validation: ${validation.errors.join("; ")}`,
      );
      return 1;
    }
    writeReportPair(report);
    writeRunLog([
      "Status: skipped",
      `Skip reason: ${report.skipReason}`,
      `Searched: ${report.browser.searched.join(", ")}`,
    ]);
    console.log(
      `wasm-webgpu-geometry-probe: skipped (${report.skipCode}); ${report.skipReason}`,
    );
    console.log(`  evidence: ${toRepoPath(reportPath)}`);
    console.log(`  summary: ${toRepoPath(summaryPath)}`);
    return 0;
  }
  try {
    const { report, chromeInfo } = await collectLiveEvidence(browser);
    writeReportPair(report);
    writeRunLog(runLogForLaunched(report, chromeInfo));
    console.log(
      `wasm-webgpu-geometry-probe: ${report.status}${report.unavailableStage ? ` (${report.unavailableStage})` : ""}${report.status === "passed" ? `, readback=${report.readback.checksum}, gradient=${report.readbackParity.gradientParity}${report.readbackParity.gradientParity === "partial" ? ` (maxDelta=${report.readbackParity.gradientMaxDelta})` : ""}, presentCalls=${report.presentation.presentCalls}` : ""}`,
    );
    console.log(`  browser: ${browser.binary} (${chromeInfo.versionInfo.Browser})`);
    console.log(
      `  scene: ${EXPECTED_SCENE_WIDTH}x${EXPECTED_SCENE_HEIGHT} / ${EXPECTED_PIXEL_COUNT} pixels / ${EXPECTED_RGBA_BYTE_COUNT} RGBA bytes`,
    );
    console.log(`  boundary: ${report.evidenceBoundary}`);
    console.log(`  evidence: ${toRepoPath(reportPath)}`);
    console.log(`  summary: ${toRepoPath(summaryPath)}`);
    // Honest unavailable is validated evidence and is not a setup failure.
    // Only setup/probe failures exit nonzero.
    return 0;
  } catch (error) {
    const report = buildGeometryFailedReport(browser, error);
    writeReportPair(report);
    writeRunLog([
      "Status: failed",
      `Failure reason: ${report.failureReason}`,
      `Error stack: ${error?.stack ?? "<none>"}`,
      collectLiveEvidence.lastDiagnostics
        ? `Chrome port: ${collectLiveEvidence.lastDiagnostics.port}\nChrome stdout:\n${clipLogText(collectLiveEvidence.lastDiagnostics.stdout)}\nChrome stderr:\n${clipLogText(collectLiveEvidence.lastDiagnostics.stderr)}`
        : "Chrome diagnostics: none captured",
      `Harness cleanup warnings: ${collectLiveEvidence.lastWarnings?.length ? collectLiveEvidence.lastWarnings.join("; ") : "<none>"}`,
    ]);
    console.error(
      `wasm-webgpu-geometry-probe: FAILED: ${report.failureReason}`,
    );
    console.error(`  evidence: ${toRepoPath(reportPath)}`);
    console.error(`  summary: ${toRepoPath(summaryPath)}`);
    console.error(`  log: ${toRepoPath(logPath)}`);
    return 1;
  }
};

const armExitWatchdog = exitCode => {
  process.exitCode = exitCode;
  const watchdog = setTimeout(() => process.exit(exitCode), 1000);
  watchdog.unref();
};

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : undefined;
const modulePath = fileURLToPath(import.meta.url);

if (invokedPath === modulePath) {
  main()
    .then(armExitWatchdog)
    .catch(error => {
      console.error(
        `wasm-webgpu-geometry-probe: fatal setup error: ${error.stack ?? error}`,
      );
      armExitWatchdog(1);
    });
}
