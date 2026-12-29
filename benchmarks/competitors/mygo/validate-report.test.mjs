import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  main,
  validateReport,
} from "./validate-report.mjs";
import { fixtureMarkdown, makeFixtureReport } from "./test-fixture.mjs";

function copyFixture(options = {}) {
  return makeFixtureReport({ profile: "full", runLabel: "run1", ...options });
}

function sceneById(report, id) {
  return report.scenes.find(scene => scene.id === id);
}

function assertInvalid(report, options = {}, token = null) {
  const result = validateReport(report, {
    expectedProfile: "full",
    ...options,
  });
  assert.ok(
    result.errors.length > 0,
    "expected validator to reject the mutated report",
  );
  if (token !== null) {
    assert.ok(
      result.errors.some(error => error.includes(token)),
      `expected an error containing ${JSON.stringify(token)}; got: ${result.errors.join("; ")}`,
    );
  }
}

function replaceMarkdownRowCell(markdown, sceneId, cellIndex, value) {
  const lines = markdown.split("\n");
  const index = lines.findIndex(line => line.startsWith(`| ${sceneId} | measured |`));
  assert.notEqual(index, -1, `missing measured row for ${sceneId}`);
  const cells = lines[index].split("|");
  cells[cellIndex] = ` ${value} `;
  lines[index] = cells.join("|");
  return lines.join("\n");
}

function removeMarkdownRow(markdown, sceneId) {
  const lines = markdown.split("\n");
  const index = lines.findIndex(
    line =>
      line.startsWith(`| ${sceneId} | measured |`) ||
      line.startsWith(`| ${sceneId} | unavailable |`),
  );
  assert.notEqual(index, -1, `missing row for ${sceneId}`);
  lines.splice(index, 1);
  return lines.join("\n");
}

test("valid full fixture passes JSON and Markdown validation", () => {
  const report = copyFixture();
  const result = validateReport(report, {
    expectedProfile: "full",
    markdown: fixtureMarkdown(report),
  });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(result.summary, { measured: 8, unavailable: 1, samples: 21 });
});

test("valid smoke fixture passes JSON and Markdown validation", () => {
  const report = makeFixtureReport({ profile: "smoke", runLabel: "smoke" });
  const result = validateReport(report, {
    expectedProfile: "smoke",
    markdown: fixtureMarkdown(report),
  });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.summary, { measured: 8, unavailable: 1, samples: 5 });
});

test("validator rejects envelope and metadata mutations", () => {
  const missing = copyFixture();
  delete missing.toolchain;
  assertInvalid(missing, {}, "keys must be exactly");

  const extra = copyFixture();
  extra.extraField = true;
  assertInvalid(extra, {}, "keys must be exactly");

  const schema = copyFixture();
  schema.schemaVersion = 2;
  assertInvalid(schema, {}, "schemaVersion");

  const kind = copyFixture();
  kind.kind = "other";
  assertInvalid(kind, {}, "kind");

  const status = copyFixture();
  status.status = "pending";
  assertInvalid(status, {}, "status");

  const profile = copyFixture();
  profile.profile = "smoke";
  assertInvalid(profile, { expectedProfile: "full" }, "profile: expected full");
});

test("validator rejects protocol mutations", () => {
  const mutations = [
    ["id", report => { report.protocol.id = "other"; }, "protocol.id"],
    ["width", report => { report.protocol.sceneWidth = 511; }, "protocol.sceneWidth"],
    ["height", report => { report.protocol.sceneHeight = 513; }, "protocol.sceneHeight"],
    ["scale", report => { report.protocol.scaleFactor = 2; }, "scaleFactor"],
    ["full warmup", report => { report.protocol.warmup = 1; }, "full profile requires at least 2"],
    ["samples floor", report => { report.protocol.samples = 4; }, "protocol.samples"],
    ["iterations floor", report => { report.protocol.iterations = 0; }, "protocol.iterations"],
    ["build mode", report => { report.protocol.buildMode = "debug"; }, "protocol.buildMode"],
    ["timed operation", report => { report.protocol.timedOperation = "other"; }, "protocol.timedOperation"],
    ["clock", report => { report.protocol.clock = "other"; }, "protocol.clock"],
    ["statistic", report => { report.protocol.statistic = "other"; }, "protocol.statistic"],
    ["scene ids", report => { report.protocol.sceneIDs.reverse(); }, "protocol.sceneIDs"],
    ["extra key", report => { report.protocol.extra = true; }, "keys must be exactly"],
  ];
  for (const [name, mutate, token] of mutations) {
    test(`protocol ${name}`, () => {
      const report = copyFixture();
      mutate(report);
      assertInvalid(report, {}, token);
    });
  }

  const smokeWrong = makeFixtureReport({ profile: "smoke", runLabel: "smoke" });
  smokeWrong.protocol.samples = 4;
  assertInvalid(smokeWrong, { expectedProfile: "smoke" }, "protocol.samples");

  const smokeIterations = makeFixtureReport({ profile: "smoke", runLabel: "smoke" });
  smokeIterations.protocol.iterations = 2;
  assertInvalid(smokeIterations, { expectedProfile: "smoke" }, "protocol.iterations");
});

