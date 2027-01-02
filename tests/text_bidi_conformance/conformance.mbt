///|
const BT_PATH : String = "tests/text_bidi_conformance/bt_cases.txt"

///|
const BC_PATH : String = "tests/text_bidi_conformance/bc_cases.txt"

///|
const CLASS_PATH : String = "tests/text_bidi_conformance/class_ranges.txt"

///|
const BT_EXPECTED_CASES : Int32 = 770241

///|
const BT_EXPECTED_DATA_LINES : Int32 = 490846

///|
const BT_EXPECTED_SECTIONS : Int32 = 1328

///|
const BC_EXPECTED_CASES : Int32 = 91707

///|
const CLASS_EXPECTED_CODEPOINTS : Int32 = 1114112

///|
const CLASS_EXPECTED_RANGES : Int32 = 1239

///|
const BRACKET_EXPECTED_ROWS : Int32 = 128

///|
const MIRROR_EXPECTED_ROWS : Int32 = 428

///|
const BN_EXPECTED_RANGES : Int32 = 32

///|
const BN_EXPECTED_CODEPOINTS : Int32 = 4016

///|
const DERIVED_BIDI_CLASS_SHA256 : String = "71ed943a49c58568d8d92e80ecc2ba2f06e62aee9c8ebb0e6e8bd2c3ed8b180e"

///|
const BIDI_BRACKETS_SHA256 : String = "b8f32554c6f658821fb0ee742d21c5b1f2086b9bf13071fed04894b022f93d67"

///|
const BIDI_MIRRORING_SHA256 : String = "d7afdadd1bbd66f5a663ac0e8f7958f18fd9491fc0bc59ec5877cb82db71db7d"

///|
const UNICODE_DATA_SHA256 : String = "ff58e5823bd095166564a006e47d111130813dcf8bf234ef79fa51a870edb48f"

///|
const BIDI_TEST_SHA256 : String = "93e5eb9d88ca89dcf895f5576486a3363762ad2aa8f2db2fa56fe60cb82b9520"

///|
const BIDI_CHARACTER_TEST_SHA256 : String = "d04a51a90052dcd71c4e91ee5b3a9d973ee35c12406b5a99875ac8163c8f2804"

///|
/// One official DerivedBidiClass range from the compact derived fixture.
priv struct OfficialClassRange {
  start : Int32
  end : Int32
  token : String
}

///|
pub struct BidiConformanceResult {
  mut bt_cases : Int32
  mut bt_passed : Int32
  mut bt_failed : Int32
  mut bt_level_mismatch : Int32
  mut bt_removed_mismatch : Int32
  mut bt_value_mismatch : Int32
  mut bt_reorder_mismatch : Int32
  mut bt_base_mismatch : Int32
  mut bt_class_mismatch : Int32
  mut bc_cases : Int32
  mut bc_passed : Int32
  mut bc_failed : Int32
  mut bc_level_mismatch : Int32
  mut bc_removed_mismatch : Int32
  mut bc_value_mismatch : Int32
  mut bc_reorder_mismatch : Int32
  mut bc_base_mismatch : Int32
  mut bc_class_mismatch : Int32
  mut class_codepoints : Int32
  mut class_matched : Int32
  mut class_mismatched : Int32
  mut class_ranges : Int32
  mut brackets : Int32
  mut mirrors : Int32
  mut bn_ranges : Int32
  mut bn_codepoints : Int32
  mut table_mismatch : Int32
  mut checksum : UInt64
  first_failures : Array[String]
}

///|
fn bidi_conformance_new_result() -> BidiConformanceResult {
  {
    bt_cases: 0,
    bt_passed: 0,
    bt_failed: 0,
    bt_level_mismatch: 0,
    bt_removed_mismatch: 0,
    bt_value_mismatch: 0,
    bt_reorder_mismatch: 0,
    bt_base_mismatch: 0,
    bt_class_mismatch: 0,
    bc_cases: 0,
    bc_passed: 0,
    bc_failed: 0,
    bc_level_mismatch: 0,
    bc_removed_mismatch: 0,
    bc_value_mismatch: 0,
    bc_reorder_mismatch: 0,
    bc_base_mismatch: 0,
    bc_class_mismatch: 0,
    class_codepoints: 0,
    class_matched: 0,
    class_mismatched: 0,
    class_ranges: 0,
    brackets: 0,
    mirrors: 0,
    bn_ranges: 0,
    bn_codepoints: 0,
    table_mismatch: 0,
    checksum: 0xcbf29ce484222325UL,
    first_failures: [],
  }
}

///|
fn bidi_conformance_hex_value(ch : Char) -> Int32 {
  let code = ch.to_int()
  if code >= '0'.to_int() && code <= '9'.to_int() {
    code - '0'.to_int()
  } else if code >= 'A'.to_int() && code <= 'F'.to_int() {
    code - 'A'.to_int() + 10
  } else {
    abort("bidi conformance fixture: non-uppercase-hex token")
  }
}

