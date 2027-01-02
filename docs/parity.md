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
  reports. The separate `tests/text_shaping` suite writes 16 deterministic
  scripted shaping-contract cases, while matching-host proof scripts link only
  system HarfBuzz, CoreText, or DirectWrite and validate native report
  structure and observed metadata. See `docs/text-conformance.md` for the
  commands, schemas, fixture policy, and remaining gaps.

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
| Windows | `sun_cpu` through the MoUI host CPU-present target; internal D3D12 first when its probe succeeds, then internal Vulkan and GLES through portable paths. D3D12 has legacy offscreen proof and a hidden-Win32-HWND DXGI swapchain route: historical pre-rebase PR #37 CI run `50657952269` (Windows job `156314066876`, code commit `0c82cbd` on old base `c576cfb`) observed hidden-HWND WARP presentation twice under boundary `hidden-hwnd-warp-not-physical-desktop-L3` with WARP `Microsoft Basic Render Driver`, 4 presented frames, readback/repeat checksum `6107042109939097997`, and resize `40x24` checksum `16119681303077079437` on that pre-rebase tree only. Historical merged-main CI run `50534867927` (job `155929363640`, commit `f3d0b75`) observed repeat-identical checksums for the 11 accepted shared offscreen fill/clip/transform/opacity/proof-only texture scenes matching GLES, while five stroke fixtures gate-reject to CPU; that pre-rebase Windows job also re-observed the offscreen WARP smoke pass with legacy checksum `17774717492367158877`, the same 11 accepted shared scenes repeat-identical matching GLES, and five strokes `gate-rejected-cpu-fallback`; Windows Vulkan/GLES runtime device probes remain unobserved and emitted exact loader SKIPs (`SKIP: MoUI Vulkan whitebox skipped: Vulkan loader missing`, `SKIP: MoUI Vulkan proof skipped: Vulkan loader not found`, `SKIP: MoUI GLES whitebox skipped: GLES loader missing: system EGL/GLES backend is not compiled for this host`, `SKIP: MoUI GLES proof skipped: GLES loader not found`), while unavailable hosts report explicit SKIP with stage diagnostics. PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739` | Native CI plus D3D12 offscreen WARP/hardware and hidden-HWND WARP virtual-window behavior evidence or explicit SKIP; not physical-desktop L3 or physical GPU hardware |
| Linux | `sun_cpu` through the MoUI host CPU-present target; internal Vulkan then GLES render their supported visual subsets offscreen and through virtual X11 windows when probes succeed, with one-shot CPU fallback. Both share the backend-neutral feature/texture proof contract. Historical pre-rebase PR #37 CI run `50657952269` (Linux job `156314066959`, code commit `0c82cbd` on old base `c576cfb`) observed Vulkan and GLES offscreen smoke passes (legacy checksums `6107042109939097997` and `13094778244054615789`, each with 16 repeat-identical features), plus Vulkan X11 swapchain and GLES EGL X11 window-surface presentation twice under Xvfb (`:99`, screen `320x240x24`) on Mesa llvmpipe, with 4 frames, readback/repeat checksum `6107042109939097997`, resize checksum `16119681303077079437`, and repeat-identical reports under `xvfb-llvmpipe-virtual-window-not-physical-desktop-L3` on that pre-rebase tree only. PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739` | Native CI plus llvmpipe offscreen and Xvfb virtual-window proof behavior evidence; not physical-desktop L3 or physical GPU hardware |
| iOS | `IosHostSurface` CPU present route plus the shared CoreText bridge; `scripts/ios/run-simulator-proof.sh` runs the route proof and 17 deterministic CPU/CoreText capability scenes twice. The bounded iOS UIKit `UITextInput` adapter, Objective-C++ bridge, portable unavailable stub, and `scripts/ime-ios/` runner/validator route add an in-process simulator composition proof over shared host-engine platform code `4`. | `supported` at route level; historical pre-final PR #34 head `04670be17987e01455f2096e612402967f05bcf1` CI run `50600083489` (attempt 1 cancelled overall; iOS job `156132794316` passed) observed Xcode 26.6 / iPhoneSimulator 26.5 compiling `arm64-apple-ios15.0-simulator`, the route proof on `iOS 26.2` / `iPhone 16e` with checksum `2412021406753178770` and CoreText status `0`, and a repeat-identical capability report mapping 13 iOS cells `supported` and 4 bounded `partial` cells (`Clip`, `TextShaping`, `EmojiText`, `AsyncImage`) under boundary `ios-simulator-cpu-coretext-not-physical-device-L3` on that pre-final tree only; historical pre-rebase PR #37 CI run `50657952269` (job `156314066661`, code commit `0c82cbd` on old base `c576cfb`) observed combined native tests `16/16` but emitted `SKIP: CoreSimulator has no available devices; install an iOS simulator runtime in Xcode` on that pre-rebase tree only. PR #34 later merged as `363e6096d1412bf27e5889ae21bd4c1f6c88aacc` after final head `9a1df22e1ed1faa12677483b875ac92adae90c87` passed PR CI run `50604487556` and merged-main CI run `50606046050`; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`. PR #188 code-head CI run `53208989464` iOS job `164773307114` at head `0629b3e886f60a9d073a2ff1ee96a6db98083f90` observed the bounded UIKit `UITextInput` bridge object included in the simulator archive, the portable stub excluded, and two repeat-identical in-process composition runs with zero retained handles, objects, and callback/cleanup errors under pass boundary `ios-hosted-simulator-sun-uikit-text-input-ime-bridge-in-process-composition-not-system-keyboard-not-external-ime-not-physical-device-L3`; this is not physical-device L3, an iOS Metal backend, system keyboard/external IME delivery, candidate-window UI, VoiceOver, OS keyboard focus, or full mobile input parity |
| Android | `AndroidHostSurface` CPU present route plus the JNI `android.text` bridge and managed-emulator Activity/JNI harness; `scripts/android/build.sh` builds both ABIs and compiles/links the internal GLES native object against system EGL/GLESv2; `scripts/android/build-proof-apk.sh` builds and verifies the x86_64 proof APK; GLES host-simulated smoke is labeled `offscreen-gles-android-host-sim` | `partial`; historical pre-rebase PR #37 CI run `50657952269` (job `156314067014`, code commit `0c82cbd` on old base `c576cfb`) observed host tests `1024/1024`, GLES package `12/12`, presentation whitebox `11/11` on the host-simulated/compile-only route, both NDK ABI compiles, the host JVM/JNI checksum `2412021406753178770`, and a verified APK (SHA-256 `51d859d4675bcabb0ab3d5ee6d9a7fb2e7734bec957f4a0dcacb5c0c9c32ca5f`) on that pre-rebase tree only, but the managed-emulator run emitted `SKIP: /dev/kvm exists but is not readable/writable by runner; KVM acceleration is unavailable to this host user` under `emulator-route-level-not-physical-device-L3`, so runtime presentation/text and per-capability cells remain unobserved/`unknown`; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739` |
| HarmonyOS | `HarmonyOsHostSurface` source-only CPU/ArkUI route plus the typed ArkGraphics2D text bridge | `partial`; historical pre-rebase PR #37 CI run `50657952269` (job `156314066976`, code commit `0c82cbd` on old base `c576cfb`) observed host tests `9/9` twice and portable shim/RGBA/text/shared smoke checks pass on that pre-rebase tree only, but the OHOS build emitted `SKIP: OHOS_NDK_HOME is not set; the HarmonyOS NDK/DevEco toolchain is unavailable on this host (SKIP: no OHOS build observed)` and `runtimeObserved` remained false, so no OHOS build/link or device/emulator runtime proof has been observed and per-capability cells stay `unknown`; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739` |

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
Windows D3D12 has a separate historical merged-main WARP offscreen proof for 11
accepted shared scenes and a hidden-HWND WARP presentation proof; Windows
Vulkan itself has no runtime device proof. Bounded public `DrawImage` frames
of one or two distinct decoded RGBA8 images are implemented on Vulkan, GLES,
and D3D12, locally proved on Vulkan/GLES llvmpipe, and observed repeat-identically
on Windows WARP in PR CI run `52866660871` (Windows job `163661522973`, artifact
`18289495653`, with checksums and counters recorded below). Text, atlas/cache
lifecycle, async image delivery, transformed texture draws, paths, layers, filters,
shader effects, rounded/path clips, platform views, overlays,
rotated/skewed/non-uniform transforms, layer-group opacity, physical-desktop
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
work: the five fills, rectangular clip/transform/opacity, and the proof-only
texture path are accepted, while the five strokes report CPU fallback.
Historical merged-main Windows CI run `50534867927` observed repeat-identical
checksums for all 11
accepted shared feature/texture scenes, matching GLES values. D3D12 does not
promote any Windows Vulkan or GLES cell, any Linux/macOS cell, or any mobile
cell. `d3d12Evidence.presentationObservation` records the hidden Win32 HWND
DXGI swapchain route on WARP, not the offscreen proof: 4 frames, checksum
`6107042109939097997`, resize checksum `16119681303077079437`, repeat-identical
reports, zero fallback events, and boundary
`hidden-hwnd-warp-not-physical-desktop-L3`. Linux and macOS compile only the
portable loader-missing shim, so D3D12 evidence is Windows-only and covers
offscreen plus hidden-HWND virtual-window behavior.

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
shared, busy SwiftShader host; the production Sun WebGPU renderer/host surface
and GPU geometry rasterization remain unimplemented, and hardware GPU,
physical-browser L3, quiet-host timing, gate pass, parity, or superiority is
not claimed.

