import {
  CANONICAL_PATHS,
  CLAIM_KEYS,
  CLAIM_SCOPE,
  EVIDENCE_BOUNDARY,
  EXPECTED_CLEANUP,
  EXPECTED_COUNTERS,
  EXPECTED_CPU_CHECKSUM,
  EXPECTED_DRAW_COUNT,
  EXPECTED_DRAWS,
  EXPECTED_GRADIENT_PIXEL_COUNT,
  EXPECTED_INDEX_BUFFER_USAGE,
  EXPECTED_INDEX_BYTE_LENGTH,
  EXPECTED_INDEX_COUNT,
  EXPECTED_NON_CLEAR_PIXEL_COUNT,
  EXPECTED_OPAQUE_PIXEL_COUNT,
  EXPECTED_OUTPUT_TEXTURE_USAGE,
  EXPECTED_PIXEL_COUNT,
  EXPECTED_PROBE_POINTS,
  EXPECTED_RGBA_BYTE_COUNT,
  EXPECTED_READBACK_BUFFER_USAGE,
  EXPECTED_ROW_BYTES,
  EXPECTED_SCENE_HEIGHT,
  EXPECTED_SCENE_WIDTH,
  EXPECTED_VERTEX_BUFFER_USAGE,
  EXPECTED_VERTEX_BYTE_LENGTH,
  EXPECTED_VERTEX_COUNT,
  EXPECTED_VERTEX_STRIDE_BYTES,
  EXPECTED_VERTEX_ATTRIBUTES,
  FALLBACK_ROUTE,
  PLATFORM_ROUTE,
  PRESENT_ROUTE,
  PROBE_LABEL,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  REQUIRED_WEBGPU_LAUNCH_ARGS,
  SCENE_LABEL,
  SYSTEM_BROWSER_CANDIDATES,
  UNAVAILABLE_STAGE_CODES,
  UNAVAILABLE_STAGES,
  analyzeGeometryReadback,
  bytesToBase64,
  decodeCanonicalBase64,
  expectedReferenceBytes,
  fnv1a64,
} from "../../tools/validate-wasm-webgpu-geometry-report.mjs";
import {
  buildCpuReferenceFixture,
  buildExpectedGeometryEncoding,
} from "./geometry-fixture.mjs";

export const LAUNCH_ARGS = Object.freeze([
  "--headless=new",
  "--remote-debugging-port=0",
  "--remote-debugging-address=127.0.0.1",
  "--remote-allow-origins=*",
  "--no-sandbox",
  "--disable-dev-shm-usage",
  "--no-first-run",
  "--no-default-browser-check",
  "--disable-extensions",
  "--disable-background-networking",
  "--disable-component-update",
  "--disable-sync",
  "--disable-default-apps",
  "--mute-audio",
  "--hide-scrollbars",
  ...REQUIRED_WEBGPU_LAUNCH_ARGS,
]);

export const browserEvidence = (remoteDebuggingPort = 35679) => ({
  binary: "chrome",
  binaryPath: "/tmp/moui-chrome-path/chrome",
  binaryVersion: "Google Chrome for Testing 161.0.8219.4",
  version: "Chrome/161.0.8219.4",
  userAgent:
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/161.0.0.0 Safari/537.36",
  headless: true,
  headlessFlag: "--headless=new",
  remoteDebugging: true,
  remoteDebuggingPort,
  launchArgs: [...LAUNCH_ARGS],
  searched: [...SYSTEM_BROWSER_CANDIDATES],
});

export const softwareAdapterEvidence = () => ({
  found: true,
  isFallbackAdapter: true,
  features: ["shader-f16"],
  limitsCount: 31,
  info: {
    vendor: "google",
    architecture: "swiftshader",
    device: "",
    description: "SwiftShader Vulkan software adapter",
    subgroupMinSize: 4,
    subgroupMaxSize: 4,
    isFallbackAdapter: true,
  },
  infoSource: "adapter.info",
  infoError: null,
});

