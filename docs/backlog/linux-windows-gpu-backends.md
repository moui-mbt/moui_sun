# Backlog: Linux and Windows GPU backends

Status: partially implemented. The backend-selection axis, the internal D3D12
and GLES backends, offscreen visual proofs for Vulkan, GLES, and D3D12, and a
shared backend-neutral proof contract covering strokes, rectangular clip,
affine transform, nested opacity, and proof-only RGBA8 texture upload/composite
are checked in; fresh main CI run `50534867927` observed repeat-identical
checksums for the 11 accepted shared D3D12 scenes on Windows. Native swapchain
presentation, public image/atlas paths, rounded/path clips, D3D12 strokes and
the remaining GPU command families remain open.

Sun keeps the existing CPU/softbuffer path on Linux and Windows. Production
presentation comes from the MoUI host's `HostSurface.cpu_present` /
`PresentTarget`; the standalone Sun Win32 presenter and the macOS presenter in
`moui_sun/softbuffer/native_renderer.c` are only host-smoke helpers, and the
standalone Linux helper is a no-op.

## Candidate backends

- Linux: Vulkan is the first candidate. It gives explicit device/queue
  selection, native surface integration, and a path to GPU text/image textures
  without introducing a second renderer-provider identity.
- Linux GLES is the second candidate after Vulkan. It uses the system EGL/GLES
  APIs for an offscreen RGBA8 target with `glReadPixels` readback, then presents
  through the host CPU presenter. It shares the visual wire geometry rather
  than creating a second renderer.
- Windows: D3D12 is the first candidate and is now implemented as an internal
  offscreen visual backend. It owns explicit device/queue/resource lifetime
  and keeps the CPU fallback available when device creation or presentation
  fails; native HWND/swapchain presentation remains future work.
- Windows Vulkan follows D3D12, and Windows GLES follows Vulkan and precedes
  CPU. Windows links the portable GLES unavailable shim, with no Windows
  runtime GLES proof.

The choice is provisional until an owner validates it against the available CI
hardware and the existing MoUI native-surface capability.

## Current implementation

- `SunBackendFacts` carries `host_os`, native-surface presence, Metal, Vulkan,
  D3D12, and GLES probe facts plus missing-loader markers. `SunUseD3D12`,
  `SunD3D12Backend`, `SunUseGles`, `SunGlesBackend`, and distinct CPU reasons
  for missing loaders/shader compiler versus failed probes are part of the
  backend contract.
- Selection order is Metal > Vulkan > CPU on macOS; D3D12 > Vulkan > GLES >
  CPU on Windows; Vulkan > GLES > CPU on Linux; and GLES > CPU on Android. CPU
  fallback reasons distinguish a missing Vulkan, GLES, or D3D12
  loader/compiler from a failed probe.
- `moui_sun_renderer/vulkan` loads the system Vulkan loader dynamically, creates
  an instance/device/queue, renders the shared visual wire geometry into an
  offscreen RGBA8 target, and copies pixels back through a host-visible buffer.
- `moui_sun_renderer/d3d12` is a native-only Windows internal package with
  typed probe status (`Ready`, `LoaderMissing`, `NoAdapter`, `Unsupported`,
  `InitFailed`), device/queue/context lifecycle, and an offscreen R8G8B8A8
  target read back through a GPU buffer. It resolves only `d3d12.dll`,
  `dxgi.dll`, and `d3dcompiler_47.dll`, compiles HLSL through the system
  `D3DCompile`, and obtains WARP explicitly through
  `IDXGIFactory4::EnumWarpAdapter` instead of mislabeling a default adapter.
  Its internal RGBA8 texture path binds the sampled texture through a
  shader-visible CBV/SRV/UAV descriptor heap and SRV descriptor table. Linux
  and macOS link `sun_d3d12_unavailable.c`, a typed loader-missing shim.
