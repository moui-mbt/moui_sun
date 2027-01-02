# Compatibility boundary

MoUI-Sun owns the experimental Sun implementation and release catalog. The
main MoUI repository retains the public compatibility surface:

- `RendererFamily::Sun`
- `RendererBackendKind::SunRasterNative`
- the `sun` and `sun-raster-native` labels
- the MoUI CLI `--renderer sun` mapping to `wzzc-dev/moui_sun_renderer`
- the desktop `sun` target suffix

Nothing in this repository changes those names or removes Sun from the MoUI
public API. `checks/api-freeze.json` in MoUI is intentionally untouched.

## Module boundary

The public module names and release versions are pinned:

| Module | Version | Role |
|---|---|---|
| `wzzc-dev/moui` | `0.11.3` | Mooncakes base dependency |
| `wzzc-dev/moui_sun` | `0.12.2` | CPU raster stack and MoUI-free GPU engine packages (released `0.12.2` over released `0.12.1`) |
| `wzzc-dev/moui_sun_renderer` | `0.12.2` | MoUI renderer provider and adapter packages (released `0.12.2` over released `0.12.1`) |
| `wzzc-dev/moui_sun/gpu/metal` | internal subpackage | MoUI-free native Metal/CoreText engine ABI exports (handles and wire bytes only) |
| `wzzc-dev/moui_sun/gpu/vulkan` | internal subpackage | MoUI-free native Vulkan engine ABI exports (handles and wire bytes only) |
| `wzzc-dev/moui_sun/gpu/gles` | internal subpackage | MoUI-free native GLES/EGL engine ABI exports (handles and wire bytes only) |
| `wzzc-dev/moui_sun/gpu/d3d12` | internal subpackage | MoUI-free native D3D12 engine ABI exports (handles and wire bytes only) |
| `wzzc-dev/moui_sun_renderer/backend` | internal subpackage | `SunBackend` contract and selection |
| `wzzc-dev/moui_sun_renderer/metal` | internal subpackage | macOS `sun_metal` adapter: DrawCommand gates, wire/geometry lowering, provider glue |
| `wzzc-dev/moui_sun_renderer/gpu_presentation` | internal subpackage | backend-neutral native-window presentation contract, report serialization, and one-shot fallback controller |
| `wzzc-dev/moui_sun_renderer/vulkan` | internal subpackage | Linux/Windows Vulkan adapter and X11/Win32 swapchain presentation glue |
| `wzzc-dev/moui_sun_renderer/gles` | internal subpackage | Linux/Android GLES adapter and Linux EGL window-surface presentation glue; portable unavailable shim on macOS/Windows |
| `wzzc-dev/moui_sun_renderer/d3d12` | internal subpackage | Windows D3D12 adapter and hidden-HWND DXGI swapchain glue with portable unavailable shim on Linux/macOS |

`wzzc-dev/moui_sun` does not import `wzzc-dev/moui`. Its `gpu/*` packages own
only native engine ABI exports compiled into archives; the MoUI-dependent
`moui_sun_renderer` adapter packages run one DrawCommand-to-wire lowering pass
and pass the resulting handles and wire `Bytes` to the engine unchanged.
Accessibility and IME adapters also live in `moui_sun_renderer`, so the MoUI
dependency stays confined to that adapter module.

The only MoUI provider is `sun-raster` from `moui_sun_renderer::raster()`.
`sun_cpu` is the existing `moui_sun` raster renderer behind the internal
backend contract. `sun_metal` is the direct-Metal implementation imported from
MoUI's former `wzzc-dev/moui_metal_renderer` package at
`40333db40c4e94ee57227625e1e526f3fe4b4efb`; its source remains under the
`wzzc-dev` namespace but is no longer a separately published provider.
`sun_vulkan`, `sun_gles`, and `sun_d3d12` are internal offscreen and
virtual-window presentation backends behind the same provider identity; none
is a second public provider. Their presentation routes remain scoped to the
proven visual subset and never promote the provider catalog.

Backend selection is bind-time policy:

- macOS + compatible native surface + successful Metal probe: `sun_metal`;
  otherwise a successful Vulkan probe selects `sun_vulkan`; otherwise
  `sun_cpu`.
- Windows + successful D3D12 probe: internal `sun_d3d12`; otherwise a
  successful Vulkan probe selects `sun_vulkan`; otherwise a successful GLES
  probe selects `sun_gles`; otherwise `sun_cpu`. The Windows order is
  `D3D12 > Vulkan > GLES > CPU`.
- Linux + successful Vulkan probe: internal `sun_vulkan`; otherwise a
  successful GLES probe selects `sun_gles`; otherwise `sun_cpu`.
- Android + successful GLES probe: internal `sun_gles`; otherwise `sun_cpu`.
- CPU fallback carries a typed reason for an unsupported host, missing native
  surface, failed Metal probe, missing Vulkan loader, failed Vulkan probe,
  missing GLES loader, failed GLES probe, missing D3D12 loader/shader compiler,
  or failed D3D12 adapter/device/pipeline probe.
- any Metal, Vulkan, GLES, or D3D12 bind failure: bind `sun_cpu` once, no
  per-frame retry.

Recovery from a Metal, Vulkan, GLES, or D3D12 presentation failure is reported
as `FallbackToCpu`. A Vulkan, GLES, or D3D12 session activates its pre-bound CPU
companion once for an unsupported command, failed submission, or injected
context loss; the fallback forces a full-surface repaint and then stays on CPU.
Recovery count is observable, disposal is idempotent, and backends never swap
or retry per frame.

### Vulkan visual subset

The internal Vulkan backend is an offscreen visual accelerator, not a second
provider and not yet a replacement for the CPU renderer. Its command gate
accepts `Clear`, `FillRect`, `StrokeRect`, `FillRoundedRect`,
`StrokeRoundedRect`, `FillRoundedRectBrush`, `StrokeRoundedRectBrush`, `DrawShadow` (one mode-2 quad with a Gaussian tail
over the inner rounded-rect distance field), and the rectangular
clip/transform/opacity scope stack, but only when brush payloads are
solid or two-stop linear/radial. Multi-stop linear/radial and conic
`StopsGradient` payloads are rejected by the gate. The current proof verifies
clear, rect, rounded rect, and gradient pixels, plus 20 shared backend-neutral
fixtures (16 visual command fixtures, `shadow`, bounded public
`draw_image_stretch` and `draw_image_two_stretch`, and an internal proof-only
RGBA8 texture upload/composite fixture with a clipped case). Vulkan additionally
proves its backend-only `push_filter_blur` and the bounded affine-transformed
public image fixture `draw_image_transform` for 22 features total.
Every fixture checks representative pixels and repeats twice for byte-identical
pixels and equal FNV-1a64 checksums. Clip, transform, and opacity stay partial
because rounded/path clips, length-valued rotated/skewed/non-uniform
rounded-rect/stroke/shadow semantics, layer/filter/path interactions,
layer-group opacity, and CPU parity remain gaps; the shared
`affine_rotation_skew_rect` fixture proves axis-aligned `FillRect` geometry
under rigid rotation, skew, and non-uniform scale plus a popped untransformed
restore. Geometry comes from the same
visual wire format as the Metal backend.

Bounded public `DrawImage` frames carry one or two distinct decoded RGBA8
images ordered into explicit native texture slots 0 and 1; each run binds its
own texture, the single-image legacy path remains byte-identical, and
placement/fit/crop, clip, opacity, and existing scope-stack semantics are
preserved. Images beyond two, duplicate/identical or missing/undecodable
sources, text, `StopsGradient` multi-stop/conic brushes, paths, layers,
filters, shader effects, rounded/path clips, platform-view pixels, runtime
overlays, and malformed wire payloads take the one-shot CPU fallback. The
bounded `draw_image_transform` fixture draws one 4x4 RGBA8 image through public
`DrawImage` under an active affine transform mapping local `(x, y)` to
destination `(48 - 2*y, 8 + x)` for the local `(8, 8, 16x16)` quad, with exact
red `(28,18)`, green `(28,26)`, blue `(12,18)`, yellow `(12,26)`, and clear
outside `(40,18)` probes. The internal proof-only RGBA8 upload/composite path
remains available; broader transformed texture draws, multi-image transformed
frames, atlas/cache lifecycle, async delivery, and full image parity remain
unproved. The capability catalog reports only rect, rounded rect, and
gradient as supported for Vulkan; clip/transform/opacity, image, text, and
shadow are partial, and the remainder are explicit gaps.

