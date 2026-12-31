///|
/// The internal Metal backend owned by the single public Sun provider.
///
/// There is deliberately no second `RendererProvider` here: `sun-raster` is
/// the only public identity, and `SunRendererProvider` selects this backend at
/// bind time on macOS with a compatible native surface.
pub struct SunMetalBackend {
  priv renderer : MetalRenderer
  priv native_surface : @render.NativeSurface?
  priv image_source : @render.HostImageSource
}

///|
pub fn metal_device_available() -> Bool {
  let context = @metal_engine.metal_context_create()
  if context == 0UL {
    return false
  }
  @metal_engine.metal_context_release(context)
  true
}

///|
pub fn SunMetalBackend::bind(
  surface : @render.HostSurface,
) -> Result[SunMetalBackend, String] {
  SunMetalBackend::bind_with_text_engine(
    surface,
    text_engine=coretext_text_engine(),
  )
}

///|
/// Bind-time initialization. Any partially acquired device state is released
/// before an error is returned, so the provider can bind the CPU fallback
/// exactly once instead of retrying Metal per frame.
pub fn SunMetalBackend::bind_with_text_engine(
  surface : @render.HostSurface,
  text_engine~ : NativeTextEngine,
) -> Result[SunMetalBackend, String] {
  match @render_common.host_surface_metrics_error(surface) {
    Some(message) => return Err(message)
    None => ()
  }
  guard surface.native_surface() is Some(native_surface) else {
    return Err("metal requires a native surface capability")
  }
  let context = @metal_engine.metal_context_create()
  guard context != 0UL else { return Err("metal device unavailable") }
  guard @metal_engine.metal_context_prepare(
      context,
      native_surface.surface_handle(),
    ) ==
    1 else {
    @metal_engine.metal_context_release(context)
    return Err(
      "metal could not prepare the host surface layer or its render pipelines",
    )
  }
  let cache = @native_text.NativeTextCache::new_with_engine(text_engine)
  let renderer = MetalRenderer::new(
    metrics=surface.metrics(),
    context~,
    layer=native_surface.surface_handle(),
    cache~,
    image_source=surface
      .image_source()
      .unwrap_or(@render.HostImageSource::unavailable()),
  )
  Ok({
    renderer,
    native_surface: Some(native_surface),
    image_source: surface
    .image_source()
    .unwrap_or(@render.HostImageSource::unavailable()),
  })
}

///|
/// The host surface this backend was bound against, so a hybrid wrapper can
/// keep the session's native-surface ownership instead of dropping it when it
/// hands text, images and recovery to the CPU companion.
pub fn SunMetalBackend::native_surface(
  self : SunMetalBackend,
) -> @render.NativeSurface? {
  self.native_surface
}

///|
/// The text system the Metal geometry walk paints with: the CoreText-backed
/// cache bound at bind time. A hybrid session must hand the host this system
/// while Metal is active, or MoUI lays out controls against a different
/// advance table than the one that paints the glyphs.
pub fn SunMetalBackend::text_system(self : SunMetalBackend) -> @core.TextSystem {
  @native_text.native_text_system_with_cache(self.renderer.cache)
}

///|
pub impl @backend.SunBackend for SunMetalBackend with fn sun_backend_kind(_self) {
  @backend.SunBackendKind::SunMetalBackend
}

///|
pub impl @backend.SunBackend for SunMetalBackend with fn sun_backend_capabilities(
  _self,
) {
  metal_feature_capabilities()
}

///|
pub impl @backend.SunBackend for SunMetalBackend with fn sun_backend_resize(
  self,
  metrics,
) {
  match self.native_surface {
    Some(surface) => surface.resize(metrics)
    None => ()
  }
  self.renderer.resize(metrics)
}

///|
pub impl @backend.SunBackend for SunMetalBackend with fn sun_backend_submit(
  self,
  frame,
) {
  self.renderer.render_frame(frame)
}

///|
pub impl @backend.SunBackend for SunMetalBackend with fn sun_backend_recover(
  _self,
) {
  FallbackToCpu
}

///|
pub impl @backend.SunBackend for SunMetalBackend with fn sun_backend_dispose(
  self,
) {
  self.renderer.dispose()
}

///|
pub fn SunMetalBackend::to_renderer_session(
  self : SunMetalBackend,
) -> @render.RendererSession {
  @render.RendererSession::new(
    resize=metrics => @backend.SunBackend::sun_backend_resize(self, metrics),
    render_frame=submission => {
      @backend.SunBackend::sun_backend_submit(self, submission.frame())
    },
    text_system=() => {
      @native_text.native_text_system_with_cache(self.renderer.cache)
    },
    present_count=() => self.renderer.present_count(),
    recover=_reason => @backend.SunBackend::sun_backend_recover(self),
    dispose=() => @backend.SunBackend::sun_backend_dispose(self),
    image_source=self.image_source,
    image_decoder=Some(metal_image_decoder()),
    image_records=() => self.renderer.images.lifecycle.snapshot(),
    image_records_generation=Some(() => {
      self.renderer.images.lifecycle.generation()
    }),
    apply_image_load_completion=completion => {
      apply_metal_image_completion(
        self.renderer.images,
        context=self.renderer.context,
        completion,
      )
    },
    native_surface=self.native_surface,
  )
}

///|
fn MetalRenderer::to_renderer_session(
  self : MetalRenderer,
  native_surface~ : @render.NativeSurface? = None,
) -> @render.RendererSession {
  SunMetalBackend::{
    renderer: self,
    native_surface,
    image_source: self.image_source,
  }.to_renderer_session()
}
