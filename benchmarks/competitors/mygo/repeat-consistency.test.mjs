import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  compareReports,
  main,
  renderMarkdown,
  REPEAT_KIND,
  REPEAT_SCHEMA_VERSION,
} from "./repeat-consistency.mjs";
import { makeFixtureReport } from "./test-fixture.mjs";

function run1() {
  return makeFixtureReport({
    profile: "full",
    runLabel: "run1",
    timingShift: 0,
    loadAverage: { oneMinute: 1.25, fiveMinutes: 0.9, fifteenMinute: 0.6 },
  });
}

function run2() {
  return makeFixtureReport({
    profile: "full",
    runLabel: "run2",
    timingShift: 0.07,
    loadAverage: { oneMinute: 2.4, fiveMinutes: 1.1, fifteenMinute: 0.8 },
  });
}

function sceneById(report, id) {
  return report.scenes.find(scene => scene.id === id);
}

function expectFailed(result, check, token) {
  assert.equal(result.status, "failed", JSON.stringify(result.errors));
  assert.equal(result.checks[check], false, JSON.stringify(result.checks));
  assert.ok(
    result.errors.some(error => error.includes(token)),
    `expected an error containing ${JSON.stringify(token)}; got: ${result.errors.join("; ")}`,
  );
}

test("identical fixtures except timings, timestamps, command and load average pass", () => {
  const result = compareReports(run1(), run2(), { expectedProfile: "full" });
  assert.deepEqual(result.errors, []);
  assert.equal(result.status, "passed");
  assert.equal(result.schemaVersion, REPEAT_SCHEMA_VERSION);
  assert.equal(result.kind, REPEAT_KIND);
  assert.equal(result.profile, "full");
  assert.equal(result.protocolId, "mygo-headless-cpu-512-v1");
  assert.equal(result.comparison.mode, "repeat-determinism-and-separate-timings");
  assert.equal(result.comparison.runTimings, "separate");
  assert.equal(result.comparison.pooled, false);
  assert.equal(result.comparison.ratiosComputed, false);
  assert.equal(result.comparison.superiorityClaimed, false);
  assert.equal(result.comparison.workloadClass, "full-headless-render-pipeline");
  assert.equal(result.comparison.baselineClass, "renderer-frame-work-only");
  assert.equal(Object.values(result.checks).every(Boolean), true);
  assert.equal(result.runs.run1.observedAtLocal, "2026-12-28T00:30:00+08:00");
  assert.equal(result.runs.run2.observedAtLocal, "2026-12-28T00:31:00+08:00");
  assert.deepEqual(result.runs.run1.loadAverage, {
    oneMinute: 1.25,
    fiveMinutes: 0.9,
    fifteenMinute: 0.6,
  });
  assert.deepEqual(result.runs.run2.loadAverage, {
    oneMinute: 2.4,
    fiveMinutes: 1.1,
    fifteenMinute: 0.8,
  });
  assert.deepEqual(result.scenes.map(scene => scene.id), [
    "rect",
    "rounded",
    "gradient",
    "shadow",
    "text",
    "image",
    "clip",
    "transform",
    "layer",
  ]);
  const rect = result.scenes[0];
  assert.equal(rect.status, "measured");
  assert.equal(rect.frameMatches, true);
  assert.equal(rect.dimensionsMatch, true);
  assert.equal(rect.coverageMatches, true);
  assert.equal(rect.checksumMatches, true);
  assert.equal(rect.gateMatches, true);
  assert.equal(rect.run1.timing.medianMs, 1.16);
  assert.equal(rect.run2.timing.medianMs, 1.23);
  assert.equal(rect.run1.timing.sampleCount, 21);
  assert.equal(rect.run2.timing.sampleCount, 21);
  assert.equal(rect.run1.checksum, rect.run2.checksum);
  assert.equal(rect.run1.timing.samplesMs.length, 21);
  assert.equal(rect.run2.timing.samplesMs.length, 21);
  const layer = result.scenes[8];
  assert.equal(layer.status, "unavailable");
  assert.equal(layer.frameMatches, null);
  assert.equal(layer.dimensionsMatch, null);
  assert.equal(layer.coverageMatches, null);
  assert.equal(layer.checksumMatches, null);
  assert.equal(layer.gateMatches, null);
  assert.equal(layer.run1.timing, null);
  assert.equal(layer.run2.timing, null);
  assert.equal(layer.run1.skipReason, layer.run2.skipReason);
});

