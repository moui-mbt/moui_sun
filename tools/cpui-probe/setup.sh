#!/usr/bin/env bash
# Fetch the pinned CPUI source into the external cache and lay out the
# path dependency used by tools/cpui-probe/probe. Fail closed on any
# missing pin, hash mismatch, or version mismatch. Never touches the Sun
# workspace, the sibling MoUI checkout, or system packages.
#
# Usage: tools/cpui-probe/setup.sh [--cache-dir DIR]
#   CPUI_CACHE_DIR overrides the default cache root
#   ($XDG_CACHE_HOME or ~/.cache, then /cpui-probe).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
PIN_FILE="$SCRIPT_DIR/pin.json"

while [ $# -gt 0 ]; do
  case "$1" in
    --cache-dir) CACHE_ROOT="${2:?--cache-dir requires a value}"; shift 2 ;;
    -h|--help) sed -n '1,12p' "$0"; exit 0 ;;
    *) echo "setup.sh: unknown argument: $1" >&2; exit 2 ;;
  esac
done
CACHE_ROOT="${CACHE_ROOT:-${CPUI_CACHE_DIR:-${XDG_CACHE_HOME:-$HOME/.cache}/cpui-probe}}"
SOURCE_DIR="$CACHE_ROOT/source/cpui-1ae45c625a4f63c00e7c4814a406711393dda7bc"
ARCHIVE="$CACHE_ROOT/downloads/cpui-1ae45c625a4f.tar.gz"
LINK_DIR="$REPO_ROOT/tools/.cpui-src"

require() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "setup.sh: BLOCKER: required tool '$1' is not in PATH" >&2
    exit 1
  fi
}
for tool in curl tar sha256sum node; do require "$tool"; done

PIN_JSON="$(node -e '
const fs = require("node:fs");
const pin = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
console.log(JSON.stringify({
  commit: pin.framework.tagCommit,
  release: pin.framework.release,
  rustVersion: pin.framework.workspaceRustVersion,
  archiveUrl: pin.archive.url,
  archiveSha256: pin.archive.sha256,
  archiveSize: pin.archive.sizeBytes,
}));
' "$PIN_FILE")"
COMMIT="$(printf '%s' "$PIN_JSON" | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>console.log(JSON.parse(d).commit))')"
EXPECTED_SHA="$(printf '%s' "$PIN_JSON" | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>console.log(JSON.parse(d).archiveSha256))')"
EXPECTED_SIZE="$(printf '%s' "$PIN_JSON" | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>console.log(JSON.parse(d).archiveSize))')"
EXPECTED_RUST="$(printf '%s' "$PIN_JSON" | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>console.log(JSON.parse(d).rustVersion))')"
ARCHIVE_URL="$(printf '%s' "$PIN_JSON" | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>console.log(JSON.parse(d).archiveUrl))')"

case "$COMMIT" in
  1ae45c625a4f63c00e7c4814a406711393dda7bc) ;;
  *) echo "setup.sh: BLOCKER: pin.json commit $COMMIT is not the pinned v0.4.3 tag commit" >&2; exit 1 ;;
esac

mkdir -p "$CACHE_ROOT/downloads" "$CACHE_ROOT/source"

fetch() {
  echo "setup.sh: fetching $ARCHIVE_URL"
  curl --fail --location --retry 2 --connect-timeout 30 --max-time 180 \
    --output "$ARCHIVE" "$ARCHIVE_URL"
}
if [ -f "$ARCHIVE" ]; then
  ACTUAL_SHA="$(sha256sum "$ARCHIVE" | awk '{print $1}')"
  ACTUAL_SIZE="$(stat -c%s "$ARCHIVE")"
  if [ "$ACTUAL_SHA" != "$EXPECTED_SHA" ] || [ "$ACTUAL_SIZE" != "$EXPECTED_SIZE" ]; then
    echo "setup.sh: cached archive hash/size mismatch (sha256=$ACTUAL_SHA size=$ACTUAL_SIZE); refetching" >&2
    fetch
  fi
else
  fetch
fi
ACTUAL_SHA="$(sha256sum "$ARCHIVE" | awk '{print $1}')"
ACTUAL_SIZE="$(stat -c%s "$ARCHIVE")"
if [ "$ACTUAL_SHA" != "$EXPECTED_SHA" ]; then
  echo "setup.sh: BLOCKER: archive SHA-256 $ACTUAL_SHA != pinned $EXPECTED_SHA" >&2
  exit 1
fi
if [ "$ACTUAL_SIZE" != "$EXPECTED_SIZE" ]; then
  echo "setup.sh: BLOCKER: archive size $ACTUAL_SIZE != pinned $EXPECTED_SIZE" >&2
  exit 1
fi

if [ ! -f "$SOURCE_DIR/Cargo.toml" ]; then
  rm -rf "$SOURCE_DIR"
  mkdir -p "$SOURCE_DIR"
  tar -xzf "$ARCHIVE" --strip-components=1 -C "$SOURCE_DIR"
fi
grep -q '^version = "0.4.3"' "$SOURCE_DIR/Cargo.toml" || {
  echo "setup.sh: BLOCKER: $SOURCE_DIR/Cargo.toml does not declare version 0.4.3" >&2; exit 1; }
grep -q "^rust-version = \"$EXPECTED_RUST\"" "$SOURCE_DIR/Cargo.toml" || {
  echo "setup.sh: BLOCKER: $SOURCE_DIR/Cargo.toml rust-version is not $EXPECTED_RUST" >&2; exit 1; }

# The probe depends on cpui-render by path. Cargo needs the dependency
# inside the workspace tree's parent resolution; keep the checkout in the
# external cache and symlink it under tools/.cpui-src (gitignored).
ln -sfn "$SOURCE_DIR" "$LINK_DIR"
echo "setup.sh: pinned CPUI $COMMIT ready at $SOURCE_DIR (linked as $LINK_DIR)"
