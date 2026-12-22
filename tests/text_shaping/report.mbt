///|
pub struct TextShapingCase {
  id : String
  category : String
  backend : String
  direction : String
  input_text : String
  expected_invariant : String
  observed : String
  passed : Bool
  error_kind : String
  fallback_reason : String
  glyph_count : Int32
  advance_count : Int32
  total_advance : Double
  width_consistent : Bool
  cluster_monotonic : Bool
  collapse_observed : Bool
  mark_offset_observed : Bool
  reorder_observed : Bool
  glyphs : Array[@shaping.ShapingGlyph]
}

///|
pub fn text_shaping_counts(
  cases : Array[TextShapingCase],
) -> (Int32, Int32, Int32) {
  let mut passed = 0
  for case in cases {
    if case.passed {
      passed += 1
    }
  }
  (cases.length(), passed, cases.length() - passed)
}

///|
fn text_shaping_json_escape(value : String) -> String {
  let builder = StringBuilder(capacity=value.length() + 8)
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
          builder.write_string(text_shaping_hex_byte(code))
        } else {
          builder.write_char(ch)
        }
    }
  }
  builder.to_string()
}

///|
fn text_shaping_hex_byte(value : Int32) -> String {
  let digits : Array[Char] = [
    '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'A', 'B', 'C', 'D', 'E', 'F',
  ]
  String::from_array([digits[value / 16 % 16], digits[value % 16]])
}

///|
fn text_shaping_flags_json(flags : @shaping.ShapingGlyphFlags) -> String {
  let builder = StringBuilder(capacity=48)
  builder.write_string("[")
  let mut first = true
  if flags.ligature {
    builder.write_string("\"ligature\"")
    first = false
  }
  if flags.mark {
    if !first {
      builder.write_string(",")
    }
    builder.write_string("\"mark\"")
    first = false
  }
  if flags.contextual {
    if !first {
      builder.write_string(",")
    }
    builder.write_string("\"contextual\"")
    first = false
  }
  if flags.substitute {
    if !first {
      builder.write_string(",")
    }
    builder.write_string("\"substitute\"")
  }
  builder.write_string("]")
  builder.to_string()
}

///|
fn text_shaping_glyph_json(glyph : @shaping.ShapingGlyph) -> String {
  let builder = StringBuilder(capacity=160)
  builder.write_string("{\"glyphId\":")
  builder.write_string(glyph.glyph_id.to_string())
  builder.write_string(",\"clusterOffset\":")
  builder.write_string(glyph.cluster_offset.to_string())
  builder.write_string(",\"xAdvance\":")
  builder.write_string(text_shaping_double_text(glyph.x_advance))
  builder.write_string(",\"yAdvance\":")
  builder.write_string(text_shaping_double_text(glyph.y_advance))
  builder.write_string(",\"xOffset\":")
  builder.write_string(text_shaping_double_text(glyph.x_offset))
  builder.write_string(",\"yOffset\":")
  builder.write_string(text_shaping_double_text(glyph.y_offset))
  builder.write_string(",\"flags\":")
  builder.write_string(text_shaping_flags_json(glyph.flags))
  builder.write_string("}")
  builder.to_string()
}

///|
fn text_shaping_case_state(case : TextShapingCase) -> String {
  let builder = StringBuilder(capacity=512)
  builder.write_string("id=")
  builder.write_string(case.id)
  builder.write_string(";backend=")
  builder.write_string(case.backend)
  builder.write_string(";direction=")
  builder.write_string(case.direction)
  builder.write_string(";textLength=")
  builder.write_string(case.input_text.length().to_string())
  builder.write_string(";errorKind=")
  builder.write_string(case.error_kind)
  builder.write_string(";fallbackReason=")
  builder.write_string(case.fallback_reason)
  builder.write_string(";glyphs=[")
  for index in 0..<case.glyphs.length() {
    if index > 0 {
      builder.write_string(";")
    }
    let glyph = case.glyphs[index]
    builder.write_string(glyph.glyph_id.to_string())
    builder.write_string(",")
    builder.write_string(glyph.cluster_offset.to_string())
    builder.write_string(",")
    builder.write_string(text_shaping_double_text(glyph.x_advance))
    builder.write_string(",")
    builder.write_string(text_shaping_double_text(glyph.y_advance))
    builder.write_string(",")
    builder.write_string(text_shaping_double_text(glyph.x_offset))
    builder.write_string(",")
    builder.write_string(text_shaping_double_text(glyph.y_offset))
    builder.write_string(",")
    builder.write_string(glyph.flags.bitmask().to_string())
  }
  builder.write_string("];totalAdvance=")
  builder.write_string(text_shaping_double_text(case.total_advance))
  builder.to_string()
}

///|
fn text_shaping_report_state(cases : Array[TextShapingCase]) -> String {
  let builder = StringBuilder(capacity=4096)
  for case in cases {
    builder.write_string(text_shaping_case_state(case))
    builder.write_string("\n")
  }
  builder.to_string()
}

