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
  EXPECTED_COUNTERS,
  EXPECTED_DRAW_COUNT,
  EXPECTED_IMAGE_CANVAS_ID,
  EXPECTED_IMAGE_PIXEL_COUNT,
  EXPECTED_IMAGE_PRESENTATION_ROUTE,
  EXPECTED_IMAGE_SHADER_PATH,
  EXPECTED_INPUT_TEXTURE_LABEL,
  EXPECTED_NON_CLEAR_PIXEL_COUNT,
  EXPECTED_OUTPUT_TEXTURE_LABEL,
  EXPECTED_PIXEL_COUNT,
  EXPECTED_RGBA_BYTE_COUNT,
  EXPECTED_ROW_BYTES,
  EXPECTED_SCENE_HEIGHT,
  EXPECTED_SCENE_WIDTH,
  EXPECTED_TEXTURE_BYTE_COUNT,
  EXPECTED_TEXTURE_HEIGHT,
  EXPECTED_TEXTURE_UPLOAD_BYTE_COUNT,
  EXPECTED_TEXTURE_UPLOAD_BYTES_PER_ROW,
  EXPECTED_TEXTURE_UPLOAD_ROWS,
  EXPECTED_TEXTURE_WIDTH,
  FALLBACK_ROUTE,
  PLATFORM_ROUTE,
  PRESENT_ROUTE,
  PROBE_LABEL,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  SCENE_LABEL,
  SYSTEM_BROWSER_CANDIDATES,
  UNAVAILABLE_STAGE_CODES,
  analyzeImageReadback,
  bytesToBase64,
  decodeCanonicalBase64,
  fnv1a64,
  validateWasmWebGpuImageReport,
} from "../tools/validate-wasm-webgpu-image-report.mjs";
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
const artifactDir = join(root, "artifacts", "wasm-webgpu-image-probe");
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

export const IMAGE_RESULT_KEY = "__MOUI_SUN_WEBGPU_IMAGE_PROBE__";
export const IMAGE_REPORT_PATH = CANONICAL_PATHS.report;
export const IMAGE_ARTIFACT_DIR = "artifacts/wasm-webgpu-image-probe";
export const SYSTEM_BROWSER_SEARCHES = Object.freeze([
  ...SYSTEM_BROWSER_CANDIDATES,
]);

const CANVAS_ID = EXPECTED_IMAGE_CANVAS_ID;
const FALLBACK_REASON_FALLBACKS = Object.freeze({
  "navigator.gpu":
    "navigator.gpu is absent or does not expose requestAdapter(), so no adapter was requested and the WebGPU image-draw route was unavailable",
  requestAdapter:
    "requestAdapter() returned null for both default and low-power preferences, so no adapter, device, or GPU image-draw route could start",
  requestDevice:
    "requestAdapter() returned a software adapter but requestDevice() failed before a device and queue were created",
  queue:
    "requestDevice() returned a device but device.queue was absent, so no image texture upload or GPU draw commands could be submitted",
  buffer:
    "device.createBuffer failed while building the encoded image vertex, index, and readback GPU buffers",
  texture:
    "device.createTexture failed while creating the input or offscreen rgba8unorm image texture",
  shader:
    "WGSL image shader module compilation failed, so the texture-sampling image pipeline could not be created",
  pipeline:
    "device.createRenderPipeline failed for the texture-sampling image vertex/fragment pipeline",
  draw:
    "GPU image draw encoding failed before the axis-aligned textured quad draw was recorded",
  copy:
    "copyTextureToBuffer failed while copying the rendered image offscreen texture into the mapped readback buffer",
  map:
    "readback buffer.mapAsync failed before the rendered image texture could be mapped for readback",
  readback:
    "getMappedRange/unmap failed: mapped readback did not return the full 12288 rendered bytes",
  checksum:
    "readback checksum mismatch against the CPU reference image fixture, so WebGPU image presentation was rejected and Canvas2D fallback was used",
  present:
    "DOM canvas presentation failed for mapped GPU image readback; renderer fell back to Canvas2D CPU reference presentation",
  fallbackPresent:
    "fallback Canvas2D presentation failed at fallbackPresent, so neither WebGPU nor Canvas2D fallback presented the bounded image scene",
  textureUpload:
    "queue.writeTexture failed while uploading the padded 16x16 RGBA8 image texture, so the image-draw route failed closed before sampling",
  sampler:
    "device.createSampler failed for the nearest texture sampler, so the image-draw route failed closed before bind-group creation",
  bindGroup:
    "device.createBindGroup failed for the texture and sampler bind group, so the image-draw route failed closed before drawing",
  imageDraw:
    "GPU image draw encoding failed before the axis-aligned textured quad draw and readback could complete",
});

