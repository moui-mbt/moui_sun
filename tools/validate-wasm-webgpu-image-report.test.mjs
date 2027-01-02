#!/usr/bin/env node

import assert from "node:assert/strict";
import test from "node:test";

import {
  CLAIM_KEYS,
  EXPECTED_CPU_CHECKSUM,
  EXPECTED_IMAGE_PIXEL_COUNT,
  EXPECTED_NON_CLEAR_PIXEL_COUNT,
  EXPECTED_PROBE_POINTS,
  EXPECTED_RGBA_BYTE_COUNT,
  EXPECTED_TEXTURE_BYTE_COUNT,
  EXPECTED_TEXTURE_UPLOAD_BYTE_COUNT,
  UNAVAILABLE_STAGES,
  analyzeImageReadback,
  compareRepeatWasmWebGpuImageReports,
  expectedReferenceBytes,
  fnv1a64,
  validateWasmWebGpuImageReport,
} from "./validate-wasm-webgpu-image-report.mjs";
import {
  failedImageReport,
  imageFixtureBytes,
  passedImageReport,
  skippedImageReport,
  unavailableImageReport,
  verifyImageFixtureContracts,
} from "../tests/wasm_webgpu_geometry_probe/image-report-fixtures.mjs";

const clone = report => structuredClone(report);
const validate = report => validateWasmWebGpuImageReport(report);
const errorsFor = report => validate(report).errors;
const hasError = (report, fragment) =>
  errorsFor(report).some(error => error.includes(fragment));
const tamperReadback = (
  report,
  offset,
  delta = 1,
  recomputeChecksum = true,
) => {
  const bytes = Buffer.from(report.readback.bytesBase64, "base64");
  bytes[offset] = (bytes[offset] + delta) % 256;
  report.readback.bytesBase64 = bytes.toString("base64");
  if (recomputeChecksum) report.readback.checksum = fnv1a64(bytes);
  report.presentation.domReadbackBase64 = bytes.toString("base64");
  report.presentation.domReadbackChecksum = fnv1a64(bytes);
  return bytes;
};

test("validator accepts exact image parity, honest unavailable stages, SKIP, and fixture totals", () => {
  const passed = passedImageReport();
  assert.equal(validate(passed).valid, true, errorsFor(passed).join("; "));
  assert.equal(passed.readbackParity.imageParity, "exact");
  assert.equal(passed.readbackParity.checksumMatches, true);
  assert.equal(passed.readbackParity.readbackMatchesCpu, true);
  assert.equal(passed.readbackParity.imageMaxDelta, 0);
  assert.equal(passed.reference.probes.length, 9);
  assert.deepEqual(
    passed.reference.probes.map(probe => probe.kind),
    ["background", "background", "background", "image-draw", "image-draw", "image-draw", "image-draw", "image-draw", "image-draw"],
  );
  assert.equal(UNAVAILABLE_STAGES.length, 19);
  for (const stage of UNAVAILABLE_STAGES) {
    const report = unavailableImageReport(stage);
    const result = validate(report);
    assert.equal(result.valid, true, `${stage}: ${result.errors.join("; ")}`);
    assert.equal(result.status, "unavailable");
  }
  const skipped = skippedImageReport();
  assert.equal(validate(skipped).valid, true, errorsFor(skipped).join("; "));
  const contracts = verifyImageFixtureContracts();
  assert.equal(contracts.checksum, EXPECTED_CPU_CHECKSUM);
  assert.equal(
    EXPECTED_CPU_CHECKSUM,
    fnv1a64(expectedReferenceBytes()),
  );
  assert.equal(
    fnv1a64(imageFixtureBytes()),
    EXPECTED_CPU_CHECKSUM,
  );
  assert.deepEqual(contracts, {
    checksum: EXPECTED_CPU_CHECKSUM,
    nonClearPixelCount: 256,
    imagePixelCount: 256,
    textureByteCount: 1024,
    textureUploadByteCount: 4096,
  });
  assert.equal(EXPECTED_RGBA_BYTE_COUNT, 12288);
  assert.equal(EXPECTED_PROBE_POINTS.length, 9);
});

