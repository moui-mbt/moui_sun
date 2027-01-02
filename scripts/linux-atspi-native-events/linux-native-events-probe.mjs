#!/usr/bin/env node

import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { spawnSync as nodeSpawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  CHECKSUM_ALGORITHM,
  CLEAR_BOUNDARY_FLAGS,
  COMMAND,
  DBUS_WRAPPER,
  EVIDENCE_BOUNDARY,
  EXPECTED_CANONICAL_FACTS,
  REQUIRED_BOUNDARY_FLAGS,
  REQUIRED_RUNS,
  SKIP_BOUNDARY,
  SUMMARY_KIND,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  XVFB_SCREEN,
  XVFB_WRAPPER,
  factsChecksum,
  observationChecksum,
} from "./report-schema.mjs";
import {
  compareCanonicalFactsAcrossReports,
  compareNativeEventsReports,
  validateNativeEventsReport,
  validateNativeEventsSummary,
} from "./validate-report.mjs";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptDir, "../..");
const wrapperCommand = [
  "xvfb-run",
  "-a",
  "-s",
  `-screen 0 ${XVFB_SCREEN}`,
  "dbus-run-session",
  "--",
  "python3",
  "scripts/linux-atspi-native-events/session.py",
  "--result",
  "<session-result.json>",
];
const requiredTools = [
  "moon",
  "cc",
  "pkg-config",
  "xvfb-run",
  "dbus-run-session",
  "python3",
  "dpkg-query",
];
const isRecord = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const sleepMs = milliseconds =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);

function writeJson(path, payload) {
  writeFileSync(path, `${JSON.stringify(payload, null, 2)}\n`);
}

function readJson(path) {
  const text = readFileSync(path, "utf8");
  return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
}

function outputOf(run) {
  return `${run.stdout ?? ""}${run.stderr ?? ""}`;
}

function spawnErrorText(run) {
  if (!run.error) {
    return "";
  }
  if (typeof run.error === "string") {
    return run.error;
  }
  return run.error.message ?? run.error.code ?? String(run.error);
}

function clampText(text, limit = 2400) {
  const normalized = String(text ?? "").trim();
  return normalized.length <= limit
    ? normalized
    : `${normalized.slice(0, limit)}...[truncated]`;
}

function runSpawn(spawn, command, args, options) {
  try {
    return (
      spawn(command, args, options) ?? {
        stdout: "",
        stderr: "",
        status: null,
        signal: null,
        error: { code: "ESPAWNNULL" },
      }
    );
  } catch (error) {
    return {
      stdout: "",
      stderr: "",
      status: null,
      signal: null,
      error,
    };
  }
}

function skipReason(reason) {
  return `SKIP: ${reason}`;
}

