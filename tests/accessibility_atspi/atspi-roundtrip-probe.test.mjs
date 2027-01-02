import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import test from "node:test";

import {
  runAtspiRoundtripProbe,
} from "../../scripts/accessibility-atspi/atspi-roundtrip-probe.mjs";
import {
  EVIDENCE_BOUNDARY,
  LEGACY_EVIDENCE_BOUNDARY,
} from "../../scripts/accessibility-atspi/report-schema.mjs";
import {
  makeLegacyObservation,
  makeObservation,
  makeSessionResult,
} from "./roundtrip-fixture.mjs";
import {
  validateAtspiRoundtripReport,
} from "../../scripts/accessibility-atspi/validate-report.mjs";

const PARENT_BUS = "unix:path=/run/user/1000/bus";

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "moui-atspi-probe-test-"));
}

function runOk(stdout, overrides = {}) {
  return {
    stdout,
    stderr: "",
    status: 0,
    signal: null,
    error: null,
    timedOut: false,
    ...overrides,
  };
}

function mockSpawn(wrapperHandler, preflightOverrides = {}) {
  const calls = [];
  const spawn = (command, args, optionsArg) => {
    calls.push({ command, args, env: optionsArg?.env });
    if (Object.hasOwn(preflightOverrides, command)) {
      return preflightOverrides[command](command, args, optionsArg);
    }
    if (command === "sh") {
      return runOk("");
    }
    if (command === "python3") {
      return runOk("GI_GTK3_ATSPI2_OK\n");
    }
    if (command === "dpkg-query") {
      return runOk("2:21.1.12-1ubuntu1.9\n");
    }
    if (command === "dbus-run-session") {
      return runOk("dbus-run-session 1.14.10\n");
    }
    if (command === "xvfb-run") {
      return wrapperHandler(args, optionsArg);
    }
    throw new Error(`unexpected command ${command}`);
  };
  spawn.calls = calls;
  return spawn;
}

function resultPathFrom(args) {
  const index = args.indexOf("--result");
  assert.ok(index >= 0, "wrapper args must include --result");
  return args[index + 1];
}

function writeSession(args, sessionResult) {
  fs.writeFileSync(resultPathFrom(args), JSON.stringify(sessionResult));
}

function runFixture(options = {}) {
  const outDir = options.outDir ?? tempDir();
  const result = runAtspiRoundtripProbe({
    outDir,
    hostPlatform: "linux",
    parentSessionBusAddress: PARENT_BUS,
    ...options,
  });
  return { ...result, outDir };
}

function defaultPassedWrapper() {
  let wrapperIndex = 0;
  return (args, optionsArg) => {
    const index = wrapperIndex++;
    const display = index === 0 ? ":101" : ":102";
    const runtimeDir = optionsArg.env.XDG_RUNTIME_DIR;
    const sessionResult = makeSessionResult({
      runtimeDir,
      display,
      appPid: 900101 + index * 100,
      clientPid: 900102 + index * 100,
    });
    writeSession(args, sessionResult);
    return runOk("APP_READY\nAPP_CLICKED\n");
  };
}

