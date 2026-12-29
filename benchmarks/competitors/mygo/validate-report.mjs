#!/usr/bin/env node

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const REPORT_SCHEMA_VERSION = 1;
export const REPORT_KIND = "moui-sun-mygo-cpu-bench";
export const PAIRED_REPORT_KIND = "moui-sun-mygo-paired-cpu-bench";
export const PROFILE_NAMES = ["full", "smoke", "paired"];
export const EXPECTED_MEASURED_SCENES = [
  "rect",
  "rounded",
  "gradient",
  "shadow",
  "text",
  "image",
  "clip",
  "transform",
];
export const EXPECTED_SCENE_IDS = [...EXPECTED_MEASURED_SCENES, "layer"];
export const EXPECTED_MINIMUM_GO = "1.27.3";
export const EXPECTED_MYGO_VERSION = "v1.0.0-beta.14";
export const EXPECTED_MYGO_COMMIT = "de401c21db371f73ddabc8e84c596c78105f31ac";
export const EXPECTED_MYGO_PUBLISHED_AT = "2026-12-17T19:24:32Z";
export const EXPECTED_MYGO_CHECKSUM =
  "h1:4H3bIkT94odXl/WHvI5QoVVt96+JXWMOJY/EyUUiw64=";
export const EXPECTED_MYGO_ZIP_SHA256 =
  "sha256:947fde08adc78a2aef6bc68f4df242fe131483dfc56b37b6aada4d1b171fc796";
export const EXPECTED_MYGO_MOD_SHA256 =
  "sha256:cfc505739c6538d940370ecf375d1f4e6e97eafb7488f3dbb6c546cac41e740f";
export const HARNESS_FILES = [
  "go.mod",
  "go.sum",
  "main.go",
  "scenes.go",
  "gate.go",
  "stats.go",
  "metadata.go",
  "paired_test.go",
  "stats_test.go",
  "gate_test.go",
  "validate-report.mjs",
  "validate-report.test.mjs",
  "repeat-consistency.mjs",
  "repeat-consistency.test.mjs",
  "test-fixture.mjs",
  "baseline-context.json",
  "baseline-context.md",
  "README.md",
];
export const BASELINE_CONTEXT_PATH =
  "benchmarks/competitors/mygo/baseline-context.json";

export const SCENE_DEFINITIONS = {
  rect: {
    description: "clear plus a 64-cell opaque/translucent FillRect grid",
    clear: { r: 247, g: 250, b: 255, a: 255 },
    coverage: { min: 0.7, max: 0.82 },
    expectedPainters: 1,
    specificKind: "coverage-bounds",
  },
  rounded: {
    description: "36 rounded fills with mixed fills and one stroked ring",
    clear: { r: 242, g: 245, b: 250, a: 255 },
    coverage: { min: 0.65, max: 0.78 },
    expectedPainters: 1,
    specificKind: "coverage-bounds",
  },
  gradient: {
    description: "four large diagonal rounded gradients plus eight gradient bars",
    clear: { r: 250, g: 250, b: 250, a: 255 },
    coverage: { min: 0.82, max: 0.94 },
    expectedPainters: 1,
    specificKind: "coverage-bounds",
  },
  shadow: {
    description: "four cached rounded shadows plus one live full-surface blur filter",
    clear: { r: 242, g: 242, b: 245, a: 255 },
    coverage: { min: 0.8, max: 0.95 },
    expectedPainters: 2,
    specificKind: "shadow-blur-material",
  },
  text: {
    description: "eight 32 px text runs, mask cache warm after warmup",
    clear: { r: 255, g: 255, b: 255, a: 255 },
    coverage: { min: 0.03, max: 0.18 },
    expectedPainters: 1,
    specificKind: "text-line-bands",
  },
  image: {
    description:
      "eight bilinear-scaled 64x64 checker bitmap draws covering 120x180 frames",
    clear: { r: 240, g: 242, b: 247, a: 255 },
    coverage: { min: 0.6, max: 0.7 },
    expectedPainters: 1,
    specificKind: "image-destination-regions",
  },
  clip: {
    description: "four narrow clip bands over 72 oversized rounded rows",
    clear: { r: 245, g: 247, b: 252, a: 255 },
    coverage: { min: 0.62, max: 0.75 },
    expectedPainters: 1,
    specificKind: "clip-band-regions",
  },
  transform: {
    description: "identity rounded grid plus two rotated gradient cards",
    clear: { r: 247, g: 247, b: 250, a: 255 },
    coverage: { min: 0.7, max: 0.84 },
    expectedPainters: 1,
    specificKind: "coverage-bounds",
  },
};

export const LAYER_SCENE = {
  id: "layer",
  status: "unavailable",
  description:
    "three full-surface layers with opacity, SourceOver/Multiply/Screen blending, gradients and rounded content",
  skipReason:
    "MyGo v1.0.0-beta.14 exposes grouped element opacity and masks, but no public full-surface layer/compositing API equivalent to Sun's PushLayer(opacity, SourceOver|Multiply|Screen) stack; timing or checksum is not invented.",
};

export const EXPECTED_PROTOCOL = {
  id: "mygo-headless-cpu-512-v1",
  sceneWidth: 512,
  sceneHeight: 512,
  scaleFactor: 1,
  buildMode: "release",
  timedOperation:
    "fresh ui.Render(view, 512, 512, 1) with MYGO_GPU=0; each timed render mounts/lays out/paints and allocates a 512x512 RGBA frame",
  clock: "Go time.Now/time.Since monotonic wall clock around each fresh ui.Render",
  statistic:
    "per-iteration timing; median; nearest-rank p95; raw samples retained",
};

export const EXPECTED_PAIRED_PROTOCOL = {
  id: "mygo-paired-raster-512-v1",
  sceneWidth: 512,
  sceneHeight: 512,
  scaleFactor: 1,
  buildMode: "release",
  timedOperation:
    "ui.NewTester built once per scene (mount/layout/paint excluded); each timed Tester.Image() rasterizes the prebuilt display list on the CPU with MYGO_GPU=0 and allocates a 512x512 RGBA frame",
  clock: "Go time.Now/time.Since monotonic wall clock around each Tester.Image() call",
  statistic:
    "per-iteration timing; median; nearest-rank p95; raw samples retained",
};


export const EXPECTED_PAIRED_WORKLOAD_BOUNDARY = {
  class: "paired-raster-prebuilt-display-list",
  baselineClass: "renderer-frame-work-only",
  includes: [
    "CPU rasterization of a prebuilt display list through Tester.Image() on the MYGO_GPU=0 path",
    "fresh 512x512 *image.RGBA frame allocation per rasterization",
  ],
  baselineIncludes: [
    "Sun renderer work for a prebuilt draw-command batch through SunRasterRenderer.render",
    "UI mount, layout, paint-command construction, and presentation excluded on both sides",
  ],
  paired: true,
  pooled: false,
  ratiosComputed: false,
  superiorityClaimed: false,
};

export const EXPECTED_WORKLOAD_BOUNDARY = {
  class: "full-headless-render-pipeline",
  baselineClass: "renderer-frame-work-only",
  includes: [
    "UI tree mount and layout",
    "Paint command construction through public MyGo Painter APIs",
    "CPU rasterization on the MYGO_GPU=0 path",
    "fresh 512x512 *image.RGBA frame allocation",
  ],
  baselineIncludes: [
    "Sun/Skia renderer work for a prebuilt draw-command batch",
    "presentation and UI framework overhead excluded by the baseline protocol",
  ],
  paired: false,
  pooled: false,
  ratiosComputed: false,
  superiorityClaimed: false,
};

const SCENE_WIDTH = 512;
const SCENE_HEIGHT = 512;
const PIXEL_COUNT = SCENE_WIDTH * SCENE_HEIGHT;
const STRIDE = SCENE_WIDTH * 4;
const PIX_LENGTH = STRIDE * SCENE_HEIGHT;
const ALPHA_255_COUNT = PIXEL_COUNT;
const SHADOW_BAND_Y_MIN = 252;
const SHADOW_BAND_Y_MAX = 344;
const MIN_SHADOW_MATERIAL_DIFFERENCE = 1000;
const SHA256_PREFIX_PATTERN = /^sha256:[0-9a-f]{64}$/;
const H1_PREFIX_PATTERN = /^h1:/;
const HEX40_PATTERN = /^[0-9a-f]{40}$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const RFC3339_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isInteger(value) {
  return Number.isInteger(value);
}

function addExactKeys(errors, path, value, expectedKeys) {
  if (!isObject(value)) {
    errors.push(`${path}: must be an object`);
    return false;
  }
  const actual = Object.keys(value).sort();
  const expected = [...expectedKeys].sort();
  if (
    actual.length !== expected.length ||
    actual.some((key, index) => key !== expected[index])
  ) {
    errors.push(
      `${path}: keys must be exactly ${expected.join(", ")} (got ${actual.join(", ")})`,
    );
    return false;
  }
  return true;
}

function requireString(errors, path, value, options = {}) {
  if (!isNonEmptyString(value)) {
    errors.push(`${path}: must be a non-empty string`);
    return "";
  }
  if (options.pattern && !options.pattern.test(value)) {
    errors.push(
      `${path}: must match ${options.label ?? options.pattern}; got ${JSON.stringify(value)}`,
    );
  }
  if (options.exact !== undefined && value !== options.exact) {
    errors.push(`${path}: must equal ${JSON.stringify(options.exact)}; got ${JSON.stringify(value)}`);
  }
  if (options.prefix && !value.startsWith(options.prefix)) {
    errors.push(`${path}: must start with ${JSON.stringify(options.prefix)}`);
  }
  if (options.includes && !value.includes(options.includes)) {
    errors.push(`${path}: must include ${JSON.stringify(options.includes)}`);
  }
  return value;
}

