///|
let scripted_fixture_backend : String = "scripted-fixture"

///|
let portable_simplified_backend : String = "simplified"

///|
fn text_shaping_double_text(value : Double) -> String {
  if value == 0.0 {
    "0"
  } else {
    value.to_string()
  }
}

///|
fn text_shaping_loaded_source() -> @shaping.ShapingFontSource {
  @shaping.ShapingFontSource::LoadedFace("ScriptedFace", 0, 1000, 800, 200)
}

///|
fn text_shaping_request(
  text : String,
  direction~ : @text.TextDirection = @text.TextDirection::left_to_right(),
  revision~ : Int32 = 0,
) -> @shaping.ShapingRequest {
  @shaping.ShapingRequest::new(
    text~,
    font_source=text_shaping_loaded_source(),
    script="Latn",
    language="en",
    direction~,
    point_size=10.0,
    features=[],
    revision~,
  )
}

///|
fn text_shaping_fixture_run(
  glyphs : Array[@shaping.ShapingGlyph],
  total_advance : Double,
) -> @shaping.ShapedRun {
  @shaping.ShapedRun::new(
    backend=@shaping.ShapingBackend::Simplified,
    glyphs~,
    total_advance~,
    metrics=@shaping.ShapingMetrics::Present(12.0, 3.0),
  )
}

///|
fn text_shaping_add_case(
  cases~ : Array[TextShapingCase],
  id~ : String,
  category~ : String,
  backend~ : String,
  direction~ : String,
  input_text~ : String,
  expected_invariant~ : String,
  observed~ : String,
  passed~ : Bool,
  glyphs~ : Array[@shaping.ShapingGlyph],
  total_advance~ : Double,
  error_kind~ : String = "",
  fallback_reason~ : String = "",
) -> Unit {
  let glyph_count = glyphs.length()
  let mut advance_count = 0
  let mut advance_sum = 0.0
  for glyph in glyphs {
    if glyph.x_advance > 0.0 {
      advance_count += 1
    }
    advance_sum = advance_sum + glyph.x_advance
  }
  let width_consistent = (total_advance - advance_sum).abs() <= 0.01
  let mut cluster_monotonic = true
  for index in 1..<glyphs.length() {
    let previous = glyphs[index - 1].cluster_offset
    let current = glyphs[index].cluster_offset
    if direction == "rtl" {
      if current > previous {
        cluster_monotonic = false
      }
    } else if current < previous {
      cluster_monotonic = false
    }
  }
  let unique_clusters = text_shaping_unique_cluster_count(glyphs)
  let collapse_observed = glyph_count > 0 &&
    unique_clusters < input_text.length()
  let mut mark_offset_observed = false
  for glyph in glyphs {
    if glyph.flags.mark && (glyph.x_offset != 0.0 || glyph.y_offset != 0.0) {
      mark_offset_observed = true
    }
  }
  let reorder_observed = !cluster_monotonic
  cases.push({
    id,
    category,
    backend,
    direction,
    input_text,
    expected_invariant,
    observed,
    passed,
    error_kind,
    fallback_reason,
    glyph_count,
    advance_count,
    total_advance,
    width_consistent,
    cluster_monotonic,
    collapse_observed,
    mark_offset_observed,
    reorder_observed,
    glyphs,
  })
}

///|
fn text_shaping_unique_cluster_count(
  glyphs : Array[@shaping.ShapingGlyph],
) -> Int32 {
  let seen : Array[Int32] = []
  for glyph in glyphs {
    let mut found = false
    for value in seen {
      if value == glyph.cluster_offset {
        found = true
      }
    }
    if !found {
      seen.push(glyph.cluster_offset)
    }
  }
  seen.length()
}

///|
fn text_shaping_carets_text(carets : Array[@shaping.ShapingCaret]) -> String {
  let builder = StringBuilder(capacity=128)
  builder.write_string("[")
  for index in 0..<carets.length() {
    if index > 0 {
      builder.write_string(",")
    }
    let caret = carets[index]
    builder.write_string(caret.get_source_offset().to_string())
    builder.write_string(":")
    builder.write_string(caret.get_snapped_offset().to_string())
    builder.write_string(":")
    builder.write_string(text_shaping_double_text(caret.get_x()))
  }
  builder.write_string("]")
  builder.to_string()
}

///|
fn text_shaping_spans_text(
  spans : Array[@shaping.ShapingClusterSpan],
) -> String {
  let builder = StringBuilder(capacity=128)
  builder.write_string("[")
  for index in 0..<spans.length() {
    if index > 0 {
      builder.write_string(",")
    }
    let span = spans[index]
    builder.write_string(span.get_source_start().to_string())
    builder.write_string("..")
    builder.write_string(span.get_source_end().to_string())
    builder.write_string("/")
    builder.write_string(
      if span.get_direction() == @text.TextDirection::left_to_right() {
        "ltr"
      } else {
        "rtl"
      },
    )
    builder.write_string("/")
    builder.write_string(span.get_level().to_string())
  }
  builder.write_string("]")
  builder.to_string()
}

