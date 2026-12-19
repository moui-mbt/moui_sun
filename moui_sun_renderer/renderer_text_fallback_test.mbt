///|
test "sun renderer text system measures mixed emoji through registered fallback faces" {
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=_ => {
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=48.0, height=16.0),
    ),
    target,
  )
  let text_system = renderer.text_system()
  text_system.register_font_data(
    Name("SunLatinOnly"),
    sun_test_ttf_for_codes([65]),
  )
  text_system.register_font_data(Emoji, sun_test_ttf_for_codes([0x1F600]))

  let text = sun_test_string_from_codepoints([65, 0x1F600])
  let result = text_system.measure_text(
    @core.TextLayoutInput::new(
      text~,
      font=@core.FontSpec::new(
        families=@core.FontFamilyStack::new([Name("SunLatinOnly")]),
        size=10.0,
      ),
      max_width=100.0,
    ),
  )

  // The emoji advance comes from whichever registered face covers U+1F600
  // first; with platform faces registered it can be the system emoji glyph
  // rather than the test face, so pin "both codepoints advanced" instead of an
  // exact width. A missing emoji glyph would collapse one caret.
  assert_true(result.size.width > 0.0)
  inspect(result.caret_positions.length(), content="3")
  assert_true(result.caret_positions[0] == 0.0)
  assert_true(result.caret_positions[1] > result.caret_positions[0])
  assert_true(result.caret_positions[2] > result.caret_positions[1])
}

///|
test "sun renderer draws mixed emoji text without missing fallback diagnostic" {
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=_ => {
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=48.0, height=16.0),
    ),
    target,
  )
  let text_system = renderer.text_system()
  text_system.register_font_data(
    Name("SunLatinOnly"),
    sun_test_ttf_for_codes([65]),
  )
  text_system.register_font_data(Emoji, sun_test_ttf_for_codes([0x1F600]))

  renderer.render([
    Clear(@core.Color::white()),
    DrawText(
      @core.TextRun::new(
        text=sun_test_string_from_codepoints([65, 0x1F600]),
        frame=@core.Rect::new(x=0.0, y=0.0, width=48.0, height=16.0),
        font=@core.FontSpec::new(
          families=@core.FontFamilyStack::new([Name("SunLatinOnly")]),
          size=10.0,
        ),
        color=@core.Color::black(),
        align=TextStart,
      ),
    ),
  ])

  inspect(renderer.unsupported_command_count(), content="0")
}

///|
test "sun renderer registers font file for requested family" {
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=_ => {
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=48.0, height=16.0),
    ),
    target,
  )
  let path = sun_renderer_text_temp_path("moui-sun-renderer-font-file.ttf")
  @fs.write_bytes_to_file(path, sun_test_ttf_for_codes([65, 66])) catch {
    _ => fail("failed to write Sun renderer font fixture")
  }

  renderer.register_font_file("sun-file-font", path)
  let result = renderer
    .text_system()
    .measure_text(
      @core.TextLayoutInput::new(
        text="AB",
        font=@core.FontSpec::new(
          families=@core.FontFamilyStack::new([Name("sun-file-font")]),
          size=10.0,
        ),
        max_width=100.0,
      ),
    )

  inspect(result.size.width, content="20")
  inspect(result.caret_positions.length(), content="3")
}

///|
test "sun renderer text drawing clips glyphs to the TextRun frame" {
  let presented = Ref(None)
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=frame => {
    presented.val = Some(frame)
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=48.0, height=16.0),
    ),
    target,
  )
  let text_system = renderer.text_system()
  text_system.register_font_data(
    Name("SunLatinOnly"),
    sun_test_ttf_for_codes([65]),
  )

  renderer.render([
    Clear(@core.Color::white()),
    DrawText(
      @core.TextRun::new(
        text="AAAAAA",
        frame=@core.Rect::new(x=0.0, y=0.0, width=4.0, height=16.0),
        font=@core.FontSpec::new(
          families=@core.FontFamilyStack::new([Name("SunLatinOnly")]),
          size=10.0,
        ),
        color=@core.Color::black(),
        align=TextStart,
      ),
    ),
  ])

  match presented.val {
    Some(frame) => {
      assert_false(
        sun_text_test_region_has_dark_pixel(
          frame,
          @core.Rect::new(x=8.0, y=0.0, width=32.0, height=16.0),
        ),
      )
      inspect(renderer.unsupported_command_count(), content="0")
    }
    None => fail("expected Sun frame")
  }
}

///|
test "sun renderer paints COLR v0 layers with palette alpha" {
  let presented = Ref(None)
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=frame => {
    presented.val = Some(frame)
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=48.0, height=16.0),
    ),
    target,
  )
  renderer
  .text_system()
  .register_font_data(Name("SunColor"), sun_test_color_ttf(128))

  renderer.render([
    Clear(@core.Color::white()),
    DrawText(
      @core.TextRun::new(
        text="A",
        frame=@core.Rect::new(x=0.0, y=0.0, width=48.0, height=16.0),
        font=@core.FontSpec::new(
          families=@core.FontFamilyStack::new([Name("SunColor")]),
          size=10.0,
        ),
        color=@core.Color::black(),
        align=TextStart,
      ),
    ),
  ])

  match presented.val {
    Some(frame) => {
      let (left_red, left_green, left_blue, left_alpha) = sun_test_pixel(
        frame, 2, 7,
      )
      assert_true(left_red > 240)
      assert_true(left_green < 20)
      assert_true(left_blue < 20)
      assert_true(left_alpha > 240)
      let (right_red, right_green, right_blue, right_alpha) = sun_test_pixel(
        frame, 7, 7,
      )
      assert_true(right_red > 100 && right_red < 160)
      assert_true(right_green > 240)
      assert_true(right_blue > 100 && right_blue < 160)
      assert_true(right_alpha > 240)
      let (white_red, white_green, white_blue, _) = sun_test_pixel(frame, 12, 7)
      assert_true(white_red > 250 && white_green > 250 && white_blue > 250)
    }
    None => fail("expected Sun frame")
  }
}

