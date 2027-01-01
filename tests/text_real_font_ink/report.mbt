///|
fn text_real_font_ink_json_escape(value : String) -> String {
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
          builder.write_string(text_real_font_ink_hex_byte(code))
        } else {
          builder.write_char(ch)
        }
    }
  }
  builder.to_string()
}

///|
fn text_real_font_ink_hex_byte(value : Int32) -> String {
  let digits : Array[Char] = [
    '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'A', 'B', 'C', 'D', 'E', 'F',
  ]
  String::from_array([digits[value / 16 % 16], digits[value % 16]])
}

///|
fn text_real_font_ink_double_text(value : Double) -> String {
  if value == 0.0 {
    return "0.0"
  }
  if value == 16.0 {
    return "16.0"
  }
  value.to_string()
}

///|
fn text_real_font_ink_claim_flags_json(builder : StringBuilder) -> Unit {
  builder.write_string("\"claimFlags\":{")
  builder.write_string("\"performanceClaimed\":false,")
  builder.write_string("\"parityClaimed\":false,")
  builder.write_string("\"superiorityClaimed\":false,")
  builder.write_string("\"hardwareGpuClaimed\":false,")
  builder.write_string("\"physicalDesktopL3Claimed\":false,")
  builder.write_string("\"promotionClaimed\":false,")
  builder.write_string("\"releaseClaimed\":false,")
  builder.write_string("\"crossPlatformGlyphIdentityClaimed\":false,")
  builder.write_string("\"fullShapingClaimed\":false,")
  builder.write_string("\"colrEmojiInkClaimed\":false}")
}

///|
pub fn text_real_font_ink_fixture_json() -> String {
  let builder = StringBuilder(capacity=128)
  builder.write_string("{\"text\":")
  builder.write_string(
    "\"" +
    text_real_font_ink_json_escape(text_real_font_ink_fixture_text) +
    "\"",
  )
  builder.write_string(",\"pointSize\":")
  builder.write_string(
    text_real_font_ink_double_text(text_real_font_ink_fixture_point_size),
  )
  builder.write_string(",\"phaseX\":")
  builder.write_string(
    text_real_font_ink_double_text(text_real_font_ink_fixture_phase_x),
  )
  builder.write_string(",\"phaseY\":")
  builder.write_string(
    text_real_font_ink_double_text(text_real_font_ink_fixture_phase_y),
  )
  builder.write_string(",\"layout\":")
  builder.write_string(
    "\"" +
    text_real_font_ink_json_escape(text_real_font_ink_fixture_layout) +
    "\"",
  )
  builder.write_string("}")
  builder.to_string()
}

///|
fn text_real_font_ink_mask_json(
  builder : StringBuilder,
  mask : RealFontInkMaskFacts,
) -> Unit {
  builder.write_string("{\"width\":")
  builder.write_string(mask.width.to_string())
  builder.write_string(",\"height\":")
  builder.write_string(mask.height.to_string())
  builder.write_string(",\"offsetX\":")
  builder.write_string(mask.offset_x.to_string())
  builder.write_string(",\"offsetY\":")
  builder.write_string(mask.offset_y.to_string())
  builder.write_string(",\"pixelCount\":")
  builder.write_string(mask.pixel_count.to_string())
  builder.write_string(",\"inkPixelCount\":")
  builder.write_string(mask.ink_pixel_count.to_string())
  builder.write_string(",\"zeroPixelCount\":")
  builder.write_string(mask.zero_pixel_count.to_string())
  builder.write_string(",\"partialPixelCount\":")
  builder.write_string(mask.partial_pixel_count.to_string())
  builder.write_string(",\"maxCoverage\":")
  builder.write_string(mask.max_coverage.to_string())
  builder.write_string(",\"checksum\":\"")
  builder.write_string(mask.checksum)
  builder.write_string("\",\"pixels\":[")
  for index in 0..<mask.pixels.length() {
    if index > 0 {
      builder.write_string(",")
    }
    builder.write_string(mask.pixels[index].to_int().to_string())
  }
  builder.write_string("],\"probes\":{\"ink\":{\"x\":")
  builder.write_string(mask.ink_probe_x.to_string())
  builder.write_string(",\"y\":")
  builder.write_string(mask.ink_probe_y.to_string())
  builder.write_string(",\"coverage\":")
  builder.write_string(mask.max_coverage.to_string())
  builder.write_string("},\"background\":{\"x\":")
  builder.write_string(mask.background_probe_x.to_string())
  builder.write_string(",\"y\":")
  builder.write_string(mask.background_probe_y.to_string())
  builder.write_string(",\"coverage\":0}}}")
}

