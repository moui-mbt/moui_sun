# MoUI Sun Renderer

Experimental MoonBit-native Sun renderer for `wzzc-dev/moui`. One public
provider, `raster()` with id `sun-raster`, selects between the all-platform
`moui_sun` CPU raster backend and the internal Metal, Vulkan, GLES, and D3D12
backends at bind time. Selection order is Metal > Vulkan > CPU on macOS, D3D12
> Vulkan > GLES > CPU on Windows, Vulkan > GLES > CPU on Linux, and GLES > CPU
on Android. CPU fallback reasons distinguish a missing loader or shader
compiler from a failed probe, and any bind or GPU frame failure falls back to
CPU once with a full repaint, never per frame.

D3D12 is a Windows-only internal backend. It resolves only system
`d3d12.dll`, `dxgi.dll`, and `d3dcompiler_47.dll` APIs, reports typed probe
status (`Ready`, `LoaderMissing`, `NoAdapter`, `Unsupported`, `InitFailed`),
owns a device/queue/context lifecycle, and renders into an offscreen R8G8B8A8
target with GPU readback. HLSL is compiled through system `D3DCompile`.
Adapter selection enumerates DXGI adapters and prefers hardware; WARP is
recorded only when an explicit `IDXGIFactory4::EnumWarpAdapter` or
software-flagged adapter is observed, never by relabeling a default adapter.
The proof-only texture path samples its RGBA8 image through a shader-visible
CBV/SRV/UAV descriptor heap and SRV descriptor table. Linux and macOS compile
a portable loader-missing shim.

The D3D12 proof reuses the shared 76-byte visual wire geometry and evidences
clear, rect, rounded rect, and two-stop linear/radial gradients on a 32x32
scene. Its command gate accepts clear, rect, rounded-rect and brush fills plus
the rectangular clip/transform/opacity scope stack, with brush fills limited to
solid or two-stop linear/radial payloads. Its shared proof pass consumes 15
visual command fixtures plus the internal proof-only RGBA8 texture/composite
case: the five stroke fixtures report CPU fallback, while the five fills,
rectangular clip/transform/opacity, and texture fixtures are gate-accepted
and fresh main CI run `50534867927` (Windows job `155929363640`, commit
`f3d0b75`) observed `12/12` D3D12 package tests and their repeat-identical
checksums, matching GLES. Strokes, StopsGradient multi-stop/conic brushes,
text, public images, paths, shadows, layers, retained layers, filters, shader
effects, rounded/path clips, platform views, overlays, and unsupported
commands route to the CPU companion once. The capability catalog marks only
Rect, RoundedRect, and Gradient supported; Clip, Transform, and Opacity
partial; Image and the remainder gap.

GLES uses only system EGL/GLES APIs, renders an offscreen RGBA8 PBuffer target
from the shared 76-byte visual wire geometry, and reads back with
`glReadPixels`; Linux resolves the loader dynamically, Android links NDK system
libraries, and macOS/Windows use a typed loader-missing shim. The evidenced
pixels cover clear, rect, rounded rect, and two-stop linear/radial gradients on
the deterministic 64x32 legacy proof scene plus 15 shared visual command
fixtures (fills, solid/two-stop brush strokes and fills, strokes, rectangular
clip/transform, nested opacity) and the proof-only RGBA8 texture/composite
case. StopsGradient multi-stop/conic brushes, public images, text, paths,
shadows, layers, filters, shader effects, rounded/path clips, platform views,
and overlays route to the CPU companion.

The GLES smoke is run with `moon test tests/gles_smoke --target native`,
`EGL_PLATFORM=surfaceless LIBGL_ALWAYS_SOFTWARE=1 moon run tests/gles_smoke
--target native`, and `node scripts/run-gles-smoke.mjs`. The wrapper writes
`artifacts/gles-smoke/report.json`, requires byte-identical repeat pixels and
equal FNV-1a64 checksums when available, records the driver/renderer string,
and labels Linux offscreen evidence `offscreen-gles-not-physical-desktop-L3`
or Android host simulation `offscreen-gles-android-host-sim`. A missing EGL
loader/display prints `SKIP:`; llvmpipe offscreen proof is legitimate runtime
evidence but is not physical-desktop L3, physical Android device proof, or a
swapchain/native-window presentation claim.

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
evidence but is not physical-desktop L3 or swapchain/native-window
presentation; malformed output or checksum mismatch fails.

Observed Windows CI evidence: fresh main CI run `50534867927` (Windows job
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
native-window presentation.

The provider and its release catalog live in the external
[MoUI-Sun lab](https://github.com/moui-mbt/moui_sun). The main MoUI repository
keeps `RendererFamily::Sun`, `RendererBackendKind::SunRasterNative`, the
`sun`/`sun-raster-native` labels, and the CLI's `--renderer sun` mapping. The
internal Metal, Vulkan, GLES, and D3D12 backends are not a second MoUI provider
and are not registered in any composition root. GPU maturity remains `partial`.
