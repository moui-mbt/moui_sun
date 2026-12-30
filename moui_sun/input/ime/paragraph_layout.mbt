///|
/// Paragraph layout snapshot supplied by a text provider for candidate-window
/// anchoring. Vendored from `wzzc-dev/moui/core`'s
/// `TextParagraphLayoutResult` family so `moui_sun/input/ime` no longer
/// depends on `moui/core`; field names and the `caret_rect_at` /
/// `selection_rects` behavior are preserved verbatim.
#derive(Eq, Debug, ToJson)
pub(all) struct TextParagraphLineMetrics {
  line_index : Int32
  text_range : @geometry.TextRange
  origin : @geometry.Point
  size : @geometry.Size
  baseline : Double
}

///|
pub extend TextParagraphLineMetrics with Debug::{to_repr}

///|
pub extend TextParagraphLineMetrics with Eq::{not_equal, equal}

///|
pub extend TextParagraphLineMetrics with ToJson::{to_json}

///|
#derive(Eq, Debug, ToJson)
pub(all) struct TextParagraphVisualOrderMetadata {
  logical_text : String
  visual_text : String
  logical_cluster_count : Int32
  visual_cluster_count : Int32
  segment_count : Int32
  glyph_count : Int32
  visual_order_differs : Bool
  bidi_visual_order_ready : Bool
}

///|
pub extend TextParagraphVisualOrderMetadata with Debug::{to_repr}

///|
pub extend TextParagraphVisualOrderMetadata with Eq::{not_equal, equal}

///|
pub extend TextParagraphVisualOrderMetadata with ToJson::{to_json}

///|
#derive(Eq, Debug, ToJson)
pub(all) struct TextParagraphLayoutMetadata {
  text_system_id : String
  paragraph_layout_available : Bool
  line_metrics_available : Bool
  selection_rects_available : Bool
  hit_test_available : Bool
  native_paragraph_ready : Bool
  bidi_visual_order_ready : Bool
}

///|
pub extend TextParagraphLayoutMetadata with Debug::{to_repr}

///|
pub extend TextParagraphLayoutMetadata with Eq::{not_equal, equal}

///|
pub extend TextParagraphLayoutMetadata with ToJson::{to_json}

///|
#derive(Eq, Debug, ToJson)
pub(all) struct TextParagraphLayoutResult {
  text : String
  size : @geometry.Size
  baseline : Double
  lines : Array[TextParagraphLineMetrics]
  caret_rects : Array[@geometry.Rect]
  visual_order : TextParagraphVisualOrderMetadata
  metadata : TextParagraphLayoutMetadata
}

///|
pub extend TextParagraphLayoutResult with Debug::{to_repr}

///|
pub extend TextParagraphLayoutResult with Eq::{not_equal, equal}

///|
pub extend TextParagraphLayoutResult with ToJson::{to_json}

///|
pub fn TextParagraphLayoutResult::line_count(
  self : TextParagraphLayoutResult,
) -> Int32 {
  self.lines.length()
}

///|
pub fn TextParagraphLayoutResult::caret_rect_at(
  self : TextParagraphLayoutResult,
  offset : Int32,
) -> @geometry.Rect {
  if self.caret_rects.is_empty() {
    return @geometry.Rect::new(x=0.0, y=0.0, width=1.0, height=0.0)
  }
  let offset = @text.nearest_grapheme_index(self.text, offset)
  self.caret_rects[offset.max(0).min(self.caret_rects.length() - 1)]
}

///|
pub fn TextParagraphLayoutResult::selection_rects(
  self : TextParagraphLayoutResult,
  range : @geometry.TextRange,
) -> Array[@geometry.Rect] {
  let normalized = ime_normalize_grapheme_range(self.text, range)
  if normalized.is_collapsed() {
    return [self.caret_rect_at(normalized.start)]
  }
  let rects : Array[@geometry.Rect] = []
  for line in self.lines {
    let start = normalized.start.max(line.text_range.start)
    let end = normalized.end.min(line.text_range.end)
    if start < end {
      let start_rect = self.caret_rect_at(start)
      let end_rect = self.caret_rect_at(end)
      let x0 = start_rect.origin.x.min(end_rect.origin.x)
      let x1 = start_rect.origin.x.max(end_rect.origin.x)
      rects.push(
        @geometry.Rect::new(
          x=x0,
          y=line.origin.y,
          width=(x1 - x0).max(1.0),
          height=line.size.height,
        ),
      )
    }
  }
  rects
}

///|
/// Normalize a range to grapheme boundaries the way `moui/core`'s
/// `normalize_grapheme_range` does: a collapsed range snaps to the nearest
/// boundary, otherwise the start floors and the end ceils. `moui_sun/text`'s
/// helpers use UTF-16 code-unit indices, matching the core types.
fn ime_normalize_grapheme_range(
  text : String,
  range : @geometry.TextRange,
) -> @geometry.TextRange {
  let normalized = range.normalized()
  if normalized.is_collapsed() {
    @geometry.TextRange::collapsed(
      @text.nearest_grapheme_index(text, normalized.start),
    )
  } else {
    @geometry.TextRange::new(
      start=@text.snap_grapheme_index(text, normalized.start),
      end=@text.ceil_grapheme_index(text, normalized.end),
    )
  }
}
