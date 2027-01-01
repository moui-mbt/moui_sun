#!/usr/bin/env node
// Deterministic Unicode 16.0.0 UAX #14 property-table and conformance-fixture
// generator. Raw Unicode files are downloaded to a temporary directory, verified
// by SHA-256 and line counts, and never committed.

import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const OFFICIAL_CLASSES = [
  "AI", "AK", "AL", "AP", "AS", "B2", "BA", "BB", "BK", "CB", "CJ", "CL",
  "CM", "CP", "CR", "EB", "EM", "EX", "GL", "H2", "H3", "HL", "HY", "ID",
  "IN", "IS", "JL", "JT", "JV", "LF", "NL", "NS", "NU", "OP", "PO", "PR",
  "QU", "RI", "SA", "SG", "SP", "SY", "VF", "VI", "WJ", "XX", "ZW", "ZWJ",
];

const SOURCES = [
  {
    name: "LineBreakTest.txt",
    url: "https://www.unicode.org/Public/16.0.0/ucd/auxiliary/LineBreakTest.txt",
    sha256: "910759a611a479f37df4f535d2e64d7589be3c5ac5f7491cf1fb4fa4cdb211e9",
    lines: 16700,
    purpose: "official UAX #14 conformance cases",
  },
  {
    name: "LineBreak.txt",
    url: "https://www.unicode.org/Public/16.0.0/ucd/LineBreak.txt",
    sha256: "e97e4259d0d20fab150b9c7b4b28abfae5cd78ca97e7f4ac6ed20d685d5f4a7c",
    lines: 3670,
    purpose: "official Line_Break property ranges",
  },
  {
    name: "EastAsianWidth.txt",
    url: "https://www.unicode.org/Public/16.0.0/ucd/EastAsianWidth.txt",
    sha256: "43adc76c0686a42cb370764eb8cfe2b2a45b10b855e5572a2db4a0eecce15d5b",
    lines: 2686,
    purpose: "East_Asian_Width F/W/H ranges used by LB19a/LB21a/LB30",
  },
  {
    name: "DerivedGeneralCategory.txt",
    url: "https://www.unicode.org/Public/16.0.0/ucd/extracted/DerivedGeneralCategory.txt",
    sha256: "7676ab755a41ef82108460238569e60ad65c191ddafe61b36c6765ec1353f293",
    lines: 4323,
    purpose: "General_Category Mn/Mc/Pi/Pf/Cn used by LB1/LB15/LB19/LB30b",
  },
  {
    name: "emoji-data.txt",
    url: "https://www.unicode.org/Public/16.0.0/ucd/emoji/emoji-data.txt",
    sha256: "f1365a5173eee18e1f98b240cdc492e84a25f1ce7e0c9d1094eb29c41a22696a",
    lines: 1340,
    purpose: "Extended_Pictographic ranges used by LB30b",
  },
];

function sha256(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function hex(cp) {
  return `0x${cp.toString(16).toUpperCase().padStart(4, "0")}`;
}

function seqHex(cp) {
  return cp.toString(16).toUpperCase().padStart(4, "0");
}

function parseHeaderDate(text) {
  const match = text.match(/^# Date: ([0-9-]+)/m);
  if (!match) throw new Error("missing source date header");
  return match[1];
}

function parseRanges(text, file, { allowOverlap = false } = {}) {
  const ranges = [];
  let nonCommentLines = 0;
  for (const rawLine of text.split("\n")) {
    const line = rawLine.split("#")[0].trim();
    if (!line) continue;
    nonCommentLines += 1;
    const [cpPart, valuePart] = line.split(";").map((part) => part.trim());
    if (!cpPart || !valuePart) throw new Error(`${file}: malformed property line`);
    const [a, b] = cpPart.includes("..")
      ? cpPart.split("..").map((part) => parseInt(part, 16))
      : [parseInt(cpPart, 16), parseInt(cpPart, 16)];
    ranges.push({ start: a, end: b, value: valuePart });
  }
  ranges.sort((left, right) => left.start - right.start || left.end - right.end);
  if (!allowOverlap) {
    for (let index = 1; index < ranges.length; index += 1) {
      if (ranges[index].start <= ranges[index - 1].end) {
        throw new Error(`${file}: overlapping property ranges`);
      }
    }
  }
  return { ranges, nonCommentLines };
}

function mergeRanges(entries) {
  const sorted = entries
    .map(([start, end]) => [start, end])
    .sort((left, right) => left[0] - right[0] || left[1] - right[1]);
  const merged = [];
  for (const [start, end] of sorted) {
    if (merged.length > 0 && start <= merged[merged.length - 1][1] + 1) {
      merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], end);
    } else {
      merged.push([start, end]);
    }
  }
  return merged;
}