const reportPath = join(root, CANONICAL_PATHS.report);
const summaryPath = join(root, CANONICAL_PATHS.summary);
const logPath = join(root, CANONICAL_PATHS.log);

const toRepoPath = path => relative(root, path).replaceAll("\\", "/");
const paths = Object.freeze({ ...CANONICAL_PATHS });

const isRecord = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isNonEmptyString = value =>
  typeof value === "string" && value.trim().length > 0;

export const buildImageLaunchArgs = browser =>
  buildProbeLaunchArgs(browser);

export const buildImageConfig = () => ({
  width: EXPECTED_SCENE_WIDTH,
  height: EXPECTED_SCENE_HEIGHT,
  canvasId: CANVAS_ID,
  evidenceBoundary: EVIDENCE_BOUNDARY,
  shaderPath: `/${CANONICAL_PATHS.shader}`,
});

const assertImageConfig = config => {
  if (!isRecord(config)) {
    throw new Error("image probe config must be an object");
  }
  if (
    config.width !== EXPECTED_SCENE_WIDTH ||
    config.height !== EXPECTED_SCENE_HEIGHT ||
    config.canvasId !== CANVAS_ID ||
    config.evidenceBoundary !== EVIDENCE_BOUNDARY ||
    config.shaderPath !== `/${CANONICAL_PATHS.shader}`
  ) {
    throw new Error(
      "image probe config does not match the bounded 64x48 textured-image scene contract",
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

export const prepareImageFixtures = () => {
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
      "built wasm-gc image probe artifact is missing the wasm binary header",
    );
  }
  return {
    pageHtml: readFileSync(join(root, CANONICAL_PATHS.page)),
    module: readFileSync(join(root, CANONICAL_PATHS.module)),
    contractModule: readFileSync(join(root, CANONICAL_PATHS.contract)),
    fixtureModule: readFileSync(join(root, CANONICAL_PATHS.fixture)),
    runtimeModule: readFileSync(join(root, CANONICAL_PATHS.runtime)),
    canvasRuntimeModule: readFileSync(join(root, CANONICAL_PATHS.canvasRuntime)),
    platformModule: readFileSync(join(root, CANONICAL_PATHS.platform)),
    legacyPlatformModule: readFileSync(join(root, CANONICAL_PATHS.legacyPlatform)),
    shaderSource: readFileSync(join(root, CANONICAL_PATHS.shader)),
    wasmBytes,
  };
};

const serverError = message => ({
  body: Buffer.from(message, "utf8"),
  contentType: "text/plain; charset=utf-8",
});

export const startImageServer = async fixtures => {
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
      `/${CANONICAL_PATHS.fixture}`,
      {
        body: fixtures.fixtureModule,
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
      `/${CANONICAL_PATHS.legacyPlatform}`,
      {
        body: fixtures.legacyPlatformModule,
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
      "/__image/config.json",
      {
        body: Buffer.from(
          `${JSON.stringify(fixtures.config, null, 2)}\n`,
          "utf8",
        ),
        contentType: "application/json; charset=utf-8",
      },
    ],
    [
      "/__image/wasm.wasm",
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
      const error = serverError(`unknown image probe route: ${pathname}`);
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
        reject(new Error("image probe server did not bind an IPv4 port"));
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
    throw new Error("image probe omitted platform acquisition evidence");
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
    return `${FALLBACK_REASON_FALLBACKS.fallbackPresent}${detail}`;
  }
  return candidate ?? FALLBACK_REASON_FALLBACKS[stage];
};

const classifyProbeRoute = pageResult => {
  if (!Number.isInteger(pageResult.routeCode)) {
    throw new Error("image probe result omitted a numeric routeCode");
  }
  if (!Number.isInteger(pageResult.failureStage)) {
    throw new Error("image probe result omitted a numeric failureStage");
  }
  if (!Number.isInteger(pageResult.startRoute)) {
    throw new Error("image probe result omitted a numeric startRoute");
  }
  if (pageResult.finishRoute !== pageResult.routeCode) {
    throw new Error(
      `image probe finish route ${pageResult.finishRoute} does not match routeCode ${pageResult.routeCode}`,
    );
  }
  if (pageResult.routeCode === 1 && pageResult.failureStage === 0) {
    if (pageResult.startRoute !== 0) {
      throw new Error(
        "passed WebGPU image route did not start with routeCode 0 (submitted)",
      );
    }
    return { status: "passed", stage: null };
  }
  const stage = stageForCode(pageResult.failureStage);
  const reportedName = pageResult.failureStageName;
  if (
    pageResult.routeCode === 2 &&
    stage !== null &&
    ((UNAVAILABLE_STAGE_CODES[stage] >= 1 &&
      UNAVAILABLE_STAGE_CODES[stage] <= 14) ||
      (UNAVAILABLE_STAGE_CODES[stage] >= 19 &&
        UNAVAILABLE_STAGE_CODES[stage] <= 22))
  ) {
    if (isNonEmptyString(reportedName) && reportedName !== stage) {
      throw new Error(
        `image probe failureStageName ${JSON.stringify(reportedName)} does not match stage ${stage} for failureStage ${pageResult.failureStage}`,
      );
    }
    if (
      pageResult.unavailableStage !== undefined &&
      pageResult.unavailableStage !== stage
    ) {
      throw new Error(
        `image probe unavailableStage ${JSON.stringify(pageResult.unavailableStage)} does not match stage ${stage}`,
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
        `image probe failureStageName ${JSON.stringify(reportedName)} does not match fallbackPresent`,
      );
    }
    if (
      pageResult.unavailableStage !== undefined &&
      pageResult.unavailableStage !== "fallbackPresent"
    ) {
      throw new Error(
        `image probe unavailableStage ${JSON.stringify(pageResult.unavailableStage)} does not match fallbackPresent`,
      );
    }
    return { status: "unavailable", stage: "fallbackPresent" };
  }
  if (
    (pageResult.failureStage === 16 ||
      pageResult.failureStage === 17 ||
      pageResult.failureStage === 18) &&
    (pageResult.routeCode === 2 || pageResult.routeCode === 3)
  ) {
    throw new Error(
      `image probe observed unsupported-scene validation instead of the bounded image fixture route (routeCode=${pageResult.routeCode}, failureStage=${pageResult.failureStage}, failureStageName=${JSON.stringify(reportedName ?? null)})`,
    );
  }
  throw new Error(
    `image probe reported an unaccepted route/stage combination: routeCode=${pageResult.routeCode}, failureStage=${pageResult.failureStage}, failureStageName=${JSON.stringify(reportedName ?? null)}`,
  );
};

const extractPassedReadbackBytes = pageResult => {
  if (!isRecord(pageResult.readback)) {
    throw new Error(
      "passed WebGPU image route did not publish mapped readback evidence",
    );
  }
  const readbackBytes = decodeCanonicalBase64(
    pageResult.readback.bytesBase64,
  );
  if (!readbackBytes) {
    throw new Error("passed image readback bytesBase64 is not canonical base64");
  }
  if (readbackBytes.length !== EXPECTED_RGBA_BYTE_COUNT) {
    throw new Error(
      `passed image readback must contain ${EXPECTED_RGBA_BYTE_COUNT} bytes, got ${readbackBytes.length}`,
    );
  }
  if (pageResult.readback.byteCount !== readbackBytes.length) {
    throw new Error(
      `passed image readback byteCount ${pageResult.readback.byteCount} does not match decoded length ${readbackBytes.length}`,
    );
  }
  const checksum = fnv1a64(readbackBytes);
  if (pageResult.readback.checksum !== checksum) {
    throw new Error(
      `passed image readback checksum ${JSON.stringify(pageResult.readback.checksum)} does not match decoded bytes checksum ${checksum}`,
    );
  }
  const mappedBytes = decodeCanonicalBase64(
    pageResult.platform?.mappedBytesBase64,
  );
  if (!mappedBytes || !bytesEqual(readbackBytes, mappedBytes)) {
    throw new Error(
      "passed image readback bytes differ from the mapped GPU buffer bytes",
    );
  }
  return readbackBytes;
};

const referenceEvidence = reference => {
  if (!isRecord(reference)) {
    throw new Error("passed WebGPU image route omitted the MoonBit CPU reference");
  }
  const referenceBytes = decodeCanonicalBase64(reference.bytesBase64);
  if (!referenceBytes) {
    throw new Error("MoonBit CPU reference bytesBase64 is not canonical base64");
  }
  if (referenceBytes.length !== EXPECTED_RGBA_BYTE_COUNT) {
    throw new Error(
      `MoonBit CPU reference must encode ${EXPECTED_RGBA_BYTE_COUNT} RGBA bytes, got ${referenceBytes.length}`,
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
    width: reference.width,
    height: reference.height,
    pixelCount: reference.pixelCount,
    rgbaByteCount: reference.rgbaByteCount,
    rowBytes: reference.rowBytes,
    checksum: reference.checksum,
    nonClearPixelCount: reference.nonClearPixelCount,
    imagePixelCount: reference.imagePixelCount,
    textureWidth: reference.textureWidth,
    textureHeight: reference.textureHeight,
    textureByteCount: reference.textureByteCount,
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

const countersContainExpectedFixture = counters => {
  if (!isRecord(counters)) return false;
  const expectedKeys = Object.keys(EXPECTED_COUNTERS).sort();
  const keys = Object.keys(counters).sort();
  return (
    keys.length === expectedKeys.length &&
    keys.every((key, index) => key === expectedKeys[index]) &&
    expectedKeys.every(key => counters[key] === EXPECTED_COUNTERS[key])
  );
};

const passedRoutes = (
  pageResult,
  image,
  counters,
  presentation,
  dom,
  readbackBytes,
) => {
  const imageShaped =
    image.route === PLATFORM_ROUTE &&
    image.shader?.source === EXPECTED_IMAGE_SHADER_PATH &&
    image.shader?.textureSamplerShader === true &&
    image.shader?.textureSampleLevelCalls === 1 &&
    image.shader?.fullscreenQuadShader === false &&
    image.shader?.cpuFrameTextureUpload === false &&
    image.buffers?.vertex?.writeBufferCalls === 1 &&
    image.buffers?.index?.writeBufferCalls === 1 &&
    image.inputTexture?.label === EXPECTED_INPUT_TEXTURE_LABEL &&
    image.inputTexture?.width === EXPECTED_TEXTURE_WIDTH &&
    image.inputTexture?.height === EXPECTED_TEXTURE_HEIGHT &&
    image.inputTexture?.format === "rgba8unorm" &&
    image.inputTexture?.sourceByteCount === EXPECTED_TEXTURE_BYTE_COUNT &&
    image.inputTexture?.uploadByteCount === EXPECTED_TEXTURE_UPLOAD_BYTE_COUNT &&
    image.inputTexture?.uploadBytesPerRow ===
      EXPECTED_TEXTURE_UPLOAD_BYTES_PER_ROW &&
    image.inputTexture?.uploadRows === EXPECTED_TEXTURE_UPLOAD_ROWS &&
    image.inputTexture?.writeTextureCalls === 1 &&
    image.inputTexture?.textureUploadCalls === 1 &&
    image.inputTexture?.cpuFrameTextureUploads === 0 &&
    image.inputTexture?.uploaded === true &&
    image.inputTexture?.cpuFrameTextureUpload === false &&
    image.outputTexture?.label === EXPECTED_OUTPUT_TEXTURE_LABEL &&
    image.outputTexture?.width === EXPECTED_SCENE_WIDTH &&
    image.outputTexture?.height === EXPECTED_SCENE_HEIGHT &&
    image.outputTexture?.format === "rgba8unorm" &&
    image.sampler?.magFilter === "nearest" &&
    image.sampler?.minFilter === "nearest" &&
    image.sampler?.mipmapFilter === "nearest" &&
    image.sampler?.addressModeU === "clamp-to-edge" &&
    image.sampler?.addressModeV === "clamp-to-edge" &&
    image.sampler?.nearestFiltering === true &&
    image.sampler?.samplerCreates === 1 &&
    image.bindGroup?.bindGroupCreates === 1 &&
    Array.isArray(image.bindGroup?.entries) &&
    image.bindGroup.entries.length === 2 &&
    image.bindGroup.entries[0]?.resourceKind === "texture" &&
    image.bindGroup.entries[1]?.resourceKind === "sampler" &&
    image.render?.renderPasses === 1 &&
    image.render?.drawCalls === EXPECTED_DRAW_COUNT &&
    image.render?.imageDrawCalls === 1 &&
    image.render?.geometryOnly === false &&
    image.render?.imageDrawOnly === true &&
    image.render?.fullscreenQuad === false &&
    image.render?.texelSource === "texture-sampled-axis-aligned-quad" &&
    image.copy?.copyOperations === 1;
  const gpuCountersShaped = countersContainExpectedFixture(counters);
  const domReadbackBytes = decodeCanonicalBase64(dom.domReadbackBase64);
  const presentedBytes = decodeCanonicalBase64(dom.presentedBase64);
  const presentRouteObserved =
    presentation.route === EXPECTED_IMAGE_PRESENTATION_ROUTE &&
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
    platformRouteObserved: imageShaped && gpuCountersShaped,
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
    throw new Error("image probe omitted platform counters");
  }
  return structuredClone(platform.counters);
};

const pageEvidence = pageResult => {
  if (!isRecord(pageResult.page)) {
    throw new Error("image probe omitted browser page capability evidence");
  }
  return structuredClone(pageResult.page);
};

const probeDomEvidence = pageResult => {
  if (!isRecord(pageResult.dom)) {
    throw new Error("image probe omitted DOM Canvas2D evidence");
  }
  return structuredClone(pageResult.dom);
};

export const normalizeImageResult = (pageResult, browser, chrome) => {
  if (!pageResult || pageResult.ok !== true) {
    throw new Error(
      `WebGPU image probe page reported failure: ${pageResult?.error ?? "unknown error"}`,
    );
  }
  if (!isRecord(pageResult.platform)) {
    throw new Error("image probe omitted the SunWebGpuImagePlatform snapshot");
  }
  assertImageConfig(pageResult.config);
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
        "passed WebGPU image route omitted platform texture-sampler image evidence",
      );
    }
    const evidence = platform.evidence;
    const image = {
      route: evidence.route,
      shader: cloneRecord(evidence.shader),
      buffers: cloneRecord(evidence.buffers),
      inputTexture: cloneRecord(evidence.inputTexture),
      outputTexture: cloneRecord(evidence.outputTexture),
      sampler: cloneRecord(evidence.sampler),
      bindGroup: cloneRecord(evidence.bindGroup),
      render: cloneRecord(evidence.render),
      copy: cloneRecord(evidence.copy),
      counters: cloneRecord(evidence.counters),
      cleanup: cloneRecord(evidence.cleanup),
    };
    const imageCounters = isRecord(image.counters)
      ? image.counters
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
      imageCounters,
      evidence.presentation,
      readbackBytes,
    );
    const routes = passedRoutes(
      pageResult,
      image,
      imageCounters,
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
      image,
      reference: referenceEvidence(pageResult.reference),
      readback,
      readbackParity: analyzeImageReadback(readbackBytes),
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

export const buildImageSkipReport = () => ({
  ...baseReport(),
  status: "skipped",
  browser: skippedBrowser(),
  skipCode: "no-system-browser-binary",
  skipReason:
    "No system Chrome/Chromium binary was found in PATH among google-chrome, google-chrome-stable, chromium, chromium-browser, or chrome, so the WebGPU image-draw probe was not run and no adapter, texture upload, sampler, draw, readback, or presentation evidence was observed",
});

export const buildImageFailedReport = (browser, error) => ({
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
    const prepared = prepareImageFixtures();
    const fixtures = {
      ...prepared,
      config: buildImageConfig(),
    };
    const serverInfo = await startImageServer(fixtures);
    server = serverInfo.server;
    const pageUrl = `http://127.0.0.1:${serverInfo.port}/${CANONICAL_PATHS.page}`;
    chrome = await launchChrome(browser, pageUrl);
    cdp = new CdpClient(chrome.target.webSocketDebuggerUrl);
    await cdp.connect();
    const pageResult = await waitForProbeResult(cdp, {
      resultKey: IMAGE_RESULT_KEY,
      timeoutMs: 45000,
      label: "WebGPU image probe",
    });
    const report = normalizeImageResult(pageResult, browser, chrome);
    const validation = validateWasmWebGpuImageReport(report);
    if (!validation.valid) {
      throw new Error(
        `generated WebGPU image report failed validation: ${validation.errors.join("; ")}`,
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
  return `# MoUI-Sun wasm-gc bounded WebGPU image-draw probe

Status: **PASSED** (bounded Sun-owned WebGPU texture-sampled image slice only)

- Evidence boundary: \`${report.evidenceBoundary}\`
- Browser: \`${report.browser.binary}\` \`${report.browser.version}\` (\`${report.browser.binaryVersion}\`), headless via CDP
- Launch args: ${report.browser.launchArgs.map(value => "`" + value + "`").join(", ")}
- Adapter: vendor \`${report.adapter.info.vendor}\`, architecture \`${report.adapter.info.architecture}\`, fallback=${report.adapter.isFallbackAdapter}, features=${report.adapter.features.length}, limits=${report.adapter.limitsCount}
- Adapter info: ${JSON.stringify(report.adapter.info)}
- Scene: ${report.scene}; ${report.sceneSize.width}x${report.sceneSize.height} = ${report.pixelCount} pixels / ${report.rgbaByteCount} RGBA bytes
- Input texture: \`${report.image.inputTexture.label}\`, ${report.image.inputTexture.width}x${report.image.inputTexture.height} \`${report.image.inputTexture.format}\`, source=${report.image.inputTexture.sourceByteCount} bytes, padded upload=${report.image.inputTexture.uploadByteCount} bytes, ${report.image.inputTexture.uploadBytesPerRow} bytes/row x ${report.image.inputTexture.uploadRows} rows
- Texture upload counters: writeTextureCalls=${report.image.inputTexture.writeTextureCalls}, textureUploadCalls=${report.image.inputTexture.textureUploadCalls}, cpuFrameTextureUploads=${report.image.inputTexture.cpuFrameTextureUploads}, uploaded=${report.image.inputTexture.uploaded}
- Sampler/bind group: \`${report.image.sampler.label}\`, mag=${report.image.sampler.magFilter}, min=${report.image.sampler.minFilter}, mipmap=${report.image.sampler.mipmapFilter}, addressU/V=${report.image.sampler.addressModeU}/${report.image.sampler.addressModeV}; bindGroupCreates=${report.image.bindGroup.bindGroupCreates}, entries=${JSON.stringify(report.image.bindGroup.entries)}
- WGSL image pipeline: \`${report.image.shader.source}\`, entry points ${report.image.shader.entryPoints.join(" / ")}, textureSamplerShader=${report.image.shader.textureSamplerShader}, textureSampleLevelCalls=${report.image.shader.textureSampleLevelCalls}, fullscreenQuadShader=${report.image.shader.fullscreenQuadShader}, cpuFrameTextureUpload=${report.image.shader.cpuFrameTextureUpload}
- GPU image buffers: vertex ${report.image.buffers.vertex.byteLength} bytes stride ${report.image.buffers.vertex.stride}, index ${report.image.buffers.index.byteLength} bytes \`${report.image.buffers.index.format}\`, readback ${report.image.buffers.readback.byteLength} bytes
- Draws: renderPasses=${report.image.render.renderPasses}, drawCalls=${report.image.render.drawCalls}, imageDrawCalls=${report.image.render.imageDrawCalls}, draws=${JSON.stringify(report.image.render.draws)}, clearBackground=${JSON.stringify(report.image.render.clearBackground)}
- Copy/readback: copyOperations=${report.image.copy.copyOperations}, bytesPerRow=${report.image.copy.bytesPerRow}, rowsPerImage=${report.image.copy.rowsPerImage}; mapped=${report.readback.mapped}, mapCalls=${report.readback.mapCalls}, bytesRead=${report.readback.bytesRead}; checksum \`${report.readback.checksum}\`
- CPU reference: ${report.reference.width}x${report.reference.height}, ${report.reference.rgbaByteCount} bytes, checksum \`${report.reference.checksum}\`, nonClearPixelCount=${report.reference.nonClearPixelCount}, imagePixelCount=${report.reference.imagePixelCount}, texture ${report.reference.textureWidth}x${report.reference.textureHeight}/${report.reference.textureByteCount} bytes
- Pixel checks: backgroundExact=${parity.backgroundExact}, imageExact=${parity.imageExact}, imageParity=\`${parity.imageParity}\`, imageMaxDelta=${parity.imageMaxDelta}, nonClearPixelCount=${parity.nonClearPixelCount}, imagePixelCount=${parity.imagePixelCount}; probes=${JSON.stringify(parity.probes)}
- Presentation: ${report.presentation.route}; presentCalls=${report.presentation.presentCalls}, domCanvas=${report.presentation.domCanvas}, canvasId=\`${report.presentation.canvasId}\`, fakeCanvas=${report.presentation.fakeCanvas}, putImageDataCalls=${report.presentation.canvas.putImageDataCalls}, getImageDataCalls=${report.presentation.canvas.getImageDataCalls}, DOM checksum \`${report.presentation.domReadbackChecksum}\`
- Counters: buffers=${report.image.counters.bufferCreates}, writes=${report.image.counters.writeBufferCalls}, textures=${report.image.counters.textureCreates}, uploads=${report.image.counters.textureUploadCalls}, samplers=${report.image.counters.samplerCreates}, bindGroups=${report.image.counters.bindGroupCreates}, shaders=${report.image.counters.shaderModulesCreated}, pipelines=${report.image.counters.renderPipelinesCreated}, drawCalls=${report.image.counters.drawCalls}, imageDrawCalls=${report.image.counters.imageDrawCalls}, copies=${report.image.counters.copyOperations}, mapCalls=${report.image.counters.mapCalls}, presentCalls=${report.image.counters.presentCalls}, cpuFrameTextureUploads=${report.image.counters.cpuFrameTextureUploads}
- Cleanup: cleanupCalls=${report.image.cleanup.cleanupCalls}, destroyedBuffers=${report.image.cleanup.destroyedBuffers}, destroyedTextures=${report.image.cleanup.destroyedTextures}, destroyedDevices=${report.image.cleanup.destroyedDevices}, referencesReleased=${report.image.cleanup.pipelineReferencesReleased}/${report.image.cleanup.shaderModuleReferencesReleased}/${report.image.cleanup.samplerReferencesReleased}/${report.image.cleanup.bindGroupReferencesReleased}, warnings=${JSON.stringify(report.image.cleanup.warnings)}
${cleanupWarningLine()}

This observation covers only the bounded 64x48 Sun image scene: one
axis-aligned 16x16 textured quad rendered from MoonBit-encoded vertex/index
buffers using a MoonBit-encoded 16x16 RGBA8 texture upload, a nearest sampler,
and a WGSL texture-sampling pipeline over the fixed background on the reported
headless SwiftShader software adapter. The mapped GPU readback is presented
through a real DOM Canvas2D context. There is no hardware GPU evidence, no
physical-browser L3 evidence, no presentMs or timing measurement, no full Sun
WebGPU renderer/host surface, no claim for transforms/clips/rounded
rectangles/strokes/paths/text/emoji/atlas-cache/async-decode/animation/layers/
filters, no parity beyond the recorded subset, no gate pass, and no
superiority. Unsupported scenes continue to use the Canvas2D fallback.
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
  return `# MoUI-Sun wasm-gc bounded WebGPU image-draw probe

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
- Observed counters: bufferCreates=${report.observedCounters.bufferCreates}, textureCreates=${report.observedCounters.textureCreates}, writeTextureCalls=${report.observedCounters.writeTextureCalls}, textureUploadCalls=${report.observedCounters.textureUploadCalls}, samplerCreates=${report.observedCounters.samplerCreates}, bindGroupCreates=${report.observedCounters.bindGroupCreates}, shaderModulesCreated=${report.observedCounters.shaderModulesCreated}, renderPipelinesCreated=${report.observedCounters.renderPipelinesCreated}, drawCalls=${report.observedCounters.drawCalls}, imageDrawCalls=${report.observedCounters.imageDrawCalls}, copyOperations=${report.observedCounters.copyOperations}, mapCalls=${report.observedCounters.mapCalls}, readbackBytesRead=${report.observedCounters.readbackBytesRead}, presentCalls=${report.observedCounters.presentCalls}, cpuFrameTextureUploads=${report.observedCounters.cpuFrameTextureUploads}, cleanupCalls=${report.observedCounters.cleanupCalls}, destroyedDevices=${report.observedCounters.destroyedDevices}
${fallbackLine}
${cleanupWarningLine()}

This is honest fail-closed evidence at the recorded stage only. A GPU pass is
not claimed; the image, reference, readback, and GPU presentation fields are
absent from the normalized report. Any stage 1..14 or 19..22 fallback records
the actual Canvas2D CPU reference image-draw presentation and its DOM
readback. There is no hardware GPU evidence, no physical-browser L3 evidence,
no presentMs or timing, no full Sun WebGPU renderer, no parity beyond the
recorded subset, no gate pass, and no superiority.
`;
};

const summaryForSkipped = () => `# MoUI-Sun wasm-gc bounded WebGPU image-draw probe

Status: **SKIPPED**

- Skip code: \`no-system-browser-binary\`
- Browser candidates searched in PATH: ${SYSTEM_BROWSER_SEARCHES.map(value => `\`${value}\``).join(", ")}
- Evidence boundary: \`${EVIDENCE_BOUNDARY}\`

No system Chrome/Chromium binary was found in PATH, so the bounded WebGPU
image-draw probe was **not observed**. This explicit SKIP is absence evidence
only: no browser, adapter, device, texture upload, sampler, image draw,
readback, or DOM presentation evidence exists. It is not a passed claim and
does not imply a hardware GPU, physical-browser L3, presentMs/timing, full
WebGPU renderer, parity, gate pass, or superiority.
`;

const summaryForFailed = report => `# MoUI-Sun wasm-gc bounded WebGPU image-draw probe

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
  `Texture fixture: ${EXPECTED_TEXTURE_WIDTH}x${EXPECTED_TEXTURE_HEIGHT} rgba8unorm, ${EXPECTED_TEXTURE_BYTE_COUNT} source bytes, ${EXPECTED_TEXTURE_UPLOAD_BYTE_COUNT} padded upload bytes (${EXPECTED_TEXTURE_UPLOAD_BYTES_PER_ROW} bytes/row x ${EXPECTED_TEXTURE_UPLOAD_ROWS} rows)`,
  "Chrome stdout:",
  clipLogText(chromeInfo.stdout),
  "Chrome stderr:",
  clipLogText(chromeInfo.stderr),
  `Harness cleanup warnings: ${collectLiveEvidence.lastWarnings?.length ? collectLiveEvidence.lastWarnings.join("; ") : "<none>"}`,
  report.status === "passed"
    ? `Readback checksum: ${report.readback.checksum}; imageParity=${report.readbackParity.imageParity}; imageExact=${report.readbackParity.imageExact}; imageMaxDelta=${report.readbackParity.imageMaxDelta}; counters: textureUploads=${report.image.counters.textureUploadCalls}, drawCalls=${report.image.counters.drawCalls}, imageDrawCalls=${report.image.counters.imageDrawCalls}, copies=${report.image.counters.copyOperations}, mapCalls=${report.image.counters.mapCalls}, presentCalls=${report.image.counters.presentCalls}`
    : report.status === "unavailable"
      ? `Unavailable stage: ${report.unavailableStage}; reason: ${report.unavailableReason}`
      : "",
  report.status === "passed"
    ? `Platform cleanup warnings: ${report.image.cleanup.warnings.length ? report.image.cleanup.warnings.join("; ") : "<none>"}`
    : "",
];

const main = async () => {
  mkdirSync(artifactDir, { recursive: true });
  const browser = findSystemBrowser();
  if (!browser) {
    const report = buildImageSkipReport();
    const validation = validateWasmWebGpuImageReport(report);
    if (!validation.valid) {
      console.error(
        `wasm-webgpu-image-probe: generated skip report failed validation: ${validation.errors.join("; ")}`,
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
      `wasm-webgpu-image-probe: skipped (${report.skipCode}); ${report.skipReason}`,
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
      `wasm-webgpu-image-probe: ${report.status}${report.unavailableStage ? ` (${report.unavailableStage})` : ""}${report.status === "passed" ? `, readback=${report.readback.checksum}, imageParity=${report.readbackParity.imageParity} (maxDelta=${report.readbackParity.imageMaxDelta}), uploads=${report.image.counters.textureUploadCalls}, imageDrawCalls=${report.image.counters.imageDrawCalls}, presentCalls=${report.presentation.presentCalls}` : ""}`,
    );
    console.log(`  browser: ${browser.binary} (${chromeInfo.versionInfo.Browser})`);
    console.log(
      `  scene: ${EXPECTED_SCENE_WIDTH}x${EXPECTED_SCENE_HEIGHT} / ${EXPECTED_PIXEL_COUNT} pixels / ${EXPECTED_RGBA_BYTE_COUNT} RGBA bytes; texture ${EXPECTED_TEXTURE_WIDTH}x${EXPECTED_TEXTURE_HEIGHT}/${EXPECTED_TEXTURE_UPLOAD_BYTE_COUNT} upload bytes`,
    );
    console.log(`  boundary: ${report.evidenceBoundary}`);
    console.log(`  evidence: ${toRepoPath(reportPath)}`);
    console.log(`  summary: ${toRepoPath(summaryPath)}`);
    // Honest unavailable is validated evidence and is not a setup failure.
    // Only setup/probe failures exit nonzero.
    return 0;
  } catch (error) {
    const report = buildImageFailedReport(browser, error);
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
      `wasm-webgpu-image-probe: FAILED: ${report.failureReason}`,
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
        `wasm-webgpu-image-probe: fatal setup error: ${error.stack ?? error}`,
      );
      armExitWatchdog(1);
    });
}
