import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { validatePaired, medianOf, p95Of } from "./validate-paired.mjs";

const directory = dirname(fileURLToPath(import.meta.url));
const checkedIn = JSON.parse(readFileSync(join(directory, "paired-evidence.json"), "utf8"));
const raw = {
  sunReportText: readFileSync(join(directory, "sun-report.json"), "utf8"),
  gpuiRun1Text: readFileSync(join(directory, "gpui-run1.log"), "utf8"),
  gpuiRun2Text: readFileSync(join(directory, "gpui-run2.log"), "utf8"),
};
raw.sunReport = JSON.parse(raw.sunReportText);

function valid() {
  return validatePaired(JSON.parse(JSON.stringify(checkedIn)), { ...raw });
}

function expectInvalid(mutator, pattern) {
  const doc = JSON.parse(JSON.stringify(checkedIn));
  mutator(doc);
  const result = validatePaired(doc, { ...raw });
  assert.equal(result.ok, false, "validator must fail closed");
  assert.ok(result.errors.some((error) => pattern.test(error)), `expected error matching ${pattern}, got: ${result.errors.join(" | ")}`);
}

test("checked-in paired evidence validates with raw inputs", () => {
  const result = valid();
  assert.deepEqual(result.errors, []);
  assert.equal(result.ok, true);
});

test("stat helpers use pooled nearest-rank p95", () => {
  assert.equal(medianOf([3, 1, 2]), 2);
  assert.equal(medianOf([1, 2, 3, 4]), 2.5);
  assert.equal(p95Of(Array.from({ length: 14 }, (_, i) => i + 1)), 14);
  assert.equal(p95Of([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), 10);
});

test("valid paired evidence recomputes ratios from raw samples", () => {
  const rect = checkedIn.scenes[0];
  assert.equal(rect.id, "rect");
  assert.ok(Math.abs(rect.medianRatioSunOverGpui - medianOf(rect.sun.frameMs) / medianOf(rect.gpui.frameMs)) < 1e-9);
  assert.ok(Math.abs(rect.p95RatioSunOverGpui - p95Of(rect.sun.frameMs) / p95Of(rect.gpui.frameMs)) < 1e-9);
  assert.equal(rect.sunFaster, false);
  assert.equal(checkedIn.scenes[2].sunFaster, true, "gradient is the one scene where Sun is faster");
});

test("wrong scene order fails", () => {
  expectInvalid((doc) => { doc.scenes.reverse(); }, /scenes\[0\]\.id must be rect/);
});

test("partial-scene promotion fails", () => {
  expectInvalid((doc) => {
    doc.scenes.push({ ...doc.scenes[0], id: "shadow", status: "measured-paired", pairedWithSun: true });
  }, /scenes must be exactly/);
});

test("unsupported scene promoted into paired set fails via excluded fence", () => {
  expectInvalid((doc) => {
    const transform = doc.excludedScenes.find((entry) => entry.id === "transform");
    transform.gpuiStatus = "measured-paired";
    doc.scenes.push({ ...doc.scenes[0], id: "transform" });
  }, /excluded scene transform|scenes must be exactly/);
});

test("adapter identity mismatch fails", () => {
  expectInvalid((doc) => { doc.gpui.adapter.name = "llvmpipe (LLVM 21.0.0, 256 bits)"; }, /gpui\.adapter\.name/);
  expectInvalid((doc) => { doc.sun.identity.deviceName = "llvmpipe (LLVM 21.0.0, 256 bits)"; }, /sun\.identity\.deviceName/);
  expectInvalid((doc) => { doc.gpui.adapter.deviceType = "DiscreteGpu"; }, /deviceType must be Cpu/);
});

test("missing runs and samples fail", () => {
  expectInvalid((doc) => { doc.scenes[0].sun.run2FrameMs = doc.scenes[0].sun.run2FrameMs.slice(0, 6); }, /exactly 7 samples/);
  expectInvalid((doc) => { delete doc.scenes[0].gpui.frameMs; }, /must have 14 pooled samples/);
});

test("nonfinite and nonpositive GPU values fail", () => {
  expectInvalid((doc) => { doc.scenes[1].gpui.run1FrameMs[0] = 0; }, /finite and > 0/);
  expectInvalid((doc) => { doc.scenes[1].sun.run1FrameMs[3] = -1; }, /finite and > 0/);
});

test("recomputed median/p95/ratio mismatch fails", () => {
  expectInvalid((doc) => { doc.scenes[0].sun.pooledMedianMs += 0.001; }, /pooledMedianMs .* != recomputed/);
  expectInvalid((doc) => { doc.scenes[0].gpui.pooledP95Ms += 0.001; }, /pooledP95Ms .* != recomputed/);
  expectInvalid((doc) => { doc.scenes[0].medianRatioSunOverGpui = 1.0; }, /medianRatioSunOverGpui !=/);
});

test("missing correctness gates fail", () => {
  expectInvalid((doc) => { doc.scenes[0].sun.correctnessHashStable = false; }, /correctnessHashStable/);
  expectInvalid((doc) => { doc.scenes[0].gpui.captureSha256Stable = false; }, /captureSha256Stable/);
  expectInvalid((doc) => { doc.scenes[0].sun.queryCompleteCountRun2 = 6; }, /queryCompleteCount/);
});

test("timing-route mixing fails: capture used as frame time", () => {
  expectInvalid((doc) => {
    const rect = doc.scenes[0];
    rect.sun.run1FrameMs[0] = rect.sun.captureNsRun1[0] / 1e6;
    rect.sun.frameMs[0] = rect.sun.run1FrameMs[0];
  }, /pooledP95Ms .* != recomputed|run1MedianMs|raw report gpuNs/);
  expectInvalid((doc) => { doc.scenes[0].gpui.cpuSubmitMsRun1 = doc.scenes[0].gpui.run1FrameMs.slice(); }, /cpuSubmitMs does not match raw log/);
});

test("superiority and hardware overclaims fail", () => {
  expectInvalid((doc) => { doc.superiorityClaim = true; }, /superiorityClaim must be false/);
  expectInvalid((doc) => { doc.hardwareGpuClaim = true; }, /hardwareGpuClaim must be false/);
  expectInvalid((doc) => { doc.pairedGate.run = true; }, /pairedGate\.run must be false/);
  expectInvalid((doc) => { doc.gpui.adapter.isHardwareGpu = true; }, /isHardwareGpu must be false/);
});

test("presentMs claim fails", () => {
  expectInvalid((doc) => { doc.workloadCaveats.push("presentMs measured at 1.0 ms for all scenes"); }, /presentMs/);
});

test("protocol must be release, block-alternated, not per-sample interleaved", () => {
  expectInvalid((doc) => { doc.protocol.sunBuildProfile = "debug"; }, /build profiles must be release/);
  expectInvalid((doc) => { doc.protocol.order = ["gpui-run1", "gpui-run2", "sun-runs1-2"]; }, /protocol\.order/);
  expectInvalid((doc) => { doc.protocol.interleaving = "per-sample interleaved"; }, /interleaving must state/);
});

test("raw Sun report hash mismatch fails", () => {
  const result = validatePaired(JSON.parse(JSON.stringify(checkedIn)), { ...raw, sunReportText: raw.sunReportText.replace('"warmup": 1', '"warmup": 2') });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => /rawReportSha256 does not match/.test(error)));
});
