#!/usr/bin/env node
// Assemble artifacts/android/device-proof.json from the emulator runner
// metadata and the single MOUI_ANDROID_PROOF logcat line emitted by
// DeviceProofActivity. A booted emulator whose report is missing, malformed,
// checksum-mismatched, or text-empty is a failure, never a skip.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const EXPECTED_CHECKSUM = "2412021406753178770";
export const EVIDENCE_BOUNDARY = "emulator-route-level-not-physical-device-L3";
export const KVM_EVIDENCE_BOUNDARY = EVIDENCE_BOUNDARY;
export const TCG_EVIDENCE_BOUNDARY =
  "android-emulator-software-tcg-not-physical-device-L3";
export const ACCELERATION_MODES = ["kvm", "tcg-software", "unknown"];
export const ACCELERATION_FLAGS = [
  "none",
  "-accel auto",
  "-accel on",
  "-accel off",
  "-no-accel",
];
export const ACCELERATION_ENVS = ["none", "ANDROID_I_WANT_MY_TCG=yes"];
export const BOOT_STATUSES = [
  "not-booted",
  "completed",
  "timeout",
  "emulator-exited",
  "acceleration-unsupported",
  "script-deadline",
];
export const DEVICE_PROOF_KIND = "moui-sun-android-device-proof";

export function evidenceBoundaryForAccelerationMode(mode) {
  if (mode === "tcg-software") {
    return TCG_EVIDENCE_BOUNDARY;
  }
  return KVM_EVIDENCE_BOUNDARY;
}

function actualFlagForAccelerationMode(mode) {
  if (mode === "kvm") {
    return ["-accel auto", "-accel on"];
  }
  if (mode === "tcg-software") {
    return ["-accel off", "-no-accel"];
  }
  return [];
}

function finiteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function positiveMetric(value) {
  return finiteNumber(value) && value > 0;
}

function validateTextMetrics(metrics) {
  const errors = [];
  if (metrics === null || typeof metrics !== "object" || Array.isArray(metrics)) {
    return ["textMetrics is missing"];
  }
  if (typeof metrics.text !== "string" || metrics.text.trim().length === 0) {
    errors.push("textMetrics.text is empty");
  }
  if (
    typeof metrics.family !== "string" ||
    metrics.family.trim().length === 0
  ) {
    errors.push("textMetrics.family is empty");
  }
  if (!positiveMetric(metrics.size)) {
    errors.push(
      `textMetrics.size is ${String(metrics.size)}, expected a positive finite number`,
    );
  }
  for (const field of ["width", "ascent", "descent", "height"]) {
    if (!positiveMetric(metrics[field])) {
      errors.push(
        `textMetrics.${field} is ${String(metrics[field])}, expected a positive finite number`,
      );
    }
  }
  for (const field of ["leading", "capHeight", "xHeight", "baseline"]) {
    if (!finiteNumber(metrics[field]) || metrics[field] < 0) {
      errors.push(
        `textMetrics.${field} is ${String(metrics[field])}, expected a non-negative finite number`,
      );
    }
  }
  return errors;
}

