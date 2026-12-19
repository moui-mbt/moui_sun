///|
fn v2_renderer_without_frame(
  width : Double,
  height : Double,
) -> @sun_renderer.SunRasterRenderer raise {
  @sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(size=@core.Size::new(width~, height~)),
    @sun_renderer.SunPresentTarget::new(description="tests/text_v2", present=_ => {
      true
    }),
  )
}

///|
fn v2_render_text_frames(
  family : String,
  bytes : Bytes,
  text : String,
  frame_width : Double,
  passes : Int32,
) -> (Array[@sun_renderer.SunPixelFrame], Int32) raise {
  let frames : Array[@sun_renderer.SunPixelFrame] = []
  let renderer = @sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=48.0, height=16.0),
    ),
    @sun_renderer.SunPresentTarget::new(description="tests/text_v2", present=frame => {
      frames.push(frame.snapshot())
      true
    }),
  )
  renderer.register_font_bytes(family, bytes)
  let commands : Array[@core.DrawCommand] = [
    @core.DrawCommand::Clear(@core.Color::white()),
    @core.DrawCommand::DrawText(
      @core.TextRun::new(
        text~,
        frame=@core.Rect::new(x=0.0, y=0.0, width=frame_width, height=16.0),
        font=v2_font_spec(family),
        color=@core.Color::black(),
        align=@core.TextAlign::TextStart,
      ),
    ),
  ]
  for _pass in 0..<passes {
    renderer.render(commands)
  }
  (frames, renderer.unsupported_command_count())
}

///|
fn v2_caret_xs(
  renderer : @sun_renderer.SunRasterRenderer,
  family : String,
  text : String,
) -> Array[Int32] {
  let paragraph = renderer
    .text_system()
    .layout_paragraph(
      @core.TextLayoutInput::new(
        text~,
        font=v2_font_spec(family),
        max_width=1000.0,
      ),
    )
  let xs = []
  for rect in paragraph.caret_rects {
    xs.push(rect.origin.x.to_int())
  }
  xs
}

///|
fn v2_palette_color_text(color : @sun_text.FontPaletteColor) -> String {
  v2_channel_text(color.get_red()) +
  "," +
  v2_channel_text(color.get_green()) +
  "," +
  v2_channel_text(color.get_blue()) +
  "," +
  v2_channel_text(color.get_alpha())
}

///|
fn v2_pixel_text(
  frame : @sun_renderer.SunPixelFrame,
  x : Int32,
  y : Int32,
) -> String {
  let (red, green, blue, alpha) = v2_pixel(frame, x, y)
  red.to_string() +
  "," +
  green.to_string() +
  "," +
  blue.to_string() +
  "," +
  alpha.to_string()
}

///|
fn v2_add_bidi_visual_cases(cases : Array[TextV2Case]) -> Unit {
  let rtl_text = v2_string_from_codepoints([
    0x05D0, 0x05D1, 0x41, 0x42, 0x43, 0x05D2, 0x05D3, 0x31, 0x32, 0x33, 0x05D4, 0x05D5,
  ])
  let rtl_expected = v2_string_from_codepoints([
    0x05D5, 0x05D4, 0x31, 0x32, 0x33, 0x05D3, 0x05D2, 0x41, 0x42, 0x43, 0x05D1, 0x05D0,
  ])
  let rtl_plan = @sun_text.plan_bidi_runs(rtl_text)
  let rtl_visual = @sun_text.bidi_visual_text(rtl_text, rtl_plan)
  let rtl_ok = rtl_visual == rtl_expected &&
    rtl_plan.get_base_direction() == @sun_text.TextDirection::right_to_left() &&
    rtl_plan.run_count() == 5 &&
    rtl_plan.visual_order_differs()
  v2_add_case(
    cases,
    "bidi.rtl_base.multiple_runs",
    "bidi",
    rtl_text,
    "RTL base reverses Hebrew runs by grapheme cluster while keeping Latin and digits LTR",
    "base=" +
    v2_direction_text(rtl_plan.get_base_direction()) +
    " runs=" +
    rtl_plan.run_count().to_string() +
    " differs=" +
    v2_bool_text(rtl_plan.visual_order_differs()) +
    " visual=" +
    rtl_visual,
    rtl_ok,
  )

  let mixed_text = "ABC \u{05D0}e\u{0301}\u{0627}\u{0645} 123"
  let mixed_expected = "ABC \u{05D0}e\u{0301}\u{0645}\u{0627} 123"
  let mixed_plan = @sun_text.plan_bidi_runs(mixed_text)
  let mixed_visual = @sun_text.bidi_visual_text(mixed_text, mixed_plan)
  let mixed_ok = mixed_visual == mixed_expected &&
    mixed_plan.get_base_direction() == @sun_text.TextDirection::left_to_right() &&
    mixed_plan.get_logical_clusters().length() ==
    mixed_plan.get_visual_clusters().length()
  v2_add_case(
    cases,
    "bidi.mixed_script.grapheme_clusters",
    "bidi",
    mixed_text,
    "mixed-script Arabic reverses by grapheme cluster while combining acute stays attached",
    "base=" +
    v2_direction_text(mixed_plan.get_base_direction()) +
    " clusters=" +
    mixed_plan.get_visual_clusters().length().to_string() +
    " visual=" +
    mixed_visual,
    mixed_ok,
  )

  let brackets_text = "\u{05D0}([{\u{05D1}<]})"
  let brackets_expected = "({[>\u{05D1}\u{007D}])\u{05D0}"
  let brackets_plan = @sun_text.plan_bidi_runs(brackets_text)
  let brackets_visual = @sun_text.bidi_visual_text(brackets_text, brackets_plan)
  let ltr_text = "ABC ([x])"
  let ltr_plan = @sun_text.plan_bidi_runs(ltr_text)
  let ltr_visual = @sun_text.bidi_visual_text(ltr_text, ltr_plan)
  let brackets_ok = brackets_visual == brackets_expected &&
    ltr_visual == ltr_text
  v2_add_case(
    cases,
    "bidi.brackets.display_mirroring",
    "bidi",
    brackets_text + " | " + ltr_text,
    "RTL paired ASCII brackets mirror in visual text and LTR brackets stay unchanged",
    "rtl=" + brackets_visual + " ltr=" + ltr_visual,
    brackets_ok,
  )
}