- `moui_sun_renderer/gles` is a native-only internal package with typed probe
  status (`Ready`, `LoaderMissing`, `NoDisplay`, `NoDevice`, `Unsupported`,
  `InitFailed`), EGL display/config/context lifecycle, and a GLES2/GLES3
  offscreen RGBA8 PBuffer framebuffer read back through `glReadPixels`. Linux
  resolves `libEGL` and `libGLESv2` with `dlopen`/`dlsym`; Android links the
  NDK system libraries; macOS and Windows link a portable typed-failure shim.
- `moui_sun_renderer/gpu_proof_contract` is native-only and defines the shared
  command fixtures and representative pixel probes consumed by Vulkan, GLES,
  and D3D12 proof entry points. It defines 15 visual command fixtures
  (`fill_rect`, `fill_rounded_rect`, solid/linear/radial rounded fill brushes,
  `stroke_rect`, `stroke_rounded_rect`, solid/linear/radial rounded brush
  strokes, `rect_clip`, `clip_under_transform`, `affine_transform`,
  `opacity_nested`, and `nested_opacity_transform`) plus
  `texture_composite`. The texture fixture uploads a deterministic 4x4 RGBA8
  quadrant pattern, composites it at 0.5 opacity over the offscreen target, and
  exercises a rectangular-clipped draw.
- The GLES proof uses the shared 76-byte visual wire geometry and renders a
  deterministic 64x32 clear, rect, rounded rect, two-stop linear gradient, and
  two-stop radial gradient scene, followed by the shared feature/texture
  fixtures. It checks representative pixels, renders twice, and requires
  byte-identical pixels and repeat-identical FNV-1a64 checksums when GLES is
  available.
- The D3D12 proof uses the same shared 76-byte visual wire geometry and renders
  a deterministic 32x32 clear, rect, rounded rect, two-stop linear gradient,
  and two-stop radial gradient scene. Its shared feature pass gate-audits all 16
  backend-neutral fixtures: the five stroke fixtures report
  `gate-rejected-cpu-fallback`, while the five fill fixtures, rectangular
  clip/transform/opacity fixtures, and proof-only texture path render and
  repeat-check when the Windows runtime device is ready. Fresh Windows CI run
  `50534867927` observed `12/12` D3D12 package tests and repeat-identical
  checksums for all 11 accepted shared scenes, matching GLES; local Linux runs
  compile the portable shim and report an explicit loader-missing `SKIP:`.
- D3D12 gates frames carrying platform views or overlays and rejects
  unsupported commands. The accepted subset is clear, axis-aligned rect,
  rounded rect, two-stop gradient brush fills, and the rectangular
  clip/transform/opacity scope stack; brush fills accept only solid or
  two-stop linear/radial payloads, and strokes, `StopsGradient` multi-stop/conic
  brushes, and the remaining commands route to the one-shot CPU companion.
  Public `DrawImage` is rejected; RGBA8
  upload/composite exists only in the internal proof path. The capability
  catalog keeps only Rect, RoundedRect, and Gradient supported,
  Clip/Transform/Opacity partial, Image and the rest gap.
- GLES gates unsupported commands and frames carrying platform views or an
  overlay. Public `DrawImage`, text, paths, shadows, layers, filters, shader effects,
  rounded/path clips, platform-view pixels, and overlays take the one-shot CPU
  fallback. Solid and two-stop linear/radial brush payloads, strokes,
  rectangular clip/transform/opacity are accepted only with their shared
  offscreen pixel fixtures; `StopsGradient` multi-stop/conic brushes are
  rejected by the gate. RGBA8 upload/composite remains proof-only and does not
  implement public image decoding or an atlas/cache lifecycle.
- A probe failure maps to CPU. A successful Vulkan bind pairs the internal GPU
  backend with the pre-bound CPU backend; unsupported commands or a failed
  present activate that CPU fallback once and never retry Vulkan per frame.
