#!/usr/bin/env node

// Run the Windows D3D12 offscreen proof entry and record honest evidence.
// Missing system DLLs, compiler, or adapters are an explicit SKIP. A malformed
// proof, mismatched checksum, or non-identical repeat is a failure and never a
// fabricated pass. WARP evidence is labeled only when the probe observed it.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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
const outDir = resolve(repoRoot, "artifacts/d3d12-smoke");
const logPath = join(outDir, "d3d12-smoke.log");
const reportPath = join(outDir, "report.json");
const command = ["moon", "run", "tests/d3d12_smoke", "--target", "native"];
const commandText = command.join(" ");
const warpBoundary = "offscreen-warp-not-physical-desktop-L3";
const hardwareBoundary = "offscreen-d3d12-proof-not-physical-desktop-L3";
const notRunBoundary = "offscreen-d3d12-not-run-on-host";
const allowedBoundaries = new Set([
  warpBoundary,
  hardwareBoundary,
  notRunBoundary,
]);
const u64Max = (1n << 64n) - 1n;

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
  "adapter",
  "probe",
  "proof",
  "features",
  "logPath",
  "claims",
];

function detail(error) {
  if (!error) {
    return null;
  }
  return error.code === "ETIMEDOUT"
    ? "D3D12 smoke timed out"
    : error.message ?? String(error.code ?? "process error");
}

