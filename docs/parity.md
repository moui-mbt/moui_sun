# Sun parity evidence matrix

This document describes the P0 parity evidence skeleton under `tests/parity`.
It is intentionally a skeleton: it records what this repository can prove
today, reports visual numbers only when paired pixel artifacts exist, and does
not change the existing release or visual gate.

## What is in the skeleton

- `tests/parity/matrix.json` is the machine-readable evidence matrix. It has
  one row for each of the 17 capabilities in `checks/capabilities.json` and one
  cell for each of the six target platforms.
- `tests/parity/run.mjs` reads the matrix, validates it, runs the available
  MoonBit suites for the current host, and writes a JSON report plus a Markdown
  summary.
- `tests/parity/baseline.mjs` recomputes avg/worst from paired Sun/reference
  pixel artifacts. If those artifacts do not exist it reports `skipped` and
  explains how to produce them. It never turns a checked-in hash baseline into
  an invented percentage.
- `tests/parity/skia_matrix` is the checked-in optional Skia reference package.
  It mirrors the Sun fixture matrix through native `moui_skia_renderer` output,
  pins the `0.11.3` Skia dependencies, stays outside `moon.work` and the
  default runtime closure, and runs only when explicitly selected with
  `--renderer skia`.
- The `tests/parity/lib/` modules contain the matrix parser, report aggregator,
  runner, and baseline helpers exercised by the Node unit tests.
- `tests/text_conformance`, `tests/text_v2`, `tests/text_v3`, `tests/text_v4`,
  and `tests/text_v5` are the five executable text evidence suites.
  `tests/text_conformance` covers CJK, emoji
  clusters, bidi runs, combining marks, line breaking, and font fallback with
  generated in-memory faces. `tests/text_v2` covers the shared bidi plan and
  grapheme-cluster mapping, paired ASCII bracket mirroring, renderer visual
  order and caret mapping, lazy COLR v0 + CPAL v0/v1 layer masks and alpha
  compositing, malformed/absent monochrome fallback, color diagnostics, and
  pixel determinism. `tests/text_v3` covers a bounded UAX #9 embedding,
  override, and isolate level subset, level-aware reordering, canonical
  paired-bracket and glyph mirroring, BD16 canonical-equivalence regression
  fixtures and the 63-element stack limit with fail-closed empty pairing on
  overflow, Unicode 16 BN/LRM/RLM/ALM classes, renderer caret consumption, and
  bounded COLR v1 solids, gradients, layer lists, glyph clips, transforms,
  foreground paint, alpha, and malformed fallback. `tests/text_v4` covers
  bounded COLR v1 `PaintColrGlyph` format 11 reuse and `PaintComposite` format
  32 Porter-Duff modes 0..12 including `COMPOSITE_PLUS`, ordered
  backdrop/source evaluation, inherited clips and transforms, nested layer
  z-order, malformed/cycle/depth/invalid-offset failures, unsupported modes
  13..27 fail-closed monochrome fallback, and repeat-identical pixels and
  reports. `tests/text_v5` covers bounded COLR v1 ClipList format 1 and static
  ClipBox format 1 clipping, inclusive glyph ranges, intersection with
  PaintGlyph outlines, PaintTransform movement, and outer frame clips,
  boundary pixels, outside-range behavior, and typed fail-closed
  malformed/format-2 cases. Each suite writes byte-stable JSON and Markdown
  reports; Linux CI runs all five suites twice and byte-compares the reports.
  The separate `tests/text_shaping` suite writes 16 deterministic
  scripted shaping-contract cases, while matching-host proof scripts link only
  system HarfBuzz, CoreText, or DirectWrite and validate native report
  structure and observed metadata. See `docs/text-conformance.md` for the
  commands, schemas, fixture policy, and remaining gaps.

The official Unicode 16.0.0 fixture executable `tests/text_bidi_conformance`
adds bounded single-paragraph, single-line UAX #9 evidence: `BidiTest.txt`
770,241/770,241 expanded cases and `BidiCharacterTest.txt` 91,707/91,707
cases pass with zero failures, result checksum `62a9f7d6d67bd39e`, and
repeat-identical native stdout. The generated table covers 1,114,112
DerivedBidiClass codepoints (0 mismatches, 1,239 ranges), 128 brackets, 428
mirrors, and 32 merged BN ranges (4,016 codepoints); provenance and derived
fixture SHA-256 values are in `scripts/text-bidi/unicode-provenance.json`.
Local double-run artifact report SHA-256 is
`e188fd5110ef3bbbeeb8180cca9ccbe476cb7e58bd3f45c49df089dee68f377d`,
summary SHA-256 is
`0bd7544b292f58c4d53c544a81342e195d3803d2f7991d1727296e91e9c9cb75`, and
the generated table SHA-256 is
`00d717bb8d20b5a473daf427b019ea64c8b19f985c22e306b2a03c086be9cdbf`.
Linux CI runs the native executable twice, the fail-closed Node runner twice,
and the artifact validator, and uploads
`moui-sun-linux-text-bidi-conformance-evidence`. This is fixture conformance
through L2 only, not full UBA, multi-paragraph P1-P3, overflow-edge, L3/L4
glyph rendering, shaping/paragraph layout, COLR/emoji, host-glyph identity,
ICU/HarfBuzz parity, physical-desktop L3, timing, or competitor parity.

The checked-in capability list is the provider catalog at
`checks/capabilities.json`, which is itself checked against
`sun_feature_capabilities()` by `tools/capabilities`. If the provider adds or
removes a capability, both the catalog and this matrix must change together.

## Platform scope

The six P0 target platforms are exactly:

1. macOS
2. iOS
3. Windows
4. Android
5. HarmonyOS
6. Linux

WASM/web is not a seventh platform column in this six-platform skeleton. A
separate wasm-gc CPU route now exists (see [wasm-route.md](wasm-route.md));
`tests/wasm_smoke/run.mjs` builds it and presents through the Node fake
canvas2d host surface, while `scripts/run-wasm-browser-smoke.mjs` executes the
same scene in headless Linux Chrome against a real DOM Canvas2D canvas with
`putImageData` and `getImageData`. Both compare output against the native
reference checksum. The evidence is recorded under `matrix.json`
`wasmWebEvidence`, not as an extra platform or as a mobile cell. Do not promote
mobile cells from this route.

The current executable evidence routes are:

| Platform | Route today | Evidence boundary |
|---|---|---|
| macOS | `sun_cpu` fallback; internal `sun_metal` when a compatible native surface and Metal probe succeed, else internal Vulkan when its probe succeeds | Native CI and macOS host-smoke behavior evidence; fresh PR #150 CI run `53067211883` (terminal `success`, macOS job `164326019810`, artifact `18372098646`, probe head `b2d3613`, fresh base `acc9bb4`) observed bounded Metal GPU-command timing twice on hosted `macos-latest` (`Apple Paravirtual device`, registryID `4294967697`, OS `26.7.3` build `25G342`, Xcode `26.6`, Metal SDK `26.5`) for all six shared scenes with repeat-identical correctness hashes/non-clear pixels, real command-buffer GPU timestamps, separate CPU-submit timings, complete cleanup, and explicit `present-latency-unobserved`, under `macos-hosted-runner-metal-gpu-timestamp-present-latency-not-physical-hardware-not-physical-desktop-L3`; this does not establish physical GPU hardware or physical-desktop L3 |
| Windows | `sun_cpu` through the MoUI host CPU-present target; internal D3D12 first when its probe succeeds, then internal Vulkan and GLES through portable paths. D3D12 has legacy offscreen proof and a hidden-Win32-HWND DXGI swapchain route: historical pre-rebase PR #37 CI run `50657952269` (Windows job `156314066876`, code commit `0c82cbd` on old base `c576cfb`) observed hidden-HWND WARP presentation twice under boundary `hidden-hwnd-warp-not-physical-desktop-L3` with WARP `Microsoft Basic Render Driver`, 4 presented frames, readback/repeat checksum `6107042109939097997`, and resize `40x24` checksum `16119681303077079437` on that pre-rebase tree only. Historical merged-main CI run `50534867927` (job `155929363640`, commit `f3d0b75`) observed repeat-identical checksums for the 11 accepted shared offscreen fill/clip/transform/opacity/proof-only texture scenes matching GLES, while five stroke fixtures gate-rejected to CPU; historical pre-rebase PR #37 CI run `50657952269` Windows job `156314066876` (code commit `0c82cbd` on old base `c576cfb`) also re-observed the offscreen WARP smoke pass with legacy checksum `17774717492367158877`, the same 11 accepted shared scenes repeat-identical matching GLES, and five strokes `gate-rejected-cpu-fallback` on that pre-rebase tree only; current-tree PR CI run `53075719699` (Windows job `164353507489`, head `60653ca`, artifact `moui-sun-windows-behavior-evidence` id `18375187807`, 17004 bytes) observed D3D12 package `26/26`, D3D12 smoke `2/2`, and all 19 shared fixtures passed repeat-identically including the five strokes with exact Vulkan/GLES checksum and non-clear equality on `Microsoft Basic Render Driver` WARP under `offscreen-warp-not-physical-desktop-L3`; Windows Vulkan/GLES runtime device probes remain unobserved and emitted exact loader SKIPs (`SKIP: MoUI Vulkan whitebox skipped: Vulkan loader missing`, `SKIP: MoUI Vulkan proof skipped: Vulkan loader not found`, `SKIP: MoUI GLES whitebox skipped: GLES loader missing: system EGL/GLES backend is not compiled for this host`, `SKIP: MoUI GLES proof skipped: GLES loader not found`), while unavailable hosts report explicit SKIP with stage diagnostics. PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739` | Native CI plus D3D12 offscreen WARP/hardware and hidden-HWND WARP virtual-window behavior evidence or explicit SKIP; not physical-desktop L3 or physical GPU hardware |
| Linux | `sun_cpu` through the MoUI host CPU-present target; internal Vulkan then GLES render their supported visual subsets offscreen and through virtual X11 windows when probes succeed, with one-shot CPU fallback. Both share the backend-neutral feature/texture proof contract. Historical pre-rebase PR #37 CI run `50657952269` (Linux job `156314066959`, code commit `0c82cbd` on old base `c576cfb`) observed Vulkan and GLES offscreen smoke passes (legacy checksums `6107042109939097997` and `13094778244054615789`, each with 16 repeat-identical features), plus Vulkan X11 swapchain and GLES EGL X11 window-surface presentation twice under Xvfb (`:99`, screen `320x240x24`) on Mesa llvmpipe, with 4 frames, readback/repeat checksum `6107042109939097997`, resize checksum `16119681303077079437`, and repeat-identical reports under `xvfb-llvmpipe-virtual-window-not-physical-desktop-L3` on that pre-rebase tree only. PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739` | Native CI plus llvmpipe offscreen and Xvfb virtual-window proof behavior evidence; not physical-desktop L3 or physical GPU hardware |
| iOS | `IosHostSurface` CPU present route plus the shared CoreText bridge; `scripts/ios/run-simulator-proof.sh` runs the route proof and 17 deterministic CPU/CoreText capability scenes twice. The bounded iOS UIKit `UITextInput` adapter, Objective-C++ bridge, portable unavailable stub, and `scripts/ime-ios/` runner/validator route add an in-process simulator composition proof over shared host-engine platform code `4`. | `supported` at route level; historical pre-final PR #34 head `04670be17987e01455f2096e612402967f05bcf1` CI run `50600083489` (attempt 1 cancelled overall; iOS job `156132794316` passed) observed Xcode 26.6 / iPhoneSimulator 26.5 compiling `arm64-apple-ios15.0-simulator`, the route proof on `iOS 26.2` / `iPhone 16e` with checksum `2412021406753178770` and CoreText status `0`, and a repeat-identical capability report mapping 13 iOS cells `supported` and 4 bounded `partial` cells (`Clip`, `TextShaping`, `EmojiText`, `AsyncImage`) under boundary `ios-simulator-cpu-coretext-not-physical-device-L3` on that pre-final tree only; historical pre-rebase PR #37 CI run `50657952269` (job `156314066661`, code commit `0c82cbd` on old base `c576cfb`) observed combined native tests `16/16` but emitted `SKIP: CoreSimulator has no available devices; install an iOS simulator runtime in Xcode` on that pre-rebase tree only. PR #34 later merged as `363e6096d1412bf27e5889ae21bd4c1f6c88aacc` after final head `9a1df22e1ed1faa12677483b875ac92adae90c87` passed PR CI run `50604487556` and merged-main CI run `50606046050`; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`. PR #188 code-head CI run `53208989464` iOS job `164773307114` at head `0629b3e886f60a9d073a2ff1ee96a6db98083f90` observed the bounded UIKit `UITextInput` bridge object included in the simulator archive, the portable stub excluded, and two repeat-identical in-process composition runs with zero retained handles, objects, and callback/cleanup errors under pass boundary `ios-hosted-simulator-sun-uikit-text-input-ime-bridge-in-process-composition-not-system-keyboard-not-external-ime-not-physical-device-L3`; this is not physical-device L3, an iOS Metal backend, system keyboard/external IME delivery, candidate-window UI, VoiceOver, OS keyboard focus, or full mobile input parity |
| Android | `AndroidHostSurface` CPU present route plus the JNI `android.text` bridge and managed-emulator Activity/JNI harness; `scripts/android/build.sh` builds both ABIs and compiles/links the internal GLES native object against system EGL/GLESv2; `scripts/android/build-proof-apk.sh` builds and verifies the x86_64 proof APK; GLES host-simulated smoke is labeled `offscreen-gles-android-host-sim` | `partial`; historical pre-rebase PR #37 CI run `50657952269` (job `156314067014`, code commit `0c82cbd` on old base `c576cfb`) observed host tests `1024/1024`, GLES package `12/12`, presentation whitebox `11/11` on the host-simulated/compile-only route, both NDK ABI compiles, the host JVM/JNI checksum `2412021406753178770`, and a verified APK (SHA-256 `51d859d4675bcabb0ab3d5ee6d9a7fb2e7734bec957f4a0dcacb5c0c9c32ca5f`) on that pre-rebase tree only, but the managed-emulator run emitted `SKIP: /dev/kvm exists but is not readable/writable by runner; KVM acceleration is unavailable to this host user` under `emulator-route-level-not-physical-device-L3`, so runtime presentation/text and per-capability cells remain unobserved/`unknown`; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739` |
| HarmonyOS | `HarmonyOsHostSurface` source-only CPU/ArkUI route plus the typed ArkGraphics2D text bridge | `partial`; historical pre-rebase PR #37 CI run `50657952269` (job `156314066976`, code commit `0c82cbd` on old base `c576cfb`) observed host tests `9/9` twice and portable shim/RGBA/text/shared smoke checks pass on that pre-rebase tree only, but the OHOS build emitted `SKIP: OHOS_NDK_HOME is not set; the HarmonyOS NDK/DevEco toolchain is unavailable on this host (SKIP: no OHOS build observed)` and `runtimeObserved` remained false, so no OHOS build/link or device/emulator runtime proof has been observed and per-capability cells stay `unknown`; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739` |

macOS Metal does not promote any parity cell beyond the CPU route. The bounded
hosted-runner Metal timing evidence measures `MTLCommandBuffer` GPU-command
duration and separate CPU-submit duration for the six shared scenes, but it has
no `CAMetalLayer` drawable or `addPresentedHandler` path, records explicit
`present-latency-unobserved` fields, and does not claim physical GPU hardware,
physical-desktop L3, `presentMs`, competitor parity, superiority, ADR gate
pass, timing gate pass, or cross-backend pixel parity. Metal remains `partial`.

Current-tree PR CI run `53075719699` (Windows job `164353507489`, head
`60653ca`, artifact `moui-sun-windows-behavior-evidence` id `18375187807`,
17004 bytes, created `2027-01-01T02:30:53Z`, steps 32 `Run D3D12 proof smoke`
and 34 `Upload Windows behavior evidence` succeeded) observed `26/26` D3D12
package tests, `2/2` D3D12 smoke tests, and `13/13` Windows smoke checks. Its
offscreen WARP run on `Microsoft Basic Render Driver` (vendor `0x1414`, device
`0x008c`, feature level `11.0`) under `offscreen-warp-not-physical-desktop-L3`
passed legacy proof checksum `17774717492367158877` with 436 non-clear pixels,
and all 19 shared fixtures passed repeat-identically, including the five shared
strokes whose checksums and non-clear counts exactly match the recorded Vulkan
and GLES values. The overall PR run conclusion was `failure` because Android
job `164353507503` step 20 booted software-TCG in `474` seconds and then failed
managed presentation (`status 4`, checksums `0` versus expected
`2412021406753178770`, readback `0x0` versus `96x64`); this is an honest
Android runtime failure, not a pass or SKIP-as-pass.

Vulkan cannot promote a platform cell beyond the CPU route's evidence. The
matrix records it separately under `vulkanEvidence` with the shared
`gpu-proof-contract` and `vulkan-proof` evidence, and cites `vulkan-proof` only
on Linux cells for rect, rounded rect, and gradient. The shared offscreen
fixtures add pixel checksums for strokes, rectangular clip (including nested and
clip-under-transform cases), affine transform, nested opacity, nested
opacity-under-transform, and a proof-only RGBA8 texture/composite path with a
clipped case. `vulkanEvidence.presentationObservation` records the checked-in
X11 `VkSurfaceKHR`/`VkSwapchainKHR` route and its Xvfb llvmpipe run: driver
`104865800`, API `Vulkan 1.4.318`, window `x11-window`, format
`bgra8-unorm-swizzle-rgba8`, 4 frames, checksum `6107042109939097997`, resize
checksum `16119681303077079437`, repeat-identical reports, boundary
`xvfb-llvmpipe-virtual-window-not-physical-desktop-L3`, and zero fallback
events. Windows has the implementation, hidden Win32 surface compile/probe
path, and CI package coverage, but no shared Windows offscreen feature/texture
or Windows runtime Vulkan proof, so its cells do not cite the Linux result.
Windows portable Vulkan probes emitted
`SKIP: MoUI Vulkan whitebox skipped: Vulkan loader missing`,
`SKIP: MoUI Vulkan proof skipped: Vulkan loader not found`,
`SKIP: MoUI Vulkan whitebox shared proof skipped: Vulkan loader not found`,
`SKIP: MoUI Vulkan hybrid test skipped: Vulkan loader not found`, and
`SKIP: MoUI Vulkan hybrid conic test skipped: Vulkan loader not found`.
Windows D3D12 has a historical merged-main WARP offscreen proof for 11 accepted
scenes while its five strokes then gate-rejected, plus a hidden-HWND WARP
presentation proof; current-tree PR CI run `53075719699` observed repeat-identical
checksums for all 19 shared fixtures including the five strokes on WARP under
`offscreen-warp-not-physical-desktop-L3`, with exact Vulkan/GLES checksum and
non-clear equality for those strokes. Windows Vulkan itself has no runtime
device proof. Bounded public `DrawImage` frames
of one or two distinct decoded RGBA8 images are implemented on Vulkan, GLES,
and D3D12, locally proved on Vulkan/GLES llvmpipe, and observed repeat-identically
on Windows WARP in PR CI run `52866660871` (Windows job `163661522973`, artifact
`18289495653`, with checksums and counters recorded below). The bounded
one-image affine-transformed public `DrawImage` fixture `draw_image_transform`
is locally proved on Vulkan/GLES llvmpipe and observed as a D3D12-local bounded
affine fixture on WARP in PR CI run `53134774232` (Windows job `164539053064`,
artifact `18400595009`) with 512 non-clear pixels, counters `1/1/5`, FNV-1a64
checksum `17444585789374368037`, and `transformedTextureDraws: false`; that
proves only the bounded D3D12-local fixture.
Text, atlas/cache
lifecycle, async image delivery, broader transformed texture draws, paths, layers, filters,
shader effects, rounded/path clips, platform views, overlays,
broader rotated/skewed/non-uniform transforms beyond the bounded fixture, layer-group opacity, physical-desktop
L3, real-display resize/present timing, and physical GPU hardware remain
explicit Vulkan gaps.

