#!/usr/bin/env node

// Run the existing MoUI fixture smoke (tests/macos_sun_ime_smoke) on macOS and
// record an honest report. Required native AppKit NSTextInputClient behavior
// markers may pass; a runner without a usable desktop session emits an explicit
// SKIP. Candidate UI rendering and physical-desktop L3 are never claimed.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const defaultRepoRoot = resolve(scriptDir, "../..");

export const REQUIRED_MARKERS = [
  "MoUI native IME commit delete passed",
  "MoUI native IME cursor update passed",
  "MoUI native IME scroll anchor passed",
  "MoUI native IME scale DPR anchor passed",
  "MoUI native IME resize anchor passed",
];
export const OPTIONAL_BEHAVIOR_MARKERS = [
  "MoUI native IME candidate anchor passed",
  "MoUI native IME surrounding text passed",
  "MoUI native IME composition visual passed",
];
export const COMPOSITION_VISUAL_MARKER =
  "MoUI native IME composition visual passed";
export const FORBIDDEN_MARKER = "MoUI native IME runtime failed";
export const EVIDENCE_BOUNDARY = "behavior-evidence-not-physical-desktop-L3";

const desktopUnavailable =
  /(windowserver|cgsconnection|cgwindow|unable to (?:open|create).*window|no .*display|gui session|nsapplication.*(?:nil|fail)|not associated with a window server|kcgerror)/i;

function evaluateRun(run, logPath) {
  const output = `${run.stdout ?? ""}${run.stderr ?? ""}`;
  const markers = REQUIRED_MARKERS.filter(marker => output.includes(marker));
  const missingMarkers = REQUIRED_MARKERS.filter(
    marker => !output.includes(marker),
  );
  const forbiddenMarkers = output.includes(FORBIDDEN_MARKER)
    ? [FORBIDDEN_MARKER]
    : [];
  const observedBehaviorMarkers = [
    ...REQUIRED_MARKERS.filter(marker => output.includes(marker)),
    ...OPTIONAL_BEHAVIOR_MARKERS.filter(
      (marker, index) =>
        !REQUIRED_MARKERS.includes(marker) &&
        OPTIONAL_BEHAVIOR_MARKERS.indexOf(marker) === index &&
        output.includes(marker),
    ),
  ];
  const compositionMarkerSeen = output.includes(COMPOSITION_VISUAL_MARKER);
  const timedOut =
    run.timedOut === true || run.error?.code === "ETIMEDOUT";
  const processFailed = timedOut || Boolean(run.error) || run.status !== 0;
  const markerFailed = missingMarkers.length > 0 || forbiddenMarkers.length > 0;
  const desktopUnavailableObserved = desktopUnavailable.test(output);

  let status = "passed";
  let reason =
    "observed required native AppKit NSTextInputClient IME smoke markers; candidate UI rendering, external input-method session, and physical-desktop L3 are not claimed";
  if (processFailed || markerFailed) {
    if (!timedOut && desktopUnavailableObserved) {
      status = "skipped";
      reason =
        `SKIP: macOS runner could not use a desktop session for the AppKit NSTextInputClient IME smoke (exit=${run.status ?? "none"}, signal=${run.signal ?? "none"}, missing=${missingMarkers.join(", ") || "none"}); see ${logPath}`;
    } else {
      status = "failed";
      reason = timedOut
        ? "macOS IME smoke timed out"
        : missingMarkers.length > 0
          ? `macOS IME smoke missing required markers: ${missingMarkers.join(", ")}`
          : forbiddenMarkers.length > 0
            ? `macOS IME smoke emitted forbidden marker: ${forbiddenMarkers.join(", ")}`
            : `macOS IME smoke exited with status ${run.status ?? "none"}`;
    }
  } else if (compositionMarkerSeen === false) {
    reason =
      "observed required native AppKit NSTextInputClient IME smoke markers; composition visual marker was not observed; candidate UI rendering, external input-method session, and physical-desktop L3 are not claimed";
  }

  const passed = status === "passed";
  const compositionVisualObserved =
    passed && output.includes(COMPOSITION_VISUAL_MARKER);
  return {
    status,
    reason,
    exitCode: run.status ?? null,
    signal: run.signal ?? null,
    timedOut,
    markers,
    missingMarkers,
    forbiddenMarkers,
    observedBehaviorMarkers,
    compositionVisualObserved,
    desktopSessionUnavailable: status === "skipped",
    nativeImeSmokeObserved: passed,
    imeCompositionObserved: compositionVisualObserved,
    candidateUiRenderingObserved: false,
    physicalDesktopL3Observed: false,
    output,
  };
}