test("validator rejects failed/unknown statuses and missing or malformed base fields", () => {
  const failed = failedImageReport("probe crashed");
  assert.equal(validate(failed).valid, false);
  assert.ok(
    hasError(failed, "failed WebGPU image probe reports are rejected"),
  );
  const unknown = clone(passedImageReport());
  unknown.status = "exploded";
  assert.equal(validate(unknown).valid, false);
  assert.ok(hasError(unknown, "report.status must be"));

  for (const [name, mutate, token] of [
    ["missing kind", report => delete report.kind, "report.kind"],
    ["wrong schema", report => (report.schemaVersion = 2), "report.schemaVersion"],
    ["wrong boundary", report => (report.evidenceBoundary = "bounded"), "report.evidenceBoundary"],
    ["malformed date", report => (report.generatedAt = "yesterday"), "report.generatedAt"],
    ["wrong probe", report => (report.probe = "other"), "report.probe"],
    ["wrong scene", report => (report.scene = "other"), "report.scene"],
    ["wrong target", report => (report.target = "native"), "report.target"],
    ["missing sceneSize", report => delete report.sceneSize, "report.sceneSize"],
    ["wrong pixel count", report => (report.pixelCount = 3071), "report.pixelCount"],
    ["wrong rgba count", report => (report.rgbaByteCount = 12289), "report.rgbaByteCount"],
    ["wrong row bytes", report => (report.rowBytes = 512), "report.rowBytes"],
    ["missing browser", report => delete report.browser, "report.browser"],
    ["missing claims", report => delete report.claims, "report.claims"],
    ["wrong claim scope", report => (report.claimsScope = "other"), "report.claimsScope"],
    ["missing canonical path", report => delete report.paths.shader, "report.paths.shader"],
    ["wrong canonical path", report => (report.paths.fixture = "elsewhere"), "report.paths.fixture"],
  ]) {
    const report = clone(passedImageReport());
    mutate(report);
    assert.equal(validate(report).valid, false, `${name}: ${errorsFor(report).join("; ")}`);
    assert.ok(hasError(report, token), `${name} must report ${token}`);
  }

  const missingClaimKey = clone(passedImageReport());
  delete missingClaimKey.claims.timing;
  assert.equal(validate(missingClaimKey).valid, false);
  assert.ok(hasError(missingClaimKey, "report.claims must contain exactly"));
});

test("validator rejects CPU-frame upload, non-nearest sampling, bind-group lies, and geometry masquerades", () => {
  const mutations = [
    ["shader CPU-frame upload", report => (report.image.shader.cpuFrameTextureUpload = true), "report.image.shader.cpuFrameTextureUpload"],
    ["shader not a texture sampler", report => (report.image.shader.textureSamplerShader = false), "report.image.shader.textureSamplerShader"],
    ["wrong sample-level count", report => (report.image.shader.textureSampleLevelCalls = 0), "report.image.shader.textureSampleLevelCalls"],
    ["fullscreen quad shader", report => (report.image.shader.fullscreenQuadShader = true), "report.image.shader.fullscreenQuadShader"],
    ["input texture not uploaded", report => (report.image.inputTexture.uploaded = false), "report.image.inputTexture.uploaded"],
    ["CPU-frame input texture", report => (report.image.inputTexture.cpuFrameTextureUpload = true), "report.image.inputTexture.cpuFrameTextureUpload"],
    ["CPU-frame uploads counter", report => (report.image.inputTexture.cpuFrameTextureUploads = 1), "report.image.inputTexture.cpuFrameTextureUploads"],
    ["CPU-frame global counter", report => (report.image.counters.cpuFrameTextureUploads = 1), "report.image.counters.cpuFrameTextureUploads"],
    ["zero writeTexture", report => (report.image.counters.writeTextureCalls = 0), "report.image.counters.writeTextureCalls"],
    ["zero texture upload", report => (report.image.counters.textureUploadCalls = 0), "report.image.counters.textureUploadCalls"],
    ["linear sampler", report => (report.image.sampler.magFilter = "linear"), "report.image.sampler.magFilter"],
    ["sampler filtering lie", report => (report.image.sampler.nearestFiltering = false), "report.image.sampler.nearestFiltering"],
    ["zero samplers", report => (report.image.counters.samplerCreates = 0), "report.image.counters.samplerCreates"],
    ["zero bind groups", report => (report.image.counters.bindGroupCreates = 0), "report.image.counters.bindGroupCreates"],
    ["bind group layout lie", report => (report.image.bindGroup.layout = "explicit"), "report.image.bindGroup.layout"],
    ["wrong bind resource kind", report => (report.image.bindGroup.entries[0].resourceKind = "sampler"), "report.image.bindGroup.entries[0].resourceKind"],
    ["image draw counter zero", report => (report.image.counters.imageDrawCalls = 0), "report.image.counters.imageDrawCalls"],
    ["render imageDrawCalls lie", report => (report.image.render.imageDrawCalls = 2), "report.image.render.imageDrawCalls"],
    ["geometry-only masquerade", report => (report.image.render.geometryOnly = true), "report.image.render.geometryOnly"],
    ["not image draw only", report => (report.image.render.imageDrawOnly = false), "report.image.render.imageDrawOnly"],
    ["texel source masquerade", report => (report.image.render.texelSource = "vertex-index-rasterized-geometry"), "report.image.render.texelSource"],
    ["fullscreen quad render", report => (report.image.render.fullscreenQuad = true), "report.image.render.fullscreenQuad"],
  ];
  for (const [name, mutate, token] of mutations) {
    const report = clone(passedImageReport());
    mutate(report);
    assert.equal(validate(report).valid, false, `${name}: ${errorsFor(report).join("; ")}`);
    assert.ok(hasError(report, token), `${name} must report ${token}`);
  }
});

