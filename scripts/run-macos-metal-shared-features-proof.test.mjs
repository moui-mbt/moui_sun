import assert from "node:assert/strict";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { tmpdir } from "node:os";
import test from "node:test";
import {
  EXPECTED_FEATURE_IDS,
  EXPECTED_PROBE_COUNTS,
  PASSED_BOUNDARY,
  PARTIAL_BOUNDARY,
  SKIPPED_BOUNDARY,
  SKIP_REASON,
  UNAVAILABLE_REASON,
  deriveProofReport,
  exitCodeForReport,
  validateProofReport,
} from "./lib/macos-metal-shared-features-proof.mjs";
import { gpuSmokeClaimKeys } from "./lib/gpu-smoke-features.mjs";
import { runMetalSharedFeaturesProof } from "./run-macos-metal-shared-features-proof.mjs";

const geometricIds = EXPECTED_FEATURE_IDS.slice(0, 10);
const mechanismLine = "MoUI Metal texture mechanism: texture_composite=proof-rgba-upload";
const commandsZero = "MoUI Metal shared commands: unsupported_commands=0";

function featureLine(id, overrides = {}) {
  const index = EXPECTED_FEATURE_IDS.indexOf(id);
  const nonClear = overrides.non_clear ??
    (64 + index * 17);
  const first = overrides.fnv1a64_a ??
    String(10000000000000000000n + BigInt(index * 31));
  const second = overrides.fnv1a64_b ?? first;
  const repeat = overrides.repeat_identical ?? "true";
  const probeCount = overrides.probe_count ?? EXPECTED_PROBE_COUNTS[id];
  return `MoUI Metal shared: id=${id} status=passed non_clear=${nonClear} fnv1a64_a=${first} fnv1a64_b=${second} repeat_identical=${repeat} probe_count=${probeCount}`;
}

function unavailableLine(probeCount = EXPECTED_PROBE_COUNTS.texture_composite) {
  return `MoUI Metal shared: id=texture_composite status=unavailable non_clear=null fnv1a64_a=null fnv1a64_b=null repeat_identical=false probe_count=${probeCount} reason=${UNAVAILABLE_REASON}`;
}

function passedLines() {
  return EXPECTED_FEATURE_IDS.map(id => featureLine(id));
}

function passedOutput({
  commands = [commandsZero],
  lines = passedLines(),
  mechanism = mechanismLine,
} = {}) {
  const outputLines = [...commands, ...lines];
  if (mechanism !== null) {
    outputLines.push(mechanism);
  }
  return `${outputLines.join("\n")}\n`;
}

function partialOutput(overrides = {}) {
  const lines = geometricIds.map(id => featureLine(id));
  lines.push(
    overrides.unavailable ?? unavailableLine(),
  );
  if (overrides.mechanism !== undefined) {
    lines.push(overrides.mechanism);
  }
  return `${[commandsZero, ...lines].join("\n")}\n`;
}

function observation(output, overrides = {}) {
  return {
    exitCode: 0,
    signal: null,
    timedOut: false,
    output,
    logPath: "logs/run.log",
    ...overrides,
  };
}

function reportFromOutputs(first, second = first, overrides = {}) {
  return deriveProofReport(
    observation(first, overrides.first),
    observation(second, overrides.second),
  );
}

function assertFailedReport(report, pattern) {
  assert.equal(report.status, "failed");
  assert.equal(report.boundary, null);
  assert.equal(report.features, null);
  assert.equal(report.mechanism, null);
  assert.equal(exitCodeForReport(report), 1);
  assert.equal(validateProofReport(report), null);
  const details = report.errors.join("\n");
  assert.match(details, pattern);
}

function assertRunFailClosed(output, pattern) {
  const report = reportFromOutputs(output);
  assertFailedReport(report, pattern);
  return report;
}

