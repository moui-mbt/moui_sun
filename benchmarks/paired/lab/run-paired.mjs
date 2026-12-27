#!/usr/bin/env node
// Lab-only paired Sun vs Skia benchmark runner.
//
// Protocol: for each of `rounds` rounds, run the Sun CPU bench and the
// Skia adapter on the same host in alternating order (Sun, Skia, Skia,
// Sun, ...), pooling raw frameMs samples per scene across rounds. The
// pooled statistics (median / p95 nearest-rank) are recomputed from the
// pooled raw samples and the ADR 0084 gate is evaluated per scene:
// Sun frameMs p95 <= 1.1x Skia frameMs p95. presentMs is reported
// separately and never folded into frameMs; neither side of this CPU
// lab has a window, so presentMs is null on both sides and the gate's
// present block records that explicitly.
//
// Fail-closed: if the Skia adapter cannot be built or run (missing
// SKIA_PACKAGE, missing g++, non-zero exit, unparsable output), the
// runner still runs Sun and writes status "skip" with stage diagnostics
// and gate.status "unmeasured". It never invents a Skia timing and
// never claims a pass. `--sun-report` reuses an existing Sun report
// (single round, no interleaving claim) and `--skia-report` reuses an
// existing adapter report.
//
// Usage:
//   node benchmarks/paired/lab/run-paired.mjs \
//     --out benchmarks/paired/evidence/<date>-paired.json \
//     --host-cpu "exact CPU model" --power-mode "observed power mode" \
//     --rounds 1 --samples 7 --warmup 1 --iterations 1

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from "node:fs";
import { hostname } from "node:os";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { evaluateGate, presentEvidence, summarizeSamples } from "./paired-stats.mjs";
import { validatePairedReport } from "./validate-paired.mjs";
import { validateCompetitorReport } from "../../../tools/competitive-bench/run.mjs";

export const EXPECTED_SCENES = [
  "rect", "rounded", "gradient", "shadow", "text", "image", "clip", "transform", "layer",
];
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const SKIA_ADAPTER_DIR = join(REPO_ROOT, "benchmarks/paired/lab/skia-adapter");

export function observedDateInShanghai(date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
    }).formatToParts(date).filter(p => p.type !== "literal").map(p => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function collectHost({ cpu, gpu = "none", powerMode }) {
  const kernel = process.platform === "linux"
    ? spawnSync("uname", ["-r"], { encoding: "utf8" }).stdout?.trim() || "unknown"
    : "unknown";
  return {
    os: process.platform === "linux" ? "Linux" : process.platform,
    arch: process.arch === "x64" ? "x86_64" : process.arch,
    cpu: cpu || "unknown",
    gpu: gpu || "none",
    powerMode: powerMode || "unknown",
    kernel,
  };
}

function runCommand(command, args, { cwd = REPO_ROOT, timeoutMs = 10 * 60 * 1000 } = {}) {
  const result = spawnSync(command, args, { cwd, encoding: "utf8", maxBuffer: 20 * 1024 * 1024, timeout: timeoutMs });
  return result;
}

function readJson(path, label) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(`cannot read ${label} at ${path}: ${error.message}`);
  }
}

// Validate the raw Sun report shape enough to pool it, reusing the same
// fixed-scene / checksum expectations as tests/cpu_bench/validate_report.mjs.
function validateSunReportShape(report, label) {
  if (report.schema_version !== 1 || report.kind !== "moui-sun-cpu-bench") {
    throw new Error(`${label}: not a moui-sun-cpu-bench report`);
  }
  if (!Array.isArray(report.scenes) || report.scenes.length !== EXPECTED_SCENES.length) {
    throw new Error(`${label}: expected ${EXPECTED_SCENES.length} scenes`);
  }
  const seen = new Set();
  for (const scene of report.scenes) {
    if (!EXPECTED_SCENES.includes(scene.id)) throw new Error(`${label}: unknown scene ${scene.id}`);
    if (seen.has(scene.id)) throw new Error(`${label}: duplicate scene ${scene.id}`);
    seen.add(scene.id);
    if (scene.unsupported_commands !== 0) throw new Error(`${label}: scene ${scene.id} has unsupported commands`);
    if (typeof scene.frame_checksum !== "string" || !scene.frame_checksum.startsWith("fnv1a32:")) {
      throw new Error(`${label}: scene ${scene.id} checksum must use fnv1a32 prefix`);
    }
    const samples = scene.statistics?.samples_ms;
    if (!Array.isArray(samples) || samples.length < 5) throw new Error(`${label}: scene ${scene.id} needs at least 5 samples`);
  }
  return report;
}

