#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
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
import {
  ACCESSIBILITY_EVENTS_PASS_BOUNDARY,
  ACCESSIBILITY_EVENTS_RAW_1_TAG,
  ACCESSIBILITY_EVENTS_RAW_2_TAG,
  ACCESSIBILITY_EVENTS_RAW_KIND,
  ACCESSIBILITY_EVENTS_SERVICE_COMPONENT,
  ACCESSIBILITY_EVENTS_SERVICE_CLASS,
  ACCESSIBILITY_EVENTS_SKIP_BOUNDARY,
  eventFactsChecksumFor,
  observationChecksumFor,
} from "./write-accessibility-events-proof.mjs";
import { transportFramesForText } from "./reassemble-accessibility-logcat.mjs";
import {
  ALL_FALSE_CLAIMS,
  EMPTY_SKIP_CLEANUP,
  EXACT_OBSERVATION_FIELDS,
  PASSED_BOUNDARY,
  PASSED_CLAIMS,
  PASSED_CLEANUP,
  PASSED_STAGE,
  SKIPPED_BOUNDARY,
  STATE_PREFIXES,
  canonicalJson,
  fnv1a64,
  repeatIdentityFor,
} from "../ime-android/report-schema.mjs";

const dir = dirname(fileURLToPath(import.meta.url));
const EXPECTED_CHECKSUM = "2412021406753178770";
const TCG_BOUNDARY = "android-emulator-software-tcg-not-physical-device-L3";
const KVM_BOUNDARY = "emulator-route-level-not-physical-device-L3";
const EVENTS_CLEANUP_BOUNDARY =
  "activity-detaches-posted-views-and-clears-bounded-service-records";

function sha256(text) {
  return createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex");
}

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
      : > "$FAKE_STATE_DIR/ime-active-log"
      exit 0
    fi
    if [[ "$*" == *"MOUI_ANDROID_IME_PROOF:I"* ]]; then
      if [[ -f "$FAKE_STATE_DIR/ime-active-log" ]]; then
        cat "$FAKE_STATE_DIR/ime-active-log"
      fi
      exit 0
    fi
    filtered_event_index=""
    for argument in "$@"; do
      case "$argument" in
        MOUI_ANDROID_A11Y_EVENTS_RAW_1:I) filtered_event_index=1 ;;
        MOUI_ANDROID_A11Y_EVENTS_RAW_2:I) filtered_event_index=2 ;;
      esac
    done
    if [[ -n "$filtered_event_index" ]]; then
      if [[ "$scenario" != "events-emulator-exit" &&
            -f "$FAKE_STATE_DIR/events-observation-$filtered_event_index.launched" ]]; then
        if [[ "$filtered_event_index" == "1" ]]; then
          raw_line="\${FAKE_EVENTS_RAW1_LINE:-}"
        else
          raw_line="\${FAKE_EVENTS_RAW2_LINE:-}"
        fi
        if [[ -n "$raw_line" ]]; then
          printf '%s\\n' "$raw_line"
        fi
        if [[ "$filtered_event_index" == "1" &&
              -n "\${FAKE_EVENTS_RAW1_TRANSPORT_LINES:-}" ]]; then
          printf '%s\\n' "$FAKE_EVENTS_RAW1_TRANSPORT_LINES"
        fi
        if [[ "$filtered_event_index" == "2" &&
              -n "\${FAKE_EVENTS_RAW2_TRANSPORT_LINES:-}" ]]; then
          printf '%s\\n' "$FAKE_EVENTS_RAW2_TRANSPORT_LINES"
        fi
      fi
      exit 0
    fi
    case "$scenario" in
      stability-service-death|stability-pidof-empty|install-service-death|install-unrelated-failure|kvm-service-death|stability-boundary-death)
        echo "12-30 11:56:02.879  613  650 W Watchdog: *** WATCHDOG KILLING SYSTEM PROCESS: Blocked in handler on main thread (main)"
        echo "12-30 11:56:03.369  613  650 W Watchdog: *** GOODBYE!"
        echo "12-30 11:56:11.760  613  613 E AndroidRuntime: DeadSystemException: The system died"
        ;;
      checksum-mismatch|stability-boundary-timeout|events-*|ime-pass|ime-delayed-chunks|ime-bridge-probe-skip|ime-failed-run|ime-cleanup-error|ime-report-missing|kvm-ime-skip)
        if [[ -n "$FAKE_TAGGED_PROOF_LINE" ]]; then
          printf '%s\\n' "$FAKE_TAGGED_PROOF_LINE"
        fi
        if [[ -n "\${FAKE_TAGGED_A11Y_LINES:-}" ]]; then
          printf '%s\\n' "$FAKE_TAGGED_A11Y_LINES"
        fi
        if [[ -n "\${FAKE_TAGGED_A11Y_TRANSPORT_LINES:-}" ]]; then
          printf '%s\\n' "$FAKE_TAGGED_A11Y_TRANSPORT_LINES"
        fi
        if [[ -n "\${FAKE_TAGGED_GLES_PROOF_LINE:-}" ]]; then
          printf '%s\\n' "$FAKE_TAGGED_GLES_PROOF_LINE"
        fi
        if [[ -f "$FAKE_STATE_DIR/events-observation-1.launched" &&
              -n "$FAKE_EVENTS_RAW1_LINE" ]]; then
          printf '%s\\n' "$FAKE_EVENTS_RAW1_LINE"
        fi
        if [[ -f "$FAKE_STATE_DIR/events-observation-1.launched" &&
              -n "\${FAKE_EVENTS_RAW1_TRANSPORT_LINES:-}" ]]; then
          printf '%s\\n' "$FAKE_EVENTS_RAW1_TRANSPORT_LINES"
        fi
        if [[ -f "$FAKE_STATE_DIR/events-observation-2.launched" &&
              -n "$FAKE_EVENTS_RAW2_LINE" ]]; then
          printf '%s\\n' "$FAKE_EVENTS_RAW2_LINE"
        fi
        if [[ -f "$FAKE_STATE_DIR/events-observation-2.launched" &&
              -n "\${FAKE_EVENTS_RAW2_TRANSPORT_LINES:-}" ]]; then
          printf '%s\\n' "$FAKE_EVENTS_RAW2_TRANSPORT_LINES"
        fi
        ;;
      *)
        echo "12-30 11:55:20.000  613  613 I ActivityManager: Startup"
        if [[ -n "\${FAKE_TAGGED_PROOF_LINE:-}" ]]; then
          printf '%s\\n' "$FAKE_TAGGED_PROOF_LINE"
        fi
        if [[ -n "\${FAKE_TAGGED_A11Y_LINES:-}" ]]; then
          printf '%s\\n' "$FAKE_TAGGED_A11Y_LINES"
        fi
        if [[ -n "\${FAKE_TAGGED_A11Y_TRANSPORT_LINES:-}" ]]; then
          printf '%s\\n' "$FAKE_TAGGED_A11Y_TRANSPORT_LINES"
        fi
        if [[ -n "\${FAKE_TAGGED_GLES_PROOF_LINE:-}" ]]; then
          printf '%s\\n' "$FAKE_TAGGED_GLES_PROOF_LINE"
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
      settings)
        action="$1"
        secure="$2"
        key="$3"
        value="\${4:-}"
        if [[ "$scenario" == "events-settings-read-fail" && "$action" == "get" ]]; then
          echo "Error: settings provider unavailable"
          exit 1
        fi
        if [[ "$scenario" == "events-cleanup-read-fail" && "$action" == "get" ]]; then
          settings_get_count="$(
            next_count "$FAKE_STATE_DIR/settings-get.count"
          )"
          if (( settings_get_count >= 5 )); then
            echo "Error: settings provider unavailable during cleanup"
            exit 1
          fi
        fi
        enabled_setting_file="$FAKE_STATE_DIR/enabled_accessibility_services.setting"
        accessibility_setting_file="$FAKE_STATE_DIR/accessibility_enabled.setting"
        case "$action" in
          get)
            if [[ "$key" == "enabled_accessibility_services" ]]; then
              if [[ -f "$enabled_setting_file" ]]; then
                cat "$enabled_setting_file"
              else
                printf '%s\\n' "\${FAKE_EVENTS_INITIAL_ENABLED_SERVICES:-null}"
              fi
            elif [[ "$key" == "accessibility_enabled" ]]; then
              if [[ -f "$accessibility_setting_file" ]]; then
                cat "$accessibility_setting_file"
              else
                printf '%s\\n' "\${FAKE_EVENTS_INITIAL_ACCESSIBILITY_ENABLED:-0}"
              fi
            else
              echo null
            fi
            exit 0
            ;;
          put)
            if [[ "$scenario" == "events-enable-put-fail" &&
                  "$key" == "enabled_accessibility_services" &&
                  "$value" == *SunAccessibilityEventsService* ]]; then
              echo "Error: secure settings update rejected"
              exit 1
            fi
            if [[ "$scenario" == "events-enable-verify-fail" &&
                  "$key" == "enabled_accessibility_services" &&
                  "$value" == *SunAccessibilityEventsService* ]]; then
              exit 0
            fi
            if [[ "$scenario" == "events-cleanup-accessibility-fail" &&
                  "$key" == "accessibility_enabled" &&
                  "$value" == "0" ]]; then
              echo "Error: secure settings restore rejected"
              exit 1
            fi
            if [[ "$key" == "enabled_accessibility_services" ]]; then
              printf '%s\\n' "$value" > "$enabled_setting_file"
            elif [[ "$key" == "accessibility_enabled" ]]; then
              printf '%s\\n' "$value" > "$accessibility_setting_file"
            fi
            exit 0
            ;;
          delete)
            if [[ "$scenario" == "events-cleanup-fail" &&
                  "$key" == "enabled_accessibility_services" ]]; then
              exit 0
            fi
            if [[ "$key" == "enabled_accessibility_services" ]]; then
              rm -f "$enabled_setting_file"
            elif [[ "$key" == "accessibility_enabled" ]]; then
              rm -f "$accessibility_setting_file"
            fi
            exit 0
            ;;
          *)
            exit 0
            ;;
        esac
        ;;
      dumpsys)
        if [[ "\${1:-}" == "accessibility" ]]; then
          enabled_setting_file="$FAKE_STATE_DIR/enabled_accessibility_services.setting"
          enabled_value="\${FAKE_EVENTS_INITIAL_ENABLED_SERVICES:-null}"
          if [[ -f "$enabled_setting_file" ]]; then
            enabled_value="$(cat "$enabled_setting_file")"
          fi
          echo "AccessibilityManager service dump"
          if [[ "$scenario" == "events-cleanup-dumpsys-stale" ]] ||
             [[ "$scenario" != "events-dumpsys-absent" &&
                "$enabled_value" == *SunAccessibilityEventsService* ]]; then
            echo "Enabled services: com.moui.sun.proof/com.moui.sun.proof.SunAccessibilityEventsService"
          fi
        fi
        exit 0
        ;;
      am)
        if [[ "\${1:-}" == "force-stop" ]]; then
          if [[ "$scenario" == "events-cleanup-force-stop-fail" ]]; then
            echo "Error: force-stop failed"
            exit 1
          fi
          touch "$FAKE_STATE_DIR/app-force-stopped"
          exit 0
        fi
        if [[ "\${1:-}" == "start" ]]; then
          activity_name=""
          last_arg=""
          previous=""
          for arg in "$@"; do
            if [[ "$previous" == "-n" ]]; then
              activity_name="$arg"
            fi
            previous="$arg"
            last_arg="$arg"
          done
          if [[ "$activity_name" == *"SunAccessibilityEventsProofActivity"* ]]; then
            if [[ "$scenario" == "events-launch-fail" ]]; then
              echo "Error: Activity class {$activity_name} not started"
              exit 1
            fi
            index="$last_arg"
            touch "$FAKE_STATE_DIR/events-observation-$index.launched"
            if [[ "$scenario" == "events-emulator-exit" ]]; then
              touch "$FAKE_STATE_DIR/emulator-exit"
              sleep 0.25
            fi
            echo "Starting: Intent { cmp=$activity_name }"
            exit 0
          fi
          if [[ "$activity_name" == *"GlesProofActivity"* ]]; then
            if [[ "$scenario" == "gles-activity-failure" ]]; then
              echo "Error: Activity class {$activity_name} not started"
              exit 1
            fi
            echo "Starting: Intent { cmp=$activity_name }"
          exit 0
          fi
          if [[ "$*" == *".ImeProofActivity"* ]]; then
            if [[ "$scenario" == "ime-report-missing" ]]; then
              : > "$FAKE_STATE_DIR/ime-active-log"
            elif [[ "$scenario" == "ime-delayed-chunks" && "$*" == *"--es runId ime-run-1"* ]]; then
              printf '%s' "\${FAKE_IME_RUN1_LOG:-}" | head -n 1 \
                > "$FAKE_STATE_DIR/ime-active-log"
              (
                sleep 0.5
                printf '%s' "\${FAKE_IME_RUN1_LOG:-}" \
                  > "$FAKE_STATE_DIR/ime-active-log"
              ) &
            elif [[ "$*" == *"--es runId ime-run-1"* ]]; then
              printf '%s' "\${FAKE_IME_RUN1_LOG:-}" > "$FAKE_STATE_DIR/ime-active-log"
            elif [[ "$*" == *"--es runId ime-run-2"* ]]; then
              printf '%s' "\${FAKE_IME_RUN2_LOG:-}" > "$FAKE_STATE_DIR/ime-active-log"
            fi
            echo "Starting: Intent { cmp=com.moui.sun.proof/.ImeProofActivity }"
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

