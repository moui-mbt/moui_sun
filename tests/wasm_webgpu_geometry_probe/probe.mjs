import {
  awaitSunWebGpuGeometryReadback,
  createSunWebGpuRuntime,
} from "../../moui_sun_renderer/web/webgpu/runtime.js";

import {
  EVIDENCE_BOUNDARY,
  PROBES,
  PROBE_KIND_LABELS,
  RGBA_BYTE_COUNT,
  RESULT_KEY,
  SCENE_HEIGHT,
  SCENE_WIDTH,
  bytesToBase64,
  fnv1a64Bytes,
  pixelAt,
  toDecimalU64,
  toLittleEndianBytes,
  toLittleEndianWords,
} from "./contract.mjs";

const CANVAS_ID = "sun-wasm-webgpu-geometry";

const isRecord = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const fetchBytes = async path => {
  const response = await fetch(path, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`${path} returned HTTP ${response.status}`);
  }
  return new Uint8Array(await response.arrayBuffer());
};

const fetchText = async path => {
  const response = await fetch(path, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`${path} returned HTTP ${response.status}`);
  }
  return response.text();
};

const fetchJson = async path => {
  const response = await fetch(path, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`${path} returned HTTP ${response.status}`);
  }
  return response.json();
};

const referenceProbes = bytes =>
  PROBES.map(probe => ({
    label: probe.label,
    x: probe.x,
    y: probe.y,
    kind: PROBE_KIND_LABELS[probe.kind],
    rgba: pixelAt(bytes, probe.x, probe.y),
  }));

const nonClearPixelCount = bytes => {
  const background = [248, 250, 252, 255];
  let count = 0;
  for (let index = 0; index < SCENE_WIDTH * SCENE_HEIGHT; index += 1) {
    const offset = index * 4;
    if (
      bytes[offset] !== background[0] ||
      bytes[offset + 1] !== background[1] ||
      bytes[offset + 2] !== background[2] ||
      bytes[offset + 3] !== background[3]
    ) {
      count += 1;
    }
  }
  return count;
};

const readProbeScalars = exports => ({
  routeCode: Number(exports.sun_webgpu_probe_route_code()),
  failureStage: Number(exports.sun_webgpu_probe_failure_stage()),
  sceneReason: Number(exports.sun_webgpu_probe_scene_reason()),
  vertexCount: Number(exports.sun_webgpu_probe_vertex_count()),
  indexCount: Number(exports.sun_webgpu_probe_index_count()),
  drawCount: Number(exports.sun_webgpu_probe_draw_count()),
  vertexStrideBytes: Number(exports.sun_webgpu_probe_vertex_stride_bytes()),
  indexFormatU32: Number(exports.sun_webgpu_probe_index_format_u32()),
  canvasPresentCount: Number(exports.sun_webgpu_probe_canvas_present_count()),
  cleanupCalled: Number(exports.sun_webgpu_probe_cleanup_called()),
  readbackWordCount: Number(exports.sun_webgpu_probe_readback_word_count()),
  readbackByteCount: Number(exports.sun_webgpu_probe_readback_byte_count()),
  hasParity: Number(exports.sun_webgpu_probe_has_parity()),
  checksumMatches: Number(exports.sun_webgpu_probe_checksum_matches()),
  readbackMatchesCpu: Number(exports.sun_webgpu_probe_readback_matches_cpu()),
  backgroundExact: Number(exports.sun_webgpu_probe_background_exact()),
  opaqueRectExact: Number(exports.sun_webgpu_probe_opaque_rect_exact()),
  gradientExact: Number(exports.sun_webgpu_probe_gradient_exact()),
  gradientMaxDelta: Number(exports.sun_webgpu_probe_gradient_max_delta()),
  nonClearPixelCount: Number(exports.sun_webgpu_probe_non_clear_pixel_count()),
  opaquePixelCount: Number(exports.sun_webgpu_probe_opaque_pixel_count()),
  gradientPixelCount: Number(exports.sun_webgpu_probe_gradient_pixel_count()),
  expectedByteCount: Number(exports.sun_webgpu_probe_expected_byte_count()),
  actualByteCount: Number(exports.sun_webgpu_probe_actual_byte_count()),
  expectedChecksum: toDecimalU64(
    exports.sun_webgpu_probe_expected_checksum_high(),
    exports.sun_webgpu_probe_expected_checksum_low(),
  ),
  actualChecksum: toDecimalU64(
    exports.sun_webgpu_probe_actual_checksum_high(),
    exports.sun_webgpu_probe_actual_checksum_low(),
  ),
  referenceNonClearPixelCount: Number(
    exports.sun_webgpu_probe_reference_non_clear_pixel_count(),
  ),
  referenceChecksum: toDecimalU64(
    exports.sun_webgpu_probe_reference_checksum_high(),
    exports.sun_webgpu_probe_reference_checksum_low(),
  ),
});

