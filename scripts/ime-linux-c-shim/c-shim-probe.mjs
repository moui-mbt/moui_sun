#!/usr/bin/env node

// Bounded runtime probe for the Sun Linux GTK3 IM-context C shim driving a
// real IBus simple-engine composition transaction under Xvfb and a private
// D-Bus session. The Node runner compiles the native helper, owns isolated
// session lifecycle, fail-closed prerequisite checks, normalization, repeat
// comparison, deterministic cleanup, and report emission. The Python helper
// observes real IBus engine D-Bus signals and the native C helper drives the
// shim's own GtkIMContext through real X11 key events.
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
  DETACHED_REASON,
  ENGINE_BINARY,
  ENGINE_COMPONENT_NAME,
  ENGINE_COMPONENT_PATH,
  ENGINE_NAME,
  ENGINE_OBJECT_PREFIX,
  ENGINE_SIGNAL_INTERFACE,
  EPHEMERAL_FIELDS_EXCLUDED,
  EVIDENCE_BOUNDARY,
  EXPECTED_KEY_DELIVERY_EVENT_SOURCE,
  EXPECTED_WINDOW_GEOMETRY,
  GTK_IM_MODULE_FILE_CANDIDATES,
  HELPER_KIND,
  HELPER_PATH,
  KNOWN_SKIP_STAGES,
  NATIVE_HELPER_KIND,
  NATIVE_HELPER_PATH,
  PASSED_CLAIMS,
  PASSED_REASON,
  PREFLIGHT_STAGE_IDS,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  REQUIRED_CANCEL_FIELDS,
  REQUIRED_CLEANUP_STAGE_NAMES,
  REQUIRED_COMMIT_FIELDS,
  REQUIRED_ENGINE_FIELDS,
  REQUIRED_ENTRY_SNAPSHOT_FIELDS,
  REQUIRED_GTK_FIELDS,
  REQUIRED_KEY_DELIVERY_FIELDS,
  REQUIRED_NATIVE_HELPER_REPORT_FIELDS,
  REQUIRED_OBSERVATION_KEYS,
  REQUIRED_SESSION_ENVIRONMENT,
  REQUIRED_SESSION_FLAGS,
  REQUIRED_SHIM_FIELDS,
  REQUIRED_VERSIONS_FIELDS,
  RESET_REASON,
  ROUTE,
  SHIM_SOURCE,
  canonicalJson,
  observationChecksum,
} from "./report-schema.mjs";
import {
  exitCodeForReport,
  validateNativeHelperReport,
  validateObservation,
  validateCShimReport,
} from "./validate-c-shim-report.mjs";
import {
  allocateDisplayNumber as sharedAllocateDisplayNumber,
  buildSessionEnvironment as sharedBuildSessionEnvironment,
  defaultRunCommand as sharedDefaultRunCommand,
  delay as sharedDelay,
  isProcessAlive as sharedIsProcessAlive,
  resolveExecutable as sharedResolveExecutable,
  scanPrivateProcesses as sharedScanPrivateProcesses,
  startXvfb as sharedStartXvfb,
  stopXvfb as sharedStopXvfb,
  toDisplayPath as sharedToDisplayPath,
  waitForExitWithTimeout as sharedWaitForExitWithTimeout,
} from "../ime-linux/ibus-composition-probe.mjs";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const ROOT = path.resolve(HERE, "..", "..");
export const ARTIFACT_DIR = path.join(ROOT, "artifacts", "ime-linux-c-shim");
const DEFAULT_OUT = path.join(
  ARTIFACT_DIR,
  "c-shim-composition-report.json",
);
const DEFAULT_TIMEOUT_MS = 60_000;
const XVFB_START_TIMEOUT_MS = 5_000;
const MAX_OUTPUT_CHARS = 600;
const NATIVE_BINARY_NAME = "c-shim-probe";
const BUILD_DIR_NAME = "build";

const ADDRESS_FILE_SCRIPT =
  'printf "%s\\n" "$DBUS_SESSION_BUS_ADDRESS" > "$1"; shift; exec "$@"';

const REQUIRED_CONTEXT_KEYS = ["text", "cursor", "selection"];

const cleanupFlags = [
  "xvfbStopped",
  "displaySocketRemoved",
  "dbusSessionExited",
  "privateBusSocketRemoved",
  "daemonStopped",
  "engineStopped",
  "windowDestroyed",
  "shimDisposed",
  "clientWindowCleared",
  "contextFocusedOut",
  "ibusObserverUnsubscribed",
  "ibusObserverConnectionClosed",
  "tempRootRemoved",
];

const SHIM_FLAG_KEYS = [
  "attachedContextObserved",
  "attachedContextDistinctFromFreshContext",
  "clientWindowSet",
  "contextFocusedIn",
  "detachedContextNull",
  "invalidHandleContextNull",
  "disposed",
];

const SHIM_NUMBER_KEYS = [
  "handleReturned",
  "resetReturnStatus",
  "preeditEndEvents",
  "detachedStateReturn",
  "detachedReasonReturn",
  "invalidHandleStateReturn",
  "unphasedCallbacks",
];

const SHIM_STATE_KEYS = ["status", "eventKind", "eventKindName", "reason"];

const GTK_FLAG_KEYS = [
  "windowX11IdObserved",
  "windowGeometryObserved",
  "windowMapped",
  "shimContextFocusIn",
  "entryCanFocus",
  "entryFocus",
  "captureCanFocus",
  "captureFocus",
];

export const delay = sharedDelay;
export const isProcessAlive = sharedIsProcessAlive;
export const scanPrivateProcesses = sharedScanPrivateProcesses;
export const waitForExitWithTimeout = sharedWaitForExitWithTimeout;
export const buildSessionEnvironment = sharedBuildSessionEnvironment;
export const allocateDisplayNumber = sharedAllocateDisplayNumber;
export const resolveExecutable = sharedResolveExecutable;
export const defaultRunCommand = sharedDefaultRunCommand;
export const toDisplayPath = sharedToDisplayPath;
export const startXvfb = sharedStartXvfb;
export const stopXvfb = sharedStopXvfb;

