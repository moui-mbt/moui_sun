import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  EvidenceValidationError,
  validateEvidence,
} from "./validate-evidence.mjs";

const directory = dirname(fileURLToPath(import.meta.url));
const evidencePath = join(directory, "evidence.json");
const validatorPath = join(directory, "validate-evidence.mjs");
const checkedInEvidence = JSON.parse(readFileSync(evidencePath, "utf8"));

function mutableEvidence() {
  return structuredClone(checkedInEvidence);
}

function expectInvalid(evidence, messagePattern) {
  assert.throws(
    () => validateEvidence(evidence),
    {
      name: EvidenceValidationError.name,
      message: messagePattern,
    },
  );
}

test("checked-in Rune evidence validates as unmeasured with a proven single-frame snapshot", () => {
  const summary = validateEvidence(checkedInEvidence);
  assert.equal(summary.status, "unmeasured");
  assert.equal(summary.scenes, 9);
  assert.equal(summary.buildProbes, 13);
  assert.equal(summary.runtime, "snapshot-proven-scene-measurement-unmeasured");
  assert.equal(
    summary.snapshotSha256,
    "ee6f8413b56ff586bec73aebbfbce80b59fafae45e32f89798f31967f5fcde2e",
  );
  assert.equal(checkedInEvidence.runtimePerformanceClaim, false);
  assert.equal(checkedInEvidence.superiorityClaim, false);
  assert.equal(checkedInEvidence.measurement.singleFrameSnapshotProven, true);
  assert.equal(checkedInEvidence.measurement.sceneTimingsRecorded, false);
  for (const scene of checkedInEvidence.sceneMapping) {
    assert.equal(scene.status, "unmeasured");
    assert.equal(scene.executed, false);
  }
});

test("rejects measured status or a runtime performance claim", () => {
  const measured = mutableEvidence();
  measured.status = "measured";
  expectInvalid(measured, /status must be "unmeasured"/);

  const claimed = mutableEvidence();
  claimed.runtimePerformanceClaim = true;
  expectInvalid(claimed, /runtimePerformanceClaim must be false/);
});

test("rejects fabricated timing, ratio, and superiority payloads", () => {
  const timed = mutableEvidence();
  timed.sceneMapping[0].medianMs = 1.25;
  expectInvalid(timed, /forbidden measured-performance key/);

  const paired = mutableEvidence();
  paired.measurement.ratios = { rect: 1.1 };
  expectInvalid(paired, /forbidden measured-performance key/);

  const superior = mutableEvidence();
  superior.superiorityClaim = true;
  expectInvalid(superior, /superiorityClaim must be false/);
});

test("rejects pinned-commit or live-head identity drift", () => {
  const repinned = mutableEvidence();
  repinned.identity.pinnedCommit =
    "d8b8de716c54cd6658c6ed6e928cbd67fc686678";
  expectInvalid(repinned, /identity\.pinnedCommit/);

  const hiddenDrift = mutableEvidence();
  hiddenDrift.identity.liveHeadDrift.liveHead =
    "285d8f17119505255758223823419e1d17cfd238";
  expectInvalid(hiddenDrift, /identity\.liveHeadDrift\.liveHead/);

  const released = mutableEvidence();
  released.identity.releaseState.githubReleases = 1;
  expectInvalid(released, /githubReleases/);
});

test("rejects an unblocked devtools build or omitted failure evidence", () => {
  const succeeded = mutableEvidence();
  const devtoolsProbe = succeeded.buildProbes.find(
    probe => probe.id === "rune-devtools-minimal-check",
  );
  devtoolsProbe.status = "succeeded";
  devtoolsProbe.exitCode = 0;
  delete devtoolsProbe.failure;
  expectInvalid(succeeded, /rune-devtools-minimal-check/);

  const erasedTimeout = mutableEvidence();
  const timeoutProbe = erasedTimeout.buildProbes.find(
    probe => probe.id === "rune-cpu-boot-lib-test-timeout",
  );
  timeoutProbe.failure = "cargo timed out";
  expectInvalid(erasedTimeout, /psychoscript timeout/);

  const lockMutated = mutableEvidence();
  lockMutated.cargoLock.sha256After = "0".repeat(64);
  expectInvalid(lockMutated, /sha256After/);
});

