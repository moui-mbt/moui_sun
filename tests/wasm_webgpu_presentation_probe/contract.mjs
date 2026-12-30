// Shared constants and fail-closed transfer helpers for the bounded
// WebGPU presentation probe. This module is pure: it does not read the DOM,
// navigator.gpu, or create an adapter/device of its own.

export const SCENE_WIDTH = 96;
export const SCENE_HEIGHT = 64;
export const PIXEL_COUNT = SCENE_WIDTH * SCENE_HEIGHT;
export const RGBA_BYTE_COUNT = PIXEL_COUNT * 4;
export const SOURCE_ROW_BYTES = SCENE_WIDTH * 4;
export const ROW_STRIDE_BYTES = 512;
export const PADDING_BYTES_PER_ROW = ROW_STRIDE_BYTES - SOURCE_ROW_BYTES;
export const PADDED_ROW_COUNT = SCENE_HEIGHT;
export const PADDED_BYTE_COUNT = ROW_STRIDE_BYTES * SCENE_HEIGHT;
export const EXPECTED_SCENE_CHECKSUM = "2412021406753178770";
export const EVIDENCE_BOUNDARY =
  "webgpu-presentation-headless-swiftshader-vulkan-software-adapter-sun-wasm-cpu-frame-not-hardware-gpu-not-physical-browser-L3-not-full-webgpu-renderer";
export const SCENE_LABEL = "rect+rounded_rect+linear_gradient+rgba_image+text";
export const PRESENTER_ROUTE =
  "WebHostSurface -> WebCpuRenderer -> Canvas2D putImageData/getImageData -> WebGPU writeTexture/fullscreen-quad/readback";

export const INPUT_TEXTURE_USAGE = 0x00000002 | 0x00000004; // COPY_DST | TEXTURE_BINDING
export const OUTPUT_TEXTURE_USAGE = 0x00000010 | 0x00000001; // RENDER_ATTACHMENT | COPY_SRC
export const READBACK_BUFFER_USAGE = 0x00000001 | 0x00000008; // MAP_READ | COPY_DST
export const MAP_MODE_READ = 1;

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

export const UNAVAILABLE_STAGES = Object.freeze([
  "navigator.gpu",
  "requestAdapter",
  "requestDevice",
  "queue",
  "textureUpload",
  "shader",
  "pipeline",
  "render",
  "copy",
  "map",
  "readback",
  "checksum",
]);

export const CLAIM_SCOPE =
  "bounded-webgpu-presentation-readback-of-sun-wasm-cpu-frame";

export const CLAIM_FIELDS = Object.freeze({
  fullSunWebgpuRendering: false,
  hardwareGpu: false,
  physicalBrowserL3: false,
  timing: false,
  parity: false,
  superiority: false,
  gatePass: false,
});

export const WGSL_SHADER = `@group(0) @binding(0) var source_texture: texture_2d<f32>;

@vertex
fn vertex_main(@builtin(vertex_index) index: u32) -> @builtin(position) vec4<f32> {
  var positions = array<vec2<f32>, 6>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>(1.0, -1.0),
    vec2<f32>(-1.0, 1.0),
    vec2<f32>(-1.0, 1.0),
    vec2<f32>(1.0, -1.0),
    vec2<f32>(1.0, 1.0),
  );
  return vec4<f32>(positions[index], 0.0, 1.0);
}

@fragment
fn fragment_main(@builtin(position) position: vec4<f32>) -> @location(0) vec4<f32> {
  let texel = textureLoad(
    source_texture,
    vec2<i32>(i32(floor(position.x)), i32(floor(position.y))),
    0,
  );
  return texel;
}
`;

export const bytesToBase64 = bytes => {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
};

export const decodeCanonicalBase64 = encoded => {
  if (typeof encoded !== "string" || encoded.length === 0) return null;
  let decoded;
  try {
    decoded = atob(encoded);
  } catch {
    return null;
  }
  const bytes = Uint8Array.from(decoded, character => character.charCodeAt(0));
  if (bytesToBase64(bytes) !== encoded) return null;
  return bytes;
};

