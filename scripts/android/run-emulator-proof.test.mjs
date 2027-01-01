#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const EXPECTED_CHECKSUM = "2412021406753178770";
const TCG_BOUNDARY = "android-emulator-software-tcg-not-physical-device-L3";
const KVM_BOUNDARY = "emulator-route-level-not-physical-device-L3";

function executable(path, contents) {
  writeFileSync(path, contents);
  chmodSync(path, 0o755);
}

const fakeEmulator = `#!/usr/bin/env bash
set -u
if [[ "\${1:-}" == "-version" ]]; then
  echo "Android emulator version 37.3.10.0 (deterministic integration stub)"
  exit 0
fi
printf '%s\\n' "$*" >> "$FAKE_STATE_DIR/emulator-launches.log"
printf '%s\\n' "$$" > "$FAKE_STATE_DIR/emulator.pid"
while true; do
  if [[ -f "$FAKE_STATE_DIR/emulator-exit" ]]; then
    exit 0
  fi
  sleep 0.05
done
`;

const fakeAdb = `#!/usr/bin/env bash
set -u
printf '%s\\n' "$*" >> "$FAKE_STATE_DIR/adb-invocations.log"

if [[ "\${1:-}" == "-s" ]]; then
  shift 2
fi
command_name="\${1:-}"
shift || true
scenario="\${FAKE_ADB_SCENARIO:-pass-through}"

next_count() {
  local file="$1"
  local count=0
  if [[ -f "$file" ]]; then
    count="$(cat "$file")"
  fi
  count=$((count + 1))
  printf '%s\\n' "$count" > "$file"
  printf '%s\\n' "$count"
}

case "$command_name" in
  version)
    echo "Android Debug Bridge version 1.0.41 (deterministic integration stub)"
    exit 0
    ;;
  logcat)
    if [[ "\${1:-}" == "-c" ]]; then
      exit 0
    fi
    if [[ -n "\${FAKE_TAGGED_PROOF_LINE:-}" ]]; then
      printf '%s\\n' "$FAKE_TAGGED_PROOF_LINE"
    fi
    if [[ -n "\${FAKE_TAGGED_GLES_PROOF_LINE:-}" ]]; then
      printf '%s\\n' "$FAKE_TAGGED_GLES_PROOF_LINE"
    fi
    case "$scenario" in
      stability-service-death|stability-pidof-empty|install-service-death|install-unrelated-failure|kvm-service-death|stability-boundary-death)
        echo "12-30 11:56:02.879  613  650 W Watchdog: *** WATCHDOG KILLING SYSTEM PROCESS: Blocked in handler on main thread (main)"
        echo "12-30 11:56:03.369  613  650 W Watchdog: *** GOODBYE!"
        echo "12-30 11:56:11.760  613  613 E AndroidRuntime: DeadSystemException: The system died"
        ;;
      *)
        if [[ -z "\${FAKE_TAGGED_PROOF_LINE:-}" &&
              -z "\${FAKE_TAGGED_GLES_PROOF_LINE:-}" ]]; then
          echo "12-30 11:55:20.000  613  613 I ActivityManager: Startup"
        fi
        ;;
    esac
    exit 0
    ;;
  emu)
    if [[ "\${1:-}" == "kill" ]]; then
      touch "$FAKE_STATE_DIR/emulator-exit"
    fi
    exit 0
    ;;
  shell)
    subcommand="\${1:-}"
    shift || true
    case "$subcommand" in
      getprop)
        if [[ "\${1:-}" == "sys.boot_completed" ]]; then
          echo 1
        fi
        exit 0
        ;;
      cmd)
        count="$(next_count "$FAKE_STATE_DIR/package-probes.count")"
        if (( count == 1 )); then
          echo "package:com.android.settings"
          exit 0
        fi
        case "$scenario" in
          stability-service-death|kvm-service-death)
            echo "cmd: Can't find service: package"
            exit 0
            ;;
          stability-hang)
            exec sleep 30
            ;;
          stability-boundary-timeout|stability-predeadline-timeout|stability-boundary-death)
            if (( count == 3 )); then
              exec sleep 30
            fi
            echo "package:com.android.settings"
            exit 0
            ;;
          emulator-exit-stability)
            touch "$FAKE_STATE_DIR/emulator-exit"
            sleep 0.4
            echo "package:com.android.settings"
            exit 0
            ;;
          *)
            echo "package:com.android.settings"
            exit 0
            ;;
        esac
        ;;
      pidof)
        if [[ "\${1:-}" != "system_server" ]]; then
          exit 0
        fi
        count="$(next_count "$FAKE_STATE_DIR/pidof.count")"
        case "$scenario" in
          stability-pidof-empty)
            exit 0
            ;;
          stability-boundary-death)
            if (( count >= 2 )); then
              exit 0
            fi
            ;;
          install-service-death|install-unrelated-failure)
            if [[ -f "$FAKE_STATE_DIR/install-attempted" ]]; then
              exit 0
            fi
            ;;
        esac
        echo "1234"
        exit 0
        ;;
      input|wm)
        exit 0
        ;;
      am)
        if [[ "\${1:-}" == "start" ]]; then
          if [[ "$*" == *"GlesProofActivity"* ]]; then
            if [[ "$scenario" == "gles-activity-failure" ]]; then
              echo "Error: Activity class {com.moui.sun.proof/.GlesProofActivity} not started"
              exit 1
            fi
            echo "Starting: Intent { cmp=com.moui.sun.proof/.GlesProofActivity }"
            exit 0
          fi
          if [[ "$scenario" == "activity-failure" ]]; then
            echo "Error: Activity class {com.moui.sun.proof/.DeviceProofActivity} not started"
            exit 1
          fi
          echo "Starting: Intent { cmp=com.moui.sun.proof/.DeviceProofActivity }"
          exit 0
        fi
        exit 0
        ;;
      *)
        exit 0
        ;;
    esac
    ;;
  uninstall)
    echo "Success"
    exit 0
    ;;
  install)
    touch "$FAKE_STATE_DIR/install-attempted"
    case "$scenario" in
      install-service-death)
        echo "Performing Incremental Install"
        echo "cmd: Failure calling service package: Broken pipe (32)"
        echo "Performing Streamed Install"
        echo "adb: failed to install proof.apk: cmd: Can't find service: package"
        exit 1
        ;;
      install-unrelated-failure)
        echo "Performing Incremental Install"
        echo "cmd: Failure calling service package: Broken pipe (32)"
        echo "adb: failed to install proof.apk: Failure [INSTALL_FAILED_INSUFFICIENT_STORAGE]"
        exit 1
        ;;
      *)
        echo "Success"
        exit 0
        ;;
    esac
    ;;
  *)
    exit 0
    ;;
esac
`;

