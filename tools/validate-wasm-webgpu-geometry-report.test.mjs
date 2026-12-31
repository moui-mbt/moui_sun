#!/usr/bin/env node

import assert from "node:assert/strict";
import test from "node:test";

import {
  CLAIM_KEYS,
  compareRepeatGeometryReports,
  EXPECTED_CPU_CHECKSUM,
  EXPECTED_PROBE_POINTS,
  UNAVAILABLE_STAGES,
  analyzeGeometryReadback,
  expectedReferenceBytes,
  fnv1a64,
  validateWasmWebGpuGeometryReport,
} from "./validate-wasm-webgpu-geometry-report.mjs";
import {
  failedReport,
  partialPassedReport,
  passedReport,
  skippedReport,
  unavailableReport,
  verifyFixtureContracts,
} from "../tests/wasm_webgpu_geometry_probe/report-fixtures.mjs";
import {
  buildCpuReferenceBytes,
  buildExpectedGeometryEncoding,
} from "../tests/wasm_webgpu_geometry_probe/geometry-fixture.mjs";

const clone = report => structuredClone(report);
const validate = report => validateWasmWebGpuGeometryReport(report);
const errorsFor = report => validate(report).errors;
const hasError = (report, fragment) =>
  errorsFor(report).some(error => error.includes(fragment));
const tamperReadback = (report, offset, delta = 1, recomputeChecksum = true) => {
  const bytes = Buffer.from(report.readback.bytesBase64, "base64");
  bytes[offset] = (bytes[offset] + delta) % 256;
  report.readback.bytesBase64 = bytes.toString("base64");
  if (recomputeChecksum) report.readback.checksum = fnv1a64(bytes);
  return bytes;
};

test("validator accepts exact and explicit partial passed evidence forms", () => {
  const exact = passedReport();
  assert.equal(validate(exact).valid, true, errorsFor(exact).join("; "));
  assert.equal(exact.readbackParity.gradientParity, "exact");
  assert.equal(exact.readbackParity.checksumMatches, true);
  assert.equal(exact.readbackParity.readbackMatchesCpu, true);
  assert.equal(exact.reference.probes.length, 7);
  assert.deepEqual(
    exact.reference.probes.map(probe => probe.kind),
    ["background", "background", "opaque-rect", "opaque-rect", "gradient", "gradient", "gradient"],
  );

  const partial = partialPassedReport();
  assert.equal(validate(partial).valid, true, errorsFor(partial).join("; "));
  assert.equal(partial.readbackParity.gradientParity, "partial");
  assert.equal(partial.readbackParity.gradientExact, false);
  assert.equal(partial.readbackParity.gradientMaxDelta, 1);
  assert.equal(partial.readbackParity.checksumMatches, false);
  assert.equal(partial.readbackParity.readbackMatchesCpu, false);
});

test("validator accepts every honest unavailable stage form", () => {
  assert.equal(UNAVAILABLE_STAGES.length, 15);
  for (const stage of UNAVAILABLE_STAGES) {
    const report = unavailableReport(stage);
    const result = validate(report);
    assert.equal(result.valid, true, `${stage}: ${result.errors.join("; ")}`);
    assert.equal(result.status, "unavailable");
  }
});

test("validator accepts explicit no-browser skipped evidence and fixture contract totals", () => {
  const skipped = skippedReport();
  assert.equal(validate(skipped).valid, true, errorsFor(skipped).join("; "));
  const contracts = verifyFixtureContracts();
  assert.equal(contracts.checksum, EXPECTED_CPU_CHECKSUM);
  assert.deepEqual(contracts, {
    checksum: EXPECTED_CPU_CHECKSUM,
    nonClearPixelCount: 1048,
    opaquePixelCount: 280,
    gradientPixelCount: 768,
    vertexCount: 8,
    indexCount: 12,
    drawCount: 2,
  });
});

test("validator rejects failed and unknown statuses as evidence", () => {
  const failed = failedReport("probe crashed");
  assert.equal(validate(failed).valid, false);
  assert.ok(hasError(failed, "failed WebGPU geometry probe reports are rejected"));
  const unknown = clone(passedReport());
  unknown.status = "exploded";
  assert.equal(validate(unknown).valid, false);
  assert.ok(hasError(unknown, "report.status must be"));
});

