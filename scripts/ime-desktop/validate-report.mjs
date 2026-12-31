#!/usr/bin/env node

// Validate deterministic IME reports. Every report must keep deterministic
// seams, compile-link routes, native API probes, and platform smoke evidence
// strictly separate. Builds and probes never pass as native runtime evidence.
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

export const REQUIRED_PLATFORMS = ["macos", "windows", "linux"];
export const REQUIRED_MACOS_SMOKE_MARKERS = [
  "MoUI native IME commit delete passed",
  "MoUI native IME cursor update passed",
  "MoUI native IME scroll anchor passed",
  "MoUI native IME scale DPR anchor passed",
  "MoUI native IME resize anchor passed",
];
export const COMPOSITION_VISUAL_MARKER = "MoUI native IME composition visual passed";
export const FORBIDDEN_MACOS_SMOKE_MARKER = "MoUI native IME runtime failed";
export const REQUIRED_HOSTS_PROOF_TRACES = [
  "start-update-commit",
  "cancel-selection",
  "consecutive-compositions",
  "empty-preedit",
  "caret-around-preedit",
  "caret-selection-preedit",
  "grapheme-bidi",
  "anchor-geometry",
  "anchor-screen-mapping",
  "errors-limits",
  "serialization-diff",
  "raw-trace",
  "availability",
  "raw-and-geometry-errors",
  "normalized-callbacks",
  "dispose",
];
export const REQUIRED_CORE_PROOF_TRACES = [
  "start-update-commit",
  "cancel-selection",
  "consecutive-compositions",
  "empty-preedit",
  "caret-around-preedit",
  "grapheme-and-bidi",
  "anchor",
  "errors-and-limits",
  "serialization-and-diff",
];

const EXPECTED_SYSTEM_LIBRARIES = {
  macos: ["AppKit", "Foundation", "objc", "c++", "c++abi"],
  windows: ["Imm32.lib", "User32.lib", "Kernel32.lib"],
  linux: ["gtk+-3.0", "glib-2.0", "m", "pthread"],
};

const EXPECTED_BUILD_ROUTES = {
  macos: {
    route: "scripts/ime-desktop/build-macos.sh",
    source: "moui_sun_renderer/input/ime/macos/native/macos_ime.mm",
  },
  windows: {
    route: "scripts/ime-desktop/build-windows.ps1",
    source: "moui_sun_renderer/input/ime/windows/native/windows_ime.cpp",
  },
  linux: {
    route: "scripts/ime-desktop/build-linux.sh",
    source: "moui_sun_renderer/input/ime/linux/native/linux_ime.c",
  },
};

function nonEmpty(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function require(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function requirePlatform(report, file, expectedPlatform) {
  require(
    REQUIRED_PLATFORMS.includes(report.platform),
    `${file}: platform must be macos, windows, or linux`,
  );
  if (expectedPlatform) {
    require(
      report.platform === expectedPlatform,
      `${file}: expected platform ${expectedPlatform}, observed ${report.platform}`,
    );
  }
}

function requireFalseClaims(report, file, options = {}) {
  require(
    report.imeCompositionObserved === false ||
      (options.allowObservedComposition === true &&
        report.imeCompositionObserved === true),
    `${file}: imeCompositionObserved must not claim unobserved composition`,
  );
  require(
    report.candidateUiRenderingObserved === false,
    `${file}: candidateUiRenderingObserved must be false`,
  );
  require(
    report.physicalDesktopL3Observed === false,
    `${file}: physicalDesktopL3Observed must be false`,
  );
  require(
    report.fullCrossPlatformParity !== true &&
      report.fullParityClaim !== true &&
      report.crossPlatformParityObserved !== true,
    `${file}: report must not claim full cross-platform parity`,
  );
}

function validateCheckList(checks, expectedCount, file, label, options = {}) {
  require(
    Array.isArray(checks) && checks.length === expectedCount && expectedCount > 0,
    `${file}: ${label} must contain exactly ${expectedCount} checks`,
  );
  const ids = new Set();
  for (const [index, check] of checks.entries()) {
    require(check && typeof check === "object", `${file}: ${label}[${index}] is invalid`);
    require(nonEmpty(check.id), `${file}: ${label}[${index}].id is empty`);
    require(!ids.has(check.id), `${file}: duplicate ${label} id ${check.id}`);
    ids.add(check.id);
    if (options.requireExpectedObserved !== false) {
      require(
        nonEmpty(check.expected) && nonEmpty(check.observed),
        `${file}: ${label}[${index}] must carry expected and observed values`,
      );
    }
    require(
      check.status === "pass",
      `${file}: ${label}[${index}] status must be pass, observed ${check.status}`,
    );
  }
  return ids;
}

function readJson(file, root) {
  const resolved = path.isAbsolute(file) ? file : path.resolve(root, file);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    throw new Error(`report file is missing: ${file}`);
  }
  let text = fs.readFileSync(resolved, "utf8");
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`malformed JSON in ${file}: ${error.message}`);
  }
}

