import {
  CANONICAL_PATHS,
  CLAIM_KEYS,
  CLAIM_SCOPE,
  EVIDENCE_BOUNDARY,
  EXPECTED_CLEANUP,
  EXPECTED_CPU_CHECKSUM,
  EXPECTED_COUNTERS,
  EXPECTED_DRAWS,
  EXPECTED_IMAGE_PIXEL_COUNT,
  EXPECTED_INPUT_TEXTURE_LABEL,
  EXPECTED_INPUT_TEXTURE_USAGE,
  EXPECTED_NON_CLEAR_PIXEL_COUNT,
  EXPECTED_OUTPUT_TEXTURE_LABEL,
  EXPECTED_OUTPUT_TEXTURE_USAGE,
  EXPECTED_PIXEL_COUNT,
  EXPECTED_PROBE_POINTS,
  EXPECTED_RGBA_BYTE_COUNT,
  EXPECTED_READBACK_BUFFER_USAGE,
  EXPECTED_ROW_BYTES,
  EXPECTED_SAMPLER_DESCRIPTOR,
  EXPECTED_SCENE_HEIGHT,
  EXPECTED_SCENE_WIDTH,
  EXPECTED_TEXTURE_BYTE_COUNT,
  EXPECTED_TEXTURE_HEIGHT,
  EXPECTED_TEXTURE_UPLOAD_BYTE_COUNT,
  EXPECTED_TEXTURE_UPLOAD_BYTES_PER_ROW,
  EXPECTED_TEXTURE_UPLOAD_ROWS,
  EXPECTED_TEXTURE_WIDTH,
  EXPECTED_VERTEX_ATTRIBUTES,
  EXPECTED_VERTEX_BUFFER_USAGE,
  EXPECTED_VERTEX_BYTE_LENGTH,
  EXPECTED_VERTEX_COUNT,
  EXPECTED_VERTEX_STRIDE_BYTES,
  EXPECTED_INDEX_BUFFER_USAGE,
  EXPECTED_INDEX_BYTE_LENGTH,
  EXPECTED_INDEX_COUNT,
  EXPECTED_IMAGE_CANVAS_ID,
  EXPECTED_IMAGE_PRESENTATION_ROUTE,
  EXPECTED_IMAGE_SHADER_PATH,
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
  analyzeImageReadback,
  bytesToBase64,
  decodeCanonicalBase64,
  expectedReferenceBytes,
  fnv1a64,
} from "../../tools/validate-wasm-webgpu-image-report.mjs";
import {
  buildCpuReferenceBytes,
  buildImageFixture,
} from "./image-fixture.mjs";