///|
test "sun renderer malformed COLR falls back to the monochrome mask" {
  let presented = Ref(None)
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=frame => {
    presented.val = Some(frame)
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=48.0, height=16.0),
    ),
    target,
  )
  renderer
  .text_system()
  .register_font_data(Name("SunBrokenColor"), sun_test_broken_color_ttf())

  renderer.render([
    Clear(@core.Color::white()),
    DrawText(
      @core.TextRun::new(
        text="A",
        frame=@core.Rect::new(x=0.0, y=0.0, width=48.0, height=16.0),
        font=@core.FontSpec::new(
          families=@core.FontFamilyStack::new([Name("SunBrokenColor")]),
          size=10.0,
        ),
        color=@core.Color::black(),
        align=TextStart,
      ),
    ),
  ])

  match presented.val {
    Some(frame) => {
      let (left_red, left_green, left_blue, _) = sun_test_pixel(frame, 2, 7)
      assert_true(left_red < 20 && left_green < 20 && left_blue < 20)
      let (right_red, right_green, right_blue, _) = sun_test_pixel(frame, 7, 7)
      assert_true(right_red < 20 && right_green < 20 && right_blue < 20)
      inspect(renderer.unsupported_command_count(), content="0")
    }
    None => fail("expected Sun frame")
  }
}

///|
test "sun renderer text drawing scales nonzero 2x frame without hiding glyphs" {
  let presented = Ref(None)
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=frame => {
    presented.val = Some(frame)
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=64.0, height=32.0),
      scale_factor=2.0,
    ),
    target,
  )
  let text_system = renderer.text_system()
  text_system.register_font_data(
    Name("SunLatinOnly"),
    sun_test_ttf_for_codes([65]),
  )

  renderer.render([
    Clear(@core.Color::white()),
    DrawText(
      @core.TextRun::new(
        text="A",
        frame=@core.Rect::new(x=20.0, y=8.0, width=24.0, height=16.0),
        font=@core.FontSpec::new(
          families=@core.FontFamilyStack::new([Name("SunLatinOnly")]),
          size=10.0,
        ),
        color=@core.Color::black(),
        align=TextStart,
      ),
    ),
  ])

  match presented.val {
    Some(frame) => {
      inspect(frame.width(), content="128")
      inspect(frame.height(), content="64")
      assert_true(
        sun_text_test_region_has_dark_pixel(
          frame,
          @core.Rect::new(x=40.0, y=32.0, width=24.0, height=16.0),
        ),
      )
      assert_false(
        sun_text_test_region_has_dark_pixel(
          frame,
          @core.Rect::new(x=20.0, y=10.0, width=20.0, height=10.0),
        ),
      )
      assert_false(
        sun_text_test_region_has_dark_pixel(
          frame,
          @core.Rect::new(x=88.0, y=16.0, width=32.0, height=32.0),
        ),
      )
      inspect(renderer.unsupported_command_count(), content="0")
    }
    None => fail("expected Sun frame")
  }
}

///|
test "sun renderer text system reports renderer paragraph metadata" {
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=_ => {
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=48.0, height=16.0),
    ),
    target,
  )
  let text_system = renderer.text_system()
  inspect(text_system.id(), content="sun-raster-text-system")
  text_system.register_font_data(
    Name("SunLatinOnly"),
    sun_test_ttf_for_codes([65]),
  )
  let paragraph = text_system.layout_paragraph(
    @core.TextLayoutInput::new(
      text="A",
      font=@core.FontSpec::new(
        families=@core.FontFamilyStack::new([Name("SunLatinOnly")]),
        size=10.0,
      ),
      max_width=100.0,
    ),
  )
  inspect(paragraph.metadata.text_system_id, content="sun-raster-text-system")
  assert_true(paragraph.metadata.paragraph_layout_available)
}

///|
test "sun renderer text maturity diagnostic separates geometry readiness from gaps" {
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=_ => {
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=48.0, height=16.0),
    ),
    target,
  )
  renderer.register_font_bytes("sun-diag", sun_test_ttf_for_codes([65, 0x20]))
  let diagnostic = renderer.text_maturity_diagnostic(text="A A", max_width=12.0)
  inspect(diagnostic.text_system_id(), content="sun-raster-text-system")
  assert_true(diagnostic.registered_font_count() >= 1)
  assert_true(diagnostic.paragraph_layout_ready())
  assert_true(diagnostic.line_metrics_ready())
  assert_true(diagnostic.selection_rects_ready())
  assert_true(diagnostic.hit_test_ready())
  assert_true(diagnostic.bidi_visual_order_ready())
  assert_false(diagnostic.native_paragraph_ready())
  assert_false(diagnostic.color_emoji_ready())
  assert_true(diagnostic.paragraph_line_count() >= 2)
  assert_true(diagnostic.selection_rect_count() > 0)
  assert_true(diagnostic.hit_test_inside())
  inspect(diagnostic.ready_count(), content="7")
  inspect(diagnostic.gap_count(), content="2")
  assert_true(diagnostic.summary().contains("Sun text maturity audit partial"))
  assert_true(diagnostic.summary().contains("paragraph geometry ready"))
  assert_true(
    diagnostic.summary().contains("Unicode 17 grapheme boundary contract ready"),
  )
  assert_true(
    diagnostic
    .summary()
    .contains("bidi ready; native paragraph/color emoji pending"),
  )
}

///|
test "sun renderer text selection diagnostic records wrapped geometry" {
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=_ => {
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=48.0, height=16.0),
    ),
    target,
  )
  renderer.register_font_bytes("sun-diag", sun_test_ttf_for_codes([65, 0x20]))
  let diagnostic = renderer.text_selection_geometry_diagnostic(
    text="A A",
    selection=Some(@core.TextRange::new(start=0, end=3)),
    max_width=12.0,
  )
  inspect(diagnostic.text(), content="A A")
  inspect(diagnostic.selection_range().start, content="0")
  inspect(diagnostic.selection_range().end, content="3")
  assert_true(diagnostic.selection_rect_count() >= 2)
  assert_true(diagnostic.selected_line_count() >= 2)
  assert_true(diagnostic.line_count() >= 2)
  assert_true(diagnostic.hit_test_inside())
  assert_true(diagnostic.hit_test_offset() >= 0)
  assert_true(diagnostic.hit_test_line_index() >= 0)
  assert_true(diagnostic.bidi_visual_order_ready())
  assert_false(diagnostic.visual_order_differs())
  inspect(diagnostic.visual_segment_count(), content="1")
  assert_false(diagnostic.bidi_visual_order_observed())
}