///|
pub fn text_shaping_report_json(cases : Array[TextShapingCase]) -> String {
  let (total, passed, failed) = text_shaping_counts(cases)
  let mut glyphs = 0
  let mut advances = 0
  let mut collapse_cases = 0
  let mut mark_offset_cases = 0
  let mut error_cases = 0
  let mut fallback_cases = 0
  for case in cases {
    glyphs += case.glyph_count
    advances += case.advance_count
    if case.collapse_observed {
      collapse_cases += 1
    }
    if case.mark_offset_observed {
      mark_offset_cases += 1
    }
    if case.error_kind != "" {
      error_cases += 1
    }
    if case.fallback_reason != "" {
      fallback_cases += 1
    }
  }
  let builder = StringBuilder(capacity=8192)
  builder.write_string("{")
  builder.write_string("\"schemaVersion\":1,")
  builder.write_string("\"kind\":\"moui-sun-text-shaping-scripted\",")
  builder.write_string("\"suite\":\"tests/text_shaping\",")
  builder.write_string("\"mode\":\"scripted-contract-fixtures\",")
  builder.write_string("\"backend\":\"scripted-fixture\",")
  builder.write_string("\"deterministic\":true,")
  builder.write_string("\"runtimeObserved\":false,")
  builder.write_string("\"compileOnly\":false,")
  builder.write_string(
    "\"evidenceBoundary\":\"scripted-contract-fixtures; not platform runtime observation; glyph ids and metrics remain host-local and do not claim cross-platform identity; TextShaping and EmojiText remain partial\",",
  )
  builder.write_string(
    "\"capabilities\":{\"TextShaping\":\"partial\",\"EmojiText\":\"partial\"},",
  )
  builder.write_string("\"promotions\":[],")
  builder.write_string("\"physicalDesktopL3\":false,")
  builder.write_string("\"crossPlatformGlyphIdentity\":false,")
  builder.write_string("\"colorEmojiObserved\":false,")
  builder.write_string("\"totals\":{")
  builder.write_string("\"cases\":")
  builder.write_string(total.to_string())
  builder.write_string(",\"passed\":")
  builder.write_string(passed.to_string())
  builder.write_string(",\"failed\":")
  builder.write_string(failed.to_string())
  builder.write_string(",\"glyphs\":")
  builder.write_string(glyphs.to_string())
  builder.write_string(",\"advances\":")
  builder.write_string(advances.to_string())
  builder.write_string(",\"collapseCases\":")
  builder.write_string(collapse_cases.to_string())
  builder.write_string(",\"markOffsetCases\":")
  builder.write_string(mark_offset_cases.to_string())
  builder.write_string(",\"errorCases\":")
  builder.write_string(error_cases.to_string())
  builder.write_string(",\"fallbackCases\":")
  builder.write_string(fallback_cases.to_string())
  builder.write_string("},")
  builder.write_string("\"checksum\":\"")
  builder.write_string(@shaping.sha256_text(text_shaping_report_state(cases)))
  builder.write_string("\",")
  builder.write_string("\"cases\":[")
  for index in 0..<cases.length() {
    if index > 0 {
      builder.write_string(",")
    }
    let case = cases[index]
    builder.write_string("{")
    builder.write_string("\"id\":\"")
    builder.write_string(text_shaping_json_escape(case.id))
    builder.write_string("\",")
    builder.write_string("\"category\":\"")
    builder.write_string(text_shaping_json_escape(case.category))
    builder.write_string("\",")
    builder.write_string("\"backend\":\"")
    builder.write_string(text_shaping_json_escape(case.backend))
    builder.write_string("\",")
    builder.write_string("\"direction\":\"")
    builder.write_string(text_shaping_json_escape(case.direction))
    builder.write_string("\",")
    builder.write_string("\"inputText\":\"")
    builder.write_string(text_shaping_json_escape(case.input_text))
    builder.write_string("\",")
    builder.write_string("\"expectedInvariant\":\"")
    builder.write_string(text_shaping_json_escape(case.expected_invariant))
    builder.write_string("\",")
    builder.write_string("\"observed\":\"")
    builder.write_string(text_shaping_json_escape(case.observed))
    builder.write_string("\",")
    builder.write_string("\"status\":\"")
    builder.write_string(if case.passed { "pass" } else { "fail" })
    builder.write_string("\",")
    builder.write_string("\"errorKind\":\"")
    builder.write_string(text_shaping_json_escape(case.error_kind))
    builder.write_string("\",")
    builder.write_string("\"fallbackReason\":\"")
    builder.write_string(text_shaping_json_escape(case.fallback_reason))
    builder.write_string("\",")
    builder.write_string("\"glyphCount\":")
    builder.write_string(case.glyph_count.to_string())
    builder.write_string(",\"advanceCount\":")
    builder.write_string(case.advance_count.to_string())
    builder.write_string(",\"totalAdvance\":")
    builder.write_string(text_shaping_double_text(case.total_advance))
    builder.write_string(",\"widthConsistent\":")
    builder.write_string(if case.width_consistent { "true" } else { "false" })
    builder.write_string(",\"clusterMonotonic\":")
    builder.write_string(if case.cluster_monotonic { "true" } else { "false" })
    builder.write_string(",\"collapseObserved\":")
    builder.write_string(if case.collapse_observed { "true" } else { "false" })
    builder.write_string(",\"markOffsetObserved\":")
    builder.write_string(
      if case.mark_offset_observed {
        "true"
      } else {
        "false"
      },
    )
    builder.write_string(",\"reorderObserved\":")
    builder.write_string(if case.reorder_observed { "true" } else { "false" })
    builder.write_string(",\"checksum\":\"")
    builder.write_string(@shaping.sha256_text(text_shaping_case_state(case)))
    builder.write_string("\",\"glyphs\":[")
    for glyph_index in 0..<case.glyphs.length() {
      if glyph_index > 0 {
        builder.write_string(",")
      }
      builder.write_string(text_shaping_glyph_json(case.glyphs[glyph_index]))
    }
    builder.write_string("]}")
  }
  builder.write_string("]}")
  builder.to_string()
}

