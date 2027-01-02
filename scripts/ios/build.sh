#!/usr/bin/env bash
# Reproducible iOS host-adapter and simulator-proof build.
#
# The build has two inputs:
#   1. The MoonBit native artifact for tests/ios_proof, compiled by the normal
#      Darwin toolchain. Its Mach-O objects are retagged to the iOS simulator
#      platform because MoonBit exposes a Darwin native target but no public
#      iOS target triple.
#   2. The iOS adapter sources compiled directly with the iPhone simulator SDK
#      (UIKit, QuartzCore, CoreText, Foundation, CoreFoundation, Objective-C).
#
# The result is a checked build artifact under artifacts/ios/:
#   libmoui_sun_ios.a        static library for an iOS app
#   MoUISunIosProof.app/     minimal simulator proof app
#
# Required environment:
#   IPHONEOS_DEPLOYMENT_TARGET  optional, defaults to 15.0
#   MOON_HOME                  optional, defaults to ~/.moon

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ARTIFACT_DIR="$ROOT/artifacts/ios"
OBJECT_DIR="$ARTIFACT_DIR/objects"
EXCLUDED_DIR="$ARTIFACT_DIR/excluded"
APP_DIR="$ARTIFACT_DIR/MoUISunIosProof.app"
MOON_HOME="${MOON_HOME:-$HOME/.moon}"

mkdir -p "$ARTIFACT_DIR"

if [[ "$(uname -s)" != "Darwin" ]]; then
  cat >"$ARTIFACT_DIR/build.json" <<'JSON'
{
  "schemaVersion": 1,
  "kind": "moui-sun-ios-build",
  "status": "skipped",
  "reason": "iOS builds require macOS with Xcode and the iPhone simulator SDK; this host is not macOS",
  "evidenceBoundary": "compile-and-simulator-route-not-physical-device-L3"
}
JSON
  echo "SKIP: iOS builds require macOS with Xcode; see artifacts/ios/build.json" >&2
  exit 0
fi

if ! command -v xcrun >/dev/null 2>&1; then
  cat >"$ARTIFACT_DIR/build.json" <<'JSON'
{
  "schemaVersion": 1,
  "kind": "moui-sun-ios-build",
  "status": "skipped",
  "reason": "xcrun is unavailable; install Xcode command line tools and the iPhone simulator SDK",
  "evidenceBoundary": "compile-and-simulator-route-not-physical-device-L3"
}
JSON
  echo "SKIP: xcrun is unavailable; see artifacts/ios/build.json" >&2
  exit 0
fi

if ! command -v xcodebuild >/dev/null 2>&1; then
  cat >"$ARTIFACT_DIR/build.json" <<'JSON'
{
  "schemaVersion": 1,
  "kind": "moui-sun-ios-build",
  "status": "skipped",
  "reason": "xcodebuild is unavailable; install Xcode, not just the command line tools",
  "evidenceBoundary": "compile-and-simulator-route-not-physical-device-L3"
}
JSON
  echo "SKIP: xcodebuild is unavailable; see artifacts/ios/build.json" >&2
  exit 0
fi

SDK_PATH="$(xcrun --sdk iphonesimulator --show-sdk-path)"
SDK_VERSION="$(xcrun --sdk iphonesimulator --show-sdk-version)"
IPHONEOS_DEPLOYMENT_TARGET="${IPHONEOS_DEPLOYMENT_TARGET:-15.0}"
if [[ ! "$IPHONEOS_DEPLOYMENT_TARGET" =~ ^[0-9]+(\.[0-9]+){0,2}$ ]]; then
  echo "invalid IPHONEOS_DEPLOYMENT_TARGET: $IPHONEOS_DEPLOYMENT_TARGET" >&2
  exit 1
fi

case "$(uname -m)" in
  arm64)
    IOS_ARCH="arm64"
    ;;
  x86_64)
    IOS_ARCH="x86_64"
    ;;
  *)
    echo "unsupported host architecture: $(uname -m)" >&2
    exit 1
    ;;
esac

IOS_TRIPLE="${IOS_ARCH}-apple-ios${IPHONEOS_DEPLOYMENT_TARGET}-simulator"
IOS_CC=(xcrun "-sdk" "iphonesimulator" "clang" "-target" "$IOS_TRIPLE" "-isysroot" "$SDK_PATH")
IOS_CXX=(xcrun "-sdk" "iphonesimulator" "clang++" "-target" "$IOS_TRIPLE" "-isysroot" "$SDK_PATH")

echo "Building shared MoonBit proof artifact for ${IOS_TRIPLE}"
moon build --target native --release tests/ios_proof

ARCHIVE="$ROOT/_build/native/release/build/wzzc-dev/moui_sun_tests/ios_proof/ios_proof.a"
if [[ ! -f "$ARCHIVE" ]]; then
  echo "missing MoonBit archive: $ARCHIVE" >&2
  exit 1
fi

mkdir -p "$OBJECT_DIR" "$EXCLUDED_DIR" "$APP_DIR"
find "$OBJECT_DIR" -mindepth 1 -delete
find "$EXCLUDED_DIR" -mindepth 1 -delete

(
  cd "$OBJECT_DIR"
  xcrun ar -x "$ARCHIVE"
)