function artifactExists(file, root) {
  const resolved = path.isAbsolute(file) ? file : path.resolve(root, file);
  return fs.existsSync(resolved) && fs.statSync(resolved).isFile();
}

export function validateHostEngineReport(report, file, expectedPlatform) {
  require(report && typeof report === "object", `${file}: report must be an object`);
  require(report.schemaVersion === 1, `${file}: schemaVersion must be 1`);
  require(
    report.kind === "moui-sun-ime-host-engine-test",
    `${file}: unexpected kind ${report.kind}`,
  );
  requirePlatform(report, file, expectedPlatform);
  require(report.engineAvailable === true, `${file}: engineAvailable must be true`);
  require(
    Number.isInteger(report.checks) && report.checks > 0,
    `${file}: checks must be a positive integer`,
  );
  require(report.passed === report.checks, `${file}: passed must equal checks`);
  require(report.failed === 0, `${file}: failed must be 0`);
  requireFalseClaims(report, file);
  require(
    nonEmpty(report.evidenceBoundary) &&
      report.evidenceBoundary.includes("pure-c") &&
      report.evidenceBoundary.includes("not-native-ime-runtime"),
    `${file}: host-engine report must declare a pure-C deterministic boundary`,
  );
  validateCheckList(
    report.checkStatuses,
    report.checks,
    file,
    "checkStatuses",
    { requireExpectedObserved: false },
  );
  for (const [index, check] of report.checkStatuses.entries()) {
    require(
      nonEmpty(check.id) && check.status === "pass",
      `${file}: checkStatuses[${index}] must be a pass with an id`,
    );
  }
  return report;
}

export function validateNativeRuntimeProbeReport(report, file, expectedPlatform) {
  require(report && typeof report === "object", `${file}: report must be an object`);
  require(report.schemaVersion === 1, `${file}: schemaVersion must be 1`);
  require(
    report.kind === "moui-sun-ime-native-runtime-probe",
    `${file}: unexpected kind ${report.kind}`,
  );
  requirePlatform(report, file, expectedPlatform);
  require(
    report.status === "skipped",
    `${file}: native API probe must be skipped, observed ${report.status}`,
  );
  require(
    nonEmpty(report.reason) && report.reason.startsWith("SKIP:"),
    `${file}: native API probe must carry an explicit SKIP: reason`,
  );
  require(
    [0, 1, 2].includes(report.probeCode),
    `${file}: probeCode must be 0, 1, or 2`,
  );
  const expectedApiStatus = {
    0: "portable-fallback",
    1: "available",
    2: "unavailable",
  }[report.probeCode];
  require(
    report.apiStatus === expectedApiStatus,
    `${file}: probeCode ${report.probeCode} requires apiStatus ${expectedApiStatus}, observed ${report.apiStatus}`,
  );
  requireFalseClaims(report, file);
  require(
    nonEmpty(report.evidenceBoundary) &&
      report.evidenceBoundary.includes("native-api-probe-only") &&
      report.evidenceBoundary.includes("not-input-method-session") &&
      report.evidenceBoundary.includes("-candidate-ui-rendering"),
    `${file}: native API probe must declare its probe-only evidence boundary`,
  );
  return report;
}