The Linux proof creates a real Vulkan device, renders a deterministic 32x32
rect + rounded-rect + gradient scene plus the shared feature/texture scenes,
and copies RGBA8 pixels back through a host-visible buffer. On this Linux host,
llvmpipe (`LLVM 20.1.2, 256 bits`) with driver `104865800` and API `1.4.318`
reported 460 non-clear legacy pixels at FNV-1a64 `6107042109939097997`; the
repeat-identical shared checksums are recorded in `matrix.json`
`vulkanEvidence.localLlvmPipeRun` (historical 16-feature tree). A 2027-01-01
fresh local rerun under `offscreen-vulkan-proof-not-physical-desktop-L3`
observed 21 repeat-identical features (the 19 shared fixtures plus
`push_filter_blur` and `draw_image_transform`), the bounded image checksums
`10335227934734836773` (`draw_image_stretch`, 256 non-clear pixels, counters
`1/1/5`) and `2217747097984697381` (`draw_image_two_stretch`, 384 non-clear
pixels, counters `2/2/6`), and `draw_image_transform` at 512 non-clear pixels,
counters `1/1/5`, and checksum `17444585789374368037`, matching GLES. Its fresh
wrapper report repeated byte-identically with SHA-256
`4c2a66cbdf251f40dafdf253a70581f71b6ff9ce65087e14eaec7784cd1276d3`. On
2027-01-02, a fresh local llvmpipe rerun observed 22 repeat-identical features
(the 20 shared fixtures plus `push_filter_blur` and `draw_image_transform`),
with `affine_rotation_skew_rect` at 456 non-clear pixels, FNV-1a64
`9167687498005020349`, 11 probes, and repeat-identical pixels while the legacy
and existing feature checksums remained unchanged. The probe is honest: a
missing loader, no
physical device, no RGBA8 offscreen-capable device, or initialization failure
returns a typed status and selects CPU. Linux/Windows CI runs the proof; a host
without a loader or device reports an explicit `SKIP` and never a fabricated
pass. Historical main CI run `50534867927` observed Linux Vulkan package `6/6`
but skipped the offscreen smoke because no usable physical device was present.
Historical pre-rebase PR #37 CI run `50657952269` Linux job `156314066959` at
code commit `0c82cbd` (old base `c576cfb`) observed the Vulkan offscreen smoke
pass on llvmpipe with driver
`104865800`, API `Vulkan 1.4.318`, legacy checksum `6107042109939097997`, and
all 16 features repeat-identical under
`offscreen-vulkan-proof-not-physical-desktop-L3`.

An internal Vulkan presentation route adds `VkSurfaceKHR`/`VkSwapchainKHR`
creation for X11/XCB and Win32 windows, swapchain-image rendering of the same
proven clear/rect/rounded/gradient subset, synchronized queue `Present`, resize
rebuild, and readback verification while keeping the offscreen path unchanged.
Historical pre-rebase PR #37 CI run `50657952269` (Linux job `156314066959`,
code commit `0c82cbd`) observed the X11 route twice under Xvfb on Mesa `llvmpipe (LLVM 20.1.2, 256
bits)`, driver `104865800`, API `Vulkan 1.4.318`, window `x11-window`, format
`bgra8-unorm-swizzle-rgba8`, 4 frames, readback/repeat checksum
`6107042109939097997`, resize checksum `16119681303077079437`, and
repeat-identical reports under boundary
`xvfb-llvmpipe-virtual-window-not-physical-desktop-L3`. Missing loader, ICD,
surface, or Xvfb produces an explicit `SKIP:`. Windows portable Vulkan probes
emitted `SKIP: MoUI Vulkan whitebox skipped: Vulkan loader missing`,
`SKIP: MoUI Vulkan proof skipped: Vulkan loader not found`, and
`SKIP: MoUI Vulkan hybrid test skipped: Vulkan loader not found`; no Windows
runtime Vulkan or physical-desktop L3 claim follows. That pre-rebase run is not
evidence for PR #37's combined rebased tree; final PR #37 evidence is rebased
head `915d744` CI run `50794680033`, merge commit `af2812d`, and merged-main CI
run `50950272739`.

### GLES visual subset

The internal GLES backend is an offscreen visual accelerator, not a second
provider and not a replacement for the CPU renderer. It uses only system
EGL/GLES APIs. Linux resolves `libEGL` and `libGLESv2` at runtime with
`dlopen`/`dlsym` so a missing driver is a typed probe failure rather than a link
error; Android links the NDK system libraries; macOS and Windows link a
portable shim that returns `LoaderMissing` and selects CPU. The Windows shim
observed
`SKIP: MoUI GLES whitebox skipped: GLES loader missing: system EGL/GLES backend is not compiled for this host`,
`SKIP: MoUI GLES proof skipped: GLES loader not found`, and
`SKIP: MoUI GLES hybrid test skipped: GLES loader not found`.

The probe status is typed as `Ready`, `LoaderMissing`, `NoDisplay`, `NoDevice`,
`Unsupported`, or `InitFailed`. A ready context owns an EGL display, RGBA8
PBuffer config, GLES2/GLES3 context, offscreen framebuffer target, and
`glReadPixels` readback. The command gate accepts `Clear`, `FillRect`,
`StrokeRect`, `FillRoundedRect`, `StrokeRoundedRect`, `FillRoundedRectBrush`,
`StrokeRoundedRectBrush` (solid or two-stop linear/radial brush payloads only),
`DrawShadow`, and the rectangular clip/transform/opacity scope stack; multi-stop
linear/radial and conic `StopsGradient` payloads are rejected by the gate. A
frame carrying platform views or runtime overlay bounds is rejected
by the gate. Bounded public `DrawImage` frames carry one or two distinct
decoded RGBA8 images ordered into native texture slots 0 and 1 and bind each
run's own texture; the single-image legacy path remains byte-identical, and
placement/fit/crop, clip, opacity, and existing scope-stack semantics are
preserved. Images beyond two, duplicate/identical or missing/undecodable
sources, text, paths, layers, filters, shader
effects, rounded/path clips, platform-view pixels, and overlays take the
one-shot CPU fallback; the gate also rejects `PushLayer`/`PopLayer`,
`BeginRetainedLayer`/`EndRetainedLayer`, and `PushFilter`/`PopFilter`.
The internal `texture_composite` proof path remains available separately.

The deterministic proof reuses the shared 76-byte visual wire geometry and
verifies clear, axis-aligned rect, rounded rect, two-stop linear gradient, and
two-stop radial gradient pixels on a 64x32 scene, then consumes the 20 shared
backend-neutral fixtures (16 visual command fixtures, `shadow`, bounded
`draw_image_stretch` and `draw_image_two_stretch`, and the proof-only RGBA8
upload/composite with a clipped case) plus the bounded affine-transformed
public image fixture `draw_image_transform` for 21 features total. Every fixture
checks representative pixels and repeats twice for byte-identical pixels and
equal FNV-1a64 checksums. Clip/Transform/Opacity stay partial because
rounded/path clips, length-valued rotated/skewed/non-uniform
rounded-rect/stroke/shadow semantics, layer/filter/path interactions,
layer-group opacity, and CPU parity remain gaps; the shared
`affine_rotation_skew_rect` fixture proves axis-aligned `FillRect` geometry
under rigid rotation, skew, and non-uniform scale plus a popped untransformed
restore. The capability catalog reports Rect, RoundedRect,
and Gradient as supported for GLES, Clip/Transform/Opacity/Image as partial,
and the remainder as explicit gaps. It does not promote Vulkan, D3D12, Windows,
Android, or mobile parity cells from GLES evidence.

