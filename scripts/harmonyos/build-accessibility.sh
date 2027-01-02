#!/usr/bin/env bash
# Source-only HarmonyOS ArkUI accessibility build route.
#
# Compiles the source-only ArkUI accessibility adapter against OHOS NDK
# sysroot, NAPI, and ArkUI accessibility headers when explicitly supplied.
# The portable fallback is compiled as a translation unit under the provider
# build macro so it never defines duplicate provider symbols in an OHOS link.
# A shared library is linked only when a real MoonBit OHOS archive is supplied.
#
# This route never writes `passed`, never claims ArkUI runtime observation,
# TalkBack/screen-reader delivery, physical-device L3, or HarmonyOS parity.
# An absent OHOS NDK/headers yields an explicit `SKIP:` report.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ARTIFACT_DIR="$ROOT/artifacts/harmonyos"
OUT="$ARTIFACT_DIR/accessibility-build.json"
MOON_HOME="${MOON_HOME:-$HOME/.moon}"
OHOS_API_LEVEL="${OHOS_API_LEVEL:-18}"
OHOS_TARGET="${OHOS_TARGET:-aarch64-linux-ohos}"

ADAPTER="$ROOT/moui_sun_renderer/accessibility/harmonyos/native/harmonyos_arkui_accessibility.cpp"
PORTABLE="$ROOT/moui_sun_renderer/accessibility/harmonyos/native/sun_harmonyos_accessibility_unavailable.c"
ENGINE_INCLUDE="$ROOT/moui_sun_renderer/accessibility/host_engine/native"
ADAPTER_OBJECT="$ARTIFACT_DIR/harmonyos_arkui_accessibility.o"
PORTABLE_OBJECT="$ARTIFACT_DIR/sun_harmonyos_accessibility_unavailable.o"
LIBRARY="$ARTIFACT_DIR/libmoui_sun_harmonyos_accessibility.so"

mkdir -p "$ARTIFACT_DIR"

json_escape() {
  printf '%s' "$1" |
    sed 's/\\/\\\\/g; s/"/\\"/g' |
    tr '\n' ' '
}

json_array() {
  local first=1
  local item
  printf '['
  for item in "$@"; do
    if [[ "$first" -eq 1 ]]; then
      first=0
    else
      printf ', '
    fi
    printf '"%s"' "$(json_escape "$item")"
  done
  printf ']'
}

HEADER_ACCESSIBILITY=""
HEADER_XCOMPONENT=""
INCLUDE_ROOTS=()
OBJECTS=()
MOONBIT_ARCHIVE=""
SHARED_LIBRARY=""

write_report() {
  local status="$1"
  local reason="$2"
  local compiled="$3"
  local linked="$4"
  MOUI_A11Y_REPORT_STATUS="$status" \
  MOUI_A11Y_REPORT_REASON="$reason" \
  MOUI_A11Y_REPORT_COMPILED="$compiled" \
  MOUI_A11Y_REPORT_LINKED="$linked" \
  MOUI_A11Y_REPORT_TARGET="$OHOS_TARGET" \
  MOUI_A11Y_REPORT_API="$OHOS_API_LEVEL" \
  MOUI_A11Y_REPORT_SYSROOT="${OHOS_NDK_SYSROOT:-}" \
  MOUI_A11Y_REPORT_HEADER_A="$HEADER_ACCESSIBILITY" \
  MOUI_A11Y_REPORT_HEADER_X="$HEADER_XCOMPONENT" \
  MOUI_A11Y_REPORT_INCLUDES="$(json_array "${INCLUDE_ROOTS[@]}")" \
  MOUI_A11Y_REPORT_OBJECTS="$(json_array "${OBJECTS[@]}")" \
  MOUI_A11Y_REPORT_ARCHIVE="$MOONBIT_ARCHIVE" \
  MOUI_A11Y_REPORT_LIBRARY="$SHARED_LIBRARY" \
  node - "$OUT" <<'NODE'
const fs = require("node:fs");
const out = process.argv[2];
const parseJson = (value, fallback) => {
  if (!value) return fallback;
  return JSON.parse(value);
};
const report = {
  schemaVersion: 1,
  kind: "moui-sun-harmonyos-accessibility-build",
  status: process.env.MOUI_A11Y_REPORT_STATUS,
  sourceOnly: true,
  runtimeObserved: false,
  arkuiRuntimeObserved: false,
  screenReaderObserved: false,
  physicalDeviceL3Observed: false,
  harmonyosParityClaimed: false,
  runtimePassClaimed: false,
  gatePassClaimed: false,
  superiorityClaimed: false,
  compiled: process.env.MOUI_A11Y_REPORT_COMPILED === "true",
  linked: process.env.MOUI_A11Y_REPORT_LINKED === "true",
  route: "scripts/harmonyos/build-accessibility.sh",
  target: process.env.MOUI_A11Y_REPORT_TARGET,
  apiLevel: Number(process.env.MOUI_A11Y_REPORT_API),
  sysroot: process.env.MOUI_A11Y_REPORT_SYSROOT || null,
  headers: [
    process.env.MOUI_A11Y_REPORT_HEADER_A || null,
    process.env.MOUI_A11Y_REPORT_HEADER_X || null,
  ].filter(Boolean),
  includeRoots: parseJson(process.env.MOUI_A11Y_REPORT_INCLUDES, []),
  adapter: "moui_sun_renderer/accessibility/harmonyos/native/harmonyos_arkui_accessibility.cpp",
  portableFallback: "moui_sun_renderer/accessibility/harmonyos/native/sun_harmonyos_accessibility_unavailable.c",
  objects: parseJson(process.env.MOUI_A11Y_REPORT_OBJECTS, []),
  moonBitArchive: process.env.MOUI_A11Y_REPORT_ARCHIVE || null,
  sharedLibrary: process.env.MOUI_A11Y_REPORT_LIBRARY || null,
  reason: String(process.env.MOUI_A11Y_REPORT_REASON || ""),
  evidenceBoundary:
    "harmonyos-source-only-ohos-accessibility-compile-not-runtime-arkui-not-physical-device-L3",
};
fs.writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
NODE
}

