#!/usr/bin/env node
import assert from "node:assert/strict";
import test from "node:test";
import {
  EXPECTED_CHECKSUM,
  KVM_EVIDENCE_BOUNDARY,
  TCG_EVIDENCE_BOUNDARY,
  assembleDeviceProofReport,
  metadataFromEnv,
  parseTaggedActivityReport,
  validateActivityReport,
  validateDeviceProofReport,
} from "./write-device-proof.mjs";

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
  assert.equal(report.bootDurationSeconds, 900);
  assert.deepEqual(validateDeviceProofReport(report), []);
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
