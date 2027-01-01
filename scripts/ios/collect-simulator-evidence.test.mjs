import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  IOS_A11Y_BOUNDARY,
  IOS_A11Y_EXPECTED_OBSERVATION,
  fnv1a64,
} from "../../tools/validate-ios-a11y-report.mjs";
import {
  IOS_CAPABILITY_BOUNDARY,
  IOS_CAPABILITY_CATALOG,
  skippedCapabilityReport,
} from "../../tools/validate-ios-capability-report.mjs";
import {
  IOS_SIMULATOR_EVIDENCE_FILES,
  collectSimulatorEvidence,
  formatCliResult,
  runCli,
} from "./collect-simulator-evidence.mjs";
import {
  passedReportText as passedImeReportText,
  skippedReportText as skippedImeReportText,
} from "../ime-ios/test-fixtures.mjs";

const probesFor = {
  Rect: [
    [0, 0, [255, 255, 255, 255]],
    [20, 32, [26, 89, 242, 255]],
    [57, 24, [242, 38, 38, 255]],
  ],
  RoundedRect: [
    [0, 0, [255, 255, 255, 255]],
    [26, 30, [38, 191, 77, 255]],
    [70, 10, [230, 64, 38, 255]],
    [6, 8, [255, 255, 255, 255]],
  ],
  Gradient: [
    [10, 18, [237, 27, 38, 255]],
    [86, 18, [23, 38, 241, 255]],
    [48, 48, [233, 233, 233, 255]],
    [16, 44, [0, 0, 0, 255]],
  ],
  Shadow: [
    [4, 4, [255, 255, 255, 255]],
    [46, 26, [38, 115, 230, 255]],
    [46, 48, [175, 175, 175, 255]],
  ],
  Text: [
    [12, 24, [0, 0, 0, 255]],
    [30, 24, [0, 0, 0, 255]],
    [80, 10, [255, 255, 255, 255]],
  ],
  Image: [
    [4, 4, [255, 255, 255, 255]],
    [14, 14, [255, 0, 0, 255]],
    [20, 14, [102, 0, 153, 255]],
    [24, 14, [0, 0, 255, 255]],
  ],
  Clip: [
    [0, 0, [255, 255, 255, 255]],
    [18, 16, [26, 89, 242, 255]],
    [54, 18, [38, 191, 77, 255]],
    [80, 8, [26, 89, 242, 255]],
    [78, 30, [242, 51, 38, 255]],
    [80, 14, [26, 89, 242, 255]],
    [12, 12, [26, 89, 242, 255]],
    [20, 20, [242, 51, 38, 255]],
    [26, 26, [38, 191, 77, 255]],
    [90, 10, [255, 255, 255, 255]],
    [78, 10, [26, 89, 242, 255]],
    [86, 14, [242, 51, 38, 255]],
  ],
  Transform: [
    [2, 2, [255, 255, 255, 255]],
    [32, 16, [26, 115, 242, 255]],
    [52, 12, [26, 115, 242, 255]],
    [64, 24, [255, 255, 255, 255]],
  ],
  Opacity: [
    [2, 2, [255, 255, 255, 255]],
    [20, 28, [255, 127, 127, 255]],
    [72, 28, [127, 153, 255, 255]],
  ],
  LayerCompositing: [
    [14, 18, [100, 100, 100, 255]],
    [38, 18, [228, 228, 228, 255]],
    [62, 18, [38, 191, 89, 255]],
    [84, 18, [242, 51, 38, 255]],
    [76, 8, [200, 200, 200, 255]],
  ],
  BlendMode: [
    [14, 18, [100, 100, 100, 255]],
    [38, 18, [228, 228, 228, 255]],
    [62, 18, [188, 188, 188, 255]],
    [86, 18, [100, 100, 100, 255]],
  ],
  FilterEffect: [
    [24, 32, [255, 255, 255, 255]],
    [72, 32, [218, 0, 0, 255]],
    [64, 32, [36, 0, 0, 255]],
    [50, 32, [0, 0, 0, 255]],
  ],
  PathVector: [
    [4, 4, [255, 255, 255, 255]],
    [48, 32, [115, 31, 153, 255]],
    [48, 12, [242, 38, 38, 255]],
  ],
  ShaderEffect: [
    [12, 12, [242, 13, 13, 255]],
    [28, 12, [13, 26, 242, 255]],
    [68, 28, [13, 209, 49, 255]],
    [48, 8, [0, 0, 255, 255]],
  ],
  TextShaping: [
    [12, 24, [0, 0, 0, 255]],
    [36, 28, [0, 0, 0, 255]],
    [20, 8, [255, 255, 255, 255]],
    [80, 10, [255, 255, 255, 255]],
  ],
  EmojiText: [
    [4, 14, [255, 0, 0, 255]],
    [9, 14, [255, 0, 0, 255]],
    [10, 14, [127, 255, 127, 255]],
    [14, 14, [127, 255, 127, 255]],
    [24, 14, [255, 255, 255, 255]],
  ],
  AsyncImage: [
    [4, 4, [255, 255, 255, 255]],
    [14, 14, [255, 0, 0, 255]],
    [20, 14, [102, 0, 153, 255]],
    [24, 14, [0, 0, 255, 255]],
  ],
};

