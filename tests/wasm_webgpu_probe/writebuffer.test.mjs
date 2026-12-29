#!/usr/bin/env node

import assert from "node:assert/strict";
import test from "node:test";

import {
  WRITEBUFFER_PATTERN,
  WRITEBUFFER_PATTERN_CHECKSUM,
  WRITEBUFFER_USAGE,
  createWriteBufferProbe,
  fnv1a64,
  normalizeBytes,
  readBackWriteBufferProbe,
  runWriteBufferTransferProbe,
  writeBufferBytes,
} from "./writebuffer.mjs";

const fakeQueue = () => {
  const calls = [];
  return {
    calls,
    writeBuffer(buffer, byteOffset, data) {
      calls.push({ buffer, byteOffset, data });
    },
  };
};

const fakeBuffer = (size = 64) => ({ size });

const fakeDevice = () => {
  const queue = fakeQueue();
  const device = {
    queue,
    createBufferCalls: [],
    createBuffer(descriptor) {
      device.createBufferCalls.push(descriptor);
      return { size: descriptor.size, usage: descriptor.usage, descriptor };
    },
  };
  return device;
};

test("writeBufferBytes forwards the exact buffer, offset, and bytes", () => {
  const queue = fakeQueue();
  const buffer = fakeBuffer();
  const result = writeBufferBytes(queue, buffer, 4, [1, 2, 3, 4]);
  assert.deepEqual(result, {
    ok: true,
    byteOffset: 4,
    byteCount: 4,
    checksum: fnv1a64([1, 2, 3, 4]),
  });
  assert.equal(queue.calls.length, 1);
  assert.equal(queue.calls[0].buffer, buffer);
  assert.equal(queue.calls[0].byteOffset, 4);
  assert.ok(queue.calls[0].data instanceof Uint8Array);
  assert.deepEqual([...queue.calls[0].data], [1, 2, 3, 4]);
});

test("writeBufferBytes preserves byte-for-byte RGBA input and offset", () => {
  const queue = fakeQueue();
  const buffer = fakeBuffer(256);
  const rgba = new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255]);
  const result = writeBufferBytes(queue, buffer, 16, rgba);
  assert.equal(result.ok, true);
  assert.equal(result.byteOffset, 16);
  assert.equal(result.byteCount, 8);
  assert.deepEqual([...queue.calls[0].data], [...rgba]);
  assert.equal(result.checksum, fnv1a64(rgba));
});

test("writeBufferBytes accepts an ArrayBuffer and a plain array", () => {
  const queue = fakeQueue();
  const buffer = fakeBuffer(16);
  assert.equal(writeBufferBytes(queue, buffer, 0, new Uint8Array([9, 8]).buffer).ok, true);
  assert.equal(writeBufferBytes(queue, buffer, 2, [7, 6, 5]).ok, true);
  assert.deepEqual([...queue.calls[0].data], [9, 8]);
  assert.deepEqual([...queue.calls[1].data], [7, 6, 5]);
});

test("writeBufferBytes rejects a missing queue without calling writeBuffer", () => {
  assert.deepEqual(writeBufferBytes(null, fakeBuffer(), 0, [1]), {
    ok: false,
    code: "missing-queue",
    message: "writeBuffer requires a GPUQueue",
  });
  assert.deepEqual(writeBufferBytes(undefined, fakeBuffer(), 0, [1]).code, "missing-queue");
});

test("writeBufferBytes rejects a queue without writeBuffer", () => {
  assert.equal(writeBufferBytes({}, fakeBuffer(), 0, [1]).code, "missing-writeBuffer");
  assert.equal(writeBufferBytes({ writeBuffer: null }, fakeBuffer(), 0, [1]).code, "missing-writeBuffer");
});

test("writeBufferBytes rejects a missing buffer", () => {
  assert.equal(writeBufferBytes(fakeQueue(), null, 0, [1]).code, "missing-buffer");
  assert.equal(writeBufferBytes(fakeQueue(), undefined, 0, [1]).code, "missing-buffer");
});

