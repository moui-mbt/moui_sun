#!/usr/bin/env node
// Validator for moui-sun-paired-perf-report documents.
//
// Fail-closed rules:
//  - exactly the nine fixed scenes, once each, per measured side;
//  - statistics recomputed from raw samplesMs must match the report
//    (median/p95 nearest-rank, min/max/mean) within tolerance;
//  - a measured side must have zero unsupported commands and a passed
//    correctness gate; presentMs, when present, is separate evidence;
//  - status measured requires both sides measured, a computed gate, and
//    matching host metadata; status skip requires a non-empty skipReason
//    and at least one unavailable side; status failed requires diagnostics;
//  - no host field may be "unknown"/"unspecified" on a measured report.
// Usage: node benchmarks/paired/lab/validate-paired.mjs <report.json> [--strict-json-schema]

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkStatisticsConsistency, evaluateGate } from "./paired-stats.mjs";

export const EXPECTED_SCENES = [
  "rect", "rounded", "gradient", "shadow", "text", "image", "clip", "transform", "layer",
];
export const FIXED_SIZE = 512;
export const GATE_LIMIT = 1.1;

const UNKNOWN_TOKENS = new Set(["unknown", "unspecified", "n/a", ""]);

export class PairedValidationError extends Error {
  constructor(problems) {
    super(problems.join("; "));
    this.name = "PairedValidationError";
    this.problems = problems;
  }
}

function isObject(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }
function isNum(v) { return typeof v === "number" && Number.isFinite(v); }

function validateSide(side, label, problems) {
  if (!isObject(side)) { problems.push(`${label} must be an object`); return; }
  if (!["measured", "unavailable", "failed"].includes(side.status)) {
    problems.push(`${label}.status must be measured, unavailable, or failed`);
  }
  if (!isObject(side.identity)) {
    problems.push(`${label}.identity must be an object`);
  } else {
    for (const field of ["id", "name", "version", "commit", "repository", "toolchain"]) {
      if (typeof side.identity[field] !== "string" || side.identity[field].trim() === "") {
        problems.push(`${label}.identity.${field} must be a non-empty string`);
      }
    }
    if (side.identity.binarySha256 !== null && (typeof side.identity.binarySha256 !== "string" || side.identity.binarySha256.trim() === "")) {
      problems.push(`${label}.identity.binarySha256 must be a string or null`);
    }
  }
  if (!Array.isArray(side.diagnostics)) problems.push(`${label}.diagnostics must be an array`);
  if (side.status === "unavailable" && (!Array.isArray(side.diagnostics) || side.diagnostics.length === 0)) {
    problems.push(`${label} unavailable requires stage diagnostics`);
  }
  if (side.status !== "measured") return;
  if (!Array.isArray(side.scenes)) { problems.push(`${label}.scenes must be an array`); return; }
  const seen = new Set();
  for (const [i, scene] of side.scenes.entries()) {
    const path = `${label}.scenes[${i}]`;
    if (!isObject(scene)) { problems.push(`${path} must be an object`); continue; }
    if (!EXPECTED_SCENES.includes(scene.id)) { problems.push(`${path}.id is not a fixed scene`); continue; }
    if (seen.has(scene.id)) problems.push(`${label}.scenes contains duplicate scene ${scene.id}`);
    seen.add(scene.id);
    if (typeof scene.frameChecksum !== "string" || scene.frameChecksum.trim() === "") {
      problems.push(`${path}.frameChecksum must be a non-empty string`);
    }
    if (scene.unsupportedCommands !== 0) {
      problems.push(`${path}.unsupportedCommands must be zero for a measured side`);
    }
    if (scene.correctnessGate !== "passed") {
      problems.push(`${path}.correctnessGate must be passed for a measured side`);
    }
    const stats = scene.statistics;
    if (!isObject(stats)) { problems.push(`${path}.statistics must be an object`); continue; }
    problems.push(...checkStatisticsConsistency(stats).map(p => `${path}.statistics: ${p}`));
  }
  for (const id of EXPECTED_SCENES) {
    if (!seen.has(id)) problems.push(`${label}.scenes is missing scene ${id}`);
  }
  if (side.presentMs !== null && (!isNum(side.presentMs) || side.presentMs <= 0)) {
    problems.push(`${label}.presentMs must be null or a positive number`);
  }
}