const collectWasmReference = exports => {
  const ready = Number(exports.sun_webgpu_probe_prepare_cpu_reference());
  if (ready !== 1) {
    throw new Error("MoonBit CPU reference fixture preparation reported failure");
  }
  const wordCount = Number(exports.sun_webgpu_probe_reference_word_count());
  if (wordCount <= 0) {
    throw new Error("MoonBit CPU reference fixture exposed no RGBA words");
  }
  const words = [];
  for (let index = 0; index < wordCount; index += 1) {
    words.push(exports.sun_webgpu_probe_reference_word(index) >>> 0);
  }
  const bytes = toLittleEndianBytes(words);
  if (bytes.length !== RGBA_BYTE_COUNT) {
    throw new Error(
      `MoonBit CPU reference must contain ${RGBA_BYTE_COUNT} RGBA bytes, got ${bytes.length}`,
    );
  }
  const checksum = fnv1a64Bytes(bytes);
  return {
    wordCount,
    byteCount: bytes.length,
    checksum,
    nonClearPixelCount: nonClearPixelCount(bytes),
    probes: referenceProbes(bytes),
    bytesBase64: bytesToBase64(bytes),
  };
};

const patchCanvasCounters = config => {
  const counter = {
    putImageDataCalls: 0,
    getImageDataCalls: 0,
  };
  const prototype = CanvasRenderingContext2D.prototype;
  const originalPutImageData = prototype.putImageData;
  const originalGetImageData = prototype.getImageData;
  Object.defineProperty(prototype, "putImageData", {
    configurable: true,
    writable: true,
    value: function (...args) {
      const result = originalPutImageData.apply(this, args);
      if (this.canvas?.id === config.canvasId) {
        counter.putImageDataCalls += 1;
      }
      return result;
    },
  });
  Object.defineProperty(prototype, "getImageData", {
    configurable: true,
    writable: true,
    value: function (...args) {
      const result = originalGetImageData.apply(this, args);
      if (this.canvas?.id === config.canvasId) {
        counter.getImageDataCalls += 1;
      }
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

const stageNameFor = (platform, code) => platform.stageName(code);

const unavailableReasonFor = (stageName, platform, scalars) => {
  if (stageName === "fallbackPresent") {
    const detail = platform.failureReason
      ? `; previous GPU platform failure: ${platform.failureReason}`
      : "";
    return `fallback Canvas2D presentation failed at fallbackPresent, so the bounded scene was not presented by either WebGPU or Canvas2D fallback${detail}`;
  }
  if (platform.failureReason) return platform.failureReason;
  if (stageName === "checksum") {
    return `rendered geometry readback checksum mismatch against the CPU reference (opaque_rect_exact=${scalars.opaqueRectExact}, gradient_max_delta=${scalars.gradientMaxDelta}), so WebGPU presentation was rejected and Canvas2D fallback was used`;
  }
  return `${stageName} failed while executing the bounded Sun WebGPU geometry route`;
};

const validateConfig = config => {
  if (!isRecord(config)) {
    throw new Error("geometry probe config must be an object");
  }
  if (
    config.width !== SCENE_WIDTH ||
    config.height !== SCENE_HEIGHT ||
    config.canvasId !== CANVAS_ID ||
    config.evidenceBoundary !== EVIDENCE_BOUNDARY ||
    typeof config.shaderPath !== "string" ||
    config.shaderPath.length === 0
  ) {
    throw new Error("geometry probe config does not match the bounded scene contract");
  }
};

const runBrowserGeometryProbe = async () => {
  const config = await fetchJson("/__geometry/config.json");
  validateConfig(config);
  const rawGpu = navigator.gpu;
  const page = {
    secureContext: window.isSecureContext === true,
    hasGpu:
      rawGpu !== null &&
      typeof rawGpu === "object" &&
      typeof rawGpu.requestAdapter === "function",
    gpuType:
      rawGpu === null || rawGpu === undefined ? "undefined" : typeof rawGpu,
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
    throw new Error("geometry probe canvas does not expose CanvasRenderingContext2D");
  }
  delete canvas.lastFrame;
  delete canvas.frameCount;

  const wasmBytes = await fetchBytes("/__geometry/wasm.wasm");
  const shaderSource = await fetchText(config.shaderPath);
  const module = await WebAssembly.compile(wasmBytes);
  const patched = patchCanvasCounters(config);
  let presentedBytes = null;
  let domReadbackBytes = null;
  let runtime = null;
  let startRoute = null;
  let finishRoute = null;
  let scalars = null;
  let reference = null;
  let readbackBytes = null;
  let platformSnapshot = null;
  try {
    runtime = await createSunWebGpuRuntime({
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
    reference = collectWasmReference(exports);
    startRoute = Number(exports.sun_webgpu_probe_start_variant(0));
    if (startRoute === 0) {
      const awaited = await awaitSunWebGpuGeometryReadback(runtime.platform);
      if (awaited.ok) {
        exports.sun_webgpu_probe_readback_begin(0);
        const words = toLittleEndianWords(awaited.bytes);
        for (let index = 0; index < words.length; index += 1) {
          exports.sun_webgpu_probe_readback_word(index * 4, words[index] | 0);
        }
        readbackBytes = Uint8Array.from(awaited.bytes);
      } else {
        exports.sun_webgpu_probe_readback_begin(awaited.stageCode);
      }
    }
    finishRoute = Number(exports.sun_webgpu_probe_finish());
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
      : stageNameFor(platform, scalars.failureStage);
  const mappedBytes = platform.mappedBytes;
  if (readbackBytes && mappedBytes && mappedBytes.length !== readbackBytes.length) {
    throw new Error("MoonBit readback bridge and mapped GPU buffer byte lengths differ");
  }
  if (
    readbackBytes &&
    mappedBytes &&
    BufferLikeCompare(readbackBytes, mappedBytes)
  ) {
    throw new Error("MoonBit readback bridge bytes differ from mapped GPU buffer bytes");
  }
  const domCanvas =
    canvas instanceof HTMLCanvasElement && canvas.isConnected;
  const dom = {
    tagName: canvas.tagName,
    domCanvas,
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
    (routeCode === 2 && scalars.failureStage >= 1 && scalars.failureStage <= 14) ||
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

const BufferLikeCompare = (left, right) => {
  if (left.length !== right.length) return true;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return true;
  }
  return false;
};

const status = document.getElementById("status");
try {
  const result = await runBrowserGeometryProbe();
  window[RESULT_KEY] = result;
  status.textContent = result.unavailableStage
    ? `UNAVAILABLE: ${result.unavailableStage}`
    : "PASS: bounded Sun WebGPU geometry draw/copy/readback/presentation completed";
} catch (error) {
  const message = String(error?.stack ?? error);
  window[RESULT_KEY] = { ok: false, error: message };
  status.textContent = `FAIL: ${message}`;
}