## Accessibility core evidence

`moui_sun_renderer/accessibility` adds a portable accessibility core: bounded roles and
tree limits, stable node ids and parent/child structure, deterministic
pre-order and focus traversal, deepest hit-testing, typed action dispatch,
live-region announcements, an immutable structural diff, and a revisioned mock
host bridge. `tests/accessibility` contains the focused unit suite, and
`tests/accessibility_proof` writes a byte-stable JSON report that exercises
traversal, focus order and wrap, hit-testing, `Press`, `SetValue`, a polite
announcement, and all five diff kinds.

On top of that core, checked-in desktop adapter packages add macOS
NSAccessibility, Windows UIA COM, and Linux AT-SPI2 D-Bus shims over a shared
deterministic pure-C host engine. `moui_sun_renderer/accessibility/<platform>` packages
implement `AccessibilityHost` with typed availability probes, portable
unavailable fallbacks, publish/prune state, announcement priorities, focus
requests, and platform-action queues; `tests/accessibility_hosts` exercises
the bridge contract and dispose/idempotence, while
`tests/accessibility_hosts_proof` writes a byte-stable 60-check report across
the three deterministic seams.

This evidence covers portable semantics, checked-in desktop adapter routes,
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
cell. No accessibility inspector or screen-reader interaction has been
observed; announcement and focus behavior remains limited to what the desktop
shims compiled/tested; macOS/Windows compile/link results depend on their CI
SDKs and emit explicit `SKIP:` reasons when unavailable; iOS UIKit, Android
accessibility, and HarmonyOS ArkUI bridges remain future work. The matrix and
scorecard keep accessibility `partial`; the platform capability cells remain
unchanged.

