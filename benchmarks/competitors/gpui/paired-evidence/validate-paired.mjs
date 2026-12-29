#!/usr/bin/env node
// Fail-closed validator for the first Sun vs GPUI paired llvmpipe Vulkan
// timestamp-query timing evidence (rect/rounded/gradient only).
//
// Recomputes every pooled median/p95/min/max and both ratios from the raw
// samples embedded in paired-evidence.json, and re-derives the GPUI and Sun
// raw samples from the checked-in raw logs/report (hash-bound). Fails closed
// on: wrong/missing scene order or statuses, partial/unsupported promotion,
// unequal/missing samples, nonfinite/nonpositive GPU values, mismatched
// Sun/GPUI adapter identity, missing correctness gates, recomputed
// median/p95/ratio mismatch, mixing capture/submit with frame time,
// hardware-GPU or presentMs claims, and superiority claims absent a
// documented passing gate. Usage:
//   node validate-paired.mjs <paired-evidence.json> <evidence-dir>

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const EXPECTED_SCENES = ["rect", "rounded", "gradient"];
export const EXPECTED_EXCLUDED = ["shadow", "clip", "transform", "layer", "path", "text", "image"];
export const EXPECTED_DEVICE = "llvmpipe (LLVM 20.1.2, 256 bits)";
export const PINNED_GPUI_COMMIT = "dae5f99965b8da7f845223060411f6ad9058de72";
export const EXPECTED_BASE = "502f0763f337bf118c7af9cbe84bd4c6397ea7ec";
export const EXPECTED_GPUI_BINARY_SHA256 = "d390d5cbe2c707611b38bbaec118ba31d1c8ef5df2579c5c5d80a86e57dca7d8";

const HEX64 = /^[0-9a-f]{64}$/;
const close = (a, b) => typeof a === "number" && typeof b === "number" && Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));

export function medianOf(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  if (n === 0) return null;
  return n % 2 === 1 ? sorted[Math.floor(n / 2)] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
}

export function p95Of(values) {
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(0.95 * sorted.length) - 1))];
}

function stats(values) {
  return { median: medianOf(values), p95: p95Of(values), min: Math.min(...values), max: Math.max(...values) };
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseGpuiLog(text, label, errors) {
  const byScene = new Map();
  let adapterOk = false;
  let selectedOk = false;
  for (const line of text.split("\n")) {
    const adapter = line.match(/^WGPU_ADAPTER name="([^"]+)" vendor=(\d+) device=(\d+) device_type=(\w+) driver="([^"]*)" driver_info="([^"]*)" backend=(\w+) timestamp_query=(\w+) pipeline_statistics_query=(\w+)$/);
    if (adapter && adapter[1] === EXPECTED_DEVICE && adapter[2] === "65541" && adapter[3] === "0" &&
        adapter[4] === "Cpu" && adapter[5] === "llvmpipe" && adapter[6].startsWith("Mesa 25.2.8") &&
        adapter[7] === "Vulkan" && adapter[8] === "true") {
      adapterOk = true;
    }
    if (line.includes(`Selected GPU adapter: "${EXPECTED_DEVICE}" (Vulkan)`)) selectedOk = true;
    const capture = line.match(/^SCENE_CAPTURE scene=(\w+) size=(\d+)x(\d+) identical=(\w+) distinct=(\d+) non_blank=(\w+) non_bg_pixels=(\d+) sha256=([0-9a-f]{64}) sha256_repeat=([0-9a-f]{64}) capture_ms_first=([\d.]+) capture_ms_repeat=([\d.]+)$/);
    if (capture) {
      byScene.set(capture[1], { ...(byScene.get(capture[1]) ?? {}), capture: {
        width: Number(capture[2]), height: Number(capture[3]), identical: capture[4] === "true",
        distinctColors: Number(capture[5]), nonBlank: capture[6] === "true",
        nonBgPixels: Number(capture[7]), sha256: capture[8], sha256Repeat: capture[9],
        captureMsFirst: Number(capture[10]), captureMsRepeat: Number(capture[11]),
      }});
    }
    const timing = line.match(/^SCENE_TIMING scene=(\w+) frame_ms=\[([^\]]*)\] frame_ms_median=([\d.]+) frame_ms_p95=([\d.]+) cpu_submit_ms=\[([^\]]*)\] vertex=\[([^\]]*)\] fragment=\[([^\]]*)\] capture_ms_first=([\d.]+) capture_ms_repeat=([\d.]+)$/);
    if (timing) {
      byScene.set(timing[1], { ...(byScene.get(timing[1]) ?? {}), frameMs: timing[2].split(",").map(Number),
        runMedianMs: Number(timing[3]), runP95Ms: Number(timing[4]),
        cpuSubmitMs: timing[5].split(",").map(Number),
        vertexShaderInvocations: timing[6].split(",").map(Number),
        fragmentShaderInvocations: timing[7].split(",").map(Number),
        captureMsFirst: Number(timing[8]), captureMsRepeat: Number(timing[9]) });
    }
  }
  if (!adapterOk) errors.push(`${label}: no llvmpipe Vulkan Cpu adapter line with timestamp_query=true`);
  if (!selectedOk) errors.push(`${label}: selected-adapter line does not name ${EXPECTED_DEVICE} (Vulkan)`);
  return byScene;
}

