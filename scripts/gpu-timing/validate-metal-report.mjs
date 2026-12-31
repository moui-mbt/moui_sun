#!/usr/bin/env node
// Fail-closed validator for the bounded macOS hosted-runner Metal GPU-command
// timing report. A passed report must carry real observed Metal device
// identity, paired raw gpuStartTime/gpuEndTime timestamps, separate Mach-clock
// CPU submit timing, repeat-identical non-blank readback hashes for the shared
// six scenes, explicit present-latency-unobserved fields, and complete cleanup.
// Honest explicit skipped/failed shapes are accepted only with concrete
// stage/reason, false claims, empty timing payloads, and honest cleanup.
import { readFileSync } from "node:fs";
import { medianOf, p95Of } from "./validate-report.mjs";

export const METAL_SCHEMA_VERSION = 1;
export const METAL_REPORT_KIND = "moui-sun-macos-metal-timing";
export const METAL_BACKEND = "metal";
export const METAL_EVIDENCE_BOUNDARY =
  "macos-hosted-runner-metal-gpu-timestamp-present-latency-not-physical-hardware-not-physical-desktop-L3";
export const METAL_DEVICE_CLASSIFICATION =
  "observed-metal-default-device-identity-not-physical-hardware";
export const METAL_EXPECTED_SCENES = Object.freeze([
  "rect",
  "rounded",
  "gradient",
  "shadow",
  "clip",
  "transform",
]);
export const METAL_SCENE_SIZE_PX = 512;
export const METAL_CAPTURE_BYTE_LENGTH = METAL_SCENE_SIZE_PX * METAL_SCENE_SIZE_PX * 4;
export const METAL_U64_MAX = 18446744073709551615n;
export const METAL_PRESENT_STATUS = "present-latency-unobserved";
export const METAL_PRESENT_REASON =
  "no CAMetalLayer drawable/addPresentedHandler presentation path in bounded offscreen slice";
export const METAL_DEVICE_UNAVAILABLE_REASON =
  "Metal default device unavailable on this host";
export const METAL_CONTEXT_UNAVAILABLE_REASON =
  "Metal offscreen context unavailable on this host";
export const METAL_TIMESTAMPS_UNAVAILABLE_REASON =
  "Metal command-buffer gpuStartTime/gpuEndTime unavailable or invalid";
export const METAL_SKIP_CLEANUP_REASON =
  "no GPU timing resources or drawable/layer/window were created before the skip";
export const METAL_SKIP_CREATED_CLEANUP_REASON =
  "Metal timing resources created before the skip were released before reporting";
export const METAL_FAILED_CLEANUP_REASON =
  "probe failed; complete resource cleanup was not verified";
export const METAL_GPU_TIMESTAMP_UNIT = "host-uptime-seconds";
export const METAL_CPU_CLOCK_UNIT = "mach-continuous-time-ticks";
export const METAL_CPU_SUBMIT_SPAN =
  "command-buffer creation through commit and waitUntilCompleted";
export const METAL_STATISTICS_DEFINITION =
  "sorted median and nearest-rank p95 (rank = ceil(0.95*n), index = rank-1)";

const FAMILY_BITS = Object.freeze([
  [1, "Apple1"],
  [2, "Apple2"],
  [4, "Apple3"],
  [8, "Apple4"],
  [16, "Apple5"],
  [32, "Apple6"],
  [64, "Apple7"],
  [128, "Common1"],
  [256, "Common2"],
  [512, "Common3"],
  [1024, "Mac2"],
]);
const FEATURE_SET_BITS = Object.freeze([
  [1, "macOS_GPUFamily1_v1"],
  [2, "macOS_GPUFamily1_v2"],
  [4, "macOS_GPUFamily1_v3"],
  [8, "macOS_GPUFamily1_v4"],
  [16, "macOS_GPUFamily2_v1"],
]);

const PASSED_TOP_FIELDS = [
  "schemaVersion",
  "kind",
  "status",
  "backend",
  "evidenceBoundary",
  "deviceIdentity",
  "environment",
  "protocol",
  "claims",
  "pairedRatio",
  "presentLatency",
  "scenes",
  "runs",
  "sceneStatistics",
  "cleanup",
];
const TERMINAL_TOP_FIELDS = [
  "schemaVersion",
  "kind",
  "status",
  "backend",
  "evidenceBoundary",
  "stage",
  "reason",
  "deviceIdentity",
  "environment",
  "protocol",
  "claims",
  "pairedRatio",
  "presentLatency",
  "scenes",
  "runs",
  "sceneStatistics",
  "cleanup",
];
const CLAIM_FIELDS = [
  "hardwareGpu",
  "physicalDesktopL3",
  "competitorParity",
  "superiority",
  "adrGatePass",
  "timingGatePass",
];
const PRESENT_FIELDS = ["status", "reason", "presentMs", "layerCreated", "windowCreated"];
const SCENE_PRESENT_FIELDS = [
  "status",
  "reason",
  "presentMs",
  "presentMedianMs",
  "presentP95Ms",
];
const ENVIRONMENT_FIELDS = ["runnerImage", "xcodeVersion", "metalSdkVersion", "uname"];
const PROTOCOL_FIELDS = [
  "warmup",
  "samplesPerRun",
  "runs",
  "iterations",
  "sceneSizePx",
  "scaleFactor",
  "pixelFormat",
  "sceneOrder",
  "correctnessCapturesBeforeTiming",
  "finalCaptureAfterTiming",
  "timeoutBudgetMs",
  "gpuTimestampUnit",
  "cpuClockUnit",
  "cpuSubmitSpan",
  "statisticsDefinition",
];
const DEVICE_IDENTITY_FIELDS = [
  "name",
  "registryId",
  "unifiedMemory",
  "lowPower",
  "removable",
  "headless",
  "familyMask",
  "supportedFamilies",
  "featureSetMask",
  "supportedFeatureSets",
  "metalSdkMaxAllowedVersion",
  "metalSdkMinRequiredVersion",
  "clangMajorVersion",
  "clangMinorVersion",
  "osVersion",
  "osBuild",
  "classification",
  "hardwareGpuProven",
];
const RUN_FIELDS = [
  "runIndex",
  "scene",
  "width",
  "height",
  "scaleFactor",
  "gpuStartSeconds",
  "gpuEndSeconds",
  "gpuMs",
  "cpuSubmitMs",
  "cpuStartMachTicks",
  "cpuEndMachTicks",
  "timebase",
  "gpuMedianMs",
  "gpuP95Ms",
  "cpuMedianMs",
  "cpuP95Ms",
  "sampleCount",
  "correctness",
  "cleanup",
];
const TIMEBASE_FIELDS = [
  "numerator",
  "denominator",
  "gpuTimestampUnit",
  "cpuClockUnit",
];
const CORRECTNESS_FIELDS = [
  "hashA",
  "hashB",
  "hashFinal",
  "nonClearPixelCount",
  "byteIdentical",
  "repeatIdentical",
  "captureByteLength",
];
const PASSED_CLEANUP_FIELDS = [
  "contextReleased",
  "commandBufferReleased",
  "textureReleased",
  "deviceReleased",
  "drawableCreated",
  "layerCreated",
  "windowCreated",
  "complete",
];
const SKIP_CLEANUP_FIELDS = ["complete", "resourcesCreated", "reason"];
const FAILED_CLEANUP_FIELDS = ["complete", "reason"];
const SCENE_STAT_FIELDS = [
  "scene",
  "runCount",
  "pooledSampleCount",
  "gpuMedianMs",
  "gpuP95Ms",
  "cpuMedianMs",
  "cpuP95Ms",
  "correctnessHash",
  "nonClearPixelCount",
  "repeatIdentical",
  "presentLatency",
];

