import {
  EXPECTED_CPU_CHECKSUM,
  EXPECTED_GRADIENT_PIXEL_COUNT,
  EXPECTED_NON_CLEAR_PIXEL_COUNT,
  EXPECTED_OPAQUE_PIXEL_COUNT,
  EXPECTED_PROBES,
  DRAW_COUNT,
  HEIGHT,
  INDEX_COUNT,
  PIXEL_COUNT,
  PROBES,
  PROBE_KIND_LABELS,
  SCENE_WIDTH,
  VERTEX_COUNT,
  VERTEX_STRIDE_BYTES,
  fnv1a64Bytes,
  pixelAt,
} from "./contract.mjs";

export const FIXTURE_SCENE = Object.freeze({
  width: SCENE_WIDTH,
  height: HEIGHT,
  background: [248, 250, 252, 255],
  solidRect: { x: 4, y: 4, width: 20, height: 14, color: [24, 84, 214, 255] },
  gradientRect: {
    x: 24,
    y: 18,
    width: 32,
    height: 24,
    x0: 24,
    y0: 18,
    x1: 56,
    y1: 18,
    startColor: [250, 190, 48, 255],
    endColor: [126, 38, 176, 255],
  },
});

const clampByte = value => Math.max(0, Math.min(255, Math.trunc(value)));

const gradientPixel = pixelX => {
  const t = ((pixelX + 0.5 - 24) * 32) / 1024;
  const clamped = Math.max(0, Math.min(1, t));
  const channels = [250, 190, 48, 255].map((start, channel) => {
    if (channel === 3) return start;
    const end = [126, 38, 176, 255][channel];
    return clampByte(start + (end - start) * clamped + 0.5);
  });
  return channels;
};

export const buildCpuReferenceBytes = () => {
  const bytes = new Uint8Array(PIXEL_COUNT * 4);
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < SCENE_WIDTH; x += 1) {
      let color = FIXTURE_SCENE.background;
      if (x >= 4 && x < 24 && y >= 4 && y < 18) {
        color = FIXTURE_SCENE.solidRect.color;
      } else if (x >= 24 && x < 56 && y >= 18 && y < 42) {
        color = gradientPixel(x);
      }
      const offset = (y * SCENE_WIDTH + x) * 4;
      bytes[offset] = color[0];
      bytes[offset + 1] = color[1];
      bytes[offset + 2] = color[2];
      bytes[offset + 3] = color[3];
    }
  }
  return bytes;
};

export const buildCpuReferenceFixture = () => {
  const bytes = buildCpuReferenceBytes();
  const checksum = fnv1a64Bytes(bytes);
  if (checksum !== EXPECTED_CPU_CHECKSUM) {
    throw new Error(
      `fixture generator checksum ${checksum} does not match MoonBit CPU reference ${EXPECTED_CPU_CHECKSUM}`,
    );
  }
  let nonClear = 0;
  let opaque = 0;
  let gradient = 0;
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < SCENE_WIDTH; x += 1) {
      if (x >= 4 && x < 24 && y >= 4 && y < 18) opaque += 1;
      if (x >= 24 && x < 56 && y >= 18 && y < 42) gradient += 1;
      const pixel = pixelAt(bytes, x, y);
      if (
        pixel[0] !== FIXTURE_SCENE.background[0] ||
        pixel[1] !== FIXTURE_SCENE.background[1] ||
        pixel[2] !== FIXTURE_SCENE.background[2] ||
        pixel[3] !== FIXTURE_SCENE.background[3]
      ) {
        nonClear += 1;
      }
    }
  }
  if (
    nonClear !== EXPECTED_NON_CLEAR_PIXEL_COUNT ||
    opaque !== EXPECTED_OPAQUE_PIXEL_COUNT ||
    gradient !== EXPECTED_GRADIENT_PIXEL_COUNT
  ) {
    throw new Error(
      `fixture pixel counts mismatch: nonClear=${nonClear}, opaque=${opaque}, gradient=${gradient}`,
    );
  }
  const probes = PROBES.map(probe => ({
    label: probe.label,
    x: probe.x,
    y: probe.y,
    kind: PROBE_KIND_LABELS[probe.kind],
    rgba: pixelAt(bytes, probe.x, probe.y),
  }));
  for (const probe of probes) {
    const expected = EXPECTED_PROBES[probe.label];
    if (probe.rgba.some((value, index) => value !== expected[index])) {
      throw new Error(
        `fixture probe ${probe.label} is ${probe.rgba}, expected ${expected}`,
      );
    }
  }
  return {
    bytes,
    checksum,
    nonClearPixelCount: nonClear,
    opaquePixelCount: opaque,
    gradientPixelCount: gradient,
    probes,
  };
};

const pixelClassAt = (x, y) => {
  if (x >= 4 && x < 24 && y >= 4 && y < 18) return "opaqueRect";
  if (x >= 24 && x < 56 && y >= 18 && y < 42) return "gradientRect";
  return "background";
};

const maxChannelDelta = (actual, expected, offset) => {
  let delta = 0;
  for (let channel = 0; channel < 4; channel += 1) {
    const a = actual[offset + channel] ?? 0;
    const e = expected[offset + channel] ?? 0;
    delta = Math.max(delta, Math.abs(a - e));
  }
  return delta;
};