GLES is likewise recorded separately under `glesEvidence` with the shared
`gpu-proof-contract` and `gles-proof` evidence. It cites `gles-proof` only on
Linux Rect, RoundedRect, and Gradient cells; the shared fixtures add the same
stroke, clip, transform, opacity, and proof-only texture/composite subsets. It
does not promote Windows Vulkan/D3D12 cells, Windows GLES rows, or any Android
or mobile capability cell. Android NDK compile/link is recorded as route
evidence, not as an Android runtime capability result, and GLES evidence does
not promote Vulkan/D3D12 cells. `glesEvidence.presentationObservation` records
the Linux EGL X11 window-surface route (not Android) under Xvfb with driver
`OpenGL ES 3.2 Mesa 25.2.8-0ubuntu0.24.04.5`, API `GLES 2.0 / EGL 1.5`, window
`x11-egl-window`, format `egl-window-rgba8`, 4 frames, checksum
`6107042109939097997`, resize checksum `16119681303077079437`, repeat-identical
reports, boundary `xvfb-llvmpipe-virtual-window-not-physical-desktop-L3`, and
zero fallback events. Windows portable GLES probes emitted
`SKIP: MoUI GLES whitebox skipped: GLES loader missing: system EGL/GLES backend is not compiled for this host`,
`SKIP: MoUI GLES proof skipped: GLES loader not found`,
`SKIP: MoUI GLES whitebox shared proof skipped: GLES loader not found`, and
`SKIP: MoUI GLES hybrid test skipped: GLES loader not found`. Windows runtime
GLES, Android runtime/emulator/physical device GLES, physical-desktop L3, and
physical GPU hardware remain gaps.

D3D12 is recorded separately under `d3d12Evidence` with `gpu-proof-contract`
and `d3d12-proof`. It cites `d3d12-proof` only on Windows Rect, RoundedRect, and
Gradient cells, where it supplements the CPU route evidence without claiming
the remaining capabilities. The shared fixtures are gate-audited before device
work: all 19 shared fixtures are accepted, including `StrokeRect`,
`StrokeRoundedRect`, and `StrokeRoundedRectBrush` with solid or two-stop
linear/radial brushes; multi-stop/conic `StopsGradient` brushes remain
gate-rejected. Current-tree PR CI run `53075719699` observed repeat-identical
checksums for all 19 shared fixtures on WARP, with the five stroke checksums
and non-clear counts exactly matching Vulkan/GLES. Historical merged-main
Windows CI run `50534867927` observed repeat-identical checksums for all 11
accepted scenes on the earlier 16-feature tree, where the five strokes were
`gate-rejected-cpu-fallback`. D3D12 does not promote any Windows Vulkan or GLES
cell, any Linux/macOS cell, or any mobile cell.
`d3d12Evidence.presentationObservation` records the hidden Win32 HWND DXGI
swapchain route on WARP, not the offscreen proof: 4 frames, checksum
`6107042109939097997`, resize checksum `16119681303077079437`, repeat-identical
reports, zero fallback events, and boundary
`hidden-hwnd-warp-not-physical-desktop-L3`. Linux and macOS compile only the
portable loader-missing shim, so D3D12 evidence is Windows-only and covers
offscreen plus hidden-HWND virtual-window behavior. The D3D12-local bounded
`draw_image_transform` fixture adds one observed affine-transformed public
`DrawImage` case on WARP without promoting Image, Transform, or the broader
transformed-texture capability.

The wasm-gc route is behavior evidence for the browser bridge in Node and
headless Linux Chrome real DOM Canvas2D, with boundary
`real-browser-canvas2d-dom-not-webgpu`; it is not physical-browser L3 or mobile
evidence. A separate bounded two-run headless software Chromium 161 probe on
2026-12-30 observed a fallback SwiftShader adapter, device, byte-identical
`queue.writeBuffer` readback, shader pipeline, and 4x4 all-red offscreen
readback under boundary
`webgpu-headless-swiftshader-vulkan-software-adapter-not-hardware-gpu-not-physical-browser-L3`;
that is browser-platform capability evidence only, not hardware GPU, physical
browser L3, presentMs, performance, or Sun WebGPU rendering/presentation. The
six native platform cells above remain the only parity cells.

A separate bounded two-run headless software Chromium `161.0.8219.4` WebGPU
presentation/readback probe on 2026-12-31 (verified base
`e385c03806efa15ee46fa81dde50d554b3d20554`; reports generated
`2026-12-30T17:41:37.708Z` and `2026-12-30T17:42:03.872Z`) executed the shared
wasm-gc smoke scene through the real DOM Canvas2D host, retained the Sun
CPU-rendered 96x64 frame (6144 pixels / 24576 unpadded bytes), uploaded it with
384-byte rows padded to 512-byte stride (128 padding bytes/row, 32768 padded
bytes), compiled a WGSL `textureLoad` fullscreen-quad pipeline, rendered into an
offscreen `rgba8unorm` target, copied to a mapped readback buffer, stripped
padding, and matched checksum `2412021406753178770` byte-identically under
boundary
`webgpu-presentation-headless-swiftshader-vulkan-software-adapter-sun-wasm-cpu-frame-not-hardware-gpu-not-physical-browser-L3-not-full-webgpu-renderer`.
That proves only bounded WebGPU presentation/readback of the Sun CPU frame on a
shared, busy SwiftShader host; the full Sun WebGPU renderer/host surface and
GPU geometry rasterization beyond the bounded geometry slice below remain
unimplemented, and hardware GPU, physical-browser L3, quiet-host timing,
gate pass, parity beyond the recorded subset, or superiority is not claimed.