function mergeClassRanges(entries) {
  const merged = [];
  for (const entry of entries) {
    const last = merged[merged.length - 1];
    if (
      last &&
      last[2] === entry[2] &&
      entry[0] === last[1] + 1
    ) {
      last[1] = entry[1];
    } else if (last && entry[0] <= last[1]) {
      throw new Error("overlapping Line_Break ranges");
    } else {
      merged.push([entry[0], entry[1], entry[2]]);
    }
  }
  return merged;
}

function intersectRanges(leftEntries, rightEntries) {
  const left = leftEntries.sort((a, b) => a[0] - b[0]);
  const right = rightEntries.sort((a, b) => a[0] - b[0]);
  const out = [];
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    const [ls, le] = left[i];
    const [rs, re] = right[j];
    const start = Math.max(ls, rs);
    const end = Math.min(le, re);
    if (start <= end) out.push([start, end]);
    if (le < re) {
      i += 1;
    } else {
      j += 1;
    }
  }
  return mergeRanges(out);
}

function parseConformance(text) {
  const cases = [];
  for (const rawLine of text.split("\n")) {
    const line = rawLine.split("#")[0].trim();
    if (!line) continue;
    const tokens = line.split(/\s+/);
    if (tokens.length % 2 === 0) throw new Error("conformance line has even token count");
    const codepoints = [];
    const bits = [];
    for (let index = 0; index < tokens.length; index += 2) {
      const marker = tokens[index];
      if (marker !== "\u00D7" && marker !== "\u00F7") {
        throw new Error(`unexpected conformance marker: ${marker}`);
      }
      bits.push(marker === "\u00F7" ? "1" : "0");
      if (index + 1 < tokens.length) {
        const cp = parseInt(tokens[index + 1], 16);
        if (!Number.isFinite(cp)) throw new Error("malformed conformance codepoint");
        codepoints.push(cp);
      }
    }
    if (bits.length !== codepoints.length + 1) {
      throw new Error("conformance boundary count mismatch");
    }
    if (bits[0] !== "0") throw new Error("expected no-break at start of text");
    if (bits[bits.length - 1] !== "1") throw new Error("expected break at end of text");
    cases.push({ codepoints, bits: bits.join("") });
  }
  return cases;
}

function tableLines(name, comment, rows, mapper) {
  const lines = [
    "///|",
    `/// Generated from the official Unicode 16.0.0 data by`,
    `/// scripts/text-linebreak/generate.mjs. ${comment}`,
    `let ${name} : Array[(Int32, Int32${rows[0].length === 3 ? ", Int32" : ""})] = [`,
    ...rows.map((row) => `  (${mapper(row)}),`),
    "]",
    "",
  ];
  return lines.join("\n");
}