///|
fn v2_plan_integrity(text : String) -> (Bool, Bool, Bool, Int32, Int32, Int32) {
  let plan = @sun_text.plan_bidi_runs(text)
  let logical = plan.get_logical_clusters()
  let visual = plan.get_visual_clusters()
  let runs = plan.get_runs()
  let visual_runs = plan.get_visual_runs()
  let mut boundaries_ok = true
  for cluster in logical {
    if !@sun_text.is_grapheme_boundary(text, cluster.get_source_start()) ||
      !@sun_text.is_grapheme_boundary(text, cluster.get_source_end()) {
      boundaries_ok = false
    }
  }
  for cluster in visual {
    if !@sun_text.is_grapheme_boundary(text, cluster.get_source_start()) ||
      !@sun_text.is_grapheme_boundary(text, cluster.get_source_end()) {
      boundaries_ok = false
    }
  }
  for run in runs {
    if !@sun_text.is_grapheme_boundary(text, run.get_start_index()) ||
      !@sun_text.is_grapheme_boundary(text, run.get_end_index()) {
      boundaries_ok = false
    }
  }
  for run in visual_runs {
    if !@sun_text.is_grapheme_boundary(text, run.get_start_index()) ||
      !@sun_text.is_grapheme_boundary(text, run.get_end_index()) {
      boundaries_ok = false
    }
  }
  let mut mapping_ok = logical.length() == visual.length() &&
    runs.length() == visual_runs.length()
  for cluster in logical {
    let visual_index = plan.visual_index_for_source(cluster.get_source_start())
    match plan.source_range_for_visual_index(visual_index) {
      Some(visual_cluster) =>
        if visual_cluster.get_source_start() != cluster.get_source_start() ||
          visual_cluster.get_source_end() != cluster.get_source_end() ||
          visual_cluster.get_visual_index() != visual_index {
          mapping_ok = false
        }
      None => mapping_ok = false
    }
  }
  (
    boundaries_ok,
    mapping_ok,
    logical.length() == visual.length(),
    logical.length(),
    visual.length(),
    runs.length(),
  )
}

///|
fn v2_add_bidi_integrity_case(cases : Array[TextV2Case]) -> Unit {
  let texts = [
    "ABC \u{05D0}e\u{0301}\u{0627}\u{0645} 123", "\u{05D0}\u{05D1}ABC\u{05D2}\u{05D3}123\u{05D4}\u{05D5}",
  ]
  let mut boundaries_ok = true
  let mut mapping_ok = true
  let mut counts_match = true
  let mut logical_total = 0
  let mut visual_total = 0
  let mut run_total = 0
  for text in texts {
    let (b, m, c, logical, visual, runs) = v2_plan_integrity(text)
    boundaries_ok = boundaries_ok && b
    mapping_ok = mapping_ok && m
    counts_match = counts_match && c
    logical_total = logical_total + logical
    visual_total = visual_total + visual
    run_total = run_total + runs
  }
  v2_add_case(
    cases,
    "bidi.plan.boundaries_and_mapping",
    "bidi",
    "mixed_script + rtl_base",
    "every run and cluster endpoint is a grapheme boundary and source-to-visual mapping round-trips",
    "logical_clusters=" +
    logical_total.to_string() +
    " visual_clusters=" +
    visual_total.to_string() +
    " runs=" +
    run_total.to_string() +
    " boundaries=" +
    v2_bool_text(boundaries_ok) +
    " mapping=" +
    v2_bool_text(mapping_ok) +
    " counts_match=" +
    v2_bool_text(counts_match),
    boundaries_ok && mapping_ok && counts_match,
  )
}

