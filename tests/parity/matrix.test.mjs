import assert from "node:assert/strict";
import test from "node:test";
import {
  PLATFORM_IDS,
  matrixMarkdown,
  readCapabilityCatalog,
  readMatrix,
  summarizeMatrix,
  validateMatrix,
} from "./lib/matrix.mjs";

const matrix = readMatrix();
const catalog = readCapabilityCatalog();

const clone = () => structuredClone(matrix);
const errorsFor = candidate => validateMatrix(candidate, catalog).errors;

const IOS_EXPECTED_STATUSES = {
  Rect: "supported",
  RoundedRect: "supported",
  Gradient: "supported",
  Shadow: "supported",
  Text: "supported",
  Image: "supported",
  Clip: "partial",
  Transform: "supported",
  Opacity: "supported",
  LayerCompositing: "supported",
  BlendMode: "supported",
  FilterEffect: "supported",
  PathVector: "supported",
  ShaderEffect: "supported",
  TextShaping: "partial",
  EmojiText: "partial",
  AsyncImage: "supported",
};

const IOS_EXPECTED_EVIDENCE_IDS = {
  Rect: "ios-rect-proof",
  RoundedRect: "ios-rounded-rect-proof",
  Gradient: "ios-gradient-proof",
  Shadow: "ios-shadow-proof",
  Text: "ios-text-proof",
  Image: "ios-image-proof",
  Clip: "ios-clip-proof",
  Transform: "ios-transform-proof",
  Opacity: "ios-opacity-proof",
  LayerCompositing: "ios-layer-compositing-proof",
  BlendMode: "ios-blend-mode-proof",
  FilterEffect: "ios-filter-effect-proof",
  PathVector: "ios-path-vector-proof",
  ShaderEffect: "ios-shader-effect-proof",
  TextShaping: "ios-text-shaping-proof",
  EmojiText: "ios-emoji-text-proof",
  AsyncImage: "ios-async-image-proof",
};

test("the checked-in matrix is valid and covers the catalog exactly", () => {
  const result = validateMatrix(matrix, catalog);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(matrix.targets, { maxAvgPct: 3, maxWorstPct: 10 });
  assert.equal(matrix.baseline.measuredAt, "2026-12-27");
  assert.equal(matrix.baseline.platform, "linux");
  assert.equal(matrix.baseline.cells, 60);
  assert.equal(matrix.baseline.avgPct, 1.178);
  assert.equal(matrix.baseline.worstPct, 2.6669);
  assert.equal(matrix.baseline.worstCell, "text_field/light/pressed");
  assert.equal(matrix.capabilities.length, catalog.features.length);
  assert.deepEqual(
    matrix.capabilities.map(capability => capability.id),
    catalog.features.map(feature => feature.feature),
  );
});

test("D3D12 proof gate accepts exactly the shared stroke set and rejects unsupported strokes and commands", () => {
  const d3d12 = matrix.d3d12Evidence;
  assert.deepEqual(d3d12.gateRejectedProofFeatures, []);
  assert.deepEqual(d3d12.gateAcceptedProofFeatures, [
    "fill_rect",
    "fill_rounded_rect",
    "fill_rounded_rect_brush_solid",
    "fill_rounded_rect_brush_linear",
    "fill_rounded_rect_brush_radial",
    "stroke_rect",
    "stroke_rounded_rect",
    "stroke_rounded_rect_brush_solid",
    "stroke_rounded_rect_brush_linear",
    "stroke_rounded_rect_brush_radial",
    "rect_clip",
    "clip_under_transform",
    "affine_transform",
    "affine_rotation_skew_rect",
    "opacity_nested",
    "nested_opacity_transform",
    "shadow",
    "texture_composite",
    "draw_image_stretch",
    "draw_image_two_stretch",
    "draw_image_transform",
  ]);
  assert.ok(d3d12.provenCommands.includes("StrokeRect"));
  assert.ok(d3d12.provenCommands.includes("StrokeRoundedRect"));
  assert.ok(d3d12.provenCommands.includes("StrokeRoundedRectBrush"));
  assert.ok(
    d3d12.gateRejectedCommands.some(command =>
      command.includes("StopsGradient multi-stop/conic brushes (FillRoundedRectBrush/StrokeRoundedRectBrush)"),
    ),
  );
  assert.ok(d3d12.gateRejectedCommands.some(command => command === "DrawPath"));
  assert.ok(d3d12.gateRejectedCommands.some(command => command === "DrawShaderEffect"));
  assert.ok(d3d12.gateRejectedCommands.some(command => command.includes("PushRoundedClip/PopRoundedClip")));
  assert.ok(d3d12.gateRejectedCommands.some(command => command.includes("PushLayer/PopLayer")));
  assert.ok(d3d12.gateRejectedCommands.some(command => command.includes("PushFilter/PopFilter")));
  assert.ok(d3d12.gateRejectedCommands.some(command => command.includes("platform views and overlays")));
});

