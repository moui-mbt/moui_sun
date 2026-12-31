#!/usr/bin/env node

// Run the native GLES proof entry and record honest offscreen evidence.
// A host without a system EGL loader/display is an explicit SKIP; a failure,
// malformed proof, or checksum mismatch is never reported as passed, and the
// serialized report is re-read and validated before the script exits.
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
const outDir = resolve(repoRoot, "artifacts/gles-smoke");
const logPath = join(outDir, "gles-smoke.log");
const reportPath = join(outDir, "report.json");
const command = ["moon", "run", "tests/gles_smoke", "--target", "native"];
const commandText = command.join(" ");
const defaultBoundary = "offscreen-gles-not-physical-desktop-L3";
const androidHostSimBoundary = "offscreen-gles-android-host-sim";
const notRunBoundary = "offscreen-gles-not-run-on-host";
const allowedBoundaries = new Set([
  defaultBoundary,
  androidHostSimBoundary,
  notRunBoundary,
]);
const passedBoundaries = new Set([defaultBoundary, androidHostSimBoundary]);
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
    ? "GLES smoke timed out"
    : error.message ?? String(error.code ?? "process error");
}

function parseU64(value) {
  if (!/^\d+$/.test(value)) {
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
    return "GLES probe report is missing";
  }
  const keys = ["vendor", "renderer", "version", "api"];
  const actualKeys = Object.keys(probe);
  for (const key of keys) {
    if (!actualKeys.includes(key)) {
      return `GLES probe ${key} is missing`;
    }
    if (!nonEmptyString(probe[key])) {
      return `GLES probe ${key} is missing`;
    }
  }
  for (const key of actualKeys) {
    if (!keys.includes(key)) {
      return `GLES probe has unexpected field ${key}`;
    }
  }
  if (probe.api !== "GLES2") {
    return `GLES probe api must be GLES2, got ${JSON.stringify(probe.api)}`;
  }
  return null;
}

