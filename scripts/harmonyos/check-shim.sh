#!/usr/bin/env bash
# Compile-check the portable HarmonyOS shim and RGBA converter without OHOS.
#
# This is host evidence only: it never claims that an OHOS binary was built.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
MOON_HOME="${MOON_HOME:-$HOME/.moon}"
NATIVE_DIR="$ROOT/moui_sun/host/harmonyos/native"

if [[ -n "${CC:-}" ]]; then
  COMPILER="$CC"
elif command -v clang >/dev/null 2>&1; then
  COMPILER="clang"
elif command -v cc >/dev/null 2>&1; then
  COMPILER="cc"
elif command -v gcc >/dev/null 2>&1; then
  COMPILER="gcc"
else
  echo "SKIP: no C compiler (clang, cc, or gcc) is available for the portable HarmonyOS shim check" >&2
  exit 0
fi

echo "Compile-checking the portable HarmonyOS shim with $COMPILER"
"$COMPILER" -std=c11 -Wall -Wextra -Werror \
  -I"$MOON_HOME/include" \
  -I"$NATIVE_DIR" \
  -fsyntax-only \
  "$NATIVE_DIR/sun_harmonyos_unavailable.c" \
  "$NATIVE_DIR/sun_harmonyos_rgba.c"

echo "Portable HarmonyOS shim and RGBA converter compile-check passed."
