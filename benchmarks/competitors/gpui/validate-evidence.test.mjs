import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  EvidenceValidationError,
  validateEvidence,
} from "./validate-evidence.mjs";

const directory = dirname(fileURLToPath(import.meta.url));
const evidencePath = join(directory, "evidence.json");
const checkedInEvidence = JSON.parse(readFileSync(evidencePath, "utf8"));

function mutableEvidence() {
  return structuredClone(checkedInEvidence);
}

function expectInvalid(evidence, messagePattern) {
  assert.throws(
    () => validateEvidence(evidence),
    { name: EvidenceValidationError.name, message: messagePattern },
  );
}

test("checked-in GPUI evidence validates as capture-only, software-GPU", () => {
  const summary = validateEvidence(checkedInEvidence);
  assert.equal(summary.status, "measured-capture-only");
  assert.equal(summary.backend, "wgpu_headless + software_vulkan_lavapipe");
  assert.equal(summary.scenes, 10);
  assert.equal(summary.runs, 3);
  assert.equal(summary.sunScenesMapped, 9);
  assert.equal(checkedInEvidence.runtimePerformanceClaim, false);
  assert.equal(checkedInEvidence.superiorityClaim, false);
  assert.equal(checkedInEvidence.sunComparisonClaim, false);
  assert.equal(checkedInEvidence.backend.isHardwareGpu, false);
  assert.equal(checkedInEvidence.backend.isNativeCpuRaster, false);
  assert.equal(checkedInEvidence.backend.isWasm, false);
});

test("rejects performance or superiority claims", () => {
  const claimed = mutableEvidence();
  claimed.runtimePerformanceClaim = true;
  expectInvalid(claimed, /runtimePerformanceClaim must be false/);

  const superior = mutableEvidence();
  superior.superiorityClaim = true;
  expectInvalid(superior, /superiorityClaim must be false/);

  const compared = mutableEvidence();
  compared.sunComparisonClaim = true;
  expectInvalid(compared, /sunComparisonClaim must be false/);
});

test("rejects hardware-GPU or CPU-raster reclassification", () => {
  const hardware = mutableEvidence();
  hardware.backend.isHardwareGpu = true;
  expectInvalid(hardware, /backend\.isHardwareGpu must be false/);

  const cpuRaster = mutableEvidence();
  cpuRaster.backend.isNativeCpuRaster = true;
  expectInvalid(cpuRaster, /backend\.isNativeCpuRaster must be false/);

  const wasm = mutableEvidence();
  wasm.backend.isWasm = true;
  expectInvalid(wasm, /backend\.isWasm must be false/);

  const otherBackend = mutableEvidence();
  otherBackend.backend.classification = "wgpu_headless + hardware_gpu";
  expectInvalid(otherBackend, /backend\.classification/);

  const gpuType = mutableEvidence();
  gpuType.backend.adapterDeviceType = "DiscreteGpu";
  expectInvalid(gpuType, /adapterDeviceType must be "Cpu"/);
});

test("rejects blank or missing scene evidence", () => {
  const blank = mutableEvidence();
  blank.sceneEvidence[0].distinctColors = 1;
  expectInvalid(blank, /distinctColors > 1/);

  const missing = mutableEvidence();
  missing.sceneEvidence.pop();
  expectInvalid(missing, /one entry per requested scene/);

  const badHash = mutableEvidence();
  badHash.sceneEvidence[0].sha256 = "XYZ";
  expectInvalid(badHash, /SHA-256 hex/);
});

test("rejects non-repeatable or mis-pinned identity", () => {
  const notIdentical = mutableEvidence();
  notIdentical.repeatability.allByteIdentical = false;
  expectInvalid(notIdentical, /allByteIdentical must be true/);

  const wrongCommit = mutableEvidence();
  wrongCommit.identity.pinnedCommit = "dae5f99965b8da7f845223060411f6ad9058de7";
  expectInvalid(wrongCommit, /pinnedCommit must be a lowercase 40-hex git commit SHA/);

  const tagClaim = mutableEvidence();
  tagClaim.identity.tagV030HasVisualTests = true;
  expectInvalid(tagClaim, /tagV030HasVisualTests must be false/);
});

test("rejects executed Sun-equivalent mappings", () => {
  const executed = mutableEvidence();
  executed.sunSceneMapping[0].executed = true;
  expectInvalid(executed, /executed must be false/);

  const wrongStatus = mutableEvidence();
  wrongStatus.sunSceneMapping[0].status = "measured";
  expectInvalid(wrongStatus, /status must be workload-class-only or unsupported/);

  const dropped = mutableEvidence();
  dropped.sunSceneMapping.pop();
  expectInvalid(dropped, /exactly the 9 Sun scenes/);
});

test("rejects a timing rule that drops the CPU-raster boundary", () => {
  const weakened = mutableEvidence();
  weakened.timingsBoundary.rule = "Numbers may be compared with Sun.";
  expectInvalid(weakened, /not native CPU raster/);
});