emit_skip() {
  local reason="$1"
  local report_reason="SKIP: $reason"
  write_report skipped "$report_reason" false false
  echo "$report_reason" >&2
  exit 0
}

emit_failed() {
  local reason="$1"
  write_report failed "$reason" "${2:-false}" "${3:-false}"
  echo "HarmonyOS accessibility source-only build failed: $reason" >&2
  exit 1
}

if [[ -z "${OHOS_NDK_HOME:-}" ]]; then
  emit_skip "OHOS_NDK_HOME is not set; the HarmonyOS NDK/DevEco toolchain is unavailable on this host; no OHOS accessibility build observed"
fi
if [[ ! -d "$OHOS_NDK_HOME" ]]; then
  emit_failed "OHOS_NDK_HOME is not a directory: $OHOS_NDK_HOME"
fi

SEARCH_DIRS=()
if [[ -n "${OHOS_NAPI_INCLUDE:-}" ]]; then
  SEARCH_DIRS+=("$OHOS_NAPI_INCLUDE")
fi
if [[ -n "${OHOS_ARKUI_INCLUDE:-}" ]]; then
  SEARCH_DIRS+=("$OHOS_ARKUI_INCLUDE")
fi
SEARCH_DIRS+=(
  "$OHOS_NDK_HOME/native/arkui"
  "$OHOS_NDK_HOME/native/arkui/include"
  "$OHOS_NDK_HOME/native/napi/include"
  "$OHOS_NDK_HOME/sysroot/usr/include"
)

find_header() {
  local name="$1"
  local dir
  for dir in "${SEARCH_DIRS[@]}"; do
    if [[ -f "$dir/$name" ]]; then
      printf '%s\n' "$dir/$name"
      return 0
    fi
  done
  local found
  found="$(find "$OHOS_NDK_HOME" -maxdepth 8 -type f -name "$name" -print -quit 2>/dev/null || true)"
  if [[ -n "$found" ]]; then
    printf '%s\n' "$found"
    return 0
  fi
  return 1
}

HEADER_ACCESSIBILITY="$(find_header native_interface_accessibility.h || true)"
HEADER_XCOMPONENT="$(find_header native_interface_xcomponent.h || true)"
if [[ -z "$HEADER_ACCESSIBILITY" || -z "$HEADER_XCOMPONENT" ]]; then
  emit_skip "OHOS ArkUI accessibility headers are absent under OHOS_NDK_HOME/OHOS_NAPI_INCLUDE (native_interface_accessibility.h=$( [[ -n "$HEADER_ACCESSIBILITY" ]] && echo present || echo missing ), native_interface_xcomponent.h=$( [[ -n "$HEADER_XCOMPONENT" ]] && echo present || echo missing )); no OHOS accessibility compile observed"
fi

SYSROOT="${OHOS_NDK_SYSROOT:-$OHOS_NDK_HOME/sysroot}"
if [[ ! -d "$SYSROOT" ]]; then
  emit_failed "OHOS sysroot is missing: $SYSROOT"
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
  local candidate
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
AR="$(find_tool llvm-ar || true)"
if [[ -z "$CC" || -z "$CXX" ]]; then
  emit_failed "no OHOS clang/clang++ found under OHOS_NDK_HOME: $OHOS_NDK_HOME"
fi
if [[ "$OHOS_API_LEVEL" -lt 15 ]]; then
  emit_failed "OHOS_API_LEVEL must be at least 15 for provider callbacks with instance; got $OHOS_API_LEVEL"
fi

add_include_root() {
  local root="$1"
  local existing
  for existing in "${INCLUDE_ROOTS[@]}"; do
    if [[ "$existing" == "$root" ]]; then
      return 0
    fi
  done
  INCLUDE_ROOTS+=("$root")
}

add_include_root "$(dirname "$HEADER_ACCESSIBILITY")"
add_include_root "$(dirname "$HEADER_XCOMPONENT")"
if [[ -n "${OHOS_NAPI_INCLUDE:-}" && -d "$OHOS_NAPI_INCLUDE" ]]; then
  add_include_root "$OHOS_NAPI_INCLUDE"
