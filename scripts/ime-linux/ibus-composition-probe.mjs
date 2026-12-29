#!/usr/bin/env node

// Bounded probe for a real Linux GTK3 + IBus composition transaction under
// Xvfb and a private D-Bus session. The Node runner owns private-session
// lifecycle, fail-closed prerequisite checks, normalization, repeat comparison,
// deterministic cleanup, and report emission. A Python GI helper performs the
// actual GTK/IBus composition transaction inside the private session.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  ALL_FALSE_CLAIMS,
  CANCEL_SEQUENCE,
  CHECKSUM_ALGORITHM,
  CHECKSUM_SCOPE,
  COMMIT_SEQUENCE,
  ENGINE_BINARY,
  ENGINE_COMPONENT_NAME,
  ENGINE_COMPONENT_PATH,
  ENGINE_NAME,
  ENGINE_OBJECT_PREFIX,
  ENGINE_SIGNAL_INTERFACE,
  EPHEMERAL_FIELDS_EXCLUDED,
  EVIDENCE_BOUNDARY,
  GTK_IM_MODULE_FILE_CANDIDATES,
  HELPER_PATH,
  KNOWN_SKIP_STAGES,
  PASSED_CLAIMS,
  PASSED_REASON,
  PREFLIGHT_STAGE_IDS,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  ROUTE,
  REQUIRED_ENGINE_FIELDS,
  REQUIRED_ENTRY_SNAPSHOT_FIELDS,
  REQUIRED_GTK_FIELDS,
  REQUIRED_SESSION_ENVIRONMENT,
  REQUIRED_SESSION_FLAGS,
  REQUIRED_VERSIONS_FIELDS,
  canonicalJson,
  observationChecksum,
} from "./report-schema.mjs";
import {
  exitCodeForReport,
  validateIbusCompositionReport,
  validateObservation,
} from "./validate-report.mjs";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const ROOT = path.resolve(HERE, "..", "..");
export const ARTIFACT_DIR = path.join(ROOT, "artifacts", "ime-linux");
const DEFAULT_OUT = path.join(ARTIFACT_DIR, "ibus-composition-report.json");
const HELPER_ABSOLUTE = path.join(ROOT, HELPER_PATH);
const DEFAULT_TIMEOUT_MS = 45_000;
const XVFB_START_TIMEOUT_MS = 5_000;
const MAX_OUTPUT_CHARS = 600;

const ADDRESS_FILE_SCRIPT =
  'printf "%s\\n" "$DBUS_SESSION_BUS_ADDRESS" > "$1"; shift; exec "$@"';

const PREFLIGHT_STAGES = new Map(
  PREFLIGHT_STAGE_IDS.map(stage => [stage, null]),
);

const REQUIRED_OBSERVATION_KEYS = [
  "platform",
  "session",
  "versions",
  "engine",
  "gtk",
  "fixture",
  "inputSequence",
  "commit",
  "cancel",
  "entrySnapshots",
];

const REQUIRED_COMMIT_KEYS = [
  "preeditUpdates",
  "preeditVisibleBeforeCommit",
  "commitEvents",
  "hidePreeditEvents",
  "preeditHiddenAfterCommit",
  "entryBeforeCommit",
  "entryAfterCommit",
  "entryTextChanged",
  "committedText",
];

const REQUIRED_CANCEL_KEYS = [
  "preeditUpdates",
  "preeditVisibleBeforeCancel",
  "hidePreeditEvents",
  "commitEvents",
  "noCommitOnCancel",
  "entryBeforeCancel",
  "entryAfterCancel",
  "entryTextUnchanged",
  "preeditCleared",
];

const REQUIRED_RUN_CLEANUP_KEYS = [
  "helperExitCode",
  "helperSignal",
  "helperTimedOut",
  "xvfbStopped",
  "displaySocketRemoved",
  "dbusSessionExited",
  "privateBusSocketRemoved",
  "daemonStopped",
  "engineStopped",
  "windowDestroyed",
  "gtkConnectionClosed",
  "ibusObserverUnsubscribed",
  "tempRootRemoved",
  "leakedProcesses",
];

const REQUIRED_CONTEXT_KEYS = [
  "text",
  "cursor",
  "selection",
];

const EXPECTED_GTK_IM_CONTEXT_EVIDENCE =
  "gtk-entry-im-module-ibus-x11-key-dispatch-drives-real-ibus-engine-preedit-commit-and-entry-text-change";

const cleanupFlags = [
  "xvfbStopped",
  "displaySocketRemoved",
  "dbusSessionExited",
  "privateBusSocketRemoved",
  "daemonStopped",
  "engineStopped",
  "windowDestroyed",
  "gtkConnectionClosed",
  "ibusObserverUnsubscribed",
  "tempRootRemoved",
];

const REQUIRED_CLEANUP_STAGE_NAMES = [
  "xvfb",
  "ibus-daemon",
  "ibus-engine-simple",
  "gtk-window",
  "dbus-run-session",
  "temp-root",
];

export const isoNow = () => new Date().toISOString();
export const delay = milliseconds =>
  new Promise(resolveDelay => setTimeout(resolveDelay, milliseconds));

export const toDisplayPath = absolutePath => {
  const relativePath = path.relative(ROOT, absolutePath);
  if (relativePath && !relativePath.startsWith("..") && !path.isAbsolute(relativePath)) {
    return relativePath.replaceAll("\\", "/");
  }
  return absolutePath;
};

const nonEmpty = value =>
  typeof value === "string" && value.trim().length > 0;

const compact = (value, limit = MAX_OUTPUT_CHARS) => {
  const normalized = String(value ?? "").replace(/\s+/g, " ").trim();
  if (normalized.length <= limit) return normalized;
  return `${normalized.slice(0, limit - 3)}...`;
};

const uniqueStrings = values =>
  [...new Set(values.filter(value => typeof value === "string" && value.length > 0))];

const pickKeys = (object, keys) => {
  const selected = {};
  for (const key of keys) {
    if (object !== null && typeof object === "object" && key in object) {
      selected[key] = object[key];
    }
  }
  return selected;
};

const isRecord = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export const isProcessAlive = pid => {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    const raw = fs.readFileSync(`/proc/${pid}/stat`, "utf8");
    const closing = raw.lastIndexOf(")");
    if (closing < 0) return false;
    const fields = raw.slice(closing + 2).trim().split(/\s+/);
    return fields.length > 0 && fields[0] !== "Z";
  } catch {
    return false;
  }
};

const readProcEnvironment = pid => {
  try {
    const raw = fs.readFileSync(`/proc/${pid}/environ`, "utf8");
    return raw.split("\0").filter(entry => entry.length > 0);
  } catch {
    return null;
  }
};

const readProcCommand = pid => {
  try {
    const raw = fs.readFileSync(`/proc/${pid}/cmdline`, "utf8");
    return raw.replaceAll("\0", " ").trim();
  } catch {
    return "<unreadable>";
  }
};

const privateEnvironmentMarkers = tempRoot => [
  `HOME=${path.join(tempRoot, "home")}`,
  `XDG_CONFIG_HOME=${path.join(tempRoot, "config")}`,
  `XDG_DATA_HOME=${path.join(tempRoot, "data")}`,
  `XDG_CACHE_HOME=${path.join(tempRoot, "cache")}`,
  `XDG_RUNTIME_DIR=${path.join(tempRoot, "runtime")}`,
];

export const scanPrivateProcesses = tempRoot => {
  const markers = privateEnvironmentMarkers(tempRoot);
  const found = [];
  let entries = [];
  try {
    entries = fs.readdirSync("/proc");
  } catch {
    return found;
  }
  for (const entry of entries) {
    if (!/^\d+$/.test(entry)) continue;
    const pid = Number(entry);
    if (pid === process.pid || !isProcessAlive(pid)) continue;
    const environment = readProcEnvironment(pid);
    if (!environment) continue;
    if (!markers.some(marker => environment.includes(marker))) continue;
    found.push({
      pid,
      description: `pid=${pid} cmd=${readProcCommand(pid)}`,
    });
  }
  return found.sort((left, right) => left.pid - right.pid);
};

const killProcessGroup = (pid, signalName) => {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(-pid, signalName);
    return true;
  } catch {
    try {
      process.kill(pid, signalName);
      return true;
    } catch {
      return false;
    }
  }
};

const awaitWithTimeout = (promise, milliseconds) =>
  new Promise(resolveTimeout => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolveTimeout("timeout");
      }
    }, milliseconds);
    promise.then(value => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolveTimeout(value);
      }
    });
  });

