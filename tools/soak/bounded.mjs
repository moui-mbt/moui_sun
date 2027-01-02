// Real-process bounded-soak harness support.
//
// This module spawns a real workload, captures its JSONL stdout/stderr and
// exit lifecycle, records host load snapshots before/during/after the
// observation, and builds a normalized bounded-soak report. It never fills
// missing samples or invents timing/memory values.

import { spawn, spawnSync } from "node:child_process";
import {
  arch,
  constants as osConstants,
  cpus,
  freemem,
  loadavg,
  platform,
  totalmem,
} from "node:os";
import {
  SOAK_BOUNDED_SOAK_BOUNDARY,
  SOAK_BOUNDED_SOAK_KILL_ESCALATION_SECONDS,
  SOAK_BOUNDED_SOAK_SAMPLE_SOURCE,
  SOAK_BOUNDED_GPU_OFFSCREEN_BOUNDARY,
  SOAK_GPU_OFFSCREEN_FRAME_TIMING_SCOPE,
  SOAK_GPU_OFFSCREEN_SCALE_FACTOR,
  SOAK_GPU_OFFSCREEN_SCENE_HEIGHT,
  SOAK_GPU_OFFSCREEN_SCENE_WIDTH,
  SOAK_GPU_OFFSCREEN_SCENARIO,
  SOAK_REPORT_KIND,
  SOAK_SCHEMA_VERSION,
  SOAK_WORKLOAD_PROTOCOL,
} from "./report_schema.mjs";
import { assessBoundedSoakWindow, parseWorkloadProtocol } from "./protocol.mjs";
import { roundTo, summarizeFrameMs } from "./deterministic.mjs";

export const BOUNDED_SOAK_STDOUT_MAX_CHARS = 64 * 1024 * 1024;
export const BOUNDED_SOAK_STDERR_MAX_CHARS = 4 * 1024 * 1024;

const SIGNAL_NUMBERS = osConstants.signals ?? {};

function signalExitCode(signal) {
  const number = SIGNAL_NUMBERS[signal];
  return Number.isFinite(number) ? 128 + number : 128;
}

function reportExitCode({ rawExitCode, signal, timedOut, spawnError }) {
  if (typeof rawExitCode === "number") return rawExitCode;
  if (timedOut) return 124;
  if (typeof signal === "string" && signal.length > 0) {
    return signalExitCode(signal);
  }
  if (spawnError) return 127;
  return 1;
}

function parseProcessTable(output) {
  const rows = [];
  for (const rawLine of output.split("\n")) {
    const line = rawLine.trim();
    if (line.length === 0) continue;
    const match = line.match(
      /^(\d+)\s+([0-9.]+)\s+([0-9.]+)\s+(\S+)\s*(.*)$/s,
    );
    if (!match) continue;
    rows.push({
      pid: Number(match[1]),
      cpuPercent: Number(match[2]),
      memoryPercent: Number(match[3]),
      command: match[4],
      args: match[5].trim(),
    });
  }
  rows.sort((left, right) =>
    right.cpuPercent - left.cpuPercent || right.memoryPercent - left.memoryPercent ||
    left.pid - right.pid);
  return rows;
}

function collectUnrelatedProcesses(excludePids) {
  const excluded = new Set([
    process.pid,
    ...excludePids.filter(pid => Number.isInteger(pid)),
  ]);
  const ps = spawnSync(
    "ps",
    ["-eo", "pid=,pcpu=,pmem=,comm=,args="],
    {
      encoding: "utf8",
      timeout: 3000,
      maxBuffer: 4 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"],
    },
  );
  if (ps.error || ps.status !== 0) {
    return {
      status: "unavailable",
      note: ps.error?.message ?? `ps exited with status ${ps.status}`,
      processes: [],
    };
  }
  const processes = parseProcessTable(ps.stdout)
    .filter(row => !excluded.has(row.pid) && row.command !== "ps");
  return {
    status: "observed",
    note: null,
    processes,
  };
}

