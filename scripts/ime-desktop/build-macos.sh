#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root"
out="artifacts/ime-desktop"
mkdir -p "$out"
report="$out/macos-build.json"
build_log="$out/macos-build.log"
engine_log="$out/macos-host-engine.log"
engine_report="$out/host-engine-macos.json"
runtime_report="$out/native-runtime-macos.json"
runtime_log="$out/native-runtime-macos.log"

write_skipped() {
  local reason="$1"
  cat >"$report" <<JSON
{
  "schemaVersion": 1,
  "kind": "moui-sun-ime-desktop-build",
  "platform": "macos",
  "status": "skipped",
  "reason": "$reason",
  "route": "scripts/ime-desktop/build-macos.sh",
  "compile": {
    "status": "skipped",
    "source": "moui_sun_renderer/input/ime/macos/native/macos_ime.mm",
    "archive": "",
    "compiled": false,
    "linked": false,
    "systemLibraries": ["AppKit", "Foundation", "objc", "c++", "c++abi"]
  },
  "hostEngineTest": {
    "status": "skipped",
    "report": ""
  },
  "runtimeProbe": {
    "status": "skipped",
    "report": "",
    "reason": "SKIP: native IME API runtime probe was not run"
  },
  "imeCompositionObserved": false,
  "candidateUiRenderingObserved": false,
  "physicalDesktopL3Observed": false,
  "evidenceBoundary": "compile-link-and-deterministic-host-engine-not-native-ime-session-composition-or-candidate-ui"
}
JSON
  printf '%s\n' "$reason"
  exit 0
}

write_failed() {
  local reason="$1"
  cat >"$report" <<JSON
{
  "schemaVersion": 1,
  "kind": "moui-sun-ime-desktop-build",
  "platform": "macos",
  "status": "failed",
  "reason": "$reason",
  "route": "scripts/ime-desktop/build-macos.sh",
  "compile": {
    "status": "failed",
    "source": "moui_sun_renderer/input/ime/macos/native/macos_ime.mm",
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
    "reason": "native IME API runtime probe was not reached"
  },
  "imeCompositionObserved": false,
  "candidateUiRenderingObserved": false,
  "physicalDesktopL3Observed": false,
  "evidenceBoundary": "compile-link-and-deterministic-host-engine-not-native-ime-session-composition-or-candidate-ui"
}
JSON
  printf 'FAILED: %s\n' "$reason" >&2
  exit 1
}

if [[ "$(uname -s)" != "Darwin" ]]; then
  write_skipped "SKIP: macOS NSTextInputClient build route requires macOS"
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

engine_src="moui_sun_renderer/input/ime/host_engine/native/ime_engine.c"
engine_hdr_dir="moui_sun_renderer/input/ime/host_engine/native"
shim_src="moui_sun_renderer/input/ime/macos/native/macos_ime.mm"
shim_hdr_dir="moui_sun_renderer/input/ime/macos/native"
engine_obj="$out/macos-ime-engine.o"
shim_obj="$out/macos-ime.o"
probe_obj="$out/macos-native-probe.o"
engine_test_obj="$out/macos-host-engine-test.o"
test_bin="$out/host-engine-test-macos"
probe_bin="$out/native-probe-macos"
archive="$out/libmoui_sun_macos_ime_bridge.a"

run_step() {
  local label="$1"
  shift
  printf '%s\n' "$label" >>"$build_log"
  if ! "$@" >>"$build_log" 2>&1; then
    write_failed "macOS NSTextInputClient shim compile/link failed at '$label'; see artifacts/ime-desktop/macos-build.log"
  fi
}

: >"$build_log"
run_step "Compiling shared IME host engine" \
  xcrun clang -std=c11 -O2 -Wall -Wextra -Werror -I"$engine_hdr_dir" \
  -c "$engine_src" -o "$engine_obj"
run_step "Compiling macOS NSTextInputClient Objective-C++ shim" \
  xcrun clang++ -x objective-c++ -std=c++17 -O2 -Wall -fobjc-arc \
  -I"$shim_hdr_dir" -I"$engine_hdr_dir" -c "$shim_src" -o "$shim_obj"
run_step "Archiving macOS NSTextInputClient shim" \
  ar rcs "$archive" "$shim_obj"
run_step "Compiling native IME API runtime probe" \
  xcrun clang -std=c11 -O2 -Wall -Wextra -Werror \
  -DMOUI_NATIVE_PROBE_PLATFORM='"macos"' \
  -DMOUI_NATIVE_PROBE_SYMBOL=moui_macos_ime_native_probe \
  -c scripts/ime-desktop/native_probe.c -o "$probe_obj"
run_step "Linking native IME API runtime probe with AppKit, Foundation, and Objective-C runtime" \
  xcrun clang++ -o "$probe_bin" "$engine_obj" "$shim_obj" "$probe_obj" \
  -framework AppKit -framework Foundation -lobjc -lc++ -lc++abi
run_step "Compiling deterministic pure-C IME host-engine test" \
  xcrun clang -std=c11 -O2 -Wall -Wextra -Werror -I"$engine_hdr_dir" \
  -c scripts/ime-desktop/host_engine_test.c -o "$engine_test_obj"
run_step "Linking deterministic pure-C IME host-engine test" \
  xcrun clang -o "$test_bin" "$engine_obj" "$engine_test_obj" -lm

"$test_bin" macos "$engine_report" >"$engine_log" 2>&1 \
  || write_failed "deterministic macOS IME host-engine test failed; see artifacts/ime-desktop/macos-host-engine.log"
"$probe_bin" >"$runtime_report" 2>"$runtime_log" \
  || write_failed "macOS native IME API runtime probe failed to run; see artifacts/ime-desktop/native-runtime-macos.json"

cat >"$report" <<JSON
{
  "schemaVersion": 1,
  "kind": "moui-sun-ime-desktop-build",
  "platform": "macos",
  "status": "passed",
  "reason": "",
  "route": "scripts/ime-desktop/build-macos.sh",
  "compile": {
    "status": "passed",
    "source": "$shim_src",
    "archive": "$archive",
    "compiled": true,
    "linked": true,
    "linkFlags": ["-framework AppKit", "-framework Foundation", "-lobjc", "-lc++", "-lc++abi"],
    "systemLibraries": ["AppKit", "Foundation", "objc", "c++", "c++abi"],
    "log": "$build_log"
  },
  "hostEngineTest": {
    "status": "passed",
    "report": "$engine_report",
    "log": "$engine_log"
  },
  "runtimeProbe": {
    "status": "skipped",
    "report": "$runtime_report",
    "log": "$runtime_log",
    "reason": "SKIP: native AppKit API probe completed, but this probe alone does not observe an input-method session, composition, or candidate UI rendering"
  },
  "imeCompositionObserved": false,
  "candidateUiRenderingObserved": false,
  "physicalDesktopL3Observed": false,
  "evidenceBoundary": "compile-link-and-deterministic-host-engine-not-native-ime-session-composition-or-candidate-ui"
}
JSON

echo "macOS NSTextInputClient bridge compiled/linked and deterministic host-engine test passed; runtime IME probe recorded SKIP."
