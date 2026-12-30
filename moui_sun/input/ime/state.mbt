///|
/// Immutable snapshot of one deterministic IME session state.
#derive(Eq, Debug)
pub(all) struct ImeSessionState {
  revision : Int32
  committed_text : String
  display_text : String
  caret_offset : Int32
  selection : @geometry.TextRange
  active : Bool
  composition_target : @geometry.TextRange
  composition_range : @geometry.TextRange
  preedit : String
  segments : Array[ImeSegment]
  caret_in_preedit : Int32?
  anchor : ImeAnchor
  visual : ImeVisualMapping
}

///|
/// Compact revisioned summary used for deterministic diffs and reports.
#derive(Eq, Debug)
pub(all) struct ImeStateSummary {
  revision : Int32
  active : Bool
  committed_length : Int32
  display_length : Int32
  caret_offset : Int32
  selection_start : Int32
  selection_end : Int32
  composition_target_start : Int32
  composition_target_end : Int32
  composition_start : Int32
  composition_end : Int32
  preedit_length : Int32
  segment_count : Int32
  caret_in_preedit : Int32?
  anchor_status : String
  anchor_reason : String
  visual_caret_index : Int32
  visual_selection_start : Int32
  visual_selection_end : Int32
}

///|
pub fn ImeSessionState::summary(self : ImeSessionState) -> ImeStateSummary {
  {
    revision: self.revision,
    active: self.active,
    committed_length: self.committed_text.length(),
    display_length: self.display_text.length(),
    caret_offset: self.caret_offset,
    selection_start: self.selection.start,
    selection_end: self.selection.end,
    composition_target_start: self.composition_target.start,
    composition_target_end: self.composition_target.end,
    composition_start: self.composition_range.start,
    composition_end: self.composition_range.end,
    preedit_length: self.preedit.length(),
    segment_count: self.segments.length(),
    caret_in_preedit: self.caret_in_preedit,
    anchor_status: self.anchor.status_label(),
    anchor_reason: self.anchor.reason(),
    visual_caret_index: self.visual.caret_visual_index,
    visual_selection_start: self.visual.selection_visual_start,
    visual_selection_end: self.visual.selection_visual_end,
  }
}

///|
/// Revisioned diff between two snapshots. It never guesses across revisions:
/// `from_revision` and `to_revision` are the exact snapshot revisions compared.
#derive(Eq, Debug)
pub(all) struct ImeStateDiff {
  from_revision : Int32
  to_revision : Int32
  changed : Bool
  text_changed : Bool
  caret_changed : Bool
  selection_changed : Bool
  composition_changed : Bool
  preedit_changed : Bool
  segments_changed : Bool
  anchor_changed : Bool
  visual_changed : Bool
}

///|
pub fn ImeStateDiff::between(
  previous : ImeSessionState,
  current : ImeSessionState,
) -> ImeStateDiff {
  let text_changed = previous.committed_text != current.committed_text ||
    previous.display_text != current.display_text
  let caret_changed = previous.caret_offset != current.caret_offset
  let selection_changed = previous.selection != current.selection
  let composition_changed = previous.active != current.active ||
    previous.composition_target != current.composition_target ||
    previous.composition_range != current.composition_range
  let preedit_changed = previous.preedit != current.preedit ||
    previous.caret_in_preedit != current.caret_in_preedit
  let segments_changed = previous.segments != current.segments
  let anchor_changed = previous.anchor != current.anchor
  let visual_changed = previous.visual != current.visual
  let changed = text_changed ||
    caret_changed ||
    selection_changed ||
    composition_changed ||
    preedit_changed ||
    segments_changed ||
    anchor_changed ||
    visual_changed
  {
    from_revision: previous.revision,
    to_revision: current.revision,
    changed,
    text_changed,
    caret_changed,
    selection_changed,
    composition_changed,
    preedit_changed,
    segments_changed,
    anchor_changed,
    visual_changed,
  }
}

///|
fn ime_json_bool(value : Bool) -> String {
  if value {
    "true"
  } else {
    "false"
  }
}

///|
fn ime_json_hex_digit(value : Int32) -> Char {
  if value < 10 {
    ('0'.to_int() + value).unsafe_to_char()
  } else {
    ('a'.to_int() + value - 10).unsafe_to_char()
  }
}