// Host load disclosure snapshot. The process list is raw ps output filtered
// only for the harness and workload pids; it is disclosure, not a controlled
// benchmark claim.
export function collectHostLoadSnapshot({ excludePids = [] } = {}) {
  const observedAt = new Date().toISOString();
  const load = loadavg();
  const processList = collectUnrelatedProcesses(excludePids);
  return {
    observedAt,
    loadAverage: [
      Number.isFinite(load[0]) ? load[0] : 0,
      Number.isFinite(load[1]) ? load[1] : 0,
      Number.isFinite(load[2]) ? load[2] : 0,
    ],
    cpuCount: Math.max(1, cpus().length),
    memoryAvailableBytes: freemem(),
    memoryTotalBytes: totalmem(),
    platform: platform(),
    arch: arch(),
    processListStatus: processList.status,
    processListNote: processList.note,
    unrelatedProcesses: processList.processes,
  };
}

function killProcessGroup(child, detached, signal) {
  if (child.pid && detached) {
    try {
      process.kill(-child.pid, signal);
      return true;
    } catch (error) {
      if (error?.code !== "ESRCH") {
        // Fall through to direct child kill.
      }
    }
  }
  try {
    return child.kill(signal);
  } catch {
    return false;
  }
}

// Spawn a real workload with a hard timeout. On timeout the harness sends
// SIGTERM, then SIGKILL after the documented escalation window. stdout/stderr
// are captured verbatim for fail-closed protocol parsing and logging.
export async function runBoundedWorkload({
  command,
  args = [],
  durationSeconds,
  graceSeconds,
  hardTimeoutMs = null,
  killEscalationMs = SOAK_BOUNDED_SOAK_KILL_ESCALATION_SECONDS * 1000,
  duringSnapshotDelayMs = null,
  maxStdoutChars = BOUNDED_SOAK_STDOUT_MAX_CHARS,
}) {
  if (typeof command !== "string" || command.length === 0) {
    throw new Error("bounded-soak requires a real workload command after --");
  }
  const timeoutMs = Number.isFinite(hardTimeoutMs)
    ? hardTimeoutMs
    : Math.round((durationSeconds + graceSeconds) * 1000);
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error("hard timeout must be a positive number of milliseconds");
  }
  const killMs = Number.isFinite(killEscalationMs) && killEscalationMs > 0
    ? killEscalationMs
    : SOAK_BOUNDED_SOAK_KILL_ESCALATION_SECONDS * 1000;

  const before = collectHostLoadSnapshot({
    excludePids: [process.pid],
  });
  const windowStartDate = new Date();

  let stdout = "";
  let stderr = "";
  let stdoutOverflow = false;
  let stderrTruncated = false;
  let during = null;
  let after = null;
  let duringTimer = null;
  let timeoutTimer = null;
  let killTimer = null;
  let timeoutSettleTimer = null;
  let settled = false;
  let timedOut = false;
  let killEscalated = false;
  let terminationSignalRequested = null;
  let terminationRequestedAt = null;
  let spawnError = null;
  let detached = false;
  let child = null;

  const result = new Promise((resolvePromise, rejectPromise) => {
    const settle = ({
      rawExitCode = null,
      signal = null,
      spawned = true,
    } = {}) => {
      if (settled) return;
      settled = true;
      if (duringTimer) clearTimeout(duringTimer);
      if (timeoutTimer) clearTimeout(timeoutTimer);
      if (killTimer) clearTimeout(killTimer);
      if (timeoutSettleTimer) clearTimeout(timeoutSettleTimer);

      const childPid = child?.pid ?? null;
      if (during === null) {
        during = collectHostLoadSnapshot({
          excludePids: [process.pid, childPid],
        });
      }
      after = collectHostLoadSnapshot({
        excludePids: [process.pid, childPid],
      });
      const windowEndDate = new Date();
      const windowStart = windowStartDate.toISOString();
      const windowEnd = windowEndDate.toISOString();
      const actualDurationSeconds = roundTo(
        (windowEndDate.getTime() - windowStartDate.getTime()) / 1000,
        3,
      );
      const mappedExitCode = reportExitCode({
        rawExitCode,
        signal,
        timedOut,
        spawnError,
      });
      resolvePromise({
        command,
        args: [...args],
        spawned,
        pid: Number.isInteger(childPid) ? childPid : null,
        rawExitCode,
        signal,
        timedOut,
        killEscalated,
        terminationSignalRequested,
        terminationRequestedAt,
        spawnError,
        stdout,
        stderr,
        stdoutOverflow,
        stderrTruncated,
        exitCode: mappedExitCode,
        window: {
          start: windowStart,
          end: windowEnd,
          durationSeconds: actualDurationSeconds,
        },
        hostLoad: {
          before,
          during,
          after,
        },
      });
    };

    try {
      detached = process.platform !== "win32";
      child = spawn(command, args, {
        stdio: ["ignore", "pipe", "pipe"],
        detached,
        windowsHide: true,
      });
    } catch (error) {
      spawnError = error.message;
      settle({ spawned: false });
      return;
    }

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");

    child.stdout.on("data", chunk => {
      if (stdoutOverflow) return;
      stdout += chunk;
      if (stdout.length > maxStdoutChars) {
        stdoutOverflow = true;
        stdout = stdout.slice(0, maxStdoutChars);
        terminationSignalRequested = "SIGKILL";
        terminationRequestedAt = new Date().toISOString();
        killProcessGroup(child, detached, "SIGKILL");
      }
    });
    child.stderr.on("data", chunk => {
      if (stderrTruncated) return;
      stderr += chunk;
      if (stderr.length > BOUNDED_SOAK_STDERR_MAX_CHARS) {
        stderrTruncated = true;
        stderr = stderr.slice(0, BOUNDED_SOAK_STDERR_MAX_CHARS);
      }
    });

    const childSnapshotDelay = Number.isFinite(duringSnapshotDelayMs)
      ? duringSnapshotDelayMs
      : Math.min(
          timeoutMs / 2,
          Math.max(1000, durationSeconds * 500),
        );
    duringTimer = setTimeout(() => {
      if (!settled) {
        during = collectHostLoadSnapshot({
          excludePids: [process.pid, child.pid],
        });
      }
    }, Math.max(1, Math.round(childSnapshotDelay)));

    timeoutTimer = setTimeout(() => {
      if (settled) return;
      timedOut = true;
      terminationSignalRequested = "SIGTERM";
      terminationRequestedAt = new Date().toISOString();
      killProcessGroup(child, detached, "SIGTERM");
      killTimer = setTimeout(() => {
        if (settled) return;
        killEscalated = true;
        terminationSignalRequested = "SIGKILL";
        terminationRequestedAt = new Date().toISOString();
        killProcessGroup(child, detached, "SIGKILL");
        // A trapped SIGKILL should be impossible; keep the settle path bounded
        // if the OS never delivers a close event (for example a shell wrapper).
        timeoutSettleTimer = setTimeout(() => {
          settle({ rawExitCode: null, signal: terminationSignalRequested });
        }, 2000);
      }, killMs);
    }, timeoutMs);

    child.on("error", error => {
      spawnError = error.message;
      // Node normally emits close after a spawn error, but guard against a
      // missing close event so the harness never hangs forever.
      timeoutSettleTimer = setTimeout(() => {
        settle({ spawned: false });
      }, 250);
    });

    child.on("close", (code, signal) => {
      settle({
        rawExitCode: typeof code === "number" ? code : null,
        signal: signal ?? null,
        spawned: !spawnError,
      });
    });
  });

  return await result;
}

