#!/usr/bin/env bash
# Build and run the standalone CPUI probe. Fails closed when cargo is
# missing or the pinned source has not been laid out by setup.sh.
# Never downloads anything itself.
#
# Usage: tools/cpui-probe/run.sh [--render|--bench] [--warmup N] [--samples N]
#                               [--iterations N] [--out PATH] [--png-dir DIR]
# Env:   CPUI_CARGO=/path/to/cargo  (default: cargo from PATH)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
PROBE_DIR="$SCRIPT_DIR/probe"
LINK_DIR="$REPO_ROOT/tools/.cpui-src"
CARGO="${CPUI_CARGO:-cargo}"

if ! command -v "$CARGO" >/dev/null 2>&1 && [ ! -x "$CARGO" ]; then
  echo "run.sh: BLOCKER: cargo not found (looked for '$CARGO'). Install Rust >= 1.89" >&2
  echo "run.sh: (e.g. rustup toolchain install 1.89) and set CPUI_CARGO if it is not in PATH." >&2
  exit 1
fi
if [ ! -f "$LINK_DIR/crates/cpui-render/Cargo.toml" ]; then
  echo "run.sh: BLOCKER: pinned CPUI source is not laid out at $LINK_DIR" >&2
  echo "run.sh: run tools/cpui-probe/setup.sh first." >&2
  exit 1
fi
if [ ! -f "$REPO_ROOT/tools/cpui-probe/fonts/Inter-Regular.ttf" ]; then
  echo "run.sh: BLOCKER: bundled fonts missing under tools/cpui-probe/fonts/" >&2
  exit 1
fi

cd "$REPO_ROOT"
echo "run.sh: cargo=$($CARGO --version) rustc=$(rustc --version 2>/dev/null || echo unknown)" >&2
exec "$CARGO" run --release --manifest-path "$PROBE_DIR/Cargo.toml" -- "$@"
