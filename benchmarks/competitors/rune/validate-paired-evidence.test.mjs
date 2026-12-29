import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  PairedEvidenceValidationError,
  validatePairedEvidence,
} from "./validate-paired-evidence.mjs";

const directory = dirname(fileURLToPath(import.meta.url));
const evidencePath = join(directory, "paired-evidence.json");
const validatorPath = join(directory, "validate-paired-evidence.mjs");
const checkedInEvidence = JSON.parse(readFileSync(evidencePath, "utf8"));

function mutableEvidence() {
  return structuredClone(checkedInEvidence);
}

function expectInvalid(evidence, pattern) {
  assert.throws(
    () => validatePairedEvidence(evidence),
    { name: PairedEvidenceValidationError.name, message: pattern },
  );
}

test("checked-in paired evidence validates with an honest not-passed gate", () => {
  const summary = validatePairedEvidence(checkedInEvidence);
  assert.equal(summary.status, "paired-measured-cold-full-repaint");
  assert.equal(summary.scenes, 7);
  assert.deepEqual(summary.passed, ["gradient", "image"]);
  assert.deepEqual(summary.sunSlower, ["rect", "rounded", "shadow", "clip", "layer"]);
  assert.equal(checkedInEvidence.gate.overall, "not-passed");
  assert.equal(checkedInEvidence.superiorityClaim, false);
  assert.equal(checkedInEvidence.boundaries.nineScenePass, false);
});

test("rejects a workload-class downgrade to retained or mixed timing", () => {
  const retained = mutableEvidence();
  retained.workload.class = "retained-steady-frame";
  expectInvalid(retained, /workload\.class must be "cold-full-repaint"/);

  const noForget = mutableEvidence();
  noForget.workload.rune = "CpuPainter::paint retained damage fast path";
  expectInvalid(noForget, /workload\.rune must state the forget\(\)/);

  const warmReuse = mutableEvidence();
  warmReuse.workload.sun = "SunRasterRenderer::render on a reused renderer";
  expectInvalid(warmReuse, /workload\.sun must state the fresh-renderer/);
});

test("rejects pin, dependency, and raw-artifact identity drift", () => {
  const runePin = mutableEvidence();
  runePin.identities.rune.pinnedCommit = "0".repeat(40);
  expectInvalid(runePin, /identities\.rune\.pinnedCommit/);

  const lock = mutableEvidence();
  lock.identities.rune.cargoLockSha256 = "f".repeat(64);
  expectInvalid(lock, /identities\.rune\.cargoLockSha256/);

  const dep = mutableEvidence();
  dep.identities.sun.mouiDependency = "wzzc-dev/moui@0.11.2";
  expectInvalid(dep, /identities\.sun\.mouiDependency/);

  const raw = mutableEvidence();
  raw.rawArtifacts.samplesJsonlSha256 = "not-a-sha";
  expectInvalid(raw, /rawArtifacts\.samplesJsonlSha256/);

  const count = mutableEvidence();
  count.rawArtifacts.sampleCount = 97;
  expectInvalid(count, /rawArtifacts\.sampleCount/);
});

test("rejects recomputed statistics that do not match raw samples", () => {
  const median = mutableEvidence();
  median.scenes[0].sun.median_ns += 1;
  expectInvalid(median, /scenes\[0\]\.sun\.median_ns must be recomputed/);

  const ratio = mutableEvidence();
  ratio.scenes[0].median_ratio_rune_over_sun = 9.99;
  expectInvalid(ratio, /median_ratio_rune_over_sun/);

  const dropped = mutableEvidence();
  dropped.scenes[0].rune.samples_ns.pop();
  expectInvalid(dropped, /samples_ns must contain exactly seven/);
});

test("rejects a flipped gate outcome or superiority claim", () => {
  const flipped = mutableEvidence();
  flipped.scenes[0].gate.pass = true;
  expectInvalid(flipped, /scenes\[0\]\.gate\.pass/);

  const overall = mutableEvidence();
  overall.gate.overall = "passed";
  expectInvalid(overall, /gate\.overall/);

  const claimed = mutableEvidence();
  claimed.superiorityClaim = true;
  expectInvalid(claimed, /superiorityClaim must be false/);
});

test("rejects nine-scene promotion or shadow de-partialisation", () => {
  const nine = mutableEvidence();
  nine.boundaries.jointlySupported.push("text");
  expectInvalid(nine, /boundaries\.jointlySupported/);

  const shadow = mutableEvidence();
  shadow.boundaries.shadow = "full";
  expectInvalid(shadow, /boundaries\.shadow must stay partial/);

  const ninePass = mutableEvidence();
  ninePass.boundaries.nineScenePass = true;
  expectInvalid(ninePass, /boundaries\.nineScenePass/);
});

test("validator CLI accepts checked-in evidence and fails closed on tampering", () => {
  const ok = spawnSync(process.execPath, [validatorPath], { encoding: "utf8" });
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /paired evidence ok/);

  const tampered = mutableEvidence();
  tampered.scenes[1].rune.p95_of_7_ns += 1;
  const tmp = join(directory, "paired-evidence-tampered.tmp.json");
  const { writeFileSync, rmSync } = requireFs();
  writeFileSync(tmp, JSON.stringify(tampered));
  try {
    const bad = spawnSync(process.execPath, [validatorPath, tmp], { encoding: "utf8" });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /paired evidence invalid/);
  } finally {
    rmSync(tmp, { force: true });
  }
});

function requireFs() {
  // Local import shim kept at the bottom so the CLI test stays readable.
  return fsShim;
}

import { writeFileSync as _writeFileSync, rmSync as _rmSync } from "node:fs";
const fsShim = { writeFileSync: _writeFileSync, rmSync: _rmSync };
