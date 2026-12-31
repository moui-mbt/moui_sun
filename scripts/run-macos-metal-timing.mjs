#!/usr/bin/env node

// Run the bounded macOS Metal GPU-command timing probe twice in independent
// artifact directories, validate both reports, and require matching boundary,
// device identity, scene set, and correctness hashes. Timing values are
// measured independently and need not match. An explicit validated SKIP with
// an exact stage/reason keeps the job green only when both runs agree; crashes,
// failed reports, timeouts, and validator failures fail closed.
import { createHash } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  METAL_EVIDENCE_BOUNDARY,
  METAL_PRESENT_STATUS,
  validateMetalTimingPair,
  validateMetalTimingReport,
} from "./gpu-timing/validate-metal-report.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD_TIMEOUT_MS = 240_000;
const INVOCATION_TIMEOUT_MS = 180_000;
const PROBE_DEADLINE_MS = 90_000;
const PROBE_ARGS = [
  "--warmup", "1",
  "--samples", "7",
  "--runs", "2",
  "--iterations", "1",
  "--deadline-ms", String(PROBE_DEADLINE_MS),
];
const INVOCATION_NAMES = ["run-a", "run-b"];

export function sha256(text) {
  return createHash("sha256").update(text).digest("hex");
}

function nonEmpty(value) {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

export function formatRunnerImage(env, localImage) {
  const imageOs = nonEmpty(env.ImageOS);
  const imageVersion = nonEmpty(env.ImageVersion);
  if (imageOs !== null || imageVersion !== null) {
    return `ImageOS=${imageOs ?? "unobserved"};ImageVersion=${imageVersion ?? "unobserved"}`;
  }
  const runnerImage = nonEmpty(env.RUNNER_IMAGE);
  if (runnerImage !== null) {
    return runnerImage;
  }
  const local = nonEmpty(localImage);
  return local ?? "unobserved";
}

function probeCommand(command, args, timeoutMs = 20_000) {
  const run = spawnSync(command, args, {
    encoding: "utf8",
    timeout: timeoutMs,
    maxBuffer: 1024 * 1024,
  });
  if (run.error || run.status !== 0) {
    return null;
  }
  const output = `${run.stdout ?? ""}${run.stderr ?? ""}`
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join("; ");
  return output.length > 0 ? output : null;
}

function observeEnvironment() {
  const swVersion = probeCommand("/usr/bin/sw_vers", ["-productVersion"]);
  const swBuild = probeCommand("/usr/bin/sw_vers", ["-buildVersion"]);
  const localImage =
    swVersion !== null
      ? `local-macos-${swVersion}${swBuild !== null ? `-build-${swBuild}` : ""}`
      : null;
  const xcode = probeCommand("xcodebuild", ["-version"]);
  const sdkVersion = probeCommand("xcrun", [
    "--sdk", "macosx", "--show-sdk-version",
  ]);
  const sdkBuild = probeCommand("xcrun", [
    "--sdk", "macosx", "--show-sdk-build-version",
  ]);
  const metalSdk =
    sdkVersion !== null
      ? `${sdkVersion}${sdkBuild !== null ? ` (${sdkBuild})` : ""}`
      : null;
  const uname = probeCommand("uname", ["-srm"]);
  return {
    runnerImage: formatRunnerImage(process.env, localImage),
    xcodeVersion: xcode ?? "unobserved",
    metalSdkVersion: metalSdk ?? "unobserved",
    uname: uname ?? "unobserved",
  };
}

export function parseProbeMarkers(output) {
  const text = String(output ?? "");
  const passed = /^MoUI Metal timing passed: scenes=\d+ runs=\d+ samples_per_run=\d+ present=unobserved$/m.test(text);
  let skip = null;
  const skipLine = text.match(/^SKIP:\s*(.+)$/m);
  if (skipLine) {
    const body = skipLine[1].trim();
    const separator = body.indexOf(":");
    if (separator !== 0) {
      skip = separator > 0
        ? { stage: body.slice(0, separator).trim(), reason: body.slice(separator + 1).trim() }
        : { stage: body, reason: "" };
    }
  }
  let fail = null;
  const failLine = text.match(/^FAIL:\s*(.+)$/m);
  if (failLine) {
    const body = failLine[1].trim();
    const separator = body.indexOf(":");
    if (separator !== 0) {
      fail = separator > 0
        ? { stage: body.slice(0, separator).trim(), reason: body.slice(separator + 1).trim() }
        : { stage: body, reason: "" };
    }
  }
  return { passed, skip, fail };
}

export function classifyInvocation({
  exitCode,
  signal = null,
  timedOut = false,
  spawnError = null,
  output = "",
  report = null,
  validation = null,
}) {
  if (timedOut || spawnError || signal || exitCode !== 0) {
    const reason = timedOut
      ? `probe exceeded the ${INVOCATION_TIMEOUT_MS} ms outer timeout`
      : spawnError
        ? `probe spawn failed: ${spawnError}`
        : signal
          ? `probe terminated by signal ${signal}`
          : `probe exited with status ${exitCode}`;
    return { accepted: false, status: "failed", failureReason: reason };
  }
  const markers = parseProbeMarkers(output);
  if (markers.fail !== null) {
    return {
      accepted: false,
      status: "failed",
      failureReason: `probe printed ${markers.fail.stage}: ${markers.fail.reason}`,
    };
  }
  if (report === null) {
    return {
      accepted: false,
      status: "failed",
      failureReason: "probe produced no readable report",
    };
  }
  const checked = validation ?? validateMetalTimingReport(report);
  if (!checked.ok) {
    return {
      accepted: false,
      status: "failed",
      failureReason: `report validator rejected the probe: ${checked.errors.join("; ")}`,
      validation: checked,
    };
  }
  if (report.status === "failed") {
    return {
      accepted: false,
      status: "failed",
      failureReason: `probe reported failed at ${report.stage}: ${report.reason}`,
      validation: checked,
    };
  }
  if (report.status === "passed") {
    if (!markers.passed) {
      return {
        accepted: false,
        status: "failed",
        failureReason: "passed report lacks the expected MoUI Metal timing passed marker",
        validation: checked,
      };
    }
    return { accepted: true, status: "passed", failureReason: null, validation: checked };
  }
  if (report.status === "skipped") {
    if (markers.skip === null) {
      return {
        accepted: false,
        status: "failed",
        failureReason: "skipped report lacks an explicit SKIP marker",
        validation: checked,
      };
    }
    if (
      markers.skip.stage !== report.stage ||
      markers.skip.reason !== report.reason
    ) {
      return {
        accepted: false,
        status: "failed",
        failureReason:
          `SKIP marker ${markers.skip.stage}: ${markers.skip.reason} does not match report stage/reason`,
        validation: checked,
      };
    }
    return { accepted: true, status: "skipped", failureReason: null, validation: checked };
  }
  return {
    accepted: false,
    status: "failed",
    failureReason: `unsupported probe status ${report.status}`,
    validation: checked,
  };
}

export function decideOverallOutcome(first, second, pairValidation) {
  if (!first.accepted || !second.accepted) {
    return {
      status: "failed",
      failureReason:
        first.failureReason ?? second.failureReason ?? "one invocation was rejected",
    };
  }
  if (first.status !== second.status) {
    return {
      status: "failed",
      failureReason: `cross-run status mismatch: ${first.status} vs ${second.status}`,
    };
  }
  if (!pairValidation || pairValidation.ok !== true) {
    return {
      status: "failed",
      failureReason: `cross-run pair validation failed: ${
        pairValidation?.errors?.join("; ") ?? "no pair validation result"
      }`,
    };
  }
  if (first.status === "skipped") {
    return {
      status: "skipped",
      failureReason: null,
      skipStage: pairValidation.summary?.first?.stage ?? null,
      skipReason: pairValidation.summary?.first?.reason ?? null,
    };
  }
  return { status: "passed", failureReason: null };
}

function parseArgs(argv) {
  const options = { outDir: resolve(repoRoot, "artifacts/macos-metal-timing") };
  for (let index = 0; index < argv.length; index++) {
    if (argv[index] === "--out" && index + 1 < argv.length) {
      options.outDir = resolve(argv[index + 1]);
      index++;
    } else {
      console.error(`unknown argument: ${argv[index]}`);
      process.exit(2);
    }
  }
  return options;
}

function runBuild(outDir) {
  const command = ["moon", "build", "tests/macos_metal_timing", "--target", "native"];
  const run = spawnSync(command[0], command.slice(1), {
    cwd: repoRoot,
    encoding: "utf8",
    timeout: BUILD_TIMEOUT_MS,
    maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, MOUI_PDFIUM_DISABLE_PREBUILD_PDFIUM: "1" },
  });
  const output = `${command.join(" ")}\n${run.stdout ?? ""}${run.stderr ?? ""}`;
  writeFileSync(join(outDir, "build.log"), output);
  return {
    command: command.join(" "),
    exitCode: run.status,
    signal: run.signal,
    timedOut: run.error?.code === "ETIMEDOUT",
    spawnError: run.error && run.error.code !== "ETIMEDOUT" ? run.error.message : null,
    logPath: join(outDir, "build.log"),
    logSha256: sha256(output),
    accepted: !run.error && run.status === 0,
  };
}