export async function waitForExitWithTimeout(child, timeoutMs) {
  if (!child) {
    return {
      exited: false,
      timedOut: false,
      exitCode: null,
      signal: null,
      spawnFailed: true,
    };
  }
  if (child.exitCode !== null || child.signalCode !== null) {
    return {
      exited: true,
      timedOut: false,
      exitCode: child.exitCode ?? null,
      signal: child.signalCode ?? null,
      spawnFailed: false,
    };
  }

  let spawnFailed = false;
  let resolveExit;
  const exitPromise = new Promise(resolveExitPromise => {
    resolveExit = resolveExitPromise;
  });
  let exitResolved = false;
  const finishExit = () => {
    if (exitResolved) return;
    exitResolved = true;
    resolveExit({
      exited: !spawnFailed,
      exitCode: child.exitCode ?? null,
      signal: child.signalCode ?? null,
    });
  };
  child.once("exit", finishExit);
  child.once("close", finishExit);
  child.once("error", () => {
    spawnFailed = true;
    finishExit();
  });

  const first = await awaitWithTimeout(exitPromise, timeoutMs);
  if (first !== "timeout") {
    return {
      ...first,
      timedOut: false,
      spawnFailed,
    };
  }

  killProcessGroup(child.pid, "SIGTERM");
  const term = await awaitWithTimeout(exitPromise, 1_500);
  if (term === "timeout") {
    killProcessGroup(child.pid, "SIGKILL");
    const kill = await awaitWithTimeout(exitPromise, 2_000);
    if (kill === "timeout") {
      return {
        exited: false,
        timedOut: true,
        exitCode: child.exitCode ?? null,
        signal: child.signalCode ?? null,
        spawnFailed: false,
      };
    }
  }
  return {
    exited: !spawnFailed,
    timedOut: true,
    exitCode: child.exitCode ?? null,
    signal: child.signalCode ?? null,
    spawnFailed,
  };
}

export const buildSessionEnvironment = ({
  tempRoot,
  display,
  inheritedEnv = process.env,
}) => {
  const env = { ...inheritedEnv };
  for (const key of Object.keys(env)) {
    if (key.startsWith("IBUS")) delete env[key];
  }
  for (const key of [
    "DBUS_SESSION_BUS_ADDRESS",
    "DISPLAY",
    "XAUTHORITY",
    "WAYLAND_DISPLAY",
    "GTK_IM_MODULE",
    "GDK_BACKEND",
    "XMODIFIERS",
    "QT_IM_MODULE",
    "IBUS_ENABLE_CTRL_SHIFT_U",
    "IBUS_ENABLE_SYNC_MODE",
    "NO_AT_BRIDGE",
    "LC_ALL",
    "HOME",
    "XDG_CONFIG_HOME",
    "XDG_DATA_HOME",
    "XDG_CACHE_HOME",
    "XDG_RUNTIME_DIR",
  ]) {
    delete env[key];
  }
  env.HOME = path.join(tempRoot, "home");
  env.XDG_CONFIG_HOME = path.join(tempRoot, "config");
  env.XDG_DATA_HOME = path.join(tempRoot, "data");
  env.XDG_CACHE_HOME = path.join(tempRoot, "cache");
  env.XDG_RUNTIME_DIR = path.join(tempRoot, "runtime");
  env.DISPLAY = display;
  env.GTK_IM_MODULE = "ibus";
  env.GDK_BACKEND = "x11";
  env.XMODIFIERS = "@im=ibus";
  env.QT_IM_MODULE = "ibus";
  env.IBUS_ENABLE_CTRL_SHIFT_U = "1";
  env.IBUS_ENABLE_SYNC_MODE = "1";
  env.NO_AT_BRIDGE = "1";
  env.LC_ALL = "C.UTF-8";
  env.LANG = "C.UTF-8";
  return env;
};

const prepareTempRoot = () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "moui-gtk-ibus-"));
  try {
    for (const directory of ["home", "config", "data", "cache"]) {
      fs.mkdirSync(path.join(tempRoot, directory), { recursive: true });
    }
    fs.mkdirSync(path.join(tempRoot, "runtime"), { recursive: true, mode: 0o700 });
    fs.chmodSync(path.join(tempRoot, "runtime"), 0o700);
  } catch (error) {
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    } catch {
      // The caller reports the original setup failure.
    }
    throw error;
  }
  return tempRoot;
};

const displaySocketPath = display =>
  `/tmp/.X11-unix/X${display.replace(/^:/, "")}`;
const displayLockPath = display =>
  `/tmp/.X${display.replace(/^:/, "")}-lock`;

export const allocateDisplayNumber = (
  usedDisplays,
  start = 160,
  end = 600,
) => {
  for (let number = start; number <= end; number += 1) {
    if (usedDisplays.has(number)) continue;
    const display = `:${number}`;
    if (
      fs.existsSync(displaySocketPath(display)) ||
      fs.existsSync(displayLockPath(display))
    ) {
      continue;
    }
    usedDisplays.add(number);
    return display;
  }
  return null;
};

const removeStaleDisplayFiles = display => {
  for (const target of [displaySocketPath(display), displayLockPath(display)]) {
    try {
      fs.unlinkSync(target);
    } catch {
      // absent or not removable; verification below records the result.
    }
  }
};

export async function startXvfb({
  tempRoot,
  logPath,
  usedDisplays,
  inheritedEnv = process.env,
  startTimeoutMs = XVFB_START_TIMEOUT_MS,
}) {
  let lastDetail = "no free Xvfb display candidate";
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const display = allocateDisplayNumber(usedDisplays);
    if (!display) break;
    const env = buildSessionEnvironment({ tempRoot, display, inheritedEnv });
    const fd = fs.openSync(logPath, "a");
    const spawnedAt = isoNow();
    const child = spawn(
      "Xvfb",
      [display, "-screen", "0", "1024x768x24", "-nolisten", "tcp"],
      {
        cwd: ROOT,
        env,
        detached: true,
        stdio: ["ignore", fd, fd],
      },
    );
    fs.closeSync(fd);

    const deadline = Date.now() + startTimeoutMs;
    let ready = false;
    while (Date.now() < deadline) {
      if (
        child.pid &&
        isProcessAlive(child.pid) &&
        fs.existsSync(displaySocketPath(display))
      ) {
        ready = true;
        break;
      }
      if (child.exitCode !== null || child.signalCode !== null) break;
      await delay(50);
    }

    if (ready) {
      usedDisplays.add(Number(display.slice(1)));
      return {
        ok: true,
        display,
        xvfbPid: child.pid,
        child,
        startedAt: spawnedAt,
        socketPath: displaySocketPath(display),
        logPath,
      };
    }

    const wait = await waitForExitWithTimeout(child, 500);
    if (isProcessAlive(child.pid)) {
      killProcessGroup(child.pid, "SIGTERM");
      await waitForExitWithTimeout(child, 1_000);
    }
    if (!isProcessAlive(child.pid)) removeStaleDisplayFiles(display);
    const logTail = (() => {
      try {
        const text = fs.readFileSync(logPath, "utf8");
        const lines = text.trim().split(/\r?\n/);
        return lines.slice(-4).join(" | ");
      } catch {
        return "";
      }
    })();
    lastDetail = `display ${display} failed to start (${compact(
      wait.spawnFailed
        ? "Xvfb spawn failed"
        : wait.exitCode !== null
          ? `exit ${wait.exitCode}`
          : logTail || "socket not ready",
    )})`;
  }
  return { ok: false, display: null, xvfbPid: null, child: null, detail: lastDetail };
}

for (const stage of PREFLIGHT_STAGE_IDS) {
  PREFLIGHT_STAGES.set(stage, null);
}

export async function stopXvfb(xvfb) {
  if (!xvfb || !xvfb.xvfbPid) {
    return {
      stopped: true,
      displaySocketRemoved: true,
      forcedKill: false,
      staleRemoved: false,
    };
  }
  let forcedKill = false;
  if (xvfb.child && isProcessAlive(xvfb.xvfbPid)) {
    killProcessGroup(xvfb.xvfbPid, "SIGTERM");
    const wait = await waitForExitWithTimeout(xvfb.child, 3_000);
    if (wait.timedOut || !wait.exited) forcedKill = true;
  }
  if (isProcessAlive(xvfb.xvfbPid)) {
    forcedKill = true;
    killProcessGroup(xvfb.xvfbPid, "SIGKILL");
    await waitForExitWithTimeout(xvfb.child, 2_000);
  }
  const stopped = !isProcessAlive(xvfb.xvfbPid);
  let displaySocketRemoved = !fs.existsSync(xvfb.socketPath);
  let staleRemoved = false;
  if (!displaySocketRemoved && stopped) {
    removeStaleDisplayFiles(xvfb.display);
    staleRemoved = true;
    displaySocketRemoved = !fs.existsSync(xvfb.socketPath);
  }
  return { stopped, displaySocketRemoved, forcedKill, staleRemoved };
}

