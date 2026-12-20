# iOS host route

The iOS route is a CPU presentation adapter plus a CoreText text bridge. It
does not add a second renderer or a MoonBit text stack: the shared Sun raster
scene is rendered by the existing CPU renderer, then handed to
`IosHostSurface`, which presents an `RgbaFrame` through
`CALayer.contents` as a premultiplied RGBA `CGImage`.

## Current status

The checked-in host matrix records iOS as `supported` at the host-route level.
The adapter, CoreText bridge, build route, and simulator proof are checked in.
Fresh main CI run `50534867927` (iOS job `155929363469`, commit `f3d0b75`)
observed `6/6` host tests and the macOS CI job compile the adapter for
`arm64-apple-ios15.0-simulator` with Xcode 26.6 and the iPhoneSimulator 26.5
SDK, then observed the simulator proof pass on runtime `iOS 26.4.1 (iPhone)`.
The expected, presented, and `CALayer.contents` readback checksums were all
`2412021406753178770`; the frame read back top-down at 96x64, and CoreText
smoke status was `0`. See the
[CI run](https://github.com/moui-mbt/moui_sun/actions/runs/50534867927) and
[iOS job](https://github.com/moui-mbt/moui_sun/actions/runs/50534867927/job/155929363469).

This evidence boundary is simulator route behavior, not physical-device L3. It
does not promote the 17 per-capability parity cells; those remain `unknown`
until each capability has a platform-specific test or artifact.

Android and HarmonyOS remain separate mobile targets. They are not covered by
this route. HarmonyOS has its own source-only CPU/ArkUI route documented in
[harmonyos-route.md](harmonyos-route.md), but it is not iOS evidence and stays
`partial`: fresh main CI observed host tests `9/9` twice, while the OHOS build
skipped because `OHOS_NDK_HOME` was unset and no device/emulator proof was
observed.

## What is implemented

`moui_sun/host/ios/` is a native-only package:

- `ios_surface.mbt` implements `HostSurface` over a `UIView`/`CALayer`
  handle pair. It validates metrics and frame dimensions, applies the logical
  size and `contentsScale`, and presents top-down or bottom-up RGBA input.
- `coretext_bridge.mbt` is the typed CoreText boundary. It decodes platform
  font discovery, resolves face metrics, measures UTF-32 text and caret
  positions, registers bundled font data, and returns a system face name.
  Failures map to `HostError`; there is no fabricated glyph path.
- `ios_font_source.mbt` implements `HostFontSource` over an in-memory bundled
  font table and an optional app-bundle root. System font discovery comes from
  CoreText; a system face uses its CoreText file URL when available and an
  opaque `coretext:<postscript-name>` fallback key otherwise. Unreadable or
  missing keys return typed errors instead of fabricated font bytes.
- `native/ios_host.mm` is the UIKit/CALayer implementation. It is compiled
  only when the iPhone simulator SDK is available. It converts the frame to
  premultiplied RGBA bytes and retains a `CGImage` on the layer.
- `native/sun_ios_unavailable.c` is the portable fallback used by desktop and
  wasm links. It defines typed failure returns for every `moui_ios_*` symbol;
  under `TARGET_OS_IPHONE` its translation unit is empty.

The CoreText implementation reuses the accepted native bridge in
`moui_sun_renderer/metal/native/macos_coretext_text.m`. UIKit and AppKit
headers are selected by `TARGET_OS_IPHONE`, so iOS does not build a separate
text stack. The `extern "C"` iOS symbols all use the `moui_ios_` prefix.

`IosHostSurface` is not yet selected by `moui_sun_renderer::raster()`; it is a
host adapter and proof route, not the default renderer provider.

## Build route

The build is reproducible from a macOS host with Xcode:

```sh
IPHONEOS_DEPLOYMENT_TARGET=15.0 bash scripts/ios/build.sh
```

`scripts/ios/build.sh` performs these steps:

1. Selects the `iphonesimulator` SDK with
   `xcrun --sdk iphonesimulator --show-sdk-path`.
2. Selects the host architecture: `arm64` on Apple Silicon and `x86_64` on
   Intel. The clang target is
   `<arch>-apple-ios<deployment>-simulator`.
3. Builds the shared MoonBit proof package with
   `moon build --target native --release tests/ios_proof`.
4. Extracts the Darwin Mach-O archive and retags each thin 64-bit object's
   deployment-platform load command with `rewrite-macho-platform.mjs`.
   MoonBit exposes a Darwin native target, not a public iOS target triple, so
   this is the checked-in bridge between the two.
5. Compiles `native/ios_host.mm` and the shared CoreText bridge directly with
   the iPhone simulator SDK, then links a minimal UIKit proof app and archives
   `libmoui_sun_ios.a`.

Generated evidence is written under `artifacts/ios/`:

- `build.json` records the Xcode version, SDK, deployment target, arch,
  triple, and build status.
- `proof.json` records the simulator proof status, expected/presented/readback
  checksums, dimensions, scale, and CoreText status.
- `proof-console.log` records the `simctl` console output.
- `MoUISunIosProof.app/` and `libmoui_sun_ios.a` are the compiled artifacts.

On a non-macOS host the build writes `status: "skipped"` with an explicit
reason and exits successfully. CI has a separate guard that rejects a skipped
build on the macOS runner, so a missing Xcode toolchain cannot masquerade as
compile evidence.

## Simulator proof

```sh
bash scripts/ios/run-simulator-proof.sh
```

The proof app:

1. calls `moonbit_init()`;
2. renders the shared 96x64 Sun smoke scene and presents it through
   `IosHostSurface` at logical size 48x32 and scale 2;
3. compares the presented frame checksum with the shared native baseline
   `2412021406753178770`;
4. reads `CALayer.contents` back through a top-down bitmap context, tests for
   vertical inversion, and records an FNV-1a checksum;
5. runs a CoreText discovery, metrics, UTF-32 measurement, and registration
   smoke.

`run-simulator-proof.sh` boots the first available iPhone simulator, installs
the app, copies `Documents/ios-proof.json` into `artifacts/ios/proof.json`, and
exits non-zero on a checksum, dimension, orientation, or CoreText failure. If
CoreSimulator has no available runtime it writes an explicit `skipped` report.
It never treats a skip as a pass.

## Required environment

| Input | Value |
|---|---|
| Host | macOS with Xcode |
| SDK | `iphonesimulator` from the selected Xcode |
| Deployment target | `IPHONEOS_DEPLOYMENT_TARGET`, default `15.0` (the Xcode 26 floor) |
| Architecture | `arm64` simulator on Apple Silicon, `x86_64` simulator on Intel |
| MoonBit | the repository's `.moonbit-toolchain` |
| Node | 22, used by the Mach-O rewrite and proof report checks |

The app's `MinimumOSVersion` is updated from the same deployment target during
the build.

## Evidence boundary and remaining work

The proof is one shared smoke scene at one scale. It proves the CPU adapter
can render and present a deterministic frame on an iOS simulator, and that the
CoreText bridge can discover and measure a system face. It does not prove:

- physical-device presentation or L3 behavior;
- every renderer capability individually on iOS;
- an iOS Metal backend (the route is CPU/CALayer);
- bundled-font directory discovery beyond the explicit bundle-root mapping;
- Android presentation;
- HarmonyOS presentation, which has its own source-only route with host-side
  checks observed but no OHOS build/device runtime proof.

The parity matrix keeps iOS capability cells `unknown` until per-capability
evidence is mapped. A successful simulator proof is route evidence, not a
blanket claim that every parity cell is supported.
