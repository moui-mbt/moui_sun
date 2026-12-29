import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export class TimingEvidenceValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "TimingEvidenceValidationError";
  }
}

const HEX64 = /^[0-9a-f]{64}$/;
const HEX40 = /^[0-9a-f]{40}$/;
const PINNED_COMMIT = "dae5f99965b8da7f845223060411f6ad9058de72";
const TIMED_SCENES = ["rect", "rounded", "gradient", "shadow", "clip", "layer", "transform", "path"];
const SUN_SCENES = ["rect", "rounded", "gradient", "shadow", "text", "image", "clip", "transform", "layer"];
const ALLOWED_STATUSES = new Set(["measured-gpui-only", "partial", "unsupported"]);

function fail(message) {
  throw new TimingEvidenceValidationError(message);
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function requireRecord(evidence, key) {
  if (!isRecord(evidence[key])) fail(`${key} must be an object`);
  return evidence[key];
}

function requireString(value, label) {
  if (typeof value !== "string" || value.length === 0) fail(`${label} must be a non-empty string`);
}

function requireHex64(value, label) {
  if (typeof value !== "string" || !HEX64.test(value)) {
    fail(`${label} must be a lowercase SHA-256 hex string`);
  }
}

function requireFinite(value, label) {
  if (typeof value !== "number" || !Number.isFinite(value)) fail(`${label} must be a finite number`);
}

function nearestRankP95(sorted) {
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(0.95 * sorted.length) - 1))];
}