export const resolveExecutable = (
  name,
  pathEnvironment = process.env.PATH ?? "",
) => {
  if (name.includes(path.sep)) {
    return defaultIsExecutableFile(name) ? name : null;
  }
  for (const directory of pathEnvironment.split(path.delimiter).filter(Boolean)) {
    const candidate = path.join(directory, name);
    if (defaultIsExecutableFile(candidate)) return candidate;
  }
  return null;
};

const defaultIsExecutableFile = filePath => {
  try {
    const stats = fs.statSync(filePath);
    fs.accessSync(filePath, fs.constants.X_OK);
    return stats.isFile();
  } catch {
    return false;
  }
};

const defaultIsRegularFile = filePath => {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
};

export const defaultRunCommand = (command, args, options = {}) => {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    encoding: "utf8",
    timeout: options.timeoutMs ?? 6_000,
    env: options.env ?? process.env,
  });
  return {
    exitCode: result.status,
    signal: result.signal ?? null,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    error: result.error ? result.error.message : null,
  };
};

const inspectSimpleComponentWithPython = () => {
  const script = String.raw`
import json, sys, xml.etree.ElementTree as ET
root = ET.parse(sys.argv[1]).getroot()
engines = []
for candidate in root.findall("./engines/engine"):
    engines.append({
        "name": (candidate.findtext("name") or "").strip(),
        "language": (candidate.findtext("language") or "").strip(),
        "layout": (candidate.findtext("layout") or "").strip(),
        "longName": (candidate.findtext("longname") or "").strip(),
        "description": (candidate.findtext("description") or "").strip(),
    })
payload = {
    "name": (root.findtext("name") or "").strip(),
    "description": (root.findtext("description") or "").strip(),
    "executable": (root.findtext("exec") or "").strip(),
    "version": (root.findtext("version") or "").strip(),
    "engines": engines,
}
print(json.dumps(payload))
`;
  const result = spawnSync(
    resolveExecutable("python3") ?? "python3",
    ["-c", script, ENGINE_COMPONENT_PATH],
    { cwd: ROOT, encoding: "utf8", timeout: 6_000, env: process.env },
  );
  if (result.status !== 0) {
    return {
      ok: false,
      detail: `cannot inspect ${ENGINE_COMPONENT_PATH}: ${compact(
        result.stderr || result.error?.message || "python XML parse failed",
      )}`,
    };
  }
  let payload;
  try {
    payload = JSON.parse(result.stdout);
  } catch (error) {
    return {
      ok: false,
      detail: `cannot parse component inspection output: ${compact(error.message)}`,
    };
  }
  if (payload.name !== ENGINE_COMPONENT_NAME) {
    return {
      ok: false,
      detail: `component name ${payload.name || "<empty>"} is not ${ENGINE_COMPONENT_NAME}`,
    };
  }
  if (payload.executable !== ENGINE_BINARY) {
    return {
      ok: false,
      detail: `component exec ${payload.executable || "<empty>"} is not ${ENGINE_BINARY}`,
    };
  }
  if (!nonEmpty(payload.description) || !nonEmpty(payload.version)) {
    return {
      ok: false,
      detail: "component description or version is empty",
    };
  }
  const engine = payload.engines.find(candidate => candidate.name === ENGINE_NAME);
  if (!engine) {
    return {
      ok: false,
      detail: `component does not declare engine ${ENGINE_NAME}`,
    };
  }
  if (
    !nonEmpty(engine.language) ||
    !nonEmpty(engine.layout) ||
    !nonEmpty(engine.longName) ||
    !nonEmpty(engine.description)
  ) {
    return {
      ok: false,
      detail: `component metadata for ${ENGINE_NAME} is incomplete`,
    };
  }
  return {
    ok: true,
    detail:
      `${payload.name} version ${payload.version} declares ${ENGINE_NAME} ` +
      `(${engine.longName}, layout ${engine.layout}, language ${engine.language}) ` +
      `with exec ${payload.executable}`,
    meta: payload,
    engine,
  };
};

const buildCheck = (stage, available, detail) => ({
  stage,
  status: available ? "available" : "unavailable",
  detail: nonEmpty(detail) ? detail : available ? "available" : "unavailable",
});

export function runPreflight(dependencies = {}) {
  const findExecutable =
    dependencies.findExecutable ?? (name => resolveExecutable(name));
  const runCommand = dependencies.runCommand ?? defaultRunCommand;
  const isExecutableFile =
    dependencies.isExecutableFile ?? defaultIsExecutableFile;
  const isRegularFile = dependencies.isRegularFile ?? defaultIsRegularFile;
  const inspectComponent =
    dependencies.inspectComponent ?? inspectSimpleComponentWithPython;
  const imModuleCandidates =
    dependencies.imModuleCandidates ?? GTK_IM_MODULE_FILE_CANDIDATES;

  const checks = new Map();
  const setCheck = (stage, available, detail) => {
    checks.set(stage, buildCheck(stage, available, detail));
  };
  const commandDetail = result =>
    compact(
      `${result.stdout ?? ""}${result.stderr ?? ""}`.trim() ||
        result.error ||
        `exit ${result.exitCode ?? "unknown"}`,
    );
  const commandAvailable = result => result.exitCode === 0;

  const python = findExecutable("python3");
  if (!python) {
    setCheck("python3", false, "python3 executable not found in PATH");
  } else {
    const version = runCommand(python, ["--version"]);
    const text = commandDetail(version);
    if (commandAvailable(version) && /Python 3/.test(text)) {
      setCheck("python3", true, `${python} (${text})`);
    } else {
      setCheck(
        "python3",
        false,
        `python3 version check failed at ${python}: ${text}`,
      );
    }
  }

  const runPythonProbe = (stage, script, predicate, label) => {
    if (!python) {
      setCheck(stage, false, "python3 executable not found in PATH");
      return;
    }
    const result = runCommand(python, ["-c", script]);
    const text = commandDetail(result);
    if (commandAvailable(result) && predicate(result.stdout ?? "")) {
      setCheck(stage, true, `${label}: ${text}`);
    } else {
      setCheck(
        stage,
        false,
        `${label} unavailable at ${python}: ${text}`,
      );
    }
  };

  runPythonProbe(
    "python-gi",
    "import gi; print(getattr(gi, '__version__', 'unknown'))",
    stdout => nonEmpty(stdout.trim()),
    "PyGObject",
  );
  runPythonProbe(
    "gi-gtk-3.0",
    'import gi; gi.require_version("Gtk", "3.0"); from gi.repository import Gtk; ' +
      'print(f"{Gtk.get_major_version()}.{Gtk.get_minor_version()}.{Gtk.get_micro_version()}")',
    stdout => /^3\.\d+(\.\d+)?\s*$/.test(stdout.trim()),
    "GTK 3.0 GI",
  );
  runPythonProbe(
    "gi-ibus-1.0",
    'import gi; gi.require_version("IBus", "1.0"); from gi.repository import IBus; ' +
      'print("IBus GI available")',
    stdout => stdout.includes("IBus GI available"),
    "IBus 1.0 GI",
  );

  const ibusDaemon = findExecutable("ibus-daemon");
  if (!ibusDaemon) {
    setCheck("ibus-daemon", false, "ibus-daemon executable not found in PATH");
  } else {
    const result = runCommand(ibusDaemon, ["--version"]);
    const text = commandDetail(result);
    if (commandAvailable(result) && text.includes("ibus-daemon")) {
      setCheck("ibus-daemon", true, `${ibusDaemon} (${text})`);
    } else {
      setCheck(
        "ibus-daemon",
        false,
        `ibus-daemon version check failed at ${ibusDaemon}: ${text}`,
      );
    }
  }

  const ibusCli = findExecutable("ibus");
  if (!ibusCli) {
    setCheck("ibus-cli", false, "ibus CLI executable not found in PATH");
  } else {
    const result = runCommand(ibusCli, ["version"]);
    const text = commandDetail(result);
    if (commandAvailable(result) && text.includes("IBus")) {
      setCheck("ibus-cli", true, `${ibusCli} (${text})`);
    } else {
      setCheck(
        "ibus-cli",
        false,
        `ibus version failed at ${ibusCli}: ${text}`,
      );
    }
  }

  const xvfb = findExecutable("Xvfb");
  if (!xvfb || !isExecutableFile(xvfb)) {
    setCheck("xvfb", false, "Xvfb executable not found in PATH");
  } else {
    setCheck("xvfb", true, `Xvfb executable at ${xvfb}`);
  }

  const dbusRunSession = findExecutable("dbus-run-session");
  if (!dbusRunSession) {
    setCheck(
      "dbus-run-session",
      false,
      "dbus-run-session executable not found in PATH",
    );
  } else {
    const result = runCommand(dbusRunSession, ["--version"]);
    const text = commandDetail(result);
    if (commandAvailable(result) && /dbus-run-session/i.test(text)) {
      setCheck(
        "dbus-run-session",
        true,
        `${dbusRunSession} (${text.split(/\r?\n/)[0]})`,
      );
    } else {
      setCheck(
        "dbus-run-session",
        false,
        `dbus-run-session version check failed at ${dbusRunSession}: ${text}`,
      );
    }
  }

  const xdotool = findExecutable("xdotool");
  if (!xdotool) {
    setCheck("xdotool", false, "xdotool executable not found in PATH");
  } else {
    const result = runCommand(xdotool, ["--version"]);
    const text = commandDetail(result);
    if (commandAvailable(result) && text.includes("xdotool")) {
      setCheck("xdotool", true, `${xdotool} (${text.split(/\r?\n/)[0]})`);
    } else {
      setCheck(
        "xdotool",
        false,
        `xdotool version check failed at ${xdotool}: ${text}`,
      );
    }
  }

  if (!isExecutableFile(ENGINE_BINARY)) {
    setCheck(
      "ibus-engine-simple",
      false,
      `IBus simple engine binary ${ENGINE_BINARY} is not executable`,
    );
  } else {
    setCheck(
      "ibus-engine-simple",
      true,
      `IBus simple engine binary at ${ENGINE_BINARY}`,
    );
  }

  let component;
  try {
    component = inspectComponent();
  } catch (error) {
    component = {
      ok: false,
      detail: `component inspection threw: ${compact(error.message)}`,
    };
  }
  if (!component || component.ok !== true) {
    setCheck(
      "ibus-simple-component",
      false,
      component?.detail || `IBus simple component ${ENGINE_COMPONENT_PATH} is unavailable`,
    );
  } else {
    setCheck(
      "ibus-simple-component",
      true,
      component.detail ||
        `IBus simple component ${ENGINE_COMPONENT_PATH} declares ${ENGINE_NAME}`,
    );
  }

  let modulePath = null;
  for (const candidate of imModuleCandidates) {
    if (isRegularFile(candidate)) {
      modulePath = candidate;
      break;
    }
  }
  if (!modulePath) {
    setCheck(
      "gtk-im-module",
      false,
      `GTK3 im-ibus.so module not found in known candidates: ${imModuleCandidates.join(", ")}`,
    );
  } else {
    setCheck("gtk-im-module", true, `GTK3 IBus IM module at ${modulePath}`);
  }

  const stages = PREFLIGHT_STAGE_IDS.map(stage =>
    checks.get(stage) ??
    buildCheck(stage, false, "preflight check did not produce a result"),
  );
  const missing = stages.find(check => check.status === "unavailable");
  if (missing) {
    return {
      status: "skipped",
      stages,
      skippedStage: missing.stage,
      reason: `SKIP: ${missing.stage} unavailable: ${missing.detail}`,
    };
  }
  return {
    status: "passed",
    stages,
    skippedStage: null,
    reason: null,
  };
}

