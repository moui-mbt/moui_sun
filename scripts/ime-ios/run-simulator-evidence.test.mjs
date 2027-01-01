import assert from "node:assert/strict";
import {
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  passedReportText,
  passedReportWithRuntime,
  skippedReportText,
} from "./test-fixtures.mjs";
import {
  IOS_IME_EXPECTED_RUNTIME,
  IOS_IME_EXPECTED_OBSERVATION,
} from "./validate-report.mjs";
import {
  runCli,
  runEvidencePair,
} from "./run-simulator-evidence.mjs";

function tempPair() {
  const root = mkdtempSync(join(tmpdir(), "moui-ime-runner-"));
  return {
    root,
    run1: join(root, "ios-ime-run1.json"),
    run2: join(root, "ios-ime-run2.json"),
    out: join(root, "ios-ime.json"),
    summary: join(root, "ios-ime-summary.json"),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

test("finalizes a repeat-identical passed pair with exact observed facts", () => {
  const fixture = tempPair();
  try {
    const text = passedReportText();
    writeFileSync(fixture.run1, text);
    writeFileSync(fixture.run2, text);
    assert.equal(
      runCli([
        "--run1",
        fixture.run1,
        "--run2",
        fixture.run2,
        "--out",
        fixture.out,
        "--summary",
        fixture.summary,
      ]),
      0,
    );
    assert.equal(readFileSync(fixture.out, "utf8"), text);
    const summary = JSON.parse(readFileSync(fixture.summary, "utf8"));
    assert.equal(summary.kind, "moui-sun-ios-ime-evidence-summary");
    assert.equal(summary.status, "passed");
    assert.equal(summary.rawBytesIdentical, true);
    assert.equal(summary.canonicalIdentical, true);
    assert.match(summary.repeatDigest, /^fnv1a64:/);
    assert.match(summary.observationChecksum, /^fnv1a64:/);
    assert.deepEqual(summary.cleanup, IOS_IME_EXPECTED_OBSERVATION.cleanup);
    assert.deepEqual(summary.lifecycle, IOS_IME_EXPECTED_OBSERVATION.lifecycle);
    assert.equal(summary.cleanup.retainedHandleCount, 0);
    assert.equal(summary.cleanup.retainedResponderObjectCount, 0);
    assert.equal(summary.runs.length, 2);
    assert.notEqual(summary.runs[0].sha256, "");
    assert.equal(summary.runs[0].sha256, summary.runs[1].sha256);
    assert.equal(summary.finalized.sha256, summary.runs[0].sha256);
  } finally {
    fixture.cleanup();
  }
});

test("finalizes only an identical honest skipped pair with null observations", () => {
  const fixture = tempPair();
  try {
    const text = skippedReportText();
    writeFileSync(fixture.run1, text);
    writeFileSync(fixture.run2, text);
    const result = runEvidencePair({
      run1Path: fixture.run1,
      run2Path: fixture.run2,
      outPath: fixture.out,
      summaryPath: fixture.summary,
    });
    assert.equal(result.status, "success");
    assert.equal(result.errors.length, 0);
    assert.equal(readFileSync(fixture.out, "utf8"), text);
    const summary = JSON.parse(readFileSync(fixture.summary, "utf8"));
    assert.equal(summary.status, "skipped");
    assert.equal(summary.observationChecksum, null);
    assert.equal(summary.repeatDigest, null);
    assert.equal(summary.runtime, null);
    assert.equal(summary.cleanup, null);
    assert.match(summary.reason, /^SKIP: iOS UIKit UITextInput runtime is unavailable on this host/);
  } finally {
    fixture.cleanup();
  }
});

test("rejects duplicate run files, same path, and overwrite-in-place outputs", () => {
  const fixture = tempPair();
  try {
    writeFileSync(fixture.run1, passedReportText());
    writeFileSync(fixture.run2, passedReportText());
    const linkedRun = join(fixture.root, "ios-ime-run2-hardlink.json");
    linkSync(fixture.run1, linkedRun);
    for (const paths of [
      [fixture.run1, fixture.run1],
      [fixture.run1, linkedRun],
    ]) {
      const duplicate = runEvidencePair({
        run1Path: paths[0],
        run2Path: paths[1],
        outPath: fixture.out,
        summaryPath: fixture.summary,
      });
      assert.equal(duplicate.status, "failed");
      assert.ok(
        duplicate.errors.some(error => error.includes("duplicate runs")),
      );
      assert.equal(existsSync(fixture.out), false);
      assert.equal(existsSync(fixture.summary), false);
    }

    const overwrite = runEvidencePair({
      run1Path: fixture.run1,
      run2Path: fixture.run2,
      outPath: fixture.run1,
      summaryPath: fixture.summary,
    });
    assert.equal(overwrite.status, "failed");
    assert.ok(
      overwrite.errors.some(error => error.includes("must not overwrite")),
    );
  } finally {
    fixture.cleanup();
  }
});

test("rejects mixed statuses, differing repeat identity, and invalid or duplicate-key runs", () => {
  const fixture = tempPair();
  try {
    writeFileSync(fixture.run1, passedReportText());
    writeFileSync(fixture.run2, skippedReportText());
    const mixed = runEvidencePair({
      run1Path: fixture.run1,
      run2Path: fixture.run2,
      outPath: fixture.out,
      summaryPath: fixture.summary,
    });
    assert.equal(mixed.status, "failed");
    assert.ok(
      mixed.errors.some(error => error.includes("mixed passed/skipped evidence")),
    );

    const runtimeChanged = {
      ...IOS_IME_EXPECTED_RUNTIME,
      simulatorDeviceName: "iPhone 17",
    };
    writeFileSync(fixture.run1, passedReportText());
    writeFileSync(fixture.run2, passedReportWithRuntime(runtimeChanged));
    const differing = runEvidencePair({
      run1Path: fixture.run1,
      run2Path: fixture.run2,
      outPath: fixture.out,
      summaryPath: fixture.summary,
    });
    assert.equal(differing.status, "failed");
    assert.ok(
      differing.errors.some(error => error.includes("bytes differ")),
    );

    writeFileSync(fixture.run1, passedReportText());
    writeFileSync(
      fixture.run2,
      passedReportText().replace(
        "{\"schemaVersion\":1,",
        "{\"schemaVersion\":1,\"schemaVersion\":1,",
      ),
    );
    const duplicateKey = runEvidencePair({
      run1Path: fixture.run1,
      run2Path: fixture.run2,
      outPath: fixture.out,
      summaryPath: fixture.summary,
    });
    assert.equal(duplicateKey.status, "failed");
    assert.ok(
      duplicateKey.errors.some(error => error.includes("duplicate JSON object key")),
    );

    writeFileSync(fixture.run2, "{\"schemaVersion\":1");
    const malformed = runEvidencePair({
      run1Path: fixture.run1,
      run2Path: fixture.run2,
      outPath: fixture.out,
      summaryPath: fixture.summary,
    });
    assert.equal(malformed.status, "failed");
    assert.equal(existsSync(fixture.out), false);
    assert.equal(existsSync(fixture.summary), false);
  } finally {
    fixture.cleanup();
  }
});

test("CLI returns nonzero and writes nothing when the pair is not valid", () => {
  const fixture = tempPair();
  try {
    mkdirSync(fixture.root, { recursive: true });
    writeFileSync(fixture.run1, passedReportText());
    writeFileSync(fixture.run2, passedReportText());
    const code = runCli([
      "--run1",
      fixture.run1,
      "--run2",
      fixture.run1,
      "--out",
      fixture.out,
      "--summary",
      fixture.summary,
    ]);
    assert.equal(code, 1);
    assert.equal(existsSync(fixture.out), false);
    assert.equal(existsSync(fixture.summary), false);
    assert.equal(runCli(["--run1", fixture.run1]), 2);
  } finally {
    fixture.cleanup();
  }
});

