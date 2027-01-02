// WebGPU platform calls for the bounded Sun image-draw route.
//
// MoonBit validates and encodes the axis-aligned textured quad and padded
// RGBA8 upload bytes. This module builds the input/output textures, nearest
// sampler, bind group, WGSL image pipeline, uploads the deterministic texture
// explicitly, draws one indexed quad, and maps readback for DOM Canvas2D
// presentation. It never uploads a CPU-rendered frame as an input texture.

export const IMAGE_STAGE_CODES = Object.freeze({
  none: 0,
  navigatorGpu: 1,
  requestAdapter: 2,
  requestDevice: 3,
  queue: 4,
  buffer: 5,
  texture: 6,
  shader: 7,
  pipeline: 8,
  draw: 9,
  copy: 10,
  map: 11,
  readback: 12,
  checksum: 13,
  present: 14,
  fallbackPresent: 15,
  sceneValidation: 16,
  encoding: 17,
  cpuReference: 18,
  textureUpload: 19,
  sampler: 20,
  bindGroup: 21,
  imageDraw: 22,
});

export const IMAGE_STAGE_NAMES = Object.freeze({
  0: null,
  [IMAGE_STAGE_CODES.navigatorGpu]: "navigator.gpu",
  [IMAGE_STAGE_CODES.requestAdapter]: "requestAdapter",
  [IMAGE_STAGE_CODES.requestDevice]: "requestDevice",
  [IMAGE_STAGE_CODES.queue]: "queue",
  [IMAGE_STAGE_CODES.buffer]: "buffer",
  [IMAGE_STAGE_CODES.texture]: "texture",
  [IMAGE_STAGE_CODES.shader]: "shader",
  [IMAGE_STAGE_CODES.pipeline]: "pipeline",
  [IMAGE_STAGE_CODES.draw]: "draw",
  [IMAGE_STAGE_CODES.copy]: "copy",
  [IMAGE_STAGE_CODES.map]: "map",
  [IMAGE_STAGE_CODES.readback]: "readback",
  [IMAGE_STAGE_CODES.checksum]: "checksum",
  [IMAGE_STAGE_CODES.present]: "present",
  [IMAGE_STAGE_CODES.fallbackPresent]: "fallbackPresent",
  [IMAGE_STAGE_CODES.sceneValidation]: "sceneValidation",
  [IMAGE_STAGE_CODES.encoding]: "encoding",
  [IMAGE_STAGE_CODES.cpuReference]: "cpuReference",
  [IMAGE_STAGE_CODES.textureUpload]: "textureUpload",
  [IMAGE_STAGE_CODES.sampler]: "sampler",
  [IMAGE_STAGE_CODES.bindGroup]: "bindGroup",
  [IMAGE_STAGE_CODES.imageDraw]: "imageDraw",
});

export const IMAGE_WIDTH = 64;
export const IMAGE_HEIGHT = 48;
export const IMAGE_PIXEL_COUNT = IMAGE_WIDTH * IMAGE_HEIGHT;
export const IMAGE_RGBA_BYTE_COUNT = IMAGE_PIXEL_COUNT * 4;
export const IMAGE_ROW_BYTES = IMAGE_WIDTH * 4;

export const IMAGE_VERTEX_STRIDE_BYTES = 16;
export const IMAGE_VERTEX_COUNT = 4;
export const IMAGE_INDEX_COUNT = 6;
export const IMAGE_DRAW_COUNT = 1;

export const IMAGE_TEXTURE_WIDTH = 16;
export const IMAGE_TEXTURE_HEIGHT = 16;
export const IMAGE_TEXTURE_BYTE_COUNT =
  IMAGE_TEXTURE_WIDTH * IMAGE_TEXTURE_HEIGHT * 4;
export const IMAGE_TEXTURE_UPLOAD_BYTES_PER_ROW = 256;
export const IMAGE_TEXTURE_UPLOAD_ROWS = IMAGE_TEXTURE_HEIGHT;
export const IMAGE_TEXTURE_UPLOAD_BYTE_COUNT =
  IMAGE_TEXTURE_UPLOAD_BYTES_PER_ROW * IMAGE_TEXTURE_UPLOAD_ROWS;

export const IMAGE_VERTEX_BUFFER_USAGE = 0x00000020 | 0x00000008;
export const IMAGE_INDEX_BUFFER_USAGE = 0x00000010 | 0x00000008;
export const IMAGE_READBACK_BUFFER_USAGE = 0x00000001 | 0x00000008;
export const IMAGE_INPUT_TEXTURE_USAGE = 0x00000002 | 0x00000004;
export const IMAGE_OUTPUT_TEXTURE_USAGE = 0x00000010 | 0x00000001;
export const IMAGE_MAP_MODE_READ = 1;

export const IMAGE_VERTEX_ATTRIBUTES = Object.freeze([
  Object.freeze({ shaderLocation: 0, format: "float32x2", offset: 0 }),
  Object.freeze({ shaderLocation: 1, format: "float32x2", offset: 8 }),
]);

export const IMAGE_SAMPLER_DESCRIPTOR = Object.freeze({
  label: "sun-image-nearest-sampler",
  magFilter: "nearest",
  minFilter: "nearest",
  mipmapFilter: "nearest",
  addressModeU: "clamp-to-edge",
  addressModeV: "clamp-to-edge",
});

export const IMAGE_EVIDENCE_BOUNDARY =
  "webgpu-swiftshader-software-adapter-sun-geometry-image-draw-not-hardware-gpu-not-physical-browser-L3-not-full-renderer-not-timing";

export const IMAGE_PLATFORM_ROUTE =
  "WebGpuImageSession -> sun_webgpu scalar bridge -> SunWebGpuImagePlatform";

export const IMAGE_PRESENT_ROUTE =
  "SunWebGpuImageRenderer -> uploaded 16x16 RGBA8 texture -> nearest sampler + bind group -> WGSL image draw -> offscreen rgba8unorm -> copyTextureToBuffer/mapAsync -> DOM Canvas2D putImageData/getImageData";

const KNOWN_ADAPTER_LIMITS = [
  "maxTextureDimension1D",
  "maxTextureDimension2D",
  "maxTextureDimension3D",
  "maxTextureArrayLayers",
  "maxBindGroups",
  "maxBindGroupsPlusVertexBuffers",
  "maxBindingsPerBindGroup",
  "maxDynamicUniformBuffersPerPipelineLayout",
  "maxDynamicStorageBuffersPerPipelineLayout",
  "maxSampledTexturesPerShaderStage",
  "maxSamplersPerShaderStage",
  "maxStorageBuffersPerShaderStage",
  "maxStorageTexturesPerShaderStage",
  "maxUniformBuffersPerShaderStage",
  "maxUniformBufferBindingSize",
  "maxStorageBufferBindingSize",
  "minUniformBufferOffsetAlignment",
  "minStorageBufferOffsetAlignment",
  "maxVertexBuffers",
  "maxBufferSize",
  "maxVertexAttributes",
  "maxVertexBufferArrayStride",
  "maxInterStageShaderVariables",
  "maxColorAttachments",
  "maxColorAttachmentBytesPerSample",
  "maxComputeWorkgroupStorageSize",
  "maxComputeInvocationsPerWorkgroup",
  "maxComputeWorkgroupSizeX",
  "maxComputeWorkgroupSizeY",
  "maxComputeWorkgroupSizeZ",
  "maxComputeWorkgroupsPerDimension",
];