function validateProof(proof) {
  if (!proof || typeof proof !== "object" || Array.isArray(proof)) {
    return "GLES proof report is missing";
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
      return `GLES proof ${key} is missing`;
    }
  }
  for (const key of actualKeys) {
    if (!keys.includes(key)) {
      return `GLES proof has unexpected field ${key}`;
    }
  }
  if (
    !Number.isInteger(proof.nonClearPixelCount) ||
    proof.nonClearPixelCount <= 0
  ) {
    return "GLES proof non_clear pixel count must be a positive integer";
  }
  const first = parseU64(proof.fnv1a64);
  const repeat = parseU64(proof.repeatFnv1a64);
  if (first === null || repeat === null) {
    return "GLES proof checksum is not a valid UInt64 decimal string";
  }
  if (first !== repeat) {
    return `GLES proof checksum mismatch: ${proof.fnv1a64} != ${proof.repeatFnv1a64}`;
  }
  if (proof.repeatStable !== true) {
    return "GLES proof repeat checksum was not stable";
  }
  if (proof.pixelsIdentical !== true) {
    return "GLES proof repeat pixels were not byte-identical";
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
  if (report.kind !== "moui-sun-gles-smoke") {
    return "kind must be moui-sun-gles-smoke";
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
  if (
    report.skipReason !== null &&
    typeof report.skipReason !== "string"
  ) {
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
    if (!passedBoundaries.has(report.evidenceBoundary)) {
      return `passed report must use evidenceBoundary ${defaultBoundary} or ${androidHostSimBoundary}`;
    }
    const probeError = validateProbe(report.probe);
    if (probeError) {
      return probeError;
    }
    const proofError = validateProof(report.proof);
    if (proofError) {
      return proofError;
    }
    return validateFeatureSet("GLES", report.features);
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
  return validateFeatureEntries("GLES", report.features);
}

function runSmoke(env = process.env) {
  mkdirSync(outDir, { recursive: true });
  const requestedBoundary = env.MOUI_GLES_EVIDENCE_BOUNDARY ?? defaultBoundary;
  const boundaryAllowed = allowedBoundaries.has(requestedBoundary);
  const evidenceBoundary = boundaryAllowed ? requestedBoundary : defaultBoundary;
  const boundaryFailure = boundaryAllowed
    ? null
    : `MOUI_GLES_EVIDENCE_BOUNDARY must be ${[...allowedBoundaries].join(" or ")}, got ${JSON.stringify(requestedBoundary)}`;
  const eglPlatform = env.EGL_PLATFORM ?? "surfaceless";
  const alwaysSoftware = env.LIBGL_ALWAYS_SOFTWARE ?? "1";

  const run = spawnSync(command[0], command.slice(1), {
    cwd: repoRoot,
    encoding: "utf8",
    timeout: 180_000,
    maxBuffer: 32 * 1024 * 1024,
    env: {
      ...env,
      MOUI_PDFIUM_DISABLE_PREBUILD_PDFIUM: "1",
      // Headless Linux CI has Mesa's system EGL/GLES drivers but no X11 or
      // Wayland server. Selecting the surfaceless platform and the llvmpipe
      // software rasterizer keeps the proof offscreen and never a physical
      // desktop proof; the probe reports the actual driver/renderer string.
      EGL_PLATFORM: eglPlatform,
      LIBGL_ALWAYS_SOFTWARE: alwaysSoftware,
    },
  });

  const output = `${run.stdout ?? ""}${run.stderr ?? ""}`;
  writeFileSync(logPath, output);
  process.stdout.write(output);

  const skipMarker = output.match(/^SKIP:\s*(.*)$/m);
  const skipReason = skipMarker?.[1]?.trim() || null;
  const failMarker = output.match(/^FAIL:\s*(.+)$/m);
  const failReason = failMarker?.[1]?.trim() ?? null;
  const passCount = [...output.matchAll(/^MoUI GLES proof passed$/gm)].length;
  const timedOut = run.error?.code === "ETIMEDOUT";
  const processFailed = Boolean(run.error) || run.status !== 0;
  const probeMatches = [
    ...output.matchAll(
      /^MoUI GLES probe: vendor=(.+?) renderer=(.+?) version=(.+?) api=(.+)$/gm,
    ),
  ];
  const nonClearMatches = [
    ...output.matchAll(/^MoUI GLES proof: non_clear=(\d+)$/gm),
  ];
  const hashAMatches = [
    ...output.matchAll(/^MoUI GLES proof: fnv1a64_a=(\d+)$/gm),
  ];
  const hashBMatches = [
    ...output.matchAll(/^MoUI GLES proof: fnv1a64_b=(\d+)$/gm),
  ];
  const pixelsIdenticalMarkers = [
    ...output.matchAll(/^MoUI GLES proof: pixels_identical=(true|false)$/gm),
  ];
  const featureOutput = parseGpuFeatureLines(output, "GLES");

  let probe = null;
  if (probeMatches.length === 1) {
    const match = probeMatches[0];
    probe = {
      vendor: match[1].trim(),
      renderer: match[2].trim(),
      version: match[3].trim(),
      api: match[4].trim(),
    };
  }

  let proof = null;
  if (
    nonClearMatches.length === 1 &&
    hashAMatches.length === 1 &&
    hashBMatches.length === 1 &&
    pixelsIdenticalMarkers.length === 1
  ) {
    proof = {
      nonClearPixelCount: Number(nonClearMatches[0][1]),
      fnv1a64: hashAMatches[0][1],
      repeatFnv1a64: hashBMatches[0][1],
      repeatStable: hashAMatches[0][1] === hashBMatches[0][1],
      pixelsIdentical: pixelsIdenticalMarkers[0][1] === "true",
    };
  }

  let status;
  let failureReason = null;
  if (boundaryFailure) {
    status = "failed";
    failureReason = boundaryFailure;
  } else if (processFailed || failReason) {
    status = "failed";
    failureReason =
      failReason ?? detail(run.error) ?? `GLES smoke exited with ${run.status}`;
  } else if (skipMarker || passCount > 0) {
    if (skipMarker && passCount > 0) {
      status = "failed";
      failureReason = "GLES smoke printed both SKIP and a passing proof marker";
    } else if (skipMarker) {
      if (!skipReason) {
        status = "failed";
        failureReason = "GLES smoke printed SKIP without a reason";
      } else if (
        probe !== null ||
        proof !== null ||
        probeMatches.length > 0 ||
        pixelsIdenticalMarkers.length > 0 ||
        featureOutput.features.length > 0 ||
        featureOutput.errors.length > 0
      ) {
        status = "failed";
        failureReason =
          "GLES smoke printed SKIP alongside probe, proof, or feature fields";
      } else {
        status = "skipped";
      }
    } else {
      const malformedReasons = [];
      if (passCount !== 1) {
        malformedReasons.push("GLES smoke printed duplicate proof pass markers");
      }
      if (probeMatches.length !== 1) {
        malformedReasons.push(
          probeMatches.length === 0
            ? "GLES probe report line was missing"
            : "GLES smoke printed duplicate probe report lines",
        );
      } else {
        const probeError = validateProbe(probe);
        if (probeError) {
          malformedReasons.push(probeError);
        }
      }
      if (!proof) {
        malformedReasons.push(
          "GLES proof output was malformed or did not print non_clear and both repeat checksum lines",
        );
      } else {
        const proofError = validateProof(proof);
        if (proofError) {
          malformedReasons.push(proofError);
        }
      }
      malformedReasons.push(...featureOutput.errors);
      const featureError = validateFeatureSet("GLES", featureOutput.features);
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
  } else if (failReason) {
    status = "failed";
    failureReason = failReason;
  } else {
    status = "failed";
    failureReason = "GLES smoke produced neither a SKIP nor a passing proof";
  }

  const report = {
    schemaVersion: 1,
    kind: "moui-sun-gles-smoke",
    evidenceBoundary: status === "skipped" ? notRunBoundary : evidenceBoundary,
    status,
    command: commandText,
    exitCode: run.status,
    signal: run.signal,
    timedOut,
    skipReason: status === "skipped" ? skipReason : null,
    failureReason:
      status === "failed" ? failureReason ?? "GLES smoke failed" : null,
    probe: status === "skipped" ? null : probe,
    proof: status === "skipped" ? null : proof,
    features: status === "skipped" ? [] : featureOutput.features,
    logPath,
    claims: { ...gpuSmokeScopeClaims },
  };

  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  const serialized = JSON.parse(readFileSync(reportPath, "utf8"));
  const validationError = validateReport(serialized);
  let exitCode = status === "failed" ? 1 : 0;
  if (validationError) {
    const invalidReport = {
      schemaVersion: 1,
      kind: "moui-sun-gles-smoke",
      evidenceBoundary: notRunBoundary,
      status: "failed",
      command: commandText,
      exitCode: run.status,
      signal: run.signal,
      timedOut,
      skipReason: null,
      failureReason: `GLES smoke report validation failed: ${validationError}`,
      probe: null,
      proof: null,
      features: [],
      logPath,
      claims: { ...gpuSmokeScopeClaims },
    };
    writeFileSync(reportPath, `${JSON.stringify(invalidReport, null, 2)}\n`);
    process.stderr.write(`GLES smoke: malformed report (${validationError})\n`);
    exitCode = 1;
  } else {
    console.log(`GLES smoke report: ${reportPath}`);
    if (serialized.status === "skipped") {
      console.log(`SKIP: ${serialized.skipReason}`);
      console.log(
        `::warning title=GLES smoke skipped::${serialized.skipReason}; see ${serialized.logPath}`,
      );
    } else if (serialized.status === "failed") {
      console.error(`GLES smoke: failed (${serialized.failureReason})`);
    } else {
      console.log(
        `GLES smoke: passed renderer=${serialized.probe.renderer} fnv1a64=${serialized.proof.fnv1a64} non_clear=${serialized.proof.nonClearPixelCount} features=${serialized.features.length}`,
      );
      console.log(`GLES smoke evidence boundary: ${serialized.evidenceBoundary}`);
    }
  }
  return exitCode;
}

export {
  allowedBoundaries,
  androidHostSimBoundary,
  defaultBoundary,
  notRunBoundary,
  reportKeys,
  reportPath,
  validateProof,
  validateProbe,
  validateReport,
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(runSmoke());
}
