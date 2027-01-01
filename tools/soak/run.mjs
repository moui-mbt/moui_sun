#!/usr/bin/env node
// Lab-only Sun soak harness.
//
// Runs a bounded smoke or a real long-duration soak by driving an
// externally-supplied workload command, or by generating deterministic
// samples in --deterministic mode (the only mode CI uses). It never fakes
// a 72-hour run: a bounded-smoke report is labelled bounded-smoke, its
// summary claims no 72-hour stability, and capabilities that were not
// actually exercised stay "unknown".

import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { hostname } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildDeterministicDeviceLossEvents,
  buildDeterministicFallbackEvents,
  buildDeterministicMemorySamples,
  buildDeterministicSamples,
  roundTo,
  summarizeFrameMs,
} from "./deterministic.mjs";
import {
  buildBoundedSoakReport,
  formatBoundedSoakRunLog,
  runBoundedWorkload,
} from "./bounded.mjs";
import { parseWorkloadProtocol } from "./protocol.mjs";
import {
  SOAK_BACKENDS,
  SOAK_BOUNDED_SMOKE_BACKEND,
  SOAK_BOUNDED_SMOKE_DEFAULT_FRAMES,
  SOAK_BOUNDED_SMOKE_DEFAULT_SECONDS,
  SOAK_BOUNDED_SMOKE_MAX_SECONDS,
  SOAK_BOUNDED_SMOKE_RENDERER_PATH,
  SOAK_BOUNDED_SMOKE_SCENARIO,
  SOAK_BOUNDED_SMOKE_SEED,
  SOAK_BOUNDED_SOAK_BOUNDARY,
  SOAK_BOUNDED_SOAK_DEFAULT_GRACE_SECONDS,
  SOAK_BOUNDED_SOAK_DEFAULT_SECONDS,
  SOAK_BOUNDED_SOAK_MAX_SECONDS,
  SOAK_BOUNDED_SOAK_MIN_SECONDS,
  SOAK_BOUNDED_GPU_OFFSCREEN_BOUNDARY,
  SOAK_CAPABILITIES,
  SOAK_CONFIG_KIND,
  SOAK_CONFIG_SCHEMA_VERSION,
  SOAK_EVIDENCE_BOUNDARY,
  SOAK_GPU_OFFSCREEN_SCENARIO,
  SOAK_GATE_DURATION_SECONDS,
  SOAK_MODES,
  SOAK_REPORT_KIND,
  SOAK_SCHEMA_VERSION,
  SOAK_SCENARIOS,
  SOAK_WORKLOAD_PROTOCOL,
} from "./report_schema.mjs";
import { validateSoakConfig, validateSoakReport } from "./validate.mjs";

export const DEFAULT_OUT_DIR = "artifacts/soak";

export function defaultSoakConfig(overrides = {}) {
  return {
    schemaVersion: SOAK_CONFIG_SCHEMA_VERSION,
    kind: SOAK_CONFIG_KIND,
    mode: "bounded-smoke",
    backend: SOAK_BOUNDED_SMOKE_BACKEND,
    scenario: SOAK_BOUNDED_SMOKE_SCENARIO,
    rendererPath: SOAK_BOUNDED_SMOKE_RENDERER_PATH,
    seed: SOAK_BOUNDED_SMOKE_SEED,
    frames: SOAK_BOUNDED_SMOKE_DEFAULT_FRAMES,
    durationSeconds: SOAK_BOUNDED_SMOKE_DEFAULT_SECONDS,
    boundary: SOAK_EVIDENCE_BOUNDARY,
    capabilities: Object.fromEntries(
      SOAK_CAPABILITIES.map(capability => [capability, true]),
    ),
    ...overrides,
  };
}