test("D3D12 current-tree proof records observed WARP stroke values matching Vulkan and GLES baselines", () => {
  const d3d12 = matrix.d3d12Evidence;
  const run = d3d12.observedWindowsRun;
  const strokeFixtures = [
    "stroke_rect",
    "stroke_rounded_rect",
    "stroke_rounded_rect_brush_solid",
    "stroke_rounded_rect_brush_linear",
    "stroke_rounded_rect_brush_radial",
  ];
  assert.equal(run.status, "passed");
  assert.equal(run.headSha, "60653ca328815d0311c0c5449e091a26b7d8303f");
  assert.equal(run.runId, 53075719699);
  assert.equal(run.jobId, 164353507489);
  assert.equal(run.runConclusion, "failure");
  assert.equal(run.jobConclusion, "success");
  assert.deepEqual(run.artifact, {
    id: 18375187807,
    name: "moui-sun-windows-behavior-evidence",
    sizeBytes: 17004,
    createdAt: "2027-01-01T02:30:53Z",
  });
  assert.deepEqual(run.steps.smoke, {
    number: 32,
    name: "Run D3D12 proof smoke",
    conclusion: "success",
  });
  assert.deepEqual(run.steps.upload, {
    number: 34,
    name: "Upload Windows behavior evidence",
    conclusion: "success",
  });
  assert.deepEqual(run.packageTests, { passed: 26, total: 26 });
  assert.deepEqual(run.d3d12SmokeTests, { passed: 2, total: 2 });
  assert.deepEqual(run.windowsSmokeChecks, { passed: 13, total: 13 });
  assert.equal(run.adapter, "warp");
  assert.equal(run.device, "Microsoft Basic Render Driver");
  assert.equal(run.vendor, "0x1414");
  assert.equal(run.deviceId, "0x008c");
  assert.equal(run.featureLevel, "11.0");
  assert.equal(run.evidenceBoundary, "offscreen-warp-not-physical-desktop-L3");
  assert.equal(run.nonClearPixelCount, 436);
  assert.equal(run.fnv1a64, "17774717492367158877");
  assert.equal(run.repeatFnv1a64, run.fnv1a64);
  assert.equal(run.repeatBytesIdentical, true);
  for (const fixture of strokeFixtures) {
    const observed = run.sharedFeatureChecksums[fixture];
    const vulkan = matrix.vulkanEvidence.localLlvmPipeRun.sharedFeatureChecksums[fixture];
    const gles = matrix.glesEvidence.localLlvmPipeRun.sharedFeatureChecksums[fixture];
    assert.ok(observed, `${fixture} must be recorded in the current Windows run`);
    assert.equal(observed.repeatIdentical, true, `${fixture} must repeat identically`);
    assert.equal(observed.repeatStable, true, `${fixture} must have stable repeat flags`);
    assert.equal(observed.probeCount, 4, `${fixture} must record four probes`);
    assert.ok(observed.nonClearPixelCount > 0, `${fixture} must have non-clear pixels`);
    assert.equal(observed.fnv1a64, vulkan.fnv1a64, `${fixture} checksum must match Vulkan`);
    assert.equal(observed.nonClearPixelCount, vulkan.nonClearPixelCount, `${fixture} non-clear count must match Vulkan`);
    assert.equal(observed.fnv1a64, gles.fnv1a64, `${fixture} checksum must match GLES`);
    assert.equal(observed.nonClearPixelCount, gles.nonClearPixelCount, `${fixture} non-clear count must match GLES`);
    assert.equal(vulkan.repeatIdentical, true);
    assert.equal(gles.repeatIdentical, true);
  }
  assert.equal(run.sharedFeatureChecksums.draw_image_stretch.imageCount, 1);
  assert.equal(run.sharedFeatureChecksums.draw_image_stretch.slotCount, 1);
  assert.equal(run.sharedFeatureChecksums.draw_image_stretch.probeCount, 5);
  assert.equal(run.sharedFeatureChecksums.draw_image_two_stretch.imageCount, 2);
  assert.equal(run.sharedFeatureChecksums.draw_image_two_stretch.slotCount, 2);
  assert.equal(run.sharedFeatureChecksums.draw_image_two_stretch.probeCount, 6);
  assert.equal(run.sharedFeatureChecksums.draw_image_stretch.fnv1a64, "10335227934734836773");
  assert.equal(run.sharedFeatureChecksums.draw_image_two_stretch.fnv1a64, "2217747097984697381");
});