test("validator rejects time and command mutations", () => {
  const badUtc = copyFixture();
  badUtc.observedAtUtc = "2026-12-27 16:30:00Z";
  assertInvalid(badUtc, {}, "observedAtUtc");

  const mismatchedTimes = copyFixture();
  mismatchedTimes.observedAtLocal = "2026-12-28T00:31:00+08:00";
  mismatchedTimes.observedAt = mismatchedTimes.observedAtLocal;
  assertInvalid(mismatchedTimes, {}, "same instant");

  const mismatchedLocal = copyFixture();
  mismatchedLocal.observedAt = "2026-12-28T00:29:00+08:00";
  assertInvalid(mismatchedLocal, {}, "observedAt");

  const timezone = copyFixture();
  timezone.timezone = "UTC";
  assertInvalid(timezone, {}, "timezone: must match host.timezone");

  const missingJson = copyFixture();
  missingJson.command = ["mygo-bench", "--md-out", "/tmp/fixture.md"];
  assertInvalid(missingJson, {}, "json-out flag");

  const fullSmoke = copyFixture();
  fullSmoke.command.push("--smoke");
  assertInvalid(fullSmoke, {}, "full profile must not include");

  const smokeNoFlag = makeFixtureReport({ profile: "smoke", runLabel: "smoke" });
  smokeNoFlag.command = smokeNoFlag.command.filter(argument => argument !== "--smoke");
  assertInvalid(smokeNoFlag, { expectedProfile: "smoke" }, "smoke profile must include");

  const emptyCommand = copyFixture();
  emptyCommand.command = [];
  assertInvalid(emptyCommand, {}, "command");
});

test("validator rejects workload boundary mutations", () => {
  for (const field of ["paired", "pooled", "ratiosComputed", "superiorityClaimed"]) {
    const report = copyFixture();
    report.workloadBoundary[field] = true;
    assertInvalid(report, {}, `workloadBoundary.${field}: must be false`);
  }
  const caveat = copyFixture();
  caveat.workloadBoundary.caveat = "Separate measurements only.";
  assertInvalid(caveat, {}, "do not pool");

  const includes = copyFixture();
  includes.workloadBoundary.includes = ["only one item"];
  assertInvalid(includes, {}, "workloadBoundary.includes");

  const baselineIncludes = copyFixture();
  baselineIncludes.workloadBoundary.baselineIncludes = ["only one item"];
  assertInvalid(baselineIncludes, {}, "workloadBoundary.baselineIncludes");

  const extra = copyFixture();
  extra.workloadBoundary.extra = true;
  assertInvalid(extra, {}, "keys must be exactly");
});

test("validator rejects host mutations", () => {
  const mutations = [
    ["os", report => { report.host.os = "darwin"; }, "host.os"],
    ["distribution", report => { report.host.distribution = ""; }, "host.distribution"],
    ["cpu unknown", report => { report.host.cpuModel = "unknown"; }, "cpuModel"],
    ["cpu unspecified", report => { report.host.cpuModel = "unspecified"; }, "cpuModel"],
    ["logicalCPUs", report => { report.host.logicalCPUs = 0; }, "host.logicalCPUs"],
    ["sockets", report => { report.host.sockets = 0; }, "host.sockets"],
    ["physicalCores", report => { report.host.physicalCores = 0; }, "host.physicalCores"],
    ["threadsPerCore", report => { report.host.threadsPerCore = 0; }, "host.threadsPerCore"],
    ["gpu physical", report => { report.host.gpu.physical = ""; }, "host.gpu.physical"],
    ["gpu acceleration", report => { report.host.gpu.acceleration = ""; }, "host.gpu.acceleration"],
    ["gpu device key", report => {
      report.host.gpu.devices = [{ driver: "drm", vendor: "0x1", device: "0x2", class: "c", extra: true }];
    }, "keys must be exactly"],
    ["gpu extra key", report => { report.host.gpu.extra = 1; }, "keys must be exactly"],
    ["power label", report => { report.host.powerMode.label = ""; }, "host.powerMode.label"],
    ["power source", report => { report.host.powerMode.source = ""; }, "host.powerMode.source"],
    ["load negative", report => { report.host.loadAverage.oneMinute = -1; }, "host.loadAverage.oneMinute"],
    ["load extra key", report => { report.host.loadAverage.extra = 1; }, "keys must be exactly"],
    ["host extra key", report => { report.host.extra = 1; }, "keys must be exactly"],
  ];
  for (const [name, mutate, token] of mutations) {
    test(`host ${name}`, () => {
      const report = copyFixture();
      mutate(report);
      assertInvalid(report, {}, token);
    });
  }
});

test("validator rejects toolchain mutations", () => {
  const mutations = [
    ["go version", report => { report.toolchain.goVersion = "go1.27.2"; }, "below verified minimum"],
    ["minimum", report => { report.toolchain.minimumGoVersion = "1.26.0"; }, "minimumGoVersion"],
    ["go binary empty", report => { report.toolchain.goBinary = ""; }, "toolchain.goBinary"],
    ["go binary hash", report => { report.toolchain.goBinarySha256 = "sha256:abc"; }, "goBinarySha256"],
    ["gomodcache empty", report => { report.toolchain.gomodcache = ""; }, "toolchain.gomodcache"],
    ["gocache empty", report => { report.toolchain.gocache = ""; }, "toolchain.gocache"],
    ["goos", report => { report.toolchain.goos = "darwin"; }, "toolchain.goos"],
    ["goarch", report => { report.toolchain.goarch = "arm64"; }, "toolchain.goarch"],
    ["cgoEnabled", report => { report.toolchain.cgoEnabled = "1"; }, "toolchain.cgoEnabled"],
    ["gotoolchain", report => { report.toolchain.gotoolchain = "auto"; }, "toolchain.gotoolchain"],
    ["build mode", report => { report.toolchain.buildMode = "debug"; }, "toolchain.buildMode"],
    ["trimpath", report => { report.toolchain.buildCommand = "go build -o /home/fixture/.cache/mygo-bench/build/mygo-bench ."; }, "must include -trimpath"],
    ["buildvcs", report => { report.toolchain.buildCommand = "go build -trimpath -o /home/fixture/.cache/mygo-bench/build/mygo-bench ."; }, "must include -buildvcs=false"],
    ["build command binary", report => { report.toolchain.buildCommand = "go build -trimpath -buildvcs=false -o /tmp/other ."; }, "must name the recorded harness binary"],
    ["build flags", report => { report.toolchain.buildFlags = ["-trimpath"]; }, "buildFlags"],
    ["harness binary empty", report => { report.toolchain.harnessBinary = ""; }, "toolchain.harnessBinary"],
    ["harness hash", report => { report.toolchain.harnessBinarySha256 = "sha256:abc"; }, "harnessBinarySha256"],
    ["module extra key", report => { report.toolchain.module.extra = true; }, "keys must be exactly"],
    ["module path", report => { report.toolchain.module.path = "github.com/other/mygo"; }, "module.path"],
    ["module version", report => { report.toolchain.module.version = "v1.0.0-beta.17"; }, "module.version"],
    ["module checksum", report => { report.toolchain.module.checksum = "h1:wrong"; }, "module.checksum"],
    ["module zip", report => { report.toolchain.module.zipSha256 = "sha256:" + "0".repeat(64); }, "zipSha256"],
    ["module mod", report => { report.toolchain.module.modSha256 = "sha256:" + "0".repeat(64); }, "modSha256"],
    ["module min", report => { report.toolchain.module.minimumGoVersion = "1.27.2"; }, "module.minimumGoVersion"],
    ["dependency extra key", report => { report.toolchain.dependencies[0].extra = true; }, "keys must be exactly"],
    ["dependency sum", report => { report.toolchain.dependencies[0].sum = "wrong"; }, "must match h1:"],
    ["missing mygo dependency", report => {
      report.toolchain.dependencies = report.toolchain.dependencies.filter(dep => dep.path !== "github.com/egoist/mygo");
    }, "missing github.com/egoist/mygo"],
    ["mygo dependency version", report => {
      report.toolchain.dependencies.find(dep => dep.path === "github.com/egoist/mygo").version = "v1.0.0-beta.17";
    }, "MyGo dependency must be"],
    ["toolchain extra key", report => { report.toolchain.extra = true; }, "keys must be exactly"],
  ];
  for (const [name, mutate, token] of mutations) {
    test(`toolchain ${name}`, () => {
      const report = copyFixture();
      mutate(report);
      assertInvalid(report, {}, token);
    });
  }
});

