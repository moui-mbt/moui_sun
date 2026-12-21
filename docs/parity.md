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
- The `tests/parity/lib/` modules contain the matrix parser, report aggregator,
  runner, and baseline helpers exercised by the Node unit tests.
- `tests/text_conformance`, `tests/text_v2`, and `tests/text_v3` are the three
  executable text evidence suites. `tests/text_conformance` covers CJK, emoji
  clusters, bidi runs, combining marks, line breaking, and font fallback with
  generated in-memory faces. `tests/text_v2` covers the shared bidi plan and
  grapheme-cluster mapping, paired ASCII bracket mirroring, renderer visual
  order and caret mapping, lazy COLR v0 + CPAL v0/v1 layer masks and alpha
  compositing, malformed/absent monochrome fallback, color diagnostics, and
  pixel determinism. `tests/text_v3` covers a bounded UAX #9 embedding,
  override, and isolate level subset, level-aware reordering, canonical
  paired-bracket and glyph mirroring, renderer caret consumption, and bounded
  COLR v1 solids, gradients, layer lists, glyph clips, transforms, foreground
  paint, alpha, and malformed fallback. Each suite writes byte-stable JSON and
  Markdown reports; Linux CI runs all three suites twice and byte-compares the
  reports. See `docs/text-conformance.md` for the commands, schemas, fixture
  policy, and remaining gaps.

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
| macOS | `sun_cpu` fallback; internal `sun_metal` when a compatible native surface and Metal probe succeed, else internal Vulkan when its probe succeeds | Native CI and macOS host-smoke behavior evidence |
| Windows | `sun_cpu` through the MoUI host CPU-present target; internal D3D12 first when its probe succeeds, then internal Vulkan and GLES through portable paths. D3D12 has legacy offscreen proof and fresh main CI run `50534867927` (job `155929363640`, commit `f3d0b75`) observed repeat-identical checksums for the 11 accepted shared fill/clip/transform/opacity/proof-only texture scenes matching GLES, while five stroke fixtures gate-reject to CPU, Windows Vulkan/GLES runtime probes skipped without loaders, and unavailable hosts report explicit SKIP with stage diagnostics; Windows Vulkan and GLES runtime device evidence remains unobserved | Native CI plus D3D12 offscreen WARP/hardware or explicit SKIP behavior evidence; not physical-desktop L3 |
| Linux | `sun_cpu` through the MoUI host CPU-present target; internal Vulkan then GLES render their supported visual subsets offscreen when probes succeed, with one-shot CPU fallback. Both share the backend-neutral feature/texture proof contract and record llvmpipe repeat-identical checksums | Native CI plus lavapipe/llvmpipe offscreen proof behavior evidence; not physical-desktop L3 |
| iOS | `IosHostSurface` CPU present route plus the shared CoreText bridge; `scripts/ios/run-simulator-proof.sh` runs the route proof and 17 deterministic CPU/CoreText capability scenes twice | `supported` at route level; open PR #34 head `04670be` fresh CI run `50600083489` (job `156132794316`) observed Xcode 26.6 / iPhoneSimulator 26.5 compiling `arm64-apple-ios15.0-simulator`, the route proof on `iOS 26.2` / `iPhone 16e` with checksum `2412021406753178770` and CoreText status `0`, and a repeat-identical capability report mapping 13 iOS cells `supported` and 4 bounded `partial` cells (`Clip`, `TextShaping`, `EmojiText`, `AsyncImage`) under boundary `ios-simulator-cpu-coretext-not-physical-device-L3`; not physical-device L3 or an iOS Metal backend |
| Android | `AndroidHostSurface` CPU present route plus the JNI `android.text` bridge and managed-emulator Activity/JNI harness; `scripts/android/build.sh` builds both ABIs and compiles/links the internal GLES native object against system EGL/GLESv2; `scripts/android/build-proof-apk.sh` builds and verifies the x86_64 proof APK; GLES host-simulated smoke is labeled `offscreen-gles-android-host-sim` | `partial`; fresh CI run `50534867927` (job `155929363730`, commit `f3d0b75`) observed host tests `1024/1024`, GLES package `12/12` host-simulated, whitebox `7/7`, both NDK ABI compiles, the host JVM/JNI checksum proof, host-simulated GLES checksum `13094778244054615789`, and a verified `233966`-byte APK (SHA-256 `51d859d4675bcabb0ab3d5ee6d9a7fb2e7734bec957f4a0dcacb5c0c9c32ca5f`), but the managed-emulator run emitted a `/dev/kvm` permission `SKIP` before boot under `emulator-route-level-not-physical-device-L3`, so runtime presentation/text and per-capability cells remain unobserved/`unknown` |
| HarmonyOS | `HarmonyOsHostSurface` source-only CPU/ArkUI route plus the typed ArkGraphics2D text bridge | `partial`; fresh CI run `50534867927` (job `155929363667`, commit `f3d0b75`) observed host tests `9/9` twice and portable shim/RGBA/text/shared smoke checks pass, but the OHOS build skipped because `OHOS_NDK_HOME` is not set and `runtimeObserved` remained false, so no OHOS build/link or device/emulator runtime proof has been observed and per-capability cells stay `unknown` |

