# Backlog: Linux and Windows GPU backends

Status: partially implemented. The backend-selection axis, the internal D3D12
and GLES backends, and offscreen visual proofs for Vulkan, GLES, and D3D12 are
checked in. Native swapchain presentation and the Vulkan/GLES/D3D12
texture/composite passes remain.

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
  Linux and macOS link `sun_d3d12_unavailable.c`, a typed loader-missing shim.
- `moui_sun_renderer/gles` is a native-only internal package with typed probe
  status (`Ready`, `LoaderMissing`, `NoDisplay`, `NoDevice`, `Unsupported`,
  `InitFailed`), EGL display/config/context lifecycle, and a GLES2/GLES3
  offscreen RGBA8 PBuffer framebuffer read back through `glReadPixels`. Linux
  resolves `libEGL` and `libGLESv2` with `dlopen`/`dlsym`; Android links the
  NDK system libraries; macOS and Windows link a portable typed-failure shim.
- The GLES proof uses the shared 76-byte visual wire geometry and renders a
  deterministic 64x32 clear, rect, rounded rect, two-stop linear gradient, and
  two-stop radial gradient scene. It checks representative pixels, renders
  twice, and requires byte-identical pixels and FNV-1a64 checksums when GLES is
  available.
- The D3D12 proof uses the same shared 76-byte visual wire geometry and renders
  a deterministic 32x32 clear, rect, rounded rect, two-stop linear gradient,
  and two-stop radial gradient scene. It checks representative pixels, renders
  twice, and requires byte-identical pixels and FNV-1a64 checksums when D3D12
  is available.
- D3D12 gates frames carrying platform views or overlays and rejects
  unsupported commands. The accepted subset is clear, axis-aligned rect,
  rounded rect, two-stop gradient brush fills, and the rectangular
  clip/transform/opacity scope stack; strokes and the remaining commands route
  to the one-shot CPU companion. The capability catalog keeps only Rect,
  RoundedRect, and Gradient supported, Clip/Transform/Opacity partial, and the
  rest gap.
- GLES gates unsupported commands and frames carrying platform views or an
  overlay. Text, images, paths, shadows, layers, filters, shader effects,
  rounded/path clips, platform-view pixels, and overlays take the one-shot CPU
  fallback. Strokes, rectangular clip/transform/opacity are accepted by the
  gate but still lack dedicated GLES pixel evidence.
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
  when GLES is available, records the driver/renderer string and
  `offscreen-gles-not-physical-desktop-L3` boundary, and prints an explicit
  `SKIP:` when no EGL display/context exists. Mesa llvmpipe offscreen proof is
  legitimate runtime evidence but is not physical-desktop L3 evidence.
- The Vulkan command gate accepts clear, rect/stroke, rounded rect/stroke, and
  two-stop linear/radial brush commands. The deterministic proof verifies
  clear, rect, rounded rect, and gradient pixels; strokes, clip, transform, and
  opacity still need dedicated pixel evidence. Text, images, paths, shadows,
  layers, filters, shader effects, rounded/path clips, platform-view pixels,
  and overlays remain CPU-only.
- Windows CI compiles and tests the native Vulkan package through the same
  loader path, but no Windows physical-device proof has been recorded yet.
- Windows CI compiles and tests the native D3D12 package and runs exactly one
  D3D12 proof step through `scripts/run-d3d12-smoke.mjs`, uploading
  `artifacts/d3d12-smoke/`. The wrapper requires two byte-identical renders and
  equal FNV-1a64 checksums when available, records `adapter: "warp"` only for
  an observed WARP adapter with boundary
  `offscreen-warp-not-physical-desktop-L3`, and prints an explicit `SKIP:` when
  no system loader/compiler/adapter exists. Linux compiles the same package and
  smoke through the portable shim and reports a loader-missing `SKIP:`.
- Windows CI run `50485046515` (job `155775242152` at commit `3e308bf`)
  observed a passing D3D12 WARP proof on `Microsoft Basic Render Driver`
  (vendor `0x1414`, device `0x008c`), feature level `11.0`, for the 32x32
  clear/rect/rounded-rect/two-stop-gradient scene: 436 non-clear pixels and
  repeat renders byte-identical at FNV-1a64 checksum `17774717492367158877`.
  This is offscreen runtime evidence under boundary
  `offscreen-warp-not-physical-desktop-L3`, not physical-desktop L3 or
  native-window presentation; unavailable hosts remain explicit `SKIP`.
- Android CI compiles and links `sun_gles.c` with NDK clang for `arm64-v8a` and
  `x86_64` against system `libEGL`/`libGLESv2`, records per-ABI compile/link
  evidence in `artifacts/android/build.json`, and runs the GLES host-simulated
  smoke on the Linux runner with the `offscreen-gles-android-host-sim` boundary.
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
criteria, including GLES/Android compile/link evidence and D3D12 Windows
evidence, are represented by the checked-in tests. Golden/parity comparison
against CPU, performance parity, a physical GPU budget, physical Windows GPU
evidence beyond an offscreen WARP/CI run, Android runtime evidence, and
swapchain/native-window presentation are still open.

## Explicit non-goals

- No D3D12 swapchain, native-window presentation, texture/atlas, image decoder,
  text atlas, path rasterizer, shadow blur, filter, layer compositor, or
  platform-view/overlay pass in this item. Those commands route to CPU once;
  the proven pixels are limited to the offscreen clear/rect/rounded/two-stop
  gradient subset, and WARP offscreen rendering is not physical-desktop L3.
- No Vulkan swapchain, native-window presentation, texture atlas, image decoder,
  or text atlas pass in this item. Those commands route to CPU once.
- No GLES swapchain/native-window presentation, texture/atlas pass, text atlas,
  image decoder, path rasterizer, shadow blur, filter, layer compositor, or
  platform-view/overlay pass in this item. Those commands route to CPU once; the
  proven pixels are limited to the offscreen rect/rounded/two-stop-gradient
  subset.
- No physical-desktop L3 proof from llvmpipe offscreen rendering and no physical
  Android device proof from NDK compile/link or host simulation.
- No new public MoUI provider.
- No removal or regression of the CPU fallback.
