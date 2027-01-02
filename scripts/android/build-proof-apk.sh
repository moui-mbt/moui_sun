#!/usr/bin/env bash
# Build an installable x86_64 proof APK with the Android SDK build tools.
#
# Inputs:
#   Android SDK: platforms/android-35/android.jar and build-tools/35.0.0
#   JDK: javac, java, keytool
#   Native proof library: artifacts/android/libmoui_sun_android_proof-x86_64.so
#
# The script writes artifacts/android/proof-apk/MoUISunAndroidProof.apk and
# artifacts/android/proof-apk-build.json. Missing SDK/JDK/NDK tooling is an
# explicit skipped report; a present toolchain whose build fails is a failure.

set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ARTIFACT_DIR="$ROOT/artifacts/android"
APK_DIR="$ARTIFACT_DIR/proof-apk"
REPORT="$ARTIFACT_DIR/proof-apk-build.json"
LOG="$ARTIFACT_DIR/proof-apk-build.log"
MOON_HOME="${MOON_HOME:-$HOME/.moon}"
APP_PACKAGE="com.moui.sun.proof"
APP_ACTIVITY="com.moui.sun.proof.DeviceProofActivity"
APP_GLES_ACTIVITY="com.moui.sun.proof.GlesProofActivity"
ANDROID_MIN_API="${ANDROID_MIN_API:-28}"
ANDROID_COMPILE_API="${ANDROID_COMPILE_API:-35}"
ANDROID_BUILD_TOOLS_VERSION="${ANDROID_BUILD_TOOLS_VERSION:-35.0.0}"

mkdir -p "$ARTIFACT_DIR" "$APK_DIR"
: >"$LOG"

json_string() {
  local value="$1"
  value="${value//\\/\\\\}"
  value="${value//\"/\\\"}"
  value="${value//$'\n'/ }"
  value="${value//$'\r'/ }"
  printf '"%s"' "$value"
}

write_skip() {
  local reason="$1"
  {
    printf '{\n'
    printf '  "schemaVersion": 1,\n'
    printf '  "kind": "moui-sun-android-proof-apk-build",\n'
    printf '  "status": "skipped",\n'
    printf '  "reason": %s,\n' "$(json_string "SKIP: $reason")"
    printf '  "log": "artifacts/android/proof-apk-build.log",\n'
    printf '  "evidenceBoundary": "installable-apk-route-only; runtime proof is separate device-proof.json"\n'
    printf '}\n'
  } >"$REPORT"
  echo "SKIP: $reason" >&2
  exit 0
}

write_failed() {
  local reason="$1"
  {
    printf '{\n'
    printf '  "schemaVersion": 1,\n'
    printf '  "kind": "moui-sun-android-proof-apk-build",\n'
    printf '  "status": "failed",\n'
    printf '  "reason": %s,\n' "$(json_string "$reason")"
    printf '  "log": "artifacts/android/proof-apk-build.log",\n'
    printf '  "evidenceBoundary": "installable-apk-route-only; runtime proof is separate device-proof.json"\n'
    printf '}\n'
  } >"$REPORT"
  echo "Android proof APK build FAILED: $reason" >&2
  exit 1
}

run() {
  local description="$1"
  shift
  printf '+ %s\n' "$*" >>"$LOG"
  if ! "$@" >>"$LOG" 2>&1; then
    write_failed "$description failed; see artifacts/android/proof-apk-build.log"
  fi
}

resolve_jdk_tool() {
  local name="$1"
  if [[ -n "${JAVA_HOME:-}" && -x "$JAVA_HOME/bin/$name" ]]; then
    printf '%s\n' "$JAVA_HOME/bin/$name"
    return 0
  fi
  command -v "$name" 2>/dev/null || true
}

command -v javac >/dev/null 2>&1 || [[ -n "${JAVA_HOME:-}" && -x "${JAVA_HOME}/bin/javac" ]] || {
  write_skip "javac is unavailable; install a JDK 17+ with javac and keytool"
}

JAVAC="$(resolve_jdk_tool javac)"
JAVA="$(resolve_jdk_tool java)"
KEYTOOL="$(resolve_jdk_tool keytool)"
JAR="$(resolve_jdk_tool jar)"
if [[ -z "$JAVAC" || -z "$JAVA" || -z "$KEYTOOL" || -z "$JAR" ]]; then
  write_skip "the JDK is incomplete (javac/java/keytool/jar unavailable); set JAVA_HOME to a full JDK 17+ installation"
