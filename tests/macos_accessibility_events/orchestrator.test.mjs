import test from "node:test";
import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  PASS_BOUNDARY,
  SKIP_BOUNDARY,
  canonicalObservation,
} from "../../scripts/macos-accessibility-events/report-schema.mjs";
import {
  runMacosAccessibilityEventsProbe,
} from "../../scripts/macos-accessibility-events/macos-accessibility-events-probe.mjs";
import {
  validateMacosAccessibilityEventsReport,
  validateMacosAccessibilityEventsReportPair,
  validateMacosAccessibilityEventsSummary,
} from "../../scripts/macos-accessibility-events/validate-report.mjs";
import {
  activationRuntimeFailureEvidence,
  clone,
  passedReport,
  validObservation,
  validRawFailed,
  validRawPassed,
  validRawSkipped,
  windowOnlyCleanup,
} from "./fixtures.mjs";

const testDir = fileURLToPath(new URL(".", import.meta.url));
const repoRoot = resolve(testDir, "../..");
const orchestrator = resolve(
  repoRoot,
  "scripts/macos-accessibility-events/macos-accessibility-events-probe.mjs",
);
const validatorCli = resolve(
  repoRoot,
  "scripts/macos-accessibility-events/validate-report.mjs",
);

const makeTempRepo = () =>
  mkdtempSync(join(tmpdir(), "moui-macos-a11y-events-test-"));

const fakeBinary = root => {
  const binary = join(root, "fake-macos-probe");
  writeFileSync(binary, "");
  return binary;
};

const probeResponse = (raw, status = 0, extra = {}) => ({
  status,
  signal: null,
  stdout: typeof raw === "string" ? raw : JSON.stringify(raw),
  stderr: "",
  error: undefined,
  timedOut: false,
  ...extra,
});

const sequenceSpawn = responses => {
  let call = 0;
  return () => {
    const response = responses[call];
    call += 1;
    if (response === undefined) {
      return probeResponse("{bad-json}", 0);
    }
    return response;
  };
};

const runWithResponses = ({
  responses,
  hostPlatform = "macos",
  binary = null,
  now = () => "2027-01-01T00:00:00.000Z",
} = {}) => {
  const root = makeTempRepo();
  const outDir = join(root, "out");
  const bin = binary === null ? fakeBinary(root) : binary;
  const result = runMacosAccessibilityEventsProbe({
    repoRoot: root,
    outDir,
    hostPlatform,
    binary: bin,
    runs: 2,
    spawnSync: sequenceSpawn(responses),
    now,
  });
  const read = name => JSON.parse(readFileSync(join(outDir, name), "utf8"));
  return {
    root,
    outDir,
    result,
    report: read("report.json"),
    repeat: existsSync(join(outDir, "repeat-report.json"))
      ? read("repeat-report.json")
      : null,
    summary: read("summary.json"),
    log1: readFileSync(join(outDir, "run-1.log"), "utf8"),
    log2: readFileSync(join(outDir, "run-2.log"), "utf8"),
  };
};

const assertArtifactValid = artifact => {
  const reportResult = validateMacosAccessibilityEventsReport(artifact.report);
  assert.equal(reportResult.valid, true, reportResult.errors.join("; "));
  assert.equal(artifact.repeat !== null, true);
  const pair = validateMacosAccessibilityEventsReportPair(
    artifact.report,
    artifact.repeat,
  );
  assert.equal(pair.valid, true, pair.errors.join("; "));
  const summary = validateMacosAccessibilityEventsSummary(artifact.summary);
  assert.equal(summary.valid, true, summary.errors.join("; "));
  assert.equal(artifact.summary.status, pair.status);
};

test("two identical passed raw probes produce repeat-stable passed evidence", () => {
  let tick = 0;
  const artifact = runWithResponses({
    responses: [
      probeResponse(validRawPassed()),
      probeResponse(validRawPassed()),
    ],
    now: () =>
      `2027-01-01T00:00:0${tick++}.000Z`,
  });
  assert.equal(artifact.result.status, "passed");
  assert.equal(artifact.result.exitCode, 0);
  assertArtifactValid(artifact);
  assert.equal(artifact.report.status, "passed");
  assert.equal(artifact.report.evidenceBoundary, PASS_BOUNDARY);
  assert.equal(artifact.repeat.runId, "run-2");
  assert.equal(artifact.report.runId, "run-1");
  assert.notEqual(artifact.report.generatedAt, artifact.repeat.generatedAt);
  assert.equal(artifact.report.checksum, artifact.repeat.checksum);
  assert.equal(artifact.report.checksum, artifact.summary.checksum);
  assert.equal(artifact.repeat.checksum, artifact.summary.repeatChecksum);
  assert.equal(
    JSON.stringify(canonicalObservation(artifact.report.observation)),
    JSON.stringify(canonicalObservation(artifact.repeat.observation)),
  );
  assert.equal(artifact.summary.repeatStable, true);
  assert.equal(artifact.summary.exitCode, 0);
  assert.match(artifact.log1, /runId: run-1/);
  assert.match(artifact.log1, /report: status=passed/);
  assert.match(artifact.log2, /runId: run-2/);
});

