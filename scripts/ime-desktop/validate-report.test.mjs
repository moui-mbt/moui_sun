import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  COMPOSITION_VISUAL_MARKER,
  FORBIDDEN_MACOS_SMOKE_MARKER,
  REQUIRED_CORE_PROOF_TRACES,
  REQUIRED_HOSTS_PROOF_TRACES,
  REQUIRED_MACOS_SMOKE_MARKERS,
  REQUIRED_PLATFORMS,
  validateCoreProofReport,
  validateDesktopBuildReport,
  validateHostEngineReport,
  validateHostsProofReport,
  validateMacosSmokeReport,
  validateNativeRuntimeProbeReport,
  validateReportFile,
  validateReportObject,
} from "./validate-report.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const validatorPath = path.resolve(scriptDir, "validate-report.mjs");

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "moui-ime-validator-"));
}

function writeFile(dir, name, content) {
  const file = path.join(dir, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return file;
}

function writeJson(dir, name, value) {
  return writeFile(dir, name, `${JSON.stringify(value, null, 2)}\n`);
}

function passingCheck(id) {
  return { id, expected: "ok", observed: "ok", status: "pass" };
}

function hostEngineReport(platform = "linux", checkCount = 2) {
  return {
    schemaVersion: 1,
    kind: "moui-sun-ime-host-engine-test",
    platform,
    engineAvailable: true,
    checks: checkCount,
    passed: checkCount,
    failed: 0,
    imeCompositionObserved: false,
    candidateUiRenderingObserved: false,
    physicalDesktopL3Observed: false,
    evidenceBoundary:
      "pure-c-mapping-and-validation-not-native-ime-runtime-or-composition-observation",
    checkStatuses: Array.from({ length: checkCount }, (_, index) => ({
      id: `check-${index}`,
      status: "pass",
    })),
  };
}

function runtimeProbeReport(platform = "linux", probeCode = 2) {
  const apiStatus = {
    0: "portable-fallback",
    1: "available",
    2: "unavailable",
  }[probeCode];
  return {
    schemaVersion: 1,
    kind: "moui-sun-ime-native-runtime-probe",
    platform,
    probeCode,
    apiStatus,
    status: "skipped",
    reason:
      probeCode === 1
        ? "SKIP: native IME APIs are available, but no actual input-method session was observed"
        : "SKIP: native IME API probe did not observe a composition session",
    imeCompositionObserved: false,
    candidateUiRenderingObserved: false,
    physicalDesktopL3Observed: false,
    evidenceBoundary:
      "native-api-probe-only-not-input-method-session-composition-or-candidate-ui-rendering-or-physical-desktop-L3",
  };
}

function coreProofReport() {
  return {
    schemaVersion: 1,
    kind: "moui-sun-ime-core-proof",
    status: "passed",
    imeCompositionObserved: false,
    candidateUiRenderingObserved: false,
    physicalDesktopL3Observed: false,
    evidenceBoundary:
      "portable-ime-core-deterministic-not-platform-runtime-observation",
    totals: {
      checks: REQUIRED_CORE_PROOF_TRACES.length,
      passed: REQUIRED_CORE_PROOF_TRACES.length,
      failed: 0,
    },
    checks: REQUIRED_CORE_PROOF_TRACES.map(passingCheck),
    traces: REQUIRED_CORE_PROOF_TRACES.map(id => ({ id, output: "ok" })),
  };
}

function hostsProofReport() {
  const checkCount = REQUIRED_HOSTS_PROOF_TRACES.length;
  return {
    schemaVersion: 1,
    kind: "moui-sun-ime-hosts-proof",
    status: "passed",
    imeCompositionObserved: false,
    candidateUiRenderingObserved: false,
    physicalDesktopL3Observed: false,
    evidenceBoundary:
      "deterministic-host-engine-seam-not-native-ime-runtime-or-physical-desktop-L3",
    totals: {
      checks: checkCount * REQUIRED_PLATFORMS.length,
      passed: checkCount * REQUIRED_PLATFORMS.length,
      failed: 0,
      platforms: REQUIRED_PLATFORMS.length,
    },
    platforms: REQUIRED_PLATFORMS.map(platform => ({
      platform,
      totals: { checks: checkCount, passed: checkCount, failed: 0 },
      checks: REQUIRED_HOSTS_PROOF_TRACES.map(passingCheck),
    })),
  };
}

function macosSmokeReport(logPath, options = {}) {
  const status = options.status ?? "passed";
  const passed = status === "passed";
  const withComposition = options.withComposition === true && passed;
  const markerList = passed ? [...REQUIRED_MACOS_SMOKE_MARKERS] : [];
  if (withComposition) {
    markerList.push(COMPOSITION_VISUAL_MARKER);
  }
  const missingMarkers =
    options.missingMarkers ??
    (passed ? [] : ["MoUI native IME cursor update passed"]);
  const forbiddenMarkers = options.forbiddenMarkers ?? [];
  return {
    schemaVersion: 1,
    kind: "moui-sun-ime-macos-smoke",
    platform: "macos",
    status,
    reason:
      options.reason ??
      (passed
        ? "observed required native AppKit NSTextInputClient IME smoke markers"
        : "SKIP: macOS runner could not use a desktop session"),
    route: "scripts/ime-desktop/run-macos-smoke.mjs",
    packagePath: "tests/macos_sun_ime_smoke",
    command: "moon run tests/macos_sun_ime_smoke --target native",
    exitCode: options.exitCode ?? (passed ? 0 : 1),
    signal: null,
    timedOut: options.timedOut ?? false,
    markers: markerList.filter(marker => REQUIRED_MACOS_SMOKE_MARKERS.includes(marker)),
    missingMarkers,
    forbiddenMarkers,
    observedBehaviorMarkers: markerList,
    compositionVisualObserved: withComposition,
    desktopSessionUnavailable: status === "skipped",
    nativeImeSmokeObserved: passed,
    imeCompositionObserved: withComposition,
    candidateUiRenderingObserved: false,
    physicalDesktopL3Observed: false,
    evidenceBoundary:
      "behavior-evidence-not-physical-desktop-L3",
    logPath,
  };
}

function desktopBuildSkippedReport(platform) {
  const route = {
    macos: "scripts/ime-desktop/build-macos.sh",
    windows: "scripts/ime-desktop/build-windows.ps1",
    linux: "scripts/ime-desktop/build-linux.sh",
  }[platform];
  const source = {
    macos: "moui_sun_renderer/input/ime/macos/native/macos_ime.mm",
    windows: "moui_sun_renderer/input/ime/windows/native/windows_ime.cpp",
    linux: "moui_sun_renderer/input/ime/linux/native/linux_ime.c",
  }[platform];
  const systemLibraries = {
    macos: ["AppKit", "Foundation", "objc", "c++", "c++abi"],
    windows: ["Imm32.lib", "User32.lib", "Kernel32.lib"],
    linux: ["gtk+-3.0", "glib-2.0", "m", "pthread"],
  }[platform];
  return {
    schemaVersion: 1,
    kind: "moui-sun-ime-desktop-build",
    platform,
    status: "skipped",
    reason: "SKIP: platform SDK headers are unavailable on this host",
    route,
    compile: {
      status: "skipped",
      source,
      archive: "",
      compiled: false,
      linked: false,
      systemLibraries,
    },
    hostEngineTest: { status: "skipped", report: "" },
    runtimeProbe: {
      status: "skipped",
      report: "",
      reason: "SKIP: native IME API runtime probe was not run",
    },
    imeCompositionObserved: false,
    candidateUiRenderingObserved: false,
    physicalDesktopL3Observed: false,
    evidenceBoundary:
      "compile-link-and-deterministic-host-engine-not-native-ime-session-composition-or-candidate-ui",
  };
}

function desktopBuildPassedReport(dir, platform = "linux") {
  const skipped = desktopBuildSkippedReport(platform);
  const archive = writeFile(dir, `${platform}-bridge.a`, "archive");
  const compileLog = writeFile(dir, `${platform}-build.log`, "compiled");
  const engineLog = writeFile(dir, `${platform}-engine.log`, "engine");
  const engineReport = writeJson(
    dir,
    `${platform}-engine.json`,
    hostEngineReport(platform),
  );
  const runtimeLog = writeFile(dir, `${platform}-runtime.log`, "runtime");
  const runtimeReport = writeJson(
    dir,
    `${platform}-runtime.json`,
    runtimeProbeReport(platform, 2),
  );
  return {
    ...skipped,
    status: "passed",
    reason: "",
    compile: {
      ...skipped.compile,
      status: "passed",
      archive,
      compiled: true,
      linked: true,
      log: compileLog,
    },
    hostEngineTest: {
      status: "passed",
      report: engineReport,
      log: engineLog,
    },
    runtimeProbe: {
      status: "skipped",
      report: runtimeReport,
      log: runtimeLog,
      reason:
        "SKIP: native API probe completed, but no input-method session was observed",
    },
  };
}

test("host-engine reports require pure-C boundary and honest false flags", () => {
  const report = hostEngineReport("linux", 127);
  assert.equal(
    validateReportObject(report, "host-engine.json", {
      platform: "linux",
    }),
    report,
  );
  assert.equal(validateHostEngineReport(report, "host-engine.json", "linux"), report);

  assert.throws(
    () =>
      validateReportObject(
        { ...report, imeCompositionObserved: true },
        "host-engine.json",
      ),
    /imeCompositionObserved/,
  );
  assert.throws(
    () =>
      validateReportObject(
        { ...report, candidateUiRenderingObserved: true },
        "host-engine.json",
      ),
    /candidateUiRenderingObserved/,
  );
  assert.throws(
    () =>
      validateReportObject(
        { ...report, physicalDesktopL3Observed: true },
        "host-engine.json",
      ),
    /physicalDesktopL3Observed/,
  );
  assert.throws(
    () =>
      validateReportObject(
        { ...report, fullCrossPlatformParity: true },
        "host-engine.json",
      ),
    /parity/,
  );
  assert.throws(
    () =>
      validateReportObject(
        { ...report, evidenceBoundary: "not-native-ime-runtime" },
        "host-engine.json",
      ),
    /pure-C deterministic boundary/,
  );
  assert.throws(
    () =>
      validateReportObject(
        {
          ...report,
          checkStatuses: report.checkStatuses.map((check, index) =>
            index === 0 ? { ...check, status: "fail" } : check,
          ),
        },
        "host-engine.json",
      ),
    /status must be pass/,
  );
  assert.throws(
    () =>
      validateReportObject(
        { ...report, failed: 1 },
        "host-engine.json",
      ),
    /failed must be 0/,
  );
  assert.throws(
    () =>
      validateReportObject(report, "host-engine.json", {
        platform: "macos",
      }),
    /expected platform macos/,
  );
});

test("native runtime probe reports are always honest SKIP probes", () => {
  for (const probeCode of [0, 1, 2]) {
    const report = runtimeProbeReport("linux", probeCode);
    assert.equal(
      validateReportObject(report, "runtime-probe.json", {
        platform: "linux",
      }),
      report,
    );
    assert.equal(
      validateNativeRuntimeProbeReport(report, "runtime-probe.json", "linux"),
      report,
    );
  }

  const report = runtimeProbeReport("windows", 1);
  assert.throws(
    () =>
      validateReportObject(
        { ...report, status: "passed" },
        "runtime-probe.json",
      ),
    /must be skipped/,
  );
  assert.throws(
    () =>
      validateReportObject(
        { ...report, reason: "native APIs available" },
        "runtime-probe.json",
      ),
    /explicit SKIP/,
  );
  assert.throws(
    () =>
      validateReportObject(
        { ...report, apiStatus: "portable-fallback" },
        "runtime-probe.json",
      ),
    /probeCode 1 requires apiStatus available/,
  );
  assert.throws(
    () =>
      validateReportObject(
        { ...report, probeCode: 3, apiStatus: "available" },
        "runtime-probe.json",
      ),
    /probeCode must be 0, 1, or 2/,
  );
  assert.throws(
    () =>
      validateReportObject(
        { ...report, imeCompositionObserved: true },
        "runtime-probe.json",
      ),
    /imeCompositionObserved/,
  );
  assert.throws(
    () =>
      validateReportObject(
        {
          ...report,
          evidenceBoundary: "native-api-probe-only",
        },
        "runtime-probe.json",
      ),
    /probe-only evidence boundary/,
  );
});

test("core proof reports require all traces, passing totals, and no parity", () => {
  const report = coreProofReport();
  assert.equal(validateCoreProofReport(report, "core-proof.json"), report);
  assert.equal(
    validateReportObject(report, "core-proof.json", { root: os.tmpdir() }),
    report,
  );

  assert.throws(
    () =>
      validateReportObject(
        { ...report, status: "failed" },
        "core-proof.json",
      ),
    /status must be passed/,
  );
  assert.throws(
    () =>
      validateReportObject(
        {
          ...report,
          totals: { checks: 9, passed: 8, failed: 1 },
        },
        "core-proof.json",
      ),
    /totals.passed/,
  );
  assert.throws(
    () =>
      validateReportObject(
        { ...report, imeCompositionObserved: true },
        "core-proof.json",
      ),
    /imeCompositionObserved/,
  );
  assert.throws(
    () =>
      validateReportObject(
        { ...report, fullCrossPlatformParity: true },
        "core-proof.json",
      ),
    /must not claim parity/,
  );
  assert.throws(
    () =>
      validateReportObject(
        {
          ...report,
          checks: report.checks.filter(
            check => check.id !== "grapheme-and-bidi",
          ),
          totals: { checks: 8, passed: 8, failed: 0 },
          traces: report.traces.filter(
            trace => trace.id !== "grapheme-and-bidi",
          ),
        },
        "core-proof.json",
      ),
    /missing scripted trace check grapheme-and-bidi/,
  );
  assert.throws(
    () =>
      validateReportObject(
        {
          ...report,
          traces: report.traces.slice(0, 8),
        },
        "core-proof.json",
      ),
    /traces missing serialization-and-diff/,
  );
  assert.throws(
    () =>
      validateReportObject(
        {
          ...report,
          evidenceBoundary: "portable-ime-core-deterministic",
        },
        "core-proof.json",
      ),
    /portable deterministic boundary/,
  );
});

test("hosts proof reports cover three platforms with identical trace sets", () => {
  const report = hostsProofReport();
  assert.equal(validateHostsProofReport(report, "hosts-proof.json"), report);

  assert.throws(
    () =>
      validateReportObject(
        { ...report, platforms: report.platforms.slice(0, 2) },
        "hosts-proof.json",
      ),
    /platforms must contain/,
  );
  assert.throws(
    () =>
      validateReportObject(
        {
          ...report,
          platforms: report.platforms.map((platform, index) =>
            index === 1 ? { ...platform, platform: "macos" } : platform,
          ),
        },
        "hosts-proof.json",
      ),
    /duplicate platform macos/,
  );
  assert.throws(
    () =>
      validateReportObject(
        {
          ...report,
          platforms: report.platforms.map((platform, index) =>
            index === 0 ? { ...platform, platform: "android" } : platform,
          ),
        },
        "hosts-proof.json",
      ),
    /platform is invalid/,
  );
  assert.throws(
    () =>
      validateReportObject(
        {
          ...report,
          platforms: report.platforms.map((platform, index) =>
            index === 2
              ? {
                  ...platform,
                  checks: platform.checks.filter(
                    check => check.id !== "dispose",
                  ),
                }
              : platform,
          ),
        },
        "hosts-proof.json",
      ),
    /must contain exactly 16 checks/,
  );
  assert.throws(
    () =>
      validateReportObject(
        {
          ...report,
          totals: { checks: 48, passed: 47, failed: 0, platforms: 3 },
        },
        "hosts-proof.json",
      ),
    /top-level totals must equal/,
  );
  assert.throws(
    () =>
      validateReportObject(
        { ...report, candidateUiRenderingObserved: true },
        "hosts-proof.json",
      ),
    /candidateUiRenderingObserved/,
  );
  assert.throws(
    () =>
      validateReportObject(
        { ...report, crossPlatformParityObserved: true },
        "hosts-proof.json",
      ),
    /parity/,
  );
  assert.throws(
    () =>
      validateReportObject(
        {
          ...report,
          evidenceBoundary: "deterministic-host-engine-seam",
        },
        "hosts-proof.json",
      ),
    /deterministic seam boundary/,
  );
});

test("macOS smoke reports distinguish passed markers, explicit SKIP, and failure", () => {
  const dir = makeTempDir();
  try {
    const logPath = writeFile(dir, "macos-smoke.log", "smoke output");
    const requiredOnly = macosSmokeReport(logPath);
    assert.equal(
      validateReportObject(requiredOnly, "macos-smoke.json", {
        root: dir,
        platform: "macos",
      }),
      requiredOnly,
    );
    assert.equal(
      validateMacosSmokeReport(requiredOnly, "macos-smoke.json", dir, "macos"),
      requiredOnly,
    );

    const withComposition = macosSmokeReport(logPath, {
      withComposition: true,
    });
    assert.equal(withComposition.compositionVisualObserved, true);
    assert.equal(withComposition.imeCompositionObserved, true);
    assert.equal(
      validateReportObject(withComposition, "macos-smoke.json", {
        root: dir,
      }),
      withComposition,
    );

    const skipped = macosSmokeReport(logPath, {
      status: "skipped",
      reason: "SKIP: macOS runner could not use a desktop session",
      exitCode: 1,
    });
    assert.equal(
      validateReportObject(skipped, "macos-smoke.json", { root: dir }),
      skipped,
    );

    assert.throws(
      () =>
        validateReportObject(
          macosSmokeReport(logPath, {
            status: "failed",
            reason: "macOS IME smoke missing required markers",
          }),
          "macos-smoke.json",
        ),
      /macOS IME smoke failed/,
    );
    assert.throws(
      () =>
        validateReportObject(
          {
            ...requiredOnly,
            markers: requiredOnly.markers.slice(0, 4),
          },
          "macos-smoke.json",
        ),
      /include every required marker/,
    );
    assert.throws(
      () =>
        validateReportObject(
          {
            ...requiredOnly,
            forbiddenMarkers: [FORBIDDEN_MACOS_SMOKE_MARKER],
            observedBehaviorMarkers: [
              ...requiredOnly.observedBehaviorMarkers,
              FORBIDDEN_MACOS_SMOKE_MARKER,
            ],
          },
          "macos-smoke.json",
        ),
      /forbidden/,
    );
    assert.throws(
      () =>
        validateReportObject(
          { ...requiredOnly, candidateUiRenderingObserved: true },
          "macos-smoke.json",
        ),
      /candidate UI rendering/,
    );
    assert.throws(
      () =>
        validateReportObject(
          { ...requiredOnly, physicalDesktopL3Observed: true },
          "macos-smoke.json",
        ),
      /physical-desktop L3/,
    );
    assert.throws(
      () =>
        validateReportObject(
          { ...requiredOnly, crossPlatformParityObserved: true },
          "macos-smoke.json",
        ),
      /full cross-platform parity/,
    );
    assert.throws(
      () =>
        validateReportObject(
          { ...requiredOnly, imeCompositionObserved: true },
          "macos-smoke.json",
        ),
      /imeCompositionObserved must match compositionVisualObserved/,
    );
    assert.throws(
      () =>
        validateReportObject(
          {
            ...skipped,
            nativeImeSmokeObserved: true,
          },
          "macos-smoke.json",
        ),
      /nativeImeSmokeObserved/,
    );
    assert.throws(
      () =>
        validateReportObject(
          { ...skipped, reason: "macOS runner could not use a desktop session" },
          "macos-smoke.json",
        ),
      /explicit SKIP/,
    );
    assert.throws(
      () =>
        validateReportObject(
          { ...skipped, desktopSessionUnavailable: false },
          "macos-smoke.json",
        ),
      /desktop session unavailable/,
    );
    assert.throws(
      () =>
        validateReportObject(
          { ...requiredOnly, logPath: path.join(dir, "missing.log") },
          "macos-smoke.json",
        ),
      /smoke log is missing/,
    );
    assert.throws(
      () =>
        validateReportObject(
          {
            ...requiredOnly,
            evidenceBoundary: "behavior-evidence",
          },
          "macos-smoke.json",
        ),
      /behavior-evidence boundary/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("desktop build reports reject compile passes from skipped hosts", () => {
  for (const platform of REQUIRED_PLATFORMS) {
    const skipped = desktopBuildSkippedReport(platform);
    assert.equal(
      validateDesktopBuildReport(skipped, "build.json", os.tmpdir(), platform),
      skipped,
    );
    assert.throws(
      () =>
        validateReportObject(
          {
            ...skipped,
            compile: { ...skipped.compile, compiled: true },
          },
          "build.json",
        ),
      /skipped build must not claim compile or link/,
    );
    assert.throws(
      () =>
        validateReportObject(
          {
            ...skipped,
            runtimeProbe: {
              ...skipped.runtimeProbe,
              reason: "native probe not available",
            },
          },
          "build.json",
        ),
      /skipped build must not claim a host-engine or native runtime probe/,
    );
    assert.throws(
      () =>
        validateReportObject(
          { ...skipped, reason: "platform headers unavailable" },
          "build.json",
        ),
      /explicit SKIP/,
    );
    assert.throws(
      () =>
        validateReportObject(
          {
            ...skipped,
            compile: { ...skipped.compile, systemLibraries: ["WrongLib"] },
          },
          "build.json",
        ),
      /systemLibraries must match/,
    );
    assert.throws(
      () =>
        validateReportObject(
          {
            ...skipped,
            candidateUiRenderingObserved: true,
          },
          "build.json",
        ),
      /candidateUiRenderingObserved/,
    );
  }
});

test("desktop build passed reports carry real artifacts and SKIP runtime probes", () => {
  const dir = makeTempDir();
  try {
    const report = desktopBuildPassedReport(dir, "linux");
    assert.equal(
      validateReportObject(report, "build.json", {
        root: dir,
        platform: "linux",
      }),
      report,
    );

    assert.throws(
      () =>
        validateReportObject(
          { ...report, status: "failed", reason: "compile failed" },
          "build.json",
        ),
      /IME build failed/,
    );
    assert.throws(
      () =>
        validateReportObject(
          {
            ...report,
            compile: { ...report.compile, archive: path.join(dir, "missing.a") },
          },
          "build.json",
        ),
      /archive is missing/,
    );
    assert.throws(
      () =>
        validateReportObject(
          {
            ...report,
            compile: { ...report.compile, source: "vendor/wrong.c" },
          },
          "build.json",
        ),
      /compile.source must be/,
    );
    assert.throws(
      () =>
        validateReportObject(
          { ...report, route: "scripts/wrong.sh" },
          "build.json",
        ),
      /route must be/,
    );
    assert.throws(
      () =>
        validateReportObject(
          {
            ...report,
            runtimeProbe: { ...report.runtimeProbe, status: "passed" },
          },
          "build.json",
        ),
      /record the native runtime probe as explicit SKIP/,
    );
    assert.throws(
      () =>
        validateReportObject(
          {
            ...report,
            hostEngineTest: { ...report.hostEngineTest, report: "" },
          },
          "build.json",
        ),
      /must carry a host-engine report/,
    );

    const badEngineReport = {
      ...hostEngineReport("linux"),
      physicalDesktopL3Observed: true,
    };
    writeJson(dir, "linux-engine.json", badEngineReport);
    assert.throws(
      () => validateReportObject(report, "build.json", { root: dir }),
      /physicalDesktopL3Observed/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("report files parse JSON with BOM handling and reject malformed input", () => {
  const dir = makeTempDir();
  try {
    const report = coreProofReport();
    const file = path.join(dir, "report.json");
    fs.writeFileSync(file, `\uFEFF${JSON.stringify(report)}`);
    assert.deepEqual(validateReportFile(file, { root: dir }), report);

    const malformed = writeFile(dir, "malformed.json", "{not json");
    assert.throws(
      () => validateReportFile(malformed, { root: dir }),
      /malformed JSON/,
    );
    assert.throws(
      () => validateReportFile(path.join(dir, "missing.json"), { root: dir }),
      /report file is missing/,
    );
    assert.throws(
      () => validateReportObject({ kind: "unknown" }, "unknown.json"),
      /unknown report kind unknown/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("validator CLI returns usage, validation, and success exit codes", () => {
  const dir = makeTempDir();
  try {
    const noArgs = spawnSync(process.execPath, [validatorPath], {
      encoding: "utf8",
    });
    assert.equal(noArgs.status, 2);
    assert.match(noArgs.stderr, /usage:/);

    const badPlatform = spawnSync(
      process.execPath,
      [validatorPath, "report.json", "--platform", "android"],
      { encoding: "utf8" },
    );
    assert.equal(badPlatform.status, 2);
    assert.match(badPlatform.stderr, /--platform must be linux, macos, or windows/);

    const validFile = writeJson(dir, "hosts-proof.json", hostsProofReport());
    const validRun = spawnSync(
      process.execPath,
      [validatorPath, validFile],
      { encoding: "utf8" },
    );
    assert.equal(validRun.status, 0);
    assert.match(validRun.stdout, /IME reports valid/);

    const invalidFile = writeJson(
      dir,
      "invalid.json",
      { ...hostEngineReport("linux"), checks: 0 },
    );
    const invalidRun = spawnSync(
      process.execPath,
      [validatorPath, invalidFile],
      { encoding: "utf8" },
    );
    assert.equal(invalidRun.status, 1);
    assert.match(invalidRun.stderr, /checks must be a positive integer/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
