#!/usr/bin/env node

import assert from "node:assert/strict";
import test from "node:test";

import {
  buildExpectedImageEncoding,
  buildImageFixture,
  IMAGE_DRAW_COUNT,
  IMAGE_INDEX_BUFFER_USAGE,
  IMAGE_INDEX_COUNT,
  IMAGE_INPUT_TEXTURE_USAGE,
  IMAGE_OUTPUT_TEXTURE_USAGE,
  IMAGE_PIXEL_COUNT,
  IMAGE_READBACK_BUFFER_USAGE,
  IMAGE_SAMPLER_DESCRIPTOR,
  IMAGE_SCENE,
  IMAGE_SCENE_HEIGHT,
  IMAGE_SCENE_WIDTH,
  IMAGE_TEXTURE_BYTE_COUNT,
  IMAGE_TEXTURE_HEIGHT,
  IMAGE_TEXTURE_UPLOAD_BYTE_COUNT,
  IMAGE_TEXTURE_UPLOAD_BYTES_PER_ROW,
  IMAGE_TEXTURE_UPLOAD_ROWS,
  IMAGE_TEXTURE_WIDTH,
  IMAGE_VERTEX_ATTRIBUTES,
  IMAGE_VERTEX_BUFFER_USAGE,
  IMAGE_VERTEX_COUNT,
  IMAGE_VERTEX_STRIDE_BYTES,
} from "./image-fixture.mjs";
import {
  fixtureEncoding,
  fixtureReference,
  fixtureTextureBytes,
  mutatedFixtureBytes,
  readImageShaderSource,
  runWasmImageProbe,
} from "./image-probe-harness.mjs";

const FIXTURE = buildImageFixture();
const ENCODING = buildExpectedImageEncoding();
const SHADER_SOURCE = readImageShaderSource();

const sameBytes = (left, right) =>
  Buffer.compare(Buffer.from(left), Buffer.from(right)) === 0;

const IMAGE_CORNER_OFFSET =
  ((IMAGE_SCENE.rect.y + 1) * IMAGE_SCENE_WIDTH + IMAGE_SCENE.rect.x) * 4;
const BACKGROUND_CORNER_OFFSET = 0;

const assertExactFixtureFallback = result => {
  assert.equal(result.fallback.canvas.frameCount, 1);
  assert.equal(result.fallback.canvas.counters.putImageDataCalls, 1);
  assert.equal(result.fallback.canvas.counters.getImageDataCalls, 1);
  assert.equal(result.fallback.canvas.domCanvas, true);
  assert.equal(result.fallback.canvas.fakeCanvas, false);
  assert.equal(result.fallback.checksum, FIXTURE.checksum);
  assert.equal(
    result.fallback.canvas.domReadbackChecksum,
    FIXTURE.checksum,
  );
  assert.ok(sameBytes(result.fallback.canvas.lastFrame, FIXTURE.bytes));
  assert.ok(sameBytes(result.fallback.canvas.domReadback, FIXTURE.bytes));
  assert.equal(result.fake.canvas.frameCount, 0);
  assert.equal(result.fake.canvas.counters.putImageDataCalls, 0);
  assert.equal(result.probe.canvasPresentCount, 1);
  assert.equal(result.probe.cleanupCalled, 1);
};