export function runSunOnce({ warmup, samples, iterations, outPath }) {
  const result = runCommand("moon", [
    "run", "--target", "native", "--release", "tests/cpu_bench", "--",
    "--warmup", String(warmup), "--samples", String(samples), "--iterations", String(iterations),
    "--json-out", outPath, "--compare-baseline", join(REPO_ROOT, "tests/cpu_bench/baseline.json"),
  ]);
  if (result.error) throw new Error(`cannot run moon: ${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`Sun bench exited ${result.status}: ${(result.stdout + result.stderr).trim().slice(-500)}`);
  }
  if (!existsSync(outPath)) throw new Error("Sun bench did not write its JSON report");
  return validateSunReportShape(readJson(outPath, "Sun report"), "Sun report");
}

export function ensureSkiaAdapter({ buildDir, diagnostics }) {
  const binary = join(buildDir, "skia_bench");
  if (existsSync(binary)) return binary;
  if (!process.env.SKIA_PACKAGE) {
    diagnostics.push("SKIP: Skia prebuilt package unavailable (SKIA_PACKAGE not set)");
    return null;
  }
  mkdirSync(buildDir, { recursive: true });
  const result = runCommand("bash", [join(SKIA_ADAPTER_DIR, "build.sh"), binary]);
  if (result.status !== 0 || !existsSync(binary)) {
    const detail = (result.stdout + result.stderr).trim().split("\n").filter(Boolean).pop() || "build failed";
    diagnostics.push(`SKIP: Skia adapter build failed: ${detail}`);
    return null;
  }
  return binary;
}

export function runSkiaOnce({ binary, warmup, samples, iterations, outPath, host, observedAt }) {
  const result = runCommand(binary, [
    "--out", outPath, "--observed-at", observedAt,
    "--host-os", host.os, "--host-arch", host.arch,
    "--host-cpu", host.cpu, "--host-gpu", host.gpu, "--power-mode", host.powerMode,
    "--warmup", String(warmup), "--samples", String(samples), "--iterations", String(iterations),
  ]);
  if (result.error) throw new Error(`cannot run Skia adapter: ${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`Skia adapter exited ${result.status}: ${(result.stdout + result.stderr).trim().slice(-500)}`);
  }
  if (!existsSync(outPath)) throw new Error("Skia adapter did not write its JSON report");
  return validateCompetitorReport(readJson(outPath, "Skia report"), "Skia adapter report");
}

function poolSunReports(reports) {
  const byId = new Map();
  for (const report of reports) {
    for (const scene of report.scenes) {
      const entry = byId.get(scene.id) ?? { samplesMs: [], checksum: scene.frame_checksum };
      entry.samplesMs.push(...scene.statistics.samples_ms);
      if (entry.checksum !== scene.frame_checksum) {
        throw new Error(`Sun checksum changed between rounds for scene ${scene.id}`);
      }
      byId.set(scene.id, entry);
    }
  }
  return EXPECTED_SCENES.map(id => {
    const entry = byId.get(id);
    if (!entry) throw new Error(`Sun pooled report is missing scene ${id}`);
    return { id, frameChecksum: entry.checksum, unsupportedCommands: 0, correctnessGate: "passed", statistics: summarizeSamples(entry.samplesMs) };
  });
}

function poolSkiaReports(reports) {
  const byId = new Map();
  for (const report of reports) {
    for (const scene of report.scenes) {
      const entry = byId.get(scene.id) ?? { samplesMs: [], checksum: scene.checksum };
      entry.samplesMs.push(...scene.statistics.samplesMs);
      if (entry.checksum !== scene.checksum) {
        throw new Error(`Skia checksum changed between rounds for scene ${scene.id}`);
      }
      byId.set(scene.id, entry);
    }
  }
  return EXPECTED_SCENES.map(id => {
    const entry = byId.get(id);
    if (!entry) throw new Error(`Skia pooled report is missing scene ${id}`);
    return { id, frameChecksum: entry.checksum, unsupportedCommands: 0, correctnessGate: "passed", statistics: summarizeSamples(entry.samplesMs) };
  });
}

