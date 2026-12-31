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
  reason="${reason#SKIP: }"
  cat >"$report" <<JSON
{
  "schemaVersion": 1,
  "kind": "moui-sun-accessibility-desktop-build",
  "platform": "macos",
  "status": "skipped",
  "reason": "SKIP: $reason",
  "route": "scripts/accessibility-desktop/build-macos.sh",
  "compile": {
    "status": "skipped",
    "source": "moui_sun_renderer/accessibility/macos/native/macos_accessibility.mm",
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
    "source": "moui_sun_renderer/accessibility/macos/native/macos_accessibility.mm",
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

engine_src="moui_sun_renderer/accessibility/host_engine/native/accessibility_engine.c"
engine_hdr_dir="moui_sun_renderer/accessibility/host_engine/native"
shim_src="moui_sun_renderer/accessibility/macos/native/macos_accessibility.mm"
shim_hdr_dir="moui_sun_renderer/accessibility/macos/native"
engine_obj="$out/macos-accessibility-engine.o"
shim_obj="$out/macos-accessibility.o"
probe_obj="$out/macos-runtime-probe.o"
engine_test_obj="$out/macos-host-engine-test.o"
test_bin="$out/host-engine-test-macos"
probe_bin="$out/macos-runtime-probe-macos"
archive="$out/libmoui_sun_macos_accessibility_bridge.a"
engine_report="$out/host-engine-macos.json"
runtime_dir="$out/macos-runtime"
runtime_report="$runtime_dir/report.json"
runtime_log="$runtime_dir/run-1.log"

{
  echo "Compiling shared host engine"
  xcrun clang -std=c11 -O2 -Wall -Wextra -Werror -I"$engine_hdr_dir" \
    -c "$engine_src" -o "$engine_obj"
  echo "Compiling macOS NSAccessibility Objective-C++ shim"
  xcrun clang++ -x objective-c++ -std=c++17 -O2 -Wall -fobjc-arc \
    -I"$shim_hdr_dir" -I"$engine_hdr_dir" -c "$shim_src" -o "$shim_obj"
  echo "Archiving macOS NSAccessibility shim"
  ar rcs "$archive" "$shim_obj"
  echo "Compiling macOS NSAccessibility runtime query/action harness"
  xcrun clang++ -x objective-c++ -std=c++17 -O2 -Wall -fobjc-arc \
    -I"$engine_hdr_dir" -I"scripts/accessibility-desktop" \
    -c scripts/accessibility-desktop/macos_runtime_probe.mm -o "$probe_obj"
  echo "Linking runtime query/action harness with AppKit, Foundation, and Objective-C runtime"
  xcrun clang++ -o "$probe_bin" "$engine_obj" "$shim_obj" "$probe_obj" \
    -framework AppKit -framework Foundation -lobjc -lc++ -lc++abi
  echo "Compiling deterministic host-engine test"
  xcrun clang -std=c11 -O2 -Wall -Wextra -Werror -I"$engine_hdr_dir" \
    -c scripts/accessibility-desktop/host_engine_test.c -o "$engine_test_obj"
  xcrun clang -o "$test_bin" "$engine_obj" "$engine_test_obj" -lm
} >"$build_log" 2>&1 || write_failed "macOS NSAccessibility shim compile/link failed; see artifacts/accessibility-hosts/macos-build.log"

"$test_bin" macos "$engine_report" >"$engine_log" 2>&1 \
  || write_failed "deterministic macOS host-engine test failed; see artifacts/accessibility-hosts/macos-host-engine.log"

runtime_rc=0
node scripts/accessibility-desktop/macos-runtime-probe.mjs \
  --out "$runtime_dir" --runs 1 --binary "$probe_bin" || runtime_rc=$?
if [[ "$runtime_rc" -ne 0 ]]; then
  write_failed "macOS NSAccessibility runtime round-trip probe failed; see artifacts/accessibility-hosts/macos-runtime/report.json and run-1.log"
fi

runtime_status="$(node -e '
  const fs = require("node:fs");
  const report = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  process.stdout.write(String(report.status ?? ""));
' "$runtime_report" 2>/dev/null || true)"
if [[ "$runtime_status" == "passed" ]]; then
  runtime_probe_status="recorded"
  runtime_probe_reason=""
  evidence_boundary="macos-nsaccessibility-in-process-query-action-not-external-inspector-not-screen-reader-not-physical-desktop-L3"
elif [[ "$runtime_status" == "skipped" ]]; then
  runtime_probe_status="skipped"
  runtime_probe_reason="SKIP: macOS NSAccessibility runtime probe emitted an explicit skip; see artifacts/accessibility-hosts/macos-runtime/report.json"
  evidence_boundary="macos-nsaccessibility-compile-link-and-host-engine-runtime-probe-explicit-skip-not-external-inspector-not-screen-reader-not-physical-desktop-L3"
else
  write_failed "macOS NSAccessibility runtime round-trip probe did not produce a passed or explicit SKIP report; see artifacts/accessibility-hosts/macos-runtime/report.json"
fi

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
    "status": "$runtime_probe_status",
    "report": "$runtime_report",
    "log": "$runtime_log",
    "reason": "$runtime_probe_reason"
  },
  "screenReaderObserved": false,
  "inspectorObserved": false,
  "evidenceBoundary": "$evidence_boundary"
}
JSON

if [[ "$runtime_status" == "passed" ]]; then
  echo "macOS NSAccessibility bridge compiled/linked, deterministic host-engine test passed, and bounded runtime query/action round trip passed."
else
  echo "macOS NSAccessibility bridge compiled/linked, deterministic host-engine test passed, and bounded runtime probe emitted explicit SKIP."
fi