export function boundedSoakDefaultConfig(overrides = {}) {
  return {
    schemaVersion: SOAK_CONFIG_SCHEMA_VERSION,
    kind: SOAK_CONFIG_KIND,
    mode: "bounded-soak",
    backend: SOAK_BOUNDED_SMOKE_BACKEND,
    scenario: SOAK_BOUNDED_SMOKE_SCENARIO,
    rendererPath: SOAK_BOUNDED_SMOKE_RENDERER_PATH,
    durationSeconds: SOAK_BOUNDED_SOAK_DEFAULT_SECONDS,
    workloadProtocol: SOAK_WORKLOAD_PROTOCOL,
    timeoutGraceSeconds: SOAK_BOUNDED_SOAK_DEFAULT_GRACE_SECONDS,
    boundary: SOAK_BOUNDED_SOAK_BOUNDARY,
    capabilities: {
      "crash-termination": true,
      "dropped-present": false,
      "failed-present": false,
      "gpu-device-loss": false,
      "cpu-fallback": false,
      "memory-growth": true,
      "frame-timing": true,
      "real-window-presentation": false,
      "physical-gpu": false,
    },
    ...overrides,
  };
}

export function gpuOffscreenSoakDefaultConfig(overrides = {}) {
  return boundedSoakDefaultConfig({
    backend: "vulkan",
    scenario: SOAK_GPU_OFFSCREEN_SCENARIO,
    rendererPath: "vulkan",
    boundary: SOAK_BOUNDED_GPU_OFFSCREEN_BOUNDARY,
    capabilities: {
      "crash-termination": true,
      "dropped-present": false,
      "failed-present": false,
      "gpu-device-loss": false,
      "cpu-fallback": false,
      "memory-growth": true,
      "frame-timing": true,
      "real-window-presentation": false,
      "physical-gpu": false,
    },
    ...overrides,
  });
}

export function buildDeterministicReport({
  config,
  host = "unknown",
  build = "unknown",
  revision = "unknown",
  startedAt = "2026-12-27T00:00:00.000Z",
}) {
  const { frames, durationSeconds, seed, backend, scenario, rendererPath } =
    config;
  const perFrameSeconds = durationSeconds / frames;
  const endedAt = new Date(
    Date.parse(startedAt) + durationSeconds * 1000,
  ).toISOString();

  const { frameMs, events: frameEvents } = buildDeterministicSamples({
    seed, frames, durationSeconds,
  });
  const memorySamples = buildDeterministicMemorySamples({
    seed, frames, durationSeconds, source: "allocated",
  });
  const fallbackEvents = buildDeterministicFallbackEvents({
    seed, frames, backend, rendererPath,
  });
  const deviceLossEvents = buildDeterministicDeviceLossEvents({
    seed, frames, backend,
  });

  for (const event of [...fallbackEvents, ...deviceLossEvents]) {
    if (event.timestampSeconds === undefined) {
      event.timestampSeconds = roundTo(
        (event.frameIndex + 1) * perFrameSeconds, 3,
      );
    }
  }
  const events = [...frameEvents, ...fallbackEvents, ...deviceLossEvents]
    .sort((a, b) =>
      (a.timestampSeconds ?? a.frameIndex * perFrameSeconds) -
      (b.timestampSeconds ?? b.frameIndex * perFrameSeconds));

  const memoryFirst = memorySamples[0]?.value ?? null;
  const memoryLast = memorySamples.at(-1)?.value ?? null;
  const memoryGrowth =
    memoryFirst !== null && memoryLast !== null
      ? roundTo(memoryLast - memoryFirst, 3)
      : null;

  const summary = summarizeFrameMs(frameMs);
  const outcome = "passed";
  const capabilities = {
    // No process ran in deterministic mode, so no exit/crash was observed.
    "crash-termination": "unknown",
    "dropped-present": "unknown",
    "failed-present": "unknown",
    "gpu-device-loss": deviceLossEvents.length > 0 ? "observed" : "unknown",
    "cpu-fallback": fallbackEvents.length > 0 ? "observed" : "unknown",
    "memory-growth": memorySamples.length > 0 ? "observed" : "unknown",
    "frame-timing": frameMs.length > 0 ? "observed" : "unknown",
    "real-window-presentation": "unknown",
    "physical-gpu": "unknown",
  };

  const report = {
    schemaVersion: SOAK_SCHEMA_VERSION,
    kind: SOAK_REPORT_KIND,
    mode: config.mode,
    resultKind: config.mode === "bounded-smoke" ? "bounded-smoke" : "soak",
    status: outcome,
    evidenceBoundary: SOAK_EVIDENCE_BOUNDARY,
    metadata: {
      host,
      backend,
      scenario,
      build,
      revision,
      seed,
      config: JSON.stringify(config),
      observationWindow: {
        start: startedAt,
        end: endedAt,
        durationSeconds,
      },
    },
    framesAttempted: frames,
    framesPresented: frames,
    droppedPresents: 0,
    failedPresents: 0,
    gpuDeviceLossEvents: deviceLossEvents.length,
    cpuFallbackEvents: fallbackEvents.length,
    exitCode: 0,
    capabilities,
    frameMsSamples: frameMs,
    frameSummary: summary,
    memorySamples,
    memorySummary: {
      source: "allocated",
      first: memoryFirst,
      last: memoryLast,
      growth: memoryGrowth,
    },
    events,
    summary: {
      outcome,
      claims: ["frame-timing", "bounded-memory-growth"],
      longRunClaimed: false,
      claims72h: false,
      boundary: SOAK_EVIDENCE_BOUNDARY,
    },
  };
  return report;
}