const checksumsFor = {
  Rect: "12154383016083819045",
  RoundedRect: "4628549493973496085",
  Gradient: "3558750396220216797",
  Shadow: "13004414851892271447",
  Text: "1774915586850465957",
  Image: "3638273489132959429",
  Clip: "6585553731432853789",
  Transform: "562367864633347541",
  Opacity: "2768446541682275237",
  LayerCompositing: "1797989322046442085",
  BlendMode: "3674668317476394533",
  FilterEffect: "12500109422595472269",
  PathVector: "18394003595939982318",
  ShaderEffect: "4293300398703374581",
  TextShaping: "1774915586850465957",
  EmojiText: "14854132450383783221",
  AsyncImage: "3638273489132959429",
};

const nonClearFor = {
  Rect: 2560,
  RoundedRect: 2280,
  Gradient: 3688,
  Shadow: 3770,
  Text: 800,
  Image: 400,
  Clip: 3124,
  Transform: 1123,
  Opacity: 2880,
  LayerCompositing: 6144,
  BlendMode: 6144,
  FilterEffect: 3292,
  PathVector: 3444,
  ShaderEffect: 2624,
  TextShaping: 800,
  EmojiText: 400,
  AsyncImage: 400,
};

function rawCapabilityReport() {
  const report = skippedCapabilityReport();
  report.status = "partial";
  report.runtime = {
    platform: "ios-simulator-capability-run",
    presentationRoute: "IosHostSurface-CPU-CoreText",
    logicalWidth: 48,
    logicalHeight: 32,
    scale: 2,
    orientation: "top-down",
    xcode: "",
    sdk: "",
    iosRuntime: "",
    device: "",
    deviceModel: "",
    simulatorUdid: "",
    runtimeIdentifier: "",
    coreTextStatus: 0,
  };
  report.repeat = {
    sceneChecksumsEqualAcrossFreshRenderers: true,
    runnerTwoLaunchReportsEqual: false,
  };
  report.summary = {
    total: 17,
    observed: 13,
    partial: 4,
    unsupported: 0,
    skipped: 0,
  };
  report.capabilities = IOS_CAPABILITY_CATALOG.map(spec => {
    const status = spec.expectedStatus;
    const probes = probesFor[spec.id].map(([x, y, rgba]) => ({
      x,
      y,
      rgba: [...rgba],
    }));
    return {
      id: spec.id,
      status,
      boundary: IOS_CAPABILITY_BOUNDARY,
      sceneChecksum: checksumsFor[spec.id],
      fnv1a64: checksumsFor[spec.id],
      nonClearPixels: nonClearFor[spec.id],
      probes,
      commands: [...spec.commands],
      features: [...spec.features],
      reason: status === "partial" ? spec.partialReason : "",
      repeatEqual: true,
    };
  });
  return report;
}

