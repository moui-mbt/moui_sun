#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const REPORT_SCHEMA_VERSION = 1;
export const REPORT_KIND = "moui-sun-wasm-webgpu-image-probe";
export const EVIDENCE_BOUNDARY =
  "webgpu-swiftshader-software-adapter-sun-geometry-image-draw-not-hardware-gpu-not-physical-browser-L3-not-full-renderer-not-timing";
export const PROBE_LABEL =
  "SunWebGpuImageSession+scalar-bridge+texture-upload+nearest-sampler+WGSL-image-pipeline+offscreen-readback+DOM-Canvas2D";
export const SCENE_LABEL =
  "axis-aligned-rgba8unorm-texture-image-draw-over-fixed-background";
export const PLATFORM_ROUTE =
  "WebGpuImageSession -> sun_webgpu scalar bridge -> SunWebGpuImagePlatform";
export const PRESENT_ROUTE =
  "SunWebGpuImageRenderer -> textured vertex/index GPU buffers + 16x16 rgba8unorm texture upload + nearest sampler/bind group -> WGSL texture-sampled image draw -> offscreen rgba8unorm -> copyTextureToBuffer/mapAsync -> DOM Canvas2D putImageData/getImageData";
export const FALLBACK_ROUTE =
  "WebHostSurface -> WebCpuRenderer -> Canvas2D putImageData/getImageData";
export const CLAIM_SCOPE =
  "bounded-sun-webgpu-image-draw-rgba8-texture-software-adapter";

export const EXPECTED_SCENE_WIDTH = 64;
export const EXPECTED_SCENE_HEIGHT = 48;
export const EXPECTED_PIXEL_COUNT =
  EXPECTED_SCENE_WIDTH * EXPECTED_SCENE_HEIGHT;
export const EXPECTED_RGBA_BYTE_COUNT = EXPECTED_PIXEL_COUNT * 4;
export const EXPECTED_ROW_BYTES = EXPECTED_SCENE_WIDTH * 4;
export const EXPECTED_NON_CLEAR_PIXEL_COUNT = 256;
export const EXPECTED_IMAGE_PIXEL_COUNT = 256;

export const EXPECTED_VERTEX_COUNT = 4;
export const EXPECTED_INDEX_COUNT = 6;
export const EXPECTED_DRAW_COUNT = 1;
export const EXPECTED_VERTEX_STRIDE_BYTES = 16;
export const EXPECTED_VERTEX_BYTE_LENGTH = 64;
export const EXPECTED_INDEX_BYTE_LENGTH = 24;
export const EXPECTED_VERTEX_BUFFER_USAGE = 40;
export const EXPECTED_INDEX_BUFFER_USAGE = 24;
export const EXPECTED_OUTPUT_TEXTURE_USAGE = 17;
export const EXPECTED_READBACK_BUFFER_USAGE = 9;
export const EXPECTED_INPUT_TEXTURE_USAGE = 6;
export const EXPECTED_TEXTURE_WIDTH = 16;
export const EXPECTED_TEXTURE_HEIGHT = 16;
export const EXPECTED_TEXTURE_BYTE_COUNT =
  EXPECTED_TEXTURE_WIDTH * EXPECTED_TEXTURE_HEIGHT * 4;
export const EXPECTED_TEXTURE_UPLOAD_BYTES_PER_ROW = 256;
export const EXPECTED_TEXTURE_UPLOAD_ROWS = EXPECTED_TEXTURE_HEIGHT;
export const EXPECTED_TEXTURE_UPLOAD_BYTE_COUNT =
  EXPECTED_TEXTURE_UPLOAD_BYTES_PER_ROW * EXPECTED_TEXTURE_UPLOAD_ROWS;
export const EXPECTED_VERTEX_ATTRIBUTES = Object.freeze([
  Object.freeze({ shaderLocation: 0, format: "float32x2", offset: 0 }),
  Object.freeze({ shaderLocation: 1, format: "float32x2", offset: 8 }),
]);
export const EXPECTED_DRAWS = Object.freeze([
  Object.freeze({ firstIndex: 0, indexCount: 6 }),
]);
export const EXPECTED_CLEAR_BACKGROUND = Object.freeze([248, 250, 252, 255]);
export const EXPECTED_IMAGE_RECT = Object.freeze({
  x: 16,
  y: 12,
  width: 16,
  height: 16,
});
export const EXPECTED_SAMPLER_DESCRIPTOR = Object.freeze({
  label: "sun-image-nearest-sampler",
  magFilter: "nearest",
  minFilter: "nearest",
  mipmapFilter: "nearest",
  addressModeU: "clamp-to-edge",
  addressModeV: "clamp-to-edge",
});
export const EXPECTED_INPUT_TEXTURE_LABEL = "sun-image-input-rgba8unorm";
export const EXPECTED_OUTPUT_TEXTURE_LABEL = "sun-image-offscreen-rgba8unorm";
export const EXPECTED_IMAGE_CANVAS_ID = "sun-wasm-webgpu-image";
export const EXPECTED_IMAGE_PRESENTATION_ROUTE =
  "DOM Canvas2D putImageData from mapped WebGPU image-draw readback";
export const EXPECTED_IMAGE_SHADER_PATH =
  "moui_sun_renderer/web/webgpu/image.wgsl";

export const EXPECTED_COUNTERS = Object.freeze({
  bufferCreates: 3,
  writeBufferCalls: 2,
  textureCreates: 2,
  samplerCreates: 1,
  bindGroupCreates: 1,
  shaderModulesCreated: 1,
  renderPipelinesCreated: 1,
  renderPasses: 1,
  drawCalls: 1,
  imageDrawCalls: 1,
  copyOperations: 1,
  submittedCommandBuffers: 1,
  mapCalls: 1,
  readbackBytesRead: EXPECTED_RGBA_BYTE_COUNT,
  presentCalls: 1,
  textureUploadCalls: 1,
  writeTextureCalls: 1,
  cpuFrameTextureUploads: 0,
  cleanupCalls: 1,
  destroyedBuffers: 3,
  destroyedTextures: 2,
  destroyedDevices: 1,
});

export const EXPECTED_CLEANUP = Object.freeze({
  cleanupCalls: 1,
  destroyedBuffers: 3,
  destroyedTextures: 2,
  destroyedDevices: 1,
  pipelineReferencesReleased: true,
  shaderModuleReferencesReleased: true,
  samplerReferencesReleased: true,
  bindGroupReferencesReleased: true,
  warnings: Object.freeze([]),
});

export const UNAVAILABLE_STAGE_CODES = Object.freeze({
  "navigator.gpu": 1,
  requestAdapter: 2,
  requestDevice: 3,
  queue: 4,
  buffer: 5,
  texture: 6,
  shader: 7,
  pipeline: 8,
  draw: 9,
  copy: 10,
  map: 11,
  readback: 12,
  checksum: 13,
  present: 14,
  fallbackPresent: 15,
  textureUpload: 19,
  sampler: 20,
  bindGroup: 21,
  imageDraw: 22,
});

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
  "textureUpload",
  "sampler",
  "bindGroup",
  "imageDraw",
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

export const CANONICAL_PATHS = Object.freeze({
  page: "tests/wasm_webgpu_geometry_probe/image-probe.html",
  module: "tests/wasm_webgpu_geometry_probe/image-probe.mjs",
  contract: "tests/wasm_webgpu_geometry_probe/contract.mjs",
  fixture: "tests/wasm_webgpu_geometry_probe/image-fixture.mjs",
  platform: "moui_sun_renderer/web/webgpu/image-platform.js",
  legacyPlatform: "moui_sun_renderer/web/webgpu/platform.js",
  runtime: "moui_sun_renderer/web/webgpu/image-runtime.js",
  canvasRuntime: "moui_sun_renderer/web/runtime.js",
  shader: "moui_sun_renderer/web/webgpu/image.wgsl",
  report: "artifacts/wasm-webgpu-image-probe/report.json",
  summary: "artifacts/wasm-webgpu-image-probe/summary.md",
  log: "artifacts/wasm-webgpu-image-probe/image-probe.log",
});

export const DEFAULT_REPORT_PATH =
  "artifacts/wasm-webgpu-image-probe/report.json";

export const REPEAT_VOLATILE_PATHS = Object.freeze([
  "generatedAt",
  "browser.remoteDebuggingPort",
  "browser.diagnostics",
  "browser.stdout",
  "browser.stderr",
]);

const isRecord = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isNonEmptyString = value =>
  typeof value === "string" && value.trim().length > 0;
const isStringOrNull = value =>
  value === null || typeof value === "string";
const isPositiveInteger = value => Number.isInteger(value) && value > 0;
const isNonNegativeInteger = value => Number.isInteger(value) && value >= 0;
const hasValidDate = value =>
  isNonEmptyString(value) && Number.isFinite(Date.parse(value));

export const fnv1a64 = bytes => {
  let hash = 0xcbf29ce484222325n;
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return hash.toString();
};

export const bytesToBase64 = bytes =>
  Buffer.from(bytes).toString("base64");

export const decodeCanonicalBase64 = encoded => {
  if (!isNonEmptyString(encoded)) return null;
  const decoded = Buffer.from(encoded, "base64");
  if (decoded.length === 0 || decoded.toString("base64") !== encoded) {
    return null;
  }
  return Uint8Array.from(decoded);
};

const texelFor = (tx, ty) => [
  8 + tx * 16,
  8 + ty * 16,
  32 + ((tx * 7 + ty * 11) % 192),
  255,
];

export const expectedTextureBytes = () => {
  const bytes = new Uint8Array(EXPECTED_TEXTURE_BYTE_COUNT);
  for (let ty = 0; ty < EXPECTED_TEXTURE_HEIGHT; ty += 1) {
    for (let tx = 0; tx < EXPECTED_TEXTURE_WIDTH; tx += 1) {
      bytes.set(
        texelFor(tx, ty),
        (ty * EXPECTED_TEXTURE_WIDTH + tx) * 4,
      );
    }
  }
  return bytes;
};

