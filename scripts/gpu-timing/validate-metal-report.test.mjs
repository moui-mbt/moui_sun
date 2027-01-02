import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { medianOf, p95Of } from "./validate-report.mjs";
import {
  METAL_BACKEND,
  METAL_DEVICE_CLASSIFICATION,
  METAL_EVIDENCE_BOUNDARY,
  METAL_EXPECTED_SCENES,
  METAL_PRESENT_REASON,
  METAL_PRESENT_STATUS,
  METAL_REPORT_KIND,
  METAL_SCHEMA_VERSION,
  validateMetalTimingPair,
  validateMetalTimingReport,
} from "./validate-metal-report.mjs";

const VALIDATOR_SCRIPT = fileURLToPath(
  new URL("./validate-metal-report.mjs", import.meta.url),
);
const BOUNDARY =
  "macos-hosted-runner-metal-gpu-timestamp-present-latency-not-physical-hardware-not-physical-desktop-L3";
const CLASSIFICATION =
  "observed-metal-default-device-identity-not-physical-hardware";
const PRESENT_REASON =
  "no CAMetalLayer drawable/addPresentedHandler presentation path in bounded offscreen slice";
const PRESENT_STATUS = "present-latency-unobserved";
const STATS_DEFINITION =
  "sorted median and nearest-rank p95 (rank = ceil(0.95*n), index = rank-1)";
const CLEANUP = {
  contextReleased: true,
  commandBufferReleased: true,
  textureReleased: true,
  deviceReleased: true,
  drawableCreated: false,
  layerCreated: false,
  windowCreated: false,
  complete: true,
};

function deviceIdentity(overrides = {}) {
  return {
    name: "Apple M2 (hosted-runner observed)",
    registryId: "123456789",
    unifiedMemory: true,
    lowPower: false,
    removable: false,
    headless: false,
    familyMask: 1025,
    supportedFamilies: ["Apple1", "Mac2"],
    featureSetMask: 17,
    supportedFeatureSets: ["macOS_GPUFamily1_v1", "macOS_GPUFamily2_v1"],
    metalSdkMaxAllowedVersion: 150400,
    metalSdkMinRequiredVersion: 130000,
    clangMajorVersion: 17,
    clangMinorVersion: 0,
    osVersion: "15.0.0",
    osBuild: "24A100",
    classification: CLASSIFICATION,
    hardwareGpuProven: false,
    ...overrides,
  };
}

function environment(overrides = {}) {
  return {
    runnerImage: "ImageOS=macos15;ImageVersion=20250101.1",
    xcodeVersion: "Xcode 17.0",
    metalSdkVersion: "15.4",
    uname: "Darwin 24.0.0 arm64",
    ...overrides,
  };
}

function protocol(overrides = {}) {
  return {
    warmup: 1,
    samplesPerRun: 7,
    runs: 2,
    iterations: 1,
    sceneSizePx: 512,
    scaleFactor: 1,
    pixelFormat: "RGBA8Unorm",
    sceneOrder: [...METAL_EXPECTED_SCENES],
    correctnessCapturesBeforeTiming: 2,
    finalCaptureAfterTiming: 1,
    timeoutBudgetMs: 90000,
    gpuTimestampUnit: "host-uptime-seconds",
    cpuClockUnit: "mach-continuous-time-ticks",
    cpuSubmitSpan:
      "command-buffer creation through commit and waitUntilCompleted",
    statisticsDefinition: STATS_DEFINITION,
    ...overrides,
  };
}

function claims(overrides = {}) {
  return {
    hardwareGpu: false,
    physicalDesktopL3: false,
    competitorParity: false,
    superiority: false,
    adrGatePass: false,
    timingGatePass: false,
    ...overrides,
  };
}

function presentLatency(overrides = {}) {
  return {
    status: PRESENT_STATUS,
    reason: PRESENT_REASON,
    presentMs: null,
    layerCreated: false,
    windowCreated: false,
    ...overrides,
  };
}

