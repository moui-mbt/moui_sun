#!/usr/bin/env node

import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  OFFICIAL_CASE_COUNT,
  OFFICIAL_RANGE_COUNTS,
  UNICODE_SOURCES,
} from "./contract.mjs";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const OUTPUT_TABLE = "moui_sun/text/grapheme_tables.mbt";
const OUTPUT_CASES = "tests/text_grapheme/cases_generated.mbt";
const OUTPUT_PROVENANCE = "tests/text_grapheme/provenance_generated.mbt";
const OUTPUT_MANIFEST = "scripts/text-grapheme/provenance.json";

const GCB_ENUM = {
  CR: "GcbCR",
  LF: "GcbLF",
  Control: "GcbControl",
  Extend: "GcbExtend",
  ZWJ: "GcbZWJ",
  Regional_Indicator: "GcbRegionalIndicator",
  Prepend: "GcbPrepend",
  SpacingMark: "GcbSpacingMark",
  L: "GcbHangulL",
  V: "GcbHangulV",
  T: "GcbHangulT",
  LV: "GcbHangulLV",
  LVT: "GcbHangulLVT",
};

const INCB_ENUM = {
  None: "IncbNone",
  Consonant: "IncbConsonant",
  Linker: "IncbLinker",
  Extend: "IncbExtend",
};

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function splitLines(text) {
  const lines = text.split("\n");
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

function headerDate(text) {
  const match = text.match(/^# Date: (\d{4}-\d{2}-\d{2})/m);
  if (!match) throw new Error("Unicode source header has no ISO date");
  return match[1];
}

function hex4(value) {
  return `0x${value.toString(16).toUpperCase().padStart(4, "0")}`;
}

function hexCodepoint(value) {
  return value.toString(16).toUpperCase().padStart(4, "0");
}

function parsePropertyLine(line, pattern) {
  const codePart = line.split("#")[0].trim();
  if (codePart.length === 0) return null;
  const match = codePart.match(pattern);
  if (!match) return null;
  const start = Number.parseInt(match[1], 16);
  const end = match[2] ? Number.parseInt(match[2], 16) : start;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end < start) {
    throw new Error(`invalid range in line: ${line}`);
  }
  return {
    start,
    end,
    value: match[3],
    raw: `${match[1]}${match[2] ? `..${match[2]}` : ""}`,
  };
}

function mergeRanges(ranges) {
  const sorted = [...ranges].sort((left, right) => left.start - right.start);
  const merged = [];
  for (const range of sorted) {
    const previous = merged[merged.length - 1];
    if (previous && previous.start <= range.start && range.end <= previous.end) {
      throw new Error(
        `overlapping property ranges ${hex4(previous.start)}..${hex4(previous.end)} and ${hex4(range.start)}..${hex4(range.end)}`,
      );
    }
    if (
      previous &&
      previous.value === range.value &&
      previous.end + 1 === range.start
    ) {
      previous.end = range.end;
    } else {
      merged.push({ ...range });
    }
  }
  return merged;
}

async function fetchSource(source) {
  const response = await fetch(source.url);
  if (!response.ok) {
    throw new Error(
      `failed to fetch ${source.url}: HTTP ${response.status}`,
    );
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  const observed = sha256(bytes);
  if (observed !== source.sha256) {
    throw new Error(
      `SHA-256 mismatch for ${source.url}: expected ${source.sha256}, observed ${observed}`,
    );
  }
  const text = bytes.toString("utf8");
  const lineContents = splitLines(text);
  const date = headerDate(text);
  if (lineContents.length !== source.lines) {
    throw new Error(
      `line count mismatch for ${source.name}: expected ${source.lines}, observed ${lineContents.length}`,
    );
  }
  if (date !== source.date) {
    throw new Error(
      `header date mismatch for ${source.name}: expected ${source.date}, observed ${date}`,
    );
  }
  return { ...source, text, lineContents, date, bytes };
}

function parseGraphemeBreakProperty(text) {
  const raw = [];
  for (const line of splitLines(text)) {
    const parsed = parsePropertyLine(
      line,
      /^([0-9A-F]+)(?:\.\.([0-9A-F]+))?\s*;\s*(\S+)/,
    );
    if (!parsed) continue;
    if (!(parsed.value in GCB_ENUM)) {
      throw new Error(`unknown Grapheme_Cluster_Break class ${parsed.value}`);
    }
    raw.push(parsed);
  }
  const classes = new Set(raw.map(range => range.value));
  for (const required of Object.keys(GCB_ENUM)) {
    if (!classes.has(required)) {
      throw new Error(`missing Grapheme_Cluster_Break class ${required}`);
    }
  }
  const merged = mergeRanges(raw);
  for (let index = 1; index < merged.length; index += 1) {
    if (
      merged[index].start <= merged[index - 1].end &&
      merged[index].value !== merged[index - 1].value
    ) {
      throw new Error("Grapheme_Cluster_Break classes overlap");
    }
  }
  return { raw, merged };
}

function parseIndicConjunctBreak(text) {
  const raw = [];
  for (const line of splitLines(text)) {
    const parsed = parsePropertyLine(
      line,
      /^([0-9A-F]+)(?:\.\.([0-9A-F]+))?\s*;\s*InCB;\s*(\S+)/,
    );
    if (!parsed) continue;
    raw.push(parsed);
  }
  const counts = { Consonant: 0, Linker: 0, Extend: 0 };
  for (const range of raw) {
    if (!(range.value in counts)) {
      throw new Error(`unexpected InCB value ${range.value}`);
    }
    counts[range.value] += 1;
  }
  if (counts.Consonant !== OFFICIAL_RANGE_COUNTS.incbConsonant) {
    throw new Error(
      `InCB Consonant range count: expected ${OFFICIAL_RANGE_COUNTS.incbConsonant}, observed ${counts.Consonant}`,
    );
  }
  if (counts.Linker !== OFFICIAL_RANGE_COUNTS.incbLinker) {
    throw new Error(
      `InCB Linker range count: expected ${OFFICIAL_RANGE_COUNTS.incbLinker}, observed ${counts.Linker}`,
    );
  }
  if (counts.Extend !== OFFICIAL_RANGE_COUNTS.incbExtend) {
    throw new Error(
      `InCB Extend range count: expected ${OFFICIAL_RANGE_COUNTS.incbExtend}, observed ${counts.Extend}`,
    );
  }
  return { raw, merged: mergeRanges(raw), counts };
}

function parseExtendedPictographic(text) {
  const matchingLines = splitLines(text).filter(line =>
    line.includes("Extended_Pictographic"),
  );
  if (matchingLines.length !== OFFICIAL_RANGE_COUNTS.emojiPropertyLines) {
    throw new Error(
      `Extended_Pictographic matching line count: expected ${OFFICIAL_RANGE_COUNTS.emojiPropertyLines}, observed ${matchingLines.length}`,
    );
  }
  const raw = [];
  for (const line of splitLines(text)) {
    const parsed = parsePropertyLine(
      line,
      /^([0-9A-F]+)(?:\.\.([0-9A-F]+))?\s*;\s*Extended_Pictographic\s*$/,
    );
    if (!parsed) continue;
    raw.push(parsed);
  }
  return { raw, merged: mergeRanges(raw) };
}

function parseConformance(text) {
  const cases = [];
  for (const line of splitLines(text)) {
    const codePart = line.split("#")[0].trim();
    if (codePart.length === 0) continue;
    const tokens = codePart.split(/\s+/);
    if (tokens.length % 2 !== 1) {
      throw new Error(`invalid conformance token count: ${line}`);
    }
    const codepoints = [];
    const expectedBoundaries = [];
    let utf16Offset = 0;
    for (let index = 0; index < tokens.length; index += 2) {
      const marker = tokens[index];
      if (marker !== "÷" && marker !== "×") {
        throw new Error(`invalid conformance marker ${marker}: ${line}`);
      }
      if (marker === "÷") expectedBoundaries.push(utf16Offset);
      if (index + 1 < tokens.length) {
        const codepointToken = tokens[index + 1];
        if (!/^[0-9A-F]+$/.test(codepointToken)) {
          throw new Error(`invalid codepoint ${codepointToken}: ${line}`);
        }
        const codepoint = Number.parseInt(codepointToken, 16);
        if (codepoint < 0 || codepoint > 0x10ffff) {
          throw new Error(`codepoint out of range: ${line}`);
        }
        codepoints.push(codepoint);
        utf16Offset += codepoint <= 0xffff ? 1 : 2;
      }
    }
    const id = `case-${String(cases.length + 1).padStart(4, "0")}`;
    cases.push({ id, codepoints, expectedBoundaries });
  }
  if (cases.length !== OFFICIAL_CASE_COUNT) {
    throw new Error(
      `official conformance case count: expected ${OFFICIAL_CASE_COUNT}, observed ${cases.length}`,
    );
  }
  return cases;
}

function emitTables(gcb, incb, pictographic) {
  const builder = [];
  builder.push("///|");
  builder.push("/// GENERATED by node scripts/text-grapheme/generate.mjs.");
  builder.push("/// Unicode 16.0.0 property ranges: Grapheme_Cluster_Break,");
  builder.push("/// Indic_Conjunct_Break, and Extended_Pictographic.");
  builder.push("/// Do not edit by hand.");
  builder.push("priv enum GraphemeClass {");
  builder.push("  GcbOther");
  builder.push("  GcbCR");
  builder.push("  GcbLF");
  builder.push("  GcbControl");
  builder.push("  GcbExtend");
  builder.push("  GcbZWJ");
  builder.push("  GcbRegionalIndicator");
  builder.push("  GcbPrepend");
  builder.push("  GcbSpacingMark");
  builder.push("  GcbHangulL");
  builder.push("  GcbHangulV");
  builder.push("  GcbHangulT");
  builder.push("  GcbHangulLV");
  builder.push("  GcbHangulLVT");
  builder.push("}");
  builder.push("");
  builder.push("///|");
  builder.push("priv enum IndicConjunctBreak {");
  builder.push("  IncbNone");
  builder.push("  IncbConsonant");
  builder.push("  IncbLinker");
  builder.push("  IncbExtend");
  builder.push("}");
  builder.push("");
  builder.push("///|");
  builder.push(
    "let grapheme_gcb_ranges : Array[(Int32, Int32, GraphemeClass)] = [",
  );
  for (const range of gcb.merged) {
    builder.push(
      `  (${hex4(range.start)}, ${hex4(range.end)}, ${GCB_ENUM[range.value]}),`,
    );
  }
  builder.push("]");
  builder.push("");
  builder.push("///|");
  builder.push(
    "let grapheme_incb_ranges : Array[(Int32, Int32, IndicConjunctBreak)] = [",
  );
  for (const range of incb.merged) {
    builder.push(
      `  (${hex4(range.start)}, ${hex4(range.end)}, ${INCB_ENUM[range.value]}),`,
    );
  }
  builder.push("]");
  builder.push("");
  builder.push("///|");
  builder.push(
    "let grapheme_extended_pictographic_ranges : Array[(Int32, Int32)] = [",
  );
  for (const range of pictographic.merged) {
    builder.push(`  (${hex4(range.start)}, ${hex4(range.end)}),`);
  }
  builder.push("]");
  builder.push("");
  builder.push("///|");
  builder.push("fn grapheme_gcb_class_of(codepoint : Int32) -> GraphemeClass {");
  builder.push("  let mut low = 0");
  builder.push("  let mut high = grapheme_gcb_ranges.length() - 1");
  builder.push("  while low <= high {");
  builder.push("    let mid = (low + high) / 2");
  builder.push("    let (start, end, class) = grapheme_gcb_ranges[mid]");
  builder.push("    if codepoint < start {");
  builder.push("      high = mid - 1");
  builder.push("    } else if codepoint > end {");
  builder.push("      low = mid + 1");
  builder.push("    } else {");
  builder.push("      return class");
  builder.push("    }");
  builder.push("  }");
  builder.push("  GcbOther");
  builder.push("}");
  builder.push("");
  builder.push("///|");
  builder.push(
    "fn grapheme_incb_class_of(codepoint : Int32) -> IndicConjunctBreak {",
  );
  builder.push("  let mut low = 0");
  builder.push("  let mut high = grapheme_incb_ranges.length() - 1");
  builder.push("  while low <= high {");
  builder.push("    let mid = (low + high) / 2");
  builder.push("    let (start, end, class) = grapheme_incb_ranges[mid]");
  builder.push("    if codepoint < start {");
  builder.push("      high = mid - 1");
  builder.push("    } else if codepoint > end {");
  builder.push("      low = mid + 1");
  builder.push("    } else {");
  builder.push("      return class");
  builder.push("    }");
  builder.push("  }");
  builder.push("  IncbNone");
  builder.push("}");
  builder.push("");
  builder.push("///|");
  builder.push(
    "fn grapheme_is_extended_pictographic(codepoint : Int32) -> Bool {",
  );
  builder.push("  let mut low = 0");
  builder.push("  let mut high = grapheme_extended_pictographic_ranges.length() - 1");
  builder.push("  while low <= high {");
  builder.push("    let mid = (low + high) / 2");
  builder.push("    let (start, end) = grapheme_extended_pictographic_ranges[mid]");
  builder.push("    if codepoint < start {");
  builder.push("      high = mid - 1");
  builder.push("    } else if codepoint > end {");
  builder.push("      low = mid + 1");
  builder.push("    } else {");
  builder.push("      return true");
  builder.push("    }");
  builder.push("  }");
  builder.push("  false");
  builder.push("}");
  builder.push("");
  return builder.join("\n");
}

function emitProvenance() {
  const builder = [];
  builder.push("///|");
  builder.push("/// GENERATED by node scripts/text-grapheme/generate.mjs.");
  builder.push("/// Official Unicode 16.0.0 source provenance.");
  builder.push("pub struct GraphemeUnicodeSource {");
  builder.push("  name : String");
  builder.push("  url : String");
  builder.push("  date : String");
  builder.push("  lines : Int32");
  builder.push("  sha256 : String");
  builder.push("}");
  builder.push("");
  builder.push("///|");
  builder.push("pub let grapheme_unicode_sources : Array[GraphemeUnicodeSource] = [");
  for (const source of UNICODE_SOURCES) {
    builder.push("  {");
    builder.push(`    name: "${source.name}",`);
    builder.push(`    url: "${source.url}",`);
    builder.push(`    date: "${source.date}",`);
    builder.push(`    lines: ${source.lines},`);
    builder.push(`    sha256: "${source.sha256}",`);
    builder.push("  },");
  }
  builder.push("]");
  builder.push("");
  builder.push("///|");
  builder.push(`pub let grapheme_official_case_count : Int32 = ${OFFICIAL_CASE_COUNT}`);
  builder.push("");
  return builder.join("\n");
}

function emitCases(cases) {
  const builder = [];
  builder.push("///|");
  builder.push("/// GENERATED by node scripts/text-grapheme/generate.mjs from");
  builder.push("/// GraphemeBreakTest.txt 16.0.0. No source comments or headers are");
  builder.push("/// carried into this normalized fixture.");
  builder.push("pub let grapheme_break_cases : Array[GraphemeBreakCase] = [");
  for (const testCase of cases) {
    const codepoints = testCase.codepoints
      .map(codepoint => `0x${hexCodepoint(codepoint)}`)
      .join(", ");
    const boundaries = testCase.expectedBoundaries.join(", ");
    builder.push("  {");
    builder.push(`    id: "${testCase.id}",`);
    builder.push(`    codepoints: [${codepoints}],`);
    builder.push(`    expected_boundaries: [${boundaries}],`);
    builder.push("  },");
  }
  builder.push("]");
  builder.push("");
  return builder.join("\n");
}

async function main() {
  const sources = [];
  for (const spec of UNICODE_SOURCES) {
    process.stderr.write(`fetching ${spec.url}\n`);
    const source = await fetchSource(spec);
    sources.push(source);
  }
  const testSource = sources[0];
  const propertySource = sources[1];
  const derivedSource = sources[2];
  const emojiSource = sources[3];
  if (!testSource.text.startsWith("# GraphemeBreakTest-16.0.0.txt")) {
    throw new Error("GraphemeBreakTest.txt header is not Unicode 16.0.0");
  }
  if (!propertySource.text.startsWith("# GraphemeBreakProperty-16.0.0.txt")) {
    throw new Error("GraphemeBreakProperty.txt header is not Unicode 16.0.0");
  }
  if (!derivedSource.text.startsWith("# DerivedCoreProperties-16.0.0.txt")) {
    throw new Error("DerivedCoreProperties.txt header is not Unicode 16.0.0");
  }

  const gcb = parseGraphemeBreakProperty(propertySource.text);
  const incb = parseIndicConjunctBreak(derivedSource.text);
  const pictographic = parseExtendedPictographic(emojiSource.text);
  const cases = parseConformance(testSource.text);

  const files = new Map([
    [OUTPUT_TABLE, emitTables(gcb, incb, pictographic)],
    [OUTPUT_CASES, emitCases(cases)],
    [OUTPUT_PROVENANCE, emitProvenance()],
  ]);

  const outputs = [];
  for (const [relativePath, content] of files) {
    const absolutePath = join(REPO_ROOT, relativePath);
    mkdirSync(dirname(absolutePath), { recursive: true });
    writeFileSync(absolutePath, content, "utf8");
    const bytes = Buffer.from(content, "utf8");
    outputs.push({
      path: relativePath,
      bytes: bytes.length,
      sha256: sha256(bytes),
    });
  }

  const manifest = {
    schemaVersion: 1,
    kind: "moui-sun-text-grapheme-generated-provenance",
    generator: "node scripts/text-grapheme/generate.mjs",
    unicodeVersion: "16.0.0",
    sources: [
      {
        name: testSource.name,
        url: testSource.url,
        date: testSource.date,
        lines: testSource.lines,
        sha256: testSource.sha256,
        cases: cases.length,
      },
      {
        name: propertySource.name,
        url: propertySource.url,
        date: propertySource.date,
        lines: propertySource.lines,
        sha256: propertySource.sha256,
        rawRanges: gcb.raw.length,
        mergedRanges: gcb.merged.length,
        classes: Object.keys(GCB_ENUM),
      },
      {
        name: derivedSource.name,
        url: derivedSource.url,
        date: derivedSource.date,
        lines: derivedSource.lines,
        sha256: derivedSource.sha256,
        incbRawRanges: incb.counts,
        incbMergedRanges: incb.merged.length,
      },
      {
        name: emojiSource.name,
        url: emojiSource.url,
        date: emojiSource.date,
        lines: emojiSource.lines,
        sha256: emojiSource.sha256,
        matchingPropertyLines: OFFICIAL_RANGE_COUNTS.emojiPropertyLines,
        rawRanges: pictographic.raw.length,
        mergedRanges: pictographic.merged.length,
      },
    ],
    outputs,
  };
  mkdirSync(dirname(join(REPO_ROOT, OUTPUT_MANIFEST)), { recursive: true });
  writeFileSync(
    join(REPO_ROOT, OUTPUT_MANIFEST),
    `${JSON.stringify(manifest, null, 2)}\n`,
    "utf8",
  );

  console.log(
    `generated ${OUTPUT_TABLE}, ${OUTPUT_CASES}, ${OUTPUT_PROVENANCE} and ${OUTPUT_MANIFEST}`,
  );
  console.log(
    `official cases=${cases.length} gcbRanges=${gcb.merged.length} incbRanges=${incb.merged.length} epRanges=${pictographic.merged.length}`,
  );
  for (const output of outputs) {
    console.log(`output ${output.path} bytes=${output.bytes} sha256=${output.sha256}`);
  }
}

main().catch(error => {
  process.stderr.write(`generator failed: ${error.message}\n`);
  process.exit(1);
});