Vulkan cannot promote a platform cell beyond the CPU route's evidence. The
matrix records it separately under `vulkanEvidence` with the shared
`gpu-proof-contract` and `vulkan-proof` evidence, and cites `vulkan-proof` only
on Linux cells for rect, rounded rect, and gradient. The shared offscreen
fixtures add pixel checksums for strokes, rectangular clip (including nested and
clip-under-transform cases), affine transform, nested opacity, nested
opacity-under-transform, and a proof-only RGBA8 texture/composite path with a
clipped case. Windows has the implementation and CI compile/probe path, but no
shared Windows feature/texture runtime proof, so its cells do not cite the Linux
result. Windows D3D12 has a separate fresh WARP proof for 11 accepted shared
scenes, but Windows Vulkan itself has no runtime device proof; its Vulkan
cells do not cite the Linux result. Text, public images, paths, shadows,
layers, filters, shader effects, rounded/path clips, platform views, overlays,
rotated/skewed/non-uniform transforms, layer-group opacity, and native
swapchain presentation remain explicit Vulkan gaps.

GLES is likewise recorded separately under `glesEvidence` with the shared
`gpu-proof-contract` and `gles-proof` evidence. It cites `gles-proof` only on
Linux Rect, RoundedRect, and Gradient cells; the shared fixtures add the same
stroke, clip, transform, opacity, and proof-only texture/composite subsets. It
does not promote Windows Vulkan/D3D12 cells, Windows GLES rows, or any Android
or mobile capability cell. Android NDK compile/link is recorded as route
evidence, not as an Android runtime capability result, and GLES evidence does
not promote Vulkan/D3D12 cells.

D3D12 is recorded separately under `d3d12Evidence` with `gpu-proof-contract`
and `d3d12-proof`. It cites `d3d12-proof` only on Windows Rect, RoundedRect, and
Gradient cells, where it supplements the CPU route evidence without claiming
the remaining capabilities. The shared fixtures are gate-audited before device
work: the five fills, rectangular clip/transform/opacity, and the proof-only
texture path are accepted, while the five strokes report CPU fallback. Fresh
Windows CI run `50534867927` observed repeat-identical checksums for all 11
accepted shared feature/texture scenes, matching GLES values. D3D12 does not promote any
Windows Vulkan or GLES cell, any Linux/macOS cell, or any mobile cell. Linux and
macOS compile only the portable loader-missing shim, so D3D12 evidence is
Windows-only and offscreen.