The Linux smoke renders twice, requires byte-identical pixels and equal
FNV-1a64 checksums when GLES is available, records the device driver,
renderer, and version strings, and reports per-feature status and checksums.
Historical merged-main CI run `50534867927` (Linux job `155929363786`, commit `f3d0b75`)
observed GLES package tests `7/7` and a smoke pass on Mesa `llvmpipe (LLVM
20.1.2, 256 bits)` with version `OpenGL ES 3.2 Mesa 25.2.8-0ubuntu0.24.04.5`,
API `GLES2`, 860 non-clear legacy pixels at FNV-1a64
`13094778244054615789`, and all 16 features repeat-identical. A historical local
run on Mesa `25.2.8-0ubuntu0.24.04.4` observed the same legacy proof and
historical 16 shared checksums; it is recorded in `matrix.json`
`glesEvidence.localLlvmPipeRun` with boundary
`historical-local-run-not-current-ci`, while the historical merged-main CI
observation is `glesEvidence.ciObservation`. On 2027-01-01 a fresh local rerun
on the same host under `offscreen-gles-not-physical-desktop-L3` observed 20
repeat-identical features (the 19 shared fixtures plus `draw_image_transform`)
and bounded image checksums
`10335227934734836773` (`draw_image_stretch`, 256 non-clear pixels, counters
`1/1/5`) and `2217747097984697381` (`draw_image_two_stretch`, 384 non-clear
pixels, counters `2/2/6`), plus `draw_image_transform` at 512 non-clear pixels,
counters `1/1/5`, and checksum `17444585789374368037`, matching the local
Vulkan run. Its fresh wrapper report repeated byte-identically with SHA-256
`48de7138dee4692ac177475a55f32d7a20b57a13cc3b135a7f5590f588a6fb1e`. On
2027-01-02, a fresh local llvmpipe rerun observed 21 repeat-identical features
(the 20 shared fixtures plus `draw_image_transform`), with
`affine_rotation_skew_rect` at 456 non-clear pixels, FNV-1a64
`9167687498005020349`, 11 probes, and repeat-identical pixels while the legacy
and existing feature checksums remained unchanged.
`scripts/run-gles-smoke.mjs`
writes `artifacts/gles-smoke/report.json` with evidence boundary
`offscreen-gles-not-physical-desktop-L3`; the Android host-simulated run uses
`offscreen-gles-android-host-sim`. Mesa llvmpipe offscreen rendering is
legitimate runtime evidence for this subset and must be labeled as llvmpipe
offscreen evidence, never as physical-desktop L3 or physical Android proof. A
host without an EGL loader, display, or RGBA8 PBuffer config prints an explicit
`SKIP:` and never reports a pass. Historical pre-rebase PR #37 CI run
`50657952269` Linux job `156314066959` at code commit `0c82cbd` re-observed
GLES package `11/11` and the
offscreen smoke pass with legacy checksum `13094778244054615789` and all 16
features repeat-identical under `offscreen-gles-not-physical-desktop-L3`; the
same pre-rebase PR #37 Linux job also observed the Vulkan offscreen smoke pass
with legacy checksum `6107042109939097997`. The run predates PR #37's rebase;
final PR #37 evidence is rebased head `915d744` CI run `50794680033` and
merged-main CI run `50950272739`.

The offscreen PBuffer path still finishes through the host CPU presenter after
`glReadPixels` readback. An internal EGL presentation route now selects an X11
display config, creates an EGL window surface, calls `eglMakeCurrent`,
renders the proven subset, calls `eglSwapBuffers`, reads back, and rebuilds on
resize. Historical pre-rebase PR #37 CI run `50657952269` Linux job
`156314066959` observed the route twice under Xvfb with driver
`OpenGL ES 3.2 Mesa 25.2.8-0ubuntu0.24.04.5`,
API `GLES 2.0 / EGL 1.5`, window `x11-egl-window`, format
`egl-window-rgba8`, the same checksum/resize values as Vulkan, and boundary
`xvfb-llvmpipe-virtual-window-not-physical-desktop-L3`. It is virtual behavior
evidence only; Android runtime, Windows GLES runtime, physical-desktop L3,
and physical GPU hardware remain unobserved. The run predates PR #37's
rebase; final PR #37 evidence is rebased head `915d744` CI run `50794680033`
and merged-main CI run `50950272739`.

### D3D12 visual subset

The internal D3D12 backend is a Windows-only offscreen visual accelerator, not
a second provider and not yet a replacement for the CPU renderer. It resolves
`d3d12.dll`, `dxgi.dll`, and `d3dcompiler_47.dll` at runtime, and the Windows
archive links only the system import libraries `d3d12.lib`, `dxgi.lib`,
`user32.lib`, and `kernel32.lib`; `d3dcompiler_47.lib` is not linked because
the Windows runner lacks it. HLSL is compiled through the system `D3DCompile`
symbol, so a missing DLL or symbol is a typed `LoaderMissing` probe result
rather than a link error. No DirectX SDK import library, DirectXMath, DX12
helper/wrapper library, or third-party graphics/windowing/shader compiler is
linked.

The probe status is typed as `Ready`, `LoaderMissing`, `NoAdapter`,
`Unsupported`, or `InitFailed`. `LoaderMissing` covers the D3D12/DXGI loader,
shader compiler, and required resolved symbols. `NoAdapter` means DXGI exposed
no usable adapter; `Unsupported` covers a rejected feature level or pipeline
creation, and `InitFailed` covers device/resource creation failure. Adapter
selection enumerates DXGI adapters and prefers hardware; it reports
`adapter: "warp"` and the WARP boundary only when an explicit
`IDXGIFactory4::EnumWarpAdapter` WARP adapter or a software-flagged Basic
Render Driver is observed. It never calls `D3D12CreateDevice(NULL)` and then
labels the default adapter as WARP. Linux and macOS compile
`sun_d3d12_unavailable.c`, which returns `LoaderMissing` and selects CPU.

A ready context owns a device, command queue, allocator, command list, root
signature, graphics pipeline, RTV descriptor heap, a shader-visible
CBV/SRV/UAV descriptor heap for the sampled RGBA8 texture, fence, and an
offscreen R8G8B8A8 target. The offscreen proof copies rendered pixels through
a GPU readback buffer and presents them through the host CPU presenter after
readback. An internal D3D12 presentation route adds a hidden Win32 HWND, DXGI
swapchain via `CreateSwapChainForHwnd` on WARP, descriptor heaps, simple PSO,
fence-synced `Present`, swapchain-buffer readback, and resize rebuild.
Historical pre-rebase PR #37 CI run `50657952269` Windows job `156314066876`
observed it twice on
`Microsoft Basic Render Driver` (vendor `0x1414`, device `0x008c`), feature
level `11_0`, window `hidden-win32-hwnd`, format `dxgi-bgra8-unorm`, 4 frames,
checksum `6107042109939097997`, resize checksum `16119681303077079437`, and
zero fallback events under `hidden-hwnd-warp-not-physical-desktop-L3`. This is
hidden-HWND WARP virtual behavior only, not physical-desktop L3 or physical GPU
hardware. That observation belongs to the pre-rebase tree; final PR #37
evidence is rebased head `915d744` CI run `50794680033`, merge commit
`af2812d`, and merged-main CI run `50950272739`.

The command gate accepts `Clear`, `FillRect`, `StrokeRect`, `FillRoundedRect`,
`StrokeRoundedRect`, `FillRoundedRectBrush`, and `StrokeRoundedRectBrush` with
solid or two-stop linear/radial brush payloads only, `DrawShadow`, bounded one-
or two-image public `DrawImage` frames, bounded single-run/one-atlas-page
`DrawText`, and the rectangular clip/transform/opacity scope stack. It rejects
`StopsGradient` multi-stop/conic fill and stroke brushes; images beyond two,
duplicate/identical or missing/undecodable sources, multiple text runs/pages or
broader shaping/emoji, paths, layers, retained layers, filters, shader effects,
rounded/path clips, malformed wire records, and other unsupported commands
route to the one-shot CPU companion. A frame carrying platform views or runtime
overlay bounds is rejected by the frame gate. The current gate audits 20 shared
fixtures, including all five stroke fixtures and the bounded
`affine_rotation_skew_rect` fixture with 11 probes, and accepts them exactly
under the solid/two-stop brush rule; the affine fixture's Windows runtime
observation remains pending. PR CI run `53075719699` observed the then-current
19-fixture set `passed` and repeat-identical on WARP; historical Windows WARP
run `50534867927` observed the earlier 16-feature subset, where five strokes
were `gate-rejected-cpu-fallback`. It also accepts the bounded affine-transformed
one-image `draw_image_transform` fixture, observed repeat-identically as a
D3D12-local fixture on WARP in PR CI run `53134774232` (Windows job
`164539053064`, artifact `18400595009`) with 512 non-clear pixels, checksum
`17444585789374368037`, counters `1/1/5`, and
`transformedTextureDraws: false`; this proves only that bounded D3D12-local
fixture, while broader transformed texture draws and multi-image transformed
frames remain gaps. The capability
catalog reports Rect,
RoundedRect, and Gradient as supported for D3D12; Clip, Transform, Opacity,
Image, Text, and Shadow are partial, and the remainder are explicit gaps.

The deterministic proof reuses the shared 76-byte visual wire geometry and
verifies clear, axis-aligned rect, rounded rect, two-stop linear gradient, and
two-stop radial gradient pixels on a 32x32 scene. It also consumes the shared
20 backend-neutral fixtures (16 visual fixtures, including five fills and five
strokes, rectangular clip/transform/opacity, `shadow`, bounded
`draw_image_stretch` and `draw_image_two_stretch`, and proof-only texture/
composite) plus backend-only bounded single-run text. Shared stroke lowering
uses `metal_mode_stroke = 1.0` with the mode in `box.w`, rounded-rect radius in
`box.z`, and stroke width in `edge.x`; the D3D12 cbuffer and HLSL `mode > 0.5`
path consume those fields and subtract the inner rounded-box distance field
from the outer field, matching the Vulkan stroke path. No native wire/HLSL
change was required.

