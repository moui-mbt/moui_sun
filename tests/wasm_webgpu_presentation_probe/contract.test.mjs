#!/usr/bin/env node

import assert from "node:assert/strict";
import test from "node:test";

import {
  acquireWebGpuDevice,
  bytesToBase64,
  decodeCanonicalBase64,
  EXPECTED_SCENE_CHECKSUM,
  fnv1a64,
  INPUT_TEXTURE_USAGE,
  inspectAdapter,
  OUTPUT_TEXTURE_USAGE,
  PADDED_BYTE_COUNT,
  PADDED_ROW_COUNT,
  PADDING_BYTES_PER_ROW,
  PIXEL_COUNT,
  padRgbaRows,
  READBACK_BUFFER_USAGE,
  RGBA_BYTE_COUNT,
  ROW_STRIDE_BYTES,
  runPresentationTransfer,
  SCENE_HEIGHT,
  SCENE_WIDTH,
  SOURCE_ROW_BYTES,
  stripPaddedRgbaRows,
  WGSL_SHADER,
} from "./contract.mjs";
import { loadSunFrameFixture } from "./sun-frame-fixture.mjs";

// These helpers are contract-only fakes used to exercise the pure transfer
// state machine. They never represent a real browser adapter, GPUDevice, or
// hardware observation, and no report assertion below claims one.
const makeFakeDeviceContractOnly = (options = {}) => {
  const state = {
    uploadData: null,
    uploadLayout: null,
    uploadSize: null,
    texturesCreated: [],
    buffersCreated: [],
    draws: [],
    copyCalls: [],
    submitted: 0,
    writeTextureCalls: 0,
    shaderCalls: 0,
    pipelineCalls: 0,
    renderPassCalls: 0,
    errorScopeDepth: 0,
  };
  let mapped = false;

  const queue = options.queueMissing
    ? undefined
    : {
        writeTexture(origin, data, layout, size) {
          if (options.writeTextureFailure) {
            throw new Error("contract-only queue.writeTexture failure");
          }
          state.writeTextureCalls += 1;
          state.uploadData = Uint8Array.from(data);
          state.uploadLayout = { ...layout };
          state.uploadSize = [...size];
          const texture = origin?.texture;
          if (texture && typeof texture === "object") {
            texture.__contractUploadData = state.uploadData;
          }
        },
        submit(commandBuffers) {
          state.submitted += commandBuffers.length;
        },
        async onSubmittedWorkDone() {},
      };

  const device = {
    queue,
    createTexture(descriptor) {
      if (options.textureCreationFailure) {
        throw new Error("contract-only device.createTexture failure");
      }
      const texture = {
        descriptor: { ...descriptor },
        __contractUploadData: null,
        createView() {
          return { kind: "contract-only-view", label: descriptor.label };
        },
      };
      state.texturesCreated.push(texture);
      return texture;
    },
    createShaderModule(descriptor) {
      if (options.shaderCreationFailure) {
        throw new Error("contract-only device.createShaderModule failure");
      }
      state.shaderCalls += 1;
      return {
        descriptor,
        async getCompilationInfo() {
          return {
            messages: options.compilationErrors ?? [],
          };
        },
      };
    },
    async createRenderPipelineAsync(descriptor) {
      if (options.pipelineCreationFailure) {
        throw new Error("contract-only createRenderPipelineAsync failure");
      }
      state.pipelineCalls += 1;
      return {
        descriptor,
        getBindGroupLayout(binding) {
          return { binding };
        },
      };
    },
    pushErrorScope() {
      if (options.pushErrorScopeFailure) {
        throw new Error("contract-only pushErrorScope failure");
      }
      state.errorScopeDepth += 1;
    },
    async popErrorScope() {
      if (options.popErrorScopeFailure) {
        throw new Error("contract-only popErrorScope failure");
      }
      state.errorScopeDepth -= 1;
      return options.validationError ?? null;
    },
    createBindGroup(descriptor) {
      return descriptor;
    },
    createCommandEncoder() {
      const pendingCopies = [];
      return {
        beginRenderPass(descriptor) {
          if (options.renderPassFailure) {
            throw new Error("contract-only beginRenderPass failure");
          }
          state.renderPassCalls += 1;
          return {
            descriptor,
            setPipeline() {},
            setBindGroup() {},
            draw(...args) {
              if (options.drawFailure) {
                throw new Error("contract-only render pass draw failure");
              }
              state.draws.push(args);
            },
            end() {},
          };
        },
        copyTextureToBuffer(source, destination, copySize) {
          if (options.copyTextureToBufferFailure) {
            throw new Error("contract-only copyTextureToBuffer failure");
          }
          const sourceData =
            source?.texture?.__contractUploadData ?? state.uploadData;
          if (!sourceData) {
            throw new Error("contract-only copy has no uploaded source bytes");
          }
          let copied = Uint8Array.from(sourceData);
          if (options.readbackMutation) {
            copied[0] = (copied[0] + 1) % 256;
          }
          destination.buffer.__contractMappedBytes = copied;
          state.copyCalls.push({
            bytesPerRow: destination.bytesPerRow,
            rowsPerImage: destination.rowsPerImage,
            copySize: [...copySize],
          });
          pendingCopies.push({
            bytesPerRow: destination.bytesPerRow,
            rowsPerImage: destination.rowsPerImage,
          });
        },
        finish() {
          return { copies: pendingCopies };
        },
      };
    },
    createBuffer(descriptor) {
      if (options.createBufferFailure) {
        throw new Error("contract-only device.createBuffer failure");
      }
      const buffer = {
        descriptor: { ...descriptor },
        __contractMappedBytes: new Uint8Array(descriptor.size),
        async mapAsync() {
          if (options.mapAsyncFailure) {
            throw new Error("contract-only buffer.mapAsync failure");
          }
          mapped = true;
        },
        getMappedRange(offset = 0, size = buffer.__contractMappedBytes.length) {
          if (!mapped) {
            throw new Error("contract-only buffer is not mapped");
          }
          if (options.mappedByteLength !== undefined) {
            return buffer.__contractMappedBytes.slice(
              0,
              options.mappedByteLength,
            ).buffer;
          }
          if (size !== buffer.__contractMappedBytes.length) {
            return buffer.__contractMappedBytes.slice(offset, offset + size).buffer;
          }
          return buffer.__contractMappedBytes.buffer;
        },
        unmap() {
          mapped = false;
        },
      };
      state.buffersCreated.push(buffer);
      return buffer;
    },
  };

  return { device, state };
};

