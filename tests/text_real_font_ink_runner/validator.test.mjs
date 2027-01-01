import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

import {
  FIXTURE,
  PROBE_COMMAND,
  RUNNER_COMMAND,
  assertValidProbeReport,
  assertValidReport,
  sha256Bytes,
} from "../../scripts/text-real-font-ink/report_schema.mjs";
import {
  defaultMask,
  defaultObservation,
  makeFailedProbe,
  makeMask,
  makePassedProbe,
  makePassedReport,
  makeSkippedProbe,
  makeSkippedReport,
  probeText,
} from "./report_fixtures.mjs";

function rejectedProbe(overrides, pattern) {
  assert.throws(
    () => assertValidProbeReport(makePassedProbe(overrides), { verifyFiles: false }),
    pattern,
  );
}

function rejectedReport(report, pattern, options = { verifyFiles: false }) {
  assert.throws(() => assertValidReport(report, options), pattern);
}

test("valid passed probe and report are accepted", () => {
  assertValidProbeReport(makePassedProbe(), { verifyFiles: false });
  assertValidReport(makePassedReport(), { verifyFiles: false });
});

test("valid skipped probe and report are accepted", () => {
  assertValidProbeReport(makeSkippedProbe(), { verifyFiles: false });
  assertValidReport(makeSkippedReport(), { verifyFiles: false });
});

test("failed probes are valid typed outcomes but failed reports are never evidence", () => {
  assertValidProbeReport(makeFailedProbe(), { verifyFiles: false });
  rejectedReport(
    makePassedReport({ status: "failed", reason: makeFailedProbe().reason, boundary: makeFailedProbe().boundary, observation: null, repeat: null }),
    /failed report is not accepted as evidence/,
  );
});

test("rejects a mask with no ink pixels", () => {
  const noInk = makeMask([0, 0, 0, 0], 2, 2);
  rejectedProbe(
    { observation: defaultObservation({ mask: noInk }) },
    /coverage mask has no ink pixels/,
  );
  const badCount = { ...defaultMask(), inkPixelCount: 0 };
  rejectedProbe(
    { observation: defaultObservation({ mask: badCount }) },
    /inkPixelCount must match positive coverage bytes/,
  );
});

test("rejects a coverage mask with no partial coverage bytes", () => {
  const binaryMask = makeMask([0, 255, 255, 0], 2, 2);
  rejectedProbe(
    { observation: defaultObservation({ mask: binaryMask }) },
    /no partial coverage pixel/,
  );
});

test("rejects a coverage mask with no zero-coverage background pixel", () => {
  const noBackground = makeMask([255, 128, 255, 128], 2, 2);
  rejectedProbe(
    { observation: defaultObservation({ mask: noBackground }) },
    /no zero-coverage background pixel/,
  );
});

test("rejects inconsistent mask dimensions, counts, coverage, and checksum", () => {
  const base = defaultMask();
  rejectedProbe(
    { observation: defaultObservation({ mask: { ...base, pixelCount: base.pixelCount + 1 } }) },
    /mask pixelCount must equal width\*height/,
  );
  rejectedProbe(
    { observation: defaultObservation({ mask: { ...base, pixels: base.pixels.slice(0, -1) } }) },
    /mask pixels.length must equal pixelCount/,
  );
  rejectedProbe(
    { observation: defaultObservation({ mask: { ...base, pixels: [0, 256, 128, 0, 64, 0] } }) },
    /mask pixel 1 must be an integer in 0..255/,
  );
  rejectedProbe(
    { observation: defaultObservation({ mask: { ...base, maxCoverage: 254 } }) },
    /maxCoverage must match the largest coverage byte/,
  );
  rejectedProbe(
    { observation: defaultObservation({ mask: { ...base, checksum: "0" } }) },
    /mask checksum must be nonzero/,
  );
  rejectedProbe(
    { observation: defaultObservation({ mask: { ...base, checksum: "not-a-number" } }) },
    /mask checksum must be a decimal string/,
  );
  rejectedProbe(
    { observation: defaultObservation({ mask: { ...base, checksum: "12345" } }) },
    /mask checksum mismatch/,
  );
});

