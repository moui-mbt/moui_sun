#!/usr/bin/env node

import assert from "node:assert/strict";
import test from "node:test";

import {
  CLAIM_KEYS,
  compareRepeatPresentationReports,
  decodeCanonicalBase64,
  EXPECTED_SCENE_CHECKSUM,
  fnv1a64,
  REQUIRED_WEBGPU_LAUNCH_ARGS,
  UNAVAILABLE_STAGES,
  validateWasmWebGpuPresentationReport,
} from "./validate-wasm-webgpu-presentation-report.mjs";
import {
  failedReport,
  passedReport,
  skippedReport,
  unavailableReport,
} from "../tests/wasm_webgpu_presentation_probe/report-fixtures.mjs";
import { loadSunFrameFixture } from "../tests/wasm_webgpu_presentation_probe/sun-frame-fixture.mjs";

const clone = report => structuredClone(report);
const validate = report => validateWasmWebGpuPresentationReport(report);
const errorsFor = report => validate(report).errors;
const hasError = (report, fragment) =>
  errorsFor(report).some(error => error.includes(fragment));
const mutateBase64 = (encoded, mutate) => {
  const bytes = Buffer.from(encoded, "base64");
  mutate(bytes);
  return bytes.toString("base64");
};

test("validator accepts the bounded passed evidence form", () => {
  const report = passedReport();
  const result = validate(report);
  assert.deepEqual(result.errors, []);
  assert.equal(result.valid, true);
  assert.equal(result.status, "passed");
});

test("validator accepts every honest unavailable stage form", () => {
  assert.equal(UNAVAILABLE_STAGES.length, 12);
  for (const stage of UNAVAILABLE_STAGES) {
    const result = validate(unavailableReport(stage));
    assert.deepEqual(result.errors, [], `stage ${stage}`);
    assert.equal(result.valid, true);
    assert.equal(result.status, "unavailable");
  }
});

test("validator accepts the explicit no-browser skipped form", () => {
  const result = validate(skippedReport());
  assert.deepEqual(result.errors, []);
  assert.equal(result.valid, true);
  assert.equal(result.status, "skipped");
});

test("validator rejects failed and unknown statuses as evidence", () => {
  const failed = failedReport("probe crashed");
  assert.equal(validate(failed).valid, false);
  assert.ok(
    errorsFor(failed).some(error =>
      error.includes("failed WebGPU presentation probe reports are rejected"),
    ),
  );
  assert.ok(
    hasError(failed, "report.status must be"),
    "failed reports must not pass as valid evidence",
  );

  const unknown = clone(passedReport());
  unknown.status = "exploded";
  assert.equal(validate(unknown).valid, false);
  assert.ok(hasError(unknown, "report.status must be"));
});

test("validator rejects wrong readback checksum, length, bytes, and 6144-byte confusion", () => {
  const fixture = loadSunFrameFixture();

  const wrongChecksum = clone(passedReport());
  wrongChecksum.readback.checksum = "1";
  assert.ok(hasError(wrongChecksum, "report.readback.checksum"));

  const shortBytes = clone(passedReport());
  shortBytes.readback.byteCount = 6144;
  shortBytes.readback.bytesBase64 = Buffer.from(
    fixture.bytes.slice(0, 6144),
  ).toString("base64");
  assert.ok(
    hasError(shortBytes, "report.readback.byteCount must be 24576"),
    "6144 bytes must be rejected as a byte count",
  );
  assert.ok(
    hasError(shortBytes, "must decode to 24576 bytes"),
    "6144-byte readback must be rejected",
  );

  const tampered = clone(passedReport());
  const tamperedBytes = Buffer.from(fixture.bytes);
  tamperedBytes[0] = (tamperedBytes[0] + 1) % 256;
  tampered.readback.bytesBase64 = tamperedBytes.toString("base64");
  tampered.readback.checksum = fnv1a64(tamperedBytes);
  assert.ok(hasError(tampered, "report.readback bytes must hash to"));
  assert.ok(hasError(tampered, "byte-identical to the Sun CPU frame"));

  const noncanonical = clone(passedReport());
  noncanonical.readback.bytesBase64 = `${fixture.base64}\n`;
  assert.ok(hasError(noncanonical, "bytesBase64 must be canonical base64"));
});