function preflight({ repoRootPath = repoRoot, spawnSync, timeoutMs = 60_000 }) {
  if (process.platform !== "linux") {
    return {
      ok: false,
      stage: "platform",
      reason: skipReason(
        `Sun Linux native AT-SPI event probe requires Linux; current host is ${process.platform}`,
      ),
    };
  }
  for (const relative of [
    "scripts/linux-atspi-native-events/bus_helper.py",
    "scripts/linux-atspi-native-events/listener.py",
    "scripts/linux-atspi-native-events/session.py",
    "tests/linux_atspi_native_events/moon.pkg",
    "tests/linux_atspi_native_events/main.mbt",
  ]) {
    if (!existsSync(resolve(repoRootPath, relative))) {
      return {
        ok: false,
        stage: "tooling",
        reason: skipReason(`required native-events source/helper is missing: ${relative}`),
      };
    }
  }
  const tools = runSpawn(
    spawnSync,
    "sh",
    [
      "-c",
      `for tool in ${requiredTools.join(" ")}; do command -v "$tool" >/dev/null 2>&1 || { echo missing:$tool >&2; exit 1; }; done`,
    ],
    {
      cwd: repoRootPath,
      encoding: "utf8",
      timeout: Math.min(timeoutMs, 5000),
    },
  );
  if (tools.error || tools.status !== 0) {
    return {
      ok: false,
      stage: "tooling",
      reason: skipReason(
        `required Linux tools are unavailable (exit=${tools.status ?? "none"}): ${clampText(
          outputOf(tools) || spawnErrorText(tools),
        )}`,
      ),
    };
  }

  const giCheck = runSpawn(
    spawnSync,
    "python3",
    [
      "-c",
      [
        "import gi",
        "gi.require_version('Gtk', '3.0')",
        "gi.require_version('Atspi', '2.0')",
        "gi.require_version('Gio', '2.0')",
        "from gi.repository import Gtk, Atspi, Gio",
        "print('GI_GTK3_ATSPI2_GIO_OK')",
      ].join("; "),
    ],
    {
      cwd: repoRootPath,
      encoding: "utf8",
      timeout: Math.min(timeoutMs, 5000),
      maxBuffer: 1024 * 1024,
    },
  );
  if (
    giCheck.error ||
    giCheck.status !== 0 ||
    !String(giCheck.stdout ?? "").includes("GI_GTK3_ATSPI2_GIO_OK")
  ) {
    return {
      ok: false,
      stage: "tooling",
      reason: skipReason(
        `GI Gtk 3.0 / Atspi 2.0 / Gio 2.0 tooling is unavailable (exit=${
          giCheck.status ?? "none"
        }): ${clampText(outputOf(giCheck) || spawnErrorText(giCheck))}`,
      ),
    };
  }
  const atspiPkg = runSpawn(
    spawnSync,
    "pkg-config",
    ["--exists", "atspi-2", "glib-2.0", "dbus-1"],
    {
      cwd: repoRootPath,
      encoding: "utf8",
      timeout: Math.min(timeoutMs, 5000),
    },
  );
  if (atspiPkg.error || atspiPkg.status !== 0) {
    return {
      ok: false,
      stage: "tooling",
      reason: skipReason(
        `Linux AT-SPI2 development headers/libraries are unavailable (pkg-config exit=${
          atspiPkg.status ?? "none"
        }): ${clampText(outputOf(atspiPkg) || spawnErrorText(atspiPkg))}`,
      ),
    };
  }

  const moonVersionRun = runSpawn(
    spawnSync,
    "moon",
    ["--version"],
    { cwd: repoRootPath, encoding: "utf8", timeout: Math.min(timeoutMs, 5000) },
  );
  const moonVersion = String(moonVersionRun.stdout ?? "").trim();
  if (moonVersionRun.error || moonVersionRun.status !== 0 || !moonVersion) {
    return {
      ok: false,
      stage: "tooling",
      reason: skipReason(
        `MoonBit runtime version is unavailable: ${clampText(
          outputOf(moonVersionRun) || spawnErrorText(moonVersionRun) || "empty output",
        )}`,
      ),
    };
  }

  const xvfbVersionRun = runSpawn(
    spawnSync,
    "dpkg-query",
    ["-W", "-f=${Version}", "xvfb"],
    { cwd: repoRootPath, encoding: "utf8", timeout: Math.min(timeoutMs, 5000) },
  );
  const xvfbVersion = String(xvfbVersionRun.stdout ?? "").trim();
  if (xvfbVersionRun.error || xvfbVersionRun.status !== 0 || !xvfbVersion) {
    return {
      ok: false,
      stage: "tooling",
      reason: skipReason(
        `Xvfb package version could not be recorded truthfully: ${clampText(
          outputOf(xvfbVersionRun) || spawnErrorText(xvfbVersionRun),
        )}`,
      ),
    };
  }
  const dbusVersionRun = runSpawn(
    spawnSync,
    "dbus-run-session",
    ["--version"],
    { cwd: repoRootPath, encoding: "utf8", timeout: Math.min(timeoutMs, 5000) },
  );
  const dbusVersionOutput = String(outputOf(dbusVersionRun)).trim();
  const firstLine = dbusVersionOutput.split(/\r?\n/, 1)[0] ?? "";
  const dbusMatch = firstLine.match(/\b\d+\.\d+(?:\.\d+)?\b/);
  const dbusVersion = dbusMatch ? dbusMatch[0] : firstLine.trim();
  if (dbusVersionRun.error || dbusVersionRun.status !== 0 || !dbusVersion) {
    return {
      ok: false,
      stage: "tooling",
      reason: skipReason(
        `dbus-run-session version could not be recorded truthfully: ${clampText(
          outputOf(dbusVersionRun) || spawnErrorText(dbusVersionRun),
        )}`,
      ),
    };
  }

  const build = runSpawn(
    spawnSync,
    "moon",
    [
      "build",
      "tests/linux_atspi_native_events",
      "--target",
      "native",
      "--output-json",
    ],
    {
      cwd: repoRootPath,
      encoding: "utf8",
      timeout: timeoutMs,
      maxBuffer: 32 * 1024 * 1024,
    },
  );
  if (build.error || build.status !== 0) {
    return {
      ok: false,
      failed: true,
      stage: null,
      reason: `MoonBit Linux native events probe build failed (exit=${
        build.status ?? "none"
      }): ${clampText(outputOf(build) || spawnErrorText(build))}`,
    };
  }
  let binaryPath = null;
  for (const line of String(build.stdout ?? "").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{")) {
      continue;
    }
    try {
      const artifact = JSON.parse(trimmed);
      if (
        artifact.$message_type === "artifact" &&
        artifact.target_backend === "native" &&
        typeof artifact.path === "string" &&
        existsSync(artifact.path)
      ) {
        binaryPath = artifact.path;
      }
    } catch {
      // Continue scanning output lines for the artifact JSON.
    }
  }
  if (!binaryPath) {
    return {
      ok: false,
      failed: true,
      stage: null,
      reason: `MoonBit build did not report a native artifact path: ${clampText(
        outputOf(build),
      )}`,
    };
  }
  return {
    ok: true,
    moonVersion,
    xvfbVersion,
    dbusVersion,
    binaryPath,
  };
}