test("rejects wrong deterministic probe pixels", () => {
  const base = defaultMask();
  rejectedProbe(
    {
      observation: defaultObservation({
        mask: { ...base, probes: { ...base.probes, ink: { x: 1, y: 0, coverage: 254 } } },
      }),
    },
    /ink probe must be the deterministic first maximum-coverage pixel/,
  );
  rejectedProbe(
    {
      observation: defaultObservation({
        mask: { ...base, probes: { ...base.probes, background: { x: 0, y: 1, coverage: 0 } } },
      }),
    },
    /background probe must be the deterministic first zero-coverage pixel/,
  );
});

test("rejects a malformed or wrong font SHA-256", () => {
  rejectedProbe(
    { observation: defaultObservation({ font: { path: defaultObservation().font.path, name: "DejaVuSans.ttf", bytes: 759720, sha256: "A".repeat(64) } }) },
    /font SHA-256 must be 64 lowercase hex/,
  );
  rejectedProbe(
    { observation: defaultObservation({ font: { path: defaultObservation().font.path, name: "DejaVuSans.ttf", bytes: 759720, sha256: "a".repeat(63) } }) },
    /font SHA-256 must be 64 lowercase hex/,
  );
});

test("rejects wrong font path, name, or byte count", () => {
  rejectedProbe(
    { observation: defaultObservation({ font: { ...defaultObservation().font, path: "/tmp/other.ttf" } }) },
    /selected font path must equal the documented candidate/,
  );
  rejectedProbe(
    {
      observation: defaultObservation({
        font: { ...defaultObservation().font, name: "Other.ttf" },
      }),
    },
    /font name must match the selected path basename/,
  );
  rejectedProbe(
    { observation: defaultObservation({ font: { ...defaultObservation().font, bytes: 0 } }) },
    /font bytes must be a positive integer/,
  );
});

test("rejects wrong fixture string, point size, phase, or layout", () => {
  rejectedProbe({ fixture: { ...FIXTURE, text: "Sun!" } }, /fixture string must be exactly Sun/);
  rejectedProbe({ fixture: { ...FIXTURE, pointSize: 15.5 } }, /fixture pointSize must be exactly 16/);
  rejectedProbe({ fixture: { ...FIXTURE, phaseX: 0.5 } }, /fixture phase must be 0.0\/0.0/);
  rejectedProbe({ fixture: { ...FIXTURE, phaseY: -0.01 } }, /fixture phase must be 0.0\/0.0/);
  rejectedProbe({ fixture: { ...FIXTURE, layout: "LayoutConfig::new(font_size=15.0)" } }, /fixture layout must be LayoutConfig::new\(\)/);
  rejectedProbe({ fixture: { ...FIXTURE, extra: "x" } }, /fixture must contain exactly/);
  rejectedReport(
    makePassedReport({ fixture: { ...FIXTURE, pointSize: 16.5 } }),
    /fixture pointSize must be exactly 16/,
  );
});

test("rejects changed glyph facts, notdef glyph id, and missing glyph coverage", () => {
  const base = defaultObservation();
  rejectedProbe(
    {
      observation: defaultObservation({
        glyphs: [...base.glyphs.slice(0, 2)],
      }),
    },
    /glyphs must cover every fixture scalar/,
  );
  rejectedProbe(
    {
      observation: defaultObservation({
        glyphId: 0,
        glyphs: [{ text: "S", codePoint: 83, glyphId: 0 }, ...base.glyphs.slice(1)],
      }),
    },
    /glyphId must be a positive integer/,
  );
  rejectedProbe(
    {
      observation: defaultObservation({
        glyphId: 7,
      }),
    },
    /glyphId must identify the first bounded scalar/,
  );
});

