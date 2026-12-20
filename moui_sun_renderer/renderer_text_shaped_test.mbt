///|
fn shaped_test_font_spec() -> @core.FontSpec {
  @core.FontSpec::new(
    families=@core.FontFamilyStack::new([Name("SunShapedProbe")]),
    size=10.0,
  )
}

///|
fn shaped_test_run(
  glyphs~ : Array[@shaping.ShapingGlyph],
  total_advance~ : Double,
  backend~ : @shaping.ShapingBackend = @shaping.ShapingBackend::Simplified,
) -> @shaping.ShapedRun {
  @shaping.ShapedRun::new(
    backend~,
    glyphs~,
    total_advance~,
    metrics=@shaping.ShapingMetrics::Present(14.0, 4.0),
  )
}

///|
test "renderer consumes shaped advances for width and selection without changing fallback" {
  let target = @moui_sun_renderer.SunPresentTarget::new(
    description="shaped-text",
    present=_ => true,
  )
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=64.0, height=16.0),
    ),
    target,
  )
  let text_system = renderer.text_system()
  text_system.register_font_data(
    Name("SunShapedProbe"),
    sun_test_ttf_for_codes([65, 66, 32]),
  )
  let input = @core.TextLayoutInput::new(
    text="AB",
    font=shaped_test_font_spec(),
    max_width=100.0,
  )
  let fallback_before = text_system.measure_text(input)
  let fallback_paragraph_before = text_system.layout_paragraph(input)
  let fallback_selection_before = fallback_paragraph_before.selection_rects(
    @core.TextRange::new(start=0, end=1),
  )
  assert_eq(fallback_before.size.width, 20.0)
  assert_eq(fallback_selection_before.length(), 1)
  let fallback_selection_width = fallback_selection_before[0].size.width
  assert_eq(fallback_selection_width, 10.0)

  let run = shaped_test_run(
    glyphs=[
      @shaping.ShapingGlyph::new(glyph_id=1, cluster_offset=0, x_advance=12.0),
      @shaping.ShapingGlyph::new(glyph_id=2, cluster_offset=1, x_advance=15.0),
    ],
    total_advance=27.0,
  )
  let shaped = renderer.shaped_text_layout(input, run)
  assert_true(shaped.applied)
  assert_eq(shaped.backend, "simplified")
  assert_eq(shaped.fallback_reason, "")
  assert_eq(shaped.measure.size.width, 27.0)
  assert_eq(shaped.measure.size.height, 18.0)
  assert_eq(shaped.measure.baseline, 14.0)
  assert_eq(shaped.measure.caret_positions.length(), 3)
  assert_eq(shaped.measure.caret_positions[0], 0.0)
  assert_eq(shaped.measure.caret_positions[1], 12.0)
  assert_eq(shaped.measure.caret_positions[2], 27.0)
  assert_eq(shaped.paragraph.size.width, 27.0)
  assert_eq(shaped.paragraph.size.height, 18.0)
  assert_eq(shaped.paragraph.line_count(), 1)
  assert_eq(shaped.paragraph.lines[0].size.width, 27.0)
  assert_eq(shaped.paragraph.lines[0].text_range.start, 0)
  assert_eq(shaped.paragraph.lines[0].text_range.end, 2)
  assert_eq(shaped.paragraph.visual_order.glyph_count, 2)
  assert_eq(shaped.paragraph.caret_rects[0].origin.x, 0.0)
  assert_eq(shaped.paragraph.caret_rects[1].origin.x, 12.0)
  assert_eq(shaped.paragraph.caret_rects[2].origin.x, 27.0)

  let selection = shaped.paragraph.selection_rects(
    @core.TextRange::new(start=0, end=1),
  )
  assert_eq(selection.length(), 1)
  assert_eq(selection[0].origin.x, 0.0)
  assert_eq(selection[0].size.width, 12.0)
  assert_true(selection[0].size.width > fallback_selection_width)
  assert_eq(selection[0].origin.y, 0.0)
  assert_eq(selection[0].size.height, 18.0)

  match shaped.anchor {
    Some(anchor) => {
      assert_eq(anchor.get_total_advance(), 27.0)
      assert_eq(anchor.span_count(), 2)
      assert_eq(anchor.get_carets().length(), 3)
      assert_eq(anchor.get_carets()[1].get_x(), 12.0)
    }
    None => fail("applicable shaped run must expose anchor geometry")
  }

  let shaped_system = renderer.shaped_text_system(run)
  assert_true(
    shaped_system.id().has_prefix("sun-raster-shaped-text-system:"),
  )
  let shaped_measure = shaped_system.measure_text(input)
  assert_eq(shaped_measure.size.width, 27.0)
  let shaped_paragraph = shaped_system.layout_paragraph(input)
  let shaped_selection = shaped_paragraph.selection_rects(
    @core.TextRange::new(start=0, end=1),
  )
  assert_eq(shaped_selection.length(), 1)
  assert_eq(shaped_selection[0].size.width, 12.0)

  let fallback_after = text_system.measure_text(input)
  let fallback_paragraph_after = text_system.layout_paragraph(input)
  let fallback_selection_after = fallback_paragraph_after.selection_rects(
    @core.TextRange::new(start=0, end=1),
  )
  assert_eq(fallback_after.size.width, fallback_before.size.width)
  assert_eq(fallback_after.baseline, fallback_before.baseline)
  assert_eq(fallback_after.caret_positions, fallback_before.caret_positions)
  assert_eq(fallback_selection_after.length(), 1)
  assert_eq(
    fallback_selection_after[0].size.width,
    fallback_selection_width,
  )
}

