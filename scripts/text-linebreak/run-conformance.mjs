#!/usr/bin/env node

// Fail-closed runner for Sun's official Unicode 16.0.0 UAX #14 conformance
// executable. The runner validates the normalized fixture independently,
// executes the native MoonBit executable twice, and refuses to report a pass
// unless both runs emit the complete canonical pass record with the same
// checksum and boundary facts.

import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export const EXPECTED_CASE_COUNT = 16672;
export const EXPECTED_SOURCE = "unicode-16.0.0-uax14";
export const EXPECTED_CANONICAL_KIND = "moui-sun-text-linebreak-conformance";
export const EXPECTED_REPORT_KIND =
  "moui-sun-text-linebreak-conformance-report";
export const EXPECTED_COMMAND = "moon run tests/text_linebreak --target native";
export const EXPECTED_FIXTURE_SHA256 =
  "54bb4e564e51ea4a18f5fce74bbc2d697011f413df0f94d57716b0d325a184a4";
export const EXPECTED_FIXTURE_CHECKSUM = "aedee57cad35ae3d";
export const EXPECTED_PROVENANCE = {
  "linebreaktest.sha256":
    "910759a611a479f37df4f535d2e64d7589be3c5ac5f7491cf1fb4fa4cdb211e9",
  "linebreak.sha256":
    "e97e4259d0d20fab150b9c7b4b28abfae5cd78ca97e7f4ac6ed20d685d5f4a7c",
  "eastasianwidth.sha256":
    "43adc76c0686a42cb370764eb8cfe2b2a45b10b855e5572a2db4a0eecce15d5b",
  "derivedgeneralcategory.sha256":
    "7676ab755a41ef82108460238569e60ad65c191ddafe61b36c6765ec1353f293",
  "emojidata.sha256":
    "f1365a5173eee18e1f98b240cdc492e84a25f1ce7e0c9d1094eb29c41a22696a",
};

export const ZERO_CLAIMS = {
  fullShapingParity: false,
  paragraphLayoutParity: false,
  icuHarfBuzzParity: false,
  graphemeConformance: false,
  physicalDesktopL3: false,
  hardwareGpu: false,
  timing: false,
  presentMs: false,
  quietHost: false,
  competitorParity: false,
  competitorSuperiority: false,
  adr0084GatePass: false,
  promotion: false,
  release: false,
};

const CANONICAL_KEYS = [
  "kind",
  "source",
  "cases",
  "passed",
  "failed",
  "checksum.fnv1a64",
  "provenance.linebreaktest.sha256",
  "provenance.linebreak.sha256",
  "provenance.eastasianwidth.sha256",
  "provenance.derivedgeneralcategory.sha256",
  "provenance.emojidata.sha256",
];

const EXPECTED_OUTPUTS = [
  {
    path: "moui_sun/text/linebreak_tables.mbt",
    sha256: "23412beccae8d029aec51f81db629c9ce46d46e1cc19d0d6fe7988c3d4245913",
  },
  {
    path: "tests/text_linebreak/linebreak_cases.txt",
    sha256: "54bb4e564e51ea4a18f5fce74bbc2d697011f413df0f94d57716b0d325a184a4",
  },
  {
    path: "tests/text_linebreak/linebreak_cases.mbt",
    sha256: "7cce8f1e5d1a1778a365c9634f0c3f0903069c06b87179b57867af5abcfea138",
  },
];

const EXPECTED_SOURCES = [
  {
    name: "LineBreakTest.txt",
    url: "https://www.unicode.org/Public/16.0.0/ucd/auxiliary/LineBreakTest.txt",
    sha256: EXPECTED_PROVENANCE["linebreaktest.sha256"],
    lines: 16700,
    date: "2024-07-05",
    purpose: "official UAX #14 conformance cases",
  },
  {
    name: "LineBreak.txt",
    url: "https://www.unicode.org/Public/16.0.0/ucd/LineBreak.txt",
    sha256: EXPECTED_PROVENANCE["linebreak.sha256"],
    lines: 3670,
    date: "2024-07-29",
    purpose: "official Line_Break property ranges",
  },
  {
    name: "EastAsianWidth.txt",
    url: "https://www.unicode.org/Public/16.0.0/ucd/EastAsianWidth.txt",
    sha256: EXPECTED_PROVENANCE["eastasianwidth.sha256"],
    lines: 2686,
    date: "2024-04-30",
    purpose: "East_Asian_Width F/W/H ranges used by LB19a/LB21a/LB30",
  },
  {
    name: "DerivedGeneralCategory.txt",
    url: "https://www.unicode.org/Public/16.0.0/ucd/extracted/DerivedGeneralCategory.txt",
    sha256: EXPECTED_PROVENANCE["derivedgeneralcategory.sha256"],
    lines: 4323,
    date: "2024-04-30",
    purpose: "General_Category Mn/Mc/Pi/Pf/Cn used by LB1/LB15/LB19/LB30b",
  },
  {
    name: "emoji-data.txt",
    url: "https://www.unicode.org/Public/16.0.0/ucd/emoji/emoji-data.txt",
    sha256: EXPECTED_PROVENANCE["emojidata.sha256"],
    lines: 1340,
    date: "2024-05-01",
    purpose: "Extended_Pictographic ranges used by LB30b",
  },
];