function sideFromReports({ status, identity, scenes, diagnostics, presentMs = null }) {
  return { status, identity, scenes, presentMs, diagnostics };
}

export function buildPairedReport({
  host, observedAt, warmup, samples, iterations, rounds, interleaving,
  sunReports = [], skiaReports = [], sunDiagnostics = [], skiaDiagnostics = [],
  skiaBinaryPath = null, sunGitSha = null,
}) {
  const sunMeasured = sunReports.length > 0;
  const skiaMeasured = skiaReports.length > 0;
  const sunScenes = sunMeasured ? poolSunReports(sunReports) : [];
  const skiaScenes = skiaMeasured ? poolSkiaReports(skiaReports) : [];
  const sunIdentity = {
    id: "moui-sun", name: "MoUI/Sun", version: "0.12.0",
    commit: sunGitSha ?? "unknown",
    repository: "https://github.com/moui-mbt/moui_sun",
    toolchain: "moon 0.1.20261126 (native --release)",
    binarySha256: null,
  };
  const skiaIdentity = skiaReports[0]
    ? {
        id: "skia", name: "Skia",
        version: skiaReports[0].framework.version,
        commit: skiaReports[0].framework.commit,
        repository: skiaReports[0].framework.repository,
        toolchain: skiaReports[0].framework.toolchain ?? "g++ -std=c++20 -O3 (local Skia prebuilt)",
        binarySha256: skiaBinaryPath && existsSync(skiaBinaryPath)
          ? createHash("sha256").update(readFileSync(skiaBinaryPath)).digest("hex") : null,
      }
    : {
        id: "skia", name: "Skia", version: "unknown", commit: "unknown",
        repository: "https://github.com/wzzc-dev/skia", toolchain: "unknown", binarySha256: null,
      };
  const sun = sideFromReports({
    status: sunMeasured ? "measured" : "failed",
    identity: sunIdentity, scenes: sunScenes, diagnostics: sunDiagnostics,
  });
  const skia = sideFromReports({
    status: skiaMeasured ? "measured" : "unavailable",
    identity: skiaIdentity, scenes: skiaScenes, diagnostics: skiaDiagnostics,
  });

  const sunById = new Map(sunScenes.map(s => [s.id, s]));
  const skiaById = new Map(skiaScenes.map(s => [s.id, s]));
  const perScene = EXPECTED_SCENES.map(id => {
    const sunP95 = sunById.get(id)?.statistics.p95Ms ?? null;
    const skiaP95 = skiaById.get(id)?.statistics.p95Ms ?? null;
    const evaluated = evaluateGate(sunP95, skiaP95);
    return { id, sunP95Ms: sunP95, skiaP95Ms: skiaP95, ratio: evaluated.ratio, status: evaluated.status };
  });
  const present = presentEvidence(null, null);
  const gateStatus = sunMeasured && skiaMeasured
    ? (perScene.some(e => e.status === "fail") ? "fail" : "pass")
    : "unmeasured";
  const measured = sunMeasured && skiaMeasured;
  const status = measured ? "measured" : (!sunMeasured ? "failed" : "skip");
  const skipReason = measured
    ? null
    : (!sunMeasured
        ? `Sun benchmark failed: ${sunDiagnostics[0] ?? "unknown error"}`
        : `Skia unavailable: ${skiaDiagnostics[0] ?? "Skia adapter did not produce a report"}`);
  const report = {
    schemaVersion: 1,
    kind: "moui-sun-paired-perf-report",
    protocol: {
      id: "sun-vs-skia-512-interleaved",
      sceneWidth: 512, sceneHeight: 512, scaleFactor: 1,
      warmup, samples, iterations, rounds, interleaving,
      clock: "Sun: moonbitlang/core/bench monotonic clock; Skia: std::chrono::steady_clock",
      statistic: "per-iteration median and p95 (nearest rank), pooled across rounds",
      gateRatioLimit: 1.1,
    },
    observedAt, timezone: "Asia/Shanghai", host,
    sun, skia,
    gate: { status: gateStatus, perScene, present },
    status, skipReason,
  };
  validatePairedReport(report);
  return report;
}