export function runMacosSmoke(options = {}) {
  const repoRoot = options.repoRoot ?? defaultRepoRoot;
  const outDir = options.outDir ?? resolve(repoRoot, "artifacts/ime-desktop");
  const spawn = options.spawnSync ?? spawnSync;
  const timeout = options.timeoutMs ?? 120_000;
  const printOutput = options.printOutput !== false;
  const hostPlatform = options.hostPlatform ?? process.platform;
  mkdirSync(outDir, { recursive: true });
  const logPath = resolve(outDir, "macos-smoke.log");
  const reportPath = resolve(outDir, "macos-smoke.json");
  const command = ["moon", "run", "tests/macos_sun_ime_smoke", "--target", "native"];
  let evaluated;
  if (hostPlatform !== "darwin") {
    const reason = `SKIP: macOS NSTextInputClient IME smoke requires macOS; current host is ${hostPlatform}`;
    evaluated = {
      status: "skipped",
      reason,
      exitCode: null,
      signal: null,
      timedOut: false,
      markers: [],
      missingMarkers: [...REQUIRED_MARKERS],
      forbiddenMarkers: [],
      observedBehaviorMarkers: [],
      compositionVisualObserved: false,
      desktopSessionUnavailable: true,
      nativeImeSmokeObserved: false,
      imeCompositionObserved: false,
      candidateUiRenderingObserved: false,
      physicalDesktopL3Observed: false,
      output: `${reason}\n`,
    };
  } else {
    const run = spawn(command[0], command.slice(1), {
      cwd: repoRoot,
      encoding: "utf8",
      timeout,
      maxBuffer: 16 * 1024 * 1024,
      env: {
        ...process.env,
        MOUI_PDFIUM_DISABLE_PREBUILD_PDFIUM: "1",
      },
    });
    evaluated = evaluateRun(run, logPath);
  }
  writeFileSync(logPath, evaluated.output);
  if (printOutput) {
    process.stdout.write(evaluated.output);
  }
  const report = {
    schemaVersion: 1,
    kind: "moui-sun-ime-macos-smoke",
    platform: "macos",
    status: evaluated.status,
    reason: evaluated.reason,
    route: "scripts/ime-desktop/run-macos-smoke.mjs",
    packagePath: "tests/macos_sun_ime_smoke",
    command: command.join(" "),
    exitCode: evaluated.exitCode,
    signal: evaluated.signal,
    timedOut: evaluated.timedOut,
    markers: evaluated.markers,
    missingMarkers: evaluated.missingMarkers,
    forbiddenMarkers: evaluated.forbiddenMarkers,
    observedBehaviorMarkers: evaluated.observedBehaviorMarkers,
    compositionVisualObserved: evaluated.compositionVisualObserved,
    desktopSessionUnavailable: evaluated.desktopSessionUnavailable,
    nativeImeSmokeObserved: evaluated.nativeImeSmokeObserved,
    imeCompositionObserved: evaluated.imeCompositionObserved,
    candidateUiRenderingObserved: false,
    physicalDesktopL3Observed: false,
    evidenceBoundary: EVIDENCE_BOUNDARY,
    logPath,
  };
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  return { report, reportPath, logPath };
}

function main() {
  const { report, reportPath, logPath } = runMacosSmoke({ printOutput: true });
  console.log(`macOS IME smoke report: ${reportPath}`);
  console.log(
    `macOS IME smoke: ${report.status}${
      report.exitCode !== null ? ` (exit=${report.exitCode})` : ""
    }${report.timedOut ? " (timed out)" : ""}`,
  );
  if (report.status === "skipped") {
    console.log(report.reason);
    console.log(`log: ${logPath}`);
  }
  if (report.status === "failed") {
    console.log(report.reason);
    console.log(`log: ${logPath}`);
    process.exit(1);
  }
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : "";
const modulePath = fileURLToPath(import.meta.url);
if (invokedPath === modulePath) {
  main();
}