test("validator rejects wrong Sun frame layout, bytes, checksums, base64, and DOM mismatch", () => {
  const fixture = loadSunFrameFixture();

  const wrongPixelBytes = clone(passedReport());
  wrongPixelBytes.rgbaByteCount = 6144;
  wrongPixelBytes.layout.unpaddedByteCount = 6144;
  assert.ok(hasError(wrongPixelBytes, "report.rgbaByteCount must be 24576"));
  assert.ok(
    hasError(wrongPixelBytes, "report.layout.unpaddedByteCount must be 24576"),
  );

  const wrongStride = clone(passedReport());
  wrongStride.layout.rowStrideBytes = 384;
  wrongStride.layout.paddingBytesPerRow = 0;
  wrongStride.layout.paddedByteCount = 24576;
  assert.ok(hasError(wrongStride, "report.layout.rowStrideBytes must be 512"));
  assert.ok(hasError(wrongStride, "256-byte aligned"));
  assert.ok(hasError(wrongStride, "report.layout.paddedByteCount must be 32768"));

  const wrongPadding = clone(passedReport());
  wrongPadding.layout.paddingBytesPerRow = 64;
  assert.ok(
    hasError(wrongPadding, "report.layout.paddingBytesPerRow must be 128"),
  );

  const wrongSunBytes = clone(passedReport());
  const shortBytes = Buffer.from(fixture.bytes.slice(0, 6144));
  wrongSunBytes.sunFrame.presentedBase64 = shortBytes.toString("base64");
  wrongSunBytes.sunFrame.presentedByteLength = 6144;
  wrongSunBytes.sunFrame.presentedChecksum = fnv1a64(shortBytes);
  assert.ok(hasError(wrongSunBytes, "presentedBase64"));
  assert.ok(
    hasError(wrongSunBytes, "presentedBase64 must decode to 24576 bytes"),
  );
  assert.ok(hasError(wrongSunBytes, "presentedByteLength"));

  const wrongSunChecksum = clone(passedReport());
  wrongSunChecksum.sunFrame.presentedChecksum = "1";
  assert.ok(hasError(wrongSunChecksum, "report.sunFrame.presentedChecksum"));

  const wrongWasmChecksum = clone(passedReport());
  wrongWasmChecksum.sunFrame.wasmReportedChecksum = "1";
  assert.ok(hasError(wrongWasmChecksum, "report.sunFrame.wasmReportedChecksum"));

  const wrongDomChecksum = clone(passedReport());
  wrongDomChecksum.sunFrame.domReadbackChecksum = "1";
  assert.ok(hasError(wrongDomChecksum, "report.sunFrame.domReadbackChecksum"));

  const noncanonicalSun = clone(passedReport());
  noncanonicalSun.sunFrame.presentedBase64 = `${fixture.base64}\n`;
  assert.ok(
    hasError(noncanonicalSun, "presentedBase64 must be canonical base64"),
  );

  const domMismatch = clone(passedReport());
  domMismatch.sunFrame.domReadbackBase64 = mutateBase64(
    fixture.base64,
    bytes => {
      bytes[0] = (bytes[0] + 1) % 256;
    },
  );
  assert.ok(
    hasError(domMismatch, "domReadbackBase64 bytes must be byte-identical"),
  );

  const wrongAssets = clone(passedReport());
  wrongAssets.assets.font.byteCount = 691;
  wrongAssets.assets.image.hash = "1";
  assert.ok(hasError(wrongAssets, "report.assets.font.byteCount must be 692"));
  assert.ok(
    hasError(wrongAssets, "report.assets.image.hash must be"),
  );
});

