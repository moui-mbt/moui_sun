#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  EXPECTED_CHECKSUM,
  KVM_EVIDENCE_BOUNDARY,
  PACKAGE_READINESS_TIMEOUT_CAP_SECONDS,
  SCRIPT_TIMEOUT_CAP_SECONDS,
  STABILITY_GATE_TIMEOUT_CAP_SECONDS,
  TCG_EVIDENCE_BOUNDARY,
  assembleDeviceProofReport,
  metadataFromEnv,
  parseTaggedActivityReport,
  validateActivityReport,
  validateDeviceProofReport,
} from "./write-device-proof.mjs";

const dir = dirname(fileURLToPath(import.meta.url));
const activitySource = readFileSync(
  join(dir, "harness", "DeviceProofActivity.java"),
  "utf8",
);
const manifestSource = readFileSync(
  join(dir, "harness", "AndroidManifest.xml"),
  "utf8",
);
const androidAccessibilityProofSource = readFileSync(
  join(dir, "..", "..", "tests", "android_proof", "android_a11y_proof.mbt"),
  "utf8",
);
const KVM_BOUNDARY = KVM_EVIDENCE_BOUNDARY;
const TCG_BOUNDARY = TCG_EVIDENCE_BOUNDARY;

function validActivityReport(overrides = {}) {
  return {
    schemaVersion: 1,
    kind: "moui-sun-android-device-proof",
    status: "passed",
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
    textMetrics: {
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
    },
    evidenceBoundary: KVM_BOUNDARY,
    reason: null,
    ...overrides,
  };
}

function validTcgActivityReport(overrides = {}) {
  return validActivityReport({
    evidenceBoundary: TCG_BOUNDARY,
    ...overrides,
  });
}

function validMetadata(overrides = {}) {
  const bootStatus = overrides.bootStatus ?? "completed";
  const packageDefaults =
    bootStatus === "completed"
      ? {
          packageServiceStatus: "ready",
          packageServiceWaitSeconds: 5,
          packageServiceWaitBoundSeconds: 60,
        }
      : {
          packageServiceStatus: null,
          packageServiceWaitSeconds: null,
          packageServiceWaitBoundSeconds: null,
        };
  return {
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
    ...packageDefaults,
    ...overrides,
  };
}

function validTcgMetadata(overrides = {}) {
  return validMetadata({
    accelerationMode: "tcg-software",
    accelerationFlag: "-accel off",
    accelerationEnv: "ANDROID_I_WANT_MY_TCG=yes",
    accelerationReason:
      "/dev/kvm exists but is not readable/writable by runner; using software-emulation TCG CPU (-accel off with ANDROID_I_WANT_MY_TCG=yes)",
    bootDurationSeconds: 603,
    ...overrides,
  });
}

function validSkipReason(overrides = {}) {
  return (
    "SKIP: managed emulator boot deadline expired; " +
    `accelerationMode=${overrides.mode ?? "tcg-software"}; ` +
    `accelerationFlag=${overrides.flag ?? "-accel off"}; ` +
    `accelerationEnv=${overrides.env ?? "ANDROID_I_WANT_MY_TCG=yes"}; ` +
    `deadline=${overrides.deadline ?? "900"}s; ` +
    `elapsed=${overrides.elapsed ?? "900"}s`
  );
}

function validPackageReadinessSkipReason(overrides = {}) {
  return (
    "SKIP: Android emulator reached sys.boot_completed=1; " +
    "packageService unavailable within the bounded readiness interval; " +
    `bootStatus=${overrides.bootStatusToken ?? "completed"}; ` +
    `sysBootCompleted=${overrides.sysBootToken ?? "1"}; ` +
    `bootDurationSeconds=${overrides.bootDuration ?? "489"}; ` +
    `packageServiceStatus=${overrides.packageStatusToken ?? "unavailable"}; ` +
    `packageWaitSeconds=${overrides.wait ?? "60"}; ` +
    `packageWaitBoundSeconds=${overrides.bound ?? "60"}; ` +
    `accelerationMode=${overrides.mode ?? "tcg-software"}; ` +
    `accelerationFlag=${overrides.flag ?? "-accel off"}; ` +
    `accelerationEnv=${overrides.env ?? "ANDROID_I_WANT_MY_TCG=yes"}; ` +
    `deadline=${overrides.deadline ?? overrides.bound ?? "60"}s; ` +
    `elapsed=${overrides.elapsed ?? overrides.wait ?? "60"}s`
  );
}

function validPackageReadinessSkipMetadata(overrides = {}) {
  return validTcgMetadata({
    accelerationFlag: "-accel off",
    bootStatus: "completed",
    bootDurationSeconds: 489,
    sysBootCompleted: "1",
    packageServiceStatus: "unavailable",
    packageServiceWaitSeconds: 60,
    packageServiceWaitBoundSeconds: 60,
    ...overrides,
  });
}

function validPostReadinessSkipReason(stage, overrides = {}) {
  const stabilityBound = overrides.stabilityBound ?? "10";
  const stabilityElapsed = overrides.stabilityElapsed ?? "2";
  const installBound = overrides.installBound ?? "170";
  const installElapsed = overrides.installElapsed ?? "4";
  const wait = overrides.wait ?? "6";
  const bound = overrides.bound ?? String(PACKAGE_READINESS_TIMEOUT_CAP_SECONDS);
  const bootDuration = overrides.bootDuration ?? "586";
  const flag = overrides.flag ?? "-accel off";
  const env = overrides.env ?? "ANDROID_I_WANT_MY_TCG=yes";
  const mode = overrides.mode ?? "tcg-software";
  const deadline =
    overrides.deadline ??
    (stage === "install" ? installBound : stabilityBound);
  const elapsed =
    overrides.elapsed ??
    (stage === "install" ? installElapsed : stabilityElapsed);
  const evidence =
    overrides.evidence ??
    "package service evidence: Failure calling service package: Broken pipe (32); cmd: Can't find service: package; pidof system_server empty while the emulator remained alive; logcat Watchdog kill evidence (Watchdog/WATCHDOG KILLING SYSTEM PROCESS or GOODBYE); logcat DeadSystemException";
  const stageText =
    stage === "install"
      ? "during the bounded proof APK install"
      : `before proof install during the ${stabilityBound}s bounded pre-install stability gate`;
  let reason =
    `SKIP: the ${overrides.modeLabel ?? "software-TCG"} Android emulator's system_server died after PackageManager readiness ${stageText}: packageService unavailable; PackageManager ready after ${wait}s under a ${bound}s bound; ${evidence}; bootStatus=completed; sysBootCompleted=1; bootDurationSeconds=${bootDuration}; packageServiceStatus=unavailable; packageWaitSeconds=${wait}; packageWaitBoundSeconds=${bound}; stabilityGateBoundSeconds=${stabilityBound}; stabilityGateElapsedSeconds=${stabilityElapsed}`;
  if (stage === "install") {
    reason += `; installBoundSeconds=${installBound}; installElapsedSeconds=${installElapsed}`;
  }
  reason += `; accelerationMode=${mode}; accelerationFlag=${flag}; accelerationEnv=${env}; deadline=${deadline}s; elapsed=${elapsed}s; inspect /runner.log`;
  return reason;
}

function validPostReadinessSkipMetadata(overrides = {}) {
  return validTcgMetadata({
    accelerationFlag: "-accel off",
    bootStatus: "completed",
    bootDurationSeconds: 586,
    sysBootCompleted: "1",
    packageServiceStatus: "unavailable",
    packageServiceWaitSeconds: 6,
    packageServiceWaitBoundSeconds: PACKAGE_READINESS_TIMEOUT_CAP_SECONDS,
    ...overrides,
  });
}

function assemblePostReadinessSkip(stage, reasonOverrides = {}, metadataOverrides = {}) {
  return assembleDeviceProofReport({
    mode: "skipped",
    reason: validPostReadinessSkipReason(stage, reasonOverrides),
    metadata: validPostReadinessSkipMetadata(metadataOverrides),
  });
}

