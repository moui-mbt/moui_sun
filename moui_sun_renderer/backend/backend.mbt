///|
/// Internal backend owned by the public Sun provider.
///
/// `moui_sun_renderer` exposes exactly one MoUI provider (`raster()`); this
/// trait is the seam behind it. CPU raster and the internal Metal, Vulkan, and
/// GLES backends implement the same lifecycle so backend negotiation happens
/// once at bind time and never per frame.
#derive(Eq, Debug)
pub(all) enum SunBackendKind {
  SunCpuBackend
  SunMetalBackend
  SunVulkanBackend
  SunGlesBackend
  SunD3D12Backend
}

///|
pub(open) trait SunBackend {
  /// Which internal backend implements this session.
  fn sun_backend_kind(Self) -> SunBackendKind
  /// Feature rows reported through the one public `sun-raster` provider.
  fn sun_backend_capabilities(Self) -> Array[
    @render.RendererBackendFeatureCapability,
  ]
  /// Bind-time initialization is followed by host resize events.
  fn sun_backend_resize(Self, @core.SurfaceMetrics) -> Unit
  /// Submit one frame. A failed GPU submission must not silently retry on the
  /// next frame; the session reports `FallbackToCpu` through recovery instead.
  fn sun_backend_submit(Self, @core.DrawFrame) -> @render.RenderFrameResult
  /// Recovery is a session-level decision, not a frame-level switch.
  fn sun_backend_recover(Self) -> @render.RecoveryResult
  /// Release backend-owned resources. Host native surfaces remain owned by the
  /// `RendererSession`, matching the MoUI provider contract.
  fn sun_backend_dispose(Self) -> Unit
}

///|
/// One-shot GPU recovery state. A hybrid backend activates its pre-bound CPU
/// companion at most once, reports a single recovery, and never offers the GPU
/// route again after that transition. Disposal is also one-shot so repeated
/// session teardown cannot release native resources twice.
pub struct SunGpuFallback {
  priv mut active : Bool
  priv mut recovery_count : Int32
  priv mut disposed : Bool
}

///|
pub fn SunGpuFallback::new() -> SunGpuFallback {
  { active: false, recovery_count: 0, disposed: false, }
}

///|
/// Activate CPU fallback. Returns `true` only for the transition that actually
/// happened, so callers can run GPU release exactly once.
pub fn SunGpuFallback::activate(self : SunGpuFallback) -> Bool {
  if self.active {
    return false
  }
  self.active = true
  self.recovery_count = self.recovery_count + 1
  true
}

///|
pub fn SunGpuFallback::active(self : SunGpuFallback) -> Bool {
  self.active
}

///|
pub fn SunGpuFallback::recovery_count(self : SunGpuFallback) -> Int32 {
  self.recovery_count
}

///|
/// Whether the GPU route may still be attempted. Once fallback is active this
/// is permanently `false`; there is no per-frame retry.
pub fn SunGpuFallback::should_submit_gpu(self : SunGpuFallback) -> Bool {
  !self.active
}

///|
/// Mark GPU resources disposed. Returns `true` only on the first call.
pub fn SunGpuFallback::mark_disposed(self : SunGpuFallback) -> Bool {
  if self.disposed {
    return false
  }
  self.disposed = true
  true
}

///|
pub fn SunGpuFallback::disposed(self : SunGpuFallback) -> Bool {
  self.disposed
}
