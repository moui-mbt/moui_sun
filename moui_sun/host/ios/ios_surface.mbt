///|
/// Row orientation of an `RgbaFrame` handed to the iOS surface.
///
/// Sun frames are top-down. `BottomUp` exists so a host that receives a
/// vertically flipped native buffer can still present it right-side up instead
/// of silently drawing an inverted image.
#derive(Eq, Debug)
pub(all) enum IosFrameOrientation {
  TopDown
  BottomUp
}

///|
pub fn IosFrameOrientation::code(self : IosFrameOrientation) -> Int32 {
  match self {
    TopDown => 0
    BottomUp => 1
  }
}

///|
/// CPU presentation surface for an iOS `UIView` plus `CALayer`.
///
/// The adapter owns the two platform handles as opaque `uintptr_t` values. The
/// Objective-C implementation validates them, applies the logical frame and
/// `contentsScale`, and assigns every presented `RgbaFrame` as a premultiplied
/// RGBA `CGImage` to `CALayer.contents`. No Metal or GPU path is implied.
pub struct IosHostSurface {
  view_handle : UInt64
  layer_handle : UInt64
  mut metrics : @host.HostSurfaceMetrics
  orientation : IosFrameOrientation
}

///|
extern "C" fn moui_ios_surface_prepare(
  view_handle : UInt64,
  layer_handle : UInt64,
  logical_width : Int32,
  logical_height : Int32,
  scale : Double,
  orientation : Int32,
) -> Int32 = "moui_ios_surface_prepare"

///|
extern "C" fn moui_ios_surface_resize(
  view_handle : UInt64,
  layer_handle : UInt64,
  logical_width : Int32,
  logical_height : Int32,
  scale : Double,
  orientation : Int32,
) -> Int32 = "moui_ios_surface_resize"

///|
#borrow(pixels)
extern "C" fn moui_ios_surface_present_rgba(
  layer_handle : UInt64,
  width : Int32,
  height : Int32,
  row_bytes : Int32,
  pixels : Bytes,
  orientation : Int32,
) -> Int32 = "moui_ios_surface_present_rgba"

///|
pub fn IosHostSurface::attach(
  view_handle : UInt64,
  layer_handle : UInt64,
  metrics : @host.HostSurfaceMetrics,
  orientation~ : IosFrameOrientation = TopDown,
) -> Result[IosHostSurface, @host.HostError] {
  let pixels = metrics.pixel_size()
  if view_handle == 0 ||
    layer_handle == 0 ||
    metrics.get_logical_width() <= 0 ||
    metrics.get_logical_height() <= 0 ||
    pixels.get_width() <= 0 ||
    pixels.get_height() <= 0 ||
    metrics.get_scale() <= 0.0 {
    return Err(@host.UnsupportedHost("ios"))
  }
  let status = moui_ios_surface_prepare(
    view_handle,
    layer_handle,
    metrics.get_logical_width(),
    metrics.get_logical_height(),
    metrics.get_scale(),
    orientation.code(),
  )
  if status != 0 {
    return Err(@host.UnsupportedHost("ios"))
  }
  Ok({ view_handle, layer_handle, metrics, orientation, })
}

///|
pub fn IosHostSurface::metrics(
  self : IosHostSurface,
) -> @host.HostSurfaceMetrics {
  self.metrics
}

///|
pub fn IosHostSurface::pixel_size(self : IosHostSurface) -> @host.HostPixelSize {
  self.metrics.pixel_size()
}

///|
pub fn IosHostSurface::view_handle(self : IosHostSurface) -> UInt64 {
  self.view_handle
}

///|
pub fn IosHostSurface::layer_handle(self : IosHostSurface) -> UInt64 {
  self.layer_handle
}

///|
pub fn IosHostSurface::orientation(
  self : IosHostSurface,
) -> IosFrameOrientation {
  self.orientation
}

///|
pub fn IosHostSurface::resize(
  self : IosHostSurface,
  metrics : @host.HostSurfaceMetrics,
) -> Result[Unit, @host.HostError] {
  let pixels = metrics.pixel_size()
  if metrics.get_logical_width() <= 0 ||
    metrics.get_logical_height() <= 0 ||
    pixels.get_width() <= 0 ||
    pixels.get_height() <= 0 ||
    metrics.get_scale() <= 0.0 {
    return Err(@host.UnsupportedHost("ios"))
  }
  let status = moui_ios_surface_resize(
    self.view_handle,
    self.layer_handle,
    metrics.get_logical_width(),
    metrics.get_logical_height(),
    metrics.get_scale(),
    self.orientation.code(),
  )
  if status != 0 {
    return Err(
      @host.PresentBackendFailed("iOS CALayer resize failed (status \{status})"),
    )
  }
  self.metrics = metrics
  Ok(())
}

///|
pub fn IosHostSurface::present_rgba(
  self : IosHostSurface,
  frame : @host.RgbaFrame,
) -> Result[Unit, @host.HostError] {
  match @host.validate_rgba_frame(self.metrics, frame) {
    Ok(_) => ()
    Err(error) => return Err(error)
  }
  let status = moui_ios_surface_present_rgba(
    self.layer_handle,
    frame.get_width(),
    frame.get_height(),
    frame.get_row_bytes(),
    frame.get_pixels(),
    self.orientation.code(),
  )
  match status {
    0 => Ok(())
    1 =>
      Err(
        @host.PresentBackendFailed(
          "iOS CALayer is not attached or the frame is invalid",
        ),
      )
    2 =>
      Err(
        @host.PresentBackendFailed(
          "iOS CGImage creation failed for the presented frame",
        ),
      )
    3 =>
      Err(
        @host.PresentBackendFailed(
          "iOS surface received an unsupported frame orientation",
        ),
      )
    _ =>
      Err(
        @host.PresentBackendFailed(
          "iOS CALayer present failed (status \{status})",
        ),
      )
  }
}

///|
pub impl @host.HostSurface for IosHostSurface with fn host_metrics(self) {
  self.metrics
}

///|
pub impl @host.HostSurface for IosHostSurface with fn host_pixel_size(self) {
  self.metrics.pixel_size()
}

///|
pub impl @host.HostSurface for IosHostSurface with fn host_resize(self, metrics) {
  self.resize(metrics)
}

///|
pub impl @host.HostSurface for IosHostSurface with fn host_present_rgba(
  self,
  frame,
) {
  self.present_rgba(frame)
}