///|
fn text_shaping_latin_ligature_case(cases : Array[TextShapingCase]) -> Unit {
  let text = "fi"
  let glyphs : Array[@shaping.ShapingGlyph] = [
    @shaping.ShapingGlyph::new(
      glyph_id=5042,
      cluster_offset=0,
      x_advance=12.0,
      flags=@shaping.ShapingGlyphFlags::from_bitmask(9),
    ),
  ]
  let run = text_shaping_fixture_run(glyphs, 12.0)
  let carets = @shaping.shaping_carets(text, run)
  let selection = @shaping.shaping_selection_geometry(text, run, 1, 1)
  let spans = @shaping.shaping_cluster_spans(text, run)
  let passed = carets.length() == 3 &&
    carets[0].get_x() == 0.0 &&
    carets[1].get_snapped_offset() == 0 &&
    carets[1].get_x() == 0.0 &&
    carets[2].get_snapped_offset() == 2 &&
    carets[2].get_x() == 12.0 &&
    selection.get_start_offset() == 0 &&
    selection.get_end_offset() == 2 &&
    selection.rect_count() == 1 &&
    selection.get_rects()[0].get_width() == 12.0 &&
    spans.length() == 1 &&
    spans[0].get_source_start() == 0 &&
    spans[0].get_source_end() == 2 &&
    spans[0].get_glyphs()[0].get_flags().ligature
  let observed = "scripted fixture glyphs=1 advances=1 total=12 collapse=true ligature=true; spans=" +
    text_shaping_spans_text(spans) +
    "; carets=" +
    text_shaping_carets_text(carets) +
    "; selection=[0,2] rects=1 width=12"
  text_shaping_add_case(
    cases~,
    id="latin_ligature",
    category="scripted-latin",
    backend=scripted_fixture_backend,
    direction="ltr",
    input_text=text,
    expected_invariant="scripted ligature fixture collapses `fi` into one cluster, snaps caret offset 1 to 0, and selection to cluster [0,2]",
    observed~,
    passed~,
    glyphs~,
    total_advance=12.0,
  )
}

///|
fn text_shaping_latin_contextual_case(cases : Array[TextShapingCase]) -> Unit {
  let text = "AV"
  let glyphs : Array[@shaping.ShapingGlyph] = [
    @shaping.ShapingGlyph::new(
      glyph_id=70,
      cluster_offset=0,
      x_advance=8.0,
      flags=@shaping.ShapingGlyphFlags::from_bitmask(12),
    ),
    @shaping.ShapingGlyph::new(
      glyph_id=71,
      cluster_offset=1,
      x_advance=7.0,
      flags=@shaping.ShapingGlyphFlags::from_bitmask(4),
    ),
  ]
  let run = text_shaping_fixture_run(glyphs, 15.0)
  let carets = @shaping.shaping_carets(text, run)
  let spans = @shaping.shaping_cluster_spans(text, run)
  let passed = carets.length() == 3 &&
    carets[0].get_x() == 0.0 &&
    carets[1].get_x() == 8.0 &&
    carets[2].get_x() == 15.0 &&
    spans.length() == 2 &&
    glyphs[0].flags.contextual &&
    glyphs[1].flags.contextual &&
    glyphs[0].flags.substitute
  let observed = "scripted fixture glyphs=2 advances=2 total=15 contextual=true substitute=true; spans=" +
    text_shaping_spans_text(spans) +
    "; carets=" +
    text_shaping_carets_text(carets)
  text_shaping_add_case(
    cases~,
    id="latin_contextual",
    category="scripted-latin",
    backend=scripted_fixture_backend,
    direction="ltr",
    input_text=text,
    expected_invariant="scripted contextual-substitute fixture keeps two positive advances, monotonic clusters, and pen-accurate carets",
    observed~,
    passed~,
    glyphs~,
    total_advance=15.0,
  )
}