function requireBoolean(errors, path, value, expected) {
  if (typeof value !== "boolean") {
    errors.push(`${path}: must be a boolean`);
    return false;
  }
  if (expected !== undefined && value !== expected) {
    errors.push(`${path}: must be ${expected}; got ${value}`);
  }
  return value === expected;
}

function requireInteger(errors, path, value, minimum, expected) {
  if (!isInteger(value)) {
    errors.push(`${path}: must be an integer`);
    return NaN;
  }
  if (minimum !== undefined && value < minimum) {
    errors.push(`${path}: must be >= ${minimum}; got ${value}`);
  }
  if (expected !== undefined && value !== expected) {
    errors.push(`${path}: must be ${expected}; got ${value}`);
  }
  return value;
}

function requireFiniteNumber(errors, path, value, minimum = 0) {
  if (!isFiniteNumber(value)) {
    errors.push(`${path}: must be a finite number`);
    return NaN;
  }
  if (value < minimum) {
    errors.push(`${path}: must be >= ${minimum}; got ${value}`);
  }
  return value;
}

function requireArray(errors, path, value) {
  if (!Array.isArray(value)) {
    errors.push(`${path}: must be an array`);
    return false;
  }
  return true;
}

function requireSha256(errors, path, value) {
  if (!isNonEmptyString(value) || !SHA256_PREFIX_PATTERN.test(value)) {
    errors.push(`${path}: must be sha256:<64 lowercase hex>`);
    return "";
  }
  return value;
}

function requireHex40(errors, path, value) {
  if (!isNonEmptyString(value) || !HEX40_PATTERN.test(value)) {
    errors.push(`${path}: must be a 40-character lowercase hex commit`);
    return "";
  }
  return value;
}

function parseVersionParts(text) {
  const normalized = String(text).trim().replace(/^go/, "").replace(/^v/, "");
  if (!/^\d+(?:\.\d+){1,2}$/.test(normalized)) return null;
  return normalized.split(".").map(Number);
}

function versionAtLeast(current, minimum) {
  const currentParts = parseVersionParts(current);
  const minimumParts = parseVersionParts(minimum);
  if (!currentParts || !minimumParts) return false;
  const length = Math.max(currentParts.length, minimumParts.length);
  for (let index = 0; index < length; index += 1) {
    const currentValue = currentParts[index] ?? 0;
    const minimumValue = minimumParts[index] ?? 0;
    if (currentValue > minimumValue) return true;
    if (currentValue < minimumValue) return false;
  }
  return true;
}

function isInsideRoot(root, target) {
  if (!isAbsolute(root) || !isAbsolute(target)) return false;
  const relativePath = relative(resolve(root), resolve(target));
  return (
    relativePath === "" ||
    (relativePath !== ".." &&
      !relativePath.startsWith(`..${process.platform === "win32" ? "\\" : "/"}`) &&
      !isAbsolute(relativePath))
  );
}

function recomputeHarnessFingerprint(files, names = [...HARNESS_FILES].sort()) {
  const manifest = names.map(name => `${name} ${files[name]}\n`).join("");
  return `sha256:${createHash("sha256").update(manifest).digest("hex")}`;
}

function validateClearRgba(errors, path, value, expected) {
  if (!addExactKeys(errors, path, value, ["r", "g", "b", "a"])) return;
  for (const channel of ["r", "g", "b", "a"]) {
    requireInteger(errors, `${path}.${channel}`, value[channel], 0, expected[channel]);
    if (value[channel] > 255) {
      errors.push(`${path}.${channel}: must be <= 255`);
    }
  }
}

function validateFrame(errors, path, frame, definition) {
  if (
    !addExactKeys(errors, path, frame, [
      "width",
      "height",
      "stride",
      "pixLength",
      "alpha255",
      "checksum",
      "nonclearPixels",
      "nonclearFraction",
      "clearRGBA",
      "coverageBounds",
    ])
  ) {
    return null;
  }
  requireInteger(errors, `${path}.width`, frame.width, 0, SCENE_WIDTH);
  requireInteger(errors, `${path}.height`, frame.height, 0, SCENE_HEIGHT);
  requireInteger(errors, `${path}.stride`, frame.stride, 0, STRIDE);
  requireInteger(errors, `${path}.pixLength`, frame.pixLength, 0, PIX_LENGTH);
  requireInteger(errors, `${path}.alpha255`, frame.alpha255, 0, ALPHA_255_COUNT);
  requireSha256(errors, `${path}.checksum`, frame.checksum);
  const nonclear = requireInteger(
    errors,
    `${path}.nonclearPixels`,
    frame.nonclearPixels,
    0,
  );
  if (isInteger(nonclear) && nonclear > PIXEL_COUNT) {
    errors.push(`${path}.nonclearPixels: must be <= ${PIXEL_COUNT}`);
  }
  const fraction = requireFiniteNumber(
    errors,
    `${path}.nonclearFraction`,
    frame.nonclearFraction,
    0,
  );
  if (isInteger(nonclear) && isFiniteNumber(fraction)) {
    const expectedFraction = nonclear / PIXEL_COUNT;
    if (Math.abs(fraction - expectedFraction) > 1e-12) {
      errors.push(
        `${path}.nonclearFraction: ${fraction} does not equal nonclearPixels/${PIXEL_COUNT} (${expectedFraction})`,
      );
    }
  }
  validateClearRgba(errors, `${path}.clearRGBA`, frame.clearRGBA, definition.clear);
  if (
    addExactKeys(errors, `${path}.coverageBounds`, frame.coverageBounds, [
      "min",
      "max",
    ])
  ) {
    requireFiniteNumber(
      errors,
      `${path}.coverageBounds.min`,
      frame.coverageBounds.min,
      0,
    );
    requireFiniteNumber(
      errors,
      `${path}.coverageBounds.max`,
      frame.coverageBounds.max,
      0,
    );
    if (frame.coverageBounds.min !== definition.coverage.min) {
      errors.push(
        `${path}.coverageBounds.min: must be ${definition.coverage.min}; got ${frame.coverageBounds.min}`,
      );
    }
    if (frame.coverageBounds.max !== definition.coverage.max) {
      errors.push(
        `${path}.coverageBounds.max: must be ${definition.coverage.max}; got ${frame.coverageBounds.max}`,
      );
    }
  }
  if (isInteger(nonclear) && isFiniteNumber(fraction)) {
    if (nonclear <= 0) {
      errors.push(`${path}: frame is blank (nonclearPixels must be positive)`);
    }
    if (
      fraction < definition.coverage.min ||
      fraction > definition.coverage.max
    ) {
      errors.push(
        `${path}: coverage ${fraction} is outside scene bounds ${definition.coverage.min}..${definition.coverage.max}`,
      );
    }
  }
  return frame;
}

function validateBounds(errors, path, bounds, expected) {
  if (
    !addExactKeys(errors, path, bounds, ["x", "y", "width", "height"])
  ) {
    return false;
  }
  for (const key of ["x", "y", "width", "height"]) {
    requireFiniteNumber(errors, `${path}.${key}`, bounds[key]);
  }
  let valid = true;
  for (const key of ["x", "y", "width", "height"]) {
    if (bounds[key] !== expected[key]) {
      errors.push(
        `${path}.${key}: must be ${expected[key]}; got ${bounds[key]}`,
      );
      valid = false;
    }
  }
  return valid;
}

