#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  EXPECTED_CHECKSUM,
  KVM_EVIDENCE_BOUNDARY,
  TCG_EVIDENCE_BOUNDARY,
} from "./write-device-proof.mjs";

const dir = dirname(fileURLToPath(import.meta.url));
const gatePath = join(dir, "check-device-proof.mjs");
const KVM_BOUNDARY = KVM_EVIDENCE_BOUNDARY;
const TCG_BOUNDARY = TCG_EVIDENCE_BOUNDARY;

function textMetrics() {
  return {
    text: "AB",
    family: "sans-serif",
    size: 14,
    width: 19.25,
    ascent: 13.0,
    descent: 3.0,
    height: 18.0,
    leading: 2.0,
    capHeight: 10.0,
    xHeight: 7.0,
    baseline: 13.0,
  };
}

function kvmPassedReport() {
  return {
    schemaVersion: 1,
    kind: "moui-sun-android-device-proof",
    status: "passed",
    emulatorApi: 35,
    emulatorImage: "system-images;android-35;google_apis;x86_64",
    emulatorAbi: "x86_64",
    avdName: "moui-sun-proof-api35",
    bootStatus: "completed",
    bootDurationSeconds: 42,
    sysBootCompleted: "1",
    emulatorVersion: "Android emulator version 35.1.0",
    adbVersion: "Android Debug Bridge version 1.0.41",
    accelerationMode: "kvm",
    accelerationFlag: "-accel auto",
    accelerationEnv: "none",
    accelerationReason:
      "/dev/kvm is readable/writable by runner; using KVM acceleration (-accel auto)",
    packageServiceStatus: "ready",
    packageServiceWaitSeconds: 5,
    packageServiceWaitBoundSeconds: 60,
    activityReportStatus: "passed",
    pixelWidth: 96,
    pixelHeight: 64,
    expectedChecksum: EXPECTED_CHECKSUM,
    baselineChecksum: EXPECTED_CHECKSUM,
    presentedChecksum: EXPECTED_CHECKSUM,
    pixelCopyReadbackChecksum: EXPECTED_CHECKSUM,
    readbackWidth: 96,
    readbackHeight: 64,
    surfacePresentationStatus: 0,
    textStatus: 0,
    textStatusMeaning:
      "android.text bridge resolved metrics and measured text on Android runtime",
    textMetrics: textMetrics(),
    evidenceBoundary: KVM_BOUNDARY,
    reason: null,
  };
}

function preBootSkipReport() {
  return {
    ...kvmPassedReport(),
    status: "skipped",
    bootStatus: "timeout",
    bootDurationSeconds: 900,
    sysBootCompleted: null,
    packageServiceStatus: null,
    packageServiceWaitSeconds: null,
    packageServiceWaitBoundSeconds: null,
    accelerationMode: "tcg-software",
    accelerationFlag: "-accel off",
    accelerationEnv: "ANDROID_I_WANT_MY_TCG=yes",
    accelerationReason:
      "/dev/kvm is absent; using software-emulation TCG CPU (-accel off with ANDROID_I_WANT_MY_TCG=yes)",
    activityReportStatus: null,
    baselineChecksum: null,
    presentedChecksum: null,
    pixelCopyReadbackChecksum: null,
    readbackWidth: null,
    readbackHeight: null,
    surfacePresentationStatus: null,
    textStatus: null,
    textStatusMeaning: null,
    textMetrics: null,
    evidenceBoundary: TCG_BOUNDARY,
    reason:
      "SKIP: the managed Android emulator did not reach sys.boot_completed=1 within 900s; accelerationMode=tcg-software; accelerationFlag=-accel off; accelerationEnv=ANDROID_I_WANT_MY_TCG=yes; deadline=900s; elapsed=900s",
  };
}

function packageReadinessSkipReason(
  bootDuration = 489,
  wait = 60,
  bound = 60,
) {
  return `SKIP: the Android emulator reached sys.boot_completed=1 but packageService unavailable within the ${bound}s readiness bound after ${wait}s; bootStatus=completed; sysBootCompleted=1; bootDurationSeconds=${bootDuration}; packageServiceStatus=unavailable; packageWaitSeconds=${wait}; packageWaitBoundSeconds=${bound}; accelerationMode=tcg-software; accelerationFlag=-accel off; accelerationEnv=ANDROID_I_WANT_MY_TCG=yes; deadline=${bound}s; elapsed=${wait}s`;
}

function packageReadinessSkipReport(overrides = {}) {
  return {
    ...preBootSkipReport(),
    bootStatus: "completed",
    bootDurationSeconds: 489,
    sysBootCompleted: "1",
    packageServiceStatus: "unavailable",
    packageServiceWaitSeconds: 60,
    packageServiceWaitBoundSeconds: 60,
    reason: packageReadinessSkipReason(),
    ...overrides,
  };
}

function installFailureReport() {
  return {
    ...packageReadinessSkipReport(),
    status: "failed",
    packageServiceStatus: "ready",
    packageServiceWaitSeconds: 3,
    packageServiceWaitBoundSeconds: 60,
    reason:
      "adb install failed for the booted emulator and proof APK; inspect runner log",
  };
}

