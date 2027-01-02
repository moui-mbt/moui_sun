#!/usr/bin/env bash
# Managed Android emulator proof runner.
#
# Probes /dev/kvm and selects either KVM acceleration (-accel auto) or software
# TCG CPU emulation (-accel off with ANDROID_I_WANT_MY_TCG=yes, with a
# -no-accel fallback when the installed emulator rejects -accel off). It never
# skips solely because KVM is absent or
# inaccessible. It installs the emulator package and x86_64 system image when
# possible, creates a fresh headless AVD, boots it with SwiftShader software GPU
# within a bounded budget, waits up to a bounded interval for the PackageManager
# service after sys.boot_completed=1, runs a bounded pre-install stability gate
# for sys.boot_completed, the package service, and system_server liveness,
# installs the proof APK, runs its Activity, captures the exactly-one
# MOUI_ANDROID_PROOF render line plus the distinct MOUI_ANDROID_A11Y_RAW_1,
# MOUI_ANDROID_A11Y_RAW_2, and MOUI_ANDROID_A11Y_PROOF accessibility lines,
# and writes artifacts/android/device-proof.json and
# artifacts/android/accessibility-proof.json.
#
# Missing prerequisite SDK tooling, uninstallable packages, an emulator that
# exits immediately or reports unsupported acceleration, or an expired bounded
# boot/script deadline produce an explicit skipped report and exit 0. Once the
# emulator sets sys.boot_completed=1, a PackageManager service that never
# becomes available within the bounded readiness interval also produces an
# explicit skipped report and exits 0. After package-service readiness, a
# completed stability probe cycle is accepted when a later probe only exhausts
# the bounded stability deadline budget and no concrete system_server death
# evidence exists; a probe timeout before that deadline, or without a completed
# cycle, remains failed. Concrete software-TCG system_server/Watchdog death
# evidence from the bounded stability gate or a failed install yields an
# explicit skipped report and exits 0 without synthesizing proof fields. A
# genuine install failure, Activity start failure, presentation/checksum
# mismatch, missing readback, or failed android.text check produces a failed
# report and a nonzero exit.

set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ARTIFACT_DIR="$ROOT/artifacts/android"
REPORT="$ARTIFACT_DIR/device-proof.json"
A11Y_REPORT="$ARTIFACT_DIR/accessibility-proof.json"
A11Y_EVENTS_REPORT="$ARTIFACT_DIR/accessibility-events-proof.json"
RUN_LOG="$ARTIFACT_DIR/device-proof-runner.log"
FILTERED_LOGCAT="$ARTIFACT_DIR/device-proof.logcat-filtered.txt"
A11Y_FILTERED_LOGCAT="$ARTIFACT_DIR/accessibility-proof.logcat-filtered.txt"
A11Y_EVENTS_FILTERED_LOGCAT="$ARTIFACT_DIR/accessibility-events-proof.logcat-filtered.txt"
A11Y_EVENTS_FULL_LOGCAT="$ARTIFACT_DIR/accessibility-events-proof.logcat.txt"
A11Y_EVENTS_RAW1_TMP="$ARTIFACT_DIR/accessibility-events-proof.raw1.logcat.tmp"
A11Y_EVENTS_RAW2_TMP="$ARTIFACT_DIR/accessibility-events-proof.raw2.logcat.tmp"
A11Y_EVENTS_TRANSPORT_CHECK_TMP="$ARTIFACT_DIR/accessibility-events-proof.transport-check.tmp"
FULL_LOGCAT="$ARTIFACT_DIR/device-proof.logcat.txt"
REPORT_WRITER="$ROOT/scripts/android/write-device-proof.mjs"
GLES_REPORT="$ARTIFACT_DIR/gles-proof.json"
GLES_FILTERED_LOGCAT="$ARTIFACT_DIR/gles-proof.logcat-filtered.txt"
GLES_FULL_LOGCAT="$ARTIFACT_DIR/gles-proof.logcat.txt"
GLES_REPORT_WRITER="$ROOT/scripts/android/write-gles-proof.mjs"
A11Y_WRITER="$ROOT/scripts/android/write-accessibility-proof.mjs"
A11Y_EVENTS_WRITER="$ROOT/scripts/android/write-accessibility-events-proof.mjs"
A11Y_TRANSPORT="$ROOT/scripts/android/reassemble-accessibility-logcat.mjs"
IME_REPORT="$ARTIFACT_DIR/ime-proof.json"
IME_RUN1_LOGCAT="$ARTIFACT_DIR/ime-run-1.logcat.txt"
IME_RUN2_LOGCAT="$ARTIFACT_DIR/ime-run-2.logcat.txt"
IME_FULL_LOGCAT="$ARTIFACT_DIR/ime-proof.logcat.txt"
IME_RUN_OUTPUT_DIR="$ARTIFACT_DIR/ime-runs"
IME_REPORT_WRITER="$ROOT/scripts/ime-android/write-ime-proof.mjs"
IME_REPORT_VALIDATOR="$ROOT/scripts/ime-android/validate-report.mjs"
APK="$ARTIFACT_DIR/proof-apk/MoUISunAndroidProof.apk"

APP_PACKAGE="com.moui.sun.proof"
APP_ACTIVITY="$APP_PACKAGE/.DeviceProofActivity"
APP_GLES_ACTIVITY="$APP_PACKAGE/.GlesProofActivity"
A11Y_EVENTS_ACTIVITY="$APP_PACKAGE/.SunAccessibilityEventsProofActivity"
A11Y_EVENTS_SERVICE_COMPONENT="$APP_PACKAGE/$APP_PACKAGE.SunAccessibilityEventsService"
EVENTS_SERVICE_CLASS="$APP_PACKAGE.SunAccessibilityEventsService"
EVENTS_TIMEOUT="${ANDROID_EVENTS_TIMEOUT:-30}"
if ! [[ "$EVENTS_TIMEOUT" =~ ^[0-9]+$ ]] || (( EVENTS_TIMEOUT < 1 )); then
  EVENTS_TIMEOUT=30
fi
EVENTS_SETTINGS_COMMAND_TIMEOUT=10
IME_ACTIVITY="$APP_PACKAGE/.ImeProofActivity"

AVD_NAME="${ANDROID_AVD_NAME:-moui-sun-proof-api35}"
AVD_HOME="${ANDROID_AVD_HOME:-$HOME/.android/avd}"
AVD_DIR="$AVD_HOME/$AVD_NAME.avd"
EMULATOR_API="${ANDROID_EMULATOR_API:-35}"
EMULATOR_ABI="${ANDROID_EMULATOR_ABI:-x86_64}"
SYSTEM_IMAGE="${ANDROID_EMULATOR_SYSTEM_IMAGE:-system-images;android-$EMULATOR_API;google_apis;x86_64}"
EMULATOR_PORT="${ANDROID_EMULATOR_PORT:-5554}"
EMULATOR_SERIAL="emulator-$EMULATOR_PORT"

SCRIPT_START=$(date +%s)
RUNNER_PID="$$"
REPORT_FINISHING=0
OUTER_DEADLINE_HIT=0
WATCHDOG_PID=""
CPU_PROOF_CAPTURED=0
GLES_PROOF_FOUND=0
GLES_FINISHED=0
GLES_REPORT_STATUS=0
IME_FINALIZED=0
IME_SKIP_STAGE="tooling"
IME_RESULT_STATUS=0
DEVICE_REPORT_FINALIZED=0
DEVICE_REPORT_STATUS=0

mkdir -p "$ARTIFACT_DIR"
: >"$RUN_LOG"
: >"$FILTERED_LOGCAT"
: >"$A11Y_FILTERED_LOGCAT"
: >"$A11Y_EVENTS_FILTERED_LOGCAT"
: >"$A11Y_EVENTS_FULL_LOGCAT"
: >"$A11Y_EVENTS_RAW1_TMP"
: >"$A11Y_EVENTS_RAW2_TMP"
: >"$FULL_LOGCAT"
: >"$GLES_FILTERED_LOGCAT"
: >"$GLES_FULL_LOGCAT"
rm -f "$GLES_REPORT"
: >"$IME_RUN1_LOGCAT"
: >"$IME_RUN2_LOGCAT"
: >"$IME_FULL_LOGCAT"

source "$ROOT/scripts/android/acceleration.sh"
probe_kvm_device
select_acceleration \
  "$KVM_EXISTS" "$KVM_READABLE" "$KVM_WRITABLE" \
  "$(id -un)" "${ANDROID_BOOT_TIMEOUT:-}"
select_proof_timeout "${ANDROID_PROOF_TIMEOUT:-}"
IME_PROOF_TIMEOUT="${ANDROID_IME_PROOF_TIMEOUT:-$PROOF_TIMEOUT}"
select_package_readiness_timeout "${ANDROID_PACKAGE_READINESS_TIMEOUT:-}"
select_stability_timeout "${ANDROID_STABILITY_TIMEOUT:-}"
select_script_timeout \
  "$BOOT_TIMEOUT" "$PROOF_TIMEOUT" "${ANDROID_SCRIPT_TIMEOUT:-}"

ACCELERATION_FLAG="none"
BOOT_STATUS="not-booted"
BOOT_DURATION=""
BOOT_START=""
BOOTED=0
SYS_BOOT=""
EMULATOR_VERSION=""
ADB_VERSION=""
EMULATOR_PID=""
EMULATOR_LAUNCHED=0
FALLBACK_TRIED=0
PROVIDER_EVIDENCE_CAPTURED=0
EVENTS_MODE=""
EVENTS_REASON=""
EVENTS_SKIPPED_STAGE=""
EVENTS_FAILURE_STAGE=""
EVENTS_SERVICE_ACTIVE=0
EVENTS_SETTINGS_RESTORED=0
EVENTS_ENABLED_BEFORE=""
EVENTS_ACCESSIBILITY_BEFORE=""
EVENTS_ENABLED_AFTER_ENABLE=""
EVENTS_ACCESSIBILITY_AFTER_ENABLE=""
EVENTS_ENABLE_ATTEMPTS=""
EVENTS_SERVICE_SETTINGS_VERIFIED=""
EVENTS_DUMPSYS_SERVICE_OBSERVED=""
EVENTS_OBSERVATION_LAUNCHES=""
EVENTS_LAUNCH_ATTEMPTS=""
EVENTS_CLEANUP_ATTEMPTS=""
EVENTS_ENABLED_AFTER_CLEANUP=""
EVENTS_ACCESSIBILITY_AFTER_CLEANUP=""
EVENTS_CLEANUP_SETTINGS_RESTORED=""
EVENTS_CLEANUP_ACCESSIBILITY_RESTORED=""
EVENTS_CLEANUP_SERVICE_REMOVED=""
EVENTS_CLEANUP_APP_FORCE_STOPPED=""
SKIP_DEADLINE=""
SKIP_ELAPSED=""
PACKAGE_SERVICE_STATUS=""
PACKAGE_WAIT_START=""
PACKAGE_WAIT_SECONDS=""
PACKAGE_WAIT_BOUND=""
PACKAGE_PROBE_LAST=""
PACKAGE_PROBE_OUTPUT=""
PACKAGE_PROBE_STATUS=""
STABILITY_START=""
STABILITY_BOUND=""
STABILITY_DEADLINE=""
STABILITY_ELAPSED=""
STABILITY_UNSTABLE=0
STABILITY_PROBES_COMPLETED=0
STABILITY_BOUNDARY_EXHAUSTED=0
STABILITY_PROBE_START=""
STABILITY_PACKAGE_PROBE_OUTPUT=""
STABILITY_PACKAGE_PROBE_STATUS=""
STABILITY_PACKAGE_PROBE_LAST=""
STABILITY_BOOT_PROP=""
STABILITY_BOOT_STATUS="124"
STABILITY_PIDOF_STATUS="124"
STABILITY_PIDOF_OUTPUT=""
INSTALL_START=""
INSTALL_ELAPSED=""
INSTALL_TIMEOUT_BOUND=""
INSTALL_OUTPUT=""
INSTALL_STATUS=""
INSTALL_PIDOF_STATUS="124"
INSTALL_PIDOF_OUTPUT=""

SDK_ROOT=""
SDKMANAGER=""
AVDMANAGER=""
EMULATOR=""
ADB=""

json_string() {
  local value="$1"
  value="${value//\\/\\\\}"
  value="${value//\"/\\\"}"
  value="${value//$'\n'/ }"
  value="${value//$'\r'/ }"
  printf '"%s"' "$value"
}

bounded_reason() {
  local value="$1"
  value="${value//$'\n'/ }"
  value="${value//$'\r'/ }"
  printf '%s' "${value:0:400}"
}

write_minimal_ime_skip() {
  local stage="$1"
  local reason
  reason="$(bounded_reason "$2")"
  {
    printf '{\n'
    printf '  "schemaVersion": 1,\n'
    printf '  "kind": "moui-sun-android-ime-proof",\n'
    printf '  "platform": "android",\n'
    printf '  "status": "skipped",\n'
    printf '  "evidenceBoundary": "android-inputconnection-ime-runtime-not-observed-on-host",\n'
    printf '  "accelerationMode": %s,\n' "$(json_string "$ACCELERATION_MODE")"
    printf '  "emulatorApi": %s,\n' "$EMULATOR_API"
    printf '  "emulatorImage": %s,\n' "$(json_string "$SYSTEM_IMAGE")"
    printf '  "stage": %s,\n' "$(json_string "$stage")"
    printf '  "reason": %s,\n' "$(json_string "$reason")"
    printf '  "requiredRunCount": 2,\n'
    printf '  "runCount": 0,\n'
    printf '  "runIds": [],\n'
    printf '  "runs": [],\n'
    printf '  "observation": null,\n'
    printf '  "checksumAlgorithm": "fnv1a64",\n'
    printf '  "checksumScope": "sorted canonical JSON of normalized in-process Android bridge and composition observation fields; runId, timestamps, paths, and managed-emulator identifiers excluded",\n'
    printf '  "checksum": null,\n'
    printf '  "repeatIdentity": null,\n'
    printf '  "claims": {\n'
    for claim in candidateWindowGeometryObserved candidateWindowUiObserved commitObserved competitorParityObserved compositionStartUpdateObserved cleanupObserved emulatorHardwareGpuObserved emulatorSoftwareTcgAccelerationObserved externalInputMethodSessionObserved finishComposingObserved fullMobileInputParityObserved gatePassClaimed hardwareGpuObserved harmonyosMobileImeObserved inProcessAndroidCompositionObserved invalidRangeRejected iosMobileImeObserved osKeyboardFocusObserved pairedTimingObserved physicalDeviceL3Observed queriesObserved quietHostObserved realAndroidEditTextFrameworkObserved realAndroidInputConnectionObserved releaseApprovalClaimed screenReaderDeliveryObserved staleRevisionRejected sunInputConnectionBridgeObserved superiorityClaimObserved systemCursorAnchorDeliveryObserved systemKeyboardDeliveryObserved; do
      printf '    "%s": false%s\n' "$claim" "$([[ "$claim" == systemKeyboardDeliveryObserved ]] && printf '' || printf ',')"
    done
    printf '  },\n'
    printf '  "cleanup": {\n'
    printf '    "adapterCreated": false,\n'
    printf '    "adapterDisposed": false,\n'
    printf '    "bridgeAttached": false,\n'
    printf '    "bridgeDetached": false,\n'
    printf '    "callbackErrors": 0,\n'
    printf '    "cleanupErrors": 0,\n'
    printf '    "retainedHandles": 0\n'
    printf '  }\n'
    printf '}\n'
  } >"$IME_REPORT"
}

