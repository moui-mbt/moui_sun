import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_CHECKS,
  DESKTOP_UNAVAILABLE_PATTERN,
  EVIDENCE_BOUNDARY,
  reportExitCode,
  runMacosSmokes,
} from "./run-macos-smokes.mjs";

const fixturePath = fileURLToPath(
  new URL("./run-macos-smokes.hang-fixture.mjs", import.meta.url),
);
const dragActivationHelperPath = fileURLToPath(
  new URL(
    "../tests/macos_sun_drag_smoke/native/drag_smoke_activation.m",
    import.meta.url,
  ),
);
const CHECK_FIELDS = [
  "command",
  "exitCode",
  "forbidden",
  "logPath",
  "marker",
  "missing",
  "name",
  "signal",
  "status",
  "timedOut",
].sort();
const REPORT_FIELDS = [
  "checks",
  "evidenceBoundary",
  "kind",
  "schemaVersion",
  "status",
].sort();
const DRAG_CHECK = DEFAULT_CHECKS.find(
  check => check.name === "macos_sun_drag_smoke",
);
const NO_FOCUS_DIAGNOSTIC =
  "MoUI macOS drag smoke desktop unavailable: gui session did not grant " +
  "key window focus within 30000 ms (attempts=121 active=0 primary_found=1 " +
  "primary_visible=0 primary_key=0)\n";
const RETENTION_DIAGNOSTICS =
  "MoUI macOS drag smoke activation: keyed=1\n" +
  "MoUI macOS drag smoke forced key transition: attempt=1/1 " +
  "transient_created=1 transient_keyed=1 primary_resigned=1 " +
  "primary_keyed=1 active=1 primary_found=1 primary_visible=1 " +
  "primary_key=1 transient_cleaned=1 elapsed_ms=250\n" +
  "MoUI macOS drag smoke focus retention: lost focus at 4120 ms " +
  "(attempts=1 active=1 primary_found=1 primary_visible=1 primary_key=0)\n" +
  "MoUI macOS drag smoke focus retention: reacquired focus at 4170 ms " +
  "(attempts=2 active=1 primary_found=1 primary_visible=1 primary_key=1)\n";
const RETENTION_FAILURE_DIAGNOSTIC =
  "MoUI macOS drag smoke focus retention failed: smoke did not complete " +
  "within 95000 ms (attempts=2 active=1 primary_found=1 primary_visible=1 " +
  "primary_key=1 key_granted=1 focus_losses=1 reacquisitions=1 " +
  "diagnostics_suppressed=0)\n";
const FRAMES_40_MARKER =
  "MoUI macOS drag smoke: frames=40 p50_ms=1.0 p95_ms=2.0 max_ms=3.0 " +
  "fps=4.0\n";
const FORCED_TRANSITION_DIAGNOSTIC =
  "MoUI macOS drag smoke forced key transition: attempt=1/1 " +
  "transient_created=1 transient_keyed=1 primary_resigned=1 " +
  "primary_keyed=1 active=1 primary_found=1 primary_visible=1 " +
  "primary_key=1 transient_cleaned=1 elapsed_ms=250\n";

function tempDir() {
  return mkdtempSync(path.join(os.tmpdir(), "moui-macos-smokes-"));
}

function validateWrittenReport(result) {
  const onDisk = JSON.parse(readFileSync(result.reportPath, "utf8"));
  assert.deepEqual(onDisk, result.report);
  assert.deepEqual(Object.keys(onDisk).sort(), REPORT_FIELDS);
  assert.equal(onDisk.schemaVersion, 1);
  assert.equal(onDisk.kind, "moui-sun-macos-smokes");
  assert.equal(onDisk.evidenceBoundary, EVIDENCE_BOUNDARY);
  for (const check of onDisk.checks) {
    assert.deepEqual(Object.keys(check).sort(), CHECK_FIELDS);
  }
  return onDisk;
}

class FakeChild extends EventEmitter {
  constructor(pid) {
    super();
    this.pid = pid;
    this.stdout = new PassThrough();
    this.stderr = new PassThrough();
    this.exitCode = null;
    this.signalCode = null;
    this.killCalls = [];
  }

  kill(signal = "SIGTERM") {
    this.killCalls.push(signal);
    this.signalCode = signal;
    queueMicrotask(() => this.emit("exit", null, signal));
    return true;
  }
}

