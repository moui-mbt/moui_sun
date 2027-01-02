#!/usr/bin/env node
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import {
  ACCESSIBILITY_REPORT_TAGS,
  ACCESSIBILITY_TRANSPORT_CHUNK_CHARS,
  ACCESSIBILITY_TRANSPORT_PREFIX,
  reassembleAccessibilityReports,
  transportFramesForText,
} from "./reassemble-accessibility-logcat.mjs";

const PROVIDER_RAW_1 = ACCESSIBILITY_REPORT_TAGS[0];
const PROVIDER_RAW_2 = ACCESSIBILITY_REPORT_TAGS[1];
const PROVIDER_FINAL = ACCESSIBILITY_REPORT_TAGS[2];
const EVENTS_RAW_1 = ACCESSIBILITY_REPORT_TAGS[3];
const EVENTS_RAW_2 = ACCESSIBILITY_REPORT_TAGS[4];

function logLine(tag, message, index = 1) {
  return `12-30 11:56:30.${String(index).padStart(3, "0")}  1234  1234 I ${tag}: ${message}`;
}

function chunkedLog(tag, text) {
  return transportFramesForText(text)
    .map((frame, index) => logLine(tag, frame, index))
    .join("\n");
}

function sha256(text) {
  return createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex");
}

test("large chunked provider report reassembles byte-identical and preserves legacy filtered shape", () => {
  const report = { schemaVersion: 1, kind: "moui-sun-android-a11y-proof", payload: "x".repeat(12000) };
  const text = JSON.stringify(report);
  const log = chunkedLog(PROVIDER_RAW_1, text);
  assert.ok(log.split("\n").length > 3, "fixture must exercise multiple bounded chunks");
  assert.ok(
    log.split("\n").every((line) =>
      line.length < 2000 && line.includes(PROVIDER_RAW_1),
    ),
    "every transported line must remain bounded and keep the report tag",
  );
  const result = reassembleAccessibilityReports(log);
  assert.deepEqual(result.diagnostics, []);
  assert.deepEqual(result.reports, [{ tag: PROVIDER_RAW_1, rawText: text }]);
  assert.equal(result.outputText, `${PROVIDER_RAW_1}: ${text}\n`);
  assert.equal(sha256(result.reports[0].rawText), sha256(text));
});

test("chunks may arrive out of index order and still reassemble by explicit index", () => {
  const text = JSON.stringify({ schemaVersion: 1, payload: "y".repeat(9000) });
  const frames = transportFramesForText(text);
  const reversed = frames
    .slice()
    .reverse()
    .map((frame, index) => logLine(PROVIDER_RAW_2, frame, index));
  const result = reassembleAccessibilityReports(reversed.join("\n"));
  assert.deepEqual(result.diagnostics, []);
  assert.equal(result.reports[0].rawText, text);
});

test("legacy single-line raw reports remain accepted byte-identically", () => {
  const text = JSON.stringify({ schemaVersion: 1, status: "skipped" });
  const log = [
    logLine(PROVIDER_RAW_1, text),
    logLine(PROVIDER_RAW_2, text),
    logLine(PROVIDER_FINAL, text),
  ].join("\n");
  const result = reassembleAccessibilityReports(log);
  assert.deepEqual(result.diagnostics, []);
  assert.equal(result.reports.length, 3);
  assert.ok(result.reports.every(({ rawText }) => rawText === text));
});

test("missing chunk fails closed instead of emitting a truncated report", () => {
  const text = JSON.stringify({ schemaVersion: 1, payload: "z".repeat(9000) });
  const frames = transportFramesForText(text);
  assert.ok(frames.length > 2);
  const log = frames
    .slice(0, -1)
    .map((frame, index) => logLine(PROVIDER_RAW_1, frame, index))
    .join("\n");
  const result = reassembleAccessibilityReports(log);
  assert.equal(result.reports.length, 0);
  assert.equal(result.outputText, "");
  assert.equal(result.diagnostics.length, 1);
  assert.match(result.diagnostics[0].error, /missing/);
});

test("duplicate chunk index fails closed", () => {
  const text = JSON.stringify({ schemaVersion: 1, payload: "d".repeat(9000) });
  const frames = transportFramesForText(text);
  const duplicate = frames.concat(frames[0]);
  const result = reassembleAccessibilityReports(
    duplicate.map((frame, index) => logLine(EVENTS_RAW_1, frame, index)).join("\n"),
  );
  assert.equal(result.reports.length, 0);
  assert.match(result.diagnostics[0].error, /duplicate chunk index/);
});

test("hash mismatch fails closed", () => {
  const text = JSON.stringify({ schemaVersion: 1, payload: "h".repeat(9000) });
  const frames = transportFramesForText(text);
  const tampered = frames.slice();
  tampered[0] = tampered[0].replace(
    /\|[0-9a-f]{64}\|/,
    `|${"0".repeat(64)}|`,
  );
  const result = reassembleAccessibilityReports(
    tampered.map((frame, index) => logLine(EVENTS_RAW_1, frame, index)).join("\n"),
  );
  assert.equal(result.reports.length, 0);
  assert.match(result.diagnostics[0].error, /sha256|disagree/);
});

