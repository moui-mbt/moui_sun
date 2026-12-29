#!/usr/bin/env node
// Assemble the checked-in paired evidence summary from raw round reports
// produced by tools/cpui-probe/run-paired.sh. Recomputes every gate from
// the raw samples; never invents numbers. Fails closed on any mismatch.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  GATE_RATIO,
  evaluateGate,
  validateCpuiPairedBench,
  validateSunPaired,
} from "./validate-paired.mjs";

function fail(message) {
  console.error(`assemble-paired-evidence: ${message}`);
  process.exit(1);
}

function readJson(path, label) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    fail(`cannot read ${label} at ${path}: ${error.message}`);
  }
}

const argv = process.argv.slice(2);
const args = new Map();
for (let i = 0; i < argv.length; i += 2) {
  if (!argv[i].startsWith("--") || argv[i + 1] === undefined) {
    fail("usage: assemble-paired-evidence.mjs --out <path> --sun <path> --cpui <path> [--sun <path> --cpui <path> ...] --host <path> --commands <file>");
  }
  const value = argv[i + 1];
  if (args.has(argv[i])) {
    args.get(argv[i]).push(value);
  } else {
    args.set(argv[i], [value]);
  }
}
for (const flag of ["--out", "--sun", "--cpui", "--host", "--commands"]) {
  if (!args.has(flag)) fail(`missing required flag ${flag}`);
}
const sunPaths = args.get("--sun");
const cpuiPaths = args.get("--cpui");
if (sunPaths.length !== cpuiPaths.length) fail("--sun and --cpui must be given the same number of rounds");
const host = readJson(resolve(args.get("--host")[0]), "host");
const commands = readFileSync(resolve(args.get("--commands")[0]), "utf8")
  .split("\n")
  .map((line) => line.trim())
  .filter((line) => line.length > 0 && !line.startsWith("#"));
if (commands.length === 0) fail("commands file is empty");

const rounds = [];
for (const [index, sunPath] of sunPaths.entries()) {
  const sunReport = readJson(resolve(sunPath), `sun round ${index + 1}`);
  const cpuiReport = readJson(resolve(cpuiPaths[index]), `cpui round ${index + 1}`);
  validateSunPaired(sunReport, `sun round ${index + 1}`);
  validateCpuiPairedBench(cpuiReport, `cpui round ${index + 1}`);
  const gate = evaluateGate(sunReport, cpuiReport, `round ${index + 1}`);
  rounds.push({
    order: sunReport.methodology.order,
    sunReport: sunPath,
    cpuiReport: cpuiPaths[index],
    gate: {
      threshold: GATE_RATIO,
      scenes: gate.scenes,
      passed: gate.passed,
    },
  });
}
const gatePassed = rounds.every((round) => round.gate.passed);
const evidence = {
  schemaVersion: 1,
  kind: "moui-sun-cpui-paired-evidence",
  observedAt: host.observedAt,
  hostOs: host.os,
  hostArch: host.arch,
  cpu: host.cpu,
  powerMode: host.powerMode,
  moon: host.moon,
  rustc: host.rustc,
  cargo: host.cargo,
  commands,
  rounds,
  summary: {
    gatePassed,
    claim: gatePassed
      ? "Gate passed on every interleaved round for the matched scenes (Sun p95 <= 1.1x CPUI p95). No broader superiority claim: unmatched and unsupported scenes were not paired."
      : "Gate FAILED on at least one interleaved round for a matched scene (Sun p95 > 1.1x CPUI p95). Sun is slower than CPUI on the matched workload; no superiority claim is made.",
  },
};
writeFileSync(resolve(args.get("--out")[0]), JSON.stringify(evidence, null, 2) + "\n");
console.log(`paired evidence assembled: ${rounds.length} round(s), gatePassed=${gatePassed}`);
