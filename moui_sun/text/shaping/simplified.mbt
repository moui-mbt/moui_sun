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
/// Shape with the portable simplified one-glyph-per-code-unit contract. The
/// result is always tagged `Simplified`; callers that reach this path because
/// a native bridge is unavailable must preserve the fallback reason separately.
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
  let len = request.text.length()
  let advance = (request.point_size * 0.6).to_int().to_double()
  let glyphs : Array[ShapingGlyph] = []
  for index in 0..<len {
    let cluster = match request.direction {
      @text.TextDirection::LeftToRight => index
      @text.TextDirection::RightToLeft => len - index - 1
    }
    glyphs.push(
      ShapingGlyph::new(
        glyph_id=cluster,
        cluster_offset=cluster,
        x_advance=advance,
        flags=ShapingGlyphFlags::none(),
      ),
    )
  }
  Ok(
    ShapedRun::new(
      backend=Simplified,
      glyphs~,
      total_advance=advance * len.to_double(),
      metrics~,
      revision=request.revision,
    ),
  )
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