export function validateActivityReport(report, accelerationMode = null) {
  const errors = [];
  if (report === null || typeof report !== "object" || Array.isArray(report)) {
    return ["the Activity report is not a JSON object"];
  }
  if (report.schemaVersion !== 1) {
    errors.push("the Activity report schemaVersion is not 1");
  }
  if (report.kind !== DEVICE_PROOF_KIND) {
    errors.push("the Activity report kind is not " + DEVICE_PROOF_KIND);
  }
  const allowedBoundaries = [KVM_EVIDENCE_BOUNDARY, TCG_EVIDENCE_BOUNDARY];
  if (!allowedBoundaries.includes(report.evidenceBoundary)) {
    errors.push(
      "the Activity report evidenceBoundary is not " +
        KVM_EVIDENCE_BOUNDARY +
        " or " +
        TCG_EVIDENCE_BOUNDARY,
    );
  }
  const requiredBoundary =
    accelerationMode === "kvm" || accelerationMode === "tcg-software"
      ? evidenceBoundaryForAccelerationMode(accelerationMode)
      : null;
  if (
    requiredBoundary !== null &&
    report.evidenceBoundary !== requiredBoundary
  ) {
    errors.push(
      `the Activity report evidenceBoundary is ${String(report.evidenceBoundary)}, expected ${requiredBoundary} for accelerationMode=${accelerationMode}`,
    );
  }
  if (report.pixelWidth !== 96 || report.pixelHeight !== 64) {
    errors.push("the Activity report pixel size is not 96x64");
  }
  if (report.expectedChecksum !== EXPECTED_CHECKSUM) {
    errors.push(
      "the Activity report expected checksum is not " + EXPECTED_CHECKSUM,
    );
  }
  for (const field of [
    "baselineChecksum",
    "presentedChecksum",
    "pixelCopyReadbackChecksum",
  ]) {
    if (report[field] !== EXPECTED_CHECKSUM) {
      errors.push(
        `${field} is ${String(report[field])}, expected ${EXPECTED_CHECKSUM}`,
      );
    }
  }
  if (report.surfacePresentationStatus !== 0) {
    errors.push(
      `surfacePresentationStatus is ${String(report.surfacePresentationStatus)}, expected 0`,
    );
  }
  if (report.readbackWidth !== 96 || report.readbackHeight !== 64) {
    errors.push(
      `PixelCopy readback dimensions are ${report.readbackWidth}x${report.readbackHeight}, expected 96x64`,
    );
  }
  if (report.textStatus !== 0) {
    errors.push(
      `textStatus is ${String(report.textStatus)}, expected 0 on Android runtime`,
    );
  }
  if (
    typeof report.textStatusMeaning !== "string" ||
    report.textStatusMeaning.trim().length === 0
  ) {
    errors.push("textStatusMeaning is empty");
  }
  errors.push(...validateTextMetrics(report.textMetrics));
  if (report.status === "passed" && report.reason !== null) {
    errors.push("a passed Activity report must have a null reason");
  }
  return errors;
}

export function parseTaggedActivityReport(logText) {
  const lines = logText.split(/\r?\n/);
  const taggedLines = lines.filter(
    (line) => line.includes("MOUI_ANDROID_PROOF"),
  );
  if (taggedLines.length === 0) {
    return { taggedLineCount: 0, parsed: null, parseError: null };
  }
  if (taggedLines.length !== 1) {
    return {
      taggedLineCount: taggedLines.length,
      parsed: null,
      parseError: `expected exactly one MOUI_ANDROID_PROOF line, found ${taggedLines.length}`,
    };
  }
  const line = taggedLines[0];
  const tagIndex = line.indexOf("MOUI_ANDROID_PROOF");
  const start = line.indexOf("{", tagIndex);
  const end = line.lastIndexOf("}");
  if (start < 0 || end < start) {
    return {
      taggedLineCount: 1,
      parsed: null,
      parseError: "tagged logcat line did not contain one JSON object",
    };
  }
  try {
    return {
      taggedLineCount: 1,
      parsed: JSON.parse(line.slice(start, end + 1)),
      parseError: null,
    };
  } catch (error) {
    return {
      taggedLineCount: 1,
      parsed: null,
      parseError: "tagged logcat JSON did not parse: " + error.message,
    };
  }
}

function envNumberOrNull(name) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") {
    return null;
  }
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function envStringOrNull(name) {
  const raw = process.env[name];
  return raw === undefined || raw === "" ? null : raw;
}