///|
test "sun renderer text selection diagnostic observes rtl visual order" {
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=_ => {
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=96.0, height=24.0),
    ),
    target,
  )
  renderer.register_font_bytes(
    "sun-bidi-diag",
    sun_test_ttf_for_codes([
      0x20, 0x31, 0x32, 0x33, 65, 66, 67, 0x05D0, 0x05D1, 0x05D2,
    ]),
  )
  let diagnostic = renderer.text_selection_geometry_diagnostic(
    text="ABC \u{05D0}\u{05D1}\u{05D2} 123",
    max_width=96.0,
  )
  assert_true(diagnostic.bidi_visual_order_ready())
  assert_true(diagnostic.visual_order_differs())
  inspect(diagnostic.visual_segment_count(), content="3")
  assert_true(diagnostic.bidi_visual_order_observed())
}

///|
test "sun renderer text visual order diagnostic records rtl metadata" {
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=_ => {
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=96.0, height=24.0),
    ),
    target,
  )
  renderer.register_font_bytes(
    "sun-visual-order",
    sun_test_ttf_for_codes([
      0x20, 0x31, 0x32, 0x33, 65, 66, 67, 0x05D0, 0x05D1, 0x05D2,
    ]),
  )

  guard renderer.text_visual_order_diagnostic(
      "ABC \u{05D0}\u{05D1}\u{05D2} 123",
      font=@core.FontSpec::new(
        families=@core.FontFamilyStack::new([Name("sun-visual-order")]),
        size=10.0,
      ),
    )
    is Some(diagnostic) else {
    fail("expected Sun visual order diagnostic")
  }
  inspect(diagnostic.logical_text(), content="ABC \u{05D0}\u{05D1}\u{05D2} 123")
  inspect(diagnostic.visual_text(), content="ABC \u{05D2}\u{05D1}\u{05D0} 123")
  assert_true(diagnostic.bidi_visual_order_ready())
  assert_true(diagnostic.visual_order_differs())
  inspect(diagnostic.logical_cluster_count(), content="11")
  inspect(diagnostic.visual_cluster_count(), content="11")
  inspect(diagnostic.segment_count(), content="3")
  inspect(diagnostic.glyph_count(), content="11")
  assert_true(diagnostic.width() > 0.0)
}

///|
fn sun_renderer_bidi_fixture_bytes() -> Bytes {
  sun_test_ttf_for_codes([
    0x20, 0x28, 0x29, 0x31, 0x32, 0x33, 0x3C, 0x3E, 0x41, 0x42, 0x43, 0x5B, 0x5D,
    0x65, 0x78, 0x7B, 0x7D, 0x0301, 0x05D0, 0x05D1, 0x05D2, 0x05D3, 0x05D4, 0x05D5,
    0x0627, 0x0645,
  ])
}

///|
fn sun_renderer_bidi_font_spec(family : String) -> @core.FontSpec {
  @core.FontSpec::new(
    families=@core.FontFamilyStack::new([Name(family)]),
    size=10.0,
  )
}

///|
test "sun renderer visual order consumes shared bidi plan across scripts, clusters, and brackets" {
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=_ => {
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=120.0, height=24.0),
    ),
    target,
  )
  renderer.register_font_bytes(
    "sun-bidi-shared",
    sun_renderer_bidi_fixture_bytes(),
  )
  let font = sun_renderer_bidi_font_spec("sun-bidi-shared")
  let texts = [
    "ABC \u{05D0}e\u{0301}\u{0627}\u{0645} 123", "\u{05D0}\u{05D1}ABC\u{05D2}\u{05D3}123\u{05D4}\u{05D5}",
    "\u{05D0}([{\u{05D1}<]})", "ABC ([x])",
  ]
  for text in texts {
    let plan = @sun_text.plan_bidi_runs(text)
    let shared_visual = @sun_text.bidi_visual_text(text, plan)
    guard renderer.text_visual_order_diagnostic(text, font~) is Some(diagnostic) else {
      fail("expected Sun visual order diagnostic for \{text}")
    }
    assert_eq(diagnostic.logical_text(), text)
    assert_eq(diagnostic.visual_text(), shared_visual)
    assert_eq(
      diagnostic.logical_cluster_count(),
      plan.get_logical_clusters().length(),
    )
    assert_eq(
      diagnostic.visual_cluster_count(),
      plan.get_visual_clusters().length(),
    )
    assert_true(diagnostic.bidi_visual_order_ready())
    for cluster in plan.get_logical_clusters() {
      assert_true(
        @sun_text.is_grapheme_boundary(text, cluster.get_source_start()),
      )
      assert_true(
        @sun_text.is_grapheme_boundary(text, cluster.get_source_end()),
      )
    }
    for cluster in plan.get_visual_clusters() {
      assert_true(
        @sun_text.is_grapheme_boundary(text, cluster.get_source_start()),
      )
      assert_true(
        @sun_text.is_grapheme_boundary(text, cluster.get_source_end()),
      )
    }
    for run in plan.get_runs() {
      assert_true(@sun_text.is_grapheme_boundary(text, run.get_start_index()))
      assert_true(@sun_text.is_grapheme_boundary(text, run.get_end_index()))
    }
    for run in plan.get_visual_runs() {
      assert_true(@sun_text.is_grapheme_boundary(text, run.get_start_index()))
      assert_true(@sun_text.is_grapheme_boundary(text, run.get_end_index()))
    }
  }
  let brackets = "\u{05D0}([{\u{05D1}<]})"
  let brackets_plan = @sun_text.plan_bidi_runs(brackets)
  assert_eq(
    @sun_text.bidi_visual_text(brackets, brackets_plan),
    "({[>\u{05D1}\u{007D}])\u{05D0}",
  )
}

///|
test "sun renderer bidi carets map mixed-direction boundaries to visual offsets" {
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=_ => {
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=160.0, height=24.0),
    ),
    target,
  )
  renderer.register_font_bytes(
    "sun-bidi-caret",
    sun_renderer_bidi_fixture_bytes(),
  )
  let text_system = renderer.text_system()
  let font = sun_renderer_bidi_font_spec("sun-bidi-caret")

  let ltr_text = "ABC\u{05D0}\u{05D1}\u{05D2}"
  let ltr_input = @core.TextLayoutInput::new(
    text=ltr_text,
    font~,
    max_width=1000.0,
  )
  let ltr_paragraph = text_system.layout_paragraph(ltr_input)
  let ltr_xs = []
  for rect in ltr_paragraph.caret_rects {
    ltr_xs.push(rect.origin.x.to_int())
  }
  let ltr_expected : Array[Int32] = [0, 10, 20, 30, 50, 40, 30]
  assert_eq(ltr_xs.length(), ltr_expected.length())
  for index in 0..<ltr_expected.length() {
    assert_eq(ltr_xs[index], ltr_expected[index])
  }
  inspect(ltr_paragraph.caret_rects[1].origin.x, content="10")

  let rtl_text = "\u{05D0}\u{05D1}ABC\u{05D2}\u{05D3}123\u{05D4}\u{05D5}"
  let rtl_input = @core.TextLayoutInput::new(
    text=rtl_text,
    font~,
    max_width=1000.0,
  )
  let rtl_paragraph = text_system.layout_paragraph(rtl_input)
  let rtl_xs = []
  for rect in rtl_paragraph.caret_rects {
    rtl_xs.push(rect.origin.x.to_int())
  }
  let rtl_expected : Array[Int32] = [
    120, 110, 100, 80, 90, 100, 60, 50, 30, 40, 50, 10, 0,
  ]
  assert_eq(rtl_xs.length(), rtl_expected.length())
  for index in 0..<rtl_expected.length() {
    assert_eq(rtl_xs[index], rtl_expected[index])
  }
}