///|
fn v2_add_bidi_caret_cases(cases : Array[TextV2Case]) -> Unit raise {
  let renderer = v2_renderer_without_frame(160.0, 24.0)
  renderer.register_font_bytes("v2-bidi-caret", v2_bidi_fixture_bytes())
  let ltr_text = "ABC\u{05D0}\u{05D1}\u{05D2}"
  let ltr_xs = v2_caret_xs(renderer, "v2-bidi-caret", ltr_text)
  let ltr_expected : Array[Int32] = [0, 10, 20, 30, 50, 40, 30]
  v2_add_case(
    cases,
    "bidi.caret.ltr_base",
    "bidi",
    ltr_text,
    "logical boundaries map to visual caret offsets for LTR-base mixed Hebrew runs",
    "xs=" + v2_int_list(ltr_xs),
    v2_int_arrays_equal(ltr_xs, ltr_expected),
  )

  let rtl_text = "\u{05D0}\u{05D1}ABC\u{05D2}\u{05D3}123\u{05D4}\u{05D5}"
  let rtl_xs = v2_caret_xs(renderer, "v2-bidi-caret", rtl_text)
  let rtl_expected : Array[Int32] = [
    120, 110, 100, 80, 90, 100, 60, 50, 30, 40, 50, 10, 0,
  ]
  v2_add_case(
    cases,
    "bidi.caret.rtl_base",
    "bidi",
    rtl_text,
    "logical boundaries map to visual caret offsets for RTL-base multi-run text",
    "xs=" + v2_int_list(rtl_xs),
    v2_int_arrays_equal(rtl_xs, rtl_expected),
  )
}

///|
fn v2_add_renderer_visual_order_cases(cases : Array[TextV2Case]) -> Unit raise {
  let renderer = v2_renderer_without_frame(120.0, 24.0)
  renderer.register_font_bytes("v2-bidi-shared", v2_bidi_fixture_bytes())
  let font = v2_font_spec("v2-bidi-shared")
  let texts = [
    "ABC \u{05D0}e\u{0301}\u{0627}\u{0645} 123", "\u{05D0}\u{05D1}ABC\u{05D2}\u{05D3}123\u{05D4}\u{05D5}",
    "\u{05D0}([{\u{05D1}<]})", "ABC ([x])",
  ]
  let mut agreement = true
  let mut cluster_match = true
  let mut ready = true
  for text in texts {
    let plan = @sun_text.plan_bidi_runs(text)
    let shared_visual = @sun_text.bidi_visual_text(text, plan)
    match renderer.text_visual_order_diagnostic(text, font~) {
      Some(diagnostic) => {
        if diagnostic.logical_text() != text ||
          diagnostic.visual_text() != shared_visual {
          agreement = false
        }
        if diagnostic.logical_cluster_count() !=
          plan.get_logical_clusters().length() ||
          diagnostic.visual_cluster_count() !=
          plan.get_visual_clusters().length() {
          cluster_match = false
        }
        if !diagnostic.bidi_visual_order_ready() {
          ready = false
        }
      }
      None => {
        agreement = false
        cluster_match = false
        ready = false
      }
    }
  }
  v2_add_case(
    cases,
    "renderer.visual_order.shared_plan",
    "renderer",
    "four bidi inputs (mixed script, RTL base, mirrored brackets, LTR)",
    "renderer visual text and cluster counts equal the shared bidi plan for every input",
    "inputs=4 agreement=" +
    v2_bool_text(agreement) +
    " cluster_match=" +
    v2_bool_text(cluster_match) +
    " ready=" +
    v2_bool_text(ready) +
    " unsupported=" +
    renderer.unsupported_command_count().to_string(),
    agreement &&
    cluster_match &&
    ready &&
    renderer.unsupported_command_count() == 0,
  )

  let rtl_text = "\u{05D0}\u{05D1}ABC\u{05D2}\u{05D3}123\u{05D4}\u{05D5}"
  let expected = "\u{05D5}\u{05D4}123\u{05D3}\u{05D2}ABC\u{05D1}\u{05D0}"
  let plan = @sun_text.plan_bidi_runs(rtl_text)
  match renderer.text_visual_order_diagnostic(rtl_text, font~) {
    Some(diagnostic) => {
      let ok = diagnostic.visual_text() == expected &&
        diagnostic.visual_order_differs() &&
        diagnostic.logical_cluster_count() ==
        plan.get_logical_clusters().length() &&
        diagnostic.visual_cluster_count() == plan.get_visual_clusters().length() &&
        diagnostic.bidi_visual_order_ready() &&
        renderer.unsupported_command_count() == 0
      v2_add_case(
        cases,
        "renderer.visual_order.rtl_differs",
        "renderer",
        rtl_text,
        "renderer reports visual order differing from source and emits the exact RTL visual text",
        "differs=" +
        v2_bool_text(diagnostic.visual_order_differs()) +
        " visual=" +
        diagnostic.visual_text() +
        " clusters=" +
        diagnostic.logical_cluster_count().to_string() +
        "/" +
        diagnostic.visual_cluster_count().to_string(),
        ok,
      )
    }
    None =>
      v2_add_case(
        cases, "renderer.visual_order.rtl_differs", "renderer", rtl_text, "renderer reports visual order differing from source and emits the exact RTL visual text",
        "missing diagnostic", false,
      )
  }
}

