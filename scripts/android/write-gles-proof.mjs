#!/usr/bin/env node
// Assemble and validate artifacts/android/gles-proof.json from the single
// MOUI_ANDROID_GLES_PROOF logcat line emitted by GlesProofActivity.
//
// This is an offscreen GLES proof on the managed emulator's software graphics
// stack. A pass requires the typed ready probe, a passing repeated proof, a
// nonzero checksum and non-clear count, equal repeated frames, and real driver
// strings. Unavailable probe codes 2..6 are explicit SKIPs. Missing,
// duplicate, malformed, contradictory, or unknown evidence fails closed.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const GLES_PROOF_KIND = "moui-sun-android-gles-proof";
export const GLES_EVIDENCE_BOUNDARY =
  "android-emulator-software-gles-offscreen-not-physical-device-not-hardware-gpu-L3";
export const PROBE_READY = 1;
export const PROBE_UNAVAILABLE_CODES = [2, 3, 4, 5, 6];
export const RUN_PASS = 0;
export const RUN_FAILURE_CODES = [7, 8, 9, 10, 11, 12, 13];
export const ACCELERATION_MODES = ["kvm", "tcg-software"];
export const UNAVAILABLE_REASONS = Object.freeze({
  2: "GLES unavailable: loader missing (probeStatus=2)",
  3: "GLES unavailable: no EGL display (probeStatus=3)",
  4: "GLES unavailable: no EGL device/config (probeStatus=4)",
  5: "GLES unavailable: unsupported RGBA8 PBuffer GLES2 EGL config (probeStatus=5)",
  6: "GLES unavailable: GLES initialization failed (probeStatus=6)",
});
export const PROOF_FAILURE_REASONS = Object.freeze({
  7: "GLES proof failed: first render error (runStatus=7)",
  8: "GLES proof failed: second render error (runStatus=8)",
  9: "GLES proof failed: pixel scene validation (runStatus=9)",
  10: "GLES proof failed: repeated frame checksum mismatch (runStatus=10)",
  11: "GLES proof failed: repeated frame length mismatch (runStatus=11)",
  12: "GLES proof failed: repeated frame byte mismatch (runStatus=12)",
  13: "GLES proof failed: zero non-clear pixels (runStatus=13)",
});
export const ZERO_CHECKSUM_REASON =
  "GLES proof failed: checksum is zero (runStatus=0)";
export const ZERO_NON_CLEAR_REASON =
  "GLES proof failed: non-clear pixel count is 0 (runStatus=0)";
export const MISSING_DRIVER_REASON =
  "GLES proof failed: driver information missing (runStatus=0)";

