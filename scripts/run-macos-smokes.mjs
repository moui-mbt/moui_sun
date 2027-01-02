#!/usr/bin/env node

// Run the moved macOS Sun host smokes and verify their behavior markers.
// A hosted runner without a usable desktop session is reported as blocked,
// never as passed and never as physical-desktop L3 evidence.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const defaultRepoRoot = resolve(scriptDir, "..");

export const EVIDENCE_BOUNDARY = "behavior-evidence-not-physical-desktop-L3";
export const DEFAULT_TIMEOUT_MS = 120_000;
export const DEFAULT_GRACE_MS = 5_000;
export const DEFAULT_KILL_WAIT_MS = 2_000;
export const DEFAULT_KILL_POLL_MS = 25;
export const DEFAULT_DRAIN_MS = 100;
export const DEFAULT_MAX_OUTPUT_BYTES = 16 * 1024 * 1024;

export const DESKTOP_UNAVAILABLE_PATTERN =
  /(windowserver|cgsconnection|cgwindow|unable to (?:open|create).*window|no .*display|gui session|nsapplication.*(?:nil|fail)|not associated with a window server|kcgerror)/i;

export const DEFAULT_CHECKS = [
  {
    name: "macos_metal_smoke",
    packagePath: "tests/macos_metal_smoke",
    marker: "Metal text smoke passed",
    required: [
      {
        label: "real Metal glyph coverage",
        pattern: /MoUI metal text smoke passed glyph-coverage-shape zero-ink-control/,
      },
    ],
    forbidden: ["MoUI metal text smoke skipped"],
  },
  {
    name: "macos_sun_drag_smoke",
    packagePath: "tests/macos_sun_drag_smoke",
    marker: "drag frames",
    required: [
      {
        label: "recorded frames",
        pattern: /MoUI macOS drag smoke: frames=([1-9]\d*)\b/,
      },
    ],
    forbidden: [
      "MoUI macOS drag smoke focus retention failed",
    ],
  },
  {
    name: "macos_sun_ime_smoke",
    packagePath: "tests/macos_sun_ime_smoke",
    marker: "native IME markers",
    required: [
      "MoUI native IME commit delete passed",
      "MoUI native IME cursor update passed",
      "MoUI native IME scroll anchor passed",
      "MoUI native IME scale DPR anchor passed",
      "MoUI native IME resize anchor passed",
    ],
    forbidden: ["MoUI native IME runtime failed"],
  },
];

const delay = milliseconds =>
  new Promise(resolveDelay => {
    setTimeout(resolveDelay, Math.max(1, milliseconds));
  });

function createOutputCapture(maxBytes) {
  const stdoutChunks = [];
  const stderrChunks = [];
  let remaining = Math.max(0, maxBytes);
  let truncated = false;

  const append = (chunks, chunk) => {
    if (remaining <= 0) {
      truncated = true;
      return;
    }
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    const kept = bytes.subarray(0, Math.min(bytes.length, remaining));
    if (kept.length < bytes.length) truncated = true;
    chunks.push(kept);
    remaining -= kept.length;
  };

  return {
    stdout: chunk => append(stdoutChunks, chunk),
    stderr: chunk => append(stderrChunks, chunk),
    toString() {
      return (
        Buffer.concat(stdoutChunks).toString("utf8") +
        Buffer.concat(stderrChunks).toString("utf8")
      );
    },
    get truncated() {
      return truncated;
    },
  };
}

function processGroupAlive(pid, killProcess) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    killProcess(-pid, 0);
    return true;
  } catch (error) {
    if (error?.code === "ESRCH" || error?.code === "ENOENT") return false;
    return error?.code === "EPERM";
  }
}

function signalProcessTree(child, pid, signal, killProcess) {
  if (Number.isInteger(pid) && pid > 0) {
    try {
      killProcess(-pid, signal);
      return signal;
    } catch (error) {
      if (error?.code === "ESRCH" || error?.code === "ENOENT") return null;
    }
  }
  try {
    child?.kill?.(signal);
    return signal;
  } catch {
    return null;
  }
}

function destroyPipes(child) {
  for (const stream of [child?.stdout, child?.stderr]) {
    try {
      if (stream && !stream.destroyed && typeof stream.destroy === "function") {
        stream.destroy();
      }
    } catch {
      // Destroying inherited pipes is best-effort.
    }
  }
}

function detachChild(child) {
  try {
    child?.unref?.();
  } catch {
    // Detaching the child handle is best-effort.
  }
}

function waitForStreamsClosed(child, maxMs) {
  const streams = [child?.stdout, child?.stderr].filter(Boolean);
  if (streams.length === 0) return Promise.resolve();
  if (streams.every(stream => stream.destroyed || stream.readableEnded)) {
    return Promise.resolve();
  }
  return Promise.race([
    Promise.all(
      streams.map(
        stream =>
          new Promise(resolveStream => {
            if (stream.destroyed || stream.readableEnded) {
              resolveStream();
              return;
            }
            const done = () => resolveStream();
            stream.once("close", done);
            stream.once("end", done);
            stream.once("error", done);
          }),
      ),
    ),
    delay(maxMs),
  ]);
}

