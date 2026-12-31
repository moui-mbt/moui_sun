#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root"
out="artifacts/accessibility-ios"
mkdir -p "$out"
report="$out/ios-build.json"
build_log="$out/ios-build.log"
engine_log="$out/ios-host-engine.log"
IPHONEOS_DEPLOYMENT_TARGET="${IPHONEOS_DEPLOYMENT_TARGET:-15.0}"

write_skipped() {
  local reason="$1"
  cat >"$report" <<JSON
{
  "schemaVersion": 1,
  "kind": "moui-sun-accessibility-ios-build",
  "platform": "ios",
  "status": "skipped",
  "reason": "$reason",
  "route": "scripts/accessibility-ios/build-simulator.sh",
  "compile": {
    "status": "skipped",
    "source": "moui_sun_renderer/accessibility/ios/native/ios_uikit_accessibility.mm",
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
  "kind": "moui-sun-accessibility-ios-build",
  "platform": "ios",
  "status": "failed",
  "reason": "$reason",
  "route": "scripts/accessibility-ios/build-simulator.sh",
  "compile": {
    "status": "failed",
    "source": "moui_sun_renderer/accessibility/ios/native/ios_uikit_accessibility.mm",
    "archive": "",
    "compiled": false,
    "linked": false,
    "systemLibraries": ["UIKit", "Foundation", "CoreFoundation", "objc", "c++", "c++abi"]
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
  write_skipped "SKIP: iOS UIKit accessibility build route requires macOS"
fi
if ! command -v xcrun >/dev/null 2>&1; then
  write_skipped "SKIP: iOS Xcode command-line tools are unavailable"
fi
sdk_path="$(xcrun --sdk iphonesimulator --show-sdk-path 2>/dev/null || true)"
if [[ -z "$sdk_path" ]] || [[ ! -f "$sdk_path/System/Library/Frameworks/UIKit.framework/Headers/UIKit.h" ]]; then
  write_skipped "SKIP: iPhone simulator UIKit SDK headers are unavailable"
fi
if ! xcrun --find clang++ >/dev/null 2>&1; then
  write_skipped "SKIP: iOS Objective-C++ compiler is unavailable"
fi
if [[ ! "$IPHONEOS_DEPLOYMENT_TARGET" =~ ^[0-9]+(\.[0-9]+){0,2}$ ]]; then
  echo "invalid IPHONEOS_DEPLOYMENT_TARGET: $IPHONEOS_DEPLOYMENT_TARGET" >&2
  exit 1
fi

case "$(uname -m)" in
  arm64)
    IOS_ARCH="arm64"
    ;;
  x86_64)
    IOS_ARCH="x86_64"
    ;;
  *)
    write_skipped "SKIP: unsupported host architecture for iOS simulator: $(uname -m)"
    ;;
esac

IOS_TRIPLE="${IOS_ARCH}-apple-ios${IPHONEOS_DEPLOYMENT_TARGET}-simulator"
SDK_VERSION="$(xcrun --sdk iphonesimulator --show-sdk-version)"

engine_src="moui_sun_renderer/accessibility/host_engine/native/accessibility_engine.c"
engine_hdr_dir="moui_sun_renderer/accessibility/host_engine/native"
shim_src="moui_sun_renderer/accessibility/ios/native/ios_uikit_accessibility.mm"
shim_hdr_dir="moui_sun_renderer/accessibility/ios/native"
engine_obj="$out/ios-accessibility-engine.o"
shim_obj="$out/ios-accessibility.o"
probe_obj="$out/ios-native-probe.o"
engine_test_obj="$out/ios-host-engine-test.o"
test_bin="$out/host-engine-test-ios"
probe_bin="$out/native-probe-ios"
archive="$out/libmoui_sun_ios_accessibility_bridge.a"
engine_report="$out/host-engine-ios.json"
runtime_report="$out/native-runtime-ios.json"
runtime_log="$out/native-runtime-ios.log"

{
  echo "Compiling shared host engine for ${IOS_TRIPLE}"
  xcrun clang -target "$IOS_TRIPLE" -isysroot "$sdk_path" -std=c11 -O2 \
    -Wall -Wextra -Werror -I"$engine_hdr_dir" -c "$engine_src" -o "$engine_obj"
  echo "Compiling iOS UIKit accessibility Objective-C++ shim"
  xcrun clang++ -target "$IOS_TRIPLE" -isysroot "$sdk_path" \
    -x objective-c++ -std=c++17 -O2 -Wall -Wextra -fobjc-arc \
    -I"$shim_hdr_dir" -I"$engine_hdr_dir" -c "$shim_src" -o "$shim_obj"
  echo "Archiving iOS UIKit accessibility shim"
  ar rcs "$archive" "$shim_obj"
  echo "Compiling native runtime probe"
  xcrun clang -target "$IOS_TRIPLE" -isysroot "$sdk_path" -std=c11 -O2 \
    -Wall -Wextra -Werror \
    -DMOUI_NATIVE_PROBE_PLATFORM='"ios"' \
    -DMOUI_NATIVE_PROBE_SYMBOL=moui_ios_a11y_native_probe \
    -c scripts/accessibility-desktop/native_probe.c -o "$probe_obj"
  echo "Linking native runtime probe with UIKit, Foundation, CoreFoundation, and Objective-C runtime"
  xcrun clang++ -target "$IOS_TRIPLE" -isysroot "$sdk_path" -o "$probe_bin" \
    "$engine_obj" "$shim_obj" "$probe_obj" \
    -framework UIKit -framework Foundation -framework CoreFoundation \
    -lobjc -lc++ -lc++abi
  echo "Compiling deterministic host-engine test for the simulator triple"
  xcrun clang -target "$IOS_TRIPLE" -isysroot "$sdk_path" -std=c11 -O2 \
    -Wall -Wextra -Werror -I"$engine_hdr_dir" \
    -c scripts/accessibility-desktop/host_engine_test.c -o "$engine_test_obj"
  xcrun clang -target "$IOS_TRIPLE" -isysroot "$sdk_path" -o "$test_bin" \
    "$engine_obj" "$engine_test_obj" -lm
  echo "Compiling host-native host-engine test and runtime probe"
  # The simulator binaries above are compile/link evidence only; they cannot
  # execute on the macOS build host. The host-native copies below run the
  # deterministic engine checks on this host, and run a Foundation-only
  # class probe that reports the UIKit class as unavailable off iOS.
  host_engine_obj="$out/host-native-accessibility-engine.o"
  host_test_obj="$out/host-native-host-engine-test.o"
  host_test_bin="$out/host-native-host-engine-test"
  host_probe_bin="$out/host-native-native-probe-ios"
  xcrun clang -std=c11 -O2 -Wall -Wextra -Werror -I"$engine_hdr_dir" \
    -c "$engine_src" -o "$host_engine_obj"
  xcrun clang -std=c11 -O2 -Wall -Wextra -Werror -I"$engine_hdr_dir" \
    -c scripts/accessibility-desktop/host_engine_test.c -o "$host_test_obj"
  xcrun clang -o "$host_test_bin" "$host_engine_obj" "$host_test_obj" -lm
  xcrun clang -std=gnu11 -O2 -Wall -Wextra -Werror \
    -DMOUI_NATIVE_PROBE_PLATFORM='"ios"' \
    -DMOUI_NATIVE_PROBE_SYMBOL=moui_ios_a11y_native_probe \
    -c scripts/accessibility-desktop/native_probe.c \
    -o "$out/host-native-ios-native-probe.o"
  xcrun clang -x objective-c -std=gnu11 -O2 -Wall -Wextra -Werror \
    -DMOUI_NATIVE_PROBE_PLATFORM='"ios"' \
    -DMOUI_NATIVE_PROBE_SYMBOL=moui_ios_a11y_native_probe \
    -c scripts/accessibility-ios/host_native_probe.m \
    -o "$out/host-native-ios-probe-stub.o"
  xcrun clang++ -o "$host_probe_bin" \
    "$out/host-native-ios-native-probe.o" \
    "$out/host-native-ios-probe-stub.o" \
    -framework Foundation -lobjc
} >"$build_log" 2>&1 || write_failed "iOS UIKit accessibility shim compile/link failed; see artifacts/accessibility-ios/ios-build.log"

"$host_test_bin" ios "$engine_report" >"$engine_log" 2>&1 \
  || write_failed "deterministic iOS host-engine test failed; see artifacts/accessibility-ios/ios-host-engine.log"
"$host_probe_bin" >"$runtime_report" 2>"$runtime_log" \
  || write_failed "iOS native runtime probe failed to run; see artifacts/accessibility-ios/native-runtime-ios.json"

cat >"$report" <<JSON
{
  "schemaVersion": 1,
  "kind": "moui-sun-accessibility-ios-build",
  "platform": "ios",
  "status": "passed",
  "reason": "",
  "route": "scripts/accessibility-ios/build-simulator.sh",
  "compile": {
    "status": "passed",
    "source": "$shim_src",
    "archive": "$archive",
    "compiled": true,
    "linked": true,
    "linkFlags": [
      "-framework UIKit",
      "-framework Foundation",
      "-framework CoreFoundation",
      "-lobjc",
      "-lc++",
      "-lc++abi"
    ],
    "systemLibraries": ["UIKit", "Foundation", "CoreFoundation", "objc", "c++", "c++abi"],
    "triple": "$IOS_TRIPLE",
    "sdk": "iphonesimulator $SDK_VERSION",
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

echo "iOS UIKit accessibility bridge compiled/linked for ${IOS_TRIPLE} and deterministic host-engine test passed."
