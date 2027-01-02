#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  CLAIM_FLAG_KEYS,
  PASS_BOUNDARY,
  PROBE_COMMAND,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  RUNNER_COMMAND,
  SKIP_BOUNDARY,
  assertValidProbeReport,
  assertValidReport,
  canonicalJson,
  sha256Text,
} from "./report_schema.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DEFAULT_OUT_DIR = "artifacts/text-real-font-ink";

function emptyClaimFlags() {
  return Object.fromEntries(CLAIM_FLAG_KEYS.map(key => [key, false]));
}

function mkdirp(directory) {
  fs.mkdirSync(directory, { recursive: true });
}

function executeMoonBitProbe({ root, outDir }) {
  const result = spawnSync(
    "moon",
    [
      "run",
      "tests/text_real_font_ink",
      "--target",
      "native",
      "--",
      "--out",
      outDir,
    ],
    { cwd: root, encoding: "utf8" },
  );
  let log = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  if (result.error) {
    log += `${log.endsWith("\n") ? "" : "\n"}spawn error: ${result.error.message}\n`;
  }
  const probePath = path.join(outDir, "probe.json");
  const reportText = fs.existsSync(probePath)
    ? fs.readFileSync(probePath, "utf8")
    : null;
  const exitCode =
    typeof result.status === "number" ? result.status : 1;
  return { exitCode, log, reportText };
}

function invocationSnapshot(probe) {
  return {
    platform: probe.platform,
    arch: probe.arch,
    fixture: probe.fixture,
    observation: probe.observation,
  };
}

function repeatFlags(inv1, inv2) {
  const first = inv1.probe;
  const second = inv2.probe;
  return {
    invocations: 2,
    probeBytesIdentical: inv1.probeSha256 === inv2.probeSha256,
    factsIdentical:
      canonicalJson(invocationSnapshot(first)) ===
      canonicalJson(invocationSnapshot(second)),
    fontSha256Identical:
      first.observation.font.sha256 === second.observation.font.sha256,
    glyphIdsIdentical:
      canonicalJson({
        glyphId: first.observation.glyphId,
        glyphs: first.observation.glyphs,
      }) ===
      canonicalJson({
        glyphId: second.observation.glyphId,
        glyphs: second.observation.glyphs,
      }),
    maskFactsIdentical:
      canonicalJson(first.observation.mask) ===
      canonicalJson(second.observation.mask),
    checksumIdentical:
      first.observation.mask.checksum === second.observation.mask.checksum,
    probesIdentical:
      canonicalJson(first.observation.mask.probes) ===
      canonicalJson(second.observation.mask.probes),
  };
}

function baseReport(status, reason, boundary, platform, arch, fixture, commands) {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    status,
    reason,
    boundary,
    platform,
    arch,
    fixture,
    observation: null,
    repeat: null,
    commands,
    capabilities: { TextShaping: "partial", EmojiText: "partial" },
    promotions: [],
    claimFlags: emptyClaimFlags(),
    invocations: [],
  };
}

function defaultFixture() {
  return {
    text: "Sun",
    pointSize: 16,
    phaseX: 0,
    phaseY: 0,
    layout: "LayoutConfig::new()",
  };
}

function failureReport(invocations, rootPlatform, rootArch, reason) {
  const report = baseReport(
    "failed",
    `failed: ${reason}`,
    PASS_BOUNDARY,
    invocations[0]?.probe?.platform ?? rootPlatform,
    invocations[0]?.probe?.arch ?? rootArch,
    invocations[0]?.probe?.fixture ?? defaultFixture(),
    [PROBE_COMMAND, RUNNER_COMMAND],
  );
  report.invocations = invocations;
  return report;
}

function rootPlatform() {
  if (process.platform === "linux") return "linux";
  if (process.platform === "darwin") return "macos";
  if (process.platform === "win32") return "windows";
  return "unknown";
}