export function validateCoreProofReport(report, file) {
  require(report && typeof report === "object", `${file}: report must be an object`);
  require(report.schemaVersion === 1, `${file}: schemaVersion must be 1`);
  require(
    report.kind === "moui-sun-ime-core-proof",
    `${file}: unexpected kind ${report.kind}`,
  );
  require(report.status === "passed", `${file}: core proof status must be passed`);
  require(report.imeCompositionObserved === false, `${file}: imeCompositionObserved must be false`);
  require(
    report.candidateUiRenderingObserved === false,
    `${file}: candidateUiRenderingObserved must be false`,
  );
  require(
    report.physicalDesktopL3Observed === false,
    `${file}: physicalDesktopL3Observed must be false`,
  );
  require(
    nonEmpty(report.evidenceBoundary) &&
      report.evidenceBoundary.includes("portable-ime-core-deterministic") &&
      report.evidenceBoundary.includes("not-platform-runtime-observation"),
    `${file}: core proof must declare its portable deterministic boundary`,
  );
  require(report.fullCrossPlatformParity !== true, `${file}: core proof must not claim parity`);
  require(
    report.totals && Number.isInteger(report.totals.checks) && report.totals.checks > 0,
    `${file}: totals.checks must be positive`,
  );
  require(report.totals.passed === report.totals.checks, `${file}: totals.passed must equal totals.checks`);
  require(report.totals.failed === 0, `${file}: totals.failed must be 0`);
  const ids = validateCheckList(report.checks, report.totals.checks, file, "checks");
  for (const traceId of REQUIRED_CORE_PROOF_TRACES) {
    require(ids.has(traceId), `${file}: missing scripted trace check ${traceId}`);
  }
  require(Array.isArray(report.traces), `${file}: traces must be an array`);
  const traceIds = new Set();
  for (const trace of report.traces) {
    require(
      trace && nonEmpty(trace.id) && nonEmpty(trace.output),
      `${file}: every trace must have an id and output`,
    );
    require(!traceIds.has(trace.id), `${file}: duplicate trace ${trace.id}`);
    traceIds.add(trace.id);
  }
  for (const traceId of REQUIRED_CORE_PROOF_TRACES) {
    require(traceIds.has(traceId), `${file}: traces missing ${traceId}`);
  }
  return report;
}

export function validateHostsProofReport(report, file) {
  require(report && typeof report === "object", `${file}: report must be an object`);
  require(report.schemaVersion === 1, `${file}: schemaVersion must be 1`);
  require(
    report.kind === "moui-sun-ime-hosts-proof",
    `${file}: unexpected kind ${report.kind}`,
  );
  require(report.status === "passed", `${file}: hosts proof status must be passed`);
  requireFalseClaims(report, file);
  require(
    nonEmpty(report.evidenceBoundary) &&
      report.evidenceBoundary.includes("deterministic-host-engine-seam") &&
      report.evidenceBoundary.includes("not-native-ime-runtime") &&
      report.evidenceBoundary.includes("L3"),
    `${file}: hosts proof must declare its deterministic seam boundary`,
  );
  require(
    report.totals &&
      Number.isInteger(report.totals.checks) &&
      report.totals.checks > 0 &&
      report.totals.platforms === REQUIRED_PLATFORMS.length,
    `${file}: totals must cover three platforms and positive checks`,
  );
  require(
    Array.isArray(report.platforms) && report.platforms.length === REQUIRED_PLATFORMS.length,
    `${file}: platforms must contain macos, windows, and linux`,
  );
  const seenPlatforms = new Set();
  let sumChecks = 0;
  let sumPassed = 0;
  let sumFailed = 0;
  for (const [index, platform] of report.platforms.entries()) {
    require(
      platform && REQUIRED_PLATFORMS.includes(platform.platform),
      `${file}: platforms[${index}].platform is invalid`,
    );
    require(!seenPlatforms.has(platform.platform), `${file}: duplicate platform ${platform.platform}`);
    seenPlatforms.add(platform.platform);
    require(
      platform.totals &&
        Number.isInteger(platform.totals.checks) &&
        platform.totals.checks > 0 &&
        platform.totals.passed === platform.totals.checks &&
        platform.totals.failed === 0,
      `${file}: ${platform.platform} totals must all pass`,
    );
    const ids = validateCheckList(
      platform.checks,
      platform.totals.checks,
      file,
      `${platform.platform}.checks`,
    );
    for (const traceId of REQUIRED_HOSTS_PROOF_TRACES) {
      require(ids.has(traceId), `${file}: ${platform.platform} missing check ${traceId}`);
    }
    sumChecks += platform.totals.checks;
    sumPassed += platform.totals.passed;
    sumFailed += platform.totals.failed;
  }
  for (const requiredPlatform of REQUIRED_PLATFORMS) {
    require(seenPlatforms.has(requiredPlatform), `${file}: platforms missing ${requiredPlatform}`);
  }
  require(
    report.totals.checks === sumChecks &&
      report.totals.passed === sumPassed &&
      report.totals.failed === sumFailed &&
      report.totals.passed === report.totals.checks &&
      report.totals.failed === 0,
    `${file}: top-level totals must equal the sum of platform totals`,
  );
  return report;
}