const makeFakeAdapterContractOnly = (deviceOptions = {}) => {
  const adapter = {
    info: {
      vendor: "google",
      architecture: "swiftshader",
      device: "",
      description: "contract-only SwiftShader-shaped adapter fixture",
      subgroupMinSize: 4,
      subgroupMaxSize: 4,
      isFallbackAdapter: true,
    },
    isFallbackAdapter: true,
    features: ["timestamp-query"],
    limits: { maxTextureDimension2D: 8192, maxBufferSize: 268435456 },
    async requestDevice() {
      if (deviceOptions.requestDeviceFailure) {
        throw new Error("contract-only adapter.requestDevice failure");
      }
      return makeFakeDeviceContractOnly(deviceOptions).device;
    },
  };
  return adapter;
};

test("contract-only: FNV-1a64 matches standard vectors and the Sun baseline", () => {
  assert.equal(fnv1a64(new Uint8Array()), "14695981039346656037");
  assert.equal(
    BigInt(fnv1a64(Uint8Array.of(0x61))).toString(16),
    "af63dc4c8601ec8c",
  );
  assert.equal(
    BigInt(fnv1a64(Buffer.from("hello"))).toString(16),
    "a430d84680aabd0b",
  );
  const fixture = loadSunFrameFixture();
  assert.equal(fixture.bytes.length, RGBA_BYTE_COUNT);
  assert.equal(fnv1a64(fixture.bytes), EXPECTED_SCENE_CHECKSUM);
  assert.equal(EXPECTED_SCENE_CHECKSUM, "2412021406753178770");
});

