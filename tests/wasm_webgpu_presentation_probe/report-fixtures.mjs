import {
  ASSET_EXPECTATIONS,
  CANONICAL_PATHS,
  CLAIM_SCOPE,
  EVIDENCE_BOUNDARY,
  EXPECTED_PADDING_BYTES_PER_ROW,
  EXPECTED_PADDED_BYTE_COUNT,
  EXPECTED_PIXEL_COUNT,
  EXPECTED_RGBA_BYTE_COUNT,
  EXPECTED_ROW_STRIDE_BYTES,
  EXPECTED_SCENE_CHECKSUM,
  EXPECTED_SCENE_HEIGHT,
  EXPECTED_SCENE_WIDTH,
  EXPECTED_SOURCE_ROW_BYTES,
  PRESENTER_ROUTE,
  PROBE_LABEL,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  SCENE_LABEL,
  UNAVAILABLE_STAGES,
} from "../../tools/validate-wasm-webgpu-presentation-report.mjs";
import { fnv1a64 } from "./contract.mjs";
import { loadSunFrameFixture } from "./sun-frame-fixture.mjs";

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
  "--enable-unsafe-swiftshader",
  "--enable-unsafe-webgpu",
  "--use-angle=swiftshader",
  "--use-vulkan=swiftshader",
  "--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan,WebGPU",
  "--disable-vulkan-surface",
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
  searched: [
    "google-chrome",
    "google-chrome-stable",
    "chromium",
    "chromium-browser",
    "chrome",
  ],
});

export const softwareAdapterEvidence = () => ({
  found: true,
  isFallbackAdapter: true,
  features: [
    "depth-clip-control",
    "depth32float-stencil8",
    "texture-compression-bc",
    "texture-compression-bc-sliced-3d",
    "texture-compression-etc2",
    "texture-compression-astc",
    "timestamp-query",
    "indirect-first-instance",
    "shader-f16",
    "rg11b10ufloat-renderable",
    "bgra8unorm-storage",
    "float32-filterable",
    "float32-filtrateable",
    "float16-filterable",
    "dual-source-blending",
    "rg11b10ufloat-renderable",
    "subgroup-ops",
    "subgroup-uniformity",
    "subgroup-ballot",
    "subgroup-shuffle",
    "subgroup-clustered",
  ],
  limitsCount: 31,
  info: {
    vendor: "google",
    architecture: "swiftshader",
    device: "",
    description: "",
    subgroupMinSize: 4,
    subgroupMaxSize: 4,
    isFallbackAdapter: true,
  },
  infoSource: "adapter.info",
  infoError: null,
});

export const sunFrameEvidence = () => {
  const fixture = loadSunFrameFixture();
  return {
    width: EXPECTED_SCENE_WIDTH,
    height: EXPECTED_SCENE_HEIGHT,
    pixelCount: EXPECTED_PIXEL_COUNT,
    rgbaByteCount: EXPECTED_RGBA_BYTE_COUNT,
    rowBytes: EXPECTED_SOURCE_ROW_BYTES,
    expectedChecksum: EXPECTED_SCENE_CHECKSUM,
    wasmReportedChecksum: EXPECTED_SCENE_CHECKSUM,
    presentedChecksum: EXPECTED_SCENE_CHECKSUM,
    domReadbackChecksum: EXPECTED_SCENE_CHECKSUM,
    presentedByteLength: EXPECTED_RGBA_BYTE_COUNT,
    domReadbackByteLength: EXPECTED_RGBA_BYTE_COUNT,
    presentedBase64: fixture.base64,
    bridgeFontHash: ASSET_EXPECTATIONS.font.hash,
    bridgeImageHash: ASSET_EXPECTATIONS.image.hash,
    fallbackFontHash: ASSET_EXPECTATIONS.font.hash,
    bridgeEnabled: true,
    presentCount: 1,
    surfaceCanvasMatchesDomCanvas: true,
    fakeCanvas: false,
    presentedMatchesDomReadback: true,
    canvas: {
      tagName: "CANVAS",
      domCanvas: true,
      inDom: true,
      contextType: "2d",
      contextIsCanvasRenderingContext2D: true,
      width: EXPECTED_SCENE_WIDTH,
      height: EXPECTED_SCENE_HEIGHT,
      putImageDataCalls: 1,
      putImageDataSmokeCanvasCalls: 1,
      getImageDataCalls: 1,
    },
  };
};

