// Combined runtime for the bounded Sun WebGPU image-draw route.
//
// Legacy geometry imports stay in runtime.js. This module mounts the image
// platform under the same `sun_webgpu` import name while keeping `sun_web`
// and canvas fallback behavior unchanged.

import { createSunWebImports } from "../runtime.js";
import { createSunWebGpuPlatform } from "./platform.js";
import { prepareSunWebGpuImage } from "./image-platform.js";

export async function createSunWebGpuImageRuntime(options = {}) {
  const base = createSunWebImports(options);
  const legacyGeometryImports = createSunWebGpuPlatform(options).imports;
  const platform = await prepareSunWebGpuImage(options);
  return {
    sun_web: base,
    sun_webgpu: {
      ...legacyGeometryImports,
      ...platform.imports,
    },
    platform,
    canvas: platform.acquisitionEvidence.devicePresent
      ? options.canvas ?? null
      : null,
    prepareResult:
      platform.statusCode === 0
        ? { ok: true }
        : {
            ok: false,
            stage: platform.stageName(),
            reason: platform.failureReason,
          },
  };
}

export async function awaitSunWebGpuImageReadback(platform) {
  const submission = await platform.finalizeSubmission();
  if (!submission.ok) return submission;
  return platform.mapReadback();
}