test("supported image fixture uploads texture bytes and draws exact readback", async () => {
  const result = await runWasmImageProbe();
  assert.equal(result.startRoute, 0);
  assert.equal(result.finishRoute, 1);
  assert.equal(result.probe.routeCode, 1);
  assert.equal(result.probe.failureStage, 0);
  assert.equal(result.probe.sceneReason, 0);
  assert.equal(result.prepareResult.ok, true);

  assert.equal(result.reference.ready, true);
  assert.equal(result.reference.wordCount, IMAGE_PIXEL_COUNT);
  assert.equal(result.reference.checksum, FIXTURE.checksum);
  assert.ok(sameBytes(result.reference.bytes, FIXTURE.bytes));
  assert.equal(result.reference.textureWidth, IMAGE_TEXTURE_WIDTH);
  assert.equal(result.reference.textureHeight, IMAGE_TEXTURE_HEIGHT);
  assert.equal(
    result.reference.textureByteCount,
    IMAGE_TEXTURE_BYTE_COUNT,
  );
  assert.equal(result.reference.probes.length, FIXTURE.probes.length);
  assert.deepEqual(
    result.reference.probes.map(probe => probe.rgba),
    FIXTURE.probes.map(probe => [...probe.rgba]),
  );

  assert.equal(result.fake.writes.length, 2);
  assert.equal(result.fake.writes[0].label, "sun-image-vertices");
  assert.equal(result.fake.writes[0].offset, 0);
  assert.equal(result.fake.writes[0].bytes.length, 64);
  assert.ok(
    sameBytes(result.fake.writes[0].bytes, ENCODING.vertexBytes),
  );
  assert.equal(result.fake.writes[1].label, "sun-image-indices");
  assert.equal(result.fake.writes[1].offset, 0);
  assert.equal(result.fake.writes[1].bytes.length, 24);
  assert.ok(
    sameBytes(result.fake.writes[1].bytes, ENCODING.indices),
  );

  assert.equal(result.fake.uploads.length, 1);
  assert.equal(
    result.fake.uploads[0].textureLabel,
    "sun-image-input-rgba8unorm",
  );
  assert.equal(result.fake.uploads[0].mipLevel, 0);
  assert.deepEqual(result.fake.uploads[0].origin, [0, 0, 0]);
  assert.equal(result.fake.uploads[0].offset, 0);
  assert.equal(
    result.fake.uploads[0].bytesPerRow,
    IMAGE_TEXTURE_UPLOAD_BYTES_PER_ROW,
  );
  assert.equal(
    result.fake.uploads[0].rowsPerImage,
    IMAGE_TEXTURE_UPLOAD_ROWS,
  );
  assert.deepEqual(
    result.fake.uploads[0].copySize,
    [IMAGE_TEXTURE_WIDTH, IMAGE_TEXTURE_HEIGHT, 1],
  );
  assert.equal(
    result.fake.uploads[0].bytes.length,
    IMAGE_TEXTURE_UPLOAD_BYTE_COUNT,
  );
  assert.ok(
    sameBytes(result.fake.uploads[0].bytes, ENCODING.uploadBytes),
  );

  assert.deepEqual(result.fake.buffers, [
    {
      label: "sun-image-vertices",
      size: 64,
      usage: IMAGE_VERTEX_BUFFER_USAGE,
      destroyed: true,
    },
    {
      label: "sun-image-indices",
      size: 24,
      usage: IMAGE_INDEX_BUFFER_USAGE,
      destroyed: true,
    },
    {
      label: "sun-image-readback",
      size: IMAGE_PIXEL_COUNT * 4,
      usage: IMAGE_READBACK_BUFFER_USAGE,
      destroyed: true,
    },
  ]);
  assert.deepEqual(result.fake.textures, [
    {
      label: "sun-image-input-rgba8unorm",
      size: [IMAGE_TEXTURE_WIDTH, IMAGE_TEXTURE_HEIGHT, 1],
      format: "rgba8unorm",
      usage: IMAGE_INPUT_TEXTURE_USAGE,
      destroyed: true,
    },
    {
      label: "sun-image-offscreen-rgba8unorm",
      size: [IMAGE_SCENE_WIDTH, IMAGE_SCENE_HEIGHT, 1],
      format: "rgba8unorm",
      usage: IMAGE_OUTPUT_TEXTURE_USAGE,
      destroyed: true,
    },
  ]);
  assert.deepEqual(result.fake.samplers, [
    {
      label: IMAGE_SAMPLER_DESCRIPTOR.label,
      descriptor: { ...IMAGE_SAMPLER_DESCRIPTOR },
    },
  ]);
  assert.equal(result.fake.bindGroups.length, 1);
  assert.equal(
    result.fake.bindGroups[0].label,
    "sun-image-texture-bind-group",
  );
  assert.equal(result.fake.bindGroups[0].layout.kind, "bindGroupLayout");
  assert.equal(result.fake.bindGroups[0].layout.groupIndex, 0);
  assert.equal(result.fake.bindGroups[0].entries.length, 2);
  assert.equal(result.fake.bindGroups[0].entries[0].binding, 0);
  assert.equal(result.fake.bindGroups[0].entries[0].resource.kind, "textureView");
  assert.equal(
    result.fake.bindGroups[0].entries[0].resource.texture.label,
    "sun-image-input-rgba8unorm",
  );
  assert.equal(result.fake.bindGroups[0].entries[1].binding, 1);
  assert.equal(
    result.fake.bindGroups[0].entries[1].resource.label,
    IMAGE_SAMPLER_DESCRIPTOR.label,
  );

  assert.equal(result.fake.draws.length, IMAGE_DRAW_COUNT);
  assert.equal(result.fake.draws[0].firstIndex, 0);
  assert.equal(result.fake.draws[0].indexCount, IMAGE_INDEX_COUNT);
  assert.equal(result.fake.draws[0].instanceCount, 1);
  assert.equal(result.fake.draws[0].baseVertex, 0);
  assert.equal(result.fake.draws[0].passDescriptor.label, "sun-image-render-pass");
  assert.equal(result.fake.copies.length, 1);
  assert.deepEqual(
    result.fake.copies[0].copySize,
    [IMAGE_SCENE_WIDTH, IMAGE_SCENE_HEIGHT, 1],
  );
  assert.equal(
    result.fake.copies[0].source.texture.label,
    "sun-image-offscreen-rgba8unorm",
  );
  assert.equal(
    result.fake.copies[0].destination.buffer.label,
    "sun-image-readback",
  );
  assert.equal(result.fake.copies[0].destination.bytesPerRow, 256);
  assert.equal(result.fake.copies[0].destination.rowsPerImage, 48);

  assert.equal(result.fake.shaderModules.length, 1);
  assert.equal(result.fake.shaderModules[0].code, SHADER_SOURCE);
  assert.equal(result.fake.shaderModules[0].usedByPipeline, true);
  assert.equal(result.fake.pipelines.length, 1);
  assert.equal(
    result.fake.pipelines[0].label,
    "sun-image-texture-sampler",
  );
  assert.equal(
    result.fake.pipelines[0].descriptor.vertex.entryPoint,
    "vertex_main",
  );
  assert.equal(
    result.fake.pipelines[0].descriptor.fragment.entryPoint,
    "fragment_main",
  );
  assert.deepEqual(
    result.fake.pipelines[0].descriptor.vertex.buffers[0].attributes,
    IMAGE_VERTEX_ATTRIBUTES.map(attribute => ({ ...attribute })),
  );
  assert.equal(
    result.fake.pipelines[0].descriptor.vertex.buffers[0].arrayStride,
    IMAGE_VERTEX_STRIDE_BYTES,
  );
  assert.deepEqual(result.fake.errorScopes, [
    "pipeline",
    "imageDraw",
    "copy",
  ]);

  assert.equal(result.readbackResult.ok, true);
  assert.equal(result.readbackResult.bytes.length, FIXTURE.bytes.length);
  assert.ok(sameBytes(result.readbackResult.bytes, FIXTURE.bytes));
  assert.ok(sameBytes(result.platform.mappedBytes, FIXTURE.bytes));
  assert.equal(result.probe.hasParity, 1);
  assert.equal(result.probe.checksumMatches, 1);
  assert.equal(result.probe.readbackMatchesCpu, 1);
  assert.equal(result.probe.backgroundExact, 1);
  assert.equal(result.probe.imageExact, 1);
  assert.equal(result.probe.imageMaxDelta, 0);
  assert.equal(result.probe.nonClearPixelCount, 256);
  assert.equal(result.probe.imagePixelCount, 256);
  assert.equal(result.probe.probeCount, FIXTURE.probes.length);
  assert.equal(result.probe.probesExact, 1);
  assert.equal(result.probe.expectedChecksum, FIXTURE.checksum);
  assert.equal(result.probe.actualChecksum, FIXTURE.checksum);
  assert.equal(result.probe.vertexCount, IMAGE_VERTEX_COUNT);
  assert.equal(result.probe.indexCount, IMAGE_INDEX_COUNT);
  assert.equal(result.probe.drawCount, IMAGE_DRAW_COUNT);
  assert.equal(result.probe.vertexStrideBytes, IMAGE_VERTEX_STRIDE_BYTES);
  assert.equal(result.probe.indexFormatU32, 1);
  assert.equal(result.probe.textureWidth, IMAGE_TEXTURE_WIDTH);
  assert.equal(result.probe.textureHeight, IMAGE_TEXTURE_HEIGHT);
  assert.equal(result.probe.textureByteCount, IMAGE_TEXTURE_BYTE_COUNT);
  assert.equal(
    result.probe.textureWordCount,
    IMAGE_TEXTURE_UPLOAD_BYTE_COUNT / 4,
  );
  assert.equal(
    result.probe.textureUploadByteCount,
    IMAGE_TEXTURE_UPLOAD_BYTE_COUNT,
  );
  assert.equal(
    result.probe.textureUploadBytesPerRow,
    IMAGE_TEXTURE_UPLOAD_BYTES_PER_ROW,
  );
  assert.equal(result.probe.textureUploadRows, IMAGE_TEXTURE_UPLOAD_ROWS);
  assert.equal(result.probe.readbackByteCount, FIXTURE.bytes.length);
  assert.equal(result.probe.readbackWordCount, FIXTURE.bytes.length / 4);

  assert.equal(result.platform.statusCode, 0);
  assert.equal(result.platform.evidence.route, "WebGpuImageSession -> sun_webgpu scalar bridge -> SunWebGpuImagePlatform");
  assert.equal(result.platform.evidence.boundary, "webgpu-swiftshader-software-adapter-sun-geometry-image-draw-not-hardware-gpu-not-physical-browser-L3-not-full-renderer-not-timing");
  assert.equal(result.platform.evidence.shader.textureSamplerShader, true);
  assert.equal(result.platform.evidence.shader.textureSampleLevelCalls, 1);
  assert.equal(result.platform.evidence.shader.fullscreenQuadShader, false);
  assert.equal(result.platform.evidence.shader.cpuFrameTextureUpload, false);
  assert.equal(result.platform.evidence.inputTexture.label, "sun-image-input-rgba8unorm");
  assert.equal(result.platform.evidence.inputTexture.width, IMAGE_TEXTURE_WIDTH);
  assert.equal(result.platform.evidence.inputTexture.height, IMAGE_TEXTURE_HEIGHT);
  assert.equal(result.platform.evidence.inputTexture.format, "rgba8unorm");
  assert.equal(result.platform.evidence.inputTexture.usage, IMAGE_INPUT_TEXTURE_USAGE);
  assert.equal(result.platform.evidence.inputTexture.sourceByteCount, IMAGE_TEXTURE_BYTE_COUNT);
  assert.equal(result.platform.evidence.inputTexture.uploadByteCount, IMAGE_TEXTURE_UPLOAD_BYTE_COUNT);
  assert.equal(result.platform.evidence.inputTexture.uploadBytesPerRow, IMAGE_TEXTURE_UPLOAD_BYTES_PER_ROW);
  assert.equal(result.platform.evidence.inputTexture.uploadRows, IMAGE_TEXTURE_UPLOAD_ROWS);
  assert.equal(result.platform.evidence.inputTexture.writeTextureCalls, 1);
  assert.equal(result.platform.evidence.inputTexture.textureUploadCalls, 1);
  assert.equal(result.platform.evidence.inputTexture.cpuFrameTextureUploads, 0);
  assert.equal(result.platform.evidence.inputTexture.uploaded, true);
  assert.equal(result.platform.evidence.inputTexture.cpuFrameTextureUpload, false);
  assert.equal(result.platform.evidence.outputTexture.width, IMAGE_SCENE_WIDTH);
  assert.equal(result.platform.evidence.outputTexture.height, IMAGE_SCENE_HEIGHT);
  assert.equal(result.platform.evidence.outputTexture.format, "rgba8unorm");
  assert.equal(result.platform.evidence.outputTexture.usage, IMAGE_OUTPUT_TEXTURE_USAGE);
  assert.equal(result.platform.evidence.sampler.nearestFiltering, true);
  assert.equal(result.platform.evidence.sampler.magFilter, "nearest");
  assert.equal(result.platform.evidence.sampler.minFilter, "nearest");
  assert.equal(result.platform.evidence.sampler.mipmapFilter, "nearest");
  assert.equal(result.platform.evidence.sampler.addressModeU, "clamp-to-edge");
  assert.equal(result.platform.evidence.sampler.addressModeV, "clamp-to-edge");
  assert.equal(result.platform.evidence.render.renderPasses, 1);
  assert.equal(result.platform.evidence.render.drawCalls, 1);
  assert.equal(result.platform.evidence.render.drawIndexedCalls, 1);
  assert.equal(result.platform.evidence.render.imageDrawCalls, 1);
  assert.equal(result.platform.evidence.render.geometryOnly, false);
  assert.equal(result.platform.evidence.render.imageDrawOnly, true);
  assert.equal(result.platform.evidence.render.fullscreenQuad, false);
  assert.equal(
    result.platform.evidence.render.texelSource,
    "texture-sampled-axis-aligned-quad",
  );
  assert.equal(result.platform.evidence.copy.copyOperations, 1);
  assert.equal(result.platform.evidence.copy.bufferSize, FIXTURE.bytes.length);
  assert.equal(result.platform.evidence.readback.mapped, true);
  assert.equal(result.platform.evidence.readback.bytesRead, FIXTURE.bytes.length);
  assert.equal(result.platform.evidence.presentation.presentCalls, 1);
  assert.equal(result.platform.evidence.presentation.domCanvas, true);
  assert.equal(result.platform.evidence.presentation.canvasId, "sun-wasm-webgpu-image");

  assert.deepEqual(result.platform.counters, {
    bufferCreates: 3,
    writeBufferCalls: 2,
    textureCreates: 2,
    samplerCreates: 1,
    bindGroupCreates: 1,
    shaderModulesCreated: 1,
    renderPipelinesCreated: 1,
    renderPasses: 1,
    drawCalls: 1,
    imageDrawCalls: 1,
    copyOperations: 1,
    submittedCommandBuffers: 1,
    mapCalls: 1,
    readbackBytesRead: FIXTURE.bytes.length,
    presentCalls: 1,
    textureUploadCalls: 1,
    writeTextureCalls: 1,
    cpuFrameTextureUploads: 0,
    cleanupCalls: 1,
    destroyedBuffers: 3,
    destroyedTextures: 2,
    destroyedDevices: 1,
  });
  assert.equal(result.platform.warnings.length, 0);
  assert.equal(result.platform.acquisitionEvidence.adapter.isFallbackAdapter, true);
  assert.equal(result.platform.acquisitionEvidence.devicePresent, true);
  assert.equal(result.platform.acquisitionEvidence.queuePresent, true);

  assert.equal(result.fake.canvas.frameCount, 1);
  assert.equal(result.fake.canvas.counters.putImageDataCalls, 1);
  assert.equal(result.fake.canvas.counters.getImageDataCalls, 1);
  assert.equal(result.fake.canvas.domReadbackChecksum, FIXTURE.checksum);
  assert.ok(sameBytes(result.fake.canvas.domReadback, FIXTURE.bytes));
  assert.equal(result.fallback.canvas.frameCount, 0);
  assert.equal(result.fallback.canvas.counters.putImageDataCalls, 0);
});