test("validator rejects repository and workspace path mutations", () => {
  const relativeRoot = copyFixture();
  relativeRoot.repository.root = "relative/repo";
  assertInvalid(relativeRoot, {}, "repository.root");

  const head = copyFixture();
  head.repository.head = "not-a-commit";
  assertInvalid(head, {}, "repository.head");

  const branch = copyFixture();
  branch.repository.branch = "";
  assertInvalid(branch, {}, "repository.branch");

  const clean = copyFixture();
  clean.repository.cleanStart = false;
  assertInvalid(clean, {}, "repository.cleanStart");

  const dirty = copyFixture();
  dirty.repository.dirtyPaths = [" M benchmarks/competitors/mygo/main.go"];
  assertInvalid(dirty, {}, "dirtyPaths");

  const fingerprint = copyFixture();
  fingerprint.repository.harnessFingerprint = "sha256:wrong";
  assertInvalid(fingerprint, {}, "harnessFingerprint");

  const staleFingerprint = copyFixture();
  staleFingerprint.repository.harnessFingerprint = "sha256:" + "a".repeat(64);
  assertInvalid(staleFingerprint, {}, "does not match recomputed");

  const missingFile = copyFixture();
  delete missingFile.repository.harnessFiles["README.md"];
  // Legacy manifests are accepted only when the fingerprint still matches
  // the recorded hashes; deleting a file without recomputing it fails.
  assertInvalid(missingFile, {}, "does not match recomputed");

  const extraFile = copyFixture();
  extraFile.repository.harnessFiles["extra.go"] = "sha256:" + "b".repeat(64);
  assertInvalid(extraFile, {}, "harnessFiles: keys must be exactly");

  const badFileHash = copyFixture();
  badFileHash.repository.harnessFiles["README.md"] = "sha256:short";
  assertInvalid(badFileHash, {}, "README.md");

  const extraRepoKey = copyFixture();
  extraRepoKey.repository.extra = true;
  assertInvalid(extraRepoKey, {}, "keys must be exactly");

  for (const field of ["goBinary", "gomodcache", "gocache", "harnessBinary"]) {
    const report = copyFixture();
    report.toolchain[field] = `/home/fixture/repo/${field}`;
    assertInvalid(report, {}, `${field}: must be outside repository root`);
  }
});

test("validator rejects MyGo identity mutations", () => {
  const mutations = [
    ["id", report => { report.mygo.id = "sun"; }, "mygo.id"],
    ["name", report => { report.mygo.name = "Sun"; }, "mygo.name"],
    ["repository", report => { report.mygo.repository = "https://github.com/other/mygo"; }, "mygo.repository"],
    ["version", report => { report.mygo.version = "v1.0.0-beta.17"; }, "mygo.version"],
    ["commit", report => { report.mygo.commit = "0".repeat(40); }, "mygo.commit"],
    ["published", report => { report.mygo.publishedAt = "2026-12-26T20:42:53Z"; }, "mygo.publishedAt"],
    ["minimum", report => { report.mygo.minimumGoVersion = "1.27.2"; }, "mygo.minimumGoVersion"],
    ["pinSource", report => { report.mygo.pinSource = ""; }, "mygo.pinSource"],
    ["pinRationale", report => { report.mygo.pinRationale = ""; }, "mygo.pinRationale"],
    ["observedAt", report => { report.mygo.identityObservedAt = "not-a-date"; }, "identityObservedAt"],
    ["newer tags count", report => { report.mygo.newerTags.pop(); }, "beta.15, beta.16, and beta.17"],
    ["newer tag content", report => { report.mygo.newerTags[0].tag = "v1.0.0-beta.18"; }, "newerTags[0].tag"],
    ["newer tag extra", report => { report.mygo.newerTags[0].extra = true; }, "keys must be exactly"],
    ["version difference", report => { report.mygo.versionDifference = "Official beta.17 exists after beta.14."; }, "does not benchmark beta.17"],
    ["official commit", report => { report.mygo.officialMainHead.commit = "xyz"; }, "officialMainHead.commit"],
    ["official committedAt", report => { report.mygo.officialMainHead.committedAt = "yesterday"; }, "officialMainHead.committedAt"],
    ["official observedAt", report => { report.mygo.officialMainHead.observedAt = "today"; }, "officialMainHead.observedAt"],
    ["official note", report => { report.mygo.officialMainHead.note = ""; }, "officialMainHead.note"],
    ["registry commit", report => { report.mygo.registryMainEvidence.commit = "xyz"; }, "registryMainEvidence.commit"],
    ["registry observedAt", report => { report.mygo.registryMainEvidence.observedAt = "2026-12"; }, "registryMainEvidence.observedAt"],
    ["registry note", report => { report.mygo.registryMainEvidence.note = ""; }, "registryMainEvidence.note"],
    ["extra key", report => { report.mygo.extra = true; }, "keys must be exactly"],
  ];
  for (const [name, mutate, token] of mutations) {
    test(`mygo ${name}`, () => {
      const report = copyFixture();
      mutate(report);
      assertInvalid(report, {}, token);
    });
  }
});