test("validator rejects CPU-frame texture upload masquerading as geometry", () => {
  const shaderUpload = clone(passedReport());
  shaderUpload.geometry.shader.cpuFrameTextureUpload = true;
  assert.equal(validate(shaderUpload).valid, false);
  const fullscreenShader = clone(passedReport());
  fullscreenShader.geometry.shader.fullscreenQuadShader = true;
  assert.equal(validate(fullscreenShader).valid, false);
  const shaderTextureLoad = clone(passedReport());
  shaderTextureLoad.geometry.shader.textureLoadCalls = 1;
  assert.equal(validate(shaderTextureLoad).valid, false);
  const inputTexture = clone(passedReport());
  inputTexture.geometry.texture.inputTextureUploaded = true;
  assert.equal(validate(inputTexture).valid, false);
  const uploadCounter = clone(passedReport());
  uploadCounter.geometry.counters.cpuFrameTextureUploads = 1;
  assert.equal(validate(uploadCounter).valid, false);
  const writeTexture = clone(passedReport());
  writeTexture.geometry.texture.writeTextureCalls = 1;
  assert.equal(validate(writeTexture).valid, false);
  const fakeFullscreen = clone(passedReport());
  fakeFullscreen.geometry.render.fullscreenQuad = true;
  assert.equal(validate(fakeFullscreen).valid, false);
  const fakeTexelSource = clone(passedReport());
  fakeTexelSource.geometry.render.texelSource = "textureLoad";
  assert.equal(validate(fakeTexelSource).valid, false);
  const fakeGeometryOnly = clone(passedReport());
  fakeGeometryOnly.geometry.render.geometryOnly = false;
  assert.equal(validate(fakeGeometryOnly).valid, false);
});

test("validator rejects missing draw/copy counters, readback, and cleanup evidence", () => {
  const missingDraw = clone(passedReport());
  missingDraw.geometry.render.drawCalls = 1;
  missingDraw.geometry.render.drawIndexedCalls = 1;
  missingDraw.geometry.counters.drawCalls = 1;
  assert.equal(validate(missingDraw).valid, false);
  const noDraw = clone(passedReport());
  delete noDraw.geometry.render.drawIndexedCalls;
  assert.equal(validate(noDraw).valid, false);
  const noCopy = clone(passedReport());
  noCopy.geometry.copy.copyOperations = 0;
  noCopy.geometry.counters.copyOperations = 0;
  assert.equal(validate(noCopy).valid, false);
  const noCopySection = clone(passedReport());
  delete noCopySection.geometry.copy;
  assert.equal(validate(noCopySection).valid, false);
  const noReadback = clone(passedReport());
  delete noReadback.readback;
  assert.equal(validate(noReadback).valid, false);
  const unmapped = clone(passedReport());
  unmapped.readback.mapped = false;
  unmapped.readback.mapCalls = 0;
  unmapped.readback.bytesRead = 0;
  unmapped.readback.byteLength = 0;
  assert.equal(validate(unmapped).valid, false);
  const cleanupWarnings = clone(passedReport());
  cleanupWarnings.geometry.cleanup.warnings = ["destroy failed"];
  assert.equal(validate(cleanupWarnings).valid, false);
  const cleanupCounts = clone(passedReport());
  cleanupCounts.geometry.cleanup.destroyedBuffers = 2;
  cleanupCounts.geometry.cleanup.destroyedTextures = 0;
  cleanupCounts.geometry.cleanup.destroyedDevices = 0;
  cleanupCounts.geometry.counters.destroyedBuffers = 2;
  cleanupCounts.geometry.counters.destroyedTextures = 0;
  cleanupCounts.geometry.counters.destroyedDevices = 0;
  assert.equal(validate(cleanupCounts).valid, false);
});