function errorsForPostReadinessSkip(stage, reasonOverrides = {}, metadataOverrides = {}) {
  return validateDeviceProofReport(
    assemblePostReadinessSkip(stage, reasonOverrides, metadataOverrides),
  );
}

function postReadinessSkipWithReason(
  stage,
  transform,
  metadataOverrides = {},
) {
  return assembleDeviceProofReport({
    mode: "skipped",
    reason: transform(validPostReadinessSkipReason(stage)),
    metadata: validPostReadinessSkipMetadata(metadataOverrides),
  });
}

test("valid KVM Activity report passes strict validation", () => {
  assert.deepEqual(validateActivityReport(validActivityReport()), []);
});

test("valid TCG Activity report passes validation with the software-emulation boundary", () => {
  assert.deepEqual(
    validateActivityReport(validTcgActivityReport(), "tcg-software"),
    [],
  );
});

test("Activity checksum, presentation, text, metrics, and boundary mismatches fail", () => {
  assert.ok(
    validateActivityReport(
      validActivityReport({ pixelCopyReadbackChecksum: "1" }),
    ).some((error) => error.includes("pixelCopyReadbackChecksum")),
  );
  assert.ok(
    validateActivityReport(
      validActivityReport({ surfacePresentationStatus: 4 }),
    ).some((error) => error.includes("surfacePresentationStatus")),
  );
  assert.ok(
    validateActivityReport(validActivityReport({ textStatus: 2 })).some(
      (error) => error.includes("textStatus"),
    ),
  );
  assert.ok(
    validateActivityReport(
      validActivityReport({
        textMetrics: { ...validActivityReport().textMetrics, width: 0 },
      }),
    ).some((error) => error.includes("textMetrics.width")),
  );
  assert.ok(
    validateActivityReport(
      validActivityReport({ evidenceBoundary: "physical-device-L3" }),
    ).some((error) => error.includes("evidenceBoundary")),
  );
  assert.ok(
    validateActivityReport(validTcgActivityReport(), "kvm").some((error) =>
      error.includes("evidenceBoundary"),
    ),
  );
  assert.ok(
    validateActivityReport(validActivityReport(), "tcg-software").some((error) =>
      error.includes("evidenceBoundary"),
    ),
  );
});

test("tagged logcat parser requires exactly one clean JSON report", () => {
  const log = `12-19 23:00:00.001  1234  1234 I MOUI_ANDROID_PROOF: ${JSON.stringify(validActivityReport())}\n`;
  const parsed = parseTaggedActivityReport(log);
  assert.equal(parsed.taggedLineCount, 1);
  assert.deepEqual(parsed.parsed, validActivityReport());
  assert.equal(parsed.parseError, null);

  assert.deepEqual(parseTaggedActivityReport("no proof here\n"), {
    taggedLineCount: 0,
    parsed: null,
    parseError: null,
  });
  const duplicated = parseTaggedActivityReport(log + log);
  assert.equal(duplicated.taggedLineCount, 2);
  assert.equal(duplicated.parsed, null);
  assert.match(duplicated.parseError, /exactly one/);
  const malformed = parseTaggedActivityReport(
    'I MOUI_ANDROID_PROOF: {"status":"passed"\n',
  );
  assert.equal(malformed.parsed, null);
  assert.match(malformed.parseError, /JSON object|did not parse/);
});

test("DeviceProofActivity guards proof start and report emission process-wide and fail-closed", () => {
  assert.match(
    activitySource,
    /\bprivate static final AtomicBoolean\s+PROOF_STARTED\s*=\s*new AtomicBoolean\(false\);/,
    "proof start must use one process-wide static AtomicBoolean",
  );
  assert.match(
    activitySource,
    /\bprivate static final AtomicBoolean\s+REPORT_EMITTED\s*=\s*new AtomicBoolean\(false\);/,
    "report emission must use one process-wide static AtomicBoolean",
  );
  assert.doesNotMatch(
    activitySource,
    /\bprivate final AtomicBoolean\b/,
    "guards must not reset for each recreated Activity instance",
  );
  assert.equal(
    (activitySource.match(/Log\.i\(TAG,/g) ?? []).length,
    1,
    "the Activity must have exactly one tagged emission call site",
  );

  const surfaceChangedStart = activitySource.indexOf(
    "public void surfaceChanged(SurfaceHolder holder, int format, int width,",
  );
  const surfaceDestroyedStart = activitySource.indexOf(
    "public void surfaceDestroyed(SurfaceHolder holder)",
  );
  assert.ok(
    surfaceChangedStart >= 0 && surfaceChangedStart < surfaceDestroyedStart,
  );
  const surfaceChanged = activitySource.slice(
    surfaceChangedStart,
    surfaceDestroyedStart,
  );
  const surfaceStartGuard = surfaceChanged.indexOf(
    "PROOF_STARTED.compareAndSet(false, true)",
  );
  const workerStart = surfaceChanged.indexOf("worker.start();");
  assert.ok(
    surfaceStartGuard >= 0,
    "surfaceChanged must claim the process-wide start guard",
  );
  assert.ok(
    surfaceStartGuard < workerStart,
    "proof work must start only after the process-wide guard succeeds",
  );
  assert.match(
    surfaceChanged,
    /emitReport\("SurfaceHolder\.surfaceChanged supplied an invalid Surface",/,
    "an invalid first surface must emit an explicit failed report",
  );

  const emitReportStart = activitySource.indexOf(
    "private void emitReport(String failure, int surfacePresentationStatus,",
  );
  const metricsJsonStart = activitySource.indexOf(
    "private static String metricsJson(double[] metrics)",
  );
  assert.ok(emitReportStart >= 0 && emitReportStart < metricsJsonStart);
  const emitReport = activitySource.slice(emitReportStart, metricsJsonStart);
  const emissionGuard = emitReport.indexOf(
    "REPORT_EMITTED.compareAndSet(false, true)",
  );
  const taggedLogCall = emitReport.indexOf("Log.i(TAG, json.toString());");
  assert.ok(
    emissionGuard >= 0 && emissionGuard < taggedLogCall,
    "the sole tagged emission must be guarded by the process-wide CAS",
  );
  assert.match(
    emitReport,
    /String reason = failure == null \? null : normalizeReason\(failure\);/,
    "the report status must derive from the concrete failure result",
  );
  assert.match(
    emitReport,
    /String status = reason == null \? "passed" : "failed";/,
    "failures must emit failed reports, never fabricated passes",
  );
});

test("DeviceProofActivity manifest declares the bounded configChanges relaunch guard", () => {
  const expectedConfigChanges = [
    "keyboard",
    "keyboardHidden",
    "navigation",
    "orientation",
    "screenLayout",
    "screenSize",
    "smallestScreenSize",
    "uiMode",
    "density",
    "fontScale",
    "locale",
    "layoutDirection",
    "mcc",
    "mnc",
    "touchscreen",
    "colorMode",
    "fontWeightAdjustment",
    "grammaticalGender",
  ];
  const match = manifestSource.match(
    /<activity\b[\s\S]*?android:name="\.DeviceProofActivity"[\s\S]*?android:configChanges="([^"]+)"/,
  );
  assert.ok(match, "DeviceProofActivity must declare android:configChanges");
  assert.deepEqual(match[1].split("|"), expectedConfigChanges);
});

test("DeviceProofActivity fails closed on destroyed, recreated, or detached proof surfaces and views", () => {
  assert.match(activitySource, /\bprivate Surface activeSurface;/);
  assert.match(
    activitySource,
    /\bprivate volatile boolean surfaceDestroyedDuringProof;/,
  );
  assert.match(
    activitySource,
    /private boolean isLiveProofSurface\(Surface surface\)/,
  );
  for (const marker of [
    "activeSurface = null;",
    "surfaceCreated = false;",
    "surfaceDestroyedDuringProof = false;",
    "surfaceDestroyedDuringProof = true;",
    "activeSurface = surface;",
    "!isDestroyed()",
    "!surfaceDestroyedDuringProof",
    "activeSurface == surface",
    "surfaceView.isAttachedToWindow()",
    "proof Activity Surface was destroyed, recreated, or detached before presentation",
    "proof Activity Surface was destroyed, recreated, or detached during presentation",
    "proof Activity Surface was destroyed, recreated, or detached during PixelCopy readback",
    "host View is detached (Activity relaunch or Surface/view recreation)",
    "proof Activity SurfaceView is detached or Activity destroyed before PixelCopy readback",
    "if (failure == null && surfacePresentationStatus != 0)",
    "String staleContext = staleAfterReadback",
    "boolean staleAfterReadback = !isLiveProofSurface(surface)",
  ]) {
    assert.ok(activitySource.includes(marker), `missing relaunch guard: ${marker}`);
  }
});

