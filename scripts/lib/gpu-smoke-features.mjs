// Shared per-feature smoke report parsing and validation for the internal
// Vulkan, GLES, and D3D12 proof entries.
const u64Max = (1n << 64n) - 1n;

export const sharedGpuProofFeatureIds = Object.freeze([
  "fill_rect",
  "fill_rounded_rect",
  "fill_rounded_rect_brush_solid",
  "fill_rounded_rect_brush_linear",
  "fill_rounded_rect_brush_radial",
  "stroke_rect",
  "stroke_rounded_rect",
  "stroke_rounded_rect_brush_solid",
  "stroke_rounded_rect_brush_linear",
  "stroke_rounded_rect_brush_radial",
  "rect_clip",
  "clip_under_transform",
  "affine_transform",
  "affine_rotation_skew_rect",
  "opacity_nested",
  "nested_opacity_transform",
  "shadow",
  "affine_rotation_skew_rounded_stroke_shadow",
  "texture_composite",
  "draw_image_stretch",
  "draw_image_two_stretch",
]);

const imageFeatureExpectations = Object.freeze({
  draw_image_stretch: Object.freeze({
    imageCount: 1,
    slotCount: 1,
    probeCount: 5,
  }),
  draw_image_transform: Object.freeze({
    imageCount: 1,
    slotCount: 1,
    probeCount: 5,
  }),
  draw_image_two_stretch: Object.freeze({
    imageCount: 2,
    slotCount: 2,
    probeCount: 6,
  }),
});

// The five D3D12 stroke fixtures must record the representative pixel probes
// they checked in addition to their non-clear count and repeat checksum.
const strokeProbeExpectations = Object.freeze({
  stroke_rect: 4,
  stroke_rounded_rect: 4,
  stroke_rounded_rect_brush_solid: 4,
  stroke_rounded_rect_brush_linear: 4,
  stroke_rounded_rect_brush_radial: 4,
});

// The shared affine rotation/skew/non-uniform FillRect fixture reports the
// eleven probes it checked through the standalone probe_count field.
const probeFeatureExpectations = Object.freeze({
  affine_rotation_skew_rect: Object.freeze({
    probeCount: 11,
  }),
  affine_rotation_skew_rounded_stroke_shadow: Object.freeze({
    probeCount: 14,
  }),
});

// The bounded multi-image proof is explicitly scoped. Reports must carry
// these claims as false so a passed render cannot be promoted to full image
// parity, hardware GPU, physical-desktop L3, timing, or superiority evidence.
export const gpuSmokeClaimKeys = Object.freeze([
  "fullImageParity",
  "fullGpuParity",
  "hardwareGpu",
  "metalHardware",
  "physicalDesktopL3",
  "presentMsMeasured",
  "adrGatePassed",
  "competitorParity",
  "superiority",
  "atlasCacheLifecycle",
  "asyncDelivery",
  "transformedTextureDraws",
]);

export const gpuSmokeScopeClaims = Object.freeze(
  Object.fromEntries(gpuSmokeClaimKeys.map(key => [key, false])),
);

const featureKeys = Object.freeze([
  "id",
  "status",
  "nonClearPixelCount",
  "fnv1a64",
  "repeatFnv1a64",
  "repeatStable",
  "imageCount",
  "slotCount",
  "probeCount",
]);

const forbiddenClaimPatterns = Object.freeze([
  /\bphysical[- ]desktop[- ]L3\b/i,
  /\bphysical\s+(?:GPU\s+)?hardware\b/i,
  /\bhardware[- ]GPU\b/i,
  /\bfull\s+(?:image|GPU)\s+parity\b/i,
  /\bpresentMs\b/i,
  /\b(?:measured|observed)\s+(?:frame\s+)?timing\b/i,
  /\b(?:beats?|outperforms?|superiority|faster\s+than|better\s+than|wins?\s+over)\b/i,
  /\bcompetitor\s+parity\b/i,
]);

const gateRejectedFeatures = Object.freeze({
  Vulkan: new Set(),
  GLES: new Set(),
  D3D12: new Set(),
});

function parseU64(value) {
  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    return null;
  }
  let parsed;
  try {
    parsed = BigInt(value);
  } catch {
    return null;
  }
  if (parsed < 0n || parsed > u64Max) {
    return null;
  }
  return parsed.toString();
}

// Backend-only features, on top of the shared set. Vulkan's public proof
// path renders balanced PushFilter(Blur) scopes (push_filter_blur); GLES and
// D3D12 still reject PushFilter, so the id must not leak into their
// expectations. The bounded affine-transformed public DrawImage fixture
// (draw_image_transform) is accepted on Vulkan and GLES (shared fixture) and
// on D3D12 (local fixture observed on WARP); push_filter_blur stays Vulkan-only.
const backendOnlyFeatureIds = Object.freeze({
  Vulkan: Object.freeze(["push_filter_blur", "draw_image_transform"]),
  GLES: Object.freeze(["draw_image_transform"]),
  D3D12: Object.freeze(["draw_image_transform"]),
});

