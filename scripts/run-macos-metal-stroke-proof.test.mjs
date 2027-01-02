#!/usr/bin/env node
import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  gpuSmokeClaimKeys,
  gpuSmokeScopeClaims,
} from "./lib/gpu-smoke-features.mjs";
import {
  command,
  commandText,
  parseStrokeFeatureLines,
  passBoundary,
  reportPath,
  runProof,
  skipBoundary,
  skipReasonText,
  strokeFeatureIds,
  validateFeatureEntries,
  validateFeatureEntry,
  validateFeatureSet,
  validateFreshRuns,
  validateReport,
} from "./run-macos-metal-stroke-proof.mjs";

// Synthetic observed values exercise validator equality and schema rules only.
// They are deliberately arbitrary and are not Metal or cross-driver checksums.
const syntheticChecksums = Object.freeze([
  "1001",
  "1002",
  "1003",
  "1004",
  "1005",
]);

function clone(value) {
  return structuredClone(value);
}

function makeFeatures(checksums = syntheticChecksums) {
  return strokeFeatureIds.map((id, index) => ({
    id,
    status: "passed",
    nonClearPixelCount: 11 + index,
    fnv1a64: checksums[index],
    repeatFnv1a64: checksums[index],
    repeatStable: true,
    pixelsIdentical: true,
    probeCount: 4,
  }));
}

function featureLine(feature) {
  return (
    `MoUI Metal stroke: id=${feature.id} status=${feature.status} ` +
    `non_clear=${feature.nonClearPixelCount} fnv1a64_a=${feature.fnv1a64} ` +
    `fnv1a64_b=${feature.repeatFnv1a64} ` +
    `repeat_identical=${feature.pixelsIdentical ? "true" : "false"} ` +
    `probe_count=${feature.probeCount}`
  );
}

function makePassedRun(runNumber, features = makeFeatures()) {
  const ownFeatures = clone(features);
  return {
    run: runNumber,
    exitCode: 0,
    signal: null,
    timedOut: false,
    status: "passed",
    skipReason: null,
    failureReason: null,
    featureLines: ownFeatures.map(featureLine),
    features: ownFeatures,
    checksums: ownFeatures.map(feature => ({
      id: feature.id,
      fnv1a64: feature.fnv1a64,
      repeatFnv1a64: feature.repeatFnv1a64,
    })),
    logPath: `artifacts/macos-metal-strokes/run${runNumber}.log`,
  };
}

function makePassedReport(features = makeFeatures()) {
  const runs = [
    makePassedRun(1, features),
    makePassedRun(2, features),
  ];
  return {
    schemaVersion: 1,
    kind: "moui-sun-macos-metal-stroke-proof",
    evidenceBoundary: passBoundary,
    status: "passed",
    command: commandText,
    exitCode: 0,
    signal: null,
    timedOut: false,
    runs,
    skipReason: null,
    failureReason: null,
    proof: {
      featureCount: 5,
      probeCount: 4,
      repeatBytesIdentical: true,
      repeatChecksumsEqual: true,
      freshRunsIdentical: true,
    },
    features: clone(runs[0].features),
    checksums: clone(runs[0].checksums),
    logPaths: runs.map(run => run.logPath),
    claims: clone(gpuSmokeScopeClaims),
  };
}

function makeSkippedRun(runNumber) {
  return {
    run: runNumber,
    exitCode: 0,
    signal: null,
    timedOut: false,
    status: "skipped",
    skipReason: skipReasonText,
    failureReason: null,
    featureLines: null,
    features: null,
    checksums: null,
    logPath: `artifacts/macos-metal-strokes/run${runNumber}.log`,
  };
}

function makeSkippedReport() {
  const runs = [makeSkippedRun(1), makeSkippedRun(2)];
  return {
    schemaVersion: 1,
    kind: "moui-sun-macos-metal-stroke-proof",
    evidenceBoundary: skipBoundary,
    status: "skipped",
    command: commandText,
    exitCode: 0,
    signal: null,
    timedOut: false,
    runs,
    skipReason: skipReasonText,
    failureReason: null,
    proof: null,
    features: null,
    checksums: null,
    logPaths: runs.map(run => run.logPath),
    claims: clone(gpuSmokeScopeClaims),
  };
}

