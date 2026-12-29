///|
/// Text direction
#derive(Eq, Debug)
pub enum TextDirection {
  LeftToRight
  RightToLeft
}

///|
pub extend TextDirection with Debug::{to_repr}

///|
pub extend TextDirection with Eq::{not_equal, equal}

///|
/// Left-to-right text direction.
pub fn TextDirection::left_to_right() -> TextDirection {
  LeftToRight
}

///|
/// Right-to-left text direction.
pub fn TextDirection::right_to_left() -> TextDirection {
  RightToLeft
}

///|
/// Text script (ISO 15924 code)
#derive(Eq, Debug)
struct Script {
  tag : String
}

///|
pub extend Script with Debug::{to_repr}

///|
pub extend Script with Eq::{not_equal, equal}

///|
/// Common scripts
pub fn Script::latin() -> Script {
  { tag: "Latn", }
}

///|
pub fn Script::cyrillic() -> Script {
  { tag: "Cyrl", }
}

///|
pub fn Script::cjk() -> Script {
  { tag: "Hani", }
}

///|
/// Get the ISO 15924 script tag.
pub fn Script::get_tag(self : Script) -> String {
  self.tag
}

///|
/// Shaping buffer for text layout
#derive(Debug)
struct ShapingBuffer {
  text : String
  direction : TextDirection
  script : Script
  font_size : Double
}

///|
pub extend ShapingBuffer with Debug::{to_repr}

///|
/// Create a new shaping buffer
pub fn ShapingBuffer::new(
  text : String,
  direction~ : TextDirection = LeftToRight,
  script~ : Script = Script::latin(),
  font_size~ : Double = 16.0,
) -> ShapingBuffer {
  { text, direction, script, font_size, }
}

///|
/// Get the text being shaped.
pub fn ShapingBuffer::get_text(self : ShapingBuffer) -> String {
  self.text
}

///|
/// Get the shaping direction.
pub fn ShapingBuffer::get_direction(self : ShapingBuffer) -> TextDirection {
  self.direction
}

///|
/// Get the shaping script.
pub fn ShapingBuffer::get_script(self : ShapingBuffer) -> Script {
  self.script
}

///|
/// Get the requested shaping font size.
pub fn ShapingBuffer::get_font_size(self : ShapingBuffer) -> Double {
  self.font_size
}

///|
/// Shape text into glyphs (simplified implementation). Grapheme clusters
/// stay atomic: the first scalar of a cluster carries the advance and later
/// scalars (combining marks, variation selectors, ZWJ continuations) share
/// the cluster start with zero advance. In a real implementation, this would
/// use the font data to perform OpenType shaping.
pub fn ShapingBuffer::shape(
  self : ShapingBuffer,
  _font : FontData,
) -> ShapedText {
  let glyphs = []
  let positions = []
  let mut total_width = 0

  for cluster in segment_graphemes(self.text) {
    let cluster_start = cluster.get_start_index()
    let mut cursor = cluster_start
    let mut first_in_cluster = true
    while cursor < cluster.get_end_index() {
      match self.text.get_char(cursor) {
        Some(_) => {
          let char_width = if first_in_cluster {
            (self.font_size * 0.6).to_int()
          } else {
            0
          }
          first_in_cluster = false
          glyphs.push(
            GlyphInfo::new(
              glyph_id=GlyphId::new(cluster_start),
              cluster=cluster_start,
            ),
          )
          positions.push(
            GlyphPosition::new(
              glyph_id=GlyphId::new(cluster_start),
              x_advance=char_width,
              y_advance=0,
              x_offset=0,
              y_offset=0,
            ),
          )
          total_width = total_width + char_width
          cursor = next_text_char_index(self.text, cursor)
        }
        None => cursor = cursor + 1
      }
    }
  }
  if self.direction is RightToLeft {
    let reversed_glyphs = []
    let reversed_positions = []
    for index in 0..<glyphs.length() {
      reversed_glyphs.push(glyphs[glyphs.length() - 1 - index])
      reversed_positions.push(positions[positions.length() - 1 - index])
    }
    {
      glyphs: reversed_glyphs,
      positions: reversed_positions,
      width: total_width,
    }
  } else {
    { glyphs, positions, width: total_width, }
  }
}
