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
  "opacity_nested",
  "nested_opacity_transform",
  "shadow",
  "texture_composite",
]);

const gateRejectedFeatures = Object.freeze({
  Vulkan: new Set(),
  GLES: new Set(),
  D3D12: new Set([
    "stroke_rect",
    "stroke_rounded_rect",
    "stroke_rounded_rect_brush_solid",
    "stroke_rounded_rect_brush_linear",
    "stroke_rounded_rect_brush_radial",
  ]),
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
// expectations.
const backendOnlyFeatureIds = Object.freeze({
  Vulkan: Object.freeze(["push_filter_blur"]),
  GLES: Object.freeze([]),
  D3D12: Object.freeze([]),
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
    /^id=([a-z0-9_]+) status=passed non_clear=(\d+) fnv1a64_a=(\d+) fnv1a64_b=(\d+) repeat_identical=(true|false)$/;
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

export { parseU64 };
