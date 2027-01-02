#!/usr/bin/env node
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  expectedFeatureStatuses,
  gpuSmokeClaimKeys,
  gpuSmokeScopeClaims,
  parseGpuFeatureLines,
  validateFeatureEntry,
  validateFeatureEntries,
  validateFeatureSet,
  validateSmokeClaims,
} from "./lib/gpu-smoke-features.mjs";
import {
  defaultBoundary as glesDefaultBoundary,
  notRunBoundary as glesNotRunBoundary,
  reportKeys as glesReportKeys,
  validateProof as validateGlesProof,
  validateProbe as validateGlesProbe,
  validateReport as validateGlesReport,
} from "./run-gles-smoke.mjs";
import {
  notRunBoundary as d3d12NotRunBoundary,
  hardwareBoundary as d3d12HardwareBoundary,
  reportKeys as d3d12ReportKeys,
  validateProof as validateD3d12Proof,
  validateProbe as validateD3d12Probe,
  validateReport as validateD3d12Report,
  warpBoundary as d3d12WarpBoundary,
} from "./run-d3d12-smoke.mjs";
import {
  notRunBoundary as vulkanNotRunBoundary,
  offscreenBoundary as vulkanOffscreenBoundary,
  reportKeys as vulkanReportKeys,
  validateProof as validateVulkanProof,
  validateProbe as validateVulkanProbe,
  validateReport as validateVulkanReport,
} from "./run-vulkan-smoke.mjs";

const tempRoot = mkdtempSync(join(tmpdir(), "moui-gpu-smoke-report-"));
const logPath = join(tempRoot, "smoke.log");
writeFileSync(logPath, "proof log fixture\n");
process.on("exit", () => rmSync(tempRoot, { recursive: true, force: true }));

const backendConfig = {
  Vulkan: {
    reportKind: "moui-sun-vulkan-smoke",
    command: "moon run tests/vulkan_smoke --target native",
    passedBoundary: vulkanOffscreenBoundary,
    notRunBoundary: vulkanNotRunBoundary,
    reportKeys: vulkanReportKeys,
    validateReport: validateVulkanReport,
    validateProbe: validateVulkanProbe,
    validateProof: validateVulkanProof,
    probe: {
      deviceName: "llvmpipe (LLVM 20.1.2, 256 bits)",
      driverVersion: "104865800",
      apiVersion: "1.4.318",
      deviceType: "cpu",
    },
    proofNonClear: 460,
    proofChecksum: "6107042109939097997",
    skipReason: "Vulkan loader missing",
  },
  GLES: {
    reportKind: "moui-sun-gles-smoke",
    command: "moon run tests/gles_smoke --target native",
    passedBoundary: glesDefaultBoundary,
    notRunBoundary: glesNotRunBoundary,
    reportKeys: glesReportKeys,
    validateReport: validateGlesReport,
    validateProbe: validateGlesProbe,
    validateProof: validateGlesProof,
    probe: {
      vendor: "Mesa",
      renderer: "llvmpipe (LLVM 20.1.2, 256 bits)",
      version: "OpenGL ES 3.2 Mesa 25.2.8",
      api: "GLES2",
    },
    proofNonClear: 320,
    proofChecksum: "12033922896280115221",
    skipReason: "GLES loader missing: system EGL/GLES backend is not compiled for this host",
  },
  D3D12: {
    reportKind: "moui-sun-d3d12-smoke",
    command: "moon run tests/d3d12_smoke --target native",
    passedBoundary: d3d12WarpBoundary,
    notRunBoundary: d3d12NotRunBoundary,
    reportKeys: d3d12ReportKeys,
    validateReport: validateD3d12Report,
    validateProbe: validateD3d12Probe,
    validateProof: validateD3d12Proof,
    adapter: "warp",
    probe: {
      adapter: "warp",
      deviceName: "Microsoft Basic Render Driver",
      vendorDevice: "0x1414/0x008c",
      featureLevel: "11_0",
    },
    proofNonClear: 460,
    proofChecksum: "17774717492367158877",
    skipReason: "D3D12 loader or shader compiler missing",
  },
};

function clone(value) {
  return structuredClone(value);
}

function featureMetadata(id, backend) {
  if (id === "draw_image_stretch") {
    return { imageCount: 1, slotCount: 1, probeCount: 5 };
  }
  if (id === "draw_image_transform") {
    return { imageCount: 1, slotCount: 1, probeCount: 5 };
  }
  if (id === "draw_image_two_stretch") {
    return { imageCount: 2, slotCount: 2, probeCount: 6 };
  }
  if (id === "affine_rotation_skew_rect") {
    return { imageCount: null, slotCount: null, probeCount: 11 };
  }
  if (backend === "D3D12" && id.startsWith("stroke_")) {
    return { imageCount: null, slotCount: null, probeCount: 4 };
  }
  if (id === "affine_rotation_skew_rounded_stroke_shadow") {
    return { imageCount: null, slotCount: null, probeCount: 14 };
  }
  return { imageCount: null, slotCount: null, probeCount: null };
}

function featuresFor(backend) {
  let index = 0n;
  const entries = expectedFeatureStatuses(backend);
  return [...entries].map(([id, status]) => {
    if (status === "gate-rejected-cpu-fallback") {
      return {
        id,
        status,
        nonClearPixelCount: null,
        fnv1a64: null,
        repeatFnv1a64: null,
        repeatStable: null,
        imageCount: null,
        slotCount: null,
        probeCount: null,
      };
    }
    index += 1n;
    const checksum = String(1000000000000000n + index);
    return {
      id,
      status,
      nonClearPixelCount:
        id === "draw_image_stretch"
          ? 256
          : id === "draw_image_transform"
            ? 512
            : 384,
      fnv1a64: checksum,
      repeatFnv1a64: checksum,
      repeatStable: true,
      ...featureMetadata(id, backend),
    };
  });
}