function fakeProcess(options = {}) {
  const {
    pid = 4500,
    stdout = "",
    stderr = "",
    exitCode = 0,
    signal = null,
    spawnError = null,
    hang = false,
    ignoreTerm = false,
    leftoverGroup = false,
  } = options;
  const spawnCalls = [];
  const killCalls = [];
  let alive = true;
  let child = null;
  let exitRecorded = false;

  const emitExit = (code, receivedSignal) => {
    if (exitRecorded) return;
    exitRecorded = true;
    child.exitCode = code ?? null;
    child.signalCode = receivedSignal ?? null;
    child.emit("exit", code ?? null, receivedSignal ?? null);
  };

  const spawnImpl = (command, args, spawnOptions) => {
    spawnCalls.push({ command, args, options: spawnOptions });
    child = new FakeChild(pid);
    setImmediate(() => {
      if (spawnError) {
        child.emit("error", spawnError);
        return;
      }
      if (stdout) child.stdout.write(stdout);
      if (stderr) child.stderr.write(stderr);
      child.stdout.end();
      child.stderr.end();
      setImmediate(() => {
        if (hang) return;
        alive = leftoverGroup;
        emitExit(exitCode, signal);
      });
    });
    return child;
  };

  const killProcess = (targetPid, receivedSignal) => {
    killCalls.push({ pid: targetPid, signal: receivedSignal });
    if (receivedSignal === 0) {
      if (alive) return true;
      const error = new Error("ESRCH");
      error.code = "ESRCH";
      throw error;
    }
    if (targetPid !== -pid) {
      const error = new Error(`unexpected process target ${targetPid}`);
      error.code = "EINVAL";
      throw error;
    }
    if (receivedSignal === "SIGTERM" && (ignoreTerm || leftoverGroup)) {
      return true;
    }
    if (receivedSignal === "SIGKILL") {
      alive = false;
      if (!exitRecorded) emitExit(null, "SIGKILL");
      return true;
    }
    if (receivedSignal === "SIGTERM") {
      alive = false;
      if (!exitRecorded) emitExit(null, "SIGTERM");
      return true;
    }
    return true;
  };

  return {
    spawnImpl,
    killProcess,
    spawnCalls,
    killCalls,
    emitExit,
    get child() {
      return child;
    },
  };
}

function customCheck(name, marker, required, forbidden = []) {
  return {
    name,
    marker,
    command: ["node", `${name}-fixture.mjs`],
    required,
    forbidden,
  };
}

async function runWithFake(dir, fake, check, runOptions = {}) {
  return runMacosSmokes({
    repoRoot: dir,
    outDir: path.join(dir, "artifacts", "macos-smokes"),
    checks: [check],
    spawn: fake.spawnImpl,
    killProcess: fake.killProcess,
    timeoutMs: 200,
    graceMs: 50,
    killPollMs: 5,
    killWaitMs: 200,
    drainMs: 30,
    printOutput: false,
    ...runOptions,
  });
}

