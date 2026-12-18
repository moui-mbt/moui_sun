# Backlog: Linux and Windows GPU backends

Status: partially implemented. The backend-selection axis and a first
Linux/Windows offscreen Vulkan visual proof are checked in. D3D12, GLES, native
swapchain presentation, and the Vulkan texture/composite passes remain.

Sun keeps the existing CPU/softbuffer path on Linux and Windows. Production
presentation comes from the MoUI host's `HostSurface.cpu_present` /
`PresentTarget`; the standalone Sun Win32 presenter and the macOS presenter in
`moui_sun/softbuffer/native_renderer.c` are only host-smoke helpers, and the
standalone Linux helper is a no-op.

## Candidate backends

- Linux: Vulkan is the first candidate. It gives explicit device/queue
  selection, native surface integration, and a path to GPU text/image textures
  without introducing a second renderer-provider identity.
- Windows: D3D12 is the first candidate. It matches the host HWND/composition
  surface, supports explicit resource lifetime, and keeps the CPU fallback
  available when device creation or presentation fails.

The choice is provisional until an owner validates it against the available CI
hardware and the existing MoUI native-surface capability.

## Current implementation

- `SunBackendFacts` now carries `host_os`, native-surface presence, Metal and
  Vulkan probes, a missing-loader marker, and reserved D3D12/GLES probe facts.
- Selection order is Metal (macOS, native surface, successful probe), Vulkan
  (Linux/Windows, successful probe), then CPU with a typed fallback reason.
- `moui_sun_renderer/vulkan` loads the system Vulkan loader dynamically, creates
  an instance/device/queue, renders the shared visual wire geometry into an
  offscreen RGBA8 target, and copies pixels back through a host-visible buffer.
- A probe failure maps to CPU. A successful Vulkan bind pairs the internal GPU
  backend with the pre-bound CPU backend; unsupported commands or a failed
  present activate that CPU fallback once and never retry Vulkan per frame.
- Linux CI runs the Vulkan package and `scripts/run-vulkan-smoke.mjs`. Missing
  drivers are an explicit `SKIP`; the smoke does not fabricate a pass.
- The Vulkan command gate accepts clear, rect/stroke, rounded rect/stroke, and
  two-stop linear/radial brush commands. The deterministic proof verifies
  clear, rect, rounded rect, and gradient pixels; strokes, clip, transform, and
  opacity still need dedicated pixel evidence. Text, images, paths, shadows,
  layers, filters, shader effects, rounded/path clips, platform-view pixels,
  and overlays remain CPU-only.
- Windows CI compiles and tests the native Vulkan package through the same
  loader path, but no Windows physical-device proof has been recorded yet.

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

The implementation, selection, fallback, provider-boundary, and Linux smoke
criteria are represented by the checked-in tests. Golden/parity comparison,
performance parity, a physical GPU budget, and Windows device evidence are
still open.

## Explicit non-goals

- No D3D12 implementation in this item; Windows keeps the Vulkan candidate and
  will put D3D12 ahead of it in the follow-up.
- No Vulkan swapchain, native-window presentation, texture atlas, image decoder,
  or text atlas pass in this item. Those commands route to CPU once.
- No GLES implementation yet; its probe fact is reserved for the
  Linux/Android follow-up.
- No new public MoUI provider.
- No removal or regression of the CPU fallback.