function passedReport(backend, overrides = {}) {
  const config = backendConfig[backend];
  return {
    schemaVersion: 1,
    kind: config.reportKind,
    evidenceBoundary: config.passedBoundary,
    status: "passed",
    command: config.command,
    exitCode: 0,
    signal: null,
    timedOut: false,
    skipReason: null,
    failureReason: null,
    ...(backend === "D3D12" ? { adapter: config.adapter } : {}),
    probe: clone(config.probe),
    proof: {
      nonClearPixelCount: config.proofNonClear,
      fnv1a64: config.proofChecksum,
      repeatFnv1a64: config.proofChecksum,
      repeatStable: true,
      pixelsIdentical: true,
    },
    features: featuresFor(backend),
    logPath,
    claims: { ...gpuSmokeScopeClaims },
    ...overrides,
  };
}

function skippedReport(backend, overrides = {}) {
  const config = backendConfig[backend];
  return {
    schemaVersion: 1,
    kind: config.reportKind,
    evidenceBoundary: config.notRunBoundary,
    status: "skipped",
    command: config.command,
    exitCode: 0,
    signal: null,
    timedOut: false,
    skipReason: config.skipReason,
    failureReason: null,
    ...(backend === "D3D12" ? { adapter: null } : {}),
    probe: null,
    proof: null,
    features: [],
    logPath,
    claims: { ...gpuSmokeScopeClaims },
    ...overrides,
  };
}

function failedReport(backend, overrides = {}) {
  const config = backendConfig[backend];
  return {
    schemaVersion: 1,
    kind: config.reportKind,
    evidenceBoundary:
      backend === "D3D12" ? d3d12NotRunBoundary : config.passedBoundary,
    status: "failed",
    command: config.command,
    exitCode: 1,
    signal: null,
    timedOut: false,
    skipReason: null,
    failureReason: "native proof failed before pixel evidence",
    ...(backend === "D3D12" ? { adapter: null } : {}),
    probe: null,
    proof: null,
    features: [],
    logPath,
    claims: { ...gpuSmokeScopeClaims },
    ...overrides,
  };
}