test("passed normalization preserves activation telemetry and canonicalizes volatile counts", () => {
  const first = validRawPassed();
  const second = validRawPassed();
  second.activationEvidence.attemptCount = 7;
  second.activationEvidence.elapsedMs = 900;
  second.activationEvidence.diagnosticsEmitted = 3;
  second.activationEvidence.diagnosticsSuppressed = 4;
  second.activationEvidence.keyWindowRecheckAttemptCount = 5;
  second.activationEvidence.keyWindowRecheckElapsedMs = 500;
  const artifact = runWithResponses({
    responses: [probeResponse(first), probeResponse(second)],
  });
  assert.equal(artifact.result.status, "passed");
  assertArtifactValid(artifact);
  assert.equal(artifact.report.activationEvidence.attemptCount, 1);
  assert.equal(artifact.repeat.activationEvidence.attemptCount, 7);
  assert.equal(artifact.report.activationEvidence.elapsedMs, 120);
  assert.equal(artifact.repeat.activationEvidence.elapsedMs, 900);
});

test("explicit environment SKIP exits 0 with null event fields and skip boundary", () => {
  const artifact = runWithResponses({
    responses: [
      probeResponse(validRawSkipped("window-session")),
      probeResponse(validRawSkipped("window-session")),
    ],
  });
  assert.equal(artifact.result.status, "skipped");
  assert.equal(artifact.result.exitCode, 0);
  assertArtifactValid(artifact);
  for (const report of [artifact.report, artifact.repeat]) {
    assert.equal(report.status, "skipped");
    assert.equal(report.evidenceBoundary, SKIP_BOUNDARY);
    assert.equal(report.observation, null);
    assert.equal(report.checksum, null);
    assert.equal(report.failureEvidence, null);
    assert.equal(report.skipEvidence.cleanup.windowCreated, true);
    assert.equal(report.activationEvidence.budgetExhausted, true);
    assert.equal(report.activationEvidence.activationFailed, false);
    assert.equal(report.activationEvidence.keyWindowReadyObserved, false);
  }
  assert.equal(artifact.summary.status, "skipped");
  assert.equal(artifact.summary.checksum, null);
  assert.equal(artifact.summary.repeatChecksum, null);
  assert.equal(artifact.summary.exitCode, 0);
  assert.equal(artifact.summary.repeatStable, true);
  assert.match(artifact.summary.reason, /^SKIP: /);
});

test("explicit skips with null cleanup for tooling or appkit-init stay honest SKIP", () => {
  for (const stage of ["tooling", "appkit-init"]) {
    const artifact = runWithResponses({
      responses: [
        probeResponse(validRawSkipped(stage)),
        probeResponse(validRawSkipped(stage)),
      ],
    });
    assert.equal(artifact.result.exitCode, 0);
    assert.equal(artifact.result.status, "skipped");
    assertArtifactValid(artifact);
    assert.equal(artifact.report.skipEvidence.cleanup, null);
    assert.equal(artifact.report.observation, null);
    assert.equal(artifact.report.activationEvidence, null);
  }
});

test("probe-reported FAIL exits non-zero and never reports passed evidence", () => {
  const artifact = runWithResponses({
    responses: [
      probeResponse(validRawFailed(), 3),
      probeResponse(validRawFailed(), 3),
    ],
  });
  assert.equal(artifact.result.status, "failed");
  assert.equal(artifact.result.exitCode, 1);
  const reportResult = validateMacosAccessibilityEventsReport(artifact.report);
  assert.equal(reportResult.valid, true, reportResult.errors.join("; "));
  assert.equal(validateMacosAccessibilityEventsSummary(artifact.summary).valid, true);
  for (const report of [artifact.report, artifact.repeat]) {
    assert.equal(report.status, "failed");
    assert.equal(report.evidenceBoundary, null);
    assert.equal(report.observation, null);
    assert.equal(report.skipEvidence, null);
    assert.equal(report.failureEvidence.detail.includes("FAIL:"), true);
  }
  assert.equal(artifact.summary.status, "failed");
  assert.equal(artifact.summary.exitCode, 1);
  assert.equal(artifact.summary.reason.startsWith("SKIP:"), false);
});