test("rejects fabricated or overstated snapshot and selection observations", () => {
  const wrongDigest = mutableEvidence();
  wrongDigest.runtimeValidation.snapshotProof.pngSha256 = "0".repeat(64);
  expectInvalid(wrongDigest, /snapshotProof\.pngSha256/);

  const wrongDimensions = mutableEvidence();
  wrongDimensions.runtimeValidation.snapshotProof.dimensions = [320, 200];
  expectInvalid(wrongDimensions, /snapshotProof\.dimensions/);

  const wrongBinary = mutableEvidence();
  wrongBinary.runtimeValidation.snapshotProof.executableSha256 = "0".repeat(64);
  expectInvalid(wrongBinary, /snapshotProof\.executableSha256/);

  const directRendererClaim = mutableEvidence();
  directRendererClaim.runtimeValidation.selectionCases[0].observedRendererKind =
    "RendererKind::Cpu";
  expectInvalid(directRendererClaim, /observedRendererKind must stay inferred/);

  const directObservationClaim = mutableEvidence();
  directObservationClaim.runtimeValidation.rendererKindDirectlyObserved = true;
  expectInvalid(
    directObservationClaim,
    /rendererKindDirectlyObserved must be false/,
  );

  const fakeFallback = mutableEvidence();
  const autoCase = fakeFallback.runtimeValidation.selectionCases.find(
    (selectionCase) => selectionCase.id === "automatic-fallback",
  );
  autoCase.noAdapterFallbackNote = "fallback was exercised";
  expectInvalid(fakeFallback, /noAdapterFallbackNote/);

  const fakeGpuInit = mutableEvidence();
  fakeGpuInit.runtimeValidation.selectionCases[0].gpuInitMs = 447.4;
  expectInvalid(fakeGpuInit, /forced-only\.gpuInitMs/);
});

test("rejects scene timing claims while the snapshot proof stays unmeasured", () => {
  const timed = mutableEvidence();
  timed.sceneMapping[0].medianMs = 1.25;
  expectInvalid(timed, /forbidden measured-performance key/);

  const timedScene = mutableEvidence();
  timedScene.measurement.sceneTimingsRecorded = true;
  expectInvalid(timedScene, /sceneTimingsRecorded must be false/);
});

test("rejects falsely proven scene adapters or missing fixed scenes", () => {
  const proven = mutableEvidence();
  proven.sceneMapping[0].adapterProven = true;
  expectInvalid(proven, /sceneMapping\.rect\.adapterProven/);

  const executed = mutableEvidence();
  executed.sceneMapping[1].executed = true;
  expectInvalid(executed, /sceneMapping\.rounded\.executed/);

  const missing = mutableEvidence();
  missing.sceneMapping.pop();
  expectInvalid(missing, /sceneMapping must contain exactly 9 scenes/);
});

test("rejects scope mutations and sibling-guard boundary breaks", () => {
  const mutated = mutableEvidence();
  mutated.scopeBoundaries.mutations.competitiveMatrix = true;
  expectInvalid(mutated, /competitiveMatrix must be false/);

  const extraFile = mutableEvidence();
  extraFile.scopeBoundaries.addedFiles.push("docs/cpu_benchmark.md");
  expectInvalid(extraFile, /exactly the four evidence files/);

  const siblingPassed = mutableEvidence();
  siblingPassed.siblingBaselineGuard.cases[0].result = "passed";
  expectInvalid(siblingPassed, /default-sibling\.result/);

  const siblingMutated = mutableEvidence();
  siblingMutated.siblingBaselineGuard.mutatesSibling = true;
  expectInvalid(siblingMutated, /mutatesSibling must be false/);
});

test("validator rejects a removed recovery build probe", () => {
  const missing = mutableEvidence();
  missing.buildProbes = missing.buildProbes.filter(
    (probe) => probe.id !== "hello-release-tooling",
  );
  expectInvalid(missing, /thirteen recorded probes/);
});

test("validator CLI accepts checked-in evidence and fails closed on fabricated data", () => {
  const validRun = spawnSync(
    process.execPath,
    [validatorPath, evidencePath],
    { encoding: "utf8" },
  );
  assert.equal(validRun.status, 0, validRun.stderr);
  assert.match(validRun.stdout, /rune evidence ok: status=unmeasured/);

  const directoryForInvalid = mkdtempSync(join(tmpdir(), "rune-evidence-"));
  try {
    const invalidEvidence = mutableEvidence();
    invalidEvidence.sceneMapping[0].medianMs = 2;
    const invalidPath = join(directoryForInvalid, "evidence.json");
    writeFileSync(invalidPath, JSON.stringify(invalidEvidence), "utf8");
    const invalidRun = spawnSync(
      process.execPath,
      [validatorPath, invalidPath],
      { encoding: "utf8" },
    );
    assert.equal(invalidRun.status, 1);
    assert.match(invalidRun.stderr, /rune evidence invalid:/);
  } finally {
    rmSync(directoryForInvalid, { recursive: true, force: true });
  }
});
