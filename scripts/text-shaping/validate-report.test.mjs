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
  SCRIPTED_REPORT_KIND,
  assertValidScriptedReport,
  assertValidReport,
  caseChecksum,
  reportChecksum,
  scriptedCaseState,
  scriptedReportState,
  scriptedTotals,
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

function makeNonPassedReport(status, overrides = {}) {
  const reason =
    status === "compile-only"
      ? "compile-only: SKIP: no runtime font was found for proof"
      : status === "incomplete"
        ? "incomplete: runtime proof failed"
        : "SKIP: runtime backend is unavailable";
  const compile =
    status === "skipped"
      ? {
          status: "skipped",
          compiled: false,
          linked: false,
          archive: "",
          systemLibraries: [],
          log: "",
        }
      : {
          status: "passed",
          compiled: true,
          linked: true,
          archive: "artifacts/libshaping.a",
          systemLibraries: ["harfbuzz"],
          log: "",
        };
  return makeReport({
    status,
    reason,
    runtimeObserved: false,
    compileOnly: status === "compile-only",
    repeatByteIdentical: false,
    backendVersion: "",
    fonts: [],
    cases: [],
    compile,
    ...overrides,
  });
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

test("accepts CoreText and DirectWrite reports only with their system libraries", () => {
  const coretext = makeReport({
    platform: "macos",
    backend: "coretext",
    backendVersion: "CoreText macOS test",
    platformVersion: "macOS 14 test",
    toolchainVersion: "clang test",
    compile: {
      status: "passed",
      compiled: true,
      linked: true,
      archive: "artifacts/libshaping.a",
      systemLibraries: ["CoreText", "CoreFoundation", "AppKit"],
      log: "artifacts/build.log",
    },
  });
  assert.doesNotThrow(() =>
    assertValidReport(coretext, {
      verifyFiles: false,
      expectedPlatform: "macos",
      expectedBackend: "coretext",
    }),
  );
  const directwrite = makeReport({
    platform: "windows",
    backend: "directwrite",
    backendVersion: "DirectWrite 1.0 test",
    platformVersion: "Windows 11 test",
    toolchainVersion: "MSVC 19 test",
    compile: {
      status: "passed",
      compiled: true,
      linked: true,
      archive: "artifacts/shaping.lib",
      systemLibraries: ["DWrite", "OleAut32", "User32"],
      log: "artifacts/build.log",
    },
  });
  assert.doesNotThrow(() =>
    assertValidReport(directwrite, {
      verifyFiles: false,
      expectedPlatform: "windows",
      expectedBackend: "directwrite",
    }),
  );
  const wrongLibs = makeReport({
    platform: "macos",
    backend: "coretext",
    compile: {
      status: "passed",
      compiled: true,
      linked: true,
      archive: "artifacts/libshaping.a",
      systemLibraries: ["CoreText"],
      log: "",
    },
  });
  expectInvalid(wrongLibs, /missing CoreFoundation/);
  const wrongBackend = makeReport({
    platform: "macos",
    backend: "coretext",
  });
  expectInvalid(wrongBackend, /expected backend directwrite/, {
    expectedBackend: "directwrite",
  });
});

function scriptedCase(overrides = {}) {
  const base = {
    id: "latin_ligature",
    category: "scripted-latin",
    backend: "scripted-fixture",
    direction: "ltr",
    inputText: "fi",
    expectedInvariant: "fi collapses into one cluster",
    observed: "scripted fixture glyphs=1",
    status: "pass",
    errorKind: "",
    fallbackReason: "",
    glyphCount: 1,
    advanceCount: 1,
    totalAdvance: 12,
    widthConsistent: true,
    clusterMonotonic: true,
    collapseObserved: true,
    markOffsetObserved: false,
    reorderObserved: false,
    glyphs: [
      {
        glyphId: 5042,
        clusterOffset: 0,
        xAdvance: 12,
        yAdvance: 0,
        xOffset: 0,
        yOffset: 0,
        flags: ["ligature", "substitute"],
      },
    ],
    checksum: "",
  };
  const record = { ...base, ...overrides };
  record.checksum = crypto
    .createHash("sha256")
    .update(scriptedCaseState(record), "utf8")
    .digest("hex");
  return record;
}

function makeScriptedReport(overrides = {}) {
  const report = {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: SCRIPTED_REPORT_KIND,
    suite: "tests/text_shaping",
    mode: "scripted-contract-fixtures",
    backend: "scripted-fixture",
    deterministic: true,
    runtimeObserved: false,
    compileOnly: false,
    evidenceBoundary:
      "scripted-contract-fixtures; not platform runtime observation; glyph ids and metrics remain host-local; TextShaping and EmojiText remain partial",
    capabilities: { TextShaping: "partial", EmojiText: "partial" },
    promotions: [],
    physicalDesktopL3: false,
    crossPlatformGlyphIdentity: false,
    colorEmojiObserved: false,
    cases: [
      scriptedCase(),
      scriptedCase({
        id: "arabic_mark",
        category: "scripted-arabic",
        direction: "rtl",
        inputText: "سّ",
        glyphCount: 2,
        advanceCount: 1,
        totalAdvance: 6,
        collapseObserved: true,
        markOffsetObserved: true,
        glyphs: [
          {
            glyphId: 20,
            clusterOffset: 0,
            xAdvance: 6,
            yAdvance: 0,
            xOffset: 0,
            yOffset: 0,
            flags: [],
          },
          {
            glyphId: 21,
            clusterOffset: 0,
            xAdvance: 0,
            yAdvance: 0,
            xOffset: -1,
            yOffset: -4,
            flags: ["mark"],
          },
        ],
      }),
      scriptedCase({
        id: "mixed_ltr_rtl",
        category: "scripted-bidi",
        inputText: "ABאב",
        glyphCount: 4,
        advanceCount: 4,
        totalAdvance: 24,
        collapseObserved: false,
        clusterMonotonic: false,
        reorderObserved: true,
        glyphs: [
          {
            glyphId: 100,
            clusterOffset: 0,
            xAdvance: 6,
            yAdvance: 0,
            xOffset: 0,
            yOffset: 0,
            flags: [],
          },
          {
            glyphId: 101,
            clusterOffset: 1,
            xAdvance: 6,
            yAdvance: 0,
            xOffset: 0,
            yOffset: 0,
            flags: [],
          },
          {
            glyphId: 103,
            clusterOffset: 3,
            xAdvance: 7,
            yAdvance: 0,
            xOffset: 0,
            yOffset: 0,
            flags: [],
          },
          {
            glyphId: 102,
            clusterOffset: 2,
            xAdvance: 5,
            yAdvance: 0,
            xOffset: 0,
            yOffset: 0,
            flags: [],
          },
        ],
      }),
      scriptedCase({
        id: "empty_text",
        category: "contract-boundary",
        backend: "simplified",
        inputText: "",
        glyphCount: 0,
        advanceCount: 0,
        totalAdvance: 0,
        collapseObserved: false,
        glyphs: [],
      }),
      scriptedCase({
        id: "malformed_text",
        category: "typed-error",
        backend: "simplified",
        inputText: "",
        errorKind: "malformed-input",
        glyphCount: 0,
        advanceCount: 0,
        totalAdvance: 0,
        collapseObserved: false,
        glyphs: [],
      }),
      scriptedCase({
        id: "fallback_identity",
        category: "fallback",
        backend: "simplified",
        inputText: "Hi",
        fallbackReason: "SKIP: host shaping bridge unavailable",
        glyphCount: 2,
        advanceCount: 2,
        totalAdvance: 12,
        collapseObserved: false,
        glyphs: [
          {
            glyphId: 0,
            clusterOffset: 0,
            xAdvance: 6,
            yAdvance: 0,
            xOffset: 0,
            yOffset: 0,
            flags: [],
          },
          {
            glyphId: 1,
            clusterOffset: 1,
            xAdvance: 6,
            yAdvance: 0,
            xOffset: 0,
            yOffset: 0,
            flags: [],
          },
        ],
      }),
    ],
    totals: {},
    checksum: "",
  };
  for (const [key, value] of Object.entries(overrides)) {
    report[key] = value;
  }
  report.totals = scriptedTotals(report);
  report.checksum = crypto
    .createHash("sha256")
    .update(scriptedReportState(report), "utf8")
    .digest("hex");
  return report;
}

test("accepts an honest scripted report and rejects tampering or backend mislabeling", () => {
  assert.doesNotThrow(() => assertValidScriptedReport(makeScriptedReport()));

  const tamperedCase = makeScriptedReport();
  tamperedCase.cases[0].glyphs[0].glyphId = 5043;
  assert.throws(
    () => assertValidScriptedReport(tamperedCase),
    /scripted case checksum mismatch/,
  );

  const tamperedReport = makeScriptedReport();
  tamperedReport.checksum = "0".repeat(64);
  assert.throws(
    () => assertValidScriptedReport(tamperedReport),
    /scripted report checksum mismatch/,
  );

  const fabricatedRuntime = makeScriptedReport({ runtimeObserved: true });
  assert.throws(
    () => assertValidScriptedReport(fabricatedRuntime),
    /must not claim runtime observation/,
  );

  const mislabeledCase = makeScriptedReport();
  mislabeledCase.cases[2].backend = "harfbuzz";
  mislabeledCase.cases[2].checksum = crypto
    .createHash("sha256")
    .update(scriptedCaseState(mislabeledCase.cases[2]), "utf8")
    .digest("hex");
  mislabeledCase.totals = scriptedTotals(mislabeledCase);
  mislabeledCase.checksum = crypto
    .createHash("sha256")
    .update(scriptedReportState(mislabeledCase), "utf8")
    .digest("hex");
  assert.throws(
    () => assertValidScriptedReport(mislabeledCase),
    /scripted backend must be scripted-fixture or simplified/,
  );

  const promoted = makeScriptedReport({
    capabilities: { TextShaping: "native", EmojiText: "partial" },
  });
  assert.throws(
    () => assertValidScriptedReport(promoted),
    /capabilities must remain TextShaping=partial/,
  );
});

test("CLI verifier accepts and rejects a scripted report", () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "moui-scripted-report-"));
  const reportPath = path.join(tempDir, "report.json");
  const report = makeScriptedReport();
  fs.writeFileSync(reportPath, `${JSON.stringify(report)}\n`, "utf8");
  const validator = path.resolve(
    path.dirname(new URL(import.meta.url).pathname),
    "validate-scripted-report.mjs",
  );
  const accepted = spawnSync(process.execPath, [validator, reportPath], {
    encoding: "utf8",
  });
  assert.equal(accepted.status, 0, accepted.stderr);
  assert.match(accepted.stdout, /valid scripted-contract report/);
  assert.match(accepted.stdout, /runtimeObserved=false/);

  const mutated = makeScriptedReport();
  mutated.cases[3].totalAdvance = 1;
  fs.writeFileSync(reportPath, `${JSON.stringify(mutated)}\n`, "utf8");
  const rejected = spawnSync(process.execPath, [validator, reportPath], {
    encoding: "utf8",
  });
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /glyph advances do not sum to totalAdvance|scripted report checksum mismatch/);
  fs.rmSync(tempDir, { recursive: true, force: true });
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