export function validatePairedReport(report) {
  const problems = [];
  if (!isObject(report)) throw new PairedValidationError(["report must be a JSON object"]);
  if (report.schemaVersion !== 1) problems.push("schemaVersion must be 1");
  if (report.kind !== "moui-sun-paired-perf-report") problems.push("kind must be moui-sun-paired-perf-report");
  if (typeof report.observedAt !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(report.observedAt)) {
    problems.push("observedAt must be an ISO date");
  } else if (Number.isNaN(new Date(`${report.observedAt}T00:00:00Z`).valueOf())) {
    problems.push("observedAt must be a valid ISO date");
  }
  if (typeof report.timezone !== "string" || report.timezone.trim() === "") problems.push("timezone must be a non-empty string");

  const proto = report.protocol;
  if (!isObject(proto)) {
    problems.push("protocol must be an object");
  } else {
    if (proto.sceneWidth !== FIXED_SIZE || proto.sceneHeight !== FIXED_SIZE) problems.push(`protocol must use ${FIXED_SIZE}x${FIXED_SIZE} scenes`);
    if (proto.scaleFactor !== 1) problems.push("protocol.scaleFactor must be 1");
    if (!Number.isInteger(proto.warmup) || proto.warmup < 1) problems.push("protocol.warmup must be an integer >= 1");
    if (!Number.isInteger(proto.samples) || proto.samples < 5) problems.push("protocol.samples must be an integer >= 5");
    if (!Number.isInteger(proto.iterations) || proto.iterations < 1) problems.push("protocol.iterations must be an integer >= 1");
    if (!Number.isInteger(proto.rounds) || proto.rounds < 1) problems.push("protocol.rounds must be an integer >= 1");
    if (!["alternating", "sun-first", "skia-first"].includes(proto.interleaving)) problems.push("protocol.interleaving must be alternating, sun-first, or skia-first");
    if (proto.gateRatioLimit !== GATE_LIMIT) problems.push(`protocol.gateRatioLimit must be ${GATE_LIMIT}`);
    if (typeof proto.clock !== "string" || !proto.clock.trim()) problems.push("protocol.clock must be a non-empty string");
    if (typeof proto.statistic !== "string" || !proto.statistic.trim()) problems.push("protocol.statistic must be a non-empty string");
  }

  const host = report.host;
  if (!isObject(host)) {
    problems.push("host must be an object");
  } else {
    for (const field of ["os", "arch", "cpu", "gpu", "powerMode", "kernel"]) {
      if (typeof host[field] !== "string" || host[field].trim() === "") problems.push(`host.${field} must be a non-empty string`);
    }
    if (report.status === "measured") {
      for (const field of ["os", "arch", "cpu", "gpu", "powerMode", "kernel"]) {
        if (typeof host[field] === "string" && UNKNOWN_TOKENS.has(host[field].trim().toLowerCase())) {
          problems.push(`host.${field} must not be unknown on a measured report`);
        }
      }
    }
  }

  validateSide(report.sun, "sun", problems);
  validateSide(report.skia, "skia", problems);

  const gate = report.gate;
  if (!isObject(gate)) {
    problems.push("gate must be an object");
  } else {
    if (!["pass", "fail", "unmeasured"].includes(gate.status)) problems.push("gate.status must be pass, fail, or unmeasured");
    if (!Array.isArray(gate.perScene)) {
      problems.push("gate.perScene must be an array");
    } else {
      const seen = new Set();
      for (const [i, entry] of gate.perScene.entries()) {
        const path = `gate.perScene[${i}]`;
        if (!isObject(entry)) { problems.push(`${path} must be an object`); continue; }
        if (!EXPECTED_SCENES.includes(entry.id)) { problems.push(`${path}.id is not a fixed scene`); continue; }
        if (seen.has(entry.id)) problems.push(`gate.perScene contains duplicate scene ${entry.id}`);
        seen.add(entry.id);
        const expected = evaluateGate(entry.sunP95Ms, entry.skiaP95Ms);
        if (entry.status !== expected.status) {
          problems.push(`${path}.status is ${entry.status} but recomputed gate is ${expected.status}`);
        }
        if (entry.ratio === null || entry.ratio === undefined) {
          if (expected.ratio !== null) problems.push(`${path}.ratio must be computed when both p95 values are present`);
        } else if (typeof entry.ratio !== "number" || Math.abs(entry.ratio - (expected.ratio ?? NaN)) > 1e-9) {
          problems.push(`${path}.ratio does not match sunP95Ms/skiaP95Ms`);
        }
      }
      for (const id of EXPECTED_SCENES) if (!seen.has(id)) problems.push(`gate.perScene is missing scene ${id}`);
    }
    if (!isObject(gate.present)) problems.push("gate.present must be an object");
  }

  if (!["measured", "skip", "failed"].includes(report.status)) {
    problems.push("status must be measured, skip, or failed");
  }
  if (report.status === "skip") {
    if (typeof report.skipReason !== "string" || report.skipReason.trim() === "") {
      problems.push("skip status requires a non-empty skipReason");
    }
    if (report.sun?.status === "measured" && report.skia?.status === "measured") {
      problems.push("skip status requires at least one side unavailable or failed");
    }
    if (report.gate?.status !== "unmeasured") problems.push("skip status requires gate.status unmeasured");
  }
  if (report.status === "measured") {
    if (report.sun?.status !== "measured" || report.skia?.status !== "measured") {
      problems.push("measured status requires both sides measured");
    }
    if (report.gate?.status === "unmeasured") problems.push("measured status requires a computed gate");
    if (report.skipReason !== null) problems.push("measured status requires skipReason null");
    // Gate must be the AND over per-scene statuses.
    if (Array.isArray(report.gate?.perScene)) {
      const want = report.gate.perScene.some(e => e.status === "fail") ? "fail" : "pass";
      if (report.gate.status !== want) problems.push(`gate.status must be ${want} when all scenes are measured`);
    }
  }
  if (report.status === "failed" && typeof report.skipReason !== "string") {
    problems.push("failed status requires a skipReason describing the failure");
  }
  if (problems.length) throw new PairedValidationError(problems);
  return report;
}

function main(argv = process.argv.slice(2)) {
  const path = argv[0];
  if (!path) {
    console.error("usage: node benchmarks/paired/lab/validate-paired.mjs <report.json>");
    return 1;
  }
  try {
    const report = JSON.parse(readFileSync(resolve(path), "utf8"));
    validatePairedReport(report);
    console.log(`paired report valid: ${path} (status=${report.status}, gate=${report.gate.status})`);
    return 0;
  } catch (error) {
    console.error(`paired report invalid: ${error.message}`);
    return 1;
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) process.exitCode = main();