function validateSceneSpecific(
  errors,
  path,
  sceneId,
  specific,
  shadowControl,
) {
  const definition = SCENE_DEFINITIONS[sceneId];
  if (!isObject(specific)) {
    errors.push(`${path}: must be an object`);
    return;
  }
  const kind = requireString(errors, `${path}.kind`, specific.kind, {
    exact: definition.specificKind,
  });
  requireBoolean(errors, `${path}.passed`, specific.passed, true);
  if (kind !== definition.specificKind) return;

  if (definition.specificKind === "coverage-bounds") {
    addExactKeys(errors, path, specific, ["kind", "passed"]);
    return;
  }

  if (definition.specificKind === "shadow-blur-material") {
    const changed = requireInteger(
      errors,
      `${path}.changedPixels`,
      specific.changedPixels,
      MIN_SHADOW_MATERIAL_DIFFERENCE,
    );
    const inside = requireInteger(
      errors,
      `${path}.changedPixelsInsideBand`,
      specific.changedPixelsInsideBand,
      1,
    );
    const outside = requireInteger(
      errors,
      `${path}.changedPixelsOutsideBand`,
      specific.changedPixelsOutsideBand,
      0,
    );
    requireInteger(
      errors,
      `${path}.minimumMaterialDifference`,
      specific.minimumMaterialDifference,
      0,
      MIN_SHADOW_MATERIAL_DIFFERENCE,
    );
    addExactKeys(errors, path, specific, [
      "kind",
      "passed",
      "changedPixels",
      "changedPixelsInsideBand",
      "changedPixelsOutsideBand",
      "minimumMaterialDifference",
    ]);
    if (
      isInteger(changed) &&
      isInteger(inside) &&
      isInteger(outside) &&
      changed !== inside + outside
    ) {
      errors.push(`${path}: changedPixels must equal inside + outside`);
    }
    if (isObject(shadowControl)) {
      if (
        changed !== shadowControl.changedPixels ||
        inside !== shadowControl.changedPixelsInsideBand ||
        outside !== shadowControl.changedPixelsOutsideBand
      ) {
        errors.push(
          `${path}: shadow scene counts must match correctnessGate.shadowControl`,
        );
      }
    }
    return;
  }

  if (definition.specificKind === "text-line-bands") {
    addExactKeys(errors, path, specific, [
      "kind",
      "passed",
      "lineInkPixels",
      "minimumPerLine",
    ]);
    requireInteger(
      errors,
      `${path}.minimumPerLine`,
      specific.minimumPerLine,
      0,
      100,
    );
    if (!requireArray(errors, `${path}.lineInkPixels`, specific.lineInkPixels)) {
      return;
    }
    if (specific.lineInkPixels.length !== 8) {
      errors.push(`${path}.lineInkPixels: must contain 8 line counts`);
    }
    for (const [index, count] of specific.lineInkPixels.entries()) {
      requireInteger(
        errors,
        `${path}.lineInkPixels[${index}]`,
        count,
        100,
      );
    }
    return;
  }

  if (definition.specificKind === "image-destination-regions") {
    addExactKeys(errors, path, specific, [
      "kind",
      "passed",
      "destinationNonclearPixels",
      "minimumPerDestination",
      "outsideNonclear",
    ]);
    requireInteger(
      errors,
      `${path}.minimumPerDestination`,
      specific.minimumPerDestination,
      0,
      10000,
    );
    requireInteger(
      errors,
      `${path}.outsideNonclear`,
      specific.outsideNonclear,
      0,
      0,
    );
    if (
      !requireArray(
        errors,
        `${path}.destinationNonclearPixels`,
        specific.destinationNonclearPixels,
      )
    ) {
      return;
    }
    if (specific.destinationNonclearPixels.length !== 8) {
      errors.push(
        `${path}.destinationNonclearPixels: must contain 8 destination counts`,
      );
    }
    for (const [index, count] of specific.destinationNonclearPixels.entries()) {
      requireInteger(
        errors,
        `${path}.destinationNonclearPixels[${index}]`,
        count,
        10000,
      );
    }
    return;
  }

  if (definition.specificKind === "clip-band-regions") {
    addExactKeys(errors, path, specific, [
      "kind",
      "passed",
      "bandInkPixels",
      "minimumPerBand",
      "outsideNonclear",
    ]);
    requireInteger(
      errors,
      `${path}.minimumPerBand`,
      specific.minimumPerBand,
      0,
      10000,
    );
    requireInteger(
      errors,
      `${path}.outsideNonclear`,
      specific.outsideNonclear,
      0,
      0,
    );
    if (!requireArray(errors, `${path}.bandInkPixels`, specific.bandInkPixels)) {
      return;
    }
    if (specific.bandInkPixels.length !== 4) {
      errors.push(`${path}.bandInkPixels: must contain 4 clip band counts`);
    }
    for (const [index, count] of specific.bandInkPixels.entries()) {
      requireInteger(errors, `${path}.bandInkPixels[${index}]`, count, 10000);
    }
  }
}

function validateGate(errors, path, gate, sceneId, frame, protocol, shadowControl) {
  const definition = SCENE_DEFINITIONS[sceneId];
  const expectedKeys = [
    "passed",
    "deterministicRepeat",
    "deterministicChecksumMatch",
    "repeatFrameChecksums",
    "timedFramesMatchGate",
    "timedFramesChecked",
    "cpuPath",
    "scaleOne",
    "painterCount",
    "rootDrawBounds",
    "alphaAll255",
    "nonblank",
    "clearMatches",
    "coverageWithinBounds",
    "sceneSpecific",
  ];
  if (sceneId === "shadow") expectedKeys.push("childDrawBounds");
  if (!addExactKeys(errors, path, gate, expectedKeys)) return;

  requireBoolean(errors, `${path}.passed`, gate.passed, true);
  requireBoolean(
    errors,
    `${path}.deterministicRepeat`,
    gate.deterministicRepeat,
    true,
  );
  requireBoolean(
    errors,
    `${path}.deterministicChecksumMatch`,
    gate.deterministicChecksumMatch,
    true,
  );
  if (!requireArray(errors, `${path}.repeatFrameChecksums`, gate.repeatFrameChecksums)) {
    return;
  }
  if (gate.repeatFrameChecksums.length !== 2) {
    errors.push(`${path}.repeatFrameChecksums: must contain exactly 2 checksums`);
  }
  for (const [index, checksum] of gate.repeatFrameChecksums.entries()) {
    requireSha256(errors, `${path}.repeatFrameChecksums[${index}]`, checksum);
    if (checksum !== frame.checksum) {
      errors.push(
        `${path}.repeatFrameChecksums[${index}]: must equal frame.checksum ${frame.checksum}`,
      );
    }
  }
  if (
    gate.repeatFrameChecksums.length === 2 &&
    gate.repeatFrameChecksums[0] !== gate.repeatFrameChecksums[1]
  ) {
    errors.push(`${path}: repeat checksums are not identical`);
  }
  requireBoolean(
    errors,
    `${path}.timedFramesMatchGate`,
    gate.timedFramesMatchGate,
    true,
  );
  requireInteger(
    errors,
    `${path}.timedFramesChecked`,
    gate.timedFramesChecked,
    0,
    protocol.samples * protocol.iterations,
  );
  requireBoolean(errors, `${path}.cpuPath`, gate.cpuPath, true);
  requireBoolean(errors, `${path}.scaleOne`, gate.scaleOne, true);
  requireInteger(
    errors,
    `${path}.painterCount`,
    gate.painterCount,
    0,
    definition.expectedPainters,
  );
  validateBounds(errors, `${path}.rootDrawBounds`, gate.rootDrawBounds, {
    x: 0,
    y: 0,
    width: SCENE_WIDTH,
    height: SCENE_HEIGHT,
  });
  if (sceneId === "shadow") {
    if (
      addExactKeys(errors, `${path}.childDrawBounds`, gate.childDrawBounds, [
        "x",
        "y",
        "width",
        "height",
      ])
    ) {
      for (const key of ["x", "y", "width", "height"]) {
        requireFiniteNumber(
          errors,
          `${path}.childDrawBounds.${key}`,
          gate.childDrawBounds[key],
          0,
        );
      }
      if (gate.childDrawBounds.width !== SCENE_WIDTH) {
        errors.push(
          `${path}.childDrawBounds.width: must be ${SCENE_WIDTH}`,
        );
      }
      if (gate.childDrawBounds.height !== SCENE_HEIGHT) {
        errors.push(
          `${path}.childDrawBounds.height: must be ${SCENE_HEIGHT}`,
        );
      }
    }
  }
  requireBoolean(errors, `${path}.alphaAll255`, gate.alphaAll255, true);
  requireBoolean(errors, `${path}.nonblank`, gate.nonblank, true);
  requireBoolean(errors, `${path}.clearMatches`, gate.clearMatches, true);
  requireBoolean(
    errors,
    `${path}.coverageWithinBounds`,
    gate.coverageWithinBounds,
    true,
  );
  validateSceneSpecific(
    errors,
    `${path}.sceneSpecific`,
    sceneId,
    gate.sceneSpecific,
    shadowControl,
  );
}

function validateShadowControl(errors, path, control, shadowFrame) {
  if (
    !addExactKeys(errors, path, control, [
      "status",
      "blurredChecksum",
      "controlFrame",
      "deterministicRepeat",
      "deterministicChecksumMatch",
      "boundsValid",
      "alphaAll255",
      "cpuPath",
      "scaleOne",
      "clearMatches",
      "nonblank",
      "changedPixels",
      "changedPixelsInsideBand",
      "changedPixelsOutsideBand",
      "materialBlurChanged",
      "bandYMin",
      "bandYMax",
    ])
  ) {
    return;
  }
  requireString(errors, `${path}.status`, control.status, { exact: "passed" });
  requireSha256(errors, `${path}.blurredChecksum`, control.blurredChecksum);
  if (shadowFrame && control.blurredChecksum !== shadowFrame.checksum) {
    errors.push(`${path}.blurredChecksum: must equal shadow frame checksum`);
  }
  const controlFrame = validateFrame(
    errors,
    `${path}.controlFrame`,
    control.controlFrame,
    SCENE_DEFINITIONS.shadow,
  );
  if (controlFrame && control.blurredChecksum === controlFrame.checksum) {
    errors.push(`${path}: blurred and no-blur control checksums must differ`);
  }
  requireBoolean(
    errors,
    `${path}.deterministicRepeat`,
    control.deterministicRepeat,
    true,
  );
  requireBoolean(
    errors,
    `${path}.deterministicChecksumMatch`,
    control.deterministicChecksumMatch,
    true,
  );
  requireBoolean(errors, `${path}.boundsValid`, control.boundsValid, true);
  requireBoolean(errors, `${path}.alphaAll255`, control.alphaAll255, true);
  requireBoolean(errors, `${path}.cpuPath`, control.cpuPath, true);
  requireBoolean(errors, `${path}.scaleOne`, control.scaleOne, true);
  requireBoolean(errors, `${path}.clearMatches`, control.clearMatches, true);
  requireBoolean(errors, `${path}.nonblank`, control.nonblank, true);
  const changed = requireInteger(
    errors,
    `${path}.changedPixels`,
    control.changedPixels,
    MIN_SHADOW_MATERIAL_DIFFERENCE,
  );
  const inside = requireInteger(
    errors,
    `${path}.changedPixelsInsideBand`,
    control.changedPixelsInsideBand,
    1,
  );
  const outside = requireInteger(
    errors,
    `${path}.changedPixelsOutsideBand`,
    control.changedPixelsOutsideBand,
    0,
  );
  requireBoolean(
    errors,
    `${path}.materialBlurChanged`,
    control.materialBlurChanged,
    true,
  );
  requireInteger(
    errors,
    `${path}.bandYMin`,
    control.bandYMin,
    0,
    SHADOW_BAND_Y_MIN,
  );
  requireInteger(
    errors,
    `${path}.bandYMax`,
    control.bandYMax,
    0,
    SHADOW_BAND_Y_MAX,
  );
  if (
    isInteger(changed) &&
    isInteger(inside) &&
    isInteger(outside) &&
    changed !== inside + outside
  ) {
    errors.push(`${path}: changedPixels must equal inside + outside`);
  }
}