for (const backend of ["Vulkan", "GLES", "D3D12"]) {
  test(`${backend} passed report validates only with exact schema and bounded image counters`, () => {
    const config = backendConfig[backend];
    assert.equal(config.validateReport(passedReport(backend)), null);
    assert.equal(config.validateProbe(config.probe), null);
    assert.equal(
      config.validateProof(passedReport(backend).proof),
      null,
    );
    assert.equal(config.reportKeys.length, backend === "D3D12" ? 16 : 15);
    assert.equal(
      expectedFeatureStatuses(backend).size,
      backend === "Vulkan" ? 23 : 22,
    );
    assert.equal(
      expectedFeatureStatuses(backend).has("draw_image_transform"),
      true,
    );
  });

  test(`${backend} passed report rejects tampered image metadata and checksums`, () => {
    const config = backendConfig[backend];
    const invalidCounters = clone(passedReport(backend));
    const twoImage = invalidCounters.features.find(
      feature => feature.id === "draw_image_two_stretch",
    );
    twoImage.imageCount = 3;
    assert.match(
      config.validateReport(invalidCounters),
      /draw_image_two_stretch imageCount must be 2/,
    );

    const wrongSlotOrdering = clone(passedReport(backend));
    wrongSlotOrdering.features.find(
      feature => feature.id === "draw_image_two_stretch",
    ).slotCount = 1;
    assert.match(
      config.validateReport(wrongSlotOrdering),
      /slotCount must be 2/,
    );

    const nonImageMetadata = clone(passedReport(backend));
    nonImageMetadata.features.find(
      feature => feature.id === "fill_rect",
    ).imageCount = 1;
    assert.match(
      config.validateReport(nonImageMetadata),
      /non-image feature fill_rect must not carry imageCount/,
    );

    const probeOnlyImageMetadata = clone(passedReport(backend));
    probeOnlyImageMetadata.features.find(
      feature => feature.id === "affine_rotation_skew_rect",
    ).imageCount = 1;
    assert.match(
      config.validateReport(probeOnlyImageMetadata),
      /probe-only feature affine_rotation_skew_rect must not carry imageCount or slotCount/,
    );

    const wrongProbeCount = clone(passedReport(backend));
    wrongProbeCount.features.find(
      feature => feature.id === "affine_rotation_skew_rect",
    ).probeCount = 9;
    assert.match(
      config.validateReport(wrongProbeCount),
      /affine_rotation_skew_rect probeCount must be 11, got 9/,
    );

    const missingProbeCount = clone(passedReport(backend));
    missingProbeCount.features.find(
      feature => feature.id === "affine_rotation_skew_rect",
    ).probeCount = null;
    assert.match(
      config.validateReport(missingProbeCount),
      /affine_rotation_skew_rect probeCount must be 11, got null/,
    );

    const affineMetadata = clone(passedReport(backend));
    const affine = affineMetadata.features.find(
      feature => feature.id === "affine_rotation_skew_rounded_stroke_shadow",
    );
    affine.probeCount = 13;
    assert.match(
      config.validateReport(affineMetadata),
      /feature affine_rotation_skew_rounded_stroke_shadow probeCount must be 14, got 13/,
    );

    const affineImageCount = clone(passedReport(backend));
    affineImageCount.features.find(
      feature => feature.id === "affine_rotation_skew_rounded_stroke_shadow",
    ).imageCount = 1;
    assert.match(
      config.validateReport(affineImageCount),
      /probe-only feature affine_rotation_skew_rounded_stroke_shadow must not carry imageCount or slotCount/,
    );

    const checksumMismatch = clone(passedReport(backend));
    checksumMismatch.proof.repeatFnv1a64 = "1";
    assert.match(
      config.validateReport(checksumMismatch),
      /checksum mismatch/,
    );

    const notByteIdentical = clone(passedReport(backend));
    notByteIdentical.proof.pixelsIdentical = false;
    assert.match(
      config.validateReport(notByteIdentical),
      /repeat pixels were not byte-identical/,
    );

    const zeroPixels = clone(passedReport(backend));
    zeroPixels.proof.nonClearPixelCount = 0;
    assert.match(
      config.validateReport(zeroPixels),
      /non_clear pixel count must be a positive integer/,
    );
  });

  test(`${backend} passed report validates bounded affine image metadata and counters`, () => {
    const config = backendConfig[backend];
    const report = passedReport(backend);
    const transformed = report.features.find(
      feature => feature.id === "draw_image_transform",
    );
    assert.deepEqual(
      {
        imageCount: transformed.imageCount,
        slotCount: transformed.slotCount,
        probeCount: transformed.probeCount,
      },
      { imageCount: 1, slotCount: 1, probeCount: 5 },
    );

    const wrongImageCount = clone(report);
    wrongImageCount.features.find(
      feature => feature.id === "draw_image_transform",
    ).imageCount = 2;
    assert.match(
      config.validateReport(wrongImageCount),
      /draw_image_transform imageCount must be 1, got 2/,
    );

    const wrongSlotCount = clone(report);
    wrongSlotCount.features.find(
      feature => feature.id === "draw_image_transform",
    ).slotCount = 2;
    assert.match(
      config.validateReport(wrongSlotCount),
      /draw_image_transform slotCount must be 1, got 2/,
    );

    const wrongProbeCount = clone(report);
    wrongProbeCount.features.find(
      feature => feature.id === "draw_image_transform",
    ).probeCount = 4;
    assert.match(
      config.validateReport(wrongProbeCount),
      /draw_image_transform probeCount must be 5, got 4/,
    );

    const wrongRepeat = clone(report);
    wrongRepeat.features.find(
      feature => feature.id === "draw_image_transform",
    ).repeatFnv1a64 = "999";
    assert.match(
      config.validateReport(wrongRepeat),
      /draw_image_transform checksum mismatch/,
    );

    const transformedClaim = clone(report);
    transformedClaim.claims.transformedTextureDraws = true;
    assert.match(
      config.validateReport(transformedClaim),
      /must keep transformedTextureDraws false/,
    );
  });

  test(`${backend} passed report rejects malformed and unexpected fields`, () => {
    const config = backendConfig[backend];
    const extraTopLevel = { ...passedReport(backend), adapterKind: "cpu" };
    assert.match(
      config.validateReport(extraTopLevel),
      /report has unexpected field adapterKind/,
    );

    const missingClaims = clone(passedReport(backend));
    delete missingClaims.claims;
    assert.match(config.validateReport(missingClaims), /missing claims/);

    const extraProbe = clone(passedReport(backend));
    extraProbe.probe.extra = "not allowed";
    assert.match(
      config.validateReport(extraProbe),
      /probe has unexpected field extra/,
    );

    const missingProof = clone(passedReport(backend));
    delete missingProof.proof.pixelsIdentical;
    assert.match(
      config.validateReport(missingProof),
      /proof pixelsIdentical is missing/,
    );

    const badChecksum = clone(passedReport(backend));
    badChecksum.proof.fnv1a64 = "18446744073709551616";
    assert.match(
      config.validateReport(badChecksum),
      /not a valid UInt64 decimal string/,
    );

    const duplicateFeature = clone(passedReport(backend));
    duplicateFeature.features.push(clone(duplicateFeature.features[0]));
    assert.match(
      config.validateReport(duplicateFeature),
      /duplicate feature id/,
    );

    const wrongKind = { ...passedReport(backend), kind: "other-kind" };
    assert.match(config.validateReport(wrongKind), /kind must be/);
  });

  test(`${backend} passed report rejects forbidden parity and hardware claims`, () => {
    const config = backendConfig[backend];
    const raisedClaim = clone(passedReport(backend));
    raisedClaim.claims.fullImageParity = true;
    assert.match(
      config.validateReport(raisedClaim),
      /must keep fullImageParity false/,
    );

    const extraClaim = clone(passedReport(backend));
    extraClaim.claims.quietHost = true;
    assert.match(
      config.validateReport(extraClaim),
      /unexpected field quietHost/,
    );

    const forbiddenFailure =
      backend === "D3D12"
        ? failedReport(backend, {
            failureReason: "hardware GPU full image parity observed",
          })
        : failedReport(backend, {
            failureReason: "hardware GPU full image parity observed",
          });
    assert.match(
      config.validateReport(forbiddenFailure),
      /carries a forbidden parity, hardware, desktop-L3, timing, or superiority claim/,
    );

    const forbiddenTiming = failedReport(backend, {
      failureReason: "measured presentMs frame timing",
    });
    assert.match(
      config.validateReport(forbiddenTiming),
      /carries a forbidden parity, hardware, desktop-L3, timing, or superiority claim/,
    );

    assert.equal(gpuSmokeClaimKeys.length, 12);
    assert.deepEqual(
      Object.keys(gpuSmokeScopeClaims),
      [...gpuSmokeClaimKeys],
    );
    for (const key of gpuSmokeClaimKeys) {
      assert.equal(gpuSmokeScopeClaims[key], false);
    }
  });

  test(`${backend} skipped report accepts only an honest SKIP boundary`, () => {
    const config = backendConfig[backend];
    assert.equal(config.validateReport(skippedReport(backend)), null);

    const missingReason = skippedReport(backend, { skipReason: null });
    assert.match(
      config.validateReport(missingReason),
      /skipped report must include an explicit non-empty skipReason/,
    );

    const wrongBoundary = skippedReport(backend, {
      evidenceBoundary: config.passedBoundary,
    });
    assert.match(
      config.validateReport(wrongBoundary),
      /skipped report must use evidenceBoundary/,
    );

    const fakeProbe = skippedReport(backend, {
      probe: clone(config.probe),
    });
    assert.match(
      config.validateReport(fakeProbe),
      /skipped report must not carry failure, (?:adapter, )?probe, proof, or feature fields/,
    );

    const fakeFeatures = skippedReport(backend, {
      features: featuresFor(backend).slice(0, 1),
    });
    assert.match(
      config.validateReport(fakeFeatures),
      /skipped report must not carry failure, (?:adapter, )?probe, proof, or feature fields/,
    );

    const nonzeroExit = skippedReport(backend, { exitCode: 2 });
    assert.match(
      config.validateReport(nonzeroExit),
      /skipped report must have exitCode 0 and timedOut false/,
    );
  });

  test(`${backend} failed report keeps failure explicit and accepts honest null evidence`, () => {
    const config = backendConfig[backend];
    assert.equal(config.validateReport(failedReport(backend)), null);

    const skipAlone = failedReport(backend, {
      failureReason: null,
      skipReason: config.skipReason,
    });
    assert.match(
      config.validateReport(skipAlone),
      /failed report must include a non-empty failureReason/,
    );

    const contradictorySkip = failedReport(backend, {
      skipReason: config.skipReason,
    });
    assert.match(
      config.validateReport(contradictorySkip),
      /failed report must not carry a skipReason field value/,
    );
  });
}

