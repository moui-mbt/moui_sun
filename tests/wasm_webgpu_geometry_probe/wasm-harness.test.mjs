#!/usr/bin/env node

import assert from "node:assert/strict";
import test from "node:test";

import { validateWasmWebGpuGeometryReport } from "../../tools/validate-wasm-webgpu-geometry-report.mjs";
import {
  EXPECTED_CPU_CHECKSUM,
  EXPECTED_DRAWS,
  EXPECTED_INDEX_BUFFER_USAGE,
  EXPECTED_INDEX_BYTE_LENGTH,
  EXPECTED_INDEX_COUNT,
  EXPECTED_OUTPUT_TEXTURE_USAGE,
  EXPECTED_READBACK_BUFFER_USAGE,
  EXPECTED_VERTEX_ATTRIBUTES,
  EXPECTED_VERTEX_BUFFER_USAGE,
  EXPECTED_VERTEX_BYTE_LENGTH,
  EXPECTED_VERTEX_COUNT,
  EXPECTED_VERTEX_STRIDE_BYTES,
} from "../../tools/validate-wasm-webgpu-geometry-report.mjs";
import {
  buildCpuReferenceFixture,
  buildExpectedGeometryEncoding,
} from "./geometry-fixture.mjs";
import { passedReport } from "./report-fixtures.mjs";
import {
  fixtureEncoding,
  fixtureReference,
  mutatedFixtureBytes,
  readGeometryShaderSource,
  runWasmGeometryProbe,
} from "./wasm-probe-harness.mjs";

const FIXTURE = buildCpuReferenceFixture();
const ENCODING = buildExpectedGeometryEncoding();
const SHADER_SOURCE = readGeometryShaderSource();

const GRADIENT_CENTER_OFFSET = (30 * 64 + 40) * 4;
const OPAQUE_CORNER_OFFSET = (4 * 64 + 4) * 4;

const sameBytes = (left, right) =>
  Buffer.compare(Buffer.from(left), Buffer.from(right)) === 0;

const assertExactFixtureFallback = result => {
  assert.equal(result.fallback.canvas.frameCount, 1);
  assert.equal(result.fallback.canvas.counters.putImageDataCalls, 1);
  assert.equal(result.fallback.canvas.counters.getImageDataCalls, 1);
  assert.equal(result.fallback.canvas.domCanvas, true);
  assert.equal(result.fallback.canvas.fakeCanvas, false);
  assert.equal(result.fallback.checksum, EXPECTED_CPU_CHECKSUM);
  assert.equal(result.fallback.canvas.domReadbackChecksum, EXPECTED_CPU_CHECKSUM);
  assert.ok(sameBytes(result.fallback.canvas.lastFrame, FIXTURE.bytes));
  assert.ok(sameBytes(result.fallback.canvas.domReadback, FIXTURE.bytes));
  assert.equal(result.fake.canvas.frameCount, 0);
  assert.equal(result.fake.canvas.counters.putImageDataCalls, 0);
  assert.equal(result.probe.canvasPresentCount, 1);
  assert.equal(result.probe.cleanupCalled, 1);
};

