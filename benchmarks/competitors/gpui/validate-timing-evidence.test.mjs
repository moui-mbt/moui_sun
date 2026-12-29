import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  TimingEvidenceValidationError,
  validateTimingEvidence,
} from "./validate-timing-evidence.mjs";

const directory = dirname(fileURLToPath(import.meta.url));
const checkedIn = JSON.parse(readFileSync(join(directory, "timing-evidence.json"), "utf8"));

function mutable() {
  return structuredClone(checkedIn);
}

function expectInvalid(evidence, pattern) {
  assert.throws(
    () => validateTimingEvidence(evidence),
    { name: TimingEvidenceValidationError.name, message: pattern },
  );
}

test("checked-in historical snapshot validates; paired subset links to paired-evidence", () => {
  const summary = validateTimingEvidence(checkedIn);
  assert.equal(summary.status, "measured-gpui-only-no-paired-gate");
  for (const id of ["rect", "rounded", "gradient"]) {
    const scene = checkedIn.scenes.find((entry) => entry.id === id);
    assert.equal(scene.status, "measured-paired-llvmpipe");
    assert.equal(scene.pairedWithSun, true);
  }
  assert.equal(checkedIn.sunGpuBlocker.status, "resolved");
  assert.equal(summary.backend, "wgpu_headless + software_vulkan_lavapipe");
  assert.equal(summary.scenes, 8);
  assert.equal(summary.samples, 112);
  assert.equal(checkedIn.pairedRatio, null);
  assert.equal(checkedIn.runtimePerformanceClaim, false);
  assert.equal(checkedIn.superiorityClaim, false);
  assert.equal(checkedIn.sunComparisonClaim, false);
  assert.equal(checkedIn.backend.isHardwareGpu, false);
  assert.equal(checkedIn.backend.isNativeCpuRaster, false);
});

test("rejects any paired ratio, superiority, or performance claim", () => {
  const ratio = mutable();
  ratio.pairedRatio = 1.5;
  expectInvalid(ratio, /pairedRatio must be null/);

  const superior = mutable();
  superior.superiorityClaim = true;
  expectInvalid(superior, /superiorityClaim must be false/);

  const gate = mutable();
  gate.gateOutcome = "not related";
  expectInvalid(gate, /gateOutcome must describe the paired timing outcome/);
});

test("rejects hardware-GPU or CPU-raster reclassification and unpinned identity", () => {
  const hw = mutable();
  hw.backend.isHardwareGpu = true;
  expectInvalid(hw, /backend\.isHardwareGpu must be false/);

  const cpu = mutable();
  cpu.backend.isNativeCpuRaster = true;
  expectInvalid(cpu, /backend\.isNativeCpuRaster must be false/);

  const commit = mutable();
  commit.identity.pinnedCommit = "0000000000000000000000000000000000000000";
  expectInvalid(commit, /pinnedCommit must be/);

  const adapter = mutable();
  adapter.backend.adapterName = "NVIDIA GeForce RTX 4090";
  expectInvalid(adapter, /adapterName must name llvmpipe/);
});

test("rejects dropping raw samples, faking medians/p95, or mis-pairing a scene", () => {
  const dropped = mutable();
  dropped.scenes[0].frame_ms.pop();
  expectInvalid(dropped, /frame_ms must have at least 14/);

  const median = mutable();
  median.scenes[0].frame_ms_median = 99;
  expectInvalid(median, /frame_ms_median must match/);

  const p95 = mutable();
  p95.scenes[0].frame_ms_p95_nearest_rank = 0.5;
  expectInvalid(p95, /frame_ms_p95_nearest_rank/);

  const paired = mutable();
  paired.scenes.find((entry) => entry.id === "path").pairedWithSun = true;
  expectInvalid(paired, /pairedWithSun must be false/);

  const unpair = mutable();
  unpair.scenes[0].pairedWithSun = false;
  expectInvalid(unpair, /pairedWithSun must be true/);

  const blank = mutable();
  blank.scenes[0].distinctColors = 1;
  expectInvalid(blank, /distinctColors must be > 1/);

  const capture = mutable();
  capture.scenes[0].captureRepeatIdentical = false;
  expectInvalid(capture, /captureRepeatIdentical must be true/);

  const conflated = mutable();
  conflated.scenes[0].capture_ms_run1_repeat = 0.001;
  expectInvalid(conflated, /capture_ms must stay distinct from frame_ms/);
});

test("rejects conflating capture route with frame route and dropping the Sun blocker", () => {
  const route = mutable();
  route.backend.frameTimingRoute = "render_scene_to_image capture only";
  expectInvalid(route, /frameTimingRoute must name take_gpu_stats/);

  const blocker = mutable();
  blocker.sunGpuBlocker.status = "blocked";
  expectInvalid(blocker, /sunGpuBlocker\.status must be resolved/);

  const noRoute = mutable();
  delete noRoute.sunGpuBlocker.nextRoute;
  expectInvalid(noRoute, /nextRoute must be a non-empty string/);
});

test("rejects promoting text, image, or transform to pairable scenes", () => {
  for (const scene of ["text", "image", "transform"]) {
    const promoted = mutable();
    promoted.sceneStatus.find((e) => e.sunScene === scene).status = "measured-gpui-only";
    expectInvalid(promoted, new RegExp(`sceneStatus\\.${scene} must stay unsupported`));
  }
  for (const scene of ["shadow", "clip", "layer"]) {
    const promoted = mutable();
    promoted.sceneStatus.find((e) => e.sunScene === scene).status = "measured-gpui-only";
    expectInvalid(promoted, new RegExp(`sceneStatus\\.${scene} must stay partial`));
  }
  const dropped = mutable();
  dropped.sceneStatus = dropped.sceneStatus.filter((e) => e.sunScene !== "text");
  expectInvalid(dropped, /sceneStatus must cover/);
});