test("validator rejects baseline context mutations", () => {
  const mutations = [
    ["path", report => { report.baselineContext.path = "benchmarks/paired/evidence/x.json"; }, "baselineContext.path"],
    ["sha", report => { report.baselineContext.sha256 = "sha256:abc"; }, "baselineContext.sha256"],
    ["comparison", report => { report.baselineContext.comparison = "pooled"; }, "baselineContext.comparison"],
    ["paired", report => { report.baselineContext.paired = true; }, "baselineContext.paired"],
    ["pooled", report => { report.baselineContext.pooled = true; }, "baselineContext.pooled"],
    ["ratios", report => { report.baselineContext.ratiosComputed = true; }, "baselineContext.ratiosComputed"],
    ["superiority", report => { report.baselineContext.superiorityClaimed = true; }, "baselineContext.superiorityClaimed"],
    ["extra key", report => { report.baselineContext.extra = true; }, "keys must be exactly"],
  ];
  for (const [name, mutate, token] of mutations) {
    test(`baseline ${name}`, () => {
      const report = copyFixture();
      mutate(report);
      assertInvalid(report, {}, token);
    });
  }
});

test("validator rejects correctness gate mutations", () => {
  const gateStatus = copyFixture();
  gateStatus.correctnessGate.status = "failed";
  assertInvalid(gateStatus, {}, "correctnessGate.status");

  const missingGate = copyFixture();
  delete missingGate.correctnessGate;
  assertInvalid(missingGate, {}, "correctnessGate");

  const gateExtra = copyFixture();
  gateExtra.correctnessGate.extra = true;
  assertInvalid(gateExtra, {}, "keys must be exactly");

  const environmentMutations = [
    ["MYGO_GPU", report => { report.correctnessGate.environment.MYGO_GPU = "1"; }, "MYGO_GPU"],
    ["CGO_ENABLED", report => { report.correctnessGate.environment.CGO_ENABLED = "1"; }, "CGO_ENABLED"],
    ["GOTOOLCHAIN", report => { report.correctnessGate.environment.GOTOOLCHAIN = "auto"; }, "GOTOOLCHAIN"],
    ["headlessRender", report => { report.correctnessGate.environment.headlessRender = false; }, "headlessRender"],
    ["cpuPath", report => { report.correctnessGate.environment.cpuPath = false; }, "environment.cpuPath"],
    ["scaleFactor", report => { report.correctnessGate.environment.scaleFactor = 2; }, "scaleFactor"],
    ["cachesOutsideRepo", report => { report.correctnessGate.environment.cachesOutsideRepo = false; }, "cachesOutsideRepo"],
    ["binariesOutsideRepo", report => { report.correctnessGate.environment.binariesOutsideRepo = false; }, "binariesOutsideRepo"],
    ["cleanStart", report => { report.correctnessGate.environment.cleanStart = false; }, "environment.cleanStart"],
    ["extra key", report => { report.correctnessGate.environment.extra = true; }, "keys must be exactly"],
  ];
  for (const [name, mutate, token] of environmentMutations) {
    test(`gate environment ${name}`, () => {
      const report = copyFixture();
      mutate(report);
      assertInvalid(report, {}, token);
    });
  }
});

