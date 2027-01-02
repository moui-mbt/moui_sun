#!/usr/bin/env node

export const REPORT_KIND = "moui-sun-text-grapheme-conformance-report";
export const SCHEMA_VERSION = 1;
export const SOURCE_IDENTITY = "unicode-16.0.0-uax29";
export const OFFICIAL_CASE_COUNT = 1093;
export const CHECKSUM_ALGORITHM = "fnv1a64";

export const UNICODE_SOURCES = [
  {
    name: "GraphemeBreakTest.txt",
    url: "https://www.unicode.org/Public/16.0.0/ucd/auxiliary/GraphemeBreakTest.txt",
    date: "2024-05-02",
    lines: 1121,
    sha256: "ee2b9354d270ac061b29f09662cafea06341d77e704b8cc6bd72aaeeda363cb5",
  },
  {
    name: "GraphemeBreakProperty.txt",
    url: "https://www.unicode.org/Public/16.0.0/ucd/auxiliary/GraphemeBreakProperty.txt",
    date: "2024-05-31",
    lines: 1503,
    sha256: "c29360bd6f7132811d701d29069541e827eb44bfc4c8fbde8c370d6982689dc1",
  },
  {
    name: "DerivedCoreProperties.txt",
    url: "https://www.unicode.org/Public/16.0.0/ucd/DerivedCoreProperties.txt",
    date: "2024-05-31",
    lines: 13362,
    sha256: "39d35161f2954497f69e08bdb9e701493f476a3d30222de20028feda36c1dabd",
  },
  {
    name: "emoji-data.txt",
    url: "https://www.unicode.org/Public/16.0.0/ucd/emoji/emoji-data.txt",
    date: "2024-05-01",
    lines: 1340,
    sha256: "f1365a5173eee18e1f98b240cdc492e84a25f1ce7e0c9d1094eb29c41a22696a",
  },
];

export const OFFICIAL_RANGE_COUNTS = {
  incbConsonant: 26,
  incbLinker: 6,
  incbExtend: 407,
  emojiPropertyLines: 518,
};

const FNV_OFFSET_BASIS = 14695981039346656037n;
const FNV_PRIME = 1099511628211n;
const U64_MASK = 0xffffffffffffffffn;

export function fnv1a64Bytes(bytes) {
  let hash = FNV_OFFSET_BASIS;
  for (const byte of bytes) {
    hash = ((hash ^ BigInt(byte)) * FNV_PRIME) & U64_MASK;
  }
  return hash;
}

export function fnvHex(hash) {
  return hash.toString(16).padStart(16, "0");
}

export function canonicalCaseRecord(caseRecord) {
  return (
    `${caseRecord.id}|${caseRecord.sequence}|` +
    `${caseRecord.expected}|${caseRecord.observed}\n`
  );
}

export function canonicalCasesChecksum(cases) {
  const canonicalText = cases.map(canonicalCaseRecord).join("");
  return fnvHex(fnv1a64Bytes(Buffer.from(canonicalText, "utf8")));
}

const SUMMARY_KEYS = [
  "reportKind",
  "schemaVersion",
  "sourceIdentity",
  "caseCount",
  "passed",
  "failed",
  "checksumAlgorithm",
  "checksumHex",
];
const REPEATABLE_KEYS = new Set(["unicodeSource", "case"]);
const CLAIM_KEY_PATTERN =
  /claim|promot|parity|superior|physical|timing|timest|release|gate|icU|harfbuzz|shape|paragraph/i;

function parseDigits(value) {
  if (!/^(?:0|[1-9][0-9]*)$/.test(value)) return null;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) return null;
  return parsed;
}

function parseCommaList(value, pattern) {
  const parts = value.split(",");
  if (
    parts.length === 0 ||
    parts.some(
      part => part.length === 0 || !pattern.test(part),
    )
  ) {
    return null;
  }
  return parts;
}

