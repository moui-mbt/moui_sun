import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { runTextRealFontInkProof } from "../../scripts/text-real-font-ink/run.mjs";
import {
  PASS_BOUNDARY,
  SKIP_BOUNDARY,
  assertValidReport,
  sha256Text,
} from "../../scripts/text-real-font-ink/report_schema.mjs";
import {
  defaultObservation,
  makeFailedProbe,
  makeMask,
  makePassedProbe,
  makeSkippedProbe,
  probeText,
} from "./report_fixtures.mjs";

const OUT_DIR = "artifacts/text-real-font-ink";

function tempRoot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "moui-sun-real-font-ink-runner-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

function mockProbe(entries) {
  const calls = [];
  const executeProbe = ({ root, outDir, invocation }) => {
    calls.push({ root, outDir, invocation });
    const entry = entries[invocation - 1];
    if (entry.reportText !== undefined) {
      return {
        exitCode: entry.exitCode,
        log: entry.log ?? "",
        reportText: entry.reportText,
      };
    }
    if (entry.probe) {
      return {
        exitCode: entry.exitCode ?? (entry.probe.status === "failed" ? 1 : 0),
        log: entry.log ?? `probe invocation ${invocation} ${entry.probe.status}\n`,
        reportText: probeText(entry.probe),
      };
    }
    return {
      exitCode: entry.exitCode ?? 0,
      log: entry.log ?? "",
      reportText: null,
    };
  };
  return { calls, executeProbe };
}

function run(root, executeProbe) {
  return runTextRealFontInkProof({
    root,
    outDir: OUT_DIR,
    executeProbe,
    verifyFiles: false,
  });
}

function assertArtifactFilesExist(root, result) {
  const outDir = path.join(root, OUT_DIR);
  const reportPath = path.join(outDir, "report.json");
  assert.equal(result.reportPath, reportPath);
  assert.ok(fs.existsSync(reportPath));
  const reportText = fs.readFileSync(reportPath, "utf8");
  assert.equal(reportText, `${JSON.stringify(result.report, null, 2)}\n`);
  assert.equal(result.reportBytes, Buffer.byteLength(reportText, "utf8"));
  assert.equal(result.reportSha256, sha256Text(reportText));
  assert.equal(typeof result.reportBytes, "number");
  assert.equal(typeof result.reportSha256, "string");
  assert.ok(fs.existsSync(path.join(outDir, "logs", "run.log")));
  const runLog = fs.readFileSync(path.join(outDir, "logs", "run.log"), "utf8");
  assert.match(runLog, new RegExp(`text real-font ink: ${result.report.status}`));
  assert.match(runLog, new RegExp(`report bytes=${result.reportBytes}`));
  assert.match(runLog, new RegExp(`sha256=${result.reportSha256}`));
  for (const entry of result.report.invocations) {
    assert.ok(fs.existsSync(path.join(outDir, entry.logPath)));
  }
  return { outDir, reportPath };
}

test("runner executes two fresh probe invocations and writes validated pass artifacts", t => {
  const root = tempRoot(t);
  const entries = [
    { probe: makePassedProbe(), log: "invocation 1 canonical pass\n" },
    { probe: makePassedProbe(), log: "invocation 2 canonical pass\n" },
  ];
  const mock = mockProbe(entries);
  const result = run(root, mock.executeProbe);

  assert.equal(result.exitCode, 0);
  assert.equal(result.report.status, "passed");
  assert.equal(result.report.reason, "");
  assert.equal(result.report.boundary, PASS_BOUNDARY);
  assert.equal(result.report.observation.font.sha256, "a".repeat(64));
  assert.equal(result.report.observation.mask.checksum.length > 0, true);
  assert.equal(result.report.repeat.probeBytesIdentical, true);
  assert.equal(result.report.repeat.factsIdentical, true);
  assert.equal(result.report.repeat.fontSha256Identical, true);
  assert.equal(result.report.repeat.glyphIdsIdentical, true);
  assert.equal(result.report.repeat.maskFactsIdentical, true);
  assert.equal(result.report.repeat.checksumIdentical, true);
  assert.equal(result.report.repeat.probesIdentical, true);
  assert.equal(result.report.commands.includes("node scripts/text-real-font-ink/run.mjs"), true);
  assertValidReport(result.report, { verifyFiles: false });

  assert.deepEqual(mock.calls.map(call => call.invocation), [1, 2]);
  assert.equal(
    mock.calls[0].outDir,
    path.join(root, OUT_DIR, "invocations", "invocation-1"),
  );
  assert.equal(
    mock.calls[1].outDir,
    path.join(root, OUT_DIR, "invocations", "invocation-2"),
  );
  assert.notEqual(mock.calls[0].outDir, mock.calls[1].outDir);
  assert.equal(mock.calls[0].root, root);

  const { outDir } = assertArtifactFilesExist(root, result);
  assert.equal(result.report.invocations.length, 2);
  assert.equal(result.report.invocations[0].index, 1);
  assert.equal(result.report.invocations[1].index, 2);
  for (const entry of result.report.invocations) {
    const probePath = path.join(outDir, entry.probePath);
    assert.ok(fs.existsSync(probePath));
    assert.equal(fs.readFileSync(probePath, "utf8"), probeText(entry.probe));
    assert.equal(entry.probeSha256, sha256Text(fs.readFileSync(probePath, "utf8")));
  }
});

