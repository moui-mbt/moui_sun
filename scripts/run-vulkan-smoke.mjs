#!/usr/bin/env node

// Run the native Vulkan proof entry and record honest evidence.
// A host without a loader/device is reported as skipped with its explicit
// reason; a failure or an unexplained zero exit is never reported as passed.
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  gpuSmokeScopeClaims,
  parseGpuFeatureLines,
  validateFeatureEntries,
  validateFeatureSet,
  validateSmokeClaims,
} from "./lib/gpu-smoke-features.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = resolve(repoRoot, "artifacts/vulkan-smoke");
const logPath = join(outDir, "vulkan-smoke.log");
const reportPath = join(outDir, "report.json");
const offscreenBoundary = "offscreen-vulkan-proof-not-physical-desktop-L3";
const notRunBoundary = "offscreen-vulkan-not-run-on-host";
const allowedBoundaries = new Set([offscreenBoundary, notRunBoundary]);
const command = ["moon", "run", "tests/vulkan_smoke", "--target", "native"];
const commandText = command.join(" ");

const reportKeys = [
  "schemaVersion",
  "kind",
  "evidenceBoundary",
  "status",
  "command",
  "exitCode",
  "signal",
  "timedOut",
  "skipReason",
  "failureReason",
  "probe",
  "proof",
  "features",
  "logPath",
  "claims",
];

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function validateProbe(probe) {
  if (!probe || typeof probe !== "object" || Array.isArray(probe)) {
    return "Vulkan probe report is missing";
  }
  const keys = ["deviceName", "driverVersion", "apiVersion", "deviceType"];
  const actualKeys = Object.keys(probe);
  for (const key of keys) {
    if (!actualKeys.includes(key)) {
      return `Vulkan probe ${key} is missing`;
    }
    if (!nonEmptyString(probe[key])) {
      return `Vulkan probe ${key} is missing`;
    }
  }
  for (const key of actualKeys) {
    if (!keys.includes(key)) {
      return `Vulkan probe has unexpected field ${key}`;
    }
  }
  return null;
}

function validateProof(proof) {
  if (!proof || typeof proof !== "object" || Array.isArray(proof)) {
    return "Vulkan proof report is missing";
  }
  const keys = [
    "nonClearPixelCount",
    "fnv1a64",
    "repeatFnv1a64",
    "repeatStable",
    "pixelsIdentical",
  ];
  const actualKeys = Object.keys(proof);
  for (const key of keys) {
    if (!actualKeys.includes(key)) {
      return `Vulkan proof ${key} is missing`;
    }
  }
  for (const key of actualKeys) {
    if (!keys.includes(key)) {
      return `Vulkan proof has unexpected field ${key}`;
    }
  }
  if (
    !Number.isInteger(proof.nonClearPixelCount) ||
    proof.nonClearPixelCount <= 0
  ) {
    return "Vulkan proof non_clear pixel count must be a positive integer";
  }
  const first = parseU64Value(proof.fnv1a64);
  const repeat = parseU64Value(proof.repeatFnv1a64);
  if (first === null || repeat === null) {
    return "Vulkan proof checksum is not a valid UInt64 decimal string";
  }
  if (first !== repeat) {
    return `Vulkan proof checksum mismatch: ${proof.fnv1a64} != ${proof.repeatFnv1a64}`;
  }
  if (proof.repeatStable !== true) {
    return "Vulkan proof repeat checksum was not stable";
  }
  if (proof.pixelsIdentical !== true) {
    return "Vulkan proof repeat pixels were not byte-identical";
  }
  return null;
}

const u64Max = (1n << 64n) - 1n;

function parseU64Value(value) {
  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    return null;
  }
  let parsed;
  try {
    parsed = BigInt(value);
  } catch {
    return null;
  }
  if (parsed < 0n || parsed > u64Max) {
    return null;
  }
  return parsed.toString();
}