const fakeAvdmanager = `#!/usr/bin/env bash
set -u
if [[ "$*" == *"create avd"* ]]; then
  while [[ $# -gt 0 ]]; do
    if [[ "$1" == "--path" ]]; then
      mkdir -p "$2"
      shift 2
      continue
    fi
    shift
  done
fi
exit 0
`;

function taggedProofLine(report) {
  return `12-30 11:56:30.000  1234  1234 I MOUI_ANDROID_PROOF: ${JSON.stringify(report)}`;
}

function activityReport(overrides = {}) {
  return {
    schemaVersion: 1,
    kind: "moui-sun-android-device-proof",
    status: "passed",
    pixelWidth: 96,
    pixelHeight: 64,
    expectedChecksum: EXPECTED_CHECKSUM,
    baselineChecksum: EXPECTED_CHECKSUM,
    presentedChecksum: EXPECTED_CHECKSUM,
    pixelCopyReadbackChecksum: EXPECTED_CHECKSUM,
    readbackWidth: 96,
    readbackHeight: 64,
    surfacePresentationStatus: 0,
    textStatus: 0,
    textStatusMeaning:
      "android.text bridge resolved metrics and measured text on Android runtime",
    textMetrics: {
      text: "AB",
      family: "sans-serif",
      size: 14,
      width: 19.25,
      ascent: 13.0,
      descent: 3.0,
      height: 18.0,
      leading: 2.0,
      capHeight: 10.0,
      xHeight: 7.0,
      baseline: 13.0,
    },
    evidenceBoundary: TCG_BOUNDARY,
    reason: null,
    ...overrides,
  };
}

const GLES_BOUNDARY =
  "android-emulator-software-gles-offscreen-not-physical-device-not-hardware-gpu-L3";
const GLES_CHECKSUM = "12594935763632078293";

function glesPassedReport(overrides = {}) {
  return {
    schemaVersion: 1,
    kind: "moui-sun-android-gles-proof",
    status: "passed",
    reason: null,
    probeStatus: 1,
    runStatus: 0,
    glesChecksum: GLES_CHECKSUM,
    nonClearPixels: 1376,
    repeatCount: 2,
    repeatEqual: true,
    driverInfo: {
      vendor: "Google Inc. (Google)",
      renderer: "Android Emulator OpenGL ES Translator (Google SwiftShader)",
      version: "OpenGL ES 3.2 (Google SwiftShader)",
    },
    accelerationMode: "tcg-software",
    evidenceBoundary: GLES_BOUNDARY,
    ...overrides,
  };
}

function glesSkippedReport(probeStatus, overrides = {}) {
  const reasons = {
    2: "GLES unavailable: loader missing (probeStatus=2)",
    3: "GLES unavailable: no EGL display (probeStatus=3)",
    4: "GLES unavailable: no EGL device/config (probeStatus=4)",
    5: "GLES unavailable: unsupported RGBA8 PBuffer GLES2 EGL config (probeStatus=5)",
    6: "GLES unavailable: GLES initialization failed (probeStatus=6)",
  };
  return {
    ...glesPassedReport(),
    status: "skipped",
    reason: reasons[probeStatus],
    probeStatus,
    runStatus: null,
    glesChecksum: null,
    nonClearPixels: null,
    repeatCount: null,
    repeatEqual: null,
    driverInfo: null,
    ...overrides,
  };
}

function glesFailedReport(runStatus, overrides = {}) {
  const reasons = {
    7: "GLES proof failed: first render error (runStatus=7)",
    8: "GLES proof failed: second render error (runStatus=8)",
    9: "GLES proof failed: pixel scene validation (runStatus=9)",
    10: "GLES proof failed: repeated frame checksum mismatch (runStatus=10)",
    11: "GLES proof failed: repeated frame length mismatch (runStatus=11)",
    12: "GLES proof failed: repeated frame byte mismatch (runStatus=12)",
    13: "GLES proof failed: zero non-clear pixels (runStatus=13)",
  };
  const repeatEqual =
    runStatus >= 10 && runStatus <= 12
      ? false
      : runStatus === 13
        ? true
        : null;
  return {
    ...glesPassedReport(),
    status: "failed",
    reason: reasons[runStatus],
    runStatus,
    glesChecksum: null,
    nonClearPixels: null,
    repeatCount: 2,
    repeatEqual,
    ...overrides,
  };
}

function taggedGlesReportLine(report) {
  return `12-30 12:00:00.000  1234  1234 I MOUI_ANDROID_GLES_PROOF: ${JSON.stringify(report)}`;
}

