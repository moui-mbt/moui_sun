///|
/// Typed portable IME errors. Rejected commands do not mutate the session or
/// advance its revision.
#derive(Eq, Debug)
pub(all) enum ImeError {
  BufferTooLarge(Int32, Int32)
  PreeditTooLong(Int32, Int32)
  TooManySegments(Int32, Int32)
  InvalidRange(Int32, Int32, Int32)
  InvalidSegmentRange(Int32, Int32, Int32)
  InactiveComposition
  AlreadyActive
  StaleRevision(Int32, Int32)
  InvalidLimits(String)
}

///|
pub fn ImeError::message(self : ImeError) -> String {
  match self {
    BufferTooLarge(actual, limit) =>
      "IME buffer length \{actual} exceeds limit \{limit}"
    PreeditTooLong(actual, limit) =>
      "IME preedit length \{actual} exceeds limit \{limit}"
    TooManySegments(actual, limit) =>
      "IME segment count \{actual} exceeds limit \{limit}"
    InvalidRange(start, end, length) =>
      "IME range [\{start}, \{end}) is invalid for length \{length}"
    InvalidSegmentRange(start, end, length) =>
      "IME segment range [\{start}, \{end}) is invalid for preedit length \{length}"
    InactiveComposition => "IME composition is not active"
    AlreadyActive => "IME composition is already active"
    StaleRevision(current, requested) =>
      "stale IME revision: current \{current}, requested \{requested}"
    InvalidLimits(reason) => "invalid IME limits: \{reason}"
  }
}

///|
pub fn ImeError::kind(self : ImeError) -> String {
  match self {
    BufferTooLarge(_, _) => "buffer-too-large"
    PreeditTooLong(_, _) => "preedit-too-long"
    TooManySegments(_, _) => "too-many-segments"
    InvalidRange(_, _, _) => "invalid-range"
    InvalidSegmentRange(_, _, _) => "invalid-segment-range"
    InactiveComposition => "inactive-composition"
    AlreadyActive => "already-active"
    StaleRevision(_, _) => "stale-revision"
    InvalidLimits(_) => "invalid-limits"
  }
}