test("D3D12 transform report validates bounded metadata and rejects tampered values", () => {
  const config = backendConfig.D3D12;
  const report = passedReport("D3D12");
  const transformed = report.features.find(
    feature => feature.id === "draw_image_transform",
  );
  assert.deepEqual(
    {
      imageCount: transformed.imageCount,
      slotCount: transformed.slotCount,
      probeCount: transformed.probeCount,
    },
    { imageCount: 1, slotCount: 1, probeCount: 5 },
  );
  assert.equal(transformed.nonClearPixelCount, 512);
  assert.equal(validateD3d12Report(report), null);

  const wrongImageCount = clone(report);
  wrongImageCount.features.find(
    feature => feature.id === "draw_image_transform",
  ).imageCount = 2;
  assert.match(
    config.validateReport(wrongImageCount),
    /draw_image_transform imageCount must be 1, got 2/,
  );

  const wrongSlotCount = clone(report);
  wrongSlotCount.features.find(
    feature => feature.id === "draw_image_transform",
  ).slotCount = 2;
  assert.match(
    config.validateReport(wrongSlotCount),
    /draw_image_transform slotCount must be 1, got 2/,
  );

  const wrongProbeCount = clone(report);
  wrongProbeCount.features.find(
    feature => feature.id === "draw_image_transform",
  ).probeCount = 4;
  assert.match(
    config.validateReport(wrongProbeCount),
    /draw_image_transform probeCount must be 5, got 4/,
  );

  const missingMetadata = clone(report);
  const missing = missingMetadata.features.find(
    feature => feature.id === "draw_image_transform",
  );
  missing.imageCount = null;
  missing.slotCount = null;
  missing.probeCount = null;
  assert.match(
    config.validateReport(missingMetadata),
    /draw_image_transform imageCount must be 1, got null/,
  );

  const wrongRepeat = clone(report);
  wrongRepeat.features.find(
    feature => feature.id === "draw_image_transform",
  ).repeatFnv1a64 = "999";
  assert.match(
    config.validateReport(wrongRepeat),
    /draw_image_transform checksum mismatch/,
  );

  const nonImageMetadata = clone(report);
  nonImageMetadata.features.find(
    feature => feature.id === "fill_rect",
  ).slotCount = 1;
  assert.match(
    config.validateReport(nonImageMetadata),
    /non-image feature fill_rect must not carry slotCount/,
  );

  const duplicateEntry = clone(report);
  duplicateEntry.features.push(clone(transformed));
  assert.match(config.validateReport(duplicateEntry), /duplicate feature id/);

  const missingFeature = clone(report);
  missingFeature.features = missingFeature.features.filter(
    feature => feature.id !== "draw_image_transform",
  );
  assert.match(
    config.validateReport(missingFeature),
    /missing feature draw_image_transform/,
  );

  for (const key of gpuSmokeClaimKeys) {
    const raised = clone(report);
    raised.claims[key] = true;
    assert.match(
      config.validateReport(raised),
      new RegExp(`must keep ${key} false`),
    );
  }

  assert.equal(config.validateReport(skippedReport("D3D12")), null);
  const fabricatedTransform = skippedReport("D3D12", {
    features: [clone(transformed)],
  });
  assert.match(
    config.validateReport(fabricatedTransform),
    /skipped report must not carry failure, (?:adapter, )?probe, proof, or feature fields/,
  );

  const vulkanTransformDuplicate = [...featuresFor("Vulkan"), clone(transformed)];
  assert.match(
    validateFeatureSet("Vulkan", vulkanTransformDuplicate),
    /duplicate feature id draw_image_transform/,
  );
  const glesTransformDuplicate = [...featuresFor("GLES"), clone(transformed)];
  assert.match(
    validateFeatureSet("GLES", glesTransformDuplicate),
    /duplicate feature id draw_image_transform/,
  );
});

test("D3D12 report distinguishes WARP, hardware, and unavailable boundaries", () => {
  assert.equal(validateD3d12Report(passedReport("D3D12")), null);

  const hardwareProbe = {
    adapter: "hardware",
    deviceName: "Test Adapter",
    vendorDevice: "0x10de/0x1234",
    featureLevel: "12_0",
  };
  const hardwareReport = passedReport("D3D12", {
    adapter: "hardware",
    evidenceBoundary: d3d12HardwareBoundary,
    probe: hardwareProbe,
  });
  assert.equal(validateD3d12Report(hardwareReport), null);

  const mismatchedAdapter = passedReport("D3D12", {
    adapter: "warp",
    probe: hardwareProbe,
  });
  assert.match(
    validateD3d12Report(mismatchedAdapter),
    /adapter must match probe adapter/,
  );

  const missingAdapter = passedReport("D3D12", { adapter: null });
  assert.match(
    validateD3d12Report(missingAdapter),
    /passed report must include adapter, probe, and proof/,
  );

  const unknownAdapter = passedReport("D3D12", { adapter: "software" });
  assert.match(
    validateD3d12Report(unknownAdapter),
    /adapter must be warp, hardware, or null/,
  );

  const failedWarpWithoutWarpBoundary = failedReport("D3D12", {
    adapter: "warp",
    probe: clone(backendConfig.D3D12.probe),
  });
  assert.match(
    validateD3d12Report(failedWarpWithoutWarpBoundary),
    /failed WARP report must use evidenceBoundary/,
  );
});