test("validator rejects missing image sections, draw/copy/readback evidence, and wrong cleanup counters", () => {
  for (const section of [
    "shader",
    "buffers",
    "inputTexture",
    "outputTexture",
    "sampler",
    "bindGroup",
    "render",
    "copy",
    "counters",
    "cleanup",
  ]) {
    const report = clone(passedImageReport());
    delete report.image[section];
    assert.equal(validate(report).valid, false, `missing image.${section}`);
  }
  for (const key of [
    "renderPasses",
    "drawCalls",
    "drawIndexedCalls",
    "imageDrawCalls",
    "draws",
  ]) {
    const report = clone(passedImageReport());
    delete report.image.render[key];
    assert.equal(validate(report).valid, false, `missing render.${key}`);
  }
  const noCopy = clone(passedImageReport());
  noCopy.image.copy.copyOperations = 0;
  noCopy.image.counters.copyOperations = 0;
  assert.equal(validate(noCopy).valid, false);
  assert.ok(hasError(noCopy, "report.image.copy.copyOperations"));
  const noReadback = clone(passedImageReport());
  delete noReadback.readback;
  assert.equal(validate(noReadback).valid, false);
  const noPresentation = clone(passedImageReport());
  delete noPresentation.presentation;
  assert.equal(validate(noPresentation).valid, false);
  const noReference = clone(passedImageReport());
  delete noReference.reference;
  assert.equal(validate(noReference).valid, false);
  const cleanupWarnings = clone(passedImageReport());
  cleanupWarnings.image.cleanup.warnings = ["destroy failed"];
  assert.equal(validate(cleanupWarnings).valid, false);
  assert.ok(hasError(cleanupWarnings, "report.image.cleanup.warnings"));
  const cleanupCounts = clone(passedImageReport());
  cleanupCounts.image.cleanup.destroyedBuffers = 2;
  cleanupCounts.image.cleanup.destroyedTextures = 1;
  cleanupCounts.image.cleanup.destroyedDevices = 0;
  cleanupCounts.image.counters.destroyedBuffers = 2;
  cleanupCounts.image.counters.destroyedTextures = 1;
  cleanupCounts.image.counters.destroyedDevices = 0;
  assert.equal(validate(cleanupCounts).valid, false);
  assert.ok(hasError(cleanupCounts, "report.image.cleanup.destroyedBuffers"));
  for (const ref of [
    "pipelineReferencesReleased",
    "shaderModuleReferencesReleased",
    "samplerReferencesReleased",
    "bindGroupReferencesReleased",
  ]) {
    const report = clone(passedImageReport());
    report.image.cleanup[ref] = false;
    assert.equal(validate(report).valid, false, ref);
  }
});

test("validator rejects fabricated readback checksums, lengths, base64, parity deltas, and exact-pass lies", () => {
  assert.deepEqual(
    [...imageFixtureBytes()],
    [...expectedReferenceBytes()],
  );
  const wrongChecksum = clone(passedImageReport());
  wrongChecksum.readback.checksum = "1";
  assert.equal(validate(wrongChecksum).valid, false);
  assert.ok(hasError(wrongChecksum, "report.readback.checksum"));

  const shortReadback = clone(passedImageReport());
  shortReadback.readback.byteCount = 6144;
  shortReadback.readback.bytesRead = 6144;
  shortReadback.readback.byteLength = 6144;
  shortReadback.readback.bytesBase64 = Buffer.from(
    expectedReferenceBytes().slice(0, 6144),
  ).toString("base64");
  assert.equal(validate(shortReadback).valid, false);
  assert.ok(hasError(shortReadback, "report.readback.byteCount must be 12288"));
  assert.ok(hasError(shortReadback, "must decode to 12288 bytes"));

  const nonCanonical = clone(passedImageReport());
  nonCanonical.readback.bytesBase64 = `${nonCanonical.readback.bytesBase64}\n`;
  assert.equal(validate(nonCanonical).valid, false);
  assert.ok(hasError(nonCanonical, "bytesBase64 must be canonical base64"));

  const staleChecksum = clone(passedImageReport());
  tamperReadback(staleChecksum, 0, 1, false);
  assert.equal(validate(staleChecksum).valid, false);
  assert.ok(hasError(staleChecksum, "report.readback.checksum must equal"));

  const staleParity = clone(passedImageReport());
  tamperReadback(staleParity, (12 * 64 + 16) * 4, 1, true);
  assert.equal(validate(staleParity).valid, false);
  assert.ok(hasError(staleParity, "report.readbackParity.imageExact"));
  assert.ok(hasError(staleParity, "report.readbackParity.imageMaxDelta"));

  const mutatedImage = clone(passedImageReport());
  const offset = (12 * 64 + 16) * 4;
  const bytes = tamperReadback(mutatedImage, offset, 1, true);
  mutatedImage.readbackParity = analyzeImageReadback(bytes);
  assert.equal(mutatedImage.readbackParity.imageParity, "partial");
  assert.equal(mutatedImage.readbackParity.imageMaxDelta, 1);
  assert.equal(mutatedImage.readbackParity.checksumMatches, false);
  assert.equal(validate(mutatedImage).valid, false);
  assert.ok(
    hasError(
      mutatedImage,
      "requires exact byte equality with the CPU reference, zero max channel delta",
    ),
  );

  const fabricatedExact = clone(mutatedImage);
  fabricatedExact.readbackParity.imageExact = true;
  fabricatedExact.readbackParity.imageMaxDelta = 0;
  fabricatedExact.readbackParity.imageParity = "exact";
  fabricatedExact.readbackParity.checksumMatches = true;
  fabricatedExact.readbackParity.readbackMatchesCpu = true;
  assert.equal(validate(fabricatedExact).valid, false);
  assert.ok(hasError(fabricatedExact, "report.readbackParity.imageExact"));
  assert.ok(hasError(fabricatedExact, "report.readbackParity.imageParity"));

  const wrongProbe = clone(passedImageReport());
  wrongProbe.readbackParity.probes[3].actualRgba[0] = 0;
  wrongProbe.readbackParity.probes[3].matches = false;
  assert.equal(validate(wrongProbe).valid, false);
  assert.ok(
    hasError(wrongProbe, "report.readbackParity.probes[3].actualRgba"),
  );
});