function scenePresentLatency() {
  return {
    status: PRESENT_STATUS,
    reason: PRESENT_REASON,
    presentMs: null,
    presentMedianMs: null,
    presentP95Ms: null,
  };
}

function sceneHash(sceneIndex) {
  return (16654208175385433931n + BigInt(sceneIndex)).toString();
}

function buildRun(runIndex, sceneIndex, options) {
  const timingShift = options.timingShiftMs ?? 0;
  const cpuShift = options.cpuShiftMs ?? 0;
  const gpuStartSeconds = [];
  const gpuEndSeconds = [];
  const gpuMs = [];
  const cpuSubmitMs = [];
  const cpuStartMachTicks = [];
  const cpuEndMachTicks = [];
  for (let sample = 0; sample < 7; sample++) {
    const start = 100 + runIndex * 20 + sceneIndex * 2 + sample * 0.01;
    const durationMs = 1 + sample * 0.25 + timingShift;
    const end = start + durationMs / 1000;
    gpuStartSeconds.push(start);
    gpuEndSeconds.push(end);
    gpuMs.push((end - start) * 1000);
    const tickDelta = BigInt(Math.round((2 + sample * 0.5 + cpuShift) * 1000000));
    const startTicks = 1000000n + BigInt(runIndex * 100000 + sceneIndex * 1000 + sample * 100);
    cpuStartMachTicks.push(startTicks.toString());
    cpuEndMachTicks.push((startTicks + tickDelta).toString());
    cpuSubmitMs.push(Number(tickDelta) / 1000000);
  }
  const hash =
    options.hashOverrideScene === sceneIndex
      ? (9999999999999999999n + BigInt(sceneIndex)).toString()
      : sceneHash(sceneIndex);
  return {
    runIndex,
    scene: METAL_EXPECTED_SCENES[sceneIndex],
    width: 512,
    height: 512,
    scaleFactor: 1,
    gpuStartSeconds,
    gpuEndSeconds,
    gpuMs,
    cpuSubmitMs,
    cpuStartMachTicks,
    cpuEndMachTicks,
    timebase: {
      numerator: 1,
      denominator: 1,
      gpuTimestampUnit: "host-uptime-seconds",
      cpuClockUnit: "mach-continuous-time-ticks",
    },
    gpuMedianMs: medianOf(gpuMs),
    gpuP95Ms: p95Of(gpuMs),
    cpuMedianMs: medianOf(cpuSubmitMs),
    cpuP95Ms: p95Of(cpuSubmitMs),
    sampleCount: 7,
    correctness: {
      hashA: hash,
      hashB: hash,
      hashFinal: hash,
      nonClearPixelCount: 10000 + sceneIndex * 100,
      byteIdentical: true,
      repeatIdentical: true,
      captureByteLength: 1048576,
    },
    cleanup: { ...CLEANUP },
  };
}

function buildSceneStats(sceneIndex, runs, options) {
  const sceneRuns = runs.filter((run) => run.scene === METAL_EXPECTED_SCENES[sceneIndex]);
  const pooledGpu = sceneRuns.flatMap((run) => run.gpuMs);
  const pooledCpu = sceneRuns.flatMap((run) => run.cpuSubmitMs);
  const hash =
    options.hashOverrideScene === sceneIndex
      ? (9999999999999999999n + BigInt(sceneIndex)).toString()
      : sceneHash(sceneIndex);
  return {
    scene: METAL_EXPECTED_SCENES[sceneIndex],
    runCount: 2,
    pooledSampleCount: 14,
    gpuMedianMs: medianOf(pooledGpu),
    gpuP95Ms: p95Of(pooledGpu),
    cpuMedianMs: medianOf(pooledCpu),
    cpuP95Ms: p95Of(pooledCpu),
    correctnessHash: hash,
    nonClearPixelCount: 10000 + sceneIndex * 100,
    repeatIdentical: true,
    presentLatency: scenePresentLatency(),
  };
}

