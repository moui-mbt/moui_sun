///|
/// Canvas2D host surface. Logical metrics are mapped to device pixels by the
/// shared host contract; presentation copies RGBA words into the JS frame
/// buffer and commits with `putImageData`.
pub struct WebHostSurface {
  canvas : WebCanvas
  mut metrics : @host.HostSurfaceMetrics
  mut present_count : Int32
}

///|
pub fn WebHostSurface::new(
  canvas_id : String,
  metrics : @host.HostSurfaceMetrics,
) -> Result[WebHostSurface, @host.HostError] {
  let pixels = metrics.pixel_size()
  let canvas = web_create_canvas(
    @host_web.string_to_web(canvas_id),
    pixels.width.to_int(),
    pixels.height.to_int(),
  )
  if !web_canvas_is_valid(canvas) {
    return Err(@host.UnsupportedHost("canvas2d canvas could not be created"))
  }
  Ok({ canvas, metrics, present_count: 0, })
}

///|
pub fn WebHostSurface::canvas(self : WebHostSurface) -> WebCanvas {
  self.canvas
}

///|
pub fn WebHostSurface::metrics(
  self : WebHostSurface,
) -> @host.HostSurfaceMetrics {
  self.metrics
}

///|
pub fn WebHostSurface::present_count(self : WebHostSurface) -> Int32 {
  self.present_count
}

///|
pub fn WebHostSurface::resize(
  self : WebHostSurface,
  metrics : @host.HostSurfaceMetrics,
) -> Result[Unit, @host.HostError] {
  let pixels = metrics.pixel_size()
  web_resize_canvas(self.canvas, pixels.width.to_int(), pixels.height.to_int())
  self.metrics = metrics
  Ok(())
}

///|
pub fn WebHostSurface::present_rgba(
  self : WebHostSurface,
  frame : @host.RgbaFrame,
) -> Result[Unit, @host.HostError] {
  match @host.validate_rgba_frame(self.metrics, frame) {
    Ok(_) => ()
    Err(error) => return Err(error)
  }
  let width = frame.get_width()
  let height = frame.get_height()
  let row_bytes = frame.get_row_bytes()
  let pixels = frame.get_pixels()
  let web_frame = web_begin_frame(self.canvas, width.to_int(), height.to_int())
  for row in 0..<height {
    let row_offset = row * row_bytes
    let mut x = 0
    while x < width {
      let offset = row_offset + x * 4
      let word = pixels[offset].to_int().land(0xFF) |
        (pixels[offset + 1].to_int().land(0xFF) << 8) |
        (pixels[offset + 2].to_int().land(0xFF) << 16) |
        (pixels[offset + 3].to_int().land(0xFF) << 24)
      web_frame_write_word(web_frame, (row * width + x) * 4, word)
      x = x + 1
    }
  }
  let present_status = web_present_frame_status(web_frame)
  if present_status != 0 {
    return Err(@host.UnsupportedHost("canvas2d frame presentation failed"))
  }
  self.present_count = self.present_count + 1
  Ok(())
}

///|
pub impl @host.HostSurface for WebHostSurface with fn host_metrics(self) {
  self.metrics
}

///|
pub impl @host.HostSurface for WebHostSurface with fn host_pixel_size(self) {
  self.metrics.pixel_size()
}

///|
pub impl @host.HostSurface for WebHostSurface with fn host_resize(self, metrics) {
  self.resize(metrics)
}

///|
pub impl @host.HostSurface for WebHostSurface with fn host_present_rgba(
  self,
  frame,
) {
  self.present_rgba(frame)
}