export function parseArgs(args = process.argv.slice(2)) {
  const options = {
    out: "artifacts/paired/report.json", mdOut: null,
    rounds: 1, warmup: 1, samples: 7, iterations: 1,
    hostCpu: null, hostGpu: "none", powerMode: null,
    sunReport: null, skiaReport: null, help: false,
  };
  const value = (index, flag) => {
    const v = args[index + 1];
    if (typeof v !== "string" || v === "" || v.startsWith("--")) throw new Error(`${flag} requires a value`);
    return v;
  };
  const intValue = (index, flag, min) => {
    const parsed = Number(value(index, flag));
    if (!Number.isInteger(parsed) || parsed < min) throw new Error(`${flag} must be an integer >= ${min}`);
    return parsed;
  };
  for (let index = 0; index < args.length; index += 1) {
    switch (args[index]) {
      case "--out": options.out = value(index, args[index]); index += 1; break;
      case "--md-out": options.mdOut = value(index, args[index]); index += 1; break;
      case "--rounds": options.rounds = intValue(index, args[index], 1); index += 1; break;
      case "--warmup": options.warmup = intValue(index, args[index], 1); index += 1; break;
      case "--samples": options.samples = intValue(index, args[index], 5); index += 1; break;
      case "--iterations": options.iterations = intValue(index, args[index], 1); index += 1; break;
      case "--host-cpu": options.hostCpu = value(index, args[index]); index += 1; break;
      case "--host-gpu": options.hostGpu = value(index, args[index]); index += 1; break;
      case "--power-mode": options.powerMode = value(index, args[index]); index += 1; break;
      case "--sun-report": options.sunReport = value(index, args[index]); index += 1; break;
      case "--skia-report": options.skiaReport = value(index, args[index]); index += 1; break;
      case "--help": case "-h": options.help = true; break;
      default: throw new Error(`unknown argument: ${args[index]}`);
    }
  }
  return options;
}

export function renderMarkdown(report) {
  const lines = [
    "# Paired Sun vs Skia benchmark",
    "",
    `Observed **${report.observedAt}** in Asia/Shanghai on ${report.host.os} ${report.host.arch}, ${report.host.cpu}.`,
    `Status: **${report.status}** — ADR 0084 frameMs p95 gate (<=1.1x Skia): **${report.gate.status}**.`,
    report.skipReason ? `Skip reason: ${report.skipReason}` : "",
    "",
    `Protocol: ${report.protocol.sceneWidth}x${report.protocol.sceneHeight} at scale ${report.protocol.scaleFactor}, warmup=${report.protocol.warmup}, samples=${report.protocol.samples}, iterations=${report.protocol.iterations}, rounds=${report.protocol.rounds}, interleaving=${report.protocol.interleaving}.`,
    "",
    "| scene | Sun median ms | Sun p95 ms | Skia median ms | Skia p95 ms | ratio (Sun/Skia p95) | gate |",
    "| --- | ---: | ---: | ---: | ---: | ---: | --- |",
  ];
  const sunById = new Map(report.sun.scenes.map(s => [s.id, s]));
  const skiaById = new Map(report.skia.scenes.map(s => [s.id, s]));
  for (const entry of report.gate.perScene) {
    const fmt = v => (v === null || v === undefined ? "unknown" : v.toFixed(3));
    lines.push(`| \`${entry.id}\` | ${fmt(sunById.get(entry.id)?.statistics.medianMs)} | ${fmt(sunById.get(entry.id)?.statistics.p95Ms)} | ${fmt(skiaById.get(entry.id)?.statistics.medianMs)} | ${fmt(skiaById.get(entry.id)?.statistics.p95Ms)} | ${entry.ratio === null ? "not computed" : `${entry.ratio.toFixed(3)}x`} | ${entry.status} |`);
  }
  lines.push("", `presentMs: Sun=${report.gate.present.sunPresentMs ?? "null (no window)"}, Skia=${report.gate.present.skiaPresentMs ?? "null (no window)"} — reported separately, never folded into frameMs.`, "");
  return `${lines.join("\n").trimEnd()}\n`;
}