test("forced key-transition state machine restores primary and cleans transient once on every path", () => {
  const dir = tempDir();
  try {
    const harnessPath = path.join(dir, "forced_sequence_test.c");
    const binaryPath = path.join(dir, "forced_sequence_test");
    writeFileSync(
      harnessPath,
      `#define MOUI_DRAG_SMOKE_SEQUENCE_TEST 1
#include ${JSON.stringify(dragActivationHelperPath)}
#include <assert.h>
#include <stdio.h>

static MouiDragSmokeForcedAction recorded[16];
static unsigned int recorded_count = 0;

static void run_sequence(int fail_index) {
  recorded_count = 0;
  MouiDragSmokeForcedAction action =
    MOUI_DRAG_SMOKE_FORCED_ACTION_CREATE_TRANSIENT;
  int step = 0;
  while (action != MOUI_DRAG_SMOKE_FORCED_ACTION_DONE) {
    assert(recorded_count < 16);
    recorded[recorded_count++] = action;
    int succeeded = fail_index != step;
    action = moui_drag_smoke_forced_action_after(action, succeeded);
    step += 1;
  }
}

static void expect_path(
  int fail_index,
  const MouiDragSmokeForcedAction *expected,
  unsigned int expected_count
) {
  run_sequence(fail_index);
  assert(recorded_count == expected_count);
  unsigned int restores = 0;
  unsigned int cleanups = 0;
  for (unsigned int index = 0; index < recorded_count; index += 1) {
    assert(recorded[index] == expected[index]);
    if (recorded[index] == MOUI_DRAG_SMOKE_FORCED_ACTION_RESTORE_PRIMARY) {
      restores += 1;
    }
    if (recorded[index] == MOUI_DRAG_SMOKE_FORCED_ACTION_CLEANUP_TRANSIENT) {
      cleanups += 1;
    }
  }
  assert(restores == 1);
  assert(cleanups == 1);
}

int main(void) {
  static const MouiDragSmokeForcedAction full_path[] = {
    MOUI_DRAG_SMOKE_FORCED_ACTION_CREATE_TRANSIENT,
    MOUI_DRAG_SMOKE_FORCED_ACTION_MAKE_TRANSIENT_KEY,
    MOUI_DRAG_SMOKE_FORCED_ACTION_ORDER_OUT_TRANSIENT,
    MOUI_DRAG_SMOKE_FORCED_ACTION_RESTORE_PRIMARY,
    MOUI_DRAG_SMOKE_FORCED_ACTION_CLEANUP_TRANSIENT,
  };
  static const MouiDragSmokeForcedAction create_failure_path[] = {
    MOUI_DRAG_SMOKE_FORCED_ACTION_CREATE_TRANSIENT,
    MOUI_DRAG_SMOKE_FORCED_ACTION_RESTORE_PRIMARY,
    MOUI_DRAG_SMOKE_FORCED_ACTION_CLEANUP_TRANSIENT,
  };
  expect_path(-1, full_path, 5);
  expect_path(0, create_failure_path, 3);
  expect_path(1, full_path, 5);
  expect_path(2, full_path, 5);
  expect_path(3, full_path, 5);
  expect_path(4, full_path, 5);
  assert(
    moui_drag_smoke_forced_action_after(
      MOUI_DRAG_SMOKE_FORCED_ACTION_DONE, 0
    ) ==
    MOUI_DRAG_SMOKE_FORCED_ACTION_DONE
  );
  assert(moui_drag_smoke_forced_transition_limit == 1u);
  assert(!moui_drag_smoke_should_force_key_transition(0, 0));
  assert(moui_drag_smoke_should_force_key_transition(1, 0));
  assert(!moui_drag_smoke_should_force_key_transition(1, 1));
  assert(!moui_drag_smoke_should_force_key_transition(1, 2));
  puts("forced-sequence-ok");
  return 0;
}
`,
      "utf8",
    );
    const compiler =
      process.env.CC ?? (process.platform === "darwin" ? "clang" : "cc");
    const compile = spawnSync(
      compiler,
      [
        "-std=c11",
        "-Wall",
        "-Wextra",
        "-Werror",
        harnessPath,
        "-o",
        binaryPath,
      ],
      { encoding: "utf8" },
    );
    assert.equal(
      compile.status,
      0,
      `failed to compile forced-sequence harness: ${compile.stderr}`,
    );
    const run = spawnSync(binaryPath, [], { encoding: "utf8" });
    assert.equal(run.status, 0, `forced-sequence harness failed: ${run.stderr}`);
    assert.match(run.stdout, /^forced-sequence-ok$/m);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("bounded runner executes detached command list, captures separate stdio, and writes only artifacts", async () => {
  const dir = tempDir();
  try {
    const fake = fakeProcess({
      stdout: "MoUI marker passed\n",
      stderr: "fixture warning\n",
    });
    const check = customCheck(
      "custom_pass",
      "custom marker",
      ["MoUI marker passed"],
      ["forbidden marker"],
    );
    const result = await runWithFake(dir, fake, check);
    const report = validateWrittenReport(result);
    assert.equal(report.status, "passed");
    assert.equal(reportExitCode(report.status), 0);
    assert.deepEqual(report.checks[0], {
      name: "custom_pass",
      command: "node custom_pass-fixture.mjs",
      marker: "custom marker",
      status: "passed",
      exitCode: 0,
      signal: null,
      timedOut: false,
      missing: [],
      forbidden: [],
      logPath: path.join(
        dir,
        "artifacts",
        "macos-smokes",
        "custom_pass.log",
      ),
    });
    assert.equal(
      readFileSync(report.checks[0].logPath, "utf8"),
      "MoUI marker passed\nfixture warning\n",
    );
    assert.equal(fake.spawnCalls.length, 1);
    assert.equal(fake.spawnCalls[0].command, "node");
    assert.deepEqual(fake.spawnCalls[0].args, [
      "custom_pass-fixture.mjs",
    ]);
    assert.equal(fake.spawnCalls[0].options.detached, true);
    assert.deepEqual(fake.spawnCalls[0].options.stdio, [
      "ignore",
      "pipe",
      "pipe",
    ]);
    assert.equal(fake.spawnCalls[0].options.cwd, dir);
    assert.equal(
      fake.spawnCalls[0].options.env.MOUI_PDFIUM_DISABLE_PREBUILD_PDFIUM,
      "1",
    );
    assert.ok(fake.killCalls.every(call => call.signal === 0));
    assert.deepEqual(readdirSync(dir), ["artifacts"]);
    assert.deepEqual(
      readdirSync(path.join(dir, "artifacts", "macos-smokes")).sort(),
      ["custom_pass.log", "report.json"],
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("desktop-unavailable output maps to blocked, never passed", async () => {
  const dir = tempDir();
  try {
    const fake = fakeProcess({
      stdout: "CGWindowListCopyWindowInfo failed: no display server\n",
      exitCode: 1,
    });
    const check = customCheck(
      "desktop_blocked",
      "blocked marker",
      ["MoUI marker passed"],
    );
    const result = await runWithFake(dir, fake, check);
    const report = validateWrittenReport(result);
    assert.equal(report.status, "blocked");
    assert.equal(reportExitCode(report.status), 0);
    assert.equal(report.checks[0].status, "blocked");
    assert.equal(report.checks[0].exitCode, 1);
    assert.equal(report.checks[0].timedOut, false);
    assert.deepEqual(report.checks[0].missing, ["MoUI marker passed"]);
    assert.deepEqual(report.checks[0].forbidden, []);
    assert.equal(
      readFileSync(report.checks[0].logPath, "utf8"),
      "CGWindowListCopyWindowInfo failed: no display server\n",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("explicit no-focus diagnostic with clean exit is blocked and never passed", async () => {
  const dir = tempDir();
  try {
    const fake = fakeProcess({
      pid: 5701,
      stderr: NO_FOCUS_DIAGNOSTIC,
      exitCode: 0,
    });
    assert.ok(DRAG_CHECK, "default drag smoke check must be registered");
    const result = await runWithFake(dir, fake, DRAG_CHECK);
    const report = validateWrittenReport(result);
    assert.equal(report.status, "blocked");
    assert.equal(report.evidenceBoundary, EVIDENCE_BOUNDARY);
    assert.equal(reportExitCode(report.status), 0);
    assert.equal(report.checks[0].status, "blocked");
    assert.equal(report.checks[0].exitCode, 0);
    assert.equal(report.checks[0].signal, null);
    assert.equal(report.checks[0].timedOut, false);
    assert.deepEqual(report.checks[0].missing, ["recorded frames"]);
    assert.deepEqual(report.checks[0].forbidden, []);
    const log = readFileSync(report.checks[0].logPath, "utf8");
    assert.equal(log, NO_FOCUS_DIAGNOSTIC);
    assert.doesNotMatch(log, /MoUI macOS drag smoke: frames=/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("retention-failure diagnostics with clean exit are failed, never blocked", async () => {
  const dir = tempDir();
  try {
    const fake = fakeProcess({
      pid: 5705,
      stdout: RETENTION_DIAGNOSTICS,
      stderr: RETENTION_FAILURE_DIAGNOSTIC,
      exitCode: 0,
    });
    const result = await runWithFake(dir, fake, DRAG_CHECK);
    const report = validateWrittenReport(result);
    assert.equal(report.status, "failed");
    assert.equal(report.evidenceBoundary, EVIDENCE_BOUNDARY);
    assert.equal(reportExitCode(report.status), 1);
    assert.equal(report.checks[0].status, "failed");
    assert.equal(report.checks[0].exitCode, 0);
    assert.equal(report.checks[0].signal, null);
    assert.equal(report.checks[0].timedOut, false);
    assert.deepEqual(report.checks[0].missing, ["recorded frames"]);
    assert.deepEqual(report.checks[0].forbidden, [
      "MoUI macOS drag smoke focus retention failed",
    ]);
    const log = readFileSync(report.checks[0].logPath, "utf8");
    assert.ok(log.includes(RETENTION_DIAGNOSTICS));
    assert.ok(log.includes(RETENTION_FAILURE_DIAGNOSTIC));
    assert.doesNotMatch(log, DESKTOP_UNAVAILABLE_PATTERN);
    assert.doesNotMatch(log, /MoUI macOS drag smoke: frames=/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("clean exit with frames=40 marker passes the drag smoke", async () => {
  const dir = tempDir();
  try {
    const fake = fakeProcess({
      pid: 5706,
      stdout: FRAMES_40_MARKER,
      stderr:
        "MoUI macOS drag smoke activation: keyed=1\n" +
        FORCED_TRANSITION_DIAGNOSTIC,
      exitCode: 0,
    });
    const result = await runWithFake(dir, fake, DRAG_CHECK);
    const report = validateWrittenReport(result);
    assert.equal(report.status, "passed");
    assert.equal(report.evidenceBoundary, EVIDENCE_BOUNDARY);
    assert.equal(reportExitCode(report.status), 0);
    assert.equal(report.checks[0].status, "passed");
    assert.equal(report.checks[0].exitCode, 0);
    assert.equal(report.checks[0].signal, null);
    assert.equal(report.checks[0].timedOut, false);
    assert.deepEqual(report.checks[0].missing, []);
    assert.deepEqual(report.checks[0].forbidden, []);
    const log = readFileSync(report.checks[0].logPath, "utf8");
    assert.ok(log.includes(FRAMES_40_MARKER));
    assert.ok(log.includes(FORCED_TRANSITION_DIAGNOSTIC));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("frames marker cannot override a retention-failure diagnostic", async () => {
  const dir = tempDir();
  try {
    const fake = fakeProcess({
      pid: 5709,
      stdout: FRAMES_40_MARKER,
      stderr: RETENTION_FAILURE_DIAGNOSTIC,
      exitCode: 0,
    });
    const result = await runWithFake(dir, fake, DRAG_CHECK);
    const report = validateWrittenReport(result);
    assert.equal(report.status, "failed");
    assert.equal(report.evidenceBoundary, EVIDENCE_BOUNDARY);
    assert.equal(reportExitCode(report.status), 1);
    assert.equal(report.checks[0].status, "failed");
    assert.equal(report.checks[0].exitCode, 0);
    assert.equal(report.checks[0].timedOut, false);
    assert.deepEqual(report.checks[0].missing, []);
    assert.deepEqual(report.checks[0].forbidden, [
      "MoUI macOS drag smoke focus retention failed",
    ]);
    const log = readFileSync(report.checks[0].logPath, "utf8");
    assert.ok(log.includes(FRAMES_40_MARKER));
    assert.ok(log.includes(RETENTION_FAILURE_DIAGNOSTIC));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("timeout without recorded frames remains failed for the drag smoke", async () => {
  const dir = tempDir();
  try {
    const fake = fakeProcess({
      pid: 5707,
      stdout: "MoUI macOS drag smoke activation: keyed=1\n",
      hang: true,
      ignoreTerm: true,
    });
    const result = await runWithFake(dir, fake, DRAG_CHECK, {
      timeoutMs: 40,
      graceMs: 70,
      killPollMs: 5,
      killWaitMs: 200,
      drainMs: 20,
    });
    const report = validateWrittenReport(result);
    assert.equal(report.status, "failed");
    assert.equal(reportExitCode(report.status), 1);
    assert.equal(report.checks[0].status, "failed");
    assert.equal(report.checks[0].exitCode, null);
    assert.equal(report.checks[0].timedOut, true);
    assert.equal(report.checks[0].signal, "SIGKILL");
    assert.deepEqual(report.checks[0].missing, ["recorded frames"]);
    assert.deepEqual(report.checks[0].forbidden, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("truncated desktop-unavailable output remains failed rather than blocked", async () => {
  const dir = tempDir();
  try {
    const fake = fakeProcess({
      pid: 5708,
      stdout:
        "CGWindowListCopyWindowInfo failed: no display server\n" +
        "A".repeat(200),
      exitCode: 0,
    });
    const result = await runWithFake(dir, fake, DRAG_CHECK, {
      maxOutputBytes: 64,
    });
    const report = validateWrittenReport(result);
    assert.equal(report.status, "failed");
    assert.equal(reportExitCode(report.status), 1);
    assert.equal(report.checks[0].status, "failed");
    assert.equal(report.checks[0].exitCode, 0);
    assert.equal(report.checks[0].timedOut, false);
    assert.deepEqual(report.checks[0].missing, ["recorded frames"]);
    const log = readFileSync(report.checks[0].logPath, "utf8");
    assert.match(log, /no display server/);
    assert.equal(Buffer.byteLength(log, "utf8"), 64);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("blocked no-focus exit still cleans a leftover process group", async () => {
  const dir = tempDir();
  try {
    const fake = fakeProcess({
      pid: 5702,
      stderr: NO_FOCUS_DIAGNOSTIC,
      exitCode: 0,
      leftoverGroup: true,
    });
    const result = await runWithFake(dir, fake, DRAG_CHECK);
    const report = validateWrittenReport(result);
    assert.equal(report.status, "blocked");
    assert.equal(report.checks[0].status, "blocked");
    assert.ok(
      fake.killCalls.some(
        call => call.pid === -5702 && call.signal === "SIGTERM",
      ),
    );
    assert.ok(
      fake.killCalls.some(
        call => call.pid === -5702 && call.signal === "SIGKILL",
      ),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("desktop-unavailable output during a real timeout remains failed", async () => {
  const dir = tempDir();
  try {
    const fake = fakeProcess({
      pid: 5703,
      stdout: "partial stdout before timeout\n",
      stderr: NO_FOCUS_DIAGNOSTIC,
      hang: true,
      ignoreTerm: true,
    });
    const result = await runWithFake(dir, fake, DRAG_CHECK, {
      timeoutMs: 40,
      graceMs: 70,
      killPollMs: 5,
      killWaitMs: 200,
      drainMs: 20,
    });
    const report = validateWrittenReport(result);
    assert.equal(report.status, "failed");
    assert.equal(reportExitCode(report.status), 1);
    assert.equal(report.checks[0].status, "failed");
    assert.equal(report.checks[0].timedOut, true);
    assert.equal(report.checks[0].exitCode, null);
    assert.equal(report.checks[0].signal, "SIGKILL");
    assert.deepEqual(report.checks[0].missing, ["recorded frames"]);
    const log = readFileSync(report.checks[0].logPath, "utf8");
    assert.match(log, /partial stdout before timeout/);
    assert.ok(log.includes(NO_FOCUS_DIAGNOSTIC));
    assert.ok(
      fake.killCalls.some(
        call => call.pid === -5703 && call.signal === "SIGTERM",
      ),
    );
    assert.ok(
      fake.killCalls.some(
        call => call.pid === -5703 && call.signal === "SIGKILL",
      ),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("clean exit without the frames marker remains failed", async () => {
  const dir = tempDir();
  try {
    const fake = fakeProcess({
      stdout: "MoUI macOS drag smoke activation: keyed=1\n",
      exitCode: 0,
    });
    const result = await runWithFake(dir, fake, DRAG_CHECK);
    const report = validateWrittenReport(result);
    assert.equal(report.status, "failed");
    assert.equal(reportExitCode(report.status), 1);
    assert.equal(report.checks[0].status, "failed");
    assert.equal(report.checks[0].exitCode, 0);
    assert.equal(report.checks[0].timedOut, false);
    assert.deepEqual(report.checks[0].missing, ["recorded frames"]);
    assert.deepEqual(report.checks[0].forbidden, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("partial frames output before timeout is preserved and still fails", async () => {
  const dir = tempDir();
  try {
    const partialFrames =
      "MoUI macOS drag smoke: frames=7 p50_ms=8.0 p95_ms=9.0 max_ms=10.0 fps=120.0\n";
    const fake = fakeProcess({
      pid: 5704,
      stdout: partialFrames,
      stderr: "partial stderr before timeout\n",
      hang: true,
      ignoreTerm: true,
    });
    const result = await runWithFake(dir, fake, DRAG_CHECK, {
      timeoutMs: 40,
      graceMs: 70,
      killPollMs: 5,
      killWaitMs: 200,
      drainMs: 20,
    });
    const report = validateWrittenReport(result);
    assert.equal(report.status, "failed");
    assert.equal(report.checks[0].status, "failed");
    assert.equal(report.checks[0].timedOut, true);
    assert.equal(report.checks[0].signal, "SIGKILL");
    assert.deepEqual(report.checks[0].missing, []);
    assert.deepEqual(report.checks[0].forbidden, []);
    const log = readFileSync(report.checks[0].logPath, "utf8");
    assert.ok(log.includes(partialFrames));
    assert.match(log, /partial stderr before timeout/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("non-matching process failure is reported as failed", async () => {
  const dir = tempDir();
  try {
    const fake = fakeProcess({
      stderr: "smoke exited unexpectedly\n",
      exitCode: 3,
    });
    const check = customCheck(
      "nonmatching_failure",
      "failed marker",
      ["MoUI marker passed"],
    );
    const result = await runWithFake(dir, fake, check);
    const report = validateWrittenReport(result);
    assert.equal(report.status, "failed");
    assert.equal(reportExitCode(report.status), 1);
    assert.equal(report.checks[0].status, "failed");
    assert.equal(report.checks[0].exitCode, 3);
    assert.equal(report.checks[0].timedOut, false);
    assert.deepEqual(report.checks[0].missing, ["MoUI marker passed"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("missing required and forbidden markers are reported without passing", async () => {
  const dir = tempDir();
  try {
    const fake = fakeProcess({
      stdout: "forbidden marker found\n",
      exitCode: 0,
    });
    const check = customCheck(
      "marker_reporting",
      "marker mismatch",
      ["required marker"],
      ["forbidden marker"],
    );
    const result = await runWithFake(dir, fake, check);
    const report = validateWrittenReport(result);
    assert.equal(report.status, "failed");
    assert.equal(reportExitCode(report.status), 1);
    assert.equal(report.checks[0].status, "failed");
    assert.equal(report.checks[0].exitCode, 0);
    assert.equal(report.checks[0].timedOut, false);
    assert.deepEqual(report.checks[0].missing, ["required marker"]);
    assert.deepEqual(report.checks[0].forbidden, ["forbidden marker"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("timed-out injected process escalates to SIGKILL and fails with partial output", async () => {
  const dir = tempDir();
  try {
    const fake = fakeProcess({
      pid: 5501,
      stdout: "partial stdout before timeout\n",
      stderr: "partial stderr before timeout\n",
      hang: true,
      ignoreTerm: true,
    });
    const check = customCheck(
      "injected_timeout",
      "timeout marker",
      ["MoUI marker passed"],
    );
    const startedAt = Date.now();
    const result = await runWithFake(dir, fake, check, {
      timeoutMs: 40,
      graceMs: 70,
      killPollMs: 5,
      killWaitMs: 200,
      drainMs: 20,
    });
    const elapsedMs = Date.now() - startedAt;
    const report = validateWrittenReport(result);
    assert.equal(report.status, "failed");
    assert.equal(reportExitCode(report.status), 1);
    assert.equal(report.checks[0].status, "failed");
    assert.equal(report.checks[0].timedOut, true);
    assert.equal(report.checks[0].exitCode, null);
    assert.equal(report.checks[0].signal, "SIGKILL");
    assert.deepEqual(report.checks[0].missing, ["MoUI marker passed"]);
    assert.ok(elapsedMs >= 100);
    assert.ok(elapsedMs < 1000);
    assert.ok(
      fake.killCalls.some(
        call => call.pid === -5501 && call.signal === "SIGTERM",
      ),
    );
    assert.ok(
      fake.killCalls.some(
        call => call.pid === -5501 && call.signal === "SIGKILL",
      ),
    );
    const log = readFileSync(report.checks[0].logPath, "utf8");
    assert.match(log, /partial stdout before timeout/);
    assert.match(log, /partial stderr before timeout/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("normal finish also cleans a leftover process group", async () => {
  const dir = tempDir();
  try {
    const fake = fakeProcess({
      pid: 5601,
      stdout: "MoUI marker passed\n",
      exitCode: 0,
      leftoverGroup: true,
    });
    const check = customCheck(
      "normal_cleanup",
      "normal marker",
      ["MoUI marker passed"],
    );
    const startedAt = Date.now();
    const result = await runWithFake(dir, fake, check, {
      timeoutMs: 100,
      graceMs: 60,
      killPollMs: 5,
      killWaitMs: 150,
    });
    const elapsedMs = Date.now() - startedAt;
    const report = validateWrittenReport(result);
    assert.equal(report.status, "passed");
    assert.equal(report.checks[0].status, "passed");
    assert.equal(report.checks[0].timedOut, false);
    assert.equal(report.checks[0].exitCode, 0);
    assert.ok(elapsedMs >= 50);
    assert.ok(elapsedMs < 1000);
    assert.ok(
      fake.killCalls.some(
        call => call.pid === -5601 && call.signal === "SIGTERM",
      ),
    );
    assert.ok(
      fake.killCalls.some(
        call => call.pid === -5601 && call.signal === "SIGKILL",
      ),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("output capture is bounded and preserves partial output", async () => {
  const dir = tempDir();
  try {
    const fake = fakeProcess({
      stdout: "A".repeat(200),
      stderr: "B".repeat(200),
    });
    const check = customCheck(
      "bounded_output",
      "bounded marker",
      ["AAAA"],
    );
    const result = await runWithFake(dir, fake, check, {
      maxOutputBytes: 64,
    });
    const report = validateWrittenReport(result);
    assert.equal(report.status, "failed");
    assert.equal(report.checks[0].status, "failed");
    assert.equal(report.checks[0].exitCode, 0);
    assert.equal(report.checks[0].timedOut, false);
    assert.deepEqual(report.checks[0].missing, []);
    const log = readFileSync(report.checks[0].logPath, "utf8");
    assert.equal(Buffer.byteLength(log, "utf8"), 64);
    assert.equal(log, "A".repeat(64));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error?.code === "ESRCH" || error?.code === "ENOENT") return false;
    return error?.code === "EPERM";
  }
}

function processGroupAlive(pid) {
  try {
    process.kill(-pid, 0);
    return true;
  } catch (error) {
    if (error?.code === "ESRCH" || error?.code === "ENOENT") return false;
    return error?.code === "EPERM";
  }
}

async function assertNoFixtureSurvivors(childPid, grandchildPid) {
  const deadline = Date.now() + 1_500;
  while (
    Date.now() < deadline &&
    (pidAlive(grandchildPid) ||
      pidAlive(childPid) ||
      processGroupAlive(childPid))
  ) {
    await new Promise(resolveDelay => setTimeout(resolveDelay, 25));
  }
  assert.equal(pidAlive(grandchildPid), false, "fixture grandchild survived");
  assert.equal(pidAlive(childPid), false, "fixture child survived");
  assert.equal(processGroupAlive(childPid), false, "fixture group survived");
}

test(
  "real POSIX process-tree fixture times out within the bounded window and leaves no survivors",
  { skip: process.platform === "win32" },
  async () => {
    const dir = tempDir();
    let childPid = null;
    let grandchildPid = null;
    try {
      const timeoutMs = 300;
      const graceMs = 300;
      const check = {
        name: "hang_fixture",
        marker: "fixture partial output",
        command: [process.execPath, fixturePath],
        required: ["PARTIAL_FIXTURE_OUTPUT"],
        forbidden: [],
      };
      const startedAt = Date.now();
      const result = await runMacosSmokes({
        repoRoot: dir,
        outDir: path.join(dir, "artifacts", "macos-smokes"),
        checks: [check],
        timeoutMs,
        graceMs,
        killPollMs: 15,
        killWaitMs: 1_000,
        drainMs: 60,
        printOutput: false,
      });
      const elapsedMs = Date.now() - startedAt;
      const report = validateWrittenReport(result);
      assert.equal(report.status, "failed");
      assert.equal(reportExitCode(report.status), 1);
      const failed = report.checks[0];
      assert.equal(failed.status, "failed");
      assert.equal(failed.timedOut, true);
      assert.equal(failed.exitCode, null);
      assert.equal(failed.signal, "SIGTERM");
      assert.deepEqual(failed.missing, []);
      assert.deepEqual(failed.forbidden, []);
      const log = readFileSync(failed.logPath, "utf8");
      assert.match(log, /PARTIAL_FIXTURE_OUTPUT/);
      assert.match(log, /HANG_FIXTURE_STDERR_HELD_OPEN/);
      const childMatch = log.match(/HANG_FIXTURE_CHILD_PID=(\d+)/);
      const grandchildMatch = log.match(/HANG_FIXTURE_GRANDCHILD_PID=(\d+)/);
      assert.ok(childMatch, "fixture child PID was not captured");
      assert.ok(grandchildMatch, "fixture grandchild PID was not captured");
      childPid = Number(childMatch[1]);
      grandchildPid = Number(grandchildMatch[1]);
      assert.ok(elapsedMs >= timeoutMs + graceMs - 80);
      assert.ok(elapsedMs < timeoutMs + graceMs + 1_500);
      await assertNoFixtureSurvivors(childPid, grandchildPid);
    } finally {
      if (childPid && Number.isInteger(childPid)) {
        try {
          process.kill(-childPid, "SIGKILL");
        } catch {
          // Best-effort fixture cleanup.
        }
      }
      if (grandchildPid && Number.isInteger(grandchildPid)) {
        try {
          process.kill(grandchildPid, "SIGKILL");
        } catch {
          // Best-effort fixture cleanup.
        }
      }
      rmSync(dir, { recursive: true, force: true });
    }
  },
);