///|
test "renderer preserves simplified fallback identity and rejects mismatched shaped runs" {
  let target = @moui_sun_renderer.SunPresentTarget::new(
    description="shaped-text-fallback",
    present=_ => true,
  )
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=64.0, height=16.0),
    ),
    target,
  )
  let text_system = renderer.text_system()
  text_system.register_font_data(
    Name("SunShapedProbe"),
    sun_test_ttf_for_codes([65, 66, 32]),
  )
  let input = @core.TextLayoutInput::new(
    text="AB",
    font=shaped_test_font_spec(),
    max_width=100.0,
  )
  let request = @shaping.ShapingRequest::new(
    text="AB",
    font_source=@shaping.ShapingFontSource::LoadedFace(
      "ScriptedFace", 0, 1000, 800, 200,
    ),
    script="Latn",
    language="en",
    point_size=10.0,
  )
  let outcome = @shaping.shape_fallback(
    request,
    "SKIP: host shaping bridge unavailable",
  )
  assert_eq(outcome.status(), "fallback")
  assert_eq(outcome.backend(), Some(@shaping.ShapingBackend::Simplified))
  assert_eq(outcome.fallback_reason(), "SKIP: host shaping bridge unavailable")
  let fallback_run = match outcome.run() {
    Some(run) => run
    None => fail("fallback outcome must carry a run")
  }
  let fallback_snapshot = renderer.shaped_text_layout(input, fallback_run)
  assert_true(fallback_snapshot.applied)
  assert_eq(fallback_snapshot.backend, "simplified")
  assert_eq(fallback_snapshot.measure.size.width, 12.0)
  assert_eq(fallback_snapshot.measure.baseline, 8.0)
  assert_eq(fallback_snapshot.measure.size.height, 10.0)
  match fallback_snapshot.anchor {
    Some(anchor) =>
      assert_eq(anchor.get_backend().label(), "simplified")
    None => fail("simplified fallback run must carry anchor geometry")
  }

  let invalid_run = @shaping.ShapedRun::new(
    backend=@shaping.ShapingBackend::Simplified,
    glyphs=[
      @shaping.ShapingGlyph::new(
        glyph_id=9,
        cluster_offset=99,
        x_advance=10.0,
      ),
    ],
    total_advance=10.0,
    metrics=@shaping.ShapingMetrics::Present(14.0, 4.0),
  )
  let rejected = renderer.shaped_text_layout(input, invalid_run)
  assert_false(rejected.applied)
  assert_true(
    rejected.fallback_reason.has_prefix(
      "SKIP: shaped cluster offset is outside source text",
    ),
  )
  match rejected.anchor {
    None => ()
    Some(_) => fail("rejected shaped run must not expose anchor geometry")
  }
  let fallback_measured = text_system.measure_text(input)
  assert_eq(rejected.measure.size.width, fallback_measured.size.width)
  assert_eq(rejected.paragraph.size.width, fallback_measured.size.width)

  let narrow_input = @core.TextLayoutInput::new(
    text="AB",
    font=shaped_test_font_spec(),
    max_width=25.0,
  )
  let wide_run = shaped_test_run(
    glyphs=[
      @shaping.ShapingGlyph::new(glyph_id=1, cluster_offset=0, x_advance=12.0),
      @shaping.ShapingGlyph::new(glyph_id=2, cluster_offset=1, x_advance=15.0),
    ],
    total_advance=27.0,
  )
  let narrow = renderer.shaped_text_layout(narrow_input, wide_run)
  assert_false(narrow.applied)
  assert_true(
    narrow.fallback_reason.has_prefix(
      "SKIP: shaped advance exceeds max width",
    ),
  )
  assert_eq(narrow.measure.size.width, 20.0)
  assert_eq(narrow.measure.size.width, fallback_measured.size.width)

  let newline_input = @core.TextLayoutInput::new(
    text="A\nB",
    font=shaped_test_font_spec(),
    max_width=100.0,
  )
  let newline = renderer.shaped_text_layout(newline_input, wide_run)
  assert_false(newline.applied)
  assert_true(
    newline.fallback_reason.contains("line breaks use the existing fallback"),
  )
}