test("D3D12 historical merged-main rejection is preserved separately from the current-tree acceptance", () => {
  const historical = matrix.d3d12Evidence.historicalObservedWindowsRun;
  assert.equal(historical.scope, "historical-merged-main-not-current-tree");
  assert.equal(historical.headSha, "f3d0b7506622a66a8ea6f0bdf5d1a69954c45c7f");
  assert.equal(historical.runId, 50534867927);
  assert.equal(historical.jobId, 155929363640);
  assert.equal(historical.status, "passed");
  assert.equal(historical.adapter, "warp");
  assert.equal(historical.evidenceBoundary, "offscreen-warp-not-physical-desktop-L3");
  assert.equal(historical.nonClearPixelCount, 436);
  assert.equal(historical.fnv1a64, "17774717492367158877");
  assert.equal(historical.repeatBytesIdentical, true);
  for (const fixture of [
    "stroke_rect",
    "stroke_rounded_rect",
    "stroke_rounded_rect_brush_solid",
    "stroke_rounded_rect_brush_linear",
    "stroke_rounded_rect_brush_radial",
  ]) {
    assert.equal(historical.sharedFeatureChecksums[fixture], undefined);
  }
  assert.equal(matrix.d3d12Evidence.proofScene.includes("five strokes gate-rejected-cpu-fallback"), true);
  assert.ok(matrix.platforms.find(platform => platform.id === "windows").route.includes("all 19 shared fixtures passed repeat-identically"));
  assert.ok(matrix.platforms.find(platform => platform.id === "android").route.includes("native ANativeWindow presentation returned status 4"));
});

test("D3D12 bounded affine DrawImage observation records the local fixture with bounded claims", () => {
  const d3d12 = matrix.d3d12Evidence;
  assert.ok(d3d12.proofFeatures.includes("draw_image_transform"));
  assert.ok(d3d12.gateAcceptedProofFeatures.includes("draw_image_transform"));
  assert.ok(d3d12.verified.includes("d3d12-transform-image-proof"));
  assert.ok(matrix.evidenceCatalog["d3d12-transform-image-proof"]);
  const observation = d3d12.boundedTransformImageObservation;
  assert.equal(observation.status, "passed");
  assert.equal(observation.workflow, "MoUI-Sun CI");
  assert.equal(observation.runId, 53134774232);
  assert.equal(observation.jobId, 164539053064);
  assert.equal(observation.artifactId, 18400595009);
  assert.equal(observation.evidenceBoundary, "offscreen-warp-not-physical-desktop-L3");
  assert.equal(observation.fixture, "draw_image_transform");
  assert.equal(observation.nonClearPixelCount, 512);
  assert.equal(observation.fnv1a64, "17444585789374368037");
  assert.equal(observation.repeatFnv1a64, "17444585789374368037");
  assert.equal(observation.repeatBytesIdentical, true);
  assert.equal(observation.imageCount, 1);
  assert.equal(observation.slotCount, 1);
  assert.equal(observation.probeCount, 5);
  assert.equal(observation.claims.fullImageParity, false);
  assert.equal(observation.claims.fullGpuParity, false);
  assert.equal(observation.claims.hardwareGpu, false);
  assert.equal(observation.claims.physicalDesktopL3, false);
  assert.equal(observation.claims.presentMsMeasured, false);
  assert.equal(observation.claims.adrGatePassed, false);
  assert.equal(observation.claims.competitorParity, false);
  assert.equal(observation.claims.superiority, false);
  assert.equal(observation.claims.transformedTextureDraws, false);
});

test("the matrix is 17 capabilities across the six target platforms", () => {
  assert.equal(matrix.capabilities.length, 17);
  assert.deepEqual(matrix.platforms.map(platform => platform.id), PLATFORM_IDS);
  const summary = summarizeMatrix(matrix);
  assert.equal(summary.capabilities, 17);
  assert.equal(summary.platforms, 6);
  assert.equal(summary.cells, 102);
  assert.equal(
    PLATFORM_IDS.reduce(
      (total, id) => total + Object.values(summary.byPlatform[id]).reduce((a, b) => a + b, 0),
      0,
    ),
    102,
  );
});