const isRecord = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const errorText = error => String(error?.stack ?? error ?? "unknown error");

const normalizeBytes = value => {
  if (value instanceof Uint8Array) return Uint8Array.from(value);
  if (value instanceof ArrayBuffer) return Uint8Array.from(new Uint8Array(value));
  if (ArrayBuffer.isView(value)) {
    return Uint8Array.from(
      new Uint8Array(value.buffer, value.byteOffset, value.byteLength),
    );
  }
  return null;
};

const resolveImageCanvas = options => {
  if (options.canvas) return options.canvas;
  if (typeof document !== "undefined") {
    const id = options.canvasId ?? "sun-wasm-webgpu-image";
    let canvas = document.getElementById(id);
    if (!(canvas instanceof HTMLCanvasElement)) {
      canvas = document.createElement("canvas");
      canvas.id = id;
      canvas.style.display = "block";
      document.body.appendChild(canvas);
    }
    return canvas;
  }
  return null;
};

const inspectAdapter = async adapter => {
  let info = null;
  let infoSource = null;
  let infoError = null;
  if (adapter.info) {
    info = adapter.info;
    infoSource = "adapter.info";
  } else if (typeof adapter.requestAdapterInfo === "function") {
    try {
      info = await adapter.requestAdapterInfo();
      infoSource = "requestAdapterInfo";
    } catch (error) {
      infoError = errorText(error);
    }
  }
  const limits = adapter.limits ?? {};
  const limitKeys = new Set(Object.keys(limits));
  for (const key of KNOWN_ADAPTER_LIMITS) {
    if (key in limits) limitKeys.add(key);
  }
  return {
    found: true,
    isFallbackAdapter:
      typeof adapter.isFallbackAdapter === "boolean"
        ? adapter.isFallbackAdapter
        : typeof info?.isFallbackAdapter === "boolean"
          ? info.isFallbackAdapter
          : false,
    features: [...(adapter.features ?? [])].sort(),
    limitsCount: limitKeys.size,
    info: info
      ? {
          vendor: info.vendor ?? null,
          architecture: info.architecture ?? null,
          device: info.device ?? null,
          description: info.description ?? null,
          subgroupMinSize: Number.isInteger(info.subgroupMinSize)
            ? info.subgroupMinSize
            : null,
          subgroupMaxSize: Number.isInteger(info.subgroupMaxSize)
            ? info.subgroupMaxSize
            : null,
          isFallbackAdapter:
            typeof info.isFallbackAdapter === "boolean"
              ? info.isFallbackAdapter
              : null,
        }
      : null,
    infoSource,
    infoError,
  };
};

const initialImageCounters = () => ({
  bufferCreates: 0,
  writeBufferCalls: 0,
  textureCreates: 0,
  samplerCreates: 0,
  bindGroupCreates: 0,
  shaderModulesCreated: 0,
  renderPipelinesCreated: 0,
  renderPasses: 0,
  drawCalls: 0,
  imageDrawCalls: 0,
  copyOperations: 0,
  submittedCommandBuffers: 0,
  mapCalls: 0,
  readbackBytesRead: 0,
  presentCalls: 0,
  textureUploadCalls: 0,
  writeTextureCalls: 0,
  cpuFrameTextureUploads: 0,
  cleanupCalls: 0,
  destroyedBuffers: 0,
  destroyedTextures: 0,
  destroyedDevices: 0,
});

