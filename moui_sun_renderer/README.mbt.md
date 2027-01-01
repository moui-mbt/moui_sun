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
scene. Its command gate accepts clear, rect, rounded-rect and brush fills plus
the rectangular clip/transform/opacity scope stack, solid `StrokeRoundedRect`,
and `DrawShadow` (one
mode-2 quad with a Gaussian tail over the inner rounded-rect distance field),
with brush fills limited to solid or two-stop linear/radial payloads. Its
shared proof pass consumes 20 backend-neutral fixtures (15 visual command
fixtures, `shadow`, `affine_rotation_skew_rounded_stroke_shadow`, the bounded
one- and two-image public `DrawImage` fixtures, and the internal proof-only
RGBA8 texture/composite case): `stroke_rect` and the three brush stroke
fixtures remain gate-rejected CPU fallback, while 16 fixtures gate-accept,
including solid `StrokeRoundedRect`, the new affine rounded/stroke/shadow
fixture, the five fills, rectangular clip/transform/opacity, `shadow`, both
image fixtures, and texture fixtures. Fresh exact-head WARP observation for
the new affine fixture and newly accepted solid stroke is pending. The current D3D12 implementation supports bounded frames
of one or two distinct decoded RGBA8 images in slots 0/1; the single-image
fixture was observed on WARP in Windows CI run `52182382860` (job
`161362664626`, checksum `10335227934734836773`, 256 non-clear pixels), and
both fixtures were observed repeat-identically on WARP in PR CI run
`52866660871` (Windows job `163661522973`, artifact `18289495653`). Historical
merged-main CI
run `50534867927` (Windows job `155929363640`, commit `f3d0b75`) observed
`12/12` D3D12 package tests and repeat-identical checksums for its 16-feature
tree, matching GLES. More than two image runs, missing/undecodable sources,
duplicate payloads, brush strokes, StopsGradient multi-stop/conic brushes, text,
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
the deterministic 64x32 legacy proof scene plus 20 shared backend-neutral
fixtures (15 visual command fixtures, `shadow`,
`affine_rotation_skew_rounded_stroke_shadow`, both bounded public `DrawImage`
fixtures, and the proof-only RGBA8 texture/composite case). The affine fixture
is 128x128 with 14 probes and covers rigid rounded-rect rotation, skewed solid
rounded stroke, non-uniform shadow scaling, and a popped untransformed
`FillRect` restore. A fresh 2027-01-02 local llvmpipe run observed it
repeat-identically at 2959 non-clear pixels with checksum
`18292238825052761006` on GLES and `10781674608994911326` on Vulkan, without
claiming equality between those checksums. Bounded frames of
one or two distinct decoded RGBA8 images are implemented and pass
repeat-identically on llvmpipe; the single-image scene remains byte-identical
to its prior proof. StopsGradient multi-stop/conic brushes, frames beyond two
images, missing/undecodable or duplicate sources, text, paths, layers, filters,
shader effects, rounded/path clips, platform views, and overlays route to the
CPU companion.

Remaining length-valued transform gaps are brush strokes under affine
transforms, length-valued rounded clips, and layer/filter/path/text/image
interactions under transforms; these results do not claim CPU parity,
physical-desktop L3, or hardware GPU evidence.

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
equal FNV-1a64 checksums plus per-feature statuses when available, records
`adapter: "warp"` only for
observed WARP evidence with boundary
`offscreen-warp-not-physical-desktop-L3`, uses
`offscreen-d3d12-proof-not-physical-desktop-L3` for observed hardware, and
prints `SKIP:` with `offscreen-d3d12-not-run-on-host` when no system
loader/compiler/adapter exists. WARP offscreen proof is legitimate runtime
evidence but is not physical-desktop L3 or hidden-HWND presentation; malformed
output or checksum mismatch fails.

Observed Windows CI evidence: historical merged-main CI run `50534867927` (Windows job
`155929363640` at commit `f3d0b75`) passed `12/12` D3D12 package tests and the
WARP proof with `adapter: "warp"`, device
`Microsoft Basic Render Driver` (vendor `0x1414`, device `0x008c`), feature
level `11.0`. The legacy proof had 436 non-clear pixels and repeat renders at
FNV-1a64 checksum `17774717492367158877`; all 11 accepted shared fill/clip/
transform/opacity/proof-only texture scenes were repeat-identical and matched
GLES checksums, while five stroke fixtures reported
`gate-rejected-cpu-fallback`. An earlier run `50485046515` observed the legacy
proof only. The evidence boundary is
`offscreen-warp-not-physical-desktop-L3`: this is offscreen WARP runtime
evidence, not physical-desktop L3, hardware-adapter runtime evidence, or
presentation evidence.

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
