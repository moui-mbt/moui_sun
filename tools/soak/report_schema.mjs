// Machine-readable schema for Sun lab soak reports.
//
// Lab-only/reference-only: this module describes evidence, it does not run a
// renderer and never claims a real 72-hour observation from a bounded run.

export const SOAK_SCHEMA_VERSION = 1;
export const SOAK_REPORT_KIND = "moui-sun-soak-report";
export const SOAK_CONFIG_SCHEMA_VERSION = 1;
export const SOAK_CONFIG_KIND = "moui-sun-soak-config";

export const SOAK_MODES = Object.freeze([
  "bounded-smoke",
  "bounded-soak",
  "soak",
]);
export const SOAK_BACKENDS = Object.freeze([
  "cpu",
  "metal",
  "vulkan",
  "gles",
  "d3d12",
  "wasm",
]);
export const SOAK_SCENARIOS = Object.freeze([
  "cpu-raster",
  "gpu-presentation",
  "gpu-offscreen",
  "idle",
  "mixed",
]);
export const SOAK_RENDERER_PATHS = Object.freeze([
  "cpu",
  "metal",
  "vulkan",
  "gles",
  "d3d12",
  "wasm",
  "unknown",
]);
export const SOAK_EVENT_KINDS = Object.freeze([
  "crash",
  "termination",
  "non-zero-exit",
  "dropped-present",
  "failed-present",
  "gpu-device-lost",
  "cpu-fallback",
  "memory-sample",
  "frame",
  "unknown",
]);
export const SOAK_STATUSES = Object.freeze([
  "passed",
  "failed",
  "unknown",
]);
export const SOAK_RESULT_KINDS = Object.freeze([
  "bounded-smoke",
  "bounded-soak",
  "soak",
  "unknown",
]);
export const SOAK_OUTCOMES = Object.freeze([
  "passed",
  "failed",
  "unknown",
]);
export const SOAK_CAPABILITIES = Object.freeze([
  "crash-termination",
  "dropped-present",
  "failed-present",
  "gpu-device-loss",
  "cpu-fallback",
  "memory-growth",
  "frame-timing",
  "real-window-presentation",
  "physical-gpu",
]);
export const SOAK_MEMORY_SOURCES = Object.freeze([
  "rss",
  "allocated",
  "unknown",
]);
export const SOAK_CLAIMS = Object.freeze([
  "crash-free",
  "no-dropped-presents",
  "no-gpu-device-loss",
  "no-cpu-fallback",
  "bounded-memory-growth",
  "frame-timing",
  "72h-stable",
]);
export const SOAK_EVIDENCE_BOUNDARY =
  "lab-only-reference-only-bounded-smoke-not-72h-observation";
export const SOAK_BOUNDED_SOAK_BOUNDARY =
  "lab-only-real-process-bounded-soak-not-72h-observation";
export const SOAK_GPU_OFFSCREEN_SCENARIO = "gpu-offscreen";
export const SOAK_BOUNDED_GPU_OFFSCREEN_BOUNDARY =
  "lab-only-real-process-bounded-gpu-offscreen-soak-not-72h-not-hardware-GPU-not-physical-desktop-L3";
export const SOAK_GPU_OFFSCREEN_FRAME_TIMING_SCOPE =
  "offscreen-context-create-render-readback-release";
export const SOAK_GPU_CORRECTNESS_CHECK_BOUNDARY =
  "correctness-check-not-soak-evidence";
export const SOAK_GPU_OFFSCREEN_SCENE_WIDTH = 512;
export const SOAK_GPU_OFFSCREEN_SCENE_HEIGHT = 512;
export const SOAK_GPU_OFFSCREEN_SCALE_FACTOR = 1.0;
export const SOAK_GPU_OFFSCREEN_FORBIDDEN_CLAIMS = Object.freeze([
  "no-dropped-presents",
  "no-gpu-device-loss",
  "no-cpu-fallback",
  "72h-stable",
  "presentMs",
  "hardware-gpu",
  "physical-desktop-l3",
  "gate-pass",
  "superiority",
  "performance-promotion",
]);

// A bounded real-process soak is far shorter than the 72-hour gate and is
// never promotable to it. The maximum is one hour; the lab observation uses
// the 30-minute default.
export const SOAK_BOUNDED_SOAK_MIN_SECONDS = 60;
export const SOAK_BOUNDED_SOAK_MAX_SECONDS = 60 * 60;
export const SOAK_BOUNDED_SOAK_DEFAULT_SECONDS = 30 * 60;
export const SOAK_BOUNDED_SOAK_DEFAULT_GRACE_SECONDS = 60;
export const SOAK_BOUNDED_SOAK_KILL_ESCALATION_SECONDS = 5;
// Documented window tolerances: samples must begin within 5 seconds of the
// workload-relative start and reach the requested end within 5 seconds.
export const SOAK_BOUNDED_SOAK_START_TOLERANCE_SECONDS = 5;
export const SOAK_BOUNDED_SOAK_END_TOLERANCE_SECONDS = 5;

// Checked-in JSONL stdout protocol between a real workload and the harness.
// Unknown or malformed lines are rejected, never guessed.
export const SOAK_WORKLOAD_PROTOCOL = "moui-sun-soak-jsonl-v1";
export const SOAK_BOUNDED_SOAK_SAMPLE_SOURCE = "real-process-stdout";
export const SOAK_PROTOCOL_FRAME_TYPE = "frame";
export const SOAK_PROTOCOL_MEMORY_TYPE = "memory";
export const SOAK_PROTOCOL_EVENT_TYPES = Object.freeze([
  "crash",
  "non-zero-exit",
  "cpu-fallback",
  "dropped-present",
  "failed-present",
  "gpu-device-loss",
]);

// The 72-hour gate is a duration, not a duration that may be rounded down.
// Bounded smoke is deliberately far below it and may never be promoted.
export const SOAK_GATE_DURATION_SECONDS = 72 * 60 * 60;
export const SOAK_BOUNDED_SMOKE_MAX_SECONDS = 60;
export const SOAK_BOUNDED_SMOKE_DEFAULT_SECONDS = 12;
export const SOAK_BOUNDED_SMOKE_DEFAULT_FRAMES = 24;
export const SOAK_BOUNDED_SMOKE_SEED = 20261227;
export const SOAK_BOUNDED_SMOKE_BACKEND = "cpu";
export const SOAK_BOUNDED_SMOKE_SCENARIO = "cpu-raster";
export const SOAK_BOUNDED_SMOKE_RENDERER_PATH = "cpu";

export function isSoakMode(value) {
  return SOAK_MODES.includes(value);
}
export function isSoakBackend(value) {
  return SOAK_BACKENDS.includes(value);
}
export function isSoakScenario(value) {
  return SOAK_SCENARIOS.includes(value);
}
export function isSoakEventKind(value) {
  return SOAK_EVENT_KINDS.includes(value);
}
export function isSoakCapability(value) {
  return SOAK_CAPABILITIES.includes(value);
}