function emulatorAlive(stateDir) {
  const pidPath = join(stateDir, "emulator.pid");
  if (!existsSync(pidPath)) {
    return false;
  }
  const pid = Number(readFileSync(pidPath, "utf8").trim());
  if (!Number.isInteger(pid) || pid <= 0) {
    return false;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

function runScenario(scenario, options = {}) {
  const root = mkdtempSync(join(tmpdir(), "moui-android-runner-"));
  const stateDir = join(root, "state");
  const sdkRoot = join(root, "sdk");
  const fakeBin = join(root, "fake-bin");
  const avdHome = join(root, "avd");
  mkdirSync(stateDir, { recursive: true });
  mkdirSync(join(root, "scripts/android"), { recursive: true });
  mkdirSync(join(root, "artifacts/android/proof-apk"), { recursive: true });
  mkdirSync(join(sdkRoot, "system-images/android-35/google_apis/x86_64"), {
    recursive: true,
  });
  mkdirSync(fakeBin, { recursive: true });

  const originalRunner = readFileSync(
    join(dir, "run-emulator-proof.sh"),
    "utf8",
  );
  const kvmProbe = options.kvm
    ? "KVM_EXISTS=1; KVM_READABLE=1; KVM_WRITABLE=1"
    : "KVM_EXISTS=0; KVM_READABLE=0; KVM_WRITABLE=0";
  const runner = originalRunner.replace(
    /^probe_kvm_device$/m,
    kvmProbe,
  );
  assert.notEqual(
    runner,
    originalRunner,
    "runner must select acceleration from probe_kvm_device",
  );

  const runnerPath = join(root, "scripts/android/run-emulator-proof.sh");
  const gatePath = join(root, "scripts/android/check-device-proof.mjs");
  const glesGatePath = join(root, "scripts/android/check-gles-proof.mjs");
  const reportPath = join(root, "artifacts/android/device-proof.json");
  const glesReportPath = join(root, "artifacts/android/gles-proof.json");
  const runnerLogPath = join(root, "artifacts/android/device-proof-runner.log");
  const adbPath = join(root, "fake-adb.sh");
  const emulatorPath = join(root, "fake-emulator.sh");
  const avdmanagerPath = join(fakeBin, "avdmanager");

  writeFileSync(runnerPath, runner);
  writeFileSync(
    join(root, "scripts/android/acceleration.sh"),
    readFileSync(join(dir, "acceleration.sh"), "utf8"),
  );
  writeFileSync(
    join(root, "scripts/android/write-device-proof.mjs"),
    readFileSync(join(dir, "write-device-proof.mjs"), "utf8"),
  );
  writeFileSync(
    gatePath,
    readFileSync(join(dir, "check-device-proof.mjs"), "utf8"),
  );
  writeFileSync(
    join(root, "scripts/android/write-gles-proof.mjs"),
    readFileSync(join(dir, "write-gles-proof.mjs"), "utf8"),
  );
  writeFileSync(
    glesGatePath,
    readFileSync(join(dir, "check-gles-proof.mjs"), "utf8"),
  );
  writeFileSync(
    join(root, "artifacts/android/proof-apk/MoUISunAndroidProof.apk"),
    "fake proof APK for deterministic runner tests\n",
  );
  executable(emulatorPath, fakeEmulator);
  executable(adbPath, fakeAdb);
  executable(avdmanagerPath, fakeAvdmanager);

  const env = {
    ...process.env,
    PATH: `${fakeBin}:${process.env.PATH ?? ""}`,
    ANDROID_HOME: sdkRoot,
    ANDROID_SDK_ROOT: sdkRoot,
    ANDROID_EMULATOR: emulatorPath,
    ANDROID_ADB: adbPath,
    ANDROID_AVD_HOME: avdHome,
    ANDROID_AVD_NAME: "moui-sun-proof-api35",
    ANDROID_EMULATOR_API: "35",
    ANDROID_EMULATOR_ABI: "x86_64",
    ANDROID_EMULATOR_SYSTEM_IMAGE:
      "system-images;android-35;google_apis;x86_64",
    ANDROID_EMULATOR_PORT: "5554",
    ANDROID_BOOT_TIMEOUT: String(options.bootTimeout ?? 5),
    ANDROID_PACKAGE_READINESS_TIMEOUT: String(options.packageTimeout ?? 4),
    ANDROID_STABILITY_TIMEOUT: String(options.stabilityTimeout ?? 2),
    ANDROID_PROOF_TIMEOUT: String(options.proofTimeout ?? 2),
    ANDROID_SCRIPT_TIMEOUT: String(options.scriptTimeout ?? 30),
    FAKE_STATE_DIR: stateDir,
    FAKE_ADB_SCENARIO: scenario,
  };
  if (options.taggedProofLine) {
    env.FAKE_TAGGED_PROOF_LINE = options.taggedProofLine;
  }
  if (Object.prototype.hasOwnProperty.call(options, "taggedGlesProofLine")) {
    if (options.taggedGlesProofLine !== null) {
      env.FAKE_TAGGED_GLES_PROOF_LINE = options.taggedGlesProofLine;
    }
  } else if (options.taggedProofLine) {
    env.FAKE_TAGGED_GLES_PROOF_LINE = taggedGlesReportLine(glesPassedReport());
  }

  const startedAt = Date.now();
  const result = spawnSync("bash", [runnerPath], {
    cwd: root,
    env,
    encoding: "utf8",
    timeout: 30000,
    killSignal: "SIGKILL",
  });
  const wallMs = Date.now() - startedAt;
  const report = existsSync(reportPath)
    ? JSON.parse(readFileSync(reportPath, "utf8"))
    : null;
  const glesReport = existsSync(glesReportPath)
    ? JSON.parse(readFileSync(glesReportPath, "utf8"))
    : null;
  const gate =
    report === null
      ? null
      : spawnSync(process.execPath, [gatePath, reportPath], {
          encoding: "utf8",
          timeout: 10000,
        });
  const glesGate =
    glesReport === null
      ? null
      : spawnSync(process.execPath, [glesGatePath, glesReportPath], {
          encoding: "utf8",
          timeout: 10000,
        });
  const adbInvocations = existsSync(
    join(stateDir, "adb-invocations.log"),
  )
    ? readFileSync(join(stateDir, "adb-invocations.log"), "utf8")
    : "";
  const emulatorLaunches = existsSync(
    join(stateDir, "emulator-launches.log"),
  )
    ? readFileSync(join(stateDir, "emulator-launches.log"), "utf8")
    : "";
  const runnerLog = existsSync(runnerLogPath)
    ? readFileSync(runnerLogPath, "utf8")
    : "";

  return {
    root,
    stateDir,
    result,
    wallMs,
    report,
    gate,
    reportPath,
    glesReport,
    glesGate,
    glesReportPath,
    adbInvocations,
    emulatorLaunches,
    runnerLog,
  };
}

function removeFixture(context) {
  const pidPath = join(context.stateDir, "emulator.pid");
  if (existsSync(pidPath)) {
    const pid = Number(readFileSync(pidPath, "utf8").trim());
    if (Number.isInteger(pid) && pid > 0) {
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        // Already terminated.
      }
    }
  }
  rmSync(context.root, { recursive: true, force: true });
}

test("bounded pre-install stability gate classifies TCG package-service death as honest SKIP without install", () => {
  const context = runScenario("stability-service-death");
  try {
    assert.equal(context.result.status, 0, context.result.stderr);
    assert.equal(context.result.error, undefined);
    assert.equal(context.report?.status, "skipped");
    assert.equal(context.report.bootStatus, "completed");
    assert.equal(context.report.sysBootCompleted, "1");
    assert.equal(context.report.packageServiceStatus, "unavailable");
    assert.equal(context.report.accelerationMode, "tcg-software");
    assert.equal(context.report.accelerationFlag, "-accel off");
    assert.equal(context.report.accelerationEnv, "ANDROID_I_WANT_MY_TCG=yes");
    assert.equal(context.report.evidenceBoundary, TCG_BOUNDARY);
    assert.equal(context.report.activityReportStatus, null);
    assert.equal(context.report.baselineChecksum, null);
    assert.equal(context.report.presentedChecksum, null);
    assert.equal(context.report.pixelCopyReadbackChecksum, null);
    assert.equal(context.report.textStatus, null);
    assert.equal(context.report.textMetrics, null);
    assert.equal(context.glesReport, null);
    assert.equal(context.glesGate, null);
    assert.match(context.report.reason, /^SKIP:/);
    assert.match(context.report.reason, /packageService unavailable/);
    assert.match(context.report.reason, /system_server died/);
    assert.match(context.report.reason, /Can't find service: package/);
    assert.match(context.report.reason, /Watchdog/);
    assert.match(context.report.reason, /bootStatus=completed/);
    assert.match(context.report.reason, /sysBootCompleted=1/);
    assert.match(context.report.reason, /bootDurationSeconds=\d+/);
    assert.match(context.report.reason, /packageServiceStatus=unavailable/);
    assert.match(context.report.reason, /packageWaitSeconds=\d+/);
    assert.match(context.report.reason, /packageWaitBoundSeconds=\d+/);
    assert.match(context.report.reason, /accelerationMode=tcg-software/);
    assert.match(context.report.reason, /accelerationFlag=-accel off/);
    assert.match(
      context.report.reason,
      /accelerationEnv=ANDROID_I_WANT_MY_TCG=yes/,
    );
    assert.match(context.report.reason, /deadline=\d+s/);
    assert.match(context.report.reason, /elapsed=\d+s/);
    assert.match(context.report.reason, /stabilityGateBoundSeconds=2/);
    assert.match(context.report.reason, /stabilityGateElapsedSeconds=\d+/);
    assert.doesNotMatch(context.adbInvocations, /\binstall\b/);
    assert.match(context.adbInvocations, /emu kill/);
    assert.equal(emulatorAlive(context.stateDir), false);
    assert.equal(context.gate?.status, 0, context.gate?.stderr);
    assert.match(context.gate.stdout, /Android device proof honest SKIP/);
    assert.match(context.gate.stdout, /bootStatus=completed/);
    assert.match(context.gate.stdout, /packageServiceStatus=unavailable/);
  } finally {
    removeFixture(context);
  }
});

test("bounded pre-install stability gate accepts pidof-empty system_server evidence while emulator is alive", () => {
  const context = runScenario("stability-pidof-empty");
  try {
    assert.equal(context.result.status, 0, context.result.stderr);
    assert.equal(context.report?.status, "skipped");
    assert.equal(context.report.packageServiceStatus, "unavailable");
    assert.match(context.report.reason, /system_server died/);
    assert.match(
      context.report.reason,
      /pidof system_server empty while the emulator remained alive/,
    );
    assert.match(context.report.reason, /Watchdog/);
    assert.match(context.report.reason, /stabilityGateBoundSeconds=2/);
    assert.doesNotMatch(context.adbInvocations, /\binstall\b/);
    assert.match(context.adbInvocations, /emu kill/);
    assert.equal(emulatorAlive(context.stateDir), false);
    assert.equal(context.gate?.status, 0, context.gate?.stderr);
    assert.match(context.gate.stdout, /Android device proof honest SKIP/);
  } finally {
    removeFixture(context);
  }
});

test("deadline-boundary package timeout with concrete TCG Watchdog/pidof death evidence remains honest SKIP", () => {
  const context = runScenario("stability-boundary-death", {
    stabilityTimeout: 4,
    scriptTimeout: 30,
    proofTimeout: 2,
  });
  try {
    assert.equal(context.result.status, 0, context.result.stderr);
    assert.equal(context.result.error, undefined);
    assert.ok(
      context.wallMs < 15000,
      `boundary death run must stay bounded, took ${context.wallMs}ms`,
    );
    assert.equal(context.report?.status, "skipped");
    assert.equal(context.report.bootStatus, "completed");
    assert.equal(context.report.sysBootCompleted, "1");
    assert.equal(context.report.packageServiceStatus, "unavailable");
    assert.equal(context.report.accelerationMode, "tcg-software");
    assert.equal(context.report.accelerationFlag, "-accel off");
    assert.equal(context.report.accelerationEnv, "ANDROID_I_WANT_MY_TCG=yes");
    assert.equal(context.report.evidenceBoundary, TCG_BOUNDARY);
    assert.equal(context.report.activityReportStatus, null);
    assert.equal(context.report.baselineChecksum, null);
    assert.equal(context.report.presentedChecksum, null);
    assert.equal(context.report.pixelCopyReadbackChecksum, null);
    assert.equal(context.report.textStatus, null);
    assert.equal(context.report.textMetrics, null);
    assert.match(context.report.reason, /^SKIP:/);
    assert.match(
      context.report.reason,
      /system_server died after PackageManager readiness before proof install during the 4s bounded pre-install stability gate/,
    );
    assert.match(context.report.reason, /packageService unavailable/);
    assert.match(
      context.report.reason,
      /pidof system_server empty while the emulator remained alive/,
    );
    assert.match(context.report.reason, /Watchdog/);
    assert.match(context.report.reason, /DeadSystemException/);
    assert.match(context.report.reason, /bootStatus=completed/);
    assert.match(context.report.reason, /sysBootCompleted=1/);
    assert.match(context.report.reason, /bootDurationSeconds=\d+/);
    assert.match(context.report.reason, /packageServiceStatus=unavailable/);
    assert.match(context.report.reason, /packageWaitSeconds=\d+/);
    assert.match(context.report.reason, /packageWaitBoundSeconds=4/);
    assert.match(context.report.reason, /stabilityGateBoundSeconds=4/);
    assert.match(context.report.reason, /stabilityGateElapsedSeconds=\d+/);
    assert.match(context.report.reason, /accelerationMode=tcg-software/);
    assert.match(context.report.reason, /accelerationFlag=-accel off/);
    assert.match(
      context.report.reason,
      /accelerationEnv=ANDROID_I_WANT_MY_TCG=yes/,
    );
    assert.match(context.report.reason, /deadline=4s/);
    assert.match(context.report.reason, /elapsed=\d+s/);
    assert.match(
      context.runnerLog,
      /\+ stability package probe elapsed=\d+s bound=4s probeStatus=124 output=<empty>/,
    );
    assert.match(
      context.runnerLog,
      /reached the 4s gate deadline budget after a completed successful probe cycle/,
    );
    assert.match(
      context.runnerLog,
      /\+ stability boundary-timeout system_server probe bound=3s probeStatus=0 pidof=/,
    );
    assert.doesNotMatch(context.adbInvocations, /\binstall\b/);
    assert.match(context.adbInvocations, /emu kill/);
    assert.equal(emulatorAlive(context.stateDir), false);
    assert.equal(context.gate?.status, 0, context.gate?.stderr);
    assert.match(context.gate.stdout, /Android device proof honest SKIP/);
    assert.doesNotMatch(context.gate.stdout, /Android emulator proof PASSED/);
  } finally {
    removeFixture(context);
  }
});

test("install-time Can't find service: package with Watchdog and DeadSystemException is honest SKIP exit 0", () => {
  const context = runScenario("install-service-death");
  try {
    assert.equal(context.result.status, 0, context.result.stderr);
    assert.equal(context.report?.status, "skipped");
    assert.equal(context.report.bootStatus, "completed");
    assert.equal(context.report.sysBootCompleted, "1");
    assert.equal(context.report.packageServiceStatus, "unavailable");
    assert.equal(context.report.accelerationMode, "tcg-software");
    assert.equal(context.report.evidenceBoundary, TCG_BOUNDARY);
    assert.equal(context.report.activityReportStatus, null);
    assert.match(context.report.reason, /^SKIP:/);
    assert.match(context.report.reason, /during the bounded proof APK install/);
    assert.match(context.report.reason, /Can't find service: package/);
    assert.match(
      context.report.reason,
      /Failure calling service package: Broken pipe \(32\)/,
    );
    assert.match(context.report.reason, /Watchdog/);
    assert.match(context.report.reason, /DeadSystemException/);
    assert.match(context.report.reason, /stabilityGateBoundSeconds=2/);
    assert.match(context.report.reason, /stabilityGateElapsedSeconds=\d+/);
    assert.match(context.report.reason, /installBoundSeconds=\d+/);
    assert.match(context.report.reason, /installElapsedSeconds=\d+/);
    assert.match(context.report.reason, /deadline=\d+s/);
    assert.match(context.report.reason, /elapsed=\d+s/);
    assert.match(context.adbInvocations, /\binstall\b/);
    assert.match(context.adbInvocations, /emu kill/);
    assert.equal(emulatorAlive(context.stateDir), false);
    assert.equal(context.gate?.status, 0, context.gate?.stderr);
    assert.match(context.gate.stdout, /Android device proof honest SKIP/);
  } finally {
    removeFixture(context);
  }
});

test("genuine install failure unrelated to system_server death remains failed exit 1", () => {
  const context = runScenario("install-unrelated-failure");
  try {
    assert.equal(context.result.status, 1, context.result.stderr);
    assert.equal(context.report?.status, "failed");
    assert.match(context.report.reason, /^adb install failed/);
    assert.doesNotMatch(context.report.reason, /^SKIP:/);
    assert.match(
      context.report.reason,
      /INSTALL_FAILED_INSUFFICIENT_STORAGE/,
    );
    assert.equal(context.gate?.status, 1);
    assert.match(context.gate.stderr, /Android device proof FAILED/);
    assert.match(context.adbInvocations, /emu kill/);
    assert.equal(emulatorAlive(context.stateDir), false);
  } finally {
    removeFixture(context);
  }
});

test("Activity start failure remains failed exit 1", () => {
  const context = runScenario("activity-failure");
  try {
    assert.equal(context.result.status, 1, context.result.stderr);
    assert.equal(context.report?.status, "failed");
    assert.match(context.report.reason, /proof Activity could not be started/);
    assert.doesNotMatch(context.report.reason, /^SKIP:/);
    assert.equal(context.gate?.status, 1);
    assert.match(context.gate.stderr, /Android device proof FAILED/);
    assert.match(context.adbInvocations, /emu kill/);
    assert.equal(emulatorAlive(context.stateDir), false);
  } finally {
    removeFixture(context);
  }
});

test("checksum mismatch remains failed exit 1", () => {
  const context = runScenario("checksum-mismatch", {
    taggedProofLine: taggedProofLine(
      activityReport({ presentedChecksum: "2412021406753178771" }),
    ),
  });
  try {
    assert.equal(context.result.status, 1, context.result.stderr);
    assert.equal(context.report?.status, "failed");
    assert.match(context.report.reason, /presentedChecksum/);
    assert.doesNotMatch(context.report.reason, /^SKIP:/);
    assert.equal(context.gate?.status, 1);
    assert.match(context.gate.stderr, /Android device proof FAILED/);
    assert.match(context.adbInvocations, /emu kill/);
    assert.equal(emulatorAlive(context.stateDir), false);
  } finally {
    removeFixture(context);
  }
});

test("missing MOUI_ANDROID_PROOF report remains failed exit 1", () => {
  const context = runScenario("missing-report", { proofTimeout: 1 });
  try {
    assert.equal(context.result.status, 1, context.result.stderr);
    assert.equal(context.report?.status, "failed");
    assert.match(
      context.report.reason,
      /emitted no MOUI_ANDROID_PROOF report within 1s/,
    );
    assert.doesNotMatch(context.report.reason, /^SKIP:/);
    assert.equal(context.gate?.status, 1);
    assert.match(context.gate.stderr, /Android device proof FAILED/);
    assert.match(context.adbInvocations, /emu kill/);
    assert.equal(emulatorAlive(context.stateDir), false);
  } finally {
    removeFixture(context);
  }
});

test("hanging bounded stability probe fails closed within its bound without hang or install", () => {
  const context = runScenario("stability-hang", {
    stabilityTimeout: 2,
    scriptTimeout: 15,
  });
  try {
    assert.equal(context.result.status, 1, context.result.stderr);
    assert.equal(context.result.error, undefined);
    assert.ok(
      context.wallMs < 15000,
      `hanging probe must be killed within the bound, took ${context.wallMs}ms`,
    );
    assert.equal(context.report?.status, "failed");
    assert.match(
      context.report.reason,
      /bounded pre-install stability gate detected an unstable emulator/,
    );
    assert.match(context.report.reason, /packageProbeStatus=124/);
    assert.doesNotMatch(context.report.reason, /^SKIP:/);
    assert.doesNotMatch(context.adbInvocations, /\binstall\b/);
    assert.match(context.adbInvocations, /emu kill/);
    assert.equal(emulatorAlive(context.stateDir), false);
    assert.equal(context.gate?.status, 1);
    assert.match(context.gate.stderr, /Android device proof FAILED/);
  } finally {
    removeFixture(context);
  }
});

test("deadline-boundary package timeout after a completed stable cycle is accepted and proceeds to install", () => {
  const context = runScenario("stability-boundary-timeout", {
    stabilityTimeout: 4,
    scriptTimeout: 30,
    proofTimeout: 2,
    taggedProofLine: taggedProofLine(activityReport()),
  });
  try {
    assert.equal(context.result.status, 0, context.result.stderr);
    assert.equal(context.result.error, undefined);
    assert.ok(
      context.wallMs < 15000,
      `boundary exhaustion run must stay bounded, took ${context.wallMs}ms`,
    );
    assert.equal(context.report?.status, "passed");
    assert.equal(context.report.reason, null);
    assert.equal(context.report.accelerationMode, "tcg-software");
    assert.equal(context.report.evidenceBoundary, TCG_BOUNDARY);
    assert.equal(context.report.packageServiceStatus, "ready");
    assert.match(
      context.runnerLog,
      /\+ stability package probe elapsed=\d+s bound=4s probeStatus=124 output=<empty>/,
    );
    assert.match(
      context.runnerLog,
      /reached the 4s gate deadline budget after a completed successful probe cycle/,
    );
    assert.match(
      context.runnerLog,
      /deadline budget exhaustion accepted after a completed successful probe cycle with no concrete system_server death evidence/,
    );
    assert.match(
      context.runnerLog,
      /Pre-install stability gate accepted after \d+s under a 4s bound on a completed successful probe cycle/,
    );
    assert.doesNotMatch(context.runnerLog, /SKIP:/);
    assert.doesNotMatch(context.runnerLog, /system_server died/);
    assert.doesNotMatch(context.runnerLog, /Watchdog|DeadSystemException/);
    assert.match(context.adbInvocations, /\binstall\b/);
    assert.match(context.adbInvocations, /emu kill/);
    assert.match(context.adbInvocations, /DeviceProofActivity/);
    assert.match(context.adbInvocations, /GlesProofActivity/);
    assert.equal(
      context.emulatorLaunches.trim().split(/\r?\n/).length,
      1,
      "CPU and GLES proofs must share one emulator boot",
    );
    assert.equal(context.glesReport?.status, "passed");
    assert.equal(context.glesReport.reason, null);
    assert.equal(context.glesReport.probeStatus, 1);
    assert.equal(context.glesReport.runStatus, 0);
    assert.equal(context.glesReport.glesChecksum, GLES_CHECKSUM);
    assert.equal(context.glesReport.nonClearPixels, 1376);
    assert.equal(context.glesReport.repeatCount, 2);
    assert.equal(context.glesReport.repeatEqual, true);
    assert.equal(context.glesReport.accelerationMode, "tcg-software");
    assert.equal(context.glesReport.evidenceBoundary, GLES_BOUNDARY);
    assert.equal(context.glesGate?.status, 0, context.glesGate?.stderr);
    assert.match(context.glesGate.stdout, /software-GLES proof PASSED/);
    assert.match(context.runnerLog, /launching GLES proof on the same booted emulator/);
    assert.equal(emulatorAlive(context.stateDir), false);
    assert.equal(context.gate?.status, 0, context.gate?.stderr);
    assert.match(context.gate.stdout, /Android emulator proof PASSED/);
    assert.doesNotMatch(context.gate.stdout, /honest SKIP/);
  } finally {
    removeFixture(context);
  }
});

// The probe budget is min(remaining gate time, 10, script remaining). A
// bound at or above 10 lets the first package probe run long enough for a
// freshly booted TCG emulator to answer instead of timing out on the old
// 5s cap, while a pre-deadline timeout without death evidence still fails
// closed instead of becoming an honest SKIP.
test("package probe timeout before the stability deadline without death evidence remains failed", () => {
  const context = runScenario("stability-predeadline-timeout", {
    stabilityTimeout: 15,
    scriptTimeout: 40,
    proofTimeout: 2,
  });
  try {
    assert.equal(context.result.status, 1, context.result.stderr);
    assert.equal(context.result.error, undefined);
    assert.ok(
      context.wallMs < 30000,
      `pre-deadline timeout run must stay bounded, took ${context.wallMs}ms`,
    );
    assert.equal(context.report?.status, "failed");
    assert.match(
      context.report.reason,
      /bounded pre-install stability gate detected an unstable emulator/,
    );
    assert.match(context.report.reason, /under a 15s bound/);
    assert.match(context.report.reason, /packageProbeStatus=124/);
    assert.match(context.report.reason, /pidofStatus=0/);
    assert.match(context.report.reason, /pidofOutput=1234/);
    assert.doesNotMatch(context.report.reason, /^SKIP:/);
    assert.match(
      context.runnerLog,
      /\+ stability package probe elapsed=\d+s bound=15s probeStatus=124 output=<empty>/,
    );
    assert.doesNotMatch(context.runnerLog, /reached the 15s gate deadline budget/);
    assert.doesNotMatch(context.runnerLog, /deadline budget exhaustion accepted/);
    assert.doesNotMatch(context.adbInvocations, /\binstall\b/);
    assert.match(context.adbInvocations, /emu kill/);
    assert.equal(emulatorAlive(context.stateDir), false);
    assert.equal(context.gate?.status, 1);
    assert.match(context.gate.stderr, /real mismatch\/error, not an honest SKIP/);
  } finally {
    removeFixture(context);
  }
});

test("emulator exit during the bounded stability gate fails instead of becoming a TCG SKIP", () => {
  const context = runScenario("emulator-exit-stability");
  try {
    assert.equal(context.result.status, 1, context.result.stderr);
    assert.equal(context.report?.status, "failed");
    assert.match(context.report.reason, /emulator exited/);
    assert.doesNotMatch(context.report.reason, /^SKIP:/);
    assert.doesNotMatch(context.adbInvocations, /\binstall\b/);
    assert.equal(emulatorAlive(context.stateDir), false);
    assert.equal(context.gate?.status, 1);
    assert.match(context.gate.stderr, /Android device proof FAILED/);
  } finally {
    removeFixture(context);
  }
});

test("KVM package-service death is not widened into honest SKIP and remains failed", () => {
  const context = runScenario("kvm-service-death", {
    kvm: true,
    stabilityTimeout: 2,
  });
  try {
    assert.equal(context.result.status, 1, context.result.stderr);
    assert.equal(context.report?.status, "failed");
    assert.equal(context.report.accelerationMode, "kvm");
    assert.equal(context.report.accelerationFlag, "-accel auto");
    assert.equal(context.report.evidenceBoundary, KVM_BOUNDARY);
    assert.match(
      context.report.reason,
      /bounded pre-install stability gate detected an unstable emulator/,
    );
    assert.match(context.report.reason, /Can't find service: package/);
    assert.doesNotMatch(context.report.reason, /^SKIP:/);
    assert.doesNotMatch(context.adbInvocations, /\binstall\b/);
    assert.match(context.emulatorLaunches, /-accel auto/);
    assert.match(context.adbInvocations, /emu kill/);
    assert.equal(emulatorAlive(context.stateDir), false);
    assert.equal(context.gate?.status, 1);
    assert.match(context.gate.stderr, /Android device proof FAILED/);
  } finally {
    removeFixture(context);
  }
});

test("same-boot runner captures validator-clean CPU and GLES passes with exact GLES fields", () => {
  const context = runScenario("pass-through", {
    stabilityTimeout: 5,
    packageTimeout: 2,
    proofTimeout: 2,
    taggedProofLine: taggedProofLine(activityReport()),
    taggedGlesProofLine: taggedGlesReportLine(glesPassedReport()),
  });
  try {
    assert.equal(context.result.status, 0, context.result.stderr);
    assert.equal(context.result.error, undefined);
    assert.equal(context.report?.status, "passed");
    assert.equal(context.report.baselineChecksum, EXPECTED_CHECKSUM);
    assert.equal(context.report.presentedChecksum, EXPECTED_CHECKSUM);
    assert.equal(context.report.pixelCopyReadbackChecksum, EXPECTED_CHECKSUM);
    assert.equal(context.gate?.status, 0, context.gate?.stderr);
    assert.equal(context.glesReport?.status, "passed");
    assert.equal(context.glesReport?.glesChecksum, GLES_CHECKSUM);
    assert.equal(context.glesReport?.nonClearPixels, 1376);
    assert.equal(context.glesReport?.repeatCount, 2);
    assert.equal(context.glesReport?.repeatEqual, true);
    assert.deepEqual(context.glesReport?.driverInfo, glesPassedReport().driverInfo);
    assert.equal(context.glesReport?.evidenceBoundary, GLES_BOUNDARY);
    assert.equal(context.glesGate?.status, 0, context.glesGate?.stderr);
    assert.match(context.glesGate.stdout, /software-GLES proof PASSED/);
    assert.match(context.adbInvocations, /start -W -n com\.moui\.sun\.proof\/\.DeviceProofActivity/);
    assert.match(context.adbInvocations, /start -W -n com\.moui\.sun\.proof\/\.GlesProofActivity/);
    assert.doesNotMatch(context.runnerLog, /SKIP:/);
    assert.equal(
      context.emulatorLaunches.trim().split(/\r?\n/).length,
      1,
    );
    assert.equal(emulatorAlive(context.stateDir), false);
  } finally {
    removeFixture(context);
  }
});

test("same-boot runner accepts a typed unavailable GLES SKIP code and keeps the CPU pass separate", () => {
  const context = runScenario("pass-through", {
    stabilityTimeout: 5,
    packageTimeout: 2,
    proofTimeout: 2,
    taggedProofLine: taggedProofLine(activityReport()),
    taggedGlesProofLine: taggedGlesReportLine(glesSkippedReport(5)),
  });
  try {
    assert.equal(context.result.status, 0, context.result.stderr);
    assert.equal(context.result.error, undefined);
    assert.equal(context.report?.status, "passed");
    assert.equal(context.gate?.status, 0, context.gate?.stderr);
    assert.equal(context.glesReport?.status, "skipped");
    assert.equal(context.glesReport?.probeStatus, 5);
    assert.equal(
      context.glesReport?.reason,
      "GLES unavailable: unsupported RGBA8 PBuffer GLES2 EGL config (probeStatus=5)",
    );
    assert.equal(context.glesReport?.runStatus, null);
    assert.equal(context.glesReport?.glesChecksum, null);
    assert.equal(context.glesReport?.nonClearPixels, null);
    assert.equal(context.glesReport?.repeatCount, null);
    assert.equal(context.glesReport?.repeatEqual, null);
    assert.equal(context.glesReport?.driverInfo, null);
    assert.equal(context.glesGate?.status, 0, context.glesGate?.stderr);
    assert.match(context.glesGate.stdout, /software-GLES proof honest SKIP/);
    assert.doesNotMatch(context.glesGate.stdout, /PASSED/);
    assert.equal(
      context.emulatorLaunches.trim().split(/\r?\n/).length,
      1,
    );
    assert.equal(emulatorAlive(context.stateDir), false);
  } finally {
    removeFixture(context);
  }
});

test("ready-context repeated-frame mismatch fails the runner while preserving the captured CPU report", () => {
  const context = runScenario("pass-through", {
    stabilityTimeout: 5,
    packageTimeout: 2,
    proofTimeout: 2,
    taggedProofLine: taggedProofLine(activityReport()),
    taggedGlesProofLine: taggedGlesReportLine(glesFailedReport(10)),
  });
  try {
    assert.equal(context.result.status, 1, context.result.stderr);
    assert.equal(context.report?.status, "passed");
    assert.equal(context.gate?.status, 0, context.gate?.stderr);
    assert.equal(context.glesReport?.status, "failed");
    assert.equal(context.glesReport?.probeStatus, 1);
    assert.equal(context.glesReport?.runStatus, 10);
    assert.equal(context.glesReport?.repeatCount, 2);
    assert.equal(context.glesReport?.repeatEqual, false);
    assert.match(context.glesReport?.reason, /repeated frame checksum mismatch/);
    assert.equal(context.glesGate?.status, 1);
    assert.match(context.glesGate.stderr, /software-GLES proof FAILED/);
    assert.equal(emulatorAlive(context.stateDir), false);
  } finally {
    removeFixture(context);
  }
});

test("missing, duplicate, or malformed GLES tagged lines after the CPU pass fail closed", () => {
  for (const taggedGles of [
    null,
    `${taggedGlesReportLine(glesPassedReport())}\n${taggedGlesReportLine(glesPassedReport())}`,
    "12-30 12:00:00.000 I MOUI_ANDROID_GLES_PROOF: {not-json}",
    "12-30 12:00:00.000 I MOUI_ANDROID_GLES_PROOF: no-json-object",
  ]) {
    const context = runScenario("pass-through", {
      stabilityTimeout: 5,
      packageTimeout: 2,
      proofTimeout: 2,
      taggedProofLine: taggedProofLine(activityReport()),
      taggedGlesProofLine: taggedGles,
    });
    try {
      assert.equal(context.result.status, 1, String(taggedGles));
      assert.equal(
        context.report?.status,
        "passed",
        `${String(taggedGles)}: CPU report=${JSON.stringify(context.report)}`,
      );
      assert.equal(context.gate?.status, 0, context.gate?.stderr);
      assert.equal(context.glesReport?.status, "failed");
      assert.equal(context.glesGate?.status, 1);
      assert.match(context.glesGate.stderr, /invalid/);
      if (taggedGles === null) {
        assert.match(
          context.glesReport?.reason,
          /emitted no MOUI_ANDROID_GLES_PROOF report within 2s/,
        );
        assert.equal(context.glesReport?.probeStatus, null);
      } else if (taggedGles.includes("\n")) {
        assert.match(context.glesReport?.reason, /expected exactly one/);
      } else {
        assert.match(context.glesReport?.reason, /JSON object|parse|valid JSON/);
      }
      assert.equal(emulatorAlive(context.stateDir), false);
    } finally {
      removeFixture(context);
    }
  }
});

test("GLES Activity start failure after the CPU pass writes an unobserved failure and exits 1", () => {
  const context = runScenario("gles-activity-failure", {
    stabilityTimeout: 5,
    packageTimeout: 2,
    proofTimeout: 2,
    taggedProofLine: taggedProofLine(activityReport()),
  });
  try {
    assert.equal(context.result.status, 1, context.result.stderr);
    assert.equal(context.report?.status, "passed");
    assert.equal(context.gate?.status, 0, context.gate?.stderr);
    assert.equal(context.glesReport?.status, "failed");
    assert.equal(context.glesReport?.probeStatus, null);
    assert.equal(context.glesReport?.runStatus, null);
    assert.match(context.glesReport?.reason, /GLES proof Activity could not be started/);
    assert.equal(context.glesGate?.status, 1);
    assert.match(context.adbInvocations, /GlesProofActivity/);
    assert.equal(
      context.emulatorLaunches.trim().split(/\r?\n/).length,
      1,
    );
    assert.equal(emulatorAlive(context.stateDir), false);
  } finally {
    removeFixture(context);
  }
});

test("CPU failure before GLES launch leaves GLES unobserved and never writes a GLES report", () => {
  const context = runScenario("checksum-mismatch", {
    taggedProofLine: taggedProofLine(
      activityReport({ presentedChecksum: "2412021406753178771" }),
    ),
  });
  try {
    assert.equal(context.result.status, 1, context.result.stderr);
    assert.equal(context.report?.status, "failed");
    assert.equal(context.gate?.status, 1);
    assert.equal(context.glesReport, null);
    assert.equal(context.glesGate, null);
    assert.doesNotMatch(context.adbInvocations, /GlesProofActivity/);
    assert.equal(emulatorAlive(context.stateDir), false);
  } finally {
    removeFixture(context);
  }
});