test("contract-only: 96x64 frame is 6144 pixels and 24576 unpadded RGBA bytes", () => {
  assert.equal(SCENE_WIDTH, 96);
  assert.equal(SCENE_HEIGHT, 64);
  assert.equal(PIXEL_COUNT, 6144);
  assert.equal(RGBA_BYTE_COUNT, PIXEL_COUNT * 4);
  assert.equal(RGBA_BYTE_COUNT, 24576);
  assert.equal(SOURCE_ROW_BYTES, 384);
  assert.equal(ROW_STRIDE_BYTES, 512);
  assert.equal(PADDING_BYTES_PER_ROW, 128);
  assert.equal(PADDED_ROW_COUNT, 64);
  assert.equal(PADDED_BYTE_COUNT, 32768);
  assert.equal(INPUT_TEXTURE_USAGE, 6);
  assert.equal(OUTPUT_TEXTURE_USAGE, 17);
  assert.equal(READBACK_BUFFER_USAGE, 9);
  assert.match(WGSL_SHADER, /textureLoad/);
  assert.match(WGSL_SHADER, /fn vertex_main/);
  assert.match(WGSL_SHADER, /fn fragment_main/);
});

test("contract-only: RGBA rows pad 384 to 512 bytes and strip back byte-identically", () => {
  const fixture = loadSunFrameFixture();
  const padded = padRgbaRows(fixture.bytes, { paddingByte: 0xa5 });
  assert.equal(padded.length, PADDED_BYTE_COUNT);
  for (let row = 0; row < SCENE_HEIGHT; row += 1) {
    const paddedOffset = row * ROW_STRIDE_BYTES;
    const sourceOffset = row * SOURCE_ROW_BYTES;
    assert.deepEqual(
      padded.subarray(paddedOffset, paddedOffset + SOURCE_ROW_BYTES),
      fixture.bytes.subarray(sourceOffset, sourceOffset + SOURCE_ROW_BYTES),
    );
    assert.ok(
      padded
        .subarray(
          paddedOffset + SOURCE_ROW_BYTES,
          paddedOffset + ROW_STRIDE_BYTES,
        )
        .every(byte => byte === 0xa5),
    );
  }
  const stripped = stripPaddedRgbaRows(padded);
  assert.equal(stripped.length, RGBA_BYTE_COUNT);
  assert.deepEqual(Uint8Array.from(stripped), Uint8Array.from(fixture.bytes));
  assert.deepEqual(
    Uint8Array.from(stripPaddedRgbaRows(padRgbaRows(fixture.bytes))),
    Uint8Array.from(fixture.bytes),
  );
});

test("contract-only: layout helpers reject misaligned or wrong-length data", () => {
  const fixture = loadSunFrameFixture();
  assert.throws(
    () => padRgbaRows(new Uint8Array(PIXEL_COUNT)),
    /must be 24576 bytes/,
  );
  assert.throws(
    () =>
      padRgbaRows(fixture.bytes, {
        rowStrideBytes: SOURCE_ROW_BYTES,
      }),
    /256-byte aligned/,
  );
  assert.throws(
    () =>
      padRgbaRows(fixture.bytes, {
        rowStrideBytes: SOURCE_ROW_BYTES - 4,
      }),
    /at least 384 bytes/,
  );
  assert.throws(
    () => stripPaddedRgbaRows(new Uint8Array(PADDED_BYTE_COUNT - 1)),
    /padded readback must be 32768 bytes/,
  );
  assert.throws(
    () => stripPaddedRgbaRows(Uint8Array.from(fixture.bytes)),
    /padded readback must be 32768 bytes/,
  );
});

test("contract-only: canonical base64 rejects noncanonical spellings", () => {
  const bytes = Uint8Array.from([0, 1, 2, 3, 4]);
  const encoded = bytesToBase64(bytes);
  assert.equal(encoded, Buffer.from(bytes).toString("base64"));
  assert.deepEqual(Array.from(decodeCanonicalBase64(encoded)), [
    0, 1, 2, 3, 4,
  ]);
  assert.equal(decodeCanonicalBase64(encoded.replace(/=+$/, "")), null);
  assert.equal(decodeCanonicalBase64(`${encoded}\n`), null);
  assert.equal(decodeCanonicalBase64("not base64!"), null);
  assert.equal(decodeCanonicalBase64(""), null);
  assert.equal(decodeCanonicalBase64(null), null);
});