test("validator rejects wrong texture upload dimensions, buffer layout, sampler descriptor, and output metadata", () => {
  const mutations = [
    ["texture width", report => (report.image.inputTexture.width = 8), "report.image.inputTexture.width"],
    ["texture height", report => (report.image.inputTexture.height = 8), "report.image.inputTexture.height"],
    ["texture label", report => (report.image.inputTexture.label = "other"), "report.image.inputTexture.label"],
    ["texture format", report => (report.image.inputTexture.format = "bgra8unorm"), "report.image.inputTexture.format"],
    ["texture usage", report => (report.image.inputTexture.usage = 7), "report.image.inputTexture.usage"],
    ["source byte count", report => (report.image.inputTexture.sourceByteCount = 1023), "report.image.inputTexture.sourceByteCount"],
    ["upload byte count", report => (report.image.inputTexture.uploadByteCount = 1024), "report.image.inputTexture.uploadByteCount"],
    ["upload bytes per row", report => (report.image.inputTexture.uploadBytesPerRow = 512), "report.image.inputTexture.uploadBytesPerRow"],
    ["upload rows", report => (report.image.inputTexture.uploadRows = 12), "report.image.inputTexture.uploadRows"],
    ["zero writeTexture calls", report => (report.image.inputTexture.writeTextureCalls = 0), "report.image.inputTexture.writeTextureCalls"],
    ["zero textureUpload calls", report => (report.image.inputTexture.textureUploadCalls = 0), "report.image.inputTexture.textureUploadCalls"],
    ["wrong output label", report => (report.image.outputTexture.label = "other"), "report.image.outputTexture.label"],
    ["wrong output width", report => (report.image.outputTexture.width = 16), "report.image.outputTexture.width"],
    ["wrong output format", report => (report.image.outputTexture.format = "rgba16float"), "report.image.outputTexture.format"],
    ["wrong output usage", report => (report.image.outputTexture.usage = 9), "report.image.outputTexture.usage"],
    ["wrong vertex byte length", report => (report.image.buffers.vertex.byteLength = 128), "report.image.buffers.vertex.byteLength"],
    ["wrong vertex stride", report => (report.image.buffers.vertex.stride = 32), "report.image.buffers.vertex.stride"],
    ["wrong vertex usage", report => (report.image.buffers.vertex.usage = 8), "report.image.buffers.vertex.usage"],
    ["wrong vertex attribute offset", report => (report.image.buffers.vertex.attributes[1].offset = 16), "report.image.buffers.vertex.attributes[1]"],
    ["wrong vertex attribute format", report => (report.image.buffers.vertex.attributes[0].format = "float32x4"), "report.image.buffers.vertex.attributes[0]"],
    ["wrong index byte length", report => (report.image.buffers.index.byteLength = 20), "report.image.buffers.index.byteLength"],
    ["wrong index format", report => (report.image.buffers.index.format = "uint16"), "report.image.buffers.index.format"],
    ["wrong readback usage", report => (report.image.buffers.readback.usage = 8), "report.image.buffers.readback.usage"],
    ["wrong sampler label", report => (report.image.sampler.label = "other"), "report.image.sampler.label"],
    ["wrong sampler address U", report => (report.image.sampler.addressModeU = "repeat"), "report.image.sampler.addressModeU"],
    ["wrong sampler mipmap", report => (report.image.sampler.descriptor.mipmapFilter = "linear"), "report.image.sampler.descriptor.mipmapFilter"],
    ["wrong sampler create count", report => (report.image.sampler.samplerCreates = 2), "report.image.sampler.samplerCreates"],
    ["wrong bind entries count", report => report.image.bindGroup.entries.pop(), "report.image.bindGroup.entries"],
    ["wrong bind sampler label", report => (report.image.bindGroup.entries[1].samplerLabel = "other"), "report.image.bindGroup.entries[1].samplerLabel"],
    ["wrong vertex count", report => (report.image.render.vertexCount = 3), "report.image.render.vertexCount"],
    ["wrong index count", report => (report.image.render.indexCount = 12), "report.image.render.indexCount"],
    ["wrong draw record", report => (report.image.render.draws[0].firstIndex = 6), "report.image.render.draws[0]"],
    ["wrong clear background", report => (report.image.render.clearBackground[0] = 0), "report.image.render.clearBackground"],
    ["wrong copy bytesPerRow", report => (report.image.copy.bytesPerRow = 2048), "report.image.copy.bytesPerRow"],
    ["wrong copy rows", report => (report.image.copy.rowsPerImage = 16), "report.image.copy.rowsPerImage"],
    ["wrong copy buffer size", report => (report.image.copy.bufferSize = 1024), "report.image.copy.bufferSize"],
  ];
  for (const [name, mutate, token] of mutations) {
    const report = clone(passedImageReport());
    mutate(report);
    assert.equal(validate(report).valid, false, `${name}: ${errorsFor(report).join("; ")}`);
    assert.ok(hasError(report, token), `${name} must report ${token}`);
  }
  assert.equal(EXPECTED_TEXTURE_BYTE_COUNT, 1024);
  assert.equal(EXPECTED_TEXTURE_UPLOAD_BYTE_COUNT, 4096);
});