test("Android provider status 1 failures report the specific stage and raw provider report", () => {
  for (const marker of [
    "pub fn android_a11y_failure_reason",
    "fn android_a11y_first_failure",
    "android_a11y_first_failure(",
    "\"publish\"",
    "\"attach_view\"",
    "\"request_focus(field)\"",
    "\"request_focus(disabled)\"",
    "\"announce_live_region(status)\"",
    "\"stats.live_node_count\"",
    "\"action_queue\"",
    "\"portable_tree\"",
    "error.message()",
    "android_a11y_set_report(\"failed\", reason)",
  ]) {
    assert.ok(
      androidAccessibilityProofSource.includes(marker),
      `missing provider stage diagnostic: ${marker}`,
    );
  }
  assert.doesNotMatch(
    androidAccessibilityProofSource,
    /FAILED: Android accessibility seam setup or engine checks failed/,
    "provider setup failures must not collapse to a generic status-1 reason",
  );
  assert.doesNotMatch(
    androidAccessibilityProofSource,
    /FAILED: Android provider action queue, cleanup, or portable-tree invariants failed/,
    "provider post-observation failures must name the failing invariant stage",
  );
  assert.match(activitySource, /private static String accessibilityOutcomeDetail/);
  assert.match(activitySource, /rawReport /);
  assert.match(activitySource, /outcome\.json/);
});

test("assembled KVM passed report keeps checksums, acceleration, and the KVM boundary", () => {
  const report = assembleDeviceProofReport({
    mode: "activity",
    activity: validActivityReport(),
    metadata: validMetadata(),
  });
  assert.equal(report.status, "passed");
  assert.equal(report.reason, null);
  assert.equal(report.baselineChecksum, EXPECTED_CHECKSUM);
  assert.equal(report.presentedChecksum, EXPECTED_CHECKSUM);
  assert.equal(report.pixelCopyReadbackChecksum, EXPECTED_CHECKSUM);
  assert.equal(report.textStatus, 0);
  assert.equal(report.textMetrics.width, 19.25);
  assert.equal(report.accelerationMode, "kvm");
  assert.equal(report.accelerationFlag, "-accel auto");
  assert.equal(report.packageServiceStatus, "ready");
  assert.equal(report.packageServiceWaitSeconds, 5);
  assert.equal(report.packageServiceWaitBoundSeconds, 60);
  assert.equal(report.evidenceBoundary, KVM_BOUNDARY);
  assert.deepEqual(validateDeviceProofReport(report), []);
});

test("assembled TCG passed report uses the software-emulation boundary and accepts -accel off or -no-accel", () => {
  for (const flag of ["-accel off", "-no-accel"]) {
    const report = assembleDeviceProofReport({
      mode: "activity",
      activity: validTcgActivityReport(),
      metadata: validTcgMetadata({ accelerationFlag: flag }),
    });
    assert.equal(report.status, "passed");
    assert.equal(report.accelerationMode, "tcg-software");
    assert.equal(report.accelerationFlag, flag);
    assert.equal(report.evidenceBoundary, TCG_BOUNDARY);
    assert.deepEqual(validateDeviceProofReport(report), []);
  }
});

test("TCG metadata with a KVM Activity boundary is rejected fail-closed", () => {
  const report = assembleDeviceProofReport({
    mode: "activity",
    activity: validActivityReport(),
    metadata: validTcgMetadata(),
  });
  assert.equal(report.status, "failed");
  assert.match(report.reason, /evidenceBoundary/);
  assert.match(report.reason, /tcg-software/);
});

test("failed Activity report is a failure with the concrete check mismatch", () => {
  const report = assembleDeviceProofReport({
    mode: "activity",
    activity: validActivityReport({
      status: "failed",
      reason: "PixelCopy readback checksum 1 differs from native Sun baseline",
      pixelCopyReadbackChecksum: "1",
    }),
    metadata: validMetadata(),
  });
  assert.equal(report.status, "failed");
  assert.match(report.reason, /PixelCopy readback checksum/);
  assert.match(report.reason, /pixelCopyReadbackChecksum/);
});

test("explicit TCG skip keeps proof fields null and records mode, flag, deadline, and elapsed", () => {
  const report = assembleDeviceProofReport({
    mode: "skipped",
    reason: validSkipReason(),
    metadata: validTcgMetadata({
      accelerationFlag: "-accel off",
      bootStatus: "timeout",
      bootDurationSeconds: 900,
      sysBootCompleted: null,
    }),
  });
  assert.equal(report.status, "skipped");
  assert.equal(
    report.reason,
    "SKIP: managed emulator boot deadline expired; accelerationMode=tcg-software; accelerationFlag=-accel off; accelerationEnv=ANDROID_I_WANT_MY_TCG=yes; deadline=900s; elapsed=900s",
  );
  assert.equal(report.accelerationMode, "tcg-software");
  assert.equal(report.accelerationFlag, "-accel off");
  assert.equal(report.accelerationEnv, "ANDROID_I_WANT_MY_TCG=yes");
  assert.equal(report.evidenceBoundary, TCG_BOUNDARY);
  assert.equal(report.baselineChecksum, null);
  assert.equal(report.presentedChecksum, null);
  assert.equal(report.pixelCopyReadbackChecksum, null);
  assert.equal(report.surfacePresentationStatus, null);
  assert.equal(report.textStatus, null);
  assert.equal(report.textMetrics, null);
  assert.equal(report.packageServiceStatus, null);
  assert.equal(report.packageServiceWaitSeconds, null);
  assert.equal(report.packageServiceWaitBoundSeconds, null);
  assert.equal(report.bootDurationSeconds, 900);
  assert.deepEqual(validateDeviceProofReport(report), []);
});

test("package-readiness timeout assembles an honest booted skip with concrete provenance and null proof fields", () => {
  const report = assembleDeviceProofReport({
    mode: "skipped",
    reason: validPackageReadinessSkipReason(),
    metadata: validPackageReadinessSkipMetadata(),
  });
  assert.equal(report.status, "skipped");
  assert.equal(report.reason, validPackageReadinessSkipReason());
  assert.equal(report.bootStatus, "completed");
  assert.equal(report.bootDurationSeconds, 489);
  assert.equal(report.sysBootCompleted, "1");
  assert.equal(report.packageServiceStatus, "unavailable");
  assert.equal(report.packageServiceWaitSeconds, 60);
  assert.equal(report.packageServiceWaitBoundSeconds, 60);
  assert.equal(report.emulatorApi, 35);
  assert.equal(
    report.emulatorImage,
    "system-images;android-35;google_apis;x86_64",
  );
  assert.equal(report.emulatorAbi, "x86_64");
  assert.equal(report.avdName, "moui-sun-proof-api35");
  assert.equal(report.accelerationMode, "tcg-software");
  assert.equal(report.accelerationFlag, "-accel off");
  assert.equal(report.accelerationEnv, "ANDROID_I_WANT_MY_TCG=yes");
  assert.equal(report.evidenceBoundary, TCG_BOUNDARY);
  assert.equal(report.baselineChecksum, null);
  assert.equal(report.presentedChecksum, null);
  assert.equal(report.pixelCopyReadbackChecksum, null);
  assert.equal(report.readbackWidth, null);
  assert.equal(report.readbackHeight, null);
  assert.equal(report.surfacePresentationStatus, null);
  assert.equal(report.textStatus, null);
  assert.equal(report.textStatusMeaning, null);
  assert.equal(report.textMetrics, null);
  assert.equal(report.activityReportStatus, null);
  assert.deepEqual(validateDeviceProofReport(report), []);
});

