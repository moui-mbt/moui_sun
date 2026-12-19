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