export const expectedReferenceBytes = () => {
  const bytes = new Uint8Array(EXPECTED_RGBA_BYTE_COUNT);
  const texture = expectedTextureBytes();
  for (let y = 0; y < EXPECTED_SCENE_HEIGHT; y += 1) {
    for (let x = 0; x < EXPECTED_SCENE_WIDTH; x += 1) {
      let color = EXPECTED_CLEAR_BACKGROUND;
      if (
        x >= EXPECTED_IMAGE_RECT.x &&
        x < EXPECTED_IMAGE_RECT.x + EXPECTED_IMAGE_RECT.width &&
        y >= EXPECTED_IMAGE_RECT.y &&
        y < EXPECTED_IMAGE_RECT.y + EXPECTED_IMAGE_RECT.height
      ) {
        const tx = x - EXPECTED_IMAGE_RECT.x;
        const ty = y - EXPECTED_IMAGE_RECT.y;
        const texelOffset =
          (ty * EXPECTED_TEXTURE_WIDTH + tx) * 4;
        color = [
          texture[texelOffset],
          texture[texelOffset + 1],
          texture[texelOffset + 2],
          texture[texelOffset + 3],
        ];
      }
      bytes.set(color, (y * EXPECTED_SCENE_WIDTH + x) * 4);
    }
  }
  return bytes;
};

const REFERENCE_BYTES = expectedReferenceBytes();
export const EXPECTED_CPU_CHECKSUM = fnv1a64(REFERENCE_BYTES);

const pixelAt = (bytes, x, y) => {
  const offset = (y * EXPECTED_SCENE_WIDTH + x) * 4;
  return [
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3],
  ];
};

export const EXPECTED_PROBE_POINTS = Object.freeze([
  Object.freeze({
    label: "background-top-left",
    x: 0,
    y: 0,
    kind: "background",
    rgba: Object.freeze(pixelAt(REFERENCE_BYTES, 0, 0)),
  }),
  Object.freeze({
    label: "background-left-of-image",
    x: 15,
    y: 12,
    kind: "background",
    rgba: Object.freeze(pixelAt(REFERENCE_BYTES, 15, 12)),
  }),
  Object.freeze({
    label: "background-below-image",
    x: 24,
    y: 28,
    kind: "background",
    rgba: Object.freeze(pixelAt(REFERENCE_BYTES, 24, 28)),
  }),
  Object.freeze({
    label: "image-top-left",
    x: 16,
    y: 12,
    kind: "image-draw",
    rgba: Object.freeze(pixelAt(REFERENCE_BYTES, 16, 12)),
  }),
  Object.freeze({
    label: "image-top-right-edge",
    x: 31,
    y: 12,
    kind: "image-draw",
    rgba: Object.freeze(pixelAt(REFERENCE_BYTES, 31, 12)),
  }),
  Object.freeze({
    label: "image-bottom-left-edge",
    x: 16,
    y: 27,
    kind: "image-draw",
    rgba: Object.freeze(pixelAt(REFERENCE_BYTES, 16, 27)),
  }),
  Object.freeze({
    label: "image-bottom-right",
    x: 31,
    y: 27,
    kind: "image-draw",
    rgba: Object.freeze(pixelAt(REFERENCE_BYTES, 31, 27)),
  }),
  Object.freeze({
    label: "image-center",
    x: 23,
    y: 19,
    kind: "image-draw",
    rgba: Object.freeze(pixelAt(REFERENCE_BYTES, 23, 19)),
  }),
  Object.freeze({
    label: "image-interior",
    x: 24,
    y: 21,
    kind: "image-draw",
    rgba: Object.freeze(pixelAt(REFERENCE_BYTES, 24, 21)),
  }),
]);

const pixelClassAt = (x, y) =>
  x >= EXPECTED_IMAGE_RECT.x &&
  x < EXPECTED_IMAGE_RECT.x + EXPECTED_IMAGE_RECT.width &&
  y >= EXPECTED_IMAGE_RECT.y &&
  y < EXPECTED_IMAGE_RECT.y + EXPECTED_IMAGE_RECT.height
    ? "imageDraw"
    : "background";

const maxChannelDelta = (actual, expected, offset) => {
  let delta = 0;
  for (let channel = 0; channel < 4; channel += 1) {
    const a = actual[offset + channel] ?? 0;
    const e = expected[offset + channel] ?? 0;
    delta = Math.max(delta, Math.abs(a - e));
  }
  return delta;
};

export const analyzeImageReadback = actualBytes => {
  const actual = Uint8Array.from(actualBytes);
  const expectedByteCount = REFERENCE_BYTES.length;
  const actualByteCount = actual.length;
  const actualChecksum = fnv1a64(actual);
  const checksumMatches = actualChecksum === EXPECTED_CPU_CHECKSUM;
  let readbackMatchesCpu = actualByteCount === expectedByteCount;
  let backgroundExact = true;
  let imageExact = true;
  let imageMaxDelta = 0;
  let nonClearPixelCount = 0;
  let imagePixelCount = 0;
  for (let i = 0; i < EXPECTED_PIXEL_COUNT; i += 1) {
    const offset = i * 4;
    const x = i % EXPECTED_SCENE_WIDTH;
    const y = Math.floor(i / EXPECTED_SCENE_WIDTH);
    const pixelClass = pixelClassAt(x, y);
    const delta =
      offset + 4 <= expectedByteCount
        ? maxChannelDelta(actual, REFERENCE_BYTES, offset)
        : 255;
    if (delta !== 0) readbackMatchesCpu = false;
    if (
      offset + 4 <= actualByteCount &&
      (actual[offset] !== EXPECTED_CLEAR_BACKGROUND[0] ||
        actual[offset + 1] !== EXPECTED_CLEAR_BACKGROUND[1] ||
        actual[offset + 2] !== EXPECTED_CLEAR_BACKGROUND[2] ||
        actual[offset + 3] !== EXPECTED_CLEAR_BACKGROUND[3])
    ) {
      nonClearPixelCount += 1;
    }
    if (pixelClass === "imageDraw") {
      imagePixelCount += 1;
      imageMaxDelta = Math.max(imageMaxDelta, delta);
      if (delta !== 0) imageExact = false;
    } else if (delta !== 0) {
      backgroundExact = false;
    }
  }
  const probes = EXPECTED_PROBE_POINTS.map(point => {
    const offset = (point.y * EXPECTED_SCENE_WIDTH + point.x) * 4;
    const actualRgba =
      offset + 4 <= actualByteCount
        ? [
            actual[offset],
            actual[offset + 1],
            actual[offset + 2],
            actual[offset + 3],
          ]
        : [0, 0, 0, 0];
    return {
      label: point.label,
      x: point.x,
      y: point.y,
      kind: point.kind,
      expectedRgba: [...point.rgba],
      actualRgba,
      matches: actualRgba.every((value, index) => value === point.rgba[index]),
    };
  });
  return {
    expectedByteCount,
    actualByteCount,
    expectedChecksum: EXPECTED_CPU_CHECKSUM,
    actualChecksum,
    checksumMatches,
    readbackMatchesCpu,
    backgroundExact,
    imageExact,
    imageMaxDelta,
    imageParity: imageExact ? "exact" : "partial",
    nonClearPixelCount,
    imagePixelCount,
    probes,
  };
};

const FAKE_MARKER_KEYS = /(?:fake|fabricat|simulat|mock|contractOnly)/i;
const FORBIDDEN_CLAIM_KEY_NORMALIZED = new Set([
  "fullsunwebgpurendering",
  "fullsunwebgpurenderer",
  "fullwebgpurenderer",
  "hardwaregpu",
  "hardwaregpuadapter",
  "physicalbrowserl3",
  "timing",
  "presentms",
  "presentlatency",
  "frametime",
  "rendertime",
  "performance",
  "parity",
  "paritybeyondrecordedsubset",
  "superiority",
  "gatepass",
  "gatepassed",
]);
const FORBIDDEN_TEXT_PATTERNS = Object.freeze([
  {
    label: "full Sun WebGPU renderer/rendering/host surface",
    pattern:
      /\bfull[\s-]+(?:sun[\s-]+)?webgpu[\s-]+(?:renderer|rendering|host|route)\b/i,
  },
  {
    label: "hardware GPU",
    pattern: /hardware[\s-]+(?:gpu|graphics)/i,
  },
  {
    label: "physical-browser L3",
    pattern: /physical[\s-]*browser[\s-]*l3/i,
  },
  {
    label: "timing/performance/present latency",
    pattern:
      /\b(?:timing|presentms|present[- ]?latency|frame[- ]?time|render[- ]?time|performance)\b/i,
  },
  {
    label: "parity",
    pattern: /\bparity\b/i,
  },
  {
    label: "superiority",
    pattern: /\bsuperior(?:ity)?\b/i,
  },
  {
    label: "gate pass",
    pattern: /\bgate[\s-]?pass(?:ed)?\b/i,
  },
]);
const NEGATION_BEFORE =
  /(?:^|[^a-z])(?:not|no|never|without|unimplemented|unknown|absent|excluded|does not|do not|cannot|can't|isn't|is not)[^a-z0-9]{0,3}$/i;

const isTruthyClaimValue = value => {
  if (value === false || value === null || value === undefined) return false;
  if (value === 0 || value === "") return false;
  return true;
};

const validateNoFakeMarkers = (report, errors) => {
  const scan = (value, path, inClaims) => {
    if (Array.isArray(value)) {
      for (const [index, item] of value.entries()) {
        scan(item, `${path}[${index}]`, inClaims);
      }
      return;
    }
    if (!isRecord(value)) return;
    for (const [key, item] of Object.entries(value)) {
      const childPath = path ? `${path}.${key}` : key;
      const insideClaims = inClaims || childPath === "claims";
      if (
        !insideClaims &&
        FAKE_MARKER_KEYS.test(key) &&
        isTruthyClaimValue(item)
      ) {
        errors.push(
          `${childPath} must not claim fake, fabricated, simulated, mock, or contract-only evidence in a browser probe report`,
        );
      }
      scan(item, childPath, insideClaims);
    }
  };
  scan(report, "", false);
};