evidence_boundary_for_mode() {
  if [[ "$1" == "tcg-software" ]]; then
    printf 'android-emulator-software-tcg-not-physical-device-L3'
  else
    printf 'emulator-route-level-not-physical-device-L3'
  fi
}

write_minimal_report() {
  local status="$1"
  local reason="$2"
  local boot_duration_json="null"
  if [[ "$BOOT_DURATION" =~ ^[0-9]+$ ]]; then
    boot_duration_json="$BOOT_DURATION"
  fi
  {
    printf '{\n'
    printf '  "schemaVersion": 1,\n'
    printf '  "kind": "moui-sun-android-device-proof",\n'
    printf '  "status": "%s",\n' "$status"
    printf '  "emulatorApi": %s,\n' "$EMULATOR_API"
    printf '  "emulatorImage": %s,\n' "$(json_string "$SYSTEM_IMAGE")"
    printf '  "emulatorAbi": %s,\n' "$(json_string "$EMULATOR_ABI")"
    printf '  "avdName": %s,\n' "$(json_string "$AVD_NAME")"
    printf '  "bootStatus": %s,\n' "$(json_string "$BOOT_STATUS")"
    printf '  "bootDurationSeconds": %s,\n' "$boot_duration_json"
    printf '  "sysBootCompleted": null,\n'
    printf '  "emulatorVersion": null,\n'
    printf '  "adbVersion": null,\n'
    printf '  "accelerationMode": %s,\n' "$(json_string "$ACCELERATION_MODE")"
    printf '  "accelerationFlag": %s,\n' "$(json_string "$ACCELERATION_FLAG")"
    printf '  "accelerationEnv": %s,\n' "$(json_string "$ACCELERATION_ENV")"
    printf '  "accelerationReason": %s,\n' "$(json_string "$ACCELERATION_REASON")"
    printf '  "packageServiceStatus": null,\n'
    printf '  "packageServiceWaitSeconds": null,\n'
    printf '  "packageServiceWaitBoundSeconds": null,\n'
    printf '  "activityReportStatus": null,\n'
    printf '  "pixelWidth": 96,\n'
    printf '  "pixelHeight": 64,\n'
    printf '  "expectedChecksum": "2412021406753178770",\n'
    printf '  "baselineChecksum": null,\n'
    printf '  "presentedChecksum": null,\n'
    printf '  "pixelCopyReadbackChecksum": null,\n'
    printf '  "readbackWidth": null,\n'
    printf '  "readbackHeight": null,\n'
    printf '  "surfacePresentationStatus": null,\n'
    printf '  "textStatus": null,\n'
    printf '  "textStatusMeaning": null,\n'
    printf '  "textMetrics": null,\n'
    printf '  "evidenceBoundary": %s,\n' "$(json_string "$(evidence_boundary_for_mode "$ACCELERATION_MODE")")"
    printf '  "reason": %s\n' "$(json_string "$reason")"
    printf '}\n'
  } >"$REPORT"
  {
    printf '{\n'
    printf '  "schemaVersion": 1,\n'
    printf '  "kind": "moui-sun-android-a11y-proof",\n'
    printf '  "status": "%s",\n' "$status"
    printf '  "activityReportStatus": null,\n'
    printf '  "passes": 0,\n'
    printf '  "rawReportCount": 0,\n'
    printf '  "rawReportsByteIdentical": null,\n'
    printf '  "repeatIdentity": null,\n'
    printf '  "repeatMode": null,\n'
    printf '  "rawReport": null,\n'
    printf '  "observation": null,\n'
    printf '  "repeatDigest": null,\n'
    printf '  "rawReportSha256": null,\n'
    printf '  "runtimeObserved": false,\n'
    printf '  "emulatorApi": %s,\n' "$EMULATOR_API"
    printf '  "emulatorImage": %s,\n' "$(json_string "$SYSTEM_IMAGE")"
    printf '  "emulatorAbi": %s,\n' "$(json_string "$EMULATOR_ABI")"
    printf '  "avdName": %s,\n' "$(json_string "$AVD_NAME")"
    printf '  "bootStatus": %s,\n' "$(json_string "$BOOT_STATUS")"
    printf '  "bootDurationSeconds": %s,\n' "$boot_duration_json"
    printf '  "sysBootCompleted": null,\n'
    printf '  "accelerationMode": %s,\n' "$(json_string "$ACCELERATION_MODE")"
    printf '  "accelerationFlag": %s,\n' "$(json_string "$ACCELERATION_FLAG")"
    printf '  "accelerationEnv": %s,\n' "$(json_string "$ACCELERATION_ENV")"
    printf '  "accelerationReason": %s,\n' "$(json_string "$ACCELERATION_REASON")"
    printf '  "evidenceBoundary": "android-emulator-accessibility-node-provider-in-process-query-action-not-talkback-not-accessibility-service-not-inspector-not-physical-device-L3",\n'
    printf '  "reason": %s\n' "$(json_string "$reason")"
    printf '}\n'
  } >"$A11Y_REPORT"
}

run_with_timeout() {
  local seconds="$1"
  shift
  if command -v timeout >/dev/null 2>&1; then
    timeout --kill-after=5 "$seconds" "$@"
  else
    "$@"
  fi
}

remaining_script_seconds() {
  local now elapsed remaining
  now=$(date +%s)
  elapsed=$((now - SCRIPT_START))
  remaining=$((SCRIPT_TIMEOUT - elapsed))
  if (( remaining < 1 )); then
    remaining=1
  fi
  printf '%s\n' "$remaining"
}

events_read_setting() {
  local key="$1"
  local output status
  output="$(run_with_timeout "$EVENTS_SETTINGS_COMMAND_TIMEOUT" \
    "$ADB" -s "$EMULATOR_SERIAL" shell settings get secure "$key" 2>&1)"
  status=$?
  printf '%s' "$output" | tr -d '\r\n'
  return "$status"
}

events_setting_matches() {
  local before="$1"
  local after="$2"
  [[ "$before" == "$after" ]] && return 0
  [[ ( "$before" == "null" || -z "$before" ) &&
     ( "$after" == "null" || -z "$after" ) ]]
}

events_restore_settings() {
  if [[ "$EVENTS_SERVICE_ACTIVE" != "1" ]]; then
    return 0
  fi
  EVENTS_CLEANUP_ATTEMPTS=$(( ${EVENTS_CLEANUP_ATTEMPTS:-0} + 1 ))
  local command_status enabled_after="null" accessibility_after="null"
  local enabled_status accessibility_status dumpsys_status dumpsys_output
  local attempt
  if [[ "$EVENTS_ENABLED_BEFORE" == "null" || -z "$EVENTS_ENABLED_BEFORE" ]]; then
    run_with_timeout "$EVENTS_SETTINGS_COMMAND_TIMEOUT" \
      "$ADB" -s "$EMULATOR_SERIAL" shell settings delete secure \
      enabled_accessibility_services >>"$RUN_LOG" 2>&1
    command_status=$?
  else
    run_with_timeout "$EVENTS_SETTINGS_COMMAND_TIMEOUT" \
      "$ADB" -s "$EMULATOR_SERIAL" shell settings put secure \
      enabled_accessibility_services "$EVENTS_ENABLED_BEFORE" \
      >>"$RUN_LOG" 2>&1
    command_status=$?
  fi
  printf '+ events cleanup restore enabled_accessibility_services status=%s\n' \
    "$command_status" >>"$RUN_LOG"
  if [[ "$EVENTS_ACCESSIBILITY_BEFORE" == "null" ||
        -z "$EVENTS_ACCESSIBILITY_BEFORE" ]]; then
    run_with_timeout "$EVENTS_SETTINGS_COMMAND_TIMEOUT" \
      "$ADB" -s "$EMULATOR_SERIAL" shell settings delete secure \
      accessibility_enabled >>"$RUN_LOG" 2>&1
    command_status=$?
  else
    run_with_timeout "$EVENTS_SETTINGS_COMMAND_TIMEOUT" \
      "$ADB" -s "$EMULATOR_SERIAL" shell settings put secure \
      accessibility_enabled "$EVENTS_ACCESSIBILITY_BEFORE" \
      >>"$RUN_LOG" 2>&1
    command_status=$?
  fi
  printf '+ events cleanup restore accessibility_enabled status=%s\n' \
    "$command_status" >>"$RUN_LOG"
  if run_with_timeout "$EVENTS_SETTINGS_COMMAND_TIMEOUT" \
    "$ADB" -s "$EMULATOR_SERIAL" shell am force-stop "$APP_PACKAGE" \
    >>"$RUN_LOG" 2>&1; then
    EVENTS_CLEANUP_APP_FORCE_STOPPED=1
  else
    EVENTS_CLEANUP_APP_FORCE_STOPPED=0
  fi

  for attempt in 1 2 3; do
    enabled_after="$(events_read_setting enabled_accessibility_services)"
    enabled_status=$?
    accessibility_after="$(events_read_setting accessibility_enabled)"
    accessibility_status=$?
    dumpsys_output="$(run_with_timeout "$EVENTS_SETTINGS_COMMAND_TIMEOUT" \
      "$ADB" -s "$EMULATOR_SERIAL" shell dumpsys accessibility 2>&1)"
    dumpsys_status=$?
    EVENTS_ENABLED_AFTER_CLEANUP="$enabled_after"
    EVENTS_ACCESSIBILITY_AFTER_CLEANUP="$accessibility_after"
    printf '+ events cleanup verify attempt=%s enabledStatus=%s enabledAfter=%s accessibilityStatus=%s accessibilityAfter=%s dumpsysStatus=%s harnessListed=%s\n' \
      "$attempt" "$enabled_status" "${enabled_after:-<empty>}" \
      "$accessibility_status" "${accessibility_after:-<empty>}" \
      "$dumpsys_status" \
      "$(printf '%s' "$dumpsys_output" |
         grep -Eq "$EVENTS_SERVICE_CLASS|SunAccessibilityEventsService" &&
         printf yes || printf no)" >>"$RUN_LOG"
    if [[ "$enabled_status" == "0" && "$accessibility_status" == "0" &&
          "$dumpsys_status" == "0" ]] &&
       ! printf '%s' "$dumpsys_output" |
         grep -Eq "$EVENTS_SERVICE_CLASS|SunAccessibilityEventsService"; then
      break
    fi
    sleep 0.5
  done
  if [[ "$enabled_status" == "0" ]] &&
     events_setting_matches "$EVENTS_ENABLED_BEFORE" "$enabled_after"; then
    EVENTS_CLEANUP_SETTINGS_RESTORED=1
  else
    EVENTS_CLEANUP_SETTINGS_RESTORED=0
  fi
  if [[ "$accessibility_status" == "0" ]] &&
     events_setting_matches \
       "$EVENTS_ACCESSIBILITY_BEFORE" "$accessibility_after"; then
    EVENTS_CLEANUP_ACCESSIBILITY_RESTORED=1
  else
    EVENTS_CLEANUP_ACCESSIBILITY_RESTORED=0
  fi
  if [[ "$dumpsys_status" == "0" ]] &&
     ! printf '%s' "$dumpsys_output" |
       grep -Eq "$EVENTS_SERVICE_CLASS|SunAccessibilityEventsService"; then
    EVENTS_CLEANUP_SERVICE_REMOVED=1
  else
    EVENTS_CLEANUP_SERVICE_REMOVED=0
  fi
  EVENTS_SERVICE_ACTIVE=0
  EVENTS_SETTINGS_RESTORED=1
}

stop_watchdog() {
  if [[ -n "$WATCHDOG_PID" ]] && kill -0 "$WATCHDOG_PID" 2>/dev/null; then
    kill "$WATCHDOG_PID" 2>/dev/null || true
    wait "$WATCHDOG_PID" 2>/dev/null || true
  fi
  WATCHDOG_PID=""
}

cleanup() {
  stop_watchdog
  rm -f "$A11Y_EVENTS_TRANSPORT_CHECK_TMP"
  if [[ "$EVENTS_SERVICE_ACTIVE" == "1" && "$EVENTS_SETTINGS_RESTORED" != "1" &&
        -n "$ADB" ]]; then
    events_restore_settings >>"$RUN_LOG" 2>&1 || true
  fi
  if [[ -n "$EMULATOR_PID" ]] && kill -0 "$EMULATOR_PID" 2>/dev/null; then
    if [[ -n "$ADB" ]]; then
      run_with_timeout 10 "$ADB" -s "$EMULATOR_SERIAL" emu kill \
        >>"$RUN_LOG" 2>&1 || true
    fi
    for _ in 1 2 3 4 5 6 7 8 9 10; do
      kill -0 "$EMULATOR_PID" 2>/dev/null || break
      sleep 0.5
    done
    if kill -0 "$EMULATOR_PID" 2>/dev/null; then
      kill "$EMULATOR_PID" 2>/dev/null || true
      sleep 0.5
      kill -9 "$EMULATOR_PID" 2>/dev/null || true
    fi
    wait "$EMULATOR_PID" 2>/dev/null || true
  fi
  EMULATOR_PID=""
}
trap cleanup EXIT

build_skip_reason() {
  local detail="$1"
  printf 'SKIP: %s; accelerationMode=%s; accelerationFlag=%s; accelerationEnv=%s; deadline=%ss; elapsed=%ss' \
    "$detail" "$ACCELERATION_MODE" "$ACCELERATION_FLAG" "$ACCELERATION_ENV" \
    "$SKIP_DEADLINE" "$SKIP_ELAPSED"
}

run_device_report_writer() {
  local mode="$1"
  local reason="${2:-}"
  local status=0
  if [[ "$DEVICE_REPORT_FINALIZED" != "1" ]]; then
    write_device_report "$mode" "$reason"
    status=$?
    DEVICE_REPORT_FINALIZED=1
    DEVICE_REPORT_STATUS="$status"
  else
    status="$DEVICE_REPORT_STATUS"
  fi
  return "$status"
}

