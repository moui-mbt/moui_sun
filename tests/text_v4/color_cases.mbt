///|
fn v4_pixel_matches(
  actual : (Int32, Int32, Int32, Int32),
  expected : (Int32, Int32, Int32, Int32),
) -> Bool {
  let (ar, ag, ab, aa) = actual
  let (er, eg, eb, ea) = expected
  ar == er && ag == eg && ab == eb && aa == ea
}

///|
fn v4_pixel_text_tuple(pixel : (Int32, Int32, Int32, Int32)) -> String {
  let (red, green, blue, alpha) = pixel
  red.to_string() +
  "," +
  green.to_string() +
  "," +
  blue.to_string() +
  "," +
  alpha.to_string()
}

///|
fn v4_reference_tuple(pixel : V4ReferencePixel) -> (Int32, Int32, Int32, Int32) {
  (pixel.red, pixel.green, pixel.blue, pixel.alpha)
}

///|
fn v4_rendered_pixel(
  bytes : Bytes,
  text : String,
  x : Int32,
) -> (Int32, Int32, Int32, Int32) raise {
  let (frames, _) = v4_render_text_frames("tests/text_v4", bytes, text, 48.0)
  match frames.last() {
    Some(frame) => v4_pixel(frame, x, 7)
    None => (0, 0, 0, 0)
  }
}

///|
fn v4_composite_mode_font(mode : Int32) -> Bytes {
  let source = v4_paint_glyph(10, v4_paint_solid(1, 16384))
  let backdrop = v4_paint_glyph(3, v4_paint_solid(0, 16384))
  let root = v4_paint_composite(mode, source, backdrop)
  v4_color_font(v4_colr_v1_multi([{ glyph_id: 1, paint: root, }], []))
}

///|
fn v4_missing_record_font() -> Bytes {
  v4_color_font(
    v4_colr_v1_multi([{ glyph_id: 1, paint: v4_paint_colr_glyph(3), }], []),
  )
}

///|
fn v4_colr_glyph_cycle_font() -> Bytes {
  v4_color_font(
    v4_colr_v1_multi([{ glyph_id: 1, paint: v4_paint_colr_glyph(1), }], []),
  )
}

///|
fn v4_composite_cycle_font() -> Bytes {
  v4_color_font(v4_colr_v1_composite_cycle(3, v4_paint_solid(0, 16384)))
}

///|
fn v4_invalid_source_zero_font() -> Bytes {
  let source = v4_paint_solid(1, 16384)
  let backdrop = v4_paint_solid(0, 16384)
  let root = v4_paint_composite_raw(3, 0, 8 + source.length(), source, backdrop)
  v4_color_font(v4_colr_v1_multi([{ glyph_id: 1, paint: root, }], []))
}

///|
fn v4_invalid_backdrop_oob_font() -> Bytes {
  let source = v4_paint_solid(1, 16384)
  let backdrop = v4_paint_solid(0, 16384)
  let root = v4_paint_composite_raw(3, 8, 999999, source, backdrop)
  v4_color_font(v4_colr_v1_multi([{ glyph_id: 1, paint: root, }], []))
}

///|
fn v4_paint_deep_transform(leaf : Array[Byte], wrappers : Int32) -> Array[Byte] {
  if wrappers <= 0 {
    leaf
  } else {
    let child = v4_paint_deep_transform(leaf, wrappers - 1)
    v4_paint_transform(child, 65536, 0, 0, 65536, 0, 0)
  }
}

///|
fn v4_depth_font(wrappers : Int32) -> Bytes {
  let root = v4_paint_deep_transform(v4_paint_solid(0, 16384), wrappers)
  v4_color_font(v4_colr_v1_multi([{ glyph_id: 1, paint: root, }], []))
}

///|
fn v4_fallback_render_matches_plain(bytes : Bytes, text : String) -> Bool raise {
  let plain = v4_color_font(v4_colr_v1_multi([], []))
  let (plain_frames, plain_unsupported) = v4_render_text_frames(
    "tests/text_v4", plain, text, 48.0,
  )
  let (bad_frames, bad_unsupported) = v4_render_text_frames(
    "tests/text_v4", bytes, text, 48.0,
  )
  plain_unsupported == 0 &&
  bad_unsupported == 0 &&
  plain_frames.length() == 1 &&
  bad_frames.length() == 1 &&
  plain_frames[0].bytes() == bad_frames[0].bytes()
}

///|
fn v4_prod_input(
  red : Int32,
  green : Int32,
  blue : Int32,
  alpha : Int32,
) -> @sun_text.ColorGlyphCompositePixel {
  @sun_text.ColorGlyphCompositePixel::new(
    red=red.max(0).min(255).to_byte(),
    green=green.max(0).min(255).to_byte(),
    blue=blue.max(0).min(255).to_byte(),
    alpha=alpha.max(0).min(255).to_byte(),
  )
}

///|
fn v4_prod_pixel_matches(
  pixel : @sun_text.ColorGlyphCompositePixel,
  expected : V4ReferencePixel,
) -> Bool {
  pixel.get_red().to_int() == expected.red &&
  pixel.get_green().to_int() == expected.green &&
  pixel.get_blue().to_int() == expected.blue &&
  pixel.get_alpha().to_int() == expected.alpha
}

///|
fn v4_compare_helper_probe(
  mode : Int32,
  backdrop : V4ReferencePixel,
  source : V4ReferencePixel,
) -> Bool {
  let expected = v4_ref_composite(mode, backdrop, source)
  let backdrop_prod = v4_prod_input(
    backdrop.red,
    backdrop.green,
    backdrop.blue,
    backdrop.alpha,
  )
  let source_prod = v4_prod_input(
    source.red,
    source.green,
    source.blue,
    source.alpha,
  )
  match
    @sun_text.composite_color_glyph_pixel(mode, backdrop_prod, source_prod) {
    Ok(pixel) => v4_prod_pixel_matches(pixel, expected)
    Err(_) => false
  }
}

