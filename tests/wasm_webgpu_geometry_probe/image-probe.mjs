import {
  awaitSunWebGpuImageReadback,
  createSunWebGpuImageRuntime,
} from "../../moui_sun_renderer/web/webgpu/image-runtime.js";

import {
  IMAGE_ROW_BYTES,
  IMAGE_RGBA_BYTE_COUNT,
  IMAGE_SCENE,
  IMAGE_SCENE_HEIGHT,
  IMAGE_SCENE_WIDTH,
  IMAGE_TEXTURE_BYTE_COUNT,
  IMAGE_TEXTURE_HEIGHT,
  IMAGE_TEXTURE_WIDTH,
} from "./image-fixture.mjs";

import {
  bytesToBase64,
  fnv1a64Bytes,
  pixelAt,
  toDecimalU64,
  toLittleEndianBytes,
  toLittleEndianWords,
} from "./contract.mjs";

const CANVAS_ID = "sun-wasm-webgpu-image";
const RESULT_KEY = "__MOUI_SUN_WEBGPU_IMAGE_PROBE__";
const IMAGE_EVIDENCE_BOUNDARY =
  "webgpu-swiftshader-software-adapter-sun-geometry-image-draw-not-hardware-gpu-not-physical-browser-L3-not-full-renderer-not-timing";
const IMAGE_PROBES = Object.freeze([
  Object.freeze({ label: "background-top-left", x: 0, y: 0, kind: "background" }),
  Object.freeze({
    label: "background-left-of-image",
    x: 15,
    y: 12,
    kind: "background",
  }),
  Object.freeze({
    label: "background-below-image",
    x: 24,
    y: 28,
    kind: "background",
  }),
  Object.freeze({ label: "image-top-left", x: 16, y: 12, kind: "image-draw" }),
  Object.freeze({
    label: "image-top-right-edge",
    x: 31,
    y: 12,
    kind: "image-draw",
  }),
  Object.freeze({
    label: "image-bottom-left-edge",
    x: 16,
    y: 27,
    kind: "image-draw",
  }),
  Object.freeze({
    label: "image-bottom-right",
    x: 31,
    y: 27,
    kind: "image-draw",
  }),
  Object.freeze({ label: "image-center", x: 23, y: 19, kind: "image-draw" }),
  Object.freeze({ label: "image-interior", x: 24, y: 21, kind: "image-draw" }),
]);