PR CI run `53075719699` observed the legacy proof (436 non-clear pixels,
checksum `17774717492367158877`) and its then-current 19 shared fixtures
repeat-identically on WARP. The current 20-fixture contract gate-accepts the
new `affine_rotation_skew_rect` fixture with 11 probes, while Windows runtime
observation of that fixture remains pending. Each stroke recorded four representative pixel
probes, repeat-stable flags, and byte-identical checksums:
`stroke_rect` 816 / `2479298538802297477`, `stroke_rounded_rect` 664 /
`17467140342602808685`, `stroke_rounded_rect_brush_solid` 832 /
`9000933066968507829`, `stroke_rounded_rect_brush_linear` 832 /
`587507862511133733`, and `stroke_rounded_rect_brush_radial` 520 /
`60727741960030949`. Those five checksums and non-clear counts exactly match
the recorded Vulkan and GLES shared fixture values. The historical 16-feature
tree passed its five fills, rectangular clip/transform/opacity, and proof-only
texture scenes on merged-main CI run `50534867927`, while its five strokes
reported `gate-rejected-cpu-fallback`.

A D3D12-local 64x64 `draw_image_transform` fixture draws the quadrant PNG
through public `DrawImage` under a non-identity affine `PushTransform`, checks
five red/green/blue/yellow/clear probes, and was observed repeat-identically on
WARP in PR CI run `53134774232` (Windows job `164539053064`, artifact
`18400595009`): 512 non-clear pixels, FNV-1a64 checksum
`17444585789374368037`, counters `1/1/5`, and `transformedTextureDraws: false`.
This is bounded one-image affine evidence only, not general
transformed-texture parity.

On this Linux host the D3D12 portable shim reports
`SKIP: D3D12 loader or shader compiler missing: D3D12 loader missing (portable shim)`
with boundary `offscreen-d3d12-not-run-on-host`; no proof pixels are fabricated.
Pre-device tests prove the gate, positive stroke acceptance, unsupported brush
and command rejection, bounded image/text counts, transformed public image
frame acceptance and rejection cases, malformed wire records, and invalid-size
rejection. The Windows smoke renders twice and requires
byte-identical pixels, equal FNV-1a64 checksums, repeat-stable flags, and pixel
probes when D3D12 is available. `scripts/run-d3d12-smoke.mjs` writes
`artifacts/d3d12-smoke/report.json`; an observed WARP run uses boundary
`offscreen-warp-not-physical-desktop-L3`, a hardware-adapter run uses
`offscreen-d3d12-proof-not-physical-desktop-L3`, and a skipped run uses
`offscreen-d3d12-not-run-on-host`. WARP offscreen rendering is legitimate
runtime evidence for this subset and must say so; that offscreen run does not
prove physical-desktop L3 or native-window presentation. The hidden-HWND
swapchain route is separately evidenced under
`hidden-hwnd-warp-not-physical-desktop-L3`. Malformed or contradictory output
or a checksum mismatch fails.

Observed Windows CI evidence: current-tree PR CI run `53075719699` (Windows job
`164353507489`, head `60653ca328815d0311c0c5449e091a26b7d8303f`, artifact
`moui-sun-windows-behavior-evidence` id `18375187807`, 17004 bytes, created
`2027-01-01T02:30:53Z`) passed `26/26` D3D12 package tests, `2/2` D3D12 smoke
tests, and `13/13` Windows smoke checks with `adapter: "warp"`, device
`Microsoft Basic Render Driver` (vendor `0x1414`, device `0x008c`), feature
level `11.0`. The legacy proof had 436 non-clear pixels and repeat renders at
FNV-1a64 checksum `17774717492367158877`; the then-current 19 shared fixtures,
including the five strokes, passed repeat-identically and the five stroke checksums/non-
clear counts exactly matched Vulkan/GLES. The overall run failed because
Android job `164353507503` step 20 booted software-TCG (`474` seconds) and then
failed managed presentation with status `4`, checksums `0` versus expected
`2412021406753178770`, and PixelCopy dimensions `0x0` versus `96x64` under
`android-emulator-software-tcg-not-physical-device-L3`; this Android runtime
failure is recorded honestly, never as a pass or SKIP-as-pass.

Historical merged-main CI run `50534867927` (Windows job `155929363640`,
commit `f3d0b75`) passed `12/12` D3D12 package tests, legacy checksum
`17774717492367158877`, and 11 accepted shared scenes repeat-identical matching
GLES, while five stroke fixtures reported `gate-rejected-cpu-fallback`. An
earlier run `50485046515` observed the legacy proof only. Windows Vulkan and
Windows GLES runtime probes emitted explicit loader `SKIP:` lines:
`SKIP: MoUI Vulkan whitebox skipped: Vulkan loader missing`,
`SKIP: MoUI Vulkan proof skipped: Vulkan loader not found`,
`SKIP: MoUI Vulkan whitebox shared proof skipped: Vulkan loader not found`,
`SKIP: MoUI Vulkan hybrid test skipped: Vulkan loader not found`,
`SKIP: MoUI Vulkan hybrid conic test skipped: Vulkan loader not found`,
`SKIP: MoUI GLES whitebox skipped: GLES loader missing: system EGL/GLES backend is not compiled for this host`,
`SKIP: MoUI GLES proof skipped: GLES loader not found`,
`SKIP: MoUI GLES whitebox shared proof skipped: GLES loader not found`, and
`SKIP: MoUI GLES hybrid test skipped: GLES loader not found`. The D3D12
results use boundary `offscreen-warp-not-physical-desktop-L3`: this is legitimate offscreen WARP
runtime evidence, not physical-desktop L3 or hardware-adapter runtime
evidence; that offscreen observation does not prove native-window
presentation. Hosts without a loader/compiler/adapter remain explicit `SKIP`
with stage diagnostics rather than passing evidence.
In PR CI run `53134774232` (Windows job `164539053064`, artifact
`18400595009`), the Windows D3D12 job observed `adapter: "warp"`, device
`Microsoft Basic Render Driver` (vendor `0x1414`, device `0x008c`), feature
level `11.0`, and boundary `offscreen-warp-not-physical-desktop-L3`. The
legacy proof repeated at 436 non-clear pixels and FNV-1a64 checksum
`17774717492367158877`; `draw_image_stretch`, `draw_image_two_stretch`,
`draw_image_transform`, and `texture_composite` passed repeat-identically.
The bounded transformed fixture reported 512 non-clear pixels, checksum
`17444585789374368037`, counters `1/1/5`, and the canonical line
`MoUI D3D12 feature: id=draw_image_transform status=passed non_clear=512 fnv1a64_a=17444585789374368037 fnv1a64_b=17444585789374368037 repeat_identical=true image_count=1 slot_count=1 probe_count=5`.
All report claim flags, including `transformedTextureDraws`, were false; this
is bounded one-image affine evidence on WARP, not full transformed-texture,
image, or GPU parity.
Historical pre-rebase PR #37 CI run `50657952269` Windows job `156314066876`
at code commit `0c82cbd` observed D3D12 package `16/16`, D3D12 smoke `2/2`, and D3D12
presentation `3/3`; the offscreen WARP smoke re-observed legacy checksum
`17774717492367158877`, all 11 accepted shared scenes repeat-identical matching
GLES, and five strokes `gate-rejected-cpu-fallback` under
`offscreen-warp-not-physical-desktop-L3`. Windows Vulkan and Windows GLES
runtime probes emitted the exact loader `SKIP:` lines listed above and still
produced no Windows runtime device evidence. The run predates PR #37's rebase;
final PR #37 evidence is rebased head `915d744` CI run `50794680033`, merge
commit `af2812d`, and merged-main CI run `50950272739`.

A bound D3D12 session pairs a pre-bound CPU companion. Unsupported commands,
failed submission, or injected context loss activate CPU once with a full
repaint; recovery count is observable, disposal is idempotent, and later frames
never retry D3D12.

## Desktop text shaping bridges

`moui_sun/text/shaping` keeps a shared portable shaped-run contract and links
only system text libraries on matching desktop hosts:

- Linux HarfBuzz (`moui_sun/text/shaping/linux/native/harfbuzz_shaping.c`) uses
  `pkg-config harfbuzz` and links `harfbuzz` and `m`.
