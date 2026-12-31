import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";

import {
  awaitSunWebGpuGeometryReadback,
  createSunWebGpuRuntime,
} from "../../moui_sun_renderer/web/webgpu/runtime.js";
import {
  createFakeDomCanvas,
  createFakeFallbackRuntime,
  createFakeWebGpu,
} from "./fake-webgpu.mjs";
import {
  buildCpuReferenceFixture,
  buildExpectedGeometryEncoding,
} from "./geometry-fixture.mjs";
import {
  fnv1a64Bytes,
  toDecimalU64,
  toLittleEndianBytes,
  toLittleEndianWords,
} from "./contract.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");

export const GEOMETRY_WASM_PATH = join(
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

export const GEOMETRY_SHADER_PATH = join(
  root,
  "moui_sun_renderer",
  "web",
  "webgpu",
  "geometry.wgsl",
);

export const readGeometryShaderSource = () =>
  readFileSync(GEOMETRY_SHADER_PATH, "utf8");

let compiledModulePromise = null;

export const loadGeometryProbeModule = async () => {
  if (!compiledModulePromise) {
    if (!existsSync(GEOMETRY_WASM_PATH)) {
      const result = spawnSync(
        "moon",
        ["build", "tests/wasm_webgpu_geometry_probe", "--target", "wasm-gc"],
        { cwd: root, encoding: "utf8", timeout: 120000 },
      );
      if (result.error) {
        throw new Error(
          `moon build could not launch: ${result.error.message}`,
        );
      }
      if (result.status !== 0) {
        throw new Error(
          `moon build failed with status ${result.status}: ${String(result.stderr ?? "").slice(0, 2000)}`,
        );
      }
    }
    if (!existsSync(GEOMETRY_WASM_PATH)) {
      throw new Error(
        `wasm-gc geometry probe artifact is missing at ${GEOMETRY_WASM_PATH}`,
      );
    }
    const bytes = readFileSync(GEOMETRY_WASM_PATH);
    if (
      bytes.length <= 8 ||
      bytes[0] !== 0x00 ||
      bytes[1] !== 0x61 ||
      bytes[2] !== 0x73 ||
      bytes[3] !== 0x6d
    ) {
      throw new Error("geometry probe wasm artifact lacks the wasm binary header");
    }
    compiledModulePromise = WebAssembly.compile(bytes);
  }
  return compiledModulePromise;
};

class FakeImageData {
  constructor(data, width, height) {
    this.data = data;
    this.width = width;
    this.height = height;
  }
}

export const withFakeDomGlobals = async callback => {
  const hadDocument = Object.prototype.hasOwnProperty.call(
    globalThis,
    "document",
  );
  const hadImageData = Object.prototype.hasOwnProperty.call(
    globalThis,
    "ImageData",
  );
  const previousDocument = globalThis.document;
  const previousImageData = globalThis.ImageData;
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    writable: true,
    value: { body: { appendChild() {} } },
  });
  Object.defineProperty(globalThis, "ImageData", {
    configurable: true,
    writable: true,
    value: FakeImageData,
  });
  try {
    return await callback();
  } finally {
    if (hadDocument) {
      globalThis.document = previousDocument;
    } else {
      delete globalThis.document;
    }
    if (hadImageData) {
      globalThis.ImageData = previousImageData;
    } else {
      delete globalThis.ImageData;
    }
  }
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
  const wordCount = Number(exports.sun_webgpu_probe_reference_word_count());
  const words = [];
  for (let index = 0; index < wordCount; index += 1) {
    words.push(exports.sun_webgpu_probe_reference_word(index) >>> 0);
  }
  const bytes = toLittleEndianBytes(words);
  return {
    ready: ready === 1,
    wordCount,
    bytes,
    checksum: fnv1a64Bytes(bytes),
  };
};

const cloneLastFrame = canvas =>
  canvas?.lastFrame ? Uint8Array.from(canvas.lastFrame) : null;

