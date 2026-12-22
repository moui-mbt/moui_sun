///|
fn linux_test_first_existing(paths : Array[String]) -> String {
  for path in paths {
    if @fs.path_exists(path) {
      return path
    }
  }
  ""
}

///|
fn linux_test_dejavu_font() -> String {
  linux_test_first_existing([
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/usr/share/fonts/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/TTF/DejaVuSans.ttf",
  ])
}

///|
fn linux_test_devanagari_font() -> String {
  linux_test_first_existing([
    "/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf", "/usr/share/fonts/opentype/noto/NotoSansDevanagari-Regular.ttf",
    "/usr/share/fonts/noto/NotoSansDevanagari-Regular.ttf",
  ])
}

///|
fn linux_test_file_request(
  text~ : String,
  font_path~ : String,
  script~ : String = "Latn",
  language~ : String = "en",
  direction~ : @text.TextDirection = @text.TextDirection::left_to_right(),
  point_size~ : Double = 16.0,
  revision~ : Int32 = 0,
) -> @shaping.ShapingRequest {
  @shaping.ShapingRequest::new(
    text~,
    font_source=@shaping.ShapingFontSource::FontFile(font_path, 0),
    script~,
    language~,
    direction~,
    point_size~,
    revision~,
  )
}

///|
fn linux_test_runtime_ready() -> Bool {
  match @linux.probe_harfbuzz() {
    Ok(info) => info.get_availability() == 1
    Err(_) => false
  }
}

///|
fn linux_test_shape(
  request : @shaping.ShapingRequest,
) -> @shaping.ShapingOutcome raise {
  match @linux.shape_harfbuzz(request) {
    Native(run) => {
      assert_eq(run.get_backend(), @shaping.ShapingBackend::HarfBuzz)
      match @shaping.validate_shaped_run(request, run) {
        Ok(_) => ()
        Err(error) =>
          fail("native HarfBuzz run failed validation: \{error.message()}")
      }
      Native(run)
    }
    Fallback(run, reason) => {
      assert_eq(run.get_backend(), @shaping.ShapingBackend::Simplified)
      assert_true(reason.length() > 0)
      Fallback(run, reason)
    }
    Failed(error) => Failed(error)
  }
}

///|
test "Linux HarfBuzz probe reports backend identity or explicit fallback" {
  match @linux.probe_harfbuzz() {
    Ok(info) => {
      assert_eq(info.get_backend(), @shaping.ShapingBackend::HarfBuzz)
      if info.get_availability() == 1 {
        assert_true(info.get_version().length() > 0)
        assert_true(info.get_reason().length() == 0)
      } else {
        assert_true(
          info.get_availability() == 0 || info.get_availability() == 2,
        )
        assert_true(info.get_reason().length() > 0)
      }
    }
    Err(error) => fail("HarfBuzz availability probe failed: \{error.message()}")
  }
}

///|
test "Linux HarfBuzz shapes Latin ligature and combining mark with cluster collapse" {
  if !linux_test_runtime_ready() {
    let request = linux_test_file_request(
      text="fi",
      font_path="/unavailable/font.ttf",
    )
    match @linux.shape_harfbuzz(request) {
      Fallback(run, reason) => {
        assert_eq(run.get_backend(), @shaping.ShapingBackend::Simplified)
        assert_true(reason.length() > 0)
        assert_eq(run.glyph_count(), 2)
      }
      _ =>
        fail(
          "unavailable HarfBuzz bridge must return tagged simplified fallback",
        )
    }
    return
  }
  let font = linux_test_dejavu_font()
  if font == "" {
    return
  }
  let ligature_request = linux_test_file_request(text="fi", font_path=font)
  let ligature_run = match linux_test_shape(ligature_request) {
    Native(run) => run
    _ => fail("HarfBuzz runtime did not return a native run for Latin text")
  }
  assert_eq(ligature_run.glyph_count(), 1)
  assert_eq(ligature_run.get_glyphs()[0].get_cluster_offset(), 0)
  assert_eq(ligature_run.get_glyphs()[0].get_flags().ligature, true)
  assert_true(ligature_run.get_glyphs()[0].get_x_advance() > 0.0)
  assert_true(ligature_run.get_total_advance() > 0.0)
  let ligature_spans = @shaping.shaping_cluster_spans("fi", ligature_run)
  assert_eq(ligature_spans.length(), 1)
  assert_eq(ligature_spans[0].get_source_start(), 0)
  assert_eq(ligature_spans[0].get_source_end(), 2)
  assert_eq(@shaping.shaping_snap_caret_offset("fi", ligature_run, 1), 0)

  let combining_request = linux_test_file_request(
    text="e\u{0301}",
    font_path=font,
  )
  let combining_run = match linux_test_shape(combining_request) {
    Native(run) => run
    _ => fail("HarfBuzz runtime did not return a native run for combining text")
  }
  assert_eq(combining_run.glyph_count(), 1)
  assert_eq(combining_run.get_glyphs()[0].get_cluster_offset(), 0)
  assert_true(combining_run.get_glyphs()[0].get_x_advance() > 0.0)
  let combining_spans = @shaping.shaping_cluster_spans(
    "e\u{0301}", combining_run,
  )
  assert_eq(combining_spans.length(), 1)
  assert_eq(combining_spans[0].get_source_end(), 2)
}