function parseU64(value) {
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

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function validateProbe(probe) {
  if (!probe || typeof probe !== "object" || Array.isArray(probe)) {
    return "D3D12 probe report is missing";
  }
  if (probe.adapter !== "warp" && probe.adapter !== "hardware") {
    return `D3D12 probe adapter must be warp or hardware, got ${JSON.stringify(probe.adapter)}`;
  }
  const keys = ["adapter", "deviceName", "vendorDevice", "featureLevel"];
  const actualKeys = Object.keys(probe);
  for (const key of keys) {
    if (!actualKeys.includes(key)) {
      return `D3D12 probe ${key} is missing`;
    }
    if (!nonEmptyString(probe[key])) {
      return `D3D12 probe ${key} is missing`;
    }
  }
  for (const key of actualKeys) {
    if (!keys.includes(key)) {
      return `D3D12 probe has unexpected field ${key}`;
    }
  }
  return null;
}

function validateProof(proof) {
  if (!proof || typeof proof !== "object" || Array.isArray(proof)) {
    return "D3D12 proof report is missing";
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
      return `D3D12 proof ${key} is missing`;
    }
  }
  for (const key of actualKeys) {
    if (!keys.includes(key)) {
      return `D3D12 proof has unexpected field ${key}`;
    }
  }
  if (
    !Number.isInteger(proof.nonClearPixelCount) ||
    proof.nonClearPixelCount <= 0
  ) {
    return "D3D12 proof non_clear pixel count must be a positive integer";
  }
  const first = parseU64(proof.fnv1a64);
  const repeat = parseU64(proof.repeatFnv1a64);
  if (first === null || repeat === null) {
    return "D3D12 proof checksum is not a valid UInt64 decimal string";
  }
  if (first !== repeat) {
    return `D3D12 proof checksum mismatch: ${proof.fnv1a64} != ${proof.repeatFnv1a64}`;
  }
  if (proof.repeatStable !== true) {
    return "D3D12 proof repeat checksum was not stable";
  }
  if (proof.pixelsIdentical !== true) {
    return "D3D12 proof repeat pixels were not byte-identical";
  }
  return null;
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
  if (report.kind !== "moui-sun-d3d12-smoke") {
    return "kind must be moui-sun-d3d12-smoke";
  }
  if (!allowedBoundaries.has(report.evidenceBoundary)) {
    return `evidenceBoundary must be one of ${[...allowedBoundaries].join(", ")}`;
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
  if (
    report.adapter !== null &&
    report.adapter !== "warp" &&
    report.adapter !== "hardware"
  ) {
    return "adapter must be warp, hardware, or null";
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
    if (report.adapter === null || report.probe === null || report.proof === null) {
      return "passed report must include adapter, probe, and proof";
    }
    const probeError = validateProbe(report.probe);
    if (probeError) {
      return probeError;
    }
    if (report.probe.adapter !== report.adapter) {
      return "passed report adapter must match probe adapter";
    }
    const proofError = validateProof(report.proof);
    if (proofError) {
      return proofError;
    }
    const expectedBoundary =
      report.adapter === "warp" ? warpBoundary : hardwareBoundary;
    if (report.evidenceBoundary !== expectedBoundary) {
      return `passed report with adapter ${report.adapter} must use evidenceBoundary ${expectedBoundary}`;
    }
    return validateFeatureSet("D3D12", report.features);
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
      report.adapter !== null ||
      report.probe !== null ||
      report.proof !== null ||
      !Array.isArray(report.features) ||
      report.features.length > 0
    ) {
      return "skipped report must not carry failure, adapter, probe, proof, or feature fields";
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
    if (report.adapter !== report.probe.adapter) {
      return "failed report adapter must match probe adapter when a probe is present";
    }
  }
  if (report.proof !== null) {
    const proofError = validateProof(report.proof);
    if (proofError) {
      return proofError;
    }
  }
  if (
    report.adapter === "warp" &&
    report.evidenceBoundary !== warpBoundary
  ) {
    return `failed WARP report must use evidenceBoundary ${warpBoundary}`;
  }
  if (
    report.adapter === "hardware" &&
    report.evidenceBoundary !== hardwareBoundary
  ) {
    return `failed hardware report must use evidenceBoundary ${hardwareBoundary}`;
  }
  if (
    report.adapter === null &&
    report.evidenceBoundary !== notRunBoundary
  ) {
    return `failed report without an observed adapter must use evidenceBoundary ${notRunBoundary}`;
  }
  return validateFeatureEntries("D3D12", report.features);
}

function singleMatch(output, pattern) {
  const matches = [...output.matchAll(pattern)];
  return {
    count: matches.length,
    value: matches.length === 1 ? matches[0][1]?.trim() ?? "" : null,
  };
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
  const passCount = [...output.matchAll(/^MoUI D3D12 proof passed$/gm)].length;
  const adapterLine = singleMatch(
    output,
    /^MoUI D3D12 probe: adapter=(.+)$/gm,
  );
  const deviceNameLine = singleMatch(
    output,
    /^MoUI D3D12 probe: device_name=(.+)$/gm,
  );
  const vendorDeviceLine = singleMatch(
    output,
    /^MoUI D3D12 probe: vendor_device=(.+)$/gm,
  );
  const featureLevelLine = singleMatch(
    output,
    /^MoUI D3D12 probe: feature_level=(.+)$/gm,
  );
  const nonClearLine = singleMatch(
    output,
    /^MoUI D3D12 proof: non_clear=(\d+)$/gm,
  );
  const hashALine = singleMatch(
    output,
    /^MoUI D3D12 proof: fnv1a64_a=(\d+)$/gm,
  );
  const hashBLine = singleMatch(
    output,
    /^MoUI D3D12 proof: fnv1a64_b=(\d+)$/gm,
  );
  const pixelsIdenticalLine = singleMatch(
    output,
    /^MoUI D3D12 proof: repeat_bytes_identical=(true|false)$/gm,
  );
  const featureOutput = parseGpuFeatureLines(output, "D3D12");

  const probeLineCounts = [
    adapterLine.count,
    deviceNameLine.count,
    vendorDeviceLine.count,
    featureLevelLine.count,
  ];
  const proofLineCounts = [
    nonClearLine.count,
    hashALine.count,
    hashBLine.count,
    pixelsIdenticalLine.count,
  ];

  let probe = null;
  if (probeLineCounts.every(count => count === 1)) {
    probe = {
      adapter: adapterLine.value,
      deviceName: deviceNameLine.value,
      vendorDevice: vendorDeviceLine.value,
      featureLevel: featureLevelLine.value,
    };
  }

  let proof = null;
  if (proofLineCounts.every(count => count === 1)) {
    proof = {
      nonClearPixelCount: Number(nonClearLine.value),
      fnv1a64: hashALine.value,
      repeatFnv1a64: hashBLine.value,
      repeatStable: hashALine.value === hashBLine.value,
      pixelsIdentical: pixelsIdenticalLine.value === "true",
    };
  }

  const timedOut = run.error?.code === "ETIMEDOUT";
  const processFailed = Boolean(run.error) || run.status !== 0;
  const anyProbeLines = probeLineCounts.some(count => count > 0);
  const anyProofLines = proofLineCounts.some(count => count > 0);

  let status = "failed";
  let failureReason = null;
  if (processFailed || failReason) {
    status = "failed";
    failureReason =
      failReason ?? detail(run.error) ?? `D3D12 smoke exited with ${run.status}`;
  } else if (skipMarker || passCount > 0) {
    if (
      skipMarker &&
      (passCount > 0 ||
        anyProbeLines ||
        anyProofLines ||
        featureOutput.features.length > 0 ||
        featureOutput.errors.length > 0)
    ) {
      status = "failed";
      failureReason =
        "D3D12 smoke printed SKIP alongside probe, proof, feature, or pass markers";
    } else if (skipMarker) {
      if (!skipReason) {
        status = "failed";
        failureReason = "D3D12 smoke printed SKIP without a reason";
      } else {
        status = "skipped";
      }
    } else {
      const malformedReasons = [];
      if (passCount !== 1) {
        malformedReasons.push(
          passCount === 0
            ? "D3D12 proof pass marker was missing"
            : "D3D12 smoke printed duplicate pass markers",
        );
      }
      for (const count of probeLineCounts) {
        if (count !== 1) {
          malformedReasons.push(
            count === 0
              ? "D3D12 probe report line was missing"
              : "D3D12 smoke printed duplicate probe report lines",
          );
          break;
        }
      }
      if (probe === null && malformedReasons.length === 0) {
        malformedReasons.push("D3D12 probe report was malformed");
      } else if (probe !== null) {
        const probeError = validateProbe(probe);
        if (probeError) {
          malformedReasons.push(probeError);
        }
      }
      for (const count of proofLineCounts) {
        if (count !== 1) {
          malformedReasons.push(
            count === 0
              ? "D3D12 proof output line was missing"
              : "D3D12 smoke printed duplicate proof output lines",
          );
          break;
        }
      }
      if (proof === null && malformedReasons.length === 0) {
        malformedReasons.push("D3D12 proof output was malformed");
      } else if (proof !== null) {
        const proofError = validateProof(proof);
        if (proofError) {
          malformedReasons.push(proofError);
        }
      }
      malformedReasons.push(...featureOutput.errors);
      const featureError = validateFeatureSet(
        "D3D12",
        featureOutput.features,
      );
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
    failureReason = failReason ?? "D3D12 smoke produced neither SKIP nor proof";
  }

  const observedAdapter =
    status === "skipped" ? null : probe?.adapter ?? null;
  const evidenceBoundary =
    status === "skipped"
      ? notRunBoundary
      : observedAdapter === "warp"
        ? warpBoundary
        : observedAdapter === "hardware"
          ? hardwareBoundary
          : status === "passed"
            ? hardwareBoundary
            : notRunBoundary;

  const report = {
    schemaVersion: 1,
    kind: "moui-sun-d3d12-smoke",
    evidenceBoundary,
    status,
    command: commandText,
    exitCode: run.status,
    signal: run.signal,
    timedOut,
    skipReason: skipReason ?? null,
    failureReason: status === "failed" ? failureReason ?? "D3D12 smoke failed" : null,
    adapter: observedAdapter,
    probe: status === "skipped" ? null : probe,
    proof: status === "skipped" ? null : proof,
    features: status === "skipped" ? [] : featureOutput.features,
    logPath,
    claims: { ...gpuSmokeScopeClaims },
  };

  if (status === "failed" && report.skipReason !== null) {
    // Preserve the observed skip line for diagnosis while keeping failure explicit.
    report.skipReason = null;
  }

  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  const serialized = JSON.parse(readFileSync(reportPath, "utf8"));
  const validationError = validateReport(serialized);
  let exitCode = status === "failed" ? 1 : 0;
  if (validationError) {
    const invalidReport = {
      schemaVersion: 1,
      kind: "moui-sun-d3d12-smoke",
      evidenceBoundary: notRunBoundary,
      status: "failed",
      command: commandText,
      exitCode: run.status,
      signal: run.signal,
      timedOut,
      skipReason: null,
      failureReason: `D3D12 smoke report validation failed: ${validationError}`,
      adapter: null,
      probe: null,
      proof: null,
      features: [],
      logPath,
      claims: { ...gpuSmokeScopeClaims },
    };
    writeFileSync(reportPath, `${JSON.stringify(invalidReport, null, 2)}\n`);
    process.stderr.write(
      `D3D12 smoke: malformed report (${validationError})\n`,
    );
    exitCode = 1;
  } else {
    console.log(`D3D12 smoke report: ${reportPath}`);
    if (serialized.status === "skipped") {
      console.log(`SKIP: ${serialized.skipReason}`);
      console.log(
        `::warning title=D3D12 smoke skipped::${serialized.skipReason}; see ${serialized.logPath}`,
      );
    } else if (serialized.status === "failed") {
      console.error(`D3D12 smoke: failed (${serialized.failureReason})`);
    } else {
      console.log(
        `D3D12 smoke: passed adapter=${serialized.adapter} device=${serialized.probe.deviceName} fnv1a64=${serialized.proof.fnv1a64} non_clear=${serialized.proof.nonClearPixelCount} features=${serialized.features.length}`,
      );
      console.log(
        `D3D12 smoke evidence boundary: ${serialized.evidenceBoundary}`,
      );
    }
  }
  return exitCode;
}

export {
  allowedBoundaries,
  hardwareBoundary,
  notRunBoundary,
  reportKeys,
  reportPath,
  validateProof,
  validateProbe,
  validateReport,
  warpBoundary,
};

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runSmoke());
}
