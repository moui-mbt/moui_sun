#!/usr/bin/env node

import assert from "node:assert/strict";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  buildBoundedSoakReport,
  formatBoundedSoakRunLog,
  parseGpuOffscreenWorkloadDisclosure,
} from "./bounded.mjs";
import {
  validateGpuCorrectnessCheck,
} from "./gpu-correctness.mjs";
import { parseWorkloadProtocol } from "./protocol.mjs";
import {
  boundedSoakDefaultConfig,
  defaultSoakConfig,
  gpuOffscreenSoakDefaultConfig,
  parseArgs,
  resolveConfig,
} from "./run.mjs";
import {
  SOAK_BOUNDED_GPU_OFFSCREEN_BOUNDARY,
  SOAK_BOUNDED_SOAK_BOUNDARY,
  SOAK_EVIDENCE_BOUNDARY,
  SOAK_GPU_CORRECTNESS_CHECK_BOUNDARY,
  SOAK_GPU_OFFSCREEN_FORBIDDEN_CLAIMS,
  SOAK_GPU_OFFSCREEN_FRAME_TIMING_SCOPE,
  SOAK_GPU_OFFSCREEN_SCALE_FACTOR,
  SOAK_GPU_OFFSCREEN_SCENE_HEIGHT,
  SOAK_GPU_OFFSCREEN_SCENE_WIDTH,
  SOAK_GPU_OFFSCREEN_SCENARIO,
} from "./report_schema.mjs";
import {
  validateSoakConfig,
  validateSoakReport,
} from "./validate.mjs";

const runPath = fileURLToPath(new URL("./run.mjs", import.meta.url));
const correctnessPath = fileURLToPath(
  new URL("./gpu-correctness.mjs", import.meta.url),
);
const workflowPath = fileURLToPath(
  new URL("../../.github/workflows/ci.yml", import.meta.url),
);
const testRevision = "0123456789abcdef0123456789abcdef01234567";
const checksum = "2802790257287744407";
const adapterDisclosure =
  "MoUI Vulkan GPU offscreen workload adapter: device=llvmpipe (LLVM 20.1.2, 256 bits) driver=104865800 api=1.4.318 type=cpu";

function tempOut(prefix = "soak-gpu-offscreen-") {
  return mkdtempSync(join(tmpdir(), prefix));
}

function hostLoadSnapshot(observedAt, unrelatedProcesses = []) {
  return {
    observedAt,
    loadAverage: [1.25, 0.75, 0.5],
    cpuCount: 8,
    memoryAvailableBytes: 8 * 1024 * 1024 * 1024,
    memoryTotalBytes: 16 * 1024 * 1024 * 1024,
    platform: "linux",
    arch: "x64",
    processListStatus: "observed",
    processListNote: null,
    unrelatedProcesses,
  };
}

function hostLoadDisclosure() {
  return {
    before: hostLoadSnapshot("2025-12-29T23:59:59.800Z"),
    during: hostLoadSnapshot("2025-12-30T00:00:30.000Z"),
    after: hostLoadSnapshot("2025-12-30T00:01:00.000Z"),
  };
}

function gpuConfig(overrides = {}) {
  return gpuOffscreenSoakDefaultConfig({
    durationSeconds: 60,
    timeoutGraceSeconds: 10,
    ...overrides,
  });
}

function workloadLines() {
  return [
    { type: "memory", timestampSeconds: 0.01, rssBytes: 5000000 },
    { type: "frame", timestampSeconds: 0.02, frameMs: 10 },
    { type: "frame", timestampSeconds: 30, frameMs: 12 },
    { type: "memory", timestampSeconds: 30.001, rssBytes: 5020000 },
    { type: "frame", timestampSeconds: 59.9, frameMs: 14 },
    { type: "frame", timestampSeconds: 60, frameMs: 16 },
    { type: "memory", timestampSeconds: 60.001, rssBytes: 5050000 },
  ];
}

function workloadStderr(frameCount = 4) {
  return [
    "moon build warning only",
    adapterDisclosure,
    `MoUI Vulkan GPU offscreen workload summary: frames=${frameCount} fnv1a64=${checksum} frameMsScope=${SOAK_GPU_OFFSCREEN_FRAME_TIMING_SCOPE} scene=512x512 scale=1.0`,
  ].join("\n") + "\n";
}