const KNOWN_FAILED_STAGES = Object.freeze([
  "environment-identity",
  "metal-device-identity",
  "unsupported-scene",
  "correctness-capture",
  "correctness-invariants",
  "timing-invariants",
  "cpu-submit-clock",
  "timed-draw",
  "deadline",
  "repeat-invariants",
  "internal",
]);

const GPU_TOLERANCE_MS = 1e-6;
const CPU_TOLERANCE_MS = 0.001;
const STAT_TOLERANCE_MS = 1e-6;

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function isNonNegativeSafeInteger(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isPositiveSafeInteger(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function nearlyEqual(actual, expected, tolerance) {
  return (
    isFiniteNumber(actual) &&
    isFiniteNumber(expected) &&
    Math.abs(actual - expected) <= tolerance
  );
}

function validateExactFields(object, expectedFields, prefix, fail) {
  if (!isPlainObject(object)) {
    fail(`${prefix} must be an object`);
    return false;
  }
  let valid = true;
  for (const field of expectedFields) {
    if (!hasOwn(object, field)) {
      fail(`${prefix}.${field} is missing`);
      valid = false;
    }
  }
  for (const key of Object.keys(object)) {
    if (!expectedFields.includes(key)) {
      fail(`${prefix} has unexpected field ${key}`);
      valid = false;
    }
  }
  return valid;
}

function parseU64DecimalString(value, prefix, fail) {
  if (typeof value !== "string" || !/^(0|[1-9][0-9]*)$/.test(value)) {
    fail(`${prefix} must be a canonical decimal U64 string`);
    return null;
  }
  let parsed;
  try {
    parsed = BigInt(value);
  } catch {
    fail(`${prefix} is not a decimal U64 string`);
    return null;
  }
  if (parsed > METAL_U64_MAX) {
    fail(`${prefix} exceeds the U64 maximum`);
    return null;
  }
  return parsed;
}

function expectedFamilyNames(mask) {
  return FAMILY_BITS.filter(([bit]) => (mask & bit) !== 0).map(([, name]) => name);
}

function expectedFeatureSetNames(mask) {
  return FEATURE_SET_BITS.filter(([bit]) => (mask & bit) !== 0).map(([, name]) => name);
}

function validateClaims(claims, prefix, fail) {
  if (!validateExactFields(claims, CLAIM_FIELDS, prefix, fail)) return;
  for (const field of CLAIM_FIELDS) {
    if (claims[field] !== false) {
      fail(`${prefix}.${field} must be false; this slice claims no hardware, desktop, parity, gate, or superiority evidence`);
    }
  }
}

function validatePresentLatency(present, prefix, fail) {
  if (!validateExactFields(present, PRESENT_FIELDS, prefix, fail)) return;
  if (present.status !== METAL_PRESENT_STATUS) {
    fail(`${prefix}.status must be ${METAL_PRESENT_STATUS}`);
  }
  if (present.reason !== METAL_PRESENT_REASON) {
    fail(`${prefix}.reason must be the exact offscreen no-presentation reason`);
  }
  if (present.presentMs !== null) {
    fail(`${prefix}.presentMs must be null when present latency is unobserved`);
  }
  if (present.layerCreated !== false) {
    fail(`${prefix}.layerCreated must be false; no CAMetalLayer drawable is used`);
  }
  if (present.windowCreated !== false) {
    fail(`${prefix}.windowCreated must be false; no window is created`);
  }
}

function validateScenePresentLatency(present, prefix, fail) {
  if (!validateExactFields(present, SCENE_PRESENT_FIELDS, prefix, fail)) return;
  if (present.status !== METAL_PRESENT_STATUS) {
    fail(`${prefix}.status must be ${METAL_PRESENT_STATUS}`);
  }
  if (present.reason !== METAL_PRESENT_REASON) {
    fail(`${prefix}.reason must be the exact offscreen no-presentation reason`);
  }
  for (const field of ["presentMs", "presentMedianMs", "presentP95Ms"]) {
    if (present[field] !== null) {
      fail(`${prefix}.${field} must be null when present latency is unobserved`);
    }
  }
}

function validateEnvironment(environment, prefix, fail, requireObserved) {
  if (!validateExactFields(environment, ENVIRONMENT_FIELDS, prefix, fail)) return;
  for (const field of ENVIRONMENT_FIELDS) {
    if (!isNonEmptyString(environment[field])) {
      fail(`${prefix}.${field} must be a non-empty string`);
      continue;
    }
    if (requireObserved && environment[field] === "unobserved") {
      fail(`${prefix}.${field} must be observed, not unobserved`);
    }
  }
}

function validateDeviceIdentity(identity, prefix, fail, options = {}) {
  const { requireObservedBuild = true, allowNull = false } = options;
  if (identity === null) {
    if (allowNull) return;
    fail(`${prefix} is required for this report`);
    return;
  }
  if (!validateExactFields(identity, DEVICE_IDENTITY_FIELDS, prefix, fail)) return;
  if (!isNonEmptyString(identity.name)) {
    fail(`${prefix}.name must be a non-empty observed Metal device name`);
  }
  parseU64DecimalString(identity.registryId, `${prefix}.registryId`, fail);
  for (const field of ["unifiedMemory", "lowPower", "removable", "headless"]) {
    if (typeof identity[field] !== "boolean") {
      fail(`${prefix}.${field} must be a boolean feature fact`);
    }
  }
  if (
    !isPositiveSafeInteger(identity.familyMask) ||
    identity.familyMask > 0x7ff
  ) {
    fail(`${prefix}.familyMask must be a positive integer within the recognized 11-bit family mask`);
  } else if (
    !Array.isArray(identity.supportedFamilies) ||
    JSON.stringify(identity.supportedFamilies) !==
      JSON.stringify(expectedFamilyNames(identity.familyMask))
  ) {
    fail(`${prefix}.supportedFamilies must match familyMask exactly`);
  }
  if (
    !isPositiveSafeInteger(identity.featureSetMask) ||
    identity.featureSetMask > 0x1f
  ) {
    fail(`${prefix}.featureSetMask must be a positive integer within the recognized 5-bit feature-set mask`);
  } else if (
    !Array.isArray(identity.supportedFeatureSets) ||
    JSON.stringify(identity.supportedFeatureSets) !==
      JSON.stringify(expectedFeatureSetNames(identity.featureSetMask))
  ) {
    fail(`${prefix}.supportedFeatureSets must match featureSetMask exactly`);
  }
  for (const field of ["metalSdkMaxAllowedVersion", "metalSdkMinRequiredVersion", "clangMajorVersion"]) {
    if (!isPositiveSafeInteger(identity[field])) {
      fail(`${prefix}.${field} must be a positive integer`);
    }
  }
  if (!isNonNegativeSafeInteger(identity.clangMinorVersion)) {
    fail(`${prefix}.clangMinorVersion must be a non-negative integer`);
  }
  if (!isNonEmptyString(identity.osVersion) || identity.osVersion === "unobserved") {
    fail(`${prefix}.osVersion must be an observed OS version string`);
  }
  if (!isNonEmptyString(identity.osBuild)) {
    fail(`${prefix}.osBuild must be a non-empty OS build string`);
  } else if (requireObservedBuild && identity.osBuild === "unobserved") {
    fail(`${prefix}.osBuild must be observed, not unobserved`);
  }
  if (identity.classification !== METAL_DEVICE_CLASSIFICATION) {
    fail(`${prefix}.classification must be ${METAL_DEVICE_CLASSIFICATION}`);
  }
  if (identity.hardwareGpuProven !== false) {
    fail(`${prefix}.hardwareGpuProven must be false; hosted-runner Metal identity does not prove physical hardware`);
  }
}

function validateProtocol(protocol, fail) {
  if (!validateExactFields(protocol, PROTOCOL_FIELDS, "protocol", fail)) {
    return null;
  }
  let valid = true;
  if (protocol.warmup !== 1) {
    fail("protocol.warmup must be 1");
    valid = false;
  }
  if (protocol.iterations !== 1) {
    fail("protocol.iterations must be 1");
    valid = false;
  }
  if (
    !Number.isSafeInteger(protocol.samplesPerRun) ||
    protocol.samplesPerRun < 7 ||
    protocol.samplesPerRun > 14
  ) {
    fail("protocol.samplesPerRun must be a bounded integer in 7..14");
    valid = false;
  }
  if (
    !Number.isSafeInteger(protocol.runs) ||
    protocol.runs < 2 ||
    protocol.runs > 4
  ) {
    fail("protocol.runs must be a bounded integer in 2..4");
    valid = false;
  }
  if (protocol.sceneSizePx !== METAL_SCENE_SIZE_PX) {
    fail(`protocol.sceneSizePx must be ${METAL_SCENE_SIZE_PX}`);
    valid = false;
  }
  if (protocol.scaleFactor !== 1) {
    fail("protocol.scaleFactor must be 1");
    valid = false;
  }
  if (protocol.pixelFormat !== "RGBA8Unorm") {
    fail("protocol.pixelFormat must be RGBA8Unorm");
    valid = false;
  }
  if (
    JSON.stringify(protocol.sceneOrder) !==
    JSON.stringify(METAL_EXPECTED_SCENES)
  ) {
    fail(`protocol.sceneOrder must be exactly ${JSON.stringify(METAL_EXPECTED_SCENES)} in order`);
    valid = false;
  }
  if (protocol.correctnessCapturesBeforeTiming !== 2) {
    fail("protocol.correctnessCapturesBeforeTiming must be 2");
    valid = false;
  }
  if (protocol.finalCaptureAfterTiming !== 1) {
    fail("protocol.finalCaptureAfterTiming must be 1");
    valid = false;
  }
  if (
    !Number.isSafeInteger(protocol.timeoutBudgetMs) ||
    protocol.timeoutBudgetMs < 1000 ||
    protocol.timeoutBudgetMs > 120000
  ) {
    fail("protocol.timeoutBudgetMs must be a bounded integer in 1000..120000");
    valid = false;
  }
  if (protocol.gpuTimestampUnit !== METAL_GPU_TIMESTAMP_UNIT) {
    fail(`protocol.gpuTimestampUnit must be ${METAL_GPU_TIMESTAMP_UNIT}`);
    valid = false;
  }
  if (protocol.cpuClockUnit !== METAL_CPU_CLOCK_UNIT) {
    fail(`protocol.cpuClockUnit must be ${METAL_CPU_CLOCK_UNIT}`);
    valid = false;
  }
  if (protocol.cpuSubmitSpan !== METAL_CPU_SUBMIT_SPAN) {
    fail(`protocol.cpuSubmitSpan must be ${METAL_CPU_SUBMIT_SPAN}`);
    valid = false;
  }
  if (protocol.statisticsDefinition !== METAL_STATISTICS_DEFINITION) {
    fail(`protocol.statisticsDefinition must be ${METAL_STATISTICS_DEFINITION}`);
    valid = false;
  }
  if (!valid) return null;
  return {
    warmup: protocol.warmup,
    samplesPerRun: protocol.samplesPerRun,
    runs: protocol.runs,
    iterations: protocol.iterations,
    timeoutBudgetMs: protocol.timeoutBudgetMs,
  };
}

function validatePassedCleanup(cleanup, prefix, fail) {
  if (!validateExactFields(cleanup, PASSED_CLEANUP_FIELDS, prefix, fail)) return;
  for (const field of [
    "contextReleased",
    "commandBufferReleased",
    "textureReleased",
    "deviceReleased",
    "complete",
  ]) {
    if (cleanup[field] !== true) {
      fail(`${prefix}.${field} must be true for complete cleanup`);
    }
  }
  for (const field of ["drawableCreated", "layerCreated", "windowCreated"]) {
    if (cleanup[field] !== false) {
      fail(`${prefix}.${field} must be false; this slice creates no drawable/layer/window`);
    }
  }
}

function validateTimebase(timebase, prefix, fail) {
  if (!validateExactFields(timebase, TIMEBASE_FIELDS, prefix, fail)) return false;
  let valid = true;
  for (const field of ["numerator", "denominator"]) {
    if (
      !Number.isSafeInteger(timebase[field]) ||
      timebase[field] <= 0 ||
      timebase[field] > 0xffffffff
    ) {
      fail(`${prefix}.${field} must be a positive integer within the U32 Mach timebase range`);
      valid = false;
    }
  }
  if (timebase.gpuTimestampUnit !== METAL_GPU_TIMESTAMP_UNIT) {
    fail(`${prefix}.gpuTimestampUnit must be ${METAL_GPU_TIMESTAMP_UNIT}`);
    valid = false;
  }
  if (timebase.cpuClockUnit !== METAL_CPU_CLOCK_UNIT) {
    fail(`${prefix}.cpuClockUnit must be ${METAL_CPU_CLOCK_UNIT}`);
    valid = false;
  }
  return valid;
}

function validateRun(run, index, protocol, fail) {
  const prefix = `runs[${index}]`;
  if (!validateExactFields(run, RUN_FIELDS, prefix, fail)) return null;
  const samples = protocol.samplesPerRun;
  let valid = true;
  const expectedRunIndex = Math.floor(index / METAL_EXPECTED_SCENES.length) + 1;
  const expectedScene = METAL_EXPECTED_SCENES[index % METAL_EXPECTED_SCENES.length];
  if (run.runIndex !== expectedRunIndex) {
    fail(`${prefix}.runIndex must be ${expectedRunIndex} for run order`);
    valid = false;
  }
  if (run.scene !== expectedScene) {
    fail(`${prefix}.scene must be ${expectedScene} for the ordered scene list`);
    valid = false;
  }
  if (run.width !== METAL_SCENE_SIZE_PX || run.height !== METAL_SCENE_SIZE_PX) {
    fail(`${prefix}.width and .height must be ${METAL_SCENE_SIZE_PX}`);
    valid = false;
  }
  if (run.scaleFactor !== 1) {
    fail(`${prefix}.scaleFactor must be 1`);
    valid = false;
  }
  if (run.sampleCount !== samples) {
    fail(`${prefix}.sampleCount must equal protocol.samplesPerRun ${samples}`);
    valid = false;
  }
  if (!validateTimebase(run.timebase, `${prefix}.timebase`, fail)) {
    valid = false;
  }
  const gpuStart = run.gpuStartSeconds;
  const gpuEnd = run.gpuEndSeconds;
  const gpuMs = run.gpuMs;
  const cpuMs = run.cpuSubmitMs;
  const cpuStartTicks = run.cpuStartMachTicks;
  const cpuEndTicks = run.cpuEndMachTicks;
  for (const field of [
    "gpuStartSeconds",
    "gpuEndSeconds",
    "gpuMs",
    "cpuSubmitMs",
    "cpuStartMachTicks",
    "cpuEndMachTicks",
  ]) {
    if (!Array.isArray(run[field]) || run[field].length !== samples) {
      fail(`${prefix}.${field} must have exactly ${samples} samples`);
      valid = false;
    }
  }
  if (!valid) {
    return null;
  }
  const computedGpuMs = [];
  const computedCpuMs = [];
  for (let sampleIndex = 0; sampleIndex < samples; sampleIndex++) {
    const sPrefix = `${prefix}[sample ${sampleIndex + 1}]`;
    const start = gpuStart[sampleIndex];
    const end = gpuEnd[sampleIndex];
    const declaredGpuMs = gpuMs[sampleIndex];
    if (!isFiniteNumber(start) || !isFiniteNumber(end)) {
      fail(`${sPrefix}: GPU start/end timestamps must be finite`);
      continue;
    }
    if (start <= 0) {
      fail(`${sPrefix}: GPU start timestamp must be > 0 host-uptime seconds`);
    }
    if (end <= start) {
      fail(`${sPrefix}: GPU end timestamp must be greater than GPU start timestamp`);
    }
    if (!isFiniteNumber(declaredGpuMs) || declaredGpuMs <= 0) {
      fail(`${sPrefix}: gpuMs must be finite and > 0`);
    }
    const recomputedGpuMs = (end - start) * 1000;
    if (!isFiniteNumber(recomputedGpuMs) || recomputedGpuMs <= 0) {
      fail(`${sPrefix}: GPU duration recomputed from raw timestamps is not finite and positive`);
    } else if (!nearlyEqual(declaredGpuMs, recomputedGpuMs, GPU_TOLERANCE_MS)) {
      fail(`${sPrefix}: gpuMs ${declaredGpuMs} does not match raw timestamp delta ${recomputedGpuMs}`);
    }
    computedGpuMs.push(declaredGpuMs);
    if (sampleIndex > 0) {
      const previousStart = gpuStart[sampleIndex - 1];
      if (isFiniteNumber(previousStart) && start < previousStart) {
        fail(`${sPrefix}: GPU start timestamps must not go backwards within a run`);
      }
    }
    const cpuStart = cpuStartTicks[sampleIndex];
    const cpuEnd = cpuEndTicks[sampleIndex];
    const startBig = parseU64DecimalString(cpuStart, `${sPrefix}.cpuStartMachTicks`, fail);
    const endBig = parseU64DecimalString(cpuEnd, `${sPrefix}.cpuEndMachTicks`, fail);
    const declaredCpuMs = cpuMs[sampleIndex];
    if (!isFiniteNumber(declaredCpuMs) || declaredCpuMs < 0) {
      fail(`${sPrefix}: cpuSubmitMs must be finite and >= 0`);
    }
    if (startBig === null || endBig === null) {
      continue;
    }
    if (endBig < startBig) {
      fail(`${sPrefix}: CPU submit Mach clock went backwards`);
      continue;
    }
    if (sampleIndex > 0) {
      const previousStart = parseU64DecimalString(
        cpuStartTicks[sampleIndex - 1],
        `${sPrefix}.previousCpuStartMachTicks`,
        () => {},
      );
      if (previousStart !== null && startBig < previousStart) {
        fail(`${sPrefix}: CPU submit start ticks must not go backwards within a run`);
      }
    }
    const tickDelta = endBig - startBig;
    if (tickDelta > 9007199254740991n) {
      fail(`${sPrefix}: CPU submit tick delta exceeds exact integer conversion range`);
      continue;
    }
    const recomputedCpuMs =
      (Number(tickDelta) * run.timebase.numerator) /
      run.timebase.denominator /
      1000000;
    if (!isFiniteNumber(recomputedCpuMs) || recomputedCpuMs < 0) {
      fail(`${sPrefix}: CPU duration recomputed from Mach ticks/timebase is not finite and non-negative`);
    } else if (!nearlyEqual(declaredCpuMs, recomputedCpuMs, CPU_TOLERANCE_MS)) {
      fail(`${sPrefix}: cpuSubmitMs ${declaredCpuMs} does not match Mach ticks/timebase ${recomputedCpuMs}`);
    }
    computedCpuMs.push(declaredCpuMs);
  }
  if (computedGpuMs.length !== samples || computedCpuMs.length !== samples) {
    valid = false;
  } else {
    const expectedGpuMedian = medianOf(computedGpuMs);
    const expectedGpuP95 = p95Of(computedGpuMs);
    const expectedCpuMedian = medianOf(computedCpuMs);
    const expectedCpuP95 = p95Of(computedCpuMs);
    for (const [field, expected] of [
      ["gpuMedianMs", expectedGpuMedian],
      ["gpuP95Ms", expectedGpuP95],
      ["cpuMedianMs", expectedCpuMedian],
      ["cpuP95Ms", expectedCpuP95],
    ]) {
      if (!isFiniteNumber(run[field]) || run[field] < 0) {
        fail(`${prefix}.${field} must be finite and >= 0`);
        valid = false;
      } else if (!nearlyEqual(run[field], expected, STAT_TOLERANCE_MS)) {
        fail(`${prefix}.${field} ${run[field]} does not match recomputed ${expected}`);
        valid = false;
      }
    }
  }
  const correctness = run.correctness;
  let hashA = null;
  let hashB = null;
  let hashFinal = null;
  let nonClear = null;
  if (!validateExactFields(correctness, CORRECTNESS_FIELDS, `${prefix}.correctness`, fail)) {
    valid = false;
  } else {
    hashA = parseU64DecimalString(correctness.hashA, `${prefix}.correctness.hashA`, fail);
    hashB = parseU64DecimalString(correctness.hashB, `${prefix}.correctness.hashB`, fail);
    hashFinal = parseU64DecimalString(
      correctness.hashFinal,
      `${prefix}.correctness.hashFinal`,
      fail,
    );
    if (hashA === null || hashB === null || hashFinal === null) {
      valid = false;
    } else if (hashA !== hashB || hashA !== hashFinal) {
      fail(`${prefix}.correctness: hashA, hashB, and hashFinal must be identical`);
      valid = false;
    }
    if (
      !isPositiveSafeInteger(correctness.nonClearPixelCount) ||
      correctness.nonClearPixelCount > METAL_SCENE_SIZE_PX * METAL_SCENE_SIZE_PX
    ) {
      fail(`${prefix}.correctness.nonClearPixelCount must be a positive integer within the 512x512 scene`);
      valid = false;
    } else {
      nonClear = correctness.nonClearPixelCount;
    }
    if (correctness.byteIdentical !== true) {
      fail(`${prefix}.correctness.byteIdentical must be true`);
      valid = false;
    }
    if (correctness.repeatIdentical !== true) {
      fail(`${prefix}.correctness.repeatIdentical must be true`);
      valid = false;
    }
    if (correctness.captureByteLength !== METAL_CAPTURE_BYTE_LENGTH) {
      fail(`${prefix}.correctness.captureByteLength must be ${METAL_CAPTURE_BYTE_LENGTH}`);
      valid = false;
    }
  }
  validatePassedCleanup(run.cleanup, `${prefix}.cleanup`, fail);
  if (!valid || hashA === null || nonClear === null) {
    return null;
  }
  return {
    scene: run.scene,
    gpuMs: computedGpuMs,
    cpuMs: computedCpuMs,
    hashA,
    hashB,
    hashFinal,
    nonClear,
  };
}

function validateSceneStatistics(sceneStatistics, runs, runSummaries, protocol, fail) {
  if (!Array.isArray(sceneStatistics) || sceneStatistics.length !== METAL_EXPECTED_SCENES.length) {
    fail(`sceneStatistics must be an array of exactly ${METAL_EXPECTED_SCENES.length} entries`);
    return;
  }
  for (let index = 0; index < METAL_EXPECTED_SCENES.length; index++) {
    const prefix = `sceneStatistics[${index}]`;
    const stats = sceneStatistics[index];
    const scene = METAL_EXPECTED_SCENES[index];
    if (!validateExactFields(stats, SCENE_STAT_FIELDS, prefix, fail)) continue;
    if (stats.scene !== scene) {
      fail(`${prefix}.scene must be ${scene} in scene order`);
    }
    if (stats.runCount !== protocol.runs) {
      fail(`${prefix}.runCount must equal ${protocol.runs}`);
    }
    if (stats.pooledSampleCount !== protocol.samplesPerRun * protocol.runs) {
      fail(`${prefix}.pooledSampleCount must equal ${protocol.samplesPerRun * protocol.runs}`);
    }
    const sceneRuns = runs.filter((run) => isPlainObject(run) && run.scene === scene);
    if (sceneRuns.length !== protocol.runs) {
      fail(`${prefix}: expected ${protocol.runs} run entries for scene ${scene}, found ${sceneRuns.length}`);
      continue;
    }
    const pooledGpu = [];
    const pooledCpu = [];
    let hash = null;
    let nonClear = null;
    let consistent = true;
    for (const [runIndexInReport] of sceneRuns.entries()) {
      const globalIndex =
        runIndexInReport * METAL_EXPECTED_SCENES.length +
        METAL_EXPECTED_SCENES.indexOf(scene);
      const summary = runSummaries.get(globalIndex);
      const run = runs[globalIndex];
      if (!summary || !isPlainObject(run)) {
        consistent = false;
        continue;
      }
      const runHash = parseU64DecimalString(
        run.correctness.hashA,
        `runs[${globalIndex}].correctness.hashA`,
        () => {},
      );
      if (hash === null) hash = runHash;
      else if (hash !== runHash) consistent = false;
      if (nonClear === null) nonClear = run.correctness.nonClearPixelCount;
      else if (nonClear !== run.correctness.nonClearPixelCount) consistent = false;
      pooledGpu.push(...summary.gpuMs);
      pooledCpu.push(...summary.cpuMs);
    }
    if (!consistent) {
      fail(`${prefix}: correctness hashes and non-clear counts must repeat identically across runs`);
    }
    if (pooledGpu.length !== protocol.samplesPerRun * protocol.runs) {
      fail(`${prefix}: pooled GPU sample count mismatch`);
      continue;
    }
    for (const [field, expected] of [
      ["gpuMedianMs", medianOf(pooledGpu)],
      ["gpuP95Ms", p95Of(pooledGpu)],
      ["cpuMedianMs", medianOf(pooledCpu)],
      ["cpuP95Ms", p95Of(pooledCpu)],
    ]) {
      if (!isFiniteNumber(stats[field]) || stats[field] < 0) {
        fail(`${prefix}.${field} must be finite and >= 0`);
      } else if (!nearlyEqual(stats[field], expected, STAT_TOLERANCE_MS)) {
        fail(`${prefix}.${field} ${stats[field]} does not match pooled ${expected}`);
      }
    }
    const declaredHash = parseU64DecimalString(
      stats.correctnessHash,
      `${prefix}.correctnessHash`,
      fail,
    );
    if (hash !== null && declaredHash !== hash) {
      fail(`${prefix}.correctnessHash must match the repeated run hash`);
    }
    if (nonClear !== null && stats.nonClearPixelCount !== nonClear) {
      fail(`${prefix}.nonClearPixelCount must match the repeated run non-clear count`);
    }
    if (stats.repeatIdentical !== true) {
      fail(`${prefix}.repeatIdentical must be true`);
    }
    validateScenePresentLatency(
      stats.presentLatency,
      `${prefix}.presentLatency`,
      fail,
    );
  }
}

function validatePassedReport(report, protocol, fail) {
  validateDeviceIdentity(report.deviceIdentity, "deviceIdentity", fail, {
    requireObservedBuild: true,
    allowNull: false,
  });
  validateEnvironment(report.environment, "environment", fail, true);
  validatePresentLatency(report.presentLatency, "presentLatency", fail);
  validatePassedCleanup(report.cleanup, "cleanup", fail);
  if (!validateExactFields(report.runs, {}, "runs", () => {})) {
    // arrays are handled explicitly below; exact-field helper is object-only
  }
  if (!Array.isArray(report.runs) || report.runs.length !== protocol.runs * METAL_EXPECTED_SCENES.length) {
    fail(
      `runs must be exactly ${protocol.runs * METAL_EXPECTED_SCENES.length} entries (${protocol.runs} runs x ${METAL_EXPECTED_SCENES.length} scenes)`,
    );
    return;
  }
  const runSummaries = new Map();
  for (let index = 0; index < report.runs.length; index++) {
    const summary = validateRun(report.runs[index], index, protocol, fail);
    if (summary) {
      runSummaries.set(index, summary);
    }
  }
  validateSceneStatistics(
    report.sceneStatistics,
    report.runs,
    runSummaries,
    protocol,
    fail,
  );
  if (runSummaries.size !== report.runs.length) {
    fail("one or more run entries could not be validated");
  }
}

function validateSkippedReport(report, fail) {
  if (report.runs.length !== 0) {
    fail("skipped report must carry an empty runs array; never skipped timing as passed");
  }
  if (report.sceneStatistics.length !== 0) {
    fail("skipped report must carry an empty sceneStatistics array");
  }
  const stage = report.stage;
  const reason = report.reason;
  if (!isNonEmptyString(stage) || !isNonEmptyString(reason)) {
    fail("skipped report must carry a concrete non-empty stage and reason");
    return;
  }
  const cleanup = report.cleanup;
  let shape = null;
  if (stage === "metal-device" && reason === METAL_DEVICE_UNAVAILABLE_REASON) {
    shape = { identity: "null", resourcesCreated: false, observedEnvironment: false };
  } else if (stage === "metal-device" && reason === METAL_CONTEXT_UNAVAILABLE_REASON) {
    shape = { identity: "object", resourcesCreated: false, observedEnvironment: true };
  } else if (
    stage === "metal-command-timestamps" &&
    reason === METAL_TIMESTAMPS_UNAVAILABLE_REASON
  ) {
    shape = { identity: "object", resourcesCreated: true, observedEnvironment: true };
  } else {
    fail("skipped report stage/reason must be one of the exact Metal device/context/timestamp SKIP shapes");
    return;
  }
  if (shape.identity === "null") {
    validateDeviceIdentity(report.deviceIdentity, "deviceIdentity", fail, {
      requireObservedBuild: true,
      allowNull: true,
    });
    if (report.deviceIdentity !== null) {
      fail("metal-device unavailable SKIP must carry null deviceIdentity");
    }
  } else {
    validateDeviceIdentity(report.deviceIdentity, "deviceIdentity", fail, {
      requireObservedBuild: true,
      allowNull: false,
    });
  }
  validateEnvironment(
    report.environment,
    "environment",
    fail,
    shape.observedEnvironment,
  );
  if (!validateExactFields(cleanup, SKIP_CLEANUP_FIELDS, "cleanup", fail)) return;
  if (cleanup.complete !== true) {
    fail("skipped cleanup.complete must be true");
  }
  if (cleanup.resourcesCreated !== shape.resourcesCreated) {
    fail(
      `skipped cleanup.resourcesCreated must be ${shape.resourcesCreated} for stage ${stage}`,
    );
  }
  const expectedCleanupReason = shape.resourcesCreated
    ? METAL_SKIP_CREATED_CLEANUP_REASON
    : METAL_SKIP_CLEANUP_REASON;
  if (cleanup.reason !== expectedCleanupReason) {
    fail(`skipped cleanup.reason must be ${expectedCleanupReason}`);
  }
}

function validateFailedReport(report, fail) {
  if (report.runs.length !== 0) {
    fail("failed report must carry an empty runs array");
  }
  if (report.sceneStatistics.length !== 0) {
    fail("failed report must carry an empty sceneStatistics array");
  }
  if (!isNonEmptyString(report.stage) || !isNonEmptyString(report.reason)) {
    fail("failed report must carry a concrete non-empty stage and reason");
  } else if (!KNOWN_FAILED_STAGES.includes(report.stage)) {
    fail(`failed report stage ${report.stage} must be a known fail-closed stage`);
  }
  const identityIsNull = report.deviceIdentity === null;
  if (identityIsNull && report.stage !== "metal-device-identity") {
    fail("failed report may only omit deviceIdentity when device identity itself is malformed");
  }
  validateDeviceIdentity(report.deviceIdentity, "deviceIdentity", fail, {
    requireObservedBuild: false,
    allowNull: true,
  });
  validateEnvironment(report.environment, "environment", fail, false);
  if (!validateExactFields(report.cleanup, FAILED_CLEANUP_FIELDS, "cleanup", fail)) return;
  if (report.cleanup.complete !== false) {
    fail("failed cleanup.complete must be false; complete cleanup was not verified");
  }
  if (report.cleanup.reason !== METAL_FAILED_CLEANUP_REASON) {
    fail(`failed cleanup.reason must be ${METAL_FAILED_CLEANUP_REASON}`);
  }
}

export function validateMetalTimingReport(report) {
  const errors = [];
  const fail = (message) => errors.push(message);
  if (!isPlainObject(report)) {
    return { ok: false, errors: ["report is not an object"] };
  }
  const status = report.status;
  if (!["passed", "skipped", "failed"].includes(status)) {
    fail("status must be passed, skipped, or failed");
  }
  if (report.schemaVersion !== METAL_SCHEMA_VERSION) {
    fail(`schemaVersion must be ${METAL_SCHEMA_VERSION}`);
  }
  if (report.kind !== METAL_REPORT_KIND) {
    fail(`kind must be ${METAL_REPORT_KIND}`);
  }
  if (report.backend !== METAL_BACKEND) {
    fail(`backend must be ${METAL_BACKEND}`);
  }
  if (report.evidenceBoundary !== METAL_EVIDENCE_BOUNDARY) {
    fail(`evidenceBoundary must be ${METAL_EVIDENCE_BOUNDARY}`);
  }
  if (
    JSON.stringify(report.scenes) !==
    JSON.stringify(METAL_EXPECTED_SCENES)
  ) {
    fail(`scenes must be exactly ${JSON.stringify(METAL_EXPECTED_SCENES)} in order`);
  }
  validateClaims(report.claims, "claims", fail);
  if (report.pairedRatio !== null) {
    fail("pairedRatio must be null; this slice makes no paired comparison");
  }
  validatePresentLatency(report.presentLatency, "presentLatency", fail);
  const protocol = validateProtocol(report.protocol, fail);
  if (!Array.isArray(report.runs)) {
    fail("runs must be an array");
  }
  if (!Array.isArray(report.sceneStatistics)) {
    fail("sceneStatistics must be an array");
  }
  if (status === "passed") {
    if (validateExactFields(report, PASSED_TOP_FIELDS, "report", fail)) {
      if (protocol) {
        validatePassedReport(report, protocol, fail);
      }
    }
  } else if (status === "skipped" || status === "failed") {
    if (validateExactFields(report, TERMINAL_TOP_FIELDS, "report", fail)) {
      if (Array.isArray(report.runs) && Array.isArray(report.sceneStatistics) && protocol) {
        if (status === "skipped") {
          validateSkippedReport(report, fail);
        } else {
          validateFailedReport(report, fail);
        }
      }
    }
  }
  const summary = {
    status,
    passed: status === "passed" && errors.length === 0,
    shapeValid: errors.length === 0,
    boundary: report.evidenceBoundary ?? null,
    kind: report.kind ?? null,
    stage: report.stage ?? null,
    reason: report.reason ?? null,
    presentLatencyStatus: report.presentLatency?.status ?? null,
    presentMs: report.presentLatency?.presentMs ?? null,
    cleanup: report.cleanup ?? null,
    environment: report.environment ?? null,
    deviceIdentity: report.deviceIdentity ?? null,
    protocol: protocol ?? null,
  };
  return { ok: errors.length === 0, errors, summary };
}

function canonicalJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map((entry) => canonicalJson(entry)).join(",")}]`;
  }
  if (isPlainObject(value)) {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function sameJson(left, right) {
  return canonicalJson(left) === canonicalJson(right);
}

export function validateMetalTimingPair(firstReport, secondReport) {
  const errors = [];
  const fail = (message) => errors.push(message);
  const first = validateMetalTimingReport(firstReport);
  const second = validateMetalTimingReport(secondReport);
  if (!first.ok) {
    fail(`first report invalid: ${first.errors.join("; ")}`);
  }
  if (!second.ok) {
    fail(`second report invalid: ${second.errors.join("; ")}`);
  }
  const summary = {
    status: first.summary?.status ?? null,
    secondStatus: second.summary?.status ?? null,
    boundary: first.summary?.boundary ?? null,
    deviceIdentityEqual: false,
    environmentEqual: false,
    protocolEqual: false,
    correctnessHashesEqual: false,
    nonClearCountsEqual: false,
    sceneSetEqual: false,
    stageEqual: false,
    reasonEqual: false,
    timingNeedNotMatch: true,
    first: first.summary ?? null,
    second: second.summary ?? null,
  };
  if (!first.ok || !second.ok) {
    return { ok: false, errors, summary };
  }
  const a = firstReport;
  const b = secondReport;
  summary.status = a.status;
  summary.secondStatus = b.status;
  summary.deviceIdentityEqual = sameJson(a.deviceIdentity, b.deviceIdentity);
  summary.environmentEqual = sameJson(a.environment, b.environment);
  summary.protocolEqual = sameJson(a.protocol, b.protocol);
  summary.sceneSetEqual =
    JSON.stringify(a.scenes) === JSON.stringify(b.scenes) &&
    JSON.stringify(a.protocol.sceneOrder) ===
      JSON.stringify(b.protocol.sceneOrder);
  summary.stageEqual = a.stage === b.stage;
  summary.reasonEqual = a.reason === b.reason;
  if (a.status !== b.status) {
    fail(`cross-run status mismatch: ${a.status} vs ${b.status}`);
  }
  if (a.evidenceBoundary !== b.evidenceBoundary) {
    fail("cross-run evidenceBoundary mismatch");
  }
  if (!summary.deviceIdentityEqual) {
    fail("cross-run device identity mismatch");
  }
  if (!summary.environmentEqual) {
    fail("cross-run environment identity mismatch");
  }
  if (!summary.sceneSetEqual) {
    fail("cross-run scene set mismatch");
  }
  if (!summary.protocolEqual) {
    fail("cross-run protocol mismatch");
  }
  if (a.status === "failed") {
    fail(
      `probe failed in both runs at ${a.stage ?? "unknown stage"}: ${a.reason ?? "no reason"}`,
    );
  } else if (a.status === "skipped") {
    if (a.stage !== b.stage || a.reason !== b.reason) {
      fail("cross-run SKIP stage or reason mismatch");
    }
    summary.correctnessHashesEqual = true;
    summary.nonClearCountsEqual = true;
  } else if (a.status === "passed") {
    const hashesA = a.sceneStatistics.map((stats) => [
      stats.scene,
      stats.correctnessHash,
      stats.nonClearPixelCount,
    ]);
    const hashesB = b.sceneStatistics.map((stats) => [
      stats.scene,
      stats.correctnessHash,
      stats.nonClearPixelCount,
    ]);
    summary.correctnessHashesEqual = sameJson(
      hashesA.map(([scene, hash]) => [scene, hash]),
      hashesB.map(([scene, hash]) => [scene, hash]),
    );
    summary.nonClearCountsEqual = sameJson(
      hashesA.map(([scene, , count]) => [scene, count]),
      hashesB.map(([scene, , count]) => [scene, count]),
    );
    if (!summary.correctnessHashesEqual) {
      fail("cross-run scene correctness hashes must be identical");
    }
    if (!summary.nonClearCountsEqual) {
      fail("cross-run scene non-clear pixel counts must be identical");
    }
    for (const report of [a, b]) {
      if (report.cleanup?.complete !== true) {
        fail("passed report cleanup must be complete in both runs");
      }
      for (const stats of report.sceneStatistics) {
        if (stats.repeatIdentical !== true) {
          fail(`scene ${stats.scene} repeatIdentical must be true in both runs`);
        }
      }
    }
  }
  return { ok: errors.length === 0, errors, summary };
}

export function loadMetalTimingReport(path) {
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    return {
      ok: false,
      errors: [`cannot read report ${path}: ${error.message}`],
      summary: null,
    };
  }
  return validateMetalTimingReport(parsed);
}

function main(argv) {
  if (argv.length === 0) {
    console.error(
      "usage: node scripts/gpu-timing/validate-metal-report.mjs <report.json> [--repeat <second-report.json>]",
    );
    process.exit(2);
  }
  let repeatPath = null;
  if (argv[1] === "--repeat" && argv.length === 3) {
    repeatPath = argv[2];
  } else if (argv.length !== 1) {
    console.error("unexpected arguments");
    process.exit(2);
  }
  let firstParsed;
  try {
    firstParsed = JSON.parse(readFileSync(argv[0], "utf8"));
  } catch (error) {
    console.error(`macOS Metal timing report unreadable: ${error.message}`);
    process.exit(1);
  }
  const first = validateMetalTimingReport(firstParsed);
  if (!first.ok) {
    for (const error of first.errors) {
      console.error(`macOS Metal timing report invalid: ${error}`);
    }
    process.exit(1);
  }
  if (repeatPath === null) {
    const summary = first.summary;
    console.log(
      `macOS Metal timing report valid: status=${summary.status} ` +
      `boundary=${summary.boundary} ` +
      `stage=${summary.stage ?? "null"} reason=${summary.reason ?? "null"} ` +
      `device=${summary.deviceIdentity?.name ?? "null"} ` +
      `present=${summary.presentLatencyStatus} presentMs=${summary.presentMs}`,
    );
    if (summary.status === "failed") {
      process.exit(1);
    }
    process.exit(0);
  }
  let secondParsed;
  try {
    secondParsed = JSON.parse(readFileSync(repeatPath, "utf8"));
  } catch (error) {
    console.error(`macOS Metal timing repeat report unreadable: ${error.message}`);
    process.exit(1);
  }
  const pair = validateMetalTimingPair(firstParsed, secondParsed);
  if (!pair.ok) {
    for (const error of pair.errors) {
      console.error(`macOS Metal timing pair invalid: ${error}`);
    }
    process.exit(1);
  }
  console.log(
    `macOS Metal timing repeat valid: status=${pair.summary.status} ` +
    `boundary=${pair.summary.boundary} ` +
    `deviceIdentityEqual=${pair.summary.deviceIdentityEqual} ` +
    `sceneSetEqual=${pair.summary.sceneSetEqual} ` +
    `correctnessHashesEqual=${pair.summary.correctnessHashesEqual} ` +
    `timingNeedNotMatch=${pair.summary.timingNeedNotMatch}`,
  );
  process.exit(0);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2));
}