export function metadataFromEnv() {
  return {
    emulatorApi: envNumberOrNull("MOUI_EMULATOR_API"),
    emulatorImage: envStringOrNull("MOUI_EMULATOR_IMAGE"),
    emulatorAbi: envStringOrNull("MOUI_EMULATOR_ABI"),
    avdName: envStringOrNull("MOUI_AVD_NAME"),
    bootStatus: envStringOrNull("MOUI_BOOT_STATUS"),
    bootDurationSeconds: envNumberOrNull("MOUI_BOOT_DURATION_SECONDS"),
    sysBootCompleted: envStringOrNull("MOUI_SYS_BOOT_COMPLETED"),
    emulatorVersion: envStringOrNull("MOUI_EMULATOR_VERSION"),
    adbVersion: envStringOrNull("MOUI_ADB_VERSION"),
    accelerationMode: envStringOrNull("MOUI_ACCELERATION_MODE"),
    accelerationFlag: envStringOrNull("MOUI_ACCELERATION_FLAG"),
    accelerationEnv: envStringOrNull("MOUI_ACCELERATION_ENV"),
    accelerationReason: envStringOrNull("MOUI_ACCELERATION_REASON"),
  };
}

function defaultMetadata() {
  return {
    emulatorApi: null,
    emulatorImage: null,
    emulatorAbi: null,
    avdName: null,
    bootStatus: null,
    bootDurationSeconds: null,
    sysBootCompleted: null,
    emulatorVersion: null,
    adbVersion: null,
    accelerationMode: null,
    accelerationFlag: null,
    accelerationEnv: null,
    accelerationReason: null,
  };
}

export function assembleDeviceProofReport({
  mode = "activity",
  reason = "",
  activity,
  activityLogPath = "",
  metadata = defaultMetadata(),
}) {
  let status;
  let finalReason = "";
  let proof = null;
  const normalizedMetadata = { ...defaultMetadata(), ...metadata };

  if (mode === "skipped") {
    status = "skipped";
    const baseReason =
      reason && reason.trim()
        ? reason.trim()
        : "managed Android emulator is unavailable";
    finalReason = baseReason.startsWith("SKIP:") ? baseReason : "SKIP: " + baseReason;
  } else if (mode === "failed") {
    status = "failed";
    finalReason =
      reason && reason.trim()
        ? reason.trim()
        : "Android emulator proof failed without a concrete reason";
  } else {
    let report = activity;
    if (report === undefined) {
      const logText =
        activityLogPath && existsSync(activityLogPath)
          ? readFileSync(activityLogPath, "utf8")
          : "";
      const parsed = parseTaggedActivityReport(logText);
      if (parsed.taggedLineCount === 0) {
        status = "failed";
        finalReason =
          reason && reason.trim()
            ? reason.trim()
            : "the proof Activity emitted no MOUI_ANDROID_PROOF report line";
        report = null;
      } else if (parsed.parseError !== null || parsed.parsed === null) {
        status = "failed";
        finalReason =
          parsed.parseError ??
          "the proof Activity emitted a malformed MOUI_ANDROID_PROOF line";
        report = null;
      } else {
        report = parsed.parsed;
      }
    }
    if (report !== null && report !== undefined) {
      const errors = validateActivityReport(
        report,
        normalizedMetadata.accelerationMode,
      );
      if (report.status !== "passed") {
        status = "failed";
        finalReason =
          typeof report.reason === "string" && report.reason.trim()
            ? report.reason.trim()
            : `the proof Activity reported status ${String(report.status)}`;
        if (errors.length > 0) {
          finalReason += "; " + errors.join("; ");
        }
      } else if (errors.length > 0) {
        status = "failed";
        finalReason = errors.join("; ");
      } else {
        status = "passed";
        finalReason = "";
      }
      proof = report;
    }
  }

  return {
    schemaVersion: 1,
    kind: DEVICE_PROOF_KIND,
    status,
    emulatorApi: normalizedMetadata.emulatorApi,
    emulatorImage: normalizedMetadata.emulatorImage,
    emulatorAbi: normalizedMetadata.emulatorAbi,
    avdName: normalizedMetadata.avdName,
    bootStatus: normalizedMetadata.bootStatus,
    bootDurationSeconds: normalizedMetadata.bootDurationSeconds,
    sysBootCompleted: normalizedMetadata.sysBootCompleted,
    emulatorVersion: normalizedMetadata.emulatorVersion,
    adbVersion: normalizedMetadata.adbVersion,
    accelerationMode: normalizedMetadata.accelerationMode,
    accelerationFlag: normalizedMetadata.accelerationFlag,
    accelerationEnv: normalizedMetadata.accelerationEnv,
    accelerationReason: normalizedMetadata.accelerationReason,
    activityReportStatus: proof?.status ?? null,
    pixelWidth: proof?.pixelWidth ?? 96,
    pixelHeight: proof?.pixelHeight ?? 64,
    expectedChecksum: EXPECTED_CHECKSUM,
    baselineChecksum: proof?.baselineChecksum ?? null,
    presentedChecksum: proof?.presentedChecksum ?? null,
    pixelCopyReadbackChecksum: proof?.pixelCopyReadbackChecksum ?? null,
    readbackWidth: proof?.readbackWidth ?? null,
    readbackHeight: proof?.readbackHeight ?? null,
    surfacePresentationStatus: proof?.surfacePresentationStatus ?? null,
    textStatus: proof?.textStatus ?? null,
    textStatusMeaning: proof?.textStatusMeaning ?? null,
    textMetrics: proof?.textMetrics ?? null,
    evidenceBoundary: evidenceBoundaryForAccelerationMode(
      normalizedMetadata.accelerationMode,
    ),
    reason: status === "passed" ? null : finalReason,
  };
}

