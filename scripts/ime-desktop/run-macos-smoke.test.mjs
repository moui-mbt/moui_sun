import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  COMPOSITION_VISUAL_MARKER,
  EVIDENCE_BOUNDARY,
  FORBIDDEN_MARKER,
  OPTIONAL_BEHAVIOR_MARKERS,
  REQUIRED_MARKERS,
  runMacosSmoke,
} from "./run-macos-smoke.mjs";
import { validateReportObject } from "./validate-report.mjs";

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "moui-ime-macos-smoke-"));
}

function markerOutput(markers = REQUIRED_MARKERS, extra = "") {
  return `${markers.join("\n")}\n${extra}`;
}

function mockSpawn(output, options = {}) {
  const calls = [];
  const spawn = (command, args, optionsArg) => {
    calls.push({ command, args, options: optionsArg });
    return {
      stdout: output,
      stderr: options.stderr ?? "",
      status: options.status ?? 0,
      signal: options.signal ?? null,
      error: options.error ?? null,
      timedOut: options.timedOut ?? false,
    };
  };
  spawn.calls = calls;
  return spawn;
}

test("required AppKit markers produce an observed pass without composition claims", () => {
  const dir = tempDir();
  try {
    const spawn = mockSpawn(markerOutput());
    const result = runMacosSmoke({
      repoRoot: dir,
      outDir: dir,
      spawnSync: spawn,
      printOutput: false,
      hostPlatform: "darwin",
    });
    const { report } = result;
    assert.equal(report.status, "passed");
    assert.equal(report.nativeImeSmokeObserved, true);
    assert.equal(report.imeCompositionObserved, false);
    assert.equal(report.compositionVisualObserved, false);
    assert.equal(report.candidateUiRenderingObserved, false);
    assert.equal(report.physicalDesktopL3Observed, false);
    assert.equal(report.desktopSessionUnavailable, false);
    assert.equal(report.exitCode, 0);
    assert.equal(report.timedOut, false);
    assert.deepEqual(report.markers, REQUIRED_MARKERS);
    assert.deepEqual(report.missingMarkers, []);
    assert.deepEqual(report.forbiddenMarkers, []);
    assert.deepEqual(report.observedBehaviorMarkers, REQUIRED_MARKERS);
    assert.equal(report.evidenceBoundary, EVIDENCE_BOUNDARY);
    assert.equal(spawn.calls.length, 1);
    assert.equal(spawn.calls[0].command, "moon");
    assert.deepEqual(spawn.calls[0].args, [
      "run",
      "tests/macos_sun_ime_smoke",
      "--target",
      "native",
    ]);
    assert.equal(spawn.calls[0].options.cwd, dir);
    assert.equal(
      spawn.calls[0].options.env.MOUI_PDFIUM_DISABLE_PREBUILD_PDFIUM,
      "1",
    );
    assert.equal(fs.readFileSync(result.logPath, "utf8"), markerOutput());
    const onDisk = JSON.parse(fs.readFileSync(result.reportPath, "utf8"));
    assert.deepEqual(onDisk, report);
    assert.equal(
      validateReportObject(report, result.reportPath, { root: dir }),
      report,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("composition visual marker records behavior evidence and still avoids L3 claims", () => {
  const dir = tempDir();
  try {
    const spawn = mockSpawn(
      markerOutput([...REQUIRED_MARKERS, COMPOSITION_VISUAL_MARKER]),
    );
    const { report } = runMacosSmoke({
      repoRoot: dir,
      outDir: dir,
      spawnSync: spawn,
      printOutput: false,
      hostPlatform: "darwin",
    });
    assert.equal(report.status, "passed");
    assert.equal(report.nativeImeSmokeObserved, true);
    assert.equal(report.compositionVisualObserved, true);
    assert.equal(report.imeCompositionObserved, true);
    assert.equal(report.candidateUiRenderingObserved, false);
    assert.equal(report.physicalDesktopL3Observed, false);
    assert.ok(report.observedBehaviorMarkers.includes(COMPOSITION_VISUAL_MARKER));
    assert.equal(
      validateReportObject(report, "macos-smoke.json", { root: dir }),
      report,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("optional behavior markers are recorded without fabricating missing claims", () => {
  const dir = tempDir();
  try {
    const candidateAnchor = OPTIONAL_BEHAVIOR_MARKERS.find(marker =>
      marker.includes("candidate anchor"),
    );
    const spawn = mockSpawn(markerOutput([...REQUIRED_MARKERS, candidateAnchor]));
    const { report } = runMacosSmoke({
      repoRoot: dir,
      outDir: dir,
      spawnSync: spawn,
      printOutput: false,
      hostPlatform: "darwin",
    });
    assert.equal(report.status, "passed");
    assert.ok(report.observedBehaviorMarkers.includes(candidateAnchor));
    assert.equal(report.compositionVisualObserved, false);
    assert.equal(report.imeCompositionObserved, false);
    assert.equal(report.candidateUiRenderingObserved, false);
    assert.equal(
      validateReportObject(report, "macos-smoke.json", { root: dir }),
      report,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("desktop-unavailable runner output emits explicit SKIP with reason", () => {
  const dir = tempDir();
  try {
    const spawn = mockSpawn(
      "CGWindowListCopyWindowInfo failed: no display server\n",
      { status: 1 },
    );
    const { report, logPath } = runMacosSmoke({
      repoRoot: dir,
      outDir: dir,
      spawnSync: spawn,
      printOutput: false,
      hostPlatform: "darwin",
    });
    assert.equal(report.status, "skipped");
    assert.match(report.reason, /^SKIP:/);
    assert.match(report.reason, /desktop session/);
    assert.equal(report.desktopSessionUnavailable, true);
    assert.equal(report.nativeImeSmokeObserved, false);
    assert.equal(report.imeCompositionObserved, false);
    assert.equal(report.compositionVisualObserved, false);
    assert.equal(report.candidateUiRenderingObserved, false);
    assert.equal(report.physicalDesktopL3Observed, false);
    assert.equal(report.exitCode, 1);
    assert.equal(report.timedOut, false);
    assert.ok(report.missingMarkers.length > 0);
    assert.match(report.reason, new RegExp(logPath.replaceAll("\\", "\\\\")));
    assert.equal(
      validateReportObject(report, "macos-smoke.json", { root: dir }),
      report,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("timed out smoke fails even when desktop-unavailable text is present", () => {
  const dir = tempDir();
  try {
    for (const options of [{ timedOut: true }, { error: { code: "ETIMEDOUT" } }]) {
      const spawn = mockSpawn("no display server", options);
      const { report } = runMacosSmoke({
        repoRoot: dir,
        outDir: dir,
        spawnSync: spawn,
        printOutput: false,
        hostPlatform: "darwin",
      });
      assert.equal(report.status, "failed");
      assert.equal(report.timedOut, true);
      assert.equal(report.desktopSessionUnavailable, false);
      assert.equal(report.nativeImeSmokeObserved, false);
      assert.match(report.reason, /timed out/);
      assert.throws(
        () => validateReportObject(report, "macos-smoke.json", { root: dir }),
        /timed out/,
      );
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("missing required markers or forbidden markers fail without claiming observation", () => {
  const dir = tempDir();
  try {
    const missing = REQUIRED_MARKERS[REQUIRED_MARKERS.length - 1];
    const partial = mockSpawn(
      markerOutput(REQUIRED_MARKERS.slice(0, -1)),
    );
    const partialResult = runMacosSmoke({
      repoRoot: dir,
      outDir: dir,
      spawnSync: partial,
      printOutput: false,
      hostPlatform: "darwin",
    });
    assert.equal(partialResult.report.status, "failed");
    assert.deepEqual(partialResult.report.missingMarkers, [missing]);
    assert.equal(partialResult.report.nativeImeSmokeObserved, false);
    assert.equal(partialResult.report.imeCompositionObserved, false);
    assert.match(partialResult.report.reason, new RegExp(missing));
    assert.throws(
      () =>
        validateReportObject(partialResult.report, "macos-smoke.json", {
          root: dir,
        }),
      /missing required markers/,
    );

    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const forbidden = mockSpawn(
      markerOutput([...REQUIRED_MARKERS, COMPOSITION_VISUAL_MARKER], FORBIDDEN_MARKER),
    );
    const forbiddenResult = runMacosSmoke({
      repoRoot: dir,
      outDir: dir,
      spawnSync: forbidden,
      printOutput: false,
      hostPlatform: "darwin",
    });
    assert.equal(forbiddenResult.report.status, "failed");
    assert.deepEqual(forbiddenResult.report.forbiddenMarkers, [FORBIDDEN_MARKER]);
    assert.equal(forbiddenResult.report.nativeImeSmokeObserved, false);
    assert.equal(forbiddenResult.report.compositionVisualObserved, false);
    assert.equal(forbiddenResult.report.imeCompositionObserved, false);
    assert.match(forbiddenResult.report.reason, /forbidden marker/);
    assert.throws(
      () =>
        validateReportObject(forbiddenResult.report, "macos-smoke.json", {
          root: dir,
        }),
      /forbidden marker/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("non-zero exit without desktop-unavailable evidence fails honestly", () => {
  const dir = tempDir();
  try {
    const spawn = mockSpawn(markerOutput(), { status: 7 });
    const { report } = runMacosSmoke({
      repoRoot: dir,
      outDir: dir,
      spawnSync: spawn,
      printOutput: false,
      hostPlatform: "darwin",
    });
    assert.equal(report.status, "failed");
    assert.equal(report.desktopSessionUnavailable, false);
    assert.equal(report.exitCode, 7);
    assert.equal(report.nativeImeSmokeObserved, false);
    assert.match(report.reason, /exited with status 7/);
    assert.throws(
      () => validateReportObject(report, "macos-smoke.json", { root: dir }),
      /IME smoke failed/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("successful markers plus incidental window server text still passes", () => {
  const dir = tempDir();
  try {
    const spawn = mockSpawn(
      markerOutput(
        REQUIRED_MARKERS,
        "warning: CGWindowListCopyWindowInfo returned no windows\n",
      ),
    );
    const { report } = runMacosSmoke({
      repoRoot: dir,
      outDir: dir,
      spawnSync: spawn,
      printOutput: false,
      hostPlatform: "darwin",
    });
    assert.equal(report.status, "passed");
    assert.equal(report.desktopSessionUnavailable, false);
    assert.equal(
      validateReportObject(report, "macos-smoke.json", { root: dir }),
      report,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("non-Darwin hosts explicitly SKIP the macOS smoke without spawning", () => {
  const dir = tempDir();
  try {
    const spawn = mockSpawn(markerOutput());
    const result = runMacosSmoke({
      repoRoot: dir,
      outDir: dir,
      spawnSync: spawn,
      printOutput: false,
      hostPlatform: "linux",
    });
    assert.equal(spawn.calls.length, 0);
    assert.equal(result.report.status, "skipped");
    assert.match(result.report.reason, /^SKIP:/);
    assert.match(result.report.reason, /requires macOS/);
    assert.match(result.report.reason, /current host is linux/);
    assert.equal(result.report.desktopSessionUnavailable, true);
    assert.equal(result.report.nativeImeSmokeObserved, false);
    assert.equal(result.report.imeCompositionObserved, false);
    assert.equal(result.report.compositionVisualObserved, false);
    assert.equal(result.report.candidateUiRenderingObserved, false);
    assert.equal(result.report.physicalDesktopL3Observed, false);
    assert.equal(result.report.exitCode, null);
    assert.equal(result.report.timedOut, false);
    assert.deepEqual(result.report.missingMarkers, REQUIRED_MARKERS);
    assert.match(fs.readFileSync(result.logPath, "utf8"), /^SKIP:/);
    assert.equal(
      validateReportObject(result.report, result.reportPath, { root: dir }),
      result.report,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