///|
fn v2_add_color_model_case(cases : Array[TextV2Case]) -> Unit {
  match @sun_text.FontFace::from_bytes(v2_color_ttf(128)) {
    Ok(face) => {
      let mut ok = face.has_color_glyphs() &&
        face.has_valid_color_glyph() &&
        face.has_color_glyph(1) &&
        face.color_glyph_count() == 1 &&
        face.color_palette_count() == 1
      let mut palette_text = "error"
      match face.get_color_palette(0) {
        Ok(colors) =>
          if colors.length() == 2 {
            let first = colors[0]
            let second = colors[1]
            if first.get_red().to_int() != 255 ||
              first.get_green().to_int() != 0 ||
              first.get_blue().to_int() != 0 ||
              first.get_alpha().to_int() != 255 ||
              second.get_red().to_int() != 0 ||
              second.get_green().to_int() != 255 ||
              second.get_blue().to_int() != 0 ||
              second.get_alpha().to_int() != 128 {
              ok = false
            }
            palette_text = v2_palette_color_text(first) +
              ";" +
              v2_palette_color_text(second)
          } else {
            ok = false
          }
        Err(_) => ok = false
      }
      let mut layers_text = "error"
      match face.get_color_glyph(1) {
        Ok(glyph) => {
          let layers = glyph.get_layers()
          if glyph.get_base_glyph_id() == 1 && layers.length() == 2 {
            let first = layers[0]
            let second = layers[1]
            if first.get_glyph_id() != 2 ||
              first.get_palette_index() != 0 ||
              first.get_alpha().to_int() != 255 ||
              first.get_uses_foreground() ||
              second.get_glyph_id() != 3 ||
              second.get_palette_index() != 1 ||
              second.get_alpha().to_int() != 128 ||
              second.get_uses_foreground() ||
              v2_palette_color_text(first.get_color()) != "255,0,0,255" ||
              v2_palette_color_text(second.get_color()) != "0,255,0,128" {
              ok = false
            }
            layers_text = "base=" +
              glyph.get_base_glyph_id().to_string() +
              " count=2 glyph_ids=" +
              first.get_glyph_id().to_string() +
              "," +
              second.get_glyph_id().to_string() +
              " palette_indices=" +
              first.get_palette_index().to_string() +
              "," +
              second.get_palette_index().to_string() +
              " alpha=" +
              first.get_alpha().to_int().to_string() +
              "," +
              second.get_alpha().to_int().to_string()
          } else {
            ok = false
          }
        }
        Err(_) => ok = false
      }
      v2_add_case(
        cases,
        "color.model.colr_v0_cpal_v1",
        "color",
        "COLR v0 base=1 layers=2,3 palettes=0,1 CPAL v1 alpha=128",
        "lazy COLR/CPAL model exposes RGBA palette bytes, layer ids, indices, and alpha",
        "glyphs=1 palettes=1 palette=" + palette_text + " layers=" + layers_text,
        ok,
      )
    }
    Err(_) =>
      v2_add_case(
        cases, "color.model.colr_v0_cpal_v1", "color", "COLR v0 base=1 layers=2,3 palettes=0,1 CPAL v1 alpha=128",
        "lazy COLR/CPAL model exposes RGBA palette bytes, layer ids, indices, and alpha",
        "face parse failed", false,
      )
  }
}