export const isoNow = () => new Date().toISOString();

const nonEmpty = value =>
  typeof value === "string" && value.trim().length > 0;

const isRecord = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const compact = (value, limit = MAX_OUTPUT_CHARS) => {
  const normalized = String(value ?? "").replace(/\s+/g, " ").trim();
  if (normalized.length <= limit) return normalized;
  return `${normalized.slice(0, limit - 3)}...`;
};

const uniqueStrings = values =>
  [
    ...new Set(
      values.filter(value => typeof value === "string" && value.length > 0),
    ),
  ];

const cloneValue = value => structuredClone(value);

const pickValue = (object, key, fallback) => {
  if (isRecord(object) && key in object && object[key] !== undefined) {
    return object[key];
  }
  return fallback;
};

const pickKeys = (object, keys) => {
  const selected = {};
  for (const key of keys) {
    if (isRecord(object) && key in object) {
      selected[key] = object[key];
    }
  }
  return selected;
};

const numberOrNull = value =>
  Number.isInteger(value) ? value : null;

const normalizeSnapshot = (value, fallback = { ...EMPTY_SNAPSHOT }) => {
  const raw = isRecord(value) ? value : {};
  return {
    text: typeof raw.text === "string" ? raw.text : fallback.text ?? "",
    cursor: Number.isInteger(raw.cursor) ? raw.cursor : fallback.cursor ?? 0,
    selection:
      raw.selection === null || isRecord(raw.selection)
        ? cloneValue(raw.selection)
        : fallback.selection ?? null,
  };
};

const EMPTY_SNAPSHOT = { text: "", cursor: 0, selection: null };

const normalizeState = value => {
  const raw = isRecord(value) ? value : {};
  return {
    status: Number.isInteger(raw.status) ? raw.status : null,
    eventKind: Number.isInteger(raw.eventKind) ? raw.eventKind : null,
    eventKindName:
      typeof raw.eventKindName === "string" ? raw.eventKindName : "",
    reason: typeof raw.reason === "string" ? raw.reason : "",
  };
};

export const buildDirFor = (
  artifactDir = ARTIFACT_DIR,
  buildDir = null,
) => buildDir ?? path.join(artifactDir, BUILD_DIR_NAME);

export const nativeBinaryPathFor = (
  artifactDir = ARTIFACT_DIR,
  buildDir = null,
) => path.join(buildDirFor(artifactDir, buildDir), NATIVE_BINARY_NAME);

export const buildHelperCommand = ({
  compiler,
  buildDir,
  cflags = [],
  libs = [],
}) => {
  const binaryPath = path.join(buildDir, NATIVE_BINARY_NAME);
  const args = [
    "-std=gnu11",
    "-O2",
    "-Wall",
    "-Wextra",
    "-Werror",
    "-I",
    "moui_sun_renderer/input/ime/host_engine/native",
    "-I",
    "moui_sun_renderer/input/ime/linux/native",
    ...cflags,
    "moui_sun_renderer/input/ime/host_engine/native/ime_engine.c",
    "moui_sun_renderer/input/ime/linux/native/linux_ime.c",
    NATIVE_HELPER_PATH,
    ...libs,
    "-lm",
    "-pthread",
    "-o",
    binaryPath,
  ];
  return { compiler, args, binaryPath };
};

