import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";
import test from "node:test";

import {
  EVIDENCE_BOUNDARY,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  assertValidReport,
  caseChecksum,
  reportChecksum,
} from "./report_schema.mjs";

function passedCase(id = "latin_ligature") {
  const record = {
    id,
    text: "fi",
    script: "Latn",
    language: "en",
    direction: "ltr",
    pointSize: 16,
    fontId: "fixture",
    glyphCount: 1,
    advanceCount: 1,
    totalAdvance: 10,
    metrics: { status: "present", ascent: 12, descent: 3 },
    glyphs: [
      {
        glyphId: 7,
        clusterOffset: 0,
        xAdvance: 10,
        yAdvance: 0,
        xOffset: 0,
        yOffset: 0,
        flags: ["ligature", "substitute"],
      },
    ],
    widthConsistent: true,
    clusterMonotonic: true,
    collapseObserved: true,
    markOffsetObserved: false,
    checksum: "",
  };
  record.checksum = caseChecksum(record);
  return record;
}

function finishReport(report) {
  report.totals = {
    cases: report.cases.length,
    glyphs: report.cases.reduce((sum, entry) => sum + entry.glyphCount, 0),
    advances: report.cases.reduce(
      (sum, entry) => sum + entry.advanceCount,
      0,
    ),
    skippedCases: report.skippedCases.length,
  };
  report.checksum = report.status === "passed" ? reportChecksum(report) : "";
  return report;
}

function makeReport(overrides = {}) {
  const base = {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    platform: "linux",
    backend: "harfbuzz",
    status: "passed",
    reason: "",
    route: "scripts/text-shaping/test-route.sh",
    runtimeObserved: true,
    compileOnly: false,
    repeatByteIdentical: true,
    backendVersion: "8.3.0",
    platformVersion: "Linux test",
    toolchainVersion: "cc test",
    compile: {
      status: "passed",
      compiled: true,
      linked: true,
      archive: "artifacts/libshaping.a",
      sharedLibrary: "artifacts/libshaping.so",
      systemLibraries: ["harfbuzz"],
      log: "artifacts/build.log",
    },
    fonts: [
      {
        id: "fixture",
        path: "/system/font.ttf",
        bytes: 128,
        sha256: crypto.createHash("sha256").update("font-bytes").digest("hex"),
      },
    ],
    cases: [passedCase()],
    skippedCases: [],
    totals: {},
    evidenceBoundary: EVIDENCE_BOUNDARY,
    capabilities: { TextShaping: "partial", EmojiText: "partial" },
    promotions: [],
    physicalDesktopL3: false,
    crossPlatformGlyphIdentity: false,
    colorEmojiObserved: false,
    checksum: "",
  };
  for (const [key, value] of Object.entries(overrides)) {
    base[key] = value;
  }
  return finishReport(base);
}

function expectInvalid(report, pattern, options = {}) {
  assert.throws(
    () => assertValidReport(report, { verifyFiles: false, ...options }),
    pattern,
  );
}

test("accepts a passed report only with honest backend and font evidence", () => {
  assert.doesNotThrow(() => assertValidReport(makeReport(), { verifyFiles: false }));
  assert.doesNotThrow(() =>
    assertValidReport(makeReport(), {
      verifyFiles: false,
      expectedPlatform: "linux",
      expectedBackend: "harfbuzz",
    }),
  );
});

test("enforces backend and platform identity", () => {
  expectInvalid(
    makeReport(),
    /expected backend coretext/,
    { expectedBackend: "coretext" },
  );
  expectInvalid(makeReport({ platform: "macos", backend: "coretext" }), /expected platform linux/, {
    expectedPlatform: "linux",
  });
  expectInvalid(
    makeReport({ backendVersion: "forged" }),
    /expected backend/,
    { expectedBackend: "coretext" },
  );
});

test("rejects compile evidence from the wrong system library backend", () => {
  const report = makeReport();
  report.compile.systemLibraries = ["CoreText", "CoreFoundation", "AppKit"];
  finishReport(report);
  expectInvalid(report, /missing harfbuzz/);
});

test("rejects fabricated capability promotion or cross-platform claims", () => {
  expectInvalid(
    makeReport({ capabilities: { TextShaping: "native", EmojiText: "partial" } }),
    /capabilities must remain/,
  );
  expectInvalid(makeReport({ promotions: ["TextShaping"] }), /promotions must be empty/);
  expectInvalid(makeReport({ physicalDesktopL3: true }), /physical-desktop L3/);
  expectInvalid(
    makeReport({ crossPlatformGlyphIdentity: true }),
    /cross-platform glyph identity/,
  );
  expectInvalid(makeReport({ colorEmojiObserved: true }), /color-emoji observation/);
});

test("validates font SHA-256 format and actual file bytes", () => {
  expectInvalid(
    makeReport({
      fonts: [
        {
          id: "fixture",
          path: "/system/font.ttf",
          bytes: 128,
          sha256: "not-a-sha256",
        },
      ],
    }),
    /font sha256 must be 64 lowercase hex/,
  );
});