test("writeBufferBytes rejects invalid offsets and empty data", () => {
  assert.equal(writeBufferBytes(fakeQueue(), fakeBuffer(), -1, [1]).code, "invalid-offset");
  assert.equal(writeBufferBytes(fakeQueue(), fakeBuffer(), 1.5, [1]).code, "invalid-offset");
  assert.equal(writeBufferBytes(fakeQueue(), fakeBuffer(), Number.NaN, [1]).code, "invalid-offset");
  assert.equal(writeBufferBytes(fakeQueue(), fakeBuffer(), 0, []).code, "empty-data");
  assert.equal(writeBufferBytes(fakeQueue(), fakeBuffer(), 0, null).code, "invalid-data");
  assert.equal(writeBufferBytes(fakeQueue(), fakeBuffer(), 0, "bytes").code, "invalid-data");
});

test("writeBufferBytes rejects a range that overflows the buffer size", () => {
  const queue = fakeQueue();
  const result = writeBufferBytes(queue, fakeBuffer(4), 3, [1, 2]);
  assert.equal(result.ok, false);
  assert.equal(result.code, "range-overflow");
  assert.equal(queue.calls.length, 0);
});

test("writeBufferBytes reports a throwing writeBuffer instead of pretending success", () => {
  const queue = {
    writeBuffer() {
      throw new Error("device lost");
    },
  };
  const result = writeBufferBytes(queue, fakeBuffer(), 0, [1]);
  assert.equal(result.ok, false);
  assert.equal(result.code, "writeBuffer-threw");
  assert.match(result.message, /device lost/);
});

test("normalizeBytes returns null for non-byte input", () => {
  assert.equal(normalizeBytes("x"), null);
  assert.equal(normalizeBytes(null), null);
  assert.equal(normalizeBytes({}), null);
  assert.deepEqual([...normalizeBytes(new ArrayBuffer(2))], [0, 0]);
});

test("pattern checksum is stable and matches the exported constant", () => {
  assert.equal(fnv1a64(WRITEBUFFER_PATTERN), WRITEBUFFER_PATTERN_CHECKSUM);
  assert.equal(WRITEBUFFER_PATTERN.length, 32);
  assert.equal(WRITEBUFFER_USAGE, 0x00000008 | 0x00000001);
  assert.equal(WRITEBUFFER_USAGE, 9);
});

test("createWriteBufferProbe creates a COPY_DST|MAP_READ buffer and writes the pattern", () => {
  const device = fakeDevice();
  const result = createWriteBufferProbe({ device });
  assert.equal(result.ok, true);
  assert.equal(device.createBufferCalls.length, 1);
  assert.equal(device.createBufferCalls[0].size, WRITEBUFFER_PATTERN.length);
  assert.equal(device.createBufferCalls[0].usage, WRITEBUFFER_USAGE);
  assert.equal(device.createBufferCalls[0].usage, 9);
  assert.equal(device.queue.calls.length, 1);
  assert.equal(device.queue.calls[0].byteOffset, 0);
  assert.deepEqual([...device.queue.calls[0].data], [...WRITEBUFFER_PATTERN]);
  assert.equal(result.checksum, WRITEBUFFER_PATTERN_CHECKSUM);
});

test("createWriteBufferProbe fails closed without a device or createBuffer", () => {
  assert.deepEqual(createWriteBufferProbe({}), { ok: false, stage: "createBuffer" });
  assert.deepEqual(createWriteBufferProbe({ device: null }), { ok: false, stage: "createBuffer" });
  assert.deepEqual(createWriteBufferProbe({ device: {} }), { ok: false, stage: "createBuffer" });
});

test("createWriteBufferProbe reports writeBuffer failures by stage", () => {
  const device = fakeDevice();
  device.queue.writeBuffer = () => {
    throw new Error("queue unavailable");
  };
  const result = createWriteBufferProbe({ device });
  assert.equal(result.ok, false);
  assert.equal(result.stage, "writeBuffer");
  assert.equal(result.code, "writeBuffer-threw");
});

