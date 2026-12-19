///|
fn shaping_double_json(value : Double) -> String {
  if value == 0.0 {
    "0"
  } else {
    value.to_string()
  }
}

///|
fn shaping_json_escape(value : String) -> String {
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
          builder.write_string(shaping_hex_byte(code))
        } else {
          builder.write_char(ch)
        }
    }
  }
  builder.to_string()
}

///|
fn shaping_hex_byte(value : Int32) -> String {
  let digits : Array[Char] = [
    '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'A', 'B', 'C', 'D', 'E', 'F',
  ]
  String::from_array([digits[value / 16 % 16], digits[value % 16]])
}

///|
fn shaping_flags_json(flags : ShapingGlyphFlags) -> String {
  let builder = StringBuilder(capacity=64)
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
fn shaping_metrics_json(metrics : ShapingMetrics) -> String {
  match metrics {
    Present(ascent, descent) =>
      "{\"status\":\"present\",\"ascent\":" +
      shaping_double_json(ascent) +
      ",\"descent\":" +
      shaping_double_json(descent) +
      "}"
    Absent(reason) =>
      "{\"status\":\"absent\",\"reason\":\"" +
      shaping_json_escape(reason) +
      "\"}"
  }
}

///|
fn shaping_run_canonical_state(
  backend : ShapingBackend,
  glyphs : Array[ShapingGlyph],
  total_advance : Double,
  metrics : ShapingMetrics,
  revision : Int32,
  deterministic : Bool,
) -> String {
  let builder = StringBuilder(capacity=4096)
  builder.write_string("backend=")
  builder.write_string(backend.label())
  builder.write_string(";deterministic=")
  builder.write_string(if deterministic { "true" } else { "false" })
  builder.write_string(";revision=")
  builder.write_string(revision.to_string())
  builder.write_string(";totalAdvance=")
  builder.write_string(shaping_double_json(total_advance))
  builder.write_string(";metrics=")
  builder.write_string(shaping_metrics_json(metrics))
  builder.write_string(";glyphCount=")
  builder.write_string(glyphs.length().to_string())
  for glyph in glyphs {
    builder.write_string(";g=")
    builder.write_string(glyph.glyph_id.to_string())
    builder.write_string(",")
    builder.write_string(glyph.cluster_offset.to_string())
    builder.write_string(",")
    builder.write_string(glyph.flags.bitmask().to_string())
    builder.write_string(",")
    builder.write_string(shaping_double_json(glyph.x_advance))
    builder.write_string(",")
    builder.write_string(shaping_double_json(glyph.y_advance))
    builder.write_string(",")
    builder.write_string(shaping_double_json(glyph.x_offset))
    builder.write_string(",")
    builder.write_string(shaping_double_json(glyph.y_offset))
  }
  builder.to_string()
}

///|
/// Create a shaped run and bind its deterministic SHA-256 state digest.
pub fn ShapedRun::new(
  backend~ : ShapingBackend,
  glyphs~ : Array[ShapingGlyph],
  total_advance~ : Double,
  metrics~ : ShapingMetrics,
  revision~ : Int32 = 0,
  deterministic~ : Bool = true,
) -> ShapedRun {
  let digest = sha256_text(
    shaping_run_canonical_state(
      backend, glyphs, total_advance, metrics, revision, deterministic,
    ),
  )
  { backend, glyphs, total_advance, metrics, revision, deterministic, digest, }
}

///|
/// Deterministic JSON report for one shaped run.
pub fn shaped_run_json(run : ShapedRun) -> String {
  let builder = StringBuilder(capacity=4096)
  builder.write_string("{")
  builder.write_string("\"schemaVersion\":1,")
  builder.write_string("\"kind\":\"moui-sun-shaped-run\",")
  builder.write_string("\"backend\":\"")
  builder.write_string(run.backend.label())
  builder.write_string("\",")
  builder.write_string("\"deterministic\":")
  builder.write_string(if run.deterministic { "true" } else { "false" })
  builder.write_string(",")
  builder.write_string("\"revision\":")
  builder.write_string(run.revision.to_string())
  builder.write_string(",")
  builder.write_string("\"digest\":\"")
  builder.write_string(shaping_json_escape(run.digest))
  builder.write_string("\",")
  builder.write_string("\"totalAdvance\":")
  builder.write_string(shaping_double_json(run.total_advance))
  builder.write_string(",")
  builder.write_string("\"metrics\":")
  builder.write_string(shaping_metrics_json(run.metrics))
  builder.write_string(",")
  builder.write_string("\"glyphCount\":")
  builder.write_string(run.glyphs.length().to_string())
  builder.write_string(",")
  builder.write_string("\"glyphs\":[")
  for index in 0..<run.glyphs.length() {
    if index > 0 {
      builder.write_string(",")
    }
    let glyph = run.glyphs[index]
    builder.write_string("{\"glyphId\":")
    builder.write_string(glyph.glyph_id.to_string())
    builder.write_string(",\"clusterOffset\":")
    builder.write_string(glyph.cluster_offset.to_string())
    builder.write_string(",\"xAdvance\":")
    builder.write_string(shaping_double_json(glyph.x_advance))
    builder.write_string(",\"yAdvance\":")
    builder.write_string(shaping_double_json(glyph.y_advance))
    builder.write_string(",\"xOffset\":")
    builder.write_string(shaping_double_json(glyph.x_offset))
    builder.write_string(",\"yOffset\":")
    builder.write_string(shaping_double_json(glyph.y_offset))
    builder.write_string(",\"flags\":")
    builder.write_string(shaping_flags_json(glyph.flags))
    builder.write_string("}")
  }
  builder.write_string("]}")
  builder.to_string()
}

///|
/// Deterministic Markdown state summary for one shaped run.
pub fn shaped_run_state_summary(run : ShapedRun) -> String {
  let builder = StringBuilder(capacity=2048)
  builder.write_string("# Shaped run state summary\n\n")
  builder.write_string("- Backend: `")
  builder.write_string(run.backend.label())
  builder.write_string("`\n")
  builder.write_string("- Deterministic: ")
  builder.write_string(if run.deterministic { "true" } else { "false" })
  builder.write_string("\n")
  builder.write_string("- Revision: ")
  builder.write_string(run.revision.to_string())
  builder.write_string("\n")
  builder.write_string("- Glyphs: ")
  builder.write_string(run.glyphs.length().to_string())
  builder.write_string("\n")
  builder.write_string("- Total advance: ")
  builder.write_string(shaping_double_json(run.total_advance))
  builder.write_string("\n")
  builder.write_string("- Metrics: ")
  builder.write_string(shaping_metrics_json(run.metrics))
  builder.write_string("\n")
  builder.write_string("- Digest: `")
  builder.write_string(run.digest)
  builder.write_string("`\n")
  builder.to_string()
}

///|
/// Deterministic JSON report for a shaping outcome, including its explicit
/// fallback reason or typed error.
pub fn shaping_outcome_json(
  request : ShapingRequest,
  outcome : ShapingOutcome,
) -> String {
  let builder = StringBuilder(capacity=4096)
  builder.write_string("{")
  builder.write_string("\"schemaVersion\":1,")
  builder.write_string("\"kind\":\"moui-sun-shaping-outcome\",")
  builder.write_string("\"status\":\"")
  builder.write_string(outcome.status())
  builder.write_string("\",")
  builder.write_string("\"requestTextLength\":")
  builder.write_string(request.text.length().to_string())
  builder.write_string(",")
  builder.write_string("\"revision\":")
  builder.write_string(request.revision.to_string())
  builder.write_string(",")
  match outcome {
    Native(run) => {
      builder.write_string("\"backend\":\"")
      builder.write_string(run.backend.label())
      builder.write_string("\",")
      builder.write_string("\"fallbackReason\":\"\",")
      builder.write_string("\"errorKind\":\"\",")
      builder.write_string("\"errorMessage\":\"\",")
      builder.write_string("\"run\":")
      builder.write_string(shaped_run_json(run))
    }
    Fallback(run, reason) => {
      builder.write_string("\"backend\":\"")
      builder.write_string(run.backend.label())
      builder.write_string("\",")
      builder.write_string("\"fallbackReason\":\"")
      builder.write_string(shaping_json_escape(reason))
      builder.write_string("\",")
      builder.write_string("\"errorKind\":\"\",")
      builder.write_string("\"errorMessage\":\"\",")
      builder.write_string("\"run\":")
      builder.write_string(shaped_run_json(run))
    }
    Failed(error) => {
      builder.write_string("\"backend\":\"\",")
      builder.write_string("\"fallbackReason\":\"\",")
      builder.write_string("\"errorKind\":\"")
      builder.write_string(error.kind())
      builder.write_string("\",")
      builder.write_string("\"errorMessage\":\"")
      builder.write_string(shaping_json_escape(error.message()))
      builder.write_string("\",")
      builder.write_string("\"run\":null")
    }
  }
  builder.write_string("}")
  builder.to_string()
}