///|
/// Parse one official uppercase hexadecimal codepoint token.
pub fn bidi_conformance_parse_hex_token(token : String) -> Int32 {
  guard token.length() >= 4 && token.length() <= 6 else {
    abort("bidi conformance fixture: codepoint token width must be 4..6")
  }
  let mut value = 0
  for ch in token.to_array() {
    value = value * 16 + bidi_conformance_hex_value(ch)
  }
  guard value <= 0x10FFFF && (value < 0xD800 || value > 0xDFFF) else {
    abort("bidi conformance fixture: invalid Unicode scalar")
  }
  value
}

///|
fn bidi_conformance_parse_dec(token : String) -> Int32 {
  guard token.length() > 0 else {
    abort("bidi conformance fixture: empty decimal token")
  }
  let mut value = 0
  for ch in token.to_array() {
    let code = ch.to_int()
    guard code >= '0'.to_int() && code <= '9'.to_int() else {
      abort("bidi conformance fixture: malformed decimal token " + token)
    }
    value = value * 10 + code - '0'.to_int()
  }
  value
}

///|
fn bidi_conformance_parse_bitset(token : String) -> Int32 {
  guard token.length() == 1 else {
    abort("bidi conformance fixture: malformed bitset " + token)
  }
  let value = bidi_conformance_hex_value(token.to_array()[0])
  guard value > 0 && value <= 7 else {
    abort("bidi conformance fixture: invalid bitset " + token)
  }
  value
}

///|
fn bidi_conformance_char_code(text : String, index : Int32) -> Int32 {
  match text.get_char(index) {
    Some(ch) => ch.to_int()
    None => 0
  }
}

///|
fn bidi_conformance_split_ws(text : String) -> Array[String] {
  let out : Array[String] = []
  let len = text.length()
  let mut start = 0
  let mut cursor = 0
  let mut in_token = false
  while cursor < len {
    let code = bidi_conformance_char_code(text, cursor)
    if code == 32 || code == 9 || code == 13 {
      if in_token {
        out.push(text[start:cursor].to_owned())
        in_token = false
      }
    } else if !in_token {
      start = cursor
      in_token = true
    }
    cursor = cursor + 1
  }
  if in_token {
    out.push(text[start:len].to_owned())
  }
  out
}

///|
fn bidi_conformance_split_fields(line : String) -> Array[String] {
  let out : Array[String] = []
  let len = line.length()
  let mut start = 0
  let mut cursor = 0
  while cursor < len {
    if bidi_conformance_char_code(line, cursor) == 59 {
      out.push(line[start:cursor].to_owned())
      start = cursor + 1
    }
    cursor = cursor + 1
  }
  out.push(line[start:len].to_owned())
  out
}

///|
let bidi_conformance_token_representatives : Array[(String, Int32)] = [
  ("L", 0x0041),
  ("R", 0x05D0),
  ("AL", 0x0627),
  ("EN", 0x0030),
  ("AN", 0x0660),
  ("ES", 0x002B),
  ("ET", 0x0023),
  ("CS", 0x002C),
  ("B", 0x000A),
  ("S", 0x0009),
  ("WS", 0x0020),
  ("ON", 0x003F),
  ("NSM", 0x0300),
  ("BN", 0x0000),
  ("LRE", 0x202A),
  ("RLE", 0x202B),
  ("LRO", 0x202D),
  ("RLO", 0x202E),
  ("PDF", 0x202C),
  ("LRI", 0x2066),
  ("RLI", 0x2067),
  ("FSI", 0x2068),
  ("PDI", 0x2069),
]

///|
/// Map an official BidiTest property token to its representative codepoint.
pub fn bidi_conformance_representative_token(token : String) -> Int32 {
  for entry in bidi_conformance_token_representatives {
    let (name, cp) = entry
    if name == token {
      return cp
    }
  }
  abort("bidi conformance fixture: unknown BidiTest property token " + token)
}

///|
fn bidi_conformance_validate_representatives() -> Unit {
  let seen : Array[String] = []
  for entry in bidi_conformance_token_representatives {
    let (token, cp) = entry
    guard !seen.contains(token) else {
      abort("bidi conformance: duplicate representative token " + token)
    }
    seen.push(token)
    let observed = @text.bidi_class_label_for_codepoint(cp)
    guard observed == token else {
      abort(
        "bidi conformance: representative U+" +
        cp.to_string() +
        " has class " +
        observed +
        ", expected " +
        token,
      )
    }
  }
}

///|
fn bidi_conformance_is_class_token(token : String) -> Bool {
  for entry in bidi_conformance_token_representatives {
    let (name, _) = entry
    if name == token {
      return true
    }
  }
  false
}

///|
fn bidi_conformance_read_lines(path : String) -> String {
  @fs.read_file_to_string(path) catch {
    _ => abort("bidi conformance: cannot read " + path)
  }
}

