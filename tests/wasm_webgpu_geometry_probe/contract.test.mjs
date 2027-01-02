#!/usr/bin/env node

import assert from "node:assert/strict";
import test from "node:test";

import {
  CANONICAL_PATHS,
  CLAIM_KEYS,
  CLAIM_SCOPE,
  EVIDENCE_BOUNDARY,
  EXPECTED_COUNTERS,
  EXPECTED_CPU_CHECKSUM,
  EXPECTED_DRAWS,
  EXPECTED_GRADIENT_PIXEL_COUNT,
  EXPECTED_INDEX_BUFFER_USAGE,
  EXPECTED_INDEX_BYTE_LENGTH,
  EXPECTED_INDEX_COUNT,
  EXPECTED_NON_CLEAR_PIXEL_COUNT,
  EXPECTED_OPAQUE_PIXEL_COUNT,
  EXPECTED_OUTPUT_TEXTURE_USAGE,
  EXPECTED_PROBE_POINTS,
  EXPECTED_READBACK_BUFFER_USAGE,
  EXPECTED_VERTEX_ATTRIBUTES,
  EXPECTED_VERTEX_BUFFER_USAGE,
  EXPECTED_VERTEX_BYTE_LENGTH,
  EXPECTED_VERTEX_COUNT,
  EXPECTED_VERTEX_STRIDE_BYTES,
  analyzeGeometryReadback,
  expectedReferenceBytes,
  fnv1a64,
} from "../../tools/validate-wasm-webgpu-geometry-report.mjs";
import {
  CLAIM_SCOPE as CONTRACT_CLAIM_SCOPE,
  EVIDENCE_BOUNDARY as CONTRACT_BOUNDARY,
  EXPECTED_CPU_CHECKSUM as CONTRACT_CPU_CHECKSUM,
  EXPECTED_GRADIENT_PIXEL_COUNT as CONTRACT_GRADIENT_COUNT,
  EXPECTED_NON_CLEAR_PIXEL_COUNT as CONTRACT_NON_CLEAR_COUNT,
  EXPECTED_OPAQUE_PIXEL_COUNT as CONTRACT_OPAQUE_COUNT,
  EXPECTED_PROBES,
  INDEX_BUFFER_USAGE,
  INDEX_COUNT,
  INDICES_PER_RECT,
  OUTPUT_TEXTURE_USAGE,
  PROBE_KIND_LABELS,
  PROBES,
  READBACK_BUFFER_USAGE,
  RGBA_BYTE_COUNT,
  VERTEX_ATTRIBUTES,
  VERTEX_BUFFER_USAGE,
  VERTEX_COUNT,
  VERTEX_STRIDE_BYTES,
} from "./contract.mjs";
import {
  analyzeGeometryReadback as fixtureAnalyzeReadback,
  buildCpuReferenceBytes,
  buildCpuReferenceFixture,
  buildExpectedGeometryEncoding,
  FIXTURE_SCENE,
} from "./geometry-fixture.mjs";
import { verifyFixtureContracts } from "./report-fixtures.mjs";

const closeTo = (actual, expected, epsilon = 1e-6) =>
  assert.ok(
    Math.abs(actual - expected) <= epsilon,
    `${actual} is not within ${epsilon} of ${expected}`,
  );