///|
test "Linux HarfBuzz shapes Arabic RTL contextual forms and mark offsets" {
  if !linux_test_runtime_ready() {
    return
  }
  let font = linux_test_dejavu_font()
  if font == "" {
    return
  }
  let text = "\u{0633}\u{0644}\u{0627}\u{0645}"
  let request = linux_test_file_request(
    text~,
    font_path=font,
    script="Arab",
    language="ar",
    direction=@text.TextDirection::right_to_left(),
    revision=9,
  )
  let run = match linux_test_shape(request) {
    Native(run) => run
    _ => fail("HarfBuzz runtime did not return a native Arabic run")
  }
  assert_eq(run.get_revision(), 9)
  assert_true(run.glyph_count() > 0 && run.glyph_count() <= 4)
  assert_true(run.glyph_count() < 4)
  let glyphs = run.get_glyphs()
  for index in 1..<glyphs.length() {
    assert_true(
      glyphs[index - 1].get_cluster_offset() >=
      glyphs[index].get_cluster_offset(),
    )
  }
  assert_true(
    glyphs[0].get_cluster_offset() >
    glyphs[glyphs.length() - 1].get_cluster_offset(),
  )
  for glyph in glyphs {
    assert_true(glyph.get_x_advance() > 0.0)
  }
  let spans = @shaping.shaping_cluster_spans(text, run)
  assert_true(spans.length() >= 1 && spans.length() <= 3)
  for span in spans {
    assert_eq(span.get_direction(), @text.TextDirection::right_to_left())
    assert_true(span.get_advance() > 0.0)
  }
  let carets = @shaping.shaping_carets(text, run)
  assert_eq(carets.length(), 5)
  assert_eq(carets[0].get_x(), run.get_total_advance())
  assert_eq(carets[4].get_x(), 0.0)
  for index in 0..<4 {
    assert_true(carets[index].get_x() >= carets[index + 1].get_x())
  }
  assert_eq(carets[1].get_snapped_offset(), 1)
  assert_eq(carets[2].get_snapped_offset(), 1)
  assert_eq(carets[1].get_x(), carets[2].get_x())

  let marked_text = "\u{0633}\u{064E}\u{0644}\u{0627}\u{0645}"
  let marked_request = linux_test_file_request(
    text=marked_text,
    font_path=font,
    script="Arab",
    language="ar",
    direction=@text.TextDirection::right_to_left(),
    revision=10,
  )
  let marked_run = match linux_test_shape(marked_request) {
    Native(run) => run
    _ => fail("HarfBuzz runtime did not return a native marked Arabic run")
  }
  let marked_glyphs = marked_run.get_glyphs()
  assert_true(marked_run.glyph_count() >= 3)
  let mut saw_mark = false
  let mut saw_mark_offset = false
  for glyph in marked_glyphs {
    if glyph.get_flags().mark {
      saw_mark = true
      if glyph.get_x_offset() != 0.0 || glyph.get_y_offset() != 0.0 {
        saw_mark_offset = true
      }
    }
  }
  assert_true(saw_mark)
  assert_true(saw_mark_offset)
  let marked_spans = @shaping.shaping_cluster_spans(marked_text, marked_run)
  assert_eq(marked_spans.length(), 3)
  assert_eq(marked_spans[0].get_source_start(), 4)
  assert_eq(marked_spans[0].get_source_end(), 5)
  assert_eq(marked_spans[1].get_source_start(), 2)
  assert_eq(marked_spans[1].get_source_end(), 4)
  assert_eq(marked_spans[2].get_source_start(), 0)
  assert_eq(marked_spans[2].get_source_end(), 2)
  assert_eq(@shaping.shaping_snap_caret_offset(marked_text, marked_run, 1), 0)
}

///|
test "Linux HarfBuzz preserves empty text, Devanagari cluster mapping and typed errors" {
  if linux_test_runtime_ready() {
    let font = linux_test_dejavu_font()
    if font != "" {
      let empty_request = linux_test_file_request(text="", font_path=font)
      let empty_run = match linux_test_shape(empty_request) {
        Native(run) => run
        _ => fail("HarfBuzz runtime did not return an empty native run")
      }
      assert_eq(empty_run.glyph_count(), 0)
      assert_eq(empty_run.get_total_advance(), 0.0)
    }
    let deva_font = linux_test_devanagari_font()
    if deva_font != "" {
      let deva_text = "\u{0915}\u{093F}"
      let deva_request = linux_test_file_request(
        text=deva_text,
        font_path=deva_font,
        script="Deva",
        language="hi",
        point_size=18.0,
        revision=11,
      )
      let deva_run = match linux_test_shape(deva_request) {
        Native(run) => run
        _ => fail("HarfBuzz runtime did not return a native Devanagari run")
      }
      assert_true(deva_run.glyph_count() > 0)
      assert_true(deva_run.get_total_advance() > 0.0)
      let deva_spans = @shaping.shaping_cluster_spans(deva_text, deva_run)
      assert_eq(deva_spans.length(), 1)
      assert_eq(deva_spans[0].get_source_end(), 2)
      assert_eq(@shaping.shaping_snap_caret_offset(deva_text, deva_run, 1), 0)
    }
  }
  let malformed_request = linux_test_file_request(
    text="A",
    font_path="/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    script="Lat",
  )
  match @linux.shape_harfbuzz(malformed_request) {
    Failed(error) => assert_eq(error.kind(), "malformed-input")
    _ => fail("invalid script tag must return a typed failure")
  }
  let missing_font_request = linux_test_file_request(
    text="A",
    font_path="/definitely/missing/shaping-font.ttf",
  )
  if linux_test_runtime_ready() {
    match linux_test_shape(missing_font_request) {
      Failed(error) => assert_eq(error.kind(), "invalid-font")
      _ => fail("missing font file must return a typed invalid-font failure")
    }
  }
}
