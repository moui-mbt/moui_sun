///|
fn test_geometry_request(
  text : String,
  direction~ : @text.TextDirection = @text.TextDirection::left_to_right(),
  revision~ : Int32 = 0,
) -> @shaping.ShapingRequest {
  @shaping.ShapingRequest::new(
    text~,
    font_source=@shaping.ShapingFontSource::LoadedFace(
      "GeometryFace", 0, 1000, 800, 200,
    ),
    script="Latn",
    direction~,
    point_size=16.0,
    revision~,
  )
}

///|
fn test_run_from_glyphs(
  glyphs~ : Array[@shaping.ShapingGlyph],
  total_advance~ : Double,
  backend~ : @shaping.ShapingBackend = @shaping.ShapingBackend::HarfBuzz,
  revision~ : Int32 = 0,
) -> @shaping.ShapedRun {
  @shaping.ShapedRun::new(
    backend~,
    glyphs~,
    total_advance~,
    metrics=@shaping.ShapingMetrics::Present(12.0, 3.0),
    revision~,
  )
}

///|
test "ligature collapses two source graphemes into one caret-atomic span" {
  let text = "fi"
  let run = test_run_from_glyphs(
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
  let spans = @shaping.shaping_cluster_spans(text, run)
  assert_eq(spans.length(), 1)
  assert_eq(spans[0].get_source_start(), 0)
  assert_eq(spans[0].get_source_end(), 2)
  assert_eq(spans[0].get_advance(), 12.0)
  assert_eq(spans[0].get_x_start(), 0.0)
  assert_eq(spans[0].get_x_end(), 12.0)
  assert_eq(spans[0].glyph_count(), 1)
  assert_eq(spans[0].get_glyphs()[0].get_flags().ligature, true)

  let carets = @shaping.shaping_carets(text, run)
  assert_eq(carets.length(), 3)
  assert_eq(carets[0].get_x(), 0.0)
  assert_eq(carets[1].get_snapped_offset(), 0)
  assert_eq(carets[1].get_x(), 0.0)
  assert_eq(carets[2].get_snapped_offset(), 2)
  assert_eq(carets[2].get_x(), 12.0)
  assert_eq(@shaping.shaping_snap_caret_offset(text, run, 1), 0)
  assert_eq(@shaping.shaping_snap_caret_offset(text, run, 2), 2)

  let selection = @shaping.shaping_selection_geometry(text, run, 1, 1)
  assert_eq(selection.get_start_offset(), 0)
  assert_eq(selection.get_end_offset(), 2)
  assert_eq(selection.rect_count(), 1)
  let rect = selection.get_rects()[0]
  assert_eq(rect.get_x(), 0.0)
  assert_eq(rect.get_width(), 12.0)
  assert_true(rect.get_height() > 0.0)
}

///|
test "combining mark shares its base cluster and preserves nonzero offsets" {
  let text = "e\u{0301}"
  let run = test_run_from_glyphs(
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
  let spans = @shaping.shaping_cluster_spans(text, run)
  assert_eq(spans.length(), 1)
  assert_eq(spans[0].get_source_start(), 0)
  assert_eq(spans[0].get_source_end(), 2)
  assert_eq(spans[0].glyph_count(), 2)
  assert_eq(spans[0].get_x_end(), 8.0)
  let glyphs = spans[0].get_glyphs()
  assert_eq(glyphs[0].get_x(), 0.0)
  assert_eq(glyphs[1].get_pen_x(), 8.0)
  assert_eq(glyphs[1].get_x(), 12.0)
  assert_eq(glyphs[1].get_y(), -6.0)
  assert_eq(glyphs[1].get_x_offset(), 4.0)
  assert_eq(glyphs[1].get_y_offset(), -6.0)
  assert_true(glyphs[1].get_flags().mark)
  assert_true(
    glyphs[1].get_x_offset() != 0.0 || glyphs[1].get_y_offset() != 0.0,
  )

  let carets = @shaping.shaping_carets(text, run)
  assert_eq(carets.length(), 3)
  assert_eq(carets[0].get_x(), 0.0)
  assert_eq(carets[1].get_snapped_offset(), 0)
  assert_eq(carets[1].get_x(), 0.0)
  assert_eq(carets[2].get_snapped_offset(), 2)
  assert_eq(carets[2].get_x(), 8.0)
  let selection = @shaping.shaping_selection_geometry(text, run, 1, 1)
  assert_eq(selection.get_start_offset(), 0)
  assert_eq(selection.get_end_offset(), 2)
}

///|
test "Devanagari reordered matra and base glyphs map to one source span" {
  let text = "\u{0915}\u{093F}"
  assert_eq(@text.grapheme_cluster_count(text), 1)
  let run = test_run_from_glyphs(
    glyphs=[
      @shaping.ShapingGlyph::new(
        glyph_id=301,
        cluster_offset=0,
        x_advance=5.0,
        x_offset=-3.0,
        flags=@shaping.ShapingGlyphFlags::from_bitmask(2 | 8),
      ),
      @shaping.ShapingGlyph::new(glyph_id=302, cluster_offset=0, x_advance=8.0),
    ],
    total_advance=13.0,
  )
  let spans = @shaping.shaping_cluster_spans(text, run)
  assert_eq(spans.length(), 1)
  assert_eq(spans[0].get_source_start(), 0)
  assert_eq(spans[0].get_source_end(), 2)
  assert_eq(spans[0].glyph_count(), 2)
  assert_eq(spans[0].get_advance(), 13.0)
  assert_eq(spans[0].get_x_start(), 0.0)
  assert_eq(spans[0].get_x_end(), 13.0)
  let glyphs = spans[0].get_glyphs()
  assert_eq(glyphs[0].get_glyph_id(), 301)
  assert_eq(glyphs[1].get_glyph_id(), 302)
  assert_eq(glyphs[0].get_x(), -3.0)
  assert_eq(glyphs[1].get_pen_x(), 5.0)
  assert_eq(glyphs[1].get_x(), 5.0)
  assert_true(glyphs[0].get_flags().mark)
  assert_true(glyphs[0].get_flags().substitute)
  assert_true(glyphs[0].get_x_advance() > 0.0)
  assert_true(glyphs[1].get_x_advance() > 0.0)
  assert_eq(@shaping.shaping_snap_caret_offset(text, run, 1), 0)
}

///|
test "Arabic RTL glyph order reverses clusters and caret geometry mirrors horizontally" {
  let text = "\u{0633}\u{0644}\u{0627}\u{0645}"
  assert_eq(text.length(), 4)
  let run = test_run_from_glyphs(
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
      @shaping.ShapingGlyph::new(glyph_id=13, cluster_offset=1, x_advance=5.0),
      @shaping.ShapingGlyph::new(
        glyph_id=14,
        cluster_offset=0,
        x_advance=6.0,
        flags=@shaping.ShapingGlyphFlags::from_bitmask(8),
      ),
    ],
    total_advance=26.0,
    revision=4,
  )
  let spans = @shaping.shaping_cluster_spans(text, run)
  assert_eq(spans.length(), 4)
  assert_eq(spans[0].get_source_start(), 3)
  assert_eq(spans[1].get_source_start(), 2)
  assert_eq(spans[2].get_source_start(), 1)
  assert_eq(spans[3].get_source_start(), 0)
  for span in spans {
    assert_eq(span.get_direction(), @text.TextDirection::right_to_left())
    assert_true(span.get_advance() > 0.0)
  }
  assert_true(spans[0].get_glyphs()[0].get_flags().contextual)
  assert_true(spans[0].get_glyphs()[0].get_flags().substitute)
  assert_eq(spans[0].get_x_start(), 0.0)
  assert_eq(spans[3].get_x_end(), 26.0)

  let carets = @shaping.shaping_carets(text, run)
  assert_eq(carets.length(), 5)
  assert_eq(carets[0].get_x(), 26.0)
  assert_eq(carets[1].get_x(), 20.0)
  assert_eq(carets[2].get_x(), 15.0)
  assert_eq(carets[3].get_x(), 8.0)
  assert_eq(carets[4].get_x(), 0.0)
  for index in 0..<4 {
    assert_true(carets[index].get_x() > carets[index + 1].get_x())
  }
  let selection = @shaping.shaping_selection_geometry(text, run, 1, 3)
  assert_eq(selection.get_start_offset(), 1)
  assert_eq(selection.get_end_offset(), 3)
  assert_eq(selection.rect_count(), 2)
  let rects = selection.get_rects()
  assert_true(rects[0].get_x() < rects[1].get_x())
}

///|
test "mixed LTR and RTL spans preserve bidi levels and renderer caret semantics" {
  let text = "ABC\u{05D0}\u{05D1}\u{05D2}"
  assert_eq(text.length(), 6)
  let glyphs : Array[@shaping.ShapingGlyph] = []
  for source_index in 0..<6 {
    glyphs.push(
      @shaping.ShapingGlyph::new(
        glyph_id=100 + source_index,
        cluster_offset=source_index,
        x_advance=10.0,
      ),
    )
  }
  let run = test_run_from_glyphs(glyphs~, total_advance=60.0)
  let spans = @shaping.shaping_cluster_spans(text, run)
  assert_eq(spans.length(), 6)
  assert_eq(spans[0].get_source_start(), 0)
  assert_eq(spans[2].get_source_end(), 3)
  assert_eq(spans[3].get_source_start(), 5)
  assert_eq(spans[5].get_source_end(), 4)
  for index in 0..<3 {
    assert_eq(spans[index].get_level(), 0)
    assert_eq(
      spans[index].get_direction(),
      @text.TextDirection::left_to_right(),
    )
    assert_eq(spans[index].get_visual_index(), index)
  }
  for index in 3..<6 {
    assert_eq(spans[index].get_level(), 1)
    assert_eq(
      spans[index].get_direction(),
      @text.TextDirection::right_to_left(),
    )
    assert_eq(spans[index].get_visual_index(), index)
  }

  let carets = @shaping.shaping_carets(text, run)
  let expected_x : Array[Double] = [0.0, 10.0, 20.0, 30.0, 50.0, 40.0, 30.0]
  assert_eq(carets.length(), expected_x.length())
  for index in 0..<expected_x.length() {
    assert_eq(carets[index].get_x(), expected_x[index])
  }
  assert_eq(@shaping.shaping_caret_at(text, run, 4).get_x(), 50.0)
}

///|
test "bidi mirrored bracket span keeps mirrored flag and visual ordering" {
  let text = "\u{05D0}(\u{05D1})"
  let glyphs : Array[@shaping.ShapingGlyph] = []
  for source_index in 0..<text.length() {
    glyphs.push(
      @shaping.ShapingGlyph::new(
        glyph_id=200 + source_index,
        cluster_offset=source_index,
        x_advance=9.0,
      ),
    )
  }
  let run = test_run_from_glyphs(glyphs~, total_advance=36.0)
  let spans = @shaping.shaping_cluster_spans(text, run)
  assert_eq(spans.length(), 4)
  assert_eq(spans[0].get_source_start(), 3)
  assert_eq(spans[0].get_direction(), @text.TextDirection::right_to_left())
  let paren_open = spans[2]
  assert_eq(paren_open.get_source_start(), 1)
  assert_true(paren_open.is_mirrored())
  assert_true(paren_open.get_level() % 2 == 1)
}

///|
test "cluster-to-caret mapping property checks hold across scripted runs" {
  let texts : Array[String] = [
    "fi", "e\u{0301}", "\u{0915}\u{093F}", "\u{0633}\u{0644}\u{0627}\u{0645}", "ABC\u{05D0}\u{05D1}\u{05D2}",
    "\u{05D0}(\u{05D1})", "",
  ]
  for text in texts {
    let request = test_geometry_request(text)
    let run = match @shaping.shape_simplified(request) {
      Ok(value) => value
      Err(_) => fail("expected simplified run for geometry property check")
    }
    let spans = @shaping.shaping_cluster_spans(text, run)
    let mut previous_visual = -1
    let mut visual_pen_x = 0.0
    let mut span_advance_sum = 0.0
    let mut source_advance_sum = 0.0
    for span in spans {
      assert_true(span.get_visual_index() >= previous_visual)
      previous_visual = span.get_visual_index()
      assert_true((span.get_x_start() - visual_pen_x).abs() < 0.001)
      visual_pen_x = span.get_x_end()
      assert_true(span.get_source_end() > span.get_source_start())
      span_advance_sum += span.get_advance()
      for glyph in span.get_glyphs() {
        assert_true(glyph.get_x_advance() > 0.0 || glyph.get_flags().mark)
        source_advance_sum += glyph.get_x_advance()
      }
      assert_true(
        (span.get_x_end() - span.get_x_start() - span.get_advance()).abs() <
        0.001,
      )
    }
    assert_true((visual_pen_x - run.get_total_advance()).abs() < 0.01)
    for source_offset in 0..<text.length() {
      let mut covering_spans = 0
      for span in spans {
        if source_offset >= span.get_source_start() &&
          source_offset < span.get_source_end() {
          covering_spans += 1
        }
      }
      assert_eq(covering_spans, 1)
    }
    assert_true((span_advance_sum - run.get_total_advance()).abs() < 0.01)
    assert_true((span_advance_sum - source_advance_sum).abs() < 0.01)

    let carets = @shaping.shaping_carets(text, run)
    assert_eq(carets.length(), text.length() + 1)
    for caret in carets {
      let snapped = caret.get_snapped_offset()
      assert_true(
        text.length() == 0 || @text.is_grapheme_boundary(text, snapped),
      )
      for span in spans {
        assert_false(
          snapped > span.get_source_start() && snapped < span.get_source_end(),
        )
      }
      assert_true(caret.get_x() >= 0.0)
    }
    assert_eq(@shaping.shaping_carets(text, run), carets)
  }
}

///|
test "geometry JSON and summary are deterministic and repeat byte-identical" {
  let text = "fi\u{0301}"
  let run = test_run_from_glyphs(
    glyphs=[
      @shaping.ShapingGlyph::new(
        glyph_id=7,
        cluster_offset=0,
        x_advance=14.0,
        flags=@shaping.ShapingGlyphFlags::from_bitmask(3),
      ),
    ],
    total_advance=14.0,
    revision=9,
  )
  let json = @shaping.shaping_geometry_json(text, run)
  assert_eq(json, @shaping.shaping_geometry_json(text, run))
  assert_true(json.contains("\"kind\":\"moui-sun-shaping-geometry\""))
  assert_true(json.contains("\"backend\":\"harfbuzz\""))
  assert_true(json.contains("\"sourceStart\":0,\"sourceEnd\":3"))
  assert_true(json.contains("\"snappedOffset\":0"))
  let summary = @shaping.shaping_geometry_state_summary(text, run)
  assert_eq(summary, @shaping.shaping_geometry_state_summary(text, run))
  assert_true(summary.contains("- Cluster spans: 1"))
  assert_true(summary.contains("- Backend: `harfbuzz`"))
  let selection_json = @shaping.shaping_selection_json(text, run, 1, 2)
  assert_eq(selection_json, @shaping.shaping_selection_json(text, run, 1, 2))
  assert_true(selection_json.contains("\"startOffset\":0"))
  assert_true(selection_json.contains("\"endOffset\":3"))
}

///|
test "geometry validates stale revisions and zero-glyph source coverage" {
  let text = " "
  let empty_run = test_run_from_glyphs(
    glyphs=[],
    total_advance=0.0,
    backend=@shaping.ShapingBackend::CoreText,
  )
  let spans = @shaping.shaping_cluster_spans(text, empty_run)
  assert_eq(spans.length(), 0)
  let carets = @shaping.shaping_carets(text, empty_run)
  assert_eq(carets.length(), 2)
  assert_eq(carets[0].get_x(), 0.0)
  assert_eq(carets[1].get_x(), 0.0)
  let selection = @shaping.shaping_selection_geometry(text, empty_run, 0, 1)
  assert_eq(selection.rect_count(), 0)

  let request = test_geometry_request("A", revision=5)
  let stale_run = test_run_from_glyphs(
    glyphs=[
      @shaping.ShapingGlyph::new(glyph_id=1, cluster_offset=0, x_advance=10.0),
    ],
    total_advance=10.0,
    revision=4,
  )
  assert_eq(
    @shaping.shaping_anchor_geometry_for_request(request, stale_run),
    Err(@shaping.StaleRevision(5, 4)),
  )
}
