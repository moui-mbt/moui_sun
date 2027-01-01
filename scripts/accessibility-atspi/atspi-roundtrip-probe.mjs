#!/usr/bin/env node

import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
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
  COMMAND,
  DBUS_ENVIRONMENT_KEYS,
  DBUS_WRAPPER,
  ENVIRONMENT_KEYS,
  EVIDENCE_BOUNDARY,
  GET_ADDRESS_METHOD,
  LEGACY_CLEAR_BOUNDARY_FLAGS,
  LEGACY_EVIDENCE_BOUNDARY,
  LEGACY_REQUIRED_BOUNDARY_FLAGS,
  OBSERVATION_ENVIRONMENT_KEYS,
  OBSERVATION_KEYS,
  OBSERVATION_XVFB_KEYS,
  OBSERVATION_DBUS_KEYS,
  REPORT_KEYS,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  REQUIRED_BOUNDARY_FLAGS,
  REQUIRED_RUNS,
  SKIP_STAGES,
  XVFB_SCREEN,
  XVFB_WRAPPER,
  observationChecksum,
} from "./report-schema.mjs";
import {
  compareAtspiRoundtripReports,
  validateAtspiRoundtripReport,
} from "./validate-report.mjs";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const defaultRepoRoot = resolve(scriptDir, "../..");

export const APP_HELPER = "scripts/accessibility-atspi/app.py";
export const CLIENT_HELPER = "scripts/accessibility-atspi/client.py";
export const ROUNDTRIP_HELPER = "scripts/accessibility-atspi/roundtrip.py";
export const DEFAULT_TIMEOUT_MS = 60_000;
const WRAPPER_COMMAND = [
  "xvfb-run",
  "-a",
  "-s",
  `-screen 0 ${XVFB_SCREEN}`,
  "dbus-run-session",
  "--",
  "python3",
  ROUNDTRIP_HELPER,
  "--result",
  "<session-result.json>",
];
const DISPLAY_FAILURE = /(?:xvfb(?:-run)?[^\n]*(?:fail|error|cannot|unable)|cannot open display|unable to init server|gdk[^\n]*display[^\n]*(?:fail|error)|display[^\n]*(?:unavailable|not set|cannot be opened)|x11[^\n]*(?:display|server)[^\n]*(?:fail|unavailable))/i;
const BUS_FAILURE = /(?:dbus-run-session[^\n]*(?:fail|error|cannot|unable)|failed to (?:start|connect|create|launch)[^\n]*(?:dbus|d-bus|session bus)|cannot (?:start|connect to)[^\n]*(?:dbus|d-bus)|dbus-daemon[^\n]*(?:fail|error))/i;

const isRecord = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const sleepMs = milliseconds =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);

const clampText = (text, limit = 2400) => {
  const normalized = String(text ?? "");
  if (normalized.length <= limit) {
    return normalized.trim();
  }
  return `${normalized.slice(0, limit)}...[truncated]`;
};

function writeJson(path, payload) {
  writeFileSync(path, `${JSON.stringify(payload, null, 2)}\n`);
}