const EXPECTED_CLASS_CODES = [
  "AI", "AK", "AL", "AP", "AS", "B2", "BA", "BB", "BK", "CB", "CJ", "CL",
  "CM", "CP", "CR", "EB", "EM", "EX", "GL", "H2", "H3", "HL", "HY", "ID",
  "IN", "IS", "JL", "JT", "JV", "LF", "NL", "NS", "NU", "OP", "PO", "PR",
  "QU", "RI", "SA", "SG", "SP", "SY", "VF", "VI", "WJ", "XX", "ZW", "ZWJ",
];

const EXPECTED_TABLE_STATS = {
  lineBreakRanges: 2898,
  eastAsianFwhRanges: 128,
  mnMcRanges: 324,
  piRanges: 11,
  pfRanges: 10,
  extPictCnRanges: 35,
};

function require(condition, message) {
  if (!condition) throw new Error(message);
}

function nonEmptyString(value) {
  return typeof value === "string" && value.length > 0;
}

function sha256(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function sha256File(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

function canonicalJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(",")}}`;
  }
  if (
    typeof value === "boolean" ||
    typeof value === "string" ||
    value === null
  ) {
    return JSON.stringify(value);
  }
  require(
    typeof value === "number" && Number.isFinite(value),
    "cannot canonicalize non-finite value",
  );
  return JSON.stringify(value);
}

function fnv1a64Bytes(value) {
  let hash = 0xcbf29ce484222325n;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= BigInt(value[index]);
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return hash;
}

function fnvHex(value) {
  return value.toString(16).padStart(16, "0");
}

function exactPlainObject(actual, expected, label) {
  require(
    actual && typeof actual === "object" && !Array.isArray(actual),
    `${label} must be an object`,
  );
  const actualKeys = Object.keys(actual).sort();
  const expectedKeys = Object.keys(expected).sort();
  require(
    JSON.stringify(actualKeys) === JSON.stringify(expectedKeys),
    `${label} must contain only the pinned fields`,
  );
  for (const key of expectedKeys) {
    require(
      JSON.stringify(actual[key]) === JSON.stringify(expected[key]),
      `${label}.${key} must equal the pinned value`,
    );
  }
}

export function validateFixtureText(text) {
  require(typeof text === "string", "fixture must be text");
  require(text.endsWith("\n"), "fixture must end with one newline");
  require(!text.includes("\r"), "fixture must use LF line endings");
  require(!/#/.test(text), "fixture must not contain comments");
  const lines = text.slice(0, -1).split("\n");
  require(lines.length > 1, "fixture has no cases");
  require(
    lines[0] ===
      `schema=1 source=${EXPECTED_SOURCE} cases=${EXPECTED_CASE_COUNT}`,
    "fixture header does not match the official normalized schema",
  );
  require(
    lines.length - 1 === EXPECTED_CASE_COUNT,
    `fixture must contain exactly ${EXPECTED_CASE_COUNT} cases`,
  );

  for (let index = 1; index < lines.length; index += 1) {
    const line = lines[index];
    const match = /^(\d{5}) ([0-9A-F,]+) ([01]+)$/.exec(line);
    require(match, `fixture case line ${index} is malformed`);
    const id = String(index).padStart(5, "0");
    require(match[1] === id, `fixture case line ${index} has non-contiguous id`);
    const sequence = match[2];
    const bits = match[3];
    const codepoints = sequence.split(",");
    require(codepoints.length > 0, `fixture case ${id} has no codepoints`);
    for (const token of codepoints) {
      require(
        /^[0-9A-F]{4,6}$/.test(token),
        `fixture case ${id} has a malformed codepoint`,
      );
      const cp = Number.parseInt(token, 16);
      require(
        cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff),
        `fixture case ${id} has an invalid Unicode scalar`,
      );
    }
    require(
      bits.length === codepoints.length + 1,
      `fixture case ${id} has the wrong boundary count`,
    );
    require(bits[0] === "0", `fixture case ${id} breaks at start of text`);
    require(
      bits[bits.length - 1] === "1",
      `fixture case ${id} does not break at end of text`,
    );
  }
  return {
    cases: EXPECTED_CASE_COUNT,
    checksum: fixtureChecksumFromLines(lines.slice(1)),
  };
}

function fixtureChecksumFromLines(lines) {
  let checksum = 0xcbf29ce484222325n;
  for (const line of lines) {
    const [id, sequence, bits] = line.split(" ");
    const bytes = Buffer.from(`${id}|${sequence}|${bits}|${bits}\n`, "utf8");
    for (let index = 0; index < bytes.length; index += 1) {
      checksum ^= BigInt(bytes[index]);
      checksum = (checksum * 0x100000001b3n) & 0xffffffffffffffffn;
    }
  }
  return fnvHex(checksum);
}

export function computeFixtureChecksum(text) {
  const validated = validateFixtureText(text);
  const lines = text.slice(0, -1).split("\n").slice(1);
  const checksum = fixtureChecksumFromLines(lines);
  require(checksum === validated.checksum, "internal fixture checksum mismatch");
  return checksum;
}

export function validateCanonicalOutput(stdout, expectedChecksum) {
  require(typeof stdout === "string", "executable stdout must be text");
  require(stdout.endsWith("\n"), "canonical stdout must end with one newline");
  require(!stdout.includes("\r"), "canonical stdout must use LF line endings");
  const lines = stdout.slice(0, -1).split("\n");
  require(
    lines.length === CANONICAL_KEYS.length,
    `canonical stdout must contain exactly ${CANONICAL_KEYS.length} lines`,
  );
  const values = {};
  for (let index = 0; index < CANONICAL_KEYS.length; index += 1) {
    const key = CANONICAL_KEYS[index];
    const line = lines[index];
    require(
      line.startsWith(`${key}=`),
      `canonical stdout line ${index + 1} must begin with ${key}=`,
    );
    const value = line.slice(key.length + 1);
    require(nonEmptyString(value), `canonical field ${key} is empty`);
    values[key] = value;
  }

  require(
    values.kind === EXPECTED_CANONICAL_KIND,
    "canonical report kind does not match",
  );
  require(values.source === EXPECTED_SOURCE, "canonical source does not match");
  require(
    /^\d+$/.test(values.cases) &&
      Number(values.cases) === EXPECTED_CASE_COUNT,
    `canonical cases must be ${EXPECTED_CASE_COUNT}`,
  );
  require(
    /^\d+$/.test(values.passed) &&
      Number(values.passed) === EXPECTED_CASE_COUNT,
    `canonical passed must be ${EXPECTED_CASE_COUNT}`,
  );
  require(
    /^\d+$/.test(values.failed) && Number(values.failed) === 0,
    "canonical failed must be 0",
  );
  require(
    /^[0-9a-f]{16}$/.test(values["checksum.fnv1a64"]),
    "canonical checksum must be 16 lowercase hexadecimal digits",
  );
  require(
    values["checksum.fnv1a64"] === expectedChecksum,
    "canonical checksum does not match the independently computed fixture checksum",
  );
  for (const [suffix, expected] of Object.entries(EXPECTED_PROVENANCE)) {
    require(
      values[`provenance.${suffix}`] === expected,
      `canonical provenance.${suffix} does not match the pinned official SHA-256`,
    );
  }

  return {
    kind: values.kind,
    source: values.source,
    cases: Number(values.cases),
    passed: Number(values.passed),
    failed: Number(values.failed),
    checksum: values["checksum.fnv1a64"],
    provenance: { ...EXPECTED_PROVENANCE },
  };
}

function validateProvenanceRecord(provenance) {
  require(
    provenance && typeof provenance === "object" && !Array.isArray(provenance),
    "missing generated Unicode provenance",
  );
  require(
    provenance.generator === "node scripts/text-linebreak/generate.mjs",
    "provenance generator does not match",
  );
  require(provenance.unicodeVersion === "16.0.0", "Unicode version is not 16.0.0");
  require(provenance.uax14Revision === "tr14-53", "UAX #14 revision is not tr14-53");
  require(
    provenance.officialCases === EXPECTED_CASE_COUNT,
    `provenance officialCases must be ${EXPECTED_CASE_COUNT}`,
  );
  require(
    JSON.stringify(provenance.sources) === JSON.stringify(EXPECTED_SOURCES),
    "provenance sources do not match the pinned official Unicode sources",
  );
  require(
    JSON.stringify(provenance.outputs) === JSON.stringify(EXPECTED_OUTPUTS),
    "provenance generated output hashes do not match",
  );
  require(
    JSON.stringify(provenance.tableStats) === JSON.stringify(EXPECTED_TABLE_STATS),
    "provenance generated table stats do not match",
  );
  require(
    JSON.stringify(provenance.classCodes) === JSON.stringify(EXPECTED_CLASS_CODES),
    "provenance classCodes do not match the official 48 classes",
  );
}

export function validateProvenanceOnDisk(root = ROOT) {
  const file = path.join(root, "scripts/text-linebreak/unicode-provenance.json");
  require(existsSync(file), "missing generated Unicode provenance file");
  let provenance;
  try {
    provenance = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`malformed generated Unicode provenance: ${error.message}`);
  }
  validateProvenanceRecord(provenance);
  for (const output of EXPECTED_OUTPUTS) {
    const outputFile = path.join(root, output.path);
    require(existsSync(outputFile), `generated output is missing: ${output.path}`);
    require(
      sha256File(outputFile) === output.sha256,
      `generated output hash does not match provenance: ${output.path}`,
    );
  }
  return provenance;
}

const REPORT_TOP_KEYS = [
  "schemaVersion",
  "kind",
  "status",
  "source",
  "cases",
  "passed",
  "failed",
  "checksum",
  "provenance",
  "fixture",
  "repeat",
  "claims",
  "logs",
  "failureReason",
];

export function validateReport(report) {
  require(
    report && Object.hasOwn(report, "provenance"),
    "report.provenance is required",
  );
  exactPlainObject(
    report,
    Object.fromEntries(REPORT_TOP_KEYS.map((key) => [key, report?.[key]])),
    "report",
  );
  require(report.schemaVersion === 1, "report.schemaVersion must be 1");
  require(report.kind === EXPECTED_REPORT_KIND, "report.kind does not match");
  require(report.source === EXPECTED_SOURCE, "report.source does not match");
  require(
    report.status === "passed" || report.status === "failed",
    "report.status must be passed or failed",
  );
  require(
    report.claims &&
      typeof report.claims === "object" &&
      !Array.isArray(report.claims),
    "report claims must be an object",
  );
  require(
    Object.keys(report.claims).every((key) => key in ZERO_CLAIMS),
    "report claims must not contain unexpected claim fields",
  );
  require(
    Object.keys(report.claims).length === Object.keys(ZERO_CLAIMS).length &&
      Object.keys(report.claims).every((key) => report.claims[key] === false),
    "report claims must contain all fixed boundary flags set to false",
  );
  require(
    JSON.stringify(report.logs) ===
      JSON.stringify({
        run1: "run-1.stdout.txt",
        run2: "run-2.stdout.txt",
        runner: "runner.log",
      }),
    "report.logs must exactly name the deterministic stdout and runner logs",
  );
  require(
    report.repeat && typeof report.repeat === "object",
    "missing repeat evidence",
  );

  if (report.status === "failed") {
    require(nonEmptyString(report.failureReason), "failed report needs a reason");
    require(
      report.provenance === null ||
        (report.provenance && typeof report.provenance === "object"),
      "failed report provenance must be null or an evidence object",
    );
    if (report.provenance !== null) {
      validateProvenanceRecord(report.provenance);
    }
    require(report.cases === null, "failed report must not claim a case count");
    require(report.passed === null, "failed report must not claim a pass count");
    require(report.failed === null, "failed report must not claim a failure count");
    require(report.checksum === null, "failed report must not claim a checksum");
    require(report.fixture === null, "failed report must not claim fixture verdict");
    require(
      JSON.stringify(Object.keys(report.repeat).sort()) ===
        JSON.stringify(
          [
            "caseFactsIdentical",
            "checksumsIdentical",
            "runs",
            "stdoutIdentical",
            "stdoutSha256",
          ].sort(),
        ),
      "failed report repeat fields are invalid",
    );
    require(
      report.repeat.runs === 2 &&
        typeof report.repeat.stdoutIdentical === "boolean" &&
        report.repeat.caseFactsIdentical === false &&
        report.repeat.checksumsIdentical === false &&
        Array.isArray(report.repeat.stdoutSha256) &&
        report.repeat.stdoutSha256.length === 2,
      "failed report repeat fields are invalid",
    );
    return report;
  }

  validateProvenanceRecord(report.provenance);
  require(report.failureReason === null, "passed report must not carry a failure reason");
  require(report.cases === EXPECTED_CASE_COUNT, "passed report case count does not match");
  require(report.passed === EXPECTED_CASE_COUNT, "passed report pass count does not match");
  require(report.failed === 0, "passed report failure count must be zero");
  require(
    report.fixture &&
      report.fixture.path === "tests/text_linebreak/linebreak_cases.txt" &&
      report.fixture.sha256 === EXPECTED_FIXTURE_SHA256 &&
      report.fixture.cases === EXPECTED_CASE_COUNT,
    "passed report fixture identity is invalid",
  );
  require(
    report.checksum &&
      report.checksum.algorithm === "fnv1a64" &&
      report.checksum.value === EXPECTED_FIXTURE_CHECKSUM,
    "passed report checksum is invalid",
  );
  require(
    report.fixture.checksum &&
      report.fixture.checksum.algorithm === "fnv1a64" &&
      report.fixture.checksum.value === EXPECTED_FIXTURE_CHECKSUM,
    "report checksum does not match the fixture checksum",
  );
  require(
    JSON.stringify(Object.keys(report.repeat).sort()) ===
      JSON.stringify(
        [
          "caseFactsIdentical",
          "checksumsIdentical",
          "runs",
          "stdoutIdentical",
          "stdoutSha256",
        ].sort(),
      ),
    "passed report repeat fields are invalid",
  );
  require(
    report.repeat.runs === 2 &&
      report.repeat.stdoutIdentical === true &&
      report.repeat.caseFactsIdentical === true &&
      report.repeat.checksumsIdentical === true &&
      Array.isArray(report.repeat.stdoutSha256) &&
      report.repeat.stdoutSha256.length === 2,
    "passed report must carry repeat-identical case facts",
  );
  for (const digest of report.repeat.stdoutSha256) {
    require(
      /^[0-9a-f]{64}$/.test(digest),
      "repeat stdout digest must be SHA-256",
    );
  }
  require(
    report.repeat.stdoutSha256[0] === report.repeat.stdoutSha256[1],
    "repeat stdout digests differ",
  );
  return report;
}

function serializeReport(report) {
  return `${JSON.stringify(report, null, 2)}\n`;
}

function writeFailedReport({
  outDir,
  provenance,
  logs,
  stdoutRuns,
  stdoutHashes,
  failureReason,
}) {
  const stdoutIdentical =
    stdoutRuns.length === 2 && stdoutRuns[0] === stdoutRuns[1];
  return {
    schemaVersion: 1,
    kind: EXPECTED_REPORT_KIND,
    status: "failed",
    source: EXPECTED_SOURCE,
    cases: null,
    passed: null,
    failed: null,
    checksum: null,
    provenance,
    fixture: null,
    repeat: {
      runs: 2,
      stdoutIdentical,
      caseFactsIdentical: false,
      checksumsIdentical: false,
      stdoutSha256: stdoutHashes,
    },
    claims: { ...ZERO_CLAIMS },
    logs,
    failureReason,
  };
}

export function runConformance(options = {}) {
  const root = path.resolve(options.root ?? ROOT);
  const outDir = path.resolve(root, options.outDir ?? "artifacts/text-linebreak-conformance");
  const moonBin = options.moonBin ?? "moon";
  const logs = {
    run1: "run-1.stdout.txt",
    run2: "run-2.stdout.txt",
    runner: "runner.log",
  };

  mkdirSync(outDir, { recursive: true });
  const stdoutRuns = [];
  const exitResults = [];
  const stdoutHashes = [];
  let report;

  try {
    const provenance = validateProvenanceOnDisk(root);
    const fixturePath = path.join(root, "tests/text_linebreak/linebreak_cases.txt");
    require(existsSync(fixturePath), "missing normalized line-break fixture");
    const fixtureText = readFileSync(fixturePath, "utf8");
    const fixtureChecksum = computeFixtureChecksum(fixtureText);

    for (let run = 0; run < 2; run += 1) {
      const result = spawnSync(
        moonBin,
        ["run", "tests/text_linebreak", "--target", "native"],
        {
          cwd: root,
          encoding: "utf8",
          maxBuffer: 64 * 1024 * 1024,
        },
      );
      const stdout = typeof result.stdout === "string" ? result.stdout : "";
      stdoutRuns.push(stdout);
      stdoutHashes.push(sha256(stdout));
      exitResults.push({
        status: result.status,
        signal: result.signal,
        error: result.error ? result.error.message : null,
      });
      writeFileSync(path.join(outDir, logs[`run${run + 1}`]), stdout, "utf8");
    }
    require(
      exitResults.every(
        (result) => !result.error && result.status === 0 && !result.signal,
      ),
      "one or more executable runs did not exit successfully",
    );

    require(
      stdoutRuns[0] === stdoutRuns[1] && stdoutHashes[0] === stdoutHashes[1],
      "the two executable runs did not emit identical canonical case facts",
    );
    const first = validateCanonicalOutput(stdoutRuns[0], fixtureChecksum);
    const second = validateCanonicalOutput(stdoutRuns[1], fixtureChecksum);
    require(
      first.checksum === second.checksum,
      "canonical checksums differ between runs",
    );

    const fixtureSha256 = sha256(fixtureText);
    report = {
      schemaVersion: 1,
      kind: EXPECTED_REPORT_KIND,
      status: "passed",
      source: EXPECTED_SOURCE,
      cases: first.cases,
      passed: first.passed,
      failed: first.failed,
      checksum: { algorithm: "fnv1a64", value: first.checksum },
      provenance,
      fixture: {
        path: "tests/text_linebreak/linebreak_cases.txt",
        sha256: fixtureSha256,
        cases: EXPECTED_CASE_COUNT,
        checksum: { algorithm: "fnv1a64", value: fixtureChecksum },
      },
      repeat: {
        runs: 2,
        stdoutIdentical: true,
        caseFactsIdentical: true,
        checksumsIdentical: true,
        stdoutSha256: stdoutHashes,
      },
      claims: { ...ZERO_CLAIMS },
      logs,
      failureReason: null,
    };
    validateReport(report);
  } catch (error) {
    const provenance = (() => {
      try {
        const file = path.join(root, "scripts/text-linebreak/unicode-provenance.json");
        return existsSync(file)
          ? JSON.parse(readFileSync(file, "utf8"))
          : null;
      } catch {
        return null;
      }
    })();
    report = writeFailedReport({
      outDir,
      provenance,
      logs,
      stdoutRuns,
      stdoutHashes,
      failureReason:
        error instanceof Error ? error.message : `unknown runner error: ${String(error)}`,
    });
    validateReport(report);
  }

  const invocationLog = [
    `command=${EXPECTED_COMMAND}`,
    `run1.exit=${exitResults[0]?.status ?? "not-started"}`,
    `run1.stdoutSha256=${stdoutHashes[0] ?? "not-captured"}`,
    `run2.exit=${exitResults[1]?.status ?? "not-started"}`,
    `run2.stdoutSha256=${stdoutHashes[1] ?? "not-captured"}`,
    `status=${report.status}`,
    "",
  ].join("\n");
  writeFileSync(path.join(outDir, logs.runner), invocationLog, "utf8");
  writeFileSync(path.join(outDir, "report.json"), serializeReport(report), "utf8");
  return report;
}

function parseArgs(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--out") {
      require(index + 1 < argv.length, "--out requires a directory");
      options.outDir = argv[++index];
    } else if (arg === "--moon-bin") {
      require(index + 1 < argv.length, "--moon-bin requires a command");
      options.moonBin = argv[++index];
    } else {
      throw new Error(`unexpected argument: ${arg}`);
    }
  }
  return options;
}

function main() {
  try {
    const options = parseArgs(process.argv.slice(2));
    const report = runConformance(options);
    if (report.status !== "passed") {
      process.stderr.write(`line-break conformance failed: ${report.failureReason}\n`);
      process.exitCode = 1;
      return;
    }
    process.stdout.write(
      `line-break conformance passed cases=${report.cases} checksum=${report.checksum.value} repeatIdentical=true\n`,
    );
  } catch (error) {
    process.stderr.write(
      `line-break conformance runner error: ${
        error instanceof Error ? error.message : String(error)
      }\n`,
    );
    process.exitCode = 1;
  }
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main();
}