export function collectHostMetadata() {
  const host = [
    process.env.HOSTNAME || process.env.COMPUTERNAME || hostname(),
    process.platform,
    process.arch,
  ].filter(Boolean).join("/");
  let revision = process.env.SOAK_REVISION || "unknown";
  if (revision === "unknown") {
    const git = spawnSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    if (git.status === 0 && git.stdout.trim()) {
      revision = git.stdout.trim();
    }
  }
  return {
    host,
    build: process.env.SOAK_BUILD || "moon-native-lab",
    revision,
    startedAt: new Date().toISOString(),
  };
}

export function buildReportFromCommand({
  config,
  command,
  args = [],
  host,
  build,
  revision,
  startedAt,
}) {
  const run = spawnSync(command, args, {
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  });
  const actualDurationSeconds = Math.max(
    0,
    roundTo((Date.now() - Date.parse(startedAt)) / 1000, 3),
  );
  const exitCode = typeof run.status === "number" ? run.status : 1;
  const frames = config.frames;
  // Command mode records only what the workload actually proves: its exit
  // code and elapsed wall time. Frame timing, memory, present counts and
  // crash/termination instrumentation are not observed by the harness, so
  // they stay empty, zero, and unknown instead of being synthesised. The
  // report is therefore resultKind "unknown" with outcome "unknown": the
  // process exit is evidence, not a soak pass.
  const frameMs = [];
  const memorySamples = [];
  const endedAt = new Date(Date.now()).toISOString();
  const crashed = exitCode !== 0;
  const events = crashed
    ? [{
        kind: exitCode === null ? "termination" : "non-zero-exit",
        timestampSeconds: actualDurationSeconds,
        exitCode,
        reason: run.error?.message ?? `workload exited with code ${exitCode}`,
      }]
    : [];
  // A clean exit is not a soak pass: nothing was observed beyond the
  // process itself, so status stays unknown unless the workload failed.
  const outcome = crashed ? "failed" : "unknown";
  return {
    schemaVersion: SOAK_SCHEMA_VERSION,
    kind: SOAK_REPORT_KIND,
    mode: config.mode,
    resultKind: "unknown",
    status: outcome,
    evidenceBoundary: SOAK_EVIDENCE_BOUNDARY,
    metadata: {
      host, backend: config.backend, scenario: config.scenario,
      build, revision, seed: config.seed,
      config: JSON.stringify(config),
      observationWindow: {
        start: startedAt, end: endedAt,
        durationSeconds: actualDurationSeconds,
      },
    },
    framesAttempted: 0,
    framesPresented: 0,
    droppedPresents: 0,
    failedPresents: 0,
    gpuDeviceLossEvents: 0,
    cpuFallbackEvents: 0,
    exitCode,
    capabilities: {
      // Exit status was observed, but no crash/termination instrumentation
      // ran inside the workload; keep the capability honest.
      "crash-termination": "unknown",
      "dropped-present": "unknown",
      "failed-present": "unknown",
      "gpu-device-loss": "unknown",
      "cpu-fallback": "unknown",
      "memory-growth": "unknown",
      "frame-timing": "unknown",
      "real-window-presentation": "unknown",
      "physical-gpu": "unknown",
    },
    frameMsSamples: frameMs,
    frameSummary: summarizeFrameMs(frameMs),
    memorySamples,
    memorySummary: {
      source: "unknown",
      first: null,
      last: null,
      growth: null,
    },
    events,
    summary: {
      outcome: "unknown",
      claims: [],
      longRunClaimed: false,
      claims72h: false,
      boundary: SOAK_EVIDENCE_BOUNDARY,
    },
  };
}

