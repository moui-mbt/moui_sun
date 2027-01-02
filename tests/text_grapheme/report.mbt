///|
pub struct GraphemeBreakCase {
  id : String
  codepoints : Array[Int32]
  expected_boundaries : Array[Int32]
}

///|
pub struct GraphemeCaseResult {
  id : String
  sequence : String
  expected : String
  observed : String
  passed : Bool
}

///|
pub fn grapheme_case_text(record : GraphemeBreakCase) -> String {
  let builder = StringBuilder(capacity=record.codepoints.length() * 2)
  for codepoint in record.codepoints {
    builder.write_char(codepoint.unsafe_to_char())
  }
  builder.to_string()
}

///|
pub fn grapheme_append_hex_codepoint(
  builder : StringBuilder,
  codepoint : Int32,
) -> Unit {
  let digits = "0123456789abcdef".to_array()
  let raw : Array[Char] = []
  let mut value = codepoint
  if value == 0 {
    raw.push(digits[0])
  } else {
    while value > 0 {
      raw.push(digits[value % 16])
      value = value / 16
    }
  }
  let mut padding = 4 - raw.length()
  while padding > 0 {
    builder.write_char('0')
    padding = padding - 1
  }
  let mut index = raw.length() - 1
  while index >= 0 {
    builder.write_char(raw[index])
    index = index - 1
  }
}

///|
pub fn grapheme_format_codepoints(codepoints : Array[Int32]) -> String {
  let builder = StringBuilder(capacity=codepoints.length() * 6)
  let mut first = true
  for codepoint in codepoints {
    if !first {
      builder.write_char(',')
    }
    grapheme_append_hex_codepoint(builder, codepoint)
    first = false
  }
  builder.to_string()
}

///|
pub fn grapheme_format_boundaries(boundaries : Array[Int32]) -> String {
  let builder = StringBuilder(capacity=boundaries.length() * 4)
  let mut first = true
  for boundary in boundaries {
    if !first {
      builder.write_char(',')
    }
    builder.write_string(boundary.to_string())
    first = false
  }
  builder.to_string()
}

///|
pub fn grapheme_observed_boundaries(text : String) -> Array[Int32] {
  let boundaries : Array[Int32] = []
  let mut index = 0
  while index <= text.length() {
    if @text.is_grapheme_boundary(text, index) {
      boundaries.push(index)
    }
    index = index + 1
  }
  boundaries
}

///|
pub fn grapheme_boundaries_match(
  expected : Array[Int32],
  observed : Array[Int32],
) -> Bool {
  if expected.length() != observed.length() {
    return false
  }
  let mut index = 0
  while index < expected.length() {
    if expected[index] != observed[index] {
      return false
    }
    index = index + 1
  }
  true
}

///|
pub fn grapheme_evaluate_case(record : GraphemeBreakCase) -> GraphemeCaseResult {
  let text = grapheme_case_text(record)
  let observed = grapheme_observed_boundaries(text)
  let sequence = grapheme_format_codepoints(record.codepoints)
  let expected = grapheme_format_boundaries(record.expected_boundaries)
  let observed_text = grapheme_format_boundaries(observed)
  {
    id: record.id,
    sequence,
    expected,
    observed: observed_text,
    passed: grapheme_boundaries_match(record.expected_boundaries, observed),
  }
}

///|
pub fn grapheme_fnv1a64_text(text : String, initial : UInt64) -> UInt64 {
  let mut hash = initial
  for ch in text.to_array() {
    hash = (hash ^ ch.to_int().to_uint64()) * 1099511628211UL
  }
  hash
}

///|
pub fn grapheme_canonical_case_payload(result : GraphemeCaseResult) -> String {
  result.id +
  "|" +
  result.sequence +
  "|" +
  result.expected +
  "|" +
  result.observed +
  "\n"
}

///|
pub fn grapheme_hex_u64(value : UInt64) -> String {
  let digits = "0123456789abcdef".to_array()
  let reversed : Array[Char] = []
  let mut remaining = value
  let mut count = 0
  while count < 16 {
    reversed.push(digits[remaining.land(0xFUL).to_int()])
    remaining = remaining >> 4
    count = count + 1
  }
  let builder = StringBuilder(capacity=16)
  let mut index = reversed.length() - 1
  while index >= 0 {
    builder.write_char(reversed[index])
    index = index - 1
  }
  builder.to_string()
}

///|
pub fn grapheme_case_line(result : GraphemeCaseResult) -> String {
  "case=" +
  result.id +
  "|sequence=" +
  result.sequence +
  "|expected=" +
  result.expected +
  "|observed=" +
  result.observed
}

///|
pub fn grapheme_source_line(source : GraphemeUnicodeSource) -> String {
  "unicodeSource=name=" +
  source.name +
  "|url=" +
  source.url +
  "|date=" +
  source.date +
  "|lines=" +
  source.lines.to_string() +
  "|sha256=" +
  source.sha256
}
