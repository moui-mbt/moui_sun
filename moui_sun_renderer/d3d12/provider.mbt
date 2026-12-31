///|
/// Internal Windows Direct3D 12 backend. It owns one dynamically resolved
/// device/queue/context, renders into an R8G8B8A8 offscreen target, reads the
/// pixels back, and presents them through the host's CPU presenter. The public
/// provider identity remains `sun-raster`; this type is not a second provider.
pub struct SunD3D12Backend {
  priv mut metrics : @core.SurfaceMetrics
  priv mut context : UInt64
  priv target : @render.PresentTarget
  priv image_source : @render.HostImageSource
  priv text_engine : @native_text.NativeTextEngine
  priv mut present_count : Int32
  priv mut failed : Bool
}

///|
pub fn SunD3D12Backend::bind(
  surface : @render.HostSurface,
) -> Result[SunD3D12Backend, String] {
  SunD3D12Backend::bind_with_probe(surface, probe=d3d12_probe())
}

///|
pub fn SunD3D12Backend::bind_with_probe(
  surface : @render.HostSurface,
  probe~ : SunD3D12Probe,
  image_source~ : @render.HostImageSource = @render.HostImageSource::unavailable(),
  text_engine~ : @native_text.NativeTextEngine = @native_text.native_noop_text_engine(),
) -> Result[SunD3D12Backend, String] {
  match @render_common.host_surface_metrics_error(surface) {
    Some(message) => return Err(message)
    None => ()
  }
  guard surface.cpu_present() is Some(target) else {
    return Err("D3D12 requires a host CPU presenter")
  }
  if probe.status != SunD3D12Ready {
    return Err("Sun D3D12 unavailable: " + probe.status.label())
  }
  let context = @d3d12_engine.d3d12_context_create_raw()
  guard context != 0UL else { return Err("Sun D3D12 context creation failed") }
  Ok({
    metrics: surface.metrics(),
    context,
    target,
    image_source,
    text_engine,
    present_count: 0,
    failed: false,
  })
}

///|
pub impl @backend.SunBackend for SunD3D12Backend with fn sun_backend_kind(_self) {
  @backend.SunBackendKind::SunD3D12Backend
}

///|
pub impl @backend.SunBackend for SunD3D12Backend with fn sun_backend_capabilities(
  _self,
) {
  sun_d3d12_feature_capabilities()
}

///|
pub impl @backend.SunBackend for SunD3D12Backend with fn sun_backend_resize(
  self,
  metrics,
) {
  self.metrics = metrics
}

///|
pub impl @backend.SunBackend for SunD3D12Backend with fn sun_backend_submit(
  self,
  frame,
) {
  if self.failed || self.context == 0UL {
    return @render.RenderFrameResult::new(presented=false)
  }
  if !d3d12_frame_supported(frame) &&
    !d3d12_image_frame_supported(frame) &&
    !d3d12_text_frame_supported(frame) {
    self.failed = true
    return @render.RenderFrameResult::new(presented=false)
  }
  let logical_width = self.metrics.logical_size.width.to_int()
  let logical_height = self.metrics.logical_size.height.to_int()
  let pixels = if d3d12_text_frame_supported(frame) {
    match
      d3d12_resolve_text_frame(
        frame.commands,
        logical_width,
        logical_height,
        self.metrics.scale_factor,
        self.text_engine,
      ) {
      Ok(geometry) =>
        d3d12_draw_text_with_context(
          self.context,
          logical_width,
          logical_height,
          frame.clear_color,
          self.metrics.scale_factor,
          geometry,
        )
      Err(error) => Err(error)
    }
  } else if d3d12_image_frame_supported(frame) {
    match d3d12_resolve_image_frame(frame.commands, self.image_source) {
      Ok(decoded) =>
        d3d12_draw_image_with_context(
          self.context,
          logical_width,
          logical_height,
          frame.commands,
          frame.clear_color,
          self.metrics.scale_factor,
          decoded,
        )
      Err(error) => Err(error)
    }
  } else {
    d3d12_draw_with_context(
      self.context,
      logical_width,
      logical_height,
      frame.commands,
      frame.clear_color,
      self.metrics.scale_factor,
    )
  }
  match pixels {
    Ok(pixels) => {
      let device_width = (logical_width.to_double() * self.metrics.scale_factor).to_int()
      let row_bytes = device_width * 4
      let presented = self.target.present(
        @render.PixelFrame::new(
          width=device_width,
          height=pixels.length() / row_bytes,
          row_bytes~,
          scale_factor=self.metrics.scale_factor,
          pixels~,
        ),
      )
      if presented {
        self.present_count = self.present_count + 1
      } else {
        self.failed = true
      }
      @render.RenderFrameResult::new(presented~)
    }
    Err(_) => {
      // Unsupported commands are gated by the hybrid before this call. Any
      // native draw or submission failure is terminal for this context; the
      // provider switches to CPU once and never retries D3D12 per frame.
      self.failed = true
      @render.RenderFrameResult::new(presented=false)
    }
  }
}

///|
pub impl @backend.SunBackend for SunD3D12Backend with fn sun_backend_recover(
  _self,
) {
  FallbackToCpu
}

///|
pub impl @backend.SunBackend for SunD3D12Backend with fn sun_backend_dispose(
  self,
) {
  if self.context != 0UL {
    let context = self.context
    self.context = 0UL
    @d3d12_engine.d3d12_context_release_raw(context)
  }
}

///|
pub fn SunD3D12Backend::to_renderer_session(
  self : SunD3D12Backend,
) -> @render.RendererSession {
  @render.RendererSession::new(
    resize=metrics => @backend.SunBackend::sun_backend_resize(self, metrics),
    render_frame=submission => {
      @backend.SunBackend::sun_backend_submit(self, submission.frame())
    },
    text_system=() => {
      @native_text.native_text_system_with_cache(
        @native_text.NativeTextCache::new_with_engine(self.text_engine),
      )
    },
    present_count=() => self.present_count,
    recover=_reason => @backend.SunBackend::sun_backend_recover(self),
    dispose=() => @backend.SunBackend::sun_backend_dispose(self),
  )
}
