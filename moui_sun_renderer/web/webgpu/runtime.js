// Combined runtime for the bounded Sun WebGPU geometry route.
//
// `sun_web` keeps the existing scalar Canvas2D host bridge unchanged, while
// `sun_webgpu` exposes only platform calls to MoonBit. The async preparation
// acquires a real adapter/device before wasm starts; MoonBit then owns scene
// validation, scalar encoding, route decisions, and readback parity.

import { createSunWebImports } from "../runtime.js";
import { prepareSunWebGpuGeometry } from "./platform.js";

export const SUN_WEBGPU_IMPORT_NAME = "sun_webgpu";

export async function createSunWebGpuRuntime(options = {}) {
  const base = createSunWebImports(options);
  const platform = await prepareSunWebGpuGeometry(options);
  return {
    sun_web: base,
    sun_webgpu: platform.imports,
    platform,
    canvas: platform.acquisitionEvidence.devicePresent
      ? options.canvas ?? null
      : null,
    prepareResult: platform.statusCode === 0
      ? { ok: true }
      : {
          ok: false,
          stage: platform.stageName(),
          reason: platform.failureReason,
        },
  };
}

export async function awaitSunWebGpuGeometryReadback(platform) {
  const submission = await platform.finalizeSubmission();
  if (!submission.ok) return submission;
  return platform.mapReadback();
}