///|
fn v4_fixed_raw(value : Double) -> Int32 {
  (value * 65536.0).round().to_int()
}

///|
fn v4_paint_model_ok(
  paint : @sun_text.ColorGlyphPaint,
  clip_glyph_a : Int32,
  clip_dx_a : Int32,
  clip_glyph_b : Int32,
  clip_dx_b : Int32,
  transform_dx : Int32,
) -> Bool {
  let clips = paint.get_clips()
  let transform = paint.get_transform()
  clips.length() == 2 &&
  clips[0].get_glyph_id() == clip_glyph_a &&
  v4_fixed_raw(clips[0].get_transform().get_dx()) == clip_dx_a &&
  clips[1].get_glyph_id() == clip_glyph_b &&
  v4_fixed_raw(clips[1].get_transform().get_dx()) == clip_dx_b &&
  v4_fixed_raw(transform.get_xx()) == 65536 &&
  v4_fixed_raw(transform.get_yy()) == 65536 &&
  v4_fixed_raw(transform.get_yx()) == 0 &&
  v4_fixed_raw(transform.get_xy()) == 0 &&
  v4_fixed_raw(transform.get_dx()) == transform_dx &&
  v4_fixed_raw(transform.get_dy()) == 0
}

///|
fn v4_reuse_font() -> Bytes {
  let translated_green = v4_paint_transform(
    v4_paint_glyph(3, v4_paint_solid(1, 16384)),
    65536,
    0,
    0,
    65536,
    196608,
    0,
  )
  let layer_paints = [
    v4_paint_colr_glyph(7),
    v4_paint_glyph(7, v4_paint_solid(0, 16384)),
  ]
  let shared_root = v4_paint_colr_layers_ref(0, 2)
  let outer_one = v4_paint_glyph(3, v4_paint_colr_glyph(6))
  let outer_two = v4_paint_glyph(4, v4_paint_colr_glyph(6))
  let records : Array[V4BasePaint] = [
    { glyph_id: 1, paint: outer_one, },
    { glyph_id: 2, paint: outer_two, },
    { glyph_id: 6, paint: shared_root, },
    { glyph_id: 7, paint: translated_green, },
  ]
  v4_color_font(v4_colr_v1_multi(records, layer_paints))
}

///|
fn v4_layers_nodes_ok(nodes : Array[@sun_text.ColorGlyphPaintNode]) -> Bool {
  guard nodes.length() == 1 else { return false }
  match nodes[0] {
    @sun_text.ColorGlyphPaintNode::Layers(children) =>
      if children.length() != 2 {
        false
      } else {
        match children[0] {
          @sun_text.ColorGlyphPaintNode::Draw(0) =>
            match children[1] {
              @sun_text.ColorGlyphPaintNode::Draw(1) => true
              _ => false
            }
          _ => false
        }
      }
    _ => false
  }
}

///|
fn v4_add_colr_glyph_reuse_case(cases : Array[TextV4Case]) -> Unit raise {
  let bytes = v4_reuse_font()
  match @sun_text.FontFace::from_bytes(bytes) {
    Err(_) =>
      v4_add_case(
        cases, "color.v4.colr_glyph.reuse", "color", "PaintColrGlyph shared component glyph 6 referenced by outer glyphs 1 and 2; nested reference to glyph 7",
        "one shared root resolves under each outer clip and transform with fresh paint leaves",
        "face parse failed", false,
      )
    Ok(face) => {
      let model_ok = face.has_color_glyph(1) &&
        face.has_color_glyph(2) &&
        face.has_color_glyph(6) &&
        face.has_color_glyph(7)
      let mut model_text = ""
      let mut glyph_one_ok = false
      let mut glyph_two_ok = false
      match face.get_color_glyph(1) {
        Ok(glyph) => {
          let paints = glyph.get_paints()
          let nodes = glyph.get_paint_nodes()
          let nodes_ok = v4_layers_nodes_ok(nodes)
          if paints.length() == 2 {
            glyph_one_ok = glyph.get_base_glyph_id() == 1 &&
              glyph.is_paint_glyph() &&
              !glyph.has_color_composites() &&
              nodes_ok &&
              paints[0].get_paint_format() == 2 &&
              paints[1].get_paint_format() == 2 &&
              v4_paint_model_ok(paints[0], 3, 0, 3, 196608, 196608) &&
              v4_paint_model_ok(paints[1], 3, 0, 7, 0, 0)
          }
          model_text = "A base=" +
            glyph.get_base_glyph_id().to_string() +
            " paints=" +
            paints.length().to_string() +
            " nodes=" +
            nodes.length().to_string()
        }
        Err(_) => ()
      }
      match face.get_color_glyph(2) {
        Ok(glyph) => {
          let paints = glyph.get_paints()
          let nodes = glyph.get_paint_nodes()
          let nodes_ok = v4_layers_nodes_ok(nodes)
          if paints.length() == 2 {
            glyph_two_ok = glyph.get_base_glyph_id() == 2 &&
              glyph.is_paint_glyph() &&
              nodes_ok &&
              v4_paint_model_ok(paints[0], 4, 0, 3, 196608, 196608) &&
              v4_paint_model_ok(paints[1], 4, 0, 7, 0, 0)
          }
        }
        Err(_) => ()
      }
      let background : (Int32, Int32, Int32, Int32) = (255, 255, 255, 255)
      let a_red = v4_rendered_pixel(bytes, "A", 1)
      let a_green = v4_rendered_pixel(bytes, "A", 4)
      let a_outside = v4_rendered_pixel(bytes, "A", 6)
      let b_green = v4_rendered_pixel(bytes, "B", 6)
      let b_left_outside = v4_rendered_pixel(bytes, "B", 2)
      let b_right_outside = v4_rendered_pixel(bytes, "B", 9)
      let pixel_ok = v4_pixel_matches(a_red, (255, 0, 0, 255)) &&
        v4_pixel_matches(a_green, (0, 255, 0, 255)) &&
        v4_pixel_matches(a_outside, background) &&
        v4_pixel_matches(b_green, (0, 255, 0, 255)) &&
        v4_pixel_matches(b_left_outside, background) &&
        v4_pixel_matches(b_right_outside, background)
      v4_add_case(
        cases,
        "color.v4.colr_glyph.reuse",
        "color",
        "PaintColrGlyph shared component glyph 6 referenced by outer glyphs 1 and 2; nested reference to glyph 7 with active clip intersections",
        "resolved BaseGlyphPaintRecords, grouped paint nodes, inherited clips/transforms and exact red/green pixels hold for both outer glyphs",
        "model=" +
        model_text +
        " glyph1=" +
        (if glyph_one_ok { "ok" } else { "fail" }) +
        " glyph2=" +
        (if glyph_two_ok { "ok" } else { "fail" }) +
        " A_red=" +
        v4_pixel_text_tuple(a_red) +
        " A_green=" +
        v4_pixel_text_tuple(a_green) +
        " A_outside=" +
        v4_pixel_text_tuple(a_outside) +
        " B_green=" +
        v4_pixel_text_tuple(b_green) +
        " B_outside=" +
        v4_pixel_text_tuple(b_left_outside),
        model_ok && glyph_one_ok && glyph_two_ok && pixel_ok,
      )
    }
  }
}