const validateNoForbiddenClaims = (report, errors) => {
  const scanKeys = (value, path, inClaims) => {
    if (Array.isArray(value)) {
      for (const [index, item] of value.entries()) {
        scanKeys(item, `${path}[${index}]`, inClaims);
      }
      return;
    }
    if (!isRecord(value)) return;
    for (const [key, item] of Object.entries(value)) {
      const childPath = path ? `${path}.${key}` : key;
      const insideClaims = inClaims || childPath === "claims";
      const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (
        !insideClaims &&
        FORBIDDEN_CLAIM_KEY_NORMALIZED.has(normalized) &&
        isTruthyClaimValue(item)
      ) {
        errors.push(
          `${childPath} must not claim full Sun WebGPU rendering, hardware GPU, physical-browser L3, timing, presentMs, performance, parity beyond the recorded subset, superiority, or gate pass`,
        );
      }
      scanKeys(item, childPath, insideClaims);
    }
  };
  scanKeys(report, "", false);

  const scanText = (value, path) => {
    if (typeof value === "string") {
      for (const { label, pattern } of FORBIDDEN_TEXT_PATTERNS) {
        const flags = pattern.flags.includes("g")
          ? pattern.flags
          : `${pattern.flags}g`;
        const regex = new RegExp(pattern.source, flags);
        let match = regex.exec(value);
        while (match) {
          const prefix = value.slice(Math.max(0, match.index - 30), match.index);
          if (!NEGATION_BEFORE.test(prefix)) {
            errors.push(
              `${path} must not claim ${label}; only the bounded software-adapter Sun image-draw slice is validated`,
            );
            break;
          }
          match = regex.exec(value);
        }
      }
      return;
    }
    if (Array.isArray(value)) {
      for (const [index, item] of value.entries()) {
        scanText(item, `${path}[${index}]`);
      }
      return;
    }
    if (!isRecord(value)) return;
    for (const [key, item] of Object.entries(value)) {
      if (key === "claims") continue;
      if (/Base64$/.test(key)) continue;
      scanText(item, path ? `${path}.${key}` : key);
    }
  };
  scanText(report, "");
};

const validateClaims = (report, errors) => {
  if (report.claimsScope !== CLAIM_SCOPE) {
    errors.push(`report.claimsScope must be "${CLAIM_SCOPE}"`);
  }
  if (!isRecord(report.claims)) {
    errors.push("report.claims must be an object");
    return;
  }
  const keys = Object.keys(report.claims).sort();
  const expected = [...CLAIM_KEYS].sort();
  if (
    keys.length !== expected.length ||
    keys.some((key, index) => key !== expected[index])
  ) {
    errors.push(
      `report.claims must contain exactly these fields: ${CLAIM_KEYS.join(", ")}`,
    );
  }
  for (const key of CLAIM_KEYS) {
    if (report.claims[key] !== false) {
      errors.push(
        `report.claims.${key} must be false; this probe must not claim full Sun WebGPU rendering, hardware GPU, physical-browser L3, presentMs, timing, performance, image parity beyond the recorded subset, superiority, or gate pass`,
      );
    }
  }
};

const validatePaths = (report, errors) => {
  if (!isRecord(report.paths)) {
    errors.push("report.paths must be an object");
    return;
  }
  for (const [key, expected] of Object.entries(CANONICAL_PATHS)) {
    if (report.paths[key] !== expected) {
      errors.push(`report.paths.${key} must be "${expected}"`);
    }
  }
};

const validateCommon = (report, errors) => {
  if (!isRecord(report)) {
    errors.push("report must be a JSON object");
    return false;
  }
  if (report.schemaVersion !== REPORT_SCHEMA_VERSION) {
    errors.push(`report.schemaVersion must be ${REPORT_SCHEMA_VERSION}`);
  }
  if (report.kind !== REPORT_KIND) {
    errors.push(`report.kind must be "${REPORT_KIND}"`);
  }
  if (!["passed", "unavailable", "skipped"].includes(report.status)) {
    errors.push(
      'report.status must be "passed", "unavailable", or "skipped"; failed reports are rejected',
    );
  }
  if (report.evidenceBoundary !== EVIDENCE_BOUNDARY) {
    errors.push(`report.evidenceBoundary must be "${EVIDENCE_BOUNDARY}"`);
  }
  if (!hasValidDate(report.generatedAt)) {
    errors.push("report.generatedAt must be an ISO-8601 timestamp");
  }
  if (report.probe !== PROBE_LABEL) {
    errors.push(`report.probe must be "${PROBE_LABEL}"`);
  }
  if (report.scene !== SCENE_LABEL) {
    errors.push(`report.scene must be "${SCENE_LABEL}"`);
  }
  if (report.target !== "wasm-gc") {
    errors.push('report.target must be "wasm-gc"');
  }
  if (
    !isRecord(report.sceneSize) ||
    report.sceneSize.width !== EXPECTED_SCENE_WIDTH ||
    report.sceneSize.height !== EXPECTED_SCENE_HEIGHT
  ) {
    errors.push(
      `report.sceneSize must be { width: ${EXPECTED_SCENE_WIDTH}, height: ${EXPECTED_SCENE_HEIGHT} }`,
    );
  }
  if (report.pixelCount !== EXPECTED_PIXEL_COUNT) {
    errors.push(`report.pixelCount must be ${EXPECTED_PIXEL_COUNT}`);
  }
  if (report.rgbaByteCount !== EXPECTED_RGBA_BYTE_COUNT) {
    errors.push(`report.rgbaByteCount must be ${EXPECTED_RGBA_BYTE_COUNT}`);
  }
  if (report.rowBytes !== EXPECTED_ROW_BYTES) {
    errors.push(`report.rowBytes must be ${EXPECTED_ROW_BYTES}`);
  }
  validateClaims(report, errors);
  validatePaths(report, errors);
  if (!isRecord(report.browser)) {
    errors.push("report.browser must be an object");
  }
  validateNoFakeMarkers(report, errors);
  validateNoForbiddenClaims(report, errors);
  return true;
};

const validateBrowserSearches = (browser, errors) => {
  if (!Array.isArray(browser.searched) || browser.searched.length === 0) {
    errors.push("report.browser.searched must be a non-empty array");
    return;
  }
  for (const candidate of SYSTEM_BROWSER_CANDIDATES) {
    if (!browser.searched.includes(candidate)) {
      errors.push(`report.browser.searched must include "${candidate}"`);
    }
  }
};

const validateLaunchedBrowser = (browser, errors) => {
  if (!isRecord(browser)) return;
  for (const key of [
    "binary",
    "binaryPath",
    "binaryVersion",
    "version",
    "userAgent",
    "headlessFlag",
  ]) {
    if (!isNonEmptyString(browser[key])) {
      errors.push(`report.browser.${key} must be a non-empty string`);
    }
  }
  if (
    isNonEmptyString(browser.binary) &&
    !SYSTEM_BROWSER_CANDIDATES.includes(browser.binary)
  ) {
    errors.push(
      `report.browser.binary must be one of ${SYSTEM_BROWSER_CANDIDATES.join(", ")}`,
    );
  }
  if (browser.headless !== true) {
    errors.push("report.browser.headless must be true");
  }
  if (browser.remoteDebugging !== true) {
    errors.push("report.browser.remoteDebugging must be true");
  }
  if (!["--headless", "--headless=new"].includes(browser.headlessFlag)) {
    errors.push(
      'report.browser.headlessFlag must be "--headless" or "--headless=new"',
    );
  }
  if (
    !Number.isInteger(browser.remoteDebuggingPort) ||
    browser.remoteDebuggingPort < 1 ||
    browser.remoteDebuggingPort > 65535
  ) {
    errors.push(
      "report.browser.remoteDebuggingPort must be an integer in 1..65535",
    );
  }
  if (
    isNonEmptyString(browser.userAgent) &&
    !/(?:Headless)?Chrome|Chromium/i.test(browser.userAgent)
  ) {
    errors.push("report.browser.userAgent must identify Chrome or Chromium");
  }
  if (
    isNonEmptyString(browser.version) &&
    !/Chrome|Chromium/i.test(browser.version)
  ) {
    errors.push("report.browser.version must identify Chrome or Chromium");
  }
  if (
    isNonEmptyString(browser.binaryVersion) &&
    !/Chrome|Chromium/i.test(browser.binaryVersion)
  ) {
    errors.push("report.browser.binaryVersion must identify Chrome or Chromium");
  }
  if (
    !Array.isArray(browser.launchArgs) ||
    browser.launchArgs.length === 0 ||
    !browser.launchArgs.every(
      value => isNonEmptyString(value) && value.startsWith("--"),
    )
  ) {
    errors.push(
      "report.browser.launchArgs must be a non-empty array of browser flag strings",
    );
  } else {
    for (const required of REQUIRED_WEBGPU_LAUNCH_ARGS) {
      if (!browser.launchArgs.includes(required)) {
        errors.push(`report.browser.launchArgs must include ${required}`);
      }
    }
    if (
      browser.launchArgs.some(value => /^--disable-gpu(?:$|=)/.test(value))
    ) {
      errors.push(
        "report.browser.launchArgs must not include --disable-gpu (it would suppress the real GPU route)",
      );
    }
    if (
      isNonEmptyString(browser.headlessFlag) &&
      !browser.launchArgs.includes(browser.headlessFlag)
    ) {
      errors.push(
        "report.browser.launchArgs must include the reported headless flag",
      );
    }
    for (const required of [
      "--remote-debugging-port=0",
      "--remote-debugging-address=127.0.0.1",
    ]) {
      if (!browser.launchArgs.includes(required)) {
        errors.push(
          `report.browser.launchArgs must include ${required} for CDP`,
        );
      }
    }
  }
  validateBrowserSearches(browser, errors);
};

const validateSkippedBrowser = (browser, errors) => {
  if (!isRecord(browser)) return;
  validateBrowserSearches(browser, errors);
  for (const key of [
    "binary",
    "binaryPath",
    "binaryVersion",
    "version",
    "userAgent",
    "headlessFlag",
    "remoteDebuggingPort",
    "launchArgs",
  ]) {
    if (browser[key] !== null) {
      errors.push(`report.browser.${key} must be null for an explicit skip`);
    }
  }
  if (browser.headless !== false || browser.remoteDebugging !== false) {
    errors.push(
      "report.browser.headless and remoteDebugging must be false for an explicit skip",
    );
  }
};