function readJson(path) {
  const text = readFileSync(path, "utf8");
  return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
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

function toolingSkip(reason) {
  return `SKIP: ${reason}`;
}

function preflight({
  repoRoot,
  hostPlatform,
  spawnSync,
  timeoutMs,
}) {
  if (hostPlatform !== "linux") {
    return {
      ok: false,
      stage: "platform",
      reason: toolingSkip(
        `AT-SPI2 round-trip probe requires Linux; current host is ${hostPlatform}`,
      ),
    };
  }
  for (const relativePath of [APP_HELPER, CLIENT_HELPER, ROUNDTRIP_HELPER]) {
    const path = resolve(repoRoot, relativePath);
    if (!existsSync(path)) {
      return {
        ok: false,
        stage: "tooling",
        reason: toolingSkip(`probe helper file is missing: ${relativePath}`),
      };
    }
  }

  const tools = runSpawn(
    spawnSync,
    "sh",
    [
      "-c",
      "for tool in xvfb-run dbus-run-session python3 dpkg-query; do command -v \"$tool\" >/dev/null 2>&1 || { echo missing:$tool >&2; exit 1; }; done",
    ],
    {
      cwd: repoRoot,
      encoding: "utf8",
      timeout: Math.min(timeoutMs, 5000),
    },
  );
  if (tools.error || tools.status !== 0) {
    return {
      ok: false,
      stage: "tooling",
      reason: toolingSkip(
        `required host tools are unavailable (exit=${tools.status ?? "none"}): ${clampText(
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
        "print('GI_GTK3_ATSPI2_OK')",
      ].join("; "),
    ],
    {
      cwd: repoRoot,
      encoding: "utf8",
      timeout: Math.min(timeoutMs, 5000),
      maxBuffer: 1024 * 1024,
    },
  );
  if (
    giCheck.error ||
    giCheck.status !== 0 ||
    !String(giCheck.stdout ?? "").includes("GI_GTK3_ATSPI2_OK")
  ) {
    return {
      ok: false,
      stage: "tooling",
      reason: toolingSkip(
        `Python GI modules Gtk 3.0, Atspi 2.0, and Gio 2.0 are unavailable (exit=${
          giCheck.status ?? "none"
        }): ${clampText(
          outputOf(giCheck) || spawnErrorText(giCheck) || "GI check produced no marker",
        )}`,
      ),
    };
  }

  const xvfbVersionRun = runSpawn(
    spawnSync,
    "dpkg-query",
    ["-W", "-f=${Version}", "xvfb"],
    {
      cwd: repoRoot,
      encoding: "utf8",
      timeout: Math.min(timeoutMs, 5000),
    },
  );
  const xvfbVersion = String(xvfbVersionRun.stdout ?? "").trim();
  if (xvfbVersionRun.error || xvfbVersionRun.status !== 0 || !xvfbVersion) {
    return {
      ok: false,
      stage: "tooling",
      reason: toolingSkip(
        `Xvfb package version could not be recorded truthfully: ${clampText(
          outputOf(xvfbVersionRun) ||
            spawnErrorText(xvfbVersionRun) ||
            "empty version output",
        )}`,
      ),
    };
  }

  const dbusVersionRun = runSpawn(
    spawnSync,
    "dbus-run-session",
    ["--version"],
    {
      cwd: repoRoot,
      encoding: "utf8",
      timeout: Math.min(timeoutMs, 5000),
    },
  );
  const dbusVersionOutput = outputOf(dbusVersionRun).trim();
  const firstLine = dbusVersionOutput.split(/\r?\n/, 1)[0] ?? "";
  const versionMatch = firstLine.match(/\b\d+\.\d+(?:\.\d+)?\b/);
  const dbusVersion = versionMatch
    ? versionMatch[0]
    : firstLine.replace(/^dbus-run-session\s+/i, "").trim();
  if (dbusVersionRun.error || dbusVersionRun.status !== 0 || !dbusVersion) {
    return {
      ok: false,
      stage: "tooling",
      reason: toolingSkip(
        `dbus-run-session version could not be recorded truthfully: ${clampText(
          outputOf(dbusVersionRun) ||
            spawnErrorText(dbusVersionRun) ||
            "empty version output",
        )}`,
      ),
    };
  }

  return {
    ok: true,
    xvfbVersion,
    dbusVersion,
  };
}

function readProcEnviron(pid) {
  try {
    return readFileSync(`/proc/${pid}/environ`, "utf8");
  } catch {
    return "";
  }
}

function readProcCmdline(pid) {
  try {
    return readFileSync(`/proc/${pid}/cmdline`, "utf8");
  } catch {
    return "";
  }
}

export function defaultScanRuntimeProcesses(runtimeDir) {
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
    const environ = readProcEnviron(pid);
    if (!environ && !readProcCmdline(pid)) {
      continue;
    }
    const environmentEntries = environ.split("\0");
    const environmentMatches =
      environmentEntries.includes(`XDG_RUNTIME_DIR=${runtimeDir}`) ||
      environmentEntries.includes(`MOUI_ATSPI_RUNTIME_DIR=${runtimeDir}`);
    const commandLineMatches = readProcCmdline(pid).includes(runtimeDir);
    if (environmentMatches || commandLineMatches) {
      victims.push(pid);
    }
  }
  return victims.sort((left, right) => left - right);
}

function defaultTerminateProcess(pid, signal) {
  try {
    process.kill(pid, signal);
    return true;
  } catch {
    return false;
  }
}

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) {
    return false;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}

function cleanupRun(runtimeDir, sessionResult, options) {
  const scan = options.scanRuntimeProcesses ?? defaultScanRuntimeProcesses;
  const terminate = options.terminateProcess ?? defaultTerminateProcess;
  const sessionKilled = Array.isArray(sessionResult?.cleanup?.killedPids)
    ? sessionResult.cleanup.killedPids.filter(
        pid => Number.isInteger(pid) && pid >= 0,
      )
    : [];
  const killedPids = new Set(sessionKilled);

  const firstScan = scan(runtimeDir);
  for (const pid of firstScan) {
    if (terminate(pid, "SIGTERM")) {
      killedPids.add(pid);
    }
  }
  sleepMs(150);
  const secondScan = scan(runtimeDir);
  for (const pid of secondScan) {
    if (terminate(pid, "SIGKILL")) {
      killedPids.add(pid);
    }
  }
  sleepMs(150);
  const leftoverPidsAfterExit = [...new Set(scan(runtimeDir))]
    .filter(Number.isInteger)
    .sort((left, right) => left - right);

  let runtimeRemoved = false;
  try {
    rmSync(runtimeDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
    runtimeRemoved = true;
  } catch {
    runtimeRemoved = false;
  }
  if (options.verifyRuntimeRemoved) {
    runtimeRemoved = options.verifyRuntimeRemoved(runtimeDir) === true;
  } else {
    runtimeRemoved = runtimeRemoved && !existsSync(runtimeDir);
  }

  const processes = sessionResult?.processes;
  const appClientDead =
    !isRecord(processes) ||
    (!pidAlive(processes.appPid) && !pidAlive(processes.clientPid));
  const sessionCleanupComplete =
    sessionResult === null ? false : sessionResult?.cleanup?.complete === true;
  const cleanupComplete =
    sessionResult === null
      ? runtimeRemoved && leftoverPidsAfterExit.length === 0
      : sessionCleanupComplete &&
        appClientDead &&
        runtimeRemoved &&
        leftoverPidsAfterExit.length === 0;

  return {
    cleanupComplete,
    sessionCleanupComplete,
    runtimeRemoved,
    leftoverPidsAfterExit,
    killedPids: [...killedPids].sort((left, right) => left - right),
  };
}

function classifyUnavailableOutput(output) {
  if (DISPLAY_FAILURE.test(output)) {
    return {
      stage: "display",
      reason: "Xvfb display could not be started or opened under xvfb-run",
    };
  }
  if (BUS_FAILURE.test(output)) {
    return {
      stage: "bus",
      reason: "private dbus-run-session bus could not be started or connected",
    };
  }
  return null;
}

function buildReportEnvironment({
  sessionResult,
  xvfbVersion,
  dbusVersion,
  parentSessionBusAddress,
  runtimeDir,
  cleanup,
}) {
  const sessionEnvironment = sessionResult.sessionEnvironment ?? {};
  const display = sessionResult.display ?? sessionEnvironment.display;
  const sessionBusAddress = sessionEnvironment.sessionBusAddress;
  const accessibilityBusAddress = sessionEnvironment.accessibilityBusAddress;
  const parentAddress = parentSessionBusAddress;
  const sessionBusPrivate =
    typeof sessionBusAddress === "string" &&
    sessionBusAddress.startsWith("unix:path=") &&
    (parentAddress === null || sessionBusAddress !== parentAddress);
  const childDiffers =
    parentAddress === null ||
    (typeof sessionBusAddress === "string" &&
      sessionBusAddress !== parentAddress);
  const accessibilityBusAddressKind =
    typeof accessibilityBusAddress === "string" &&
    accessibilityBusAddress.startsWith("unix:path=")
      ? "unix:path"
      : null;
  const accessibilityBusUnderPrivateRuntimeDir =
    typeof accessibilityBusAddress === "string" &&
    accessibilityBusAddress.startsWith(`unix:path=${runtimeDir}/at-spi/`);
  const registryActive = sessionEnvironment.registryActive === true;
  const getAddressMethod = GET_ADDRESS_METHOD;

  return {
    platform: "linux",
    xvfb: {
      wrapper: XVFB_WRAPPER,
      display: String(display ?? ""),
      screen: XVFB_SCREEN,
      version: xvfbVersion,
      private: true,
    },
    dbus: {
      wrapper: DBUS_WRAPPER,
      version: dbusVersion,
      sessionBusAddress: sessionBusAddress ?? null,
      sessionBusPrivate,
      parentSessionBusAddress: parentAddress,
      childSessionBusAddressDiffersFromParent: childDiffers,
      accessibilityBusAddress: accessibilityBusAddress ?? null,
      accessibilityBusAddressKind,
      accessibilityBusAddressUnderPrivateRuntimeDir:
        accessibilityBusUnderPrivateRuntimeDir,
      getAddressMethod,
      registryActive,
    },
    runtime: {
      privateRuntimeDir: runtimeDir,
      removedAfterRun: cleanup.runtimeRemoved,
      leftoverPidsAfterExit: cleanup.leftoverPidsAfterExit,
    },
    processes: {
      appPid: sessionResult?.processes?.appPid ?? null,
      clientPid: sessionResult?.processes?.clientPid ?? null,
      separateProcesses: sessionResult?.processes?.separateProcesses === true,
      appStartedBeforeClient:
        sessionResult?.processes?.appStartedBeforeClient === true,
    },
    cleanup: {
      complete: cleanup.cleanupComplete,
      killedPids: cleanup.killedPids,
    },
  };
}

function buildPassedReport({
  sessionResult,
  runId,
  generatedAt,
  xvfbVersion,
  dbusVersion,
  parentSessionBusAddress,
  runtimeDir,
  cleanup,
}) {
  const environment = buildReportEnvironment({
    sessionResult,
    xvfbVersion,
    dbusVersion,
    parentSessionBusAddress,
    runtimeDir,
    cleanup,
  });
  const observationEnvironment = environment.dbus;

  const inputObservation = isRecord(sessionResult.observation)
    ? sessionResult.observation
    : {};
  const observation = {
    versions: inputObservation.versions,
    environment: {
      xvfb: {
        wrapper: XVFB_WRAPPER,
        version: xvfbVersion,
        screen: XVFB_SCREEN,
        private: true,
      },
      dbus: {
        wrapper: DBUS_WRAPPER,
        version: dbusVersion,
        sessionBusPrivate: observationEnvironment.sessionBusPrivate,
        accessibilityBusAddressKind:
          observationEnvironment.accessibilityBusAddressKind,
        accessibilityBusAddressUnderPrivateRuntimeDir:
          observationEnvironment.accessibilityBusAddressUnderPrivateRuntimeDir,
        getAddressMethod: observationEnvironment.getAddressMethod,
        registryActive: observationEnvironment.registryActive,
      },
      cleanupComplete: cleanup.cleanupComplete,
    },
    processSeparation: inputObservation.processSeparation,
    discovery: inputObservation.discovery,
    tree: inputObservation.tree,
    buttonAction: inputObservation.buttonAction,
    stateChange: inputObservation.stateChange,
    events: inputObservation.events,
    unrelatedEvents: inputObservation.unrelatedEvents,
    eventListener: inputObservation.eventListener,
    eventObservationUsed: inputObservation.eventObservationUsed,
    flags: REQUIRED_BOUNDARY_FLAGS,
  };

  let checksum;
  try {
    checksum = observationChecksum(observation);
  } catch {
    checksum = null;
  }

  const report = {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    status: "passed",
    evidenceBoundary: EVIDENCE_BOUNDARY,
    generatedAt,
    runId,
    stage: null,
    reason: sessionResult.reason,
    command: COMMAND,
    environment,
    observation,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksum,
    claims: REQUIRED_BOUNDARY_FLAGS,
  };
  return report;
}

function buildSkippedReport({ runId, generatedAt, stage, reason }) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    status: "skipped",
    evidenceBoundary: LEGACY_EVIDENCE_BOUNDARY,
    generatedAt,
    runId,
    stage,
    reason,
    command: COMMAND,
    environment: null,
    observation: null,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksum: null,
    claims: LEGACY_CLEAR_BOUNDARY_FLAGS,
  };
}

function buildPartialEventSkippedReport({
  sessionResult,
  runId,
  generatedAt,
  xvfbVersion,
  dbusVersion,
  parentSessionBusAddress,
  runtimeDir,
  cleanup,
}) {
  const environment = buildReportEnvironment({
    sessionResult,
    xvfbVersion,
    dbusVersion,
    parentSessionBusAddress,
    runtimeDir,
    cleanup,
  });
  const observationEnvironment = environment.dbus;
  const inputObservation = sessionResult.observation;
  const observation = {
    versions: inputObservation.versions,
    environment: {
      xvfb: {
        wrapper: XVFB_WRAPPER,
        version: xvfbVersion,
        screen: XVFB_SCREEN,
        private: true,
      },
      dbus: {
        wrapper: DBUS_WRAPPER,
        version: dbusVersion,
        sessionBusPrivate: observationEnvironment.sessionBusPrivate,
        accessibilityBusAddressKind:
          observationEnvironment.accessibilityBusAddressKind,
        accessibilityBusAddressUnderPrivateRuntimeDir:
          observationEnvironment.accessibilityBusAddressUnderPrivateRuntimeDir,
        getAddressMethod: observationEnvironment.getAddressMethod,
        registryActive: observationEnvironment.registryActive,
      },
      cleanupComplete: cleanup.cleanupComplete,
    },
    processSeparation: inputObservation.processSeparation,
    discovery: inputObservation.discovery,
    tree: inputObservation.tree,
    buttonAction: inputObservation.buttonAction,
    stateChange: inputObservation.stateChange,
    events: inputObservation.events,
    eventObservationUsed: inputObservation.eventObservationUsed,
    flags: LEGACY_REQUIRED_BOUNDARY_FLAGS,
  };

  let checksum;
  try {
    checksum = observationChecksum(observation);
  } catch {
    checksum = null;
  }
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    status: "skipped",
    evidenceBoundary: LEGACY_EVIDENCE_BOUNDARY,
    generatedAt,
    runId,
    stage: "event-delivery",
    reason: sessionResult.reason,
    command: COMMAND,
    environment,
    observation,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksum,
    claims: LEGACY_REQUIRED_BOUNDARY_FLAGS,
  };
}

function buildFailedReport({ runId, generatedAt, reason, stage = null }) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    status: "failed",
    evidenceBoundary: LEGACY_EVIDENCE_BOUNDARY,
    generatedAt,
    runId,
    stage,
    reason,
    command: COMMAND,
    environment: null,
    observation: null,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksum: null,
    claims: LEGACY_CLEAR_BOUNDARY_FLAGS,
  };
}

function ensureValidatedReport(report, fallbackFailureReason) {
  const validation = validateAtspiRoundtripReport(report);
  if (validation.valid) {
    return { report, valid: true, errors: [] };
  }
  if (report.status === "failed") {
    return { report, valid: false, errors: validation.errors };
  }
  const downgraded = buildFailedReport({
    runId: report.runId,
    generatedAt: report.generatedAt,
    reason: `${fallbackFailureReason ?? "report validation failed"}: ${
      validation.errors.join("; ")
    }`,
    stage: null,
  });
  return {
    report: downgraded,
    valid: false,
    errors: validation.errors,
  };
}

function runSingleRun({
  runId,
  repoRoot,
  spawnSync,
  timeoutMs,
  xvfbVersion,
  dbusVersion,
  parentSessionBusAddress,
  options,
  generatedAt,
}) {
  const runtimeDir = mkdtempSync(join(tmpdir(), "moui-atspi-"));
  chmodSync(runtimeDir, 0o700);
  const resultPath = join(runtimeDir, "session-result.json");
  const wrapperArgs = WRAPPER_COMMAND.map(argument =>
    argument === "<session-result.json>" ? resultPath : argument,
  );
  const env = {
    ...process.env,
    XDG_RUNTIME_DIR: runtimeDir,
    MOUI_ATSPI_RUNTIME_DIR: runtimeDir,
    MOUI_ATSPI_XVFB_SCREEN: XVFB_SCREEN,
    MOUI_ATSPI_XVFB_VERSION: xvfbVersion,
    MOUI_ATSPI_DBUS_VERSION: dbusVersion,
    MOUI_ATSPI_PARENT_SESSION_BUS_ADDRESS: parentSessionBusAddress ?? "",
    PYTHONUNBUFFERED: "1",
    NO_AT_BRIDGE: "0",
    GIO_USE_VFS: "local",
  };
  const run = runSpawn(spawnSync, WRAPPER_COMMAND[0], wrapperArgs, {
    cwd: repoRoot,
    env,
    encoding: "utf8",
    timeout: timeoutMs,
    maxBuffer: 32 * 1024 * 1024,
  });
  const timedOut =
    run.timedOut === true || run.error?.code === "ETIMEDOUT";
  const wrapperOutput = outputOf(run);
  const wrapperFailed =
    timedOut ||
    Boolean(run.error) ||
    run.status !== 0;

  let sessionResult = null;
  let sessionParseError = null;
  if (existsSync(resultPath)) {
    try {
      sessionResult = readJson(resultPath);
      if (!isRecord(sessionResult)) {
        sessionParseError = "session result JSON is not an object";
        sessionResult = null;
      }
    } catch (error) {
      sessionParseError = error.message;
      sessionResult = null;
    }
  }

  const cleanup = cleanupRun(runtimeDir, sessionResult, options);

  let rawReport;
  let extraLog = "";
  if (sessionResult === null) {
    const unavailable = !timedOut && !run.error
      ? classifyUnavailableOutput(wrapperOutput)
      : null;
    if (unavailable) {
      rawReport = buildSkippedReport({
        runId,
        generatedAt,
        stage: unavailable.stage,
        reason: `SKIP: ${unavailable.reason} (exit=${
          run.status ?? "none"
        }, signal=${run.signal ?? "none"}): ${clampText(wrapperOutput)}`,
      });
      extraLog = `classified wrapper failure as unavailable: ${unavailable.stage}`;
    } else {
      rawReport = buildFailedReport({
        runId,
        generatedAt,
        reason: sessionParseError
          ? `session result could not be parsed: ${sessionParseError}`
          : timedOut
            ? `AT-SPI2 probe wrapper timed out after ${timeoutMs}ms`
            : run.error
              ? `AT-SPI2 probe wrapper failed to launch: ${spawnErrorText(run)}`
              : `AT-SPI2 probe wrapper exited (exit=${run.status ?? "none"} signal=${
                  run.signal ?? "none"
                }) without writing a session result`,
      });
    }
  } else {
    const status = sessionResult.status;
    if (status === "passed") {
      if (wrapperFailed) {
        rawReport = buildFailedReport({
          runId,
          generatedAt,
          reason: timedOut
            ? `session reported passed but wrapper timed out after ${timeoutMs}ms`
            : `session reported passed but wrapper exited with error/status (exit=${
                run.status ?? "none"
              }, signal=${run.signal ?? "none"}): ${spawnErrorText(run)}`,
        });
      } else if (!cleanup.runtimeRemoved || !cleanup.cleanupComplete) {
        rawReport = buildFailedReport({
          runId,
          generatedAt,
          reason: `private-session cleanup was incomplete after passed session (runtimeRemoved=${cleanup.runtimeRemoved}, cleanupComplete=${cleanup.cleanupComplete}, leftover=${cleanup.leftoverPidsAfterExit.join(",") || "none"})`,
        });
      } else {
        rawReport = buildPassedReport({
          sessionResult,
          runId,
          generatedAt,
          xvfbVersion,
          dbusVersion,
          parentSessionBusAddress,
          runtimeDir,
          cleanup,
        });
      }
    } else if (status === "skipped") {
      if (wrapperFailed) {
        rawReport = buildFailedReport({
          runId,
          generatedAt,
          reason: `session reported skipped but wrapper exited with error/status (exit=${
            run.status ?? "none"
          }, signal=${run.signal ?? "none"}): ${spawnErrorText(run)}`,
        });
      } else if (!cleanup.runtimeRemoved || !cleanup.cleanupComplete) {
        rawReport = buildFailedReport({
          runId,
          generatedAt,
          reason: `private-session cleanup was incomplete after skipped session (runtimeRemoved=${cleanup.runtimeRemoved}, cleanupComplete=${cleanup.cleanupComplete}, leftover=${cleanup.leftoverPidsAfterExit.join(",") || "none"})`,
        });
      } else if (
        !SKIP_STAGES.includes(sessionResult.stage) ||
        typeof sessionResult.reason !== "string" ||
        !sessionResult.reason.startsWith("SKIP:")
      ) {
        rawReport = buildFailedReport({
          runId,
          generatedAt,
          reason: `session reported skipped without a schema-valid stage/SKIP: reason (stage=${JSON.stringify(
            sessionResult.stage,
          )}, reason=${JSON.stringify(sessionResult.reason)})`,
        });
      } else if (
        sessionResult.stage === "event-delivery" &&
        isRecord(sessionResult.observation)
      ) {
        rawReport = buildPartialEventSkippedReport({
          sessionResult,
          runId,
          generatedAt,
          xvfbVersion,
          dbusVersion,
          parentSessionBusAddress,
          runtimeDir,
          cleanup,
        });
      } else {
        rawReport = buildSkippedReport({
          runId,
          generatedAt,
          stage: sessionResult.stage,
          reason: sessionResult.reason,
        });
      }
    } else if (status === "failed") {
      rawReport = buildFailedReport({
        runId,
        generatedAt,
        reason: String(sessionResult.reason || "session result reported failed"),
      });
    } else {
      rawReport = buildFailedReport({
        runId,
        generatedAt,
        reason: `session result has malformed status ${JSON.stringify(status)}`,
      });
    }
  }

  const validated = ensureValidatedReport(
    rawReport,
    "session evidence failed strict report validation",
  );
  const report = validated.report;
  const logLines = [
    `runId: ${runId}`,
    `wrapper: ${WRAPPER_COMMAND.join(" ")}`,
    `wrapperExit: status=${run.status ?? "none"} signal=${run.signal ?? "none"} timedOut=${timedOut} error=${spawnErrorText(run) || "none"}`,
    `sessionResult: ${sessionResult ? `${sessionResult.status}/${sessionResult.stage ?? "null"}` : "missing-or-malformed"}`,
    `cleanup: complete=${cleanup.cleanupComplete} runtimeRemoved=${cleanup.runtimeRemoved} leftover=${cleanup.leftoverPidsAfterExit.join(",") || "none"} killed=${cleanup.killedPids.join(",") || "none"}`,
    `report: status=${report.status} stage=${report.stage ?? "null"} checksum=${report.checksum ?? "null"}`,
    `validation: ${
      validated.valid
        ? "valid"
        : report.status === "failed"
          ? `failed-report-rejected: ${validated.errors.join("; ")}`
          : `downgraded: ${validated.errors.join("; ")}`
    }`,
    extraLog,
    "--- wrapper output ---",
    wrapperOutput.trim(),
    "--- end wrapper output ---",
  ].filter(line => line !== "");
  return {
    runId,
    report,
    reportValid: validated.valid,
    reportValidationErrors: validated.errors,
    logText: `${logLines.join("\n")}\n`,
    sessionResult,
    cleanup,
    wrapperExit: {
      status: run.status ?? null,
      signal: run.signal ?? null,
      timedOut,
      error: spawnErrorText(run) || null,
    },
  };
}

function writeSkipPair({
  outDir,
  reason,
  stage,
  now,
  summaryBase,
}) {
  const generatedAt1 = now();
  const generatedAt2 = now();
  const report1 = buildSkippedReport({
    runId: "run-1",
    generatedAt: generatedAt1,
    stage,
    reason,
  });
  const report2 = buildSkippedReport({
    runId: "run-2",
    generatedAt: generatedAt2,
    stage,
    reason,
  });
  const log1 = `${reason}\nstage: ${stage}\nrun: run-1\n`;
  const log2 = `${reason}\nstage: ${stage}\nrun: run-2\n`;
  writeJson(join(outDir, "report.json"), report1);
  writeJson(join(outDir, "repeat-report.json"), report2);
  writeFileSync(join(outDir, "run-1.log"), log1);
  writeFileSync(join(outDir, "run-2.log"), log2);
  const pair = compareAtspiRoundtripReports(report1, report2);
  const status = pair.valid ? pair.status : "failed";
  const summary = {
    ...summaryBase,
    evidenceBoundary: LEGACY_EVIDENCE_BOUNDARY,
    generatedAt: generatedAt1,
    status,
    repeatStable: pair.repeatStable,
    observationsIdentical: pair.observationsIdentical,
    checksumsEqual: pair.checksumsEqual,
    checksum: null,
    repeatChecksum: null,
    pairValidation: pair,
    reasons: [reason],
  };
  writeJson(join(outDir, "summary.json"), summary);
  return {
    status,
    exitCode: status === "failed" ? 1 : 0,
    summary,
    reports: [report1, report2],
    reportPaths: [
      join(outDir, "report.json"),
      join(outDir, "repeat-report.json"),
    ],
    logPaths: [join(outDir, "run-1.log"), join(outDir, "run-2.log")],
    summaryPath: join(outDir, "summary.json"),
  };
}

export function runAtspiRoundtripProbe(options = {}) {
  const repoRoot = options.repoRoot ?? defaultRepoRoot;
  const outDir = options.outDir ?? resolve(repoRoot, "artifacts/accessibility-atspi");
  const spawnSync = options.spawnSync ?? nodeSpawnSync;
  const hostPlatform = options.hostPlatform ?? process.platform;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const now = optionsNow(options);
  const parentSessionBusAddress =
    options.parentSessionBusAddress !== undefined
      ? options.parentSessionBusAddress
      : process.env.DBUS_SESSION_BUS_ADDRESS?.trim() || null;
  mkdirSync(outDir, { recursive: true });
  const summaryBase = {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: `${REPORT_KIND}-summary`,
    evidenceBoundary: EVIDENCE_BOUNDARY,
    report: "report.json",
    repeatReport: "repeat-report.json",
    logs: ["run-1.log", "run-2.log"],
  };

  const checked = preflight({
    repoRoot,
    hostPlatform,
    spawnSync,
    timeoutMs,
  });
  if (!checked.ok) {
    return writeSkipPair({
      outDir,
      reason: checked.reason,
      stage: checked.stage,
      now,
      summaryBase,
    });
  }

  const generatedAt1 = now();
  const generatedAt2 = now();
  const run1 = runSingleRun({
    runId: "run-1",
    repoRoot,
    spawnSync,
    timeoutMs,
    xvfbVersion: checked.xvfbVersion,
    dbusVersion: checked.dbusVersion,
    parentSessionBusAddress,
    options,
    generatedAt: generatedAt1,
  });
  const run2 = runSingleRun({
    runId: "run-2",
    repoRoot,
    spawnSync,
    timeoutMs,
    xvfbVersion: checked.xvfbVersion,
    dbusVersion: checked.dbusVersion,
    parentSessionBusAddress,
    options,
    generatedAt: generatedAt2,
  });

  writeJson(join(outDir, "report.json"), run1.report);
  writeJson(join(outDir, "repeat-report.json"), run2.report);
  writeFileSync(join(outDir, "run-1.log"), run1.logText);
  writeFileSync(join(outDir, "run-2.log"), run2.logText);

  const pair = compareAtspiRoundtripReports(run1.report, run2.report);
  const status = pair.valid ? pair.status : "failed";
  const summary = {
    ...summaryBase,
    evidenceBoundary:
      pair.status === "skipped"
        ? LEGACY_EVIDENCE_BOUNDARY
        : EVIDENCE_BOUNDARY,
    generatedAt: generatedAt1,
    status,
    repeatStable: pair.repeatStable,
    observationsIdentical: pair.observationsIdentical,
    checksumsEqual: pair.checksumsEqual,
    checksum: run1.report.checksum,
    repeatChecksum: run2.report.checksum,
    pairValidation: pair,
    reasons: [
      run1.report.reason,
      run2.report.reason,
    ],
  };
  writeJson(join(outDir, "summary.json"), summary);

  return {
    status,
    exitCode: status === "passed" || status === "skipped" ? 0 : 1,
    summary,
    reports: [run1.report, run2.report],
    reportPaths: [
      join(outDir, "report.json"),
      join(outDir, "repeat-report.json"),
    ],
    logPaths: [join(outDir, "run-1.log"), join(outDir, "run-2.log")],
    summaryPath: join(outDir, "summary.json"),
  };
}

function optionsNow(options) {
  return () => {
    if (typeof options.now === "function") {
      return String(options.now());
    }
    return new Date().toISOString();
  };
}

function parseCliArgs(argv) {
  let outDir = null;
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === "--out") {
      outDir = argv[++index];
      if (!outDir) {
        return { error: "--out requires a directory" };
      }
    } else if (arg === "--help" || arg === "-h") {
      return { help: true };
    } else {
      return { error: `unknown argument ${arg}` };
    }
  }
  return { outDir };
}

function main() {
  const parsed = parseCliArgs(process.argv.slice(2));
  if (parsed.help) {
    console.log(
      "usage: node scripts/accessibility-atspi/atspi-roundtrip-probe.mjs [--out <dir>]",
    );
    return 0;
  }
  if (parsed.error) {
    console.error(parsed.error);
    return 2;
  }
  const options = parsed.outDir
    ? { outDir: resolve(parsed.outDir) }
    : {};
  const result = runAtspiRoundtripProbe(options);
  console.log(`AT-SPI2 round-trip status: ${result.status}`);
  console.log(`report: ${result.reportPaths[0]}`);
  console.log(`repeat report: ${result.reportPaths[1]}`);
  console.log(`summary: ${result.summaryPath}`);
  if (result.status === "passed") {
    console.log(
      `checksum: ${result.summary.checksum} repeatStable=${result.summary.repeatStable}`,
    );
  } else {
    for (const reason of result.summary.reasons) {
      console.log(reason);
    }
  }
  console.log(`logs: ${result.logPaths.join(", ")}`);
  return result.exitCode;
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : "";
const modulePath = fileURLToPath(import.meta.url);
if (invokedPath === modulePath) {
  process.exitCode = main();
}