test("runner accepts honest skipped invocations with null observation facts", t => {
  const root = tempRoot(t);
  const entries = [
    { probe: makeSkippedProbe(), log: "invocation 1 skipped\n" },
    { probe: makeSkippedProbe(), log: "invocation 2 skipped\n" },
  ];
  const mock = mockProbe(entries);
  const result = run(root, mock.executeProbe);

  assert.equal(result.exitCode, 0);
  assert.equal(result.report.status, "skipped");
  assert.ok(result.report.reason.startsWith("SKIP:"));
  assert.equal(result.report.boundary, SKIP_BOUNDARY);
  assert.equal(result.report.observation, null);
  assert.equal(result.report.repeat, null);
  assert.equal(result.report.invocations[0].probe.status, "skipped");
  assertValidReport(result.report, { verifyFiles: false });
  assert.deepEqual(mock.calls.map(call => call.invocation), [1, 2]);
  assertArtifactFilesExist(root, result);
});

test("runner exits nonzero and writes a failed report when both probes fail", t => {
  const root = tempRoot(t);
  const probe = makeFailedProbe();
  const mock = mockProbe([
    { probe, exitCode: 1, log: "invocation 1 failed\n" },
    { probe, exitCode: 1, log: "invocation 2 failed\n" },
  ]);
  const result = run(root, mock.executeProbe);

  assert.equal(result.exitCode, 1);
  assert.equal(result.report.status, "failed");
  assert.ok(result.report.reason.startsWith("failed:"));
  assert.equal(result.report.boundary, PASS_BOUNDARY);
  assert.equal(result.report.observation, null);
  assert.equal(result.report.repeat, null);
  assert.deepEqual(result.report.invocations.map(entry => entry.exitCode), [1, 1]);
  assert.throws(
    () => assertValidReport(result.report, { verifyFiles: false }),
    /failed report is not accepted as evidence/,
  );
  assertArtifactFilesExist(root, result);
});

test("runner fails closed on a repeated checksum or mask-facts mismatch", t => {
  const root = tempRoot(t);
  const secondProbe = makePassedProbe({
    observation: defaultObservation({
      mask: makeMask([0, 254, 128, 0, 64, 0], 3, 2, 0, 1),
    }),
  });
  const mock = mockProbe([
    { probe: makePassedProbe(), log: "invocation 1 passed\n" },
    { probe: secondProbe, log: "invocation 2 passed with different mask\n" },
  ]);
  const result = run(root, mock.executeProbe);

  assert.equal(result.exitCode, 1);
  assert.equal(result.report.status, "failed");
  assert.equal(result.report.observation, null);
  assert.equal(result.report.repeat, null);
  assert.match(result.report.reason, /repeat mismatch in/);
  assert.match(result.report.reason, /maskFactsIdentical/);
  assert.match(result.report.reason, /checksumIdentical/);
  assert.deepEqual(result.report.invocations.map(entry => entry.exitCode), [0, 0]);
  assertArtifactFilesExist(root, result);
});