function scanRuntimeProcesses(runtimeDir) {
  if (!runtimeDir) {
    return [];
  }
  const victims = [];
  let entries = [];
  try {
    entries = readdirSync("/proc");
  } catch {
    return [];
  }
  for (const entry of entries) {
    if (!/^\d+$/.test(entry)) {
      continue;
    }
    const pid = Number(entry);
    if (pid === process.pid || pid === process.ppid) {
      continue;
    }
    let environ = "";
    let cmdline = "";
    try {
      environ = readFileSync(`/proc/${pid}/environ`, "utf8");
    } catch {
      // Process may have exited.
    }
    try {
      cmdline = readFileSync(`/proc/${pid}/cmdline`, "utf8");
    } catch {
      // Process may have exited.
    }
    const environmentEntries = environ.split("\0");
    if (
      environmentEntries.includes(`XDG_RUNTIME_DIR=${runtimeDir}`) ||
      environmentEntries.includes(`MOUI_NATIVE_EVENTS_RUNTIME_DIR=${runtimeDir}`) ||
      cmdline.includes(runtimeDir)
    ) {
      victims.push(pid);
    }
  }
  return victims.sort((left, right) => left - right);
}

function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}

function cleanupRuntime(runtimeDir) {
  const killedPids = [];
  let leftovers = scanRuntimeProcesses(runtimeDir);
  for (const pid of leftovers) {
    try {
      process.kill(pid, "SIGTERM");
      killedPids.push(pid);
    } catch (error) {
      if (error?.code !== "ESRCH") {
        killedPids.push(pid);
      }
    }
  }
  const deadline = Date.now() + 1200;
  while (leftovers.some(pidAlive) && Date.now() < deadline) {
    sleepMs(40);
  }
  leftovers = leftovers.filter(pidAlive);
  for (const pid of leftovers) {
    try {
      process.kill(pid, "SIGKILL");
      killedPids.push(pid);
    } catch {
      // Ignore processes that exited between checks.
    }
  }
  if (leftovers.length > 0) {
    sleepMs(120);
  }
  let runtimeRemoved = false;
  let runtimeRemoveError = null;
  try {
    rmSync(runtimeDir, { recursive: true, force: true });
    runtimeRemoved = !existsSync(runtimeDir);
  } catch (error) {
    runtimeRemoveError = error.message;
  }
  return {
    killedPids: [...new Set(killedPids)].sort((left, right) => left - right),
    leftoverPidsAfterExit: leftovers.filter(pidAlive),
    runtimeRemoved,
    runtimeRemoveError,
  };
}