///|
test "sun renderer consumes isolate levels and canonical bracket mirroring" {
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=_ => {
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=160.0, height=24.0),
    ),
    target,
  )
  renderer.register_font_bytes("sun-bidi-v3", sun_renderer_bidi_fixture_bytes())
  let text_system = renderer.text_system()
  let font = sun_renderer_bidi_font_spec("sun-bidi-v3")
  let isolate_text = "A\u{2067}\u{0627}\u{0645}\u{2069}B"
  let paragraph = text_system.layout_paragraph(
    @core.TextLayoutInput::new(text=isolate_text, font~, max_width=1000.0),
  )
  let xs = []
  for rect in paragraph.caret_rects {
    xs.push(rect.origin.x.to_int())
  }
  let expected_xs : Array[Int32] = [0, 10, 10, 20, 10, 30, 40]
  assert_eq(xs.length(), expected_xs.length())
  for index in 0..<expected_xs.length() {
    assert_eq(xs[index], expected_xs[index])
  }
  guard renderer.text_visual_order_diagnostic(isolate_text, font~)
    is Some(diagnostic) else {
    fail("expected isolate visual order diagnostic")
  }
  assert_eq(diagnostic.logical_text(), "A\u{0627}\u{0645}B")
  assert_eq(diagnostic.visual_text(), "A\u{0645}\u{0627}B")
  assert_eq(diagnostic.logical_cluster_count(), 4)
  assert_eq(diagnostic.visual_cluster_count(), 4)
  assert_eq(diagnostic.glyph_count(), 4)
  assert_true(diagnostic.bidi_visual_order_ready())
  assert_true(diagnostic.visual_order_differs())

  let ornate_text = "\u{05D0}\u{2045}\u{05D1}\u{2046}"
  guard renderer.text_visual_order_diagnostic(ornate_text, font~)
    is Some(ornate) else {
    fail("expected ornate bracket visual order diagnostic")
  }
  assert_eq(ornate.logical_text(), "\u{05D0}\u{2045}\u{05D1}\u{2046}")
  assert_eq(ornate.visual_text(), "\u{2045}\u{05D1}\u{2046}\u{05D0}")
  assert_eq(ornate.logical_cluster_count(), 4)
  assert_eq(ornate.visual_cluster_count(), 4)
  assert_true(ornate.visual_order_differs())
}

///|
test "sun renderer text selection diagnostic defaults to wrapped line range" {
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=_ => {
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=48.0, height=16.0),
    ),
    target,
  )
  renderer.register_font_bytes("sun-diag", sun_test_ttf_for_codes([65, 0x20]))
  let diagnostic = renderer.text_selection_geometry_diagnostic(
    text="A A",
    max_width=12.0,
  )
  inspect(diagnostic.selection_range().start, content="0")
  inspect(diagnostic.selection_range().end, content="3")
  assert_true(diagnostic.selected_line_count() >= 2)
  assert_true(diagnostic.selection_rect_count() >= 2)
}

///|
test "sun renderer text selection diagnostic normalizes grapheme range" {
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=_ => {
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=48.0, height=16.0),
    ),
    target,
  )
  renderer.register_font_bytes(
    "sun-combining",
    sun_test_ttf_for_codes([65, 0x65, 0x0301, 66]),
  )
  let diagnostic = renderer.text_selection_geometry_diagnostic(
    text="Ae\u{0301}B",
    selection=Some(@core.TextRange::new(start=2, end=3)),
    max_width=96.0,
  )
  inspect(diagnostic.selection_range().start, content="1")
  inspect(diagnostic.selection_range().end, content="3")
  assert_true(diagnostic.selection_rect_count() >= 1)
  inspect(diagnostic.visual_segment_count(), content="3")
  assert_false(diagnostic.bidi_visual_order_observed())
}

