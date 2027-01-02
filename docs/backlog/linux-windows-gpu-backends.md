# Backlog: Linux and Windows GPU backends

Status: partially implemented. The backend-selection axis, the internal D3D12
and GLES backends, offscreen visual proofs for Vulkan, GLES, and D3D12, and a
shared backend-neutral proof contract covering strokes, rectangular clip,
affine transform, rigid rotation/skew/non-uniform-scale FillRect geometry,
nested opacity, and proof-only RGBA8 texture upload/composite
are checked in; historical merged-main CI run `50534867927` observed repeat-identical
checksums for the 11 accepted shared D3D12 scenes on Windows, and PR CI run
`53075719699` (Windows job `164353507489`, head `60653ca`) observed all 19 shared
D3D12 fixtures on that tree repeat-identically on WARP, including the five
shared stroke fixtures, whose checksums and non-clear counts exactly match the
recorded Vulkan and GLES values. The current 20-fixture shared contract adds
`affine_rotation_skew_rect`; local 2027-01-02 llvmpipe Vulkan and GLES runs
observed all 20 shared fixtures repeat-identically with 456 non-clear pixels and
FNV-1a64 `9167687498005020349` for the new fixture, while D3D12 gate-accepts it
and Windows runtime observation remains pending. A backend-neutral
native-window presentation contract (`GpuPresentationTarget` / `GpuPresenter`,
deterministic report validator, and one-shot CPU fallback) plus internal
virtual-window swapchain routes for Vulkan/X11, GLES/EGL X11, and D3D12
hidden-HWND WARP are checked in. Historical pre-rebase PR #37 CI run
`50657952269` (Linux job `156314066959`, Windows job `156314066876`, code
commit `0c82cbd`, old base `c576cfb`) observed the routes, but that run predates
PR #37's rebase and is not evidence for the final tree; final PR #37 evidence is
rebased head `915d744` CI run `50794680033` and merge commit `af2812d` with
merged-main CI run `50950272739`. Those
proofs use boundaries `xvfb-llvmpipe-virtual-window-not-physical-desktop-L3`
and `hidden-hwnd-warp-not-physical-desktop-L3`. Bounded one- or two-image
public `DrawImage` frames are implemented on Vulkan, GLES, and D3D12 and
locally proved on Vulkan/GLES llvmpipe; PR CI run `52866660871` (Windows job
`163661522973`, artifact `18289495653`) observed both shared image fixtures
repeat-identically on Windows WARP, and the bounded one-image affine-transformed
public image fixture `draw_image_transform` is proved on llvmpipe Vulkan and
GLES and was observed as a D3D12-local bounded affine fixture on WARP in PR CI
run `53134774232` (Windows job `164539053064`, artifact `18400595009`) with
512 non-clear pixels, FNV-1a64 checksum `17444585789374368037`, and counters
`1/1/5`, with `transformedTextureDraws` false; this proves only the bounded
D3D12-local fixture. Atlas/cache lifecycle, async delivery,
broader transformed texture draws, multi-image transformed frames, images beyond two,
rounded/path clips, D3D12 stroke coverage beyond the five shared fixtures and
multi-stop/conic stroke brushes, physical-desktop
L3, real-display resize timing, hardware-adapter D3D12 evidence, and remaining
public GPU command families remain open; GPU remains partial. The overall
conclusion of run `53075719699` was `failure` because its Android emulator job
failed presentation, not because of a D3D12 regression, and that Android failure
is recorded honestly rather than as a pass or SKIP-as-pass.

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
  fails. An internal hidden-HWND DXGI swapchain route is implemented and proven
  on WARP in virtual CI; hardware-adapter and physical-desktop behavior remain
  open.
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
  target read back through a GPU buffer. It resolves `d3d12.dll`, `dxgi.dll`,
  and `d3dcompiler_47.dll` at runtime, compiles HLSL through the system
  `D3DCompile`, and links only the system import libraries `d3d12.lib`,
  `dxgi.lib`, `user32.lib`, and `kernel32.lib`; `d3dcompiler_47.lib` is not
  linked because the Windows runner lacks it. It obtains WARP explicitly
  through `IDXGIFactory4::EnumWarpAdapter` instead of mislabeling a default
  adapter.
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
  and D3D12 proof entry points. It defines 20 shared fixtures: 16 visual
  command fixtures
  (`fill_rect`, `fill_rounded_rect`, solid/linear/radial rounded fill brushes,
  `stroke_rect`, `stroke_rounded_rect`, solid/linear/radial rounded brush
  strokes, `rect_clip`, `clip_under_transform`, `affine_transform`,
  `affine_rotation_skew_rect`, `opacity_nested`, and
  `nested_opacity_transform`), `shadow`, `draw_image_stretch`,
  `draw_image_two_stretch`, and `texture_composite`, plus the bounded
  affine-transformed public image fixture `draw_image_transform`. The first 20
  are shared smoke fixtures; Vulkan and GLES wire `draw_image_transform`, and
  D3D12 has a D3D12-local bounded affine observation of it on WARP.
  The 64x64 `affine_rotation_skew_rect` fixture proves axis-aligned `FillRect`
  geometry under rigid 3-4-5 rotation, skew, and non-uniform scale plus a popped
  untransformed restore; its 11 exact-coordinate probes distinguish the affine
  quads from an axis-aligned bounding box, an untransformed rect, and a uniform
  2x scale. Local 2027-01-02 llvmpipe Vulkan and GLES runs observed 456
  non-clear pixels, repeat-identical FNV-1a64 `9167687498005020349`, and all 11
  probes passing on both software adapters. Length-valued rounded-rect/stroke/
  shadow semantics under rotated/skewed/non-uniform transforms remain unproven.
  The single-image fixture decodes the four-quadrant PNG into one texture and
  proves 256 non-clear pixels and repeat-identical FNV-1a64 checksum
  `10335227934734836773`. The bounded two-image fixture decodes two distinct
  PNG sources, draws them at overlapping bounds through independent slots 0
  and 1 with clip and half-opacity probes, and proves 384 non-clear pixels,
  counters `2/2/6`, and repeat-identical checksum `2217747097984697381`. The
  transformed fixture maps a 4x4 four-quadrant RGBA8 source through local
  `(x, y)` to destination `(48 - 2*y, 8 + x)` for the local `(8, 8, 16x16)`
  quad and probes red `(28,18)`, green `(28,26)`, blue `(12,18)`, yellow
  `(12,26)`, and clear `(40,18)`; fresh 2027-01-01 llvmpipe Vulkan and GLES
  runs observed 512 non-clear pixels, counters `1/1/5`, and repeat-identical
  FNV-1a64 checksum `17444585789374368037`. The
  texture fixture uploads a deterministic 4x4 RGBA8 quadrant pattern,
  composites it at 0.5 opacity over the offscreen target, and exercises a
  rectangular-clipped draw.