The wasm-gc route is behavior evidence for the browser bridge in Node and
headless Linux Chrome real DOM Canvas2D, with boundary
`real-browser-canvas2d-dom-not-webgpu`; it is not physical-browser L3, WebGPU,
or mobile evidence. The six native platform cells above remain the only parity
cells.

## Accessibility core evidence

`moui_sun/accessibility` adds a portable accessibility core: bounded roles and
tree limits, stable node ids and parent/child structure, deterministic
pre-order and focus traversal, deepest hit-testing, typed action dispatch,
live-region announcements, an immutable structural diff, and a revisioned mock
host bridge. `tests/accessibility` contains the focused unit suite, and
`tests/accessibility_proof` writes a byte-stable JSON report that exercises
traversal, focus order and wrap, hit-testing, `Press`, `SetValue`, a polite
announcement, and all five diff kinds.

On top of that core, checked-in desktop adapter packages add macOS
NSAccessibility, Windows UIA COM, and Linux AT-SPI2 D-Bus shims over a shared
deterministic pure-C host engine. `moui_sun/accessibility/<platform>` packages
implement `AccessibilityHost` with typed availability probes, portable
unavailable fallbacks, publish/prune state, announcement priorities, focus
requests, and platform-action queues; `tests/accessibility_hosts` exercises
the bridge contract and dispose/idempotence, while
`tests/accessibility_hosts_proof` writes a byte-stable 60-check report across
the three deterministic seams.

This evidence covers portable semantics, checked-in desktop adapter routes,
deterministic host-engine seams, and reproducible build/link reports. Fresh
main CI run `50534867927` observed build/link pass for all three desktop
adapters, host-engine `183/183`, seams `14/14`, and two byte-identical `60/60`
host-proof runs. Fresh runtime probes report macOS/Windows code `1` available
without an inspector or screen reader, and Linux code `2` unavailable because
`atspi_init` returned 2. The evidence does not promote any parity platform
cell. No accessibility inspector or screen-reader interaction has been
observed; announcement and focus behavior remains limited to what the desktop
shims compiled/tested; macOS/Windows compile/link results depend on their CI
SDKs and emit explicit `SKIP:` reasons when unavailable; iOS UIKit, Android
accessibility, and HarmonyOS ArkUI bridges remain future work. The matrix and
scorecard keep accessibility `partial`; the platform capability cells remain
unchanged.

```sh
moon test moui_sun/accessibility --target native
moon test tests/accessibility --target native
moon run tests/accessibility_proof --target native -- --out artifacts/accessibility
moon run tests/accessibility_proof --target native -- --out artifacts/accessibility-repeat
cmp artifacts/accessibility/report.json artifacts/accessibility-repeat/report.json
moon test tests/accessibility_hosts --target native
moon run tests/accessibility_hosts_proof --target native -- --out artifacts/accessibility-hosts
moon run tests/accessibility_hosts_proof --target native -- --out artifacts/accessibility-hosts-repeat
cmp artifacts/accessibility-hosts/report.json artifacts/accessibility-hosts-repeat/report.json
node scripts/accessibility-desktop/validate-report.mjs artifacts/accessibility-hosts/report.json
```

See [accessibility.md](accessibility.md) for the model, limits, host contract,
desktop adapter routes, evidence boundary, and the remaining platform routes.

The iOS route is a CPU/CALayer adapter, not a Metal route. Its shared smoke
scene checksum and `CALayer.contents` readback remain route evidence for the
presentation boundary; fresh main CI run `50534867927` (job `155929363469`,
commit `f3d0b75`) observed that route pass with `6/6` host tests, checksum
`2412021406753178770`, and CoreText status `0` on `iOS 26.4.1 (iPhone)`. Open
PR #34 head `04670be17987e01455f2096e612402967f05bcf1` fresh CI run
`50600083489` (job `156132794316`) then observed the route proof plus two
byte-identical 17-capability report launches on `iOS 26.2` with `iPhone 16e`,
Xcode `26.6`, SDK `iphonesimulator 26.5`, logical `48x32`, and scale `2`.
That artifact maps 13 iOS cells to `supported` and keeps `Clip`,
`TextShaping`, `EmojiText`, and `AsyncImage` as bounded `partial` cells with
`gap-ios`; it proves CPU/CoreText/CALayer simulator behavior only, not
physical-device L3 or iOS Metal.