test("validator rejects fabricated readback checksum, length, base64, and parity claims", () => {
  const exactReference = expectedReferenceBytes();
  assert.equal(fnv1a64(buildCpuReferenceBytes()), EXPECTED_CPU_CHECKSUM);
  assert.deepEqual([...buildCpuReferenceBytes()], [...exactReference]);

  const wrongChecksum = clone(passedReport());
  wrongChecksum.readback.checksum = "1";
  assert.equal(validate(wrongChecksum).valid, false);
  assert.ok(hasError(wrongChecksum, "report.readback.checksum"));

  const shortReadback = clone(passedReport());
  shortReadback.readback.byteCount = 6144;
  shortReadback.readback.bytesRead = 6144;
  shortReadback.readback.byteLength = 6144;
  shortReadback.readback.bytesBase64 = Buffer.from(
    exactReference.slice(0, 6144),
  ).toString("base64");
  assert.equal(validate(shortReadback).valid, false);
  assert.ok(hasError(shortReadback, "report.readback.byteCount must be 12288"));
  assert.ok(hasError(shortReadback, "must decode to 12288 bytes"));

  const nonCanonical = clone(passedReport());
  nonCanonical.readback.bytesBase64 = `${nonCanonical.readback.bytesBase64}\n`;
  assert.equal(validate(nonCanonical).valid, false);
  assert.ok(hasError(nonCanonical, "bytesBase64 must be canonical base64"));

  const staleChecksum = clone(passedReport());
  tamperReadback(staleChecksum, 0, 1, false);
  assert.equal(validate(staleChecksum).valid, false);
  assert.ok(hasError(staleChecksum, "report.readback.checksum must equal"));

  const staleParity = clone(passedReport());
  tamperReadback(staleParity, (30 * 64 + 40) * 4, 1, true);
  assert.equal(validate(staleParity).valid, false);
  assert.ok(hasError(staleParity, "report.readbackParity.gradientExact"));

  const mutatedOpaque = clone(passedReport());
  tamperReadback(mutatedOpaque, (4 * 64 + 4) * 4, 1, true);
  assert.equal(validate(mutatedOpaque).valid, false);
  const mutatedOpaqueParity = analyzeGeometryReadback(
    Buffer.from(mutatedOpaque.readback.bytesBase64, "base64"),
  );
  assert.equal(mutatedOpaqueParity.opaqueRectExact, false);
  mutatedOpaque.readbackParity = mutatedOpaqueParity;
  assert.equal(validate(mutatedOpaque).valid, false);
  assert.ok(
    hasError(mutatedOpaque, "requires exact background pixels, exact opaque rectangle"),
  );

  const partialNoDelta = clone(partialPassedReport());
  partialNoDelta.readbackParity.gradientMaxDelta = 0;
  assert.equal(validate(partialNoDelta).valid, false);
  const exactClaim = clone(partialPassedReport());
  exactClaim.readbackParity.gradientParity = "exact";
  assert.equal(validate(exactClaim).valid, false);
  const fabricatedEquality = clone(partialPassedReport());
  fabricatedEquality.readbackParity.checksumMatches = true;
  fabricatedEquality.readbackParity.readbackMatchesCpu = true;
  assert.equal(validate(fabricatedEquality).valid, false);
});

