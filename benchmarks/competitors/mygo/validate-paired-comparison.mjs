#!/usr/bin/env node
// Fail-closed validator for evidence/paired/comparison.json.
// Recomputes every pooled statistic from the raw Sun and MyGo reports,
// requires matching heads/hosts, stable checksums, zero unsupported Sun
// commands, passed MyGo gates, and rejects layer or pooled full-pipeline
// claims. Usage: node validate-paired-comparison.mjs <comparison.json> <dir>

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const EXPECTED_SCENES = [
  "rect", "rounded", "gradient", "shadow", "text", "image", "clip", "transform",
];

function stat(samples) {
  const s = [...samples].sort((a, b) => a - b);
  const n = s.length;
  const median = n % 2 ? s[Math.floor(n / 2)] : (s[n / 2 - 1] + s[n / 2]) / 2;
  const p95 = s[Math.ceil(0.95 * n) - 1];
  return {
    medianMs: median,
    p95Ms: p95,
    minMs: s[0],
    maxMs: s[n - 1],
    meanMs: samples.reduce((a, b) => a + b, 0) / n,
  };
}

const close = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));

export function validateComparison(doc, { sunR1, sunR2, mygoR1, mygoR2 }) {
  const errors = [];
  const fail = message => errors.push(message);
  if (doc.kind !== "moui-sun-mygo-paired-comparison") fail("kind must be moui-sun-mygo-paired-comparison");
  if (doc.status !== "measured") fail("status must be measured");
  if (!Array.isArray(doc.scenes) || doc.scenes.length !== EXPECTED_SCENES.length) {
    fail(`scenes must contain exactly ${EXPECTED_SCENES.length} overlapping scenes`);
    return errors;
  }
  doc.scenes.forEach((row, index) => {
    if (row.scene !== EXPECTED_SCENES[index]) fail(`scenes[${index}].scene must be ${EXPECTED_SCENES[index]}`);
    if (row.scene === "layer") fail("layer must never appear in the paired comparison");
  });
  // Identity: one head, one host, one MyGo pin.
  if (sunR1.git_sha !== sunR2.git_sha) fail("Sun rounds have different git_sha");
  if (mygoR1.repository.head !== mygoR2.repository.head) fail("MyGo rounds have different repository heads");
  if (sunR1.git_sha !== mygoR1.repository.head) fail("Sun and MyGo reports are not from the same head");
  if (mygoR1.host.cpuModel !== mygoR2.host.cpuModel) fail("MyGo rounds have different hosts");
  if (mygoR1.mygo.version !== "v1.0.0-beta.14") fail("MyGo version must be the pinned v1.0.0-beta.14");
  if (mygoR1.repository.cleanStart !== true || mygoR2.repository.cleanStart !== true) fail("MyGo rounds must start clean");
  if (mygoR1.correctnessGate.status !== "passed" || mygoR2.correctnessGate.status !== "passed") fail("MyGo correctness gates must pass");
  if (mygoR1.workloadBoundary.paired !== true || mygoR1.workloadBoundary.pooled !== false || mygoR1.workloadBoundary.ratiosComputed !== false || mygoR1.workloadBoundary.superiorityClaimed !== false) {
    fail("MyGo workload boundary must be paired, unpooled, ratio-free, and claim-free");
  }
  const sunById = report => Object.fromEntries(report.scenes.map(s => [s.id, s]));
  const mygoById = report => Object.fromEntries(report.scenes.filter(s => s.status === "measured").map(s => [s.id, s]));
  const [s1, s2, m1, m2] = [sunById(sunR1), sunById(sunR2), mygoById(mygoR1), mygoById(mygoR2)];
  for (const id of EXPECTED_SCENES) {
    if (s1[id].frame_checksum !== s2[id].frame_checksum) fail(`${id}: Sun checksums differ across rounds`);
    if (s1[id].unsupported_commands !== 0 || s2[id].unsupported_commands !== 0) fail(`${id}: Sun unsupported commands must be zero`);
    if (m1[id].frame.checksum !== m2[id].frame.checksum) fail(`${id}: MyGo checksums differ across rounds`);
    if (m1[id].gate.passed !== true || m2[id].gate.passed !== true) fail(`${id}: MyGo scene gate must pass in both rounds`);
    if (m1[id].gate.timedFramesChecked !== 7 || m2[id].gate.timedFramesChecked !== 7) fail(`${id}: MyGo timedFramesChecked must be 7 per round`);
    const sunSamples = [...s1[id].statistics.samples_ms, ...s2[id].statistics.samples_ms];
    const mygoSamples = [...m1[id].statistics.samplesMs, ...m2[id].statistics.samplesMs];
    if (sunSamples.length !== 14 || mygoSamples.length !== 14) fail(`${id}: pooled samples must be 14 per side`);
    const row = doc.scenes.find(r => r.scene === id);
    if (!row) continue;
    const expectedSun = stat(sunSamples);
    const expectedMygo = stat(mygoSamples);
    for (const field of ["medianMs", "p95Ms", "minMs", "maxMs", "meanMs"]) {
      if (!close(row.sun[field], expectedSun[field])) fail(`${id}: sun.${field} ${row.sun[field]} != recomputed ${expectedSun[field]}`);
      if (!close(row.mygo[field], expectedMygo[field])) fail(`${id}: mygo.${field} ${row.mygo[field]} != recomputed ${expectedMygo[field]}`);
    }
    if (row.sun.n !== 14 || row.mygo.n !== 14) fail(`${id}: n must be 14 per side`);
    if (!close(row.medianRatioSunOverMyGo, expectedSun.medianMs / expectedMygo.medianMs)) fail(`${id}: median ratio is not Sun/MyGo medians`);
    if (!close(row.p95RatioSunOverMyGo, expectedSun.p95Ms / expectedMygo.p95Ms)) fail(`${id}: p95 ratio is not Sun/MyGo p95s`);
    if (row.sun.frameChecksum !== s1[id].frame_checksum) fail(`${id}: sun frameChecksum does not match raw reports`);
    if (row.mygo.frameChecksum !== m1[id].frame.checksum) fail(`${id}: mygo frameChecksum does not match raw reports`);
  }
  if (doc.correctnessGates.sun.checksumsStableAcrossRounds !== true) fail("comparison must record stable Sun checksums");
  if (doc.correctnessGates.mygo.allSceneGatesPassed !== true) fail("comparison must record all MyGo scene gates passed");
  return errors;
}

export function main(argv = process.argv.slice(2)) {
  if (argv.includes("--help") || argv.includes("-h") || argv.length !== 2) {
    console.log("usage: node validate-paired-comparison.mjs <comparison.json> <evidence-dir>");
    return 1;
  }
  const read = name => JSON.parse(readFileSync(resolve(argv[1], name), "utf8"));
  const doc = JSON.parse(readFileSync(resolve(argv[0]), "utf8"));
  const errors = validateComparison(doc, {
    sunR1: read("sun-r1.json"), sunR2: read("sun-r2.json"),
    mygoR1: read("mygo-r1.json"), mygoR2: read("mygo-r2.json"),
  });
  if (errors.length > 0) {
    console.error("Paired comparison invalid:");
    for (const error of errors) console.error(`  - ${error}`);
    return 1;
  }
  console.log(`Paired comparison ok: ${doc.scenes.length} overlapping scenes, 14 pooled raw samples per side, head ${doc.identities.sun.gitSha}`);
  return 0;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) process.exitCode = main();