test("validator rejects mismatched or fake DOM Canvas2D presentation", () => {
  const mutationCases = [
    ["fake canvas", report => (report.presentation.fakeCanvas = true), "fakeCanvas"],
    ["DOM canvas missing", report => (report.presentation.domCanvas = false), "domCanvas"],
    ["wrong canvas ID", report => (report.presentation.canvasId = "sun-wasm-webgpu-geometry"), "canvasId"],
    ["wrong presentation route", report => (report.presentation.route = "fake-canvas"), "report.presentation.route"],
    ["present count zero", report => (report.presentation.presentCalls = 0), "presentCalls"],
    ["presented mismatch flag", report => (report.presentation.presentedMatchesDomReadback = false), "presentedMatchesDomReadback"],
    ["wrong DOM readback byte length", report => (report.presentation.domReadbackByteLength = 6144), "domReadbackByteLength"],
    ["wrong DOM checksum", report => (report.presentation.domReadbackChecksum = "1"), "domReadbackChecksum"],
    ["fake canvas tag", report => (report.presentation.canvas.tagName = "DIV"), "tagName"],
    ["canvas not in DOM", report => (report.presentation.canvas.inDom = false), "inDom"],
    ["wrong canvas width", report => (report.presentation.canvas.width = 128), "width/height"],
    ["wrong putImageData count", report => (report.presentation.canvas.putImageDataCalls = 0), "putImageDataCalls"],
    ["wrong getImageData count", report => (report.presentation.canvas.getImageDataCalls = 2), "getImageDataCalls"],
  ];
  for (const [name, mutate, token] of mutationCases) {
    const report = clone(passedImageReport());
    mutate(report);
    assert.equal(validate(report).valid, false, `${name}: ${errorsFor(report).join("; ")}`);
    assert.ok(hasError(report, token), `${name} must report ${token}`);
  }
  const domDelta = clone(passedImageReport());
  const domBytes = Buffer.from(domDelta.presentation.domReadbackBase64, "base64");
  domBytes[0] = (domBytes[0] + 1) % 256;
  domDelta.presentation.domReadbackBase64 = domBytes.toString("base64");
  domDelta.presentation.domReadbackChecksum = fnv1a64(domBytes);
  assert.equal(validate(domDelta).valid, false);
  assert.ok(hasError(domDelta, "byte-identical to both"));
});

test("validator rejects fabricated success markers, overbroad claims, and wrong route execution markers", () => {
  const fake = clone(passedImageReport());
  fake.fakeAdapter = true;
  assert.equal(validate(fake).valid, false);
  assert.ok(hasError(fake, "fake, fabricated, simulated"));
  const simulated = clone(passedImageReport());
  simulated.image.simulatedReadback = { ok: true };
  assert.equal(validate(simulated).valid, false);
  assert.ok(hasError(simulated, "mock"));

  for (const key of CLAIM_KEYS) {
    const report = clone(passedImageReport());
    report.claims[key] = true;
    assert.equal(validate(report).valid, false, key);
    assert.ok(hasError(report, `report.claims.${key} must be false`));
  }
  const hardware = clone(passedImageReport());
  hardware.hardwareGpu = true;
  assert.equal(validate(hardware).valid, false);
  assert.ok(
    hasError(hardware, "must not claim full Sun WebGPU rendering, hardware GPU"),
  );
  const broadText = clone(passedImageReport());
  broadText.adapter.info.description = "hardware GPU SwiftShader emulator";
  assert.equal(validate(broadText).valid, false);
  assert.ok(hasError(broadText, "must not claim hardware GPU"));
  const performance = clone(passedImageReport());
  performance.presentation.route = "DOM Canvas2D performance route";
  assert.equal(validate(performance).valid, false);
  assert.ok(hasError(performance, "must not claim timing/performance"));
  const parity = clone(passedImageReport());
  parity.unavailableReason = "full image parity achieved";
  assert.equal(validate(parity).valid, false);
  assert.ok(hasError(parity, "must not claim parity"));

  const routeMutations = [
    ["passed route code", report => (report.routes.routeCode = 2)],
    ["passed route name", report => (report.routes.routeName = "fallback-canvas2d")],
    ["passed failure stage", report => (report.routes.failureStage = 19)],
    ["passed platform observed false", report => (report.routes.platformRouteObserved = false)],
    ["passed present observed false", report => (report.routes.presentRouteObserved = false)],
    ["passed fallback observed true", report => (report.routes.fallbackRouteObserved = true)],
    ["passed platform route", report => (report.routes.platformRoute = null)],
    ["passed present route", report => (report.routes.presentRoute = null)],
    ["passed fallback route", report => (report.routes.fallbackRoute = PLATFORM_FALLBACK)],
  ];
  for (const [name, mutate] of routeMutations) {
    const report = clone(passedImageReport());
    mutate(report);
    assert.equal(validate(report).valid, false, name);
    assert.ok(hasError(report, "report.routes"), name);
  }
});