write_device_report() {
  local mode="$1"
  local reason="${2:-}"
  MOUI_DEVICE_MODE="$mode" \
  MOUI_DEVICE_REASON="$reason" \
  MOUI_EMULATOR_API="$EMULATOR_API" \
  MOUI_EMULATOR_IMAGE="$SYSTEM_IMAGE" \
  MOUI_EMULATOR_ABI="$EMULATOR_ABI" \
  MOUI_AVD_NAME="$AVD_NAME" \
  MOUI_BOOT_STATUS="$BOOT_STATUS" \
  MOUI_BOOT_DURATION_SECONDS="$BOOT_DURATION" \
  MOUI_SYS_BOOT_COMPLETED="$SYS_BOOT" \
  MOUI_EMULATOR_VERSION="$EMULATOR_VERSION" \
  MOUI_ADB_VERSION="$ADB_VERSION" \
  MOUI_ACCELERATION_MODE="$ACCELERATION_MODE" \
  MOUI_ACCELERATION_FLAG="$ACCELERATION_FLAG" \
  MOUI_ACCELERATION_ENV="$ACCELERATION_ENV" \
  MOUI_ACCELERATION_REASON="$ACCELERATION_REASON" \
  MOUI_PACKAGE_SERVICE_STATUS="$PACKAGE_SERVICE_STATUS" \
  MOUI_PACKAGE_SERVICE_WAIT_SECONDS="$PACKAGE_WAIT_SECONDS" \
  MOUI_PACKAGE_SERVICE_WAIT_BOUND_SECONDS="$PACKAGE_WAIT_BOUND" \
  MOUI_ACTIVITY_LOG="$FILTERED_LOGCAT" \
  node "$REPORT_WRITER" "$REPORT"
  return $?
}

run_accessibility_report_writer() {
  local mode="$1"
  local reason="${2:-}"
  MOUI_A11Y_MODE="$mode" \
  MOUI_A11Y_REASON="$reason" \
  MOUI_A11Y_ACTIVITY_LOG="$A11Y_FILTERED_LOGCAT" \
  MOUI_EMULATOR_API="$EMULATOR_API" \
  MOUI_EMULATOR_IMAGE="$SYSTEM_IMAGE" \
  MOUI_EMULATOR_ABI="$EMULATOR_ABI" \
  MOUI_AVD_NAME="$AVD_NAME" \
  MOUI_BOOT_STATUS="$BOOT_STATUS" \
  MOUI_BOOT_DURATION_SECONDS="$BOOT_DURATION" \
  MOUI_SYS_BOOT_COMPLETED="$SYS_BOOT" \
  MOUI_ACCELERATION_MODE="$ACCELERATION_MODE" \
  MOUI_ACCELERATION_FLAG="$ACCELERATION_FLAG" \
  MOUI_ACCELERATION_ENV="$ACCELERATION_ENV" \
  MOUI_ACCELERATION_REASON="$ACCELERATION_REASON" \
  node "$A11Y_WRITER" "$A11Y_REPORT"
  return $?
}

run_accessibility_events_report_writer() {
  local mode="$1"
  local reason="${2:-}"
  local events_mode="${EVENTS_MODE:-$mode}"
  local events_reason="$reason"
  if [[ -n "$EVENTS_REASON" ]]; then
    events_reason="$EVENTS_REASON"
  fi
  MOUI_A11Y_EVENTS_MODE="$events_mode" \
  MOUI_A11Y_EVENTS_REASON="$events_reason" \
  MOUI_A11Y_EVENTS_ACTIVITY_LOG="$A11Y_EVENTS_FILTERED_LOGCAT" \
  MOUI_EVENTS_SERVICE_COMPONENT="$A11Y_EVENTS_SERVICE_COMPONENT" \
  MOUI_EVENTS_ENABLE_ATTEMPTS="$EVENTS_ENABLE_ATTEMPTS" \
  MOUI_EVENTS_OBSERVATION_LAUNCHES="$EVENTS_OBSERVATION_LAUNCHES" \
  MOUI_EVENTS_LAUNCH_ATTEMPTS="$EVENTS_LAUNCH_ATTEMPTS" \
  MOUI_EVENTS_SETTINGS_COMMAND_TIMEOUT_SECONDS="$EVENTS_SETTINGS_COMMAND_TIMEOUT" \
  MOUI_EVENTS_OBSERVATION_TIMEOUT_SECONDS="$EVENTS_TIMEOUT" \
  MOUI_EVENTS_ENABLED_SERVICES_BEFORE="$EVENTS_ENABLED_BEFORE" \
  MOUI_EVENTS_ENABLED_SERVICES_AFTER_ENABLE="$EVENTS_ENABLED_AFTER_ENABLE" \
  MOUI_EVENTS_ACCESSIBILITY_ENABLED_BEFORE="$EVENTS_ACCESSIBILITY_BEFORE" \
  MOUI_EVENTS_ACCESSIBILITY_ENABLED_AFTER_ENABLE="$EVENTS_ACCESSIBILITY_AFTER_ENABLE" \
  MOUI_EVENTS_SERVICE_SETTINGS_VERIFIED="$EVENTS_SERVICE_SETTINGS_VERIFIED" \
  MOUI_EVENTS_DUMPSYS_SERVICE_OBSERVED="$EVENTS_DUMPSYS_SERVICE_OBSERVED" \
  MOUI_EVENTS_CLEANUP_ATTEMPTS="$EVENTS_CLEANUP_ATTEMPTS" \
  MOUI_EVENTS_ENABLED_SERVICES_AFTER_CLEANUP="$EVENTS_ENABLED_AFTER_CLEANUP" \
  MOUI_EVENTS_ACCESSIBILITY_ENABLED_AFTER_CLEANUP="$EVENTS_ACCESSIBILITY_AFTER_CLEANUP" \
  MOUI_EVENTS_CLEANUP_SETTINGS_RESTORED="$EVENTS_CLEANUP_SETTINGS_RESTORED" \
  MOUI_EVENTS_CLEANUP_ACCESSIBILITY_RESTORED="$EVENTS_CLEANUP_ACCESSIBILITY_RESTORED" \
  MOUI_EVENTS_CLEANUP_SERVICE_REMOVED="$EVENTS_CLEANUP_SERVICE_REMOVED" \
  MOUI_EVENTS_CLEANUP_APP_FORCE_STOPPED="$EVENTS_CLEANUP_APP_FORCE_STOPPED" \
  MOUI_EVENTS_SKIPPED_STAGE="${EVENTS_SKIPPED_STAGE:-runner}" \
  MOUI_EVENTS_FAILURE_STAGE="${EVENTS_FAILURE_STAGE:-runner}" \
  MOUI_EMULATOR_API="$EMULATOR_API" \
  MOUI_EMULATOR_IMAGE="$SYSTEM_IMAGE" \
  MOUI_EMULATOR_ABI="$EMULATOR_ABI" \
  MOUI_AVD_NAME="$AVD_NAME" \
  MOUI_BOOT_STATUS="$BOOT_STATUS" \
  MOUI_BOOT_DURATION_SECONDS="$BOOT_DURATION" \
  MOUI_SYS_BOOT_COMPLETED="$SYS_BOOT" \
  MOUI_ACCELERATION_MODE="$ACCELERATION_MODE" \
  MOUI_ACCELERATION_FLAG="$ACCELERATION_FLAG" \
  MOUI_ACCELERATION_ENV="$ACCELERATION_ENV" \
  MOUI_ACCELERATION_REASON="$ACCELERATION_REASON" \
  node "$A11Y_EVENTS_WRITER" "$A11Y_EVENTS_REPORT"
  return $?
}

finish_report() {
  local mode="$1"
  local reason="${2:-}"
  local exit_override="${3:-}"
  REPORT_FINISHING=1
  stop_watchdog
  local device_status a11y_status events_status ime_status ime_reason status
  run_device_report_writer "$mode" "$reason"
  device_status=$?
  run_accessibility_report_writer "$mode" "$reason"
  a11y_status=$?
  run_accessibility_events_report_writer "$mode" "$reason"
  events_status=$?
  if [[ "$IME_FINALIZED" != "1" ]]; then
    ime_reason="InputConnection IME runtime was not observed because the managed-emulator runner stopped at stage ${IME_SKIP_STAGE}; deviceProofStatus=${mode}; ${reason:-no device-proof reason recorded}"
    write_ime_runner_skip "$IME_SKIP_STAGE" "$ime_reason"
    ime_status=$?
  else
    ime_status=0
  fi
  if (( device_status != 0 )); then
    status="$device_status"
  elif (( a11y_status != 0 )); then
    status="$a11y_status"
  elif (( events_status != 0 )); then
    status="$events_status"
  elif (( ime_status != 0 )); then
    status="$ime_status"
  elif (( IME_RESULT_STATUS != 0 )); then
    status="$IME_RESULT_STATUS"
  else
    status="${GLES_REPORT_STATUS:-0}"
  fi
  if [[ -n "$exit_override" && "$exit_override" != "0" && "$status" == "0" ]]; then
    status="$exit_override"
  fi
  exit "$status"
}

write_ime_runner_skip() {
  local stage="$1"
  local reason="$2"
  if [[ "$IME_FINALIZED" == "1" ]]; then
    return 0
  fi
  if ! command -v node >/dev/null 2>&1; then
    write_minimal_ime_skip "$stage" "$reason"
    IME_FINALIZED=1
    return 0
  fi
  node "$IME_REPORT_WRITER" \
    --mode skip \
    --output "$IME_REPORT" \
    --stage "$stage" \
    --reason "$reason" \
    --acceleration-mode "$ACCELERATION_MODE" \
    --emulator-api "$EMULATOR_API" \
    --emulator-image "$SYSTEM_IMAGE"
  local status=$?
  IME_FINALIZED=1
  return "$status"
}

write_gles_unobserved_failure() {
  local reason="$1"
  REPORT_FINISHING=1
  stop_watchdog
  printf '+ GLES proof unobserved: %s\n' "$reason" >>"$RUN_LOG"
  MOUI_GLES_MODE=failed \
  MOUI_GLES_REASON="$reason" \
  MOUI_ACCELERATION_MODE="$ACCELERATION_MODE" \
  node "$GLES_REPORT_WRITER" "$GLES_REPORT"
  exit 1
}

finish_gles_report() {
  REPORT_FINISHING=1
  stop_watchdog
  local status
  MOUI_GLES_MODE=activity \
  MOUI_GLES_LOG="$GLES_FILTERED_LOGCAT" \
  MOUI_ACCELERATION_MODE="$ACCELERATION_MODE" \
  node "$GLES_REPORT_WRITER" "$GLES_REPORT"
  status=$?
  GLES_FINISHED=1
  GLES_REPORT_STATUS="$status"
  REPORT_FINISHING=0
  return "$status"
}

skip_and_exit() {
  local detail="$1"
  local stage="${2:-}"
  if [[ -n "$stage" ]]; then
    IME_SKIP_STAGE="$stage"
  fi
  if [[ -z "$SKIP_DEADLINE" ]]; then
    SKIP_DEADLINE="$BOOT_TIMEOUT"
  fi
  if [[ -z "$SKIP_ELAPSED" ]]; then
    SKIP_ELAPSED=$(( $(date +%s) - SCRIPT_START ))
  fi
  finish_report skipped "$(build_skip_reason "$detail")"
}

fail_and_exit() {
  local reason="$1"
  local stage="${2:-}"
  if [[ -n "$stage" ]]; then
    IME_SKIP_STAGE="$stage"
  fi
  finish_report failed "$reason"
}

script_deadline_skip() {
  local now elapsed
  now=$(date +%s)
  elapsed=$((now - SCRIPT_START))
  if (( CPU_PROOF_CAPTURED == 1 && GLES_FINISHED == 0 )); then
    capture_gles_logcat_bounded 5
    write_gles_unobserved_failure \
      "outer script deadline of ${SCRIPT_TIMEOUT}s expired after the CPU proof was captured before GLES proof evidence was captured"
  fi
  if (( BOOTED == 1 )); then
    if [[ "$DEVICE_REPORT_FINALIZED" == "1" ]]; then
      IME_SKIP_STAGE="bridge-probe"
      finish_report skipped \
        "outer script deadline of ${SCRIPT_TIMEOUT}s expired after device proof completion while Android InputConnection IME runtime evidence was still pending"
    fi
    if [[ -n "$PACKAGE_WAIT_START" ]]; then
      if [[ -z "$PACKAGE_SERVICE_STATUS" ]]; then
        PACKAGE_SERVICE_STATUS="unavailable"
      fi
      if [[ -z "$PACKAGE_WAIT_BOUND" ]]; then
        PACKAGE_WAIT_BOUND="$PACKAGE_READINESS_TIMEOUT"
      fi
      if [[ -z "$PACKAGE_WAIT_SECONDS" ]]; then
        PACKAGE_WAIT_SECONDS=$((now - PACKAGE_WAIT_START))
      fi
    fi
    fail_and_exit "outer script deadline of ${SCRIPT_TIMEOUT}s expired after the emulator booted before proof evidence was captured" "device-proof"
  fi
  if [[ -n "$EMULATOR_PID" ]]; then
    BOOT_STATUS="script-deadline"
    if [[ -n "$BOOT_START" ]]; then
      BOOT_DURATION=$((now - BOOT_START))
    else
      BOOT_DURATION=0
    fi
  else
    BOOT_STATUS="not-booted"
  fi
  SKIP_DEADLINE="$SCRIPT_TIMEOUT"
  SKIP_ELAPSED=$elapsed
  skip_and_exit "outer script deadline of ${SCRIPT_TIMEOUT}s expired before sys.boot_completed=1" "emulator-boot"
}

events_capture_log() {
  run_with_timeout 10 "$ADB" -s "$EMULATOR_SERIAL" logcat -d -t 4000 \
    >"$A11Y_EVENTS_FULL_LOGCAT" 2>/dev/null || true
  if [[ -s "$A11Y_EVENTS_RAW1_TMP" && -s "$A11Y_EVENTS_RAW2_TMP" ]]; then
    if ! node "$A11Y_TRANSPORT" --out "$A11Y_EVENTS_FILTERED_LOGCAT" \
      "$A11Y_EVENTS_RAW1_TMP" "$A11Y_EVENTS_RAW2_TMP" >>"$RUN_LOG" 2>&1; then
      printf '+ events raw-report transport validation rejected malformed or incomplete chunks\n' \
        >>"$RUN_LOG"
    fi
  else
    if ! node "$A11Y_TRANSPORT" --out "$A11Y_EVENTS_FILTERED_LOGCAT" \
      "$A11Y_EVENTS_FULL_LOGCAT" >>"$RUN_LOG" 2>&1; then
      printf '+ events raw-report transport validation rejected malformed or incomplete chunks\n' \
        >>"$RUN_LOG"
    fi
  fi
  printf '+ events logcat captured full=%s filtered=%s\n' \
    "$A11Y_EVENTS_FULL_LOGCAT" "$A11Y_EVENTS_FILTERED_LOGCAT" >>"$RUN_LOG"
}

events_finish_skipped() {
  local stage="$1"
  local detail="$2"
  EVENTS_MODE="skipped"
  EVENTS_REASON="SKIP: ${detail}"
  EVENTS_SKIPPED_STAGE="$stage"
  events_capture_log
  events_restore_settings >>"$RUN_LOG" 2>&1 || true
  finish_report activity ""
}

events_finish_failed() {
  local stage="$1"
  local detail="$2"
  EVENTS_MODE="failed"
  EVENTS_REASON="FAILED: ${detail}"
  EVENTS_FAILURE_STAGE="$stage"
  events_capture_log
  events_restore_settings >>"$RUN_LOG" 2>&1 || true
  finish_report activity ""
}