- macOS CoreText (`moui_sun/text/shaping/macos/native/coretext_shaping.mm`)
  uses `CTFont`, `CTLine`, `CTRun`, string indices, glyph positions, advances,
  and cluster bounds, and links the system CoreText/CoreFoundation/Foundation/
  AppKit/Objective-C/C++ frameworks.
- Windows DirectWrite
  (`moui_sun/text/shaping/windows/native/dwrite_shaping.cpp`) uses
  `DWriteCreateFactory`, a bounded font-file loader, font collection/face,
  script analysis, glyph ids, and glyph placements, linking `DWrite.lib`,
  `OleAut32.lib`, `User32.lib`, `Version.lib`, `Kernel32.lib`, and `Ole32.lib`
  through the Windows SDK/MSVC route.

The existing prebuild hook in `moui_sun/build.mbtx` compiles the matching-host
archive and preserves the macOS NSAccessibility archive/link route; it never
replaces accessibility. On a non-matching host or when headers, SDKs,
libraries, runtime, or fonts are absent, the hook and proof scripts use
checked-in portable unavailable shims and emit an exact reason beginning with
`SKIP:`, `compile-only:`, or `incomplete:`. No MoUI source is copied, no Skia or
third-party graphics/window/input wrapper is linked, and no unavailable host is
reported as a native pass. The simplified fallback outcome remains explicitly
tagged `simplified` with its `SKIP:` reason and is never relabeled as HarfBuzz,
CoreText, or DirectWrite.

Proof reports distinguish `passed`, `skipped`, `compile-only`, and
`incomplete`. Only observed backend/version, platform/toolchain, system
library, font path, byte count, SHA-256, and report checksum values are
recorded. Historical pre-final PR #38 head
`706b1c8d03971a711bc0c6ec5921010fc9442170`, CI run `50768363811`, observed all
six jobs pass and uploaded dedicated shaping artifacts. That run observed the
pre-final head and is not evidence for the merged tree; PR #38 merged in
`dc3d8e3a5200e1ab96607599363667cf4af9c671` after final head
`fc58d11fc6843e375f74b5feadb236fa3c50ce56` passed PR CI run `50951682866`
attempt 2 (iOS rerun) and merged-main CI run `50953386546` attempt 2.
Linux HarfBuzz `8.3.0` (job `156671902800`) passed with 7 cases, 13 glyphs, 11
advances, and report checksum
`1063fa411b757055439089104db0d6eb30db2e0046dc59df515df702f8a8802b`; macOS
CoreText (job `156671848115`) passed with 7 cases, 13 glyphs, 12 advances, and
checksum
`7f184861903a016291028d22b1f0f33cc799de7c7d9d604dfdbd3dc04205f6f9`; Windows
DirectWrite DLL `6.2.20348.6016` (job `156671946802`) passed with 7 cases, 15
glyphs, 13 advances, and checksum
`717556c58bb115422a893b9792a936d895d62c7990778b7eb6334a737a0fa1aa`. Each
report had byte-identical repeats and host-local system-font SHA-256 metadata.

The scripted shaping contract is `runtimeObserved=false`,
`backend=scripted-fixture`, and 16/16 cases; it is fixture evidence, not a
native backend observation. These desktop reports prove only host-local
system-font fixture subsets under
`host-local-system-font-runtime-observation`: they do not prove cross-platform
glyph-id identity, full paragraph shaping, physical-desktop L3, or color-emoji
parity. `TextShaping` and `EmojiText` remain `partial`.

## Presentation boundary

On Linux and Windows, CPU frames reach the MoUI host through
`HostSurface.cpu_present` and `PresentTarget`. Vulkan frames also finish through
that host-owned CPU presenter after an explicit GPU readback; GLES frames
finish the same way after `glReadPixels` readback; D3D12 frames finish the same
way after GPU readback on the offscreen routes. A separate internal
`moui_sun_renderer/gpu_presentation` contract now adds native-window/swapchain
presentation, readback checksums, resize rebuild, typed errors, and one-shot
permanent CPU fallback. Bounded virtual-window routes are proven for Vulkan
X11 swapchains, GLES EGL X11 window surfaces, and D3D12 hidden-HWND WARP
swapchains under the virtual boundary labels; they do not establish
physical-desktop L3, physical GPU hardware, or real-display resize/present
timing. The cross-platform
regression in `moui_sun_renderer/sun_provider_wbtest.mbt` constructs that
host-style CPU present target and asserts a complete frame is presented on
Linux, macOS, and Windows CI.

Sun's `moui_sun/softbuffer/native_renderer.c` Win32 and macOS presenters are
standalone Sun host-smoke helpers, not the production MoUI route. The Linux
branch of that helper is a no-op; production Linux presentation remains the
host CPU present target.

The CPU renderer's host seam is `moui_sun/host`: a surface/presenter contract,
a keyed asset source, and a font source with deterministic in-memory
implementations. `moui_sun/host/native` delegates to `NativeSurface`, the
macOS probe, and the platform font-query bridge. Present and asset failures
stay typed instead of raising through the renderer. The boundary is described
in [host-adapter.md](host-adapter.md), and the honest desktop/mobile matrix is
[host-targets.md](host-targets.md).

### iOS presentation boundary

`moui_sun/host/ios` adds a CPU-only `HostSurface` for a `UIView` and
`CALayer`. It presents an `RgbaFrame` through `CALayer.contents` as a
premultiplied RGBA `CGImage`, with the logical size, scale factor, and
top-down/bottom-up orientation handled explicitly. Its CoreText bridge reuses
the accepted native CoreText implementation behind `TARGET_OS_IPHONE`
conditionals; iOS does not introduce a separate MoonBit text stack. The route
is compiled by `scripts/ios/build.sh` against the iPhone simulator SDK, and
`scripts/ios/run-simulator-proof.sh` runs the route proof plus 17 deterministic
CPU/CoreText capability scenes twice; the route is documented in
[ios-route.md](ios-route.md). Historical pre-final PR #34 head
`04670be17987e01455f2096e612402967f05bcf1` CI run `50600083489` (overall
cancelled; iOS job `156132794316` passed) observed Xcode `26.6`, SDK
`iphonesimulator 26.5`, compile for
`arm64-apple-ios15.0-simulator`, runtime `iOS 26.2` on simulator `iPhone 16e`,
logical `48x32` at scale `2`, `96x64` top-down readback, all route checksums at
`2412021406753178770`, CoreText status `0`, and combined native tests `16/16`.
The repeat-identical finalized `artifacts/ios/capabilities.json` report records
`13` observed capabilities mapped to `supported` iOS parity cells and `4`
bounded partials (`Clip`, `TextShaping`, `EmojiText`, `AsyncImage`) under
boundary `ios-simulator-cpu-coretext-not-physical-device-L3` on that
historical head. The current checked-in capability gate promotes only the
bounded simulator CPU/CoreText `AsyncImage` cell from partial to observed,
changing the expected mapping to `14` supported and `3` partial (`Clip`,
`TextShaping`, `EmojiText`) cells; that promotion is verified by the fresh
exact-head CI run recorded in the change PR body and does not rewrite the
historical PR #34 artifact. The host matrix records iOS as `supported` at the
build/present-route level and the parity matrix maps iOS only from bounded
simulator evidence. Android and HarmonyOS
capability cells remain `unknown`; the route does not claim an iOS Metal
backend, physical-device L3, a physical iPhone/iPad or App Store runtime, or
screen-reader/accessibility certification. PR #34 merged in
`363e6096d1412bf27e5889ae21bd4c1f6c88aacc`; final PR head
`9a1df22e1ed1faa12677483b875ac92adae90c87` passed CI run `50604487556`
attempt 1 and merged-main CI run `50606046050` attempt 1, carrying the final
simulator capability evidence. Pre-final run `50600083489` observed head
`04670be` and is not evidence for the merged tree.

Historical pre-rebase PR #37 CI run `50657952269` (iOS job `156314066661`)
observed the
combined native tests `16/16`, but the simulator capability proof emitted an
explicit `SKIP: CoreSimulator has no available devices; install an iOS
simulator runtime in Xcode` with 17 skipped and 0 observed capabilities under
`ios-simulator-cpu-coretext-not-physical-device-L3`. The historical PR #34
simulator evidence above is retained; no physical-device L3, iOS Metal, or new
simulator observation is claimed. Run `50657952269` is pre-rebase PR #37
evidence only; final PR #37 evidence is rebased head `915d744` CI run
`50794680033` and merged-main CI run `50950272739`.

### HarmonyOS presentation boundary