- `moui_sun_renderer/gpu_presentation` defines the backend-neutral
  `GpuPresentationTarget`/`GpuPresenter` seam, native-window or host-surface
  descriptors, logical size and scale, acquire/render/present/readback/resize/
  dispose ordering, typed loader/ICD/surface/swapchain/present/timeout/resize
  errors, driver/adapter/version metadata, deterministic JSON report
  serialization, and boundary labels. `GpuPresentationController` activates a
  pre-bound CPU companion exactly once on initialization or presentation
  failure, forces a full repaint, and never retries the GPU backend per frame.
- The internal Vulkan presentation route creates win32 or XCB/X11
  `VkSurfaceKHR`/`VkSwapchainKHR` objects on top of the unchanged offscreen
  backend, renders the proven clear/rect/rounded/gradient subset into swapchain
  images, synchronizes queue present, reads back before/after, and rebuilds on
  resize. `sun_vulkan_unavailable.c` remains the portable typed-failure shim.
- The internal GLES presentation route selects an X11 EGL display/config,
  calls `eglCreateWindowSurface`, `eglMakeCurrent`, renders the proven subset,
  calls `eglSwapBuffers`, reads back with `glReadPixels`, and rebuilds on
  resize. The surfaceless PBuffer offscreen path and `sun_gles_unavailable.c`
  shim remain unchanged.
