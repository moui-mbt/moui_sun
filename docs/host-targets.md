# Host target matrix

The machine-readable matrix is
[`checks/host-targets.json`](../checks/host-targets.json). It records an
explicit claim for every target instead of inferring support from a package
that merely compiles.

| Target | Kind | Status | Route artifact |
|---|---|---|---|
| macOS | desktop | supported | `moui_sun/softbuffer/native_renderer.c` |
| iOS | mobile | supported | `scripts/ios/build.sh` |
| Android | mobile | partial | `scripts/android/build.sh` |
| HarmonyOS | mobile | partial | `scripts/harmonyos/build.sh` |
| Windows | desktop | supported | `moui_sun/softbuffer/native_renderer.c` |
| Linux | desktop | supported | `moui_sun_renderer/binding_factory.mbt` |

`supported` means the named checked-in build or present route exists and has
been observed. `partial` means a route is checked in but evidence is still
incomplete. `routeArtifact` is required for a supported or partial target and
must be absent for a stub or planned target.

## GPU accelerator status

The supported host cells above remain `supported` because the CPU route is
present and is the guaranteed fallback. GPU support is recorded separately so
a compile-only or probe-only path never promotes a host cell:

| Host | Internal accelerator | Current status | Evidence |
|---|---|---|---|
| macOS | Metal | partial | Metal package tests, direct-GPU command lowering, the macOS smoke lane, and bounded GPU-command timing evidence; PR #150 CI run `53067211883` (terminal `success`; macOS job `164326019810`, artifact `18372098646`) at probe head `b2d3613` on fresh base `acc9bb4` observed hosted `macos-latest` Metal (`Apple Paravirtual device`, registryID `4294967697`, OS `26.7.3` build `25G342`, Xcode `26.6`, Metal SDK `26.5`) passing two independent timing invocations over all six shared scenes with repeat-identical correctness hashes/non-clear pixels, real `MTLCommandBuffer` `GPUStartTime`/`GPUEndTime` durations, separate CPU-submit durations, complete cleanup, and explicit `present-latency-unobserved` under `macos-hosted-runner-metal-gpu-timestamp-present-latency-not-physical-hardware-not-physical-desktop-L3`; device classification is not physical hardware, so no hardware-GPU, physical-desktop L3, `presentMs`, competitor-parity, superiority, or gate-pass claim follows |
| Linux | Vulkan | partial | Offscreen rect + rounded rect + gradient proof with RGBA8 readback on a real Vulkan device; historical merged-main CI run `50534867927` observed Linux Vulkan package `6/6` but skipped the offscreen smoke because no usable physical device was present; historical pre-rebase PR #37 CI run `50657952269` (Linux job `156314066959`, code commit `0c82cbd`, old base `c576cfb`) observed the Vulkan offscreen smoke pass on llvmpipe (`llvmpipe (LLVM 20.1.2, 256 bits)`, driver `104865800`, API `Vulkan 1.4.318`) with legacy checksum `6107042109939097997` and 16 repeat-identical features, and also observed the X11 `VkSurfaceKHR`/`VkSwapchainKHR` route under Xvfb (`4 presented frames`, readback/repeat checksum `6107042109939097997`, resize `40x24` checksum `16119681303077079437`) under `xvfb-llvmpipe-virtual-window-not-physical-desktop-L3`; the current tree implements bounded one- or two-image public `DrawImage` frames and a 2026-12-31 local llvmpipe rerun observed 20 repeat-identical features plus `draw_image_stretch` (256 non-clear pixels, checksum `10335227934734836773`, counters `1/1/5`) and `draw_image_two_stretch` (384 non-clear pixels, checksum `2217747097984697381`, counters `2/2/6`) under `offscreen-vulkan-proof-not-physical-desktop-L3`; images beyond two, atlas/cache lifecycle, async delivery, transformed texture draws, text/paths/layers, and non-blur filters still fall back to CPU; bounded PushFilter(Blur) scopes over the visual subset (including nested blur) are proved on llvmpipe offscreen via the shared push_filter_blur fixture with repeat-identical checksums and spill probes |
| Linux | GLES | partial | Offscreen clear/rect/rounded-rect/two-stop linear and radial gradient proof with RGBA8 `glReadPixels` readback and repeat byte-identical checksums when an EGL display/context exists; historical pre-rebase PR #37 CI run `50657952269` (Linux job `156314066959`, code commit `0c82cbd`, old base `c576cfb`) observed the GLES offscreen smoke pass with legacy checksum `13094778244054615789` and 16 repeat-identical features, and also observed the EGL X11 window-surface `eglSwapBuffers` route under Xvfb on Mesa llvmpipe (`OpenGL ES 3.2 Mesa 25.2.8-0ubuntu0.24.04.5`, API `GLES 2.0 / EGL 1.5`, 4 frames, checksum `6107042109939097997`, resize checksum `16119681303077079437`) under `xvfb-llvmpipe-virtual-window-not-physical-desktop-L3`; the current tree implements bounded one- or two-image public `DrawImage` frames and a 2026-12-31 local llvmpipe rerun observed 19 repeat-identical features plus `draw_image_stretch` (256 non-clear pixels, checksum `10335227934734836773`, counters `1/1/5`) and `draw_image_two_stretch` (384 non-clear pixels, checksum `2217747097984697381`, counters `2/2/6`) under `offscreen-gles-not-physical-desktop-L3`; images beyond two, atlas/cache lifecycle, async delivery, transformed texture draws, and unsupported commands fall back to CPU once |
| Windows | D3D12 | partial | Offscreen legacy clear/rect/rounded-rect/two-stop linear and radial gradient proof plus all 19 shared backend-neutral fixtures, including the five shared stroke fixtures, with R8G8B8A8 GPU readback and repeat checksums when a system loader/compiler/adapter exists. PR CI run `53075719699` (Windows job `164353507489`, head `60653ca`, artifact `moui-sun-windows-behavior-evidence` id `18375187807`, 17004 bytes) observed `26/26` D3D12 package tests, `2/2` D3D12 smoke tests, all 19 shared fixtures `passed` and repeat-identical on `Microsoft Basic Render Driver` (vendor `0x1414`, device `0x008c`, feature level `11.0`) under boundary `offscreen-warp-not-physical-desktop-L3`; the legacy proof had 436 non-clear pixels at checksum `17774717492367158877`, and the five stroke checksums/non-clear counts exactly matched recorded Vulkan/GLES values. Historical pre-rebase PR #37 CI run `50657952269` (Windows job `156314066876`, code commit `0c82cbd`, old base `c576cfb`) observed D3D12 package `16/16`, D3D12 smoke `2/2`, and D3D12 presentation `3/3`; its hidden-HWND WARP route passed twice with 4 frames, checksum `6107042109939097997`, resize checksum `16119681303077079437` under `hidden-hwnd-warp-not-physical-desktop-L3`. Historical merged-main CI run `50534867927` (job `155929363640`, commit `f3d0b75`) observed package `12/12` and the earlier 11 accepted shared scenes repeat-identical while five strokes were `gate-rejected-cpu-fallback`. The current tree accepts `StrokeRect`, `StrokeRoundedRect`, and `StrokeRoundedRectBrush` only for solid or two-stop linear/radial brushes, and accepts 19 shared fixtures plus bounded single-run text. This Linux host's D3D12 portable shim emits `SKIP: D3D12 loader or shader compiler missing: D3D12 loader missing (portable shim)` with boundary `offscreen-d3d12-not-run-on-host`. WARP offscreen evidence is `offscreen-warp-not-physical-desktop-L3`; hardware offscreen evidence uses `offscreen-d3d12-proof-not-physical-desktop-L3`; remaining gaps include stroke coverage beyond the five shared fixtures, multi-stop/conic stroke brushes, images beyond two, atlas/cache lifecycle, async delivery, transformed texture draws, rounded/path clips, paths, layers, filters, shader effects, hardware GPU, physical-desktop L3, and real-display timing |
| Windows | Vulkan | partial | Portable stub plus checked-in hidden-Win32-surface compile/probe route; historical pre-rebase PR #37 CI run `50657952269` (Windows job `156314066876`, code commit `0c82cbd`, old base `c576cfb`) observed Vulkan package tests `13/13` and explicit loader `SKIP` probes (`SKIP: MoUI Vulkan proof skipped: Vulkan loader not found`, `SKIP: MoUI Vulkan whitebox skipped: Vulkan loader missing`, `SKIP: MoUI Vulkan hybrid test skipped: Vulkan loader not found`), but no Windows Vulkan runtime device proof yet |
| Windows | GLES | partial | Portable unavailable shim compiles and tests (historical pre-rebase PR #37 CI `11/11`) while emitting `SKIP: MoUI GLES whitebox skipped: GLES loader missing: system EGL/GLES backend is not compiled for this host`, `SKIP: MoUI GLES proof skipped: GLES loader not found`, and `SKIP: MoUI GLES hybrid test skipped: GLES loader not found`; Windows selection is D3D12 > Vulkan > GLES > CPU; no Windows runtime GLES proof yet |
| Android | GLES | partial | NDK route compiles/links `sun_gles.c` for `arm64-v8a` and `x86_64` against system `libEGL`/`libGLESv2`; host-simulated smoke is labeled `offscreen-gles-android-host-sim`. PR CI run `53075719699` Android job `164353507503` booted API 35 x86_64 software-TCG (`474` seconds, PackageManager ready) but failed managed presentation with `native ANativeWindow presentation returned status 4`, presented and PixelCopy checksums `0` versus expected `2412021406753178770`, and PixelCopy dimensions `0x0` versus expected `96x64` under `android-emulator-software-tcg-not-physical-device-L3`; this is an honest runtime failure, not a pass or SKIP-as-pass. No Android or physical-device proof is claimed |

Run `50657952269` observed a pre-rebase PR #37 tree at code head `0c82cbd`, based
on old base `c576cfb`, and is not evidence for the combined rebased or merged
tree. PR #37 later merged in commit `af2812dbe7091ba88bd418297c32b64d556a9c62`;
its final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run
`50794680033` and merged-main CI run `50950272739`, which carry the final GPU
presentation evidence. No run ID or observation below is relabeled across trees.

Selection order is bind-time policy: macOS selects Metal when a compatible
native surface and Metal probe succeed, then Vulkan when its probe succeeds,
then CPU. Windows selects D3D12, then Vulkan, then GLES, then CPU. Linux selects
Vulkan, then GLES, then CPU. Android selects GLES, then CPU. CPU fallback
reasons distinguish missing Vulkan/GLES/D3D12 loaders or shader compiler from
failed probes.

Linux and Windows select Vulkan only when the bind-time probe reports a
compatible physical device. The probe enumerates devices, requires RGBA8
color-attachment/transfer/sample support, prefers a discrete or integrated GPU,
and accepts a CPU Vulkan device such as Mesa lavapipe as CI evidence. A missing
loader, no physical device, unsupported format, or initialization failure is a
typed probe result and selects CPU.

GLES probes the system EGL/GLES loader and reports `Ready`, `LoaderMissing`,
`NoDisplay`, `NoDevice`, `Unsupported`, or `InitFailed`. Linux resolves
`libEGL`/`libGLESv2` at runtime; Android links the NDK system libraries; macOS
and Windows return a typed missing-loader shim failure. A ready GLES bind pairs
the internal backend with a pre-bound CPU companion. Unsupported commands,
failed submission, or injected context loss activate CPU once with a full
repaint; recovery count is observable, disposal is idempotent, and later frames
never retry GLES.

The Windows D3D12 archive links only the system import libraries `d3d12.lib`,
`dxgi.lib`, `user32.lib`, and `kernel32.lib`; it resolves `d3d12.dll`,
`dxgi.dll`, and `d3dcompiler_47.dll` at runtime and reports `Ready`,
`LoaderMissing`, `NoAdapter`, `Unsupported`, or `InitFailed`. HLSL is compiled
by system `D3DCompile`; missing DLLs or symbols are typed loader failures.
`d3dcompiler_47.lib` is not linked because the Windows runner does not provide
it. Adapter selection enumerates
DXGI adapters, prefers hardware, and obtains WARP explicitly through
`IDXGIFactory4::EnumWarpAdapter`; `adapter: "warp"` is recorded only when WARP
or a software-flagged Basic Render Driver is actually observed. A ready
context owns the device/queue/command-list/resource lifecycle and an offscreen
R8G8B8A8 target. It reads pixels back through a GPU buffer and presents through
the host CPU presenter. Unsupported commands, failed submission, or injected
context loss activate the pre-bound CPU companion once with a full repaint;
recovery count is observable, disposal is idempotent, and later frames never
retry D3D12.

Observed Windows CI evidence for D3D12 is recorded in
[`tests/parity/matrix.json`](../tests/parity/matrix.json) under
`d3d12Evidence.observedWindowsRun`: PR CI run `53075719699`
([Windows job `164353507489`](https://github.com/moui-mbt/moui_sun/actions/runs/53075719699/job/164353507489),
head `60653ca`, artifact `moui-sun-windows-behavior-evidence` id `18375187807`)
passed with `adapter: "warp"`, device `Microsoft Basic Render Driver`
(vendor `0x1414`, device `0x008c`), feature level `11.0`, `26/26` D3D12
package tests, `2/2` D3D12 smoke tests, and `13/13` Windows smoke checks. The
legacy proof had 436 non-clear pixels at FNV-1a64 checksum
`17774717492367158877`; all 19 shared fixtures passed repeat-identically on
WARP, including `stroke_rect` (816 non-clear pixels, checksum
`2479298538802297477`), `stroke_rounded_rect` (664,
`17467140342602808685`), `stroke_rounded_rect_brush_solid` (832,
`9000933066968507829`), `stroke_rounded_rect_brush_linear` (832,
`587507862511133733`), and `stroke_rounded_rect_brush_radial` (520,
`60727741960030949`), each with four pixel probes and byte-identical repeats.
Those five checksums and non-clear counts exactly match the recorded Vulkan
and GLES shared fixture values. Windows Vulkan and Windows GLES runtime probes
emitted explicit loader `SKIP:` lines, including
`SKIP: MoUI Vulkan proof skipped: Vulkan loader not found` and
`SKIP: MoUI GLES whitebox skipped: GLES loader missing: system EGL/GLES backend is not compiled for this host`.
The evidence boundary is `offscreen-warp-not-physical-desktop-L3`: this is
offscreen WARP runtime evidence, not physical-desktop L3; hardware-adapter
runtime evidence is still unobserved, and hosts without a loader/compiler/adapter
still record an explicit `SKIP`. Historical merged-main CI run `50534867927`
(Windows job `155929363640`, commit `f3d0b75`) observed `12/12` D3D12 package
tests and 11 accepted shared scenes repeat-identical while five strokes
`gate-rejected-cpu-fallback`. Historical pre-rebase PR #37 CI run `50657952269`
Windows job `156314066876` at code commit `0c82cbd` observed D3D12 package `16/16`,
D3D12 smoke `2/2`, and D3D12 presentation `3/3`, with the same old stroke
rejection under `offscreen-warp-not-physical-desktop-L3`. A separate
hidden-HWND WARP DXGI swapchain route is recorded under
`d3d12Evidence.presentationObservation` with boundary
`hidden-hwnd-warp-not-physical-desktop-L3`; it is virtual-window behavior
evidence, not physical-desktop L3 or physical GPU hardware.

Run the Linux proof directly:

```sh
moon run tests/vulkan_smoke --target native
node scripts/run-vulkan-smoke.mjs
moon test tests/vulkan_presentation --target native
node scripts/run-gpu-presentation-linux.mjs --backend vulkan
```

The second command writes `artifacts/vulkan-smoke/report.json`. A host without
a Vulkan loader or physical device reports `SKIP:` and a report status of
`skipped`; it does not report a pass. The proof is offscreen behavior evidence,
not physical-desktop L3 evidence or physical GPU hardware. Historical merged-main CI
run `50534867927` observed Linux Vulkan package `6/6` while the offscreen smoke
skipped with no usable physical device; historical pre-rebase PR #37 CI run
`50657952269` Linux job `156314066959` at code commit `0c82cbd` observed the offscreen Vulkan smoke
pass on llvmpipe with driver `104865800`, API `Vulkan 1.4.318`, legacy checksum
`6107042109939097997`, and all 16 features repeat-identical under
`offscreen-vulkan-proof-not-physical-desktop-L3`.
On 2026-12-31 a current-tree local llvmpipe rerun under the same boundary
observed 20 repeat-identical features (19 shared fixtures plus the Vulkan-only
`push_filter_blur`) and bounded public image checksums
`10335227934734836773` (`draw_image_stretch`, 256 non-clear pixels, counters
`1/1/5`) and `2217747097984697381` (`draw_image_two_stretch`, 384 non-clear
pixels, counters `2/2/6`), matching the GLES run. A separate checked-in
X11 swapchain presentation route uses `VkSurfaceKHR`/`VkSwapchainKHR`; its
`vulkanEvidence.presentationObservation` records the virtual Xvfb llvmpipe run
above and reports `xvfb-llvmpipe-virtual-window-not-physical-desktop-L3` for a
pass or an explicit `SKIP:` when loader/ICD/X11 surface support is absent.

## D3D12 proof

Run the D3D12 proof directly:

```sh
moon test moui_sun_renderer/d3d12 --target native
moon test tests/d3d12_smoke --target native
moon run tests/d3d12_smoke --target native
node scripts/run-d3d12-smoke.mjs
moon test tests/d3d12_presentation --target native
node scripts/run-gpu-presentation-windows.mjs
```

The wrapper writes `artifacts/d3d12-smoke/report.json` and
`artifacts/d3d12-smoke/d3d12-smoke.log`, and requires two byte-identical renders
with equal FNV-1a64 checksums when D3D12 is available. An observed WARP run
records `adapter: "warp"` and boundary
`offscreen-warp-not-physical-desktop-L3`; an observed hardware-adapter run uses
`offscreen-d3d12-proof-not-physical-desktop-L3`; a host without a system
loader/compiler/adapter prints `SKIP:` and records
`offscreen-d3d12-not-run-on-host` with no adapter or proof fields. A malformed
report or checksum mismatch fails.

WARP offscreen rendering is legitimate runtime evidence for the proven
clear/rect/rounded/two-stop-gradient pixels, and the report must say so. It is
not physical-desktop L3 evidence or hidden-HWND presentation. Hardware-adapter
offscreen output is likewise offscreen behavior evidence, not an L3 presentation
claim. A separate hidden-HWND WARP DXGI swapchain route creates a real swapchain,
renders the clear/rect/rounded/gradient proof subset with descriptor heaps/root/
simple PSO, fence-syncs Present, verifies swapchain-buffer readback, and proves
resize; historical pre-rebase PR #37 CI run `50657952269` (Windows job
`156314066876`, code commit `0c82cbd`) observed 4 frames, checksum `6107042109939097997`, resize checksum
`16119681303077079437`, and byte-identical repeat reports under
`hidden-hwnd-warp-not-physical-desktop-L3`. Missing WARP swapchain/Present
support records explicit `compile-only-no-runtime-evidence` or
`unavailable-no-runtime-evidence` SKIP; it never becomes a fabricated pass.
Linux and macOS compile the portable
`sun_d3d12_unavailable.c` shim and return a loader-missing `SKIP:`; Windows CI
runs the D3D12 package, exactly one D3D12 proof step, and uploads
`artifacts/d3d12-smoke/` plus the bounded twice-run presentation proof under
`artifacts/gpu-presentation-windows/`.

## GLES proof

Run the GLES proof directly:

```sh
EGL_PLATFORM=surfaceless LIBGL_ALWAYS_SOFTWARE=1 moon run tests/gles_smoke --target native
node scripts/run-gles-smoke.mjs
moon test tests/gles_presentation --target native
node scripts/run-gpu-presentation-linux.mjs --backend gles
```

The wrapper defaults to Mesa's surfaceless EGL platform and llvmpipe software
rendering, writes `artifacts/gles-smoke/report.json`, records the
driver/renderer/version/API strings, and requires two byte-identical renders
with equal FNV-1a64 checksums when GLES is available. The Linux boundary is
`offscreen-gles-not-physical-desktop-L3`; an Android host-simulated run sets
`MOUI_GLES_EVIDENCE_BOUNDARY=offscreen-gles-android-host-sim`. A malformed
report or checksum mismatch fails. A host without an EGL display, loader, or
RGBA8 PBuffer config prints `SKIP:` and never reports a pass. Historical pre-rebase PR #37 CI run
`50657952269` Linux job `156314066959` at code commit `0c82cbd` observed the
GLES offscreen smoke pass with legacy checksum `13094778244054615789` and all
16 features repeat-identical under `offscreen-gles-not-physical-desktop-L3`.
On 2026-12-31 a current-tree local llvmpipe rerun under the same boundary
observed 19 repeat-identical shared features and the same bounded public image
checksums as Vulkan (`10335227934734836773` for `draw_image_stretch`, 256
non-clear pixels, counters `1/1/5`; `2217747097984697381` for
`draw_image_two_stretch`, 384 non-clear pixels, counters `2/2/6`).

Mesa llvmpipe offscreen rendering is legitimate runtime evidence for the
proven clear/rect/rounded/two-stop-gradient pixels, and the report must say so.
It is not physical-desktop L3 evidence and is not physical Android device proof.
GLES frames end through the host CPU presenter after `glReadPixels` readback;
that offscreen path has no native-window presentation claim. A separate Linux EGL
X11 window-surface route selects a window-compatible display/config, calls
`eglCreateWindowSurface`/`eglMakeCurrent`, renders the proven subset, reads back
before `eglSwapBuffers`, and verifies resize. Historical pre-rebase PR #37 CI run
`50657952269` (Linux job `156314066959`, code commit `0c82cbd`) observed 4 presented frames,
checksum `6107042109939097997`, resize checksum `16119681303077079437`, and two
byte-identical reports under `xvfb-llvmpipe-virtual-window-not-physical-desktop-L3`;
missing EGL/X11 surface support reports an explicit `SKIP:`. Linux CI runs exactly
one offscreen GLES proof step and uploads `artifacts/gles-smoke/`, plus the
bounded twice-run X11 presentation proof under `artifacts/gpu-presentation-linux/`;
the Android CI job compiles/links the GLES native object for both ABIs and runs
the host-simulated smoke separately.

## Wasm web route

Wasm/web is not a seventh P0 target cell in this desktop/mobile matrix; the
matrix validator intentionally keeps the six native targets above. The
separate wasm-gc CPU route is recorded under `wasmWeb` in
[`checks/host-targets.json`](../checks/host-targets.json) and documented in
[wasm-route.md](wasm-route.md).

Its current status is `partial`: the shared core, browser asset adapter, and
canvas2d `HostSurface` compile and pass the Node fake-canvas smoke, and
historical merged-main CI run `50534867927` (Linux job `155929363786`, commit
`f3d0b75`) observed
wasm-gc core tests `813/813`, scene tests `2/2`, and headless Google Chrome
`158.0.8127.88` presenting the same 96x64 scene through a real DOM `<canvas>`
with `putImageData` and reading it back with `getImageData`. Expected,
wasm-reported, presented, and DOM readback checksums all equal
`2412021406753178770` over 6144 pixels / 24576 bytes; two repeat runs in that
CI job produced byte-identical pixels. The browser runner writes
`artifacts/wasm-browser-smoke/report.json` and `summary.md`, is validated by
`tools/validate-wasm-browser-report.mjs`, and uploads
`moui-sun-wasm-browser-evidence` with boundary
`real-browser-canvas2d-dom-not-webgpu`.

Production Sun WebGPU renderer/host surface and GPU geometry rasterization are
not implemented, and physical/real-device browser presentation is not observed.
In addition to the
Canvas2D smoke, a separate bounded two-run headless software Chromium
`161.0.8219.4` probe on 2026-12-30 observed a fallback SwiftShader adapter,
device present, byte-identical `queue.writeBuffer` readback (checksum
`2096891117326275824`), compiled shader and created render pipeline, and 4x4
all-red offscreen readback (checksum `16824045258827521797`) under boundary
`webgpu-headless-swiftshader-vulkan-software-adapter-not-hardware-gpu-not-physical-browser-L3`.
Checked-in reports, summaries, browser logs, and the repeat record are under
`tests/wasm_webgpu_probe/evidence/`. That observation proves only a
browser-platform capability on headless software Chromium (SwiftShader/Vulkan)
on this shared, busy host; it does not establish hardware GPU, physical-browser
L3, quiet-host, `presentMs`, performance, gate pass, or capability promotion.
The web dimension stays `partial`, Canvas2D stays the default route, and the
old 2026-12-28 null-adapter trials remain historical absence evidence. This is
not a mobile route, so iOS, Android, and HarmonyOS mobile wasm hosts stay
`unknown`; the separate iOS CPU/CoreText simulator capability report does not
promote any mobile wasm host.

A separate local bounded two-run headless software Chromium `161.0.8219.4`
WebGPU presentation/readback probe on 2026-12-31 (verified base
`e385c03806efa15ee46fa81dde50d554b3d20554`; reports generated
`2026-12-30T17:41:37.708Z` and `2026-12-30T17:42:03.872Z`) executed the shared
wasm-gc smoke scene through the real DOM Canvas2D host, retained the Sun
CPU-rendered 96x64 frame (6144 pixels / 24576 unpadded bytes), uploaded it to
WebGPU with 384-byte rows padded to 512-byte stride (128 padding bytes/row,
32768 padded bytes), compiled a WGSL `textureLoad` fullscreen-quad pipeline,
rendered into an offscreen `rgba8unorm` target, copied to a mapped 32768-byte
readback buffer, stripped padding, and matched checksum `2412021406753178770`
byte-identically. Both reports validate as `passed` and match except
`generatedAt` and `browser.remoteDebuggingPort`, under boundary
`webgpu-presentation-headless-swiftshader-vulkan-software-adapter-sun-wasm-cpu-frame-not-hardware-gpu-not-physical-browser-L3-not-full-webgpu-renderer`.
Checked-in summaries, runner logs, and repeat records are under
`tests/wasm_webgpu_presentation_probe/evidence/`. That proves only bounded
WebGPU presentation/readback of the Sun CPU frame on a shared, busy SwiftShader
adapter; the production Sun WebGPU renderer/host surface and GPU geometry
rasterization remain unimplemented, and no hardware GPU, physical-browser L3,
quiet-host timing, gate pass, parity, or superiority is claimed. The web
dimension stays `partial`.

## Desktop text shaping routes

Text shaping is a partial route family recorded separately from the six
host-target status cells above. Matching desktop hosts link only system text
libraries; non-matching hosts and absent prerequisites use portable unavailable
shims or explicit status reports:

| Desktop host | System bridge | Build and proof route | Evidence boundary |
|---|---|---|---|
| macOS | CoreText (`CTFont`, `CTLine`, `CTRun`, string indices, advances/positions) | `moui_sun/text/shaping/macos/native/coretext_shaping.mm`, `scripts/text-shaping/build-macos.sh`, and `moui_sun/build.mbtx` prebuild hook; preserves the NSAccessibility archive/link route | `partial`; host-local system-font runtime observation only |
| Windows | DirectWrite (`DWriteCreateFactory`, font loader/face, analyzer, glyph ids, placements) | `moui_sun/text/shaping/windows/native/dwrite_shaping.cpp`, `scripts/text-shaping/build-windows.ps1`, and `moui_sun/build.mbtx` prebuild hook; MSVC/Windows SDK and system `DWrite` link flags | `partial`; host-local system-font runtime observation only |
| Linux | HarfBuzz (`hb_blob`, `hb_face`, `hb_font`, `hb_buffer`, `hb_shape`) | `moui_sun/text/shaping/linux/native/harfbuzz_shaping.c`, `scripts/text-shaping/build-linux.sh`, and `moui_sun/build.mbtx` prebuild hook; `pkg-config harfbuzz` plus `harfbuzz`/`m` | `partial`; host-local system-font runtime observation only |

Historical pre-final PR #38 head
`706b1c8d03971a711bc0c6ec5921010fc9442170` CI run `50768363811` observed all
three native routes
compile, link, probe, and run seven deterministic system-font cases twice with
byte-identical reports under
`host-local-system-font-runtime-observation; not cross-platform identical glyph
ids and not physical-desktop L3`:

- Linux job `156671902800`, artifact
  `moui-sun-linux-text-shaping-evidence` (id `17422957915`): HarfBuzz `8.3.0`
  on Linux `7.0.0-1020-azure`, 13 glyphs, 11 advances.
- macOS job `156671848115`, artifact
  `moui-sun-macos-text-shaping-evidence` (id `17422658824`): CoreText system
  framework on macOS `26.7.3`, 13 glyphs, 12 advances.
- Windows job `156671946802`, artifact
  `moui-sun-windows-text-shaping-evidence` (id `17423484825`): DirectWrite DLL
  `6.2.20348.6016` on Windows NT `10.0.20348.0`, 15 glyphs, 13 advances.

PR #38 later merged as `dc3d8e3a5200e1ab96607599363667cf4af9c671` after final
head `fc58d11fc6843e375f74b5feadb236fa3c50ce56` passed PR CI run `50951682866`
attempt 2 and merged-main CI run `50953386546` attempt 2, which carry the
final-tree evidence. The historical pre-final run above observed head
`706b1c8` only and is not evidence for the final or merged tree.

Those desktop shaping artifacts are schema-validated, and each desktop job
also runs the portable shaping contract/wrapper tests and the twice-run 16-case
scripted proof (`runtimeObserved=false`, `backend=scripted-fixture`).
Missing SDK, runtime, library, or font prerequisites must produce exact `SKIP:`
or `compile-only:` status rather than a fabricated native pass; `incomplete`
records failed assembly/probe/repeat work. The routes remain `partial`: they
prove bounded host-local fixtures only, not full paragraph shaping,
cross-platform glyph-id identity, physical-desktop L3, color-emoji parity, or
glyph-ink quality. See [text-conformance.md](text-conformance.md) for report
schemas, commands, and observed metadata.

## Accessibility route

Accessibility is a partial route family, not a seventh host-target cell and
not a claim that a live platform accessibility API has been certified.
`moui_sun_renderer/accessibility` provides the bounded semantic tree, traversal,
actions, announcements, structural diff, and revisioned `AccessibilityHost` /
`AccessibilityBridge[H]` contract. On top of that core, checked-in adapter
packages add macOS NSAccessibility, Windows UIA COM, Linux AT-SPI2 D-Bus, iOS
UIKit simulator, Android `AccessibilityNodeProvider`, and source-only HarmonyOS ArkUI adapters over a shared
deterministic pure-C host engine, each with a portable unavailable fallback and
typed probe. The Android package, NDK shim, Java provider subclass, and strict
in-process report validator are checked in. PR #151 CI run `53003354331`
attempt 1 (Android job `164114818145`) built/launched the proof APK but failed
closed on relaunch lifecycle evidence, with render status `4`/0x0 PixelCopy and
both provider passes status `1` (artifacts `moui-sun-android-device-proof`
`18345699071` and `moui-sun-android-proof` `18346312315`). PR #151 CI run
`53020865371` attempt 1 at corrected head `176ca87f230b4daa1b0b2e795e5a2e6f8bc3c320`
(base `acc9bb467b2064b569204d518ddd2aa26f5c18e0`) completed success
2026-12-31T19:16:25Z with all six jobs green; Android job `164173490972`
succeeded 18:55:33Z-19:16:24Z with all 30 steps green, including APK build step
19 and managed emulator step 21. Step 21 was an honest boot-timeout SKIP, not
runtime evidence: `sys.boot_completed=1` was not reached within 900s
(`bootDurationSeconds=901`, `accelerationMode=tcg-software`), so
`device-proof.json` and `accessibility-proof.json` are both `status: skipped`
with accessibility `passes: 0`, `runtimeObserved: false`, `repeatIdentity: null`,
`observation: null`, and null checksum/presentation/readback/text fields.
Artifact `moui-sun-android-device-proof` `18353661830` (sha256
`396346378bc4348421210f136c572d9c73662472c0398c75f825437acc57c689`) captures
the SKIP; no Android runtime pass, passed runtime checksum, presentation, or
promotion is recorded. Companion `moui-sun-android-proof` `18353766703` records
build/JVM/APK/GLES passes only. The route is documented in
[accessibility.md](accessibility.md), remains `partial`, and records a later bounded Android node-provider runtime pass below while the separate AccessibilityService delivered-events probe remains an honest SKIP.

Historical merged-main CI run `50534867927` at commit `f3d0b75` installs system
AT-SPI2/GLib/D-Bus headers and compiles/links the Linux shim; the macOS and
Windows jobs compile/link their native shims where the SDK exists. All three
jobs run the deterministic host-engine test (`183/183`), the
`tests/accessibility_hosts` bridge seams (`14/14`), and two byte-identical
`tests/accessibility_hosts_proof` runs (`60/60` each). Historical runtime probes
observed Linux unavailable (`code 2`, `atspi_init returned 2`) and macOS/Windows
available (`code 1`); no inspector or screen reader was run. The current checked-in deterministic host-engine test reports `243/243` checks for each of macOS, Windows, Linux, iOS, and Android (including Android role/action mappings); the HarmonyOS package reports `11/11` package tests and covers the platform-code-6 role/action mappings, the shared host suite reports `7/7`, and two byte-identical six-platform host-proof runs report `120/120` checks (20 per platform) across macOS, Windows, Linux, iOS, Android, and HarmonyOS under `deterministic-host-engine-seam-not-native-runtime-inspector-or-screen-reader` and `harmonyos-portable-host-engine-seam-not-runtime-arkui-not-physical-device-L3`. PR CI run `52857493344` (iOS job `163630514625`, artifact `18285192136`)
observed the bounded in-process iOS simulator UIKit element query/activation
round trip with posted-only notifications and zero-retention cleanup; no
VoiceOver, inspector, screen reader, or physical-device L3 was observed. The
Android provider route is checked in, but hosted CI provider runtime evidence
consists of failing-closed run `53003354331` and an honest boot-timeout SKIP
in corrected-head run `53020865371` (Android job `164173490972`, artifact
`moui-sun-android-device-proof` `18353661830`, device and accessibility reports
`status: skipped`, accessibility `passes: 0`, `runtimeObserved: false`,
`repeatIdentity: null`, `observation: null`, null checksum/presentation/readback/
text fields); no runtime pass exists. No accessibility inspector or screen-reader result has been
observed, announcement/focus behavior remains limited to the compiled/tested
routes and posted-only attempts, and HarmonyOS ArkUI runtime remains unobserved (the checked-in source-only adapter package is described below).

Fresh transport-corrected PR #151 CI run `53223094436` attempt 1 at head
`0bf4e1ad4ac2c8adf28aa605f7337a57589b9f63` (base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`) observed the bounded
node-provider runtime pass on Android job `164818225282` (success
00:29:31Z-00:45:03Z, all 31 steps, software-TCG boot 432s,
`sysBootCompleted=1`): `device-proof.json` and `accessibility-proof.json` both
passed, with checksums `2412021406753178770`, accessibility `passes: 2`,
byte-identical raw reports (sha256
`7ecd02340059f9738edecf7663e87890d8f38dbed727983b467ccac0f33be8ed`),
`repeatDigest: fnv1a64:10227736361887306560`, `repeatIdentity: true`, and
`runtimeObserved: true`, while the provider boundary remains
`android-emulator-accessibility-node-provider-in-process-query-action-not-talkback-not-accessibility-service-not-inspector-not-physical-device-L3`.
The separate harness `AccessibilityService` delivered-events probe emitted
honest `status: skipped` under
`android-emulator-accessibility-service-delivered-events-not-observed-on-host`
(`skippedStage: service-enable-verification`) because the real secure-settings
route left `enabledServices: null` after 5 bounded checks and
`AccessibilitySecurityPolicy` logged the service as disallowed by AppOps; event
facts, observation, raw reports, repeat digest, and repeat identity are null
and `runtimeObserved: false`. No AppOps bypass or fabricated callbacks exist;
delivered announcement/focus events remain unobserved, TalkBack/inspector/
screen-reader/physical-device L3 remain unclaimed, and accessibility stays
`partial` with no host-target or parity platform cell promoted.

The source-only HarmonyOS ArkUI accessibility adapter is checked in
at platform code `6`; all 16 canonical role mappings, Press/Focus/Scroll-only
provider actions, unsupported-action fail-closed handling, publish/action-queue
rollback, posted/queued-only announcements, attempted-only focus, portable
unavailable fallback, and deterministic disposal are covered by the package
tests and seam proofs. Its source-only OHOS build route emits an explicit
`SKIP:` with `runtimeObserved=false` when `OHOS_NDK_HOME` or headers are absent
and never emits `passed`; no OHOS compile/link, ArkUI provider runtime,
accessibility-tree inspection, physical-device L3, or HarmonyOS parity is
observed. All 17 HarmonyOS capability cells remain unknown.

Do not use the portable core proof or desktop compile/seam evidence to promote
any host-target or parity platform cell; accessibility stays `partial`.

```sh
moon test moui_sun_renderer/accessibility --target native
moon test tests/accessibility --target native
moon run tests/accessibility_proof --target native -- --out artifacts/accessibility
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
bash scripts/accessibility-desktop/build-linux.sh
bash scripts/android/build.sh
```

## IME route

IME composition is a partial route family, not a seventh host-target cell and
not a promotion of `inputIme` or any parity capability cell. `moui_sun_renderer/input/ime`
provides the portable composition state, typed commands, grapheme-cluster and
shared bidi snapping, typed anchor absence/invalidity/presence, limits, typed
errors, deterministic JSON, and revisioned diff contract. Checked-in desktop
adapter packages add macOS Objective-C++ `NSTextInputClient`, Windows C++
IMM32/WndProc, and Linux C GTK3 IM context shims over a shared deterministic
pure-C host engine, each with a portable unavailable fallback, typed
availability probe, build route, and deterministic seams. The route uses only
system OS APIs and SDK headers; no vendored SDK, downloaded binary, MoUI source
copy, Skia, or third-party IME/input wrapper is added. It is documented in
[ime.md](ime.md), and descriptive route metadata lives under `imeRoutes` in
[`checks/host-targets.json`](../checks/host-targets.json); `inputIme` remains
`partial`.

Historical pre-final PR #36 CI run
[`50618941578`](https://github.com/moui-mbt/moui_sun/actions/runs/50618941578)
(attempt 2, code head `3103bddf81aaa43a01165f49c6d053bf245d4fc3`, 2026-12-20)
observed Linux job `156195088929`, macOS job `156195088591`, and Windows job
`156195089218` pass focused MoonBit IME tests `20/20`, pure-C host-engine checks
`127/127`, the core proof `9/9` twice with byte-identical reports, the desktop
seam proof `48/48` twice with byte-identical reports, and Node IME
validator/runner tests `18/18`. All three desktop build/link routes passed in
their CI jobs: macOS linked system AppKit/Foundation/`objc`/`c++`/`c++abi`,
Linux linked system `gtk+-3.0`/`glib-2.0`/`m`/`pthread`, and Windows linked
system `Imm32.lib`/`User32.lib`/`Kernel32.lib`. The macOS smoke wrapper observed
the existing fixture's required AppKit `NSTextInputClient` markers and its
composition visual marker under boundary
`behavior-evidence-not-physical-desktop-L3`, with candidate UI and
physical-desktop L3 flags false. The Linux GTK runtime probe explicitly skipped
because GTK initialization failed without a display server or usable IM context
runtime; the Windows IMM32 runtime probe explicitly skipped because its
IMM32/User32 DLL probe was unavailable on the host, under
`native-api-probe-only-not-input-method-session-composition-or-candidate-ui-rendering-or-physical-desktop-L3`.
PR #36 later merged in commit `4fe0a15f074b7308f4b3d7ba056313dbadefbf6d`;
final PR head `398a16fb770d030ac69cc8f6c9ccf85e25208ae3` passed PR CI run
`50629631975`, and merged-main CI run `50790605648` passed Linux, Windows, iOS,
Android, and HarmonyOS while macOS job `156739603226` was cancelled. Run
`50618941578` observed the pre-final tree at head `3103bdd` and is not evidence
for the merged tree.

No external macOS input-method session, real Windows or Linux input-method
composition session, TSF composition path, IBus/Gtk runtime session,
candidate-window UI rendering, physical-desktop L3, or iOS/Android/HarmonyOS
IME bridge has been observed. Do not use the portable core proof, deterministic
seams, compile/link routes, or fixture-hosted macOS smoke to promote any
host-target or parity platform cell; `inputIme` stays `partial`.

```sh
moon test moui_sun_renderer/input/ime/host_engine \
  moui_sun_renderer/input/ime/macos \
  moui_sun_renderer/input/ime/windows \
  moui_sun_renderer/input/ime/linux \
  tests/ime_core tests/ime_hosts --target native
moon run tests/ime_proof --target native -- --out artifacts/ime
moon run tests/ime_hosts_proof --target native -- --out artifacts/ime-hosts
bash scripts/ime-desktop/build.sh
node scripts/ime-desktop/validate-report.mjs artifacts/ime/report.json
node scripts/ime-desktop/validate-report.mjs artifacts/ime-hosts/report.json
node --test scripts/ime-desktop/validate-report.test.mjs scripts/ime-desktop/run-macos-smoke.test.mjs
```

Android now has a checked-in `AndroidHostSurface`/`AndroidFontSource`, a JNI
`ANativeWindow` and `android.text` bridge, an NDK build route, a host JVM/JNI
offscreen proof, and a managed-emulator Activity/JNI proof harness with APK
builder and runner. Historical merged-main CI run `50534867927` (Android job
`155929363730`, commit `f3d0b75`) observed `1024/1024` host tests, GLES package
`12/12` host-simulated, GLES whitebox `7/7`, the NDK build for both
`arm64-v8a` and `x86_64`, and the host JVM/JNI proof (NDK 26.3.11579264, API 28;
baseline, presented, and readback checksums all `2412021406753178770`), then
built/verified the 233966-byte x86_64 API-35 proof APK (build-tools 35.0.0;
SHA-256 `51d859d4675bcabb0ab3d5ee6d9a7fb2e7734bec957f4a0dcacb5c0c9c32ca5f`).
The historical KVM-only managed-emulator proof emitted an explicit `SKIP`
because `/dev/kvm` exists but is not readable/writable by the runner; that AVD
never booted. The checked-in runner now probes `/dev/kvm`, uses KVM
acceleration (`-accel auto`) when usable, and otherwise makes a bounded
software-emulation TCG attempt (`-accel off` with `ANDROID_I_WANT_MY_TCG=yes`,
or one `-no-accel` retry only if the emulator rejects `-accel off`) with TCG boundary
`android-emulator-software-tcg-not-physical-device-L3`. PR #116 CI run
`52689959109` (Android job `163064107846`, head `83e0a53`) made that bounded TCG
attempt with `ANDROID_I_WANT_MY_TCG=yes`, and timed out at `901s` under the
`900s` boot deadline; `device-proof.json` remained `skipped` with
`bootStatus=timeout`, null booted checksums/PixelCopy/text fields, and the exact
reason `SKIP: the managed Android emulator did not reach sys.boot_completed=1
within 900s; accelerationMode=tcg-software; accelerationFlag=-accel off;
accelerationEnv=ANDROID_I_WANT_MY_TCG=yes; deadline=900s; elapsed=901s`. The
matrix keeps
Android `partial` because `ANativeWindow_lock`/`unlockAndPost`, PixelCopy
readback, and Android text context remain unobserved; the route claims neither
a physical-device nor physical-GPU runtime pass, and the shared smoke scene is
not per-capability Android evidence. See [android-route.md](android-route.md).

Historical pre-rebase PR #37 CI run `50657952269` (Android job
`156314067014`, code commit `0c82cbd`)
observed `1024/1024` host tests, GLES package `12/12`, presentation whitebox
`11/11` on the host-simulated/compile-only route, both NDK ABI builds, the host
JVM/JNI checksum `2412021406753178770`, and a verified APK with SHA-256
`51d859d4675bcabb0ab3d5ee6d9a7fb2e7734bec957f4a0dcacb5c0c9c32ca5f`, then emitted
`SKIP: /dev/kvm exists but is not readable/writable by runner; KVM acceleration is unavailable to this host user`
before emulator boot under `emulator-route-level-not-physical-device-L3`. No
Android runtime, emulator, or physical-device presentation/text proof is claimed.

The Android NDK route also compiles and links
`moui_sun/gpu/gles/native/sun_gles.c` for `arm64-v8a` and `x86_64` against
NDK system `libEGL` and
`libGLESv2`, with per-ABI evidence in `artifacts/android/build.json`. The
Android CI job runs the GLES smoke on the Linux runner with the
`offscreen-gles-android-host-sim` boundary. Both are compile/link and host-sim
route evidence only; they do not promote Android capability cells or claim an
Android runtime, emulator, or physical-device proof.

iOS has a checked-in UIKit/CALayer CPU adapter, CoreText bridge, `scripts/ios/build.sh`
build route, and `scripts/ios/run-simulator-proof.sh` route/capability proof
runner. Historical pre-final PR #34 head `04670be17987e01455f2096e612402967f05bcf1`
CI run `50600083489` (overall cancelled; iOS job `156132794316` passed) observed Xcode 26.6 / SDK
`iphonesimulator 26.5` compiling `arm64-apple-ios15.0-simulator`, passing the
simulator route proof and two byte-identical 17-capability report launches on
runtime `iOS 26.2` with device `iPhone 16e` (UDID
`9BCEBB3C-0C28-41F3-AB47-A863C2F4A483`), logical `48x32` at scale `2`, and
`96x64` top-down readback. Expected, presented, and CALayer readback checksums
all equal `2412021406753178770`, CoreText status is `0`, and combined native
tests passed `16/16` (`moui_sun/host/ios` `4/4`, `tests/ios_proof` `12/12`).
The finalized report records `13` observed capabilities mapped to `supported`
iOS parity cells and `4` bounded partials (`Clip`, `TextShaping`, `EmojiText`,
`AsyncImage`) under boundary `ios-simulator-cpu-coretext-not-physical-device-L3`;
`0` capabilities are unsupported or skipped. The route-level target is
therefore `supported`, and the 17 capability cells are mapped only from this
simulator artifact. This is CPU/CoreText/UIKit `CALayer` behavior evidence only;
it is not physical-device L3, not a physical iPhone/iPad or App Store runtime
claim, not an iOS Metal/physical GPU backend, and not screen-reader or
accessibility certification. HarmonyOS has a source-only ArkUI accessibility
adapter package and deterministic host seam without ArkUI runtime evidence;
Android has a bounded node-provider runtime pass with an honest
AccessibilityService delivered-events SKIP, and Android and HarmonyOS
capability cells remain unknown. See [ios-route.md](ios-route.md) for the exact
per-capability scenes, partial reasons, and evidence boundary. PR #34 merged in
`363e6096d1412bf27e5889ae21bd4c1f6c88aacc`; final PR head
`9a1df22e1ed1faa12677483b875ac92adae90c87` passed PR CI run `50604487556`
attempt 1 and merged-main CI run `50606046050` attempt 1, carrying the final
simulator capability evidence. Run `50600083489` observed the pre-final tree
and is not evidence for the merged tree.

Historical pre-rebase PR #37 CI run `50657952269` (iOS job `156314066661`, code commit `0c82cbd`)
observed combined native tests `16/16` pass but emitted
`SKIP: CoreSimulator has no available devices; install an iOS simulator runtime in Xcode`.
The PR #34 simulator result above remains the historical route evidence; that
pre-rebase run does not add a new simulator observation or physical-device
claim.

HarmonyOS has a checked-in OHOS/ArkUI CPU adapter, typed ArkGraphics2D text
bridge, portable shim, and `scripts/harmonyos/build.sh` route. Historical merged-main CI run
`50534867927` (HarmonyOS job `155929363667`, commit `f3d0b75`) observed `9/9`
host tests twice and portable shim/RGBA/text/shared smoke checks pass, but the
OHOS build skipped because `OHOS_NDK_HOME` is not set and `runtimeObserved`
remained false. The route stays `partial`; OHOS compile/link, `OHNativeWindow`
presentation, ArkUI text runtime behavior, and all 17 capability cells remain
unobserved. Physical-device L3 remains unobserved. See
[harmonyos-route.md](harmonyos-route.md) for the exact environment variables,
ABI/API choice, and evidence boundary.

A sibling source-only accessibility route lives in
`moui_sun_renderer/accessibility/harmonyos`: it wraps the shared engine at
platform code 6, covers all 16 canonical roles, admits only Press/Focus/Scroll
provider actions, fails closed on unsupported actions, queues announcements,
attempts focus without claiming delivery, and ships a portable unavailable
fallback plus source-only OHOS ArkUI adapter. Its package tests report `11/11`,
covering direct engine publish/action-queue rollback invariants and deterministic
disposal clearing bridge/shared-engine handles and state, while native adapter
provider/container cleanup reports remain source-only and runtime-unobserved.
The shared bridge suite reports `7/7`, and two byte-identical six-platform host
proof runs report `120/120` under
`harmonyos-portable-host-engine-seam-not-runtime-arkui-not-physical-device-L3`.
`scripts/harmonyos/build-accessibility.sh` emits `source-compiled` or
`source-linked` only when the OHOS NDK/headers/archive are supplied, and an
explicit `SKIP:` with `runtimeObserved=false` when absent; it never emits
`passed`. No OHOS compile/link, ArkUI provider runtime, TalkBack/screen-reader
delivery, accessibility-tree inspection, physical-device L3, or HarmonyOS
parity has been observed; HarmonyOS stays `partial` and all 17 capability cells
stay unknown.

Historical pre-rebase PR #37 CI run `50657952269` (HarmonyOS job
`156314066976`, code commit
`0c82cbd`) observed host tests `9/9` twice and portable checks pass, but emitted
`SKIP: OHOS_NDK_HOME is not set; the HarmonyOS NDK/DevEco toolchain is unavailable on this host (SKIP: no OHOS build observed)`;
`runtimeObserved` remains false and no OHOS runtime capability is promoted.

`checks/host-targets.json` is checked by both the MoonBit descriptor validation
in `moui_sun/host` and the fail-closed Node validator:

```sh
node --test tools/validate-release-closure.test.mjs
node tools/validate-release-closure.mjs
moon test moui_sun/host --target native
```

The Node validator rejects duplicate or missing targets, unsupported target
ids, false `supported` or `partial` claims that lack a route artifact,
route-backed claims whose artifact paths do not exist, and route artifacts
attached to stubs or planned targets. Android is `partial` with a checked-in
NDK route; HarmonyOS is a source-only `partial` route. The descriptive
`imeRoutes` metadata records the IME adapter routes, build scripts, proofs,
fixture smoke, and explicit runtime-probe SKIPs without adding a seventh host
target or changing any target status.

Behavior evidence from CI is not a physical-device L3 claim. A mobile target
still needs an observed build/present route before it can move beyond
`partial` to `supported`; physical-device L3 remains a separate claim.
