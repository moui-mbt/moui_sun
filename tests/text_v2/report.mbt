///|
/// One executable Sun text-v2 invariant case.
struct TextV2Case {
  id : String
  category : String
  input : String
  expected_invariant : String
  observed : String
  passed : Bool
}

///|
fn v2_add_case(
  cases : Array[TextV2Case],
  id : String,
  category : String,
  input : String,
  expected_invariant : String,
  observed : String,
  passed : Bool,
) -> Unit {
  cases.push({ id, category, input, expected_invariant, observed, passed, })
}

///|
fn v2_case_status(case : TextV2Case) -> String {
  if case.passed {
    "pass"
  } else {
    "fail"
  }
}

///|
fn v2_counts(cases : Array[TextV2Case]) -> (Int32, Int32, Int32) {
  let mut passed = 0
  for case in cases {
    if case.passed {
      passed = passed + 1
    }
  }
  (cases.length(), passed, cases.length() - passed)
}

///|
fn v2_report_json(cases : Array[TextV2Case]) -> String {
  let (total, passed, failed) = v2_counts(cases)
  let builder = StringBuilder(capacity=8192)
  builder.write_string("{")
  builder.write_string("\"schemaVersion\":1,")
  builder.write_string("\"kind\":\"moui-sun-text-v2\",")
  builder.write_string("\"suite\":\"tests/text_v2\",")
  builder.write_string("\"totals\":{")
  builder.write_string("\"cases\":")
  builder.write_string(total.to_string())
  builder.write_string(",\"passed\":")
  builder.write_string(passed.to_string())
  builder.write_string(",\"failed\":")
  builder.write_string(failed.to_string())
  builder.write_string("},")
  builder.write_string("\"cases\":[")
  for index in 0..<cases.length() {
    if index > 0 {
      builder.write_string(",")
    }
    let case = cases[index]
    builder.write_string("{")
    builder.write_string("\"id\":\"")
    builder.write_string(v2_json_escape(case.id))
    builder.write_string("\",")
    builder.write_string("\"category\":\"")
    builder.write_string(v2_json_escape(case.category))
    builder.write_string("\",")
    builder.write_string("\"input\":\"")
    builder.write_string(v2_json_escape(case.input))
    builder.write_string("\",")
    builder.write_string("\"expectedInvariant\":\"")
    builder.write_string(v2_json_escape(case.expected_invariant))
    builder.write_string("\",")
    builder.write_string("\"observed\":\"")
    builder.write_string(v2_json_escape(case.observed))
    builder.write_string("\",")
    builder.write_string("\"status\":\"")
    builder.write_string(v2_case_status(case))
    builder.write_string("\"}")
  }
  builder.write_string("]}")
  builder.to_string()
}

///|
fn v2_report_markdown(cases : Array[TextV2Case]) -> String {
  let (total, passed, failed) = v2_counts(cases)
  let builder = StringBuilder(capacity=8192)
  builder.write_string("# Sun text v2 conformance\n\n")
  builder.write_string("- Schema version: 1\n")
  builder.write_string("- Suite: `tests/text_v2`\n")
  builder.write_string("- Cases: ")
  builder.write_string(total.to_string())
  builder.write_string("\n- Passed: ")
  builder.write_string(passed.to_string())
  builder.write_string("\n- Failed: ")
  builder.write_string(failed.to_string())
  builder.write_string(
    "\n- Determinism: the JSON report has no timestamp or host-specific fields; two runs are byte-identical.\n\n",
  )
  builder.write_string(
    "| Case | Category | Status | Input | Expected invariant | Observed |\n",
  )
  builder.write_string("|---|---|---|---|---|---|\n")
  for case in cases {
    builder.write_string("| `")
    builder.write_string(v2_markdown_escape(case.id))
    builder.write_string("` | ")
    builder.write_string(v2_markdown_escape(case.category))
    builder.write_string(" | ")
    builder.write_string(v2_case_status(case))
    builder.write_string(" | ")
    builder.write_string(v2_markdown_escape(case.input))
    builder.write_string(" | ")
    builder.write_string(v2_markdown_escape(case.expected_invariant))
    builder.write_string(" | ")
    builder.write_string(v2_markdown_escape(case.observed))
    builder.write_string(" |\n")
  }
  if failed > 0 {
    builder.write_string("\n## Failures\n\n")
    for case in cases {
      if !case.passed {
        builder.write_string("- `")
        builder.write_string(v2_markdown_escape(case.id))
        builder.write_string("`: expected ")
        builder.write_string(v2_markdown_escape(case.expected_invariant))
        builder.write_string("; observed ")
        builder.write_string(v2_markdown_escape(case.observed))
        builder.write_string("\n")
      }
    }
  }
  builder.to_string()
}

///|
fn v2_json_escape(value : String) -> String {
  let builder = StringBuilder(capacity=value.length())
  for ch in value {
    match ch.to_int() {
      0x22 => builder.write_string("\\\"")
      0x5C => builder.write_string("\\\\")
      0x0A => builder.write_string("\\n")
      0x0D => builder.write_string("\\r")
      0x09 => builder.write_string("\\t")
      0x08 => builder.write_string("\\b")
      0x0C => builder.write_string("\\f")
      code =>
        if code < 0x20 {
          builder.write_string("\\u00")
          builder.write_string(v2_hex_byte(code))
        } else {
          builder.write_char(ch)
        }
    }
  }
  builder.to_string()
}

///|
fn v2_hex_byte(value : Int32) -> String {
  let digits : Array[Char] = [
    '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'A', 'B', 'C', 'D', 'E', 'F',
  ]
  String::from_array([digits[value / 16 % 16], digits[value % 16]])
}

///|
fn v2_markdown_escape(value : String) -> String {
  let builder = StringBuilder(capacity=value.length())
  for ch in value {
    match ch.to_int() {
      0x7C => builder.write_string("\\|")
      0x0A => builder.write_string(" ")
      0x0D => ()
      _ => builder.write_char(ch)
    }
  }
  builder.to_string()
}

///|
fn v2_int_list(values : Array[Int32]) -> String {
  let builder = StringBuilder(capacity=64)
  builder.write_string("[")
  for index in 0..<values.length() {
    if index > 0 {
      builder.write_string(",")
    }
    builder.write_string(values[index].to_string())
  }
  builder.write_string("]")
  builder.to_string()
}

///|
fn v2_bool_text(value : Bool) -> String {
  if value {
    "true"
  } else {
    "false"
  }
}

///|
fn v2_direction_text(direction : @sun_text.TextDirection) -> String {
  if direction == @sun_text.TextDirection::right_to_left() {
    "rtl"
  } else {
    "ltr"
  }
}

///|
fn v2_int_arrays_equal(left : Array[Int32], right : Array[Int32]) -> Bool {
  if left.length() != right.length() {
    return false
  }
  for index in 0..<left.length() {
    if left[index] != right[index] {
      return false
    }
  }
  true
}

///|
fn v2_channel_text(value : Byte) -> String {
  value.to_int().to_string()
}