- The internal D3D12 presentation route creates a hidden Win32 HWND and DXGI
  swapchain through `CreateSwapChainForHwnd` on WARP, uses descriptor heaps,
  root/simple PSO, clear/rect/rounded/gradient command lowering, fence-synced
  `Present`, swapchain-buffer readback verification, and resize rebuild.
  `sun_d3d12_unavailable.c` remains the portable typed-failure shim.
- The GLES proof uses the shared 76-byte visual wire geometry and renders a
  deterministic 64x32 clear, rect, rounded rect, two-stop linear gradient, and
  two-stop radial gradient scene, followed by the shared feature/texture
  fixtures. It checks representative pixels, renders twice, and requires
  byte-identical pixels and repeat-identical FNV-1a64 checksums when GLES is
  available.
- The D3D12 proof uses the same shared 76-byte visual wire geometry and renders
  a deterministic 32x32 clear, rect, rounded rect, two-stop linear gradient,
  and two-stop radial gradient scene. Its shared feature pass gate-audits all 20
  backend-neutral shared fixtures, including the five stroke fixtures accepted
  through the existing mode-1 visual wire geometry and the new
  `affine_rotation_skew_rect` fixture with its 11 probes. PR CI run `53075719699`
  (Windows job `164353507489`, head `60653ca`) observed all 19 fixtures `passed`
  and repeat-identical on WARP under boundary
  `offscreen-warp-not-physical-desktop-L3`; the five stroke results were
  `stroke_rect` 816 non-clear pixels/FNV-1a64 `2479298538802297477`,
  `stroke_rounded_rect` 664/`17467140342602808685`,
  `stroke_rounded_rect_brush_solid` 832/`9000933066968507829`,
  `stroke_rounded_rect_brush_linear` 832/`587507862511133733`, and
  `stroke_rounded_rect_brush_radial` 520/`60727741960030949`, each with four
  representative pixel probes and byte-identical repeat frames. Historical
  merged-main CI run `50534867927` observed `12/12` D3D12 package tests and
  repeat-identical checksums for all 11 accepted shared scenes, matching GLES;
  local Linux runs compile the portable shim and report an explicit
  loader-missing `SKIP:` with boundary `offscreen-d3d12-not-run-on-host`, so the
  local D3D12 runtime is unobserved.
  The current D3D12 smoke also runs the D3D12-local 64x64
  `draw_image_transform` fixture. It draws the existing quadrant PNG
  through public `DrawImage` under a non-identity affine `PushTransform`,
  checks five red/green/blue/yellow/clear probes, and was observed
  repeat-identically on WARP in PR CI run `53134774232` (Windows job
  `164539053064`, artifact `18400595009`): 512 non-clear pixels, FNV-1a64
  checksum `17444585789374368037`, counters `1/1/5`. This is bounded
  one-image affine evidence only, not general transformed-texture parity. The
  current D3D12 gate accepts `affine_rotation_skew_rect`, and its smoke requires
  two repeat renders, all 11 probes, matching checksums, and probe counters when
  an adapter exists; Windows runtime observation of that fixture remains
  pending, and this Linux host emits `SKIP: D3D12 loader or shader compiler
  missing: D3D12 loader missing (portable shim)` with boundary
  `offscreen-d3d12-not-run-on-host`.