export function validateMacosSmokeReport(
  report,
  file,
  root = process.cwd(),
  expectedPlatform = null,
) {
  require(report && typeof report === "object", `${file}: report must be an object`);
  require(report.schemaVersion === 1, `${file}: schemaVersion must be 1`);
  require(
    report.kind === "moui-sun-ime-macos-smoke",
    `${file}: unexpected kind ${report.kind}`,
  );
  requirePlatform(report, file, expectedPlatform);
  require(report.platform === "macos", `${file}: macOS smoke report must target macos`);
  require(
    ["passed", "skipped", "failed"].includes(report.status),
    `${file}: macOS smoke status must be passed, skipped, or failed`,
  );
  require(
    report.candidateUiRenderingObserved === false &&
      report.physicalDesktopL3Observed === false,
    `${file}: macOS smoke must not claim candidate UI rendering or physical-desktop L3`,
  );
  require(
    report.route === "scripts/ime-desktop/run-macos-smoke.mjs" &&
      report.packagePath === "tests/macos_sun_ime_smoke" &&
      report.command === "moon run tests/macos_sun_ime_smoke --target native",
    `${file}: macOS smoke must identify the checked-in smoke route`,
  );
  require(
    typeof report.desktopSessionUnavailable === "boolean",
    `${file}: desktopSessionUnavailable must be a boolean`,
  );
  require(
    nonEmpty(report.logPath) && artifactExists(report.logPath, root),
    `${file}: macOS smoke log is missing`,
  );
  require(
    typeof report.compositionVisualObserved === "boolean",
    `${file}: compositionVisualObserved must be a boolean`,
  );
  require(
    report.nativeImeSmokeObserved === (report.status === "passed"),
    `${file}: nativeImeSmokeObserved must be true only for passed smoke`,
  );
  require(
    report.imeCompositionObserved === report.compositionVisualObserved,
    `${file}: imeCompositionObserved must match compositionVisualObserved`,
  );
  require(
    report.fullCrossPlatformParity !== true &&
      report.fullParityClaim !== true &&
      report.crossPlatformParityObserved !== true,
    `${file}: macOS smoke must not claim full cross-platform parity`,
  );
  require(
    nonEmpty(report.evidenceBoundary) &&
      report.evidenceBoundary.includes("behavior-evidence-not-physical-desktop-L3"),
    `${file}: macOS smoke must declare its behavior-evidence boundary`,
  );
  if (report.status === "failed") {
    throw new Error(`${file}: macOS IME smoke failed: ${report.reason ?? "no reason"}`);
  }
  if (report.status === "skipped") {
    require(
      nonEmpty(report.reason) && report.reason.startsWith("SKIP:"),
      `${file}: skipped macOS smoke must carry an explicit SKIP: reason`,
    );
    require(
      Array.isArray(report.markers) &&
        Array.isArray(report.missingMarkers) &&
        Array.isArray(report.forbiddenMarkers) &&
        Array.isArray(report.observedBehaviorMarkers),
      `${file}: macOS smoke arrays are required`,
    );
    require(
      report.exitCode !== 0 || report.timedOut === true || report.missingMarkers.length > 0,
      `${file}: skipped macOS smoke must record a failed process, timeout, or missing marker`,
    );
    require(
      report.desktopSessionUnavailable === true,
      `${file}: skipped macOS smoke must record desktop session unavailable`,
    );
    require(
      report.nativeImeSmokeObserved === false &&
        report.imeCompositionObserved === false &&
        report.compositionVisualObserved === false,
      `${file}: skipped macOS smoke must not claim observed native IME behavior`,
    );
    return report;
  }
  require(report.exitCode === 0 && report.timedOut === false, `${file}: passed smoke must exit 0 without timeout`);
  require(
    report.desktopSessionUnavailable === false,
    `${file}: passed smoke must not report desktop session unavailable`,
  );
  require(
    Array.isArray(report.markers) &&
      REQUIRED_MACOS_SMOKE_MARKERS.every(marker => report.markers.includes(marker)),
    `${file}: passed smoke must include every required marker`,
  );
  require(
    Array.isArray(report.observedBehaviorMarkers) &&
      REQUIRED_MACOS_SMOKE_MARKERS.every(marker =>
        report.observedBehaviorMarkers.includes(marker),
      ),
    `${file}: passed smoke must record every observed behavior marker`,
  );
  require(
    Array.isArray(report.missingMarkers) && report.missingMarkers.length === 0,
    `${file}: passed smoke must not have missing markers`,
  );
  require(
    Array.isArray(report.forbiddenMarkers) && report.forbiddenMarkers.length === 0,
    `${file}: passed smoke must not contain forbidden markers`,
  );
  require(
    report.imeCompositionObserved ===
      report.observedBehaviorMarkers.includes(COMPOSITION_VISUAL_MARKER),
    `${file}: imeCompositionObserved must reflect the composition visual marker`,
  );
  require(
    report.compositionVisualObserved ===
      report.observedBehaviorMarkers.includes(COMPOSITION_VISUAL_MARKER),
    `${file}: compositionVisualObserved must reflect the composition visual marker`,
  );
  require(
    !report.observedBehaviorMarkers.some(marker => marker.includes(FORBIDDEN_MACOS_SMOKE_MARKER)),
    `${file}: observed behavior markers include a forbidden marker`,
  );
  return report;
}