```sh
moon test moui_sun_renderer/accessibility --target native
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
not `supported`. HarmonyOS passed host tests `9/9` twice and portable smoke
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
parity/superiority, hardware GPU, quiet host, or release approval. Android and
HarmonyOS mobile IME bridges remain absent.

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
in-process simulator protocol composition only, Android/HarmonyOS mobile IME
bridges remain absent, accessibility and `inputImage` stay partial,
`inputIme` stays partial, and all 17 parity capability cells remain unchanged.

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
`texture_composite` proof. The texture fixture uploads a deterministic 4x4 RGBA8
quadrant pattern, composites it at 0.5 opacity over the offscreen target, and
exercises a rectangular-clipped draw. The image fixtures prove one and two
distinct decoded RGBA8 sources in explicit slots 0 and 1 with repeat-identical
checksums and per-image slot/probe counters. Every legacy and feature render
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
`vulkanEvidence.localLlvmPipeRun`. On 2026-12-31, a current-tree rerun on the
same host and boundary observed the same legacy proof, 20 repeat-identical
features (the 19 shared fixtures plus the Vulkan-only `push_filter_blur`
fixture), and the bounded image fixtures: `draw_image_stretch` at 256
non-clear pixels / FNV-1a64 `10335227934734836773` with counters `1/1/5`, and
`draw_image_two_stretch` at 384 non-clear pixels / FNV-1a64
`2217747097984697381` with counters `2/2/6`; both checksums match the GLES
run. These are offscreen-only runtime results, not physical-desktop L3, CPU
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
at repeat-identical FNV-1a64 checksum `2217747097984697381`. More than two
image runs, duplicate/identical sources, missing or undecodable sources, an
unsupported command or brush/blend/transform/fit outside the visual subset,
host-owned pixels/overlays, or a malformed wire payload takes the one-shot CPU
fallback. There is no atlas/cache lifecycle, async delivery, transformed
texture draw proof, or full image parity; the internal `texture_composite`
proof path remains available.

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

The historical merged-main shared feature pass covered 16 backend-neutral
fixtures: the five fill fixtures, five stroke fixtures, two rectangular-clip
fixtures, affine transform, two nested-opacity fixtures, and
`texture_composite`. The gate rejected the five stroke fixtures and reported
`gate-rejected-cpu-fallback` instead of a pixel pass, while the five fills,
rectangular clip, affine transform, nested opacity, and internal proof-only
RGBA8 texture/composite path were gate-accepted and ran on Windows CI run
`50534867927` with repeat-identical checksums matching GLES. The current tree
extends the shared pass to 19 fixtures (the 15 visual fixtures, `shadow`,
`draw_image_stretch`, `draw_image_two_stretch`, and `texture_composite`) and
accepts bounded one- or two-image public `DrawImage` frames; the two-image
fixture was observed repeat-identically on Windows WARP in PR CI run
`52866660871`, job `163661522973`, artifact `18289495653`. Pre-device tests validate
the gate, bounded image count, malformed wire records, and invalid-size
rejection.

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

Historical merged-main Windows CI evidence is recorded in `matrix.json`
`d3d12Evidence.observedWindowsRun`: MoUI-Sun CI run `50534867927` (Windows job
`155929363640`, commit `f3d0b75`) passed with `adapter: "warp"`, device
`Microsoft Basic Render Driver` (vendor `0x1414`, device `0x008c`), feature
level `11.0`, package tests `12/12`. The legacy proof had 436 non-clear pixels
at FNV-1a64 checksum `17774717492367158877`, and all 11 accepted shared
fill/clip/transform/opacity/proof-only texture scenes were repeat-identical and
matched GLES checksums; the five stroke fixtures reported
`gate-rejected-cpu-fallback`. Historical pre-rebase PR #37 CI run `50657952269`
Windows job `156314066876` at code commit `0c82cbd` on old base `c576cfb`
observed D3D12 package `16/16`, D3D12
smoke `2/2`, and D3D12 presentation `3/3`; its offscreen WARP smoke re-observed
legacy checksum `17774717492367158877`, all 11 accepted shared scenes
repeat-identical matching GLES, and five strokes `gate-rejected-cpu-fallback`.
This is offscreen WARP runtime evidence under
boundary `offscreen-warp-not-physical-desktop-L3`; hardware-adapter D3D12
runtime evidence remains unobserved, and it does not promote Windows Vulkan or
GLES cells, physical desktop L3, hardware-adapter or real-display presentation,
or unsupported commands. The historical pre-rebase run is not evidence for the
final tree; PR #37 later merged as `af2812d` after final rebased head `915d744`
passed PR CI run `50794680033` and merged-main CI run `50950272739`.

The D3D12 command gate accepts `Clear`, `FillRect`, `FillRoundedRect`,
`FillRoundedRectBrush` with solid or two-stop linear/radial payloads, bounded
one- or two-image `DrawImage` frames, and the rectangular
clip/transform/opacity scope stack; it rejects strokes, `StopsGradient`
multi-stop/conic brushes, and other unsupported commands, and rejects frames
carrying platform views or overlays. Gate-audited fill/clip/transform/opacity
and proof-only texture commands have observed Windows runtime checksums from
the historical 16-feature tree. Bounded public `DrawImage` frames decode one
or two distinct RGBA8 (PNG/BMP/JPEG) sources into explicit native texture
slots 0 and 1 and bind each run's own texture; placement/fit/crop, clip,
opacity, and existing scope-stack semantics are preserved. The shared
`draw_image_stretch` fixture is gated for the D3D12 proof and observed
repeat-identical FNV-1a64 checksum `10335227934734836773` with 256 non-clear
pixels on WARP in Windows CI run `52182382860`, job `161362664626`; the shared
`draw_image_two_stretch` fixture (384 non-clear pixels, checksum
`2217747097984697381`, counters `2/2/6`) was observed repeat-identically on
WARP in Windows CI run `52866660871`, job `163661522973`, artifact
`18289495653`, matching Linux llvmpipe Vulkan/GLES. More than
two image runs, duplicate/identical sources, missing or undecodable sources,
unsupported commands or brush/blend/transform/fit outside the visual subset,
host-owned pixels/overlays, or malformed wire records take the one-shot CPU
fallback. A frame carrying exactly one
`DrawText` run over the visual subset takes the bounded single-atlas glyph
path described above: one 1024x1024 RGBA8 coverage atlas page lowered
through the shared text wire into pipeline-1 quads via a `PSMainText`
pipeline state, with a second run, an image run, layers, filters, or a run
the engine cannot lay out or rasterize onto page 0 gate-rejecting to the
one-shot CPU fallback; the shared `draw_text_glyph_atlas` fixture observed the same
repeat-identical FNV-1a64 checksum (`6611460756659092933`) and 24
non-clear pixels as Vulkan/GLES on WARP in Windows CI run `52182382860`,
job `161362664626` (clip/opacity proof and 23/23 D3D12 tests). Paths,
layers, retained layers, filters, shader effects,
rounded/path clips, and unsupported commands also take the one-shot CPU
fallback. Capability rows report Rect, RoundedRect, and Gradient
supported; Clip, Transform, Opacity, Image, Text, and Shadow partial; the
remainder gap. A bound D3D12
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
`draw_image_two_stretch`, and the deterministic RGBA8 upload/composite and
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
reported 860 non-clear pixels at FNV-1a64 `13094778244054615789`, and its
historical 16 shared feature checksums were repeat-identical and matched the
historical local Vulkan values recorded under `vulkanEvidence.localLlvmPipeRun`
and `glesEvidence.localLlvmPipeRun`. On 2026-12-31, a current-tree rerun on
the same host under `offscreen-gles-not-physical-desktop-L3` observed the same
legacy proof and 19 repeat-identical shared features, matching the current
Vulkan image checksums: `draw_image_stretch` at 256 non-clear pixels /
`10335227934734836773` with counters `1/1/5`, and `draw_image_two_stretch` at
384 non-clear pixels / `2217747097984697381` with counters `2/2/6`. Historical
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
repeat-identical checksum `2217747097984697381`. More than two image runs,
duplicate/identical sources, missing or undecodable sources, unsupported
commands or brush/blend/transform/fit outside the visual subset, host-owned
pixels/overlays, or malformed wire records take the one-shot CPU fallback.
`DrawText`, `DrawPath`,
`DrawShaderEffect`, `PushRoundedClip`/`PopRoundedClip`,
`PushPathClip`/`PopPathClip`, `PushLayer`/`PopLayer`,
`BeginRetainedLayer`/`EndRetainedLayer`, and `PushFilter`/`PopFilter` take the
one-shot CPU fallback. Its capability catalog marks Rect, RoundedRect, and
Gradient supported; Clip, Transform, Opacity, Image, Text, and Shadow partial;
the remaining rows gap. Strokes, rectangular clip, affine transform, and vertex opacity are
accepted only with their shared offscreen pixel fixtures; the internal
`texture_composite` proof path remains available, and there is no atlas/cache
lifecycle or async delivery.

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

## Status vocabulary

Every cell must have one of these statuses:

- `supported`: a passing automated test or checked behavioral artifact covers
  the capability on that platform route.
- `partial`: the capability is implemented and tested only for part of its
  contract, matching the provider catalog status. `TextShaping` and `EmojiText`
  are deliberately partial: the three text suites prove the exercised cluster,
  caret, fallback, wrapping, bounded UBA levels/mirroring, and COLR v0/CPAL plus
  bounded COLR v1 paint paths; the separate shaping contract and desktop
  system-font bridges prove only the portable shaped-run protocol and
  host-local HarfBuzz/CoreText/DirectWrite fixture subsets, not full shaping,
  cross-platform glyph-id identity, or the color-emoji contract.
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
gaps. The Linux job also installs system AT-SPI2/D-Bus headers,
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
and report validation; the Linux job also runs the portable iOS adapter seam
tests and the Node IME validator and runner tests. Native bridge routes emit
explicit SKIP reports when their OS SDK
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
host-simulated GLES smoke with `offscreen-gles-android-host-sim`. The iOS job
adds only the bounded simulator capability proof, strict parity validation for
an executed report, and an explicit `SKIP:` report when simulator
prerequisites are unavailable; the macOS and HarmonyOS jobs keep their existing
routes and none of those jobs is changed by the GLES or D3D12 backends.
The Linux job runs `tests/text_conformance`, `tests/text_v2`, and
`tests/text_v3` twice and requires each suite's `report.json` and `summary.md`
to be byte-identical across the two runs; all three artifact directories are
uploaded with the Linux behavior evidence.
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
