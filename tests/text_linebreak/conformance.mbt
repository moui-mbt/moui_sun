///|
const LINEBREAK_OFFICIAL_CASES : Int32 = 16672

///|
const LINEBREAK_TEST_SHA256 : String = "910759a611a479f37df4f535d2e64d7589be3c5ac5f7491cf1fb4fa4cdb211e9"

///|
const LINEBREAK_PROPERTY_SHA256 : String = "e97e4259d0d20fab150b9c7b4b28abfae5cd78ca97e7f4ac6ed20d685d5f4a7c"

///|
const EAST_ASIAN_WIDTH_SHA256 : String = "43adc76c0686a42cb370764eb8cfe2b2a45b10b855e5572a2db4a0eecce15d5b"

///|
const GENERAL_CATEGORY_SHA256 : String = "7676ab755a41ef82108460238569e60ad65c191ddafe61b36c6765ec1353f293"

///|
const EMOJI_DATA_SHA256 : String = "f1365a5173eee18e1f98b240cdc492e84a25f1ce7e0c9d1094eb29c41a22696a"

///|
pub struct LinebreakCase {
  id : String
  sequence : String
  expected_bits : String
  observed_bits : String
  passed : Bool
  unmatched_offset : Int32
}

///|
fn linebreak_hex_value(ch : Char) -> Int32 {
  let code = ch.to_int()
  if code >= '0'.to_int() && code <= '9'.to_int() {
    code - '0'.to_int()
  } else if code >= 'A'.to_int() && code <= 'F'.to_int() {
    code - 'A'.to_int() + 10
  } else if code >= 'a'.to_int() && code <= 'f'.to_int() {
    code - 'a'.to_int() + 10
  } else {
    abort("linebreak fixture: non-hex codepoint token")
  }
}

///|
fn linebreak_parse_hex(token : String) -> Int32 {
  guard token.length() > 0 else {
    abort("linebreak fixture: empty codepoint token")
  }
  let mut value = 0
  for ch in token.to_array() {
    value = value * 16 + linebreak_hex_value(ch)
    guard value <= 0x10FFFF else {
      abort("linebreak fixture: codepoint outside Unicode range")
    }
  }
  value
}

///|
fn linebreak_parse_codepoints(token : String) -> Array[Int32] {
  let codepoints : Array[Int32] = []
  for part in token.split(",") {
    codepoints.push(linebreak_parse_hex(part.to_owned()))
  }
  guard codepoints.length() > 0 else {
    abort("linebreak fixture: empty codepoint sequence")
  }
  codepoints
}

///|
fn linebreak_validate_bits(bits : String, codepoint_count : Int32) -> Unit {
  guard bits.length() == codepoint_count + 1 else {
    abort("linebreak fixture: boundary bit count mismatch")
  }
  guard bits.length() > 0 else {
    abort("linebreak fixture: empty boundary bits")
  }
  for ch in bits.to_array() {
    guard ch == '0' || ch == '1' else {
      abort("linebreak fixture: invalid boundary bit")
    }
  }
  guard bits.to_array()[0] == '0' else {
    abort("linebreak fixture: start-of-text boundary must be no-break")
  }
  guard bits.to_array()[bits.length() - 1] == '1' else {
    abort("linebreak fixture: end-of-text boundary must be break")
  }
}

///|
pub fn linebreak_case_text(codepoints : Array[Int32]) -> String {
  let builder = StringBuilder()
  for cp in codepoints {
    builder.write_char(cp.unsafe_to_char())
  }
  builder.to_string()
}

///|
fn linebreak_case_boundary_offsets(codepoints : Array[Int32]) -> Array[Int32] {
  let offsets : Array[Int32] = [0]
  let mut offset = 0
  for cp in codepoints {
    offset = offset + (if cp > 0xFFFF { 2 } else { 1 })
    offsets.push(offset)
  }
  offsets
}

///|
fn linebreak_observed_bits_for_case(
  codepoints : Array[Int32],
  expected_bits : String,
) -> (String, Bool, Int32) {
  let text = linebreak_case_text(codepoints)
  let offsets = linebreak_case_boundary_offsets(codepoints)
  guard offsets[offsets.length() - 1] == text.length() else {
    abort("linebreak conformance: UTF-16 length does not match case codepoints")
  }
  let opportunities = @text.line_break_opportunities(text)
  let observed = Array::make(codepoints.length() + 1, false)
  let mut unmatched_offset = -1
  for offset in opportunities {
    let mut matched = false
    for index in 0..<=codepoints.length() {
      if offsets[index] == offset {
        observed[index] = true
        matched = true
      }
    }
    if !matched {
      unmatched_offset = offset
    }
  }
  let builder = StringBuilder(capacity=codepoints.length() + 1)
  let mut observed_bits = ""
  for index in 0..<=codepoints.length() {
    builder.write_char(if observed[index] { '1' } else { '0' })
  }
  observed_bits = builder.to_string()
  let matched_expected = unmatched_offset < 0 && observed_bits == expected_bits
  (observed_bits, matched_expected, unmatched_offset)
}

