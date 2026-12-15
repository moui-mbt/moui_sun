///|
/// CPU implementation of the internal `SunBackend` contract. It wraps the
/// existing Sun raster renderer; the renderer remains the all-platform
/// fallback and the only backend selected on Linux and Windows.
priv struct SunCpuBackend {
  renderer : SunRasterRenderer
  image_source : @render.HostImageSource
  image_decoder : @render.RendererImageDecoder?
}

///|
fn SunCpuBackend::new(
  metrics : @core.SurfaceMetrics,
  target : SunPresentTarget,
  image_source~ : @render.HostImageSource = @render.HostImageSource::unavailable(),
  image_decoder~ : @render.RendererImageDecoder? = None,
  async_image_loading~ : Bool = true,
) -> SunCpuBackend raise SunRendererError {
  {
    renderer: create_with_present_target(metrics, target, async_image_loading~),
    image_source,
    image_decoder,
  }
}

///|
fn SunCpuBackend::from_renderer(
  renderer : SunRasterRenderer,
  image_source~ : @render.HostImageSource = @render.HostImageSource::unavailable(),
  image_decoder~ : @render.RendererImageDecoder? = None,
) -> SunCpuBackend {
  { renderer, image_source, image_decoder, }
}

///|
impl @backend.SunBackend for SunCpuBackend with fn sun_backend_kind(_self) {
  @backend.SunBackendKind::SunCpuBackend
}

///|
impl @backend.SunBackend for SunCpuBackend with fn sun_backend_capabilities(
  _self,
) {
  sun_feature_capabilities()
}

///|
impl @backend.SunBackend for SunCpuBackend with fn sun_backend_resize(
  self,
  metrics,
) {
  self.renderer.resize(metrics) catch {
    err => println("error resizing Sun renderer: \{err.message()}")
  }
}

///|
impl @backend.SunBackend for SunCpuBackend with fn sun_backend_submit(
  self,
  frame,
) {
  self.renderer.render_frame(frame)
}

///|
impl @backend.SunBackend for SunCpuBackend with fn sun_backend_recover(_self) {
  RecoverySucceeded
}

///|
impl @backend.SunBackend for SunCpuBackend with fn sun_backend_dispose(self) {
  self.renderer.dispose()
}

///|
fn SunCpuBackend::to_renderer_session(
  self : SunCpuBackend,
) -> @render.RendererSession {
  @render.RendererSession::new(
    resize=metrics => @backend.SunBackend::sun_backend_resize(self, metrics),
    render_frame=submission => {
      @backend.SunBackend::sun_backend_submit(self, submission.frame())
    },
    text_system=() => self.renderer.text_system(),
    present_count=() => self.renderer.present_count(),
    recover=_reason => @backend.SunBackend::sun_backend_recover(self),
    dispose=() => @backend.SunBackend::sun_backend_dispose(self),
    image_records=() => self.renderer.image_resources(),
    apply_image_load_completion=completion => {
      self.renderer.apply_image_resource_load_completion(completion)
    },
    image_source=self.image_source,
    image_decoder=self.image_decoder,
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
        self.renderer.draw_platform_view_pixels(
          pixels, src_width, src_height, src_stride, dst_x, dst_y, dst_width, dst_height,
        )
      },
      set_platform_view_draw_fn=draw_fn => {
        self.renderer.set_platform_view_draw_fn(draw_fn)
      },
    ),
  )
}
