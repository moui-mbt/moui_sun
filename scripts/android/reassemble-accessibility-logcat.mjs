#!/usr/bin/env node
// Reassemble bounded chunk transport lines from Android logcat back into the
// legacy single-line raw report records consumed by the accessibility writers.
// Chunk frames are validated fail-closed: missing/duplicate/out-of-range
// chunks, malformed base64, length mismatches, hash mismatches, invalid UTF-8,
// and non-object JSON drop the report instead of promoting truncated data.

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const ACCESSIBILITY_TRANSPORT_PREFIX = "MOUI_A11Y_XPORT_V1|";
export const ACCESSIBILITY_TRANSPORT_INVALID = "MOUI_A11Y_XPORT_INVALID|";
export const ACCESSIBILITY_TRANSPORT_MAX_REPORT_BYTES = 65536;
export const ACCESSIBILITY_TRANSPORT_MAX_CHUNKS = 128;
export const ACCESSIBILITY_TRANSPORT_CHUNK_CHARS = 1024;
export const ACCESSIBILITY_REPORT_TAGS = [
  "MOUI_ANDROID_A11Y_RAW_1",
  "MOUI_ANDROID_A11Y_RAW_2",
  "MOUI_ANDROID_A11Y_PROOF",
  "MOUI_ANDROID_A11Y_EVENTS_RAW_1",
  "MOUI_ANDROID_A11Y_EVENTS_RAW_2",
];

function sha256Hex(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function isJsonObject(text) {
  try {
    const parsed = JSON.parse(text);
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed);
  } catch {
    return false;
  }
}

function decodeUtf8(bytes) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

export function transportFramesForText(text, chunkChars = ACCESSIBILITY_TRANSPORT_CHUNK_CHARS) {
  const bytes = Buffer.from(text, "utf8");
  const encoded = bytes.toString("base64");
  const count = Math.ceil(encoded.length / chunkChars);
  if (
    bytes.length < 1 ||
    bytes.length > ACCESSIBILITY_TRANSPORT_MAX_REPORT_BYTES ||
    count < 1 ||
    count > ACCESSIBILITY_TRANSPORT_MAX_CHUNKS
  ) {
    return [`${ACCESSIBILITY_TRANSPORT_INVALID}report-bytes-out-of-bounds`];
  }
  const hash = sha256Hex(bytes);
  const frames = [];
  for (let index = 1; index <= count; index += 1) {
    const chunk = encoded.slice((index - 1) * chunkChars, index * chunkChars);
    frames.push(
      `${ACCESSIBILITY_TRANSPORT_PREFIX}${bytes.length}|${hash}|${index}|${count}|${chunk}`,
    );
  }
  return frames;
}

function parseChunkFrame(line) {
  const prefixIndex = line.indexOf(ACCESSIBILITY_TRANSPORT_PREFIX);
  if (prefixIndex < 0) {
    return null;
  }
  const frameText = line.slice(prefixIndex + ACCESSIBILITY_TRANSPORT_PREFIX.length);
  const fields = frameText.split("|");
  if (fields.length !== 5) {
    return { error: "chunk frame did not contain byteLength, sha256, index, count, and payload" };
  }
  const [lengthText, hash, indexText, countText, chunk] = fields;
  if (!/^[0-9]+$/.test(lengthText) || !/^[0-9]+$/.test(indexText) || !/^[0-9]+$/.test(countText)) {
    return { error: "chunk frame numeric metadata is malformed" };
  }
  if (!/^[0-9a-f]{64}$/.test(hash)) {
    return { error: "chunk frame sha256 is malformed" };
  }
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(chunk)) {
    return { error: "chunk frame payload is not valid base64" };
  }
  const byteLength = Number(lengthText);
  const index = Number(indexText);
  const count = Number(countText);
  if (
    !Number.isSafeInteger(byteLength) ||
    byteLength < 1 ||
    byteLength > ACCESSIBILITY_TRANSPORT_MAX_REPORT_BYTES
  ) {
    return { error: "chunk frame declared report byte length is out of bounds" };
  }
  if (
    !Number.isSafeInteger(index) ||
    !Number.isSafeInteger(count) ||
    count < 1 ||
    count > ACCESSIBILITY_TRANSPORT_MAX_CHUNKS ||
    index < 1 ||
    index > count
  ) {
    return { error: "chunk frame index/count is out of bounds" };
  }
  return { byteLength, hash, index, count, chunk };
}

