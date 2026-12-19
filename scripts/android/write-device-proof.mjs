#!/usr/bin/env node
// Assemble artifacts/android/device-proof.json from the emulator runner
// metadata and the single MOUI_ANDROID_PROOF logcat line emitted by
// DeviceProofActivity. A booted emulator whose report is missing, malformed,
// checksum-mismatched, or text-empty is a failure, never a skip.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const EXPECTED_CHECKSUM = "2412021406753178770";
export const EVIDENCE_BOUNDARY = "emulator-route-level-not-physical-device-L3";
export const DEVICE_PROOF_KIND = "moui-sun-android-device-proof";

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

export function validateActivityReport(report) {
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
  if (report.evidenceBoundary !== EVIDENCE_BOUNDARY) {
    errors.push(
      "the Activity report evidenceBoundary is not " + EVIDENCE_BOUNDARY,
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
      const errors = validateActivityReport(report);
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
    evidenceBoundary: EVIDENCE_BOUNDARY,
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
  if (report.evidenceBoundary !== EVIDENCE_BOUNDARY) {
    errors.push("evidenceBoundary is not " + EVIDENCE_BOUNDARY);
  }
  if (!["passed", "skipped", "failed"].includes(report.status)) {
    errors.push("status is not passed, skipped, or failed");
    return errors;
  }
  if (report.status === "passed") {
    if (report.activityReportStatus !== "passed") {
      errors.push("activityReportStatus is not passed");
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
    if (
      typeof report.bootStatus !== "string" ||
      report.bootStatus.trim().length === 0
    ) {
      errors.push("bootStatus is missing");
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
  } else if (
    typeof report.reason !== "string" ||
    report.reason.trim().length === 0 ||
    report.reason.trim().startsWith("SKIP:")
  ) {
    errors.push("a failed report must have a concrete non-SKIP reason");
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
  if (report.status === "passed") {
    console.log(
      `Android emulator proof passed: baseline=${report.baselineChecksum} presented=${report.presentedChecksum} pixelCopy=${report.pixelCopyReadbackChecksum} textStatus=${report.textStatus}`,
    );
  } else if (report.status === "skipped") {
    console.error(`SKIP: ${report.reason}`);
  } else {
    console.error(`Android emulator proof FAILED: ${report.reason}`);
  }
  process.exit(report.status === "failed" ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