export const IMAGE_LAUNCH_ARGS = Object.freeze([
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

export const imageBrowserEvidence = (remoteDebuggingPort = 35679) => ({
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
  launchArgs: [...IMAGE_LAUNCH_ARGS],
  searched: [...SYSTEM_BROWSER_CANDIDATES],
});

export const imageSoftwareAdapterEvidence = () => ({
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

const imageClaimsEvidence = () =>
  Object.fromEntries(CLAIM_KEYS.map(key => [key, false]));

export const imageBaseReport = () => ({
  schemaVersion: REPORT_SCHEMA_VERSION,
  kind: REPORT_KIND,
  evidenceBoundary: EVIDENCE_BOUNDARY,
  generatedAt: "2026-01-02T00:00:00.000Z",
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
  claims: imageClaimsEvidence(),
  paths: { ...CANONICAL_PATHS },
});

export const imageReferenceEvidence = () => {
  const fixture = buildImageFixture();
  const validatorBytes = expectedReferenceBytes();
  if (
    fnv1a64(fixture.bytes) !== EXPECTED_CPU_CHECKSUM ||
    Buffer.compare(
      Buffer.from(fixture.bytes),
      Buffer.from(validatorBytes),
    ) !== 0
  ) {
    throw new Error(
      "image fixture bytes differ from the validator's computed CPU reference",
    );
  }
  return {
    width: EXPECTED_SCENE_WIDTH,
    height: EXPECTED_SCENE_HEIGHT,
    pixelCount: EXPECTED_PIXEL_COUNT,
    rgbaByteCount: EXPECTED_RGBA_BYTE_COUNT,
    rowBytes: EXPECTED_ROW_BYTES,
    checksum: fixture.checksum,
    nonClearPixelCount: fixture.nonClearPixelCount,
    imagePixelCount: fixture.imagePixelCount,
    textureWidth: EXPECTED_TEXTURE_WIDTH,
    textureHeight: EXPECTED_TEXTURE_HEIGHT,
    textureByteCount: EXPECTED_TEXTURE_BYTE_COUNT,
    probes: EXPECTED_PROBE_POINTS.map(point => ({
      label: point.label,
      x: point.x,
      y: point.y,
      kind: point.kind,
      rgba: [...point.rgba],
    })),
  };
};

export const imageReadbackEvidence = bytes => ({
  byteCount: EXPECTED_RGBA_BYTE_COUNT,
  bytesBase64: bytesToBase64(bytes),
  checksum: fnv1a64(bytes),
  mapped: true,
  bytesRead: EXPECTED_RGBA_BYTE_COUNT,
  byteLength: EXPECTED_RGBA_BYTE_COUNT,
  mapCalls: 1,
});

export const imagePresentationEvidence = bytes => ({
  route: EXPECTED_IMAGE_PRESENTATION_ROUTE,
  presentCalls: 1,
  domCanvas: true,
  canvasId: EXPECTED_IMAGE_CANVAS_ID,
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

export const expectedImageEvidence = () => ({
  route: PLATFORM_ROUTE,
  shader: {
    source: EXPECTED_IMAGE_SHADER_PATH,
    entryPoints: ["vertex_main", "fragment_main"],
    textureSamplerShader: true,
    textureSampleLevelCalls: 1,
    fullscreenQuadShader: false,
    cpuFrameTextureUpload: false,
  },
  buffers: {
    vertex: {
      byteLength: EXPECTED_VERTEX_BYTE_LENGTH,
      usage: EXPECTED_VERTEX_BUFFER_USAGE,
      stride: EXPECTED_VERTEX_STRIDE_BYTES,
      attributes: EXPECTED_VERTEX_ATTRIBUTES.map(attribute => ({
        ...attribute,
      })),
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
  },
  inputTexture: {
    label: EXPECTED_INPUT_TEXTURE_LABEL,
    width: EXPECTED_TEXTURE_WIDTH,
    height: EXPECTED_TEXTURE_HEIGHT,
    format: "rgba8unorm",
    usage: EXPECTED_INPUT_TEXTURE_USAGE,
    sourceByteCount: EXPECTED_TEXTURE_BYTE_COUNT,
    uploadByteCount: EXPECTED_TEXTURE_UPLOAD_BYTE_COUNT,
    uploadBytesPerRow: EXPECTED_TEXTURE_UPLOAD_BYTES_PER_ROW,
    uploadRows: EXPECTED_TEXTURE_UPLOAD_ROWS,
    writeTextureCalls: 1,
    textureUploadCalls: 1,
    cpuFrameTextureUploads: 0,
    uploaded: true,
    cpuFrameTextureUpload: false,
  },
  outputTexture: {
    label: EXPECTED_OUTPUT_TEXTURE_LABEL,
    width: EXPECTED_SCENE_WIDTH,
    height: EXPECTED_SCENE_HEIGHT,
    format: "rgba8unorm",
    usage: EXPECTED_OUTPUT_TEXTURE_USAGE,
  },
  sampler: {
    label: EXPECTED_SAMPLER_DESCRIPTOR.label,
    descriptor: { ...EXPECTED_SAMPLER_DESCRIPTOR },
    magFilter: "nearest",
    minFilter: "nearest",
    mipmapFilter: "nearest",
    addressModeU: "clamp-to-edge",
    addressModeV: "clamp-to-edge",
    nearestFiltering: true,
    samplerCreates: 1,
  },
  bindGroup: {
    label: "sun-image-texture-bind-group",
    bindGroupCreates: 1,
    layout: "auto",
    entries: [
      {
        binding: 0,
        resourceKind: "texture",
        textureLabel: EXPECTED_INPUT_TEXTURE_LABEL,
        format: "rgba8unorm",
      },
      {
        binding: 1,
        resourceKind: "sampler",
        samplerLabel: EXPECTED_SAMPLER_DESCRIPTOR.label,
      },
    ],
  },
  render: {
    renderPasses: 1,
    drawCalls: 1,
    drawIndexedCalls: 1,
    imageDrawCalls: 1,
    geometryOnly: false,
    imageDrawOnly: true,
    fullscreenQuad: false,
    texelSource: "texture-sampled-axis-aligned-quad",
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

export const passedImageReport = () => {
  const bytes = Uint8Array.from(buildCpuReferenceBytes());
  return {
    ...imageBaseReport(),
    status: "passed",
    browser: imageBrowserEvidence(),
    page: { secureContext: true, hasGpu: true, gpuType: "object" },
    attempts: [{ powerPreference: "default", adapterFound: true, error: null }],
    adapter: imageSoftwareAdapterEvidence(),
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
    image: expectedImageEvidence(),
    reference: imageReferenceEvidence(),
    readback: imageReadbackEvidence(bytes),
    readbackParity: analyzeImageReadback(bytes),
    presentation: imagePresentationEvidence(bytes),
  };
};

const unavailableReasons = Object.freeze({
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

const initialObservedCounters = () => ({
  ...Object.fromEntries(Object.keys(EXPECTED_COUNTERS).map(key => [key, 0])),
  cleanupCalls: 1,
});

export const imageObservedCountersForStage = stage => {
  if (!UNAVAILABLE_STAGES.includes(stage)) {
    throw new Error(`unknown unavailable stage: ${stage}`);
  }
  const counters = initialObservedCounters();
  const code = UNAVAILABLE_STAGE_CODES[stage];
  if (code >= 4) counters.destroyedDevices = 1;
  if (code === 5) {
    counters.bufferCreates = 1;
    counters.destroyedBuffers = 1;
  }
  const preDrawStages =
    code >= 6 && code <= 14;
  if (preDrawStages) {
    counters.bufferCreates = 3;
    counters.writeBufferCalls = 2;
    counters.destroyedBuffers = 3;
    counters.textureCreates = code === 6 ? 1 : 2;
    counters.destroyedTextures = counters.textureCreates;
    if (code >= 7) {
      counters.writeTextureCalls = 1;
      counters.textureUploadCalls = 1;
      counters.samplerCreates = 1;
    }
    if (code >= 8) counters.shaderModulesCreated = 1;
    if (code >= 9) counters.renderPipelinesCreated = 1;
    if (code >= 10) counters.bindGroupCreates = 1;
    if (code >= 11) {
      counters.renderPasses = 1;
      counters.drawCalls = 1;
      counters.imageDrawCalls = 1;
    }
    if (code >= 11) {
      counters.copyOperations = 1;
      counters.submittedCommandBuffers = 1;
      counters.mapCalls = 1;
    }
    if (code >= 13) {
      counters.readbackBytesRead = EXPECTED_RGBA_BYTE_COUNT;
    }
  }
  if (code >= 19 && code <= 22) {
    counters.bufferCreates = 3;
    counters.writeBufferCalls = 2;
    counters.destroyedBuffers = 3;
    counters.textureCreates = 2;
    counters.destroyedTextures = 2;
    counters.writeTextureCalls = 1;
    if (code >= 20) counters.textureUploadCalls = 1;
    if (code >= 21) counters.samplerCreates = 1;
    if (code >= 22) {
      counters.shaderModulesCreated = 1;
      counters.renderPipelinesCreated = 1;
    }
  }
  return counters;
};

const fallbackPresentationEvidence = () => {
  const bytes = buildCpuReferenceBytes();
  return {
    route: FALLBACK_ROUTE,
    presented: true,
    presentCount: 1,
    fakeCanvas: false,
    presentedMatchesDomReadback: true,
    presentedChecksum: EXPECTED_CPU_CHECKSUM,
    domReadbackChecksum: EXPECTED_CPU_CHECKSUM,
    presentedBase64: bytesToBase64(bytes),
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
    adapter: imageSoftwareAdapterEvidence(),
    device: {
      present: code >= 4,
      queuePresent: code >= 5,
    },
  };
};

export const unavailableImageReport = stage => {
  if (!UNAVAILABLE_STAGES.includes(stage)) {
    throw new Error(`unknown unavailable stage: ${stage}`);
  }
  const code = UNAVAILABLE_STAGE_CODES[stage];
  const failedFallback = stage === "fallbackPresent";
  const acquisition = observedAcquisitionForStage(stage);
  return {
    ...imageBaseReport(),
    status: "unavailable",
    browser: imageBrowserEvidence(),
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
    observedCounters: imageObservedCountersForStage(stage),
    fallbackPresentation: failedFallback
      ? failedFallbackPresentationEvidence()
      : fallbackPresentationEvidence(),
  };
};

export const skippedImageReport = () => ({
  ...imageBaseReport(),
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
    "No system Chrome/Chromium binary was found in PATH among google-chrome, google-chrome-stable, chromium, chromium-browser, or chrome, so the WebGPU image-draw probe was not run and no adapter, device, texture upload, sampler, image draw, readback, or presentation evidence was observed",
});

export const failedImageReport = errorMessage => ({
  ...imageBaseReport(),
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

export const imageFixtureBytes = () => buildCpuReferenceBytes();

export const verifyImageFixtureContracts = () => {
  const fixture = buildImageFixture();
  const bytes = imageFixtureBytes();
  if (bytes.length !== EXPECTED_RGBA_BYTE_COUNT) {
    throw new Error("image fixture byte length mismatch");
  }
  if (
    fnv1a64(bytes) !== EXPECTED_CPU_CHECKSUM ||
    fixture.checksum !== EXPECTED_CPU_CHECKSUM
  ) {
    throw new Error("image fixture checksum mismatch");
  }
  const decoded = decodeCanonicalBase64(bytesToBase64(bytes));
  if (
    !decoded ||
    Buffer.compare(Buffer.from(decoded), Buffer.from(bytes)) !== 0
  ) {
    throw new Error("image fixture canonical base64 round trip mismatch");
  }
  return {
    checksum: EXPECTED_CPU_CHECKSUM,
    nonClearPixelCount: EXPECTED_NON_CLEAR_PIXEL_COUNT,
    imagePixelCount: EXPECTED_IMAGE_PIXEL_COUNT,
    textureByteCount: EXPECTED_TEXTURE_BYTE_COUNT,
    textureUploadByteCount: EXPECTED_TEXTURE_UPLOAD_BYTE_COUNT,
  };
};