function passedRouteReport() {
  return {
    schemaVersion: 1,
    kind: "moui-sun-ios-simulator-proof",
    status: "passed",
    runtime: "iOS 26.2 (iPhone)",
    logicalWidth: 48,
    logicalHeight: 32,
    scale: 2,
    presentStatus: 0,
    coreTextStatus: 0,
    expectedChecksum: "2412021406753178770",
    presentedChecksum: "2412021406753178770",
    readbackChecksum: "2412021406753178770",
    readbackWidth: 96,
    readbackHeight: 64,
    readbackOrientation: "top-down",
  };
}

function passedA11yReportText(iosVersion = "26.2") {
  const observation = structuredClone(IOS_A11Y_EXPECTED_OBSERVATION);
  observation.runtime.iosVersion = iosVersion;
  const payload = JSON.stringify({
    schemaVersion: 1,
    kind: "moui-sun-ios-a11y-proof",
    status: "passed",
    reason: "",
    evidenceBoundary: IOS_A11Y_BOUNDARY,
    observation,
  });
  const digest = fnv1a64(Buffer.from(payload, "utf8")).toString();
  return `${payload.slice(0, -1)},"repeatDigest":"fnv1a64:${digest}"}`;
}

function failedA11yReportText() {
  return JSON.stringify({
    schemaVersion: 1,
    kind: "moui-sun-ios-a11y-proof",
    status: "failed",
    reason: "FAILED: UIKit accessibilityActivate round-trip failed",
    evidenceBoundary: IOS_A11Y_BOUNDARY,
  });
}

function skippedA11yReportText() {
  return JSON.stringify({
    schemaVersion: 1,
    kind: "moui-sun-ios-a11y-proof",
    status: "skipped",
    reason:
      "SKIP: iOS UIKit runtime unavailable: runtime unavailable: UIAccessibilityElement class is not present",
    evidenceBoundary: IOS_A11Y_BOUNDARY,
  });
}

function writeReports(documentsDir, {
  route = JSON.stringify(passedRouteReport(), null, 2),
  capability = JSON.stringify(rawCapabilityReport()),
  accessibility = passedA11yReportText(),
  ime = passedImeReportText(),
} = {}) {
  writeFileSync(join(documentsDir, "ios-proof.json"), route);
  writeFileSync(join(documentsDir, "ios-capabilities.json"), capability);
  writeFileSync(join(documentsDir, "ios-a11y.json"), accessibility);
  writeFileSync(join(documentsDir, "ios-ime.json"), ime);
}

function makeClock(onSleep = () => {}) {
  let now = 0;
  const sleeps = [];
  return {
    now: () => now,
    async sleep(milliseconds) {
      sleeps.push(milliseconds);
      now += milliseconds;
      onSleep(sleeps.length, now);
    },
    sleeps,
    elapsed: () => now,
  };
}

function commandResult(overrides = {}) {
  return {
    errorCode: null,
    signal: null,
    status: 0,
    stderr: "",
    stdout: "",
    timedOut: false,
    ...overrides,
  };
}