test("validator rejects wrong buffer layout, attribute offsets, draws, and texture metadata", () => {
  const encoding = buildExpectedGeometryEncoding();
  assert.equal(encoding.vertices.length, 512);
  assert.equal(encoding.indices.length, 48);
  assert.equal(encoding.draws.length, 2);

  const wrongStride = clone(passedReport());
  wrongStride.geometry.buffers.vertex.stride = 32;
  assert.equal(validate(wrongStride).valid, false);
  const wrongVertexSize = clone(passedReport());
  wrongVertexSize.geometry.buffers.vertex.byteLength = 256;
  wrongVertexSize.geometry.render.vertexCount = 4;
  assert.equal(validate(wrongVertexSize).valid, false);
  const wrongAttributes = clone(passedReport());
  wrongAttributes.geometry.buffers.vertex.attributes[3].offset = 24;
  assert.equal(validate(wrongAttributes).valid, false);
  const wrongUsage = clone(passedReport());
  wrongUsage.geometry.buffers.vertex.usage = 32;
  assert.equal(validate(wrongUsage).valid, false);
  const wrongIndexFormat = clone(passedReport());
  wrongIndexFormat.geometry.buffers.index.format = "uint16";
  assert.equal(validate(wrongIndexFormat).valid, false);
  const wrongDraws = clone(passedReport());
  wrongDraws.geometry.render.draws[1] = { firstIndex: 0, indexCount: 6 };
  assert.equal(validate(wrongDraws).valid, false);
  const wrongTexture = clone(passedReport());
  wrongTexture.geometry.texture.format = "bgra8unorm";
  wrongTexture.geometry.texture.usage = 16;
  assert.equal(validate(wrongTexture).valid, false);
  const wrongCopy = clone(passedReport());
  wrongCopy.geometry.copy.bytesPerRow = 512;
  wrongCopy.geometry.copy.rowsPerImage = 48;
  assert.equal(validate(wrongCopy).valid, false);
});

test("validator rejects mismatched DOM presentation and fake canvas evidence", () => {
  const fakeCanvas = clone(passedReport());
  fakeCanvas.presentation.fakeCanvas = true;
  assert.equal(validate(fakeCanvas).valid, false);
  const noDomCanvas = clone(passedReport());
  noDomCanvas.presentation.domCanvas = false;
  assert.equal(validate(noDomCanvas).valid, false);
  const missingPresent = clone(passedReport());
  missingPresent.presentation.presentCalls = 0;
  assert.equal(validate(missingPresent).valid, false);
  const missingDomPut = clone(passedReport());
  missingDomPut.presentation.canvas.putImageDataCalls = 0;
  assert.equal(validate(missingDomPut).valid, false);
  const missingDomGet = clone(passedReport());
  missingDomGet.presentation.canvas.getImageDataCalls = 0;
  assert.equal(validate(missingDomGet).valid, false);
  const fabricatedCanvas = clone(passedReport());
  fabricatedCanvas.presentation.canvas.domCanvas = false;
  assert.equal(validate(fabricatedCanvas).valid, false);
  const wrongDomBytes = clone(passedReport());
  const domBytes = Buffer.from(wrongDomBytes.presentation.domReadbackBase64, "base64");
  domBytes[0] = (domBytes[0] + 1) % 256;
  wrongDomBytes.presentation.domReadbackBase64 = domBytes.toString("base64");
  wrongDomBytes.presentation.domReadbackChecksum = fnv1a64(domBytes);
  assert.equal(validate(wrongDomBytes).valid, false);
  assert.ok(hasError(wrongDomBytes, "byte-identical to the mapped WebGPU geometry readback"));
  const wrongDomChecksum = clone(passedReport());
  wrongDomChecksum.presentation.domReadbackChecksum = "1";
  assert.equal(validate(wrongDomChecksum).valid, false);
});

test("validator rejects fabricated success, fake markers, and overbroad claims", () => {
  const fakeMarker = clone(passedReport());
  fakeMarker.mockGpu = true;
  assert.equal(validate(fakeMarker).valid, false);
  assert.ok(hasError(fakeMarker, "must not claim fake, fabricated, simulated, mock"));

  for (const key of CLAIM_KEYS) {
    const report = clone(passedReport());
    report.claims[key] = true;
    assert.equal(validate(report).valid, false, `claim ${key}`);
  }
  const extraClaim = clone(passedReport());
  extraClaim.claims.hardwareGpu = true;
  assert.equal(validate(extraClaim).valid, false);

  const changedScope = clone(passedReport());
  changedScope.claimsScope = "full-sun-webgpu-renderer";
  assert.equal(validate(changedScope).valid, false);
  const changedBoundary = clone(passedReport());
  changedBoundary.evidenceBoundary = "webgpu-hardware-gpu";
  assert.equal(validate(changedBoundary).valid, false);
  const forbiddenKey = clone(passedReport());
  forbiddenKey.presentMs = 1.5;
  assert.equal(validate(forbiddenKey).valid, false);
  assert.ok(hasError(forbiddenKey, "must not claim full Sun WebGPU rendering"));

  for (const text of [
    "observed hardware GPU adapter",
    "full WebGPU renderer parity",
    "physical-browser L3 evidence",
    "presentMs timing measurement",
    "superiority over competitor",
    "ADR 0084 gate pass",
  ]) {
    const report = clone(passedReport());
    report.browser.diagnostics = text;
    assert.equal(validate(report).valid, false, text);
  }
});

