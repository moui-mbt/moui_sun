#!/usr/bin/env node

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { deflateSync } from "node:zlib";
import { createSunWebImports } from "../../moui_sun_renderer/web/runtime.js";

const here = fileURLToPath(new URL(".", import.meta.url));
const root = resolve(here, "../..");
const artifactDir = join(root, "artifacts", "wasm-smoke");
const assetsDir = join(artifactDir, "assets");
const wasmPath = join(
  root,
  "_build",
  "wasm-gc",
  "debug",
  "build",
  "wzzc-dev",
  "moui_sun_tests",
  "wasm_smoke",
  "wasm_smoke.wasm",
);

const fnv1a = bytes => {
  let hash = 0xcbf29ce484222325n;
  for (const byte of bytes) {
    hash = (hash ^ BigInt(byte)) & 0xffffffffffffffffn;
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return hash;
};

const splitU64 = value => [
  Number((value >> 32n) & 0xffffffffn),
  Number(value & 0xffffffffn),
];

const joinU64 = (high, low) =>
  ((BigInt(high >>> 0) << 32n) | BigInt(low >>> 0)).toString();

const run = (command, args, options = {}) => {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    ...options,
  });
  if (result.status !== 0) {
    process.stderr.write(result.stdout ?? "");
    process.stderr.write(result.stderr ?? "");
    throw new Error(`${command} ${args.join(" ")} failed`);
  }
  return result;
};

const nativeReference = () => {
  const result = run("moon", [
    "run",
    "tests/wasm_smoke_reference",
    "--target",
    "native",
    "--",
    "--dump-assets",
    assetsDir,
  ]);
  const line = result.stdout
    .split(/\r?\n/)
    .map(value => value.trim())
    .filter(value => value.startsWith('{"target":"native"'))
    .at(-1);
  if (!line) {
    throw new Error("native smoke reference did not print its checksum");
  }
  return JSON.parse(line);
};

const buildWasm = () => {
  run("moon", ["build", "tests/wasm_smoke", "--target", "wasm-gc"]);
  return readFileSync(wasmPath);
};

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let value = n;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[n] = value >>> 0;
  }
  return table;
})();

const crc32 = buffer => {
  let value = 0xffffffff;
  for (const byte of buffer) {
    value = crcTable[(value ^ byte) & 0xff] ^ (value >>> 8);
  }
  return (value ^ 0xffffffff) >>> 0;
};

const pngChunk = (type, data) => {
  const typeBytes = Buffer.from(type, "ascii");
  const output = Buffer.alloc(8 + data.length + 4);
  output.writeUInt32BE(data.length, 0);
  typeBytes.copy(output, 4);
  data.copy(output, 8);
  output.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])), 8 + data.length);
  return output;
};

const encodePng = (width, height, rgba) => {
  const signature = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;
  const rowBytes = width * 4;
  const raw = Buffer.alloc((rowBytes + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (rowBytes + 1);
    raw[row] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * rowBytes, rowBytes).copy(
      raw,
      row + 1,
    );
  }
  return Buffer.concat([
    signature,
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
};

const main = () => {
  mkdirSync(assetsDir, { recursive: true });
  const native = nativeReference();
  const fontBytes = readFileSync(join(assetsDir, "font.ttf"));
  const imageBytes = readFileSync(join(assetsDir, "image.rgba"));
  const wasmBytes = buildWasm();

  const runtime = createSunWebImports();
  runtime.registerAsset("smoke-font.ttf", fontBytes);
  runtime.registerAsset("smoke-image.rgba", imageBytes);

  let report = null;
  const imports = {
    sun_web: runtime,
    sun_smoke: {
      report(
        checksumHigh,
        checksumLow,
        bridgeFontHigh,
        bridgeFontLow,
        bridgeImageHigh,
        bridgeImageLow,
        fallbackFontHigh,
        fallbackFontLow,
        bridgeEnabled,
        presentCount,
      ) {
        report = {
          checksum: joinU64(checksumHigh, checksumLow),
          bridgeFontHash: joinU64(bridgeFontHigh, bridgeFontLow),
          bridgeImageHash: joinU64(bridgeImageHigh, bridgeImageLow),
          fallbackFontHash: joinU64(fallbackFontHigh, fallbackFontLow),
          bridgeEnabled: bridgeEnabled === 1,
          presentCount,
        };
      },
    },
  };

  const module = new WebAssembly.Module(wasmBytes);
  const instance = new WebAssembly.Instance(module, imports);
  instance.exports._start();
  if (!report) {
    throw new Error("wasm smoke did not report its result");
  }

  const canvas = runtime.getCanvas("sun-wasm-smoke");
  if (!canvas?.lastFrame) {
    throw new Error("wasm smoke did not present a canvas frame");
  }
  const frame = canvas.lastFrame;
  const width = native.width;
  const height = native.height;
  const frameChecksum = fnv1a(frame).toString();
  const fontHash = fnv1a(fontBytes).toString();
  const imageHash = fnv1a(imageBytes).toString();
  const expectedPixels = width * height * 4;
  if (frame.length !== expectedPixels) {
    throw new Error(
      `presented frame has ${frame.length} bytes, expected ${expectedPixels}`,
    );
  }

  const status =
    native.checksum === report.checksum &&
    report.checksum === frameChecksum &&
    report.bridgeFontHash === fontHash &&
    report.bridgeImageHash === imageHash &&
    report.fallbackFontHash === fontHash &&
    report.bridgeEnabled &&
    report.presentCount === 1
      ? "pass"
      : "mismatch";

  const evidence = {
    schemaVersion: 1,
    kind: "moui-sun-wasm-smoke",
    scene: "rect+rounded_rect+linear_gradient+rgba_image+text",
    target: "wasm-gc",
    bridge: "extern wasm sun_web, canvas2d putImageData",
    artifact: relative(root, wasmPath).replaceAll("\\", "/"),
    sceneSize: { width, height },
    nativeChecksum: native.checksum,
    wasmChecksum: report.checksum,
    presentedFrameChecksum: frameChecksum,
    fontAssetHash: fontHash,
    imageAssetHash: imageHash,
    bridgeFontHash: report.bridgeFontHash,
    bridgeImageHash: report.bridgeImageHash,
    fallbackFontHash: report.fallbackFontHash,
    bridgeEnabled: report.bridgeEnabled,
    presentCount: report.presentCount,
    status,
  };
  writeFileSync(
    join(artifactDir, "checksum.json"),
    `${JSON.stringify(evidence, null, 2)}\n`,
  );
  writeFileSync(join(artifactDir, "frame.png"), encodePng(width, height, frame));

  if (status !== "pass") {
    throw new Error(
      `wasm smoke mismatch: ${JSON.stringify({
        native: native.checksum,
        wasm: report.checksum,
        frame: frameChecksum,
        bridgeFont: report.bridgeFontHash,
        bridgeImage: report.bridgeImageHash,
        fallbackFont: report.fallbackFontHash,
      })}`,
    );
  }
  console.log(
    `wasm-smoke: ${status}, checksum=${report.checksum}, frame=${width}x${height}, present=${report.presentCount}`,
  );
  console.log(`  evidence: ${join(artifactDir, "checksum.json")}`);
  console.log(`  png: ${join(artifactDir, "frame.png")}`);
};

main();
