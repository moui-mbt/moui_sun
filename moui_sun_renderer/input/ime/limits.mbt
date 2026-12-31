///|
/// Bounded limits for one IME session. Lengths use UTF-16 code units to match
/// `moui_sun/text` caret and grapheme cluster offsets.
#derive(Eq, Debug)
pub(all) struct ImeLimits {
  max_preedit_length : Int32
  max_segment_count : Int32
  max_buffer_length : Int32
}

///|
pub fn ImeLimits::new(
  max_preedit_length~ : Int32 = 256,
  max_segment_count~ : Int32 = 32,
  max_buffer_length~ : Int32 = 4096,
) -> ImeLimits {
  { max_preedit_length, max_segment_count, max_buffer_length, }
}

///|
pub fn ImeLimits::default() -> ImeLimits {
  ImeLimits::new()
}

///|
pub fn ImeLimits::validate(self : ImeLimits) -> Bool {
  self.max_preedit_length > 0 &&
  self.max_segment_count > 0 &&
  self.max_buffer_length > 0
}