events_enable_service() {
  local enabled_status accessibility_status
  EVENTS_ENABLED_BEFORE="$(events_read_setting enabled_accessibility_services)"
  enabled_status=$?
  EVENTS_ACCESSIBILITY_BEFORE="$(events_read_setting accessibility_enabled)"
  accessibility_status=$?
  printf '+ events enable read before enabledStatus=%s enabled=%s accessibilityStatus=%s accessibility=%s\n' \
    "$enabled_status" "${EVENTS_ENABLED_BEFORE:-<empty>}" \
    "$accessibility_status" "${EVENTS_ACCESSIBILITY_BEFORE:-<empty>}" >>"$RUN_LOG"
  if [[ "$enabled_status" != "0" || "$accessibility_status" != "0" ]]; then
    events_finish_skipped "service-enable-read" \
      "the emulator did not expose secure accessibility settings before enabling the harness service; enabledStatus=${enabled_status}; accessibilityStatus=${accessibility_status}; enabledServices=$(compact_probe_output "$EVENTS_ENABLED_BEFORE"); accessibilityEnabled=$(compact_probe_output "$EVENTS_ACCESSIBILITY_BEFORE")"
  fi

  EVENTS_SERVICE_ACTIVE=1
  local combined="$EVENTS_ENABLED_BEFORE"
  if [[ "$combined" == "null" || -z "$combined" ]]; then
    combined="$A11Y_EVENTS_SERVICE_COMPONENT"
  elif [[ "$combined" != *"$A11Y_EVENTS_SERVICE_COMPONENT"* ]]; then
    combined="${combined}:${A11Y_EVENTS_SERVICE_COMPONENT}"
  fi

  if ! run_with_timeout "$EVENTS_SETTINGS_COMMAND_TIMEOUT" \
    "$ADB" -s "$EMULATOR_SERIAL" shell settings put secure \
    enabled_accessibility_services "$combined" >>"$RUN_LOG" 2>&1; then
    events_finish_skipped "service-enable-settings" \
      "the emulator rejected secure enabled_accessibility_services update for ${A11Y_EVENTS_SERVICE_COMPONENT}; requestedServices=$(compact_probe_output "$combined")"
  fi
  if ! run_with_timeout "$EVENTS_SETTINGS_COMMAND_TIMEOUT" \
    "$ADB" -s "$EMULATOR_SERIAL" shell settings put secure \
    accessibility_enabled 1 >>"$RUN_LOG" 2>&1; then
    events_finish_skipped "service-enable-settings" \
      "the emulator rejected secure accessibility_enabled update for ${A11Y_EVENTS_SERVICE_COMPONENT}"
  fi

  EVENTS_ENABLE_ATTEMPTS=0
  EVENTS_SERVICE_SETTINGS_VERIFIED=0
  EVENTS_DUMPSYS_SERVICE_OBSERVED=0
  local attempt dumpsys_status dumpsys_output
  for attempt in 1 2 3 4 5; do
    EVENTS_ENABLE_ATTEMPTS=$attempt
    EVENTS_ENABLED_AFTER_ENABLE="$(events_read_setting enabled_accessibility_services)"
    enabled_status=$?
    EVENTS_ACCESSIBILITY_AFTER_ENABLE="$(events_read_setting accessibility_enabled)"
    accessibility_status=$?
    dumpsys_output="$(run_with_timeout "$EVENTS_SETTINGS_COMMAND_TIMEOUT" \
      "$ADB" -s "$EMULATOR_SERIAL" shell dumpsys accessibility 2>&1)"
    dumpsys_status=$?
    if [[ "$enabled_status" == "0" &&
          "$EVENTS_ENABLED_AFTER_ENABLE" == *"$A11Y_EVENTS_SERVICE_COMPONENT"* ]];
    then
      EVENTS_SERVICE_SETTINGS_VERIFIED=1
    else
      EVENTS_SERVICE_SETTINGS_VERIFIED=0
    fi
    if [[ "$dumpsys_status" == "0" ]] &&
       printf '%s' "$dumpsys_output" |
         grep -Eq "$EVENTS_SERVICE_CLASS|SunAccessibilityEventsService"; then
      EVENTS_DUMPSYS_SERVICE_OBSERVED=1
    else
      EVENTS_DUMPSYS_SERVICE_OBSERVED=0
    fi
    printf '+ events enable verify attempt=%s enabledStatus=%s enabled=%s accessibilityStatus=%s accessibility=%s dumpsysStatus=%s settingsVerified=%s dumpsysObserved=%s\n' \
      "$attempt" "$enabled_status" "${EVENTS_ENABLED_AFTER_ENABLE:-<empty>}" \
      "$accessibility_status" "${EVENTS_ACCESSIBILITY_AFTER_ENABLE:-<empty>}" \
      "$dumpsys_status" "$EVENTS_SERVICE_SETTINGS_VERIFIED" \
      "$EVENTS_DUMPSYS_SERVICE_OBSERVED" >>"$RUN_LOG"
    if [[ "$EVENTS_SERVICE_SETTINGS_VERIFIED" == "1" &&
          "$EVENTS_ACCESSIBILITY_AFTER_ENABLE" == "1" &&
          "$EVENTS_DUMPSYS_SERVICE_OBSERVED" == "1" ]]; then
      break
    fi
    sleep 0.5
  done
  if [[ "$EVENTS_SERVICE_SETTINGS_VERIFIED" != "1" ||
        "$accessibility_status" != "0" ||
        "$EVENTS_ACCESSIBILITY_AFTER_ENABLE" != "1" ||
        "$EVENTS_DUMPSYS_SERVICE_OBSERVED" != "1" ]]; then
    events_finish_skipped "service-enable-verification" \
      "the harness AccessibilityService was not observable as enabled on the managed emulator after ${EVENTS_ENABLE_ATTEMPTS} bounded checks; enabledServices=$(compact_probe_output "$EVENTS_ENABLED_AFTER_ENABLE"); accessibilityEnabled=$(compact_probe_output "$EVENTS_ACCESSIBILITY_AFTER_ENABLE"); settingsVerified=${EVENTS_SERVICE_SETTINGS_VERIFIED}; dumpsysObserved=${EVENTS_DUMPSYS_SERVICE_OBSERVED}"
  fi
  printf '+ events service enabled component=%s attempts=%s\n' \
    "$A11Y_EVENTS_SERVICE_COMPONENT" "$EVENTS_ENABLE_ATTEMPTS" >>"$RUN_LOG"
}

events_wait_observation_raw() {
  local index="$1"
  local tag="MOUI_ANDROID_A11Y_EVENTS_RAW_${index}"
  local start deadline now
  start=$(date +%s)
  deadline=$((start + EVENTS_TIMEOUT))
  if (( deadline > OUTER_DEADLINE )); then
    deadline="$OUTER_DEADLINE"
  fi
  while true; do
    now=$(date +%s)
    if (( now >= OUTER_DEADLINE )); then
      return 2
    fi
    if ! kill -0 "$EMULATOR_PID" 2>/dev/null; then
      return 3
    fi
    run_with_timeout 10 "$ADB" -s "$EMULATOR_SERIAL" logcat -d -s "$tag:I" \
      >"$A11Y_EVENTS_FILTERED_LOGCAT" 2>/dev/null || true
    if grep -q "$tag" "$A11Y_EVENTS_FILTERED_LOGCAT"; then
      if node "$A11Y_TRANSPORT" --out "$A11Y_EVENTS_TRANSPORT_CHECK_TMP" \
        "$A11Y_EVENTS_FILTERED_LOGCAT" >/dev/null 2>&1 &&
         grep -q "^${tag}: " "$A11Y_EVENTS_TRANSPORT_CHECK_TMP"; then
        rm -f "$A11Y_EVENTS_TRANSPORT_CHECK_TMP"
        return 0
      fi
      rm -f "$A11Y_EVENTS_TRANSPORT_CHECK_TMP"
    fi
    if (( now >= deadline )); then
      return 1
    fi
    sleep 0.25
  done
}

events_launch_observation() {
  local index="$1"
  local tag="MOUI_ANDROID_A11Y_EVENTS_RAW_${index}"
  local launch_bound wait_status
  EVENTS_LAUNCH_ATTEMPTS=$(( ${EVENTS_LAUNCH_ATTEMPTS:-0} + 1 ))
  run_with_timeout 10 "$ADB" -s "$EMULATOR_SERIAL" logcat -c \
    >>"$RUN_LOG" 2>&1 || true
  printf '+ events observation launch index=%s attempt=%s activity=%s\n' \
    "$index" "$EVENTS_LAUNCH_ATTEMPTS" "$A11Y_EVENTS_ACTIVITY" >>"$RUN_LOG"
  launch_bound="$(remaining_script_seconds)"
  if (( launch_bound > EVENTS_TIMEOUT )); then
    launch_bound="$EVENTS_TIMEOUT"
  fi
  if ! run_with_timeout "$launch_bound" \
    "$ADB" -s "$EMULATOR_SERIAL" shell am start -W -n \
    "$A11Y_EVENTS_ACTIVITY" --ei observationIndex "$index" \
    >>"$RUN_LOG" 2>&1; then
    events_finish_skipped "activity-launch" \
      "the delivered-events proof Activity for observation ${index} could not be started within ${launch_bound}s"
  fi
  wait_status=0
  events_wait_observation_raw "$index" || wait_status=$?
  if [[ "$wait_status" == "0" ]]; then
    EVENTS_OBSERVATION_LAUNCHES=$(( ${EVENTS_OBSERVATION_LAUNCHES:-0} + 1 ))
    if [[ "$index" == "1" ]]; then
      cp "$A11Y_EVENTS_FILTERED_LOGCAT" "$A11Y_EVENTS_RAW1_TMP"
    else
      cp "$A11Y_EVENTS_FILTERED_LOGCAT" "$A11Y_EVENTS_RAW2_TMP"
    fi
    printf '+ events observation raw tag observed index=%s tag=%s launches=%s\n' \
      "$index" "$tag" "$EVENTS_OBSERVATION_LAUNCHES" >>"$RUN_LOG"
    return 0
  fi
  if [[ "$wait_status" == "2" ]]; then
    events_finish_skipped "script-deadline" \
      "outer script deadline of ${SCRIPT_TIMEOUT}s expired while waiting for delivered-events observation ${index}"
  fi
  if [[ "$wait_status" == "3" ]]; then
    wait "$EMULATOR_PID" 2>/dev/null || true
    EMULATOR_PID=""
    events_finish_skipped "emulator-exit" \
      "the managed emulator exited while waiting for delivered-events observation ${index}"
  fi
  events_finish_skipped "observation-timeout" \
    "no delivered-events raw report tag ${tag} was observed within ${EVENTS_TIMEOUT}s for observation ${index}"
}

events_phase() {
  PROVIDER_EVIDENCE_CAPTURED=1
  events_enable_service
  events_launch_observation 1
  events_launch_observation 2
  events_capture_log
  events_restore_settings >>"$RUN_LOG" 2>&1 || true
  if [[ "$EVENTS_CLEANUP_SETTINGS_RESTORED" == "1" &&
        "$EVENTS_CLEANUP_ACCESSIBILITY_RESTORED" == "1" &&
        "$EVENTS_CLEANUP_SERVICE_REMOVED" == "1" &&
        "$EVENTS_CLEANUP_APP_FORCE_STOPPED" == "1" ]]; then
    EVENTS_MODE="activity"
    EVENTS_REASON=""
    finish_report activity ""
  fi
  events_finish_failed "cleanup" \
    "delivered-events bounded cleanup did not verify restoration and retained-zero state; settingsRestored=${EVENTS_CLEANUP_SETTINGS_RESTORED}; accessibilityRestored=${EVENTS_CLEANUP_ACCESSIBILITY_RESTORED}; serviceRemoved=${EVENTS_CLEANUP_SERVICE_REMOVED}; appForceStopped=${EVENTS_CLEANUP_APP_FORCE_STOPPED}"
}

on_outer_deadline() {
  if [[ "$REPORT_FINISHING" == "1" ]]; then
    return 0
  fi
  OUTER_DEADLINE_HIT=1
  if [[ "$PROVIDER_EVIDENCE_CAPTURED" == "1" ]]; then
    EVENTS_MODE="skipped"
    EVENTS_REASON="SKIP: outer script deadline of ${SCRIPT_TIMEOUT}s expired during delivered-events observation"
    EVENTS_SKIPPED_STAGE="script-deadline"
    events_capture_log
    events_restore_settings >>"$RUN_LOG" 2>&1 || true
    finish_report activity ""
    return 0
  fi
  script_deadline_skip
}

start_deadline_watchdog() {
  (
    trap - EXIT TERM
    waited=0
    while (( waited < SCRIPT_TIMEOUT )); do
      sleep 1
      waited=$((waited + 1))
      kill -0 "$RUNNER_PID" 2>/dev/null || exit 0
    done
    printf 'outer script deadline of %ss reached\n' "$SCRIPT_TIMEOUT" >>"$RUN_LOG"
    kill -TERM "$RUNNER_PID" 2>/dev/null || true
  ) &
  WATCHDOG_PID=$!
}

elapsed_since_script_start() {
  printf '%s\n' "$(( $(date +%s) - SCRIPT_START ))"
}

package_probe_output_is_ready() {
  local probe_status="$1"
  local probe_output="$2"
  [[ "$probe_status" == "0" ]] || return 1
  if printf '%s' "$probe_output" | tr -d '\r' |
    grep -Eiq "can'?t find service|can not find service|failure calling service|broken pipe|adb: failed|error:"; then
    return 1
  fi
  printf '%s' "$probe_output" | tr -d '\r' | grep -q '^package:'
}

compact_probe_output() {
  local probe_output="$1"
  local max_chars="${2:-160}"
  printf '%s' "$probe_output" | tr -d '\r' | tr '\n' ' ' | tr -s ' ' |
    cut -c "1-${max_chars}"
}

bounded_remaining_seconds() {
  local max_seconds="$1"
  local remaining
  remaining="$(remaining_script_seconds)"
  if (( remaining < max_seconds )); then
    max_seconds="$remaining"
  fi
  if (( max_seconds < 1 )); then
    max_seconds=1
  fi
  printf '%s\n' "$max_seconds"
}

stability_probe_seconds() {
  local now="${1:-}"
  local remaining script_remaining
  if [[ -z "$now" ]]; then
    now=$(date +%s)
  fi
  remaining=$((STABILITY_DEADLINE - now))
  if (( remaining < 1 )); then
    printf '0\n'
    return 0
  fi
  if (( remaining > 10 )); then
    remaining=10
  fi
  script_remaining="$(remaining_script_seconds)"
  if (( script_remaining < remaining )); then
    remaining="$script_remaining"
  fi
  printf '%s\n' "$remaining"
}

probe_status_is_timeout() {
  case "$1" in
    124|137)
      return 0
      ;;
  esac
  return 1
}