test("validator rejects upload, shader, pipeline, render, copy, readback, and counter tampering", () => {
  const uploadUsage = clone(passedReport());
  uploadUsage.upload.usage = 4;
  uploadUsage.upload.writeTextureCalls = 0;
  uploadUsage.upload.paddingStripped = false;
  uploadUsage.upload.sourceBytesIdenticalToCpuFrame = false;
  assert.ok(hasError(uploadUsage, "report.upload.usage must be 6"));
  assert.ok(hasError(uploadUsage, "report.upload.writeTextureCalls must be 1"));
  assert.ok(hasError(uploadUsage, "report.upload.paddingStripped must be true"));
  assert.ok(
    hasError(uploadUsage, "report.upload.sourceBytesIdenticalToCpuFrame"),
  );

  const uploadLayout = clone(passedReport());
  uploadLayout.upload.bytesPerRow = 384;
  uploadLayout.upload.paddedByteCount = 24576;
  uploadLayout.upload.unpaddedByteCount = 6144;
  uploadLayout.upload.paddingBytesPerRow = 0;
  assert.ok(hasError(uploadLayout, "report.upload.bytesPerRow must be 512"));
  assert.ok(hasError(uploadLayout, "report.upload.paddedByteCount must be 32768"));
  assert.ok(hasError(uploadLayout, "report.upload.unpaddedByteCount must be 24576"));
  assert.ok(
    hasError(uploadLayout, "report.upload.paddingBytesPerRow must be 128"),
  );

  const shader = clone(passedReport());
  shader.shader.compiled = false;
  shader.shader.compilationErrorCount = 1;
  shader.shader.entryPoints = ["vertex_main"];
  assert.ok(hasError(shader, "report.shader.compiled must be true"));
  assert.ok(
    hasError(shader, "report.shader.compilationErrorCount must be 0"),
  );
  assert.ok(hasError(shader, "report.shader.entryPoints"));

  const pipeline = clone(passedReport());
  pipeline.pipeline.created = false;
  pipeline.pipeline.layout = "explicit";
  pipeline.pipeline.topology = "triangle-strip";
  assert.ok(hasError(pipeline, "report.pipeline.created must be true"));
  assert.ok(hasError(pipeline, "report.pipeline.layout must be \"auto\""));
  assert.ok(hasError(pipeline, "report.pipeline.topology"));

  const render = clone(passedReport());
  render.render.executed = false;
  render.render.renderPasses = 0;
  render.render.drawCalls = 0;
  render.render.fullscreenQuad = false;
  render.render.texelSource = "textureSample";
  render.render.vertexCount = 3;
  render.render.usage = 2;
  assert.ok(hasError(render, "report.render.executed must be true"));
  assert.ok(hasError(render, "report.render.renderPasses must be 1"));
  assert.ok(hasError(render, "report.render.drawCalls must be 1"));
  assert.ok(hasError(render, "report.render.fullscreenQuad must be true"));
  assert.ok(hasError(render, "report.render.texelSource must be \"textureLoad\""));
  assert.ok(hasError(render, "report.render.vertexCount must be 6"));
  assert.ok(hasError(render, "report.render.usage must be 17"));

  const copy = clone(passedReport());
  copy.copy.executed = false;
  copy.copy.copyOperations = 0;
  copy.copy.bytesPerRow = 384;
  copy.copy.rowsPerImage = 1;
  copy.copy.bufferSize = 24576;
  copy.copy.bufferUsage = 1;
  assert.ok(hasError(copy, "report.copy.executed must be true"));
  assert.ok(hasError(copy, "report.copy.copyOperations must be 1"));
  assert.ok(hasError(copy, "report.copy.bytesPerRow must be 512"));
  assert.ok(hasError(copy, "report.copy.rowsPerImage must be 64"));
  assert.ok(hasError(copy, "report.copy.bufferSize must be 32768"));
  assert.ok(hasError(copy, "report.copy.bufferUsage must be 9"));

  const readback = clone(passedReport());
  readback.readback.pixelCount = 6143;
  readback.readback.rowStrideBytes = 384;
  readback.readback.paddingBytesPerRow = 0;
  readback.readback.paddedByteCount = 24576;
  readback.readback.paddingStripped = false;
  readback.readback.byteIdenticalToCpuFrame = false;
  assert.ok(hasError(readback, "report.readback.pixelCount must be 6144"));
  assert.ok(hasError(readback, "report.readback.rowStrideBytes must be 512"));
  assert.ok(
    hasError(readback, "report.readback.paddingBytesPerRow must be 128"),
  );
  assert.ok(hasError(readback, "report.readback.paddedByteCount must be 32768"));
  assert.ok(hasError(readback, "report.readback.paddingStripped must be true"));
  assert.ok(
    hasError(readback, "report.readback.byteIdenticalToCpuFrame must be true"),
  );

  const counters = clone(passedReport());
  counters.counters.renderPasses = 0;
  counters.counters.drawCalls = 0;
  counters.counters.copyOperations = 0;
  assert.ok(hasError(counters, "report.counters.renderPasses must be 1"));
  assert.ok(hasError(counters, "report.counters.drawCalls must be 1"));
  assert.ok(hasError(counters, "report.counters.copyOperations must be 1"));
});