// Synthetic unit-test fixture only. It is never checked-in evidence and never
// represents a real lab observation.
function syntheticRaw(config = gpuConfig()) {
  const lines = workloadLines();
  return {
    command: "moon",
    args: [
      "run",
      "tools/soak/gpu-workload",
      "--target",
      "native",
      "--",
      "--duration-seconds",
      "60",
    ],
    spawned: true,
    pid: 4242,
    rawExitCode: 0,
    signal: null,
    timedOut: false,
    killEscalated: false,
    terminationSignalRequested: null,
    terminationRequestedAt: null,
    spawnError: null,
    stdout: `${lines.map(line => JSON.stringify(line)).join("\n")}\n`,
    stderr: workloadStderr(),
    stdoutOverflow: false,
    stderrTruncated: false,
    exitCode: 0,
    window: {
      start: "2025-12-30T00:00:00.000Z",
      end: "2025-12-30T00:01:00.000Z",
      durationSeconds: 60,
    },
    hostLoad: hostLoadDisclosure(),
    config,
  };
}

function validGpuReport() {
  return buildBoundedSoakReport({
    config: gpuConfig(),
    raw: syntheticRaw(),
    protocol: parseWorkloadProtocol(syntheticRaw().stdout),
    host: "lab-host.example/linux/x64",
    build: "moon-native-lab",
    revision: testRevision,
  });
}

function cloneReport() {
  return structuredClone(validGpuReport());
}

test("GPU offscreen runner config defaults and validate fail-closed", () => {
  const args = parseArgs([
    "--mode", "bounded-soak",
    "--scenario", "gpu-offscreen",
    "--duration-seconds", "60",
    "--out", "artifacts/soak-gpu-test",
  ]);
  const config = resolveConfig(args);
  assert.equal(config.mode, "bounded-soak");
  assert.equal(config.backend, "vulkan");
  assert.equal(config.scenario, SOAK_GPU_OFFSCREEN_SCENARIO);
  assert.equal(config.rendererPath, "vulkan");
  assert.equal(config.boundary, SOAK_BOUNDED_GPU_OFFSCREEN_BOUNDARY);
  assert.equal(config.capabilities["frame-timing"], true);
  assert.equal(config.capabilities["memory-growth"], true);
  assert.equal(config.capabilities["crash-termination"], true);
  assert.equal(config.capabilities["real-window-presentation"], false);
  assert.equal(config.capabilities["physical-gpu"], false);
  assert.deepEqual(
    validateSoakConfig(config, { expectMode: "bounded-soak" }).errors,
    [],
  );

  const smoke = { ...defaultSoakConfig(), backend: "vulkan",
    scenario: SOAK_GPU_OFFSCREEN_SCENARIO, rendererPath: "vulkan" };
  assert.match(
    validateSoakConfig(smoke).errors.join("\n"),
    /"gpu-offscreen" is valid only in bounded-soak mode/,
  );
  assert.match(
    validateSoakConfig(gpuConfig({ backend: "cpu" })).errors.join("\n"),
    /requires config.backend "vulkan"/,
  );
  assert.match(
    validateSoakConfig(gpuConfig({ rendererPath: "cpu" })).errors.join("\n"),
    /requires config.rendererPath "vulkan"/,
  );
  assert.match(
    validateSoakConfig(gpuConfig({
      boundary: SOAK_BOUNDED_SOAK_BOUNDARY,
    })).errors.join("\n"),
    /lab-only-real-process-bounded-gpu-offscreen-soak/,
  );
});

test("GPU offscreen config requires non-observational capabilities to stay false", () => {
  const requiredFalse = [
    "dropped-present",
    "failed-present",
    "gpu-device-loss",
    "cpu-fallback",
    "real-window-presentation",
    "physical-gpu",
  ];
  for (const capability of requiredFalse) {
    const config = gpuConfig({
      capabilities: {
        ...gpuConfig().capabilities,
        [capability]: true,
      },
    });
    assert.match(
      validateSoakConfig(config).errors.join("\n"),
      new RegExp(`${capability}.*must be false`),
    );
  }
  assert.deepEqual(
    validateSoakConfig(boundedSoakDefaultConfig({
      durationSeconds: 60,
      timeoutGraceSeconds: 10,
    })).errors,
    [],
  );
});

