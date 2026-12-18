///|
/// wasm-gc CPU raster provider. Drawing runs through the shared MoonBit raster
/// core; presentation goes through `HostSurface`, never softbuffer.
pub struct WebCpuRenderer {
  surface : WebHostSurface
  mut renderer : @sun_renderer.Renderer
  text_system : @sun_text.TextSystem
}

///|
pub fn WebCpuRenderer::new(
  canvas_id : String,
  metrics : @host.HostSurfaceMetrics,
) -> Result[WebCpuRenderer, @host.HostError] {
  let surface = match WebHostSurface::new(canvas_id, metrics) {
    Ok(surface) => surface
    Err(error) => return Err(error)
  }
  let pixels = metrics.pixel_size()
  Ok({
    surface,
    renderer: @sun_renderer.Renderer::new(
      @graphics.Canvas::new(pixels.width, pixels.height),
    ),
    text_system: @sun_text.TextSystem::new(),
  })
}

///|
pub fn WebCpuRenderer::surface(self : WebCpuRenderer) -> WebHostSurface {
  self.surface
}

///|
pub fn WebCpuRenderer::canvas(self : WebCpuRenderer) -> @graphics.Canvas {
  self.renderer.get_canvas()
}

///|
pub fn WebCpuRenderer::renderer(
  self : WebCpuRenderer,
) -> @sun_renderer.Renderer {
  self.renderer
}

///|
pub fn WebCpuRenderer::text_system(
  self : WebCpuRenderer,
) -> @sun_text.TextSystem {
  self.text_system
}

///|
pub fn[S : @host.AssetSource] WebCpuRenderer::register_font_asset(
  self : WebCpuRenderer,
  key : String,
  source : S,
  asset_key : String,
) -> Result[@sun_text.FontFace, @sun_text.FontLoadError] {
  self.text_system.register_font_asset(key, source, asset_key)
}

///|
pub fn WebCpuRenderer::draw_text_face(
  self : WebCpuRenderer,
  face : @sun_text.FontFace,
  text : String,
  x : Double,
  y : Double,
  config : @sun_text.LayoutConfig,
  paint : @graphics.Paint,
) -> Unit {
  self.renderer.draw_text_face(face, text, x, y, config, paint)
}

///|
pub fn WebCpuRenderer::resize(
  self : WebCpuRenderer,
  metrics : @host.HostSurfaceMetrics,
) -> Result[Unit, @host.HostError] {
  match self.surface.resize(metrics) {
    Ok(_) => ()
    Err(error) => return Err(error)
  }
  let pixels = metrics.pixel_size()
  self.renderer = @sun_renderer.Renderer::new(
    @graphics.Canvas::new(pixels.width, pixels.height),
  )
  Ok(())
}

///|
pub fn WebCpuRenderer::present(
  self : WebCpuRenderer,
) -> Result[Unit, @host.HostError] {
  let pixmap = self.renderer.get_canvas().get_pixmap()
  let width = pixmap.get_width()
  let height = pixmap.get_height()
  let frame = @host.RgbaFrame::new(
    width~,
    height~,
    row_bytes=width * 4,
    pixels=pixmap.to_rgba_bytes(),
  )
  self.surface.present_rgba(frame)
}
