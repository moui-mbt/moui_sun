///|
/// Device seam for the GLES hybrid route. Production wraps the real
/// `SunGlesBackend`; whitebox tests inject a deterministic device so fallback,
/// recovery counting, disposal idempotence, and no-retry behavior are checked
/// even on a host without an EGL display.
priv trait SunGlesHybridDevice {
  fn gles_frame_supported(Self, @core.DrawFrame) -> Bool
  fn gles_image_frame_supported(Self, @core.DrawFrame) -> Bool
  fn gles_resize(Self, @core.SurfaceMetrics) -> Unit
  fn gles_submit(Self, @core.DrawFrame) -> @render.RenderFrameResult
  fn gles_dispose(Self) -> Unit
}

///|
priv struct SunGlesHybridDeviceAdapter {
  backend : @gles.SunGlesBackend
}

///|
impl SunGlesHybridDevice for SunGlesHybridDeviceAdapter with fn gles_frame_supported(
  _self,
  frame,
) {
  @gles.gles_frame_supported(frame)
}

///|
impl SunGlesHybridDevice for SunGlesHybridDeviceAdapter with fn gles_image_frame_supported(
  _self,
  frame,
) {
  @gles.gles_image_frame_supported(frame)
}

///|
impl SunGlesHybridDevice for SunGlesHybridDeviceAdapter with fn gles_resize(
  self,
  metrics,
) {
  @backend.SunBackend::sun_backend_resize(self.backend, metrics)
}

///|
impl SunGlesHybridDevice for SunGlesHybridDeviceAdapter with fn gles_submit(
  self,
  frame,
) {
  @backend.SunBackend::sun_backend_submit(self.backend, frame)
}

///|
impl SunGlesHybridDevice for SunGlesHybridDeviceAdapter with fn gles_dispose(
  self,
) {
  @backend.SunBackend::sun_backend_dispose(self.backend)
}

///|
/// The GLES proof route owns only the visual command subset. The guaranteed
/// CPU backend is bound alongside it so text measurement, image resources,
/// platform views, and the one-shot fallback all stay on the already-proven
/// raster path. Nothing here retries GLES after a fallback.
priv struct SunGlesHybridBackend {
  gles : &SunGlesHybridDevice
  cpu : SunCpuBackend
  mut fallback_active : Bool
  mut fallback_pending_repaint : Bool
  mut gles_disposed : Bool
  mut recovery_count : Int32
  mut present_count : Int32
}

///|
fn SunGlesHybridBackend::new(
  gles : @gles.SunGlesBackend,
  cpu : SunCpuBackend,
) -> SunGlesHybridBackend {
  let device = SunGlesHybridDeviceAdapter::{ backend: gles, }
  SunGlesHybridBackend::new_with_device(device as &SunGlesHybridDevice, cpu)
}

///|
fn SunGlesHybridBackend::new_with_device(
  gles : &SunGlesHybridDevice,
  cpu : SunCpuBackend,
) -> SunGlesHybridBackend {
  {
    gles,
    cpu,
    fallback_active: false,
    fallback_pending_repaint: false,
    gles_disposed: false,
    recovery_count: 0,
    present_count: 0,
  }
}

///|
fn SunGlesHybridBackend::dispose_gles(self : SunGlesHybridBackend) -> Unit {
  if !self.gles_disposed {
    self.gles_disposed = true
    self.gles.gles_dispose()
  }
}

///|
fn SunGlesHybridBackend::activate_fallback(self : SunGlesHybridBackend) -> Unit {
  if !self.fallback_active {
    self.fallback_active = true
    self.fallback_pending_repaint = true
    self.recovery_count = self.recovery_count + 1
  }
  self.dispose_gles()
}

///|
fn SunGlesHybridBackend::fallback_frame(
  frame : @core.DrawFrame,
) -> @core.DrawFrame {
  // The CPU canvas may not contain pixels GLES painted before this failure.
  // Force a full-surface repaint so the fallback frame is self-contained rather
  // than an incremental patch over an empty canvas.
  @core.DrawFrame::new(
    commands=frame.commands,
    platform_views=frame.platform_views,
    overlay_bounds=frame.overlay_bounds,
    damage=@core.DamageRegion::full("gles fallback"),
    clear_color=frame.clear_color,
    semantics=frame.semantics,
  )
}

///|
fn SunGlesHybridBackend::submit_cpu(
  self : SunGlesHybridBackend,
  frame : @core.DrawFrame,
) -> @render.RenderFrameResult {
  let cpu_frame = if self.fallback_pending_repaint {
    self.fallback_pending_repaint = false
    SunGlesHybridBackend::fallback_frame(frame)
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
fn SunGlesHybridBackend::submit(
  self : SunGlesHybridBackend,
  frame : @core.DrawFrame,
) -> @render.RenderFrameResult {
  if self.fallback_active {
    return self.submit_cpu(frame)
  }
  if !self.gles.gles_frame_supported(frame) &&
    !self.gles.gles_image_frame_supported(frame) {
    self.activate_fallback()
    return self.submit_cpu(frame)
  }
  let result = self.gles.gles_submit(frame)
  if result.presented {
    self.present_count = self.present_count + 1
    return result
  }
  self.activate_fallback()
  self.submit_cpu(frame)
}

///|
fn SunGlesHybridBackend::to_renderer_session(
  self : SunGlesHybridBackend,
) -> @render.RendererSession {
  @render.RendererSession::new(
    resize=metrics => {
      if !self.fallback_active {
        self.gles.gles_resize(metrics)
      }
      @backend.SunBackend::sun_backend_resize(self.cpu, metrics)
    },
    render_frame=submission => self.submit(submission.frame()),
    text_system=() => self.cpu.renderer.text_system(),
    present_count=() => self.present_count,
    recover=_reason => {
      if self.fallback_active {
        @render.RecoverySucceeded
      } else {
        self.activate_fallback()
        @render.FallbackToCpu
      }
    },
    dispose=() => {
      self.dispose_gles()
      @backend.SunBackend::sun_backend_dispose(self.cpu)
    },
    image_records=() => self.cpu.renderer.image_resources(),
    apply_image_load_completion=completion => {
      self.cpu.renderer.apply_image_resource_load_completion(completion)
    },
    image_source=self.cpu.image_source,
    image_decoder=self.cpu.image_decoder,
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
      gpu_recovery_count=() => self.recovery_count,
      gpu_fallback_active=() => self.fallback_active,
    ),
  )
}