export const fnv1a64 = bytes => {
  let hash = 0xcbf29ce484222325n;
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return hash.toString();
};

export const normalizeByteInput = data => {
  if (data instanceof Uint8Array) {
    return Uint8Array.from(data);
  }
  if (data instanceof ArrayBuffer) {
    return Uint8Array.from(new Uint8Array(data));
  }
  if (ArrayBuffer.isView(data)) {
    return Uint8Array.from(
      new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
    );
  }
  if (Array.isArray(data)) {
    return Uint8Array.from(data);
  }
  return null;
};

const layoutOptions = options => ({
  width: options?.width ?? SCENE_WIDTH,
  height: options?.height ?? SCENE_HEIGHT,
  rowStrideBytes: options?.rowStrideBytes ?? ROW_STRIDE_BYTES,
  paddingByte: options?.paddingByte ?? 0,
});

const validateLayout = (width, height, rowStrideBytes) => {
  if (
    !Number.isInteger(width) ||
    width <= 0 ||
    !Number.isInteger(height) ||
    height <= 0
  ) {
    throw new Error("frame width and height must be positive integers");
  }
  const sourceRowBytes = width * 4;
  if (
    !Number.isInteger(rowStrideBytes) ||
    rowStrideBytes < sourceRowBytes ||
    rowStrideBytes % 256 !== 0
  ) {
    throw new Error(
      `row stride ${rowStrideBytes} must be at least ${sourceRowBytes} bytes and 256-byte aligned`,
    );
  }
  return sourceRowBytes;
};

export const padRgbaRows = (frameBytes, options = {}) => {
  const bytes = normalizeByteInput(frameBytes);
  if (!bytes) throw new Error("RGBA frame input must be byte-like");
  const { width, height, rowStrideBytes, paddingByte } = layoutOptions(options);
  const sourceRowBytes = validateLayout(width, height, rowStrideBytes);
  if (
    !Number.isInteger(paddingByte) ||
    paddingByte < 0 ||
    paddingByte > 255
  ) {
    throw new Error("paddingByte must be an integer in 0..255");
  }
  const expectedSourceBytes = sourceRowBytes * height;
  if (bytes.length !== expectedSourceBytes) {
    throw new Error(
      `${width}x${height} RGBA frame must be ${expectedSourceBytes} bytes, got ${bytes.length}`,
    );
  }
  const padded = new Uint8Array(rowStrideBytes * height);
  if (paddingByte !== 0) padded.fill(paddingByte);
  for (let row = 0; row < height; row += 1) {
    padded.set(
      bytes.subarray(row * sourceRowBytes, (row + 1) * sourceRowBytes),
      row * rowStrideBytes,
    );
  }
  return padded;
};

export const stripPaddedRgbaRows = (paddedBytes, options = {}) => {
  const bytes = normalizeByteInput(paddedBytes);
  if (!bytes) throw new Error("padded readback input must be byte-like");
  const { width, height, rowStrideBytes } = layoutOptions(options);
  const sourceRowBytes = validateLayout(width, height, rowStrideBytes);
  const expectedPaddedBytes = rowStrideBytes * height;
  if (bytes.length !== expectedPaddedBytes) {
    throw new Error(
      `padded readback must be ${expectedPaddedBytes} bytes, got ${bytes.length}`,
    );
  }
  const stripped = new Uint8Array(sourceRowBytes * height);
  for (let row = 0; row < height; row += 1) {
    stripped.set(
      bytes.subarray(row * rowStrideBytes, row * rowStrideBytes + sourceRowBytes),
      row * sourceRowBytes,
    );
  }
  return stripped;
};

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

