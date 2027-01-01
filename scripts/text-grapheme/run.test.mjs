import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  OFFICIAL_CASE_COUNT,
  REPORT_KIND,
  SCHEMA_VERSION,
  SOURCE_IDENTITY,
  UNICODE_SOURCES,
  canonicalCasesChecksum,
  parseCanonicalOutput,
} from "./contract.mjs";
import { runConformance } from "./run.mjs";

function canonicalCaseRecords(count = OFFICIAL_CASE_COUNT) {
  return Array.from({ length: count }, (_, index) => ({
    id: `case-${String(index + 1).padStart(4, "0")}`,
    sequence: "0020",
    expected: "0,1",
    observed: "0,1",
  }));
}

function canonicalOutput(overrides = {}) {
  const count = overrides.caseCount ?? OFFICIAL_CASE_COUNT;
  const cases = overrides.cases ?? canonicalCaseRecords(count);
  const checksum =
    overrides.checksumHex ?? canonicalCasesChecksum(cases);
  const sources = overrides.unicodeSources ?? UNICODE_SOURCES;
  const summary = [
    `reportKind=${overrides.reportKind ?? REPORT_KIND}`,
    `schemaVersion=${overrides.schemaVersion ?? SCHEMA_VERSION}`,
    `sourceIdentity=${overrides.sourceIdentity ?? SOURCE_IDENTITY}`,
    `caseCount=${overrides.summaryCaseCount ?? count}`,
    `passed=${overrides.passed ?? count}`,
    `failed=${overrides.failed ?? 0}`,
    `checksumAlgorithm=${overrides.checksumAlgorithm ?? "fnv1a64"}`,
    `checksumHex=${checksum}`,
  ];
  if (overrides.reverseSummary === true) {
    summary.reverse();
  }
  const provenance = sources.map(source =>
    `unicodeSource=name=${source.name}|url=${source.url}|date=${source.date}|lines=${source.lines}|sha256=${source.sha256}`,
  );
  const caseLines = cases.map(caseRecord =>
    `case=${caseRecord.id}|sequence=${caseRecord.sequence}|expected=${caseRecord.expected}|observed=${caseRecord.observed}`,
  );
  return Buffer.from(
    [...(overrides.extraLines ?? []), ...summary, ...provenance, ...caseLines]
      .join("\n") + "\n",
    "utf8",
  );
}

function resultWithOutputs(outputs, exitCode = 0) {
  let run = 0;
  return () => {
    const stdout = outputs[Math.min(run, outputs.length - 1)];
    run += 1;
    return {
      exitCode: typeof exitCode === "function" ? exitCode(run) : exitCode,
      signal: "",
      stdout,
      stderr: Buffer.from("warning: prebuild legacy stdin\n", "utf8"),
    };
  };
}

function temporaryOutDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "text-grapheme-conformance-"));
}

function runWithOutputs(outputs, exitCode = 0) {
  const outDir = temporaryOutDir();
  const report = runConformance({
    outDir,
    execute: resultWithOutputs(outputs, exitCode),
  });
  return { outDir, report };
}

test("accepts canonical official facts and writes deterministic logs and report", () => {
  const output = canonicalOutput();
  const parsed = parseCanonicalOutput(output.toString("utf8"));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.summary.caseCount, 1093);
  assert.equal(parsed.summary.passed, 1093);
  assert.equal(parsed.summary.failed, 0);
  assert.equal(
    parsed.summary.checksumHex,
    canonicalCasesChecksum(canonicalCaseRecords()),
  );

  const { outDir, report } = runWithOutputs([output, output]);
  assert.equal(report.kind, REPORT_KIND);
  assert.equal(report.schemaVersion, SCHEMA_VERSION);
  assert.equal(report.status, "passed");
  assert.equal(report.reason, "");
  assert.equal(report.repeat.attemptedRuns, 2);
  assert.equal(report.repeat.completedPassingRuns, 2);
  assert.equal(report.repeat.byteIdentical, true);
  assert.equal(report.caseCount, 1093);
  assert.equal(report.passed, 1093);
  assert.equal(report.failed, 0);
  assert.equal(
    report.checksumHex,
    canonicalCasesChecksum(canonicalCaseRecords()),
  );
  assert.equal(report.repeat.stdoutSha256, report.runs[0].stdoutSha256);
  assert.equal(report.unicodeSources.length, 4);
  assert.match(report.evidenceBoundary, /text remains partial/);

  const written = JSON.parse(
    fs.readFileSync(path.join(outDir, "report.json"), "utf8"),
  );
  assert.deepEqual(written, report);
  for (const log of report.logs) {
    assert.equal(
      fs.statSync(path.join(outDir, log)).isFile(),
      true,
      `missing log ${log}`,
    );
  }
});

