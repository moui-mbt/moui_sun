export const RESULT_KEY = "__MOUI_SUN_WEBGPU_GEOMETRY_PROBE__";

export const SCENE_WIDTH = 64;
export const SCENE_HEIGHT = 48;
export const HEIGHT = SCENE_HEIGHT;
export const PIXEL_COUNT = SCENE_WIDTH * SCENE_HEIGHT;
export const RGBA_BYTE_COUNT = PIXEL_COUNT * 4;
export const ROW_BYTES = SCENE_WIDTH * 4;

export const EXPECTED_CPU_CHECKSUM = "11816418221334217621";
export const EXPECTED_NON_CLEAR_PIXEL_COUNT = 1048;
export const EXPECTED_OPAQUE_PIXEL_COUNT = 280;
export const EXPECTED_GRADIENT_PIXEL_COUNT = 768;

export const VERTEX_COUNT = 8;
export const INDEX_COUNT = 12;
export const DRAW_COUNT = 2;
export const VERTEX_STRIDE_BYTES = 64;
export const INDICES_PER_RECT = 6;

export const VERTEX_BUFFER_USAGE = 40; // VERTEX_BUFFER | COPY_DST
export const INDEX_BUFFER_USAGE = 24; // INDEX_BUFFER | COPY_DST
export const OUTPUT_TEXTURE_USAGE = 17; // RENDER_ATTACHMENT | COPY_SRC
export const READBACK_BUFFER_USAGE = 9; // MAP_READ | COPY_DST

export const VERTEX_ATTRIBUTES = Object.freeze([
  Object.freeze({ shaderLocation: 0, format: "float32x2", offset: 0 }),
  Object.freeze({ shaderLocation: 1, format: "float32x4", offset: 8 }),
  Object.freeze({ shaderLocation: 2, format: "float32x4", offset: 24 }),
  Object.freeze({ shaderLocation: 3, format: "float32x4", offset: 40 }),
  Object.freeze({ shaderLocation: 4, format: "float32x2", offset: 56 }),
]);

export const PROBES = Object.freeze([
  Object.freeze({ label: "background-top-left", x: 0, y: 0, kind: 0 }),
  Object.freeze({ label: "background-bottom-right", x: 63, y: 47, kind: 0 }),
  Object.freeze({ label: "opaque-rect-corner", x: 4, y: 4, kind: 1 }),
  Object.freeze({ label: "opaque-rect-center", x: 14, y: 11, kind: 1 }),
  Object.freeze({ label: "gradient-start", x: 24, y: 18, kind: 2 }),
  Object.freeze({ label: "gradient-center", x: 40, y: 30, kind: 2 }),
  Object.freeze({ label: "gradient-right-edge", x: 55, y: 30, kind: 2 }),
]);

export const PROBE_KIND_LABELS = Object.freeze([
  "background",
  "opaque-rect",
  "gradient",
]);

export const EXPECTED_PROBES = Object.freeze({
  "background-top-left": [248, 250, 252, 255],
  "background-bottom-right": [248, 250, 252, 255],
  "opaque-rect-corner": [24, 84, 214, 255],
  "opaque-rect-center": [24, 84, 214, 255],
  "gradient-start": [248, 188, 50, 255],
  "gradient-center": [186, 112, 114, 255],
  "gradient-right-edge": [128, 40, 174, 255],
});

export const SUPPORTED_COMMANDS = Object.freeze([
  "FillSolidRect",
  "FillLinearGradientRect",
]);

export const UNSUPPORTED_COMMANDS = Object.freeze([
  "rounded-rect",
  "path",
  "text",
  "image",
  "transform",
  "layer",
  "filter",
  "clip",
  "stroke",
]);

export const SCENE_FIXTURE = "opaque-solid-rect+two-stop-linear-gradient-rect-over-fixed-background";

export const CLAIM_SCOPE =
  "bounded-sun-webgpu-geometry-rect-linear-gradient-software-adapter";

export const CLAIM_KEYS = Object.freeze([
  "fullSunWebgpuRendering",
  "hardwareGpu",
  "physicalBrowserL3",
  "presentMs",
  "timing",
  "performance",
  "parityBeyondRecordedSubset",
  "superiority",
  "gatePass",
]);

export const EVIDENCE_BOUNDARY =
  "webgpu-swiftshader-software-adapter-sun-geometry-rect-linear-gradient-not-hardware-gpu-not-physical-browser-L3-not-full-renderer-not-timing";

