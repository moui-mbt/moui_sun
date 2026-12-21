///|
fn macos_test_first_existing(paths : Array[String]) -> String {
  for path in paths {
    if @fs.path_exists(path) {
      return path
    }
  }
  ""
}

///|
fn macos_test_font() -> String {
  macos_test_first_existing([
    "/System/Library/Fonts/Supplemental/Arial.ttf", "/System/Library/Fonts/Helvetica.ttc",
    "/System/Library/Fonts/Supplemental/Helvetica.ttc", "/Library/Fonts/Arial.ttf",
    "/System/Library/Fonts/Supplemental/Times New Roman.ttf",
  ])
}

///|
fn macos_test_file_request(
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
fn macos_test_runtime_ready() -> Bool {
  match @macos.probe_coretext() {
    Ok(info) => info.get_availability() == 1
    Err(_) => false
  }
}

///|
fn macos_test_shape(
  request : @shaping.ShapingRequest,
) -> @shaping.ShapingOutcome raise {
  match @macos.shape_coretext(request) {
    Native(run) => {
      assert_eq(run.get_backend(), @shaping.ShapingBackend::CoreText)
      match @shaping.validate_shaped_run(request, run) {
        Ok(_) => ()
        Err(error) =>
          fail("native CoreText run failed validation: \{error.message()}")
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
test "macOS CoreText probe reports backend identity or explicit fallback" {
  match @macos.probe_coretext() {
    Ok(info) => {
      assert_eq(info.get_backend(), @shaping.ShapingBackend::CoreText)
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
    Err(error) => fail("CoreText availability probe failed: \{error.message()}")
  }
}

///|
test "macOS CoreText unavailable bridge returns tagged simplified fallback" {
  if macos_test_runtime_ready() {
    return
  }
  let request = macos_test_file_request(
    text="fi",
    font_path="/unavailable/coretext-font.ttf",
  )
  match @macos.shape_coretext(request) {
    Fallback(run, reason) => {
      assert_eq(run.get_backend(), @shaping.ShapingBackend::Simplified)
      assert_true(reason.length() > 0)
      assert_eq(run.glyph_count(), 2)
    }
    _ =>
      fail("unavailable CoreText bridge must return tagged simplified fallback")
  }
}

///|
test "macOS CoreText shapes basic text or reports typed invalid font" {
  let malformed_request = macos_test_file_request(
    text="A",
    font_path="/unavailable/coretext-font.ttf",
    script="Lat",
  )
  match @macos.shape_coretext(malformed_request) {
    Failed(error) => assert_eq(error.kind(), "malformed-input")
    _ => fail("invalid script tag must return a typed failure")
  }
  let missing_font_request = macos_test_file_request(
    text="A",
    font_path="/definitely/missing/coretext-font.ttf",
  )
  if macos_test_runtime_ready() {
    match macos_test_shape(missing_font_request) {
      Failed(error) => assert_eq(error.kind(), "invalid-font")
      _ => fail("missing font file must return a typed invalid-font failure")
    }
  }
  let font = macos_test_font()
  if macos_test_runtime_ready() && font != "" {
    let basic_request = macos_test_file_request(
      text="A",
      font_path=font,
      revision=4,
    )
    let run = match macos_test_shape(basic_request) {
      Native(run) => run
      _ => fail("CoreText runtime did not return a native run for Latin text")
    }
    assert_eq(run.get_revision(), 4)
    assert_true(run.glyph_count() > 0)
    assert_true(run.get_total_advance() > 0.0)
    let empty_request = macos_test_file_request(
      text="",
      font_path=font,
      revision=5,
    )
    let empty_run = match macos_test_shape(empty_request) {
      Native(run) => run
      _ => fail("CoreText runtime did not return an empty native run")
    }
    assert_eq(empty_run.glyph_count(), 0)
    assert_eq(empty_run.get_total_advance(), 0.0)
  }
}
