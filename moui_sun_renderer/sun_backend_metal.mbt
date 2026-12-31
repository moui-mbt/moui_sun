///|
/// Device seam for the Metal hybrid route. Production wraps the real
/// `SunMetalBackend`; whitebox tests inject a deterministic device so fallback,
/// recovery counting, full repaint, disposal idempotence, and no-retry
/// behavior are checked even on a host without a Metal device. The gate is
/// deliberately the single public `metal_frame_supported` check: Metal has no
/// separate image or text frame path to accept beside it.
priv trait SunMetalHybridDevice {
  fn metal_frame_supported(Self, @core.DrawFrame) -> Bool
  fn metal_resize(Self, @core.SurfaceMetrics) -> Unit
  fn metal_submit(Self, @core.DrawFrame) -> @render.RenderFrameResult
  fn metal_dispose(Self) -> Unit
  fn metal_native_surface(Self) -> @render.NativeSurface?
  fn metal_text_system(Self) -> @core.TextSystem?
}

///|
priv struct SunMetalHybridDeviceAdapter {
  backend : @metal.SunMetalBackend
}

///|
impl SunMetalHybridDevice for SunMetalHybridDeviceAdapter with fn metal_frame_supported(
  _self,
  frame,
) {
  @metal.metal_frame_supported(frame)
}

///|
impl SunMetalHybridDevice for SunMetalHybridDeviceAdapter with fn metal_resize(
  self,
  metrics,
) {
  @backend.SunBackend::sun_backend_resize(self.backend, metrics)
}

///|
impl SunMetalHybridDevice for SunMetalHybridDeviceAdapter with fn metal_submit(
  self,
  frame,
) {
  @backend.SunBackend::sun_backend_submit(self.backend, frame)
}

///|
impl SunMetalHybridDevice for SunMetalHybridDeviceAdapter with fn metal_dispose(
  self,
) {
  @backend.SunBackend::sun_backend_dispose(self.backend)
}

///|
impl SunMetalHybridDevice for SunMetalHybridDeviceAdapter with fn metal_native_surface(
  self,
) {
  self.backend.native_surface()
}

///|
impl SunMetalHybridDevice for SunMetalHybridDeviceAdapter with fn metal_text_system(
  self,
) {
  Some(self.backend.text_system())
}

///|
/// The Metal proof route owns the frame subset its geometry walk draws,
/// including the four builtin shader effects. A `backdrop-blur` material is
/// the one exception: Metal has no backdrop read, so the pre-bound CPU
/// companion — which blurs the already-painted surface — takes the frame once,
/// with a full-surface repaint, and owns every frame after that. Nothing here
/// retries Metal after a fallback.
priv struct SunMetalHybridBackend {
  metal : &SunMetalHybridDevice
  cpu : SunCpuBackend
  fallback : @backend.SunGpuFallback
  mut fallback_pending_repaint : Bool
  mut cpu_disposed : Bool
  mut present_count : Int32
}

///|
fn SunMetalHybridBackend::new(
  metal : @metal.SunMetalBackend,
  cpu : SunCpuBackend,
) -> SunMetalHybridBackend {
  let device = SunMetalHybridDeviceAdapter::{ backend: metal, }
  SunMetalHybridBackend::new_with_device(device as &SunMetalHybridDevice, cpu)
}

///|
fn SunMetalHybridBackend::new_with_device(
  metal : &SunMetalHybridDevice,
  cpu : SunCpuBackend,
) -> SunMetalHybridBackend {
  {
    metal,
    cpu,
    fallback: @backend.SunGpuFallback::new(),
    fallback_pending_repaint: false,
    cpu_disposed: false,
    present_count: 0,
  }
}

///|
fn SunMetalHybridBackend::dispose_metal(self : SunMetalHybridBackend) -> Unit {
  if @backend.SunGpuFallback::mark_disposed(self.fallback) {
    self.metal.metal_dispose()
  }
}

///|
fn SunMetalHybridBackend::activate_fallback(
  self : SunMetalHybridBackend,
) -> Unit {
  if @backend.SunGpuFallback::activate(self.fallback) {
    self.fallback_pending_repaint = true
  }
  self.dispose_metal()
}