test("supported fixture executes the scalar geometry route and matches CPU bytes", async () => {
  const result = await runWasmGeometryProbe();
  assert.equal(result.startRoute, 0);
  assert.equal(result.finishRoute, 1);
  assert.equal(result.probe.routeCode, 1);
  assert.equal(result.probe.failureStage, 0);
  assert.equal(result.probe.sceneReason, 0);
  assert.equal(result.prepareResult.ok, true);
  assert.equal(result.reference.ready, true);
  assert.equal(result.reference.wordCount, 3072);
  assert.equal(result.reference.checksum, EXPECTED_CPU_CHECKSUM);
  assert.ok(sameBytes(result.reference.bytes, FIXTURE.bytes));

  assert.equal(result.fake.writes.length, 2);
  assert.equal(result.fake.writes[0].label, "sun-geometry-vertices");
  assert.equal(result.fake.writes[0].offset, 0);
  assert.equal(result.fake.writes[0].bytes.length, 512);
  assert.ok(sameBytes(result.fake.writes[0].bytes, ENCODING.vertices));
  assert.equal(result.fake.writes[1].label, "sun-geometry-indices");
  assert.equal(result.fake.writes[1].offset, 0);
  assert.equal(result.fake.writes[1].bytes.length, 48);
  assert.ok(sameBytes(result.fake.writes[1].bytes, ENCODING.indices));

  assert.deepEqual(result.fake.buffers, [
    {
      label: "sun-geometry-vertices",
      size: EXPECTED_VERTEX_BYTE_LENGTH,
      usage: EXPECTED_VERTEX_BUFFER_USAGE,
      destroyed: true,
    },
    {
      label: "sun-geometry-indices",
      size: EXPECTED_INDEX_BYTE_LENGTH,
      usage: EXPECTED_INDEX_BUFFER_USAGE,
      destroyed: true,
    },
    {
      label: "sun-geometry-readback",
      size: 12288,
      usage: EXPECTED_READBACK_BUFFER_USAGE,
      destroyed: true,
    },
  ]);
  assert.equal(result.fake.textures.length, 1);
  assert.equal(result.fake.textures[0].label, "sun-geometry-offscreen-rgba8unorm");
  assert.deepEqual(result.fake.textures[0].size, [64, 48, 1]);
  assert.equal(result.fake.textures[0].format, "rgba8unorm");
  assert.equal(result.fake.textures[0].usage, EXPECTED_OUTPUT_TEXTURE_USAGE);
  assert.equal(result.fake.textures[0].destroyed, true);

  assert.deepEqual(
    result.fake.draws.map(draw => ({
      firstIndex: draw.firstIndex,
      indexCount: draw.indexCount,
      instanceCount: draw.instanceCount,
      baseVertex: draw.baseVertex,
      pass: draw.passDescriptor.label,
    })),
    EXPECTED_DRAWS.map(draw => ({
      firstIndex: draw.firstIndex,
      indexCount: draw.indexCount,
      instanceCount: 1,
      baseVertex: 0,
      pass: "sun-geometry-render-pass",
    })),
  );
  assert.equal(result.fake.copies.length, 1);
  assert.deepEqual(result.fake.copies[0].copySize, [64, 48, 1]);
  assert.equal(
    result.fake.copies[0].destination.buffer.label,
    "sun-geometry-readback",
  );
  assert.equal(result.fake.copies[0].destination.bytesPerRow, 256);
  assert.equal(result.fake.copies[0].destination.rowsPerImage, 48);
  assert.equal(result.fake.copies[0].destination.offset, 0);

  assert.equal(result.fake.shaderModules.length, 1);
  assert.equal(result.fake.shaderModules[0].code, SHADER_SOURCE);
  assert.equal(result.fake.shaderModules[0].usedByPipeline, true);
  assert.equal(result.fake.pipelines.length, 1);
  assert.equal(result.fake.pipelines[0].label, "sun-geometry-rect-linear-gradient");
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
    EXPECTED_VERTEX_ATTRIBUTES.map(attribute => ({ ...attribute })),
  );
  assert.equal(
    result.fake.pipelines[0].descriptor.vertex.buffers[0].arrayStride,
    EXPECTED_VERTEX_STRIDE_BYTES,
  );
  assert.deepEqual(result.fake.errorScopes, ["pipeline", "draw", "copy"]);
  assert.deepEqual(result.fake.devices, [{ label: "fake-device", destroyed: true }]);

  assert.deepEqual(result.readbackResult.ok, true);
  assert.equal(result.readbackResult.bytes.length, 12288);
  assert.ok(sameBytes(result.readbackResult.bytes, FIXTURE.bytes));
  assert.ok(sameBytes(result.platform.mappedBytes, FIXTURE.bytes));
  assert.equal(result.probe.hasParity, 1);
  assert.equal(result.probe.checksumMatches, 1);
  assert.equal(result.probe.readbackMatchesCpu, 1);
  assert.equal(result.probe.backgroundExact, 1);
  assert.equal(result.probe.opaqueRectExact, 1);
  assert.equal(result.probe.gradientExact, 1);
  assert.equal(result.probe.gradientMaxDelta, 0);
  assert.equal(result.probe.nonClearPixelCount, 1048);
  assert.equal(result.probe.opaquePixelCount, 280);
  assert.equal(result.probe.gradientPixelCount, 768);
  assert.equal(result.probe.expectedChecksum, EXPECTED_CPU_CHECKSUM);
  assert.equal(result.probe.actualChecksum, EXPECTED_CPU_CHECKSUM);
  assert.equal(result.probe.vertexCount, EXPECTED_VERTEX_COUNT);
  assert.equal(result.probe.indexCount, EXPECTED_INDEX_COUNT);
  assert.equal(result.probe.drawCount, 2);
  assert.equal(result.probe.vertexStrideBytes, EXPECTED_VERTEX_STRIDE_BYTES);
  assert.equal(result.probe.indexFormatU32, 1);
  assert.equal(result.probe.readbackWordCount, 3072);
  assert.equal(result.probe.readbackByteCount, 12288);

  assert.equal(result.platform.statusCode, 0);
  assert.deepEqual(result.platform.counters, {
    bufferCreates: 3,
    writeBufferCalls: 2,
    textureCreates: 1,
    shaderModulesCreated: 1,
    renderPipelinesCreated: 1,
    renderPasses: 1,
    drawCalls: 2,
    copyOperations: 1,
    submittedCommandBuffers: 1,
    mapCalls: 1,
    readbackBytesRead: 12288,
    presentCalls: 1,
    textureUploadCalls: 0,
    cpuFrameTextureUploads: 0,
    cleanupCalls: 1,
    destroyedBuffers: 3,
    destroyedTextures: 1,
    destroyedDevices: 1,
  });
  assert.equal(result.platform.evidence.texture.textureUploadCalls, 0);
  assert.equal(result.platform.evidence.texture.cpuFrameTextureUploads, 0);
  assert.equal(result.platform.evidence.texture.cpuFrameTextureUpload, false);
  assert.equal(result.platform.evidence.texture.inputTextureUploaded, false);
  assert.equal(result.platform.evidence.shader.fullscreenQuadShader, false);
  assert.equal(result.platform.evidence.shader.textureLoadCalls, 0);
  assert.equal(result.platform.evidence.render.geometryOnly, true);
  assert.equal(result.platform.evidence.render.fullscreenQuad, false);
  assert.equal(result.platform.evidence.cleanup.warnings.length, 0);
  assert.equal(result.platform.warnings.length, 0);
  assert.equal(result.platform.acquisitionEvidence.adapter.isFallbackAdapter, true);
  assert.equal(result.platform.acquisitionEvidence.devicePresent, true);
  assert.equal(result.platform.acquisitionEvidence.queuePresent, true);

  assert.equal(result.fake.canvas.frameCount, 1);
  assert.equal(result.fake.canvas.counters.putImageDataCalls, 1);
  assert.equal(result.fake.canvas.counters.getImageDataCalls, 1);
  assert.equal(result.fake.canvas.domReadbackChecksum, EXPECTED_CPU_CHECKSUM);
  assert.ok(sameBytes(result.fake.canvas.domReadback, FIXTURE.bytes));
  assert.equal(result.fallback.canvas.frameCount, 0);
  assert.equal(result.fallback.canvas.counters.putImageDataCalls, 0);
});