const validatePage = (page, errors) => {
  if (!isRecord(page)) {
    errors.push("report.page must be an object");
    return;
  }
  if (typeof page.secureContext !== "boolean") {
    errors.push("report.page.secureContext must be a boolean");
  }
  if (typeof page.hasGpu !== "boolean") {
    errors.push("report.page.hasGpu must be a boolean");
  }
  if (!["object", "undefined"].includes(page.gpuType)) {
    errors.push('report.page.gpuType must be "object" or "undefined"');
  }
};

const validateAttempts = (
  attempts,
  errors,
  { requireAnyAdapter = true } = {},
) => {
  if (!Array.isArray(attempts) || attempts.length === 0) {
    errors.push("report.attempts must be a non-empty array");
    return;
  }
  let adapterFound = false;
  for (const [index, attempt] of attempts.entries()) {
    if (!isRecord(attempt)) {
      errors.push(`report.attempts[${index}] must be an object`);
      continue;
    }
    if (!["default", "low-power"].includes(attempt.powerPreference)) {
      errors.push(
        `report.attempts[${index}].powerPreference must be "default" or "low-power"`,
      );
    }
    if (typeof attempt.adapterFound !== "boolean") {
      errors.push(`report.attempts[${index}].adapterFound must be a boolean`);
    } else if (attempt.adapterFound) {
      adapterFound = true;
      if (attempt.error !== null) {
        errors.push(
          `report.attempts[${index}].error must be null when an adapter was found`,
        );
      }
    }
    if (!("error" in attempt) || !isStringOrNull(attempt.error)) {
      errors.push(`report.attempts[${index}].error must be a string or null`);
    }
  }
  if (requireAnyAdapter && !adapterFound) {
    errors.push("this probe stage requires at least one adapterFound attempt");
  }
};

const validateSoftwareAdapter = (
  adapter,
  errors,
  label = "report.adapter",
) => {
  if (!isRecord(adapter)) {
    errors.push(`${label} must be an object`);
    return;
  }
  if (adapter.found !== true) {
    errors.push(`${label}.found must be true when an adapter was observed`);
  }
  if (adapter.isFallbackAdapter !== true) {
    errors.push(
      `${label}.isFallbackAdapter must be true for the bounded software-adapter boundary`,
    );
  }
  if (
    !Array.isArray(adapter.features) ||
    !adapter.features.every(value => typeof value === "string")
  ) {
    errors.push(`${label}.features must be an array of feature names`);
  }
  if (!isPositiveInteger(adapter.limitsCount)) {
    errors.push(`${label}.limitsCount must be a positive integer`);
  }
  if (!isRecord(adapter.info)) {
    errors.push(
      `${label}.info must record real adapter info for the software boundary`,
    );
  } else {
    if (adapter.info.vendor !== "google") {
      errors.push(`${label}.info.vendor must be "google"`);
    }
    for (const key of ["architecture", "device", "description"]) {
      if (!isStringOrNull(adapter.info[key])) {
        errors.push(`${label}.info.${key} must be a string or null`);
      }
    }
    const softwareText = [
      adapter.info.architecture,
      adapter.info.device,
      adapter.info.description,
    ]
      .filter(value => typeof value === "string")
      .join(" ");
    if (!/swiftshader/i.test(softwareText)) {
      errors.push(
        `${label}.info must identify a SwiftShader software adapter, not a hardware GPU`,
      );
    }
    if (
      adapter.info.isFallbackAdapter !== null &&
      adapter.info.isFallbackAdapter !== true
    ) {
      errors.push(`${label}.info.isFallbackAdapter must be true or null`);
    }
    for (const key of ["subgroupMinSize", "subgroupMaxSize"]) {
      if (adapter.info[key] !== null && !Number.isInteger(adapter.info[key])) {
        errors.push(`${label}.info.${key} must be an integer or null`);
      }
    }
  }
  if (!["adapter.info", "requestAdapterInfo"].includes(adapter.infoSource)) {
    errors.push(
      `${label}.infoSource must be "adapter.info" or "requestAdapterInfo"`,
    );
  }
  if (adapter.infoError !== null && typeof adapter.infoError !== "string") {
    errors.push(`${label}.infoError must be null or a string`);
  }
  if (adapter.infoError !== null) {
    errors.push(`${label}.infoError must be null when adapter info was observed`);
  }
};

const validateDeviceSummary = (device, errors, { present, queuePresent }) => {
  if (!isRecord(device)) {
    errors.push("report.device must be an object");
    return;
  }
  if (device.present !== present) {
    errors.push(`report.device.present must be ${present}`);
  }
  if (device.queuePresent !== queuePresent) {
    errors.push(`report.device.queuePresent must be ${queuePresent}`);
  }
};

const validateObservedCounters = (counters, errors, stage) => {
  if (!isRecord(counters)) {
    errors.push(
      "unavailable probe requires report.observedCounters to be an object",
    );
    return;
  }
  const expectedKeys = Object.keys(EXPECTED_COUNTERS).sort();
  const keys = Object.keys(counters).sort();
  if (
    keys.length !== expectedKeys.length ||
    keys.some((key, index) => key !== expectedKeys[index])
  ) {
    errors.push(
      `report.observedCounters must contain exactly these counters: ${expectedKeys.join(", ")}`,
    );
  }
  for (const key of expectedKeys) {
    if (!isNonNegativeInteger(counters[key])) {
      errors.push(
        `report.observedCounters.${key} must be a non-negative integer`,
      );
    }
  }
  for (const key of ["presentCalls", "cpuFrameTextureUploads"]) {
    if (counters[key] !== 0) {
      errors.push(
        `report.observedCounters.${key} must be 0 for an unavailable/fail-closed route (no GPU pass or CPU-frame upload)`,
      );
    }
  }
  const limits = {
    bufferCreates: 3,
    writeBufferCalls: 2,
    textureCreates: 2,
    samplerCreates: 1,
    bindGroupCreates: 1,
    shaderModulesCreated: 1,
    renderPipelinesCreated: 1,
    renderPasses: 1,
    drawCalls: 1,
    imageDrawCalls: 1,
    copyOperations: 1,
    submittedCommandBuffers: 1,
    mapCalls: 1,
    readbackBytesRead: EXPECTED_RGBA_BYTE_COUNT,
    textureUploadCalls: 1,
    writeTextureCalls: 1,
    cleanupCalls: 1,
    destroyedBuffers: 3,
    destroyedTextures: 2,
    destroyedDevices: 1,
  };
  for (const [key, limit] of Object.entries(limits)) {
    const value = counters[key];
    if (isNonNegativeInteger(value) && value > limit) {
      errors.push(
        `report.observedCounters.${key} must be at most ${limit} for fail-closed stage ${stage}`,
      );
    }
  }
  if (counters.writeBufferCalls > counters.bufferCreates * 2) {
    errors.push(
      "report.observedCounters.writeBufferCalls must not exceed two writes per created buffer",
    );
  }
  if (counters.destroyedBuffers > counters.bufferCreates) {
    errors.push(
      "report.observedCounters.destroyedBuffers must not exceed bufferCreates",
    );
  }
  if (counters.destroyedTextures > counters.textureCreates) {
    errors.push(
      "report.observedCounters.destroyedTextures must not exceed textureCreates",
    );
  }
  if (counters.destroyedDevices > 1) {
    errors.push("report.observedCounters.destroyedDevices must be 0 or 1");
  }
  if (counters.cleanupCalls !== 1) {
    errors.push(
      "report.observedCounters.cleanupCalls must be 1 for the fail-closed cleanup",
    );
  }
  if (counters.imageDrawCalls > counters.drawCalls) {
    errors.push(
      "report.observedCounters.imageDrawCalls must not exceed drawCalls",
    );
  }
};

const validatePassedRoutes = (report, errors) => {
  const routes = report.routes;
  if (!isRecord(routes)) {
    errors.push("passed probe requires report.routes to be an object");
    return;
  }
  const expected = {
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
  };
  for (const [key, value] of Object.entries(expected)) {
    if (routes[key] !== value) {
      errors.push(`report.routes.${key} must be ${JSON.stringify(value)}`);
    }
  }
};

const validateUnavailableRoutes = (report, stage, errors) => {
  const routes = report.routes;
  if (!isRecord(routes)) {
    errors.push("unavailable probe requires report.routes to be an object");
    return;
  }
  const code = UNAVAILABLE_STAGE_CODES[stage];
  const failedFallback = stage === "fallbackPresent";
  const expected = {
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
  };
  for (const [key, value] of Object.entries(expected)) {
    if (routes[key] !== value) {
      errors.push(`report.routes.${key} must be ${JSON.stringify(value)}`);
    }
  }
};

const validateStatusOnlyAbsent = (report, status, errors) => {
  if (status === "unavailable") {
    for (const key of [
      "image",
      "reference",
      "readback",
      "readbackParity",
      "presentation",
    ]) {
      if (key in report) {
        errors.push(
          `unavailable probe must not include report.${key}; GPU pass image-draw or readback evidence was not observed`,
        );
      }
    }
  }
  if (status === "passed") {
    for (const key of [
      "unavailableStage",
      "unavailableReason",
      "fallbackPresentation",
      "observedCounters",
    ]) {
      if (key in report) {
        errors.push(`passed probe must not include report.${key}`);
      }
    }
  }
  if (status === "skipped") {
    for (const key of [
      "page",
      "attempts",
      "adapter",
      "device",
      "routes",
      "image",
      "reference",
      "readback",
      "readbackParity",
      "presentation",
      "fallbackPresentation",
      "observedCounters",
      "unavailableStage",
      "unavailableReason",
    ]) {
      if (key in report) {
        errors.push(`skipped probe must not include report.${key}`);
      }
    }
  }
};

