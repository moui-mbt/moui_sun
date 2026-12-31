///|
/// Internal GLES backend. It owns one EGL/GLES context and presents read-back
/// RGBA8 frames through the host's CPU presenter. The public provider identity
/// remains `sun-raster`; this type is not a second provider.
pub struct SunGlesBackend {
  priv mut metrics : @core.SurfaceMetrics
  priv mut context : UInt64
  priv target : @render.PresentTarget
  priv image_source : @render.HostImageSource
  priv text_engine : @native_text.NativeTextEngine
  priv mut present_count : Int32
  priv mut failed : Bool
}

///|
pub fn SunGlesBackend::bind(
  surface : @render.HostSurface,
) -> Result[SunGlesBackend, String] {
  SunGlesBackend::bind_with_probe(surface, probe=gles_probe())
}

///|
pub fn SunGlesBackend::bind_with_probe(
  surface : @render.HostSurface,
  probe~ : SunGlesProbe,
  image_source~ : @render.HostImageSource = @render.HostImageSource::unavailable(),
  text_engine~ : @native_text.NativeTextEngine = @native_text.native_noop_text_engine(),
) -> Result[SunGlesBackend, String] {
  match @render_common.host_surface_metrics_error(surface) {
    Some(message) => return Err(message)
    None => ()
  }
  guard surface.cpu_present() is Some(target) else {
    return Err("GLES requires a host CPU presenter")
  }
  if probe.status != SunGlesReady {
    return Err("Sun GLES unavailable: " + probe.status.label())
  }
  let context = @gles_engine.gles_context_create_raw()
  guard context != 0UL else { return Err("Sun GLES context creation failed") }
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
pub impl @backend.SunBackend for SunGlesBackend with fn sun_backend_kind(_self) {
  @backend.SunBackendKind::SunGlesBackend
}

///|
pub impl @backend.SunBackend for SunGlesBackend with fn sun_backend_capabilities(
  _self,
) {
  sun_gles_feature_capabilities()
}

///|
pub impl @backend.SunBackend for SunGlesBackend with fn sun_backend_resize(
  self,
  metrics,
) {
  self.metrics = metrics
}

///|
pub impl @backend.SunBackend for SunGlesBackend with fn sun_backend_submit(
  self,
  frame,
) {
  if self.failed || self.context == 0UL {
    return @render.RenderFrameResult::new(presented=false)
  }
  if !gles_frame_supported(frame) &&
    !gles_image_frame_supported(frame) &&
    !gles_text_frame_supported(frame) {
    self.failed = true
    return @render.RenderFrameResult::new(presented=false)
  }
  let logical_width = self.metrics.logical_size.width.to_int()
  let logical_height = self.metrics.logical_size.height.to_int()
  let pixels = if gles_text_frame_supported(frame) {
    match
      gles_resolve_text_frame(
        frame.commands,
        logical_width,
        logical_height,
        self.metrics.scale_factor,
        self.text_engine,
      ) {
      Ok(geometry) =>
        gles_draw_text_with_context(
          self.context,
          logical_width,
          logical_height,
          frame.clear_color,
          self.metrics.scale_factor,
          geometry,
        )
      Err(error) => Err(error)
    }
  } else if gles_image_frame_supported(frame) {
    match gles_resolve_image_frame(frame.commands, self.image_source) {
      Ok(decoded) =>
        gles_draw_image_with_context(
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
    gles_draw_with_context(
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
      // One failed present or unsupported command is terminal for this
      // backend. The provider wraps it with a lazy CPU fallback; there is no
      // per-frame retry here.
      self.failed = true
      @render.RenderFrameResult::new(presented=false)
    }
  }
}

///|
pub impl @backend.SunBackend for SunGlesBackend with fn sun_backend_recover(
  _self,
) {
  FallbackToCpu
}

///|
pub impl @backend.SunBackend for SunGlesBackend with fn sun_backend_dispose(
  self,
) {
  if self.context != 0UL {
    let context = self.context
    self.context = 0UL
    @gles_engine.gles_context_release_raw(context)
  }
}

///|
pub fn SunGlesBackend::to_renderer_session(
  self : SunGlesBackend,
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