///|
fn v4_single_draw_ok(
  nodes : Array[@sun_text.ColorGlyphPaintNode],
  index : Int32,
) -> Bool {
  guard nodes.length() == 1 else { return false }
  match nodes[0] {
    @sun_text.ColorGlyphPaintNode::Draw(value) => value == index
    _ => false
  }
}

///|
fn v4_single_composite_node_ok(
  nodes : Array[@sun_text.ColorGlyphPaintNode],
  mode : Int32,
  backdrop_index : Int32,
  source_index : Int32,
) -> Bool {
  guard nodes.length() == 1 else { return false }
  match nodes[0] {
    @sun_text.ColorGlyphPaintNode::Composite(composite) =>
      composite.get_mode() == mode &&
      v4_single_draw_ok(composite.get_backdrop(), backdrop_index) &&
      v4_single_draw_ok(composite.get_source(), source_index)
    _ => false
  }
}

///|
fn v4_layers_composite_nodes_ok(
  nodes : Array[@sun_text.ColorGlyphPaintNode],
  mode : Int32,
  backdrop_index : Int32,
  source_index : Int32,
) -> Bool {
  guard nodes.length() == 1 else { return false }
  match nodes[0] {
    @sun_text.ColorGlyphPaintNode::Layers(children) =>
      if children.length() != 2 {
        false
      } else {
        match children[0] {
          @sun_text.ColorGlyphPaintNode::Draw(0) =>
            match children[1] {
              @sun_text.ColorGlyphPaintNode::Composite(composite) =>
                composite.get_mode() == mode &&
                v4_single_draw_ok(composite.get_backdrop(), backdrop_index) &&
                v4_single_draw_ok(composite.get_source(), source_index)
              _ => false
            }
          _ => false
        }
      }
    _ => false
  }
}

///|
fn v4_single_clip_paint_ok(
  paint : @sun_text.ColorGlyphPaint,
  glyph_id : Int32,
  clip_dx : Int32,
  transform_dx : Int32,
) -> Bool {
  let clips = paint.get_clips()
  let transform = paint.get_transform()
  clips.length() == 1 &&
  clips[0].get_glyph_id() == glyph_id &&
  v4_fixed_raw(clips[0].get_transform().get_dx()) == clip_dx &&
  v4_fixed_raw(transform.get_xx()) == 65536 &&
  v4_fixed_raw(transform.get_yy()) == 65536 &&
  v4_fixed_raw(transform.get_dx()) == transform_dx &&
  v4_fixed_raw(transform.get_dy()) == 0
}

///|
fn v4_layers_composite_font(mode : Int32) -> Bytes {
  let red_leaf = v4_paint_glyph(10, v4_paint_solid(0, 16384))
  let source = v4_paint_glyph(10, v4_paint_solid(1, 16384))
  let backdrop = v4_paint_glyph(5, v4_paint_solid(2, 16384))
  let upper = v4_paint_composite(mode, source, backdrop)
  let root = v4_paint_colr_layers_ref(0, 2)
  let records : Array[V4BasePaint] = [{ glyph_id: 1, paint: root, }]
  v4_color_font(v4_colr_v1_multi(records, [red_leaf, upper]))
}

///|
fn v4_clip_transform_font() -> Bytes {
  let composite = v4_paint_composite(
    3,
    v4_paint_glyph(4, v4_paint_solid(1, 16384)),
    v4_paint_glyph(3, v4_paint_solid(0, 16384)),
  )
  let root = v4_paint_transform(composite, 65536, 0, 0, 65536, 196608, 0)
  v4_color_font(v4_colr_v1_multi([{ glyph_id: 1, paint: root, }], []))
}

