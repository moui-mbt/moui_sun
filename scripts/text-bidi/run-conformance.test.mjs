#!/usr/bin/env node

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  chmodSync,
  cpSync,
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
  EXPECTED_BC_CASES,
  EXPECTED_BRACKETS,
  EXPECTED_BT_CASES,
  EXPECTED_CANONICAL_KIND,
  EXPECTED_CHECKSUM,
  EXPECTED_CLASS_CODEPOINTS,
  EXPECTED_CLASS_RANGES,
  EXPECTED_MIRRORS,
  EXPECTED_BN_CODEPOINTS,
  EXPECTED_BN_RANGES,
  EXPECTED_PROVENANCE,
  EXPECTED_PROVENANCE_RECORD,
  EXPECTED_REPORT_KIND,
  EXPECTED_SOURCE,
  runConformance,
  validateArtifactDirectory,
  validateArtifacts,
  validateBCFixtureText,
  validateBTFixtureText,
  validateCanonicalOutput,
  validateClassFixtureText,
  validateFixtureOnDisk,
  validateProvenanceRecord,
  validateReport,
} from "./run-conformance.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CANONICAL_KEY_ORDER = [
  "kind",
  "source",
  "bidi-test.cases",
  "bidi-test.passed",
  "bidi-test.failed",
  ...["level", "removed", "value", "reorder", "base", "class"].map(
    (feature) => `bidi-test.${feature}.mismatch`,
  ),
  "bidi-character-test.cases",
  "bidi-character-test.passed",
  "bidi-character-test.failed",
  ...["level", "removed", "value", "reorder", "base", "class"].map(
    (feature) => `bidi-character-test.${feature}.mismatch`,
  ),
  "class-table.codepoints",
  "class-table.matched",
  "class-table.mismatched",
  "class-table.ranges",
  "brackets.rows",
  "mirrors.rows",
  "bn.ranges",
  "bn.codepoints",
  "checksum.fnv1a64",
  "firstFailures",
  ...Object.keys(EXPECTED_PROVENANCE).map(
    (name) => `provenance.${name}.sha256`,
  ),
];

function canonicalOutput(overrides = {}) {
  const values = {
    kind: EXPECTED_CANONICAL_KIND,
    source: EXPECTED_SOURCE,
    "bidi-test.cases": String(EXPECTED_BT_CASES),
    "bidi-test.passed": String(EXPECTED_BT_CASES),
    "bidi-test.failed": "0",
    "bidi-character-test.cases": String(EXPECTED_BC_CASES),
    "bidi-character-test.passed": String(EXPECTED_BC_CASES),
    "bidi-character-test.failed": "0",
    "class-table.codepoints": String(EXPECTED_CLASS_CODEPOINTS),
    "class-table.matched": String(EXPECTED_CLASS_CODEPOINTS),
    "class-table.mismatched": "0",
    "class-table.ranges": String(EXPECTED_CLASS_RANGES),
    "brackets.rows": String(EXPECTED_BRACKETS),
    "mirrors.rows": String(EXPECTED_MIRRORS),
    "bn.ranges": String(EXPECTED_BN_RANGES),
    "bn.codepoints": String(EXPECTED_BN_CODEPOINTS),
    "checksum.fnv1a64": EXPECTED_CHECKSUM,
    firstFailures: "none",
  };
  for (const fixture of ["bidi-test", "bidi-character-test"]) {
    for (const feature of ["level", "removed", "value", "reorder", "base", "class"]) {
      values[`${fixture}.${feature}.mismatch`] = "0";
    }
  }
  for (const [name, digest] of Object.entries(EXPECTED_PROVENANCE)) {
    values[`provenance.${name}.sha256`] = digest;
  }
  Object.assign(values, overrides);
  return `${CANONICAL_KEY_ORDER.map((key) => `${key}=${values[key]}`).join("\n")}\n`;
}

