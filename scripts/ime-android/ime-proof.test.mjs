#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  ALL_FALSE_CLAIMS,
  EXACT_OBSERVATION_FIELDS,
  EMPTY_SKIP_CLEANUP,
  PASSED_BOUNDARY,
  PASSED_CLAIMS,
  PASSED_CLEANUP,
  PASSED_STAGE,
  OBSERVATION_KEYS,
  SKIPPED_BOUNDARY,
  STATE_PREFIXES,
  canonicalJson,
  fnv1a64,
  repeatIdentityFor,
} from "./report-schema.mjs";
import { validateAggregateReport, validateRunReport } from "./validate-report.mjs";
import {
  ImeLogParseError,
  buildAggregateFromLogcats,
  buildAggregateSkip,
  parseLogcatReport,
} from "./write-ime-proof.mjs";

const dir = dirname(fileURLToPath(import.meta.url));
const writerPath = join(dir, "write-ime-proof.mjs");

function observationFixture(overrides = {}) {
  const observation = {
    ...EXACT_OBSERVATION_FIELDS,
    androidApi: 35,
    androidCodename: "REL",
    androidRelease: "15",
    bridgeProbeReason:
      "Android EditText/Editable/InputConnection/EditorInfo classes and JNI runtime available; bridge allocation only, no composition or system IME observed",
    cursorCapsModeRequested: 4096,
    cursorCapsModeResult: 0,
    editableClassName: "android.widget.TextView$Editable",
    frameworkInputConnectionClassName:
      "android.widget.TextView$TextViewInputConnection",
  };
  for (const state of STATE_PREFIXES) {
    observation[`${state.prefix}Text`] = state.text;
    observation[`${state.prefix}ComposingStart`] = state.composingStart;
    observation[`${state.prefix}ComposingEnd`] = state.composingEnd;
    observation[`${state.prefix}SelectionStart`] = state.selectionStart;
    observation[`${state.prefix}SelectionEnd`] = state.selectionEnd;
  }
  return { ...observation, ...overrides };
}

function runReportFixture({
  runId = "ime-run-1",
  status = "passed",
  observation = observationFixture(),
  checksum,
  repeatIdentity,
  claims = status === "passed" ? PASSED_CLAIMS : ALL_FALSE_CLAIMS,
  cleanup = status === "passed" ? PASSED_CLEANUP : EMPTY_SKIP_CLEANUP,
  stage = status === "passed" ? PASSED_STAGE : "bridge-probe",
  boundary = status === "passed" ? PASSED_BOUNDARY : SKIPPED_BOUNDARY,
  reason = status === "passed" ? null : "bounded Android InputConnection prerequisite unavailable",
  checksumAlgorithm = "fnv1a64",
  checksumScope,
} = {}) {
  const actualChecksum =
    checksum !== undefined
      ? checksum
      : observation !== null
        ? fnv1a64(canonicalJson(observation))
        : null;
  return {
    schemaVersion: 1,
    kind: "moui-sun-android-ime-proof-run",
    platform: "android",
    status,
    evidenceBoundary: boundary,
    runId,
    stage,
    reason,
    observation,
    checksumAlgorithm,
    checksumScope:
      checksumScope ??
      "sorted canonical JSON of normalized in-process Android bridge and composition observation fields; runId, timestamps, paths, and managed-emulator identifiers excluded",
    checksum: actualChecksum,
    repeatIdentity:
      repeatIdentity !== undefined
        ? repeatIdentity
        : actualChecksum === null
          ? null
          : repeatIdentityFor(actualChecksum),
    claims: { ...claims },
    cleanup: { ...cleanup },
  };
}

function taggedLine(payload) {
  return `01-02 12:00:00.000  1000  1000 I MOUI_ANDROID_IME_PROOF: ${payload}`;
}

function chunkedLogcat(report, chunkSize = 700) {
  const payload = JSON.stringify(report);
  const count = Math.ceil(payload.length / chunkSize);
  const lines = [];
  for (let index = 0; index < count; index++) {
    const chunk = payload.slice(index * chunkSize, (index + 1) * chunkSize);
    lines.push(taggedLine(`CHUNKS|${count}|${index + 1}|${chunk}`));
  }
  return `${lines.join("\n")}\n`;
}