test("D3D12 reports require all five strokes passed with probes and stable repeats", () => {
  const strokeIds = [
    "stroke_rect",
    "stroke_rounded_rect",
    "stroke_rounded_rect_brush_solid",
    "stroke_rounded_rect_brush_linear",
    "stroke_rounded_rect_brush_radial",
  ];
  for (const id of strokeIds) {
    assert.equal(expectedFeatureStatuses("D3D12").get(id), "passed");
  }
  const report = passedReport("D3D12");
  assert.equal(validateD3d12Report(report), null);

  const missingStroke = clone(report);
  missingStroke.features = missingStroke.features.filter(
    feature => feature.id !== "stroke_rect",
  );
  assert.match(
    validateD3d12Report(missingStroke),
    /report is missing feature stroke_rect/,
  );

  const missingProbe = clone(report);
  missingProbe.features.find(
    feature => feature.id === "stroke_rect",
  ).probeCount = null;
  assert.match(
    validateD3d12Report(missingProbe),
    /stroke feature stroke_rect probeCount must be 4, got null/,
  );

  const wrongProbe = clone(report);
  wrongProbe.features.find(
    feature => feature.id === "stroke_rounded_rect_brush_linear",
  ).probeCount = 3;
  assert.match(
    validateD3d12Report(wrongProbe),
    /stroke feature stroke_rounded_rect_brush_linear probeCount must be 4, got 3/,
  );

  const gateRejectedStroke = clone(report);
  Object.assign(
    gateRejectedStroke.features.find(feature => feature.id === "stroke_rect"),
    {
      status: "gate-rejected-cpu-fallback",
      nonClearPixelCount: null,
      fnv1a64: null,
      repeatFnv1a64: null,
      repeatStable: null,
      probeCount: null,
    },
  );
  assert.match(
    validateD3d12Report(gateRejectedStroke),
    /feature stroke_rect status must be passed, got gate-rejected-cpu-fallback/,
  );

  const mismatchedRepeat = clone(report);
  mismatchedRepeat.features.find(
    feature => feature.id === "stroke_rounded_rect_brush_radial",
  ).repeatFnv1a64 = "1";
  assert.match(
    validateD3d12Report(mismatchedRepeat),
    /stroke_rounded_rect_brush_radial checksum mismatch/,
  );

  const unstableRepeat = clone(report);
  unstableRepeat.features.find(
    feature => feature.id === "stroke_rounded_rect_brush_solid",
  ).repeatStable = false;
  assert.match(
    validateD3d12Report(unstableRepeat),
    /stroke_rounded_rect_brush_solid repeat checksum was not stable/,
  );

  const emptyPixels = clone(report);
  emptyPixels.features.find(
    feature => feature.id === "stroke_rounded_rect",
  ).nonClearPixelCount = 0;
  assert.match(
    validateD3d12Report(emptyPixels),
    /stroke_rounded_rect non_clear pixel count must be a positive integer/,
  );

  const malformedEntry = clone(report);
  delete malformedEntry.features.find(
    feature => feature.id === "stroke_rect",
  ).fnv1a64;
  assert.match(
    validateD3d12Report(malformedEntry),
    /stroke_rect is missing fnv1a64/,
  );

  const contradictoryClaims = clone(report);
  contradictoryClaims.claims.hardwareGpu = true;
  assert.match(
    validateD3d12Report(contradictoryClaims),
    /must keep hardwareGpu false/,
  );
});

test("GLES passed report accepts Android host-sim boundary but not not-run boundary", () => {
  const androidHostSim = passedReport("GLES", {
    evidenceBoundary: "offscreen-gles-android-host-sim",
  });
  assert.equal(validateGlesReport(androidHostSim), null);

  const notRunPass = passedReport("GLES", {
    evidenceBoundary: glesNotRunBoundary,
  });
  assert.match(
    validateGlesReport(notRunPass),
    /passed report must use evidenceBoundary/,
  );

  const wrongApi = clone(passedReport("GLES"));
  wrongApi.probe.api = "GLES3";
  assert.match(
    validateGlesReport(wrongApi),
    /GLES probe api must be GLES2/,
  );
});

test("Vulkan passed report rejects missing probe fields and non-run boundary", () => {
  const missingType = clone(passedReport("Vulkan"));
  delete missingType.probe.deviceType;
  assert.match(
    validateVulkanReport(missingType),
    /Vulkan probe deviceType is missing/,
  );

  const emptyDriver = clone(passedReport("Vulkan"));
  emptyDriver.probe.driverVersion = " ";
  assert.match(
    validateVulkanReport(emptyDriver),
    /Vulkan probe driverVersion is missing/,
  );

  const notRunPass = passedReport("Vulkan", {
    evidenceBoundary: vulkanNotRunBoundary,
  });
  assert.match(
    validateVulkanReport(notRunPass),
    /passed report must use evidenceBoundary/,
  );
});

