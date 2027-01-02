# MoUI Sun Renderer

Experimental MoonBit-native Sun renderer for `wzzc-dev/moui`. One public
provider, `raster()` with id `sun-raster`, selects between the all-platform
`moui_sun` CPU raster backend and the internal Metal, Vulkan, GLES, and D3D12
backends at bind time. Selection order is Metal > Vulkan > CPU on macOS, D3D12
> Vulkan > GLES > CPU on Windows, Vulkan > GLES > CPU on Linux, and GLES > CPU
on Android. CPU fallback reasons distinguish a missing loader or shader
compiler from a failed probe, and any bind or GPU frame failure falls back to
CPU once with a full repaint, never per frame.

D3D12 is a Windows-only internal backend. It resolves `d3d12.dll`, `dxgi.dll`,
and `d3dcompiler_47.dll` at runtime, links only the system import libraries
`d3d12.lib`, `dxgi.lib`, `user32.lib`, and `kernel32.lib` (`d3dcompiler_47.lib`
is absent on the Windows runner and not linked), reports typed probe status
(`Ready`, `LoaderMissing`, `NoAdapter`, `Unsupported`, `InitFailed`), owns a
device/queue/context lifecycle, and renders into an offscreen R8G8B8A8 target
with GPU readback. HLSL is compiled through system `D3DCompile`.
Adapter selection enumerates DXGI adapters and prefers hardware; WARP is
recorded only when an explicit `IDXGIFactory4::EnumWarpAdapter` or
software-flagged adapter is observed, never by relabeling a default adapter.
The proof-only texture path samples its RGBA8 image through a shader-visible
CBV/SRV/UAV descriptor heap and SRV descriptor table. Linux and macOS compile
a portable loader-missing shim. A separate hidden-HWND DXGI swapchain route
creates `IDXGISwapChain`, renders clear/rect/rounded/two-stop gradient through
descriptor heaps, a root signature, and a simple HLSL PSO compiled by system
`D3DCompile`, fence-syncs Present, verifies swapchain-buffer readback, and covers
resize.

The D3D12 proof reuses the shared 76-byte visual wire geometry and evidences
clear, rect, rounded rect, and two-stop linear/radial gradients on a 32x32
scene. Its command gate accepts clear, rect and rounded-rect fills and strokes,
brush fills and strokes limited to solid or two-stop linear/radial payloads,
the rectangular clip/transform/opacity scope stack, `DrawShadow` (one mode-2
quad with a Gaussian tail over the inner rounded-rect distance field), bounded
one- or two-image `DrawImage` frames, and bounded single-run/one-atlas-page
text. Its shared proof pass consumes 19 backend-neutral fixtures (15 visual
command fixtures including five fills and five strokes, `shadow`, the bounded
one- and two-image public `DrawImage` fixtures, and the internal proof-only
RGBA8 texture/composite case); all 19 are gate-accepted by the current tree.
Shared stroke lowering uses mode `1.0`, radius in `box.z`, and stroke width in
`edge.x`; those fields match the D3D12 cbuffer and the HLSL `mode > 0.5` inner
rounded-box subtraction, matching Vulkan, so no native wire/shader change was
required. Current-tree PR CI run `53075719699` observed `26/26` D3D12 package
test collection and `2/2` smoke tests, all 19 fixtures `passed` and
repeat-identical on WARP, and the five stroke checksums/non-clear counts
exactly matching Vulkan/GLES (`816/2479298538802297477`,
`664/17467140342602808685`, `832/9000933066968507829`,
`832/587507862511133733`, and `520/60727741960030949`), each with four pixel
probes. Historical merged-main CI run `50534867927` (Windows job
`155929363640`, commit `f3d0b75`) observed `12/12` D3D12 package tests and 11
accepted shared scenes repeat-identical while five strokes
`gate-rejected-cpu-fallback`. `StopsGradient` multi-stop/conic brushes, more
than two image runs, missing/undecodable or duplicate sources, broader text,
paths, layers, retained layers, filters, shader effects, rounded/path clips,
platform views, overlays, and unsupported commands route to the CPU companion
once. The capability catalog marks only Rect, RoundedRect, and Gradient
supported; Clip, Transform, Opacity, Image, Text, and Shadow partial; the
remainder gap.