const GLIB_WARNING_RE =
  /^\([^)]*\):\s+([A-Za-z][A-Za-z0-9_-]*)-([A-Z][A-Z0-9_]*)\s+\*\*:\s*(?:\d{2}:\d{2}:\d{2}(?:\.\d+)?:\s*)?(.*)$/;

const fatalPatterns = [
  /Traceback \(most recent call last\)/i,
  /Segmentation fault/i,
  /\bCRITICAL\b/,
  /\bFATAL\b/,
  /\bERROR\b/,
  /\[ibus-compose-helper\] failure=/,
  /\[ibus-compose-helper\] status=failed/,
  /unexpected helper error/i,
];

const benignFatalLines = [
  "A connection to the bus can't be made",
  "Errors from xkbcomp are not fatal to the X server",
];

export function parseDiagnostics(text, status, reason = "") {
  const rawText = typeof text === "string" ? text : "";
  const lines = rawText.split(/\r?\n/);
  const nonEmptyLines = lines.filter(line => line.trim().length > 0);
  const warningsByKey = new Map();
  const fatalLines = [];

  for (const line of lines) {
    const match = GLIB_WARNING_RE.exec(line.trim());
    if (match) {
      const [, tool, level, message] = match;
      const key = `${tool}\u0000${level}\u0000${message.trim()}`;
      const existing = warningsByKey.get(key);
      if (existing) {
        existing.occurrences += 1;
      } else {
        warningsByKey.set(key, {
          tool,
          level,
          message: message.trim(),
          occurrences: 1,
        });
      }
      continue;
    }
    if (benignFatalLines.some(benign => line.includes(benign))) continue;
    if (fatalPatterns.some(pattern => pattern.test(line))) {
      const normalized = line.trim();
      if (normalized && !fatalLines.includes(normalized)) {
        fatalLines.push(normalized);
      }
    }
  }

  if (status === "failed" && fatalLines.length === 0) {
    fatalLines.push(nonEmpty(reason) ? compact(reason) : "helper failed without a fatal log line");
  }

  return {
    gtkWarnings: [...warningsByKey.values()],
    fatalLines,
    lineCount: nonEmptyLines.length,
  };
}

export function normalizeObservation(raw) {
  const sessionRaw = isRecord(raw?.session) ? raw.session : {};
  const versionsRaw = isRecord(raw?.versions) ? raw.versions : {};
  const engineRaw = isRecord(raw?.engine) ? raw.engine : {};
  const gtkRaw = isRecord(raw?.gtk) ? raw.gtk : {};
  const fixtureRaw = isRecord(raw?.fixture) ? raw.fixture : {};
  const inputSequenceRaw = isRecord(raw?.inputSequence)
    ? raw.inputSequence
    : {};
  const commitSequenceRaw = isRecord(inputSequenceRaw.commit)
    ? inputSequenceRaw.commit
    : {};
  const cancelSequenceRaw = isRecord(inputSequenceRaw.cancel)
    ? inputSequenceRaw.cancel
    : {};
  const commitRaw = isRecord(raw?.commit) ? raw.commit : {};
  const cancelRaw = isRecord(raw?.cancel) ? raw.cancel : {};
  const snapshotsRaw = isRecord(raw?.entrySnapshots)
    ? raw.entrySnapshots
    : {};

  const session = {};
  for (const flag of REQUIRED_SESSION_FLAGS) {
    session[flag] = sessionRaw[flag] === true;
  }
  for (const key of Object.keys(REQUIRED_SESSION_ENVIRONMENT)) {
    session[key] = sessionRaw[key] ?? "";
  }

  const versions = {};
  for (const key of REQUIRED_VERSIONS_FIELDS) {
    versions[key] = versionsRaw[key] ?? "";
  }

  const engine = {};
  for (const key of REQUIRED_ENGINE_FIELDS) {
    const value = engineRaw[key];
    if (key === "engineListObserved" ||
        key === "engineProcessLaunched" ||
        key === "engineDbusObjectObserved") {
      engine[key] = value === true;
    } else {
      engine[key] = value ?? "";
    }
  }

  const gtk = {};
  for (const key of REQUIRED_GTK_FIELDS) {
    const value = gtkRaw[key];
    if (key === "entryFocusGained" || key === "x11WindowIdObserved") {
      gtk[key] = value === true;
    } else if (key === "windowFocusExitCode") {
      gtk[key] = Number.isInteger(value) ? value : value;
    } else {
      gtk[key] = value ?? "";
    }
  }

  const snapshots = {};
  for (const key of REQUIRED_ENTRY_SNAPSHOT_FIELDS) {
    snapshots[key] = snapshotsRaw[key];
  }

  const observation = {
    platform: raw?.platform ?? "",
    session,
    versions,
    engine,
    gtk,
    fixture: pickKeys(fixtureRaw, REQUIRED_CONTEXT_KEYS),
    inputSequence: {
      commit: pickKeys(commitSequenceRaw, [
        "chord",
        "hexDigits",
        "commitKey",
        "expectedPreedit",
        "expectedCommitText",
      ]),
      cancel: pickKeys(cancelSequenceRaw, [
        "chord",
        "hexDigits",
        "cancelKey",
        "expectedPreedit",
      ]),
    },
    commit: pickKeys(commitRaw, REQUIRED_COMMIT_KEYS),
    cancel: pickKeys(cancelRaw, REQUIRED_CANCEL_KEYS),
    entrySnapshots: snapshots,
  };
  return pickKeys(observation, REQUIRED_OBSERVATION_KEYS);
}

