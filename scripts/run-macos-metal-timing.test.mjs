import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyInvocation,
  decideOverallOutcome,
  formatRunnerImage,
  parseProbeMarkers,
  sha256,
} from "./run-macos-metal-timing.mjs";
import {
  METAL_BACKEND,
  METAL_EVIDENCE_BOUNDARY,
  METAL_EXPECTED_SCENES,
  METAL_PRESENT_REASON,
  METAL_PRESENT_STATUS,
  METAL_REPORT_KIND,
  METAL_SCHEMA_VERSION,
  validateMetalTimingPair,
  validateMetalTimingReport,
} from "./gpu-timing/validate-metal-report.mjs";

const PASS_MARKER =
  "MoUI Metal timing passed: scenes=6 runs=2 samples_per_run=7 present=unobserved";
const DEVICE_SKIP_REASON = "Metal default device unavailable on this host";
const SKIP_CLEANUP_REASON =
  "no GPU timing resources or drawable/layer/window were created before the skip";

function deviceSkipReport() {
  return {
    schemaVersion: METAL_SCHEMA_VERSION,
    kind: METAL_REPORT_KIND,
    status: "skipped",
    backend: METAL_BACKEND,
    evidenceBoundary: METAL_EVIDENCE_BOUNDARY,
    stage: "metal-device",
    reason: DEVICE_SKIP_REASON,
    deviceIdentity: null,
    environment: {
      runnerImage: "unobserved",
      xcodeVersion: "unobserved",
      metalSdkVersion: "unobserved",
      uname: "unobserved",
    },
    protocol: {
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
      cpuSubmitSpan: "command-buffer creation through commit and waitUntilCompleted",
      statisticsDefinition:
        "sorted median and nearest-rank p95 (rank = ceil(0.95*n), index = rank-1)",
    },
    claims: {
      hardwareGpu: false,
      physicalDesktopL3: false,
      competitorParity: false,
      superiority: false,
      adrGatePass: false,
      timingGatePass: false,
    },
    pairedRatio: null,
    presentLatency: {
      status: METAL_PRESENT_STATUS,
      reason: METAL_PRESENT_REASON,
      presentMs: null,
      layerCreated: false,
      windowCreated: false,
    },
    scenes: [...METAL_EXPECTED_SCENES],
    runs: [],
    sceneStatistics: [],
    cleanup: {
      complete: true,
      resourcesCreated: false,
      reason: SKIP_CLEANUP_REASON,
    },
  };
}

function acceptedInvocation(status) {
  return { accepted: true, status, failureReason: null };
}

test("runner image identity prefers hosted runner facts and never fabricates them", () => {
  assert.equal(
    formatRunnerImage(
      { ImageOS: "macos15", ImageVersion: "20250101.1" },
      "local-macos-15.0-build-24A100",
    ),
    "ImageOS=macos15;ImageVersion=20250101.1",
  );
  assert.equal(
    formatRunnerImage({ RUNNER_IMAGE: "macos-15-arm64" }, null),
    "macos-15-arm64",
  );
  assert.equal(
    formatRunnerImage({}, "local-macos-15.0-build-24A100"),
    "local-macos-15.0-build-24A100",
  );
  assert.equal(formatRunnerImage({}, null), "unobserved");
});

test("probe markers parse exact SKIP, FAIL, and passed facts", () => {
  assert.deepEqual(parseProbeMarkers(PASS_MARKER), {
    passed: true,
    skip: null,
    fail: null,
  });
  assert.deepEqual(
    parseProbeMarkers(`SKIP: metal-device: ${DEVICE_SKIP_REASON}`),
    {
      passed: false,
      skip: { stage: "metal-device", reason: DEVICE_SKIP_REASON },
      fail: null,
    },
  );
  assert.deepEqual(
    parseProbeMarkers("FAIL: timed-draw: Metal timed draw failed for scene rect"),
    {
      passed: false,
      skip: null,
      fail: {
        stage: "timed-draw",
        reason: "Metal timed draw failed for scene rect",
      },
    },
  );
});

test("passed invocation is accepted only with marker and validator approval", () => {
  const outcome = classifyInvocation({
    exitCode: 0,
    output: PASS_MARKER,
    report: { status: "passed" },
    validation: { ok: true, errors: [] },
  });
  assert.equal(outcome.accepted, true);
  assert.equal(outcome.status, "passed");
  assert.equal(outcome.failureReason, null);

  const noMarker = classifyInvocation({
    exitCode: 0,
    output: "",
    report: { status: "passed" },
    validation: { ok: true, errors: [] },
  });
  assert.equal(noMarker.accepted, false);
  assert.equal(noMarker.status, "failed");
  assert.match(noMarker.failureReason, /lacks the expected MoUI Metal timing passed marker/);
});