async function terminateLeftoverGroup(
  pid,
  { graceMs, killWaitMs, killPollMs, killProcess },
) {
  if (!processGroupAlive(pid, killProcess)) return;
  try {
    killProcess(-pid, "SIGTERM");
  } catch (error) {
    if (error?.code === "ESRCH" || error?.code === "ENOENT") return;
  }

  const graceDeadline = Date.now() + graceMs;
  while (Date.now() < graceDeadline && processGroupAlive(pid, killProcess)) {
    await delay(Math.min(killPollMs, graceDeadline - Date.now()));
  }
  if (processGroupAlive(pid, killProcess)) {
    try {
      killProcess(-pid, "SIGKILL");
    } catch (error) {
      if (error?.code === "ESRCH" || error?.code === "ENOENT") return;
    }
  }

  const killDeadline = Date.now() + killWaitMs;
  while (Date.now() < killDeadline && processGroupAlive(pid, killProcess)) {
    await delay(Math.min(killPollMs, killDeadline - Date.now()));
  }
}

export async function runBoundedProcess(command, options = {}) {
  const commandList = Array.isArray(command)
    ? command.map(value => String(value))
    : [];
  if (commandList.length === 0) {
    throw new TypeError("command list must be a non-empty array");
  }

  const {
    cwd,
    env = process.env,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    graceMs = DEFAULT_GRACE_MS,
    killWaitMs = DEFAULT_KILL_WAIT_MS,
    killPollMs = DEFAULT_KILL_POLL_MS,
    drainMs = DEFAULT_DRAIN_MS,
    maxOutputBytes = DEFAULT_MAX_OUTPUT_BYTES,
    spawnImpl = spawn,
    killProcess = process.kill,
  } = options;

  const capture = createOutputCapture(maxOutputBytes);
  let child;
  try {
    child = spawnImpl(commandList[0], commandList.slice(1), {
      cwd,
      env,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    return {
      output: "",
      exitCode: null,
      signal: null,
      timedOut: false,
      error,
    };
  }
  if (!child || typeof child.on !== "function") {
    return {
      output: "",
      exitCode: null,
      signal: null,
      timedOut: false,
      error: new TypeError("spawn implementation did not return a child process"),
    };
  }

  let spawnError = null;
  let exitInfo = null;
  let resolveExit;
  const exitPromise = new Promise(resolveExitPromise => {
    resolveExit = resolveExitPromise;
  });
  const recordExit = (code, signal, error = null) => {
    if (exitInfo) return;
    exitInfo = {
      exitCode: code ?? null,
      signal: signal ?? null,
      error,
    };
    resolveExit(exitInfo);
  };

  child.stdout?.on?.("data", chunk => capture.stdout(chunk));
  child.stderr?.on?.("data", chunk => capture.stderr(chunk));
  child.on("error", error => {
    spawnError = error;
    recordExit(null, null, error);
  });
  child.on("exit", (code, signal) => recordExit(code, signal));
  child.on("close", (code, signal) => {
    if (!exitInfo) recordExit(code, signal);
  });

  let resolveTimeout;
  const timeoutPromise = new Promise(resolveTimeoutPromise => {
    resolveTimeout = resolveTimeoutPromise;
  });
  const timeoutHandle = setTimeout(
    () => resolveTimeout(),
    Math.max(0, timeoutMs),
  );

  const outcome = await Promise.race([
    exitPromise.then(info => ({ type: "exit", info })),
    timeoutPromise.then(() => ({ type: "timeout" })),
  ]);
  clearTimeout(timeoutHandle);

  const pid = Number.isInteger(child.pid) ? child.pid : 0;
  if (outcome.type === "exit") {
    if (spawnError) {
      destroyPipes(child);
      detachChild(child);
      return {
        output: capture.toString(),
        exitCode: null,
        signal: null,
        timedOut: false,
        error: spawnError,
      };
    }
    await terminateLeftoverGroup(pid, {
      graceMs,
      killWaitMs,
      killPollMs,
      killProcess,
    });
    await waitForStreamsClosed(child, drainMs);
    destroyPipes(child);
    detachChild(child);
    return {
      output: capture.toString(),
      exitCode: outcome.info.exitCode,
      signal: outcome.info.signal,
      timedOut: false,
      error: capture.truncated
        ? { code: "ENOBUFS", message: "smoke output exceeded bounded buffer" }
        : null,
    };
  }

  const terminationError = { code: "ETIMEDOUT" };
  let lastSignal = signalProcessTree(child, pid, "SIGTERM", killProcess);
  destroyPipes(child);

  const treeAlive = () =>
    pid > 0 ? processGroupAlive(pid, killProcess) : exitInfo === null;
  const graceDeadline = Date.now() + graceMs;
  while (Date.now() < graceDeadline && treeAlive()) {
    await delay(Math.min(killPollMs, graceDeadline - Date.now()));
  }
  if (treeAlive()) {
    const killSignal = signalProcessTree(child, pid, "SIGKILL", killProcess);
    if (killSignal) lastSignal = killSignal;
    const killDeadline = Date.now() + killWaitMs;
    while (Date.now() < killDeadline && treeAlive()) {
      await delay(Math.min(killPollMs, killDeadline - Date.now()));
    }
    if (treeAlive()) {
      try {
        child.kill?.("SIGKILL");
      } catch {
        // Direct-child SIGKILL is best-effort after group escalation.
      }
    }
  }
  if (!exitInfo) {
    await Promise.race([exitPromise, delay(Math.min(drainMs, killWaitMs))]);
  }
  destroyPipes(child);
  detachChild(child);
  return {
    output: capture.toString(),
    exitCode: exitInfo?.exitCode ?? null,
    signal: exitInfo?.signal ?? lastSignal,
    timedOut: true,
    error: capture.truncated
      ? { code: "ENOBUFS", message: "smoke output exceeded bounded buffer" }
      : terminationError,
  };
}

export function reportExitCode(status) {
  return status === "failed" ? 1 : 0;
}

function evaluateCheck(check, command, run, logPath) {
  const output = run.output;
  const missing = [];
  if (Array.isArray(check.required)) {
    for (const requirement of check.required) {
      const found =
        typeof requirement === "string"
          ? output.includes(requirement)
          : requirement.pattern.test(output);
      if (!found) missing.push(requirement.label ?? requirement);
    }
  }
  const forbidden = (check.forbidden ?? []).filter(marker =>
    output.includes(marker),
  );
  const timedOut = run.timedOut === true || run.error?.code === "ETIMEDOUT";
  const processFailed = timedOut || Boolean(run.error) || run.exitCode !== 0;
  const markerFailed = missing.length > 0 || forbidden.length > 0;
  const cleanNonTimeoutExit =
    !timedOut &&
    !run.error &&
    run.signal == null &&
    run.exitCode !== null &&
    run.exitCode !== undefined;

  let status = "passed";
  if (processFailed || markerFailed) {
    status =
      cleanNonTimeoutExit && DESKTOP_UNAVAILABLE_PATTERN.test(output)
        ? "blocked"
        : "failed";
  }

  return {
    name: check.name,
    command: command.join(" "),
    marker: check.marker,
    status,
    exitCode: run.exitCode ?? null,
    signal: run.signal ?? null,
    timedOut,
    missing,
    forbidden,
    logPath,
  };
}

export async function runMacosSmokes(options = {}) {
  const repoRoot = options.repoRoot ?? defaultRepoRoot;
  const outDir = options.outDir ?? resolve(repoRoot, "artifacts/macos-smokes");
  const checks = options.checks ?? DEFAULT_CHECKS;
  const spawnImpl = options.spawn ?? spawn;
  const killProcess = options.killProcess ?? process.kill;
  const printOutput = options.printOutput !== false;
  const env = {
    ...(options.env ?? process.env),
    MOUI_PDFIUM_DISABLE_PREBUILD_PDFIUM: "1",
  };

  mkdirSync(outDir, { recursive: true });

  const results = [];
  for (const check of checks) {
    const command = Array.isArray(check.command)
      ? check.command
      : ["moon", "run", check.packagePath, "--target", "native"];
    const run = await runBoundedProcess(command, {
      cwd: repoRoot,
      env,
      timeoutMs: options.timeoutMs,
      graceMs: options.graceMs,
      killWaitMs: options.killWaitMs,
      killPollMs: options.killPollMs,
      drainMs: options.drainMs,
      maxOutputBytes: options.maxOutputBytes,
      spawnImpl,
      killProcess,
    });

    const logPath = join(outDir, `${check.name}.log`);
    writeFileSync(logPath, run.output);
    if (printOutput) process.stdout.write(run.output);
    results.push(evaluateCheck(check, command, run, logPath));
  }

  const status = results.some(check => check.status === "failed")
    ? "failed"
    : results.some(check => check.status === "blocked")
      ? "blocked"
      : "passed";
  const reportPath = join(outDir, "report.json");
  const report = {
    schemaVersion: 1,
    kind: "moui-sun-macos-smokes",
    evidenceBoundary: EVIDENCE_BOUNDARY,
    status,
    checks: results,
  };
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  return { report, reportPath };
}

async function main() {
  const { report, reportPath } = await runMacosSmokes({ printOutput: true });
  console.log(`macOS Sun smoke report: ${reportPath}`);
  for (const check of report.checks) {
    console.log(
      `${check.name}: ${check.status} (exit=${check.exitCode ?? "none"}${
        check.timedOut ? ", timed out" : ""
      })`,
    );
    if (check.status === "blocked") {
      console.log(
        `::warning title=macOS Sun smoke blocked::${check.name} could not use a desktop session; see ${check.logPath}`,
      );
    }
    if (check.missing.length > 0) {
      console.log(`  missing: ${check.missing.join(", ")}`);
    }
    if (check.forbidden.length > 0) {
      console.log(`  forbidden: ${check.forbidden.join(", ")}`);
    }
  }
  if (report.status === "failed") {
    process.exitCode = 1;
  }
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : "";
const modulePath = fileURLToPath(import.meta.url);
if (invokedPath === modulePath) {
  await main();
}