test("explicit partial gradient keeps max delta and never fabricates equality", async () => {
  const result = await runWasmGeometryProbe({
    readbackBytes: mutatedFixtureBytes(GRADIENT_CENTER_OFFSET),
  });
  assert.equal(result.finishRoute, 1);
  assert.equal(result.probe.routeCode, 1);
  assert.equal(result.probe.failureStage, 0);
  assert.equal(result.probe.hasParity, 1);
  assert.equal(result.probe.checksumMatches, 0);
  assert.equal(result.probe.readbackMatchesCpu, 0);
  assert.equal(result.probe.backgroundExact, 1);
  assert.equal(result.probe.opaqueRectExact, 1);
  assert.equal(result.probe.gradientExact, 0);
  assert.equal(result.probe.gradientMaxDelta, 1);
  assert.notEqual(result.probe.actualChecksum, EXPECTED_CPU_CHECKSUM);
  assert.equal(result.probe.nonClearPixelCount, 1048);
  assert.equal(result.probe.opaquePixelCount, 280);
  assert.equal(result.probe.gradientPixelCount, 768);
  assert.equal(result.platform.counters.presentCalls, 1);
  assert.equal(result.platform.counters.cleanupCalls, 1);
  assert.equal(result.fake.canvas.frameCount, 1);
  assert.equal(result.fake.canvas.domReadbackChecksum, result.probe.actualChecksum);
  assert.notEqual(result.probe.actualChecksum, EXPECTED_CPU_CHECKSUM);
});