const validateShader = (shader, errors) => {
  if (!isRecord(shader)) {
    errors.push("passed probe requires report.image.shader to be an object");
    return;
  }
  const expected = {
    source: EXPECTED_IMAGE_SHADER_PATH,
    textureSamplerShader: true,
    textureSampleLevelCalls: 1,
    fullscreenQuadShader: false,
    cpuFrameTextureUpload: false,
  };
  for (const [key, value] of Object.entries(expected)) {
    if (shader[key] !== value) {
      errors.push(`report.image.shader.${key} must be ${JSON.stringify(value)}`);
    }
  }
  if (
    !Array.isArray(shader.entryPoints) ||
    !shader.entryPoints.includes("vertex_main") ||
    !shader.entryPoints.includes("fragment_main")
  ) {
    errors.push(
      'report.image.shader.entryPoints must include "vertex_main" and "fragment_main"',
    );
  }
  if (shader.fullscreenQuadShader !== false) {
    errors.push(
      "report.image.shader.fullscreenQuadShader must be false (no fullscreen-quad masquerade)",
    );
  }
};

const validateBuffers = (buffers, errors) => {
  if (!isRecord(buffers)) {
    errors.push("passed probe requires report.image.buffers to be an object");
    return;
  }
  const vertex = buffers.vertex;
  if (!isRecord(vertex)) {
    errors.push("report.image.buffers.vertex must be an object");
  } else {
    const expected = {
      byteLength: EXPECTED_VERTEX_BYTE_LENGTH,
      usage: EXPECTED_VERTEX_BUFFER_USAGE,
      stride: EXPECTED_VERTEX_STRIDE_BYTES,
      writeBufferCalls: 1,
    };
    for (const [key, value] of Object.entries(expected)) {
      if (vertex[key] !== value) {
        errors.push(`report.image.buffers.vertex.${key} must be ${value}`);
      }
    }
    if (!Array.isArray(vertex.attributes)) {
      errors.push(
        "report.image.buffers.vertex.attributes must be an attribute array",
      );
    } else if (vertex.attributes.length !== EXPECTED_VERTEX_ATTRIBUTES.length) {
      errors.push(
        `report.image.buffers.vertex.attributes must contain ${EXPECTED_VERTEX_ATTRIBUTES.length} attributes`,
      );
    } else {
      for (const [index, expected] of EXPECTED_VERTEX_ATTRIBUTES.entries()) {
        const attribute = vertex.attributes[index];
        if (
          !isRecord(attribute) ||
          attribute.shaderLocation !== expected.shaderLocation ||
          attribute.format !== expected.format ||
          attribute.offset !== expected.offset
        ) {
          errors.push(
            `report.image.buffers.vertex.attributes[${index}] must be { shaderLocation: ${expected.shaderLocation}, format: "${expected.format}", offset: ${expected.offset} }`,
          );
        }
      }
    }
  }
  const index = buffers.index;
  if (!isRecord(index)) {
    errors.push("report.image.buffers.index must be an object");
  } else {
    const expected = {
      byteLength: EXPECTED_INDEX_BYTE_LENGTH,
      usage: EXPECTED_INDEX_BUFFER_USAGE,
      format: "uint32",
      writeBufferCalls: 1,
    };
    for (const [key, value] of Object.entries(expected)) {
      if (index[key] !== value) {
        errors.push(
          `report.image.buffers.index.${key} must be ${JSON.stringify(value)}`,
        );
      }
    }
  }
  const readback = buffers.readback;
  if (!isRecord(readback)) {
    errors.push("report.image.buffers.readback must be an object");
  } else {
    if (readback.byteLength !== EXPECTED_RGBA_BYTE_COUNT) {
      errors.push(
        `report.image.buffers.readback.byteLength must be ${EXPECTED_RGBA_BYTE_COUNT}`,
      );
    }
    if (readback.usage !== EXPECTED_READBACK_BUFFER_USAGE) {
      errors.push(
        `report.image.buffers.readback.usage must be ${EXPECTED_READBACK_BUFFER_USAGE}`,
      );
    }
  }
};

const validateInputTexture = (texture, errors) => {
  if (!isRecord(texture)) {
    errors.push(
      "passed probe requires report.image.inputTexture to be an object",
    );
    return;
  }
  const expected = {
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
  };
  for (const [key, value] of Object.entries(expected)) {
    if (texture[key] !== value) {
      errors.push(
        `report.image.inputTexture.${key} must be ${JSON.stringify(value)}`,
      );
    }
  }
  if (texture.uploadByteCount !== EXPECTED_TEXTURE_UPLOAD_BYTE_COUNT) {
    errors.push(
      `report.image.inputTexture.uploadByteCount must record the padded ${EXPECTED_TEXTURE_UPLOAD_BYTE_COUNT}-byte upload`,
    );
  }
};

const validateOutputTexture = (texture, errors) => {
  if (!isRecord(texture)) {
    errors.push(
      "passed probe requires report.image.outputTexture to be an object",
    );
    return;
  }
  const expected = {
    label: EXPECTED_OUTPUT_TEXTURE_LABEL,
    width: EXPECTED_SCENE_WIDTH,
    height: EXPECTED_SCENE_HEIGHT,
    format: "rgba8unorm",
    usage: EXPECTED_OUTPUT_TEXTURE_USAGE,
  };
  for (const [key, value] of Object.entries(expected)) {
    if (texture[key] !== value) {
      errors.push(
        `report.image.outputTexture.${key} must be ${JSON.stringify(value)}`,
      );
    }
  }
};

const validateSampler = (sampler, errors) => {
  if (!isRecord(sampler)) {
    errors.push("passed probe requires report.image.sampler to be an object");
    return;
  }
  const expected = {
    label: EXPECTED_SAMPLER_DESCRIPTOR.label,
    magFilter: "nearest",
    minFilter: "nearest",
    mipmapFilter: "nearest",
    addressModeU: "clamp-to-edge",
    addressModeV: "clamp-to-edge",
    nearestFiltering: true,
    samplerCreates: 1,
  };
  for (const [key, value] of Object.entries(expected)) {
    if (sampler[key] !== value) {
      errors.push(
        `report.image.sampler.${key} must be ${JSON.stringify(value)}`,
      );
    }
  }
  if (!isRecord(sampler.descriptor)) {
    errors.push("report.image.sampler.descriptor must be an object");
  } else {
    for (const [key, value] of Object.entries(EXPECTED_SAMPLER_DESCRIPTOR)) {
      if (sampler.descriptor[key] !== value) {
        errors.push(
          `report.image.sampler.descriptor.${key} must be ${JSON.stringify(value)}`,
        );
      }
    }
  }
};

const validateBindGroup = (bindGroup, errors) => {
  if (!isRecord(bindGroup)) {
    errors.push("passed probe requires report.image.bindGroup to be an object");
    return;
  }
  if (bindGroup.label !== "sun-image-texture-bind-group") {
    errors.push(
      'report.image.bindGroup.label must be "sun-image-texture-bind-group"',
    );
  }
  if (bindGroup.bindGroupCreates !== 1) {
    errors.push("report.image.bindGroup.bindGroupCreates must be 1");
  }
  if (bindGroup.layout !== "auto") {
    errors.push('report.image.bindGroup.layout must be "auto"');
  }
  const expectedEntries = Object.freeze([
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
  ]);
  if (
    !Array.isArray(bindGroup.entries) ||
    bindGroup.entries.length !== expectedEntries.length
  ) {
    errors.push(
      `report.image.bindGroup.entries must contain ${expectedEntries.length} resource entries`,
    );
    return;
  }
  for (const [index, expected] of expectedEntries.entries()) {
    const entry = bindGroup.entries[index];
    if (!isRecord(entry)) {
      errors.push(`report.image.bindGroup.entries[${index}] must be an object`);
      continue;
    }
    for (const [key, value] of Object.entries(expected)) {
      if (entry[key] !== value) {
        errors.push(
          `report.image.bindGroup.entries[${index}].${key} must be ${JSON.stringify(value)}`,
        );
      }
    }
  }
};

const validateRender = (render, errors) => {
  if (!isRecord(render)) {
    errors.push("passed probe requires report.image.render to be an object");
    return;
  }
  const expected = {
    renderPasses: 1,
    drawCalls: EXPECTED_DRAW_COUNT,
    drawIndexedCalls: EXPECTED_DRAW_COUNT,
    imageDrawCalls: 1,
    geometryOnly: false,
    imageDrawOnly: true,
    fullscreenQuad: false,
    texelSource: "texture-sampled-axis-aligned-quad",
    vertexCount: EXPECTED_VERTEX_COUNT,
    indexCount: EXPECTED_INDEX_COUNT,
  };
  for (const [key, value] of Object.entries(expected)) {
    if (render[key] !== value) {
      errors.push(
        `report.image.render.${key} must be ${JSON.stringify(value)}`,
      );
    }
  }
  if (
    !Array.isArray(render.draws) ||
    render.draws.length !== EXPECTED_DRAWS.length
  ) {
    errors.push(
      `report.image.render.draws must contain ${EXPECTED_DRAWS.length} draw record`,
    );
  } else {
    const draw = render.draws[0];
    const expectedDraw = EXPECTED_DRAWS[0];
    if (
      !isRecord(draw) ||
      draw.firstIndex !== expectedDraw.firstIndex ||
      draw.indexCount !== expectedDraw.indexCount
    ) {
      errors.push(
        `report.image.render.draws[0] must be { firstIndex: ${expectedDraw.firstIndex}, indexCount: ${expectedDraw.indexCount} }`,
      );
    }
  }
  if (
    !Array.isArray(render.clearBackground) ||
    render.clearBackground.length !== EXPECTED_CLEAR_BACKGROUND.length ||
    render.clearBackground.some(
      (value, index) => value !== EXPECTED_CLEAR_BACKGROUND[index],
    )
  ) {
    errors.push(
      `report.image.render.clearBackground must be [${EXPECTED_CLEAR_BACKGROUND.join(", ")}]`,
    );
  }
};

const validateCopy = (copy, errors) => {
  if (!isRecord(copy)) {
    errors.push("passed probe requires report.image.copy to be an object");
    return;
  }
  const expected = {
    copyOperations: 1,
    bytesPerRow: EXPECTED_ROW_BYTES,
    rowsPerImage: EXPECTED_SCENE_HEIGHT,
    bufferSize: EXPECTED_RGBA_BYTE_COUNT,
    bufferUsage: EXPECTED_READBACK_BUFFER_USAGE,
  };
  for (const [key, value] of Object.entries(expected)) {
    if (copy[key] !== value) {
      errors.push(`report.image.copy.${key} must be ${value}`);
    }
  }
};

