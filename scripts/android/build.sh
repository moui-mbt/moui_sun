#!/usr/bin/env bash
# Reproducible Android NDK build for the shared Sun proof library.
#
# MoonBit exposes no public Android triple. This script builds the checked-in
# proof package to its portable generated C, then compiles that C, the runtime,
# and the adapter with the NDK clang driver. The result is an Android shared
# library for the selected ABI.
#
# Required environment:
#   ANDROID_NDK_HOME or ANDROID_NDK_ROOT
#   ANDROID_HOME is also searched for an installed `ndk/<version>` directory.
#
# Optional environment:
#   ANDROID_API       Android API level, default 28
#   ANDROID_ABIS      space-separated ABIs, default `arm64-v8a x86_64`
#   MOON_HOME         MoonBit home, default ~/.moon

set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ARTIFACT_DIR="$ROOT/artifacts/android"
LOG="$ARTIFACT_DIR/build.log"
MOON_HOME="${MOON_HOME:-$HOME/.moon}"
ANDROID_API="${ANDROID_API:-28}"
ANDROID_ABIS="${ANDROID_ABIS:-arm64-v8a x86_64}"
mkdir -p "$ARTIFACT_DIR"
: >"$LOG"

write_skip() {
  local reason="$1"
  cat >"$ARTIFACT_DIR/build.json" <<JSON
{
  "schemaVersion": 1,
  "kind": "moui-sun-android-build",
  "status": "skipped",
  "reason": "${reason//\"/\\\"}",
  "gles": {
    "status": "skipped",
    "compiled": false,
    "linked": false,
    "reason": "Android NDK route skipped; per-ABI GLES compile/link was not attempted"
  },
  "accessibility": {
    "status": "skipped",
    "compiled": false,
    "linked": false,
    "reason": "Android NDK route skipped; AccessibilityNodeProvider bridge compile/link was not attempted"
  },
  "evidenceBoundary": "NDK-compile-route-only; not device runtime proof"
}
JSON
  printf '%s\n' "$reason" >"$ARTIFACT_DIR/build-reason.txt"
  echo "SKIP: $reason" >&2
  exit 0
}

write_failed() {
  local reason="$1"
  cat >"$ARTIFACT_DIR/build.json" <<JSON
{
  "schemaVersion": 1,
  "kind": "moui-sun-android-build",
  "status": "failed",
  "reason": "${reason//\"/\\\"}",
  "log": "artifacts/android/build.log",
  "gles": {
    "status": "failed",
    "compiled": false,
    "linked": false,
    "reason": "Android NDK build failed before per-ABI GLES compile/link evidence completed"
  },
  "accessibility": {
    "status": "failed",
    "compiled": false,
    "linked": false,
    "reason": "Android NDK build failed before per-ABI AccessibilityNodeProvider bridge compile/link evidence completed"
  },
  "evidenceBoundary": "NDK-compile-route-only; not device runtime proof"
}
JSON
  printf '%s\n' "$reason" >&2
  exit 1
}

run() {
  local description="$1"
  shift
  printf '+ %s\n' "$*" >>"$LOG"
  if ! "$@" >>"$LOG" 2>&1; then
    write_failed "$description failed; see artifacts/android/build.log"
  fi
}

if [[ -z "${ANDROID_NDK_HOME:-}" && -z "${ANDROID_NDK_ROOT:-}" &&
      -z "${ANDROID_HOME:-}" ]]; then
  write_skip "ANDROID_NDK_HOME/ANDROID_NDK_ROOT is unset and ANDROID_HOME is unset; install the Android NDK and set ANDROID_NDK_HOME"
fi

NDK="${ANDROID_NDK_HOME:-${ANDROID_NDK_ROOT:-}}"
if [[ -z "$NDK" && -n "${ANDROID_HOME:-}" ]]; then
  if [[ -d "$ANDROID_HOME/ndk" ]]; then
    while IFS= read -r candidate; do
      if [[ -z "$NDK" ]]; then
        NDK="$candidate"
      fi
    done < <(find "$ANDROID_HOME/ndk" -mindepth 1 -maxdepth 1 -type d -print | sort -V)
  fi
fi

if [[ -z "$NDK" ]]; then
  write_skip "ANDROID_NDK_HOME/ANDROID_NDK_ROOT are unset and no NDK directory was found under ANDROID_HOME=$ANDROID_HOME"
fi

case "$(uname -s)" in
  Linux) NDK_HOST="linux-x86_64" ;;
  Darwin) NDK_HOST="darwin-x86_64" ;;
  *)
    write_skip "unsupported NDK host OS $(uname -s); expected Linux or macOS"
    ;;
esac