test("contract-only: fake adapter inspection preserves honest software fields", async () => {
  const adapter = makeFakeAdapterContractOnly();
  const inspected = await inspectAdapter(adapter);
  assert.equal(inspected.found, true);
  assert.equal(inspected.isFallbackAdapter, true);
  assert.deepEqual(inspected.features, ["timestamp-query"]);
  assert.equal(inspected.limitsCount, 2);
  assert.equal(inspected.info.vendor, "google");
  assert.equal(inspected.info.architecture, "swiftshader");
  assert.equal(inspected.infoSource, "adapter.info");
  assert.equal(inspected.infoError, null);

  const normalizedFeatures = await inspectAdapter({
    features: ["timestamp-query", "shader-f16", "float32-filterable"],
    limits: {},
  });
  assert.deepEqual(normalizedFeatures.features, [
    "float32-filterable",
    "shader-f16",
    "timestamp-query",
  ]);

  const withoutInfo = await inspectAdapter({
    features: new Set(["shader-f16"]),
    limits: {},
    requestAdapterInfo: async () => null,
  });
  assert.equal(withoutInfo.found, true);
  assert.equal(withoutInfo.info, null);
  assert.equal(withoutInfo.infoSource, null);
  assert.deepEqual(withoutInfo.features, ["shader-f16"]);
  assert.equal(withoutInfo.isFallbackAdapter, false);
});

test("contract-only: fake acquisition fails closed at navigator.gpu, requestAdapter, requestDevice, and queue", async () => {
  const page = { secureContext: true, hasGpu: false, gpuType: "undefined" };
  const missingGpu = await acquireWebGpuDevice({ gpu: null, page });
  assert.equal(missingGpu.ok, false);
  assert.equal(missingGpu.stage, "navigator.gpu");
  assert.equal(missingGpu.attempts, undefined);
  assert.equal(missingGpu.adapter, undefined);
  assert.equal(missingGpu.device, undefined);

  const noAdapter = await acquireWebGpuDevice({
    gpu: { requestAdapter: async () => null },
    page: { secureContext: true, hasGpu: true, gpuType: "object" },
  });
  assert.equal(noAdapter.ok, false);
  assert.equal(noAdapter.stage, "requestAdapter");
  assert.deepEqual(
    noAdapter.attempts.map(attempt => attempt.adapterFound),
    [false, false],
  );
  assert.equal(noAdapter.adapter, undefined);
  assert.equal(noAdapter.device, undefined);

  const noDevice = await acquireWebGpuDevice({
    gpu: {
      requestAdapter: async () =>
        makeFakeAdapterContractOnly({ requestDeviceFailure: true }),
    },
    page: { secureContext: true, hasGpu: true, gpuType: "object" },
  });
  assert.equal(noDevice.ok, false);
  assert.equal(noDevice.stage, "requestDevice");
  assert.equal(noDevice.adapter.found, true);
  assert.equal(noDevice.device, undefined);
  assert.equal(noDevice.attempts.length, 1);
  assert.equal(noDevice.attempts[0].adapterFound, true);

  const noQueue = await acquireWebGpuDevice({
    gpu: {
      requestAdapter: async () =>
        makeFakeAdapterContractOnly({ queueMissing: true }),
    },
    page: { secureContext: true, hasGpu: true, gpuType: "object" },
  });
  assert.equal(noQueue.ok, false);
  assert.equal(noQueue.stage, "queue");
  assert.deepEqual(noQueue.device, { present: true, queuePresent: false });
  assert.equal(noQueue.adapter.found, true);

  const acquired = await acquireWebGpuDevice({
    gpu: {
      requestAdapter: async () => makeFakeAdapterContractOnly(),
    },
    page: { secureContext: true, hasGpu: true, gpuType: "object" },
  });
  assert.equal(acquired.ok, true);
  assert.deepEqual(acquired.deviceSummary, {
    present: true,
    queuePresent: true,
  });
  assert.ok(acquired.device?.queue);
});

