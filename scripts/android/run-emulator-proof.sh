#!/usr/bin/env bash
# Managed Android emulator proof runner.
#
# Installs the required emulator package and x86_64 system image when possible,
# creates a fresh headless AVD, boots it with SwiftShader software GPU, installs
# the proof APK, runs its Activity, captures the MOUI_ANDROID_PROOF logcat line,
# and writes artifacts/android/device-proof.json.
#
# Missing KVM, missing/installable SDK packages, or a boot timeout produce an
# explicit skipped report and exit 0. A booted emulator whose app, presentation,
# checksum, PixelCopy readback, or android.text evidence fails produces a failed
# report and a nonzero exit.

set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ARTIFACT_DIR="$ROOT/artifacts/android"
REPORT="$ARTIFACT_DIR/device-proof.json"
RUN_LOG="$ARTIFACT_DIR/device-proof-runner.log"
FILTERED_LOGCAT="$ARTIFACT_DIR/device-proof.logcat-filtered.txt"
FULL_LOGCAT="$ARTIFACT_DIR/device-proof.logcat.txt"
REPORT_WRITER="$ROOT/scripts/android/write-device-proof.mjs"
APK="$ARTIFACT_DIR/proof-apk/MoUISunAndroidProof.apk"

APP_PACKAGE="com.moui.sun.proof"
APP_ACTIVITY="$APP_PACKAGE/.DeviceProofActivity"

AVD_NAME="${ANDROID_AVD_NAME:-moui-sun-proof-api35}"
EMULATOR_API="${ANDROID_EMULATOR_API:-35}"
EMULATOR_ABI="${ANDROID_EMULATOR_ABI:-x86_64}"
SYSTEM_IMAGE="${ANDROID_EMULATOR_SYSTEM_IMAGE:-system-images;android-$EMULATOR_API;google_apis;x86_64}"
EMULATOR_PORT="${ANDROID_EMULATOR_PORT:-5554}"
EMULATOR_SERIAL="emulator-$EMULATOR_PORT"
BOOT_TIMEOUT="${ANDROID_BOOT_TIMEOUT:-180}"
PROOF_TIMEOUT="${ANDROID_PROOF_TIMEOUT:-90}"

mkdir -p "$ARTIFACT_DIR"
: >"$RUN_LOG"
: >"$FILTERED_LOGCAT"
: >"$FULL_LOGCAT"

SDK_ROOT=""
SDKMANAGER=""
AVDMANAGER=""
EMULATOR=""
ADB=""
EMULATOR_PID=""
BOOT_STATUS="not-booted"
BOOT_DURATION=""
SYS_BOOT=""
EMULATOR_VERSION=""
ADB_VERSION=""

json_string() {
  local value="$1"
  value="${value//\\/\\\\}"
  value="${value//\"/\\\"}"
  value="${value//$'\n'/ }"
  value="${value//$'\r'/ }"
  printf '"%s"' "$value"
}

write_minimal_report() {
  local status="$1"
  local reason="$2"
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
    printf '  "bootDurationSeconds": null,\n'
    printf '  "sysBootCompleted": null,\n'
    printf '  "emulatorVersion": null,\n'
    printf '  "adbVersion": null,\n'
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
    printf '  "evidenceBoundary": "emulator-route-level-not-physical-device-L3",\n'
    printf '  "reason": %s\n' "$(json_string "$reason")"
    printf '}\n'
  } >"$REPORT"
}

run_with_timeout() {
  local seconds="$1"
  shift
  if command -v timeout >/dev/null 2>&1; then
    timeout "$seconds" "$@"
  else
    "$@"
  fi
}

cleanup() {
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
}
trap cleanup EXIT

finish_report() {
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
  MOUI_ACTIVITY_LOG="$FILTERED_LOGCAT" \
  node "$REPORT_WRITER" "$REPORT"
  local status=$?
  exit "$status"
}

skip_and_exit() {
  local reason="$1"
  finish_report skipped "$reason"
}

fail_and_exit() {
  local reason="$1"
  finish_report failed "$reason"
}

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

if ! command -v node >/dev/null 2>&1; then
  write_minimal_report "skipped" "SKIP: Node.js is unavailable; the device-proof report writer requires Node.js"
  echo "SKIP: Node.js is unavailable; see artifacts/android/device-proof.json" >&2
  exit 0
fi

SDK_ROOT="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
if [[ -z "$SDK_ROOT" && -d /usr/local/lib/android/sdk ]]; then
  SDK_ROOT="/usr/local/lib/android/sdk"
