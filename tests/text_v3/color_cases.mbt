///|
fn v3_fixed_raw(value : Double) -> Int32 {
  (value * 65536.0).round().to_int()
}

///|
fn v3_add_transform_solid_case(cases : Array[TextV3Case]) -> Unit raise {
  let child = v3_paint_glyph(3, v3_paint_solid(0, 16384))
  let root = v3_paint_transform(child, 65536, 0, 0, 65536, 327680, 0)
  let bytes = v3_color_font(v3_colr_v1_root_paint(root))
  match @sun_text.FontFace::from_bytes(bytes) {
    Ok(face) => {
      let mut model_ok = face.has_color_glyphs() &&
        face.has_valid_color_glyph() &&
        face.has_color_glyph(1) &&
        face.color_glyph_count() == 1 &&
        face.color_palette_count() == 1
      let mut model_text = "missing"
      match face.get_color_glyph(1) {
        Ok(glyph) => {
          let paints = glyph.get_paints()
          if glyph.is_paint_glyph() && paints.length() == 1 {
            let paint = paints[0]
            let clips = paint.get_clips()
            let transform = paint.get_transform()
            if clips.length() == 1 {
              let clip = clips[0]
              let clip_transform = clip.get_transform()
              let transform_ok = v3_fixed_raw(transform.get_xx()) == 65536 &&
                v3_fixed_raw(transform.get_yx()) == 0 &&
                v3_fixed_raw(transform.get_xy()) == 0 &&
                v3_fixed_raw(transform.get_yy()) == 65536 &&
                v3_fixed_raw(transform.get_dx()) == 327680 &&
                v3_fixed_raw(transform.get_dy()) == 0 &&
                v3_fixed_raw(clip_transform.get_dx()) == 327680 &&
                v3_fixed_raw(clip_transform.get_dy()) == 0
              model_ok = model_ok &&
                paint.get_paint_format() == 2 &&
                clips[0].get_glyph_id() == 3 &&
                transform_ok
              model_text = "paints=1 format=" +
                paint.get_paint_format().to_string() +
                " clipGlyph=" +
                clip.get_glyph_id().to_string() +
                " dxRaw=" +
                v3_fixed_raw(transform.get_dx()).to_string() +
                " clipDxRaw=" +
                v3_fixed_raw(clip_transform.get_dx()).to_string()
            } else {
              model_ok = false
            }
          } else {
            model_ok = false
          }
        }
        Err(_) => model_ok = false
      }
      let (frames, unsupported) = v3_render_text_frames(
        "v3-transform", bytes, "A", 48.0,
      )
      match frames.last() {
        Some(frame) => {
          let (red, green, blue, _) = v3_pixel(frame, 7, 7)
          let (bg_red, bg_green, bg_blue, _) = v3_pixel(frame, 2, 7)
          let pixel_ok = red > 240 &&
            green < 20 &&
            blue < 20 &&
            bg_red > 250 &&
            bg_green > 250 &&
            bg_blue > 250 &&
            unsupported == 0
          text_v3_add_case(
            cases,
            "color.v1.transform_solid",
            "color",
            "COLR v1 PaintTransform dx=+5 -> PaintGlyph glyph 3 -> PaintSolid red",
            "translation moves the clipped half-box from 0..5 to 5..10 and resolves one solid paint leaf",
            "model=" +
            model_text +
            " moved=" +
            v3_pixel_text(frame, 7, 7) +
            " original=" +
            v3_pixel_text(frame, 2, 7) +
            " unsupported=" +
            unsupported.to_string(),
            model_ok && pixel_ok,
          )
        }
        None =>
          text_v3_add_case(
            cases, "color.v1.transform_solid", "color", "COLR v1 PaintTransform dx=+5",
            "translation moves the clipped half-box from 0..5 to 5..10", "no frame",
            false,
          )
      }
    }
    Err(_) =>
      text_v3_add_case(
        cases, "color.v1.transform_solid", "color", "COLR v1 PaintTransform dx=+5",
        "translation moves the clipped half-box from 0..5 to 5..10", "face parse failed",
        false,
      )
  }
}

