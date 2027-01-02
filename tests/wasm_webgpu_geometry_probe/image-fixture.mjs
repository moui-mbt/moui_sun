import {
  bytesToBase64,
  fnv1a64Bytes,
  pixelAt,
  toLittleEndianBytes,
  toLittleEndianWords,
} from "./contract.mjs";

export const IMAGE_SCENE_WIDTH = 64;
export const IMAGE_SCENE_HEIGHT = 48;
export const IMAGE_PIXEL_COUNT = IMAGE_SCENE_WIDTH * IMAGE_SCENE_HEIGHT;
export const IMAGE_RGBA_BYTE_COUNT = IMAGE_PIXEL_COUNT * 4;
export const IMAGE_ROW_BYTES = IMAGE_SCENE_WIDTH * 4;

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

export const IMAGE_VERTEX_BUFFER_USAGE = 40;
export const IMAGE_INDEX_BUFFER_USAGE = 24;
export const IMAGE_READBACK_BUFFER_USAGE = 9;
export const IMAGE_INPUT_TEXTURE_USAGE = 6;
export const IMAGE_OUTPUT_TEXTURE_USAGE = 17;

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

export const IMAGE_SCENE = Object.freeze({
  width: IMAGE_SCENE_WIDTH,
  height: IMAGE_SCENE_HEIGHT,
  background: [248, 250, 252, 255],
  rect: { x: 16, y: 12, width: 16, height: 16 },
  texture: {
    width: IMAGE_TEXTURE_WIDTH,
    height: IMAGE_TEXTURE_HEIGHT,
  },
});

export const IMAGE_PROBES = Object.freeze([
  Object.freeze({ label: "background-top-left", x: 0, y: 0, kind: 0 }),
  Object.freeze({
    label: "background-left-of-image",
    x: 15,
    y: 12,
    kind: 0,
  }),
  Object.freeze({
    label: "background-below-image",
    x: 24,
    y: 28,
    kind: 0,
  }),
  Object.freeze({ label: "image-top-left", x: 16, y: 12, kind: 1 }),
  Object.freeze({ label: "image-top-right-edge", x: 31, y: 12, kind: 1 }),
  Object.freeze({ label: "image-bottom-left-edge", x: 16, y: 27, kind: 1 }),
  Object.freeze({ label: "image-bottom-right", x: 31, y: 27, kind: 1 }),
  Object.freeze({ label: "image-center", x: 23, y: 19, kind: 1 }),
  Object.freeze({ label: "image-interior", x: 24, y: 21, kind: 1 }),
]);

export const IMAGE_PROBE_KIND_LABELS = Object.freeze([
  "background",
  "image-draw",
]);

const texelFor = (tx, ty) => [
  8 + tx * 16,
  8 + ty * 16,
  32 + ((tx * 7 + ty * 11) % 192),
  255,
];

export const buildTextureBytes = () => {
  const bytes = new Uint8Array(IMAGE_TEXTURE_BYTE_COUNT);
  for (let ty = 0; ty < IMAGE_TEXTURE_HEIGHT; ty += 1) {
    for (let tx = 0; tx < IMAGE_TEXTURE_WIDTH; tx += 1) {
      const offset = (ty * IMAGE_TEXTURE_WIDTH + tx) * 4;
      bytes.set(texelFor(tx, ty), offset);
    }
  }
  return bytes;
};

export const buildPaddedTextureUploadBytes = () => {
  const texture = buildTextureBytes();
  const upload = new Uint8Array(IMAGE_TEXTURE_UPLOAD_BYTE_COUNT);
  for (let row = 0; row < IMAGE_TEXTURE_UPLOAD_ROWS; row += 1) {
    upload.set(
      texture.subarray(
        row * IMAGE_TEXTURE_WIDTH * 4,
        (row + 1) * IMAGE_TEXTURE_WIDTH * 4,
      ),
      row * IMAGE_TEXTURE_UPLOAD_BYTES_PER_ROW,
    );
  }
  return upload;
};

export const buildCpuReferenceBytes = () => {
  const bytes = new Uint8Array(IMAGE_RGBA_BYTE_COUNT);
  const texture = buildTextureBytes();
  for (let y = 0; y < IMAGE_SCENE_HEIGHT; y += 1) {
    for (let x = 0; x < IMAGE_SCENE_WIDTH; x += 1) {
      let color = IMAGE_SCENE.background;
      if (
        x >= IMAGE_SCENE.rect.x &&
        x < IMAGE_SCENE.rect.x + IMAGE_SCENE.rect.width &&
        y >= IMAGE_SCENE.rect.y &&
        y < IMAGE_SCENE.rect.y + IMAGE_SCENE.rect.height
      ) {
        const tx = x - IMAGE_SCENE.rect.x;
        const ty = y - IMAGE_SCENE.rect.y;
        const texelOffset = (ty * IMAGE_TEXTURE_WIDTH + tx) * 4;
        color = [
          texture[texelOffset],
          texture[texelOffset + 1],
          texture[texelOffset + 2],
          texture[texelOffset + 3],
        ];
      }
      bytes.set(color, (y * IMAGE_SCENE_WIDTH + x) * 4);
    }
  }
  return bytes;
};