- D3D12 and GLES bind a pre-bound CPU companion for the same one-shot recovery path:
  unsupported commands, failed submission, or injected context loss activate
  CPU once with a full repaint. Recovery count is observable, disposal is
  idempotent, and a failed GPU frame never retries D3D12 or GLES on later
  frames.
- Linux CI runs the Vulkan package and `scripts/run-vulkan-smoke.mjs`. Missing
  drivers are an explicit `SKIP`; the smoke does not fabricate a pass.
- Linux CI runs the GLES package, the smoke source, and exactly one proof step
  through `scripts/run-gles-smoke.mjs`. The wrapper writes
  `artifacts/gles-smoke/report.json`, requires repeat pixel/checksum equality
  per legacy and shared feature when GLES is available, records the
  driver/renderer string, per-feature status and checksums, and
  `offscreen-gles-not-physical-desktop-L3` boundary, and prints an explicit
  `SKIP:` when no EGL display/context exists. Mesa llvmpipe offscreen proof is
  legitimate runtime evidence but is not physical-desktop L3 evidence.
- Historical local Linux llvmpipe Vulkan and GLES runs observed
  `llvmpipe (LLVM 20.1.2, 256 bits)` with legacy checksums
  `6107042109939097997` (Vulkan, 460 non-clear pixels) and
  `13094778244054615789` (GLES, 860 non-clear pixels). All 16 shared feature
  checksums (15 visual command fixtures plus `texture_composite`) were
  repeat-identical across both backends and are recorded in
  `tests/parity/matrix.json`; fresh main CI run `50534867927` (Linux job
  `155929363786`, commit `f3d0b75`) observed GLES package `7/7`, a smoke pass
  on Mesa `OpenGL ES 3.2 Mesa 25.2.8-0ubuntu0.24.04.5`, legacy checksum
  `13094778244054615789`, and all 16 features repeat-identical. Linux Vulkan
  package `6/6` passed but its smoke emitted `SKIP` because no usable physical
  device was present (`VkResult -9`). Neither boundary is physical-desktop L3.
- The Vulkan command gate accepts clear, rect/stroke, rounded rect/stroke, and
  solid and two-stop linear/radial brush commands; `StopsGradient` multi-stop
  and conic payloads are rejected to CPU once. The deterministic proof verifies
  clear, rect, rounded rect, and linear-gradient pixels, while the shared
  fixtures prove strokes, nested rectangular clips, clip under transform,
  affine transform, nested opacity, nested opacity under transform, and the
  proof-only RGBA8 texture/composite path. Public `DrawImage`, text, paths,
  shadows, layers, filters, shader effects, rounded/path clips, platform-view
  pixels, and overlays remain CPU-only.
- Windows CI compiles and tests the native Vulkan package through the same
  loader path, but fresh main CI runtime probes skipped because Vulkan/GLES
  loaders were missing and no Windows physical-device proof has been recorded.
- Windows CI compiles and tests the native D3D12 package and runs exactly one
  D3D12 proof step through `scripts/run-d3d12-smoke.mjs`, uploading
  `artifacts/d3d12-smoke/`. The wrapper requires two byte-identical renders and
  equal FNV-1a64 checksums plus per-feature statuses when available, records
  `adapter: "warp"` only for an observed WARP adapter with boundary
  `offscreen-warp-not-physical-desktop-L3`, and prints an explicit `SKIP:` when
  no system loader/compiler/adapter exists. Linux compiles the same package and
  smoke through the portable shim and reports a loader-missing `SKIP:` with its
  observed stage diagnostic.