///|
fn text_shaping_arabic_contextual_case(cases : Array[TextShapingCase]) -> Unit {
  let text = "\u{0633}\u{0644}\u{0627}\u{0645}"
  let glyphs : Array[@shaping.ShapingGlyph] = [
    @shaping.ShapingGlyph::new(
      glyph_id=11,
      cluster_offset=3,
      x_advance=8.0,
      flags=@shaping.ShapingGlyphFlags::from_bitmask(12),
    ),
    @shaping.ShapingGlyph::new(
      glyph_id=12,
      cluster_offset=2,
      x_advance=7.0,
      flags=@shaping.ShapingGlyphFlags::from_bitmask(4),
    ),
    @shaping.ShapingGlyph::new(glyph_id=13, cluster_offset=1, x_advance=5.0),
    @shaping.ShapingGlyph::new(
      glyph_id=14,
      cluster_offset=0,
      x_advance=6.0,
      flags=@shaping.ShapingGlyphFlags::from_bitmask(8),
    ),
  ]
  let run = text_shaping_fixture_run(glyphs, 26.0)
  let spans = @shaping.shaping_cluster_spans(text, run)
  let carets = @shaping.shaping_carets(text, run)
  let selection = @shaping.shaping_selection_geometry(text, run, 1, 3)
  let passed = spans.length() == 4 &&
    spans[0].get_source_start() == 3 &&
    spans[3].get_source_start() == 0 &&
    spans[3].get_x_end() == 26.0 &&
    carets.length() == 5 &&
    carets[0].get_x() == 26.0 &&
    carets[1].get_x() == 20.0 &&
    carets[2].get_x() == 15.0 &&
    carets[3].get_x() == 8.0 &&
    carets[4].get_x() == 0.0 &&
    selection.get_start_offset() == 1 &&
    selection.get_end_offset() == 3 &&
    selection.rect_count() == 2 &&
    glyphs[0].flags.contextual &&
    glyphs[3].flags.substitute
  let observed = "scripted fixture glyphs=4 advances=4 total=26 rtlDescending=true contextual=true; spans=" +
    text_shaping_spans_text(spans) +
    "; carets=" +
    text_shaping_carets_text(carets) +
    "; selection=[1,3] rects=2"
  text_shaping_add_case(
    cases~,
    id="arabic_contextual",
    category="scripted-arabic",
    backend=scripted_fixture_backend,
    direction="rtl",
    input_text=text,
    expected_invariant="scripted Arabic contextual fixture observes RTL descending clusters, contextual/substitute flags, and right-to-left caret geometry",
    observed~,
    passed~,
    glyphs~,
    total_advance=26.0,
  )
}

///|
fn text_shaping_arabic_mark_case(cases : Array[TextShapingCase]) -> Unit {
  let text = "\u{0633}\u{0651}"
  let glyphs : Array[@shaping.ShapingGlyph] = [
    @shaping.ShapingGlyph::new(glyph_id=20, cluster_offset=0, x_advance=6.0),
    @shaping.ShapingGlyph::new(
      glyph_id=21,
      cluster_offset=0,
      x_advance=0.0,
      x_offset=-1.0,
      y_offset=-4.0,
      flags=@shaping.ShapingGlyphFlags::from_bitmask(2),
    ),
  ]
  let run = text_shaping_fixture_run(glyphs, 6.0)
  let carets = @shaping.shaping_carets(text, run)
  let selection = @shaping.shaping_selection_geometry(text, run, 1, 1)
  let spans = @shaping.shaping_cluster_spans(text, run)
  let passed = carets.length() == 3 &&
    carets[0].get_x() == 6.0 &&
    carets[1].get_snapped_offset() == 0 &&
    carets[1].get_x() == 6.0 &&
    carets[2].get_x() == 0.0 &&
    selection.get_start_offset() == 0 &&
    selection.get_end_offset() == 2 &&
    selection.rect_count() == 1 &&
    selection.get_rects()[0].get_width() == 6.0 &&
    spans.length() == 1 &&
    spans[0].glyph_count() == 2 &&
    glyphs[1].flags.mark &&
    (glyphs[1].x_offset != 0.0 || glyphs[1].y_offset != 0.0)
  let observed = "scripted fixture glyphs=2 advances=1 total=6 markOffset=true (-1,-4) collapse=true; spans=" +
    text_shaping_spans_text(spans) +
    "; carets=" +
    text_shaping_carets_text(carets) +
    "; selection=[0,2] rects=1"
  text_shaping_add_case(
    cases~,
    id="arabic_mark",
    category="scripted-arabic",
    backend=scripted_fixture_backend,
    direction="rtl",
    input_text=text,
    expected_invariant="scripted Arabic combining-mark fixture shares one cluster, observes nonzero mark offsets, and snaps the caret into the cluster",
    observed~,
    passed~,
    glyphs~,
    total_advance=6.0,
  )
}