export function normalizeInputCommands(commands) {
  if (!Array.isArray(commands)) return [];
  return commands.map(command => ({
    phase: command?.phase ?? "",
    args: Array.isArray(command?.args) ? [...command.args] : [],
    exitCode: command?.exitCode ?? null,
  }));
}

export function cleanupStagesForRun(run) {
  const stages = [];
  if (
    typeof run?.session?.display === "string" &&
    /^:\d+$/.test(run.session.display) &&
    Number.isInteger(run.session.xvfbPid)
  ) {
    stages.push("xvfb");
  }
  if (run?.session?.dbusRunSessionLaunched === true) {
    stages.push("dbus-run-session");
  }
  if (Number.isInteger(run?.runtime?.daemonPid) && run.runtime.daemonPid > 0) {
    stages.push("ibus-daemon");
  }
  if (Array.isArray(run?.runtime?.enginePids) && run.runtime.enginePids.length > 0) {
    stages.push("ibus-engine-simple");
  }
  if (Number.isInteger(run?.runtime?.x11WindowId) && run.runtime.x11WindowId > 0) {
    stages.push("gtk-window");
  }
  if (typeof run?.runtime?.tempRoot === "string" && run.runtime.tempRoot.length > 0) {
    stages.push("temp-root");
  }
  return stages;
}

export function runCleanupOk(run) {
  const cleanup = run?.cleanup;
  if (!isRecord(cleanup)) return false;
  if (!Array.isArray(cleanup.leakedProcesses) || cleanup.leakedProcesses.length > 0) {
    return false;
  }
  if (
    cleanup.helperExitCode !== 0 ||
    cleanup.helperSignal !== null ||
    cleanup.helperTimedOut !== false
  ) {
    return false;
  }
  return cleanupFlags.every(flag => cleanup[flag] === true);
}

export function buildRunRecord({
  runIndex,
  raw,
  sessionEvidence,
  runtimeEvidence,
  inputCommands,
  cleanup,
  diagnostics,
  status,
  stage,
  reason,
  observation,
  observationChecksumValue,
}) {
  const run = {
    runIndex,
    status,
    reason,
    stage,
    observation: observation ?? null,
    observationChecksum: observationChecksumValue ?? null,
    session: sessionEvidence,
    runtime: runtimeEvidence,
    inputCommands: normalizeInputCommands(inputCommands),
    cleanup,
    diagnostics,
  };
  return run;
}

const rawSkippedStageAllowed = stage => KNOWN_SKIP_STAGES.includes(stage);

const failureRunForEarlyError = ({
  runIndex,
  stage,
  reason,
  sessionEvidence,
  runtimeEvidence,
  cleanup,
  diagnostics,
}) =>
  buildRunRecord({
    runIndex,
    sessionEvidence,
    runtimeEvidence,
    inputCommands: [],
    cleanup,
    diagnostics,
    status: "failed",
    stage,
    reason,
    observation: null,
    observationChecksumValue: null,
  });

