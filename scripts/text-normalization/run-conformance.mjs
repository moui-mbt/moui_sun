#!/usr/bin/env node

// Fail-closed runner and validators for Sun's official Unicode 16.0.0 UAX #15
// normalization conformance executable. The runner validates the normalized
// fixture independently, computes the expected fact checksum from the official
// invariants, executes the native MoonBit executable twice, and refuses to
// report a pass unless both runs emit the complete canonical pass record.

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

export const EXPECTED_CASE_COUNT = 19965;
export const EXPECTED_SOURCE = "unicode-16.0.0-uax15";
export const EXPECTED_CANONICAL_KIND = "moui-sun-text-normalization-conformance";
export const EXPECTED_REPORT_KIND =
  "moui-sun-text-normalization-conformance-report";
export const EXPECTED_COMMAND = "moon run tests/text_normalization --target native";
export const EXPECTED_FIXTURE_PATH = "tests/text_normalization/normalization_cases.txt";
export const EXPECTED_FIXTURE_SHA256 =
  "dc82cb5c1f915e266726d9051393fa31d6307165d8c8e69326bbab81ef39286b";
export const EXPECTED_FIXTURE_CHECKSUM = "eac82221a052bdb6";
export const EXPECTED_TABLES_SHA256 =
  "4650914d8e9c53ea7a178b12f8a86c5aed79dac30f0e26970eafe1331d26ed1b";
export const EXPECTED_CASES_MBT_SHA256 =
  "9ac4fc87f742e201437a54b9601ba180eba705378344fa5ae1de53a3f5a0afa6";
export const EXPECTED_PROVENANCE = {
  "unicodedata.sha256":
    "ff58e5823bd095166564a006e47d111130813dcf8bf234ef79fa51a870edb48f",
  "derivednormalizationprops.sha256":
    "4d4c03892dea9146d674b686e495df2d55a28d071ac474041d73518f887abddc",
  "normalizationtest.sha256":
    "d811971453e7075e1ad56fb1b301eece5aa80757b81f6156e74a1bfb3ae5ceb1",
};
export const EXPECTED_PARTS = {
  part0: 45,
  part1: 17085,
  part2: 1868,
  part3: 194,
  part4: 735,
  part5: 38,
};
export const EXPECTED_CANONICAL_ORDER_CASES = 1868;
export const EXPECTED_FIXTURE_MAX_COLUMN_CODEPOINTS = 18;
export const EXPECTED_COMPATIBILITY_TAG_COUNTS = {
  circle: 240,
  compat: 720,
  final: 240,
  font: 1230,
  fraction: 20,
  initial: 171,
  isolated: 238,
  medial: 82,
  narrow: 122,
  noBreak: 5,
  small: 26,
  square: 286,
  sub: 64,
  super: 249,
  vertical: 35,
  wide: 104,
};
export const EXPECTED_TABLE_STATS = {
  cccEntries: 934,
  canonicalDecompositions: 2081,
  canonicalSingletons: 1035,
  canonicalPairs: 1046,
  compatibilityDecompositions: 3832,
  compatibilityTags: 16,
  compositionPairs: 961,
  excludedCanonicalPairs: 85,
  fullCompositionExclusionOfficialRanges: 74,
  fullCompositionExclusionMergedRanges: 73,
  fullCompositionExclusionCodepoints: 1120,
};
export const EXPECTED_CANONICAL_PAIR_STATS = {
  secondCccZero: 59,
  firstCccNonzero: 0,
};
export const EXPECTED_HANGUL = {
  sBase: "0xAC00",
  lBase: "0x1100",
  vBase: "0x1161",
  tBase: "0x11A7",
  lCount: 19,
  vCount: 21,
  tCount: 28,
  nCount: 588,
  sCount: 11172,
};
export const EXPECTED_SOURCES = [
  {
    name: "UnicodeData.txt",
    url: "https://www.unicode.org/Public/16.0.0/ucd/UnicodeData.txt",
    sha256: EXPECTED_PROVENANCE["unicodedata.sha256"],
    lines: 40116,
    date: null,
    purpose: "official Canonical_Combining_Class and decomposition mappings",
  },
  {
    name: "DerivedNormalizationProps.txt",
    url: "https://www.unicode.org/Public/16.0.0/ucd/DerivedNormalizationProps.txt",
    sha256: EXPECTED_PROVENANCE["derivednormalizationprops.sha256"],
    lines: 16305,
    date: "2024-04-30",
    purpose: "official Full_Composition_Exclusion ranges",
  },
  {
    name: "NormalizationTest.txt",
    url: "https://www.unicode.org/Public/16.0.0/ucd/NormalizationTest.txt",
    sha256: EXPECTED_PROVENANCE["normalizationtest.sha256"],
    lines: 20026,
    date: "2024-04-30",
    purpose: "official Unicode 16.0.0 UAX #15 conformance cases",
  },
];
export const EXPECTED_OUTPUTS = [
  {
    path: "moui_sun/text/normalization_tables.mbt",
    sha256: EXPECTED_TABLES_SHA256,
  },
  {
    path: EXPECTED_FIXTURE_PATH,
    sha256: EXPECTED_FIXTURE_SHA256,
  },
  {
    path: "tests/text_normalization/normalization_cases.mbt",
    sha256: EXPECTED_CASES_MBT_SHA256,
  },
];
export const EXPECTED_PROVENANCE_RECORD = {
  generator: "node scripts/text-normalization/generate.mjs",
  unicodeVersion: "16.0.0",
  uax15Revision: "tr15-53",
  specificationUrl: "https://www.unicode.org/reports/tr15/tr15-53.html",
  sources: EXPECTED_SOURCES,
  officialCases: EXPECTED_CASE_COUNT,
  outputs: EXPECTED_OUTPUTS,
  tableStats: EXPECTED_TABLE_STATS,
  compatibilityTagCounts: EXPECTED_COMPATIBILITY_TAG_COUNTS,
  canonicalPairStats: EXPECTED_CANONICAL_PAIR_STATS,
  fixtureParts: EXPECTED_PARTS,
  canonicalOrderCases: EXPECTED_CANONICAL_ORDER_CASES,
  fixtureMaxColumnCodepoints: EXPECTED_FIXTURE_MAX_COLUMN_CODEPOINTS,
  hangul: EXPECTED_HANGUL,
};