function parseUnicodeSource(value) {
  const fields = value.split("|");
  if (fields.length !== 5) return null;
  const parsed = {};
  for (const field of fields) {
    const separator = field.indexOf("=");
    if (separator <= 0) return null;
    const key = field.slice(0, separator);
    const fieldValue = field.slice(separator + 1);
    if (!["name", "url", "date", "lines", "sha256"].includes(key)) return null;
    if (key in parsed) return null;
    parsed[key] = fieldValue;
  }
  if (Object.keys(parsed).length !== 5) return null;
  return {
    name: parsed.name,
    url: parsed.url,
    date: parsed.date,
    lines: parseDigits(parsed.lines),
    sha256: parsed.sha256,
  };
}

function parseCase(value) {
  const segments = value.split("|");
  if (segments.length !== 4) return null;
  if (!/^case-[0-9]{4}$/.test(segments[0])) return null;
  const named = {};
  for (const segment of segments.slice(1)) {
    const separator = segment.indexOf("=");
    if (separator <= 0) return null;
    const key = segment.slice(0, separator);
    if (key in named) return null;
    named[key] = segment.slice(separator + 1);
  }
  if (
    Object.keys(named).length !== 3 ||
    !("sequence" in named) ||
    !("expected" in named) ||
    !("observed" in named)
  ) {
    return null;
  }
  const sequenceParts = parseCommaList(named.sequence, /^[0-9a-f]{4,}$/);
  const expectedParts = parseCommaList(named.expected, /^[0-9]+$/);
  const observedParts = parseCommaList(named.observed, /^[0-9]+$/);
  if (!sequenceParts || !expectedParts || !observedParts) return null;
  if (sequenceParts.length < 1 || expectedParts.length < 1) return null;
  if (expectedParts[0] !== "0") return null;
  return {
    id: segments[0],
    sequence: named.sequence,
    expected: named.expected,
    observed: named.observed,
    sequenceParts,
    expectedParts,
    observedParts,
  };
}

