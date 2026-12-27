import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import { validateComparison } from "./validate-paired-comparison.mjs";

const dir = join(dirname(fileURLToPath(import.meta.url)), "evidence", "paired");
const load = name => JSON.parse(readFileSync(join(dir, name), "utf8"));
const inputs = () => ({
  sunR1: load("sun-r1.json"),
  sunR2: load("sun-r2.json"),
  mygoR1: load("mygo-r1.json"),
  mygoR2: load("mygo-r2.json"),
});

test("checked-in paired comparison validates against raw reports", () => {
  assert.deepEqual(validateComparison(load("comparison.json"), inputs()), []);
});

test("comparison validator recomputes statistics from raw samples", () => {
  const doc = load("comparison.json");
  doc.scenes[0].sun.medianMs += 0.01;
  assert.ok(validateComparison(doc, inputs()).some(e => e.includes("sun.medianMs")));
  const ratio = load("comparison.json");
  ratio.scenes[1].medianRatioSunOverMyGo = 1;
  assert.ok(validateComparison(ratio, inputs()).some(e => e.includes("median ratio")));
});

test("comparison validator rejects layer, head mismatch, and gate failures", () => {
  const withLayer = load("comparison.json");
  withLayer.scenes.push({ ...withLayer.scenes[0], scene: "layer" });
  assert.ok(validateComparison(withLayer, inputs()).length > 0);

  const inputs2 = inputs();
  inputs2.sunR2.git_sha = "0".repeat(40);
  assert.ok(validateComparison(load("comparison.json"), inputs2).some(e => e.includes("different git_sha")));

  const inputs3 = inputs();
  inputs3.mygoR1.correctnessGate.status = "failed";
  assert.ok(validateComparison(load("comparison.json"), inputs3).some(e => e.includes("correctness gates")));
});