test("rejects report capability promotion, non-empty promotions, and true claim flags", () => {
  rejectedReport(
    makePassedReport({ capabilities: { TextShaping: "supported", EmojiText: "partial" } }),
    /capabilities must remain TextShaping=partial and EmojiText=partial/,
  );
  rejectedReport(
    makePassedReport({ capabilities: { TextShaping: "partial", EmojiText: "partial", Other: "partial" } }),
    /capabilities must contain only TextShaping and EmojiText/,
  );
  rejectedReport(
    makePassedReport({ promotions: ["TextShaping"] }),
    /promotions must be empty/,
  );
  const claimFlags = { ...makePassedReport().claimFlags, parityClaimed: true };
  rejectedReport(makePassedReport({ claimFlags }), /claim flag parityClaimed must be false/);
  rejectedReport(
    makePassedReport({ parityClaimed: true }),
    /unsupported claim field parityClaimed must be false or absent/,
  );
  rejectedReport(
    makePassedReport({ runtimeObserved: true }),
    /unsupported claim field runtimeObserved must be false or absent/,
  );
  rejectedReport(
    makePassedReport({ claimFlags: { ...makePassedReport().claimFlags, hardwareGpuClaimed: "yes" } }),
    /claim flag hardwareGpuClaimed must be false/,
  );
});

test("rejects timing fields anywhere in a report", () => {
  rejectedReport(
    makePassedReport({ presentMs: 3.25 }),
    /forbidden timing field presentMs/,
  );
  rejectedReport(
    makePassedReport({ timing: { total: 4 } }),
    /forbidden timing field timing/,
  );
  rejectedReport(
    makePassedReport({ observedAt: "2027-01-01T00:00:00Z" }),
    /forbidden timing field observedAt/,
  );
  rejectedReport(
    makePassedReport({
      invocations: [
        makePassedReport().invocations[0],
        { ...makePassedReport().invocations[1], presentMs: 1.5 },
      ],
    }),
    /forbidden timing field invocations\[1\]\.presentMs/,
  );
});

test("rejects pass reports with unsupported, missing, or duplicate commands", () => {
  rejectedReport(
    makePassedReport({
      commands: ["moon test tests/text_real_font_ink --target native", RUNNER_COMMAND],
    }),
    /unsupported command/,
  );
  rejectedReport(
    makePassedReport({ commands: [PROBE_COMMAND] }),
    /passed report must cite the bounded probe and runner commands/,
  );
  rejectedReport(
    makePassedReport({ commands: [PROBE_COMMAND, PROBE_COMMAND, RUNNER_COMMAND] }),
    /commands must not contain duplicates/,
  );
  rejectedReport(
    makePassedReport({ commands: [RUNNER_COMMAND] }),
    /passed report must cite the bounded probe and runner commands/,
  );
});

test("rejects skipped or failed reports with non-null observations and wrong boundaries", () => {
  rejectedReport(
    makeSkippedReport({ observation: defaultObservation() }),
    /skipped report must have observation:null/,
  );
  rejectedReport(
    makeSkippedReport({ reason: "host font unavailable" }),
    /skipped report needs an explicit SKIP: reason/,
  );
  rejectedReport(
    makeSkippedReport({ boundary: "host-local-real-font-glyph-mask-ink-not-cross-platform-glyph-identity-not-full-shaping-not-physical-desktop-L3" }),
    /skipped report boundary must be/,
  );
  rejectedProbe(
    makePassedProbe({ platform: "unknown", arch: "unknown" }),
    /passed host platform must be supported/,
  );
  rejectedProbe(
    makePassedProbe({ arch: "unknown" }),
    /passed host architecture must be observed/,
  );
});

test("rejects repeated checksum and mask-facts mismatches between invocations", () => {
  const report = makePassedReport();
  report.invocations[1].probe.observation.mask = makeMask([0, 254, 128, 0, 64, 0], 3, 2, 0, 1);
  report.repeat.factsIdentical = false;
  rejectedReport(report, /repeat maskFactsIdentical mismatch/);

  const flagReport = makePassedReport();
  flagReport.repeat.checksumIdentical = false;
  rejectedReport(flagReport, /repeat checksumIdentical mismatch/);

  const maskFlagReport = makePassedReport();
  maskFlagReport.repeat.maskFactsIdentical = false;
  rejectedReport(maskFlagReport, /repeat maskFactsIdentical mismatch/);
});