function copySessionLogs(runtimeDir, outputDir, label, sessionResult, wrapperOutput) {
  mkdirSync(outputDir, { recursive: true });
  const files = [
    ["helper.log", "helper.log"],
    ["listener.log", "listener.log"],
    ["probe.stdout.log", "probe.stdout.log"],
    ["probe.stderr.log", "probe.stderr.log"],
    ["session-result.json", "session-result.json"],
  ];
  for (const [sourceName, targetName] of files) {
    const sourcePath = join(runtimeDir, sourceName);
    if (existsSync(sourcePath)) {
      writeFileSync(join(outputDir, targetName), readFileSync(sourcePath));
    }
  }
  writeFileSync(join(outputDir, "wrapper.log"), wrapperOutput);
  if (sessionResult) {
    writeJson(join(outputDir, "session-summary.json"), {
      status: sessionResult.status,
      stage: sessionResult.stage,
      reason: sessionResult.reason,
      cleanup: sessionResult.cleanup,
    });
  } else {
    writeFileSync(join(outputDir, "session-summary.json"), "null\n");
  }
  writeFileSync(
    join(outputDir, "run-label.txt"),
    `${label}\nwrapper=${XVFB_WRAPPER} ${DBUS_WRAPPER}\n`,
  );
}

export function createSkippedReport({
  runId,
  generatedAt,
  stage,
  reason,
}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    status: "skipped",
    evidenceBoundary: SKIP_BOUNDARY,
    generatedAt,
    runId,
    stage,
    reason,
    command: COMMAND,
    environment: null,
    observation: null,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksum: null,
    claims: CLEAR_BOUNDARY_FLAGS,
  };
}

export function createFailedReport({
  runId,
  generatedAt,
  reason,
}) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    status: "failed",
    evidenceBoundary: null,
    generatedAt,
    runId,
    stage: null,
    reason,
    command: COMMAND,
    environment: null,
    observation: null,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksum: null,
    claims: CLEAR_BOUNDARY_FLAGS,
  };
}

function normalizeReportEnvironment(sessionEnvironment, preflight, cleanup) {
  const environment = structuredClone(sessionEnvironment);
  environment.xvfb.wrapper = "xvfb-run";
  environment.xvfb.version = preflight.xvfbVersion;
  environment.xvfb.screen = XVFB_SCREEN;
  environment.xvfb.private = true;
  environment.dbus.wrapper = DBUS_WRAPPER;
  environment.dbus.version = preflight.dbusVersion;
  environment.runtime.removedAfterRun = cleanup.runtimeRemoved;
  environment.runtime.leftoverPidsAfterExit = cleanup.leftoverPidsAfterExit;
  environment.cleanup.complete =
    environment.cleanup.complete === true &&
    cleanup.leftoverPidsAfterExit.length === 0;
  environment.cleanup.cleanupComplete =
    environment.cleanup.cleanupComplete === true &&
    cleanup.leftoverPidsAfterExit.length === 0;
  environment.cleanup.killedPids = [
    ...new Set([
      ...(environment.cleanup.killedPids ?? []),
      ...cleanup.killedPids,
    ]),
  ].sort((left, right) => left - right);
  environment.cleanup.sessionLeftoverPids =
    environment.cleanup.sessionLeftoverPids ?? [];
  return environment;
}