test("validator rejects missing or fabricated adapter/device/pipeline/render/copy/readback evidence", () => {
  const missingAdapter = clone(passedReport());
  delete missingAdapter.adapter;
  assert.ok(hasError(missingAdapter, "report.adapter must be an object"));

  const fakeAdapter = clone(passedReport());
  fakeAdapter.adapter.found = false;
  fakeAdapter.adapter.isFallbackAdapter = false;
  assert.ok(hasError(fakeAdapter, "report.adapter.found must be true"));
  assert.ok(
    hasError(fakeAdapter, "report.adapter.isFallbackAdapter must be true"),
  );

  const hardwareAdapter = clone(passedReport());
  hardwareAdapter.adapter.info = {
    ...hardwareAdapter.adapter.info,
    vendor: "nvidia",
    architecture: "rtx",
    description: "hardware GPU",
  };
  assert.ok(hasError(hardwareAdapter, "report.adapter.info.vendor must be \"google\""));
  assert.ok(hasError(hardwareAdapter, "must identify a SwiftShader software adapter"));
  assert.ok(hasError(hardwareAdapter, "must not claim hardware GPU"));

  const softwareText = clone(passedReport());
  softwareText.adapter.info.architecture = "desktop-gpu";
  assert.ok(hasError(softwareText, "must identify a SwiftShader software adapter"));

  const missingDevice = clone(passedReport());
  delete missingDevice.device;
  assert.ok(hasError(missingDevice, "report.device must be an object"));

  const queueMissing = clone(passedReport());
  queueMissing.device.queuePresent = false;
  assert.ok(hasError(queueMissing, "report.device.queuePresent must be true"));

  const missingAttempts = clone(passedReport());
  missingAttempts.attempts = [];
  assert.ok(hasError(missingAttempts, "report.attempts must be a non-empty array"));

  const falseAttempt = clone(passedReport());
  falseAttempt.attempts[0].adapterFound = false;
  assert.ok(
    hasError(falseAttempt, "this probe stage requires at least one adapterFound"),
  );

  const attemptError = clone(passedReport());
  attemptError.attempts[0].error = "contract-shaped error";
  assert.ok(
    hasError(attemptError, "report.attempts[0].error must be null when an adapter was found"),
  );

  for (const key of [
    "shader",
    "pipeline",
    "render",
    "copy",
    "readback",
    "counters",
  ]) {
    const missing = clone(passedReport());
    delete missing[key];
    assert.ok(
      errorsFor(missing).some(error =>
        error.includes(`passed probe requires report.${key}`),
      ),
      `missing ${key} must be rejected`,
    );
  }

  const fakeMarkers = clone(passedReport());
  fakeMarkers.fakeAdapter = true;
  fakeMarkers.contractOnly = true;
  fakeMarkers.simulatedDevice = true;
  assert.ok(hasError(fakeMarkers, "fakeAdapter"));
  assert.ok(hasError(fakeMarkers, "contractOnly"));
  assert.ok(hasError(fakeMarkers, "simulatedDevice"));
});