function recomputeStatistics(samples) {
  const ordered = [...samples].sort((left, right) => left - right);
  const length = ordered.length;
  let median = ordered[Math.floor(length / 2)];
  if (length % 2 === 0) {
    median = (ordered[length / 2 - 1] + ordered[length / 2]) / 2;
  }
  const p95Index = Math.min(
    length - 1,
    Math.max(0, Math.ceil(0.95 * length) - 1),
  );
  const p95 = ordered[p95Index];
  const total = samples.reduce((sum, sample) => sum + sample, 0);
  return {
    sampleCount: length,
    medianMs: median,
    p95Ms: p95,
    minMs: ordered[0],
    maxMs: ordered[length - 1],
    meanMs: total / length,
    elapsedMs: total,
    iterationsPerSecond: length / (total / 1000),
  };
}

function expectClose(errors, path, actual, expected) {
  if (!isFiniteNumber(actual)) {
    errors.push(`${path}: must be a finite number; got ${String(actual)}`);
    return;
  }
  const tolerance = Math.max(1e-9, Math.abs(expected) * 1e-9);
  if (Math.abs(actual - expected) > tolerance) {
    errors.push(
      `${path}: ${actual} does not match recomputed value ${expected}`,
    );
  }
}

function validateStatistics(errors, path, statistics, scene) {
  if (
    !addExactKeys(errors, path, statistics, [
      "sampleCount",
      "medianMs",
      "p95Ms",
      "minMs",
      "maxMs",
      "meanMs",
      "elapsedMs",
      "iterationsPerSecond",
      "samplesMs",
    ])
  ) {
    return;
  }
  requireInteger(
    errors,
    `${path}.sampleCount`,
    statistics.sampleCount,
    1,
    scene.sampleCount,
  );
  if (!requireArray(errors, `${path}.samplesMs`, statistics.samplesMs)) {
    return;
  }
  if (statistics.samplesMs.length !== statistics.sampleCount) {
    errors.push(
      `${path}.samplesMs: length ${statistics.samplesMs.length} must equal sampleCount ${statistics.sampleCount}`,
    );
  }
  for (const [index, sample] of statistics.samplesMs.entries()) {
    requireFiniteNumber(
      errors,
      `${path}.samplesMs[${index}]`,
      sample,
      0.000001,
    );
  }
  if (
    statistics.samplesMs.length === 0 ||
    statistics.samplesMs.some(sample => !isFiniteNumber(sample) || sample <= 0)
  ) {
    return;
  }
  const recomputed = recomputeStatistics(statistics.samplesMs);
  for (const field of [
    "medianMs",
    "p95Ms",
    "minMs",
    "maxMs",
    "meanMs",
    "elapsedMs",
    "iterationsPerSecond",
  ]) {
    requireFiniteNumber(
      errors,
      `${path}.${field}`,
      statistics[field],
      0.000001,
    );
    expectClose(errors, `${path}.${field}`, statistics[field], recomputed[field]);
  }
  if (
    statistics.minMs > statistics.medianMs ||
    statistics.medianMs > statistics.maxMs ||
    statistics.p95Ms < statistics.medianMs
  ) {
    errors.push(`${path}: min/median/max/p95 statistics are inconsistent`);
  }
}

function validateWorkspacePaths(errors, report) {
  const root = report.repository?.root;
  const toolchain = report.toolchain;
  if (!isNonEmptyString(root) || !isAbsolute(root)) {
    errors.push("repository.root: must be an absolute repository path");
    return;
  }
  for (const [path, label] of [
    [toolchain?.goBinary, "toolchain.goBinary"],
    [toolchain?.gomodcache, "toolchain.gomodcache"],
    [toolchain?.gocache, "toolchain.gocache"],
    [toolchain?.harnessBinary, "toolchain.harnessBinary"],
  ]) {
    if (!isNonEmptyString(path) || !isAbsolute(path)) {
      errors.push(`${label}: must be an absolute path`);
      continue;
    }
    if (isInsideRoot(root, path)) {
      errors.push(`${label}: must be outside repository root ${root}; got ${path}`);
    }
  }
}

function validateProtocol(errors, report, expectedProfile) {
  const protocol = report.protocol;
  if (
    !addExactKeys(errors, "protocol", protocol, [
      "id",
      "sceneWidth",
      "sceneHeight",
      "scaleFactor",
      "warmup",
      "samples",
      "iterations",
      "buildMode",
      "timedOperation",
      "clock",
      "statistic",
      "sceneIDs",
    ])
  ) {
    return false;
  }
  const paired = report.profile === "paired";
  const expectedProtocol = paired ? EXPECTED_PAIRED_PROTOCOL : EXPECTED_PROTOCOL;
  const expectedSceneIDs = EXPECTED_SCENE_IDS;
  requireString(errors, "protocol.id", protocol.id, {
    exact: expectedProtocol.id,
  });
  requireInteger(errors, "protocol.sceneWidth", protocol.sceneWidth, 0, SCENE_WIDTH);
  requireInteger(errors, "protocol.sceneHeight", protocol.sceneHeight, 0, SCENE_HEIGHT);
  requireFiniteNumber(errors, "protocol.scaleFactor", protocol.scaleFactor, 0);
  if (protocol.scaleFactor !== 1) {
    errors.push("protocol.scaleFactor: must be 1");
  }
  requireInteger(errors, "protocol.warmup", protocol.warmup, 1);
  requireInteger(errors, "protocol.samples", protocol.samples, 5);
  requireInteger(errors, "protocol.iterations", protocol.iterations, 1);
  requireString(errors, "protocol.buildMode", protocol.buildMode, {
    exact: expectedProtocol.buildMode,
  });
  requireString(errors, "protocol.timedOperation", protocol.timedOperation, {
    exact: expectedProtocol.timedOperation,
  });
  requireString(errors, "protocol.clock", protocol.clock, {
    exact: expectedProtocol.clock,
  });
  requireString(errors, "protocol.statistic", protocol.statistic, {
    exact: expectedProtocol.statistic,
  });
  if (!requireArray(errors, "protocol.sceneIDs", protocol.sceneIDs)) {
    return false;
  }
  if (
    protocol.sceneIDs.length !== expectedSceneIDs.length ||
    protocol.sceneIDs.some(
      (sceneId, index) => sceneId !== expectedSceneIDs[index],
    )
  ) {
    errors.push(
      `protocol.sceneIDs: must be exactly ${JSON.stringify(expectedSceneIDs)}`,
    );
  }

  if (!PROFILE_NAMES.includes(report.profile)) {
    errors.push(`profile: must be one of ${PROFILE_NAMES.join(", ")}`);
    return false;
  }
  if (expectedProfile !== null && report.profile !== expectedProfile) {
    errors.push(
      `profile: expected ${expectedProfile}; got ${report.profile}`,
    );
  }
  if (report.profile === "full") {
    if (isInteger(protocol.warmup) && protocol.warmup < 2) {
      errors.push("protocol.warmup: full profile requires at least 2");
    }
  } else if (report.profile === "paired") {
    requireInteger(errors, "protocol.warmup", protocol.warmup, 0, 1);
    requireInteger(errors, "protocol.samples", protocol.samples, 0, 7);
    requireInteger(errors, "protocol.iterations", protocol.iterations, 0, 1);
    if (protocol.warmup !== 1 || protocol.samples !== 7 || protocol.iterations !== 1) {
      errors.push("protocol: paired profile requires exactly warmup 1, samples 7, iterations 1");
    }
  } else if (report.profile === "smoke") {
    requireInteger(errors, "protocol.warmup", protocol.warmup, 0, 1);
    requireInteger(errors, "protocol.samples", protocol.samples, 0, 5);
    requireInteger(errors, "protocol.iterations", protocol.iterations, 0, 1);
  }
  return true;
}