///|
fn v4_composite_reuse_font() -> Bytes {
  let component_root = v4_paint_composite(
    3,
    v4_paint_glyph(5, v4_paint_solid(2, 16384)),
    v4_paint_glyph(10, v4_paint_solid(1, 16384)),
  )
  let outer_root = v4_paint_glyph(3, v4_paint_colr_glyph(6))
  let records : Array[V4BasePaint] = [
    { glyph_id: 1, paint: outer_root, },
    { glyph_id: 6, paint: component_root, },
  ]
  v4_color_font(v4_colr_v1_multi(records, []))
}

///|
fn v4_add_layers_composite_case(
  cases : Array[TextV4Case],
  mode : Int32,
  id : String,
) -> Unit raise {
  let bytes = v4_layers_composite_font(mode)
  match @sun_text.FontFace::from_bytes(bytes) {
    Err(_) =>
      v4_add_case(
        cases,
        id,
        "color",
        "PaintColrLayers with lower red leaf and upper PaintComposite mode " +
        mode.to_string() +
        " (green source full box, blue backdrop center box)",
        "the upper composite is grouped as one layer over lower red, producing an exact hole where the composite is transparent",
        "face parse failed",
        false,
      )
    Ok(face) =>
      match face.get_color_glyph(1) {
        Err(_) =>
          v4_add_case(
            cases, id, "color", "PaintColrLayers with lower red and upper composite mode",
            "grouped composite layer over lower red", "color glyph failed", false,
          )
        Ok(glyph) => {
          let paints = glyph.get_paints()
          let nodes = glyph.get_paint_nodes()
          let model_ok = glyph.has_color_composites() &&
            paints.length() == 3 &&
            v4_layers_composite_nodes_ok(nodes, mode, 1, 2)
          let x1 = v4_rendered_pixel(bytes, "A", 1)
          let x4 = v4_rendered_pixel(bytes, "A", 4)
          let x9 = v4_rendered_pixel(bytes, "A", 9)
          let expected_left : (Int32, Int32, Int32, Int32) = if mode == 7 {
            (0, 255, 0, 255)
          } else if mode == 5 {
            (255, 0, 0, 255)
          } else {
            (0, 0, 0, 0)
          }
          let expected_center : (Int32, Int32, Int32, Int32) = if mode == 7 {
            (255, 0, 0, 255)
          } else if mode == 5 {
            (0, 255, 0, 255)
          } else {
            (0, 0, 0, 0)
          }
          let expected_right = expected_left
          let pixel_ok = v4_pixel_matches(x1, expected_left) &&
            v4_pixel_matches(x4, expected_center) &&
            v4_pixel_matches(x9, expected_right)
          v4_add_case(
            cases,
            id,
            "color",
            "PaintColrLayers lower red leaf + upper grouped PaintComposite mode " +
            mode.to_string() +
            " (green full source over center blue backdrop)",
            "the upper composite layer is grouped above lower red and leaves a transparent hole revealing lower red at the exact probes",
            "paints=" +
            paints.length().to_string() +
            " model=" +
            (if model_ok { "ok" } else { "fail" }) +
            " x1=" +
            v4_pixel_text_tuple(x1) +
            " x4=" +
            v4_pixel_text_tuple(x4) +
            " x9=" +
            v4_pixel_text_tuple(x9),
            model_ok && pixel_ok,
          )
        }
      }
  }
}

///|
fn v4_add_clip_transform_composite_case(
  cases : Array[TextV4Case],
) -> Unit raise {
  let bytes = v4_clip_transform_font()
  match @sun_text.FontFace::from_bytes(bytes) {
    Err(_) =>
      v4_add_case(
        cases, "color.v4.composite.clip_transform", "color", "PaintTransform dx=+3 -> PaintComposite SRC_OVER (green right-half source over red left-half backdrop)",
        "inherited translation applies to both operands and clips; moved pixels and outside background are exact",
        "face parse failed", false,
      )
    Ok(face) =>
      match face.get_color_glyph(1) {
        Err(_) =>
          v4_add_case(
            cases, "color.v4.composite.clip_transform", "color", "PaintTransform dx=+3 -> PaintComposite SRC_OVER",
            "moved clipped pixels and outside background", "color glyph failed",
            false,
          )
        Ok(glyph) => {
          let paints = glyph.get_paints()
          let nodes = glyph.get_paint_nodes()
          let model_ok = glyph.has_color_composites() &&
            paints.length() == 2 &&
            v4_single_composite_node_ok(nodes, 3, 0, 1) &&
            v4_single_clip_paint_ok(paints[0], 3, 196608, 196608) &&
            v4_single_clip_paint_ok(paints[1], 4, 196608, 196608)
          let background : (Int32, Int32, Int32, Int32) = (255, 255, 255, 255)
          let x1 = v4_rendered_pixel(bytes, "A", 1)
          let x4 = v4_rendered_pixel(bytes, "A", 4)
          let x10 = v4_rendered_pixel(bytes, "A", 10)
          let x15 = v4_rendered_pixel(bytes, "A", 15)
          let pixel_ok = v4_pixel_matches(x1, background) &&
            v4_pixel_matches(x4, (255, 0, 0, 255)) &&
            v4_pixel_matches(x10, (0, 255, 0, 255)) &&
            v4_pixel_matches(x15, background)
          v4_add_case(
            cases,
            "color.v4.composite.clip_transform",
            "color",
            "PaintTransform dx=+3 -> PaintComposite SRC_OVER with source PaintGlyph right-half green and backdrop PaintGlyph left-half red",
            "the accumulated transform shifts both composite operands and their clips by +3 units, red occupies x=3..8 and green x=8..13 with untouched background outside",
            "paints=" +
            paints.length().to_string() +
            " model=" +
            (if model_ok { "ok" } else { "fail" }) +
            " x1=" +
            v4_pixel_text_tuple(x1) +
            " x4=" +
            v4_pixel_text_tuple(x4) +
            " x10=" +
            v4_pixel_text_tuple(x10) +
            " x15=" +
            v4_pixel_text_tuple(x15),
            model_ok && pixel_ok,
          )
        }
      }
  }
}