const REPORT_FIELDS = [
  "schemaVersion",
  "kind",
  "status",
  "reason",
  "probeStatus",
  "runStatus",
  "glesChecksum",
  "nonClearPixels",
  "repeatCount",
  "repeatEqual",
  "driverInfo",
  "accelerationMode",
  "evidenceBoundary",
];
const DRIVER_FIELDS = ["vendor", "renderer", "version"];
const MAX_UINT64 = 18446744073709551615n;

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isInteger(value) {
  return typeof value === "number" && Number.isInteger(value);
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function validateDecimalChecksum(value, errors) {
  if (typeof value !== "string" || !/^[0-9]+$/.test(value)) {
    errors.push(
      `glesChecksum is ${String(value)}, expected a decimal string`,
    );
    return;
  }
  let parsed;
  try {
    parsed = BigInt(value);
  } catch {
    errors.push(`glesChecksum ${String(value)} is not a valid decimal integer`);
    return;
  }
  if (parsed > MAX_UINT64) {
    errors.push(`glesChecksum ${String(value)} exceeds UInt64 range`);
  }
}

function validateDriverInfo(driver, errors) {
  if (driver === null) {
    return;
  }
  if (!isPlainObject(driver)) {
    errors.push("driverInfo must be null or an object with vendor/renderer/version");
    return;
  }
  for (const field of Object.keys(driver)) {
    if (!DRIVER_FIELDS.includes(field)) {
      errors.push(`driverInfo contains unexpected field ${field}`);
    }
  }
  for (const field of DRIVER_FIELDS) {
    if (!nonEmptyString(driver[field])) {
      errors.push(`driverInfo.${field} must be a non-empty string`);
    }
  }
}

function driverIsValid(driver) {
  if (!isPlainObject(driver)) {
    return false;
  }
  if (
    Object.keys(driver).length !== DRIVER_FIELDS.length ||
    Object.keys(driver).some((field) => !DRIVER_FIELDS.includes(field))
  ) {
    return false;
  }
  return DRIVER_FIELDS.every((field) => nonEmptyString(driver[field]));
}

function validateRepeatOutcome(runStatus, repeatCount, repeatEqual, errors) {
  if (repeatCount !== 2) {
    errors.push(
      `repeatCount is ${String(repeatCount)}, expected 2 for a ready proof`,
    );
  }
  if (runStatus === 0 || runStatus === 13) {
    if (repeatEqual !== true) {
      errors.push(
        `runStatus=${runStatus} must record repeatEqual=true for equal repeated frames`,
      );
    }
  } else if ([10, 11, 12].includes(runStatus)) {
    if (repeatEqual !== false) {
      errors.push(
        `runStatus=${runStatus} must record repeatEqual=false for a repeated-frame mismatch`,
      );
    }
  } else if (repeatEqual !== null) {
    errors.push(
      `runStatus=${runStatus} must have null repeatEqual because frame equality was not established`,
    );
  }
}

export function validateGlesActivityReport(report) {
  const errors = [];
  if (!isPlainObject(report)) {
    return ["the GLES Activity report is not a JSON object"];
  }
  for (const field of Object.keys(report)) {
    if (!REPORT_FIELDS.includes(field)) {
      errors.push(
        `unexpected report field ${field}; unmeasured or claim fields are forbidden`,
      );
    }
  }
  if (report.schemaVersion !== 1) {
    errors.push("the GLES Activity report schemaVersion is not 1");
  }
  if (report.kind !== GLES_PROOF_KIND) {
    errors.push("the GLES Activity report kind is not " + GLES_PROOF_KIND);
  }
  if (report.evidenceBoundary !== GLES_EVIDENCE_BOUNDARY) {
    errors.push(
      "the GLES Activity report evidenceBoundary is not " +
        GLES_EVIDENCE_BOUNDARY,
    );
  }
  if (
    report.accelerationMode !== null &&
    !ACCELERATION_MODES.includes(report.accelerationMode)
  ) {
    errors.push(
      `accelerationMode is ${String(report.accelerationMode)}, expected null, kvm, or tcg-software`,
    );
  }
  if (!["passed", "skipped", "failed"].includes(report.status)) {
    errors.push(`status is ${String(report.status)}, expected passed, skipped, or failed`);
  }
  validateDriverInfo(report.driverInfo, errors);

  const probeStatus = report.probeStatus;
  if (!isInteger(probeStatus)) {
    errors.push(
      `probeStatus is ${String(probeStatus)}, expected integer 1 or unavailable code 2..6`,
    );
    return errors;
  }
  if (probeStatus !== PROBE_READY && !PROBE_UNAVAILABLE_CODES.includes(probeStatus)) {
    errors.push(
      `probeStatus ${probeStatus} is unknown; only 1 or unavailable codes 2..6 are accepted`,
    );
    return errors;
  }

  if (PROBE_UNAVAILABLE_CODES.includes(probeStatus)) {
    if (report.status !== "skipped") {
      errors.push(
        `probeStatus=${probeStatus} is unavailable and must report status=skipped`,
      );
    }
    const expectedReason = UNAVAILABLE_REASONS[probeStatus];
    if (report.reason !== expectedReason) {
      errors.push(
        `probeStatus=${probeStatus} requires reason ${JSON.stringify(expectedReason)}, got ${JSON.stringify(report.reason)}`,
      );
    }
    for (const field of [
      "runStatus",
      "glesChecksum",
      "nonClearPixels",
      "repeatCount",
      "repeatEqual",
      "driverInfo",
    ]) {
      if (report[field] !== null) {
        errors.push(`${field} must be null when probeStatus=${probeStatus}`);
      }
    }
    return errors;
  }

  if (!isInteger(report.runStatus)) {
    if (report.runStatus === null) {
      errors.push("runStatus must be an integer when probeStatus=1");
    } else {
      errors.push(
        `runStatus is ${String(report.runStatus)}, expected 0 or proof failure 7..13`,
      );
    }
    return errors;
  }
  const runStatus = report.runStatus;
  if (runStatus !== RUN_PASS && !RUN_FAILURE_CODES.includes(runStatus)) {
    errors.push(
      `runStatus ${runStatus} is unknown; only 0 or proof failures 7..13 are accepted`,
    );
    return errors;
  }

  if (report.status === "passed") {
    if (runStatus !== 0) {
      errors.push(`status=passed contradicts runStatus=${runStatus}`);
    }
    if (report.reason !== null) {
      errors.push("a passed GLES report must have a null reason");
    }
    validateDecimalChecksum(report.glesChecksum, errors);
    if (typeof report.glesChecksum === "string" && /^[0-9]+$/.test(report.glesChecksum)) {
      if (BigInt(report.glesChecksum) === 0n) {
        errors.push("a passed GLES report requires a nonzero glesChecksum");
      }
    }
    if (!isInteger(report.nonClearPixels) || report.nonClearPixels <= 0) {
      errors.push(
        `nonClearPixels is ${String(report.nonClearPixels)}, expected a positive integer`,
      );
    }
    validateRepeatOutcome(runStatus, report.repeatCount, report.repeatEqual, errors);
    if (!driverIsValid(report.driverInfo)) {
      errors.push(
        "a passed GLES report requires non-empty driverInfo vendor/renderer/version",
      );
    }
    return errors;
  }

  if (report.status === "failed") {
    if (!nonEmptyString(report.reason)) {
      errors.push("a failed GLES report requires a concrete reason");
      return errors;
    }
    if (runStatus >= 7) {
      const expectedReason = PROOF_FAILURE_REASONS[runStatus];
      if (report.reason !== expectedReason) {
        errors.push(
          `runStatus=${runStatus} requires reason ${JSON.stringify(expectedReason)}, got ${JSON.stringify(report.reason)}`,
        );
      }
      for (const field of ["glesChecksum", "nonClearPixels"]) {
        if (report[field] !== null) {
          errors.push(`${field} must be null when runStatus=${runStatus}`);
        }
      }
      validateRepeatOutcome(runStatus, report.repeatCount, report.repeatEqual, errors);
      return errors;
    }

    validateRepeatOutcome(runStatus, report.repeatCount, report.repeatEqual, errors);
    if (report.glesChecksum !== null) {
      validateDecimalChecksum(report.glesChecksum, errors);
    }
    if (
      report.nonClearPixels !== null &&
      (!isInteger(report.nonClearPixels) || report.nonClearPixels < 0)
    ) {
      errors.push(
        `nonClearPixels is ${String(report.nonClearPixels)}, expected a non-negative integer or null`,
      );
    }

    const checksumZero =
      report.glesChecksum === "0" ||
      (typeof report.glesChecksum === "string" &&
        /^[0-9]+$/.test(report.glesChecksum) &&
        BigInt(report.glesChecksum) === 0n);
    const nonClearZero = report.nonClearPixels === 0;
    const driverMissing = report.driverInfo === null;
    const checksumValid =
      typeof report.glesChecksum === "string" &&
      /^[0-9]+$/.test(report.glesChecksum) &&
      BigInt(report.glesChecksum) !== 0n &&
      BigInt(report.glesChecksum) <= MAX_UINT64;
    const nonClearValid =
      isInteger(report.nonClearPixels) && report.nonClearPixels > 0;
    const driverValid = driverIsValid(report.driverInfo);

    if (checksumZero) {
      if (report.reason !== ZERO_CHECKSUM_REASON) {
        errors.push(
          `zero glesChecksum requires reason ${JSON.stringify(ZERO_CHECKSUM_REASON)}`,
        );
      }
    } else if (nonClearZero) {
      if (
        report.reason !== ZERO_NON_CLEAR_REASON &&
        report.reason !==
          `GLES proof failed: non-clear pixel count is ${report.nonClearPixels} (runStatus=0)`
      ) {
        errors.push(`zero nonClearPixels requires an explicit typed zero-count reason`);
      }
    } else if (driverMissing) {
      if (report.reason !== MISSING_DRIVER_REASON) {
        errors.push(
          `missing driverInfo requires reason ${JSON.stringify(MISSING_DRIVER_REASON)}`,
        );
      }
    } else if (checksumValid && nonClearValid && driverValid) {
      errors.push(
        "status=failed contradicts passing checksum, non-clear, and driver fields",
      );
    }
    if (!report.reason.startsWith("GLES proof failed:")) {
      errors.push("a failed GLES report reason must start with GLES proof failed:");
    }
    return errors;
  }

  errors.push(`probeStatus=1 with status=${String(report.status)} is contradictory`);
  return errors;
}

export function parseTaggedGlesReport(logText) {
  const lines = typeof logText === "string" ? logText.split(/\r?\n/) : [];
  const taggedLines = lines.filter((line) =>
    line.includes("MOUI_ANDROID_GLES_PROOF"),
  );
  if (taggedLines.length === 0) {
    return { taggedLineCount: 0, parsed: null, parseError: null };
  }
  if (taggedLines.length !== 1) {
    return {
      taggedLineCount: taggedLines.length,
      parsed: null,
      parseError: `expected exactly one MOUI_ANDROID_GLES_PROOF line, found ${taggedLines.length}`,
    };
  }
  const line = taggedLines[0];
  const tagIndex = line.indexOf("MOUI_ANDROID_GLES_PROOF");
  const start = line.indexOf("{", tagIndex);
  const end = line.lastIndexOf("}");
  if (start < 0 || end < start) {
    return {
      taggedLineCount: 1,
      parsed: null,
      parseError: "tagged GLES logcat line did not contain one JSON object",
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
      parseError: "tagged GLES logcat JSON did not parse: " + error.message,
    };
  }
}

function failedShape(reason, accelerationMode = null) {
  return {
    schemaVersion: 1,
    kind: GLES_PROOF_KIND,
    status: "failed",
    reason,
    probeStatus: null,
    runStatus: null,
    glesChecksum: null,
    nonClearPixels: null,
    repeatCount: null,
    repeatEqual: null,
    driverInfo: null,
    accelerationMode,
    evidenceBoundary: GLES_EVIDENCE_BOUNDARY,
  };
}

export function assembleGlesProofReport({
  mode = "activity",
  reason = "",
  activity,
  activityLogPath = "",
  accelerationMode = null,
}) {
  let report;
  if (mode === "failed") {
    report = failedShape(
      reason && reason.trim()
        ? reason.trim()
        : "GLES proof evidence was not captured",
      accelerationMode,
    );
    return report;
  }
  if (mode === "activity") {
    report = activity;
    if (report === undefined) {
      const logText =
        activityLogPath && existsSync(activityLogPath)
          ? readFileSync(activityLogPath, "utf8")
          : "";
      const parsed = parseTaggedGlesReport(logText);
      if (parsed.taggedLineCount === 0) {
        return failedShape(
          reason && reason.trim()
            ? reason.trim()
            : "the GLES proof Activity emitted no MOUI_ANDROID_GLES_PROOF report line",
          accelerationMode,
        );
      }
      if (parsed.parseError !== null || parsed.parsed === null) {
        return failedShape(
          parsed.parseError ?? "the GLES proof Activity emitted a malformed report",
          accelerationMode,
        );
      }
      report = parsed.parsed;
    }
    if (!isPlainObject(report)) {
      return failedShape(
        "the GLES Activity report is not a JSON object",
        accelerationMode,
      );
    }
    const errors = validateGlesActivityReport(report);
    if (report.status !== "passed" && report.status !== "skipped" && report.status !== "failed") {
      return failedShape(
        `the GLES Activity reported unknown status ${String(report.status)}`,
        report.accelerationMode ?? accelerationMode,
      );
    }
    if (errors.length > 0) {
      const output = { ...report, status: "failed" };
      output.reason =
        typeof report.reason === "string" && report.reason.trim().length > 0
          ? `${report.reason}; ${errors.join("; ")}`
          : errors.join("; ");
      return output;
    }
    return report;
  }
  return failedShape(
    `unknown GLES proof assembly mode ${String(mode)}`,
    accelerationMode,
  );
}

function main() {
  const outputPath = process.argv[2];
  if (!outputPath) {
    console.error("usage: write-gles-proof.mjs <output-json>");
    process.exit(2);
  }
  const accelerationMode =
    process.env.MOUI_ACCELERATION_MODE === undefined ||
    process.env.MOUI_ACCELERATION_MODE === ""
      ? null
      : process.env.MOUI_ACCELERATION_MODE;
  const report = assembleGlesProofReport({
    mode: process.env.MOUI_GLES_MODE ?? "activity",
    reason: process.env.MOUI_GLES_REASON ?? "",
    activityLogPath: process.env.MOUI_GLES_LOG ?? "",
    accelerationMode,
  });
  writeFileSync(outputPath, JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report, null, 2));
  const errors = validateGlesActivityReport(report);
  if (errors.length > 0) {
    console.error("Android GLES proof report is invalid:");
    for (const error of errors) {
      console.error(`  - ${error}`);
    }
  }
  if (errors.length > 0) {
    console.error(
      `Android emulator GLES proof report failed validation (status=${String(report.status)})`,
    );
  } else if (report.status === "passed") {
    console.log(
      `Android emulator software-GLES proof passed: probeStatus=${report.probeStatus} runStatus=${report.runStatus} checksum=${report.glesChecksum} nonClearPixels=${report.nonClearPixels} repeatCount=${report.repeatCount} repeatEqual=${report.repeatEqual} vendor=${report.driverInfo.vendor} renderer=${report.driverInfo.renderer} version=${report.driverInfo.version} boundary=${report.evidenceBoundary}`,
    );
  } else if (report.status === "skipped") {
    console.error(`SKIP: ${report.reason}`);
  } else {
    console.error(`Android emulator GLES proof FAILED: ${report.reason}`);
  }
  process.exit(report.status === "failed" || errors.length > 0 ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