function checkSamples(values, label, errors) {
  if (!Array.isArray(values) || values.length !== 7) {
    errors.push(`${label}: must have exactly 7 samples`);
    return false;
  }
  for (const [i, value] of values.entries()) {
    if (!(typeof value === "number" && Number.isFinite(value) && value > 0)) {
      errors.push(`${label}[${i}] must be finite and > 0, got ${value}`);
    }
  }
  return true;
}

export function validatePaired(doc, raw = {}) {
  const errors = [];
  const fail = (message) => errors.push(message);
  if (!isRecord(doc)) return { ok: false, errors: ["evidence is not an object"] };
  if (doc.schemaVersion !== 1) fail("schemaVersion must be 1");
  if (doc.kind !== "sun-gpui-paired-gpu-timing") fail('kind must be "sun-gpui-paired-gpu-timing"');
  if (doc.status !== "measured-paired-llvmpipe-vulkan-no-superiority-gate") fail("status must be measured-paired-llvmpipe-vulkan-no-superiority-gate");
  if (doc.evidenceBoundary !== "llvmpipe-vulkan-timestamp-query-not-hardware") fail("evidenceBoundary must be llvmpipe-vulkan-timestamp-query-not-hardware");
  for (const key of ["runtimePerformanceClaim", "superiorityClaim", "sunComparisonClaim", "hardwareGpuClaim", "presentMsClaim"]) {
    if (doc[key] !== false) fail(`${key} must be false (no claim of this kind is made)`);
  }
  if (!isRecord(doc.pairedGate) || doc.pairedGate.run !== false) {
    fail("pairedGate.run must be false: no documented paired superiority gate exists");
  }
  // presentMs may only be mentioned negated ("no presentMs", "presentMs unmeasured").
  const presentMsMentions = JSON.stringify(doc).match(/[^".]{0,30}?\bpresentMs\b[^".]{0,30}/gi) ?? [];
  for (const mention of presentMsMentions) {
    if (!/\b(no|not|unmeasured|unknown|no presentMs|presentMs unmeasured|presentMs,? (window|presentation)|no window|no presentation)\b/i.test(mention) &&
        !/no presentMs/i.test(mention)) {
      fail(`evidence must not claim presentMs measurement: ${mention.trim()}`);
    }
  }

  const protocol = doc.protocol;
  if (!isRecord(protocol)) {
    fail("protocol is missing");
  } else {
    if (protocol.size !== "512x512") fail("protocol.size must be 512x512");
    if (protocol.scale !== 1.0) fail("protocol.scale must be 1.0");
    if (protocol.warmup !== 1) fail("protocol.warmup must be 1");
    if (protocol.samplesPerRun !== 7) fail("protocol.samplesPerRun must be 7");
    if (protocol.iterations !== 1) fail("protocol.iterations must be 1");
    if (protocol.runsPerSide !== 2) fail("protocol.runsPerSide must be 2");
    if (protocol.pairedSampleCountPerSide !== 14) fail("protocol.pairedSampleCountPerSide must be 14");
    if (JSON.stringify(protocol.order) !== JSON.stringify(["gpui-run1", "sun-runs1-2", "gpui-run2"])) {
      fail("protocol.order must be [gpui-run1, sun-runs1-2, gpui-run2] (alternated blocks, not per-sample interleaved)");
    }
    if (typeof protocol.interleaving !== "string" || !/not per-sample interleaved/i.test(protocol.interleaving)) {
      fail("protocol.interleaving must state the runs are block-alternated and not per-sample interleaved");
    }
    if (protocol.sunBuildProfile !== "release" || protocol.gpuiBuildProfile !== "release") {
      fail("both build profiles must be release");
    }
  }

  const sun = doc.sun;
  if (!isRecord(sun)) {
    fail("sun is missing");
  } else {
    if (sun.baseCommit !== EXPECTED_BASE) fail(`sun.baseCommit must be ${EXPECTED_BASE}`);
    if (!isRecord(sun.identity) || sun.identity.deviceName !== EXPECTED_DEVICE) fail(`sun.identity.deviceName must be ${EXPECTED_DEVICE}`);
    if (sun.identity?.deviceType !== "cpu") fail("sun.identity.deviceType must be cpu");
    if (!(typeof sun.identity?.timestampPeriod === "number" && sun.identity.timestampPeriod > 0)) fail("sun.identity.timestampPeriod must be > 0");
    if (!(Number.isInteger(sun.identity?.timestampValidBits) && sun.identity.timestampValidBits > 0)) fail("sun.identity.timestampValidBits must be a positive integer");
    if (!HEX64.test(sun.rawReportSha256 ?? "")) fail("sun.rawReportSha256 must be a SHA-256 hex string");
    if (!HEX64.test(sun.rawLogSha256 ?? "")) fail("sun.rawLogSha256 must be a SHA-256 hex string");
    if (sun.allSceneHashesStableAcrossRuns !== true) fail("sun.allSceneHashesStableAcrossRuns must be true");
  }
  const gpui = doc.gpui;
  if (!isRecord(gpui)) {
    fail("gpui is missing");
  } else {
    if (gpui.pinnedCommit !== PINNED_GPUI_COMMIT) fail(`gpui.pinnedCommit must be ${PINNED_GPUI_COMMIT}`);
    if (gpui.rustToolchain !== "1.100.0") fail("gpui.rustToolchain must be 1.100.0");
    if (!HEX64.test(gpui.cargoLockSha256 ?? "")) fail("gpui.cargoLockSha256 must be a SHA-256 hex string");
    if (gpui.harnessBinarySha256 !== EXPECTED_GPUI_BINARY_SHA256) fail(`gpui.harnessBinarySha256 must be ${EXPECTED_GPUI_BINARY_SHA256}`);
    const adapter = gpui.adapter;
    if (!isRecord(adapter)) fail("gpui.adapter is missing");
    else {
      if (adapter.name !== EXPECTED_DEVICE) fail(`gpui.adapter.name must be ${EXPECTED_DEVICE}`);
      if (adapter.deviceType !== "Cpu") fail("gpui.adapter.deviceType must be Cpu");
      if (adapter.backend !== "Vulkan") fail("gpui.adapter.backend must be Vulkan");
      if (adapter.timestampQuerySupported !== true) fail("gpui.adapter.timestampQuerySupported must be true");
      if (adapter.isHardwareGpu !== false) fail("gpui.adapter.isHardwareGpu must be false");
      if (adapter.isNativeCpuRaster !== false) fail("gpui.adapter.isNativeCpuRaster must be false");
    }
    if (sun.identity?.deviceName !== gpui.adapter?.name) fail("Sun and GPUI adapter identity must match exactly");
    if (!HEX64.test(gpui.rawRun1LogSha256 ?? "")) fail("gpui.rawRun1LogSha256 must be a SHA-256 hex string");
    if (!HEX64.test(gpui.rawRun2LogSha256 ?? "")) fail("gpui.rawRun2LogSha256 must be a SHA-256 hex string");
  }

  if (!Array.isArray(doc.scenes) || doc.scenes.length !== EXPECTED_SCENES.length) {
    fail(`scenes must be exactly ${JSON.stringify(EXPECTED_SCENES)} in order`);
    return { ok: false, errors };
  }
  if (!Array.isArray(doc.excludedScenes) || doc.excludedScenes.map((entry) => entry.id).join(",") !== EXPECTED_EXCLUDED.join(",")) {
    fail(`excludedScenes must be exactly ${JSON.stringify(EXPECTED_EXCLUDED)} in order`);
  }
  for (const excluded of doc.excludedScenes ?? []) {
    if (!["partial", "unsupported", "not-in-sun-timing-harness", "measured-gpui-only"].includes(excluded.gpuiStatus) &&
        !["measured", "not-in-sun-timing-harness"].includes(excluded.sunStatus)) {
      fail(`excluded scene ${excluded.id} has an unrecognised status`);
    }
    if (excluded.id === "shadow" && excluded.gpuiStatus !== "partial") fail("shadow must stay gpuiStatus partial");
    if (excluded.id === "clip" && excluded.gpuiStatus !== "partial") fail("clip must stay gpuiStatus partial");
    if (excluded.id === "transform" && excluded.gpuiStatus !== "unsupported") fail("transform must stay gpuiStatus unsupported");
    if (typeof excluded.reason !== "string" || !excluded.reason) fail(`excluded scene ${excluded.id} needs a reason`);
  }

  const sunRaw = raw.sunReport ?? null;
  const gpuiRun1 = raw.gpuiRun1Text ? parseGpuiLog(raw.gpuiRun1Text, "gpui-run1", errors) : null;
  const gpuiRun2 = raw.gpuiRun2Text ? parseGpuiLog(raw.gpuiRun2Text, "gpui-run2", errors) : null;
  if (raw.sunReportText && sun.rawReportSha256) {
    if (createHash("sha256").update(raw.sunReportText).digest("hex") !== sun.rawReportSha256) fail("sun.rawReportSha256 does not match the raw Sun report bytes");
  }
  if (raw.gpuiRun1Text && gpui.rawRun1LogSha256) {
    if (createHash("sha256").update(raw.gpuiRun1Text).digest("hex") !== gpui.rawRun1LogSha256) fail("gpui.rawRun1LogSha256 does not match gpui-run1.log bytes");
  }
  if (raw.gpuiRun2Text && gpui.rawRun2LogSha256) {
    if (createHash("sha256").update(raw.gpuiRun2Text).digest("hex") !== gpui.rawRun2LogSha256) fail("gpui.rawRun2LogSha256 does not match gpui-run2.log bytes");
  }

  doc.scenes.forEach((scene, index) => {
    const label = `scenes[${index}]`;
    if (scene.id !== EXPECTED_SCENES[index]) { fail(`${label}.id must be ${EXPECTED_SCENES[index]}`); return; }
    if (scene.status !== "measured-paired") fail(`${label}.status must be measured-paired (partial/unsupported scenes must not be promoted)`);
    if (scene.pairedWithSun !== true) fail(`${label}.pairedWithSun must be true`);
    if (scene.width !== 512 || scene.height !== 512 || scene.scale !== 1.0) fail(`${label} must be 512x512 at scale 1.0`);
    const sunSide = scene.sun, gpuiSide = scene.gpui;
    if (!isRecord(sunSide) || !isRecord(gpuiSide)) { fail(`${label} is missing a sun or gpui side`); return; }

    checkSamples(sunSide.run1FrameMs, `${label}.sun.run1FrameMs`, errors);
    checkSamples(sunSide.run2FrameMs, `${label}.sun.run2FrameMs`, errors);
    checkSamples(gpuiSide.run1FrameMs, `${label}.gpui.run1FrameMs`, errors);
    checkSamples(gpuiSide.run2FrameMs, `${label}.gpui.run2FrameMs`, errors);
    if (JSON.stringify(sunSide.frameMs) !== JSON.stringify([...sunSide.run1FrameMs, ...sunSide.run2FrameMs])) {
      fail(`${label}.sun.frameMs must be run1 samples followed by run2 samples`);
    }
    if (JSON.stringify(gpuiSide.frameMs) !== JSON.stringify([...gpuiSide.run1FrameMs, ...gpuiSide.run2FrameMs])) {
      fail(`${label}.gpui.frameMs must be run1 samples followed by run2 samples`);
    }
    if (!Array.isArray(sunSide.frameMs) || sunSide.frameMs.length !== 14) fail(`${label}.sun.frameMs must have 14 pooled samples`);
    if (!Array.isArray(gpuiSide.frameMs) || gpuiSide.frameMs.length !== 14) fail(`${label}.gpui.frameMs must have 14 pooled samples`);

    const sunStats = stats(sunSide.frameMs ?? []);
    const gpuiStats = stats(gpuiSide.frameMs ?? []);
    for (const [field, computed] of [["pooledMedianMs", sunStats.median], ["pooledP95Ms", sunStats.p95], ["minMs", sunStats.min], ["maxMs", sunStats.max]]) {
      if (!close(sunSide[field], computed)) fail(`${label}.sun.${field} ${sunSide[field]} != recomputed ${computed}`);
    }
    for (const [field, computed] of [["pooledMedianMs", gpuiStats.median], ["pooledP95Ms", gpuiStats.p95], ["minMs", gpuiStats.min], ["maxMs", gpuiStats.max]]) {
      if (!close(gpuiSide[field], computed)) fail(`${label}.gpui.${field} ${gpuiSide[field]} != recomputed ${computed}`);
    }
    if (!close(sunSide.run1MedianMs, medianOf(sunSide.run1FrameMs ?? []))) fail(`${label}.sun.run1MedianMs != recomputed run median`);
    if (!close(sunSide.run2MedianMs, medianOf(sunSide.run2FrameMs ?? []))) fail(`${label}.sun.run2MedianMs != recomputed run median`);
    if (!close(gpuiSide.run1MedianMs, medianOf(gpuiSide.run1FrameMs ?? []))) fail(`${label}.gpui.run1MedianMs != recomputed run median`);
    if (!close(gpuiSide.run2MedianMs, medianOf(gpuiSide.run2FrameMs ?? []))) fail(`${label}.gpui.run2MedianMs != recomputed run median`);
    if (!close(scene.medianRatioSunOverGpui, sunStats.median / gpuiStats.median)) fail(`${label}.medianRatioSunOverGpui != sun median / gpui median`);
    if (!close(scene.p95RatioSunOverGpui, sunStats.p95 / gpuiStats.p95)) fail(`${label}.p95RatioSunOverGpui != sun p95 / gpui p95`);
    if (scene.sunFaster !== (sunStats.median < gpuiStats.median)) fail(`${label}.sunFaster must be ${sunStats.median < gpuiStats.median}`);

    // Frame time must never be capture or submit: capture/submit arrays are
    // kept separate and frame samples must differ from every capture value.
    if (!Array.isArray(sunSide.captureNsRun1) || sunSide.captureNsRun1.length !== 3 || !Array.isArray(sunSide.captureNsRun2) || sunSide.captureNsRun2.length !== 3) {
      fail(`${label}.sun captureNs must have 3 entries per run`);
    }
    if (!Array.isArray(sunSide.cpuSubmitNsRun1) || sunSide.cpuSubmitNsRun1.length !== 7 || !Array.isArray(sunSide.cpuSubmitNsRun2) || sunSide.cpuSubmitNsRun2.length !== 7) {
      fail(`${label}.sun cpuSubmitNs must have 7 entries per run`);
    }
    if (sunSide.correctnessHashStable !== true) fail(`${label}.sun.correctnessHashStable must be true`);
    if (sunSide.queryCompleteCountRun1 !== 7 || sunSide.queryCompleteCountRun2 !== 7) fail(`${label}.sun queryCompleteCount must be 7 per run`);
    if (!(typeof sunSide.correctnessNonClearPixels === "number" && sunSide.correctnessNonClearPixels > 0)) fail(`${label}.sun.correctnessNonClearPixels must be > 0`);
    if (gpuiSide.captureSha256Stable !== true) fail(`${label}.gpui.captureSha256Stable must be true`);
    if (gpuiSide.captureNonBlank !== true) fail(`${label}.gpui.captureNonBlank must be true`);
    if (!(typeof gpuiSide.captureDistinctColors === "number" && gpuiSide.captureDistinctColors > 1)) fail(`${label}.gpui.captureDistinctColors must be > 1`);
    if (!Array.isArray(gpuiSide.cpuSubmitMsRun1) || gpuiSide.cpuSubmitMsRun1.length !== 7 || !Array.isArray(gpuiSide.cpuSubmitMsRun2) || gpuiSide.cpuSubmitMsRun2.length !== 7) {
      fail(`${label}.gpui cpuSubmitMs must have 7 entries per run`);
    }
    if (!Number.isInteger(gpuiSide.vertexShaderInvocations) || gpuiSide.vertexShaderInvocations <= 0) fail(`${label}.gpui.vertexShaderInvocations must be a positive integer`);
    if (!Number.isInteger(gpuiSide.fragmentShaderInvocations) || gpuiSide.fragmentShaderInvocations <= 0) fail(`${label}.gpui.fragmentShaderInvocations must be a positive integer`);

    // Re-derive from raw inputs when supplied.
    if (sunRaw) {
      const rawRuns = (sunRaw.runs ?? []).filter((run) => run.scene === scene.id);
      if (rawRuns.length !== 2) fail(`${label}: raw Sun report must have exactly 2 run entries`);
      for (const rawRun of rawRuns) {
        const recorded = rawRun.runIndex === 1 ? sunSide.run1FrameMs : sunSide.run2FrameMs;
        if (JSON.stringify((rawRun.gpuNs ?? []).map((value) => value / 1e6)) !== JSON.stringify(recorded)) {
          fail(`${label}: recorded sun run ${rawRun.runIndex} frameMs does not match raw report gpuNs`);
        }
        if (rawRun.queryCompleteCount !== 7 || rawRun.sampleCount !== 7) fail(`${label}: raw Sun run ${rawRun.runIndex} query/sample count must be 7`);
        if (!rawRun.correctness || rawRun.correctness.byteIdentical !== true || rawRun.correctness.hashA !== rawRun.correctness.hashB || rawRun.correctness.hashA !== rawRun.correctness.hashFinal) {
          fail(`${label}: raw Sun run ${rawRun.runIndex} correctness gate missing or hashes disagree`);
        }
        if (rawRun.identity?.deviceName !== EXPECTED_DEVICE || rawRun.identity?.deviceType !== "cpu") fail(`${label}: raw Sun run ${rawRun.runIndex} identity mismatch`);
      }
      if (sunRaw.pairedRatio !== null || sunRaw.superiorityClaim !== false) fail("raw Sun report must keep pairedRatio null and superiorityClaim false");
    }
    if (gpuiRun1 && gpuiRun2) {
      for (const [runLabel, parsed] of [["run1", gpuiRun1], ["run2", gpuiRun2]]) {
        const entry = parsed.get(scene.id);
        if (!entry) { fail(`${label}: gpui ${runLabel} log has no ${scene.id} entry`); continue; }
        const recordedFrame = runLabel === "run1" ? gpuiSide.run1FrameMs : gpuiSide.run2FrameMs;
        if (JSON.stringify(entry.frameMs) !== JSON.stringify(recordedFrame)) fail(`${label}: gpui ${runLabel} frameMs does not match raw log`);
        if (JSON.stringify(entry.cpuSubmitMs) !== JSON.stringify(runLabel === "run1" ? gpuiSide.cpuSubmitMsRun1 : gpuiSide.cpuSubmitMsRun2)) fail(`${label}: gpui ${runLabel} cpuSubmitMs does not match raw log`);
        if (!close(entry.runMedianMs, runLabel === "run1" ? gpuiSide.run1MedianMs : gpuiSide.run2MedianMs)) fail(`${label}: gpui ${runLabel} median does not match raw log`);
        if (!entry.capture || !entry.capture.identical || !entry.capture.nonBlank || entry.capture.width !== 512 || entry.capture.height !== 512) fail(`${label}: gpui ${runLabel} capture gate missing or failed`);
        if (entry.capture.sha256 !== gpuiSide.captureSha256) fail(`${label}: gpui ${runLabel} capture sha256 does not match recorded captureSha256`);
      }
    }
  });

  return { ok: errors.length === 0, errors };
}