test("validator rejects shadow control mutations", () => {
  const mutations = [
    ["status", report => { report.correctnessGate.shadowControl.status = "failed"; }, "shadowControl.status"],
    ["blurred checksum format", report => { report.correctnessGate.shadowControl.blurredChecksum = "sha256:abc"; }, "blurredChecksum"],
    ["blurred checksum value", report => { report.correctnessGate.shadowControl.blurredChecksum = "sha256:" + "1".repeat(64); }, "must equal shadow frame checksum"],
    ["control equals blurred", report => {
      const shadowFrame = sceneById(report, "shadow").frame;
      report.correctnessGate.shadowControl.controlFrame.checksum = shadowFrame.checksum;
    }, "must differ"],
    ["control blank", report => {
      report.correctnessGate.shadowControl.controlFrame.nonclearPixels = 0;
      report.correctnessGate.shadowControl.controlFrame.nonclearFraction = 0;
    }, "frame is blank"],
    ["control coverage", report => {
      report.correctnessGate.shadowControl.controlFrame.nonclearPixels = 1000;
      report.correctnessGate.shadowControl.controlFrame.nonclearFraction = 1000 / (512 * 512);
    }, "outside scene bounds"],
    ["deterministicRepeat", report => { report.correctnessGate.shadowControl.deterministicRepeat = false; }, "deterministicRepeat"],
    ["deterministicChecksumMatch", report => { report.correctnessGate.shadowControl.deterministicChecksumMatch = false; }, "deterministicChecksumMatch"],
    ["boundsValid", report => { report.correctnessGate.shadowControl.boundsValid = false; }, "boundsValid"],
    ["alphaAll255", report => { report.correctnessGate.shadowControl.alphaAll255 = false; }, "alphaAll255"],
    ["cpuPath", report => { report.correctnessGate.shadowControl.cpuPath = false; }, "cpuPath"],
    ["scaleOne", report => { report.correctnessGate.shadowControl.scaleOne = false; }, "scaleOne"],
    ["clearMatches", report => { report.correctnessGate.shadowControl.clearMatches = false; }, "clearMatches"],
    ["nonblank", report => { report.correctnessGate.shadowControl.nonblank = false; }, "nonblank"],
    ["changed below min", report => {
      report.correctnessGate.shadowControl.changedPixels = 999;
      report.correctnessGate.shadowControl.changedPixelsInsideBand = 900;
      report.correctnessGate.shadowControl.changedPixelsOutsideBand = 99;
    }, "changedPixels"],
    ["inside below min", report => { report.correctnessGate.shadowControl.changedPixelsInsideBand = 0; }, "changedPixelsInsideBand"],
    ["outside negative", report => { report.correctnessGate.shadowControl.changedPixelsOutsideBand = -1; }, "changedPixelsOutsideBand"],
    ["counts not sum", report => { report.correctnessGate.shadowControl.changedPixels = 18001; }, "changedPixels must equal inside + outside"],
    ["material false", report => { report.correctnessGate.shadowControl.materialBlurChanged = false; }, "materialBlurChanged"],
    ["band min", report => { report.correctnessGate.shadowControl.bandYMin = 251; }, "bandYMin"],
    ["band max", report => { report.correctnessGate.shadowControl.bandYMax = 345; }, "bandYMax"],
    ["extra key", report => { report.correctnessGate.shadowControl.extra = true; }, "keys must be exactly"],
  ];
  for (const [name, mutate, token] of mutations) {
    test(`shadow control ${name}`, () => {
      const report = copyFixture();
      mutate(report);
      assertInvalid(report, {}, token);
    });
  }
});

test("validator rejects summary mutations", () => {
  const measured = copyFixture();
  measured.summary.measured = 7;
  assertInvalid(measured, {}, "summary.measured");

  const unavailable = copyFixture();
  unavailable.summary.unavailable = 0;
  assertInvalid(unavailable, {}, "summary.unavailable");

  const ids = copyFixture();
  ids.summary.unavailableSceneIds = ["layer", "rect"];
  assertInvalid(ids, {}, "unavailableSceneIds");

  const extra = copyFixture();
  extra.summary.extra = true;
  assertInvalid(extra, {}, "keys must be exactly");
});

test("validator rejects scene and frame mutations", () => {
  const fewer = copyFixture();
  fewer.scenes = fewer.scenes.slice(0, 7);
  assertInvalid(fewer, {}, "scenes: must contain 9 entries");

  const sceneExtra = copyFixture();
  sceneById(sceneExtra, "rect").extra = true;
  assertInvalid(sceneExtra, {}, "keys must be exactly");

  const layerMeasurement = copyFixture();
  sceneById(layerMeasurement, "layer").frame = sceneById(layerMeasurement, "rect").frame;
  assertInvalid(layerMeasurement, {}, "keys must be exactly");

  const layerStatus = copyFixture();
  sceneById(layerStatus, "layer").status = "measured";
  assertInvalid(layerStatus, {}, "scenes[8].status");

  const layerDescription = copyFixture();
  sceneById(layerDescription, "layer").description = "other";
  assertInvalid(layerDescription, {}, "scenes[8].description");

  const layerSkip = copyFixture();
  sceneById(layerSkip, "layer").skipReason = "Not supported.";
  assertInvalid(layerSkip, {}, "no public full-surface layer/compositing API");

  const sceneStatus = copyFixture();
  sceneById(sceneStatus, "rect").status = "unavailable";
  assertInvalid(sceneStatus, {}, "scenes[0].status");

  const description = copyFixture();
  sceneById(description, "rect").description = "other";
  assertInvalid(description, {}, "scenes[0].description");

  const size = copyFixture();
  sceneById(size, "rect").size.width = 511;
  assertInvalid(size, {}, "scenes[0].size.width");

  const sampleCount = copyFixture();
  sceneById(sampleCount, "rect").sampleCount = 5;
  assertInvalid(sampleCount, {}, "scenes[0].sampleCount");

  const iterations = copyFixture();
  sceneById(iterations, "rect").iterations = 2;
  assertInvalid(iterations, {}, "scenes[0].iterations");

  const warmup = copyFixture();
  sceneById(warmup, "rect").warmup = 1;
  assertInvalid(warmup, {}, "scenes[0].warmup");

  const reorder = copyFixture();
  [reorder.scenes[0], reorder.scenes[1]] = [reorder.scenes[1], reorder.scenes[0]];
  assertInvalid(reorder, {}, "scenes[0].id");

  const frameExtra = copyFixture();
  sceneById(frameExtra, "rect").frame.extra = true;
  assertInvalid(frameExtra, {}, "keys must be exactly");

  const frameWidth = copyFixture();
  sceneById(frameWidth, "rect").frame.width = 511;
  assertInvalid(frameWidth, {}, "frame.width");

  const frameHeight = copyFixture();
  sceneById(frameHeight, "rect").frame.height = 513;
  assertInvalid(frameHeight, {}, "frame.height");

  const frameStride = copyFixture();
  sceneById(frameStride, "rect").frame.stride = 2044;
  assertInvalid(frameStride, {}, "frame.stride");

  const framePix = copyFixture();
  sceneById(framePix, "rect").frame.pixLength = 1048572;
  assertInvalid(framePix, {}, "frame.pixLength");

  const frameAlpha = copyFixture();
  sceneById(frameAlpha, "shadow").frame.alpha255 = 262143;
  assertInvalid(frameAlpha, {}, "frame.alpha255");

  const frameChecksum = copyFixture();
  sceneById(frameChecksum, "rect").frame.checksum = "sha256:short";
  assertInvalid(frameChecksum, {}, "frame.checksum");

  const frameBlank = copyFixture();
  sceneById(frameBlank, "rect").frame.nonclearPixels = 0;
  sceneById(frameBlank, "rect").frame.nonclearFraction = 0;
  assertInvalid(frameBlank, {}, "frame is blank");

  const fraction = copyFixture();
  sceneById(fraction, "rect").frame.nonclearFraction = 0.5;
  assertInvalid(fraction, {}, "nonclearFraction");

  const coverage = copyFixture();
  sceneById(coverage, "rect").frame.nonclearPixels = 100;
  sceneById(coverage, "rect").frame.nonclearFraction = 100 / (512 * 512);
  assertInvalid(coverage, {}, "outside scene bounds");

  const tooMany = copyFixture();
  sceneById(tooMany, "rect").frame.nonclearPixels = 300000;
  sceneById(tooMany, "rect").frame.nonclearFraction = 300000 / (512 * 512);
  assertInvalid(tooMany, {}, "nonclearPixels");

  const clearRgba = copyFixture();
  sceneById(clearRgba, "rect").frame.clearRGBA.r = 0;
  assertInvalid(clearRgba, {}, "clearRGBA.r");

  const coverageBounds = copyFixture();
  sceneById(coverageBounds, "rect").frame.coverageBounds.min = 0.69;
  assertInvalid(coverageBounds, {}, "coverageBounds.min");

  const coverageBoundsExtra = copyFixture();
  sceneById(coverageBoundsExtra, "rect").frame.coverageBounds.extra = 1;
  assertInvalid(coverageBoundsExtra, {}, "keys must be exactly");
});