export async function executeSession({
  runIndex,
  artifactDir = ARTIFACT_DIR,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  usedDisplays = new Set(),
  inheritedEnv = process.env,
}) {
  fs.mkdirSync(artifactDir, { recursive: true });
  const runDir = fs.mkdtempSync(path.join(artifactDir, `run-${runIndex}-`));
  const helperLogPath = path.join(runDir, "helper.log");
  const xvfbLogPath = path.join(runDir, "xvfb.log");
  const rawPath = path.join(runDir, "raw-helper.json");
  const addressFilePath = path.join(runDir, "dbus-session-address.txt");
  const tempRoot = prepareTempRoot();
  const logs = [toDisplayPath(helperLogPath), toDisplayPath(xvfbLogPath)];
  const helperStartedAt = isoNow();
  const helperStartedMs = Date.now();
  const xvfbStartedAt = isoNow();
  let xvfbFinishedAt = xvfbStartedAt;
  let xvfb = null;
  let child = null;
  let addressText = "";
  let raw = null;
  let rawParseError = null;

  fs.writeFileSync(helperLogPath, "");
  fs.writeFileSync(xvfbLogPath, "");

  let xvfbStartError = null;
  try {
    xvfb = await startXvfb({
      tempRoot,
      logPath: xvfbLogPath,
      usedDisplays,
      inheritedEnv,
    });
  } catch (error) {
    xvfbStartError = `Xvfb launch threw: ${compact(error.message ?? error)}`;
    xvfb = {
      ok: false,
      display: null,
      xvfbPid: null,
      child: null,
      detail: xvfbStartError,
    };
  }

  const sessionEnv = xvfb.ok
    ? buildSessionEnvironment({
        tempRoot,
        display: xvfb.display,
        inheritedEnv,
      })
    : buildSessionEnvironment({
        tempRoot,
        display: ":0",
        inheritedEnv,
      });

  let sessionEvidence = {
    display: xvfb.display ?? "",
    xvfbPid: xvfb.xvfbPid ?? null,
    dbusRunSessionLaunched: false,
    dbusRunSessionCommand: [],
    dbusSessionAddress: "",
    dbusSessionExited: false,
    privateBusSocketRemoved: false,
    isolatedEnvironment: true,
    helperExitCode: null,
    helperSignal: null,
    helperTimedOut: false,
  };
  let runtimeEvidence = {
    ibusAddress: "",
    daemonPid: null,
    enginePids: [],
    engineProcessExe: "",
    engineSignalSender: "",
    x11WindowId: null,
    helperStartedAt,
    helperFinishedAt: helperStartedAt,
    helperDurationMs: 0,
    xvfbStartedAt,
    xvfbFinishedAt: xvfbStartedAt,
    tempRoot,
    tempRootRemoved: false,
    rawHelperReportPath: toDisplayPath(rawPath),
    logs,
  };
  const cleanup = {
    helperExitCode: null,
    helperSignal: null,
    helperTimedOut: false,
    xvfbStopped: false,
    displaySocketRemoved: false,
    dbusSessionExited: false,
    privateBusSocketRemoved: false,
    daemonStopped: false,
    engineStopped: false,
    windowDestroyed: false,
    gtkConnectionClosed: false,
    ibusObserverUnsubscribed: false,
    tempRootRemoved: false,
    leakedProcesses: [],
  };
  let forcedCleanup = false;

  if (!xvfb.ok) {
    let earlyDiagnosticText = "";
    try {
      if (fs.existsSync(helperLogPath)) {
        earlyDiagnosticText = fs.readFileSync(helperLogPath, "utf8");
      }
    } catch {
      // Xvfb diagnostics below still describe the setup failure.
    }
    const diagnostics = parseDiagnostics(earlyDiagnosticText, "failed", xvfb.detail);
    const cleanupNow = {
      ...cleanup,
      xvfbStopped: true,
      displaySocketRemoved: true,
    };
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    } catch {
      // recorded below.
    }
    cleanupNow.tempRootRemoved = !fs.existsSync(tempRoot);
    runtimeEvidence = {
      ...runtimeEvidence,
      tempRootRemoved: cleanupNow.tempRootRemoved,
      xvfbFinishedAt: isoNow(),
    };
    const run = failureRunForEarlyError({
      runIndex,
      stage: "xvfb-start",
      reason: compact(xvfb.detail || "Xvfb failed to start"),
      sessionEvidence,
      runtimeEvidence,
      cleanup: cleanupNow,
      diagnostics,
    });
    return { run, cleanupOk: false };
  }

  const dbusSessionCommand = [
    "dbus-run-session",
    "--",
    "sh",
    "-c",
    ADDRESS_FILE_SCRIPT,
    "sh",
    toDisplayPath(addressFilePath),
    "python3",
    HELPER_PATH,
    "--raw-out",
    toDisplayPath(rawPath),
    "--temp-root",
    tempRoot,
    "--probe-display",
    xvfb.display,
  ];
  sessionEvidence = {
    ...sessionEvidence,
    dbusRunSessionCommand: dbusSessionCommand,
  };

  try {
    const helperFd = fs.openSync(helperLogPath, "a");
    child = spawn(
      "dbus-run-session",
      [
        "--",
        "sh",
        "-c",
        ADDRESS_FILE_SCRIPT,
        "sh",
        addressFilePath,
        "python3",
        HELPER_PATH,
        "--raw-out",
        rawPath,
        "--temp-root",
        tempRoot,
        "--probe-display",
        xvfb.display,
      ],
      {
        cwd: ROOT,
        env: sessionEnv,
        detached: true,
        stdio: ["ignore", helperFd, helperFd],
      },
    );
    fs.closeSync(helperFd);
  } catch (error) {
    rawParseError = `dbus-run-session spawn failed: ${compact(error.message)}`;
    child = null;
  }

  const wait = await waitForExitWithTimeout(child, timeoutMs);
  const helperFinishedAt = isoNow();
  const helperDurationMs = Math.max(0, Date.now() - helperStartedMs);
  const launched = Boolean(child?.pid);
  const helperExitCode = wait.exitCode ?? null;
  const helperSignal = wait.signal ?? null;
  const helperTimedOut = wait.timedOut;

  sessionEvidence = {
    ...sessionEvidence,
    dbusRunSessionLaunched: launched,
    dbusSessionExited: launched && wait.exited,
    helperExitCode,
    helperSignal,
    helperTimedOut,
  };
  cleanup.helperExitCode = helperExitCode;
  cleanup.helperSignal = helperSignal;
  cleanup.helperTimedOut = helperTimedOut;

  runtimeEvidence = {
    ...runtimeEvidence,
    helperFinishedAt,
    helperDurationMs,
  };

  try {
    if (fs.existsSync(addressFilePath)) {
      addressText = fs
        .readFileSync(addressFilePath, "utf8")
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(Boolean)
        .at(-1) ?? "";
    }
  } catch {
    addressText = "";
  }
  if (fs.existsSync(rawPath)) {
    try {
      raw = JSON.parse(fs.readFileSync(rawPath, "utf8"));
    } catch (error) {
      rawParseError = `raw helper report malformed: ${compact(error.message)}`;
      raw = null;
    }
  } else if (!rawParseError) {
    rawParseError = launched
      ? `helper exited ${helperExitCode ?? helperSignal ?? "unknown"} without a raw report`
      : "dbus-run-session launch failed";
  }

  let dbusSessionAddress = addressText;
  if (!nonEmpty(dbusSessionAddress) && raw?.session?.privateBusAddress) {
    dbusSessionAddress = String(raw.session.privateBusAddress);
  }
  sessionEvidence.dbusSessionAddress = dbusSessionAddress;
  runtimeEvidence.ibusAddress = raw?.runtime?.ibusAddress ?? "";
  runtimeEvidence.daemonPid = raw?.runtime?.daemonPid ?? null;
  runtimeEvidence.enginePids = Array.isArray(raw?.runtime?.enginePids)
    ? [...raw.runtime.enginePids]
    : [];
  runtimeEvidence.engineProcessExe = raw?.runtime?.engineProcessExe ?? "";
  runtimeEvidence.engineSignalSender = raw?.runtime?.engineSignalSender ?? "";
  runtimeEvidence.x11WindowId = raw?.runtime?.x11WindowId ?? null;

  let helperLogText = "";
  try {
    if (fs.existsSync(helperLogPath)) {
      helperLogText = fs.readFileSync(helperLogPath, "utf8");
    }
  } catch {
    // Missing or unreadable helper logs are diagnosed below.
  }
  const helperStages = [...helperLogText.matchAll(/\[ibus-compose-helper\] stage=([a-z0-9-]+)/g)]
    .map(match => match[1]);
  const lastHelperStage = helperStages.at(-1) ?? "private-session";

  // Deterministically verify/remove the private DBus socket. dbus-run-session
  // normally removes it; if a private daemon lingered, stop it and clear the
  // socket only after no private process remains.
  let busSocketPath = null;
  if (dbusSessionAddress.startsWith("unix:path=")) {
    busSocketPath = dbusSessionAddress
      .slice("unix:path=".length)
      .split(",")[0];
  }
  let privateBusSocketRemoved = busSocketPath
    ? !fs.existsSync(busSocketPath)
    : false;
  if (!privateBusSocketRemoved) {
    for (let index = 0; index < 20; index += 1) {
      if (!fs.existsSync(busSocketPath)) {
        privateBusSocketRemoved = true;
        break;
      }
      await delay(50);
    }
  }
  if (!privateBusSocketRemoved && busSocketPath) {
    const lingering = scanPrivateProcesses(tempRoot);
    if (lingering.length > 0) forcedCleanup = true;
    for (const processInfo of lingering) {
      try {
        process.kill(processInfo.pid, "SIGTERM");
      } catch {
        // already gone.
      }
    }
    if (lingering.length > 0) await delay(700);
    for (const processInfo of lingering) {
      if (isProcessAlive(processInfo.pid)) {
        try {
          process.kill(processInfo.pid, "SIGKILL");
        } catch {
          // already gone.
        }
      }
    }
    if (lingering.length > 0) await delay(200);
    if (!fs.existsSync(busSocketPath) || scanPrivateProcesses(tempRoot).length === 0) {
      if (fs.existsSync(busSocketPath)) {
        try {
          fs.unlinkSync(busSocketPath);
          forcedCleanup = true;
        } catch {
          // left in place and reported below.
        }
      }
      privateBusSocketRemoved = !fs.existsSync(busSocketPath);
    }
  }

  const xvfbStop = await stopXvfb(xvfb);
  const xvfbFinishedAtNow = isoNow();
  if (xvfbStop.forcedKill || xvfbStop.staleRemoved) forcedCleanup = true;
  cleanup.xvfbStopped = xvfbStop.stopped;
  cleanup.displaySocketRemoved = xvfbStop.displaySocketRemoved;
  cleanup.dbusSessionExited = launched && wait.exited;
  cleanup.privateBusSocketRemoved = privateBusSocketRemoved;
  sessionEvidence.privateBusSocketRemoved = privateBusSocketRemoved;
  runtimeEvidence.xvfbFinishedAt = xvfbFinishedAtNow;

  const rawCleanup = isRecord(raw?.cleanup) ? raw.cleanup : {};
  cleanup.daemonStopped = rawCleanup.daemonStopped === true;
  cleanup.engineStopped = rawCleanup.engineStopped === true;
  cleanup.windowDestroyed = rawCleanup.windowDestroyed === true;
  cleanup.gtkConnectionClosed = rawCleanup.gtkConnectionClosed === true;
  cleanup.ibusObserverUnsubscribed = rawCleanup.ibusObserverUnsubscribed === true;

  // Remove the isolated runtime tree, then force any private process that
  // still carries its environment markers before sealing cleanup.
  try {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  } catch {
    // Recorded below as an incomplete temp-root cleanup.
  }
  cleanup.tempRootRemoved = !fs.existsSync(tempRoot);
  runtimeEvidence.tempRootRemoved = cleanup.tempRootRemoved;

  const initialLeaks = scanPrivateProcesses(tempRoot);
  if (initialLeaks.length > 0) {
    forcedCleanup = true;
    for (const processInfo of initialLeaks) {
      try {
        process.kill(processInfo.pid, "SIGTERM");
      } catch {
        // already gone.
      }
    }
    await delay(700);
    for (const processInfo of initialLeaks) {
      if (isProcessAlive(processInfo.pid)) {
        try {
          process.kill(processInfo.pid, "SIGKILL");
        } catch {
          // already gone.
        }
      }
    }
    await delay(200);
  }
  cleanup.leakedProcesses = scanPrivateProcesses(tempRoot).map(
    item => item.description,
  );

  const trackedAlive = [
    ["xvfb", xvfb.xvfbPid],
    ["dbus-run-session", child?.pid],
    ["ibus-daemon", raw?.runtime?.daemonPid],
    ...runtimeEvidence.enginePids.map(pid => ["ibus-engine-simple", pid]),
  ].filter(([, pid]) => isProcessAlive(pid));
  for (const [name, pid] of trackedAlive) {
    const description = `pid=${pid} cmd=${readProcCommand(pid)} (${name})`;
    if (!cleanup.leakedProcesses.includes(description)) {
      cleanup.leakedProcesses.push(description);
    }
  }

  const cleanupOk =
    !forcedCleanup &&
    cleanupFlags.every(flag => cleanup[flag] === true) &&
    cleanup.leakedProcesses.length === 0 &&
    cleanup.helperExitCode === 0 &&
    cleanup.helperSignal === null &&
    cleanup.helperTimedOut === false;

  let status;
  let stage;
  let reason;
  let observation = null;
  let observationChecksumValue = null;

  if (!raw) {
    status = "failed";
    stage = lastHelperStage;
    reason = rawParseError || "helper did not produce a raw report";
  } else if (raw.status === "passed") {
    status = "passed";
    stage = "complete";
    reason = nonEmpty(raw.reason) ? raw.reason : PASSED_REASON;
  } else if (raw.status === "skipped") {
    status = "skipped";
    stage = raw.stage;
    reason =
      typeof raw.reason === "string" && raw.reason.startsWith("SKIP:")
        ? raw.reason
        : `SKIP: ${raw.reason ?? "helper reported an unavailable stage"}`;
    if (!rawSkippedStageAllowed(stage)) {
      status = "failed";
      stage = "cleanup";
      reason = `helper skipped at an unknown stage ${JSON.stringify(stage)}`;
    }
  } else {
    status = "failed";
    stage = raw.stage ?? lastHelperStage;
    reason = raw.reason ?? "helper failed without a reason";
  }

  // Fail closed when the helper reported passed but cleanup or diagnostics
  // contradicts it.
  if (status === "passed") {
    if (helperTimedOut || !launched || helperExitCode !== 0 || helperSignal !== null) {
      status = "failed";
      stage = "cleanup";
      reason = `helper did not exit cleanly (exit ${helperExitCode ?? "null"}, signal ${helperSignal ?? "null"}, timedOut ${helperTimedOut})`;
    } else if (!cleanupOk) {
      status = "failed";
      stage = "cleanup";
      reason = "deterministic cleanup verification failed";
    }
  } else if (status === "skipped" && !cleanupOk) {
    status = "failed";
    stage = "cleanup";
    reason = "cleanup failed while handling a skipped stage";
  }

  if (status === "passed") {
    try {
      observation = normalizeObservation(raw);
      validateObservation(observation, `${HELPER_PATH} raw observation`);
      observationChecksumValue = observationChecksum(observation);
    } catch (error) {
      status = "failed";
      stage = "commit";
      reason = `normalized observation failed strict validation: ${compact(error.message)}`;
      observation = null;
      observationChecksumValue = null;
    }
  }

  let diagnostics = parseDiagnostics(helperLogText, status, reason);
  if (status === "passed" && diagnostics.fatalLines.length > 0) {
    status = "failed";
    stage = "cleanup";
    reason = `fatal helper diagnostics observed: ${compact(diagnostics.fatalLines.join(" | "))}`;
    observation = null;
    observationChecksumValue = null;
    diagnostics = parseDiagnostics(helperLogText, status, reason);
  } else if (status === "failed" && diagnostics.fatalLines.length === 0) {
    diagnostics = parseDiagnostics(helperLogText, status, reason);
  }

  const run = buildRunRecord({
    runIndex,
    raw,
    sessionEvidence,
    runtimeEvidence,
    inputCommands: raw?.inputCommands ?? [],
    cleanup,
    diagnostics,
    status,
    stage,
    reason,
    observation,
    observationChecksumValue,
  });
  return { run, cleanupOk };
}