export function createSunWebGpuImagePlatform(options = {}) {
  const counters = initialImageCounters();
  const state = {
    options,
    gpu: options.gpu ?? null,
    device: null,
    queue: null,
    adapter: null,
    attempts: [],
    canvas: null,
    statusCode: IMAGE_STAGE_CODES.none,
    failureReason: "",
    shaderSource: options.shaderSource ?? null,
    scene: null,
    vertices: null,
    indices: null,
    textureUploadBytes: null,
    draws: null,
    vertexWordsWritten: 0,
    indexWordsWritten: 0,
    textureWordsWritten: 0,
    drawsWritten: 0,
    buffers: null,
    inputTexture: null,
    outputTexture: null,
    sampler: null,
    samplerDescriptor: null,
    bindGroup: null,
    bindGroupLayout: null,
    shaderModule: null,
    pipeline: null,
    encoder: null,
    submissionOpen: false,
    submittedCommandBuffer: false,
    validationChecks: [],
    shaderCompilation: null,
    mappedBytes: null,
    cleanupDone: false,
    acquisitionSnapshot: null,
    pipelineReferencesReleased: false,
    shaderModuleReferencesReleased: false,
    samplerReferencesReleased: false,
    bindGroupReferencesReleased: false,
    warnings: [],
    cleanupWarnings: [],
    presentContext: null,
  };

  const failAt = (code, reason) => {
    state.statusCode = code;
    if (code !== IMAGE_STAGE_CODES.none) state.failureReason = reason;
    return code;
  };

  const clearTransientFailure = () => {
    state.statusCode = IMAGE_STAGE_CODES.none;
    state.failureReason = "";
  };

  const pushValidationScope = stageCode => {
    if (
      typeof state.device?.pushErrorScope !== "function" ||
      typeof state.device?.popErrorScope !== "function"
    ) {
      failAt(
        IMAGE_STAGE_CODES.pipeline,
        `${IMAGE_STAGE_NAMES[stageCode]} validation error scopes are unavailable`,
      );
      return false;
    }
    try {
      state.device.pushErrorScope("validation");
      return true;
    } catch (error) {
      failAt(
        stageCode,
        `${IMAGE_STAGE_NAMES[stageCode]} error scope push threw: ${errorText(error)}`,
      );
      return false;
    }
  };

  const popValidationScope = stageCode => {
    try {
      state.validationChecks.push({
        stageCode,
        promise: state.device.popErrorScope(),
      });
      return true;
    } catch (error) {
      failAt(
        stageCode,
        `${IMAGE_STAGE_NAMES[stageCode]} error scope pop threw: ${errorText(error)}`,
      );
      return false;
    }
  };

  const prepare = async () => {
    state.canvas = resolveImageCanvas(options);
    const gpu =
      options.gpu ??
      (typeof navigator !== "undefined" ? navigator.gpu : null);
    state.gpu = gpu;
    if (
      !gpu ||
      typeof gpu !== "object" ||
      typeof gpu.requestAdapter !== "function"
    ) {
      failAt(
        IMAGE_STAGE_CODES.navigatorGpu,
        "navigator.gpu is absent or does not expose requestAdapter(), so no adapter/device was requested",
      );
      return;
    }
    for (const powerPreference of ["default", "low-power"]) {
      let adapter = null;
      let adapterError = null;
      try {
        adapter = await gpu.requestAdapter(
          powerPreference === "default" ? undefined : { powerPreference },
        );
      } catch (error) {
        adapterError = errorText(error);
      }
      state.attempts.push({
        powerPreference,
        adapterFound: adapter !== null && adapter !== undefined,
        error: adapterError,
      });
      if (!adapter) continue;
      state.adapter = await inspectAdapter(adapter);
      if (typeof adapter.requestDevice !== "function") {
        failAt(
          IMAGE_STAGE_CODES.requestDevice,
          "requestAdapter() returned an adapter without requestDevice()",
        );
        return;
      }
      let device = null;
      let deviceError = null;
      try {
        device = await adapter.requestDevice();
      } catch (error) {
        deviceError = errorText(error);
      }
      if (!device) {
        failAt(
          IMAGE_STAGE_CODES.requestDevice,
          `requestAdapter() returned an adapter but requestDevice() failed: ${deviceError ?? "device was null"}`,
        );
        return;
      }
      if (!device.queue) {
        state.device = device;
        failAt(
          IMAGE_STAGE_CODES.queue,
          "requestDevice() returned a device but device.queue is absent",
        );
        return;
      }
      state.device = device;
      state.queue = device.queue;
      clearTransientFailure();
      return;
    }
    failAt(
      IMAGE_STAGE_CODES.requestAdapter,
      "navigator.gpu is present but requestAdapter() returned null for both default and low-power preferences",
    );
  };

  const imageBeginScene = (
    width,
    height,
    bgR,
    bgG,
    bgB,
    bgA,
    vertexCount,
    indexCount,
    vertexStrideBytes,
    indexFormatU32,
    drawCount,
    textureWidth,
    textureHeight,
    textureByteCount,
    textureUploadByteCount,
    textureUploadBytesPerRow,
    textureUploadRows,
  ) => {
    if (state.statusCode !== IMAGE_STAGE_CODES.none) return state.statusCode;
    if (
      !Number.isInteger(width) ||
      width !== IMAGE_WIDTH ||
      !Number.isInteger(height) ||
      height !== IMAGE_HEIGHT ||
      !Number.isInteger(vertexCount) ||
      vertexCount !== IMAGE_VERTEX_COUNT ||
      !Number.isInteger(indexCount) ||
      indexCount !== IMAGE_INDEX_COUNT ||
      vertexStrideBytes !== IMAGE_VERTEX_STRIDE_BYTES ||
      indexFormatU32 !== 1 ||
      !Number.isInteger(drawCount) ||
      drawCount !== IMAGE_DRAW_COUNT
    ) {
      return failAt(
        IMAGE_STAGE_CODES.encoding,
        "encoded image scene header does not match the platform quad contract",
      );
    }
    if (
      textureWidth !== IMAGE_TEXTURE_WIDTH ||
      textureHeight !== IMAGE_TEXTURE_HEIGHT ||
      textureByteCount !== IMAGE_TEXTURE_BYTE_COUNT ||
      textureUploadByteCount !== IMAGE_TEXTURE_UPLOAD_BYTE_COUNT ||
      textureUploadBytesPerRow !== IMAGE_TEXTURE_UPLOAD_BYTES_PER_ROW ||
      textureUploadRows !== IMAGE_TEXTURE_UPLOAD_ROWS ||
      !Number.isInteger(textureWidth) ||
      !Number.isInteger(textureHeight) ||
      !Number.isInteger(textureByteCount) ||
      !Number.isInteger(textureUploadByteCount) ||
      !Number.isInteger(textureUploadRows)
    ) {
      return failAt(
        IMAGE_STAGE_CODES.texture,
        "encoded RGBA8 texture header does not match the pinned upload contract",
      );
    }
    state.scene = {
      width,
      height,
      background: [bgR, bgG, bgB, bgA],
      textureWidth,
      textureHeight,
      textureByteCount,
      textureUploadByteCount,
      textureUploadBytesPerRow,
      textureUploadRows,
    };
    state.vertices = new Uint8Array(vertexCount * vertexStrideBytes);
    state.indices = new Uint8Array(indexCount * 4);
    state.textureUploadBytes = new Uint8Array(textureUploadByteCount);
    state.draws = new Array(drawCount);
    state.vertexWordsWritten = 0;
    state.indexWordsWritten = 0;
    state.textureWordsWritten = 0;
    state.drawsWritten = 0;
    return IMAGE_STAGE_CODES.none;
  };

  const writeLittleEndianWord = (bytes, wordIndex, word) => {
    const offset = wordIndex * 4;
    const value = word >>> 0;
    bytes[offset] = value & 0xff;
    bytes[offset + 1] = (value >>> 8) & 0xff;
    bytes[offset + 2] = (value >>> 16) & 0xff;
    bytes[offset + 3] = (value >>> 24) & 0xff;
  };

  const imageWriteVertexWord = (wordIndex, word) => {
    if (state.statusCode !== IMAGE_STAGE_CODES.none || !state.vertices) {
      return state.statusCode;
    }
    if (
      !Number.isInteger(wordIndex) ||
      wordIndex !== state.vertexWordsWritten ||
      wordIndex < 0 ||
      (wordIndex + 1) * 4 > state.vertices.length
    ) {
      return failAt(
        IMAGE_STAGE_CODES.encoding,
        "image vertex word offset is not the next encoded vertex word",
      );
    }
    writeLittleEndianWord(state.vertices, wordIndex, word);
    state.vertexWordsWritten += 1;
    return IMAGE_STAGE_CODES.none;
  };

  const imageWriteIndexWord = (wordIndex, word) => {
    if (state.statusCode !== IMAGE_STAGE_CODES.none || !state.indices) {
      return state.statusCode;
    }
    if (
      !Number.isInteger(wordIndex) ||
      wordIndex !== state.indexWordsWritten ||
      wordIndex < 0 ||
      (wordIndex + 1) * 4 > state.indices.length
    ) {
      return failAt(
        IMAGE_STAGE_CODES.encoding,
        "image index word offset is not the next encoded index word",
      );
    }
    writeLittleEndianWord(state.indices, wordIndex, word);
    state.indexWordsWritten += 1;
    return IMAGE_STAGE_CODES.none;
  };

  const imageWriteTextureWord = (wordIndex, word) => {
    if (
      state.statusCode !== IMAGE_STAGE_CODES.none ||
      !state.textureUploadBytes
    ) {
      return state.statusCode;
    }
    if (
      !Number.isInteger(wordIndex) ||
      wordIndex !== state.textureWordsWritten ||
      wordIndex < 0 ||
      (wordIndex + 1) * 4 > state.textureUploadBytes.length
    ) {
      return failAt(
        IMAGE_STAGE_CODES.textureUpload,
        "RGBA8 upload word offset is not the next word in the padded upload buffer",
      );
    }
    writeLittleEndianWord(state.textureUploadBytes, wordIndex, word);
    state.textureWordsWritten += 1;
    return IMAGE_STAGE_CODES.none;
  };

  const imageSetDraw = (drawIndex, firstIndex, indexCount) => {
    if (state.statusCode !== IMAGE_STAGE_CODES.none || !state.draws) {
      return state.statusCode;
    }
    if (
      !Number.isInteger(drawIndex) ||
      drawIndex !== state.drawsWritten ||
      drawIndex < 0 ||
      drawIndex >= state.draws.length ||
      !Number.isInteger(firstIndex) ||
      firstIndex !== 0 ||
      !Number.isInteger(indexCount) ||
      indexCount !== IMAGE_INDEX_COUNT
    ) {
      return failAt(
        IMAGE_STAGE_CODES.imageDraw,
        "image draw record does not match the single six-index quad",
      );
    }
    state.draws[drawIndex] = { firstIndex, indexCount };
    state.drawsWritten += 1;
    return IMAGE_STAGE_CODES.none;
  };

  const createImageBuffer = (descriptor, label) => {
    if (typeof state.device.createBuffer !== "function") {
      failAt(
        IMAGE_STAGE_CODES.buffer,
        `device.createBuffer is unavailable for ${label}`,
      );
      return null;
    }
    try {
      const buffer = state.device.createBuffer(descriptor);
      counters.bufferCreates += 1;
      if (!buffer) {
        failAt(
          IMAGE_STAGE_CODES.buffer,
          `device.createBuffer returned null for ${label}`,
        );
      }
      return buffer;
    } catch (error) {
      failAt(
        IMAGE_STAGE_CODES.buffer,
        `device.createBuffer threw for ${label}: ${errorText(error)}`,
      );
      return null;
    }
  };

  const createImageTexture = (descriptor) => {
    if (typeof state.device.createTexture !== "function") {
      failAt(
        IMAGE_STAGE_CODES.texture,
        "device.createTexture is unavailable",
      );
      return null;
    }
    try {
      const texture = state.device.createTexture(descriptor);
      counters.textureCreates += 1;
      if (!texture) {
        failAt(
          IMAGE_STAGE_CODES.texture,
          `device.createTexture returned null for ${descriptor.label}`,
        );
      }
      return texture;
    } catch (error) {
      failAt(
        IMAGE_STAGE_CODES.texture,
        `device.createTexture threw for ${descriptor.label}: ${errorText(error)}`,
      );
      return null;
    }
  };

  const imageSubmitScene = () => {
    if (state.statusCode !== IMAGE_STAGE_CODES.none) return state.statusCode;
    if (state.submissionOpen || state.submittedCommandBuffer) {
      return failAt(
        IMAGE_STAGE_CODES.queue,
        "image scene submission is already open or submitted",
      );
    }
    if (
      !state.scene ||
      !state.vertices ||
      !state.indices ||
      !state.textureUploadBytes ||
      !state.draws ||
      state.vertexWordsWritten * 4 !== state.vertices.length ||
      state.indexWordsWritten * 4 !== state.indices.length ||
      state.textureWordsWritten * 4 !== state.textureUploadBytes.length ||
      state.drawsWritten !== state.draws.length
    ) {
      return failAt(
        IMAGE_STAGE_CODES.encoding,
        "encoded image vertex/index/upload/draw tables are incomplete",
      );
    }
    const shaderSource =
      typeof options.shaderSource === "string"
        ? options.shaderSource
        : normalizeBytes(options.shaderSource);
    const shaderText =
      typeof shaderSource === "string"
        ? shaderSource
        : shaderSource
          ? new TextDecoder().decode(shaderSource)
          : "";
    if (shaderText.trim().length === 0) {
      return failAt(
        IMAGE_STAGE_CODES.shader,
        "checked-in image WGSL shader source is absent",
      );
    }

    const vertexBuffer = createImageBuffer(
      {
        label: "sun-image-vertices",
        size: state.vertices.length,
        usage: IMAGE_VERTEX_BUFFER_USAGE,
      },
      "image vertex buffer",
    );
    if (!vertexBuffer || state.statusCode !== IMAGE_STAGE_CODES.none) {
      state.buffers = { vertex: vertexBuffer };
      return state.statusCode || IMAGE_STAGE_CODES.buffer;
    }
    const indexBuffer = createImageBuffer(
      {
        label: "sun-image-indices",
        size: state.indices.length,
        usage: IMAGE_INDEX_BUFFER_USAGE,
      },
      "image index buffer",
    );
    if (!indexBuffer || state.statusCode !== IMAGE_STAGE_CODES.none) {
      state.buffers = { vertex: vertexBuffer, index: indexBuffer };
      return state.statusCode || IMAGE_STAGE_CODES.buffer;
    }
    const readbackBuffer = createImageBuffer(
      {
        label: "sun-image-readback",
        size: IMAGE_RGBA_BYTE_COUNT,
        usage: IMAGE_READBACK_BUFFER_USAGE,
      },
      "image readback buffer",
    );
    state.buffers = {
      vertex: vertexBuffer,
      index: indexBuffer,
      readback: readbackBuffer,
    };
    if (!readbackBuffer || state.statusCode !== IMAGE_STAGE_CODES.none) {
      return state.statusCode || IMAGE_STAGE_CODES.buffer;
    }
    if (typeof state.queue.writeBuffer !== "function") {
      return failAt(
        IMAGE_STAGE_CODES.buffer,
        "queue.writeBuffer is unavailable for image vertex/index buffers",
      );
    }
    try {
      state.queue.writeBuffer(vertexBuffer, 0, state.vertices);
      counters.writeBufferCalls += 1;
      state.queue.writeBuffer(indexBuffer, 0, state.indices);
      counters.writeBufferCalls += 1;
    } catch (error) {
      return failAt(
        IMAGE_STAGE_CODES.buffer,
        `queue.writeBuffer threw for image buffers: ${errorText(error)}`,
      );
    }

    const inputTexture = createImageTexture({
      label: "sun-image-input-rgba8unorm",
      size: [state.scene.textureWidth, state.scene.textureHeight, 1],
      format: "rgba8unorm",
      usage: IMAGE_INPUT_TEXTURE_USAGE,
    });
    state.inputTexture = inputTexture;
    if (!inputTexture || state.statusCode !== IMAGE_STAGE_CODES.none) {
      return state.statusCode || IMAGE_STAGE_CODES.texture;
    }
    if (typeof state.queue.writeTexture !== "function") {
      return failAt(
        IMAGE_STAGE_CODES.textureUpload,
        "queue.writeTexture is unavailable for the RGBA8 input texture",
      );
    }
    try {
      counters.writeTextureCalls += 1;
      const uploadResult = state.queue.writeTexture(
        { texture: inputTexture, mipLevel: 0, origin: [0, 0, 0] },
        state.textureUploadBytes,
        {
          offset: 0,
          bytesPerRow: state.scene.textureUploadBytesPerRow,
          rowsPerImage: state.scene.textureUploadRows,
        },
        [state.scene.textureWidth, state.scene.textureHeight, 1],
      );
      if (uploadResult === null) {
        return failAt(
          IMAGE_STAGE_CODES.textureUpload,
          "queue.writeTexture returned null for the RGBA8 input texture",
        );
      }
      counters.textureUploadCalls += 1;
    } catch (error) {
      return failAt(
        IMAGE_STAGE_CODES.textureUpload,
        `queue.writeTexture threw for the RGBA8 input texture: ${errorText(error)}`,
      );
    }

    const outputTexture = createImageTexture({
      label: "sun-image-offscreen-rgba8unorm",
      size: [state.scene.width, state.scene.height, 1],
      format: "rgba8unorm",
      usage: IMAGE_OUTPUT_TEXTURE_USAGE,
    });
    state.outputTexture = outputTexture;
    if (!outputTexture || state.statusCode !== IMAGE_STAGE_CODES.none) {
      return state.statusCode || IMAGE_STAGE_CODES.texture;
    }

    if (typeof state.device.createSampler !== "function") {
      return failAt(
        IMAGE_STAGE_CODES.sampler,
        "device.createSampler is unavailable for nearest texture sampling",
      );
    }
    const samplerDescriptor = {
      label: IMAGE_SAMPLER_DESCRIPTOR.label,
      magFilter: IMAGE_SAMPLER_DESCRIPTOR.magFilter,
      minFilter: IMAGE_SAMPLER_DESCRIPTOR.minFilter,
      mipmapFilter: IMAGE_SAMPLER_DESCRIPTOR.mipmapFilter,
      addressModeU: IMAGE_SAMPLER_DESCRIPTOR.addressModeU,
      addressModeV: IMAGE_SAMPLER_DESCRIPTOR.addressModeV,
    };
    try {
      state.sampler = state.device.createSampler(samplerDescriptor);
      counters.samplerCreates += 1;
    } catch (error) {
      return failAt(
        IMAGE_STAGE_CODES.sampler,
        `device.createSampler threw: ${errorText(error)}`,
      );
    }
    if (!state.sampler) {
      return failAt(
        IMAGE_STAGE_CODES.sampler,
        "device.createSampler returned null",
      );
    }
    state.samplerDescriptor = samplerDescriptor;

    if (typeof state.device.createShaderModule !== "function") {
      return failAt(
        IMAGE_STAGE_CODES.shader,
        "device.createShaderModule is unavailable for image.wgsl",
      );
    }
    try {
      state.shaderModule = state.device.createShaderModule({
        label: "sun-image-wgsl",
        code: shaderText,
      });
      counters.shaderModulesCreated += 1;
    } catch (error) {
      return failAt(
        IMAGE_STAGE_CODES.shader,
        `device.createShaderModule threw: ${errorText(error)}`,
      );
    }
    if (!state.shaderModule) {
      return failAt(
        IMAGE_STAGE_CODES.shader,
        "device.createShaderModule returned null",
      );
    }
    if (typeof state.shaderModule.getCompilationInfo !== "function") {
      return failAt(
        IMAGE_STAGE_CODES.shader,
        "image shader module does not expose getCompilationInfo()",
      );
    }
    try {
      state.shaderCompilation = state.shaderModule.getCompilationInfo();
    } catch (error) {
      return failAt(
        IMAGE_STAGE_CODES.shader,
        `image shader compilation verification threw: ${errorText(error)}`,
      );
    }

    if (!pushValidationScope(IMAGE_STAGE_CODES.pipeline)) {
      return IMAGE_STAGE_CODES.pipeline;
    }
    if (typeof state.device.createRenderPipeline !== "function") {
      return failAt(
        IMAGE_STAGE_CODES.pipeline,
        "device.createRenderPipeline is unavailable for texture sampling",
      );
    }
    try {
      state.pipeline = state.device.createRenderPipeline({
        label: "sun-image-texture-sampler",
        layout: "auto",
        vertex: {
          module: state.shaderModule,
          entryPoint: "vertex_main",
          buffers: [
            {
              arrayStride: IMAGE_VERTEX_STRIDE_BYTES,
              stepMode: "vertex",
              attributes: IMAGE_VERTEX_ATTRIBUTES.map(attribute => ({
                ...attribute,
              })),
            },
          ],
        },
        fragment: {
          module: state.shaderModule,
          entryPoint: "fragment_main",
          targets: [{ format: "rgba8unorm" }],
        },
        primitive: {
          topology: "triangle-list",
          frontFace: "ccw",
          cullMode: "none",
        },
      });
      counters.renderPipelinesCreated += 1;
    } catch (error) {
      return failAt(
        IMAGE_STAGE_CODES.pipeline,
        `device.createRenderPipeline threw: ${errorText(error)}`,
      );
    }
    if (!state.pipeline) {
      return failAt(
        IMAGE_STAGE_CODES.pipeline,
        "device.createRenderPipeline returned null",
      );
    }
    if (!popValidationScope(IMAGE_STAGE_CODES.pipeline)) {
      return IMAGE_STAGE_CODES.pipeline;
    }

    if (
      typeof state.pipeline.getBindGroupLayout !== "function" ||
      typeof state.device.createBindGroup !== "function"
    ) {
      return failAt(
        IMAGE_STAGE_CODES.bindGroup,
        "pipeline bind group layout or device.createBindGroup is unavailable",
      );
    }
    try {
      state.bindGroupLayout = state.pipeline.getBindGroupLayout(0);
    } catch (error) {
      return failAt(
        IMAGE_STAGE_CODES.bindGroup,
        `pipeline.getBindGroupLayout(0) threw: ${errorText(error)}`,
      );
    }
    if (!state.bindGroupLayout) {
      return failAt(
        IMAGE_STAGE_CODES.bindGroup,
        "pipeline.getBindGroupLayout(0) returned null",
      );
    }
    try {
      state.bindGroup = state.device.createBindGroup({
        label: "sun-image-texture-bind-group",
        layout: state.bindGroupLayout,
        entries: [
          {
            binding: 0,
            resource: inputTexture.createView(),
          },
          {
            binding: 1,
            resource: state.sampler,
          },
        ],
      });
      counters.bindGroupCreates += 1;
    } catch (error) {
      return failAt(
        IMAGE_STAGE_CODES.bindGroup,
        `device.createBindGroup threw: ${errorText(error)}`,
      );
    }
    if (!state.bindGroup) {
      return failAt(
        IMAGE_STAGE_CODES.bindGroup,
        "device.createBindGroup returned null",
      );
    }

    if (typeof state.device.createCommandEncoder !== "function") {
      return failAt(
        IMAGE_STAGE_CODES.imageDraw,
        "device.createCommandEncoder is unavailable for image draw",
      );
    }
    try {
      state.encoder = state.device.createCommandEncoder({
        label: "sun-image-command-encoder",
      });
    } catch (error) {
      return failAt(
        IMAGE_STAGE_CODES.imageDraw,
        `device.createCommandEncoder threw: ${errorText(error)}`,
      );
    }
    if (!state.encoder) {
      return failAt(
        IMAGE_STAGE_CODES.imageDraw,
        "device.createCommandEncoder returned null",
      );
    }
    if (!pushValidationScope(IMAGE_STAGE_CODES.imageDraw)) {
      return IMAGE_STAGE_CODES.imageDraw;
    }
    const background = state.scene.background.map(value => value / 255);
    try {
      const renderPass = state.encoder.beginRenderPass({
        label: "sun-image-render-pass",
        colorAttachments: [
          {
            view: outputTexture.createView(),
            clearValue: {
              r: background[0],
              g: background[1],
              b: background[2],
              a: background[3],
            },
            loadOp: "clear",
            storeOp: "store",
          },
        ],
      });
      if (!renderPass) throw new Error("beginRenderPass returned null");
      counters.renderPasses += 1;
      renderPass.setPipeline(state.pipeline);
      renderPass.setBindGroup(0, state.bindGroup);
      renderPass.setVertexBuffer(0, vertexBuffer);
      renderPass.setIndexBuffer(indexBuffer, "uint32");
      for (const draw of state.draws) {
        renderPass.drawIndexed(draw.indexCount, 1, draw.firstIndex, 0, 0);
        counters.drawCalls += 1;
        counters.imageDrawCalls += 1;
      }
      renderPass.end();
    } catch (error) {
      return failAt(
        IMAGE_STAGE_CODES.imageDraw,
        `GPU image draw encoding threw: ${errorText(error)}`,
      );
    }
    if (!popValidationScope(IMAGE_STAGE_CODES.imageDraw)) {
      return IMAGE_STAGE_CODES.imageDraw;
    }
    if (!pushValidationScope(IMAGE_STAGE_CODES.copy)) {
      return IMAGE_STAGE_CODES.copy;
    }
    try {
      state.encoder.copyTextureToBuffer(
        { texture: outputTexture },
        {
          buffer: readbackBuffer,
          offset: 0,
          bytesPerRow: IMAGE_ROW_BYTES,
          rowsPerImage: IMAGE_HEIGHT,
        },
        [IMAGE_WIDTH, IMAGE_HEIGHT, 1],
      );
      counters.copyOperations += 1;
    } catch (error) {
      return failAt(
        IMAGE_STAGE_CODES.copy,
        `copyTextureToBuffer threw: ${errorText(error)}`,
      );
    }
    if (!popValidationScope(IMAGE_STAGE_CODES.copy)) {
      return IMAGE_STAGE_CODES.copy;
    }
    try {
      const commandBuffer = state.encoder.finish();
      if (!commandBuffer) throw new Error("encoder.finish returned null");
      if (typeof state.queue.submit !== "function") {
        throw new Error("queue.submit is unavailable");
      }
      state.queue.submit([commandBuffer]);
      counters.submittedCommandBuffers += 1;
      state.submittedCommandBuffer = true;
      state.submissionOpen = true;
    } catch (error) {
      return failAt(
        IMAGE_STAGE_CODES.queue,
        `queue submission threw: ${errorText(error)}`,
      );
    }
    return IMAGE_STAGE_CODES.none;
  };

  const describeFailure = (code, reason) => ({
    ok: false,
    stage: IMAGE_STAGE_NAMES[code],
    stageCode: code,
    reason,
  });

  const finalizeSubmission = async () => {
    if (state.statusCode !== IMAGE_STAGE_CODES.none) {
      return describeFailure(state.statusCode, state.failureReason);
    }
    if (!state.submittedCommandBuffer) {
      return describeFailure(
        IMAGE_STAGE_CODES.queue,
        "no command buffer was submitted for image rendering",
      );
    }
    let compilationInfo;
    try {
      compilationInfo = await state.shaderCompilation;
    } catch (error) {
      failAt(
        IMAGE_STAGE_CODES.shader,
        `image shader compilation verification rejected: ${errorText(error)}`,
      );
      return describeFailure(state.statusCode, state.failureReason);
    }
    if (!isRecord(compilationInfo) || !Array.isArray(compilationInfo.messages)) {
      failAt(
        IMAGE_STAGE_CODES.shader,
        "image shader compilation verification returned no messages array",
      );
      return describeFailure(state.statusCode, state.failureReason);
    }
    const compilationErrors = compilationInfo.messages.filter(
      message => message?.type === "error",
    );
    if (compilationErrors.length > 0) {
      failAt(
        IMAGE_STAGE_CODES.shader,
        `WGSL compilation reported errors: ${compilationErrors.map(message => message.message).join("; ")}`,
      );
      return describeFailure(state.statusCode, state.failureReason);
    }
    try {
      if (typeof state.queue.onSubmittedWorkDone === "function") {
        await state.queue.onSubmittedWorkDone();
      }
    } catch (error) {
      failAt(
        IMAGE_STAGE_CODES.queue,
        `queue.onSubmittedWorkDone rejected: ${errorText(error)}`,
      );
      return describeFailure(state.statusCode, state.failureReason);
    }
    for (const check of state.validationChecks) {
      let error = null;
      try {
        error = await check.promise;
      } catch (rejection) {
        failAt(
          check.stageCode,
          `${IMAGE_STAGE_NAMES[check.stageCode]} validation scope rejected: ${errorText(rejection)}`,
        );
        return describeFailure(state.statusCode, state.failureReason);
      }
      if (error) {
        failAt(
          check.stageCode,
          `${IMAGE_STAGE_NAMES[check.stageCode]} validation error: ${errorText(error)}`,
        );
        return describeFailure(state.statusCode, state.failureReason);
      }
    }
    return { ok: true };
  };

  const mapReadback = async () => {
    if (state.statusCode !== IMAGE_STAGE_CODES.none) {
      return describeFailure(state.statusCode, state.failureReason);
    }
    if (!state.submittedCommandBuffer || !state.buffers?.readback) {
      return describeFailure(IMAGE_STAGE_CODES.map, "readback buffer is absent");
    }
    const buffer = state.buffers.readback;
    let mapped = false;
    try {
      if (typeof buffer.mapAsync !== "function") {
        throw new Error("image readback buffer.mapAsync is unavailable");
      }
      counters.mapCalls += 1;
      await buffer.mapAsync(
        IMAGE_MAP_MODE_READ,
        0,
        IMAGE_RGBA_BYTE_COUNT,
      );
      mapped = true;
      if (typeof buffer.getMappedRange !== "function") {
        throw new Error("image readback buffer.getMappedRange is unavailable");
      }
      const mappedRange = buffer.getMappedRange(0, IMAGE_RGBA_BYTE_COUNT);
      if (!mappedRange) throw new Error("getMappedRange returned null");
      const bytes = normalizeBytes(mappedRange);
      if (!bytes || bytes.length !== IMAGE_RGBA_BYTE_COUNT) {
        throw new Error(
          `mapped image readback must be ${IMAGE_RGBA_BYTE_COUNT} bytes, got ${bytes?.length ?? 0}`,
        );
      }
      state.mappedBytes = Uint8Array.from(bytes);
      counters.readbackBytesRead += state.mappedBytes.length;
      if (typeof buffer.unmap !== "function") {
        throw new Error("image readback buffer.unmap is unavailable");
      }
      buffer.unmap();
      mapped = false;
    } catch (error) {
      const code = /getMappedRange|unmap|mapped/i.test(errorText(error))
        ? IMAGE_STAGE_CODES.readback
        : IMAGE_STAGE_CODES.map;
      failAt(code, `${IMAGE_STAGE_NAMES[code]} failed: ${errorText(error)}`);
      return describeFailure(code, state.failureReason);
    } finally {
      if (mapped) {
        try {
          if (typeof buffer.unmap === "function") buffer.unmap();
        } catch (error) {
          state.warnings.push(
            `image readback unmap failed: ${errorText(error)}`,
          );
        }
      }
    }
    return { ok: true, bytes: state.mappedBytes };
  };

  const imagePresentReadback = () => {
    if (state.statusCode !== IMAGE_STAGE_CODES.none) return state.statusCode;
    if (
      !state.mappedBytes ||
      state.mappedBytes.length !== IMAGE_RGBA_BYTE_COUNT ||
      !state.scene ||
      !state.canvas
    ) {
      return failAt(
        IMAGE_STAGE_CODES.present,
        "mapped GPU image readback or real DOM canvas is absent",
      );
    }
    if (typeof state.canvas.getContext !== "function") {
      return failAt(
        IMAGE_STAGE_CODES.present,
        "canvas does not expose getContext('2d')",
      );
    }
    let context;
    try {
      context = state.canvas.getContext("2d");
    } catch (error) {
      return failAt(
        IMAGE_STAGE_CODES.present,
        `canvas.getContext('2d') threw: ${errorText(error)}`,
      );
    }
    if (!context || typeof context.putImageData !== "function") {
      return failAt(
        IMAGE_STAGE_CODES.present,
        "canvas does not expose a Canvas2D putImageData context",
      );
    }
    try {
      state.canvas.width = state.scene.width;
      state.canvas.height = state.scene.height;
      const imageData = options.createImageData
        ? options.createImageData(
            state.mappedBytes,
            state.scene.width,
            state.scene.height,
          )
        : typeof ImageData !== "undefined"
          ? new ImageData(
              new Uint8ClampedArray(state.mappedBytes),
              state.scene.width,
              state.scene.height,
            )
          : {
              data: Uint8ClampedArray.from(state.mappedBytes),
              width: state.scene.width,
              height: state.scene.height,
            };
      context.putImageData(imageData, 0, 0);
      counters.presentCalls += 1;
      state.canvas.lastFrame = Uint8ClampedArray.from(state.mappedBytes);
      state.canvas.frameCount = (state.canvas.frameCount ?? 0) + 1;
      state.presentContext = context;
    } catch (error) {
      return failAt(
        IMAGE_STAGE_CODES.present,
        `DOM canvas image presentation threw: ${errorText(error)}`,
      );
    }
    return IMAGE_STAGE_CODES.none;
  };

  const imageCleanup = () => {
    if (state.cleanupDone) return IMAGE_STAGE_CODES.none;
    state.cleanupDone = true;
    counters.cleanupCalls += 1;
    state.acquisitionSnapshot = {
      attempts: state.attempts.map(attempt => ({ ...attempt })),
      adapter: state.adapter ? structuredCloneLike(state.adapter) : null,
      devicePresent: state.device !== null,
      queuePresent: state.queue !== null,
    };
    const destroy = object => {
      if (!object || typeof object.destroy !== "function") return false;
      try {
        object.destroy();
        return true;
      } catch (error) {
        state.cleanupWarnings.push(
          `destroy failed for ${object.label ?? "object"}: ${errorText(error)}`,
        );
        return false;
      }
    };
    for (const buffer of [
      state.buffers?.vertex,
      state.buffers?.index,
      state.buffers?.readback,
    ]) {
      if (destroy(buffer)) counters.destroyedBuffers += 1;
    }
    if (destroy(state.inputTexture)) counters.destroyedTextures += 1;
    if (destroy(state.outputTexture)) counters.destroyedTextures += 1;
    state.pipelineReferencesReleased = state.pipeline !== null;
    state.shaderModuleReferencesReleased = state.shaderModule !== null;
    state.samplerReferencesReleased = state.sampler !== null;
    state.bindGroupReferencesReleased = state.bindGroup !== null;
    state.pipeline = null;
    state.shaderModule = null;
    state.encoder = null;
    state.buffers = null;
    state.inputTexture = null;
    state.outputTexture = null;
    state.sampler = null;
    state.bindGroup = null;
    state.bindGroupLayout = null;
    const device = state.device;
    state.device = null;
    state.queue = null;
    state.adapter = null;
    if (destroy(device)) counters.destroyedDevices += 1;
    return IMAGE_STAGE_CODES.none;
  };

  const imports = Object.freeze({
    status() {
      return state.statusCode;
    },
    image_begin_scene(...args) {
      return imageBeginScene(...args);
    },
    image_write_vertex_word(wordIndex, word) {
      return imageWriteVertexWord(wordIndex, word);
    },
    image_write_index_word(wordIndex, word) {
      return imageWriteIndexWord(wordIndex, word);
    },
    image_write_texture_word(wordIndex, word) {
      return imageWriteTextureWord(wordIndex, word);
    },
    image_set_draw(drawIndex, firstIndex, indexCount) {
      return imageSetDraw(drawIndex, firstIndex, indexCount);
    },
    image_submit_scene() {
      return imageSubmitScene();
    },
    image_present_readback() {
      return imagePresentReadback();
    },
    image_cleanup() {
      return imageCleanup();
    },
  });

  const platform = {
    imports,
    prepare,
    finalizeSubmission,
    mapReadback,
    cleanup: imageCleanup,
    stageName(code = state.statusCode) {
      return IMAGE_STAGE_NAMES[code] ?? `unknown-stage-${code}`;
    },
    get statusCode() {
      return state.statusCode;
    },
    get failureReason() {
      return state.failureReason;
    },
    get mappedBytes() {
      return state.mappedBytes ? Uint8Array.from(state.mappedBytes) : null;
    },
    get acquisitionEvidence() {
      if (state.acquisitionSnapshot) {
        return structuredCloneLike(state.acquisitionSnapshot);
      }
      return {
        attempts: state.attempts.map(attempt => ({ ...attempt })),
        adapter: state.adapter ? structuredCloneLike(state.adapter) : null,
        devicePresent: state.device !== null,
        queuePresent: state.queue !== null,
      };
    },
    get counters() {
      return { ...counters };
    },
    get warnings() {
      return [...state.warnings, ...state.cleanupWarnings];
    },
    get evidence() {
      const vertexBytes = state.vertices?.length ?? 0;
      const indexBytes = state.indices?.length ?? 0;
      const uploadBytes = state.textureUploadBytes?.length ?? 0;
      return {
        route: IMAGE_PLATFORM_ROUTE,
        boundary: IMAGE_EVIDENCE_BOUNDARY,
        shader: {
          source: "moui_sun_renderer/web/webgpu/image.wgsl",
          entryPoints: ["vertex_main", "fragment_main"],
          textureSamplerShader: true,
          textureSampleLevelCalls: 1,
          fullscreenQuadShader: false,
          cpuFrameTextureUpload: false,
        },
        buffers: {
          vertex: {
            byteLength: vertexBytes,
            usage: IMAGE_VERTEX_BUFFER_USAGE,
            stride: IMAGE_VERTEX_STRIDE_BYTES,
            attributes: IMAGE_VERTEX_ATTRIBUTES.map(attribute => ({
              ...attribute,
            })),
            writeBufferCalls: vertexBytes > 0 ? 1 : 0,
          },
          index: {
            byteLength: indexBytes,
            usage: IMAGE_INDEX_BUFFER_USAGE,
            format: "uint32",
            writeBufferCalls: indexBytes > 0 ? 1 : 0,
          },
          readback: {
            byteLength: IMAGE_RGBA_BYTE_COUNT,
            usage: IMAGE_READBACK_BUFFER_USAGE,
          },
        },
        inputTexture: {
          label: "sun-image-input-rgba8unorm",
          width: state.scene?.textureWidth ?? null,
          height: state.scene?.textureHeight ?? null,
          format: "rgba8unorm",
          usage: IMAGE_INPUT_TEXTURE_USAGE,
          sourceByteCount: state.scene?.textureByteCount ?? null,
          uploadByteCount: uploadBytes,
          uploadBytesPerRow: state.scene?.textureUploadBytesPerRow ?? null,
          uploadRows: state.scene?.textureUploadRows ?? null,
          writeTextureCalls: counters.writeTextureCalls,
          textureUploadCalls: counters.textureUploadCalls,
          cpuFrameTextureUploads: counters.cpuFrameTextureUploads,
          uploaded: counters.textureUploadCalls === 1,
          cpuFrameTextureUpload: false,
        },
        outputTexture: {
          label: "sun-image-offscreen-rgba8unorm",
          width: state.scene?.width ?? null,
          height: state.scene?.height ?? null,
          format: "rgba8unorm",
          usage: IMAGE_OUTPUT_TEXTURE_USAGE,
        },
        sampler: {
          label: state.samplerDescriptor?.label ?? null,
          descriptor: state.samplerDescriptor
            ? structuredCloneLike(state.samplerDescriptor)
            : null,
          magFilter: state.samplerDescriptor?.magFilter ?? null,
          minFilter: state.samplerDescriptor?.minFilter ?? null,
          mipmapFilter: state.samplerDescriptor?.mipmapFilter ?? null,
          addressModeU: state.samplerDescriptor?.addressModeU ?? null,
          addressModeV: state.samplerDescriptor?.addressModeV ?? null,
          nearestFiltering: counters.samplerCreates === 1,
          samplerCreates: counters.samplerCreates,
        },
        bindGroup: {
          label: "sun-image-texture-bind-group",
          bindGroupCreates: counters.bindGroupCreates,
          layout: "auto",
          entries: [
            {
              binding: 0,
              resourceKind: "texture",
              textureLabel: "sun-image-input-rgba8unorm",
              format: "rgba8unorm",
            },
            {
              binding: 1,
              resourceKind: "sampler",
              samplerLabel: IMAGE_SAMPLER_DESCRIPTOR.label,
            },
          ],
        },
        render: {
          renderPasses: counters.renderPasses,
          drawCalls: counters.drawCalls,
          drawIndexedCalls: counters.drawCalls,
          imageDrawCalls: counters.imageDrawCalls,
          geometryOnly: false,
          imageDrawOnly: true,
          fullscreenQuad: false,
          texelSource: "texture-sampled-axis-aligned-quad",
          vertexCount: state.vertices
            ? state.vertices.length / IMAGE_VERTEX_STRIDE_BYTES
            : 0,
          indexCount: state.indices ? state.indices.length / 4 : 0,
          draws: state.draws
            ? state.draws.map(draw => (draw ? { ...draw } : null))
            : [],
          clearBackground: state.scene?.background ?? null,
        },
        copy: {
          copyOperations: counters.copyOperations,
          bytesPerRow: IMAGE_ROW_BYTES,
          rowsPerImage: IMAGE_HEIGHT,
          bufferSize: IMAGE_RGBA_BYTE_COUNT,
          bufferUsage: IMAGE_READBACK_BUFFER_USAGE,
        },
        readback: {
          mapped: state.mappedBytes !== null,
          bytesRead: counters.readbackBytesRead,
          byteLength: IMAGE_RGBA_BYTE_COUNT,
          mapCalls: counters.mapCalls,
        },
        presentation: {
          route: "DOM Canvas2D putImageData from mapped WebGPU image-draw readback",
          presentCalls: counters.presentCalls,
          domCanvas: Boolean(
            (typeof HTMLCanvasElement !== "undefined" &&
              state.canvas instanceof HTMLCanvasElement) ||
              state.canvas?.domCanvas === true,
          ),
          canvasId: state.canvas?.id ?? null,
        },
        counters: { ...counters },
        cleanup: {
          cleanupCalls: counters.cleanupCalls,
          destroyedBuffers: counters.destroyedBuffers,
          destroyedTextures: counters.destroyedTextures,
          destroyedDevices: counters.destroyedDevices,
          pipelineReferencesReleased: state.pipelineReferencesReleased,
          shaderModuleReferencesReleased: state.shaderModuleReferencesReleased,
          samplerReferencesReleased: state.samplerReferencesReleased,
          bindGroupReferencesReleased: state.bindGroupReferencesReleased,
          warnings: [...state.cleanupWarnings],
        },
      };
    },
  };
  return platform;
}

const structuredCloneLike = value => {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(item => structuredCloneLike(item));
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      structuredCloneLike(item),
    ]),
  );
};

export async function prepareSunWebGpuImage(options = {}) {
  const platform = createSunWebGpuImagePlatform(options);
  await platform.prepare();
  return platform;
}