///|
fn text_real_font_ink_glyphs_json(
  builder : StringBuilder,
  glyphs : Array[RealFontInkGlyph],
) -> Unit {
  builder.write_string("[")
  for index in 0..<glyphs.length() {
    if index > 0 {
      builder.write_string(",")
    }
    let glyph = glyphs[index]
    builder.write_string("{\"text\":")
    builder.write_string(
      "\"" + text_real_font_ink_json_escape(glyph.text) + "\"",
    )
    builder.write_string(",\"codePoint\":")
    builder.write_string(glyph.code_point.to_string())
    builder.write_string(",\"glyphId\":")
    builder.write_string(glyph.glyph_id.to_string())
    builder.write_string("}")
  }
  builder.write_string("]")
}

///|
fn text_real_font_ink_observation_json(
  builder : StringBuilder,
  observation : RealFontInkObservation,
) -> Unit {
  builder.write_string("{\"font\":{\"path\":")
  builder.write_string(
    "\"" + text_real_font_ink_json_escape(observation.font.path) + "\"",
  )
  builder.write_string(",\"name\":")
  builder.write_string(
    "\"" + text_real_font_ink_json_escape(observation.font.name) + "\"",
  )
  builder.write_string(",\"bytes\":")
  builder.write_string(observation.font.bytes.to_string())
  builder.write_string(",\"sha256\":\"")
  builder.write_string(observation.font.sha256)
  builder.write_string("\"},\"metrics\":{\"unitsPerEm\":")
  builder.write_string(observation.metrics.units_per_em.to_string())
  builder.write_string(",\"ascent\":")
  builder.write_string(observation.metrics.ascent.to_string())
  builder.write_string(",\"descent\":")
  builder.write_string(observation.metrics.descent.to_string())
  builder.write_string("},\"glyphId\":")
  builder.write_string(observation.glyph_id.to_string())
  builder.write_string(",\"glyphs\":")
  text_real_font_ink_glyphs_json(builder, observation.glyphs)
  builder.write_string(",\"mask\":")
  text_real_font_ink_mask_json(builder, observation.mask)
  builder.write_string("}")
}

///|
pub fn text_real_font_ink_probe_json(
  outcome : RealFontInkProbeOutcome,
) -> String {
  let builder = StringBuilder(capacity=8192)
  builder.write_string("{\"schemaVersion\":1,")
  builder.write_string("\"kind\":\"moui-sun-text-real-font-ink-probe\",")
  builder.write_string("\"status\":")
  builder.write_string(
    "\"" + text_real_font_ink_json_escape(outcome.status) + "\"",
  )
  builder.write_string(",\"reason\":")
  builder.write_string(
    "\"" + text_real_font_ink_json_escape(outcome.reason) + "\"",
  )
  builder.write_string(",\"boundary\":")
  builder.write_string(
    "\"" + text_real_font_ink_json_escape(outcome.boundary) + "\"",
  )
  builder.write_string(",\"platform\":")
  builder.write_string(
    "\"" + text_real_font_ink_json_escape(outcome.platform) + "\"",
  )
  builder.write_string(",\"arch\":")
  builder.write_string(
    "\"" + text_real_font_ink_json_escape(outcome.arch) + "\"",
  )
  builder.write_string(",\"fixture\":")
  builder.write_string(text_real_font_ink_fixture_json())
  builder.write_string(",\"observation\":")
  match outcome.observation {
    Some(observation) =>
      text_real_font_ink_observation_json(builder, observation)
    None => builder.write_string("null")
  }
  builder.write_string(
    ",\"capabilities\":{\"TextShaping\":\"partial\",\"EmojiText\":\"partial\"},",
  )
  builder.write_string("\"promotions\":[],")
  text_real_font_ink_claim_flags_json(builder)
  builder.write_string("}")
  builder.to_string()
}