export function expectedFeatureStatuses(backend) {
  const rejected = gateRejectedFeatures[backend];
  if (!rejected) {
    throw new Error(`unknown GPU smoke backend ${JSON.stringify(backend)}`);
  }
  const ids = [...sharedGpuProofFeatureIds, ...(backendOnlyFeatureIds[backend] ?? [])];
  return new Map(
    ids.map(id => [
      id,
      rejected.has(id) ? "gate-rejected-cpu-fallback" : "passed",
    ]),
  );
}

export function parseGpuFeatureLines(output, backend) {
  const prefix = `MoUI ${backend} feature: `;
  const passedPattern =
    /^id=([a-z0-9_]+) status=passed non_clear=(\d+) fnv1a64_a=(\d+) fnv1a64_b=(\d+) repeat_identical=(true|false)(?: image_count=(\d+) slot_count=(\d+))?(?: probe_count=(\d+))?$/;
  const rejectedPattern =
    /^id=([a-z0-9_]+) status=gate-rejected-cpu-fallback$/;
  const features = [];
  const errors = [];
  const seen = new Set();

  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith(prefix)) {
      continue;
    }
    const body = line.slice(prefix.length);
    let feature = null;
    const passed = body.match(passedPattern);
    if (passed) {
      feature = {
        id: passed[1],
        status: "passed",
        nonClearPixelCount: Number(passed[2]),
        fnv1a64: passed[3],
        repeatFnv1a64: passed[4],
        repeatStable: passed[5] === "true",
        imageCount: passed[6] !== undefined ? Number(passed[6]) : null,
        slotCount: passed[7] !== undefined ? Number(passed[7]) : null,
        probeCount: passed[8] !== undefined ? Number(passed[8]) : null,
      };
    } else {
      const rejected = body.match(rejectedPattern);
      if (rejected) {
        feature = {
          id: rejected[1],
          status: "gate-rejected-cpu-fallback",
          nonClearPixelCount: null,
          fnv1a64: null,
          repeatFnv1a64: null,
          repeatStable: null,
          imageCount: null,
          slotCount: null,
          probeCount: null,
        };
      }
    }
    if (feature === null) {
      errors.push(`malformed ${backend} feature line: ${line}`);
      continue;
    }
    if (seen.has(feature.id)) {
      errors.push(`duplicate ${backend} feature id ${feature.id}`);
      continue;
    }
    seen.add(feature.id);
    features.push(feature);
  }

  return { features, errors };
}

export function validateFeatureEntry(backend, feature) {
  if (!feature || typeof feature !== "object" || Array.isArray(feature)) {
    return `${backend} feature entry is not an object`;
  }
  const actualKeys = Object.keys(feature);
  for (const key of featureKeys) {
    if (!actualKeys.includes(key)) {
      return `${backend} feature ${feature.id ?? "<unknown>"} is missing ${key}`;
    }
  }
  for (const key of actualKeys) {
    if (!featureKeys.includes(key)) {
      return `${backend} feature ${feature.id ?? "<unknown>"} has unexpected field ${key}`;
    }
  }
  if (
    typeof feature.id !== "string" ||
    !/^[a-z0-9_]+$/.test(feature.id) ||
    feature.id.length === 0
  ) {
    return `${backend} feature id is malformed`;
  }
  if (
    feature.status !== "passed" &&
    feature.status !== "gate-rejected-cpu-fallback"
  ) {
    return `${backend} feature ${feature.id} has invalid status ${JSON.stringify(feature.status)}`;
  }
  if (feature.status === "gate-rejected-cpu-fallback") {
    for (const key of [
      "nonClearPixelCount",
      "fnv1a64",
      "repeatFnv1a64",
      "repeatStable",
      "imageCount",
      "slotCount",
      "probeCount",
    ]) {
      if (feature[key] !== null) {
        return `${backend} rejected feature ${feature.id} must not carry ${key}`;
      }
    }
    return null;
  }
  if (
    !Number.isInteger(feature.nonClearPixelCount) ||
    feature.nonClearPixelCount <= 0
  ) {
    return `${backend} feature ${feature.id} non_clear pixel count must be a positive integer`;
  }
  const first = parseU64(feature.fnv1a64);
  const repeat = parseU64(feature.repeatFnv1a64);
  if (first === null || repeat === null) {
    return `${backend} feature ${feature.id} checksum is not a valid UInt64 decimal string`;
  }
  if (first !== repeat) {
    return `${backend} feature ${feature.id} checksum mismatch: ${feature.fnv1a64} != ${feature.repeatFnv1a64}`;
  }
  if (feature.repeatStable !== true) {
    return `${backend} feature ${feature.id} repeat checksum was not stable`;
  }
  const imageExpected = imageFeatureExpectations[feature.id] ?? null;
  if (imageExpected) {
    for (const key of ["imageCount", "slotCount", "probeCount"]) {
      if (
        !Number.isInteger(feature[key]) ||
        feature[key] !== imageExpected[key]
      ) {
        return `${backend} image feature ${feature.id} ${key} must be ${imageExpected[key]}, got ${JSON.stringify(feature[key])}`;
      }
    }
    return null;
  }
  const probeExpected = probeFeatureExpectations[feature.id] ?? null;
  if (probeExpected) {
    if (feature.imageCount !== null || feature.slotCount !== null) {
      return `${backend} probe-only feature ${feature.id} must not carry imageCount or slotCount`;
    }
    if (
      !Number.isInteger(feature.probeCount) ||
      feature.probeCount !== probeExpected.probeCount
    ) {
      return `${backend} feature ${feature.id} probeCount must be ${probeExpected.probeCount}, got ${JSON.stringify(feature.probeCount)}`;
    }
    return null;
  }
  const strokeProbeCount =
    backend === "D3D12" ? strokeProbeExpectations[feature.id] ?? null : null;
  if (strokeProbeCount !== null) {
    for (const key of ["imageCount", "slotCount"]) {
      if (feature[key] !== null) {
        return `${backend} non-image feature ${feature.id} must not carry ${key}`;
      }
    }
    if (
      !Number.isInteger(feature.probeCount) ||
      feature.probeCount !== strokeProbeCount
    ) {
      return `${backend} stroke feature ${feature.id} probeCount must be ${strokeProbeCount}, got ${JSON.stringify(feature.probeCount)}`;
    }
    return null;
  }
  for (const key of ["imageCount", "slotCount", "probeCount"]) {
    if (feature[key] !== null) {
      return `${backend} non-image feature ${feature.id} must not carry ${key}`;
    }
  }
  return null;
}