test("validator rejects each missing required launch flag and --disable-gpu", () => {
  for (const flag of REQUIRED_WEBGPU_LAUNCH_ARGS) {
    const report = clone(passedReport());
    report.browser.launchArgs = report.browser.launchArgs.filter(
      value => value !== flag,
    );
    assert.ok(
      errorsFor(report).some(error =>
        error.includes(`report.browser.launchArgs must include ${flag}`),
      ),
      `missing ${flag} must be rejected`,
    );
  }

  for (const disabledFlag of ["--disable-gpu", "--disable-gpu=1"]) {
    const report = clone(passedReport());
    report.browser.launchArgs.push(disabledFlag);
    assert.ok(
      hasError(report, "must not include --disable-gpu"),
      `${disabledFlag} must be rejected`,
    );
  }

  const nonFlags = clone(passedReport());
  nonFlags.browser.launchArgs.push("about:blank");
  assert.ok(
    hasError(nonFlags, "non-empty array of browser flag strings"),
  );
});

test("validator rejects non-headless, non-CDP, wrong browser, or incomplete PATH search claims", () => {
  const nonHeadless = clone(passedReport());
  nonHeadless.browser.headless = false;
  assert.ok(hasError(nonHeadless, "report.browser.headless must be true"));

  const headlessFlag = clone(passedReport());
  headlessFlag.browser.headlessFlag = "--headless=old";
  assert.ok(hasError(headlessFlag, 'headlessFlag must be "--headless" or "--headless=new"'));

  const headlessMissing = clone(passedReport());
  headlessMissing.browser.launchArgs = headlessMissing.browser.launchArgs.filter(
    value => value !== "--headless=new",
  );
  assert.ok(
    hasError(headlessMissing, "launchArgs must include the reported headless flag"),
  );

  const nonCdp = clone(passedReport());
  nonCdp.browser.remoteDebugging = false;
  nonCdp.browser.remoteDebuggingPort = null;
  assert.ok(hasError(nonCdp, "report.browser.remoteDebugging must be true"));
  assert.ok(hasError(nonCdp, "report.browser.remoteDebuggingPort must be an integer"));

  const missingCdpPort = clone(passedReport());
  missingCdpPort.browser.launchArgs = missingCdpPort.browser.launchArgs.filter(
    value => value !== "--remote-debugging-port=0",
  );
  assert.ok(hasError(missingCdpPort, "--remote-debugging-port=0"));

  const missingCdpAddress = clone(passedReport());
  missingCdpAddress.browser.launchArgs =
    missingCdpAddress.browser.launchArgs.filter(
      value => value !== "--remote-debugging-address=127.0.0.1",
    );
  assert.ok(hasError(missingCdpAddress, "--remote-debugging-address=127.0.0.1"));

  const wrongBinary = clone(passedReport());
  wrongBinary.browser.binary = "firefox";
  assert.ok(hasError(wrongBinary, "report.browser.binary must be one of"));

  const wrongUserAgent = clone(passedReport());
  wrongUserAgent.browser.userAgent = "Mozilla/5.0 Firefox/128.0";
  assert.ok(
    hasError(wrongUserAgent, "report.browser.userAgent must identify Chrome or Chromium"),
  );

  const incompleteSearch = clone(passedReport());
  incompleteSearch.browser.searched = incompleteSearch.browser.searched.filter(
    value => value !== "google-chrome-stable",
  );
  assert.ok(
    hasError(incompleteSearch, 'report.browser.searched must include "google-chrome-stable"'),
  );
});

