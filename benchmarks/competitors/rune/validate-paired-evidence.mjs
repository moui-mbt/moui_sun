// Fail-closed validator for the Rune paired cold/full-repaint
// evidence. This is a separate, purpose-built validator: the
// nine-scene evidence validator (validate-evidence.mjs) forbids any
// performance payload, so paired ratios must not be smuggled into
// evidence.json. Here the rules are the opposite and stricter about
// the workload contract: ratios exist only for the seven jointly
// supported scenes, only in the matched cold/full-repaint class,
// only from complete 7-round interleaved raw samples, and the gate
// outcome must be recomputed and honestly reported.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const PAIRED_PINNED_COMMIT = "285d8f17119505255758223823419e1d17cfd238";
export const PAIRED_LOCK_SHA256 =
  "ebe88ea1f6a6a071dc7b58347ec1e79b502d22e9270f9035a7d862bbd1d69f09";
export const PAIRED_SCENES = [
  "rect",
  "rounded",
  "gradient",
  "shadow",
  "image",
  "clip",
  "layer",
];
export const PAIRED_UNSUPPORTED = ["text", "transform"];

export class PairedEvidenceValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "PairedEvidenceValidationError";
  }
}

function reject(message) {
  throw new PairedEvidenceValidationError(message);
}

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireRecord(value, path) {
  if (!isRecord(value)) reject(`${path} must be a JSON object`);
  return value;
}

function requireExact(value, expected, path) {
  if (value !== expected) {
    reject(`${path} must be ${JSON.stringify(expected)}, got ${JSON.stringify(value)}`);
  }
}

function requireTrue(value, path) {
  if (value !== true) reject(`${path} must be true`);
}

function requireFalse(value, path) {
  if (value !== false) reject(`${path} must be false`);
}

function requireString(value, path) {
  if (typeof value !== "string" || value.length === 0) {
    reject(`${path} must be a non-empty string`);
  }
  return value;
}

function requireArray(value, path) {
  if (!Array.isArray(value)) reject(`${path} must be an array`);
  return value;
}

function requireInteger(value, path) {
  if (!Number.isInteger(value) || value <= 0) {
    reject(`${path} must be a positive integer`);
  }
}

function median(sorted) {
  const count = sorted.length;
  if (count % 2 === 1) return sorted[Math.floor(count / 2)];
  return (sorted[count / 2 - 1] + sorted[count / 2]) / 2;
}

function percentileNearestRank(sorted, percentile) {
  const rank = Math.ceil(percentile * sorted.length);
  const index = Math.min(Math.max(rank, 1), sorted.length) - 1;
  return sorted[index];
}

function recomputeStats(samplesNs) {
  const sorted = [...samplesNs].sort((a, b) => a - b);
  const total = sorted.reduce((acc, value) => acc + value, 0);
  return {
    median_ns: median(sorted),
    p95_of_7_ns: percentileNearestRank(sorted, 0.95),
    min_ns: sorted[0],
    max_ns: sorted[sorted.length - 1],
    mean_ns: total / sorted.length,
  };
}

function validateWorkload(workload) {
  requireRecord(workload, "workload");
  requireExact(workload.class, "cold-full-repaint", "workload.class");
  requireTrue(workload.matched, "workload.matched");
  requireString(workload.sun, "workload.sun");
  requireString(workload.rune, "workload.rune");
  if (!workload.sun.includes("fresh renderer")) {
    reject("workload.sun must state the fresh-renderer cold/full-repaint class");
  }
  if (!workload.rune.includes("forget()")) {
    reject("workload.rune must state the forget() cold/full-frame class");
  }
  requireExact(workload.sceneSizePx, 512, "workload.sceneSizePx");
  requireExact(workload.scaleFactor, 1, "workload.scaleFactor");
  requireExact(workload.threads, 1, "workload.threads");
  requireExact(workload.warmup, 1, "workload.warmup");
  requireExact(workload.samples, 7, "workload.samples");
  requireExact(workload.iterations, 1, "workload.iterations");
  requireString(workload.interleaving, "workload.interleaving");
}