test("GPU offscreen workload protocol maps frames and RSS exactly", () => {
  const parsed = parseWorkloadProtocol(syntheticRaw().stdout);
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.malformed, false);
  assert.equal(parsed.frames.length, 4);
  assert.deepEqual(parsed.frames[0], { timestampSeconds: 0.02, frameMs: 10 });
  assert.equal(parsed.memorySamples.length, 3);
  assert.deepEqual(parsed.memorySamples.at(-1), {
    timestampSeconds: 60.001,
    rssBytes: 5050000,
  });
  assert.deepEqual(parsed.events, []);

  const disclosure = parseGpuOffscreenWorkloadDisclosure(workloadStderr());
  assert.deepEqual(disclosure.adapter, {
    deviceName: "llvmpipe (LLVM 20.1.2, 256 bits)",
    driverVersion: "104865800",
    apiVersion: "1.4.318",
    deviceType: "cpu",
  });
  assert.equal(disclosure.frameCount, 4);
  assert.equal(disclosure.checksum, checksum);
  assert.equal(disclosure.frameTimingScope, SOAK_GPU_OFFSCREEN_FRAME_TIMING_SCOPE);
  assert.deepEqual(disclosure.scene, {
    width: SOAK_GPU_OFFSCREEN_SCENE_WIDTH,
    height: SOAK_GPU_OFFSCREEN_SCENE_HEIGHT,
  });
  assert.equal(disclosure.scaleFactor, SOAK_GPU_OFFSCREEN_SCALE_FACTOR);
  assert.equal(parseGpuOffscreenWorkloadDisclosure("no disclosure"), null);
  assert.equal(
    parseGpuOffscreenWorkloadDisclosure(
      workloadStderr().replace("scale=1.0", "scale=2.0"),
    ),
    null,
  );
});

test("GPU offscreen report validates with offscreen presentation fields", () => {
  const report = validGpuReport();
  const result = validateSoakReport(report, { expectMode: "bounded-soak" });
  assert.deepEqual(result.errors, []);
  assert.equal(report.evidenceBoundary, SOAK_BOUNDED_GPU_OFFSCREEN_BOUNDARY);
  assert.equal(report.framesRendered, 4);
  assert.equal(report.framesAttempted, 4);
  assert.equal(report.framesPresented, 0);
  assert.equal(report.droppedPresents, 0);
  assert.equal(report.failedPresents, 0);
  assert.equal(report.presentationObserved, false);
  assert.equal(report.windowAssessment.verdict, "covered");
  assert.equal(report.metadata.offscreenObservation.frameCount, 4);
  assert.equal(report.capabilities["crash-termination"], "observed");
  assert.equal(report.capabilities["frame-timing"], "observed");
  assert.equal(report.capabilities["memory-growth"], "observed");
  for (const capability of [
    "dropped-present",
    "failed-present",
    "gpu-device-loss",
    "cpu-fallback",
    "real-window-presentation",
    "physical-gpu",
  ]) {
    assert.equal(report.capabilities[capability], "unknown");
  }
  assert.deepEqual(
    report.summary.claims,
    ["crash-free", "frame-timing", "bounded-memory-growth"],
  );
  const log = formatBoundedSoakRunLog(report, syntheticRaw());
  assert.match(log, /framesRendered=4/);
  assert.match(log, /framesPresented=0/);
  assert.match(log, /presentationObserved=false/);
  assert.match(log, /offscreen\.adapter\.deviceType=cpu/);
  assert.match(log, /not a 72h observation, hardware GPU, or physical-desktop L3/);

  // Presentation counters are permitted to be null in offscreen mode only.
  const nullPresentation = cloneReport();
  nullPresentation.framesPresented = null;
  nullPresentation.droppedPresents = null;
  nullPresentation.failedPresents = null;
  assert.deepEqual(validateSoakReport(nullPresentation).errors, []);
});