test("feature parser extracts bounded image metadata and rejects malformed duplicates", () => {
  const output = [
    "MoUI Vulkan feature: id=fill_rect status=passed non_clear=768 fnv1a64_a=12978895037403401509 fnv1a64_b=12978895037403401509 repeat_identical=true",
    "MoUI Vulkan feature: id=draw_image_transform status=passed non_clear=512 fnv1a64_a=17444585789374368037 fnv1a64_b=17444585789374368037 repeat_identical=true image_count=1 slot_count=1 probe_count=5",
    "MoUI Vulkan feature: id=affine_rotation_skew_rect status=passed non_clear=384 fnv1a64_a=123 fnv1a64_b=123 repeat_identical=true probe_count=11",
    "MoUI Vulkan feature: id=draw_image_stretch status=passed non_clear=256 fnv1a64_a=10335227934734836773 fnv1a64_b=10335227934734836773 repeat_identical=true image_count=1 slot_count=1 probe_count=5",
    "MoUI Vulkan feature: id=draw_image_two_stretch status=passed non_clear=384 fnv1a64_a=2217747097984697381 fnv1a64_b=2217747097984697381 repeat_identical=true image_count=2 slot_count=2 probe_count=6",
    "MoUI Vulkan feature: id=stroke_rect status=gate-rejected-cpu-fallback",
  ].join("\n");
  const parsed = parseGpuFeatureLines(output, "Vulkan");
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.features.length, 6);
  assert.equal(parsed.features[0].imageCount, null);
  assert.equal(parsed.features[0].probeCount, null);
  assert.equal(parsed.features[1].id, "draw_image_transform");
  assert.equal(parsed.features[1].nonClearPixelCount, 512);
  assert.equal(parsed.features[1].imageCount, 1);
  assert.equal(parsed.features[1].slotCount, 1);
  assert.equal(parsed.features[1].probeCount, 5);
  assert.equal(parsed.features[2].id, "affine_rotation_skew_rect");
  assert.equal(parsed.features[2].imageCount, null);
  assert.equal(parsed.features[2].slotCount, null);
  assert.equal(parsed.features[2].probeCount, 11);
  assert.equal(parsed.features[3].imageCount, 1);
  assert.equal(parsed.features[3].slotCount, 1);
  assert.equal(parsed.features[3].probeCount, 5);
  assert.equal(parsed.features[4].imageCount, 2);
  assert.equal(parsed.features[4].slotCount, 2);
  assert.equal(parsed.features[4].probeCount, 6);
  assert.equal(parsed.features[5].status, "gate-rejected-cpu-fallback");
  assert.equal(parsed.features[5].nonClearPixelCount, null);

  const malformed = parseGpuFeatureLines(
    [
      "MoUI Vulkan feature: id=draw_image_two_stretch status=passed non_clear=384 fnv1a64_a=1 fnv1a64_b=1 repeat_identical=maybe image_count=2 slot_count=2 probe_count=6",
      "MoUI Vulkan feature: id=draw_image_transform status=passed non_clear=512 fnv1a64_a=1",
      "MoUI Vulkan feature: id=draw_image_transform status=passed non_clear=512 fnv1a64_a=1 fnv1a64_b=1 repeat_identical=true image_count=1 slot_count=1 probe_count=5",
      "MoUI Vulkan feature: id=draw_image_two_stretch status=passed non_clear=384 fnv1a64_a=1 fnv1a64_b=1 repeat_identical=true image_count=2 slot_count=2 probe_count=6",
      "MoUI Vulkan feature: id=draw_image_two_stretch status=passed non_clear=384 fnv1a64_a=1 fnv1a64_b=1 repeat_identical=true image_count=2 slot_count=2 probe_count=6",
      "MoUI Vulkan feature: id=affine_rotation_skew_rect status=passed non_clear=384 fnv1a64_a=1 fnv1a64_b=1 repeat_identical=true probe_count=eleven",
      "MoUI Vulkan feature: id=affine_rotation_skew_rect status=passed non_clear=384 fnv1a64_a=1 fnv1a64_b=1 repeat_identical=true probe_count=11 image_count=1 slot_count=1 probe_count=5",
      "MoUI GLES feature: id=fill_rect status=passed",
    ].join("\n"),
    "Vulkan",
  );
  assert.equal(malformed.features.length, 2);
  assert.match(malformed.errors[0], /malformed Vulkan feature line/);
  assert.match(malformed.errors[1], /malformed Vulkan feature line/);
  assert.match(malformed.errors[2], /duplicate Vulkan feature id/);
  assert.match(malformed.errors[3], /malformed Vulkan feature line/);
  assert.match(malformed.errors[4], /malformed Vulkan feature line/);
});

test("feature parser extracts D3D12 stroke probe counts and rejects malformed stroke lines", () => {
  const output = [
    "MoUI D3D12 feature: id=stroke_rect status=passed non_clear=816 fnv1a64_a=2479298538802297477 fnv1a64_b=2479298538802297477 repeat_identical=true probe_count=4",
    "MoUI D3D12 feature: id=stroke_rounded_rect_brush_radial status=gate-rejected-cpu-fallback",
  ].join("\n");
  const parsed = parseGpuFeatureLines(output, "D3D12");
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.features[0].status, "passed");
  assert.equal(parsed.features[0].probeCount, 4);
  assert.equal(parsed.features[0].imageCount, null);
  assert.equal(parsed.features[1].status, "gate-rejected-cpu-fallback");

  const malformed = parseGpuFeatureLines(
    [
      "MoUI D3D12 feature: id=stroke_rect status=passed non_clear=816 fnv1a64_a=2479298538802297477 fnv1a64_b=2479298538802297477 repeat_identical=true",
      "MoUI D3D12 feature: id=stroke_rect status=passed non_clear=816 fnv1a64_a=2479298538802297477 repeat_identical=true probe_count=4",
    ].join("\n"),
    "D3D12",
  );
  assert.equal(malformed.features.length, 1);
  assert.equal(malformed.features[0].probeCount, null);
  assert.equal(malformed.errors.length, 1);
  assert.match(malformed.errors[0], /malformed D3D12 feature line/);
});

