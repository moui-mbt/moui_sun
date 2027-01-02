#!/usr/bin/env node

// Fail-closed runner and validators for Sun's official Unicode 16.0.0 UAX #9
// conformance executable. The runner independently validates every derived
// fixture, verifies the pinned official provenance record, executes the native
// executable twice, and refuses a pass unless both canonical records are
// byte-identical and report the complete pinned totals.

import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export const EXPECTED_BT_CASES = 770241;
export const EXPECTED_BT_DATA_LINES = 490846;
export const EXPECTED_BT_SECTIONS = 1328;
export const EXPECTED_BC_CASES = 91707;
export const EXPECTED_CLASS_CODEPOINTS = 1114112;
export const EXPECTED_CLASS_RANGES = 1239;
export const EXPECTED_BRACKETS = 128;
export const EXPECTED_MIRRORS = 428;
export const EXPECTED_BN_RANGES = 32;
export const EXPECTED_BN_CODEPOINTS = 4016;
export const EXPECTED_CHECKSUM = "62a9f7d6d67bd39e";
export const EXPECTED_SOURCE = "unicode-16.0.0-uax9";
export const EXPECTED_CANONICAL_KIND = "moui-sun-text-bidi-conformance";
export const EXPECTED_REPORT_KIND =
  "moui-sun-text-bidi-conformance-report";
export const EXPECTED_COMMAND =
  "moon run tests/text_bidi_conformance --target native";
export const EXPECTED_PROVENANCE_PATH =
  "scripts/text-bidi/unicode-provenance.json";
export const EXPECTED_PROVENANCE_SHA256 =
  "5d61f70f8b45144d398f41df0be2ab4b9c975a3422f733540da15c65d29ca190";