///|
fn v2_add_color_model_extra_cases(cases : Array[TextV2Case]) -> Unit {
  match @sun_text.FontFace::from_bytes(v2_color_ttf_with_foreground()) {
    Ok(face) =>
      match face.get_color_glyph(1) {
        Ok(glyph) => {
          let layers = glyph.get_layers()
          let ok = layers.length() == 1 &&
            layers[0].get_glyph_id() == 2 &&
            layers[0].get_palette_index() == 0xFFFF &&
            layers[0].get_uses_foreground() &&
            layers[0].get_alpha().to_int() == 255 &&
            v2_palette_color_text(layers[0].get_color()) == "0,0,0,255"
          v2_add_case(
            cases,
            "color.model.foreground_layer",
            "color",
            "COLR v0 palette_index=65535",
            "palette index 0xFFFF selects the text foreground and exposes alpha 255",
            "layers=" +
            layers.length().to_string() +
            " palette_index=65535 uses_foreground=" +
            (if layers.length() == 1 {
              v2_bool_text(layers[0].get_uses_foreground())
            } else {
              "false"
            }),
            ok,
          )
        }
        Err(_) =>
          v2_add_case(
            cases, "color.model.foreground_layer", "color", "COLR v0 palette_index=65535",
            "palette index 0xFFFF selects the text foreground and exposes alpha 255",
            "glyph error", false,
          )
      }
    Err(_) =>
      v2_add_case(
        cases, "color.model.foreground_layer", "color", "COLR v0 palette_index=65535",
        "palette index 0xFFFF selects the text foreground and exposes alpha 255",
        "face parse failed", false,
      )
  }

  match @sun_text.FontFace::from_bytes(v2_color_ttf(128)) {
    Ok(face) => {
      let config = @sun_text.LayoutConfig::new(font_size=10.0)
      match
        @sun_text.render_color_glyph_layer_masks(face, 1, 0.0, 10.0, config) {
        Ok(masks) => {
          let ok = if masks.length() == 2 {
            let first = masks[0]
            let second = masks[1]
            let first_mask = first.get_mask()
            let second_mask = second.get_mask()
            first.get_layer().get_glyph_id() == 2 &&
            second.get_layer().get_glyph_id() == 3 &&
            first_mask.get_offset_x() == second_mask.get_offset_x() &&
            first_mask.get_offset_y() == second_mask.get_offset_y() &&
            first_mask.get_width() > 0 &&
            second_mask.get_width() > 0 &&
            first_mask.get_height() > 0 &&
            second_mask.get_height() > 0 &&
            first_mask.get_pixels().length() > 0 &&
            second_mask.get_pixels().length() > 0
          } else {
            false
          }
          let observed = if masks.length() == 2 {
            let first_mask = masks[0].get_mask()
            let second_mask = masks[1].get_mask()
            "masks=2 glyph_ids=2,3 offset=" +
            first_mask.get_offset_x().to_string() +
            "," +
            first_mask.get_offset_y().to_string() +
            " size=" +
            first_mask.get_width().to_string() +
            "x" +
            first_mask.get_height().to_string() +
            " pixels=" +
            first_mask.get_pixels().length().to_string() +
            "," +
            second_mask.get_pixels().length().to_string()
          } else {
            "masks=" + masks.length().to_string()
          }
          v2_add_case(
            cases, "color.model.layer_masks", "color", "COLR v0 glyph 1 at origin 0, baseline 10, size 10",
            "layer rasterization returns two masks sharing one offset box with non-empty coverage",
            observed, ok,
          )
        }
        Err(_) =>
          v2_add_case(
            cases, "color.model.layer_masks", "color", "COLR v0 glyph 1 at origin 0, baseline 10, size 10",
            "layer rasterization returns two masks sharing one offset box with non-empty coverage",
            "mask error", false,
          )
      }
    }
    Err(_) =>
      v2_add_case(
        cases, "color.model.layer_masks", "color", "COLR v0 glyph 1 at origin 0, baseline 10, size 10",
        "layer rasterization returns two masks sharing one offset box with non-empty coverage",
        "face parse failed", false,
      )
  }
}