const splitPkgConfigFlags = output =>
  String(output ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

const isExecutableFile = filePath => {
  try {
    const stats = fs.statSync(filePath);
    fs.accessSync(filePath, fs.constants.X_OK);
    return stats.isFile();
  } catch {
    return false;
  }
};

const isRegularFile = filePath => {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
};

export const defaultBuildHelper = ({
  compiler,
  buildDir,
  logPath = path.join(buildDir, "helper-build.log"),
  env = process.env,
}) => {
  try {
    fs.mkdirSync(buildDir, { recursive: true });
  } catch (error) {
    return {
      ok: false,
      detail: `cannot create build directory ${buildDir}: ${compact(error.message)}`,
      binaryPath: "",
      logPath,
    };
  }
  const pkg = spawnSync(
    "pkg-config",
    ["--cflags", "gtk+-3.0", "glib-2.0", "gio-2.0"],
    { cwd: ROOT, encoding: "utf8", timeout: 6_000, env },
  );
  const pkgLibs = spawnSync(
    "pkg-config",
    ["--libs", "gtk+-3.0", "glib-2.0", "gio-2.0"],
    { cwd: ROOT, encoding: "utf8", timeout: 6_000, env },
  );
  const cflags = splitPkgConfigFlags(pkg.stdout);
  const libs = splitPkgConfigFlags(pkgLibs.stdout);
  const build = buildHelperCommand({ compiler, buildDir, cflags, libs });
  let result;
  const pkgLines = [
    "$ pkg-config --cflags gtk+-3.0 glib-2.0 gio-2.0",
    "$ pkg-config --libs gtk+-3.0 glib-2.0 gio-2.0",
  ];
  let commandLine = "";
  if (pkg.status !== 0 || pkgLibs.status !== 0) {
    result = {
      status: 1,
      signal: null,
      stdout: "",
      stderr: compact(
        `pkg-config flags failed: ${pkg.stderr || pkgLibs.stderr || "unknown error"}`,
      ),
      error: null,
    };
  } else {
    result = spawnSync(build.compiler, build.args, {
      cwd: ROOT,
      encoding: "utf8",
      timeout: 45_000,
      env,
    });
    commandLine = `$ ${build.compiler} ${build.args.join(" ")}`;
  }
  const logText = [
    ...pkgLines,
    commandLine,
    `exitCode: ${result.status ?? "null"}`,
    `signal: ${result.signal ?? "null"}`,
    result.stdout ?? "",
    result.stderr ?? "",
    result.error ? `spawn error: ${result.error.message ?? result.error}` : "",
  ]
    .filter(line => line.length > 0)
    .join("\n");
  try {
    fs.writeFileSync(logPath, `${logText}\n`, "utf8");
  } catch {
    // The build result below still fails closed if compilation did not pass.
  }
  const ok = result.status === 0 && isExecutableFile(build.binaryPath);
  return {
    ok,
    detail: ok
      ? `${build.compiler} built ${toDisplayPath(build.binaryPath)} with -Wall -Wextra -Werror`
      : compact(
          `${result.stderr || result.stdout || result.error?.message || `exit ${result.status ?? "unknown"}`}`,
        ),
    binaryPath: build.binaryPath,
    logPath,
    exitCode: result.status ?? null,
    signal: result.signal ?? null,
  };
};

const inspectSimpleComponent = ({
  path: componentPath = ENGINE_COMPONENT_PATH,
  env = process.env,
} = {}) => {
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
  const python = resolveExecutable("python3") ?? "python3";
  const result = spawnSync(python, ["-c", script, componentPath], {
    cwd: ROOT,
    encoding: "utf8",
    timeout: 6_000,
    env,
  });
  if (result.status !== 0) {
    return {
      ok: false,
      detail: `cannot inspect ${componentPath}: ${compact(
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
  const checkExecutableFile =
    dependencies.isExecutableFile ?? isExecutableFile;
  const checkRegularFile = dependencies.isRegularFile ?? isRegularFile;
  const inspectComponent =
    dependencies.inspectComponent ?? (() => inspectSimpleComponent({}));
  const buildHelper =
    dependencies.buildHelper ?? defaultBuildHelper;
  const imModuleCandidates =
    dependencies.imModuleCandidates ?? GTK_IM_MODULE_FILE_CANDIDATES;
  const artifactDir = dependencies.artifactDir ?? ARTIFACT_DIR;
  const buildDir = buildDirFor(artifactDir, dependencies.buildDir ?? null);
  const compiler =
    dependencies.compiler ??
    process.env.CC ??
    findExecutable("cc");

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

  if (!compiler || !checkExecutableFile(compiler)) {
    setCheck("c-compiler", false, "C compiler executable not found in PATH");
  } else {
    const version = runCommand(compiler, ["--version"]);
    const text = commandDetail(version);
    if (
      commandAvailable(version) &&
      /(?:cc|gcc|clang|tcc)\b/i.test(text) &&
      /\d+\.\d+/.test(text)
    ) {
      setCheck("c-compiler", true, `${compiler} (${text.split(/\r?\n/)[0]})`);
    } else {
      setCheck(
        "c-compiler",
        false,
        `C compiler version check failed at ${compiler}: ${text}`,
      );
    }
  }

  const pkgVersions = {};
  let pkgDetail = "";
  let pkgAvailable = true;
  for (const [field, packageName] of [
    ["gtk", "gtk+-3.0"],
    ["glib", "glib-2.0"],
    ["gio", "gio-2.0"],
  ]) {
    const result = runCommand("pkg-config", [
      "--modversion",
      packageName,
    ]);
    const versionText = String(result.stdout ?? "").trim();
    if (!commandAvailable(result) || !versionText) {
      pkgAvailable = false;
      pkgDetail = `${packageName} unavailable: ${commandDetail(result)}`;
      break;
    }
    pkgVersions[field] = versionText;
  }
  if (pkgAvailable) {
    pkgDetail =
      `gtk+-3.0=${pkgVersions.gtk}, glib-2.0=${pkgVersions.glib}, gio-2.0=${pkgVersions.gio}`;
  }
  setCheck("c-gtk-dev", pkgAvailable, pkgDetail);

  const compilerAvailable = checks.get("c-compiler")?.status === "available";
  const pkgConfigAvailable = checks.get("c-gtk-dev")?.status === "available";
  if (!compilerAvailable || !pkgConfigAvailable) {
    setCheck(
      "c-shim-build",
      false,
      "C compiler or GTK/GLib/Gio pkg-config development files unavailable",
    );
  } else {
    const buildLogPath = path.join(buildDir, "helper-build.log");
    let build;
    try {
      build = buildHelper({
        compiler,
        buildDir,
        logPath: buildLogPath,
        cflags: [],
        libs: [],
      });
    } catch (error) {
      build = {
        ok: false,
        detail: `build helper threw: ${compact(error.message ?? error)}`,
        logPath: buildLogPath,
      };
    }
    if (build?.ok === true) {
      setCheck(
        "c-shim-build",
        true,
        build.detail || `native helper built at ${toDisplayPath(build.binaryPath)}`,
      );
    } else {
      setCheck(
        "c-shim-build",
        false,
        build?.detail || "native C shim helper build failed",
      );
    }
  }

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
      setCheck(stage, false, `${label} unavailable at ${python}: ${text}`);
    }
  };

  runPythonProbe(
    "python-gi",
    "import gi; print(getattr(gi, '__version__', 'unknown'))",
    stdout => nonEmpty(stdout.trim()),
    "PyGObject",
  );
  runPythonProbe(
    "gi-gio-2.0",
    'import gi; gi.require_version("Gio", "2.0"); from gi.repository import Gio; ' +
      'print("Gio GI available")',
    stdout => stdout.includes("Gio GI available"),
    "Gio 2.0 GI",
  );

  const ibusDaemon = findExecutable("ibus-daemon");
  if (!ibusDaemon) {
    setCheck("ibus-daemon", false, "ibus-daemon executable not found in PATH");
  } else {
    const result = runCommand(ibusDaemon, ["--version"]);
    const text = commandDetail(result);
    if (commandAvailable(result) && text.includes("ibus-daemon")) {
      setCheck("ibus-daemon", true, `${ibusDaemon} (${text.split(/\r?\n/)[0]})`);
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
      setCheck("ibus-cli", true, `${ibusCli} (${text.split(/\r?\n/)[0]})`);
    } else {
      setCheck(
        "ibus-cli",
        false,
        `ibus version failed at ${ibusCli}: ${text}`,
      );
    }
  }

  const xvfb = findExecutable("Xvfb");
  if (!xvfb || !checkExecutableFile(xvfb)) {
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

  if (!checkExecutableFile(ENGINE_BINARY)) {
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
      component?.detail ||
        `IBus simple component ${ENGINE_COMPONENT_PATH} is unavailable`,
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
    if (checkRegularFile(candidate)) {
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

  const stages = PREFLIGHT_STAGE_IDS.map(
    stage =>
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
  /\[c-shim-compose-helper\] failure=/,
  /\[c-shim-compose-helper\] status=failed/,
  /\[c-shim-probe\] (?:cannot|unknown argument|.*required)\b/,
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
    fatalLines.push(
      nonEmpty(reason)
        ? compact(reason)
        : "helper failed without a fatal log line",
    );
  }

  return {
    gtkWarnings: [...warningsByKey.values()],
    fatalLines,
    lineCount: nonEmptyLines.length,
  };
}

export function normalizeObservation(raw) {
  const rawSession = isRecord(raw?.session) ? raw.session : {};
  const rawVersions = isRecord(raw?.versions) ? raw.versions : {};
  const rawEngine = isRecord(raw?.engine) ? raw.engine : {};
  const rawGtk = isRecord(raw?.gtk) ? raw.gtk : {};
  const rawShim = isRecord(raw?.shim) ? raw.shim : {};
  const rawKeyDelivery = isRecord(raw?.keyDelivery)
    ? raw.keyDelivery
    : {};
  const rawInputSequence = isRecord(raw?.inputSequence)
    ? raw.inputSequence
    : {};
  const rawCommitSequence = isRecord(rawInputSequence.commit)
    ? rawInputSequence.commit
    : {};
  const rawCancelSequence = isRecord(rawInputSequence.cancel)
    ? rawInputSequence.cancel
    : {};
  const rawCommit = isRecord(raw?.commit) ? raw.commit : {};
  const rawCancel = isRecord(raw?.cancel) ? raw.cancel : {};
  const rawSnapshots = isRecord(raw?.entrySnapshots)
    ? raw.entrySnapshots
    : {};

  const session = {};
  for (const flag of REQUIRED_SESSION_FLAGS) {
    session[flag] = rawSession[flag] === true;
  }
  for (const key of Object.keys(REQUIRED_SESSION_ENVIRONMENT)) {
    session[key] = rawSession[key] ?? "";
  }

  const versions = {};
  for (const key of REQUIRED_VERSIONS_FIELDS) {
    versions[key] = rawVersions[key] ?? "";
  }

  const engine = {};
  for (const key of REQUIRED_ENGINE_FIELDS) {
    const value = rawEngine[key];
    if (
      key === "engineListObserved" ||
      key === "engineProcessLaunched" ||
      key === "engineDbusObjectObserved"
    ) {
      engine[key] = value === true;
    } else {
      engine[key] = value ?? "";
    }
  }

  const gtk = {};
  for (const key of REQUIRED_GTK_FIELDS) {
    const value = rawGtk[key];
    if (GTK_FLAG_KEYS.includes(key)) {
      gtk[key] = value === true;
    } else if (key === "windowFocusExitCode") {
      gtk[key] = Number.isInteger(value) ? value : null;
    } else if (key === "windowGeometry") {
      const geometry = isRecord(value) ? value : {};
      gtk[key] = {
        x: Number.isInteger(geometry.x) ? geometry.x : null,
        y: Number.isInteger(geometry.y) ? geometry.y : null,
        width: Number.isInteger(geometry.width) ? geometry.width : null,
        height: Number.isInteger(geometry.height) ? geometry.height : null,
      };
    } else {
      gtk[key] = typeof value === "string" ? value : "";
    }
  }

  const shim = {};
  for (const key of REQUIRED_SHIM_FIELDS) {
    const value = rawShim[key];
    if (SHIM_FLAG_KEYS.includes(key)) {
      shim[key] = value === true;
    } else if (SHIM_NUMBER_KEYS.includes(key)) {
      shim[key] = Number.isInteger(value) ? value : null;
    } else if (
      key === "initialState" ||
      key === "commitState" ||
      key === "cancelAfterEscapeState" ||
      key === "resetImmediateState" ||
      key === "resetPostPumpState"
    ) {
      shim[key] = normalizeState(value);
    } else if (
      key === "commitMappedCallbacks" ||
      key === "cancelMappedCallbacks" ||
      key === "resetMappedCallbacks"
    ) {
      shim[key] = Array.isArray(value) ? cloneValue(value) : [];
    } else {
      shim[key] = typeof value === "string" ? value : "";
    }
  }

  const keyDelivery = {
    driver: typeof rawKeyDelivery.driver === "string" ? rawKeyDelivery.driver : "",
    eventSource:
      typeof rawKeyDelivery.eventSource === "string"
        ? rawKeyDelivery.eventSource
        : "",
    windowFocusExitCode: Number.isInteger(rawKeyDelivery.windowFocusExitCode)
      ? rawKeyDelivery.windowFocusExitCode
      : null,
    widgetKeyPressEvents: Number.isInteger(rawKeyDelivery.widgetKeyPressEvents)
      ? rawKeyDelivery.widgetKeyPressEvents
      : null,
    widgetKeyReleaseEvents: Number.isInteger(
      rawKeyDelivery.widgetKeyReleaseEvents,
    )
      ? rawKeyDelivery.widgetKeyReleaseEvents
      : null,
    directFilterCalls: Number.isInteger(rawKeyDelivery.directFilterCalls)
      ? rawKeyDelivery.directFilterCalls
      : null,
    directFilterHandled: Number.isInteger(rawKeyDelivery.directFilterHandled)
      ? rawKeyDelivery.directFilterHandled
      : null,
    observedPressKeyvals: Array.isArray(rawKeyDelivery.observedPressKeyvals)
      ? [...rawKeyDelivery.observedPressKeyvals]
      : [],
    observedReleaseKeyvals: Array.isArray(
      rawKeyDelivery.observedReleaseKeyvals,
    )
      ? [...rawKeyDelivery.observedReleaseKeyvals]
      : [],
    allXdotoolCommandsExitedZero:
      rawKeyDelivery.allXdotoolCommandsExitedZero === true,
  };

  const inputSequence = {
    commit: {
      chord: Array.isArray(rawCommitSequence.chord)
        ? [...rawCommitSequence.chord]
        : [],
      chordArguments: Array.isArray(rawCommitSequence.chordArguments)
        ? [...rawCommitSequence.chordArguments]
        : [],
      hexDigits: Array.isArray(rawCommitSequence.hexDigits)
        ? [...rawCommitSequence.hexDigits]
        : [],
      commitKey:
        typeof rawCommitSequence.commitKey === "string"
          ? rawCommitSequence.commitKey
          : "",
      expectedPreedit: Array.isArray(rawCommitSequence.expectedPreedit)
        ? [...rawCommitSequence.expectedPreedit]
        : [],
      expectedCommitText:
        typeof rawCommitSequence.expectedCommitText === "string"
          ? rawCommitSequence.expectedCommitText
          : "",
    },
    cancel: {
      chord: Array.isArray(rawCancelSequence.chord)
        ? [...rawCancelSequence.chord]
        : [],
      chordArguments: Array.isArray(rawCancelSequence.chordArguments)
        ? [...rawCancelSequence.chordArguments]
        : [],
      hexDigits: Array.isArray(rawCancelSequence.hexDigits)
        ? [...rawCancelSequence.hexDigits]
        : [],
      cancelKey:
        typeof rawCancelSequence.cancelKey === "string"
          ? rawCancelSequence.cancelKey
          : "",
      resetMethod:
        typeof rawCancelSequence.resetMethod === "string"
          ? rawCancelSequence.resetMethod
          : "",
      expectedPreedit: Array.isArray(rawCancelSequence.expectedPreedit)
        ? [...rawCancelSequence.expectedPreedit]
        : [],
    },
  };

  const commit = {
    preeditUpdates: Array.isArray(rawCommit.preeditUpdates)
      ? cloneValue(rawCommit.preeditUpdates)
      : [],
    preeditVisibleBeforeCommit: rawCommit.preeditVisibleBeforeCommit === true,
    commitEvents: Array.isArray(rawCommit.commitEvents)
      ? cloneValue(rawCommit.commitEvents)
      : [],
    hidePreeditEvents: Number.isInteger(rawCommit.hidePreeditEvents)
      ? rawCommit.hidePreeditEvents
      : null,
    preeditHiddenAfterCommit: rawCommit.preeditHiddenAfterCommit === true,
    entryBeforeCommit: normalizeSnapshot(rawCommit.entryBeforeCommit),
    entryAfterCommit: normalizeSnapshot(rawCommit.entryAfterCommit, {
      text: "é",
      cursor: 1,
      selection: null,
    }),
    entryTextChanged: rawCommit.entryTextChanged === true,
    committedText:
      typeof rawCommit.committedText === "string" ? rawCommit.committedText : "",
    preeditAfterCommit:
      typeof rawCommit.preeditAfterCommit === "string"
        ? rawCommit.preeditAfterCommit
        : "",
    mappedCallbacks: Array.isArray(rawCommit.mappedCallbacks)
      ? cloneValue(rawCommit.mappedCallbacks)
      : [],
  };

  const committedFallback = {
    text: "é",
    cursor: 1,
    selection: null,
  };
  const cancel = {
    preeditUpdates: Array.isArray(rawCancel.preeditUpdates)
      ? cloneValue(rawCancel.preeditUpdates)
      : [],
    preeditVisibleBeforeCancel: rawCancel.preeditVisibleBeforeCancel === true,
    escapeHidePreeditEvents: Number.isInteger(rawCancel.escapeHidePreeditEvents)
      ? rawCancel.escapeHidePreeditEvents
      : null,
    resetHidePreeditEvents: Number.isInteger(rawCancel.resetHidePreeditEvents)
      ? rawCancel.resetHidePreeditEvents
      : null,
    hidePreeditEvents: Number.isInteger(rawCancel.hidePreeditEvents)
      ? rawCancel.hidePreeditEvents
      : null,
    commitEvents: Array.isArray(rawCancel.commitEvents)
      ? cloneValue(rawCancel.commitEvents)
      : [],
    noCommitOnCancel: rawCancel.noCommitOnCancel === true,
    entryBeforeCancel: normalizeSnapshot(
      rawCancel.entryBeforeCancel,
      committedFallback,
    ),
    entryAfterEscape: normalizeSnapshot(
      rawCancel.entryAfterEscape,
      committedFallback,
    ),
    entryAfterCancel: normalizeSnapshot(
      rawCancel.entryAfterCancel,
      committedFallback,
    ),
    entryTextUnchanged: rawCancel.entryTextUnchanged === true,
    preeditAfterEscape:
      typeof rawCancel.preeditAfterEscape === "string"
        ? rawCancel.preeditAfterEscape
        : "",
    preeditAfterResetImmediate:
      typeof rawCancel.preeditAfterResetImmediate === "string"
        ? rawCancel.preeditAfterResetImmediate
        : "",
    preeditAfterResetPump:
      typeof rawCancel.preeditAfterResetPump === "string"
        ? rawCancel.preeditAfterResetPump
        : "",
    preeditClearedAfterReset: rawCancel.preeditClearedAfterReset === true,
    mappedCallbacks: Array.isArray(rawCancel.mappedCallbacks)
      ? cloneValue(rawCancel.mappedCallbacks)
      : [],
    resetMappedCallbacks: Array.isArray(rawCancel.resetMappedCallbacks)
      ? cloneValue(rawCancel.resetMappedCallbacks)
      : [],
  };

  const snapshots = {};
  for (const key of REQUIRED_ENTRY_SNAPSHOT_FIELDS) {
    snapshots[key] = normalizeSnapshot(rawSnapshots[key]);
  }

  const observation = {
    platform: typeof raw?.platform === "string" ? raw.platform : "",
    session,
    versions,
    engine,
    gtk,
    shim,
    keyDelivery,
    inputSequence,
    commit,
    cancel,
    entrySnapshots: snapshots,
  };
  return pickKeys(observation, REQUIRED_OBSERVATION_KEYS);
}

export function normalizeInputCommands(commands) {
  if (!Array.isArray(commands)) return [];
  return commands.map(command => ({
    phase: typeof command?.phase === "string" ? command.phase : "",
    args: Array.isArray(command?.args) ? [...command.args] : [],
    exitCode: Number.isInteger(command?.exitCode) ? command.exitCode : null,
  }));
}

export function cleanupStagesForRun(run) {
  const stages = [];
  if (
    typeof run?.session?.display === "string" &&
    /^:\d+$/.test(run.session.display) &&
    Number.isInteger(run.session.xvfbPid) &&
    run.session.xvfbPid > 0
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
  if (
    nonEmpty(run?.runtime?.cHelperBinaryPath) ||
    nonEmpty(run?.runtime?.nativeRawReportPath) ||
    run?.observation?.shim?.attachedContextObserved === true
  ) {
    stages.push("shim-bridge");
  }
  if (nonEmpty(run?.runtime?.tempRoot)) {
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
  return {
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
}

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

const prepareTempRoot = () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "cshim-gtk-ibus-"));
  try {
    for (const directory of ["home", "config", "data", "cache"]) {
      fs.mkdirSync(path.join(tempRoot, directory), { recursive: true });
    }
    fs.mkdirSync(path.join(tempRoot, "runtime"), {
      recursive: true,
      mode: 0o700,
    });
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

const readProcCommand = pid => {
  try {
    const raw = fs.readFileSync(`/proc/${pid}/cmdline`, "utf8");
    return raw.replaceAll("\0", " ").trim();
  } catch {
    return "<unreadable>";
  }
};

const validateNativeSkipMetadata = (nativeRaw, rawSkillStage, file) => {
  const keys = Object.keys(nativeRaw ?? {});
  for (const key of REQUIRED_NATIVE_HELPER_REPORT_FIELDS) {
    if (!keys.includes(key)) {
      throw new Error(`${file}: native helper report is missing ${key}`);
    }
  }
  if (
    nativeRaw.schemaVersion !== 1 ||
    nativeRaw.kind !== NATIVE_HELPER_KIND ||
    nativeRaw.platform !== "linux" ||
    !["passed", "skipped"].includes(nativeRaw.status)
  ) {
    throw new Error(`${file}: native helper report metadata is malformed`);
  }
  if (nativeRaw.status === "skipped") {
    if (!nonEmpty(nativeRaw.reason) || !nativeRaw.reason.startsWith("SKIP:")) {
      throw new Error(`${file}: skipped native helper report lacks a SKIP: reason`);
    }
    if (!KNOWN_SKIP_STAGES.includes(nativeRaw.stage)) {
      throw new Error(
        `${file}: skipped native helper report stage ${JSON.stringify(nativeRaw.stage)} is unknown`,
      );
    }
    if (nonEmpty(rawSkillStage) && nativeRaw.stage !== rawSkillStage) {
      throw new Error(
        `${file}: native helper skip stage ${nativeRaw.stage} does not match helper stage ${rawSkillStage}`,
      );
    }
  }
  if (
    !isRecord(nativeRaw.cleanup) ||
    !isRecord(nativeRaw.runtime) ||
    typeof nativeRaw.gtk !== "object" ||
    typeof nativeRaw.shim !== "object" ||
    typeof nativeRaw.keyDelivery !== "object"
  ) {
    throw new Error(`${file}: native helper report structure is malformed`);
  }
};

export async function executeSession({
  runIndex,
  artifactDir = ARTIFACT_DIR,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  usedDisplays = new Set(),
  inheritedEnv = process.env,
  nativeBinaryPath = nativeBinaryPathFor(artifactDir),
}) {
  fs.mkdirSync(artifactDir, { recursive: true });
  const runDir = fs.mkdtempSync(path.join(artifactDir, `run-${runIndex}-`));
  const helperLogPath = path.join(runDir, "helper.log");
  const xvfbLogPath = path.join(runDir, "xvfb.log");
  const nativeLogPath = path.join(runDir, "native.log");
  const rawPath = path.join(runDir, "raw-helper.json");
  const nativeCopiedPath = path.join(runDir, "native.json");
  const addressFilePath = path.join(runDir, "dbus-session-address.txt");
  const tempRoot = prepareTempRoot();
  const logs = [
    toDisplayPath(helperLogPath),
    toDisplayPath(xvfbLogPath),
    toDisplayPath(nativeLogPath),
  ];
  const helperStartedAt = isoNow();
  const helperStartedMs = Date.now();
  const xvfbStartedAt = isoNow();
  let xvfb = null;
  let child = null;
  let addressText = "";
  let raw = null;
  let rawParseError = null;
  let nativeRaw = null;
  let nativeCopyError = null;

  fs.writeFileSync(helperLogPath, "");
  fs.writeFileSync(xvfbLogPath, "");
  fs.writeFileSync(nativeLogPath, "");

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
    cHelperBinaryPath: nonEmpty(nativeBinaryPath)
      ? toDisplayPath(nativeBinaryPath)
      : "",
    helperStartedAt,
    helperFinishedAt: helperStartedAt,
    helperDurationMs: 0,
    xvfbStartedAt,
    xvfbFinishedAt: xvfbStartedAt,
    tempRoot,
    tempRootRemoved: false,
    rawHelperReportPath: toDisplayPath(rawPath),
    nativeRawReportPath: "",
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
    shimDisposed: false,
    clientWindowCleared: false,
    contextFocusedOut: false,
    ibusObserverUnsubscribed: false,
    ibusObserverConnectionClosed: false,
    tempRootRemoved: false,
    leakedProcesses: [],
  };
  let forcedCleanup = false;

  if (!xvfb.ok) {
    let earlyDiagnosticText = "";
    try {
      earlyDiagnosticText = fs.readFileSync(xvfbLogPath, "utf8");
    } catch {
      // Xvfb diagnostics below still describe the setup failure.
    }
    const diagnostics = parseDiagnostics(
      earlyDiagnosticText,
      "failed",
      xvfb.detail,
    );
    cleanup.xvfbStopped = true;
    cleanup.displaySocketRemoved = true;
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    } catch {
      // recorded below.
    }
    cleanup.tempRootRemoved = !fs.existsSync(tempRoot);
    runtimeEvidence = {
      ...runtimeEvidence,
      tempRootRemoved: cleanup.tempRootRemoved,
      xvfbFinishedAt: isoNow(),
    };
    const run = failureRunForEarlyError({
      runIndex,
      stage: "xvfb-start",
      reason: compact(xvfb.detail || "Xvfb failed to start"),
      sessionEvidence,
      runtimeEvidence,
      cleanup,
      diagnostics,
    });
    return { run, cleanupOk: false };
  }

  const dbusSessionArgs = [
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
    "--native-binary",
    toDisplayPath(nativeBinaryPath),
    "--native-log",
    toDisplayPath(nativeLogPath),
  ];
  sessionEvidence = {
    ...sessionEvidence,
    dbusRunSessionCommand: ["dbus-run-session", ...dbusSessionArgs],
  };

  try {
    const helperFd = fs.openSync(helperLogPath, "a");
    child = spawn("dbus-run-session", dbusSessionArgs, {
      cwd: ROOT,
      env: sessionEnv,
      detached: true,
      stdio: ["ignore", helperFd, helperFd],
    });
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
      addressText =
        fs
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
  runtimeEvidence.ibusAddress =
    typeof raw?.runtime?.ibusAddress === "string" ? raw.runtime.ibusAddress : "";
  runtimeEvidence.daemonPid = numberOrNull(raw?.runtime?.daemonPid);
  runtimeEvidence.enginePids = Array.isArray(raw?.runtime?.enginePids)
    ? [...raw.runtime.enginePids]
    : [];
  runtimeEvidence.engineProcessExe =
    typeof raw?.runtime?.engineProcessExe === "string"
      ? raw.runtime.engineProcessExe
      : "";
  runtimeEvidence.engineSignalSender =
    typeof raw?.runtime?.engineSignalSender === "string"
      ? raw.runtime.engineSignalSender
      : "";
  runtimeEvidence.x11WindowId = numberOrNull(raw?.runtime?.x11WindowId);

  // Copy the native helper's report out of the temp root before deterministic
  // cleanup removes the private session tree.
  const rawNativePath =
    typeof raw?.runtime?.nativeRawReportPath === "string"
      ? raw.runtime.nativeRawReportPath
      : "";
  let nativeSourcePath = rawNativePath;
  if (!nativeSourcePath || !fs.existsSync(nativeSourcePath)) {
    const fallbackNativePath = path.join(tempRoot, "native.json");
    if (fs.existsSync(fallbackNativePath)) nativeSourcePath = fallbackNativePath;
  }
  if (nativeSourcePath && fs.existsSync(nativeSourcePath)) {
    try {
      fs.copyFileSync(nativeSourcePath, nativeCopiedPath);
      runtimeEvidence.nativeRawReportPath = toDisplayPath(nativeCopiedPath);
      try {
        nativeRaw = JSON.parse(fs.readFileSync(nativeCopiedPath, "utf8"));
      } catch (error) {
        nativeCopyError = `native helper report malformed: ${compact(error.message)}`;
      }
    } catch (error) {
      nativeCopyError = `cannot copy native helper report: ${compact(error.message)}`;
    }
  } else if (nonEmpty(rawNativePath)) {
    nativeCopyError = `native helper report ${rawNativePath} is missing`;
  }

  let helperLogText = "";
  try {
    if (fs.existsSync(helperLogPath)) {
      helperLogText = fs.readFileSync(helperLogPath, "utf8");
    }
  } catch {
    // Missing or unreadable helper logs are diagnosed below.
  }
  const helperStages = [
    ...helperLogText.matchAll(
      /\[c-shim-compose-helper\] stage=([a-z0-9-]+)/g,
    ),
  ].map(match => match[1]);
  const lastHelperStage = helperStages.at(-1) ?? "private-session";

  // Deterministically verify/remove the private DBus socket.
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
    if (
      !fs.existsSync(busSocketPath) ||
      scanPrivateProcesses(tempRoot).length === 0
    ) {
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
  cleanup.shimDisposed = rawCleanup.shimDisposed === true;
  cleanup.clientWindowCleared = rawCleanup.clientWindowCleared === true;
  cleanup.contextFocusedOut = rawCleanup.contextFocusedOut === true;
  cleanup.ibusObserverUnsubscribed =
    rawCleanup.ibusObserverUnsubscribed === true;
  cleanup.ibusObserverConnectionClosed =
    rawCleanup.ibusObserverConnectionClosed === true;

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
    stage = nativeCopyError ? "c-shim-runtime" : lastHelperStage;
    reason =
      rawParseError ||
      (launched
        ? "helper did not produce a raw report"
        : "dbus-run-session did not launch");
  } else if (raw.kind !== HELPER_KIND || raw.schemaVersion !== 1) {
    status = "failed";
    stage = "private-session";
    reason = "helper raw report kind/schema mismatch";
  } else if (raw.status === "passed") {
    status = "passed";
    stage = "complete";
    reason = PASSED_REASON;
    if (raw.reason !== PASSED_REASON && !nonEmpty(raw.reason)) {
      status = "failed";
      stage = "c-shim-runtime";
      reason = "passed helper report lacks a bounded composition reason";
    }
  } else if (raw.status === "skipped") {
    status = "skipped";
    stage = raw.stage;
    reason =
      typeof raw.reason === "string" && raw.reason.startsWith("SKIP:")
        ? raw.reason
        : `SKIP: ${raw.reason ?? "helper reported an unavailable stage"}`;
    if (!KNOWN_SKIP_STAGES.includes(stage)) {
      status = "failed";
      stage = "cleanup";
      reason = `helper skipped at an unknown stage ${JSON.stringify(stage)}`;
    }
  } else {
    status = "failed";
    stage =
      typeof raw.stage === "string" && raw.stage.length > 0
        ? raw.stage
        : lastHelperStage;
    reason =
      typeof raw.reason === "string" && raw.reason.length > 0
        ? raw.reason
        : "helper failed without a reason";
  }

  if (status === "passed") {
    if (
      helperTimedOut ||
      !launched ||
      helperExitCode !== 0 ||
      helperSignal !== null
    ) {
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
    if (nativeCopyError) {
      status = "failed";
      stage = "c-shim-runtime";
      reason = compact(nativeCopyError);
    } else if (!nativeRaw) {
      status = "failed";
      stage = "c-shim-runtime";
      reason = "native C helper passed without a readable native report";
    } else {
      try {
        observation = normalizeObservation(raw.observation);
        validateObservation(observation, `${HELPER_PATH} raw observation`);
      } catch (error) {
        status = "failed";
        stage = "commit";
        reason = `normalized observation failed strict validation: ${compact(error.message)}`;
        observation = null;
      }
      if (status === "passed") {
        try {
          validateNativeHelperReport(
            nativeRaw,
            observation,
            normalizeInputCommands(raw.inputCommands),
            runtimeEvidence,
            `${toDisplayPath(nativeCopiedPath)} native report`,
          );
          observationChecksumValue = observationChecksum(observation);
        } catch (error) {
          status = "failed";
          stage = "c-shim-runtime";
          reason = `native helper report validation failed: ${compact(error.message)}`;
          observation = null;
          observationChecksumValue = null;
        }
      }
    }
  } else if (status === "skipped") {
    if (nativeCopyError) {
      status = "failed";
      stage = "c-shim-runtime";
      reason = compact(nativeCopyError);
    } else if (nativeRaw) {
      try {
        validateNativeSkipMetadata(
          nativeRaw,
          stage,
          `${toDisplayPath(nativeCopiedPath)} native report`,
        );
      } catch (error) {
        status = "failed";
        stage = "c-shim-runtime";
        reason = compact(error.message);
      }
    } else if (
      nonEmpty(raw?.runtime?.nativeRawReportPath) &&
      !nativeCopyError
    ) {
      status = "failed";
      stage = "c-shim-runtime";
      reason = "helper recorded a native report path but no native report was readable";
    }
  }

  let nativeLogText = "";
  try {
    if (fs.existsSync(nativeLogPath)) {
      nativeLogText = fs.readFileSync(nativeLogPath, "utf8");
    }
  } catch {
    // Missing or unreadable native logs are diagnosed below.
  }
  const diagnosticText = `${helperLogText}\n${nativeLogText}`;
  let diagnostics = parseDiagnostics(diagnosticText, status, reason);
  if (
    (status === "passed" || status === "skipped") &&
    diagnostics.fatalLines.length > 0
  ) {
    status = "failed";
    stage = "cleanup";
    reason = `fatal helper diagnostics observed: ${compact(diagnostics.fatalLines.join(" | "))}`;
    observation = null;
    observationChecksumValue = null;
    diagnostics = parseDiagnostics(diagnosticText, status, reason);
  } else if (status === "failed" && diagnostics.fatalLines.length === 0) {
    diagnostics = parseDiagnostics(diagnosticText, status, reason);
  }

  const run = buildRunRecord({
    runIndex,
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
  outcomes,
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

const nativeLogPathForRun = run => {
  const logs = Array.isArray(run?.runtime?.logs) ? run.runtime.logs : [];
  return (
    logs.find(log => typeof log === "string" && log.endsWith("native.log")) ??
    ""
  );
};

const notRunNativeHelper = () => ({
  kind: NATIVE_HELPER_KIND,
  schemaVersion: 1,
  source: NATIVE_HELPER_PATH,
  status: "not-run",
  reportPath: "",
  logPath: "",
});

const deriveNativeHelper = ({ preflight, entries }) => {
  if (preflight.status === "skipped" || entries.length === 0) {
    return notRunNativeHelper();
  }
  const firstRun = entries[0].run;
  const reportPath =
    typeof firstRun.runtime?.nativeRawReportPath === "string"
      ? firstRun.runtime.nativeRawReportPath
      : "";
  const logPath = nativeLogPathForRun(firstRun);
  if (reportPath && logPath) {
    return {
      kind: NATIVE_HELPER_KIND,
      schemaVersion: 1,
      source: NATIVE_HELPER_PATH,
      status: firstRun.status === "passed" ? "passed" : "skipped",
      reportPath,
      logPath,
    };
  }
  return notRunNativeHelper();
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
      nativeHelper: notRunNativeHelper(),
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

  const {
    runs,
    entries,
    cleanupStages,
    leakedProcesses,
    logs,
    allSessionsCleaned,
  } = reportEnvelope({ outcomes });
  const nativeHelper = deriveNativeHelper({ preflight, entries });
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
        entry.run.observationChecksum ===
          passedEntries[0].run.observationChecksum,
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
      nativeHelper,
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

  const requiredCleanupStagesPresent = REQUIRED_CLEANUP_STAGE_NAMES.every(
    stage => cleanupStages.includes(stage),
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
    logs.length >= 2 &&
    passedEntries.every(entry => entry.run.inputCommands.length === 13) &&
    nativeHelper.status === "passed" &&
    nonEmpty(nativeHelper.reportPath) &&
    nonEmpty(nativeHelper.logPath);

  if (passed) {
    const observation = passedEntries[0].run.observation;
    const checksum = passedEntries[0].run.observationChecksum;
    return {
      ...common,
      nativeHelper,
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
    nativeHelper,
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
  const preflightDependencies = dependencies.preflightDependencies ?? {};
  const preflight =
    dependencies.preflight ??
    (() =>
      runPreflight({
        artifactDir,
        ...preflightDependencies,
      }));
  const preflightResult = preflight();
  const execute = dependencies.executeSession ?? executeSession;
  const writeReport =
    dependencies.writeReport ??
    ((targetPath, report) => {
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      const temporaryPath = `${targetPath}.tmp`;
      fs.writeFileSync(
        temporaryPath,
        `${JSON.stringify(report, null, 2)}\n`,
        "utf8",
      );
      fs.renameSync(temporaryPath, targetPath);
    });
  const nativeBinaryPath =
    dependencies.nativeBinaryPath ??
    nativeBinaryPathFor(
      preflightDependencies.artifactDir ?? artifactDir,
      preflightDependencies.buildDir ?? null,
    );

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
          nativeBinaryPath,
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
      validateCShimReport(report, outPath);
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
  console.log(`Linux C-shim GTK/IBus composition probe report: ${toDisplayPath(outPath)}`);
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