const validateImageReadbackEvidence = (
  readback,
  errors,
  label = "report.readback",
) => {
  if (!isRecord(readback)) {
    errors.push(`passed probe requires ${label} to be an object`);
    return;
  }
  const expected = {
    mapped: true,
    bytesRead: EXPECTED_RGBA_BYTE_COUNT,
    byteLength: EXPECTED_RGBA_BYTE_COUNT,
    mapCalls: 1,
  };
  for (const [key, value] of Object.entries(expected)) {
    if (readback[key] !== value) {
      errors.push(
          `${label}.${key} must be ${JSON.stringify(value)}`,
      );
    }
  }
};

const validateImagePresentationEvidence = (
  presentation,
  errors,
  label = "report.presentation",
) => {
  if (!isRecord(presentation)) {
    errors.push(
      `passed probe requires ${label} to be an object`,
    );
    return;
  }
  const expected = {
    route: EXPECTED_IMAGE_PRESENTATION_ROUTE,
    presentCalls: 1,
    domCanvas: true,
    canvasId: EXPECTED_IMAGE_CANVAS_ID,
  };
  for (const [key, value] of Object.entries(expected)) {
    if (presentation[key] !== value) {
      errors.push(
        `${label}.${key} must be ${JSON.stringify(value)}`,
      );
    }
  }
  if (presentation.domCanvas !== true) {
    errors.push(
      `${label}.domCanvas must be true (real DOM canvas presentation required)`,
    );
  }
};

const validateCounters = (counters, errors, label = "report.image.counters") => {
  if (!isRecord(counters)) {
    errors.push(`${label} must be an object`);
    return;
  }
  const expectedKeys = Object.keys(EXPECTED_COUNTERS).sort();
  const keys = Object.keys(counters).sort();
  if (
    keys.length !== expectedKeys.length ||
    keys.some((key, index) => key !== expectedKeys[index])
  ) {
    errors.push(
      `${label} must contain exactly these counters: ${expectedKeys.join(", ")}`,
    );
  }
  for (const [key, expected] of Object.entries(EXPECTED_COUNTERS)) {
    if (counters[key] !== expected) {
      errors.push(`${label}.${key} must be ${expected}`);
    }
  }
  if (
    counters.textureUploadCalls !== 1 ||
    counters.writeTextureCalls !== 1 ||
    counters.cpuFrameTextureUploads !== 0
  ) {
    errors.push(
      `${label} must record one real writeTexture upload and zero CPU-frame texture uploads`,
    );
  }
};

const validateCleanup = (cleanup, errors) => {
  if (!isRecord(cleanup)) {
    errors.push("passed probe requires report.image.cleanup to be an object");
    return;
  }
  const expectedKeys = Object.keys(EXPECTED_CLEANUP).sort();
  const keys = Object.keys(cleanup).sort();
  if (
    keys.length !== expectedKeys.length ||
    keys.some((key, index) => key !== expectedKeys[index])
  ) {
    errors.push(
      `report.image.cleanup must contain exactly these fields: ${expectedKeys.join(", ")}`,
    );
  }
  for (const [key, expected] of Object.entries(EXPECTED_CLEANUP)) {
    if (key === "warnings") {
      if (!Array.isArray(cleanup.warnings) || cleanup.warnings.length !== 0) {
        errors.push(
          "report.image.cleanup.warnings must be an empty array (failed cleanup cannot masquerade as a GPU pass)",
        );
      }
      continue;
    }
    if (cleanup[key] !== expected) {
      errors.push(
        `report.image.cleanup.${key} must be ${JSON.stringify(expected)}`,
      );
    }
  }
};

const validateReference = (reference, errors) => {
  if (!isRecord(reference)) {
    errors.push("passed probe requires report.reference to be an object");
    return;
  }
  const expected = {
    width: EXPECTED_SCENE_WIDTH,
    height: EXPECTED_SCENE_HEIGHT,
    pixelCount: EXPECTED_PIXEL_COUNT,
    rgbaByteCount: EXPECTED_RGBA_BYTE_COUNT,
    rowBytes: EXPECTED_ROW_BYTES,
    checksum: EXPECTED_CPU_CHECKSUM,
    nonClearPixelCount: EXPECTED_NON_CLEAR_PIXEL_COUNT,
    imagePixelCount: EXPECTED_IMAGE_PIXEL_COUNT,
    textureWidth: EXPECTED_TEXTURE_WIDTH,
    textureHeight: EXPECTED_TEXTURE_HEIGHT,
    textureByteCount: EXPECTED_TEXTURE_BYTE_COUNT,
  };
  for (const [key, value] of Object.entries(expected)) {
    if (reference[key] !== value) {
      errors.push(
        `report.reference.${key} must be ${JSON.stringify(value)} (computed from the deterministic CPU fixture)`,
      );
    }
  }
  if (
    !Array.isArray(reference.probes) ||
    reference.probes.length !== EXPECTED_PROBE_POINTS.length
  ) {
    errors.push(
      `report.reference.probes must contain ${EXPECTED_PROBE_POINTS.length} deterministic probes`,
    );
    return;
  }
  for (const [index, expectedProbe] of EXPECTED_PROBE_POINTS.entries()) {
    const probe = reference.probes[index];
    if (!isRecord(probe)) {
      errors.push(`report.reference.probes[${index}] must be an object`);
      continue;
    }
    if (
      probe.label !== expectedProbe.label ||
      probe.x !== expectedProbe.x ||
      probe.y !== expectedProbe.y ||
      probe.kind !== expectedProbe.kind
    ) {
      errors.push(
        `report.reference.probes[${index}] must be { label: "${expectedProbe.label}", x: ${expectedProbe.x}, y: ${expectedProbe.y}, kind: "${expectedProbe.kind}" }`,
      );
    }
    if (
      !Array.isArray(probe.rgba) ||
      probe.rgba.length !== 4 ||
      probe.rgba.some((value, channel) => value !== expectedProbe.rgba[channel])
    ) {
      errors.push(
        `report.reference.probes[${index}].rgba must be [${expectedProbe.rgba.join(", ")}] computed from the CPU fixture`,
      );
    }
  }
};

const validateReadbackBytes = (report, errors) => {
  const readback = report.readback;
  if (!isRecord(readback)) {
    errors.push("passed probe requires report.readback to be an object");
    return null;
  }
  const expected = {
    byteCount: EXPECTED_RGBA_BYTE_COUNT,
    mapped: true,
    bytesRead: EXPECTED_RGBA_BYTE_COUNT,
    byteLength: EXPECTED_RGBA_BYTE_COUNT,
    mapCalls: 1,
  };
  for (const [key, value] of Object.entries(expected)) {
    if (readback[key] !== value) {
      errors.push(`report.readback.${key} must be ${JSON.stringify(value)}`);
    }
  }
  if (readback.mapped !== true) {
    errors.push(
      "report.readback.mapped must be true (offscreen image readback was mapped)",
    );
  }
  if (readback.mapCalls !== 1) {
    errors.push("report.readback.mapCalls must be 1 (mapAsync was observed)");
  }
  const bytes = decodeCanonicalBase64(readback.bytesBase64);
  if (!bytes) {
    errors.push("report.readback.bytesBase64 must be canonical base64");
    return null;
  }
  if (bytes.length !== EXPECTED_RGBA_BYTE_COUNT) {
    errors.push(
      `report.readback.bytesBase64 must decode to ${EXPECTED_RGBA_BYTE_COUNT} bytes`,
    );
  }
  const actualChecksum = fnv1a64(bytes);
  if (readback.checksum !== actualChecksum) {
    errors.push(
      `report.readback.checksum must equal the FNV-1a64 checksum ${actualChecksum} of the mapped readback bytes`,
    );
  }
  return bytes;
};

const validateReadbackParity = (
  report,
  actualBytes,
  errors,
) => {
  const parity = report.readbackParity;
  if (!isRecord(parity)) {
    errors.push("passed probe requires report.readbackParity to be an object");
    return;
  }
  if (!actualBytes) return;
  const computed = analyzeImageReadback(actualBytes);
  const scalarFields = [
    "expectedByteCount",
    "actualByteCount",
    "expectedChecksum",
    "actualChecksum",
    "checksumMatches",
    "readbackMatchesCpu",
    "backgroundExact",
    "imageExact",
    "imageMaxDelta",
    "imageParity",
    "nonClearPixelCount",
    "imagePixelCount",
  ];
  for (const key of scalarFields) {
    if (parity[key] !== computed[key]) {
      errors.push(
        `report.readbackParity.${key} must be ${JSON.stringify(computed[key])} for the recorded readback bytes`,
      );
    }
  }
  if (
    computed.checksumMatches !== true ||
    computed.readbackMatchesCpu !== true ||
    computed.backgroundExact !== true ||
    computed.imageExact !== true ||
    computed.imageMaxDelta !== 0 ||
    computed.imageParity !== "exact" ||
    computed.nonClearPixelCount !== EXPECTED_NON_CLEAR_PIXEL_COUNT ||
    computed.imagePixelCount !== EXPECTED_IMAGE_PIXEL_COUNT
  ) {
    errors.push(
      "passed image route requires exact byte equality with the CPU reference, zero max channel delta, exact background/image pixels, and exact image/non-clear counts",
    );
  }
  if (
    parity.expectedChecksum !== EXPECTED_CPU_CHECKSUM ||
    parity.expectedByteCount !== EXPECTED_RGBA_BYTE_COUNT
  ) {
    errors.push(
      "report.readbackParity.expectedChecksum/expectedByteCount must match the dynamically computed CPU reference",
    );
  }
  if (
    !Array.isArray(parity.probes) ||
    parity.probes.length !== computed.probes.length
  ) {
    errors.push(
      `report.readbackParity.probes must contain ${computed.probes.length} probe records`,
    );
    return;
  }
  for (const [index, computedProbe] of computed.probes.entries()) {
    const probe = parity.probes[index];
    if (!isRecord(probe)) {
      errors.push(
        `report.readbackParity.probes[${index}] must be an object`,
      );
      continue;
    }
    for (const key of ["label", "x", "y", "kind"]) {
      if (probe[key] !== computedProbe[key]) {
        errors.push(
          `report.readbackParity.probes[${index}].${key} must be ${JSON.stringify(computedProbe[key])}`,
        );
      }
    }
    for (const key of ["expectedRgba", "actualRgba"]) {
      const expectedRgba = computedProbe[key];
      if (
        !Array.isArray(probe[key]) ||
        probe[key].length !== 4 ||
        probe[key].some((value, channel) => value !== expectedRgba[channel])
      ) {
        errors.push(
          `report.readbackParity.probes[${index}].${key} must be [${expectedRgba.join(", ")}]`,
        );
      }
    }
    if (probe.matches !== computedProbe.matches) {
      errors.push(
        `report.readbackParity.probes[${index}].matches must be ${computedProbe.matches}`,
      );
    }
  }
};

