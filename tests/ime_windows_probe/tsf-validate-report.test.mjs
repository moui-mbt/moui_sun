import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  BUILD_SKIP_STAGE_IDS,
  PASSED_CLAIMS,
  PROBE_FAILURE_STAGE_IDS,
  PROBE_FAILURE_STAGES,
  PROBE_SKIP_STAGE_IDS,
  PROBE_SKIP_STAGES,
  observationChecksum,
} from "../../scripts/ime-windows/report-tsf-schema.mjs";
import {
  exitCodeForReport,
  validateBuildReportFile,
  validateBuildReportObject,
  validateNativeReportFile,
  validateNativeReportObject,
  validateReportFile,
  validateReportObject,
} from "../../scripts/ime-windows/validate-report-tsf.mjs";
import {
  makeBuildReport,
  makeFailedReport,
  makeNativeFailedReport,
  makeNativePassedReport,
  makeNativeSkippedReport,
  makeObservation,
  makePassedReport,
  makeSkippedReport,
} from "./tsf-fixture.mjs";

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "moui-windows-tsf-validator-"));
}

function writeJson(dir, name, value) {
  const file = path.join(dir, name);
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  return file;
}

test("valid passed TSF observation is accepted with matching checksum", () => {
  const report = makePassedReport();
  const validated = validateReportObject(report);
  assert.equal(validated.status, "passed");
  assert.equal(
    validated.observationChecksum,
    observationChecksum(validated.observation),
  );
  assert.equal(validated.repeat.identical, true);
  assert.equal(validated.repeat.attemptedRuns, 2);
  assert.equal(exitCodeForReport(validated), 0);
});

test("passed native report validates its real composition and commit markers", () => {
  const report = makeNativePassedReport();
  const validated = validateNativeReportObject(report);
  assert.equal(validated.status, "passed");
  assert.equal(validated.observation.composition.compositionString, "に");
  assert.equal(validated.observation.commit.editText, "priorに");
  assert.equal(validated.observation.messages.markers.includes("start"), true);
});

test("missing start marker is rejected", () => {
  const observation = makeObservation({
    apply: observed => {
      observed.messages.commit = observed.messages.commit.filter(
        message => message.normalizedLabel !== "start",
      );
      observed.messages.markers = ["update", "commit", "end-composition"];
    },
  });
  assert.throws(
    () => validateReportObject(makePassedReport({ observation })),
    /messages\.markers must include start/,
  );
});

test("empty composition, missing cursor, and empty commit are rejected", () => {
  const emptyComposition = makeObservation({
    apply: observed => {
      observed.composition.nonEmpty = false;
      observed.composition.compositionString = "";
    },
  });
  assert.throws(
    () => validateReportObject(makePassedReport({ observation: emptyComposition })),
    /composition\.nonEmpty must be true/,
  );

  const cursorAbsent = makeObservation({
    apply: observed => {
      observed.composition.cursorReported = false;
      observed.composition.cursorPosition = null;
    },
  });
  assert.throws(
    () => validateReportObject(makePassedReport({ observation: cursorAbsent })),
    /composition\.cursorReported must be true/,
  );

  const emptyCommit = makeObservation({
    apply: observed => {
      observed.commit.nonEmpty = false;
      observed.commit.resultString = "";
    },
  });
  assert.throws(
    () => validateReportObject(makePassedReport({ observation: emptyCommit })),
    /commit\.nonEmpty must be true/,
  );
});

test("edit commit mismatch and cancel failures are rejected", () => {
  const editMismatch = makeObservation({
    apply: observed => {
      observed.commit.editText = "prior";
      observed.commit.editTextMatchesExpected = false;
    },
  });
  assert.throws(
    () => validateReportObject(makePassedReport({ observation: editMismatch })),
    /commit\.editText must equal initial text plus committed string/,
  );

  const notCleared = makeObservation({
    apply: observed => {
      observed.cancel.compositionCleared = false;
      observed.cancel.postCancelCompositionString = "に";
    },
  });
  assert.throws(
    () => validateReportObject(makePassedReport({ observation: notCleared })),
    /cancel\.compositionCleared must be true/,
  );

  const textChanged = makeObservation({
    apply: observed => {
      observed.cancel.editTextUnchanged = false;
      observed.cancel.postCancelEditText = "priorにに";
    },
  });
  assert.throws(
    () => validateReportObject(makePassedReport({ observation: textChanged })),
    /cancel\.editTextUnchanged must be true/,
  );
});