export const claimsEvidence = () =>
  Object.fromEntries(CLAIM_KEYS.map(key => [key, false]));

export const baseReport = () => ({
  schemaVersion: REPORT_SCHEMA_VERSION,
  kind: REPORT_KIND,
  evidenceBoundary: EVIDENCE_BOUNDARY,
  generatedAt: "2026-12-31T00:00:00.000Z",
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
  paths: { ...CANONICAL_PATHS },
});

const encoding = buildExpectedGeometryEncoding();

export const expectedBuffersEvidence = () => ({
  vertex: {
    byteLength: EXPECTED_VERTEX_BYTE_LENGTH,
    usage: EXPECTED_VERTEX_BUFFER_USAGE,
    stride: EXPECTED_VERTEX_STRIDE_BYTES,
    attributes: EXPECTED_VERTEX_ATTRIBUTES.map(attribute => ({ ...attribute })),
    writeBufferCalls: 1,
  },
  index: {
    byteLength: EXPECTED_INDEX_BYTE_LENGTH,
    usage: EXPECTED_INDEX_BUFFER_USAGE,
    format: "uint32",
    writeBufferCalls: 1,
  },
  readback: {
    byteLength: EXPECTED_RGBA_BYTE_COUNT,
    usage: EXPECTED_READBACK_BUFFER_USAGE,
  },
});

export const expectedGeometryEvidence = () => ({
  route: PLATFORM_ROUTE,
  shader: {
    source: CANONICAL_PATHS.shader,
    entryPoints: ["vertex_main", "fragment_main"],
    geometryShaderUsesVertexIndexBuffers: true,
    fullscreenQuadShader: false,
    textureLoadCalls: 0,
    cpuFrameTextureUpload: false,
  },
  buffers: expectedBuffersEvidence(),
  texture: {
    width: EXPECTED_SCENE_WIDTH,
    height: EXPECTED_SCENE_HEIGHT,
    format: "rgba8unorm",
    usage: EXPECTED_OUTPUT_TEXTURE_USAGE,
    textureUploadCalls: 0,
    cpuFrameTextureUploads: 0,
    writeTextureCalls: 0,
    textureLoadCalls: 0,
    inputTextureUploaded: false,
    cpuFrameTextureUpload: false,
  },
  render: {
    renderPasses: 1,
    drawCalls: EXPECTED_DRAW_COUNT,
    drawIndexedCalls: EXPECTED_DRAW_COUNT,
    geometryOnly: true,
    fullscreenQuad: false,
    texelSource: "vertex-index-rasterized-geometry",
    vertexCount: EXPECTED_VERTEX_COUNT,
    indexCount: EXPECTED_INDEX_COUNT,
    draws: EXPECTED_DRAWS.map(draw => ({ ...draw })),
    clearBackground: [248, 250, 252, 255],
  },
  copy: {
    copyOperations: 1,
    bytesPerRow: EXPECTED_ROW_BYTES,
    rowsPerImage: EXPECTED_SCENE_HEIGHT,
    bufferSize: EXPECTED_RGBA_BYTE_COUNT,
    bufferUsage: EXPECTED_READBACK_BUFFER_USAGE,
  },
  counters: { ...EXPECTED_COUNTERS },
  cleanup: {
    ...EXPECTED_CLEANUP,
    warnings: [],
  },
});

export const referenceEvidence = () => {
  const fixture = buildCpuReferenceFixture();
  const validationReference = expectedReferenceBytes();
  if (
    Buffer.compare(Buffer.from(fixture.bytes), Buffer.from(validationReference)) !==
    0
  ) {
    throw new Error(
      "fixture reference bytes differ from the validator's deterministic CPU reference",
    );
  }
  return {
    width: EXPECTED_SCENE_WIDTH,
    height: EXPECTED_SCENE_HEIGHT,
    pixelCount: EXPECTED_PIXEL_COUNT,
    rgbaByteCount: EXPECTED_RGBA_BYTE_COUNT,
    rowBytes: EXPECTED_ROW_BYTES,
    checksum: EXPECTED_CPU_CHECKSUM,
    nonClearPixelCount: EXPECTED_NON_CLEAR_PIXEL_COUNT,
    probes: EXPECTED_PROBE_POINTS.map(point => ({
      label: point.label,
      x: point.x,
      y: point.y,
      kind: point.kind,
      rgba: [...point.rgba],
    })),
  };
};