function runInvocation(outDir, name, environment) {
  const dir = join(outDir, name);
  const reportPath = join(dir, "report.json");
  const logPath = join(dir, "probe.log");
  const command = [
    "moon", "run", "tests/macos_metal_timing", "--target", "native", "--",
    ...PROBE_ARGS, "--json-out", reportPath,
  ];
  const run = spawnSync(command[0], command.slice(1), {
    cwd: repoRoot,
    encoding: "utf8",
    timeout: INVOCATION_TIMEOUT_MS,
    maxBuffer: 32 * 1024 * 1024,
    env: {
      ...process.env,
      MOUI_PDFIUM_DISABLE_PREBUILD_PDFIUM: "1",
      MOUI_MACOS_RUNNER_IMAGE: environment.runnerImage,
      MOUI_MACOS_XCODE_VERSION: environment.xcodeVersion,
      MOUI_MACOS_METAL_SDK_VERSION: environment.metalSdkVersion,
      MOUI_MACOS_UNAME: environment.uname,
    },
  });
  const output = `${run.stdout ?? ""}${run.stderr ?? ""}`;
  writeFileSync(logPath, output);
  let report = null;
  let reportSha256 = null;
  let reportReadError = null;
  try {
    const raw = readFileSync(reportPath, "utf8");
    reportSha256 = sha256(raw);
    report = JSON.parse(raw);
  } catch (error) {
    reportReadError = error.message;
  }
  const timedOut = run.error?.code === "ETIMEDOUT";
  const spawnError =
    run.error && run.error.code !== "ETIMEDOUT" ? run.error.message : null;
  const classification = classifyInvocation({
    exitCode: run.status,
    signal: run.signal,
    timedOut,
    spawnError,
    output,
    report,
    validation: null,
  });
  const failureReason =
    classification.failureReason ??
    (reportReadError !== null ? `report unreadable: ${reportReadError}` : null);
  return {
    name,
    dir,
    command: command.join(" "),
    exitCode: run.status,
    signal: run.signal,
    timedOut,
    logPath,
    logSha256: sha256(output),
    reportPath,
    reportSha256,
    reportReadError,
    environment,
    status: classification.status,
    accepted: classification.accepted && failureReason === null,
    failureReason,
    validation: classification.validation ?? (report !== null
      ? validateMetalTimingReport(report)
      : { ok: false, errors: [reportReadError ?? "report unavailable"], summary: null }),
    report,
  };
}