test("raw activation runtime failure keeps fail-closed evidence without pass fields", () => {
  const raw = validRawFailed({
    stage: "runtime",
    detail:
      "NSApplication setActivationPolicy:Regular returned false during bounded key-window activation",
    cleanup: windowOnlyCleanup(),
    activationEvidence: activationRuntimeFailureEvidence(),
  });
  const artifact = runWithResponses({
    responses: [probeResponse(raw, 3), probeResponse(raw, 3)],
  });
  assert.equal(artifact.result.status, "failed");
  assert.equal(artifact.result.exitCode, 1);
  assertArtifactValid(artifact);
  for (const report of [artifact.report, artifact.repeat]) {
    assert.equal(report.stage, "runtime");
    assert.equal(report.observation, null);
    assert.equal(report.checksum, null);
    assert.equal(report.activationEvidence.activationFailed, true);
    assert.equal(report.activationEvidence.attemptCount, 1);
  }
});

test("validation downgrade does not carry untrusted activation evidence", () => {
  const raw = validRawPassed();
  raw.activationEvidence.activationFailed = true;
  const artifact = runWithResponses({
    responses: [probeResponse(raw), probeResponse(raw)],
  });
  assert.equal(artifact.result.status, "failed");
  assert.equal(artifact.report.stage, "output");
  assert.equal(artifact.report.activationEvidence, null);
  assert.match(
    artifact.report.failureEvidence.detail,
    /activationFailed must be false|activationFailed/,
  );
});

test("malformed probe stdout fails closed", () => {
  const artifact = runWithResponses({
    responses: [probeResponse("{not json", 0), probeResponse("{not json", 0)],
  });
  assert.equal(artifact.result.status, "failed");
  assert.equal(artifact.result.exitCode, 1);
  assert.equal(artifact.report.stage, "output");
  assert.match(artifact.report.failureEvidence.detail, /failed parsing/);
  assert.equal(artifact.summary.status, "failed");
  assert.equal(validateMacosAccessibilityEventsSummary(artifact.summary).valid, true);
});

test("claimed pass without observation fails closed", () => {
  const raw = validRawPassed();
  raw.observation = null;
  const artifact = runWithResponses({
    responses: [probeResponse(raw), probeResponse(raw)],
  });
  assert.equal(artifact.result.status, "failed");
  assert.equal(artifact.result.exitCode, 1);
  assert.equal(artifact.report.stage, "output");
  assert.match(
    artifact.report.failureEvidence.detail,
    /observation must be present for passed|raw macOS NSAccessibility/,
  );
});

test("pass with missing, duplicate, or unexpected observer events fails closed", () => {
  const missing = validRawPassed();
  missing.observation.deliveredEvents.events.pop();
  missing.observation.deliveredEvents.callbackCount = 1;

  const duplicate = validRawPassed();
  duplicate.observation.deliveredEvents.events = [
    clone(duplicate.observation.deliveredEvents.events[0]),
    clone(duplicate.observation.deliveredEvents.events[0]),
  ];
  duplicate.observation.deliveredEvents.events[1].callbackSequence = 2;

  const unexpected = validRawPassed();
  unexpected.observation.deliveredEvents.events[1].notificationName =
    "AXFocusMoved";
  unexpected.observation.deliveredEvents.events[1].correlation =
    clone(unexpected.observation.deliveredEvents.events[0].correlation);

  for (const raw of [missing, duplicate, unexpected]) {
    const artifact = runWithResponses({
      responses: [probeResponse(raw), probeResponse(raw)],
    });
    assert.equal(artifact.result.status, "failed");
    assert.equal(artifact.result.exitCode, 1);
    assert.equal(artifact.report.stage, "output");
    assert.match(artifact.report.failureEvidence.detail, /raw macOS NSAccessibility delivered-events report failed strict schema validation/);
    assert.equal(artifact.report.observation, null);
    assert.equal(validateMacosAccessibilityEventsSummary(artifact.summary).valid, true);
  }
});

