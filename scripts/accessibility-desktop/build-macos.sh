#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root"
out="artifacts/accessibility-hosts"
mkdir -p "$out"
report="$out/macos-build.json"
build_log="$out/macos-build.log"
engine_log="$out/macos-host-engine.log"

write_skipped() {
  local reason="$1"
  cat >"$report" <<JSON
{
  "schemaVersion": 1,
  "kind": "moui-sun-accessibility-desktop-build",
  "platform": "macos",
  "status": "skipped",
  "reason": "$reason",
  "route": "scripts/accessibility-desktop/build-macos.sh",
  "compile": {
    "status": "skipped",
    "source": "moui_sun/accessibility/macos/native/macos_accessibility.mm",
    "archive": "",
    "compiled": false,
    "linked": false,
    "systemLibraries": []
  },
  "hostEngineTest": {
    "status": "skipped",
    "report": ""
  },
  "runtimeProbe": {
    "status": "skipped",
    "report": "",
    "reason": "SKIP: native runtime probe was not run"
  },
  "screenReaderObserved": false,
  "inspectorObserved": false,
  "evidenceBoundary": "compile-link-and-deterministic-host-engine-not-native-runtime-inspector-or-screen-reader"
}
JSON
  printf 'SKIP: %s\n' "$reason"
  exit 0
}

write_failed() {
  local reason="$1"
  cat >"$report" <<JSON
{
  "schemaVersion": 1,
  "kind": "moui-sun-accessibility-desktop-build",
  "platform": "macos",
  "status": "failed",
  "reason": "$reason",
  "route": "scripts/accessibility-desktop/build-macos.sh",
  "compile": {
    "status": "failed",
    "source": "moui_sun/accessibility/macos/native/macos_accessibility.mm",
    "archive": "",
    "compiled": false,
    "linked": false,
    "systemLibraries": ["AppKit", "Foundation", "objc", "c++", "c++abi"]
  },
  "hostEngineTest": {
    "status": "failed",
    "report": ""
  },
  "runtimeProbe": {
    "status": "failed",
    "report": "",
    "reason": "native runtime probe was not reached"
  },
  "screenReaderObserved": false,
  "inspectorObserved": false,
  "evidenceBoundary": "compile-link-and-deterministic-host-engine-not-native-runtime-inspector-or-screen-reader"
}
JSON
  printf 'FAILED: %s\n' "$reason" >&2
  exit 1
}

if [[ "$(uname -s)" != "Darwin" ]]; then
  write_skipped "SKIP: macOS NSAccessibility build route requires macOS"
fi
if ! command -v xcrun >/dev/null 2>&1; then
  write_skipped "SKIP: macOS Xcode command-line tools are unavailable"
fi
sdk_path="$(xcrun --sdk macosx --show-sdk-path 2>/dev/null || true)"
if [[ -z "$sdk_path" ]] || [[ ! -f "$sdk_path/System/Library/Frameworks/AppKit.framework/Headers/AppKit.h" ]]; then
  write_skipped "SKIP: macOS AppKit SDK headers are unavailable"
fi
if ! xcrun --find clang++ >/dev/null 2>&1; then
  write_skipped "SKIP: macOS Objective-C++ compiler is unavailable"
fi

engine_src="moui_sun/accessibility/host_engine/native/accessibility_engine.c"
engine_hdr_dir="moui_sun/accessibility/host_engine/native"
shim_src="moui_sun/accessibility/macos/native/macos_accessibility.mm"
shim_hdr_dir="moui_sun/accessibility/macos/native"
engine_obj="$out/macos-accessibility-engine.o"
shim_obj="$out/macos-accessibility.o"
probe_obj="$out/macos-native-probe.o"
engine_test_obj="$out/macos-host-engine-test.o"
test_bin="$out/host-engine-test-macos"
probe_bin="$out/native-probe-macos"
archive="$out/libmoui_sun_macos_accessibility_bridge.a"
engine_report="$out/host-engine-macos.json"
runtime_report="$out/native-runtime-macos.json"
runtime_log="$out/native-runtime-macos.log"

{
  echo "Compiling shared host engine"
  xcrun clang -std=c11 -O2 -Wall -Wextra -Werror -I"$engine_hdr_dir" \
    -c "$engine_src" -o "$engine_obj"
  echo "Compiling macOS NSAccessibility Objective-C++ shim"
  xcrun clang++ -x objective-c++ -std=c++17 -O2 -Wall -fobjc-arc \
    -I"$shim_hdr_dir" -I"$engine_hdr_dir" -c "$shim_src" -o "$shim_obj"
  echo "Archiving macOS NSAccessibility shim"
  ar rcs "$archive" "$shim_obj"
  echo "Compiling native runtime probe"
  xcrun clang -std=c11 -O2 -Wall -Wextra -Werror \
    -DMOUI_NATIVE_PROBE_PLATFORM='"macos"' \
    -DMOUI_NATIVE_PROBE_SYMBOL=moui_macos_a11y_native_probe \
    -c scripts/accessibility-desktop/native_probe.c -o "$probe_obj"
  echo "Linking native runtime probe with AppKit, Foundation, and Objective-C runtime"
  xcrun clang++ -o "$probe_bin" "$engine_obj" "$shim_obj" "$probe_obj" \
    -framework AppKit -framework Foundation -lobjc -lc++ -lc++abi
  echo "Compiling deterministic host-engine test"
  xcrun clang -std=c11 -O2 -Wall -Wextra -Werror -I"$engine_hdr_dir" \
    -c scripts/accessibility-desktop/host_engine_test.c -o "$engine_test_obj"
  xcrun clang -o "$test_bin" "$engine_obj" "$engine_test_obj" -lm
} >"$build_log" 2>&1 || write_failed "macOS NSAccessibility shim compile/link failed; see artifacts/accessibility-hosts/macos-build.log"

"$test_bin" macos "$engine_report" >"$engine_log" 2>&1 \
  || write_failed "deterministic macOS host-engine test failed; see artifacts/accessibility-hosts/macos-host-engine.log"
"$probe_bin" >"$runtime_report" 2>"$runtime_log" \
  || write_failed "macOS native runtime probe failed to run; see artifacts/accessibility-hosts/native-runtime-macos.json"

cat >"$report" <<JSON
{
  "schemaVersion": 1,
  "kind": "moui-sun-accessibility-desktop-build",
  "platform": "macos",
  "status": "passed",
  "reason": "",
  "route": "scripts/accessibility-desktop/build-macos.sh",
  "compile": {
    "status": "passed",
    "source": "$shim_src",
    "archive": "$archive",
    "compiled": true,
    "linked": true,
    "linkFlags": [
      "-framework AppKit",
      "-framework Foundation",
      "-lobjc",
      "-lc++",
      "-lc++abi"
    ],
    "systemLibraries": ["AppKit", "Foundation", "objc", "c++", "c++abi"],
    "log": "$build_log"
  },
  "hostEngineTest": {
    "status": "passed",
    "report": "$engine_report",
    "log": "$engine_log"
  },
  "runtimeProbe": {
    "status": "recorded",
    "report": "$runtime_report",
    "log": "$runtime_log"
  },
  "screenReaderObserved": false,
  "inspectorObserved": false,
  "evidenceBoundary": "compile-link-and-deterministic-host-engine-not-native-runtime-inspector-or-screen-reader"
}
JSON

echo "macOS NSAccessibility bridge compiled/linked and deterministic host-engine test passed."