- D3D12 gates frames carrying platform views or overlays and rejects
  unsupported commands. The accepted subset is clear, axis-aligned
  `FillRect`/`StrokeRect`, rounded-rect `FillRoundedRect`/`StrokeRoundedRect`,
  brush fills and strokes with solid or two-stop linear/radial payloads,
  `DrawShadow`, bounded one- or two-image public `DrawImage` frames, and the
  rectangular clip/transform/opacity scope stack. `StrokeRect`,
  `StrokeRoundedRect`, and `StrokeRoundedRectBrush` with solid or two-stop
  linear/radial brushes are accepted exactly; `StopsGradient` multi-stop/conic
  brush payloads (including stroke brushes), images beyond two,
  duplicate/identical or missing/undecodable sources, text beyond the bounded
  single run on one atlas page, paths, layers, retained layers, filters, shader
  effects, rounded/path clips, malformed wire records, platform views, overlays,
  and the remaining commands route to the one-shot CPU companion. PR CI run
  `53075719699` observed all 19 shared fixtures repeat-identically on WARP with
  matching recorded Vulkan/GLES checksums for the five stroke fixtures. The
  shared `draw_image_stretch` fixture was observed repeat-identically on WARP
  in Windows CI run `52182382860`, job `161362664626`; PR CI run `52866660871`
  (Windows job `163661522973`, artifact `18289495653`) observed both image
  fixtures repeat-identically on WARP with matching Linux Vulkan/GLES
  checksums and counters. The D3D12-local `draw_image_transform` fixture
  was observed repeat-identically on WARP in PR CI run `53134774232`
  (Windows job `164539053064`, artifact `18400595009`) with 512 non-clear
  pixels, checksum `17444585789374368037`, and counters `1/1/5`; this
  bounded affine image fixture does not set `transformedTextureDraws`.
  RGBA8 upload/composite also remains available in the internal proof path.
  The current D3D12 gate also accepts `affine_rotation_skew_rect`, a bounded
  axis-aligned FillRect geometry fixture; PR CI run `53075719699` observed the
  earlier 19-fixture set, so Windows runtime observation of the new affine
  fixture remains pending rather than claimed.
  The capability catalog keeps only Rect, RoundedRect, and Gradient supported,
  Clip/Transform/Opacity/Image/Text/Shadow partial, and the rest gap.
- GLES gates unsupported commands and frames carrying platform views or an
  overlay. Bounded one- or two-image public `DrawImage` frames are accepted
  with independent native textures; the single-image legacy path remains
  byte-identical, and both image fixtures pass repeat-identically on local
  llvmpipe. Images beyond two, duplicate/identical or missing/undecodable
  sources, malformed wire records, text, paths, shadows, layers, filters,
  shader effects, rounded/path clips, platform-view pixels, and overlays take
  the one-shot CPU fallback. Solid and two-stop linear/radial brush payloads,
  strokes, rectangular clip/transform/opacity are accepted only with their
  shared offscreen pixel fixtures; `StopsGradient` multi-stop/conic brushes are
  rejected by the gate. The internal `texture_composite` path remains
  available separately; there is no atlas/cache lifecycle, async delivery,
  broader transformed texture draws, multi-image transformed frames, or full
  image parity.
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
- Linux CI installs Mesa's Vulkan ICD and system loader/facilities through
  `scripts/set_linux_deps.sh`, starts or reuses Xvfb (`:99`, screen
  `320x240x24`), and runs `node scripts/run-gpu-presentation-linux.mjs
  --backend vulkan` and `--backend gles` twice. The runner has no separate ICD
  preflight: it sets `DISPLAY`, `VK_DRIVER_FILES`/`VK_ICD_FILENAMES` to
  `/usr/share/vulkan/icd.d/lvp_icd.json`, `EGL_PLATFORM=x11`, and
  `LIBGL_ALWAYS_SOFTWARE=1`, then maps backend loader/ICD/surface skips to an
  explicit `SKIP:`; missing ICD/EGL/display or Xvfb is never reported as a
  pass.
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
  `tests/parity/matrix.json`; historical merged-main CI run `50534867927` (Linux job
  `155929363786`, commit `f3d0b75`) observed GLES package `7/7`, a smoke pass
  on Mesa `OpenGL ES 3.2 Mesa 25.2.8-0ubuntu0.24.04.5`, legacy checksum
  `13094778244054615789`, and all 16 features repeat-identical. Linux Vulkan
  package `6/6` passed but its smoke emitted `SKIP` because no usable physical
  device was present (`VkResult -9`). Neither boundary is physical-desktop L3.