`moui_sun/host/harmonyos` adds a CPU-only `HostSurface` over an ArkUI
`XComponent` surface id. The source-only OHOS adapter creates an
`OHNativeWindow`, configures an RGBA_8888 CPU-write buffer through the
`OH_NativeWindow`/`OH_NativeBuffer` path, copies the validated `RgbaFrame`
rows, and flushes the buffer. Its typed ArkGraphics2D bridge discovers platform
families, decodes face metrics and UTF-32 measurements, registers bundled font
bytes, and resolves a system family name; HarmonyOS does not introduce a
separate MoonBit text stack.

The route is documented in [harmonyos-route.md](harmonyos-route.md). Historical
merged-main CI run `50534867927` (HarmonyOS job `155929363667`, commit `f3d0b75`)
observed
`9/9` host tests twice and portable shim, RGBA, text, and shared smoke checks
pass, while the OHOS build skipped because `OHOS_NDK_HOME` was not set and
`runtimeObserved` remained false. The host matrix records HarmonyOS as
`partial`: only host-side deterministic checks are observed. OHOS compile/link,
`OHNativeWindow` presentation, ArkUI text runtime behavior, physical-device
L3, and all 17 HarmonyOS capability cells remain unknown. HarmonyOS is not
supported and does not claim an OHOS GPU backend.

Historical pre-rebase PR #37 CI run `50657952269` (HarmonyOS job `156314066976`)
observed
host checks `9/9` twice and portable shim/smoke checks pass, but the OHOS build
emitted `SKIP: OHOS_NDK_HOME is not set; the HarmonyOS NDK/DevEco toolchain is
unavailable on this host (SKIP: no OHOS build observed)`. No OHOS runtime or
device/emulator proof is claimed. Run `50657952269` is pre-rebase PR #37
evidence only; final PR #37 evidence is rebased head `915d744` CI run
`50794680033` and merged-main CI run `50950272739`.

### Android presentation boundary

`moui_sun/host/android` adds a CPU-only `HostSurface` over a Java `Surface` or
native `ANativeWindow`. The JNI adapter acquires the window with
`ANativeWindow_fromSurface` or an explicit acquire, configures
`WINDOW_FORMAT_RGBA_8888`, and presents with
`ANativeWindow_lock`/`ANativeWindow_unlockAndPost`; logical size and scale are
applied when the buffers geometry is configured. The Android text bridge uses
the platform `android.text.TextPaint`/`android.graphics.Paint` stack and does
not introduce a second MoonBit text stack.

`scripts/android/build.sh` and the Android CI job compile the adapter for
`arm64-v8a` and `x86_64`; historical merged-main CI run `50534867927` (Android job
`155929363730`, commit `f3d0b75`) observed `1024/1024` host tests, both
artifacts, and the host JVM/JNI checksum proof (NDK 26.3.11579264, API 28).
The same job built and verified a 233966-byte x86_64 API-35 proof APK
(build-tools 35.0.0, SHA-256
`51d859d4675bcabb0ab3d5ee6d9a7fb2e7734bec957f4a0dcacb5c0c9c32ca5f`) and ran
the checked-in managed-emulator proof. The historical KVM-only run emitted an
explicit `SKIP` before boot because `/dev/kvm` was not readable/writable by the
runner, so no `ANativeWindow_lock`/`unlockAndPost`, PixelCopy readback, or
`android.text` runtime result was observed on that run. The checked-in runner
now selects KVM (`-accel auto`) when usable and otherwise makes a bounded
software TCG attempt (`-accel off` with `ANDROID_I_WANT_MY_TCG=yes`, or
`-no-accel` only when rejected) under
boundary `android-emulator-software-tcg-not-physical-device-L3`, never skipping
solely on KVM absence or permissions. The route remains `partial`; a booted
managed emulator (KVM or software TCG) or physical-device pass is required
before Android can become `supported`. PR #116 CI run `52689959109` Android job
`163064107846` at head `83e0a53` exercised the bounded TCG branch with
`ANDROID_I_WANT_MY_TCG=yes` and `-accel off`; the emulator ran for `901s` and
timed out without `sys.boot_completed=1`, leaving `device-proof.json`
`skipped` with `bootStatus=timeout`, null runtime checksums/PixelCopy/text
fields, and the exact reason `SKIP: the managed Android emulator did not reach
sys.boot_completed=1 within 900s; ... accelerationMode=tcg-software;
accelerationFlag=-accel off; accelerationEnv=ANDROID_I_WANT_MY_TCG=yes;
deadline=900s; elapsed=901s`. No booted Android runtime presentation, PixelCopy,
or `android.text` evidence has been observed, and Android stays `partial`. See
[android-route.md](android-route.md).

Historical pre-rebase PR #37 CI run `50657952269` (Android job `156314067014`)
observed
host tests `1024/1024`, GLES package `12/12`, window-presentation whitebox
`11/11` on the host-simulated/compile-only route, NDK compile/link for both
ABIs, the host JVM/JNI checksum `2412021406753178770`, and APK build/verify,
but the managed-emulator proof emitted `SKIP: /dev/kvm exists but is not
readable/writable by runner; KVM acceleration is unavailable to this host
user`. No Android runtime presentation, PixelCopy, `android.text`, or
physical-device proof is claimed. Run `50657952269` is pre-rebase PR #37
evidence only; final PR #37 evidence is rebased head `915d744` CI run
`50794680033` and merged-main CI run `50950272739`.

The Android NDK route also compiles `moui_sun/gpu/gles/native/sun_gles.c`
and links it for `arm64-v8a` and `x86_64` against NDK system `libEGL` and
`libGLESv2`; `build.json` records per-ABI compile/link status. The Android CI
job runs the GLES proof on the Linux runner as a host simulation labeled
`offscreen-gles-android-host-sim`. That evidence proves the compile/link route
and host-simulated offscreen pixels only; it is not an Android runtime,
emulator, or physical-device proof, and Android capability cells remain
unknown.

The Android accessibility route is separate and bounded.
`moui_sun_renderer/accessibility/android` wraps the shared accessibility host
engine, provides a typed unavailable fallback for non-Android builds, and ships
an NDK C/JNI shim for a real `AccessibilityNodeProvider` subclass compiled into
the proof APK. The provider maps the shared engine's 16 roles, canonical states,
labels/values, bounds, children, focus, and only honest Android action codes
(Press to Click, Focus to AccessibilityFocus, SetValue to SetText), with
unsupported or stale actions failing closed. The harness runs two fresh-View
in-process passes under process-wide guards and a distinct report tag, while
the render proof keeps exactly one `MOUI_ANDROID_PROOF` line and its
`2412021406753178770`/96x64/text contracts. On this checked-in branch, local
checks cover portable fallback, deterministic six-platform proof (`120/120`,
20 per platform, including Android), shared host suite (`7/7`), HarmonyOS
package (`11/11`), engine tests (`243/243`), Node writer/validator tests, and
build wiring. PR #151
CI run `53003354331` attempt 1 (Android job `164114818145`, head
`8640e62aa6c2465bf5ee1b27de197c948d56e787`) built/launched the provider APK but
failed closed after a boot-time configuration-change relaunch destroyed the
first Activity's Surface/views: render status was `4` with 0x0 PixelCopy, and
both provider passes returned status `1` with null observation
(`moui-sun-android-device-proof` `18345699071` sha256
`8b16b49d32ff3732d6c15944e24895f15be88f9640d640a7a1a3bd10a5671538`;
`moui-sun-android-proof` `18346312315` sha256
`162db0679476380feb520c0a6393a4b1cb5fb496d342c15935e81cce8bf122aa`). The
checked-in fix declares the 18-flag manifest `configChanges` set and fails
closed on stale/detached Surface or View with concrete provider-stage/raw-report
diagnostics. At the corrected head `176ca87f230b4daa1b0b2e795e5a2e6f8bc3c320`
(base `acc9bb467b2064b569204d518ddd2aa26f5c18e0`), PR #151 CI run `53020865371`
attempt 1 completed success 2026-12-31T19:16:25Z with all six jobs green;
Android job `164173490972` succeeded 18:55:33Z-19:16:24Z with all 30 steps
success, including APK build step 19 (19:00:59Z-19:01:12Z) and managed emulator
proof step 21 (19:01:12Z-19:16:16Z). Step 21 was an honest boot-timeout SKIP,
not a runtime pass: `sys.boot_completed=1` was not reached within 900s
(`bootDurationSeconds=901`, `accelerationMode=tcg-software`), so
`device-proof.json` and `accessibility-proof.json` are both `status: skipped`
with accessibility `passes: 0`, `rawReportCount: 0`, `runtimeObserved: false`,
`repeatIdentity: null`, `observation: null`, and device checksum/presentation/
readback/text fields null. Artifact `moui-sun-android-device-proof` `18353661830`
(383820 bytes, sha256
`396346378bc4348421210f136c572d9c73662472c0398c75f825437acc57c689`) captures
the SKIP, while companion `moui-sun-android-proof` `18353766703` (2514922 bytes,
sha256 `bb4f7054f97bfe3d7c7a4c319356ba25c294235b09b4304e408a0014a75e833b`)
records build/JVM/APK/GLES passes only. Android accessibility runtime
observation remains honest boot-timeout unobserved rather than passed; the route does not claim TalkBack,
AccessibilityService binding, Accessibility Inspector/XCTest UI automation,
screen-reader delivery, physical-device L3, or full mobile accessibility
parity. `accessibility` remains `partial` and Android/HarmonyOS capability
cells remain unknown.