///|
fn v2_add_color_error_case(cases : Array[TextV2Case]) -> Unit {
  let mut broken_type = "unexpected"
  let mut broken_ok = false
  match @sun_text.FontFace::from_bytes(v2_broken_color_ttf()) {
    Ok(face) =>
      match face.get_color_glyph(1) {
        Err(UnsupportedColorTableVersion(table, version)) => {
          broken_type = "UnsupportedColorTableVersion(" +
            table +
            "," +
            version.to_string() +
            ")"
          broken_ok = table == "COLR" &&
            version == 1 &&
            !face.has_valid_color_glyph() &&
            !face.has_color_glyph(1)
        }
        Err(_) => broken_type = "other-error"
        Ok(_) => broken_type = "unexpected-ok"
      }
    Err(_) => broken_type = "parse-error"
  }

  let mut absent_type = "unexpected"
  let mut absent_ok = false
  match @sun_text.FontFace::from_bytes(v2_ttf_for_codes([65])) {
    Ok(face) =>
      match face.get_color_glyph(1) {
        Err(ColorTableMissing(table)) => {
          absent_type = "ColorTableMissing(" + table + ")"
          absent_ok = table == "COLR" &&
            !face.has_color_glyphs() &&
            face.color_glyph_count() == 0 &&
            face.color_palette_count() == 0
        }
        Err(_) => absent_type = "other-error"
        Ok(_) => absent_type = "unexpected-ok"
      }
    Err(_) => absent_type = "parse-error"
  }

  v2_add_case(
    cases,
    "color.model.malformed_and_absent",
    "color",
    "broken COLR version 1 | plain glyph without COLR/CPAL",
    "malformed COLR raises UnsupportedColorTableVersion and absent tables raise ColorTableMissing",
    "broken=" + broken_type + " absent=" + absent_type,
    broken_ok && absent_ok,
  )
}

