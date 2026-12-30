#!/usr/bin/env node
// Assemble artifacts/android/device-proof.json from the emulator runner
// metadata and the single MOUI_ANDROID_PROOF logcat line emitted by
// DeviceProofActivity. A booted emulator whose report is missing, malformed,
// checksum-mismatched, or text-empty is a failure, never a skip. A booted
// emulator whose PackageManager service never becomes ready within the
// bounded readiness interval, or whose software-TCG system_server dies after
// readiness with concrete Watchdog/logcat/service evidence, is recorded as an
// explicit skip with booted and bounded provenance.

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
export const PACKAGE_SERVICE_STATUSES = ["ready", "unavailable"];
export const PACKAGE_READINESS_TIMEOUT_CAP_SECONDS = 60;
export const STABILITY_GATE_TIMEOUT_CAP_SECONDS = 15;
export const SCRIPT_TIMEOUT_CAP_SECONDS = 1740;
export const BOOT_STATUSES = [
  "not-booted",
  "completed",
  "timeout",
  "emulator-exited",
  "acceleration-unsupported",
  "script-deadline",
];
export const DEVICE_PROOF_KIND = "moui-sun-android-device-proof";
const PACKAGE_WAIT_GRACE_SECONDS = 6;
const STABILITY_GATE_GRACE_SECONDS = 5;
const INSTALL_GRACE_SECONDS = 5;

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
    packageServiceStatus: envStringOrNull("MOUI_PACKAGE_SERVICE_STATUS"),
    packageServiceWaitSeconds: envNumberOrNull(
      "MOUI_PACKAGE_SERVICE_WAIT_SECONDS",
    ),
    packageServiceWaitBoundSeconds: envNumberOrNull(
      "MOUI_PACKAGE_SERVICE_WAIT_BOUND_SECONDS",
    ),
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
    packageServiceStatus: null,
    packageServiceWaitSeconds: null,
    packageServiceWaitBoundSeconds: null,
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
    packageServiceStatus: normalizedMetadata.packageServiceStatus,
    packageServiceWaitSeconds: normalizedMetadata.packageServiceWaitSeconds,
    packageServiceWaitBoundSeconds:
      normalizedMetadata.packageServiceWaitBoundSeconds,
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

function validatePackageServiceMetadata(report, errors) {
  const status = report.packageServiceStatus;
  if (status === null) {
    if (
      report.packageServiceWaitSeconds !== null ||
      report.packageServiceWaitBoundSeconds !== null
    ) {
      errors.push(
        "package service wait fields must be null when packageServiceStatus is null",
      );
    }
    return;
  }
  if (!PACKAGE_SERVICE_STATUSES.includes(status)) {
    errors.push(
      `packageServiceStatus is ${String(status)}, expected ready, unavailable, or null`,
    );
    return;
  }
  if (
    !finiteNumber(report.packageServiceWaitSeconds) ||
    report.packageServiceWaitSeconds < 0
  ) {
    errors.push(
      `packageServiceWaitSeconds is ${String(report.packageServiceWaitSeconds)}, expected a non-negative finite number`,
    );
  }
  if (
    !finiteNumber(report.packageServiceWaitBoundSeconds) ||
    report.packageServiceWaitBoundSeconds <= 0 ||
    report.packageServiceWaitBoundSeconds >
      PACKAGE_READINESS_TIMEOUT_CAP_SECONDS
  ) {
    errors.push(
      `packageServiceWaitBoundSeconds is ${String(report.packageServiceWaitBoundSeconds)}, expected a positive finite number at most ${PACKAGE_READINESS_TIMEOUT_CAP_SECONDS}`,
    );
  }
  if (
    finiteNumber(report.packageServiceWaitSeconds) &&
    finiteNumber(report.packageServiceWaitBoundSeconds) &&
    report.packageServiceWaitSeconds >
      report.packageServiceWaitBoundSeconds + PACKAGE_WAIT_GRACE_SECONDS
  ) {
    errors.push(
      `packageServiceWaitSeconds ${report.packageServiceWaitSeconds} exceeds packageServiceWaitBoundSeconds ${report.packageServiceWaitBoundSeconds} plus ${PACKAGE_WAIT_GRACE_SECONDS}s probe grace`,
    );
  }
  if (report.bootStatus !== "completed") {
    errors.push(
      `packageServiceStatus=${status} requires bootStatus=completed, got ${String(report.bootStatus)}`,
    );
  }
  if (report.sysBootCompleted !== "1") {
    errors.push(
      `packageServiceStatus=${status} requires sysBootCompleted "1", got ${String(report.sysBootCompleted)}`,
    );
  }
}