test("D3D12 feature parser extracts transform metadata and rejects malformed, duplicate, and missing lines", () => {
  const transformLine =
    "MoUI D3D12 feature: id=draw_image_transform status=passed non_clear=512 fnv1a64_a=17444585789374368037 fnv1a64_b=17444585789374368037 repeat_identical=true image_count=1 slot_count=1 probe_count=5";
  const parsed = parseGpuFeatureLines(
    [
      "MoUI D3D12 feature: id=fill_rect status=passed non_clear=768 fnv1a64_a=1 fnv1a64_b=1 repeat_identical=true",
      transformLine,
      "MoUI D3D12 feature: id=draw_image_stretch status=passed non_clear=256 fnv1a64_a=1 fnv1a64_b=1 repeat_identical=true image_count=1 slot_count=1 probe_count=5",
      "MoUI D3D12 feature: id=draw_image_two_stretch status=passed non_clear=384 fnv1a64_a=1 fnv1a64_b=1 repeat_identical=true image_count=2 slot_count=2 probe_count=6",
      "MoUI D3D12 feature: id=stroke_rect status=gate-rejected-cpu-fallback",
    ].join("\n"),
    "D3D12",
  );
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.features.length, 5);
  assert.equal(parsed.features[0].imageCount, null);
  assert.equal(parsed.features[0].slotCount, null);
  assert.equal(parsed.features[0].probeCount, null);
  assert.equal(parsed.features[1].id, "draw_image_transform");
  assert.equal(parsed.features[1].nonClearPixelCount, 512);
  assert.equal(parsed.features[1].imageCount, 1);
  assert.equal(parsed.features[1].slotCount, 1);
  assert.equal(parsed.features[1].probeCount, 5);
  assert.equal(parsed.features[2].imageCount, 1);
  assert.equal(parsed.features[2].slotCount, 1);
  assert.equal(parsed.features[2].probeCount, 5);
  assert.equal(parsed.features[3].imageCount, 2);
  assert.equal(parsed.features[3].slotCount, 2);
  assert.equal(parsed.features[3].probeCount, 6);
  assert.equal(parsed.features[4].status, "gate-rejected-cpu-fallback");
  assert.equal(parsed.features[4].nonClearPixelCount, null);

  const malformed = parseGpuFeatureLines(
    [
      "MoUI D3D12 feature: id=draw_image_transform status=passed non_clear=512 fnv1a64_a=1",
      transformLine,
      transformLine,
      "MoUI GLES feature: id=draw_image_transform status=passed",
    ].join("\n"),
    "D3D12",
  );
  assert.equal(malformed.features.length, 1);
  assert.match(malformed.errors[0], /malformed D3D12 feature line/);
  assert.match(malformed.errors[1], /duplicate D3D12 feature id/);

  const missingMetadata = parseGpuFeatureLines(
    "MoUI D3D12 feature: id=draw_image_transform status=passed non_clear=512 fnv1a64_a=1 fnv1a64_b=1 repeat_identical=true",
    "D3D12",
  );
  assert.deepEqual(missingMetadata.errors, []);
  assert.equal(missingMetadata.features.length, 1);
  assert.match(
    validateFeatureEntry("D3D12", missingMetadata.features[0]),
    /draw_image_transform imageCount must be 1, got null/,
  );

  const missingLine = featuresFor("D3D12").filter(
    feature => feature.id !== "draw_image_transform",
  );
  assert.match(
    validateFeatureSet("D3D12", missingLine),
    /missing feature draw_image_transform/,
  );
});

test("affine rounded stroke shadow report pins probe_count and rejects missing, malformed, duplicate, or promoted evidence", () => {
  const id = "affine_rotation_skew_rounded_stroke_shadow";
  for (const backend of ["Vulkan", "GLES", "D3D12"]) {
    assert.equal(expectedFeatureStatuses(backend).get(id), "passed");
  }

  const canonical =
    `MoUI Vulkan feature: id=${id} status=passed non_clear=384 fnv1a64_a=123456789 fnv1a64_b=123456789 repeat_identical=true probe_count=14`;
  const parsed = parseGpuFeatureLines(canonical, "Vulkan");
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.features.length, 1);
  const feature = parsed.features[0];
  assert.equal(feature.imageCount, null);
  assert.equal(feature.slotCount, null);
  assert.equal(feature.probeCount, 14);
  assert.equal(validateFeatureEntry("Vulkan", feature), null);

  const missingProbe = parseGpuFeatureLines(
    canonical.replace(" probe_count=14", ""),
    "Vulkan",
  );
  assert.deepEqual(missingProbe.errors, []);
  assert.equal(missingProbe.features[0].probeCount, null);
  assert.match(
    validateFeatureEntry("Vulkan", missingProbe.features[0]),
    /feature affine_rotation_skew_rounded_stroke_shadow probeCount must be 14, got null/,
  );

  const duplicate = parseGpuFeatureLines(
    [canonical, canonical].join("\n"),
    "Vulkan",
  );
  assert.equal(duplicate.features.length, 1);
  assert.match(duplicate.errors[0], /duplicate Vulkan feature id/);

  const malformed = parseGpuFeatureLines(
    canonical.replace("repeat_identical=true", "repeat_identical=maybe"),
    "Vulkan",
  );
  assert.equal(malformed.features.length, 0);
  assert.match(malformed.errors[0], /malformed Vulkan feature line/);

  const wrongCounter = parseGpuFeatureLines(
    canonical.replace("probe_count=14", "probe_count=13"),
    "Vulkan",
  );
  assert.match(
    validateFeatureEntry("Vulkan", wrongCounter.features[0]),
    /probeCount must be 14, got 13/,
  );

  const wrongImageCount = clone(feature);
  wrongImageCount.imageCount = 1;
  assert.match(
    validateFeatureEntry("Vulkan", wrongImageCount),
    /probe-only feature affine_rotation_skew_rounded_stroke_shadow must not carry imageCount or slotCount/,
  );

  const missingFeatureReport = clone(passedReport("Vulkan"));
  missingFeatureReport.features = missingFeatureReport.features.filter(
    entry => entry.id !== id,
  );
  assert.match(
    validateVulkanReport(missingFeatureReport),
    /missing feature affine_rotation_skew_rounded_stroke_shadow/,
  );

  const zeroNonClear = clone(passedReport("GLES"));
  zeroNonClear.features.find(entry => entry.id === id).nonClearPixelCount = 0;
  assert.match(
    validateGlesReport(zeroNonClear),
    /non_clear pixel count must be a positive integer/,
  );

  const promotedClaims = clone(passedReport("D3D12"));
  promotedClaims.claims.fullGpuParity = true;
  assert.match(
    validateD3d12Report(promotedClaims),
    /must keep fullGpuParity false/,
  );

  for (const backend of ["Vulkan", "GLES", "D3D12"]) {
    const config = backendConfig[backend];
    assert.equal(config.validateReport(skippedReport(backend)), null);
    const fakeFeatureSkip = skippedReport(backend, {
      features: [clone(feature)],
    });
    assert.match(
      config.validateReport(fakeFeatureSkip),
      /skipped report must not carry failure, (?:adapter, )?probe, proof, or feature fields/,
    );
  }
});