test("passes stable repeats with mock observed sessions and removes private runtime dirs", () => {
  const dir = tempDir();
  try {
    const spawn = mockSpawn(defaultPassedWrapper());
    const result = runFixture({ outDir: dir, spawnSync: spawn });
    assert.equal(result.status, "passed");
    assert.equal(result.exitCode, 0);
    assert.equal(result.summary.repeatStable, true);
    assert.equal(result.summary.observationsIdentical, true);
    assert.equal(result.summary.checksumsEqual, true);
    assert.equal(result.summary.checksum, result.summary.repeatChecksum);
    assert.equal(result.summary.pairValidation.valid, true);
    assert.equal(result.reports[0].status, "passed");
    assert.equal(result.reports[1].status, "passed");
    assert.equal(result.reports[0].evidenceBoundary, EVIDENCE_BOUNDARY);
    assert.equal(result.reports[0].claims.screenReaderCertified, false);
    assert.equal(result.reports[0].claims.deliveredAccessibilityEventsObserved, true);
    assert.equal(result.reports[0].observation.events.length, 3);
    assert.equal(result.reports[0].observation.eventListener.gateEventCount, 2);
    assert.equal(result.reports[0].observation.eventListener.pollingInferenceUsed, false);
    assert.equal(validateAtspiRoundtripReport(result.reports[0]).valid, true);
    assert.equal(validateAtspiRoundtripReport(result.reports[1]).valid, true);
    assert.equal(spawn.calls.length, 6);
    assert.equal(spawn.calls.filter(call => call.command === "xvfb-run").length, 2);
    const runtimeDirs = result.reports.map(
      report => report.environment.runtime.privateRuntimeDir,
    );
    assert.notEqual(runtimeDirs[0], runtimeDirs[1]);
    for (const runtimeDir of runtimeDirs) {
      assert.match(runtimeDir, /^\/tmp\/moui-atspi-/);
      assert.equal(fs.existsSync(runtimeDir), false);
    }
    for (const wrapperCall of spawn.calls.filter(call => call.command === "xvfb-run")) {
      assert.equal(
        wrapperCall.env.MOUI_ATSPI_PARENT_SESSION_BUS_ADDRESS,
        PARENT_BUS,
      );
      assert.equal(wrapperCall.env.XDG_RUNTIME_DIR, wrapperCall.env.MOUI_ATSPI_RUNTIME_DIR);
    }
    for (const reportPath of result.reportPaths) {
      assert.equal(fs.existsSync(reportPath), true);
      const onDisk = JSON.parse(fs.readFileSync(reportPath, "utf8"));
      assert.equal(onDisk.status, "passed");
      assert.equal(validateAtspiRoundtripReport(onDisk).valid, true);
    }
    assert.match(fs.readFileSync(result.logPaths[0], "utf8"), /APP_READY/);
    assert.match(fs.readFileSync(result.logPaths[0], "utf8"), /cleanup: complete=true/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("platform mismatch emits an explicit SKIP pair without invoking helpers", () => {
  const dir = tempDir();
  try {
    const spawn = mockSpawn(() => {
      throw new Error("wrapper must not run off Linux");
    });
    const result = runFixture({
      outDir: dir,
      hostPlatform: "darwin",
      spawnSync: spawn,
    });
    assert.equal(result.status, "skipped");
    assert.equal(result.exitCode, 0);
    assert.equal(spawn.calls.length, 0);
    assert.equal(result.summary.repeatStable, false);
    assert.equal(result.summary.checksum, null);
    for (const report of result.reports) {
      assert.equal(report.status, "skipped");
      assert.equal(report.stage, "platform");
      assert.match(report.reason, /^SKIP:/);
      assert.equal(validateAtspiRoundtripReport(report).valid, true);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("missing host tools and GI modules emit explicit tooling SKIPs", () => {
  const dir = tempDir();
  try {
    const missingToolSpawn = mockSpawn(defaultPassedWrapper(), {
      sh: () => runOk("missing:xvfb-run\n", { status: 1, stderr: "missing:xvfb-run\n" }),
    });
    const missingTools = runFixture({
      outDir: dir,
      spawnSync: missingToolSpawn,
    });
    assert.equal(missingTools.status, "skipped");
    assert.equal(missingTools.exitCode, 0);
    assert.equal(missingTools.reports[0].stage, "tooling");
    assert.match(missingTools.reports[0].reason, /^SKIP:/);
    assert.match(missingTools.reports[0].reason, /missing:xvfb-run/);
    assert.equal(missingTools.summary.pairValidation.valid, true);

    const missingGiSpawn = mockSpawn(defaultPassedWrapper(), {
      python3: () =>
        runOk("ModuleNotFoundError: No module named 'gi'\n", {
          status: 1,
          stderr: "ModuleNotFoundError: No module named 'gi'\n",
        }),
    });
    const missingGi = runFixture({ outDir: dir, spawnSync: missingGiSpawn });
    assert.equal(missingGi.status, "skipped");
    assert.equal(missingGi.exitCode, 0);
    assert.equal(missingGi.reports[0].stage, "tooling");
    assert.match(missingGi.reports[0].reason, /Python GI modules/);
    assert.match(missingGi.reports[0].reason, /ModuleNotFoundError/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Xvfb wrapper failures are explicit display SKIPs, not passes", () => {
  const dir = tempDir();
  try {
    const spawn = mockSpawn(() =>
      runOk("", {
        status: 1,
        stderr: "xvfb-run: error: Xvfb failed to start\n",
      }),
    );
    const result = runFixture({ outDir: dir, spawnSync: spawn });
    assert.equal(result.status, "skipped");
    assert.equal(result.exitCode, 0);
    assert.equal(result.summary.checksum, null);
    for (const report of result.reports) {
      assert.equal(report.status, "skipped");
      assert.equal(report.stage, "display");
      assert.match(report.reason, /^SKIP:/);
      assert.match(report.reason, /Xvfb/);
      assert.equal(report.observation, null);
      assert.equal(report.checksum, null);
      assert.equal(validateAtspiRoundtripReport(report).valid, true);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("private DBus wrapper failures are explicit bus SKIPs, not passes", () => {
  const dir = tempDir();
  try {
    const spawn = mockSpawn(() =>
      runOk("", {
        status: 1,
        stderr: "dbus-run-session: failed to start dbus-daemon\n",
      }),
    );
    const result = runFixture({ outDir: dir, spawnSync: spawn });
    assert.equal(result.status, "skipped");
    assert.equal(result.exitCode, 0);
    assert.equal(result.summary.checksum, null);
    for (const report of result.reports) {
      assert.equal(report.status, "skipped");
      assert.equal(report.stage, "bus");
      assert.match(report.reason, /^SKIP:/);
      assert.match(report.reason, /private dbus-run-session bus/);
      assert.equal(validateAtspiRoundtripReport(report).valid, true);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("bridge, app-discovery, and action-invocation misses emit explicit stage SKIPs", () => {
  const dir = tempDir();
  try {
    for (const [stage, reason] of [
      ["bridge", "SKIP: org.a11y.atspi.Registry is not active"],
      ["app-discovery", "SKIP: GTK3 accessible application discovery failed"],
      ["action-invocation", "SKIP: button node exposes no AT-SPI Action interface"],
    ]) {
      const spawn = mockSpawn((args, optionsArg) => {
        writeSession(
          args,
          makeSessionResult({
            runtimeDir: optionsArg.env.XDG_RUNTIME_DIR,
            display: ":101",
            status: "skipped",
            stage,
            reason,
          }),
        );
        return runOk(`SKIP_STAGE ${stage}\n`);
      });
      const result = runFixture({ outDir: dir, spawnSync: spawn });
      assert.equal(result.status, "skipped");
      assert.equal(result.exitCode, 0);
      assert.equal(result.summary.status, "skipped");
      assert.equal(result.summary.repeatStable, false);
      for (const report of result.reports) {
        assert.equal(report.status, "skipped");
        assert.equal(report.stage, stage);
        assert.equal(report.reason, reason);
        assert.equal(report.observation, null);
        assert.equal(report.checksum, null);
        assert.equal(validateAtspiRoundtripReport(report).valid, true);
      }
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("event-delivery failures emit repeat-identical legacy partial-roundtrip SKIPs", () => {
  const dir = tempDir();
  try {
    const reason =
      "SKIP: live AT-SPI2 event delivery blocked: no delivered probe-label event causally matched the idle-to-activated accessible name/text change; rawEventCount=0; scopedEventCount=0; unrelatedEventCount=0";
    let wrapperIndex = 0;
    const spawn = mockSpawn((args, optionsArg) => {
      const display = wrapperIndex++ === 0 ? ":101" : ":102";
      writeSession(
        args,
        makeSessionResult({
          runtimeDir: optionsArg.env.XDG_RUNTIME_DIR,
          display,
          status: "skipped",
          stage: "event-delivery",
          reason,
          observation: makeLegacyObservation(),
        }),
      );
      return runOk("event gate blocked\n");
    });
    const result = runFixture({ outDir: dir, spawnSync: spawn });
    assert.equal(result.status, "skipped");
    assert.equal(result.exitCode, 0);
    assert.equal(result.summary.status, "skipped");
    assert.equal(result.summary.evidenceBoundary, LEGACY_EVIDENCE_BOUNDARY);
    assert.equal(result.summary.repeatStable, true);
    assert.equal(result.summary.checksum, result.summary.repeatChecksum);
    assert.notEqual(result.summary.checksum, null);
    for (const report of result.reports) {
      assert.equal(report.status, "skipped");
      assert.equal(report.stage, "event-delivery");
      assert.equal(report.reason, reason);
      assert.equal(report.evidenceBoundary, LEGACY_EVIDENCE_BOUNDARY);
      assert.equal(report.observation.eventObservationUsed, false);
      assert.deepEqual(report.observation.events, []);
      assert.equal(report.claims.platformAccessibilityRoundtripObserved, true);
      assert.equal(
        Object.hasOwn(report.claims, "deliveredAccessibilityEventsObserved"),
        false,
      );
      assert.equal(validateAtspiRoundtripReport(report).valid, true);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("partial observations reported as passed are downgraded and fail validation", () => {
  const dir = tempDir();
  try {
    const spawn = mockSpawn((args, optionsArg) => {
      const observation = makeObservation();
      observation.tree.after[3].name = "Probe status: idle";
      observation.tree.after[3].text = "Probe status: idle";
      observation.stateChange.labelNameAfter = "Probe status: idle";
      observation.stateChange.labelTextAfter = "Probe status: idle";
      observation.stateChange.nameChanged = false;
      observation.stateChange.textChanged = false;
      observation.stateChange.changed = false;
      writeSession(
        args,
        makeSessionResult({
          runtimeDir: optionsArg.env.XDG_RUNTIME_DIR,
          display: ":101",
          observation,
        }),
      );
      return runOk("partial observation\n");
    });
    const result = runFixture({ outDir: dir, spawnSync: spawn });
    assert.equal(result.status, "failed");
    assert.equal(result.exitCode, 1);
    assert.equal(result.summary.status, "failed");
    for (const report of result.reports) {
      assert.equal(report.status, "failed");
      assert.equal(report.observation, null);
      assert.equal(report.checksum, null);
      assert.equal(report.claims.platformAccessibilityRoundtripObserved, false);
      assert.match(report.reason, /session evidence failed strict report validation/);
      assert.equal(validateAtspiRoundtripReport(report).valid, false);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("missing or malformed session results fail closed", () => {
  const dir = tempDir();
  try {
    const missing = mockSpawn(() => runOk("APP_READY\n"));
    const missingResult = runFixture({ outDir: dir, spawnSync: missing });
    assert.equal(missingResult.status, "failed");
    assert.equal(missingResult.exitCode, 1);
    assert.equal(missingResult.reports[0].status, "failed");
    assert.match(missingResult.reports[0].reason, /without writing a session result/);

    const malformed = mockSpawn(args => {
      fs.writeFileSync(resultPathFrom(args), "{not-json");
      return runOk("malformed\n");
    });
    const malformedResult = runFixture({ outDir: dir, spawnSync: malformed });
    assert.equal(malformedResult.status, "failed");
    assert.equal(malformedResult.exitCode, 1);
    assert.equal(malformedResult.reports[0].status, "failed");
    assert.match(malformedResult.reports[0].reason, /could not be parsed/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("wrapper timeouts fail even when display-unavailable text is present", () => {
  const dir = tempDir();
  try {
    const spawn = mockSpawn(() =>
      runOk("xvfb-run: error: Xvfb failed to start\n", {
        status: null,
        stderr: "xvfb-run: error: Xvfb failed to start\n",
        timedOut: true,
      }),
    );
    const result = runFixture({ outDir: dir, spawnSync: spawn });
    assert.equal(result.status, "failed");
    assert.equal(result.exitCode, 1);
    assert.equal(result.summary.status, "failed");
    for (const report of result.reports) {
      assert.equal(report.status, "failed");
      assert.match(report.reason, /timed out/);
      assert.equal(report.observation, null);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("nonzero wrapper exits fail even when the session result says passed or skipped", () => {
  const dir = tempDir();
  try {
    for (const status of ["passed", "skipped"]) {
      const spawn = mockSpawn((args, optionsArg) => {
        writeSession(
          args,
          makeSessionResult({
            runtimeDir: optionsArg.env.XDG_RUNTIME_DIR,
            display: ":101",
            status,
            stage: status === "skipped" ? "display" : null,
            reason:
              status === "skipped"
                ? "SKIP: Xvfb DISPLAY unavailable"
                : "observed AT-SPI2 round trip",
          }),
        );
        return runOk("wrapper failed after result\n", {
          status: 2,
          stderr: "wrapper exit failure\n",
        });
      });
      const result = runFixture({ outDir: dir, spawnSync: spawn });
      assert.equal(result.status, "failed");
      assert.equal(result.exitCode, 1);
      assert.equal(result.summary.status, "failed");
      for (const report of result.reports) {
        assert.equal(report.status, "failed");
        assert.match(report.reason, /wrapper exited with error\/status/);
      }
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("incomplete cleanup, leftover processes, and live app PIDs fail the run", () => {
  const dir = tempDir();
  try {
    const incompleteSession = mockSpawn((args, optionsArg) => {
      writeSession(
        args,
        makeSessionResult({
          runtimeDir: optionsArg.env.XDG_RUNTIME_DIR,
          display: ":101",
          cleanupComplete: false,
        }),
      );
      return runOk("cleanup incomplete\n");
    });
    const incomplete = runFixture({
      outDir: dir,
      spawnSync: incompleteSession,
    });
    assert.equal(incomplete.status, "failed");
    assert.equal(incomplete.exitCode, 1);
    assert.match(incomplete.reports[0].reason, /cleanup was incomplete/);
    assert.match(incomplete.reports[0].reason, /cleanupComplete=false/);

    const runtimeNotRemoved = runFixture({
      outDir: dir,
      spawnSync: mockSpawn(defaultPassedWrapper()),
      verifyRuntimeRemoved: () => false,
    });
    assert.equal(runtimeNotRemoved.status, "failed");
    assert.equal(runtimeNotRemoved.exitCode, 1);
    assert.match(runtimeNotRemoved.reports[0].reason, /runtimeRemoved=false/);

    const leftover = runFixture({
      outDir: dir,
      spawnSync: mockSpawn(defaultPassedWrapper()),
      scanRuntimeProcesses: () => [4242],
      terminateProcess: () => false,
    });
    assert.equal(leftover.status, "failed");
    assert.equal(leftover.exitCode, 1);
    assert.match(leftover.reports[0].reason, /leftover=4242/);
    assert.equal(fs.existsSync(leftover.summaryPath), true);

    const liveApp = mockSpawn((args, optionsArg) => {
      writeSession(
        args,
        makeSessionResult({
          runtimeDir: optionsArg.env.XDG_RUNTIME_DIR,
          display: ":101",
          appPid: process.pid,
          clientPid: 900102,
        }),
      );
      return runOk("app still alive\n");
    });
    const liveAppResult = runFixture({
      outDir: dir,
      spawnSync: liveApp,
      terminateProcess: () => false,
    });
    assert.equal(liveAppResult.status, "failed");
    assert.equal(liveAppResult.exitCode, 1);
    assert.match(liveAppResult.reports[0].reason, /cleanup was incomplete/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("repeat checksum or observation mismatch fails the repeat pair", () => {
  const dir = tempDir();
  try {
    let wrapperIndex = 0;
    const spawn = mockSpawn((args, optionsArg) => {
      const index = wrapperIndex++;
      const observation = makeObservation();
      if (index === 1) {
        observation.versions.app.atspiVersion = "2.59.0";
        observation.versions.client.atspiVersion = "2.59.0";
      }
      writeSession(
        args,
        makeSessionResult({
          runtimeDir: optionsArg.env.XDG_RUNTIME_DIR,
          display: index === 0 ? ":101" : ":102",
          appPid: 900101 + index * 100,
          clientPid: 900102 + index * 100,
          observation,
        }),
      );
      return runOk("observed\n");
    });
    const result = runFixture({ outDir: dir, spawnSync: spawn });
    assert.equal(result.status, "failed");
    assert.equal(result.exitCode, 1);
    assert.equal(result.summary.status, "failed");
    assert.equal(result.summary.repeatStable, false);
    assert.equal(result.summary.observationsIdentical, false);
    assert.equal(result.summary.checksumsEqual, false);
    assert.equal(result.summary.pairValidation.valid, false);
    assert.ok(
      result.summary.pairValidation.errors.some(error =>
        error.includes("repeat checksums differ"),
      ),
    );
    assert.equal(validateAtspiRoundtripReport(result.reports[0]).valid, true);
    assert.equal(validateAtspiRoundtripReport(result.reports[1]).valid, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("malformed skip session results fail instead of emitting a skip report", () => {
  const dir = tempDir();
  try {
    const spawn = mockSpawn((args, optionsArg) => {
      writeSession(
        args,
        makeSessionResult({
          runtimeDir: optionsArg.env.XDG_RUNTIME_DIR,
          display: ":101",
          status: "skipped",
          stage: "not-a-stage",
          reason: "no SKIP prefix",
        }),
      );
      return runOk("malformed skip\n");
    });
    const result = runFixture({ outDir: dir, spawnSync: spawn });
    assert.equal(result.status, "failed");
    assert.equal(result.exitCode, 1);
    for (const report of result.reports) {
      assert.equal(report.status, "failed");
      assert.match(report.reason, /without a schema-valid stage\/SKIP: reason/);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