export const PROBE_LABEL =
  "SunWebGpuGeometrySession+scalar-bridge+vertex-index-buffers+WGSL-geometry-pipeline+offscreen-readback+DOM-Canvas2D";

export const PLATFORM_ROUTE =
  "WebGpuGeometrySession -> sun_webgpu scalar bridge -> SunWebGpuPlatform";

export const PRESENT_ROUTE =
  "SunWebGpuGeometryRenderer -> vertex/index GPU buffers -> WGSL geometry draw -> offscreen rgba8unorm -> copyTextureToBuffer/mapAsync -> DOM Canvas2D putImageData/getImageData";

export const FALLBACK_ROUTE =
  "WebHostSurface -> WebCpuRenderer -> Canvas2D putImageData/getImageData";

export const UNAVAILABLE_STAGES = Object.freeze([
  "navigator.gpu",
  "requestAdapter",
  "requestDevice",
  "queue",
  "buffer",
  "texture",
  "shader",
  "pipeline",
  "draw",
  "copy",
  "map",
  "readback",
  "checksum",
  "present",
  "fallbackPresent",
]);

export const SYSTEM_BROWSER_CANDIDATES = Object.freeze([
  "google-chrome",
  "google-chrome-stable",
  "chromium",
  "chromium-browser",
  "chrome",
]);

export const REQUIRED_WEBGPU_LAUNCH_ARGS = Object.freeze([
  "--enable-unsafe-swiftshader",
  "--enable-unsafe-webgpu",
  "--use-angle=swiftshader",
  "--use-vulkan=swiftshader",
  "--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan,WebGPU",
  "--disable-vulkan-surface",
]);

export const CANONICAL_PATHS = Object.freeze({
  page: "tests/wasm_webgpu_geometry_probe/probe.html",
  module: "tests/wasm_webgpu_geometry_probe/probe.mjs",
  contract: "tests/wasm_webgpu_geometry_probe/contract.mjs",
  platform: "moui_sun_renderer/web/webgpu/platform.js",
  runtime: "moui_sun_renderer/web/webgpu/runtime.js",
  canvasRuntime: "moui_sun_renderer/web/runtime.js",
  shader: "moui_sun_renderer/web/webgpu/geometry.wgsl",
  report: "artifacts/wasm-webgpu-geometry-probe/report.json",
  summary: "artifacts/wasm-webgpu-geometry-probe/summary.md",
  log: "artifacts/wasm-webgpu-geometry-probe/geometry-probe.log",
});

export const toDecimalU64 = (high, low) =>
  ((BigInt(high >>> 0) << 32n) | BigInt(low >>> 0)).toString();

export const fnv1a64Bytes = bytes => {
  let hash = 0xcbf29ce484222325n;
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return hash.toString();
};

export const bytesToBase64 = bytes => {
  const alphabet =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let output = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const a = bytes[index];
    const b = index + 1 < bytes.length ? bytes[index + 1] : 0;
    const c = index + 2 < bytes.length ? bytes[index + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;
    output += alphabet[(triple >>> 18) & 0x3f];
    output += alphabet[(triple >>> 12) & 0x3f];
    output += index + 1 < bytes.length ? alphabet[(triple >>> 6) & 0x3f] : "=";
    output += index + 2 < bytes.length ? alphabet[triple & 0x3f] : "=";
  }
  return output;
};

export const pixelAt = (bytes, x, y) => {
  const offset = (y * SCENE_WIDTH + x) * 4;
  return [bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]];
};

export const toLittleEndianBytes = words => {
  const bytes = new Uint8Array(words.length * 4);
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index] >>> 0;
    const offset = index * 4;
    bytes[offset] = word & 0xff;
    bytes[offset + 1] = (word >>> 8) & 0xff;
    bytes[offset + 2] = (word >>> 16) & 0xff;
    bytes[offset + 3] = (word >>> 24) & 0xff;
  }
  return bytes;
};

export const toLittleEndianWords = bytes => {
  const words = [];
  for (let offset = 0; offset < bytes.length; offset += 4) {
    const word =
      bytes[offset] |
      ((bytes[offset + 1] ?? 0) << 8) |
      ((bytes[offset + 2] ?? 0) << 16) |
      ((bytes[offset + 3] ?? 0) << 24);
    words.push(word >>> 0);
  }
  return words;
};