///|
fn v3_add_linear_gradient_case(cases : Array[TextV3Case]) -> Unit raise {
  let paint = v3_paint_glyph(
    2,
    v3_paint_linear(0, 5, 10, 5, 5, 5, 0, [(0, 0, 16384), (16384, 2, 16384)]),
  )
  let bytes = v3_color_font(v3_colr_v1_root_paint(paint))
  match @sun_text.FontFace::from_bytes(bytes) {
    Ok(face) => {
      let mut model_ok = face.has_color_glyph(1)
      let mut model_text = "missing"
      match face.get_color_glyph(1) {
        Ok(glyph) => {
          let paints = glyph.get_paints()
          if glyph.is_paint_glyph() && paints.length() == 1 {
            let leaf = paints[0]
            let stops = leaf.get_stops()
            let clips = leaf.get_clips()
            match leaf.get_geometry() {
              @sun_text.ColorGlyphPaintGeometry::LinearGradient(linear) => {
                let geometry_ok = linear.get_x0() == 0.0 &&
                  linear.get_y0() == 5.0 &&
                  linear.get_x1() == 10.0 &&
                  linear.get_y1() == 5.0 &&
                  linear.get_x2() == 5.0 &&
                  linear.get_y2() == 5.0
                model_ok = model_ok &&
                  geometry_ok &&
                  leaf.get_paint_format() == 4 &&
                  stops.length() == 2 &&
                  stops[0].get_offset() == 0.0 &&
                  stops[1].get_offset() == 1.0 &&
                  stops[0].get_alpha().to_int() == 255 &&
                  stops[1].get_alpha().to_int() == 255 &&
                  clips.length() == 1 &&
                  clips[0].get_glyph_id() == 2
                model_text = "format=" +
                  leaf.get_paint_format().to_string() +
                  " p0=" +
                  linear.get_x0().to_string() +
                  "," +
                  linear.get_y0().to_string() +
                  " p1=" +
                  linear.get_x1().to_string() +
                  "," +
                  linear.get_y1().to_string() +
                  " stops=" +
                  stops.length().to_string()
              }
              _ => model_ok = false
            }
          } else {
            model_ok = false
          }
        }
        Err(_) => model_ok = false
      }
      let (frames, unsupported) = v3_render_text_frames(
        "v3-linear", bytes, "A", 48.0,
      )
      match frames.last() {
        Some(frame) => {
          let (lred, lgreen, lblue, _) = v3_pixel(frame, 2, 7)
          let (rred, rgreen, rblue, _) = v3_pixel(frame, 7, 7)
          let pixel_ok = lred > 150 &&
            lgreen < 20 &&
            lblue < 110 &&
            rred < 110 &&
            rgreen < 20 &&
            rblue > 150 &&
            unsupported == 0
          text_v3_add_case(
            cases,
            "color.v1.linear_gradient",
            "color",
            "COLR v1 PaintLinearGradient p0=(0,5) p1=(10,5), red@0 -> blue@1",
            "linear shader is mapped through font design coordinates and left/right pixels follow the stop ramp",
            "model=" +
            model_text +
            " left=" +
            v3_pixel_text(frame, 2, 7) +
            " right=" +
            v3_pixel_text(frame, 7, 7) +
            " unsupported=" +
            unsupported.to_string(),
            model_ok && pixel_ok,
          )
        }
        None =>
          text_v3_add_case(
            cases, "color.v1.linear_gradient", "color", "COLR v1 PaintLinearGradient",
            "left/right pixels follow the red-to-blue stop ramp", "no frame", false,
          )
      }
    }
    Err(_) =>
      text_v3_add_case(
        cases, "color.v1.linear_gradient", "color", "COLR v1 PaintLinearGradient",
        "left/right pixels follow the red-to-blue stop ramp", "face parse failed",
        false,
      )
  }
}

