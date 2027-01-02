#!/usr/bin/env node
// Deterministic Unicode 16.0.0 UAX #9 table and conformance-fixture generator.
// Official Unicode files are downloaded to a temporary directory, checked by
// header, SHA-256, and line count, and never committed. The checked-in text
// fixtures are compact derived files stripped of official comments.

import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export const SOURCES = [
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
];

const CLASS_TOKENS = {
  Left_To_Right: "L",
  Right_To_Left: "R",
  Arabic_Letter: "AL",
  European_Number: "EN",
  Arabic_Number: "AN",
  European_Separator: "ES",
  European_Terminator: "ET",
  Common_Separator: "CS",
  Paragraph_Separator: "B",
  Segment_Separator: "S",
  White_Space: "WS",
  Other_Neutral: "ON",
  Nonspacing_Mark: "NSM",
  Boundary_Neutral: "BN",
  Left_To_Right_Embedding: "LRE",
  Right_To_Left_Embedding: "RLE",
  Left_To_Right_Override: "LRO",
  Right_To_Left_Override: "RLO",
  Pop_Directional_Format: "PDF",
  Left_To_Right_Isolate: "LRI",
  Right_To_Left_Isolate: "RLI",
  First_Strong_Isolate: "FSI",
  Pop_Directional_Isolate: "PDI",
};

export const EXPECTED_CLASS_COUNTS = {
  L: 1095513,
  R: 3631,
  AL: 1767,
  EN: 178,
  AN: 73,
  ES: 12,
  ET: 92,
  CS: 15,
  B: 7,
  S: 3,
  WS: 17,
  ON: 6751,
  NSM: 2028,
  BN: 4016,
  LRE: 1,
  RLE: 1,
  LRO: 1,
  RLO: 1,
  PDF: 1,
  LRI: 1,
  RLI: 1,
  FSI: 1,
  PDI: 1,
};

const EXPECTED_DATA_LINES = {
  "BidiTest.txt": 490846,
  "BidiCharacterTest.txt": 91707,
};

function require(condition, message) {
  if (!condition) throw new Error(message);
}

