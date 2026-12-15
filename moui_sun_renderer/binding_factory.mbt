///|
extern "C" fn sun_host_is_macos_raw() -> Int32 = "moui_sun_host_is_macos"

///|
fn sun_host_is_macos() -> Bool {
  sun_host_is_macos_raw() == 1
}

///|
/// Build the one public Sun provider. `SunRendererProvider` owns backend
/// negotiation: Metal on macOS with a compatible native surface, CPU
/// everywhere else and as the one-shot fallback when Metal bind fails.
pub fn raster() -> @render.RendererProvider {
  let image_decoder = sun_image_decoder()
  let caps = sun_feature_capabilities()
  @render.RendererProvider::new(
    id="sun-raster",
    descriptor=sun_raster_native_descriptor(),
    capabilities=() => caps,
    bind=surface => {
      match @render_common.host_surface_metrics_error(surface) {
        Some(message) => return Rejected(message)
        None => ()
      }
      let host_is_macos = sun_host_is_macos()
      let facts = @backend.SunBackendFacts::new(
        host_is_macos~,
        has_native_surface=surface.native_surface() is Some(_),
        metal_probe_ok=host_is_macos && @metal.metal_device_available(),
      )
      bind_sun_with(
        facts,
        metal_bind=() => {
          match @metal.SunMetalBackend::bind(surface) {
            Ok(backend) => Ok(backend.to_renderer_session())
            Err(message) => Err(message)
          }
        },
        cpu_bind=() => bind_sun_cpu(surface, image_decoder),
      )
    },
  )
}

///|
/// Pure negotiation seam: the Metal closure is attempted at most once, and a
/// failed Metal bind binds CPU exactly once. No frame ever retries a backend.
fn bind_sun_with(
  facts : @backend.SunBackendFacts,
  metal_bind~ : () -> Result[@render.RendererSession, String],
  cpu_bind~ : () -> @render.RendererBindResult,
) -> @render.RendererBindResult {
  match @backend.select_sun_backend(facts) {
    @backend.SunUseMetal =>
      match metal_bind() {
        Ok(session) => Bound(session)
        Err(metal_error) =>
          match cpu_bind() {
            Bound(session) => Bound(session)
            Rejected(cpu_error) =>
              Rejected(
                "sun-raster Metal bind failed: \{metal_error}; CPU fallback rejected: \{cpu_error}",
              )
          }
      }
    @backend.SunUseCpu(_reason) => cpu_bind()
  }
}

///|
fn bind_sun_cpu(
  surface : @render.HostSurface,
  image_decoder : @render.RendererImageDecoder,
) -> @render.RendererBindResult {
  guard surface.cpu_present() is Some(host) else {
    return Rejected("sun-raster requires a CPU presenter")
  }
  let target = SunPresentTarget::new(description=host.description(), present=frame => {
    host.present(
      @render.PixelFrame::new(
        width=frame.width(),
        height=frame.height(),
        row_bytes=frame.row_bytes(),
        scale_factor=frame.scale_factor(),
        pixels=frame.bytes(),
      ),
    )
  })
  let backend = SunCpuBackend::new(
    surface.metrics(),
    target,
    image_source=surface
      .image_source()
      .unwrap_or(@render.HostImageSource::unavailable()),
    image_decoder=Some(image_decoder),
    async_image_loading=true,
  ) catch {
    err => return Rejected("sun-raster unavailable: " + err.message())
  }
  Bound(backend.to_renderer_session())
}

///|
/// Compatibility wrapper for callers that already own a CPU renderer. The
/// provider path goes through `raster()` and bind-time backend negotiation;
/// this retains the previously published helper without exposing a second
/// provider.
pub fn SunRasterRenderer::to_renderer_session(
  self : SunRasterRenderer,
  image_source~ : @render.HostImageSource = @render.HostImageSource::unavailable(),
  image_decoder~ : @render.RendererImageDecoder? = None,
) -> @render.RendererSession {
  SunCpuBackend::from_renderer(self, image_source~, image_decoder~).to_renderer_session()
}

///|
fn sun_image_decoder() -> @render.RendererImageDecoder {
  @render.RendererImageDecoder::new(decode=(source, bytes) => {
    match bytes {
      Some(data) =>
        sun_image_load_completion_from_bytes(source, data, background_io=true)
      None => sun_image_load_completion(source)
    }
  })
}