function fullLogcat(report) {
  return `${taggedLine(JSON.stringify(report))}\n`;
}

const metadata = {
  accelerationMode: "tcg-software",
  emulatorApi: "35",
  emulatorImage: "system-images;android-35;google_apis;x86_64",
};

function aggregateFixture(logcats) {
  return buildAggregateFromLogcats(metadata, logcats);
}

test("chunked and full logcat reports parse into the same bounded run object", () => {
  const report = runReportFixture();
  assert.deepEqual(
    parseLogcatReport(chunkedLogcat(report, 200)),
    parseLogcatReport(fullLogcat(report)),
  );
  assert.deepEqual(Object.keys(report).sort(), [
    "checksum",
    "checksumAlgorithm",
    "checksumScope",
    "claims",
    "cleanup",
    "evidenceBoundary",
    "kind",
    "observation",
    "platform",
    "reason",
    "repeatIdentity",
    "runId",
    "schemaVersion",
    "stage",
    "status",
  ]);
  assert.deepEqual(Object.keys(report.observation).sort(), [...OBSERVATION_KEYS].sort());
  assert.deepEqual(validateRunReport(report), []);
});

test("two independent chunked pass runs assemble a validator-clean report", () => {
  const first = runReportFixture({ runId: "ime-run-1" });
  const second = runReportFixture({ runId: "ime-run-2" });
  const aggregate = aggregateFixture([
    chunkedLogcat(first),
    chunkedLogcat(second),
  ]);
  assert.equal(aggregate.status, "passed");
  assert.equal(aggregate.runCount, 2);
  assert.deepEqual(aggregate.runIds, ["ime-run-1", "ime-run-2"]);
  assert.equal(aggregate.checksum, first.checksum);
  assert.equal(aggregate.repeatIdentity, first.repeatIdentity);
  assert.equal(canonicalJson(aggregate.observation), canonicalJson(first.observation));
  assert.deepEqual(validateAggregateReport(aggregate), []);
});

test("parser fails closed on missing, malformed, duplicate, out-of-order, and partial chunks", () => {
  const report = runReportFixture();
  const payload = JSON.stringify(report);
  const count = Math.ceil(payload.length / 700);
  const chunks = Array.from({ length: count }, (_, index) =>
    taggedLine(
      `CHUNKS|${count}|${index + 1}|${payload.slice(index * 700, (index + 1) * 700)}`,
    ),
  );
  const cases = [
    ["missing tag", "", /empty/],
    ["malformed JSON", `${taggedLine("{")}\n`, /malformed/],
    [
      "starts at chunk two",
      `${chunks.slice(1).join("\n")}\n`,
      /starts at 2, expected 1/,
    ],
    [
      "duplicate chunk",
      `${chunks[0]}\n${chunks[0]}\n`,
      /expected 2, got 1/,
    ],
    [
      "out-of-order chunk",
      `${chunks[0]}\n${chunks[2]}\n`,
      new RegExp(`expected 2, got 3`),
    ],
    [
      "count changed",
      `${chunks[0]}\n${taggedLine(`CHUNKS|${count + 1}|2|${payload.slice(700, 1400)}`)}\n`,
      /count changed/,
    ],
    [
      "partial chunks",
      `${chunks.slice(0, count - 1).join("\n")}\n`,
      /incomplete/,
    ],
    [
      "duplicate full reports",
      `${taggedLine(payload)}\n${taggedLine(payload)}\n`,
      /exactly one independent report/,
    ],
    [
      "unexpected marker payload",
      `${taggedLine("bridge markers only")}\n`,
      /neither a JSON object nor a bounded chunk sequence/,
    ],
  ];
  for (const [label, logcat, expected] of cases) {
    assert.throws(
      () => parseLogcatReport(logcat),
      (error) => error instanceof ImeLogParseError && expected.test(error.message),
      label,
    );
  }
});

