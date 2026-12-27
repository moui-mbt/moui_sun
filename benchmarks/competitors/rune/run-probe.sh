#!/bin/sh
# Bounded Rune nine-scene headless CPU probe driver.
#
# Copies the probe source into the pinned Rune checkout (outside this
# repository), builds it with the pinned Cargo.lock, runs the correctness
# gate, then the timed protocol, and writes raw JSONL artifacts outside
# the repository. Re-running is idempotent apart from the raw output
# directory, which is timestamped per invocation.
#
# Usage:
#   benchmarks/competitors/rune/run-probe.sh [--threads N] [--check-only]
#
# Environment (defaults match the verified setup):
#   RUNE_CHECKOUT    default /tmp/rune-544/repo
#   CARGO_TARGET_DIR default /tmp/rune-544/target
#   CARGO_HOME       default $HOME/.cache/rune-bench/cargo
#   RUSTUP_HOME      default $HOME/.cache/rune-bench/rustup
#   RUNE_PROBE_OUT   default /tmp/rune-544/probe-runs/<timestamp>
set -eu

THREADS=1
CHECK_ONLY=0
while [ $# -gt 0 ]; do
  case "$1" in
    --threads) THREADS="$2"; shift 2 ;;
    --check-only) CHECK_ONLY=1; shift ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
PROBE_SRC="$SCRIPT_DIR/probe/rune_nine_scene_probe.rs"
CHECKOUT="${RUNE_CHECKOUT:-/tmp/rune-544/repo}"
export CARGO_HOME="${CARGO_HOME:-$HOME/.cache/rune-bench/cargo}"
export RUSTUP_HOME="${RUSTUP_HOME:-$HOME/.cache/rune-bench/rustup}"
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-/tmp/rune-544/target}"
export CARGO_JOBS="${CARGO_JOBS:-32}"
STAMP=$(date +%Y%m%dT%H%M%S)
OUT="${RUNE_PROBE_OUT:-/tmp/rune-544/probe-runs/$STAMP}"
mkdir -p "$OUT/check" "$OUT/bench"

PIN="285d8f17119505255758223823419e1d17cfd238"
LOCK_SHA="ebe88ea1f6a6a071dc7b58347ec1e79b502d22e9270f9035a7d862bbd1d69f09"
HEAD_ACTUAL=$(git -C "$CHECKOUT" rev-parse HEAD)
LOCK_ACTUAL=$(sha256sum "$CHECKOUT/Cargo.lock" | cut -d' ' -f1)
if [ "$HEAD_ACTUAL" != "$PIN" ]; then
  echo "pin drift: $CHECKOUT HEAD is $HEAD_ACTUAL, expected $PIN" >&2; exit 1
fi
if [ "$LOCK_ACTUAL" != "$LOCK_SHA" ]; then
  echo "lock drift: $LOCK_ACTUAL, expected $LOCK_SHA" >&2; exit 1
fi

# The probe is a new example inside the pinned checkout so the build uses
# the checkout's own workspace and locked dependency set. The checkout is
# outside this repository; this copy is the only mutation of it.
cp "$PROBE_SRC" "$CHECKOUT/crates/rune/examples/rune_nine_scene_probe.rs"
cargo build --locked --release -p rune --example rune_nine_scene_probe --manifest-path "$CHECKOUT/Cargo.toml" \
  > "$OUT/build.log" 2>&1
BIN="$CARGO_TARGET_DIR/release/examples/rune_nine_scene_probe"
if [ ! -x "$BIN" ]; then echo "probe binary missing after build; see $OUT/build.log" >&2; exit 1; fi

"$BIN" check "$OUT/check" --threads "$THREADS" | tee "$OUT/check/check.jsonl"
sha256sum "$OUT"/check/*.png > "$OUT/check/png-sha256.txt"

if [ "$CHECK_ONLY" -eq 0 ]; then
  "$BIN" bench "$OUT/bench" --threads "$THREADS" | tee "$OUT/bench/bench.jsonl"
fi

# Lock must still be untouched after the build.
LOCK_AFTER=$(sha256sum "$CHECKOUT/Cargo.lock" | cut -d' ' -f1)
if [ "$LOCK_AFTER" != "$LOCK_SHA" ]; then
  echo "lock changed during probe build: $LOCK_AFTER" >&2; exit 1
fi
echo "probe artifacts: $OUT"
