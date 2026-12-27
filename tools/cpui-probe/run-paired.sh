#!/usr/bin/env bash
# Interleaved Sun/CPUI paired measurement for the matched scenes only
# (rect, rounded, clip). Runs each side in its own process, alternating
# sides per round, so both sides see the same host conditions. Fails
# closed: the CPUI pin is re-verified before and after the CPUI builds,
# and every step must succeed. Never downloads anything itself; run
# setup.sh first.
#
# Usage: tools/cpui-probe/run-paired.sh [--rounds N] [--out DIR]
# Env:   CPUI_CARGO=/path/to/cargo (default: cargo from PATH)
#        MOON_BIN=/path/to/moon     (default: moon from PATH)
#        CPUI_CACHE_DIR             (default: $XDG_CACHE_HOME/cpui-probe)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
CARGO="${CPUI_CARGO:-cargo}"
MOON="${MOON_BIN:-moon}"
ROUNDS=3
OUT="$REPO_ROOT/artifacts/cpui-paired"

while [ $# -gt 0 ]; do
  case "$1" in
    --rounds) ROUNDS="${2:?--rounds requires a value}"; shift 2 ;;
    --out) OUT="${2:?--out requires a value}"; shift 2 ;;
    -h|--help) sed -n '1,20p' "$0"; exit 0 ;;
    *) echo "run-paired.sh: unknown argument: $1" >&2; exit 2 ;;
  esac
done

fail() { echo "run-paired.sh: BLOCKER: $*" >&2; exit 1; }

command -v "$CARGO" >/dev/null 2>&1 || [ -x "$CARGO" ] || fail "cargo not found (looked for '$CARGO'); set CPUI_CARGO"
command -v "$MOON" >/dev/null 2>&1 || [ -x "$MOON" ] || fail "moon not found (looked for '$MOON'); set MOON_BIN"
[ -f "$REPO_ROOT/tools/.cpui-src/crates/cpui-render/Cargo.toml" ] || fail "pinned CPUI source is not laid out; run tools/cpui-probe/setup.sh first"
mkdir -p "$OUT"

verify_pin() {
  local stage="$1"
  local cache_root="${CPUI_CACHE_DIR:-${XDG_CACHE_HOME:-$HOME/.cache}/cpui-probe}"
  local archive="$cache_root/downloads/cpui-1ae45c625a4f.tar.gz"
  [ -f "$archive" ] || fail "$stage: pinned archive missing at $archive"
  local actual_sha actual_size
  actual_sha="$(sha256sum "$archive" | awk '{print $1}')"
  actual_size="$(stat -c%s "$archive")"
  [ "$actual_sha" = "ec03bc562b9118043b9445204941614925db3b9aa1e7961e30c85af2c6db4a0f" ] \
    || fail "$stage: archive SHA-256 $actual_sha != pinned ec03bc562b9118043b9445204941614925db3b9aa1e7961e30c85af2c6db4a0f"
  [ "$actual_size" = "3837911" ] || fail "$stage: archive size $actual_size != 3837911"
  grep -q '1ae45c625a4f63c00e7c4814a406711393dda7bc' "$REPO_ROOT/tools/cpui-probe/pin.json" \
    || fail "$stage: pin.json is not pinned to the v0.4.3 tag commit"
  grep -q '^version = "0.4.3"' "$REPO_ROOT/tools/.cpui-src/Cargo.toml" \
    || fail "$stage: laid-out CPUI workspace version is not 0.4.3"
  grep -q '^rust-version = "1.89"' "$REPO_ROOT/tools/.cpui-src/Cargo.toml" \
    || fail "$stage: laid-out CPUI rust-version is not 1.89"
  echo "run-paired.sh: pin verified ($stage)" >&2
}

cd "$REPO_ROOT"
verify_pin "before builds"
echo "run-paired.sh: moon=$($MOON --version | head -1) cargo=$($CARGO --version)" >&2

# Correctness first: each side twice, byte-identical repeats required.
CPUI_CARGO="$CARGO" tools/cpui-probe/run.sh --correctness-only \
  --out "$OUT/cpui-correctness-1.json" >&2
CPUI_CARGO="$CARGO" tools/cpui-probe/run.sh --correctness-only \
  --out "$OUT/cpui-correctness-2.json" >&2
"$MOON" run --release tests/cpui_paired --target native -- \
  --correctness-only --json-out "$OUT/sun-correctness-1.json" >&2
"$MOON" run --release tests/cpui_paired --target native -- \
  --correctness-only --json-out "$OUT/sun-correctness-2.json" >&2

# Interleaved timing rounds: warmup 1, 7 samples, iterations 1 per side.
# Round order alternates so neither side is systematically first.
for round in $(seq 1 "$ROUNDS"); do
  if [ $(( round % 2 )) -eq 1 ]; then
    order="sun-first"
  else
    order="cpui-first"
  fi
  echo "run-paired.sh: round $round ($order)" >&2
  if [ "$order" = "sun-first" ]; then
    "$MOON" run --release tests/cpui_paired --target native -- \
      --warmup 1 --samples 7 --iterations 1 --rounds "$ROUNDS" --order "$order" \
      --json-out "$OUT/sun-round-$round.json" >&2
    CPUI_CARGO="$CARGO" tools/cpui-probe/run.sh --paired --warmup 1 --samples 7 --iterations 1 \
      --out "$OUT/cpui-round-$round.json" >&2
  else
    CPUI_CARGO="$CARGO" tools/cpui-probe/run.sh --paired --warmup 1 --samples 7 --iterations 1 \
      --out "$OUT/cpui-round-$round.json" >&2
    "$MOON" run --release tests/cpui_paired --target native -- \
      --warmup 1 --samples 7 --iterations 1 --rounds "$ROUNDS" --order "$order" \
      --json-out "$OUT/sun-round-$round.json" >&2
  fi
done

verify_pin "after builds"
echo "run-paired.sh: paired evidence written to $OUT"