///|
fn text_shaping_devanagari_cluster_case(cases : Array[TextShapingCase]) -> Unit {
  let text = "\u{0915}\u{093F}"
  let glyphs : Array[@shaping.ShapingGlyph] = [
    @shaping.ShapingGlyph::new(
      glyph_id=301,
      cluster_offset=0,
      x_advance=5.0,
      x_offset=-3.0,
      flags=@shaping.ShapingGlyphFlags::from_bitmask(10),
    ),
    @shaping.ShapingGlyph::new(glyph_id=302, cluster_offset=0, x_advance=8.0),
  ]
  let run = text_shaping_fixture_run(glyphs, 13.0)
  let carets = @shaping.shaping_carets(text, run)
  let placements = @shaping.shaping_glyph_placements(text, run)
  let spans = @shaping.shaping_cluster_spans(text, run)
  let passed = carets.length() == 3 &&
    carets[1].get_snapped_offset() == 0 &&
    carets[1].get_x() == 0.0 &&
    carets[2].get_x() == 13.0 &&
    placements.length() == 2 &&
    placements[0].get_glyph_id() == 301 &&
    placements[0].get_x() == -3.0 &&
    placements[1].get_pen_x() == 5.0 &&
    placements[1].get_x() == 5.0 &&
    spans.length() == 1 &&
    spans[0].get_source_start() == 0 &&
    spans[0].get_source_end() == 2 &&
    spans[0].glyph_count() == 2 &&
    glyphs[0].flags.mark &&
    glyphs[0].flags.substitute &&
    glyphs[1].x_advance > 0.0
  let observed = "scripted fixture glyphs=2 advances=2 total=13 reordered=mark-first(-3) collapse=true markOffset=true; placements=" +
    placements[0].get_x().to_string() +
    "," +
    placements[1].get_x().to_string() +
    "; carets=" +
    text_shaping_carets_text(carets)
  text_shaping_add_case(
    cases~,
    id="devanagari_cluster",
    category="scripted-devanagari",
    backend=scripted_fixture_backend,
    direction="ltr",
    input_text=text,
    expected_invariant="scripted Devanagari cluster fixture reorders mark before base within one source cluster, keeps positive advances, and snaps interior offsets",
    observed~,
    passed~,
    glyphs~,
    total_advance=13.0,
  )
}

///|
fn text_shaping_devanagari_combining_mark_case(
  cases : Array[TextShapingCase],
) -> Unit {
  let text = "\u{0915}\u{093C}"
  let glyphs : Array[@shaping.ShapingGlyph] = [
    @shaping.ShapingGlyph::new(glyph_id=310, cluster_offset=0, x_advance=8.0),
    @shaping.ShapingGlyph::new(
      glyph_id=311,
      cluster_offset=0,
      x_advance=0.0,
      x_offset=4.0,
      y_offset=-6.0,
      flags=@shaping.ShapingGlyphFlags::from_bitmask(2),
    ),
  ]
  let run = text_shaping_fixture_run(glyphs, 8.0)
  let carets = @shaping.shaping_carets(text, run)
  let selection = @shaping.shaping_selection_geometry(text, run, 1, 1)
  let spans = @shaping.shaping_cluster_spans(text, run)
  let passed = carets.length() == 3 &&
    carets[1].get_snapped_offset() == 0 &&
    carets[1].get_x() == 0.0 &&
    carets[2].get_x() == 8.0 &&
    selection.get_start_offset() == 0 &&
    selection.get_end_offset() == 2 &&
    selection.rect_count() == 1 &&
    selection.get_rects()[0].get_width() == 8.0 &&
    spans.length() == 1 &&
    spans[0].glyph_count() == 2 &&
    glyphs[1].flags.mark &&
    glyphs[1].x_offset == 4.0 &&
    glyphs[1].y_offset == -6.0
  let observed = "scripted fixture glyphs=2 advances=1 total=8 markOffset=true (4,-6) collapse=true; spans=" +
    text_shaping_spans_text(spans) +
    "; carets=" +
    text_shaping_carets_text(carets) +
    "; selection=[0,2] rects=1"
  text_shaping_add_case(
    cases~,
    id="devanagari_combining_mark",
    category="scripted-devanagari",
    backend=scripted_fixture_backend,
    direction="ltr",
    input_text=text,
    expected_invariant="scripted Devanagari combining-mark fixture keeps base and mark in one cluster and records nonzero mark placement",
    observed~,
    passed~,
    glyphs~,
    total_advance=8.0,
  )
}

