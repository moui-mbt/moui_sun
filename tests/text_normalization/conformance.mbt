///|
const NORMALIZATION_OFFICIAL_CASES : Int32 = 19965

///|
const UNICODEDATA_SHA256 : String = "ff58e5823bd095166564a006e47d111130813dcf8bf234ef79fa51a870edb48f"

///|
const DERIVED_NORMALIZATION_PROPS_SHA256 : String = "4d4c03892dea9146d674b686e495df2d55a28d071ac474041d73518f887abddc"

///|
const NORMALIZATION_TEST_SHA256 : String = "d811971453e7075e1ad56fb1b301eece5aa80757b81f6156e74a1bfb3ae5ceb1"

///|
pub struct NormalizationCase {
  id : String
  part : Int32
  columns : Array[String]
  results : Array[String]
  failures : Array[String]
  passed : Bool
}

///|
fn normalization_hex_value(ch : Char) -> Int32 {
  let code = ch.to_int()
  if code >= '0'.to_int() && code <= '9'.to_int() {
    code - '0'.to_int()
  } else if code >= 'A'.to_int() && code <= 'F'.to_int() {
    code - 'A'.to_int() + 10
  } else {
    abort("normalization fixture: non-uppercase-hex codepoint token")
  }
}

///|
fn normalization_parse_hex(token : String) -> Int32 {
  guard token.length() >= 4 && token.length() <= 6 else {
    abort("normalization fixture: codepoint token width must be 4..6")
  }
  let mut value = 0
  for ch in token.to_array() {
    value = value * 16 + normalization_hex_value(ch)
  }
  guard value <= 0x10FFFF && (value < 0xD800 || value > 0xDFFF) else {
    abort("normalization fixture: invalid Unicode scalar")
  }
  value
}

///|
fn normalization_parse_codepoints(token : String) -> Array[Int32] {
  let codepoints : Array[Int32] = []
  for part in token.split(" ") {
    guard part.length() >= 4 else {
      abort("normalization fixture: malformed codepoint sequence")
    }
    codepoints.push(normalization_parse_hex(part.to_owned()))
  }
  guard codepoints.length() > 0 else {
    abort("normalization fixture: empty codepoint sequence")
  }
  codepoints
}

///|
pub fn normalization_case_text(codepoints : Array[Int32]) -> String {
  let builder = StringBuilder()
  for cp in codepoints {
    builder.write_char(cp.unsafe_to_char())
  }
  builder.to_string()
}

///|
fn normalization_decode_output(text : String) -> Array[Int32] {
  let units = text.to_array()
  let scalars : Array[Int32] = []
  let mut index = 0
  while index < units.length() {
    let unit = units[index].to_int()
    if unit >= 0xD800 && unit <= 0xDBFF && index + 1 < units.length() {
      let next = units[index + 1].to_int()
      if next >= 0xDC00 && next <= 0xDFFF {
        scalars.push(0x10000 + ((unit - 0xD800) << 10) + (next - 0xDC00))
        index = index + 2
      } else {
        scalars.push(unit)
        index = index + 1
      }
    } else {
      scalars.push(unit)
      index = index + 1
    }
  }
  scalars
}

///|
fn normalization_format_scalar(cp : Int32) -> String {
  let digits = "0123456789ABCDEF".to_array()
  let width = if cp <= 0xFFFF { 4 } else if cp <= 0xFFFFF { 5 } else { 6 }
  let builder = StringBuilder(capacity=width)
  let mut shift = (width - 1) * 4
  while shift >= 0 {
    builder.write_char(digits[(cp >> shift) & 0xF])
    shift = shift - 4
  }
  builder.to_string()
}

///|
fn normalization_format_observed(text : String) -> String {
  let builder = StringBuilder()
  let mut first = true
  for cp in normalization_decode_output(text) {
    if !first {
      builder.write_char(' ')
    }
    builder.write_string(normalization_format_scalar(cp))
    first = false
  }
  builder.to_string()
}