///|
/// Escape and quote a string for stable JSON serialization.
pub fn ime_json_string(value : String) -> String {
  let builder = StringBuilder(capacity=value.length() + 2)
  builder.write_char('"')
  for ch in value {
    match ch {
      '"' => builder.write_string("\\\"")
      '\\' => builder.write_string("\\\\")
      '\n' => builder.write_string("\\n")
      '\r' => builder.write_string("\\r")
      '\t' => builder.write_string("\\t")
      '\u{08}' => builder.write_string("\\b")
      '\u{0C}' => builder.write_string("\\f")
      _ =>
        if ch.to_int() < 0x20 {
          builder.write_string("\\u00")
          builder.write_char(ime_json_hex_digit(ch.to_int() / 16))
          builder.write_char(ime_json_hex_digit(ch.to_int() % 16))
        } else {
          builder.write_char(ch)
        }
    }
  }
  builder.write_char('"')
  builder.to_string()
}

///|
fn ime_json_int(value : Int32) -> String {
  value.to_string()
}

///|
fn ime_json_double(value : Double) -> String {
  value.to_string()
}

///|
fn ime_json_range(range : @geometry.TextRange) -> String {
  "{\"start\":" +
  ime_json_int(range.start) +
  ",\"end\":" +
  ime_json_int(range.end) +
  "}"
}

///|
fn ime_json_optional_int(value : Int32?) -> String {
  match value {
    None => "null"
    Some(number) => ime_json_int(number)
  }
}

///|
fn ime_json_segment(segment : ImeSegment) -> String {
  "{\"start\":" +
  ime_json_int(segment.start) +
  ",\"end\":" +
  ime_json_int(segment.end) +
  ",\"style\":" +
  ime_json_string(segment.style.label()) +
  "}"
}

///|
fn ime_json_segments(segments : Array[ImeSegment]) -> String {
  let builder = StringBuilder(capacity=segments.length() * 48 + 2)
  builder.write_char('[')
  let mut first = true
  for segment in segments {
    if !first {
      builder.write_char(',')
    }
    first = false
    builder.write_string(ime_json_segment(segment))
  }
  builder.write_char(']')
  builder.to_string()
}

///|
fn ime_json_rect(rect : @geometry.Rect) -> String {
  "{\"x\":" +
  ime_json_double(rect.origin.x) +
  ",\"y\":" +
  ime_json_double(rect.origin.y) +
  ",\"width\":" +
  ime_json_double(rect.size.width) +
  ",\"height\":" +
  ime_json_double(rect.size.height) +
  "}"
}

///|
fn ime_json_anchor(anchor : ImeAnchor) -> String {
  match anchor {
    Absent =>
      "{\"status\":\"absent\",\"reason\":" +
      ime_json_string("no renderer geometry supplied") +
      "}"
    Invalid(reason) =>
      "{\"status\":\"invalid\",\"reason\":" + ime_json_string(reason) + "}"
    Present(present) =>
      "{\"status\":\"present\",\"rect\":" +
      ime_json_rect(present.rect) +
      ",\"fromSelection\":" +
      ime_json_bool(present.from_selection) +
      ",\"visualCaretIndex\":" +
      ime_json_int(present.visual_caret_index) +
      ",\"visualSelectionStart\":" +
      ime_json_int(present.visual_selection_start) +
      ",\"visualSelectionEnd\":" +
      ime_json_int(present.visual_selection_end) +
      "}"
  }
}

///|
fn ime_json_visual(visual : ImeVisualMapping) -> String {
  let direction = if visual.base_direction ==
    @text.TextDirection::right_to_left() {
    "rtl"
  } else {
    "ltr"
  }
  "{\"visualText\":" +
  ime_json_string(visual.visual_text) +
  ",\"caretVisualIndex\":" +
  ime_json_int(visual.caret_visual_index) +
  ",\"selectionVisualStart\":" +
  ime_json_int(visual.selection_visual_start) +
  ",\"selectionVisualEnd\":" +
  ime_json_int(visual.selection_visual_end) +
  ",\"baseDirection\":" +
  ime_json_string(direction) +
  ",\"visualOrderDiffers\":" +
  ime_json_bool(visual.visual_order_differs) +
  "}"
}