test("image pixel or background mismatches fail closed without fabricating parity", async () => {
  for (const [label, offset] of [
    ["image-pixel", IMAGE_CORNER_OFFSET],
    ["background-pixel", BACKGROUND_CORNER_OFFSET],
  ]) {
    const result = await runWasmImageProbe({
      readbackBytes: mutatedFixtureBytes(offset),
    });
    assert.equal(result.startRoute, 0, label);
    assert.equal(result.finishRoute, 2, label);
    assert.equal(result.probe.routeCode, 2, label);
    assert.equal(result.probe.failureStage, 13, label);
    assert.equal(result.probe.hasParity, 1, label);
    assert.equal(result.probe.checksumMatches, 0, label);
    assert.equal(result.probe.readbackMatchesCpu, 0, label);
    assert.notEqual(result.probe.actualChecksum, FIXTURE.checksum, label);
    assert.equal(result.platform.counters.presentCalls, 0, label);
    assert.equal(result.platform.counters.cleanupCalls, 1, label);
    assert.equal(result.platform.counters.textureUploadCalls, 1, label);
    assert.equal(result.platform.counters.cpuFrameTextureUploads, 0, label);
    assertExactFixtureFallback(result);
  }
});

test("invalid image scenes fail closed at scene validation without GPU pixels", async () => {
  const expectedReasons = new Map([
    [1, 16],
    [2, 17],
    [3, 18],
    [4, 19],
    [5, 105],
    [6, 14],
  ]);
  for (const [variant, reason] of expectedReasons) {
    const result = await runWasmImageProbe({ variant });
    assert.equal(result.startRoute, 3, `variant ${variant} start route`);
    assert.equal(result.finishRoute, 3, `variant ${variant} finish route`);
    assert.equal(result.probe.routeCode, 3, `variant ${variant} route`);
    assert.equal(result.probe.failureStage, 16, `variant ${variant} stage`);
    assert.equal(result.probe.sceneReason, reason, `variant ${variant} reason`);
    assert.equal(result.platform.counters.bufferCreates, 0);
    assert.equal(result.platform.counters.writeBufferCalls, 0);
    assert.equal(result.platform.counters.textureCreates, 0);
    assert.equal(result.platform.counters.writeTextureCalls, 0);
    assert.equal(result.platform.counters.textureUploadCalls, 0);
    assert.equal(result.platform.counters.samplerCreates, 0);
    assert.equal(result.platform.counters.bindGroupCreates, 0);
    assert.equal(result.platform.counters.renderPasses, 0);
    assert.equal(result.platform.counters.drawCalls, 0);
    assert.equal(result.platform.counters.imageDrawCalls, 0);
    assert.equal(result.platform.counters.copyOperations, 0);
    assert.equal(result.platform.counters.presentCalls, 0);
    assert.equal(result.platform.counters.cpuFrameTextureUploads, 0);
    assert.equal(result.platform.counters.cleanupCalls, 1);
    assert.equal(result.platform.counters.destroyedDevices, 1);
    assert.equal(result.fake.writes.length, 0);
    assert.equal(result.fake.uploads.length, 0);
    assert.equal(result.fake.draws.length, 0);
    assert.equal(result.fake.canvas.frameCount, 0);
    assert.equal(result.fake.canvas.counters.putImageDataCalls, 0);
    assert.equal(result.fallback.canvas.frameCount, 0);
    assert.equal(result.fallback.canvas.counters.putImageDataCalls, 0);
    assert.equal(result.probe.canvasPresentCount, 0);
    assert.equal(result.probe.hasParity, 0);
  }
});