test("opaque rectangle mismatch fails closed at checksum and presents CPU fallback", async () => {
  const result = await runWasmGeometryProbe({
    readbackBytes: mutatedFixtureBytes(OPAQUE_CORNER_OFFSET),
  });
  assert.equal(result.finishRoute, 2);
  assert.equal(result.probe.routeCode, 2);
  assert.equal(result.probe.failureStage, 13);
  assert.equal(result.probe.hasParity, 1);
  assert.equal(result.probe.checksumMatches, 0);
  assert.equal(result.probe.readbackMatchesCpu, 0);
  assert.equal(result.probe.backgroundExact, 1);
  assert.equal(result.probe.opaqueRectExact, 0);
  assert.equal(result.probe.gradientExact, 1);
  assert.equal(result.probe.gradientMaxDelta, 0);
  assert.notEqual(result.probe.actualChecksum, EXPECTED_CPU_CHECKSUM);
  assert.equal(result.platform.counters.presentCalls, 0);
  assert.equal(result.platform.counters.cleanupCalls, 1);
  assertExactFixtureFallback(result);
});

test("unsupported scenes fail closed at scene validation without GPU creation or fake pixels", async () => {
  const expectedReasons = new Map([
    [1, 101],
    [2, 102],
    [3, 103],
    [4, 104],
    [5, 105],
    [6, 106],
    [7, 107],
    [8, 108],
    [9, 109],
    [10, 13],
    [11, 12],
    [12, 14],
    [13, 15],
    [14, 13],
    [15, 11],
    [16, 10],
    [17, 10],
  ]);
  for (const [variant, reason] of expectedReasons) {
    const result = await runWasmGeometryProbe({ variant });
    assert.equal(result.startRoute, 3, `variant ${variant} start route`);
    assert.equal(result.finishRoute, 3, `variant ${variant} finish route`);
    assert.equal(result.probe.routeCode, 3, `variant ${variant} route`);
    assert.equal(result.probe.failureStage, 16, `variant ${variant} stage`);
    assert.equal(result.probe.sceneReason, reason, `variant ${variant} reason`);
    assert.equal(result.platform.counters.bufferCreates, 0);
    assert.equal(result.platform.counters.writeBufferCalls, 0);
    assert.equal(result.platform.counters.textureCreates, 0);
    assert.equal(result.platform.counters.drawCalls, 0);
    assert.equal(result.platform.counters.copyOperations, 0);
    assert.equal(result.platform.counters.presentCalls, 0);
    assert.equal(result.platform.counters.cleanupCalls, 1);
    assert.equal(result.platform.counters.destroyedDevices, 1);
    assert.equal(result.fake.writes.length, 0);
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
  ["navigator.gpu", 1, { omitGpu: true }],
  ["requestAdapter", 2, { failures: { requestAdapter: "null" } }],
  ["requestDevice", 3, { failures: { requestDevice: "null" } }],
  ["queue", 4, { failures: { requestDevice: "noQueue" } }],
  ["buffer", 5, { failures: { buffer: "vertexNull" } }],
  ["texture", 6, { failures: { texture: "createNull" } }],
  ["shader", 7, { failures: { shader: "compileError" } }],
  ["pipeline", 8, { failures: { pipeline: "createNull" } }],
  ["draw", 9, { failures: { draw: "encoderNull" } }],
  ["copy", 10, { failures: { copy: "copyThrow" } }],
  ["map", 11, { failures: { map: "mapReject" } }],
  ["readback", 12, { failures: { readback: "shortRange" } }],
  ["checksum", 13, { readbackBytes: mutatedFixtureBytes(OPAQUE_CORNER_OFFSET) }],
  ["present", 14, { failures: { present: "contextNull" } }],
]);

test("every WebGPU geometry failure stage falls back or fails closed exactly", async () => {
  for (const [name, stage, options] of FAILURE_CASES) {
    const result = await runWasmGeometryProbe(options);
    assert.equal(result.probe.failureStage, stage, `${name} failure stage`);
    assert.equal(result.probe.routeCode, 2, `${name} route code`);
    assert.equal(
      result.startRoute,
      [1, 2, 3, 4, 5, 6, 8, 9, 10].includes(stage) ? 2 : 0,
      `${name} start route`,
    );
    assert.equal(result.finishRoute, 2, `${name} finish route`);
    assert.equal(result.platform.counters.presentCalls, 0, `${name} GPU present`);
    assert.equal(result.platform.counters.cleanupCalls, 1, `${name} cleanup`);
    assertExactFixtureFallback(result);
    if (stage <= 12) {
      assert.equal(result.platform.statusCode, stage, `${name} platform status`);
      assert.ok(
        result.platform.failureReason.length > 0,
        `${name} platform failure reason`,
      );
    }
  }

  const fallbackFailure = await runWasmGeometryProbe({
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

test("cleanup failure records warnings and is rejected as passed evidence", async () => {
  const result = await runWasmGeometryProbe({
    failures: { cleanup: "throwReadback" },
  });
  assert.equal(result.probe.routeCode, 1);
  assert.equal(result.platform.counters.presentCalls, 1);
  assert.equal(result.platform.counters.cleanupCalls, 1);
  assert.equal(result.platform.counters.destroyedBuffers, 2);
  assert.equal(result.platform.counters.destroyedTextures, 1);
  assert.equal(result.platform.counters.destroyedDevices, 1);
  assert.equal(result.platform.warnings.length, 1);
  assert.match(result.platform.warnings[0], /destroy failed/);
  assert.match(result.platform.warnings[0], /readback/i);
  assert.ok(
    result.platform.evidence.cleanup.warnings.some(warning =>
      /destroy failed/.test(warning),
    ),
  );

  const report = passedReport();
  report.geometry.counters = { ...result.platform.counters };
  report.geometry.cleanup = { ...result.platform.evidence.cleanup };
  report.geometry.cleanup.warnings = [...result.platform.warnings];
  const validation = validateWasmWebGpuGeometryReport(report);
  assert.equal(validation.valid, false);
  assert.ok(
    validation.errors.some(error =>
      /cleanup|destroyedBuffers|warnings/i.test(error),
    ),
  );
});

test("fixture helpers and shader source stay synchronized with the wasm artifact", () => {
  const reference = fixtureReference();
  const encoding = fixtureEncoding();
  assert.equal(reference.checksum, EXPECTED_CPU_CHECKSUM);
  assert.ok(sameBytes(reference.bytes, FIXTURE.bytes));
  assert.ok(sameBytes(encoding.vertices, ENCODING.vertices));
  assert.ok(sameBytes(encoding.indices, ENCODING.indices));
  assert.deepEqual(encoding.draws, EXPECTED_DRAWS);
  assert.match(SHADER_SOURCE, /fn vertex_main/);
  assert.match(SHADER_SOURCE, /fn fragment_main/);
  assert.doesNotMatch(SHADER_SOURCE, /textureLoad|textureSample/);
});