function writeSummary(outDir, summary) {
  const summaryPath = join(outDir, "summary.json");
  writeFileSync(summaryPath, `${JSON.stringify(summary, null, 2)}\n`);
  return summaryPath;
}

function main(argv) {
  const { outDir } = parseArgs(argv);
  rmSync(join(outDir, "run-a"), { recursive: true, force: true });
  rmSync(join(outDir, "run-b"), { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  const build = runBuild(outDir);
  const invocations = [];
  let pairValidation = null;
  if (build.accepted) {
    for (const name of INVOCATION_NAMES) {
      mkdirSync(join(outDir, name), { recursive: true });
      const environment = observeEnvironment();
      invocations.push(runInvocation(outDir, name, environment));
    }
    const firstReport = invocations[0]?.report ?? null;
    const secondReport = invocations[1]?.report ?? null;
    if (firstReport !== null && secondReport !== null) {
      pairValidation = validateMetalTimingPair(firstReport, secondReport);
    }
  }

  let outcome;
  if (!build.accepted) {
    outcome = {
      status: "failed",
      failureReason:
        build.timedOut
          ? `Metal timing harness build exceeded ${BUILD_TIMEOUT_MS} ms`
          : build.spawnError
            ? `Metal timing harness build failed to start: ${build.spawnError}`
            : `Metal timing harness build exited with status ${build.exitCode}`,
    };
  } else if (invocations.length !== INVOCATION_NAMES.length) {
    outcome = { status: "failed", failureReason: "both probe invocations did not run" };
  } else {
    outcome = decideOverallOutcome(invocations[0], invocations[1], pairValidation);
  }

  const invocationsForSummary = invocations.map((invocation) => ({
    name: invocation.name,
    command: invocation.command,
    exitCode: invocation.exitCode,
    signal: invocation.signal,
    timedOut: invocation.timedOut,
    logPath: invocation.logPath,
    logSha256: invocation.logSha256,
    reportPath: invocation.reportPath,
    reportSha256: invocation.reportSha256,
    reportReadError: invocation.reportReadError,
    environment: invocation.environment,
    accepted: invocation.accepted,
    status: invocation.status,
    failureReason: invocation.failureReason,
    validation: {
      ok: invocation.validation.ok,
      errors: invocation.validation.errors,
      summary: invocation.validation.summary,
    },
    reportStatus: invocation.report?.status ?? null,
    cleanup: invocation.report?.cleanup ?? null,
    presentLatency: invocation.report?.presentLatency ?? null,
    deviceIdentity: invocation.report?.deviceIdentity ?? null,
  }));

  const summary = {
    schemaVersion: 1,
    kind: "moui-sun-macos-metal-timing-run",
    backend: "metal",
    evidenceBoundary: METAL_EVIDENCE_BOUNDARY,
    status: outcome.status,
    failureReason: outcome.failureReason,
    skipStage: outcome.skipStage ?? null,
    skipReason: outcome.skipReason ?? null,
    build: {
      command: build.command,
      exitCode: build.exitCode,
      signal: build.signal,
      timedOut: build.timedOut,
      logPath: build.logPath,
      logSha256: build.logSha256,
    },
    invocations: invocationsForSummary,
    pairValidation: pairValidation
      ? {
          ok: pairValidation.ok,
          errors: pairValidation.errors,
          summary: pairValidation.summary,
        }
      : null,
    crossRun: {
      statusEqual:
        invocations.length === 2 &&
        invocations[0].report?.status === invocations[1].report?.status,
      boundaryEqual:
        invocations.length === 2 &&
        invocations[0].report?.evidenceBoundary ===
          invocations[1].report?.evidenceBoundary &&
        invocations[0].report?.evidenceBoundary === METAL_EVIDENCE_BOUNDARY,
      deviceIdentityEqual: pairValidation?.summary?.deviceIdentityEqual ?? false,
      environmentEqual: pairValidation?.summary?.environmentEqual ?? false,
      sceneSetEqual: pairValidation?.summary?.sceneSetEqual ?? false,
      correctnessHashesEqual:
        pairValidation?.summary?.correctnessHashesEqual ?? false,
      nonClearCountsEqual: pairValidation?.summary?.nonClearCountsEqual ?? false,
      timingNeedNotMatch: true,
    },
    presentLatencyStatus: METAL_PRESENT_STATUS,
    note:
      "Timing values come from two independent measured invocations and may differ; correctness hashes and boundary facts must match.",
  };
  const summaryPath = writeSummary(outDir, summary);

  console.log(`macOS Metal timing run summary: ${summaryPath}`);
  for (const invocation of invocationsForSummary) {
    console.log(
      `macOS Metal timing invocation ${invocation.name}: status=${invocation.reportStatus ?? "unavailable"} ` +
      `report=${invocation.reportPath} sha256=${invocation.reportSha256 ?? "null"} ` +
      `environment=${JSON.stringify(invocation.environment)}`,
    );
  }
  if (outcome.status === "failed") {
    console.error(`macOS Metal timing: failed (${outcome.failureReason})`);
    process.exit(1);
  }
  if (outcome.status === "skipped") {
    console.log(
      `macOS Metal timing: skipped (${outcome.skipStage}: ${outcome.skipReason})`,
    );
    console.log(
      `::warning title=macOS Metal timing skipped::${outcome.skipStage}: ${outcome.skipReason}`,
    );
    process.exit(0);
  }
  const deviceName = invocations[0]?.report?.deviceIdentity?.name ?? "unobserved";
  console.log(
    `macOS Metal timing: passed device=${deviceName} ` +
    `present=${METAL_PRESENT_STATUS} presentMs=null boundary=${METAL_EVIDENCE_BOUNDARY}`,
  );
  process.exit(0);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2));
}