test("validator rejects mismatched routes and fabricated route execution markers", () => {
  const wrongRoute = clone(passedReport());
  wrongRoute.routes.routeCode = 0;
  wrongRoute.routes.routeName = "submitted";
  assert.equal(validate(wrongRoute).valid, false);
  const missingPlatformRoute = clone(passedReport());
  delete missingPlatformRoute.routes.platformRouteObserved;
  assert.equal(validate(missingPlatformRoute).valid, false);
  const noPresentRoute = clone(passedReport());
  noPresentRoute.routes.presentRouteObserved = false;
  noPresentRoute.routes.presentRoute = null;
  assert.equal(validate(noPresentRoute).valid, false);
  const fallbackObserved = clone(passedReport());
  fallbackObserved.routes.fallbackRouteObserved = true;
  fallbackObserved.routes.fallbackRoute = "WebHostSurface fallback";
  assert.equal(validate(fallbackObserved).valid, false);
  const failedStage = clone(passedReport());
  failedStage.routes.failureStage = 13;
  failedStage.routes.failureStageName = "checksum";
  assert.equal(validate(failedStage).valid, false);
  const wrongGeometryRoute = clone(passedReport());
  wrongGeometryRoute.geometry.route = "texture upload proof";
  assert.equal(validate(wrongGeometryRoute).valid, false);
});

test("validator rejects wrong reference probes, counts, and CPU-reference confusion", () => {
  const wrongProbeKind = clone(passedReport());
  wrongProbeKind.reference.probes[0].kind = 0;
  assert.equal(validate(wrongProbeKind).valid, false);
  const wrongProbeRgba = clone(passedReport());
  wrongProbeRgba.reference.probes[2].rgba = [24, 84, 213, 255];
  assert.equal(validate(wrongProbeRgba).valid, false);
  const missingProbe = clone(passedReport());
  missingProbe.reference.probes.pop();
  assert.equal(validate(missingProbe).valid, false);
  const wrongNonClear = clone(passedReport());
  wrongNonClear.reference.nonClearPixelCount = 1048 - 1;
  assert.equal(validate(wrongNonClear).valid, false);
  const wrongReferenceChecksum = clone(passedReport());
  wrongReferenceChecksum.reference.checksum = "1";
  assert.equal(validate(wrongReferenceChecksum).valid, false);
  assert.equal(EXPECTED_PROBE_POINTS[4].label, "gradient-start");
});