NDK_BIN="$NDK/toolchains/llvm/prebuilt/$NDK_HOST/bin"
if [[ ! -d "$NDK/toolchains/llvm/prebuilt/$NDK_HOST" ]]; then
  write_skip "the NDK directory does not contain toolchains/llvm/prebuilt/$NDK_HOST: $NDK"
fi

NDK_VERSION="$(basename "$NDK")"
if [[ -f "$NDK/source.properties" ]]; then
  NDK_VERSION="$(awk -F= '
    $1 ~ /^Pkg[.]Revision[[:space:]]*$/ {
      value = $2
      gsub(/^[[:space:]]+|[[:space:]]+$/, "", value)
      print value
    }
  ' "$NDK/source.properties")"
fi
if [[ -z "$NDK_VERSION" ]]; then
  NDK_VERSION="$(basename "$NDK")"
fi

CFLAGS=(
  -std=gnu11
  -O2
  -fPIC
  -fwrapv
  -fno-strict-aliasing
  -ffp-contract=off
  -DMOONBIT_ALLOCATOR=MOONBIT_ALLOCATOR_SYSTEM
  -I"$MOON_HOME/include"
)

abi_specs=()
for abi in $ANDROID_ABIS; do
  case "$abi" in
    arm64-v8a) abi_specs+=("$abi:aarch64-linux-android${ANDROID_API}") ;;
    x86_64) abi_specs+=("$abi:x86_64-linux-android${ANDROID_API}") ;;
    *)
      write_failed "unsupported ANDROID_ABIS entry $abi; use arm64-v8a and/or x86_64"
      ;;
  esac
done