///|
fn v3_add_radial_gradient_case(cases : Array[TextV3Case]) -> Unit raise {
  let paint = v3_paint_glyph(
    2,
    v3_paint_radial(4, 5, 4, 4, 5, 4, 0, [(0, 0, 16384), (16384, 2, 16384)]),
  )
  let bytes = v3_color_font(v3_colr_v1_root_paint(paint))
  match @sun_text.FontFace::from_bytes(bytes) {
    Ok(face) => {
      let mut model_ok = face.has_color_glyph(1)
      let mut model_text = "missing"
      match face.get_color_glyph(1) {
        Ok(glyph) => {
          let paints = glyph.get_paints()
          if glyph.is_paint_glyph() && paints.length() == 1 {
            let leaf = paints[0]
            let stops = leaf.get_stops()
            match leaf.get_geometry() {
              @sun_text.ColorGlyphPaintGeometry::RadialGradient(radial) => {
                let geometry_ok = radial.get_x0() == 4.0 &&
                  radial.get_y0() == 5.0 &&
                  radial.get_radius0() == 4.0 &&
                  radial.get_x1() == 4.0 &&
                  radial.get_y1() == 5.0 &&
                  radial.get_radius1() == 4.0
                model_ok = model_ok &&
                  geometry_ok &&
                  leaf.get_paint_format() == 6 &&
                  stops.length() == 2 &&
                  stops[0].get_offset() == 0.0 &&
                  stops[1].get_offset() == 1.0
                model_text = "format=" +
                  leaf.get_paint_format().to_string() +
                  " circles=2 radius0=" +
                  radial.get_radius0().to_string() +
                  " radius1=" +
                  radial.get_radius1().to_string() +
                  " center0=" +
                  radial.get_x0().to_string() +
                  "," +
                  radial.get_y0().to_string() +
                  " center1=" +
                  radial.get_x1().to_string() +
                  "," +
                  radial.get_y1().to_string() +
                  " stops=" +
                  stops.length().to_string()
              }
              _ => model_ok = false
            }
          } else {
            model_ok = false
          }
        }
        Err(_) => model_ok = false
      }
      let (frames, unsupported) = v3_render_text_frames(
        "v3-radial", bytes, "A", 48.0,
      )
      match frames.last() {
        Some(frame) => {
          let (nred, ngreen, nblue, _) = v3_pixel(frame, 4, 7)
          let (cred, cgreen, cblue, _) = v3_pixel(frame, 8, 4)
          let pixel_ok = nred > 180 &&
            ngreen < 60 &&
            nblue < 80 &&
            cred < 60 &&
            cgreen < 40 &&
            cblue > 220 &&
            unsupported == 0
          text_v3_add_case(
            cases,
            "color.v1.radial_gradient",
            "color",
            "COLR v1 PaintRadialGradient two coincident circles center=(4,5) r=4, red@0 -> blue@1",
            "coincident radial circles render near-center red and far-corner blue",
            "model=" +
            model_text +
            " near=" +
            v3_pixel_text(frame, 4, 7) +
            " far=" +
            v3_pixel_text(frame, 8, 4) +
            " unsupported=" +
            unsupported.to_string(),
            model_ok && pixel_ok,
          )
        }
        None =>
          text_v3_add_case(
            cases, "color.v1.radial_gradient", "color", "COLR v1 PaintRadialGradient",
            "coincident radial circles render near-center red and far-corner blue",
            "no frame", false,
          )
      }
    }
    Err(_) =>
      text_v3_add_case(
        cases, "color.v1.radial_gradient", "color", "COLR v1 PaintRadialGradient",
        "coincident radial circles render near-center red and far-corner blue", "face parse failed",
        false,
      )
  }
}