fi
export JAVA_HOME="${JAVA_HOME:-$(dirname "$(dirname "$JAVA")")}"
export PATH="$(dirname "$JAVA"):$PATH"

SDK_ROOT="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
if [[ -z "$SDK_ROOT" && -d /usr/local/lib/android/sdk ]]; then
  SDK_ROOT="/usr/local/lib/android/sdk"
fi
if [[ -z "$SDK_ROOT" || ! -d "$SDK_ROOT" ]]; then
  write_skip "ANDROID_HOME/ANDROID_SDK_ROOT is unset and no Android SDK root exists at /usr/local/lib/android/sdk"
fi

ANDROID_JAR="$SDK_ROOT/platforms/android-$ANDROID_COMPILE_API/android.jar"
PLATFORM_VERSION="android-$ANDROID_COMPILE_API"
if [[ ! -f "$ANDROID_JAR" ]]; then
  while IFS= read -r candidate_jar; do
    if [[ -z "${ANDROID_JAR:-}" || ! -f "$ANDROID_JAR" ]]; then
      ANDROID_JAR="$candidate_jar"
      PLATFORM_VERSION="$(
        basename "$(dirname "$candidate_jar")"
      )"
    fi
  done < <(find "$SDK_ROOT/platforms" -mindepth 2 -maxdepth 2 -name android.jar -type f -print 2>/dev/null | sort -Vr)
fi
if [[ ! -f "$ANDROID_JAR" ]]; then
  write_skip "no Android platform android.jar was found under $SDK_ROOT/platforms; install platforms;android-$ANDROID_COMPILE_API"
fi

BUILD_TOOLS_DIR="$SDK_ROOT/build-tools/$ANDROID_BUILD_TOOLS_VERSION"
has_build_tools() {
  local directory="$1"
  [[ -x "$directory/aapt2" && -x "$directory/d8" &&
     -x "$directory/zipalign" && -x "$directory/apksigner" ]]
}
BUILD_TOOLS_VERSION="$ANDROID_BUILD_TOOLS_VERSION"
if ! has_build_tools "$BUILD_TOOLS_DIR"; then
  while IFS= read -r candidate_dir; do
    if ! has_build_tools "$BUILD_TOOLS_DIR"; then
      if has_build_tools "$candidate_dir"; then
        BUILD_TOOLS_DIR="$candidate_dir"
        BUILD_TOOLS_VERSION="$(basename "$candidate_dir")"
      fi
    fi
  done < <(find "$SDK_ROOT/build-tools" -mindepth 1 -maxdepth 1 -type d -print 2>/dev/null | sort -Vr)
fi
if ! has_build_tools "$BUILD_TOOLS_DIR"; then
  write_skip "Android build-tools with aapt2, d8, zipalign, and apksigner were not found under $SDK_ROOT/build-tools; install build-tools;$ANDROID_BUILD_TOOLS_VERSION"
fi

AAPT2="$BUILD_TOOLS_DIR/aapt2"
D8="$BUILD_TOOLS_DIR/d8"
ZIPALIGN="$BUILD_TOOLS_DIR/zipalign"
APKSIGNER="$BUILD_TOOLS_DIR/apksigner"

NATIVE_LIB="$ARTIFACT_DIR/libmoui_sun_android_proof-x86_64.so"
manifest="$ROOT/scripts/android/harness/AndroidManifest.xml"
activity_source="$ROOT/scripts/android/harness/DeviceProofActivity.java"
provider_source="$ROOT/scripts/android/harness/SunAccessibilityNodeProvider.java"
events_activity_source="$ROOT/scripts/android/harness/SunAccessibilityEventsProofActivity.java"
events_service_source="$ROOT/scripts/android/harness/SunAccessibilityEventsService.java"
events_metadata_source="$ROOT/scripts/android/harness/res/xml/accessibility_service_config.xml"
gles_activity_source="$ROOT/scripts/android/harness/GlesProofActivity.java"
bridge_source="$ROOT/scripts/android/harness/SunInputConnectionBridge.java"
ime_proof_source="$ROOT/scripts/android/harness/ImeProofActivity.java"
if [[ ! -f "$activity_source" || ! -f "$provider_source" || ! -f "$manifest" ||
      ! -f "$events_activity_source" || ! -f "$events_service_source" ||
      ! -f "$events_metadata_source" || ! -f "$gles_activity_source" ||
      ! -f "$bridge_source" || ! -f "$ime_proof_source" ]]; then
  write_failed "the checked-in proof Activity, GlesProofActivity, IME bridge/proof sources, provider/service sources, accessibility metadata, or AndroidManifest.xml is missing"