test("runWriteBufferTransferProbe proves write then exact readback with a fake device", async () => {
  const device = fakeDevice();
  const writes = [];
  device.queue.writeBuffer = (buffer, byteOffset, data) => {
    writes.push({ buffer, byteOffset, data });
  };
  const created = device.createBuffer;
  device.createBuffer = descriptor => {
    const buffer = created(descriptor);
    const stored = new Uint8Array(descriptor.size);
    const originalWrite = device.queue.writeBuffer;
    buffer.mapAsync = async () => {};
    buffer.getMappedRange = (offset = 0, length = stored.length) =>
      stored.subarray(offset, offset + length);
    buffer.unmap = () => {};
    const writeInto = (target, byteOffset, data) => {
      if (target === buffer) stored.set(data, byteOffset);
    };
    device.queue.writeBuffer = (target, byteOffset, data) => {
      writeInto(target, byteOffset, data);
      originalWrite(target, byteOffset, data);
    };
    return buffer;
  };
  const result = await runWriteBufferTransferProbe({ device });
  assert.equal(result.ok, true);
  assert.equal(result.byteCount, WRITEBUFFER_PATTERN.length);
  assert.equal(result.checksum, WRITEBUFFER_PATTERN_CHECKSUM);
  assert.equal(writes.length, 1);
  assert.deepEqual([...writes[0].data], [...WRITEBUFFER_PATTERN]);
});

test("runWriteBufferTransferProbe fails closed for missing device, queue, and mapAsync", async () => {
  assert.deepEqual(await runWriteBufferTransferProbe({}), { ok: false, stage: "requestDevice" });
  assert.deepEqual(await runWriteBufferTransferProbe({ device: {} }), { ok: false, stage: "queue" });
  const device = fakeDevice();
  device.createBuffer = descriptor => ({ size: descriptor.size });
  const result = await runWriteBufferTransferProbe({ device });
  assert.equal(result.ok, false);
  assert.equal(result.stage, "mapAsync");
});

test("readBackWriteBufferProbe returns the mapped bytes and unmaps", async () => {
  let unmapped = false;
  const buffer = {
    mapAsync: async mode => {
      assert.equal(mode, 1);
    },
    getMappedRange: (offset, length) => new Uint8Array([1, 2]).subarray(offset, offset + length),
    unmap: () => {
      unmapped = true;
    },
  };
  const result = await readBackWriteBufferProbe({ buffer, byteCount: 2 });
  assert.equal(result.ok, true);
  assert.deepEqual([...result.bytes], [1, 2]);
  assert.equal(unmapped, true);
});

test("readBackWriteBufferProbe copies an ArrayBuffer mapped range before unmap", async () => {
  const backing = new ArrayBuffer(4);
  new Uint8Array(backing).set([1, 2, 3, 4]);
  let unmapped = false;
  const buffer = {
    async mapAsync(mode) {
      assert.equal(mode, 1);
    },
    getMappedRange: (offset, length) => {
      assert.equal(offset, 0);
      assert.equal(length, 4);
      return backing;
    },
    unmap: () => {
      unmapped = true;
    },
  };
  const result = await readBackWriteBufferProbe({ buffer, byteCount: 4 });
  assert.equal(result.ok, true);
  assert.deepEqual([...result.bytes], [1, 2, 3, 4]);
  assert.notEqual(result.bytes.buffer, backing);
  assert.equal(unmapped, true);
});

test("readBackWriteBufferProbe rejects an unexpected mapped range shape", async () => {
  const buffer = {
    mapAsync: async () => {},
    getMappedRange: () => ({ bytes: [1, 2] }),
    unmap: () => {},
  };
  assert.deepEqual(
    await readBackWriteBufferProbe({ buffer, byteCount: 2 }),
    { ok: false, stage: "getMappedRange" },
  );
});