function passedReport(options = {}) {
  const runs = [];
  for (let runIndex = 1; runIndex <= 2; runIndex++) {
    for (let sceneIndex = 0; sceneIndex < METAL_EXPECTED_SCENES.length; sceneIndex++) {
      runs.push(buildRun(runIndex, sceneIndex, options));
    }
  }
  const sceneStatistics = METAL_EXPECTED_SCENES.map((_, sceneIndex) =>
    buildSceneStats(sceneIndex, runs, options),
  );
  return {
    schemaVersion: 1,
    kind: METAL_REPORT_KIND,
    status: "passed",
    backend: "metal",
    evidenceBoundary: BOUNDARY,
    deviceIdentity: deviceIdentity(options.identityOverrides),
    environment: environment(options.environmentOverrides),
    protocol: protocol(options.protocolOverrides),
    claims: claims(),
    pairedRatio: null,
    presentLatency: presentLatency(),
    scenes: [...METAL_EXPECTED_SCENES],
    runs,
    sceneStatistics,
    cleanup: { ...CLEANUP },
  };
}

function skippedReport(stage, reason, options = {}) {
  const identity = options.identity ?? null;
  return {
    schemaVersion: 1,
    kind: METAL_REPORT_KIND,
    status: "skipped",
    backend: "metal",
    evidenceBoundary: BOUNDARY,
    stage,
    reason,
    deviceIdentity: identity,
    environment: options.environment ?? environment(),
    protocol: protocol(),
    claims: claims(),
    pairedRatio: null,
    presentLatency: presentLatency(),
    scenes: [...METAL_EXPECTED_SCENES],
    runs: [],
    sceneStatistics: [],
    cleanup: options.cleanup ?? {
      complete: true,
      resourcesCreated: false,
      reason: "no GPU timing resources or drawable/layer/window were created before the skip",
    },
  };
}

function failedReport(stage, reason, options = {}) {
  return {
    schemaVersion: 1,
    kind: METAL_REPORT_KIND,
    status: "failed",
    backend: "metal",
    evidenceBoundary: BOUNDARY,
    stage,
    reason,
    deviceIdentity: options.identity === undefined ? deviceIdentity() : options.identity,
    environment: environment(),
    protocol: protocol(),
    claims: claims(),
    pairedRatio: null,
    presentLatency: presentLatency(),
    scenes: [...METAL_EXPECTED_SCENES],
    runs: [],
    sceneStatistics: [],
    cleanup: {
      complete: false,
      reason: "probe failed; complete resource cleanup was not verified",
    },
  };
}

function invalidErrors(report) {
  const result = validateMetalTimingReport(report);
  assert.equal(result.ok, false);
  return result.errors.join("\n");
}

test("validator constants keep the exact Metal boundary and unobserved present latency", () => {
  assert.equal(METAL_SCHEMA_VERSION, 1);
  assert.equal(METAL_REPORT_KIND, "moui-sun-macos-metal-timing");
  assert.equal(METAL_BACKEND, "metal");
  assert.equal(METAL_EVIDENCE_BOUNDARY, BOUNDARY);
  assert.equal(METAL_DEVICE_CLASSIFICATION, CLASSIFICATION);
  assert.deepEqual([...METAL_EXPECTED_SCENES], [
    "rect", "rounded", "gradient", "shadow", "clip", "transform",
  ]);
  assert.equal(METAL_PRESENT_STATUS, "present-latency-unobserved");
  assert.equal(METAL_PRESENT_REASON, PRESENT_REASON);
});

test("valid passed report carries real timestamps, separate CPU clocks, and hashes", () => {
  const result = validateMetalTimingReport(passedReport());
  assert.deepEqual(result.errors, []);
  assert.equal(result.ok, true);
  assert.equal(result.summary.status, "passed");
  assert.equal(result.summary.passed, true);
  assert.equal(result.summary.boundary, BOUNDARY);
  assert.equal(result.summary.presentLatencyStatus, "present-latency-unobserved");
  assert.equal(result.summary.presentMs, null);
  assert.equal(result.summary.deviceIdentity.name, "Apple M2 (hosted-runner observed)");
  assert.equal(result.summary.cleanup.complete, true);
});