///|
fn text_shaping_mixed_ltr_rtl_case(cases : Array[TextShapingCase]) -> Unit {
  let text = "AB\u{05D0}\u{05D1}"
  let glyphs : Array[@shaping.ShapingGlyph] = [
    @shaping.ShapingGlyph::new(glyph_id=100, cluster_offset=0, x_advance=6.0),
    @shaping.ShapingGlyph::new(glyph_id=101, cluster_offset=1, x_advance=6.0),
    @shaping.ShapingGlyph::new(glyph_id=103, cluster_offset=3, x_advance=7.0),
    @shaping.ShapingGlyph::new(glyph_id=102, cluster_offset=2, x_advance=5.0),
  ]
  let run = text_shaping_fixture_run(glyphs, 24.0)
  let spans = @shaping.shaping_cluster_spans(text, run)
  let carets = @shaping.shaping_carets(text, run)
  let selection = @shaping.shaping_selection_geometry(text, run, 2, 3)
  let passed = spans.length() == 4 &&
    spans[0].get_source_start() == 0 &&
    spans[1].get_source_start() == 1 &&
    spans[2].get_source_start() == 3 &&
    spans[2].get_source_end() == 4 &&
    spans[3].get_source_start() == 2 &&
    spans[3].get_source_end() == 3 &&
    spans[0].get_level() == 0 &&
    spans[1].get_level() == 0 &&
    spans[2].get_level() == 1 &&
    spans[3].get_level() == 1 &&
    spans[2].get_direction() == @text.TextDirection::right_to_left() &&
    spans[3].get_direction() == @text.TextDirection::right_to_left() &&
    carets.length() == 5 &&
    carets[0].get_x() == 0.0 &&
    carets[1].get_x() == 6.0 &&
    carets[2].get_x() == 12.0 &&
    carets[3].get_x() == 19.0 &&
    carets[4].get_x() == 12.0 &&
    selection.get_start_offset() == 2 &&
    selection.get_end_offset() == 3 &&
    selection.rect_count() == 1 &&
    selection.get_rects()[0].get_x() == 19.0 &&
    selection.get_rects()[0].get_width() == 5.0
  let observed = "scripted fixture glyphs=4 advances=4 total=24 bidiReorder=true; spans=" +
    text_shaping_spans_text(spans) +
    "; carets=" +
    text_shaping_carets_text(carets) +
    "; selection=[2,3] rects=1 x=19 width=5"
  text_shaping_add_case(
    cases~,
    id="mixed_ltr_rtl",
    category="scripted-bidi",
    backend=scripted_fixture_backend,
    direction="ltr",
    input_text=text,
    expected_invariant="scripted mixed-direction fixture reorders RTL cluster spans by visual index while keeping LTR/RTL levels and bidi caret snapping",
    observed~,
    passed~,
    glyphs~,
    total_advance=24.0,
  )
}

///|
fn text_shaping_empty_text_case(cases : Array[TextShapingCase]) -> Unit {
  let request = text_shaping_request("")
  let (run, shaped) = match @shaping.shape_simplified(request) {
    Ok(value) => (value, true)
    Err(_) =>
      (
        @shaping.ShapedRun::new(
          backend=@shaping.ShapingBackend::Simplified,
          glyphs=[],
          total_advance=0.0,
          metrics=@shaping.ShapingMetrics::Absent("empty text fallback fixture"),
        ),
        false,
      )
  }
  let carets = @shaping.shaping_carets("", run)
  let passed = shaped &&
    run.glyph_count() == 0 &&
    run.get_total_advance() == 0.0 &&
    run.get_backend() == @shaping.ShapingBackend::Simplified &&
    carets.length() == 1 &&
    carets[0].get_snapped_offset() == 0 &&
    carets[0].get_x() == 0.0
  let observed = "simplified empty run glyphs=0 total=0 carets=" +
    text_shaping_carets_text(carets)
  text_shaping_add_case(
    cases~,
    id="empty_text",
    category="contract-boundary",
    backend=portable_simplified_backend,
    direction="ltr",
    input_text="",
    expected_invariant="empty text produces zero glyphs, zero advance, one zero caret, and backend simplified",
    observed~,
    passed~,
    glyphs=run.get_glyphs(),
    total_advance=run.get_total_advance(),
  )
}