export function validateDeviceProofReport(report) {
  const errors = [];
  if (report === null || typeof report !== "object" || Array.isArray(report)) {
    return ["the device-proof report is not a JSON object"];
  }
  if (report.schemaVersion !== 1) {
    errors.push("schemaVersion is not 1");
  }
  if (report.kind !== DEVICE_PROOF_KIND) {
    errors.push("kind is not " + DEVICE_PROOF_KIND);
  }
  if (!["passed", "skipped", "failed"].includes(report.status)) {
    errors.push("status is not passed, skipped, or failed");
    return errors;
  }
  if (!ACCELERATION_MODES.includes(report.accelerationMode)) {
    errors.push(
      `accelerationMode is ${String(report.accelerationMode)}, expected kvm, tcg-software, or unknown`,
    );
  }
  if (!ACCELERATION_FLAGS.includes(report.accelerationFlag)) {
    errors.push(
      `accelerationFlag is ${String(report.accelerationFlag)}, expected one of ${ACCELERATION_FLAGS.join(", ")}`,
    );
  }
  if (!ACCELERATION_ENVS.includes(report.accelerationEnv)) {
    errors.push(
      `accelerationEnv is ${String(report.accelerationEnv)}, expected none or ANDROID_I_WANT_MY_TCG=yes`,
    );
  } else if (
    report.accelerationMode === "kvm" &&
    report.accelerationEnv !== "none"
  ) {
    errors.push(
      `accelerationEnv ${report.accelerationEnv} does not match accelerationMode=kvm; expected none`,
    );
  } else if (
    report.accelerationMode === "tcg-software" &&
    report.accelerationEnv !== "ANDROID_I_WANT_MY_TCG=yes"
  ) {
    errors.push(
      `accelerationEnv ${report.accelerationEnv} does not match accelerationMode=tcg-software; expected ANDROID_I_WANT_MY_TCG=yes`,
    );
  } else if (
    report.accelerationMode === "unknown" &&
    report.accelerationEnv !== "none"
  ) {
    errors.push(
      `accelerationEnv ${report.accelerationEnv} does not match accelerationMode=unknown; expected none`,
    );
  }
  if (
    typeof report.accelerationReason !== "string" ||
    report.accelerationReason.trim().length === 0
  ) {
    errors.push("accelerationReason is missing or empty");
  } else if (
    report.accelerationMode === "kvm" &&
    !/\bkvm\b/i.test(report.accelerationReason)
  ) {
    errors.push(
      `accelerationReason does not describe KVM for accelerationMode=kvm: ${report.accelerationReason}`,
    );
  } else if (
    report.accelerationMode === "tcg-software" &&
    (!/\b(?:tcg|software)\b/i.test(report.accelerationReason) ||
      !report.accelerationReason.includes("ANDROID_I_WANT_MY_TCG=yes"))
  ) {
    errors.push(
      `accelerationReason must describe software TCG and ANDROID_I_WANT_MY_TCG=yes for accelerationMode=tcg-software: ${report.accelerationReason}`,
    );
  }
  if (!BOOT_STATUSES.includes(report.bootStatus)) {
    errors.push(
      `bootStatus is ${String(report.bootStatus)}, expected one of ${BOOT_STATUSES.join(", ")}`,
    );
  }
  if (!Number.isInteger(report.emulatorApi) || report.emulatorApi <= 0) {
    errors.push("emulatorApi is missing or invalid");
  }
  for (const field of ["emulatorImage", "emulatorAbi", "avdName"]) {
    if (
      typeof report[field] !== "string" ||
      report[field].trim().length === 0
    ) {
      errors.push(`${field} is missing`);
    }
  }
  const allowedBoundaries = [KVM_EVIDENCE_BOUNDARY, TCG_EVIDENCE_BOUNDARY];
  if (!allowedBoundaries.includes(report.evidenceBoundary)) {
    errors.push(
      `evidenceBoundary is ${String(report.evidenceBoundary)}, expected ${KVM_EVIDENCE_BOUNDARY} or ${TCG_EVIDENCE_BOUNDARY}`,
    );
  } else if (
    ACCELERATION_MODES.includes(report.accelerationMode) &&
    report.evidenceBoundary !==
      evidenceBoundaryForAccelerationMode(report.accelerationMode)
  ) {
    errors.push(
      `evidenceBoundary is ${report.evidenceBoundary}, expected ${evidenceBoundaryForAccelerationMode(report.accelerationMode)} for accelerationMode=${report.accelerationMode}`,
    );
  }
  if (report.accelerationMode === "unknown" && report.accelerationFlag !== "none") {
    errors.push("accelerationMode=unknown requires accelerationFlag=none");
  }
  const actualFlags = actualFlagForAccelerationMode(report.accelerationMode);
  if (
    actualFlags.length > 0 &&
    report.accelerationFlag !== "none" &&
    !actualFlags.includes(report.accelerationFlag)
  ) {
    errors.push(
      `accelerationFlag ${report.accelerationFlag} does not match accelerationMode=${report.accelerationMode}`,
    );
  }
  const launched = [
    "completed",
    "timeout",
    "emulator-exited",
    "acceleration-unsupported",
    "script-deadline",
  ].includes(report.bootStatus);
  if (report.bootStatus === "not-booted" && report.accelerationFlag !== "none") {
    errors.push(
      `bootStatus=not-booted requires accelerationFlag=none, got ${String(report.accelerationFlag)}`,
    );
  }
  if (
    launched &&
    (report.accelerationMode === "unknown" ||
      !actualFlags.includes(report.accelerationFlag))
  ) {
    errors.push(
      `a launched or booted run requires accelerationMode kvm/tcg-software and its actual accelerationFlag, got mode=${String(report.accelerationMode)} flag=${String(report.accelerationFlag)}`,
    );
  }
  if (report.status === "passed") {
    if (report.accelerationMode === "unknown") {
      errors.push("a passed report cannot have accelerationMode unknown");
    }
    if (report.activityReportStatus !== "passed") {
      errors.push("activityReportStatus is not passed");
    }
    if (report.bootStatus !== "completed") {
      errors.push(`bootStatus is ${String(report.bootStatus)}, expected completed`);
    }
    if (
      !finiteNumber(report.bootDurationSeconds) ||
      report.bootDurationSeconds < 0
    ) {
      errors.push("bootDurationSeconds is missing or invalid");
    }
    if (report.sysBootCompleted !== "1") {
      errors.push(`sysBootCompleted is ${String(report.sysBootCompleted)}, expected "1"`);
    }
    for (const field of ["emulatorVersion", "adbVersion"]) {
      if (
        typeof report[field] !== "string" ||
        report[field].trim().length === 0
      ) {
        errors.push(`${field} is missing`);
      }
    }
    if (report.pixelWidth !== 96 || report.pixelHeight !== 64) {
      errors.push("pixel size is not 96x64");
    }
    if (report.expectedChecksum !== EXPECTED_CHECKSUM) {
      errors.push("expectedChecksum is not " + EXPECTED_CHECKSUM);
    }
    for (const field of [
      "baselineChecksum",
      "presentedChecksum",
      "pixelCopyReadbackChecksum",
    ]) {
      if (report[field] !== EXPECTED_CHECKSUM) {
        errors.push(
          `${field} is ${String(report[field])}, expected ${EXPECTED_CHECKSUM}`,
        );
      }
    }
    if (report.readbackWidth !== 96 || report.readbackHeight !== 64) {
      errors.push(
        `PixelCopy readback dimensions are ${report.readbackWidth}x${report.readbackHeight}, expected 96x64`,
      );
    }
    if (report.surfacePresentationStatus !== 0) {
      errors.push(
        `surfacePresentationStatus is ${String(report.surfacePresentationStatus)}, expected 0`,
      );
    }
    if (report.textStatus !== 0) {
      errors.push(`textStatus is ${String(report.textStatus)}, expected 0`);
    }
    if (
      typeof report.textStatusMeaning !== "string" ||
      report.textStatusMeaning.trim().length === 0
    ) {
      errors.push("textStatusMeaning is empty");
    }
    errors.push(...validateTextMetrics(report.textMetrics));
    if (report.reason !== null) {
      errors.push("a passed report must have a null reason");
    }
  } else if (report.status === "skipped") {
    if (
      typeof report.reason !== "string" ||
      !report.reason.trim().startsWith("SKIP:")
    ) {
      errors.push("a skipped report must have a concrete reason starting with SKIP:");
    }
    if (report.bootStatus === "completed") {
      errors.push("a skipped report cannot have bootStatus=completed");
    }
    if (typeof report.reason === "string") {
      const modeToken = report.reason.match(
        /accelerationMode=(kvm|tcg-software|unknown)\b/,
      );
      if (modeToken === null) {
        errors.push(
          "a skipped report reason must include accelerationMode=<kvm|tcg-software|unknown>",
        );
      } else if (
        ACCELERATION_MODES.includes(report.accelerationMode) &&
        modeToken[1] !== report.accelerationMode
      ) {
        errors.push(
          `a skipped report reason says accelerationMode=${modeToken[1]}, but the report field is ${report.accelerationMode}`,
        );
      }
      const flagToken = report.reason.match(
        /accelerationFlag=(none|-accel auto|-accel on|-accel off|-no-accel)\b/,
      );
      if (flagToken === null) {
        errors.push(
          "a skipped report reason must include accelerationFlag=<none|-accel auto|-accel on|-accel off|-no-accel>",
        );
      } else if (
        ACCELERATION_FLAGS.includes(report.accelerationFlag) &&
        flagToken[1] !== report.accelerationFlag
      ) {
        errors.push(
          `a skipped report reason says accelerationFlag=${flagToken[1]}, but the report field is ${report.accelerationFlag}`,
        );
      }
      if (!/\bdeadline=\d+s\b/.test(report.reason)) {
        errors.push(
          "a skipped report reason must include the exact deadline=<seconds>s",
        );
      }
      if (!/\belapsed=\d+s\b/.test(report.reason)) {
        errors.push(
          "a skipped report reason must include exact elapsed=<seconds>s",
        );
      }
      const envToken = report.reason.match(
        /accelerationEnv=(none|ANDROID_I_WANT_MY_TCG=yes)\b/,
      );
      if (envToken === null) {
        errors.push(
          "a skipped report reason must include accelerationEnv=<none|ANDROID_I_WANT_MY_TCG=yes>",
        );
      } else if (
        ACCELERATION_ENVS.includes(report.accelerationEnv) &&
        envToken[1] !== report.accelerationEnv
      ) {
        errors.push(
          `a skipped report reason says accelerationEnv=${envToken[1]}, but the report field is ${report.accelerationEnv}`,
        );
      }
    }
    if (
      [
        "timeout",
        "emulator-exited",
        "acceleration-unsupported",
        "script-deadline",
      ].includes(
        report.bootStatus,
      ) &&
      (!finiteNumber(report.bootDurationSeconds) ||
        report.bootDurationSeconds < 0)
    ) {
      errors.push(
        "bootDurationSeconds must record elapsed seconds for a timed-out or exited boot",
      );
    }
    if (report.sysBootCompleted !== null) {
      errors.push("sysBootCompleted must be null in a skipped report");
    }
    for (const field of [
      "baselineChecksum",
      "presentedChecksum",
      "pixelCopyReadbackChecksum",
      "readbackWidth",
      "readbackHeight",
      "surfacePresentationStatus",
      "textStatus",
      "textStatusMeaning",
      "textMetrics",
      "activityReportStatus",
    ]) {
      if (report[field] !== null) {
        errors.push(`${field} must be null in a skipped report`);
      }
    }
  } else {
    if (report.accelerationMode === "unknown") {
      errors.push("a failed report cannot have accelerationMode unknown");
    }
    if (
      typeof report.reason !== "string" ||
      report.reason.trim().length === 0 ||
      report.reason.trim().startsWith("SKIP:")
    ) {
      errors.push("a failed report must have a concrete non-SKIP reason");
    }
    if (report.bootStatus === "completed") {
      if (report.sysBootCompleted !== "1") {
        errors.push(
          `sysBootCompleted is ${String(report.sysBootCompleted)}, expected "1" for a booted failed report`,
        );
      }
      if (
        !finiteNumber(report.bootDurationSeconds) ||
        report.bootDurationSeconds < 0
      ) {
        errors.push(
          "bootDurationSeconds must record elapsed seconds for a booted failed report",
        );
      }
    }
  }
  return errors;
}