test("missing, negative, backwards, non-finite GPU timestamps and mixed metrics fail", () => {
  let report = passedReport();
  delete report.runs[0].gpuEndSeconds;
  assert.match(invalidErrors(report), /gpuEndSeconds is missing/);

  report = passedReport();
  report.runs[0].gpuStartSeconds[0] = -1;
  assert.match(invalidErrors(report), /GPU start timestamp must be > 0/);

  report = passedReport();
  report.runs[0].gpuEndSeconds[0] = report.runs[0].gpuStartSeconds[0];
  assert.match(invalidErrors(report), /GPU end timestamp must be greater/);

  report = passedReport();
  report.runs[0].gpuEndSeconds[0] = Number.POSITIVE_INFINITY;
  assert.match(invalidErrors(report), /GPU start\/end timestamps must be finite/);

  report = passedReport();
  report.runs[0].gpuMs[0] = Number.NaN;
  assert.match(invalidErrors(report), /gpuMs must be finite and > 0/);

  report = passedReport();
  report.runs[0].gpuMs[0] = report.runs[0].cpuSubmitMs[0];
  assert.match(invalidErrors(report), /gpuMs .* does not match raw timestamp delta/);

  report = passedReport();
  report.runs[0].cpuSubmitMs[0] = report.runs[0].gpuMs[0];
  assert.match(invalidErrors(report), /cpuSubmitMs .* does not match Mach ticks\/timebase/);

  report = passedReport();
  report.runs[0].cpuStartMachTicks[0] = "not-a-u64";
  report.runs[0].cpuEndMachTicks[0] = "not-a-u64";
  assert.match(invalidErrors(report), /cpuStartMachTicks .* canonical decimal U64/);
});

test("GPU and CPU timing must be finite and not backwards within a run", () => {
  const report = passedReport();
  report.runs[1].gpuStartSeconds[3] = report.runs[1].gpuStartSeconds[2] - 1;
  assert.match(invalidErrors(report), /GPU start timestamps must not go backwards/);

  const cpuReport = passedReport();
  cpuReport.runs[1].cpuStartMachTicks[3] = (
    BigInt(cpuReport.runs[1].cpuStartMachTicks[2]) - 1n
  ).toString();
  assert.match(invalidErrors(cpuReport), /CPU submit start ticks must not go backwards/);
});

test("missing or mismatched correctness readback facts fail closed", () => {
  let report = passedReport();
  delete report.runs[0].correctness;
  assert.match(invalidErrors(report), /correctness is missing/);

  report = passedReport();
  delete report.runs[0].correctness.hashA;
  assert.match(invalidErrors(report), /correctness\.hashA is missing/);

  report = passedReport();
  report.runs[0].correctness.hashB = "16654208175385433999";
  assert.match(invalidErrors(report), /hashA, hashB, and hashFinal must be identical/);

  report = passedReport();
  report.runs[0].correctness.nonClearPixelCount = 0;
  assert.match(invalidErrors(report), /nonClearPixelCount must be a positive integer/);

  report = passedReport();
  report.runs[0].correctness.byteIdentical = false;
  assert.match(invalidErrors(report), /byteIdentical must be true/);

  report = passedReport();
  report.runs[0].correctness.captureByteLength = 1048575;
  assert.match(invalidErrors(report), /captureByteLength must be 1048576/);
});

test("wrong scene set or scene order fails closed", () => {
  let report = passedReport();
  report.scenes = ["rect", "rounded", "gradient", "shadow", "clip"];
  assert.match(invalidErrors(report), /scenes must be exactly/);

  report = passedReport();
  report.protocol.sceneOrder = [
    "rect", "rounded", "gradient", "shadow", "transform", "clip",
  ];
  assert.match(invalidErrors(report), /protocol\.sceneOrder must be exactly/);

  report = passedReport();
  report.runs[0].scene = "rounded";
  assert.match(invalidErrors(report), /runs\[0\]\.scene must be rect/);

  report = passedReport();
  report.sceneStatistics[2].scene = "clip";
  assert.match(invalidErrors(report), /sceneStatistics\[2\]\.scene must be gradient/);
});