function rootArch() {
  if (process.arch === "x64") return "x86_64";
  if (process.arch === "arm64") return "arm64";
  if (process.arch === "ia32") return "x86";
  return "unknown";
}

function writeInvocationArtifacts(outDir, index, result) {
  const invocationRelativeDir = path.join("invocations", `invocation-${index}`);
  const invocationDir = path.join(outDir, invocationRelativeDir);
  mkdirp(invocationDir);
  mkdirp(path.join(outDir, "logs"));
  const logPath = path.join(outDir, "logs", `invocation-${index}.log`);
  fs.writeFileSync(logPath, result.log);
  let probePath = null;
  let probeSha256 = null;
  let probe = null;
  let parseError = null;
  let reportText = result.reportText;
  if (reportText !== null) {
    probePath = path.join(invocationRelativeDir, "probe.json").replaceAll("\\", "/");
    const absoluteProbePath = path.join(invocationDir, "probe.json");
    fs.writeFileSync(absoluteProbePath, reportText);
    probeSha256 = sha256Text(reportText);
    try {
      probe = JSON.parse(reportText);
    } catch (error) {
      parseError = `probe JSON is malformed: ${error.message}`;
    }
  } else {
    parseError = "probe invocation produced no probe.json";
  }
  return {
    entry: {
      index,
      exitCode: result.exitCode,
      probePath,
      logPath: path.join("logs", `invocation-${index}.log`).replaceAll("\\", "/"),
      probeSha256,
      probe,
    },
    parseError,
    validationError: null,
  };
}

function validateInvocationArtifacts(entry, verifyFiles, fontCandidates) {
  assertValidProbeReport(entry.probe, {
    label: `invocation ${entry.index}`,
    verifyFiles,
    fontCandidates,
  });
  const status = entry.probe.status;
  const expectedExit = status === "failed" ? "nonzero" : "zero";
  const validExit =
    status === "failed" ? entry.exitCode !== 0 : entry.exitCode === 0;
  if (!validExit) {
    throw new Error(
      `invocation ${entry.index} reported ${status} with exitCode ${entry.exitCode}; ${expectedExit} exit was required`,
    );
  }
}

