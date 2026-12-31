///|
/// Visual decoration applied to a preedit span.
#derive(Eq, Debug)
pub(all) enum ImeSegmentStyle {
  Underline
  WavyUnderline
  Highlight
}

///|
pub fn ImeSegmentStyle::label(self : ImeSegmentStyle) -> String {
  match self {
    Underline => "underline"
    WavyUnderline => "wavy-underline"
    Highlight => "highlight"
  }
}

///|
/// One span in preedit text, using UTF-16 code-unit offsets.
#derive(Eq, Debug)
pub(all) struct ImeSegment {
  start : Int32
  end : Int32
  style : ImeSegmentStyle
}

///|
pub fn ImeSegment::new(
  start~ : Int32,
  end~ : Int32,
  style~ : ImeSegmentStyle = Underline,
) -> ImeSegment {
  { start, end, style, }
}

///|
pub fn ImeSegment::normalized(self : ImeSegment) -> ImeSegment {
  if self.start <= self.end {
    self
  } else {
    { start: self.end, end: self.start, style: self.style, }
  }
}