fi
if [[ -n "${OHOS_ARKUI_INCLUDE:-}" && -d "$OHOS_ARKUI_INCLUDE" ]]; then
  add_include_root "$OHOS_ARKUI_INCLUDE"
fi

COMMON_FLAGS=(
  "--target=$OHOS_TARGET"
  "--sysroot=$SYSROOT"
  "-I$MOON_HOME/include"
  "-I$ENGINE_INCLUDE"
)
for include_root in "${INCLUDE_ROOTS[@]}"; do
  COMMON_FLAGS+=("-I$include_root")
done

echo "Compiling source-only HarmonyOS ArkUI accessibility adapter for ${OHOS_TARGET} (API ${OHOS_API_LEVEL})"
if ! "$CXX" "${COMMON_FLAGS[@]}" \
  -std=c++17 -fPIC -O2 -Wall -Wextra -Werror \
  -c "$ADAPTER" -o "$ADAPTER_OBJECT"; then
  emit_failed "OHOS ArkUI accessibility adapter compilation failed; adapter source remains source-only"
fi
if ! "$CC" "${COMMON_FLAGS[@]}" \
  -std=c11 -fPIC -O2 -Wall -Wextra -Werror \
  -DMOUI_HARMONYOS_ARKUI_PROVIDER_BUILD=1 \
  -c "$PORTABLE" -o "$PORTABLE_OBJECT"; then
  emit_failed "portable HarmonyOS accessibility fallback compilation failed against OHOS headers"
fi

OBJECTS=(
  "artifacts/harmonyos/harmonyos_arkui_accessibility.o"
  "artifacts/harmonyos/sun_harmonyos_accessibility_unavailable.o"
)

if [[ -n "${MOON_HARMONYOS_ACCESSIBILITY_ARCHIVE:-${MOON_HARMONYOS_ARCHIVE:-}}" ]]; then
  MOONBIT_ARCHIVE="${MOON_HARMONYOS_ACCESSIBILITY_ARCHIVE:-${MOON_HARMONYOS_ARCHIVE:-}}"
  if [[ ! -f "$MOONBIT_ARCHIVE" ]]; then
    emit_failed "supplied MoonBit OHOS archive does not exist: $MOONBIT_ARCHIVE" true false
  fi
  if [[ -z "$AR" ]]; then
    emit_failed "no llvm-ar found for supplied MoonBit OHOS accessibility archive extraction" true false
  fi
  ARCHIVE_OBJECT_DIR="$ARTIFACT_DIR/moonbit-accessibility-archive-objects"
  mkdir -p "$ARCHIVE_OBJECT_DIR"
  find "$ARCHIVE_OBJECT_DIR" -mindepth 1 -delete
  (
    cd "$ARCHIVE_OBJECT_DIR"
    "$AR" x "$MOONBIT_ARCHIVE"
  ) || emit_failed "MoonBit OHOS archive extraction failed: $MOONBIT_ARCHIVE" true false
  while IFS= read -r object; do
    case "$(basename "$object")" in
      sun_harmonyos_accessibility_unavailable.o|harmonyos_arkui_accessibility.o)
        rm -f "$object"
        ;;
    esac
  done < <(find "$ARCHIVE_OBJECT_DIR" -name '*.o' -print)
  ARCHIVE_OBJECTS=()
  while IFS= read -r object; do
    ARCHIVE_OBJECTS+=("$object")
  done < <(find "$ARCHIVE_OBJECT_DIR" -name '*.o' -print | sort)

  echo "Linking libmoui_sun_harmonyos_accessibility.so (source-only link; no runtime observed)"
  if ! "$CXX" "${COMMON_FLAGS[@]}" \
    -shared -o "$LIBRARY" "$ADAPTER_OBJECT" "${ARCHIVE_OBJECTS[@]}" \
    -lace_napi.z -lhilog_ndk.z -lz -lm; then
    emit_failed "OHOS ArkUI accessibility shared-library link failed against the supplied archive; no linked artifact or runtime pass is claimed" true false
  fi
  SHARED_LIBRARY="artifacts/harmonyos/libmoui_sun_harmonyos_accessibility.so"
  write_report \
    source-linked \
    "The OHOS ArkUI accessibility adapter and portable fallback compiled and linked against a supplied MoonBit OHOS archive. No HarmonyOS device or emulator ran an accessibility proof, so ArkUI runtime remains unobserved." \
    true \
    true
else
  write_report \
    source-compiled \
    "The OHOS ArkUI accessibility adapter and portable fallback compiled against supplied OHOS headers. MOON_HARMONYOS_ACCESSIBILITY_ARCHIVE/MOON_HARMONYOS_ARCHIVE was not supplied, so no MoonBit OHOS archive or shared library was linked and no ArkUI runtime was observed." \
    true \
    false
fi

echo "HarmonyOS source-only accessibility build evidence:"
cat "$OUT"