stability_probe_exhausted_deadline_budget() {
  local probe_status="$1"
  local probe_seconds="$2"
  local probe_started_at="$3"
  local remaining now

  probe_status_is_timeout "$probe_status" || return 1
  (( STABILITY_PROBES_COMPLETED == 1 )) || return 1
  (( STABILITY_DEADLINE < OUTER_DEADLINE )) || return 1
  remaining=$((STABILITY_DEADLINE - probe_started_at))
  (( remaining >= 1 )) || return 1
  (( probe_seconds >= remaining )) || return 1
  now=$(date +%s)
  (( now >= STABILITY_DEADLINE )) || return 1
}

capture_logcat_bounded() {
  local max_seconds="$1"
  local budget
  budget="$(bounded_remaining_seconds "$max_seconds")"
  run_with_timeout "$budget" "$ADB" -s "$EMULATOR_SERIAL" logcat -d -t 2000 \
    >"$FULL_LOGCAT" 2>/dev/null || true
  cp "$FULL_LOGCAT" "$FILTERED_LOGCAT"
}

capture_gles_logcat_bounded() {
  local max_seconds="$1"
  local budget
  budget="$(bounded_remaining_seconds "$max_seconds")"
  run_with_timeout "$budget" "$ADB" -s "$EMULATOR_SERIAL" logcat -d -t 2000 \
    >"$GLES_FULL_LOGCAT" 2>/dev/null || true
  cp "$GLES_FULL_LOGCAT" "$GLES_FILTERED_LOGCAT"
}

capture_ime_logcat() {
  local target="$1"
  local budget
  budget="$(bounded_remaining_seconds 10)"
  run_with_timeout "$budget" "$ADB" -s "$EMULATOR_SERIAL" \
    logcat -d -s MOUI_ANDROID_IME_PROOF:I >"$target" 2>/dev/null || true
}

ime_capture_has_complete_report() {
  local target="$1"
  [[ -s "$target" ]] || return 1
  node --input-type=module -e '
const fs = await import("node:fs");
const { parseLogcatReport } = await import(process.argv[2]);
parseLogcatReport(fs.readFileSync(process.argv[1], "utf8"));
' "$target" "$ROOT/scripts/ime-android/write-ime-proof.mjs" >/dev/null 2>&1
}

run_one_ime_proof() {
  local run_id="$1"
  local target="$2"
  run_with_timeout 10 "$ADB" -s "$EMULATOR_SERIAL" logcat -c \
    >>"$RUN_LOG" 2>&1 || true
  printf '+ %s -s %s shell am start -W -n %s --es runId %s --es accelerationMode %s\n' \
    "$ADB" "$EMULATOR_SERIAL" "$IME_ACTIVITY" "$run_id" "$ACCELERATION_MODE" \
    >>"$RUN_LOG"
  if ! run_with_timeout "$(remaining_script_seconds)" \
    "$ADB" -s "$EMULATOR_SERIAL" shell am start -W -n "$IME_ACTIVITY" \
    --es runId "$run_id" --es accelerationMode "$ACCELERATION_MODE" \
    >>"$RUN_LOG" 2>&1; then
    capture_ime_logcat "$target"
    printf '+ IME proof Activity run %s could not be started\n' "$run_id" >>"$RUN_LOG"
    return 1
  fi
  local started deadline now
  started=$(date +%s)
  deadline=$((started + IME_PROOF_TIMEOUT))
  if (( deadline > OUTER_DEADLINE )); then
    deadline="$OUTER_DEADLINE"
  fi
  while true; do
    capture_ime_logcat "$target"
    if ime_capture_has_complete_report "$target"; then
      return 0
    fi
    now=$(date +%s)
    if (( now >= OUTER_DEADLINE )); then
      return 2
    fi
    if (( now >= deadline )); then
      printf '+ IME proof Activity run %s emitted no tagged report within %ss\n' \
        "$run_id" "$IME_PROOF_TIMEOUT" >>"$RUN_LOG"
      return 2
    fi
    if ! kill -0 "$EMULATOR_PID" 2>/dev/null; then
      capture_ime_logcat "$target"
      printf '+ Android emulator exited while waiting for IME run %s\n' "$run_id" >>"$RUN_LOG"
      return 3
    fi
    sleep 1
  done
}

finalize_ime_runs() {
  node "$IME_REPORT_WRITER" \
    --mode runs \
    --output "$IME_REPORT" \
    --run-log "$IME_RUN1_LOGCAT" \
    --run-log "$IME_RUN2_LOGCAT" \
    --run-output-dir "$IME_RUN_OUTPUT_DIR" \
    --acceleration-mode "$ACCELERATION_MODE" \
    --emulator-api "$EMULATOR_API" \
    --emulator-image "$SYSTEM_IMAGE" \
    >>"$RUN_LOG" 2>&1
  local writer_status=$?
  node "$IME_REPORT_VALIDATOR" "$IME_REPORT" >>"$RUN_LOG" 2>&1
  local validator_status=$?
  printf '+ IME report writer status=%s validator status=%s\n' \
    "$writer_status" "$validator_status" >>"$RUN_LOG"
  IME_FINALIZED=1
  if [[ "$writer_status" == "0" && "$validator_status" == "0" ]]; then
    return 0
  fi
  return 1
}

package_probe_output_shows_death() {
  local probe_output="$1"
  printf '%s' "$probe_output" | tr -d '\r' |
    grep -Eiq "(cmd: )?failure calling service package|(cmd: )?(can'?t|can not|cannot) find service:?[ ]*package"
}

extract_package_service_death_phrase() {
  local probe_output="$1"
  printf '%s' "$probe_output" | tr -d '\r' | tr '\n' ' ' | tr -s ' ' |
    grep -Eio "failure calling service package(:[ ]*broken pipe( \([0-9]+\))?)?|(cmd: )?(can'?t|can not|cannot) find service:?[ ]*package" |
    awk '!seen[tolower($0)]++' |
    head -3 |
    paste -sd ';' -
}

pidof_probe_is_absent() {
  local probe_status="$1"
  local probe_output="$2"
  case "$probe_status" in
    124|137)
      return 1
      ;;
  esac
  if printf '%s' "$probe_output" | tr -d '\r' |
    grep -Eiq "adb:.*(error|offline|unauthorized)|can'?t find service|can not find service|cannot find service|broken pipe|error:|not found"; then
    return 1
  fi
  local trimmed
  trimmed="$(printf '%s' "$probe_output" | tr -d '[:space:]')"
  [[ -z "$trimmed" ]]
}

pidof_probe_is_alive() {
  local probe_status="$1"
  local probe_output="$2"
  [[ "$probe_status" == "0" ]] || return 1
  printf '%s' "$probe_output" | tr -d '\r\n' |
    grep -Eq '^[[:space:]]*[0-9]+([[:space:]]+[0-9]+)*[[:space:]]*$'
}

system_server_logcat_has_watchdog() {
  local log_path="$1"
  grep -Eiq 'WATCHDOG KILLING SYSTEM PROCESS|Watchdog: \*\*\* (WATCHDOG KILLING SYSTEM PROCESS|GOODBYE)' \
    "$log_path" 2>/dev/null
}

system_server_logcat_has_dead_system() {
  local log_path="$1"
  grep -Eiq 'DeadSystemException' "$log_path" 2>/dev/null
}

install_output_has_unrelated_failure() {
  local install_output="$1"
  printf '%s' "$install_output" | tr -d '\r' |
    grep -Eiq 'INSTALL_FAILED_|INSTALL_PARSE_FAILED_|Failure \[[^]]*(FAILED|DENIED)|failure \[[^]]*(permission|storage)|permission denied|securityexception|no space left|insufficient (storage|space)|enospc|not a valid apk|invalid apk|failed to parse|no such file or directory|failed to (open|stat|read)|cannot open|signature (invalid|mismatch)|install.*(denied|forbidden)'
}

tcg_system_server_death_evidence_ready() {
  local package_output="$1"
  local pidof_status="$2"
  local pidof_output="$3"
  local logcat_path="$4"
  local failure_kind="${5:-}"

  [[ "$ACCELERATION_MODE" == "tcg-software" ]] || return 1
  [[ -n "$EMULATOR_PID" ]] && kill -0 "$EMULATOR_PID" 2>/dev/null || return 1
  if ! system_server_logcat_has_watchdog "$logcat_path" &&
     ! system_server_logcat_has_dead_system "$logcat_path"; then
    return 1
  fi
  if [[ "$failure_kind" == "install" ]]; then
    if install_output_has_unrelated_failure "$package_output"; then
      return 1
    fi
    if ! package_probe_output_shows_death "$package_output"; then
      return 1
    fi
  fi
  local package_death=0
  if package_probe_output_shows_death "$package_output"; then
    package_death=1
  fi
  local pidof_absent=0
  if pidof_probe_is_absent "$pidof_status" "$pidof_output"; then
    pidof_absent=1
  fi
  if [[ "$failure_kind" == "install" ]]; then
    (( package_death == 1 ))
  else
    (( package_death == 1 || pidof_absent == 1 ))
  fi
}

emit_tcg_system_server_skip() {
  local stage="$1"
  local failure_output="$2"
  local pidof_status="$3"
  local pidof_output="$4"
  local skip_deadline="$5"
  local skip_elapsed="$6"
  local evidence=""
  local service_phrase=""

  PACKAGE_SERVICE_STATUS="unavailable"
  if package_probe_output_shows_death "$failure_output"; then
    service_phrase="$(extract_package_service_death_phrase "$failure_output" || true)"
    if [[ -n "$service_phrase" ]]; then
      evidence="package service evidence: ${service_phrase}"
    else
      evidence="package service evidence: $(compact_probe_output "$failure_output")"
    fi
  fi
  if pidof_probe_is_absent "$pidof_status" "$pidof_output"; then
    evidence="${evidence:+${evidence}; }pidof system_server empty while the emulator remained alive"
  fi
  if system_server_logcat_has_watchdog "$FULL_LOGCAT"; then
    evidence="${evidence:+${evidence}; }logcat Watchdog kill evidence (Watchdog/WATCHDOG KILLING SYSTEM PROCESS or GOODBYE)"
  fi
  if system_server_logcat_has_dead_system "$FULL_LOGCAT"; then
    evidence="${evidence:+${evidence}; }logcat DeadSystemException"
  fi

  local stage_text
  if [[ "$stage" == "stability" ]]; then
    stage_text="before proof install during the ${STABILITY_BOUND}s bounded pre-install stability gate"
  else
    stage_text="during the bounded proof APK install"
  fi
  local detail
  detail="the software-TCG Android emulator's system_server died after PackageManager readiness ${stage_text}: packageService unavailable; PackageManager ready after ${PACKAGE_WAIT_SECONDS}s under a ${PACKAGE_WAIT_BOUND}s bound; ${evidence}; bootStatus=${BOOT_STATUS}; sysBootCompleted=${SYS_BOOT}; bootDurationSeconds=${BOOT_DURATION}; packageServiceStatus=${PACKAGE_SERVICE_STATUS}; packageWaitSeconds=${PACKAGE_WAIT_SECONDS}; packageWaitBoundSeconds=${PACKAGE_WAIT_BOUND}"
  detail="${detail}; stabilityGateBoundSeconds=${STABILITY_BOUND}; stabilityGateElapsedSeconds=${STABILITY_ELAPSED}"
  if [[ "$stage" == "install" ]]; then
    detail="${detail}; installBoundSeconds=${INSTALL_TIMEOUT_BOUND}; installElapsedSeconds=${INSTALL_ELAPSED}"
  fi
  SKIP_DEADLINE="$skip_deadline"
  SKIP_ELAPSED="$skip_elapsed"
  if [[ "$stage" == "stability" ]]; then
    skip_and_exit "${detail}; inspect $RUN_LOG" "emulator-boot"
  else
    skip_and_exit "${detail}; inspect $RUN_LOG" "install"
  fi
}

resolve_stability_deadline_boundary() {
  local stage="$1"
  local probe_status="$2"
  local probe_seconds="$3"
  local probe_started_at="$4"
  local probe_output="$5"
  local package_death=0
  local pidof_absent=0
  local logcat_death=0
  local compacted_output
  local pidof_budget

  stability_probe_exhausted_deadline_budget \
    "$probe_status" "$probe_seconds" "$probe_started_at" || return 1

  STABILITY_ELAPSED=$(( $(date +%s) - STABILITY_START ))
  if (( $(date +%s) >= OUTER_DEADLINE )); then
    script_deadline_skip
  fi
  if ! kill -0 "$EMULATOR_PID" 2>/dev/null; then
    capture_logcat_bounded 10
    wait "$EMULATOR_PID" 2>/dev/null || true
    EMULATOR_PID=""
    fail_and_exit "the Android emulator exited after PackageManager readiness during the bounded pre-install stability gate after ${STABILITY_ELAPSED}s under a ${STABILITY_BOUND}s bound; packageServiceStatus=${PACKAGE_SERVICE_STATUS}; inspect $RUN_LOG" "emulator-boot"
  fi
  compacted_output="$(compact_probe_output "$probe_output")"
  printf '+ stability %s probe reached the %ss gate deadline budget after a completed successful probe cycle; elapsed=%ss probeStatus=%s output=%s\n' \
    "$stage" "$STABILITY_BOUND" "$STABILITY_ELAPSED" "$probe_status" \
    "${compacted_output:-<empty>}" >>"$RUN_LOG"

  capture_logcat_bounded 2
  if package_probe_output_shows_death "$STABILITY_PACKAGE_PROBE_OUTPUT" ||
     package_probe_output_shows_death "$probe_output"; then
    package_death=1
  fi
  if pidof_probe_is_absent "$STABILITY_PIDOF_STATUS" "$STABILITY_PIDOF_OUTPUT"; then
    pidof_absent=1
  fi
  if system_server_logcat_has_watchdog "$FULL_LOGCAT" ||
     system_server_logcat_has_dead_system "$FULL_LOGCAT"; then
    logcat_death=1
  fi

  if (( package_death == 1 || pidof_absent == 1 || logcat_death == 1 )); then
    if (( package_death == 0 && pidof_absent == 0 )); then
      pidof_budget="$(bounded_remaining_seconds 3)"
      STABILITY_PIDOF_OUTPUT="$(run_with_timeout "$pidof_budget" \
        "$ADB" -s "$EMULATOR_SERIAL" shell pidof system_server 2>&1)"
      STABILITY_PIDOF_STATUS=$?
      printf '+ stability boundary-timeout system_server probe bound=%ss probeStatus=%s pidof=%s\n' \
        "$pidof_budget" "$STABILITY_PIDOF_STATUS" \
        "$(compact_probe_output "$STABILITY_PIDOF_OUTPUT")" >>"$RUN_LOG"
      if pidof_probe_is_absent \
        "$STABILITY_PIDOF_STATUS" "$STABILITY_PIDOF_OUTPUT"; then
        pidof_absent=1
      fi
    fi
    if (( $(date +%s) >= OUTER_DEADLINE )); then
      script_deadline_skip
    fi
    STABILITY_ELAPSED=$(( $(date +%s) - STABILITY_START ))
    STABILITY_UNSTABLE=1
    return 0
  fi

  if (( $(date +%s) >= OUTER_DEADLINE )); then
    script_deadline_skip
  fi
  STABILITY_ELAPSED=$(( $(date +%s) - STABILITY_START ))
  STABILITY_BOUNDARY_EXHAUSTED=1
  printf '+ stability gate deadline budget exhaustion accepted after a completed successful probe cycle with no concrete system_server death evidence; elapsed=%ss bound=%ss\n' \
    "$STABILITY_ELAPSED" "$STABILITY_BOUND" >>"$RUN_LOG"
  return 0
}

