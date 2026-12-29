#!/usr/bin/env node
// Fail-closed validator for the paired Sun/NSGo evidence under
// paired-evidence/. It recomputes every derived number from the raw
// reports and rejects any summary that disagrees, any checksum drift
// across rounds, any non-release or non-playback NSGo report, and any
// superiority claim the gate did not earn.
import { readFileSync } from "node:fs";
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

function fail(message) {
  console.error(`paired evidence invalid: ${message}`);
  process.exit(1);
}
function isFinite(value) {
  return typeof value === "number" && Number.isFinite(value);
}
function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    fail(`cannot read or parse ${path}: ${error.message}`);
  }
}
function close(actual, expected, what) {
  if (!isFinite(actual) || Math.abs(actual - expected) > 1e-9 * Math.max(1, Math.abs(expected))) {
    fail(`${what}: summary ${actual} != recomputed ${expected}`);
  }
}

const rounds = [];
for (const round of [1, 2]) {
  rounds.push({
    round,
    sun: readJson(join(evidenceDir, `sun-round${round}.json`)),
    nsgo: readJson(join(evidenceDir, `nsgo-round${round}.json`)),
  });
}
const summary = readJson(join(evidenceDir, "summary.json"));

if (summary.schemaVersion !== PAIRED_SCHEMA_VERSION) fail("summary schemaVersion mismatch");
if (summary.kind !== PAIRED_KIND) fail("summary kind mismatch");
if (!/^\d{4}-\d{2}-\d{2}$/.test(summary.observedAt || "")) fail("summary observedAt must be an ISO date");
for (const field of ["os", "arch", "cpu", "gpu", "powerMode"]) {
  if (typeof summary.host?.[field] !== "string" || !summary.host[field]) fail(`summary host.${field} must be a non-empty string`);
}
if (summary.host.cpu === "unknown") fail("summary host.cpu must be a real CPU label, not 'unknown'");
if (summary.pins?.nsgo?.tag !== NSGO_PIN.tag) fail("summary NSGo pin tag mismatch");
if (summary.pins?.nsgo?.tagObject !== NSGO_PIN.tagObject) fail("summary NSGo pin tag object mismatch");
if (summary.pins?.nsgo?.commit !== NSGO_PIN.commit) fail("summary NSGo pin commit mismatch");
if (summary.pins?.fontSha256 !== FONT_SHA256) fail("summary font SHA-256 mismatch");
if (summary.protocol?.sceneWidth !== FIXED_SCENE_SIZE || summary.protocol?.sceneHeight !== FIXED_SCENE_SIZE) fail("protocol must be 512x512");
if (summary.protocol?.scaleFactor !== FIXED_SCALE_FACTOR) fail("protocol scaleFactor must be 1");
if (summary.protocol?.warmup !== FIXED_WARMUP) fail("protocol warmup must be 1");
if (summary.protocol?.samples !== FIXED_SAMPLES) fail("protocol samples must be 7");
if (summary.protocol?.iterations !== FIXED_ITERATIONS) fail("protocol iterations must be 1");
if (!/release/i.test(summary.protocol?.build || "")) fail("protocol build must be release on both sides");
if (summary.gate?.factor !== GATE_FACTOR) fail("gate factor must be 1.1");