///|
fn normalization_case_id(case_number : Int32) -> String {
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
fn normalization_expected_part(case_number : Int32) -> Int32 {
  if case_number <= 45 {
    0
  } else if case_number <= 17130 {
    1
  } else if case_number <= 18998 {
    2
  } else if case_number <= 19192 {
    3
  } else if case_number <= 19927 {
    4
  } else {
    5
  }
}

///|
fn normalization_check_case(
  id : String,
  part : Int32,
  columns : Array[String],
  results : Array[String],
) -> NormalizationCase {
  let failures : Array[String] = []
  for index in 0..<5 {
    let observed = results[index]
    let expected = if index <= 2 { columns[1] } else { columns[3] }
    if observed != expected {
      failures.push(
        "nfc.c" +
        (index + 1).to_string() +
        " expected=" +
        expected +
        " observed=" +
        observed,
      )
    }
  }
  for index in 0..<5 {
    let observed = results[5 + index]
    let expected = if index <= 2 { columns[2] } else { columns[4] }
    if observed != expected {
      failures.push(
        "nfd.c" +
        (index + 1).to_string() +
        " expected=" +
        expected +
        " observed=" +
        observed,
      )
    }
  }
  for index in 0..<5 {
    let observed = results[10 + index]
    let expected = columns[3]
    if observed != expected {
      failures.push(
        "nfkc.c" +
        (index + 1).to_string() +
        " expected=" +
        expected +
        " observed=" +
        observed,
      )
    }
  }
  for index in 0..<5 {
    let observed = results[15 + index]
    let expected = columns[4]
    if observed != expected {
      failures.push(
        "nfkd.c" +
        (index + 1).to_string() +
        " expected=" +
        expected +
        " observed=" +
        observed,
      )
    }
  }
  { id, part, columns, results, failures, passed: failures.length() == 0, }
}

///|
pub fn normalization_load_cases() -> Array[NormalizationCase] {
  let cases : Array[NormalizationCase] = []
  let mut index = 0
  for entry in normalization_cases_data() {
    let (id, part, c1, c2, c3, c4, c5) = entry
    let case_number = index + 1
    guard id == normalization_case_id(case_number) else {
      abort("normalization fixture: non-contiguous case id " + id)
    }
    guard part == normalization_expected_part(case_number) else {
      abort("normalization fixture: wrong part for case " + id)
    }
    let columns = [c1, c2, c3, c4, c5]
    let input_texts : Array[String] = []
    for column in columns {
      input_texts.push(
        normalization_case_text(normalization_parse_codepoints(column)),
      )
    }
    let results : Array[String] = []
    for input in input_texts {
      results.push(normalization_format_observed(@text.normalize_nfc(input)))
    }
    for input in input_texts {
      results.push(normalization_format_observed(@text.normalize_nfd(input)))
    }
    for input in input_texts {
      results.push(normalization_format_observed(@text.normalize_nfkc(input)))
    }
    for input in input_texts {
      results.push(normalization_format_observed(@text.normalize_nfkd(input)))
    }
    cases.push(normalization_check_case(id, part, columns, results))
    index = index + 1
  }
  guard cases.length() == NORMALIZATION_OFFICIAL_CASES else {
    abort(
      "normalization fixture: expected " +
      NORMALIZATION_OFFICIAL_CASES.to_string() +
      " cases, found " +
      cases.length().to_string(),
    )
  }
  cases
}

///|
pub fn normalization_counts(
  cases : Array[NormalizationCase],
) -> (Int32, Int32, Int32) {
  let mut passed = 0
  for case in cases {
    if case.passed {
      passed = passed + 1
    }
  }
  (cases.length(), passed, cases.length() - passed)
}

///|
fn normalization_fnv1a64_byte(hash : UInt64, byte : Int32) -> UInt64 {
  (hash ^ byte.to_uint64()) * 0x100000001b3UL
}

///|
fn normalization_fnv1a64_string(hash : UInt64, text : String) -> UInt64 {
  let mut next = hash
  for ch in text.to_array() {
    next = normalization_fnv1a64_byte(next, ch.to_int())
  }
  next
}

///|
/// Canonical checksum bytes: for every case, UTF-8 bytes of
/// `id|partIndex|result1|...|result20|passByte\n`, where partIndex is 0..5,
/// results are the 20 observed canonical-form sequences in NFC(c1..c5),
/// NFD(c1..c5), NFKC(c1..c5), NFKD(c1..c5) order, and passByte is ASCII 1 or 0.
fn normalization_case_facts_checksum(
  cases : Array[NormalizationCase],
) -> UInt64 {
  let mut hash : UInt64 = 0xcbf29ce484222325UL
  for case in cases {
    hash = normalization_fnv1a64_string(hash, case.id)
    hash = normalization_fnv1a64_byte(hash, 0x7C)
    hash = normalization_fnv1a64_string(hash, case.part.to_string())
    for result in case.results {
      hash = normalization_fnv1a64_byte(hash, 0x7C)
      hash = normalization_fnv1a64_string(hash, result)
    }
    hash = normalization_fnv1a64_byte(hash, 0x7C)
    hash = normalization_fnv1a64_byte(
      hash,
      if case.passed {
        '1'.to_int()
      } else {
        '0'.to_int()
      },
    )
    hash = normalization_fnv1a64_byte(hash, 0x0A)
  }
  hash
}

///|
fn normalization_fnv_hex(value : UInt64) -> String {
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
pub fn normalization_part_counts(
  cases : Array[NormalizationCase],
  part : Int32,
) -> (Int32, Int32, Int32) {
  let mut total = 0
  let mut passed = 0
  for case in cases {
    if case.part == part {
      total = total + 1
      if case.passed {
        passed = passed + 1
      }
    }
  }
  (total, passed, total - passed)
}

///|
pub fn normalization_canonical_pass_lines(
  cases : Array[NormalizationCase],
) -> Array[String] {
  let (total, passed, failed) = normalization_counts(cases)
  let checksum = normalization_fnv_hex(normalization_case_facts_checksum(cases))
  let lines : Array[String] = [
    "kind=moui-sun-text-normalization-conformance",
    "source=unicode-16.0.0-uax15",
    "cases=" + total.to_string(),
    "passed=" + passed.to_string(),
    "failed=" + failed.to_string(),
  ]
  for part in 0..<6 {
    let (part_total, part_passed, part_failed) = normalization_part_counts(
      cases, part,
    )
    lines.push("part" + part.to_string() + ".cases=" + part_total.to_string())
    lines.push("part" + part.to_string() + ".passed=" + part_passed.to_string())
    lines.push("part" + part.to_string() + ".failed=" + part_failed.to_string())
  }
  let (canonical_total, canonical_passed, canonical_failed) = normalization_part_counts(
    cases, 2,
  )
  lines.push("canonical-order.cases=" + canonical_total.to_string())
  lines.push("canonical-order.passed=" + canonical_passed.to_string())
  lines.push("canonical-order.failed=" + canonical_failed.to_string())
  lines.push("checksum.fnv1a64=" + checksum)
  lines.push("firstFailures=none")
  lines.push("provenance.unicodedata.sha256=" + UNICODEDATA_SHA256)
  lines.push(
    "provenance.derivednormalizationprops.sha256=" +
    DERIVED_NORMALIZATION_PROPS_SHA256,
  )
  lines.push("provenance.normalizationtest.sha256=" + NORMALIZATION_TEST_SHA256)
  lines
}

///|
pub fn normalization_failure_lines(
  cases : Array[NormalizationCase],
) -> Array[String] {
  let lines : Array[String] = []
  for case in cases {
    if !case.passed {
      let reason = if case.failures.length() > 0 {
        case.failures[0]
      } else {
        "unrecorded failure"
      }
      lines.push(
        "FAIL case=" +
        case.id +
        " part=part" +
        case.part.to_string() +
        " reason=" +
        reason,
      )
    }
  }
  lines
}

///|
pub fn normalization_first_failure_ids(
  cases : Array[NormalizationCase],
) -> String {
  let builder = StringBuilder()
  let mut count = 0
  for case in cases {
    if !case.passed && count < 5 {
      if count > 0 {
        builder.write_char(',')
      }
      builder.write_string(case.id)
      count = count + 1
    }
  }
  if count == 0 {
    "none"
  } else {
    builder.to_string()
  }
}