test("accepts desktop CoreText and DirectWrite skipped, compile-only, and incomplete reports", () => {
  const macSkipped = makeNonPassedReport("skipped", {
    platform: "macos",
    backend: "coretext",
    reason:
      "SKIP: macOS CoreText SDK headers, framework, compiler, or Node is unavailable",
  });
  assert.doesNotThrow(() =>
    assertValidReport(macSkipped, {
      verifyFiles: false,
      expectedPlatform: "macos",
      expectedBackend: "coretext",
    }),
  );

  const winCompileOnly = makeNonPassedReport("compile-only", {
    platform: "windows",
    backend: "directwrite",
    reason:
      "compile-only: SKIP: DirectWrite availability probe reported unavailable (HRESULT 0x8007007E)",
    compile: {
      status: "passed",
      compiled: true,
      linked: true,
      archive: "artifacts/shaping.lib",
      systemLibraries: ["DWrite", "OleAut32", "User32", "Version", "Kernel32", "Ole32"],
      log: "artifacts/windows-build.log",
    },
  });
  assert.doesNotThrow(() =>
    assertValidReport(winCompileOnly, {
      verifyFiles: false,
      expectedPlatform: "windows",
      expectedBackend: "directwrite",
    }),
  );

  const macIncomplete = makeNonPassedReport("incomplete", {
    platform: "macos",
    backend: "coretext",
    reason:
      "incomplete: installed CoreText font candidates did not satisfy Latin ligature proof",
    compile: {
      status: "passed",
      compiled: true,
      linked: true,
      archive: "artifacts/libshaping.a",
      systemLibraries: [
        "CoreText",
        "CoreFoundation",
        "Foundation",
        "AppKit",
        "objc",
        "c++",
        "c++abi",
      ],
      log: "artifacts/macos-build.log",
    },
  });
  assert.doesNotThrow(() =>
    assertValidReport(macIncomplete, {
      verifyFiles: false,
      expectedPlatform: "macos",
      expectedBackend: "coretext",
    }),
  );

  const winCompileFailed = makeNonPassedReport("incomplete", {
    platform: "windows",
    backend: "directwrite",
    reason: "incomplete: DirectWrite shim compile failed; see the build log",
    compile: {
      status: "failed",
      compiled: false,
      linked: false,
      archive: "",
      systemLibraries: [],
      log: "artifacts/windows-build.log",
    },
  });
  assert.doesNotThrow(() =>
    assertValidReport(winCompileFailed, {
      verifyFiles: false,
      expectedPlatform: "windows",
      expectedBackend: "directwrite",
    }),
  );
});