test("contract-only: fake transfer uploads padded rows, draws textureLoad quad, copies, strips, and reads back byte-identically", async () => {
  const fixture = loadSunFrameFixture();
  const { device, state } = makeFakeDeviceContractOnly();
  const result = await runPresentationTransfer({
    device,
    cpuFrameBytes: fixture.bytes,
  });
  assert.equal(result.ok, true, result.reason);
  assert.equal(state.writeTextureCalls, 1);
  assert.equal(state.uploadData.length, PADDED_BYTE_COUNT);
  assert.deepEqual(Array.from(stripPaddedRgbaRows(state.uploadData)), Array.from(fixture.bytes));
  assert.equal(state.uploadLayout.bytesPerRow, ROW_STRIDE_BYTES);
  assert.equal(state.uploadLayout.rowsPerImage, PADDED_ROW_COUNT);
  assert.deepEqual(state.uploadSize, [SCENE_WIDTH, SCENE_HEIGHT, 1]);
  assert.equal(state.texturesCreated[0].descriptor.format, "rgba8unorm");
  assert.equal(state.texturesCreated[0].descriptor.usage, INPUT_TEXTURE_USAGE);
  assert.equal(state.texturesCreated[1].descriptor.format, "rgba8unorm");
  assert.equal(state.texturesCreated[1].descriptor.usage, OUTPUT_TEXTURE_USAGE);
  assert.equal(state.shaderCalls, 1);
  assert.equal(state.pipelineCalls, 1);
  assert.equal(state.renderPassCalls, 1);
  assert.deepEqual(state.draws, [[6, 1, 0, 0]]);
  assert.equal(state.copyCalls.length, 1);
  assert.equal(state.copyCalls[0].bytesPerRow, ROW_STRIDE_BYTES);
  assert.equal(state.copyCalls[0].rowsPerImage, PADDED_ROW_COUNT);
  assert.deepEqual(state.copyCalls[0].copySize, [SCENE_WIDTH, SCENE_HEIGHT, 1]);
  assert.equal(state.buffersCreated[0].descriptor.size, PADDED_BYTE_COUNT);
  assert.equal(state.buffersCreated[0].descriptor.usage, READBACK_BUFFER_USAGE);
  assert.equal(state.submitted, 1);
  assert.equal(state.errorScopeDepth, 0);

  assert.deepEqual(result.upload, {
    format: "rgba8unorm",
    width: 96,
    height: 64,
    usage: 6,
    sourceRowBytes: 384,
    sourceRowCount: 64,
    rowStrideBytes: 512,
    paddingBytesPerRow: 128,
    paddedByteCount: 32768,
    unpaddedByteCount: 24576,
    bytesPerRow: 512,
    rowsPerImage: 64,
    writeTextureCalls: 1,
    paddingStripped: true,
    sourceChecksum: EXPECTED_SCENE_CHECKSUM,
    sourceBytesIdenticalToCpuFrame: true,
  });
  assert.deepEqual(result.shader, {
    moduleCreated: true,
    compiled: true,
    compilationErrorCount: 0,
    entryPoints: ["vertex_main", "fragment_main"],
  });
  assert.equal(result.pipeline.created, true);
  assert.equal(result.pipeline.layout, "auto");
  assert.equal(result.pipeline.topology, "triangle-list");
  assert.equal(result.render.executed, true);
  assert.equal(result.render.fullscreenQuad, true);
  assert.equal(result.render.texelSource, "textureLoad");
  assert.equal(result.render.vertexCount, 6);
  assert.equal(result.render.usage, OUTPUT_TEXTURE_USAGE);
  assert.equal(result.copy.executed, true);
  assert.equal(result.copy.bufferSize, PADDED_BYTE_COUNT);
  assert.equal(result.copy.bufferUsage, READBACK_BUFFER_USAGE);
  assert.equal(result.readback.byteCount, RGBA_BYTE_COUNT);
  assert.equal(result.readback.checksum, EXPECTED_SCENE_CHECKSUM);
  assert.equal(result.readback.byteIdenticalToCpuFrame, true);
  assert.equal(result.readback.bytesBase64, fixture.base64);
  assert.deepEqual(
    Array.from(decodeCanonicalBase64(result.readback.bytesBase64)),
    Array.from(fixture.bytes),
  );
  assert.deepEqual(result.counters, {
    textureUploads: 1,
    shaderModulesCreated: 1,
    renderPipelinesCreated: 1,
    renderPasses: 1,
    drawCalls: 1,
    copyOperations: 1,
    submittedCommandBuffers: 1,
  });
});