test("two fresh canonical runs derive a passed report without pinned checksums", () => {
  const report = reportFromOutputs(passedOutput());
  assert.equal(report.status, "passed");
  assert.equal(report.boundary, PASSED_BOUNDARY);
  assert.equal(report.unsupportedCommands, 0);
  assert.equal(report.freshRunIdentical, true);
  assert.equal(report.mechanism, "proof-rgba-upload");
  assert.equal(report.features.length, 11);
  for (const feature of report.features) {
    assert.equal(feature.probe_count, EXPECTED_PROBE_COUNTS[feature.id]);
    assert.equal(feature.non_clear > 0, true);
    assert.equal(feature.fnv1a64_a, feature.fnv1a64_b);
    assert.equal(feature.repeat_identical, true);
  }
  assert.deepEqual(report.errors, []);
  assert.equal(validateProofReport(report), null);
  assert.equal(exitCodeForReport(report), 0);
  assert.ok(gpuSmokeClaimKeys.every(key => report.claims[key] === false));
});

test("fresh-run fact inequality fails closed", () => {
  const changed = passedLines();
  changed[0] = featureLine("fill_rect", { non_clear: 73 });
  const report = reportFromOutputs(passedOutput(), passedOutput({
    lines: changed,
  }));
  assertFailedReport(report, /fresh-run per-feature facts differ/);
});

test("fresh-run mechanism inequality fails closed", () => {
  const report = reportFromOutputs(
    passedOutput(),
    passedOutput({
      mechanism:
        "MoUI Metal texture mechanism: texture_composite=public-image-draw",
    }),
  );
  assertFailedReport(report, /fresh-run per-feature facts differ/);
});

test("repeat checksum, byte-repeat, and positive-paint contradictions fail", () => {
  const first = featureLine("fill_rect", {
    fnv1a64_b: String(10000000000000000991n),
  });
  const contradiction = passedLines();
  contradiction[0] = first;
  assertRunFailClosed(
    passedOutput({ lines: contradiction }),
    /checksum contradiction/,
  );

  const unstable = featureLine("fill_rect", { repeat_identical: "false" });
  const unstableLines = passedLines();
  unstableLines[0] = unstable;
  assertRunFailClosed(
    passedOutput({ lines: unstableLines }),
    /repeat_identical must be true/,
  );

  const unpaintedLines = passedLines();
  unpaintedLines[0] = featureLine("fill_rect", { non_clear: 0 });
  assertRunFailClosed(
    passedOutput({ lines: unpaintedLines }),
    /non_clear must be a positive integer/,
  );
});

test("probe count mismatch and an invalid checksum fail closed", () => {
  const wrongProbe = passedLines();
  wrongProbe[0] = featureLine("fill_rect", { probe_count: 5 });
  assertRunFailClosed(
    passedOutput({ lines: wrongProbe }),
    /probe_count must be 4/,
  );

  const badChecksum = passedLines();
  badChecksum[0] = featureLine("fill_rect", {
    fnv1a64_a: "18446744073709551616",
    fnv1a64_b: "18446744073709551616",
  });
  assertRunFailClosed(
    passedOutput({ lines: badChecksum }),
    /checksum is not a valid UInt64 decimal/,
  );
});

test("unsupported commands fail closed and remain recorded as failure facts", () => {
  const report = reportFromOutputs(passedOutput({
    commands: ["MoUI Metal shared commands: unsupported_commands=2"],
  }));
  assertFailedReport(report, /unsupported_commands=2 is nonzero/);
  assert.equal(report.unsupportedCommands, 2);
});

test("nonzero exit, timeout, or signal cannot claim pass", () => {
  const nonzero = reportFromOutputs(passedOutput(), passedOutput(), {
    first: { exitCode: 1 },
  });
  assertFailedReport(nonzero, /exited with code 1/);

  const timedOut = reportFromOutputs(passedOutput(), passedOutput(), {
    second: { timedOut: true },
  });
  assertFailedReport(timedOut, /timed out/);

  const signaled = reportFromOutputs(passedOutput(), passedOutput(), {
    first: { signal: "SIGTERM" },
  });
  assertFailedReport(signaled, /terminated by signal SIGTERM/);
});