export const readbackEvidence = bytes => ({
  byteCount: EXPECTED_RGBA_BYTE_COUNT,
  bytesBase64: bytesToBase64(bytes),
  checksum: fnv1a64(bytes),
  mapped: true,
  bytesRead: EXPECTED_RGBA_BYTE_COUNT,
  byteLength: EXPECTED_RGBA_BYTE_COUNT,
  mapCalls: 1,
});

export const presentationEvidence = bytes => ({
  route: "DOM Canvas2D putImageData from mapped WebGPU geometry readback",
  presentCalls: 1,
  domCanvas: true,
  canvasId: "sun-wasm-webgpu-geometry",
  fakeCanvas: false,
  presentedMatchesDomReadback: true,
  domReadbackByteLength: EXPECTED_RGBA_BYTE_COUNT,
  domReadbackChecksum: fnv1a64(bytes),
  domReadbackBase64: bytesToBase64(bytes),
  canvas: {
    tagName: "CANVAS",
    domCanvas: true,
    inDom: true,
    contextType: "2d",
    contextIsCanvasRenderingContext2D: true,
    width: EXPECTED_SCENE_WIDTH,
    height: EXPECTED_SCENE_HEIGHT,
    putImageDataCalls: 1,
    getImageDataCalls: 1,
  },
});

export const passedReport = ({ partialGradient = false } = {}) => {
  const fixture = buildCpuReferenceFixture();
  const bytes = Uint8Array.from(fixture.bytes);
  if (partialGradient) {
    const offset = (30 * EXPECTED_SCENE_WIDTH + 40) * 4;
    bytes[offset] = (bytes[offset] + 1) % 256;
  }
  const parity = analyzeGeometryReadback(bytes);
  if (partialGradient) {
    if (
      parity.gradientExact ||
      parity.gradientParity !== "partial" ||
      parity.gradientMaxDelta !== 1
    ) {
      throw new Error("partial gradient fixture did not produce partial parity");
    }
  } else if (!parity.gradientExact || parity.gradientParity !== "exact") {
    throw new Error("exact fixture did not produce exact parity");
  }
  return {
    ...baseReport(),
    status: "passed",
    browser: browserEvidence(),
    page: { secureContext: true, hasGpu: true, gpuType: "object" },
    attempts: [{ powerPreference: "default", adapterFound: true, error: null }],
    adapter: softwareAdapterEvidence(),
    device: { present: true, queuePresent: true },
    routes: {
      routeCode: 1,
      routeName: "webgpu-passed",
      failureStage: 0,
      failureStageName: null,
      platformRouteObserved: true,
      presentRouteObserved: true,
      fallbackRouteObserved: false,
      platformRoute: PLATFORM_ROUTE,
      presentRoute: PRESENT_ROUTE,
      fallbackRoute: null,
    },
    geometry: expectedGeometryEvidence(),
    reference: referenceEvidence(),
    readback: readbackEvidence(bytes),
    readbackParity: parity,
    presentation: presentationEvidence(bytes),
  };
};

export const partialPassedReport = () => passedReport({ partialGradient: true });

const unavailableReasons = {
  "navigator.gpu":
    "navigator.gpu is absent or does not expose requestAdapter(), so no adapter was requested and the WebGPU geometry route was unavailable",
  requestAdapter:
    "requestAdapter() returned null for both default and low-power preferences, so no adapter/device or GPU geometry route could start",
  requestDevice:
    "requestAdapter() returned a software adapter but requestDevice() failed before a device/queue was created",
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
    "fallback canvas2d presentation failed at fallbackPresent stage, so neither WebGPU nor fallback presentation completed",
};