Fresh transport-corrected PR #151 CI run `53223094436` attempt 1 at head
`0bf4e1ad4ac2c8adf28aa605f7337a57589b9f63` (base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`) recorded the first bounded Android
provider runtime pass: Android job `164818225282` succeeded 00:29:31Z-00:45:03Z
with all 31 steps success, booted software-TCG in 432s (`sysBootCompleted=1`),
and produced `status: passed` device and accessibility reports with checksums
`2412021406753178770`, `passes: 2`, byte-identical 5924-byte raw reports (sha256
`7ecd02340059f9738edecf7663e87890d8f38dbed727983b467ccac0f33be8ed`),
`repeatDigest: fnv1a64:10227736361887306560`, `repeatIdentity: true`, and
`runtimeObserved: true` under the unchanged provider boundary. The separate
harness `AccessibilityService` delivered-events probe emitted honest `status: skipped` under
`android-emulator-accessibility-service-delivered-events-not-observed-on-host`
at `skippedStage: service-enable-verification` after 5 bounded enable checks
left `enabledServices: null`, `accessibilityEnabled: 0`, `settingsVerified: 0`,
and `dumpsysObserved: 0`, with `AccessibilitySecurityPolicy` logging the
service as disallowed by AppOps; event facts, observation, raw reports, repeat
digest, and repeat identity are null and `runtimeObserved: false`. No AppOps
bypass or fabricated callback exists; delivered announcement/focus remains
unobserved, accessibility stays `partial`, and no Android/HarmonyOS capability
cell is promoted.

### Wasm-gc presentation boundary

`moui_sun_renderer/moon.mod` includes `wasm-gc` while the native provider
package keeps `preferred_target = "native"`. The wasm-only
`moui_sun_renderer/web` package owns a `HostSurface` implementation over a
`sun_web` canvas2d bridge (`putImageData`) and a browser `AssetSource` over
preloaded assets with `MemoryAssetSource` fallback. It does not import
`softbuffer`, native softbuffer stubs, Metal, or `moonbitlang/x/fs`.

File-backed APIs now live in native-only subpackages
(`@host_native.FileAssetSource`, `@text_native.FileFontLoader`, and the
`@text_native` font-file helpers). Portable text code registers fonts through
`TextSystem::register_font_asset` and any `AssetSource`; the browser adapter and
embedded memory fonts therefore avoid `@fs` entirely. The route and its
verified/partial/unknown cells are documented in [wasm-route.md](wasm-route.md).

Historical merged-main CI run `50534867927` (Linux job `155929363786`, commit `f3d0b75`)
observed wasm-gc core tests `813/813`, scene tests `2/2`, and headless Google
Chrome `158.0.8127.88` execute the shared wasm smoke through `WebHostSurface` /
`WebCpuRenderer`, present into a real DOM Canvas2D surface with `putImageData`,
and read back with `getImageData`. Expected, wasm-reported, presented, and DOM
readback checksums all equal `2412021406753178770` over 6144 pixels / 24576
bytes; two runs are byte-identical. This proves only the
`real-browser-canvas2d-dom-not-webgpu` behavior subset. A separate bounded
two-run headless software Chromium `161.0.8219.4` WebGPU probe on 2026-12-30
observed a fallback SwiftShader adapter, device, byte-identical
`queue.writeBuffer` readback with checksum `2096891117326275824`, compiled
shader and render pipeline, and 4x4 all-red offscreen readback with checksum
`16824045258827521797` under boundary
`webgpu-headless-swiftshader-vulkan-software-adapter-not-hardware-gpu-not-physical-browser-L3`;
its checked-in evidence is under `tests/wasm_webgpu_probe/evidence/`. Production
Sun WebGPU renderer/host surface and GPU geometry rasterization remain
unimplemented, and that probe does not claim hardware GPU, physical/real-device
browser L3, `presentMs`, paired
performance, gate pass, or capability promotion on a shared, busy host.
Physical/real-device browser presentation is not observed, mobile wasm hosts
remain unknown, and the web dimension stays `partial`.

A separate local bounded two-run headless software Chromium `161.0.8219.4`
WebGPU presentation/readback probe on 2026-12-31 (verified base
`e385c03806efa15ee46fa81dde50d554b3d20554`; reports generated
`2026-12-30T17:41:37.708Z` and `2026-12-30T17:42:03.872Z`) executed the shared
wasm-gc smoke scene through the real DOM Canvas2D host, retained the
Sun CPU-rendered 96x64 frame (6144 pixels / 24576 unpadded bytes), uploaded it
with 384-byte rows padded to 512-byte stride (128 padding bytes/row, 32768
padded bytes), compiled a WGSL `textureLoad` fullscreen-quad pipeline, rendered
into an offscreen `rgba8unorm` target, copied to a mapped 32768-byte readback
buffer, stripped padding, and matched checksum `2412021406753178770`
byte-identically. Both reports validate as `passed` and match except
`generatedAt` and `browser.remoteDebuggingPort`, under boundary
`webgpu-presentation-headless-swiftshader-vulkan-software-adapter-sun-wasm-cpu-frame-not-hardware-gpu-not-physical-browser-L3-not-full-webgpu-renderer`.
Its checked-in summaries, runner logs, and repeat records are under
`tests/wasm_webgpu_presentation_probe/evidence/`. This proves only bounded
WebGPU presentation/readback of the Sun CPU frame on a shared, busy SwiftShader
adapter; the production Sun WebGPU renderer/host surface and GPU geometry
rasterization remain unimplemented, and that probe does not claim hardware GPU,
physical/real-device browser L3, quiet-host timing, gate pass, parity, or
superiority. The web dimension stays `partial`.

### IME composition boundary

`moui_sun_renderer/input/ime` adds a portable composition contract with immutable
`ImeSession` state, typed start/update/commit/cancel/caret/selection/anchor
commands, grapheme-cluster snapping, shared bidi visual mapping, typed anchor
absence/invalidity, bounded preedit/segment/buffer limits, typed errors,
deterministic JSON, and revisioned diffs. On top of that core, checked-in
desktop adapter packages add macOS Objective-C++ `NSTextInputClient`, Windows
C++ IMM32/WndProc, and Linux C GTK3 IM context shims over a shared pure-C host
engine; each adapter has a portable unavailable fallback, typed availability
probe, build route, and deterministic seams using only system OS APIs and SDK
headers. No vendored SDK, downloaded binary, or third-party IME/input wrapper
is added, and `inputIme` remains `partial`.

Historical pre-final PR #36 CI run
[`50618941578`](https://github.com/moui-mbt/moui_sun/actions/runs/50618941578)
(attempt 2, code head `3103bddf81aaa43a01165f49c6d053bf245d4fc3`, 2026-12-20)
observed Linux job `156195088929`, macOS job `156195088591`, and Windows job
`156195089218` pass focused MoonBit IME tests `20/20`, pure-C host-engine
checks `127/127`, the core proof `9/9` twice with byte-identical reports
(SHA-256 `324dc6ee6ab287d040f0cba69c0ed3a4b0644f84c6895cce3696d583de447d12`),
the desktop seam proof `48/48` twice with byte-identical reports (SHA-256
`d78b611b18b5eff8e8a67e0321255a7f61de1525d8487bfe57825433d9b3d760`), and
Node IME validator/runner tests `18/18` in the Linux job. All three build/link
routes passed: macOS linked system AppKit/Foundation/`objc`/`c++`/`c++abi`,
Linux linked system `gtk+-3.0`/`glib-2.0`/`m`/`pthread`, and Windows linked
system `Imm32.lib`/`User32.lib`/`Kernel32.lib`. The macOS smoke wrapper observed
the existing fixture's required AppKit `NSTextInputClient` markers and its
composition visual marker under `behavior-evidence-not-physical-desktop-L3`.
These are compile/link, deterministic seam, and fixture-hosted behavior
results, not external input-method session or candidate-window observations.
The Linux GTK runtime probe explicitly skipped because GTK initialization failed
without a display server or usable IM context, and the Windows IMM32 runtime
probe explicitly skipped because its IMM32/User32 DLL probe was unavailable on
the host under `native-api-probe-only-not-input-method-session-composition-or-candidate-ui-rendering-or-physical-desktop-L3`.
PR #36 later merged in commit `4fe0a15f074b7308f4b3d7ba056313dbadefbf6d`;
final PR head `398a16fb770d030ac69cc8f6c9ccf85e25208ae3` passed PR CI run
`50629631975`, and merged-main CI run `50790605648` passed Linux, Windows, iOS,
Android, and HarmonyOS while macOS job `156739603226` was cancelled. The
pre-final run `50618941578` observed head `3103bdd` and is not evidence for the
merged tree.

No real Windows or Linux input-method composition session, TSF composition
path, IBus/Gtk runtime session, external macOS input-method session,
candidate-window UI rendering, physical-desktop L3, or mobile iOS/Android/
HarmonyOS IME bridge is claimed, and no parity capability cell or `inputIme`
status is promoted. The bounded macOS fixture smoke is behavior evidence only.
See [ime.md](ime.md) for the model, deterministic rules, typed errors, host
contract, adapter routes, and exact evidence boundaries.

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

## Dependency boundary

The base dependency is the exact published `wzzc-dev/moui@0.11.3` Mooncakes
release. The root `moon.work` contains only the Sun workspace modules, so there
is no live external sibling checkout, local path override, committed source
snapshot, or MoUI commit pin in blocking CI. Never copy MoUI source into this
repository; if a source pin ever becomes unavoidable, use a Git submodule,
never committed code.

`moui_sun` and `moui_sun_renderer` never import or link `moui_skia` or
`moui_skia_renderer`. Skia is allowed only in the optional, non-default
performance benchmark source or the checked-in optional parity/reference
package `tests/parity/skia_matrix`; it is not in runtime closure and not a
default CI requirement.
`tools/validate-release-closure.mjs` scans the production workspace manifests
and fails on a production Skia dependency. It also rejects a Skia module named
directly in the root `moon.work` and resolves the production runtime closure to
confirm it never reaches a Skia module.

The example and benchmark directories are outside the default workspace because
the MoUI example modules they import are not selected by the default workspace.
Their direct MoUI dependencies are pinned to `0.11.3`.

The GLES backend uses only system EGL/GLES APIs (`libEGL`,
`libGLESv2`/`libGLESv3` on Linux/Android). No ANGLE bundle, vendored EGL/GLES
headers or libraries, Vulkan SDK, Skia, or third-party graphics/windowing
library is added. Linux resolves the system loader dynamically, Android links
the NDK system libraries, and the macOS/Windows shim defines typed failure
symbols only.

The D3D12 backend resolves the Windows system DLLs `d3d12.dll`, `dxgi.dll`,
and `d3dcompiler_47.dll` at runtime and links only the system import libraries
`d3d12.lib`, `dxgi.lib`, `user32.lib`, and `kernel32.lib`. The Windows runner
does not provide `d3dcompiler_47.lib`, so it is not linked. Linux and macOS
compile the portable `sun_d3d12_unavailable.c` shim, which defines typed
loader-missing symbols only. No DirectX SDK import library, DirectXMath, DX12
helper library, vendored graphics package, Vulkan SDK, Skia, or third-party
graphics/windowing/shader-compiler wrapper is added.

The desktop text shaping bridges use only system HarfBuzz, CoreText, and
DirectWrite libraries through the existing prebuild hook. They do not add a
MoUI source snapshot, Skia, vendored font engine, or third-party
graphics/window/input wrapper. The root `moon.work` remains the exact four Sun
members, and the base dependency is `wzzc-dev/moui@0.11.3`.

## Release boundary

`checks/release-modules.json` is the release ownership catalog for this lab.
It records the Sun runtime closure, forbidden Skia runtime dependencies, and
the optional Skia benchmark directory. The release gates and CI have no
`moon publish`, `mooncake`, `git tag`, or GitHub release steps and add no release
automation. Publication, annotated tag creation, GitHub release publication,
and registry resolution for `0.12.0`, `0.12.1`, and `0.12.2` were completed
as owner-authorized actions in the recorded order outside the release gates.

The owner path is documented in [`CHANGELOG.md`](../CHANGELOG.md),
[`docs/releases/README.md`](releases/README.md),
[`docs/releases/0.12.2-checklist.md`](releases/0.12.2-checklist.md),
[`docs/releases/0.12.1-checklist.md`](releases/0.12.1-checklist.md),
[`docs/releases/0.12.0-checklist.md`](releases/0.12.0-checklist.md), and
[`docs/api-stability.md`](api-stability.md). Owner approval for `0.12.2` was
recorded on 2026-12-31. Both public modules and the renderer/core pin pair
are released at `0.12.2` over the released `0.12.1` baseline; the MoUI pin
remains unchanged at the already-published registry release
`wzzc-dev/moui@0.11.3`. The released `0.12.1` state was verified with the
exact dependency `wzzc-dev/moui@0.11.3`; the previous release `0.12.0` used
the exact registry dependency `wzzc-dev/moui@0.11.2` unchanged at that
release. Owner approval for `0.12.1` was recorded on 2026-12-30. `0.12.1` was released and published in the
owner-approved order `wzzc-dev/moui_sun` -> `wzzc-dev/moui_sun_renderer`; the
annotated tag `0.12.1` points to commit
`ba116e70fc29dee9cca3505f0fd8e3e2d1db9acc`, and GitHub release
`MoUI-Sun 0.12.1` is live at
`https://github.com/moui-mbt/moui_sun/releases/tag/0.12.1`, published
`2026-12-30T16:08:54Z`. Registry verification on 2026-12-30 via `moon search`
reports `wzzc-dev/moui_sun@0.12.1` and `wzzc-dev/moui_sun_renderer@0.12.1`; a
clean temporary consumer resolved both exact modules with no local path
override and passed `moon check --target native`. The previous release
`0.12.0` was released and published in the owner-approved order
`wzzc-dev/moui_sun` -> `wzzc-dev/moui_sun_renderer` over the previous
`0.11.0` baseline; at the `0.12.0` release the MoUI pin was the
already-published registry release `wzzc-dev/moui@0.11.2`, and the annotated
tag `0.12.0` points to commit
`dc3d8e3a5200e1ab96607599363667cf4af9c671`, with GitHub release
`MoUI-Sun 0.12.0` live at
`https://github.com/moui-mbt/moui_sun/releases/tag/0.12.0`, published
`2026-12-22T02:53:08Z`.
The exact version, dependency, root workspace, and maturity claims are checked
by [`tools/validate-release-readiness.mjs`](../tools/validate-release-readiness.mjs)
and the local gate [`scripts/check-release.sh`](../scripts/check-release.sh).

## Evidence boundary

Headless Xvfb, CI, and parity results are behavior evidence. They are not
physical-desktop L3 evidence and must not be labeled as L3. A matching
desktop/device run with the presentation route observed is still required for
an L3 claim. Offscreen Mesa llvmpipe evidence is legitimate runtime evidence for
the GLES subset and is labeled `offscreen-gles-not-physical-desktop-L3`;
Android host simulation is labeled `offscreen-gles-android-host-sim`. Neither
is a physical Android device proof. Observed D3D12 WARP evidence is labeled
`offscreen-warp-not-physical-desktop-L3`; observed hardware-adapter offscreen
evidence is labeled `offscreen-d3d12-proof-not-physical-desktop-L3`; and a
runner without a loader/compiler/adapter reports
`offscreen-d3d12-not-run-on-host` with an explicit `SKIP:`. None of these is
physical-desktop L3 evidence. Virtual-window presentation evidence uses the
separate boundaries `xvfb-llvmpipe-virtual-window-not-physical-desktop-L3`,
`hidden-hwnd-warp-not-physical-desktop-L3`,
`compile-only-no-runtime-evidence`, or `unavailable-no-runtime-evidence`; none
is physical-desktop L3 or physical GPU hardware evidence. The virtual-window
results are headless behavior evidence, not real-display or physical-desktop
presentation claims.

Desktop shaping reports use boundary
`host-local-system-font-runtime-observation`; a report with `runtimeObserved=false`
or `compileOnly=true` is never treated as a native pass. Missing SDK/runtime/
font prerequisites require an exact `SKIP:` or `compile-only:` reason,
malformed or inconsistent reports fail validation, and the scripted report's
`runtimeObserved=false` / `backend=scripted-fixture` identity is enforced.
Host-local native fixtures do not establish cross-platform glyph-id identity,
full shaping parity, physical-desktop L3, or full color-emoji support.