test("wrong boundary, claimed evidence, and unobserved presentMs fail closed", () => {
  let report = passedReport();
  report.evidenceBoundary = "metal-not-hardware";
  assert.match(invalidErrors(report), /evidenceBoundary must be/);

  for (const claim of [
    "hardwareGpu",
    "physicalDesktopL3",
    "competitorParity",
    "superiority",
    "adrGatePass",
    "timingGatePass",
  ]) {
    report = passedReport();
    report.claims[claim] = true;
    assert.match(invalidErrors(report), new RegExp(`claims\\.${claim} must be false`));
  }

  report = passedReport();
  report.presentLatency.presentMs = 4.2;
  assert.match(invalidErrors(report), /presentMs must be null when present latency is unobserved/);

  report = passedReport();
  report.presentLatency.layerCreated = true;
  assert.match(invalidErrors(report), /layerCreated must be false/);

  report = passedReport();
  report.sceneStatistics[0].presentLatency.presentMs = 4.2;
  assert.match(invalidErrors(report), /presentMs must be null/);

  report = passedReport();
  report.pairedRatio = { ratio: 1.0 };
  assert.match(invalidErrors(report), /pairedRatio must be null/);
});

test("missing, malformed, or overclaimed Metal device identity fails closed", () => {
  let report = passedReport();
  report.deviceIdentity = null;
  assert.match(invalidErrors(report), /deviceIdentity is required/);

  report = passedReport();
  delete report.deviceIdentity.name;
  assert.match(invalidErrors(report), /deviceIdentity\.name is missing/);

  report = passedReport();
  report.deviceIdentity.registryId = "not-a-registry-id";
  assert.match(invalidErrors(report), /registryId must be a canonical decimal U64/);

  report = passedReport();
  report.deviceIdentity.familyMask = 1026;
  report.deviceIdentity.supportedFamilies = ["Apple1", "Mac2"];
  assert.match(invalidErrors(report), /supportedFamilies must match familyMask exactly/);

  report = passedReport();
  report.deviceIdentity.featureSetMask = 16;
  report.deviceIdentity.supportedFeatureSets = ["macOS_GPUFamily1_v1"];
  assert.match(invalidErrors(report), /supportedFeatureSets must match featureSetMask exactly/);

  report = passedReport();
  report.deviceIdentity.osBuild = "unobserved";
  assert.match(invalidErrors(report), /osBuild must be observed/);

  report = passedReport();
  report.deviceIdentity.classification = "hardware-gpu";
  assert.match(invalidErrors(report), /classification must be/);

  report = passedReport();
  report.deviceIdentity.hardwareGpuProven = true;
  assert.match(invalidErrors(report), /hardwareGpuProven must be false/);

  report = passedReport();
  report.environment.xcodeVersion = "unobserved";
  assert.match(invalidErrors(report), /environment\.xcodeVersion must be observed/);

  report = passedReport();
  report.environment.uname = "";
  assert.match(invalidErrors(report), /environment\.uname must be a non-empty string/);
});