const validateCanvasDetails = (canvas, errors, label, expectedCounters) => {
  if (!isRecord(canvas)) {
    errors.push(`${label} must be an object`);
    return;
  }
  if (canvas.tagName !== "CANVAS") {
    errors.push(`${label}.tagName must be "CANVAS"`);
  }
  if (canvas.domCanvas !== true || canvas.inDom !== true) {
    errors.push(
      `${label}.domCanvas and ${label}.inDom must be true so presentation records a real DOM canvas attached to the document`,
    );
  }
  if (
    canvas.contextType !== "2d" ||
    canvas.contextIsCanvasRenderingContext2D !== true
  ) {
    errors.push(
      `${label} must record a CanvasRenderingContext2D presentation context`,
    );
  }
  if (
    canvas.width !== EXPECTED_SCENE_WIDTH ||
    canvas.height !== EXPECTED_SCENE_HEIGHT
  ) {
    errors.push(
      `${label}.width/height must be ${EXPECTED_SCENE_WIDTH}x${EXPECTED_SCENE_HEIGHT}`,
    );
  }
  for (const [key, expected] of Object.entries(expectedCounters)) {
    if (canvas[key] !== expected) {
      errors.push(`${label}.${key} must be ${expected}`);
    }
  }
};

const validatePresentation = (report, actualBytes, errors) => {
  const presentation = report.presentation;
  if (!isRecord(presentation)) {
    errors.push("passed probe requires report.presentation to be an object");
    return;
  }
  const expected = {
    route: EXPECTED_IMAGE_PRESENTATION_ROUTE,
    presentCalls: 1,
    domCanvas: true,
    canvasId: EXPECTED_IMAGE_CANVAS_ID,
    presentedMatchesDomReadback: true,
    domReadbackByteLength: EXPECTED_RGBA_BYTE_COUNT,
  };
  for (const [key, value] of Object.entries(expected)) {
    if (presentation[key] !== value) {
      errors.push(
        `report.presentation.${key} must be ${JSON.stringify(value)}`,
      );
    }
  }
  if (presentation.fakeCanvas !== false) {
    errors.push(
      "report.presentation.fakeCanvas must be false (real DOM Canvas2D presentation required)",
    );
  }
  if (presentation.presentCalls !== 1) {
    errors.push(
      "report.presentation.presentCalls must be 1 (exactly one GPU-readback presentation)",
    );
  }
  if (presentation.presentedMatchesDomReadback !== true) {
    errors.push(
      "report.presentation.presentedMatchesDomReadback must be true",
    );
  }
  const domBytes = decodeCanonicalBase64(presentation.domReadbackBase64);
  if (!domBytes) {
    errors.push(
      "report.presentation.domReadbackBase64 must be canonical base64",
    );
  } else if (domBytes.length !== EXPECTED_RGBA_BYTE_COUNT) {
    errors.push(
      `report.presentation.domReadbackBase64 must decode to ${EXPECTED_RGBA_BYTE_COUNT} bytes`,
    );
  } else {
    if (presentation.domReadbackChecksum !== fnv1a64(domBytes)) {
      errors.push(
        "report.presentation.domReadbackChecksum must equal the checksum of DOM getImageData bytes",
      );
    }
    if (
      (actualBytes &&
        Buffer.compare(Buffer.from(domBytes), Buffer.from(actualBytes)) !== 0) ||
      Buffer.compare(Buffer.from(domBytes), Buffer.from(REFERENCE_BYTES)) !== 0
    ) {
      errors.push(
        "report.presentation.domReadbackBase64 must be byte-identical to both the mapped WebGPU image readback and the CPU reference",
      );
    }
  }
  validateCanvasDetails(
    presentation.canvas,
    errors,
    "report.presentation.canvas",
    {
      putImageDataCalls: 1,
      getImageDataCalls: 1,
    },
  );
};

const validatePassedImage = (report, errors) => {
  validatePassedRoutes(report, errors);
  const image = report.image;
  if (!isRecord(image)) {
    errors.push("passed probe requires report.image to be an object");
    return;
  }
  if (image.route !== PLATFORM_ROUTE) {
    errors.push(`report.image.route must be "${PLATFORM_ROUTE}"`);
  }
  validateShader(image.shader, errors);
  validateBuffers(image.buffers, errors);
  validateInputTexture(image.inputTexture, errors);
  validateOutputTexture(image.outputTexture, errors);
  validateSampler(image.sampler, errors);
  validateBindGroup(image.bindGroup, errors);
  validateRender(image.render, errors);
  validateCopy(image.copy, errors);
  validateCounters(image.counters, errors);
  validateCleanup(image.cleanup, errors);
  validateReference(report.reference, errors);
  validateImageReadbackEvidence(report.readback, errors);
  validateImagePresentationEvidence(report.presentation, errors);
  const actualBytes = validateReadbackBytes(report, errors);
  validateReadbackParity(report, actualBytes, errors);
  validatePresentation(report, actualBytes, errors);
  if (
    actualBytes &&
    Buffer.compare(Buffer.from(actualBytes), Buffer.from(REFERENCE_BYTES)) !== 0
  ) {
    errors.push(
      "passed image route readback bytes must be byte-identical to the deterministic CPU reference fixture",
    );
  }
  if (
    report.readback &&
    report.image &&
    report.image.counters &&
    report.image.counters.readbackBytesRead !== EXPECTED_RGBA_BYTE_COUNT
  ) {
    errors.push(
      "passed probe must record a full 12288-byte image readback in counters",
    );
  }
};

const unavailableReasonTokens = {
  "navigator.gpu": ["navigator.gpu"],
  requestAdapter: ["requestadapter"],
  requestDevice: ["requestdevice"],
  queue: ["queue"],
  buffer: ["buffer"],
  texture: ["texture"],
  shader: ["shader", "wgsl", "compil"],
  pipeline: ["pipeline"],
  draw: ["draw", "render"],
  copy: ["copy"],
  map: ["map"],
  readback: ["readback", "mapped"],
  checksum: ["checksum", "parity", "cpu reference", "mismatch"],
  present: ["present", "canvas", "putimagedata"],
  fallbackPresent: ["fallback", "canvas", "present"],
  textureUpload: ["texture", "upload", "writetexture"],
  sampler: ["sampler"],
  bindGroup: ["bindgroup", "bind group", "bind-group"],
  imageDraw: ["imagedraw", "image draw", "draw"],
};

const validateUnavailable = (report, errors) => {
  const stage = report.unavailableStage;
  if (!UNAVAILABLE_STAGES.includes(stage)) {
    errors.push(
      `report.unavailableStage must be one of ${UNAVAILABLE_STAGES.join(", ")}`,
    );
    return;
  }
  if (
    !isNonEmptyString(report.unavailableReason) ||
    report.unavailableReason.trim().length < 20
  ) {
    errors.push(
      `unavailable stage "${stage}" must include an exact fail-closed reason`,
    );
    return;
  }
  const reasonLower = report.unavailableReason.toLowerCase();
  if (
    !unavailableReasonTokens[stage].some(token =>
      reasonLower.includes(token),
    )
  ) {
    errors.push(
      `report.unavailableReason for stage "${stage}" must identify that failed stage or operation`,
    );
  }
  validateUnavailableRoutes(report, stage, errors);
  validateLaunchedBrowser(report.browser, errors);
  validatePage(report.page, errors);
  const code = UNAVAILABLE_STAGE_CODES[stage];
  const pageExpected = {
    secureContext: true,
    hasGpu: stage !== "navigator.gpu",
    gpuType: stage === "navigator.gpu" ? "undefined" : "object",
  };
  if (isRecord(report.page)) {
    for (const [key, value] of Object.entries(pageExpected)) {
      if (report.page[key] !== value) {
        errors.push(
          `report.page.${key} must be ${JSON.stringify(value)} for stage "${stage}"`,
        );
      }
    }
  }
  if (stage === "navigator.gpu") {
    if (!Array.isArray(report.attempts) || report.attempts.length !== 0) {
      errors.push(
        'report.attempts must be an empty array for stage "navigator.gpu" (no adapter request ran)',
      );
    }
    if (report.adapter !== null) {
      errors.push(
        'report.adapter must be null for stage "navigator.gpu" (no adapter observed)',
      );
    }
  } else if (stage === "requestAdapter") {
    validateAttempts(report.attempts, errors, { requireAnyAdapter: false });
    if (report.adapter !== null) {
      errors.push(
        'report.adapter must be null for stage "requestAdapter" (no adapter was returned)',
      );
    }
    if (
      Array.isArray(report.attempts) &&
      report.attempts.some(attempt => attempt?.adapterFound === true)
    ) {
      errors.push(
        'report.attempts must not record adapterFound=true for stage "requestAdapter"',
      );
    }
  } else {
    validateAttempts(report.attempts, errors, { requireAnyAdapter: true });
    validateSoftwareAdapter(report.adapter, errors);
  }
  validateDeviceSummary(report.device, errors, {
    present: code >= 4,
    queuePresent: code >= 5,
  });
  validateObservedCounters(report.observedCounters, errors, stage);
  if (stage === "fallbackPresent") {
    const fallback = report.fallbackPresentation;
    if (!isRecord(fallback)) {
      errors.push(
        "stage fallbackPresent requires report.fallbackPresentation to record the failed fallback attempt",
      );
    } else {
      const expected = {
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
      };
      for (const [key, value] of Object.entries(expected)) {
        if (fallback[key] !== value) {
          errors.push(
            `report.fallbackPresentation.${key} must be ${JSON.stringify(value)} for stage fallbackPresent`,
          );
        }
      }
    }
    return;
  }
  const fallback = report.fallbackPresentation;
  if (!isRecord(fallback)) {
    errors.push(
      "unavailable stage requires report.fallbackPresentation to record the documented Canvas2D fallback route",
    );
    return;
  }
  const expected = {
    route: FALLBACK_ROUTE,
    presented: true,
    presentCount: 1,
    fakeCanvas: false,
    presentedMatchesDomReadback: true,
    presentedChecksum: EXPECTED_CPU_CHECKSUM,
    domReadbackChecksum: EXPECTED_CPU_CHECKSUM,
  };
  for (const [key, value] of Object.entries(expected)) {
    if (fallback[key] !== value) {
      errors.push(
        `report.fallbackPresentation.${key} must be ${JSON.stringify(value)}`,
      );
    }
  }
  if (fallback.presented !== true) {
    errors.push(
      "report.fallbackPresentation.presented must be true for fail-closed stages 1..14 and 19..22",
    );
  }
  for (const key of ["presentedBase64", "domReadbackBase64"]) {
    const bytes = decodeCanonicalBase64(fallback[key]);
    if (!bytes) {
      errors.push(`report.fallbackPresentation.${key} must be canonical base64`);
      continue;
    }
    if (bytes.length !== EXPECTED_RGBA_BYTE_COUNT) {
      errors.push(
        `report.fallbackPresentation.${key} must decode to ${EXPECTED_RGBA_BYTE_COUNT} bytes`,
      );
      continue;
    }
    if (Buffer.compare(Buffer.from(bytes), Buffer.from(REFERENCE_BYTES)) !== 0) {
      errors.push(
        `report.fallbackPresentation.${key} must be byte-identical to the deterministic Sun CPU reference image-draw frame`,
      );
    }
  }
  validateCanvasDetails(
    fallback.canvas,
    errors,
    "report.fallbackPresentation.canvas",
    {
      putImageDataCalls: 1,
      getImageDataCalls: 1,
    },
  );
};

