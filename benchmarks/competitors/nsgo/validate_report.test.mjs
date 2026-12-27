import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const validator = join(repoRoot, "benchmarks/competitors/nsgo/validate_report.mjs");

const base = () => JSON.parse(readFileSync(join(repoRoot, "benchmarks/competitors/nsgo/testdata/example-report.json"), "utf8"));

function runValidator(report, extraArgs = []) {
  const dir = mkdtempSync(join(tmpdir(), "nsgo-validate-"));
  try {
    const jsonPath = join(dir, "report.json");
    writeFileSync(jsonPath, JSON.stringify(report, null, 2));
    execFileSync(process.execPath, [validator, jsonPath, ...extraArgs], { stdio: "pipe" });
    return { ok: true };
  } catch (error) {
    return { ok: false, output: String(error.stderr || error.stdout || error.message) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("the checked-in observed report validates", () => {
  assert.equal(runValidator(base(), ["--expect-all"]).ok, true);
});

test("the validator rejects a changed pinned commit", () => {
  const candidate = base();
  candidate.framework.commit = "0000000000000000000000000000000000000000";
  const result = runValidator(candidate);
  assert.equal(result.ok, false);
  assert.match(result.output, /pinned tag commit/);
});

test("the validator rejects a repeat checksum mismatch", () => {
  const candidate = base();
  candidate.scenes[0].repeatChecksum = "fnv1a32:00000000";
  const result = runValidator(candidate);
  assert.equal(result.ok, false);
  assert.match(result.output, /repeatChecksum/);
});

test("the validator rejects a report that drops the shadow boundary", () => {
  const candidate = base();
  candidate.unsupported = candidate.unsupported.filter(entry => entry.id !== "shadow");
  const result = runValidator(candidate);
  assert.equal(result.ok, false);
  assert.match(result.output, /shadow/);
});

test("the validator rejects a non-Cairo workload class", () => {
  const candidate = base();
  candidate.workloadClass = "gtk4-native-frame";
  const result = runValidator(candidate);
  assert.equal(result.ok, false);
  assert.match(result.output, /workloadClass/);
});

test("the validator rejects a missing required scene under --expect-all", () => {
  const candidate = base();
  candidate.scenes = candidate.scenes.filter(scene => scene.id !== "layer");
  const result = runValidator(candidate, ["--expect-all"]);
  assert.equal(result.ok, false);
  assert.match(result.output, /--expect-all requires all 9 scenes/);
});
