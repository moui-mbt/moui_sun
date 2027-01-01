import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import {
  existsSync,
  mkdtempSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { test } from "node:test";
import {
  FOCUS_STATE_PROPERTY_CHANNEL,
  HOST_READY_KIND,
} from "../../scripts/windows-accessibility-events/windows-uia-delivery-report-schema.mjs";
import {
  normalizedReportBytes,
} from "../../scripts/windows-accessibility-events/windows-uia-delivery-report-schema.mjs";
import {
  runWindowsDeliveryProbe,
} from "../../scripts/windows-accessibility-events/windows-uia-delivery-probe.mjs";
import {
  validateDeliveryReport,
} from "../../scripts/windows-accessibility-events/validate-windows-uia-delivery-report.mjs";
import {
  callbackLines,
  makeClientResult,
  makeHostResult,
  unrelatedFocusCallback,
} from "./windows-delivery-fixture.mjs";

function argValue(args, key) {
  const index = args.indexOf(key);
  return index >= 0 ? args[index + 1] : null;
}

function fakeChild(pid) {
  const child = new EventEmitter();
  child.pid = pid;
  child.kill = () => {};
  return child;
}

function writeJson(path, value) {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function makeFakeBinaries() {
  const directory = mkdtempSync(join(tmpdir(), "windows-uia-runner-binaries-"));
  const hostBinary = join(directory, "windows-uia-delivered-events-host.exe");
  const clientBinary = join(directory, "windows-uia-delivered-events-client.exe");
  writeFileSync(hostBinary, "mock host binary\n");
  writeFileSync(clientBinary, "mock client binary\n");
  return { hostBinary, clientBinary };
}

function makeMockSpawn({
  callbackContent = callbackLines(),
  clientExitCode = 0,
  hostMalformedJson = false,
  hostTimeout = false,
  treeRevisionBySession = [7, 7],
  hostResultMarker = "REGISTERED",
  clientResultOptions = {},
} = {}) {
  let hostIndex = 0;
  let clientIndex = 0;
  return (command, args) => {
    const isHost = basename(command) === "windows-uia-delivered-events-host.exe";
    const isClient = basename(command) === "windows-uia-delivered-events-client.exe";
    if (!isHost && !isClient) {
      throw new Error(`unexpected mock command: ${command}`);
    }
    if (isHost) {
      hostIndex += 1;
      const session = hostIndex;
      const pid = 4100 + session * 100;
      const child = fakeChild(pid);
      const runId = argValue(args, "--run-id");
      const hostReady = argValue(args, "--host-ready");
      const registered = argValue(args, "--client-registered");
      const actions = argValue(args, "--actions-done");
      const clientResultPath = argValue(args, "--client-result");
      const hostResultPath = argValue(args, "--host-result");
      const sessionFacts = () => ({
        hostPid: pid,
        clientPid: pid + 1100,
        hostHwndHex: `0x000000000000${(0x1234 + session * 0x111).toString(16).padStart(4, "0")}`,
        hostHwndDecimal: String(0x1234 + session * 0x111),
        providerHex: `0x000000000000${(0x5678 + session * 0x111).toString(16).padStart(4, "0")}`,
        providerDecimal: String(0x5678 + session * 0x111),
      });
      if (hostTimeout) {
        return child;
      }
      setTimeout(() => {
        writeJson(hostReady, {
          schemaVersion: 1,
          kind: HOST_READY_KIND,
          runId,
          hostProcessId: pid,
          hostExecutableName: "windows-uia-delivered-events-host.exe",
          hostHwndHex: sessionFacts().hostHwndHex,
          hostHwndDecimal: sessionFacts().hostHwndDecimal,
        });
      }, 5);
      const pollRegistration = () => {
        if (!existsSync(registered)) {
          setTimeout(pollRegistration, 5);
          return;
        }
        const facts = sessionFacts();
        const hostResult = makeHostResult({
          runId,
          hostProcessId: facts.hostPid,
          hostHwndHex: facts.hostHwndHex,
          hostHwndDecimal: facts.hostHwndDecimal,
          providerReturnResultHex: facts.providerHex,
          providerReturnResultDecimal: facts.providerDecimal,
          markerContent: hostResultMarker,
          treeRevision: treeRevisionBySession[Math.min(session - 1, treeRevisionBySession.length - 1)],
        });
        writeFileSync(actions, "ACTIONS_DONE\n");
        if (hostMalformedJson) {
          writeFileSync(hostResultPath, `{"schemaVersion": 1, "kind": "${HOST_READY_KIND}"\n`);
        } else {
          writeJson(hostResultPath, hostResult);
        }
        setTimeout(() => child.emit("exit", 0, null), 5);
      };
      setTimeout(pollRegistration, 5);
      return child;
    }
    clientIndex += 1;
    const session = clientIndex;
    const pid = 5200 + session * 100;
    const child = fakeChild(pid);
    const runId = argValue(args, "--run-id");
    const registered = argValue(args, "--client-registered");
    const actions = argValue(args, "--actions-done");
    const callbacks = argValue(args, "--callbacks");
    const resultPath = argValue(args, "--client-result");
    const hostPid = 4100 + session * 100;
    const hwndHex = `0x000000000000${(0x1234 + session * 0x111).toString(16).padStart(4, "0")}`;
    const hwndDecimal = String(0x1234 + session * 0x111);
    setTimeout(() => writeFileSync(registered, `${hostResultMarker}\n`), 5);
    const pollActions = () => {
      if (!existsSync(actions)) {
        setTimeout(pollActions, 5);
        return;
      }
      writeFileSync(callbacks, callbackContent);
      writeJson(resultPath, makeClientResult({
        runId,
        hostProcessId: hostPid,
        clientProcessId: pid,
        hostHwndHex: hwndHex,
        hostHwndDecimal: hwndDecimal,
        markerContent: "REGISTERED",
        ...clientResultOptions,
      }));
      setTimeout(() => child.emit("exit", clientExitCode, null), 5);
    };
    setTimeout(pollActions, 5);
    return child;
  };
}

test("runner produces accepted stable synthetic SKIP on non-Windows and exits zero", async () => {
  const outDir = mkdtempSync(join(tmpdir(), "windows-uia-runner-skip-"));
  const result = await runWindowsDeliveryProbe({
    outDir,
    hostPlatform: "linux",
    baseRunId: "linux",
    now: () => "2026-01-01T00:00:00.000Z",
  });
  assert.equal(result.status, "skipped");
  assert.equal(result.exitCode, 0);
  assert.equal(result.reportPaths.length, 2);
  assert.equal(result.reports.length, 2);
  for (const report of result.reports) {
    assert.equal(validateDeliveryReport(report).valid, true);
    assert.equal(report.status, "skipped");
    assert.equal(report.deliveredEvents, null);
    assert.equal(report.callbacks, null);
    for (const value of Object.values(report.claims)) {
      assert.equal(value, false);
    }
  }
  assert.equal(result.summary.status, "skipped");
  assert.equal(result.summary.exitCode, 0);
  assert.equal(result.summary.repeatStable, true);
  assert.equal(result.summary.normalizedSha256, createHash("sha256")
    .update(normalizedReportBytes(result.reports[0]), "utf8")
    .digest("hex"));
  assert.ok(existsSync(join(outDir, "summary.json")));
});

test("runner rejects run counts other than exactly two", async () => {
  const outDir = mkdtempSync(join(tmpdir(), "windows-uia-runner-count-"));
  await assert.rejects(
    runWindowsDeliveryProbe({
      outDir,
      hostPlatform: "linux",
      runs: 1,
      baseRunId: "bad-count",
    }),
    /exactly 2 runs/,
  );
});

test("runner orchestrates host and separate client, waits registration, and accepts stable delivered evidence", async () => {
  const outDir = mkdtempSync(join(tmpdir(), "windows-uia-runner-pass-"));
  const { hostBinary, clientBinary } = makeFakeBinaries();
  const result = await runWindowsDeliveryProbe({
    outDir,
    hostPlatform: "windows",
    hostBinary,
    clientBinary,
    baseRunId: "pass-run",
    now: () => "2026-01-01T00:00:00.000Z",
    spawnChild: makeMockSpawn(),
  });
  assert.equal(result.status, "passed", result.summary.validationErrors.join("; "));
  assert.equal(result.exitCode, 0);
  assert.equal(result.summary.status, "passed");
  assert.equal(result.summary.repeatStable, true);
  assert.equal(result.summary.normalizedStable, true);
  assert.equal(result.reports[0].status, "passed");
  assert.equal(result.reports[1].status, "passed");
  assert.equal(result.reports[0].registration.handlerRegistrationBeforeHostActions, true);
  assert.equal(result.reports[0].registration.markerContent, "REGISTERED");
  assert.equal(result.reports[0].cleanup.client.cleanupComplete, true);
  assert.deepEqual(result.reports[0].callbacks.callbackCounts, {
    notification: 1,
    focusChanged: 1,
    focusStateProperty: 1,
  });
  assert.equal(
    normalizedReportBytes(result.reports[0]),
    normalizedReportBytes(result.reports[1]),
  );
  assert.equal(result.summary.normalizedSha256, createHash("sha256")
    .update(normalizedReportBytes(result.reports[0]), "utf8")
    .digest("hex"));
  assert.ok(result.logs.includes("pass-run-run-1.host.log"));
  assert.ok(result.logs.includes("pass-run-run-2.client.log"));
  assert.ok(existsSync(join(outDir, "report.json")));
  assert.ok(existsSync(join(outDir, "repeat-report.json")));
  assert.ok(existsSync(join(outDir, "summary.json")));
  assert.equal(validateDeliveryReport(result.reports[0]).valid, true);
});

test("runner accepts delivered notification and focus-state with unrelated global focus diagnostics", async () => {
  const outDir = mkdtempSync(join(tmpdir(), "windows-uia-runner-focus-state-"));
  const { hostBinary, clientBinary } = makeFakeBinaries();
  const channels = ["notification", FOCUS_STATE_PROPERTY_CHANNEL];
  const unrelated = unrelatedFocusCallback();
  const result = await runWindowsDeliveryProbe({
    outDir,
    hostPlatform: "windows",
    hostBinary,
    clientBinary,
    baseRunId: "focus-state-run",
    now: () => "2026-01-01T00:00:00.000Z",
    spawnChild: makeMockSpawn({
      callbackContent: callbackLines(channels),
      clientResultOptions: {
        channels,
        registeredChannels: [
          "notification",
          "focusChanged",
          FOCUS_STATE_PROPERTY_CHANNEL,
        ],
        unrelatedFocusChangedCallbacks: [unrelated],
      },
    }),
  });
  assert.equal(result.status, "passed", result.summary.validationErrors.join("; "));
  assert.equal(result.exitCode, 0);
  assert.equal(result.summary.repeatStable, true);
  for (const report of result.reports) {
    assert.equal(report.status, "passed");
    assert.deepEqual(report.callbacks.callbackCounts, {
      notification: 1,
      focusChanged: 0,
      focusStateProperty: 1,
    });
    assert.deepEqual(report.callbacks.unrelatedFocusChangedCallbacks, [unrelated]);
    assert.equal(report.observation.focusChangedDeliveredObserved, false);
    assert.equal(report.observation.focusStatePropertyDeliveredObserved, true);
  }
  assert.equal(
    normalizedReportBytes(result.reports[0]),
    normalizedReportBytes(result.reports[1]),
  );
});

test("runner fails closed on nonzero client exit and malformed host result", async () => {
  const nonzeroOut = mkdtempSync(join(tmpdir(), "windows-uia-runner-nonzero-"));
  const { hostBinary, clientBinary } = makeFakeBinaries();
  const nonzero = await runWindowsDeliveryProbe({
    outDir: nonzeroOut,
    hostPlatform: "windows",
    hostBinary,
    clientBinary,
    baseRunId: "nonzero",
    timeoutMs: 1000,
    spawnChild: makeMockSpawn({ clientExitCode: 3 }),
  });
  assert.equal(nonzero.status, "failed");
  assert.equal(nonzero.exitCode, 1);
  assert.equal(nonzero.summary.status, "failed");
  assert.equal(nonzero.summary.normalizedSha256, null);
  assert.match(nonzero.summary.validationErrors.join("; "), /exited nonzero|did not exit cleanly/);
  assert.equal(nonzero.reports.every(report => report.status === "failed"), true);

  const malformedOut = mkdtempSync(join(tmpdir(), "windows-uia-runner-malformed-"));
  const malformed = await runWindowsDeliveryProbe({
    outDir: malformedOut,
    hostPlatform: "windows",
    hostBinary,
    clientBinary,
    baseRunId: "malformed",
    timeoutMs: 1000,
    spawnChild: makeMockSpawn({ hostMalformedJson: true }),
  });
  assert.equal(malformed.status, "failed");
  assert.equal(malformed.exitCode, 1);
  assert.match(malformed.summary.validationErrors.join("; "), /malformed JSON/);
});

test("runner fails closed on timeout and never promotes an incomplete host handoff", async () => {
  const outDir = mkdtempSync(join(tmpdir(), "windows-uia-runner-timeout-"));
  const { hostBinary, clientBinary } = makeFakeBinaries();
  const result = await runWindowsDeliveryProbe({
    outDir,
    hostPlatform: "windows",
    hostBinary,
    clientBinary,
    baseRunId: "timeout",
    timeoutMs: 120,
    spawnChild: makeMockSpawn({ hostTimeout: true }),
  });
  assert.equal(result.status, "failed");
  assert.equal(result.exitCode, 1);
  assert.equal(result.summary.status, "failed");
  assert.equal(result.summary.repeatStable, false);
  assert.equal(result.summary.normalizedSha256, null);
  assert.match(result.summary.validationErrors.join("; "), /timed out|timeout/);
  assert.equal(result.reports.every(report => report.status === "failed"), true);
  for (const report of result.reports) {
    assert.equal(report.deliveredEvents, null);
    assert.equal(report.callbacks, null);
  }
});

test("runner fails closed on duplicate callbacks, wrong payload, and fresh-run drift", async () => {
  const { hostBinary, clientBinary } = makeFakeBinaries();
  const duplicateContents =
    `${callbackLines()}${callbackLines().split("\n")[0]}\n`;
  const duplicateOut = mkdtempSync(join(tmpdir(), "windows-uia-runner-duplicate-"));
  const duplicate = await runWindowsDeliveryProbe({
    outDir: duplicateOut,
    hostPlatform: "windows",
    hostBinary,
    clientBinary,
    baseRunId: "duplicate",
    timeoutMs: 1000,
    spawnChild: makeMockSpawn({ callbackContent: duplicateContents }),
  });
  assert.equal(duplicate.status, "failed");
  assert.equal(duplicate.exitCode, 1);
  assert.match(duplicate.summary.validationErrors.join("; "), /duplicate/);

  const wrongPayloadCallback = JSON.parse(callbackLines().split("\n")[0]);
  wrongPayloadCallback.displayString = "wrong announcement";
  const originalCallbackLines = callbackLines().trimEnd().split("\n");
  const wrongOut = mkdtempSync(join(tmpdir(), "windows-uia-runner-wrong-"));
  const wrong = await runWindowsDeliveryProbe({
    outDir: wrongOut,
    hostPlatform: "windows",
    hostBinary,
    clientBinary,
    baseRunId: "wrong",
    timeoutMs: 1000,
    spawnChild: makeMockSpawn({
      callbackContent: `${JSON.stringify(wrongPayloadCallback)}\n${originalCallbackLines.slice(1).join("\n")}\n`,
    }),
  });
  assert.equal(wrong.status, "failed");
  assert.equal(wrong.exitCode, 1);
  assert.match(wrong.summary.validationErrors.join("; "), /displayString must be/);

  const driftOut = mkdtempSync(join(tmpdir(), "windows-uia-runner-drift-"));
  const drift = await runWindowsDeliveryProbe({
    outDir: driftOut,
    hostPlatform: "windows",
    hostBinary,
    clientBinary,
    baseRunId: "drift",
    timeoutMs: 1000,
    spawnChild: makeMockSpawn({ treeRevisionBySession: [7, 8] }),
  });
  assert.equal(drift.status, "failed");
  assert.equal(drift.exitCode, 1);
  assert.equal(drift.summary.repeatStable, false);
  assert.equal(drift.summary.normalizedStable, false);
  assert.equal(drift.summary.normalizedSha256, null);
  assert.equal(drift.reports.every(report => report.status === "failed"), true);
  assert.match(drift.reports[0].reason, /normalized delivery report drifted/);
  assert.equal(validateDeliveryReport(drift.reports[0]).valid, true);
});