const sunChecksums = new Map();
const nsgoChecksums = new Map();
for (const { round, sun, nsgo } of rounds) {
  if (sun.kind !== "moui-sun-cpu-bench") fail(`sun-round${round} kind mismatch`);
  if (sun.git_sha !== summary.pins.sunGitSha) fail(`sun-round${round} git_sha differs from the summary pin`);
  const sm = sun.methodology;
  if (sm.scene_width !== FIXED_SCENE_SIZE || sm.scene_height !== FIXED_SCENE_SIZE) fail(`sun-round${round} must be 512x512`);
  if (sm.scale_factor !== FIXED_SCALE_FACTOR) fail(`sun-round${round} scale_factor must be 1`);
  if (sm.warmup_iterations !== FIXED_WARMUP || sm.measured_samples !== FIXED_SAMPLES || sm.iterations_per_sample !== FIXED_ITERATIONS) {
    fail(`sun-round${round} must use warmup 1, 7 samples, 1 iteration`);
  }
  if (sun.scenes.length !== 9) fail(`sun-round${round} must contain all 9 scenes`);
  for (const id of [...MATCHED_SCENES, "shadow"]) {
    const scene = sun.scenes.find((entry) => entry.id === id);
    if (!scene) fail(`sun-round${round} is missing ${id}`);
    if (scene.unsupported_commands !== 0) fail(`sun-round${round} ${id} has ${scene.unsupported_commands} unsupported commands`);
    if (scene.statistics.samples_ms.length !== FIXED_SAMPLES) fail(`sun-round${round} ${id} must have ${FIXED_SAMPLES} raw samples`);
    if (!scene.frame_checksum?.startsWith("fnv1a32:")) fail(`sun-round${round} ${id} checksum must be fnv1a32`);
    if (sunChecksums.has(id) && sunChecksums.get(id) !== scene.frame_checksum) {
      fail(`Sun ${id} checksum drifted across rounds: ${sunChecksums.get(id)} vs ${scene.frame_checksum}`);
    }
    sunChecksums.set(id, scene.frame_checksum);
  }

  if (nsgo.kind !== "moui-sun-competitive-bench-report") fail(`nsgo-round${round} kind mismatch`);
  if (nsgo.framework?.id !== "nsgo") fail(`nsgo-round${round} framework must be nsgo`);
  if (nsgo.framework?.version !== NSGO_PIN.tag) fail(`nsgo-round${round} version must be the pinned tag`);
  if (nsgo.framework?.commit !== NSGO_PIN.commit) fail(`nsgo-round${round} commit must be the pinned tag commit`);
  const nm = nsgo.methodology;
  if (nm.sceneWidth !== FIXED_SCENE_SIZE || nm.sceneHeight !== FIXED_SCENE_SIZE) fail(`nsgo-round${round} must be 512x512`);
  if (nm.scaleFactor !== FIXED_SCALE_FACTOR) fail(`nsgo-round${round} scaleFactor must be 1`);
  if (nm.warmup !== FIXED_WARMUP || nm.samples !== FIXED_SAMPLES || nm.iterations !== FIXED_ITERATIONS) {
    fail(`nsgo-round${round} must use warmup 1, 7 samples, 1 iteration`);
  }
  if (nm.buildMode !== "release") fail(`nsgo-round${round} buildMode must be release, got ${nm.buildMode}`);
  if (nm.fontSha256 !== FONT_SHA256) fail(`nsgo-round${round} font SHA-256 mismatch (fail closed)`);
  if (!nm.entryPoint?.includes("prebuilt Drawing")) fail(`nsgo-round${round} must be a --playback (prebuilt Drawing) report`);
  if (nsgo.hardware?.cpu !== summary.host.cpu) fail(`nsgo-round${round} hardware.cpu differs from the summary host`);
  if (nsgo.hardware?.powerMode !== summary.host.powerMode) fail(`nsgo-round${round} powerMode differs from the summary host`);
  if (nsgo.scenes.length !== 9) fail(`nsgo-round${round} must contain all 9 scenes`);
  for (const id of [...MATCHED_SCENES, "shadow-cards-only"]) {
    const scene = nsgo.scenes.find((entry) => entry.id === id);
    if (!scene) fail(`nsgo-round${round} is missing ${id}`);
    if (scene.correctness?.gate !== "passed") fail(`nsgo-round${round} ${id} correctness gate is not passed`);
    if (scene.unsupportedCommands !== 0) fail(`nsgo-round${round} ${id} has unsupported commands`);
    if (scene.repeatChecksum !== scene.checksum) fail(`nsgo-round${round} ${id} repeatChecksum differs from checksum`);
    if (scene.statistics.samplesMs.length !== FIXED_SAMPLES) fail(`nsgo-round${round} ${id} must have ${FIXED_SAMPLES} raw samples`);
    if (!scene.checksum?.startsWith("fnv1a32:")) fail(`nsgo-round${round} ${id} checksum must be fnv1a32`);
    if (!/^[0-9a-f]{64}$/.test(scene.pngSha256 || "")) fail(`nsgo-round${round} ${id} pngSha256 must be a 64-char hex digest`);
    if (scene.nonzeroPixels <= 0 || scene.opaquePixels <= 0 || scene.distinctPixels < 2) fail(`nsgo-round${round} ${id} is blank or uniform`);
    if (nsgoChecksums.has(id) && nsgoChecksums.get(id) !== scene.checksum) {
      fail(`NSGo ${id} checksum drifted across rounds: ${nsgoChecksums.get(id)} vs ${scene.checksum}`);
    }
    nsgoChecksums.set(id, scene.checksum);
  }
  // Cross-implementation checksum equality is never required: the two
  // rasterizers legitimately produce different pixel hashes.
  for (const id of MATCHED_SCENES) {
    if (sunChecksums.get(id) && nsgoChecksums.get(id) && sunChecksums.get(id) === nsgoChecksums.get(id)) {
      fail(`${id}: identical cross-implementation checksums are not expected; investigate`);
    }
  }
}