///|
fn bidi_conformance_build_text(codepoints : Array[Int32]) -> String {
  let builder = StringBuilder(capacity=codepoints.length() * 2)
  for cp in codepoints {
    builder.write_char(cp.unsafe_to_char())
  }
  builder.to_string()
}

///|
fn bidi_conformance_fnv1a64_byte(hash : UInt64, byte : Int32) -> UInt64 {
  (hash ^ byte.to_uint64()) * 0x100000001b3UL
}

///|
pub fn bidi_conformance_fnv1a64_string(hash : UInt64, text : String) -> UInt64 {
  let mut next = hash
  for ch in text.to_array() {
    next = bidi_conformance_fnv1a64_byte(next, ch.to_int())
  }
  next
}

///|
pub fn bidi_conformance_fnv_hex(value : UInt64) -> String {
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
fn bidi_conformance_update_checksum(
  result : BidiConformanceResult,
  fixture : String,
  id : String,
  base_code : Int32,
  levels : String,
  reorder : String,
  passed : Bool,
) -> Unit {
  let builder = StringBuilder(capacity=levels.length() + reorder.length() + 64)
  builder.write_string(id)
  builder.write_char('|')
  builder.write_string(fixture)
  builder.write_char('|')
  builder.write_string(base_code.to_string())
  builder.write_char('|')
  builder.write_string(levels)
  builder.write_char('|')
  builder.write_string(reorder)
  builder.write_char('|')
  builder.write_char(if passed { '1' } else { '0' })
  builder.write_char('\n')
  result.checksum = bidi_conformance_fnv1a64_string(
    result.checksum,
    builder.to_string(),
  )
}

///|
fn bidi_conformance_padded_id(prefix : String, ordinal : Int32) -> String {
  let digits = "0123456789".to_array()
  let builder = StringBuilder(capacity=9)
  builder.write_string(prefix)
  builder.write_char('-')
  let mut value = ordinal
  let mut place = 100000
  while place > 0 {
    builder.write_char(digits[value / place % 10])
    value = value % place
    place = place / 10
  }
  builder.to_string()
}

///|
fn bidi_conformance_push_failure(
  result : BidiConformanceResult,
  detail : String,
) -> Unit {
  if result.first_failures.length() < 5 {
    result.first_failures.push(detail)
  }
}

///|
fn bidi_conformance_expected_base_direction(
  tokens : Array[String],
  base_code : Int32,
) -> @text.TextDirection {
  if base_code == 0 {
    @text.TextDirection::left_to_right()
  } else if base_code == 1 {
    @text.TextDirection::right_to_left()
  } else {
    let mut direction = @text.TextDirection::left_to_right()
    let mut found = false
    let mut isolate_depth = 0
    for token in tokens {
      if found {
        break
      }
      if token == "LRI" || token == "RLI" || token == "FSI" {
        isolate_depth = isolate_depth + 1
      } else if token == "PDI" {
        if isolate_depth > 0 {
          isolate_depth = isolate_depth - 1
        }
      } else if isolate_depth == 0 {
        if token == "R" || token == "AL" {
          direction = @text.TextDirection::right_to_left()
          found = true
        } else if token == "L" {
          direction = @text.TextDirection::left_to_right()
          found = true
        }
      }
    }
    direction
  }
}

///|
fn bidi_conformance_scalar_order(
  levels : Array[Int32],
  removed : Array[Bool],
  base_level : Int32,
) -> Array[Int32] {
  let order : Array[Int32] = []
  let mut max_level = base_level
  for index in 0..<levels.length() {
    if !removed[index] {
      order.push(index)
      max_level = max_level.max(levels[index])
    }
  }
  let mut threshold = max_level
  while threshold >= 1 {
    let mut position = 0
    while position < order.length() {
      if levels[order[position]] >= threshold {
        let mut end = position
        while end < order.length() && levels[order[end]] >= threshold {
          end = end + 1
        }
        let mut left = position
        let mut right = end - 1
        while left < right {
          let swap = order[left]
          order[left] = order[right]
          order[right] = swap
          left = left + 1
          right = right - 1
        }
        position = end
      } else {
        position = position + 1
      }
    }
    threshold = threshold - 1
  }
  order
}

///|
fn bidi_conformance_join_ints(values : Array[Int32]) -> String {
  let builder = StringBuilder(capacity=values.length() * 3)
  for index in 0..<values.length() {
    if index > 0 {
      builder.write_char(',')
    }
    builder.write_string(values[index].to_string())
  }
  builder.to_string()
}

///|
fn bidi_conformance_join_strings(values : Array[String]) -> String {
  let builder = StringBuilder(capacity=values.length() * 3)
  for index in 0..<values.length() {
    if index > 0 {
      builder.write_char(',')
    }
    builder.write_string(values[index])
  }
  builder.to_string()
}

///|
fn bidi_conformance_compare_levels(
  expected : Array[String],
  levels : Array[Int32],
  removed : Array[Bool],
) -> (Bool, Bool, Bool, String) {
  let mut level_ok = true
  let mut removed_mismatch = false
  let mut value_mismatch = false
  let observed : Array[String] = []
  for index in 0..<levels.length() {
    let label = if removed[index] { "x" } else { levels[index].to_string() }
    observed.push(label)
    let wanted = if index < expected.length() { expected[index] } else { "" }
    if label != wanted {
      level_ok = false
      if (label == "x") != (wanted == "x") {
        removed_mismatch = true
      } else {
        value_mismatch = true
      }
    }
  }
  guard levels.length() == expected.length() else {
    return (false, true, false, bidi_conformance_join_strings(observed))
  }
  (
    level_ok,
    removed_mismatch,
    value_mismatch,
    bidi_conformance_join_strings(observed),
  )
}

///|
fn bidi_conformance_load_class_ranges() -> Array[OfficialClassRange] {
  let content = bidi_conformance_read_lines(CLASS_PATH)
  let ranges : Array[OfficialClassRange] = []
  let len = content.length()
  let mut start = 0
  let mut cursor = 0
  let mut expected_start = 0
  let mut previous_end = -1
  while start <= len {
    let mut end = start
    let mut found = false
    while end < len && !found {
      if bidi_conformance_char_code(content, end) == 10 {
        found = true
      } else {
        end = end + 1
      }
    }
    let line = content[start:end].to_owned()
    if line.length() > 0 {
      let tokens = bidi_conformance_split_ws(line)
      guard tokens.length() == 3 else {
        abort("bidi conformance class fixture: malformed line " + line)
      }
      let first = bidi_conformance_parse_hex_token(tokens[0])
      let last = bidi_conformance_parse_hex_token(tokens[1])
      guard bidi_conformance_is_class_token(tokens[2]) else {
        abort("bidi conformance class fixture: unknown class " + tokens[2])
      }
      guard first == expected_start && last >= first else {
        abort(
          "bidi conformance class fixture: ranges are not contiguous at U+" +
          first.to_string(),
        )
      }
      guard first == previous_end + 1 || ranges.length() == 0 else {
        abort("bidi conformance class fixture: overlapping range")
      }
      ranges.push({ start: first, end: last, token: tokens[2], })
      previous_end = last
      expected_start = last + 1
    }
    if found {
      start = end + 1
    } else {
      break
    }
    cursor = cursor + 1
  }
  guard ranges.length() == CLASS_EXPECTED_RANGES else {
    abort(
      "bidi conformance class fixture: expected " +
      CLASS_EXPECTED_RANGES.to_string() +
      " ranges, found " +
      ranges.length().to_string(),
    )
  }
  guard previous_end == 0x10FFFF && ranges[0].start == 0 else {
    abort(
      "bidi conformance class fixture: ranges do not cover 1,114,112 codepoints",
    )
  }
  ranges
}

///|
fn bidi_conformance_official_class_token(
  ranges : Array[OfficialClassRange],
  cp : Int32,
) -> String {
  let mut low = 0
  let mut high = ranges.length() - 1
  while low <= high {
    let mid = (low + high) >> 1
    let range = ranges[mid]
    if cp < range.start {
      high = mid - 1
    } else if cp > range.end {
      low = mid + 1
    } else {
      return range.token
    }
  }
  abort("bidi conformance: codepoint outside official class ranges")
}

///|
fn bidi_conformance_validate_class_table(
  result : BidiConformanceResult,
  ranges : Array[OfficialClassRange],
) -> Unit {
  let mut bn_ranges = 0
  let mut bn_codepoints = 0
  let mut last_bn_end = -1
  let mut seen_bn = false
  for range in ranges {
    if range.token == "BN" {
      bn_codepoints = bn_codepoints + range.end - range.start + 1
      if !seen_bn || range.start > last_bn_end + 1 {
        bn_ranges = bn_ranges + 1
      }
      seen_bn = true
      last_bn_end = range.end
    }
  }
  result.bn_ranges = bn_ranges
  result.bn_codepoints = bn_codepoints
  result.class_ranges = ranges.length()
  for range in ranges {
    let mut cp = range.start
    while cp <= range.end {
      result.class_codepoints = result.class_codepoints + 1
      let observed = @text.bidi_class_label_for_codepoint(cp)
      if observed == range.token {
        result.class_matched = result.class_matched + 1
      } else {
        result.class_mismatched = result.class_mismatched + 1
        if result.class_mismatched <= 5 {
          bidi_conformance_push_failure(
            result,
            "CLASS U+" +
            cp.to_string() +
            " official=" +
            range.token +
            " observed=" +
            observed,
          )
        }
      }
      cp = cp + 1
    }
  }
  if result.class_codepoints != CLASS_EXPECTED_CODEPOINTS ||
    result.class_ranges != CLASS_EXPECTED_RANGES ||
    result.class_mismatched != 0 {
    result.table_mismatch = result.table_mismatch + 1
  }
  if result.bn_ranges != BN_EXPECTED_RANGES ||
    result.bn_codepoints != BN_EXPECTED_CODEPOINTS {
    result.table_mismatch = result.table_mismatch + 1
    bidi_conformance_push_failure(
      result,
      "BN_TABLE ranges=" +
      result.bn_ranges.to_string() +
      " codepoints=" +
      result.bn_codepoints.to_string(),
    )
  }
}

///|
fn bidi_conformance_validate_bracket_and_mirror_tables(
  result : BidiConformanceResult,
) -> Unit {
  let brackets = @text.bidi_bracket_entries()
  let mirrors = @text.bidi_mirror_entries()
  result.brackets = brackets.length()
  result.mirrors = mirrors.length()
  let mut bracket_sorted = true
  let mut previous = -1
  for entry in brackets {
    let (cp, paired, kind) = entry
    if cp <= previous || paired < 0 || (kind != 0 && kind != 1) {
      bracket_sorted = false
    }
    previous = cp
  }
  let mut mirror_sorted = true
  previous = -1
  for entry in mirrors {
    let (cp, mirrored) = entry
    if cp <= previous || mirrored < 0 || mirrored > 0x10FFFF {
      mirror_sorted = false
    }
    previous = cp
  }
  if result.brackets != BRACKET_EXPECTED_ROWS || !bracket_sorted {
    result.table_mismatch = result.table_mismatch + 1
    bidi_conformance_push_failure(
      result,
      "BRACKET_TABLE rows=" + result.brackets.to_string(),
    )
  }
  if result.mirrors != MIRROR_EXPECTED_ROWS || !mirror_sorted {
    result.table_mismatch = result.table_mismatch + 1
    bidi_conformance_push_failure(
      result,
      "MIRROR_TABLE rows=" + result.mirrors.to_string(),
    )
  }
}

///|
fn bidi_conformance_run_bidi_test(
  result : BidiConformanceResult,
  ranges : Array[OfficialClassRange],
) -> Unit {
  let content = bidi_conformance_read_lines(BT_PATH)
  let len = content.length()
  let mut start = 0
  let mut levels_sections = 0
  let mut reorder_sections = 0
  let mut data_lines = 0
  let mut ordinal = 0
  let mut expected_levels : Array[String] = []
  let mut expected_reorder : Array[String] = []
  let mut have_levels = false
  let mut have_reorder = false
  while start <= len {
    let mut end = start
    let mut found = false
    while end < len && !found {
      if bidi_conformance_char_code(content, end) == 10 {
        found = true
      } else {
        end = end + 1
      }
    }
    let line = content[start:end].to_owned()
    if line.length() > 0 {
      if line.has_prefix("@Levels:") {
        expected_levels = bidi_conformance_split_ws(line[8:].to_owned())
        levels_sections = levels_sections + 1
        have_levels = true
      } else if line.has_prefix("@Reorder:") {
        expected_reorder = bidi_conformance_split_ws(line[9:].to_owned())
        reorder_sections = reorder_sections + 1
        have_reorder = true
      } else if line.has_prefix("@") {
        abort("bidi conformance BT fixture: unexpected directive " + line)
      } else {
        guard have_levels && have_reorder else {
          abort("bidi conformance BT fixture: case before section directives")
        }
        data_lines = data_lines + 1
        let fields = bidi_conformance_split_fields(line)
        guard fields.length() == 2 else {
          abort("bidi conformance BT fixture: malformed case " + line)
        }
        let tokens = bidi_conformance_split_ws(fields[0])
        let bitset_fields = bidi_conformance_split_ws(fields[1])
        guard bitset_fields.length() == 1 else {
          abort("bidi conformance BT fixture: malformed bitset on " + line)
        }
        guard tokens.length() > 0 else {
          abort("bidi conformance BT fixture: empty case")
        }
        guard expected_levels.length() == tokens.length() else {
          abort("bidi conformance BT fixture: level count mismatch on " + line)
        }
        validate_reorder_tokens(expected_reorder, tokens.length())
        let bitset = bidi_conformance_parse_bitset(bitset_fields[0])
        let codepoints : Array[Int32] = []
        let mut class_ok = true
        for token in tokens {
          let cp = bidi_conformance_representative_token(token)
          codepoints.push(cp)
          let official = bidi_conformance_official_class_token(ranges, cp)
          let observed = @text.bidi_class_label_for_codepoint(cp)
          if official != token || observed != token {
            class_ok = false
          }
        }
        let text = bidi_conformance_build_text(codepoints)
        let bases : Array[Int32] = []
        if (bitset & 1) != 0 {
          bases.push(2)
        }
        if (bitset & 2) != 0 {
          bases.push(0)
        }
        if (bitset & 4) != 0 {
          bases.push(1)
        }
        for base_code in bases {
          ordinal = ordinal + 1
          let forced = if base_code == 0 {
            Some(@text.TextDirection::left_to_right())
          } else if base_code == 1 {
            Some(@text.TextDirection::right_to_left())
          } else {
            None
          }
          let (resolved_base, levels, removed) = @text.bidi_conformance_scalar_resolution(
            text, forced,
          )
          result.bt_cases = result.bt_cases + 1
          let (level_ok, removed_mismatch, value_mismatch, observed_levels) = bidi_conformance_compare_levels(
            expected_levels, levels, removed,
          )
          let base_level = match resolved_base {
            @text.TextDirection::RightToLeft => 1
            @text.TextDirection::LeftToRight => 0
          }
          let order = bidi_conformance_scalar_order(levels, removed, base_level)
          let observed_reorder = bidi_conformance_join_ints(order)
          let expected_reorder_str = bidi_conformance_join_strings(
            expected_reorder,
          )
          let reorder_ok = observed_reorder == expected_reorder_str
          let wanted_base = bidi_conformance_expected_base_direction(
            tokens, base_code,
          )
          let base_ok = resolved_base == wanted_base
          if !level_ok {
            result.bt_level_mismatch = result.bt_level_mismatch + 1
          }
          if removed_mismatch {
            result.bt_removed_mismatch = result.bt_removed_mismatch + 1
          }
          if value_mismatch {
            result.bt_value_mismatch = result.bt_value_mismatch + 1
          }
          if !reorder_ok {
            result.bt_reorder_mismatch = result.bt_reorder_mismatch + 1
          }
          if !base_ok {
            result.bt_base_mismatch = result.bt_base_mismatch + 1
          }
          if !class_ok {
            result.bt_class_mismatch = result.bt_class_mismatch + 1
          }
          let passed = level_ok && reorder_ok && base_ok && class_ok
          if passed {
            result.bt_passed = result.bt_passed + 1
          } else {
            result.bt_failed = result.bt_failed + 1
            bidi_conformance_push_failure(
              result,
              "BT #" +
              ordinal.to_string() +
              " base=" +
              base_code.to_string() +
              " expectedLevels=" +
              bidi_conformance_join_strings(expected_levels) +
              " observedLevels=" +
              observed_levels +
              " expectedReorder=" +
              expected_reorder_str +
              " observedReorder=" +
              observed_reorder,
            )
          }
          let id = bidi_conformance_padded_id("BT", ordinal)
          bidi_conformance_update_checksum(
            result, "bidi-test", id, base_code, observed_levels, observed_reorder,
            passed,
          )
        }
      }
    }
    if found {
      start = end + 1
    } else {
      break
    }
  }
  guard data_lines == BT_EXPECTED_DATA_LINES &&
    levels_sections == BT_EXPECTED_SECTIONS &&
    reorder_sections == BT_EXPECTED_SECTIONS &&
    result.bt_cases == BT_EXPECTED_CASES &&
    result.bt_passed + result.bt_failed == result.bt_cases else {
    abort(
      "bidi conformance BT fixture: expected " +
      BT_EXPECTED_CASES.to_string() +
      " expanded cases from " +
      BT_EXPECTED_DATA_LINES.to_string() +
      " lines, found " +
      result.bt_cases.to_string() +
      " cases from " +
      data_lines.to_string() +
      " lines",
    )
  }
}

///|
fn validate_reorder_tokens(
  tokens : Array[String],
  input_length : Int32,
) -> Unit {
  let seen = Array::make(input_length, false)
  for token in tokens {
    let index = bidi_conformance_parse_dec(token)
    guard index >= 0 && index < input_length else {
      abort("bidi conformance BT fixture: reorder index out of range")
    }
    guard !seen[index] else {
      abort("bidi conformance BT fixture: duplicate reorder index")
    }
    seen[index] = true
  }
}

///|
fn bidi_conformance_run_bidi_character_test(
  result : BidiConformanceResult,
  ranges : Array[OfficialClassRange],
) -> Unit {
  let content = bidi_conformance_read_lines(BC_PATH)
  let len = content.length()
  let mut start = 0
  let mut ordinal = 0
  while start <= len {
    let mut end = start
    let mut found = false
    while end < len && !found {
      if bidi_conformance_char_code(content, end) == 10 {
        found = true
      } else {
        end = end + 1
      }
    }
    let line = content[start:end].to_owned()
    if line.length() > 0 {
      ordinal = ordinal + 1
      let fields = bidi_conformance_split_fields(line)
      guard fields.length() == 5 else {
        abort("bidi conformance BC fixture: malformed line " + line)
      }
      let cp_tokens = bidi_conformance_split_ws(fields[0])
      guard cp_tokens.length() > 0 else {
        abort("bidi conformance BC fixture: empty input")
      }
      let base_code = bidi_conformance_parse_dec(fields[1])
      guard base_code >= 0 && base_code <= 2 else {
        abort("bidi conformance BC fixture: invalid base code")
      }
      let expected_base_level = bidi_conformance_parse_dec(fields[2])
      guard expected_base_level == 0 || expected_base_level == 1 else {
        abort("bidi conformance BC fixture: invalid paragraph level")
      }
      let expected_levels = bidi_conformance_split_ws(fields[3])
      let expected_reorder = bidi_conformance_split_ws(fields[4])
      guard expected_levels.length() == cp_tokens.length() else {
        abort("bidi conformance BC fixture: level count mismatch")
      }
      let codepoints : Array[Int32] = []
      let mut class_ok = true
      for token in cp_tokens {
        let cp = bidi_conformance_parse_hex_token(token)
        codepoints.push(cp)
        let official = bidi_conformance_official_class_token(ranges, cp)
        let observed = @text.bidi_class_label_for_codepoint(cp)
        if official != observed {
          class_ok = false
        }
      }
      let text = bidi_conformance_build_text(codepoints)
      let forced = if base_code == 0 {
        Some(@text.TextDirection::left_to_right())
      } else if base_code == 1 {
        Some(@text.TextDirection::right_to_left())
      } else {
        None
      }
      let (resolved_base, levels, removed) = @text.bidi_conformance_scalar_resolution(
        text, forced,
      )
      let base_level = match resolved_base {
        @text.TextDirection::RightToLeft => 1
        @text.TextDirection::LeftToRight => 0
      }
      let (level_ok, removed_mismatch, value_mismatch, observed_levels) = bidi_conformance_compare_levels(
        expected_levels, levels, removed,
      )
      let order = bidi_conformance_scalar_order(levels, removed, base_level)
      let observed_reorder = bidi_conformance_join_ints(order)
      let expected_reorder_str = bidi_conformance_join_strings(expected_reorder)
      let reorder_ok = observed_reorder == expected_reorder_str
      let base_ok = base_level == expected_base_level
      result.bc_cases = result.bc_cases + 1
      if !level_ok {
        result.bc_level_mismatch = result.bc_level_mismatch + 1
      }
      if removed_mismatch {
        result.bc_removed_mismatch = result.bc_removed_mismatch + 1
      }
      if value_mismatch {
        result.bc_value_mismatch = result.bc_value_mismatch + 1
      }
      if !reorder_ok {
        result.bc_reorder_mismatch = result.bc_reorder_mismatch + 1
      }
      if !base_ok {
        result.bc_base_mismatch = result.bc_base_mismatch + 1
      }
      if !class_ok {
        result.bc_class_mismatch = result.bc_class_mismatch + 1
      }
      let passed = level_ok && reorder_ok && base_ok && class_ok
      if passed {
        result.bc_passed = result.bc_passed + 1
      } else {
        result.bc_failed = result.bc_failed + 1
        bidi_conformance_push_failure(
          result,
          "BC #" +
          ordinal.to_string() +
          " base=" +
          base_code.to_string() +
          " expectedLevels=" +
          bidi_conformance_join_strings(expected_levels) +
          " observedLevels=" +
          observed_levels +
          " expectedReorder=" +
          expected_reorder_str +
          " observedReorder=" +
          observed_reorder,
        )
      }
      let id = bidi_conformance_padded_id("BC", ordinal)
      bidi_conformance_update_checksum(
        result, "bidi-character-test", id, base_code, observed_levels, observed_reorder,
        passed,
      )
    }
    if found {
      start = end + 1
    } else {
      break
    }
  }
  guard ordinal == BC_EXPECTED_CASES &&
    result.bc_cases == BC_EXPECTED_CASES &&
    result.bc_passed + result.bc_failed == result.bc_cases else {
    abort(
      "bidi conformance BC fixture: expected " +
      BC_EXPECTED_CASES.to_string() +
      " cases, found " +
      result.bc_cases.to_string(),
    )
  }
}

///|
pub fn bidi_conformance_run() -> BidiConformanceResult {
  let result = bidi_conformance_new_result()
  bidi_conformance_validate_representatives()
  let ranges = bidi_conformance_load_class_ranges()
  bidi_conformance_validate_class_table(result, ranges)
  bidi_conformance_validate_bracket_and_mirror_tables(result)
  bidi_conformance_run_bidi_test(result, ranges)
  bidi_conformance_run_bidi_character_test(result, ranges)
  result
}

///|
fn bidi_conformance_passed(result : BidiConformanceResult) -> Bool {
  result.bt_cases == BT_EXPECTED_CASES &&
  result.bt_passed == BT_EXPECTED_CASES &&
  result.bt_failed == 0 &&
  result.bt_level_mismatch == 0 &&
  result.bt_removed_mismatch == 0 &&
  result.bt_value_mismatch == 0 &&
  result.bt_reorder_mismatch == 0 &&
  result.bt_base_mismatch == 0 &&
  result.bt_class_mismatch == 0 &&
  result.bc_cases == BC_EXPECTED_CASES &&
  result.bc_passed == BC_EXPECTED_CASES &&
  result.bc_failed == 0 &&
  result.bc_level_mismatch == 0 &&
  result.bc_removed_mismatch == 0 &&
  result.bc_value_mismatch == 0 &&
  result.bc_reorder_mismatch == 0 &&
  result.bc_base_mismatch == 0 &&
  result.bc_class_mismatch == 0 &&
  result.class_codepoints == CLASS_EXPECTED_CODEPOINTS &&
  result.class_matched == CLASS_EXPECTED_CODEPOINTS &&
  result.class_mismatched == 0 &&
  result.class_ranges == CLASS_EXPECTED_RANGES &&
  result.brackets == BRACKET_EXPECTED_ROWS &&
  result.mirrors == MIRROR_EXPECTED_ROWS &&
  result.bn_ranges == BN_EXPECTED_RANGES &&
  result.bn_codepoints == BN_EXPECTED_CODEPOINTS &&
  result.table_mismatch == 0 &&
  result.first_failures.length() == 0
}

///|
fn bidi_conformance_pass_lines(result : BidiConformanceResult) -> Array[String] {
  [
    "kind=moui-sun-text-bidi-conformance",
    "source=unicode-16.0.0-uax9",
    "bidi-test.cases=" + result.bt_cases.to_string(),
    "bidi-test.passed=" + result.bt_passed.to_string(),
    "bidi-test.failed=" + result.bt_failed.to_string(),
    "bidi-test.level.mismatch=" + result.bt_level_mismatch.to_string(),
    "bidi-test.removed.mismatch=" + result.bt_removed_mismatch.to_string(),
    "bidi-test.value.mismatch=" + result.bt_value_mismatch.to_string(),
    "bidi-test.reorder.mismatch=" + result.bt_reorder_mismatch.to_string(),
    "bidi-test.base.mismatch=" + result.bt_base_mismatch.to_string(),
    "bidi-test.class.mismatch=" + result.bt_class_mismatch.to_string(),
    "bidi-character-test.cases=" + result.bc_cases.to_string(),
    "bidi-character-test.passed=" + result.bc_passed.to_string(),
    "bidi-character-test.failed=" + result.bc_failed.to_string(),
    "bidi-character-test.level.mismatch=" + result.bc_level_mismatch.to_string(),
    "bidi-character-test.removed.mismatch=" +
    result.bc_removed_mismatch.to_string(),
    "bidi-character-test.value.mismatch=" + result.bc_value_mismatch.to_string(),
    "bidi-character-test.reorder.mismatch=" +
    result.bc_reorder_mismatch.to_string(),
    "bidi-character-test.base.mismatch=" + result.bc_base_mismatch.to_string(),
    "bidi-character-test.class.mismatch=" + result.bc_class_mismatch.to_string(),
    "class-table.codepoints=" + result.class_codepoints.to_string(),
    "class-table.matched=" + result.class_matched.to_string(),
    "class-table.mismatched=" + result.class_mismatched.to_string(),
    "class-table.ranges=" + result.class_ranges.to_string(),
    "brackets.rows=" + result.brackets.to_string(),
    "mirrors.rows=" + result.mirrors.to_string(),
    "bn.ranges=" + result.bn_ranges.to_string(),
    "bn.codepoints=" + result.bn_codepoints.to_string(),
    "checksum.fnv1a64=" + bidi_conformance_fnv_hex(result.checksum),
    "firstFailures=none",
    "provenance.derivedbidiclass.sha256=" + DERIVED_BIDI_CLASS_SHA256,
    "provenance.bidibrackets.sha256=" + BIDI_BRACKETS_SHA256,
    "provenance.bidimirroring.sha256=" + BIDI_MIRRORING_SHA256,
    "provenance.unicodedata.sha256=" + UNICODE_DATA_SHA256,
    "provenance.biditest.sha256=" + BIDI_TEST_SHA256,
    "provenance.bidicharactertest.sha256=" + BIDI_CHARACTER_TEST_SHA256,
  ]
}

///|
fn bidi_conformance_failure_summary(result : BidiConformanceResult) -> String {
  let ids = StringBuilder()
  for index in 0..<result.first_failures.length() {
    if index > 0 {
      ids.write_char(';')
    }
    ids.write_string(result.first_failures[index])
  }
  "FAILED bidiTestPassed=" +
  result.bt_passed.to_string() +
  " bidiTestFailed=" +
  result.bt_failed.to_string() +
  " bidiCharacterPassed=" +
  result.bc_passed.to_string() +
  " bidiCharacterFailed=" +
  result.bc_failed.to_string() +
  " classMismatched=" +
  result.class_mismatched.to_string() +
  " tableMismatch=" +
  result.table_mismatch.to_string() +
  " firstFailures=" +
  (if result.first_failures.length() == 0 { "none" } else { ids.to_string() })
}
