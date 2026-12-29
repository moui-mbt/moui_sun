///|
/// Device seam for the D3D12 hybrid route. Production wraps the real
/// `SunD3D12Backend`; whitebox tests inject a deterministic device so fallback,
/// recovery counting, full repaint, disposal idempotence, and no-retry
/// behavior are checked even on a host without a D3D12 adapter.
priv trait SunD3D12HybridDevice {
  fn d3d12_frame_supported(Self, @core.DrawFrame) -> Bool
  fn d3d12_image_frame_supported(Self, @core.DrawFrame) -> Bool
  fn d3d12_resize(Self, @core.SurfaceMetrics) -> Unit
  fn d3d12_submit(Self, @core.DrawFrame) -> @render.RenderFrameResult
  fn d3d12_dispose(Self) -> Unit
}

///|
priv struct SunD3D12HybridDeviceAdapter {
  backend : @d3d12.SunD3D12Backend
}

///|
impl SunD3D12HybridDevice for SunD3D12HybridDeviceAdapter with fn d3d12_frame_supported(
  _self,
  frame,
) {
  @d3d12.d3d12_frame_supported(frame)
}

///|
impl SunD3D12HybridDevice for SunD3D12HybridDeviceAdapter with fn d3d12_image_frame_supported(
  _self,
  frame,
) {
  @d3d12.d3d12_image_frame_supported(frame)
}

///|
impl SunD3D12HybridDevice for SunD3D12HybridDeviceAdapter with fn d3d12_resize(
  self,
  metrics,
) {
  @backend.SunBackend::sun_backend_resize(self.backend, metrics)
}

///|
impl SunD3D12HybridDevice for SunD3D12HybridDeviceAdapter with fn d3d12_submit(
  self,
  frame,
) {
  @backend.SunBackend::sun_backend_submit(self.backend, frame)
}

///|
impl SunD3D12HybridDevice for SunD3D12HybridDeviceAdapter with fn d3d12_dispose(
  self,
) {
  @backend.SunBackend::sun_backend_dispose(self.backend)
}

///|
/// The D3D12 proof route owns only the visual command subset. The guaranteed
/// CPU backend is bound alongside it so text measurement, image resources,
/// platform views, and the one-shot fallback all stay on the proven raster
/// path. D3D12 is never retried after fallback.
priv struct SunD3D12HybridBackend {
  d3d12 : &SunD3D12HybridDevice
  cpu : SunCpuBackend
  fallback : @backend.SunGpuFallback
  mut fallback_pending_repaint : Bool
  mut cpu_disposed : Bool
  mut present_count : Int32
}

///|
fn SunD3D12HybridBackend::new(
  d3d12 : @d3d12.SunD3D12Backend,
  cpu : SunCpuBackend,
) -> SunD3D12HybridBackend {
  let device = SunD3D12HybridDeviceAdapter::{ backend: d3d12, }
  SunD3D12HybridBackend::new_with_device(device as &SunD3D12HybridDevice, cpu)
}

///|
fn SunD3D12HybridBackend::new_with_device(
  d3d12 : &SunD3D12HybridDevice,
  cpu : SunCpuBackend,
) -> SunD3D12HybridBackend {
  {
    d3d12,
    cpu,
    fallback: @backend.SunGpuFallback::new(),
    fallback_pending_repaint: false,
    cpu_disposed: false,
    present_count: 0,
  }
}

///|
fn SunD3D12HybridBackend::dispose_gpu(self : SunD3D12HybridBackend) -> Unit {
  if @backend.SunGpuFallback::mark_disposed(self.fallback) {
    self.d3d12.d3d12_dispose()
  }
}

///|
fn SunD3D12HybridBackend::activate_fallback(
  self : SunD3D12HybridBackend,
) -> Unit {
  if @backend.SunGpuFallback::activate(self.fallback) {
    self.fallback_pending_repaint = true
  }
  self.dispose_gpu()
}

///|
fn SunD3D12HybridBackend::fallback_frame(
  frame : @core.DrawFrame,
) -> @core.DrawFrame {
  // The CPU canvas may not contain pixels D3D12 painted before this failure.
  // Force a full-surface repaint so the fallback frame is self-contained.
  @core.DrawFrame::new(
    commands=frame.commands,
    platform_views=frame.platform_views,
    overlay_bounds=frame.overlay_bounds,
    damage=@core.DamageRegion::full("d3d12 fallback"),
    clear_color=frame.clear_color,
    semantics=frame.semantics,
  )
}

///|
fn SunD3D12HybridBackend::submit_cpu(
  self : SunD3D12HybridBackend,
  frame : @core.DrawFrame,
) -> @render.RenderFrameResult {
  let cpu_frame = if self.fallback_pending_repaint {
    self.fallback_pending_repaint = false
    SunD3D12HybridBackend::fallback_frame(frame)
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
fn SunD3D12HybridBackend::submit(
  self : SunD3D12HybridBackend,
  frame : @core.DrawFrame,
) -> @render.RenderFrameResult {
  if !@backend.SunGpuFallback::should_submit_gpu(self.fallback) {
    return self.submit_cpu(frame)
  }
  if !self.d3d12.d3d12_frame_supported(frame) &&
    !self.d3d12.d3d12_image_frame_supported(frame) {
    self.activate_fallback()
    return self.submit_cpu(frame)
  }
  let result = self.d3d12.d3d12_submit(frame)
  if result.presented {
    self.present_count = self.present_count + 1
    return result
  }
  self.activate_fallback()
  self.submit_cpu(frame)
}

///|
fn SunD3D12HybridBackend::to_renderer_session(
  self : SunD3D12HybridBackend,
) -> @render.RendererSession {
  @render.RendererSession::new(
    resize=metrics => {
      if @backend.SunGpuFallback::should_submit_gpu(self.fallback) {
        self.d3d12.d3d12_resize(metrics)
      }
      @backend.SunBackend::sun_backend_resize(self.cpu, metrics)
    },
    render_frame=submission => self.submit(submission.frame()),
    text_system=() => self.cpu.renderer.text_system(),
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
      self.dispose_gpu()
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