///|
fn text_shaping_combining_marks_case(cases : Array[TextShapingCase]) -> Unit {
  let text = "e\u{0301}"
  let glyphs : Array[@shaping.ShapingGlyph] = [
    @shaping.ShapingGlyph::new(glyph_id=200, cluster_offset=0, x_advance=8.0),
    @shaping.ShapingGlyph::new(
      glyph_id=201,
      cluster_offset=0,
      x_advance=0.0,
      x_offset=4.0,
      y_offset=-6.0,
      flags=@shaping.ShapingGlyphFlags::from_bitmask(2),
    ),
  ]
  let run = text_shaping_fixture_run(glyphs, 8.0)
  let carets = @shaping.shaping_carets(text, run)
  let selection = @shaping.shaping_selection_geometry(text, run, 1, 2)
  let passed = carets.length() == 3 &&
    carets[0].get_x() == 0.0 &&
    carets[1].get_snapped_offset() == 0 &&
    carets[1].get_x() == 0.0 &&
    carets[2].get_x() == 8.0 &&
    selection.get_start_offset() == 0 &&
    selection.get_end_offset() == 2 &&
    selection.rect_count() == 1 &&
    selection.get_rects()[0].get_width() == 8.0 &&
    glyphs[1].flags.mark &&
    (glyphs[1].x_offset != 0.0 || glyphs[1].y_offset != 0.0)
  let observed = "scripted fixture glyphs=2 advances=1 total=8 markOffset=true (4,-6) collapse=true; carets=" +
    text_shaping_carets_text(carets) +
    "; selection=[0,2] rects=1"
  text_shaping_add_case(
    cases~,
    id="combining_marks",
    category="scripted-combining",
    backend=scripted_fixture_backend,
    direction="ltr",
    input_text=text,
    expected_invariant="scripted combining-mark fixture collapses base+mark into one cluster, preserves nonzero mark offsets, and snaps caret/selection",
    observed~,
    passed~,
    glyphs~,
    total_advance=8.0,
  )
}

///|
fn text_shaping_malformed_text_case(cases : Array[TextShapingCase]) -> Unit {
  let code : Int32 = 0xD800
  let text = String::from_array([code.unsafe_to_char()])
  let request = text_shaping_request(text)
  let (error_kind, message) = match @shaping.shape_simplified(request) {
    Ok(_) =>
      ("unexpected-success", "simplified shaper accepted an unpaired surrogate")
    Err(error) => (error.kind(), error.message())
  }
  let passed = error_kind == "malformed-input" &&
    message.contains("unpaired high surrogate")
  let observed = "error=" + error_kind + " message=" + message
  text_shaping_add_case(
    cases~,
    id="malformed_text",
    category="typed-error",
    backend=portable_simplified_backend,
    direction="ltr",
    input_text="",
    expected_invariant="unpaired UTF-16 high surrogate maps to typed malformed-input error without a shaped run",
    observed~,
    passed~,
    glyphs=[],
    total_advance=0.0,
    error_kind~,
  )
}

///|
fn text_shaping_malformed_font_case(cases : Array[TextShapingCase]) -> Unit {
  let request = @shaping.ShapingRequest::new(
    text="AB",
    font_source=@shaping.ShapingFontSource::FontBytes(b"not-a-font", 0),
    script="Latn",
    language="en",
    point_size=10.0,
    features=[],
  )
  let (error_kind, message) = match @shaping.shape_simplified(request) {
    Ok(_) =>
      ("unexpected-success", "simplified shaper accepted malformed font bytes")
    Err(error) => (error.kind(), error.message())
  }
  let passed = error_kind == "invalid-font" &&
    message.contains("cannot be parsed")
  let observed = "error=" + error_kind + " message=" + message
  text_shaping_add_case(
    cases~,
    id="malformed_font",
    category="typed-error",
    backend=portable_simplified_backend,
    direction="ltr",
    input_text="AB",
    expected_invariant="malformed font bytes map to typed invalid-font error without fabricated glyphs or metrics",
    observed~,
    passed~,
    glyphs=[],
    total_advance=0.0,
    error_kind~,
  )
}

///|
fn text_shaping_oversized_text_case(cases : Array[TextShapingCase]) -> Unit {
  let text = String::from_array(Array::make(4097, 'a'))
  let request = text_shaping_request(text)
  let (error_kind, message) = match @shaping.shape_simplified(request) {
    Ok(_) =>
      ("unexpected-success", "simplified shaper accepted 4097 UTF-16 units")
    Err(error) => (error.kind(), error.message())
  }
  let passed = error_kind == "oversized-text" && message.contains("4096")
  let observed = "error=" + error_kind + " limit=4096 observed=4097"
  text_shaping_add_case(
    cases~,
    id="oversized_text",
    category="typed-error",
    backend=portable_simplified_backend,
    direction="ltr",
    input_text=text,
    expected_invariant="4097 UTF-16 units are rejected with typed oversized-text error and the 4096-unit bound",
    observed~,
    passed~,
    glyphs=[],
    total_advance=0.0,
    error_kind~,
  )
}

