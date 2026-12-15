///|
#derive(Debug)
pub struct SunPixelFrame {
  priv width : Int32
  priv height : Int32
  priv row_bytes : Int32
  priv scale_factor : Double
  /// Borrowed canvas pixels, in top-down RGBA row order. A frame handed to the
  /// present callback is valid until the next render mutates the canvas; use
  /// `snapshot()` when the frame must outlive that callback.
  priv pixels : FixedArray[Byte]
}

///|
pub extend SunPixelFrame with Debug::{to_repr}

///|
/// CPU present target. The callback must consume `frame` synchronously; the
/// pixels are a borrowed view of the renderer canvas and are invalidated by the
/// next render. Use `SunPixelFrame::snapshot()` to retain a frame.
pub struct SunPresentTarget {
  description : String
  present : (SunPixelFrame) -> Bool
  /// Optional damaged-rect submission. Presenters that retain their previous
  /// frame can consume only the supplied device-space rectangles; the frame
  /// still exposes the full canvas for context. When absent, damaged frames
  /// fall back to the full-frame `present` callback.
  present_rects : ((SunPixelFrame, Array[@sun_graphics.PixelRect]) -> Bool)?
}

///|
#derive(Eq, Debug, ToJson)
pub struct SunUnsupportedCommandDiagnostic {
  priv command : String
  priv reason : String
}

///|
pub fn SunUnsupportedCommandDiagnostic::command(
  self : SunUnsupportedCommandDiagnostic,
) -> String {
  self.command
}

///|
pub fn SunUnsupportedCommandDiagnostic::reason(
  self : SunUnsupportedCommandDiagnostic,
) -> String {
  self.reason
}

///|
pub extend SunUnsupportedCommandDiagnostic with Debug::{to_repr}

///|
pub extend SunUnsupportedCommandDiagnostic with Eq::{not_equal, equal}

///|
pub extend SunUnsupportedCommandDiagnostic with ToJson::{to_json}

///|
pub fn SunPresentTarget::new(
  description~ : String,
  present~ : (SunPixelFrame) -> Bool,
  present_rects~ : ((SunPixelFrame, Array[@sun_graphics.PixelRect]) -> Bool)? = None,
) -> SunPresentTarget {
  { description, present, present_rects, }
}

///|
pub fn SunPixelFrame::width(self : SunPixelFrame) -> Int32 {
  self.width
}

///|
pub fn SunPixelFrame::height(self : SunPixelFrame) -> Int32 {
  self.height
}

///|
pub fn SunPixelFrame::row_bytes(self : SunPixelFrame) -> Int32 {
  self.row_bytes
}

///|
pub fn SunPixelFrame::scale_factor(self : SunPixelFrame) -> Double {
  self.scale_factor
}

///|
pub fn SunPixelFrame::pixels(self : SunPixelFrame) -> FixedArray[Byte] {
  self.pixels
}

///|
pub fn SunPixelFrame::bytes(self : SunPixelFrame) -> Bytes {
  self.pixels.unsafe_reinterpret_as_bytes()
}

///|
/// Copy the borrowed frame into independent pixel storage.
///
/// Present targets receive a zero-copy view of the renderer canvas. Code that
/// stores frames across renders (golden collection, screenshots, recording)
/// must call this once per captured frame.
pub fn SunPixelFrame::snapshot(self : SunPixelFrame) -> SunPixelFrame {
  let source = self.pixels
  let copied : FixedArray[Byte] = FixedArray::make(source.length(), 0)
  FixedArray::unsafe_blit(copied, 0, source, 0, source.length())
  {
    width: self.width,
    height: self.height,
    row_bytes: self.row_bytes,
    scale_factor: self.scale_factor,
    pixels: copied,
  }
}
