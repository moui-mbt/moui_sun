#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root"
out="artifacts/macos-accessibility-events/build"
mkdir -p "$out"
report="$out/build-status.json"
build_log="$out/build.log"

engine_src="moui_sun_renderer/accessibility/host_engine/native/accessibility_engine.c"
engine_hdr_dir="moui_sun_renderer/accessibility/host_engine/native"
shim_src="moui_sun_renderer/accessibility/macos/native/macos_accessibility.mm"
shim_hdr_dir="moui_sun_renderer/accessibility/macos/native"
probe_src="scripts/macos-accessibility-events/macos_accessibility_events_probe.mm"
probe_hdr_dir="scripts/accessibility-desktop"
engine_obj="$out/macos-accessibility-engine.o"
shim_obj="$out/macos-accessibility.o"
probe_obj="$out/macos-accessibility-events-probe.o"
probe_bin="$out/macos-accessibility-events-probe-macos"
link_flags=(
  "-framework" "AppKit"
  "-framework" "Foundation"
  "-framework" "ApplicationServices"
  "-framework" "CoreGraphics"
  "-lobjc"
  "-lc++"
  "-lc++abi"
)

write_skipped() {
  local reason="$1"
  reason="${reason#SKIP: }"
  rm -f "$probe_bin" "$engine_obj" "$shim_obj" "$probe_obj"
  cat >"$report" <<JSON
{
  "schemaVersion": 1,
  "kind": "moui-sun-macos-accessibility-events-build",
  "platform": "macos",
  "status": "skipped",
  "reason": "SKIP: $reason",
  "route": "scripts/macos-accessibility-events/build-macos.sh",
  "compile": {
    "status": "skipped",
    "sources": [
      "$engine_src",
      "$shim_src",
      "$probe_src"
    ],
    "binary": "",
    "compiled": false,
    "linked": false,
    "linkFlags": [],
    "systemLibraries": [],
    "log": "$build_log"
  },
  "probe": {
    "status": "skipped",
    "route": "scripts/macos-accessibility-events/macos-accessibility-events-probe.mjs",
    "validator": "scripts/macos-accessibility-events/validate-report.mjs",
    "report": "artifacts/macos-accessibility-events/report.json"
  },
  "evidenceBoundary": "",
  "deliveredEventsObserved": false,
  "screenReaderObserved": false,
  "inspectorObserved": false,
  "osFocusObserved": false
}
JSON
  printf 'SKIP: %s\n' "$reason"
  exit 0
}

write_failed() {
  local reason="$1"
  rm -f "$probe_bin" "$engine_obj" "$shim_obj" "$probe_obj"
  cat >"$report" <<JSON
{
  "schemaVersion": 1,
  "kind": "moui-sun-macos-accessibility-events-build",
  "platform": "macos",
  "status": "failed",
  "reason": "FAIL: $reason",
  "route": "scripts/macos-accessibility-events/build-macos.sh",
  "compile": {
    "status": "failed",
    "sources": [
      "$engine_src",
      "$shim_src",
      "$probe_src"
    ],
    "binary": "$probe_bin",
    "compiled": false,
    "linked": false,
    "linkFlags": [
      "-framework AppKit",
      "-framework Foundation",
      "-framework ApplicationServices",
      "-framework CoreGraphics",
      "-lobjc",
      "-lc++",
      "-lc++abi"
    ],
    "systemLibraries": ["AppKit", "Foundation", "ApplicationServices", "CoreGraphics", "objc", "c++", "c++abi"],
    "log": "$build_log"
  },
  "probe": {
    "status": "failed",
    "route": "scripts/macos-accessibility-events/macos-accessibility-events-probe.mjs",
    "validator": "scripts/macos-accessibility-events/validate-report.mjs",
    "report": ""
  },
  "evidenceBoundary": "",
  "deliveredEventsObserved": false,
  "screenReaderObserved": false,
  "inspectorObserved": false,
  "osFocusObserved": false
}
JSON
  printf 'FAILED: %s\n' "$reason" >&2
  exit 1
}