test("package-readiness skips reject non-null proof fields, unsafe bounds, and provenance mismatches", () => {
  const base = assembleDeviceProofReport({
    mode: "skipped",
    reason: validPackageReadinessSkipReason(),
    metadata: validPackageReadinessSkipMetadata(),
  });
  assert.deepEqual(validateDeviceProofReport(base), []);

  for (const [field, value] of [
    ["baselineChecksum", EXPECTED_CHECKSUM],
    ["presentedChecksum", EXPECTED_CHECKSUM],
    ["pixelCopyReadbackChecksum", EXPECTED_CHECKSUM],
    ["readbackWidth", 96],
    ["readbackHeight", 64],
    ["surfacePresentationStatus", 0],
    ["textStatus", 0],
    ["textStatusMeaning", "measured"],
    ["textMetrics", validActivityReport().textMetrics],
    ["activityReportStatus", "passed"],
  ]) {
    const report = { ...base, [field]: value };
    assert.ok(
      validateDeviceProofReport(report).some((error) =>
        error.includes(`${field} must be null`),
      ),
      `${field} should be rejected when non-null`,
    );
  }

  const readyStatus = { ...base, packageServiceStatus: "ready" };
  assert.ok(
    validateDeviceProofReport(readyStatus).some((error) =>
      error.includes("packageServiceStatus"),
    ),
  );
  const missingPhrase = {
    ...base,
    reason: base.reason.replace(
      "packageService unavailable",
      "package readiness probe did not succeed",
    ),
  };
  assert.ok(
    validateDeviceProofReport(missingPhrase).some((error) =>
      error.includes("packageService unavailable"),
    ),
  );
  const waitMismatch = assembleDeviceProofReport({
    mode: "skipped",
    reason: validPackageReadinessSkipReason({ wait: "59" }),
    metadata: validPackageReadinessSkipMetadata(),
  });
  assert.ok(
    validateDeviceProofReport(waitMismatch).some((error) =>
      error.includes("packageWaitSeconds=59"),
    ),
  );
  const boundMismatch = assembleDeviceProofReport({
    mode: "skipped",
    reason: validPackageReadinessSkipReason({ bound: "59" }),
    metadata: validPackageReadinessSkipMetadata(),
  });
  assert.ok(
    validateDeviceProofReport(boundMismatch).some((error) =>
      error.includes("packageWaitBoundSeconds=59"),
    ),
  );
  const overCapBound = assembleDeviceProofReport({
    mode: "skipped",
    reason: validPackageReadinessSkipReason({ bound: "61" }),
    metadata: validPackageReadinessSkipMetadata({
      packageServiceWaitBoundSeconds: 61,
    }),
  });
  assert.ok(
    validateDeviceProofReport(overCapBound).some((error) =>
      error.includes("at most 60"),
    ),
  );
  const missingSysBoot = assembleDeviceProofReport({
    mode: "skipped",
    reason: validPackageReadinessSkipReason(),
    metadata: validPackageReadinessSkipMetadata({ sysBootCompleted: null }),
  });
  assert.ok(
    validateDeviceProofReport(missingSysBoot).some((error) =>
      error.includes(`sysBootCompleted`),
    ),
  );
  const missingBootDuration = assembleDeviceProofReport({
    mode: "skipped",
    reason: validPackageReadinessSkipReason(),
    metadata: validPackageReadinessSkipMetadata({
      bootDurationSeconds: null,
    }),
  });
  assert.ok(
    validateDeviceProofReport(missingBootDuration).some((error) =>
      error.includes("bootDurationSeconds"),
    ),
  );
  const wrongBootToken = assembleDeviceProofReport({
    mode: "skipped",
    reason: validPackageReadinessSkipReason({ bootStatusToken: "timeout" }),
    metadata: validPackageReadinessSkipMetadata(),
  });
  assert.ok(
    validateDeviceProofReport(wrongBootToken).some((error) =>
      error.includes("bootStatus=completed"),
    ),
  );
  const physicalBoundary = {
    ...base,
    evidenceBoundary: "physical-device-L3",
  };
  assert.ok(
    validateDeviceProofReport(physicalBoundary).some((error) =>
      error.includes("evidenceBoundary"),
    ),
  );
});

test("honest post-readiness TCG system_server instability skips pass validation for stability and install stages", () => {
  for (const stage of ["stability", "install"]) {
    const report = assemblePostReadinessSkip(stage);
    assert.equal(report.status, "skipped");
    assert.equal(report.reason, validPostReadinessSkipReason(stage));
    assert.equal(report.bootStatus, "completed");
    assert.equal(report.sysBootCompleted, "1");
    assert.equal(report.bootDurationSeconds, 586);
    assert.equal(report.packageServiceStatus, "unavailable");
    assert.equal(report.packageServiceWaitSeconds, 6);
    assert.equal(
      report.packageServiceWaitBoundSeconds,
      PACKAGE_READINESS_TIMEOUT_CAP_SECONDS,
    );
    assert.equal(report.accelerationMode, "tcg-software");
    assert.equal(report.accelerationFlag, "-accel off");
    assert.equal(report.accelerationEnv, "ANDROID_I_WANT_MY_TCG=yes");
    assert.equal(report.evidenceBoundary, TCG_BOUNDARY);
    assert.equal(report.baselineChecksum, null);
    assert.equal(report.presentedChecksum, null);
    assert.equal(report.pixelCopyReadbackChecksum, null);
    assert.equal(report.textStatus, null);
    assert.equal(report.textMetrics, null);
    assert.equal(report.activityReportStatus, null);
    assert.deepEqual(validateDeviceProofReport(report), []);
  }

  const noAccel = assemblePostReadinessSkip(
    "stability",
    { flag: "-no-accel" },
    { accelerationFlag: "-no-accel" },
  );
  assert.deepEqual(validateDeviceProofReport(noAccel), []);

  const pidofOnly = assemblePostReadinessSkip("stability", {
    evidence:
      "pidof system_server empty while the emulator remained alive; logcat DeadSystemException",
  });
  assert.deepEqual(validateDeviceProofReport(pidofOnly), []);

  const installBrokenPipe = assemblePostReadinessSkip("install", {
    evidence:
      "package service evidence: Failure calling service package: Broken pipe (32); logcat DeadSystemException",
  });
  assert.deepEqual(validateDeviceProofReport(installBrokenPipe), []);
});

