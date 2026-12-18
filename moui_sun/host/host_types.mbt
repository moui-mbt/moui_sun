///|
/// Pixel dimensions reported by a host adapter.
#derive(Eq, Debug)
pub(all) struct HostPixelSize {
  width : Int32
  height : Int32
}

///|
pub fn HostPixelSize::new(width : Int32, height : Int32) -> HostPixelSize {
  { width: width.max(0), height: height.max(0), }
}

///|
pub fn HostPixelSize::get_width(self : HostPixelSize) -> Int32 {
  self.width
}

///|
pub fn HostPixelSize::get_height(self : HostPixelSize) -> Int32 {
  self.height
}

///|
/// Logical host size plus its device scale factor.
///
/// Native CPU presenters consume pixel dimensions, while desktop and mobile
/// hosts think in logical points. Keeping both in one value makes the
/// conversion explicit and testable instead of letting every caller round
/// independently.
#derive(Eq, Debug)
pub(all) struct HostSurfaceMetrics {
  logical_width : Int32
  logical_height : Int32
  scale : Double
}

///|
pub fn HostSurfaceMetrics::new(
  logical_width~ : Int32,
  logical_height~ : Int32,
  scale~ : Double = 1.0,
) -> HostSurfaceMetrics {
  {
    logical_width: logical_width.max(0),
    logical_height: logical_height.max(0),
    scale: scale.max(0.0),
  }
}

///|
/// Convert logical dimensions to the pixel dimensions a presenter uploads.
pub fn HostSurfaceMetrics::pixel_size(
  self : HostSurfaceMetrics,
) -> HostPixelSize {
  let width = (self.logical_width.to_double() * self.scale)
    .round()
    .to_int()
    .max(0)
  let height = (self.logical_height.to_double() * self.scale)
    .round()
    .to_int()
    .max(0)
  HostPixelSize::new(width, height)
}

///|
pub fn HostSurfaceMetrics::get_logical_width(
  self : HostSurfaceMetrics,
) -> Int32 {
  self.logical_width
}

///|
pub fn HostSurfaceMetrics::get_logical_height(
  self : HostSurfaceMetrics,
) -> Int32 {
  self.logical_height
}

///|
pub fn HostSurfaceMetrics::get_scale(self : HostSurfaceMetrics) -> Double {
  self.scale
}

///|
/// One RGBA frame offered to a host presenter.
#derive(Debug)
pub struct RgbaFrame {
  width : Int32
  height : Int32
  row_bytes : Int32
  pixels : Bytes
}

///|
pub fn RgbaFrame::new(
  width~ : Int32,
  height~ : Int32,
  row_bytes~ : Int32,
  pixels~ : Bytes,
) -> RgbaFrame {
  { width, height, row_bytes, pixels, }
}

///|
pub fn RgbaFrame::get_width(self : RgbaFrame) -> Int32 {
  self.width
}

///|
pub fn RgbaFrame::get_height(self : RgbaFrame) -> Int32 {
  self.height
}

///|
pub fn RgbaFrame::get_row_bytes(self : RgbaFrame) -> Int32 {
  self.row_bytes
}

///|
pub fn RgbaFrame::get_pixels(self : RgbaFrame) -> Bytes {
  self.pixels
}

///|
/// Typed failures returned by a host adapter. Present failures keep the
/// existing `PresentError` value instead of flattening it into a string, so
/// native parity tests can compare the same error text and variant.
#derive(Eq, Debug)
pub(all) enum HostError {
  UnsupportedHost(String)
  PresentFailed(@graphics.PresentError)
  PresentBackendFailed(String)
  PlatformFontQueryFailed(String)
  PlatformFontRegisterFailed(String)
}

///|
/// Asset lookup failures never throw through the renderer.
#derive(Eq, Debug)
pub(all) enum AssetError {
  MissingAsset(String)
  UnreadableAsset(String, String)
}