test("validator rejects fabricated unavailable successes and overbroad fallback evidence", () => {
  const fabricatedGeometry = clone(unavailableReport("pipeline"));
  fabricatedGeometry.geometry = clone(passedReport().geometry);
  assert.equal(validate(fabricatedGeometry).valid, false);
  const fabricatedReadback = clone(unavailableReport("map"));
  fabricatedReadback.readback = clone(passedReport().readback);
  assert.equal(validate(fabricatedReadback).valid, false);
  const fabricatedPresent = clone(unavailableReport("present"));
  fabricatedPresent.presentation = clone(passedReport().presentation);
  assert.equal(validate(fabricatedPresent).valid, false);

  const unknownStage = clone(unavailableReport("pipeline"));
  unknownStage.unavailableStage = "encoding";
  assert.equal(validate(unknownStage).valid, false);
  const sceneStage = clone(unavailableReport("pipeline"));
  sceneStage.unavailableStage = "sceneValidation";
  assert.equal(validate(sceneStage).valid, false);
  const noReason = clone(unavailableReport("buffer"));
  noReason.unavailableReason = "short";
  assert.equal(validate(noReason).valid, false);
  const wrongReason = clone(unavailableReport("buffer"));
  wrongReason.unavailableReason =
    "The probe stopped while preparing some unrelated platform resource";
  assert.equal(validate(wrongReason).valid, false);
  const presentSuccessRoute = clone(unavailableReport("present"));
  presentSuccessRoute.routes.routeCode = 1;
  presentSuccessRoute.routes.routeName = "webgpu-passed";
  assert.equal(validate(presentSuccessRoute).valid, false);
  const fallbackObserved = clone(unavailableReport("shader"));
  fallbackObserved.fallbackPresentation.presented = false;
  fallbackObserved.routes.fallbackRouteObserved = false;
  assert.equal(validate(fallbackObserved).valid, false);
  const fakeFallbackCanvas = clone(unavailableReport("map"));
  fakeFallbackCanvas.fallbackPresentation.fakeCanvas = true;
  assert.equal(validate(fakeFallbackCanvas).valid, false);
  const fallbackDomCount = clone(unavailableReport("copy"));
  fallbackDomCount.fallbackPresentation.canvas.putImageDataCalls = 0;
  assert.equal(validate(fallbackDomCount).valid, false);
  const fallbackBytes = clone(unavailableReport("checksum"));
  const bytes = Buffer.from(fallbackBytes.fallbackPresentation.presentedBase64, "base64");
  bytes[0] = (bytes[0] + 1) % 256;
  fallbackBytes.fallbackPresentation.presentedBase64 = bytes.toString("base64");
  assert.equal(validate(fallbackBytes).valid, false);
  const fallbackChecksum = clone(unavailableReport("texture"));
  fallbackChecksum.fallbackPresentation.presentedChecksum = "1";
  assert.equal(validate(fallbackChecksum).valid, false);
  const missingFallback = clone(unavailableReport("draw"));
  delete missingFallback.fallbackPresentation;
  assert.equal(validate(missingFallback).valid, false);
});

test("validator enforces exact unavailable stage observation state and fail-closed fallback", () => {
  const navigatorHasGpu = clone(unavailableReport("navigator.gpu"));
  navigatorHasGpu.page = { secureContext: true, hasGpu: true, gpuType: "object" };
  assert.equal(validate(navigatorHasGpu).valid, false);
  const navigatorAttempts = clone(unavailableReport("navigator.gpu"));
  navigatorAttempts.attempts = [{ powerPreference: "default", adapterFound: false, error: null }];
  assert.equal(validate(navigatorAttempts).valid, false);
  const navigatorAdapter = clone(unavailableReport("navigator.gpu"));
  navigatorAdapter.adapter = unavailableReport("queue").adapter;
  assert.equal(validate(navigatorAdapter).valid, false);

  const adapterFound = clone(unavailableReport("requestAdapter"));
  adapterFound.attempts[0].adapterFound = true;
  assert.equal(validate(adapterFound).valid, false);
  const adapterObserved = clone(unavailableReport("requestAdapter"));
  adapterObserved.adapter = unavailableReport("queue").adapter;
  assert.equal(validate(adapterObserved).valid, false);
  const adapterAttempt = clone(unavailableReport("requestAdapter"));
  adapterAttempt.attempts[1].error = "low-power failed";
  adapterAttempt.attempts[1].adapterFound = true;
  assert.equal(validate(adapterAttempt).valid, false);

  const devicePresent = clone(unavailableReport("requestDevice"));
  devicePresent.device = { present: true, queuePresent: false };
  assert.equal(validate(devicePresent).valid, false);
  const deviceNoAdapterFound = clone(unavailableReport("requestDevice"));
  deviceNoAdapterFound.attempts[0].adapterFound = false;
  assert.equal(validate(deviceNoAdapterFound).valid, false);
  const queuePresent = clone(unavailableReport("queue"));
  queuePresent.device = { present: true, queuePresent: true };
  assert.equal(validate(queuePresent).valid, false);
  const queueNoDevice = clone(unavailableReport("queue"));
  queueNoDevice.device = { present: false, queuePresent: false };
  assert.equal(validate(queueNoDevice).valid, false);

  const stageCounter = clone(unavailableReport("buffer"));
  stageCounter.observedCounters.presentCalls = 1;
  assert.equal(validate(stageCounter).valid, false);
  const mapCounter = clone(unavailableReport("copy"));
  mapCounter.observedCounters.mapCalls = 1;
  assert.equal(validate(mapCounter).valid, false);
  const uploadCounter = clone(unavailableReport("texture"));
  uploadCounter.observedCounters.textureUploadCalls = 1;
  assert.equal(validate(uploadCounter).valid, false);
  const cpuUploadCounter = clone(unavailableReport("pipeline"));
  cpuUploadCounter.observedCounters.cpuFrameTextureUploads = 1;
  assert.equal(validate(cpuUploadCounter).valid, false);
  const cleanupCounter = clone(unavailableReport("draw"));
  cleanupCounter.observedCounters.cleanupCalls = 0;
  assert.equal(validate(cleanupCounter).valid, false);
  const destroyedOverflow = clone(unavailableReport("buffer"));
  destroyedOverflow.observedCounters.destroyedBuffers = 4;
  assert.equal(validate(destroyedOverflow).valid, false);

  const fallbackPresentClaimed = clone(unavailableReport("fallbackPresent"));
  fallbackPresentClaimed.fallbackPresentation.presented = true;
  fallbackPresentClaimed.fallbackPresentation.presentCount = 1;
  assert.equal(validate(fallbackPresentClaimed).valid, false);
  const fallbackPresentRoute = clone(unavailableReport("fallbackPresent"));
  fallbackPresentRoute.routes.routeCode = 2;
  fallbackPresentRoute.routes.routeName = "fallback-canvas2d";
  fallbackPresentRoute.routes.failureStageName = "fallback-canvas2d";
  assert.equal(validate(fallbackPresentRoute).valid, false);
});

