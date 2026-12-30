///|
/// Next valid scalar cursor into a MoonBit string. MoonBit strings index by
/// UTF-16 code unit, so a low surrogate returns no character and must be
/// skipped.
fn ime_next_char_index(text : String, index : Int32) -> Int32 {
  let mut cursor = (index + 1).max(0)
  while cursor < text.length() {
    match text.get_char(cursor) {
      Some(_) => return cursor
      None => cursor = cursor + 1
    }
  }
  text.length()
}

///|
/// Copy a UTF-16 offset range from a MoonBit string without splitting scalar
/// characters.
pub fn ime_slice_text(text : String, start : Int32, end : Int32) -> String {
  let from = start.max(0).min(text.length())
  let to = end.max(from).min(text.length())
  let builder = StringBuilder(capacity=to - from)
  let mut cursor = from
  while cursor < text.length() && cursor < to {
    match text.get_char(cursor) {
      Some(ch) => {
        builder.write_char(ch)
        cursor = ime_next_char_index(text, cursor)
      }
      None => cursor = cursor + 1
    }
  }
  builder.to_string()
}

///|
/// Overlay the current preedit on the captured composition target in the
/// committed buffer.
pub fn ime_display_text(
  committed : String,
  target : @geometry.TextRange,
  preedit : String,
) -> String {
  let prefix = ime_slice_text(committed, 0, target.start)
  let suffix = ime_slice_text(committed, target.end, committed.length())
  prefix + preedit + suffix
}

///|
fn ime_snap_range(
  text : String,
  start : Int32,
  end : Int32,
) -> @geometry.TextRange {
  let normalized = @geometry.TextRange::new(start~, end~).normalized()
  let snapped_start = @text.nearest_grapheme_index(text, normalized.start)
  let snapped_end = @text.nearest_grapheme_index(text, normalized.end)
  if snapped_start <= snapped_end {
    @geometry.TextRange::new(start=snapped_start, end=snapped_end)
  } else {
    @geometry.TextRange::new(start=snapped_end, end=snapped_start)
  }
}

///|
fn ime_range_in_bounds(start : Int32, end : Int32, length : Int32) -> Bool {
  start >= 0 && end >= 0 && start <= length && end <= length
}

///|
fn ime_snapped_caret(text : String, offset : Int32) -> Int32 {
  @text.nearest_grapheme_index(text, offset).max(0).min(text.length())
}