const PLATFORM_FALLBACK =
  "WebHostSurface -> WebCpuRenderer -> Canvas2D putImageData/getImageData";

test("validator rejects wrong reference probes, counts, texture metadata, and checksum confusion", () => {
  const mutations = [
    ["reference checksum", report => (report.reference.checksum = "1"), "report.reference.checksum"],
    ["reference pixel count", report => (report.reference.pixelCount = 12288), "report.reference.pixelCount"],
    ["reference byte count", report => (report.reference.rgbaByteCount = 1024), "report.reference.rgbaByteCount"],
    ["reference row bytes", report => (report.reference.rowBytes = 512), "report.reference.rowBytes"],
    ["reference non-clear count", report => (report.reference.nonClearPixelCount = 3072), "report.reference.nonClearPixelCount"],
    ["reference image count", report => (report.reference.imagePixelCount = 512), "report.reference.imagePixelCount"],
    ["reference texture width", report => (report.reference.textureWidth = 8), "report.reference.textureWidth"],
    ["reference texture height", report => (report.reference.textureHeight = 8), "report.reference.textureHeight"],
    ["reference texture bytes", report => (report.reference.textureByteCount = 4096), "report.reference.textureByteCount"],
    ["reference probe label", report => (report.reference.probes[3].label = "other"), "report.reference.probes[3]"],
    ["reference probe coordinates", report => (report.reference.probes[3].x = 15), "report.reference.probes[3]"],
    ["reference probe kind swapped", report => (report.reference.probes[3].kind = "background"), "report.reference.probes[3]"],
    ["reference probe rgba", report => (report.reference.probes[3].rgba[0] = 0), "report.reference.probes[3].rgba"],
    ["missing reference probe", report => report.reference.probes.pop(), "report.reference.probes"],
  ];
  for (const [name, mutate, token] of mutations) {
    const report = clone(passedImageReport());
    mutate(report);
    assert.equal(validate(report).valid, false, `${name}: ${errorsFor(report).join("; ")}`);
    assert.ok(hasError(report, token), `${name} must report ${token}`);
  }
  const cpuChecksum =
    "15469735122773431621";
  assert.equal(EXPECTED_CPU_CHECKSUM, cpuChecksum);
});

test("validator rejects fabricated unavailable successes and wrong fallback bytes", () => {
  const passedField = clone(unavailableImageReport("textureUpload"));
  passedField.image = passedImageReport().image;
  assert.equal(validate(passedField).valid, false);
  assert.ok(hasError(passedField, "unavailable probe must not include report.image"));
  const passedReadback = clone(unavailableImageReport("sampler"));
  passedReadback.readback = passedImageReport().readback;
  assert.equal(validate(passedReadback).valid, false);
  assert.ok(hasError(passedReadback, "report.readback"));

  for (const stage of ["textureUpload", "sampler", "bindGroup", "imageDraw"]) {
    const report = unavailableImageReport(stage);
    const fallbackBytes = Buffer.from(
      report.fallbackPresentation.presentedBase64,
      "base64",
    );
    fallbackBytes[0] = (fallbackBytes[0] + 1) % 256;
    report.fallbackPresentation.presentedBase64 =
      fallbackBytes.toString("base64");
    report.fallbackPresentation.domReadbackBase64 =
      fallbackBytes.toString("base64");
    report.fallbackPresentation.presentedChecksum = fnv1a64(fallbackBytes);
    report.fallbackPresentation.domReadbackChecksum = fnv1a64(fallbackBytes);
    assert.equal(validate(report).valid, false, stage);
    assert.ok(hasError(report, "byte-identical to the deterministic Sun CPU reference image-draw frame"));
  }

  const fakeFallback = clone(unavailableImageReport("present"));
  fakeFallback.fallbackPresentation.fakeCanvas = true;
  assert.equal(validate(fakeFallback).valid, false);
  const wrongChecksum = clone(unavailableImageReport("checksum"));
  wrongChecksum.fallbackPresentation.presentedChecksum = "1";
  assert.equal(validate(wrongChecksum).valid, false);
  const wrongCount = clone(unavailableImageReport("checksum"));
  wrongCount.fallbackPresentation.presentCount = 2;
  assert.equal(validate(wrongCount).valid, false);
  const fakeCanvas = clone(unavailableImageReport("checksum"));
  fakeCanvas.fallbackPresentation.canvas.domCanvas = false;
  assert.equal(validate(fakeCanvas).valid, false);
  const unmappedFallback = clone(unavailableImageReport("map"));
  unmappedFallback.fallbackPresentation.domReadbackBase64 = null;
  assert.equal(validate(unmappedFallback).valid, false);

  const failedFallback = unavailableImageReport("fallbackPresent");
  assert.equal(validate(failedFallback).valid, true, errorsFor(failedFallback).join("; "));
  failedFallback.fallbackPresentation.presented = true;
  failedFallback.fallbackPresentation.presentCount = 1;
  assert.equal(validate(failedFallback).valid, false);
});