test("validator rejects skipped reports that carry observations", () => {
  const withPage = clone(skippedReport());
  withPage.page = { secureContext: true, hasGpu: true, gpuType: "object" };
  assert.equal(validate(withPage).valid, false);
  const withAttempts = clone(skippedReport());
  withAttempts.attempts = [];
  assert.equal(validate(withAttempts).valid, false);
  const withAdapter = clone(skippedReport());
  withAdapter.adapter = null;
  assert.equal(validate(withAdapter).valid, false);
  const wrongSearches = clone(skippedReport());
  wrongSearches.browser.searched = ["chrome"];
  assert.equal(validate(wrongSearches).valid, false);
  const wrongCode = clone(skippedReport());
  wrongCode.skipCode = "not-implemented";
  assert.equal(validate(wrongCode).valid, false);
  const wrongReason = clone(skippedReport());
  wrongReason.skipReason = "No browser was present";
  assert.equal(validate(wrongReason).valid, false);
});

test("repeat comparison ignores only generatedAt, debug port, and diagnostics logs", () => {
  const primary = passedReport();
  const repeat = clone(primary);
  repeat.generatedAt = "2026-12-31T01:00:00.000Z";
  repeat.browser.remoteDebuggingPort = 35680;
  repeat.browser.diagnostics = "stdout text from repeat launch";
  repeat.browser.stdout = "repeat stdout";
  repeat.browser.stderr = "repeat stderr";
  const stable = compareRepeatGeometryReports(primary, repeat);
  assert.equal(stable.valid, true, stable.errors.join("; "));

  const changedBytes = partialPassedReport();
  const unstable = compareRepeatGeometryReports(primary, changedBytes);
  assert.equal(unstable.valid, false);
  assert.ok(unstable.errors.some(error => /repeat reports differ/.test(error)));

  const changedAdapter = clone(primary);
  changedAdapter.adapter.info.description =
    "SwiftShader Vulkan software adapter, repeat launch";
  const adapterRepeat = compareRepeatGeometryReports(primary, changedAdapter);
  assert.equal(adapterRepeat.valid, false);
  const changedChecksum = clone(primary);
  changedChecksum.readback.checksum = "1";
  assert.equal(compareRepeatGeometryReports(primary, changedChecksum).valid, false);
});