export const analyzeGeometryReadback = actualBytes => {
  const actual = Uint8Array.from(actualBytes);
  const expected = buildCpuReferenceBytes();
  const expectedByteCount = expected.length;
  const actualByteCount = actual.length;
  const actualChecksum = fnv1a64Bytes(actual);
  const checksumMatches = actualChecksum === EXPECTED_CPU_CHECKSUM;
  let readbackMatchesCpu = actualByteCount === expectedByteCount;
  let backgroundExact = true;
  let opaqueRectExact = true;
  let gradientExact = true;
  let gradientMaxDelta = 0;
  let nonClearPixelCount = 0;
  let opaquePixelCount = 0;
  let gradientPixelCount = 0;
  const background = FIXTURE_SCENE.background;
  for (let i = 0; i < PIXEL_COUNT; i += 1) {
    const offset = i * 4;
    const x = i % SCENE_WIDTH;
    const y = Math.floor(i / SCENE_WIDTH);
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
    if (pixelClass === "opaqueRect") {
      opaquePixelCount += 1;
      if (delta !== 0) opaqueRectExact = false;
    } else if (pixelClass === "gradientRect") {
      gradientPixelCount += 1;
      gradientMaxDelta = Math.max(gradientMaxDelta, delta);
      if (delta !== 0) gradientExact = false;
    } else if (delta !== 0) {
      backgroundExact = false;
    }
  }
  const probes = PROBES.map(probe => {
    const offset = (probe.y * SCENE_WIDTH + probe.x) * 4;
    const expectedRgba = EXPECTED_PROBES[probe.label];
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
      kind: PROBE_KIND_LABELS[probe.kind],
      expectedRgba: [...expectedRgba],
      actualRgba,
      matches: actualRgba.every((value, index) => value === expectedRgba[index]),
    };
  });
  return {
    expectedByteCount,
    actualByteCount,
    expectedChecksum: EXPECTED_CPU_CHECKSUM,
    actualChecksum,
    checksumMatches,
    readbackMatchesCpu,
    backgroundExact,
    opaqueRectExact,
    gradientExact,
    gradientMaxDelta,
    gradientParity: gradientExact ? "exact" : "partial",
    nonClearPixelCount,
    opaquePixelCount,
    gradientPixelCount,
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
const normalizedColor = color => color.map(value => value / 255);

export const buildExpectedGeometryEncoding = () => {
  const vertexWords = [];
  const pushQuad = ({
    rectangle,
    colorA,
    colorB,
    gradient,
    mode,
  }) => {
    const corners = [
      [rectangle.x, rectangle.y],
      [rectangle.x + rectangle.width, rectangle.y],
      [rectangle.x, rectangle.y + rectangle.height],
      [rectangle.x + rectangle.width, rectangle.y + rectangle.height],
    ];
    for (const [x, y] of corners) {
      const a = normalizedColor(colorA);
      const b = normalizedColor(colorB);
      vertexWords.push(
        clipX(x, SCENE_WIDTH),
        clipY(y, HEIGHT),
        a[0],
        a[1],
        a[2],
        a[3],
        b[0],
        b[1],
        b[2],
        b[3],
        gradient.x0,
        gradient.y0,
        gradient.dx,
        gradient.dy,
        gradient.lengthSquared,
        mode,
      );
    }
  };
  pushQuad({
    rectangle: FIXTURE_SCENE.solidRect,
    colorA: FIXTURE_SCENE.solidRect.color,
    colorB: FIXTURE_SCENE.solidRect.color,
    gradient: { x0: 0, y0: 0, dx: 0, dy: 0, lengthSquared: 0 },
    mode: 0,
  });
  const gradientRect = FIXTURE_SCENE.gradientRect;
  const dx = gradientRect.x1 - gradientRect.x0;
  const dy = gradientRect.y1 - gradientRect.y0;
  pushQuad({
    rectangle: gradientRect,
    colorA: gradientRect.startColor,
    colorB: gradientRect.endColor,
    gradient: {
      x0: gradientRect.x0,
      y0: gradientRect.y0,
      dx,
      dy,
      lengthSquared: dx * dx + dy * dy,
    },
    mode: 1,
  });

  const vertices = new Uint8Array(VERTEX_COUNT * VERTEX_STRIDE_BYTES);
  const vertexView = new DataView(vertices.buffer);
  for (let index = 0; index < vertexWords.length; index += 1) {
    writeFloat32Le(vertexView, index * 4, vertexWords[index]);
  }

  const indexWords = [];
  for (let rectIndex = 0; rectIndex < DRAW_COUNT; rectIndex += 1) {
    const base = rectIndex * 4;
    indexWords.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
  }
  const indices = new Uint8Array(INDEX_COUNT * 4);
  const indexView = new DataView(indices.buffer);
  for (let index = 0; index < indexWords.length; index += 1) {
    writeUint32Le(indexView, index * 4, indexWords[index]);
  }

  return {
    vertices,
    indices,
    vertexWords,
    indexWords,
    draws: [
      { firstIndex: 0, indexCount: 6 },
      { firstIndex: 6, indexCount: 6 },
    ],
  };
};