test("post-readiness instability skips reject missing or mismatched bounded provenance", () => {
  const base = assemblePostReadinessSkip("stability");
  assert.deepEqual(validateDeviceProofReport(base), []);

  const cases = [
    [
      "missing packageService unavailable",
      postReadinessSkipWithReason("stability", (reason) =>
        reason.replace("packageService unavailable", "package service missing"),
      ),
      /packageService unavailable/,
    ],
    [
      "missing bootStatus=completed token",
      postReadinessSkipWithReason("stability", (reason) =>
        reason.replace("bootStatus=completed", "bootStatus=timeout"),
      ),
      /bootStatus=completed/,
    ],
    [
      "missing sysBootCompleted=1",
      postReadinessSkipWithReason("stability", (reason) =>
        reason.replace("sysBootCompleted=1", "sysBootCompleted=0"),
      ),
      /sysBootCompleted=1/,
    ],
    [
      "missing bootDurationSeconds token",
      postReadinessSkipWithReason("stability", (reason) =>
        reason.replace("bootDurationSeconds=586", "bootDurationSeconds="),
      ),
      /bootDurationSeconds/,
    ],
    [
      "report boot duration disagrees with reason",
      assemblePostReadinessSkip("stability", {}, { bootDurationSeconds: 587 }),
      /bootDurationSeconds=586/,
    ],
    [
      "missing packageWaitSeconds token",
      postReadinessSkipWithReason("stability", (reason) =>
        reason.replace("packageWaitSeconds=6", "packageWaitSeconds="),
      ),
      /packageWaitSeconds/,
    ],
    [
      "missing packageWaitBoundSeconds token",
      postReadinessSkipWithReason("stability", (reason) =>
        reason.replace(
          "packageWaitBoundSeconds=60",
          "packageWaitBoundSeconds=",
        ),
      ),
      /packageWaitBoundSeconds/,
    ],
    [
      "package service status ready on completed boot skip",
      assemblePostReadinessSkip(
        "stability",
        {},
        { packageServiceStatus: "ready" },
      ),
      /packageServiceStatus/,
    ],
    [
      "reason says packageServiceStatus=ready",
      postReadinessSkipWithReason("stability", (reason) =>
        reason.replace(
          "packageServiceStatus=unavailable",
          "packageServiceStatus=ready",
        ),
      ),
      /packageServiceStatus=unavailable/,
    ],
    [
      "wait disagrees with packageServiceWaitSeconds",
      postReadinessSkipWithReason("stability", (reason) =>
        reason.replace("packageWaitSeconds=6", "packageWaitSeconds=7"),
      ),
      /packageWaitSeconds=7/,
    ],
    [
      "bound disagrees with packageServiceWaitBoundSeconds",
      postReadinessSkipWithReason("stability", (reason) =>
        reason.replace("packageWaitBoundSeconds=60", "packageWaitBoundSeconds=59"),
      ),
      /packageWaitBoundSeconds=59/,
    ],
    [
      "wait exceeds bound plus probe grace",
      postReadinessSkipWithReason(
        "stability",
        (reason) =>
          reason
            .replace("packageWaitSeconds=6", "packageWaitSeconds=67")
            .replace("packageWaitBoundSeconds=60", "packageWaitBoundSeconds=60"),
        {
          packageServiceWaitSeconds: 67,
        },
      ),
      /exceeds packageServiceWaitBoundSeconds 60 plus 6s probe grace/,
    ],
    [
      "stability bound exceeds cap",
      assemblePostReadinessSkip("stability", {
        stabilityBound: String(STABILITY_GATE_TIMEOUT_CAP_SECONDS + 1),
        stabilityElapsed: "2",
      }),
      /stabilityGateBoundSeconds is 16, expected 1\.\.15/,
    ],
    [
      "stability elapsed exceeds bound plus grace",
      assemblePostReadinessSkip("stability", {
        stabilityBound: "10",
        stabilityElapsed: "16",
      }),
      /stabilityGateElapsedSeconds is 16, expected 0\.\.15/,
    ],
    [
      "stability deadline token mismatch",
      postReadinessSkipWithReason("stability", (reason) =>
        reason.replace("deadline=10s", "deadline=11s"),
      ),
      /deadline=11s, but stabilityGateBoundSeconds=10/,
    ],
    [
      "stability elapsed token mismatch",
      postReadinessSkipWithReason("stability", (reason) =>
        reason.replace("elapsed=2s", "elapsed=3s"),
      ),
      /elapsed=3s, but stabilityGateElapsedSeconds=2/,
    ],
    [
      "install stage missing install bound tokens",
      postReadinessSkipWithReason("install", (reason) =>
        reason.replace(
          "; installBoundSeconds=170; installElapsedSeconds=4",
          "",
        ),
      ),
      /installBoundSeconds/,
    ],
    [
      "install bound exceeds outer script cap",
      assemblePostReadinessSkip("install", {
        installBound: String(SCRIPT_TIMEOUT_CAP_SECONDS + 1),
        installElapsed: "4",
        deadline: String(SCRIPT_TIMEOUT_CAP_SECONDS + 1),
        elapsed: "4",
      }),
      /installBoundSeconds is 1741, expected 1\.\.1740/,
    ],
    [
      "install elapsed exceeds bound plus grace",
      assemblePostReadinessSkip("install", {
        installBound: "10",
        installElapsed: "16",
        deadline: "10",
        elapsed: "16",
      }),
      /installElapsedSeconds is 16, expected 0\.\.15/,
    ],
    [
      "install deadline token mismatch",
      postReadinessSkipWithReason("install", (reason) =>
        reason.replace("deadline=170s", "deadline=171s"),
      ),
      /deadline=171s, but installBoundSeconds=170/,
    ],
    [
      "install elapsed token mismatch",
      postReadinessSkipWithReason("install", (reason) =>
        reason.replace("elapsed=4s", "elapsed=5s"),
      ),
      /elapsed=5s, but installElapsedSeconds=4/,
    ],
  ];

  for (const [label, report, expected] of cases) {
    const errors = validateDeviceProofReport(report);
    assert.ok(
      errors.some((error) => expected.test(error)),
      `${label}: expected ${expected}, got ${JSON.stringify(errors)}`,
    );
  }
});

test("dishonest post-readiness instability skips reject missing evidence, KVM, and hidden real failures", () => {
  const packageAndLogcat =
    "package service evidence: Failure calling service package: Broken pipe (32); logcat Watchdog kill evidence (Watchdog/WATCHDOG KILLING SYSTEM PROCESS or GOODBYE)";
  const packageOnly =
    "package service evidence: Failure calling service package: Broken pipe (32); logcat DeadSystemException";
  const pidofOnly =
    "pidof system_server empty while the emulator remained alive; logcat Watchdog kill evidence (Watchdog/WATCHDOG KILLING SYSTEM PROCESS or GOODBYE)";

  const cases = [
    [
      "missing system_server evidence",
      assemblePostReadinessSkip("stability", {}, {}),
      /must include system_server evidence/,
      (report) => {
        report.reason = report.reason.replaceAll("system_server", "core process");
      },
    ],
    [
      "missing concrete package or pidof death evidence",
      assemblePostReadinessSkip("stability", {
        evidence:
          "logcat Watchdog kill evidence (Watchdog/WATCHDOG KILLING SYSTEM PROCESS or GOODBYE); logcat DeadSystemException",
      }),
      /concrete package-service death evidence/,
    ],
    [
      "pidof empty without emulator-alive evidence",
      assemblePostReadinessSkip("stability", {
        evidence:
          "pidof system_server empty; logcat Watchdog kill evidence (Watchdog/WATCHDOG KILLING SYSTEM PROCESS or GOODBYE)",
      }),
      /concrete package-service death evidence/,
    ],
    [
      "missing logcat Watchdog or DeadSystemException evidence",
      assemblePostReadinessSkip("stability", {
        evidence:
          "package service evidence: Failure calling service package: Broken pipe (32); pidof system_server empty while the emulator remained alive",
      }),
      /logcat Watchdog kill or DeadSystemException evidence/,
    ],
    [
      "install stage pidof evidence without package-service death",
      assemblePostReadinessSkip("install", {
        evidence: pidofOnly,
      }),
      /install-stage software-TCG instability skip must include concrete package-service death evidence/,
    ],
    [
      "KVM run claiming instability skip",
      assemblePostReadinessSkip(
        "stability",
        {
          mode: "kvm",
          modeLabel: "KVM",
          flag: "-accel auto",
          env: "none",
        },
        validMetadata({
          bootStatus: "completed",
          bootDurationSeconds: 586,
          sysBootCompleted: "1",
          packageServiceStatus: "unavailable",
          packageServiceWaitSeconds: 6,
          packageServiceWaitBoundSeconds:
            PACKAGE_READINESS_TIMEOUT_CAP_SECONDS,
        }),
      ),
      /requires accelerationMode=tcg-software, got kvm/,
    ],
    [
      "TCG skip missing TCG environment token",
      assemblePostReadinessSkip(
        "stability",
        { env: "none" },
        { accelerationEnv: "none" },
      ),
      /ANDROID_I_WANT_MY_TCG=yes/,
    ],
    [
      "non-null proof field on instability skip",
      assemblePostReadinessSkip("stability", {}, {
        packageServiceStatus: "unavailable",
      }),
      /baselineChecksum must be null|textMetrics must be null/,
    ],
  ];
  cases[7][1].baselineChecksum = EXPECTED_CHECKSUM;
  cases[7][1].pixelCopyReadbackChecksum = EXPECTED_CHECKSUM;
  cases[7][1].textStatus = 0;
  cases[7][1].activityReportStatus = "passed";
  cases[7][1].textMetrics = validActivityReport().textMetrics;

  for (let index = 0; index < cases.length; index += 1) {
    const [label, report, expected, mutate] = cases[index];
    if (mutate) {
      mutate(report);
    }
    const errors = validateDeviceProofReport(report);
    assert.ok(
      errors.some((error) => expected.test(error)),
      `${label}: expected ${expected}, got ${JSON.stringify(errors)}`,
    );
  }

  const hiddenFailures = [
    "INSTALL_FAILED_INSUFFICIENT_STORAGE",
    "INSTALL_PARSE_FAILED_NO_CERTIFICATES",
    "Failure [DELETE_FAILED_INTERNAL_ERROR]",
    "the proof Activity failed to start",
    "am start failed with an error",
    "checksum mismatch",
    "presentation mismatch",
    "PixelCopy readback mismatch",
    "android.text check failed",
    "MOUI_ANDROID_PROOF report missing",
  ];
  for (const hiddenFailure of hiddenFailures) {
    const report = assemblePostReadinessSkip("stability", {}, {});
    report.reason = report.reason + `; ${hiddenFailure}`;
    const errors = validateDeviceProofReport(report);
    assert.ok(
      errors.some((error) =>
        error.includes("completed boot skipped report must not hide an unrelated failure"),
      ),
      `${hiddenFailure} must be rejected: ${JSON.stringify(errors)}`,
    );
  }
});