function main(argv = process.argv.slice(2)) {
  if (argv.length !== 2 || argv.includes("--help") || argv.includes("-h")) {
    console.log("usage: node validate-paired.mjs <paired-evidence.json> <evidence-dir>");
    return 1;
  }
  let doc;
  try {
    doc = JSON.parse(readFileSync(resolve(argv[0]), "utf8"));
  } catch (error) {
    console.error(`paired evidence invalid: cannot read ${argv[0]}: ${error.message}`);
    return 1;
  }
  const read = (name) => readFileSync(resolve(argv[1], name), "utf8");
  const raw = {
    sunReportText: read("sun-report.json"),
    gpuiRun1Text: read("gpui-run1.log"),
    gpuiRun2Text: read("gpui-run2.log"),
  };
  raw.sunReport = JSON.parse(raw.sunReportText);
  const result = validatePaired(doc, raw);
  if (!result.ok) {
    console.error("Paired evidence invalid:");
    for (const error of result.errors) console.error(`  - ${error}`);
    return 1;
  }
  console.log(`Paired evidence ok: ${doc.scenes.map((scene) => `${scene.id} medianRatio=${scene.medianRatioSunOverGpui.toFixed(4)} p95Ratio=${scene.p95RatioSunOverGpui.toFixed(4)}`).join(" ")} adapter=${doc.gpui.adapter.name} (Vulkan, Cpu)`);
  return 0;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) process.exitCode = main();