function validateIdentities(identities) {
  requireRecord(identities, "identities");
  const sun = requireRecord(identities.sun, "identities.sun");
  requireExact(sun.repository, "moui-mbt/moui_sun", "identities.sun.repository");
  requireExact(sun.mouiDependency, "wzzc-dev/moui@0.11.3", "identities.sun.mouiDependency");
  requireExact(sun.baseHead, "935ef97b8223c1211871e39d36525ed32ab5dc4c", "identities.sun.baseHead");
  requireString(sun.commit, "identities.sun.commit");
  if (!/^[0-9a-f]{40}$/.test(sun.commit)) {
    reject("identities.sun.commit must be a full 40-hex SHA");
  }
  const rune = requireRecord(identities.rune, "identities.rune");
  requireExact(rune.pinnedCommit, PAIRED_PINNED_COMMIT, "identities.rune.pinnedCommit");
  requireExact(rune.cargoLockSha256, PAIRED_LOCK_SHA256, "identities.rune.cargoLockSha256");
}

function validateGateEvidence(gateEvidence) {
  requireRecord(gateEvidence, "correctnessGate");
  requireTrue(gateEvidence.beforeTiming, "correctnessGate.beforeTiming");
  requireString(gateEvidence.sun, "correctnessGate.sun");
  requireString(gateEvidence.rune, "correctnessGate.rune");
  const checksums = requireRecord(gateEvidence.sunChecksums, "correctnessGate.sunChecksums");
  for (const scene of PAIRED_SCENES) {
    if (typeof checksums[scene] !== "string" || !checksums[scene].startsWith("fnv1a32:")) {
      reject(`correctnessGate.sunChecksums.${scene} must be a Sun fnv1a32 checksum`);
    }
    requireInteger(
      gateEvidence.sunDistinctColors?.[scene],
      `correctnessGate.sunDistinctColors.${scene}`,
    );
    requireInteger(
      gateEvidence.runeGateDistinctColors?.[scene],
      `correctnessGate.runeGateDistinctColors.${scene}`,
    );
  }
}

function validateScene(scene, index) {
  requireRecord(scene, `scenes[${index}]`);
  requireExact(scene.id, PAIRED_SCENES[index], `scenes[${index}].id`);
  for (const side of ["sun", "rune"]) {
    const stats = requireRecord(scene[side], `scenes[${index}].${side}`);
    requireArray(stats.samples_ns, `scenes[${index}].${side}.samples_ns`);
    if (stats.samples_ns.length !== 7) {
      reject(`scenes[${index}].${side}.samples_ns must contain exactly seven samples`);
    }
    for (const sample of stats.samples_ns) {
      requireInteger(sample, `scenes[${index}].${side}.samples_ns[]`);
    }
    const expected = recomputeStats(stats.samples_ns);
    for (const key of ["median_ns", "p95_of_7_ns", "min_ns", "max_ns"]) {
      if (stats[key] !== expected[key]) {
        reject(
          `scenes[${index}].${side}.${key} must be recomputed from raw samples (${expected[key]}, got ${stats[key]})`,
        );
      }
    }
    if (Math.abs(stats.mean_ns - expected.mean_ns) > 1e-9) {
      reject(`scenes[${index}].${side}.mean_ns must be recomputed from raw samples`);
    }
  }
  const expectedMedianRatio = scene.rune.median_ns / scene.sun.median_ns;
  if (Math.abs(scene.median_ratio_rune_over_sun - expectedMedianRatio) > 1e-12) {
    reject(`scenes[${index}].median_ratio_rune_over_sun must equal Rune median / Sun median`);
  }
  const expectedP95Ratio = scene.rune.p95_of_7_ns / scene.sun.p95_of_7_ns;
  if (Math.abs(scene.p95_ratio_rune_over_sun - expectedP95Ratio) > 1e-12) {
    reject(`scenes[${index}].p95_ratio_rune_over_sun must equal Rune p95 / Sun p95`);
  }
  const gate = requireRecord(scene.gate, `scenes[${index}].gate`);
  const expectedPass = scene.sun.p95_of_7_ns <= 1.1 * scene.rune.p95_of_7_ns;
  requireExact(gate.pass, expectedPass, `scenes[${index}].gate.pass`);
  requireExact(
    gate.outcome,
    expectedPass ? "pass" : "sun-slower",
    `scenes[${index}].gate.outcome`,
  );
}