export const assetsEvidence = () => ({
  font: { ...ASSET_EXPECTATIONS.font },
  image: { ...ASSET_EXPECTATIONS.image },
});

export const baseReport = () => ({
  schemaVersion: REPORT_SCHEMA_VERSION,
  kind: REPORT_KIND,
  evidenceBoundary: EVIDENCE_BOUNDARY,
  generatedAt: "2026-12-31T00:00:00.000Z",
  probe: PROBE_LABEL,
  scene: SCENE_LABEL,
  target: "wasm-gc",
  presenterRoute: PRESENTER_ROUTE,
  sceneSize: {
    width: EXPECTED_SCENE_WIDTH,
    height: EXPECTED_SCENE_HEIGHT,
  },
  pixelCount: EXPECTED_PIXEL_COUNT,
  rgbaByteCount: EXPECTED_RGBA_BYTE_COUNT,
  layout: {
    sourceRowBytes: EXPECTED_SOURCE_ROW_BYTES,
    rowStrideBytes: EXPECTED_ROW_STRIDE_BYTES,
    paddingBytesPerRow: EXPECTED_PADDING_BYTES_PER_ROW,
    paddedByteCount: EXPECTED_PADDED_BYTE_COUNT,
    unpaddedByteCount: EXPECTED_RGBA_BYTE_COUNT,
  },
  claimsScope: CLAIM_SCOPE,
  claims: {
    fullSunWebgpuRendering: false,
    hardwareGpu: false,
    physicalBrowserL3: false,
    timing: false,
    parity: false,
    superiority: false,
    gatePass: false,
  },
  paths: { ...CANONICAL_PATHS },
});

export const passedReport = () => {
  const fixture = loadSunFrameFixture();
  const checksum = fnv1a64(fixture.bytes);
  if (checksum !== EXPECTED_SCENE_CHECKSUM) {
    throw new Error("fixture checksum mismatch while building passed report");
  }
  return {
    ...baseReport(),
    status: "passed",
    browser: browserEvidence(),
    assets: assetsEvidence(),
    page: { secureContext: true, hasGpu: true, gpuType: "object" },
    sunFrame: sunFrameEvidence(),
    attempts: [{ powerPreference: "default", adapterFound: true, error: null }],
    adapter: softwareAdapterEvidence(),
    device: { present: true, queuePresent: true },
    upload: {
      format: "rgba8unorm",
      width: EXPECTED_SCENE_WIDTH,
      height: EXPECTED_SCENE_HEIGHT,
      usage: 6,
      sourceRowBytes: EXPECTED_SOURCE_ROW_BYTES,
      sourceRowCount: EXPECTED_SCENE_HEIGHT,
      rowStrideBytes: EXPECTED_ROW_STRIDE_BYTES,
      paddingBytesPerRow: EXPECTED_PADDING_BYTES_PER_ROW,
      paddedByteCount: EXPECTED_PADDED_BYTE_COUNT,
      unpaddedByteCount: EXPECTED_RGBA_BYTE_COUNT,
      bytesPerRow: EXPECTED_ROW_STRIDE_BYTES,
      rowsPerImage: EXPECTED_SCENE_HEIGHT,
      writeTextureCalls: 1,
      paddingStripped: true,
      sourceChecksum: EXPECTED_SCENE_CHECKSUM,
      sourceBytesIdenticalToCpuFrame: true,
    },
    shader: {
      moduleCreated: true,
      compiled: true,
      compilationErrorCount: 0,
      entryPoints: ["vertex_main", "fragment_main"],
    },
    pipeline: {
      created: true,
      layout: "auto",
      topology: "triangle-list",
      vertexEntryPoint: "vertex_main",
      fragmentEntryPoint: "fragment_main",
      format: "rgba8unorm",
    },
    render: {
      executed: true,
      renderPasses: 1,
      drawCalls: 1,
      width: EXPECTED_SCENE_WIDTH,
      height: EXPECTED_SCENE_HEIGHT,
      format: "rgba8unorm",
      usage: 17,
      fullscreenQuad: true,
      texelSource: "textureLoad",
      vertexCount: 6,
    },
    copy: {
      executed: true,
      copyOperations: 1,
      bytesPerRow: EXPECTED_ROW_STRIDE_BYTES,
      rowsPerImage: EXPECTED_SCENE_HEIGHT,
      bufferSize: EXPECTED_PADDED_BYTE_COUNT,
      bufferUsage: 9,
      width: EXPECTED_SCENE_WIDTH,
      height: EXPECTED_SCENE_HEIGHT,
    },
    readback: {
      width: EXPECTED_SCENE_WIDTH,
      height: EXPECTED_SCENE_HEIGHT,
      pixelCount: EXPECTED_PIXEL_COUNT,
      rowStrideBytes: EXPECTED_ROW_STRIDE_BYTES,
      paddingBytesPerRow: EXPECTED_PADDING_BYTES_PER_ROW,
      paddedByteCount: EXPECTED_PADDED_BYTE_COUNT,
      paddingStripped: true,
      byteCount: EXPECTED_RGBA_BYTE_COUNT,
      bytesBase64: fixture.base64,
      checksum: EXPECTED_SCENE_CHECKSUM,
      byteIdenticalToCpuFrame: true,
    },
    counters: {
      textureUploads: 1,
      shaderModulesCreated: 1,
      renderPipelinesCreated: 1,
      renderPasses: 1,
      drawCalls: 1,
      copyOperations: 1,
      submittedCommandBuffers: 1,
    },
  };
};

