# Backlog: Linux and Windows GPU backends

Status: deferred; not implemented in the Sun multi-backend migration.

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

## Explicit non-goals

- No Vulkan or D3D12 implementation in this task.
- No new public MoUI provider.
- No removal or regression of the CPU fallback.