export function reportFromSessionResult({
  sessionResult,
  runId,
  generatedAt,
  preflight,
  cleanup,
  wrapperFailed,
  wrapperReason,
}) {
  if (!isRecord(sessionResult)) {
    return createFailedReport({
      runId,
      generatedAt,
      reason: wrapperReason ?? "session result JSON is missing or malformed",
    });
  }
  const status = sessionResult.status;
  if (status === "passed") {
    if (wrapperFailed) {
      return createFailedReport({
        runId,
        generatedAt,
        reason: `session reported passed but wrapper failed: ${wrapperReason}`,
      });
    }
    if (
      !cleanup.runtimeRemoved ||
      cleanup.leftoverPidsAfterExit.length !== 0 ||
      sessionResult.cleanup?.complete !== true
    ) {
      return createFailedReport({
        runId,
        generatedAt,
        reason:
          "private-session cleanup was incomplete after passed session " +
          `(runtimeRemoved=${cleanup.runtimeRemoved}, leftover=${
            cleanup.leftoverPidsAfterExit.join(",") || "none"
          })`,
      });
    }
    if (!isRecord(sessionResult.observation) || !isRecord(sessionResult.sessionEnvironment)) {
      return createFailedReport({
        runId,
        generatedAt,
        reason:
          "session reported passed without complete observation/environment evidence",
      });
    }
    const observation = sessionResult.observation;
    const environment = normalizeReportEnvironment(
      sessionResult.sessionEnvironment,
      preflight,
      cleanup,
    );
    const report = {
      schemaVersion: REPORT_SCHEMA_VERSION,
      kind: REPORT_KIND,
      status: "passed",
      evidenceBoundary: EVIDENCE_BOUNDARY,
      generatedAt,
      runId,
      stage: null,
      reason:
        typeof sessionResult.reason === "string" && sessionResult.reason.trim()
          ? sessionResult.reason
          : "separate listener observed required Sun adapter events",
      command: COMMAND,
      environment,
      observation,
      checksumAlgorithm: CHECKSUM_ALGORITHM,
      checksum: observationChecksum(observation),
      claims: REQUIRED_BOUNDARY_FLAGS,
    };
    return report;
  }
  if (status === "skipped") {
    if (wrapperFailed) {
      return createFailedReport({
        runId,
        generatedAt,
        reason: `session reported skipped but wrapper failed: ${wrapperReason}`,
      });
    }
    if (
      typeof sessionResult.reason !== "string" ||
      !sessionResult.reason.startsWith("SKIP:")
    ) {
      return createFailedReport({
        runId,
        generatedAt,
        reason: "session reported skipped without an explicit SKIP: reason",
      });
    }
    return createSkippedReport({
      runId,
      generatedAt,
      stage: sessionResult.stage,
      reason: sessionResult.reason,
    });
  }
  if (status === "failed") {
    return createFailedReport({
      runId,
      generatedAt,
      reason:
        typeof sessionResult.reason === "string" && sessionResult.reason.trim()
          ? sessionResult.reason
          : "session reported failed without a reason",
    });
  }
  return createFailedReport({
    runId,
    generatedAt,
    reason: `session reported malformed status ${JSON.stringify(status)}`,
  });
}

function ensureValidReport(report) {
  const validation = validateNativeEventsReport(report);
  if (validation.valid) {
    return { report, errors: [] };
  }
  const reason =
    report.status === "failed" && report.reason.trim()
      ? `${report.reason}; report validation: ${validation.errors.join("; ")}`
      : `report validation failed: ${validation.errors.join("; ")}`;
  return {
    report: createFailedReport({
      runId: report.runId,
      generatedAt: report.generatedAt,
      reason,
    }),
    errors: validation.errors,
  };
}