function makeFailedRun(runNumber, reason = "Metal stroke smoke exited with 1") {
  return {
    run: runNumber,
    exitCode: 1,
    signal: null,
    timedOut: false,
    status: "failed",
    skipReason: null,
    failureReason: reason,
    featureLines: null,
    features: null,
    checksums: null,
    logPath: `artifacts/macos-metal-strokes/run${runNumber}.log`,
  };
}

function makeFailedReport() {
  const reason = "fresh-run Metal stroke proof runs disagreed";
  const runs = [makeFailedRun(1), makeFailedRun(2)];
  return {
    schemaVersion: 1,
    kind: "moui-sun-macos-metal-stroke-proof",
    evidenceBoundary: skipBoundary,
    status: "failed",
    command: commandText,
    exitCode: 1,
    signal: null,
    timedOut: false,
    runs,
    skipReason: null,
    failureReason: reason,
    proof: null,
    features: null,
    checksums: null,
    logPaths: runs.map(run => run.logPath),
    claims: clone(gpuSmokeScopeClaims),
  };
}

function syncRunFeature(run, index) {
  const feature = run.features[index];
  run.featureLines[index] = featureLine(feature);
  run.checksums[index] = {
    id: feature.id,
    fnv1a64: feature.fnv1a64,
    repeatFnv1a64: feature.repeatFnv1a64,
  };
}

function validOptions() {
  return { requireLogs: false };
}

function rejection(report) {
  return validateReport(report, validOptions());
}

function rejectWith(report, pattern) {
  const error = rejection(report);
  assert.equal(typeof error, "string", "expected report validation rejection");
  assert.match(error, pattern);
}

function passedOutput(features = makeFeatures()) {
  return `${features.map(featureLine).join("\n")}\nMoUI Metal shared-stroke proof passed\n`;
}

function fakeSpawn(results) {
  let callIndex = 0;
  const spawnImpl = (executable, args, options) => {
    const result = results[Math.min(callIndex, results.length - 1)];
    callIndex += 1;
    spawnImpl.calls.push({ executable, args, options });
    return {
      status: 0,
      signal: null,
      stdout: "",
      stderr: "",
      ...result,
    };
  };
  spawnImpl.calls = [];
  return spawnImpl;
}

function captureStdio() {
  let stdout = "";
  let stderr = "";
  return {
    stdio: {
      stdout: { write(chunk) { stdout += chunk; } },
      stderr: { write(chunk) { stderr += chunk; } },
    },
    output() {
      return { stdout, stderr };
    },
  };
}