function mapProtocolEvent(event, config) {
  const kind = event.type === "gpu-device-loss"
    ? "gpu-device-lost"
    : event.type;
  const mapped = {
    kind,
    timestampSeconds: event.timestampSeconds,
    node: event.node,
    reason: event.reason,
  };
  if (event.type === "non-zero-exit" && Number.isInteger(event.exitCode)) {
    mapped.exitCode = event.exitCode;
  }
  if (event.type === "cpu-fallback") {
    mapped.rendererPath = event.rendererPath ?? config.rendererPath;
  }
  return mapped;
}

export function parseGpuOffscreenWorkloadDisclosure(stderr) {
  if (typeof stderr !== "string") return null;
  const lines = stderr.split("\n");
  const adapter = lines
    .map(line => line.match(
      /^MoUI Vulkan GPU offscreen workload adapter: device=(.+?) driver=(\S+) api=(\S+) type=(\S+)$/,
    ))
    .find(Boolean);
  const summary = lines
    .map(line => line.match(
      /^MoUI Vulkan GPU offscreen workload summary: frames=(\d+) fnv1a64=(\d+) frameMsScope=(\S+) scene=(\d+)x(\d+) scale=(\S+)$/,
    ))
    .find(Boolean);
  if (!adapter || !summary) return null;
  const frameCount = Number(summary[1]);
  const sceneWidth = Number(summary[4]);
  const sceneHeight = Number(summary[5]);
  const scaleFactor = Number(summary[6]);
  if (!Number.isSafeInteger(frameCount) || frameCount < 0 ||
      sceneWidth !== SOAK_GPU_OFFSCREEN_SCENE_WIDTH ||
      sceneHeight !== SOAK_GPU_OFFSCREEN_SCENE_HEIGHT ||
      !Number.isFinite(scaleFactor) ||
      scaleFactor !== SOAK_GPU_OFFSCREEN_SCALE_FACTOR) {
    return null;
  }
  return {
    adapter: {
      deviceName: adapter[1].trim(),
      driverVersion: adapter[2],
      apiVersion: adapter[3],
      deviceType: adapter[4],
    },
    frameCount,
    checksum: summary[2],
    frameTimingScope: summary[3],
    scene: {
      width: sceneWidth,
      height: sceneHeight,
    },
    scaleFactor,
  };
}