export const runWasmGeometryProbe = async (options = {}) => {
  const {
    variant = 0,
    failures = {},
    readbackBytes = null,
    omitGpu = false,
    fallbackFailures = null,
    fallbackCanvas = null,
    shaderSource = readGeometryShaderSource(),
  } = options;
  const fake = createFakeWebGpu({
    failures,
    ...(readbackBytes ? { readbackBytes } : {}),
  });
  const effectiveFallbackCanvas =
    fallbackCanvas ??
    (fallbackFailures
      ? createFakeDomCanvas(fallbackFailures)
      : createFakeDomCanvas());
  const fallbackRuntime = createFakeFallbackRuntime({
    fallbackCanvas: effectiveFallbackCanvas,
  });
  const module = await loadGeometryProbeModule();

  return withFakeDomGlobals(async () => {
    const runtime = await createSunWebGpuRuntime({
      gpu: omitGpu ? undefined : fake.gpu,
      canvas: fake.canvas,
      shaderSource,
      createCanvas: fallbackRuntime.createCanvas,
    });
    const instance = new WebAssembly.Instance(module, {
      sun_web: runtime.sun_web,
      sun_webgpu: runtime.sun_webgpu,
    });
    const exports = instance.exports;

    const reference = collectWasmReference(exports);
    const startRoute = Number(exports.sun_webgpu_probe_start_variant(variant));
    let readbackResult = null;
    if (startRoute === 0) {
      const awaited = await awaitSunWebGpuGeometryReadback(runtime.platform);
      if (awaited.ok) {
        exports.sun_webgpu_probe_readback_begin(0);
        const words = toLittleEndianWords(awaited.bytes);
        for (let index = 0; index < words.length; index += 1) {
          exports.sun_webgpu_probe_readback_word(index * 4, words[index] | 0);
        }
        readbackResult = {
          ok: true,
          bytes: Uint8Array.from(awaited.bytes),
        };
      } else {
        exports.sun_webgpu_probe_readback_begin(awaited.stageCode);
        readbackResult = {
          ok: false,
          stage: awaited.stage,
          stageCode: awaited.stageCode,
          reason: awaited.reason,
          bytes: null,
        };
      }
    }
    const finishRoute = Number(exports.sun_webgpu_probe_finish());
    const scalars = readProbeScalars(exports);
    if (finishRoute !== scalars.routeCode) {
      throw new Error(
        `finish route ${finishRoute} does not match session route ${scalars.routeCode}`,
      );
    }

    const platformEvidence = runtime.platform.evidence;
    const fallbackFrame = cloneLastFrame(effectiveFallbackCanvas);
    const mainFrame = cloneLastFrame(fake.canvas);
    const readDomFrame = canvas => {
      if (!canvas || canvas.frameCount <= 0) return null;
      if (typeof canvas.getImageData !== "function") return null;
      const image = canvas.getImageData(0, 0, 64, 48);
      if (!image?.data) return null;
      return Uint8Array.from(image.data);
    };
    const mainDomFrame = readDomFrame(fake.canvas);
    const fallbackDomFrame = readDomFrame(effectiveFallbackCanvas);
    return {
      variant,
      startRoute,
      finishRoute,
      prepareResult: runtime.prepareResult,
      probe: scalars,
      reference,
      readbackResult,
      platform: {
        statusCode: runtime.platform.statusCode,
        stageName: runtime.platform.stageName(),
        failureReason: runtime.platform.failureReason,
        counters: runtime.platform.counters,
        acquisitionEvidence: runtime.platform.acquisitionEvidence,
        evidence: platformEvidence,
        warnings: runtime.platform.warnings,
        mappedBytes: runtime.platform.mappedBytes,
      },
      fake: {
        counters: { ...fake.counters },
        writes: fake.writes.map(write => ({
          label: write.label,
          offset: write.offset,
          bytes: Uint8Array.from(write.bytes),
        })),
        draws: fake.draws.map(draw => ({ ...draw })),
        copies: fake.copies.map(copy => ({
          source: copy.source,
          destination: { ...copy.destination },
          copySize: [...copy.copySize],
        })),
        errorScopes: [...fake.errorScopes],
        buffers: fake.objects.buffers.map(buffer => ({
          label: buffer.label,
          size: buffer.size,
          usage: buffer.usage,
          destroyed: buffer.destroyed,
        })),
        textures: fake.objects.textures.map(texture => ({
          label: texture.label,
          size: [...texture.size],
          format: texture.format,
          usage: texture.usage,
          destroyed: texture.destroyed,
        })),
        shaderModules: fake.objects.shaderModules.map(moduleObject => ({
          label: moduleObject.label,
          code: moduleObject.code,
          usedByPipeline: moduleObject.usedByPipeline,
        })),
        pipelines: fake.objects.pipelines.map(pipeline => ({
          label: pipeline.label,
          descriptor: pipeline.descriptor,
        })),
        devices: fake.objects.devices.map(device => ({
          label: device.label,
          destroyed: device.destroyed,
        })),
        canvas: {
          counters: { ...fake.canvas.counters },
          frameCount: fake.canvas.frameCount,
          lastFrame: mainFrame,
          domCanvas: fake.canvas.domCanvas,
          fakeCanvas: fake.canvas.fakeCanvas,
          domReadback: mainDomFrame,
          domReadbackChecksum: mainDomFrame ? fnv1a64Bytes(mainDomFrame) : null,
        },
      },
      fallback: {
        canvas: {
          counters: { ...effectiveFallbackCanvas.counters },
          frameCount: effectiveFallbackCanvas.frameCount,
          lastFrame: fallbackFrame,
          domCanvas: effectiveFallbackCanvas.domCanvas,
          fakeCanvas: effectiveFallbackCanvas.fakeCanvas,
          domReadback: fallbackDomFrame,
          domReadbackChecksum: fallbackDomFrame
            ? fnv1a64Bytes(fallbackDomFrame)
            : null,
        },
        checksum: fallbackFrame ? fnv1a64Bytes(fallbackFrame) : null,
      },
    };
  });
};

export const mutatedFixtureBytes = offset => {
  const bytes = Uint8Array.from(buildCpuReferenceFixture().bytes);
  bytes[offset] = (bytes[offset] + 1) % 256;
  return bytes;
};

export const fixtureReference = () => buildCpuReferenceFixture();
export const fixtureEncoding = () => buildExpectedGeometryEncoding();