function validateReport(report) {
  if (!report || typeof report !== "object" || Array.isArray(report)) {
    return "report is not a JSON object";
  }
  const actualKeys = Object.keys(report);
  for (const key of reportKeys) {
    if (!actualKeys.includes(key)) {
      return `report is missing ${key}`;
    }
  }
  for (const key of actualKeys) {
    if (!reportKeys.includes(key)) {
      return `report has unexpected field ${key}`;
    }
  }
  if (report.schemaVersion !== 1) {
    return "schemaVersion must be 1";
  }
  if (report.kind !== "moui-sun-vulkan-smoke") {
    return "kind must be moui-sun-vulkan-smoke";
  }
  if (!allowedBoundaries.has(report.evidenceBoundary)) {
    return `evidenceBoundary must be one of ${[...allowedBoundaries].join(" or ")}`;
  }
  if (!["passed", "skipped", "failed"].includes(report.status)) {
    return "status must be passed, skipped, or failed";
  }
  if (report.command !== commandText) {
    return `command must be ${JSON.stringify(commandText)}`;
  }
  if (!Number.isInteger(report.exitCode ?? null) && report.exitCode !== null) {
    return "exitCode must be an integer or null";
  }
  if (report.signal !== null && typeof report.signal !== "string") {
    return "signal must be a string or null";
  }
  if (typeof report.timedOut !== "boolean") {
    return "timedOut must be boolean";
  }
  if (report.timedOut && report.exitCode === 0) {
    return "timedOut report cannot have exitCode 0";
  }
  if (!nonEmptyString(report.logPath) || !existsSync(report.logPath)) {
    return "logPath must reference an existing log file";
  }
  if (report.skipReason !== null && typeof report.skipReason !== "string") {
    return "skipReason must be string or null";
  }
  if (
    report.failureReason !== null &&
    typeof report.failureReason !== "string"
  ) {
    return "failureReason must be string or null";
  }
  const claimError = validateSmokeClaims(report);
  if (claimError) {
    return claimError;
  }
  if (report.status === "passed") {
    if (report.exitCode !== 0 || report.timedOut) {
      return "passed report must have exitCode 0 and timedOut false";
    }
    if (report.skipReason !== null || report.failureReason !== null) {
      return "passed report cannot carry skip or failure reasons";
    }
    if (report.evidenceBoundary !== offscreenBoundary) {
      return `passed report must use evidenceBoundary ${offscreenBoundary}`;
    }
    const probeError = validateProbe(report.probe);
    if (probeError) {
      return probeError;
    }
    const proofError = validateProof(report.proof);
    if (proofError) {
      return proofError;
    }
    return validateFeatureSet("Vulkan", report.features);
  }
  if (report.status === "skipped") {
    if (report.exitCode !== 0 || report.timedOut) {
      return "skipped report must have exitCode 0 and timedOut false";
    }
    if (!nonEmptyString(report.skipReason)) {
      return "skipped report must include an explicit non-empty skipReason";
    }
    if (
      report.failureReason !== null ||
      report.probe !== null ||
      report.proof !== null ||
      !Array.isArray(report.features) ||
      report.features.length > 0
    ) {
      return "skipped report must not carry failure, probe, proof, or feature fields";
    }
    if (report.evidenceBoundary !== notRunBoundary) {
      return `skipped report must use evidenceBoundary ${notRunBoundary}`;
    }
    return null;
  }
  if (!nonEmptyString(report.failureReason)) {
    return "failed report must include a non-empty failureReason";
  }
  if (report.skipReason !== null) {
    return "failed report must not carry a skipReason field value";
  }
  if (report.probe !== null) {
    const probeError = validateProbe(report.probe);
    if (probeError) {
      return probeError;
    }
  }
  if (report.proof !== null) {
    const proofError = validateProof(report.proof);
    if (proofError) {
      return proofError;
    }
  }
  return validateFeatureEntries("Vulkan", report.features);
}

function singleMatch(output, pattern) {
  const matches = [...output.matchAll(pattern)];
  return {
    count: matches.length,
    value: matches.length === 1 ? matches[0][1]?.trim() ?? "" : null,
  };
}

function failureDetail(error) {
  if (!error) {
    return null;
  }
  return error.code === "ETIMEDOUT"
    ? "Vulkan smoke timed out"
    : error.message ?? String(error.code ?? "process error");
}