///|
test "sun renderer emoji fallback diagnostic reports registered font fallback without color proof" {
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=_ => {
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=48.0, height=16.0),
    ),
    target,
  )
  let text_system = renderer.text_system()
  text_system.register_font_data(
    Name("SunLatinOnly"),
    sun_test_ttf_for_codes([65]),
  )
  text_system.register_font_data(Emoji, sun_test_ttf_for_codes([0x1F600]))
  let diagnostic = renderer.emoji_font_fallback_diagnostic(
    text=sun_test_string_from_codepoints([65, 0x1F600]),
    font=@core.FontSpec::new(
      families=@core.FontFamilyStack::new([Name("SunLatinOnly")]),
      size=10.0,
    ),
  )
  inspect(diagnostic.text_system_id(), content="sun-raster-text-system")
  inspect(diagnostic.requested_font_family(), content="SunLatinOnly")
  inspect(diagnostic.font_source(), content="sun-registered-font-chain")
  inspect(diagnostic.shaper(), content="font-fallback-plan")
  assert_true(diagnostic.resolved_fallback_face_index() > 0)
  inspect(
    diagnostic.resolved_font_name(),
    content="sun-registered-face-\{diagnostic.resolved_fallback_face_index()}",
  )
  inspect(diagnostic.fallback_language_tags().length(), content="2")
  inspect(diagnostic.fallback_language_tags()[0], content="und-Zsye")
  inspect(diagnostic.fallback_language_tags()[1], content="en")
  inspect(diagnostic.fallback_script_tag(), content="und-Zsye")
  inspect(diagnostic.fallback_language_tag_count(), content="2")
  inspect(diagnostic.fallback_request_language_count(), content="2")
  assert_true(diagnostic.registered_font_count() >= 2)
  assert_true(diagnostic.resolved_face_count() >= 2)
  assert_true(diagnostic.span_count() >= 2)
  assert_true(diagnostic.fallback_span_count() >= 1)
  inspect(diagnostic.missing_char_count(), content="0")
  inspect(diagnostic.covered_char_count(), content="2")
  assert_true(diagnostic.emoji_hint())
  assert_true(diagnostic.emoji_fallback_attempted())
  assert_true(diagnostic.fallback_request_ready())
  assert_true(diagnostic.registered_font_fallback_ready())
  assert_true(diagnostic.missing_glyph_recovery_ready())
  assert_false(diagnostic.deterministic_color_emoji_ready())
  inspect(diagnostic.glyph_format(), content="coverage-mask")
  assert_true(diagnostic.glyph_key().contains("sun-registered-font-chain"))
  assert_true(diagnostic.glyph_key().contains("sun-raster-text-system"))
  assert_true(diagnostic.glyph_key().contains("font-fallback-plan"))
  assert_true(
    diagnostic
    .glyph_key()
    .contains("resolved-face=\{diagnostic.resolved_fallback_face_index()}"),
  )
  assert_true(diagnostic.glyph_key().contains("script=und-Zsye"))
  assert_true(diagnostic.glyph_key().contains("langs=2"))
  assert_true(diagnostic.glyph_key().contains("lang-tags=und-Zsye+en"))
  assert_true(diagnostic.glyph_key().contains("format=coverage-mask"))
  inspect(diagnostic.glyph_count(), content="2")
  inspect(diagnostic.cluster_count(), content="2")
  assert_true(diagnostic.glyph_width() > 0)
  assert_true(diagnostic.glyph_height() > 0)
  inspect(diagnostic.resolved_missing_glyph_count(), content="0")
  inspect(diagnostic.fallback_character(), content="128512")
  assert_true(diagnostic.summary().contains("registered-font fallback ready"))
  assert_true(diagnostic.summary().contains("color emoji pending"))
}

///|
test "sun renderer emoji fallback diagnostic reports deterministic COLR path" {
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=_ => {
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=48.0, height=16.0),
    ),
    target,
  )
  let text_system = renderer.text_system()
  text_system.register_font_data(
    Name("SunColorEmoji"),
    sun_test_color_ttf_for_codepoint(0x1F600, 255),
  )
  let diagnostic = renderer.emoji_font_fallback_diagnostic(
    text=sun_test_string_from_codepoints([0x1F600]),
    font=@core.FontSpec::new(
      families=@core.FontFamilyStack::new([Name("SunColorEmoji")]),
      size=10.0,
    ),
  )
  inspect(diagnostic.resolved_fallback_face_index(), content="0")
  inspect(diagnostic.missing_char_count(), content="0")
  assert_true(diagnostic.deterministic_color_emoji_ready())
  inspect(diagnostic.glyph_format(), content="colr-cpal-color-mask")
  assert_true(diagnostic.glyph_key().contains("format=colr-cpal-color-mask"))
  assert_true(diagnostic.summary().contains("color emoji ready"))
}

///|
test "sun renderer text maturity diagnostic observes a registered COLR face" {
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=_ => {
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=48.0, height=16.0),
    ),
    target,
  )
  renderer.register_font_bytes("SunColor", sun_test_color_ttf(255))
  let diagnostic = renderer.text_maturity_diagnostic(text="A A", max_width=12.0)
  assert_true(diagnostic.color_emoji_ready())
  inspect(diagnostic.gap_count(), content="1")
}

///|
test "sun renderer fallback diagnostic prefers non ascii representative script metadata" {
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=_ => {
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=48.0, height=16.0),
    ),
    target,
  )
  let text_system = renderer.text_system()
  text_system.register_font_data(
    Name("SunLatinOnly"),
    sun_test_ttf_for_codes([65]),
  )
  text_system.register_font_data(
    Name("SunCjk"),
    sun_test_ttf_for_codes([0x4F60]),
  )
  let diagnostic = renderer.emoji_font_fallback_diagnostic(
    text=sun_test_string_from_codepoints([65, 0x4F60, 66]),
    font=@core.FontSpec::new(
      families=@core.FontFamilyStack::new([Name("SunLatinOnly")]),
      size=10.0,
    ),
  )
  assert_false(diagnostic.emoji_hint())
  assert_true(diagnostic.fallback_request_ready())
  assert_true(diagnostic.resolved_fallback_face_index() > 0)
  inspect(diagnostic.fallback_character(), content="20320")
  inspect(diagnostic.fallback_language_tags().length(), content="2")
  inspect(diagnostic.fallback_language_tags()[0], content="zh-Hans")
  inspect(diagnostic.fallback_language_tags()[1], content="en")
  inspect(diagnostic.fallback_script_tag(), content="zh-Hans")
  assert_true(diagnostic.glyph_key().contains("script=zh-Hans"))
  assert_true(diagnostic.glyph_key().contains("lang-tags=zh-Hans+en"))
}

///|
test "sun renderer text system wraps measured text to max width" {
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=_ => {
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=24.0, height=32.0),
    ),
    target,
  )
  let text_system = renderer.text_system()
  text_system.register_font_data(
    Name("SunLatinSpace"),
    sun_test_ttf_for_codes([65, 0x20]),
  )

  let result = text_system.measure_text(
    @core.TextLayoutInput::new(
      text="A A",
      font=@core.FontSpec::new(
        families=@core.FontFamilyStack::new([Name("SunLatinSpace")]),
        size=10.0,
      ),
      max_width=12.0,
    ),
  )

  inspect(result.size.width, content="12")
  inspect(result.size.height, content="24")
  inspect(result.baseline, content="10")
  inspect(result.caret_positions.length(), content="4")
  assert_true(result.caret_positions[1] > 0.0)
  inspect(result.caret_positions[2], content="0")
  assert_true(result.caret_positions[3] > 0.0)
}