///|
fn text_shaping_oversized_features_case(cases : Array[TextShapingCase]) -> Unit {
  let features : Array[@shaping.ShapingFeature] = []
  for _ in 0..<65 {
    features.push(@shaping.ShapingFeature::new(tag="liga", value=1))
  }
  let request = @shaping.ShapingRequest::new(
    text="AB",
    font_source=text_shaping_loaded_source(),
    script="Latn",
    language="en",
    point_size=10.0,
    features~,
  )
  let (error_kind, message) = match @shaping.shape_simplified(request) {
    Ok(_) =>
      ("unexpected-success", "simplified shaper accepted 65 feature entries")
    Err(error) => (error.kind(), error.message())
  }
  let passed = error_kind == "oversized-features" && message.contains("64")
  let observed = "error=" + error_kind + " limit=64 observed=65"
  text_shaping_add_case(
    cases~,
    id="oversized_features",
    category="typed-error",
    backend=portable_simplified_backend,
    direction="ltr",
    input_text="AB",
    expected_invariant="65 OpenType feature entries are rejected with typed oversized-features error and the 64-entry bound",
    observed~,
    passed~,
    glyphs=[],
    total_advance=0.0,
    error_kind~,
  )
}

///|
fn text_shaping_oversized_glyphs_case(cases : Array[TextShapingCase]) -> Unit {
  let glyphs : Array[@shaping.ShapingGlyph] = []
  for _ in 0..<4097 {
    glyphs.push(
      @shaping.ShapingGlyph::new(glyph_id=1, cluster_offset=0, x_advance=0.0),
    )
  }
  let run = text_shaping_fixture_run(glyphs, 0.0)
  let request = text_shaping_request("AB", revision=1)
  let (error_kind, message) = match @shaping.validate_shaped_run(request, run) {
    Ok(_) => ("unexpected-success", "run with 4097 glyphs passed validation")
    Err(error) => (error.kind(), error.message())
  }
  let passed = error_kind == "oversized-glyphs" && message.contains("4096")
  let observed = "error=" + error_kind + " limit=4096 observed=4097"
  text_shaping_add_case(
    cases~,
    id="oversized_glyphs",
    category="typed-error",
    backend=portable_simplified_backend,
    direction="ltr",
    input_text="AB",
    expected_invariant="a run carrying 4097 glyphs is rejected with typed oversized-glyphs error and the 4096-glyph bound",
    observed~,
    passed~,
    glyphs=[],
    total_advance=0.0,
    error_kind~,
  )
}

///|
fn text_shaping_stale_revision_case(cases : Array[TextShapingCase]) -> Unit {
  let glyphs : Array[@shaping.ShapingGlyph] = [
    @shaping.ShapingGlyph::new(glyph_id=1, cluster_offset=0, x_advance=10.0),
  ]
  let run = @shaping.ShapedRun::new(
    backend=@shaping.ShapingBackend::Simplified,
    glyphs~,
    total_advance=10.0,
    metrics=@shaping.ShapingMetrics::Present(12.0, 3.0),
    revision=1,
  )
  let request = text_shaping_request("A", revision=2)
  let (error_kind, message) = match @shaping.validate_shaped_run(request, run) {
    Ok(_) => ("unexpected-success", "stale revision run passed validation")
    Err(error) => (error.kind(), error.message())
  }
  let passed = error_kind == "stale-revision" &&
    message.contains("expected 2") &&
    message.contains("run has 1")
  let observed = "error=" + error_kind + " message=" + message
  text_shaping_add_case(
    cases~,
    id="stale_revision",
    category="typed-error",
    backend=portable_simplified_backend,
    direction="ltr",
    input_text="A",
    expected_invariant="a cached run with revision 1 against request revision 2 maps to typed stale-revision error",
    observed~,
    passed~,
    glyphs=[],
    total_advance=0.0,
    error_kind~,
  )
}

///|
fn text_shaping_fallback_identity_case(cases : Array[TextShapingCase]) -> Unit {
  let request = text_shaping_request("Hi")
  let reason = "SKIP: host shaping bridge unavailable"
  let outcome = @shaping.shape_fallback(request, reason)
  match outcome {
    Fallback(run, fallback_reason) => {
      let ok = run.get_backend() == @shaping.ShapingBackend::Simplified &&
        fallback_reason == reason &&
        run.get_backend() != @shaping.ShapingBackend::HarfBuzz &&
        run.get_backend() != @shaping.ShapingBackend::CoreText &&
        run.get_backend() != @shaping.ShapingBackend::DirectWrite
      let json = @shaping.shaping_outcome_json(request, outcome)
      let passed = ok &&
        outcome.status() == "fallback" &&
        json.contains("\"backend\":\"simplified\"") &&
        !json.contains("\"backend\":\"harfbuzz\"") &&
        !json.contains("\"backend\":\"coretext\"") &&
        !json.contains("\"backend\":\"directwrite\"")
      let observed = "fallback backend=simplified status=fallback reason=" +
        fallback_reason +
        " glyphs=" +
        run.glyph_count().to_string() +
        " total=" +
        text_shaping_double_text(run.get_total_advance())
      text_shaping_add_case(
        cases~,
        id="fallback_identity",
        category="fallback",
        backend=portable_simplified_backend,
        direction="ltr",
        input_text=request.get_text(),
        expected_invariant="unavailable native bridge returns a simplified-tagged fallback carrying its reason, never relabelled as HarfBuzz/CoreText/DirectWrite",
        observed~,
        passed~,
        glyphs=run.get_glyphs(),
        total_advance=run.get_total_advance(),
        fallback_reason~,
      )
    }
    _ =>
      text_shaping_add_case(
        cases~,
        id="fallback_identity",
        category="fallback",
        backend=portable_simplified_backend,
        direction="ltr",
        input_text=request.get_text(),
        expected_invariant="unavailable native bridge returns a simplified-tagged fallback carrying its reason, never relabelled as HarfBuzz/CoreText/DirectWrite",
        observed="unexpected non-fallback outcome",
        passed=false,
        glyphs=[],
        total_advance=0.0,
      )
  }
}

