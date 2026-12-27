#!/bin/sh
# Interleaved paired CPU benchmark: Sun cold/full-repaint vs Rune
# cold/full-frame repaint, on the seven jointly supported scenes.
#
# Workload contract (cold / full repaint, matched on both sides):
#   Sun:  SunRasterRenderer::render on a FRESH renderer per sample
#         (fresh canvas, full clear, replay every command, no retained
#         tile/damage state carried across samples).
#   Rune: CpuPainter::forget() + CpuPainter::paint() per sample
#         (retained tile hashes cleared, every tile re-rastered).
# Neither side times a retained/steady-frame damage fast path, and
# neither side mixes in an app/layout pipeline. The correctness gate
# runs before every timed sample on both sides.
#
# Schedule: per scene, 7 rounds; each round measures one Sun sample
# and one Rune sample, alternating the side measured first by round
# parity (Sun first on odd rounds, Rune first on even rounds), so
# ordering bias is balanced across the pooled samples. The order is
# recorded in the raw JSONL (`order` field).
#
# Usage:
#   benchmarks/competitors/rune/run-paired.sh [out_dir]
#
# Environment:
#   RUNE_CHECKOUT    default /tmp/rune-544/repo
#   CARGO_TARGET_DIR default /tmp/rune-544/target
#   CARGO_HOME       default $HOME/.cache/rune-bench/cargo
#   RUSTUP_HOME      default $HOME/.cache/rune-bench/rustup
#   RUNE_PAIRED_OUT  default /tmp/rune-544/paired-runs/<timestamp>
#   PAIR_ROUNDS      default 7 (minimum 7 for the pooled protocol)
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
REPO_ROOT=$(CDPATH= cd -- "$SCRIPT_DIR/../../.." && pwd)
CHECKOUT="${RUNE_CHECKOUT:-/tmp/rune-544/repo}"
# The pinned Rune toolchain lives outside the default PATH (see
# run-probe.sh); make the driver self-contained.
export PATH="$HOME/.cache/rune-bench/cargo/bin:$PATH"
export CARGO_HOME="${CARGO_HOME:-$HOME/.cache/rune-bench/cargo}"
export RUSTUP_HOME="${RUSTUP_HOME:-$HOME/.cache/rune-bench/rustup}"
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-/tmp/rune-544/target}"
export CARGO_JOBS="${CARGO_JOBS:-32}"
PIN="285d8f17119505255758223823419e1d17cfd238"
LOCK_SHA="ebe88ea1f6a6a071dc7b58347ec1e79b502d22e9270f9035a7d862bbd1d69f09"
ROUNDS="${PAIR_ROUNDS:-7}"
case "$ROUNDS" in ''|*[!0-9]*) echo "PAIR_ROUNDS must be an integer >= 7" >&2; exit 2 ;; esac
if [ "$ROUNDS" -lt 7 ]; then echo "PAIR_ROUNDS must be >= 7" >&2; exit 2; fi

STAMP=$(date +%Y%m%dT%H%M%S)
OUT="${1:-${RUNE_PAIRED_OUT:-/tmp/rune-544/paired-runs/$STAMP}}"
mkdir -p "$OUT"
SUN_BIN="$REPO_ROOT/benchmarks/competitors/rune/sun-paired/_build/native/release/build/moui_sun_rune_paired_sun.exe"
RUNE_BIN="$CARGO_TARGET_DIR/release/examples/rune_nine_scene_probe"

verify_pins() {
  HEAD_ACTUAL=$(git -C "$CHECKOUT" rev-parse HEAD)
  LOCK_ACTUAL=$(sha256sum "$CHECKOUT/Cargo.lock" | cut -d' ' -f1)
  if [ "$HEAD_ACTUAL" != "$PIN" ]; then
    echo "pin drift: $CHECKOUT HEAD is $HEAD_ACTUAL, expected $PIN" >&2; exit 1
  fi
  if [ "$LOCK_ACTUAL" != "$LOCK_SHA" ]; then
    echo "lock drift: $LOCK_ACTUAL, expected $LOCK_SHA" >&2; exit 1
  fi
}
verify_pins

# Build both sides in release. The Sun harness is a standalone module
# outside the root workspace; the Rune probe is copied into the pinned
# checkout as an example, exactly as run-probe.sh does.
(cd "$SCRIPT_DIR/sun-paired" && moon build --target native --release > "$OUT/sun-build.log" 2>&1)
if [ ! -x "$SUN_BIN" ]; then echo "Sun paired binary missing; see $OUT/sun-build.log" >&2; exit 1; fi
cp "$SCRIPT_DIR/probe/rune_nine_scene_probe.rs" "$CHECKOUT/crates/rune/examples/rune_nine_scene_probe.rs"
cargo build --locked --release -p rune --example rune_nine_scene_probe --manifest-path "$CHECKOUT/Cargo.toml" \
  > "$OUT/rune-build.log" 2>&1
if [ ! -x "$RUNE_BIN" ]; then echo "Rune probe binary missing; see $OUT/rune-build.log" >&2; exit 1; fi
verify_pins

# Host metadata (recorded before any timing, never timed).
{
  printf '{"kind":"paired-host","cpu_model":"%s","os":"%s","arch":"%s","nproc":%s,"load_average":"%s"}\n' \
    "$(grep -m1 'model name' /proc/cpuinfo | cut -d: -f2- | sed 's/^[[:space:]]*//;s/"/\\"/g')" \
    "$(uname -s)" "$(uname -m)" "$(nproc)" "$(cut -d' ' -f1-3 /proc/loadavg)"
  "$SUN_BIN" check >/dev/null 2>&1 || { echo "Sun pre-flight correctness gate failed" >&2; exit 1; }
  printf '{"kind":"paired-preflight","sun":"check-passed","rune":"paired-one-gate-per-sample"}\n'
} > "$OUT/host.jsonl"

SCENES="rect rounded gradient shadow image clip layer"
: > "$OUT/samples.jsonl"
for scene in $SCENES; do
  round=1
  while [ "$round" -le "$ROUNDS" ]; do
    if [ $((round % 2)) -eq 1 ]; then
      # Odd rounds: Sun first, then Rune.
      "$SUN_BIN" paired-one "$scene" | tail -n 1 | sed "s/}$/,\"side\":\"sun\",\"round\":$round,\"order\":\"sun-first\"}/" >> "$OUT/samples.jsonl"
      "$RUNE_BIN" paired-one "$scene" "$OUT" --threads 1 | tail -n 1 | sed "s/}$/,\"side\":\"rune\",\"round\":$round,\"order\":\"sun-first\"}/" >> "$OUT/samples.jsonl"
    else
      # Even rounds: Rune first, then Sun.
      "$RUNE_BIN" paired-one "$scene" "$OUT" --threads 1 | tail -n 1 | sed "s/}$/,\"side\":\"rune\",\"round\":$round,\"order\":\"rune-first\"}/" >> "$OUT/samples.jsonl"
      "$SUN_BIN" paired-one "$scene" | tail -n 1 | sed "s/}$/,\"side\":\"sun\",\"round\":$round,\"order\":\"rune-first\"}/" >> "$OUT/samples.jsonl"
    fi
    round=$((round + 1))
  done
done
verify_pins
node "$SCRIPT_DIR/pool-paired.mjs" "$OUT/samples.jsonl" "$OUT/pooled.json"
sha256sum "$OUT/samples.jsonl" "$OUT/pooled.json" > "$OUT/sha256.txt"
echo "paired artifacts: $OUT"