const initialObservedCounters = () => ({
  ...EXPECTED_COUNTERS,
  bufferCreates: 0,
  writeBufferCalls: 0,
  textureCreates: 0,
  shaderModulesCreated: 0,
  renderPipelinesCreated: 0,
  renderPasses: 0,
  drawCalls: 0,
  copyOperations: 0,
  submittedCommandBuffers: 0,
  mapCalls: 0,
  readbackBytesRead: 0,
  presentCalls: 0,
  cleanupCalls: 1,
  destroyedBuffers: 0,
  destroyedTextures: 0,
  destroyedDevices: 0,
});

const observedCountersForStage = stage => {
  const counters = initialObservedCounters();
  const code = UNAVAILABLE_STAGE_CODES[stage];
  if (code === 4) {
    counters.destroyedDevices = 1;
  } else if (code === 5) {
    counters.bufferCreates = 1;
    counters.destroyedBuffers = 1;
  } else if (code >= 6) {
    counters.bufferCreates = 3;
    counters.writeBufferCalls = 2;
    counters.destroyedBuffers = 3;
  }
  if (code >= 7) {
    counters.textureCreates = 1;
    counters.destroyedTextures = 1;
  }
  if (code >= 8) counters.shaderModulesCreated = 1;
  if (code >= 9) counters.renderPipelinesCreated = 1;
  if (code >= 10) {
    counters.renderPasses = 1;
    counters.drawCalls = 2;
  }
  if (code >= 11) {
    counters.copyOperations = 1;
    counters.submittedCommandBuffers = 1;
    counters.mapCalls = 1;
  }
  if (code >= 12) counters.readbackBytesRead = EXPECTED_RGBA_BYTE_COUNT;
  if (code >= 4) counters.destroyedDevices = 1;
  return counters;
};

const fallbackPresentationEvidence = () => {
  const fixture = buildCpuReferenceFixture();
  return {
    route: FALLBACK_ROUTE,
    presented: true,
    presentCount: 1,
    fakeCanvas: false,
    presentedMatchesDomReadback: true,
    presentedChecksum: EXPECTED_CPU_CHECKSUM,
    domReadbackChecksum: EXPECTED_CPU_CHECKSUM,
    presentedBase64: bytesToBase64(fixture.bytes),
    domReadbackBase64: bytesToBase64(fixture.bytes),
    canvas: {
      tagName: "CANVAS",
      domCanvas: true,
      inDom: true,
      contextType: "2d",
      contextIsCanvasRenderingContext2D: true,
      width: EXPECTED_SCENE_WIDTH,
      height: EXPECTED_SCENE_HEIGHT,
      putImageDataCalls: 1,
      getImageDataCalls: 1,
    },
  };
};

const failedFallbackPresentationEvidence = () => ({
  route: FALLBACK_ROUTE,
  attempted: true,
  presented: false,
  presentCount: 0,
  putImageDataCalls: 0,
  getImageDataCalls: 0,
  presentedBase64: null,
  domReadbackBase64: null,
  presentedChecksum: null,
  domReadbackChecksum: null,
  presentedMatchesDomReadback: false,
});

const observedAcquisitionForStage = stage => {
  const code = UNAVAILABLE_STAGE_CODES[stage];
  if (code === 1) {
    return {
      attempts: [],
      adapter: null,
      device: { present: false, queuePresent: false },
    };
  }
  if (code === 2) {
    return {
      attempts: [
        { powerPreference: "default", adapterFound: false, error: null },
        { powerPreference: "low-power", adapterFound: false, error: null },
      ],
      adapter: null,
      device: { present: false, queuePresent: false },
    };
  }
  return {
    attempts: [{ powerPreference: "default", adapterFound: true, error: null }],
    adapter: softwareAdapterEvidence(),
    device: {
      present: code >= 4,
      queuePresent: code >= 5,
    },
  };
};