test("rejects repeated fact mismatches between invocations", () => {
  const report = makePassedReport();
  report.invocations[1].probe.observation.metrics.ascent = 1902;
  rejectedReport(report, /repeat factsIdentical mismatch/);

  const flagReport = makePassedReport();
  flagReport.repeat.factsIdentical = false;
  rejectedReport(flagReport, /repeat factsIdentical mismatch/);
});

test("rejects repeated font SHA-256 mismatches", () => {
  const report = makePassedReport();
  report.repeat.factsIdentical = false;
  report.repeat.fontSha256Identical = true;
  report.invocations[1].probe.observation.font = {
    ...report.invocations[1].probe.observation.font,
    sha256: "b".repeat(64),
  };
  rejectedReport(report, /repeat fontSha256Identical mismatch/);

  const flagReport = makePassedReport();
  flagReport.repeat.fontSha256Identical = false;
  rejectedReport(flagReport, /repeat fontSha256Identical mismatch/);
});

test("rejects repeated glyph-id mismatches", () => {
  const report = makePassedReport();
  report.invocations[1].probe.observation.glyphId = 55;
  report.invocations[1].probe.observation.glyphs[0].glyphId = 55;
  report.repeat.factsIdentical = false;
  rejectedReport(report, /repeat glyphIdsIdentical mismatch/);

  const flagReport = makePassedReport();
  flagReport.repeat.glyphIdsIdentical = false;
  rejectedReport(flagReport, /repeat glyphIdsIdentical mismatch/);
});

test("rejects repeated probe-byte, probe-pixel, and aggregate observation mismatches", () => {
  const byteReport = makePassedReport();
  byteReport.invocations[1].probeSha256 = crypto
    .createHash("sha256")
    .update("different bytes", "utf8")
    .digest("hex");
  rejectedReport(byteReport, /repeat probeBytesIdentical mismatch/);

  const probeFlagReport = makePassedReport();
  probeFlagReport.repeat.probesIdentical = false;
  rejectedReport(probeFlagReport, /repeat probesIdentical mismatch/);

  const aggregateReport = makePassedReport();
  aggregateReport.observation = defaultObservation({
    mask: makeMask([0, 255, 128, 0, 64, 0], 3, 2, 1, 1),
  });
  rejectedReport(aggregateReport, /aggregate observation must equal invocation 1 observation/);
});

test("rejects repeat invocation exit codes that do not match status", () => {
  const report = makePassedReport();
  report.invocations[1].exitCode = 1;
  rejectedReport(report, /passed probe invocations must exit zero/);

  const skipped = makeSkippedReport();
  skipped.invocations[1].exitCode = 1;
  rejectedReport(skipped, /skipped probe invocations must exit zero/);
});

test("rejects skipped repeat reason or probe-byte differences", () => {
  const report = makeSkippedReport();
  report.invocations[1].probe.reason = "SKIP: another reason";
  assert.throws(
    () => assertValidReport(report, { verifyFiles: false }),
    /skipped reasons differ across invocations/,
  );
  const bytes = makeSkippedReport();
  bytes.invocations[1].probeSha256 = "c".repeat(64);
  rejectedReport(bytes, /skipped probe bytes differ across invocations/);
});