test("validator rejects wrong unavailable stage observation state, counters, adapter, and reason", () => {
  const wrongRoutes = clone(unavailableImageReport("textureUpload"));
  wrongRoutes.routes.routeCode = 3;
  assert.equal(validate(wrongRoutes).valid, false);
  const wrongFailureCode = clone(unavailableImageReport("imageDraw"));
  wrongFailureCode.routes.failureStage = 9;
  assert.equal(validate(wrongFailureCode).valid, false);
  const wrongRouteName = clone(unavailableImageReport("sampler"));
  wrongRouteName.routes.routeName = "failed";
  assert.equal(validate(wrongRouteName).valid, false);
  const claimsPlatform = clone(unavailableImageReport("bindGroup"));
  claimsPlatform.routes.platformRouteObserved = true;
  assert.equal(validate(claimsPlatform).valid, false);
  const claimsPresent = clone(unavailableImageReport("imageDraw"));
  claimsPresent.routes.presentRouteObserved = true;
  assert.equal(validate(claimsPresent).valid, false);
  const claimsFallback = clone(unavailableImageReport("imageDraw"));
  claimsFallback.routes.fallbackRouteObserved = false;
  assert.equal(validate(claimsFallback).valid, false);

  const counterCases = [
    ["present call on fail", report => (report.observedCounters.presentCalls = 1), "presentCalls"],
    ["CPU-frame upload on fail", report => (report.observedCounters.cpuFrameTextureUploads = 1), "cpuFrameTextureUploads"],
    ["cleanup missing", report => (report.observedCounters.cleanupCalls = 0), "cleanupCalls"],
    ["two texture uploads", report => (report.observedCounters.textureUploadCalls = 2), "textureUploadCalls"],
    ["two samplers", report => (report.observedCounters.samplerCreates = 2), "samplerCreates"],
    ["two bind groups", report => (report.observedCounters.bindGroupCreates = 2), "bindGroupCreates"],
    ["image draw exceeds draw", report => {
      report.observedCounters.drawCalls = 0;
      report.observedCounters.imageDrawCalls = 1;
    }, "imageDrawCalls"],
    ["destroyed buffers exceed creates", report => {
      report.observedCounters.bufferCreates = 0;
      report.observedCounters.destroyedBuffers = 1;
    }, "destroyedBuffers"],
    ["destroyed textures exceed creates", report => {
      report.observedCounters.textureCreates = 0;
      report.observedCounters.destroyedTextures = 1;
    }, "destroyedTextures"],
    ["destroyed devices exceed one", report => (report.observedCounters.destroyedDevices = 2), "destroyedDevices"],
    ["negative write count", report => (report.observedCounters.writeBufferCalls = -1), "writeBufferCalls"],
    ["extra counter", report => (report.observedCounters.extra = 1), "must contain exactly"],
    ["missing counter", report => delete report.observedCounters.imageDrawCalls, "must contain exactly"],
  ];
  for (const [name, mutate, token] of counterCases) {
    const report = clone(unavailableImageReport("imageDraw"));
    mutate(report);
    assert.equal(validate(report).valid, false, `${name}: ${errorsFor(report).join("; ")}`);
    assert.ok(hasError(report, token), `${name} must report ${token}`);
  }

  const wrongReason = clone(unavailableImageReport("textureUpload"));
  wrongReason.unavailableReason = "an unrelated failure happened before the bounded route could proceed";
  assert.equal(validate(wrongReason).valid, false);
  assert.ok(hasError(wrongReason, "must identify that failed stage or operation"));
  const shortReason = clone(unavailableImageReport("sampler"));
  shortReason.unavailableReason = "sampler";
  assert.equal(validate(shortReason).valid, false);
  assert.ok(hasError(shortReason, "exact fail-closed reason"));

  const wrongPage = clone(unavailableImageReport("imageDraw"));
  wrongPage.page.hasGpu = false;
  wrongPage.page.gpuType = "undefined";
  assert.equal(validate(wrongPage).valid, false);
  const wrongDevice = clone(unavailableImageReport("imageDraw"));
  wrongDevice.device.queuePresent = false;
  assert.equal(validate(wrongDevice).valid, false);
  const wrongAdapter = clone(unavailableImageReport("sampler"));
  wrongAdapter.adapter.info.vendor = "nvidia";
  assert.equal(validate(wrongAdapter).valid, false);
  assert.ok(hasError(wrongAdapter, "vendor must be \"google\""));
  const wrongAttempts = clone(unavailableImageReport("bindGroup"));
  wrongAttempts.attempts[0].adapterFound = false;
  assert.equal(validate(wrongAttempts).valid, false);
  const noAttempts = clone(unavailableImageReport("navigator.gpu"));
  noAttempts.attempts = [{ powerPreference: "default", adapterFound: false, error: null }];
  assert.equal(validate(noAttempts).valid, false);
  const leakedAdapter = clone(unavailableImageReport("navigator.gpu"));
  leakedAdapter.adapter = { found: false };
  assert.equal(validate(leakedAdapter).valid, false);
});