function reassembleOneTag(tag, entries) {
  const chunks = [];
  const legacy = [];
  const invalid = [];
  for (const entry of entries) {
    if (entry.kind === "chunk") {
      chunks.push(entry.frame);
    } else if (entry.kind === "invalid-frame") {
      invalid.push(entry.reason);
    } else if (entry.kind === "legacy") {
      legacy.push(entry);
    } else if (entry.kind === "legacy-invalid") {
      invalid.push(entry.reason);
    }
  }
  if (invalid.length > 0) {
    const diagnostics = invalid.map((reason) => ({ tag, error: reason }));
    if (chunks.length > 0 || legacy.length > 0) {
      diagnostics.push({
        tag,
        error: "invalid transport frame is mixed with valid chunks or legacy lines",
      });
    }
    return { rawText: null, diagnostics };
  }
  if (chunks.length > 0 && legacy.length > 0) {
    return {
      rawText: null,
      diagnostics: [{ tag, error: "chunk frames and legacy raw lines are mixed for the same tag" }],
    };
  }
  if (chunks.length === 0 && legacy.length > 0) {
    if (legacy.length !== 1) {
      return {
        rawText: null,
        diagnostics: [{ tag, error: `expected exactly one legacy line, found ${legacy.length}` }],
      };
    }
    if (!isJsonObject(legacy[0].rawText)) {
      return {
        rawText: null,
        diagnostics: [{ tag, error: "legacy raw report did not parse as one JSON object" }],
      };
    }
    return { rawText: legacy[0].rawText, diagnostics: [] };
  }
  if (chunks.length === 0) {
    return { rawText: null, diagnostics: [] };
  }

  const diagnostics = [];
  const first = chunks[0];
  for (const frame of chunks) {
    if (
      frame.byteLength !== first.byteLength ||
      frame.hash !== first.hash ||
      frame.count !== first.count
    ) {
      diagnostics.push({ tag, error: "chunk frames disagree on byte length, sha256, or count" });
      return { rawText: null, diagnostics };
    }
  }
  const byIndex = new Map();
  for (const frame of chunks) {
    if (byIndex.has(frame.index)) {
      diagnostics.push({ tag, error: `duplicate chunk index ${frame.index}` });
      return { rawText: null, diagnostics };
    }
    byIndex.set(frame.index, frame.chunk);
  }
  if (byIndex.size !== first.count) {
    diagnostics.push({
      tag,
      error: `missing chunks: received ${byIndex.size} of ${first.count}`,
    });
    return { rawText: null, diagnostics };
  }
  let encoded = "";
  for (let index = 1; index <= first.count; index += 1) {
    if (!byIndex.has(index)) {
      diagnostics.push({ tag, error: `missing chunk index ${index}` });
      return { rawText: null, diagnostics };
    }
    encoded += byIndex.get(index);
  }
  if (encoded.length === 0 || encoded.length % 4 !== 0) {
    diagnostics.push({ tag, error: "joined chunk base64 length is malformed" });
    return { rawText: null, diagnostics };
  }
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) {
    diagnostics.push({ tag, error: "joined chunk payload is not valid base64" });
    return { rawText: null, diagnostics };
  }
  const bytes = Buffer.from(encoded, "base64");
  if (bytes.toString("base64") !== encoded) {
    diagnostics.push({ tag, error: "chunk base64 did not decode canonically" });
    return { rawText: null, diagnostics };
  }
  if (bytes.length !== first.byteLength) {
    diagnostics.push({
      tag,
      error: `decoded byte length ${bytes.length} does not match declared ${first.byteLength}`,
    });
    return { rawText: null, diagnostics };
  }
  if (sha256Hex(bytes) !== first.hash) {
    diagnostics.push({ tag, error: "decoded sha256 does not match transported sha256" });
    return { rawText: null, diagnostics };
  }
  const rawText = decodeUtf8(bytes);
  if (rawText === null) {
    diagnostics.push({ tag, error: "decoded report is not valid UTF-8" });
    return { rawText: null, diagnostics };
  }
  if (!isJsonObject(rawText)) {
    diagnostics.push({ tag, error: "decoded report is not one JSON object" });
    return { rawText: null, diagnostics };
  }
  return { rawText, diagnostics: [] };
}