test("fixture contract constants match the validator and deterministic CPU reference", () => {
  assert.equal(CONTRACT_BOUNDARY, EVIDENCE_BOUNDARY);
  assert.equal(CONTRACT_CLAIM_SCOPE, CLAIM_SCOPE);
  assert.equal(CONTRACT_CPU_CHECKSUM, EXPECTED_CPU_CHECKSUM);
  assert.equal(CONTRACT_NON_CLEAR_COUNT, EXPECTED_NON_CLEAR_PIXEL_COUNT);
  assert.equal(CONTRACT_OPAQUE_COUNT, EXPECTED_OPAQUE_PIXEL_COUNT);
  assert.equal(CONTRACT_GRADIENT_COUNT, EXPECTED_GRADIENT_PIXEL_COUNT);
  assert.equal(RGBA_BYTE_COUNT, expectedReferenceBytes().length);
  assert.deepEqual([...CLAIM_KEYS], [
    "fullSunWebgpuRendering",
    "hardwareGpu",
    "physicalBrowserL3",
    "presentMs",
    "timing",
    "performance",
    "parityBeyondRecordedSubset",
    "superiority",
    "gatePass",
  ]);
  assert.equal(CANONICAL_PATHS.shader, "moui_sun_renderer/web/webgpu/geometry.wgsl");
  assert.equal(CANONICAL_PATHS.platform, "moui_sun_renderer/web/webgpu/platform.js");

  const reference = buildCpuReferenceFixture();
  assert.equal(reference.bytes.length, 12288);
  assert.equal(fnv1a64(reference.bytes), EXPECTED_CPU_CHECKSUM);
  assert.equal(reference.checksum, EXPECTED_CPU_CHECKSUM);
  assert.equal(reference.nonClearPixelCount, 1048);
  assert.equal(reference.opaquePixelCount, 280);
  assert.equal(reference.gradientPixelCount, 768);
  assert.equal(
    Buffer.compare(
      Buffer.from(buildCpuReferenceBytes()),
      Buffer.from(expectedReferenceBytes()),
    ),
    0,
  );
  assert.deepEqual(
    [...new Set(PROBES.map(probe => probe.kind))],
    [0, 1, 2],
  );
  assert.deepEqual([...PROBE_KIND_LABELS], [
    "background",
    "opaque-rect",
    "gradient",
  ]);
  const exactProbes = PROBES.map(probe => ({
    label: probe.label,
    x: probe.x,
    y: probe.y,
    kind: PROBE_KIND_LABELS[probe.kind],
    rgba: EXPECTED_PROBES[probe.label],
  }));
  for (const [index, probe] of reference.probes.entries()) {
    assert.deepEqual(
      { label: probe.label, x: probe.x, y: probe.y, kind: probe.kind, rgba: probe.rgba },
      { ...expectedExactProbe(exactProbes[index], PROBES[index].kind) },
    );
  }
  assert.deepEqual(
    { ...verifyFixtureContracts() },
    {
      checksum: EXPECTED_CPU_CHECKSUM,
      nonClearPixelCount: 1048,
      opaquePixelCount: 280,
      gradientPixelCount: 768,
      vertexCount: 8,
      indexCount: 12,
      drawCount: 2,
    },
  );
});

const expectedExactProbe = (probe, numericKind) => ({
  label: probe.label,
  x: probe.x,
  y: probe.y,
  kind: PROBE_KIND_LABELS[numericKind],
  rgba: probe.rgba,
});

test("geometry encoding fixes the buffer layout and scalar float/word values", () => {
  assert.deepEqual(
    [VERTEX_BUFFER_USAGE, INDEX_BUFFER_USAGE, OUTPUT_TEXTURE_USAGE, READBACK_BUFFER_USAGE],
    [
      EXPECTED_VERTEX_BUFFER_USAGE,
      EXPECTED_INDEX_BUFFER_USAGE,
      EXPECTED_OUTPUT_TEXTURE_USAGE,
      EXPECTED_READBACK_BUFFER_USAGE,
    ],
  );
  assert.deepEqual(
    [...VERTEX_ATTRIBUTES],
    EXPECTED_VERTEX_ATTRIBUTES.map(attribute => ({ ...attribute })),
  );
  assert.equal(VERTEX_COUNT, EXPECTED_VERTEX_COUNT);
  assert.equal(INDEX_COUNT, EXPECTED_INDEX_COUNT);
  assert.equal(VERTEX_STRIDE_BYTES, EXPECTED_VERTEX_STRIDE_BYTES);
  assert.equal(INDICES_PER_RECT, 6);

  const encoding = buildExpectedGeometryEncoding();
  assert.equal(encoding.vertices.length, EXPECTED_VERTEX_BYTE_LENGTH);
  assert.equal(encoding.indices.length, EXPECTED_INDEX_BYTE_LENGTH);
  assert.equal(encoding.vertexWords.length, EXPECTED_VERTEX_COUNT * 16);
  assert.equal(encoding.indexWords.length, EXPECTED_INDEX_COUNT);
  assert.deepEqual(
    encoding.draws,
    EXPECTED_DRAWS.map(draw => ({ ...draw })),
  );
  assert.deepEqual(encoding.indexWords, [
    0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7,
  ]);

  const solidRect = FIXTURE_SCENE.solidRect;
  closeTo(encoding.vertexWords[0], (solidRect.x / 64) * 2 - 1);
  closeTo(encoding.vertexWords[1], 1 - (solidRect.y / 48) * 2);
  closeTo(encoding.vertexWords[2], 24 / 255);
  closeTo(encoding.vertexWords[3], 84 / 255);
  closeTo(encoding.vertexWords[4], 214 / 255);
  closeTo(encoding.vertexWords[5], 1);
  closeTo(encoding.vertexWords[6], 24 / 255);
  closeTo(encoding.vertexWords[7], 84 / 255);
  closeTo(encoding.vertexWords[8], 214 / 255);
  closeTo(encoding.vertexWords[9], 1);
  assert.equal(encoding.vertexWords[10], 0);
  assert.equal(encoding.vertexWords[11], 0);
  assert.equal(encoding.vertexWords[12], 0);
  assert.equal(encoding.vertexWords[13], 0);
  assert.equal(encoding.vertexWords[14], 0);
  assert.equal(encoding.vertexWords[15], 0);

  const gradientWordOffset = 4 * 16;
  assert.equal(encoding.vertexWords[gradientWordOffset + 15], 1);
  assert.equal(encoding.vertexWords[gradientWordOffset + 10], 24);
  assert.equal(encoding.vertexWords[gradientWordOffset + 11], 18);
  assert.equal(encoding.vertexWords[gradientWordOffset + 12], 32);
  assert.equal(encoding.vertexWords[gradientWordOffset + 13], 0);
  assert.equal(encoding.vertexWords[gradientWordOffset + 14], 1024);
  closeTo(encoding.vertexWords[gradientWordOffset + 2], 250 / 255);
  closeTo(encoding.vertexWords[gradientWordOffset + 6], 126 / 255);
});