function validateTimesAndCommand(errors, report, markdownProvided) {
  requireString(errors, "observedAtUtc", report.observedAtUtc, {
    pattern: RFC3339_PATTERN,
    label: "RFC3339 timestamp",
  });
  requireString(errors, "observedAtLocal", report.observedAtLocal, {
    pattern: RFC3339_PATTERN,
    label: "RFC3339 timestamp",
  });
  requireString(errors, "observedAt", report.observedAt, {
    exact: report.observedAtLocal,
  });
  requireString(errors, "timezone", report.timezone);
  if (report.host && report.timezone !== report.host.timezone) {
    errors.push("timezone: must match host.timezone");
  }
  const utcMs = Date.parse(report.observedAtUtc);
  const localMs = Date.parse(report.observedAtLocal);
  if (
    Number.isFinite(utcMs) &&
    Number.isFinite(localMs) &&
    Math.abs(utcMs - localMs) >= 1000
  ) {
    errors.push("observedAtUtc and observedAtLocal must represent the same instant");
  }
  if (!requireArray(errors, "command", report.command)) return;
  if (report.command.length === 0) {
    errors.push("command: must not be empty");
  }
  if (report.command.some(value => !isNonEmptyString(value))) {
    errors.push("command: every argument must be a non-empty string");
  }
  const flags = report.command
    .filter(value => typeof value === "string")
    .map(value => value.replace(/^--?/, ""));
  if (!flags.some(value => value.startsWith("json-out"))) {
    errors.push("command: must record a -json-out flag");
  }
  if (markdownProvided && !flags.some(value => value.startsWith("md-out"))) {
    errors.push("command: must record a -md-out flag when Markdown is validated");
  }
  const hasSmokeFlag = flags.some(value => value.startsWith("smoke"));
  const hasPairedFlag = flags.some(value => value.startsWith("paired"));
  if (report.profile === "smoke" && !hasSmokeFlag) {
    errors.push("command: smoke profile must include the -smoke flag");
  }
  if (report.profile === "full" && hasSmokeFlag) {
    errors.push("command: full profile must not include the -smoke flag");
  }
  if (report.profile === "paired" && !hasPairedFlag) {
    errors.push("command: paired profile must include the -paired flag");
  }
  if (report.profile !== "paired" && hasPairedFlag) {
    errors.push("command: non-paired profile must not include the -paired flag");
  }
}

function validateWorkloadBoundary(errors, boundary, paired = false) {
  const expected = paired ? EXPECTED_PAIRED_WORKLOAD_BOUNDARY : EXPECTED_WORKLOAD_BOUNDARY;
  if (
    !addExactKeys(errors, "workloadBoundary", boundary, [
      "class",
      "baselineClass",
      "includes",
      "baselineIncludes",
      "paired",
      "pooled",
      "ratiosComputed",
      "superiorityClaimed",
      "caveat",
    ])
  ) {
    return;
  }
  requireString(errors, "workloadBoundary.class", boundary.class, {
    exact: expected.class,
  });
  requireString(
    errors,
    "workloadBoundary.baselineClass",
    boundary.baselineClass,
    { exact: expected.baselineClass },
  );
  const checkStringList = (value, expected, path) => {
    if (!requireArray(errors, path, value)) return;
    if (
      value.length !== expected.length ||
      value.some((entry, index) => entry !== expected[index])
    ) {
      errors.push(`${path}: must equal ${JSON.stringify(expected)}`);
    }
  };
  checkStringList(boundary.includes, expected.includes, "workloadBoundary.includes");
  checkStringList(
    boundary.baselineIncludes,
    expected.baselineIncludes,
    "workloadBoundary.baselineIncludes",
  );
  requireBoolean(errors, "workloadBoundary.paired", boundary.paired, expected.paired);
  requireBoolean(errors, "workloadBoundary.pooled", boundary.pooled, false);
  requireBoolean(
    errors,
    "workloadBoundary.ratiosComputed",
    boundary.ratiosComputed,
    false,
  );
  requireBoolean(
    errors,
    "workloadBoundary.superiorityClaimed",
    boundary.superiorityClaimed,
    false,
  );
  const caveat = requireString(errors, "workloadBoundary.caveat", boundary.caveat);
  const caveatLower = caveat.toLowerCase();
  for (const phrase of ["renderer-frame work only", "do not pool", "superiority"]) {
    if (!caveatLower.includes(phrase)) {
      errors.push(`workloadBoundary.caveat: must document ${JSON.stringify(phrase)}`);
    }
  }
  if (paired) {
    for (const phrase of ["prebuilt display list", "mount, layout, and paint excluded"]) {
      if (!caveatLower.includes(phrase)) {
        errors.push(`workloadBoundary.caveat: paired caveat must document ${JSON.stringify(phrase)}`);
      }
    }
  }
}

function validateHost(errors, host) {
  if (
    !addExactKeys(errors, "host", host, [
      "os",
      "distribution",
      "version",
      "kernel",
      "architecture",
      "cpuModel",
      "logicalCPUs",
      "sockets",
      "physicalCores",
      "threadsPerCore",
      "virtualization",
      "gpu",
      "powerMode",
      "loadAverage",
      "timezone",
    ])
  ) {
    return;
  }
  requireString(errors, "host.os", host.os, { exact: "linux" });
  requireString(errors, "host.distribution", host.distribution);
  requireString(errors, "host.version", host.version);
  requireString(errors, "host.kernel", host.kernel);
  requireString(errors, "host.architecture", host.architecture);
  requireString(errors, "host.cpuModel", host.cpuModel);
  if (/unknown|unspecified/i.test(host.cpuModel)) {
    errors.push("host.cpuModel: must not be unknown or unspecified");
  }
  requireInteger(errors, "host.logicalCPUs", host.logicalCPUs, 1);
  requireInteger(errors, "host.sockets", host.sockets, 1);
  requireInteger(errors, "host.physicalCores", host.physicalCores, 1);
  requireInteger(errors, "host.threadsPerCore", host.threadsPerCore, 1);
  requireString(errors, "host.virtualization", host.virtualization);
  requireString(errors, "host.timezone", host.timezone);

  if (
    addExactKeys(errors, "host.gpu", host.gpu, [
      "physical",
      "devices",
      "acceleration",
    ])
  ) {
    requireString(errors, "host.gpu.physical", host.gpu.physical);
    requireString(errors, "host.gpu.acceleration", host.gpu.acceleration);
    if (requireArray(errors, "host.gpu.devices", host.gpu.devices)) {
      for (const [index, device] of host.gpu.devices.entries()) {
        const path = `host.gpu.devices[${index}]`;
        if (
          addExactKeys(errors, path, device, [
            "driver",
            "vendor",
            "device",
            "class",
          ])
        ) {
          for (const key of ["driver", "vendor", "device", "class"]) {
            if (typeof device[key] !== "string") {
              errors.push(`${path}.${key}: must be a string`);
            }
          }
        }
      }
    }
  }

  if (
    addExactKeys(errors, "host.powerMode", host.powerMode, ["label", "source"])
  ) {
    requireString(errors, "host.powerMode.label", host.powerMode.label);
    requireString(errors, "host.powerMode.source", host.powerMode.source);
  }
  if (
    addExactKeys(errors, "host.loadAverage", host.loadAverage, [
      "oneMinute",
      "fiveMinutes",
      "fifteenMinute",
    ])
  ) {
    for (const key of ["oneMinute", "fiveMinutes", "fifteenMinute"]) {
      requireFiniteNumber(
        errors,
        `host.loadAverage.${key}`,
        host.loadAverage[key],
        0,
      );
    }
  }
}