export const ZERO_CLAIMS = {
  fullTextShapingParity: false,
  paragraphLayoutParity: false,
  icuHarfBuzzCoreTextDirectWriteParity: false,
  emojiColrParity: false,
  crossPlatformGlyphIdentity: false,
  keyboardImeInput: false,
  accessibility: false,
  fullUax9Coverage: false,
  fullUax14Coverage: false,
  fullUax29Coverage: false,
  physicalDesktopL3: false,
  hardwareGpu: false,
  quietHost: false,
  timing: false,
  measuredPresentMs: false,
  competitorParity: false,
  competitorSuperiority: false,
  competitorRanking: false,
  adr0084GatePass: false,
  promotion: false,
  releaseApproval: false,
};

const CANONICAL_KEYS = [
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

const REPORT_LOGS = {
  run1: "run-1.stdout.txt",
  run2: "run-2.stdout.txt",
  runner: "runner.log",
};

const ARTIFACT_FILES = [
  "report.json",
  "run-1.stdout.txt",
  "run-2.stdout.txt",
  "runner.log",
];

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

function exactPlainObject(actual, expectedKeys, label) {
  require(
    actual && typeof actual === "object" && !Array.isArray(actual),
    `${label} must be an object`,
  );
  require(
    JSON.stringify(Object.keys(actual).sort()) ===
      JSON.stringify([...expectedKeys].sort()),
    `${label} must contain only the pinned fields`,
  );
}

function fnv1a64Bytes(hash, bytes) {
  let next = hash;
  for (let index = 0; index < bytes.length; index += 1) {
    next ^= BigInt(bytes[index]);
    next = (next * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return next;
}

function fnvHex(value) {
  return value.toString(16).padStart(16, "0");
}

function isScalar(cp) {
  return Number.isInteger(cp) &&
    cp >= 0 &&
    cp <= 0x10ffff &&
    (cp < 0xd800 || cp > 0xdfff);
}

function seqHex(cp) {
  return cp.toString(16).toUpperCase().padStart(4, "0");
}

function expectedPartNumber(caseNumber) {
  if (caseNumber <= 45) return 0;
  if (caseNumber <= 17130) return 1;
  if (caseNumber <= 18998) return 2;
  if (caseNumber <= 19192) return 3;
  if (caseNumber <= 19927) return 4;
  return 5;
}

function validateColumn(column, id, columnNumber) {
  require(typeof column === "string" && column.length > 0, `fixture case ${id} column ${columnNumber} is empty`);
  require(!column.includes("  ") && column.trim() === column, `fixture case ${id} column ${columnNumber} is not canonical`);
  const tokens = column.split(" ");
  require(tokens.length > 0, `fixture case ${id} column ${columnNumber} has no codepoints`);
  const codepoints = [];
  for (const token of tokens) {
    require(
      /^[0-9A-F]{4,6}$/.test(token),
      `fixture case ${id} column ${columnNumber} has a malformed codepoint token`,
    );
    const cp = Number.parseInt(token, 16);
    require(isScalar(cp), `fixture case ${id} column ${columnNumber} has an invalid Unicode scalar`);
    require(
      token === seqHex(cp),
      `fixture case ${id} column ${columnNumber} has a non-canonical hex token`,
    );
    codepoints.push(cp);
  }
  return codepoints;
}

function expectedResultsForColumns(columns) {
  const [c1, c2, c3, c4, c5] = columns;
  const nfc = [c2, c2, c2, c4, c4];
  const nfd = [c3, c3, c3, c5, c5];
  const nfkc = [c4, c4, c4, c4, c4];
  const nfkd = [c5, c5, c5, c5, c5];
  return [...nfc, ...nfd, ...nfkc, ...nfkd];
}

export function validateFixtureText(text) {
  require(typeof text === "string", "fixture must be text");
  require(text.endsWith("\n"), "fixture must end with one newline");
  require(!text.endsWith("\n\n"), "fixture must end with exactly one newline");
  require(!text.includes("\r"), "fixture must use LF line endings");
  require(!/#/.test(text), "fixture must not contain comments");
  const lines = text.slice(0, -1).split("\n");
  require(lines.length > 1, "fixture has no cases");
  require(
    lines[0] === `schema=1 source=${EXPECTED_SOURCE} cases=${EXPECTED_CASE_COUNT}`,
    "fixture header does not match the official normalized schema",
  );
  require(
    lines.length - 1 === EXPECTED_CASE_COUNT,
    `fixture must contain exactly ${EXPECTED_CASE_COUNT} cases`,
  );

  const partCounts = Object.fromEntries(
    Object.keys(EXPECTED_PARTS).map((part) => [part, 0]),
  );
  let checksum = 0xcbf29ce484222325n;
  for (let index = 1; index < lines.length; index += 1) {
    const line = lines[index];
    const caseNumber = index;
    const id = String(caseNumber).padStart(5, "0");
    const match = /^(\d{5}) (part[0-5]) ([^|]+)\|([^|]+)\|([^|]+)\|([^|]+)\|([^|]+)$/.exec(line);
    require(match !== null, `fixture case line ${index} is malformed`);
    require(match[1] === id, `fixture case line ${index} has non-contiguous id`);
    const partNumber = Number(match[2].slice("part".length));
    require(
      partNumber === expectedPartNumber(caseNumber),
      `fixture case ${id} has the wrong part`,
    );
    const columns = match.slice(3, 8);
    for (let columnIndex = 0; columnIndex < columns.length; columnIndex += 1) {
      validateColumn(columns[columnIndex], id, columnIndex + 1);
    }
    partCounts[match[2]] += 1;
    const expectedResults = expectedResultsForColumns(columns);
    const factBytes = Buffer.from(
      `${id}|${partNumber}|${expectedResults.join("|")}|1\n`,
      "utf8",
    );
    checksum = fnv1a64Bytes(checksum, factBytes);
  }
  require(
    canonicalJson(partCounts) === canonicalJson(EXPECTED_PARTS),
    "fixture part totals do not match the official part sections",
  );
  const checksumHex = fnvHex(checksum);
  require(
    checksumHex === EXPECTED_FIXTURE_CHECKSUM,
    `fixture expected checksum ${checksumHex} != pinned ${EXPECTED_FIXTURE_CHECKSUM}`,
  );
  return {
    cases: EXPECTED_CASE_COUNT,
    checksum: checksumHex,
    parts: partCounts,
    canonicalOrderCases: partCounts.part2,
  };
}

export function computeFixtureChecksum(text) {
  return validateFixtureText(text).checksum;
}

function partsObject() {
  const parts = {};
  for (const part of Object.keys(EXPECTED_PARTS)) {
    parts[part] = {
      cases: EXPECTED_PARTS[part],
      passed: EXPECTED_PARTS[part],
      failed: 0,
    };
  }
  parts.canonicalOrder = {
    cases: EXPECTED_CANONICAL_ORDER_CASES,
    passed: EXPECTED_CANONICAL_ORDER_CASES,
    failed: 0,
  };
  return parts;
}

export function validateCanonicalOutput(stdout, expectedChecksum) {
  require(typeof expectedChecksum === "string", "expected checksum must be text");
  require(typeof stdout === "string", "executable stdout must be text");
  require(stdout.endsWith("\n"), "canonical stdout must end with one newline");
  require(!stdout.endsWith("\n\n"), "canonical stdout must end with exactly one newline");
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

  require(values.kind === EXPECTED_CANONICAL_KIND, "canonical report kind does not match");
  require(values.source === EXPECTED_SOURCE, "canonical source does not match");
  require(
    /^\d+$/.test(values.cases) && Number(values.cases) === EXPECTED_CASE_COUNT,
    `canonical cases must be ${EXPECTED_CASE_COUNT}`,
  );
  require(
    /^\d+$/.test(values.passed) && Number(values.passed) === EXPECTED_CASE_COUNT,
    `canonical passed must be ${EXPECTED_CASE_COUNT}`,
  );
  require(/^\d+$/.test(values.failed) && Number(values.failed) === 0, "canonical failed must be 0");
  for (const [part, expected] of Object.entries(EXPECTED_PARTS)) {
    require(
      /^\d+$/.test(values[`${part}.cases`]) &&
        Number(values[`${part}.cases`]) === expected,
      `canonical ${part}.cases must be ${expected}`,
    );
    require(
      /^\d+$/.test(values[`${part}.passed`]) &&
        Number(values[`${part}.passed`]) === expected,
      `canonical ${part}.passed must be ${expected}`,
    );
    require(
      /^\d+$/.test(values[`${part}.failed`]) &&
        Number(values[`${part}.failed`]) === 0,
      `canonical ${part}.failed must be 0`,
    );
  }
  require(
    /^\d+$/.test(values["canonical-order.cases"]) &&
      Number(values["canonical-order.cases"]) === EXPECTED_CANONICAL_ORDER_CASES,
    "canonical-order.cases does not match Part 2",
  );
  require(
    /^\d+$/.test(values["canonical-order.passed"]) &&
      Number(values["canonical-order.passed"]) === EXPECTED_CANONICAL_ORDER_CASES,
    "canonical-order.passed does not match Part 2",
  );
  require(
    /^\d+$/.test(values["canonical-order.failed"]) &&
      Number(values["canonical-order.failed"]) === 0,
    "canonical-order.failed must be 0",
  );
  require(
    /^[0-9a-f]{16}$/.test(values["checksum.fnv1a64"]),
    "canonical checksum must be 16 lowercase hexadecimal digits",
  );
  require(
    values["checksum.fnv1a64"] === expectedChecksum,
    "canonical checksum does not match the independently computed fixture checksum",
  );
  require(values.firstFailures === "none", "canonical firstFailures must be none on a pass");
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
    parts: partsObject(),
    checksum: values["checksum.fnv1a64"],
    firstFailures: [],
    provenance: { ...EXPECTED_PROVENANCE },
  };
}

function validateProvenanceRecord(provenance) {
  require(
    provenance && typeof provenance === "object" && !Array.isArray(provenance),
    "missing generated Unicode provenance",
  );
  require(
    canonicalJson(provenance) === canonicalJson(EXPECTED_PROVENANCE_RECORD),
    "generated Unicode provenance does not match the pinned official record",
  );
}

export function validateProvenanceOnDisk(root = ROOT) {
  const file = path.join(root, "scripts/text-normalization/unicode-provenance.json");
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

export function validateFixtureOnDisk(root = ROOT) {
  const fixturePath = path.join(root, EXPECTED_FIXTURE_PATH);
  require(existsSync(fixturePath), "missing normalized normalization fixture");
  const bytes = readFileSync(fixturePath);
  require(sha256File(fixturePath) === EXPECTED_FIXTURE_SHA256, "fixture SHA-256 does not match the pinned official fixture");
  const text = bytes.toString("utf8");
  const verified = validateFixtureText(text);
  return {
    path: EXPECTED_FIXTURE_PATH,
    sha256: EXPECTED_FIXTURE_SHA256,
    text,
    ...verified,
  };
}

function expectedRepeatShape(actual, passed) {
  exactPlainObject(
    actual,
    [
      "runs",
      "stdoutIdentical",
      "caseFactsIdentical",
      "checksumsIdentical",
      "stdoutSha256",
    ],
    "report.repeat",
  );
  require(actual.runs === 2, "report.repeat.runs must be 2");
  require(
    typeof actual.stdoutIdentical === "boolean",
    "report.repeat.stdoutIdentical must be boolean",
  );
  require(
    typeof actual.caseFactsIdentical === "boolean",
    "report.repeat.caseFactsIdentical must be boolean",
  );
  require(
    typeof actual.checksumsIdentical === "boolean",
    "report.repeat.checksumsIdentical must be boolean",
  );
  require(
    Array.isArray(actual.stdoutSha256) && actual.stdoutSha256.length === 2,
    "report.repeat.stdoutSha256 must contain two digests",
  );
  for (const digest of actual.stdoutSha256) {
    require(/^[0-9a-f]{64}$/.test(digest), "repeat stdout digest must be SHA-256");
  }
  if (passed) {
    require(actual.stdoutIdentical === true, "passed report must have identical stdout runs");
    require(actual.caseFactsIdentical === true, "passed report must have identical case facts");
    require(actual.checksumsIdentical === true, "passed report must have identical checksums");
    require(actual.stdoutSha256[0] === actual.stdoutSha256[1], "passed repeat stdout digests differ");
  } else {
    require(actual.caseFactsIdentical === false, "failed report must not claim identical case facts");
    require(actual.checksumsIdentical === false, "failed report must not claim identical checksums");
  }
}

function validateFirstFailures(value, passed) {
  require(Array.isArray(value), "report.firstFailures must be an array");
  require(value.length <= 10, "report.firstFailures must contain at most ten identities");
  require(
    new Set(value).size === value.length,
    "report.firstFailures must contain unique case identities",
  );
  for (const id of value) {
    require(/^\d{5}$/.test(id), "report.firstFailures identities must be five-digit case ids");
  }
  if (passed) {
    require(value.length === 0, "passed report must have no failing case identities");
  }
}

function validateFailedProvenance(provenance) {
  if (provenance === null) return;
  require(
    provenance && typeof provenance === "object" && !Array.isArray(provenance),
    "failed report provenance must be null or an evidence object",
  );
  validateProvenanceRecord(provenance);
}

function validateFixtureRecord(fixture) {
  require(
    fixture && typeof fixture === "object" && !Array.isArray(fixture),
    "report.fixture must be an object",
  );
  exactPlainObject(
    fixture,
    ["path", "sha256", "cases", "checksum"],
    "report.fixture",
  );
  require(fixture.path === EXPECTED_FIXTURE_PATH, "report.fixture.path does not match");
  require(fixture.sha256 === EXPECTED_FIXTURE_SHA256, "report.fixture.sha256 does not match");
  require(fixture.cases === EXPECTED_CASE_COUNT, "report.fixture.cases does not match");
  validateChecksumRecord(fixture.checksum);
  require(
    fixture.checksum.value === EXPECTED_FIXTURE_CHECKSUM,
    "report.fixture.checksum does not match the independently computed expected checksum",
  );
}

function validateChecksumRecord(checksum) {
  require(
    checksum && typeof checksum === "object" && !Array.isArray(checksum),
    "checksum evidence must be an object",
  );
  exactPlainObject(checksum, ["algorithm", "value"], "checksum");
  require(checksum.algorithm === "fnv1a64", "checksum.algorithm must be fnv1a64");
  require(/^[0-9a-f]{16}$/.test(checksum.value), "checksum.value must be 16 lowercase hexadecimal digits");
}

function validateClaims(claims) {
  require(claims && typeof claims === "object" && !Array.isArray(claims), "report claims must be an object");
  exactPlainObject(claims, Object.keys(ZERO_CLAIMS), "report.claims");
  require(
    Object.keys(ZERO_CLAIMS).every((key) => claims[key] === false),
    "report claims must contain all fixed boundary flags set to false",
  );
}

function validateLogs(logs) {
  require(logs && typeof logs === "object" && !Array.isArray(logs), "report.logs must be an object");
  exactPlainObject(logs, Object.keys(REPORT_LOGS), "report.logs");
  require(
    canonicalJson(logs) === canonicalJson(REPORT_LOGS),
    "report.logs must exactly name the deterministic stdout and runner logs",
  );
}

const REPORT_TOP_KEYS = [
  "schemaVersion",
  "kind",
  "status",
  "source",
  "cases",
  "passed",
  "failed",
  "parts",
  "checksum",
  "provenance",
  "fixture",
  "repeat",
  "firstFailures",
  "claims",
  "logs",
  "failureReason",
];

export function validateReport(report) {
  require(report && typeof report === "object" && !Array.isArray(report), "report must be an object");
  require(Object.hasOwn(report, "parts"), "report.parts is required");
  exactPlainObject(report, REPORT_TOP_KEYS, "report");
  require(report.schemaVersion === 1, "report.schemaVersion must be 1");
  require(report.kind === EXPECTED_REPORT_KIND, "report.kind does not match");
  require(report.source === EXPECTED_SOURCE, "report.source does not match");
  require(report.status === "passed" || report.status === "failed", "report.status must be passed or failed");
  validateClaims(report.claims);
  validateLogs(report.logs);
  require(
    Object.hasOwn(report, "repeat") && report.repeat && typeof report.repeat === "object",
    "missing repeat evidence",
  );

  if (report.status === "failed") {
    require(nonEmptyString(report.failureReason), "failed report needs a reason");
    validateFailedProvenance(report.provenance);
    require(report.cases === null, "failed report must not claim a case count");
    require(report.passed === null, "failed report must not claim a pass count");
    require(report.failed === null, "failed report must not claim a failure count");
    require(report.parts === null, "failed report must not claim part totals");
    require(report.checksum === null, "failed report must not claim a checksum");
    require(report.fixture === null, "failed report must not claim fixture verdict");
    validateFirstFailures(report.firstFailures, false);
    expectedRepeatShape(report.repeat, false);
    return report;
  }

  validateProvenanceRecord(report.provenance);
  require(report.failureReason === null, "passed report must not carry a failure reason");
  require(report.cases === EXPECTED_CASE_COUNT, "passed report case count does not match");
  require(report.passed === EXPECTED_CASE_COUNT, "passed report pass count does not match");
  require(report.failed === 0, "passed report failure count must be zero");
  require(
    canonicalJson(report.parts) === canonicalJson(partsObject()),
    "passed report part totals do not match the official parts",
  );
  validateChecksumRecord(report.checksum);
  require(
    report.checksum.value === EXPECTED_FIXTURE_CHECKSUM,
    "passed report checksum does not match the independently computed checksum",
  );
  validateFixtureRecord(report.fixture);
  require(
    report.fixture.checksum.value === report.checksum.value,
    "report checksum does not match the fixture expected checksum",
  );
  validateFirstFailures(report.firstFailures, true);
  expectedRepeatShape(report.repeat, true);
  return report;
}

function serializeReport(report) {
  return `${JSON.stringify(report, null, 2)}\n`;
}

function parseFailureIds(stdouts) {
  const ids = [];
  for (const stdout of stdouts) {
    if (typeof stdout !== "string") continue;
    for (const line of stdout.split("\n")) {
      const match = /^FAIL case=(\d{5})\b/.exec(line);
      if (match && !ids.includes(match[1])) ids.push(match[1]);
      if (ids.length >= 10) return ids;
    }
  }
  for (const stdout of stdouts) {
    if (typeof stdout !== "string") continue;
    for (const line of stdout.split("\n")) {
      const match = /^FAILED .* firstFailures=([^ ]+)$/.exec(line);
      if (!match || match[1] === "none") continue;
      for (const id of match[1].split(",")) {
        if (/^\d{5}$/.test(id) && !ids.includes(id)) ids.push(id);
        if (ids.length >= 10) return ids;
      }
    }
  }
  return ids;
}

function loadValidProvenanceForFailure(root) {
  const file = path.join(root, "scripts/text-normalization/unicode-provenance.json");
  if (!existsSync(file)) return null;
  try {
    const provenance = JSON.parse(readFileSync(file, "utf8"));
    validateProvenanceRecord(provenance);
    return provenance;
  } catch {
    return null;
  }
}

function writeFailedReport({
  root,
  outDir,
  logs,
  stdoutRuns,
  stdoutHashes,
  failureReason,
}) {
  require(stdoutRuns.length === 2 && stdoutHashes.length === 2, "failed report requires two run records");
  writeFileSync(path.join(outDir, logs.run1), stdoutRuns[0], "utf8");
  writeFileSync(path.join(outDir, logs.run2), stdoutRuns[1], "utf8");
  return {
    schemaVersion: 1,
    kind: EXPECTED_REPORT_KIND,
    status: "failed",
    source: EXPECTED_SOURCE,
    cases: null,
    passed: null,
    failed: null,
    parts: null,
    checksum: null,
    provenance: loadValidProvenanceForFailure(root),
    fixture: null,
    repeat: {
      runs: 2,
      stdoutIdentical: stdoutRuns[0] === stdoutRuns[1],
      caseFactsIdentical: false,
      checksumsIdentical: false,
      stdoutSha256: stdoutHashes,
    },
    firstFailures: parseFailureIds(stdoutRuns),
    claims: { ...ZERO_CLAIMS },
    logs,
    failureReason,
  };
}

function artifactFiles() {
  return ["report.json", "run-1.stdout.txt", "run-2.stdout.txt", "runner.log"];
}

function writeArtifactManifest(outDir) {
  const files = artifactFiles().map((file) => {
    const fullPath = path.join(outDir, file);
    return {
      path: file,
      bytes: statSync(fullPath).size,
      sha256: sha256File(fullPath),
    };
  });
  const manifest = {
    schemaVersion: 1,
    kind: "moui-sun-text-normalization-artifact-manifest",
    files,
  };
  writeFileSync(path.join(outDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  return manifest;
}

function validateArtifactManifest(manifest) {
  require(manifest && typeof manifest === "object" && !Array.isArray(manifest), "artifact manifest must be an object");
  exactPlainObject(manifest, ["schemaVersion", "kind", "files"], "artifact manifest");
  require(manifest.schemaVersion === 1, "artifact manifest schemaVersion must be 1");
  require(
    manifest.kind === "moui-sun-text-normalization-artifact-manifest",
    "artifact manifest kind does not match",
  );
  require(
    Array.isArray(manifest.files) && manifest.files.length === artifactFiles().length,
    "artifact manifest must list the four deterministic evidence files",
  );
  for (let index = 0; index < artifactFiles().length; index += 1) {
    const entry = manifest.files[index];
    require(entry && typeof entry === "object" && !Array.isArray(entry), "manifest file entry must be an object");
    exactPlainObject(entry, ["path", "bytes", "sha256"], `manifest.files[${index}]`);
    require(entry.path === artifactFiles()[index], `manifest file ${index} has unexpected path`);
    require(
      Number.isInteger(entry.bytes) && entry.bytes >= 0,
      `manifest file ${entry.path} bytes must be a nonnegative integer`,
    );
    require(/^[0-9a-f]{64}$/.test(entry.sha256), `manifest file ${entry.path} sha256 must be SHA-256`);
  }
  return manifest;
}

export function validateArtifactManifestOnDisk(outDir) {
  const manifestFile = path.join(outDir, "manifest.json");
  require(existsSync(manifestFile), "missing artifact manifest");
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
  } catch (error) {
    throw new Error(`malformed artifact manifest: ${error.message}`);
  }
  validateArtifactManifest(manifest);
  for (const entry of manifest.files) {
    const fullPath = path.join(outDir, entry.path);
    require(existsSync(fullPath), `artifact evidence file is missing: ${entry.path}`);
    require(
      statSync(fullPath).size === entry.bytes,
      `artifact evidence size mismatch: ${entry.path}`,
    );
    require(
      sha256File(fullPath) === entry.sha256,
      `artifact evidence SHA-256 mismatch: ${entry.path}`,
    );
  }
  return manifest;
}

export function validateArtifactDirectory(outDir, root = ROOT) {
  const directory = path.resolve(outDir);
  require(existsSync(directory), "artifact directory is missing");
  const manifest = validateArtifactManifestOnDisk(directory);
  const reportFile = path.join(directory, "report.json");
  require(existsSync(reportFile), "missing report.json");
  let report;
  try {
    report = JSON.parse(readFileSync(reportFile, "utf8"));
  } catch (error) {
    throw new Error(`malformed report: ${error.message}`);
  }
  validateReport(report);
  const run1 = readFileSync(path.join(directory, REPORT_LOGS.run1), "utf8");
  const run2 = readFileSync(path.join(directory, REPORT_LOGS.run2), "utf8");
  const runnerLog = readFileSync(path.join(directory, REPORT_LOGS.runner), "utf8");
  require(
    report.repeat.stdoutSha256[0] === sha256(run1) &&
      report.repeat.stdoutSha256[1] === sha256(run2),
    "report repeat stdout hashes do not match the captured stdout files",
  );
  require(
    report.repeat.stdoutIdentical === (run1 === run2),
    "report repeat stdoutIdentical does not match the captured stdout files",
  );
  require(
    runnerLog.includes(`command=${EXPECTED_COMMAND}\n`),
    "runner log does not record the required native MoonBit command",
  );
  require(
    runnerLog.includes(`status=${report.status}\n`),
    "runner log status does not match the report",
  );
  if (report.status === "passed") {
    const provenance = validateProvenanceOnDisk(root);
    const fixture = validateFixtureOnDisk(root);
    require(
      canonicalJson(report.provenance) === canonicalJson(provenance),
      "passed report provenance does not match the generated provenance on disk",
    );
    require(
      report.fixture.sha256 === fixture.sha256 &&
        report.fixture.cases === fixture.cases &&
        report.checksum.value === fixture.checksum,
      "passed report fixture facts do not match the validated fixture on disk",
    );
    require(
      report.checksum.value === EXPECTED_FIXTURE_CHECKSUM &&
        report.fixture.checksum.value === EXPECTED_FIXTURE_CHECKSUM,
      "passed report checksum is not the pinned independently computed checksum",
    );
    const first = validateCanonicalOutput(run1, fixture.checksum);
    const second = validateCanonicalOutput(run2, fixture.checksum);
    require(
      canonicalJson(first) === canonicalJson(second),
      "validated canonical outputs differ between captured runs",
    );
    require(
      first.cases === report.cases &&
        first.passed === report.passed &&
        first.failed === report.failed &&
        canonicalJson(first.parts) === canonicalJson(report.parts) &&
        first.checksum === report.checksum.value,
      "passed report facts do not match the canonical stdout facts",
    );
  } else {
    require(
      report.repeat.caseFactsIdentical === false &&
        report.repeat.checksumsIdentical === false,
      "failed report repeat fields must not claim identical case facts or checksums",
    );
    require(
      parseFailureIds([run1, run2]).join(",") === report.firstFailures.join(","),
      "failed report first failure identities do not match captured stdout",
    );
  }
  return { manifest, report };
}

export function validateArtifacts(outDirs, root = ROOT) {
  require(Array.isArray(outDirs) && outDirs.length >= 1, "at least one artifact directory is required");
  const verified = outDirs.map((directory) => validateArtifactDirectory(directory, root));
  if (outDirs.length === 2) {
    const firstDir = path.resolve(outDirs[0]);
    const secondDir = path.resolve(outDirs[1]);
    require(firstDir !== secondDir, "repeat artifact directories must be distinct");
    for (const file of [...artifactFiles(), "manifest.json"]) {
      require(
        readFileSync(path.join(firstDir, file)).equals(readFileSync(path.join(secondDir, file))),
        `repeat artifact file is not byte-identical: ${file}`,
      );
    }
  }
  return verified;
}

export function runConformance(options = {}) {
  const root = path.resolve(options.root ?? ROOT);
  const outDir = path.resolve(root, options.outDir ?? "artifacts/text-normalization-conformance");
  const moonBin = options.moonBin ?? "moon";
  const stdoutRuns = [];
  const stdoutHashes = [];
  const exitResults = [];
  let report;

  mkdirSync(outDir, { recursive: true });
  try {
    const provenance = validateProvenanceOnDisk(root);
    const fixture = validateFixtureOnDisk(root);
    const fixtureChecksum = fixture.checksum;
    require(
      fixtureChecksum === EXPECTED_FIXTURE_CHECKSUM,
      "fixture expected checksum does not match the pinned value",
    );

    for (let run = 0; run < 2; run += 1) {
      const result = spawnSync(
        moonBin,
        ["run", "tests/text_normalization", "--target", "native"],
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
        args: ["run", "tests/text_normalization", "--target", "native"],
      });
      writeFileSync(path.join(outDir, REPORT_LOGS[`run${run + 1}`]), stdout, "utf8");
    }
    require(
      exitResults.every(
        (result) => !result.error && result.status === 0 && !result.signal,
      ),
      "one or more executable runs did not exit successfully",
    );
    require(
      exitResults.every(
        (result) => canonicalJson(result.args) ===
          canonicalJson(["run", "tests/text_normalization", "--target", "native"]),
      ),
      "executable invocation did not use the pinned native command",
    );
    require(
      stdoutRuns[0] === stdoutRuns[1] && stdoutHashes[0] === stdoutHashes[1],
      "the two executable runs did not emit identical canonical case facts",
    );
    const first = validateCanonicalOutput(stdoutRuns[0], fixtureChecksum);
    const second = validateCanonicalOutput(stdoutRuns[1], fixtureChecksum);
    require(
      canonicalJson(first) === canonicalJson(second),
      "canonical case facts differ between runs",
    );
    require(
      first.checksum === second.checksum,
      "canonical checksums differ between runs",
    );
    report = {
      schemaVersion: 1,
      kind: EXPECTED_REPORT_KIND,
      status: "passed",
      source: EXPECTED_SOURCE,
      cases: first.cases,
      passed: first.passed,
      failed: first.failed,
      parts: first.parts,
      checksum: { algorithm: "fnv1a64", value: first.checksum },
      provenance,
      fixture: {
        path: EXPECTED_FIXTURE_PATH,
        sha256: fixture.sha256,
        cases: fixture.cases,
        checksum: { algorithm: "fnv1a64", value: fixture.checksum },
      },
      repeat: {
        runs: 2,
        stdoutIdentical: true,
        caseFactsIdentical: true,
        checksumsIdentical: true,
        stdoutSha256: stdoutHashes,
      },
      firstFailures: [],
      claims: { ...ZERO_CLAIMS },
      logs: REPORT_LOGS,
      failureReason: null,
    };
    validateReport(report);
  } catch (error) {
    while (stdoutRuns.length < 2) {
      stdoutRuns.push("");
      stdoutHashes.push(sha256(""));
    }
    report = writeFailedReport({
      root,
      outDir,
      logs: REPORT_LOGS,
      stdoutRuns,
      stdoutHashes,
      failureReason:
        error instanceof Error ? error.message : `unknown runner error: ${String(error)}`,
    });
    validateReport(report);
  }

  const invocationLog = [
    `command=${EXPECTED_COMMAND}`,
    `run1.exit=${exitResults[0] ? exitResults[0].status ?? "error" : "not-started"}`,
    `run1.stdoutSha256=${stdoutHashes[0] ?? "not-captured"}`,
    `run2.exit=${exitResults[1] ? exitResults[1].status ?? "error" : "not-started"}`,
    `run2.stdoutSha256=${stdoutHashes[1] ?? "not-captured"}`,
    `status=${report.status}`,
    "",
  ].join("\n");
  writeFileSync(path.join(outDir, REPORT_LOGS.runner), invocationLog, "utf8");
  writeFileSync(path.join(outDir, "report.json"), serializeReport(report), "utf8");
  writeArtifactManifest(outDir);
  validateArtifactDirectory(outDir, root);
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
      process.stderr.write(`normalization conformance failed: ${report.failureReason}\n`);
      process.exitCode = 1;
      return;
    }
    process.stdout.write(
      `normalization conformance passed cases=${report.cases} checksum=${report.checksum.value} repeatIdentical=true\n`,
    );
  } catch (error) {
    process.stderr.write(
      `normalization conformance runner error: ${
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