if [[ "$(uname -s)" != "Darwin" ]]; then
  write_skipped "macOS NSAccessibility delivered-events build route requires a macOS host runner"
fi
if ! command -v xcrun >/dev/null 2>&1; then
  write_skipped "macOS Xcode command-line tools (xcrun) are unavailable"
fi
sdk_path="$(xcrun --sdk macosx --show-sdk-path 2>/dev/null || true)"
if [[ -z "$sdk_path" ]] || [[ ! -f "$sdk_path/System/Library/Frameworks/AppKit.framework/Headers/AppKit.h" ]]; then
  write_skipped "macOS AppKit SDK headers are unavailable"
fi
if ! xcrun --find clang >/dev/null 2>&1; then
  write_skipped "macOS C compiler is unavailable"
fi
if ! xcrun --find clang++ >/dev/null 2>&1; then
  write_skipped "macOS Objective-C++ compiler is unavailable"
fi

{
  echo "Compiling shared pure-C accessibility host engine"
  xcrun clang -std=c11 -O2 -Wall -Wextra -Werror -I"$engine_hdr_dir" \
    -c "$engine_src" -o "$engine_obj"
  echo "Compiling checked-in macOS NSAccessibility adapter shim"
  xcrun clang++ -x objective-c++ -std=c++17 -O2 -Wall -fobjc-arc \
    -I"$shim_hdr_dir" -I"$engine_hdr_dir" -c "$shim_src" -o "$shim_obj"
  echo "Compiling macOS NSAccessibility delivered-events probe"
  xcrun clang++ -x objective-c++ -std=c++17 -O2 -Wall -fobjc-arc \
    -I"$engine_hdr_dir" -I"$probe_hdr_dir" \
    -c "$probe_src" -o "$probe_obj"
  echo "Linking probe against shared host engine and checked-in adapter shim"
  xcrun clang++ -o "$probe_bin" "$engine_obj" "$shim_obj" "$probe_obj" \
    "${link_flags[@]}"
} >"$build_log" 2>&1 || write_failed "macOS NSAccessibility delivered-events probe compile/link failed; see artifacts/macos-accessibility-events/build/build.log"

if [[ ! -x "$probe_bin" ]]; then
  write_failed "macOS NSAccessibility delivered-events probe binary was not produced; see artifacts/macos-accessibility-events/build/build.log"
fi

cat >"$report" <<JSON
{
  "schemaVersion": 1,
  "kind": "moui-sun-macos-accessibility-events-build",
  "platform": "macos",
  "status": "passed",
  "reason": "",
  "route": "scripts/macos-accessibility-events/build-macos.sh",
  "compile": {
    "status": "passed",
    "sources": [
      "$engine_src",
      "$shim_src",
      "$probe_src"
    ],
    "binary": "$probe_bin",
    "compiled": true,
    "linked": true,
    "linkFlags": [
      "-framework AppKit",
      "-framework Foundation",
      "-framework ApplicationServices",
      "-framework CoreGraphics",
      "-lobjc",
      "-lc++",
      "-lc++abi"
    ],
    "systemLibraries": ["AppKit", "Foundation", "ApplicationServices", "CoreGraphics", "objc", "c++", "c++abi"],
    "log": "$build_log"
  },
  "probe": {
    "status": "not-run-by-build-script",
    "route": "scripts/macos-accessibility-events/macos-accessibility-events-probe.mjs",
    "validator": "scripts/macos-accessibility-events/validate-report.mjs",
    "report": "artifacts/macos-accessibility-events/report.json"
  },
  "evidenceBoundary": "macos-nsaccessibility-probe-build-only-delivery-observed-only-through-runner-report",
  "deliveredEventsObserved": false,
  "screenReaderObserved": false,
  "inspectorObserved": false,
  "osFocusObserved": false
}
JSON

echo "macOS NSAccessibility delivered-events probe compiled/linked; delivery observation is recorded only by the probe validator."