const isRecord = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const fetchBytes = async path => {
  const response = await fetch(path, { cache: "no-store" });
  if (!response.ok) throw new Error(`${path} returned HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
};

const fetchText = async path => {
  const response = await fetch(path, { cache: "no-store" });
  if (!response.ok) throw new Error(`${path} returned HTTP ${response.status}`);
  return response.text();
};

const fetchJson = async path => {
  const response = await fetch(path, { cache: "no-store" });
  if (!response.ok) throw new Error(`${path} returned HTTP ${response.status}`);
  return response.json();
};

const countReferenceFacts = bytes => {
  const background = IMAGE_SCENE.background;
  let nonClearPixelCount = 0;
  let imagePixelCount = 0;
  for (let index = 0; index < IMAGE_SCENE_WIDTH * IMAGE_SCENE_HEIGHT; index += 1) {
    const offset = index * 4;
    if (
      bytes[offset] !== background[0] ||
      bytes[offset + 1] !== background[1] ||
      bytes[offset + 2] !== background[2] ||
      bytes[offset + 3] !== background[3]
    ) {
      nonClearPixelCount += 1;
    }
    const x = index % IMAGE_SCENE_WIDTH;
    const y = Math.floor(index / IMAGE_SCENE_WIDTH);
    if (
      x >= IMAGE_SCENE.rect.x &&
      x < IMAGE_SCENE.rect.x + IMAGE_SCENE.rect.width &&
      y >= IMAGE_SCENE.rect.y &&
      y < IMAGE_SCENE.rect.y + IMAGE_SCENE.rect.height
    ) {
      imagePixelCount += 1;
    }
  }
  return { nonClearPixelCount, imagePixelCount };
};

const referenceProbes = bytes =>
  IMAGE_PROBES.map(probe => ({
    label: probe.label,
    x: probe.x,
    y: probe.y,
    kind: probe.kind,
    rgba: pixelAt(bytes, probe.x, probe.y),
  }));

const readProbeScalars = exports => ({
  routeCode: Number(exports.sun_webgpu_image_probe_route_code()),
  failureStage: Number(exports.sun_webgpu_image_probe_failure_stage()),
  sceneReason: Number(exports.sun_webgpu_image_probe_scene_reason()),
  vertexCount: Number(exports.sun_webgpu_image_probe_vertex_count()),
  indexCount: Number(exports.sun_webgpu_image_probe_index_count()),
  drawCount: Number(exports.sun_webgpu_image_probe_draw_count()),
  vertexStrideBytes: Number(exports.sun_webgpu_image_probe_vertex_stride_bytes()),
  indexFormatU32: Number(exports.sun_webgpu_image_probe_index_format_u32()),
  textureWidth: Number(exports.sun_webgpu_image_probe_texture_width()),
  textureHeight: Number(exports.sun_webgpu_image_probe_texture_height()),
  textureByteCount: Number(exports.sun_webgpu_image_probe_texture_byte_count()),
  textureUploadByteCount: Number(
    exports.sun_webgpu_image_probe_texture_upload_byte_count(),
  ),
  textureUploadBytesPerRow: Number(
    exports.sun_webgpu_image_probe_texture_upload_bytes_per_row(),
  ),
  textureUploadRows: Number(
    exports.sun_webgpu_image_probe_texture_upload_rows(),
  ),
  textureWordCount: Number(exports.sun_webgpu_image_probe_texture_word_count()),
  canvasPresentCount: Number(
    exports.sun_webgpu_image_probe_canvas_present_count(),
  ),
  cleanupCalled: Number(exports.sun_webgpu_image_probe_cleanup_called()),
  readbackWordCount: Number(
    exports.sun_webgpu_image_probe_readback_word_count(),
  ),
  readbackByteCount: Number(exports.sun_webgpu_image_probe_readback_byte_count()),
  hasParity: Number(exports.sun_webgpu_image_probe_has_parity()),
  checksumMatches: Number(exports.sun_webgpu_image_probe_checksum_matches()),
  readbackMatchesCpu: Number(
    exports.sun_webgpu_image_probe_readback_matches_cpu(),
  ),
  backgroundExact: Number(exports.sun_webgpu_image_probe_background_exact()),
  imageExact: Number(exports.sun_webgpu_image_probe_image_exact()),
  imageMaxDelta: Number(exports.sun_webgpu_image_probe_image_max_delta()),
  nonClearPixelCount: Number(
    exports.sun_webgpu_image_probe_non_clear_pixel_count(),
  ),
  imagePixelCount: Number(exports.sun_webgpu_image_probe_image_pixel_count()),
  probeCount: Number(exports.sun_webgpu_image_probe_probe_count()),
  probesExact: Number(exports.sun_webgpu_image_probe_probes_exact()),
  expectedByteCount: Number(exports.sun_webgpu_image_probe_expected_byte_count()),
  actualByteCount: Number(exports.sun_webgpu_image_probe_actual_byte_count()),
  expectedChecksum: toDecimalU64(
    exports.sun_webgpu_image_probe_expected_checksum_high(),
    exports.sun_webgpu_image_probe_expected_checksum_low(),
  ),
  actualChecksum: toDecimalU64(
    exports.sun_webgpu_image_probe_actual_checksum_high(),
    exports.sun_webgpu_image_probe_actual_checksum_low(),
  ),
  referenceNonClearPixelCount: Number(
    exports.sun_webgpu_image_probe_reference_non_clear_pixel_count(),
  ),
  referenceImagePixelCount: Number(
    exports.sun_webgpu_image_probe_reference_image_pixel_count(),
  ),
  referenceTextureWidth: Number(
    exports.sun_webgpu_image_probe_reference_texture_width(),
  ),
  referenceTextureHeight: Number(
    exports.sun_webgpu_image_probe_reference_texture_height(),
  ),
  referenceTextureByteCount: Number(
    exports.sun_webgpu_image_probe_reference_texture_byte_count(),
  ),
  referenceChecksum: toDecimalU64(
    exports.sun_webgpu_image_probe_reference_checksum_high(),
    exports.sun_webgpu_image_probe_reference_checksum_low(),
  ),
});

const collectReference = exports => {
  const ready = Number(exports.sun_webgpu_image_probe_prepare_cpu_reference());
  if (ready !== 1) {
    throw new Error("MoonBit CPU reference fixture preparation reported failure");
  }
  const wordCount = Number(exports.sun_webgpu_image_probe_reference_word_count());
  if (wordCount != IMAGE_RGBA_BYTE_COUNT / 4) {
    throw new Error(
      `MoonBit CPU reference must contain ${IMAGE_RGBA_BYTE_COUNT} RGBA bytes, got ${wordCount * 4}`,
    );
  }
  const words = [];
  for (let index = 0; index < wordCount; index += 1) {
    words.push(exports.sun_webgpu_image_probe_reference_word(index) >>> 0);
  }
  const bytes = toLittleEndianBytes(words);
  const counts = countReferenceFacts(bytes);
  return {
    width: IMAGE_SCENE_WIDTH,
    height: IMAGE_SCENE_HEIGHT,
    pixelCount: IMAGE_SCENE_WIDTH * IMAGE_SCENE_HEIGHT,
    rgbaByteCount: IMAGE_RGBA_BYTE_COUNT,
    rowBytes: IMAGE_ROW_BYTES,
    checksum: fnv1a64Bytes(bytes),
    nonClearPixelCount: counts.nonClearPixelCount,
    imagePixelCount: counts.imagePixelCount,
    textureWidth: IMAGE_TEXTURE_WIDTH,
    textureHeight: IMAGE_TEXTURE_HEIGHT,
    textureByteCount: IMAGE_TEXTURE_BYTE_COUNT,
    probes: referenceProbes(bytes),
    bytesBase64: bytesToBase64(bytes),
  };
};

const patchCanvasCounters = config => {
  const counter = { putImageDataCalls: 0, getImageDataCalls: 0 };
  const prototype = CanvasRenderingContext2D.prototype;
  const originalPutImageData = prototype.putImageData;
  const originalGetImageData = prototype.getImageData;
  Object.defineProperty(prototype, "putImageData", {
    configurable: true,
    writable: true,
    value: function (...args) {
      const result = originalPutImageData.apply(this, args);
      if (this.canvas?.id === config.canvasId) counter.putImageDataCalls += 1;
      return result;
    },
  });
  Object.defineProperty(prototype, "getImageData", {
    configurable: true,
    writable: true,
    value: function (...args) {
      const result = originalGetImageData.apply(this, args);
      if (this.canvas?.id === config.canvasId) counter.getImageDataCalls += 1;
      return result;
    },
  });
  return {
    counter,
    restore() {
      Object.defineProperty(prototype, "putImageData", {
        configurable: true,
        writable: true,
        value: originalPutImageData,
      });
      Object.defineProperty(prototype, "getImageData", {
        configurable: true,
        writable: true,
        value: originalGetImageData,
      });
    },
  };
};

const validateConfig = config => {
  if (!isRecord(config)) {
    throw new Error("image probe config must be an object");
  }
  if (
    config.width !== IMAGE_SCENE_WIDTH ||
    config.height !== IMAGE_SCENE_HEIGHT ||
    config.canvasId !== CANVAS_ID ||
    config.evidenceBoundary !== IMAGE_EVIDENCE_BOUNDARY ||
    typeof config.shaderPath !== "string" ||
    config.shaderPath.length === 0
  ) {
    throw new Error("image probe config does not match the bounded scene contract");
  }
};

const unavailableReasonFor = (stageName, platform, scalars) => {
  if (stageName === "fallbackPresent") {
    const detail = platform.failureReason
      ? `; previous GPU platform failure: ${platform.failureReason}`
      : "";
    return `fallback Canvas2D presentation failed at fallbackPresent, so the bounded image scene was not presented by either WebGPU or Canvas2D fallback${detail}`;
  }
  if (platform.failureReason) return platform.failureReason;
  if (stageName === "checksum") {
    return `rendered image readback mismatch against the CPU reference (imageExact=${scalars.imageExact}, imageMaxDelta=${scalars.imageMaxDelta}), so WebGPU presentation was rejected and Canvas2D fallback was used`;
  }
  return `${stageName} failed while executing the bounded Sun WebGPU image-draw route`;
};

const bytesEqual = (left, right) => {
  if (!left || !right || left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
};

const runBrowserImageProbe = async () => {
  const config = await fetchJson("/__image/config.json");
  validateConfig(config);
  const rawGpu = navigator.gpu;
  const page = {
    secureContext: window.isSecureContext === true,
    hasGpu:
      rawGpu !== null &&
      typeof rawGpu === "object" &&
      typeof rawGpu.requestAdapter === "function",
    gpuType: rawGpu === null || rawGpu === undefined ? "undefined" : typeof rawGpu,
  };
  const userAgent = navigator.userAgent;
  const canvas = document.getElementById(config.canvasId);
  if (
    !(canvas instanceof HTMLCanvasElement) ||
    !canvas.isConnected ||
    canvas.parentElement !== document.body
  ) {
    throw new Error(`#${config.canvasId} is not a real DOM canvas attached to document.body`);
  }
  canvas.width = config.width;
  canvas.height = config.height;
  const context = canvas.getContext("2d");
  if (!(context instanceof CanvasRenderingContext2D)) {
    throw new Error("image probe canvas does not expose CanvasRenderingContext2D");
  }
  delete canvas.lastFrame;
  delete canvas.frameCount;

  const wasmBytes = await fetchBytes("/__image/wasm.wasm");
  const shaderSource = await fetchText(config.shaderPath);
  const module = await WebAssembly.compile(wasmBytes);
  const patched = patchCanvasCounters(config);
  let presentedBytes = null;
  let domReadbackBytes = null;
  let runtime = null;
  let reference = null;
  let scalars = null;
  let readbackBytes = null;
  let platformSnapshot = null;
  let startRoute = null;
  let finishRoute = null;
  try {
    runtime = await createSunWebGpuImageRuntime({
      gpu: rawGpu,
      canvas,
      canvasId: config.canvasId,
      shaderSource,
    });
    const instance = new WebAssembly.Instance(module, {
      sun_web: runtime.sun_web,
      sun_webgpu: runtime.sun_webgpu,
    });
    const exports = instance.exports;
    reference = collectReference(exports);
    startRoute = Number(exports.sun_webgpu_image_probe_start_variant(0));
    if (startRoute === 0) {
      const awaited = await awaitSunWebGpuImageReadback(runtime.platform);
      if (awaited.ok) {
        exports.sun_webgpu_image_probe_readback_begin(0);
        const words = toLittleEndianWords(awaited.bytes);
        for (let index = 0; index < words.length; index += 1) {
          exports.sun_webgpu_image_probe_readback_word(index * 4, words[index] | 0);
        }
        readbackBytes = Uint8Array.from(awaited.bytes);
      } else {
        exports.sun_webgpu_image_probe_readback_begin(awaited.stageCode);
      }
    }
    finishRoute = Number(exports.sun_webgpu_image_probe_finish());
    scalars = readProbeScalars(exports);
    if (finishRoute !== scalars.routeCode) {
      throw new Error(
        `finish route ${finishRoute} does not match MoonBit session route ${scalars.routeCode}`,
      );
    }
    if (canvas.lastFrame) {
      presentedBytes = Uint8Array.from(canvas.lastFrame);
      const image = context.getImageData(0, 0, config.width, config.height);
      domReadbackBytes = Uint8Array.from(image.data);
    }
    const platform = runtime.platform;
    platformSnapshot = {
      statusCode: platform.statusCode,
      stageName: platform.stageName(),
      failureReason: platform.failureReason,
      counters: { ...platform.counters },
      acquisitionEvidence: platform.acquisitionEvidence,
      evidence: platform.evidence,
      warnings: [...platform.warnings],
    };
  } finally {
    patched.restore();
  }

  const platform = runtime.platform;
  const routeCode = scalars.routeCode;
  const failureStageName =
    scalars.failureStage === 0
      ? null
      : platform.stageName(scalars.failureStage);
  const mappedBytes = platform.mappedBytes;
  if (readbackBytes && mappedBytes && mappedBytes.length !== readbackBytes.length) {
    throw new Error("MoonBit readback bridge and mapped GPU buffer byte lengths differ");
  }
  if (
    readbackBytes &&
    mappedBytes &&
    !bytesEqual(readbackBytes, mappedBytes)
  ) {
    throw new Error("MoonBit readback bridge bytes differ from mapped GPU buffer bytes");
  }
  const dom = {
    tagName: canvas.tagName,
    domCanvas: canvas instanceof HTMLCanvasElement && canvas.isConnected,
    inDom: canvas.isConnected,
    contextType: context.canvas === canvas ? "2d" : null,
    contextIsCanvasRenderingContext2D:
      context instanceof CanvasRenderingContext2D,
    width: canvas.width,
    height: canvas.height,
    putImageDataCalls: patched.counter.putImageDataCalls,
    getImageDataCalls: patched.counter.getImageDataCalls,
    frameCount: canvas.frameCount ?? 0,
    presentedByteLength: presentedBytes?.length ?? null,
    domReadbackByteLength: domReadbackBytes?.length ?? null,
    presentedBase64: presentedBytes ? bytesToBase64(presentedBytes) : null,
    domReadbackBase64: domReadbackBytes ? bytesToBase64(domReadbackBytes) : null,
  };
  const unavailable =
    (routeCode === 2 &&
      ([...Array(14).keys()].map(index => index + 1).includes(scalars.failureStage) ||
        (scalars.failureStage >= 19 && scalars.failureStage <= 22))) ||
    (routeCode === 3 && scalars.failureStage === 15);
  const result = {
    ok: true,
    config,
    page,
    userAgent,
    startRoute,
    finishRoute,
    routeCode,
    failureStage: scalars.failureStage,
    failureStageName,
    sceneReason: scalars.sceneReason,
    probe: scalars,
    reference,
    readback: mappedBytes
      ? {
          byteCount: mappedBytes.length,
          bytesBase64: bytesToBase64(mappedBytes),
          checksum: fnv1a64Bytes(mappedBytes),
        }
      : null,
    platform: {
      ...platformSnapshot,
      acquisitionEvidence: platform.acquisitionEvidence,
      mappedBytesBase64: mappedBytes ? bytesToBase64(mappedBytes) : null,
    },
    dom,
  };
  if (unavailable) {
    result.unavailableStage = failureStageName;
    result.unavailableReason = unavailableReasonFor(
      failureStageName,
      platform,
      scalars,
    );
  }
  return result;
};

const status = document.getElementById("status");
try {
  const result = await runBrowserImageProbe();
  window[RESULT_KEY] = result;
  status.textContent = result.unavailableStage
    ? `UNAVAILABLE: ${result.unavailableStage}`
    : "PASS: bounded Sun WebGPU image texture draw/copy/readback/presentation completed";
} catch (error) {
  const message = String(error?.stack ?? error);
  window[RESULT_KEY] = { ok: false, error: message };
  status.textContent = `FAIL: ${message}`;
}