function validateToolchain(errors, toolchain, environment, host) {
  if (
    !addExactKeys(errors, "toolchain", toolchain, [
      "goVersion",
      "minimumGoVersion",
      "goBinary",
      "goBinarySha256",
      "gomodcache",
      "gocache",
      "goos",
      "goarch",
      "cgoEnabled",
      "gotoolchain",
      "buildMode",
      "buildCommand",
      "buildFlags",
      "harnessBinary",
      "harnessBinarySha256",
      "module",
      "dependencies",
    ])
  ) {
    return;
  }
  const goVersion = requireString(errors, "toolchain.goVersion", toolchain.goVersion);
  if (!versionAtLeast(goVersion, EXPECTED_MINIMUM_GO)) {
    errors.push(
      `toolchain.goVersion: ${goVersion} is below verified minimum go ${EXPECTED_MINIMUM_GO}`,
    );
  }
  requireString(
    errors,
    "toolchain.minimumGoVersion",
    toolchain.minimumGoVersion,
    { exact: EXPECTED_MINIMUM_GO },
  );
  requireString(errors, "toolchain.goBinary", toolchain.goBinary);
  requireSha256(errors, "toolchain.goBinarySha256", toolchain.goBinarySha256);
  requireString(errors, "toolchain.gomodcache", toolchain.gomodcache);
  requireString(errors, "toolchain.gocache", toolchain.gocache);
  requireString(errors, "toolchain.goos", toolchain.goos, { exact: "linux" });
  const expectedGoarch = host.architecture === "x86_64" ? "amd64" : "arm64";
  requireString(errors, "toolchain.goarch", toolchain.goarch, {
    exact: expectedGoarch,
  });
  requireString(errors, "toolchain.cgoEnabled", toolchain.cgoEnabled, {
    exact: "0",
  });
  requireString(errors, "toolchain.gotoolchain", toolchain.gotoolchain, {
    exact: "local",
  });
  requireString(errors, "toolchain.buildMode", toolchain.buildMode, {
    prefix: "release",
  });
  const buildCommand = requireString(errors, "toolchain.buildCommand", toolchain.buildCommand);
  if (buildCommand && !buildCommand.includes("-trimpath")) {
    errors.push("toolchain.buildCommand: must include -trimpath");
  }
  if (buildCommand && !buildCommand.includes("-buildvcs=false")) {
    errors.push("toolchain.buildCommand: must include -buildvcs=false");
  }
  if (
    buildCommand &&
    isNonEmptyString(toolchain.harnessBinary) &&
    !buildCommand.includes(toolchain.harnessBinary)
  ) {
    errors.push("toolchain.buildCommand: must name the recorded harness binary");
  }
  if (!requireArray(errors, "toolchain.buildFlags", toolchain.buildFlags)) {
    return;
  }
  if (
    !toolchain.buildFlags.includes("-trimpath") ||
    !toolchain.buildFlags.includes("-buildvcs=false")
  ) {
    errors.push("toolchain.buildFlags: must include -trimpath and -buildvcs=false");
  }
  requireString(errors, "toolchain.harnessBinary", toolchain.harnessBinary);
  requireSha256(
    errors,
    "toolchain.harnessBinarySha256",
    toolchain.harnessBinarySha256,
  );
  if (toolchain.cgoEnabled !== environment.CGO_ENABLED) {
    errors.push("toolchain.cgoEnabled: must match correctnessGate.environment.CGO_ENABLED");
  }
  if (toolchain.gotoolchain !== environment.GOTOOLCHAIN) {
    errors.push("toolchain.gotoolchain: must match correctnessGate.environment.GOTOOLCHAIN");
  }

  if (
    addExactKeys(errors, "toolchain.module", toolchain.module, [
      "path",
      "version",
      "checksum",
      "zipSha256",
      "modSha256",
      "minimumGoVersion",
    ])
  ) {
    requireString(errors, "toolchain.module.path", toolchain.module.path, {
      exact: "github.com/egoist/mygo",
    });
    requireString(
      errors,
      "toolchain.module.version",
      toolchain.module.version,
      { exact: EXPECTED_MYGO_VERSION },
    );
    requireString(
      errors,
      "toolchain.module.checksum",
      toolchain.module.checksum,
      { exact: EXPECTED_MYGO_CHECKSUM },
    );
    requireString(
      errors,
      "toolchain.module.zipSha256",
      toolchain.module.zipSha256,
      { exact: EXPECTED_MYGO_ZIP_SHA256 },
    );
    requireString(
      errors,
      "toolchain.module.modSha256",
      toolchain.module.modSha256,
      { exact: EXPECTED_MYGO_MOD_SHA256 },
    );
    requireString(
      errors,
      "toolchain.module.minimumGoVersion",
      toolchain.module.minimumGoVersion,
      { exact: EXPECTED_MINIMUM_GO },
    );
  }

  if (!requireArray(errors, "toolchain.dependencies", toolchain.dependencies)) {
    return;
  }
  let foundMyGo = false;
  for (const [index, dependency] of toolchain.dependencies.entries()) {
    const path = `toolchain.dependencies[${index}]`;
    if (
      !addExactKeys(errors, path, dependency, ["path", "version", "sum"])
    ) {
      continue;
    }
    requireString(errors, `${path}.path`, dependency.path);
    requireString(errors, `${path}.version`, dependency.version);
    requireString(errors, `${path}.sum`, dependency.sum, {
      pattern: H1_PREFIX_PATTERN,
      label: "h1:<module checksum>",
    });
    if (dependency.path === "github.com/egoist/mygo") {
      foundMyGo = true;
      if (
        dependency.version !== EXPECTED_MYGO_VERSION ||
        dependency.sum !== EXPECTED_MYGO_CHECKSUM
      ) {
        errors.push(
          `${path}: MyGo dependency must be ${EXPECTED_MYGO_VERSION} with checksum ${EXPECTED_MYGO_CHECKSUM}`,
        );
      }
    }
  }
  if (!foundMyGo) {
    errors.push(
      `toolchain.dependencies: missing github.com/egoist/mygo ${EXPECTED_MYGO_VERSION}`,
    );
  }
}

function validateRepository(errors, repository) {
  if (
    !addExactKeys(errors, "repository", repository, [
      "root",
      "head",
      "branch",
      "cleanStart",
      "dirtyPaths",
      "harnessFingerprint",
      "harnessFiles",
    ])
  ) {
    return;
  }
  requireString(errors, "repository.root", repository.root);
  requireHex40(errors, "repository.head", repository.head);
  requireString(errors, "repository.branch", repository.branch);
  requireBoolean(errors, "repository.cleanStart", repository.cleanStart, true);
  if (!requireArray(errors, "repository.dirtyPaths", repository.dirtyPaths)) {
    return;
  }
  if (repository.dirtyPaths.length !== 0) {
    errors.push("repository.dirtyPaths: must be empty for a clean start");
  }
  requireSha256(
    errors,
    "repository.harnessFingerprint",
    repository.harnessFingerprint,
  );
  if (!isObject(repository.harnessFiles)) {
    errors.push("repository.harnessFiles: must be an object");
    return;
  }
  const actualFiles = Object.keys(repository.harnessFiles).sort();
  const expectedFiles = [...HARNESS_FILES].sort();
  if (
    actualFiles.length !== expectedFiles.length ||
    actualFiles.some((name, index) => name !== expectedFiles[index])
  ) {
    // Evidence recorded before this PR's harness files existed carries a
    // smaller manifest. Accept it only when every recorded file is a
    // current harness file and the recorded fingerprint still matches
    // the recorded hashes; new reports must list every current file.
    const legacy =
      actualFiles.length > 0 &&
      actualFiles.every(name => expectedFiles.includes(name)) &&
      expectedFiles.length > actualFiles.length;
    if (!legacy) {
      errors.push(
        `repository.harnessFiles: keys must be exactly ${expectedFiles.join(", ")}`,
      );
      return;
    }
  }
  for (const name of actualFiles) {
    requireSha256(
      errors,
      `repository.harnessFiles[${JSON.stringify(name)}]`,
      repository.harnessFiles[name],
    );
  }
  const expectedFingerprint = recomputeHarnessFingerprint(
    repository.harnessFiles,
    [...Object.keys(repository.harnessFiles)].sort(),
  );
  if (repository.harnessFingerprint !== expectedFingerprint) {
    errors.push(
      `repository.harnessFingerprint: ${repository.harnessFingerprint} does not match recomputed ${expectedFingerprint}`,
    );
  }
}

function validateMyGoIdentity(errors, identity) {
  if (
    !addExactKeys(errors, "mygo", identity, [
      "id",
      "name",
      "repository",
      "version",
      "commit",
      "publishedAt",
      "minimumGoVersion",
      "pinSource",
      "pinRationale",
      "identityObservedAt",
      "newerTags",
      "versionDifference",
      "officialMainHead",
      "registryMainEvidence",
    ])
  ) {
    return;
  }
  requireString(errors, "mygo.id", identity.id, { exact: "mygo" });
  requireString(errors, "mygo.name", identity.name, { exact: "MyGo" });
  requireString(errors, "mygo.repository", identity.repository, {
    exact: "https://github.com/egoist/mygo",
  });
  requireString(errors, "mygo.version", identity.version, {
    exact: EXPECTED_MYGO_VERSION,
  });
  requireString(errors, "mygo.commit", identity.commit, {
    exact: EXPECTED_MYGO_COMMIT,
  });
  requireString(errors, "mygo.publishedAt", identity.publishedAt, {
    exact: EXPECTED_MYGO_PUBLISHED_AT,
  });
  requireString(errors, "mygo.minimumGoVersion", identity.minimumGoVersion, {
    exact: EXPECTED_MINIMUM_GO,
  });
  requireString(errors, "mygo.pinSource", identity.pinSource);
  requireString(errors, "mygo.pinRationale", identity.pinRationale);
  requireString(errors, "mygo.identityObservedAt", identity.identityObservedAt, {
    pattern: RFC3339_PATTERN,
    label: "RFC3339 timestamp",
  });
  if (!requireArray(errors, "mygo.newerTags", identity.newerTags)) return;
  const expectedTags = [
    ["v1.0.0-beta.15", "646d637b824b4836faaec20f4203d08679d149e4", "2026-12-22T23:27:40Z"],
    ["v1.0.0-beta.16", "0ead0c07101e904f82fa9d5882052007ae6ed87c", "2026-12-25T00:44:05Z"],
    ["v1.0.0-beta.17", "a50dce03bec3565d10d4550e736e162928b959e5", "2026-12-26T20:42:53Z"],
  ];
  if (identity.newerTags.length !== expectedTags.length) {
    errors.push("mygo.newerTags: must record beta.15, beta.16, and beta.17");
  }
  for (const [index, tag] of identity.newerTags.entries()) {
    const path = `mygo.newerTags[${index}]`;
    if (
      addExactKeys(errors, path, tag, ["tag", "commit", "publishedAt"])
    ) {
      requireString(errors, `${path}.tag`, tag.tag, {
        exact: expectedTags[index]?.[0],
      });
      requireString(errors, `${path}.commit`, tag.commit, {
        exact: expectedTags[index]?.[1],
      });
      requireString(errors, `${path}.publishedAt`, tag.publishedAt, {
        exact: expectedTags[index]?.[2],
      });
    }
  }
  const difference = requireString(
    errors,
    "mygo.versionDifference",
    identity.versionDifference,
  );
  if (!difference.includes("beta.17") || !difference.includes("does not benchmark beta.17")) {
    errors.push(
      "mygo.versionDifference: must document beta.17 and that this benchmark does not benchmark beta.17",
    );
  }
  if (
    addExactKeys(errors, "mygo.officialMainHead", identity.officialMainHead, [
      "commit",
      "committedAt",
      "observedAt",
      "note",
    ])
  ) {
    requireHex40(errors, "mygo.officialMainHead.commit", identity.officialMainHead.commit);
    requireString(
      errors,
      "mygo.officialMainHead.committedAt",
      identity.officialMainHead.committedAt,
      { pattern: RFC3339_PATTERN, label: "RFC3339 timestamp" },
    );
    requireString(
      errors,
      "mygo.officialMainHead.observedAt",
      identity.officialMainHead.observedAt,
      { pattern: RFC3339_PATTERN, label: "RFC3339 timestamp" },
    );
    requireString(errors, "mygo.officialMainHead.note", identity.officialMainHead.note);
  }
  if (
    addExactKeys(
      errors,
      "mygo.registryMainEvidence",
      identity.registryMainEvidence,
      ["commit", "observedAt", "note"],
    )
  ) {
    requireHex40(
      errors,
      "mygo.registryMainEvidence.commit",
      identity.registryMainEvidence.commit,
    );
    requireString(
      errors,
      "mygo.registryMainEvidence.observedAt",
      identity.registryMainEvidence.observedAt,
      { pattern: ISO_DATE_PATTERN, label: "ISO date" },
    );
    requireString(
      errors,
      "mygo.registryMainEvidence.note",
      identity.registryMainEvidence.note,
    );
  }
}