function tempDirectory() {
  return mkdtempSync(path.join(tmpdir(), "moui-text-bidi-runner-test-"));
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function refreshManifest(outDir) {
  const manifestPath = path.join(outDir, "manifest.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  for (const entry of manifest.files) {
    const bytes = readFileSync(path.join(outDir, entry.path));
    entry.bytes = bytes.length;
    entry.sha256 = sha256(bytes);
  }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
}

function fakeMoon(directory, output = canonicalOutput()) {
  const file = path.join(directory, "fake-moon.mjs");
  writeFileSync(
    file,
    `#!/usr/bin/env node
import process from "node:process";
if (process.argv.slice(2).join(" ") !== "run tests/text_bidi_conformance --target native") {
  process.exit(2);
}
process.stdout.write(${JSON.stringify(output)});
`,
    "utf8",
  );
  chmodSync(file, 0o755);
  return file;
}

test("official compact fixtures and provenance are complete and checksum-pinned", () => {
  const facts = validateFixtureOnDisk(ROOT);
  assert.equal(facts.bt.cases, EXPECTED_BT_CASES);
  assert.equal(facts.bc.cases, EXPECTED_BC_CASES);
  assert.equal(facts.bc.checksum, EXPECTED_CHECKSUM);
  assert.equal(facts.classTable.ranges, EXPECTED_CLASS_RANGES);
  assert.equal(facts.classTable.codepoints, EXPECTED_CLASS_CODEPOINTS);
  assert.equal(facts.classTable.bnRanges, EXPECTED_BN_RANGES);
  assert.equal(facts.classTable.bnCodepoints, EXPECTED_BN_CODEPOINTS);
  validateProvenanceRecord(EXPECTED_PROVENANCE_RECORD);
});

test("derived fixture validators reject truncated, malformed, and wrong-version inputs", () => {
  const bt = readFileSync(
    path.join(ROOT, "tests/text_bidi_conformance/bt_cases.txt"),
    "utf8",
  );
  const bc = readFileSync(
    path.join(ROOT, "tests/text_bidi_conformance/bc_cases.txt"),
    "utf8",
  );
  const ranges = readFileSync(
    path.join(ROOT, "tests/text_bidi_conformance/class_ranges.txt"),
    "utf8",
  );
  assert.throws(
    () => validateBTFixtureText(bt.split("\n").slice(0, -100).join("\n") + "\n"),
    /data lines|section count|expanded cases/,
  );
  assert.throws(
    () => validateBTFixtureText(bt.replace("LRE; 7", "LRE; 8")),
    /invalid bitset/,
  );
  assert.throws(
    () => validateBTFixtureText(`# Unicode-18.0.0\n${bt}`),
    /stripped LF/,
  );
  assert.throws(
    () =>
      validateBCFixtureText(
        `${bc.trimEnd().split("\n").slice(0, -1).join("\n")}\n`,
      ),
    /expected 91707 lines/,
  );
  assert.throws(
    () => validateBCFixtureText(bc.replace(";0;0;", ";3;0;", 1)),
    /bad base/,
  );
  assert.throws(
    () => validateBCFixtureText(bc.replace(/^[0-9A-F]{4}/m, "D800")),
    /invalid Unicode scalar/,
  );
  assert.throws(
    () => validateClassFixtureText(ranges.split("\n").slice(0, -50).join("\n") + "\n"),
    /expected 1239 ranges|cover all/,
  );
  assert.throws(
    () => validateClassFixtureText(ranges.replace("0000 0008 BN", "0000 0008 ZZ")),
    /unknown token/,
  );
});

test("provenance validator rejects wrong Unicode versions and source hashes", () => {
  const wrongVersion = structuredClone(EXPECTED_PROVENANCE_RECORD);
  wrongVersion.unicodeVersion = "18.0.0";
  assert.throws(
    () => validateProvenanceRecord(wrongVersion),
    /pinned official record/,
  );
  const wrongHash = structuredClone(EXPECTED_PROVENANCE_RECORD);
  wrongHash.sources[0].sha256 = "0".repeat(64);
  assert.throws(
    () => validateProvenanceRecord(wrongHash),
    /pinned official record/,
  );
});

test("canonical validator rejects wrong counts, injected failure, and checksum mismatch", () => {
  validateCanonicalOutput(canonicalOutput());
  assert.throws(
    () => validateCanonicalOutput(
      canonicalOutput({ "bidi-test.passed": String(EXPECTED_BT_CASES - 1), "bidi-test.failed": "1" }),
    ),
    /bidi-test.passed must be|failed must be/,
  );
  assert.throws(
    () => validateCanonicalOutput(canonicalOutput({ "bidi-test.failed": "1" })),
    /failed must be 0/,
  );
  assert.throws(
    () => validateCanonicalOutput(canonicalOutput({ "checksum.fnv1a64": "0000000000000000" })),
    /checksum does not match/,
  );
  assert.throws(
    () =>
      validateCanonicalOutput(
        `${canonicalOutput()}FAIL BT #1 base=0\n`,
      ),
    /exactly|begin with/,
  );
  assert.throws(
    () => validateCanonicalOutput(
      canonicalOutput({ "provenance.biditest.sha256": "0".repeat(64) }),
    ),
    /official Unicode 16/,
  );
});

test("runner emits deterministic artifacts and proves repeated executable output", () => {
  const dir = tempDirectory();
  try {
    const moon = fakeMoon(dir);
    const first = path.join(dir, "run-1");
    const second = path.join(dir, "run-2");
    const firstReport = runConformance({ root: ROOT, outDir: first, moonCommand: moon });
    const secondReport = runConformance({ root: ROOT, outDir: second, moonCommand: moon });
    assert.deepEqual(firstReport, secondReport);
    validateReport(firstReport, ROOT);
    validateArtifactDirectory(first, ROOT);
    validateArtifacts([first, second], ROOT);
    assert.equal(
      readFileSync(path.join(first, "run-1.stdout.txt"), "utf8"),
      canonicalOutput(),
    );
    assert.equal(
      readFileSync(path.join(first, "report.json"), "utf8"),
      readFileSync(path.join(second, "report.json"), "utf8"),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("runner refuses non-repeat executable output", () => {
  const dir = tempDirectory();
  try {
    const counterPath = path.join(dir, "counter");
    const moon = path.join(dir, "non-repeat-moon.mjs");
    writeFileSync(
      moon,
      `#!/usr/bin/env node
import { existsSync, writeFileSync } from "node:fs";
import process from "node:process";
import path from "node:path";
const counter = ${JSON.stringify(counterPath)};
const second = existsSync(counter);
writeFileSync(counter, "1\\n");
const output = second
  ? ${JSON.stringify(canonicalOutput({ "bidi-test.failed": "1", "checksum.fnv1a64": "0000000000000000" }))}
  : ${JSON.stringify(canonicalOutput())};
process.stdout.write(output);
`,
      "utf8",
    );
    chmodSync(moon, 0o755);
    assert.throws(
      () => runConformance({ root: ROOT, outDir: path.join(dir, "artifact"), moonCommand: moon }),
      /byte-identical/,
    );
    assert.ok(!existsSync(path.join(dir, "artifact", "report.json")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("artifact validator rejects missing, corrupt, and non-repeat artifacts", () => {
  const dir = tempDirectory();
  try {
    const moon = fakeMoon(dir);
    const good = path.join(dir, "good");
    runConformance({ root: ROOT, outDir: good, moonCommand: moon });
    assert.throws(
      () => validateArtifactDirectory(path.join(dir, "missing"), ROOT),
      /artifact directory is missing/,
    );

    const missingReport = path.join(dir, "missing-report");
    cpSync(good, missingReport, { recursive: true });
    rmSync(path.join(missingReport, "report.json"));
    assert.throws(
      () => validateArtifactDirectory(missingReport, ROOT),
      /artifact file is missing: report\.json|missing/,
    );

    const corruptReport = path.join(dir, "corrupt-report");
    cpSync(good, corruptReport, { recursive: true });
    writeFileSync(path.join(corruptReport, "report.json"), "{not-json\n", "utf8");
    refreshManifest(corruptReport);
    assert.throws(
      () => validateArtifactDirectory(corruptReport, ROOT),
      /report is corrupt/,
    );

    const injectedFailure = path.join(dir, "injected-failure");
    cpSync(good, injectedFailure, { recursive: true });
    writeFileSync(
      path.join(injectedFailure, "run-1.stdout.txt"),
      canonicalOutput({ "bidi-test.failed": "1" }),
      "utf8",
    );
    writeFileSync(
      path.join(injectedFailure, "run-2.stdout.txt"),
      canonicalOutput({ "bidi-test.failed": "1" }),
      "utf8",
    );
    refreshManifest(injectedFailure);
    assert.throws(
      () => validateArtifactDirectory(injectedFailure, ROOT),
      /failed must be 0|repeat stdout|summary/,
    );

    const corruptManifest = path.join(dir, "corrupt-manifest");
    cpSync(good, corruptManifest, { recursive: true });
    writeFileSync(path.join(corruptManifest, "manifest.json"), "[]\n", "utf8");
    assert.throws(
      () => validateArtifactDirectory(corruptManifest, ROOT),
      /manifest must be an object/,
    );

    const nonRepeat = path.join(dir, "non-repeat");
    cpSync(good, nonRepeat, { recursive: true });
    writeFileSync(
      path.join(nonRepeat, "run-2.stdout.txt"),
      `${readFileSync(path.join(nonRepeat, "run-2.stdout.txt"), "utf8")} \n`,
      "utf8",
    );
    refreshManifest(nonRepeat);
    assert.throws(
      () => validateArtifactDirectory(nonRepeat, ROOT),
      /not byte-identical/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