- Fresh main CI run `50534867927` (Windows job `155929363640` at commit
  `f3d0b75`) observed `12/12` D3D12 package tests and a passing D3D12 WARP run
  on `Microsoft Basic Render Driver`
  (vendor `0x1414`, device `0x008c`), feature level `11.0`. The legacy
  32x32 clear/rect/rounded-rect/two-stop-gradient proof had 436 non-clear
  pixels and repeat renders byte-identical at FNV-1a64 checksum
  `17774717492367158877`; all 11 accepted shared fill/clip/transform/opacity/
  proof-only texture scenes were repeat-identical and matched GLES checksums,
  while the five stroke fixtures reported `gate-rejected-cpu-fallback`. An
  earlier run `50485046515` observed the
  legacy proof only. This is offscreen runtime evidence under boundary
  `offscreen-warp-not-physical-desktop-L3`, not physical-desktop L3,
  hardware-adapter runtime evidence, or native-window presentation;
  unavailable hosts remain explicit `SKIP` with observed stage diagnostics.
- Fresh main CI run `50534867927` observed Android `1024/1024` host tests,
  GLES package `12/12` host-simulated and whitebox `7/7`, NDK compile/link of
  `sun_gles.c` for `arm64-v8a` and `x86_64` against system
  `libEGL`/`libGLESv2`, per-ABI evidence in `artifacts/android/build.json`, and
  the GLES host-simulated smoke under `offscreen-gles-android-host-sim`.
  This is NDK compile/link plus host simulation, not Android runtime or
  physical-device proof.

## Acceptance criteria

- Implement the internal `SunBackend` contract: initialization, capability
  reporting, bind/resize, frame submission, recovery/fallback, and disposal.
- Select the backend once at bind time from host platform, native-surface
  compatibility, and a device probe. Never switch per frame.
- Fall back to `sun_cpu` once when initialization or presentation fails, and
  report `FallbackToCpu` through session recovery.
- Keep the public provider surface unchanged: one `wzzc-dev/moui_sun_renderer`
  provider with id `sun-raster`; the GPU backend is internal.
- Add a smoke and a golden/parity check against the CPU backend on a real GPU
  host, plus a backend-selection test that runs without a physical GPU.
- Keep the Linux/Windows CPU path and host CPU-present regression green.
- Report capability truth honestly; no optimistic rows and no silent
  per-frame retries.
- Add a performance budget before claiming a win.
- Keep GPU jobs opt-in; they must not become default CI without owner-provided
  hardware.

The implementation, selection, fallback, provider-boundary, and offscreen smoke
criteria, including shared backend-neutral fixture/texture proof, GLES/Android
compile/link evidence, and D3D12 Windows WARP evidence for the legacy proof
plus the 11 accepted shared scenes, are represented by the checked-in tests.
Golden/parity comparison against CPU, performance parity, a physical GPU
budget, hardware-adapter D3D12 evidence beyond WARP, Android runtime evidence,
and swapchain/native-window presentation are still open.

## Explicit non-goals

- No D3D12 swapchain, native-window presentation, public image/atlas path, image
  decoder, text atlas, path rasterizer, shadow blur, filter, layer compositor,
  or platform-view/overlay pass in this item. The internal proof-only RGBA8
  upload/composite path is not public image support or a transformed texture
  contract. Public image and the remaining commands route to CPU once; the
  proven pixels are limited to the offscreen legacy visual subset plus the
  shared gate-audited fixtures, and WARP offscreen rendering is not
  physical-desktop L3.
- No Vulkan swapchain, native-window presentation, public image decoder or
  atlas/cache lifecycle, rounded/path clips, or text atlas pass in this item.
  The shared RGBA8 upload/composite proof is internal-only. Those public
  commands route to CPU once.
- No GLES swapchain/native-window presentation, public image decoder or
  atlas/cache lifecycle, rounded/path clips, text atlas, path rasterizer,
  shadow blur, filter, layer compositor, or platform-view/overlay pass in this
  item. The proof-only RGBA8 upload/composite path is not public image support;
  remaining public commands route to CPU once, and proven pixels are limited to
  the offscreen legacy visual subset plus the shared fixtures.
- No physical-desktop L3 proof from llvmpipe offscreen rendering and no physical
  Android device proof from NDK compile/link or host simulation.
- No new public MoUI provider.
- No removal or regression of the CPU fallback.