fi
if [[ -z "$SDK_ROOT" || ! -d "$SDK_ROOT" ]]; then
  skip_and_exit "ANDROID_HOME/ANDROID_SDK_ROOT is unset and no Android SDK root exists at /usr/local/lib/android/sdk"
fi
export ANDROID_HOME="$SDK_ROOT"
export ANDROID_SDK_ROOT="$SDK_ROOT"

if [[ ! -e /dev/kvm ]]; then
  skip_and_exit "/dev/kvm is absent; managed Android emulator hardware acceleration is unavailable on this host"
fi
if [[ ! -r /dev/kvm || ! -w /dev/kvm ]]; then
  skip_and_exit "/dev/kvm exists but is not readable/writable by $(id -un); KVM acceleration is unavailable to this host user"
fi

SDKMANAGER="$(find_sdk_tool sdkmanager)"
AVDMANAGER="$(find_sdk_tool avdmanager)"

install_sdk_package() {
  local package="$1"
  local label="$2"
  if [[ -z "$SDKMANAGER" || ! -x "$SDKMANAGER" ]]; then
    printf 'cannot install %s: sdkmanager is unavailable\n' "$label" >>"$RUN_LOG"
    return 1
  fi
  yes | "$SDKMANAGER" --licenses >>"$RUN_LOG" 2>&1 || true
  printf '+ %s --install %s\n' "$SDKMANAGER" "$package" >>"$RUN_LOG"
  if ! run_with_timeout 900 "$SDKMANAGER" --install "$package" \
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
    skip_and_exit "the Android emulator package could not be installed under $SDK_ROOT; inspect $RUN_LOG"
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
    skip_and_exit "Android adb/platform-tools could not be installed under $SDK_ROOT; inspect $RUN_LOG"
  fi
  ADB="$SDK_ROOT/platform-tools/adb"
fi

IMAGE_PATH="${SYSTEM_IMAGE//;/\//}"
IMAGE_DIR="$SDK_ROOT/$IMAGE_PATH"
if [[ ! -d "$IMAGE_DIR" ]]; then
  if ! install_sdk_package "$SYSTEM_IMAGE" "system image $SYSTEM_IMAGE" ||
     [[ ! -d "$IMAGE_DIR" ]]; then
    skip_and_exit "the Android system image package $SYSTEM_IMAGE could not be installed under $SDK_ROOT; inspect $RUN_LOG"
  fi
fi

if [[ -z "$AVDMANAGER" || ! -x "$AVDMANAGER" ]]; then
  AVDMANAGER="$(find_sdk_tool avdmanager)"
fi
if [[ -z "$AVDMANAGER" || ! -x "$AVDMANAGER" ]]; then
  skip_and_exit "avdmanager is unavailable; install Android SDK command-line tools before creating the managed AVD"
fi

EMULATOR_VERSION="$("$EMULATOR" -version 2>&1 | head -1 || true)"
ADB_VERSION="$("$ADB" version 2>&1 | head -1 || true)"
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
    fail_and_exit "the proof APK build failed: ${APK_BUILD_REASON:-see artifacts/android/proof-apk-build.log}"
  fi
  skip_and_exit "the proof APK is missing (APK build status ${APK_BUILD_STATUS}${APK_BUILD_REASON:+: $APK_BUILD_REASON}); install SDK/JDK/NDK tooling and run scripts/android/build-proof-apk.sh"
fi

mkdir -p "$HOME/.android/avd"
run_logged "$AVDMANAGER" delete avd -n "$AVD_NAME" || true
printf '+ printf no | %s create avd -n %s -k %s --force\n' "$AVDMANAGER" "$AVD_NAME" "$SYSTEM_IMAGE" >>"$RUN_LOG"
if ! printf 'no\n' | "$AVDMANAGER" create avd -n "$AVD_NAME" -k "$SYSTEM_IMAGE" \
  --force >>"$RUN_LOG" 2>&1; then
  skip_and_exit "avdmanager could not create AVD $AVD_NAME from $SYSTEM_IMAGE; inspect $RUN_LOG"
fi
if [[ ! -d "$HOME/.android/avd/$AVD_NAME.avd" ]]; then
  skip_and_exit "AVD $AVD_NAME was not created under $HOME/.android/avd; inspect $RUN_LOG"
fi

printf '+ %s -avd %s -port %s -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -accel auto\n' \
  "$EMULATOR" "$AVD_NAME" "$EMULATOR_PORT" >>"$RUN_LOG"
"$EMULATOR" -avd "$AVD_NAME" -port "$EMULATOR_PORT" \
  -no-window -no-audio -no-boot-anim -no-snapshot \
  -gpu swiftshader_indirect -accel auto >>"$RUN_LOG" 2>&1 &
EMULATOR_PID=$!

sleep 1
if ! kill -0 "$EMULATOR_PID" 2>/dev/null; then
  BOOT_STATUS="emulator-exited"
  skip_and_exit "the Android emulator exited immediately after launch; inspect $RUN_LOG"
fi

BOOT_START=$(date +%s)
BOOTED=0
DEADLINE=$((SECONDS + BOOT_TIMEOUT))
while (( SECONDS < DEADLINE )); do
  if ! kill -0 "$EMULATOR_PID" 2>/dev/null; then
    BOOT_STATUS="emulator-exited"
    break
  fi
  BOOT_PROP="$(run_with_timeout 10 "$ADB" -s "$EMULATOR_SERIAL" shell \
    getprop sys.boot_completed 2>/dev/null | tr -d '\r\n' || true)"
  if [[ "$BOOT_PROP" == "1" ]]; then
    BOOTED=1
    BOOT_STATUS="completed"
    SYS_BOOT="$BOOT_PROP"
    break
  fi
  sleep 1
done
BOOT_END=$(date +%s)
BOOT_DURATION=$((BOOT_END - BOOT_START))

if (( BOOTED == 0 )); then
  if [[ "$BOOT_STATUS" != "emulator-exited" ]]; then
    BOOT_STATUS="timeout"
  fi
  run_with_timeout 10 "$ADB" -s "$EMULATOR_SERIAL" logcat -d -t 500 \
    >"$FILTERED_LOGCAT" 2>/dev/null || true
  cp "$FILTERED_LOGCAT" "$FULL_LOGCAT"
  skip_and_exit "the managed Android emulator did not reach sys.boot_completed=1 within ${BOOT_TIMEOUT}s (bootStatus=${BOOT_STATUS}); inspect $RUN_LOG"
fi

echo "Emulator booted in ${BOOT_DURATION}s; installing $APK" >>"$RUN_LOG"
run_logged "$ADB" -s "$EMULATOR_SERIAL" shell input keyevent KEYCODE_WAKEUP || true
run_logged "$ADB" -s "$EMULATOR_SERIAL" shell wm dismiss-keyguard || true
run_logged "$ADB" -s "$EMULATOR_SERIAL" uninstall "$APP_PACKAGE" || true
if ! run_logged "$ADB" -s "$EMULATOR_SERIAL" install -r -t "$APK"; then
  "$ADB" -s "$EMULATOR_SERIAL" logcat -d -t 2000 >"$FULL_LOGCAT" 2>/dev/null || true
  fail_and_exit "adb install failed for the booted emulator and proof APK; inspect $RUN_LOG"
fi

run_logged "$ADB" -s "$EMULATOR_SERIAL" logcat -c || true
printf '+ %s -s %s shell am start -W -n %s\n' "$ADB" "$EMULATOR_SERIAL" "$APP_ACTIVITY" >>"$RUN_LOG"
if ! "$ADB" -s "$EMULATOR_SERIAL" shell am start -W -n "$APP_ACTIVITY" \
  >>"$RUN_LOG" 2>&1; then
  "$ADB" -s "$EMULATOR_SERIAL" logcat -d -t 2000 >"$FULL_LOGCAT" 2>/dev/null || true
  fail_and_exit "the proof Activity could not be started on the booted emulator; inspect $RUN_LOG"
fi

PROOF_FOUND=0
PROOF_DEADLINE=$((SECONDS + PROOF_TIMEOUT))
while (( SECONDS < PROOF_DEADLINE )); do
  "$ADB" -s "$EMULATOR_SERIAL" logcat -d -s MOUI_ANDROID_PROOF:I \
    >"$FILTERED_LOGCAT" 2>/dev/null || true
  if grep -q 'MOUI_ANDROID_PROOF' "$FILTERED_LOGCAT"; then
    PROOF_FOUND=1
    break
  fi
  sleep 1
done

"$ADB" -s "$EMULATOR_SERIAL" logcat -d -t 2000 >"$FULL_LOGCAT" 2>/dev/null || true
if ! grep -q 'MOUI_ANDROID_PROOF' "$FILTERED_LOGCAT" &&
   grep -q 'MOUI_ANDROID_PROOF' "$FULL_LOGCAT"; then
  grep 'MOUI_ANDROID_PROOF' "$FULL_LOGCAT" >"$FILTERED_LOGCAT" || true
  PROOF_FOUND=1
fi

if (( PROOF_FOUND == 0 )); then
  fail_and_exit "the Android emulator booted but the proof Activity emitted no MOUI_ANDROID_PROOF report within ${PROOF_TIMEOUT}s; inspect artifacts/android/device-proof.logcat.txt"
fi

finish_report activity ""
