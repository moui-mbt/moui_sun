#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root"
out="artifacts/accessibility-hosts"
mkdir -p "$out"
report="$out/linux-build.json"
build_log="$out/linux-build.log"
engine_log="$out/linux-host-engine.log"

write_skipped() {
  local reason="$1"
  cat >"$report" <<JSON
{
  "schemaVersion": 1,
  "kind": "moui-sun-accessibility-desktop-build",
  "platform": "linux",
  "status": "skipped",
  "reason": "$reason",
  "route": "scripts/accessibility-desktop/build-linux.sh",
  "compile": {
    "status": "skipped",
    "source": "moui_sun_renderer/accessibility/linux/native/linux_accessibility.c",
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
  "platform": "linux",
  "status": "failed",
  "reason": "$reason",
  "route": "scripts/accessibility-desktop/build-linux.sh",
  "compile": {
    "status": "failed",
    "source": "moui_sun_renderer/accessibility/linux/native/linux_accessibility.c",
    "archive": "",
    "compiled": false,
    "linked": false,
    "systemLibraries": ["atspi-2", "glib-2.0", "dbus-1"]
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

if [[ "$(uname -s)" != "Linux" ]]; then
  write_skipped "SKIP: Linux AT-SPI build route requires Linux"
fi

cc="${CC:-cc}"
if ! command -v "$cc" >/dev/null 2>&1 || ! command -v pkg-config >/dev/null 2>&1; then
  write_skipped "SKIP: Linux C compiler or pkg-config is unavailable"
fi
if ! pkg-config --exists atspi-2 glib-2.0 dbus-1; then
  write_skipped "SKIP: system AT-SPI2/GLib/D-Bus development headers are unavailable"
fi

cflags=()
while IFS= read -r token; do
  [[ -n "$token" ]] && cflags+=("$token")
done < <(pkg-config --cflags atspi-2 glib-2.0 dbus-1 | tr ' ' '\n')
libs=()
while IFS= read -r token; do
  [[ -n "$token" ]] && libs+=("$token")
done < <(pkg-config --libs atspi-2 glib-2.0 dbus-1 | tr ' ' '\n')

engine_src="moui_sun_renderer/accessibility/host_engine/native/accessibility_engine.c"
engine_hdr_dir="moui_sun_renderer/accessibility/host_engine/native"
shim_src="moui_sun_renderer/accessibility/linux/native/linux_accessibility.c"
shim_hdr_dir="moui_sun_renderer/accessibility/linux/native"
engine_obj="$out/linux-accessibility-engine.o"
shim_obj="$out/linux-accessibility.o"
probe_obj="$out/linux-native-probe.o"
engine_test_obj="$out/linux-host-engine-test.o"
test_bin="$out/host-engine-test-linux"
probe_bin="$out/native-probe-linux"
archive="$out/libmoui_sun_linux_accessibility_bridge.a"
shared="$out/libmoui_sun_linux_accessibility_bridge.so"
engine_report="$out/host-engine-linux.json"
runtime_report="$out/native-runtime-linux.json"
runtime_log="$out/native-runtime-linux.log"

{
  echo "Compiling shared host engine"
  "$cc" -std=gnu11 -Wall -Wextra -Werror -fPIC -I"$engine_hdr_dir" \
    -c "$engine_src" -o "$engine_obj"
  echo "Compiling Linux AT-SPI2 D-Bus shim"
  "$cc" -std=gnu11 -Wall -Wextra -Werror -fPIC -I"$shim_hdr_dir" -I"$engine_hdr_dir" \
    "${cflags[@]}" -c "$shim_src" -o "$shim_obj"
  echo "Archiving Linux native bridge"
  ar rcs "$archive" "$shim_obj"
  echo "Linking Linux native bridge against system AT-SPI2/D-Bus libraries"
  "$cc" -shared -Wl,--no-undefined -o "$shared" "$engine_obj" "$shim_obj" \
    "${libs[@]}" -lm -pthread
  echo "Compiling native runtime probe"
  "$cc" -std=c11 -O2 -Wall -Wextra -Werror \
    -DMOUI_NATIVE_PROBE_PLATFORM='"linux"' \
    -DMOUI_NATIVE_PROBE_SYMBOL=moui_linux_a11y_native_probe \
    -c scripts/accessibility-desktop/native_probe.c -o "$probe_obj"
  echo "Linking native runtime probe against system AT-SPI2/D-Bus libraries"
  "$cc" -o "$probe_bin" "$engine_obj" "$shim_obj" "$probe_obj" \
    "${libs[@]}" -lm -pthread
  echo "Compiling deterministic host-engine test"
  "$cc" -std=c11 -O2 -Wall -Wextra -Werror -I"$engine_hdr_dir" \
    -c scripts/accessibility-desktop/host_engine_test.c -o "$engine_test_obj"
  "$cc" -o "$test_bin" "$engine_obj" "$engine_test_obj" -lm
} >"$build_log" 2>&1 || write_failed "Linux AT-SPI shim compile/link failed; see artifacts/accessibility-hosts/linux-build.log"

"$test_bin" linux "$engine_report" >"$engine_log" 2>&1 \
  || write_failed "deterministic Linux host-engine test failed; see artifacts/accessibility-hosts/linux-host-engine.log"
"$probe_bin" >"$runtime_report" 2>"$runtime_log" \
  || write_failed "Linux native runtime probe failed to run; see artifacts/accessibility-hosts/native-runtime-linux.json"

cat >"$report" <<JSON
{
  "schemaVersion": 1,
  "kind": "moui-sun-accessibility-desktop-build",
  "platform": "linux",
  "status": "passed",
  "reason": "",
  "route": "scripts/accessibility-desktop/build-linux.sh",
  "compile": {
    "status": "passed",
    "source": "$shim_src",
    "archive": "$archive",
    "sharedLibrary": "$shared",
    "compiled": true,
    "linked": true,
    "systemLibraries": ["atspi-2", "glib-2.0", "dbus-1", "m", "pthread"],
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

echo "Linux AT-SPI bridge compiled/linked and deterministic host-engine test passed."