const repeatMetadata = ({
  requestedCount,
  attemptedRuns,
  passedRuns,
  identical,
  observationFieldsIdentical,
  checksumIdentical,
}) => ({
  requestedCount,
  attemptedRuns,
  passedRuns,
  identical,
  observationFieldsIdentical,
  checksumIdentical,
  comparedFields: ["observation", "observationChecksum"],
  ephemeralFieldsExcluded: [...EPHEMERAL_FIELDS_EXCLUDED],
});

const reportEnvelope = ({
  preflight,
  outcomes,
  requestedCount,
  command,
  generatedAt,
}) => {
  const runs = outcomes.map(outcome => outcome.run);
  const entries = outcomes.map(outcome => ({
    run: outcome.run,
    cleanupOk: outcome.cleanupOk ?? runCleanupOk(outcome.run),
  }));
  const cleanupStages = uniqueStrings(
    entries.flatMap(entry => cleanupStagesForRun(entry.run)),
  );
  const leakedProcesses = uniqueStrings(
    entries.flatMap(entry => entry.run.cleanup?.leakedProcesses ?? []),
  );
  const logs = uniqueStrings(
    entries.flatMap(entry => entry.run.runtime?.logs ?? []),
  );
  const allSessionsCleaned =
    entries.every(entry => entry.cleanupOk) && leakedProcesses.length === 0;
  return {
    runs,
    entries,
    cleanupStages,
    leakedProcesses,
    logs,
    allSessionsCleaned,
  };
};

export function buildReportFromRuns({
  preflight,
  outcomes = [],
  requestedCount = 2,
  command = `node ${ROUTE} --repeat 2`,
  generatedAt = isoNow(),
}) {
  const common = {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform: "linux",
    route: ROUTE,
    helper: HELPER_PATH,
    command,
    repeatCount: requestedCount,
    generatedAt,
    evidenceBoundary: EVIDENCE_BOUNDARY,
    checksumAlgorithm: CHECKSUM_ALGORITHM,
    checksumScope: CHECKSUM_SCOPE,
    preflight,
  };

  if (preflight.status === "skipped") {
    return {
      ...common,
      status: "skipped",
      reason: preflight.reason,
      observation: null,
      observationChecksum: null,
      runs: [],
      repeat: repeatMetadata({
        requestedCount,
        attemptedRuns: 0,
        passedRuns: 0,
        identical: false,
        observationFieldsIdentical: false,
        checksumIdentical: false,
      }),
      claims: { ...ALL_FALSE_CLAIMS },
      cleanup: {
        sessionsAttempted: 0,
        allSessionsCleaned: true,
        leakedProcesses: [],
        stages: [],
      },
      logs: [],
      skippedStage: preflight.skippedStage,
      failureStage: null,
    };
  }

  const { runs, entries, cleanupStages, leakedProcesses, logs, allSessionsCleaned } =
    reportEnvelope({ preflight, outcomes, requestedCount, command, generatedAt });
  const passedEntries = entries.filter(entry => entry.run.status === "passed");
  const skippedEntries = entries.filter(entry => entry.run.status === "skipped");
  const failedEntries = entries.filter(entry => entry.run.status === "failed");
  const passedRuns = passedEntries.length;

  const observationFieldsIdentical =
    passedRuns >= 2 &&
    canonicalJson(passedEntries[0].run.observation) ===
      canonicalJson(passedEntries[1].run.observation);
  const checksumIdentical =
    passedRuns >= 2 &&
    passedEntries.every(
      entry =>
        nonEmpty(entry.run.observationChecksum) &&
        entry.run.observationChecksum === passedEntries[0].run.observationChecksum,
    );
  const identical =
    requestedCount === 2 &&
    passedRuns === 2 &&
    runs.length === 2 &&
    observationFieldsIdentical &&
    checksumIdentical;
  const repeat = repeatMetadata({
    requestedCount,
    attemptedRuns: runs.length,
    passedRuns,
    identical,
    observationFieldsIdentical,
    checksumIdentical,
  });
  const cleanup = {
    sessionsAttempted: runs.length,
    allSessionsCleaned,
    leakedProcesses,
    stages: cleanupStages,
  };

  const skippedSameStage =
    skippedEntries.length > 0 &&
    skippedEntries.every(
      entry =>
        entry.run.stage === skippedEntries[0].run.stage &&
        entry.run.reason === skippedEntries[0].run.reason,
    );
  const skippedOnly =
    entries.length > 0 &&
    failedEntries.length === 0 &&
    passedEntries.length === 0 &&
    skippedEntries.length === entries.length &&
    skippedSameStage;

  if (skippedOnly && allSessionsCleaned && cleanupStages.length > 0) {
    return {
      ...common,
      status: "skipped",
      reason: skippedEntries[0].run.reason,
      observation: null,
      observationChecksum: null,
      runs,
      repeat,
      claims: { ...ALL_FALSE_CLAIMS },
      cleanup,
      logs,
      skippedStage: skippedEntries[0].run.stage,
      failureStage: null,
    };
  }

  const requiredCleanupStagesPresent = REQUIRED_CLEANUP_STAGE_NAMES.every(stage =>
    cleanupStages.includes(stage),
  );
  const passed =
    requestedCount === 2 &&
    runs.length === 2 &&
    passedRuns === 2 &&
    failedEntries.length === 0 &&
    skippedEntries.length === 0 &&
    allSessionsCleaned &&
    requiredCleanupStagesPresent &&
    identical &&
    logs.length >= 2;

  if (passed) {
    const observation = passedEntries[0].run.observation;
    const checksum = passedEntries[0].run.observationChecksum;
    return {
      ...common,
      status: "passed",
      reason: PASSED_REASON,
      observation,
      observationChecksum: checksum,
      runs,
      repeat,
      claims: { ...PASSED_CLAIMS },
      cleanup,
      logs,
      skippedStage: null,
      failureStage: null,
    };
  }

  const missingCleanupStages = REQUIRED_CLEANUP_STAGE_NAMES.filter(
    stage => !cleanupStages.includes(stage),
  );
  const cleanupFailed =
    runs.length > 0 &&
    (!allSessionsCleaned ||
      leakedProcesses.length > 0 ||
      (failedEntries.length === 0 && missingCleanupStages.length > 0));
  const cleanupDetail =
    !allSessionsCleaned || leakedProcesses.length > 0
      ? `deterministic cleanup or process termination failed; leaked=${leakedProcesses.length}`
      : `cleanup stages did not cover every started resource: missing ${missingCleanupStages.join(", ")}`;

  let failureStage = "repeat";
  let failureReason;
  if (failedEntries.length > 0) {
    failureStage = failedEntries[0].run.stage;
    const runReasons = failedEntries
      .map(entry => entry.run.reason)
      .filter(nonEmpty)
      .join("; ");
    failureReason = cleanupFailed
      ? `${runReasons}; cleanup: ${cleanupDetail}`
      : runReasons;
  } else if (cleanupFailed) {
    failureStage = "cleanup";
    const runReasons = skippedEntries
      .map(entry => entry.run.reason)
      .filter(nonEmpty);
    failureReason = runReasons.length > 0
      ? `${cleanupDetail}; ${runReasons.join("; ")}`
      : cleanupDetail;
  } else if (skippedEntries.length > 0) {
    failureStage = skippedEntries[0].run.stage;
    failureReason = `mixed session outcomes after repeat attempt: ${skippedEntries
      .map(entry => entry.run.reason)
      .join("; ")}`;
  } else {
    failureReason = `two repeat sessions did not produce repeat-identical passed observations (passed=${passedRuns}, attempted=${runs.length})`;
  }

  return {
    ...common,
    status: "failed",
    reason: nonEmpty(failureReason) ? failureReason : "probe failed",
    observation: null,
    observationChecksum: null,
    runs,
    repeat,
    claims: { ...ALL_FALSE_CLAIMS },
    cleanup,
    logs,
    skippedStage: null,
    failureStage,
  };
}