test("GPU offscreen report rejects mismatched frames and window verdict", () => {
  const wrongRendered = cloneReport();
  wrongRendered.framesRendered = 3;
  assert.match(
    validateSoakReport(wrongRendered).errors.join("\n"),
    /framesRendered must equal frameSamples length/,
  );
  const wrongWindow = cloneReport();
  wrongWindow.windowAssessment.verdict = "not-covered";
  assert.match(
    validateSoakReport(wrongWindow).errors.join("\n"),
    /windowAssessment must match recomputed coverage/,
  );
  const shortWindow = cloneReport();
  shortWindow.metadata.observationWindow.end = "2025-12-30T00:00:30.000Z";
  shortWindow.metadata.observationWindow.durationSeconds = 30;
  shortWindow.status = "failed";
  shortWindow.summary.outcome = "failed";
  shortWindow.summary.claims = [];
  assert.match(
    validateSoakReport(shortWindow).errors.join("\n"),
    /actual wall-clock duration 30s is shorter/,
  );
});

test("GPU offscreen report rejects window presentation counts or observations", () => {
  for (const field of ["framesPresented", "droppedPresents", "failedPresents"]) {
    const report = cloneReport();
    report[field] = 4;
    assert.match(
      validateSoakReport(report).errors.join("\n"),
      new RegExp(`report\\.${field} must be null or 0`),
    );
  }
  const presentationObserved = cloneReport();
  presentationObserved.presentationObserved = true;
  assert.match(
    validateSoakReport(presentationObserved).errors.join("\n"),
    /presentationObserved must be false/,
  );
});

test("GPU offscreen report rejects wrong backend, adapter, checksum, and timing scope", () => {
  const cpuBackend = cloneReport();
  cpuBackend.metadata.backend = "cpu";
  cpuBackend.metadata.rendererPath = "cpu";
  const backendErrors = validateSoakReport(cpuBackend).errors.join("\n");
  assert.match(backendErrors, /requires backend "vulkan"/);
  assert.match(backendErrors, /requires rendererPath "vulkan"/);

  const noObservation = cloneReport();
  delete noObservation.metadata.offscreenObservation;
  assert.match(
    validateSoakReport(noObservation).errors.join("\n"),
    /offscreenObservation must record/,
  );

  const hardwareAdapter = cloneReport();
  hardwareAdapter.metadata.offscreenObservation.adapter.deviceName =
    "NVIDIA RTX 4090";
  hardwareAdapter.metadata.offscreenObservation.adapter.deviceType = "discrete";
  const adapterErrors = validateSoakReport(hardwareAdapter).errors.join("\n");
  assert.match(adapterErrors, /llvmpipe software Vulkan adapter/);
  assert.match(adapterErrors, /deviceType must be "cpu"/);

  const wrongScope = cloneReport();
  wrongScope.metadata.offscreenObservation.frameTimingScope =
    "window-present";
  assert.match(
    validateSoakReport(wrongScope).errors.join("\n"),
    /frameTimingScope must be "offscreen-context-create-render-readback-release"/,
  );
  const wrongChecksum = cloneReport();
  wrongChecksum.metadata.offscreenObservation.checksum = "not-decimal";
  assert.match(
    validateSoakReport(wrongChecksum).errors.join("\n"),
    /decimal FNV-1a64 checksum/,
  );
  const wrongScene = cloneReport();
  wrongScene.metadata.offscreenObservation.scene.width = 1024;
  wrongScene.metadata.offscreenObservation.scaleFactor = 2;
  const sceneErrors = validateSoakReport(wrongScene).errors.join("\n");
  assert.match(sceneErrors, /scene must record 512x512/);
  assert.match(sceneErrors, /scaleFactor must be 1/);
});

test("GPU offscreen capabilities that require presentation or device evidence stay unknown", () => {
  const requiredUnknown = [
    "dropped-present",
    "failed-present",
    "gpu-device-loss",
    "cpu-fallback",
    "real-window-presentation",
    "physical-gpu",
  ];
  for (const capability of requiredUnknown) {
    const report = cloneReport();
    report.capabilities[capability] = "observed";
    assert.match(
      validateSoakReport(report).errors.join("\n"),
      new RegExp(`${capability}.*must stay unknown`),
    );
  }
  const observedButUnsupported = cloneReport();
  observedButUnsupported.capabilities["frame-timing"] = "unknown";
  assert.match(
    validateSoakReport(observedButUnsupported).errors.join("\n"),
    /frame-timing.*must be "observed"/,
  );
});