test("missing, duplicate, unexpected, wrong-tag, and wrong-order lines fail", () => {
  const missing = passedLines().filter((_, index) => index !== 5);
  assertRunFailClosed(
    passedOutput({ lines: missing }),
    /missing canonical feature line for rect_clip/,
  );

  const duplicate = passedLines();
  duplicate.splice(1, 0, featureLine("fill_rect"));
  assertRunFailClosed(
    passedOutput({ lines: duplicate }),
    /duplicate feature id fill_rect/,
  );

  const unexpected = passedLines();
  unexpected[5] = featureLine("extra_feature", { probe_count: 4 });
  assertRunFailClosed(
    passedOutput({ lines: unexpected }),
    /unexpected feature id extra_feature/,
  );

  const wrongTag = passedLines();
  wrongTag[2] = wrongTag[2].replace("MoUI Metal shared:", "MoUI Metal feature:");
  assertRunFailClosed(
    passedOutput({ lines: wrongTag }),
    /unexpected tag or malformed proof line/,
  );

  const swapped = passedLines();
  [swapped[0], swapped[1]] = [swapped[1], swapped[0]];
  assertRunFailClosed(
    passedOutput({ lines: swapped }),
    /canonical line tag\/order mismatch/,
  );
});

test("duplicate commands, malformed fields, unknown status, and unknown mechanism fail", () => {
  assertRunFailClosed(
    passedOutput({ commands: [commandsZero, commandsZero] }),
    /unsupported-commands line must appear exactly once/,
  );

  const extraField = passedLines();
  extraField[0] = `${extraField[0]} extra=true`;
  assertRunFailClosed(
    passedOutput({ lines: extraField }),
    /malformed or unknown-status feature line/,
  );

  const unknownStatus = passedLines();
  unknownStatus[0] = unknownStatus[0].replace("status=passed", "status=ok");
  assertRunFailClosed(
    passedOutput({ lines: unknownStatus }),
    /malformed or unknown-status feature line/,
  );

  assertRunFailClosed(
    passedOutput({
      mechanism: "MoUI Metal texture mechanism: texture_composite=magic",
    }),
    /unknown texture_composite mechanism magic/,
  );

  assertRunFailClosed(
    passedOutput({ mechanism: null }),
    /passed texture_composite is missing its mechanism line/,
  );
});

test("skipped requires the exact reason and no feature or checksum fields", () => {
  const report = reportFromOutputs(`${SKIP_REASON}\n`);
  assert.equal(report.status, "skipped");
  assert.equal(report.boundary, SKIPPED_BOUNDARY);
  assert.equal(report.skipReason, SKIP_REASON);
  assert.equal(report.features, null);
  assert.equal(report.unsupportedCommands, null);
  assert.equal(report.mechanism, null);
  assert.equal(report.freshRunIdentical, true);
  assert.deepEqual(report.errors, []);
  assert.equal(validateProofReport(report), null);
  assert.equal(exitCodeForReport(report), 0);
  assert.ok(gpuSmokeClaimKeys.every(key => report.claims[key] === false));
});