fi
if ! grep -q 'android:name=".SunAccessibilityEventsService"' "$manifest" ||
   ! grep -q 'android.permission.BIND_ACCESSIBILITY_SERVICE' "$manifest" ||
   ! grep -q 'android.accessibilityservice.AccessibilityService' "$manifest" ||
   ! grep -q '@xml/accessibility_service_config' "$manifest" ||
   ! grep -q 'android:name=".ImeProofActivity"' "$manifest"; then
  write_failed "AndroidManifest.xml is missing the exported harness AccessibilityService declaration, bind permission, intent action, metadata resource, or ImeProofActivity declaration"
fi

native_has_wrappers() {
  [[ -f "$NATIVE_LIB" ]] || return 1
  command -v nm >/dev/null 2>&1 || return 0
  local symbols
  local symbol
  symbols="$(nm -D --defined-only "$NATIVE_LIB" 2>/dev/null || true)"
  for symbol in \
    Java_com_moui_sun_proof_DeviceProofActivity_runSurface \
    Java_com_moui_sun_proof_DeviceProofActivity_accessibilityRun \
    Java_com_moui_sun_proof_SunAccessibilityNodeProvider_nativePerformAction \
    Java_com_moui_sun_proof_SunInputConnectionBridge_nativeProbeCode \
    Java_com_moui_sun_proof_SunInputConnectionBridge_nativeProbeReason \
    Java_com_moui_sun_proof_SunInputConnectionBridge_nativeCreate \
    Java_com_moui_sun_proof_SunInputConnectionBridge_nativeAttach \
    Java_com_moui_sun_proof_SunInputConnectionBridge_nativeDetach \
    Java_com_moui_sun_proof_SunInputConnectionBridge_nativeMapLabel \
    Java_com_moui_sun_proof_SunInputConnectionBridge_nativeApply \
    Java_com_moui_sun_proof_SunInputConnectionBridge_nativeQuery \
    Java_com_moui_sun_proof_SunInputConnectionBridge_nativeValidateRange \
    Java_com_moui_sun_proof_SunInputConnectionBridge_nativeRevision \
    Java_com_moui_sun_proof_SunInputConnectionBridge_nativeActive \
    Java_com_moui_sun_proof_SunInputConnectionBridge_nativeReason \
    Java_com_moui_sun_proof_SunInputConnectionBridge_nativeDispose \
    Java_com_moui_sun_proof_SunInputConnectionBridge_nativeRetainedHandles \
    Java_com_moui_sun_proof_SunInputConnectionBridge_nativeMoonbitAdapterProbe \
    moui_android_proof_ime_adapter_probe; do
    grep -q " $symbol$" <<<"$symbols" || return 1
  done
  return 0
}

if ! native_has_wrappers; then
  printf 'native x86_64 proof library is missing or lacks the render/provider JNI wrappers; running scripts/android/build.sh\n' >>"$LOG"
  if ! bash "$ROOT/scripts/android/build.sh" >>"$LOG" 2>&1; then
    write_failed "scripts/android/build.sh failed while preparing the native proof library; see artifacts/android/proof-apk-build.log"
  fi
fi
if [[ ! -f "$NATIVE_LIB" ]]; then
  build_status="$(node -e '
const fs = require("node:fs");
try {
  const report = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  process.stdout.write(`${report.status ?? "unknown"}${report.reason ? ": " + report.reason : ""}`);
} catch (_) {
  process.stdout.write("unknown");
}
' "$ARTIFACT_DIR/build.json" 2>/dev/null || true)"
  write_skip "native x86_64 Android proof library is missing (build status ${build_status:-unknown}); install Android NDK and run scripts/android/build.sh"
fi

NATIVE_SHA256="$(sha256sum "$NATIVE_LIB" | awk '{print $1}')"
WORK_DIR="$APK_DIR/work"
CLASS_DIR="$WORK_DIR/classes"
DEX_DIR="$WORK_DIR/dex"
STAGE_DIR="$WORK_DIR/staging"
rm -rf "$WORK_DIR"
mkdir -p "$CLASS_DIR" "$DEX_DIR" "$STAGE_DIR/lib/x86_64"

echo "Building MoUI Sun Android proof APK (SDK $SDK_ROOT, platform $PLATFORM_VERSION, build-tools $BUILD_TOOLS_VERSION)" | tee -a "$LOG"