test("validator rejects scene gate mutations", () => {
  const gateCases = [
    ["gate extra key", report => { sceneById(report, "rect").gate.extra = true; }, "keys must be exactly"],
    ["gate passed", report => { sceneById(report, "rect").gate.passed = false; }, "gate.passed"],
    ["deterministicRepeat", report => { sceneById(report, "rect").gate.deterministicRepeat = false; }, "deterministicRepeat"],
    ["deterministicChecksumMatch", report => { sceneById(report, "rect").gate.deterministicChecksumMatch = false; }, "deterministicChecksumMatch"],
    ["repeat checksum mismatch", report => {
      sceneById(report, "rect").gate.repeatFrameChecksums[1] = "sha256:" + "f".repeat(64);
    }, "must equal frame.checksum"],
    ["repeat checksum length", report => {
      sceneById(report, "rect").gate.repeatFrameChecksums = [sceneById(report, "rect").frame.checksum];
    }, "exactly 2 checksums"],
    ["timed match", report => { sceneById(report, "rect").gate.timedFramesMatchGate = false; }, "timedFramesMatchGate"],
    ["timed checked", report => { sceneById(report, "rect").gate.timedFramesChecked = 20; }, "timedFramesChecked"],
    ["cpuPath", report => { sceneById(report, "rect").gate.cpuPath = false; }, "gate.cpuPath"],
    ["scaleOne", report => { sceneById(report, "rect").gate.scaleOne = false; }, "gate.scaleOne"],
    ["painter count", report => { sceneById(report, "rect").gate.painterCount = 2; }, "painterCount"],
    ["root bounds", report => { sceneById(report, "rect").gate.rootDrawBounds.width = 511; }, "rootDrawBounds.width"],
    ["root bounds extra", report => { sceneById(report, "rect").gate.rootDrawBounds.extra = 1; }, "keys must be exactly"],
    ["alphaAll255", report => { sceneById(report, "rect").gate.alphaAll255 = false; }, "alphaAll255"],
    ["nonblank", report => { sceneById(report, "rect").gate.nonblank = false; }, "nonblank"],
    ["clearMatches", report => { sceneById(report, "rect").gate.clearMatches = false; }, "clearMatches"],
    ["coverageWithinBounds", report => { sceneById(report, "rect").gate.coverageWithinBounds = false; }, "coverageWithinBounds"],
    ["specific extra", report => { sceneById(report, "rect").gate.sceneSpecific.extra = true; }, "keys must be exactly"],
    ["specific kind", report => { sceneById(report, "rect").gate.sceneSpecific.kind = "other"; }, "sceneSpecific.kind"],
    ["specific passed", report => { sceneById(report, "rect").gate.sceneSpecific.passed = false; }, "sceneSpecific.passed"],
    ["shadow child missing", report => { delete sceneById(report, "shadow").gate.childDrawBounds; }, "keys must be exactly"],
    ["shadow child width", report => { sceneById(report, "shadow").gate.childDrawBounds.width = 511; }, "childDrawBounds.width"],
    ["shadow child negative", report => { sceneById(report, "shadow").gate.childDrawBounds.y = -1; }, "childDrawBounds.y"],
    ["shadow count mismatch", report => {
      sceneById(report, "shadow").gate.sceneSpecific.changedPixels = 18001;
    }, "shadow scene counts must match"],
    ["text line count", report => {
      sceneById(report, "text").gate.sceneSpecific.lineInkPixels.pop();
    }, "8 line counts"],
    ["text low ink", report => {
      sceneById(report, "text").gate.sceneSpecific.lineInkPixels[0] = 99;
    }, "lineInkPixels[0]"],
    ["text minimum", report => {
      sceneById(report, "text").gate.sceneSpecific.minimumPerLine = 101;
    }, "minimumPerLine"],
    ["image outside", report => {
      sceneById(report, "image").gate.sceneSpecific.outsideNonclear = 1;
    }, "outsideNonclear"],
    ["image low ink", report => {
      sceneById(report, "image").gate.sceneSpecific.destinationNonclearPixels[0] = 9999;
    }, "destinationNonclearPixels[0]"],
    ["image count", report => {
      sceneById(report, "image").gate.sceneSpecific.destinationNonclearPixels.pop();
    }, "8 destination counts"],
    ["clip outside", report => {
      sceneById(report, "clip").gate.sceneSpecific.outsideNonclear = 1;
    }, "outsideNonclear"],
    ["clip low ink", report => {
      sceneById(report, "clip").gate.sceneSpecific.bandInkPixels[0] = 9999;
    }, "bandInkPixels[0]"],
    ["clip count", report => {
      sceneById(report, "clip").gate.sceneSpecific.bandInkPixels.pop();
    }, "4 clip band counts"],
  ];
  for (const [name, mutate, token] of gateCases) {
    test(name, () => {
      const report = copyFixture();
      mutate(report);
      assertInvalid(report, {}, token);
    });
  }
});