const expectedScenes = MATCHED_SCENES.map((id) =>
  evaluateScene(id, rounds.map(({ round, sun, nsgo }) => ({ round, sun: sunScene(sun, id), nsgo: nsgoScene(nsgo, id) }))),
);
if (summary.matchedScenes.length !== MATCHED_SCENES.length) fail("summary matchedScenes must cover exactly the 8 matched scenes");
for (let i = 0; i < expectedScenes.length; i += 1) {
  const got = summary.matchedScenes[i];
  const want = expectedScenes[i];
  if (got.id !== want.id) fail(`summary matchedScenes[${i}] id ${got.id} != ${want.id}`);
  if (got.rounds.length !== want.rounds.length) fail(`${want.id} round count mismatch`);
  got.rounds.forEach((entry, j) => {
    close(entry.sunP95Ms, want.rounds[j].sunP95Ms, `${want.id} round ${j + 1} sunP95Ms`);
    close(entry.nsgoP95Ms, want.rounds[j].nsgoP95Ms, `${want.id} round ${j + 1} nsgoP95Ms`);
    close(entry.ratio, want.rounds[j].ratio, `${want.id} round ${j + 1} ratio`);
  });
  if (got.gate.passed !== want.gate.passed) fail(`${want.id} gate.passed disagrees with recomputation`);
  close(got.sun.medianOfP95Ms, want.sun.medianOfP95Ms, `${want.id} sun medianOfP95Ms`);
  close(got.nsgo.medianOfP95Ms, want.nsgo.medianOfP95Ms, `${want.id} nsgo medianOfP95Ms`);
}
const passed = expectedScenes.filter((scene) => scene.gate.passed).map((scene) => scene.id);
const failed = expectedScenes.filter((scene) => !scene.gate.passed).map((scene) => scene.id);
if (JSON.stringify(summary.gate.passedScenes) !== JSON.stringify(passed)) fail("summary gate.passedScenes disagrees with recomputation");
if (JSON.stringify(summary.gate.failedScenes) !== JSON.stringify(failed)) fail("summary gate.failedScenes disagrees with recomputation");
if (summary.gate.overall !== (passed.length === expectedScenes.length ? "passed" : "failed")) fail("summary gate.overall disagrees with recomputation");
if (passed.length > 0 && summary.gate.superiorityClaim !== false) fail("superiorityClaim must stay false until a fully matched gate passes");
if (summary.shadow?.paired !== false) fail("shadow must remain unpaired");
console.log(`paired evidence ok: ${MATCHED_SCENES.length} matched scenes, gate passed=${passed.length} failed=${failed.length}, shadow unpaired`);