test("validator rejects skipped reports with observations, non-null browser evidence, and fabricated GPU facts", () => {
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
    const report = clone(skippedImageReport());
    report[field] = field.startsWith("unavailable") ? "x" : {};
    assert.equal(validate(report).valid, false, `skipped must reject ${field}`);
  }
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
    const report = clone(skippedImageReport());
    report.browser[key] = key === "launchArgs" ? ["--headless=new"] : "fabricated";
    assert.equal(validate(report).valid, false, `skipped browser.${key}`);
  }
  const launched = clone(skippedImageReport());
  launched.browser.headless = true;
  launched.browser.remoteDebugging = true;
  assert.equal(validate(launched).valid, false);
  const missingSearch = clone(skippedImageReport());
  missingSearch.browser.searched = ["chrome"];
  assert.equal(validate(missingSearch).valid, false);
  const wrongSkipCode = clone(skippedImageReport());
  wrongSkipCode.skipCode = "passed";
  assert.equal(validate(wrongSkipCode).valid, false);
  const wrongReason = clone(skippedImageReport());
  wrongReason.skipReason = "the browser was unavailable for a reason with enough words to pass length only";
  assert.equal(validate(wrongReason).valid, false);
  const fabricatedSkip = clone(skippedImageReport());
  fabricatedSkip.probe = "fake";
  assert.equal(validate(fabricatedSkip).valid, false);
});

test("repeat comparator ignores only declared volatile fields and rejects evidence drift", () => {
  const primary = passedImageReport();
  const repeat = clone(primary);
  repeat.generatedAt = "2026-01-02T01:00:00.000Z";
  repeat.browser.remoteDebuggingPort = 35680;
  repeat.browser.diagnostics = "different diagnostics";
  assert.equal(
    compareRepeatWasmWebGpuImageReports(primary, repeat).valid,
    true,
    compareRepeatWasmWebGpuImageReports(primary, repeat).errors.join("; "),
  );

  const counterDrift = clone(repeat);
  counterDrift.image.counters.imageDrawCalls = 0;
  const counterComparison = compareRepeatWasmWebGpuImageReports(primary, counterDrift);
  assert.equal(counterComparison.valid, false);
  assert.ok(
    counterComparison.errors.some(error =>
      error.includes("image.counters.imageDrawCalls"),
    ),
  );

  const parityDrift = clone(repeat);
  tamperReadback(parityDrift, (12 * 64 + 16) * 4, 1, true);
  parityDrift.readbackParity = analyzeImageReadback(
    Buffer.from(parityDrift.readback.bytesBase64, "base64"),
  );
  assert.equal(
    compareRepeatWasmWebGpuImageReports(primary, parityDrift).valid,
    false,
  );

  const probeDrift = clone(repeat);
  probeDrift.reference.probes[3].rgba[0] = 0;
  const probeComparison = compareRepeatWasmWebGpuImageReports(primary, probeDrift);
  assert.equal(probeComparison.valid, false);
  assert.ok(probeComparison.errors.some(error => error.includes("primary report")) || probeComparison.errors.some(error => error.includes("repeat report")));

  const statusDrift = clone(repeat);
  statusDrift.status = "unavailable";
  Object.assign(statusDrift, unavailableImageReport("textureUpload"));
  assert.equal(
    compareRepeatWasmWebGpuImageReports(primary, statusDrift).valid,
    false,
  );

  const invalid = clone(primary);
  invalid.image.cleanup.warnings = ["cleanup failed"];
  const invalidComparison = compareRepeatWasmWebGpuImageReports(invalid, repeat);
  assert.equal(invalidComparison.valid, false);
  assert.equal(invalidComparison.status, null);
});

test("validator enforces deterministic fixture probe pixels and dynamic CPU checksum", () => {
  const passed = passedImageReport();
  const bytes = expectedReferenceBytes();
  for (const [index, point] of EXPECTED_PROBE_POINTS.entries()) {
    const probe = passed.reference.probes[index];
    assert.deepEqual(probe.rgba, point.rgba);
    assert.equal(probe.kind, point.kind);
  }
  assert.equal(
    passed.readbackParity.expectedChecksum,
    fnv1a64(bytes),
  );
  assert.equal(passed.readbackParity.expectedChecksum, passed.reference.checksum);
  assert.equal(passed.readbackParity.expectedChecksum, passed.readback.checksum);
  assert.equal(EXPECTED_NON_CLEAR_PIXEL_COUNT, 256);
  assert.equal(EXPECTED_IMAGE_PIXEL_COUNT, 256);
  assert.equal(fnv1a64(bytes), EXPECTED_CPU_CHECKSUM);
});
