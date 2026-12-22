#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
import process from "node:process";

import {
  EVIDENCE_BOUNDARY,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  assertValidReport,
  caseChecksum,
  computeCaseProperties,
  reportChecksum,
} from "./report_schema.mjs";

const args = process.argv.slice(2);
let manifestPath = "";
let outPath = "";
let mdPath = "";
for (let index = 0; index < args.length; index++) {
  if (args[index] === "--manifest") {
    manifestPath = args[++index] ?? "";
  } else if (args[index] === "--out") {
    outPath = args[++index] ?? "";
  } else if (args[index] === "--md") {
    mdPath = args[++index] ?? "";
  } else {
    console.error(`unknown argument: ${args[index]}`);
    process.exit(2);
  }
}
if (!manifestPath || !outPath) {
  console.error(
    "usage: assemble-report.mjs --manifest <meta.json> --out <report.json> [--md <summary.md>]",
  );
  process.exit(2);
}

function readJson(file) {
  if (!fs.existsSync(file)) {
    throw new Error(`missing JSON input: ${file}`);
  }
  let text = fs.readFileSync(file, "utf8");
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }
  return JSON.parse(text);
}

function fontRecord(id, filePath) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    throw new Error(`font file is missing: ${filePath}`);
  }
  const bytes = fs.readFileSync(filePath);
  return {
    id,
    path: filePath,
    bytes: bytes.length,
    sha256: crypto.createHash("sha256").update(bytes).digest("hex"),
  };
}

function enrichCase(rawCase) {
  const computed = computeCaseProperties(rawCase);
  const enriched = {
    id: rawCase.id,
    text: rawCase.text,
    script: rawCase.script,
    language: rawCase.language,
    direction: rawCase.direction,
    pointSize: rawCase.pointSize,
    fontId: rawCase.fontId,
    glyphCount: computed.glyphCount,
    advanceCount: computed.advanceCount,
    totalAdvance: rawCase.totalAdvance,
    metrics: rawCase.metrics,
    glyphs: rawCase.glyphs,
    widthConsistent: computed.widthConsistent,
    clusterMonotonic: computed.clusterMonotonic,
    collapseObserved: computed.collapseObserved,
    markOffsetObserved: computed.markOffsetObserved,
    checksum: "",
  };
  enriched.checksum = caseChecksum(enriched);
  return enriched;
}

function summaryMarkdown(report) {
  const lines = [];
  lines.push(`# Text shaping proof - ${report.platform} / ${report.backend}`);
  lines.push("");
  lines.push(`- Status: \`${report.status}\``);
  lines.push(`- Runtime observed: \`${report.runtimeObserved}\``);
  lines.push(`- Compile-only: \`${report.compileOnly}\``);
  lines.push(`- Repeat byte-identical: \`${report.repeatByteIdentical}\``);
  lines.push(`- Backend version: \`${report.backendVersion || "not observed"}\``);
  lines.push(`- Platform version: \`${report.platformVersion || "not recorded"}\``);
  lines.push(`- Toolchain version: \`${report.toolchainVersion || "not recorded"}\``);
  lines.push(`- Reason: ${report.reason || ""}`);
  lines.push(`- Report checksum: \`${report.checksum || "none"}\``);
  lines.push("");
  lines.push("## Fonts");
  if (report.fonts.length === 0) {
    lines.push("- None observed.");
  } else {
    lines.push("| id | path | bytes | sha256 |");
    lines.push("| --- | --- | ---: | --- |");
    for (const font of report.fonts) {
      lines.push(
        `| ${font.id} | ${font.path} | ${font.bytes} | \`${font.sha256}\` |`,
      );
    }
  }
  lines.push("");
  lines.push("## Observed cases");
  if (report.cases.length === 0) {
    lines.push("- None observed.");
  } else {
    lines.push(
      "| id | direction | glyphs | advances | total advance | collapse | mark offset | checksum |",
    );
    lines.push("| --- | --- | ---: | ---: | ---: | --- | --- | --- |");
    for (const entry of report.cases) {
      lines.push(
        `| ${entry.id} | ${entry.direction} | ${entry.glyphCount} | ${entry.advanceCount} | ${entry.totalAdvance} | ${entry.collapseObserved} | ${entry.markOffsetObserved} | \`${entry.checksum}\` |`,
      );
    }
  }
  lines.push("");
  lines.push("## Skipped cases");
  if (report.skippedCases.length === 0) {
    lines.push("- None.");
  } else {
    for (const skipped of report.skippedCases) {
      lines.push(`- \`${skipped.id}\`: ${skipped.reason}`);
    }
  }
  lines.push("");
  lines.push("## Aggregate");
  lines.push(`- Cases: ${report.totals.cases}`);
  lines.push(`- Glyphs: ${report.totals.glyphs}`);
  lines.push(`- Advances: ${report.totals.advances}`);
  lines.push(`- Skipped cases: ${report.totals.skippedCases}`);
  lines.push("");
  lines.push("## Evidence boundary");
  lines.push(report.evidenceBoundary);
  lines.push("");
  lines.push(
    "`TextShaping` and `EmojiText` remain `partial`; no cross-platform glyph identity, color-emoji ink, or physical-desktop L3 claim is made.",
  );
  return `${lines.join("\n")}\n`;
}