///|
/// Deterministic JSON serialization for a full session snapshot.
pub fn ImeSessionState::to_json(self : ImeSessionState) -> String {
  "{\"revision\":" +
  ime_json_int(self.revision) +
  ",\"committedText\":" +
  ime_json_string(self.committed_text) +
  ",\"displayText\":" +
  ime_json_string(self.display_text) +
  ",\"caretOffset\":" +
  ime_json_int(self.caret_offset) +
  ",\"selection\":" +
  ime_json_range(self.selection) +
  ",\"active\":" +
  ime_json_bool(self.active) +
  ",\"compositionTarget\":" +
  ime_json_range(self.composition_target) +
  ",\"compositionRange\":" +
  ime_json_range(self.composition_range) +
  ",\"preedit\":" +
  ime_json_string(self.preedit) +
  ",\"segments\":" +
  ime_json_segments(self.segments) +
  ",\"caretInPreedit\":" +
  ime_json_optional_int(self.caret_in_preedit) +
  ",\"anchor\":" +
  ime_json_anchor(self.anchor) +
  ",\"visual\":" +
  ime_json_visual(self.visual) +
  "}"
}

///|
pub fn ImeSessionState::to_report_json(self : ImeSessionState) -> String {
  "{\"kind\":\"moui-sun-ime-core-state\",\"schemaVersion\":1,\"state\":" +
  self.to_json() +
  "}"
}

///|
pub fn ImeStateSummary::to_json(self : ImeStateSummary) -> String {
  "{\"revision\":" +
  ime_json_int(self.revision) +
  ",\"active\":" +
  ime_json_bool(self.active) +
  ",\"committedLength\":" +
  ime_json_int(self.committed_length) +
  ",\"displayLength\":" +
  ime_json_int(self.display_length) +
  ",\"caretOffset\":" +
  ime_json_int(self.caret_offset) +
  ",\"selection\":{\"start\":" +
  ime_json_int(self.selection_start) +
  ",\"end\":" +
  ime_json_int(self.selection_end) +
  "},\"compositionTarget\":{\"start\":" +
  ime_json_int(self.composition_target_start) +
  ",\"end\":" +
  ime_json_int(self.composition_target_end) +
  "},\"compositionRange\":{\"start\":" +
  ime_json_int(self.composition_start) +
  ",\"end\":" +
  ime_json_int(self.composition_end) +
  "},\"preeditLength\":" +
  ime_json_int(self.preedit_length) +
  ",\"segmentCount\":" +
  ime_json_int(self.segment_count) +
  ",\"caretInPreedit\":" +
  ime_json_optional_int(self.caret_in_preedit) +
  ",\"anchorStatus\":" +
  ime_json_string(self.anchor_status) +
  ",\"anchorReason\":" +
  ime_json_string(self.anchor_reason) +
  ",\"visualCaretIndex\":" +
  ime_json_int(self.visual_caret_index) +
  ",\"visualSelectionStart\":" +
  ime_json_int(self.visual_selection_start) +
  ",\"visualSelectionEnd\":" +
  ime_json_int(self.visual_selection_end) +
  "}"
}

///|
pub fn ImeStateDiff::to_json(self : ImeStateDiff) -> String {
  "{\"fromRevision\":" +
  ime_json_int(self.from_revision) +
  ",\"toRevision\":" +
  ime_json_int(self.to_revision) +
  ",\"changed\":" +
  ime_json_bool(self.changed) +
  ",\"textChanged\":" +
  ime_json_bool(self.text_changed) +
  ",\"caretChanged\":" +
  ime_json_bool(self.caret_changed) +
  ",\"selectionChanged\":" +
  ime_json_bool(self.selection_changed) +
  ",\"compositionChanged\":" +
  ime_json_bool(self.composition_changed) +
  ",\"preeditChanged\":" +
  ime_json_bool(self.preedit_changed) +
  ",\"segmentsChanged\":" +
  ime_json_bool(self.segments_changed) +
  ",\"anchorChanged\":" +
  ime_json_bool(self.anchor_changed) +
  ",\"visualChanged\":" +
  ime_json_bool(self.visual_changed) +
  "}"
}