The Android route remains CPU presentation, not an Android runtime GPU
presentation route. Its NDK build compiles the JNI/ANativeWindow implementation
and the internal GLES native object for `arm64-v8a` and `x86_64`, and the host
JVM proof exercises the shared scene through the portable offscreen presenter.
Fresh main CI run `50534867927` (job `155929363730`, commit `f3d0b75`) observed
host tests `1024/1024`, GLES package `12/12` host-simulated, whitebox `7/7`,
both ABI artifacts, the JVM checksum proof pass (baseline, presented, and
readback all `2412021406753178770`), host-simulated GLES legacy checksum
`13094778244054615789`, and an APK build/verification pass (`233966` bytes,
SHA-256 `51d859d4675bcabb0ab3d5ee6d9a7fb2e7734bec957f4a0dcacb5c0c9c32ca5f`)
for the x86_64 managed-emulator harness. The GLES smoke runs on the Linux
Android runner as a host simulation with boundary
`offscreen-gles-android-host-sim`. The managed-emulator runner then emitted an
explicit `SKIP` because `/dev/kvm` was not readable/writable by the runner, so
the AVD never booted under boundary `emulator-route-level-not-physical-device-L3`.
The host JVM proof does not call `ANativeWindow_lock`, PixelCopy, or
`android.text`, and no emulator or physical-device runtime proof has been
observed, so all Android capability cells remain `unknown` with `gap-android`,
not `supported`. HarmonyOS passed host tests `9/9` twice and portable smoke
checks in job `155929363667`, but its OHOS build skipped because
`OHOS_NDK_HOME` is unset, so its OHOS presentation and text behavior remain
unobserved.

CI and headless Xvfb results are behavior evidence, not physical-desktop L3
evidence. Do not label a matrix row L3 without a matching desktop or device run
and an observed presentation route.

## IME composition core evidence

`moui_sun/input/ime` adds a portable IME composition core: immutable session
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

On top of that core, checked-in desktop adapter packages add macOS
Objective-C++ `NSTextInputClient`, Windows C++ IMM32/WndProc, and Linux C GTK3
IM context shims over a shared deterministic pure-C host engine. Each package
has a native shim, portable unavailable fallback, typed availability probe,
build route, and deterministic seams; `tests/ime_hosts` exercises the bridge
contract and dispose/idempotence, while `tests/ime_hosts_proof` writes a
byte-stable 48-check report across macOS, Windows, and Linux seams. Only system
OS APIs and SDK headers are used; no vendored SDK, downloaded binary, MoUI
source copy, Skia, or third-party IME/input wrapper is added.

Fresh CI run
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
and Node IME validator/runner tests `18/18` in the Linux job.

All three desktop build/link routes passed in CI: macOS linked system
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
or iOS/Android/HarmonyOS IME bridge has been observed. This evidence does not
promote `inputIme` or any parity platform cell; the matrix and scorecard keep
`inputIme` `partial` and all 17 parity capability cells unchanged.

```sh
moon test moui_sun/input/ime/host_engine \
  moui_sun/input/ime/macos \
  moui_sun/input/ime/windows \
  moui_sun/input/ime/linux \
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
```

See [ime.md](ime.md) for the model, limits, host contract, desktop adapter
routes, evidence boundary, and remaining platform routes.

## Vulkan proof

Run the proof from the repository root:

```sh
moon test moui_sun_renderer/vulkan --target native
moon run tests/vulkan_smoke --target native
node scripts/run-vulkan-smoke.mjs
```