function parseNumberOption(value, flag) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error(`${flag} requires a numeric value`);
  return parsed;
}

export function parseArgs(argv) {
  const args = {
    configPath: null,
    outDir: DEFAULT_OUT_DIR,
    mode: null,
    backend: null,
    scenario: null,
    rendererPath: null,
    seed: null,
    frames: null,
    durationSeconds: null,
    timeoutGraceSeconds: null,
    deterministic: false,
    command: null,
    commandArgs: [],
  };
  const rest = [];
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--") {
      rest.push(...argv.slice(index + 1));
      break;
    }
    const [flag, inline] = argument.split(/=(.*)/s);
    const take = () => {
      if (inline !== undefined) return inline;
      const value = argv[index + 1];
      if (!value || value.startsWith("--")) {
        throw new Error(`${flag} requires a value`);
      }
      index += 1;
      return value;
    };
    switch (flag) {
      case "--config": args.configPath = take(); break;
      case "--out": args.outDir = take(); break;
      case "--mode": {
        const value = take();
        if (!SOAK_MODES.includes(value)) {
          throw new Error(`--mode must be one of ${SOAK_MODES.join(", ")}`);
        }
        args.mode = value;
        break;
      }
      case "--backend": {
        const value = take();
        if (!SOAK_BACKENDS.includes(value)) {
          throw new Error(`--backend must be one of ${SOAK_BACKENDS.join(", ")}`);
        }
        args.backend = value;
        break;
      }
      case "--scenario": {
        const value = take();
        if (!SOAK_SCENARIOS.includes(value)) {
          throw new Error(`--scenario must be one of ${SOAK_SCENARIOS.join(", ")}`);
        }
        args.scenario = value;
        break;
      }
      case "--renderer-path": args.rendererPath = take(); break;
      case "--seed": args.seed = parseNumberOption(take(), "--seed"); break;
      case "--frames": args.frames = parseNumberOption(take(), "--frames"); break;
      case "--duration-seconds":
        args.durationSeconds = parseNumberOption(take(), "--duration-seconds");
        break;
      case "--timeout-grace-seconds":
        args.timeoutGraceSeconds = parseNumberOption(
          take(),
          "--timeout-grace-seconds",
        );
        break;
      case "--deterministic": args.deterministic = true; break;
      case "--help":
      case "-h": return { help: true };
      default: throw new Error(`unknown argument: ${argument}`);
    }
  }
  if (rest.length > 0) {
    args.command = rest[0];
    args.commandArgs = rest.slice(1);
  }
  return args;
}