function buildHarnessEvents(raw, protocolEvents, actualDurationSeconds) {
  const events = [];
  const hasProtocolNonZeroExit = protocolEvents.some(
    event => event.type === "non-zero-exit",
  );
  if (raw.spawnError) {
    events.push({
      kind: "termination",
      timestampSeconds: actualDurationSeconds,
      node: "harness",
      reason: `workload spawn failed: ${raw.spawnError}`,
    });
    return events;
  }
  if (raw.timedOut) {
    events.push({
      kind: "termination",
      timestampSeconds: actualDurationSeconds,
      node: "harness",
      reason:
        `hard timeout expired; requested SIGTERM${raw.killEscalated ? " then SIGKILL after escalation" : ""}`,
      signal: raw.terminationSignalRequested ?? "SIGTERM",
    });
  } else if (typeof raw.signal === "string" && raw.signal.length > 0) {
    events.push({
      kind: "termination",
      timestampSeconds: actualDurationSeconds,
      node: "harness",
      reason: `workload terminated by signal ${raw.signal}`,
      signal: raw.signal,
    });
  }
  if (typeof raw.rawExitCode === "number" && raw.rawExitCode !== 0 &&
      !hasProtocolNonZeroExit) {
    events.push({
      kind: "non-zero-exit",
      timestampSeconds: actualDurationSeconds,
      exitCode: raw.rawExitCode,
      node: "harness",
      reason: `workload exited with code ${raw.rawExitCode}`,
    });
  }
  return events;
}

export function classifyBoundedSoakObservation({
  config,
  raw,
  protocol,
  mappedEvents,
  actualDurationSeconds,
  windowAssessment,
}) {
  const failureObserved =
    Boolean(raw.spawnError) ||
    Boolean(raw.timedOut) ||
    Boolean(raw.stdoutOverflow) ||
    Boolean(raw.signal) ||
    (typeof raw.rawExitCode === "number" && raw.rawExitCode !== 0) ||
    raw.exitCode !== 0 ||
    protocol.malformed ||
    mappedEvents.some(event =>
      event.kind === "crash" ||
      event.kind === "non-zero-exit" ||
      event.kind === "termination");
  if (failureObserved) return "failed";

  const framesMissing = protocol.frames.length === 0;
  const memoryMissing = protocol.memorySamples.length === 0;
  if (framesMissing || memoryMissing) return "unknown";

  if (protocol.memorySamples.length < 2) return "failed";
  if (!windowAssessment.covered) return "failed";
  return "passed";
}

function computeClaims({ status, capabilities, eventCounts, gpuOffscreen }) {
  if (status !== "passed") return [];
  const claims = [];
  if (capabilities["crash-termination"] === "observed" &&
      eventCounts.crash === 0 && eventCounts.nonZeroExit === 0 &&
      eventCounts.termination === 0) {
    claims.push("crash-free");
  }
  if (capabilities["frame-timing"] === "observed") {
    claims.push("frame-timing");
  }
  if (capabilities["memory-growth"] === "observed") {
    claims.push("bounded-memory-growth");
  }
  if (!gpuOffscreen && capabilities["dropped-present"] === "observed" &&
      eventCounts.droppedPresents === 0) {
    claims.push("no-dropped-presents");
  }
  if (!gpuOffscreen && capabilities["gpu-device-loss"] === "observed" &&
      eventCounts.deviceLoss === 0) {
    claims.push("no-gpu-device-loss");
  }
  if (!gpuOffscreen && capabilities["cpu-fallback"] === "observed" &&
      eventCounts.cpuFallbacks === 0) {
    claims.push("no-cpu-fallback");
  }
  return claims;
}