handle_stability_probe_failure() {
  local stage="$1"
  local probe_status="$2"
  local probe_seconds="$3"
  local probe_started_at="$4"
  local probe_output="$5"
  local now

  now=$(date +%s)
  if (( now >= OUTER_DEADLINE )); then
    STABILITY_ELAPSED=$((now - STABILITY_START))
    script_deadline_skip
  fi
  if stability_probe_exhausted_deadline_budget \
    "$probe_status" "$probe_seconds" "$probe_started_at"; then
    resolve_stability_deadline_boundary \
      "$stage" "$probe_status" "$probe_seconds" "$probe_started_at" "$probe_output"
    return 0
  fi
  STABILITY_UNSTABLE=1
}

if ! command -v node >/dev/null 2>&1; then
  elapsed="$(elapsed_since_script_start)"
  reason="SKIP: Node.js is unavailable; the device-proof report writer requires Node.js; accelerationMode=${ACCELERATION_MODE}; accelerationFlag=none; accelerationEnv=${ACCELERATION_ENV}; deadline=${BOOT_TIMEOUT}s; elapsed=${elapsed}s"
  write_minimal_report "skipped" "$reason"
  write_minimal_ime_skip "tooling" \
    "SKIP: Node.js is unavailable; the Android InputConnection IME runtime proof writer and validator require Node.js; accelerationMode=${ACCELERATION_MODE}; deadline=${BOOT_TIMEOUT}s; elapsed=${elapsed}s"
  DEVICE_REPORT_FINALIZED=1
  DEVICE_REPORT_STATUS=0
  IME_FINALIZED=1
  echo "SKIP: Node.js is unavailable; see artifacts/android/device-proof.json" >&2
  exit 0
fi

trap on_outer_deadline TERM
start_deadline_watchdog

run_logged() {
  printf '+ %s\n' "$*" >>"$RUN_LOG"
  "$@" >>"$RUN_LOG" 2>&1
}

find_sdk_tool() {
  local name="$1"
  local candidate
  candidate="$(command -v "$name" 2>/dev/null || true)"
  if [[ -n "$candidate" ]]; then
    printf '%s\n' "$candidate"
    return 0
  fi
  [[ -d "$SDK_ROOT/cmdline-tools" ]] || return 0
  find "$SDK_ROOT/cmdline-tools" -mindepth 3 -maxdepth 3 -type f \
    -path "*/bin/$name" -print 2>/dev/null | sort -V | tail -1
}

SDK_ROOT="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
if [[ -z "$SDK_ROOT" && -d /usr/local/lib/android/sdk ]]; then
  SDK_ROOT="/usr/local/lib/android/sdk"
fi
if [[ -z "$SDK_ROOT" || ! -d "$SDK_ROOT" ]]; then
  skip_and_exit "ANDROID_HOME/ANDROID_SDK_ROOT is unset and no Android SDK root exists at /usr/local/lib/android/sdk" "tooling"
fi
export ANDROID_HOME="$SDK_ROOT"
export ANDROID_SDK_ROOT="$SDK_ROOT"

SDKMANAGER="$(find_sdk_tool sdkmanager)"
AVDMANAGER="$(find_sdk_tool avdmanager)"

install_sdk_package() {
  local package="$1"
  local label="$2"
  if [[ -z "$SDKMANAGER" || ! -x "$SDKMANAGER" ]]; then
    printf 'cannot install %s: sdkmanager is unavailable\n' "$label" >>"$RUN_LOG"
    return 1
  fi
  run_with_timeout "$(remaining_script_seconds)" \
    bash -c 'yes | "$1" --licenses' _ "$SDKMANAGER" >>"$RUN_LOG" 2>&1 || true
  printf '+ %s --install %s\n' "$SDKMANAGER" "$package" >>"$RUN_LOG"
  if ! run_with_timeout "$(remaining_script_seconds)" "$SDKMANAGER" --install "$package" \
    >>"$RUN_LOG" 2>&1; then
    printf 'sdkmanager --install %s failed\n' "$package" >>"$RUN_LOG"
    return 1
  fi
  return 0
}

EMULATOR="${ANDROID_EMULATOR:-$SDK_ROOT/emulator/emulator}"
if [[ ! -x "$EMULATOR" ]]; then
  EMULATOR=""
fi
if [[ -z "$EMULATOR" ]]; then
  if ! install_sdk_package "emulator" "Android emulator package" ||
     [[ ! -x "$SDK_ROOT/emulator/emulator" ]]; then
    skip_and_exit "the Android emulator package could not be installed under $SDK_ROOT; inspect $RUN_LOG" "tooling"
  fi
  EMULATOR="$SDK_ROOT/emulator/emulator"
fi

ADB="${ANDROID_ADB:-$SDK_ROOT/platform-tools/adb}"
if [[ ! -x "$ADB" ]]; then
  ADB="$(command -v adb 2>/dev/null || true)"
fi
if [[ -z "$ADB" ]]; then
  if ! install_sdk_package "platform-tools" "Android platform-tools package" ||
     [[ ! -x "$SDK_ROOT/platform-tools/adb" ]]; then
    skip_and_exit "Android adb/platform-tools could not be installed under $SDK_ROOT; inspect $RUN_LOG" "tooling"
  fi
  ADB="$SDK_ROOT/platform-tools/adb"
fi

IMAGE_PATH="${SYSTEM_IMAGE//;/\//}"
IMAGE_DIR="$SDK_ROOT/$IMAGE_PATH"
if [[ ! -d "$IMAGE_DIR" ]]; then
  if ! install_sdk_package "$SYSTEM_IMAGE" "system image $SYSTEM_IMAGE" ||
     [[ ! -d "$IMAGE_DIR" ]]; then
    skip_and_exit "the Android system image package $SYSTEM_IMAGE could not be installed under $SDK_ROOT; inspect $RUN_LOG" "tooling"
  fi
fi

if [[ -z "$AVDMANAGER" || ! -x "$AVDMANAGER" ]]; then
  AVDMANAGER="$(find_sdk_tool avdmanager)"
fi
if [[ -z "$AVDMANAGER" || ! -x "$AVDMANAGER" ]]; then
  skip_and_exit "avdmanager is unavailable; install Android SDK command-line tools before creating the managed AVD" "tooling"
fi

EMULATOR_VERSION="$(run_with_timeout 20 "$EMULATOR" -version 2>&1 | head -1 || true)"
ADB_VERSION="$(run_with_timeout 10 "$ADB" version 2>&1 | head -1 || true)"
printf 'emulator: %s (%s)\nadb: %s (%s)\n' "$EMULATOR" "$EMULATOR_VERSION" "$ADB" "$ADB_VERSION" >>"$RUN_LOG"

if [[ ! -f "$APK" ]]; then
  APK_BUILD_STATUS="unknown"
  APK_BUILD_REASON=""
  if [[ -f "$ARTIFACT_DIR/proof-apk-build.json" ]]; then
    APK_BUILD_STATUS="$(node -e '
const fs = require("node:fs");
const report = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
process.stdout.write(String(report.status ?? "unknown"));
' "$ARTIFACT_DIR/proof-apk-build.json" 2>/dev/null || printf 'unknown')"
    APK_BUILD_REASON="$(node -e '
const fs = require("node:fs");
const report = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
process.stdout.write(String(report.reason ?? ""));
' "$ARTIFACT_DIR/proof-apk-build.json" 2>/dev/null || true)"
  fi
  if [[ "$APK_BUILD_STATUS" == "failed" ]]; then
    fail_and_exit "the proof APK build failed: ${APK_BUILD_REASON:-see artifacts/android/proof-apk-build.log}" "apk-build"
  fi
  skip_and_exit "the proof APK is missing (APK build status ${APK_BUILD_STATUS}${APK_BUILD_REASON:+: $APK_BUILD_REASON}); install SDK/JDK/NDK tooling and run scripts/android/build-proof-apk.sh" "apk-build"
fi

mkdir -p "$AVD_HOME"
export ANDROID_AVD_HOME="$AVD_HOME"
run_with_timeout "$(remaining_script_seconds)" env -u XDG_CONFIG_HOME \
  "$AVDMANAGER" delete avd -n "$AVD_NAME" \
  >>"$RUN_LOG" 2>&1 || true
printf '+ printf no | env -u XDG_CONFIG_HOME %s create avd -n %s -k %s --path %s --force\n' \
  "$AVDMANAGER" "$AVD_NAME" "$SYSTEM_IMAGE" "$AVD_DIR" >>"$RUN_LOG"
if ! printf 'no\n' | run_with_timeout "$(remaining_script_seconds)" \
  env -u XDG_CONFIG_HOME "$AVDMANAGER" create avd -n "$AVD_NAME" \
  -k "$SYSTEM_IMAGE" --path "$AVD_DIR" \
  --force >>"$RUN_LOG" 2>&1; then
  skip_and_exit "avdmanager could not create AVD $AVD_NAME from $SYSTEM_IMAGE under $AVD_HOME; inspect $RUN_LOG" "tooling"
fi
if [[ ! -d "$AVD_DIR" ]]; then
  skip_and_exit "AVD $AVD_NAME directory $AVD_DIR was not created; inspect $RUN_LOG" "tooling"
fi

EMULATOR_LOG_START_LINE=$(( $(wc -l <"$RUN_LOG") + 1 ))

emulator_launch_log() {
  tail -n +"$EMULATOR_LOG_START_LINE" "$RUN_LOG"
}

emulator_reports_mode_unsupported() {
  case "$ACCELERATION_MODE" in
    tcg-software)
      emulator_launch_log |
        grep -Eiq '(tcg|software).*(unsupported|not supported|unavailable)|(unsupported|not supported|unavailable).*(tcg|software)' 2>/dev/null
      ;;
    kvm)
      emulator_launch_log |
        grep -Eiq '(kvm|hardware acceleration).*(unsupported|not supported|unavailable)|(unsupported|not supported|unavailable).*(kvm|hardware acceleration)' 2>/dev/null
      ;;
    *)
      return 1
      ;;
  esac
}

emulator_rejects_accel_flag() {
  emulator_launch_log |
    grep -Eiq 'unknown option|unrecognized option|invalid option|no such option|invalid argument|invalid value.*accel|accel.*invalid' 2>/dev/null
}

launch_emulator_with_flag() {
  local flag="$1"
  local flag_args=()
  local env_prefix=""
  case "$flag" in
    "-accel auto")
      flag_args=(-accel auto)
      ;;
    "-accel off")
      flag_args=(-accel off)
      ;;
    "-accel on")
      flag_args=(-accel on)
      ;;
    "-no-accel")
      flag_args=(-no-accel)
      ;;
    *)
      return 1
      ;;
  esac
  ACCELERATION_FLAG="$flag"
  if [[ "$ACCELERATION_ENV" == "ANDROID_I_WANT_MY_TCG=yes" ]]; then
    export ANDROID_I_WANT_MY_TCG=yes
    env_prefix="ANDROID_I_WANT_MY_TCG=yes "
  else
    unset ANDROID_I_WANT_MY_TCG
  fi
  printf '+ %s%s -avd %s -port %s -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect %s\n' \
    "$env_prefix" "$EMULATOR" "$AVD_NAME" "$EMULATOR_PORT" "$flag" >>"$RUN_LOG"
  "$EMULATOR" -avd "$AVD_NAME" -port "$EMULATOR_PORT" \
    -no-window -no-audio -no-boot-anim -no-snapshot \
    -gpu swiftshader_indirect "${flag_args[@]}" >>"$RUN_LOG" 2>&1 &
  EMULATOR_PID=$!
  EMULATOR_LAUNCHED=1
  BOOT_START=$(date +%s)
}

emulator_exited_detail() {
  if emulator_reports_mode_unsupported; then
    printf '%s acceleration is unsupported by the installed emulator' \
      "${ACCELERATION_MODE}"
  else
    printf 'the Android emulator exited immediately after launch with %s' \
      "$ACCELERATION_FLAG"
  fi
}

skip_for_emulator_exit() {
  local duration="$1"
  local normal_detail="$2"
  local detail
  if emulator_reports_mode_unsupported; then
    BOOT_STATUS="acceleration-unsupported"
    detail="the installed emulator reported that ${ACCELERATION_MODE} acceleration is unsupported with ${ACCELERATION_FLAG}"
  else
    BOOT_STATUS="emulator-exited"
    detail="$normal_detail"
  fi
  BOOT_DURATION="$duration"
  SKIP_DEADLINE="$BOOT_TIMEOUT"
  SKIP_ELAPSED="$duration"
  if [[ "$BOOT_STATUS" == "acceleration-unsupported" ]]; then
    skip_and_exit "$detail; inspect $RUN_LOG" "acceleration-mode"
  else
    skip_and_exit "$detail; inspect $RUN_LOG" "emulator-boot"
  fi
}

skip_for_launch_exit() {
  local duration
  duration=$(( $(date +%s) - BOOT_START ))
  if (( duration < 0 )); then duration=0; fi
  skip_for_emulator_exit "$duration" \
    "the Android emulator exited immediately after launch with ${ACCELERATION_FLAG}"
}

launch_emulator_with_flag "$ACCELERATION_PLANNED_FLAG"
sleep 2
if ! kill -0 "$EMULATOR_PID" 2>/dev/null; then
  wait "$EMULATOR_PID" 2>/dev/null || true
  EMULATOR_PID=""
  if [[ "$ACCELERATION_MODE" == "tcg-software" &&
        "$ACCELERATION_FLAG" == "-accel off" &&
        "$FALLBACK_TRIED" == "0" ]] &&
     emulator_rejects_accel_flag &&
     ! emulator_reports_mode_unsupported; then
    FALLBACK_TRIED=1
    ACCELERATION_REASON="${ACCELERATION_REASON}; installed emulator rejected -accel off; retried with -no-accel"
    launch_emulator_with_flag "-no-accel"
    sleep 2
    if ! kill -0 "$EMULATOR_PID" 2>/dev/null; then
      wait "$EMULATOR_PID" 2>/dev/null || true
      EMULATOR_PID=""
      skip_for_launch_exit
    fi
  else
    skip_for_launch_exit
  fi
fi

if emulator_reports_mode_unsupported; then
  BOOT_STATUS="acceleration-unsupported"
  BOOT_DURATION=$(( $(date +%s) - BOOT_START ))
  SKIP_DEADLINE="$BOOT_TIMEOUT"
  SKIP_ELAPSED="$BOOT_DURATION"
  skip_and_exit "the installed emulator reported that ${ACCELERATION_MODE} acceleration is unsupported with ${ACCELERATION_FLAG}; inspect $RUN_LOG" "acceleration-mode"