///|
fn v3_add_sweep_gradient_case(cases : Array[TextV3Case]) -> Unit raise {
  let paint = v3_paint_glyph(
    2,
    v3_paint_sweep(5, 5, -16384, 8192, 0, [
      (0, 0, 16384),
      (8192, 1, 16384),
      (16384, 2, 16384),
    ]),
  )
  let bytes = v3_color_font(v3_colr_v1_root_paint(paint))
  match @sun_text.FontFace::from_bytes(bytes) {
    Ok(face) => {
      let mut model_ok = face.has_color_glyph(1)
      let mut model_text = "missing"
      match face.get_color_glyph(1) {
        Ok(glyph) => {
          let paints = glyph.get_paints()
          if glyph.is_paint_glyph() && paints.length() == 1 {
            let leaf = paints[0]
            let stops = leaf.get_stops()
            match leaf.get_geometry() {
              @sun_text.ColorGlyphPaintGeometry::SweepGradient(sweep) => {
                let angles = sweep.get_start_angle() == 0.0 &&
                  sweep.get_end_angle() == 270.0
                model_ok = model_ok &&
                  angles &&
                  sweep.get_center_x() == 5.0 &&
                  sweep.get_center_y() == 5.0 &&
                  leaf.get_paint_format() == 8 &&
                  stops.length() == 3 &&
                  stops[0].get_offset() == 0.0 &&
                  stops[1].get_offset() == 0.5 &&
                  stops[2].get_offset() == 1.0
                model_text = "format=" +
                  leaf.get_paint_format().to_string() +
                  " center=" +
                  sweep.get_center_x().to_string() +
                  "," +
                  sweep.get_center_y().to_string() +
                  " angles=" +
                  sweep.get_start_angle().to_string() +
                  ".." +
                  sweep.get_end_angle().to_string() +
                  " stops=" +
                  stops.length().to_string()
              }
              _ => model_ok = false
            }
          } else {
            model_ok = false
          }
        }
        Err(_) => model_ok = false
      }
      let (frames, unsupported) = v3_render_text_frames(
        "v3-sweep", bytes, "A", 48.0,
      )
      match frames.last() {
        Some(frame) => {
          let (red_r, red_g, red_b, _) = v3_pixel(frame, 7, 7)
          let (blue_r, blue_g, blue_b, _) = v3_pixel(frame, 3, 11)
          let pixel_ok = red_r > 220 &&
            red_g < 50 &&
            red_b < 40 &&
            blue_r < 60 &&
            blue_g < 90 &&
            blue_b > 190 &&
            unsupported == 0
          text_v3_add_case(
            cases,
            "color.v1.sweep_gradient",
            "color",
            "COLR v1 PaintSweepGradient center=(5,5) 0..270deg, red@0 green@0.5 blue@1",
            "biased F2DOT14 angles decode to 0..270 degrees and sample red near 11deg and blue near 247deg",
            "model=" +
            model_text +
            " red_probe=" +
            v3_pixel_text(frame, 7, 7) +
            " blue_probe=" +
            v3_pixel_text(frame, 3, 11) +
            " unsupported=" +
            unsupported.to_string(),
            model_ok && pixel_ok,
          )
        }
        None =>
          text_v3_add_case(
            cases, "color.v1.sweep_gradient", "color", "COLR v1 PaintSweepGradient",
            "0..270 degree sweep samples red near 11deg and blue near 239deg", "no frame",
            false,
          )
      }
    }
    Err(_) =>
      text_v3_add_case(
        cases, "color.v1.sweep_gradient", "color", "COLR v1 PaintSweepGradient",
        "0..270 degree sweep samples red near 11deg and blue near 239deg", "face parse failed",
        false,
      )
  }
}