export const unavailableReport = stage => {
  if (!UNAVAILABLE_STAGES.includes(stage)) {
    throw new Error(`unknown unavailable stage: ${stage}`);
  }
  const code = UNAVAILABLE_STAGE_CODES[stage];
  const failedFallback = stage === "fallbackPresent";
  const acquisition = observedAcquisitionForStage(stage);
  return {
    ...baseReport(),
    status: "unavailable",
    browser: browserEvidence(),
    page: {
      secureContext: true,
      hasGpu: code !== 1,
      gpuType: code === 1 ? "undefined" : "object",
    },
    attempts: acquisition.attempts,
    adapter: acquisition.adapter,
    device: acquisition.device,
    routes: {
      routeCode: failedFallback ? 3 : 2,
      routeName: failedFallback ? "failed" : "fallback-canvas2d",
      failureStage: code,
      failureStageName: stage,
      platformRouteObserved: false,
      presentRouteObserved: false,
      fallbackRouteObserved: !failedFallback,
      platformRoute: null,
      presentRoute: null,
      fallbackRoute: failedFallback ? null : FALLBACK_ROUTE,
    },
    unavailableStage: stage,
    unavailableReason: unavailableReasons[stage],
    observedCounters: observedCountersForStage(stage),
    fallbackPresentation: failedFallback
      ? failedFallbackPresentationEvidence()
      : fallbackPresentationEvidence(),
  };
};

export const skippedReport = () => ({
  ...baseReport(),
  status: "skipped",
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
    searched: [...SYSTEM_BROWSER_CANDIDATES],
  },
  skipCode: "no-system-browser-binary",
  skipReason:
    "No system Chrome/Chromium binary was found in PATH among google-chrome, google-chrome-stable, chromium, chromium-browser, or chrome, so the WebGPU geometry probe was not run and no adapter, device, pipeline, draw, readback, or presentation evidence was observed",
});

export const failedReport = errorMessage => ({
  ...baseReport(),
  status: "failed",
  browser: {
    binary: "chrome",
    binaryPath: "/tmp/moui-chrome-path/chrome",
    binaryVersion: "Google Chrome for Testing 161.0.8219.4",
    version: null,
    userAgent: null,
    headless: false,
    headlessFlag: "--headless=new",
    remoteDebugging: false,
    remoteDebuggingPort: null,
    launchArgs: null,
    searched: [...SYSTEM_BROWSER_CANDIDATES],
  },
  failureReason: errorMessage,
});

export const fixtureBytes = () => buildCpuReferenceFixture().bytes;

export const verifyFixtureContracts = () => {
  const fixture = buildCpuReferenceFixture();
  if (fixtureBytes().length !== EXPECTED_RGBA_BYTE_COUNT) {
    throw new Error("fixture byte length mismatch");
  }
  if (
    fnv1a64(fixture.bytes) !== EXPECTED_CPU_CHECKSUM ||
    fixture.checksum !== EXPECTED_CPU_CHECKSUM
  ) {
    throw new Error("fixture checksum mismatch");
  }
  if (
    encoding.vertices.length !== EXPECTED_VERTEX_BYTE_LENGTH ||
    encoding.indices.length !== EXPECTED_INDEX_BYTE_LENGTH ||
    encoding.draws.length !== EXPECTED_DRAW_COUNT
  ) {
    throw new Error("fixture geometry encoding lengths mismatch");
  }
  const decoded = decodeCanonicalBase64(bytesToBase64(fixture.bytes));
  if (
    !decoded ||
    Buffer.compare(Buffer.from(decoded), Buffer.from(fixture.bytes)) !== 0
  ) {
    throw new Error("fixture canonical base64 round trip mismatch");
  }
  return {
    checksum: fixture.checksum,
    nonClearPixelCount: EXPECTED_NON_CLEAR_PIXEL_COUNT,
    opaquePixelCount: EXPECTED_OPAQUE_PIXEL_COUNT,
    gradientPixelCount: EXPECTED_GRADIENT_PIXEL_COUNT,
    vertexCount: encoding.vertexWords.length / 16,
    indexCount: encoding.indexWords.length,
    drawCount: encoding.draws.length,
  };
};