test("fixture parity analyzer matches the validator for exact, partial gradient, and opaque failures", () => {
  const exactBytes = buildCpuReferenceBytes();
  const exactValidator = analyzeGeometryReadback(exactBytes);
  const exactFixture = fixtureAnalyzeReadback(exactBytes);
  assert.deepEqual(exactFixture, exactValidator);
  assert.equal(exactValidator.gradientParity, "exact");
  assert.equal(exactValidator.checksumMatches, true);
  assert.equal(exactValidator.readbackMatchesCpu, true);
  assert.equal(exactValidator.opaqueRectExact, true);
  assert.equal(exactValidator.gradientMaxDelta, 0);
  assert.equal(exactValidator.nonClearPixelCount, 1048);
  assert.equal(exactValidator.opaquePixelCount, 280);
  assert.equal(exactValidator.gradientPixelCount, 768);

  const partialBytes = Uint8Array.from(exactBytes);
  const gradientOffset = (30 * 64 + 40) * 4;
  partialBytes[gradientOffset] = (partialBytes[gradientOffset] + 1) % 256;
  const partialValidator = analyzeGeometryReadback(partialBytes);
  const partialFixture = fixtureAnalyzeReadback(partialBytes);
  assert.deepEqual(partialFixture, partialValidator);
  assert.equal(partialValidator.gradientParity, "partial");
  assert.equal(partialValidator.gradientExact, false);
  assert.equal(partialValidator.gradientMaxDelta, 1);
  assert.equal(partialValidator.checksumMatches, false);
  assert.equal(partialValidator.readbackMatchesCpu, false);
  assert.equal(partialValidator.backgroundExact, true);
  assert.equal(partialValidator.opaqueRectExact, true);
  assert.equal(partialValidator.nonClearPixelCount, 1048);
  assert.equal(partialValidator.opaquePixelCount, 280);
  assert.equal(partialValidator.gradientPixelCount, 768);
  assert.equal(partialValidator.probes[5].matches, false);

  const opaqueBytes = Uint8Array.from(exactBytes);
  const opaqueOffset = (4 * 64 + 4) * 4;
  opaqueBytes[opaqueOffset + 1] = (opaqueBytes[opaqueOffset + 1] + 1) % 256;
  const opaqueValidator = analyzeGeometryReadback(opaqueBytes);
  const opaqueFixture = fixtureAnalyzeReadback(opaqueBytes);
  assert.deepEqual(opaqueFixture, opaqueValidator);
  assert.equal(opaqueValidator.opaqueRectExact, false);
  assert.equal(opaqueValidator.backgroundExact, true);
  assert.equal(opaqueValidator.gradientExact, true);
  assert.equal(opaqueValidator.gradientParity, "exact");
  assert.equal(opaqueValidator.checksumMatches, false);
  assert.equal(opaqueValidator.probes[2].matches, false);

  const shortened = Uint8Array.from(exactBytes.subarray(0, exactBytes.length - 4));
  const shortValidator = analyzeGeometryReadback(shortened);
  assert.equal(shortValidator.actualByteCount, 12284);
  assert.equal(shortValidator.expectedByteCount, 12288);
  assert.equal(shortValidator.readbackMatchesCpu, false);
  assert.equal(shortValidator.backgroundExact, false);
});

test("expected probes preserve the documented corner and center RGBA values", () => {
  assert.deepEqual(EXPECTED_PROBES["background-top-left"], [248, 250, 252, 255]);
  assert.deepEqual(EXPECTED_PROBES["opaque-rect-corner"], [24, 84, 214, 255]);
  assert.deepEqual(EXPECTED_PROBES["opaque-rect-center"], [24, 84, 214, 255]);
  assert.deepEqual(EXPECTED_PROBES["gradient-start"], [248, 188, 50, 255]);
  assert.deepEqual(EXPECTED_PROBES["gradient-center"], [186, 112, 114, 255]);
  assert.deepEqual(EXPECTED_PROBES["gradient-right-edge"], [128, 40, 174, 255]);
  assert.deepEqual(
    [...EXPECTED_PROBE_POINTS.map(point => point.label)],
    [...PROBES.map(probe => probe.label)],
  );
});