test("malformed, duplicate, contradictory, mismatched, or failing SKIP fails closed", () => {
  assertRunFailClosed(
    "SKIP: MoUI Metal shared-features proof skipped: Metal unavailable\n",
    /non-canonical SKIP line/,
  );
  assertRunFailClosed(
    `${SKIP_REASON}\n${SKIP_REASON}\n`,
    /SKIP reason was emitted more than once/,
  );
  assertRunFailClosed(
    `${SKIP_REASON}\nnon_clear=7\n`,
    /SKIP output carries feature or checksum fields/,
  );
  assertRunFailClosed(
    `${SKIP_REASON}\n${commandsZero}\n`,
    /SKIP output carries contradictory proof lines/,
  );
  assertRunFailClosed(
    `${SKIP_REASON}\n${passedOutput()}`,
    /SKIP output carries contradictory proof lines/,
  );

  const mixed = reportFromOutputs(`${SKIP_REASON}\n`, passedOutput());
  assertFailedReport(mixed, /fresh-run status\/facts differ/);

  const nonzeroSkip = reportFromOutputs(`${SKIP_REASON}\n`, `${SKIP_REASON}\n`, {
    first: { exitCode: 1 },
  });
  assertFailedReport(nonzeroSkip, /exited with code 1/);
});

test("partial is limited to ten passing geometric features and typed unavailable texture", () => {
  const report = reportFromOutputs(partialOutput());
  assert.equal(report.status, "partial");
  assert.equal(report.boundary, PARTIAL_BOUNDARY);
  assert.equal(report.unsupportedCommands, 0);
  assert.equal(report.freshRunIdentical, true);
  assert.equal(report.mechanism, null);
  assert.equal(report.features.length, 11);
  for (const feature of report.features.slice(0, 10)) {
    assert.equal(feature.status, "passed");
  }
  assert.deepEqual(report.features[10], {
    id: "texture_composite",
    status: "unavailable",
    non_clear: null,
    fnv1a64_a: null,
    fnv1a64_b: null,
    repeat_identical: false,
    probe_count: 12,
    reason: "render-unavailable",
  });
  assert.deepEqual(report.errors, []);
  assert.equal(validateProofReport(report), null);
  assert.equal(exitCodeForReport(report), 0);
});

test("partial rejects non-null texture fields, missing geometry, and mechanism lines", () => {
  assertRunFailClosed(
    partialOutput({
      unavailable:
        "MoUI Metal shared: id=texture_composite status=unavailable non_clear=1 fnv1a64_a=null fnv1a64_b=null repeat_identical=false probe_count=12 reason=render-unavailable",
    }),
    /malformed or unknown-status feature line/,
  );

  const missingOutput = [
    commandsZero,
    ...geometricIds.slice(1).map(id => featureLine(id)),
    unavailableLine(),
  ].join("\n") + "\n";
  assertRunFailClosed(
    missingOutput,
    /canonical feature status set matches neither passed nor partial/,
  );

  assertRunFailClosed(
    partialOutput({ mechanism: mechanismLine }),
    /unavailable texture_composite must not carry a mechanism line/,
  );

  const partialUnavailable = partialOutput({
    unavailable: unavailableLine(11),
  });
  assertRunFailClosed(
    partialUnavailable,
    /texture_composite probe_count must be 12/,
  );
});

test("the report validator rejects every promoted claim flag", () => {
  const valid = reportFromOutputs(passedOutput());
  assert.equal(validateProofReport(valid), null);
  for (const key of gpuSmokeClaimKeys) {
    const tampered = JSON.parse(JSON.stringify(valid));
    tampered.claims[key] = true;
    assert.match(validateProofReport(tampered), new RegExp(`keep ${key} false`));
  }
  const missing = JSON.parse(JSON.stringify(valid));
  delete missing.claims.fullGpuParity;
  assert.match(validateProofReport(missing), /missing fullGpuParity/);
  const extra = JSON.parse(JSON.stringify(valid));
  extra.claims.releaseApproved = false;
  assert.match(validateProofReport(extra), /unexpected field releaseApproved/);
});