const FAILURE_CASES = Object.freeze([
  ["navigator.gpu", 1, { omitGpu: true }, 2],
  ["requestAdapter", 2, { failures: { requestAdapter: "null" } }, 2],
  ["requestDevice", 3, { failures: { requestDevice: "null" } }, 2],
  ["queue", 4, { failures: { requestDevice: "noQueue" } }, 2],
  ["buffer", 5, { failures: { buffer: "vertexNull" } }, 2],
  ["texture", 6, { failures: { texture: "createNull" } }, 2],
  ["shader", 7, { failures: { shader: "compileError" } }, 0],
  ["pipeline", 8, { failures: { pipeline: "createNull" } }, 2],
  ["image-copy", 10, { failures: { copy: "copyThrow" } }, 2],
  ["image-map", 11, { failures: { map: "mapReject" } }, 0],
  ["image-readback", 12, { failures: { readback: "shortRange" } }, 0],
  ["image-checksum", 13, { readbackBytes: mutatedFixtureBytes(IMAGE_CORNER_OFFSET) }, 0],
  ["image-present", 14, { failures: { present: "contextNull" } }, 0],
  ["image-texture-upload-throw", 19, { failures: { textureUpload: "writeTextureThrow" } }, 2],
  ["image-texture-upload-null", 19, { failures: { textureUpload: "writeTextureNull" } }, 2],
  ["image-texture-upload-missing", 19, { failures: { textureUpload: "writeTextureMissing" } }, 2],
  ["image-sampler-throw", 20, { failures: { sampler: "createThrow" } }, 2],
  ["image-sampler-null", 20, { failures: { sampler: "createNull" } }, 2],
  ["image-sampler-missing", 20, { failures: { sampler: "missingCreate" } }, 2],
  ["image-bind-group-throw", 21, { failures: { bindGroup: "createThrow" } }, 2],
  ["image-bind-group-null", 21, { failures: { bindGroup: "createNull" } }, 2],
  ["image-bind-group-missing", 21, { failures: { bindGroup: "missingCreate" } }, 2],
  ["image-bind-layout-null", 21, { failures: { bindGroup: "layoutNull" } }, 2],
  ["image-bind-layout-throw", 21, { failures: { bindGroup: "layoutThrow" } }, 2],
  ["image-bind-layout-missing", 21, { failures: { bindGroup: "layoutMissing" } }, 2],
  ["image-draw-encoder-throw", 22, { failures: { imageDraw: "encoderThrow" } }, 2],
  ["image-draw-encoder-null", 22, { failures: { imageDraw: "encoderNull" } }, 2],
  ["image-draw-encoder-missing", 22, { failures: { imageDraw: "missingEncoder" } }, 2],
  ["image-draw-pass-null", 22, { failures: { imageDraw: "beginRenderPassNull" } }, 2],
  ["image-draw-pipeline-throw", 22, { failures: { imageDraw: "setPipelineThrow" } }, 2],
  ["image-draw-bind-throw", 22, { failures: { imageDraw: "setBindGroupThrow" } }, 2],
  ["image-draw-bind-missing", 22, { failures: { imageDraw: "setBindGroupMissing" } }, 2],
  ["image-draw-vertex-throw", 22, { failures: { imageDraw: "setVertexBufferThrow" } }, 2],
  ["image-draw-index-throw", 22, { failures: { imageDraw: "setIndexBufferThrow" } }, 2],
  ["image-draw-call-throw", 22, { failures: { imageDraw: "drawThrow" } }, 2],
  ["image-draw-end-throw", 22, { failures: { imageDraw: "endThrow" } }, 2],
  ["image-draw-scope-push-throw", 22, { failures: { imageDraw: "pushThrow" } }, 2],
  ["image-draw-scope-reject", 22, { failures: { imageDraw: "popReject" } }, 0],
  ["image-draw-scope-error", 22, { failures: { imageDraw: "validationError" } }, 0],
]);