function taggedAccessibilityLines(report) {
  const raw = JSON.stringify(report);
  return [
    `12-30 11:56:30.100  1234  1234 I MOUI_ANDROID_A11Y_RAW_1: ${raw}`,
    `12-30 11:56:30.200  1234  1234 I MOUI_ANDROID_A11Y_RAW_2: ${raw}`,
    `12-30 11:56:30.300  1234  1234 I MOUI_ANDROID_A11Y_PROOF: ${raw}`,
  ].join("\n");
}

function accessibilitySkippedReport(reason = "SKIP: provider unavailable in deterministic runner fixture") {
  return {
    schemaVersion: 1,
    kind: "moui-sun-android-a11y-proof",
    status: "skipped",
    reason,
    evidenceBoundary:
      "android-emulator-accessibility-node-provider-in-process-query-action-not-talkback-not-accessibility-service-not-inspector-not-physical-device-L3",
  };
}

function imeObservationFixture() {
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
  return observation;
}

function imeRunReportFixture({
  runId,
  status = "passed",
  stage = status === "passed" ? PASSED_STAGE : "bridge-probe",
  reason = status === "passed" ? null : "bounded Android InputConnection prerequisite unavailable",
  cleanup = status === "passed" ? PASSED_CLEANUP : EMPTY_SKIP_CLEANUP,
  claims = status === "passed" ? PASSED_CLAIMS : ALL_FALSE_CLAIMS,
} = {}) {
  const observation = status === "passed" ? imeObservationFixture() : null;
  const checksum =
    observation === null ? null : fnv1a64(canonicalJson(observation));
  return {
    schemaVersion: 1,
    kind: "moui-sun-android-ime-proof-run",
    platform: "android",
    status,
    evidenceBoundary:
      status === "passed" ? PASSED_BOUNDARY : SKIPPED_BOUNDARY,
    runId,
    stage,
    reason,
    observation,
    checksumAlgorithm: "fnv1a64",
    checksumScope:
      "sorted canonical JSON of normalized in-process Android bridge and composition observation fields; runId, timestamps, paths, and managed-emulator identifiers excluded",
    checksum,
    repeatIdentity: checksum === null ? null : repeatIdentityFor(checksum),
    claims: { ...claims },
    cleanup: { ...cleanup },
  };
}

function taggedImeLine(payload) {
  return `01-02 12:00:00.000  1000  1000 I MOUI_ANDROID_IME_PROOF: ${payload}`;
}

function imeLogcatFor(report, chunkSize = 700) {
  const payload = JSON.stringify(report);
  const count = Math.ceil(payload.length / chunkSize);
  const lines = [];
  for (let index = 0; index < count; index++) {
    lines.push(
      taggedImeLine(
        `CHUNKS|${count}|${index + 1}|${payload.slice(
          index * chunkSize,
          (index + 1) * chunkSize,
        )}`,
      ),
    );
  }
  return `${lines.join("\n")}\n`;
}