test("rejects a wrong case count without fabricating pass facts", () => {
  const output = canonicalOutput({
    caseCount: OFFICIAL_CASE_COUNT - 1,
  });
  const { report } = runWithOutputs([output, output]);
  assert.equal(report.status, "failed");
  assert.match(report.reason, /caseCount must be the official count 1093/);
  assert.equal(report.caseCount, null);
  assert.equal(report.passed, null);
  assert.equal(report.failed, null);
  assert.equal(report.checksumHex, null);
  assert.equal(report.repeat.completedPassingRuns, 0);
  assert.equal(report.repeat.byteIdentical, true);
});

test("rejects a mismatched checksum", () => {
  const output = canonicalOutput({ checksumHex: "0000000000000000" });
  const { report } = runWithOutputs([output, output]);
  assert.equal(report.status, "failed");
  assert.match(report.reason, /checksum mismatch/);
  assert.equal(report.checksumHex, null);
});

test("rejects malformed lines and unknown fields", () => {
  const malformed = canonicalOutput({ extraLines: ["not-a-key-value-line"] });
  const malformedRun = runWithOutputs([malformed, malformed]);
  assert.equal(malformedRun.report.status, "failed");
  assert.match(malformedRun.report.reason, /missing key=value/);

  const unknown = canonicalOutput({ extraLines: ["unexpectedField=true"] });
  const unknownRun = runWithOutputs([unknown, unknown]);
  assert.equal(unknownRun.report.status, "failed");
  assert.match(unknownRun.report.reason, /unknown field unexpectedField/);
});

test("rejects claim fields as non-canonical output", () => {
  const output = canonicalOutput({
    extraLines: ["icuHarfBuzzParityClaim=true"],
  });
  const { report } = runWithOutputs([output, output]);
  assert.equal(report.status, "failed");
  assert.match(report.reason, /claim field icuHarfBuzzParityClaim/);
});

test("rejects missing source provenance", () => {
  const output = canonicalOutput({
    unicodeSources: UNICODE_SOURCES.slice(0, 3),
  });
  const { report } = runWithOutputs([output, output]);
  assert.equal(report.status, "failed");
  assert.match(report.reason, /missing provenance/);
  assert.equal(report.unicodeSources.length, 0);
});

test("rejects nonzero executable exits even when stdout looks canonical", () => {
  const output = canonicalOutput();
  const { report } = runWithOutputs([output, output], () => 1);
  assert.equal(report.status, "failed");
  assert.match(report.reason, /exited with code 1/);
  assert.equal(report.repeat.completedPassingRuns, 0);
  assert.equal(report.caseCount, null);
});

test("rejects non-byte-identical repeats even when both facts parse", () => {
  const first = canonicalOutput();
  const second = canonicalOutput({ reverseSummary: true });
  assert.equal(parseCanonicalOutput(first.toString("utf8")).ok, true);
  assert.equal(parseCanonicalOutput(second.toString("utf8")).ok, true);
  const { report } = runWithOutputs([first, second]);
  assert.equal(report.status, "failed");
  assert.match(report.reason, /not byte-identical/);
  assert.equal(report.repeat.completedPassingRuns, 2);
  assert.equal(report.repeat.byteIdentical, false);
  assert.equal(report.repeat.stdoutSha256, null);
  assert.equal(report.caseCount, null);
});

test("reports an execution exception as failed instead of passing", () => {
  const outDir = temporaryOutDir();
  const report = runConformance({
    outDir,
    execute: () => {
      throw new Error("moon executable unavailable");
    },
  });
  assert.equal(report.status, "failed");
  assert.match(report.reason, /moon executable unavailable/);
  assert.equal(report.repeat.completedPassingRuns, 0);
  assert.equal(report.repeat.byteIdentical, true);
  assert.equal(report.caseCount, null);
  assert.equal(
    fs.existsSync(path.join(outDir, "report.json")),
    true,
  );
});