test("image failure stages fail closed or fall back exactly", async () => {
  for (const [name, stage, options, startRoute] of FAILURE_CASES) {
    const result = await runWasmImageProbe(options);
    assert.equal(result.probe.failureStage, stage, `${name} failure stage`);
    assert.equal(result.probe.routeCode, 2, `${name} route code`);
    assert.equal(result.startRoute, startRoute, `${name} start route`);
    assert.equal(result.finishRoute, 2, `${name} finish route`);
    assert.equal(result.platform.counters.presentCalls, 0, `${name} GPU present`);
    assert.equal(result.platform.counters.cpuFrameTextureUploads, 0, `${name} CPU upload`);
    assert.equal(result.platform.counters.cleanupCalls, 1, `${name} cleanup`);
    assertExactFixtureFallback(result);
    if (stage !== 13) {
      assert.equal(result.platform.statusCode, stage, `${name} platform status`);
      assert.ok(
        result.platform.failureReason.length > 0,
        `${name} platform failure reason`,
      );
    }
  }

  const fallbackFailure = await runWasmImageProbe({
    omitGpu: true,
    fallbackFailures: { present: "contextNull" },
  });
  assert.equal(fallbackFailure.probe.routeCode, 3);
  assert.equal(fallbackFailure.probe.failureStage, 15);
  assert.equal(fallbackFailure.startRoute, 3);
  assert.equal(fallbackFailure.finishRoute, 3);
  assert.equal(fallbackFailure.probe.canvasPresentCount, 0);
  assert.equal(fallbackFailure.probe.cleanupCalled, 1);
  assert.equal(fallbackFailure.platform.counters.presentCalls, 0);
  assert.equal(fallbackFailure.platform.counters.cleanupCalls, 1);
  assert.equal(fallbackFailure.fallback.canvas.frameCount, 0);
  assert.equal(fallbackFailure.fallback.canvas.counters.putImageDataCalls, 0);
  assert.equal(fallbackFailure.fallback.checksum, null);
});