function imeLogsForScenario(scenario, accelerationMode) {
  if (scenario === "ime-report-missing") {
    return { run1: "", run2: "" };
  }
  if (scenario === "ime-bridge-probe-skip") {
    return {
      run1: imeLogcatFor(
        imeRunReportFixture({
          runId: "ime-run-1",
          status: "skipped",
          stage: "bridge-probe",
          reason: "native bridge probe failed in the real Android process",
        }),
      ),
      run2: imeLogcatFor(
        imeRunReportFixture({
          runId: "ime-run-2",
          status: "skipped",
          stage: "bridge-probe",
          reason: "native bridge probe failed in the real Android process",
        }),
      ),
    };
  }
  if (accelerationMode !== "tcg-software") {
    return {
      run1: imeLogcatFor(
        imeRunReportFixture({
          runId: "ime-run-1",
          status: "skipped",
          stage: "acceleration-mode",
          reason: "software-TCG acceleration is required for this bounded proof",
        }),
      ),
      run2: imeLogcatFor(
        imeRunReportFixture({
          runId: "ime-run-2",
          status: "skipped",
          stage: "acceleration-mode",
          reason: "software-TCG acceleration is required for this bounded proof",
        }),
      ),
    };
  }
  if (scenario === "ime-failed-run") {
    return {
      run1: imeLogcatFor(imeRunReportFixture({ runId: "ime-run-1" })),
      run2: imeLogcatFor(
        imeRunReportFixture({
          runId: "ime-run-2",
          status: "failed",
          stage: "runtime",
          reason: "real Android text state did not match the expected composition transaction",
          cleanup: EMPTY_SKIP_CLEANUP,
        }),
      ),
    };
  }
  if (scenario === "ime-cleanup-error") {
    const badCleanup = { ...PASSED_CLEANUP, cleanupErrors: 1 };
    return {
      run1: imeLogcatFor(
        imeRunReportFixture({ runId: "ime-run-1", cleanup: badCleanup }),
      ),
      run2: imeLogcatFor(
        imeRunReportFixture({ runId: "ime-run-2", cleanup: badCleanup }),
      ),
    };
  }
  return {
    run1: imeLogcatFor(imeRunReportFixture({ runId: "ime-run-1" })),
    run2: imeLogcatFor(imeRunReportFixture({ runId: "ime-run-2" })),
  };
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

function eventsEventFacts() {
  return {
    announcementDelivered: true,
    focusDelivered: true,
    targetCallbackCount: 2,
    ignoredCallbackCount: 0,
    callbackErrorCount: 0,
    overflow: false,
    droppedCallbackCount: 0,
    orderingValid: true,
    announcementBeforeFocus: true,
    eventTimesNonDecreasing: true,
    payloadMatchesExpected: true,
    provenanceMatchesExpected: true,
    serviceRegistrationValid: true,
  };
}

function eventsObservation(announcementTime, focusTime) {
  return {
    service: {
      className: ACCESSIBILITY_EVENTS_SERVICE_CLASS,
      isAccessibilityServiceSubclass: true,
      connected: true,
      onServiceConnectedCalls: 1,
      serviceInfoApplied: true,
      packageName: "com.moui.sun.proof",
      componentName: ACCESSIBILITY_EVENTS_SERVICE_COMPONENT,
      eventTypes: 49152,
      feedbackType: 16,
      notificationTimeout: 100,
      flags: 16,
    },
    posting: {
      announcementRoute: "android.view.View.announceForAccessibility",
      announcementPayloadText: "Sun announcement: Status ready",
      announcementSourceClassName: "android.widget.TextView",
      focusRoute:
        "android.view.View.sendAccessibilityEvent(" +
        "AccessibilityEvent.TYPE_VIEW_ACCESSIBILITY_FOCUSED)",
      focusPayloadContentDescription: "Sun focus: Name field",
      focusSourceClassName: "android.widget.Button",
      announcementAttempts: 1,
      focusAttempts: 1,
      focusSendInvoked: true,
      boundedPumpTimeoutMs: 10000,
      deliveryTimeoutMs: 10000,
    },
    events: [
      {
        order: 1,
        eventType: 16384,
        eventTypeName: "TYPE_ANNOUNCEMENT",
        text: ["Sun announcement: Status ready"],
        contentDescription: null,
        packageName: "com.moui.sun.proof",
        className: "android.widget.TextView",
        eventTimeMs: announcementTime,
        eventTimePresent: true,
        callbackError: null,
      },
      {
        order: 2,
        eventType: 32768,
        eventTypeName: "TYPE_VIEW_ACCESSIBILITY_FOCUSED",
        text: [],
        contentDescription: "Sun focus: Name field",
        packageName: "com.moui.sun.proof",
        className: "android.widget.Button",
        eventTimeMs: focusTime,
        eventTimePresent: true,
        callbackError: null,
      },
    ],
    counts: {
      callbackCount: 2,
      targetCallbackCount: 2,
      ignoredCallbackCount: 0,
      retainedCallbackRecordCount: 2,
      droppedCallbackCount: 0,
      overflow: false,
      callbackErrorCount: 0,
      callbackErrorMessages: [],
      maxRetainedRecords: 64,
    },
    ordering: {
      sequenceAscending: true,
      eventTimesNonDecreasing: true,
      announcementBeforeFocus: true,
    },
    runtime: {
      androidRelease: "15",
      sdkInt: 35,
      process: "same-app-process",
      boundary: ACCESSIBILITY_EVENTS_PASS_BOUNDARY,
    },
    cleanup: {
      postedViewsDetached: true,
      serviceStateCleared: true,
      retainedCallbackRecordCountAfterCleanup: 0,
      retainedEventObjectCount: 0,
      leakedProcessesObserved: false,
      cleanupBoundary: EVENTS_CLEANUP_BOUNDARY,
    },
    accessibilityManager: {
      managerEnabled: true,
      installedServiceContainsHarness: true,
      enabledServiceContainsHarness: true,
      harnessServiceComponent: ACCESSIBILITY_EVENTS_SERVICE_COMPONENT,
    },
  };
}

function eventsRawPassedReport(
  announcementTime = 1000,
  focusTime = 1010,
) {
  const facts = eventsEventFacts();
  return {
    schemaVersion: 1,
    kind: ACCESSIBILITY_EVENTS_RAW_KIND,
    status: "passed",
    reason: "",
    evidenceBoundary: ACCESSIBILITY_EVENTS_PASS_BOUNDARY,
    observation: eventsObservation(announcementTime, focusTime),
    eventFacts: facts,
    eventFactsChecksum: eventFactsChecksumFor(facts),
    runtimeObserved: true,
  };
}

function eventsRawSkippedReport(stage = "announcement-callback-absent") {
  return {
    schemaVersion: 1,
    kind: ACCESSIBILITY_EVENTS_RAW_KIND,
    status: "skipped",
    reason:
      "SKIP: delivered announcement callback remained absent within 10000 ms",
    evidenceBoundary: ACCESSIBILITY_EVENTS_SKIP_BOUNDARY,
    observation: null,
    observationChecksum: null,
    eventFacts: null,
    eventFactsChecksum: null,
    runtimeObserved: false,
    skippedStage: stage,
  };
}

function eventsRawFailedReport(stage = "delivery-validation") {
  return {
    schemaVersion: 1,
    kind: ACCESSIBILITY_EVENTS_RAW_KIND,
    status: "failed",
    reason:
      "FAILED: service recorded unexpected callback counts total=1 target=1 ignored=0 retained=1",
    evidenceBoundary: ACCESSIBILITY_EVENTS_PASS_BOUNDARY,
    observation: null,
    observationChecksum: null,
    eventFacts: null,
    eventFactsChecksum: null,
    runtimeObserved: false,
    failureStage: stage,
  };
}

function taggedEventsLine(index, report) {
  const tag = index === 1
    ? ACCESSIBILITY_EVENTS_RAW_1_TAG
    : ACCESSIBILITY_EVENTS_RAW_2_TAG;
  return `12-30 12:00:00.000  1234  1234 I ${tag}: ${JSON.stringify(report)}`;
}

function chunkedTransportLines(tag, report, startIndex = 1) {
  const raw = JSON.stringify(report);
  return transportFramesForText(raw)
    .map((frame, offset) =>
      `12-30 12:00:00.${String(startIndex + offset).padStart(3, "0")}  ` +
        `1234  1234 I ${tag}: ${frame}`,
    )
    .join("\n");
}

function chunkedAccessibilityLines(report) {
  return [
    chunkedTransportLines("MOUI_ANDROID_A11Y_RAW_1", report, 1),
    chunkedTransportLines("MOUI_ANDROID_A11Y_RAW_2", report, 20),
    chunkedTransportLines("MOUI_ANDROID_A11Y_PROOF", report, 40),
  ].join("\n");
}

function chunkedEventsLines(index, report) {
  const tag = index === 1
    ? ACCESSIBILITY_EVENTS_RAW_1_TAG
    : ACCESSIBILITY_EVENTS_RAW_2_TAG;
  return chunkedTransportLines(tag, report, index === 1 ? 1 : 20);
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
  mkdirSync(join(root, "scripts/ime-android"), { recursive: true });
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
    join(root, "scripts/android/write-accessibility-proof.mjs"),
    readFileSync(join(dir, "write-accessibility-proof.mjs"), "utf8"),
  );
  writeFileSync(
    join(root, "scripts/android/write-accessibility-events-proof.mjs"),
    readFileSync(join(dir, "write-accessibility-events-proof.mjs"), "utf8"),
  );
  writeFileSync(
    join(root, "scripts/android/reassemble-accessibility-logcat.mjs"),
    readFileSync(join(dir, "reassemble-accessibility-logcat.mjs"), "utf8"),
  );
  writeFileSync(
    join(root, "scripts/android/check-accessibility-events-proof.mjs"),
    readFileSync(join(dir, "check-accessibility-events-proof.mjs"), "utf8"),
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
    gatePath,
    readFileSync(join(dir, "check-device-proof.mjs"), "utf8"),
  );
  for (const name of [
    "report-schema.mjs",
    "validate-report.mjs",
    "write-ime-proof.mjs",
  ]) {
    writeFileSync(
      join(root, "scripts/ime-android", name),
      readFileSync(join(dir, "..", "ime-android", name), "utf8"),
    );
  }
  if (!options.missingApk) {
    writeFileSync(
      join(root, "artifacts/android/proof-apk/MoUISunAndroidProof.apk"),
      "fake proof APK for deterministic runner tests\n",
    );
  }
  executable(emulatorPath, fakeEmulator);
  executable(adbPath, fakeAdb);
  executable(avdmanagerPath, fakeAvdmanager);

  const env = {
    ...process.env,
    PATH: `${fakeBin}:${process.env.PATH ?? ""}`,
    ANDROID_HOME: options.missingSdk ? join(root, "missing-sdk") : sdkRoot,
    ANDROID_SDK_ROOT: options.missingSdk ? join(root, "missing-sdk") : sdkRoot,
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
    ANDROID_EVENTS_TIMEOUT: String(options.eventsTimeout ?? 1),
    FAKE_STATE_DIR: stateDir,
    FAKE_ADB_SCENARIO: scenario,
    FAKE_EVENTS_INITIAL_ENABLED_SERVICES:
      options.initialEnabledServices ?? "null",
    FAKE_EVENTS_INITIAL_ACCESSIBILITY_ENABLED:
      options.initialAccessibilityEnabled ?? "0",
  };
  const imeFixtureScenario =
    scenario.startsWith("ime-") || scenario === "kvm-ime-skip";
  if (options.taggedA11yLines) {
    env.FAKE_TAGGED_A11Y_LINES = options.taggedA11yLines;
  }
  if (options.taggedA11yTransportLines) {
    env.FAKE_TAGGED_A11Y_TRANSPORT_LINES = options.taggedA11yTransportLines;
  }
  if (
    (options.taggedProofLine || imeFixtureScenario) &&
    !options.taggedA11yLines &&
    !options.taggedA11yTransportLines
  ) {
    env.FAKE_TAGGED_A11Y_LINES = taggedAccessibilityLines(
      accessibilitySkippedReport(),
    );
  }
  if (Object.prototype.hasOwnProperty.call(options, "taggedGlesProofLine")) {
    if (options.taggedGlesProofLine !== null) {
      env.FAKE_TAGGED_GLES_PROOF_LINE = options.taggedGlesProofLine;
    }
  } else if (
    imeFixtureScenario ||
    options.taggedProofLine
  ) {
    env.FAKE_TAGGED_GLES_PROOF_LINE = taggedGlesReportLine(glesPassedReport());
  }
  const raw1Line = Object.prototype.hasOwnProperty.call(
    options,
    "eventsRaw1Line",
  )
    ? options.eventsRaw1Line
    : taggedEventsLine(1, eventsRawPassedReport(1000, 1010));
  const raw2Line = Object.prototype.hasOwnProperty.call(
    options,
    "eventsRaw2Line",
  )
    ? options.eventsRaw2Line
    : taggedEventsLine(2, eventsRawPassedReport(2000, 2010));
  if (raw1Line !== undefined) env.FAKE_EVENTS_RAW1_LINE = raw1Line;
  if (raw2Line !== undefined) env.FAKE_EVENTS_RAW2_LINE = raw2Line;
  if (options.eventsRaw1TransportLines) {
    env.FAKE_EVENTS_RAW1_TRANSPORT_LINES = options.eventsRaw1TransportLines;
  }
  if (options.eventsRaw2TransportLines) {
    env.FAKE_EVENTS_RAW2_TRANSPORT_LINES = options.eventsRaw2TransportLines;
  }
  const accelerationMode = options.kvm ? "kvm" : "tcg-software";
  const imeLogs = imeLogsForScenario(scenario, accelerationMode);
  env.FAKE_IME_RUN1_LOG = imeLogs.run1;
  env.FAKE_IME_RUN2_LOG = imeLogs.run2;
  if (options.taggedProofLine) {
    env.FAKE_TAGGED_PROOF_LINE = options.taggedProofLine;
  } else if (imeFixtureScenario) {
    env.FAKE_TAGGED_PROOF_LINE = taggedProofLine(activityReport());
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
  const imeReportPath = join(root, "artifacts/android/ime-proof.json");
  const imeReport = existsSync(imeReportPath)
    ? JSON.parse(readFileSync(imeReportPath, "utf8"))
    : null;
  const gate =
    report === null
      ? null
      : spawnSync(process.execPath, [gatePath, reportPath], {
          encoding: "utf8",
          timeout: 10000,
        });
  const glesReport = existsSync(glesReportPath)
    ? JSON.parse(readFileSync(glesReportPath, "utf8"))
    : null;
  const glesGate =
    glesReport === null
      ? null
      : spawnSync(process.execPath, [glesGatePath, glesReportPath], {
          encoding: "utf8",
          timeout: 10000,
        });
  const eventsReportPath = join(
    root,
    "artifacts/android/accessibility-events-proof.json",
  );
  const eventsReport = existsSync(eventsReportPath)
    ? JSON.parse(readFileSync(eventsReportPath, "utf8"))
    : null;
  const eventsGate =
    eventsReport === null
      ? null
      : spawnSync(
          process.execPath,
          [
            join(root, "scripts/android/check-accessibility-events-proof.mjs"),
            eventsReportPath,
          ],
          {
            encoding: "utf8",
            timeout: 10000,
          },
        );
  const accessibilityReportPath = join(
    root,
    "artifacts/android/accessibility-proof.json",
  );
  const accessibilityReport = existsSync(accessibilityReportPath)
    ? JSON.parse(readFileSync(accessibilityReportPath, "utf8"))
    : null;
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
  const eventsFilteredLog = existsSync(
    join(root, "artifacts/android/accessibility-events-proof.logcat-filtered.txt"),
  )
    ? readFileSync(
        join(root, "artifacts/android/accessibility-events-proof.logcat-filtered.txt"),
        "utf8",
      )
    : "";
  const eventsFullLog = existsSync(
    join(root, "artifacts/android/accessibility-events-proof.logcat.txt"),
  )
    ? readFileSync(
        join(root, "artifacts/android/accessibility-events-proof.logcat.txt"),
        "utf8",
      )
    : "";
  const accessibilityFilteredLog = existsSync(
    join(root, "artifacts/android/accessibility-proof.logcat-filtered.txt"),
  )
    ? readFileSync(
        join(root, "artifacts/android/accessibility-proof.logcat-filtered.txt"),
        "utf8",
      )
    : "";
  const imeValidator = existsSync(imeReportPath)
    ? spawnSync(
        process.execPath,
        [
          join(root, "scripts/ime-android/validate-report.mjs"),
          imeReportPath,
        ],
        { encoding: "utf8", timeout: 10000 },
      )
    : null;

  return {
    root,
    stateDir,
    result,
    wallMs,
    report,
    imeReport,
    imeValidator,
    gate,
    reportPath,
    glesReport,
    glesGate,
    glesReportPath,
    eventsReport,
    eventsReportPath,
    eventsGate,
    eventsFilteredLog,
    eventsFullLog,
    accessibilityReport,
    accessibilityReportPath,
    accessibilityFilteredLog,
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
    assert.equal(context.imeReport?.status, "skipped");
    assert.equal(context.imeReport?.stage, "emulator-boot");
    assert.equal(context.imeReport?.observation, null);
    assert.equal(context.imeReport?.checksum, null);
    assert.equal(context.imeValidator?.status, 0, context.imeValidator?.stderr);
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
    assert.equal(context.imeReport?.status, "skipped");
    assert.equal(context.imeReport?.stage, "emulator-boot");
    assert.equal(context.imeReport?.observation, null);
    assert.equal(context.imeValidator?.status, 0, context.imeValidator?.stderr);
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
    assert.doesNotMatch(context.adbInvocations, /DeviceProofActivity/);
    assert.doesNotMatch(context.adbInvocations, /GlesProofActivity/);
    assert.equal(
      context.emulatorLaunches.trim().split(/\r?\n/).length,
      1,
    );
    assert.equal(context.glesReport, null);
    assert.equal(context.glesGate, null);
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
    assert.equal(context.imeReport?.status, "skipped");
    assert.equal(context.imeReport?.stage, "install");
    assert.match(context.imeReport?.reason ?? "", /deviceProofStatus=failed/);
    assert.equal(context.imeValidator?.status, 0, context.imeValidator?.stderr);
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
    assert.equal(context.imeReport?.status, "skipped");
    assert.equal(context.imeReport?.stage, "device-proof");
    assert.match(context.imeReport?.reason ?? "", /deviceProofStatus=failed/);
    assert.equal(context.imeValidator?.status, 0, context.imeValidator?.stderr);
  } finally {
    removeFixture(context);
  }
});

