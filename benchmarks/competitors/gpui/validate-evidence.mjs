import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export class EvidenceValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "EvidenceValidationError";
  }
}

const HEX64 = /^[0-9a-f]{64}$/;
const HEX40 = /^[0-9a-f]{40}$/;
const SUN_SCENES = [
  "rect",
  "rounded",
  "gradient",
  "shadow",
  "text",
  "image",
  "clip",
  "transform",
  "layer",
];
const CAPTURE_SCENES = [
  "quad_corners",
  "quad_borders",
  "gradients",
  "shadows",
  "opacity_blend",
  "image_fit",
  "text_sizes",
  "text_contrast",
  "content_masks",
  "path_geometry",
];

function fail(message) {
  throw new EvidenceValidationError(message);
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function requireRecord(evidence, key) {
  if (!isRecord(evidence[key])) fail(`${key} must be an object`);
  return evidence[key];
}

function requireString(value, label) {
  if (typeof value !== "string" || value.length === 0) {
    fail(`${label} must be a non-empty string`);
  }
}

function requireHex64(value, label) {
  if (typeof value !== "string" || !HEX64.test(value)) {
    fail(`${label} must be a lowercase SHA-256 hex string`);
  }
}

function requireHex40(value, label) {
  if (typeof value !== "string" || !HEX40.test(value)) {
    fail(`${label} must be a lowercase 40-hex git commit SHA`);
  }
}

export function validateEvidence(evidence) {
  if (!isRecord(evidence)) fail("evidence must be a JSON object");
  if (evidence.schemaVersion !== 1) fail('schemaVersion must be 1');
  if (evidence.kind !== "gpui-headless-capture-probe") {
    fail('kind must be "gpui-headless-capture-probe"');
  }
  if (evidence.status !== "measured-capture-only") {
    fail('status must be "measured-capture-only" (capture evidence only, not a performance measurement)');
  }
  for (const key of [
    "runtimePerformanceClaim",
    "superiorityClaim",
    "sunComparisonClaim",
  ]) {
    if (evidence[key] !== false) fail(`${key} must be false`);
  }

  const identity = requireRecord(evidence, "identity");
  requireString(identity.officialRepository, "identity.officialRepository");
  if (identity.officialRepository !== "zed-industries/gpui") {
    fail("identity.officialRepository must be zed-industries/gpui");
  }
  if (identity.defaultBranch !== "main") fail('identity.defaultBranch must be "main"');
  requireHex40(identity.pinnedCommit, "identity.pinnedCommit");
  requireHex40(identity.tagV030Commit, "identity.tagV030Commit");
  if (identity.workspaceVersion !== "0.3.0") {
    fail('identity.workspaceVersion must be "0.3.0"');
  }
  if (identity.rustToolchain !== "1.100.0") {
    fail('identity.rustToolchain must be "1.100.0"');
  }
  if (identity.tagV030HasVisualTests !== false) {
    fail("identity.tagV030HasVisualTests must be false (v0.3.0 has no gpui_visual_tests)");
  }
  if (identity.cratesIoPublished !== false) {
    fail("identity.cratesIoPublished must be false");
  }
  if (!Number.isInteger(identity.lockPackages) || identity.lockPackages <= 0) {
    fail("identity.lockPackages must be a positive integer");
  }

  const backend = requireRecord(evidence, "backend");
  if (backend.classification !== "wgpu_headless + software_vulkan_lavapipe") {
    fail('backend.classification must be "wgpu_headless + software_vulkan_lavapipe"');
  }
  for (const key of ["isHardwareGpu", "isNativeCpuRaster", "isWasm"]) {
    if (backend[key] !== false) fail(`backend.${key} must be false`);
  }
  if (backend.adapterDeviceType !== "Cpu") {
    fail('backend.adapterDeviceType must be "Cpu"');
  }
  if (backend.adapterBackend !== "Vulkan") {
    fail('backend.adapterBackend must be "Vulkan"');
  }
  if (!backend.adapterName?.includes("llvmpipe")) {
    fail("backend.adapterName must name llvmpipe");
  }
  if (backend.displayOrWindowRequired !== false) {
    fail("backend.displayOrWindowRequired must be false");
  }
  if (typeof backend.gpuiSoftwareWarning !== "string" || !backend.gpuiSoftwareWarning.includes("not hardware GPU")) {
    fail("backend.gpuiSoftwareWarning must record GPUI's software-adapter warning");
  }

  const capture = requireRecord(evidence, "capture");
  if (capture.binary !== "render_scenes") fail('capture.binary must be "render_scenes"');
  if (capture.package !== "gpui_visual_tests") {
    fail('capture.package must be "gpui_visual_tests"');
  }
  if (!Array.isArray(capture.scenesRequested) || capture.scenesRequested.length === 0) {
    fail("capture.scenesRequested must be a non-empty array");
  }
  for (const scene of capture.scenesRequested) {
    if (!CAPTURE_SCENES.includes(scene)) {
      fail(`capture.scenesRequested contains unknown scene ${scene}`);
    }
  }
  if (capture.backdrop !== "light" || capture.scale !== 1.0) {
    fail('capture must record backdrop "light" and scale 1.0');
  }
  requireHex64(capture.manifestSha256, "capture.manifestSha256");
  requireHex64(capture.binarySha256, "capture.binarySha256");
  if (!Number.isFinite(capture.coldBuildWallSeconds) || capture.coldBuildWallSeconds <= 0) {
    fail("capture.coldBuildWallSeconds must be a positive number");
  }
  if (!Number.isFinite(capture.warmRunWallSeconds) || capture.warmRunWallSeconds <= 0) {
    fail("capture.warmRunWallSeconds must be a positive number");
  }

  const repeatability = requireRecord(evidence, "repeatability");
  if (repeatability.allByteIdentical !== true) {
    fail("repeatability.allByteIdentical must be true");
  }
  if (!Array.isArray(repeatability.runs) || repeatability.runs.length < 2) {
    fail("repeatability.runs must list at least two runs");
  }

  if (!Array.isArray(evidence.sceneEvidence) || evidence.sceneEvidence.length !== capture.scenesRequested.length) {
    fail("sceneEvidence must have one entry per requested scene");
  }
  const seenFiles = new Set();
  for (const entry of evidence.sceneEvidence) {
    if (!isRecord(entry)) fail("sceneEvidence entries must be objects");
    if (!CAPTURE_SCENES.includes(entry.scene)) {
      fail(`sceneEvidence has unknown scene ${entry.scene}`);
    }
    if (typeof entry.file !== "string" || !entry.file.endsWith(".png")) {
      fail(`sceneEvidence entry for ${entry.scene} must name a .png file`);
    }
    if (seenFiles.has(entry.file)) fail(`duplicate sceneEvidence file ${entry.file}`);
    seenFiles.add(entry.file);
    if (!Number.isInteger(entry.width) || entry.width <= 0 || !Number.isInteger(entry.height) || entry.height <= 0) {
      fail(`sceneEvidence entry for ${entry.scene} must have positive integer dimensions`);
    }
    if (!Number.isInteger(entry.distinctColors) || entry.distinctColors <= 1) {
      fail(`sceneEvidence entry for ${entry.scene} must have distinctColors > 1 (non-blank)`);
    }
    if (!Number.isFinite(entry.backgroundFraction) || entry.backgroundFraction < 0 || entry.backgroundFraction >= 1) {
      fail(`sceneEvidence entry for ${entry.scene} must have backgroundFraction in [0, 1)`);
    }
    requireHex64(entry.sha256, `sceneEvidence.${entry.scene}.sha256`);
  }
  for (const scene of capture.scenesRequested) {
    if (!evidence.sceneEvidence.some((entry) => entry.scene === scene)) {
      fail(`sceneEvidence is missing requested scene ${scene}`);
    }
  }

  if (!Array.isArray(evidence.sunSceneMapping) || evidence.sunSceneMapping.length !== SUN_SCENES.length) {
    fail(`sunSceneMapping must cover exactly the ${SUN_SCENES.length} Sun scenes`);
  }
  const seenSun = new Set();
  for (const mapping of evidence.sunSceneMapping) {
    if (!isRecord(mapping)) fail("sunSceneMapping entries must be objects");
    if (!SUN_SCENES.includes(mapping.sunScene)) {
      fail(`sunSceneMapping has unknown Sun scene ${mapping.sunScene}`);
    }
    if (seenSun.has(mapping.sunScene)) fail(`duplicate sunSceneMapping for ${mapping.sunScene}`);
    seenSun.add(mapping.sunScene);
    if (mapping.executed !== false) {
      fail(`sunSceneMapping.${mapping.sunScene}.executed must be false (no Sun-equivalent GPUI run)`);
    }
    if (!["workload-class-only", "unsupported"].includes(mapping.status)) {
      fail(`sunSceneMapping.${mapping.sunScene}.status must be workload-class-only or unsupported`);
    }
    requireString(mapping.note, `sunSceneMapping.${mapping.sunScene}.note`);
  }

  const timings = requireRecord(evidence, "timingsBoundary");
  if (timings.recorded !== true) fail("timingsBoundary.recorded must be true");
  if (typeof timings.rule !== "string" || !timings.rule.includes("not native CPU raster")) {
    fail('timingsBoundary.rule must state that the path is "not native CPU raster"');
  }
  if (!Array.isArray(timings.unmeasured) || timings.unmeasured.length === 0) {
    fail("timingsBoundary.unmeasured must list unmeasured areas");
  }

  const guards = requireRecord(evidence, "guardBoundaries");
  if (guards.matrixAndScorecardUnchanged !== true) {
    fail("guardBoundaries.matrixAndScorecardUnchanged must be true");
  }
  if (guards.ciWorkflowUnchanged !== true) {
    fail("guardBoundaries.ciWorkflowUnchanged must be true");
  }
  if (guards.noMergePublishTagOrBump !== true) {
    fail("guardBoundaries.noMergePublishTagOrBump must be true");
  }

  return {
    status: evidence.status,
    backend: backend.classification,
    scenes: evidence.sceneEvidence.length,
    runs: repeatability.runs.length,
    sunScenesMapped: evidence.sunSceneMapping.length,
  };
}

function main() {
  const directory = dirname(fileURLToPath(import.meta.url));
  const evidencePath = process.argv[2] ?? join(directory, "evidence.json");
  const evidence = JSON.parse(readFileSync(evidencePath, "utf8"));
  const summary = validateEvidence(evidence);
  console.log(
    `GPUI headless capture evidence valid: status=${summary.status} backend=${summary.backend} scenes=${summary.scenes} runs=${summary.runs} sunScenes=${summary.sunScenesMapped}`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