test("malformed statistics, protocol counts, sample ordering, and cross-run drift fail", () => {
  let report = passedReport();
  report.runs[0].gpuMedianMs += 0.1;
  assert.match(invalidErrors(report), /gpuMedianMs .* does not match recomputed/);

  report = passedReport();
  report.sceneStatistics[0].gpuP95Ms += 0.1;
  assert.match(invalidErrors(report), /gpuP95Ms .* does not match pooled/);

  report = passedReport();
  report.protocol.samplesPerRun = 6;
  assert.match(invalidErrors(report), /samplesPerRun must be a bounded integer in 7\.\.14/);

  report = passedReport();
  report.protocol.runs = 1;
  assert.match(invalidErrors(report), /protocol\.runs must be a bounded integer in 2\.\.4/);

  report = passedReport();
  report.runs[0].sampleCount = 6;
  assert.match(invalidErrors(report), /sampleCount must equal protocol\.samplesPerRun 7/);

  report = passedReport();
  report.runs[0].timebase.denominator = 0;
  assert.match(invalidErrors(report), /timebase\.denominator must be a positive integer/);

  report = passedReport();
  report.runs.reverse();
  assert.match(invalidErrors(report), /runs\[0\]\.runIndex must be 1 for run order/);

  report = passedReport();
  report.sceneStatistics[1].correctnessHash = "16654208175385433999";
  assert.match(invalidErrors(report), /correctnessHash must match the repeated run hash/);

  report = passedReport();
  report.runs[6].correctness.nonClearPixelCount = 20000;
  assert.match(invalidErrors(report), /correctness hashes and non-clear counts must repeat identically across runs/);

  report = passedReport();
  report.sceneStatistics[0].cleanup = undefined;
  assert.match(invalidErrors(report), /sceneStatistics\[0\] has unexpected field cleanup/);
});

test("honest explicit SKIP and failed shapes are accepted only with concrete stage/reason", () => {
  const deviceSkip = validateMetalTimingReport(
    skippedReport("metal-device", "Metal default device unavailable on this host", {
      identity: null,
      environment: environment({
        runnerImage: "unobserved",
        xcodeVersion: "unobserved",
        metalSdkVersion: "unobserved",
        uname: "unobserved",
      }),
    }),
  );
  assert.equal(deviceSkip.ok, true);
  assert.equal(deviceSkip.summary.status, "skipped");
  assert.equal(deviceSkip.summary.passed, false);
  assert.equal(deviceSkip.summary.stage, "metal-device");
  assert.equal(deviceSkip.summary.reason, "Metal default device unavailable on this host");

  const contextSkip = validateMetalTimingReport(
    skippedReport("metal-device", "Metal offscreen context unavailable on this host", {
      identity: deviceIdentity(),
    }),
  );
  assert.equal(contextSkip.ok, true);
  assert.equal(contextSkip.summary.passed, false);

  const timestampSkip = validateMetalTimingReport(
    skippedReport(
      "metal-command-timestamps",
      "Metal command-buffer gpuStartTime/gpuEndTime unavailable or invalid",
      {
        identity: deviceIdentity(),
        cleanup: {
          complete: true,
          resourcesCreated: true,
          reason: "Metal timing resources created before the skip were released before reporting",
        },
      },
    ),
  );
  assert.equal(timestampSkip.ok, true);
  assert.equal(timestampSkip.summary.passed, false);

  const failed = validateMetalTimingReport(
    failedReport("timed-draw", "Metal timed draw failed"),
  );
  assert.equal(failed.ok, true);
  assert.equal(failed.summary.status, "failed");
  assert.equal(failed.summary.passed, false);

  assert.match(
    invalidErrors(skippedReport("metal-device", "")),
    /skipped report must carry a concrete non-empty stage and reason/,
  );
  assert.match(
    invalidErrors(skippedReport("unknown-stage", "Metal unavailable")),
    /must be one of the exact Metal device\/context\/timestamp SKIP shapes/,
  );
  assert.match(
    invalidErrors(failedReport("mystery-stage", "probe exploded")),
    /failed report stage mystery-stage must be a known fail-closed stage/,
  );
});