function generateTables({
  lineBreak,
  eastAsian,
  generalCategory,
  extendedPictographic,
}) {
  const classIndex = new Map(OFFICIAL_CLASSES.map((name, index) => [name, index]));
  const lineBreakEntries = [];
  for (const row of lineBreak.ranges) {
    const index = classIndex.get(row.value);
    if (index === undefined) throw new Error(`unknown Line_Break value: ${row.value}`);
    lineBreakEntries.push([row.start, row.end, index]);
  }
  const lineBreakTable = mergeClassRanges(lineBreakEntries);
  const eastAsianRows = mergeRanges(
    eastAsian.ranges
      .filter((row) => row.value === "F" || row.value === "W" || row.value === "H")
      .map((row) => [row.start, row.end]),
  );
  const mnOrMc = mergeRanges(
    generalCategory.ranges
      .filter((row) => row.value === "Mn" || row.value === "Mc")
      .map((row) => [row.start, row.end]),
  );
  const pi = mergeRanges(
    generalCategory.ranges
      .filter((row) => row.value === "Pi")
      .map((row) => [row.start, row.end]),
  );
  const pf = mergeRanges(
    generalCategory.ranges
      .filter((row) => row.value === "Pf")
      .map((row) => [row.start, row.end]),
  );
  const cn = generalCategory.ranges
    .filter((row) => row.value === "Cn")
    .map((row) => [row.start, row.end]);
  const extendedPictographicRows = extendedPictographic.ranges
    .filter((row) => row.value === "Extended_Pictographic")
    .map((row) => [row.start, row.end]);
  const extPictCn = intersectRanges(cn, extendedPictographicRows);

  const tupleHex = (row) => row
    .slice(0, 2)
    .map((value) => hex(value))
    .concat(row.length === 3 ? [String(row[2])] : [])
    .join(", ");
  const pairHex = (row) => row.map((value) => hex(value)).join(", ");

  const parts = [
    tableLines(
      "linebreak_class_ranges",
      "Sorted official Line_Break ranges; code indices are listed in source order.",
      lineBreakTable,
      tupleHex,
    ),
    tableLines(
      "east_asian_fwh_ranges",
      "Sorted East_Asian_Width F/W/H ranges used by LB19a, LB21a, and LB30.",
      eastAsianRows,
      pairHex,
    ),
    tableLines(
      "general_category_mn_mc_ranges",
      "Sorted General_Category Mn/Mc ranges used by LB1 SA resolution.",
      mnOrMc,
      pairHex,
    ),
    tableLines(
      "general_category_pi_ranges",
      "Sorted General_Category Pi ranges used by LB15a, LB19, and LB19a.",
      pi,
      pairHex,
    ),
    tableLines(
      "general_category_pf_ranges",
      "Sorted General_Category Pf ranges used by LB15b, LB19, and LB19a.",
      pf,
      pairHex,
    ),
    tableLines(
      "extended_pictographic_cn_ranges",
      "Sorted (Extended_Pictographic & Cn) ranges used by LB30b.",
      extPictCn,
      pairHex,
    ),
  ];

  parts.push(
    `///|`,
    `pub fn raw_line_break_code(cp : Int32) -> Int32 {`,
    `  match linebreak_class_range_lookup(cp) {`,
    `    Some(code) => code`,
    `    None => ${classIndex.get("XX")}`,
    `  }`,
    `}`,
    ``,
    `///|`,
    `pub fn is_east_asian_fwh(cp : Int32) -> Bool {`,
    `  range_table_contains(east_asian_fwh_ranges, cp)`,
    `}`,
    ``,
    `///|`,
    `pub fn is_general_category_mn_or_mc(cp : Int32) -> Bool {`,
    `  range_table_contains(general_category_mn_mc_ranges, cp)`,
    `}`,
    ``,
    `///|`,
    `pub fn is_general_category_pi(cp : Int32) -> Bool {`,
    `  range_table_contains(general_category_pi_ranges, cp)`,
    `}`,
    ``,
    `///|`,
    `pub fn is_general_category_pf(cp : Int32) -> Bool {`,
    `  range_table_contains(general_category_pf_ranges, cp)`,
    `}`,
    ``,
    `///|`,
    `pub fn is_extended_pictographic_unassigned(cp : Int32) -> Bool {`,
    `  range_table_contains(extended_pictographic_cn_ranges, cp)`,
    `}`,
    ``,
    `///|`,
    `fn range_table_contains(table : Array[(Int32, Int32)], cp : Int32) -> Bool {`,
    `  let mut low = 0`,
    `  let mut high = table.length() - 1`,
    `  while low <= high {`,
    `    let mid = (low + high) >> 1`,
    `    let (start, end) = table[mid]`,
    `    if cp < start {`,
    `      high = mid - 1`,
    `    } else if cp > end {`,
    `      low = mid + 1`,
    `    } else {`,
    `      return true`,
    `    }`,
    `  }`,
    `  false`,
    `}`,
    ``,
    `///|`,
    `fn linebreak_class_range_lookup(cp : Int32) -> Int32? {`,
    `  let mut low = 0`,
    `  let mut high = linebreak_class_ranges.length() - 1`,
    `  while low <= high {`,
    `    let mid = (low + high) >> 1`,
    `    let (start, end, code) = linebreak_class_ranges[mid]`,
    `    if cp < start {`,
    `      high = mid - 1`,
    `    } else if cp > end {`,
    `      low = mid + 1`,
    `    } else {`,
    `      return Some(code)`,
    `    }`,
    `  }`,
    `  None`,
    `}`,
    ``,
  );

  return {
    text: parts.join("\n"),
    stats: {
      lineBreakRanges: lineBreakTable.length,
      eastAsianFwhRanges: eastAsianRows.length,
      mnMcRanges: mnOrMc.length,
      piRanges: pi.length,
      pfRanges: pf.length,
      extPictCnRanges: extPictCn.length,
    },
  };
}

