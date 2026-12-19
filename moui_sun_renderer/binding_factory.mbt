///|
/// Build the one public Sun provider. `SunRendererProvider` owns backend
/// negotiation: Metal on macOS with a compatible native surface, Vulkan next
/// on macOS/Linux/Windows when its probe succeeds, GLES on Linux/Windows after
/// Vulkan and ahead of CPU on Android, then CPU as the guaranteed fallback.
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
      let host_os = sun_host_os()
      let vulkan_probe = if host_os == @backend.SunHostMacos ||
        host_os == @backend.SunHostLinux ||
        host_os == @backend.SunHostWindows {
        Some(@vulkan.vulkan_probe())
      } else {
        None
      }
      let gles_probe = if host_os == @backend.SunHostLinux ||
        host_os == @backend.SunHostWindows ||
        host_os == @backend.SunHostAndroid {
        Some(@gles.gles_probe())
      } else {
        None
      }
      let facts = @backend.SunBackendFacts::new(
        host_os~,
        has_native_surface=surface.native_surface() is Some(_),
        metal_probe_ok=host_os == @backend.SunHostMacos &&
          @metal.metal_device_available(),
        vulkan_probe_ok=match vulkan_probe {
          Some(probe) => probe.status == @vulkan.SunVulkanReady
          None => false
        },
        vulkan_loader_available=match vulkan_probe {
          Some(probe) => probe.status != @vulkan.SunVulkanLoaderMissing
          None => true
        },
        gles_probe_ok=match gles_probe {
          Some(probe) => probe.status == @gles.SunGlesReady
          None => false
        },
        gles_loader_available=match gles_probe {
          Some(probe) => probe.status != @gles.SunGlesLoaderMissing
          None => true
        },
      )
      bind_sun_with(
        facts,
        metal_bind=() => {
          match @metal.SunMetalBackend::bind(surface) {
            Ok(backend) => Ok(backend.to_renderer_session())
            Err(message) => Err(message)
          }
        },
        vulkan_bind=() => {
          let probe = match vulkan_probe {
            Some(probe) => probe
            None => return Err("Vulkan probe was not attempted on this host")
          }
          match @vulkan.SunVulkanBackend::bind_with_probe(surface, probe~) {
            Err(message) => Err(message)
            Ok(vulkan) =>
              match bind_sun_cpu_backend(surface, image_decoder) {
                Err(cpu_error) => {
                  @backend.SunBackend::sun_backend_dispose(vulkan)
                  Err(
                    "Vulkan bound but its CPU text/fallback companion failed: " +
                    cpu_error,
                  )
                }
                Ok(cpu) =>
                  Ok(
                    SunVulkanHybridBackend::new(vulkan, cpu).to_renderer_session(),
                  )
              }
          }
        },
        gles_bind=() => {
          let probe = match gles_probe {
            Some(probe) => probe
            None => return Err("GLES probe was not attempted on this host")
          }
          match @gles.SunGlesBackend::bind_with_probe(surface, probe~) {
            Err(message) => Err(message)
            Ok(gles) =>
              match bind_sun_cpu_backend(surface, image_decoder) {
                Err(cpu_error) => {
                  @backend.SunBackend::sun_backend_dispose(gles)
                  Err(
                    "GLES bound but its CPU text/fallback companion failed: " +
                    cpu_error,
                  )
                }
                Ok(cpu) =>
                  Ok(SunGlesHybridBackend::new(gles, cpu).to_renderer_session())
              }
          }
        },
        cpu_bind=() => bind_sun_cpu(surface, image_decoder),
      )
    },
  )
}

///|
fn sun_host_os() -> @backend.SunHostOs {
  match @host_native.host_os_code() {
    1 => @backend.SunHostMacos
    2 => @backend.SunHostLinux
    3 => @backend.SunHostWindows
    4 => @backend.SunHostAndroid
    _ => @backend.SunHostOther
  }
}

///|
/// Pure negotiation seam: the Metal closure is attempted at most once, and a
/// failed Metal bind binds CPU exactly once. No frame ever retries a backend.
fn bind_sun_with(
  facts : @backend.SunBackendFacts,
  metal_bind~ : () -> Result[@render.RendererSession, String],
  vulkan_bind~ : () -> Result[@render.RendererSession, String],
  gles_bind~ : () -> Result[@render.RendererSession, String] = () => {
    Err("GLES bind was not attempted")
  },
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
    @backend.SunUseVulkan =>
      match vulkan_bind() {
        Ok(session) => Bound(session)
        Err(vulkan_error) =>
          match cpu_bind() {
            Bound(session) => Bound(session)
            Rejected(cpu_error) =>
              Rejected(
                "sun-raster Vulkan bind failed: \{vulkan_error}; CPU fallback rejected: \{cpu_error}",
              )
          }
      }
    @backend.SunUseGles =>
      match gles_bind() {
        Ok(session) => Bound(session)
        Err(gles_error) =>
          match cpu_bind() {
            Bound(session) => Bound(session)
            Rejected(cpu_error) =>
              Rejected(
                "sun-raster GLES bind failed: \{gles_error}; CPU fallback rejected: \{cpu_error}",
              )
          }
      }
    @backend.SunUseCpu(_reason) => cpu_bind()
  }
}

///|
fn bind_sun_cpu_backend(
  surface : @render.HostSurface,
  image_decoder : @render.RendererImageDecoder,
) -> Result[SunCpuBackend, String] {
  guard surface.cpu_present() is Some(host) else {
    return Err("sun-raster requires a CPU presenter")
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
    err => return Err("sun-raster unavailable: " + err.message())
  }
  Ok(backend)
}

///|
fn bind_sun_cpu(
  surface : @render.HostSurface,
  image_decoder : @render.RendererImageDecoder,
) -> @render.RendererBindResult {
  match bind_sun_cpu_backend(surface, image_decoder) {
    Ok(backend) => Bound(backend.to_renderer_session())
    Err(message) => Rejected(message)
  }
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
