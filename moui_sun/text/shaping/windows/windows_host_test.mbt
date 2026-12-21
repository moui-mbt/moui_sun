///|
fn windows_test_first_existing(paths : Array[String]) -> String {
  for path in paths {
    if @fs.path_exists(path) {
      return path
    }
  }
  ""
}

///|
fn windows_test_latin_font() -> String {
  windows_test_first_existing([
    "C:\\Windows\\Fonts\\calibri.ttf", "C:\\Windows\\Fonts\\calibri.ttc", "C:\\Windows\\Fonts\\cambria.ttc",
    "C:\\Windows\\Fonts\\segoeui.ttf", "C:\\Windows\\Fonts\\arial.ttf",
  ])
}

///|
fn windows_test_arabic_font() -> String {
  windows_test_first_existing([
    "C:\\Windows\\Fonts\\segoeui.ttf", "C:\\Windows\\Fonts\\tahoma.ttf", "C:\\Windows\\Fonts\\arial.ttf",
    "C:\\Windows\\Fonts\\calibri.ttf",
  ])
}

///|
fn windows_test_devanagari_font() -> String {
  windows_test_first_existing([
    "C:\\Windows\\Fonts\\Nirmala.ttf", "C:\\Windows\\Fonts\\NirmalaUI.ttf", "C:\\Windows\\Fonts\\mangal.ttf",
  ])
}