- On 2027-01-01, fresh local llvmpipe reruns under
  `offscreen-vulkan-proof-not-physical-desktop-L3` and
  `offscreen-gles-not-physical-desktop-L3` observed 21 Vulkan features (19
  shared plus `push_filter_blur` and `draw_image_transform`) and 20 GLES
  features (19 shared plus `draw_image_transform`), all repeat-identical.
  Both backends reported bounded image fixtures
  `draw_image_stretch` (256 non-clear pixels, FNV-1a64
  `10335227934734836773`, counters `1/1/5`) and `draw_image_two_stretch` (384
  non-clear pixels, FNV-1a64 `2217747097984697381`, counters `2/2/6`), plus
  `draw_image_transform` (512 non-clear pixels, FNV-1a64
  `17444585789374368037`, counters `1/1/5`), with matching checksums across
  Vulkan and GLES. Fresh wrapper reports repeated byte-identically with
  SHA-256 `4c2a66cbdf251f40dafdf253a70581f71b6ff9ce65087e14eaec7784cd1276d3`
  for Vulkan and
  `48de7138dee4692ac177475a55f32d7a20b57a13cc3b135a7f5590f588a6fb1e`
  for GLES. The Linux D3D12 portable shim
  emitted `SKIP: D3D12 loader or shader compiler missing: D3D12 loader missing
  (portable shim)` with boundary `offscreen-d3d12-not-run-on-host`; PR CI run
  `52866660871` (Windows job `163661522973`, artifact `18289495653`) separately
  observed both image fixtures repeat-identically on Windows WARP.
- On 2027-01-02, fresh local llvmpipe reruns on the same host and boundaries
  observed 22 Vulkan features (20 shared plus `push_filter_blur` and
  `draw_image_transform`) and 21 GLES features (20 shared plus
  `draw_image_transform`), all repeat-identical. `affine_rotation_skew_rect`
  passed all 11 probes with 456 non-clear pixels and FNV-1a64
  `9167687498005020349` on both software adapters, matching across the two
  simultaneous observations; the legacy proof and existing feature checksums
  remained unchanged. Length-valued rounded-rect/stroke/shadow semantics under
  rotated/skewed/non-uniform transforms, layer/filter/path interactions, CPU
  parity, D3D12 Windows runtime observation of this fixture, physical-desktop
  L3, and hardware GPU evidence remain unproven.
- The Vulkan command gate accepts clear, rect/stroke, rounded rect/stroke, and
  solid and two-stop linear/radial brush commands; `StopsGradient` multi-stop
  and conic payloads are rejected to CPU once. The deterministic proof verifies
  clear, rect, rounded rect, and linear-gradient pixels, while the shared
  fixtures prove strokes, nested rectangular clips, clip under transform,
  affine transform, rigid rotation/skew/non-uniform-scale rectangle geometry and
  popped restore, nested opacity, nested opacity under transform, bounded
  one- and two-image public `DrawImage` frames, the bounded affine-transformed
  one-image `draw_image_transform` fixture, and the proof-only RGBA8
  texture/composite path. Length-valued rounded-rect/stroke/shadow geometry
  under rotated/skewed/non-uniform transforms and layer/filter/path interactions
  remain unproven. Broader transformed texture draws, multi-image
  transformed frames, images beyond two, duplicate/identical or
  missing/undecodable sources, malformed wire records, text, paths, layers,
  non-blur filters, shader effects, rounded/path clips, platform-view pixels,
  and overlays remain CPU-only.
