///|
fn shaping_ascii_letter(code : Int32) -> Bool {
  (code >= 0x41 && code <= 0x5A) || (code >= 0x61 && code <= 0x7A)
}

///|
fn shaping_ascii_digit(code : Int32) -> Bool {
  code >= 0x30 && code <= 0x39
}

///|
/// Validate that a MoonBit UTF-16 string contains no unpaired surrogate
/// code units. All shaping offsets use UTF-16 code-unit indices.
pub fn validate_shaping_text(text : String) -> Result[Unit, ShapingError] {
  let length = text.length()
  if length > max_shaping_text_utf16 {
    return Err(OversizedText(length, max_shaping_text_utf16))
  }
  let chars = text.to_array()
  let mut index = 0
  while index < chars.length() {
    let code = chars[index].to_int()
    if code >= 0xD800 && code <= 0xDBFF {
      if index + 1 >= chars.length() {
        return Err(MalformedInput("text ends with an unpaired high surrogate"))
      }
      let low = chars[index + 1].to_int()
      if low < 0xDC00 || low > 0xDFFF {
        return Err(
          MalformedInput(
            "text contains a high surrogate followed by a non-low surrogate",
          ),
        )
      }
      index = index + 2
    } else if code >= 0xDC00 && code <= 0xDFFF {
      return Err(MalformedInput("text contains an unpaired low surrogate"))
    } else {
      index = index + 1
    }
  }
  Ok(())
}

///|
fn validate_shaping_script(script : String) -> Result[Unit, ShapingError] {
  if script.length() != 4 {
    return Err(
      MalformedInput("script tag must be four ISO 15924 ASCII letters"),
    )
  }
  for ch in script {
    if !shaping_ascii_letter(ch.to_int()) {
      return Err(MalformedInput("script tag must contain only ASCII letters"))
    }
  }
  Ok(())
}

///|
fn validate_shaping_language(language : String) -> Result[Unit, ShapingError] {
  if language.length() > 64 {
    return Err(MalformedInput("language tag exceeds 64 UTF-16 units"))
  }
  for ch in language {
    let code = ch.to_int()
    if !(shaping_ascii_letter(code) ||
      shaping_ascii_digit(code) ||
      code == 0x2D ||
      code == 0x5F) {
      return Err(
        MalformedInput("language tag contains a non-BCP47 ASCII character"),
      )
    }
  }
  Ok(())
}

///|
fn validate_shaping_feature(
  feature : ShapingFeature,
) -> Result[Unit, ShapingError] {
  let tag = feature.tag
  if tag.length() != 4 {
    return Err(
      MalformedInput(
        "OpenType feature tags must be exactly four ASCII characters",
      ),
    )
  }
  let chars = tag.to_array()
  if chars.length() != 4 {
    return Err(
      MalformedInput("OpenType feature tags must be four UTF-16 code units"),
    )
  }
  for ch in chars {
    let code = ch.to_int()
    if code < 0x20 || code > 0x7E {
      return Err(
        MalformedInput(
          "OpenType feature tag contains a non-printable ASCII character",
        ),
      )
    }
  }
  Ok(())
}

///|
fn validate_shaping_font_source(
  source : ShapingFontSource,
) -> Result[Unit, ShapingError] {
  match source {
    FontBytes(data, index) => {
      if index < 0 || index > 65535 {
        return Err(InvalidFont("font face index is outside 0..65535"))
      }
      if data.length() == 0 || data.length() > max_shaping_font_bytes {
        return Err(
          InvalidFont("font bytes are empty or exceed the 8 MiB shaping limit"),
        )
      }
    }
    FontFile(path, index) => {
      if index < 0 || index > 65535 {
        return Err(InvalidFont("font face index is outside 0..65535"))
      }
      if path.length() == 0 || path.length() > 2048 {
        return Err(
          InvalidFont("font file path is empty or exceeds 2048 UTF-16 units"),
        )
      }
      for ch in path {
        if ch.to_int() == 0 {
          return Err(MalformedInput("font file path contains a NUL code unit"))
        }
      }
    }
    LoadedFace(name, index, units_per_em, ascent, descent) => {
      if index < 0 || index > 65535 {
        return Err(InvalidFont("loaded face index is outside 0..65535"))
      }
      if name.length() == 0 || name.length() > 256 {
        return Err(
          InvalidFont(
            "loaded face reference is empty or exceeds 256 UTF-16 units",
          ),
        )
      }
      if units_per_em <= 0 || units_per_em > 65536 {
        return Err(InvalidFont("loaded face units_per_em is outside 1..65536"))
      }
      if ascent < 0 || descent < 0 {
        return Err(
          InvalidFont(
            "loaded face ascent and descent must be non-negative design-unit magnitudes",
          ),
        )
      }
    }
  }
  Ok(())
}