export function buildBoundedSoakReport({
  config,
  raw,
  protocol = null,
  host,
  build,
  revision,
}) {
  const gpuOffscreen = config.scenario === SOAK_GPU_OFFSCREEN_SCENARIO;
  const parsed = protocol ?? parseWorkloadProtocol(raw.stdout);
  const protocolErrors = [...parsed.errors];
  if (raw.stdoutOverflow) {
    protocolErrors.push(
      `workload stdout exceeded ${BOUNDED_SOAK_STDOUT_MAX_CHARS} characters`,
    );
  }
  const malformed = protocolErrors.length > 0;
  const actualDurationSeconds = raw.window.durationSeconds;
  const mappedProtocolEvents = parsed.events.map(event =>
    mapProtocolEvent(event, config));
  const harnessEvents = buildHarnessEvents(
    raw,
    parsed.events,
    actualDurationSeconds,
  );
  const events = [...mappedProtocolEvents, ...harnessEvents]
    .sort((left, right) => left.timestampSeconds - right.timestampSeconds);

  const eventCounts = {
    crash: events.filter(event => event.kind === "crash").length,
    nonZeroExit: events.filter(event => event.kind === "non-zero-exit").length,
    termination: events.filter(event => event.kind === "termination").length,
    droppedPresents: events.filter(event => event.kind === "dropped-present").length,
    failedPresents: events.filter(event => event.kind === "failed-present").length,
    deviceLoss: events.filter(event => event.kind === "gpu-device-lost").length,
    cpuFallbacks: events.filter(event => event.kind === "cpu-fallback").length,
  };

  const frameSamples = parsed.frames.map(frame => ({
    timestampSeconds: frame.timestampSeconds,
    frameMs: frame.frameMs,
  }));
  const frameMsSamples = frameSamples.map(frame => frame.frameMs);
  const memorySamples = parsed.memorySamples.map(sample => ({
    timestampSeconds: sample.timestampSeconds,
    value: sample.rssBytes,
    source: "rss",
  }));
  const memoryFirst = memorySamples[0]?.value ?? null;
  const memoryLast = memorySamples.at(-1)?.value ?? null;
  const memoryGrowth =
    memoryFirst !== null && memoryLast !== null
      ? roundTo(memoryLast - memoryFirst, 3)
      : null;
  const frameSummary = summarizeFrameMs(frameMsSamples);
  const windowAssessment = assessBoundedSoakWindow({
    frames: frameSamples,
    memorySamples: parsed.memorySamples,
    requestedDurationSeconds: config.durationSeconds,
    actualDurationSeconds,
    graceSeconds: config.timeoutGraceSeconds,
  });
  const status = classifyBoundedSoakObservation({
    config,
    raw,
    protocol: { ...parsed, malformed },
    mappedEvents: events,
    actualDurationSeconds,
    windowAssessment,
  });
  const capabilities = {
    "crash-termination": raw.spawnError || !raw.spawned ? "unknown" : "observed",
    "dropped-present":
      eventCounts.droppedPresents > 0 ? "observed" : "unknown",
    "failed-present":
      eventCounts.failedPresents > 0 ? "observed" : "unknown",
    "gpu-device-loss":
      eventCounts.deviceLoss > 0 ? "observed" : "unknown",
    "cpu-fallback":
      eventCounts.cpuFallbacks > 0 ? "observed" : "unknown",
    "memory-growth":
      memorySamples.length >= 2 ? "observed" : "unknown",
    "frame-timing":
      frameSamples.length > 0 ? "observed" : "unknown",
    "real-window-presentation": "unknown",
    "physical-gpu": "unknown",
  };
  const claims = computeClaims({
    status,
    capabilities,
    eventCounts,
    gpuOffscreen,
  });
  const boundary = gpuOffscreen
    ? SOAK_BOUNDED_GPU_OFFSCREEN_BOUNDARY
    : SOAK_BOUNDED_SOAK_BOUNDARY;
  const offscreenObservation = gpuOffscreen
    ? parseGpuOffscreenWorkloadDisclosure(raw.stderr)
    : null;
  const windowAssessmentVerdict = {
    verdict: windowAssessment.covered ? "covered" : "not-covered",
    covered: windowAssessment.covered,
    errors: [...windowAssessment.errors],
  };

  const report = {
    schemaVersion: SOAK_SCHEMA_VERSION,
    kind: SOAK_REPORT_KIND,
    mode: "bounded-soak",
    resultKind: "bounded-soak",
    status,
    evidenceBoundary: boundary,
    sampleSource: SOAK_BOUNDED_SOAK_SAMPLE_SOURCE,
    metadata: {
      host,
      backend: config.backend,
      scenario: config.scenario,
      rendererPath: config.rendererPath,
      build,
      revision,
      config: JSON.stringify(config),
      workloadProtocol: config.workloadProtocol,
      observationWindow: {
        start: raw.window.start,
        end: raw.window.end,
        durationSeconds: actualDurationSeconds,
        requestedDurationSeconds: config.durationSeconds,
        timeoutGraceSeconds: config.timeoutGraceSeconds,
        killEscalationSeconds: SOAK_BOUNDED_SOAK_KILL_ESCALATION_SECONDS,
      },
      hostLoad: raw.hostLoad,
      workload: {
        command: raw.command,
        args: raw.args,
        spawned: raw.spawned,
        pid: raw.pid,
        rawExitCode: raw.rawExitCode,
        exitCode: raw.exitCode,
        signal: raw.signal,
        timedOut: raw.timedOut,
        killEscalated: raw.killEscalated,
        terminationSignalRequested: raw.terminationSignalRequested,
        terminationRequestedAt: raw.terminationRequestedAt,
        spawnError: raw.spawnError,
        stdoutOverflow: raw.stdoutOverflow,
        stderrTruncated: raw.stderrTruncated,
      },
      protocol: {
        version: SOAK_WORKLOAD_PROTOCOL,
        lineCount: parsed.lineCount,
        malformed,
        errors: protocolErrors,
      },
    },
    framesAttempted: frameSamples.length,
    framesPresented: frameSamples.length,
    droppedPresents: eventCounts.droppedPresents,
    failedPresents: eventCounts.failedPresents,
    gpuDeviceLossEvents: eventCounts.deviceLoss,
    cpuFallbackEvents: eventCounts.cpuFallbacks,
    exitCode: raw.exitCode,
    capabilities,
    frameMsSamples,
    frameSamples,
    frameSummary,
    memorySamples,
    memorySummary: {
      source: "rss",
      first: memoryFirst,
      last: memoryLast,
      growth: memoryGrowth,
    },
    events,
    summary: {
      outcome: status,
      claims,
      longRunClaimed: false,
      claims72h: false,
      boundary,
    },
  };
  if (gpuOffscreen) {
    report.metadata.offscreenObservation = offscreenObservation;
    report.framesRendered = frameSamples.length;
    report.framesAttempted = frameSamples.length;
    report.framesPresented = 0;
    report.droppedPresents = 0;
    report.failedPresents = 0;
    report.presentationObserved = false;
    report.windowAssessment = windowAssessmentVerdict;
  }
  return report;
}