test("contract-only: every transfer stage stops with its exact stage and no fabricated evidence", async () => {
  const fixture = loadSunFrameFixture();
  const cases = [
    ["textureUpload", { textureCreationFailure: true }],
    ["textureUpload", { writeTextureFailure: true }],
    ["shader", { shaderCreationFailure: true }],
    ["shader", { compilationErrors: [{ type: "error", message: "compile failed" }] }],
    ["pipeline", { pipelineCreationFailure: true }],
    ["render", { pushErrorScopeFailure: true }],
    ["render", { renderPassFailure: true }],
    ["render", { drawFailure: true }],
    ["copy", { createBufferFailure: true }],
    ["copy", { copyTextureToBufferFailure: true }],
    ["map", { mapAsyncFailure: true }],
    ["readback", { mappedByteLength: PADDED_BYTE_COUNT - 1 }],
    ["checksum", { readbackMutation: true }],
  ];
  for (const [expectedStage, options] of cases) {
    const { device } = makeFakeDeviceContractOnly(options);
    const result = await runPresentationTransfer({
      device,
      cpuFrameBytes: fixture.bytes,
    });
    assert.equal(result.ok, false, `${expectedStage}: expected failure`);
    assert.equal(result.stage, expectedStage);
    assert.equal(typeof result.reason, "string");
    assert.ok(result.reason.length > 0);
    for (const forbidden of [
      "upload",
      "shader",
      "pipeline",
      "render",
      "copy",
      "readback",
      "counters",
    ]) {
      assert.equal(result[forbidden], undefined);
    }
  }
});

test("contract-only: transfer fails closed on missing device/queue and wrong CPU frame", async () => {
  const fixture = loadSunFrameFixture();
  const noDevice = await runPresentationTransfer({
    device: null,
    cpuFrameBytes: fixture.bytes,
  });
  assert.equal(noDevice.stage, "requestDevice");

  const noQueue = await runPresentationTransfer({
    device: {},
    cpuFrameBytes: fixture.bytes,
  });
  assert.equal(noQueue.stage, "queue");

  const { device } = makeFakeDeviceContractOnly();
  const wrongLength = await runPresentationTransfer({
    device,
    cpuFrameBytes: new Uint8Array(PIXEL_COUNT),
  });
  assert.equal(wrongLength.stage, "readback");
  assert.match(wrongLength.reason, /24576 unpadded RGBA bytes/);

  const wrongChecksumFrame = Uint8Array.from(fixture.bytes);
  wrongChecksumFrame[0] = (wrongChecksumFrame[0] + 1) % 256;
  const wrongChecksum = await runPresentationTransfer({
    device,
    cpuFrameBytes: wrongChecksumFrame,
  });
  assert.equal(wrongChecksum.stage, "checksum");
});

test("contract-only: validation error scope failure maps to a fail-closed stage", async () => {
  const fixture = loadSunFrameFixture();
  const { device } = makeFakeDeviceContractOnly({
    validationError: { message: "copyTextureToBuffer validation error" },
  });
  const result = await runPresentationTransfer({
    device,
    cpuFrameBytes: fixture.bytes,
  });
  assert.equal(result.ok, false);
  assert.equal(result.stage, "copy");
  assert.match(result.reason, /WebGPU validation error/);
});