export function buildSummary({
  reports,
  generatedAt,
}) {
  const [first, second] = reports;
  if (first.status === "passed" && second.status === "passed") {
    const comparison = compareNativeEventsReports(first, second, "report/repeat");
    if (comparison.valid) {
      const canonicalChecksum = factsChecksum(EXPECTED_CANONICAL_FACTS);
      return {
        schemaVersion: REPORT_SCHEMA_VERSION,
        kind: SUMMARY_KIND,
        status: "passed",
        evidenceBoundary: EVIDENCE_BOUNDARY,
        generatedAt,
        reports: ["report.json", "repeat-report.json"],
        repeatCount: REQUIRED_RUNS,
        repeatIdentity: true,
        checksumAlgorithm: CHECKSUM_ALGORITHM,
        checksum: canonicalChecksum,
        reportChecksum: first.checksum,
        repeatChecksum: second.checksum,
        reason:
          "two private sessions observed identical canonical normalized delivered-event facts",
        claims: REQUIRED_BOUNDARY_FLAGS,
      };
    }
    return {
      schemaVersion: REPORT_SCHEMA_VERSION,
      kind: SUMMARY_KIND,
      status: "failed",
      evidenceBoundary: null,
      generatedAt,
      reports: ["report.json", "repeat-report.json"],
      repeatCount: REQUIRED_RUNS,
      repeatIdentity: false,
      checksumAlgorithm: CHECKSUM_ALGORITHM,
      checksum: null,
      reportChecksum: null,
      repeatChecksum: null,
      reason: `repeat sessions reported passed but canonical facts differ or are malformed: ${comparison.errors.join("; ")}`,
      claims: CLEAR_BOUNDARY_FLAGS,
    };
  }
  if (first.status === "skipped" && second.status === "skipped") {
    const comparison = compareNativeEventsReports(first, second, "report/repeat");
    if (comparison.valid) {
      return {
        schemaVersion: REPORT_SCHEMA_VERSION,
        kind: SUMMARY_KIND,
        status: "skipped",
        evidenceBoundary: SKIP_BOUNDARY,
        generatedAt,
        reports: ["report.json", "repeat-report.json"],
        repeatCount: REQUIRED_RUNS,
        repeatIdentity: true,
        checksumAlgorithm: CHECKSUM_ALGORITHM,
        checksum: null,
        reportChecksum: null,
        repeatChecksum: null,
        reason: first.reason,
        claims: CLEAR_BOUNDARY_FLAGS,
      };
    }
    return {
      schemaVersion: REPORT_SCHEMA_VERSION,
      kind: SUMMARY_KIND,
      status: "failed",
      evidenceBoundary: null,
      generatedAt,
      reports: ["report.json", "repeat-report.json"],
      repeatCount: REQUIRED_RUNS,
      repeatIdentity: false,
      checksumAlgorithm: CHECKSUM_ALGORITHM,
      checksum: null,
      reportChecksum: null,
      repeatChecksum: null,
      reason: `repeat skipped reasons are contradictory: ${comparison.errors.join("; ")}`,
      claims: CLEAR_BOUNDARY_FLAGS,
    };
  }
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: SUMMARY_KIND,
    status: "failed",
    evidenceBoundary: null,
    generatedAt,
    reports: ["report.json", "repeat-report.json"],
    repeatCount: REQUIRED_RUNS,
    repeatIdentity: false,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksum: null,
    reportChecksum: null,
    repeatChecksum: null,
    reason: `repeat statuses are mixed or failed (run1=${first.status}, run2=${second.status})`,
    claims: CLEAR_BOUNDARY_FLAGS,
  };
}