test("missing, malformed, or incomplete log captures become a rejected failed aggregate", () => {
  const valid = runReportFixture({ runId: "ime-run-1" });
  const logcats = [
    chunkedLogcat(valid),
    `${taggedLine(JSON.stringify(runReportFixture({ runId: "ime-run-2", observation: null })).slice(0, 400))}`,
  ];
  const aggregate = aggregateFixture(logcats);
  assert.equal(aggregate.status, "failed");
  const errors = validateAggregateReport(aggregate);
  assert.ok(errors.some((error) => /failed runs are rejected/.test(error)));

  const missing = aggregateFixture(["", ""]);
  assert.equal(missing.status, "failed");
  assert.ok(
    validateAggregateReport(missing).some((error) => /failed runs/.test(error)),
  );
});

test("one passed run plus one skipped run is rejected rather than promoted", () => {
  const passed = runReportFixture({ runId: "ime-run-1" });
  const skipped = runReportFixture({
    runId: "ime-run-2",
    status: "skipped",
    observation: null,
  });
  const aggregate = aggregateFixture([
    chunkedLogcat(passed),
    chunkedLogcat(skipped),
  ]);
  assert.equal(aggregate.status, "failed");
  const errors = validateAggregateReport(aggregate);
  assert.ok(errors.some((error) => /failed runs are rejected/.test(error)));
});

test("an explicit runner skip records null runtime facts, all-false claims, and bounded stage", () => {
  const aggregate = buildAggregateSkip(
    metadata,
    "emulator-boot",
    "managed emulator did not reach sys.boot_completed=1 before the bounded deadline",
  );
  assert.equal(aggregate.status, "skipped");
  assert.equal(aggregate.observation, null);
  assert.equal(aggregate.checksum, null);
  assert.equal(aggregate.repeatIdentity, null);
  assert.equal(aggregate.runCount, 0);
  assert.deepEqual(aggregate.claims, ALL_FALSE_CLAIMS);
  assert.deepEqual(aggregate.cleanup, EMPTY_SKIP_CLEANUP);
  assert.deepEqual(validateAggregateReport(aggregate), []);
});

test("two honest skipped runs validate as a skipped aggregate", () => {
  const first = runReportFixture({
    runId: "ime-run-1",
    status: "skipped",
    stage: "acceleration-mode",
    observation: null,
  });
  const second = runReportFixture({
    runId: "ime-run-2",
    status: "skipped",
    stage: "acceleration-mode",
    observation: null,
  });
  const aggregate = aggregateFixture([
    chunkedLogcat(first),
    chunkedLogcat(second),
  ]);
  assert.equal(aggregate.status, "skipped");
  assert.equal(aggregate.runCount, 2);
  assert.deepEqual(aggregate.runIds, ["ime-run-1", "ime-run-2"]);
  assert.equal(aggregate.checksum, null);
  assert.equal(aggregate.repeatIdentity, null);
  assert.deepEqual(validateAggregateReport(aggregate), []);
});

test("duplicate run identifiers and mismatched observation identity are rejected", () => {
  const first = runReportFixture({ runId: "same-run" });
  const duplicate = aggregateFixture([
    chunkedLogcat(first),
    chunkedLogcat(runReportFixture({ runId: "same-run" })),
  ]);
  assert.ok(
    validateAggregateReport(duplicate).some((error) =>
      /duplicate runId same-run/.test(error),
    ),
  );

  const changedObservation = observationFixture({ startRevision: 99 });
  const mismatched = aggregateFixture([
    chunkedLogcat(first),
    chunkedLogcat(
      runReportFixture({
        runId: "ime-run-2",
        observation: changedObservation,
      }),
    ),
  ]);
  const errors = validateAggregateReport(mismatched);
  assert.ok(errors.some((error) => /not repeat-identical/.test(error)));
});