///|
test "sun renderer draws wrapped fallback text on later visual lines" {
  let presented = Ref(None)
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=frame => {
    presented.val = Some(frame)
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=12.0, height=30.0),
    ),
    target,
  )
  let text_system = renderer.text_system()
  text_system.register_font_data(
    Name("SunLatinSpace"),
    sun_test_ttf_for_codes([65, 0x20]),
  )

  renderer.render([
    Clear(@core.Color::white()),
    DrawText(
      @core.TextRun::new(
        text="A A",
        frame=@core.Rect::new(x=0.0, y=0.0, width=12.0, height=30.0),
        font=@core.FontSpec::new(
          families=@core.FontFamilyStack::new([Name("SunLatinSpace")]),
          size=10.0,
        ),
        color=@core.Color::black(),
        align=TextStart,
      ),
    ),
  ])

  match presented.val {
    Some(frame) => {
      assert_true(sun_test_dark_pixel_count(frame, row_start=0, row_end=14) > 0)
      assert_true(
        sun_test_dark_pixel_count(frame, row_start=14, row_end=30) > 0,
      )
      inspect(renderer.unsupported_command_count(), content="0")
    }
    None => fail("expected Sun frame")
  }
}

///|
fn sun_renderer_text_temp_path(filename : String) -> String {
  let dir = match @env.get_env_var("TMPDIR") {
    Some(value) => value
    None =>
      match @env.get_env_var("TEMP") {
        Some(value) => value
        None =>
          match @env.get_env_var("TMP") {
            Some(value) => value
            None => "/tmp"
          }
      }
  }
  if dir.has_suffix("/") || dir.has_suffix("\\") {
    dir + filename
  } else {
    dir + "/" + filename
  }
}

///|
priv struct SunTestGlyph {
  codepoint : Int32
  advance : Int32
  bytes : Array[Byte]
}

///|
priv struct SunTestPoint {
  x : Int32
  y : Int32
  on_curve : Bool
}

///|
priv struct SunTestContour {
  points : Array[SunTestPoint]
}

///|
priv struct SunTestOutline {
  contours : Array[SunTestContour]
  xmin : Int32
  ymin : Int32
  xmax : Int32
  ymax : Int32
}

///|
fn sun_test_ttf_for_codes(codepoints : Array[Int32]) -> Bytes {
  let glyphs = []
  for codepoint in codepoints {
    glyphs.push(sun_test_glyph_for_codepoint(codepoint))
  }
  sun_test_ttf_with_glyphs(glyphs)
}

///|
fn sun_test_ttf_with_glyphs(glyphs : Array[SunTestGlyph]) -> Bytes {
  sun_test_ttf_with_tables(
    [b"cmap", b"glyf", b"head", b"hhea", b"hmtx", b"loca", b"maxp"],
    [
      sun_test_cmap_table(glyphs),
      sun_test_glyf_table(glyphs),
      sun_test_head_table(),
      sun_test_hhea_table(glyphs),
      sun_test_hmtx_table(glyphs),
      sun_test_loca_table(glyphs),
      sun_test_maxp_table(glyphs),
    ],
  )
}

///|
fn sun_test_ttf_with_tables(
  tags : Array[Bytes],
  tables : Array[Array[Byte]],
) -> Bytes {
  let offsets = []
  let mut current = 12 + tags.length() * 16
  for table in tables {
    offsets.push(current)
    current = sun_test_align4(current + table.length())
  }

  let out : Array[Byte] = []
  sun_test_append_u32(out, 0x00010000)
  sun_test_append_u16(out, tags.length())
  sun_test_append_u16(out, 0)
  sun_test_append_u16(out, 0)
  sun_test_append_u16(out, 0)

  for i in 0..<tags.length() {
    sun_test_append_bytes(out, tags[i])
    sun_test_append_u32(out, 0)
    sun_test_append_u32(out, offsets[i])
    sun_test_append_u32(out, tables[i].length())
  }

  for i in 0..<tables.length() {
    while out.length() < offsets[i] {
      sun_test_append_byte(out, 0)
    }
    sun_test_append_array(out, tables[i])
    sun_test_pad4(out)
  }

  Bytes::from_array(out)
}

///|
priv struct SunTestColor {
  red : Int32
  green : Int32
  blue : Int32
  alpha : Int32
}

///|
fn sun_test_colr_v0(
  base_glyph : Int32,
  layer_glyphs : Array[Int32],
  palette_indices : Array[Int32],
) -> Array[Byte] {
  let out : Array[Byte] = []
  sun_test_append_u16(out, 0)
  sun_test_append_u16(out, 1)
  sun_test_append_u32(out, 14)
  sun_test_append_u32(out, 20)
  sun_test_append_u16(out, layer_glyphs.length())
  sun_test_append_u16(out, base_glyph)
  sun_test_append_u16(out, 0)
  sun_test_append_u16(out, layer_glyphs.length())
  for index in 0..<layer_glyphs.length() {
    sun_test_append_u16(out, layer_glyphs[index])
    sun_test_append_u16(out, palette_indices[index])
  }
  out
}

///|
fn sun_test_cpal_v1(colors : Array[SunTestColor]) -> Array[Byte] {
  let out : Array[Byte] = []
  let first_color_offset = 12 + 2 + 12
  sun_test_append_u16(out, 1)
  sun_test_append_u16(out, colors.length())
  sun_test_append_u16(out, 1)
  sun_test_append_u16(out, colors.length())
  sun_test_append_u32(out, first_color_offset)
  sun_test_append_u16(out, 0)
  sun_test_append_u32(out, 0)
  sun_test_append_u32(out, 0)
  sun_test_append_u32(out, 0)
  for color in colors {
    sun_test_append_byte(out, color.blue)
    sun_test_append_byte(out, color.green)
    sun_test_append_byte(out, color.red)
    sun_test_append_byte(out, color.alpha)
  }
  out
}

///|
fn sun_test_ttf_with_color_tables(
  glyphs : Array[SunTestGlyph],
  colr : Array[Byte],
  cpal : Array[Byte],
) -> Bytes {
  sun_test_ttf_with_tables(
    [
      b"cmap", b"COLR", b"CPAL", b"glyf", b"head", b"hhea", b"hmtx", b"loca", b"maxp",
    ],
    [
      sun_test_cmap_table(glyphs),
      colr,
      cpal,
      sun_test_glyf_table(glyphs),
      sun_test_head_table(),
      sun_test_hhea_table(glyphs),
      sun_test_hmtx_table(glyphs),
      sun_test_loca_table(glyphs),
      sun_test_maxp_table(glyphs),
    ],
  )
}

///|
fn sun_test_glyph_for_codepoint(codepoint : Int32) -> SunTestGlyph {
  let bytes = if codepoint is 0x20 { [] } else { sun_test_box_glyph() }
  { codepoint, advance: if codepoint is 0x20 { 5 } else { 10 }, bytes, }
}

