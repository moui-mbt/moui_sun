# iOS host route

The iOS route is a CPU presentation adapter plus a CoreText text bridge. It
does not add a second renderer or a MoonBit text stack: the shared Sun raster
scene is rendered by the existing CPU renderer, then handed to
`IosHostSurface`, which presents an `RgbaFrame` through
`CALayer.contents` as a premultiplied RGBA `CGImage`.

## Current status

The checked-in host matrix records iOS as `supported` at the host-route level.
The adapter, CoreText bridge, build route, simulator proof, and the
17-capability proof report are checked in. Historical pre-final PR
[#34](https://github.com/moui-mbt/moui_sun/pull/34) head
`04670be17987e01455f2096e612402967f05bcf1` CI run
`50600083489` (overall cancelled; [iOS job
`156132794316`](https://github.com/moui-mbt/moui_sun/actions/runs/50600083489/job/156132794316)).
That job observed `moon fmt --check` and 16/16 combined native tests
(`moui_sun/host/ios` 4/4 plus `tests/ios_proof` 12/12, including the six-test
legacy route/proof subset), compiled the adapter for
`arm64-apple-ios15.0-simulator` with Xcode 26.6 and the iPhoneSimulator 26.5
SDK, and passed the simulator route proof plus all 17 capability scenes on
runtime `iOS 26.2` with simulator device `iPhone 16e`. Expected, presented, and
`CALayer.contents` readback checksums were all `2412021406753178770`; the frame
read back top-down at 96x64; CoreText status was `0`.

The two simulator launches in that historical PR #34 observation produced
byte-identical raw capability reports, and the finalized
`artifacts/ios/capabilities.json` passed validation with `13` observed
capabilities, `4` bounded partial capabilities, `0` unsupported, and `0`
skipped. The scene checksums repeated identically across fresh CPU renderers
and across the two runner launches. The checked-in capability catalog, scene
gate, validator, and iOS parity mapping now promote only the bounded simulator
CPU/CoreText `AsyncImage` cell from partial to observed, changing the expected
counts to `14` observed, `3` partial (`Clip`, `TextShaping`, `EmojiText`), `0`
unsupported, and `0` skipped. The fresh exact-head CI run for this bounded
promotion is recorded in the change PR body and does not rewrite the historical
PR #34/#137 `13/4` observations. The earlier merged-main run
`50534867927` (iOS job `155929363469`, commit `f3d0b75`) observed only the
shared route smoke on runtime `iOS 26.4.1 (iPhone)`, with `6/6` legacy host
tests; this document records the simulator runtime named by the current
artifact rather than assuming a fixed runtime across runner images.

PR #137 adds a bounded in-process UIKit accessibility runtime query/action
observation to the same simulator proof. PR CI run `52857493344` at head
`ec8d70718503a7325719175d4266c4bd37a06295` (base
`a4d4b54b67596e12d1780b47b03153780e8ffaa6`, created
`2026-12-30T22:57:20Z`) passed iOS job `163630514625` on runner `1000005690`
from `22:57:44Z` to `23:05:56Z`; simulator proof step 13 ran
`22:59:55Z`-`23:05:18Z`, and strict route/capability/accessibility validation
steps 14 and 15 passed. Artifact `moui-sun-ios-proof` (`18285192136`, created
`23:05:27Z`, 3012267 bytes, SHA-256
`23ea217194e2fb1cea9e620793412e9ab8c03bb63722f0ddf9e9d06eea6774c2`)
contains raw and finalized route, capability, and accessibility reports plus
simulator metadata. This observation carries boundary
`ios-simulator-uikit-runtime-query-action-not-voiceover-not-inspector-not-screen-reader-not-physical-device-L3`;
it is not VoiceOver delivery, Accessibility Inspector or XCTest UI automation,
screen-reader certification, physical iOS/iPad L3, or route parity.

PR #34 later merged in commit `363e6096d1412bf27e5889ae21bd4c1f6c88aacc`; its
final PR head `9a1df22e1ed1faa12677483b875ac92adae90c87` passed CI run
`50604487556` attempt 1 and merged-main CI run `50606046050` attempt 1, which
carry the final simulator capability evidence with the same recorded route and
capability observations. Run `50600083489` observed the pre-final tree and is
not evidence for the merged or final tree.

This evidence boundary is simulator behavior only:
`ios-simulator-cpu-coretext-not-physical-device-L3`. It is not physical-device
L3, not a physical iPhone/iPad or App Store runtime claim, and not an iOS Metal
backend, physical GPU, or screen-reader/accessibility certification. The
current checked-in mapping has 14 observed cells covering bounded scenes on
the CPU/CoreText/UIKit `CALayer` route: `AsyncImage` is observed only for
deterministic in-memory simulation lifecycle checks, while real host async I/O
scheduling, retry/cancellation, and threaded delivery remain unobserved.
`Clip`, `TextShaping`, and `EmojiText` stay `partial` for the reasons below,
and Android/HarmonyOS capability cells remain `unknown`.

Android and HarmonyOS remain separate mobile targets. They are not covered by
this route. HarmonyOS has its own source-only CPU/ArkUI route documented in
[harmonyos-route.md](harmonyos-route.md), but it is not iOS evidence and stays
`partial`: historical merged-main CI observed host tests `9/9` twice, while the OHOS build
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
`moui_sun/gpu/metal/native/macos_coretext_text.m`. UIKit and AppKit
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
- `proof.json`, `proof-run1.json`, and `proof-run2.json` record the simulator
  route proof status, expected/presented/readback checksums, dimensions, scale,
  and CoreText status for the two launches.
- `capabilities.json` is the finalized 17-capability report;
  `capabilities-run1.json` and `capabilities-run2.json` are the raw launches.
- `a11y.json` is the finalized UIKit accessibility runtime report;
  `a11y-run1.json` and `a11y-run2.json` are the raw launches.
- `simulator-device.json` records the selected UDID, runtime identifier,
  device name/type, and selection rule.
- `simulator-evidence.json`, `simulator-evidence-run1.json`, and
  `simulator-evidence-run2.json` record bounded container resolution, report
  visibility, raw report byte lengths, and per-document repeat hashes/identity.
- `proof-console.log`, `proof-console-run1.log`, and
  `proof-console-run2.log` record the `simctl` console output.
- `MoUISunIosProof.app/` and `libmoui_sun_ios.a` are the compiled artifacts.

On a non-macOS host `bash scripts/ios/build.sh` writes
`status: "skipped"` with reason
`iOS builds require macOS with Xcode and the iPhone simulator SDK; this host is not macOS`,
prints `SKIP: iOS builds require macOS with Xcode; see artifacts/ios/build.json`,
and exits `0`. A host without `xcrun` or `xcodebuild` likewise writes an
explicit skipped reason. CI has a separate guard that rejects a skipped build
on the macOS runner, so a missing Xcode toolchain cannot masquerade as compile
evidence.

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
6. runs `moui_ios_capabilities_run` at logical 48x32 and scale 2, attaches each
   fresh CPU/CoreText scene to `IosHostSurface`, verifies the registered
   bundled `SunSmoke` CoreText fixture metrics/carets, records probes, pixel
   counts, commands, features, checksums, and boundary, and writes
   `Documents/ios-capabilities.json`;
7. runs the UIKit accessibility runtime proof: publishes the fixed six-node
   portable tree, attaches the proof `UIView` as container, verifies six
   retained `UIAccessibilityElement` objects, queries labels/traits/frames/
   values/children/container/focus, invokes the real
   `save.accessibilityActivate`, checks the one-record `Press` queue delta and
   unchanged portable tree, posts accessibility notifications without claiming
   delivery, disposes the bridge/container/registry, and writes
   `Documents/ios-a11y.json`.

The proof app resolves the sandbox `Documents` directory explicitly and fails
closed on resolution or write failure. Route proof, capability, and
accessibility report writers log exact paths, byte lengths, and write results;
a route proof write failure makes the route report `failed` and exits nonzero.

`run-simulator-proof.sh` applies bounded bootstatus (240s), install (60s per
attempt, up to 3 attempts), launch (120s), evidence collection (60s total,
including 30s container resolution and 20s report-visibility polling),
directory listing (5s), cleanup (30s), and finalizer (60s) timeouts. It boots
the first available iPhone simulator, installs the app with bounded retries,
and launches it twice. Each launch invokes
`scripts/ios/collect-simulator-evidence.mjs`, which polls
`simctl get_app_container` within the container deadline and polls
`Documents/ios-proof.json`, `Documents/ios-capabilities.json`, and
`Documents/ios-a11y.json` within the report deadline. It copies the raw reports
to `proof-runN.json`, `capabilities-runN.json`, and `a11y-runN.json`, and
distinguishes container-resolution timeout/failure from missing reports with
bounded launch/container/listing/console diagnostics. The runner requires both
launch statuses `0`, strict route and accessibility validation, canonical
equality of the route proof reports, byte equality of the raw accessibility
reports, and byte equality of the raw capability reports;
`scripts/ios/finalize-capability-report.mjs` fills exact runtime/device/build/
proof metadata and validates the finalized capability report. Cleanup
terminates and uninstalls the app. Any route proof, accessibility, capability
scene, finalization, metadata, or validation failure writes an explicit failed
proof and a skipped capability report prefixed `SKIP: the iOS simulator proof
failed before capability evidence was finalized:` and exits non-zero. Missing,
malformed, or non-pass reports are failures; a skip is accepted only for an
explicit prerequisite or genuinely unavailable UIKit runtime and is never
treated as a pass.

On a non-macOS host, `bash scripts/ios/run-simulator-proof.sh` writes
`proof.json` with `status: "skipped"`, prints and records
`SKIP: iOS simulator proof requires macOS with Xcode and CoreSimulator`, writes
`capabilities.json` with all 17 entries `skipped`, reason
`SKIP: iOS simulator proof requires macOS with Xcode and CoreSimulator`, zero
measurements, and `repeat: false` flags, then exits `0`. An unavailable
`xcrun`, a skipped build, no available CoreSimulator device, or no available
iPhone runtime each writes an explicit skip reason. The unexecuted report model
defaults to `SKIP: iOS simulator capability scenes were not executed on this
host; native logic checks and Linux builds are not iOS runtime evidence.`

CI uploads `artifacts/ios/` as artifact `moui-sun-ios-proof`. The iOS job runs
the collector and strict route/accessibility/capability validator Node tests,
then gates on `tools/validate-ios-route-report.mjs`,
`tools/validate-ios-a11y-report.mjs`, and
`tools/validate-ios-capability-report.mjs`. For simulator-executed evidence it
also requires the six raw launch reports, route canonical/byte repeat identity,
byte-identical raw capability and accessibility reports, and finalized report
status agreement. A prerequisite skip is accepted only when route, capability,
and accessibility reports are all explicitly skipped with no fabricated raw
launch reports; malformed, missing, failed, or contradictory accessibility
evidence fails the job. When the capability report is runtime-executed
(`observed` or `partial`) the job also runs the strict parity check
`node tools/validate-ios-capability-report.mjs
artifacts/ios/capabilities.json --matrix tests/parity/matrix.json`. A skipped
or unexecuted report must keep iOS matrix cells unknown and cite `gap-ios`;
that strict check is therefore not applied to the Linux-host skipped report.

## Observed simulator runtime and repeatability

Historical pre-final PR #34 head `04670be17987e01455f2096e612402967f05bcf1`, CI
run `50600083489` (overall cancelled; iOS job `156132794316` passed), artifact
`moui-sun-ios-proof`:

| Field | Observed value |
|---|---|
| Build (`build.json`) | `status: passed`; Xcode `Xcode 26.6`, SDK `iphonesimulator 26.5`, triple `arm64-apple-ios15.0-simulator`, deployment target `15.0` |
| Simulator runtime | `iOS 26.2` (`com.apple.CoreSimulator.SimRuntime.iOS-26-2`) |
| Device | `iPhone 16e` (model `iPhone`, device type `com.apple.CoreSimulator.SimDeviceType.iPhone-16e`) |
| UDID | `9BCEBB3C-0C28-41F3-AB47-A863C2F4A483` |
| Selection | first-available iPhone simulator |
| Frame | logical `48x32`, scale `2`, readback `96x64` top-down |
| Presentation route | `IosHostSurface-CPU-CoreText` |
| Route proof | expected, presented, and CALayer readback checksums all `2412021406753178770`; `presentStatus: 0`; `coreTextStatus: 0` |
| Capability report | `schemaVersion: 1`, kind `moui-sun-ios-capability-report`, suite `tests/ios_proof`, status `partial`, algorithm `fnv1a64` |
| Summary | total `17`, observed `13`, partial `4`, unsupported `0`, skipped `0` |
| Repeat | `sceneChecksumsEqualAcrossFreshRenderers: true`; `runnerTwoLaunchReportsEqual: true`; both raw launches are 10585-byte byte-identical JSON files |
| Boundary | `ios-simulator-cpu-coretext-not-physical-device-L3` |

The final merged evidence is carried by PR #34's final head `9a1df22` PR CI run
`50604487556` and merged-main CI run `50606046050` at merge commit `363e609`.
The pre-final run `50600083489` observed head `04670be` and is historical
evidence only.

### PR #137 UIKit runtime observation

PR CI run `52857493344`, head `ec8d70718503a7325719175d4266c4bd37a06295`,
base `a4d4b54b67596e12d1780b47b03153780e8ffaa6`, iOS job `163630514625`,
runner `1000005690`, artifact `moui-sun-ios-proof` `18285192136`:

| Field | Observed value |
|---|---|
| Build | Xcode `Xcode 26.6`, SDK `iphonesimulator 26.5`, triple `arm64-apple-ios15.0-simulator`, deployment target `15.0`, status `passed` |
| Simulator | runtime `iOS 26.2` (`com.apple.CoreSimulator.SimRuntime.iOS-26-2`), device `iPhone 16e`, UDID `9BCEBB3C-0C28-41F3-AB47-A863C2F4A483` |
| Route proof | status `passed`; runtime `iOS 26.2 (iPhone)`; expected/presented/readback checksums all `2412021406753178770`; readback `96x64` top-down; CoreText `0`; both launches exited `0`; raw/final reports byte-identical, 461 bytes, SHA-256 `1cd123f54f2772648f6816380b83d939f7ed1f059aef8cd1ddf16902c86eb78e` |
| Historical capability report (pre-promotion) | finalized `partial`: 13 observed, 4 partial, 0 unsupported, 0 skipped; raw launches byte-identical, 12151 bytes, SHA-256 `10c5782d463e5e3fd54578fd21e47e16d5207a462015894f6c70a34816f1558d`; finalized 24530 bytes, SHA-256 `ff0f8e555163e34f6573e747d3cad0e61c979978a3d6309bf69775b0d5c29c40` |
| Accessibility report | status `passed`; exact runtime boundary above; raw launches and finalized report byte-identical, 5589 bytes, SHA-256 `296aa08782662935962a013dbe7ef052028e57dc939b17741ca67e65f980c7a8`; digest `fnv1a64:16308198662497086047` |
| UIKit container | six retained `UIAccessibilityElement` objects in order `root`, `save`, `status`, `field`, `checkbox`, `disabled`; all expose matching container; root exposes five retained children |
| UIKit properties | `save` `Save`/`button`/`{10,10,80,30}`; `status` `Status`/`staticText`/`{10,50,180,24}`; `field` `Name`/`adjustable`/`{10,90,180,30}` with string value `Ada`; `checkbox` `Enable animations`/`selected`/`{10,130,120,30}` with boolean value `true`; `disabled` `Disabled`/`button,notEnabled`/`{10,170,80,30}`; root `{0,0,320,240}` with empty label/traits |
| Focus and notification | `field` focused through `accessibilityElementIsFocused`; engine focus request count `1` for revision `1`/`field`; two announcement and one focus notification posts observed, delivery `false` and explicitly unobserved |
| Activation and tree | real `save.accessibilityActivate` returned `YES`; queue `0 -> 1`, delta `1`, one `press` action for revision `1`/`save`; portable tree unchanged at revision `1`, six live nodes, hash before/after `4089891722668871522` |
| Cleanup | bridge/container/registry disposed; container element count after dispose `0`; retained runtime/bridge/element objects all `0`; spawned processes `0`; no leaked process |
| Artifact | 3012267 bytes; zip SHA-256 `23ea217194e2fb1cea9e620793412e9ab8c03bb63722f0ddf9e9d06eea6774c2`; created `2026-12-30T23:05:27Z` |

This is in-process simulator UIKit query/action evidence only. It does not
observe VoiceOver delivery or presentation, Accessibility Inspector/XCTest UI
automation, screen-reader interaction, physical-device/iPad L3, or mobile route
parity.

## Observed per-capability simulator results

Every row carries boundary
`ios-simulator-cpu-coretext-not-physical-device-L3`, `repeatEqual: true`,
`fnv1a64 === sceneChecksum`, and the exact commands/features below. Partial rows
use the exact `PARTIAL:` reasons in the next section. The historical PR #137
artifact observed 13 observed and 4 partial rows; the `AsyncImage` row below
reflects the current bounded promotion gate (verified by the exact-head CI run
recorded in the change PR body), while the other 16 capability rows remain
byte-identical in behavior and values.

| Capability | Status | FNV-1a64 scene checksum | Non-clear pixels | Probes `(x,y)=[r,g,b,a]` | Commands | Features |
|---|---|---:|---:|---|---|---|
| Rect | observed | `12154383016083819045` | 2560 | `(0,0)=[255,255,255,255]`; `(20,32)=[26,89,242,255]`; `(57,24)=[242,38,38,255]` | `Clear, FillRect, StrokeRect` | `rect-fill, rect-stroke` |
| RoundedRect | observed | `4628549493973496085` | 2280 | `(0,0)=[255,255,255,255]`; `(26,30)=[38,191,77,255]`; `(70,10)=[230,64,38,255]`; `(6,8)=[255,255,255,255]` | `Clear, FillRoundedRect, StrokeRoundedRect` | `rounded-rect-fill, rounded-rect-stroke, rounded-corner-radius` |
| Gradient | observed | `3558750396220216797` | 3688 | `(10,18)=[237,27,38,255]`; `(86,18)=[23,38,241,255]`; `(48,48)=[233,233,233,255]`; `(16,44)=[0,0,0,255]` | `Clear, FillRoundedRectBrush, FillRoundedRectBrush` | `linear-gradient-two-stop, radial-gradient-two-stop` |
| Shadow | observed | `13004414851892271447` | 3770 | `(4,4)=[255,255,255,255]`; `(46,26)=[38,115,230,255]`; `(46,48)=[175,175,175,255]` | `Clear, DrawShadow, FillRoundedRect` | `shadow-offset, shadow-blur-radius, shadow-alpha, shadow-behind-shape` |
| Text | observed | `1774915586850465957` | 800 | `(12,24)=[0,0,0,255]`; `(30,24)=[0,0,0,255]`; `(80,10)=[255,255,255,255]` | `Clear, DrawText` | `latin-ab-fixture-render, fixture-font-registration, coretext-measure-ab, coretext-caret-boundaries` |
| Image | observed | `3638273489132959429` | 400 | `(4,4)=[255,255,255,255]`; `(14,14)=[255,0,0,255]`; `(20,14)=[102,0,153,255]`; `(24,14)=[0,0,255,255]` | `Clear, DrawImage` | `rgba-png-data-uri-decode, image-bilinear-balanced-sampling, image-fit-contain` |
| Clip | partial | `6585553731432853789` | 3124 | `(0,0)=[255,255,255,255]`; `(18,16)=[26,89,242,255]`; `(54,18)=[38,191,77,255]`; `(80,8)=[26,89,242,255]`; `(78,30)=[242,51,38,255]`; `(80,14)=[26,89,242,255]`; `(12,12)=[26,89,242,255]`; `(20,20)=[242,51,38,255]`; `(26,26)=[38,191,77,255]`; `(90,10)=[255,255,255,255]`; `(78,10)=[26,89,242,255]`; `(86,14)=[242,51,38,255]` | `Clear, PushClip, FillRect, PopClip, PushRoundedClip, FillRect, PopRoundedClip, PushPathClip, FillRect, PopPathClip, PushTransform, PushPathClip, FillRect, PushPathClip, FillRect, PopPathClip, PopPathClip, PopTransform, PushTransform, PushPathClip, FillRect, PopPathClip, PopTransform` | `clip-rect, clip-rounded, clip-path-nonzero-mask, clip-path-nested, clip-path-transformed` |
| Transform | observed | `562367864633347541` | 1123 | `(2,2)=[255,255,255,255]`; `(32,16)=[26,115,242,255]`; `(52,12)=[26,115,242,255]`; `(64,24)=[255,255,255,255]` | `Clear, PushTransform, FillRect, PopTransform` | `transform-rotate, transform-scale, transform-translate` |
| Opacity | observed | `2768446541682275237` | 2880 | `(2,2)=[255,255,255,255]`; `(20,28)=[255,127,127,255]`; `(72,28)=[127,153,255,255]` | `Clear, PushOpacity, FillRect, PopOpacity, PushLayer, FillRect, PopLayer` | `opacity-scope-half, layer-opacity-half` |
| LayerCompositing | observed | `1797989322046442085` | 6144 | `(14,18)=[100,100,100,255]`; `(38,18)=[228,228,228,255]`; `(62,18)=[38,191,89,255]`; `(84,18)=[242,51,38,255]`; `(76,8)=[200,200,200,255]` | `Clear, FillRect, PushLayer, FillRect, PopLayer, PushLayer, FillRect, PopLayer, BeginRetainedLayer, FillRect, EndRetainedLayer, PushLayer, FillRect, PopLayer` | `layer-multiply, layer-screen, layer-retained-cache, layer-rounded-mask` |
| BlendMode | observed | `3674668317476394533` | 6144 | `(14,18)=[100,100,100,255]`; `(38,18)=[228,228,228,255]`; `(62,18)=[188,188,188,255]`; `(86,18)=[100,100,100,255]` | `Clear, FillRect, PushLayer, FillRect, PopLayer, PushLayer, FillRect, PopLayer, PushLayer, FillRect, PopLayer, PushLayer, FillRect, PopLayer` | `blend-multiply, blend-screen, blend-overlay, blend-darken` |
| FilterEffect | observed | `12500109422595472269` | 3292 | `(24,32)=[255,255,255,255]`; `(72,32)=[218,0,0,255]`; `(64,32)=[36,0,0,255]`; `(50,32)=[0,0,0,255]` | `Clear, PushFilter, FillRect, PopFilter, PushFilter, FillRect, PopFilter` | `filter-brightness-two, filter-blur-two, filter-scope` |
| PathVector | observed | `18394003595939982318` | 3444 | `(4,4)=[255,255,255,255]`; `(48,32)=[115,31,153,255]`; `(48,12)=[242,38,38,255]` | `Clear, DrawPath` | `path-moveto, path-lineto, path-quadto, path-cubic, path-close, path-fill, path-stroke` |
| ShaderEffect | observed | `4293300398703374581` | 2624 | `(12,12)=[242,13,13,255]`; `(28,12)=[13,26,242,255]`; `(68,28)=[13,209,49,255]`; `(48,8)=[0,0,0,255]` | `Clear, DrawShaderEffect, DrawShaderEffect` | `shader-checker-builtin, shader-vignette-builtin, shader-fallback-brush` |
| TextShaping | partial | `1774915586850465957` | 800 | `(12,24)=[0,0,0,255]`; `(36,28)=[0,0,0,255]`; `(20,8)=[255,255,255,255]`; `(80,10)=[255,255,255,255]` | `Clear, DrawText` | `coretext-measure-latin-ab, cpu-paragraph-layout, caret-boundaries, renderer-text-maturity-diagnostic, glyph-ink-two-glyph` |
| EmojiText | partial | `14854132450383783221` | 400 | `(4,14)=[255,0,0,255]`; `(9,14)=[255,0,0,255]`; `(10,14)=[127,255,127,255]`; `(14,14)=[127,255,127,255]`; `(24,14)=[255,255,255,255]` | `Clear, DrawText` | `colr-v0-two-layer-glyph, cpal-palette-two-colors, color-glyph-raster, colr-v0-layer-boundary-probes, emoji-fallback-diagnostic, emoji-diagnostic-exact-fields` |
| AsyncImage | observed | `3638273489132959429` | 400 | `(4,4)=[255,255,255,255]`; `(14,14)=[255,0,0,255]`; `(20,14)=[102,0,153,255]`; `(24,14)=[0,0,255,255]` | `Clear, DrawImage` | `async-loading-state, in-memory-png-completion-background-io, async-ready-rerender, async-placeholder-before-ready, async-exact-loading-ready-records, async-placeholder-stable-before-completion, async-initial-vs-ready-checksum, async-decoded-rgba-payload-completion, async-stale-duplicate-completion-rejected, async-failed-completion-rejected, async-failed-before-load-rejected, async-stale-wrong-source-completion-rejected` |

The `AsyncImage` probes are the final Ready-state pixels. The scene logic
discriminates the transition instead of only sampling the final frame: the
first render must leave an exact single `Loading` record (source, 0x0, empty
diagnostic) and a non-clear placeholder frame with exact white/red-dominant/
mixed red-blue/blue-dominant probes; a second pre-completion render must keep
the same `Loading` record snapshot, checksum, and probes; the completion must
carry a decoded 4x4 RGBA payload (row_bytes 16, 64 bytes, `background_io=true`);
applying it must leave an exact single `Ready` record at 4x4; the ready rerender
checksum must differ from the initial placeholder checksum in both
fresh-renderer executions; wrong-source, replay, and failed-after-ready
completions must be rejected with before/after record snapshots and presented
frame checksums unchanged; and a failure completion before any load request
must not create false `Loading`/`Ready` state. The initial placeholder frame
and the final Ready frame are presented through the host surface; the second
pre-completion render exercises the same fresh renderer without adding a host
presentation claim. The pinned MoUI 0.11.3 `ImageResourceRecord` exposes
source/status/width/height/diagnostic rather than request/revision/token
fields, while `RendererSession` supplies an opaque request token: the scene
drains the exact `ImageLoadRequested` token, applies Ready through that token,
requires replaying the consumed token to return `Stale` without mutation, and
also rejects a wrong-source completion and low-level replay.
These bounded simulator `AsyncImage` lifecycle observations legitimately
satisfy the capability cell on the CPU/CoreText path; real host async I/O
scheduling, retry/cancellation, and threaded delivery remain unobserved and
are not claimed. The report does not add separate placeholder pixel or checksum
fields (the discrimination is asserted in scene logic and fails closed to
`UNSUPPORTED`).

## Partial capability reasons

- `Clip`: `PARTIAL: rect, rounded, nested, and transformed NonZero path clips render through CPU masks in the Sun CPU renderer; the iOS simulator proof observes nested path clips intersecting to the inner path and a transformed path clip masking child drawing inside the triangle and excluding a bounds-only pixel, but EvenOdd fill-rule path clips remain unobserved on iOS because the pinned MoUI PathSpec carries no fill-rule field.`
- `TextShaping`: `PARTIAL: bounded Latin CoreText measurement, CPU paragraph/caret layout, and deterministic glyph-ink probes for two distinct glyph boxes are observed; complex-script shaping, kerning/ligature shaping, and emoji shaping remain unobserved.`
- `EmojiText`: `PARTIAL: bounded COLR v0/CPAL two-layer color-glyph pixels are observed at the exact red/green layer boundary, with exact color-glyph diagnostic fields for one covered glyph; full color-emoji clusters, COLR v1 paints, and glyph-ink coverage remain unobserved.` The tightened gate adds layer-boundary probes `(9,14)` (last opaque-red physical pixel) and `(10,14)` (first 50%-alpha green physical pixel) and requires exact diagnostic fields (`glyph_format`, `deterministic_color_emoji_ready`, zero missing chars, one covered glyph/cluster, 10x10 extent, fallback character `65`); a missing diagnostic or a coverage-mask fallback becomes an explicit `UNSUPPORTED` entry. The historical PR #34 run observed the three-probe gate; the tightened gate is observed only by the stacked PR CI rerun on the simulator.

## Validation commands

```sh
moon test moui_sun/host/ios tests/ios_proof --target native
node --test tools/validate-ios-capability-report.test.mjs
node tools/validate-ios-capability-report.mjs artifacts/ios/capabilities.json
node tools/validate-ios-capability-report.mjs artifacts/ios/capabilities.json \
  --matrix tests/parity/matrix.json
node --test tests/parity/matrix.test.mjs
```

The Node validator rejects malformed or missing fields, boundary drift,
command/feature drift, fabricated measurements, repeat mismatch, nonzero
CoreText text promotion, skipped/unsupported entries carrying measurements,
over-promoted partial capabilities, Android/HarmonyOS promotion, and parity
matrix evidence refs/checksum drift. A skipped or unexecuted report cannot be
validated against a matrix that maps observed iOS cells; that mismatch is
rejected.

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

The simulator artifact maps all 17 cells, but only within the bounded scenes
and boundary `ios-simulator-cpu-coretext-not-physical-device-L3`. It proves the
CPU/CoreText adapter can render, present, and read back deterministic scenes
on an iOS simulator, and it does not prove:

- physical-device presentation, physical iPhone/iPad claims, App Store runtime,
  or physical-device L3 behavior;
- an iOS Metal backend, physical GPU presentation, or iOS GPU parity (the
  route remains CPU/CoreText/UIKit `CALayer`);
- full shaping, complex scripts, kerning/ligature shaping, or emoji shaping
  (`TextShaping` remains partial);
- full color-emoji clusters, COLR v1 paints, or glyph-ink coverage
  (`EmojiText` remains partial);
- EvenOdd fill-rule path-mask clipping (`Clip` remains partial: the pinned
  MoUI `PathSpec` carries no fill-rule field, so nested and transformed
  NonZero path clips are observed but an EvenOdd rule cannot be requested);
- real host async I/O scheduling, retry/cancellation, or threaded delivery
  (the bounded simulator `AsyncImage` capability cell is observed only for
  deterministic in-memory lifecycle checks; real network and host async I/O
  remain unobserved);
- bundled-font directory discovery beyond the explicit bundle-root mapping;
- VoiceOver delivery/presentation, Accessibility Inspector/XCTest UI automation,
  screen-reader certification/interaction, or physical-device L3 for iOS UIKit
  (the bounded in-process simulator UIKit query/action observation does not
  satisfy these; `docs/accessibility.md` records it separately);
- Android or HarmonyOS presentation/capabilities; their 17 cells remain
  unknown (`gap-android`, `gap-harmonyos`), and HarmonyOS remains a separate
  source-only partial route with no OHOS build/device runtime proof.

`tests/parity/matrix.json` maps 14 iOS cells to `supported` from the checked-in
bounded simulator mapping and keeps `Clip`, `TextShaping`, and `EmojiText` as
`partial` with both their proof evidence and `gap-ios`; `AsyncImage` support is
bounded to deterministic simulator in-memory lifecycle checks. Android and
HarmonyOS stay `unknown` with their gap audits, and the mobile dimension stays
`partial`. Owner approval for `0.12.2` was recorded on 2026-12-31, and both Sun modules
are released at `0.12.2` over the released `0.12.1` baseline, with the MoUI
pin unchanged at the already-published `wzzc-dev/moui@0.11.3`; the previous
`0.12.0` release used the MoUI pin at `wzzc-dev/moui@0.11.2`. The `0.12.2`
publication, annotated tag, GitHub release, and registry resolution are
verified; no physical-device claim is made from this simulator evidence.