test("skipped report reason must include acceleration mode and exact deadline/elapsed", () => {
  const metadata = validTcgMetadata({
    accelerationFlag: "none",
    bootStatus: "not-booted",
    bootDurationSeconds: null,
    sysBootCompleted: null,
  });
  const missingMode = assembleDeviceProofReport({
    mode: "skipped",
    reason: "SKIP: SDK unavailable; deadline=900s; elapsed=0s",
    metadata,
  });
  assert.ok(
    validateDeviceProofReport(missingMode).some((error) =>
      error.includes("accelerationMode="),
    ),
  );
  const mismatchedMode = assembleDeviceProofReport({
    mode: "skipped",
    reason:
      "SKIP: SDK unavailable; accelerationMode=kvm; accelerationFlag=none; accelerationEnv=ANDROID_I_WANT_MY_TCG=yes; deadline=900s; elapsed=0s",
    metadata,
  });
  assert.ok(
    validateDeviceProofReport(mismatchedMode).some((error) =>
      error.includes("accelerationMode=kvm"),
    ),
  );
  const missingElapsed = assembleDeviceProofReport({
    mode: "skipped",
    reason:
      "SKIP: SDK unavailable; accelerationMode=tcg-software; accelerationFlag=none; accelerationEnv=ANDROID_I_WANT_MY_TCG=yes; deadline=900s",
    metadata,
  });
  assert.ok(
    validateDeviceProofReport(missingElapsed).some((error) =>
      error.includes("elapsed="),
    ),
  );
  const missingEnvToken = assembleDeviceProofReport({
    mode: "skipped",
    reason:
      "SKIP: SDK unavailable; accelerationMode=tcg-software; accelerationFlag=-accel off; deadline=900s; elapsed=0s",
    metadata: validTcgMetadata({
      accelerationFlag: "-accel off",
      bootStatus: "timeout",
      bootDurationSeconds: 900,
      sysBootCompleted: null,
    }),
  });
  assert.ok(
    validateDeviceProofReport(missingEnvToken).some((error) =>
      error.includes("accelerationEnv="),
    ),
  );
  const timeoutWithoutDuration = assembleDeviceProofReport({
    mode: "skipped",
    reason: validSkipReason(),
    metadata: {
      ...metadata,
      accelerationFlag: "-accel off",
      bootStatus: "timeout",
      bootDurationSeconds: null,
    },
  });
  assert.ok(
    validateDeviceProofReport(timeoutWithoutDuration).some((error) =>
      error.includes("bootDurationSeconds"),
    ),
  );
});

test("acceleration mode, flag, reason, and boundary mismatches fail closed", () => {
  const passed = assembleDeviceProofReport({
    mode: "activity",
    activity: validActivityReport(),
    metadata: validMetadata(),
  });
  assert.deepEqual(validateDeviceProofReport(passed), []);

  const missingMode = { ...passed, accelerationMode: null };
  assert.ok(
    validateDeviceProofReport(missingMode).some((error) =>
      error.includes("accelerationMode"),
    ),
  );
  const missingFlag = { ...passed, accelerationFlag: null };
  assert.ok(
    validateDeviceProofReport(missingFlag).some((error) =>
      error.includes("accelerationFlag"),
    ),
  );
  const missingReason = { ...passed, accelerationReason: "" };
  assert.ok(
    validateDeviceProofReport(missingReason).some((error) =>
      error.includes("accelerationReason"),
    ),
  );
  const wrongFlag = { ...passed, accelerationFlag: "-accel off" };
  assert.ok(
    validateDeviceProofReport(wrongFlag).some((error) =>
      error.includes("does not match accelerationMode"),
    ),
  );
  const noneFlagOnPassed = { ...passed, accelerationFlag: "none" };
  assert.ok(
    validateDeviceProofReport(noneFlagOnPassed).some((error) =>
      error.includes("actual accelerationFlag"),
    ),
  );
  const wrongBoundary = { ...passed, evidenceBoundary: TCG_BOUNDARY };
  assert.ok(
    validateDeviceProofReport(wrongBoundary).some((error) =>
      error.includes("expected " + KVM_BOUNDARY),
    ),
  );
  const physicalBoundary = { ...passed, evidenceBoundary: "physical-device-L3" };
  assert.ok(
    validateDeviceProofReport(physicalBoundary).some((error) =>
      error.includes("evidenceBoundary"),
    ),
  );
});

test("TCG acceleration env and reason override are enforced fail-closed", () => {
  const tcgPassed = assembleDeviceProofReport({
    mode: "activity",
    activity: validTcgActivityReport(),
    metadata: validTcgMetadata(),
  });
  assert.equal(tcgPassed.accelerationEnv, "ANDROID_I_WANT_MY_TCG=yes");
  assert.deepEqual(validateDeviceProofReport(tcgPassed), []);

  const missingEnv = { ...tcgPassed, accelerationEnv: null };
  assert.ok(
    validateDeviceProofReport(missingEnv).some((error) =>
      error.includes("accelerationEnv"),
    ),
  );
  const wrongTcgEnv = { ...tcgPassed, accelerationEnv: "none" };
  assert.ok(
    validateDeviceProofReport(wrongTcgEnv).some((error) =>
      error.includes("ANDROID_I_WANT_MY_TCG=yes"),
    ),
  );
  const tcgReasonMissingEnv = {
    ...tcgPassed,
    accelerationReason: "software TCG (-accel off)",
  };
  assert.ok(
    validateDeviceProofReport(tcgReasonMissingEnv).some((error) =>
      error.includes("ANDROID_I_WANT_MY_TCG=yes"),
    ),
  );

  const kvmPassed = assembleDeviceProofReport({
    mode: "activity",
    activity: validActivityReport(),
    metadata: validMetadata(),
  });
  const wrongKvmEnv = {
    ...kvmPassed,
    accelerationEnv: "ANDROID_I_WANT_MY_TCG=yes",
  };
  assert.ok(
    validateDeviceProofReport(wrongKvmEnv).some((error) =>
      error.includes("accelerationEnv"),
    ),
  );
});

