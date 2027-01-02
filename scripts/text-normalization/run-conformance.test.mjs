#!/usr/bin/env node

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  EXPECTED_CANONICAL_KIND,
  EXPECTED_CANONICAL_ORDER_CASES,
  EXPECTED_CASE_COUNT,
  EXPECTED_FIXTURE_CHECKSUM,
  EXPECTED_FIXTURE_PATH,
  EXPECTED_FIXTURE_SHA256,
  EXPECTED_PARTS,
  EXPECTED_PROVENANCE,
  EXPECTED_REPORT_KIND,
  EXPECTED_SOURCE,
  ZERO_CLAIMS,
  runConformance,
  validateArtifactDirectory,
  validateArtifacts,
  validateCanonicalOutput,
  validateFixtureOnDisk,
  validateFixtureText,
  validateProvenanceOnDisk,
  validateReport,
} from "./run-conformance.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FIXTURE_PATH = path.join(ROOT, EXPECTED_FIXTURE_PATH);
const CANONICAL_KEY_ORDER = [
  "kind",
  "source",
  "cases",
  "passed",
  "failed",
  ...Object.keys(EXPECTED_PARTS).flatMap((part) => [
    `${part}.cases`,
    `${part}.passed`,
    `${part}.failed`,
  ]),
  "canonical-order.cases",
  "canonical-order.passed",
  "canonical-order.failed",
  "checksum.fnv1a64",
  "firstFailures",
  "provenance.unicodedata.sha256",
  "provenance.derivednormalizationprops.sha256",
  "provenance.normalizationtest.sha256",
];

function canonicalOutput(overrides = {}) {
  const values = {
    kind: EXPECTED_CANONICAL_KIND,
    source: EXPECTED_SOURCE,
    cases: String(EXPECTED_CASE_COUNT),
    passed: String(EXPECTED_CASE_COUNT),
    failed: "0",
    "checksum.fnv1a64": EXPECTED_FIXTURE_CHECKSUM,
    firstFailures: "none",
    "provenance.unicodedata.sha256": EXPECTED_PROVENANCE["unicodedata.sha256"],
    "provenance.derivednormalizationprops.sha256":
      EXPECTED_PROVENANCE["derivednormalizationprops.sha256"],
    "provenance.normalizationtest.sha256":
      EXPECTED_PROVENANCE["normalizationtest.sha256"],
  };
  for (const part of Object.keys(EXPECTED_PARTS)) {
    values[`${part}.cases`] = String(EXPECTED_PARTS[part]);
    values[`${part}.passed`] = String(EXPECTED_PARTS[part]);
    values[`${part}.failed`] = "0";
  }
  values["canonical-order.cases"] = String(EXPECTED_CANONICAL_ORDER_CASES);
  values["canonical-order.passed"] = String(EXPECTED_CANONICAL_ORDER_CASES);
  values["canonical-order.failed"] = "0";
  for (const [key, value] of Object.entries(overrides)) values[key] = value;
  return `${CANONICAL_KEY_ORDER.map((key) => `${key}=${values[key]}`).join("\n")}\n`;
}

function fakeMoon(directory, source, stem = "fake-moon") {
  const file = path.join(directory, `${stem}.mjs`);
  writeFileSync(file, source, "utf8");
  chmodSync(file, 0o755);
  return file;
}

function passMoonSource(output = canonicalOutput()) {
  return `#!/usr/bin/env node
import process from "node:process";
const args = process.argv.slice(2);
if (JSON.stringify(args) !== JSON.stringify(["run", "tests/text_normalization", "--target", "native"])) {
  process.stderr.write("unexpected args\\n");
  process.exit(2);
}
process.stdout.write(${JSON.stringify(output)});
`;
}

function tempDirectory() {
  return mkdtempSync(path.join(tmpdir(), "moui-normalization-runner-test-"));
}

