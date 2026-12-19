#!/usr/bin/env bash
# Source-only HarmonyOS adapter build route.
#
# A checked-in HarmonyOS route must not pretend that a desktop host has an OHOS
# SDK, device, or emulator. This script:
#   1. compiles the ArkUI/NAPI adapter and portable RGBA converter when an OHOS
#      NDK is explicitly supplied;
#   2. links a shared library only when a MoonBit OHOS archive is supplied
#      (there is no public MoonBit OHOS target in this workspace);
#   3. writes an explicit `skipped` report with a `SKIP:` reason when the NDK
#      is absent.
#
# It never writes a `passed` status. A future device/emulator proof must be a
# separate observed step.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ARTIFACT_DIR="$ROOT/artifacts/harmonyos"
MOON_HOME="${MOON_HOME:-$HOME/.moon}"
OHOS_API_LEVEL="${OHOS_API_LEVEL:-18}"
OHOS_TARGET="${OHOS_TARGET:-aarch64-linux-ohos}"

mkdir -p "$ARTIFACT_DIR"

write_skip() {
  local reason="$1"
  cat >"$ARTIFACT_DIR/build.json" <<JSON
{
  "schemaVersion": 1,
  "kind": "moui-sun-harmonyos-build",
  "status": "skipped",
  "sourceOnly": true,
  "runtimeObserved": false,
  "reason": "${reason//\"/\\\"}",
  "evidenceBoundary": "compile-only-adapter-no-ohos-runtime-observed"
}
JSON
  echo "SKIP: $reason" >&2
  exit 0
}

if [[ -z "${OHOS_NDK_HOME:-}" ]]; then
  write_skip "OHOS_NDK_HOME is not set; the HarmonyOS NDK/DevEco toolchain is unavailable on this host (SKIP: no OHOS build observed)"
fi
if [[ ! -d "$OHOS_NDK_HOME" ]]; then
  echo "OHOS_NDK_HOME is not a directory: $OHOS_NDK_HOME" >&2
  exit 1
fi

find_tool() {
  local name="$1"
  local candidates=()
  if [[ -n "${OHOS_TOOLCHAIN_BIN:-}" ]]; then
    candidates+=("$OHOS_TOOLCHAIN_BIN/$name")
  fi
  candidates+=(
    "$OHOS_NDK_HOME/toolchains/llvm/prebuilt/linux-x86_64/bin/$name"
    "$OHOS_NDK_HOME/toolchains/llvm/prebuilt/darwin-x86_64/bin/$name"
    "$OHOS_NDK_HOME/toolchains/llvm/prebuilt/darwin-arm64/bin/$name"
    "$OHOS_NDK_HOME/llvm/bin/$name"
  )
  for candidate in "${candidates[@]}"; do
    if [[ -x "$candidate" ]]; then
      printf '%s\n' "$candidate"
      return 0
    fi
  done
  return 1
}

CC="$(find_tool clang || true)"
CXX="$(find_tool clang++ || true)"
AR="$(find_tool llvm-ar || find_tool ar || true)"
if [[ -z "$CC" || -z "$CXX" ]]; then
  echo "no OHOS clang/clang++ found under OHOS_NDK_HOME: $OHOS_NDK_HOME" >&2
  exit 1
fi

SYSROOT="${OHOS_NDK_SYSROOT:-$OHOS_NDK_HOME/sysroot}"
if [[ ! -d "$SYSROOT" ]]; then
  echo "OHOS sysroot is missing: $SYSROOT" >&2
  exit 1
fi

EXTRA_INCLUDES=()
if [[ -n "${OHOS_NAPI_INCLUDE:-}" ]]; then
  EXTRA_INCLUDES+=("-I$OHOS_NAPI_INCLUDE")
fi

ADAPTER_OBJECT="$ARTIFACT_DIR/harmonyos_host.o"
RGBA_OBJECT="$ARTIFACT_DIR/sun_harmonyos_rgba.o"
COMMON_FLAGS=(
  "--target=$OHOS_TARGET"
  "--sysroot=$SYSROOT"
  "-I$MOON_HOME/include"
  "-I$ROOT/moui_sun/host/harmonyos/native"
  "${EXTRA_INCLUDES[@]}"
)

ARCHIVE_OBJECT_DIR="$ARTIFACT_DIR/moonbit-archive-objects"
LINK_FLAGS=()
ARCHIVE_STATE="absent"
if [[ -n "${MOON_HARMONYOS_ARCHIVE:-}" ]]; then
  if [[ ! -f "$MOON_HARMONYOS_ARCHIVE" ]]; then
    echo "MOON_HARMONYOS_ARCHIVE does not exist: $MOON_HARMONYOS_ARCHIVE" >&2
    exit 1
  fi
  if [[ -z "$AR" ]]; then
    echo "no llvm-ar/ar found for MOON_HARMONYOS_ARCHIVE extraction" >&2
    exit 1
  fi
  ARCHIVE_STATE="supplied"
  LINK_FLAGS+=("-DMOUI_HARMONYOS_WITH_MOONBIT_ARCHIVE=1")