test("GPU offscreen report rejects presentation, device-loss, and fallback events", () => {
  for (const kind of [
    "dropped-present",
    "failed-present",
    "gpu-device-lost",
    "cpu-fallback",
  ]) {
    const report = cloneReport();
    const event = {
      kind,
      timestampSeconds: 30,
      node: "harness",
      reason: `observed ${kind}`,
    };
    if (kind === "cpu-fallback") event.rendererPath = "cpu";
    report.events.push(event);
    const errors = validateSoakReport(report).errors.join("\n");
    assert.match(
      errors,
      /must not record dropped\/failed presentation, GPU device loss, or CPU fallback/,
    );
  }
});

test("GPU offscreen report rejects every forbidden claim and summary field", () => {
  const claims = [
    ...SOAK_GPU_OFFSCREEN_FORBIDDEN_CLAIMS,
    "presentMs",
    "hardware GPU",
    "physical desktop L3",
    "gate pass",
    "superiority",
    "promotion",
    "performance promotion",
    "no-cpu-fallback",
  ];
  for (const claim of claims) {
    const report = cloneReport();
    report.summary.claims.push(claim);
    const errors = validateSoakReport(report).errors.join("\n");
    assert.ok(
      errors.includes("GPU offscreen-incompatible claim") ||
        errors.includes('must not include "72h-stable"'),
      `claim ${claim} should be rejected, got: ${errors}`,
    );
  }
  const fields = [
    "presentMs",
    "hardwareGpu",
    "physicalDesktopL3",
    "gatePass",
    "superiority",
    "promotion",
    "performancePromotion",
  ];
  for (const field of fields) {
    const report = cloneReport();
    report.summary[field] = true;
    assert.match(
      validateSoakReport(report).errors.join("\n"),
      new RegExp(`report\\.summary\\.${field} must not be present`),
    );
  }
});

test("GPU offscreen crash protocol event fails closed without fabricated frames", () => {
  const raw = syntheticRaw();
  raw.rawExitCode = 1;
  raw.exitCode = 1;
  raw.stdout += JSON.stringify({
    type: "crash",
    timestampSeconds: 60.1,
    node: "gpu-workload",
    reason: "frame checksum mismatch",
  }) + "\n";
  const report = buildBoundedSoakReport({
    config: gpuConfig(),
    raw,
    host: "lab-host.example/linux/x64",
    build: "moon-native-lab",
    revision: testRevision,
  });
  assert.equal(report.status, "failed");
  assert.equal(report.summary.outcome, "failed");
  assert.deepEqual(report.summary.claims, []);
  assert.equal(report.framesRendered, 4);
  assert.equal(report.events.at(-1).kind, "crash");
  const errors = validateSoakReport(report).errors.join("\n");
  assert.match(errors, /validator requires exitCode 0/);
  assert.match(errors, /kind "crash" cannot be part/);
});

