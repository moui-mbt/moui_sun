// WebGPU platform calls for the bounded Sun geometry route.
//
// MoonBit validates and encodes scenes, owns route/fallback decisions, and
// checks readback parity. This module receives already-encoded scalar words
// from `sun_webgpu`, builds buffers and a WGSL geometry pipeline, submits two
// indexed draws, maps the rendered texture back, and presents those mapped
// pixels through the DOM Canvas2D context. It never uploads a CPU-rendered
// frame as an input texture.

export const STAGE_CODES = Object.freeze({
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
});

export const STAGE_NAMES = Object.freeze({
  0: null,
  [STAGE_CODES.navigatorGpu]: "navigator.gpu",
  [STAGE_CODES.requestAdapter]: "requestAdapter",
  [STAGE_CODES.requestDevice]: "requestDevice",
  [STAGE_CODES.queue]: "queue",
  [STAGE_CODES.buffer]: "buffer",
  [STAGE_CODES.texture]: "texture",
  [STAGE_CODES.shader]: "shader",
  [STAGE_CODES.pipeline]: "pipeline",
  [STAGE_CODES.draw]: "draw",
  [STAGE_CODES.copy]: "copy",
  [STAGE_CODES.map]: "map",
  [STAGE_CODES.readback]: "readback",
  [STAGE_CODES.checksum]: "checksum",
  [STAGE_CODES.present]: "present",
  [STAGE_CODES.fallbackPresent]: "fallbackPresent",
  [STAGE_CODES.sceneValidation]: "sceneValidation",
  [STAGE_CODES.encoding]: "encoding",
  [STAGE_CODES.cpuReference]: "cpuReference",
});

export const GEOMETRY_WIDTH = 64;
export const GEOMETRY_HEIGHT = 48;
export const GEOMETRY_PIXEL_COUNT = GEOMETRY_WIDTH * GEOMETRY_HEIGHT;
export const GEOMETRY_RGBA_BYTE_COUNT = GEOMETRY_PIXEL_COUNT * 4;
export const GEOMETRY_ROW_BYTES = GEOMETRY_WIDTH * 4;
export const VERTEX_STRIDE_BYTES = 64;
export const VERTEX_COUNT = 8;
export const INDEX_COUNT = 12;
export const DRAW_COUNT = 2;

export const VERTEX_BUFFER_USAGE = 0x00000020 | 0x00000008; // VERTEX_BUFFER | COPY_DST
export const INDEX_BUFFER_USAGE = 0x00000010 | 0x00000008; // INDEX_BUFFER | COPY_DST
export const OUTPUT_TEXTURE_USAGE = 0x00000010 | 0x00000001; // RENDER_ATTACHMENT | COPY_SRC
export const READBACK_BUFFER_USAGE = 0x00000001 | 0x00000008; // MAP_READ | COPY_DST
export const MAP_MODE_READ = 1;

export const VERTEX_ATTRIBUTES = Object.freeze([
  Object.freeze({ shaderLocation: 0, format: "float32x2", offset: 0 }),
  Object.freeze({ shaderLocation: 1, format: "float32x4", offset: 8 }),
  Object.freeze({ shaderLocation: 2, format: "float32x4", offset: 24 }),
  Object.freeze({ shaderLocation: 3, format: "float32x4", offset: 40 }),
  Object.freeze({ shaderLocation: 4, format: "float32x2", offset: 56 }),
]);

export const EVIDENCE_BOUNDARY =
  "webgpu-swiftshader-software-adapter-sun-geometry-rect-linear-gradient-not-hardware-gpu-not-physical-browser-L3-not-full-renderer-not-timing";

export const PRESENT_ROUTE =
  "SunWebGpuGeometryRenderer -> vertex/index GPU buffers -> WGSL geometry draw -> offscreen rgba8unorm -> copyTextureToBuffer/mapAsync -> DOM Canvas2D putImageData/getImageData";

export const PLATFORM_ROUTE =
  "WebGpuGeometrySession -> sun_webgpu scalar bridge -> SunWebGpuPlatform";

