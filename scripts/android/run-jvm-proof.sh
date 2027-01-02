#!/usr/bin/env bash
# Host JVM/JNI proof for the Android proof entry points.
#
# This proves the portable offscreen presenter, MoonBit runtime initialization,
# JNI entry points, frame checksum, and read-back path on a CI JVM. It does not
# prove ANativeWindow presentation or the Android text bridge; those require an
# Android runtime and are reported as an explicit skipped Android-device proof.

set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ARTIFACT_DIR="$ROOT/artifacts/android"
LIB_DIR="$ARTIFACT_DIR/host-jni"
CLASS_DIR="$ARTIFACT_DIR/host-jni/classes"
OBJECT_DIR="$ARTIFACT_DIR/host-jni/objects"
REPORT="$ARTIFACT_DIR/jvm-proof.json"
LOG="$ARTIFACT_DIR/jvm-proof.log"
MOON_HOME="${MOON_HOME:-$HOME/.moon}"
CC="${CC:-cc}"
mkdir -p "$ARTIFACT_DIR" "$LIB_DIR"
mkdir -p "$OBJECT_DIR"
find "$OBJECT_DIR" -mindepth 1 -delete
: >"$LOG"

write_skip() {
  local reason="$1"
  cat >"$REPORT" <<JSON
{
  "schemaVersion": 1,
  "kind": "moui-sun-android-jvm-proof",
  "status": "skipped",
  "reason": "${reason//\"/\\\"}",
  "evidenceBoundary": "host JVM/JNI offscreen proof; not emulator, device, or per-capability evidence"
}
JSON
  printf '%s\n' "$reason" >"$ARTIFACT_DIR/jvm-proof-reason.txt"
  echo "SKIP: $reason" >&2
  exit 0
}

write_failed() {
  local reason="$1"
  cat >"$REPORT" <<JSON
{
  "schemaVersion": 1,
  "kind": "moui-sun-android-jvm-proof",
  "status": "failed",
  "reason": "${reason//\"/\\\"}",
  "log": "artifacts/android/jvm-proof.log",
  "evidenceBoundary": "host JVM/JNI offscreen proof; not emulator, device, or per-capability evidence"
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
    write_failed "$description failed; see artifacts/android/jvm-proof.log"
  fi
}

if ! command -v java >/dev/null 2>&1 || ! command -v javac >/dev/null 2>&1; then
  write_skip "java and javac are unavailable; install a JDK 17+ to run the host JVM/JNI proof"
fi

JAVA_HOME="${JAVA_HOME:-}"
if [[ -z "$JAVA_HOME" ]]; then
  JAVA_HOME="$(cd "$(dirname "$(readlink -f "$(command -v javac)")")/.." && pwd)"
fi
if [[ ! -f "$JAVA_HOME/include/jni.h" ]]; then
  write_skip "JAVA_HOME/include/jni.h is unavailable; set JAVA_HOME to a JDK installation"
fi

JAVA_PLATFORM_DIR="$JAVA_HOME/include/linux"
if [[ ! -d "$JAVA_PLATFORM_DIR" ]]; then
  JAVA_PLATFORM_DIR="$JAVA_HOME/include/darwin"
fi
if [[ ! -d "$JAVA_PLATFORM_DIR" ]]; then
  write_skip "the JDK has no include/linux or include/darwin directory"
fi

cd "$ROOT"
run "MoonBit host proof build" moon build --target native --release tests/android_proof
PROOF_C="$ROOT/_build/native/release/build/wzzc-dev/moui_sun_tests/android_proof/android_proof.c"
if [[ ! -f "$PROOF_C" ]]; then
  write_failed "MoonBit proof C source was not produced: $PROOF_C"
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
  -I"$ROOT/moui_sun/gpu/gles/native"
  -I"$JAVA_HOME/include"
  -I"$JAVA_PLATFORM_DIR"
)

run "host JNI proof object compile" \
  "$CC" "${CFLAGS[@]}" -c "$PROOF_C" -o "$OBJECT_DIR/android_proof.o"
run "host JNI gradient native stub compile" \
  "$CC" "${CFLAGS[@]}" -c "$ROOT/moui_sun/graphics/gradient_kernel.c" \
  -o "$OBJECT_DIR/gradient_kernel.o"
