#!/usr/bin/env node

import assert from "node:assert/strict";
import test from "node:test";

import {
  EXPECTED_CLASS_COUNTS,
  SOURCES,
  renderTables,
  validateSourceText,
} from "./generate.mjs";

test("generator sources are pinned to Unicode 16.0.0 official hashes", () => {
  assert.equal(SOURCES.length, 6);
  assert.deepEqual(
    SOURCES.map((source) => source.url),
    [
      "https://www.unicode.org/Public/16.0.0/ucd/extracted/DerivedBidiClass.txt",
      "https://www.unicode.org/Public/16.0.0/ucd/BidiBrackets.txt",
      "https://www.unicode.org/Public/16.0.0/ucd/BidiMirroring.txt",
      "https://www.unicode.org/Public/16.0.0/ucd/UnicodeData.txt",
      "https://www.unicode.org/Public/16.0.0/ucd/BidiTest.txt",
      "https://www.unicode.org/Public/16.0.0/ucd/BidiCharacterTest.txt",
    ],
  );
  for (const source of SOURCES) {
    assert.match(source.sha256, /^[0-9a-f]{64}$/);
    assert.ok(source.url.includes("/Public/16.0.0/"));
    assert.ok(source.lines > 0);
  }
  assert.equal(EXPECTED_CLASS_COUNTS.BN, 4016);
});

test("generator rejects wrong version and hash without relying on comments", () => {
  const bidiTest = SOURCES[4];
  assert.throws(
    () => validateSourceText(bidiTest, Buffer.from("# Unicode-18.0.0\n")),
    /SHA-256|line count/,
  );
  const derived = SOURCES[0];
  const wrongHash = { ...derived, sha256: "0".repeat(64) };
  assert.throws(
    () => validateSourceText(wrongHash, Buffer.from("not official data")),
    /SHA-256/,
  );
});

test("generator table rendering is byte-deterministic", () => {
  const parsed = {
    classRanges: [[0x0, 0x10ffff, "L"]],
    bnRanges: [[0x0, 0x8]],
    brackets: [[0x28, 0x29, 0], [0x29, 0x28, 1]],
    mirrors: [[0x28, 0x29], [0x29, 0x28]],
  };
  const first = renderTables(parsed);
  const second = renderTables(structuredClone(parsed));
  assert.equal(first, second);
  assert.match(first, /\(0x0000, 0x10FFFF, L\)/);
  assert.match(first, /\(0x0028, 0x0029, 0\)/);
  assert.match(first, /\(0x0028, 0x0029/);
});