test("pass with callback errors or payload/provenance mismatch fails closed", () => {
  const callbackError = validRawPassed();
  callbackError.observation.deliveredEvents.events[0].callbackErrors = [{
    operation: "AXUIElementCopyAttributeValue(AXRole)",
    errorCode: -25212,
    errorName: "kAXErrorNoValue",
  }];
  callbackError.observation.deliveredEvents.events[0].callbackErrorCount = 1;
  callbackError.observation.deliveredEvents.callbackErrorCount = 1;

  const payload = validRawPassed();
  payload.observation.deliveredEvents.events[0].payload.message = "Status ready!";
  payload.observation.deliveredEvents.events[0].payload.priorityValue = 90;
  payload.observation.deliveredEvents.events[0].payload.priorityLevel = "high";

  const provenance = validRawPassed();
  provenance.observation.deliveredEvents.events[1].affectedElement.role =
    "AXApplication";

  for (const raw of [callbackError, payload, provenance]) {
    const artifact = runWithResponses({
      responses: [probeResponse(raw), probeResponse(raw)],
    });
    assert.equal(artifact.result.status, "failed");
    assert.equal(artifact.result.exitCode, 1);
    assert.equal(artifact.report.stage, "output");
    assert.equal(artifact.report.status, "failed");
  }
});

test("probe status/exit mismatch fails closed instead of trusting raw claims", () => {
  const artifact = runWithResponses({
    responses: [
      probeResponse(validRawPassed(), 3),
      probeResponse(validRawPassed(), 3),
    ],
  });
  assert.equal(artifact.result.status, "failed");
  assert.equal(artifact.result.exitCode, 1);
  assert.equal(artifact.report.stage, "execution");
  assert.match(artifact.report.failureEvidence.detail, /expected exit status 0/);
});

test("timeout and launch errors fail closed", () => {
  const timeout = probeResponse(validRawPassed(), null, {
    timedOut: true,
    error: { code: "ETIMEDOUT" },
  });
  const timedOut = runWithResponses({ responses: [timeout, timeout] });
  assert.equal(timedOut.result.status, "failed");
  assert.equal(timedOut.result.exitCode, 1);
  assert.equal(timedOut.report.stage, "execution");
  assert.match(timedOut.report.failureEvidence.detail, /timed out after 30000ms/);
  assert.equal(timedOut.report.failureEvidence.cleanup, null);

  const launchError = probeResponse("", null, {
    error: { message: "fatal launch error" },
  });
  const launchFailed = runWithResponses({
    responses: [launchError, launchError],
  });
  assert.equal(launchFailed.result.status, "failed");
  assert.equal(launchFailed.result.exitCode, 1);
  assert.equal(launchFailed.report.stage, "execution");
  assert.match(launchFailed.report.failureEvidence.detail, /fatal launch error/);
});

test("repeat mismatch in normalized delivered-event facts fails closed with exit 1", () => {
  const first = validRawPassed();
  const secondRaw = validRawPassed();
  secondRaw.observation.hostSetup.activationPolicyOriginal = "regular";
  secondRaw.activationEvidence.activationPolicyOriginal = "regular";
  const artifact = runWithResponses({
    responses: [probeResponse(first), probeResponse(secondRaw)],
  });
  assert.equal(artifact.result.status, "failed");
  assert.equal(artifact.result.exitCode, 1);
  assert.equal(artifact.summary.status, "failed");
  assert.equal(artifact.summary.repeatStable, false);
  assert.match(artifact.summary.repeatMismatch, /checksum mismatch/);
  assert.notEqual(artifact.report.checksum, artifact.repeat.checksum);
  assert.equal(artifact.summary.exitCode, 1);
  assert.equal(validateMacosAccessibilityEventsSummary(artifact.summary).valid, true);
});

test("repeat mismatch between passed and skipped or differing skip stages fails closed", () => {
  const mixed = runWithResponses({
    responses: [
      probeResponse(validRawPassed()),
      probeResponse(validRawSkipped("window-session")),
    ],
  });
  assert.equal(mixed.result.status, "failed");
  assert.equal(mixed.result.exitCode, 1);
  assert.match(mixed.summary.repeatMismatch, /status mismatch/);

  const skipStage = runWithResponses({
    responses: [
      probeResponse(validRawSkipped("window-session")),
      probeResponse(validRawSkipped("observer-registration")),
    ],
  });
  assert.equal(skipStage.result.status, "failed");
  assert.equal(skipStage.result.exitCode, 1);
  assert.match(skipStage.summary.repeatMismatch, /skip stage mismatch/);
  assert.equal(skipStage.summary.checksum, null);
});