///|
pub fn text_real_font_ink_summary_markdown(
  outcome : RealFontInkProbeOutcome,
) -> String {
  let builder = StringBuilder(capacity=4096)
  builder.write_string("# Text real-font glyph-mask ink probe\n\n")
  builder.write_string("status: \{outcome.status}\n\n")
  builder.write_string("boundary: \{outcome.boundary}\n\n")
  if outcome.reason != "" {
    builder.write_string("reason: \{outcome.reason}\n\n")
  }
  builder.write_string("host: \{outcome.platform}/\n\{outcome.arch}\n\n")
  builder.write_string(
    "fixture: `\{text_real_font_ink_fixture_text}` at point size 16.0, phase 0.0/0.0, `LayoutConfig::new()`\n\n",
  )
  match outcome.observation {
    None => builder.write_string("observation: null\n")
    Some(observation) => {
      builder.write_string("font: `\{observation.font.path}`\n\n")
      builder.write_string("font SHA-256: `\{observation.font.sha256}`\n\n")
      builder.write_string(
        "metrics: unitsPerEm=\{observation.metrics.units_per_em}, ascent=\{observation.metrics.ascent}, descent=\{observation.metrics.descent}\n\n",
      )
      builder.write_string("glyph ids:")
      for glyph in observation.glyphs {
        builder.write_string(
          " \{glyph.text}=U+\{glyph.code_point}->\{glyph.glyph_id}",
        )
      }
      builder.write_string("\n\n")
      let mask = observation.mask
      builder.write_string(
        "mask: \{mask.width}x\{mask.height}, offset=(\{mask.offset_x}, \{mask.offset_y}), pixels=\{mask.pixel_count}, ink=\{mask.ink_pixel_count}, zero=\{mask.zero_pixel_count}, partial=\{mask.partial_pixel_count}, max=\{mask.max_coverage}\n\n",
      )
      builder.write_string("mask checksum: `\{mask.checksum}`\n\n")
      builder.write_string(
        "ink probe: (x=\{mask.ink_probe_x}, y=\{mask.ink_probe_y}) coverage=\{mask.max_coverage}\n\n",
      )
      builder.write_string(
        "background probe: (x=\{mask.background_probe_x}, y=\{mask.background_probe_y}) coverage=0\n\n",
      )
    }
  }
  builder.write_string(
    "capabilities: TextShaping=partial, EmojiText=partial\n\n",
  )
  builder.write_string("promotions: none\n\n")
  builder.write_string("claim flags: all false\n")
  builder.to_string()
}

///|
fn text_real_font_ink_cli_summary(outcome : RealFontInkProbeOutcome) -> String {
  match outcome.observation {
    Some(observation) => {
      let mask = observation.mask
      "text real-font ink: passed; platform=\{outcome.platform}; arch=\{outcome.arch}; font=\{observation.font.name}; sha256=\{observation.font.sha256}; unitsPerEm=\{observation.metrics.units_per_em}; ascent=\{observation.metrics.ascent}; descent=\{observation.metrics.descent}; glyphId=\{observation.glyph_id}; mask=\{mask.width}x\{mask.height} offset=(\{mask.offset_x},\{mask.offset_y}) pixels=\{mask.pixel_count} ink=\{mask.ink_pixel_count} zero=\{mask.zero_pixel_count} partial=\{mask.partial_pixel_count} max=\{mask.max_coverage}; checksum=\{mask.checksum}; inkProbe=(\{mask.ink_probe_x},\{mask.ink_probe_y}=\{mask.max_coverage}); backgroundProbe=(\{mask.background_probe_x},\{mask.background_probe_y}=0)"
    }
    None =>
      "text real-font ink: \{outcome.status}; reason=\{outcome.reason}; boundary=\{outcome.boundary}"
  }
}

///|
pub fn text_real_font_ink_cli_summary_line(
  outcome : RealFontInkProbeOutcome,
) -> String {
  text_real_font_ink_cli_summary(outcome)
}