function tempCase() {
  const root = mkdtempSync(join(tmpdir(), "moui-ios-collector-"));
  const artifactDir = join(root, "artifacts");
  const containerDir = join(root, "container");
  const documentsDir = join(containerDir, "Documents");
  mkdirSync(artifactDir, { recursive: true });
  mkdirSync(documentsDir, { recursive: true });
  const consoleLogPath = join(root, "proof-console-run1.log");
  writeFileSync(consoleLogPath, "MOUI_IOS_PROOF status=failed\n");
  return {
    root,
    artifactDir,
    containerDir,
    documentsDir,
    consoleLogPath,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

test("empty container lookup is bounded and never reported as a missing report", async () => {
  const fixture = tempCase();
  try {
    const clock = makeClock();
    let lookups = 0;
    const result = await collectSimulatorEvidence({
      udid: "UDID-1",
      bundleId: "com.moui.test",
      artifactDir: fixture.artifactDir,
      consoleLogPath: fixture.consoleLogPath,
      run: 1,
      launchStatus: 0,
      containerTimeoutMs: 1_500,
      reportTimeoutMs: 1_000,
      pollIntervalMs: 500,
      listingTimeoutMs: 1_000,
      clock,
      runCommand: () => {
        lookups += 1;
        return commandResult();
      },
    });

    assert.equal(result.status, "failed");
    assert.equal(result.stage, "container-resolution-failed");
    assert.match(result.reason, /exited 0 without a container path/);
    assert.equal(result.resolvedContainerPath, null);
    assert.equal(result.documentsPath, null);
    assert.deepEqual(result.files, []);
    assert.equal(result.diagnostics.containerLookupAttempts.length, 4);
    assert.equal(lookups, 4);
    assert.equal(clock.elapsed(), 1_500);
    assert.equal(clock.sleeps.length, 3);
    assert.ok(result.diagnosticsText.includes("MOUI_IOS_CONTAINER_RESOLVED path=<unresolved>"));
    assert.ok(result.diagnosticsText.includes("MOUI_IOS_CONSOLE_TAIL_BEGIN"));
    assert.equal(formatCliResult(result).includes("stage=container-resolution-failed"), true);
    assert.equal(existsSync(join(fixture.artifactDir, "proof-run1.json")), false);
  } finally {
    fixture.cleanup();
  }
});

test("container timeout and nonzero lookup failure are distinguished with bounded diagnostics", async () => {
  const timeoutFixture = tempCase();
  try {
    const timeout = await collectSimulatorEvidence({
      udid: "UDID-2",
      bundleId: "com.moui.test",
      artifactDir: timeoutFixture.artifactDir,
      consoleLogPath: timeoutFixture.consoleLogPath,
      run: 2,
      launchStatus: 0,
      containerTimeoutMs: 2_000,
      reportTimeoutMs: 1_000,
      pollIntervalMs: 500,
      listingTimeoutMs: 1_000,
      clock: makeClock(),
      runCommand: () => commandResult({ status: null, timedOut: true }),
    });
    assert.equal(timeout.stage, "container-resolution-timeout");
    assert.match(timeout.reason, /timed out after 2000ms/);
    assert.equal(timeout.diagnostics.containerLookupAttempts.length, 1);
    assert.equal(timeout.diagnostics.containerLookupAttempts[0].timedOut, true);
    assert.ok(timeout.diagnosticsText.includes("timeout=true"));
  } finally {
    timeoutFixture.cleanup();
  }

  const failureFixture = tempCase();
  try {
    const failure = await collectSimulatorEvidence({
      udid: "UDID-3",
      bundleId: "com.moui.test",
      artifactDir: failureFixture.artifactDir,
      consoleLogPath: failureFixture.consoleLogPath,
      run: 2,
      launchStatus: 0,
      containerTimeoutMs: 1_000,
      reportTimeoutMs: 1_000,
      pollIntervalMs: 500,
      listingTimeoutMs: 1_000,
      clock: makeClock(),
      runCommand: () => commandResult({
        status: 1,
        stderr: "Unable to locate application container\n",
      }),
    });
    assert.equal(failure.stage, "container-resolution-failed");
    assert.match(failure.reason, /exited 1/);
    assert.match(failure.reason, /Unable to locate application container/);
    assert.ok(failure.reason.includes("attempts="));
    assert.ok(failure.diagnosticsText.includes("MOUI_IOS_CONTAINER_LOOKUP attempts="));
    assert.ok(failure.diagnosticsText.includes("MOUI_IOS_CONTAINER_ATTEMPT attempt=1 status=1"));
  } finally {
    failureFixture.cleanup();
  }
});

test("container retry and report polling succeed only after all strict reports land", async () => {
  const fixture = tempCase();
  try {
    let clock;
    clock = makeClock(sleepCount => {
      if (sleepCount === 2) {
        writeReports(fixture.documentsDir);
      }
    });
    let lookups = 0;
    const result = await collectSimulatorEvidence({
      udid: "UDID-4",
      bundleId: "com.moui.test",
      artifactDir: fixture.artifactDir,
      consoleLogPath: fixture.consoleLogPath,
      run: 1,
      launchStatus: 0,
      containerTimeoutMs: 3_000,
      reportTimeoutMs: 3_000,
      pollIntervalMs: 500,
      listingTimeoutMs: 1_000,
      clock,
      runCommand: (command) => {
        if (command === "xcrun") {
          lookups += 1;
          if (lookups === 1) {
            return commandResult({ status: 1, stderr: "container not ready" });
          }
          return commandResult({ stdout: `${fixture.containerDir}\n` });
        }
        throw new Error(`unexpected command ${command}`);
      },
    });

    assert.equal(result.status, "success");
    assert.equal(result.stage, "collected");
    assert.equal(result.diagnostics, null);
    assert.equal(result.resolvedContainerPath, fixture.containerDir);
    assert.equal(result.documentsPath, fixture.documentsDir);
    assert.equal(lookups, 2);
    assert.equal(clock.sleeps.length, 2);
    assert.ok(clock.elapsed() < 3_000);
    assert.deepEqual(
      result.files.map(file => [file.documentName, file.state, file.reportStatus]),
      [
        ["ios-proof.json", "passed", "passed"],
        ["ios-capabilities.json", "passed", "partial"],
        ["ios-a11y.json", "passed", "passed"],
        ["ios-ime.json", "passed", "passed"],
      ],
    );
    for (const file of IOS_SIMULATOR_EVIDENCE_FILES) {
      const stem = file.artifactStem;
      const artifactPath = join(fixture.artifactDir, `${stem}-run1.json`);
      assert.equal(existsSync(artifactPath), true);
      assert.deepEqual(
        readFileSync(artifactPath),
        readFileSync(join(fixture.documentsDir, file.documentName)),
      );
    }
    assert.ok(fixture.consoleLogPath.length > 0);
  } finally {
    fixture.cleanup();
  }
});

test("missing documents reports stay failed and expose bounded directory and console diagnostics", async () => {
  const fixture = tempCase();
  try {
    const clock = makeClock();
    const result = await collectSimulatorEvidence({
      udid: "UDID-5",
      bundleId: "com.moui.test",
      artifactDir: fixture.artifactDir,
      consoleLogPath: fixture.consoleLogPath,
      run: 2,
      launchStatus: 0,
      containerTimeoutMs: 1_000,
      reportTimeoutMs: 1_500,
      pollIntervalMs: 500,
      listingTimeoutMs: 1_000,
      clock,
      runCommand: (command, args) => {
        if (command === "xcrun") {
          return commandResult({ stdout: fixture.containerDir });
        }
        if (command === "ls" && args[0] === "-la" && args[1] === fixture.documentsDir) {
          return commandResult({ stdout: "total 0\ndrwxr-xr-x Documents\n" });
        }
        throw new Error(`unexpected command ${command} ${args.join(" ")}`);
      },
    });

    assert.equal(result.status, "failed");
    assert.equal(result.stage, "missing-report");
    assert.match(result.reason, /Documents reports did not become visible within 1500ms/);
    assert.match(result.reason, /missing ios-proof\.json, ios-capabilities\.json, ios-a11y\.json, ios-ime\.json/);
    assert.deepEqual(
      result.files.map(file => [file.documentName, file.exists, file.state]),
      [
        ["ios-proof.json", false, "missing"],
        ["ios-capabilities.json", false, "missing"],
        ["ios-a11y.json", false, "missing"],
        ["ios-ime.json", false, "missing"],
      ],
    );
    assert.ok(result.diagnosticsText.includes(`MOUI_IOS_DOCUMENTS_PATH path=${fixture.documentsDir}`));
    assert.ok(result.diagnosticsText.includes(`MOUI_IOS_CONTAINER_RESOLVED path=${fixture.containerDir}`));
    assert.ok(result.diagnosticsText.includes("total 0"));
    assert.ok(result.diagnosticsText.includes("MOUI_IOS_PROOF status=failed"));
    assert.equal(clock.sleeps.length, 3);
    assert.equal(clock.elapsed(), 1_500);
    for (const file of IOS_SIMULATOR_EVIDENCE_FILES) {
      assert.equal(
        existsSync(join(fixture.artifactDir, `${file.artifactStem}-run2.json`)),
        false,
      );
    }
  } finally {
    fixture.cleanup();
  }
});

test("non-pass and malformed reports are preserved as raw evidence but never collected as success", async () => {
  for (const variant of ["non-pass", "malformed"]) {
    const fixture = tempCase();
    try {
      writeReports(fixture.documentsDir, {
        accessibility: variant === "non-pass"
          ? failedA11yReportText()
          : JSON.stringify({
              schemaVersion: 1,
              kind: "moui-sun-ios-a11y-proof",
              status: "passed",
              reason: "",
              evidenceBoundary: IOS_A11Y_BOUNDARY,
              observation: { engineOnly: { liveNodes: 6, queuedActions: 1 } },
            }),
      });
      const result = await collectSimulatorEvidence({
        udid: "UDID-6",
        bundleId: "com.moui.test",
        artifactDir: fixture.artifactDir,
        consoleLogPath: fixture.consoleLogPath,
        run: 1,
        launchStatus: 0,
        containerTimeoutMs: 1_000,
        reportTimeoutMs: 1_000,
        pollIntervalMs: 500,
        listingTimeoutMs: 1_000,
        clock: makeClock(),
        runCommand: command => command === "xcrun"
          ? commandResult({ stdout: fixture.containerDir })
          : commandResult({ stdout: "total 0" }),
      });

      assert.equal(result.status, "failed");
      assert.equal(
        result.stage,
        variant === "non-pass" ? "non-pass-report" : "malformed-report",
      );
      const a11y = result.files.find(file => file.documentName === "ios-a11y.json");
      assert.equal(
        variant === "non-pass" ? a11y.state : a11y.state,
        variant === "non-pass" ? "non-pass" : "malformed",
      );
      const rawArtifact = join(fixture.artifactDir, "a11y-run1.json");
      assert.equal(existsSync(rawArtifact), true);
      assert.equal(
        readFileSync(rawArtifact, "utf8"),
        readFileSync(join(fixture.documentsDir, "ios-a11y.json"), "utf8"),
      );
      assert.notEqual(formatCliResult(result).split("\n")[0].includes("status=collected"), true);
    } finally {
      fixture.cleanup();
    }
  }
});

test("an honest skipped accessibility report is retained while launch exit must still be zero", async () => {
  const fixture = tempCase();
  try {
    writeReports(fixture.documentsDir, {
      accessibility: skippedA11yReportText(),
    });
    const runCommand = command => command === "xcrun"
      ? commandResult({ stdout: fixture.containerDir })
      : commandResult({ stdout: "total 3" });
    const collected = await collectSimulatorEvidence({
      udid: "UDID-7",
      bundleId: "com.moui.test",
      artifactDir: fixture.artifactDir,
      consoleLogPath: fixture.consoleLogPath,
      run: 1,
      launchStatus: 0,
      containerTimeoutMs: 1_000,
      reportTimeoutMs: 1_000,
      pollIntervalMs: 500,
      listingTimeoutMs: 1_000,
      clock: makeClock(),
      runCommand,
    });
    assert.equal(collected.status, "success");
    assert.equal(
      collected.files.find(file => file.documentName === "ios-a11y.json").state,
      "skipped",
    );

    const failedLaunch = await collectSimulatorEvidence({
      udid: "UDID-7",
      bundleId: "com.moui.test",
      artifactDir: fixture.artifactDir,
      consoleLogPath: fixture.consoleLogPath,
      run: 2,
      launchStatus: 3,
      containerTimeoutMs: 1_000,
      reportTimeoutMs: 1_000,
      pollIntervalMs: 500,
      listingTimeoutMs: 1_000,
      clock: makeClock(),
      runCommand,
    });
    assert.equal(failedLaunch.stage, "launch-exit");
    assert.match(failedLaunch.reason, /launch exited with status 3/);
  } finally {
    fixture.cleanup();
  }
});

test("an honest skipped IME report is retained while failed or malformed IME never becomes success", async () => {
  const fixture = tempCase();
  try {
    const runCommand = command => command === "xcrun"
      ? commandResult({ stdout: fixture.containerDir })
      : commandResult({ stdout: "total 4" });
    writeReports(fixture.documentsDir, {
      ime: skippedImeReportText(),
    });
    const skipped = await collectSimulatorEvidence({
      udid: "UDID-IME-SKIP",
      bundleId: "com.moui.test",
      artifactDir: fixture.artifactDir,
      consoleLogPath: fixture.consoleLogPath,
      run: 1,
      launchStatus: 0,
      containerTimeoutMs: 1_000,
      reportTimeoutMs: 1_000,
      pollIntervalMs: 500,
      listingTimeoutMs: 1_000,
      clock: makeClock(),
      runCommand,
    });
    assert.equal(skipped.status, "success");
    assert.equal(
      skipped.files.find(file => file.documentName === "ios-ime.json").state,
      "skipped",
    );
    assert.equal(
      existsSync(join(fixture.artifactDir, "ios-ime-run1.json")),
      true,
    );

    writeReports(fixture.documentsDir, {
      ime: JSON.stringify({
        schemaVersion: 1,
        kind: "moui-sun-ios-ime-proof",
        status: "failed",
        reason: "FAILED: UIKit UITextInput composition failed",
        evidenceBoundary: "ios-hosted-simulator-sun-uikit-text-input-ime-bridge-in-process-composition-not-system-keyboard-not-external-ime-not-physical-device-L3",
        observation: null,
        observationChecksum: null,
        repeatDigest: null,
      }),
    });
    const failed = await collectSimulatorEvidence({
      udid: "UDID-IME-FAILED",
      bundleId: "com.moui.test",
      artifactDir: fixture.artifactDir,
      consoleLogPath: fixture.consoleLogPath,
      run: 2,
      launchStatus: 0,
      containerTimeoutMs: 1_000,
      reportTimeoutMs: 1_000,
      pollIntervalMs: 500,
      listingTimeoutMs: 1_000,
      clock: makeClock(),
      runCommand,
    });
    assert.equal(failed.status, "failed");
    assert.equal(failed.stage, "non-pass-report");
    assert.match(failed.reason, /IME report status is failed/);
    assert.equal(
      existsSync(join(fixture.artifactDir, "ios-ime-run2.json")),
      true,
    );

    writeReports(fixture.documentsDir, {
      ime: "{\"schemaVersion\":1",
    });
    const malformed = await collectSimulatorEvidence({
      udid: "UDID-IME-MALFORMED",
      bundleId: "com.moui.test",
      artifactDir: fixture.artifactDir,
      consoleLogPath: fixture.consoleLogPath,
      run: 2,
      launchStatus: 0,
      containerTimeoutMs: 1_000,
      reportTimeoutMs: 1_000,
      pollIntervalMs: 500,
      listingTimeoutMs: 1_000,
      clock: makeClock(),
      runCommand,
    });
    assert.equal(malformed.status, "failed");
    assert.equal(malformed.stage, "malformed-report");
    assert.match(malformed.reason, /IME report/);
  } finally {
    fixture.cleanup();
  }
});

test("CLI cannot fabricate success when evidence collection fails", async () => {
  const fixture = tempCase();
  try {
    const resultOut = join(fixture.root, "evidence-run1.json");
    const failed = {
      diagnostics: {
        consoleTail: "launch failed",
        containerLookupAttempts: [],
        documentsListing: "<empty listing>",
        documentsPath: null,
        launchExit: 1,
        launchStatus: 1,
        resolvedContainerPath: null,
      },
      diagnosticsText: "MOUI_IOS_SIMULATOR_LAUNCH run=1 status=1 exit=1",
      documentsPath: null,
      files: [],
      reason: "container lookup timed out",
      resolvedContainerPath: null,
      run: 1,
      stage: "container-resolution-timeout",
      status: "failed",
    };
    const code = await runCli(
      [
        "--udid", "UDID-8",
        "--bundle-id", "com.moui.test",
        "--artifact-dir", fixture.artifactDir,
        "--run", "1",
        "--launch-status", "1",
        "--console-log", fixture.consoleLogPath,
        "--result-out", resultOut,
      ],
      { collectSimulatorEvidence: async () => failed },
    );
    assert.equal(code, 1);
    assert.equal(existsSync(resultOut), true);
    const written = JSON.parse(readFileSync(resultOut, "utf8"));
    assert.equal(written.status, "failed");
    assert.equal(written.stage, "container-resolution-timeout");
    assert.equal(written.resolvedContainerPath, null);
  } finally {
    fixture.cleanup();
  }
});