`tests/vulkan_smoke` probes the system Vulkan loader, creates a real offscreen
context, paints a deterministic 32x32 scene with a clear, red rect, blue rounded
rect, and red-to-blue gradient, then checks representative pixels. It also
consumes the backend-neutral `moui_sun_renderer/gpu_proof_contract` fixtures:
15 visual command fixtures (`fill_rect`, `fill_rounded_rect`,
`fill_rounded_rect_brush_solid`/`_linear`/`_radial`, `stroke_rect`,
`stroke_rounded_rect`, `stroke_rounded_rect_brush_solid`/`_linear`/`_radial`,
`rect_clip`, `clip_under_transform`, `affine_transform`, `opacity_nested`, and
`nested_opacity_transform`) plus `texture_composite`. The texture fixture uploads
a deterministic 4x4 RGBA8 quadrant pattern, composites it at 0.5 opacity over
the offscreen target, and exercises a rectangular-clipped draw. Every legacy and
feature render repeats twice and requires byte-identical output and FNV-1a64
checksums. The Node wrapper validates per-feature status and checksums, writes
`artifacts/vulkan-smoke/report.json`, and prints a GitHub warning marker when no
loader or compatible device exists.

On this Linux host, the local llvmpipe Vulkan probe observed
`llvmpipe (LLVM 20.1.2, 256 bits)`, driver `104865800`, API `1.4.318`, and CPU
device type under boundary `offscreen-vulkan-proof-not-physical-desktop-L3`.
The legacy proof reported 460 non-clear pixels at FNV-1a64
`6107042109939097997`; the shared feature checksums, all repeat-identical, are
recorded in `matrix.json` `vulkanEvidence.localLlvmPipeRun`. These are
offscreen-only runtime results, not physical-desktop L3, CPU pixel parity, or
native-window presentation.

`SKIP:` is a first-class result, not a pass. A missing loader, no physical
device, or no RGBA8 offscreen-capable device remains a typed CPU fallback. The
proof uses the system loader (`libvulkan.so.1` / `vulkan-1.dll`) with no
third-party wrapper and accepts lavapipe as CI evidence.

The Vulkan command gate accepts exactly the commands with deterministic
offscreen proof: clear, rect/stroke, rounded rect/stroke/fill, brush fills and
strokes carrying solid or two-stop linear/radial payloads, and the rectangular
clip/transform/vertex-opacity scope stack. Multi-stop linear/radial and conic
`StopsGradient` payloads are rejected by the gate, as are public `DrawImage`,
rounded/path clips, text, paths, shadows, layers, retained layers, filters,
shader effects, platform views, and overlays; all take the one-shot CPU
fallback. RGBA8 upload/composite exists only as the internal
`texture_composite` proof path; it does not implement public image decoding,
atlas/cache lifecycle, or transformed texture draws.

## D3D12 proof

Run the proof from the repository root:

```sh
moon test moui_sun_renderer/d3d12 --target native
moon test tests/d3d12_smoke --target native
moon run tests/d3d12_smoke --target native
node scripts/run-d3d12-smoke.mjs
```

The internal `moui_sun_renderer/d3d12` package owns a Windows-only backend with
typed probe status (`Ready`, `LoaderMissing`, `NoAdapter`, `Unsupported`,
`InitFailed`), a device/queue/context lifecycle, an offscreen R8G8B8A8 target,
GPU readback, and a graphics pipeline whose HLSL is compiled through the
system `D3DCompile`. It resolves only `d3d12.dll`, `dxgi.dll`, and
`d3dcompiler_47.dll` at runtime; no DirectX SDK import library, DirectXMath,
DX12 helper/wrapper, Vulkan SDK, Skia, or third-party
graphics/windowing/shader-compiler library is linked. Linux and macOS compile
`sun_d3d12_unavailable.c`, which returns typed loader-missing status and
selects CPU.