test("the six target platforms exclude WASM/web, map observed iOS cells, and keep Android/HarmonyOS capability cells unknown", () => {
  assert.deepEqual(PLATFORM_IDS, ["macos", "ios", "windows", "android", "harmonyos", "linux"]);
  const ios = matrix.platforms.find(entry => entry.id === "ios");
  assert.equal(ios.routeStatus, "supported");
  for (const capability of matrix.capabilities) {
    assert.equal(capability.cells.ios.status, IOS_EXPECTED_STATUSES[capability.id]);
    const iosEvidence = capability.cells.ios.evidence;
    assert.ok(iosEvidence.includes(IOS_EXPECTED_EVIDENCE_IDS[capability.id]));
    assert.ok(
      iosEvidence.some(id => matrix.evidenceCatalog[id]?.kind !== "gap-audit"),
      `${capability.id}/ios must cite observed proof evidence`,
    );
    if (IOS_EXPECTED_STATUSES[capability.id] === "partial") {
      assert.ok(iosEvidence.includes("gap-ios"));
    }
  }
  const android = matrix.platforms.find(entry => entry.id === "android");
  assert.equal(android.routeStatus, "partial");
  const harmonyos = matrix.platforms.find(entry => entry.id === "harmonyos");
  assert.equal(harmonyos.routeStatus, "partial");
  for (const id of ["android", "harmonyos"]) {
    for (const capability of matrix.capabilities) {
      assert.equal(capability.cells[id].status, "unknown");
    }
  }
});

test("supported cells cite executable evidence and unknown cells cite a gap audit", () => {
  for (const capability of matrix.capabilities) {
    for (const platform of matrix.platforms) {
      const cell = capability.cells[platform.id];
      assert.ok(cell.evidence.length > 0);
      const evidence = cell.evidence.map(id => matrix.evidenceCatalog[id]);
      assert.ok(evidence.every(Boolean));
      if (cell.status === "supported" || cell.status === "partial") {
        assert.ok(
          evidence.some(entry => entry.kind !== "gap-audit"),
          `${capability.id}/${platform.id} must not claim ${cell.status} from a gap audit`,
        );
      }
      if (cell.status === "unknown") {
        assert.ok(
          evidence.some(entry => entry.kind === "gap-audit"),
          `${capability.id}/${platform.id} must identify the evidence gap`,
        );
      }
    }
  }
});

test("a supported or partial claim cannot exceed the provider catalog", () => {
  const candidate = clone();
  const shaping = candidate.capabilities.find(capability => capability.id === "TextShaping");
  shaping.cells.macos.status = "supported";
  assert.ok(
    errorsFor(candidate).some(error =>
      error.includes("TextShaping/macos cannot be supported while the catalog is partial"),
    ),
  );
});

test("an unknown cell cannot cite passing evidence without a gap audit", () => {
  const candidate = clone();
  const rect = candidate.capabilities.find(capability => capability.id === "Rect");
  rect.cells.android.evidence = ["rect-pixels"];
  assert.ok(
    errorsFor(candidate).some(error => error.includes("Rect/android is unknown without a gap-audit")),
  );
});

test("a supported cell cannot cite only a gap audit", () => {
  const candidate = clone();
  const rect = candidate.capabilities.find(capability => capability.id === "Rect");
  rect.cells.macos.evidence = ["gap-ios"];
  assert.ok(
    errorsFor(candidate).some(error =>
      error.includes("Rect/macos is supported but cites only a gap audit"),
    ),
  );
});

test("the validator rejects an invalid status", () => {
  const candidate = clone();
  const rect = candidate.capabilities.find(capability => capability.id === "Rect");
  rect.cells.linux.status = "optimistic";
  assert.ok(errorsFor(candidate).some(error => error.includes("has invalid status optimistic")));
});

test("the validator rejects a missing platform cell", () => {
  const candidate = clone();
  const rect = candidate.capabilities.find(capability => capability.id === "Rect");
  delete rect.cells.windows;
  assert.ok(errorsFor(candidate).some(error => error.includes("Rect is missing platform cell windows")));
});

test("the validator rejects duplicate capability rows and unknown evidence refs", () => {
  const duplicate = clone();
  duplicate.capabilities.push(structuredClone(duplicate.capabilities[0]));
  assert.ok(errorsFor(duplicate).some(error => error.includes("duplicate ids")));

  const badEvidence = clone();
  badEvidence.capabilities[0].cells.linux.evidence = ["does-not-exist"];
  assert.ok(errorsFor(badEvidence).some(error => error.includes("cites unknown evidence does-not-exist")));
});

test("the generated markdown table has one row per capability and one column per platform", () => {
  const markdown = matrixMarkdown(matrix);
  const rows = markdown.split("\n");
  assert.equal(rows.length, matrix.capabilities.length + 2);
  for (const platform of matrix.platforms) {
    assert.ok(rows[0].includes(platform.label));
  }
});