export function parseCanonicalOutput(stdoutText) {
  const errors = [];
  if (typeof stdoutText !== "string") {
    return { ok: false, errors: ["stdout is not text"], summary: null };
  }
  const normalized = stdoutText.endsWith("\n")
    ? stdoutText.slice(0, -1)
    : stdoutText;
  if (normalized.length === 0) {
    return { ok: false, errors: ["stdout is empty"], summary: null };
  }
  const lines = normalized.split("\n");
  const fields = {};
  const sources = [];
  const cases = [];
  let malformed = false;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const separator = line.indexOf("=");
    if (separator <= 0) {
      errors.push(`malformed line ${index + 1}: missing key=value`);
      malformed = true;
      continue;
    }
    const key = line.slice(0, separator);
    const value = line.slice(separator + 1);
    if (value.length === 0) {
      errors.push(`malformed line ${index + 1}: empty value for ${key}`);
      malformed = true;
      continue;
    }
    if (SUMMARY_KEYS.includes(key)) {
      if (key in fields) {
        errors.push(`malformed line ${index + 1}: duplicate field ${key}`);
        malformed = true;
      } else {
        fields[key] = value;
      }
      continue;
    }
    if (key === "unicodeSource") {
      const source = parseUnicodeSource(value);
      if (!source) {
        errors.push(`malformed line ${index + 1}: invalid unicodeSource`);
        malformed = true;
      } else {
        sources.push(source);
      }
      continue;
    }
    if (key === "case") {
      const caseRecord = parseCase(value);
      if (!caseRecord) {
        errors.push(`malformed line ${index + 1}: invalid case record`);
        malformed = true;
      } else {
        cases.push(caseRecord);
      }
      continue;
    }
    if (CLAIM_KEY_PATTERN.test(key)) {
      errors.push(`claim field ${key} is not allowed in canonical output`);
    } else {
      errors.push(`malformed line ${index + 1}: unknown field ${key}`);
    }
    malformed = true;
  }

  if (malformed) {
    return { ok: false, errors, summary: null };
  }

  for (const key of SUMMARY_KEYS) {
    if (!(key in fields)) errors.push(`missing required field ${key}`);
  }
  if (errors.length > 0) return { ok: false, errors, summary: null };

  if (fields.reportKind !== REPORT_KIND) {
    errors.push(`report kind must be ${REPORT_KIND}`);
  }
  if (fields.schemaVersion !== String(SCHEMA_VERSION)) {
    errors.push(`schemaVersion must be ${SCHEMA_VERSION}`);
  }
  if (fields.sourceIdentity !== SOURCE_IDENTITY) {
    errors.push(`sourceIdentity must be ${SOURCE_IDENTITY}`);
  }
  if (fields.checksumAlgorithm !== CHECKSUM_ALGORITHM) {
    errors.push(`checksumAlgorithm must be ${CHECKSUM_ALGORITHM}`);
  }

  const caseCount = parseDigits(fields.caseCount);
  const passed = parseDigits(fields.passed);
  const failed = parseDigits(fields.failed);
  if (caseCount === null) errors.push("caseCount must be a non-negative integer");
  if (passed === null) errors.push("passed must be a non-negative integer");
  if (failed === null) errors.push("failed must be a non-negative integer");
  if (
    caseCount !== null &&
    passed !== null &&
    failed !== null &&
    passed + failed !== caseCount
  ) {
    errors.push("passed + failed must equal caseCount");
  }
  if (caseCount !== OFFICIAL_CASE_COUNT) {
    errors.push(
      `caseCount must be the official count ${OFFICIAL_CASE_COUNT}`,
    );
  }
  if (failed !== 0) errors.push("canonical pass output must report failed=0");
  if (passed !== OFFICIAL_CASE_COUNT) {
    errors.push(`passed must be ${OFFICIAL_CASE_COUNT}`);
  }
  if (cases.length !== OFFICIAL_CASE_COUNT) {
    errors.push(
      `case record count must be ${OFFICIAL_CASE_COUNT}, observed ${cases.length}`,
    );
  }
  for (let index = 0; index < cases.length; index += 1) {
    const caseRecord = cases[index];
    const expectedId = `case-${String(index + 1).padStart(4, "0")}`;
    if (caseRecord.id !== expectedId) {
      errors.push(
        `case record ${index + 1} must have id ${expectedId}, observed ${caseRecord.id}`,
      );
      break;
    }
    if (caseRecord.expected !== caseRecord.observed) {
      errors.push(
        `case ${caseRecord.id} reported a mismatch in pass output: expected ${caseRecord.expected}, observed ${caseRecord.observed}`,
      );
      break;
    }
  }

  if (sources.length !== UNICODE_SOURCES.length) {
    errors.push(`missing provenance: expected ${UNICODE_SOURCES.length} unicodeSource lines, observed ${sources.length}`);
  } else {
    for (let index = 0; index < UNICODE_SOURCES.length; index += 1) {
      const observed = sources[index];
      const expected = UNICODE_SOURCES[index];
      if (observed.name !== expected.name) {
        errors.push(
          `missing provenance: source ${index + 1} must be ${expected.name}, observed ${observed.name}`,
        );
        continue;
      }
      if (observed.url !== expected.url) {
        errors.push(`provenance URL mismatch for ${expected.name}`);
      }
      if (observed.date !== expected.date) {
        errors.push(`provenance date mismatch for ${expected.name}`);
      }
      if (observed.lines !== expected.lines) {
        errors.push(`provenance line count mismatch for ${expected.name}`);
      }
      if (observed.sha256 !== expected.sha256) {
        errors.push(`provenance SHA-256 mismatch for ${expected.name}`);
      }
    }
  }

  let computedChecksum = null;
  if (cases.length === OFFICIAL_CASE_COUNT) {
    computedChecksum = canonicalCasesChecksum(cases);
    if (fields.checksumHex !== computedChecksum) {
      errors.push(
        `checksum mismatch: expected declared ${computedChecksum}, observed ${fields.checksumHex}`,
      );
    }
  }

  if (errors.length > 0) return { ok: false, errors, summary: null };
  return {
    ok: true,
    errors: [],
    summary: {
      caseCount,
      passed,
      failed,
      checksumAlgorithm: fields.checksumAlgorithm,
      checksumHex: fields.checksumHex,
      unicodeSources: sources,
    },
  };
}