export const buildImageFixture = () => {
  const textureBytes = buildTextureBytes();
  const uploadBytes = buildPaddedTextureUploadBytes();
  const bytes = buildCpuReferenceBytes();
  const checksum = fnv1a64Bytes(bytes);
  let nonClearPixelCount = 0;
  let imagePixelCount = 0;
  for (let y = 0; y < IMAGE_SCENE_HEIGHT; y += 1) {
    for (let x = 0; x < IMAGE_SCENE_WIDTH; x += 1) {
      const pixel = pixelAt(bytes, x, y);
      const inside =
        x >= IMAGE_SCENE.rect.x &&
        x < IMAGE_SCENE.rect.x + IMAGE_SCENE.rect.width &&
        y >= IMAGE_SCENE.rect.y &&
        y < IMAGE_SCENE.rect.y + IMAGE_SCENE.rect.height;
      if (inside) imagePixelCount += 1;
      if (
        pixel[0] !== IMAGE_SCENE.background[0] ||
        pixel[1] !== IMAGE_SCENE.background[1] ||
        pixel[2] !== IMAGE_SCENE.background[2] ||
        pixel[3] !== IMAGE_SCENE.background[3]
      ) {
        nonClearPixelCount += 1;
      }
    }
  }
  if (imagePixelCount !== 256 || nonClearPixelCount !== 256) {
    throw new Error(
      `image fixture pixel counts mismatch: image=${imagePixelCount}, nonClear=${nonClearPixelCount}`,
    );
  }
  const probes = IMAGE_PROBES.map(probe => ({
    label: probe.label,
    x: probe.x,
    y: probe.y,
    kind: IMAGE_PROBE_KIND_LABELS[probe.kind],
    rgba: pixelAt(bytes, probe.x, probe.y),
  }));
  return {
    textureBytes,
    uploadBytes,
    uploadBytesPerRow: IMAGE_TEXTURE_UPLOAD_BYTES_PER_ROW,
    uploadRows: IMAGE_TEXTURE_UPLOAD_ROWS,
    bytes,
    checksum,
    nonClearPixelCount,
    imagePixelCount,
    probes,
  };
};

const pixelClassAt = (x, y) =>
  x >= IMAGE_SCENE.rect.x &&
  x < IMAGE_SCENE.rect.x + IMAGE_SCENE.rect.width &&
  y >= IMAGE_SCENE.rect.y &&
  y < IMAGE_SCENE.rect.y + IMAGE_SCENE.rect.height
    ? "imageDraw"
    : "background";

const maxChannelDelta = (actual, expected, offset) => {
  let delta = 0;
  for (let channel = 0; channel < 4; channel += 1) {
    const a = actual[offset + channel] ?? 0;
    const e = expected[offset + channel] ?? 0;
    delta = Math.max(delta, Math.abs(a - e));
  }
  return delta;
};

