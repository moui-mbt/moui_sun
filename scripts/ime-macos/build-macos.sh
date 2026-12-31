#!/usr/bin/env bash
set -euo pipefail

root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
out_dir="${1:-artifacts/ime-macos}"

if [[ "$(uname -s)" != "Darwin" ]]; then
  mkdir -p "$out_dir"
  printf '%s\n' \
    '{"status":"skipped","stage":"platform","reason":"SKIP: macOS external IME probe build requires Darwin and Apple AppKit frameworks"}' \
    > "$out_dir/build-status.json"
  exit 0
fi

mkdir -p "$out_dir"
source="$root/scripts/ime-macos/macos-external-ime-probe.mm"
binary="$out_dir/macos-external-ime-probe-macos"

if ! command -v xcrun >/dev/null 2>&1; then
  printf '%s\n' \
    '{"status":"skipped","stage":"tooling","reason":"SKIP: xcrun is unavailable on the macOS CI runner"}' \
    > "$out_dir/build-status.json"
  exit 0
fi

if ! xcrun --find clang++ >/dev/null 2>&1; then
  printf '%s\n' \
    '{"status":"skipped","stage":"tooling","reason":"SKIP: Apple clang++ is unavailable via xcrun on the macOS CI runner"}' \
    > "$out_dir/build-status.json"
  exit 0
fi

engine_src="$root/moui_sun_renderer/input/ime/host_engine/native/ime_engine.c"
shim_src="$root/moui_sun_renderer/input/ime/macos/native/macos_ime.mm"
probe_src="$source"
engine_obj="$out_dir/ime-engine.o"
shim_obj="$out_dir/macos-ime.o"
probe_obj="$out_dir/macos-external-ime-probe.o"

if ! xcrun clang -std=c11 -O2 -Wall -Wextra -Werror \
  -I"$root/moui_sun_renderer/input/ime/host_engine/native" \
  -c "$engine_src" -o "$engine_obj"; then
  printf '%s\n' \
    '{"status":"failed","stage":"tooling","reason":"macOS IME shared engine compile failed"}' \
    > "$out_dir/build-status.json"
  exit 1
fi

if ! xcrun clang++ -x objective-c++ -std=c++17 -O2 -Wall -Wextra -fobjc-arc \
  -I"$root/moui_sun_renderer/input/ime/host_engine/native" \
  -c "$shim_src" -o "$shim_obj"; then
  printf '%s\n' \
    '{"status":"failed","stage":"tooling","reason":"macOS NSTextInputClient Sun bridge compile failed"}' \
    > "$out_dir/build-status.json"
  exit 1
fi

if ! xcrun clang++ -x objective-c++ -std=c++17 -O2 -Wall -Wextra -fobjc-arc \
  -I"$root/moui_sun_renderer/input/ime/host_engine/native" \
  -c "$probe_src" -o "$probe_obj"; then
  printf '%s\n' \
    '{"status":"failed","stage":"tooling","reason":"macOS AppKit external IME probe harness compile failed"}' \
    > "$out_dir/build-status.json"
  exit 1
fi

if ! xcrun clang++ -o "$binary" \
  "$engine_obj" "$shim_obj" "$probe_obj" \
  -framework AppKit \
  -framework Foundation \
  -framework Carbon \
  -lobjc \
  -lc++ \
  -lc++abi; then
  printf '%s\n' \
    '{"status":"failed","stage":"tooling","reason":"macOS AppKit external IME probe link failed"}' \
    > "$out_dir/build-status.json"
  exit 1
fi

printf '%s\n' \
  "{\"status\":\"built\",\"stage\":\"tooling\",\"reason\":\"macOS AppKit external IME probe compiled\",\"binary\":\"$out_dir/macos-external-ime-probe-macos\"}" \
  > "$out_dir/build-status.json"