///|
pub fn run_text_shaping_cases() -> Array[TextShapingCase] {
  let cases : Array[TextShapingCase] = []
  text_shaping_latin_ligature_case(cases)
  text_shaping_latin_contextual_case(cases)
  text_shaping_arabic_contextual_case(cases)
  text_shaping_arabic_mark_case(cases)
  text_shaping_devanagari_cluster_case(cases)
  text_shaping_devanagari_combining_mark_case(cases)
  text_shaping_mixed_ltr_rtl_case(cases)
  text_shaping_empty_text_case(cases)
  text_shaping_combining_marks_case(cases)
  text_shaping_malformed_text_case(cases)
  text_shaping_malformed_font_case(cases)
  text_shaping_oversized_text_case(cases)
  text_shaping_oversized_features_case(cases)
  text_shaping_oversized_glyphs_case(cases)
  text_shaping_stale_revision_case(cases)
  text_shaping_fallback_identity_case(cases)
  text_shaping_simplified_complex_script_case(cases)
  cases
}

///|
fn text_shaping_simplified_complex_script_case(
  cases : Array[TextShapingCase],
) -> Unit {
  let text = "\u{0915}\u{093F}"
  let request = @shaping.ShapingRequest::new(
    text~,
    font_source=text_shaping_loaded_source(),
    script="Deva",
    language="hi",
    direction=@text.TextDirection::left_to_right(),
    point_size=10.0,
    features=[],
  )
  let (run, shaped) = match @shaping.shape_simplified(request) {
    Ok(value) => (value, true)
    Err(_) =>
      (
        @shaping.ShapedRun::new(
          backend=@shaping.ShapingBackend::Simplified,
          glyphs=[],
          total_advance=0.0,
          metrics=@shaping.ShapingMetrics::Absent(
            "simplified complex-script fixture",
          ),
        ),
        false,
      )
  }
  let glyphs = run.get_glyphs()
  let spans = @shaping.shaping_cluster_spans(text, run)
  let carets = @shaping.shaping_carets(text, run)
  let run_valid = match @shaping.validate_shaped_run(request, run) {
    Ok(_) => true
    Err(_) => false
  }
  let passed = shaped &&
    run.get_backend() == @shaping.ShapingBackend::Simplified &&
    glyphs.length() == 2 &&
    glyphs[0].get_cluster_offset() == 0 &&
    glyphs[0].get_x_advance() == 6.0 &&
    !glyphs[0].get_flags().mark &&
    glyphs[1].get_cluster_offset() == 0 &&
    glyphs[1].get_x_advance() == 0.0 &&
    glyphs[1].get_flags().mark &&
    run.get_total_advance() == 6.0 &&
    spans.length() == 1 &&
    spans[0].get_source_start() == 0 &&
    spans[0].get_source_end() == 2 &&
    spans[0].glyph_count() == 2 &&
    spans[0].get_advance() == 6.0 &&
    carets.length() == 3 &&
    carets[1].get_snapped_offset() == 0 &&
    carets[1].get_x() == 0.0 &&
    carets[2].get_x() == 6.0 &&
    @shaping.shaping_snap_caret_offset(text, run, 1) == 0 &&
    run_valid
  let observed = "simplified Deva run glyphs=" +
    glyphs.length().to_string() +
    " advances=1 total=6 markZeroAdvance=true; spans=" +
    text_shaping_spans_text(spans) +
    "; carets=" +
    text_shaping_carets_text(carets)
  text_shaping_add_case(
    cases~,
    id="simplified_complex_script",
    category="simplified-complex-script",
    backend=portable_simplified_backend,
    direction="ltr",
    input_text=text,
    expected_invariant="simplified fallback keeps the Devanagari base and matra in one advancing cluster with a zero-advance mark and one snapped caret span",
    observed~,
    passed~,
    glyphs~,
    total_advance=run.get_total_advance(),
  )
}