test("missing probe binary on macOS yields honest tooling SKIP with exit 0", () => {
  const artifact = runWithResponses({
    hostPlatform: "macos",
    binary: join(makeTempRepo(), "definitely-missing-binary"),
    responses: [],
  });
  assert.equal(artifact.result.status, "skipped");
  assert.equal(artifact.result.exitCode, 0);
  assertArtifactValid(artifact);
  assert.equal(artifact.report.stage, "tooling");
  assert.equal(artifact.report.observation, null);
  assert.equal(artifact.report.checksum, null);
  assert.equal(artifact.report.evidenceBoundary, SKIP_BOUNDARY);
  assert.match(artifact.report.reason, /binary is unavailable/);
  assert.match(artifact.log1, /probe execution skipped before launch/);
});

test("non-macOS host yields explicit platform SKIP and cannot be converted to passed", () => {
  const artifact = runWithResponses({
    hostPlatform: "linux",
    responses: [],
  });
  assert.equal(artifact.result.status, "skipped");
  assert.equal(artifact.result.exitCode, 0);
  assertArtifactValid(artifact);
  assert.equal(artifact.report.platform, "linux");
  assert.equal(artifact.report.stage, "platform");
  assert.equal(artifact.report.observation, null);
  assert.equal(artifact.summary.evidenceBoundary, SKIP_BOUNDARY);
  assert.match(artifact.report.reason, /platform=linux/);
});

test("orchestrator requires exactly two runs", () => {
  for (const runs of [1, 3, 0]) {
    assert.throws(
      () =>
        runMacosAccessibilityEventsProbe({
          repoRoot: makeTempRepo(),
          outDir: join(makeTempRepo(), "out"),
          hostPlatform: "linux",
          runs,
        }),
      /requires exactly 2 probe runs/,
    );
  }
});

test("validator CLI accepts repeat-stable passed and honest skipped artifacts but rejects failed", () => {
  const passed = runWithResponses({
    responses: [
      probeResponse(validRawPassed()),
      probeResponse(validRawPassed()),
    ],
  });
  const passedCli = spawnSync(
    process.execPath,
    [
      validatorCli,
      resolve(passed.outDir, "report.json"),
      "--repeat",
      resolve(passed.outDir, "repeat-report.json"),
      "--summary",
      resolve(passed.outDir, "summary.json"),
    ],
    { encoding: "utf8" },
  );
  assert.equal(passedCli.status, 0, passedCli.stderr);
  assert.match(passedCli.stdout, /PASSED/);

  const skipped = runWithResponses({
    responses: [
      probeResponse(validRawSkipped("window-session")),
      probeResponse(validRawSkipped("window-session")),
    ],
  });
  const skippedCli = spawnSync(
    process.execPath,
    [
      validatorCli,
      resolve(skipped.outDir, "report.json"),
      "--repeat",
      resolve(skipped.outDir, "repeat-report.json"),
      "--summary",
      resolve(skipped.outDir, "summary.json"),
    ],
    { encoding: "utf8" },
  );
  assert.equal(skippedCli.status, 0, skippedCli.stderr);
  assert.match(skippedCli.stdout, /SKIPPED/);

  const failed = runWithResponses({
    responses: [
      probeResponse(validRawFailed(), 3),
      probeResponse(validRawFailed(), 3),
    ],
  });
  const failedCli = spawnSync(
    process.execPath,
    [
      validatorCli,
      resolve(failed.outDir, "report.json"),
      "--repeat",
      resolve(failed.outDir, "repeat-report.json"),
      "--summary",
      resolve(failed.outDir, "summary.json"),
    ],
    { encoding: "utf8" },
  );
  assert.equal(failedCli.status, 1);
  assert.match(failedCli.stderr, /^FAIL:/);
});

test("orchestrator CLI enforces runs argument and exits 0 only for honest skip without binary", () => {
  const root = makeTempRepo();
  const outDir = join(root, "cli-out");
  const missingBinary = join(root, "missing-probe-binary");
  const skippedCli = spawnSync(
    process.execPath,
    [
      orchestrator,
      "--out",
      outDir,
      "--binary",
      missingBinary,
      "--runs",
      "2",
    ],
    { encoding: "utf8" },
  );
  assert.equal(skippedCli.status, 0, skippedCli.stderr);
  assert.match(skippedCli.stdout, /^SKIPPED:/);

  const badRuns = spawnSync(
    process.execPath,
    [orchestrator, "--out", outDir, "--runs", "1"],
    { encoding: "utf8" },
  );
  assert.notEqual(badRuns.status, 0);
  assert.match(badRuns.stderr, /^FAIL:/);
});