test("runner fails closed when one invocation passes and the other skips", t => {
  const root = tempRoot(t);
  const mock = mockProbe([
    { probe: makePassedProbe() },
    { probe: makeSkippedProbe() },
  ]);
  const result = run(root, mock.executeProbe);

  assert.equal(result.exitCode, 1);
  assert.equal(result.report.status, "failed");
  assert.match(result.report.reason, /repeat status mismatch/);
  assert.match(result.report.reason, /invocation 1=passed, invocation 2=skipped/);
  assertArtifactFilesExist(root, result);
});

test("runner fails closed on malformed probe JSON", t => {
  const root = tempRoot(t);
  const mock = mockProbe([
    { reportText: "{ not valid json\n", exitCode: 0, log: "invocation 1 bad JSON\n" },
    { probe: makePassedProbe(), exitCode: 0, log: "invocation 2 valid\n" },
  ]);
  const result = run(root, mock.executeProbe);

  assert.equal(result.exitCode, 1);
  assert.equal(result.report.status, "failed");
  assert.match(result.report.reason, /probe JSON is malformed/);
  assert.equal(result.report.invocations[0].probe, null);
  assert.ok(result.report.invocations[0].probePath.endsWith("invocation-1/probe.json"));
  assert.equal(result.report.invocations[1].probe.status, "passed");
  assertArtifactFilesExist(root, result);
  const badProbePath = path.join(root, OUT_DIR, result.report.invocations[0].probePath);
  assert.equal(fs.readFileSync(badProbePath, "utf8"), "{ not valid json\n");
});

test("runner fails closed when a probe invocation produces no probe.json", t => {
  const root = tempRoot(t);
  const mock = mockProbe([
    { exitCode: 0, log: "invocation 1 produced nothing\n" },
    { exitCode: 0, log: "invocation 2 produced nothing\n" },
  ]);
  const result = run(root, mock.executeProbe);

  assert.equal(result.exitCode, 1);
  assert.equal(result.report.status, "failed");
  assert.match(result.report.reason, /probe invocation produced no probe\.json/);
  assert.equal(result.report.invocations[0].probePath, null);
  assert.equal(result.report.invocations[0].probe, null);
  assertArtifactFilesExist(root, result);
});

test("runner fails closed when invocation exit code disagrees with probe status", t => {
  const passedWithBadExit = mockProbe([
    { probe: makePassedProbe(), exitCode: 1, log: "invocation 1 wrong exit\n" },
    { probe: makePassedProbe(), exitCode: 0, log: "invocation 2 correct exit\n" },
  ]);
  const passedResult = run(tempRoot(t), passedWithBadExit.executeProbe);
  assert.equal(passedResult.exitCode, 1);
  assert.equal(passedResult.report.status, "failed");
  assert.match(passedResult.report.reason, /reported passed with exitCode 1/);

  const skippedWithBadExit = mockProbe([
    { probe: makeSkippedProbe(), exitCode: 0 },
    { probe: makeSkippedProbe(), exitCode: 1 },
  ]);
  const skippedResult = run(tempRoot(t), skippedWithBadExit.executeProbe);
  assert.equal(skippedResult.exitCode, 1);
  assert.equal(skippedResult.report.status, "failed");
  assert.match(skippedResult.report.reason, /reported skipped with exitCode 1/);
});

test("runner validates host-local font bytes and SHA when verifyFiles is enabled", t => {
  const root = tempRoot(t);
  const fontPath = path.join(root, "font.ttf");
  const fontBytes = Buffer.from("local synthetic TrueType bytes", "utf8");
  fs.writeFileSync(fontPath, fontBytes);
  const sha256 = crypto
    .createHash("sha256")
    .update(fontBytes)
    .digest("hex");
  const probe = makePassedProbe({
    observation: defaultObservation({
      font: {
        path: fontPath,
        name: "font.ttf",
        bytes: fontBytes.length,
        sha256,
      },
    }),
  });
  const mock = mockProbe([
    { probe, log: "invocation 1 passed\n" },
    { probe, log: "invocation 2 passed\n" },
  ]);
  const result = runTextRealFontInkProof({
    root,
    outDir: OUT_DIR,
    executeProbe: mock.executeProbe,
    verifyFiles: true,
    fontCandidates: { linux: fontPath },
  });
  assert.equal(result.exitCode, 0);
  assert.equal(result.report.status, "passed");
  assertValidReport(result.report, {
    reportPath: result.reportPath,
    verifyFiles: true,
    fontCandidates: { linux: fontPath },
  });
  assertArtifactFilesExist(root, result);
});