///|
fn v3_add_paint_layers_case(cases : Array[TextV3Case]) -> Unit raise {
  let red_full = v3_paint_glyph(2, v3_paint_solid(0, 16384))
  let blue_half = v3_paint_glyph(5, v3_paint_solid(2, 8192))
  let colr = v3_paint_colr_layers([red_full, blue_half])
  let bytes = v3_color_font(colr)
  match @sun_text.FontFace::from_bytes(bytes) {
    Ok(face) => {
      let mut model_ok = face.has_color_glyph(1)
      let mut model_text = "missing"
      match face.get_color_glyph(1) {
        Ok(glyph) => {
          let paints = glyph.get_paints()
          if glyph.is_paint_glyph() && paints.length() == 2 {
            let first_clips = paints[0].get_clips()
            let second_clips = paints[1].get_clips()
            let first_stops = paints[0].get_stops()
            let second_stops = paints[1].get_stops()
            let layers_ok = first_clips.length() == 1 &&
              second_clips.length() == 1 &&
              first_clips[0].get_glyph_id() == 2 &&
              second_clips[0].get_glyph_id() == 5 &&
              first_stops.length() == 1 &&
              second_stops.length() == 1 &&
              first_stops[0].get_alpha().to_int() == 255 &&
              second_stops[0].get_alpha().to_int() == 128
            model_ok = model_ok &&
              layers_ok &&
              paints[0].get_paint_format() == 2 &&
              paints[1].get_paint_format() == 2
            model_text = "paints=2 clipGlyphs=" +
              first_clips[0].get_glyph_id().to_string() +
              "," +
              second_clips[0].get_glyph_id().to_string() +
              " alphas=" +
              first_stops[0].get_alpha().to_int().to_string() +
              "," +
              second_stops[0].get_alpha().to_int().to_string()
          } else {
            model_ok = false
          }
        }
        Err(_) => model_ok = false
      }
      let (frames, unsupported) = v3_render_text_frames(
        "v3-layers", bytes, "A", 48.0,
      )
      match frames.last() {
        Some(frame) => {
          let (edge_red, _, edge_blue, _) = v3_pixel(frame, 1, 7)
          let (mid_red, mid_green, mid_blue, _) = v3_pixel(frame, 5, 7)
          let (right_red, _, right_blue, _) = v3_pixel(frame, 9, 7)
          let pixel_ok = edge_red > 240 &&
            edge_blue < 20 &&
            mid_red > 100 &&
            mid_red < 160 &&
            mid_green < 20 &&
            mid_blue > 100 &&
            mid_blue < 160 &&
            right_red > 240 &&
            right_blue < 20 &&
            unsupported == 0
          text_v3_add_case(
            cases,
            "color.v1.paint_colr_layers_alpha",
            "color",
            "COLR v1 PaintColrLayers: glyph 2 red@1.0 below glyph 5 blue@0.5",
            "LayerList paints bottom-up, alpha 0.5 blends blue over red in the overlap, and glyph 2 edges stay red",
            "model=" +
            model_text +
            " edge=" +
            v3_pixel_text(frame, 1, 7) +
            " overlap=" +
            v3_pixel_text(frame, 5, 7) +
            " right=" +
            v3_pixel_text(frame, 9, 7) +
            " unsupported=" +
            unsupported.to_string(),
            model_ok && pixel_ok,
          )
        }
        None =>
          text_v3_add_case(
            cases, "color.v1.paint_colr_layers_alpha", "color", "COLR v1 PaintColrLayers",
            "LayerList paints bottom-up with alpha compositing", "no frame", false,
          )
      }
    }
    Err(_) =>
      text_v3_add_case(
        cases, "color.v1.paint_colr_layers_alpha", "color", "COLR v1 PaintColrLayers",
        "LayerList paints bottom-up with alpha compositing", "face parse failed",
        false,
      )
  }
}

///|
fn v3_add_foreground_solid_case(cases : Array[TextV3Case]) -> Unit raise {
  let paint = v3_paint_glyph(3, v3_paint_solid(0xFFFF, 16384))
  let bytes = v3_color_font(v3_colr_v1_root_paint(paint))
  match @sun_text.FontFace::from_bytes(bytes) {
    Ok(face) => {
      let mut model_ok = face.has_color_glyph(1)
      let mut model_text = "missing"
      match face.get_color_glyph(1) {
        Ok(glyph) => {
          let paints = glyph.get_paints()
          if paints.length() == 1 {
            let leaf = paints[0]
            let stops = leaf.get_stops()
            if stops.length() == 1 {
              let stop = stops[0]
              model_ok = model_ok &&
                stop.get_uses_foreground() &&
                stop.get_palette_index() == 0xFFFF &&
                stop.get_alpha().to_int() == 255
              model_text = "palette=" +
                stop.get_palette_index().to_string() +
                " foreground=" +
                (if stop.get_uses_foreground() { "true" } else { "false" }) +
                " alpha=" +
                stop.get_alpha().to_int().to_string()
            } else {
              model_ok = false
            }
          } else {
            model_ok = false
          }
        }
        Err(_) => model_ok = false
      }
      let (frames, unsupported) = v3_render_text_frames(
        "v3-foreground", bytes, "A", 48.0,
      )
      match frames.last() {
        Some(frame) => {
          let (red, green, blue, _) = v3_pixel(frame, 2, 7)
          let (bg_red, bg_green, bg_blue, _) = v3_pixel(frame, 7, 7)
          let pixel_ok = red < 20 &&
            green < 20 &&
            blue < 20 &&
            bg_red > 250 &&
            bg_green > 250 &&
            bg_blue > 250 &&
            unsupported == 0
          text_v3_add_case(
            cases,
            "color.v1.foreground_solid",
            "color",
            "COLR v1 PaintSolid paletteIndex=0xFFFF alpha=1.0 clipped to glyph 3",
            "foreground paint uses the run's black paint and leaves the un-clipped right half white",
            "model=" +
            model_text +
            " painted=" +
            v3_pixel_text(frame, 2, 7) +
            " background=" +
            v3_pixel_text(frame, 7, 7) +
            " unsupported=" +
            unsupported.to_string(),
            model_ok && pixel_ok,
          )
        }
        None =>
          text_v3_add_case(
            cases, "color.v1.foreground_solid", "color", "COLR v1 foreground PaintSolid",
            "foreground paint uses the run paint", "no frame", false,
          )
      }
    }
    Err(_) =>
      text_v3_add_case(
        cases, "color.v1.foreground_solid", "color", "COLR v1 foreground PaintSolid",
        "foreground paint uses the run paint", "face parse failed", false,
      )
  }
}