export const REQUIRED_WEBGPU_LAUNCH_ARGS = Object.freeze([
  "--enable-unsafe-swiftshader",
  "--enable-unsafe-webgpu",
  "--use-angle=swiftshader",
  "--use-vulkan=swiftshader",
  "--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan,WebGPU",
  "--disable-vulkan-surface",
]);

export const SYSTEM_BROWSER_CANDIDATES = Object.freeze([
  "google-chrome",
  "google-chrome-stable",
  "chromium",
  "chromium-browser",
  "chrome",
]);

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

const describeFailure = (code, reason) => ({
  ok: false,
  stage: STAGE_NAMES[code],
  stageCode: code,
  reason,
});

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

const resolveCanvas = options => {
  if (options.canvas) return options.canvas;
  if (typeof document !== "undefined") {
    const id = options.canvasId ?? "sun-wasm-webgpu-geometry";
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

const initialCounters = () => ({
  bufferCreates: 0,
  writeBufferCalls: 0,
  textureCreates: 0,
  shaderModulesCreated: 0,
  renderPipelinesCreated: 0,
  renderPasses: 0,
  drawCalls: 0,
  copyOperations: 0,
  submittedCommandBuffers: 0,
  mapCalls: 0,
  readbackBytesRead: 0,
  presentCalls: 0,
  textureUploadCalls: 0,
  cpuFrameTextureUploads: 0,
  cleanupCalls: 0,
  destroyedBuffers: 0,
  destroyedTextures: 0,
  destroyedDevices: 0,
});

export function createSunWebGpuPlatform(options = {}) {
  const counters = initialCounters();
  const state = {
    options,
    gpu: options.gpu ?? null,
    device: null,
    queue: null,
    adapter: null,
    attempts: [],
    canvas: null,
    statusCode: STAGE_CODES.none,
    failureReason: "",
    shaderSource: options.shaderSource ?? null,
    scene: null,
    vertices: null,
    indices: null,
    draws: null,
    vertexWordsWritten: 0,
    indexWordsWritten: 0,
    drawsWritten: 0,
    buffers: null,
    texture: null,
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
    warnings: [],
    cleanupWarnings: [],
    presentContext: null,
  };

  const failAt = (code, reason) => {
    state.statusCode = code;
    if (state.statusCode !== STAGE_CODES.none) {
      state.failureReason = reason;
    }
    return code;
  };

  const clearTransientFailure = () => {
    state.statusCode = STAGE_CODES.none;
    state.failureReason = "";
  };

  const requireReady = code => {
    if (state.statusCode === STAGE_CODES.none) return STAGE_CODES.none;
    return state.statusCode || code;
  };

  const pushValidationScope = stageCode => {
    if (typeof state.device?.pushErrorScope !== "function" ||
        typeof state.device?.popErrorScope !== "function") {
      failAt(STAGE_CODES.pipeline, `${STAGE_NAMES[stageCode]} validation error scopes are unavailable`);
      return false;
    }
    try {
      state.device.pushErrorScope("validation");
      return true;
    } catch (error) {
      failAt(stageCode, `${STAGE_NAMES[stageCode]} error scope push threw: ${errorText(error)}`);
      return false;
    }
  };

  const popValidationScope = stageCode => {
    try {
      const promise = state.device.popErrorScope();
      state.validationChecks.push({ stageCode, promise });
      return true;
    } catch (error) {
      failAt(stageCode, `${STAGE_NAMES[stageCode]} error scope pop threw: ${errorText(error)}`);
      return false;
    }
  };

  const prepare = async () => {
    state.canvas = resolveCanvas(options);
    const gpu = options.gpu ??
      (typeof navigator !== "undefined" ? navigator.gpu : null);
    state.gpu = gpu;
    if (
      !gpu ||
      typeof gpu !== "object" ||
      typeof gpu.requestAdapter !== "function"
    ) {
      failAt(
        STAGE_CODES.navigatorGpu,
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
          STAGE_CODES.requestDevice,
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
          STAGE_CODES.requestDevice,
          `requestAdapter() returned an adapter but requestDevice() failed: ${deviceError ?? "device was null"}`,
        );
        return;
      }
      if (!device.queue) {
        state.device = device;
        failAt(
          STAGE_CODES.queue,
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
      STAGE_CODES.requestAdapter,
      "navigator.gpu is present but requestAdapter() returned null for both default and low-power preferences",
    );
  };

  const beginScene = (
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
  ) => {
    if (state.statusCode !== STAGE_CODES.none) return state.statusCode;
    if (
      !Number.isInteger(width) ||
      width !== GEOMETRY_WIDTH ||
      !Number.isInteger(height) ||
      height !== GEOMETRY_HEIGHT ||
      !Number.isInteger(vertexCount) ||
      vertexCount <= 0 ||
      !Number.isInteger(indexCount) ||
      indexCount <= 0 ||
      vertexStrideBytes !== VERTEX_STRIDE_BYTES ||
      indexFormatU32 !== 1 ||
      !Number.isInteger(drawCount) ||
      drawCount <= 0 ||
      drawCount > 16
    ) {
      return failAt(
        STAGE_CODES.buffer,
        "encoded geometry header does not match the platform buffer contract",
      );
    }
    state.scene = { width, height, background: [bgR, bgG, bgB, bgA] };
    state.vertices = new Uint8Array(vertexCount * vertexStrideBytes);
    state.indices = new Uint8Array(indexCount * 4);
    state.draws = new Array(drawCount);
    state.vertexWordsWritten = 0;
    state.indexWordsWritten = 0;
    state.drawsWritten = 0;
    return STAGE_CODES.none;
  };

  const writeLittleEndianWord = (bytes, wordIndex, word) => {
    const offset = wordIndex * 4;
    const value = word >>> 0;
    bytes[offset] = value & 0xff;
    bytes[offset + 1] = (value >>> 8) & 0xff;
    bytes[offset + 2] = (value >>> 16) & 0xff;
    bytes[offset + 3] = (value >>> 24) & 0xff;
  };

  const writeVertexWord = (wordIndex, word) => {
    if (state.statusCode !== STAGE_CODES.none || !state.vertices) {
      return state.statusCode;
    }
    if (
      !Number.isInteger(wordIndex) ||
      wordIndex !== state.vertexWordsWritten ||
      wordIndex < 0 ||
      (wordIndex + 1) * 4 > state.vertices.length
    ) {
      return failAt(
        STAGE_CODES.buffer,
        "vertex word offset is not the next word in the encoded vertex buffer",
      );
    }
    writeLittleEndianWord(state.vertices, wordIndex, word);
    state.vertexWordsWritten += 1;
    return STAGE_CODES.none;
  };

  const writeIndexWord = (wordIndex, word) => {
    if (state.statusCode !== STAGE_CODES.none || !state.indices) {
      return state.statusCode;
    }
    if (
      !Number.isInteger(wordIndex) ||
      wordIndex !== state.indexWordsWritten ||
      wordIndex < 0 ||
      (wordIndex + 1) * 4 > state.indices.length
    ) {
      return failAt(
        STAGE_CODES.buffer,
        "index word offset is not the next word in the encoded index buffer",
      );
    }
    writeLittleEndianWord(state.indices, wordIndex, word);
    state.indexWordsWritten += 1;
    return STAGE_CODES.none;
  };

  const setDraw = (drawIndex, firstIndex, indexCount) => {
    if (state.statusCode !== STAGE_CODES.none || !state.draws) {
      return state.statusCode;
    }
    if (
      !Number.isInteger(drawIndex) ||
      drawIndex !== state.drawsWritten ||
      drawIndex < 0 ||
      drawIndex >= state.draws.length ||
      !Number.isInteger(firstIndex) ||
      firstIndex < 0 ||
      !Number.isInteger(indexCount) ||
      indexCount <= 0
    ) {
      return failAt(
        STAGE_CODES.buffer,
        "draw call record does not match the encoded draw table",
      );
    }
    state.draws[drawIndex] = { firstIndex, indexCount };
    state.drawsWritten += 1;
    return STAGE_CODES.none;
  };

  const createBufferChecked = (descriptor, label) => {
    if (typeof state.device.createBuffer !== "function") {
      failAt(STAGE_CODES.buffer, `device.createBuffer is unavailable for ${label}`);
      return null;
    }
    try {
      const buffer = state.device.createBuffer(descriptor);
      counters.bufferCreates += 1;
      if (!buffer) {
        failAt(STAGE_CODES.buffer, `device.createBuffer returned null for ${label}`);
      }
      return buffer;
    } catch (error) {
      failAt(STAGE_CODES.buffer, `device.createBuffer threw for ${label}: ${errorText(error)}`);
      return null;
    }
  };

  const submitScene = () => {
    if (state.statusCode !== STAGE_CODES.none) return state.statusCode;
    if (state.submissionOpen || state.submittedCommandBuffer) {
      return failAt(STAGE_CODES.queue, "scene submission is already open or submitted");
    }
    if (
      !state.scene ||
      !state.vertices ||
      !state.indices ||
      !state.draws ||
      state.vertexWordsWritten * 4 !== state.vertices.length ||
      state.indexWordsWritten * 4 !== state.indices.length ||
      state.drawsWritten !== state.draws.length
    ) {
      return failAt(
        STAGE_CODES.buffer,
        "encoded vertex/index/draw tables are incomplete before platform submission",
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
      return failAt(STAGE_CODES.shader, "checked-in WGSL shader source is absent");
    }
    const vertexBuffer = createBufferChecked(
      {
        label: "sun-geometry-vertices",
        size: state.vertices.length,
        usage: VERTEX_BUFFER_USAGE,
      },
      "vertex buffer",
    );
    if (!vertexBuffer || state.statusCode !== STAGE_CODES.none) {
      state.buffers = { vertex: vertexBuffer };
      return state.statusCode || STAGE_CODES.buffer;
    }
    const indexBuffer = createBufferChecked(
      {
        label: "sun-geometry-indices",
        size: state.indices.length,
        usage: INDEX_BUFFER_USAGE,
      },
      "index buffer",
    );
    if (!indexBuffer || state.statusCode !== STAGE_CODES.none) {
      state.buffers = { vertex: vertexBuffer, index: indexBuffer };
      return state.statusCode || STAGE_CODES.buffer;
    }
    const readbackBuffer = createBufferChecked(
      {
        label: "sun-geometry-readback",
        size: GEOMETRY_RGBA_BYTE_COUNT,
        usage: READBACK_BUFFER_USAGE,
      },
      "readback buffer",
    );
    state.buffers = {
      vertex: vertexBuffer,
      index: indexBuffer,
      readback: readbackBuffer,
    };
    if (!readbackBuffer || state.statusCode !== STAGE_CODES.none) {
      return state.statusCode || STAGE_CODES.buffer;
    }
    if (typeof state.queue.writeBuffer !== "function") {
      return failAt(STAGE_CODES.buffer, "queue.writeBuffer is unavailable for geometry buffers");
    }
    try {
      state.queue.writeBuffer(vertexBuffer, 0, state.vertices);
      counters.writeBufferCalls += 1;
      state.queue.writeBuffer(indexBuffer, 0, state.indices);
      counters.writeBufferCalls += 1;
    } catch (error) {
      return failAt(STAGE_CODES.buffer, `queue.writeBuffer threw for geometry buffers: ${errorText(error)}`);
    }
    if (typeof state.device.createTexture !== "function") {
      return failAt(STAGE_CODES.texture, "device.createTexture is unavailable");
    }
    try {
      state.texture = state.device.createTexture({
        label: "sun-geometry-offscreen-rgba8unorm",
        size: [state.scene.width, state.scene.height, 1],
        format: "rgba8unorm",
        usage: OUTPUT_TEXTURE_USAGE,
      });
      counters.textureCreates += 1;
    } catch (error) {
      return failAt(STAGE_CODES.texture, `device.createTexture threw: ${errorText(error)}`);
    }
    if (!state.texture) {
      return failAt(STAGE_CODES.texture, "device.createTexture returned null");
    }
    if (typeof state.device.createShaderModule !== "function") {
      return failAt(STAGE_CODES.shader, "device.createShaderModule is unavailable");
    }
    try {
      state.shaderModule = state.device.createShaderModule({
        label: "sun-geometry-wgsl",
        code: shaderText,
      });
      counters.shaderModulesCreated += 1;
    } catch (error) {
      return failAt(STAGE_CODES.shader, `device.createShaderModule threw: ${errorText(error)}`);
    }
    if (!state.shaderModule) {
      return failAt(STAGE_CODES.shader, "device.createShaderModule returned null");
    }
    if (typeof state.shaderModule.getCompilationInfo !== "function") {
      return failAt(
        STAGE_CODES.shader,
        "shader module does not expose getCompilationInfo()",
      );
    }
    try {
      state.shaderCompilation = state.shaderModule.getCompilationInfo();
    } catch (error) {
      return failAt(STAGE_CODES.shader, `shader compilation verification threw: ${errorText(error)}`);
    }
    if (!pushValidationScope(STAGE_CODES.pipeline)) {
      return STAGE_CODES.pipeline;
    }
    if (typeof state.device.createRenderPipeline !== "function") {
      return failAt(STAGE_CODES.pipeline, "device.createRenderPipeline is unavailable");
    }
    try {
      state.pipeline = state.device.createRenderPipeline({
        label: "sun-geometry-rect-linear-gradient",
        layout: "auto",
        vertex: {
          module: state.shaderModule,
          entryPoint: "vertex_main",
          buffers: [
            {
              arrayStride: VERTEX_STRIDE_BYTES,
              stepMode: "vertex",
              attributes: VERTEX_ATTRIBUTES.map(attribute => ({ ...attribute })),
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
      return failAt(STAGE_CODES.pipeline, `device.createRenderPipeline threw: ${errorText(error)}`);
    }
    if (!state.pipeline) {
      return failAt(STAGE_CODES.pipeline, "device.createRenderPipeline returned null");
    }
    if (!popValidationScope(STAGE_CODES.pipeline)) return STAGE_CODES.pipeline;
    if (typeof state.device.createCommandEncoder !== "function") {
      return failAt(STAGE_CODES.draw, "device.createCommandEncoder is unavailable");
    }
    try {
      state.encoder = state.device.createCommandEncoder({
        label: "sun-geometry-command-encoder",
      });
    } catch (error) {
      return failAt(STAGE_CODES.draw, `device.createCommandEncoder threw: ${errorText(error)}`);
    }
    if (!state.encoder) {
      return failAt(STAGE_CODES.draw, "device.createCommandEncoder returned null");
    }
    if (!pushValidationScope(STAGE_CODES.draw)) return STAGE_CODES.draw;
    const background = state.scene.background.map(value => value / 255);
    try {
      const renderPass = state.encoder.beginRenderPass({
        label: "sun-geometry-render-pass",
        colorAttachments: [
          {
            view: state.texture.createView(),
            clearValue: { r: background[0], g: background[1], b: background[2], a: background[3] },
            loadOp: "clear",
            storeOp: "store",
          },
        ],
      });
      if (!renderPass) throw new Error("beginRenderPass returned null");
      counters.renderPasses += 1;
      renderPass.setPipeline(state.pipeline);
      renderPass.setVertexBuffer(0, vertexBuffer);
      renderPass.setIndexBuffer(indexBuffer, "uint32");
      for (const draw of state.draws) {
        renderPass.drawIndexed(draw.indexCount, 1, draw.firstIndex, 0, 0);
        counters.drawCalls += 1;
      }
      renderPass.end();
    } catch (error) {
      return failAt(STAGE_CODES.draw, `GPU geometry draw encoding threw: ${errorText(error)}`);
    }
    if (!popValidationScope(STAGE_CODES.draw)) return STAGE_CODES.draw;
    if (!pushValidationScope(STAGE_CODES.copy)) return STAGE_CODES.copy;
    try {
      state.encoder.copyTextureToBuffer(
        { texture: state.texture },
        {
          buffer: readbackBuffer,
          offset: 0,
          bytesPerRow: GEOMETRY_ROW_BYTES,
          rowsPerImage: GEOMETRY_HEIGHT,
        },
        [GEOMETRY_WIDTH, GEOMETRY_HEIGHT, 1],
      );
      counters.copyOperations += 1;
    } catch (error) {
      return failAt(STAGE_CODES.copy, `copyTextureToBuffer threw: ${errorText(error)}`);
    }
    if (!popValidationScope(STAGE_CODES.copy)) return STAGE_CODES.copy;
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
      return failAt(STAGE_CODES.queue, `queue submission threw: ${errorText(error)}`);
    }
    return STAGE_CODES.none;
  };

  const finalizeSubmission = async () => {
    if (state.statusCode !== STAGE_CODES.none) {
      return describeFailure(state.statusCode, state.failureReason);
    }
    if (!state.submittedCommandBuffer) {
      return describeFailure(
        STAGE_CODES.queue,
        "no command buffer was submitted for geometry rendering",
      );
    }
    let compilationInfo;
    try {
      compilationInfo = await state.shaderCompilation;
    } catch (error) {
      failAt(STAGE_CODES.shader, `shader compilation verification rejected: ${errorText(error)}`);
      return describeFailure(state.statusCode, state.failureReason);
    }
    if (!isRecord(compilationInfo) || !Array.isArray(compilationInfo.messages)) {
      failAt(STAGE_CODES.shader, "shader compilation verification returned no messages array");
      return describeFailure(state.statusCode, state.failureReason);
    }
    const compilationErrors = compilationInfo.messages.filter(
      message => message?.type === "error",
    );
    if (compilationErrors.length > 0) {
      failAt(
        STAGE_CODES.shader,
        `WGSL compilation reported errors: ${compilationErrors.map(message => message.message).join("; ")}`,
      );
      return describeFailure(state.statusCode, state.failureReason);
    }
    try {
      if (typeof state.queue.onSubmittedWorkDone === "function") {
        await state.queue.onSubmittedWorkDone();
      }
    } catch (error) {
      failAt(STAGE_CODES.queue, `queue.onSubmittedWorkDone rejected: ${errorText(error)}`);
      return describeFailure(state.statusCode, state.failureReason);
    }
    for (const check of state.validationChecks) {
      let error = null;
      try {
        error = await check.promise;
      } catch (rejection) {
        failAt(check.stageCode, `${STAGE_NAMES[check.stageCode]} validation scope rejected: ${errorText(rejection)}`);
        return describeFailure(state.statusCode, state.failureReason);
      }
      if (error) {
        failAt(
          check.stageCode,
          `${STAGE_NAMES[check.stageCode]} validation error: ${errorText(error)}`,
        );
        return describeFailure(state.statusCode, state.failureReason);
      }
    }
    return { ok: true };
  };

  const mapReadback = async () => {
    if (state.statusCode !== STAGE_CODES.none) {
      return describeFailure(state.statusCode, state.failureReason);
    }
    if (!state.submittedCommandBuffer || !state.buffers?.readback) {
      return describeFailure(STAGE_CODES.map, "readback buffer is absent");
    }
    const buffer = state.buffers.readback;
    let mapped = false;
    try {
      if (typeof buffer.mapAsync !== "function") {
        throw new Error("readback buffer.mapAsync is unavailable");
      }
      counters.mapCalls += 1;
      await buffer.mapAsync(MAP_MODE_READ, 0, GEOMETRY_RGBA_BYTE_COUNT);
      mapped = true;
      if (typeof buffer.getMappedRange !== "function") {
        throw new Error("readback buffer.getMappedRange is unavailable");
      }
      const mappedRange = buffer.getMappedRange(0, GEOMETRY_RGBA_BYTE_COUNT);
      if (!mappedRange) throw new Error("getMappedRange returned null");
      const bytes = normalizeBytes(mappedRange);
      if (!bytes || bytes.length !== GEOMETRY_RGBA_BYTE_COUNT) {
        throw new Error(
          `mapped readback must be ${GEOMETRY_RGBA_BYTE_COUNT} bytes, got ${bytes?.length ?? 0}`,
        );
      }
      state.mappedBytes = Uint8Array.from(bytes);
      counters.readbackBytesRead += state.mappedBytes.length;
      if (typeof buffer.unmap !== "function") {
        throw new Error("readback buffer.unmap is unavailable");
      }
      buffer.unmap();
      mapped = false;
    } catch (error) {
      const code = /getMappedRange|unmap|mapped/i.test(errorText(error))
        ? STAGE_CODES.readback
        : STAGE_CODES.map;
      failAt(code, `${STAGE_NAMES[code]} failed: ${errorText(error)}`);
      return describeFailure(code, state.failureReason);
    } finally {
      if (mapped) {
        try {
          if (typeof buffer.unmap === "function") buffer.unmap();
        } catch (error) {
          state.warnings.push(`readback unmap failed: ${errorText(error)}`);
        }
      }
    }
    return { ok: true, bytes: state.mappedBytes };
  };

  const presentReadback = () => {
    if (state.statusCode !== STAGE_CODES.none) return state.statusCode;
    if (
      !state.mappedBytes ||
      state.mappedBytes.length !== GEOMETRY_RGBA_BYTE_COUNT ||
      !state.scene ||
      !state.canvas
    ) {
      return failAt(STAGE_CODES.present, "mapped GPU readback or real DOM canvas is absent");
    }
    if (typeof state.canvas.getContext !== "function") {
      return failAt(STAGE_CODES.present, "canvas does not expose getContext('2d')");
    }
    let context;
    try {
      context = state.canvas.getContext("2d");
    } catch (error) {
      return failAt(STAGE_CODES.present, `canvas.getContext('2d') threw: ${errorText(error)}`);
    }
    if (!context || typeof context.putImageData !== "function") {
      return failAt(STAGE_CODES.present, "canvas does not expose a Canvas2D putImageData context");
    }
    try {
      state.canvas.width = state.scene.width;
      state.canvas.height = state.scene.height;
      const imageData = options.createImageData
        ? options.createImageData(state.mappedBytes, state.scene.width, state.scene.height)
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
      return failAt(STAGE_CODES.present, `DOM canvas presentation threw: ${errorText(error)}`);
    }
    return STAGE_CODES.none;
  };

  const cleanup = () => {
    if (state.cleanupDone) return STAGE_CODES.none;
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
        state.cleanupWarnings.push(`destroy failed: ${errorText(error)}`);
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
    if (destroy(state.texture)) counters.destroyedTextures += 1;
    state.pipelineReferencesReleased = state.pipeline !== null;
    state.shaderModuleReferencesReleased = state.shaderModule !== null;
    state.pipeline = null;
    state.shaderModule = null;
    state.encoder = null;
    state.buffers = null;
    state.texture = null;
    const device = state.device;
    state.device = null;
    state.queue = null;
    state.adapter = null;
    if (destroy(device)) counters.destroyedDevices += 1;
    return STAGE_CODES.none;
  };

  const imports = Object.freeze({
    status() {
      return state.statusCode;
    },
    begin_scene(...args) {
      return beginScene(...args);
    },
    write_vertex_word(wordIndex, word) {
      return writeVertexWord(wordIndex, word);
    },
    write_index_word(wordIndex, word) {
      return writeIndexWord(wordIndex, word);
    },
    set_draw(drawIndex, firstIndex, indexCount) {
      return setDraw(drawIndex, firstIndex, indexCount);
    },
    submit_scene() {
      return submitScene();
    },
    present_readback() {
      return presentReadback();
    },
    cleanup() {
      return cleanup();
    },
    image_begin_scene() {
      return STAGE_CODES.sceneValidation;
    },
    image_write_vertex_word() {
      return STAGE_CODES.sceneValidation;
    },
    image_write_index_word() {
      return STAGE_CODES.sceneValidation;
    },
    image_write_texture_word() {
      return STAGE_CODES.sceneValidation;
    },
    image_set_draw() {
      return STAGE_CODES.sceneValidation;
    },
    image_submit_scene() {
      return STAGE_CODES.sceneValidation;
    },
    image_present_readback() {
      return STAGE_CODES.sceneValidation;
    },
    image_cleanup() {
      return STAGE_CODES.sceneValidation;
    },
  });

  const platform = {
    imports,
    prepare,
    finalizeSubmission,
    mapReadback,
    cleanup,
    stageName(code = state.statusCode) {
      return STAGE_NAMES[code] ?? `unknown-stage-${code}`;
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
      return {
        route: PLATFORM_ROUTE,
        shader: {
          source: "moui_sun_renderer/web/webgpu/geometry.wgsl",
          entryPoints: ["vertex_main", "fragment_main"],
          geometryShaderUsesVertexIndexBuffers: true,
          fullscreenQuadShader: false,
          textureLoadCalls: 0,
          cpuFrameTextureUpload: false,
        },
        buffers: {
          vertex: {
            byteLength: vertexBytes,
            usage: VERTEX_BUFFER_USAGE,
            stride: VERTEX_STRIDE_BYTES,
            attributes: VERTEX_ATTRIBUTES.map(attribute => ({ ...attribute })),
            writeBufferCalls: vertexBytes > 0 ? 1 : 0,
          },
          index: {
            byteLength: indexBytes,
            usage: INDEX_BUFFER_USAGE,
            format: "uint32",
            writeBufferCalls: indexBytes > 0 ? 1 : 0,
          },
          readback: {
            byteLength: GEOMETRY_RGBA_BYTE_COUNT,
            usage: READBACK_BUFFER_USAGE,
          },
        },
        texture: {
          width: state.scene?.width ?? null,
          height: state.scene?.height ?? null,
          format: "rgba8unorm",
          usage: OUTPUT_TEXTURE_USAGE,
          textureUploadCalls: counters.textureUploadCalls,
          cpuFrameTextureUploads: counters.cpuFrameTextureUploads,
          writeTextureCalls: 0,
          textureLoadCalls: 0,
          inputTextureUploaded: false,
          cpuFrameTextureUpload: false,
        },
        render: {
          renderPasses: counters.renderPasses,
          drawCalls: counters.drawCalls,
          drawIndexedCalls: counters.drawCalls,
          geometryOnly: true,
          fullscreenQuad: false,
          texelSource: "vertex-index-rasterized-geometry",
          vertexCount: state.vertices ? state.vertices.length / VERTEX_STRIDE_BYTES : 0,
          indexCount: state.indices ? state.indices.length / 4 : 0,
          draws: state.draws ? state.draws.map(draw => draw ? { ...draw } : null) : [],
          clearBackground: state.scene?.background ?? null,
        },
        copy: {
          copyOperations: counters.copyOperations,
          bytesPerRow: GEOMETRY_ROW_BYTES,
          rowsPerImage: GEOMETRY_HEIGHT,
          bufferSize: GEOMETRY_RGBA_BYTE_COUNT,
          bufferUsage: READBACK_BUFFER_USAGE,
        },
        readback: {
          mapped: state.mappedBytes !== null,
          bytesRead: counters.readbackBytesRead,
          byteLength: GEOMETRY_RGBA_BYTE_COUNT,
          mapCalls: counters.mapCalls,
        },
        presentation: {
          route: "DOM Canvas2D putImageData from mapped WebGPU geometry readback",
          presentCalls: counters.presentCalls,
          domCanvas: Boolean(
            (typeof HTMLCanvasElement !== "undefined" &&
              state.canvas instanceof HTMLCanvasElement) ||
            state.canvas?.domCanvas === true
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
    Object.entries(value).map(([key, item]) => [key, structuredCloneLike(item)]),
  );
};

export async function prepareSunWebGpuGeometry(options = {}) {
  const platform = createSunWebGpuPlatform(options);
  await platform.prepare();
  return platform;
}