fi

echo "Compiling HarmonyOS adapter for ${OHOS_TARGET} (API ${OHOS_API_LEVEL})"
"$CXX" "${COMMON_FLAGS[@]}" "${LINK_FLAGS[@]}" \
  -std=c++17 -fPIC -O2 -Wall -Wextra \
  -c "$ROOT/moui_sun/host/harmonyos/native/harmonyos_host.cpp" \
  -o "$ADAPTER_OBJECT"
"$CC" "${COMMON_FLAGS[@]}" \
  -std=c11 -fPIC -O2 -Wall -Wextra \
  -c "$ROOT/moui_sun/host/harmonyos/native/sun_harmonyos_rgba.c" \
  -o "$RGBA_OBJECT"

if [[ "$ARCHIVE_STATE" == "supplied" ]]; then
  echo "Extracting the MoonBit OHOS archive and excluding portable fallbacks"
  mkdir -p "$ARCHIVE_OBJECT_DIR"
  find "$ARCHIVE_OBJECT_DIR" -mindepth 1 -delete
  (
    cd "$ARCHIVE_OBJECT_DIR"
    "$AR" x "$MOON_HARMONYOS_ARCHIVE"
  )
  while IFS= read -r object; do
    case "$(basename "$object")" in
      sun_harmonyos_unavailable.o|sun_harmonyos_rgba.o|harmonyos_host.o)
        rm -f "$object"
        ;;
    esac
  done < <(find "$ARCHIVE_OBJECT_DIR" -name '*.o' -print)

  echo "Linking libmoui_sun_harmonyos.so (source-only link; no runtime observed)"
  # OHOS NAPI is exported by libace_napi.z.so; the native proof harness and
  # ArkTS side are documented in scripts/harmonyos/proof_app/.
  # shellcheck disable=SC2046
  "$CXX" "${COMMON_FLAGS[@]}" "${LINK_FLAGS[@]}" \
    -shared -o "$ARTIFACT_DIR/libmoui_sun_harmonyos.so" \
    "$ADAPTER_OBJECT" "$RGBA_OBJECT" \
    $(find "$ARCHIVE_OBJECT_DIR" -name '*.o' -print) \
    -lace_napi.z -lhilog_ndk.z -lz -lm

  cat >"$ARTIFACT_DIR/build.json" <<JSON
{
  "schemaVersion": 1,
  "kind": "moui-sun-harmonyos-build",
  "status": "source-linked",
  "sourceOnly": true,
  "runtimeObserved": false,
  "route": "scripts/harmonyos/build.sh",
  "target": "$OHOS_TARGET",
  "apiLevel": "$OHOS_API_LEVEL",
  "sysroot": "${SYSROOT//\"/\\\"}",
  "moonBitArchive": "${MOON_HARMONYOS_ARCHIVE//\"/\\\"}",
  "staticLibrary": "artifacts/harmonyos/libmoui_sun_harmonyos.so",
  "reason": "The OHOS adapter and portable converter compiled and linked against a supplied MoonBit OHOS archive. No HarmonyOS device or emulator ran the proof, so this is not a runtime pass.",
  "evidenceBoundary": "source-only-link-no-ohos-runtime-observed"
}
JSON
else
  cat >"$ARTIFACT_DIR/build.json" <<JSON
{
  "schemaVersion": 1,
  "kind": "moui-sun-harmonyos-build",
  "status": "source-compiled",
  "sourceOnly": true,
  "runtimeObserved": false,
  "route": "scripts/harmonyos/build.sh",
  "target": "$OHOS_TARGET",
  "apiLevel": "$OHOS_API_LEVEL",
  "sysroot": "${SYSROOT//\"/\\\"}",
  "objects": [
    "artifacts/harmonyos/harmonyos_host.o",
    "artifacts/harmonyos/sun_harmonyos_rgba.o"
  ],
  "reason": "The OHOS adapter and portable converter compiled with the supplied NDK, but MOON_HARMONYOS_ARCHIVE was not supplied. No MoonBit OHOS archive was linked and no HarmonyOS proof was run.",
  "evidenceBoundary": "compile-only-adapter-no-moonbit-ohos-archive-no-runtime"
}
JSON
fi

echo "HarmonyOS source-only build evidence:"
cat "$ARTIFACT_DIR/build.json"