const manifest = readJson(manifestPath);
const status = manifest.status;
if (!["passed", "skipped", "compile-only", "incomplete"].includes(status)) {
  throw new Error(`manifest status is invalid: ${status}`);
}

const fonts = [];
const cases = [];
let backendVersion = "";
if (status === "passed") {
  const backendCodes = { harfbuzz: 2, coretext: 3, directwrite: 4 };
  const runs = Array.isArray(manifest.runs) ? manifest.runs : [];
  if (runs.length === 0) {
    throw new Error("passed manifest needs at least one runtime driver output");
  }
  const seenFontIds = new Set();
  for (const runSpec of runs) {
    const run = readJson(runSpec.path);
    if (!run.probe || run.probe.availability !== 1) {
      throw new Error(`driver output ${runSpec.path}: probe is not ready`);
    }
    if (run.probe.backend !== manifest.backend ||
        run.probe.backendCode !== backendCodes[manifest.backend]) {
      throw new Error(`driver output ${runSpec.path}: backend identity mismatch`);
    }
    if (!run.probe.version) {
      throw new Error(`driver output ${runSpec.path}: backend version is empty`);
    }
    if (!backendVersion) {
      backendVersion = run.probe.version;
    } else if (backendVersion !== run.probe.version) {
      throw new Error("driver runs reported inconsistent backend versions");
    }
    if (!seenFontIds.has(run.fontId)) {
      seenFontIds.add(run.fontId);
      fonts.push(fontRecord(run.fontId, run.fontPath));
    }
    if (!Array.isArray(run.cases)) {
      throw new Error(`driver output ${runSpec.path}: cases array missing`);
    }
    for (const rawCase of run.cases) {
      cases.push(enrichCase({ ...rawCase, fontId: run.fontId }));
    }
  }
  if (manifest.backendVersion && manifest.backendVersion !== backendVersion) {
    throw new Error("manifest backendVersion does not match runtime probe version");
  }
} else if (manifest.backendVersion && manifest.backendVersion !== "") {
  throw new Error("non-passed manifest must not record backendVersion");
}

const skippedCases = Array.isArray(manifest.skippedCases)
  ? manifest.skippedCases
  : [];
const totals = {
  cases: cases.length,
  glyphs: cases.reduce((sum, entry) => sum + entry.glyphCount, 0),
  advances: cases.reduce((sum, entry) => sum + entry.advanceCount, 0),
  skippedCases: skippedCases.length,
};

const report = {
  schemaVersion: REPORT_SCHEMA_VERSION,
  kind: REPORT_KIND,
  platform: manifest.platform,
  backend: manifest.backend,
  status,
  reason: manifest.reason ?? "",
  route: manifest.route,
  runtimeObserved: status === "passed",
  compileOnly: status === "compile-only",
  repeatByteIdentical: Boolean(manifest.repeatByteIdentical),
  backendVersion,
  platformVersion: manifest.platformVersion ?? "",
  toolchainVersion: manifest.toolchainVersion ?? "",
  compile: manifest.compile,
  fonts,
  cases,
  skippedCases,
  totals,
  evidenceBoundary: EVIDENCE_BOUNDARY,
  capabilities: { TextShaping: "partial", EmojiText: "partial" },
  promotions: [],
  physicalDesktopL3: false,
  crossPlatformGlyphIdentity: false,
  colorEmojiObserved: false,
  checksum: "",
};
if (status === "passed") {
  report.checksum = reportChecksum(report);
}

assertValidReport(report, {
  label: `${manifest.platform}/${manifest.backend}`,
  expectedPlatform: manifest.platform,
  expectedBackend: manifest.backend,
  verifyFiles: false,
});

fs.mkdirSync(require_parent(outPath), { recursive: true });
fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
if (mdPath) {
  fs.mkdirSync(require_parent(mdPath), { recursive: true });
  fs.writeFileSync(mdPath, summaryMarkdown(report), "utf8");
}

function require_parent(filePath) {
  const index = filePath.lastIndexOf("/");
  return index > 0 ? filePath.slice(0, index) : ".";
}