if [[ ${#abi_specs[@]} -eq 0 ]]; then
  write_failed "ANDROID_ABIS produced no ABIs"
fi

echo "Building Sun Android proof with NDK $NDK_VERSION (API $ANDROID_API): ${ANDROID_ABIS}" | tee -a "$LOG"

cd "$ROOT"
run "MoonBit native proof build" moon build --target native --release tests/android_proof
PROOF_C="$ROOT/_build/native/release/build/wzzc-dev/moui_sun_tests/android_proof/android_proof.c"
if [[ ! -f "$PROOF_C" ]]; then
  write_failed "MoonBit proof C source was not produced: $PROOF_C"
fi

artifact_entries=()
built_abis=()
for spec in "${abi_specs[@]}"; do
  IFS=: read -r abi clang_triple <<<"$spec"
  CC="$NDK_BIN/${clang_triple}-clang"
  if [[ ! -x "$CC" ]]; then
    write_failed "NDK clang not found for $abi: $CC"
  fi
  abi_dir="$ARTIFACT_DIR/$abi"
  object_dir="$abi_dir/objects"
  mkdir -p "$object_dir"
  find "$object_dir" -mindepth 1 -delete

  echo "Compiling MoonBit proof C for $abi ($clang_triple)"
  run "NDK compile of MoonBit proof C for $abi" \
    "$CC" "${CFLAGS[@]}" -c "$PROOF_C" -o "$object_dir/moonbit_proof.o"

  run "NDK compile gradient native stub for $abi" \
    "$CC" "${CFLAGS[@]}" -c "$ROOT/moui_sun/graphics/gradient_kernel.c" \
    -o "$object_dir/gradient_kernel.o"
  run "NDK compile composite native stub for $abi" \
    "$CC" "${CFLAGS[@]}" -c "$ROOT/moui_sun/graphics/composite_kernel.c" \
    -o "$object_dir/composite_kernel.o"

  echo "Compiling Android runtime and adapter sources for $abi"
  for runtime_source in "$MOON_HOME"/lib/runtime/*.c; do
    source_name="$(basename "$runtime_source" .c)"
    run "NDK compile runtime/$source_name.c for $abi" \
      "$CC" "${CFLAGS[@]}" -c "$runtime_source" \
      -o "$object_dir/runtime-$source_name.o"
  done
  run "NDK compile moonbitlang/x/fs for $abi" \
    "$CC" "${CFLAGS[@]}" -c "$ROOT/.mooncakes/moonbitlang/x/fs/fs_native.c" \
    -o "$object_dir/fs_native.o"
  run "NDK compile portable font discovery for $abi" \
    "$CC" "${CFLAGS[@]}" -c "$ROOT/moui_sun/host/font_query/renderer_platform_font_query.c" \
    -o "$object_dir/font_query.o"
  run "NDK compile portable offscreen presenter for $abi" \
    "$CC" "${CFLAGS[@]}" -c "$ROOT/moui_sun/host/android/native/android_offscreen.c" \
    -o "$object_dir/android_offscreen.o"
  run "NDK compile Android host/JNI bridge for $abi" \
    "$CC" "${CFLAGS[@]}" -c "$ROOT/moui_sun/host/android/native/android_host.c" \
    -o "$object_dir/android_host.o"
  run "NDK compile managed-emulator proof JNI wrapper for $abi" \
    "$CC" "${CFLAGS[@]}" \
    -c "$ROOT/scripts/android/native/device_proof_jni.c" \
    -o "$object_dir/device_proof_jni.o"
  run "NDK compile shared accessibility engine core for $abi" \
    "$CC" "${CFLAGS[@]}" \
    -c "$ROOT/moui_sun_renderer/accessibility/host_engine/native/accessibility_engine.c" \
    -o "$object_dir/accessibility_engine.o"
  run "NDK compile shared accessibility engine FFI for $abi" \
    "$CC" "${CFLAGS[@]}" \
    -c "$ROOT/moui_sun_renderer/accessibility/host_engine/native/accessibility_engine_ffi.c" \
    -o "$object_dir/accessibility_engine_ffi.o"
  run "NDK compile Android AccessibilityNodeProvider shim for $abi" \
    "$CC" "${CFLAGS[@]}" \
    -I"$ROOT/moui_sun_renderer/accessibility/host_engine/native" \
    -c "$ROOT/moui_sun_renderer/accessibility/android/native/android_accessibility.c" \
    -o "$object_dir/android_accessibility.o"
  echo "Compiling Sun GLES native backend for $abi against NDK system EGL/GLESv2"
  run "NDK compile Sun GLES backend for $abi" \
    "$CC" "${CFLAGS[@]}" -I"$ROOT/moui_sun/gpu/gles/native" \
    -c "$ROOT/moui_sun/gpu/gles/native/sun_gles.c" \
    -o "$object_dir/sun_gles.o"
  echo "Compiling Sun Metal portable stub for $abi (no Metal API on Android)"
  run "NDK compile Sun Metal portable stub for $abi" \
    "$CC" "${CFLAGS[@]}" -I"$ROOT/moui_sun/gpu/metal/native" \
    -c "$ROOT/moui_sun/gpu/metal/native/sun_metal_unavailable.c" \
    -o "$object_dir/sun_metal_unavailable.o"

  shared_library="$ARTIFACT_DIR/libmoui_sun_android_proof-$abi.so"
  run "NDK link Android proof+GLES library for $abi against system libEGL/libGLESv2" \
    "$CC" -shared -Wl,-soname,"libmoui_sun_android_proof-$abi.so" \
    -Wl,--no-undefined -Wl,-z,relro -Wl,-z,now \
    -o "$shared_library" \
    "$object_dir"/*.o -llog -landroid -ljnigraphics -lEGL -lGLESv2 -lm -ldl

  symbols="$(nm -D --defined-only "$shared_library" 2>/dev/null || true)"
  for symbol in moui_android_proof_run_offscreen moui_android_proof_checksum \
                moui_android_surface_attach moui_android_text_face_metrics \
                Java_com_moui_sun_proof_DeviceProofActivity_runSurface \
                Java_com_moui_sun_proof_DeviceProofActivity_textMetrics \
                Java_com_moui_sun_proof_GlesProofActivity_probeStatus \
                Java_com_moui_sun_proof_GlesProofActivity_driverInfo \
                Java_com_moui_sun_proof_GlesProofActivity_runProof \
                Java_com_moui_sun_proof_GlesProofActivity_checksum \
                Java_com_moui_sun_proof_GlesProofActivity_nonClearPixels \
                moui_gles_probe moui_gles_context_create \
                moui_gles_context_info moui_gles_draw_proof \
                moui_gles_draw_proof_two \
                moui_gles_context_release moui_android_gles_probe_status \
                moui_android_gles_run_proof \
                moui_android_gles_proof_checksum \
                moui_android_gles_proof_non_clear \
                moui_a11y_host_engine_create \
                moui_a11y_host_engine_publish_begin \
                moui_a11y_host_engine_publish_add_node \
                moui_a11y_host_engine_publish_commit \
                moui_a11y_host_engine_dispose \
                moui_android_a11y_run moui_android_a11y_report \
                moui_android_a11y_report_length \
                moui_android_a11y_set_jni_env \
                moui_android_a11y_native_probe \
                moui_android_a11y_native_attach_view \
                moui_android_a11y_native_observe \
                moui_android_a11y_native_cleanup_state \
                Java_com_moui_sun_proof_DeviceProofActivity_accessibilityRun \
                Java_com_moui_sun_proof_DeviceProofActivity_accessibilityReportLength \
                Java_com_moui_sun_proof_DeviceProofActivity_accessibilityReportBytes \
                Java_com_moui_sun_proof_SunAccessibilityNodeProvider_nativeLiveRevision \
                Java_com_moui_sun_proof_SunAccessibilityNodeProvider_nativeNodeBytes \
                Java_com_moui_sun_proof_SunAccessibilityNodeProvider_nativePerformAction \
                Java_com_moui_sun_proof_SunAccessibilityNodeProvider_nativeActionRequestCount; do
    if ! grep -q " $symbol$" <<<"$symbols"; then
      write_failed "linked $shared_library does not export $symbol"
    fi
  done
  checksum="$(sha256sum "$shared_library" | awk '{print $1}')"
  built_abis+=("$abi")
  artifact_entries+=(
    "{\"abi\":\"$abi\",\"clangTriple\":\"$clang_triple\",\"artifact\":\"artifacts/android/$(basename "$shared_library")\",\"sha256\":\"$checksum\",\"gles\":{\"compiled\":true,\"linked\":true,\"libraries\":[\"libEGL\",\"libGLESv2\"],\"sunGlesObject\":\"artifacts/android/$abi/objects/sun_gles.o\",\"symbols\":[\"moui_gles_probe\",\"moui_gles_context_create\",\"moui_gles_context_info\",\"moui_gles_draw_proof\",\"moui_gles_draw_proof_two\",\"moui_gles_context_release\",\"moui_android_gles_probe_status\",\"moui_android_gles_run_proof\",\"moui_android_gles_proof_checksum\",\"moui_android_gles_proof_non_clear\"]},\"accessibility\":{\"compiled\":true,\"linked\":true,\"engineObjects\":[\"accessibility_engine.o\",\"accessibility_engine_ffi.o\"],\"shimObject\":\"android_accessibility.o\",\"symbols\":[\"moui_android_a11y_run\",\"moui_android_a11y_report\",\"moui_android_a11y_report_length\",\"Java_com_moui_sun_proof_DeviceProofActivity_accessibilityRun\",\"Java_com_moui_sun_proof_SunAccessibilityNodeProvider_nativePerformAction\"]}}"
  )
done

gles_abi_list=""
for abi in "${built_abis[@]}"; do
  if [[ -n "$gles_abi_list" ]]; then
    gles_abi_list+=", "
  fi
  gles_abi_list+="\"$abi\""
done

{
  printf '{\n'
  printf '  "schemaVersion": 1,\n'
  printf '  "kind": "moui-sun-android-build",\n'
  printf '  "status": "passed",\n'
  printf '  "ndk": "%s",\n' "$NDK_VERSION"
  printf '  "api": %s,\n' "$ANDROID_API"
  printf '  "ndkPath": "%s",\n' "${NDK//\"/\\\"}"
  printf '  "abiCount": %s,\n' "${#artifact_entries[@]}"
  printf '  "artifacts": [\n'
  for index in "${!artifact_entries[@]}"; do
    if [[ "$index" -gt 0 ]]; then
      printf '    ,\n'
    fi
    printf '    %s\n' "${artifact_entries[$index]}"
  done
  printf '  ],\n'
  printf '  "gles": {\n'
  printf '    "status": "passed",\n'
  printf '    "compiled": true,\n'
  printf '    "linked": true,\n'
  printf '    "libraries": ["libEGL", "libGLESv2"],\n'
  printf '    "abis": [%s],\n' "$gles_abi_list"
  printf '    "evidenceBoundary": "NDK cross-compile and link only; no Android runtime or device proof"\n'
  printf '  },\n'
  printf '  "accessibility": {\n'
  printf '    "status": "passed",\n'
  printf '    "compiled": true,\n'
  printf '    "linked": true,\n'
  printf '    "engineSources": ["moui_sun_renderer/accessibility/host_engine/native/accessibility_engine.c", "moui_sun_renderer/accessibility/host_engine/native/accessibility_engine_ffi.c"],\n'
  printf '    "shimSource": "moui_sun_renderer/accessibility/android/native/android_accessibility.c",\n'
  printf '    "managedProofSource": "tests/android_proof/android_a11y_proof.mbt",\n'
  printf '    "abis": [%s],\n' "$gles_abi_list"
  printf '    "evidenceBoundary": "linked-ndk-provider-bridge-only; in-process runtime observation is separate accessibility-proof.json"\n'
  printf '  },\n'
  printf '  "evidenceBoundary": "NDK cross-compile route; no emulator or device presentation proof on this host",\n'
  printf '  "checksumBaseline": "2412021406753178770"\n'
  printf '}\n'
} >"$ARTIFACT_DIR/build.json"

echo "Android NDK build passed:"
cat "$ARTIFACT_DIR/build.json"