export const EXPECTED_OUTPUTS = [
  {
    path: "moui_sun/text/bidi_tables.mbt",
    sha256: "00d717bb8d20b5a473daf427b019ea64c8b19f985c22e306b2a03c086be9cdbf",
  },
  {
    path: "tests/text_bidi_conformance/bt_cases.txt",
    sha256: "f876901d08ed395f8aff5bbe97dee734d1416b15d1b78ad13f7d6f003abb89af",
  },
  {
    path: "tests/text_bidi_conformance/bc_cases.txt",
    sha256: "3520cd5b5bcaf7e0e81e1872e364b28d7691437bf71f2617279efc4e00387827",
  },
  {
    path: "tests/text_bidi_conformance/class_ranges.txt",
    sha256: "d765dee37a52c5e066696b2e8c1e61f5ea44e9cbcdfb1eb351126b41d7eba22d",
  },
];
export const EXPECTED_PROVENANCE_RECORD = {
  generator: "node scripts/text-bidi/generate.mjs",
  unicodeVersion: "16.0.0",
  uax9Revision: "tr9-50",
  specificationUrl: "https://www.unicode.org/reports/tr9/tr9-50.html",
  sources: [
    {
      name: "DerivedBidiClass.txt",
      url: "https://www.unicode.org/Public/16.0.0/ucd/extracted/DerivedBidiClass.txt",
      sha256: "71ed943a49c58568d8d92e80ecc2ba2f06e62aee9c8ebb0e6e8bd2c3ed8b180e",
      lines: 2579,
      date: "2024-04-30",
      purpose: "official Bidi_Class ranges and @missing defaults",
    },
    {
      name: "BidiBrackets.txt",
      url: "https://www.unicode.org/Public/16.0.0/ucd/BidiBrackets.txt",
      sha256: "b8f32554c6f658821fb0ee742d21c5b1f2086b9bf13071fed04894b022f93d67",
      lines: 193,
      date: "2024-02-02",
      purpose: "official paired-bracket table",
    },
    {
      name: "BidiMirroring.txt",
      url: "https://www.unicode.org/Public/16.0.0/ucd/BidiMirroring.txt",
      sha256: "d7afdadd1bbd66f5a663ac0e8f7958f18fd9491fc0bc59ec5877cb82db71db7d",
      lines: 636,
      date: "2024-01-30",
      purpose: "official glyph-mirroring table",
    },
    {
      name: "UnicodeData.txt",
      url: "https://www.unicode.org/Public/16.0.0/ucd/UnicodeData.txt",
      sha256: "ff58e5823bd095166564a006e47d111130813dcf8bf234ef79fa51a870edb48f",
      lines: 40116,
      date: null,
      purpose: "official canonical-equivalent bracket decomposition facts",
    },
    {
      name: "BidiTest.txt",
      url: "https://www.unicode.org/Public/16.0.0/ucd/BidiTest.txt",
      sha256: "93e5eb9d88ca89dcf895f5576486a3363762ad2aa8f2db2fa56fe60cb82b9520",
      lines: 497590,
      date: "2024-04-30",
      purpose: "official UAX #9 property-token conformance cases",
    },
    {
      name: "BidiCharacterTest.txt",
      url: "https://www.unicode.org/Public/16.0.0/ucd/BidiCharacterTest.txt",
      sha256: "d04a51a90052dcd71c4e91ee5b3a9d973ee35c12406b5a99875ac8163c8f2804",
      lines: 96464,
      date: "2024-02-02",
      purpose: "official UAX #9 character-code conformance cases",
    },
  ],
  outputs: [
    EXPECTED_OUTPUTS[0],
    { ...EXPECTED_OUTPUTS[1], bytes: 7938060 },
    { ...EXPECTED_OUTPUTS[2], bytes: 6824587 },
    { ...EXPECTED_OUTPUTS[3], bytes: 16885 },
  ],
  tableStats: {
    derivedBidiClassCodepoints: 1114112,
    derivedBidiClassRanges: 1239,
    derivedBidiClassMissingLines: 24,
    derivedBidiClassDataLines: 2289,
    bracketRows: 128,
    mirrorRows: 428,
    bnRows: 32,
    bnCodepoints: 4016,
    classCounts: {
      BN: 4016,
      S: 3,
      B: 7,
      WS: 17,
      ON: 6751,
      ET: 92,
      ES: 12,
      CS: 15,
      EN: 178,
      L: 1095513,
      NSM: 2028,
      R: 3631,
      AN: 73,
      AL: 1767,
      LRE: 1,
      RLE: 1,
      PDF: 1,
      LRO: 1,
      RLO: 1,
      LRI: 1,
      RLI: 1,
      FSI: 1,
      PDI: 1,
    },
  },
  conformance: {
    bidiTestOfficialDataLines: 490846,
    bidiTestLevelsSections: 1328,
    bidiTestReorderSections: 1328,
    bidiTestExpandedCases: 770241,
    bidiCharacterDataLines: 91707,
  },
};
export const EXPECTED_PROVENANCE = {
  derivedbidiclass: EXPECTED_PROVENANCE_RECORD.sources[0].sha256,
  bidibrackets: EXPECTED_PROVENANCE_RECORD.sources[1].sha256,
  bidimirroring: EXPECTED_PROVENANCE_RECORD.sources[2].sha256,
  unicodedata: EXPECTED_PROVENANCE_RECORD.sources[3].sha256,
  biditest: EXPECTED_PROVENANCE_RECORD.sources[4].sha256,
  bidicharactertest: EXPECTED_PROVENANCE_RECORD.sources[5].sha256,
};
export const ZERO_CLAIMS = {
  multiParagraphP1P3: false,
  unexercisedX5aX5cX6aX6bOverflowEdges: false,
  l3L4GlyphRendering: false,
  fullTextShaping: false,
  paragraphLayoutParity: false,
  emojiColrParity: false,
  hostGlyphIdentity: false,
  icuHarfBuzzParity: false,
  physicalDesktopL3: false,
  hardwareGpu: false,
  quietHost: false,
  timing: false,
  measuredPresentMs: false,
  competitorParity: false,
  competitorSuperiority: false,
  adr0084GatePass: false,
  promotion: false,
  releaseApproval: false,
};
export const EXPECTED_CLASS_COUNTS = EXPECTED_PROVENANCE_RECORD.tableStats.classCounts;
export const EXPECTED_CLASS_TOKENS = Object.keys(EXPECTED_CLASS_COUNTS);