test("skipped-as-passed and claimed skips fail closed", () => {
  let report = passedReport();
  report.status = "skipped";
  report.stage = "metal-command-timestamps";
  report.reason = "Metal command-buffer gpuStartTime/gpuEndTime unavailable or invalid";
  report.cleanup = {
    complete: true,
    resourcesCreated: true,
    reason: "Metal timing resources created before the skip were released before reporting",
  };
  assert.match(invalidErrors(report), /skipped report must carry an empty runs array/);

  report = skippedReport("metal-command-timestamps", "Metal command-buffer gpuStartTime/gpuEndTime unavailable or invalid", {
    identity: deviceIdentity(),
    cleanup: {
      complete: true,
      resourcesCreated: true,
      reason: "Metal timing resources created before the skip were released before reporting",
    },
  });
  report.status = "passed";
  assert.match(invalidErrors(report), /report has unexpected field stage/);

  report = skippedReport("metal-device", "Metal default device unavailable on this host", {
    identity: deviceIdentity(),
  });
  assert.match(invalidErrors(report), /metal-device unavailable SKIP must carry null deviceIdentity/);

  report = skippedReport("metal-device", "Metal default device unavailable on this host", {
    identity: null,
    cleanup: {
      complete: true,
      resourcesCreated: true,
      reason: "Metal timing resources created before the skip were released before reporting",
    },
  });
  assert.match(invalidErrors(report), /cleanup\.resourcesCreated must be false for stage metal-device/);
});

test("failed report cleanup must be incomplete and failed reports never pass", () => {
  let report = failedReport("internal", "unexpected harness error");
  report.cleanup.complete = true;
  assert.match(invalidErrors(report), /failed cleanup\.complete must be false/);

  report = failedReport("internal", "unexpected harness error");
  report.runs = passedReport().runs;
  assert.match(invalidErrors(report), /failed report must carry an empty runs array/);

  report = failedReport("internal", "unexpected harness error");
  report.deviceIdentity = null;
  assert.match(invalidErrors(report), /failed report may only omit deviceIdentity when device identity itself is malformed/);
});

test("pair validation accepts different timing values with identical correctness facts", () => {
  const first = passedReport();
  const second = passedReport({ timingShiftMs: 0.75, cpuShiftMs: 0.5 });
  const result = validateMetalTimingPair(first, second);
  assert.deepEqual(result.errors, []);
  assert.equal(result.ok, true);
  assert.equal(result.summary.status, "passed");
  assert.equal(result.summary.deviceIdentityEqual, true);
  assert.equal(result.summary.sceneSetEqual, true);
  assert.equal(result.summary.correctnessHashesEqual, true);
  assert.equal(result.summary.nonClearCountsEqual, true);
  assert.equal(result.summary.timingNeedNotMatch, true);
});

test("pair validation rejects status, boundary, scene set, device, environment, or hash drift", () => {
  const first = passedReport();

  const skipped = skippedReport(
    "metal-command-timestamps",
    "Metal command-buffer gpuStartTime/gpuEndTime unavailable or invalid",
    {
      identity: deviceIdentity(),
      cleanup: {
        complete: true,
        resourcesCreated: true,
        reason: "Metal timing resources created before the skip were released before reporting",
      },
    },
  );
  let pair = validateMetalTimingPair(first, skipped);
  assert.equal(pair.ok, false);
  assert.match(pair.errors.join("\n"), /cross-run status mismatch/);

  const badBoundary = passedReport();
  badBoundary.evidenceBoundary = "other-boundary";
  pair = validateMetalTimingPair(first, badBoundary);
  assert.equal(pair.ok, false);
  assert.match(pair.errors.join("\n"), /evidenceBoundary must be/);

  const otherDevice = passedReport({
    identityOverrides: { registryId: "123456790" },
  });
  pair = validateMetalTimingPair(first, otherDevice);
  assert.equal(pair.ok, false);
  assert.equal(pair.summary.deviceIdentityEqual, false);
  assert.match(pair.errors.join("\n"), /cross-run device identity mismatch/);

  const otherEnvironment = passedReport({
    environmentOverrides: { uname: "Darwin 24.1.0 arm64" },
  });
  pair = validateMetalTimingPair(first, otherEnvironment);
  assert.equal(pair.ok, false);
  assert.match(pair.errors.join("\n"), /cross-run environment identity mismatch/);

  const wrongScenes = passedReport();
  wrongScenes.scenes = ["rect", "rounded", "gradient", "shadow", "transform", "clip"];
  wrongScenes.protocol.sceneOrder = [...wrongScenes.scenes];
  pair = validateMetalTimingPair(first, wrongScenes);
  assert.equal(pair.ok, false);
  assert.equal(pair.summary.sceneSetEqual, false);
  assert.match(pair.errors.join("\n"), /scenes must be exactly/);

  const otherHash = passedReport({ hashOverrideScene: 1 });
  pair = validateMetalTimingPair(first, otherHash);
  assert.equal(pair.ok, false);
  assert.equal(pair.summary.correctnessHashesEqual, false);
  assert.match(pair.errors.join("\n"), /cross-run scene correctness hashes must be identical/);
});