export function resolveConfig(args, readFile = readFileSync) {
  let base = args.mode === "bounded-soak"
    ? args.scenario === SOAK_GPU_OFFSCREEN_SCENARIO
      ? gpuOffscreenSoakDefaultConfig()
      : boundedSoakDefaultConfig()
    : defaultSoakConfig();
  if (args.configPath) {
    let parsed;
    try {
      parsed = JSON.parse(readFile(args.configPath, "utf8"));
    } catch (error) {
      throw new Error(`cannot read config ${args.configPath}: ${error.message}`);
    }
    base = parsed;
  }
  const overrides = {};
  if (args.mode) overrides.mode = args.mode;
  if (args.backend) overrides.backend = args.backend;
  if (args.scenario) overrides.scenario = args.scenario;
  if (args.rendererPath) overrides.rendererPath = args.rendererPath;
  if (args.seed !== null) overrides.seed = args.seed;
  if (args.frames !== null) overrides.frames = args.frames;
  if (args.durationSeconds !== null) {
    overrides.durationSeconds = args.durationSeconds;
  }
  if (args.timeoutGraceSeconds !== null) {
    overrides.timeoutGraceSeconds = args.timeoutGraceSeconds;
  }
  return { ...base, ...overrides };
}

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function writeText(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, value, "utf8");
}

export async function runBoundedSoak(args, config, options = {}) {
  const meta = options.metadata ?? collectHostMetadata();
  const raw = await runBoundedWorkload({
    command: args.command,
    args: args.commandArgs,
    durationSeconds: config.durationSeconds,
    graceSeconds: config.timeoutGraceSeconds,
    ...options.processOptions,
  });
  const protocol = parseWorkloadProtocol(raw.stdout);
  const report = buildBoundedSoakReport({
    config,
    raw,
    protocol,
    host: meta.host,
    build: meta.build,
    revision: meta.revision,
  });
  const validation = validateSoakReport(report);
  const outDir = resolve(args.outDir);
  writeJson(join(outDir, "config.json"), config);
  writeJson(join(outDir, "report.json"), report);
  writeText(join(outDir, "workload.stdout.jsonl"), raw.stdout);
  writeText(join(outDir, "workload.stderr.log"), raw.stderr);
  writeText(join(outDir, "run.log"), formatBoundedSoakRunLog(report, raw));
  if (validation.errors.length > 0) {
    for (const error of validation.errors) {
      console.error(`FAIL: report: ${error}`);
    }
    console.error(
      `FAIL: bounded-soak ${report.status} report and raw logs written to ${outDir}`,
    );
    return {
      exitCode: 1,
      config,
      report,
      validation,
    };
  }
  console.log(
    `PASS: bounded-soak report written to ${join(outDir, "report.json")}`,
  );
  return {
    exitCode: 0,
    config,
    report,
    validation,
  };
}