export function formatBoundedSoakRunLog(report, raw) {
  const metadata = report.metadata;
  const gpuOffscreen = metadata.scenario === SOAK_GPU_OFFSCREEN_SCENARIO;
  const lines = [
    gpuOffscreen
      ? "Sun bounded real-process GPU offscreen soak run log (lab-only; not a 72h observation, hardware GPU, or physical-desktop L3)"
      : "Sun bounded real-process soak run log (lab-only; not a 72h observation)",
    `schemaVersion=${report.schemaVersion}`,
    `mode=${report.mode}`,
    `resultKind=${report.resultKind}`,
    `status=${report.status}`,
    `boundary=${report.evidenceBoundary}`,
    `protocol=${metadata.workloadProtocol}`,
    `sampleSource=${report.sampleSource}`,
    `host=${metadata.host}`,
    `build=${metadata.build}`,
    `revision=${metadata.revision}`,
    `window.start=${metadata.observationWindow.start}`,
    `window.end=${metadata.observationWindow.end}`,
    `window.durationSeconds=${metadata.observationWindow.durationSeconds}`,
    `window.requestedDurationSeconds=${metadata.observationWindow.requestedDurationSeconds}`,
    `workload.command=${JSON.stringify(metadata.workload.command)}`,
    `workload.args=${JSON.stringify(metadata.workload.args)}`,
    `workload.spawned=${metadata.workload.spawned}`,
    `workload.pid=${metadata.workload.pid ?? "null"}`,
    `workload.rawExitCode=${metadata.workload.rawExitCode ?? "null"}`,
    `workload.reportedExitCode=${metadata.workload.exitCode}`,
    `workload.signal=${metadata.workload.signal ?? "null"}`,
    `workload.timedOut=${metadata.workload.timedOut}`,
    `workload.killEscalated=${metadata.workload.killEscalated}`,
    `workload.spawnError=${metadata.workload.spawnError ?? "null"}`,
    `protocol.lines=${metadata.protocol.lineCount}`,
    `protocol.malformed=${metadata.protocol.malformed}`,
    `protocol.errors=${JSON.stringify(metadata.protocol.errors)}`,
    `frames=${report.framesAttempted}`,
    `memorySamples=${report.memorySamples.length}`,
    `events=${report.events.length}`,
    `frameSummary=${JSON.stringify(report.frameSummary)}`,
    `memorySummary=${JSON.stringify(report.memorySummary)}`,
    `stdoutLog=workload.stdout.jsonl`,
    `stderrLog=workload.stderr.log`,
    `stdoutChars=${raw.stdout.length}`,
    `stderrChars=${raw.stderr.length}`,
  ];
  if (gpuOffscreen) {
    const observation = metadata.offscreenObservation;
    lines.push(
      `framesRendered=${report.framesRendered}`,
      `framesPresented=${report.framesPresented}`,
      `presentationObserved=${report.presentationObserved}`,
      `droppedPresents=${report.droppedPresents}`,
      `failedPresents=${report.failedPresents}`,
      `windowAssessment=${JSON.stringify(report.windowAssessment)}`,
      `offscreen.adapter.deviceName=${observation?.adapter?.deviceName ?? "missing"}`,
      `offscreen.adapter.driverVersion=${observation?.adapter?.driverVersion ?? "missing"}`,
      `offscreen.adapter.apiVersion=${observation?.adapter?.apiVersion ?? "missing"}`,
      `offscreen.adapter.deviceType=${observation?.adapter?.deviceType ?? "missing"}`,
      `offscreen.frameCount=${observation?.frameCount ?? "missing"}`,
      `offscreen.checksum=${observation?.checksum ?? "missing"}`,
      `offscreen.frameTimingScope=${observation?.frameTimingScope ?? "missing"}`,
      `offscreen.scene=${observation?.scene ? `${observation.scene.width}x${observation.scene.height}` : "missing"}`,
      `offscreen.scaleFactor=${observation?.scaleFactor ?? "missing"}`,
    );
  }
  for (const phase of ["before", "during", "after"]) {
    const snapshot = metadata.hostLoad?.[phase];
    lines.push(
      `hostLoad.${phase}.observedAt=${snapshot?.observedAt ?? "missing"}`,
      `hostLoad.${phase}.loadAverage=${JSON.stringify(snapshot?.loadAverage ?? null)}`,
      `hostLoad.${phase}.cpuCount=${snapshot?.cpuCount ?? "missing"}`,
      `hostLoad.${phase}.memoryAvailableBytes=${snapshot?.memoryAvailableBytes ?? "missing"}`,
      `hostLoad.${phase}.processListStatus=${snapshot?.processListStatus ?? "missing"}`,
      `hostLoad.${phase}.processListNote=${snapshot?.processListNote ?? "null"}`,
      `hostLoad.${phase}.unrelatedProcessCount=${snapshot?.unrelatedProcesses?.length ?? 0}`,
      `hostLoad.${phase}.unrelatedProcesses=${JSON.stringify(snapshot?.unrelatedProcesses ?? [])}`,
    );
  }
  return `${lines.join("\n")}\n`;
}
