///|
/// Internal Vulkan backend. It owns one loader-resolved context and presents
/// read-back RGBA8 frames through the host's CPU presenter. The public provider
/// identity remains `sun-raster`; this type is not a second provider.
pub struct SunVulkanBackend {
  priv mut metrics : @core.SurfaceMetrics
  priv mut context : UInt64
  priv target : @render.PresentTarget
  priv image_source : @render.HostImageSource
  priv text_engine : @native_text.NativeTextEngine
  priv mut present_count : Int32
  priv mut failed : Bool
}

///|
pub fn SunVulkanBackend::bind(
  surface : @render.HostSurface,
) -> Result[SunVulkanBackend, String] {
  SunVulkanBackend::bind_with_probe(surface, probe=vulkan_probe())
}

///|
pub fn SunVulkanBackend::bind_with_probe(
  surface : @render.HostSurface,
  probe~ : SunVulkanProbe,
  image_source~ : @render.HostImageSource = @render.HostImageSource::unavailable(),
  text_engine~ : @native_text.NativeTextEngine = @native_text.native_noop_text_engine(),
) -> Result[SunVulkanBackend, String] {
  match @render_common.host_surface_metrics_error(surface) {
    Some(message) => return Err(message)
    None => ()
  }
  guard surface.cpu_present() is Some(target) else {
    return Err("vulkan requires a host CPU presenter")
  }
  if probe.status != SunVulkanReady {
    return Err("Sun Vulkan unavailable: " + probe.status.label())
  }
  let context = @vulkan_engine.vulkan_context_create_raw()
  guard context != 0UL else { return Err("Sun Vulkan context creation failed") }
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
pub impl @backend.SunBackend for SunVulkanBackend with fn sun_backend_kind(
  _self,
) {
  @backend.SunBackendKind::SunVulkanBackend
}

///|
pub impl @backend.SunBackend for SunVulkanBackend with fn sun_backend_capabilities(
  _self,
) {
  sun_vulkan_feature_capabilities()
}

///|
pub impl @backend.SunBackend for SunVulkanBackend with fn sun_backend_resize(
  self,
  metrics,
) {
  self.metrics = metrics
}

///|
pub impl @backend.SunBackend for SunVulkanBackend with fn sun_backend_submit(
  self,
  frame,
) {
  if self.failed || self.context == 0UL {
    return @render.RenderFrameResult::new(presented=false)
  }
  let logical_width = self.metrics.logical_size.width.to_int()
  let logical_height = self.metrics.logical_size.height.to_int()
  let pixels = if vulkan_image_frame_supported(frame) {
    match vulkan_resolve_image_frame(frame.commands, self.image_source) {
      Ok(decoded) =>
        vulkan_draw_image_with_context(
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
  } else if vulkan_text_frame_supported(frame) {
    match
      vulkan_resolve_text_frame(
        frame.commands,
        logical_width,
        logical_height,
        self.metrics.scale_factor,
        self.text_engine,
      ) {
      Ok(geometry) =>
        vulkan_draw_text_with_context(
          self.context,
          logical_width,
          logical_height,
          frame.clear_color,
          self.metrics.scale_factor,
          geometry,
        )
      Err(error) => Err(error)
    }
  } else {
    vulkan_draw_with_context(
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
pub impl @backend.SunBackend for SunVulkanBackend with fn sun_backend_recover(
  _self,
) {
  FallbackToCpu
}

///|
pub impl @backend.SunBackend for SunVulkanBackend with fn sun_backend_dispose(
  self,
) {
  if self.context != 0UL {
    let context = self.context
    self.context = 0UL
    @vulkan_engine.vulkan_context_release_raw(context)
  }
}

///|
pub fn SunVulkanBackend::to_renderer_session(
  self : SunVulkanBackend,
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