///|
fn SunMetalHybridBackend::fallback_frame(
  frame : @core.DrawFrame,
) -> @core.DrawFrame {
  // The CPU canvas may not contain pixels Metal painted before this frame.
  // Force a full-surface repaint so the fallback frame is self-contained.
  @core.DrawFrame::new(
    commands=frame.commands,
    platform_views=frame.platform_views,
    overlay_bounds=frame.overlay_bounds,
    damage=@core.DamageRegion::full("metal fallback"),
    clear_color=frame.clear_color,
    semantics=frame.semantics,
  )
}

///|
fn SunMetalHybridBackend::submit_cpu(
  self : SunMetalHybridBackend,
  frame : @core.DrawFrame,
) -> @render.RenderFrameResult {
  let cpu_frame = if self.fallback_pending_repaint {
    self.fallback_pending_repaint = false
    SunMetalHybridBackend::fallback_frame(frame)
  } else {
    frame
  }
  let result = @backend.SunBackend::sun_backend_submit(self.cpu, cpu_frame)
  if result.presented {
    self.present_count = self.present_count + 1
  }
  result
}

///|
fn SunMetalHybridBackend::submit(
  self : SunMetalHybridBackend,
  frame : @core.DrawFrame,
) -> @render.RenderFrameResult {
  if !@backend.SunGpuFallback::should_submit_gpu(self.fallback) {
    return self.submit_cpu(frame)
  }
  if !self.metal.metal_frame_supported(frame) {
    // Gated before any Metal submission: a backdrop-blur frame must never
    // reach the geometry walk, where it would paint only its fallback tint.
    self.activate_fallback()
    return self.submit_cpu(frame)
  }
  let result = self.metal.metal_submit(frame)
  if result.presented {
    self.present_count = self.present_count + 1
    return result
  }
  self.activate_fallback()
  self.submit_cpu(frame)
}

///|
fn SunMetalHybridBackend::to_renderer_session(
  self : SunMetalHybridBackend,
) -> @render.RendererSession {
  @render.RendererSession::new(
    resize=metrics => {
      if @backend.SunGpuFallback::should_submit_gpu(self.fallback) {
        self.metal.metal_resize(metrics)
      }
      @backend.SunBackend::sun_backend_resize(self.cpu, metrics)
    },
    render_frame=submission => self.submit(submission.frame()),
    text_system=() => {
      // Layout must measure with the engine that paints while Metal is
      // active; the CPU companion's advance table disagrees with CoreText
      // (MoNexus at 16pt/700 measured 67.58 CPU vs 72.17 CoreText), so the
      // host laid controls out for glyphs the GPU never painted. After a
      // one-way fallback the CPU engine paints, so switch back with it.
      match @backend.SunGpuFallback::active(self.fallback) {
        true => self.cpu.renderer.text_system()
        false =>
          match self.metal.metal_text_system() {
            Some(system) => system
            None => self.cpu.renderer.text_system()
          }
      }
    },
    present_count=() => self.present_count,
    recover=_reason => {
      if @backend.SunGpuFallback::active(self.fallback) {
        @render.RecoverySucceeded
      } else {
        self.activate_fallback()
        @render.FallbackToCpu
      }
    },
    dispose=() => {
      self.dispose_metal()
      if !self.cpu_disposed {
        self.cpu_disposed = true
        @backend.SunBackend::sun_backend_dispose(self.cpu)
      }
    },
    image_records=() => self.cpu.renderer.image_resources(),
    apply_image_load_completion=completion => {
      self.cpu.renderer.apply_image_resource_load_completion(completion)
    },
    image_source=self.cpu.image_source,
    image_decoder=self.cpu.image_decoder,
    native_surface=self.metal.metal_native_surface(),
    platform_view=@render.RendererPlatformViewCapability::new(
      draw_platform_view_pixels=fn(
        pixels,
        src_width,
        src_height,
        src_stride,
        dst_x,
        dst_y,
        dst_width,
        dst_height,
      ) {
        self.cpu.renderer.draw_platform_view_pixels(
          pixels, src_width, src_height, src_stride, dst_x, dst_y, dst_width, dst_height,
        )
      },
      set_platform_view_draw_fn=draw_fn => {
        self.cpu.renderer.set_platform_view_draw_fn(draw_fn)
      },
    ),
    gpu_recovery=@render.RendererGpuRecoveryCapability::new(
      inject_context_loss=() => self.activate_fallback(),
      gpu_recovery_count=() => {
        @backend.SunGpuFallback::recovery_count(self.fallback)
      },
      gpu_fallback_active=() => @backend.SunGpuFallback::active(self.fallback),
    ),
  )
}