const unavailableReasons = {
  "navigator.gpu":
    "navigator.gpu is absent or does not expose requestAdapter(), so no real adapter/device was requested",
  requestAdapter:
    "navigator.gpu is present but requestAdapter() returned null for both default and low-power preferences (no adapter in this headless environment)",
  requestDevice:
    "requestAdapter() returned an adapter but requestDevice() failed: device was null",
  queue:
    "requestDevice() returned a device but device.queue is absent, so no queue writeTexture/presentation step can run",
  textureUpload:
    "device.createTexture threw for the upload texture: upload texture creation failed",
  shader:
    "WGSL compilation reported 1 error(s): shader compilation failed",
  pipeline:
    "createRenderPipelineAsync rejected: pipeline creation failed",
  render:
    "render setup failed: beginRenderPass rejected",
  copy: "offscreen target copy failed: copyTextureToBuffer rejected",
  map: "buffer.mapAsync(GPUMapMode.READ) rejected: mapped readback failed",
  readback:
    "getMappedRange() did not return exactly 32768 bytes of padded readback",
  checksum:
    "readback checksum 1 does not equal the Sun CPU frame checksum 2412021406753178770",
};

export const unavailableReport = stage => {
  if (!UNAVAILABLE_STAGES.includes(stage)) {
    throw new Error(`unknown unavailable stage: ${stage}`);
  }
  const report = {
    ...baseReport(),
    status: "unavailable",
    browser: browserEvidence(),
    assets: assetsEvidence(),
    page: { secureContext: true, hasGpu: true, gpuType: "object" },
    sunFrame: sunFrameEvidence(),
    unavailableStage: stage,
    unavailableReason: unavailableReasons[stage],
  };
  if (stage === "navigator.gpu") {
    report.page = { secureContext: true, hasGpu: false, gpuType: "undefined" };
    return report;
  }
  if (stage === "requestAdapter") {
    report.attempts = [
      { powerPreference: "default", adapterFound: false, error: null },
      { powerPreference: "low-power", adapterFound: false, error: null },
    ];
    return report;
  }
  report.attempts = [
    { powerPreference: "default", adapterFound: true, error: null },
  ];
  report.adapter = softwareAdapterEvidence();
  if (stage === "requestDevice") return report;
  report.device = {
    present: true,
    queuePresent: stage !== "queue",
  };
  return report;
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
    searched: [
      "google-chrome",
      "google-chrome-stable",
      "chromium",
      "chromium-browser",
      "chrome",
    ],
  },
  skipCode: "no-system-browser-binary",
  skipReason:
    "No system Chrome/Chromium binary was found in PATH, so the WebGPU presentation probe was not run and no adapter, device, pipeline, or readback evidence was observed",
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
    searched: [
      "google-chrome",
      "google-chrome-stable",
      "chromium",
      "chromium-browser",
      "chrome",
    ],
  },
  failureReason: errorMessage,
});