export async function runProbe(options = {}, dependencies = {}) {
  const requestedCount = options.repeatCount ?? 2;
  const artifactDir = options.artifactDir ?? ARTIFACT_DIR;
  const outPath = options.outPath ?? DEFAULT_OUT;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const command =
    options.command ??
    `node ${ROUTE} --repeat ${requestedCount} --out ${toDisplayPath(outPath)}`;
  const generatedAt = options.generatedAt ?? isoNow();
  const preflight =
    dependencies.preflight ??
    (() => runPreflight(dependencies.preflightDependencies ?? {}));
  const preflightResult = preflight();
  const execute =
    dependencies.executeSession ?? executeSession;
  const writeReport =
    dependencies.writeReport ??
    ((targetPath, report) => {
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.writeFileSync(
        targetPath,
        `${JSON.stringify(report, null, 2)}\n`,
        "utf8",
      );
    });

  const outcomes = [];
  const usedDisplays = new Set();
  if (preflightResult.status === "passed") {
    for (let runIndex = 1; runIndex <= requestedCount; runIndex += 1) {
      let outcome;
      try {
        outcome = await execute({
          runIndex,
          artifactDir,
          timeoutMs,
          usedDisplays,
          inheritedEnv: options.inheritedEnv ?? process.env,
        });
      } catch (error) {
        const run = failureRunForEarlyError({
          runIndex,
          stage: "private-session",
          reason: `session execution threw: ${compact(error.message)}`,
          sessionEvidence: {},
          runtimeEvidence: {},
          cleanup: { leakedProcesses: [] },
          diagnostics: {
            gtkWarnings: [],
            fatalLines: [`session execution threw: ${compact(error.message)}`],
            lineCount: 1,
          },
        });
        outcome = { run, cleanupOk: false };
      }
      outcomes.push(outcome);
      if (outcome.run.status !== "passed") break;
    }
  }

  let report = buildReportFromRuns({
    preflight: preflightResult,
    outcomes,
    requestedCount,
    command,
    generatedAt,
  });

  if (report.status !== "failed") {
    try {
      validateIbusCompositionReport(report, outPath);
    } catch (error) {
      report = {
        ...report,
        status: "failed",
        reason: `strict report validation failed: ${compact(error.message)}`,
        observation: null,
        observationChecksum: null,
        claims: { ...ALL_FALSE_CLAIMS },
        skippedStage: null,
        failureStage: "validation",
      };
    }
  }

  writeReport(outPath, report);
  return {
    report,
    exitCode: exitCodeForReport(report),
    outPath,
  };
}

const parseCliArgs = argv => {
  const args = {
    outPath: DEFAULT_OUT,
    artifactDir: ARTIFACT_DIR,
    repeatCount: 2,
    timeoutMs: DEFAULT_TIMEOUT_MS,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === "--help" || token === "-h") {
      args.help = true;
      continue;
    }
    if (!token.startsWith("--")) {
      throw new Error(`unexpected positional argument: ${token}`);
    }
    const value = argv[index + 1];
    if (value === undefined) {
      throw new Error(`missing value for ${token}`);
    }
    index += 1;
    if (token === "--out") {
      args.outPath = path.resolve(ROOT, value);
    } else if (token === "--artifact-dir") {
      args.artifactDir = path.resolve(ROOT, value);
    } else if (token === "--repeat") {
      const repeat = Number(value);
      if (!Number.isInteger(repeat) || repeat !== 2) {
        throw new Error("--repeat must be exactly 2 for a passed repeat claim");
      }
      args.repeatCount = repeat;
    } else if (token === "--timeout-ms") {
      const timeout = Number(value);
      if (!Number.isFinite(timeout) || timeout <= 0 || timeout > 120_000) {
        throw new Error("--timeout-ms must be a positive bounded integer");
      }
      args.timeoutMs = Math.round(timeout);
    } else {
      throw new Error(`unknown option: ${token}`);
    }
  }
  return args;
};

const printReportSummary = (report, outPath) => {
  console.log(`Linux GTK/IBus composition probe report: ${toDisplayPath(outPath)}`);
  console.log(`status: ${report.status}`);
  console.log(`boundary: ${report.evidenceBoundary}`);
  if (report.status === "passed") {
    console.log(`checksum: ${report.observationChecksum}`);
    console.log(
      `engine: ${report.observation.engine.activeName} (${report.observation.engine.componentName})`,
    );
    console.log(
      `repeat: ${report.repeat.passedRuns}/${report.repeat.attemptedRuns} identical=${report.repeat.identical}`,
    );
  } else if (report.status === "skipped") {
    console.log(`stage: ${report.skippedStage}`);
    console.log(report.reason);
  } else {
    console.log(`stage: ${report.failureStage ?? "unknown"}`);
    console.log(report.reason);
  }
};

async function main() {
  let args;
  try {
    args = parseCliArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`usage error: ${error.message}`);
    console.error(
      `usage: node ${ROUTE} [--repeat 2] [--out <report.json>] [--artifact-dir <dir>] [--timeout-ms <ms>]`,
    );
    process.exitCode = 2;
    return;
  }
  if (args.help) {
    console.log(
      `usage: node ${ROUTE} [--repeat 2] [--out <report.json>] [--artifact-dir <dir>] [--timeout-ms <ms>]`,
    );
    return;
  }
  try {
    const result = await runProbe(args);
    printReportSummary(result.report, result.outPath);
    process.exitCode = result.exitCode;
  } catch (error) {
    console.error(`probe crashed: ${compact(error.message ?? error)}`);
    process.exitCode = 1;
  }
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
const modulePath = fileURLToPath(import.meta.url);
if (invokedPath === modulePath) {
  main();
}