async function download(source, dir) {
  const response = await fetch(source.url);
  if (!response.ok) throw new Error(`${source.name}: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const actual = createHash("sha256").update(bytes).digest("hex");
  if (actual !== source.sha256) {
    throw new Error(`${source.name}: SHA-256 ${actual} != ${source.sha256}`);
  }
  const file = path.join(dir, source.name);
  writeFileSync(file, bytes);
  return bytes.toString("utf8");
}

async function main() {
  const workDir = mkdtempSync(path.join(tmpdir(), "moui-uax14-"));
  try {
    const texts = {};
    const sourceRecords = [];
    for (const source of SOURCES) {
      const text = await download(source, workDir);
      const lineCount = text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
      if (lineCount !== source.lines) {
        throw new Error(`${source.name}: ${lineCount} lines != ${source.lines}`);
      }
      texts[source.name] = text;
      sourceRecords.push({
        name: source.name,
        url: source.url,
        sha256: source.sha256,
        lines: source.lines,
        date: parseHeaderDate(text),
        purpose: source.purpose,
      });
    }

    const lineBreak = parseRanges(texts["LineBreak.txt"], "LineBreak.txt");
    if (lineBreak.nonCommentLines !== 3615) {
      throw new Error(`LineBreak.txt: ${lineBreak.nonCommentLines} range lines != 3615`);
    }
    const values = new Set(lineBreak.ranges.map((row) => row.value));
    if (values.size !== 48 || OFFICIAL_CLASSES.some((value) => !values.has(value))) {
      throw new Error("LineBreak.txt does not contain the expected 48 classes");
    }
    const eastAsian = parseRanges(texts["EastAsianWidth.txt"], "EastAsianWidth.txt");
    const generalCategory = parseRanges(
      texts["DerivedGeneralCategory.txt"],
      "DerivedGeneralCategory.txt",
    );
    const extendedPictographic = parseRanges(
      texts["emoji-data.txt"],
      "emoji-data.txt",
      { allowOverlap: true },
    );
    const cases = parseConformance(texts["LineBreakTest.txt"]);
    if (cases.length !== 16672) {
      throw new Error(`LineBreakTest.txt: ${cases.length} cases != 16672`);
    }

    const tables = generateTables({
      lineBreak,
      eastAsian,
      generalCategory,
      extendedPictographic,
    });
    if (tables.stats.lineBreakRanges === 0) throw new Error("empty table");

    const fixtureHeader =
      `schema=1 source=unicode-16.0.0-uax14 cases=${cases.length}`;
    const fixtureLines = [
      fixtureHeader,
      ...cases.map((entry, index) => {
        const id = String(index + 1).padStart(5, "0");
        const seq = entry.codepoints.map(seqHex).join(",");
        return `${id} ${seq} ${entry.bits}`;
      }),
    ];
    const fixture = `${fixtureLines.join("\n")}\n`;
    const caseTuples = fixtureLines.slice(1).map((line) => {
      const [id, seq, bits] = line.split(" ");
      return `  (${JSON.stringify(id)}, ${JSON.stringify(seq)}, ${JSON.stringify(bits)}),`;
    });
    const chunkSize = 1024;
    const chunkNames = [];
    const casesMbtParts = [
      "///|",
      "/// Generated from the official Unicode 16.0.0 LineBreakTest fixture by",
      "/// scripts/text-linebreak/generate.mjs (normalized tuples only).",
    ];
    for (let start = 0; start < caseTuples.length; start += chunkSize) {
      const chunkNumber = String(chunkNames.length).padStart(3, "0");
      const chunkName = `linebreak_cases_chunk_${chunkNumber}`;
      chunkNames.push(chunkName);
      if (start > 0) casesMbtParts.push("", "///|");
      casesMbtParts.push(
        `let ${chunkName} : Array[(String, String, String)] = [`,
        ...caseTuples.slice(start, start + chunkSize),
        "]",
      );
    }
    casesMbtParts.push(
      "",
      "///|",
      "pub fn linebreak_cases_data() -> Array[(String, String, String)] {",
      "  let cases : Array[(String, String, String)] = []",
      ...chunkNames.map((name) => `  cases.append(${name})`),
      "  cases",
      "}",
      "",
    );
    let casesMbt = casesMbtParts.join("\n");

    const tablesPath = "moui_sun/text/linebreak_tables.mbt";
    const fixturePath = "tests/text_linebreak/linebreak_cases.txt";
    const casesMbtPath = "tests/text_linebreak/linebreak_cases.mbt";
    const provenancePath = "scripts/text-linebreak/unicode-provenance.json";

    mkdirSync(path.join(root, "moui_sun/text"), { recursive: true });
    mkdirSync(path.join(root, "tests/text_linebreak"), { recursive: true });
    mkdirSync(path.join(root, "scripts/text-linebreak"), { recursive: true });
    writeFileSync(path.join(root, tablesPath), tables.text, "utf8");
    writeFileSync(path.join(root, fixturePath), fixture, "utf8");
    writeFileSync(path.join(root, casesMbtPath), casesMbt, "utf8");
    const formatResult = spawnSync("moon", ["fmt", casesMbtPath], {
      cwd: root,
      encoding: "utf8",
    });
    if (formatResult.error || formatResult.status !== 0) {
      const detail =
        formatResult.error?.message ??
        `${formatResult.stderr ?? ""}${formatResult.stdout ?? ""}`.trim();
      throw new Error(`moon fmt failed for ${casesMbtPath}: ${detail}`);
    }
    casesMbt = readFileSync(path.join(root, casesMbtPath), "utf8");

    const provenance = {
      generator: "node scripts/text-linebreak/generate.mjs",
      unicodeVersion: "16.0.0",
      uax14Revision: "tr14-53",
      sources: sourceRecords,
      officialCases: cases.length,
      outputs: [
        { path: tablesPath, sha256: sha256(tables.text) },
        { path: fixturePath, sha256: sha256(fixture) },
        { path: casesMbtPath, sha256: sha256(casesMbt) },
      ],
      tableStats: tables.stats,
      classCodes: OFFICIAL_CLASSES,
    };
    const provenanceText = `${JSON.stringify(provenance, null, 2)}\n`;
    writeFileSync(path.join(root, provenancePath), provenanceText, "utf8");

    console.log(`generated ${tablesPath} sha256=${sha256(tables.text)}`);
    console.log(`generated ${fixturePath} sha256=${sha256(fixture)}`);
    console.log(`generated ${casesMbtPath} sha256=${sha256(casesMbt)}`);
    console.log(
      `official cases=${cases.length} range-lines=${lineBreak.nonCommentLines} ` +
        `table-ranges=${tables.stats.lineBreakRanges}`,
    );
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
