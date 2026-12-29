///|
fn simplified_font_metrics(
  source : ShapingFontSource,
  point_size : Double,
) -> Result[ShapingMetrics, ShapingError] {
  match source {
    FontBytes(data, index) =>
      match @text.FontData::new(data, font_index=index).parse() {
        Err(_) =>
          Err(
            InvalidFont(
              "font bytes cannot be parsed by the portable simplified shaper",
            ),
          )
        Ok(face) => {
          let metrics = face.get_metrics()
          let units = metrics.units_per_em()
          guard units > 0 else {
            return Err(InvalidFont("font design units per em is zero"))
          }
          let ascent = metrics.ascent().to_double() *
            point_size /
            units.to_double()
          let descent = (-metrics.descent()).to_double().max(0.0) *
            point_size /
            units.to_double()
          Ok(Present(ascent.max(0.0), descent))
        }
      }
    FontFile(_, _) =>
      Ok(
        Absent(
          "simplified fallback cannot read file-backed font metrics without host file access",
        ),
      )
    LoadedFace(_, _, units_per_em, ascent, descent) => {
      let ascent_points = ascent.to_double() *
        point_size /
        units_per_em.to_double()
      let descent_points = descent.to_double() *
        point_size /
        units_per_em.to_double()
      Ok(Present(ascent_points, descent_points))
    }
  }
}

///|
/// Shape with the portable simplified grapheme-cluster contract. Each
/// grapheme cluster emits one advancing base glyph; subsequent scalars in the
/// cluster (combining marks, variation selectors, ZWJ continuations) share
/// the base cluster offset with zero advance and the mark flag, so a
/// Devanagari matra or Arabic vowel mark never splits its base or takes
/// independent caret space. Right-to-left runs emit the logical glyph list in
/// reverse visual order. The result is always tagged `Simplified`; callers
/// that reach this path because a native bridge is unavailable must preserve
/// the fallback reason separately.
pub fn shape_simplified(
  request : ShapingRequest,
) -> Result[ShapedRun, ShapingError] {
  match validate_shaping_request(request) {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  let metrics = match
    simplified_font_metrics(request.font_source, request.point_size) {
    Err(error) => return Err(error)
    Ok(value) => value
  }
  let advance = (request.point_size * 0.6).to_int().to_double()
  let glyphs : Array[ShapingGlyph] = []
  let clusters = @text.segment_graphemes(request.text)
  for cluster in clusters {
    let mut cursor = cluster.get_start_index()
    let mut first_in_cluster = true
    while cursor < cluster.get_end_index() {
      match request.text.get_char(cursor) {
        Some(_) => {
          if first_in_cluster {
            glyphs.push(
              ShapingGlyph::new(
                glyph_id=cluster.get_start_index(),
                cluster_offset=cluster.get_start_index(),
                x_advance=advance,
              ),
            )
            first_in_cluster = false
          } else {
            glyphs.push(
              ShapingGlyph::new(
                glyph_id=cluster.get_start_index(),
                cluster_offset=cluster.get_start_index(),
                x_advance=0.0,
                flags=ShapingGlyphFlags::from_bitmask(2),
              ),
            )
          }
          cursor = simplified_next_scalar_index(request.text, cursor)
        }
        None => cursor = cursor + 1
      }
    }
  }
  let ordered : Array[ShapingGlyph] = match request.direction {
    @text.TextDirection::LeftToRight => glyphs
    @text.TextDirection::RightToLeft => {
      let reversed : Array[ShapingGlyph] = []
      for index in 0..<glyphs.length() {
        reversed.push(glyphs[glyphs.length() - 1 - index])
      }
      reversed
    }
  }
  let mut total_advance = 0.0
  for glyph in ordered {
    total_advance = total_advance + glyph.x_advance
  }
  Ok(
    ShapedRun::new(
      backend=Simplified,
      glyphs=ordered,
      total_advance~,
      metrics~,
      revision=request.revision,
    ),
  )
}

///|
fn simplified_next_scalar_index(text : String, index : Int32) -> Int32 {
  let mut cursor = (index + 1).max(0)
  while cursor < text.length() {
    match text.get_char(cursor) {
      Some(_) => return cursor
      None => cursor = cursor + 1
    }
  }
  text.length()
}

///|
/// Build an explicit fallback outcome. If the request is invalid, the typed
/// error wins; a successful fallback is always tagged `Simplified`.
pub fn shape_fallback(
  request : ShapingRequest,
  reason : String,
) -> ShapingOutcome {
  match shape_simplified(request) {
    Err(error) => Failed(error)
    Ok(run) => Fallback(run, reason)
  }
}