test("validator rejects statistics mutations", () => {
  const mutations = [
    ["sampleCount mismatch", report => { sceneById(report, "rect").statistics.sampleCount = 20; }, "sampleCount"],
    ["samples length", report => { sceneById(report, "rect").statistics.samplesMs.pop(); }, "length 20 must equal sampleCount 21"],
    ["extra key", report => { sceneById(report, "rect").statistics.extra = true; }, "keys must be exactly"],
    ["nan sample", report => { sceneById(report, "rect").statistics.samplesMs[0] = NaN; }, "finite number"],
    ["inf sample", report => { sceneById(report, "rect").statistics.samplesMs[0] = Infinity; }, "finite number"],
    ["zero sample", report => { sceneById(report, "rect").statistics.samplesMs[0] = 0; }, "samplesMs[0]"],
    ["negative sample", report => { sceneById(report, "rect").statistics.samplesMs[0] = -1; }, "samplesMs[0]"],
    ["median stale", report => { sceneById(report, "rect").statistics.medianMs += 0.2; }, "statistics.medianMs"],
    ["p95 stale", report => { sceneById(report, "rect").statistics.p95Ms += 0.2; }, "statistics.p95Ms"],
    ["min stale", report => { sceneById(report, "rect").statistics.minMs -= 0.1; }, "statistics.minMs"],
    ["max stale", report => { sceneById(report, "rect").statistics.maxMs += 0.1; }, "statistics.maxMs"],
    ["mean stale", report => { sceneById(report, "rect").statistics.meanMs += 0.1; }, "statistics.meanMs"],
    ["elapsed stale", report => { sceneById(report, "rect").statistics.elapsedMs += 0.1; }, "statistics.elapsedMs"],
    ["rate stale", report => { sceneById(report, "rect").statistics.iterationsPerSecond += 1; }, "statistics.iterationsPerSecond"],
    ["nan median", report => { sceneById(report, "rect").statistics.medianMs = NaN; }, "must be a finite number"],
    ["zero rate", report => { sceneById(report, "rect").statistics.iterationsPerSecond = 0; }, "iterationsPerSecond"],
  ];
  for (const [name, mutate, token] of mutations) {
    test(name, () => {
      const report = copyFixture();
      mutate(report);
      assertInvalid(report, {}, token);
    });
  }
});

test("validator rejects malformed non-array scenes without throwing", () => {
  const report = copyFixture();
  report.scenes = {};
  const result = validateReport(report, { expectedProfile: "full" });
  assert.ok(result.errors.length > 0);
});

test("validator rejects Markdown mutations", () => {
  const report = copyFixture();
  const markdown = fixtureMarkdown(report);

  const missingHeader = markdown.replace("# MyGo headless CPU benchmark", "# Other");
  assertInvalid(report, { markdown: missingHeader }, "missing required text");

  const missingTableHeader = markdown.replace(
    "| scene | status | median ms | p95 ms | samples | checksum | nonclear coverage | correctness |",
    "| scene | status |",
  );
  assertInvalid(report, { markdown: missingTableHeader }, "missing required text");

  const nan = `${markdown}\nNaN\n`;
  assertInvalid(report, { markdown: nan }, "NaN or Infinity");

  const infinity = `${markdown}\nInfinity\n`;
  assertInvalid(report, { markdown: infinity }, "NaN or Infinity");

  const staleMedian = replaceMarkdownRowCell(markdown, "rect", 3, "9.999999");
  assertInvalid(report, { markdown: staleMedian }, "median row disagrees");

  const staleP95 = replaceMarkdownRowCell(markdown, "rect", 4, "9.999999");
  assertInvalid(report, { markdown: staleP95 }, "p95 row disagrees");

  const staleSamples = replaceMarkdownRowCell(markdown, "rect", 5, "20");
  assertInvalid(report, { markdown: staleSamples }, "identity/checksum fields are stale");

  const staleChecksum = replaceMarkdownRowCell(
    markdown,
    "rect",
    6,
    "`sha256:" + "0".repeat(64) + "`",
  );
  assertInvalid(report, { markdown: staleChecksum }, "identity/checksum fields are stale");

  const staleCoverage = replaceMarkdownRowCell(markdown, "rect", 7, "0.0000");
  assertInvalid(report, { markdown: staleCoverage }, "coverage row disagrees");

  const wrongDecimals = replaceMarkdownRowCell(markdown, "rect", 3, "1.2345");
  assertInvalid(report, { markdown: wrongDecimals }, "must use 6 decimals");

  const wrongCoverageDecimals = replaceMarkdownRowCell(markdown, "rect", 7, "0.780");
  assertInvalid(report, { markdown: wrongCoverageDecimals }, "must use 4 decimals");

  const wrongCorrectness = replaceMarkdownRowCell(markdown, "rect", 8, "failed");
  assertInvalid(report, { markdown: wrongCorrectness }, "identity/checksum fields are stale");

  const missingRect = removeMarkdownRow(markdown, "rect");
  assertInvalid(report, { markdown: missingRect }, "exactly one measured row for rect");

  const duplicateRect = `${markdown}| rect | measured | 1.100000 | 1.210000 | 21 | \`${sceneById(report, "rect").frame.checksum}\` | 0.7656 | passed |\n`;
  assertInvalid(report, { markdown: duplicateRect }, "exactly one measured row for rect");

  const missingLayer = removeMarkdownRow(markdown, "layer");
  assertInvalid(report, { markdown: missingLayer }, "escaped unavailable row for layer");

  const wrongLayerRow = markdown.replace(
    /^\| layer \| unavailable \|.*$/m,
    "| layer | unavailable | — | — | — | — | — | skipped: other |",
  );
  assertInvalid(report, { markdown: wrongLayerRow }, "escaped unavailable row for layer");

  const unescapedLayer = markdown.replaceAll("\\|", "|");
  assertInvalid(report, { markdown: unescapedLayer }, "escaped unavailable row for layer");

  const badColumnCount = markdown.replace(
    /^\| rect \| measured \|.*$/m,
    "| rect | measured | 1.100000 | 1.210000 | 21 | checksum | 0.7656 | passed | extra |",
  );
  assertInvalid(report, { markdown: badColumnCount }, "8 unescaped table columns");
});

