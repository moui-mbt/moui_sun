#!/usr/bin/env node
// Deterministic Unicode 16.0.0 UAX #15 normalization-table and conformance
// fixture generator. Raw official Unicode files are downloaded to a temporary
// directory, verified by SHA-256 and line counts, and never committed.

import { createHash } from "node:crypto";
import {
  existsSync,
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

const SOURCES = [
  {
    name: "UnicodeData.txt",
    url: "https://www.unicode.org/Public/16.0.0/ucd/UnicodeData.txt",
    sha256: "ff58e5823bd095166564a006e47d111130813dcf8bf234ef79fa51a870edb48f",
    lines: 40116,
    date: null,
    purpose: "official Canonical_Combining_Class and decomposition mappings",
  },
  {
    name: "DerivedNormalizationProps.txt",
    url: "https://www.unicode.org/Public/16.0.0/ucd/DerivedNormalizationProps.txt",
    sha256: "4d4c03892dea9146d674b686e495df2d55a28d071ac474041d73518f887abddc",
    lines: 16305,
    date: "2024-04-30",
    purpose: "official Full_Composition_Exclusion ranges",
  },
  {
    name: "NormalizationTest.txt",
    url: "https://www.unicode.org/Public/16.0.0/ucd/NormalizationTest.txt",
    sha256: "d811971453e7075e1ad56fb1b301eece5aa80757b81f6156e74a1bfb3ae5ceb1",
    lines: 20026,
    date: "2024-04-30",
    purpose: "official Unicode 16.0.0 UAX #15 conformance cases",
  },
];

const OFFICIAL_COMPATIBILITY_TAGS = [
  "noBreak",
  "compat",
  "super",
  "fraction",
  "sub",
  "font",
  "circle",
  "wide",
  "vertical",
  "square",
  "isolated",
  "final",
  "initial",
  "medial",
  "small",
  "narrow",
];

const EXPECTED_TAG_COUNTS = {
  noBreak: 5,
  compat: 720,
  super: 249,
  fraction: 20,
  sub: 64,
  font: 1230,
  circle: 240,
  wide: 104,
  vertical: 35,
  square: 286,
  isolated: 238,
  final: 240,
  initial: 171,
  medial: 82,
  small: 26,
  narrow: 122,
};

const EXPECTED_PART_COUNTS = {
  part0: 45,
  part1: 17085,
  part2: 1868,
  part3: 194,
  part4: 735,
  part5: 38,
};

function require(condition, message) {
  if (!condition) throw new Error(message);
}

function sha256(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function sha256Bytes(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function hex(cp) {
  return `0x${cp.toString(16).toUpperCase().padStart(4, "0")}`;
}

function seqHex(cp) {
  return cp.toString(16).toUpperCase().padStart(4, "0");
}

function isScalar(cp) {
  return Number.isInteger(cp) &&
    cp >= 0 &&
    cp <= 0x10ffff &&
    (cp < 0xd800 || cp > 0xdfff);
}

function parseHeaderDate(text) {
  const match = text.match(/^# Date: ([0-9-]+)/m);
  return match ? match[1] : null;
}

function parseCodepointTokens(text, file, label) {
  const tokens = text.trim().split(/\s+/);
  const codepoints = tokens.map((token) => {
    require(/^[0-9A-F]{4,6}$/.test(token), `${file}: malformed ${label} codepoint`);
    const cp = Number.parseInt(token, 16);
    require(isScalar(cp), `${file}: non-scalar ${label} codepoint`);
    return cp;
  });
  require(codepoints.length > 0, `${file}: empty ${label}`);
  return codepoints;
}

function parseUnicodeData(text) {
  const cccRows = [];
  const canonicalRows = [];
  const compatibilityRows = [];
  const tagCounts = {};
  const seen = new Set();
  let nonCommentLines = 0;

  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;
    nonCommentLines += 1;
    const fields = line.split(";");
    require(fields.length >= 15, "UnicodeData.txt: malformed row");
    require(/^[0-9A-F]{4,6}$/.test(fields[0]), "UnicodeData.txt: malformed codepoint");
    const cp = Number.parseInt(fields[0], 16);
    require(
      cp >= 0 && cp <= 0x10FFFF,
      `UnicodeData.txt: codepoint outside Unicode range ${fields[0]}`,
    );
    require(!seen.has(cp), `UnicodeData.txt: duplicate codepoint ${fields[0]}`);
    seen.add(cp);

    const cccText = fields[3];
    require(/^\d+$/.test(cccText), "UnicodeData.txt: malformed CCC");
    const ccc = Number(cccText);
    if (ccc !== 0) {
      require(ccc >= 1 && ccc <= 255, "UnicodeData.txt: CCC outside 1..255");
      cccRows.push([cp, ccc]);
    }

    const decomposition = fields[5];
    if (decomposition === "") continue;
    if (decomposition.startsWith("<")) {
      const match = /^<([^>]+)> (.+)$/.exec(decomposition);
      require(match, "UnicodeData.txt: malformed compatibility tag");
      const tag = match[1];
      require(
        OFFICIAL_COMPATIBILITY_TAGS.includes(tag),
        `UnicodeData.txt: unexpected compatibility tag ${tag}`,
      );
      tagCounts[tag] = (tagCounts[tag] ?? 0) + 1;
      compatibilityRows.push({
        cp,
        tag,
        sequence: parseCodepointTokens(match[2], "UnicodeData.txt", "compatibility decomposition"),
      });
    } else {
      canonicalRows.push({
        cp,
        sequence: parseCodepointTokens(decomposition, "UnicodeData.txt", "canonical decomposition"),
      });
    }
  }

  cccRows.sort((left, right) => left[0] - right[0]);
  canonicalRows.sort((left, right) => left.cp - right.cp);
  compatibilityRows.sort((left, right) => left.cp - right.cp);

  require(nonCommentLines === 40116, "UnicodeData.txt: expected 40116 rows");
  require(cccRows.length === 934, "UnicodeData.txt: expected 934 nonzero CCC rows");
  require(canonicalRows.length === 2081, "UnicodeData.txt: expected 2081 canonical mappings");
  require(
    compatibilityRows.length === 3832,
    "UnicodeData.txt: expected 3832 compatibility mappings",
  );
  const canonicalSingletons = canonicalRows.filter((row) => row.sequence.length === 1);
  const canonicalPairs = canonicalRows.filter((row) => row.sequence.length === 2);
  require(canonicalSingletons.length === 1035, "UnicodeData.txt: expected 1035 canonical singletons");
  require(canonicalPairs.length === 1046, "UnicodeData.txt: expected 1046 canonical pairs");
  require(
    canonicalSingletons.length + canonicalPairs.length === canonicalRows.length,
    "UnicodeData.txt: unexpected canonical mapping length",
  );

  const sortedTags = [...OFFICIAL_COMPATIBILITY_TAGS].sort();
  require(
    JSON.stringify(Object.keys(tagCounts).sort()) === JSON.stringify(sortedTags),
    "UnicodeData.txt: compatibility tag set does not match the official 16 tags",
  );
  for (const tag of sortedTags) {
    require(
      tagCounts[tag] === EXPECTED_TAG_COUNTS[tag],
      `UnicodeData.txt: unexpected count for compatibility tag ${tag}`,
    );
  }

  const compatibilityTagCounts = Object.fromEntries(
    sortedTags.map((tag) => [tag, tagCounts[tag]]),
  );
  return {
    cccRows,
    canonicalRows,
    canonicalSingletons,
    canonicalPairs,
    compatibilityRows,
    compatibilityTagCounts,
  };
}

function parseFullCompositionExclusions(text) {
  const ranges = [];
  let occurrenceLines = 0;
  for (const rawLine of text.split("\n")) {
    const line = rawLine.split("#")[0].trim();
    if (!line) continue;
    const [codepointPart, propertyPart] = line.split(";").map((part) => part.trim());
    if (propertyPart !== "Full_Composition_Exclusion") continue;
    occurrenceLines += 1;
    const [start, end] = codepointPart.includes("..")
      ? codepointPart.split("..").map((part) => Number.parseInt(part, 16))
      : [Number.parseInt(codepointPart, 16), Number.parseInt(codepointPart, 16)];
    require(isScalar(start) && isScalar(end), "DerivedNormalizationProps.txt: bad exclusion range");
    require(start <= end, "DerivedNormalizationProps.txt: reversed exclusion range");
    ranges.push([start, end]);
  }
  require(occurrenceLines === 74, "DerivedNormalizationProps.txt: expected 74 exclusion lines");
  ranges.sort((left, right) => left[0] - right[0] || left[1] - right[1]);
  const merged = [];
  for (const [start, end] of ranges) {
    const last = merged[merged.length - 1];
    if (last && start <= last[1] + 1) {
      last[1] = Math.max(last[1], end);
    } else {
      merged.push([start, end]);
    }
  }
  require(merged.length === 73, "DerivedNormalizationProps.txt: expected 73 merged exclusion ranges");
  const excludedCodepoints = new Set();
  for (const [start, end] of merged) {
    for (let cp = start; cp <= end; cp += 1) excludedCodepoints.add(cp);
  }
  require(excludedCodepoints.size === 1120, "DerivedNormalizationProps.txt: expected 1120 excluded codepoints");
  return { ranges: merged, excludedCodepoints, occurrenceLines };
}

function parseNormalizationCases(text) {
  const cases = [];
  const partCounts = {};
  let activePart = null;
  let maxColumnCodepoints = 0;
  let officialDataLines = 0;

  for (const rawLine of text.split("\n")) {
    const partMatch = /^@Part([0-5])\b/.exec(rawLine.trim());
    if (partMatch) {
      activePart = `part${partMatch[1]}`;
      continue;
    }
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const content = trimmed.split("#")[0].trim();
    require(content.length > 0, "NormalizationTest.txt: empty data line");
    const parts = content.split(";").map((part) => part.trim());
    while (parts.length > 5 && parts[parts.length - 1] === "") parts.pop();
    require(parts.length === 5, `NormalizationTest.txt: expected five columns: ${rawLine}`);
    require(parts.every((part) => part.length > 0), "NormalizationTest.txt: empty column");
    require(activePart !== null, "NormalizationTest.txt: case outside a @Part section");
    const columns = parts.map((part) => parseCodepointTokens(part, "NormalizationTest.txt", "case column"));
    for (const column of columns) {
      maxColumnCodepoints = Math.max(maxColumnCodepoints, column.length);
    }
    cases.push({ part: activePart, columns });
    partCounts[activePart] = (partCounts[activePart] ?? 0) + 1;
    officialDataLines += 1;
  }

  require(officialDataLines === 19965, "NormalizationTest.txt: expected 19965 data lines");
  const partNames = Object.keys(EXPECTED_PART_COUNTS);
  require(
    JSON.stringify(Object.keys(partCounts)) === JSON.stringify(partNames),
    "NormalizationTest.txt: unexpected part sections",
  );
  for (const part of partNames) {
    require(
      partCounts[part] === EXPECTED_PART_COUNTS[part],
      `NormalizationTest.txt: unexpected case count for ${part}`,
    );
  }
  require(cases.length === 19965, "NormalizationTest.txt: expected 19965 cases");
  return { cases, partCounts, maxColumnCodepoints };
}

function buildCompositionPairs(canonicalPairs, excludedCodepoints) {
  const rows = [];
  for (const row of canonicalPairs) {
    require(row.sequence.length === 2, "canonical pair table row is not a pair");
    if (!excludedCodepoints.has(row.cp)) {
      rows.push([row.sequence[0], row.sequence[1], row.cp]);
    }
  }
  rows.sort((left, right) => left[0] - right[0] || left[1] - right[1] || left[2] - right[2]);
  require(rows.length === 961, "expected 961 primary composition pairs");
  for (let index = 1; index < rows.length; index += 1) {
    require(
      rows[index][0] !== rows[index - 1][0] || rows[index][1] !== rows[index - 1][1],
      "duplicate primary composition pair",
    );
  }
  return rows;
}

function tableText(name, comment, rows, mapper) {
  return [
    "///|",
    "/// Generated from the official Unicode 16.0.0 UCD by",
    `/// scripts/text-normalization/generate.mjs. ${comment}`,
    `let ${name} : Array[${rows.length > 0 ? mapper.type : "(Int32, Int32)"}] = [`,
    ...rows.map((row) => `  (${mapper(row)}),`),
    "]",
    "",
  ].join("\n");
}

function generateTables({
  cccRows,
  canonicalRows,
  compatibilityRows,
  compositionPairs,
  exclusionRanges,
}) {
  const sequenceText = (sequence) => `[${sequence.map(hex).join(", ")}]`;
  const parts = [
    tableText(
      "normalization_ccc",
      "Sorted (codepoint, Canonical_Combining_Class) rows with nonzero CCC.",
      cccRows,
      Object.assign((row) => `${hex(row[0])}, ${row[1]}`, {
        type: "(Int32, Int32)",
      }),
    ),
    tableText(
      "normalization_canonical_decompositions",
      "Sorted untagged canonical decomposition mappings; compatibility mappings are excluded.",
      canonicalRows,
      Object.assign((row) => `${hex(row.cp)}, ${sequenceText(row.sequence)}`, {
        type: "(Int32, Array[Int32])",
      }),
    ),
    tableText(
      "normalization_compatibility_decompositions",
      "Sorted tagged compatibility decomposition mappings with the official tag preserved.",
      compatibilityRows,
      Object.assign(
        (row) => `${hex(row.cp)}, ${JSON.stringify(row.tag)}, ${sequenceText(row.sequence)}`,
        { type: "(Int32, String, Array[Int32])" },
      ),
    ),
    tableText(
      "normalization_compositions",
      "Sorted primary canonical composition pairs (starter, candidate, composite), excluding Full_Composition_Exclusion.",
      compositionPairs,
      Object.assign(
        (row) => `${hex(row[0])}, ${hex(row[1])}, ${hex(row[2])}`,
        { type: "(Int32, Int32, Int32)" },
      ),
    ),
    tableText(
      "normalization_composition_exclusion_ranges",
      "Sorted merged Full_Composition_Exclusion ranges.",
      exclusionRanges,
      Object.assign((row) => `${hex(row[0])}, ${hex(row[1])}`, {
        type: "(Int32, Int32)",
      }),
    ),
  ];
  return parts.join("\n");
}

async function download(source, dir) {
  const response = await fetch(source.url);
  require(response.ok, `${source.name}: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const actual = sha256Bytes(bytes);
  require(actual === source.sha256, `${source.name}: SHA-256 ${actual} != ${source.sha256}`);
  writeFileSync(path.join(dir, source.name), bytes);
  return { bytes, text: bytes.toString("utf8") };
}

function formatMoonFile(file) {
  const result = spawnSync("moon", ["fmt", file], { cwd: root, encoding: "utf8" });
  require(
    !result.error && result.status === 0,
    `moon fmt failed for ${file}: ${result.error?.message ?? `${result.stderr ?? ""}${result.stdout ?? ""}`.trim()}`,
  );
}

async function main() {
  const workDir = mkdtempSync(path.join(tmpdir(), "moui-uax15-"));
  try {
    const texts = {};
    const sourceRecords = [];
    for (const source of SOURCES) {
      const downloaded = await download(source, workDir);
      const lineCount = downloaded.text.split("\n").length - (downloaded.text.endsWith("\n") ? 1 : 0);
      require(lineCount === source.lines, `${source.name}: ${lineCount} lines != ${source.lines}`);
      const headerDate = parseHeaderDate(downloaded.text);
      require(
        (headerDate ?? source.date) === source.date,
        `${source.name}: source date does not match the pinned provenance`,
      );
      texts[source.name] = downloaded.text;
      sourceRecords.push({
        name: source.name,
        url: source.url,
        sha256: source.sha256,
        lines: source.lines,
        date: source.date,
        purpose: source.purpose,
      });
    }

    const unicodeData = parseUnicodeData(texts["UnicodeData.txt"]);
    const exclusions = parseFullCompositionExclusions(texts["DerivedNormalizationProps.txt"]);
    const normalizedCases = parseNormalizationCases(texts["NormalizationTest.txt"]);
    const compositionPairs = buildCompositionPairs(
      unicodeData.canonicalPairs,
      exclusions.excludedCodepoints,
    );

    // Every canonical singleton is excluded from composition, and every
    // excluded pair is absent from the primary composition table.
    for (const row of unicodeData.canonicalSingletons) {
      require(
        exclusions.excludedCodepoints.has(row.cp),
        `canonical singleton U+${seqHex(row.cp)} is not tagged Full_Composition_Exclusion`,
      );
    }
    require(
      exclusions.excludedCodepoints.size ===
        unicodeData.canonicalSingletons.length +
          (unicodeData.canonicalPairs.length - compositionPairs.length),
      "Full_Composition_Exclusion must cover exactly canonical singletons and excluded pairs",
    );

    const tables = generateTables({
      cccRows: unicodeData.cccRows,
      canonicalRows: unicodeData.canonicalRows,
      compatibilityRows: unicodeData.compatibilityRows,
      compositionPairs,
      exclusionRanges: exclusions.ranges,
    });

    const fixtureLines = [
      `schema=1 source=unicode-16.0.0-uax15 cases=${normalizedCases.cases.length}`,
      ...normalizedCases.cases.map((entry, index) => {
        const id = String(index + 1).padStart(5, "0");
        const columns = entry.columns.map((codepoints) => codepoints.map(seqHex).join(" "));
        return `${id} ${entry.part} ${columns.join("|")}`;
      }),
    ];
    const fixture = `${fixtureLines.join("\n")}\n`;

    const caseTuples = normalizedCases.cases.map((entry, index) => {
      const id = String(index + 1).padStart(5, "0");
      const partNumber = Number(entry.part.slice("part".length));
      const columns = entry.columns.map((codepoints) => JSON.stringify(codepoints.map(seqHex).join(" ")));
      return `  (${JSON.stringify(id)}, ${partNumber}, ${columns.join(", ")}),`;
    });
    const chunkSize = 1024;
    const chunkNames = [];
    const casesMbtParts = [
      "///|",
      "/// Generated from the official Unicode 16.0.0 NormalizationTest fixture by",
      "/// scripts/text-normalization/generate.mjs (all five normalized columns and part).",
    ];
    for (let start = 0; start < caseTuples.length; start += chunkSize) {
      const chunkNumber = String(chunkNames.length).padStart(3, "0");
      const chunkName = `normalization_cases_chunk_${chunkNumber}`;
      chunkNames.push(chunkName);
      if (start > 0) casesMbtParts.push("", "///|");
      casesMbtParts.push(
        `let ${chunkName} : Array[(String, Int32, String, String, String, String, String)] = [`,
        ...caseTuples.slice(start, start + chunkSize),
        "]",
      );
    }
    casesMbtParts.push(
      "",
      "///|",
      "pub fn normalization_cases_data() -> Array[(String, Int32, String, String, String, String, String)] {",
      "  let cases : Array[(String, Int32, String, String, String, String, String)] = []",
      ...chunkNames.map((name) => `  cases.append(${name})`),
      "  cases",
      "}",
      "",
    );

    const tablesPath = "moui_sun/text/normalization_tables.mbt";
    const fixturePath = "tests/text_normalization/normalization_cases.txt";
    const casesMbtPath = "tests/text_normalization/normalization_cases.mbt";
    const provenancePath = "scripts/text-normalization/unicode-provenance.json";

    mkdirSync(path.join(root, "moui_sun/text"), { recursive: true });
    mkdirSync(path.join(root, "tests/text_normalization"), { recursive: true });
    mkdirSync(path.join(root, "scripts/text-normalization"), { recursive: true });
    writeFileSync(path.join(root, tablesPath), tables, "utf8");
    writeFileSync(path.join(root, fixturePath), fixture, "utf8");
    writeFileSync(path.join(root, casesMbtPath), casesMbtParts.join("\n"), "utf8");
    formatMoonFile(tablesPath);
    formatMoonFile(casesMbtPath);

    const canonicalOrderCases = EXPECTED_PART_COUNTS.part2;
    const provenance = {
      generator: "node scripts/text-normalization/generate.mjs",
      unicodeVersion: "16.0.0",
      uax15Revision: "tr15-53",
      specificationUrl: "https://www.unicode.org/reports/tr15/tr15-53.html",
      sources: sourceRecords,
      officialCases: normalizedCases.cases.length,
      outputs: [
        { path: tablesPath, sha256: sha256(readFileSync(path.join(root, tablesPath), "utf8")) },
        { path: fixturePath, sha256: sha256(fixture) },
        {
          path: casesMbtPath,
          sha256: sha256(readFileSync(path.join(root, casesMbtPath), "utf8")),
        },
      ],
      tableStats: {
        cccEntries: unicodeData.cccRows.length,
        canonicalDecompositions: unicodeData.canonicalRows.length,
        canonicalSingletons: unicodeData.canonicalSingletons.length,
        canonicalPairs: unicodeData.canonicalPairs.length,
        compatibilityDecompositions: unicodeData.compatibilityRows.length,
        compatibilityTags: Object.keys(unicodeData.compatibilityTagCounts).length,
        compositionPairs: compositionPairs.length,
        excludedCanonicalPairs: unicodeData.canonicalPairs.length - compositionPairs.length,
        fullCompositionExclusionOfficialRanges: exclusions.occurrenceLines,
        fullCompositionExclusionMergedRanges: exclusions.ranges.length,
        fullCompositionExclusionCodepoints: exclusions.excludedCodepoints.size,
      },
      compatibilityTagCounts: unicodeData.compatibilityTagCounts,
      canonicalPairStats: {
        secondCccZero: compositionPairs.filter((row) => {
          const ccc = new Map(unicodeData.cccRows);
          return (ccc.get(row[1]) ?? 0) === 0;
        }).length,
        firstCccNonzero: compositionPairs.filter((row) => {
          const ccc = new Map(unicodeData.cccRows);
          return (ccc.get(row[0]) ?? 0) !== 0;
        }).length,
      },
      fixtureParts: normalizedCases.partCounts,
      canonicalOrderCases,
      fixtureMaxColumnCodepoints: normalizedCases.maxColumnCodepoints,
      hangul: {
        sBase: "0xAC00",
        lBase: "0x1100",
        vBase: "0x1161",
        tBase: "0x11A7",
        lCount: 19,
        vCount: 21,
        tCount: 28,
        nCount: 588,
        sCount: 11172,
      },
    };
    const provenanceText = `${JSON.stringify(provenance, null, 2)}\n`;
    writeFileSync(path.join(root, provenancePath), provenanceText, "utf8");
    console.log(
      `generated ${normalizedCases.cases.length} official cases; ` +
        `${unicodeData.cccRows.length} CCC rows; ` +
        `${unicodeData.canonicalRows.length} canonical mappings; ` +
        `${unicodeData.compatibilityRows.length} compatibility mappings; ` +
        `${compositionPairs.length} composition pairs`,
    );
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