///|
fn linebreak_case_id(case_number : Int32) -> String {
  let digits = "0123456789".to_array()
  let builder = StringBuilder(capacity=5)
  let mut remaining = case_number
  let mut place = 10000
  while place > 0 {
    builder.write_char(digits[remaining / place % 10])
    remaining = remaining % place
    place = place / 10
  }
  builder.to_string()
}

///|
pub fn linebreak_load_cases() -> Array[LinebreakCase] {
  let cases : Array[LinebreakCase] = []
  let mut index = 0
  for entry in linebreak_cases_data() {
    let (id, sequence, expected_bits) = entry
    guard id == linebreak_case_id(index + 1) else {
      abort("linebreak fixture: non-contiguous case id " + id)
    }
    let codepoints = linebreak_parse_codepoints(sequence)
    linebreak_validate_bits(expected_bits, codepoints.length())
    let (observed_bits, passed, unmatched_offset) = linebreak_observed_bits_for_case(
      codepoints, expected_bits,
    )
    cases.push({
      id,
      sequence,
      expected_bits,
      observed_bits,
      passed,
      unmatched_offset,
    })
    index = index + 1
  }
  guard cases.length() == LINEBREAK_OFFICIAL_CASES else {
    abort(
      "linebreak fixture: expected " +
      LINEBREAK_OFFICIAL_CASES.to_string() +
      " cases, found " +
      cases.length().to_string(),
    )
  }
  cases
}

///|
pub fn linebreak_counts(cases : Array[LinebreakCase]) -> (Int32, Int32, Int32) {
  let mut passed = 0
  for case in cases {
    if case.passed {
      passed = passed + 1
    }
  }
  (cases.length(), passed, cases.length() - passed)
}

///|
fn linebreak_fnv1a64_byte(hash : UInt64, byte : Int32) -> UInt64 {
  (hash ^ byte.to_uint64()) * 0x100000001b3UL
}

///|
fn linebreak_fnv1a64_string(hash : UInt64, text : String) -> UInt64 {
  let mut next = hash
  for ch in text.to_array() {
    next = linebreak_fnv1a64_byte(next, ch.to_int())
  }
  next
}

///|
fn linebreak_case_facts_checksum(cases : Array[LinebreakCase]) -> UInt64 {
  let mut hash : UInt64 = 0xcbf29ce484222325UL
  for case in cases {
    hash = linebreak_fnv1a64_string(hash, case.id)
    hash = linebreak_fnv1a64_byte(hash, 0x7C)
    hash = linebreak_fnv1a64_string(hash, case.sequence)
    hash = linebreak_fnv1a64_byte(hash, 0x7C)
    hash = linebreak_fnv1a64_string(hash, case.expected_bits)
    hash = linebreak_fnv1a64_byte(hash, 0x7C)
    hash = linebreak_fnv1a64_string(hash, case.observed_bits)
    hash = linebreak_fnv1a64_byte(hash, 0x0A)
  }
  hash
}

///|
fn linebreak_fnv_hex(value : UInt64) -> String {
  let digits = "0123456789abcdef".to_array()
  let builder = StringBuilder(capacity=16)
  let mut shift = 60
  while shift >= 0 {
    let nibble = ((value >> shift) & 0xFUL).to_int()
    builder.write_char(digits[nibble])
    shift = shift - 4
  }
  builder.to_string()
}

///|
pub fn linebreak_canonical_pass_lines(
  cases : Array[LinebreakCase],
) -> Array[String] {
  let (total, passed, failed) = linebreak_counts(cases)
  let checksum = linebreak_fnv_hex(linebreak_case_facts_checksum(cases))
  [
    "kind=moui-sun-text-linebreak-conformance",
    "source=unicode-16.0.0-uax14",
    "cases=" + total.to_string(),
    "passed=" + passed.to_string(),
    "failed=" + failed.to_string(),
    "checksum.fnv1a64=" + checksum,
    "provenance.linebreaktest.sha256=" + LINEBREAK_TEST_SHA256,
    "provenance.linebreak.sha256=" + LINEBREAK_PROPERTY_SHA256,
    "provenance.eastasianwidth.sha256=" + EAST_ASIAN_WIDTH_SHA256,
    "provenance.derivedgeneralcategory.sha256=" + GENERAL_CATEGORY_SHA256,
    "provenance.emojidata.sha256=" + EMOJI_DATA_SHA256,
  ]
}

///|
fn linebreak_failure_lines(cases : Array[LinebreakCase]) -> Array[String] {
  let lines : Array[String] = []
  for case in cases {
    if !case.passed {
      let suffix = if case.unmatched_offset >= 0 {
        " unmatchedOffset=" + case.unmatched_offset.to_string()
      } else {
        ""
      }
      lines.push(
        "FAIL case=" +
        case.id +
        " sequence=" +
        case.sequence +
        " expected=" +
        case.expected_bits +
        " observed=" +
        case.observed_bits +
        suffix,
      )
    }
  }
  lines
}