- Windows CI compiles and tests the native Vulkan package through the same
  loader path. Historical pre-rebase PR #37 CI run `50657952269` at code
  commit `0c82cbd` observed
  `SKIP: MoUI Vulkan whitebox skipped: Vulkan loader missing`,
  `SKIP: MoUI Vulkan proof skipped: Vulkan loader not found`,
  `SKIP: MoUI Vulkan whitebox shared proof skipped: Vulkan loader not found`,
  `SKIP: MoUI Vulkan hybrid test skipped: Vulkan loader not found`, and
  `SKIP: MoUI Vulkan hybrid conic test skipped: Vulkan loader not found`; no
  Windows runtime Vulkan physical-device proof has been recorded. The Windows
  GLES shim emitted
  `SKIP: MoUI GLES whitebox skipped: GLES loader missing: system EGL/GLES backend is not compiled for this host`,
  `SKIP: MoUI GLES proof skipped: GLES loader not found`,
  `SKIP: MoUI GLES whitebox shared proof skipped: GLES loader not found`, and
  `SKIP: MoUI GLES hybrid test skipped: GLES loader not found`. That run predates
  PR #37's rebase; final PR #37 evidence is rebased head `915d744` CI run
  `50794680033` and merged-main CI run `50950272739`.
- Windows CI compiles and tests the native D3D12 package and runs exactly one
  D3D12 proof step through `scripts/run-d3d12-smoke.mjs`, uploading
  `artifacts/d3d12-smoke/`. The wrapper requires two byte-identical renders and
  equal FNV-1a64 checksums plus per-feature statuses when available, records
  `adapter: "warp"` only for an observed WARP adapter with boundary
  `offscreen-warp-not-physical-desktop-L3`, and prints an explicit `SKIP:` when
  no system loader/compiler/adapter exists. Linux compiles the same package and
  smoke through the portable shim and reports a loader-missing `SKIP:` with its
  observed stage diagnostic.
- Windows CI runs `node scripts/run-gpu-presentation-windows.mjs` twice on a
  hidden Win32 HWND. The runner accepts `passed` only on Windows with boundary
  `hidden-hwnd-warp-not-physical-desktop-L3`; `skipped` requires
  `loader-missing:` or `surface-unavailable:`, and an unavailable WARP
  swapchain produces compile-only route evidence with
  `compile-only-no-runtime-evidence` and an explicit
  `SKIP: swapchain-unsupported: ...` rather than a runtime observation.
- Current-tree PR CI run `53075719699` (head `60653ca`, Windows job
  `164353507489`, steps 32 `Run D3D12 proof smoke` and 34 `Upload Windows
  behavior evidence` succeeded; artifact `moui-sun-windows-behavior-evidence`
  id `18375187807`, 17004 bytes, created `2027-01-01T02:30:53Z`) observed
  26/26 D3D12 package tests and 2/2 D3D12 smoke tests. Its report recorded
  adapter `warp`, device `Microsoft Basic Render Driver` (vendor `0x1414`,
  device `0x008c`, feature level `11.0`) under boundary
  `offscreen-warp-not-physical-desktop-L3`: legacy proof 436 non-clear pixels
  and repeat-identical FNV-1a64 `17774717492367158877`; all 19 shared fixtures
  `passed` with repeat-identical checksums, including the five stroke fixtures
  whose checksums and non-clear counts exactly match the recorded Vulkan/GLES
  shared fixture values. The PR run's overall conclusion was `failure` because
  Android job `164353507503` step 20 failed after booting software-TCG in 474s
  and reaching PackageManager ready: `native ANativeWindow presentation
  returned status 4`, presented/PixelCopy checksums were `0` versus expected
  `2412021406753178770`, readback dimensions were `0x0` versus `96x64`, and
  boundary was `android-emulator-software-tcg-not-physical-device-L3`. This is
  an honest Android runtime failure, not a pass or SKIP-as-pass.
