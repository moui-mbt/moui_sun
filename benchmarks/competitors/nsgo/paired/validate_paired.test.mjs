import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const evidenceDir = join(repoRoot, "benchmarks/competitors/nsgo/paired-evidence");
const validator = join(repoRoot, "benchmarks/competitors/nsgo/paired/validate_paired.mjs");
const builder = join(repoRoot, "benchmarks/competitors/nsgo/paired/build-summary.mjs");

function stage(files = {}) {
  const dir = mkdtempSync(join(tmpdir(), "nsgo-paired-"));
  const pairedDir = join(dir, "paired");
  const evDir = join(dir, "paired-evidence");
  cpSync(join(repoRoot, "benchmarks/competitors/nsgo/paired"), pairedDir, { recursive: true });
  cpSync(evidenceDir, evDir, { recursive: true });
  for (const [name, value] of Object.entries(files)) {
    writeFileSync(join(evDir, name), typeof value === "string" ? value : JSON.stringify(value, null, 2));
  }
  return dir;
}

function runValidator(dir) {
  const result = spawnSync(process.execPath, [join(dir, "paired/validate_paired.mjs")], { encoding: "utf8" });
  return { ok: result.status === 0, output: `${result.stdout || ""}${result.stderr || ""}` };
}

function baseSummary() {
  return JSON.parse(readFileSync(join(evidenceDir, "summary.json"), "utf8"));
}
function baseNsgo(round = 1) {
  return JSON.parse(readFileSync(join(evidenceDir, `nsgo-round${round}.json`), "utf8"));
}
function baseSun(round = 1) {
  return JSON.parse(readFileSync(join(evidenceDir, `sun-round${round}.json`), "utf8"));
}

test("the checked-in paired evidence validates", () => {
  const dir = stage();
  try {
    assert.equal(runValidator(dir).ok, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the validator rejects a tampered summary ratio", () => {
  const candidate = baseSummary();
  candidate.matchedScenes[0].rounds[0].ratio = 0.5;
  const dir = stage({ "summary.json": candidate });
  try {
    const result = runValidator(dir);
    assert.equal(result.ok, false);
    assert.match(result.output, /ratio/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the validator rejects a flipped gate result", () => {
  const candidate = baseSummary();
  candidate.matchedScenes.find((scene) => scene.id === "text").gate.passed = false;
  const dir = stage({ "summary.json": candidate });
  try {
    const result = runValidator(dir);
    assert.equal(result.ok, false);
    assert.match(result.output, /gate\.passed/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the validator rejects a build+render (non-playback) NSGo report", () => {
  const candidate = baseNsgo(1);
  candidate.methodology.entryPoint =
    "nsgotest.Render -> internal/platform/linux.RenderDrawing (Cairo image surface, Pango text)";
  const dir = stage({ "nsgo-round1.json": candidate });
  try {
    const result = runValidator(dir);
    assert.equal(result.ok, false);
    assert.match(result.output, /prebuilt Drawing/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the validator rejects a debug NSGo report", () => {
  const candidate = baseNsgo(2);
  candidate.methodology.buildMode = "debug";
  const dir = stage({ "nsgo-round2.json": candidate });
  try {
    const result = runValidator(dir);
    assert.equal(result.ok, false);
    assert.match(result.output, /buildMode/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the validator rejects a wrong NSGo pin commit", () => {
  const candidate = baseNsgo(1);
  candidate.framework.commit = "0000000000000000000000000000000000000000";
  const dir = stage({ "nsgo-round1.json": candidate });
  try {
    const result = runValidator(dir);
    assert.equal(result.ok, false);
    assert.match(result.output, /commit/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the validator rejects a wrong font SHA-256", () => {
  const candidate = baseNsgo(1);
  candidate.methodology.fontSha256 = "0".repeat(64);
  const dir = stage({ "nsgo-round1.json": candidate });
  try {
    const result = runValidator(dir);
    assert.equal(result.ok, false);
    assert.match(result.output, /font SHA/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the validator rejects checksum drift between rounds", () => {
  const candidate = baseNsgo(2);
  candidate.scenes.find((scene) => scene.id === "rect").checksum = "fnv1a32:00000000";
  candidate.scenes.find((scene) => scene.id === "rect").repeatChecksum = "fnv1a32:00000000";
  const dir = stage({ "nsgo-round2.json": candidate });
  try {
    const result = runValidator(dir);
    assert.equal(result.ok, false);
    assert.match(result.output, /drifted/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the validator rejects a paired shadow claim", () => {
  const candidate = baseSummary();
  candidate.shadow.paired = true;
  const dir = stage({ "summary.json": candidate });
  try {
    const result = runValidator(dir);
    assert.equal(result.ok, false);
    assert.match(result.output, /shadow must remain unpaired/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the builder regenerates the checked-in summary from the raw reports", () => {
  const dir = stage();
  try {
    execFileSync(process.execPath, [join(dir, "paired/build-summary.mjs")], { stdio: "pipe" });
    assert.deepEqual(
      JSON.parse(readFileSync(join(dir, "paired-evidence/summary.json"), "utf8")),
      baseSummary(),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the validator rejects a Sun report with an unsupported command", () => {
  const candidate = baseSun(1);
  candidate.scenes.find((scene) => scene.id === "clip").unsupported_commands = 1;
  const dir = stage({ "sun-round1.json": candidate });
  try {
    const result = runValidator(dir);
    assert.equal(result.ok, false);
    assert.match(result.output, /unsupported/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