test("honest SKIP requires validator approval and exact marker stage/reason", () => {
  const report = deviceSkipReport();
  const validation = validateMetalTimingReport(report);
  assert.equal(validation.ok, true);
  const outcome = classifyInvocation({
    exitCode: 0,
    output: `SKIP: metal-device: ${DEVICE_SKIP_REASON}`,
    report,
    validation,
  });
  assert.equal(outcome.accepted, true);
  assert.equal(outcome.status, "skipped");
  assert.equal(outcome.failureReason, null);

  const mismatch = classifyInvocation({
    exitCode: 0,
    output: "SKIP: metal-device: some other reason",
    report,
    validation,
  });
  assert.equal(mismatch.accepted, false);
  assert.match(mismatch.failureReason, /SKIP marker .* does not match report stage\/reason/);

  const missingMarker = classifyInvocation({
    exitCode: 0,
    output: "",
    report,
    validation,
  });
  assert.equal(missingMarker.accepted, false);
  assert.match(missingMarker.failureReason, /lacks an explicit SKIP marker/);

  const invalidReport = classifyInvocation({
    exitCode: 0,
    output: `SKIP: metal-device: ${DEVICE_SKIP_REASON}`,
    report,
    validation: { ok: false, errors: ["bad shape"] },
  });
  assert.equal(invalidReport.accepted, false);
  assert.match(invalidReport.failureReason, /report validator rejected/);
  assert.equal(invalidReport.validation.ok, false);
});

test("crashes, timeouts, nonzero exits, failed reports, and missing reports fail", () => {
  const base = {
    exitCode: 0,
    output: PASS_MARKER,
    report: { status: "passed" },
    validation: { ok: true, errors: [] },
  };
  for (const [patch, pattern] of [
    [{ exitCode: 1 }, /exited with status 1/],
    [{ timedOut: true }, /outer timeout/],
    [{ signal: "SIGSEGV" }, /terminated by signal SIGSEGV/],
    [{ spawnError: "ENOENT" }, /spawn failed: ENOENT/],
    [{ report: { status: "failed", stage: "internal", reason: "boom" } }, /probe reported failed/],
    [{ report: null }, /produced no readable report/],
    [{ output: "FAIL: internal: boom" }, /probe printed internal: boom/],
  ]) {
    const outcome = classifyInvocation({ ...base, ...patch });
    assert.equal(outcome.accepted, false);
    assert.equal(outcome.status, "failed");
    assert.match(outcome.failureReason, pattern);
  }
});

test("overall outcome accepts paired passes and matching honest SKIPs, not mismatches", () => {
  const passed = decideOverallOutcome(
    acceptedInvocation("passed"),
    acceptedInvocation("passed"),
    { ok: true, errors: [], summary: { deviceIdentityEqual: true, sceneSetEqual: true } },
  );
  assert.equal(passed.status, "passed");

  const skippedOutcome = decideOverallOutcome(
    acceptedInvocation("skipped"),
    acceptedInvocation("skipped"),
    {
      ok: true,
      errors: [],
      summary: { first: { stage: "metal-device", reason: DEVICE_SKIP_REASON } },
    },
  );
  assert.equal(skippedOutcome.status, "skipped");
  assert.equal(skippedOutcome.skipStage, "metal-device");
  assert.equal(skippedOutcome.skipReason, DEVICE_SKIP_REASON);

  const mixed = decideOverallOutcome(
    acceptedInvocation("passed"),
    acceptedInvocation("skipped"),
    { ok: false, errors: ["cross-run status mismatch"] },
  );
  assert.equal(mixed.status, "failed");
  assert.match(mixed.failureReason, /cross-run status mismatch/);

  const badPair = decideOverallOutcome(
    acceptedInvocation("passed"),
    acceptedInvocation("passed"),
    { ok: false, errors: ["cross-run scene correctness hashes must be identical"] },
  );
  assert.equal(badPair.status, "failed");
  assert.match(badPair.failureReason, /cross-run pair validation failed/);

  const rejected = decideOverallOutcome(
    { accepted: false, status: "failed", failureReason: "validator rejected" },
    acceptedInvocation("passed"),
    { ok: true, errors: [] },
  );
  assert.equal(rejected.status, "failed");
  assert.equal(rejected.failureReason, "validator rejected");
});

test("two honest device-unavailable SKIPs validate as a pair and remain a SKIP", () => {
  const first = deviceSkipReport();
  const second = deviceSkipReport();
  const firstValidation = validateMetalTimingReport(first);
  const secondValidation = validateMetalTimingReport(second);
  const pair = validateMetalTimingPair(first, second);
  assert.equal(firstValidation.ok, true);
  assert.equal(secondValidation.ok, true);
  assert.equal(pair.ok, true);
  assert.equal(pair.summary.status, "skipped");
  assert.equal(pair.summary.stageEqual, true);
  assert.equal(pair.summary.reasonEqual, true);
  const outcome = decideOverallOutcome(
    classifyInvocation({
      exitCode: 0,
      output: `SKIP: metal-device: ${DEVICE_SKIP_REASON}`,
      report: first,
      validation: firstValidation,
    }),
    classifyInvocation({
      exitCode: 0,
      output: `SKIP: metal-device: ${DEVICE_SKIP_REASON}`,
      report: second,
      validation: secondValidation,
    }),
    pair,
  );
  assert.equal(outcome.status, "skipped");
  assert.equal(outcome.skipStage, "metal-device");
  assert.equal(outcome.skipReason, DEVICE_SKIP_REASON);
});

test("sha256 helper records raw report digest facts", () => {
  assert.equal(
    sha256("abc"),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
});