///|
pub fn text_shaping_report_markdown(cases : Array[TextShapingCase]) -> String {
  let (total, passed, failed) = text_shaping_counts(cases)
  let builder = StringBuilder(capacity=8192)
  builder.write_string("# Sun scripted text shaping proof\n\n")
  builder.write_string("- Schema version: 1\n")
  builder.write_string("- Suite: `tests/text_shaping`\n")
  builder.write_string(
    "- Evidence mode: scripted shaped-run/cluster fixtures; not platform runtime observation\n",
  )
  builder.write_string("- Runtime observed: `false`\n")
  builder.write_string("- Cases: ")
  builder.write_string(total.to_string())
  builder.write_string("\n- Passed: ")
  builder.write_string(passed.to_string())
  builder.write_string("\n- Failed: ")
  builder.write_string(failed.to_string())
  builder.write_string(
    "\n- Determinism: no timestamp, path, or host-specific font id is recorded; two runs are byte-identical.\n\n",
  )
  builder.write_string(
    "| Case | Category | Backend | Direction | Glyphs | Advances | Total advance | Collapse | Mark offset | Reorder | Status |\n",
  )
  builder.write_string("|---|---|---|---|---:|---:|---:|---|---|---|---|\n")
  for case in cases {
    builder.write_string("| `")
    builder.write_string(text_shaping_markdown_escape(case.id))
    builder.write_string("` | ")
    builder.write_string(text_shaping_markdown_escape(case.category))
    builder.write_string(" | ")
    builder.write_string(text_shaping_markdown_escape(case.backend))
    builder.write_string(" | ")
    builder.write_string(case.direction)
    builder.write_string(" | ")
    builder.write_string(case.glyph_count.to_string())
    builder.write_string(" | ")
    builder.write_string(case.advance_count.to_string())
    builder.write_string(" | ")
    builder.write_string(text_shaping_double_text(case.total_advance))
    builder.write_string(" | ")
    builder.write_string(if case.collapse_observed { "true" } else { "false" })
    builder.write_string(" | ")
    builder.write_string(
      if case.mark_offset_observed {
        "true"
      } else {
        "false"
      },
    )
    builder.write_string(" | ")
    builder.write_string(if case.reorder_observed { "true" } else { "false" })
    builder.write_string(" | ")
    builder.write_string(if case.passed { "pass" } else { "fail" })
    builder.write_string(" |\n")
  }
  builder.write_string("\n## Evidence boundary\n\n")
  builder.write_string(
    "These cases exercise the portable shaped-run contract and cluster/caret mapping with scripted fixtures. They are not HarfBuzz, CoreText, or DirectWrite runtime observations. `TextShaping` and `EmojiText` remain `partial`; no cross-platform glyph identity, color-emoji ink, or physical-desktop L3 claim is made.\n",
  )
  if failed > 0 {
    builder.write_string("\n## Failures\n\n")
    for case in cases {
      if !case.passed {
        builder.write_string("- `")
        builder.write_string(text_shaping_markdown_escape(case.id))
        builder.write_string("`: ")
        builder.write_string(text_shaping_markdown_escape(case.observed))
        builder.write_string("\n")
      }
    }
  }
  builder.to_string()
}

///|
fn text_shaping_markdown_escape(value : String) -> String {
  let builder = StringBuilder(capacity=value.length())
  for ch in value {
    match ch {
      '|' => builder.write_string("\\|")
      '\n' => builder.write_string(" ")
      '\r' => builder.write_string(" ")
      _ => builder.write_char(ch)
    }
  }
  builder.to_string()
}