export function validateFeatureEntries(backend, features) {
  if (!Array.isArray(features)) {
    return `${backend} report features must be an array`;
  }
  const seen = new Set();
  for (const feature of features) {
    const error = validateFeatureEntry(backend, feature);
    if (error) {
      return error;
    }
    if (seen.has(feature.id)) {
      return `${backend} report contains duplicate feature id ${feature.id}`;
    }
    seen.add(feature.id);
  }
  return null;
}

export function validateFeatureSet(backend, features) {
  const entriesError = validateFeatureEntries(backend, features);
  if (entriesError) {
    return entriesError;
  }
  const expected = expectedFeatureStatuses(backend);
  const actual = new Map(features.map(feature => [feature.id, feature.status]));
  for (const id of expected.keys()) {
    if (!actual.has(id)) {
      return `${backend} report is missing feature ${id}`;
    }
    if (actual.get(id) !== expected.get(id)) {
      return `${backend} feature ${id} status must be ${expected.get(id)}, got ${actual.get(id)}`;
    }
  }
  for (const id of actual.keys()) {
    if (!expected.has(id)) {
      return `${backend} report contains unexpected feature ${id}`;
    }
  }
  return null;
}

function collectStrings(value, path, found) {
  if (typeof value === "string") {
    found.push({ path, value });
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      collectStrings(item, `${path}[${index}]`, found),
    );
    return;
  }
  if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      collectStrings(item, `${path}.${key}`, found);
    }
  }
}

export function hasForbiddenClaimText(value) {
  if (typeof value !== "string") {
    return false;
  }
  const normalized = value.replace(/not[- ]physical[- ]desktop[- ]L3/gi, "");
  return forbiddenClaimPatterns.some(pattern => pattern.test(normalized));
}

export function validateSmokeClaims(report) {
  if (!report || typeof report !== "object" || Array.isArray(report)) {
    return "report is not a JSON object";
  }
  if (!Object.prototype.hasOwnProperty.call(report, "claims")) {
    return "report is missing the false claims scope";
  }
  const claims = report.claims;
  if (!claims || typeof claims !== "object" || Array.isArray(claims)) {
    return "report claims scope must be a JSON object";
  }
  const actualKeys = Object.keys(claims);
  for (const key of gpuSmokeClaimKeys) {
    if (!actualKeys.includes(key)) {
      return `report claims scope is missing ${key}`;
    }
  }
  for (const key of actualKeys) {
    if (!gpuSmokeClaimKeys.includes(key)) {
      return `report claims scope has unexpected field ${key}`;
    }
  }
  for (const key of gpuSmokeClaimKeys) {
    if (claims[key] !== false) {
      return `report claims scope must keep ${key} false`;
    }
  }
  const strings = [];
  collectStrings(report, "report", strings);
  for (const { path, value } of strings) {
    if (hasForbiddenClaimText(value)) {
      return `${path} carries a forbidden parity, hardware, desktop-L3, timing, or superiority claim`;
    }
  }
  return null;
}

export { parseU64 };