test("acceleration-unsupported skips require elapsed duration and a matching flag token", () => {
  const missingDuration = assembleDeviceProofReport({
    mode: "skipped",
    reason: validSkipReason({ elapsed: "2" }),
    metadata: validTcgMetadata({
      accelerationFlag: "-accel off",
      bootStatus: "acceleration-unsupported",
      bootDurationSeconds: null,
      sysBootCompleted: null,
    }),
  });
  assert.ok(
    validateDeviceProofReport(missingDuration).some((error) =>
      error.includes("bootDurationSeconds"),
    ),
  );

  const missingFlagToken = assembleDeviceProofReport({
    mode: "skipped",
    reason:
      "SKIP: TCG acceleration unsupported; accelerationMode=tcg-software; deadline=900s; elapsed=2s",
    metadata: validTcgMetadata({
      accelerationFlag: "-accel off",
      bootStatus: "acceleration-unsupported",
      bootDurationSeconds: 2,
      sysBootCompleted: null,
    }),
  });
  assert.ok(
    validateDeviceProofReport(missingFlagToken).some((error) =>
      error.includes("accelerationFlag="),
    ),
  );
});

test("boot status and acceleration flag consistency is enforced fail-closed", () => {
  const notBootedWithActualFlag = assembleDeviceProofReport({
    mode: "skipped",
    reason: validSkipReason(),
    metadata: validTcgMetadata({
      accelerationFlag: "-accel off",
      bootStatus: "not-booted",
      bootDurationSeconds: null,
      sysBootCompleted: null,
    }),
  });
  assert.ok(
    validateDeviceProofReport(notBootedWithActualFlag).some((error) =>
      error.includes("not-booted"),
    ),
  );

  const launchedWithNone = assembleDeviceProofReport({
    mode: "skipped",
    reason: validSkipReason({ flag: "none", elapsed: "900" }),
    metadata: validTcgMetadata({
      accelerationFlag: "none",
      bootStatus: "timeout",
      bootDurationSeconds: 900,
      sysBootCompleted: null,
    }),
  });
  assert.ok(
    validateDeviceProofReport(launchedWithNone).some((error) =>
      error.includes("launched or booted"),
    ),
  );

  const skippedCompleted = assembleDeviceProofReport({
    mode: "skipped",
    reason: validSkipReason(),
    metadata: validTcgMetadata({
      accelerationFlag: "-accel off",
      bootStatus: "completed",
      bootDurationSeconds: 42,
      sysBootCompleted: "1",
    }),
  });
  const completedErrors = validateDeviceProofReport(skippedCompleted);
  assert.ok(completedErrors.some((error) => error.includes("bootStatus=completed")));
  assert.ok(completedErrors.some((error) => error.includes("sysBootCompleted")));
});

test("failed reports preserve booted sys.boot_completed or explicit pre-launch skip state", () => {
  const bootedMissingProof = assembleDeviceProofReport({
    mode: "failed",
    reason: "booted emulator failed to emit proof",
    metadata: validTcgMetadata({
      accelerationFlag: "-accel off",
      bootStatus: "completed",
      bootDurationSeconds: null,
      sysBootCompleted: null,
    }),
  });
  assert.equal(bootedMissingProof.status, "failed");
  const bootedErrors = validateDeviceProofReport(bootedMissingProof);
  assert.ok(bootedErrors.some((error) => error.includes("bootDurationSeconds")));
  assert.ok(bootedErrors.some((error) => error.includes("sysBootCompleted")));

  const prelaunchFailure = assembleDeviceProofReport({
    mode: "failed",
    reason: "proof APK build failed before emulator launch",
    metadata: validTcgMetadata({
      accelerationFlag: "none",
      bootStatus: "not-booted",
      bootDurationSeconds: null,
      sysBootCompleted: null,
    }),
  });
  assert.equal(prelaunchFailure.status, "failed");
  assert.deepEqual(validateDeviceProofReport(prelaunchFailure), []);
});

test("passed reports require bounded package-service readiness metadata", () => {
  const base = assembleDeviceProofReport({
    mode: "activity",
    activity: validActivityReport(),
    metadata: validMetadata(),
  });
  assert.deepEqual(validateDeviceProofReport(base), []);

  const missingStatus = {
    ...base,
    packageServiceStatus: null,
    packageServiceWaitSeconds: null,
    packageServiceWaitBoundSeconds: null,
  };
  assert.ok(
    validateDeviceProofReport(missingStatus).some((error) =>
      error.includes("passed report requires packageServiceStatus=ready"),
    ),
  );
  const unavailableStatus = {
    ...base,
    packageServiceStatus: "unavailable",
  };
  assert.ok(
    validateDeviceProofReport(unavailableStatus).some((error) =>
      error.includes("passed report requires packageServiceStatus=ready"),
    ),
  );
  const missingWait = { ...base, packageServiceWaitSeconds: null };
  assert.ok(
    validateDeviceProofReport(missingWait).some((error) =>
      error.includes("packageServiceWaitSeconds"),
    ),
  );
  const overCapBound = {
    ...base,
    packageServiceWaitBoundSeconds: 61,
  };
  assert.ok(
    validateDeviceProofReport(overCapBound).some((error) =>
      error.includes("at most 60"),
    ),
  );
});

test("post-readiness install failures remain failed with package-ready provenance", () => {
  const report = assembleDeviceProofReport({
    mode: "failed",
    reason:
      "adb install failed for the booted emulator and proof APK; inspect runner log",
    metadata: validTcgMetadata({
      bootStatus: "completed",
      bootDurationSeconds: 489,
      sysBootCompleted: "1",
      packageServiceStatus: "ready",
      packageServiceWaitSeconds: 3,
      packageServiceWaitBoundSeconds: 60,
    }),
  });
  assert.equal(report.status, "failed");
  assert.equal(report.bootStatus, "completed");
  assert.equal(report.sysBootCompleted, "1");
  assert.equal(report.packageServiceStatus, "ready");
  assert.equal(report.packageServiceWaitSeconds, 3);
  assert.equal(report.packageServiceWaitBoundSeconds, 60);
  assert.ok(!report.reason.startsWith("SKIP:"));
  assert.deepEqual(validateDeviceProofReport(report), []);
});

test("deadline-budget exhaustion reports validate only as failed, never as an honest instability SKIP", () => {
  const boundaryFailureReason =
    "the bounded pre-install stability gate detected an unstable emulator after PackageManager readiness after 10s under a 10s bound; packageProbeStatus=124; lastPackageProbe=; bootPropStatus=0; sysBootCompleted=1; pidofStatus=0; pidofOutput=615; inspect /runner.log";
  const failedReport = assembleDeviceProofReport({
    mode: "failed",
    reason: boundaryFailureReason,
    metadata: validTcgMetadata({
      bootStatus: "completed",
      bootDurationSeconds: 581,
      sysBootCompleted: "1",
      packageServiceStatus: "ready",
      packageServiceWaitSeconds: 1,
      packageServiceWaitBoundSeconds: 60,
    }),
  });
  assert.equal(failedReport.status, "failed");
  assert.equal(failedReport.packageServiceStatus, "ready");
  assert.ok(!failedReport.reason.startsWith("SKIP:"));
  assert.deepEqual(validateDeviceProofReport(failedReport), []);

  const boundarySkipReason =
    "SKIP: the software-TCG Android emulator's pre-install stability gate exhausted its 10s deadline budget after PackageManager readiness with packageProbeStatus=124 and empty package probe; packageService unavailable; PackageManager ready after 1s under a 60s bound; pidof system_server=615 while the emulator remained alive; bootStatus=completed; sysBootCompleted=1; bootDurationSeconds=581; packageServiceStatus=unavailable; packageWaitSeconds=1; packageWaitBoundSeconds=60; stabilityGateBoundSeconds=10; stabilityGateElapsedSeconds=10; accelerationMode=tcg-software; accelerationFlag=-accel off; accelerationEnv=ANDROID_I_WANT_MY_TCG=yes; deadline=10s; elapsed=10s; inspect /runner.log";
  const dishonestSkip = assembleDeviceProofReport({
    mode: "skipped",
    reason: boundarySkipReason,
    metadata: validTcgMetadata({
      bootStatus: "completed",
      bootDurationSeconds: 581,
      sysBootCompleted: "1",
      packageServiceStatus: "unavailable",
      packageServiceWaitSeconds: 1,
      packageServiceWaitBoundSeconds: 60,
    }),
  });
  const dishonestErrors = validateDeviceProofReport(dishonestSkip);
  assert.ok(
    dishonestErrors.some((error) =>
      error.includes("concrete package-service death evidence"),
    ),
  );
  assert.ok(
    dishonestErrors.some((error) =>
      error.includes("logcat Watchdog kill or DeadSystemException evidence"),
    ),
  );

  const readyStatusSkip = assembleDeviceProofReport({
    mode: "skipped",
    reason: boundarySkipReason
      .replace("packageService unavailable", "package service ready")
      .replace("packageServiceStatus=unavailable", "packageServiceStatus=ready"),
    metadata: validTcgMetadata({
      bootStatus: "completed",
      bootDurationSeconds: 581,
      sysBootCompleted: "1",
      packageServiceStatus: "ready",
      packageServiceWaitSeconds: 1,
      packageServiceWaitBoundSeconds: 60,
    }),
  });
  const readyErrors = validateDeviceProofReport(readyStatusSkip);
  assert.ok(
    readyErrors.some((error) =>
      error.includes("packageServiceStatus=unavailable"),
    ),
  );
});

