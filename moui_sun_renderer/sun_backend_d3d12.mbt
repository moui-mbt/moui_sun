///|
/// The D3D12 proof route owns only the visual command subset. The guaranteed
/// CPU backend is bound alongside it so text measurement, image resources,
/// platform views, and the one-shot fallback all stay on the proven raster
/// path. D3D12 is never retried after fallback.
priv struct SunD3D12HybridBackend {
  d3d12 : @d3d12.SunD3D12Backend
  cpu : SunCpuBackend
  fallback : @backend.SunGpuFallback
  mut cpu_disposed : Bool
  mut present_count : Int32
}

///|
fn SunD3D12HybridBackend::new(
  d3d12 : @d3d12.SunD3D12Backend,
  cpu : SunCpuBackend,
) -> SunD3D12HybridBackend {
  {
    d3d12,
    cpu,
    fallback: @backend.SunGpuFallback::new(),
    cpu_disposed: false,
    present_count: 0,
  }
}

///|
fn SunD3D12HybridBackend::dispose_gpu(
  self : SunD3D12HybridBackend,
) -> Unit {
  if @backend.SunGpuFallback::mark_disposed(self.fallback) {
    @backend.SunBackend::sun_backend_dispose(self.d3d12)
  }
}

///|
fn SunD3D12HybridBackend::activate_fallback(
  self : SunD3D12HybridBackend,
) -> Unit {
  if @backend.SunGpuFallback::activate(self.fallback) {
    self.dispose_gpu()
  }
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
  let result = @backend.SunBackend::sun_backend_submit(self.cpu, frame)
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
  if !@d3d12.d3d12_frame_supported(frame) {
    self.activate_fallback()
    return self.submit_cpu(SunD3D12HybridBackend::fallback_frame(frame))
  }
  let result = @backend.SunBackend::sun_backend_submit(self.d3d12, frame)
  if result.presented {
    self.present_count = self.present_count + 1
    return result
  }
  self.activate_fallback()
  self.submit_cpu(SunD3D12HybridBackend::fallback_frame(frame))
}

///|
fn SunD3D12HybridBackend::to_renderer_session(
  self : SunD3D12HybridBackend,
) -> @render.RendererSession {
  @render.RendererSession::new(
    resize=metrics => {
      if @backend.SunGpuFallback::should_submit_gpu(self.fallback) {
        @backend.SunBackend::sun_backend_resize(self.d3d12, metrics)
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
      gpu_recovery_count=() => @backend.SunGpuFallback::recovery_count(self.fallback),
      gpu_fallback_active=() => @backend.SunGpuFallback::active(self.fallback),
    ),
  )
}