///|
fn v3_add_malformed_fallback_case(cases : Array[TextV3Case]) -> Unit raise {
  let unsupported_bytes = v3_color_font(
    v3_colr_v1_root_paint([5, 0, 0, 0, 0, 0, 0, 0]),
  )
  let cycle_bytes = v3_color_font(v3_colr_v1_root_paint([10, 0, 0, 0, 0, 3]))
  let mut unsupported_type = "unexpected"
  let mut unsupported_model_ok = false
  match @sun_text.FontFace::from_bytes(unsupported_bytes) {
    Ok(face) =>
      match face.get_color_glyph(1) {
        Err(UnsupportedColorPaintFormat(format)) => {
          unsupported_type = "UnsupportedColorPaintFormat(" +
            format.to_string() +
            ")"
          unsupported_model_ok = format == 5 &&
            face.has_color_glyphs() &&
            !face.has_valid_color_glyph() &&
            !face.has_color_glyph(1)
        }
        Err(_) => unsupported_type = "other-error"
        Ok(_) => unsupported_type = "unexpected-ok"
      }
    Err(_) => unsupported_type = "parse-error"
  }

  let mut cycle_type = "unexpected"
  let mut cycle_model_ok = false
  match @sun_text.FontFace::from_bytes(cycle_bytes) {
    Ok(face) =>
      match face.get_color_glyph(1) {
        Err(ColorPaintCycle(offset)) => {
          cycle_type = "ColorPaintCycle(" + offset.to_string() + ")"
          cycle_model_ok = offset == 44 && !face.has_valid_color_glyph()
        }
        Err(_) => cycle_type = "other-error"
        Ok(_) => cycle_type = "unexpected-ok"
      }
    Err(_) => cycle_type = "parse-error"
  }

  let (frames, unsupported) = v3_render_text_frames(
    "v3-malformed", unsupported_bytes, "A", 48.0,
  )
  match frames.last() {
    Some(frame) => {
      let (red, green, blue, _) = v3_pixel(frame, 2, 7)
      let (right_red, right_green, right_blue, _) = v3_pixel(frame, 7, 7)
      let fallback_ok = red < 20 &&
        green < 20 &&
        blue < 20 &&
        right_red < 20 &&
        right_green < 20 &&
        right_blue < 20 &&
        unsupported == 0
      text_v3_add_case(
        cases,
        "color.v1.malformed_fallback",
        "color",
        "COLR v1 Paint format 5 unsupported | PaintGlyph childOffset=0 cycle",
        "unsupported and cyclic paint graphs return typed errors and the renderer falls back to the monochrome base glyph",
        "unsupported=" +
        unsupported_type +
        " cycle=" +
        cycle_type +
        " left=" +
        v3_pixel_text(frame, 2, 7) +
        " right=" +
        v3_pixel_text(frame, 7, 7) +
        " unsupportedCommands=" +
        unsupported.to_string(),
        unsupported_model_ok && cycle_model_ok && fallback_ok,
      )
    }
    None =>
      text_v3_add_case(
        cases, "color.v1.malformed_fallback", "color", "COLR v1 unsupported and cyclic paints",
        "typed errors and monochrome fallback", "no frame", false,
      )
  }
}