test("validator rejects wrong boundary, scene shape, paths, and claims scope", () => {
  const wrongBoundary = clone(passedReport());
  wrongBoundary.evidenceBoundary = "webgpu-headless-swiftshader";
  assert.ok(hasError(wrongBoundary, "report.evidenceBoundary must be"));

  const wrongProbe = clone(passedReport());
  wrongProbe.probe = "navigator.gpu";
  assert.ok(hasError(wrongProbe, "report.probe must be"));

  const wrongScene = clone(passedReport());
  wrongScene.scene = "rect";
  assert.ok(hasError(wrongScene, "report.scene must be"));

  const wrongTarget = clone(passedReport());
  wrongTarget.target = "native";
  assert.ok(hasError(wrongTarget, 'report.target must be "wasm-gc"'));

  const wrongRoute = clone(passedReport());
  wrongRoute.presenterRoute = "WebGpuRenderer -> Canvas";
  assert.ok(hasError(wrongRoute, "report.presenterRoute must be"));

  const wrongSize = clone(passedReport());
  wrongSize.sceneSize.height = 63;
  assert.ok(hasError(wrongSize, "report.sceneSize must be"));

  const wrongPixelCount = clone(passedReport());
  wrongPixelCount.pixelCount = 6143;
  assert.ok(hasError(wrongPixelCount, "report.pixelCount must be 6144"));

  const wrongPaths = clone(passedReport());
  wrongPaths.paths.report = "artifacts/elsewhere/report.json";
  assert.ok(hasError(wrongPaths, "report.paths.report must be"));

  const wrongScope = clone(passedReport());
  wrongScope.claimsScope = "full-sun-webgpu";
  assert.ok(hasError(wrongScope, "report.claimsScope must be"));
});

test("validator rejects every truthy claim field and forbidden claim key", () => {
  for (const key of CLAIM_KEYS) {
    const report = clone(passedReport());
    report.claims[key] = true;
    assert.ok(
      hasError(report, `report.claims.${key} must be false`),
      `truthy claims.${key} must be rejected`,
    );
  }

  const missingClaim = clone(passedReport());
  delete missingClaim.claims.gatePass;
  assert.ok(hasError(missingClaim, "report.claims must contain exactly these fields"));

  const extraClaim = clone(passedReport());
  extraClaim.claims.extra = false;
  assert.ok(hasError(extraClaim, "report.claims must contain exactly these fields"));

  const forbiddenKey = clone(passedReport());
  forbiddenKey.hardwareGpuAdapter = true;
  assert.ok(hasError(forbiddenKey, "hardwareGpuAdapter must not claim"));
});

test("validator rejects un-negated forbidden claim text and accepts explicit negations", () => {
  const forbiddenPhrases = [
    "full Sun WebGPU rendering is implemented",
    "hardware gpu available",
    "physical browser L3 evidence",
    "frame-time timing measurement",
    "parity achieved",
    "superiority over Canvas2D",
    "gate pass confirmed",
  ];
  for (const phrase of forbiddenPhrases) {
    const report = clone(passedReport());
    report.note = phrase;
    assert.ok(
      errorsFor(report).some(error => error.includes("must not claim")),
      `forbidden phrase must be rejected: ${phrase}`,
    );
  }

  const negated = clone(passedReport());
  negated.note =
    "This probe is not full Sun WebGPU rendering, not hardware GPU, not physical browser L3, no timing, not parity, not superiority, and not gate pass evidence.";
  assert.deepEqual(errorsFor(negated), []);
});