///|
fn v4_add_composite_reuse_case(cases : Array[TextV4Case]) -> Unit raise {
  let bytes = v4_composite_reuse_font()
  match @sun_text.FontFace::from_bytes(bytes) {
    Err(_) =>
      v4_add_case(
        cases, "color.v4.colr_glyph.composite_component", "color", "PaintGlyph left-half clip -> PaintColrGlyph glyph 6 whose root is PaintComposite SRC_OVER",
        "indirect reuse of a composite component keeps the outer clip on both operands and renders blue-over-green inside x=0..5",
        "face parse failed", false,
      )
    Ok(face) =>
      match face.get_color_glyph(1) {
        Err(_) =>
          v4_add_case(
            cases, "color.v4.colr_glyph.composite_component", "color", "PaintColrGlyph reference to a composite component with active outer clip",
            "indirect reuse with inherited clip", "color glyph failed", false,
          )
        Ok(glyph) => {
          let paints = glyph.get_paints()
          let nodes = glyph.get_paint_nodes()
          let model_ok = glyph.has_color_composites() &&
            paints.length() == 2 &&
            v4_single_composite_node_ok(nodes, 3, 0, 1) &&
            v4_paint_model_ok(paints[0], 3, 0, 10, 0, 0) &&
            v4_paint_model_ok(paints[1], 3, 0, 5, 0, 0)
          let x1 = v4_rendered_pixel(bytes, "A", 1)
          let x4 = v4_rendered_pixel(bytes, "A", 4)
          let x6 = v4_rendered_pixel(bytes, "A", 6)
          let background : (Int32, Int32, Int32, Int32) = (255, 255, 255, 255)
          let pixel_ok = v4_pixel_matches(x1, (0, 255, 0, 255)) &&
            v4_pixel_matches(x4, (0, 0, 255, 255)) &&
            v4_pixel_matches(x6, background)
          v4_add_case(
            cases,
            "color.v4.colr_glyph.composite_component",
            "color",
            "PaintGlyph glyph 3 left-half clip -> PaintColrGlyph glyph 6 -> PaintComposite SRC_OVER (blue center source over green full backdrop)",
            "reused composite component resolves under active outer clip; green shows at x=1, blue over green at x=4, and x=6 remains background outside the clip",
            "paints=" +
            paints.length().to_string() +
            " model=" +
            (if model_ok { "ok" } else { "fail" }) +
            " x1=" +
            v4_pixel_text_tuple(x1) +
            " x4=" +
            v4_pixel_text_tuple(x4) +
            " x6=" +
            v4_pixel_text_tuple(x6),
            model_ok && pixel_ok,
          )
        }
      }
  }
}

///|
fn v4_add_composite_mode_cases(cases : Array[TextV4Case]) -> Unit raise {
  for mode in 0..<13 {
    let bytes = v4_composite_mode_font(mode)
    let overlap = v4_rendered_pixel(bytes, "A", 2)
    let nonoverlap = v4_rendered_pixel(bytes, "A", 7)
    let opaque_backdrop : V4ReferencePixel = {
      red: 255,
      green: 0,
      blue: 0,
      alpha: 255,
    }
    let opaque_source : V4ReferencePixel = {
      red: 0,
      green: 255,
      blue: 0,
      alpha: 255,
    }
    let transparent : V4ReferencePixel = {
      red: 0,
      green: 0,
      blue: 0,
      alpha: 0,
    }
    let overlap_expected = v4_ref_over_white(
      v4_ref_plan_node(v4_ref_composite(mode, opaque_backdrop, opaque_source)),
    )
    let nonoverlap_expected = v4_ref_over_white(
      v4_ref_plan_node(v4_ref_composite(mode, transparent, opaque_source)),
    )
    let partial_backdrop : V4ReferencePixel = {
      red: 255,
      green: 0,
      blue: 0,
      alpha: 191,
    }
    let partial_source : V4ReferencePixel = {
      red: 0,
      green: 255,
      blue: 0,
      alpha: 64,
    }
    let transparent_source : V4ReferencePixel = {
      red: 0,
      green: 255,
      blue: 0,
      alpha: 0,
    }
    let partial_ok = v4_compare_helper_probe(
      mode, partial_backdrop, partial_source,
    )
    let transparent_source_ok = v4_compare_helper_probe(
      mode, partial_backdrop, transparent_source,
    )
    let nonoverlap_partial_ok = v4_compare_helper_probe(
      mode, transparent, partial_source,
    )
    let nonoverlap_transparent_ok = v4_compare_helper_probe(
      mode, transparent, transparent_source,
    )
    let ok = v4_pixel_matches(overlap, overlap_expected) &&
      v4_pixel_matches(nonoverlap, nonoverlap_expected) &&
      partial_ok &&
      transparent_source_ok &&
      nonoverlap_partial_ok &&
      nonoverlap_transparent_ok
    let id = "color.v4.porter_duff.mode" +
      (if mode < 10 { "0" } else { "" }) +
      mode.to_string()
    v4_add_case(
      cases,
      id,
      "color",
      "PaintComposite mode " +
      mode.to_string() +
      " with opaque overlap x=2, transparent-backdrop non-overlap x=7, and partial/transparent helper probes",
      "sRGB-to-linear Porter-Duff/Plus formula, clamp, unpremultiply, rounding and final white-background blend match the independent W3C reference",
      "overlap=" +
      v4_pixel_text_tuple(overlap) +
      " nonoverlap=" +
      v4_pixel_text_tuple(nonoverlap) +
      " partial=" +
      (if partial_ok { "ok" } else { "fail" }) +
      " transparentSource=" +
      (if transparent_source_ok { "ok" } else { "fail" }) +
      " nonoverlapPartial=" +
      (if nonoverlap_partial_ok { "ok" } else { "fail" }) +
      " nonoverlapTransparent=" +
      (if nonoverlap_transparent_ok { "ok" } else { "fail" }),
      ok,
    )
  }
}