run "javac compile of DeviceProofActivity.java, GlesProofActivity.java, SunAccessibilityNodeProvider.java, SunAccessibilityEventsProofActivity.java, SunAccessibilityEventsService.java, SunInputConnectionBridge.java, and ImeProofActivity.java" \
  "$JAVAC" -source 8 -target 8 -Xlint:-options \
  -classpath "$ANDROID_JAR" -d "$CLASS_DIR" \
  "$activity_source" "$gles_activity_source" "$provider_source" \
  "$events_activity_source" "$events_service_source" \
  "$bridge_source" "$ime_proof_source"

mapfile -t class_files < <(find "$CLASS_DIR" -type f -name '*.class' -print | sort)
if [[ ${#class_files[@]} -eq 0 ]]; then
  write_failed "javac produced no class files under artifacts/android/proof-apk/work/classes"
fi

BASE_APK="$WORK_DIR/base.apk"
run "aapt2 compile of accessibility service metadata resource" \
  "$AAPT2" compile -o "$WORK_DIR/accessibility-service-resources.zip" \
  "$events_metadata_source"
run "aapt2 manifest link" \
  "$AAPT2" link -o "$BASE_APK" -I "$ANDROID_JAR" --manifest "$manifest" \
  -R "$WORK_DIR/accessibility-service-resources.zip" \
  --min-sdk-version "$ANDROID_MIN_API" \
  --target-sdk-version "${PLATFORM_VERSION#android-}" \
  --rename-manifest-package "$APP_PACKAGE"

run "d8 dex compilation" \
  "$D8" --release --min-api "$ANDROID_MIN_API" --lib "$ANDROID_JAR" \
  --output "$DEX_DIR" "${class_files[@]}"
if [[ ! -f "$DEX_DIR/classes.dex" ]]; then
  write_failed "d8 did not produce classes.dex"
fi

cp "$DEX_DIR/classes.dex" "$STAGE_DIR/classes.dex"
cp "$NATIVE_LIB" "$STAGE_DIR/lib/x86_64/libmoui_sun_device_proof.so"
cp "$BASE_APK" "$STAGE_DIR/unsigned.apk"

run "jar APK packaging" \
  bash -c 'cd "$1" && "$2" uf unsigned.apk classes.dex lib/x86_64/libmoui_sun_device_proof.so' \
  _ "$STAGE_DIR" "$JAR"

UNSIGNED_APK="$STAGE_DIR/unsigned.apk"
ALIGNED_APK="$WORK_DIR/aligned.apk"
run "zipalign APK" "$ZIPALIGN" -f 4 "$UNSIGNED_APK" "$ALIGNED_APK"

KEYSTORE="$WORK_DIR/debug-proof.p12"
run "keytool debug signing key generation" \
  "$KEYTOOL" -genkeypair -keystore "$KEYSTORE" -storetype PKCS12 \
  -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 \
  -storepass android -keypass android \
  -dname "CN=MoUI Sun Android Proof,O=MoUI,C=US"

FINAL_APK="$APK_DIR/MoUISunAndroidProof.apk"
rm -f "$FINAL_APK"
run "apksigner APK signing" \
  "$APKSIGNER" sign --ks "$KEYSTORE" --ks-type PKCS12 \
  --ks-pass pass:android --key-pass pass:android \
  --ks-key-alias androiddebugkey --out "$FINAL_APK" "$ALIGNED_APK"
run "apksigner verification" \
  "$APKSIGNER" verify --verbose --print-certs "$FINAL_APK"

APK_SHA256="$(sha256sum "$FINAL_APK" | awk '{print $1}')"
APK_SIZE="$(stat -c '%s' "$FINAL_APK")"

JAVA_VERSION="$("$JAVA" -version 2>&1 | head -1 || true)"
JAVAC_VERSION="$("$JAVAC" -version 2>&1 | head -1 || true)"
AAPT2_VERSION="$("$AAPT2" version 2>&1 | head -1 || true)"
D8_VERSION="$("$D8" --version 2>&1 | head -1 || true)"
APKSIGNER_VERSION="$("$APKSIGNER" version 2>&1 | head -1 || true)"
# zipalign does not expose a version flag; record its build-tools path and
# package version instead.
ZIPALIGN_VERSION="build-tools $BUILD_TOOLS_VERSION"

{
  printf '{\n'
  printf '  "schemaVersion": 1,\n'
  printf '  "kind": "moui-sun-android-proof-apk-build",\n'
  printf '  "status": "passed",\n'
  printf '  "apk": "artifacts/android/proof-apk/MoUISunAndroidProof.apk",\n'
  printf '  "apkSizeBytes": %s,\n' "$APK_SIZE"
  printf '  "apkSha256": "%s",\n' "$APK_SHA256"
  printf '  "package": "%s",\n' "$APP_PACKAGE"
  printf '  "activity": "%s",\n' "$APP_ACTIVITY"
  printf '  "activities": ["%s", "%s"],\n' "$APP_ACTIVITY" "$APP_GLES_ACTIVITY"
  printf '  "accessibilityProvider": "com.moui.sun.proof.SunAccessibilityNodeProvider",\n'
  printf '  "accessibilityProviderSource": "scripts/android/harness/SunAccessibilityNodeProvider.java",\n'
  printf '  "accessibilityEventsService": "com.moui.sun.proof.SunAccessibilityEventsService",\n'
  printf '  "accessibilityEventsServiceSource": "scripts/android/harness/SunAccessibilityEventsService.java",\n'
  printf '  "accessibilityEventsProofActivity": "com.moui.sun.proof.SunAccessibilityEventsProofActivity",\n'
  printf '  "accessibilityEventsProofActivitySource": "scripts/android/harness/SunAccessibilityEventsProofActivity.java",\n'
  printf '  "accessibilityEventsServiceMetadata": "scripts/android/harness/res/xml/accessibility_service_config.xml",\n'
  printf '  "accessibilityEventsServicePermission": "android.permission.BIND_ACCESSIBILITY_SERVICE",\n'
  printf '  "accessibilityEventsServiceIntentAction": "android.accessibilityservice.AccessibilityService",\n'
  printf '  "abi": "x86_64",\n'
  printf '  "imeProofActivity": "com.moui.sun.proof.ImeProofActivity",\n'
  printf '  "imeBridgeClass": "com.moui.sun.proof.SunInputConnectionBridge",\n'
  printf '  "imeClassesCompiled": ["DeviceProofActivity", "SunInputConnectionBridge", "ImeProofActivity"],\n'
  printf '  "moonbitImeAdapterLinked": true,\n'
  printf '  "imeRuntimeEvidence": "absent-from-compile-only-apk-report",\n'
  printf '  "minSdk": %s,\n' "$ANDROID_MIN_API"
  printf '  "platform": %s,\n' "$(json_string "$PLATFORM_VERSION")"
  printf '  "buildTools": %s,\n' "$(json_string "$BUILD_TOOLS_VERSION")"
  printf '  "nativeLibrary": "artifacts/android/libmoui_sun_android_proof-x86_64.so",\n'
  printf '  "nativeLibrarySha256": "%s",\n' "$NATIVE_SHA256"
  printf '  "packager": %s,\n' "$(json_string "$JAR")"
  printf '  "tools": {\n'
  printf '    "androidSdkRoot": %s,\n' "$(json_string "$SDK_ROOT")"
  printf '    "androidJar": %s,\n' "$(json_string "$ANDROID_JAR")"
  printf '    "buildToolsDir": %s,\n' "$(json_string "$BUILD_TOOLS_DIR")"
  printf '    "aapt2": %s,\n' "$(json_string "$AAPT2")"
  printf '    "d8": %s,\n' "$(json_string "$D8")"
  printf '    "zipalign": %s,\n' "$(json_string "$ZIPALIGN")"
  printf '    "apksigner": %s,\n' "$(json_string "$APKSIGNER")"
  printf '    "java": %s,\n' "$(json_string "$JAVA")"
  printf '    "javac": %s,\n' "$(json_string "$JAVAC")"
  printf '    "keytool": %s,\n' "$(json_string "$KEYTOOL")"
    printf '    "packager": %s\n' "$(json_string "$JAR")"
  printf '  },\n'
  printf '  "toolVersions": {\n'
  printf '    "java": %s,\n' "$(json_string "$JAVA_VERSION")"
  printf '    "javac": %s,\n' "$(json_string "$JAVAC_VERSION")"
  printf '    "aapt2": %s,\n' "$(json_string "$AAPT2_VERSION")"
  printf '    "d8": %s,\n' "$(json_string "$D8_VERSION")"
  printf '    "zipalign": %s,\n' "$(json_string "$ZIPALIGN_VERSION")"
  printf '    "apksigner": %s\n' "$(json_string "$APKSIGNER_VERSION")"
  printf '  },\n'
  printf '  "signing": "debug PKCS12 keystore generated per run and signed with apksigner",\n'
  printf '  "evidenceBoundary": "installable-apk-route-only; runtime proof is separate device-proof.json"\n'
  printf '}\n'
} >"$REPORT"

rm -rf "$WORK_DIR"
echo "Android proof APK built: $FINAL_APK"
cat "$REPORT"