test("checksum mismatch remains failed exit 1", () => {
  const context = runScenario("checksum-mismatch", {
    taggedProofLine: taggedProofLine(
      activityReport({ presentedChecksum: "2412021406753178771" }),
    ),
    taggedA11yLines: taggedAccessibilityLines(accessibilitySkippedReport()),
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
    assert.equal(context.imeReport?.status, "skipped");
    assert.equal(context.imeReport?.stage, "device-proof");
    assert.equal(context.imeReport?.observation, null);
    assert.equal(context.imeValidator?.status, 0, context.imeValidator?.stderr);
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
    taggedA11yLines: taggedAccessibilityLines(accessibilitySkippedReport()),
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
    assert.match(
      context.runnerLog,
      /launching GLES proof on the same booted emulator/,
    );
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

function providerPassFixtureOptions(overrides = {}) {
  return {
    stabilityTimeout: 2,
    packageTimeout: 1,
    taggedProofLine: taggedProofLine(activityReport()),
    taggedA11yLines: taggedAccessibilityLines(accessibilitySkippedReport()),
    ...overrides,
  };
}

test("delivered accessibility events pass requires enabled service, two repeat-identical observations, and verified cleanup", () => {
  const context = runScenario(
    "events-pass",
    providerPassFixtureOptions({
      initialEnabledServices: "com.existing/.ExistingService",
    }),
  );
  try {
    assert.equal(context.result.status, 0, context.result.stderr);
    assert.equal(context.result.error, undefined);
    assert.equal(context.report?.status, "passed");
    assert.equal(context.gate?.status, 0, context.gate?.stderr);
    assert.equal(context.eventsReport?.status, "passed");
    assert.equal(context.eventsGate?.status, 0, context.eventsGate?.stderr);

    const events = context.eventsReport;
    assert.equal(events.schemaVersion, 1);
    assert.equal(events.kind, "moui-sun-android-a11y-events-proof");
    assert.equal(events.evidenceBoundary, ACCESSIBILITY_EVENTS_PASS_BOUNDARY);
    assert.equal(events.passes, 2);
    assert.equal(events.rawReportCount, 2);
    assert.equal(events.rawReportsByteIdentical, false);
    assert.equal(events.repeatIdentity, true);
    assert.equal(
      events.repeatMode,
      "two-independent-managed-emulator-accessibility-service-" +
        "announcement-focus-observations",
    );
    assert.equal(events.runtimeObserved, true);
    assert.equal(events.reason, null);
    assert.equal(events.observation.counts.callbackCount, 2);
    assert.equal(events.observation.counts.targetCallbackCount, 2);
    assert.equal(events.observation.counts.callbackErrorCount, 0);
    assert.equal(events.observation.counts.overflow, false);
    assert.equal(events.observation.events.length, 2);
    assert.equal(
      events.observation.events[0].eventTypeName,
      "TYPE_ANNOUNCEMENT",
    );
    assert.equal(
      events.observation.events[1].eventTypeName,
      "TYPE_VIEW_ACCESSIBILITY_FOCUSED",
    );
    assert.equal(
      events.observationChecksum,
      observationChecksumFor(eventsRawPassedReport(1000, 1010).observation),
    );
    assert.equal(
      events.eventFactsChecksum,
      eventFactsChecksumFor(eventsEventFacts()),
    );
    assert.equal(events.claims.status, "partial");
    assert.equal(
      events.claims.boundedDeliveryClaim,
      ACCESSIBILITY_EVENTS_PASS_BOUNDARY,
    );
    assert.equal(events.claims.talkbackDeliveredClaim, false);
    assert.equal(events.claims.inspectorObservationClaim, false);
    assert.equal(events.claims.physicalDeviceL3Claim, false);

    const runner = events.runner;
    assert.equal(
      runner.serviceComponent,
      ACCESSIBILITY_EVENTS_SERVICE_COMPONENT,
    );
    assert.equal(runner.enableAttempts, 1);
    assert.equal(runner.observationLaunches, 2);
    assert.equal(runner.launchAttempts, 2);
    assert.equal(runner.cleanupAttempts, 1);
    assert.equal(runner.serviceSettingsVerified, true);
    assert.equal(runner.dumpsysServiceObserved, true);
    assert.equal(runner.enabledServicesBefore, "com.existing/.ExistingService");
    assert.match(runner.enabledServicesAfterEnable, /com\.existing\/\.ExistingService/);
    assert.match(
      runner.enabledServicesAfterEnable,
      /SunAccessibilityEventsService/,
    );
    assert.equal(runner.accessibilityEnabledBefore, "0");
    assert.equal(runner.accessibilityEnabledAfterEnable, "1");
    assert.equal(
      runner.enabledServicesAfterCleanup,
      "com.existing/.ExistingService",
    );
    assert.equal(runner.accessibilityEnabledAfterCleanup, "0");
    assert.equal(runner.cleanupSettingsRestored, true);
    assert.equal(runner.cleanupAccessibilityRestored, true);
    assert.equal(runner.cleanupServiceRemovedFromDumpsys, true);
    assert.equal(runner.cleanupAppForceStopped, true);

    assert.match(
      context.adbInvocations,
      /shell settings put secure enabled_accessibility_services com\.existing\/\.ExistingService\n/,
    );
    assert.match(
      context.adbInvocations,
      /shell settings put secure accessibility_enabled 0\n/,
    );
    assert.match(context.eventsFilteredLog, /MOUI_ANDROID_A11Y_EVENTS_RAW_1/);
    assert.match(context.eventsFilteredLog, /MOUI_ANDROID_A11Y_EVENTS_RAW_2/);
    assert.match(context.eventsFullLog, /MOUI_ANDROID_A11Y_EVENTS_RAW_1/);
    assert.match(context.eventsGate.stdout, /delivered announcement\/focus events PASSED/);
    assert.match(context.eventsGate.stdout, /accessibility=partial/);
    assert.equal(emulatorAlive(context.stateDir), false);
  } finally {
    removeFixture(context);
  }
});

test("two independent in-process IME proof runs pass repeat-identically and validate", () => {
  const context = runScenario("ime-pass");
  try {
    assert.equal(context.result.status, 0, context.result.stderr);
    assert.equal(context.report?.status, "passed");
    assert.equal(context.imeReport?.status, "passed");
    assert.equal(context.imeReport?.runCount, 2);
    assert.deepEqual(context.imeReport?.runIds, ["ime-run-1", "ime-run-2"]);
    assert.equal(context.imeReport?.accelerationMode, "tcg-software");
    assert.equal(context.imeReport?.emulatorApi, 35);
    assert.equal(
      context.imeReport?.evidenceBoundary,
      "android-emulator-software-tcg-sun-inputconnection-ime-bridge-in-process-composition-not-system-keyboard-not-external-ime-not-physical-device-L3",
    );
    assert.equal(context.imeReport?.checksum, context.imeReport?.runs[0].checksum);
    assert.equal(context.imeReport?.checksum, context.imeReport?.runs[1].checksum);
    assert.equal(
      context.imeReport?.repeatIdentity,
      context.imeReport?.runs[0].repeatIdentity,
    );
    assert.equal(
      canonicalJson(context.imeReport?.observation),
      canonicalJson(context.imeReport?.runs[0].observation),
    );
    assert.equal(context.imeReport?.cleanup?.retainedHandles, 0);
    assert.equal(context.imeReport?.cleanup?.callbackErrors, 0);
    assert.equal(context.imeReport?.cleanup?.cleanupErrors, 0);
    assert.equal(context.imeReport?.cleanup?.adapterCreated, true);
    assert.equal(context.imeReport?.cleanup?.adapterDisposed, true);
    assert.equal(context.imeReport?.cleanup?.bridgeAttached, true);
    assert.equal(context.imeReport?.cleanup?.bridgeDetached, true);
    assert.match(
      context.adbInvocations,
      /am start -W -n com\.moui\.sun\.proof\/\.ImeProofActivity --es runId ime-run-1/,
    );
    assert.match(
      context.adbInvocations,
      /am start -W -n com\.moui\.sun\.proof\/\.ImeProofActivity --es runId ime-run-2/,
    );
    assert.match(context.runnerLog, /IME report writer status=0 validator status=0/);
    assert.equal(context.imeValidator?.status, 0, context.imeValidator?.stderr);
  } finally {
    removeFixture(context);
  }
});

test("chunked provider and delivered-events raw reports reassemble intact through runner transport", () => {
  const providerRaw = accessibilitySkippedReport(
    "SKIP: provider unavailable in deterministic runner fixture; " +
      "bounded-transport-padding=" + "p".repeat(9000),
  );
  const events1 = eventsRawPassedReport(1000, 1010);
  const events2 = eventsRawPassedReport(2000, 2010);
  const context = runScenario(
    "events-pass",
    providerPassFixtureOptions({
      initialEnabledServices: "com.existing/.ExistingService",
      taggedA11yLines: "",
      taggedA11yTransportLines: chunkedAccessibilityLines(providerRaw),
      eventsRaw1Line: "",
      eventsRaw2Line: "",
      eventsRaw1TransportLines: chunkedEventsLines(1, events1),
      eventsRaw2TransportLines: chunkedEventsLines(2, events2),
    }),
  );
  try {
    assert.equal(context.result.status, 0, context.result.stderr);
    assert.equal(context.result.error, undefined);
    assert.equal(context.report?.status, "passed");

    const provider = context.accessibilityReport;
    assert.equal(provider?.status, "skipped");
    assert.equal(provider.passes, 2);
    assert.equal(provider.rawReportCount, 2);
    assert.equal(provider.rawReportsByteIdentical, true);
    assert.equal(provider.repeatIdentity, true);
    assert.equal(provider.rawReportSha256, sha256(JSON.stringify(providerRaw)));
    assert.equal(
      provider.evidenceBoundary,
      "android-emulator-accessibility-node-provider-in-process-query-action-" +
        "not-talkback-not-accessibility-service-not-inspector-not-physical-" +
        "device-L3",
    );
    assert.equal(provider.rawReport.status, "skipped");

    const events = context.eventsReport;
    assert.equal(events?.status, "passed");
    assert.equal(events.rawReportCount, 2);
    assert.equal(events.rawReportsByteIdentical, false);
    assert.equal(events.repeatIdentity, true);
    assert.deepEqual(events.rawReportSha256s, [
      sha256(JSON.stringify(events1)),
      sha256(JSON.stringify(events2)),
    ]);
    assert.equal(events.observationChecksum, observationChecksumFor(events1.observation));

    assert.equal(
      context.accessibilityFilteredLog.match(/^MOUI_ANDROID_A11Y_RAW_1: /gm)?.length,
      1,
    );
    assert.equal(
      context.accessibilityFilteredLog.match(/^MOUI_ANDROID_A11Y_RAW_2: /gm)?.length,
      1,
    );
    assert.equal(
      context.accessibilityFilteredLog.match(/^MOUI_ANDROID_A11Y_PROOF: /gm)?.length,
      1,
    );
    assert.ok(
      context.accessibilityFilteredLog.includes(
        `MOUI_ANDROID_A11Y_RAW_1: ${JSON.stringify(providerRaw)}`,
      ),
    );
    assert.doesNotMatch(context.accessibilityFilteredLog, /MOUI_A11Y_XPORT_V1\|/);
    assert.doesNotMatch(context.eventsFilteredLog, /MOUI_A11Y_XPORT_V1\|/);
    assert.ok(
      context.eventsFilteredLog.includes(
        `MOUI_ANDROID_A11Y_EVENTS_RAW_1: ${JSON.stringify(events1)}`,
      ),
    );
    assert.ok(
      context.eventsFilteredLog.includes(
        `MOUI_ANDROID_A11Y_EVENTS_RAW_2: ${JSON.stringify(events2)}`,
      ),
    );
    assert.doesNotMatch(context.runnerLog, /transport validation rejected/);
  } finally {
    removeFixture(context);
  }
});

test("runner waits for the complete chunk sequence before accepting an IME run", () => {
  const context = runScenario("ime-delayed-chunks");
  try {
    assert.equal(context.result.status, 0, context.result.stderr);
    assert.equal(context.imeReport?.status, "passed");
    assert.equal(context.imeReport?.runCount, 2);
    assert.equal(context.imeValidator?.status, 0, context.imeValidator?.stderr);
    assert.match(context.runnerLog, /IME report writer status=0 validator status=0/);
  } finally {
    removeFixture(context);
  }
});

test("two bridge-probe SKIP runs produce an honest skipped aggregate with null observations", () => {
  const context = runScenario("ime-bridge-probe-skip");
  try {
    assert.equal(context.result.status, 0, context.result.stderr);
    assert.equal(context.report?.status, "passed");
    assert.equal(context.imeReport?.status, "skipped");
    assert.equal(context.imeReport?.stage, "bridge-probe");
    assert.equal(
      context.imeReport?.evidenceBoundary,
      "android-inputconnection-ime-runtime-not-observed-on-host",
    );
    assert.equal(context.imeReport?.observation, null);
    assert.equal(context.imeReport?.checksum, null);
    assert.equal(context.imeReport?.repeatIdentity, null);
    assert.equal(context.imeReport?.runCount, 2);
    assert.deepEqual(context.imeReport?.runIds, ["ime-run-1", "ime-run-2"]);
    assert.equal(context.imeReport?.claims?.systemKeyboardDeliveryObserved, false);
    assert.equal(context.imeReport?.claims?.inProcessAndroidCompositionObserved, false);
    assert.equal(context.imeReport?.cleanup?.adapterCreated, false);
    assert.equal(context.imeReport?.cleanup?.bridgeAttached, false);
    assert.equal(context.imeValidator?.status, 0, context.imeValidator?.stderr);
  } finally {
    removeFixture(context);
  }
});

test("delivered accessibility events produce honest SKIP when secure settings are unreadable", () => {
  const context = runScenario(
    "events-settings-read-fail",
    providerPassFixtureOptions(),
  );
  try {
    assert.equal(context.result.status, 0, context.result.stderr);
    assert.equal(context.eventsReport?.status, "skipped");
    assert.equal(context.eventsReport.evidenceBoundary, ACCESSIBILITY_EVENTS_SKIP_BOUNDARY);
    assert.equal(context.eventsReport.skippedStage, "service-enable-read");
    assert.equal(context.eventsReport.passes, 0);
    assert.equal(context.eventsReport.rawReportCount, 0);
    assert.equal(context.eventsReport.runtimeObserved, false);
    assert.equal(context.eventsReport.observation, null);
    assert.equal(context.eventsReport.observationChecksum, null);
    assert.equal(context.eventsReport.eventFacts, null);
    assert.equal(context.eventsReport.eventFactsChecksum, null);
    assert.equal(context.eventsReport.repeatIdentity, null);
    assert.equal(context.eventsReport.repeatMode, null);
    assert.equal(context.eventsReport.claims.boundedDeliveryClaim, null);
    assert.match(context.eventsReport.reason, /secure accessibility settings/);
    assert.equal(context.eventsGate?.status, 0, context.eventsGate?.stderr);
    assert.match(context.eventsGate.stdout, /honest SKIP/);
    assert.match(context.eventsGate.stdout, /stage=service-enable-read/);
    assert.doesNotMatch(
      context.adbInvocations,
      /shell settings put secure enabled_accessibility_services/,
    );
    assert.equal(context.report?.status, "passed");
  } finally {
    removeFixture(context);
  }
});

test("KVM acceleration records an honest acceleration-mode SKIP instead of software-TCG pass claims", () => {
  const context = runScenario("kvm-ime-skip", {
    kvm: true,
    taggedProofLine: taggedProofLine(
      activityReport({ evidenceBoundary: KVM_BOUNDARY }),
    ),
  });
  try {
    assert.equal(context.result.status, 0, context.result.stderr);
    assert.equal(context.report?.status, "passed");
    assert.equal(context.report?.accelerationMode, "kvm");
    assert.equal(context.imeReport?.status, "skipped");
    assert.equal(context.imeReport?.stage, "acceleration-mode");
    assert.equal(context.imeReport?.accelerationMode, "kvm");
    assert.equal(context.imeReport?.observation, null);
    assert.equal(context.imeReport?.claims?.emulatorSoftwareTcgAccelerationObserved, false);
    assert.equal(context.imeValidator?.status, 0, context.imeValidator?.stderr);
  } finally {
    removeFixture(context);
  }
});

test("delivered accessibility events produce honest SKIP when service enablement cannot be verified", () => {
  const context = runScenario(
    "events-dumpsys-absent",
    providerPassFixtureOptions(),
  );
  try {
    assert.equal(context.result.status, 0, context.result.stderr);
    assert.equal(context.eventsReport?.status, "skipped");
    assert.equal(
      context.eventsReport.skippedStage,
      "service-enable-verification",
    );
    assert.equal(context.eventsReport.passes, 0);
    assert.equal(context.eventsReport.observation, null);
    assert.equal(context.eventsReport.observationChecksum, null);
    assert.equal(context.eventsReport.eventFacts, null);
    assert.equal(context.eventsReport.eventFactsChecksum, null);
    assert.equal(context.eventsReport.runner.enableAttempts, 5);
    assert.equal(context.eventsReport.runner.serviceSettingsVerified, true);
    assert.equal(context.eventsReport.runner.dumpsysServiceObserved, false);
    assert.equal(context.eventsReport.runner.enabledServicesAfterCleanup, "null");
    assert.equal(context.eventsReport.runner.accessibilityEnabledAfterCleanup, "0");
    assert.equal(context.eventsReport.runner.cleanupSettingsRestored, true);
    assert.equal(context.eventsReport.runner.cleanupAccessibilityRestored, true);
    assert.equal(context.eventsReport.runner.cleanupServiceRemovedFromDumpsys, true);
    assert.equal(context.eventsReport.runner.cleanupAppForceStopped, true);
    assert.match(context.eventsReport.reason, /not observable as enabled/);
    assert.equal(context.eventsGate?.status, 0, context.eventsGate?.stderr);
    assert.match(context.eventsGate.stdout, /honest SKIP/);
    assert.match(context.eventsGate.stdout, /stage=service-enable-verification/);
  } finally {
    removeFixture(context);
  }
});

test("delivered accessibility events produce honest SKIP when a secure settings update is rejected", () => {
  const context = runScenario(
    "events-enable-put-fail",
    providerPassFixtureOptions(),
  );
  try {
    assert.equal(context.result.status, 0, context.result.stderr);
    assert.equal(context.eventsReport?.status, "skipped");
    assert.equal(context.eventsReport.skippedStage, "service-enable-settings");
    assert.equal(context.eventsReport.passes, 0);
    assert.equal(context.eventsReport.observation, null);
    assert.equal(context.eventsReport.observationChecksum, null);
    assert.equal(context.eventsReport.eventFacts, null);
    assert.equal(context.eventsReport.eventFactsChecksum, null);
    assert.equal(context.eventsReport.runner.enabledServicesAfterEnable, null);
    assert.equal(context.eventsReport.runner.enabledServicesAfterCleanup, "null");
    assert.equal(context.eventsReport.runner.accessibilityEnabledAfterCleanup, "0");
    assert.equal(context.eventsReport.runner.cleanupSettingsRestored, true);
    assert.equal(context.eventsReport.runner.cleanupAccessibilityRestored, true);
    assert.equal(context.eventsReport.runner.cleanupServiceRemovedFromDumpsys, true);
    assert.equal(context.eventsReport.runner.cleanupAppForceStopped, true);
    assert.match(context.eventsReport.reason, /rejected secure enabled_accessibility_services/);
    assert.equal(context.eventsGate?.status, 0, context.eventsGate?.stderr);
    assert.match(context.eventsGate.stdout, /honest SKIP/);
  } finally {
    removeFixture(context);
  }
});

test("delivered accessibility events produce honest SKIP when observation Activity launch fails", () => {
  const context = runScenario(
    "events-launch-fail",
    providerPassFixtureOptions(),
  );
  try {
    assert.equal(context.result.status, 0, context.result.stderr);
    assert.equal(context.eventsReport?.status, "skipped");
    assert.equal(context.eventsReport.skippedStage, "activity-launch");
    assert.equal(context.eventsReport.passes, 0);
    assert.equal(context.eventsReport.observation, null);
    assert.equal(context.eventsReport.observationChecksum, null);
    assert.equal(context.eventsReport.eventFacts, null);
    assert.equal(context.eventsReport.eventFactsChecksum, null);
    assert.equal(context.eventsReport.runner.observationLaunches, null);
    assert.equal(context.eventsReport.runner.launchAttempts, 1);
    assert.equal(context.eventsReport.runner.cleanupSettingsRestored, true);
    assert.equal(context.eventsReport.runner.cleanupAccessibilityRestored, true);
    assert.equal(context.eventsReport.runner.cleanupServiceRemovedFromDumpsys, true);
    assert.equal(context.eventsReport.runner.cleanupAppForceStopped, true);
    assert.match(context.eventsReport.reason, /proof Activity/);
    assert.equal(context.eventsGate?.status, 0, context.eventsGate?.stderr);
    assert.match(context.eventsGate.stdout, /honest SKIP/);
    assert.match(context.eventsGate.stdout, /stage=activity-launch/);
  } finally {
    removeFixture(context);
  }
});

test("absent delivered callbacks time out to an honest SKIP with null facts, never a pass", () => {
  const context = runScenario(
    "events-observation-timeout",
    providerPassFixtureOptions({
      eventsRaw1Line: "",
      eventsRaw2Line: "",
      eventsTimeout: 1,
    }),
  );
  try {
    assert.equal(context.result.status, 0, context.result.stderr);
    assert.equal(context.eventsReport?.status, "skipped");
    assert.equal(context.eventsReport.skippedStage, "observation-timeout");
    assert.equal(context.eventsReport.passes, 0);
    assert.equal(context.eventsReport.rawReportCount, 0);
    assert.equal(context.eventsReport.runtimeObserved, false);
    assert.equal(context.eventsReport.observation, null);
    assert.equal(context.eventsReport.observationChecksum, null);
    assert.equal(context.eventsReport.eventFacts, null);
    assert.equal(context.eventsReport.eventFactsChecksum, null);
    assert.equal(context.eventsReport.repeatIdentity, null);
    assert.equal(context.eventsReport.repeatDigest, null);
    assert.equal(context.eventsReport.rawNormalizedObservationChecksums, null);
    assert.equal(context.eventsReport.runner.launchAttempts, 1);
    assert.equal(context.eventsReport.runner.observationLaunches, null);
    assert.equal(context.eventsReport.runner.cleanupSettingsRestored, true);
    assert.equal(context.eventsReport.runner.cleanupAccessibilityRestored, true);
    assert.equal(context.eventsReport.runner.cleanupServiceRemovedFromDumpsys, true);
    assert.equal(context.eventsReport.runner.cleanupAppForceStopped, true);
    assert.match(context.eventsReport.reason, /no delivered-events raw report tag/);
    assert.equal(context.eventsGate?.status, 0, context.eventsGate?.stderr);
    assert.match(context.eventsGate.stdout, /honest SKIP/);
    assert.match(context.eventsGate.stdout, /stage=observation-timeout/);
  } finally {
    removeFixture(context);
  }
});

test("an emulator exit during delivered-events observation is an honest SKIP, not a failure or pass", () => {
  const context = runScenario(
    "events-emulator-exit",
    providerPassFixtureOptions(),
  );
  try {
    assert.equal(context.result.status, 0, context.result.stderr);
    assert.equal(context.eventsReport?.status, "skipped");
    assert.equal(context.eventsReport.skippedStage, "emulator-exit");
    assert.equal(context.eventsReport.passes, 0);
    assert.equal(context.eventsReport.observation, null);
    assert.equal(context.eventsReport.observationChecksum, null);
    assert.equal(context.eventsReport.eventFacts, null);
    assert.equal(context.eventsReport.eventFactsChecksum, null);
    assert.equal(context.eventsReport.runner.observationLaunches, null);
    assert.equal(context.eventsReport.runner.launchAttempts, 1);
    assert.match(context.eventsReport.reason, /managed emulator exited/);
    assert.equal(context.eventsGate?.status, 0, context.eventsGate?.stderr);
    assert.match(context.eventsGate.stdout, /honest SKIP/);
    assert.match(context.eventsGate.stdout, /stage=emulator-exit/);
    assert.equal(emulatorAlive(context.stateDir), false);
  } finally {
    removeFixture(context);
  }
});

test("a delivered-events raw failure report fails closed and does not become an honest SKIP", () => {
  const context = runScenario(
    "events-raw-failed",
    providerPassFixtureOptions({
      eventsRaw1Line: taggedEventsLine(1, eventsRawFailedReport()),
      eventsRaw2Line: taggedEventsLine(2, eventsRawPassedReport(2000, 2010)),
    }),
  );
  try {
    assert.equal(context.result.status, 1, context.result.stderr);
    assert.equal(context.eventsReport?.status, "failed");
    assert.equal(context.eventsReport.evidenceBoundary, ACCESSIBILITY_EVENTS_PASS_BOUNDARY);
    assert.equal(context.eventsReport.failureStage, "raw-observation");
    assert.equal(context.eventsReport.passes, 2);
    assert.equal(context.eventsReport.rawReportCount, 2);
    assert.equal(context.eventsReport.runtimeObserved, false);
    assert.equal(context.eventsReport.observation, null);
    assert.equal(context.eventsReport.observationChecksum, null);
    assert.equal(context.eventsReport.eventFacts, null);
    assert.equal(context.eventsReport.eventFactsChecksum, null);
    assert.equal(context.eventsReport.claims.boundedDeliveryClaim, null);
    assert.match(context.eventsReport.reason, /unexpected callback counts/);
    assert.equal(context.eventsGate?.status, 1);
    assert.match(context.eventsGate.stderr, /delivered-events observation FAILED/);
    assert.match(context.eventsGate.stderr, /stage=raw-observation/);
  } finally {
    removeFixture(context);
  }
});

test("a malformed passed raw payload is rejected fail-closed before any final pass", () => {
  const raw1 = eventsRawPassedReport(1000, 1010);
  raw1.observation = null;
  const context = runScenario(
    "events-raw-malformed",
    providerPassFixtureOptions({
      eventsRaw1Line: taggedEventsLine(1, raw1),
      eventsRaw2Line: taggedEventsLine(2, eventsRawPassedReport(2000, 2010)),
    }),
  );
  try {
    assert.equal(context.result.status, 1, context.result.stderr);
    assert.equal(context.eventsReport?.status, "failed");
    assert.equal(context.eventsReport.failureStage, "raw-validation");
    assert.equal(context.eventsReport.passes, 2);
    assert.equal(context.eventsReport.runtimeObserved, false);
    assert.equal(context.eventsReport.observation, null);
    assert.equal(context.eventsReport.observationChecksum, null);
    assert.equal(context.eventsReport.eventFacts, null);
    assert.match(context.eventsReport.reason, /raw delivered-events validation failed/);
    assert.match(context.eventsReport.reason, /observation is missing or null/);
    assert.equal(context.eventsGate?.status, 1);
    assert.match(context.eventsGate.stderr, /observation FAILED/);
    assert.match(context.eventsGate.stderr, /validation failed/);
  } finally {
    removeFixture(context);
  }
});

test("two passed delivered-events observations with different normalized runtime provenance fail repeat validation", () => {
  const raw2 = eventsRawPassedReport(2000, 2010);
  raw2.observation.runtime.androidRelease = "16";
  const context = runScenario(
    "events-repeat-mismatch",
    providerPassFixtureOptions({
      eventsRaw1Line: taggedEventsLine(1, eventsRawPassedReport(1000, 1010)),
      eventsRaw2Line: taggedEventsLine(2, raw2),
    }),
  );
  try {
    assert.equal(context.result.status, 1, context.result.stderr);
    assert.equal(context.eventsReport?.status, "failed");
    assert.equal(context.eventsReport.failureStage, "repeat-validation");
    assert.equal(context.eventsReport.passes, 2);
    assert.equal(context.eventsReport.rawReportsByteIdentical, false);
    assert.equal(context.eventsReport.repeatIdentity, null);
    assert.equal(context.eventsReport.repeatMode, null);
    assert.equal(context.eventsReport.runtimeObserved, false);
    assert.equal(context.eventsReport.observationChecksum, null);
    assert.match(context.eventsReport.reason, /not repeat-identical/);
    assert.equal(context.eventsGate?.status, 1);
    assert.match(context.eventsGate.stderr, /stage=repeat-validation/);
  } finally {
    removeFixture(context);
  }
});

test("raw delivered-events SKIP pair remains an honest SKIP with two hashed reports and null runtime facts", () => {
  const raw1 = eventsRawSkippedReport("announcement-callback-absent");
  const raw2 = eventsRawSkippedReport("announcement-callback-absent");
  const context = runScenario(
    "events-raw-skipped",
    providerPassFixtureOptions({
      eventsRaw1Line: taggedEventsLine(1, raw1),
      eventsRaw2Line: taggedEventsLine(2, raw2),
    }),
  );
  try {
    assert.equal(context.result.status, 0, context.result.stderr);
    assert.equal(context.eventsReport?.status, "skipped");
    assert.equal(context.eventsReport.skippedStage, raw1.skippedStage);
    assert.equal(context.eventsReport.passes, 2);
    assert.equal(context.eventsReport.rawReportCount, 2);
    assert.equal(context.eventsReport.rawReportsByteIdentical, true);
    assert.equal(context.eventsReport.rawReportSha256s.length, 2);
    assert.equal(context.eventsReport.observation, null);
    assert.equal(context.eventsReport.observationChecksum, null);
    assert.equal(context.eventsReport.eventFacts, null);
    assert.equal(context.eventsReport.eventFactsChecksum, null);
    assert.equal(context.eventsReport.runtimeObserved, false);
    assert.equal(context.eventsReport.runner.observationLaunches, 2);
    assert.equal(context.eventsReport.runner.cleanupSettingsRestored, true);
    assert.equal(context.eventsGate?.status, 0, context.eventsGate?.stderr);
    assert.match(context.eventsGate.stdout, /honest SKIP/);
    assert.match(context.eventsGate.stdout, /stage=announcement-callback-absent/);
  } finally {
    removeFixture(context);
  }
});

test("retained enabled accessibility settings fail bounded cleanup closed with exit 1", () => {
  const context = runScenario(
    "events-cleanup-fail",
    providerPassFixtureOptions(),
  );
  try {
    assert.equal(context.result.status, 1, context.result.stderr);
    assert.equal(context.eventsReport?.status, "failed");
    assert.equal(context.eventsReport.failureStage, "cleanup");
    assert.equal(context.eventsReport.runner.cleanupSettingsRestored, false);
    assert.equal(context.eventsReport.runner.cleanupServiceRemovedFromDumpsys, false);
    assert.equal(context.eventsReport.runner.cleanupAccessibilityRestored, true);
    assert.equal(context.eventsReport.runner.cleanupAppForceStopped, true);
    assert.equal(context.eventsReport.runtimeObserved, false);
    assert.equal(context.eventsReport.observation, null);
    assert.equal(context.eventsReport.observationChecksum, null);
    assert.equal(context.eventsReport.eventFacts, null);
    assert.equal(context.eventsReport.eventFactsChecksum, null);
    assert.match(context.eventsReport.reason, /bounded cleanup did not verify/);
    assert.equal(context.eventsGate?.status, 1);
    assert.match(context.eventsGate.stderr, /stage=cleanup/);
  } finally {
    removeFixture(context);
  }
});

test("unrestored accessibility_enabled fails bounded cleanup closed with exit 1", () => {
  const context = runScenario(
    "events-cleanup-accessibility-fail",
    providerPassFixtureOptions(),
  );
  try {
    assert.equal(context.result.status, 1, context.result.stderr);
    assert.equal(context.eventsReport?.status, "failed");
    assert.equal(context.eventsReport.failureStage, "cleanup");
    assert.equal(context.eventsReport.runner.cleanupSettingsRestored, true);
    assert.equal(context.eventsReport.runner.cleanupAccessibilityRestored, false);
    assert.equal(context.eventsReport.runner.cleanupServiceRemovedFromDumpsys, true);
    assert.equal(context.eventsReport.runner.cleanupAppForceStopped, true);
    assert.equal(context.eventsReport.runner.accessibilityEnabledAfterCleanup, "1");
    assert.equal(context.eventsGate?.status, 1);
  } finally {
    removeFixture(context);
  }
});

test("failed force-stop during cleanup fails closed with exit 1", () => {
  const context = runScenario(
    "events-cleanup-force-stop-fail",
    providerPassFixtureOptions(),
  );
  try {
    assert.equal(context.result.status, 1, context.result.stderr);
    assert.equal(context.eventsReport?.status, "failed");
    assert.equal(context.eventsReport.failureStage, "cleanup");
    assert.equal(context.eventsReport.runner.cleanupSettingsRestored, true);
    assert.equal(context.eventsReport.runner.cleanupAccessibilityRestored, true);
    assert.equal(context.eventsReport.runner.cleanupServiceRemovedFromDumpsys, true);
    assert.equal(context.eventsReport.runner.cleanupAppForceStopped, false);
    assert.equal(context.eventsGate?.status, 1);
  } finally {
    removeFixture(context);
  }
});

test("a stale dumpsys service entry fails cleanup closed even after settings restoration", () => {
  const context = runScenario(
    "events-cleanup-dumpsys-stale",
    providerPassFixtureOptions(),
  );
  try {
    assert.equal(context.result.status, 1, context.result.stderr);
    assert.equal(context.eventsReport?.status, "failed");
    assert.equal(context.eventsReport.failureStage, "cleanup");
    assert.equal(context.eventsReport.runner.cleanupSettingsRestored, true);
    assert.equal(context.eventsReport.runner.cleanupAccessibilityRestored, true);
    assert.equal(context.eventsReport.runner.cleanupServiceRemovedFromDumpsys, false);
    assert.equal(context.eventsReport.runner.cleanupAppForceStopped, true);
    assert.equal(context.eventsGate?.status, 1);
  } finally {
    removeFixture(context);
  }
});

test("cleanup settings reads that fail closed do not mark settings as restored", () => {
  const context = runScenario(
    "events-cleanup-read-fail",
    providerPassFixtureOptions(),
  );
  try {
    assert.equal(context.result.status, 1, context.result.stderr);
    assert.equal(context.eventsReport?.status, "failed");
    assert.equal(context.eventsReport.failureStage, "cleanup");
    assert.equal(context.eventsReport.runner.cleanupSettingsRestored, false);
    assert.equal(context.eventsReport.runner.cleanupAccessibilityRestored, false);
    assert.equal(context.eventsReport.runner.cleanupServiceRemovedFromDumpsys, true);
    assert.equal(context.eventsReport.runner.cleanupAppForceStopped, true);
    assert.match(context.eventsReport.reason, /bounded cleanup did not verify/);
    assert.equal(context.eventsGate?.status, 1);
  } finally {
    removeFixture(context);
  }
});

test("outer script deadline during delivered-events observation is an honest SKIP with null facts", () => {
  const context = runScenario(
    "events-observation-timeout",
    providerPassFixtureOptions({
      eventsRaw1Line: "",
      eventsRaw2Line: "",
      eventsTimeout: 20,
      scriptTimeout: 6,
    }),
  );
  try {
    assert.equal(context.result.status, 0, context.result.stderr);
    assert.equal(context.result.error, undefined);
    assert.ok(
      context.wallMs < 15000,
      `outer deadline events SKIP must stay bounded, took ${context.wallMs}ms`,
    );
    assert.equal(context.eventsReport?.status, "skipped");
    assert.equal(context.eventsReport.skippedStage, "script-deadline");
    assert.equal(context.eventsReport.evidenceBoundary, ACCESSIBILITY_EVENTS_SKIP_BOUNDARY);
    assert.equal(context.eventsReport.passes, 0);
    assert.equal(context.eventsReport.rawReportCount, 0);
    assert.equal(context.eventsReport.runtimeObserved, false);
    assert.equal(context.eventsReport.observation, null);
    assert.equal(context.eventsReport.observationChecksum, null);
    assert.equal(context.eventsReport.eventFacts, null);
    assert.equal(context.eventsReport.eventFactsChecksum, null);
    assert.equal(context.eventsReport.repeatIdentity, null);
    assert.equal(context.eventsReport.repeatDigest, null);
    assert.match(context.eventsReport.reason, /outer script deadline of 6s/);
    assert.equal(context.eventsGate?.status, 0, context.eventsGate?.stderr);
    assert.match(context.eventsGate.stdout, /honest SKIP/);
    assert.match(context.eventsGate.stdout, /stage=script-deadline/);
    assert.equal(context.report?.status, "passed");
  } finally {
    removeFixture(context);
  }
});

test("missing IME report from both runs fails closed while preserving device proof", () => {
  const context = runScenario("ime-report-missing", { proofTimeout: 1 });
  try {
    assert.equal(context.result.status, 1, context.result.stderr);
    assert.equal(context.report?.status, "passed");
    assert.equal(context.imeReport?.status, "failed");
    assert.equal(context.imeReport?.observation, null);
    assert.match(context.imeReport?.reason ?? "", /missing or empty/);
    assert.equal(context.imeValidator?.status, 1);
    assert.match(context.imeValidator?.stderr ?? "", /failed runs are rejected/);
    assert.match(context.adbInvocations, /ImeProofActivity --es runId ime-run-1/);
    assert.match(context.adbInvocations, /ImeProofActivity --es runId ime-run-2/);
  } finally {
    removeFixture(context);
  }
});

test("one failed independent IME run invalidates the aggregate", () => {
  const context = runScenario("ime-failed-run");
  try {
    assert.equal(context.result.status, 1, context.result.stderr);
    assert.equal(context.report?.status, "passed");
    assert.equal(context.imeReport?.status, "failed");
    assert.equal(context.imeReport?.runs[0]?.status, "passed");
    assert.equal(context.imeReport?.runs[1]?.status, "failed");
    assert.equal(context.imeValidator?.status, 1);
  } finally {
    removeFixture(context);
  }
});

test("cleanup errors in repeat-identical pass runs fail validation instead of passing", () => {
  const context = runScenario("ime-cleanup-error");
  try {
    assert.equal(context.result.status, 1, context.result.stderr);
    assert.equal(context.report?.status, "passed");
    assert.equal(context.imeReport?.status, "passed");
    assert.equal(context.imeReport?.cleanup?.cleanupErrors, 1);
    assert.equal(context.imeValidator?.status, 1);
    assert.match(context.imeValidator?.stderr ?? "", /cleanupErrors must be zero/);
  } finally {
    removeFixture(context);
  }
});

test("missing SDK tooling writes a validator-clean runner-level skipped IME artifact", () => {
  const context = runScenario("pass-through", { missingSdk: true });
  try {
    assert.equal(context.result.status, 0, context.result.stderr);
    assert.equal(context.report?.status, "skipped");
    assert.equal(context.imeReport?.status, "skipped");
    assert.equal(context.imeReport?.stage, "tooling");
    assert.equal(context.imeReport?.runCount, 0);
    assert.equal(context.imeReport?.observation, null);
    assert.equal(context.imeReport?.checksum, null);
    assert.equal(context.imeReport?.repeatIdentity, null);
    assert.equal(context.imeValidator?.status, 0, context.imeValidator?.stderr);
  } finally {
    removeFixture(context);
  }
});

test("missing APK records apk-build IME skip and never claims runtime evidence", () => {
  const context = runScenario("pass-through", { missingApk: true });
  try {
    assert.equal(context.result.status, 0, context.result.stderr);
    assert.equal(context.report?.status, "skipped");
    assert.equal(context.imeReport?.status, "skipped");
    assert.equal(context.imeReport?.stage, "apk-build");
    assert.equal(context.imeReport?.runCount, 0);
    assert.equal(context.imeReport?.observation, null);
    assert.equal(context.imeValidator?.status, 0, context.imeValidator?.stderr);
  } finally {
    removeFixture(context);
  }
});