export function validateTimingEvidence(evidence) {
  if (!isRecord(evidence)) fail("evidence must be a JSON object");
  if (evidence.schemaVersion !== 1) fail("schemaVersion must be 1");
  if (evidence.kind !== "gpui-headless-scene-timing") fail('kind must be "gpui-headless-scene-timing"');
  // Historical 2026-12-28 GPUI-only snapshot; the paired timing route
  // arrived with Sun PR #90. The top-level status keeps the dated snapshot
  // label; the paired subset is recorded in the scenes and in
  // paired-evidence/paired-evidence.json.
  if (evidence.status !== "measured-gpui-only-no-paired-gate") {
    fail('status must be "measured-gpui-only-no-paired-gate" (dated 2026-12-28 GPUI-only snapshot)');
  }
  for (const key of ["runtimePerformanceClaim", "superiorityClaim", "sunComparisonClaim"]) {
    if (evidence[key] !== false) fail(`${key} must be false`);
  }
  if (evidence.pairedRatio !== null) fail("pairedRatio must be null (no paired gate)");
  if (typeof evidence.gateOutcome !== "string" || !evidence.gateOutcome.includes("paired")) {
    fail("gateOutcome must describe the paired timing outcome");
  }

  const identity = requireRecord(evidence, "identity");
  if (identity.officialRepository !== "zed-industries/gpui") fail("identity.officialRepository must be zed-industries/gpui");
  if (identity.defaultBranch !== "main") fail('identity.defaultBranch must be "main"');
  if (identity.pinnedCommit !== PINNED_COMMIT) fail(`identity.pinnedCommit must be ${PINNED_COMMIT}`);
  if (identity.workspaceVersion !== "0.3.0") fail('identity.workspaceVersion must be "0.3.0"');
  if (identity.rustToolchain !== "1.100.0") fail('identity.rustToolchain must be "1.100.0"');
  requireHex64(identity.cargoLockSha256, "identity.cargoLockSha256");
  requireHex64(identity.harnessBinarySha256, "identity.harnessBinarySha256");
  if (identity.warmup < 1) fail("identity.warmup must be at least 1");
  if (identity.samplesPerRun < 7) fail("identity.samplesPerRun must be at least 7");
  if (identity.runs < 2) fail("identity.runs must be at least 2");
  if (identity.iterations !== 1) fail("identity.iterations must be 1");
  if (identity.size !== "512x512") fail('identity.size must be "512x512"');
  if (identity.scale !== 1.0) fail("identity.scale must be 1.0");
  if (identity.gpuiDeviceId !== "unset") fail('identity.gpuiDeviceId must be "unset"');

  const backend = requireRecord(evidence, "backend");
  if (backend.classification !== "wgpu_headless + software_vulkan_lavapipe") {
    fail('backend.classification must be "wgpu_headless + software_vulkan_lavapipe"');
  }
  for (const key of ["isHardwareGpu", "isNativeCpuRaster", "isWasm"]) {
    if (backend[key] !== false) fail(`backend.${key} must be false`);
  }
  if (backend.adapterDeviceType !== "Cpu") fail('backend.adapterDeviceType must be "Cpu"');
  if (backend.adapterBackend !== "Vulkan") fail('backend.adapterBackend must be "Vulkan"');
  if (!backend.adapterName?.includes("llvmpipe")) fail("backend.adapterName must name llvmpipe");
  if (!backend.adapterName.includes("LLVM 20.1.2")) fail("backend.adapterName must pin llvmpipe LLVM 20.1.2");
  if (backend.displayOrWindowRequired !== false) fail("backend.displayOrWindowRequired must be false");
  if (typeof backend.frameTimingRoute !== "string" || !backend.frameTimingRoute.includes("take_gpu_stats")) {
    fail("backend.frameTimingRoute must name take_gpu_stats");
  }
  if (typeof backend.frameTimingRoute !== "string" || !backend.frameTimingRoute.includes("render_scene")) {
    fail("backend.frameTimingRoute must use render_scene (not render_scene_to_image)");
  }
  if (typeof backend.captureRoute !== "string" || !backend.captureRoute.includes("render_scene_to_image")) {
    fail("backend.captureRoute must name render_scene_to_image");
  }

  const methodology = requireRecord(evidence, "methodology");
  if (methodology.warmupAtLeast1 !== true) fail("methodology.warmupAtLeast1 must be true");
  if (methodology.samplesAtLeast7 !== true) fail("methodology.samplesAtLeast7 must be true");
  if (methodology.iterations !== 1) fail("methodology.iterations must be 1");
  if (methodology.size !== "512x512" || methodology.scale !== 1.0) fail("methodology must record 512x512 at scale 1.0");
  if (!String(methodology.timingSeparation).includes("capture_ms")) {
    fail("methodology.timingSeparation must separate frame_ms from capture_ms");
  }

  if (!Array.isArray(evidence.scenes) || evidence.scenes.length !== TIMED_SCENES.length) {
    fail(`scenes must cover exactly the ${TIMED_SCENES.length} timed scenes`);
  }
  const seen = new Set();
  for (const scene of evidence.scenes) {
    if (!isRecord(scene)) fail("scenes entries must be objects");
    if (!TIMED_SCENES.includes(scene.id)) fail(`unknown timed scene ${scene.id}`);
    if (seen.has(scene.id)) fail(`duplicate timed scene ${scene.id}`);
    seen.add(scene.id);
    if (scene.width !== 512 || scene.height !== 512 || scene.scale !== 1.0) {
      fail(`scene ${scene.id} must be 512x512 at scale 1.0`);
    }
    // rect/rounded/gradient were paired on 2026-12-30; every other timed
    // scene stays GPUI-only (partial/unsupported fences live in sceneStatus).
    if (["rect", "rounded", "gradient"].includes(scene.id)) {
      if (scene.status !== "measured-paired-llvmpipe") fail(`scene ${scene.id} status must be measured-paired-llvmpipe`);
      if (scene.pairedWithSun !== true) fail(`scene ${scene.id} pairedWithSun must be true (paired 2026-12-30)`);
      if (typeof scene.pairedEvidence !== "string" || !scene.pairedEvidence.includes("paired-evidence/paired-evidence.json")) {
        fail(`scene ${scene.id} pairedEvidence must point at paired-evidence/paired-evidence.json`);
      }
    } else {
      if (scene.status !== "measured-gpui-only") fail(`scene ${scene.id} status must be measured-gpui-only`);
      if (scene.pairedWithSun !== false) fail(`scene ${scene.id} pairedWithSun must be false`);
    }
    if (scene.captureRepeatIdentical !== true) fail(`scene ${scene.id} captureRepeatIdentical must be true`);
    requireHex64(scene.captureSha256, `scene ${scene.id} captureSha256`);
    if (!Number.isInteger(scene.distinctColors) || scene.distinctColors <= 1) {
      fail(`scene ${scene.id} distinctColors must be > 1 (non-blank)`);
    }
    if (!Array.isArray(scene.frame_ms) || scene.frame_ms.length < 14) {
      fail(`scene ${scene.id} frame_ms must have at least 14 raw samples (2 runs x 7)`);
    }
    for (const sample of scene.frame_ms) {
      requireFinite(sample, `scene ${scene.id} frame_ms sample`);
      if (sample <= 0) fail(`scene ${scene.id} frame_ms samples must be positive`);
    }
    const sorted = [...scene.frame_ms].sort((a, b) => a - b);
    const expectedMedian = sorted.length % 2 === 1
      ? sorted[(sorted.length - 1) / 2]
      : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
    if (Math.abs(scene.frame_ms_median - expectedMedian) > 0.001) {
      fail(`scene ${scene.id} frame_ms_median must match median of raw frame_ms`);
    }
    if (Math.abs(scene.frame_ms_p95_nearest_rank - nearestRankP95(sorted)) > 0.001) {
      fail(`scene ${scene.id} frame_ms_p95_nearest_rank must be the nearest-rank p95 of raw frame_ms`);
    }
    if (scene.frame_ms_min !== Math.min(...scene.frame_ms)) fail(`scene ${scene.id} frame_ms_min must match raw samples`);
    if (scene.frame_ms_max !== Math.max(...scene.frame_ms)) fail(`scene ${scene.id} frame_ms_max must match raw samples`);
    requireFinite(scene.run1_median_ms, `scene ${scene.id} run1_median_ms`);
    requireFinite(scene.run2_median_ms, `scene ${scene.id} run2_median_ms`);
    for (const key of ["cpu_submit_ms_run1", "cpu_submit_ms_run2"]) {
      if (!Array.isArray(scene[key]) || scene[key].length < 7) fail(`scene ${scene.id} ${key} must have at least 7 samples`);
      for (const sample of scene[key]) {
        requireFinite(sample, `scene ${scene.id} ${key} sample`);
        if (sample <= 0) fail(`scene ${scene.id} ${key} samples must be positive`);
      }
    }
    for (const key of ["vertex_shader_invocations", "fragment_shader_invocations"]) {
      if (!Number.isInteger(scene[key]) || scene[key] <= 0) fail(`scene ${scene.id} ${key} must be a positive integer`);
    }
    for (const key of ["capture_ms_run1_first", "capture_ms_run1_repeat", "capture_ms_run2_first", "capture_ms_run2_repeat"]) {
      requireFinite(scene[key], `scene ${scene.id} ${key}`);
      if (scene[key] <= 0) fail(`scene ${scene.id} ${key} must be positive`);
    }
    // Capture (blocking readback) must not be conflated with frame time: repeat
    // captures are an order of magnitude larger than a single frame on this host.
    if (scene.capture_ms_run1_repeat < scene.frame_ms_median) {
      fail(`scene ${scene.id} capture_ms must stay distinct from frame_ms`);
    }
  }

  const blocker = requireRecord(evidence, "sunGpuBlocker");
  // Resolved by Sun PR #90 (502f076): the Sun displayless Vulkan
  // timestamp-query timing route now exists. A stale "blocked" claim here
  // would be false; the resolution and the paired subset must be recorded.
  if (blocker.status !== "resolved") fail("sunGpuBlocker.status must be resolved (Sun PR #90 timing route exists)");
  if (typeof blocker.resolvedBy !== "string" || !blocker.resolvedBy.includes("502f0763f337bf118c7af9cbe84bd4c6397ea7ec")) {
    fail("sunGpuBlocker.resolvedBy must cite the PR #90 base commit");
  }
  if (!Array.isArray(blocker.evidence) || blocker.evidence.length < 2) {
    fail("sunGpuBlocker.evidence must cite at least two concrete facts");
  }
  if (!JSON.stringify(blocker.evidence).includes("paired-evidence/paired-evidence.json")) {
    fail("sunGpuBlocker.evidence must point at the paired evidence");
  }
  requireString(blocker.nextRoute, "sunGpuBlocker.nextRoute");

  if (!Array.isArray(evidence.sceneStatus) || evidence.sceneStatus.length !== SUN_SCENES.length + 1) {
    fail(`sceneStatus must cover the 9 Sun scenes plus the GPUI-only path scene`);
  }
  const seenSun = new Set();
  for (const entry of evidence.sceneStatus) {
    if (!isRecord(entry)) fail("sceneStatus entries must be objects");
    if (entry.gpuiOnlyScene) {
      if (entry.gpuiOnlyScene !== "path" || entry.status !== "measured-gpui-only") {
        fail("the only GPUI-only sceneStatus entry must be path measured-gpui-only");
      }
      continue;
    }
    if (!SUN_SCENES.includes(entry.sunScene)) fail(`sceneStatus has unknown Sun scene ${entry.sunScene}`);
    if (seenSun.has(entry.sunScene)) fail(`duplicate sceneStatus for ${entry.sunScene}`);
    seenSun.add(entry.sunScene);
    if (!ALLOWED_STATUSES.has(entry.status)) {
      fail(`sceneStatus.${entry.sunScene}.status must be measured-gpui-only, partial, or unsupported`);
    }
    requireString(entry.note, `sceneStatus.${entry.sunScene}.note`);
  }
  for (const scene of ["text", "image", "transform"]) {
    const entry = evidence.sceneStatus.find((e) => e.sunScene === scene);
    if (!entry || entry.status !== "unsupported") {
      fail(`sceneStatus.${scene} must stay unsupported`);
    }
  }
  for (const scene of ["shadow", "clip", "layer"]) {
    const entry = evidence.sceneStatus.find((e) => e.sunScene === scene);
    if (!entry || entry.status !== "partial") fail(`sceneStatus.${scene} must stay partial`);
  }

  if (!Array.isArray(evidence.unmeasured) || evidence.unmeasured.length < 4) {
    fail("unmeasured must list the remaining boundaries");
  }
  const unmeasuredText = evidence.unmeasured.join(" ").toLowerCase();
  if (!unmeasuredText.includes("hardware")) fail("unmeasured must keep hardware GPU unmeasured");
  if (!unmeasuredText.includes("wasm")) fail("unmeasured must keep WASM/browser unmeasured");

  return {
    status: evidence.status,
    backend: backend.classification,
    scenes: evidence.scenes.length,
    samples: evidence.scenes.reduce((sum, scene) => sum + scene.frame_ms.length, 0),
    gate: evidence.gateOutcome,
  };
}

function main() {
  const directory = dirname(fileURLToPath(import.meta.url));
  const evidencePath = join(directory, "timing-evidence.json");
  const evidence = JSON.parse(readFileSync(evidencePath, "utf8"));
  const summary = validateTimingEvidence(evidence);
  console.log(
    `GPUI scene timing evidence valid: status=${summary.status} backend=${summary.backend} scenes=${summary.scenes} rawSamples=${summary.samples} gate=${summary.gate}`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