test("wrong checksums, repeat identities, boundaries, and acceleration modes are rejected", () => {
  const first = runReportFixture({
    checksum: "0",
    repeatIdentity: repeatIdentityFor("0"),
  });
  assert.ok(
    validateRunReport(first).some((error) => /expected \d+/.test(error)),
  );

  const second = runReportFixture({ runId: "ime-run-2" });
  const wrongRepeat = aggregateFixture([
    chunkedLogcat(first),
    chunkedLogcat(second),
  ]);
  assert.ok(
    validateAggregateReport(wrongRepeat).some((error) =>
      /repeat identity|checksum/.test(error),
    ),
  );

  const wrongBoundary = runReportFixture({
    boundary: "emulator-route-level-not-physical-device-L3",
  });
  assert.ok(
    validateRunReport(wrongBoundary).some((error) =>
      /declared pass boundary/.test(error),
    ),
  );

  const kvmAggregate = buildAggregateFromLogcats(
    { ...metadata, accelerationMode: "kvm" },
    [
      chunkedLogcat(runReportFixture({ runId: "ime-run-1" })),
      chunkedLogcat(runReportFixture({ runId: "ime-run-2" })),
    ],
  );
  assert.ok(
    validateAggregateReport(kvmAggregate).some((error) =>
      /accelerationMode=tcg-software/.test(error),
    ),
  );
});

test("false claims, missing cleanup, retained handles, callback errors, and null pass observations fail", () => {
  const falseClaim = runReportFixture();
  falseClaim.claims.systemKeyboardDeliveryObserved = true;
  assert.ok(
    validateRunReport(falseClaim).some((error) => /boundary/.test(error)),
  );

  const missingCleanup = runReportFixture();
  delete missingCleanup.cleanup.adapterDisposed;
  assert.ok(
    validateRunReport(missingCleanup).some((error) => /cleanup fields/.test(error)),
  );

  for (const [field, value] of [
    ["retainedHandles", 1],
    ["callbackErrors", 1],
    ["cleanupErrors", 1],
  ]) {
    const dirty = runReportFixture();
    dirty.cleanup[field] = value;
    assert.ok(
      validateRunReport(dirty).some((error) => new RegExp(`${field} must be zero`).test(error)),
      field,
    );
  }

  const nullObservation = runReportFixture({
    observation: null,
    checksum: null,
    repeatIdentity: null,
  });
  assert.ok(
    validateRunReport(nullObservation).some((error) =>
      /non-null JSON object/.test(error),
    ),
  );
});

test("writer CLI emits aggregate reports and exits nonzero for invalid two-run evidence", () => {
  const temp = mkdtempSync(join(tmpdir(), "moui-ime-writer-"));
  try {
    const firstLog = join(temp, "run-1.logcat.txt");
    const secondLog = join(temp, "run-2.logcat.txt");
    const output = join(temp, "ime-proof.json");
    writeFileSync(
      firstLog,
      chunkedLogcat(runReportFixture({ runId: "ime-run-1" })),
    );
    writeFileSync(
      secondLog,
      chunkedLogcat(runReportFixture({ runId: "ime-run-2" })),
    );
    const pass = spawnSync(
      process.execPath,
      [
        writerPath,
        "--mode",
        "runs",
        "--output",
        output,
        "--run-log",
        firstLog,
        "--run-log",
        secondLog,
        "--acceleration-mode",
        "tcg-software",
        "--emulator-api",
        "35",
        "--emulator-image",
        metadata.emulatorImage,
      ],
      { encoding: "utf8" },
    );
    assert.equal(pass.status, 0, pass.stderr);
    assert.equal(JSON.parse(readFileSync(output, "utf8")).status, "passed");

    writeFileSync(secondLog, `${taggedLine("{")}\n`);
    const invalid = spawnSync(
      process.execPath,
      [
        writerPath,
        "--mode",
        "runs",
        "--output",
        output,
        "--run-log",
        firstLog,
        "--run-log",
        secondLog,
        "--acceleration-mode",
        "tcg-software",
        "--emulator-api",
        "35",
        "--emulator-image",
        metadata.emulatorImage,
      ],
      { encoding: "utf8" },
    );
    assert.equal(invalid.status, 1);
    assert.match(invalid.stderr, /report is invalid/);
    assert.equal(JSON.parse(readFileSync(output, "utf8")).status, "failed");
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});