test("rejects non-passed reports that claim runtime fields", () => {
  const base = makeNonPassedReport("compile-only", {
    platform: "macos",
    backend: "coretext",
    compile: {
      status: "passed",
      compiled: true,
      linked: true,
      archive: "artifacts/libshaping.a",
      systemLibraries: ["CoreText", "CoreFoundation", "AppKit"],
      log: "",
    },
  });
  expectInvalid(
    { ...base, backendVersion: "CoreText 1.0", checksum: "" },
    /non-passed report must not record backend runtime version/,
  );
  expectInvalid(
    {
      ...base,
      fonts: [
        {
          id: "fixture",
          path: "/system/font.ttf",
          bytes: 128,
          sha256: "a".repeat(64),
        },
      ],
    },
    /non-passed report must not record runtime fonts/,
  );
  expectInvalid(
    { ...base, cases: [passedCase()] },
    /non-passed report must not record runtime cases/,
  );
  expectInvalid(
    { ...base, checksum: "b".repeat(64) },
    /non-passed report must have empty checksum/,
  );
  expectInvalid(
    { ...base, repeatByteIdentical: true },
    /non-passed report must not claim byte-identical runtime repeat/,
  );
});

test("rejects notdef glyph ids and fabricated desktop runtime versions", () => {
  const notdef = makeReport();
  notdef.cases[0].glyphs[0].glyphId = 0;
  notdef.cases[0].checksum = caseChecksum(notdef.cases[0]);
  finishReport(notdef);
  expectInvalid(notdef, /glyphId must be a positive integer \(notdef glyph id 0/);

  const desktopMissingVersion = makeReport({
    platform: "macos",
    backend: "coretext",
    backendVersion: "",
    compile: {
      status: "passed",
      compiled: true,
      linked: true,
      archive: "artifacts/libshaping.a",
      systemLibraries: ["CoreText", "CoreFoundation", "AppKit"],
      log: "",
    },
  });
  expectInvalid(desktopMissingVersion, /backendVersion is empty/);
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
      repeatByteIdentical: false,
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