test("incomplete cleanup and any prohibited claim are rejected", () => {
  const incomplete = makeObservation({
    apply: observed => {
      observed.cleanup.windowDestroyed = false;
    },
  });
  assert.throws(
    () => validateReportObject(makePassedReport({ observation: incomplete })),
    /cleanup\.windowDestroyed must be true/,
  );

  const prohibited = makePassedReport({
    claims: { ...PASSED_CLAIMS, gatePassClaimed: true },
  });
  assert.throws(
    () => validateReportObject(prohibited),
    /claims must match the pinned value/,
  );
});

test("every native skip stage accepts its exact fail-closed reason", () => {
  for (const stage of PROBE_SKIP_STAGE_IDS) {
    const report = makeNativeSkippedReport(stage);
    const validated = validateNativeReportObject(report);
    assert.equal(validated.status, "skipped");
    assert.equal(validated.skippedStage, stage);
    assert.equal(validated.reason, PROBE_SKIP_STAGES[stage]);
    assert.equal(validated.observation, null);
  }
});

test("failed native stages always reject instead of fabricating a pass", () => {
  for (const stage of PROBE_FAILURE_STAGE_IDS) {
    const report = makeNativeFailedReport(stage);
    assert.equal(report.reason, PROBE_FAILURE_STAGES[stage]);
    assert.throws(
      () => validateNativeReportObject(report),
      new RegExp(`failed at ${stage}`),
    );
  }
});

test("failed wrapper reports reject and keep failure status exit code 1", () => {
  const failed = makeFailedReport({
    failureStage: "composition-empty",
    reason: PROBE_FAILURE_STAGES["composition-empty"],
  });
  assert.throws(
    () => validateReportObject(failed),
    /failed at composition-empty/,
  );
  assert.equal(exitCodeForReport(failed), 1);
  assert.equal(exitCodeForReport({ status: "skipped" }), 0);
});

test("every build skip stage is accepted with exact compile state", () => {
  for (const stage of BUILD_SKIP_STAGE_IDS) {
    const report = makeBuildReport({ status: "skipped", skippedStage: stage });
    const validated = validateBuildReportObject(report);
    assert.equal(validated.status, "skipped");
    assert.equal(validated.skippedStage, stage);
    assert.equal(validated.compile.executableBuilt, false);
    assert.equal(validated.compile.linked, false);
  }
});

test("passed build report validates while invalid pins and failures reject", () => {
  const passed = makeBuildReport();
  assert.equal(validateBuildReportObject(passed).status, "passed");
  assert.throws(
    () =>
      validateBuildReportObject(
        makeBuildReport({ executable: "artifacts/ime-windows-tsf/other.exe" }),
      ),
    /compile must pin compiler, linker, sources, executable, and log/,
  );
  assert.throws(
    () =>
      validateBuildReportObject(
        makeBuildReport({ systemLibraries: ["User32.lib"] }),
      ),
    /compile\.systemLibraries must match the pinned value/,
  );
  assert.throws(
    () =>
      validateBuildReportObject(
        makeBuildReport({
          status: "failed",
          failureStage: "compile",
          reason: "Windows TSF composition probe compile failed",
        }),
      ),
    /build failed at compile/,
  );
});

test("every wrapper skip stage accepts only its exact schema reason", () => {
  for (const stage of [...PROBE_SKIP_STAGE_IDS, ...BUILD_SKIP_STAGE_IDS]) {
    const report = makeSkippedReport(stage);
    const validated = validateReportObject(report);
    assert.equal(validated.status, "skipped");
    assert.equal(validated.skippedStage, stage);
    assert.equal(validated.observationChecksum, null);
    assert.equal(validated.runs.length, 0);
  }
});

test("file validators accept passed, skipped, native, and build JSON reports", () => {
  const dir = makeTempDir();
  const passedFile = writeJson(dir, "passed.json", makePassedReport());
  const skippedFile = writeJson(dir, "skipped.json", makeSkippedReport("profile-unavailable"));
  const nativeFile = writeJson(dir, "native.json", makeNativeSkippedReport("profile-unavailable"));
  const buildFile = writeJson(
    dir,
    "build.json",
    makeBuildReport({ status: "passed", environment: makeBuildReport().environment }),
  );
  assert.equal(validateReportFile(passedFile).status, "passed");
  assert.equal(validateReportFile(skippedFile).status, "skipped");
  assert.equal(validateNativeReportFile(nativeFile).status, "skipped");
  assert.equal(validateBuildReportFile(buildFile).status, "passed");
});