test("outer-deadline failures after boot stay failed even if packageService never became ready", () => {
  const report = assembleDeviceProofReport({
    mode: "failed",
    reason:
      "outer script deadline of 1290s expired after the emulator booted before proof evidence was captured",
    metadata: validPackageReadinessSkipMetadata({
      packageServiceWaitSeconds: 15,
      packageServiceWaitBoundSeconds: 60,
    }),
  });
  assert.equal(report.status, "failed");
  assert.equal(report.bootStatus, "completed");
  assert.equal(report.sysBootCompleted, "1");
  assert.equal(report.packageServiceStatus, "unavailable");
  assert.ok(!report.reason.startsWith("SKIP:"));
  assert.deepEqual(validateDeviceProofReport(report), []);
});

test("unknown acceleration is accepted only as a skipped report with flag none", () => {
  const report = assembleDeviceProofReport({
    mode: "skipped",
    reason:
      "SKIP: Node.js unavailable; accelerationMode=unknown; accelerationFlag=none; accelerationEnv=none; deadline=900s; elapsed=0s",
    metadata: validMetadata({
      accelerationMode: "unknown",
      accelerationFlag: "none",
      accelerationReason:
        "Node.js is unavailable before acceleration selection",
      bootStatus: "not-booted",
      bootDurationSeconds: null,
      sysBootCompleted: null,
    }),
  });
  assert.equal(report.evidenceBoundary, KVM_BOUNDARY);
  assert.deepEqual(validateDeviceProofReport(report), []);

  const passedWithUnknown = assembleDeviceProofReport({
    mode: "activity",
    activity: validActivityReport(),
    metadata: validMetadata({
      accelerationMode: "unknown",
      accelerationFlag: "none",
      accelerationReason: "unknown",
    }),
  });
  assert.equal(passedWithUnknown.status, "passed");
  assert.ok(
    validateDeviceProofReport(passedWithUnknown).some((error) =>
      error.includes("unknown"),
    ),
  );
});

test("invalid device-proof reports are rejected by the CI gate validator", () => {
  const unprefixed = assembleDeviceProofReport({
    mode: "skipped",
    reason: "unprefixed skip reason",
    metadata: validTcgMetadata({
      accelerationFlag: "none",
      bootStatus: "not-booted",
      bootDurationSeconds: null,
      sysBootCompleted: null,
    }),
  });
  unprefixed.reason = "unprefixed skip reason";
  assert.ok(validateDeviceProofReport(unprefixed).length > 0);

  const passed = assembleDeviceProofReport({
    mode: "activity",
    activity: validActivityReport(),
    metadata: validMetadata({ bootStatus: "timeout" }),
  });
  assert.ok(
    validateDeviceProofReport(passed).some((error) =>
      error.includes("bootStatus"),
    ),
  );
});

test("missing Activity log yields a failure, never a skip", () => {
  const missing = assembleDeviceProofReport({
    mode: "activity",
    activityLogPath: "/nonexistent/moui-proof.log",
    metadata: validMetadata(),
  });
  assert.equal(missing.status, "failed");
  assert.match(missing.reason, /no MOUI_ANDROID_PROOF/);
});

test("Activity report with mismatched checksum is converted to failure", () => {
  const bad = assembleDeviceProofReport({
    mode: "activity",
    activity: validActivityReport({ status: "passed", baselineChecksum: "999" }),
    metadata: validMetadata(),
  });
  assert.equal(bad.status, "failed");
  assert.match(bad.reason, /baselineChecksum/);
});

test("metadataFromEnv reads acceleration fields without fabricating defaults", () => {
  const previous = {
    mode: process.env.MOUI_ACCELERATION_MODE,
    flag: process.env.MOUI_ACCELERATION_FLAG,
    env: process.env.MOUI_ACCELERATION_ENV,
    reason: process.env.MOUI_ACCELERATION_REASON,
  };
  process.env.MOUI_ACCELERATION_MODE = "tcg-software";
  process.env.MOUI_ACCELERATION_FLAG = "-accel off";
  process.env.MOUI_ACCELERATION_ENV = "ANDROID_I_WANT_MY_TCG=yes";
  process.env.MOUI_ACCELERATION_REASON = "software TCG with ANDROID_I_WANT_MY_TCG=yes";
  try {
    const metadata = metadataFromEnv();
    assert.equal(metadata.accelerationMode, "tcg-software");
    assert.equal(metadata.accelerationFlag, "-accel off");
    assert.equal(metadata.accelerationEnv, "ANDROID_I_WANT_MY_TCG=yes");
    assert.equal(
      metadata.accelerationReason,
      "software TCG with ANDROID_I_WANT_MY_TCG=yes",
    );
  } finally {
    for (const [key, value] of [
      ["MOUI_ACCELERATION_MODE", previous.mode],
      ["MOUI_ACCELERATION_FLAG", previous.flag],
      ["MOUI_ACCELERATION_ENV", previous.env],
      ["MOUI_ACCELERATION_REASON", previous.reason],
    ]) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
});

test("metadataFromEnv reads package-service readiness fields without fabricating defaults", () => {
  const previous = {
    status: process.env.MOUI_PACKAGE_SERVICE_STATUS,
    wait: process.env.MOUI_PACKAGE_SERVICE_WAIT_SECONDS,
    bound: process.env.MOUI_PACKAGE_SERVICE_WAIT_BOUND_SECONDS,
  };
  delete process.env.MOUI_PACKAGE_SERVICE_STATUS;
  delete process.env.MOUI_PACKAGE_SERVICE_WAIT_SECONDS;
  delete process.env.MOUI_PACKAGE_SERVICE_WAIT_BOUND_SECONDS;
  try {
    const unsetMetadata = metadataFromEnv();
    assert.equal(unsetMetadata.packageServiceStatus, null);
    assert.equal(unsetMetadata.packageServiceWaitSeconds, null);
    assert.equal(unsetMetadata.packageServiceWaitBoundSeconds, null);

    process.env.MOUI_PACKAGE_SERVICE_STATUS = "unavailable";
    process.env.MOUI_PACKAGE_SERVICE_WAIT_SECONDS = "60";
    process.env.MOUI_PACKAGE_SERVICE_WAIT_BOUND_SECONDS = "60";
    const metadata = metadataFromEnv();
    assert.equal(metadata.packageServiceStatus, "unavailable");
    assert.equal(metadata.packageServiceWaitSeconds, 60);
    assert.equal(metadata.packageServiceWaitBoundSeconds, 60);
  } finally {
    for (const [key, value] of [
      ["MOUI_PACKAGE_SERVICE_STATUS", previous.status],
      ["MOUI_PACKAGE_SERVICE_WAIT_SECONDS", previous.wait],
      ["MOUI_PACKAGE_SERVICE_WAIT_BOUND_SECONDS", previous.bound],
    ]) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
});