export const analyzeImageReadback = actualBytes => {
  const actual = Uint8Array.from(actualBytes);
  const expected = buildCpuReferenceBytes();
  const fixture = buildImageFixture();
  const expectedByteCount = expected.length;
  const actualByteCount = actual.length;
  const actualChecksum = fnv1a64Bytes(actual);
  const checksumMatches = actualChecksum === fixture.checksum;
  let readbackMatchesCpu = actualByteCount === expectedByteCount;
  let backgroundExact = true;
  let imageExact = true;
  let imageMaxDelta = 0;
  let nonClearPixelCount = 0;
  let imagePixelCount = 0;
  const background = IMAGE_SCENE.background;
  for (let i = 0; i < IMAGE_PIXEL_COUNT; i += 1) {
    const offset = i * 4;
    const x = i % IMAGE_SCENE_WIDTH;
    const y = Math.floor(i / IMAGE_SCENE_WIDTH);
    const pixelClass = pixelClassAt(x, y);
    const delta =
      offset + 4 <= expectedByteCount
        ? maxChannelDelta(actual, expected, offset)
        : 255;
    if (delta !== 0) readbackMatchesCpu = false;
    if (
      offset + 4 <= actualByteCount &&
      (actual[offset] !== background[0] ||
        actual[offset + 1] !== background[1] ||
        actual[offset + 2] !== background[2] ||
        actual[offset + 3] !== background[3])
    ) {
      nonClearPixelCount += 1;
    }
    if (pixelClass === "imageDraw") {
      imagePixelCount += 1;
      imageMaxDelta = Math.max(imageMaxDelta, delta);
      if (delta !== 0) imageExact = false;
    } else if (delta !== 0) {
      backgroundExact = false;
    }
  }
  const probes = fixture.probes.map(probe => {
    const offset =
      (probe.y * IMAGE_SCENE_WIDTH + probe.x) * 4;
    const actualRgba =
      offset + 4 <= actualByteCount
        ? [
            actual[offset],
            actual[offset + 1],
            actual[offset + 2],
            actual[offset + 3],
          ]
        : [0, 0, 0, 0];
    return {
      label: probe.label,
      x: probe.x,
      y: probe.y,
      kind: probe.kind,
      expectedRgba: [...probe.rgba],
      actualRgba,
      matches: actualRgba.every((value, index) => value === probe.rgba[index]),
    };
  });
  return {
    expectedByteCount,
    actualByteCount,
    expectedChecksum: fixture.checksum,
    actualChecksum,
    checksumMatches,
    readbackMatchesCpu,
    backgroundExact,
    imageExact,
    imageMaxDelta,
    imageParity: imageExact ? "exact" : "partial",
    nonClearPixelCount,
    imagePixelCount,
    probes,
  };
};

const writeFloat32Le = (view, byteOffset, value) => {
  view.setFloat32(byteOffset, value, true);
};

const writeUint32Le = (view, byteOffset, value) => {
  view.setUint32(byteOffset, value >>> 0, true);
};

const clipX = (x, width) => (x / width) * 2 - 1;
const clipY = (y, height) => 1 - (y / height) * 2;

export const buildExpectedImageEncoding = () => {
  const rect = IMAGE_SCENE.rect;
  const corners = [
    [rect.x, rect.y, 0, 0],
    [rect.x + rect.width, rect.y, 1, 0],
    [rect.x, rect.y + rect.height, 0, 1],
    [rect.x + rect.width, rect.y + rect.height, 1, 1],
  ];
  const vertexBytes = new Uint8Array(IMAGE_VERTEX_COUNT * IMAGE_VERTEX_STRIDE_BYTES);
  const view = new DataView(vertexBytes.buffer);
  for (const [cornerIndex, [x, y, u, v]] of corners.entries()) {
    const offset = cornerIndex * IMAGE_VERTEX_STRIDE_BYTES;
    writeFloat32Le(view, offset, clipX(x, IMAGE_SCENE_WIDTH));
    writeFloat32Le(view, offset + 4, clipY(y, IMAGE_SCENE_HEIGHT));
    writeFloat32Le(view, offset + 8, u);
    writeFloat32Le(view, offset + 12, v);
  }
  const indices = new Uint8Array(IMAGE_INDEX_COUNT * 4);
  const indexView = new DataView(indices.buffer);
  [0, 1, 2, 2, 1, 3].forEach((value, index) => {
    writeUint32Le(indexView, index * 4, value);
  });
  return {
    vertexBytes,
    vertexWords: toLittleEndianWords(vertexBytes),
    indices,
    indexWords: toLittleEndianWords(indices),
    draws: [{ firstIndex: 0, indexCount: IMAGE_INDEX_COUNT }],
    uploadBytes: buildPaddedTextureUploadBytes(),
    uploadWords: toLittleEndianWords(buildPaddedTextureUploadBytes()),
    uploadBytesPerRow: IMAGE_TEXTURE_UPLOAD_BYTES_PER_ROW,
    uploadRows: IMAGE_TEXTURE_UPLOAD_ROWS,
    vertexCount: IMAGE_VERTEX_COUNT,
    indexCount: IMAGE_INDEX_COUNT,
    drawCount: IMAGE_DRAW_COUNT,
    vertexStrideBytes: IMAGE_VERTEX_STRIDE_BYTES,
  };
};

export const mutatedImageFixtureBytes = offset => {
  const bytes = Uint8Array.from(buildCpuReferenceBytes());
  bytes[offset] = (bytes[offset] + 1) % 256;
  return bytes;
};

export const imageReferenceEvidence = fixture => ({
  checksum: fixture.checksum,
  nonClearPixelCount: fixture.nonClearPixelCount,
  imagePixelCount: fixture.imagePixelCount,
  probes: fixture.probes.map(probe => ({
    ...probe,
    rgba: [...probe.rgba],
  })),
  bytesBase64: bytesToBase64(fixture.bytes),
});