test("validator CLI accepts a valid fixture and rejects an invalid report", () => {
  const directory = mkdtempSync(join(tmpdir(), "mygo-validator-"));
  try {
    const report = copyFixture();
    const jsonPath = join(directory, "report.json");
    const mdPath = join(directory, "report.md");
    writeFileSync(jsonPath, `${JSON.stringify(report, null, 2)}\n`);
    writeFileSync(mdPath, fixtureMarkdown(report));
    assert.equal(main([jsonPath, mdPath]), 0);

    const invalid = copyFixture();
    invalid.workloadBoundary.pooled = true;
    const invalidPath = join(directory, "invalid.json");
    writeFileSync(invalidPath, `${JSON.stringify(invalid, null, 2)}\n`);
    assert.equal(main([invalidPath]), 1);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("valid paired fixture passes JSON and Markdown validation", () => {
  const report = makeFixtureReport({ profile: "paired", runLabel: "paired" });
  const result = validateReport(report, {
    expectedProfile: "paired",
    markdown: fixtureMarkdown(report),
  });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(result.summary, { measured: 8, unavailable: 1, samples: 7 });
  assert.equal(report.kind, "moui-sun-mygo-paired-cpu-bench");
  assert.equal(report.protocol.id, "mygo-paired-raster-512-v1");
  assert.deepEqual(report.protocol.sceneIDs, [
    "rect", "rounded", "gradient", "shadow", "text", "image", "clip", "transform", "layer",
  ]);
  assert.equal(report.workloadBoundary.paired, true);
  assert.equal(report.workloadBoundary.class, "paired-raster-prebuilt-display-list");
});

test("validator rejects paired profile mutations", () => {
  const base = () => makeFixtureReport({ profile: "paired", runLabel: "paired" });
  const withMarkdown = report => ({ expectedProfile: "paired", markdown: fixtureMarkdown(report) });

  const wrongKind = base();
  wrongKind.kind = "moui-sun-mygo-cpu-bench";
  assertInvalid(wrongKind, withMarkdown(wrongKind), "kind");

  const wrongWarmup = base();
  wrongWarmup.protocol.warmup = 2;
  assertInvalid(wrongWarmup, withMarkdown(wrongWarmup), "warmup 1, samples 7");

  const wrongSamples = base();
  wrongSamples.protocol.samples = 21;
  assertInvalid(wrongSamples, withMarkdown(wrongSamples), "warmup 1, samples 7");

  const missingLayer = base();
  missingLayer.protocol.sceneIDs.pop();
  assertInvalid(missingLayer, withMarkdown(missingLayer), "protocol.sceneIDs");

  const unpairedBoundary = base();
  unpairedBoundary.workloadBoundary.paired = false;
  assertInvalid(unpairedBoundary, withMarkdown(unpairedBoundary), "workloadBoundary.paired");

  const fullBoundary = base();
  fullBoundary.workloadBoundary.class = "full-headless-render-pipeline";
  assertInvalid(fullBoundary, withMarkdown(fullBoundary), "workloadBoundary.class");

  const noPairedFlag = base();
  noPairedFlag.command = noPairedFlag.command.filter(flag => flag !== "--paired");
  assertInvalid(noPairedFlag, withMarkdown(noPairedFlag), "-paired flag");

  const pooled = base();
  pooled.workloadBoundary.pooled = true;
  assertInvalid(pooled, withMarkdown(pooled), "workloadBoundary.pooled");

  const ratios = base();
  ratios.workloadBoundary.ratiosComputed = true;
  assertInvalid(ratios, withMarkdown(ratios), "workloadBoundary.ratiosComputed");

  const superiority = base();
  superiority.workloadBoundary.superiorityClaimed = true;
  assertInvalid(superiority, withMarkdown(superiority), "workloadBoundary.superiorityClaimed");
});

test("validator rejects full report validated as paired and vice versa", () => {
  const full = copyFixture();
  assertInvalid(full, { expectedProfile: "paired", markdown: fixtureMarkdown(full) }, "profile: expected paired");
  const paired = makeFixtureReport({ profile: "paired", runLabel: "paired" });
  assertInvalid(paired, { expectedProfile: "full", markdown: fixtureMarkdown(paired) }, "profile: expected full");
});

test("validator rejects paired Markdown without paired labelling", () => {
  const report = makeFixtureReport({ profile: "paired", runLabel: "paired" });
  const markdown = fixtureMarkdown(report).replace(
    "# MyGo paired CPU raster benchmark",
    "# MyGo headless CPU benchmark",
  );
  const result = validateReport(report, { expectedProfile: "paired", markdown });
  assert.ok(
    result.errors.some(error => error.includes("paired CPU raster benchmark")),
    `expected paired heading error; got: ${result.errors.join("; ")}`,
  );
});