///|
fn windows_test_file_request(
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
fn windows_test_runtime_ready() -> Bool {
  match @windows.probe_directwrite() {
    Ok(info) => info.get_availability() == 1
    Err(_) => false
  }
}

///|
fn windows_test_shape(
  request : @shaping.ShapingRequest,
) -> @shaping.ShapingOutcome raise {
  match @windows.shape_directwrite(request) {
    Native(run) => {
      assert_eq(run.get_backend(), @shaping.ShapingBackend::DirectWrite)
      match @shaping.validate_shaped_run(request, run) {
        Ok(_) => ()
        Err(error) =>
          fail("native DirectWrite run failed validation: \{error.message()}")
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
test "Windows DirectWrite probe reports backend identity or explicit fallback" {
  match @windows.probe_directwrite() {
    Ok(info) => {
      assert_eq(info.get_backend(), @shaping.ShapingBackend::DirectWrite)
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
    Err(error) =>
      fail("DirectWrite availability probe failed: \{error.message()}")
  }
}

///|
test "Windows DirectWrite unavailable bridge returns tagged simplified fallback" {
  if windows_test_runtime_ready() {
    return
  }
  let request = windows_test_file_request(
    text="fi",
    font_path="C:\\unavailable\\directwrite-font.ttf",
  )
  match @windows.shape_directwrite(request) {
    Fallback(run, reason) => {
      assert_eq(run.get_backend(), @shaping.ShapingBackend::Simplified)
      assert_true(reason.length() > 0)
      assert_eq(run.glyph_count(), 2)
    }
    _ =>
      fail(
        "unavailable DirectWrite bridge must return tagged simplified fallback",
      )
  }
}

///|
test "Windows DirectWrite shapes Latin ligature and Arabic contextual forms" {
  let malformed_request = windows_test_file_request(
    text="A",
    font_path="C:\\unavailable\\directwrite-font.ttf",
    script="Lat",
  )
  match @windows.shape_directwrite(malformed_request) {
    Failed(error) => assert_eq(error.kind(), "malformed-input")
    _ => fail("invalid script tag must return a typed failure")
  }
  if !windows_test_runtime_ready() {
    return
  }
  let missing_font_request = windows_test_file_request(
    text="A",
    font_path="C:\\definitely-missing\\directwrite-font.ttf",
  )
  match windows_test_shape(missing_font_request) {
    Failed(error) => assert_eq(error.kind(), "invalid-font")
    _ => fail("missing font file must return a typed invalid-font failure")
  }

  let latin_font = windows_test_latin_font()
  if latin_font != "" {
    let ligature_request = windows_test_file_request(
      text="fi",
      font_path=latin_font,
      revision=4,
    )
    let ligature_run = match windows_test_shape(ligature_request) {
      Native(run) => run
      _ =>
        fail("DirectWrite runtime did not return a native run for Latin text")
    }
    assert_eq(ligature_run.get_revision(), 4)
    assert_true(ligature_run.glyph_count() > 0)
    assert_true(ligature_run.get_total_advance() > 0.0)
    if ligature_run.glyph_count() == 1 {
      assert_eq(ligature_run.get_glyphs()[0].get_cluster_offset(), 0)
      assert_eq(ligature_run.get_glyphs()[0].get_flags().ligature, true)
      let spans = @shaping.shaping_cluster_spans("fi", ligature_run)
      assert_eq(spans.length(), 1)
      assert_eq(spans[0].get_source_end(), 2)
    }
    let empty_request = windows_test_file_request(
      text="",
      font_path=latin_font,
      revision=5,
    )
    let empty_run = match windows_test_shape(empty_request) {
      Native(run) => run
      _ => fail("DirectWrite runtime did not return an empty native run")
    }
    assert_eq(empty_run.glyph_count(), 0)
    assert_eq(empty_run.get_total_advance(), 0.0)
  }

  let arabic_font = windows_test_arabic_font()
  if arabic_font != "" {
    let text = "\u{0633}\u{0644}\u{0627}\u{0645}"
    let arabic_request = windows_test_file_request(
      text~,
      font_path=arabic_font,
      script="Arab",
      language="ar",
      direction=@text.TextDirection::right_to_left(),
      revision=9,
    )
    let arabic_run = match windows_test_shape(arabic_request) {
      Native(run) => run
      _ => fail("DirectWrite runtime did not return a native Arabic run")
    }
    assert_eq(arabic_run.get_revision(), 9)
    assert_true(arabic_run.glyph_count() > 0)
    assert_true(arabic_run.glyph_count() <= 4)
    let glyphs = arabic_run.get_glyphs()
    for index in 1..<glyphs.length() {
      assert_true(
        glyphs[index - 1].get_cluster_offset() >=
        glyphs[index].get_cluster_offset(),
      )
    }
    for glyph in glyphs {
      assert_true(glyph.get_x_advance() > 0.0)
    }
    let spans = @shaping.shaping_cluster_spans(text, arabic_run)
    assert_true(spans.length() >= 1 && spans.length() <= 4)

    let marked_text = "\u{0633}\u{064E}\u{0644}\u{0627}\u{0645}"
    let marked_request = windows_test_file_request(
      text=marked_text,
      font_path=arabic_font,
      script="Arab",
      language="ar",
      direction=@text.TextDirection::right_to_left(),
      revision=10,
    )
    let marked_run = match windows_test_shape(marked_request) {
      Native(run) => run
      _ => fail("DirectWrite runtime did not return a marked Arabic run")
    }
    let mut saw_mark = false
    for glyph in marked_run.get_glyphs() {
      if glyph.get_flags().mark {
        saw_mark = true
      }
    }
    assert_true(saw_mark)
  }
}

///|
test "Windows DirectWrite preserves Devanagari clusters when font is present" {
  if !windows_test_runtime_ready() {
    return
  }
  let font = windows_test_devanagari_font()
  if font == "" {
    return
  }
  let text = "\u{0915}\u{093F}"
  let request = windows_test_file_request(
    text~,
    font_path=font,
    script="Deva",
    language="hi",
    revision=11,
  )
  let run = match windows_test_shape(request) {
    Native(run) => run
    _ => fail("DirectWrite runtime did not return a native Devanagari run")
  }
  assert_eq(run.get_revision(), 11)
  assert_true(run.glyph_count() > 0)
  assert_true(run.get_total_advance() > 0.0)
  let spans = @shaping.shaping_cluster_spans(text, run)
  assert_true(spans.length() >= 1)
  for glyph in run.get_glyphs() {
    assert_true(glyph.get_cluster_offset() >= 0)
    assert_true(glyph.get_cluster_offset() <= 2)
  }
}