///|
fn sun_test_head_table() -> Array[Byte] {
  let out : Array[Byte] = []
  sun_test_append_u32(out, 0x00010000)
  sun_test_append_u32(out, 0)
  sun_test_append_u32(out, 0)
  sun_test_append_u32(out, 0x5F0F3CF5)
  sun_test_append_u16(out, 0)
  sun_test_append_u16(out, 10)
  sun_test_append_zeroes(out, 16)
  sun_test_append_i16(out, 0)
  sun_test_append_i16(out, 0)
  sun_test_append_i16(out, 10)
  sun_test_append_i16(out, 10)
  sun_test_append_u16(out, 0)
  sun_test_append_u16(out, 0)
  sun_test_append_i16(out, 2)
  sun_test_append_i16(out, 0)
  sun_test_append_i16(out, 0)
  out
}

///|
fn sun_test_hhea_table(glyphs : Array[SunTestGlyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  sun_test_append_u32(out, 0x00010000)
  sun_test_append_i16(out, 10)
  sun_test_append_i16(out, 0)
  sun_test_append_i16(out, 0)
  sun_test_append_u16(out, 10)
  sun_test_append_i16(out, 0)
  sun_test_append_i16(out, 0)
  sun_test_append_i16(out, 10)
  sun_test_append_i16(out, 1)
  sun_test_append_i16(out, 0)
  sun_test_append_i16(out, 0)
  sun_test_append_zeroes(out, 8)
  sun_test_append_i16(out, 0)
  sun_test_append_u16(out, glyphs.length() + 1)
  out
}

///|
fn sun_test_hmtx_table(glyphs : Array[SunTestGlyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  sun_test_append_u16(out, 0)
  sun_test_append_i16(out, 0)
  for glyph in glyphs {
    sun_test_append_u16(out, glyph.advance)
    sun_test_append_i16(out, 0)
  }
  out
}

///|
fn sun_test_maxp_table(glyphs : Array[SunTestGlyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  sun_test_append_u32(out, 0x00010000)
  sun_test_append_u16(out, glyphs.length() + 1)
  out
}

///|
fn sun_test_loca_table(glyphs : Array[SunTestGlyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  sun_test_append_u16(out, 0)
  let mut offset = 0
  for glyph in glyphs {
    sun_test_append_u16(out, offset / 2)
    offset = sun_test_align2(offset + glyph.bytes.length())
  }
  sun_test_append_u16(out, offset / 2)
  out
}

///|
fn sun_test_glyf_table(glyphs : Array[SunTestGlyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  for glyph in glyphs {
    sun_test_append_array(out, glyph.bytes)
    while out.length() % 2 != 0 {
      sun_test_append_byte(out, 0)
    }
  }
  out
}

///|
fn sun_test_box_glyph() -> Array[Byte] {
  sun_test_box_glyph_rect(0, 0, 10, 10)
}

///|
fn sun_test_box_glyph_rect(
  xmin : Int32,
  ymin : Int32,
  xmax : Int32,
  ymax : Int32,
) -> Array[Byte] {
  sun_test_simple_glyph({
    contours: [
      {
        points: [
          { x: xmin, y: ymax, on_curve: true, },
          { x: xmax, y: ymax, on_curve: true, },
          { x: xmax, y: ymin, on_curve: true, },
          { x: xmin, y: ymin, on_curve: true, },
        ],
      },
    ],
    xmin,
    ymin,
    xmax,
    ymax,
  })
}

///|
/// A two-layer COLR v0 fixture: layer glyphs paint the left and right halves
/// of one em. The base glyph itself has no outline, so any monochrome ink is a
/// fallback bug rather than the intended color path.
fn sun_test_color_ttf(second_alpha : Int32) -> Bytes {
  sun_test_color_ttf_for_codepoint(65, second_alpha)
}

///|
fn sun_test_color_ttf_for_codepoint(
  codepoint : Int32,
  second_alpha : Int32,
) -> Bytes {
  let glyphs = [
    { codepoint, advance: 10, bytes: [], },
    {
      codepoint: 0xE000,
      advance: 0,
      bytes: sun_test_box_glyph_rect(0, 0, 5, 10),
    },
    {
      codepoint: 0xE001,
      advance: 0,
      bytes: sun_test_box_glyph_rect(5, 0, 10, 10),
    },
  ]
  let colr = sun_test_colr_v0(1, [2, 3], [0, 1])
  let cpal = sun_test_cpal_v1([
    { red: 255, green: 0, blue: 0, alpha: 255, },
    { red: 0, green: 255, blue: 0, alpha: second_alpha, },
  ])
  sun_test_ttf_with_color_tables(glyphs, colr, cpal)
}

///|
/// Same two-layer fixture but with an unsupported COLR version and a visible
/// monochrome base outline. This proves malformed color tables fall back to
/// the ordinary coverage-mask path instead of aborting or painting layers.
fn sun_test_broken_color_ttf() -> Bytes {
  let glyphs = [
    { codepoint: 65, advance: 10, bytes: sun_test_box_glyph(), },
    {
      codepoint: 0xE000,
      advance: 0,
      bytes: sun_test_box_glyph_rect(0, 0, 5, 10),
    },
    {
      codepoint: 0xE001,
      advance: 0,
      bytes: sun_test_box_glyph_rect(5, 0, 10, 10),
    },
  ]
  let colr = sun_test_colr_v0(1, [2, 3], [0, 1])
  colr[1] = b"\x01"[0]
  let cpal = sun_test_cpal_v1([
    { red: 255, green: 0, blue: 0, alpha: 255, },
    { red: 0, green: 255, blue: 0, alpha: 255, },
  ])
  sun_test_ttf_with_color_tables(glyphs, colr, cpal)
}

///|
fn sun_test_simple_glyph(glyph : SunTestOutline) -> Array[Byte] {
  let out : Array[Byte] = []
  sun_test_append_i16(out, glyph.contours.length())
  sun_test_append_i16(out, glyph.xmin)
  sun_test_append_i16(out, glyph.ymin)
  sun_test_append_i16(out, glyph.xmax)
  sun_test_append_i16(out, glyph.ymax)

  let points : Array[SunTestPoint] = []
  let mut end_point = -1
  for contour in glyph.contours {
    for point in contour.points {
      points.push(point)
      end_point = end_point + 1
    }
    sun_test_append_u16(out, end_point)
  }
  sun_test_append_u16(out, 0)

  let flags : Array[Int32] = []
  let x_bytes : Array[Byte] = []
  let y_bytes : Array[Byte] = []
  let mut prev_x = 0
  let mut prev_y = 0
  for point in points {
    let dx = point.x - prev_x
    let dy = point.y - prev_y
    let mut flag = if point.on_curve { 0x01 } else { 0 }
    flag = flag.lor(sun_test_encode_x_delta(dx, x_bytes))
    flag = flag.lor(sun_test_encode_y_delta(dy, y_bytes))
    flags.push(flag)
    prev_x = point.x
    prev_y = point.y
  }

  for flag in flags {
    sun_test_append_byte(out, flag)
  }
  sun_test_append_array(out, x_bytes)
  sun_test_append_array(out, y_bytes)
  while out.length() % 2 != 0 {
    sun_test_append_byte(out, 0)
  }
  out
}

///|
fn sun_test_encode_x_delta(delta : Int32, out : Array[Byte]) -> Int32 {
  if delta == 0 {
    0x10
  } else if delta.abs() <= 255 {
    sun_test_append_byte(out, delta.abs())
    if delta > 0 {
      0x12
    } else {
      0x02
    }
  } else {
    sun_test_append_i16(out, delta)
    0
  }
}

///|
fn sun_test_encode_y_delta(delta : Int32, out : Array[Byte]) -> Int32 {
  if delta == 0 {
    0x20
  } else if delta.abs() <= 255 {
    sun_test_append_byte(out, delta.abs())
    if delta > 0 {
      0x24
    } else {
      0x04
    }
  } else {
    sun_test_append_i16(out, delta)
    0
  }
}

///|
fn sun_test_cmap_table(glyphs : Array[SunTestGlyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  sun_test_append_u16(out, 0)
  sun_test_append_u16(out, 1)
  sun_test_append_u16(out, 3)
  sun_test_append_u16(out, 10)
  sun_test_append_u32(out, 12)
  sun_test_append_u16(out, 12)
  sun_test_append_u16(out, 0)
  sun_test_append_u32(out, 16 + glyphs.length() * 12)
  sun_test_append_u32(out, 0)
  sun_test_append_u32(out, glyphs.length())
  for i in 0..<glyphs.length() {
    sun_test_append_u32(out, glyphs[i].codepoint)
    sun_test_append_u32(out, glyphs[i].codepoint)
    sun_test_append_u32(out, i + 1)
  }
  out
}

///|
fn sun_test_append_u16(out : Array[Byte], value : Int32) -> Unit {
  sun_test_append_byte(out, value >> 8)
  sun_test_append_byte(out, value)
}

///|
fn sun_test_append_i16(out : Array[Byte], value : Int32) -> Unit {
  let unsigned = if value < 0 { value + 65536 } else { value }
  sun_test_append_u16(out, unsigned)
}

///|
fn sun_test_append_u32(out : Array[Byte], value : Int32) -> Unit {
  sun_test_append_byte(out, value >> 24)
  sun_test_append_byte(out, value >> 16)
  sun_test_append_byte(out, value >> 8)
  sun_test_append_byte(out, value)
}

///|
fn sun_test_append_byte(out : Array[Byte], value : Int32) -> Unit {
  out.push(value.land(0xFF).to_byte())
}

///|
fn sun_test_append_bytes(out : Array[Byte], bytes : Bytes) -> Unit {
  for i in 0..<bytes.length() {
    out.push(bytes[i])
  }
}

///|
fn sun_test_append_array(out : Array[Byte], bytes : Array[Byte]) -> Unit {
  for byte in bytes {
    out.push(byte)
  }
}

///|
fn sun_test_append_zeroes(out : Array[Byte], count : Int32) -> Unit {
  for _ in 0..<count {
    sun_test_append_byte(out, 0)
  }
}

///|
fn sun_test_pad4(out : Array[Byte]) -> Unit {
  while out.length() % 4 != 0 {
    sun_test_append_byte(out, 0)
  }
}

///|
fn sun_test_align4(value : Int32) -> Int32 {
  if value % 4 == 0 {
    value
  } else {
    value + 4 - value % 4
  }
}

///|
fn sun_test_align2(value : Int32) -> Int32 {
  if value % 2 == 0 {
    value
  } else {
    value + 1
  }
}

///|
fn sun_test_string_from_codepoints(codepoints : Array[Int32]) -> String {
  let out = StringBuilder(capacity=codepoints.length())
  for codepoint in codepoints {
    out.write_char(codepoint.unsafe_to_char())
  }
  out.to_string()
}

///|
fn sun_test_dark_pixel_count(
  frame : @moui_sun_renderer.SunPixelFrame,
  row_start~ : Int32,
  row_end~ : Int32,
) -> Int32 {
  let start = row_start.max(0).min(frame.height())
  let end = row_end.max(start).min(frame.height())
  let mut count = 0
  for row in start..<end {
    for column in 0..<frame.width() {
      let offset = (row * frame.width() + column) * 4
      let red = frame.pixels()[offset].to_int()
      let green = frame.pixels()[offset + 1].to_int()
      let blue = frame.pixels()[offset + 2].to_int()
      if red < 220 && green < 220 && blue < 220 {
        count += 1
      }
    }
  }
  count
}

///|
fn sun_test_pixel(
  frame : @moui_sun_renderer.SunPixelFrame,
  x : Int32,
  y : Int32,
) -> (Int32, Int32, Int32, Int32) {
  let offset = (y * frame.width() + x) * 4
  (
    frame.pixels()[offset].to_int(),
    frame.pixels()[offset + 1].to_int(),
    frame.pixels()[offset + 2].to_int(),
    frame.pixels()[offset + 3].to_int(),
  )
}

///|
fn sun_text_test_region_has_dark_pixel(
  frame : @moui_sun_renderer.SunPixelFrame,
  rect : @core.Rect,
) -> Bool {
  let start_x = rect.origin.x.floor().max(0.0).to_int()
  let start_y = rect.origin.y.floor().max(0.0).to_int()
  let end_x = (rect.origin.x + rect.size.width)
    .ceil()
    .min(frame.width().to_double())
    .to_int()
  let end_y = (rect.origin.y + rect.size.height)
    .ceil()
    .min(frame.height().to_double())
    .to_int()
  for row in start_y..<end_y {
    for column in start_x..<end_x {
      let offset = (row * frame.width() + column) * 4
      let red = frame.pixels()[offset].to_int()
      let green = frame.pixels()[offset + 1].to_int()
      let blue = frame.pixels()[offset + 2].to_int()
      if red < 220 && green < 220 && blue < 220 {
        return true
      }
    }
  }
  false
}