test("validator rejects invalid, fabricated, or smuggled unavailable reports", () => {
  const invalidStage = clone(unavailableReport("requestAdapter"));
  invalidStage.unavailableStage = "shaderCompile";
  assert.ok(hasError(invalidStage, "report.unavailableStage must be one of"));

  const shortReason = clone(unavailableReport("requestAdapter"));
  shortReason.unavailableReason = "stopped";
  assert.ok(hasError(shortReason, "must explain the exact fail-closed stage"));

  const smuggledTransfer = clone(unavailableReport("checksum"));
  smuggledTransfer.upload = passedReport().upload;
  smuggledTransfer.readback = passedReport().readback;
  assert.ok(hasError(smuggledTransfer, 'must not carry report.upload evidence'));
  assert.ok(hasError(smuggledTransfer, 'must not carry report.readback evidence'));

  const navigatorAttempt = clone(unavailableReport("navigator.gpu"));
  navigatorAttempt.attempts = [
    { powerPreference: "default", adapterFound: false, error: null },
  ];
  assert.ok(
    hasError(
      navigatorAttempt,
      'unavailableStage "navigator.gpu" must not include report.attempts',
    ),
  );

  const navigatorGpuClaimed = clone(unavailableReport("navigator.gpu"));
  navigatorGpuClaimed.page.hasGpu = true;
  assert.ok(
    hasError(navigatorGpuClaimed, 'unavailableStage "navigator.gpu" requires page.hasGpu false'),
  );

  const requestAdapterTrue = clone(unavailableReport("requestAdapter"));
  requestAdapterTrue.attempts[0].adapterFound = true;
  assert.ok(
    hasError(
      requestAdapterTrue,
      'unavailableStage "requestAdapter" must not report adapterFound true',
    ),
  );

  const requestAdapterMissingAttempt = clone(unavailableReport("requestAdapter"));
  requestAdapterMissingAttempt.attempts.pop();
  assert.ok(
    hasError(
      requestAdapterMissingAttempt,
      'unavailableStage "requestAdapter" requires default and low-power attempts',
    ),
  );

  const requestAdapterAdapter = clone(unavailableReport("requestAdapter"));
  requestAdapterAdapter.adapter = passedReport().adapter;
  assert.ok(
    hasError(
      requestAdapterAdapter,
      'unavailableStage "requestAdapter" must not include report.adapter',
    ),
  );

  const requestDeviceDevice = clone(unavailableReport("requestDevice"));
  requestDeviceDevice.device = { present: true, queuePresent: false };
  assert.ok(
    hasError(requestDeviceDevice, 'unavailableStage "requestDevice" must not include report.device'),
  );

  const queueTrue = clone(unavailableReport("queue"));
  queueTrue.device.queuePresent = true;
  assert.ok(hasError(queueTrue, "report.device.queuePresent must be false"));

  const queueNoAdapter = clone(unavailableReport("queue"));
  queueNoAdapter.adapter.isFallbackAdapter = false;
  assert.ok(
    hasError(queueNoAdapter, "report.adapter.isFallbackAdapter must be true"),
  );

  const insecure = clone(unavailableReport("requestAdapter"));
  insecure.page.secureContext = false;
  assert.ok(hasError(insecure, "unavailable probe requires page.secureContext to be true"));

  const missingAssets = clone(unavailableReport("requestAdapter"));
  delete missingAssets.assets;
  delete missingAssets.sunFrame;
  assert.ok(hasError(missingAssets, "report.assets must be an object"));
  assert.ok(hasError(missingAssets, "report.sunFrame must be an object"));
});