test("rejects tampered case, report checksums and inconsistent totals", () => {
  const tamperedCase = makeReport();
  tamperedCase.cases[0].glyphs[0].glyphId = 8;
  finishReport(tamperedCase);
  expectInvalid(tamperedCase, /case checksum mismatch/);

  const tamperedReport = makeReport();
  tamperedReport.checksum = "0".repeat(64);
  expectInvalid(tamperedReport, /report checksum mismatch/);

  const badTotals = makeReport();
  badTotals.totals.glyphs = 2;
  badTotals.checksum = reportChecksum(badTotals);
  expectInvalid(badTotals, /totals do not match recorded cases/);

  const badWidth = makeReport();
  badWidth.cases[0].totalAdvance = 11;
  badWidth.cases[0].widthConsistent = true;
  badWidth.cases[0].checksum = caseChecksum(badWidth.cases[0]);
  finishReport(badWidth);
  expectInvalid(badWidth, /glyph advances do not sum to totalAdvance/);
});

test("accepts explicit skipped, compile-only, and incomplete reports", () => {
  const skipped = makeReport({
    status: "skipped",
    reason: "SKIP: system libharfbuzz development headers are unavailable",
    runtimeObserved: false,
    repeatByteIdentical: false,
    backendVersion: "",
    fonts: [],
    cases: [],
    compile: {
      status: "skipped",
      compiled: false,
      linked: false,
      archive: "",
      systemLibraries: [],
      log: "",
    },
  });
  assert.doesNotThrow(() => assertValidReport(skipped, { verifyFiles: false }));

  const compileOnly = makeReport({
    status: "compile-only",
    reason: "compile-only: SKIP: no system font file was found for runtime proof",
    runtimeObserved: false,
    compileOnly: true,
    repeatByteIdentical: false,
    backendVersion: "",
    fonts: [],
    cases: [],
  });
  assert.doesNotThrow(() => assertValidReport(compileOnly, { verifyFiles: false }));

  const incomplete = makeReport({
    status: "incomplete",
    reason: "incomplete: runtime proof exited with code 7",
    runtimeObserved: false,
    repeatByteIdentical: false,
    backendVersion: "",
    fonts: [],
    cases: [],
  });
  assert.doesNotThrow(() => assertValidReport(incomplete, { verifyFiles: false }));
});

test("rejects dishonest status labels and missing evidence reasons", () => {
  expectInvalid(
    makeReport({
      status: "skipped",
      reason: "backend unavailable",
      runtimeObserved: false,
      repeatByteIdentical: false,
      backendVersion: "",
      fonts: [],
      cases: [],
      compile: {
        status: "skipped",
        compiled: false,
        linked: false,
        archive: "",
        systemLibraries: [],
        log: "",
      },
    }),
    /explicit SKIP: reason/,
  );

  expectInvalid(
    makeReport({
      status: "compile-only",
      reason: "compile-only: SKIP: no font",
      runtimeObserved: true,
      compileOnly: true,
      backendVersion: "",
      fonts: [],
      cases: [],
    }),
    /non-passed report must not claim runtime observation/,
  );

  expectInvalid(
    makeReport({
      status: "compile-only",
      reason: "no runtime font",
      runtimeObserved: false,
      compileOnly: true,
      backendVersion: "",
      fonts: [],
      cases: [],
    }),
    /compile-only: reason/,
  );

  expectInvalid(
    makeReport({
      status: "incomplete",
      reason: "",
      runtimeObserved: false,
      repeatByteIdentical: false,
      backendVersion: "",
      fonts: [],
      cases: [],
    }),
    /incomplete: reason/,
  );
});

test("CLI verifier checks real artifact and font files and returns nonzero on tampering", () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "moui-shaping-report-"));
  const fontPath = path.join(tempDir, "font.ttf");
  const archivePath = path.join(tempDir, "libshaping.a");
  const sharedPath = path.join(tempDir, "libshaping.so");
  fs.writeFileSync(fontPath, "font-bytes");
  fs.writeFileSync(archivePath, "archive");
  fs.writeFileSync(sharedPath, "shared");
  const report = makeReport({
    fonts: [
      {
        id: "fixture",
        path: fontPath,
        bytes: 10,
        sha256: crypto.createHash("sha256").update("font-bytes").digest("hex"),
      },
    ],
    compile: {
      status: "passed",
      compiled: true,
      linked: true,
      archive: archivePath,
      sharedLibrary: sharedPath,
      systemLibraries: ["harfbuzz"],
      log: "",
    },
  });
  const reportPath = path.join(tempDir, "report.json");
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  const validator = path.resolve(
    path.dirname(new URL(import.meta.url).pathname),
    "validate-report.mjs",
  );
  const accepted = spawnSync(
    process.execPath,
    [validator, reportPath, "--platform", "linux", "--backend", "harfbuzz"],
    { encoding: "utf8" },
  );
  assert.equal(accepted.status, 0, accepted.stderr);
  assert.match(accepted.stdout, /valid linux\/harfbuzz passed report/);

  fs.writeFileSync(fontPath, "font-bytez");
  const mutated = spawnSync(
    process.execPath,
    [validator, reportPath, "--platform", "linux", "--backend", "harfbuzz"],
    { encoding: "utf8" },
  );
  assert.equal(mutated.status, 1);
  assert.match(mutated.stderr, /font SHA-256 does not match/);
  fs.rmSync(tempDir, { recursive: true, force: true });
});