test("image cleanup failures record warnings without pretending success", async () => {
  const result = await runWasmImageProbe({
    failures: { cleanup: "throwReadback" },
  });
  assert.equal(result.probe.routeCode, 1);
  assert.equal(result.platform.counters.presentCalls, 1);
  assert.equal(result.platform.counters.cleanupCalls, 1);
  assert.equal(result.platform.counters.destroyedBuffers, 2);
  assert.equal(result.platform.counters.destroyedTextures, 2);
  assert.equal(result.platform.counters.destroyedDevices, 1);
  assert.equal(result.platform.warnings.length, 1);
  assert.match(result.platform.warnings[0], /destroy failed/);
  assert.match(result.platform.warnings[0], /readback/i);
  assert.ok(
    result.platform.evidence.cleanup.warnings.some(warning =>
      /destroy failed/.test(warning),
    ),
  );
});

test("image fixture helpers, texture bytes, and shader stay synchronized", () => {
  const reference = fixtureReference();
  const encoding = fixtureEncoding();
  const textureBytes = fixtureTextureBytes();
  assert.equal(reference.checksum, FIXTURE.checksum);
  assert.ok(sameBytes(reference.bytes, FIXTURE.bytes));
  assert.ok(sameBytes(textureBytes, FIXTURE.textureBytes));
  assert.equal(textureBytes.length, IMAGE_TEXTURE_BYTE_COUNT);
  assert.equal(
    encoding.uploadBytes.length,
    IMAGE_TEXTURE_UPLOAD_BYTE_COUNT,
  );
  assert.equal(
    encoding.uploadBytesPerRow,
    IMAGE_TEXTURE_UPLOAD_BYTES_PER_ROW,
  );
  assert.equal(encoding.uploadRows, IMAGE_TEXTURE_UPLOAD_ROWS);
  assert.ok(sameBytes(encoding.uploadBytes, FIXTURE.uploadBytes));
  assert.ok(sameBytes(encoding.vertexBytes, ENCODING.vertexBytes));
  assert.ok(sameBytes(encoding.indices, ENCODING.indices));
  assert.deepEqual(encoding.draws, [{ firstIndex: 0, indexCount: IMAGE_INDEX_COUNT }]);
  assert.match(SHADER_SOURCE, /fn vertex_main/);
  assert.match(SHADER_SOURCE, /VertexOutput\(vec4f\(clip_position, 0\.0, 1\.0\), uv\)/);
  assert.match(SHADER_SOURCE, /fn fragment_main/);
  assert.match(SHADER_SOURCE, /textureSampleLevel\s*\(/);
  assert.match(SHADER_SOURCE, /texture_2d<f32>/);
  assert.match(SHADER_SOURCE, /\bsampler\b/);
  assert.doesNotMatch(SHADER_SOURCE, /textureLoad\s*\(/);
});
