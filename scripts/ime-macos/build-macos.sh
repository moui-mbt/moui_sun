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

xcrun clang++ \
  -x objective-c++ \
  -std=c++17 \
  -O2 \
  -Wall \
  -Wextra \
  -fobjc-arc \
  -I"$root" \
  "$source" \
  "$root/moui_sun/input/ime/macos/native/macos_ime.mm" \
  "$root/moui_sun/input/ime/host_engine/native/ime_engine.cpp" \
  -framework AppKit \
  -framework Foundation \
  -framework Carbon \
  -lobjc \
  -lc++ \
  -lc++abi \
  -o "$binary"

printf '%s\n' \
  '{"status":"built","stage":"tooling","reason":"macOS AppKit external IME probe compiled","binary":"artifacts/ime-macos/macos-external-ime-probe-macos"}' \
  > "$out_dir/build-status.json"
