///|
/// Candidate-window anchor result. A session never invents coordinates when it
/// has no renderer geometry.
#derive(Eq, Debug)
pub(all) enum ImeAnchorStatus {
  Absent
  Invalid(String)
  Present
}

///|
pub fn ImeAnchorStatus::label(self : ImeAnchorStatus) -> String {
  match self {
    Absent => "absent"
    Invalid(_) => "invalid"
    Present => "present"
  }
}

///|
/// Valid candidate-window anchor derived from caret or selection geometry.
/// Logical and visual indices refer to the current display buffer.
#derive(Eq, Debug)
pub(all) struct ImeAnchorPresent {
  rect : @geometry.Rect
  from_selection : Bool
  visual_caret_index : Int32
  visual_selection_start : Int32
  visual_selection_end : Int32
}

///|
/// Typed anchor result. `Invalid` names why supplied geometry could not be
/// used; `Absent` means no renderer geometry exists.
#derive(Eq, Debug)
pub(all) enum ImeAnchor {
  Absent
  Invalid(String)
  Present(ImeAnchorPresent)
}

///|
pub fn ImeAnchor::status(self : ImeAnchor) -> ImeAnchorStatus {
  match self {
    Absent => Absent
    Invalid(_) => Invalid("supplied geometry is invalid")
    Present(_) => Present
  }
}

///|
pub fn ImeAnchor::status_label(self : ImeAnchor) -> String {
  match self {
    Absent => "absent"
    Invalid(_) => "invalid"
    Present(_) => "present"
  }
}

///|
pub fn ImeAnchor::reason(self : ImeAnchor) -> String {
  match self {
    Absent => "no renderer geometry supplied"
    Invalid(reason) => reason
    Present(_) => ""
  }
}

///|
pub fn ImeAnchor::rect(self : ImeAnchor) -> @geometry.Rect? {
  match self {
    Present(present) => Some(present.rect)
    Invalid(_) | Absent => None
  }
}

///|
/// Renderer geometry supplied to an anchor request. `available=false` is the
/// portable absent form when no renderer layout exists.
#derive(Eq, Debug)
pub(all) struct ImeGeometry {
  available : Bool
  text : String
  caret_rect : @geometry.Rect?
  selection_rects : Array[@geometry.Rect]
}

///|
pub fn ImeGeometry::unavailable() -> ImeGeometry {
  { available: false, text: "", caret_rect: None, selection_rects: [], }
}

///|
pub fn ImeGeometry::new(
  caret_rect : @geometry.Rect?,
  selection_rects~ : Array[@geometry.Rect] = [],
  text~ : String,
) -> ImeGeometry {
  let available = match caret_rect {
    Some(_) => true
    None => selection_rects.length() > 0
  }
  { available, text, caret_rect, selection_rects, }
}

///|
/// Build geometry only from a paragraph layout that declares caret and
/// selection geometry ready. Fallback layouts report unavailable instead of
/// producing a synthetic one-pixel caret rectangle.
pub fn ImeGeometry::from_paragraph_layout(
  layout : TextParagraphLayoutResult,
  selection : @geometry.TextRange,
) -> ImeGeometry {
  let ready = layout.metadata.paragraph_layout_available &&
    layout.metadata.line_metrics_available &&
    layout.metadata.selection_rects_available &&
    layout.caret_rects.length() > 0
  guard ready else { return ImeGeometry::unavailable() }
  let caret = layout.caret_rect_at(selection.start)
  let selection_rects = layout.selection_rects(selection)
  {
    available: true,
    text: layout.text,
    caret_rect: Some(caret),
    selection_rects,
  }
}
