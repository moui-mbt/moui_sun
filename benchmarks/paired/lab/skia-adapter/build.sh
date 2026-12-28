#!/usr/bin/env bash
# Build the lab-only Skia reference adapter against a locally provided
# Skia prebuilt package. This script never downloads anything and never
# touches the Sun production closure: the binary is written under
# artifacts/ (gitignored) and links only the Skia static libraries.
#
# Usage:
#   SKIA_PACKAGE=/path/to/package ./build.sh [output-binary]
# The package directory must contain include/ and out/Release-linux-x64/*.a
# (the layout shipped by wzzc-dev/skia release dev-6d73578a36,
# linux-Release-x64-static); system FontConfig headers/libraries are used.
# A known local layout is the sibling MoUI checkout's
# moui_skia/.skia-cache/release/<tag>/linux-Release-x64-static/package.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../../../.." && pwd)"
OUT="${1:-$REPO_ROOT/artifacts/paired/skia-adapter/skia_bench}"
SKIA_PACKAGE="${SKIA_PACKAGE:-}"

if [[ -z "$SKIA_PACKAGE" ]]; then
  echo "SKIP: skia-adapter build: SKIA_PACKAGE is not set; no Skia prebuilt package is available" >&2
  exit 2
fi
for required in \
  "$SKIA_PACKAGE/include/core/SkCanvas.h" \
  "$SKIA_PACKAGE/out/Release-linux-x64/libskia.a" \
  "/usr/include/fontconfig/fontconfig.h"; do
  if [[ ! -e "$required" ]]; then
    echo "SKIP: skia-adapter build: required Skia package file missing: $required" >&2
    exit 2
  fi
done
command -v g++ >/dev/null || { echo "SKIP: skia-adapter build: g++ is not installed" >&2; exit 2; }

LIB_DIR="$SKIA_PACKAGE/out/Release-linux-x64"
mkdir -p "$(dirname "$OUT")"
echo "skia-adapter: building $OUT against $SKIA_PACKAGE"
g++ -std=c++20 -O3 -I"$SKIA_PACKAGE" \
  "$SCRIPT_DIR/skia_bench.cpp" \
  -o "$OUT" \
  -L"$LIB_DIR" \
  -lskia -lskshaper -lskparagraph -lskunicode_icu -lskunicode_core \
  -lharfbuzz -lfreetype2 -licu -ljpeg -ljpeg16 -lpng -lzlib -lwebp -lwebp_sse41 \
  -lpiex -ljsonreader -lskcms -lexpat -lwuffs -ldng_sdk -lbentleyottmann \
  -lfreetype -lfontconfig -lpthread -ldl -lm
echo "skia-adapter: built $OUT"