///|
fn v2_add_renderer_color_cases(cases : Array[TextV2Case]) -> Unit raise {
  let (color_frames, color_unsupported) = v2_render_text_frames(
    "v2-color",
    v2_color_ttf(128),
    "A",
    48.0,
    1,
  )
  match color_frames.last() {
    Some(frame) => {
      let (left_red, left_green, left_blue, left_alpha) = v2_pixel(frame, 2, 7)
      let (right_red, right_green, right_blue, right_alpha) = v2_pixel(
        frame, 7, 7,
      )
      let (white_red, white_green, white_blue, _) = v2_pixel(frame, 12, 7)
      let ok = left_red > 240 &&
        left_green < 20 &&
        left_blue < 20 &&
        left_alpha > 240 &&
        right_red > 100 &&
        right_red < 160 &&
        right_green > 240 &&
        right_blue > 100 &&
        right_blue < 160 &&
        right_alpha > 240 &&
        white_red > 250 &&
        white_green > 250 &&
        white_blue > 250 &&
        color_unsupported == 0
      v2_add_case(
        cases,
        "renderer.color.pixels_alpha",
        "renderer",
        "COLR v0 two-layer fixture, text A, CPAL alpha 128",
        "left layer paints opaque red, right layer blends green at alpha 128, beyond glyph stays white",
        "left=" +
        v2_pixel_text(frame, 2, 7) +
        " right=" +
        v2_pixel_text(frame, 7, 7) +
        " background=" +
        v2_pixel_text(frame, 12, 7) +
        " unsupported=" +
        color_unsupported.to_string(),
        ok,
      )
    }
    None =>
      v2_add_case(
        cases, "renderer.color.pixels_alpha", "renderer", "COLR v0 two-layer fixture, text A, CPAL alpha 128",
        "left layer paints opaque red, right layer blends green at alpha 128, beyond glyph stays white",
        "no frame", false,
      )
  }

  let (clip_frames, clip_unsupported) = v2_render_text_frames(
    "v2-color",
    v2_color_ttf(128),
    "A",
    4.0,
    1,
  )
  match clip_frames.last() {
    Some(frame) => {
      let (left_red, left_green, left_blue, _) = v2_pixel(frame, 2, 7)
      let (right_red, right_green, right_blue, _) = v2_pixel(frame, 7, 7)
      let ok = left_red > 240 &&
        left_green < 20 &&
        left_blue < 20 &&
        right_red > 250 &&
        right_green > 250 &&
        right_blue > 250 &&
        clip_unsupported == 0
      v2_add_case(
        cases,
        "renderer.color.frame_clip",
        "renderer",
        "COLR v0 fixture, text A, TextRun frame width 4",
        "TextRun clipping keeps the visible left layer and clips the right layer to white",
        "left=" +
        v2_pixel_text(frame, 2, 7) +
        " right=" +
        v2_pixel_text(frame, 7, 7) +
        " unsupported=" +
        clip_unsupported.to_string(),
        ok,
      )
    }
    None =>
      v2_add_case(
        cases, "renderer.color.frame_clip", "renderer", "COLR v0 fixture, text A, TextRun frame width 4",
        "TextRun clipping keeps the visible left layer and clips the right layer to white",
        "no frame", false,
      )
  }

  let (broken_frames, broken_unsupported) = v2_render_text_frames(
    "v2-broken",
    v2_broken_color_ttf(),
    "A",
    48.0,
    1,
  )
  match broken_frames.last() {
    Some(frame) => {
      let (left_red, left_green, left_blue, _) = v2_pixel(frame, 2, 7)
      let (right_red, right_green, right_blue, _) = v2_pixel(frame, 7, 7)
      let ok = left_red < 20 &&
        left_green < 20 &&
        left_blue < 20 &&
        right_red < 20 &&
        right_green < 20 &&
        right_blue < 20 &&
        broken_unsupported == 0
      v2_add_case(
        cases,
        "renderer.color.malformed_fallback",
        "renderer",
        "unsupported COLR version 1 with monochrome base outline",
        "malformed COLR falls back to the dark monochrome coverage mask",
        "left=" +
        v2_pixel_text(frame, 2, 7) +
        " right=" +
        v2_pixel_text(frame, 7, 7) +
        " unsupported=" +
        broken_unsupported.to_string(),
        ok,
      )
    }
    None =>
      v2_add_case(
        cases, "renderer.color.malformed_fallback", "renderer", "unsupported COLR version 1 with monochrome base outline",
        "malformed COLR falls back to the dark monochrome coverage mask", "no frame",
        false,
      )
  }

  let (plain_frames, plain_unsupported) = v2_render_text_frames(
    "v2-plain",
    v2_ttf_for_codes([65]),
    "A",
    48.0,
    1,
  )
  match plain_frames.last() {
    Some(frame) => {
      let (left_red, left_green, left_blue, _) = v2_pixel(frame, 2, 7)
      let (right_red, right_green, right_blue, _) = v2_pixel(frame, 7, 7)
      let dark_count = v2_dark_pixel_count(frame, row_start=0, row_end=16)
      let ok = left_red < 20 &&
        left_green < 20 &&
        left_blue < 20 &&
        right_red < 20 &&
        right_green < 20 &&
        right_blue < 20 &&
        dark_count > 0 &&
        plain_unsupported == 0
      v2_add_case(
        cases,
        "renderer.color.absent_fallback",
        "renderer",
        "plain fixture glyph without COLR/CPAL",
        "absent color tables keep the dark monochrome coverage path",
        "left=" +
        v2_pixel_text(frame, 2, 7) +
        " right=" +
        v2_pixel_text(frame, 7, 7) +
        " dark_pixels=" +
        dark_count.to_string() +
        " unsupported=" +
        plain_unsupported.to_string(),
        ok,
      )
    }
    None =>
      v2_add_case(
        cases, "renderer.color.absent_fallback", "renderer", "plain fixture glyph without COLR/CPAL",
        "absent color tables keep the dark monochrome coverage path", "no frame",
        false,
      )
  }
}

