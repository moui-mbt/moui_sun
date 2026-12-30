import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

import {
  EXPECTED_SCENE_CHECKSUM,
  fnv1a64,
  RGBA_BYTE_COUNT,
  SCENE_HEIGHT,
  SCENE_WIDTH,
  SOURCE_ROW_BYTES,
} from "./contract.mjs";

const fixturePath = new URL("./fixtures/sun-frame.json", import.meta.url);

// Deterministic Node fixture for the shared wasm smoke CPU frame. It is
// compressed so the test tree does not carry a raw 24576-byte frame image.
export const loadSunFrameFixture = () => {
  const fixture = JSON.parse(readFileSync(fixturePath, "utf8"));
  if (fixture.kind !== "moui-sun-wasm-webgpu-presentation-frame-fixture") {
    throw new Error("unexpected Sun frame fixture kind");
  }
  const compressedBytes = Buffer.from(fixture.compressedBase64, "base64");
  if (compressedBytes.toString("base64") !== fixture.compressedBase64) {
    throw new Error("Sun frame fixture compressed data is not canonical base64");
  }
  const bytes = new Uint8Array(inflateRawSync(compressedBytes));
  if (
    fixture.width !== SCENE_WIDTH ||
    fixture.height !== SCENE_HEIGHT ||
    fixture.pixelCount !== SCENE_WIDTH * SCENE_HEIGHT ||
    fixture.rgbaByteCount !== RGBA_BYTE_COUNT ||
    fixture.rowBytes !== SOURCE_ROW_BYTES ||
    fixture.checksum !== EXPECTED_SCENE_CHECKSUM ||
    fixture.wasmReportedChecksum !== EXPECTED_SCENE_CHECKSUM
  ) {
    throw new Error("Sun frame fixture metadata does not match the baseline");
  }
  if (bytes.length !== RGBA_BYTE_COUNT) {
    throw new Error(
      `Sun frame fixture inflated to ${bytes.length} bytes, expected ${RGBA_BYTE_COUNT}`,
    );
  }
  if (fnv1a64(bytes) !== EXPECTED_SCENE_CHECKSUM) {
    throw new Error("Sun frame fixture bytes do not match the FNV-1a64 baseline");
  }
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  if (sha256 !== fixture.sha256) {
    throw new Error("Sun frame fixture SHA-256 does not match its metadata");
  }
  return {
    ...fixture,
    bytes,
    base64: Buffer.from(bytes).toString("base64"),
    sha256,
  };
};