function validateGate(gate, scenes) {
  requireRecord(gate, "gate");
  requireExact(gate.rule, "Sun p95 <= 1.1 * Rune p95 (per scene, cold/full-repaint class only)", "gate.rule");
  const passed = scenes.filter((scene) => scene.gate.pass).map((scene) => scene.id);
  const slower = scenes.filter((scene) => !scene.gate.pass).map((scene) => scene.id);
  requireExact(JSON.stringify(gate.passedScenes), JSON.stringify(passed), "gate.passedScenes");
  requireExact(JSON.stringify(gate.sunSlowerScenes), JSON.stringify(slower), "gate.sunSlowerScenes");
  const expectedOverall = slower.length === 0 ? "passed" : "not-passed";
  requireExact(gate.overall, expectedOverall, "gate.overall");
  if (gate.overall === "not-passed" && !gate.conclusion.includes("No superiority claim")) {
    reject("gate.conclusion must state no superiority claim when the gate does not pass");
  }
}

function validateBoundaries(boundaries) {
  requireRecord(boundaries, "boundaries");
  requireExact(
    JSON.stringify(boundaries.jointlySupported),
    JSON.stringify(PAIRED_SCENES),
    "boundaries.jointlySupported",
  );
  requireString(boundaries.shadow, "boundaries.shadow");
  if (!boundaries.shadow.includes("partial")) {
    reject("boundaries.shadow must stay partial");
  }
  requireString(boundaries.text, "boundaries.text");
  requireString(boundaries.transform, "boundaries.transform");
  requireFalse(boundaries.nineScenePass, "boundaries.nineScenePass");
  requireFalse(boundaries.capabilityCellsPromoted, "boundaries.capabilityCellsPromoted");
}

export function validatePairedEvidence(evidence) {
  requireRecord(evidence, "evidence");
  requireExact(evidence.schemaVersion, 1, "schemaVersion");
  requireExact(evidence.kind, "rune-paired-cold-full-repaint-evidence", "kind");
  requireExact(evidence.status, "paired-measured-cold-full-repaint", "status");
  requireFalse(evidence.superiorityClaim, "superiorityClaim");
  requireFalse(evidence.runtimePerformanceClaim, "runtimePerformanceClaim");
  validateWorkload(evidence.workload);
  validateIdentities(evidence.identities);
  requireRecord(evidence.host, "host");
  requireString(evidence.host.cpu, "host.cpu");
  requireRecord(evidence.commands, "commands");
  requireRecord(evidence.rawArtifacts, "rawArtifacts");
  requireString(evidence.rawArtifacts.samplesJsonlSha256, "rawArtifacts.samplesJsonlSha256");
  if (!/^[0-9a-f]{64}$/.test(evidence.rawArtifacts.samplesJsonlSha256)) {
    reject("rawArtifacts.samplesJsonlSha256 must be a 64-hex SHA256");
  }
  requireExact(evidence.rawArtifacts.sampleCount, 98, "rawArtifacts.sampleCount");
  validateGateEvidence(evidence.correctnessGate);
  const scenes = requireArray(evidence.scenes, "scenes");
  if (scenes.length !== PAIRED_SCENES.length) {
    reject("scenes must contain exactly the seven jointly supported scenes");
  }
  scenes.forEach(validateScene);
  validateGate(evidence.gate, scenes);
  validateBoundaries(evidence.boundaries);
  requireRecord(evidence.replication, "replication");
  requireTrue(evidence.replication.pinVerifiedBeforeAndAfter, "replication.pinVerifiedBeforeAndAfter");
  return {
    status: evidence.status,
    scenes: scenes.length,
    passed: evidence.gate.passedScenes,
    sunSlower: evidence.gate.sunSlowerScenes,
  };
}

function main(argv = process.argv.slice(2)) {
  if (argv.length > 1) {
    console.error("usage: node validate-paired-evidence.mjs [paired-evidence.json]");
    process.exitCode = 2;
    return;
  }
  const path = argv[0] ?? join(dirname(fileURLToPath(import.meta.url)), "paired-evidence.json");
  let evidence;
  try {
    evidence = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    console.error(`paired evidence invalid: cannot read ${path}: ${error.message}`);
    process.exitCode = 1;
    return;
  }
  try {
    const summary = validatePairedEvidence(evidence);
    console.log(
      `paired evidence ok: ${summary.scenes} scenes, gate passed ${summary.passed.join(",") || "none"}, sun-slower ${summary.sunSlower.join(",") || "none"}`,
    );
  } catch (error) {
    console.error(`paired evidence invalid: ${error.message}`);
    process.exitCode = 1;
  }
}

const entryUrl = process.argv[1] ? new URL(`file://${process.argv[1]}`).href : null;
if (entryUrl === import.meta.url) main();