///|
test "renderer shaped layout snaps ligature and combining-mark carets to cluster boundaries" {
  let target = @moui_sun_renderer.SunPresentTarget::new(
    description="shaped-ligature-mark",
    present=_ => true,
  )
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=48.0, height=16.0),
    ),
    target,
  )
  let font = @core.FontSpec::new(size=10.0)
  let ligature_run = shaped_test_run(
    glyphs=[
      @shaping.ShapingGlyph::new(
        glyph_id=5044,
        cluster_offset=0,
        x_advance=12.0,
        flags=@shaping.ShapingGlyphFlags::from_bitmask(1),
      ),
    ],
    total_advance=12.0,
  )
  let ligature_layout = renderer.shaped_text_layout(
    @core.TextLayoutInput::new(text="fi", font~),
    ligature_run,
  )
  assert_true(ligature_layout.applied)
  assert_eq(ligature_layout.measure.caret_positions.length(), 3)
  assert_eq(ligature_layout.measure.caret_positions[0], 0.0)
  assert_eq(ligature_layout.measure.caret_positions[1], 0.0)
  assert_eq(ligature_layout.measure.caret_positions[2], 12.0)
  assert_eq(ligature_layout.paragraph.caret_rects[1].origin.x, 0.0)
  assert_eq(ligature_layout.paragraph.caret_rects[2].origin.x, 12.0)
  let ligature_selection = ligature_layout.paragraph.selection_rects(
    @core.TextRange::new(start=1, end=2),
  )
  assert_eq(ligature_selection.length(), 1)
  assert_eq(ligature_selection[0].origin.x, 0.0)
  assert_eq(ligature_selection[0].size.width, 12.0)
  match ligature_layout.anchor {
    Some(anchor) => {
      let spans = anchor.get_spans()
      assert_eq(spans.length(), 1)
      assert_eq(spans[0].get_source_start(), 0)
      assert_eq(spans[0].get_source_end(), 2)
      assert_true(spans[0].get_glyphs()[0].get_flags().ligature)
    }
    None => fail("ligature run must expose anchor geometry")
  }

  let combining_run = shaped_test_run(
    glyphs=[
      @shaping.ShapingGlyph::new(glyph_id=101, cluster_offset=0, x_advance=8.0),
      @shaping.ShapingGlyph::new(
        glyph_id=202,
        cluster_offset=0,
        x_advance=0.0,
        x_offset=4.0,
        y_offset=-6.0,
        flags=@shaping.ShapingGlyphFlags::from_bitmask(2),
      ),
    ],
    total_advance=8.0,
  )
  let combining_text = "e\u{0301}"
  let combining_layout = renderer.shaped_text_layout(
    @core.TextLayoutInput::new(text=combining_text, font~),
    combining_run,
  )
  assert_true(combining_layout.applied)
  assert_eq(combining_layout.measure.size.width, 8.0)
  assert_eq(combining_layout.measure.caret_positions.length(), 3)
  assert_eq(combining_layout.measure.caret_positions[0], 0.0)
  assert_eq(combining_layout.measure.caret_positions[1], 0.0)
  assert_eq(combining_layout.measure.caret_positions[2], 8.0)
  let snapped_caret = combining_layout.paragraph.caret_rect_at(1)
  assert_eq(snapped_caret.origin.x, 0.0)
  let combining_selection = combining_layout.paragraph.selection_rects(
    @core.TextRange::new(start=0, end=2),
  )
  assert_eq(combining_selection.length(), 1)
  assert_eq(combining_selection[0].size.width, 8.0)
  match combining_layout.anchor {
    Some(anchor) => {
      let spans = anchor.get_spans()
      assert_eq(spans.length(), 1)
      assert_eq(spans[0].get_source_start(), 0)
      assert_eq(spans[0].get_source_end(), 2)
      let glyphs = spans[0].get_glyphs()
      assert_eq(glyphs.length(), 2)
      assert_true(glyphs[1].get_flags().mark)
      assert_true(
        glyphs[1].get_x_offset() != 0.0 || glyphs[1].get_y_offset() != 0.0,
      )
    }
    None => fail("combining-mark run must expose anchor geometry")
  }
}