- Historical merged-main CI run `50534867927` (Windows job `155929363640` at commit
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
  `offscreen-warp-not-physical-desktop-L3`; that offscreen run does not prove
  physical-desktop L3, hardware-adapter runtime evidence, or native-window
  presentation. Unavailable hosts remain explicit `SKIP` with stage
  diagnostics.
- Historical pre-rebase PR #37 CI run `50657952269` (Linux job `156314066959`, code
  commit `0c82cbd`, old base `c576cfb`) passed
  `moui_sun_renderer/gpu_presentation` `11/11`, the report validator `8/8`,
  Vulkan package `13/13`, GLES package `11/11`, and both X11 presentation
  proofs; the same job re-observed the Vulkan offscreen smoke pass on
  `llvmpipe (LLVM 20.1.2, 256 bits)` with legacy checksum
  `6107042109939097997` and all 16 features repeat-identical, plus the GLES
  offscreen smoke pass with legacy checksum `13094778244054615789` and all 16
  features repeat-identical. Vulkan reported `llvmpipe (LLVM 20.1.2, 256
  bits)`, driver
  `104865800`, API `Vulkan 1.4.318`, window `x11-window`, format
  `bgra8-unorm-swizzle-rgba8`, 4 frames, readback/repeat checksum
  `6107042109939097997`, resize `40x24` checksum `16119681303077079437`,
  and repeat-identical reports. GLES reported Mesa `llvmpipe`, driver
  `OpenGL ES 3.2 Mesa 25.2.8-0ubuntu0.24.04.5`, API `GLES 2.0 / EGL 1.5`,
  window `x11-egl-window`, format `egl-window-rgba8`, the same frame/checksum/
  resize values, and repeat-identical reports. Both use boundary
  `xvfb-llvmpipe-virtual-window-not-physical-desktop-L3` and report zero
  fallback events; they are virtual behavior evidence, not physical-desktop L3
  or physical GPU hardware evidence. The run predates PR #37's rebase and is
  not evidence for the final tree; final PR #37 evidence is rebased head
  `915d744` CI run `50794680033` and merged-main CI run `50950272739`.
- Historical pre-rebase PR #37 CI run `50657952269` Windows job `156314066876`
  passed D3D12 package tests
  `16/16`, D3D12 smoke `2/2`, and the hidden-HWND WARP presentation proof
  `3/3` twice; the offscreen WARP smoke re-observed legacy checksum
  `17774717492367158877`, all 11 accepted shared scenes repeat-identical
  matching GLES, and five strokes `gate-rejected-cpu-fallback`. The observed
  presentation run reported
  adapter `Microsoft Basic Render Driver` (vendor `0x1414`, device `0x008c`),
  feature level `11_0`, driver `warp`, window `hidden-win32-hwnd`, format
  `dxgi-bgra8-unorm`, 4 frames, readback/repeat checksum
  `6107042109939097997`, resize `40x24` checksum `16119681303077079437`,
  and zero fallback events under boundary
  `hidden-hwnd-warp-not-physical-desktop-L3`. That run predates PR #37's
  rebase; final PR #37 evidence is rebased head `915d744` CI run `50794680033`
  and merged-main CI run `50950272739`. A Linux host running the Windows
  runner exits with explicit `SKIP: surface-unavailable: D3D12 hidden Win32
  HWND is unavailable on this host (portable shim)` and boundary
  `unavailable-no-runtime-evidence`.
- Historical pre-rebase PR #37 CI run `50657952269` Windows job `156314066876`
  observed Vulkan package
  `13/13` and GLES shim `11/11`, but emitted only explicit loader `SKIP:`
  lines for those portable runtime probes (listed above), with no Windows
  Vulkan/GLES runtime device evidence.