function main() {
  const outputPath = process.argv[2];
  if (!outputPath) {
    console.error("usage: write-device-proof.mjs <output-json>");
    process.exit(2);
  }
  const report = assembleDeviceProofReport({
    mode: process.env.MOUI_DEVICE_MODE ?? "activity",
    reason: process.env.MOUI_DEVICE_REASON ?? "",
    activityLogPath: process.env.MOUI_ACTIVITY_LOG ?? "",
    metadata: metadataFromEnv(),
  });
  writeFileSync(outputPath, JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report, null, 2));
  const errors = validateDeviceProofReport(report);
  if (errors.length > 0) {
    console.error("Android device proof report is invalid:");
    for (const error of errors) {
      console.error(`  - ${error}`);
    }
  }
  if (errors.length > 0) {
    console.error(
      `Android emulator proof report failed validation (status=${report.status})`,
    );
  } else if (report.status === "passed") {
    console.log(
      `Android emulator proof passed: accelerationMode=${report.accelerationMode} accelerationFlag=${report.accelerationFlag} accelerationEnv=${report.accelerationEnv} baseline=${report.baselineChecksum} presented=${report.presentedChecksum} pixelCopy=${report.pixelCopyReadbackChecksum} textStatus=${report.textStatus}`,
    );
  } else if (report.status === "skipped") {
    console.error(`SKIP: ${report.reason}`);
  } else {
    console.error(`Android emulator proof FAILED: ${report.reason}`);
  }
  process.exit(report.status === "failed" || errors.length > 0 ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