export function runSoak(args, options = {}) {
  let config;
  try {
    config = resolveConfig(args, options.readFile);
  } catch (error) {
    console.error(`FAIL: ${error.message}`);
    return { exitCode: 2, config: null, report: null };
  }
  const configResult = validateSoakConfig(config);
  if (configResult.errors.length > 0) {
    for (const error of configResult.errors) {
      console.error(`FAIL: config: ${error}`);
    }
    return { exitCode: 2, config, report: null };
  }
  if (config.mode === "soak" &&
      config.durationSeconds < SOAK_GATE_DURATION_SECONDS) {
    console.error(
      `FAIL: soak mode requires durationSeconds >= ${SOAK_GATE_DURATION_SECONDS} (72h gate); bounded-smoke is the CI path`,
    );
    return { exitCode: 2, config, report: null };
  }
  if (config.mode === "bounded-smoke" &&
      config.durationSeconds > SOAK_BOUNDED_SMOKE_MAX_SECONDS) {
    console.error(
      `FAIL: bounded-smoke durationSeconds must be <= ${SOAK_BOUNDED_SMOKE_MAX_SECONDS}`,
    );
    return { exitCode: 2, config, report: null };
  }
  if (config.mode === "bounded-soak") {
    if (args.deterministic) {
      console.error(
        "FAIL: --deterministic is bounded-smoke only; bounded-soak requires " +
        "a real workload process, never synthesised samples",
      );
      return { exitCode: 2, config, report: null };
    }
    if (!args.command) {
      console.error(
        "FAIL: bounded-soak requires a real workload command after --; " +
        "missing observations are never filled",
      );
      return { exitCode: 2, config, report: null };
    }
    return runBoundedSoak(args, config, options);
  }
  const meta = options.metadata ?? collectHostMetadata();
  let report;
  if (args.deterministic) {
    if (config.mode !== "bounded-smoke") {
      console.error(
        "FAIL: --deterministic is bounded-smoke only; a 72-hour soak " +
        "requires a real workload command, never synthesised samples",
      );
      return { exitCode: 2, config, report: null };
    }
    // Deterministic mode is repeat-identical by construction: fixed host,
    // build, revision and window, regardless of the machine or clock.
    report = buildDeterministicReport({
      config,
      host: "deterministic",
      build: "deterministic",
      revision: "deterministic",
      startedAt: "2026-12-27T00:00:00.000Z",
    });
  } else if (args.command) {
    report = buildReportFromCommand({
      config, command: args.command, args: args.commandArgs, ...meta,
    });
  } else {
    console.error(
      "FAIL: provide --deterministic or a workload command after --; " +
      "a bounded smoke without an explicit source is refused",
    );
    return { exitCode: 2, config, report: null };
  }
  const result = validateSoakReport(report);
  if (result.errors.length > 0) {
    for (const error of result.errors) console.error(`FAIL: report: ${error}`);
    return { exitCode: 1, config, report: null };
  }
  const outDir = resolve(args.outDir);
  writeJson(join(outDir, "config.json"), config);
  writeJson(join(outDir, "report.json"), report);
  console.log(`PASS: soak ${config.mode} report written to ${join(outDir, "report.json")}`);
  // Only a genuinely passed, fully observed report exits 0. A command-mode
  // report is resultKind "unknown" (exit code only), so it exits 1 even when
  // the workload exited 0: unobserved is not passed.
  return {
    exitCode: report.status === "passed" && report.resultKind !== "unknown"
      ? 0
      : 1,
    config,
    report,
  };
}

const USAGE =
  "Usage: node tools/soak/run.mjs [--config <config.json>] [--out <dir>] \\\n" +
  "         [--mode bounded-smoke|bounded-soak|soak] [--backend <backend>] \\\n" +
  "         [--scenario <scenario>] \\\n" +
  "         [--renderer-path <path>] [--seed <n>] [--frames <n>] \\\n" +
  "         [--duration-seconds <n>] [--timeout-grace-seconds <n>] --deterministic\n" +
  "       node tools/soak/run.mjs [options] -- <workload-command> [args...]\n" +
  "       bounded-soak (lab-only, real process, 60..3600s):\n" +
  "         node tools/soak/run.mjs --config tools/soak/bounded-soak.json \\\n" +
  "           --out artifacts/soak-bounded -- <workload-command> [args...]\n" +
  "       GPU offscreen bounded-soak (lab-only, real process, Vulkan offscreen, 60..3600s):\n" +
  "         node tools/soak/run.mjs --mode bounded-soak --scenario gpu-offscreen \\\n" +
  "           --backend vulkan --renderer-path vulkan --duration-seconds 1800 \\\n" +
  "           --out artifacts/soak-gpu-offscreen -- \\\n" +
  "           moon run tools/soak/gpu-workload --target native -- --duration-seconds 1800";

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  async function main() {
    let args;
    try {
      args = parseArgs(process.argv.slice(2));
    } catch (error) {
      console.error(`FAIL: ${error.message}`);
      console.error(USAGE);
      return 2;
    }
    if (args.help) {
      console.log(USAGE);
      return 0;
    }
    const { exitCode } = await runSoak(args);
    return exitCode;
  }
  main().then(code => {
    process.exit(code);
  }, error => {
    console.error(`FAIL: ${error.message}`);
    process.exit(2);
  });
}
