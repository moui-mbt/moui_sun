// Bounded GPUQueue.writeBuffer transfer helper for the WebGPU probe.
//
// This module is deliberately transport-agnostic: it calls only the browser
// platform `GPUQueue.writeBuffer(buffer, byteOffset, data)` method and
// reports an explicit success/failure result. It never touches a canvas,
// never renders, and never claims an adapter exists. A caller that has no
// queue, buffer, or writeBuffer gets an explicit failure instead of a
// silent success.
//
// The helper is pure (no DOM, no navigator access) so Node tests can drive
// it with a fake queue and a fake buffer and inspect the exact arguments
// passed to writeBuffer.

export const WRITEBUFFER_USAGE =
  0x00000008 | 0x00000001; // GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ

export const WRITEBUFFER_PATTERN = new Uint8Array([
    0xde, 0xad, 0xbe, 0xef, 0x00, 0x01, 0x02, 0x03,
    0x10, 0x20, 0x30, 0x40, 0x50, 0x60, 0x70, 0x80,
    0xff, 0xfe, 0xfd, 0xfc, 0x7f, 0x01, 0xa5, 0x5a,
    0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x03, 0x04,
  ]);

export const WRITEBUFFER_PATTERN_CHECKSUM = "2096891117326275824";

const failure = (code, message) => ({ ok: false, code, message });

const isInteger = value =>
  typeof value === "number" && Number.isInteger(value);

const bytesToBase64 = bytes => {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
};

export const fnv1a64 = bytes => {
  let hash = 0xcbf29ce484222325n;
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return hash.toString();
};

export const normalizeBytes = data => {
  if (data instanceof Uint8Array) {
    return data;
  }
  if (data instanceof ArrayBuffer) {
    return new Uint8Array(data);
  }
  if (Array.isArray(data)) {
    return Uint8Array.from(data);
  }
  if (data !== null && typeof data === "object" && typeof data.length === "number") {
    return Uint8Array.from(data);
  }
  return null;
};

export const writeBufferBytes = (queue, buffer, byteOffset, data) => {
  if (queue === null || queue === undefined) {
    return failure("missing-queue", "writeBuffer requires a GPUQueue");
  }
  if (typeof queue.writeBuffer !== "function") {
    return failure("missing-writeBuffer", "queue.writeBuffer is not a function");
  }
  if (buffer === null || buffer === undefined) {
    return failure("missing-buffer", "writeBuffer requires a GPUBuffer");
  }
  const bytes = normalizeBytes(data);
  if (bytes === null) {
    return failure("invalid-data", "data must be a Uint8Array, ArrayBuffer, or byte array");
  }
  if (!isInteger(byteOffset) || byteOffset < 0) {
    return failure("invalid-offset", "byteOffset must be a non-negative integer");
  }
  if (bytes.length === 0) {
    return failure("empty-data", "data must contain at least one byte");
  }
  const bufferSize = buffer.size;
  if (isInteger(bufferSize) && bufferSize >= 0 && byteOffset + bytes.length > bufferSize) {
    return failure(
      "range-overflow",
      `byteOffset ${byteOffset} plus ${bytes.length} bytes exceeds buffer size ${bufferSize}`,
    );
  }
  try {
    queue.writeBuffer(buffer, byteOffset, bytes);
  } catch (error) {
    return failure("writeBuffer-threw", String(error?.message ?? error));
  }
  return {
    ok: true,
    byteOffset,
    byteCount: bytes.length,
    checksum: fnv1a64(bytes),
  };
};

export const createWriteBufferProbe = ({
  device,
  bufferSize = WRITEBUFFER_PATTERN.length,
  byteOffset = 0,
  pattern = WRITEBUFFER_PATTERN,
} = {}) => {
  if (device === null || device === undefined) {
    return { ok: false, stage: "createBuffer" };
  }
  if (typeof device.createBuffer !== "function") {
    return { ok: false, stage: "createBuffer" };
  }
  let buffer;
  try {
    buffer = device.createBuffer({
      size: bufferSize,
      usage: WRITEBUFFER_USAGE,
    });
  } catch {
    return { ok: false, stage: "createBuffer" };
  }
  if (!buffer) {
    return { ok: false, stage: "createBuffer" };
  }
  const result = writeBufferBytes(device.queue, buffer, byteOffset, pattern);
  if (!result.ok) {
    return { ok: false, stage: "writeBuffer", code: result.code, message: result.message };
  }
  return { ok: true, buffer, byteOffset, byteCount: result.byteCount, checksum: result.checksum };
};

export const readBackWriteBufferProbe = async ({ buffer, byteCount, byteOffset = 0 }) => {
  if (!buffer || typeof buffer.mapAsync !== "function") {
    return { ok: false, stage: "mapAsync" };
  }
  const readMode = globalThis.GPUMapMode?.READ ?? 1;
  try {
    await buffer.mapAsync(readMode);
  } catch {
    return { ok: false, stage: "mapAsync" };
  }
  let bytes;
  try {
    const mapped = buffer.getMappedRange(byteOffset, byteCount);
    if (mapped instanceof ArrayBuffer) {
      bytes =
        mapped.byteLength === byteCount ? new Uint8Array(mapped.slice(0)) : null;
    } else if (ArrayBuffer.isView(mapped)) {
      bytes =
        mapped.byteLength === byteCount
          ? new Uint8Array(
              mapped.buffer.slice(
                mapped.byteOffset,
                mapped.byteOffset + mapped.byteLength,
              ),
            )
          : null;
    } else {
      bytes = null;
    }
  } catch {
    bytes = null;
  }
  if (bytes !== null && typeof buffer.unmap === "function") {
    try {
      buffer.unmap();
    } catch {
      return { ok: false, stage: "unmap" };
    }
  }
  if (bytes === null) {
    return { ok: false, stage: "getMappedRange" };
  }
  return { ok: true, bytes };
};

export const runWriteBufferTransferProbe = async ({ device } = {}) => {
  if (!device) {
    return { ok: false, stage: "requestDevice" };
  }
  if (!device.queue) {
    return { ok: false, stage: "queue" };
  }
  const write = createWriteBufferProbe({ device });
  if (!write.ok) {
    return { ok: false, stage: write.stage, code: write.code, message: write.message };
  }
  const readBack = await readBackWriteBufferProbe({
    buffer: write.buffer,
    byteCount: write.byteCount,
    byteOffset: write.byteOffset,
  });
  if (!readBack.ok) {
    return { ok: false, stage: readBack.stage, code: write.code };
  }
  const matches =
    readBack.bytes.length === WRITEBUFFER_PATTERN.length &&
    [...readBack.bytes].every((byte, index) => byte === WRITEBUFFER_PATTERN[index]);
  if (!matches) {
    return { ok: false, stage: "readback-mismatch" };
  }
  const checksum = fnv1a64(readBack.bytes);
  if (checksum !== WRITEBUFFER_PATTERN_CHECKSUM) {
    return { ok: false, stage: "checksum-mismatch", checksum };
  }
  return {
    ok: true,
    byteOffset: write.byteOffset,
    byteCount: write.byteCount,
    bytesBase64: bytesToBase64(readBack.bytes),
    checksum,
  };
};