Adapter selection enumerates DXGI adapters and prefers hardware. It reports
`adapter: "warp"` only after an explicit `IDXGIFactory4::EnumWarpAdapter` or a
software-flagged Basic Render Driver is observed; a null default adapter is
never relabeled as WARP. The deterministic proof reuses the shared 76-byte
visual wire geometry and paints a 32x32 scene containing a white clear, red
axis-aligned rect, blue rounded rect, red-to-blue two-stop linear gradient, and
green-to-black two-stop radial gradient. It checks representative pixels,
renders twice, and requires byte-identical pixels and equal FNV-1a64 checksums
when D3D12 is available.

The shared feature pass consumes the same backend-neutral fixtures as Vulkan
and GLES: its 16 features cover the five fill fixtures, five stroke fixtures,
two rectangular-clip fixtures, affine transform, two nested-opacity fixtures,
and `texture_composite`. The gate rejects the five stroke fixtures and reports
`gate-rejected-cpu-fallback` instead of a pixel pass, while the five fills,
rectangular clip, affine transform, nested opacity, and internal proof-only
RGBA8 texture/composite path are gate-accepted and ran on fresh Windows CI run
`50534867927` with repeat-identical checksums matching GLES. Pre-device tests
validate the gate and invalid-size rejection.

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
such, never physical-desktop L3 or native-window presentation.

Fresh Windows CI evidence is recorded in `matrix.json`
`d3d12Evidence.observedWindowsRun`: MoUI-Sun CI run `50534867927` (Windows job
`155929363640`, commit `f3d0b75`) passed with `adapter: "warp"`, device
`Microsoft Basic Render Driver` (vendor `0x1414`, device `0x008c`), feature
level `11.0`, package tests `12/12`. The legacy proof had 436 non-clear pixels
at FNV-1a64 checksum `17774717492367158877`, and all 11 accepted shared
fill/clip/transform/opacity/proof-only texture scenes were repeat-identical and
matched GLES checksums; the five stroke fixtures reported
`gate-rejected-cpu-fallback`. This is offscreen WARP runtime evidence under
boundary `offscreen-warp-not-physical-desktop-L3`; hardware-adapter D3D12
runtime evidence remains unobserved, and it does not promote Windows Vulkan or
GLES cells, physical desktop L3, swapchain/native-window presentation, or
unsupported commands.

The D3D12 command gate accepts `Clear`, `FillRect`, `FillRoundedRect`,
`FillRoundedRectBrush` with solid or two-stop linear/radial payloads, and the
rectangular clip/transform/opacity scope stack; it rejects strokes,
`StopsGradient` multi-stop/conic brushes, and other unsupported commands, and
rejects frames carrying platform views or overlays. The gate-audited fill/clip/
transform/opacity and proof-only texture commands now have observed Windows
runtime checksums. Public
`DrawImage`, text, paths, shadows, layers, retained layers, filters, shader
effects, rounded/path clips, and unsupported commands take the one-shot CPU
fallback. Capability rows report Rect, RoundedRect, and Gradient supported;
Clip, Transform, and Opacity partial; Image and the remainder gap. A bound D3D12
session pairs a pre-bound CPU companion: unsupported commands, failed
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
`moui_sun_renderer/gpu_proof_contract` fixtures as Vulkan, including the
15 visual command fixtures and the deterministic RGBA8 upload/composite and
clipped-composite scene. It checks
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
reported 860 non-clear pixels at FNV-1a64 `13094778244054615789`, and all 16
shared feature checksums were repeat-identical and matched the historical local
Vulkan values recorded under `vulkanEvidence.localLlvmPipeRun` and
`glesEvidence.localLlvmPipeRun`. Fresh main CI run `50534867927` Linux job
`155929363786` observed GLES pass on Mesa `25.2.8-0ubuntu0.24.04.5` with the
same legacy checksum and 16 repeat-identical features, while Vulkan smoke
skipped because no usable physical device was present. Both Linux Vulkan and
GLES evidence are offscreen scope, not physical-desktop L3, physical Android,
CPU pixel parity, or swapchain presentation.