function updateManifestFiles(outDir, mutate) {
  const manifestPath = path.join(outDir, "manifest.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  mutate(manifest);
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
}

function refreshManifestEntry(outDir, file) {
  const fullPath = path.join(outDir, file);
  updateManifestFiles(outDir, (manifest) => {
    const entry = manifest.files.find((item) => item.path === file);
    assert.ok(entry);
    entry.bytes = readFileSync(fullPath).length;
    entry.sha256 = createHash("sha256").update(readFileSync(fullPath)).digest("hex");
  });
}

test("normalized fixture is comment-free, complete, and checksum-pinned", () => {
  const text = readFileSync(FIXTURE_PATH, "utf8");
  const facts = validateFixtureText(text);
  assert.equal(facts.cases, EXPECTED_CASE_COUNT);
  assert.equal(facts.checksum, EXPECTED_FIXTURE_CHECKSUM);
  assert.equal(facts.canonicalOrderCases, EXPECTED_CANONICAL_ORDER_CASES);
  assert.deepEqual(facts.parts, EXPECTED_PARTS);
  assert.ok(!text.includes("#"));
  const onDisk = validateFixtureOnDisk(ROOT);
  assert.equal(onDisk.sha256, EXPECTED_FIXTURE_SHA256);
  assert.equal(onDisk.checksum, EXPECTED_FIXTURE_CHECKSUM);
});

test("fixture validator rejects malformed, non-scalar, commented, and incomplete fixtures", () => {
  const text = readFileSync(FIXTURE_PATH, "utf8");
  const lines = text.slice(0, -1).split("\n");
  const cases = [
    [
      [
        "schema=2 source=unicode-16.0.0-uax15 cases=19965",
        ...lines.slice(1),
      ].join("\n") + "\n",
      /header does not match/,
    ],
    [
      [lines[0], ...lines.slice(1, -1)].join("\n") + "\n",
      /exactly 19965 cases/,
    ],
    [text.replace("00001 part0 1E0A", "00001 part0 1e0A"), /non-uppercase|malformed|canonical/],
    [text.replace("00001 part0 1E0A", "00001 part0 D800"), /invalid Unicode scalar/],
    [text.replace("00001 part0 1E0A", "00001 part0 00001E0A"), /width|malformed|canonical/],
    [text.replace("00001 part0 1E0A", "00002 part0 1E0A"), /non-contiguous id/],
    [text.replace("00001 part0 1E0A", "00001 part1 1E0A"), /wrong part/],
    [text.replace("00001 part0", "# 00001 part0"), /comments/],
    [
      text.replace(
        "00001 part0 1E0A|1E0A|0044 0307|1E0A|0044 0307",
        "00001 part0 1E0A|1E0A|0044 0307|1E0A",
      ),
      /malformed/,
    ],
  ];
  for (const [fixture, pattern] of cases) {
    assert.throws(() => validateFixtureText(fixture), pattern);
  }
});

test("canonical validator accepts the pinned pass record and checks every field", () => {
  const parsed = validateCanonicalOutput(canonicalOutput(), EXPECTED_FIXTURE_CHECKSUM);
  assert.equal(parsed.kind, EXPECTED_CANONICAL_KIND);
  assert.equal(parsed.cases, EXPECTED_CASE_COUNT);
  assert.equal(parsed.passed, EXPECTED_CASE_COUNT);
  assert.equal(parsed.failed, 0);
  assert.equal(parsed.checksum, EXPECTED_FIXTURE_CHECKSUM);
  assert.deepEqual(parsed.firstFailures, []);
  assert.deepEqual(parsed.provenance, EXPECTED_PROVENANCE);
  assert.equal(parsed.parts.part1.cases, EXPECTED_PARTS.part1);
  assert.equal(parsed.parts.canonicalOrder.cases, EXPECTED_CANONICAL_ORDER_CASES);
});

test("canonical validator rejects counts, parts, checksum, provenance, formatting, and extras", () => {
  const failures = [
    [canonicalOutput({ cases: String(EXPECTED_CASE_COUNT - 1) }), /cases must be 19965/],
    [canonicalOutput({ passed: String(EXPECTED_CASE_COUNT - 1) }), /passed must be 19965/],
    [canonicalOutput({ failed: "1" }), /failed must be 0/],
    [canonicalOutput({ "part1.cases": "17084" }), /part1\.cases must be 17085/],
    [canonicalOutput({ "canonical-order.cases": "1867" }), /canonical-order\.cases/],
    [canonicalOutput({ firstFailures: "00003" }), /firstFailures must be none/],
    [canonicalOutput({ "checksum.fnv1a64": "0000000000000000" }), /checksum does not match/],
    [
      canonicalOutput({ "provenance.normalizationtest.sha256": "0".repeat(64) }),
      /provenance\.normalizationtest\.sha256 does not match/,
    ],
    [canonicalOutput() + "claim=shaping-parity\n", /31 lines/],
    [canonicalOutput().replace("kind=", "reportKind="), /must begin with kind=/],
    [canonicalOutput().replace(/\n/g, "\r\n"), /LF line endings/],
    [canonicalOutput().slice(0, -1), /end with one newline/],
    [
      canonicalOutput()
        .split("\n")
        .slice(0, -2)
        .join("\n") + "\n",
      /31 lines/,
    ],
  ];
  for (const [output, pattern] of failures) {
    assert.throws(() => validateCanonicalOutput(output, EXPECTED_FIXTURE_CHECKSUM), pattern);
  }
  assert.throws(
    () => validateCanonicalOutput(canonicalOutput(), "0000000000000000"),
    /independently computed fixture checksum/,
  );
});

test("generated provenance and fixture identity validate on disk", () => {
  const provenance = validateProvenanceOnDisk(ROOT);
  assert.equal(provenance.unicodeVersion, "16.0.0");
  assert.equal(provenance.uax15Revision, "tr15-53");
  assert.equal(provenance.officialCases, EXPECTED_CASE_COUNT);
  assert.equal(provenance.sources[0].sha256, EXPECTED_PROVENANCE["unicodedata.sha256"]);
  assert.equal(provenance.outputs[1].sha256, EXPECTED_FIXTURE_SHA256);
});

test("runner executes native command twice, validates fixture identity, and writes manifest evidence", () => {
  const dir = tempDirectory();
  try {
    const moon = fakeMoon(dir, passMoonSource());
    const outDir = path.join(dir, "out");
    const report = runConformance({ moonBin: moon, outDir });
    assert.equal(report.status, "passed");
    assert.equal(report.kind, EXPECTED_REPORT_KIND);
    assert.equal(report.cases, EXPECTED_CASE_COUNT);
    assert.equal(report.passed, EXPECTED_CASE_COUNT);
    assert.equal(report.failed, 0);
    assert.equal(report.checksum.value, EXPECTED_FIXTURE_CHECKSUM);
    assert.equal(report.fixture.sha256, EXPECTED_FIXTURE_SHA256);
    assert.equal(report.repeat.runs, 2);
    assert.equal(report.repeat.stdoutIdentical, true);
    assert.equal(report.repeat.caseFactsIdentical, true);
    assert.equal(report.repeat.checksumsIdentical, true);
    assert.equal(report.repeat.stdoutSha256[0], report.repeat.stdoutSha256[1]);
    assert.deepEqual(report.claims, ZERO_CLAIMS);
    assert.deepEqual(report.firstFailures, []);
    assert.deepEqual(validateReport(report), report);
    assert.equal(
      readFileSync(path.join(outDir, "run-1.stdout.txt"), "utf8"),
      readFileSync(path.join(outDir, "run-2.stdout.txt"), "utf8"),
    );
    assert.ok(
      readFileSync(path.join(outDir, "runner.log"), "utf8").includes(
        "command=moon run tests/text_normalization --target native\n",
      ),
    );
    const manifest = JSON.parse(readFileSync(path.join(outDir, "manifest.json"), "utf8"));
    assert.equal(manifest.kind, "moui-sun-text-normalization-artifact-manifest");
    assert.deepEqual(
      manifest.files.map((entry) => entry.path),
      ["report.json", "run-1.stdout.txt", "run-2.stdout.txt", "runner.log"],
    );
    for (const entry of manifest.files) {
      const fullPath = path.join(outDir, entry.path);
      assert.equal(entry.bytes, readFileSync(fullPath).length);
      assert.equal(
        entry.sha256,
        createHash("sha256").update(readFileSync(fullPath)).digest("hex"),
      );
    }
    const verified = validateArtifactDirectory(outDir, ROOT);
    assert.equal(verified.report.status, "passed");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("runner records failed reports without fabricated counts on nonzero exit", () => {
  const dir = tempDirectory();
  try {
    const moon = fakeMoon(dir, `${passMoonSource()}process.exitCode = 1;\n`, "fail-exit-moon");
    const outDir = path.join(dir, "failed-out");
    const report = runConformance({ moonBin: moon, outDir });
    assert.equal(report.status, "failed");
    assert.equal(report.cases, null);
    assert.equal(report.passed, null);
    assert.equal(report.failed, null);
    assert.equal(report.parts, null);
    assert.equal(report.checksum, null);
    assert.equal(report.fixture, null);
    assert.equal(report.repeat.caseFactsIdentical, false);
    assert.equal(report.repeat.checksumsIdentical, false);
    assert.match(report.failureReason, /did not exit successfully/);
    assert.ok(existsSync(path.join(outDir, "report.json")));
    assert.ok(existsSync(path.join(outDir, "manifest.json")));
    assert.equal(validateArtifactDirectory(outDir, ROOT).report.status, "failed");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("runner rejects wrong counts, part totals, checksum mismatches, and malformed pass output", () => {
  const scenarios = [
    [canonicalOutput({ cases: "19964" }), /cases must be 19965/],
    [canonicalOutput({ "part2.cases": "1867" }), /part2\.cases must be 1868/],
    [canonicalOutput({ "checksum.fnv1a64": "1111111111111111" }), /checksum does not match/],
    [
      canonicalOutput().replace("cases=19965\n", "cases=19965\nextra=1\n"),
      /31 lines/,
    ],
  ];
  for (const [index, [output, pattern]] of scenarios.entries()) {
    const dir = tempDirectory();
    try {
      const moon = fakeMoon(dir, passMoonSource(output), `invalid-moon-${index}`);
      const report = runConformance({ moonBin: moon, outDir: path.join(dir, "out") });
      assert.equal(report.status, "failed");
      assert.match(report.failureReason, pattern);
      assert.equal(report.cases, null);
      assert.equal(report.passed, null);
      assert.equal(report.failed, null);
      assert.equal(report.parts, null);
      assert.equal(report.checksum, null);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("runner rejects differing case facts and checksums across the two runs", () => {
  const dir = tempDirectory();
  try {
    const marker = path.join(dir, "second-run.marker");
    const first = canonicalOutput();
    const second = canonicalOutput({ "checksum.fnv1a64": "2222222222222222" });
    const moon = fakeMoon(
      dir,
      `#!/usr/bin/env node
import { existsSync, writeFileSync } from "node:fs";
const marker = ${JSON.stringify(marker)};
if (existsSync(marker)) {
  process.stdout.write(${JSON.stringify(second)});
} else {
  writeFileSync(marker, "1");
  process.stdout.write(${JSON.stringify(first)});
}
`,
      "repeat-moon",
    );
    const report = runConformance({ moonBin: moon, outDir: path.join(dir, "out") });
    assert.equal(report.status, "failed");
    assert.match(report.failureReason, /identical canonical case facts/);
    assert.equal(report.repeat.stdoutIdentical, false);
    assert.equal(report.cases, null);
    assert.equal(report.checksum, null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("runner records first failing identities without case totals", () => {
  const dir = tempDirectory();
  try {
    const failingOutput = [
      "FAIL case=00003 part=part0 reason=nfc.c1 expected=1E0C 0307 observed=0044 0323 0307",
      "FAIL case=00004 part=part0 reason=nfd.c1 expected=0044 0323 0307 observed=0044 0307 0323",
      "FAILED cases=19965 passed=19963 failed=2 firstFailures=00003,00004",
      "",
    ].join("\n");
    const moon = fakeMoon(dir, `${passMoonSource(failingOutput)}process.exitCode = 1;\n`, "fail-cases-moon");
    const outDir = path.join(dir, "fail-cases-out");
    const report = runConformance({ moonBin: moon, outDir });
    assert.equal(report.status, "failed");
    assert.deepEqual(report.firstFailures, ["00003", "00004"]);
    assert.equal(report.cases, null);
    assert.equal(report.passed, null);
    assert.equal(report.failed, null);
    assert.equal(validateArtifactDirectory(outDir, ROOT).report.firstFailures.length, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("missing toolchain fails closed instead of fabricating a skipped pass", () => {
  const dir = tempDirectory();
  try {
    const report = runConformance({
      moonBin: path.join(dir, "missing-moon"),
      outDir: path.join(dir, "missing-tool-out"),
    });
    assert.equal(report.status, "failed");
    assert.equal(report.cases, null);
    assert.equal(report.passed, null);
    assert.equal(report.failed, null);
    assert.equal(report.parts, null);
    assert.equal(report.checksum, null);
    assert.match(report.failureReason, /did not exit successfully/);
    assert.equal(report.repeat.runs, 2);
    assert.equal(report.repeat.stdoutSha256.length, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("report validator rejects fabricated counts, fabricated parts, skipped status, and malformed shapes", () => {
  const dir = tempDirectory();
  try {
    const moon = fakeMoon(dir, passMoonSource());
    const report = runConformance({ moonBin: moon, outDir: path.join(dir, "out") });
    const badCases = structuredClone(report);
    badCases.cases = EXPECTED_CASE_COUNT - 1;
    assert.throws(() => validateReport(badCases), /case count does not match/);
    const badPassed = structuredClone(report);
    badPassed.passed = EXPECTED_CASE_COUNT - 1;
    assert.throws(() => validateReport(badPassed), /pass count does not match/);
    const badFailed = structuredClone(report);
    badFailed.failed = 1;
    assert.throws(() => validateReport(badFailed), /failure count must be zero/);
    const badParts = structuredClone(report);
    badParts.parts.part3.passed = EXPECTED_PARTS.part3 - 1;
    assert.throws(() => validateReport(badParts), /part totals do not match/);
    const badChecksum = structuredClone(report);
    badChecksum.checksum.value = "0000000000000000";
    assert.throws(() => validateReport(badChecksum), /checksum/);
    const skipped = structuredClone(report);
    skipped.status = "skipped";
    assert.throws(() => validateReport(skipped), /status must be passed or failed/);
    const claimed = structuredClone(report);
    claimed.claims.fullTextShapingParity = true;
    assert.throws(() => validateReport(claimed), /boundary flags set to false/);
    const failedFabricated = structuredClone(report);
    failedFabricated.status = "failed";
    failedFabricated.failureReason = "fabricated";
    failedFabricated.fixture = null;
    assert.throws(() => validateReport(failedFabricated), /must not claim a case count/);
    const extraField = structuredClone(report);
    extraField.extra = true;
    assert.throws(() => validateReport(extraField), /pinned fields/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("artifact validator rejects tampered evidence, malformed manifests, and fabricated report facts", () => {
  const dir = tempDirectory();
  try {
    const moon = fakeMoon(dir, passMoonSource());
    const outDir = path.join(dir, "artifact");
    runConformance({ moonBin: moon, outDir });

    const tamperedStdout = path.join(outDir, "run-1.stdout.txt");
    writeFileSync(
      tamperedStdout,
      readFileSync(tamperedStdout, "utf8").replace("passed=19965", "passed=19964"),
      "utf8",
    );
    assert.throws(() => validateArtifactDirectory(outDir, ROOT), /SHA-256 mismatch/);

    const cleanOut = path.join(dir, "clean");
    runConformance({ moonBin: moon, outDir: cleanOut });
    const reportPath = path.join(cleanOut, "report.json");
    const report = JSON.parse(readFileSync(reportPath, "utf8"));
    report.cases = EXPECTED_CASE_COUNT - 1;
    writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
    refreshManifestEntry(cleanOut, "report.json");
    assert.throws(() => validateArtifactDirectory(cleanOut, ROOT), /case count does not match/);

    const manifestPath = path.join(cleanOut, "manifest.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    manifest.files[0].bytes = manifest.files[0].bytes + 1;
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
    assert.throws(() => validateArtifactDirectory(cleanOut, ROOT), /size mismatch/);

    const malformedOut = path.join(dir, "malformed");
    runConformance({ moonBin: moon, outDir: malformedOut });
    const malformedReportPath = path.join(malformedOut, "report.json");
    writeFileSync(malformedReportPath, "{not json}\n", "utf8");
    refreshManifestEntry(malformedOut, "report.json");
    assert.throws(() => validateArtifactDirectory(malformedOut, ROOT), /malformed report/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("repeat artifact validator requires byte-identical stdout, reports, logs, and manifests", () => {
  const dir = tempDirectory();
  try {
    const moon = fakeMoon(dir, passMoonSource());
    const firstOut = path.join(dir, "repeat-1");
    const secondOut = path.join(dir, "repeat-2");
    runConformance({ moonBin: moon, outDir: firstOut });
    runConformance({ moonBin: moon, outDir: secondOut });
    const verified = validateArtifacts([firstOut, secondOut], ROOT);
    assert.equal(verified.length, 2);
    assert.equal(verified[0].report.status, "passed");
    assert.equal(verified[1].report.status, "passed");

    for (const file of [
      "report.json",
      "run-1.stdout.txt",
      "run-2.stdout.txt",
      "runner.log",
      "manifest.json",
    ]) {
      assert.deepEqual(
        readFileSync(path.join(firstOut, file)),
        readFileSync(path.join(secondOut, file)),
      );
    }

    writeFileSync(
      path.join(secondOut, "runner.log"),
      readFileSync(path.join(secondOut, "runner.log"), "utf8").replace(
        "status=passed",
        "status=failed",
      ),
      "utf8",
    );
    assert.throws(() => validateArtifacts([firstOut, secondOut], ROOT), /SHA-256 mismatch/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("repeat artifact directories reject differing successful and failed reports", () => {
  const dir = tempDirectory();
  try {
    const good = fakeMoon(dir, passMoonSource(), "good-moon");
    const bad = fakeMoon(
      dir,
      passMoonSource(canonicalOutput({ "checksum.fnv1a64": "3333333333333333" })),
      "bad-moon",
    );
    const goodOut = path.join(dir, "good-out");
    const badOut = path.join(dir, "bad-out");
    runConformance({ moonBin: good, outDir: goodOut });
    runConformance({ moonBin: bad, outDir: badOut });
    assert.throws(() => validateArtifacts([goodOut, badOut], ROOT), /not byte-identical/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