function usage() {
  return [
    "usage: node benchmarks/paired/lab/run-paired.mjs [options]",
    "",
    "options:",
    "  --out <path>          report path (default artifacts/paired/report.json)",
    "  --md-out <path>       optional Markdown summary",
    "  --rounds <n>          interleaved Sun/Skia rounds (default 1)",
    "  --warmup <n>          warmup iterations per run (default 1)",
    "  --samples <n>         measured samples per run (default 7, minimum 5)",
    "  --iterations <n>      render iterations per sample (default 1)",
    "  --host-cpu <label>    required exact CPU model",
    "  --host-gpu <label>    GPU label (default none)",
    "  --power-mode <label>  required observed power mode",
    "  --sun-report <path>   reuse an existing tests/cpu_bench JSON report",
    "  --skia-report <path>  reuse an existing Skia adapter JSON report",
    "  --help                show this help",
  ].join("\n");
}

export function main(argv = process.argv.slice(2)) {
  let options;
  try {
    options = parseArgs(argv);
    if (options.help) { console.log(usage()); return 0; }
    if (!options.hostCpu || !options.powerMode) {
      console.error("paired bench failed: --host-cpu and --power-mode are required (unknown host metadata fails closed)");
      return 1;
    }
    const host = collectHost({ cpu: options.hostCpu, gpu: options.hostGpu, powerMode: options.powerMode });
    const observedAt = observedDateInShanghai();
    const temp = mkdtempSync(join(tmpdir(), "moui-sun-paired-"));
    const sunDiagnostics = [];
    const skiaDiagnostics = [];
    const sunReports = [];
    const skiaReports = [];
    let skiaBinary = null;
    try {
      if (options.sunReport || options.skiaReport) {
        // Reuse mode: single round, provided side(s) are read from disk,
        // the other side runs once if not provided.
        sunReports.push(validateSunReportShape(readJson(options.sunReport, "Sun report"), "Sun report"));
        skiaReports.push(validateCompetitorReport(readJson(options.skiaReport, "Skia report"), "Skia adapter report"));
      } else {
        // Interleaved execution: Sun, Skia, Skia, Sun, ... so host drift
        // affects both sides symmetrically across rounds.
        skiaBinary = ensureSkiaAdapter({
          buildDir: join(REPO_ROOT, "artifacts/paired/skia-adapter"), diagnostics: skiaDiagnostics,
        });
        const runSun = round => sunReports.push(runSunOnce({
          warmup: options.warmup, samples: options.samples, iterations: options.iterations,
          outPath: join(temp, `sun-${round}.json`),
        }));
        const runSkia = round => {
          try {
            skiaReports.push(runSkiaOnce({
              binary: skiaBinary, warmup: options.warmup, samples: options.samples,
              iterations: options.iterations, outPath: join(temp, `skia-${round}.json`), host, observedAt,
            }));
          } catch (error) {
            skiaDiagnostics.push(`SKIP: Skia adapter run failed: ${error.message}`);
          }
        };
        for (let round = 0; round < options.rounds; round += 1) {
          if (round % 2 === 0) {
            runSun(round);
            if (skiaBinary) runSkia(round);
          } else {
            if (skiaBinary) runSkia(round);
            runSun(round);
          }
        }
      }
      const report = buildPairedReport({
        host, observedAt, warmup: options.warmup, samples: options.samples,
        iterations: options.iterations, rounds: options.sunReport || options.skiaReport ? 1 : options.rounds,
        interleaving: options.sunReport || options.skiaReport ? "sun-first" : "alternating",
        sunReports, skiaReports, sunDiagnostics, skiaDiagnostics,
        skiaBinaryPath: skiaBinary, sunGitSha: sunReports[0]?.git_sha ?? null,
      });
      const outPath = resolve(REPO_ROOT, options.out);
      mkdirSync(dirname(outPath), { recursive: true });
      writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
      console.log(`paired bench: status=${report.status} gate=${report.gate.status} (host ${hostname()})`);
      console.log(`wrote ${outPath}`);
      if (options.mdOut) {
        const mdPath = resolve(REPO_ROOT, options.mdOut);
        mkdirSync(dirname(mdPath), { recursive: true });
        writeFileSync(mdPath, renderMarkdown(report));
        console.log(`wrote ${mdPath}`);
      }
      return 0;
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  } catch (error) {
    console.error(`paired bench failed: ${error.message}`);
    return 1;
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) process.exitCode = main();