///|
fn v3_add_radial_gradient_two_circle_case(
  cases : Array[TextV3Case],
) -> Unit raise {
  let paint = v3_paint_glyph(
    2,
    v3_paint_radial(2, 5, 1, 8, 5, 4, 0, [(0, 0, 16384), (16384, 2, 16384)]),
  )
  let bytes = v3_color_font(v3_colr_v1_root_paint(paint))
  match @sun_text.FontFace::from_bytes(bytes) {
    Ok(face) => {
      let mut model_ok = face.has_color_glyph(1)
      let mut model_text = "missing"
      match face.get_color_glyph(1) {
        Ok(glyph) => {
          let paints = glyph.get_paints()
          if glyph.is_paint_glyph() && paints.length() == 1 {
            let leaf = paints[0]
            let stops = leaf.get_stops()
            match leaf.get_geometry() {
              @sun_text.ColorGlyphPaintGeometry::RadialGradient(radial) => {
                let geometry_ok = radial.get_x0() == 2.0 &&
                  radial.get_y0() == 5.0 &&
                  radial.get_radius0() == 1.0 &&
                  radial.get_x1() == 8.0 &&
                  radial.get_y1() == 5.0 &&
                  radial.get_radius1() == 4.0
                model_ok = model_ok &&
                  geometry_ok &&
                  leaf.get_paint_format() == 6 &&
                  stops.length() == 2 &&
                  stops[0].get_offset() == 0.0 &&
                  stops[1].get_offset() == 1.0
                model_text = "format=" +
                  leaf.get_paint_format().to_string() +
                  " inner=2,5 r=" +
                  radial.get_radius0().to_string() +
                  " outer=8,5 r=" +
                  radial.get_radius1().to_string() +
                  " stops=" +
                  stops.length().to_string()
              }
              _ => model_ok = false
            }
          } else {
            model_ok = false
          }
        }
        Err(_) => model_ok = false
      }
      let (frames, unsupported) = v3_render_text_frames(
        "v3-radial-two-circle", bytes, "A", 48.0,
      )
      match frames.last() {
        Some(frame) => {
          let (ired, igreen, iblue, _) = v3_pixel(frame, 5, 5)
          let (ored, ogreen, oblue, _) = v3_pixel(frame, 8, 5)
          let pixel_ok = ired >= 110 &&
            ired <= 140 &&
            igreen < 60 &&
            iblue >= 115 &&
            iblue <= 145 &&
            ored >= 50 &&
            ored <= 82 &&
            ogreen < 60 &&
            oblue >= 174 &&
            oblue <= 206 &&
            unsupported == 0
          text_v3_add_case(
            cases,
            "color.v1.radial_gradient_two_circle",
            "color",
            "COLR v1 PaintRadialGradient distinct circles inner=(2,5) r=1 outer=(8,5) r=4, red@0 -> blue@1",
            "distinct radial circles interpolate the gradient locus: device (5,5) samples about (125,0,131) and device (8,5) about (66,0,190), where an outer-circle-only ramp would give (30,0,226) and (93,0,163)",
            "model=" +
            model_text +
            " inner=" +
            v3_pixel_text(frame, 5, 5) +
            " outer=" +
            v3_pixel_text(frame, 8, 5) +
            " unsupported=" +
            unsupported.to_string(),
            model_ok && pixel_ok,
          )
        }
        None =>
          text_v3_add_case(
            cases, "color.v1.radial_gradient_two_circle", "color", "COLR v1 PaintRadialGradient distinct circles",
            "distinct radial circles interpolate the gradient locus", "no frame",
            false,
          )
      }
    }
    Err(_) =>
      text_v3_add_case(
        cases, "color.v1.radial_gradient_two_circle", "color", "COLR v1 PaintRadialGradient distinct circles",
        "distinct radial circles interpolate the gradient locus", "face parse failed",
        false,
      )
  }
}

///|
fn text_v3_add_color_cases(cases : Array[TextV3Case]) -> Unit raise {
  v3_add_transform_solid_case(cases)
  v3_add_linear_gradient_case(cases)
  v3_add_radial_gradient_case(cases)
  v3_add_radial_gradient_two_circle_case(cases)
  v3_add_sweep_gradient_case(cases)
  v3_add_paint_layers_case(cases)
  v3_add_foreground_solid_case(cases)
  v3_add_malformed_fallback_case(cases)
}