///|
fn v2_add_renderer_diagnostic_cases(cases : Array[TextV2Case]) -> Unit raise {
  let emoji_renderer = v2_renderer_without_frame(48.0, 16.0)
  emoji_renderer
  .text_system()
  .register_font_data(
    @core.FontFamily::Name("v2-color-emoji"),
    v2_color_ttf_for_codepoint(0x1F600, 255),
  )
  let emoji = emoji_renderer.emoji_font_fallback_diagnostic(
    text=v2_string_from_codepoints([0x1F600]),
    font=v2_font_spec("v2-color-emoji"),
  )
  let color_renderer = v2_renderer_without_frame(48.0, 16.0)
  color_renderer.register_font_bytes("v2-color-model", v2_color_ttf(255))
  let maturity = color_renderer.text_maturity_diagnostic(
    text="A A",
    max_width=12.0,
  )
  let ok = emoji.missing_char_count() == 0 &&
    emoji.deterministic_color_emoji_ready() &&
    emoji.glyph_format() == "colr-cpal-color-mask" &&
    maturity.color_emoji_ready() &&
    maturity.gap_count() == 1 &&
    emoji_renderer.unsupported_command_count() == 0 &&
    color_renderer.unsupported_command_count() == 0
  v2_add_case(
    cases,
    "renderer.diagnostics.color_path",
    "renderer",
    "COLR/CPAL emoji U+1F600 and maturity text A A",
    "deterministic color diagnostics report colr-cpal-color-mask and registered color readiness",
    "emoji_format=" +
    emoji.glyph_format() +
    " emoji_ready=" +
    v2_bool_text(emoji.deterministic_color_emoji_ready()) +
    " missing=" +
    emoji.missing_char_count().to_string() +
    " color_emoji_ready=" +
    v2_bool_text(maturity.color_emoji_ready()) +
    " gap_count=" +
    maturity.gap_count().to_string(),
    ok,
  )

  let fallback_renderer = v2_renderer_without_frame(48.0, 16.0)
  fallback_renderer
  .text_system()
  .register_font_data(
    @core.FontFamily::Name("v2-broken"),
    v2_broken_color_ttf(),
  )
  fallback_renderer.register_font_bytes("v2-plain", v2_ttf_for_codes([65]))
  let broken = fallback_renderer.emoji_font_fallback_diagnostic(
    text="A",
    font=v2_font_spec("v2-broken"),
  )
  let plain = fallback_renderer.emoji_font_fallback_diagnostic(
    text="A",
    font=v2_font_spec("v2-plain"),
  )
  let fallback_ok = broken.missing_char_count() == 0 &&
    plain.missing_char_count() == 0 &&
    !broken.deterministic_color_emoji_ready() &&
    !plain.deterministic_color_emoji_ready() &&
    broken.glyph_format() == "coverage-mask" &&
    plain.glyph_format() == "coverage-mask" &&
    fallback_renderer.unsupported_command_count() == 0
  v2_add_case(
    cases,
    "renderer.diagnostics.fallback_mask",
    "renderer",
    "broken COLR face and plain fixture glyph",
    "malformed and absent color tables report coverage-mask instead of color readiness",
    "broken_format=" +
    broken.glyph_format() +
    " broken_ready=" +
    v2_bool_text(broken.deterministic_color_emoji_ready()) +
    " plain_format=" +
    plain.glyph_format() +
    " plain_ready=" +
    v2_bool_text(plain.deterministic_color_emoji_ready()) +
    " unsupported=" +
    fallback_renderer.unsupported_command_count().to_string(),
    fallback_ok,
  )
}

///|
fn v2_add_determinism_case(cases : Array[TextV2Case]) -> Unit raise {
  let (fresh_frames, fresh_unsupported) = v2_render_text_frames(
    "v2-det",
    v2_color_ttf(128),
    "A",
    48.0,
    1,
  )
  let (repeat_frames, repeat_unsupported) = v2_render_text_frames(
    "v2-det",
    v2_color_ttf(128),
    "A",
    48.0,
    2,
  )
  let mut ok = fresh_frames.length() == 1 &&
    repeat_frames.length() == 2 &&
    fresh_unsupported == 0 &&
    repeat_unsupported == 0
  let mut observed = ""
  if fresh_frames.length() == 1 && repeat_frames.length() == 2 {
    let fresh_bytes = fresh_frames[0].bytes()
    let repeat_first = repeat_frames[0].bytes()
    let repeat_second = repeat_frames[1].bytes()
    let fresh_hash = v2_fnv1a64_bytes(fresh_bytes)
    let bytes_equal = fresh_bytes == repeat_first &&
      repeat_first == repeat_second
    let hash_equal = fresh_hash == v2_fnv1a64_bytes(repeat_first) &&
      fresh_hash == v2_fnv1a64_bytes(repeat_second)
    ok = ok && bytes_equal && hash_equal
    observed = "bytes_equal=" +
      v2_bool_text(bytes_equal) +
      " fnv1a64=" +
      fresh_hash.to_string() +
      " passes=1+2 unsupported=" +
      fresh_unsupported.to_string() +
      "/" +
      repeat_unsupported.to_string()
  } else {
    observed = "fresh=" +
      fresh_frames.length().to_string() +
      " repeat=" +
      repeat_frames.length().to_string()
  }
  v2_add_case(
    cases, "renderer.pixels.byte_stable", "renderer", "COLR v0 fixture text A, fresh renderer and repeat pass",
    "fresh renderer bytes and repeat-pass bytes are identical under FNV-1a 64", observed,
    ok,
  )
}

///|
fn run_text_v2_cases() -> Array[TextV2Case] raise {
  let cases = []
  v2_add_bidi_visual_cases(cases)
  v2_add_bidi_integrity_case(cases)
  v2_add_bidi_caret_cases(cases)
  v2_add_renderer_visual_order_cases(cases)
  v2_add_color_model_case(cases)
  v2_add_color_model_extra_cases(cases)
  v2_add_color_error_case(cases)
  v2_add_renderer_color_cases(cases)
  v2_add_renderer_diagnostic_cases(cases)
  v2_add_determinism_case(cases)
  cases
}