The GLES command gate accepts `Clear`, `FillRect`, `StrokeRect`,
`FillRoundedRect`, `StrokeRoundedRect`, `FillRoundedRectBrush`,
`StrokeRoundedRectBrush` with solid or two-stop linear/radial payloads, and the
rectangular clip/transform/opacity scope stack. It rejects `StopsGradient`
multi-stop/conic brushes. Frames carrying platform views or runtime overlays
are rejected.
Public `DrawImage`, `DrawShadow`, `DrawText`, `DrawPath`, `DrawShaderEffect`,
`PushRoundedClip`/`PopRoundedClip`, `PushPathClip`/`PopPathClip`,
`PushLayer`/`PopLayer`, `BeginRetainedLayer`/`EndRetainedLayer`, and
`PushFilter`/`PopFilter` take the one-shot CPU fallback. Its capability catalog
marks Rect, RoundedRect, and Gradient supported; Clip, Transform, and Opacity
partial; Image and the remaining rows gap. Strokes, rectangular clip, affine
transform, and vertex opacity are accepted only with their shared offscreen
pixel fixtures; RGBA8 upload/composite remains proof-only and does not
implement public image decoding or an atlas/cache lifecycle.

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
GLES frames still present through the host CPU route after readback rather than
a GLES swapchain or native window.

## Status vocabulary

Every cell must have one of these statuses:

- `supported`: a passing automated test or checked behavioral artifact covers
  the capability on that platform route.
- `partial`: the capability is implemented and tested only for part of its
  contract, matching the provider catalog status. `TextShaping` and `EmojiText`
  are deliberately partial: the three text suites prove the exercised cluster,
  caret, fallback, wrapping, bounded UBA levels/mirroring, and COLR v0/CPAL plus
  bounded COLR v1 paint paths, not the full shaping or color-emoji contract.
- `missing`: the capability is not implemented on that platform route.
- `not-applicable`: the capability does not apply to that platform route.
- `unknown`: there is no platform-specific evidence either way. This is never
  silently promoted to `supported`.

The desktop cells are `supported` or `partial` because the native CI jobs run
the renderer tests, golden scenes, provider tests, and host presentation
regressions. The iOS capability cells are mapped only from the bounded
simulator capability report: 13 cells are `supported`, while `Clip`,
`TextShaping`, `EmojiText`, and `AsyncImage` are `partial` and cite both their
proof artifact and `gap-ios`. The Android cells remain `unknown` because the
CI-observed host proof is not an Android runtime capability test. The
HarmonyOS cells are `unknown` because only host-side adapter evidence exists
and no OHOS build/link or device/emulator proof has been observed. Android and
HarmonyOS rows cite a `gap-audit` evidence entry; no mobile cell borrows a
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
report is `incomplete`, because the visual reference and per-capability mobile
runtime evidence are expected to be absent in this P0 step. A bounded iOS
simulator capability report now maps the iOS cells, but Android/HarmonyOS
capability evidence, physical-device runtime evidence, and the visual reference
remain absent. It exits `1` for a validation error or a failed suite.
`--require-complete` makes `incomplete` a failure. Skipped suites and skipped
visual checks are never counted as passed.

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
passing suites, and no visual reference. It means "the skeleton worked and the
claim is not yet proven", not "parity passed".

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
change from the recorded 7.93% / 19.72% baseline.

Generate the Sun side in this repository:

```sh
node scripts/visual-control-matrix.mjs --renderer sun --out artifacts/vm-sun --keep-rgba
```

Generate the optional Skia reference only on a Skia-capable, owner-managed
host:

```sh
node scripts/visual-control-matrix.mjs --renderer skia --out artifacts/vm-skia --keep-rgba
```