# The portable shim and any macOS prebuild copies are deliberately excluded
# from the iOS link. The adapter compiled below defines every moui_ios_* symbol,
# and the CPU proof does not use the Metal backend archive.
while IFS= read -r object; do
  case "$(basename "$object")" in
    sun_ios_unavailable.o|sun_ios_accessibility_unavailable.o|sun_ios_ime_unavailable.o|macos_coretext_text.o|metal_renderer.o|metal_present_smoke.o|sun_metal_unavailable.o)
      mv "$object" "$EXCLUDED_DIR/"
      ;;
  esac
done < <(find "$OBJECT_DIR" -name '*.o' -print)

echo "Retagging Darwin Mach-O objects for ${IOS_TRIPLE}"
while IFS= read -r object; do
  node "$ROOT/scripts/ios/rewrite-macho-platform.mjs" \
    ios-simulator "$IPHONEOS_DEPLOYMENT_TARGET" "$SDK_VERSION" "$object"
done < <(find "$OBJECT_DIR" -name '*.o' -print)

echo "Compiling iOS adapter sources with the iPhone simulator SDK"
"${IOS_CXX[@]}" -std=c++17 -fobjc-arc -O2 -g \
  -I "$MOON_HOME/include" \
  -c "$ROOT/moui_sun/host/ios/native/ios_host.mm" \
  -o "$OBJECT_DIR/ios_host.o"
"${IOS_CXX[@]}" -std=c++17 -fobjc-arc -O2 -g \
  -I "$MOON_HOME/include" \
  -I "$ROOT/moui_sun_renderer/accessibility/host_engine/native" \
  -I "$ROOT/moui_sun_renderer/accessibility/ios/native" \
  -c "$ROOT/moui_sun_renderer/accessibility/ios/native/ios_uikit_accessibility.mm" \
  -o "$OBJECT_DIR/ios_uikit_accessibility.o"
"${IOS_CXX[@]}" -std=c++17 -fobjc-arc -O2 -g \
  -I "$MOON_HOME/include" \
  -I "$ROOT/moui_sun_renderer/input/ime/host_engine/native" \
  -c "$ROOT/moui_sun_renderer/input/ime/ios/native/ios_uikit_ime.mm" \
  -o "$OBJECT_DIR/ios_uikit_ime.o"
"${IOS_CC[@]}" -std=gnu11 -fno-objc-arc -O2 -g \
  -I "$MOON_HOME/include" \
  -Wno-deprecated-declarations \
  -c "$ROOT/moui_sun/gpu/metal/native/macos_coretext_text.m" \
  -o "$OBJECT_DIR/macos_coretext_text.o"

echo "Linking the simulator proof app"
"${IOS_CXX[@]}" -fobjc-arc -O2 -g \
  -I "$MOON_HOME/include" \
  -framework UIKit -framework Foundation -framework CoreGraphics \
  -framework QuartzCore -framework CoreText -framework CoreFoundation \
  -lobjc -lz \
  "$ROOT/scripts/ios/proof_app/main.m" \
  $(find "$OBJECT_DIR" -name '*.o' -print) \
  -o "$APP_DIR/MoUISunIosProof"
cp "$ROOT/scripts/ios/proof_app/Info.plist" "$APP_DIR/Info.plist"
plutil -replace MinimumOSVersion -string "$IPHONEOS_DEPLOYMENT_TARGET" \
  "$APP_DIR/Info.plist"
if command -v codesign >/dev/null 2>&1; then
  codesign --force --sign - --timestamp=none "$APP_DIR" >/dev/null
fi

echo "Archiving the static library"
xcrun libtool -static -o "$ARTIFACT_DIR/libmoui_sun_ios.a" \
  $(find "$OBJECT_DIR" -name '*.o' -print)

XCODE_VERSION_OUTPUT="$(xcodebuild -version)"
XCODE_VERSION="${XCODE_VERSION_OUTPUT%%$'\n'*}"
cat >"$ARTIFACT_DIR/build.json" <<JSON
{
  "schemaVersion": 1,
  "kind": "moui-sun-ios-build",
  "status": "passed",
  "route": "scripts/ios/build.sh",
  "evidenceBoundary": "compile-and-simulator-route-not-physical-device-L3",
  "xcode": "${XCODE_VERSION//\"/\\\"}",
  "sdk": "iphonesimulator ${SDK_VERSION}",
  "sdkPath": "${SDK_PATH//\"/\\\"}",
  "deploymentTarget": "${IPHONEOS_DEPLOYMENT_TARGET}",
  "arch": "${IOS_ARCH}",
  "triple": "${IOS_TRIPLE}",
  "imeBridgeSource": "moui_sun_renderer/input/ime/ios/native/ios_uikit_ime.mm",
  "imeBridgeObject": "artifacts/ios/objects/ios_uikit_ime.o",
  "imePortableStubExcluded": "artifacts/ios/excluded/sun_ios_ime_unavailable.o",
  "staticLibrary": "artifacts/ios/libmoui_sun_ios.a",
  "appBundle": "artifacts/ios/MoUISunIosProof.app"
}
JSON

echo "iOS build artifacts:"
echo "  $ARTIFACT_DIR/libmoui_sun_ios.a"
echo "  $APP_DIR"