const CANONICAL_KEYS = [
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

const ARTIFACT_FILES = [
  "report.json",
  "run-1.stdout.txt",
  "run-2.stdout.txt",
  "runner.log",
  "summary.txt",
];

function require(condition, message) {
  if (!condition) throw new Error(message);
}

function sha256Bytes(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function sha256File(file) {
  return sha256Bytes(readFileSync(file));
}

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(",")}}`;
  }
  if (typeof value === "boolean" || typeof value === "string" || value === null) {
    return JSON.stringify(value);
  }
  require(typeof value === "number" && Number.isFinite(value), "cannot canonicalize non-finite value");
  return JSON.stringify(value);
}

function exactPlainObject(actual, keys, label) {
  require(actual && typeof actual === "object" && !Array.isArray(actual), `${label} must be an object`);
  require(
    canonicalJson(Object.keys(actual)) === canonicalJson(keys),
    `${label} must contain only the pinned fields`,
  );
}

function fnv1a64String(hash, text) {
  let next = hash;
  for (const byte of Buffer.from(text, "utf8")) {
    next ^= BigInt(byte);
    next = (next * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return next;
}

function fnvHex(value) {
  return value.toString(16).padStart(16, "0");
}

function splitFixtureFields(line) {
  return line.split(";").map((field) => field.trim());
}

function splitFixtureTokens(text) {
  return text.trim().length === 0 ? [] : text.trim().split(/\s+/);
}

function parseScalar(token, label) {
  require(/^[0-9A-F]{4,6}$/.test(token), `${label}: malformed codepoint ${token}`);
  const cp = Number.parseInt(token, 16);
  require(
    cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff),
    `${label}: invalid Unicode scalar ${token}`,
  );
  require(token === cp.toString(16).toUpperCase().padStart(4, "0"), `${label}: non-canonical codepoint ${token}`);
  return cp;
}

export function validateBTFixtureText(text) {
  require(typeof text === "string", "BT fixture must be text");
  require(text.length > 0 && text.endsWith("\n") && !text.endsWith("\n\n"), "BT fixture must end with exactly one newline");
  require(!text.includes("\r") && !text.includes("#"), "BT fixture must use stripped LF lines");
  const lines = text.slice(0, -1).split("\n");
  let dataLines = 0;
  let levelsSections = 0;
  let reorderSections = 0;
  let expanded = 0;
  let expectedLevels = [];
  let expectedReorder = [];
  let haveLevels = false;
  let haveReorder = false;
  let checksum = 0xcbf29ce484222325n;
  for (const line of lines) {
    if (line.startsWith("@Levels:")) {
      expectedLevels = splitFixtureTokens(line.slice("@Levels:".length));
      levelsSections += 1;
      haveLevels = true;
      continue;
    }
    if (line.startsWith("@Reorder:")) {
      expectedReorder = splitFixtureTokens(line.slice("@Reorder:".length));
      reorderSections += 1;
      haveReorder = true;
      continue;
    }
    require(!line.startsWith("@"), `BT fixture: unexpected directive ${line}`);
    require(haveLevels && haveReorder, "BT fixture: case before section directives");
    const fields = splitFixtureFields(line);
    require(fields.length === 2, "BT fixture: malformed data line");
    const tokens = splitFixtureTokens(fields[0]);
    require(tokens.length > 0, "BT fixture: empty case");
    for (const token of tokens) {
      require(EXPECTED_CLASS_TOKENS.includes(token), `BT fixture: unknown class token ${token}`);
    }
    require(tokens.length === expectedLevels.length, "BT fixture: level count mismatch");
    for (const level of expectedLevels) {
      require(level === "x" || /^\d+$/.test(level), `BT fixture: malformed expected level ${level}`);
    }
    const seen = new Set();
    for (const indexToken of expectedReorder) {
      require(/^\d+$/.test(indexToken), `BT fixture: malformed reorder index ${indexToken}`);
      const index = Number(indexToken);
      require(index >= 0 && index < tokens.length && !seen.has(index), "BT fixture: invalid or duplicate reorder index");
      seen.add(index);
    }
    require(/^[1-7]$/.test(fields[1]), `BT fixture: invalid bitset ${fields[1]}`);
    const bitset = Number.parseInt(fields[1], 16);
    dataLines += 1;
    const bases = [];
    if ((bitset & 1) !== 0) bases.push(2);
    if ((bitset & 2) !== 0) bases.push(0);
    if ((bitset & 4) !== 0) bases.push(1);
    for (const base of bases) {
      expanded += 1;
      const id = `BT-${String(expanded).padStart(6, "0")}`;
      checksum = fnv1a64String(
        checksum,
        `${id}|bidi-test|${base}|${expectedLevels.join(",")}|${expectedReorder.join(",")}|1\n`,
      );
    }
  }
  require(dataLines === EXPECTED_BT_DATA_LINES, `BT fixture: expected ${EXPECTED_BT_DATA_LINES} data lines, got ${dataLines}`);
  require(levelsSections === EXPECTED_BT_SECTIONS && reorderSections === EXPECTED_BT_SECTIONS, "BT fixture: wrong section count");
  require(expanded === EXPECTED_BT_CASES, `BT fixture: expected ${EXPECTED_BT_CASES} expanded cases, got ${expanded}`);
  return { dataLines, sections: levelsSections, cases: expanded, checksum: fnvHex(checksum), initialState: checksum };
}

export function validateBCFixtureText(text, initialHash = 0xcbf29ce484222325n) {
  require(typeof text === "string", "BC fixture must be text");
  require(text.length > 0 && text.endsWith("\n") && !text.endsWith("\n\n"), "BC fixture must end with exactly one newline");
  require(!text.includes("\r") && !text.includes("#"), "BC fixture must use stripped LF lines");
  const lines = text.slice(0, -1).split("\n");
  require(lines.length === EXPECTED_BC_CASES, `BC fixture: expected ${EXPECTED_BC_CASES} lines, got ${lines.length}`);
  let checksum = initialHash;
  for (let index = 0; index < lines.length; index += 1) {
    const fields = splitFixtureFields(lines[index]);
    require(fields.length === 5, `BC fixture line ${index + 1}: malformed row`);
    const inputs = splitFixtureTokens(fields[0]);
    require(inputs.length > 0, `BC fixture line ${index + 1}: empty input`);
    for (const token of inputs) parseScalar(token, `BC fixture line ${index + 1}`);
    const base = fields[1];
    const paragraphLevel = fields[2];
    require(base === "0" || base === "1" || base === "2", `BC fixture line ${index + 1}: bad base ${base}`);
    require(paragraphLevel === "0" || paragraphLevel === "1", `BC fixture line ${index + 1}: bad paragraph level`);
    const levels = splitFixtureTokens(fields[3]);
    const reorder = splitFixtureTokens(fields[4]);
    require(levels.length === inputs.length, `BC fixture line ${index + 1}: level count mismatch`);
    for (const level of levels) require(level === "x" || /^\d+$/.test(level), `BC fixture line ${index + 1}: bad level ${level}`);
    const seen = new Set();
    for (const token of reorder) {
      require(/^\d+$/.test(token), `BC fixture line ${index + 1}: bad reorder ${token}`);
      const value = Number(token);
      require(value >= 0 && value < inputs.length && !seen.has(value), `BC fixture line ${index + 1}: invalid reorder index`);
      seen.add(value);
    }
    const id = `BC-${String(index + 1).padStart(6, "0")}`;
    checksum = fnv1a64String(
      checksum,
      `${id}|bidi-character-test|${base}|${levels.join(",")}|${reorder.join(",")}|1\n`,
    );
  }
  require(fnvHex(checksum) === EXPECTED_CHECKSUM, `official fixture result checksum ${fnvHex(checksum)} != ${EXPECTED_CHECKSUM}`);
  return { cases: lines.length, checksum: fnvHex(checksum), initialState: checksum };
}

export function validateClassFixtureText(text) {
  require(typeof text === "string", "class fixture must be text");
  require(text.length > 0 && text.endsWith("\n") && !text.endsWith("\n\n"), "class fixture must end with exactly one newline");
  require(!text.includes("\r") && !text.includes("#"), "class fixture must use stripped LF lines");
  const lines = text.slice(0, -1).split("\n");
  require(lines.length === EXPECTED_CLASS_RANGES, `class fixture: expected ${EXPECTED_CLASS_RANGES} ranges, got ${lines.length}`);
  const counts = Object.fromEntries(EXPECTED_CLASS_TOKENS.map((token) => [token, 0]));
  let expectedStart = 0;
  for (const line of lines) {
    const fields = line.split(" ");
    require(fields.length === 3, "class fixture: malformed range row");
    const start = parseScalar(fields[0], "class fixture");
    const end = parseScalar(fields[1], "class fixture");
    require(start === expectedStart && start <= end, `class fixture: non-contiguous or reversed range at ${fields[0]}`);
    const token = fields[2];
    require(EXPECTED_CLASS_TOKENS.includes(token), `class fixture: unknown token ${token}`);
    counts[token] += end - start + 1;
    expectedStart = end + 1;
  }
  require(expectedStart === EXPECTED_CLASS_CODEPOINTS, "class fixture: ranges do not cover all 1,114,112 codepoints");
  require(canonicalJson(counts) === canonicalJson(EXPECTED_CLASS_COUNTS), "class fixture: class counts do not match official 16.0.0 totals");
  return {
    codepoints: EXPECTED_CLASS_CODEPOINTS,
    ranges: lines.length,
    counts,
    bnRanges: lines.filter((line) => line.endsWith(" BN")).length,
    bnCodepoints: counts.BN,
  };
}

export function validateProvenanceRecord(provenance) {
  require(
    canonicalJson(provenance) === canonicalJson(EXPECTED_PROVENANCE_RECORD),
    "generated Unicode provenance does not match the pinned official record",
  );
}

export function validateProvenanceOnDisk(root = ROOT) {
  const file = path.join(root, EXPECTED_PROVENANCE_PATH);
  require(existsSync(file), "missing generated Unicode provenance file");
  require(sha256File(file) === EXPECTED_PROVENANCE_SHA256, "provenance SHA-256 does not match the pinned record");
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
    require(sha256File(outputFile) === output.sha256, `generated output hash does not match pinned provenance: ${output.path}`);
  }
  return provenance;
}

export function validateFixtureOnDisk(root = ROOT) {
  validateProvenanceOnDisk(root);
  const btPath = path.join(root, EXPECTED_OUTPUTS[1].path);
  const bcPath = path.join(root, EXPECTED_OUTPUTS[2].path);
  const classPath = path.join(root, EXPECTED_OUTPUTS[3].path);
  const bt = validateBTFixtureText(readFileSync(btPath, "utf8"));
  const bc = validateBCFixtureText(readFileSync(bcPath, "utf8"), bt.initialState);
  const classTable = validateClassFixtureText(readFileSync(classPath, "utf8"));
  require(bc.checksum === EXPECTED_CHECKSUM, "official fixture checksum does not match pinned result checksum");
  return { bt, bc, classTable };
}

export function validateCanonicalOutput(stdout, expectedChecksum = EXPECTED_CHECKSUM) {
  require(typeof stdout === "string", "executable stdout must be text");
  require(stdout.endsWith("\n") && !stdout.endsWith("\n\n"), "canonical stdout must end with exactly one newline");
  require(!stdout.includes("\r"), "canonical stdout must use LF line endings");
  const lines = stdout.slice(0, -1).split("\n");
  require(lines.length === CANONICAL_KEYS.length, `canonical stdout must contain exactly ${CANONICAL_KEYS.length} lines`);
  const values = {};
  for (let index = 0; index < lines.length; index += 1) {
    const key = CANONICAL_KEYS[index];
    require(lines[index].startsWith(`${key}=`), `canonical stdout line ${index + 1} must begin with ${key}=`);
    values[key] = lines[index].slice(key.length + 1);
    require(values[key].length > 0, `canonical field ${key} is empty`);
  }

  const requireCount = (key, expected) => {
    require(/^\d+$/.test(values[key]) && Number(values[key]) === expected, `canonical ${key} must be ${expected}`);
  };
  require(values.kind === EXPECTED_CANONICAL_KIND, "canonical report kind does not match");
  require(values.source === EXPECTED_SOURCE, "canonical source does not match");
  requireCount("bidi-test.cases", EXPECTED_BT_CASES);
  requireCount("bidi-test.passed", EXPECTED_BT_CASES);
  requireCount("bidi-test.failed", 0);
  requireCount("bidi-character-test.cases", EXPECTED_BC_CASES);
  requireCount("bidi-character-test.passed", EXPECTED_BC_CASES);
  requireCount("bidi-character-test.failed", 0);
  requireCount("class-table.codepoints", EXPECTED_CLASS_CODEPOINTS);
  requireCount("class-table.matched", EXPECTED_CLASS_CODEPOINTS);
  requireCount("class-table.mismatched", 0);
  requireCount("class-table.ranges", EXPECTED_CLASS_RANGES);
  requireCount("brackets.rows", EXPECTED_BRACKETS);
  requireCount("mirrors.rows", EXPECTED_MIRRORS);
  requireCount("bn.ranges", EXPECTED_BN_RANGES);
  requireCount("bn.codepoints", EXPECTED_BN_CODEPOINTS);
  for (const fixture of ["bidi-test", "bidi-character-test"]) {
    for (const feature of ["level", "removed", "value", "reorder", "base", "class"]) {
      require(/^\d+$/.test(values[`${fixture}.${feature}.mismatch`]) && Number(values[`${fixture}.${feature}.mismatch`]) === 0, `canonical ${fixture}.${feature}.mismatch must be 0`);
    }
  }
  require(/^[0-9a-f]{16}$/.test(values["checksum.fnv1a64"]), "canonical checksum must be 16 lowercase hexadecimal digits");
  require(values["checksum.fnv1a64"] === expectedChecksum, "canonical checksum does not match the independent expected-result checksum");
  require(values.firstFailures === "none", "canonical firstFailures must be none");
  for (const [name, digest] of Object.entries(EXPECTED_PROVENANCE)) {
    require(values[`provenance.${name}.sha256`] === digest, `canonical provenance.${name}.sha256 does not match official Unicode 16.0.0`);
  }
  return {
    kind: values.kind,
    source: values.source,
    bidiTest: {
      cases: EXPECTED_BT_CASES,
      passed: EXPECTED_BT_CASES,
      failed: 0,
      mismatches: { level: 0, removed: 0, value: 0, reorder: 0, base: 0, class: 0 },
    },
    bidiCharacterTest: {
      cases: EXPECTED_BC_CASES,
      passed: EXPECTED_BC_CASES,
      failed: 0,
      mismatches: { level: 0, removed: 0, value: 0, reorder: 0, base: 0, class: 0 },
    },
    classTable: { codepoints: EXPECTED_CLASS_CODEPOINTS, matched: EXPECTED_CLASS_CODEPOINTS, mismatched: 0, ranges: EXPECTED_CLASS_RANGES },
    tables: { brackets: EXPECTED_BRACKETS, mirrors: EXPECTED_MIRRORS, bnRanges: EXPECTED_BN_RANGES, bnCodepoints: EXPECTED_BN_CODEPOINTS },
    checksum: values["checksum.fnv1a64"],
    firstFailures: [],
    provenance: { ...EXPECTED_PROVENANCE },
  };
}

function canonicalOutputText(overrides = {}) {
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
  return `${CANONICAL_KEYS.map((key) => `${key}=${values[key]}`).join("\n")}\n`;
}

export function validateReport(report, root = ROOT) {
  exactPlainObject(report, [
    "kind",
    "source",
    "status",
    "command",
    "fixtures",
    "provenanceSha256",
    "conformance",
    "repeat",
    "claims",
  ], "report");
  require(report.kind === EXPECTED_REPORT_KIND, "report kind does not match");
  require(report.source === EXPECTED_SOURCE, "report source does not match");
  require(report.status === "passed", "report status must be passed");
  require(report.command === EXPECTED_COMMAND, "report command does not match");
  exactPlainObject(report.fixtures, ["btSha256", "bcSha256", "classSha256", "tablesSha256", "provenanceSha256"], "report.fixtures");
  require(report.fixtures.btSha256 === EXPECTED_OUTPUTS[1].sha256, "report BT fixture SHA-256 mismatch");
  require(report.fixtures.bcSha256 === EXPECTED_OUTPUTS[2].sha256, "report BC fixture SHA-256 mismatch");
  require(report.fixtures.classSha256 === EXPECTED_OUTPUTS[3].sha256, "report class fixture SHA-256 mismatch");
  require(report.fixtures.tablesSha256 === EXPECTED_OUTPUTS[0].sha256, "report tables SHA-256 mismatch");
  require(report.fixtures.provenanceSha256 === EXPECTED_PROVENANCE_SHA256, "report provenance SHA-256 mismatch");
  require(report.provenanceSha256 === EXPECTED_PROVENANCE_SHA256, "report top-level provenance SHA-256 mismatch");
  validateProvenanceOnDisk(root);

  require(
    canonicalJson(report.conformance) === canonicalJson(validateCanonicalOutput(canonicalOutputText())),
    "report conformance facts do not match the complete canonical pass record",
  );
  exactPlainObject(report.repeat, ["runs", "stdoutIdentical", "stdoutSha256"], "report.repeat");
  require(report.repeat.runs === 2 && report.repeat.stdoutIdentical === true, "report repeat must prove two identical runs");
  require(
    Array.isArray(report.repeat.stdoutSha256) &&
      report.repeat.stdoutSha256.length === 2 &&
      report.repeat.stdoutSha256[0] === report.repeat.stdoutSha256[1] &&
      /^[0-9a-f]{64}$/.test(report.repeat.stdoutSha256[0]),
    "report repeat stdout SHA-256 must contain two equal SHA-256 digests",
  );
  require(
    canonicalJson(report.claims) === canonicalJson(ZERO_CLAIMS),
    "report claims must remain the pinned honest zero claims",
  );
  return report;
}

function serializeReport(report) {
  return `${JSON.stringify(report, null, 2)}\n`;
}

function summaryText(report, stdoutSha256, reportSha256) {
  return [
    `kind=${EXPECTED_REPORT_KIND}`,
    "status=passed",
    `source=${EXPECTED_SOURCE}`,
    `bidi-test.passed=${report.conformance.bidiTest.passed}/${report.conformance.bidiTest.cases}`,
    `bidi-character-test.passed=${report.conformance.bidiCharacterTest.passed}/${report.conformance.bidiCharacterTest.cases}`,
    `class-table.matched=${report.conformance.classTable.matched}/${report.conformance.classTable.codepoints}`,
    `brackets=${report.conformance.tables.brackets}`,
    `mirrors=${report.conformance.tables.mirrors}`,
    `bn.codepoints=${report.conformance.tables.bnCodepoints}`,
    `checksum=${report.conformance.checksum}`,
    "firstFailures=none",
    `repeatByteIdentical=true`,
    `stdout.sha256=${stdoutSha256}`,
    `report.sha256=${reportSha256}`,
  ].join("\n") + "\n";
}

function writeManifest(outDir) {
  const files = ARTIFACT_FILES.map((relative) => {
    const full = path.join(outDir, relative);
    const bytes = readFileSync(full);
    return { path: relative, bytes: bytes.length, sha256: sha256Bytes(bytes) };
  });
  const manifest = { kind: "moui-sun-text-bidi-conformance-artifact", files };
  writeFileSync(path.join(outDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  return manifest;
}

function validateManifest(outDir) {
  const manifestPath = path.join(outDir, "manifest.json");
  require(existsSync(manifestPath), "artifact manifest is missing");
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch (error) {
    throw new Error(`artifact manifest is corrupt: ${error.message}`);
  }
  exactPlainObject(manifest, ["kind", "files"], "artifact manifest");
  require(manifest.kind === "moui-sun-text-bidi-conformance-artifact", "artifact manifest kind mismatch");
  require(Array.isArray(manifest.files), "artifact manifest files must be an array");
  require(manifest.files.length === ARTIFACT_FILES.length, "artifact manifest file count mismatch");
  const seen = new Set();
  for (let index = 0; index < ARTIFACT_FILES.length; index += 1) {
    const entry = manifest.files[index];
    const expectedPath = ARTIFACT_FILES[index];
    require(
      entry && typeof entry === "object" && !Array.isArray(entry) &&
        canonicalJson(Object.keys(entry)) === canonicalJson(["path", "bytes", "sha256"]),
      `artifact manifest entry ${index} must contain only path, bytes, sha256`,
    );
    require(entry.path === expectedPath && !seen.has(entry.path), `artifact manifest entry ${index} has wrong path`);
    seen.add(entry.path);
    const file = path.join(outDir, entry.path);
    require(existsSync(file), `artifact file is missing: ${entry.path}`);
    const bytes = readFileSync(file);
    require(entry.bytes === bytes.length, `artifact file byte count mismatch: ${entry.path}`);
    require(entry.sha256 === sha256Bytes(bytes), `artifact file SHA-256 mismatch: ${entry.path}`);
  }
  return manifest;
}

export function validateArtifactDirectory(outDir, root = ROOT, options = {}) {
  require(existsSync(outDir), "artifact directory is missing");
  validateManifest(outDir);
  let report;
  try {
    report = JSON.parse(readFileSync(path.join(outDir, "report.json"), "utf8"));
  } catch (error) {
    throw new Error(`report is corrupt or missing: ${error.message}`);
  }
  validateReport(report, root);
  const fixtureFacts =
    options.validateFixtures === false ? null : validateFixtureOnDisk(root);
  if (fixtureFacts !== null) {
    require(fixtureFacts.bt.cases === EXPECTED_BT_CASES && fixtureFacts.bc.cases === EXPECTED_BC_CASES, "fixture totals do not match the report");
  }
  const run1 = readFileSync(path.join(outDir, "run-1.stdout.txt"));
  const run2 = readFileSync(path.join(outDir, "run-2.stdout.txt"));
  require(run1.equals(run2), "artifact run stdout files are not byte-identical");
  validateCanonicalOutput(run1.toString("utf8"));
  require(report.repeat.stdoutSha256[0] === sha256Bytes(run1), "report repeat stdout SHA-256 does not match run-1.stdout.txt");
  require(report.repeat.stdoutSha256[1] === sha256Bytes(run2), "report repeat stdout SHA-256 does not match run-2.stdout.txt");
  const summary = readFileSync(path.join(outDir, "summary.txt"), "utf8");
  require(summary.includes("status=passed") && summary.includes("repeatByteIdentical=true"), "summary must record a repeat-identical pass");
  require(summary.includes(`checksum=${EXPECTED_CHECKSUM}`), "summary checksum mismatch");
  require(summary.includes(`stdout.sha256=${sha256Bytes(run1)}`), "summary stdout SHA-256 mismatch");
  require(summary.includes(`report.sha256=${sha256File(path.join(outDir, "report.json"))}`), "summary report SHA-256 mismatch");
  return { report, fixtureFacts };
}

export function validateArtifacts(outDirs, root = ROOT) {
  require(Array.isArray(outDirs) && outDirs.length >= 1 && outDirs.length <= 2, "validateArtifacts accepts one or two artifact directories");
  const verified = outDirs.map((dir) => validateArtifactDirectory(dir, root));
  if (outDirs.length === 2) {
    for (const name of [...ARTIFACT_FILES, "manifest.json"]) {
      const first = readFileSync(path.join(outDirs[0], name));
      const second = readFileSync(path.join(outDirs[1], name));
      require(first.equals(second), `repeat artifact files are not byte-identical: ${name}`);
    }
  }
  return verified;
}

export function runConformance(options = {}) {
  const root = options.root ?? ROOT;
  const outDir = options.outDir;
  require(typeof outDir === "string" && outDir.length > 0, "runConformance requires outDir");
  const moonCommand = options.moonCommand ?? "moon";
  const fixtureFacts = validateFixtureOnDisk(root);
  require(fixtureFacts.bt.cases === EXPECTED_BT_CASES && fixtureFacts.bc.cases === EXPECTED_BC_CASES, "fixture totals do not match expected official totals");
  require(fixtureFacts.classTable.ranges === EXPECTED_CLASS_RANGES, "class fixture range count mismatch");
  require(fixtureFacts.classTable.bnRanges === EXPECTED_BN_RANGES && fixtureFacts.classTable.bnCodepoints === EXPECTED_BN_CODEPOINTS, "BN fixture totals mismatch");

  const captures = [];
  for (let run = 1; run <= 2; run += 1) {
    const result = spawnSync(
      moonCommand,
      ["run", "tests/text_bidi_conformance", "--target", "native"],
      { cwd: root, encoding: "utf8", maxBuffer: 8 * 1024 * 1024 },
    );
    require(!result.error && result.status === 0, `native conformance run ${run} failed: ${result.error?.message ?? result.stderr}`);
    captures.push(result.stdout);
  }
  require(captures[0] === captures[1], "native conformance runs did not emit byte-identical stdout; refusing pass");
  const verified = validateCanonicalOutput(captures[0]);
  require(verified.checksum === fixtureFacts.bc.checksum, "canonical result checksum differs from official fixture result checksum");

  mkdirSync(outDir, { recursive: true });
  const stdoutBytes = Buffer.from(captures[0], "utf8");
  const stdoutSha256 = sha256Bytes(stdoutBytes);
  writeFileSync(path.join(outDir, "run-1.stdout.txt"), stdoutBytes);
  writeFileSync(path.join(outDir, "run-2.stdout.txt"), stdoutBytes);
  const report = {
    kind: EXPECTED_REPORT_KIND,
    source: EXPECTED_SOURCE,
    status: "passed",
    command: EXPECTED_COMMAND,
    fixtures: {
      btSha256: EXPECTED_OUTPUTS[1].sha256,
      bcSha256: EXPECTED_OUTPUTS[2].sha256,
      classSha256: EXPECTED_OUTPUTS[3].sha256,
      tablesSha256: EXPECTED_OUTPUTS[0].sha256,
      provenanceSha256: EXPECTED_PROVENANCE_SHA256,
    },
    provenanceSha256: EXPECTED_PROVENANCE_SHA256,
    conformance: verified,
    repeat: { runs: 2, stdoutIdentical: true, stdoutSha256: [stdoutSha256, stdoutSha256] },
    claims: ZERO_CLAIMS,
  };
  const reportText = serializeReport(report);
  writeFileSync(path.join(outDir, "report.json"), reportText, "utf8");
  writeFileSync(
    path.join(outDir, "runner.log"),
    [
      `command=${EXPECTED_COMMAND}`,
      "runs=2",
      `run1.stdout.sha256=${stdoutSha256}`,
      `run2.stdout.sha256=${stdoutSha256}`,
      "stdoutByteIdentical=true",
      `checksum=${verified.checksum}`,
      "status=passed",
    ].join("\n") + "\n",
    "utf8",
  );
  const reportSha256 = sha256Bytes(Buffer.from(reportText, "utf8"));
  writeFileSync(
    path.join(outDir, "summary.txt"),
    summaryText(report, stdoutSha256, reportSha256),
    "utf8",
  );
  writeManifest(outDir);
  validateArtifactDirectory(outDir, root, { validateFixtures: false });
  return report;
}

function parseArgs(argv) {
  let outDir = path.join(ROOT, "artifacts/text-bidi-conformance");
  let moonCommand = "moon";
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--out-dir") {
      require(argv[index + 1], "--out-dir requires a path");
      outDir = path.resolve(argv[index + 1]);
      index += 1;
    } else if (arg === "--moon-command") {
      require(argv[index + 1], "--moon-command requires a path");
      moonCommand = path.resolve(argv[index + 1]);
      index += 1;
    } else {
      throw new Error(`unknown argument ${arg}`);
    }
  }
  return { outDir, moonCommand };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const report = runConformance(options);
  process.stdout.write(
    [
      "kind=moui-sun-text-bidi-conformance-runner",
      "status=passed",
      `runs=${report.repeat.runs}`,
      "stdoutByteIdentical=true",
      `bidi-test.passed=${report.conformance.bidiTest.passed}/${report.conformance.bidiTest.cases}`,
      `bidi-character-test.passed=${report.conformance.bidiCharacterTest.passed}/${report.conformance.bidiCharacterTest.cases}`,
      `class-table.matched=${report.conformance.classTable.matched}/${report.conformance.classTable.codepoints}`,
      `checksum=${report.conformance.checksum}`,
      "firstFailures=none",
    ].join("\n") + "\n",
  );
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((error) => {
    process.stderr.write(`bidi conformance runner error: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