A separate bounded two-run local headless software Chromium `161.0.8219.4`
Sun-owned WebGPU geometry probe evidence dated 2027-01-01 (verified base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`; reports generated
`2026-12-31T19:49:33.670Z` and `2026-12-31T19:50:14.959Z`) executed
`moui_sun_renderer/web/webgpu` on a fallback SwiftShader adapter (`vendor:
google`, `architecture: swiftshader`, 21 features, 31 limits). MoonBit validated
and encoded the bounded 64x48 scene (3072 pixels / 12288 bytes) of an opaque
solid rectangle and a horizontal two-stop linear-gradient rectangle over a
fixed background, JavaScript built vertex/index buffers (512 bytes stride 64;
48 bytes `uint32`) and one WGSL geometry pipeline, two indexed draws rasterized
the geometry into an offscreen `rgba8unorm` target without any CPU-frame
texture upload or fullscreen `textureLoad` copy, one copy used 256-byte rows /
48 rows, and a mapped 12288-byte readback matched the Sun CPU reference
checksum `11816418221334217621` byte-identically (1048 non-clear / 280 opaque /
768 gradient pixels, all seven probes match, gradient parity exact with max
channel delta 0). The mapped GPU geometry pixels then presented through a real
DOM Canvas2D `putImageData`/`getImageData` path with the same checksum; counters
record 3 buffers, 2 writes, 1 texture, 1 pipeline, 1 render pass, 2 draw calls,
1 copy, 1 map, 1 present, 0 texture uploads, and full cleanup. Both reports
validate as `passed`, match except `generatedAt` and
`browser.remoteDebuggingPort`, and use boundary
`webgpu-swiftshader-software-adapter-sun-geometry-rect-linear-gradient-not-hardware-gpu-not-physical-browser-L3-not-full-renderer-not-timing`.
This closes the first bounded Sun-owned GPU geometry slice for rectangles and
linear gradients and observes exact parity only for that recorded subset.
Full Sun WebGPU renderer/host surface, swapchain, rounded rectangles, paths,
text, layers, transforms, filters, clips, strokes, and images outside the
separate bounded image-draw slice remain open, as do hardware GPU,
physical-browser L3, presentMs/timing, performance, gate pass,
parity beyond the recorded subset, competitor parity, and superiority. The web
dimension remains `partial` and Canvas2D remains the production default and
fallback.

A separate bounded two-run CI observation dated 2027-01-02 on verified base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0` and code head
`23b57885d823bc22d3698c64e98f3fe409ae7f37` (Linux Sun lab run `53258102819`,
job `164930674736`, artifact `moui-sun-wasm-webgpu-image-evidence` ID
`18449337758`, size `26618`, digest
`sha256:77eb865675c7e75a5af0edd5a14dc00310876185879a2e2ba25f0e74f395eede`,
matching the local ZIP SHA-256) executed the bounded Sun-owned image-draw probe
twice in headless Google Chrome `158.0.8127.88` over CDP on a fallback
SwiftShader adapter (`vendor: google`, `architecture: swiftshader`,
`isFallbackAdapter: true`, 21 features, 31 limits). The 64x48 scene (3072 pixels
/ 12288 bytes, 256-byte rows) drew one axis-aligned 16x16 textured quad at
`(16,12)` over clear `[248,250,252,255]`. The deterministic 16x16 opaque RGBA8
`rgba8unorm` texture is 1024 source bytes and was uploaded through one
`queue.writeTexture` texture upload as 4096 padded bytes with 256-byte rows
over 16 rows (CPU-frame uploads 0); JavaScript created one nearest-filter
clamp-to-edge sampler, one bind group, 64-byte stride-16 vertex and 24-byte
`uint32` index buffers, and one WGSL image pipeline with `vertex_main` /
`fragment_main`, one `textureSampleLevel` call, no fullscreen quad, and no
CPU-frame texture upload. One render pass executed one indexed image draw
(`{firstIndex:0,indexCount:6}`), followed by one copy (256-byte rows / 48 rows)
and a mapped 12288-byte readback. CPU reference, mapped readback, and DOM
Canvas2D readback checksums are all `15469735122773431621`, byte-identical;
observed non-clear/image pixel counts are 256/256, background and image parity
are exact with max channel delta 0, and all nine probes match. Counters record
3 buffers, 2 writes, 2 textures, 1 sampler, 1 bind group, 1 shader, 1 pipeline,
1 render pass, 1 draw/image draw, 1 copy, 1 map, 1 submitted command buffer,
1 present, 1 texture upload, and 0 CPU-frame uploads, followed by cleanup of
3 buffers, 2 textures, and 1 device with no warnings. Both reports validate as
`passed` and match except `generatedAt`, `browser.remoteDebuggingPort`, and
optional `browser.diagnostics`/`stdout`/`stderr`; their checked-in summaries
are byte-identical under boundary
`webgpu-swiftshader-software-adapter-sun-geometry-image-draw-not-hardware-gpu-not-physical-browser-L3-not-full-renderer-not-timing`.
An earlier run `53256502548` on code head `df7ec05` had its Android job end
`cancelled` when a newer push applied job concurrency; it is not used as passed
CI evidence. This observes exact parity only for the bounded axis-aligned
image-draw scene on the reported shared, busy software-adapter host; transforms,
clips, rounded rectangles, strokes, paths, text, emoji/color fonts,
atlas/cache lifecycle, async decode, animation, layers, filters, hardware GPU,
physical-browser L3, presentMs/timing, performance, a production Sun WebGPU
host surface/swapchain, full renderer, parity beyond the recorded subset,
competitor parity, superiority, gate pass, promotion, or release approval
remain unestablished. The legacy geometry checksum `11816418221334217621` and
its checked-in evidence remain byte-intact, `web` remains `partial`, and
Canvas2D remains the production default and fallback.

## Accessibility core evidence

`moui_sun_renderer/accessibility` adds a portable accessibility core: bounded roles and
tree limits, stable node ids and parent/child structure, deterministic
pre-order and focus traversal, deepest hit-testing, typed action dispatch,
live-region announcements, an immutable structural diff, and a revisioned mock
host bridge. `tests/accessibility` contains the focused unit suite, and
`tests/accessibility_proof` writes a byte-stable JSON report that exercises
traversal, focus order and wrap, hit-testing, `Press`, `SetValue`, a polite
announcement, and all five diff kinds.

On top of that core, checked-in adapter packages add macOS NSAccessibility,
Windows UIA COM, Linux AT-SPI2 D-Bus, iOS UIKit simulator, Android
`AccessibilityNodeProvider`, and source-only HarmonyOS ArkUI adapters over a
shared deterministic pure-C host engine. `moui_sun_renderer/accessibility/<platform>` packages implement
`AccessibilityHost` with typed availability probes, portable unavailable
fallbacks, publish/prune state, announcement priorities, focus requests, and
platform-action queues; `tests/accessibility_hosts` exercises the bridge contract and
dispose/idempotence, while
`tests/accessibility_hosts_proof` writes a byte-stable 120-check report across
the six deterministic seams, 20 checks per platform. Android's portable fallback reports typed
unavailability; its real NDK shim, real `AccessibilityNodeProvider`/
`AccessibilityNodeInfo` route, and strict in-process report validator are
checked in. PR #151 CI run `53003354331` attempt 1 built/launched the proof APK
but failed closed after a boot-time relaunch destroyed the first Activity's
Surface/views: render status was `4` with 0x0 PixelCopy and both provider passes
returned status `1` (Android job `164114818145`, artifacts
`moui-sun-android-device-proof` `18345699071` and
`moui-sun-android-proof` `18346312315`). At the relaunch-corrected head
`176ca87f230b4daa1b0b2e795e5a2e6f8bc3c320`, PR #151 CI run `53020865371`
attempt 1 (base `acc9bb467b2064b569204d518ddd2aa26f5c18e0`) completed success
2026-12-31T19:16:25Z with all six jobs green; Android job `164173490972`
succeeded 18:55:33Z-19:16:24Z with all 30 steps green, including APK build and
managed emulator proof steps. The emulator step was an honest boot-timeout SKIP,
not a runtime pass: `sys.boot_completed=1` was not reached within 900s
(`bootDurationSeconds=901`, `tcg-software`), so `device-proof.json` and
`accessibility-proof.json` are both `status: skipped` with accessibility
`passes: 0`, `rawReportCount: 0`, `runtimeObserved: false`, `repeatIdentity: null`,
`observation: null`, and device checksum/presentation/readback/text fields null.
Artifact `moui-sun-android-device-proof` `18353661830` (sha256
`396346378bc4348421210f136c572d9c73662472c0398c75f825437acc57c689`) captures
the SKIP reports, while companion `moui-sun-android-proof` `18353766703`
(sha256 `bb4f7054f97bfe3d7c7a4c319356ba25c294235b09b4304e408a0014a75e833b`)
records build/JVM/APK/GLES passes only; those two runs recorded no Android runtime pass or repeat identity (a later bounded Android node-provider runtime pass is recorded below).

The checked-in source-only HarmonyOS ArkUI adapter package uses platform code
`6`, maps all 16 canonical roles, admits only Press/Focus/Scroll provider
actions with unsupported actions failing closed before queueing, carries
publish/action-queue rollback coverage and a source-only adapter publish-rollback
path, posts/queues announcements only, attempts focus only with typed results,
provides a typed portable unavailable fallback and deterministic disposal
clearing bridge/shared-engine handles, published state, and queues. Package
tests report `11/11`, the shared host suite `7/7`, and the deterministic host
proof `20/20` for HarmonyOS within `120/120` six-platform checks; native adapter
provider/container cleanup reports remain source-only and runtime-unobserved.

This evidence covers portable semantics, checked-in adapter routes,
deterministic host-engine seams, and reproducible build/link reports. Historical
merged-main CI run `50534867927` at commit `f3d0b75` observed build/link pass for
all three desktop adapters, host-engine `183/183`, seams `14/14`, and two
byte-identical `60/60` host-proof runs. Historical runtime probes from that run
and pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base
`c576cfb` report macOS/Windows code `1` available without an inspector or
screen reader, and Linux code `2` unavailable because `atspi_init` returned 2;
PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final
rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run
`50794680033` and merged-main CI run `50950272739`. The evidence does not promote any parity platform
cell. A bounded local Linux AT-SPI2 query, button-action, and live
delivered-event observation was recorded on 2027-01-01 under Xvfb and a private
D-Bus session across two independent double-run probe invocations (four
sessions). A separate Atspi client registered a listener on the verified
private accessibility bus before action, observed the deterministic probe tree,
invoked button `click` (`Clicks the button`), and received normalized
probe-label `object:property-change:accessible-name` and Text delete/insert
events matching `Probe status: idle` -> `Probe status: activated` (gate count
`2`, unrelated `0`, polling inference false); no `object:state-changed` or
focus event was delivered. Normalized observations repeated identically with
FNV-1a64 checksum `8419143321331506454` under boundary
`xvfb-private-dbus-atspi2-round-trip-and-event-delivery-not-physical-desktop-not-screen-reader-certification`;
legacy 2026-12-30 query/action-only evidence remains separate. No accessibility
inspector or screen-reader interaction or certification, delivered
screen-reader announcement, OS focus delivery, or physical-desktop L3 has been
observed; announcement and focus behavior remains limited to what the desktop
shims compiled/tested plus posted-only attempts; macOS/Windows compile/link
results depend on their CI SDKs and emit explicit `SKIP:` reasons when
unavailable. PR CI run `52857493344` observed the bounded in-process iOS
simulator UIKit query/activation round trip with repeat digest
`fnv1a64:16308198662497086047`, posted-only notifications, and zero-retention
cleanup; it is not VoiceOver, inspector, screen reader, or physical-device L3
evidence. The Android provider route is checked in and wired into the managed
emulator proof with a distinct report/validator, but hosted CI provider
runtime evidence consists of failing-closed run `53003354331` and an honest
boot-timeout SKIP in corrected-head run `53020865371` (Android job
`164173490972`, device artifact `18353661830`, reports `status: skipped`,
`passes: 0`, `runtimeObserved: false`, `repeatIdentity: null`, `observation: null`);
those earlier runs produced no runtime pass; a later transport-corrected run records the bounded node-provider pass below. TalkBack, AccessibilityService,
inspector, screen-reader, physical-device L3, and full mobile accessibility
parity are not claimed. HarmonyOS ArkUI runtime remains unobserved: the checked-in source-only HarmonyOS
ArkUI adapter package uses platform code `6`, maps all 16 canonical roles,
admits only Press/Focus/Scroll provider actions, reports `11/11` package tests,
`7/7` shared host-suite tests, and `20/20` HarmonyOS checks within the
`120/120` six-platform host proof, and its source-only OHOS build route emits an
explicit `SKIP:` with `runtimeObserved=false` when `OHOS_NDK_HOME` or headers
are absent; no OHOS compile/link, ArkUI runtime, accessibility-tree inspection,
physical-device L3, or HarmonyOS parity is observed. The matrix and
scorecard keep accessibility `partial`; the platform capability cells remain
unchanged.

Fresh transport-corrected PR #151 CI run `53223094436` attempt 1 at head
`0bf4e1ad4ac2c8adf28aa605f7337a57589b9f63` (base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`, Android job `164818225282`,
success 00:29:31Z-00:45:03Z, all 31 steps, software-TCG boot 432s,
`sysBootCompleted=1`) supersedes that earlier no-runtime-pass statement for
the Android node-provider route only: `accessibility-proof.json` passed with
`passes: 2`, byte-identical 5924-byte raw reports (sha256
`7ecd02340059f9738edecf7663e87890d8f38dbed727983b467ccac0f33be8ed`),
`repeatDigest: fnv1a64:10227736361887306560`, `repeatIdentity: true`,
`runtimeObserved: true`, and non-null observation under the unchanged provider
boundary, while `device-proof.json` passed with checksums
`2412021406753178770`. The separate harness `AccessibilityService`
delivered-events probe emitted honest `status: skipped` under
`android-emulator-accessibility-service-delivered-events-not-observed-on-host`
(`skippedStage: service-enable-verification`) because 5 bounded enable checks
left `enabledServices: null` and `AccessibilitySecurityPolicy` logged the
service as disallowed by AppOps; event facts, observation, raw reports, repeat
digest, and repeat identity are null and `runtimeObserved: false`, with
cleanup restoring settings/accessibility, removing the service from dumpsys,
and force-stopping the app. The overall run failed only in unrelated macOS
drag-smoke job `164818225460`; Linux, Windows, iOS, HarmonyOS, and Android jobs
succeeded. Delivered announcement/focus events remain unobserved, TalkBack,
inspector, screen-reader, physical-device L3, and full mobile accessibility
parity remain unclaimed, accessibility stays `partial`, and the platform
capability cells remain unchanged.

```sh
moon test moui_sun_renderer/accessibility --target native
moon test tests/accessibility --target native
moon run tests/accessibility_proof --target native -- --out artifacts/accessibility
moon run tests/accessibility_proof --target native -- --out artifacts/accessibility-repeat
cmp artifacts/accessibility/report.json artifacts/accessibility-repeat/report.json
moon test moui_sun_renderer/accessibility/host_engine \
  moui_sun_renderer/accessibility/macos \
  moui_sun_renderer/accessibility/windows \
  moui_sun_renderer/accessibility/linux \
  moui_sun_renderer/accessibility/ios \
  moui_sun_renderer/accessibility/android \
  moui_sun_renderer/accessibility/harmonyos \
  tests/accessibility_hosts --target native
moon run tests/accessibility_hosts_proof --target native -- --out artifacts/accessibility-hosts
moon run tests/accessibility_hosts_proof --target native -- --out artifacts/accessibility-hosts-repeat
cmp artifacts/accessibility-hosts/report.json artifacts/accessibility-hosts-repeat/report.json
node scripts/accessibility-desktop/validate-report.mjs artifacts/accessibility-hosts/report.json
moon test tests/android_proof --target native
node --test scripts/android/write-accessibility-proof.test.mjs
bash scripts/harmonyos/check-accessibility-shim.sh
bash scripts/harmonyos/build-accessibility.sh
node scripts/harmonyos/validate-accessibility-build.mjs artifacts/harmonyos/accessibility-build.json
```

See [accessibility.md](accessibility.md) for the model, limits, host contract,
desktop adapter routes, evidence boundary, and the remaining platform routes.

The iOS route is a CPU/CALayer adapter, not a Metal route. Its shared smoke
scene checksum and `CALayer.contents` readback remain route evidence for the
presentation boundary; historical merged-main CI run `50534867927` (job
`155929363469`, commit `f3d0b75`) observed that route pass with `6/6` host tests,
checksum `2412021406753178770`, and CoreText status `0` on `iOS 26.4.1 (iPhone)`.
Historical pre-final PR #34 head `04670be17987e01455f2096e612402967f05bcf1` CI
run `50600083489` (attempt 1 cancelled overall; iOS job `156132794316` passed)
then observed the route proof plus two byte-identical 17-capability report
launches on `iOS 26.2` with `iPhone 16e`, Xcode `26.6`, SDK
`iphonesimulator 26.5`, logical `48x32`, and scale `2` on that pre-final tree
only. That artifact maps 13 iOS cells to `supported` and keeps `Clip`,
`TextShaping`, `EmojiText`, and `AsyncImage` as bounded `partial` cells with
`gap-ios`; it proves CPU/CoreText/CALayer simulator behavior only, not
physical-device L3 or iOS Metal. PR #34 later merged as
`363e6096d1412bf27e5889ae21bd4c1f6c88aacc` after final head
`9a1df22e1ed1faa12677483b875ac92adae90c87` passed PR CI run `50604487556` and
merged-main CI run `50606046050`, while this simulator capability mapping
remains the historical observation from head `04670be`.

Historical pre-rebase PR #37 CI run `50657952269` (iOS job `156314066661`, code
commit `0c82cbd` on old base `c576cfb`) observed the combined native tests `16/16`
pass, but the simulator proof emitted `SKIP: CoreSimulator has no available
devices; install an iOS simulator runtime in Xcode` on that pre-rebase tree
only. PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after
final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run
`50794680033` and merged-main CI run `50950272739`. The PR #34 simulator
evidence above remains the historical route capability result; that
historical pre-rebase run does not add a new simulator observation or promote
any cell.

The Android route remains CPU presentation, not an Android runtime GPU
presentation route. Its NDK build compiles the JNI/ANativeWindow implementation
and the internal GLES native object for `arm64-v8a` and `x86_64`, and the host
JVM proof exercises the shared scene through the portable offscreen presenter.
Historical merged-main CI run `50534867927` (job `155929363730`, commit `f3d0b75`) observed
host tests `1024/1024`, GLES package `12/12` host-simulated, whitebox `7/7`,
both ABI artifacts, the JVM checksum proof pass (baseline, presented, and
readback all `2412021406753178770`), host-simulated GLES legacy checksum
`13094778244054615789`, and an APK build/verification pass (`233966` bytes,
SHA-256 `51d859d4675bcabb0ab3d5ee6d9a7fb2e7734bec957f4a0dcacb5c0c9c32ca5f`)
for the x86_64 managed-emulator harness. The GLES smoke runs on the Linux
Android runner as a host simulation with boundary
`offscreen-gles-android-host-sim`. The historical KVM-only managed-emulator
runner then emitted an explicit `SKIP` because `/dev/kvm` was not
readable/writable by the runner, so that AVD never booted under boundary
`emulator-route-level-not-physical-device-L3`. The checked-in runner now probes
`/dev/kvm` and, when it is absent or inaccessible, makes a bounded
software-emulation TCG attempt with `-accel off` (or one `-no-accel` retry when
rejected) and `ANDROID_I_WANT_MY_TCG=yes` set under boundary
`android-emulator-software-tcg-not-physical-device-L3`
instead of skipping before launch. PR #116 CI run `52689959109` Android job
`163064107846` at head `83e0a53` launched the emulator with
`ANDROID_I_WANT_MY_TCG=yes` and `-accel off`, then timed out at `901s` under the
`900s` boot deadline without `sys.boot_completed=1`; `device-proof.json`
remained `skipped` with `bootStatus=timeout`, null checksums/PixelCopy/text
fields, and `accelerationMode=tcg-software`, `accelerationFlag=-accel off`,
`accelerationEnv=ANDROID_I_WANT_MY_TCG=yes`.
The host JVM proof does not call `ANativeWindow_lock`, PixelCopy, or
`android.text`, and no emulator or physical-device runtime proof has been
observed, so all Android capability cells remain `unknown` with `gap-android`,
not `supported`. Separately, the checked-in Android route adds a bounded partial
Sun-owned `InputConnection`/`EditorInfo` IME adapter package
(`moui_sun_renderer/input/ime/android`) over the shared IME core and pure-C host
engine (Android platform code `5`, raw callback codes `400`–`410`, leaving code
`4` unused so coordinator reconciliation may be needed with concurrent iOS
work), plus an additive in-process managed-emulator composition proof Activity
and a `scripts/ime-android/` Node runner/validator/schema. The historical host
JVM/GLES facts above remain unchanged and are not IME runtime evidence; the new
proof route preserves existing device/surface/text/accessibility/GLES outputs.
A validated pass requires two independent repeat-identical emulator runs with
observed bridge/composition facts, real `EditText`/`Editable`/`InputConnection`
state changes, and zero-retained cleanup under
`android-emulator-software-tcg-sun-inputconnection-ime-bridge-in-process-composition-not-system-keyboard-not-external-ime-not-physical-device-L3`;
unavailable Android runtime or bridge prerequisites fail closed to
`status: skipped` with null observation/checksum and exact stage under
`android-inputconnection-ime-runtime-not-observed-on-host`. Local Linux Android
runtime checks are honest SKIP and do not claim Android runtime/JNI/emulator
composition; candidate/caret anchor geometry is probe-supplied or absent, and
`requestCursorUpdates`/system IME cursor-anchor callbacks remain outside the
bridge. No system keyboard/external IME delivery, candidate-window UI,
physical-device/emulator hardware-GPU, timing, gate pass, superiority, or full
mobile input parity is claimed; software-TCG acceleration is not physical
hardware. HarmonyOS passed host tests `9/9` twice and portable smoke
checks in job `155929363667`, but its OHOS build skipped because
`OHOS_NDK_HOME` is unset, so its OHOS presentation and text behavior remain
unobserved.

Historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on
old base `c576cfb` re-observed the same host-side boundaries on that pre-rebase
tree only: Linux job `156314066959` passed the new GPU presentation
contract and native-window proofs; Android job `156314067014` passed host tests
`1024/1024`, GLES package `12/12`, and presentation whitebox `11/11` on the
host-simulated/compile-only route, then emitted
`SKIP: /dev/kvm exists but is not readable/writable by runner; KVM acceleration is unavailable to this host user`
before emulator boot; HarmonyOS job `156314066976` passed host tests `9/9` twice
but emitted
`SKIP: OHOS_NDK_HOME is not set; the HarmonyOS NDK/DevEco toolchain is unavailable on this host (SKIP: no OHOS build observed)`.
PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final
rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run
`50794680033` and merged-main CI run `50950272739`. No mobile runtime capability
cells are promoted by that pre-rebase run.

CI and headless Xvfb results are behavior evidence, not physical-desktop L3
evidence. Do not label a matrix row L3 without a matching desktop or device run
and an observed presentation route.

## IME composition core evidence

`moui_sun_renderer/input/ime` adds a portable IME composition core: immutable session
state with committed text, caret/selection offsets, active composition and
marked range, preedit text, underline/segment spans, caret-inside-preedit,
typed anchor absence/invalidity/presence, and a revision counter; typed
start/update/commit/cancel/caret/selection/anchor commands; deterministic
grapheme-cluster snapping and shared bidi visual mapping; bounded preedit,
segment, and buffer limits; typed errors; deterministic JSON serialization; and
revisioned diffs. The core has no platform dependencies and reuses the existing
`moui_sun/text` grapheme and bidi helpers. `tests/ime_core` exercises the
focused core contract, and `tests/ime_proof` writes a byte-stable nine-check
report covering start/update/commit, cancel over an existing selection,
consecutive compositions, empty preedit, caret/selection inside and around
preedit, grapheme and bidi-edge snapping, anchor absence/invalid/present,
invalid transitions and limits, serialization, and revisioned diffs.

On top of that core, checked-in host adapter packages add macOS Objective-C++
`NSTextInputClient`, Windows C++ IMM32/WndProc, Linux C GTK3 IM context, and a
bounded iOS Objective-C++ UIKit `UITextInput` shim over the same deterministic
pure-C host engine. Each package has a native shim or bridge, portable
unavailable fallback, typed availability probe, build route, and deterministic
seams; `tests/ime_hosts` exercises the shared bridge contract and
dispose/idempotence, while `tests/ime_hosts_proof` remains the byte-stable
48-check desktop seam report across macOS, Windows, and Linux. Only system OS
APIs and SDK headers are used; no vendored SDK, downloaded binary, MoUI source
copy, Skia, or third-party IME/input wrapper is added.

Historical pre-final PR #36 CI run
[`50618941578`](https://github.com/moui-mbt/moui_sun/actions/runs/50618941578)
(attempt 2, code head `3103bddf81aaa43a01165f49c6d053bf245d4fc3`, observed
2026-12-20) observed Linux job `156195088929`, macOS job `156195088591`, and
Windows job `156195089218` pass focused MoonBit IME tests `20/20`, pure-C
host-engine checks `127/127` in each desktop job, the core proof `9/9` twice
with byte-identical reports (SHA-256
`324dc6ee6ab287d040f0cba69c0ed3a4b0644f84c6895cce3696d583de447d12`, boundary
`portable-ime-core-deterministic-not-platform-runtime-observation`), the
desktop seam proof `48/48` twice with byte-identical reports (SHA-256
`d78b611b18b5eff8e8a67e0321255a7f61de1525d8487bfe57825433d9b3d760`, boundary
`deterministic-host-engine-seam-not-native-ime-runtime-or-physical-desktop-L3`),
and Node IME validator/runner tests `18/18` in the Linux job on that pre-final
tree only. PR #36 later merged as
`4fe0a15f074b7308f4b3d7ba056313dbadefbf6d` after final head
`398a16fb770d030ac69cc8f6c9ccf85e25208ae3` passed PR CI run `50629631975`;
merged-main CI run `50790605648` attempt 1 was cancelled in macOS job
`156739603226` while the other five jobs passed.

In that historical pre-final run, all three desktop build/link routes passed:
macOS linked system
AppKit/Foundation/`objc`/`c++`/`c++abi`, Linux linked system
`gtk+-3.0`/`glib-2.0`/`m`/`pthread`, and Windows linked system
`Imm32.lib`/`User32.lib`/`Kernel32.lib`. The macOS smoke wrapper observed the
existing `tests/macos_sun_ime_smoke` fixture's required AppKit
`NSTextInputClient` markers and its optional composition visual marker under
boundary `behavior-evidence-not-physical-desktop-L3`, with candidate UI
rendering and physical-desktop L3 flags false. The Linux GTK runtime probe
explicitly skipped because GTK initialization failed without a display server
or usable IM context runtime; the Windows IMM32 runtime probe explicitly skipped
because its IMM32/User32 DLL probe was unavailable on the host. Both probes use
boundary
`native-api-probe-only-not-input-method-session-composition-or-candidate-ui-rendering-or-physical-desktop-L3`
and are not runtime composition observations. No external macOS input-method
session, real Windows or Linux composition session, TSF composition path,
IBus/Gtk runtime session, candidate-window UI rendering, physical-desktop L3,
or Android/HarmonyOS mobile IME bridge was observed in that historical run. The
later bounded iOS in-process UIKit `UITextInput` simulator observation is
recorded below and does not claim a system keyboard or external input-method
session. This evidence does not
promote `inputIme` or any parity platform cell; the matrix and scorecard keep
`inputIme` `partial` and all 17 parity capability cells unchanged.

An earlier pre-final PR #188 CI run `53208989464` iOS job `164773307114`
at code head `0629b3e886f60a9d073a2ff1ee96a6db98083f90` compiled the Objective-C++
UIKit bridge for `arm64-apple-ios15.0-simulator` with Xcode `26.6` and
iPhoneSimulator `26.5` SDK, recorded the bridge object in the simulator archive,
excluded the portable stub object, and validated two repeat-identical
in-process simulator runs on `com.apple.CoreSimulator.SimRuntime.iOS-26-2` /
`iPhone 16e` (`UDID 9BCEBB3C-0C28-41F3-AB47-A863C2F4A483`, iOS `26.2`). A real
`MouiSunIosImeProofResponder` conforming to `UITextInput` exercised start,
preedit updates `ni`/`nihao`, candidate-anchor and geometry queries, commit
`hello nihao` via `insertText:`, a second preedit `yo`, cancel/unmark through
the shared host engine, and selected-range queries. The report recorded
composition final revision `9`, caret `11`, selection `[11,11]`, final preedit
`""`, inactive composition, cancel of the second preedit, mapped callback status
`0` across nine steps, callback error count `0`, adapter created/disposed, bridge
attached/detached, zero retained/disposed handles and retained bridge/responder
objects, registry removal, and shared engine
`pure-c-ime-host-engine-platform-ios-4`. The candidate anchor came from
`UITextInput.firstRectForCharacterRange`, with local rect `[10,20,40,18]`,
screen rect `[110,70,40,18]`, surface `[100,50,720]`, and candidate UI not
rendered. Two runs had observation checksum
`fnv1a64:404225164164305194`, repeat digest
`fnv1a64:15118638128340577010`, byte-identical raw/finalized SHA-256
`765e9697508b9a62a01941c5534ee746117bdda922e555f17f785f60f9b02e36`, and
canonical SHA-256
`67d3842e7d5391597dbda05fde19268be1aca2ae43c0461afe73094818720818`.
The passed artifact `moui-sun-ios-ime-evidence` ID `18429497990` had size `5362`
bytes and API/downloaded-zip SHA-256
`b1096f0d7816b9ca5b4b85e6e52c6536e31f9ac6cdc0e64c074b403764debbfc`.
The pass boundary is
`ios-hosted-simulator-sun-uikit-text-input-ime-bridge-in-process-composition-not-system-keyboard-not-external-ime-not-physical-device-L3`;
the honest fail-closed skip branch uses
`ios-uikit-text-input-ime-runtime-not-observed-on-host` with `status: skipped`,
a bounded reason, and null observation/checksum when UIKit runtime or bridge
prerequisites are unavailable. Existing CPU/CoreText route checksum
`2412021406753178770`/CoreText status `0`, the 17-capability report, and UIKit
accessibility proof remained passing. This is bounded in-process simulator
protocol composition only, not system keyboard/external IME delivery,
candidate-window UI rendering, VoiceOver, OS keyboard focus, physical-device
L3, timing, ADR 0084 gate pass, full mobile input parity, competitor
parity/superiority, hardware GPU, quiet host, or release approval. Android has
only the bounded partial InputConnection/EditorInfo adapter and in-process
composition proof route recorded below, while HarmonyOS mobile IME bridges
remain absent.

Two later fresh-base PR #188 runs record the final delivery state honestly. Run
`53215080233` at head `729b171172df0fbc5248e533accda23adad53e2a` (created
`2027-01-01T23:17:18Z`, completed `2027-01-01T23:37:41Z`) was six-green:
Android job `164792546368`, HarmonyOS job `164792546260`, Linux job
`164792546364`, Windows job `164792546373`, macOS job `164792546445`, and iOS
job `164792546072` all passed. Its iOS `moui-sun-ios-ime-evidence` artifact ID
`18431552213` (size `5362` bytes) had API and downloaded-zip SHA-256
`sha256:99ca0ee3c488b53cb7fa152b5772906bf84f3da0db18853684bb62a92d3e9844`;
`moui-sun-ios-proof` artifact ID `18431327703` (size `3377884` bytes) matched
`sha256:5d07155f5eb595c7563ff594883d8e506da79b7a0b11945ee9b73177a82b1da0`.
The iOS build, runtime, two launch statuses `0`, composition/anchor facts,
observation checksum `fnv1a64:404225164164305194`, repeat digest
`fnv1a64:15118638128340577010`, zero-retained cleanup, and preserved
CPU/CoreText, capability, and accessibility outputs were identical to the
earlier proof. Explicit SKIPs included the Android managed-emulator `900s`
software-emulation timeout, HarmonyOS `OHOS_NDK_HOME` unavailable, Linux GTK
runtime unavailable, macOS input-method session unavailable, and Windows
native runtime unavailable.

Final exact-head run `53218252583` at head
`f9459953729db1486705a4be40c34f3eade6a119` (created
`2027-01-01T23:45:30Z`, completed `2027-01-02T00:10:06Z`) concluded `failure`
and is not six-green. iOS job `164802574052` (`23:45:35Z`-`23:52:33Z`),
HarmonyOS job `164802573814` (`23:45:33Z`-`00:10:06Z`), Linux job
`164802573987` (`23:45:33Z`-`23:50:14Z`), and Windows job `164802574003`
(`23:45:33Z`-`23:49:07Z`) passed. Android job `164802574091` failed
(`23:45:33Z`-`23:46:49Z`) at step 9 `Install Android NDK and platform tools`
because preparing SDK package Android Emulator hit `Error on ZipFile unknown
archive`; macOS job `164802574271` failed (`23:45:36Z`-`23:49:52Z`) at step 29
`Run macOS Sun host smokes` because the pre-existing drag smoke reported
`MoUI macOS drag smoke focus retention failed` after `95123 ms`; the other
macOS smoke checks passed. The final-head iOS job still produced identical
build, runtime, composition, anchor, checksum, repeat, cleanup, and preserved
proof facts. Its `moui-sun-ios-ime-evidence` artifact ID `18433830617` (size
`5362` bytes) had API/downloaded-zip SHA-256
`sha256:49431f83a63d5127f2a61b617bb94de0eaebbfc44331fb1fa0475e7eca0ea82c`;
`moui-sun-ios-proof` artifact ID `18432869563` (size `3377864` bytes) matched
`sha256:3c773408dfe356d9dca438ef73d426913f8b1a207fed87e5639696f90bed3092`.
Its explicit non-iOS SKIPs covered HarmonyOS build toolchain availability,
Linux GTK IM-context runtime, macOS native/external input-method prerequisites,
and Windows native IMM32/TSF prerequisites. The code difference from
`729b171` to `f945995` was only trailing-blank-line removal in six
`scripts/ime-ios/*.mjs` files. PR #188 remains open and unmerged; no rerun,
cancel, force-push, or revert was issued. The bounded iOS result stays
in-process simulator protocol composition only; Android has only the bounded
partial InputConnection/EditorInfo adapter and in-process composition proof
route recorded below, while HarmonyOS mobile IME bridges remain absent;
accessibility and `inputImage` stay partial, `inputIme` stays partial, and all
17 parity capability cells remain unchanged.

The checked-in tree adds a bounded partial Android `InputConnection`/
`EditorInfo` adapter and additive in-process managed-emulator composition proof
route over the shared IME core and pure-C host engine. This does not yet record
a validated emulator pass here or in local Linux checks; Android runtime is an
honest SKIP locally and requires hosted managed-emulator CI evidence. A pass is
valid only for two independent repeat-identical validated runs with observed
bridge/composition facts and zero-retained cleanup under
`android-emulator-software-tcg-sun-inputconnection-ime-bridge-in-process-composition-not-system-keyboard-not-external-ime-not-physical-device-L3`;
unavailable runtime or bridge prerequisites emit the honest skip boundary
`android-inputconnection-ime-runtime-not-observed-on-host`. Both boundaries
exclude system keyboard/external IME delivery, candidate-window UI rendering,
physical-device/emulator hardware-GPU claims, timing, gate pass, superiority,
and full mobile input parity; software-TCG acceleration is not physical
hardware.

```sh
moon test moui_sun_renderer/input/ime/host_engine \
  moui_sun_renderer/input/ime/macos \
  moui_sun_renderer/input/ime/windows \
  moui_sun_renderer/input/ime/linux \
  moui_sun_renderer/input/ime/ios \
  tests/ime_core tests/ime_hosts --target native
moon run tests/ime_proof --target native -- --out artifacts/ime
moon run tests/ime_proof --target native -- --out artifacts/ime-repeat
cmp artifacts/ime/report.json artifacts/ime-repeat/report.json
moon run tests/ime_hosts_proof --target native -- --out artifacts/ime-hosts
moon run tests/ime_hosts_proof --target native -- --out artifacts/ime-hosts-repeat
cmp artifacts/ime-hosts/report.json artifacts/ime-hosts-repeat/report.json
node scripts/ime-desktop/validate-report.mjs artifacts/ime/report.json
node scripts/ime-desktop/validate-report.mjs artifacts/ime-hosts/report.json
bash scripts/ime-desktop/build.sh
node --test scripts/ime-desktop/validate-report.test.mjs scripts/ime-desktop/run-macos-smoke.test.mjs
node --test scripts/ime-ios/validate-report.test.mjs scripts/ime-ios/run-simulator-evidence.test.mjs
bash scripts/ios/run-simulator-proof.sh
node scripts/ime-ios/validate-report.mjs artifacts/ios/ime/ios-ime.json
```

See [ime.md](ime.md) for the model, limits, host contract, desktop adapter
routes, evidence boundary, and remaining platform routes.

## Desktop text shaping bridges

`moui_sun/text/shaping` owns the portable shaped-run contract: bounded request
and response packets, typed `ShapingError` kinds and limits, availability
probes, glyph advances and offsets, cluster/caret geometry, SHA-256 helpers, and
a `shape_fallback` outcome tagged `simplified` with an explicit `SKIP:` reason.
The fallback is never relabeled as HarfBuzz, CoreText, or DirectWrite. Renderer
text drawing consumes the shaped advances and cluster-based caret geometry.

Three checked-in desktop bridges implement that contract over matching-host
system text libraries only:

- macOS CoreText (`moui_sun/text/shaping/macos/native/coretext_shaping.mm`)
  builds a configured `CTFont` and `CTLine`, walks `CTRun` glyphs, advances,
  positions, and string indices, snaps string indices into UTF-16 clusters, and
  validates glyph/cluster bounds through `probe_coretext` and `shape_coretext`.
- Windows DirectWrite
  (`moui_sun/text/shaping/windows/native/dwrite_shaping.cpp`) creates the
  factory with `DWriteCreateFactory`, registers a bounded
  `IDWriteFontFileLoader`, creates the font file and face, analyzes script, and
  obtains glyph ids, advances, placements, and source cluster mappings through
  `probe_directwrite` and `shape_directwrite`.
- Linux HarfBuzz (`moui_sun/text/shaping/linux/native/harfbuzz_shaping.c`)
  loads the system HarfBuzz library through `hb_blob`, `hb_face`, `hb_font`,
  `hb_buffer`, and `hb_shape`, returning glyph ids, advances, offsets, clusters,
  flags, and font metrics through `probe_harfbuzz` and `shape_harfbuzz`.

`moui_sun/build.mbtx` wires these routes through the existing prebuild hook.
macOS compiles both the accessibility archive and the CoreText archive so the
NSAccessibility link route is preserved; Linux links `harfbuzz` and `m`; Windows
uses MSVC against the Windows SDK and links `DWrite`, `OleAut32`, `User32`,
`Version`, `Kernel32`, and `Ole32`. A non-matching host or missing SDK, header,
library, runtime, or font emits an explicit `SKIP:` or `compile-only` result
through the portable unavailable shim or proof driver instead of a fabricated
native pass. These routes do not copy MoUI source, link Skia, or add a
third-party graphics/window/input wrapper.

`tests/text_shaping` emits a deterministic 16-case report with
`runtimeObserved=false` and `backend=scripted-fixture`; it is scripted contract
evidence, not native runtime observation. The desktop proof scripts write
`artifacts/text-shaping/<platform>/report.json` and `summary.md` plus repeated
intermediates and validate them with `scripts/text-shaping/report_schema.mjs`.
Report status distinguishes `passed`, `skipped`, `compile-only`, and
`incomplete`. Backend/version, platform/toolchain, system library, font path,
byte count, SHA-256, and report checksum values are recorded only when actually
observed.

Historical pre-final PR #38 head `706b1c8d03971a711bc0c6ec5921010fc9442170` CI
run `50768363811` attempt 2 observed all six jobs pass and uploaded the dedicated
desktop shaping artifacts on that pre-final tree only. Each native report
recorded `status=passed`,
`runtimeObserved=true`, `compileOnly=false`, `repeatByteIdentical=true`, seven
cases, zero skipped cases, and host-local font SHA-256 metadata:

- Linux HarfBuzz job `156671902800`, artifact
  `moui-sun-linux-text-shaping-evidence` (id `17422957915`): HarfBuzz `8.3.0`
  on Linux `7.0.0-1020-azure`, 13 glyphs and 11 advances, report checksum
  `1063fa411b757055439089104db0d6eb30db2e0046dc59df515df702f8a8802b`.
- macOS CoreText job `156671848115`, artifact
  `moui-sun-macos-text-shaping-evidence` (id `17422658824`): CoreText system
  framework on macOS `26.7.3`, 13 glyphs and 12 advances, report checksum
  `7f184861903a016291028d22b1f0f33cc799de7c7d9d604dfdbd3dc04205f6f9`.
- Windows DirectWrite job `156671946802`, artifact
  `moui-sun-windows-text-shaping-evidence` (id `17423484825`): DirectWrite DLL
  `6.2.20348.6016` on Windows NT `10.0.20348.0`, 15 glyphs and 13 advances,
  report checksum
  `717556c58bb115422a893b9792a936d895d62c7990778b7eb6334a737a0fa1aa`.

In that historical pre-final run, the scripted proof produced byte-identical
reports and summaries on all three desktop jobs: 16/16 cases, the explicit
`scripted-contract-fixtures` boundary, and report checksum
`c123a6254e779b9df280c23c8befa537faf3e94bf3cdc4f810ef6a88eb15f5d7`.
PR #38 later merged as `dc3d8e3a5200e1ab96607599363667cf4af9c671` after final
head `fc58d11fc6843e375f74b5feadb236fa3c50ce56` passed PR CI run `50951682866`
attempt 2 and merged-main CI run `50953386546` attempt 2, while the artifacts
above remain the historical pre-final observation from head `706b1c8`. The
evidence remains bounded to host-local system-font fixtures:
`host-local-system-font-runtime-observation`, not cross-platform glyph-id
identity, full paragraph shaping, physical-desktop L3, or full color-emoji
parity. `TextShaping` and `EmojiText` remain `partial`.

## Bounded host-local real-font glyph-mask ink proof

`tests/text_real_font_ink/` is a native-only MoonBit proof package that reads
host-local TrueType font bytes with `@fs`, parses them through Sun's
`FontFace`, and rasterizes `"Sun"` at point size `16.0`, phase `0.0/0.0`, and
default `LayoutConfig::new()` through `render_text_mask_face_tight`. The Node
runner `scripts/text-real-font-ink/run.mjs` launches two fresh probe invocations
on the same host, validates the canonical report schema and repeat identity,
and writes `artifacts/text-real-font-ink/report.json`, logs, and invocation
probes. Its pass boundary is
`host-local-real-font-glyph-mask-ink-not-cross-platform-glyph-identity-not-full-shaping-not-physical-desktop-L3`;
unavailable candidate fonts emit explicit `skipped` reports with null
observation and boundary
`host-local-real-font-glyph-mask-ink-not-run-on-host`, while malformed fonts
and failed ink/repeat checks emit explicit `failed` reports and nonzero exits.
The three desktop CI jobs invoke the proof twice, compare reports byte-for-byte,
validate by matching platform, and upload dedicated
`moui-sun-{linux,macos,windows}-text-real-font-ink-evidence` artifacts.

A local Linux x86_64 run on 2027-01-01 in the worktree based on fresh base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0` observed host-local
DejaVuSans.ttf SHA-256
`ae7b7855e115a5966d8b1b3f80f254ccc117ec86f9965e202ee2940453837280`,
metrics `unitsPerEm=2048`, `ascent=1901`, and `descent=-483`, glyph ids
`S=54`, `u=88`, and `n=81`, and a `31x16` mask at offset `(0,1)` with `496`
pixels, `158` ink pixels, `338` zero pixels, `116` partial pixels, max coverage
`255`, probes `(4,2)=255` and `(0,0)=0`, and FNV-1a-64 checksum
`17772363669674973341`. Two independent invocations produced identical facts,
probes, checksum, and probe bytes; the assembled report was `31199` bytes with
SHA-256
`943d911056086c6b4ff98dc01949c2199efc366e2b3b6309c1ec74ce7159cbea`.
These font ids, metrics, probe coordinates, and checksum are host-local
evidence only and must not be generalized across hosts or fonts.
`TextShaping` and `EmojiText` remain `partial`; this proof does not establish
cross-platform glyph-id identity, full shaping or paragraph parity,
HarfBuzz/CoreText/DirectWrite equivalence, complex-script shaping,
kerning/ligatures, COLR or color-emoji ink parity, full font coverage,
physical-desktop L3, hardware GPU, timing, gate pass, promotion, superiority,
or a release claim.

## Vulkan proof

Run the proof from the repository root:

```sh
moon test moui_sun_renderer/vulkan --target native
moon run tests/vulkan_smoke --target native
node scripts/run-vulkan-smoke.mjs
moon test tests/vulkan_presentation --target native
node scripts/run-gpu-presentation-linux.mjs --backend vulkan
node --test scripts/gpu-presentation-report.test.mjs
```

`tests/vulkan_smoke` probes the system Vulkan loader, creates a real offscreen
context, paints a deterministic 32x32 scene with a clear, red rect, blue rounded
rect, and red-to-blue gradient, then checks representative pixels. It also
consumes the backend-neutral `moui_sun_renderer/gpu_proof_contract` fixtures:
19 shared fixtures: the 15 visual command fixtures (`fill_rect`,
`fill_rounded_rect`, `fill_rounded_rect_brush_solid`/`_linear`/`_radial`,
`stroke_rect`, `stroke_rounded_rect`, `stroke_rounded_rect_brush_solid`/
`_linear`/`_radial`, `rect_clip`, `clip_under_transform`, `affine_transform`,
`opacity_nested`, and `nested_opacity_transform`), `shadow`, the bounded public
`draw_image_stretch` and `draw_image_two_stretch` fixtures, and the internal
`texture_composite` proof. Vulkan additionally runs backend-only
`push_filter_blur` and the bounded affine-transformed image fixture
`draw_image_transform` for 21 features total. The texture fixture uploads a deterministic 4x4 RGBA8
quadrant pattern, composites it at 0.5 opacity over the offscreen target, and
exercises a rectangular-clipped draw. The image fixtures prove one and two
distinct decoded RGBA8 sources in explicit slots 0 and 1 with repeat-identical
checksums and per-image slot/probe counters. `draw_image_transform` draws a
4x4 four-quadrant RGBA8 source as a public `DrawImage` with a non-identity
affine transform mapping local `(x, y)` to destination `(48 - 2*y, 8 + x)` for
the local `(8, 8, 16x16)` quad; exact probes read red `(28,18)`, green
`(28,26)`, blue `(12,18)`, yellow `(12,26)`, and clear outside `(40,18)`, and
the observed render has 512 non-clear pixels with counters `1/1/5`. Every legacy and feature render
repeats twice and requires byte-identical output and FNV-1a64 checksums. The Node
wrapper validates per-feature status, checksums, image counters, and false scope
claims, writes `artifacts/vulkan-smoke/report.json`, and prints a GitHub warning
marker when no loader or compatible device exists.

On this Linux host, the historical local llvmpipe Vulkan probe observed
`llvmpipe (LLVM 20.1.2, 256 bits)`, driver `104865800`, API `1.4.318`, and CPU
device type under boundary `offscreen-vulkan-proof-not-physical-desktop-L3`.
The legacy proof reported 460 non-clear pixels at FNV-1a64
`6107042109939097997`; the historical 16 shared feature checksums, all
repeat-identical, are recorded in `matrix.json`
`vulkanEvidence.localLlvmPipeRun`. On 2027-01-01, a fresh local rerun on the
same host and boundary observed the same legacy proof, 21 repeat-identical
features (the 19 shared fixtures plus `push_filter_blur` and
`draw_image_transform`), and the bounded image fixtures: `draw_image_stretch` at 256
non-clear pixels / FNV-1a64 `10335227934734836773` with counters `1/1/5`, and
`draw_image_two_stretch` at 384 non-clear pixels / FNV-1a64
`2217747097984697381` with counters `2/2/6`; both checksums match the GLES
run. The transformed fixture observed `draw_image_transform` at 512 non-clear
pixels / FNV-1a64 `17444585789374368037` with counters `1/1/5`, matching the
fresh GLES observation. Both wrapper reports were byte-identical across fresh
runs. The fresh Vulkan wrapper report SHA-256 was
`4c2a66cbdf251f40dafdf253a70581f71b6ff9ce65087e14eaec7784cd1276d3`.
These are offscreen-only runtime results, not physical-desktop L3, CPU
pixel parity, or physical GPU hardware. The separate X11 native-window
presentation route uses `VkSurfaceKHR`/`VkSwapchainKHR` and is recorded under
`vulkanEvidence.presentationObservation`.

Historical merged-main CI run `50534867927` observed Linux Vulkan package `6/6`
while the offscreen smoke skipped because no usable physical device was present.
Historical pre-rebase PR #37 CI run `50657952269` (Linux job `156314066959`,
code commit `0c82cbd` on old base `c576cfb`) observed the Vulkan offscreen smoke
pass on llvmpipe with driver `104865800`, API `Vulkan 1.4.318`, legacy
checksum `6107042109939097997`, and all 16 features repeat-identical under
`offscreen-vulkan-proof-not-physical-desktop-L3`. That run observed the
pre-rebase tree only; PR #37 later merged as `af2812d` after final rebased head
`915d744` passed PR CI run `50794680033` and merged-main CI run `50950272739`.

A separate bounded real-process GPU offscreen soak on 2027-01-01 used the
native-only `tools/soak/gpu-workload/` package and
`tools/soak/evidence/2027-01-01-bounded-gpu-offscreen-soak/` under boundary
`lab-only-real-process-bounded-gpu-offscreen-soak-not-72h-not-hardware-GPU-not-physical-desktop-L3`.
On the shared host `ubunutu2404/linux/x64`, revision
`7695f50860a5a2d1efc6fbba4b71767d993defb7` rendered the fixed deterministic
512x512 gate-accepted scene for `1800.582` observed seconds (1800 requested)
through real offscreen `@vulkan.vulkan_proof_pixels` calls on software adapter
`llvmpipe (LLVM 20.1.2, 256 bits)` (driver `104865800`, API `1.4.318`, device
type `cpu`). The workload exited 0 with `18851` rendered frames, `1721` RSS
samples, zero crash/termination events, and every later frame matching FNV-1a64
checksum `2802790257287744407`; `framesPresented=0` and
`presentationObserved=false` keep offscreen renders separate from window
presentation. Recomputed `frameMs` median/p95 were `89.973`/`98.861` ms under
`offscreen-context-create-render-readback-release` scope (stability
observation only, not `presentMs` or performance), and RSS grew from
`71323648` to `360534016` bytes. Host-load disclosure recorded
`census.exe` PID `67395` at `99.9%` CPU before/during/after, four defunct
`qemu-system-x86` rows throughout, five sibling-worktree `moonc` processes at
`100%`–`102%` CPU during, the expected workload at `134%` CPU during, and
Orca/Magpie/Codex/esbuild throughout; this is a busy shared-host observation,
not a quiet-host claim. The bounded observation supports only
`crash-termination`, `frame-timing`, and `memory-growth` under its boundary;
hardware GPU, physical-desktop L3, real-window presentation, `presentMs`,
`dropped-present`, `failed-present`, `gpu-device-loss`, `cpu-fallback`, 72-hour
stability, performance promotion, competitor parity/superiority, and gate
qualification remain unknown or unclaimed. It does not promote any Vulkan or
platform parity cell. The narrow facts are recorded under
`tests/parity/matrix.json` `vulkanEvidence.offscreenStabilityObservation`.

`tests/vulkan_presentation` consumes the backend-neutral
`moui_sun_renderer/gpu_presentation` contract and creates a real X11 window and
swapchain when the system Vulkan loader, lavapipe ICD, and Xvfb display exist.
`scripts/run-gpu-presentation-linux.mjs --backend vulkan` runs the proof twice,
starts or reuses Xvfb (`:99`, screen `320x240x24` in CI), validates canonical
report bytes and repeat parity, and writes `artifacts/gpu-presentation-linux/vulkan/`.
Missing loader/ICD/X11 surface reports an explicit `SKIP:` under
`unavailable-no-runtime-evidence`; runtime output is labeled
`xvfb-llvmpipe-virtual-window-not-physical-desktop-L3`. Historical pre-rebase PR
#37 CI run `50657952269` (Linux job `156314066959`, code commit `0c82cbd` on
old base `c576cfb`) observed the
route pass on Mesa llvmpipe driver `llvmpipe`, driver version `104865800`,
adapter `llvmpipe (LLVM 20.1.2, 256 bits)`, API `Vulkan 1.4.318`, window
`x11-window`, format `bgra8-unorm-swizzle-rgba8`, 4 presented frames, readback
and repeat checksum `6107042109939097997`, resize `40x24` checksum
`16119681303077079437`, zero fallback events, and byte-identical repeat reports.
This is virtual-display behavior evidence, not physical-desktop L3, real-display
resize/present timing, or physical GPU hardware. The historical run belongs to
the pre-rebase tree; PR #37 later merged as `af2812d` after final rebased head
`915d744` passed PR CI run `50794680033` and merged-main CI run `50950272739`.

`SKIP:` is a first-class result, not a pass. A missing loader, no physical
device, or no RGBA8 offscreen-capable device remains a typed CPU fallback. The
proof uses the system loader (`libvulkan.so.1` / `vulkan-1.dll`) with no
third-party wrapper and accepts lavapipe as CI evidence.

The Vulkan command gate accepts exactly the commands with deterministic
offscreen proof: clear, rect/stroke, rounded rect/stroke/fill, brush fills and
strokes carrying solid or two-stop linear/radial payloads, and the rectangular
clip/transform/vertex-opacity scope stack, and `DrawShadow` (one mode-2
quad with a Gaussian tail over the inner rounded-rect distance field, proved
by the shared `shadow` fixture). Balanced `PushFilter(Blur)` / `PopFilter`
scopes over that visual subset (including nested blur scopes) are also
accepted: the shared wire lowers each blur group to owner-tagged children
plus separable pipeline-3 composites, and the native proof renders the pass
records deepest-first into per-slot offscreen targets. The shared
`push_filter_blur` fixture (the `tests/cpu_bench` shadow scene at 512x512)
proves this on llvmpipe with repeat-identical FNV-1a64 checksums and blur
spill outside the child bounds; its public-proof hash matches the
displayless timing-session capture of the same scene on this host.
Multi-stop linear/radial and conic `StopsGradient` payloads are rejected by
the gate, as are rounded/path clips, paths, layers, retained layers,
non-blur filters, shader effects, platform views, and overlays; all take
the one-shot CPU fallback. A frame carrying one or two distinct `DrawImage`
runs over the visual subset is decoded to tightly packed RGBA8
(PNG/BMP/JPEG) and lowered through the shared texture wire into explicit
native texture slots 0 and 1; the single-image legacy path remains
byte-identical, and each bounded run binds its own texture rather than
reusing the first. Placement/fit/crop, clip, opacity, and existing scope-stack
semantics are preserved. The shared `draw_image_stretch` fixture proves the
four-quadrant PNG at 64x64 with repeat-identical FNV-1a64 checksum
`10335227934734836773`, and `draw_image_two_stretch` proves two distinct
decoded sources drawn at overlapping bounds with clip and half-opacity probes
at repeat-identical FNV-1a64 checksum `2217747097984697381`. The bounded
`draw_image_transform` fixture proves one public `DrawImage` while an active
quarter-turn rotation plus non-uniform scale and translation is applied,
observing red `(28,18)`, green `(28,26)`, blue `(12,18)`, yellow `(12,26)`,
clear outside `(40,18)`, 512 non-clear pixels, and counters `1/1/5` at
repeat-identical FNV-1a64 checksum `17444585789374368037` on Vulkan and GLES.
More than two image runs, duplicate/identical sources, missing or undecodable
sources, an unsupported command or brush/blend/fit outside the visual subset,
host-owned pixels/overlays, or a malformed wire payload take the one-shot CPU
fallback. Broader rotated/skewed/non-uniform transformed texture draws,
multi-image transformed frames, layer/path/filter interactions over images,
atlas/cache lifecycle, async delivery, and full image parity remain absent;
the internal `texture_composite` proof path remains available.

A frame carrying exactly one `DrawText` run over the visual subset takes a
Vulkan, GLES or D3D12 glyph-atlas path: the injected text engine lays out
and rasterizes the run into one 1024x1024 RGBA8 coverage atlas page,
lowered through the shared text wire into pipeline-1 glyph quads that
honor placement, rect clip, transform and vertex opacity. The shared
`draw_text_glyph_atlas` fixture (synthetic coverage engine) proves ink
placement, clip scissor and half-opacity with repeat-identical FNV-1a64
checksums on Vulkan and GLES (`6611460756659092933` on this host); the
D3D12 proof observed the same checksum and 24 non-clear pixels on WARP
in Windows CI run `52182382860`, job `161362664626` (clip/opacity proof
and 23/23 D3D12 tests). A second run, an image run, layers, filters, a run
the engine cannot lay out or rasterize onto page 0, full shaping,
emoji/colour glyphs, multiple runs and multiple atlas pages all
gate-reject to the one-shot CPU fallback; Metal keeps its existing text
gate unchanged. This is a partial, offscreen-proven text subset — not
full GPU text parity, not a physical L3 result, and not hardware-GPU
evidence.

## Metal offscreen stroke proof

Run the proof from the repository root:

```sh
moon test tests/macos_metal_stroke_smoke --target native
moon run tests/macos_metal_stroke_smoke --target native
node --test scripts/run-macos-metal-stroke-proof.test.mjs
node scripts/run-macos-metal-stroke-proof.mjs
```

`tests/macos_metal_stroke_smoke` selects the five backend-neutral shared
stroke fixtures from the unchanged shared contract: `stroke_rect`,
`stroke_rounded_rect`, `stroke_rounded_rect_brush_solid`,
`stroke_rounded_rect_brush_linear`, and
`stroke_rounded_rect_brush_radial`. On a Metal device it renders each 64x64
fixture twice through `metal_proof_pixels`, requires both renders `Some`, zero
probe mismatches from `sun_gpu_proof_pixel_mismatches`, positive non-clear
pixels from `sun_gpu_proof_non_clear_pixel_count`, `probe_count=4`,
byte-identical repeat pixels, and equal local FNV-1a64 checksums. Metal's
stroke lowering is an inside-only SDF ring, so its observed checksums are
recorded only and are not expected to match Vulkan/GLES/D3D12 tessellation
checksums; no cross-driver byte equality is claimed. Without a Metal device the
smoke prints `SKIP: MoUI Metal shared-stroke proof skipped: no Metal device`
and exits 0; that device-less result uses boundary
`macos-metal-offscreen-stroke-proof-not-run-on-host`, carries null proof
fields, and never claims a pass.

PR #170 CI run `53096454506` at implementation head
`a59535fef7e52e6f6053ff89eecba12d914f117b` over fresh base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0` reached terminal `success` for all
six jobs: macOS `2m19s`, Linux `4m35s`, Windows `4m48s`, iOS `5m19s`,
HarmonyOS `1m29s`, and Android `20m00s`. In macOS job `164419431992`, the
existing Metal backend tests and host smokes passed, the new
`Run macOS Metal shared-stroke offscreen proof` step passed in 3s, and
`Upload macOS Metal shared-stroke evidence` passed in 1s. The Linux job
`164419432038` passed the Node validator tests 16/16.

The macOS smoke recorded report status `passed` under boundary
`macos-hosted-runner-metal-offscreen-stroke-proof-not-physical-hardware-not-physical-desktop-L3`,
with both fresh runs exit 0, signal null, timed out false, all five features
status `passed`, zero probe mismatches, positive non-clear pixels,
`probe_count=4`, byte-identical repeat pixels, equal checksums, and identical
fresh-run feature lines. The five canonical lines observed in both
`run1.log` and `run2.log` were:

```text
MoUI Metal stroke: id=stroke_rect status=passed non_clear=816 fnv1a64_a=2479298538802297477 fnv1a64_b=2479298538802297477 repeat_identical=true probe_count=4
MoUI Metal stroke: id=stroke_rounded_rect status=passed non_clear=664 fnv1a64_a=17467140342602808685 fnv1a64_b=17467140342602808685 repeat_identical=true probe_count=4
MoUI Metal stroke: id=stroke_rounded_rect_brush_solid status=passed non_clear=832 fnv1a64_a=9000933066968507829 fnv1a64_b=9000933066968507829 repeat_identical=true probe_count=4
MoUI Metal stroke: id=stroke_rounded_rect_brush_linear status=passed non_clear=832 fnv1a64_a=11052276977107967181 fnv1a64_b=11052276977107967181 repeat_identical=true probe_count=4
MoUI Metal stroke: id=stroke_rounded_rect_brush_radial status=passed non_clear=520 fnv1a64_a=8584552081798433317 fnv1a64_b=8584552081798433317 repeat_identical=true probe_count=4
MoUI Metal shared-stroke proof passed
```

Artifact `moui-sun-macos-metal-stroke-evidence` ID `18384247376` was created
2027-01-01T05:49:14Z with API size 2359 bytes and digest
`sha256:0cfd2a74c90b158f651e03917c9244ca35a5d5c8f07131d613b1672d9562b2cf`;
the downloaded zip bytes matched that SHA-256 and contained `report.json`
(10495 bytes), `run1.log` (1559 bytes), and `run2.log` (1559 bytes). The
Android job succeeded, but its managed-emulator device proof was an honest
`SKIP` after the software-TCG (`-accel off`) emulator did not reach
`sys.boot_completed=1` within 900s; the JVM/JNI proof, NDK compile/link, and
proof APK build passed. The Android result is not a runtime device proof.

This evidence is hosted-runner virtualized Metal offscreen behavior only. It is
not physical GPU hardware, physical-desktop L3, window presentation,
`presentMs`/timing, physical hardware device identity, full stroke parity,
cross-driver byte equality, quiet-host evidence, competitor parity or
superiority, ADR 0084 gate pass, or promotion; GPU and desktop remain partial.
Local Linux runs can exercise only the device-less `SKIP:` path and cannot
claim macOS Metal pixels.

## D3D12 proof

Run the proof from the repository root:

```sh
moon test moui_sun_renderer/d3d12 --target native
moon test tests/d3d12_smoke --target native
moon run tests/d3d12_smoke --target native
node scripts/run-d3d12-smoke.mjs
moon test tests/d3d12_presentation --target native
node scripts/run-gpu-presentation-windows.mjs
```

The internal `moui_sun_renderer/d3d12` package owns a Windows-only backend with
typed probe status (`Ready`, `LoaderMissing`, `NoAdapter`, `Unsupported`,
`InitFailed`), a device/queue/context lifecycle, an offscreen R8G8B8A8 target,
GPU readback, and a graphics pipeline whose HLSL is compiled through the
system `D3DCompile`. It resolves `d3d12.dll`, `dxgi.dll`, and
`d3dcompiler_47.dll` at runtime, while the Windows archive links only the
system import libraries `d3d12.lib`, `dxgi.lib`, `user32.lib`, and
`kernel32.lib`. `d3dcompiler_47.lib` is not linked because the Windows runner
lacks it. No DirectX SDK import library, DirectXMath, DX12 helper/wrapper,
Vulkan SDK, Skia, or third-party graphics/windowing/shader-compiler library is
linked. Linux and macOS compile `sun_d3d12_unavailable.c`, which returns typed
loader-missing status and selects CPU.

Adapter selection enumerates DXGI adapters and prefers hardware. It reports
`adapter: "warp"` only after an explicit `IDXGIFactory4::EnumWarpAdapter` or a
software-flagged Basic Render Driver is observed; a null default adapter is
never relabeled as WARP. The deterministic proof reuses the shared 76-byte
visual wire geometry and paints a 32x32 scene containing a white clear, red
axis-aligned rect, blue rounded rect, red-to-blue two-stop linear gradient, and
green-to-black two-stop radial gradient. It checks representative pixels,
renders twice, and requires byte-identical pixels and equal FNV-1a64 checksums
when D3D12 is available.

The current shared feature pass covers 19 backend-neutral fixtures: five fill
fixtures, five stroke fixtures, two rectangular-clip fixtures, affine transform,
two nested-opacity fixtures, `shadow`, bounded public `draw_image_stretch` and
`draw_image_two_stretch`, and `texture_composite`. It also runs the
backend-only `draw_text_glyph_atlas` fixture. Shared stroke lowering emits the
mode-1 visual wire with `box.w = 1.0`, the rounded-rect radius in `box.z`, and
the stroke width in `edge.x`; those fields match the D3D12 cbuffer contract,
and the HLSL `mode > 0.5` path subtracts the inner rounded-box distance field
from the outer field, matching the Vulkan stroke path. No native layout or
shader change was required. The gate accepts exactly `StrokeRect`,
`StrokeRoundedRect`, and `StrokeRoundedRectBrush` when the brush is solid or a
two-stop linear/radial payload; `StopsGradient` multi-stop/conic stroke brushes
remain rejected.

Current-tree PR CI run `53075719699` observed all 19 shared fixtures `passed`
and repeat-identical on WARP under `offscreen-warp-not-physical-desktop-L3`.
The five stroke fixtures each recorded four representative pixel probes,
byte-identical repeats, and repeat-stable flags:

- `stroke_rect`: 816 non-clear pixels, FNV-1a64 `2479298538802297477`.
- `stroke_rounded_rect`: 664 non-clear pixels, FNV-1a64 `17467140342602808685`.
- `stroke_rounded_rect_brush_solid`: 832 non-clear pixels, FNV-1a64 `9000933066968507829`.
- `stroke_rounded_rect_brush_linear`: 832 non-clear pixels, FNV-1a64 `587507862511133733`.
- `stroke_rounded_rect_brush_radial`: 520 non-clear pixels, FNV-1a64 `60727741960030949`.

Those five checksums and non-clear counts exactly match the recorded Vulkan
and GLES shared fixture values, so the observed five-stroke results are
cross-driver equal for these fixtures only; no broader parity claim follows.
The historical merged-main 16-feature tree rejected the five strokes as
`gate-rejected-cpu-fallback` on Windows CI run `50534867927`, while its fills,
clip/transform/opacity, and proof-only texture scenes passed repeat-identically.
A D3D12-local bounded `draw_image_transform` fixture adds one decoded 4x4
RGBA8 quadrant PNG under a non-identity affine `PushTransform`, with five
red/green/blue/yellow/outside-clear probes; it was observed repeat-identically
on WARP in PR CI run `53134774232` (Windows job `164539053064`, artifact
`18400595009`) at 512 non-clear pixels, FNV-1a64 checksum
`17444585789374368037`, and counters `1/1/5`, with
`transformedTextureDraws: false`. This fixture remains D3D12-local and does not
alter the shared 19-fixture contract or Vulkan/GLES expectations.
Pre-device tests validate the gate, unsupported brush/command rejection,
bounded image count, transformed image acceptance/rejection cases, malformed
wire records, and invalid-size rejection.

`scripts/run-d3d12-smoke.mjs` writes `artifacts/d3d12-smoke/report.json` and
requires an observed WARP boundary
`offscreen-warp-not-physical-desktop-L3`, a hardware-adapter offscreen boundary
`offscreen-d3d12-proof-not-physical-desktop-L3`, or the skipped boundary
`offscreen-d3d12-not-run-on-host`. A host without a system loader/compiler/
adapter prints an explicit `SKIP:` with observed stage diagnostics and records
no adapter or proof fields. On this Linux host the portable shim reports
`SKIP: D3D12 loader or shader compiler missing: D3D12 loader missing (portable shim)`.
Malformed report output or a checksum mismatch fails. WARP offscreen rendering
is legitimate runtime evidence for the proven pixel subset and is labeled as
such, never physical-desktop L3 or hidden-HWND presentation; the separate DXGI
swapchain route is recorded under `d3d12Evidence.presentationObservation`.

`tests/d3d12_presentation` consumes the backend-neutral
`moui_sun_renderer/gpu_presentation` contract and creates a hidden Win32 HWND
and DXGI swapchain on the explicitly observed WARP adapter. Its clear, rect,
rounded-rect, and two-stop gradient path uses descriptor heaps, a root signature,
and a simple HLSL PSO compiled through system `D3DCompile`; Present is fence
synced and swapchain buffer readback is checksummed. The route also covers resize
and one-shot CPU fallback. `scripts/run-gpu-presentation-windows.mjs` runs twice,
requires byte-identical canonical report bytes, and writes
`artifacts/gpu-presentation-windows/`. Missing WARP swapchain/Present support
reports an explicit `SKIP:` under `compile-only-no-runtime-evidence` or
`unavailable-no-runtime-evidence`, never a fabricated pass. Historical
pre-rebase PR #37 CI run `50657952269` (Windows job `156314066876`, code commit
`0c82cbd` on old base `c576cfb`) observed the
route pass under boundary `hidden-hwnd-warp-not-physical-desktop-L3` with driver
`warp`, adapter `Microsoft Basic Render Driver` (vendor `0x1414`, device
`0x008c`), feature level `11_0`, API `Direct3D 12 feature level 11_0`, window
`hidden-win32-hwnd`, format `dxgi-bgra8-unorm`, 4 frames, readback/repeat
checksum `6107042109939097997`, resize `40x24` checksum
`16119681303077079437`, zero fallback events, and byte-identical repeat reports.
This is hidden-HWND WARP virtual behavior evidence, not physical-desktop L3,
real-display resize/present timing, hardware-adapter evidence, or physical GPU
hardware. The pre-rebase observation is not final-tree evidence; PR #37 later
merged as `af2812d` after final rebased head `915d744` passed PR CI run
`50794680033` and merged-main CI run `50950272739`.

## Unicode 16 UAX #15 normalization conformance

The `textShaping` capability remains `partial` after the normalization slice.
The `moui_sun/text` package now exposes `normalize_nfc`, `normalize_nfd`,
`normalize_nfkc`, and `normalize_nfkd` over Unicode scalar values, with
valid surrogate-pair decoding and unpaired surrogate units preserved as CCC=0
barriers. Generated Unicode 16.0.0 tables follow the official
`UnicodeData.txt`, `DerivedNormalizationProps.txt`, and `NormalizationTest.txt`
sources recorded in `scripts/text-normalization/unicode-provenance.json`
(SHA-256s `ff58e5823bd095166564a006e47d111130813dcf8bf234ef79fa51a870edb48f`,
`4d4c03892dea9146d674b686e495df2d55a28d071ac474041d73518f887abddc`, and
`d811971453e7075e1ad56fb1b301eece5aa80757b81f6156e74a1bfb3ae5ceb1`).
The generator reproduces the tables, normalized fixture, generated MoonBit
cases, and provenance byte-identically across two runs.

All 19965 official Unicode 16.0.0 `NormalizationTest.txt` cases pass under the
full UAX #15 invariant set (NFC/NFD/NFKC/NFKD over all five columns) with
`passed=19965`, `failed=0`, and FNV-1a64 checksum `eac82221a052bdb6`. Parts are
`45/45`, `17085/17085`, `1868/1868`, `194/194`, `735/735`, and `38/38`, with
`1868/1868` canonical-order cases. Two executable runs and two fail-closed Node
runner runs are byte-identical; the runner manifest pins report (5494 bytes,
SHA-256 `c563b519efe8a65a54fdd5c645a49c8c3517a653aef7a1da9484c8de7bfea0bf`),
stdout (835 bytes each, SHA-256
`8a16a1ef6b570553124a6fffbd011beb78c6d0ae2ae2d48b74d61bdbf1640d73`),
runner log (262 bytes, SHA-256
`a20b2ea3fa145d5755dae70fc58b49a49edfe71dafbffbb685728af9bac1603a`), and
manifest SHA-256 `0e51e2c269086f00a7f3b0096b235415695f76674d5a835b35cd7a0096db04ff`.
Local `moui_sun/text` tests report 189/189 (including 11 normalization tests),
the focused Node suite reports 15/15, and unchanged existing suites report
`text_conformance` 33/33, `text_v2` 19/19, `text_v3` 27/27, shaping wrappers
41/41, scripted shaping 17/17, golden 4/4, and renderer 228/228.

The Linux CI job adds one bounded normalization step and uploads
`moui-sun-linux-text-normalization-evidence`; other host jobs remain unchanged
and conformance was not run on them under skip boundary
`unicode-16-uax15-normalization-conformance-not-run-on-host`. This closes the
literal official-fixture NFC/NFD/NFKC/NFKD gap only under boundary
`unicode-16-uax15-normalization-conformance-official-fixture-only-not-full-text-shaping-not-physical-desktop-L3`.
It does not claim full UAX #9/UAX #29/UAX #14 coverage beyond existing slices,
HarfBuzz/ICU/CoreText/DirectWrite shaping parity, paragraph layout parity,
Emoji/COLR parity, cross-platform glyph identity, keyboard/IME input,
accessibility, physical-desktop L3 or physical devices, hardware GPU, quiet-host
behavior, measured `presentMs`/timing, ADR 0084 gate pass, competitor
parity/superiority/ranking, promotion, or release approval; `text` and
`TextShaping` remain `partial`.

## Unicode 16 UAX #14 line-break conformance

The `textShaping` capability remains `partial` after the line-break slice. The
line-break opportunity path now uses generated Unicode 16.0.0 property tables
and implements LB1-LB31 over all 16672 official `LineBreakTest.txt` cases
(16672/16672, checksum `aedee57cad35ae3d`); the normalized fixture and table
outputs reproduce byte-identically. This closes the literal UAX #14 opportunity
gap for the official fixture only under boundary
`unicode-16-uax14-line-break-opportunity-conformance-official-fixture-only-not-full-shaping-not-physical-desktop-L3`.
The Linux CI job adds focused native tests, two executable runs, two
fail-closed Node runner runs, validator tests, and artifact upload. Full
shaping, paragraph layout, ICU/HarfBuzz parity, grapheme conformance from this
slice, physical-desktop L3, hardware GPU, timing/`presentMs`, quiet-host
behavior, competitor parity/superiority, ADR 0084 gate pass, promotion, and
release claims remain out of scope; `text`/`TextShaping` stay `partial`.

## Unicode 16 grapheme boundary conformance

`moui_sun/text/grapheme.mbt` now implements Unicode 16.0.0 UAX #29 grapheme
cluster boundary rules with generated property tables for GCB classes, InCB
Consonant/Linker/Extend, and Extended_Pictographic, covering GB9a SpacingMark,
GB9b Prepend, GB9c Indic conjunct context, GB11 emoji Extend*ZWJ context, and
GB12/GB13 regional-indicator parity while preserving UTF-16 indices and the
existing public API. The deterministic generator is
`scripts/text-grapheme/generate.mjs`, and the official conformance executable
is `tests/text_grapheme`.

The generator verifies the official Unicode 16.0.0 source SHA-256 values and
emits `moui_sun/text/grapheme_tables.mbt` (SHA-256
`3b1b0997c21def7b2287b497e2344bfc5d6c375886e20ad54aec3e2d065be007`),
`tests/text_grapheme/cases_generated.mbt` (SHA-256
`052917e7778c37d0ec11420249d2d91bbbf9edc61a9bb65861d6ff0b2f6167e5`),
`tests/text_grapheme/provenance_generated.mbt` (SHA-256
`5f81e4899b4533c43f9207bdd3f8b5b1658783822072a18fb213d39ac822bb04`),
and `scripts/text-grapheme/provenance.json`. Re-running the generator twice
produced byte-identical outputs; raw Unicode data files are not committed.

The executable evaluates all 1093 official `GraphemeBreakTest.txt` 16.0.0 cases
through `segment_graphemes` and the boundary helpers and prints canonical
deterministic facts. Local double runs observed caseCount 1093, passed 1093,
failed 0, FNV-1a64 checksum `163423ceabdfb015`, byte-identical stdout SHA-256
`c2bd46212086bb79bcc37ff58b36741e57b74f8ca1781a651d5b0dfa28aeb58e`, and
`repeat.byteIdentical=true`. The fail-closed Node runner/validator
(`scripts/text-grapheme/run.mjs` and `contract.mjs`) writes
`artifacts/text-grapheme-conformance/report.json` and logs and rejects wrong
counts, mismatched checksums, malformed/claim lines, missing provenance, and
non-identical repeats; its focused tests pass 9/9. The Linux desktop CI job runs
the executable tests, the Node validator, and the twice-run report; macOS and
Windows desktop jobs also run `moon test tests/text_grapheme --target native`.

`moui_sun/text/grapheme_test.mbt` adds targeted GB9a/GB9b/GB9c/GB11/GB12-GB13,
control precedence, ZWJ-not-Extended_Pictographic, and boundary/snap tests while
existing grapheme tests still pass. Fresh-base comparison at `acc9bb4` showed
`tests/text_conformance` 33/33 with unchanged report SHA-256
`78e86319aa7f589b3d267c636d3cdb4e50a3bcfcfea7d48acc041f5dd63f1e51`,
`tests/text_v2` 19/19 with unchanged SHA-256
`3abbe892852dbb6e6ff0ed1117000c05b861f3d604aaa32ad1774be408f0ea0e`, and
`tests/text_shaping` scripted report with unchanged SHA-256
`77122e0b475c6be4ef0df32a382834ce7f75773318c0a2db7a7b8b6540a36fe5`.
`tests/text_v3` changed from base 27/27 SHA-256
`7efd53d0b2361ee55b069880d8c7c03c08ddcdc9c75c2a3822e070634ea0bdb6` to
26/27 SHA-256 `11e3b28afc3bed9a198fda8714641454a1b9a9778842c3358a1abc2148fdaf92`,
and one `moui_sun/text/bidi_test.mbt` case expects 4 clusters where corrected
control boundaries produce 6; both are stale expectations in files owned by
open PR #169 and were not edited by this slice. Golden and renderer suites stay
green (4/4 and 228/228).

Reconciliation appended 2027-01-02: the stale BN-control failure statements
above are superseded by corrected base expectations in
`moui_sun/text/bidi_test.mbt` and `tests/text_v3/cases.mbt`, while the exact
Unicode 16 cluster structure, all BN removal/level/direction checks, and every
aggregate boolean remain asserted. The #181-only tree now passes
`moui_sun/text` 185/185 and `tests/text_v3` 27/27 with report SHA-256
`7efd53d0b2361ee55b069880d8c7c03c08ddcdc9c75c2a3822e070634ea0bdb6`; the
full #181+#169 combined tree preserves #169's additive fixtures byte-intact and
passes `moui_sun/text` 187/187 and `tests/text_v3` 30/30 with report SHA-256
`0882024643f205d578acff3cf813ab74772d7bd2648b519872a17b3ea52189f8`. The
official grapheme 1093-case evidence, checksum `163423ceabdfb015`, repeat
identity, generated tables, and all non-claims remain unchanged; `TextShaping`
stays `partial`.

The verified scope is Unicode 16.0.0 UAX #29 grapheme boundary conformance
under the official `GraphemeBreakTest.txt` file only. Text remains `partial`;
no full shaping, paragraph layout, ICU/HarfBuzz parity, full line-breaking
parity, COLR/bidi completeness, physical-desktop L3, hardware GPU, timing,
competitor parity, superiority, ADR 0084 gate pass, promotion, or release claim
is made.

Current-tree Windows CI evidence is recorded in `matrix.json`
`d3d12Evidence.observedWindowsRun`: MoUI-Sun CI run `53075719699` (Windows job
`164353507489`, head `60653ca328815d0311c0c5449e091a26b7d8303f`, artifact
`moui-sun-windows-behavior-evidence` id `18375187807`, 17004 bytes, created
`2027-01-01T02:30:53Z`) passed with `adapter: "warp"`, device
`Microsoft Basic Render Driver` (vendor `0x1414`, device `0x008c`), feature
level `11.0`, `26/26` D3D12 package tests, and `2/2` D3D12 smoke tests. The
legacy proof had 436 non-clear pixels at FNV-1a64 checksum
`17774717492367158877`; all 19 shared fixtures were repeat-identical on WARP,
and the five shared stroke checksums/non-clear counts exactly matched Vulkan and
GLES. The overall run conclusion was `failure` because Android job
`164353507503` step 20 failed after booting software-TCG (`474` seconds,
`android-emulator-software-tcg-not-physical-device-L3`) with
`native ANativeWindow presentation returned status 4`, checksums `0` versus
expected `2412021406753178770`, and PixelCopy dimensions `0x0` versus `96x64`.
That Android outcome is an honest runtime failure, not a pass or
SKIP-as-pass.

Historical merged-main Windows CI run `50534867927` (Windows job
`155929363640`, commit `f3d0b75`) is preserved separately as
`d3d12Evidence.historicalObservedWindowsRun`: package tests `12/12`, legacy
checksum `17774717492367158877`, and 11 accepted shared scenes
repeat-identical matching GLES, while the five stroke fixtures reported
`gate-rejected-cpu-fallback`. Historical pre-rebase PR #37 CI run `50657952269`
Windows job `156314066876` at code commit `0c82cbd` observed D3D12 package
`16/16`, D3D12 smoke `2/2`, and D3D12 presentation `3/3`, with the same old
stroke rejection under `offscreen-warp-not-physical-desktop-L3`. These
historical observations are not current-tree evidence.
Hardware-adapter D3D12 runtime evidence remains unobserved, and none of this
promotes Windows Vulkan/GLES cells, physical-desktop L3, hardware-adapter or
real-display presentation, or unsupported commands.

The D3D12 command gate accepts `Clear`, `FillRect`, `StrokeRect`,
`FillRoundedRect`, `StrokeRoundedRect`, `FillRoundedRectBrush`,
`StrokeRoundedRectBrush` (solid or two-stop linear/radial brush payloads only),
`DrawShadow`, bounded one- or two-image `DrawImage` frames, bounded
single-run/one-atlas-page `DrawText`, and the rectangular
clip/transform/opacity scope stack. It rejects `StopsGradient` multi-stop/conic
fill and stroke brushes, multiple text runs/pages or broader shaping/emoji, more
than two image runs or duplicate/missing/undecodable images, paths, layers,
retained layers, filters, shader effects, rounded/path clips, malformed wire
records, and frames carrying platform views or overlays; those take the
unchanged one-shot CPU fallback. The gate audit now asserts acceptance for the
five stroke fixtures and rejection for unsupported brush types and the
remaining unsupported commands. Current-tree Windows run `53075719699`
observed the five stroke fixtures and the other 14 shared fixtures
repeat-identically on WARP.

Bounded public `DrawImage` frames decode one or two distinct RGBA8
(PNG/BMP/JPEG) sources into explicit native texture slots 0 and 1 and bind each
run's own texture; placement/fit/crop, clip, opacity, and existing scope-stack
semantics are preserved. `draw_image_stretch` recorded 256 non-clear pixels,
checksum `10335227934734836773`, counters `1/1/5`; `draw_image_two_stretch`
recorded 384 non-clear pixels, checksum `2217747097984697381`, counters `2/2/6`
on current WARP run `53075719699`, matching Linux llvmpipe Vulkan/GLES. The
D3D12-local bounded one-image affine `draw_image_transform` fixture was
observed repeat-identically on WARP in PR CI run `53134774232`, Windows job
`164539053064`, artifact `18400595009`: 512 non-clear pixels, checksum
`17444585789374368037`, counters `1/1/5`, and `transformedTextureDraws: false`.
That does not establish general rotated/skewed/non-uniform or multi-image
transformed texture parity and remains D3D12-local evidence. A frame
carrying exactly one `DrawText` run over the visual subset takes the bounded
single-atlas glyph path: one 1024x1024 RGBA8 coverage atlas page lowered through
the shared text wire into pipeline-1 quads via a `PSMainText` pipeline state;
the historical WARP observation recorded repeat-identical checksum
`6611460756659092933` and 24 non-clear pixels with clip/opacity probes.
Capability rows report Rect, RoundedRect, and Gradient supported; Clip,
Transform, Opacity, Image, Text, and Shadow partial; the remainder gap. A bound
D3D12 session pairs a pre-bound CPU companion: unsupported commands, failed
submission, or injected context loss activate CPU once with a full repaint,
expose the recovery count, dispose idempotently, and never retry D3D12 on later
frames.

## GLES proof

Run the proof from the repository root:

```sh
moon test moui_sun_renderer/gles --target native
moon test tests/gles_smoke --target native
EGL_PLATFORM=surfaceless LIBGL_ALWAYS_SOFTWARE=1 moon run tests/gles_smoke --target native
node scripts/run-gles-smoke.mjs
moon test tests/gles_presentation --target native
node scripts/run-gpu-presentation-linux.mjs --backend gles
```

The internal `moui_sun_renderer/gles` package owns a typed probe (`Ready`,
`LoaderMissing`, `NoDisplay`, `NoDevice`, `Unsupported`, `InitFailed`), an EGL
display/configuration/context lifecycle, and a GLES2/GLES3 offscreen RGBA8
PBuffer framebuffer target read back with `glReadPixels`. Linux resolves
`libEGL` and `libGLESv2` at runtime with `dlopen`/`dlsym`; Android compiles
against NDK `<EGL/egl.h>`/`<GLES2/gl2.h>` and links system `libEGL`/`libGLESv2`;
macOS and Windows link `sun_gles_unavailable.c`, which returns typed
loader-missing failures. No ANGLE bundle, vendored EGL/GLES headers or
libraries, Vulkan SDK, Skia, wrapper, or third-party graphics/windowing library
is used.

The deterministic proof reuses the shared 76-byte visual wire geometry rather
than adding a second renderer. `tests/gles_smoke` renders a 64x32 scene with a
white clear, red axis-aligned rect, blue rounded rect, red-to-blue two-stop
linear gradient rounded rect, and green-to-black two-stop radial gradient
rounded rect. It also consumes the same backend-neutral
`moui_sun_renderer/gpu_proof_contract` fixtures as Vulkan: the 15 visual
command fixtures, `shadow`, bounded `draw_image_stretch` and
`draw_image_two_stretch`, the deterministic RGBA8 upload/composite and
clipped-composite scene, and the bounded affine-transformed image fixture
`draw_image_transform` for 20 features total. It checks
representative pixels, renders twice, and requires byte-identical pixels and
equal FNV-1a64 checksums when GLES is available. `scripts/run-gles-smoke.mjs`
writes `artifacts/gles-smoke/report.json` with the driver/renderer/version/API
strings, legacy proof, per-feature status and checksums, repeat flags, and
evidence boundary. The wrapper defaults to
`EGL_PLATFORM=surfaceless` and `LIBGL_ALWAYS_SOFTWARE=1`, fails on a malformed
report or checksum mismatch, and accepts only
`offscreen-gles-not-physical-desktop-L3` or
`offscreen-gles-android-host-sim` as boundaries.

Historical local Linux llvmpipe GLES evidence observed vendor `Mesa`, renderer
`llvmpipe (LLVM 20.1.2, 256 bits)`, version
`OpenGL ES 3.2 Mesa 25.2.8-0ubuntu0.24.04.4`, and API `GLES2`; the legacy proof
reported 860 non-clear pixels at FNV-1a64 `13094778244054615789`, and its
historical 16 shared feature checksums were repeat-identical and matched the
historical local Vulkan values recorded under `vulkanEvidence.localLlvmPipeRun`
and `glesEvidence.localLlvmPipeRun`. On 2027-01-01, a fresh local rerun on
the same host under `offscreen-gles-not-physical-desktop-L3` observed the same
legacy proof and 20 repeat-identical features, matching the current Vulkan
image checksums: `draw_image_stretch` at 256 non-clear pixels /
`10335227934734836773` with counters `1/1/5`, and `draw_image_two_stretch` at
384 non-clear pixels / `2217747097984697381` with counters `2/2/6`;
`draw_image_transform` at 512 non-clear pixels /
`17444585789374368037` with counters `1/1/5`. Both wrapper reports repeated
byte-identically with SHA-256
`48de7138dee4692ac177475a55f32d7a20b57a13cc3b135a7f5590f588a6fb1e`.
Historical
merged-main CI run `50534867927`
Linux job `155929363786` observed GLES pass on Mesa `25.2.8-0ubuntu0.24.04.5`
with the same legacy checksum and 16 repeat-identical features, while Vulkan
smoke skipped because no usable physical device was present. Historical
pre-rebase PR #37 CI run `50657952269` Linux job `156314066959` at code commit
`0c82cbd` on old base `c576cfb` re-observed
GLES package `11/11` and the offscreen smoke pass with legacy checksum
`13094778244054615789` and all 16 features repeat-identical, and Vulkan package
`13/13` with offscreen smoke legacy checksum `6107042109939097997` and all 16
features repeat-identical. Both Linux Vulkan and GLES evidence are offscreen
scope, not physical-desktop L3, physical Android, CPU pixel parity, or physical
GPU hardware. That pre-rebase run is not evidence for the combined final tree;
PR #37 later merged as `af2812d` after final rebased head `915d744` passed PR CI
run `50794680033` and merged-main CI run `50950272739`. The separate Linux EGL
X11 window-surface route is recorded under `glesEvidence.presentationObservation`.

`tests/gles_presentation` consumes the backend-neutral
`moui_sun_renderer/gpu_presentation` contract, selects an EGL display/config for
a native X11 window (`EGL_PLATFORM=x11` or default), calls
`eglCreateWindowSurface`/`eglMakeCurrent`, renders the proven clear/rect/
rounded/two-stop-gradient subset, reads pixels with `glReadPixels` before
`eglSwapBuffers`, and verifies resize/rebuild. `scripts/run-gpu-presentation-linux.mjs --backend gles`
reuses the same Xvfb runner and writes
`artifacts/gpu-presentation-linux/gles/`; missing EGL/X11 surface support reports
an explicit `SKIP:` under `unavailable-no-runtime-evidence`. Historical
pre-rebase PR #37 CI run `50657952269` (Linux job `156314066959`, code commit
`0c82cbd` on old base `c576cfb`) observed the
route pass under boundary `xvfb-llvmpipe-virtual-window-not-physical-desktop-L3`
with driver `llvmpipe`, driver version
`OpenGL ES 3.2 Mesa 25.2.8-0ubuntu0.24.04.5`, adapter
`llvmpipe (LLVM 20.1.2, 256 bits)`, API `GLES 2.0 / EGL 1.5`, window
`x11-egl-window`, format `egl-window-rgba8`, 4 frames, readback/repeat checksum
`6107042109939097997`, resize `40x24` checksum `16119681303077079437`, zero
fallback events, and byte-identical repeat reports. This is virtual-display
behavior evidence, not physical-desktop L3, real-display resize/present timing,
Android runtime, or physical GPU hardware. That run observed the pre-rebase tree
only; PR #37 later merged as `af2812d` after final rebased head `915d744` passed
PR CI run `50794680033` and merged-main CI run `50950272739`.

The GLES command gate accepts `Clear`, `FillRect`, `StrokeRect`,
`FillRoundedRect`, `StrokeRoundedRect`, `FillRoundedRectBrush`,
`StrokeRoundedRectBrush` with solid or two-stop linear/radial payloads, and the
rectangular clip/transform/opacity scope stack and `DrawShadow` (one
mode-2 quad with a Gaussian tail over the inner rounded-rect distance field,
proved by the shared `shadow` fixture). It rejects `StopsGradient`
multi-stop/conic brushes. Frames carrying platform views or runtime overlays
are rejected. A frame carrying one or two distinct `DrawImage` runs over the
visual subset is decoded to tightly packed RGBA8 (PNG/BMP/JPEG) and lowered
through the shared texture wire into explicit native texture slots 0 and 1;
the single-image legacy path remains byte-identical, and each run binds its
own texture. Placement/fit/crop, clip, opacity, and existing scope-stack
semantics are preserved. The shared `draw_image_stretch` fixture proves the
four-quadrant PNG at 64x64 with repeat-identical FNV-1a64 checksum
`10335227934734836773`; `draw_image_two_stretch` proves two distinct decoded
sources under overlapping bounds with clip and half-opacity probes at
repeat-identical checksum `2217747097984697381`. The bounded
`draw_image_transform` fixture proves one public `DrawImage` under the active
affine transform with exact quadrant probes and clear outside pixel (512
non-clear pixels, counters `1/1/5`, FNV-1a64 `17444585789374368037` observed on
GLES and Vulkan). More than two image runs, duplicate/identical sources,
missing or undecodable sources, unsupported commands or brush/blend/fit
outside the visual subset, host-owned pixels/overlays, or malformed wire
records take the one-shot CPU fallback.
`DrawText`, `DrawPath`,
`DrawShaderEffect`, `PushRoundedClip`/`PopRoundedClip`,
`PushPathClip`/`PopPathClip`, `PushLayer`/`PopLayer`,
`BeginRetainedLayer`/`EndRetainedLayer`, and `PushFilter`/`PopFilter` take the
one-shot CPU fallback. Its capability catalog marks Rect, RoundedRect, and
Gradient supported; Clip, Transform, Opacity, Image, Text, and Shadow partial;
the remaining rows gap. Strokes, rectangular clip, affine transform, and vertex opacity are
accepted only with their shared offscreen pixel fixtures; the internal
`texture_composite` proof path remains available, and there is no atlas/cache
lifecycle, async delivery, broader transformed texture draws, multi-image
transformed frames, or full image parity.

A bound GLES session pairs a pre-bound CPU companion. Unsupported commands,
failed submission, or injected context loss activate CPU once with a full
repaint, expose the recovery count, dispose GLES idempotently, and never retry
GLES on later frames.

`SKIP:` remains a first-class result. A host without an EGL loader, display, or
RGBA8 PBuffer configuration selects CPU and reports an explicit skip, never a
fabricated pass. Mesa llvmpipe offscreen output is legitimate runtime evidence
and is labeled as such; it is not physical-desktop L3 evidence. The Linux job
uses `offscreen-gles-not-physical-desktop-L3`; the Android job's host-simulated
run uses `offscreen-gles-android-host-sim`. The Android NDK route compiles and
links `sun_gles.c` for `arm64-v8a` and `x86_64` against system
`libEGL`/`libGLESv2`, recording per-ABI status in `artifacts/android/build.json`.
Neither route claims an Android runtime, emulator, or physical-device proof, and
the offscreen GLES frames still present through the host CPU route after
readback; the separate Linux EGL window-surface presentation route presents
through `eglSwapBuffers` under Xvfb, not Android runtime evidence.

## Metal proof

Run the bounded macOS Metal proof from the repository root:

```sh
moon test tests/macos_metal_shared_features_smoke --target native
moon run tests/macos_metal_shared_features_smoke --target native
node --test scripts/run-macos-metal-shared-features-proof.test.mjs
node scripts/run-macos-metal-shared-features-proof.mjs
```

`tests/macos_metal_shared_features_smoke` selects ten geometric fixtures by
name from the backend-neutral `sun_gpu_proof_features()` contract:
`fill_rect`, `fill_rounded_rect`,
`fill_rounded_rect_brush_solid`/`_linear`/`_radial`, `rect_clip`,
`clip_under_transform`, `affine_transform`, `opacity_nested`, and
`nested_opacity_transform`. It deliberately excludes the five stroke fixtures
owned by PR #170 and `shadow`; no shared fixture is edited. Each fixture is
rendered twice through `metal_proof_pixels` at its own 64x64 size and clear
color, requiring `Some` on both renders, zero mismatches from the shared
representative probes, positive non-clear pixels, byte-identical pixels, and
equal local FNV-1a64 checksums. Any unsupported command, draw failure, probe
mismatch, or repeat instability prints `FAIL:` and exits non-zero.

`texture_composite` uses `sun_gpu_texture_proof_fixture()` and the bounded
proof-only `metal_texture_proof_pixels` helper, which uploads the fixture's raw
RGBA bytes through `metal_image_write_rgba` at texture key 1 and draws the
shared wire geometry through `metal_draw_proof`. The minimal engine branch
accepts a composite item in a payload with zero layer records and retains the
existing composite fragment's `layer_opacity`; production frames carrying
layer records remain unchanged. This is the
`MoUI Metal texture mechanism: texture_composite=proof-rgba-upload` mechanism,
not the public `DrawImage` path and not cross-driver role semantics.

PR #173 at code head `62ee63bc0b0ff50b2c77df242fa57609e18191d8` passed its
exact-head CI run `53114361436` (macOS job `164475157492`) on the hosted
runner's Metal device. The Node runner executed the smoke twice as fresh
invocations and wrote `artifacts/macos-metal-shared-features/report.json` with
`status=passed`, `unsupportedCommands=0`, `freshRunIdentical=true`, all 12
claim flags false, and evidence boundary
`macos-hosted-runner-metal-offscreen-shared-features-proof-not-physical-hardware-not-physical-desktop-L3`.
The uploaded artifact `moui-sun-macos-metal-shared-features-evidence`
(artifact `18390703777`) was `2981` bytes on both the GitHub API and the
downloaded zip, with matching SHA-256
`84097bdf812b4599e339da9f9c0b292c6c6e17ba3470eb8d7cecf42bd78b9035`; its
extracted `logs/run-1.log` and `logs/run-2.log` agree. Both runs reported
`unsupported_commands=0` and the same canonical facts:

| Feature | Non-clear | FNV-1a64 (a = b) | Probe count |
| --- | ---: | ---: | ---: |
| `fill_rect` | 768 | `12978895037403401509` | 4 |
| `fill_rounded_rect` | 1508 | `13652858489054673205` | 4 |
| `fill_rounded_rect_brush_solid` | 1532 | `15691854328800413045` | 3 |
| `fill_rounded_rect_brush_linear` | 1532 | `7935497477447779013` | 4 |
| `fill_rounded_rect_brush_radial` | 2212 | `14464875307411799413` | 5 |
| `rect_clip` | 464 | `8862070000121828677` | 4 |
| `clip_under_transform` | 256 | `1585335430420306213` | 3 |
| `affine_transform` | 356 | `5184763998884319957` | 5 |
| `opacity_nested` | 320 | `2144255168924884389` | 2 |
| `nested_opacity_transform` | 384 | `11231559444091368085` | 3 |
| `texture_composite` | 576 | `11077440227416936798` | 12 |

Every canonical line reports `status=passed` and `repeat_identical=true`; the
two fresh runs match. These checksums are observed Metal values only and are
not expected Vulkan, GLES, or D3D12 byte equality. On a host without a Metal
device, the executable prints exactly
`SKIP: MoUI Metal shared-features proof skipped: no Metal device` and exits 0,
and the Node runner emits `skipped` under
`macos-metal-offscreen-shared-features-proof-not-run-on-host` with null
feature/checksum fields. That skip is not a pass.

The same CI run's Android job succeeded, but its managed emulator emitted an
honest software-TCG `SKIP:` after `system_server` died following PackageManager
readiness (`packageService unavailable`, `cmd: Can't find service: package`,
Watchdog/GOODBYE/DeadSystemException); it provides no Android runtime pass.
This Metal proof covers only offscreen pixel probes for the named eleven
fixtures on a virtualized hosted-runner Metal device. It is not physical GPU
hardware, physical-desktop L3, window presentation, presentMs/timing, a quiet
host, full GPU/backend parity, cross-driver byte equality, a nine-scene/nine-
feature parity claim, an ADR 0084 gate pass, competitor parity/superiority, or
release approval. Strokes and shadow remain outside this proof. GPU maturity
remains partial, while this offscreen evidence does not promote desktop status
or claim physical-desktop L3.

## Status vocabulary

Every cell must have one of these statuses:

- `supported`: a passing automated test or checked behavioral artifact covers
  the capability on that platform route.
- `partial`: the capability is implemented and tested only for part of its
  contract, matching the provider catalog status. `TextShaping` and `EmojiText`
  are deliberately partial: the four text suites prove the exercised cluster,
  caret, fallback, wrapping, bounded UBA levels/mirroring, and COLR v0/CPAL plus
  bounded COLR v1 paint paths and static ClipBox format 1 clipped paths; the
  separate shaping contract and desktop
  system-font bridges prove only the portable shaped-run protocol and
  host-local HarfBuzz/CoreText/DirectWrite fixture subsets. The official
  Unicode 16 BT/BC executable additionally proves single-paragraph fixture
  levels/reordering/base/class through L2; it does not prove full UBA,
  multi-paragraph P1-P3, L3/L4 glyph display, full shaping, cross-platform
  glyph-id identity, or the color-emoji contract.
- `missing`: the capability is not implemented on that platform route.
- `not-applicable`: the capability does not apply to that platform route.
- `unknown`: there is no platform-specific evidence either way. This is never
  silently promoted to `supported`.

The desktop cells are `supported` or `partial` because the native CI jobs run
the renderer tests, golden scenes, provider tests, and host presentation
regressions. The iOS capability cells are mapped from the checked-in bounded
simulator capability gate: 14 cells are `supported`, including `AsyncImage`
only for deterministic in-memory lifecycle checks, while `Clip`, `TextShaping`,
and `EmojiText` are `partial` and cite both their proof artifact and `gap-ios`.
The Android cells remain `unknown` because the
CI-observed host proof is not an Android runtime capability test. The
HarmonyOS cells are `unknown` because only host-side adapter and source-only
accessibility evidence exists, and no OHOS build/link, ArkUI runtime, or
device/emulator proof has been observed. Android and HarmonyOS rows cite a
`gap-audit` evidence entry; no mobile cell borrows a
desktop test or the shared route smoke as capability proof.

## Evidence model

`matrix.json` has a shared `evidenceCatalog`. A cell stores only evidence ids,
so a test name is written once and reused by every platform where that test is
relevant:

```json
"Rect": {
  "cells": {
    "linux": {
      "status": "supported",
      "evidence": ["rect-pixels", "rect-golden"]
    }
  }
}
```

Supported and partial cells must cite at least one non-`gap-audit` source.
Unknown cells must cite an explicit gap audit. The unit tests enforce both
rules, reject a matrix that claims `supported` for a partial catalog row, and
require exactly 17 capabilities and the six platform ids.

Evidence kinds are `test`, `ci`, `doc`, `artifact`, and `gap-audit`. When
adding evidence, prefer a test file and test name over a prose claim. Use an
`artifact` only for a path that a reader can actually reproduce; do not point
at an `artifacts/` path as if it were committed.

## Running the harness

From the repository root:

```sh
node tests/parity/run.mjs
```

The default run:

1. validates the matrix against `checks/capabilities.json`;
2. runs the selected MoonBit suites for the current host;
3. checks for paired visual artifacts at `artifacts/vm-sun` and
   `artifacts/vm-skia`;
4. writes `artifacts/parity/report.json`, `artifacts/parity/summary.md`, and
   per-suite logs under `artifacts/parity/logs/`.

Useful options:

```sh
# Format-only smoke: validate and report without running MoonBit.
node tests/parity/run.mjs --skip-suites

# Run the extended package suites as well as the default capability/golden pair.
node tests/parity/run.mjs --all-suites

# Override the artifact directory or the simulated host platform.
node tests/parity/run.mjs --out artifacts/parity-check --platform windows

# Fail unless the run is complete (tests passed and a visual measurement exists).
node tests/parity/run.mjs --require-complete
```

The default command exits `0` for a format-complete skeleton even when the
report is `incomplete`, because paired visual artifacts and per-capability
mobile runtime evidence are expected to be absent from a default checkout. A
bounded iOS simulator capability report now maps the iOS cells, but
Android/HarmonyOS capability evidence, physical-device runtime evidence, and
paired visual pixel artifacts remain absent unless generated locally. It exits
`1` for a validation error or a failed suite. `--require-complete` makes
`incomplete` a failure. Skipped suites and skipped visual checks are never
counted as passed.

### Reading the report

The JSON report has:

- `status`: `pass`, `fail`, or `incomplete`;
- `matrix.summary`: per-status and per-platform counts for all 102 cells;
- `suites`: one entry per declared suite with `passed`, `failed`, or `skipped`,
  exit code, test counts when MoonBit printed them, selected flag, reason, and
  log path;
- `suiteSummary`: aggregate test totals;
- `visual`: `pass`, `fail`, `skipped`, or `invalid`, with avg/worst metrics and
  target gaps only when a valid measurement exists;
- `failures`: validation, suite, or threshold failures.

`incomplete` is the correct status for a run with passing matrix validation,
passing suites, and no paired visual artifacts. It means "the skeleton worked
and the claim is not yet proven", not "parity passed".

## Baseline recomputation

```sh
node tests/parity/baseline.mjs
```

The script expects paired pixel reports:

```text
artifacts/vm-sun/report.json
artifacts/vm-skia/report.json
```

The paired directories are the same artifacts used by the existing
`scripts/visual-parity-gate.mjs`. The gate computes the perceptual metric: for
each pixel, take the maximum absolute difference over R/G/B, average it over
the cell, and normalize by 255 into a percentage. The baseline script reports
the aggregate avg, the worst cell, the gap to the 3% / 10% targets, and the
change from the current recorded baseline: Linux 2026-12-27, avg 1.178%, worst
2.6669% (`text_field/light/pressed`). The older 7.93% / 19.72% (2026-11-19)
and 1.23% / 2.63% (2026-11-20 frozen tree) entries in
`docs/plans/active/sun-visual-parity.md` remain dated historical records and
are not current baseline values.

Generate the Sun side in this repository:

```sh
node scripts/visual-control-matrix.mjs --renderer sun --out artifacts/vm-sun --keep-rgba
```

Generate the optional Skia reference only on a Skia-capable, owner-managed
host:

```sh
node scripts/visual-control-matrix.mjs --renderer skia --out artifacts/vm-skia --keep-rgba
```

The checked-in optional package used the locked Skia release provider
`dev-6d73578a36` (`linux-Release-x64-static`) for the 2026-12-27 latest-main
remeasurement. Two independent 60-cell runs were byte-identical and both passed
the unchanged 3% / 10% blocking gate: avg 1.178%, worst 2.6669%
(`text_field/light/pressed`), 22 transitions, no missing/blank cells, and a
diagnostic changed-pixel share of 19.50%. The two gate reports share SHA-256
`40bdb31a72b431a78c82027520bbdf000af8eaac47383ef4176236cab5c18969`; all 242
artifact files per run (both renderers' 60 RGBA and 60 PNG frames plus their two
reports) compared byte-identically.

Skia remains outside the workspace and outside the default runtime closure. It
is allowed only in the optional, non-default performance benchmark or the
checked-in optional parity/reference package `tests/parity/skia_matrix`; it is
not part of default CI. `tools/validate-release-closure.mjs` enforces that
boundary.

### Why there is no number when artifacts are absent

`tests/golden/baselines.mbt` contains four FNV-1a RGBA hashes. A hash proves
that the same scene bytes were produced; it cannot be converted into an
average or worst per-pixel difference. The baseline script therefore prints an
explicit `SKIPPED (not verified)` report, lists the missing report paths, and
keeps `metrics` and `targetGaps` as `null`. It never uses zero, the recorded
baseline, or a placeholder as a recomputed result.

Use `--enforce` to exit non-zero when a real measurement misses 3% / 10%, and
`--require-goldens` to make missing pixel artifacts an error. The default
measurement mode is non-blocking because the Skia reference is optional.

## Updating goldens

### Digest goldens

The scene hashes live in `tests/golden/baselines.mbt`. When an intentional
renderer change moves a scene hash:

1. Run `moon test tests/golden --target native`; the failing test prints the
   actual hash.
2. Render or inspect the scene before trusting the new pixels. A hash move must
   be a deliberate visual change, not a renderer regression.
3. Paste the new hash into `baselines.mbt`, rerun the suite, and record the
   reason in the commit message.

Pending hashes (`0UL`) are reported as `PENDING-BASELINES` and must not be left
in a merged branch.

### Pixel reference artifacts

- Keep `artifacts/` out of commits (it is already gitignored).
- Regenerate Sun and the optional Skia reference from the same fixtures and
  host, then run `node scripts/visual-parity-gate.mjs --sun ... --skia ...`
  before recording a new baseline.
- If a threshold or baseline changes intentionally, update the values in
  `matrix.json` (`baseline`, `targets`, and `automation.visual`) and explain why
  in the PR. Do not lower a threshold silently.
- A cell can move from `unknown` to `supported` only when a test or artifact is
  added for that platform. Do not infer mobile support from the shared desktop
  suite.

## Adding a platform

1. Add a platform entry to `matrix.json` with `id`, `label`, `target`,
   `routeStatus`, `route`, and evidence ids. If there is no route yet, use
   `routeStatus: "missing"` and a `gap` field.
2. Add a cell for every capability under that platform id. Start with
   `unknown` plus a `gap-audit` evidence entry; do not copy desktop
   `supported` cells.
3. Add a platform-specific test, CI job, or reproducible artifact. Add a
   named evidence entry and cite it only for the cells it actually covers.
4. Add an automation suite if the platform has a runnable host command.
5. The validator currently pins the P0 set to six ids in
   `tests/parity/lib/matrix.mjs` (`PLATFORM_IDS`). If a seventh target becomes
   real, update that list, the `sixTargets` scope text, and the matrix tests in
   the same change. Do not add a platform only in prose.

## Adding or changing a capability

Capabilities are owned by `checks/capabilities.json` and the provider's
`sun_feature_capabilities()`. Add the catalog entry and implementation first,
then add the matching matrix row. The validator rejects a matrix that is
missing a catalog feature, has an extra feature, duplicates a row, or claims a
stronger status than the catalog on any platform.

## CI behavior

The Linux CI job runs the parity unit tests and generates a format-only
skeleton report with `--skip-suites`. It runs the Sun control matrix and gate
self-test but not the optional Skia visual comparison, which remains an
owner-managed run outside default CI. The report is uploaded with the Linux
behavior evidence so reviewers can see the matrix coverage and the explicit
  gaps. The Linux job also installs system AT-SPI2/D-Bus headers, builds/links
the Linux shim, runs the deterministic 243-check host-engine test and validates
its report, runs the deterministic six-platform host proof and shared
`tests/accessibility_hosts` suite across macOS, Windows, Linux, iOS, Android,
and HarmonyOS seams (with the HarmonyOS package tests in the HarmonyOS job),
and requires two byte-identical 120-check host proofs (20 per platform); the
macOS, iOS, Android, and Windows jobs
run the deterministic all-host accessibility package, seam, and proof checks
where configured, while the macOS and Windows jobs compile/link their
NSAccessibility/UIA shims where the SDK exists or emit explicit `SKIP:` reports,
and all jobs include the portable accessibility package in their core test
list. The Android job also compiles/links the NDK provider bridge for
`arm64-v8a` and `x86_64`, compiles the real `AccessibilityNodeProvider` into the
proof APK, and validates the distinct in-process accessibility report while
preserving the render proof's exactly-one `MOUI_ANDROID_PROOF` contract. CI
rejects malformed reports or claimed passes without evidence while accepting
explicit SDK/runtime/provider `SKIP`s. Compile/link and deterministic seam
results are not TalkBack, AccessibilityService, inspector, screen-reader,
physical-desktop, or physical-device L3 certification.
The Linux, macOS, and Windows jobs also run bounded IME steps: focused MoonBit
core/seam tests, a pure-C host-engine test, two byte-identical core proof runs,
two byte-identical desktop seam proof runs, native bridge compile/link steps,
and report validation; the Linux job also runs the portable iOS adapter seam
tests and the Node IME validator and runner tests. The Android job runs focused
`moui_sun_renderer/input/ime/android` and shared host-engine tests, compiles the
Android adapter and proof JNI/Java classes into the proof APK, runs the
`scripts/ime-android/` Node validator/runner tests, executes the fail-closed
managed-emulator proof with the additive in-process composition Activity,
validates `artifacts/android/ime-proof.json`, and uploads
`moui-sun-android-ime-evidence` alongside the existing APK/device-proof
artifacts; host-JVM/JNI or compile-only results remain honest SKIPs for
Android IME runtime evidence. Native bridge routes emit explicit SKIP reports
when their OS SDK
is unavailable, and runtime API probes always start at SKIP unless a real
input-method session is observed. The macOS job runs the existing
`tests/macos_sun_ime_smoke` fixture through a strict wrapper that passes only
with required AppKit `NSTextInputClient` markers or emits an explicit `SKIP:`
when no desktop session is available, and never claims candidate UI rendering
or physical-desktop L3. Historical pre-final PR #36 CI run `50618941578`
attempt 2 at code head `3103bdd` observed focused IME tests `20/20`, pure-C
host-engine `127/127`, core
proof `9/9` twice with byte-identical reports, hosts proof `48/48` twice with
byte-identical reports, Node IME tests `18/18`, and all three desktop bridge
build/link routes passing; the macOS fixture smoke observed required AppKit
markers and the composition visual marker under
`behavior-evidence-not-physical-desktop-L3`, while the Linux/Windows runtime
API probes explicitly skipped without an input-method/display session. No
compile/link, mapping, probe, or seam result is counted as platform IME
runtime observation or promotes `inputIme`/any parity cell. PR #36 later merged
in commit `4fe0a15` after final PR head `398a16f` passed PR CI run
`50629631975`; merged-main CI run `50790605648` was cancelled in macOS job
`156739603226` while the other five jobs passed.
The iOS simulator job also runs the bounded UIKit `UITextInput` bridge build,
Node runner/validator tests, the existing CPU/CoreText and accessibility proofs,
and two in-process simulator IME proof runs; it requires repeat-identical
validated reports and uploads `moui-sun-ios-ime-evidence`. An earlier pre-final
PR #188 CI run `53208989464` iOS job `164773307114` at head
`0629b3e886f60a9d073a2ff1ee96a6db98083f90` recorded those checks passing under
the bounded pass boundary above, while local Linux does not claim an Xcode,
Objective-C++, UIKit, or simulator proof.
The macOS and Windows jobs keep their existing Sun test and golden coverage.
The Linux and Windows jobs run `moui_sun_renderer/gpu_presentation` contract
tests; the Linux job also runs the Node GPU presentation report validator tests
(`node --test scripts/gpu-presentation-report.test.mjs`). The bounded Linux job
installs Mesa lavapipe Vulkan ICD and system EGL/X11 packages through
`scripts/set_linux_deps.sh`, starts or reuses `Xvfb :99` with screen
`320x240x24`, runs `scripts/run-gpu-presentation-linux.mjs --backend vulkan`
and `--backend gles` (each itself launches the proof twice and requires
byte-identical canonical report bytes), and uploads `artifacts/gpu-presentation-linux/`.
The runner does not preflight the ICD: it sets `DISPLAY`,
`VK_DRIVER_FILES`/`VK_ICD_FILENAMES` to `/usr/share/vulkan/icd.d/lvp_icd.json`,
`EGL_PLATFORM=x11`, and `LIBGL_ALWAYS_SOFTWARE=1`, then maps backend
loader/ICD/surface skips to explicit `SKIP:` reports.
The bounded Windows job runs `scripts/run-gpu-presentation-windows.mjs`, which
executes the hidden-HWND WARP proof twice and requires byte-identical reports,
and uploads `artifacts/gpu-presentation-windows/`; a missing WARP swapchain or
Present path records an explicit `SKIP:` and never becomes a pass. These steps
are virtual/headless behavior evidence, never physical-desktop L3.
The Linux job also runs the internal Vulkan package and
`scripts/run-vulkan-smoke.mjs`; the Windows job runs the Vulkan package through
the portable loader path. Missing Vulkan drivers report `SKIP` and do not turn
into a passing proof claim. The Linux job also runs `moui_sun_renderer/gles`,
`tests/gles_smoke`, and exactly one `scripts/run-gles-smoke.mjs` proof step,
uploading `artifacts/gles-smoke/`; a missing EGL display is an explicit `SKIP`,
and a malformed report or checksum mismatch fails. The Windows job compiles and
tests the GLES portable shim (`sun-gles-stub`). The Windows job also runs
`moui_sun_renderer/d3d12` and `tests/d3d12_smoke`, executes exactly one
`scripts/run-d3d12-smoke.mjs` proof step, and uploads `artifacts/d3d12-smoke/`;
an unavailable loader/compiler/adapter is an explicit `SKIP`, while a malformed
report or checksum mismatch fails. The Android job runs the GLES package host
tests, compiles/links `sun_gles.c` for both ABIs against system
`libEGL`/`libGLESv2`, validates the per-ABI `build.json` fields, and runs the
host-simulated GLES smoke with `offscreen-gles-android-host-sim`. The Android
job also compiles and exercises the bounded Android `InputConnection`/
`EditorInfo` IME adapter in the proof APK and managed-emulator route, validates
the two independent in-process composition runs fail-closed, uploads
`moui-sun-android-ime-evidence` with bounded logs/reports, and preserves the
existing device/surface/text/accessibility/GLES proof outputs; host-JVM/compile-
only paths never become Android IME runtime evidence. The iOS job
adds only the bounded simulator capability proof, strict parity validation for
an executed report, and an explicit `SKIP:` report when simulator
prerequisites are unavailable; the macOS and HarmonyOS jobs keep their existing
routes and none of those jobs is changed by the GLES or D3D12 backends.
The Linux job runs `tests/text_conformance`, `tests/text_v2`, and
`tests/text_v3` twice and requires each suite's `report.json` and `summary.md`
to be byte-identical across the two runs; `tests/text_v4` and `tests/text_v5`
are also run twice with the same byte-compare requirement, and all text
artifact directories are uploaded with the Linux behavior evidence. The v4
and v5 primary and repeat artifact directories are also uploaded as dedicated
`moui-sun-text-v4-evidence` and `moui-sun-text-v5-evidence`.
The Linux job also runs `tests/text_bidi_conformance` twice, compares the
direct native stdout files, runs `scripts/text-bidi/run-conformance.mjs` twice,
compares report/log/stdout repeat files, validates both artifact directories
with `scripts/text-bidi/validate-artifact.mjs`, and uploads the official
Unicode 16 bidi evidence as
`moui-sun-linux-text-bidi-conformance-evidence`.
The Linux, macOS, and Windows jobs also run the shaping contract and
checked-in desktop host-wrapper tests, execute the scripted shaping report
twice, and run their matching native bridge proof (Linux installs system
HarfBuzz and links `harfbuzz`/`m`; macOS compiles/links CoreText while
preserving the accessibility prebuild route; Windows compiles/links DirectWrite
with MSVC/system libraries). Native reports are schema-validated and uploaded
as dedicated shaping artifacts. Missing SDK/runtime/font prerequisites emit an
exact `SKIP:` or `compile-only` report; malformed reports, mismatched checksums,
or reports claiming runtime without observation fail. The three desktop jobs
do not borrow one host's bridge report as another host's evidence.
The Linux job also runs the bounded `scripts/run-wasm-browser-smoke.mjs` step,
validates `artifacts/wasm-browser-smoke/report.json` with
`tools/validate-wasm-browser-report.mjs`, and uploads
`moui-sun-wasm-browser-evidence`; a missing system Chrome/Chromium binary is an
explicit SKIP, while a mismatch or fabricated/missing report field fails.
Historical merged-main CI run `50534867927` observed wasm-gc core `813/813` and
scene `2/2`,
headless Google Chrome `158.0.8127.88` pass the real DOM Canvas2D route with
checksum `2412021406753178770`, `6144` pixels / `24576` bytes, and two stable
runs.
Historical pre-rebase PR #37 CI run `50657952269` (code commit `0c82cbd` on old
base `c576cfb`) observed all six jobs
pass: Linux job `156314066959`, macOS job `156314066970`, Windows job
`156314066876`, iOS job `156314066661`, Android job `156314067014`, and
HarmonyOS job `156314066976`. The Linux job observed Vulkan package `13/13`,
GLES package `11/11`, GPU presentation contract `11/11`,
report validator `8/8`, proof contract `4/4`, core `1030/1030`, renderer
`186/186`, golden `4/4`, and the two virtual X11 presentation passes; the
Windows job observed D3D12 package `16/16`, D3D12 smoke `2/2`, D3D12
presentation `3/3`, presentation contract `11/11`, and the hidden-HWND WARP
pass. Mobile jobs observed the explicit
simulator, KVM, and OHOS-toolchain `SKIP:` reasons recorded above; no physical
desktop, physical GPU hardware, physical Android/iOS device, or real-display
timing claim is made. The run observed the pre-rebase tree only; PR #37 later
merged as `af2812d` after final rebased head `915d744` passed PR CI run
`50794680033` and merged-main CI run `50950272739`.