function validateBaselineContextRef(errors, baselineContext) {
  if (
    !addExactKeys(errors, "baselineContext", baselineContext, [
      "path",
      "sha256",
      "comparison",
      "paired",
      "pooled",
      "ratiosComputed",
      "superiorityClaimed",
    ])
  ) {
    return;
  }
  requireString(errors, "baselineContext.path", baselineContext.path, {
    exact: BASELINE_CONTEXT_PATH,
  });
  requireSha256(errors, "baselineContext.sha256", baselineContext.sha256);
  requireString(errors, "baselineContext.comparison", baselineContext.comparison, {
    exact: "separate-label-only",
  });
  requireBoolean(errors, "baselineContext.paired", baselineContext.paired, false);
  requireBoolean(errors, "baselineContext.pooled", baselineContext.pooled, false);
  requireBoolean(
    errors,
    "baselineContext.ratiosComputed",
    baselineContext.ratiosComputed,
    false,
  );
  requireBoolean(
    errors,
    "baselineContext.superiorityClaimed",
    baselineContext.superiorityClaimed,
    false,
  );
}

function validateEnvironmentGate(errors, environment) {
  if (
    !addExactKeys(errors, "correctnessGate.environment", environment, [
      "MYGO_GPU",
      "CGO_ENABLED",
      "GOTOOLCHAIN",
      "headlessRender",
      "cpuPath",
      "scaleFactor",
      "cachesOutsideRepo",
      "binariesOutsideRepo",
      "cleanStart",
    ])
  ) {
    return;
  }
  requireString(errors, "correctnessGate.environment.MYGO_GPU", environment.MYGO_GPU, {
    exact: "0",
  });
  requireString(
    errors,
    "correctnessGate.environment.CGO_ENABLED",
    environment.CGO_ENABLED,
    { exact: "0" },
  );
  requireString(
    errors,
    "correctnessGate.environment.GOTOOLCHAIN",
    environment.GOTOOLCHAIN,
    { exact: "local" },
  );
  requireBoolean(
    errors,
    "correctnessGate.environment.headlessRender",
    environment.headlessRender,
    true,
  );
  requireBoolean(
    errors,
    "correctnessGate.environment.cpuPath",
    environment.cpuPath,
    true,
  );
  requireFiniteNumber(
    errors,
    "correctnessGate.environment.scaleFactor",
    environment.scaleFactor,
    0,
  );
  if (environment.scaleFactor !== 1) {
    errors.push("correctnessGate.environment.scaleFactor: must be 1");
  }
  requireBoolean(
    errors,
    "correctnessGate.environment.cachesOutsideRepo",
    environment.cachesOutsideRepo,
    true,
  );
  requireBoolean(
    errors,
    "correctnessGate.environment.binariesOutsideRepo",
    environment.binariesOutsideRepo,
    true,
  );
  requireBoolean(
    errors,
    "correctnessGate.environment.cleanStart",
    environment.cleanStart,
    true,
  );
}

function validateScenes(errors, scenes, protocol, shadowControl) {
  if (!requireArray(errors, "scenes", scenes)) return;
  if (scenes.length !== EXPECTED_SCENE_IDS.length) {
    errors.push(
      `scenes: must contain ${EXPECTED_SCENE_IDS.length} entries (8 measured plus unavailable layer); got ${scenes.length}`,
    );
  }
  for (const [index, scene] of scenes.entries()) {
    const expectedId = EXPECTED_SCENE_IDS[index];
    if (expectedId === undefined) continue;
    if (isObject(scene) && scene.id !== expectedId) {
      errors.push(
        `scenes[${index}].id: must be ${expectedId}; got ${String(scene.id)}`,
      );
    }
  }

  for (const [index, scene] of scenes.entries()) {
    const path = `scenes[${index}]`;
    if (!isObject(scene)) {
      errors.push(`${path}: must be an object`);
      continue;
    }
    if (scene.id === "layer") {
      if (
        !addExactKeys(errors, path, scene, [
          "id",
          "status",
          "description",
          "skipReason",
        ])
      ) {
        continue;
      }
      requireString(errors, `${path}.id`, scene.id, { exact: "layer" });
      requireString(errors, `${path}.status`, scene.status, {
        exact: "unavailable",
      });
      requireString(errors, `${path}.description`, scene.description, {
        exact: LAYER_SCENE.description,
      });
      const reason = requireString(errors, `${path}.skipReason`, scene.skipReason);
      for (const phrase of [
        "no public full-surface layer/compositing API",
        "PushLayer",
        "not invented",
      ]) {
        if (!reason.includes(phrase)) {
          errors.push(`${path}.skipReason: must explicitly record ${JSON.stringify(phrase)}`);
        }
      }
      continue;
    }
    const definition = SCENE_DEFINITIONS[scene.id];
    if (!definition) {
      errors.push(`${path}.id: unexpected measured scene ${String(scene.id)}`);
      continue;
    }
    if (
      !addExactKeys(errors, path, scene, [
        "id",
        "status",
        "description",
        "size",
        "sampleCount",
        "iterations",
        "warmup",
        "frame",
        "gate",
        "statistics",
      ])
    ) {
      continue;
    }
    requireString(errors, `${path}.id`, scene.id, { exact: scene.id });
    requireString(errors, `${path}.status`, scene.status, { exact: "measured" });
    requireString(errors, `${path}.description`, scene.description, {
      exact: definition.description,
    });
    if (addExactKeys(errors, `${path}.size`, scene.size, ["width", "height"])) {
      requireInteger(errors, `${path}.size.width`, scene.size.width, 0, SCENE_WIDTH);
      requireInteger(errors, `${path}.size.height`, scene.size.height, 0, SCENE_HEIGHT);
    }
    const expectedSamples = protocol.samples * protocol.iterations;
    requireInteger(
      errors,
      `${path}.sampleCount`,
      scene.sampleCount,
      5,
      expectedSamples,
    );
    requireInteger(
      errors,
      `${path}.iterations`,
      scene.iterations,
      1,
      protocol.iterations,
    );
    requireInteger(
      errors,
      `${path}.warmup`,
      scene.warmup,
      1,
      protocol.warmup,
    );
    const frame = validateFrame(errors, `${path}.frame`, scene.frame, definition);
    if (frame) {
      validateGate(
        errors,
        `${path}.gate`,
        scene.gate,
        scene.id,
        frame,
        protocol,
        shadowControl,
      );
    }
    validateStatistics(errors, `${path}.statistics`, scene.statistics, scene);
  }
}

function validateCorrectnessGate(errors, report) {
  const gate = report.correctnessGate;
  if (
    !addExactKeys(errors, "correctnessGate", gate, [
      "status",
      "environment",
      "shadowControl",
    ])
  ) {
    return;
  }
  requireString(errors, "correctnessGate.status", gate.status, {
    exact: "passed",
  });
  validateEnvironmentGate(errors, gate.environment);
  const scenes = Array.isArray(report.scenes) ? report.scenes : [];
  const shadowFrame = scenes.find(scene => scene.id === "shadow")?.frame;
  validateShadowControl(
    errors,
    "correctnessGate.shadowControl",
    gate.shadowControl,
    shadowFrame,
  );
  if (gate.environment?.cleanStart !== report.repository?.cleanStart) {
    errors.push(
      "correctnessGate.environment.cleanStart: must match repository.cleanStart",
    );
  }
  if (gate.environment?.cpuPath !== true) {
    return;
  }
  const measured = scenes.filter(scene => scene.status === "measured");
  for (const scene of measured) {
    if (scene.gate?.cpuPath !== true || scene.gate?.passed !== true) {
      errors.push(
        `correctnessGate: measured scene ${scene.id} did not pass its CPU-path correctness gate`,
      );
    }
  }
}