///|
fn v4_add_malformed_cases(cases : Array[TextV4Case]) -> Unit raise {
  let missing_bytes = v4_missing_record_font()
  let mut missing_type = "unexpected"
  let mut missing_model_ok = false
  match @sun_text.FontFace::from_bytes(missing_bytes) {
    Ok(face) =>
      match face.get_color_glyph(1) {
        Err(MissingColorPaintGlyphRecord(glyph_id)) => {
          missing_type = "MissingColorPaintGlyphRecord(" +
            glyph_id.to_string() +
            ")"
          missing_model_ok = glyph_id == 3 &&
            face.has_color_glyphs() &&
            !face.has_valid_color_glyph() &&
            !face.has_color_glyph(1)
        }
        Err(_) => missing_type = "other-error"
        Ok(_) => missing_type = "unexpected-ok"
      }
    Err(_) => missing_type = "parse-error"
  }
  let missing_fallback_ok = v4_fallback_render_matches_plain(missing_bytes, "A")
  v4_add_case(
    cases,
    "color.v4.malformed.missing_record",
    "color",
    "PaintColrGlyph glyph 3 without a BaseGlyphPaintRecord",
    "missing reused BaseGlyphPaintRecord returns a typed error and the renderer falls back to byte-identical monochrome coverage with no partial color writes",
    "error=" +
    missing_type +
    " fallbackBytesEqual=" +
    (if missing_fallback_ok { "true" } else { "false" }),
    missing_model_ok && missing_fallback_ok,
  )

  let glyph_cycle_bytes = v4_colr_glyph_cycle_font()
  let mut glyph_cycle_type = "unexpected"
  let mut glyph_cycle_model_ok = false
  match @sun_text.FontFace::from_bytes(glyph_cycle_bytes) {
    Ok(face) =>
      match face.get_color_glyph(1) {
        Err(ColorPaintGlyphCycle(glyph_id)) => {
          glyph_cycle_type = "ColorPaintGlyphCycle(" +
            glyph_id.to_string() +
            ")"
          glyph_cycle_model_ok = glyph_id == 1 &&
            face.has_color_glyphs() &&
            !face.has_valid_color_glyph() &&
            !face.has_color_glyph(1)
        }
        Err(_) => glyph_cycle_type = "other-error"
        Ok(_) => glyph_cycle_type = "unexpected-ok"
      }
    Err(_) => glyph_cycle_type = "parse-error"
  }
  let glyph_cycle_fallback_ok = v4_fallback_render_matches_plain(
    glyph_cycle_bytes, "A",
  )
  v4_add_case(
    cases,
    "color.v4.malformed.colr_glyph_cycle",
    "color",
    "PaintColrGlyph glyph 1 referencing the root BaseGlyphPaintRecord glyph 1",
    "indirect PaintColrGlyph reuse cycle is detected and returns ColorPaintGlyphCycle before canvas mutation; fallback is monochrome",
    "error=" +
    glyph_cycle_type +
    " fallbackBytesEqual=" +
    (if glyph_cycle_fallback_ok { "true" } else { "false" }),
    glyph_cycle_model_ok && glyph_cycle_fallback_ok,
  )

  let composite_cycle_bytes = v4_composite_cycle_font()
  let mut composite_cycle_type = "unexpected"
  let mut composite_cycle_model_ok = false
  match @sun_text.FontFace::from_bytes(composite_cycle_bytes) {
    Ok(face) =>
      match face.get_color_glyph(1) {
        Err(ColorPaintCycle(offset)) => {
          composite_cycle_type = "ColorPaintCycle(" + offset.to_string() + ")"
          composite_cycle_model_ok = offset == 52 &&
            face.has_color_glyphs() &&
            !face.has_valid_color_glyph() &&
            !face.has_color_glyph(1)
        }
        Err(_) => composite_cycle_type = "other-error"
        Ok(_) => composite_cycle_type = "unexpected-ok"
      }
    Err(_) => composite_cycle_type = "parse-error"
  }
  let composite_cycle_fallback_ok = v4_fallback_render_matches_plain(
    composite_cycle_bytes, "A",
  )
  v4_add_case(
    cases,
    "color.v4.malformed.composite_cycle",
    "color",
    "PaintComposite source PaintColrLayers child offset points back to the root composite at COLR offset 52",
    "PaintComposite cycle through PaintColrLayers is detected as ColorPaintCycle(52) before canvas mutation; fallback is monochrome",
    "error=" +
    composite_cycle_type +
    " fallbackBytesEqual=" +
    (if composite_cycle_fallback_ok { "true" } else { "false" }),
    composite_cycle_model_ok && composite_cycle_fallback_ok,
  )

  let zero_bytes = v4_invalid_source_zero_font()
  let mut zero_type = "unexpected"
  let mut zero_model_ok = false
  match @sun_text.FontFace::from_bytes(zero_bytes) {
    Ok(face) =>
      match face.get_color_glyph(1) {
        Err(InvalidColorPaintOffset(rel, table_length)) => {
          zero_type = "InvalidColorPaintOffset(" +
            rel.to_string() +
            "," +
            table_length.to_string() +
            ")"
          zero_model_ok = rel == 0 &&
            table_length > 0 &&
            face.has_color_glyphs() &&
            !face.has_valid_color_glyph() &&
            !face.has_color_glyph(1)
        }
        Err(_) => zero_type = "other-error"
        Ok(_) => zero_type = "unexpected-ok"
      }
    Err(_) => zero_type = "parse-error"
  }
  let oob_bytes = v4_invalid_backdrop_oob_font()
  let mut oob_type = "unexpected"
  let mut oob_model_ok = false
  match @sun_text.FontFace::from_bytes(oob_bytes) {
    Ok(face) =>
      match face.get_color_glyph(1) {
        Err(InvalidColorPaintOffset(rel, table_length)) => {
          oob_type = "InvalidColorPaintOffset(" +
            rel.to_string() +
            "," +
            table_length.to_string() +
            ")"
          oob_model_ok = rel == 999999 &&
            table_length > 0 &&
            face.has_color_glyphs() &&
            !face.has_valid_color_glyph() &&
            !face.has_color_glyph(1)
        }
        Err(_) => oob_type = "other-error"
        Ok(_) => oob_type = "unexpected-ok"
      }
    Err(_) => oob_type = "parse-error"
  }
  let zero_fallback_ok = v4_fallback_render_matches_plain(zero_bytes, "A")
  let oob_fallback_ok = v4_fallback_render_matches_plain(oob_bytes, "A")
  v4_add_case(
    cases,
    "color.v4.malformed.invalid_offset",
    "color",
    "PaintComposite source Offset24=0 and backdrop Offset24=999999 beyond the COLR table",
    "zero and out-of-bounds composite offsets return InvalidColorPaintOffset before canvas mutation; both fall back to byte-identical monochrome coverage",
    "zero=" +
    zero_type +
    "/" +
    (if zero_fallback_ok { "fallback-ok" } else { "fallback-fail" }) +
    " oob=" +
    oob_type +
    "/" +
    (if oob_fallback_ok { "fallback-ok" } else { "fallback-fail" }),
    zero_model_ok && oob_model_ok && zero_fallback_ok && oob_fallback_ok,
  )

  let depth_bytes = v4_depth_font(32)
  let mut depth_type = "unexpected"
  let mut depth_model_ok = false
  match @sun_text.FontFace::from_bytes(depth_bytes) {
    Ok(face) =>
      match face.get_color_glyph(1) {
        Err(ColorPaintDepthExceeded(depth)) => {
          depth_type = "ColorPaintDepthExceeded(" + depth.to_string() + ")"
          depth_model_ok = depth == 32 &&
            face.has_color_glyphs() &&
            !face.has_valid_color_glyph() &&
            !face.has_color_glyph(1)
        }
        Err(_) => depth_type = "other-error"
        Ok(_) => depth_type = "unexpected-ok"
      }
    Err(_) => depth_type = "parse-error"
  }
  let depth_fallback_ok = v4_fallback_render_matches_plain(depth_bytes, "A")
  v4_add_case(
    cases,
    "color.v4.malformed.depth_overflow",
    "color",
    "32 nested PaintTransform wrappers around a solid leaf, placing the leaf at traversal depth 32",
    "the depth bound returns ColorPaintDepthExceeded(32) before canvas mutation and falls back to byte-identical monochrome coverage",
    "error=" +
    depth_type +
    " fallbackBytesEqual=" +
    (if depth_fallback_ok { "true" } else { "false" }),
    depth_model_ok && depth_fallback_ok,
  )
}

