#!/usr/bin/env bash
# Host-only compile check for the HarmonyOS accessibility package sources.
#
# 1. Compiles the portable unavailable fallback against moonbit.h.
# 2. Syntax-checks the source-only ArkUI adapter against explicit host-only
#    API-contract declarations and the real shared engine header.
#
# The second check is a compile hygiene gate, not an OHOS SDK build: real OHOS
# header acceptance and runtime ArkUI behavior remain unobserved.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
MOON_HOME="${MOON_HOME:-$HOME/.moon}"
PACKAGE_DIR="$ROOT/moui_sun_renderer/accessibility/harmonyos"
PORTABLE="$PACKAGE_DIR/native/sun_harmonyos_accessibility_unavailable.c"
ADAPTER="$PACKAGE_DIR/native/harmonyos_arkui_accessibility.cpp"
STUB_INCLUDES="$ROOT/scripts/harmonyos/accessibility_syntax_stubs"
ENGINE_INCLUDE="$ROOT/moui_sun_renderer/accessibility/host_engine/native"

find_c_compiler() {
  if [[ -n "${CC:-}" ]]; then
    printf '%s\n' "$CC"
  elif command -v clang >/dev/null 2>&1; then
    printf '%s\n' clang
  elif command -v cc >/dev/null 2>&1; then
    printf '%s\n' cc
  elif command -v gcc >/dev/null 2>&1; then
    printf '%s\n' gcc
  else
    return 1
  fi
}

find_cxx_compiler() {
  if [[ -n "${CXX:-}" ]]; then
    printf '%s\n' "$CXX"
  elif command -v clang++ >/dev/null 2>&1; then
    printf '%s\n' clang++
  elif command -v c++ >/dev/null 2>&1; then
    printf '%s\n' c++
  elif command -v g++ >/dev/null 2>&1; then
    printf '%s\n' g++
  else
    return 1
  fi
}

C_COMPILER="$(find_c_compiler || true)"
if [[ -z "$C_COMPILER" ]]; then
  echo "SKIP: no C compiler is available for the portable HarmonyOS accessibility fallback check" >&2
  exit 0
fi

echo "Compile-checking the portable HarmonyOS accessibility fallback with $C_COMPILER"
"$C_COMPILER" -std=c11 -Wall -Wextra -Werror \
  -I"$MOON_HOME/include" \
  -fsyntax-only "$PORTABLE"

CXX_COMPILER="$(find_cxx_compiler || true)"
if [[ -z "$CXX_COMPILER" ]]; then
  echo "FAILED: no C++ compiler is available for the source-only ArkUI adapter syntax check" >&2
  exit 1
fi

echo "Syntax-checking the source-only ArkUI adapter with $CXX_COMPILER"
"$CXX_COMPILER" -std=c++17 -Wall -Wextra -Werror \
  -I"$ENGINE_INCLUDE" \
  -I"$STUB_INCLUDES" \
  -fsyntax-only "$ADAPTER"

echo "HarmonyOS portable fallback compile check and source-only adapter syntax check passed."