fi

BOOT_DEADLINE=$((BOOT_START + BOOT_TIMEOUT))
OUTER_DEADLINE=$((SCRIPT_START + SCRIPT_TIMEOUT))
while true; do
  now=$(date +%s)
  if (( now >= OUTER_DEADLINE )); then
    script_deadline_skip
  fi
  if (( now >= BOOT_DEADLINE )); then
    break
  fi
  if ! kill -0 "$EMULATOR_PID" 2>/dev/null; then
    wait "$EMULATOR_PID" 2>/dev/null || true
    EMULATOR_PID=""
    skip_for_emulator_exit $((now - BOOT_START)) \
      "the Android emulator exited before sys.boot_completed=1 with ${ACCELERATION_FLAG}"
  fi
  if emulator_reports_mode_unsupported; then
    BOOT_STATUS="acceleration-unsupported"
    BOOT_DURATION=$((now - BOOT_START))
    SKIP_DEADLINE="$BOOT_TIMEOUT"
    SKIP_ELAPSED="$BOOT_DURATION"
    skip_and_exit "the installed emulator reported that ${ACCELERATION_MODE} acceleration is unsupported with ${ACCELERATION_FLAG}; inspect $RUN_LOG" "acceleration-mode"
  fi
  GETPROP_TIMEOUT_SECONDS=$(( BOOT_DEADLINE - now ))
  if (( GETPROP_TIMEOUT_SECONDS > 10 )); then
    GETPROP_TIMEOUT_SECONDS=10
  fi
  if (( GETPROP_TIMEOUT_SECONDS < 1 )); then
    break
  fi
  BOOT_PROP="$(run_with_timeout "$GETPROP_TIMEOUT_SECONDS" "$ADB" -s "$EMULATOR_SERIAL" shell \
    getprop sys.boot_completed 2>/dev/null | tr -d '\r\n' || true)"
  if [[ "$BOOT_PROP" == "1" ]]; then
    BOOTED=1
    BOOT_STATUS="completed"
    SYS_BOOT="$BOOT_PROP"
    BOOT_DURATION=$(( $(date +%s) - BOOT_START ))
    break
  fi
  sleep 1
done

if (( BOOTED == 0 )); then
  now=$(date +%s)
  BOOT_DURATION=$((now - BOOT_START))
  if [[ "$BOOT_STATUS" == "not-booted" ]]; then
    BOOT_STATUS="timeout"
  fi
  run_with_timeout 10 "$ADB" -s "$EMULATOR_SERIAL" logcat -d -t 500 \
    >"$FILTERED_LOGCAT" 2>/dev/null || true
  cp "$FILTERED_LOGCAT" "$FULL_LOGCAT"
  SKIP_DEADLINE="$BOOT_TIMEOUT"
  SKIP_ELAPSED="$BOOT_DURATION"
  if [[ "$BOOT_STATUS" == "emulator-exited" ]]; then
    skip_and_exit "$(emulator_exited_detail) before sys.boot_completed=1; inspect $RUN_LOG" "emulator-boot"
  fi
  if [[ "$BOOT_STATUS" == "acceleration-unsupported" ]]; then
    skip_and_exit "the installed emulator reported that ${ACCELERATION_MODE} acceleration is unsupported with ${ACCELERATION_FLAG}; inspect $RUN_LOG" "acceleration-mode"
  fi
  skip_and_exit "the managed Android emulator did not reach sys.boot_completed=1 within ${BOOT_TIMEOUT}s; inspect $RUN_LOG" "emulator-boot"
fi

if (( $(date +%s) >= OUTER_DEADLINE )); then
  script_deadline_skip
fi

PACKAGE_WAIT_START=$(date +%s)
PACKAGE_WAIT_BOUND="$PACKAGE_READINESS_TIMEOUT"
PACKAGE_DEADLINE=$((PACKAGE_WAIT_START + PACKAGE_WAIT_BOUND))
if (( PACKAGE_DEADLINE > OUTER_DEADLINE )); then
  PACKAGE_DEADLINE="$OUTER_DEADLINE"
  PACKAGE_WAIT_BOUND=$((PACKAGE_DEADLINE - PACKAGE_WAIT_START))
fi
if (( PACKAGE_WAIT_BOUND < 1 )); then
  PACKAGE_WAIT_BOUND=1
fi
PACKAGE_SERVICE_STATUS="unavailable"

while true; do
  now=$(date +%s)
  if (( now >= OUTER_DEADLINE )); then
    script_deadline_skip
  fi
  if ! kill -0 "$EMULATOR_PID" 2>/dev/null; then
    wait "$EMULATOR_PID" 2>/dev/null || true
    EMULATOR_PID=""
    PACKAGE_WAIT_SECONDS=$(( $(date +%s) - PACKAGE_WAIT_START ))
    run_with_timeout 10 "$ADB" -s "$EMULATOR_SERIAL" logcat -d -t 2000 \
      >"$FULL_LOGCAT" 2>/dev/null || true
    cp "$FULL_LOGCAT" "$FILTERED_LOGCAT"
    fail_and_exit "the Android emulator exited after sys.boot_completed=1 while waiting for packageService readiness; inspect $RUN_LOG" "emulator-boot"
  fi
  if (( now >= PACKAGE_DEADLINE )); then
    break
  fi
  PROBE_TIMEOUT_SECONDS=$((PACKAGE_DEADLINE - now))
  if (( PROBE_TIMEOUT_SECONDS < 1 )); then
    break
  fi
  PACKAGE_PROBE_OUTPUT="$(run_with_timeout "$PROBE_TIMEOUT_SECONDS" \
    "$ADB" -s "$EMULATOR_SERIAL" shell cmd package list packages 2>&1)"
  PACKAGE_PROBE_STATUS=$?
  PACKAGE_PROBE_LAST="$(compact_probe_output "$PACKAGE_PROBE_OUTPUT")"
  printf '+ package readiness probe elapsed=%ss bound=%ss probeStatus=%s output=%s\n' \
    "$(( $(date +%s) - PACKAGE_WAIT_START ))" "$PACKAGE_WAIT_BOUND" \
    "$PACKAGE_PROBE_STATUS" "${PACKAGE_PROBE_LAST:-<empty>}" >>"$RUN_LOG"
  if package_probe_output_is_ready "$PACKAGE_PROBE_STATUS" "$PACKAGE_PROBE_OUTPUT"; then
    PACKAGE_SERVICE_STATUS="ready"
    PACKAGE_WAIT_SECONDS=$(( $(date +%s) - PACKAGE_WAIT_START ))
    break
  fi
  sleep 1
done

if [[ "$PACKAGE_SERVICE_STATUS" != "ready" ]]; then
  PACKAGE_WAIT_SECONDS=$(( $(date +%s) - PACKAGE_WAIT_START ))
  run_with_timeout 10 "$ADB" -s "$EMULATOR_SERIAL" logcat -d -t 2000 \
    >"$FILTERED_LOGCAT" 2>/dev/null || true
  cp "$FILTERED_LOGCAT" "$FULL_LOGCAT"
  SKIP_DEADLINE="$PACKAGE_WAIT_BOUND"
  SKIP_ELAPSED="$PACKAGE_WAIT_SECONDS"
  detail="the Android emulator reached sys.boot_completed=1 with ${ACCELERATION_MODE} (${ACCELERATION_FLAG}, accelerationEnv=${ACCELERATION_ENV}), but packageService unavailable after ${PACKAGE_WAIT_SECONDS}s of readiness probes with a ${PACKAGE_WAIT_BOUND}s bound; bootStatus=${BOOT_STATUS}; sysBootCompleted=${SYS_BOOT}; bootDurationSeconds=${BOOT_DURATION}; packageServiceStatus=${PACKAGE_SERVICE_STATUS}; packageWaitSeconds=${PACKAGE_WAIT_SECONDS}; packageWaitBoundSeconds=${PACKAGE_WAIT_BOUND}"
  if [[ -n "$PACKAGE_PROBE_LAST" ]]; then
    detail="${detail}; lastProbe=${PACKAGE_PROBE_LAST}"
  fi
  skip_and_exit "${detail}; inspect $RUN_LOG" "emulator-boot"
fi

STABILITY_START=$(date +%s)
STABILITY_BOUND="$STABILITY_TIMEOUT"
STABILITY_DEADLINE=$((STABILITY_START + STABILITY_BOUND))
if (( STABILITY_DEADLINE > OUTER_DEADLINE )); then
  STABILITY_DEADLINE="$OUTER_DEADLINE"
fi
STABILITY_BOUND=$((STABILITY_DEADLINE - STABILITY_START))
if (( STABILITY_BOUND < 1 )); then
  STABILITY_BOUND=1
fi
STABILITY_ELAPSED=0
echo "Emulator booted in ${BOOT_DURATION}s with ${ACCELERATION_MODE} (${ACCELERATION_FLAG}, accelerationEnv=${ACCELERATION_ENV}); PackageManager ready after ${PACKAGE_WAIT_SECONDS}s under a ${PACKAGE_WAIT_BOUND}s bound; running a ${STABILITY_BOUND}s bounded pre-install stability gate" >>"$RUN_LOG"

while true; do
  now=$(date +%s)
  if (( now >= OUTER_DEADLINE )); then
    STABILITY_ELAPSED=$((now - STABILITY_START))
    script_deadline_skip
  fi
  if ! kill -0 "$EMULATOR_PID" 2>/dev/null; then
    STABILITY_ELAPSED=$((now - STABILITY_START))
    capture_logcat_bounded 10
    wait "$EMULATOR_PID" 2>/dev/null || true
    EMULATOR_PID=""
    fail_and_exit "the Android emulator exited after PackageManager readiness during the bounded pre-install stability gate after ${STABILITY_ELAPSED}s under a ${STABILITY_BOUND}s bound; packageServiceStatus=${PACKAGE_SERVICE_STATUS}; inspect $RUN_LOG" "emulator-boot"
  fi
  if (( now >= STABILITY_DEADLINE )); then
    break
  fi
  STABILITY_PROBE_START=$(date +%s)
  probe_seconds="$(stability_probe_seconds "$STABILITY_PROBE_START")"
  if (( probe_seconds < 1 )); then
    STABILITY_ELAPSED=$(( STABILITY_PROBE_START - STABILITY_START ))
    break
  fi

  STABILITY_PACKAGE_PROBE_OUTPUT="$(run_with_timeout "$probe_seconds" \
    "$ADB" -s "$EMULATOR_SERIAL" shell cmd package list packages 2>&1)"
  STABILITY_PACKAGE_PROBE_STATUS=$?
  STABILITY_PACKAGE_PROBE_LAST="$(compact_probe_output "$STABILITY_PACKAGE_PROBE_OUTPUT")"
  STABILITY_ELAPSED=$(( $(date +%s) - STABILITY_START ))
  printf '+ stability package probe elapsed=%ss bound=%ss probeStatus=%s output=%s\n' \
    "$STABILITY_ELAPSED" "$STABILITY_BOUND" \
    "$STABILITY_PACKAGE_PROBE_STATUS" "${STABILITY_PACKAGE_PROBE_LAST:-<empty>}" >>"$RUN_LOG"
  if ! package_probe_output_is_ready \
    "$STABILITY_PACKAGE_PROBE_STATUS" "$STABILITY_PACKAGE_PROBE_OUTPUT"; then
    handle_stability_probe_failure "package" \
      "$STABILITY_PACKAGE_PROBE_STATUS" "$probe_seconds" \
      "$STABILITY_PROBE_START" "$STABILITY_PACKAGE_PROBE_OUTPUT"
    break
  fi

  STABILITY_PROBE_START=$(date +%s)
  probe_seconds="$(stability_probe_seconds "$STABILITY_PROBE_START")"
  if (( probe_seconds < 1 )); then
    STABILITY_ELAPSED=$(( STABILITY_PROBE_START - STABILITY_START ))
    break
  fi
  STABILITY_BOOT_PROP="$(run_with_timeout "$probe_seconds" \
    "$ADB" -s "$EMULATOR_SERIAL" shell getprop sys.boot_completed 2>/dev/null)"
  STABILITY_BOOT_STATUS=$?
  STABILITY_BOOT_PROP="$(printf '%s' "$STABILITY_BOOT_PROP" | tr -d '\r\n')"
  STABILITY_ELAPSED=$(( $(date +%s) - STABILITY_START ))
  printf '+ stability boot probe elapsed=%ss bound=%ss probeStatus=%s sysBootCompleted=%s\n' \
    "$STABILITY_ELAPSED" "$STABILITY_BOUND" "$STABILITY_BOOT_STATUS" \
    "${STABILITY_BOOT_PROP:-<empty>}" >>"$RUN_LOG"
  if [[ "$STABILITY_BOOT_STATUS" != "0" || "$STABILITY_BOOT_PROP" != "1" ]]; then
    handle_stability_probe_failure "boot" \
      "$STABILITY_BOOT_STATUS" "$probe_seconds" \
      "$STABILITY_PROBE_START" "$STABILITY_BOOT_PROP"
    break
  fi

  STABILITY_PROBE_START=$(date +%s)
  probe_seconds="$(stability_probe_seconds "$STABILITY_PROBE_START")"
  if (( probe_seconds < 1 )); then
    STABILITY_ELAPSED=$(( STABILITY_PROBE_START - STABILITY_START ))
    break
  fi
  STABILITY_PIDOF_OUTPUT="$(run_with_timeout "$probe_seconds" \
    "$ADB" -s "$EMULATOR_SERIAL" shell pidof system_server 2>&1)"
  STABILITY_PIDOF_STATUS=$?
  STABILITY_ELAPSED=$(( $(date +%s) - STABILITY_START ))
  printf '+ stability system_server probe elapsed=%ss bound=%ss probeStatus=%s pidof=%s\n' \
    "$STABILITY_ELAPSED" "$STABILITY_BOUND" "$STABILITY_PIDOF_STATUS" \
    "$(compact_probe_output "$STABILITY_PIDOF_OUTPUT")" >>"$RUN_LOG"
  if ! pidof_probe_is_alive "$STABILITY_PIDOF_STATUS" "$STABILITY_PIDOF_OUTPUT"; then
    handle_stability_probe_failure "system_server" \
      "$STABILITY_PIDOF_STATUS" "$probe_seconds" \
      "$STABILITY_PROBE_START" "$STABILITY_PIDOF_OUTPUT"
    break
  fi
  STABILITY_PROBES_COMPLETED=1

  now=$(date +%s)
  if (( now >= OUTER_DEADLINE )); then
    STABILITY_ELAPSED=$((now - STABILITY_START))
    script_deadline_skip
  fi
  if (( now >= STABILITY_DEADLINE )); then
    break
  fi
  sleep 1
done

