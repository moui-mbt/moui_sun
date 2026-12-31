#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root"
out="artifacts/ime-desktop"
mkdir -p "$out"
report="$out/linux-build.json"
build_log="$out/linux-build.log"
engine_log="$out/linux-host-engine.log"
engine_report="$out/host-engine-linux.json"
runtime_report="$out/native-runtime-linux.json"
runtime_log="$out/native-runtime-linux.log"

write_skipped() {
  local reason="$1"
  cat >"$report" <<JSON
{
  "schemaVersion": 1,
  "kind": "moui-sun-ime-desktop-build",
  "platform": "linux",
  "status": "skipped",
  "reason": "$reason",
  "route": "scripts/ime-desktop/build-linux.sh",
  "compile": {
    "status": "skipped",
    "source": "moui_sun_renderer/input/ime/linux/native/linux_ime.c",
    "archive": "",
    "compiled": false,
    "linked": false,
    "systemLibraries": ["gtk+-3.0", "glib-2.0", "m", "pthread"]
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
  "platform": "linux",
  "status": "failed",
  "reason": "$reason",
  "route": "scripts/ime-desktop/build-linux.sh",
  "compile": {
    "status": "failed",
    "source": "moui_sun_renderer/input/ime/linux/native/linux_ime.c",
    "archive": "",
    "compiled": false,
    "linked": false,
    "systemLibraries": ["gtk+-3.0", "glib-2.0", "m", "pthread"]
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

if [[ "$(uname -s)" != "Linux" ]]; then
  write_skipped "SKIP: Linux GTK IM context build route requires Linux"
fi

cc="${CC:-cc}"
if ! command -v "$cc" >/dev/null 2>&1 || ! command -v pkg-config >/dev/null 2>&1; then
  write_skipped "SKIP: Linux C compiler or pkg-config is unavailable"
fi
if ! pkg-config --exists gtk+-3.0 glib-2.0; then
  write_skipped "SKIP: system GTK3/GLib development headers are unavailable"
fi

cflags=()
while IFS= read -r token; do
  [[ -n "$token" ]] && cflags+=("$token")
done < <(pkg-config --cflags gtk+-3.0 glib-2.0 | tr ' ' '\n')
libs=()
while IFS= read -r token; do
  [[ -n "$token" ]] && libs+=("$token")
done < <(pkg-config --libs gtk+-3.0 glib-2.0 | tr ' ' '\n')

engine_src="moui_sun_renderer/input/ime/host_engine/native/ime_engine.c"
engine_hdr_dir="moui_sun_renderer/input/ime/host_engine/native"
shim_src="moui_sun_renderer/input/ime/linux/native/linux_ime.c"
shim_hdr_dir="moui_sun_renderer/input/ime/linux/native"
engine_obj="$out/linux-ime-engine.o"
shim_obj="$out/linux-ime.o"
probe_obj="$out/linux-native-probe.o"
engine_test_obj="$out/linux-host-engine-test.o"
test_bin="$out/host-engine-test-linux"
probe_bin="$out/native-probe-linux"
archive="$out/libmoui_sun_linux_ime_bridge.a"
shared="$out/libmoui_sun_linux_ime_bridge.so"

run_step() {
  local label="$1"
  shift
  printf '%s\n' "$label" >>"$build_log"
  if ! "$@" >>"$build_log" 2>&1; then
    write_failed "Linux GTK IM context shim compile/link failed at '$label'; see artifacts/ime-desktop/linux-build.log"
  fi
}

: >"$build_log"
run_step "Compiling shared IME host engine" \
  "$cc" -std=gnu11 -O2 -Wall -Wextra -Werror -fPIC -I"$engine_hdr_dir" \
  -c "$engine_src" -o "$engine_obj"
run_step "Compiling Linux GTK3 IM context shim" \
  "$cc" -std=gnu11 -O2 -Wall -Wextra -Werror -fPIC \
  -I"$shim_hdr_dir" -I"$engine_hdr_dir" \
  "${cflags[@]}" -c "$shim_src" -o "$shim_obj"
run_step "Archiving Linux GTK3 IM context bridge" \
  ar rcs "$archive" "$shim_obj"
run_step "Linking Linux GTK3 IM context bridge against system GTK/GLib libraries" \
  "$cc" -shared -Wl,--no-undefined -o "$shared" "$engine_obj" "$shim_obj" \
  "${libs[@]}" -lm -pthread
run_step "Compiling native IME API runtime probe" \
  "$cc" -std=c11 -O2 -Wall -Wextra -Werror \
  -DMOUI_NATIVE_PROBE_PLATFORM='"linux"' \
  -DMOUI_NATIVE_PROBE_SYMBOL=moui_linux_ime_native_probe \
  -c scripts/ime-desktop/native_probe.c -o "$probe_obj"
run_step "Linking native IME API runtime probe against system GTK/GLib libraries" \
  "$cc" -o "$probe_bin" "$engine_obj" "$shim_obj" "$probe_obj" \
  "${libs[@]}" -lm -pthread
run_step "Compiling deterministic pure-C IME host-engine test" \
  "$cc" -std=c11 -O2 -Wall -Wextra -Werror -I"$engine_hdr_dir" \
  -c scripts/ime-desktop/host_engine_test.c -o "$engine_test_obj"
run_step "Linking deterministic pure-C IME host-engine test" \
  "$cc" -o "$test_bin" "$engine_obj" "$engine_test_obj" -lm

"$test_bin" linux "$engine_report" >"$engine_log" 2>&1 \
  || write_failed "deterministic Linux IME host-engine test failed; see artifacts/ime-desktop/linux-host-engine.log"
"$probe_bin" >"$runtime_report" 2>"$runtime_log" \
  || write_failed "Linux native IME API runtime probe failed to run; see artifacts/ime-desktop/native-runtime-linux.json"

cat >"$report" <<JSON
{
  "schemaVersion": 1,
  "kind": "moui-sun-ime-desktop-build",
  "platform": "linux",
  "status": "passed",
  "reason": "",
  "route": "scripts/ime-desktop/build-linux.sh",
  "compile": {
    "status": "passed",
    "source": "$shim_src",
    "archive": "$archive",
    "sharedLibrary": "$shared",
    "compiled": true,
    "linked": true,
    "systemLibraries": ["gtk+-3.0", "glib-2.0", "m", "pthread"],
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
    "reason": "SKIP: native GTK API probe completed, but no input-method session, composition, or candidate UI rendering was observed on this host"
  },
  "imeCompositionObserved": false,
  "candidateUiRenderingObserved": false,
  "physicalDesktopL3Observed": false,
  "evidenceBoundary": "compile-link-and-deterministic-host-engine-not-native-ime-session-composition-or-candidate-ui"
}
JSON

echo "Linux GTK IM context bridge compiled/linked and deterministic host-engine test passed; runtime IME probe recorded SKIP."