export function validateDesktopBuildReport(report, file, root, expectedPlatform) {
  require(report && typeof report === "object", `${file}: report must be an object`);
  require(report.schemaVersion === 1, `${file}: schemaVersion must be 1`);
  require(
    report.kind === "moui-sun-ime-desktop-build",
    `${file}: unexpected kind ${report.kind}`,
  );
  requirePlatform(report, file, expectedPlatform);
  const expectedRoute = EXPECTED_BUILD_ROUTES[report.platform];
  require(
    report.route === expectedRoute.route,
    `${file}: route must be ${expectedRoute.route}`,
  );
  requireFalseClaims(report, file);
  require(
    nonEmpty(report.evidenceBoundary) &&
      report.evidenceBoundary.includes("compile-link-and-deterministic-host-engine") &&
      report.evidenceBoundary.includes("not-native-ime-session"),
    `${file}: build report must declare its compile/deterministic boundary`,
  );
  require(
    Array.isArray(report.compile?.systemLibraries) &&
      report.compile.systemLibraries.length ===
        EXPECTED_SYSTEM_LIBRARIES[report.platform].length &&
      report.compile.systemLibraries.every(
        (value, index) =>
          value === EXPECTED_SYSTEM_LIBRARIES[report.platform][index],
      ),
    `${file}: systemLibraries must match ${EXPECTED_SYSTEM_LIBRARIES[report.platform].join(", ")}`,
  );
  require(
    report.compile?.source === expectedRoute.source,
    `${file}: compile.source must be ${expectedRoute.source}`,
  );
  if (report.status === "failed") {
    throw new Error(`${file}: IME build failed: ${report.reason ?? "no reason"}`);
  }
  if (report.status === "skipped") {
    require(
      nonEmpty(report.reason) && report.reason.startsWith("SKIP:"),
      `${file}: skipped build must carry an explicit SKIP: reason`,
    );
    require(
      report.compile?.status === "skipped" &&
        report.compile.compiled === false &&
        report.compile.linked === false &&
        report.compile.archive === "",
      `${file}: skipped build must not claim compile or link`,
    );
    require(
      report.hostEngineTest?.status === "skipped" &&
        report.hostEngineTest.report === "" &&
        report.runtimeProbe?.status === "skipped" &&
        report.runtimeProbe.report === "" &&
        report.runtimeProbe.reason === "SKIP: native IME API runtime probe was not run",
      `${file}: skipped build must not claim a host-engine or native runtime probe`,
    );
    return report;
  }
  require(report.status === "passed", `${file}: build status must be passed or skipped`);
  require(
    report.compile?.status === "passed" &&
      report.compile.compiled === true &&
      report.compile.linked === true,
    `${file}: passed build must compile and link`,
  );
  require(
    nonEmpty(report.compile.archive) && artifactExists(report.compile.archive, root),
    `${file}: passed build archive is missing or empty: ${report.compile.archive}`,
  );
  require(
    nonEmpty(report.compile.log) && artifactExists(report.compile.log, root),
    `${file}: passed build compile log is missing`,
  );
  require(
    report.hostEngineTest?.status === "passed" &&
      nonEmpty(report.hostEngineTest.report) &&
      artifactExists(report.hostEngineTest.report, root),
    `${file}: passed build must carry a host-engine report`,
  );
  require(
    nonEmpty(report.hostEngineTest.log) &&
      artifactExists(report.hostEngineTest.log, root),
    `${file}: passed build must carry a host-engine log`,
  );
  validateHostEngineReport(
    readJson(report.hostEngineTest.report, root),
    report.hostEngineTest.report,
    report.platform,
  );
  require(
    report.runtimeProbe?.status === "skipped" &&
      nonEmpty(report.runtimeProbe.reason) &&
      report.runtimeProbe.reason.startsWith("SKIP:"),
    `${file}: passed build must record the native runtime probe as explicit SKIP`,
  );
  require(
    nonEmpty(report.runtimeProbe.report) &&
      artifactExists(report.runtimeProbe.report, root),
    `${file}: passed build must carry a runtime probe report`,
  );
  require(
    nonEmpty(report.runtimeProbe.log) &&
      artifactExists(report.runtimeProbe.log, root),
    `${file}: passed build must carry a runtime probe log`,
  );
  validateNativeRuntimeProbeReport(
    readJson(report.runtimeProbe.report, root),
    report.runtimeProbe.report,
    report.platform,
  );
  return report;
}