export const inspectAdapter = async adapter => {
  let info = null;
  let infoSource = null;
  let infoError = null;
  if (adapter.info) {
    info = adapter.info;
    infoSource = "adapter.info";
  }
  try {
    if (!info && typeof adapter.requestAdapterInfo === "function") {
      info = await adapter.requestAdapterInfo();
      if (info) infoSource = "requestAdapterInfo";
    }
  } catch (error) {
    infoError = String(error?.stack ?? error);
  }
  const fallbackAdapter =
    typeof adapter.isFallbackAdapter === "boolean"
      ? adapter.isFallbackAdapter
      : typeof info?.isFallbackAdapter === "boolean"
        ? info.isFallbackAdapter
        : false;
  const limits = adapter.limits ?? {};
  const limitKeys = new Set(Object.keys(limits));
  for (const key of KNOWN_ADAPTER_LIMITS) {
    if (key in limits) limitKeys.add(key);
  }
  return {
    found: true,
    isFallbackAdapter: fallbackAdapter,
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

const requestDeviceFromAdapter = async adapter => {
  const adapterData = await inspectAdapter(adapter);
  let device = null;
  let deviceError = null;
  if (typeof adapter.requestDevice !== "function") {
    deviceError = "adapter.requestDevice is not a function";
  } else {
    try {
      device = await adapter.requestDevice();
    } catch (error) {
      deviceError = String(error?.stack ?? error);
    }
  }
  return { adapterData, device, deviceError };
};

export const acquireWebGpuDevice = async ({ gpu, page }) => {
  if (
    !gpu ||
    typeof gpu !== "object" ||
    typeof gpu.requestAdapter !== "function"
  ) {
    return {
      ok: false,
      stage: "navigator.gpu",
      reason:
        "navigator.gpu is absent or does not expose requestAdapter(), so no real adapter/device was requested",
      page,
    };
  }
  const attempts = [];
  for (const powerPreference of ["default", "low-power"]) {
    let adapter = null;
    let error = null;
    try {
      adapter = await gpu.requestAdapter(
        powerPreference === "default" ? undefined : { powerPreference },
      );
    } catch (candidateError) {
      error = String(candidateError?.stack ?? candidateError);
    }
    attempts.push({
      powerPreference,
      adapterFound: adapter !== null && adapter !== undefined,
      error,
    });
    if (!adapter) continue;

    const { adapterData, device, deviceError } =
      await requestDeviceFromAdapter(adapter);
    if (!device) {
      return {
        ok: false,
        stage: "requestDevice",
        reason: `requestAdapter() returned an adapter but requestDevice() failed: ${deviceError ?? "device was null"}`,
        page,
        attempts,
        adapter: adapterData,
      };
    }
    if (!device.queue) {
      return {
        ok: false,
        stage: "queue",
        reason:
          "requestDevice() returned a device but device.queue is absent, so no queue writeTexture/presentation step can run",
        page,
        attempts,
        adapter: adapterData,
        device: { present: true, queuePresent: false },
      };
    }
    return {
      ok: true,
      page,
      attempts,
      adapter: adapterData,
      device,
      deviceSummary: { present: true, queuePresent: true },
    };
  }
  return {
    ok: false,
    stage: "requestAdapter",
    reason:
      "navigator.gpu is present but requestAdapter() returned null for both default and low-power preferences (no adapter in this headless environment)",
    page,
    attempts,
  };
};

const failure = (stage, reason) => ({ ok: false, stage, reason });

const mapFailureStage = (error, operation) => {
  const text = `${operation ?? ""} ${error?.message ?? error ?? ""}`;
  if (/copyTextureToBuffer|copy/i.test(text)) return "copy";
  if (/mapAsync|getMappedRange|unmap|mapped/i.test(text)) return "map";
  if (/pipeline|shader module|compilation/i.test(text)) return "pipeline";
  if (/textureLoad|draw|render pass|viewport|color attachment/i.test(text)) {
    return "render";
  }
  return "render";
};

export const runPresentationTransfer = async ({
  device,
  cpuFrameBytes,
  expectedChecksum = EXPECTED_SCENE_CHECKSUM,
} = {}) => {
  if (!device) {
    return failure("requestDevice", "presentation transfer requires a real GPUDevice");
  }
  if (!device.queue) {
    return failure("queue", "device.queue is absent, so writeTexture cannot be called");
  }
  const queue = device.queue;

  const cpuBytes = normalizeByteInput(cpuFrameBytes);
  if (!cpuBytes || cpuBytes.length !== RGBA_BYTE_COUNT) {
    return failure(
      "readback",
      `Sun CPU frame must contain ${RGBA_BYTE_COUNT} unpadded RGBA bytes, got ${cpuBytes?.length ?? 0}`,
    );
  }
  const cpuChecksum = fnv1a64(cpuBytes);
  if (cpuChecksum !== expectedChecksum) {
    return failure(
      "checksum",
      `Sun CPU frame checksum ${cpuChecksum} does not equal the expected baseline ${expectedChecksum}`,
    );
  }

  if (typeof device.createTexture !== "function") {
    return failure("textureUpload", "device.createTexture is not a function");
  }
  if (typeof queue.writeTexture !== "function") {
    return failure("textureUpload", "device.queue.writeTexture is not a function");
  }
  let paddedUploadBytes;
  try {
    paddedUploadBytes = padRgbaRows(cpuBytes);
  } catch (error) {
    return failure("textureUpload", `row padding failed: ${error.message}`);
  }
  let inputTexture = null;
  try {
    inputTexture = device.createTexture({
      label: "sun-cpu-frame-upload",
      size: [SCENE_WIDTH, SCENE_HEIGHT],
      format: "rgba8unorm",
      usage: INPUT_TEXTURE_USAGE,
    });
  } catch (error) {
    return failure(
      "textureUpload",
      `device.createTexture threw for the upload texture: ${error.message}`,
    );
  }
  if (!inputTexture) {
    return failure("textureUpload", "device.createTexture returned null for the upload texture");
  }
  try {
    queue.writeTexture(
      { texture: inputTexture },
      paddedUploadBytes,
      {
        offset: 0,
        bytesPerRow: ROW_STRIDE_BYTES,
        rowsPerImage: PADDED_ROW_COUNT,
      },
      [SCENE_WIDTH, SCENE_HEIGHT, 1],
    );
  } catch (error) {
    return failure("textureUpload", `queue.writeTexture threw: ${error.message}`);
  }

  if (typeof device.createShaderModule !== "function") {
    return failure("shader", "device.createShaderModule is not a function");
  }
  let module = null;
  try {
    module = device.createShaderModule({
      label: "sun-webgpu-presentation-shader",
      code: WGSL_SHADER,
    });
  } catch (error) {
    return failure("shader", `device.createShaderModule threw: ${error.message}`);
  }
  if (!module) {
    return failure("shader", "device.createShaderModule returned null");
  }
  if (typeof module.getCompilationInfo !== "function") {
    return failure(
      "shader",
      "shader module does not expose getCompilationInfo(), so compilation cannot be verified",
    );
  }
  let compilationInfo = null;
  try {
    compilationInfo = await module.getCompilationInfo();
  } catch (error) {
    return failure("shader", `shader compilation verification rejected: ${error.message}`);
  }
  if (!compilationInfo || !Array.isArray(compilationInfo.messages)) {
    return failure("shader", "shader compilation verification returned no messages array");
  }
  const compilationErrors = compilationInfo.messages.filter(
    message => message?.type === "error",
  );
  if (compilationErrors.length > 0) {
    return failure(
      "shader",
      `WGSL compilation reported ${compilationErrors.length} error(s): ${compilationErrors
        .map(message => message.message ?? String(message))
        .join("; ")}`,
    );
  }
  const shaderEvidence = {
    moduleCreated: true,
    compiled: true,
    compilationErrorCount: 0,
    entryPoints: ["vertex_main", "fragment_main"],
  };

  if (typeof device.createRenderPipelineAsync !== "function") {
    return failure(
      "pipeline",
      "device.createRenderPipelineAsync is not a function",
    );
  }
  let pipeline = null;
  try {
    pipeline = await device.createRenderPipelineAsync({
      label: "sun-webgpu-presentation-pipeline",
      layout: "auto",
      vertex: { module, entryPoint: "vertex_main" },
      fragment: {
        module,
        entryPoint: "fragment_main",
        targets: [{ format: "rgba8unorm" }],
      },
      primitive: { topology: "triangle-list" },
    });
  } catch (error) {
    return failure("pipeline", `createRenderPipelineAsync rejected: ${error.message}`);
  }
  if (!pipeline) {
    return failure("pipeline", "createRenderPipelineAsync returned null");
  }
  const pipelineEvidence = {
    created: true,
    layout: "auto",
    topology: "triangle-list",
    vertexEntryPoint: "vertex_main",
    fragmentEntryPoint: "fragment_main",
    format: "rgba8unorm",
  };

  if (typeof device.pushErrorScope !== "function" ||
      typeof device.popErrorScope !== "function") {
    return failure(
      "render",
      "device validation error scopes are unavailable, so render/copy validation cannot be checked",
    );
  }
  try {
    device.pushErrorScope("validation");
  } catch (error) {
    return failure("render", `pushErrorScope('validation') threw: ${error.message}`);
  }

  let outputTexture = null;
  let inputView = null;
  let outputView = null;
  let bindGroup = null;
  let encoder = null;
  try {
    outputTexture = device.createTexture({
      label: "sun-webgpu-offscreen-target",
      size: [SCENE_WIDTH, SCENE_HEIGHT],
      format: "rgba8unorm",
      usage: OUTPUT_TEXTURE_USAGE,
    });
    if (!outputTexture) throw new Error("offscreen target createTexture returned null");
    if (typeof inputTexture.createView !== "function") {
      throw new Error("upload texture has no createView()");
    }
    inputView = inputTexture.createView();
    if (!inputView) throw new Error("input texture createView returned null");
    if (typeof outputTexture.createView !== "function") {
      throw new Error("offscreen target has no createView()");
    }
    outputView = outputTexture.createView();
    if (!outputView) throw new Error("output texture createView returned null");
    if (typeof pipeline.getBindGroupLayout !== "function") {
      throw new Error("pipeline has no getBindGroupLayout()");
    }
    const bindGroupLayout = pipeline.getBindGroupLayout(0);
    if (!bindGroupLayout) throw new Error("pipeline bind group layout 0 is absent");
    if (typeof device.createBindGroup !== "function") {
      throw new Error("device.createBindGroup is not a function");
    }
    bindGroup = device.createBindGroup({
      label: "sun-webgpu-presentation-bind-group",
      layout: bindGroupLayout,
      entries: [{ binding: 0, resource: inputView }],
    });
    if (!bindGroup) throw new Error("device.createBindGroup returned null");
    if (typeof device.createCommandEncoder !== "function") {
      throw new Error("device.createCommandEncoder is not a function");
    }
    encoder = device.createCommandEncoder({
      label: "sun-webgpu-presentation-encoder",
    });
    if (!encoder) throw new Error("createCommandEncoder returned null");
    if (
      typeof encoder.beginRenderPass !== "function" ||
      typeof encoder.copyTextureToBuffer !== "function"
    ) {
      throw new Error(
        "command encoder lacks beginRenderPass() or copyTextureToBuffer()",
      );
    }
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: outputView,
          loadOp: "clear",
          clearValue: { r: 0, g: 0, b: 0, a: 0 },
          storeOp: "store",
        },
      ],
    });
    if (!pass) throw new Error("beginRenderPass returned null");
    let passEnded = false;
    try {
      if (typeof pass.setPipeline !== "function") {
        throw new Error("render pass has no setPipeline()");
      }
      if (typeof pass.setBindGroup !== "function") {
        throw new Error("render pass has no setBindGroup()");
      }
      if (typeof pass.draw !== "function") {
        throw new Error("render pass has no draw()");
      }
      if (typeof pass.end !== "function") {
        throw new Error("render pass has no end()");
      }
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bindGroup);
      pass.draw(6, 1, 0, 0);
      pass.end();
      passEnded = true;
    } finally {
      if (!passEnded && typeof pass.end === "function") pass.end();
    }
  } catch (error) {
    try {
      await device.popErrorScope();
    } catch {
      // Best-effort scope cleanup after a failed render setup.
    }
    return failure(
      mapFailureStage(error, "render pass"),
      `render setup failed: ${error.message}`,
    );
  }

  if (
    typeof encoder.copyTextureToBuffer !== "function" ||
    typeof device.createBuffer !== "function"
  ) {
    try {
      await device.popErrorScope();
    } catch {
      // Best-effort scope cleanup.
    }
    return failure(
      "copy",
      "device.createBuffer() or encoder.copyTextureToBuffer() is unavailable",
    );
  }
  let readbackBuffer = null;
  try {
    readbackBuffer = device.createBuffer({
      label: "sun-webgpu-presentation-readback-buffer",
      size: PADDED_BYTE_COUNT,
      usage: READBACK_BUFFER_USAGE,
    });
    if (!readbackBuffer) throw new Error("readback createBuffer returned null");
    encoder.copyTextureToBuffer(
      { texture: outputTexture },
      {
        buffer: readbackBuffer,
        offset: 0,
        bytesPerRow: ROW_STRIDE_BYTES,
        rowsPerImage: PADDED_ROW_COUNT,
      },
      [SCENE_WIDTH, SCENE_HEIGHT, 1],
    );
  } catch (error) {
    try {
      await device.popErrorScope();
    } catch {
      // Best-effort scope cleanup.
    }
    return failure(
      "copy",
      `offscreen target copy failed: ${error.message}`,
    );
  }

  if (
    typeof encoder.finish !== "function" ||
    typeof queue.submit !== "function" ||
    typeof queue.onSubmittedWorkDone !== "function"
  ) {
    try {
      await device.popErrorScope();
    } catch {
      // Best-effort scope cleanup.
    }
    return failure(
      "render",
      "encoder.finish(), queue.submit(), or queue.onSubmittedWorkDone() is unavailable",
    );
  }
  try {
    const commandBuffer = encoder.finish();
    if (!commandBuffer) throw new Error("encoder.finish returned null");
    queue.submit([commandBuffer]);
    await queue.onSubmittedWorkDone();
  } catch (error) {
    try {
      await device.popErrorScope();
    } catch {
      // Best-effort scope cleanup.
    }
    return failure(
      "render",
      `render pass/copy submission failed: ${error.message}`,
    );
  }
  let validationError = null;
  try {
    validationError = await device.popErrorScope();
  } catch (error) {
    return failure("render", `popErrorScope rejected: ${error.message}`);
  }
  if (validationError) {
    const message =
      validationError.message ?? validationError.error ?? String(validationError);
    return failure(
      mapFailureStage(new Error(message), "render/copy validation"),
      `WebGPU validation error: ${message}`,
    );
  }

  if (typeof readbackBuffer.mapAsync !== "function") {
    return failure("map", "readback buffer has no mapAsync()");
  }
  try {
    await readbackBuffer.mapAsync(MAP_MODE_READ);
  } catch (error) {
    return failure("map", `buffer.mapAsync(GPUMapMode.READ) rejected: ${error.message}`);
  }
  if (typeof readbackBuffer.getMappedRange !== "function") {
    try {
      readbackBuffer.unmap?.();
    } catch {
      // Best-effort unmap.
    }
    return failure("map", "readback buffer has no getMappedRange()");
  }
  let mappedBytes = null;
  try {
    const mapped = readbackBuffer.getMappedRange(0, PADDED_BYTE_COUNT);
    if (mapped instanceof ArrayBuffer) {
      mappedBytes =
        mapped.byteLength === PADDED_BYTE_COUNT
          ? Uint8Array.from(new Uint8Array(mapped))
          : null;
    } else if (ArrayBuffer.isView(mapped)) {
      mappedBytes =
        mapped.byteLength === PADDED_BYTE_COUNT
          ? Uint8Array.from(
              new Uint8Array(
                mapped.buffer,
                mapped.byteOffset,
                mapped.byteLength,
              ),
            )
          : null;
    }
  } catch (error) {
    try {
      readbackBuffer.unmap?.();
    } catch {
      // Best-effort unmap.
    }
    return failure("map", `buffer.getMappedRange() threw: ${error.message}`);
  }
  if (typeof readbackBuffer.unmap !== "function") {
    return failure("map", "mapped readback buffer has no unmap()");
  }
  try {
    readbackBuffer.unmap();
  } catch (error) {
    return failure("map", `buffer.unmap() threw: ${error.message}`);
  }
  if (!mappedBytes) {
    return failure(
      "readback",
      `getMappedRange() did not return exactly ${PADDED_BYTE_COUNT} bytes`,
    );
  }

  let readbackBytes;
  try {
    readbackBytes = stripPaddedRgbaRows(mappedBytes);
  } catch (error) {
    return failure("readback", `padding stripping failed: ${error.message}`);
  }
  if (readbackBytes.length !== RGBA_BYTE_COUNT) {
    return failure(
      "readback",
      `stripped readback has ${readbackBytes.length} bytes, expected ${RGBA_BYTE_COUNT}`,
    );
  }
  const readbackChecksum = fnv1a64(readbackBytes);
  if (readbackChecksum !== expectedChecksum) {
    return failure(
      "checksum",
      `readback checksum ${readbackChecksum} does not equal the Sun CPU frame checksum ${expectedChecksum}`,
    );
  }
  let byteIdenticalToCpuFrame = true;
  for (let index = 0; index < RGBA_BYTE_COUNT; index += 1) {
    if (readbackBytes[index] !== cpuBytes[index]) {
      byteIdenticalToCpuFrame = false;
      break;
    }
  }
  if (!byteIdenticalToCpuFrame) {
    return failure(
      "readback",
      "stripped readback bytes are not byte-identical to the Sun CPU frame even though the checksum matched",
    );
  }

  return {
    ok: true,
    upload: {
      format: "rgba8unorm",
      width: SCENE_WIDTH,
      height: SCENE_HEIGHT,
      usage: INPUT_TEXTURE_USAGE,
      sourceRowBytes: SOURCE_ROW_BYTES,
      sourceRowCount: PADDED_ROW_COUNT,
      rowStrideBytes: ROW_STRIDE_BYTES,
      paddingBytesPerRow: PADDING_BYTES_PER_ROW,
      paddedByteCount: PADDED_BYTE_COUNT,
      unpaddedByteCount: RGBA_BYTE_COUNT,
      bytesPerRow: ROW_STRIDE_BYTES,
      rowsPerImage: PADDED_ROW_COUNT,
      writeTextureCalls: 1,
      paddingStripped: true,
      sourceChecksum: cpuChecksum,
      sourceBytesIdenticalToCpuFrame: true,
    },
    shader: shaderEvidence,
    pipeline: pipelineEvidence,
    render: {
      executed: true,
      renderPasses: 1,
      drawCalls: 1,
      width: SCENE_WIDTH,
      height: SCENE_HEIGHT,
      format: "rgba8unorm",
      usage: OUTPUT_TEXTURE_USAGE,
      fullscreenQuad: true,
      texelSource: "textureLoad",
      vertexCount: 6,
    },
    copy: {
      executed: true,
      copyOperations: 1,
      bytesPerRow: ROW_STRIDE_BYTES,
      rowsPerImage: PADDED_ROW_COUNT,
      bufferSize: PADDED_BYTE_COUNT,
      bufferUsage: READBACK_BUFFER_USAGE,
      width: SCENE_WIDTH,
      height: SCENE_HEIGHT,
    },
    readback: {
      width: SCENE_WIDTH,
      height: SCENE_HEIGHT,
      pixelCount: PIXEL_COUNT,
      rowStrideBytes: ROW_STRIDE_BYTES,
      paddingBytesPerRow: PADDING_BYTES_PER_ROW,
      paddedByteCount: PADDED_BYTE_COUNT,
      paddingStripped: true,
      byteCount: RGBA_BYTE_COUNT,
      bytesBase64: bytesToBase64(readbackBytes),
      checksum: readbackChecksum,
      byteIdenticalToCpuFrame: true,
    },
    counters: {
      textureUploads: 1,
      shaderModulesCreated: 1,
      renderPipelinesCreated: 1,
      renderPasses: 1,
      drawCalls: 1,
      copyOperations: 1,
      submittedCommandBuffers: 1,
    },
  };
};