test("validates artifact files, font bytes/SHA, and probe content when verifyFiles is enabled", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "moui-sun-real-font-ink-schema-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const fontPath = path.join(dir, "synthetic.ttf");
  const fontBytes = Buffer.from("synthetic TrueType bytes", "utf8");
  fs.writeFileSync(fontPath, fontBytes);
  const fontSha = sha256Bytes(fontBytes);
  const observation = defaultObservation({
    font: {
      path: fontPath,
      name: "synthetic.ttf",
      bytes: fontBytes.length,
      sha256: fontSha,
    },
  });
  const report = makePassedReport({ observation });
  for (const entry of report.invocations) {
    const probePath = path.join(dir, entry.probePath);
    const logPath = path.join(dir, entry.logPath);
    fs.mkdirSync(path.dirname(probePath), { recursive: true });
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    fs.writeFileSync(probePath, probeText(entry.probe));
    fs.writeFileSync(logPath, "invocation log\n");
  }
  assertValidReport(report, {
    reportPath: path.join(dir, "report.json"),
    verifyFiles: true,
    fontCandidates: { linux: fontPath },
  });

  fs.writeFileSync(
    path.join(dir, report.invocations[1].probePath),
    `${probeText(report.invocations[1].probe)}\n`,
  );
  assert.throws(
    () =>
      assertValidReport(report, {
        reportPath: path.join(dir, "report.json"),
        verifyFiles: true,
        fontCandidates: { linux: fontPath },
      }),
    /probeSha256 does not match/,
  );
});

test("rejects a recorded font SHA or byte count that disagrees with the host file", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "moui-sun-real-font-ink-font-sha-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const fontPath = path.join(dir, "font.ttf");
  const fontBytes = Buffer.from("real local bytes", "utf8");
  fs.writeFileSync(fontPath, fontBytes);
  const realSha = sha256Bytes(fontBytes);

  const wrongSha = defaultObservation({
    font: {
      path: fontPath,
      name: "font.ttf",
      bytes: fontBytes.length,
      sha256: "d".repeat(64),
    },
  });
  rejectedReport(
    makePassedReport({ observation: wrongSha }),
    /recorded font SHA-256 does not match/,
    {
      reportPath: path.join(dir, "report.json"),
      verifyFiles: true,
      fontCandidates: { linux: fontPath },
    },
  );

  const wrongBytes = defaultObservation({
    font: {
      path: fontPath,
      name: "font.ttf",
      bytes: fontBytes.length + 1,
      sha256: realSha,
    },
  });
  rejectedReport(
    makePassedReport({ observation: wrongBytes }),
    /recorded font byte size .* does not match/,
    {
      reportPath: path.join(dir, "report.json"),
      verifyFiles: true,
      fontCandidates: { linux: fontPath },
    },
  );
});

test("validator CLI accepts a skipped report with matching artifacts and rejects bad input", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "moui-sun-real-font-ink-cli-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const validator = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../scripts/text-real-font-ink/validate-report.mjs",
  );

  const report = makeSkippedReport();
  for (const entry of report.invocations) {
    const probePath = path.join(dir, entry.probePath);
    const logPath = path.join(dir, entry.logPath);
    fs.mkdirSync(path.dirname(probePath), { recursive: true });
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    fs.writeFileSync(probePath, probeText(entry.probe));
    fs.writeFileSync(logPath, "log\n");
  }
  const reportPath = path.join(dir, "report.json");
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

  const ok = spawnSync(
    process.execPath,
    [validator, reportPath, "--platform", "linux"],
    { encoding: "utf8" },
  );
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /valid linux\/x86_64 skipped report/);

  const wrongPlatform = spawnSync(
    process.execPath,
    [validator, reportPath, "--platform", "macos"],
    { encoding: "utf8" },
  );
  assert.equal(wrongPlatform.status, 1);
  assert.match(wrongPlatform.stderr, /expected platform macos, observed linux/);

  const badReportPath = path.join(dir, "bad.json");
  fs.writeFileSync(badReportPath, "{\"status\":\"passed\"}\n");
  const bad = spawnSync(process.execPath, [validator, badReportPath], {
    encoding: "utf8",
  });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /schemaVersion must be 1/);

  const missing = spawnSync(
    process.execPath,
    [validator, path.join(dir, "missing.json")],
    { encoding: "utf8" },
  );
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /report file is missing/);
});