GLES uses only system EGL/GLES APIs, renders an offscreen RGBA8 PBuffer target
from the shared 76-byte visual wire geometry, and reads back with
`glReadPixels`; Linux resolves the loader dynamically, Android links NDK system
libraries, and macOS/Windows use a typed loader-missing shim. The evidenced
pixels cover clear, rect, rounded rect, and two-stop linear/radial gradients on
the deterministic 64x32 legacy proof scene plus 19 shared backend-neutral
fixtures (15 visual command fixtures, `shadow`, both bounded public `DrawImage`
fixtures, and the proof-only RGBA8 texture/composite case). Bounded frames of
one or two distinct decoded RGBA8 images are implemented and pass
repeat-identically on llvmpipe; the single-image scene remains byte-identical
to its prior proof. StopsGradient multi-stop/conic brushes, frames beyond two
images, missing/undecodable or duplicate sources, text, paths, layers, filters,
shader effects, rounded/path clips, platform views, and overlays route to the
CPU companion.

The GLES smoke is run with `moon test tests/gles_smoke --target native`,
`EGL_PLATFORM=surfaceless LIBGL_ALWAYS_SOFTWARE=1 moon run tests/gles_smoke
--target native`, and `node scripts/run-gles-smoke.mjs`. The wrapper writes
`artifacts/gles-smoke/report.json`, requires byte-identical repeat pixels and
equal FNV-1a64 checksums when available, records the driver/renderer string,
and labels Linux offscreen evidence `offscreen-gles-not-physical-desktop-L3`
or Android host simulation `offscreen-gles-android-host-sim`. A missing EGL
loader/display prints `SKIP:`; llvmpipe offscreen proof is legitimate runtime
evidence but is not physical-desktop L3 or physical Android device proof; that
offscreen path has no native-window presentation claim.

The D3D12 smoke is run with `moon test tests/d3d12_smoke --target native`,
`moon run tests/d3d12_smoke --target native`, and
`node scripts/run-d3d12-smoke.mjs`. The wrapper writes
`artifacts/d3d12-smoke/report.json`, requires byte-identical repeat pixels and
equal FNV-1a64 checksums, repeat-stable flags, representative pixel probes, and
per-feature statuses when available, records
`adapter: "warp"` only for
observed WARP evidence with boundary
`offscreen-warp-not-physical-desktop-L3`, uses
`offscreen-d3d12-proof-not-physical-desktop-L3` for observed hardware, and
prints `SKIP:` with `offscreen-d3d12-not-run-on-host` when no system
loader/compiler/adapter exists. WARP offscreen proof is legitimate runtime
evidence but is not physical-desktop L3 or hidden-HWND presentation; malformed
output or checksum mismatch fails.

Observed Windows CI evidence: current-tree PR CI run `53075719699` (Windows
job `164353507489`, head `60653ca328815d0311c0c5449e091a26b7d8303f`, artifact
`moui-sun-windows-behavior-evidence` id `18375187807`, 17004 bytes, created
`2027-01-01T02:30:53Z`) passed `26/26` D3D12 package tests, `2/2` D3D12 smoke
tests, and `13/13` Windows smoke checks with `adapter: "warp"`, device
`Microsoft Basic Render Driver` (vendor `0x1414`, device `0x008c`), feature
level `11.0`. The legacy proof had 436 non-clear pixels and repeat renders at
FNV-1a64 checksum `17774717492367158877`; all 19 shared fixtures passed
repeat-identically on WARP, and the five shared stroke checksums/non-clear
counts exactly matched Vulkan/GLES. Historical merged-main CI run `50534867927`
(Windows job `155929363640`, commit `f3d0b75`) observed `12/12` package tests
and 11 accepted shared scenes repeat-identical while five strokes
`gate-rejected-cpu-fallback`; an earlier run `50485046515` observed the legacy
proof only. The evidence boundary is `offscreen-warp-not-physical-desktop-L3`:
this is offscreen WARP runtime evidence, not physical-desktop L3,
hardware-adapter runtime evidence, or presentation evidence.

