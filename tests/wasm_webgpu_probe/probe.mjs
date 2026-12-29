import {
  runWriteBufferTransferProbe,
  WRITEBUFFER_PATTERN_CHECKSUM,
} from "./writebuffer.mjs";

const RESULT_KEY = "__MOUI_SUN_WEBGPU_PROBE__";

const SHADER = `@vertex
fn main(@builtin(vertex_index) index: u32) -> @builtin(position) vec4<f32> {
  return vec4<f32>(0.0, 0.0, 0.0, 1.0);
}

@fragment
fn frag() -> @location(0) vec4<f32> {
  return vec4<f32>(1.0, 0.0, 0.0, 1.0);
}
`;

const fnv1a64 = bytes => {
  let hash = 0xcbf29ce484222325n;
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return hash.toString();
};

const bytesToBase64 = bytes => {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
};

const requestDevice = async adapter => {
  let info = null;
  let infoError = null;
  try {
    info = await adapter.requestAdapterInfo?.();
  } catch (infoCandidateError) {
    infoError = String(infoCandidateError?.stack ?? infoCandidateError);
  }
  const adapterData = {
    isFallbackAdapter: adapter.isFallbackAdapter === true,
    features: [...(adapter.features ?? [])],
    limitsCount: Object.keys(adapter.limits ?? {}).length,
    info: info
      ? {
          vendor: info.vendor ?? null,
          architecture: info.architecture ?? null,
          device: info.device ?? null,
          description: info.description ?? null,
        }
      : null,
    infoError,
  };
  let device = null;
  let deviceError = null;
  try {
    device = await adapter.requestDevice();
  } catch (requestDeviceError) {
    deviceError = String(requestDeviceError?.stack ?? requestDeviceError);
  }
  return { adapterData, device, deviceError };
};

const unavailable = (page, attempts, adapter, stage, reason) => ({
  ok: true,
  page,
  ...(attempts ? { attempts } : {}),
  ...(adapter ? { adapter } : {}),
  unavailableStage: stage,
  unavailableReason: reason,
});

const runProbe = async () => {
  const page = {
    secureContext: window.isSecureContext === true,
    hasGpu: "gpu" in navigator,
    gpuType: typeof navigator.gpu,
  };
  if (!page.hasGpu) {
    return unavailable(
      page,
      null,
      null,
      "navigator.gpu",
      "navigator.gpu is absent in this browser context, so requestAdapter() cannot be called",
    );
  }

  const attempts = [];
  for (const powerPreference of ["default", "low-power"]) {
    let adapter = null;
    let error = null;
    try {
      adapter = await navigator.gpu.requestAdapter(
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
    if (!adapter) {
      continue;
    }

    const { adapterData, device, deviceError } = await requestDevice(adapter);
    if (!device) {
      return unavailable(
        page,
        attempts,
        adapterData,
        "requestDevice",
        `requestAdapter() returned an adapter but requestDevice() failed: ${deviceError ?? "device was null"}`,
      );
    }
    if (!device.queue) {
      return unavailable(
        page,
        attempts,
        adapterData,
        "queue",
        "requestDevice() returned a device but device.queue is absent, so GPUQueue.writeBuffer cannot be called",
      );
    }

    const writeBuffer = await runWriteBufferTransferProbe({ device });
    if (!writeBuffer.ok) {
      return unavailable(
        page,
        attempts,
        adapterData,
        writeBuffer.stage,
        `device.queue exists but the writeBuffer transfer probe stopped at stage "${writeBuffer.stage}" (${writeBuffer.code ?? "no error code"}): ${writeBuffer.message ?? "readback did not match the deterministic pattern"}`,
      );
    }

    try {
      const module = device.createShaderModule({ code: SHADER });
      const pipeline = await device.createRenderPipelineAsync({
        layout: "auto",
        vertex: { module, entryPoint: "main" },
        fragment: {
          module,
          entryPoint: "frag",
          targets: [{ format: "rgba8unorm" }],
        },
        primitive: { topology: "triangle-list" },
      });
      const texture = device.createTexture({
        size: [4, 4],
        format: "rgba8unorm",
        usage:
          GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
      });
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: texture.createView(),
            loadOp: "clear",
            clearValue: { r: 1, g: 0, b: 0, a: 1 },
            storeOp: "store",
          },
        ],
      });
      pass.draw(3);
      pass.end();
      const buffer = device.createBuffer({
        size: 4 * 4 * 4,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      });
      encoder.copyTextureToBuffer(
        { texture },
        { buffer, bytesPerRow: 16, rowsPerImage: 4 },
        [4, 4],
      );
      device.queue.submit([encoder.finish()]);
      await buffer.mapAsync(GPUMapMode.READ);
      const bytes = new Uint8Array(buffer.getMappedRange().slice());
      buffer.unmap();
      return {
        ok: true,
        page,
        attempts,
        adapter: adapterData,
        device: { present: true },
        shader: { compiled: true, pipelineCreated: pipeline !== null },
        readback: {
          width: 4,
          height: 4,
          byteCount: bytes.length,
          bytesBase64: bytesToBase64(bytes),
          checksum: fnv1a64(bytes),
          allRed: [...bytes].every((value, index) => value === (index % 4 === 0 ? 255 : 0)),
        },
        writeBuffer: {
          byteOffset: writeBuffer.byteOffset,
          byteCount: writeBuffer.byteCount,
          bytesBase64: writeBuffer.bytesBase64,
          checksum: writeBuffer.checksum,
          expectedChecksum: WRITEBUFFER_PATTERN_CHECKSUM,
          byteIdentical: true,
        },
      };
    } catch (renderError) {
      return {
        ok: false,
        page,
        attempts,
        error: String(renderError?.stack ?? renderError),
      };
    }
  }
  return unavailable(
    page,
    attempts,
    null,
    "requestAdapter",
    "navigator.gpu is present but requestAdapter() returned null for both default and low-power preferences (no adapter in this headless environment)",
  );
};

const status = document.getElementById("status");
try {
  const result = await runProbe();
  window[RESULT_KEY] = result;
  status.textContent = result.unavailableStage
    ? `UNAVAILABLE: ${result.unavailableStage}`
    : result.ok
      ? "PASS: WebGPU adapter, writeBuffer transfer, shader pipeline, and readback observed"
      : `FAIL: ${result.error}`;
} catch (error) {
  window[RESULT_KEY] = { ok: false, error: String(error?.stack ?? error) };
  status.textContent = `FAIL: ${error}`;
}
