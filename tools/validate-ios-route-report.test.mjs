import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  canonicalJson,
  runCli,
  validateIosRouteReport,
} from "./validate-ios-route-report.mjs";

function passedRouteReport() {
  return {
    schemaVersion: 1,
    kind: "moui-sun-ios-simulator-proof",
    status: "passed",
    runtime: "iOS 26.2 (iPhone)",
    logicalWidth: 48,
    logicalHeight: 32,
    scale: 2,
    presentStatus: 0,
    coreTextStatus: 0,
    expectedChecksum: "2412021406753178770",
    presentedChecksum: "2412021406753178770",
    readbackChecksum: "2412021406753178770",
    readbackWidth: 96,
    readbackHeight: 64,
    readbackOrientation: "top-down",
  };
}

function skippedRouteReport(reason) {
  return {
    schemaVersion: 1,
    kind: "moui-sun-ios-simulator-proof",
    status: "skipped",
    reason,
    evidenceBoundary: "compile-and-simulator-route-not-physical-device-L3",
  };
}

function assertRejected(report, expected) {
  const validation = validateIosRouteReport(report);
  assert.ok(validation.errors.length > 0);
  assert.ok(
    validation.errors.some(error => error.includes(expected)),
    `expected ${JSON.stringify(expected)}, got ${JSON.stringify(validation.errors)}`,
  );
}

test("accepts a strict passed route report and canonical repeat order", () => {
  const report = passedRouteReport();
  assert.deepEqual(validateIosRouteReport(report).errors, []);
  assert.deepEqual(
    validateIosRouteReport(Object.fromEntries(Object.entries(report).reverse())).errors,
    [],
  );
  assert.equal(canonicalJson(report), canonicalJson(Object.fromEntries(Object.entries(report).reverse())));

  const dir = mkdtempSync(join(tmpdir(), "moui-ios-route-validator-"));
  try {
    const first = join(dir, "proof-run1.json");
    const second = join(dir, "proof-run2.json");
    writeFileSync(first, `${JSON.stringify(report, null, 2)}\n`);
    writeFileSync(
      second,
      `${JSON.stringify(Object.fromEntries(Object.entries(report).reverse()), null, 2)}\n`,
    );
    assert.equal(runCli([first, "--repeat", second]), 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("accepts an explicit honest prerequisite SKIP and rejects fabricated or failed proof", () => {
  const skipped = skippedRouteReport(
    "SKIP: iOS simulator proof requires macOS with Xcode and CoreSimulator",
  );
  assert.deepEqual(validateIosRouteReport(skipped).errors, []);

  const deliberate = skippedRouteReport("SKIP: route proof deliberately disabled");
  assertRejected(deliberate, "unavailable simulator/Xcode prerequisite");

  const failed = {
    schemaVersion: 1,
    kind: "moui-sun-ios-simulator-proof",
    status: "failed",
    reason: "FAILED: route fixture checksum mismatch",
    evidenceBoundary: "compile-and-simulator-route-not-physical-device-L3",
  };
  assertRejected(failed, "proof status must be passed");
});

test("rejects wrong route fixture, mismatched or zero checksums, and readback drift", () => {
  const wrongSize = passedRouteReport();
  wrongSize.logicalWidth = 64;
  assertRejected(wrongSize, "48x32 scale-2 route fixture");

  const mismatch = passedRouteReport();
  mismatch.presentedChecksum = "2412021406753178771";
  assertRejected(mismatch, "must match it");

  const fabricatedBaseline = passedRouteReport();
  fabricatedBaseline.expectedChecksum = "12154383016083819045";
  fabricatedBaseline.presentedChecksum = "12154383016083819045";
  fabricatedBaseline.readbackChecksum = "12154383016083819045";
  assertRejected(fabricatedBaseline, "fixed Sun CPU baseline");

  const zero = passedRouteReport();
  zero.expectedChecksum = "0";
  zero.presentedChecksum = "0";
  zero.readbackChecksum = "0";
  assertRejected(zero, "fixed Sun CPU baseline");

  const wrongReadback = passedRouteReport();
  wrongReadback.readbackWidth = 48;
  wrongReadback.readbackHeight = 32;
  assertRejected(wrongReadback, "96x64 physical pixels");

  const bottomUp = passedRouteReport();
  bottomUp.readbackOrientation = "bottom-up";
  assertRejected(bottomUp, "orientation must be top-down");

  const unknownRuntime = passedRouteReport();
  unknownRuntime.runtime = "simulator";
  assertRejected(unknownRuntime, "iOS <version> (<device model>)");
});

test("CLI rejects missing fields, malformed JSON, and non-identical repeats", () => {
  const dir = mkdtempSync(join(tmpdir(), "moui-ios-route-cli-"));
  try {
    const first = join(dir, "proof-run1.json");
    const second = join(dir, "proof-run2.json");
    const report = passedRouteReport();
    writeFileSync(first, JSON.stringify(report));
    writeFileSync(second, JSON.stringify({ ...report, readbackHeight: 32 }));
    assert.equal(runCli([first, "--repeat", second]), 1);
    writeFileSync(first, "{not json");
    assert.equal(runCli([first]), 1);
    assert.equal(runCli([]), 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