///|
/// Validate a shaping request before encoding or dispatching to a backend.
pub fn validate_shaping_request(
  request : ShapingRequest,
) -> Result[Unit, ShapingError] {
  match validate_shaping_text(request.text) {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  match validate_shaping_script(request.script) {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  match validate_shaping_language(request.language) {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  let point_size = request.point_size
  if !point_size.is_finite() ||
    point_size <= 0.0 ||
    point_size > max_shaping_point_size {
    return Err(MalformedInput("point size must be finite and within 0..1024"))
  }
  if request.features.length() > max_shaping_features {
    return Err(
      OversizedFeatures(request.features.length(), max_shaping_features),
    )
  }
  for feature in request.features {
    match validate_shaping_feature(feature) {
      Err(error) => return Err(error)
      Ok(_) => ()
    }
  }
  match validate_shaping_font_source(request.font_source) {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  Ok(())
}

///|
/// Verify that a shaped run's revision matches the request it was produced
/// for. This catches stale cached runs before downstream consumption.
pub fn verify_shaping_revision(
  request : ShapingRequest,
  run : ShapedRun,
) -> Result[Unit, ShapingError] {
  if request.revision != run.revision {
    return Err(StaleRevision(request.revision, run.revision))
  }
  Ok(())
}

///|
fn shaped_run_total_x_advance(run : ShapedRun) -> Double {
  let mut total = 0.0
  for glyph in run.glyphs {
    total = total + glyph.x_advance
  }
  total
}

///|
fn shaping_width_consistent(run : ShapedRun) -> Bool {
  let expected = shaped_run_total_x_advance(run)
  (run.total_advance - expected).abs() <= 0.01
}

///|
/// Validate a shaped run against a request's bounds and revision.
pub fn validate_shaped_run(
  request : ShapingRequest,
  run : ShapedRun,
) -> Result[Unit, ShapingError] {
  if run.glyphs.length() > max_shaping_glyphs {
    return Err(OversizedGlyphs(run.glyphs.length(), max_shaping_glyphs))
  }
  if !run.total_advance.is_finite() || run.total_advance < 0.0 {
    return Err(
      MalformedInput("shaped run total advance is non-finite or negative"),
    )
  }
  if !shaping_width_consistent(run) {
    return Err(
      MalformedInput(
        "shaped run total advance is inconsistent with glyph advances",
      ),
    )
  }
  if request.revision != run.revision {
    return Err(StaleRevision(request.revision, run.revision))
  }
  let text_limit = request.text.length()
  for glyph in run.glyphs {
    if glyph.cluster_offset < 0 || glyph.cluster_offset > text_limit {
      return Err(
        MalformedInput("shaped glyph cluster offset is outside the source text"),
      )
    }
    if glyph.glyph_id < 0 {
      return Err(MalformedInput("shaped glyph id is negative"))
    }
    if !(glyph.x_advance.is_finite() &&
      glyph.y_advance.is_finite() &&
      glyph.x_offset.is_finite() &&
      glyph.y_offset.is_finite()) {
      return Err(MalformedInput("shaped glyph metrics are non-finite"))
    }
  }
  Ok(())
}