test("declared byte-length mismatch fails closed", () => {
  const text = JSON.stringify({ schemaVersion: 1, payload: "l".repeat(9000) });
  const frames = transportFramesForText(text);
  const tampered = frames.map((frame) => {
    const fields = frame.slice(ACCESSIBILITY_TRANSPORT_PREFIX.length).split("|");
    fields[0] = String(Number(fields[0]) + 1);
    return `${ACCESSIBILITY_TRANSPORT_PREFIX}${fields.join("|")}`;
  });
  const result = reassembleAccessibilityReports(
    tampered.map((frame, index) => logLine(EVENTS_RAW_2, frame, index)).join("\n"),
  );
  assert.equal(result.reports.length, 0);
  assert.match(result.diagnostics[0].error, /decoded byte length/);
});

test("malformed base64 chunk fails closed", () => {
  const text = JSON.stringify({ schemaVersion: 1, payload: "b".repeat(9000) });
  const frames = transportFramesForText(text);
  const tampered = frames.slice();
  tampered[0] = tampered[0].replace(/\|([A-Za-z0-9+/]+)$/, "|***bad***");
  const result = reassembleAccessibilityReports(
    tampered.map((frame, index) => logLine(PROVIDER_RAW_1, frame, index)).join("\n"),
  );
  assert.equal(result.reports.length, 0);
  assert.match(result.diagnostics[0].error, /base64/);
});

test("truncated legacy line fails closed", () => {
  const text = JSON.stringify({ schemaVersion: 1, payload: "t".repeat(12000) });
  const truncated = `12-30 11:56:30.000  1234  1234 I ${PROVIDER_RAW_1}: ${text.slice(0, 4032)}`;
  const result = reassembleAccessibilityReports(truncated);
  assert.equal(result.reports.length, 0);
  assert.match(result.diagnostics[0].error, /JSON object/);
});

test("mixed chunk frames and legacy line fail closed", () => {
  const text = JSON.stringify({ schemaVersion: 1, payload: "m".repeat(9000) });
  const log = [
    chunkedLog(PROVIDER_RAW_1, text),
    logLine(PROVIDER_RAW_1, text),
  ].join("\n");
  const result = reassembleAccessibilityReports(log);
  assert.equal(result.reports.length, 0);
  assert.match(result.diagnostics[0].error, /mixed/);
});

test("explicit invalid transport marker fails closed", () => {
  const log = logLine(EVENTS_RAW_1, "MOUI_A11Y_XPORT_INVALID|report-bytes-out-of-bounds");
  const result = reassembleAccessibilityReports(log);
  assert.equal(result.reports.length, 0);
  assert.match(result.diagnostics[0].error, /invalid transport/);
});

test("empty log writes empty filtered log with success exit", () => {
  const dir = mkdtempSync(join(tmpdir(), "moui-a11y-transport-"));
  try {
    const source = join(dir, "logcat.txt");
    const dest = join(dir, "filtered.txt");
    writeFileSync(source, "", "utf8");
    const result = spawnSync(
      process.execPath,
      [
        new URL("./reassemble-accessibility-logcat.mjs", import.meta.url).pathname,
        "--out",
        dest,
        source,
      ],
      { encoding: "utf8" },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.equal(readFileSync(dest, "utf8"), "");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI writes valid subset, reports diagnostics, and exits nonzero on malformed chunk", () => {
  const dir = mkdtempSync(join(tmpdir(), "moui-a11y-transport-"));
  try {
    const source = join(dir, "logcat.txt");
    const dest = join(dir, "filtered.txt");
    const good = JSON.stringify({ schemaVersion: 1, status: "skipped" });
    const large = JSON.stringify({ schemaVersion: 1, payload: "c".repeat(9000) });
    const frames = transportFramesForText(large);
    writeFileSync(
      source,
      [
        logLine(PROVIDER_RAW_1, good),
        logLine(PROVIDER_RAW_2, good),
        frames
          .slice(0, -1)
          .map((frame, index) => logLine(PROVIDER_FINAL, frame, index))
          .join("\n"),
      ].join("\n"),
      "utf8",
    );
    const result = spawnSync(
      process.execPath,
      [
        new URL("./reassemble-accessibility-logcat.mjs", import.meta.url).pathname,
        "--out",
        dest,
        source,
      ],
      { encoding: "utf8" },
    );
    assert.equal(result.status, 1);
    assert.match(result.stderr, /transport validation FAILED/);
    const output = readFileSync(dest, "utf8");
    assert.match(output, new RegExp(`^${PROVIDER_RAW_1}: `));
    assert.match(output, new RegExp(`^${PROVIDER_RAW_2}: `, "m"));
    assert.doesNotMatch(output, new RegExp(`^${PROVIDER_FINAL}: `, "m"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