function withRunProof(results, callback) {
  const root = mkdtempSync(join(tmpdir(), "moui-metal-stroke-test-"));
  try {
    const spawnImpl = fakeSpawn(results);
    const capture = captureStdio();
    const run = runProof({
      repoRoot: root,
      outDir: join(root, "artifacts/macos-metal-strokes"),
      env: { MOUI_TEST_MARKER: "kept" },
      spawn: spawnImpl,
      stdio: capture.stdio,
    });
    callback({ root, run, spawnImpl, capture });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("parses canonical Metal stroke lines into feature proof entries", () => {
  const features = makeFeatures();
  const output = `${features.map(featureLine).join("\n")}\n`;
  const parsed = parseStrokeFeatureLines(output);
  assert.deepEqual(parsed.errors, []);
  assert.deepEqual(parsed.lines, features.map(featureLine));
  assert.equal(parsed.features.length, 5);
  assert.deepEqual(parsed.features, features);
  assert.equal(validateFeatureSet(parsed.features), null);
});

test("rejects malformed, duplicated, missing, or unexpected stroke feature lines and ids", () => {
  const features = makeFeatures();
  const malformed = clone(features);
  malformed[0].nonClearPixelCount = "not-a-number";
  const malformedParsed = parseStrokeFeatureLines(
    malformed.map(feature => (
      feature.id === "stroke_rect"
        ? "MoUI Metal stroke: id=stroke_rect status=passed non_clear=not-a-number fnv1a64_a=1001 fnv1a64_b=1001 repeat_identical=true probe_count=4"
        : featureLine(feature)
    )).join("\n"),
  );
  assert.equal(malformedParsed.features.length, 4);
  assert.match(malformedParsed.errors.join("; "), /malformed/);
  assert.match(validateFeatureSet(malformedParsed.features), /five features|missing feature/);

  const duplicateLines = [
    featureLine(features[0]),
    featureLine(features[0]),
    ...features.slice(2).map(featureLine),
  ].join("\n");
  const duplicateParsed = parseStrokeFeatureLines(duplicateLines);
  assert.match(duplicateParsed.errors.join("; "), /duplicate/);
  assert.equal(duplicateParsed.features.length, 4);
  assert.match(validateFeatureSet(duplicateParsed.features), /five features|missing feature/);

  const missingParsed = parseStrokeFeatureLines(
    features.slice(0, 4).map(featureLine).join("\n"),
  );
  assert.deepEqual(missingParsed.errors, []);
  assert.match(validateFeatureSet(missingParsed.features), /five features|stroke_rounded_rect_brush_radial/);

  const duplicateEntries = [...clone(features.slice(0, 4)), clone(features[0])];
  assert.match(validateFeatureEntries(duplicateEntries), /duplicate feature id stroke_rect/);

  const unexpected = clone(features);
  unexpected[4].id = "stroke_unexpected";
  assert.match(validateFeatureSet(unexpected), /unexpected feature stroke_unexpected|missing feature/);
});

test("rejects non-positive paint, wrong probe counts, invalid checksums, and unstable repeat flags", () => {
  for (const index of [0, 4]) {
    const zeroPaint = clone(makeFeatures());
    zeroPaint[index].nonClearPixelCount = 0;
    assert.match(
      validateFeatureEntry(zeroPaint[index]),
      /non_clear pixel count must be a positive integer/,
    );

    const wrongProbes = clone(makeFeatures());
    wrongProbes[index].probeCount = 3;
    assert.match(
      validateFeatureEntry(wrongProbes[index]),
      /probe_count must be 4/,
    );

    const mismatch = clone(makeFeatures());
    mismatch[index].repeatFnv1a64 = "9000";
    assert.match(
      validateFeatureEntry(mismatch[index]),
      /checksum mismatch/,
    );

    const unstableBytes = clone(makeFeatures());
    unstableBytes[index].pixelsIdentical = false;
    assert.match(
      validateFeatureEntry(unstableBytes[index]),
      /repeat pixels were not byte-identical/,
    );

    const unstableChecksum = clone(makeFeatures());
    unstableChecksum[index].repeatStable = false;
    assert.match(
      validateFeatureEntry(unstableChecksum[index]),
      /repeat checksum was not stable/,
    );
  }

  const overflow = clone(makeFeatures());
  overflow[0].fnv1a64 = "18446744073709551616";
  overflow[0].repeatFnv1a64 = overflow[0].fnv1a64;
  assert.match(validateFeatureEntry(overflow[0]), /valid UInt64 decimal string/);

  const leadingZero = clone(makeFeatures());
  leadingZero[0].fnv1a64 = "01001";
  leadingZero[0].repeatFnv1a64 = leadingZero[0].fnv1a64;
  assert.match(validateFeatureEntry(leadingZero[0]), /valid UInt64 decimal string/);

  const zeroProbeLine = parseStrokeFeatureLines(
    "MoUI Metal stroke: id=stroke_rect status=passed non_clear=11 fnv1a64_a=1001 fnv1a64_b=1001 repeat_identical=true probe_count=0",
  );
  assert.deepEqual(zeroProbeLine.errors, []);
  assert.match(validateFeatureEntry(zeroProbeLine.features[0]), /probe_count must be 4/);

  const negativeLine = parseStrokeFeatureLines(
    "MoUI Metal stroke: id=stroke_rect status=passed non_clear=-1 fnv1a64_a=1001 fnv1a64_b=1001 repeat_identical=true probe_count=4",
  );
  assert.match(negativeLine.errors.join("; "), /malformed/);
});

test("validates passed, honest skipped, and failed reports with matching fresh runs", () => {
  assert.equal(rejection(makePassedReport()), null);
  assert.equal(rejection(makeSkippedReport()), null);
  assert.equal(rejection(makeFailedReport()), null);

  const observedChecksums = [
    "5000000000000000001",
    "5000000000000000002",
    "5000000000000000003",
    "5000000000000000004",
    "5000000000000000005",
  ];
  assert.equal(
    rejection(makePassedReport(makeFeatures(observedChecksums))),
    null,
    "validator must accept arbitrary equal observed checksums without expected constants",
  );
});

test("fresh-run validation requires identical feature lines, payloads, and checksums", () => {
  const first = makePassedRun(1);
  const second = makePassedRun(2);
  assert.equal(validateFreshRuns(first, second), null);

  const driftedLine = clone(second);
  driftedLine.featureLines[0] = driftedLine.featureLines[0].replace("non_clear=11", "non_clear=12");
  assert.match(validateFreshRuns(first, driftedLine), /feature lines differ at index 0/);

  const reordered = clone(second);
  reordered.features.reverse();
  reordered.checksums.reverse();
  reordered.featureLines.reverse();
  assert.match(validateFreshRuns(first, reordered), /feature lines differ at index 0/);
});

test("passed reports fail closed on non-zero exit, timeout, signal, failure reason, or boundary", () => {
  const nonZero = makePassedReport();
  nonZero.exitCode = 2;
  rejectWith(nonZero, /passed report must have exitCode 0/);

  const timedOut = makePassedReport();
  timedOut.timedOut = true;
  timedOut.runs[0].timedOut = true;
  rejectWith(timedOut, /claimed passed with a non-zero exit, timeout, signal, or failure|passed report must have exitCode 0, timedOut false/);

  const signaled = makePassedReport();
  signaled.signal = "SIGTERM";
  signaled.runs[0].signal = "SIGTERM";
  rejectWith(signaled, /claimed passed with a non-zero exit, timeout, signal, or failure|passed report must have exitCode 0, timedOut false, and signal null/);

  const claimedFailure = makePassedReport();
  claimedFailure.failureReason = "draw failed";
  rejectWith(claimedFailure, /passed report cannot carry skip or failure reasons/);

  const wrongBoundary = makePassedReport();
  wrongBoundary.evidenceBoundary = skipBoundary;
  rejectWith(wrongBoundary, /passed report must use evidenceBoundary/);

  const failedRun = makePassedReport();
  Object.assign(failedRun.runs[0], {
    exitCode: 1,
    status: "failed",
    failureReason: "draw failed",
    featureLines: null,
    features: null,
    checksums: null,
  });
  rejectWith(failedRun, /run 1|requires both fresh runs to pass/);
});

test("passed reports reject feature, checksum, repeat, probe, paint, and proof contradictions", () => {
  const checksumMismatch = makePassedReport();
  checksumMismatch.runs[0].features[0].repeatFnv1a64 = "9000";
  syncRunFeature(checksumMismatch.runs[0], 0);
  rejectWith(checksumMismatch, /checksum mismatch/);

  const repeatFalse = makePassedReport();
  repeatFalse.runs[0].features[1].pixelsIdentical = false;
  syncRunFeature(repeatFalse.runs[0], 1);
  rejectWith(repeatFalse, /repeat pixels were not byte-identical/);

  const wrongProbes = makePassedReport();
  wrongProbes.runs[0].features[2].probeCount = 3;
  syncRunFeature(wrongProbes.runs[0], 2);
  rejectWith(wrongProbes, /probe_count must be 4/);

  const zeroPaint = makePassedReport();
  zeroPaint.runs[0].features[3].nonClearPixelCount = 0;
  syncRunFeature(zeroPaint.runs[0], 3);
  rejectWith(zeroPaint, /non_clear pixel count must be a positive integer/);

  const overflow = makePassedReport();
  overflow.runs[0].features[4].fnv1a64 = "18446744073709551616";
  overflow.runs[0].features[4].repeatFnv1a64 = "18446744073709551616";
  syncRunFeature(overflow.runs[0], 4);
  rejectWith(overflow, /valid UInt64 decimal string/);

  const freshDrift = makePassedReport();
  freshDrift.runs[1].features[0].fnv1a64 = "9001";
  freshDrift.runs[1].features[0].repeatFnv1a64 = "9001";
  syncRunFeature(freshDrift.runs[1], 0);
  rejectWith(freshDrift, /fresh-run Metal stroke feature lines differ/);

  const topFeatureDrift = makePassedReport();
  topFeatureDrift.features[0].fnv1a64 = "9002";
  topFeatureDrift.features[0].repeatFnv1a64 = "9002";
  topFeatureDrift.checksums[0].fnv1a64 = "9002";
  topFeatureDrift.checksums[0].repeatFnv1a64 = "9002";
  rejectWith(topFeatureDrift, /must match the fresh runs/);

  const proofContradiction = makePassedReport();
  proofContradiction.proof.repeatBytesIdentical = false;
  rejectWith(proofContradiction, /repeatBytesIdentical must be true/);

  const missingProof = makePassedReport();
  delete missingProof.proof;
  rejectWith(missingProof, /Metal stroke report is missing proof/);

  const missingFeature = makePassedReport();
  missingFeature.runs[0].features.pop();
  missingFeature.runs[0].featureLines.pop();
  missingFeature.runs[0].checksums.pop();
  rejectWith(missingFeature, /five features|missing feature/);
});

test("passed reports reject bad run counts, unexpected fields, and false claim scopes", () => {
  const oneRun = makePassedReport();
  oneRun.runs.pop();
  oneRun.logPaths.pop();
  rejectWith(oneRun, /runs must contain exactly two fresh smoke runs/);

  const extraField = makePassedReport();
  extraField.unexpected = "field";
  rejectWith(extraField, /unexpected field/);

  const badVersion = makePassedReport();
  badVersion.schemaVersion = 2;
  rejectWith(badVersion, /schemaVersion must be 1/);

  const badKind = makePassedReport();
  badKind.kind = "other";
  rejectWith(badKind, /kind must be/);

  const badCommand = makePassedReport();
  badCommand.command = "moon test tests/macos_metal_stroke_smoke";
  rejectWith(badCommand, /command must be/);

  const badBoundary = makePassedReport();
  badBoundary.evidenceBoundary = "unbounded";
  rejectWith(badBoundary, /evidenceBoundary must be one of/);

  for (const key of gpuSmokeClaimKeys) {
    const trueClaim = makePassedReport();
    trueClaim.claims[key] = true;
    rejectWith(trueClaim, new RegExp(`claims scope must keep ${key} false`));
  }

  const extraClaim = makePassedReport();
  extraClaim.claims.unexpected = false;
  rejectWith(extraClaim, /claims scope has unexpected field unexpected/);

  const missingClaim = makePassedReport();
  delete missingClaim.claims[gpuSmokeClaimKeys[0]];
  rejectWith(missingClaim, /claims scope is missing/);
});

test("honest skipped reports require the exact SKIP reason, boundary, exit 0, and null proof fields", () => {
  const wrongBoundary = makeSkippedReport();
  wrongBoundary.evidenceBoundary = passBoundary;
  rejectWith(wrongBoundary, /skipped report must use evidenceBoundary/);

  const wrongReason = makeSkippedReport();
  wrongReason.skipReason = "no device";
  rejectWith(wrongReason, /explicit SKIP reason/);

  const nonZero = makeSkippedReport();
  nonZero.exitCode = 1;
  rejectWith(nonZero, /skipped report must have exitCode 0/);

  const claimedFailure = makeSkippedReport();
  claimedFailure.failureReason = "failed";
  rejectWith(claimedFailure, /skipped report must not carry a failure reason/);

  const proofClaim = makeSkippedReport();
  proofClaim.proof = clone(makePassedReport().proof);
  rejectWith(proofClaim, /skipped report must keep proof, feature, and checksum fields null/);

  const featureClaim = makeSkippedReport();
  featureClaim.features = clone(makeFeatures());
  rejectWith(featureClaim, /skipped report must keep proof, feature, and checksum fields null/);

  const checksumClaim = makeSkippedReport();
  checksumClaim.checksums = [];
  rejectWith(checksumClaim, /skipped report must keep proof, feature, and checksum fields null/);

  const failedRun = makeSkippedReport();
  failedRun.runs[1].status = "failed";
  failedRun.runs[1].exitCode = 1;
  failedRun.runs[1].skipReason = null;
  failedRun.runs[1].failureReason = "draw failed";
  rejectWith(failedRun, /skipped report requires both fresh runs to carry the explicit SKIP/);

  const runFeatureClaim = makeSkippedReport();
  runFeatureClaim.runs[0].features = [];
  rejectWith(runFeatureClaim, /skipped report must not carry failure or proof fields/);

  const runWrongReason = makeSkippedReport();
  runWrongReason.runs[0].skipReason = "no device";
  rejectWith(runWrongReason, /explicit SKIP reason/);

  const runNonZero = makeSkippedReport();
  runNonZero.runs[0].exitCode = 2;
  rejectWith(runNonZero, /claimed skipped with a non-zero exit/);

  const forbiddenSkipClaim = makeSkippedReport();
  forbiddenSkipClaim.skipReason = "physical-desktop L3 claimed without device";
  rejectWith(forbiddenSkipClaim, /forbidden parity, hardware, desktop-L3, timing, or superiority claim/);
});

test("failed reports require non-zero exit, a reason, no skip or proof fields, and non-passing fresh runs", () => {
  const zeroExit = makeFailedReport();
  zeroExit.exitCode = 0;
  rejectWith(zeroExit, /failed report must exit non-zero/);

  const noReason = makeFailedReport();
  noReason.failureReason = "";
  rejectWith(noReason, /failed report must include a non-empty failureReason/);

  const skipReason = makeFailedReport();
  skipReason.skipReason = skipReasonText;
  rejectWith(skipReason, /failed report must not carry a skipReason/);

  const proofClaim = makeFailedReport();
  proofClaim.features = clone(makeFeatures());
  rejectWith(proofClaim, /failed report must keep proof, feature, and checksum fields null/);

  const passedRuns = makeFailedReport();
  passedRuns.runs = [
    makePassedRun(1),
    makePassedRun(2),
  ];
  passedRuns.logPaths = passedRuns.runs.map(run => run.logPath);
  rejectWith(passedRuns, /cannot contain two identically passed fresh runs/);

  const skippedRuns = makeFailedReport();
  skippedRuns.runs = [makeSkippedRun(1), makeSkippedRun(2)];
  skippedRuns.logPaths = skippedRuns.runs.map(run => run.logPath);
  rejectWith(skippedRuns, /cannot contain only honest skipped runs/);

  const timedOutMismatch = makeFailedReport();
  timedOutMismatch.timedOut = true;
  rejectWith(timedOutMismatch, /timedOut must reflect the fresh smoke runs/);

  const signalMismatch = makeFailedReport();
  signalMismatch.signal = "SIGTERM";
  rejectWith(signalMismatch, /signal must reflect the fresh smoke runs/);

  const forbiddenReason = makeFailedReport();
  forbiddenReason.failureReason = "hardware GPU stroke proof failed";
  rejectWith(forbiddenReason, /forbidden parity, hardware, desktop-L3, timing, or superiority claim/);
});

test("runProof executes the smoke twice, writes logs and report, and accepts a passed proof", () => {
  const output = passedOutput();
  withRunProof([{ stdout: output }, { stdout: output }], ({ root, run, spawnImpl, capture }) => {
    assert.equal(run.exitCode, 0);
    assert.equal(run.report.status, "passed");
    assert.equal(run.report.evidenceBoundary, passBoundary);
    assert.equal(run.report.proof.featureCount, 5);

    assert.equal(spawnImpl.calls.length, 2);
    for (const call of spawnImpl.calls) {
      assert.equal(call.executable, command[0]);
      assert.deepEqual(call.args, command.slice(1));
      assert.equal(call.options.cwd, root);
      assert.equal(call.options.encoding, "utf8");
      assert.equal(call.options.timeout, 180_000);
      assert.equal(call.options.env.MOUI_TEST_MARKER, "kept");
      assert.equal(
        call.options.env.MOUI_PDFIUM_DISABLE_PREBUILD_PDFIUM,
        "1",
      );
    }

    const run1Log = readFileSync(
      join(root, "artifacts/macos-metal-strokes/run1.log"),
      "utf8",
    );
    const run2Log = readFileSync(
      join(root, "artifacts/macos-metal-strokes/run2.log"),
      "utf8",
    );
    assert.equal(run1Log, output);
    assert.equal(run2Log, output);

    const reportFile = join(root, reportPath);
    assert.equal(existsSync(reportFile), true);
    assert.deepEqual(
      JSON.parse(readFileSync(reportFile, "utf8")),
      run.report,
    );
    assert.match(
      capture.output().stdout,
      new RegExp(`boundary=${passBoundary}`),
    );
  });
});

test("runProof accepts an honest SKIP and never turns it into passed evidence", () => {
  const output = `SKIP: ${skipReasonText}\n`;
  withRunProof([{ stdout: output }, { stdout: output }], ({ root, run, capture }) => {
    assert.equal(run.exitCode, 0);
    assert.equal(run.report.status, "skipped");
    assert.equal(run.report.evidenceBoundary, skipBoundary);
    assert.equal(run.report.skipReason, skipReasonText);
    assert.equal(run.report.proof, null);
    assert.equal(run.report.features, null);
    assert.equal(run.report.checksums, null);
    assert.equal(run.report.exitCode, 0);
    assert.equal(run.report.runs[0].status, "skipped");
    assert.equal(run.report.runs[1].status, "skipped");
    assert.equal(
      readFileSync(join(root, "artifacts/macos-metal-strokes/run1.log"), "utf8"),
      output,
    );
    assert.equal(
      readFileSync(join(root, "artifacts/macos-metal-strokes/run2.log"), "utf8"),
      output,
    );
    assert.match(capture.output().stdout, new RegExp(`SKIP: ${skipReasonText}`));
    assert.doesNotMatch(capture.output().stdout, /proof: passed/);
  });
});

test("runProof fails closed on fresh-run line and checksum drift", () => {
  const firstFeatures = makeFeatures();
  const secondFeatures = makeFeatures([
    "7001",
    "1002",
    "1003",
    "1004",
    "1005",
  ]);
  withRunProof([
    { stdout: passedOutput(firstFeatures) },
    { stdout: passedOutput(secondFeatures) },
  ], ({ run, capture }) => {
    assert.equal(run.exitCode, 1);
    assert.equal(run.report.status, "failed");
    assert.equal(run.report.exitCode, 1);
    assert.equal(run.report.proof, null);
    assert.equal(run.report.features, null);
    assert.equal(run.report.checksums, null);
    assert.match(run.report.failureReason, /fresh-run Metal stroke feature lines differ/);
    assert.match(capture.output().stderr, /failed/);
  });
});

test("runProof fails closed on malformed, duplicate, or missing stroke output", () => {
  const features = makeFeatures();
  const cases = [
    {
      name: "malformed line",
      output: [
        "MoUI Metal stroke: id=stroke_rect status=passed non_clear=oops fnv1a64_a=1001 fnv1a64_b=1001 repeat_identical=true probe_count=4",
        ...features.slice(1).map(featureLine),
        "MoUI Metal shared-stroke proof passed",
        "",
      ].join("\n"),
      pattern: /malformed Metal stroke feature line/,
    },
    {
      name: "duplicate id",
      output: [
        featureLine(features[0]),
        featureLine(features[0]),
        ...features.slice(2).map(featureLine),
        "MoUI Metal shared-stroke proof passed",
        "",
      ].join("\n"),
      pattern: /duplicate Metal stroke feature id stroke_rect/,
    },
    {
      name: "missing id",
      output: [
        ...features.slice(0, 4).map(featureLine),
        "MoUI Metal shared-stroke proof passed",
        "",
      ].join("\n"),
      pattern: /five features|stroke_rounded_rect_brush_radial/,
    },
    {
      name: "missing pass marker",
      output: `${features.map(featureLine).join("\n")}\n`,
      pattern: /pass marker was missing/,
    },
    {
      name: "duplicate pass marker",
      output: `${features.map(featureLine).join("\n")}\nMoUI Metal shared-stroke proof passed\nMoUI Metal shared-stroke proof passed\n`,
      pattern: /duplicate pass markers/,
    },
    {
      name: "empty output",
      output: "",
      pattern: /neither SKIP nor proof lines/,
    },
  ];

  for (const fixture of cases) {
    withRunProof(
      [{ stdout: fixture.output }, { stdout: fixture.output }],
      ({ run }) => {
        assert.equal(run.exitCode, 1, fixture.name);
        assert.equal(run.report.status, "failed", fixture.name);
        assert.equal(run.report.proof, null, fixture.name);
        assert.match(run.report.failureReason, fixture.pattern, fixture.name);
      },
    );
  }
});

test("runProof fails closed when a run claims passed with a non-zero exit, timeout, signal, or FAIL", () => {
  const output = passedOutput();

  withRunProof([{ status: 1, stdout: output }, { status: 1, stdout: output }], ({ run }) => {
    assert.equal(run.exitCode, 1);
    assert.equal(run.report.status, "failed");
    assert.equal(run.report.runs[0].status, "failed");
    assert.equal(run.report.runs[0].featureLines, null);
    assert.match(run.report.failureReason, /exited with 1/);
  });

  withRunProof([
    { status: null, error: { code: "ETIMEDOUT" }, stdout: output },
    { status: null, error: { code: "ETIMEDOUT" }, stdout: output },
  ], ({ run }) => {
    assert.equal(run.exitCode, 1);
    assert.equal(run.report.status, "failed");
    assert.equal(run.report.timedOut, true);
    assert.equal(run.report.runs[0].timedOut, true);
    assert.match(run.report.failureReason, /timed out/);
  });

  withRunProof([
    { status: null, signal: "SIGTERM" },
    { status: null, signal: "SIGTERM" },
  ], ({ run }) => {
    assert.equal(run.exitCode, 1);
    assert.equal(run.report.status, "failed");
    assert.equal(run.report.signal, "SIGTERM");
    assert.equal(run.report.runs[0].signal, "SIGTERM");
    assert.match(run.report.failureReason, /signal SIGTERM/);
  });

  withRunProof([
    { status: 1, stdout: "FAIL: stroke_rect pixel probe failed: representative probe mismatch\n" },
    { status: 1, stdout: "FAIL: stroke_rect pixel probe failed: representative probe mismatch\n" },
  ], ({ run }) => {
    assert.equal(run.exitCode, 1);
    assert.equal(run.report.status, "failed");
    assert.match(run.report.failureReason, /representative probe mismatch/);
  });
});

test("runProof fails closed on repeat instability and a SKIP alongside proof lines", () => {
  const unstable = makeFeatures();
  unstable[0].pixelsIdentical = false;
  const unstableOutput = passedOutput(unstable);
  withRunProof([{ stdout: unstableOutput }, { stdout: unstableOutput }], ({ run }) => {
    assert.equal(run.exitCode, 1);
    assert.equal(run.report.status, "failed");
    assert.equal(run.report.runs[0].features, null);
    assert.match(
      run.report.failureReason,
      /repeat checksum was not stable|repeat pixels were not byte-identical/,
    );
  });

  const skipWithProof = `SKIP: ${skipReasonText}\n${passedOutput()}`;
  withRunProof([{ stdout: skipWithProof }, { stdout: skipWithProof }], ({ run }) => {
    assert.equal(run.exitCode, 1);
    assert.equal(run.report.status, "failed");
    assert.equal(run.report.skipReason, null);
    assert.match(run.report.failureReason, /SKIP alongside pass, failure, or feature lines/);
  });

  const wrongSkip = "SKIP: MoUI Metal shared-stroke proof skipped: device unavailable\n";
  withRunProof([{ stdout: wrongSkip }, { stdout: wrongSkip }], ({ run }) => {
    assert.equal(run.exitCode, 1);
    assert.equal(run.report.status, "failed");
    assert.match(run.report.failureReason, /SKIP reason must be/);
  });
});