const validateSkipped = (report, errors) => {
  validateSkippedBrowser(report.browser, errors);
  for (const field of [
    "page",
    "attempts",
    "adapter",
    "device",
    "routes",
    "image",
    "reference",
    "readback",
    "readbackParity",
    "presentation",
    "fallbackPresentation",
    "observedCounters",
    "unavailableStage",
    "unavailableReason",
  ]) {
    if (field in report) {
      errors.push(
        `skipped probe must not include report.${field} (no browser or GPU evidence was observed)`,
      );
    }
  }
  if (report.skipCode !== "no-system-browser-binary") {
    errors.push('report.skipCode must be "no-system-browser-binary"');
  }
  if (
    !isNonEmptyString(report.skipReason) ||
    report.skipReason.trim().length < 40
  ) {
    errors.push(
      "report.skipReason must state that no system Chrome/Chromium binary was found in PATH",
    );
  } else if (
    !/chrome|chromium/i.test(report.skipReason) ||
    !/path/i.test(report.skipReason)
  ) {
    errors.push(
      "report.skipReason must identify the searched Chrome/Chromium PATH candidates",
    );
  }
};

export function validateWasmWebGpuImageReport(report) {
  const errors = [];
  if (!validateCommon(report, errors)) {
    return { valid: false, status: null, errors };
  }
  validateStatusOnlyAbsent(report, report.status, errors);
  if (report.status === "failed") {
    errors.push(
      "failed WebGPU image probe reports are rejected as evidence and must not pass validation",
    );
  }
  if (report.status === "passed") {
    validateLaunchedBrowser(report.browser, errors);
    validatePage(report.page, errors);
    if (isRecord(report.page)) {
      if (
        report.page.secureContext !== true ||
        report.page.hasGpu !== true ||
        report.page.gpuType !== "object"
      ) {
        errors.push(
          "passed probe requires a secure browser page with navigator.gpu present",
        );
      }
    }
    validateAttempts(report.attempts, errors);
    validateSoftwareAdapter(report.adapter, errors);
    validateDeviceSummary(report.device, errors, {
      present: true,
      queuePresent: true,
    });
    validatePassedImage(report, errors);
  } else if (report.status === "unavailable") {
    validateUnavailable(report, errors);
  } else if (report.status === "skipped") {
    validateSkipped(report, errors);
  }
  return {
    valid: errors.length === 0,
    status: report.status,
    errors,
  };
}

const canonicalRepeatValue = (value, path = "") => {
  if (Array.isArray(value)) {
    return value.map((item, index) =>
      canonicalRepeatValue(item, `${path}[${index}]`),
    );
  }
  if (!isRecord(value)) return value;
  const output = {};
  for (const key of Object.keys(value).sort()) {
    const childPath = path ? `${path}.${key}` : key;
    if (REPEAT_VOLATILE_PATHS.includes(childPath)) continue;
    output[key] = canonicalRepeatValue(value[key], childPath);
  }
  return output;
};

const firstRepeatDifference = (left, right, path = "") => {
  if (Array.isArray(left) && Array.isArray(right)) {
    if (left.length !== right.length) {
      return `${path || "<root>"} length`;
    }
    for (let index = 0; index < left.length; index += 1) {
      const difference = firstRepeatDifference(
        left[index],
        right[index],
        `${path}[${index}]`,
      );
      if (difference) return difference;
    }
    return null;
  }
  if (isRecord(left) && isRecord(right)) {
    const leftKeys = Object.keys(left).sort();
    const rightKeys = Object.keys(right).sort();
    if (leftKeys.join(",") !== rightKeys.join(",")) {
      return `${path || "<root>"} keys`;
    }
    for (const key of leftKeys) {
      const childPath = path ? `${path}.${key}` : key;
      const difference = firstRepeatDifference(
        left[key],
        right[key],
        childPath,
      );
      if (difference) return difference;
    }
    return null;
  }
  if (left !== right) return path || "<root>";
  return null;
};

export function compareRepeatWasmWebGpuImageReports(primary, repeat) {
  const errors = [];
  const primaryValidation = validateWasmWebGpuImageReport(primary);
  const repeatValidation = validateWasmWebGpuImageReport(repeat);
  if (!primaryValidation.valid) {
    for (const error of primaryValidation.errors) {
      errors.push(`primary report: ${error}`);
    }
  }
  if (!repeatValidation.valid) {
    for (const error of repeatValidation.errors) {
      errors.push(`repeat report: ${error}`);
    }
  }
  if (
    primaryValidation.valid &&
    repeatValidation.valid &&
    primary.status !== repeat.status
  ) {
    errors.push(
      `repeat status mismatch: ${primary.status} vs ${repeat.status}`,
    );
  }
  if (errors.length === 0) {
    const left = canonicalRepeatValue(primary);
    const right = canonicalRepeatValue(repeat);
    const difference = firstRepeatDifference(left, right);
    if (difference) {
      errors.push(
        `repeat reports differ in evidence field ${difference} (only ${REPEAT_VOLATILE_PATHS.join(", ")} may vary)`,
      );
    }
  }
  return {
    valid: errors.length === 0,
    status:
      primaryValidation.valid && repeatValidation.valid
        ? primary.status
        : null,
    errors,
  };
}

const usage =
  "Usage: node tools/validate-wasm-webgpu-image-report.mjs [report.json] [--repeat report2.json]";

const runCli = argv => {
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(usage);
    return 0;
  }
  let repeatPath = null;
  const positional = [];
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === "--repeat") {
      const next = argv[index + 1];
      if (!next || next.startsWith("-")) {
        console.error(`${usage}\n--repeat requires a report path`);
        return 1;
      }
      repeatPath = next;
      index += 1;
      continue;
    }
    if (value.startsWith("-")) {
      console.error(`${usage}\nunknown flag: ${value}`);
      return 1;
    }
    positional.push(value);
  }
  if (positional.length > 1) {
    console.error(`${usage}\nonly one primary report path is accepted`);
    return 1;
  }
  const primaryPath = resolve(positional[0] ?? DEFAULT_REPORT_PATH);
  let primary;
  try {
    primary = JSON.parse(readFileSync(primaryPath, "utf8"));
  } catch (error) {
    console.error(
      `wasm-webgpu-image-report: ${primaryPath}: ${error.message}`,
    );
    return 1;
  }
  const validation = validateWasmWebGpuImageReport(primary);
  if (!validation.valid) {
    console.error(
      `wasm-webgpu-image-report: invalid report at ${primaryPath}`,
    );
    for (const error of validation.errors) {
      console.error(`  - ${error}`);
    }
    return 1;
  }
  if (repeatPath) {
    const resolvedRepeatPath = resolve(repeatPath);
    let repeat;
    try {
      repeat = JSON.parse(readFileSync(resolvedRepeatPath, "utf8"));
    } catch (error) {
      console.error(
        `wasm-webgpu-image-report: ${resolvedRepeatPath}: ${error.message}`,
      );
      return 1;
    }
    const comparison = compareRepeatWasmWebGpuImageReports(primary, repeat);
    if (!comparison.valid) {
      console.error(
        `wasm-webgpu-image-report: repeat comparison failed for ${primaryPath} vs ${resolvedRepeatPath}`,
      );
      for (const error of comparison.errors) {
        console.error(`  - ${error}`);
      }
      return 1;
    }
    console.log(
      `wasm-webgpu-image-report: ${validation.status} (valid); repeat ${resolvedRepeatPath} matches evidence fields except ${REPEAT_VOLATILE_PATHS.join(", ")}`,
    );
    return 0;
  }
  console.log(`wasm-webgpu-image-report: ${validation.status} (valid)`);
  return 0;
};

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : undefined;
const modulePath = fileURLToPath(import.meta.url);

if (invokedPath === modulePath) {
  process.exitCode = runCli(process.argv.slice(2));
}