function runPrivateSession({
  preflightResult,
  runIndex,
  outputDir,
  timeoutMs,
  spawnSync,
}) {
  const label = `run-${runIndex}`;
  const runtimeDir = mkdtempSync(join(tmpdir(), "moui-linux-native-events-"));
  chmodSync(runtimeDir, 0o700);
  const resultPath = join(runtimeDir, "session-result.json");
  const args = wrapperCommand.map(argument =>
    argument === "<session-result.json>" ? resultPath : argument,
  );
  const env = {
    ...process.env,
    XDG_RUNTIME_DIR: runtimeDir,
    MOUI_NATIVE_EVENTS_RUNTIME_DIR: runtimeDir,
    MOUI_LINUX_NATIVE_PROBE: preflightResult.binaryPath,
    MOUI_NATIVE_EVENTS_XVFB_SCREEN: XVFB_SCREEN,
    MOUI_NATIVE_EVENTS_XVFB_VERSION: preflightResult.xvfbVersion,
    MOUI_NATIVE_EVENTS_DBUS_VERSION: preflightResult.dbusVersion,
    MOUI_NATIVE_EVENTS_PARENT_SESSION_BUS_ADDRESS:
      process.env.DBUS_SESSION_BUS_ADDRESS ?? "",
    PYTHONUNBUFFERED: "1",
    NO_AT_BRIDGE: "0",
    GIO_USE_VFS: "local",
  };
  const run = runSpawn(spawnSync, wrapperCommand[0], args, {
    cwd: repoRoot,
    env,
    encoding: "utf8",
    timeout: timeoutMs,
    maxBuffer: 32 * 1024 * 1024,
  });
  const timedOut =
    run.timedOut === true || run.error?.code === "ETIMEDOUT";
  const wrapperFailed =
    timedOut || Boolean(run.error) || run.status !== 0;
  const wrapperOutput = outputOf(run);
  const wrapperReason = timedOut
    ? `private-session wrapper timed out after ${timeoutMs}ms`
    : run.error
      ? `private-session wrapper failed to launch: ${spawnErrorText(run)}`
      : `private-session wrapper exited (exit=${
          run.status ?? "none"
        }, signal=${run.signal ?? "none"}): ${clampText(wrapperOutput)}`;

  let sessionResult = null;
  let parseError = null;
  if (existsSync(resultPath)) {
    try {
      sessionResult = readJson(resultPath);
      if (!isRecord(sessionResult)) {
        parseError = "session result JSON is not an object";
        sessionResult = null;
      }
    } catch (error) {
      parseError = `session result JSON could not be parsed: ${error.message}`;
    }
  }
  copySessionLogs(
    runtimeDir,
    join(outputDir, label),
    label,
    sessionResult,
    wrapperOutput,
  );
  const cleanup = cleanupRuntime(runtimeDir);
  if (sessionResult === null) {
    return {
      report: createFailedReport({
        runId: label,
        generatedAt: new Date().toISOString(),
        reason: parseError ?? wrapperReason,
      }),
      cleanup,
      sessionResult,
    };
  }
  const rawReport = reportFromSessionResult({
    sessionResult,
    runId: label,
    generatedAt: new Date().toISOString(),
    preflight: preflightResult,
    cleanup,
    wrapperFailed,
    wrapperReason,
  });
  const validated = ensureValidReport(rawReport);
  return { report: validated.report, cleanup, sessionResult };
}

function writePreflightOutcome(outDir, result, generatedAt) {
  mkdirSync(outDir, { recursive: true });
  const reports = [
    result.failed
      ? createFailedReport({
          runId: "run-1",
          generatedAt,
          reason: result.reason,
        })
      : createSkippedReport({
          runId: "run-1",
          generatedAt,
          stage: result.stage,
          reason: result.reason,
        }),
    result.failed
      ? createFailedReport({
          runId: "run-2",
          generatedAt,
          reason: result.reason,
        })
      : createSkippedReport({
          runId: "run-2",
          generatedAt,
          stage: result.stage,
          reason: result.reason,
        }),
  ];
  const summary = buildSummary({ reports, generatedAt });
  writeJson(join(outDir, "report.json"), reports[0]);
  writeJson(join(outDir, "repeat-report.json"), reports[1]);
  writeJson(join(outDir, "summary.json"), summary);
  writeFileSync(join(outDir, "preflight.log"), `${result.reason}\n`);
  return { reports, summary };
}

function parseCli(argv) {
  let outDir = resolve(repoRoot, "artifacts/linux-atspi-native-events");
  let timeoutMs = 90_000;
  for (let index = 0; index < argv.length; index++) {
    const flag = argv[index];
    if (flag === "--out") {
      outDir = resolve(argv[index + 1]);
      index += 1;
    } else if (flag === "--timeout-ms") {
      timeoutMs = Number(argv[index + 1]);
      if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
        throw new Error("--timeout-ms must be a positive number");
      }
      index += 1;
    } else {
      throw new Error(`unknown option ${flag}`);
    }
  }
  return { outDir, timeoutMs };
}