The backend-neutral `moui_sun_renderer/gpu_presentation` contract defines typed
`GpuPresentationTarget`/`GpuPresenter` seams, deterministic report serialization,
evidence boundary labels, resize/acquire/present/readback errors, and one-shot
permanent CPU fallback with no per-frame GPU retry. Three internal presentation
routes live behind the unchanged `sun-raster` provider:

- Vulkan: Linux X11 `VkSurfaceKHR`/`VkSwapchainKHR`, with a hidden Win32 surface
  compile/probe route on Windows and a portable typed unavailable shim elsewhere.
- GLES: Linux EGL X11 window surface via `eglCreateWindowSurface`,
  `eglMakeCurrent`, `glReadPixels`, and `eglSwapBuffers`; Android/offscreen paths
  remain unchanged and do not claim Android window presentation.
- D3D12: Windows hidden-HWND WARP DXGI swapchain with descriptor heaps, root
  signature, simple PSO, fence-synced Present, swapchain-buffer readback, and
  resize; Linux/macOS compile portable typed unavailable shims.

Run the contract and presentation proofs with:

```sh
moon test moui_sun_renderer/gpu_presentation --target native
moon test tests/vulkan_presentation --target native
moon test tests/gles_presentation --target native
moon test tests/d3d12_presentation --target native
node scripts/run-gpu-presentation-linux.mjs --backend vulkan
node scripts/run-gpu-presentation-linux.mjs --backend gles
node scripts/run-gpu-presentation-windows.mjs
node --test scripts/gpu-presentation-report.test.mjs
```

Historical pre-rebase PR #37 CI run `50657952269` at head `0c82cbd` (old base
`c576cfb`) observed the contract
tests `11/11`, validator tests `8/8`, and all three virtual-window proofs pass:
Linux Xvfb (`:99`, screen `320x240x24`) Mesa llvmpipe Vulkan (driver `104865800`,
API `Vulkan 1.4.318`) and GLES (driver version
`OpenGL ES 3.2 Mesa 25.2.8-0ubuntu0.24.04.5`, API `GLES 2.0 / EGL 1.5`) under
`xvfb-llvmpipe-virtual-window-not-physical-desktop-L3`, and Windows hidden-HWND
WARP (`Microsoft Basic Render Driver`, feature level `11_0`) under
`hidden-hwnd-warp-not-physical-desktop-L3`. All three reported 4 frames,
readback/repeat checksum `6107042109939097997`, resize `40x24` checksum
`16119681303077079437`, zero fallback events, and byte-identical repeat reports.
Missing loader/ICD/X11 surface/EGL surface/WARP swapchain support reports an
explicit `SKIP:` under `unavailable-no-runtime-evidence` or
`compile-only-no-runtime-evidence`, and the Windows portable Vulkan/GLES probes
emitted exact loader lines including
`SKIP: MoUI Vulkan proof skipped: Vulkan loader not found`,
`SKIP: MoUI Vulkan whitebox skipped: Vulkan loader missing`,
`SKIP: MoUI GLES whitebox skipped: GLES loader missing: system EGL/GLES backend is not compiled for this host`, and
`SKIP: MoUI GLES proof skipped: GLES loader not found`, without Windows runtime
device evidence. These are virtual/headless behavior proofs,
not physical-desktop L3, physical GPU hardware, real-display resize/present
timing, or Android runtime evidence. That run is not evidence for the combined
rebased tree; final PR #37 evidence is the rebased head `915d744` CI run
`50794680033`, merged commit `af2812d`, and merged-main CI run `50950272739`.
GPU maturity remains `partial`; atlas/cache lifecycle, async image delivery,
transformed texture draws beyond the bounded placement/fit/clip/opacity
subset, images beyond two per frame, full image parity, rounded/path clips,
text/path/filters/layers, Windows Vulkan/GLES runtime, hardware D3D12
adapters, macOS Metal swapchain changes, and cross-driver CPU parity remain
gaps.

The provider and its release catalog live in the external
[MoUI-Sun lab](https://github.com/moui-mbt/moui_sun). The main MoUI repository
keeps `RendererFamily::Sun`, `RendererBackendKind::SunRasterNative`, the
`sun`/`sun-raster-native` labels, and the CLI's `--renderer sun` mapping. The
internal Metal, Vulkan, GLES, and D3D12 backends are not a second MoUI provider
and are not registered in any composition root. GPU maturity remains `partial`.