function unrelatedFailureClaim(reason) {
  const patterns = [
    /\bINSTALL_(?:PARSE_)?FAILED_[A-Z0-9_]*\b/i,
    /\bFailure\s*\[[^\]\n]{0,200}(?:FAILED|DENIED|permission|storage|security|signature|invalid)[^\]\n]{0,200}\]/i,
    /\b(?:permission denied|securityexception|no space left|insufficient (?:storage|space)|enospc|invalid apk|not a valid apk|failed to parse|signature (?:invalid|mismatch))\b/i,
    /\b(?:proof\s+)?Activity\b[^;]{0,160}\b(?:could not|fail(?:ed|ure)?|error|unable|not started|did not start)\b/,
    /\bam start\b[^;]{0,160}\b(?:fail(?:ed|ure)?|error|unable|not start)/i,
    /\b(?:checksum|presentation|android\.text|pixelcopy|readback|moui_android_proof)\b[^;]{0,160}\b(?:mismatch|fail(?:ed|ure)?|missing|empty|absent|not emitted|no report|error|invalid)\b/i,
  ];
  for (const pattern of patterns) {
    const match = reason.match(pattern);
    if (match !== null) {
      return match[0];
    }
  }
  return null;
}

function validateCompletedBootSkipReason(reason, report, errors) {
  if (!reason.includes("packageService unavailable")) {
    errors.push(
      "a package-readiness skipped report reason must include packageService unavailable",
    );
  }
  if (!/\bbootStatus=completed\b/.test(reason)) {
    errors.push(
      "a package-readiness skipped report reason must include bootStatus=completed",
    );
  }
  const sysBootToken = reason.match(/\bsysBootCompleted=(\d+)\b/);
  if (sysBootToken === null || sysBootToken[1] !== "1") {
    errors.push(
      "a package-readiness skipped report reason must include sysBootCompleted=1",
    );
  }
  if (
    !finiteNumber(report.bootDurationSeconds) ||
    report.bootDurationSeconds < 0
  ) {
    errors.push(
      "bootDurationSeconds must record elapsed seconds for a package-readiness skip",
    );
  }
  const bootDurationToken = reason.match(/\bbootDurationSeconds=(\d+)\b/);
  if (bootDurationToken === null) {
    errors.push(
      "a package-readiness skipped report reason must include bootDurationSeconds=<seconds>",
    );
  } else if (
    finiteNumber(report.bootDurationSeconds) &&
    Number(bootDurationToken[1]) !== report.bootDurationSeconds
  ) {
    errors.push(
      `a package-readiness skipped report reason says bootDurationSeconds=${bootDurationToken[1]}, but the report field is ${report.bootDurationSeconds}`,
    );
  }
  if (report.packageServiceStatus !== "unavailable") {
    errors.push(
      `a completed boot skipped report requires packageServiceStatus=unavailable, got ${String(report.packageServiceStatus)}`,
    );
  }
  const packageStatusToken = reason.match(
    /\bpackageServiceStatus=(ready|unavailable)\b/,
  );
  if (packageStatusToken === null) {
    errors.push(
      "a package-readiness skipped report reason must include packageServiceStatus=unavailable",
    );
  } else if (packageStatusToken[1] !== "unavailable") {
    errors.push(
      `a completed boot skipped report reason must record packageServiceStatus=unavailable, got packageServiceStatus=${packageStatusToken[1]}`,
    );
  } else if (packageStatusToken[1] !== report.packageServiceStatus) {
    errors.push(
      `a package-readiness skipped report reason says packageServiceStatus=${packageStatusToken[1]}, but the report field is ${report.packageServiceStatus}`,
    );
  }
  const waitToken = reason.match(/\bpackageWaitSeconds=(\d+)\b/);
  if (waitToken === null) {
    errors.push(
      "a package-readiness skipped report reason must include packageWaitSeconds=<seconds>",
    );
  } else if (
    finiteNumber(report.packageServiceWaitSeconds) &&
    Number(waitToken[1]) !== report.packageServiceWaitSeconds
  ) {
    errors.push(
      `a package-readiness skipped report reason says packageWaitSeconds=${waitToken[1]}, but the report field is ${report.packageServiceWaitSeconds}`,
    );
  }
  const packageBoundToken = reason.match(
    /\bpackageWaitBoundSeconds=(\d+)\b/,
  );
  if (packageBoundToken === null) {
    errors.push(
      "a package-readiness skipped report reason must include packageWaitBoundSeconds=<seconds>",
    );
  } else if (
    finiteNumber(report.packageServiceWaitBoundSeconds) &&
    Number(packageBoundToken[1]) !== report.packageServiceWaitBoundSeconds
  ) {
    errors.push(
      `a package-readiness skipped report reason says packageWaitBoundSeconds=${packageBoundToken[1]}, but the report field is ${report.packageServiceWaitBoundSeconds}`,
    );
  }
  if (waitToken !== null && packageBoundToken !== null) {
    const reasonWait = Number(waitToken[1]);
    const reasonBound = Number(packageBoundToken[1]);
    if (reasonWait > reasonBound + PACKAGE_WAIT_GRACE_SECONDS) {
      errors.push(
        `a completed boot skipped report reason says packageWaitSeconds=${reasonWait} exceeds packageWaitBoundSeconds=${reasonBound} plus ${PACKAGE_WAIT_GRACE_SECONDS}s probe grace`,
      );
    }
  }

  const unrelatedFailure = unrelatedFailureClaim(reason);
  if (unrelatedFailure !== null) {
    errors.push(
      `a completed boot skipped report must not hide an unrelated failure: ${unrelatedFailure}`,
    );
  }

  const deadlineToken = reason.match(/\bdeadline=(\d+)s\b/);
  const elapsedToken = reason.match(/\belapsed=(\d+)s\b/);
  const claimsPostReadinessInstability =
    /\bsystem_server\b|stabilityGateBoundSeconds=|stabilityGateElapsedSeconds=|installBoundSeconds=|installElapsedSeconds=|\bWatchdog\b|\bDeadSystemException\b|during the bounded proof APK install/i.test(
      reason,
    );
  if (!claimsPostReadinessInstability) {
    if (
      deadlineToken !== null &&
      finiteNumber(report.packageServiceWaitBoundSeconds) &&
      Number(deadlineToken[1]) !== report.packageServiceWaitBoundSeconds
    ) {
      errors.push(
        `a package-readiness skipped report reason says deadline=${deadlineToken[1]}s, but packageServiceWaitBoundSeconds=${report.packageServiceWaitBoundSeconds}`,
      );
    }
    if (
      elapsedToken !== null &&
      finiteNumber(report.packageServiceWaitSeconds) &&
      Number(elapsedToken[1]) !== report.packageServiceWaitSeconds
    ) {
      errors.push(
        `a package-readiness skipped report reason says elapsed=${elapsedToken[1]}s, but packageServiceWaitSeconds=${report.packageServiceWaitSeconds}`,
      );
    }
    return;
  }

  if (report.accelerationMode !== "tcg-software") {
    errors.push(
      `a post-readiness system_server instability skip requires accelerationMode=tcg-software, got ${String(report.accelerationMode)}; KVM runs must remain failed`,
    );
  }
  if (
    report.accelerationFlag !== "-accel off" &&
    report.accelerationFlag !== "-no-accel"
  ) {
    errors.push(
      `a post-readiness system_server instability skip requires accelerationFlag=-accel off or -no-accel, got ${String(report.accelerationFlag)}`,
    );
  }
  if (report.accelerationEnv !== "ANDROID_I_WANT_MY_TCG=yes") {
    errors.push(
      `a post-readiness system_server instability skip requires accelerationEnv=ANDROID_I_WANT_MY_TCG=yes, got ${String(report.accelerationEnv)}`,
    );
  }
  if (!/\bsystem_server\b/.test(reason)) {
    errors.push(
      "a post-readiness software-TCG instability skip reason must include system_server evidence",
    );
  }
  const packageServiceDeathEvidence =
    /\b(?:Can'?t|Can not|Cannot) find service:?\s*package\b/i.test(reason) ||
    /\bFailure calling service package\b/i.test(reason) ||
    /\bpackage service evidence:[^;]{0,100}\bBroken pipe\b/i.test(
      reason,
    );
  const pidofAbsentEvidence =
    /\bpidof system_server\b[^;]{0,120}\b(?:empty|absent|no output|not found)\b/i.test(
      reason,
    ) &&
    /\bemulator\b[^;]{0,80}\balive\b/i.test(reason);
  if (!packageServiceDeathEvidence && !pidofAbsentEvidence) {
    errors.push(
      "a post-readiness software-TCG instability skip reason must include concrete package-service death evidence (Can't find service: package or Failure calling service package: Broken pipe) or pidof system_server empty/absent evidence while the emulator remained alive",
    );
  }
  const installStage =
    reason.includes("during the bounded proof APK install") ||
    /\binstallBoundSeconds=|\binstallElapsedSeconds=/.test(reason);
  if (installStage && !packageServiceDeathEvidence) {
    errors.push(
      "an install-stage software-TCG instability skip must include concrete package-service death evidence (Can't find service: package or Failure calling service package: Broken pipe)",
    );
  }
  const logcatEvidence = /\blogcat\b/i.test(reason);
  const watchdogKillEvidence =
    /\bWatchdog\b[^;]{0,160}\b(?:kill(?:ed|ing)?|GOODBYE)\b/i.test(reason) ||
    /\bWATCHDOG KILLING SYSTEM PROCESS\b/i.test(reason);
  const deadSystemEvidence = /\bDeadSystemException\b/i.test(reason);
  if (!logcatEvidence || (!watchdogKillEvidence && !deadSystemEvidence)) {
    errors.push(
      "a post-readiness software-TCG instability skip reason must include logcat Watchdog kill or DeadSystemException evidence",
    );
  }

  const stabilityBoundToken = reason.match(
    /\bstabilityGateBoundSeconds=(\d+)\b/,
  );
  const stabilityElapsedToken = reason.match(
    /\bstabilityGateElapsedSeconds=(\d+)\b/,
  );
  if (stabilityBoundToken === null || stabilityElapsedToken === null) {
    errors.push(
      "a post-readiness system_server instability skip reason must include stabilityGateBoundSeconds=<seconds> and stabilityGateElapsedSeconds=<seconds>",
    );
  } else {
    const stabilityBound = Number(stabilityBoundToken[1]);
    const stabilityElapsed = Number(stabilityElapsedToken[1]);
    if (
      stabilityBound < 1 ||
      stabilityBound > STABILITY_GATE_TIMEOUT_CAP_SECONDS
    ) {
      errors.push(
        `stabilityGateBoundSeconds is ${stabilityBound}, expected 1..${STABILITY_GATE_TIMEOUT_CAP_SECONDS}`,
      );
    }
    if (
      stabilityElapsed < 0 ||
      stabilityElapsed >
        stabilityBound + STABILITY_GATE_GRACE_SECONDS
    ) {
      errors.push(
        `stabilityGateElapsedSeconds is ${stabilityElapsed}, expected 0..${stabilityBound + STABILITY_GATE_GRACE_SECONDS}`,
      );
    }
  }

  if (installStage) {
    const installBoundToken = reason.match(/\binstallBoundSeconds=(\d+)\b/);
    const installElapsedToken = reason.match(/\binstallElapsedSeconds=(\d+)\b/);
    if (installBoundToken === null || installElapsedToken === null) {
      errors.push(
        "a post-readiness install-stage instability skip reason must include installBoundSeconds=<seconds> and installElapsedSeconds=<seconds>",
      );
    } else {
      const installBound = Number(installBoundToken[1]);
      const installElapsed = Number(installElapsedToken[1]);
      if (installBound < 1 || installBound > SCRIPT_TIMEOUT_CAP_SECONDS) {
        errors.push(
          `installBoundSeconds is ${installBound}, expected 1..${SCRIPT_TIMEOUT_CAP_SECONDS}`,
        );
      }
      if (
        installElapsed < 0 ||
        installElapsed > installBound + INSTALL_GRACE_SECONDS
      ) {
        errors.push(
          `installElapsedSeconds is ${installElapsed}, expected 0..${installBound + INSTALL_GRACE_SECONDS}`,
        );
      }
      if (
        deadlineToken !== null &&
        Number(deadlineToken[1]) !== installBound
      ) {
        errors.push(
          `an install-stage instability skip reason says deadline=${deadlineToken[1]}s, but installBoundSeconds=${installBound}`,
        );
      }
      if (
        elapsedToken !== null &&
        Number(elapsedToken[1]) !== installElapsed
      ) {
        errors.push(
          `an install-stage instability skip reason says elapsed=${elapsedToken[1]}s, but installElapsedSeconds=${installElapsed}`,
        );
      }
    }
  } else if (stabilityBoundToken !== null && stabilityElapsedToken !== null) {
    const stabilityBound = Number(stabilityBoundToken[1]);
    const stabilityElapsed = Number(stabilityElapsedToken[1]);
    if (deadlineToken !== null && Number(deadlineToken[1]) !== stabilityBound) {
      errors.push(
        `a stability-gate instability skip reason says deadline=${deadlineToken[1]}s, but stabilityGateBoundSeconds=${stabilityBound}`,
      );
    }
    if (elapsedToken !== null && Number(elapsedToken[1]) !== stabilityElapsed) {
      errors.push(
        `a stability-gate instability skip reason says elapsed=${elapsedToken[1]}s, but stabilityGateElapsedSeconds=${stabilityElapsed}`,
      );
    }
  }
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
  validatePackageServiceMetadata(report, errors);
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
    if (report.packageServiceStatus !== "ready") {
      errors.push(
        `a passed report requires packageServiceStatus=ready, got ${String(report.packageServiceStatus)}`,
      );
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
    const packageReadinessSkip =
      report.bootStatus === "completed" &&
      report.packageServiceStatus === "unavailable";
    if (report.bootStatus === "completed" && !packageReadinessSkip) {
      errors.push(
        "a skipped report cannot have bootStatus=completed unless packageServiceStatus=unavailable records a PackageManager readiness timeout",
      );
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
      if (packageReadinessSkip) {
        validateCompletedBootSkipReason(report.reason, report, errors);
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
    if (!packageReadinessSkip && report.sysBootCompleted !== null) {
      errors.push(
        "sysBootCompleted must be null in a skipped report unless packageServiceStatus=unavailable records a completed boot",
      );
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
