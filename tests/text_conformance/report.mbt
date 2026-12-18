///|
/// One executable text-conformance case.
struct ConformanceCase {
  id : String
  category : String
  input : String
  expected_invariant : String
  observed : String
  passed : Bool
}

///|
fn add_conformance_case(
  cases : Array[ConformanceCase],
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
fn conformance_case_status(case : ConformanceCase) -> String {
  if case.passed {
    "pass"
  } else {
    "fail"
  }
}

///|
fn conformance_counts(cases : Array[ConformanceCase]) -> (Int32, Int32, Int32) {
  let mut passed = 0
  for case in cases {
    if case.passed {
      passed = passed + 1
    }
  }
  (cases.length(), passed, cases.length() - passed)
}

///|
fn conformance_report_json(cases : Array[ConformanceCase]) -> String {
  let (total, passed, failed) = conformance_counts(cases)
  let builder = StringBuilder(capacity=4096)
  builder.write_string("{")
  builder.write_string("\"schemaVersion\":1,")
  builder.write_string("\"kind\":\"moui-sun-text-conformance\",")
  builder.write_string("\"suite\":\"tests/text_conformance\",")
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
    builder.write_string(json_escape(case.id))
    builder.write_string("\",")
    builder.write_string("\"category\":\"")
    builder.write_string(json_escape(case.category))
    builder.write_string("\",")
    builder.write_string("\"input\":\"")
    builder.write_string(json_escape(case.input))
    builder.write_string("\",")
    builder.write_string("\"expectedInvariant\":\"")
    builder.write_string(json_escape(case.expected_invariant))
    builder.write_string("\",")
    builder.write_string("\"observed\":\"")
    builder.write_string(json_escape(case.observed))
    builder.write_string("\",")
    builder.write_string("\"status\":\"")
    builder.write_string(conformance_case_status(case))
    builder.write_string("\"}")
  }
  builder.write_string("]}")
  builder.to_string()
}

///|
fn conformance_report_markdown(cases : Array[ConformanceCase]) -> String {
  let (total, passed, failed) = conformance_counts(cases)
  let builder = StringBuilder(capacity=4096)
  builder.write_string("# Sun text conformance\n\n")
  builder.write_string("- Schema version: 1\n")
  builder.write_string("- Suite: `tests/text_conformance`\n")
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
    builder.write_string(markdown_escape(case.id))
    builder.write_string("` | ")
    builder.write_string(markdown_escape(case.category))
    builder.write_string(" | ")
    builder.write_string(conformance_case_status(case))
    builder.write_string(" | ")
    builder.write_string(markdown_escape(case.input))
    builder.write_string(" | ")
    builder.write_string(markdown_escape(case.expected_invariant))
    builder.write_string(" | ")
    builder.write_string(markdown_escape(case.observed))
    builder.write_string(" |\n")
  }
  if failed > 0 {
    builder.write_string("\n## Failures\n\n")
    for case in cases {
      if !case.passed {
        builder.write_string("- `")
        builder.write_string(markdown_escape(case.id))
        builder.write_string("`: expected ")
        builder.write_string(markdown_escape(case.expected_invariant))
        builder.write_string("; observed ")
        builder.write_string(markdown_escape(case.observed))
        builder.write_string("\n")
      }
    }
  }
  builder.to_string()
}

///|
fn json_escape(value : String) -> String {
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
          builder.write_string(hex_byte(code))
        } else {
          builder.write_char(ch)
        }
    }
  }
  builder.to_string()
}

///|
fn hex_byte(value : Int32) -> String {
  let digits : Array[Char] = [
    '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'A', 'B', 'C', 'D', 'E', 'F',
  ]
  String::from_array([digits[value / 16 % 16], digits[value % 16]])
}

///|
fn markdown_escape(value : String) -> String {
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
fn int_list(values : Array[Int32]) -> String {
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
fn bool_text(value : Bool) -> String {
  if value {
    "true"
  } else {
    "false"
  }
}

///|
fn grapheme_boundaries(text : String) -> Array[Int32] {
  let boundaries = []
  for cluster in @text.segment_graphemes(text) {
    boundaries.push(cluster.get_start_index())
  }
  boundaries.push(text.length())
  boundaries
}

///|
fn fallback_span_debug(plan : @text.FontFallbackPlan) -> String {
  let builder = StringBuilder(capacity=128)
  builder.write_string("[")
  let spans = plan.get_spans()
  for index in 0..<spans.length() {
    if index > 0 {
      builder.write_string(", ")
    }
    let span = spans[index]
    builder.write_string(span.get_face_index().to_string())
    builder.write_string(":")
    builder.write_string(span.get_char_count().to_string())
    builder.write_string(":")
    builder.write_string(span.get_text())
  }
  builder.write_string("]")
  builder.to_string()
}

///|
fn visual_run_debug(plan : @text.BidiPlan) -> String {
  let builder = StringBuilder(capacity=128)
  builder.write_string("[")
  let runs = plan.get_runs()
  for index in 0..<runs.length() {
    if index > 0 {
      builder.write_string(", ")
    }
    let run = runs[index]
    builder.write_string(
      if run.get_direction() == @text.TextDirection::left_to_right() {
        "ltr"
      } else {
        "rtl"
      },
    )
    builder.write_string("@")
    builder.write_string(run.get_start_index().to_string())
    builder.write_string("..")
    builder.write_string(run.get_end_index().to_string())
  }
  builder.write_string("]")
  builder.to_string()
}

///|
fn caret_debug(caret : @text.TextCaret) -> String {
  "index=" +
  caret.get_index().to_string() +
  " line=" +
  caret.get_line().to_string() +
  " x=" +
  caret.get_x().to_string()
}

///|
fn face_from_codepoints(
  codepoints : Array[Int32],
) -> Result[@text.FontFace, @text.FontParseError] {
  @text.FontFace::from_bytes(fixture_bytes_for_codepoints(codepoints))
}