function runSmoke(env = process.env) {
  mkdirSync(outDir, { recursive: true });
  const run = spawnSync(command[0], command.slice(1), {
    cwd: repoRoot,
    encoding: "utf8",
    timeout: 180_000,
    maxBuffer: 32 * 1024 * 1024,
    env: {
      ...env,
      MOUI_PDFIUM_DISABLE_PREBUILD_PDFIUM: "1",
    },
  });

  const output = `${run.stdout ?? ""}${run.stderr ?? ""}`;
  writeFileSync(logPath, output);
  process.stdout.write(output);

  const skipMarker = output.match(/^SKIP:\s*(.*)$/m);
  const skipReason = skipMarker?.[1]?.trim() || null;
  const failMarker = output.match(/^FAIL:\s*(.+)$/m);
  const failReason = failMarker?.[1]?.trim() ?? null;
  const timedOut = run.error?.code === "ETIMEDOUT";
  const processFailed = Boolean(run.error) || run.status !== 0;
  const featureOutput = parseGpuFeatureLines(output, "Vulkan");

  const passCount = [...output.matchAll(/^MoUI Vulkan proof passed$/gm)].length;
  const probeLine = singleMatch(output, /^MoUI Vulkan probe: (.+)$/gm);
  const nonClearLine = singleMatch(
    output,
    /^MoUI Vulkan proof: non_clear=(\d+)$/gm,
  );
  const hashALine = singleMatch(
    output,
    /^MoUI Vulkan proof: fnv1a64_a=(\d+)$/gm,
  );
  const hashBLine = singleMatch(
    output,
    /^MoUI Vulkan proof: fnv1a64_b=(\d+)$/gm,
  );
  const pixelsIdenticalLine = singleMatch(
    output,
    /^MoUI Vulkan proof: pixels_identical=(true|false)$/gm,
  );

  let probeReport = null;
  if (probeLine.count === 1) {
    const parts = probeLine.value.match(
      /^device=(.*?) driver=(.*?) api=(.*?) type=(.*)$/,
    );
    if (parts) {
      probeReport = {
        deviceName: parts[1].trim(),
        driverVersion: parts[2].trim(),
        apiVersion: parts[3].trim(),
        deviceType: parts[4].trim(),
      };
    }
  }

  const proofReport =
    nonClearLine.count === 1 &&
    hashALine.count === 1 &&
    hashBLine.count === 1 &&
    pixelsIdenticalLine.count === 1
      ? {
          nonClearPixelCount: Number(nonClearLine.value),
          fnv1a64: hashALine.value,
          repeatFnv1a64: hashBLine.value,
          repeatStable: hashALine.value === hashBLine.value,
          pixelsIdentical: pixelsIdenticalLine.value === "true",
        }
      : null;

  const anyRuntimeOutput =
    passCount > 0 ||
    probeLine.count > 0 ||
    nonClearLine.count > 0 ||
    hashALine.count > 0 ||
    hashBLine.count > 0 ||
    pixelsIdenticalLine.count > 0;

  let status = "failed";
  let failureReason = failReason;
  if (processFailed || failReason) {
    status = "failed";
    failureReason =
      failReason ??
      failureDetail(run.error) ??
      `Vulkan smoke exited with ${run.status}`;
  } else if (skipMarker || passCount > 0) {
    if (
      skipMarker &&
      (anyRuntimeOutput ||
        featureOutput.features.length > 0 ||
        featureOutput.errors.length > 0)
    ) {
      status = "failed";
      failureReason =
        "Vulkan smoke printed SKIP alongside probe, proof, pass, or feature markers";
    } else if (skipMarker) {
      if (!skipReason) {
        status = "failed";
        failureReason = "Vulkan smoke printed SKIP without a reason";
      } else {
        status = "skipped";
      }
    } else {
      const malformedReasons = [];
      if (passCount !== 1) {
        malformedReasons.push("Vulkan smoke printed duplicate proof pass markers");
      }
      if (probeLine.count !== 1) {
        malformedReasons.push(
          probeLine.count === 0
            ? "Vulkan probe report line was missing"
            : "Vulkan smoke printed duplicate probe report lines",
        );
      } else if (probeReport === null) {
        malformedReasons.push("Vulkan probe report was malformed");
      } else {
        const probeError = validateProbe(probeReport);
        if (probeError) {
          malformedReasons.push(probeError);
        }
      }
      const proofLineCounts = [
        nonClearLine.count,
        hashALine.count,
        hashBLine.count,
        pixelsIdenticalLine.count,
      ];
      for (const count of proofLineCounts) {
        if (count !== 1) {
          malformedReasons.push(
            count === 0
              ? "Vulkan proof output line was missing"
              : "Vulkan smoke printed duplicate proof output lines",
          );
          break;
        }
      }
      if (proofReport === null && malformedReasons.length === 0) {
        malformedReasons.push("Vulkan proof output was malformed");
      } else if (proofReport !== null) {
        const proofError = validateProof(proofReport);
        if (proofError) {
          malformedReasons.push(proofError);
        }
      }
      malformedReasons.push(...featureOutput.errors);
      const featureError = validateFeatureSet("Vulkan", featureOutput.features);
      if (featureError) {
        malformedReasons.push(featureError);
      }
      if (malformedReasons.length > 0) {
        status = "failed";
        failureReason = malformedReasons.join("; ");
      } else {
        status = "passed";
      }
    }
  } else {
    status = "failed";
    failureReason = "Vulkan smoke produced neither a SKIP nor a passing proof";
  }

  const report = {
    schemaVersion: 1,
    kind: "moui-sun-vulkan-smoke",
    evidenceBoundary: status === "skipped" ? notRunBoundary : offscreenBoundary,
    status,
    command: commandText,
    exitCode: run.status,
    signal: run.signal,
    timedOut,
    skipReason: skipReason ?? null,
    failureReason: status === "failed" ? failureReason ?? "Vulkan smoke failed" : null,
    probe: status === "skipped" ? null : probeReport,
    proof: status === "skipped" ? null : proofReport,
    features: status === "skipped" ? [] : featureOutput.features,
    logPath,
    claims: { ...gpuSmokeScopeClaims },
  };

  if (status === "failed" && report.skipReason !== null) {
    report.skipReason = null;
  }

  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  const serialized = JSON.parse(readFileSync(reportPath, "utf8"));
  const validationError = validateReport(serialized);
  let exitCode = status === "failed" ? 1 : 0;
  if (validationError) {
    const invalidReport = {
      schemaVersion: 1,
      kind: "moui-sun-vulkan-smoke",
      evidenceBoundary: notRunBoundary,
      status: "failed",
      command: commandText,
      exitCode: run.status,
      signal: run.signal,
      timedOut,
      skipReason: null,
      failureReason: `Vulkan smoke report validation failed: ${validationError}`,
      probe: null,
      proof: null,
      features: [],
      logPath,
      claims: { ...gpuSmokeScopeClaims },
    };
    writeFileSync(reportPath, `${JSON.stringify(invalidReport, null, 2)}\n`);
    process.stderr.write(`Vulkan smoke: malformed report (${validationError})\n`);
    exitCode = 1;
  } else {
    console.log(`Vulkan smoke report: ${reportPath}`);
    if (serialized.status === "skipped") {
      console.log(`SKIP: ${serialized.skipReason}`);
      console.log(
        `::warning title=Vulkan smoke skipped::${serialized.skipReason}; see ${serialized.logPath}`,
      );
    } else if (serialized.status === "failed") {
      console.error(`Vulkan smoke: failed (${serialized.failureReason})`);
    } else {
      console.log(
        `Vulkan smoke: passed device=${serialized.probe.deviceName} fnv1a64=${serialized.proof.fnv1a64} non_clear=${serialized.proof.nonClearPixelCount} features=${serialized.features.length}`,
      );
      console.log(`Vulkan smoke evidence boundary: ${serialized.evidenceBoundary}`);
    }
  }
  return exitCode;
}

export {
  allowedBoundaries,
  notRunBoundary,
  offscreenBoundary,
  reportKeys,
  reportPath,
  runSmoke,
  validateProbe,
  validateProof,
  validateReport,
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(runSmoke());
}