test("the report validator rejects tampered, contradictory, and malformed reports", () => {
  const passed = reportFromOutputs(passedOutput());
  const featureTamper = JSON.parse(JSON.stringify(passed));
  featureTamper.features[0].non_clear += 1;
  assert.match(
    validateProofReport(featureTamper),
    /fresh-run feature facts differ/,
  );

  const statusTamper = JSON.parse(JSON.stringify(passed));
  statusTamper.runs[0].status = "failed";
  statusTamper.runs[0].errors = ["forced failure"];
  statusTamper.runs[0].features = null;
  statusTamper.runs[0].mechanism = null;
  statusTamper.runs[0].unsupportedCommands = null;
  assert.match(validateProofReport(statusTamper), /contradicts fresh-run status/);

  const skipped = reportFromOutputs(`${SKIP_REASON}\n`);
  const skipFields = JSON.parse(JSON.stringify(skipped));
  skipFields.features = [];
  assert.match(
    validateProofReport(skipFields),
    /contradictory feature, mechanism, or command fields/,
  );

  const changed = passedLines();
  changed[0] = featureLine("fill_rect", { non_clear: 71 });
  const malformedFailed = JSON.parse(JSON.stringify(
    reportFromOutputs(passedOutput(), passedOutput({ lines: changed })),
  ));
  malformedFailed.errors = [];
  assert.match(validateProofReport(malformedFailed), /failure facts/);

  const unknownStatus = JSON.parse(JSON.stringify(passed));
  unknownStatus.status = "green";
  assert.match(validateProofReport(unknownStatus), /unknown report status/);

  const partialTamper = reportFromOutputs(partialOutput());
  const partialFields = JSON.parse(JSON.stringify(partialTamper));
  partialFields.features[10].non_clear = 5;
  assert.match(
    validateProofReport(partialFields),
    /unavailable texture_composite must carry null proof fields/,
  );
});

test("runner invokes the smoke twice, writes logs and report, and exits 0 for SKIP", async () => {
  const root = mkdtempSync(join(tmpdir(), "moui-metal-shared-proof-"));
  try {
    const calls = [];
    let invocation = 0;
    const result = await runMetalSharedFeaturesProof({
      cwd: root,
      outDir: "artifacts/macos-metal-shared-features",
      timeoutMs: 1234,
      execute: async options => {
        calls.push(options);
        invocation += 1;
        return {
          exitCode: 0,
          signal: null,
          timedOut: false,
          output: `${SKIP_REASON}\n`,
        };
      },
    });
    assert.equal(calls.length, 2);
    assert.ok(calls.every(call => call.timeoutMs === 1234));
    assert.ok(calls.every(call => call.cwd === root));
    assert.ok(calls.every(call => Array.isArray(call.command)));
    assert.equal(invocation, 2);
    assert.equal(result.exitCode, 0);
    assert.equal(result.report.status, "skipped");
    assert.equal(result.report.boundary, SKIPPED_BOUNDARY);
    assert.equal(readFileSync(result.logPaths[0], "utf8"), `${SKIP_REASON}\n`);
    assert.equal(readFileSync(result.logPaths[1], "utf8"), `${SKIP_REASON}\n`);
    const persisted = JSON.parse(readFileSync(result.reportPath, "utf8"));
    assert.deepEqual(persisted, result.report);
    assert.equal(validateProofReport(persisted), null);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("runner writes an honest failed report and exits 1 for malformed output", async () => {
  const root = mkdtempSync(join(tmpdir(), "moui-metal-shared-proof-failed-"));
  try {
    let invocation = 0;
    const result = await runMetalSharedFeaturesProof({
      cwd: root,
      outDir: "artifacts/macos-metal-shared-features",
      execute: async () => {
        invocation += 1;
        return {
          exitCode: invocation === 1 ? 0 : 1,
          signal: null,
          timedOut: false,
          output: invocation === 1 ? passedOutput() : "malformed\n",
        };
      },
    });
    assert.equal(result.exitCode, 1);
    assert.equal(result.report.status, "failed");
    assert.equal(result.report.boundary, null);
    assert.equal(result.report.features, null);
    assert.ok(result.report.errors.length > 0);
    assert.equal(validateProofReport(result.report), null);
    assert.equal(exitCodeForReport(result.report), 1);
    assert.equal(process.exitCode ?? 0, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