test("feature validation enforces image metadata only on image fixtures", () => {
  const twoImage = featuresFor("GLES").find(
    feature => feature.id === "draw_image_two_stretch",
  );
  assert.equal(validateFeatureEntry("GLES", twoImage), null);

  const boundPlusOne = clone(twoImage);
  boundPlusOne.imageCount = 3;
  assert.match(
    validateFeatureEntry("GLES", boundPlusOne),
    /imageCount must be 2, got 3/,
  );

  const missingMetadata = clone(twoImage);
  missingMetadata.imageCount = null;
  missingMetadata.slotCount = null;
  missingMetadata.probeCount = null;
  assert.match(
    validateFeatureEntry("GLES", missingMetadata),
    /imageCount must be 2, got null/,
  );

  const wrongProbeCount = clone(twoImage);
  wrongProbeCount.probeCount = 5;
  assert.match(
    validateFeatureEntry("GLES", wrongProbeCount),
    /probeCount must be 6, got 5/,
  );

  const probeFeature = clone(
    featuresFor("GLES").find(
      feature => feature.id === "affine_rotation_skew_rect",
    ),
  );
  assert.equal(validateFeatureEntry("GLES", probeFeature), null);

  const probeFeatureWrongCount = clone(probeFeature);
  probeFeatureWrongCount.probeCount = 10;
  assert.match(
    validateFeatureEntry("GLES", probeFeatureWrongCount),
    /probeCount must be 11, got 10/,
  );

  const probeFeatureImageMetadata = clone(probeFeature);
  probeFeatureImageMetadata.slotCount = 1;
  assert.match(
    validateFeatureEntry("GLES", probeFeatureImageMetadata),
    /probe-only feature affine_rotation_skew_rect must not carry imageCount or slotCount/,
  );

  const nonImage = clone(
    featuresFor("GLES").find(feature => feature.id === "fill_rect"),
  );
  nonImage.slotCount = 1;
  assert.match(
    validateFeatureEntry("GLES", nonImage),
    /non-image feature fill_rect must not carry slotCount/,
  );

  const transformedGLES = featuresFor("GLES").find(
    feature => feature.id === "draw_image_transform",
  );
  assert.equal(validateFeatureEntry("GLES", transformedGLES), null);
  const missingTransformMetadataGLES = clone(transformedGLES);
  missingTransformMetadataGLES.probeCount = null;
  assert.match(
    validateFeatureEntry("GLES", missingTransformMetadataGLES),
    /image feature draw_image_transform probeCount must be 5, got null/,
  );

  const transformed = featuresFor("D3D12").find(
    feature => feature.id === "draw_image_transform",
  );
  assert.equal(validateFeatureEntry("D3D12", transformed), null);

  const wrongTransformImageCount = clone(transformed);
  wrongTransformImageCount.imageCount = 2;
  assert.match(
    validateFeatureEntry("D3D12", wrongTransformImageCount),
    /imageCount must be 1, got 2/,
  );

  const wrongTransformSlotCount = clone(transformed);
  wrongTransformSlotCount.slotCount = 2;
  assert.match(
    validateFeatureEntry("D3D12", wrongTransformSlotCount),
    /slotCount must be 1, got 2/,
  );

  const wrongTransformProbeCount = clone(transformed);
  wrongTransformProbeCount.probeCount = 4;
  assert.match(
    validateFeatureEntry("D3D12", wrongTransformProbeCount),
    /probeCount must be 5, got 4/,
  );

  const missingTransformMetadata = clone(transformed);
  missingTransformMetadata.imageCount = null;
  missingTransformMetadata.slotCount = null;
  missingTransformMetadata.probeCount = null;
  assert.match(
    validateFeatureEntry("D3D12", missingTransformMetadata),
    /imageCount must be 1, got null/,
  );

  const rejected = clone(featuresFor("D3D12")[0]);
  rejected.status = "gate-rejected-cpu-fallback";
  assert.match(
    validateFeatureEntry("D3D12", rejected),
    /must not carry nonClearPixelCount/,
  );

  const duplicateEntries = [clone(twoImage), clone(twoImage)];
  assert.match(
    validateFeatureEntries("GLES", duplicateEntries),
    /duplicate feature id/,
  );

  const missingFeature = featuresFor("GLES").filter(
    feature => feature.id !== "draw_image_transform",
  );
  assert.match(
    validateFeatureSet("GLES", missingFeature),
    /missing feature draw_image_transform/,
  );

  const transformedLeak = [
    ...featuresFor("D3D12"),
    {
      ...transformed,
      status: "passed",
    },
  ];
  assert.match(
    validateFeatureSet("D3D12", transformedLeak),
    /duplicate feature id draw_image_transform/,
  );
});

test("claims validator rejects positive scope flags and stray claim text", () => {
  const report = passedReport("Vulkan");
  assert.equal(validateSmokeClaims(report), null);

  const positive = clone(report);
  positive.claims.atlasCacheLifecycle = true;
  assert.match(
    validateSmokeClaims(positive),
    /must keep atlasCacheLifecycle false/,
  );

  const missing = clone(report);
  delete missing.claims.superiority;
  assert.match(
    validateSmokeClaims(missing),
    /claims scope is missing superiority/,
  );

  const extra = clone(report);
  extra.claims.quietHost = false;
  assert.match(
    validateSmokeClaims(extra),
    /claims scope has unexpected field quietHost/,
  );

  const text = clone(report);
  text.signal = "physical GPU hardware competitor parity";
  assert.match(
    validateSmokeClaims(text),
    /report\.signal carries a forbidden/,
  );
});