///|
test "renderer shaped layout maps Arabic RTL clusters and mixed bidi caret levels" {
  let target = @moui_sun_renderer.SunPresentTarget::new(
    description="shaped-bidi",
    present=_ => true,
  )
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=64.0, height=16.0),
    ),
    target,
  )
  let font = @core.FontSpec::new(size=10.0)
  let arabic_text = "\u{0633}\u{0644}\u{0627}\u{0645}"
  let arabic_run = shaped_test_run(
    glyphs=[
      @shaping.ShapingGlyph::new(
        glyph_id=11,
        cluster_offset=3,
        x_advance=8.0,
        flags=@shaping.ShapingGlyphFlags::from_bitmask(4 | 8),
      ),
      @shaping.ShapingGlyph::new(
        glyph_id=12,
        cluster_offset=2,
        x_advance=7.0,
        flags=@shaping.ShapingGlyphFlags::from_bitmask(4),
      ),
      @shaping.ShapingGlyph::new(
        glyph_id=13,
        cluster_offset=1,
        x_advance=5.0,
      ),
      @shaping.ShapingGlyph::new(
        glyph_id=14,
        cluster_offset=0,
        x_advance=6.0,
        flags=@shaping.ShapingGlyphFlags::from_bitmask(8),
      ),
    ],
    total_advance=26.0,
  )
  let arabic_layout = renderer.shaped_text_layout(
    @core.TextLayoutInput::new(text=arabic_text, font~),
    arabic_run,
  )
  assert_true(arabic_layout.applied)
  assert_eq(arabic_layout.measure.size.width, 26.0)
  assert_eq(arabic_layout.measure.caret_positions.length(), 5)
  assert_eq(arabic_layout.measure.caret_positions[0], 26.0)
  assert_eq(arabic_layout.measure.caret_positions[1], 20.0)
  assert_eq(arabic_layout.measure.caret_positions[2], 15.0)
  assert_eq(arabic_layout.measure.caret_positions[3], 8.0)
  assert_eq(arabic_layout.measure.caret_positions[4], 0.0)
  assert_eq(arabic_layout.paragraph.caret_rects[0].origin.x, 26.0)
  assert_eq(arabic_layout.paragraph.caret_rects[4].origin.x, 0.0)
  let arabic_selection = arabic_layout.paragraph.selection_rects(
    @core.TextRange::new(start=1, end=3),
  )
  assert_eq(arabic_selection.length(), 1)
  assert_eq(arabic_selection[0].origin.x, 8.0)
  assert_eq(arabic_selection[0].size.width, 12.0)
  match arabic_layout.anchor {
    Some(anchor) => {
      let spans = anchor.get_spans()
      assert_eq(spans.length(), 4)
      assert_eq(spans[0].get_source_start(), 3)
      assert_eq(spans[1].get_source_start(), 2)
      assert_eq(spans[2].get_source_start(), 1)
      assert_eq(spans[3].get_source_start(), 0)
      for span in spans {
        assert_eq(
          span.get_direction(),
          @sun_text.TextDirection::right_to_left(),
        )
        assert_eq(span.get_level(), 1)
        assert_true(span.get_advance() > 0.0)
      }
      assert_true(spans[0].get_glyphs()[0].get_flags().contextual)
      assert_true(spans[0].get_glyphs()[0].get_flags().substitute)
    }
    None => fail("Arabic run must expose anchor geometry")
  }

  let mixed_text = "AB\u{05D0}\u{05D1}"
  let mixed_run = shaped_test_run(
    glyphs=[
      @shaping.ShapingGlyph::new(glyph_id=100, cluster_offset=0, x_advance=6.0),
      @shaping.ShapingGlyph::new(glyph_id=101, cluster_offset=1, x_advance=6.0),
      @shaping.ShapingGlyph::new(
        glyph_id=103,
        cluster_offset=3,
        x_advance=7.0,
      ),
      @shaping.ShapingGlyph::new(
        glyph_id=102,
        cluster_offset=2,
        x_advance=5.0,
      ),
    ],
    total_advance=24.0,
  )
  let mixed_layout = renderer.shaped_text_layout(
    @core.TextLayoutInput::new(text=mixed_text, font~),
    mixed_run,
  )
  assert_true(mixed_layout.applied)
  assert_eq(mixed_layout.measure.size.width, 24.0)
  assert_eq(mixed_layout.measure.caret_positions.length(), 5)
  assert_eq(mixed_layout.measure.caret_positions[0], 0.0)
  assert_eq(mixed_layout.measure.caret_positions[1], 6.0)
  assert_eq(mixed_layout.measure.caret_positions[2], 12.0)
  assert_eq(mixed_layout.measure.caret_positions[3], 19.0)
  assert_eq(mixed_layout.measure.caret_positions[4], 12.0)
  assert_eq(mixed_layout.paragraph.caret_rects[3].origin.x, 19.0)
  assert_eq(mixed_layout.paragraph.caret_rects[4].origin.x, 12.0)
  let mixed_selection = mixed_layout.paragraph.selection_rects(
    @core.TextRange::new(start=2, end=3),
  )
  assert_eq(mixed_selection.length(), 1)
  assert_eq(mixed_selection[0].origin.x, 12.0)
  assert_eq(mixed_selection[0].size.width, 7.0)
  match mixed_layout.anchor {
    Some(anchor) => {
      let spans = anchor.get_spans()
      assert_eq(spans.length(), 4)
      assert_eq(spans[0].get_source_start(), 0)
      assert_eq(spans[1].get_source_start(), 1)
      assert_eq(spans[2].get_source_start(), 3)
      assert_eq(spans[3].get_source_start(), 2)
      assert_eq(spans[0].get_level(), 0)
      assert_eq(spans[1].get_level(), 0)
      assert_eq(spans[2].get_level(), 1)
      assert_eq(spans[3].get_level(), 1)
      assert_eq(
        spans[0].get_direction(),
        @sun_text.TextDirection::left_to_right(),
      )
      assert_eq(
        spans[2].get_direction(),
        @sun_text.TextDirection::right_to_left(),
      )
    }
    None => fail("mixed bidi run must expose anchor geometry")
  }
}
