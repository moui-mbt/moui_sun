#!/usr/bin/env node
// Builds paired-evidence/summary.json from the raw Sun/NSGo reports.
// No measurement is recomputed from scratch: medians/p95s and raw samples
// are copied verbatim from the two report files of each round.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  FIXED_ITERATIONS,
  FIXED_SAMPLES,
  FIXED_SCALE_FACTOR,
  FIXED_SCENE_SIZE,
  FIXED_WARMUP,
  FONT_SHA256,
  GATE_FACTOR,
  MATCHED_SCENES,
  NSGO_PIN,
  PAIRED_KIND,
  PAIRED_SCHEMA_VERSION,
  evaluateScene,
  nsgoScene,
  sunScene,
} from "./gate.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const evidenceDir = join(here, "..", "paired-evidence");

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

const rounds = [];
for (const round of [1, 2]) {
  const sun = readJson(join(evidenceDir, `sun-round${round}.json`));
  const nsgo = readJson(join(evidenceDir, `nsgo-round${round}.json`));
  rounds.push({ round, sun, nsgo });
}

const scenes = MATCHED_SCENES.map((id) =>
  evaluateScene(
    id,
    rounds.map(({ round, sun, nsgo }) => ({
      round,
      sun: sunScene(sun, id),
      nsgo: nsgoScene(nsgo, id),
    })),
  ),
);

const shadow = {
  sun: rounds.map(({ round, sun }) => {
    const scene = sunScene(sun, "shadow");
    return { round, medianMs: scene.medianMs, p95Ms: scene.p95Ms, checksum: scene.checksum };
  }),
  nsgoShadowCardsOnly: rounds.map(({ round, nsgo }) => {
    const scene = nsgoScene(nsgo, "shadow-cards-only");
    return { round, medianMs: scene.medianMs, p95Ms: scene.p95Ms, checksum: scene.checksum };
  }),
  paired: false,
  reason:
    "Sun shadow adds PushFilter(Blur(8.0)) over three live cards on top of four cached DrawShadow commands; NSGo only expresses the four SetShadow cards and has no public blur-filter equivalent, so no ratio is computed.",
};

const summary = {
  schemaVersion: PAIRED_SCHEMA_VERSION,
  kind: PAIRED_KIND,
  observedAt: "2026-12-28",
  timezone: "+08:00",
  host: {
    os: "linux",
    arch: "x86_64",
    cpu: "Intel(R) Xeon(R) Gold 5218 CPU @ 2.30GHz",
    cpuMHz: 2294.608,
    gpu: "none (headless Cairo)",
    powerMode: "ac",
    loadAverageNote:
      "Shared host, load average ~7.5-9.8 during the runs; round order was reversed between rounds (NSGo first in round 1, Sun first in round 2) to control order bias.",
  },
  toolchains: {
    go: "go1.27.5 linux/amd64 (GOTOOLCHAIN=local)",
    moonbit: "moon 0.1.20261126 (moonc v1.0.0-rc1+3c0520448)",
    node: "v26.13.0",
  },
  pins: {
    nsgo: NSGO_PIN,
    fontSha256: FONT_SHA256,
    sunGitSha: rounds[0].sun.git_sha,
  },
  protocol: {
    sceneWidth: FIXED_SCENE_SIZE,
    sceneHeight: FIXED_SCENE_SIZE,
    scaleFactor: FIXED_SCALE_FACTOR,
    warmup: FIXED_WARMUP,
    samples: FIXED_SAMPLES,
    iterations: FIXED_ITERATIONS,
    build: "release on both sides",
    sunCommand:
      "moon run tests/cpu_bench --target native --release -- --warmup 1 --samples 7 --iterations 1 --json-out <out>.json --md-out <out>.md",
    nsgoCommand:
      "go build -trimpath -ldflags='-s -w' -o /tmp/nsgo-bench-release ./cmd/nsgo-bench; /tmp/nsgo-bench-release --playback --build-mode release --warmup 1 --samples 7 --host-cpu <cpu> --host-gpu 'none (headless Cairo)' --power-mode 'ac' --json-out <out>.json --md-out <out>.md",
    interleaving:
      "Round 1: NSGo playback, then Sun release. Round 2: Sun release, then NSGo playback. Each side's correctness gates run before any timing (repeat-digest + pixel statistics for NSGo; unsupportedCommands==0 and 512x512 frame check for Sun).",
    sunTimedBoundary:
      "SunRasterRenderer::render(commands) over a prebuilt DrawCommand batch on a retained renderer; warmup (1) precedes measured samples; the retained renderer keeps text-mask, shadow and image caches warm, exactly as in tests/cpu_bench.",
    nsgoTimedBoundary:
      "nsgotest.Render over a prebuilt Drawing built once before timing (layer offscreen Source() recorded once); Drawing construction is excluded from the timer. RenderDrawing replays recorded ops onto a Cairo image surface (Pango for text) and converts BGRA->RGBA.",
    workloadClass:
      "raster-playback-only: recorded ops -> pixels. No layout, state pipeline, presentation, or GTK4/GSK frame is timed on either side.",
  },
  matchedScenes: scenes,
  gate: {
    factor: GATE_FACTOR,
    rule: "Sun p95 <= 1.1x NSGo p95 in every round",
    passedScenes: scenes.filter((scene) => scene.gate.passed).map((scene) => scene.id),
    failedScenes: scenes.filter((scene) => !scene.gate.passed).map((scene) => scene.id),
    overall: scenes.every((scene) => scene.gate.passed) ? "passed" : "failed",
    superiorityClaim: false,
  },
  shadow,
  rawReports: {
    sun: ["sun-round1.json", "sun-round2.json"],
    nsgo: ["nsgo-round1.json", "nsgo-round2.json"],
  },
};

if (summary.gate.passedScenes.length + summary.gate.failedScenes.length !== scenes.length) {
  throw new Error("summary gate does not cover every matched scene");
}
writeFileSync(join(evidenceDir, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
console.log(
  `paired summary ok: ${scenes.length} matched scenes, gate passed=${summary.gate.passedScenes.length} failed=${summary.gate.failedScenes.length}`,
);