export function orchestrate({
  outDir = resolve(repoRoot, "artifacts/linux-atspi-native-events"),
  timeoutMs = 90_000,
  spawnSync = nodeSpawnSync,
} = {}) {
  const generatedAt = new Date().toISOString();
  const preflightResult = preflight({ spawnSync, timeoutMs });
  if (!preflightResult.ok) {
    mkdirSync(outDir, { recursive: true });
    return {
      ...writePreflightOutcome(outDir, preflightResult, generatedAt),
      outDir,
      exitCode: preflightResult.failed ? 1 : 0,
    };
  }
  mkdirSync(outDir, { recursive: true });
  const reports = [];
  for (let runIndex = 1; runIndex <= REQUIRED_RUNS; runIndex++) {
    const result = runPrivateSession({
      preflightResult,
      runIndex,
      outputDir: outDir,
      timeoutMs,
      spawnSync,
    });
    reports.push(result.report);
  }
  const summary = buildSummary({
    reports,
    generatedAt: new Date().toISOString(),
  });
  const reportValidation = reports.map(validateNativeEventsReport);
  const summaryValidation = validateNativeEventsSummary(summary, reports);
  const errors = [
    ...reportValidation.flatMap((validation, index) =>
      validation.errors.map(error => `report${index + 1}: ${error}`),
    ),
    ...summaryValidation.errors,
  ];
  let finalSummary = summary;
  let finalReports = reports;
  if (errors.length > 0) {
    finalReports = reports.map(report =>
      report.status === "failed"
        ? createFailedReport({
            runId: report.runId,
            generatedAt: report.generatedAt,
            reason: `${report.reason}; output validation: ${errors.slice(0, 8).join("; ")}`,
          })
        : createFailedReport({
            runId: report.runId,
            generatedAt: report.generatedAt,
            reason: `output validation failed after ${report.status} session: ${errors
              .slice(0, 8)
              .join("; ")}`,
          }),
    );
    finalSummary = buildSummary({
      reports: finalReports,
      generatedAt: new Date().toISOString(),
    });
  }
  writeJson(join(outDir, "report.json"), finalReports[0]);
  writeJson(join(outDir, "repeat-report.json"), finalReports[1]);
  writeJson(join(outDir, "summary.json"), finalSummary);
  writeFileSync(
    join(outDir, "preflight.json"),
    `${JSON.stringify(
      {
        moonVersion: preflightResult.moonVersion,
        xvfbVersion: preflightResult.xvfbVersion,
        dbusVersion: preflightResult.dbusVersion,
        binaryPath: preflightResult.binaryPath,
      },
      null,
      2,
    )}\n`,
  );
  return {
    reports: finalReports,
    summary: finalSummary,
    outDir,
    exitCode:
      finalSummary.status === "passed" || finalSummary.status === "skipped"
        ? 0
        : 1,
  };
}

function cliMain(argv) {
  let options;
  try {
    options = parseCli(argv);
  } catch (error) {
    console.error(`ERROR: ${error.message}`);
    return 2;
  }
  const result = orchestrate(options);
  console.log(
    `status=${result.summary.status} boundary=${result.summary.evidenceBoundary ?? "none"} repeatIdentity=${result.summary.repeatIdentity} checksum=${result.summary.checksum ?? "null"}`,
  );
  console.log(`report: ${join(result.outDir, "report.json")}`);
  console.log(`repeat: ${join(result.outDir, "repeat-report.json")}`);
  console.log(`summary: ${join(result.outDir, "summary.json")}`);
  if (result.summary.status === "failed") {
    console.error(`FAILED: ${result.summary.reason}`);
  } else if (result.summary.status === "skipped") {
    console.log(`SKIPPED: ${result.summary.reason}`);
  }
  return result.exitCode;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exitCode = cliMain(process.argv.slice(2));
}