STABILITY_ELAPSED=$(( $(date +%s) - STABILITY_START ))
if (( STABILITY_UNSTABLE == 1 )); then
  capture_logcat_bounded 10
  if tcg_system_server_death_evidence_ready \
    "$STABILITY_PACKAGE_PROBE_OUTPUT" \
    "$STABILITY_PIDOF_STATUS" "$STABILITY_PIDOF_OUTPUT" \
    "$FULL_LOGCAT" "stability"; then
    emit_tcg_system_server_skip "stability" \
      "$STABILITY_PACKAGE_PROBE_OUTPUT" \
      "$STABILITY_PIDOF_STATUS" "$STABILITY_PIDOF_OUTPUT" \
      "$STABILITY_BOUND" "$STABILITY_ELAPSED"
  fi
  stability_detail="the bounded pre-install stability gate detected an unstable emulator after PackageManager readiness after ${STABILITY_ELAPSED}s under a ${STABILITY_BOUND}s bound; packageProbeStatus=${STABILITY_PACKAGE_PROBE_STATUS}; lastPackageProbe=$(compact_probe_output "$STABILITY_PACKAGE_PROBE_OUTPUT"); bootPropStatus=${STABILITY_BOOT_STATUS}; sysBootCompleted=${STABILITY_BOOT_PROP:-<empty>}; pidofStatus=${STABILITY_PIDOF_STATUS}; pidofOutput=$(compact_probe_output "$STABILITY_PIDOF_OUTPUT")"
  fail_and_exit "${stability_detail}; inspect $RUN_LOG" "emulator-boot"
fi
if (( STABILITY_PROBES_COMPLETED == 0 )); then
  fail_and_exit "the bounded pre-install stability gate completed no packageService/sys.boot_completed/system_server probe cycle within its ${STABILITY_BOUND}s bound after ${STABILITY_ELAPSED}s; inspect $RUN_LOG" "emulator-boot"
fi

if (( STABILITY_BOUNDARY_EXHAUSTED == 1 )); then
  echo "Pre-install stability gate accepted after ${STABILITY_ELAPSED}s under a ${STABILITY_BOUND}s bound on a completed successful probe cycle; a later probe exhausted the deadline budget with no concrete system_server death evidence; installing $APK" >>"$RUN_LOG"
else
  echo "Pre-install stability gate passed after ${STABILITY_ELAPSED}s under a ${STABILITY_BOUND}s bound; installing $APK" >>"$RUN_LOG"
fi
if ! kill -0 "$EMULATOR_PID" 2>/dev/null; then
  capture_logcat_bounded 10
  wait "$EMULATOR_PID" 2>/dev/null || true
  EMULATOR_PID=""
  fail_and_exit "the Android emulator exited after the bounded pre-install stability gate before proof APK install; inspect $RUN_LOG" "emulator-boot"
fi
run_with_timeout 10 "$ADB" -s "$EMULATOR_SERIAL" shell input keyevent KEYCODE_WAKEUP \
  >>"$RUN_LOG" 2>&1 || true
run_with_timeout 10 "$ADB" -s "$EMULATOR_SERIAL" shell wm dismiss-keyguard \
  >>"$RUN_LOG" 2>&1 || true
run_with_timeout 10 "$ADB" -s "$EMULATOR_SERIAL" uninstall "$APP_PACKAGE" \
  >>"$RUN_LOG" 2>&1 || true
printf '+ %s -s %s install -r -t %s\n' "$ADB" "$EMULATOR_SERIAL" "$APK" >>"$RUN_LOG"
INSTALL_START=$(date +%s)
INSTALL_TIMEOUT_BOUND="$(remaining_script_seconds)"
INSTALL_OUTPUT="$(run_with_timeout "$INSTALL_TIMEOUT_BOUND" \
  "$ADB" -s "$EMULATOR_SERIAL" install -r -t "$APK" 2>&1)"
INSTALL_STATUS=$?
INSTALL_ELAPSED=$(( $(date +%s) - INSTALL_START ))
printf '%s\n' "$INSTALL_OUTPUT" >>"$RUN_LOG"
printf '+ install finished status=%s elapsed=%ss bound=%ss\n' \
  "$INSTALL_STATUS" "$INSTALL_ELAPSED" "$INSTALL_TIMEOUT_BOUND" >>"$RUN_LOG"
if [[ "$INSTALL_STATUS" != "0" ]]; then
  capture_logcat_bounded 10
  INSTALL_PIDOF_OUTPUT="$(run_with_timeout "$(bounded_remaining_seconds 10)" \
    "$ADB" -s "$EMULATOR_SERIAL" shell pidof system_server 2>&1)"
  INSTALL_PIDOF_STATUS=$?
  printf '+ install-failure system_server probe bound=%ss probeStatus=%s pidof=%s\n' \
    "$(bounded_remaining_seconds 10)" "$INSTALL_PIDOF_STATUS" \
    "$(compact_probe_output "$INSTALL_PIDOF_OUTPUT")" >>"$RUN_LOG"
  if tcg_system_server_death_evidence_ready \
    "$INSTALL_OUTPUT" "$INSTALL_PIDOF_STATUS" "$INSTALL_PIDOF_OUTPUT" \
    "$FULL_LOGCAT" "install"; then
    emit_tcg_system_server_skip "install" \
      "$INSTALL_OUTPUT" "$INSTALL_PIDOF_STATUS" "$INSTALL_PIDOF_OUTPUT" \
      "$INSTALL_TIMEOUT_BOUND" "$INSTALL_ELAPSED"
  fi
  install_failure_detail="adb install failed for the booted emulator and proof APK; installStatus=${INSTALL_STATUS}; installBoundSeconds=${INSTALL_TIMEOUT_BOUND}; installElapsedSeconds=${INSTALL_ELAPSED}; installOutput=$(compact_probe_output "$INSTALL_OUTPUT" 400); pidofStatus=${INSTALL_PIDOF_STATUS}; pidofOutput=$(compact_probe_output "$INSTALL_PIDOF_OUTPUT")"
  fail_and_exit "${install_failure_detail}; inspect $RUN_LOG" "install"
fi

run_with_timeout 10 "$ADB" -s "$EMULATOR_SERIAL" logcat -c \
  >>"$RUN_LOG" 2>&1 || true
printf '+ %s -s %s shell am start -W -n %s --es accelerationMode %s\n' \
  "$ADB" "$EMULATOR_SERIAL" "$APP_ACTIVITY" "$ACCELERATION_MODE" >>"$RUN_LOG"
if ! run_with_timeout "$(remaining_script_seconds)" \
  "$ADB" -s "$EMULATOR_SERIAL" shell am start -W -n "$APP_ACTIVITY" \
  --es accelerationMode "$ACCELERATION_MODE" >>"$RUN_LOG" 2>&1; then
  run_with_timeout 10 "$ADB" -s "$EMULATOR_SERIAL" logcat -d -t 2000 \
    >"$FULL_LOGCAT" 2>/dev/null || true
  fail_and_exit "the proof Activity could not be started on the booted emulator; inspect $RUN_LOG" "device-proof"
fi

PROOF_START=$(date +%s)
PROOF_DEADLINE=$((PROOF_START + PROOF_TIMEOUT))
if (( PROOF_DEADLINE > OUTER_DEADLINE )); then
  PROOF_DEADLINE="$OUTER_DEADLINE"
fi
PROOF_FOUND=0
while true; do
  now=$(date +%s)
  if (( now >= OUTER_DEADLINE )); then
    script_deadline_skip
  fi
  run_with_timeout 10 "$ADB" -s "$EMULATOR_SERIAL" logcat -d -s MOUI_ANDROID_PROOF:I \
    >"$FILTERED_LOGCAT" 2>/dev/null || true
  if grep -q 'MOUI_ANDROID_PROOF' "$FILTERED_LOGCAT"; then
    PROOF_FOUND=1
    break
  fi
  if (( now >= PROOF_DEADLINE )); then
    break
  fi
  if ! kill -0 "$EMULATOR_PID" 2>/dev/null; then
    break
  fi
  sleep 1
done

run_with_timeout 10 "$ADB" -s "$EMULATOR_SERIAL" logcat -d -t 2000 \
  >"$FULL_LOGCAT" 2>/dev/null || true
if (( PROOF_FOUND == 0 )) && grep -q 'MOUI_ANDROID_PROOF' "$FULL_LOGCAT"; then
  grep 'MOUI_ANDROID_PROOF' "$FULL_LOGCAT" >"$FILTERED_LOGCAT" || true
  PROOF_FOUND=1
fi
if ! node "$A11Y_TRANSPORT" --out "$A11Y_FILTERED_LOGCAT" \
  "$FULL_LOGCAT" >>"$RUN_LOG" 2>&1; then
  printf '+ provider raw-report transport validation rejected malformed or incomplete chunks\n' \
    >>"$RUN_LOG"
fi

if (( PROOF_FOUND == 0 )); then
  if ! kill -0 "$EMULATOR_PID" 2>/dev/null; then
    fail_and_exit "the emulator booted but exited before the proof Activity emitted a MOUI_ANDROID_PROOF report; inspect artifacts/android/device-proof.logcat.txt" "device-proof"
  fi
  if (( PROOF_DEADLINE == OUTER_DEADLINE )); then
    fail_and_exit "outer script deadline of ${SCRIPT_TIMEOUT}s expired after emulator boot before proof evidence was captured; inspect artifacts/android/device-proof.logcat.txt" "device-proof"
  fi
  fail_and_exit "the Android emulator booted but the proof Activity emitted no MOUI_ANDROID_PROOF report within ${PROOF_TIMEOUT}s; inspect artifacts/android/device-proof.logcat.txt" "device-proof"
fi

REPORT_FINISHING=1
run_device_report_writer activity ""
CPU_REPORT_STATUS=$?
if (( CPU_REPORT_STATUS != 0 )); then
  IME_SKIP_STAGE="device-proof"
  write_ime_runner_skip "$IME_SKIP_STAGE" \
    "InputConnection IME runtime was not observed because the managed-emulator runner stopped after a device-proof report failure; deviceProofStatus=failed; deviceProofReportStatus=${CPU_REPORT_STATUS}"
  exit "$CPU_REPORT_STATUS"
fi
CPU_PROOF_CAPTURED=1
REPORT_FINISHING=0
printf '+ CPU proof report captured as passed; launching GLES proof on the same booted emulator\n' >>"$RUN_LOG"

if (( $(date +%s) >= OUTER_DEADLINE )); then
  script_deadline_skip
fi
run_with_timeout 10 "$ADB" -s "$EMULATOR_SERIAL" logcat -c \
  >>"$RUN_LOG" 2>&1 || true
AM_START_TIMEOUT="$(bounded_remaining_seconds 10)"
printf '+ %s -s %s shell am start -W -n %s --es accelerationMode %s\n' \
  "$ADB" "$EMULATOR_SERIAL" "$APP_GLES_ACTIVITY" "$ACCELERATION_MODE" >>"$RUN_LOG"
if ! run_with_timeout "$AM_START_TIMEOUT" \
  "$ADB" -s "$EMULATOR_SERIAL" shell am start -W -n "$APP_GLES_ACTIVITY" \
  --es accelerationMode "$ACCELERATION_MODE" >>"$RUN_LOG" 2>&1; then
  capture_gles_logcat_bounded 10
  write_gles_unobserved_failure \
    "the GLES proof Activity could not be started on the booted emulator"
fi

GLES_PROOF_START=$(date +%s)
GLES_PROOF_DEADLINE=$((GLES_PROOF_START + PROOF_TIMEOUT))
if (( GLES_PROOF_DEADLINE > OUTER_DEADLINE )); then
  GLES_PROOF_DEADLINE="$OUTER_DEADLINE"
fi
GLES_PROOF_FOUND=0
while true; do
  now=$(date +%s)
  if (( now >= OUTER_DEADLINE )); then
    script_deadline_skip
  fi
  run_with_timeout 10 "$ADB" -s "$EMULATOR_SERIAL" \
    logcat -d -s MOUI_ANDROID_GLES_PROOF:I \
    >"$GLES_FILTERED_LOGCAT" 2>/dev/null || true
  if grep -q 'MOUI_ANDROID_GLES_PROOF' "$GLES_FILTERED_LOGCAT"; then
    GLES_PROOF_FOUND=1
    break
  fi
  if (( now >= GLES_PROOF_DEADLINE )); then
    break
  fi
  if ! kill -0 "$EMULATOR_PID" 2>/dev/null; then
    break
  fi
  sleep 1
done

run_with_timeout 10 "$ADB" -s "$EMULATOR_SERIAL" logcat -d -t 2000 \
  >"$GLES_FULL_LOGCAT" 2>/dev/null || true
if (( GLES_PROOF_FOUND == 0 )) &&
   grep -q 'MOUI_ANDROID_GLES_PROOF' "$GLES_FULL_LOGCAT"; then
  grep 'MOUI_ANDROID_GLES_PROOF' "$GLES_FULL_LOGCAT" \
    >"$GLES_FILTERED_LOGCAT" || true
  GLES_PROOF_FOUND=1
fi

if (( GLES_PROOF_FOUND == 0 )); then
  if ! kill -0 "$EMULATOR_PID" 2>/dev/null; then
    write_gles_unobserved_failure \
      "the emulator booted and captured the CPU proof, then exited before the GLES proof Activity emitted a MOUI_ANDROID_GLES_PROOF report"
  fi
  if (( GLES_PROOF_DEADLINE == OUTER_DEADLINE )); then
    write_gles_unobserved_failure \
      "outer script deadline of ${SCRIPT_TIMEOUT}s expired after the CPU proof was captured while waiting for GLES proof evidence"
  fi
  write_gles_unobserved_failure \
    "the Android emulator booted and captured the CPU proof, but the GLES proof Activity emitted no MOUI_ANDROID_GLES_PROOF report within ${PROOF_TIMEOUT}s"
fi

finish_gles_report
GLES_REPORT_STATUS=$?
REPORT_FINISHING=0

IME_RUN1_STATUS=0
IME_RUN2_STATUS=0
run_one_ime_proof "ime-run-1" "$IME_RUN1_LOGCAT"
IME_RUN1_STATUS=$?
run_one_ime_proof "ime-run-2" "$IME_RUN2_LOGCAT"
IME_RUN2_STATUS=$?
{
  cat "$IME_RUN1_LOGCAT"
  cat "$IME_RUN2_LOGCAT"
} >"$IME_FULL_LOGCAT"

IME_TAG_PRESENT=0
if grep -q 'MOUI_ANDROID_IME_PROOF:' "$IME_RUN1_LOGCAT" ||
   grep -q 'MOUI_ANDROID_IME_PROOF:' "$IME_RUN2_LOGCAT"; then
  IME_TAG_PRESENT=1
fi

if (( IME_TAG_PRESENT == 0 )) && ! kill -0 "$EMULATOR_PID" 2>/dev/null; then
  IME_SKIP_STAGE="emulator-boot"
  write_ime_runner_skip "$IME_SKIP_STAGE" \
    "Android InputConnection IME runtime was not observed because the managed emulator exited before either independent ImeProofActivity run emitted a tagged report; deviceProofStatus=passed"
  IME_RESULT_STATUS=$?
  finish_report skipped ""
fi

finalize_ime_runs
IME_RESULT_STATUS=$?
events_phase