test("pair validation accepts an honest matching SKIP and rejects failed or mismatched SKIPs", () => {
  const identitySkipA = skippedReport(
    "metal-command-timestamps",
    "Metal command-buffer gpuStartTime/gpuEndTime unavailable or invalid",
    {
      identity: deviceIdentity(),
      cleanup: {
        complete: true,
        resourcesCreated: true,
        reason: "Metal timing resources created before the skip were released before reporting",
      },
    },
  );
  const identitySkipB = structuredClone(identitySkipA);
  let pair = validateMetalTimingPair(identitySkipA, identitySkipB);
  assert.deepEqual(pair.errors, []);
  assert.equal(pair.ok, true);
  assert.equal(pair.summary.status, "skipped");
  assert.equal(pair.summary.stageEqual, true);
  assert.equal(pair.summary.reasonEqual, true);

  const contextSkip = skippedReport(
    "metal-device",
    "Metal offscreen context unavailable on this host",
    { identity: deviceIdentity() },
  );
  pair = validateMetalTimingPair(identitySkipA, contextSkip);
  assert.equal(pair.ok, false);
  assert.match(pair.errors.join("\n"), /cross-run SKIP stage or reason mismatch/);

  const failedA = failedReport("timed-draw", "Metal timed draw failed");
  pair = validateMetalTimingPair(failedA, structuredClone(failedA));
  assert.equal(pair.ok, false);
  assert.match(pair.errors.join("\n"), /probe failed in both runs/);
});

test("validator CLI accepts a paired pass and exits nonzero on skipped-as-passed or failure", () => {
  const dir = mkdtempSync(join(tmpdir(), "moui-metal-validator-"));
  const firstPath = join(dir, "first.json");
  const secondPath = join(dir, "second.json");
  const failedPath = join(dir, "failed.json");
  const invalidPath = join(dir, "invalid.json");
  try {
    writeFileSync(firstPath, `${JSON.stringify(passedReport(), null, 2)}\n`);
    writeFileSync(
      secondPath,
      `${JSON.stringify(passedReport({ timingShiftMs: 0.75, cpuShiftMs: 0.5 }), null, 2)}\n`,
    );
    writeFileSync(
      failedPath,
      `${JSON.stringify(failedReport("timed-draw", "Metal timed draw failed"), null, 2)}\n`,
    );
    const invalid = passedReport();
    invalid.claims.hardwareGpu = true;
    writeFileSync(invalidPath, `${JSON.stringify(invalid, null, 2)}\n`);

    let run = spawnSync(
      process.execPath,
      [VALIDATOR_SCRIPT, firstPath, "--repeat", secondPath],
      { encoding: "utf8" },
    );
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /macOS Metal timing repeat valid: status=passed/);
    assert.match(run.stdout, /timingNeedNotMatch=true/);

    run = spawnSync(process.execPath, [VALIDATOR_SCRIPT, failedPath], {
      encoding: "utf8",
    });
    assert.equal(run.status, 1);
    assert.match(run.stdout, /macOS Metal timing report valid: status=failed/);

    run = spawnSync(process.execPath, [VALIDATOR_SCRIPT, invalidPath], {
      encoding: "utf8",
    });
    assert.equal(run.status, 1);
    assert.match(run.stderr, /claims\.hardwareGpu must be false/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