export function reassembleAccessibilityReports(logText, tags = ACCESSIBILITY_REPORT_TAGS) {
  const lines = String(logText).split(/\r?\n/);
  const entriesByTag = new Map(tags.map((tag) => [tag, []]));
  for (const line of lines) {
    const tag = tags.find((candidate) => line.includes(candidate));
    if (!tag) {
      continue;
    }
    const entries = entriesByTag.get(tag);
    if (line.includes(ACCESSIBILITY_TRANSPORT_INVALID)) {
      entries.push({ kind: "invalid-frame", reason: "explicit invalid transport marker" });
      continue;
    }
    if (line.includes(ACCESSIBILITY_TRANSPORT_PREFIX)) {
      const frame = parseChunkFrame(line);
      if (frame && frame.error) {
        entries.push({ kind: "invalid-frame", reason: frame.error });
      } else if (frame) {
        entries.push({ kind: "chunk", frame });
      } else {
        entries.push({ kind: "invalid-frame", reason: "chunk frame prefix was missing" });
      }
      continue;
    }
    const tagIndex = line.indexOf(tag);
    const start = line.indexOf("{", tagIndex);
    const end = line.lastIndexOf("}");
    if (start < 0 || end < start) {
      entries.push({
        kind: "legacy-invalid",
        reason: "legacy log line did not contain one JSON object",
      });
      continue;
    }
    entries.push({ kind: "legacy", rawText: line.slice(start, end + 1) });
  }

  const reports = [];
  const diagnostics = [];
  for (const tag of tags) {
    const result = reassembleOneTag(tag, entriesByTag.get(tag));
    diagnostics.push(...result.diagnostics);
    if (result.rawText !== null) {
      reports.push({ tag, rawText: result.rawText });
    }
  }
  const outputText = reports.map(({ tag, rawText }) => `${tag}: ${rawText}\n`).join("");
  return { outputText, reports, diagnostics };
}

function main(argv) {
  let outPath = null;
  const sources = [];
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--out") {
      if (index + 1 >= argv.length) {
        throw new Error("--out requires a destination path");
      }
      outPath = argv[index + 1];
      index += 1;
    } else {
      sources.push(argv[index]);
    }
  }
  if (outPath === null || sources.length === 0) {
    throw new Error("usage: reassemble-accessibility-logcat.mjs --out <dest> <source>...");
  }
  const logText = sources.map((source) => readFileSync(source, "utf8")).join("");
  const result = reassembleAccessibilityReports(logText);
  writeFileSync(outPath, result.outputText, "utf8");
  for (const diagnostic of result.diagnostics) {
    process.stderr.write(
      `transport validation FAILED for ${diagnostic.tag}: ${diagnostic.error}\n`,
    );
  }
  return result.diagnostics.length === 0 ? 0 : 1;
}

const invokedUrl = process.argv[1] ? pathToFileURL(process.argv[1]).href : null;
if (invokedUrl !== null && import.meta.url === invokedUrl) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 2;
  }
}