function sha256Bytes(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function sha256Text(text) {
  return sha256Bytes(Buffer.from(text, "utf8"));
}

function hex4(cp) {
  return `0x${cp.toString(16).toUpperCase().padStart(4, "0")}`;
}

function hexSeq(cp) {
  return cp.toString(16).toUpperCase().padStart(4, "0");
}

function lineCount(text) {
  return (text.match(/\n/g) ?? []).length;
}

function parseHeaderDate(text) {
  const match = text.match(/^# Date: ([0-9-]+)/m);
  return match ? match[1] : null;
}

function parseCodepointRange(text, file) {
  const match = /^([0-9A-F]{4,6})(?:\.\.([0-9A-F]{4,6}))?$/.exec(text.trim());
  require(match, `${file}: malformed codepoint range ${text}`);
  const start = Number.parseInt(match[1], 16);
  const end = match[2] ? Number.parseInt(match[2], 16) : start;
  require(start <= end && end <= 0x10ffff, `${file}: invalid codepoint range ${text}`);
  return [start, end];
}

function parseDerivedBidiClass(text) {
  // @missing lines are comments in the official file, and every one must be
  // parsed before explicit rows override the defaults.
  const classes = Array(0x110000).fill("L");
  let missingLines = 0;
  let dataLines = 0;
  let previousMissingEnd = -1;
  for (const rawLine of text.split("\n")) {
    if (!rawLine.includes("@missing:")) continue;
    missingLines += 1;
    const match = /@missing:\s*([0-9A-F]{4,6})(?:\.\.([0-9A-F]{4,6}))?;\s*([A-Za-z_]+)/.exec(
      rawLine,
    );
    require(match, "DerivedBidiClass.txt: malformed @missing line");
    const token = CLASS_TOKENS[match[3]];
    require(token, `DerivedBidiClass.txt: unknown @missing property ${match[3]}`);
    const start = Number.parseInt(match[1], 16);
    const end = match[2] ? Number.parseInt(match[2], 16) : start;
    require(start <= end, "DerivedBidiClass.txt: reversed @missing range");
    if (start === 0 && end === 0x10ffff) {
      require(missingLines === 1, "DerivedBidiClass.txt: global default must come first");
      classes.fill(token);
    } else {
      require(start > previousMissingEnd, "DerivedBidiClass.txt: @missing ranges must be ordered and disjoint");
      classes.fill(token, start, end + 1);
      previousMissingEnd = end;
    }
  }
  require(missingLines === 24, `DerivedBidiClass.txt: expected 24 @missing lines, got ${missingLines}`);
  for (const rawLine of text.split("\n")) {
    const line = rawLine.split("#")[0].trim();
    if (!line || line.startsWith("@")) continue;
    dataLines += 1;
    const fields = line.split(";").map((field) => field.trim());
    require(fields.length >= 2, "DerivedBidiClass.txt: malformed data line");
    const [start, end] = parseCodepointRange(fields[0], "DerivedBidiClass.txt");
    const token = CLASS_TOKENS[fields[1]] || fields[1];
    require(
      Object.values(CLASS_TOKENS).includes(token),
      `DerivedBidiClass.txt: unknown Bidi_Class ${fields[1]}`,
    );
    classes.fill(token, start, end + 1);
  }
  require(dataLines === 2289, `DerivedBidiClass.txt: expected 2289 explicit rows, got ${dataLines}`);

  const ranges = [];
  let rangeStart = 0;
  let current = classes[0];
  for (let cp = 1; cp < 0x110000; cp += 1) {
    if (classes[cp] !== current) {
      ranges.push([rangeStart, cp - 1, current]);
      rangeStart = cp;
      current = classes[cp];
    }
  }
  ranges.push([rangeStart, 0x10ffff, current]);

  const counts = {};
  for (const range of ranges) {
    counts[range[2]] = (counts[range[2]] ?? 0) + range[1] - range[0] + 1;
  }
  for (const [token, expected] of Object.entries(EXPECTED_CLASS_COUNTS)) {
    require(counts[token] === expected, `DerivedBidiClass.txt: count ${token} ${counts[token]} != ${expected}`);
  }
  require(ranges.length === 1239, `DerivedBidiClass.txt: expected 1239 merged ranges, got ${ranges.length}`);
  require(counts.BN === 4016, "DerivedBidiClass.txt: unexpected BN codepoint count");
  return { classes, ranges, counts, missingLines, dataLines };
}

function parseBrackets(text) {
  const rows = [];
  for (const rawLine of text.split("\n")) {
    const line = rawLine.split("#")[0].trim();
    if (!line || line.startsWith("@")) continue;
    const fields = line.split(";").map((field) => field.trim());
    require(fields.length === 3, "BidiBrackets.txt: malformed row");
    const cp = Number.parseInt(fields[0], 16);
    const paired = Number.parseInt(fields[1], 16);
    const kind = fields[2] === "o" ? 0 : fields[2] === "c" ? 1 : null;
    require(kind !== null, `BidiBrackets.txt: unknown bracket type ${fields[2]}`);
    rows.push([cp, paired, kind]);
  }
  rows.sort((left, right) => left[0] - right[0]);
  require(rows.length === 128, `BidiBrackets.txt: expected 128 rows, got ${rows.length}`);
  return rows;
}

function parseMirroring(text) {
  const rows = [];
  for (const rawLine of text.split("\n")) {
    const line = rawLine.split("#")[0].trim();
    if (!line || line.startsWith("@")) continue;
    const fields = line.split(";").map((field) => field.trim());
    require(fields.length === 2, "BidiMirroring.txt: malformed row");
    rows.push([Number.parseInt(fields[0], 16), Number.parseInt(fields[1], 16)]);
  }
  rows.sort((left, right) => left[0] - right[0]);
  require(rows.length === 428, `BidiMirroring.txt: expected 428 rows, got ${rows.length}`);
  return rows;
}

function verifyCanonicalBracketFacts(unicodeData) {
  const canonical = new Map();
  for (const rawLine of unicodeData.split("\n")) {
    if (!rawLine) continue;
    const fields = rawLine.split(";");
    require(fields.length >= 6, "UnicodeData.txt: malformed row");
    const cp = Number.parseInt(fields[0], 16);
    const decomposition = fields[5];
    if (!decomposition || decomposition.startsWith("<") || decomposition.includes(" ")) continue;
    canonical.set(cp, Number.parseInt(decomposition, 16));
  }
  require(canonical.get(0x2329) === 0x3008, "UnicodeData.txt: U+2329 canonical equivalent changed");
  require(canonical.get(0x232a) === 0x3009, "UnicodeData.txt: U+232A canonical equivalent changed");
  const equivalents = [...canonical.entries()].filter(([cp]) => cp === 0x2329 || cp === 0x232a);
  require(equivalents.length === 2, "UnicodeData.txt: unexpected canonical bracket equivalents");
}

function stripOfficialComments(text) {
  const kept = [];
  for (const rawLine of text.split("\n")) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    kept.push(trimmed);
  }
  return kept;
}

function buildBidiTestFixture(text) {
  const lines = stripOfficialComments(text);
  let dataLines = 0;
  let levelsLines = 0;
  let reorderLines = 0;
  let expandedCases = 0;
  for (const line of lines) {
    if (line.startsWith("@Levels:")) {
      levelsLines += 1;
    } else if (line.startsWith("@Reorder:")) {
      reorderLines += 1;
    } else if (!line.startsWith("@")) {
      dataLines += 1;
      const fields = line.split(";").map((field) => field.trim());
      require(fields.length === 2, `BidiTest.txt: malformed data line ${line}`);
      const bitset = Number.parseInt(fields[1], 16);
      require((bitset & ~7) === 0 && bitset > 0, `BidiTest.txt: invalid bitset ${fields[1]}`);
      expandedCases += (bitset & 1 ? 1 : 0) + (bitset & 2 ? 1 : 0) + (bitset & 4 ? 1 : 0);
    }
  }
  require(dataLines === EXPECTED_DATA_LINES["BidiTest.txt"], "BidiTest.txt: unexpected data line count");
  require(levelsLines === 1328 && reorderLines === 1328, "BidiTest.txt: unexpected section count");
  require(expandedCases === 770241, `BidiTest.txt: expected 770241 expanded cases, got ${expandedCases}`);
  return { lines, dataLines, levelsLines, reorderLines, expandedCases };
}

function buildBidiCharacterFixture(text) {
  const lines = stripOfficialComments(text);
  let dataLines = 0;
  for (const line of lines) {
    const fields = line.split(";").map((field) => field.trim());
    require(fields.length === 5, `BidiCharacterTest.txt: malformed line ${line}`);
    require(/^[0-9A-F]{4,6}(?: [0-9A-F]{4,6})*$/.test(fields[0]), "BidiCharacterTest.txt: bad input");
    require(fields[1] === "0" || fields[1] === "1" || fields[1] === "2", "BidiCharacterTest.txt: bad base");
    dataLines += 1;
  }
  require(dataLines === EXPECTED_DATA_LINES["BidiCharacterTest.txt"], "BidiCharacterTest.txt: unexpected data line count");
  return { lines, dataLines };
}

export function renderTables(parsed) {
  const classRows = parsed.classRanges
    .map(([start, end, token]) => `  (${hex4(start)}, ${hex4(end)}, ${token}),`)
    .join("\n");
  const bnRows = parsed.bnRanges
    .map(([start, end]) => `  (${hex4(start)}, ${hex4(end)}),`)
    .join("\n");
  const bracketRows = parsed.brackets
    .map(
      ([cp, paired, kind]) =>
        `  (${hex4(cp)}, ${hex4(paired)}, ${kind}),`,
    )
    .join("\n");
  const mirrorRows = parsed.mirrors
    .map(([cp, mirrored]) => `  (${hex4(cp)}, ${hex4(mirrored)}),`)
    .join("\n");
  return `///|
/// Generated from official Unicode 16.0.0 DerivedBidiClass, BidiBrackets,
/// and BidiMirroring data by scripts/text-bidi/generate.mjs.

///|
/// Contiguous DerivedBidiClass ranges covering all 1,114,112 code points.
let bidi_class_ranges : Array[(Int32, Int32, BidiType)] = [
${classRows}
]

///|
/// Canonical Unicode 16.0 BidiBrackets entries: code point, pair, 0=open or 1=close.
let bidi_bracket_table : Array[(Int32, Int32, Int32)] = [
${bracketRows}
]

///|
/// Canonical Unicode 16.0 BidiMirroring mappings used by L4 glyph mirroring.
let bidi_mirror_table : Array[(Int32, Int32)] = [
${mirrorRows}
]

///|
/// Merged Unicode 16.0 DerivedBidiClass BN range table (32 rows, 4,016 codepoints).
let bidi_bn_table : Array[(Int32, Int32)] = [
${bnRows}
]
`;
}

function formatMoonFile(file) {
  const result = spawnSync("moon", ["fmt", file], { cwd: root, encoding: "utf8" });
  require(
    !result.error && result.status === 0,
    `moon fmt failed for ${file}: ${result.error?.message ?? `${result.stderr ?? ""}${result.stdout ?? ""}`.trim()}`,
  );
}

export function validateSourceText(source, bytes) {
  const text = bytes.toString("utf8");
  const actual = sha256Bytes(bytes);
  require(actual === source.sha256, `${source.name}: SHA-256 ${actual} != ${source.sha256}`);
  require(
    source.name === "UnicodeData.txt" ||
      text.startsWith(`# ${source.name.replace(/\.txt$/, "")}-16.0.0.txt\n`),
    `${source.name}: wrong Unicode version header`,
  );
  require(lineCount(text) === source.lines, `${source.name}: line count does not match provenance`);
  const headerDate = parseHeaderDate(text);
  require(
    source.name === "UnicodeData.txt" ? headerDate === null : headerDate === source.date,
    `${source.name}: source date does not match provenance`,
  );
  return text;
}

async function download(source, dir) {
  const response = await fetch(source.url);
  require(response.ok, `${source.name}: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  writeFileSync(path.join(dir, source.name), bytes);
  return validateSourceText(source, bytes);
}

async function main() {
  const workDir = mkdtempSync(path.join(tmpdir(), "moui-uax9-"));
  try {
    const texts = {};
    const sourceRecords = [];
    for (const source of SOURCES) {
      const text = await download(source, workDir);
      texts[source.name] = text;
      sourceRecords.push({
        name: source.name,
        url: source.url,
        sha256: source.sha256,
        lines: source.lines,
        date: source.date,
        purpose: source.purpose,
      });
    }

    verifyCanonicalBracketFacts(texts["UnicodeData.txt"]);
    const derivedBidiClass = parseDerivedBidiClass(texts["DerivedBidiClass.txt"]);
    const brackets = parseBrackets(texts["BidiBrackets.txt"]);
    const mirrors = parseMirroring(texts["BidiMirroring.txt"]);
    const bnRanges = derivedBidiClass.ranges
      .filter((range) => range[2] === "BN")
      .map((range) => [range[0], range[1]]);
    const mergedBn = [];
    for (const [start, end] of bnRanges) {
      const last = mergedBn[mergedBn.length - 1];
      if (last && start <= last[1] + 1) {
        last[1] = Math.max(last[1], end);
      } else {
        mergedBn.push([start, end]);
      }
    }
    require(mergedBn.length === 32, "BN table must have 32 merged ranges");
    const bnCodepoints = mergedBn.reduce((sum, [start, end]) => sum + end - start + 1, 0);
    require(bnCodepoints === 4016, "BN table must cover exactly 4,016 codepoints");

    const bt = buildBidiTestFixture(texts["BidiTest.txt"]);
    const bc = buildBidiCharacterFixture(texts["BidiCharacterTest.txt"]);
    const classFixtureLines = derivedBidiClass.ranges.map(
      ([start, end, token]) => `${hexSeq(start)} ${hexSeq(end)} ${token}`,
    );

    const tablesPath = "moui_sun/text/bidi_tables.mbt";
    const btFixturePath = "tests/text_bidi_conformance/bt_cases.txt";
    const bcFixturePath = "tests/text_bidi_conformance/bc_cases.txt";
    const classFixturePath = "tests/text_bidi_conformance/class_ranges.txt";
    const provenancePath = "scripts/text-bidi/unicode-provenance.json";

    mkdirSync(path.join(root, "scripts/text-bidi"), { recursive: true });
    mkdirSync(path.join(root, "moui_sun/text"), { recursive: true });
    mkdirSync(path.join(root, "tests/text_bidi_conformance"), { recursive: true });

    const tablesText = renderTables({
      classRanges: derivedBidiClass.ranges,
      bnRanges: mergedBn,
      brackets,
      mirrors,
    });
    const btFixtureText = `${bt.lines.join("\n")}\n`;
    const bcFixtureText = `${bc.lines.join("\n")}\n`;
    const classFixtureText = `${classFixtureLines.join("\n")}\n`;

    writeFileSync(path.join(root, tablesPath), tablesText, "utf8");
    writeFileSync(path.join(root, btFixturePath), btFixtureText, "utf8");
    writeFileSync(path.join(root, bcFixturePath), bcFixtureText, "utf8");
    writeFileSync(path.join(root, classFixturePath), classFixtureText, "utf8");
    formatMoonFile(tablesPath);

    const provenance = {
      generator: "node scripts/text-bidi/generate.mjs",
      unicodeVersion: "16.0.0",
      uax9Revision: "tr9-50",
      specificationUrl: "https://www.unicode.org/reports/tr9/tr9-50.html",
      sources: sourceRecords,
      outputs: [
        { path: tablesPath, sha256: sha256Text(readFileSync(path.join(root, tablesPath), "utf8")) },
        { path: btFixturePath, sha256: sha256Text(btFixtureText), bytes: Buffer.byteLength(btFixtureText) },
        { path: bcFixturePath, sha256: sha256Text(bcFixtureText), bytes: Buffer.byteLength(bcFixtureText) },
        { path: classFixturePath, sha256: sha256Text(classFixtureText), bytes: Buffer.byteLength(classFixtureText) },
      ],
      tableStats: {
        derivedBidiClassCodepoints: 0x110000,
        derivedBidiClassRanges: derivedBidiClass.ranges.length,
        derivedBidiClassMissingLines: derivedBidiClass.missingLines,
        derivedBidiClassDataLines: derivedBidiClass.dataLines,
        bracketRows: brackets.length,
        mirrorRows: mirrors.length,
        bnRows: mergedBn.length,
        bnCodepoints,
        classCounts: derivedBidiClass.counts,
      },
      conformance: {
        bidiTestOfficialDataLines: bt.dataLines,
        bidiTestLevelsSections: bt.levelsLines,
        bidiTestReorderSections: bt.reorderLines,
        bidiTestExpandedCases: bt.expandedCases,
        bidiCharacterDataLines: bc.dataLines,
      },
    };
    const provenanceText = `${JSON.stringify(provenance, null, 2)}\n`;
    writeFileSync(path.join(root, provenancePath), provenanceText, "utf8");

    console.log(
      `generated ${derivedBidiClass.ranges.length} class ranges, ` +
        `${brackets.length} brackets, ${mirrors.length} mirrors, ` +
        `${mergedBn.length} BN ranges (${bnCodepoints} codepoints), ` +
        `${bt.expandedCases} expanded BT cases and ${bc.dataLines} BC cases`,
    );
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