///|
fn v4_add_unsupported_composite_case(
  cases : Array[TextV4Case],
  mode : Int32,
) -> Unit raise {
  let bytes = v4_composite_mode_font(mode)
  let mut error_type = "unexpected"
  let mut model_ok = false
  match @sun_text.FontFace::from_bytes(bytes) {
    Ok(face) =>
      match face.get_color_glyph(1) {
        Err(UnsupportedColorCompositeMode(error_mode)) => {
          error_type = "UnsupportedColorCompositeMode(" +
            error_mode.to_string() +
            ")"
          model_ok = error_mode == mode &&
            face.has_color_glyphs() &&
            !face.has_valid_color_glyph() &&
            !face.has_color_glyph(1)
        }
        Err(_) => error_type = "other-error"
        Ok(_) => error_type = "unexpected-ok"
      }
    Err(_) => error_type = "parse-error"
  }
  let fallback_ok = v4_fallback_render_matches_plain(bytes, "A")
  let pixel = v4_rendered_pixel(bytes, "A", 2)
  v4_add_case(
    cases,
    "color.v4.unsupported.mode" + mode.to_string(),
    "color",
    "PaintComposite mode " +
    mode.to_string() +
    " (bounded contract mode 0..12 only) with opaque source/backdrop subgraphs",
    "separable/non-separable blend modes 13..27 are explicitly unsupported, fail closed with UnsupportedColorCompositeMode and render byte-identical monochrome fallback without partial color writes",
    "error=" +
    error_type +
    " fallbackBytesEqual=" +
    (if fallback_ok { "true" } else { "false" }) +
    " x2=" +
    v4_pixel_text_tuple(pixel),
    model_ok && fallback_ok,
  )
}

///|
priv struct V4RepeatFixture {
  label : String
  bytes : Bytes
  text : String
}