run "host JNI composite native stub compile" \
  "$CC" "${CFLAGS[@]}" -c "$ROOT/moui_sun/graphics/composite_kernel.c" \
  -o "$OBJECT_DIR/composite_kernel.o"
run "host JNI shared accessibility engine core compile" \
  "$CC" "${CFLAGS[@]}" -c \
  "$ROOT/moui_sun_renderer/accessibility/host_engine/native/accessibility_engine.c" \
  -o "$OBJECT_DIR/accessibility_engine.o"
run "host JNI shared accessibility engine FFI compile" \
  "$CC" "${CFLAGS[@]}" -c \
  "$ROOT/moui_sun_renderer/accessibility/host_engine/native/accessibility_engine_ffi.c" \
  -o "$OBJECT_DIR/accessibility_engine_ffi.o"
run "host JNI Android accessibility portable fallback compile" \
  "$CC" "${CFLAGS[@]}" -c \
  "$ROOT/moui_sun_renderer/accessibility/android/native/sun_android_accessibility_unavailable.c" \
  -o "$OBJECT_DIR/android_accessibility_unavailable.o"
for runtime_source in "$MOON_HOME"/lib/runtime/*.c; do
  source_name="$(basename "$runtime_source" .c)"
  run "host JNI runtime/$source_name.c compile" \
    "$CC" "${CFLAGS[@]}" -c "$runtime_source" \
    -o "$OBJECT_DIR/runtime-$source_name.o"
done
run "host JNI fs compile" \
  "$CC" "${CFLAGS[@]}" -c "$ROOT/.mooncakes/moonbitlang/x/fs/fs_native.c" \
  -o "$OBJECT_DIR/fs_native.o"
run "host JNI font discovery compile" \
  "$CC" "${CFLAGS[@]}" -c \
  "$ROOT/moui_sun/host/font_query/renderer_platform_font_query.c" \
  -o "$OBJECT_DIR/font_query.o"
run "host JNI offscreen presenter compile" \
  "$CC" "${CFLAGS[@]}" -c \
  "$ROOT/moui_sun/host/android/native/android_offscreen.c" \
  -o "$OBJECT_DIR/android_offscreen.o"
run "host JNI portable shim compile" \
  "$CC" "${CFLAGS[@]}" -c \
  "$ROOT/moui_sun/host/android/native/sun_android_unavailable.c" \
  -o "$OBJECT_DIR/unavailable.o"
run "host JNI Android IME portable fallback compile" \
  "$CC" "${CFLAGS[@]}" -c \
  "$ROOT/moui_sun_renderer/input/ime/android/native/sun_android_ime_unavailable.c" \
  -o "$OBJECT_DIR/sun_android_ime_unavailable.o"
run "host JNI wrapper compile" \
  "$CC" "${CFLAGS[@]}" -c "$ROOT/scripts/android/native/jvm_proof_jni.c" \
  -o "$OBJECT_DIR/jvm_proof_jni.o"
run "host JNI GLES backend compile" \
  "$CC" "${CFLAGS[@]}" -c "$ROOT/moui_sun/gpu/gles/native/sun_gles.c" \
  -o "$OBJECT_DIR/sun_gles.o"
run "host JNI Metal portable stub compile" \
  "$CC" "${CFLAGS[@]}" -c \
  "$ROOT/moui_sun/gpu/metal/native/sun_metal_unavailable.c" \
  -o "$OBJECT_DIR/sun_metal_unavailable.o"

SHARED_LIBRARY="$LIB_DIR/libmoui_sun_android_hostproof.so"
run "host JNI shared library link" \
  "$CC" -shared -fPIC -O2 \
  "$OBJECT_DIR"/*.o \
  -lpthread -lm -ldl \
  -o "$SHARED_LIBRARY"

rm -rf "$CLASS_DIR"
mkdir -p "$CLASS_DIR"
run "Java harness compile" \
  javac -d "$CLASS_DIR" "$ROOT/scripts/android/harness/AndroidProof.java"

if ! java -Djava.library.path="$LIB_DIR" -cp "$CLASS_DIR" AndroidProof "$REPORT" \
      >>"$LOG" 2>&1; then
  if [[ ! -f "$REPORT" ]]; then
    write_failed "the JVM proof process exited without writing $REPORT; see artifacts/android/jvm-proof.log"
  fi
  cat "$REPORT"
  exit 1
fi

echo "Android host JVM/JNI proof passed:"
cat "$REPORT"