test("short GPU correctness validator passes valid disclosure and rejects failures", () => {
  const valid = validateGpuCorrectnessCheck({
    stdout: syntheticRaw().stdout,
    stderr: workloadStderr(),
  });
  assert.deepEqual(valid.errors, []);
  assert.equal(valid.boundary, SOAK_GPU_CORRECTNESS_CHECK_BOUNDARY);
  assert.equal(valid.frameCount, 4);
  assert.equal(valid.memorySampleCount, 3);
  assert.equal(valid.disclosure.checksum, checksum);

  const crash = validateGpuCorrectnessCheck({
    stdout: syntheticRaw().stdout + JSON.stringify({
      type: "crash",
      timestampSeconds: 60.1,
      node: "gpu-workload",
      reason: "render failed",
    }) + "\n",
    stderr: workloadStderr(),
  });
  assert.match(crash.errors.join("\n"), /saw 1 crash\/lifecycle event/);

  const noDisclosure = validateGpuCorrectnessCheck({
    stdout: syntheticRaw().stdout,
    stderr: "only build warnings\n",
  });
  assert.match(
    noDisclosure.errors.join("\n"),
    /requires real adapter and workload summary stderr disclosure/,
  );

  const hardware = validateGpuCorrectnessCheck({
    stdout: syntheticRaw().stdout,
    stderr: workloadStderr().replace(
      "device=llvmpipe (LLVM 20.1.2, 256 bits)",
      "device=NVIDIA RTX 4090",
    ).replace("type=cpu", "type=discrete"),
  });
  const hardwareErrors = hardware.errors.join("\n");
  assert.match(hardwareErrors, /requires the llvmpipe software Vulkan adapter/);
  assert.match(hardwareErrors, /requires adapter type cpu/);

  const wrongFrameCount = validateGpuCorrectnessCheck({
    stdout: syntheticRaw().stdout,
    stderr: workloadStderr(8),
  });
  assert.match(
    wrongFrameCount.errors.join("\n"),
    /summary frameCount 8 must equal parsed frame count 4/,
  );
});

test("GPU correctness CLI writes explicit non-soak boundary and fails invalid input", () => {
  const dir = tempOut();
  try {
    const stdoutPath = join(dir, "workload.stdout.jsonl");
    const stderrPath = join(dir, "workload.stderr.log");
    writeFileSync(stdoutPath, syntheticRaw().stdout);
    writeFileSync(stderrPath, workloadStderr());
    const ok = spawnSync(
      process.execPath,
      [correctnessPath, stdoutPath, stderrPath],
      { encoding: "utf8" },
    );
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, /PASS: GPU offscreen workload correctness check/);
    assert.match(ok.stdout, /boundary=correctness-check-not-soak-evidence/);

    writeFileSync(stderrPath, "missing disclosure\n");
    const bad = spawnSync(
      process.execPath,
      [correctnessPath, stdoutPath, stderrPath],
      { encoding: "utf8" },
    );
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /FAIL: GPU offscreen correctness check/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("deterministic bounded-smoke remains repeat-identical and validates", () => {
  const first = tempOut();
  const second = tempOut();
  try {
    const configPath = fileURLToPath(
      new URL("./bounded-smoke.json", import.meta.url),
    );
    const a = spawnSync(process.execPath, [
      runPath, "--config", configPath, "--deterministic", "--out", first,
    ], { encoding: "utf8" });
    const b = spawnSync(process.execPath, [
      runPath, "--config", configPath, "--deterministic", "--out", second,
    ], { encoding: "utf8" });
    assert.equal(a.status, 0, a.stderr);
    assert.equal(b.status, 0, b.stderr);
    assert.equal(
      readFileSync(join(first, "report.json"), "utf8"),
      readFileSync(join(second, "report.json"), "utf8"),
    );
    const report = JSON.parse(
      readFileSync(join(first, "report.json"), "utf8"),
    );
    assert.deepEqual(validateSoakReport(report).errors, []);
    assert.equal(report.evidenceBoundary, SOAK_EVIDENCE_BOUNDARY);
    assert.equal(report.framesPresented, report.framesAttempted);
  } finally {
    rmSync(first, { recursive: true, force: true });
    rmSync(second, { recursive: true, force: true });
  }
});

test("Linux CI wires short GPU correctness check with explicit non-soak boundary", () => {
  const workflow = readFileSync(workflowPath, "utf8");
  assert.match(workflow, /moon test tools\/soak\/gpu-workload --target native/);
  assert.match(workflow, /node --test tools\/soak\/gpu-offscreen\.test\.mjs/);
  assert.match(
    workflow,
    /moon run tools\/soak\/gpu-workload --target native -- --duration-seconds 2/,
  );
  assert.match(workflow, /node tools\/soak\/gpu-correctness\.mjs/);
  assert.match(workflow, /correctness-check-not-soak-evidence/);
  assert.match(
    workflow,
    /name: moui-sun-linux-gpu-offscreen-correctness-only-not-soak-evidence/,
  );
  assert.match(workflow, /path: MoUI-Sun\/artifacts\/soak-gpu-correctness\//);
});