export function runTextRealFontInkProof(options = {}) {
  const root = path.resolve(options.root ?? REPO_ROOT);
  const outDir = path.resolve(root, options.outDir ?? DEFAULT_OUT_DIR);
  const executeProbe = options.executeProbe ?? executeMoonBitProbe;
  const verifyFiles = options.verifyFiles !== false;
  const fontCandidates = options.fontCandidates;

  mkdirp(outDir);
  mkdirp(path.join(outDir, "logs"));
  const invocations = [];
  const invocationErrors = [];
  for (let index = 1; index <= 2; index += 1) {
    const invocationDir = path.join(outDir, "invocations", `invocation-${index}`);
    mkdirp(invocationDir);
    const result = executeProbe({
      root,
      outDir: invocationDir,
      invocation: index,
    });
    const artifacts = writeInvocationArtifacts(outDir, index, result);
    invocations.push(artifacts.entry);
    if (artifacts.parseError) {
      invocationErrors.push(`invocation ${index} ${artifacts.parseError}`);
    } else {
      try {
        validateInvocationArtifacts(artifacts.entry, verifyFiles, fontCandidates);
      } catch (error) {
        invocationErrors.push(`invocation ${index} invalid: ${error.message}`);
      }
    }
  }

  let report;
  let exitCode;
  if (invocationErrors.length > 0) {
    report = failureReport(
      invocations,
      rootPlatform(),
      rootArch(),
      `${invocationErrors.join("; ")}`,
    );
    exitCode = 1;
  } else {
    const first = invocations[0].probe;
    const second = invocations[1].probe;
    if (first.status === "passed" && second.status === "passed") {
      const flags = repeatFlags(invocations[0], invocations[1]);
      const mismatches = Object.entries(flags)
        .filter(([key, value]) => key !== "invocations" && value !== true)
        .map(([key]) => key);
      if (
        mismatches.length > 0 ||
        canonicalJson(first.fixture) !== canonicalJson(second.fixture)
      ) {
        const detail = mismatches.length > 0
          ? mismatches.join(", ")
          : "fixture/snapshot facts";
        report = failureReport(
          invocations,
          first.platform,
          first.arch,
          `repeat mismatch in ${detail}`,
        );
        exitCode = 1;
      } else {
        report = baseReport(
          "passed",
          "",
          PASS_BOUNDARY,
          first.platform,
          first.arch,
          first.fixture,
          [PROBE_COMMAND, RUNNER_COMMAND],
        );
        report.observation = first.observation;
        report.repeat = flags;
        report.invocations = invocations;
        exitCode = 0;
      }
    } else if (first.status === "skipped" && second.status === "skipped") {
      const sameSkip =
        first.platform === second.platform &&
        first.arch === second.arch &&
        canonicalJson(first.fixture) === canonicalJson(second.fixture) &&
        first.reason === second.reason &&
        invocations[0].probeSha256 === invocations[1].probeSha256;
      if (!sameSkip) {
        report = failureReport(
          invocations,
          first.platform,
          first.arch,
          "repeat mismatch across two SKIPPED probe invocations",
        );
        exitCode = 1;
      } else {
        report = baseReport(
          "skipped",
          first.reason,
          SKIP_BOUNDARY,
          first.platform,
          first.arch,
          first.fixture,
          [PROBE_COMMAND, RUNNER_COMMAND],
        );
        report.invocations = invocations;
        exitCode = 0;
      }
    } else if (first.status === "failed" && second.status === "failed") {
      const reason = first.reason === second.reason
        ? first.reason
        : `failed: probe invocations failed with different reasons: ${first.reason}; ${second.reason}`;
      report = failureReport(
        invocations,
        first.platform,
        first.arch,
        reason.startsWith("failed: ") ? reason.slice(9) : reason,
      );
      exitCode = 1;
    } else {
      report = failureReport(
        invocations,
        first.platform,
        first.arch,
        `repeat status mismatch: invocation 1=${first.status}, invocation 2=${second.status}`,
      );
      exitCode = 1;
    }
  }

  if (report.status !== "failed") {
    assertValidReport(report, {
      label: "assembled text real-font ink report",
      reportPath: path.join(outDir, "report.json"),
      verifyFiles,
      fontCandidates,
    });
  }

  const reportPath = path.join(outDir, "report.json");
  const reportText = `${JSON.stringify(report, null, 2)}\n`;
  fs.writeFileSync(reportPath, reportText);
  const reportSha256 = sha256Text(reportText);
  const reportBytes = Buffer.byteLength(reportText, "utf8");
  const runLog = [
    `text real-font ink: ${report.status}${report.reason ? `; reason=${report.reason}` : ""}`,
    `report: ${path.relative(root, reportPath).replaceAll("\\", "/")}`,
    `report bytes=${reportBytes} sha256=${reportSha256}`,
    "",
  ].join("\n");
  fs.writeFileSync(path.join(outDir, "logs", "run.log"), runLog);
  process.stdout.write(runLog);

  return {
    report,
    reportPath,
    reportSha256,
    reportBytes,
    exitCode,
  };
}

function parseArgs(argv) {
  let outDir = DEFAULT_OUT_DIR;
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--out") {
      const value = argv[index + 1];
      if (value === undefined) {
        console.error("--out needs a value");
        process.exit(2);
      }
      outDir = value;
      index += 1;
    } else if (argv[index] === "--help" || argv[index] === "-h") {
      console.log("usage: node scripts/text-real-font-ink/run.mjs [--out DIR]");
      process.exit(0);
    } else {
      console.error(`unknown argument: ${argv[index]}`);
      process.exit(2);
    }
  }
  return { outDir };
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const result = runTextRealFontInkProof(options);
  process.exit(result.exitCode);
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}
