///|
/// 2D point with floating point coordinates.
#derive(Eq, Debug, ToJson)
pub(all) struct Point {
  x : Double
  y : Double
}

///|
pub extend Point with Debug::{to_repr}

///|
pub extend Point with Eq::{not_equal, equal}

///|
pub extend Point with ToJson::{to_json}

///|
pub fn Point::new(x~ : Double, y~ : Double) -> Point {
  { x, y, }
}

///|
/// 2D size (width and height).
#derive(Eq, Debug, ToJson)
pub(all) struct Size {
  width : Double
  height : Double
}

///|
pub extend Size with Debug::{to_repr}

///|
pub extend Size with Eq::{not_equal, equal}

///|
pub extend Size with ToJson::{to_json}

///|
pub fn Size::new(width~ : Double, height~ : Double) -> Size {
  { width, height, }
}

///|
/// 2D rectangle defined by origin and size.
#derive(Eq, Debug, ToJson)
pub(all) struct Rect {
  origin : Point
  size : Size
}

///|
pub extend Rect with Debug::{to_repr}

///|
pub extend Rect with Eq::{not_equal, equal}

///|
pub extend Rect with ToJson::{to_json}

///|
pub fn Rect::new(
  x~ : Double,
  y~ : Double,
  width~ : Double,
  height~ : Double,
) -> Rect {
  { origin: Point::new(x~, y~), size: Size::new(width~, height~), }
}

///|
/// Half-open UTF-16 code-unit offset range into a text buffer.
#derive(Eq, Debug, ToJson)
pub(all) struct TextRange {
  start : Int32
  end : Int32
}

///|
pub extend TextRange with Debug::{to_repr}

///|
pub extend TextRange with Eq::{not_equal, equal}

///|
pub extend TextRange with ToJson::{to_json}

///|
pub fn TextRange::new(start~ : Int32, end~ : Int32) -> TextRange {
  { start, end, }
}

///|
pub fn TextRange::collapsed(index : Int32) -> TextRange {
  { start: index, end: index, }
}

///|
pub fn TextRange::normalized(self : TextRange) -> TextRange {
  if self.start <= self.end {
    self
  } else {
    { start: self.end, end: self.start, }
  }
}

///|
pub fn TextRange::is_collapsed(self : TextRange) -> Bool {
  self.start == self.end
}