function validateSummary(errors, summary) {
  if (
    !addExactKeys(errors, "summary", summary, [
      "measured",
      "unavailable",
      "unavailableSceneIds",
    ])
  ) {
    return;
  }
  requireInteger(errors, "summary.measured", summary.measured, 0, 8);
  requireInteger(errors, "summary.unavailable", summary.unavailable, 0, 1);
  if (!requireArray(errors, "summary.unavailableSceneIds", summary.unavailableSceneIds)) {
    return;
  }
  if (
    summary.unavailableSceneIds.length !== 1 ||
    summary.unavailableSceneIds[0] !== "layer"
  ) {
    errors.push("summary.unavailableSceneIds: must be exactly [\"layer\"]");
  }
}

function validateMarkdown(errors, markdown, report) {
  if (typeof markdown !== "string" || markdown.trim().length === 0) {
    errors.push("Markdown report: must be a non-empty string");
    return;
  }
  if (/\b(?:NaN|Infinity)\b/.test(markdown)) {
    errors.push("Markdown report: must not contain NaN or Infinity");
  }
  const paired = report.profile === "paired";
  const requiredText = [
    paired ? "# MyGo paired CPU raster benchmark" : "# MyGo headless CPU benchmark",
    "| scene | status | median ms | p95 ms | samples | checksum | nonclear coverage | correctness |",
    "| --- | --- | ---: | ---: | ---: | --- | ---: | --- |",
    "No timings exist for unavailable scenes.",
    "This report contains no Sun/Skia ratios, pooled timings, or superiority claim.",
  ];
  if (paired) {
    for (const phrase of ["prebuilt display list", "not comparable with full-pipeline"]) {
      if (!markdown.includes(phrase)) {
        errors.push(`Markdown report: paired report must document ${JSON.stringify(phrase)}`);
      }
    }
  }
  for (const phrase of requiredText) {
    if (!markdown.includes(phrase)) {
      errors.push(`Markdown report: missing required text ${JSON.stringify(phrase)}`);
    }
  }
  const lines = markdown.split(/\r?\n/);
  const scenes = Array.isArray(report.scenes) ? report.scenes : [];
  for (const scene of scenes) {
    if (scene.status === "unavailable") {
      if (scene.id !== "layer") continue;
      const escapedSkip = String(scene.skipReason).replaceAll("|", "\\|");
      const expectedRow = `| layer | unavailable | — | — | — | — | — | skipped: ${escapedSkip} |`;
      const matches = lines.filter(line => line === expectedRow).length;
      if (matches !== 1) {
        errors.push(
          "Markdown report: must contain exactly one escaped unavailable row for layer",
        );
      }
      continue;
    }
    const prefix = `| ${scene.id} | measured |`;
    const rows = lines.filter(line => line.startsWith(prefix));
    if (rows.length !== 1) {
      errors.push(
        `Markdown report: must contain exactly one measured row for ${scene.id}; got ${rows.length}`,
      );
      continue;
    }
    const cells = rows[0].split("|").map(cell => cell.trim());
    if (cells.length !== 10 || cells[0] !== "" || cells[9] !== "") {
      errors.push(
        `Markdown report: ${scene.id} row must have 8 unescaped table columns`,
      );
      continue;
    }
    const expected = {
      id: scene.id,
      status: "measured",
      median: scene.statistics.medianMs,
      p95: scene.statistics.p95Ms,
      samples: scene.sampleCount,
      checksum: scene.frame.checksum,
      coverage: scene.frame.nonclearFraction,
      correctness: "passed",
    };
    if (
      cells[1] !== expected.id ||
      cells[2] !== expected.status ||
      cells[5] !== String(expected.samples) ||
      cells[6] !== `\`${expected.checksum}\`` ||
      cells[8] !== expected.correctness
    ) {
      errors.push(`Markdown report: ${scene.id} row identity/checksum fields are stale`);
    }
    if (!/^\d+\.\d{6}$/.test(cells[3])) {
      errors.push(`Markdown report: ${scene.id} median must use 6 decimals`);
    } else if (Math.abs(Number(cells[3]) - expected.median) > 0.0000005 + 1e-12) {
      errors.push(`Markdown report: ${scene.id} median row disagrees with statistics`);
    }
    if (!/^\d+\.\d{6}$/.test(cells[4])) {
      errors.push(`Markdown report: ${scene.id} p95 must use 6 decimals`);
    } else if (Math.abs(Number(cells[4]) - expected.p95) > 0.0000005 + 1e-12) {
      errors.push(`Markdown report: ${scene.id} p95 row disagrees with statistics`);
    }
    if (!/^\d+\.\d{4}$/.test(cells[7])) {
      errors.push(`Markdown report: ${scene.id} coverage must use 4 decimals`);
    } else if (Math.abs(Number(cells[7]) - expected.coverage) > 0.00005 + 1e-12) {
      errors.push(`Markdown report: ${scene.id} coverage row disagrees with frame`);
    }
  }
}

export function validateReport(report, options = {}) {
  const errors = [];
  const warnings = [];
  const { markdown = null, expectedProfile = null } = options;
  if (!isObject(report)) {
    return {
      errors: ["report: root must be a JSON object"],
      warnings,
      summary: null,
    };
  }
  if (
    !addExactKeys(errors, "report", report, [
      "schemaVersion",
      "kind",
      "status",
      "profile",
      "observedAt",
      "observedAtUtc",
      "observedAtLocal",
      "timezone",
      "command",
      "protocol",
      "workloadBoundary",
      "host",
      "toolchain",
      "repository",
      "mygo",
      "baselineContext",
      "correctnessGate",
      "summary",
      "scenes",
    ])
  ) {
    return { errors, warnings, summary: null };
  }
  requireInteger(
    errors,
    "schemaVersion",
    report.schemaVersion,
    0,
    REPORT_SCHEMA_VERSION,
  );
  requireString(errors, "kind", report.kind, {
    exact: report.profile === "paired" ? PAIRED_REPORT_KIND : REPORT_KIND,
  });
  requireString(errors, "status", report.status, { exact: "measured" });
  const validProtocol = validateProtocol(errors, report, expectedProfile);
  validateTimesAndCommand(errors, report, markdown !== null);
  validateWorkloadBoundary(errors, report.workloadBoundary, report.profile === "paired");
  validateHost(errors, report.host);
  validateToolchain(
    errors,
    report.toolchain,
    report.correctnessGate?.environment ?? {},
    report.host ?? {},
  );
  validateRepository(errors, report.repository);
  validateMyGoIdentity(errors, report.mygo);
  validateBaselineContextRef(errors, report.baselineContext);
  validateCorrectnessGate(errors, report);
  validateSummary(errors, report.summary);
  validateWorkspacePaths(errors, report);
  if (validProtocol) {
    validateScenes(
      errors,
      report.scenes,
      report.protocol,
      report.correctnessGate?.shadowControl,
    );
  }
  if (markdown !== null) {
    validateMarkdown(errors, markdown, report);
  }
  return {
    errors,
    warnings,
    summary: {
      measured: Array.isArray(report.scenes)
        ? report.scenes.filter(scene => scene.status === "measured").length
        : 0,
      unavailable:
        Array.isArray(report.scenes)
          ? report.scenes.filter(scene => scene.status === "unavailable").length
          : 0,
      samples: report.protocol?.samples ?? 0,
    },
  };
}

function usage() {
  return [
    "usage: node benchmarks/competitors/mygo/validate-report.mjs <report.json> [report.md] [--smoke|--paired]",
    "",
    "Validates a standalone MyGo headless CPU benchmark report. Without --smoke",
    "or --paired the report profile must be full (2 warmups, 21 samples, 1 iteration",
    "per sample when produced by the default harness invocation). --paired validates",
    "the paired raster protocol (1 warmup, 7 samples, 1 iteration per sample).",
  ].join("\n");
}

export function main(argv = process.argv.slice(2)) {
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(usage());
    return 0;
  }
  const smoke = argv.includes("--smoke");
  const paired = argv.includes("--paired");
  const positional = argv.filter(argument => !argument.startsWith("-"));
  if (positional.length < 1 || positional.length > 2) {
    console.error(usage());
    return 1;
  }
  const jsonPath = resolve(positional[0]);
  const mdPath = positional[1] ? resolve(positional[1]) : null;
  let report;
  try {
    report = JSON.parse(readFileSync(jsonPath, "utf8"));
  } catch (error) {
    console.error(`MyGo benchmark report invalid: cannot read or parse ${jsonPath}: ${error.message}`);
    return 1;
  }
  let markdown = null;
  if (mdPath) {
    try {
      markdown = readFileSync(mdPath, "utf8");
    } catch (error) {
      console.error(`MyGo benchmark report invalid: cannot read ${mdPath}: ${error.message}`);
      return 1;
    }
  }
  if (smoke && paired) {
    console.error(usage());
    return 1;
  }
  const expectedProfile = smoke ? "smoke" : paired ? "paired" : "full";
  const result = validateReport(report, { markdown, expectedProfile });
  if (result.errors.length > 0) {
    console.error("MyGo benchmark report invalid:");
    for (const error of result.errors) {
      console.error(`  - ${error}`);
    }
    return 1;
  }
  for (const warning of result.warnings) {
    console.warn(`MyGo benchmark report warning: ${warning}`);
  }
  const summary = result.summary;
  console.log(
    `MyGo benchmark report ok: profile ${report.profile}, ${summary.measured} measured scenes, ` +
      `${summary.unavailable} explicitly unavailable, ${summary.samples} sample batches, ` +
      `protocol ${report.protocol.id}`,
  );
  return 0;
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  process.exitCode = main();
}