///|
fn v4_repeat_fixtures() -> Array[V4RepeatFixture] {
  let fixtures : Array[V4RepeatFixture] = [
    { label: "reuse-A", bytes: v4_reuse_font(), text: "A", },
    { label: "reuse-B", bytes: v4_reuse_font(), text: "B", },
  ]
  for mode in 0..<13 {
    fixtures.push({
      label: "mode" + mode.to_string(),
      bytes: v4_composite_mode_font(mode),
      text: "A",
    })
  }
  fixtures.push({
    label: "layers-src_out",
    bytes: v4_layers_composite_font(7),
    text: "A",
  })
  fixtures.push({
    label: "layers-src_in",
    bytes: v4_layers_composite_font(5),
    text: "A",
  })
  fixtures.push({
    label: "clip-transform",
    bytes: v4_clip_transform_font(),
    text: "A",
  })
  fixtures.push({
    label: "composite-reuse",
    bytes: v4_composite_reuse_font(),
    text: "A",
  })
  fixtures.push({
    label: "missing-record",
    bytes: v4_missing_record_font(),
    text: "A",
  })
  fixtures.push({
    label: "glyph-cycle",
    bytes: v4_colr_glyph_cycle_font(),
    text: "A",
  })
  fixtures.push({
    label: "composite-cycle",
    bytes: v4_composite_cycle_font(),
    text: "A",
  })
  fixtures.push({
    label: "zero-offset",
    bytes: v4_invalid_source_zero_font(),
    text: "A",
  })
  fixtures.push({
    label: "oob-offset",
    bytes: v4_invalid_backdrop_oob_font(),
    text: "A",
  })
  fixtures.push({
    label: "depth-overflow",
    bytes: v4_depth_font(32),
    text: "A",
  })
  fixtures.push({
    label: "unsupported-mode13",
    bytes: v4_composite_mode_font(13),
    text: "A",
  })
  fixtures.push({
    label: "unsupported-mode27",
    bytes: v4_composite_mode_font(27),
    text: "A",
  })
  fixtures
}

///|
fn v4_repeat_pixel_bytes_ok(fixtures : Array[V4RepeatFixture]) -> Bool raise {
  let mut ok = true
  for fixture in fixtures {
    let (first_frames, first_unsupported) = v4_render_text_frames(
      "tests/text_v4",
      fixture.bytes,
      fixture.text,
      48.0,
    )
    let (second_frames, second_unsupported) = v4_render_text_frames(
      "tests/text_v4",
      fixture.bytes,
      fixture.text,
      48.0,
    )
    if first_frames.length() != 1 ||
      second_frames.length() != 1 ||
      first_unsupported != 0 ||
      second_unsupported != 0 {
      ok = false
    } else if first_frames[0].bytes() != second_frames[0].bytes() {
      ok = false
    }
  }
  ok
}

///|
fn v4_case_payload_equal(first : TextV4Case, second : TextV4Case) -> Bool {
  first.id == second.id &&
  first.category == second.category &&
  first.input == second.input &&
  first.expected_invariant == second.expected_invariant &&
  first.observed == second.observed &&
  first.passed == second.passed
}

///|
fn v4_case_payloads_equal(
  first : Array[TextV4Case],
  second : Array[TextV4Case],
) -> Bool {
  if first.length() != second.length() {
    return false
  }
  for index in 0..<first.length() {
    if !v4_case_payload_equal(first[index], second[index]) {
      return false
    }
  }
  true
}

///|
fn v4_add_repeatability_case(cases : Array[TextV4Case]) -> Unit raise {
  let fixtures = v4_repeat_fixtures()
  let pixels_ok = v4_repeat_pixel_bytes_ok(fixtures)
  let first_cases : Array[TextV4Case] = []
  v4_add_stable_color_cases(first_cases)
  let second_cases : Array[TextV4Case] = []
  v4_add_stable_color_cases(second_cases)
  let payloads_ok = v4_case_payloads_equal(first_cases, second_cases)
  let report_ok = text_v4_report_json(first_cases) ==
    text_v4_report_json(second_cases)
  let summary_ok = text_v4_report_markdown(first_cases) ==
    text_v4_report_markdown(second_cases)
  v4_add_case(
    cases,
    "color.v4.repeatability",
    "color",
    "fresh faces/renderers rendering the stable COLR v4 fixtures twice; stable case payloads serialized twice",
    "pixel bytes, case payloads, JSON reports and Markdown summaries reproduce byte-identically across fresh renderings/builds",
    "fixtures=" +
    fixtures.length().to_string() +
    " pixelBytesEqual=" +
    (if pixels_ok { "true" } else { "false" }) +
    " casePayloadsEqual=" +
    (if payloads_ok { "true" } else { "false" }) +
    " reportJsonEqual=" +
    (if report_ok { "true" } else { "false" }) +
    " summaryMarkdownEqual=" +
    (if summary_ok { "true" } else { "false" }),
    pixels_ok && payloads_ok && report_ok && summary_ok,
  )
}

///|
pub fn v4_add_color_cases(cases : Array[TextV4Case]) -> Unit raise {
  v4_add_stable_color_cases(cases)
  v4_add_repeatability_case(cases)
}

///|
fn v4_add_stable_color_cases(cases : Array[TextV4Case]) -> Unit raise {
  v4_add_colr_glyph_reuse_case(cases)
  v4_add_layers_composite_case(cases, 7, "color.v4.layers.src_out")
  v4_add_layers_composite_case(cases, 5, "color.v4.layers.src_in")
  v4_add_clip_transform_composite_case(cases)
  v4_add_composite_reuse_case(cases)
  v4_add_composite_mode_cases(cases)
  v4_add_malformed_cases(cases)
  v4_add_unsupported_composite_case(cases, 13)
  v4_add_unsupported_composite_case(cases, 27)
}
