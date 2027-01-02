#!/usr/bin/env node

import assert from "node:assert/strict";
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
  EXPECTED_CASE_COUNT,
  EXPECTED_FIXTURE_CHECKSUM,
  EXPECTED_FIXTURE_SHA256,
  EXPECTED_PROVENANCE,
  EXPECTED_REPORT_KIND,
  EXPECTED_SOURCE,
  ZERO_CLAIMS,
  validateCanonicalOutput,
  validateFixtureText,
  validateReport,
  runConformance,
} from "./run-conformance.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FIXTURE_PATH = path.join(
  ROOT,
  "tests/text_linebreak/linebreak_cases.txt",
);

function canonicalOutput(overrides = {}) {
  const values = {
    kind: EXPECTED_CANONICAL_KIND,
    source: EXPECTED_SOURCE,
    cases: String(EXPECTED_CASE_COUNT),
    passed: String(EXPECTED_CASE_COUNT),
    failed: "0",
    checksum: EXPECTED_FIXTURE_CHECKSUM,
    "provenance.linebreaktest.sha256":
      EXPECTED_PROVENANCE["linebreaktest.sha256"],
    "provenance.linebreak.sha256": EXPECTED_PROVENANCE["linebreak.sha256"],
    "provenance.eastasianwidth.sha256":
      EXPECTED_PROVENANCE["eastasianwidth.sha256"],
    "provenance.derivedgeneralcategory.sha256":
      EXPECTED_PROVENANCE["derivedgeneralcategory.sha256"],
    "provenance.emojidata.sha256": EXPECTED_PROVENANCE["emojidata.sha256"],
    ...overrides,
  };
  return [
    `kind=${values.kind}`,
    `source=${values.source}`,
    `cases=${values.cases}`,
    `passed=${values.passed}`,
    `failed=${values.failed}`,
    `checksum.fnv1a64=${values.checksum}`,
    `provenance.linebreaktest.sha256=${values["provenance.linebreaktest.sha256"]}`,
    `provenance.linebreak.sha256=${values["provenance.linebreak.sha256"]}`,
    `provenance.eastasianwidth.sha256=${values["provenance.eastasianwidth.sha256"]}`,
    `provenance.derivedgeneralcategory.sha256=${values["provenance.derivedgeneralcategory.sha256"]}`,
    `provenance.emojidata.sha256=${values["provenance.emojidata.sha256"]}`,
    "",
  ].join("\n");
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
if (JSON.stringify(args) !== JSON.stringify(["run", "tests/text_linebreak", "--target", "native"])) {
  process.stderr.write("unexpected args\\n");
  process.exit(2);
}
process.stdout.write(${JSON.stringify(output)});
`;
}

function tempDirectory() {
  return mkdtempSync(path.join(tmpdir(), "moui-linebreak-runner-test-"));
}

test("normalized fixture is comment-free, complete, and checksum-pinned", () => {
  const text = readFileSync(FIXTURE_PATH, "utf8");
  const facts = validateFixtureText(text);
  assert.equal(facts.cases, EXPECTED_CASE_COUNT);
  assert.equal(facts.checksum, EXPECTED_FIXTURE_CHECKSUM);
  assert.ok(!text.includes("#"));
});

test("canonical validator accepts the pinned pass record and checks every field", () => {
  const parsed = validateCanonicalOutput(
    canonicalOutput(),
    EXPECTED_FIXTURE_CHECKSUM,
  );
  assert.equal(parsed.cases, EXPECTED_CASE_COUNT);
  assert.equal(parsed.passed, EXPECTED_CASE_COUNT);
  assert.equal(parsed.failed, 0);
  assert.equal(parsed.checksum, EXPECTED_FIXTURE_CHECKSUM);
  assert.deepEqual(parsed.provenance, EXPECTED_PROVENANCE);
});

test("canonical validator rejects counts, checksum, provenance, formatting, and extras", () => {
  const cases = EXPECTED_CASE_COUNT;
  const failures = [
    [canonicalOutput({ cases: String(cases - 1) }), /cases must be 16672/],
    [canonicalOutput({ passed: String(cases - 1) }), /passed must be 16672/],
    [canonicalOutput({ failed: "1" }), /failed must be 0/],
    [canonicalOutput({ checksum: "0000000000000000" }), /checksum does not match/],
    [
      canonicalOutput({
        "provenance.linebreak.sha256": "0".repeat(64),
      }),
      /provenance\.linebreak\.sha256 does not match/,
    ],
    [canonicalOutput() + "claim=full-shaping-parity\n", /11 lines/],
    [canonicalOutput().replace("kind=", "reportKind="), /must begin with kind=/],
    [canonicalOutput().replace(/\n/g, "\r\n"), /LF line endings/],
    [canonicalOutput().slice(0, -1), /end with one newline/],
    [
      canonicalOutput()
        .split("\n")
        .slice(0, -2)
        .join("\n") + "\n",
      /11 lines/,
    ],
  ];
  for (const [output, pattern] of failures) {
    assert.throws(
      () => validateCanonicalOutput(output, EXPECTED_FIXTURE_CHECKSUM),
      pattern,
    );
  }
});

test("runner executes twice, validates fixture identity, and writes deterministic logs", () => {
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
    assert.equal(report.fixture.sha256, EXPECTED_FIXTURE_SHA256);
    assert.equal(report.repeat.stdoutSha256[0], report.repeat.stdoutSha256[1]);
    assert.deepEqual(report.claims, ZERO_CLAIMS);
    assert.deepEqual(validateReport(report), report);
    assert.equal(
      readFileSync(path.join(outDir, "run-1.stdout.txt"), "utf8"),
      readFileSync(path.join(outDir, "run-2.stdout.txt"), "utf8"),
    );
    assert.ok(
      readFileSync(path.join(outDir, "runner.log"), "utf8").includes(
        "status=passed",
      ),
    );
    assert.equal(
      JSON.parse(readFileSync(path.join(outDir, "report.json"), "utf8")).kind,
      EXPECTED_REPORT_KIND,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("runner records a failed report without fabricated counts on nonzero exits", () => {
  const dir = tempDirectory();
  try {
    const moon = fakeMoon(
      dir,
      `${passMoonSource()}process.exitCode = 1;\n`,
      "fail-exit-moon",
    );
    const outDir = path.join(dir, "failed-out");
    const report = runConformance({ moonBin: moon, outDir });
    assert.equal(report.status, "failed");
    assert.equal(report.cases, null);
    assert.equal(report.passed, null);
    assert.equal(report.failed, null);
    assert.equal(report.checksum, null);
    assert.equal(report.claims.fullShapingParity, false);
    assert.match(report.failureReason, /did not exit successfully/);
    assert.ok(existsSync(path.join(outDir, "report.json")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("runner rejects wrong case counts, mismatched checksums, and malformed pass output", () => {
  const scenarios = [
    [canonicalOutput({ cases: "16671" }), /cases must be 16672/],
    [canonicalOutput({ checksum: "1111111111111111" }), /checksum does not match/],
    [canonicalOutput().replace("cases=16672\n", "cases=16672\nextra=1\n"), /11 lines/],
  ];
  for (const [index, [output, pattern]] of scenarios.entries()) {
    const dir = tempDirectory();
    try {
      const moon = fakeMoon(dir, passMoonSource(output), `invalid-moon-${index}`);
      const report = runConformance({
        moonBin: moon,
        outDir: path.join(dir, "out"),
      });
      assert.equal(report.status, "failed");
      assert.match(report.failureReason, pattern);
      assert.equal(report.cases, null);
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
    const second = canonicalOutput({ checksum: "2222222222222222" });
    const moon = fakeMoon(
      dir,
      `#!/usr/bin/env node
import { existsSync, writeFileSync } from "node:fs";
import process from "node:process";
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
    const report = runConformance({
      moonBin: moon,
      outDir: path.join(dir, "out"),
    });
    assert.equal(report.status, "failed");
    assert.match(report.failureReason, /identical canonical case facts/);
    assert.equal(report.repeat.stdoutIdentical, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("report validator rejects fabricated claims, missing provenance, and wrong checksum parity", () => {
  const dir = tempDirectory();
  try {
    const moon = fakeMoon(dir, passMoonSource());
    const report = structuredClone(
      runConformance({
        moonBin: moon,
        outDir: path.join(dir, "out"),
      }),
    );

    const claimed = structuredClone(report);
    claimed.claims.fullShapingParity = true;
    assert.throws(() => validateReport(claimed), /claims/);

    const extraClaim = structuredClone(report);
    extraClaim.claims.fullShapingParityClaim = false;
    assert.throws(() => validateReport(extraClaim), /claim fields/);

    const missingProvenance = structuredClone(report);
    delete missingProvenance.provenance;
    assert.throws(() => validateReport(missingProvenance), /provenance/);

    const mismatchedChecksum = structuredClone(report);
    mismatchedChecksum.fixture.checksum.value = "3333333333333333";
    assert.throws(() => validateReport(mismatchedChecksum), /fixture checksum/);

    const wrongStatus = structuredClone(report);
    wrongStatus.status = "failed";
    assert.throws(() => validateReport(wrongStatus), /reason/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