test("renderMarkdown keeps run timings in separate columns and records layer skip", () => {
  const markdown = renderMarkdown(compareReports(run1(), run2()));
  assert.match(markdown, /^# MyGo headless CPU repeat consistency/);
  assert.match(markdown, /- Status: `passed`/);
  assert.match(markdown, /- Profile: `full`; protocol: `mygo-headless-cpu-512-v1`/);
  assert.match(markdown, /## Consistency checks/);
  assert.match(markdown, /\| run 1 report validation \| passed \|/);
  assert.match(markdown, /\| host metadata excluding load average \| passed \|/);
  assert.match(markdown, /\| scene frames, dimensions, coverage, and checksums \| passed \|/);
  assert.match(markdown, /\| explicit unavailable layer record \| passed \|/);
  assert.match(markdown, /## Separate timings/);
  assert.match(
    markdown,
    /\| scene \| status \| run 1 median ms \| run 1 p95 ms \| run 1 batches \| run 2 median ms \| run 2 p95 ms \| run 2 batches \| note \|/,
  );
  assert.match(markdown, /\| rect \| measured \| 1\.160000 \| 1\.220000 \| 21 \| 1\.230000 \| 1\.290000 \| 21 \| separate per-run timing; not pooled \|/);
  assert.match(markdown, /\| layer \| unavailable \| — \| — \| — \| — \| — \| — \| MyGo v1\.0\.0-beta\.14 exposes grouped element opacity/);
  assert.match(markdown, /## Frame and gate consistency/);
  assert.match(markdown, /\| rect \| measured \| `sha256:[0-9a-f]{64}` \| `sha256:[0-9a-f]{64}` \| 0\.7656 \| 0\.7656 \| dimensions yes; coverage yes; checksum yes; gate yes \|/);
  assert.match(markdown, /\| layer \| unavailable \| `—` \| `—` \| — \| — \| not applicable \|/);
  assert.match(markdown, /- Timings from run 1 and run 2 remain separate and are not pooled/);
  assert.match(markdown, /Load average: run 1 1\.25 \/ 0\.90 \/ 0\.60; run 2 2\.40 \/ 1\.10 \/ 0\.80/);
  assert.match(markdown, /Shadow control: `passed`/);
  assert.doesNotMatch(markdown, /superiority claimed: `yes`/);
  assert.doesNotMatch(markdown, /pooled: `yes`/);
});

test("smoke fixtures pass with smoke profile and reject full expectation", () => {
  const first = makeFixtureReport({ profile: "smoke", runLabel: "run1" });
  const second = makeFixtureReport({ profile: "smoke", runLabel: "run2" });
  const result = compareReports(first, second, { expectedProfile: "smoke" });
  assert.deepEqual(result.errors, []);
  assert.equal(result.status, "passed");
  assert.equal(result.profile, "smoke");
  assert.equal(result.scenes[0].run1.timing.sampleCount, 5);

  expectFailed(
    compareReports(first, second, { expectedProfile: "full" }),
    "profileMatchesExpected",
    "profile must be full in both runs",
  );
});

test("unknown expected profile throws", () => {
  assert.throws(
    () => compareReports(run1(), run2(), { expectedProfile: "nightly" }),
    /expectedProfile must be one of full, smoke/,
  );
});

test("input validation catches invalid reports in either run", () => {
  const bad = run2();
  bad.workloadBoundary.pooled = true;
  const result = compareReports(run1(), bad);
  assert.equal(result.status, "failed");
  assert.equal(result.checks.inputValidationRun2, false);
  assert.equal(result.checks.inputValidationRun1, true);
  assert.ok(result.errors.some(error => error.startsWith("run2: ")));

  const badFirst = run1();
  badFirst.status = "failed";
  const resultFirst = compareReports(badFirst, run2());
  assert.equal(resultFirst.checks.inputValidationRun1, false);
  assert.ok(resultFirst.errors.some(error => error.startsWith("run1: ")));
});

test("stable host mutation fails while load average mutation is tolerated", () => {
  const changed = run2();
  changed.host.cpuModel = "Other Synthetic CPU";
  expectFailed(compareReports(run1(), changed), "stableHostIdentical", "stable host metadata");

  const loadOnly = run2();
  loadOnly.host.loadAverage = { oneMinute: 9.9, fiveMinutes: 9.8, fifteenMinute: 9.7 };
  const result = compareReports(run1(), loadOnly);
  assert.deepEqual(result.errors, []);
  assert.equal(result.checks.stableHostIdentical, true);
});

test("toolchain mutation fails", () => {
  const changed = run2();
  changed.toolchain.goVersion = "go1.27.5";
  expectFailed(compareReports(run1(), changed), "toolchainIdentical", "toolchain metadata");
});

test("repository head and harness fingerprint mutations fail separately", () => {
  const headChanged = run2();
  headChanged.repository.head = "ffffffffffffffffffffffffffffffffffffffff";
  expectFailed(compareReports(run1(), headChanged), "repositoryMetadataIdentical", "repository metadata");

  const fingerprintChanged = run2();
  fingerprintChanged.repository.harnessFingerprint = "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  expectFailed(
    compareReports(run1(), fingerprintChanged),
    "harnessFingerprintAndFilesIdentical",
    "harness fingerprint",
  );
});

test("MyGo identity and baseline context mutations fail", () => {
  const mygoChanged = run2();
  mygoChanged.mygo.version = "v1.0.0-beta.17";
  expectFailed(compareReports(run1(), mygoChanged), "mygoIdentityIdentical", "MyGo identity");

  const baselineChanged = run2();
  baselineChanged.baselineContext.sha256 = "sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
  expectFailed(compareReports(run1(), baselineChanged), "baselineContextIdentical", "baseline context");
});

test("protocol, workload boundary, correctness gate and shadow control mutations fail", () => {
  const protocolChanged = run2();
  protocolChanged.protocol.warmup = 3;
  expectFailed(compareReports(run1(), protocolChanged), "protocolIdentical", "protocol differs");

  const boundaryChanged = run2();
  boundaryChanged.workloadBoundary.pooled = false;
  boundaryChanged.workloadBoundary.class = "renderer-frame-work-only";
  expectFailed(compareReports(run1(), boundaryChanged), "workloadBoundaryIdentical", "workload boundary");

  const gateChanged = run2();
  gateChanged.correctnessGate.status = "failed";
  expectFailed(compareReports(run1(), gateChanged), "correctnessGateIdentical", "correctness gate differs");

  const shadowChanged = run2();
  shadowChanged.correctnessGate.shadowControl.changedPixels += 1;
  expectFailed(compareReports(run1(), shadowChanged), "shadowControlIdentical", "shadow blur control");
});

test("timing-only differences are tolerated and preserved separately", () => {
  const changed = run2();
  const rect = sceneById(changed, "rect");
  rect.statistics.samplesMs = rect.statistics.samplesMs.map(value => Number((value + 1.5).toFixed(6)));
  const ordered = [...rect.statistics.samplesMs].sort((a, b) => a - b);
  rect.statistics.medianMs = ordered[Math.floor(ordered.length / 2)];
  rect.statistics.p95Ms = ordered[Math.min(ordered.length - 1, Math.ceil(0.95 * ordered.length) - 1)];
  rect.statistics.minMs = ordered[0];
  rect.statistics.maxMs = ordered[ordered.length - 1];
  rect.statistics.meanMs = rect.statistics.samplesMs.reduce((sum, v) => sum + v, 0) / rect.statistics.samplesMs.length;
  rect.statistics.elapsedMs = rect.statistics.samplesMs.reduce((sum, v) => sum + v, 0);
  rect.statistics.iterationsPerSecond = rect.statistics.samplesMs.length / (rect.statistics.elapsedMs / 1000);
  const result = compareReports(run1(), changed);
  assert.deepEqual(result.errors, []);
  assert.equal(result.status, "passed");
  assert.equal(result.scenes[0].run1.timing.medianMs, 1.16);
  assert.equal(result.scenes[0].run2.timing.medianMs, rect.statistics.medianMs);
  assert.deepEqual(result.scenes[0].run2.timing.samplesMs, [...rect.statistics.samplesMs]);
});

test("scene frame, gate and metadata mutations fail", () => {
  const frameChanged = run2();
  sceneById(frameChanged, "gradient").frame.nonclearPixels += 1;
  expectFailed(compareReports(run1(), frameChanged), "sceneFramesAndCoverageIdentical", "scene frames");

  const gateChanged = run2();
  sceneById(gateChanged, "text").gate.deterministicRepeat = false;
  expectFailed(compareReports(run1(), gateChanged), "sceneGatesIdentical", "scene gates");

  const metadataChanged = run2();
  sceneById(metadataChanged, "clip").description = "different description";
  expectFailed(compareReports(run1(), metadataChanged), "sceneMetadataIdentical", "scene metadata");
});

test("missing or altered layer record fails layer and scene checks", () => {
  const removed = run2();
  removed.scenes = removed.scenes.filter(scene => scene.id !== "layer");
  removed.summary = { measured: 8, unavailable: 0, unavailableSceneIds: [] };
  const result = compareReports(run1(), removed);
  assert.equal(result.status, "failed");
  assert.equal(result.checks.layerUnavailableIdentical, false);
  assert.ok(result.errors.some(error => error.includes("unavailable layer record")));

  const measuredLayer = run2();
  const layer = sceneById(measuredLayer, "layer");
  layer.status = "measured";
  delete layer.skipReason;
  const resultMeasured = compareReports(run1(), measuredLayer);
  assert.equal(resultMeasured.checks.layerUnavailableIdentical, false);
  assert.equal(resultMeasured.checks.sceneSetsIdentical, false);
});

test("renderMarkdown reports failed status and consistency errors", () => {
  const changed = run2();
  changed.toolchain.goVersion = "go1.27.5";
  const result = compareReports(run1(), changed);
  const markdown = renderMarkdown(result);
  assert.match(markdown, /- Status: `failed`/);
  assert.match(markdown, /\| toolchain \| failed \|/);
  assert.match(markdown, /## Consistency errors/);
  assert.match(markdown, /- toolchain metadata differs between run 1 and run 2/);
});

test("CLI writes consistency JSON and Markdown and returns zero for passing fixtures", () => {
  const directory = mkdtempSync(join(tmpdir(), "mygo-repeat-consistency-"));
  try {
    const run1Path = join(directory, "run1.json");
    const run2Path = join(directory, "run2.json");
    const jsonOut = join(directory, "nested", "consistency.json");
    const mdOut = join(directory, "nested", "consistency.md");
    writeFileSync(run1Path, `${JSON.stringify(run1(), null, 2)}\n`);
    writeFileSync(run2Path, `${JSON.stringify(run2(), null, 2)}\n`);
    assert.equal(
      main([
        "--run1",
        run1Path,
        "--run2",
        run2Path,
        "--json-out",
        jsonOut,
        "--md-out",
        mdOut,
      ]),
      0,
    );
    const written = JSON.parse(readFileSync(jsonOut, "utf8"));
    assert.equal(written.status, "passed");
    assert.equal(written.kind, REPEAT_KIND);
    assert.equal(written.comparison.pooled, false);
    assert.match(readFileSync(mdOut, "utf8"), /## Separate timings/);
    assert.match(readFileSync(mdOut, "utf8"), /\| rect \| measured \| 1\.160000 \| 1\.220000 \| 21 \| 1\.230000 \| 1\.290000 \| 21 \|/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("CLI accepts smoke fixtures only with --smoke", () => {
  const directory = mkdtempSync(join(tmpdir(), "mygo-repeat-smoke-"));
  try {
    const firstPath = join(directory, "smoke1.json");
    const secondPath = join(directory, "smoke2.json");
    const jsonOut = join(directory, "consistency.json");
    const mdOut = join(directory, "consistency.md");
    writeFileSync(firstPath, `${JSON.stringify(makeFixtureReport({ profile: "smoke", runLabel: "run1" }), null, 2)}\n`);
    writeFileSync(secondPath, `${JSON.stringify(makeFixtureReport({ profile: "smoke", runLabel: "run2" }), null, 2)}\n`);
    assert.equal(
      main(["--run1", firstPath, "--run2", secondPath, "--json-out", jsonOut, "--md-out", mdOut]),
      1,
    );
    assert.equal(
      main(["--run1", firstPath, "--run2", secondPath, "--json-out", jsonOut, "--md-out", mdOut, "--smoke"]),
      0,
    );
    assert.equal(JSON.parse(readFileSync(jsonOut, "utf8")).profile, "smoke");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("CLI rejects duplicate, overlapping and unreadable inputs", () => {
  const directory = mkdtempSync(join(tmpdir(), "mygo-repeat-bad-"));
  try {
    const run1Path = join(directory, "run1.json");
    const run2Path = join(directory, "run2.json");
    const jsonOut = join(directory, "consistency.json");
    const mdOut = join(directory, "consistency.md");
    writeFileSync(run1Path, `${JSON.stringify(run1(), null, 2)}\n`);
    writeFileSync(run2Path, `${JSON.stringify(run2(), null, 2)}\n`);
    assert.equal(
      main(["--run1", run1Path, "--run2", run1Path, "--json-out", jsonOut, "--md-out", mdOut]),
      1,
    );
    assert.equal(
      main(["--run1", run1Path, "--run2", run2Path, "--json-out", run1Path, "--md-out", mdOut]),
      1,
    );
    assert.equal(
      main(["--run1", run1Path, "--run2", run2Path, "--json-out", jsonOut, "--md-out", jsonOut]),
      1,
    );
    assert.equal(
      main(["--run1", join(directory, "missing.json"), "--run2", run2Path, "--json-out", jsonOut, "--md-out", mdOut]),
      1,
    );
    assert.equal(
      main(["--run1", run1Path, "--run2", run2Path, "--json-out", jsonOut]),
      1,
    );
    assert.equal(
      main(["--run1", run1Path, "--run2", run2Path, "--json-out", jsonOut, "--md-out", mdOut, "--smoke", "--smoke"]),
      1,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("CLI returns one when consistency fails but still writes evidence", () => {
  const directory = mkdtempSync(join(tmpdir(), "mygo-repeat-failed-"));
  try {
    const changed = run2();
    changed.host.cpuModel = "Other Synthetic CPU";
    const run1Path = join(directory, "run1.json");
    const run2Path = join(directory, "run2.json");
    const jsonOut = join(directory, "consistency.json");
    const mdOut = join(directory, "consistency.md");
    writeFileSync(run1Path, `${JSON.stringify(run1(), null, 2)}\n`);
    writeFileSync(run2Path, `${JSON.stringify(changed, null, 2)}\n`);
    assert.equal(
      main(["--run1", run1Path, "--run2", run2Path, "--json-out", jsonOut, "--md-out", mdOut]),
      1,
    );
    const written = JSON.parse(readFileSync(jsonOut, "utf8"));
    assert.equal(written.status, "failed");
    assert.equal(written.checks.stableHostIdentical, false);
    assert.match(readFileSync(mdOut, "utf8"), /- Status: `failed`/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("--help returns zero", () => {
  assert.equal(main(["--help"]), 0);
});