export function validateReportObject(report, file = "<report>", options = {}) {
  const root = options.root ?? process.cwd();
  const expectedPlatform = options.platform ?? null;
  require(report && typeof report === "object", `${file}: report must be an object`);
  const kind = report.kind;
  switch (kind) {
    case "moui-sun-ime-host-engine-test":
      return validateHostEngineReport(report, file, expectedPlatform);
    case "moui-sun-ime-native-runtime-probe":
      return validateNativeRuntimeProbeReport(report, file, expectedPlatform);
    case "moui-sun-ime-core-proof":
      return validateCoreProofReport(report, file);
    case "moui-sun-ime-hosts-proof":
      return validateHostsProofReport(report, file);
    case "moui-sun-ime-macos-smoke":
      return validateMacosSmokeReport(report, file, root, expectedPlatform);
    case "moui-sun-ime-desktop-build":
      return validateDesktopBuildReport(report, file, root, expectedPlatform);
    default:
      throw new Error(`${file}: unknown report kind ${kind}`);
  }
}

export function validateReportFile(file, options = {}) {
  const root = options.root ?? process.cwd();
  const resolved = path.isAbsolute(file) ? file : path.resolve(root, file);
  const report = readJson(resolved, root);
  return validateReportObject(report, file, { root, platform: options.platform ?? null });
}

function main() {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.error(
      "usage: validate-report.mjs <report.json> [...] [--platform linux|macos|windows]",
    );
    process.exit(2);
  }
  let expectedPlatform = null;
  const reportPaths = [];
  for (let index = 0; index < args.length; index++) {
    if (args[index] === "--platform") {
      expectedPlatform = args[++index];
      if (!REQUIRED_PLATFORMS.includes(expectedPlatform)) {
        console.error("--platform must be linux, macos, or windows");
        process.exit(2);
      }
    } else {
      reportPaths.push(args[index]);
    }
  }
  if (reportPaths.length === 0) {
    console.error("no report paths were provided");
    process.exit(2);
  }
  try {
    for (const reportPath of reportPaths) {
      validateReportFile(reportPath, { platform: expectedPlatform });
    }
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
  console.log(`IME reports valid: ${reportPaths.join(", ")}`);
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
const modulePath = fileURLToPath(import.meta.url);
if (invokedPath === modulePath) {
  main();
}