function runGate(report) {
  const tempDir = mkdtempSync(join(tmpdir(), "moui-android-gate-"));
  const reportPath = join(tempDir, "device-proof.json");
  const contents =
    typeof report === "string"
      ? report
      : JSON.stringify(report, null, 2) + "\n";
  writeFileSync(reportPath, contents);
  try {
    return spawnSync(process.execPath, [gatePath, reportPath], {
      encoding: "utf8",
    });
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

test("gate accepts only honest passed, pre-boot SKIP, and package-readiness SKIP reports", () => {
  const passed = runGate(kvmPassedReport());
  assert.equal(passed.status, 0, passed.stderr);
  assert.match(passed.stdout, /Android emulator proof PASSED/);
  assert.match(passed.stdout, /packageServiceStatus=ready/);

  const preBootSkip = runGate(preBootSkipReport());
  assert.equal(preBootSkip.status, 0, preBootSkip.stderr);
  assert.match(preBootSkip.stdout, /Android device proof honest SKIP/);
  assert.match(preBootSkip.stdout, /bootStatus=timeout/);

  const packageSkip = runGate(packageReadinessSkipReport());
  assert.equal(packageSkip.status, 0, packageSkip.stderr);
  assert.match(packageSkip.stdout, /Android device proof honest SKIP/);
  assert.match(packageSkip.stdout, /bootStatus=completed/);
  assert.match(packageSkip.stdout, /packageServiceStatus=unavailable/);
  assert.match(packageSkip.stdout, /packageWaitSeconds=60/);
  assert.match(packageSkip.stdout, /image=system-images;android-35/);
});

test("gate fails checksum/text mismatches and real post-readiness failures", () => {
  const badChecksum = runGate({
    ...kvmPassedReport(),
    baselineChecksum: "1",
  });
  assert.equal(badChecksum.status, 1);
  assert.match(badChecksum.stderr, /baselineChecksum/);
  assert.match(badChecksum.stderr, /invalid/);

  const badText = runGate({ ...kvmPassedReport(), textStatus: 2 });
  assert.equal(badText.status, 1);
  assert.match(badText.stderr, /textStatus/);

  const installFailure = runGate(installFailureReport());
  assert.equal(installFailure.status, 1);
  assert.match(installFailure.stderr, /real mismatch\/error, not an honest SKIP/);

  const outerDeadlineFailure = runGate({
    ...packageReadinessSkipReport(),
    status: "failed",
    reason:
      "outer script deadline expired after boot while waiting for packageService readiness",
  });
  assert.equal(outerDeadlineFailure.status, 1);
  assert.match(outerDeadlineFailure.stderr, /real mismatch\/error, not an honest SKIP/);
});

test("gate rejects dishonest completed skips and package-readiness provenance errors", () => {
  const completedSkipWithoutExemption = runGate({
    ...preBootSkipReport(),
    bootStatus: "completed",
    bootDurationSeconds: 42,
    sysBootCompleted: "1",
    reason:
      "SKIP: booted run skipped without package readiness provenance; accelerationMode=tcg-software; accelerationFlag=-accel off; accelerationEnv=ANDROID_I_WANT_MY_TCG=yes; deadline=60s; elapsed=42s",
  });
  assert.equal(completedSkipWithoutExemption.status, 1);
  assert.match(completedSkipWithoutExemption.stderr, /bootStatus=completed/);

  const leakedChecksum = runGate({
    ...packageReadinessSkipReport(),
    pixelCopyReadbackChecksum: EXPECTED_CHECKSUM,
  });
  assert.equal(leakedChecksum.status, 1);
  assert.match(leakedChecksum.stderr, /pixelCopyReadbackChecksum must be null/);

  const missingPhrase = runGate({
    ...packageReadinessSkipReport(),
    reason: packageReadinessSkipReason().replace(
      "packageService unavailable",
      "package readiness probe failed",
    ),
  });
  assert.equal(missingPhrase.status, 1);
  assert.match(missingPhrase.stderr, /packageService unavailable/);

  const waitMismatch = runGate({
    ...packageReadinessSkipReport(),
    reason: packageReadinessSkipReason(489, 59, 60),
  });
  assert.equal(waitMismatch.status, 1);
  assert.match(waitMismatch.stderr, /packageWaitSeconds=59/);

  const unsafeBound = runGate({
    ...packageReadinessSkipReport(),
    packageServiceWaitBoundSeconds: 61,
    reason: packageReadinessSkipReason(489, 60, 61),
  });
  assert.equal(unsafeBound.status, 1);
  assert.match(unsafeBound.stderr, /at most 60/);
});

test("gate rejects unreadable or malformed JSON reports", () => {
  const malformed = runGate('{"status":"skipped"\n');
  assert.equal(malformed.status, 1);
  assert.match(malformed.stderr, /could not be read/);

  const missingPath = join(
    tmpdir(),
    `moui-android-missing-report-${process.pid}.json`,
  );
  const missing = spawnSync(process.execPath, [gatePath, missingPath], {
    encoding: "utf8",
  });
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /could not be read/);
});