Skia remains outside the workspace and outside the default runtime closure. It
is allowed only in the optional benchmark or a future optional parity/reference
package such as `tests/parity/skia_matrix`; `tools/validate-release-closure.mjs`
enforces that boundary.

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
skeleton report with `--skip-suites`. It does not run the Skia visual gate and
does not change the existing release or visual gate. The report is uploaded
with the Linux behavior evidence so reviewers can see the matrix coverage and
the explicit gaps. The Linux job also installs system AT-SPI2/D-Bus headers,
builds/links the Linux shim, runs the deterministic 183-check host-engine test
and validates its report, runs the desktop seam tests, and requires two
byte-identical 60-check host proofs; the macOS and Windows jobs compile/link
their NSAccessibility/UIA shims where the SDK exists or emit explicit `SKIP:`
reports, run their deterministic host-engine and seam tests, upload their
reports, and include the portable accessibility package in their core test
list. CI rejects malformed reports or claimed passes without evidence while
accepting explicit SDK/runtime SKIPs. Compile/link and seam results are not
inspector or screen-reader certification.
The Linux, macOS, and Windows jobs also run bounded IME steps: focused MoonBit
core/seam tests, a pure-C host-engine test, two byte-identical core proof runs,
two byte-identical desktop seam proof runs, native bridge compile/link steps,
and report validation; the Linux job also runs the Node IME validator and
runner tests. Native bridge routes emit explicit SKIP reports when their OS SDK
is unavailable, and runtime API probes always start at SKIP unless a real
input-method session is observed. The macOS job runs the existing
`tests/macos_sun_ime_smoke` fixture through a strict wrapper that passes only
with required AppKit `NSTextInputClient` markers or emits an explicit `SKIP:`
when no desktop session is available, and never claims candidate UI rendering
or physical-desktop L3. Fresh CI run `50618941578` attempt 2 at code head
`3103bdd` observed focused IME tests `20/20`, pure-C host-engine `127/127`, core
proof `9/9` twice with byte-identical reports, hosts proof `48/48` twice with
byte-identical reports, Node IME tests `18/18`, and all three desktop bridge
build/link routes passing; the macOS fixture smoke observed required AppKit
markers and the composition visual marker under
`behavior-evidence-not-physical-desktop-L3`, while the Linux/Windows runtime
API probes explicitly skipped without an input-method/display session. No
compile/link, mapping, probe, or seam result is counted as platform IME
runtime observation or promotes `inputIme`/any parity cell.
The macOS and Windows jobs keep their existing Sun test and golden coverage.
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
host-simulated GLES smoke with `offscreen-gles-android-host-sim`. The iOS job
adds only the bounded simulator capability proof, strict parity validation for
an executed report, and an explicit `SKIP:` report when simulator
prerequisites are unavailable; the macOS and HarmonyOS jobs keep their existing
routes and none of those jobs is changed by the GLES or D3D12 backends.
The Linux job runs `tests/text_conformance`, `tests/text_v2`, and
`tests/text_v3` twice and requires each suite's `report.json` and `summary.md`
to be byte-identical across the two runs; all three artifact directories are
uploaded with the Linux behavior evidence.
The Linux job also runs the bounded `scripts/run-wasm-browser-smoke.mjs` step,
validates `artifacts/wasm-browser-smoke/report.json` with
`tools/validate-wasm-browser-report.mjs`, and uploads
`moui-sun-wasm-browser-evidence`; a missing system Chrome/Chromium binary is an
explicit SKIP, while a mismatch or fabricated/missing report field fails. Fresh
main CI run `50534867927` observed wasm-gc core `813/813` and scene `2/2`,
headless Google Chrome `158.0.8127.88` pass the real DOM Canvas2D route with
checksum `2412021406753178770`, `6144` pixels / `24576` bytes, and two stable
runs.