- Historical merged-main CI run `50534867927` observed Android `1024/1024` host tests,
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

The implementation, selection, fallback, provider-boundary, offscreen smoke,
and native-window presentation criteria are represented by the checked-in
tests, including the 20-fixture shared proof (16 visual fixtures, `shadow`,
bounded one- and two-image public `DrawImage`, and internal texture/composite),
plus the Vulkan/GLES bounded affine-transformed image proof,
GLES/Android compile/link evidence, D3D12 Windows WARP offscreen
evidence for the legacy proof plus all 19 shared fixtures observed in PR CI run
`53075719699` on that run's tree (including the five shared stroke fixtures),
while the current D3D12 gate accepts the new 20th
`affine_rotation_skew_rect` fixture with Windows runtime observation pending,
historical 11 accepted shared scenes, and virtual-window presentation proofs
for Vulkan/X11, GLES/EGL X11, and D3D12 hidden HWND. The bounded 1-2 image
subset is implemented on Vulkan, GLES, and D3D12 and locally proved on
llvmpipe Vulkan/GLES; both image fixtures were also observed repeat-identically
on Windows WARP in PR CI run `52866660871` (Windows job `163661522973`,
artifact `18289495653`). The bounded one-image affine-transformed fixture
`draw_image_transform` is proved on Vulkan and GLES and was also observed as a
D3D12-local bounded affine fixture on WARP in PR CI run `53134774232` (Windows
job `164539053064`, artifact `18400595009`) with 512 non-clear pixels,
checksum `17444585789374368037`, counters `1/1/5`, and
`transformedTextureDraws: false`.
Golden/parity comparison against CPU, performance parity, a physical GPU
budget, physical-desktop L3, real-display resize/present timing,
hardware-adapter D3D12 evidence beyond WARP, Android runtime evidence, macOS
Metal swapchain changes, atlas/cache lifecycle, async delivery, broader
transformed texture draws, multi-image transformed frames, images beyond two, full image parity, and remaining command
families remain open.

## Explicit non-goals

- No physical-desktop L3, physical-GPU hardware, or hardware-adapter swapchain
  claim in this item. The D3D12 hidden-HWND WARP and Vulkan/GLES Xvfb proof
  routes are virtual/headless behavior evidence only. The bounded public
  `DrawImage` proof is limited to one or two distinct decoded RGBA8 images in
  the existing visual subset plus the bounded one-image affine-transformed
  fixture proved on Vulkan and GLES and the bounded D3D12-local affine fixture
  observed on WARP; no atlas/cache lifecycle, async delivery,
  broader transformed texture draws, multi-image transformed frames, full image parity, text atlas, path
  rasterizer, non-blur filter, layer compositor, or platform-view/overlay
  pass is claimed. Images beyond two and remaining public commands route to
  CPU once.
- No Vulkan atlas/cache lifecycle, async image delivery, broader transformed
  texture draws beyond `draw_image_transform`, multi-image transformed frames,
  images beyond two, rounded/path clips, text atlas, or
  physical-desktop swapchain claim. The X11 swapchain route proves the
  existing clear/rect/rounded/gradient subset under Xvfb; bounded one-/two-image
  `DrawImage` is locally proved offscreen and shared RGBA8 upload/composite
  remains internal-only.
- No GLES atlas/cache lifecycle, async image delivery, broader transformed
  texture draws beyond `draw_image_transform`, multi-image transformed frames,
  images beyond two, rounded/path clips, text atlas, path rasterizer,
  non-blur filter, layer compositor, or platform-view/overlay pass. The X11
  EGL window-surface proof covers the
  existing visual subset under Xvfb; remaining public commands route to CPU.
- No physical-desktop L3 proof from llvmpipe offscreen rendering and no physical
  Android device proof from NDK compile/link or host simulation.
- No new public MoUI provider.
- No removal or regression of the CPU fallback.