test("validator rejects invalid skipped forms and smuggled observations", () => {
  const wrongCode = clone(skippedReport());
  wrongCode.skipCode = "browser-missing";
  assert.ok(hasError(wrongCode, 'report.skipCode must be "no-system-browser-binary"'));

  const wrongReason = clone(skippedReport());
  wrongReason.skipReason = "No browser found on the host, so the probe did not run.";
  assert.ok(hasError(wrongReason, "skipReason must explain"));

  const missingCandidate = clone(skippedReport());
  missingCandidate.browser.searched = missingCandidate.browser.searched.filter(
    value => value !== "chrome",
  );
  assert.ok(hasError(missingCandidate, 'report.browser.searched must include "chrome"'));

  const launchedSkip = clone(skippedReport());
  launchedSkip.browser.launchArgs = ["--headless=new"];
  assert.ok(hasError(launchedSkip, "report.browser.launchArgs must be null"));

  const headlessSkip = clone(skippedReport());
  headlessSkip.browser.headless = true;
  assert.ok(
    hasError(headlessSkip, "report.browser.headless and remoteDebugging must be false"),
  );

  const smuggledPage = clone(skippedReport());
  smuggledPage.page = { secureContext: true, hasGpu: true, gpuType: "object" };
  smuggledPage.attempts = [];
  assert.ok(hasError(smuggledPage, "skipped report must not include report.page"));
  assert.ok(hasError(smuggledPage, "skipped report must not include report.attempts"));
});

test("repeat comparison accepts volatile timestamp/port/diagnostic differences only", () => {
  const primary = passedReport();
  const repeat = clone(primary);
  repeat.generatedAt = "2026-12-31T00:10:00.000Z";
  repeat.browser.remoteDebuggingPort = 41234;
  repeat.browser.diagnostics = "volatile diagnostic text";
  repeat.browser.stdout = "volatile stdout";
  repeat.browser.stderr = "volatile stderr";
  const result = compareRepeatPresentationReports(primary, repeat);
  assert.deepEqual(result.errors, []);
  assert.equal(result.valid, true);
  assert.equal(result.status, "passed");
});

test("repeat comparison rejects changed evidence fields, mismatched statuses, and invalid reports", () => {
  const primary = passedReport();

  const changedPath = clone(primary);
  changedPath.browser.binaryPath = "/usr/bin/google-chrome";
  const pathResult = compareRepeatPresentationReports(primary, changedPath);
  assert.equal(pathResult.valid, false);
  assert.ok(
    pathResult.errors.some(error =>
      error.includes("browser.binaryPath"),
    ),
  );

  const changedFeatures = clone(primary);
  changedFeatures.adapter.features.push("shader-f16");
  const featureResult = compareRepeatPresentationReports(primary, changedFeatures);
  assert.equal(featureResult.valid, false);
  assert.ok(
    featureResult.errors.some(error => error.includes("adapter.features")),
  );

  const reorderedFeatures = clone(primary);
  reorderedFeatures.adapter.features.reverse();
  const orderResult = compareRepeatPresentationReports(primary, reorderedFeatures);
  assert.equal(orderResult.valid, false);
  assert.ok(
    orderResult.errors.some(error => error.includes("adapter.features")),
  );

  const statusResult = compareRepeatPresentationReports(
    primary,
    unavailableReport("requestAdapter"),
  );
  assert.equal(statusResult.valid, false);
  assert.ok(statusResult.errors.some(error => error.includes("repeat status mismatch")));

  const invalidRepeat = clone(primary);
  invalidRepeat.readback.byteCount = 6144;
  const invalidResult = compareRepeatPresentationReports(primary, invalidRepeat);
  assert.equal(invalidResult.valid, false);
  assert.ok(invalidResult.errors.some(error => error.startsWith("repeat report:")));
});

test("validator's canonical base64 decoder rejects wrong or noncanonical byte representations", () => {
  assert.equal(decodeCanonicalBase64(""), null);
  assert.equal(decodeCanonicalBase64("AAECAwQ"), null);
  const canonical = Buffer.from([0, 1, 2, 3, 4]).toString("base64");
  assert.deepEqual(
    Array.from(decodeCanonicalBase64(canonical)),
    [0, 1, 2, 3, 4],
  );
  assert.equal(decodeCanonicalBase64(`${canonical}\n`), null);
  assert.equal(EXPECTED_SCENE_CHECKSUM, "2412021406753178770");
});
