///|
fn text_v5_add_case(
  cases : Array[TextV5Case],
  id : String,
  category : String,
  input : String,
  expected_invariant : String,
  observed : String,
  passed : Bool,
) -> Unit {
  cases.push({ id, category, input, expected_invariant, observed, passed, })
}

///|
fn v5_clip_box_text(box : @sun_text.ColorGlyphClipBox?) -> String {
  match box {
    Some(value) =>
      "xMin=" +
      value.get_x_min().to_string() +
      ",yMin=" +
      value.get_y_min().to_string() +
      ",xMax=" +
      value.get_x_max().to_string() +
      ",yMax=" +
      value.get_y_max().to_string()
    None => "none"
  }
}

///|
fn v5_color_error_tag(error : @sun_text.ColorGlyphError) -> String {
  match error {
    InvalidColorClipListFormat(format) =>
      "InvalidColorClipListFormat(" + format.to_string() + ")"
    InvalidColorClipListRecordCount(count, capacity) =>
      "InvalidColorClipListRecordCount(" +
      count.to_string() +
      "," +
      capacity.to_string() +
      ")"
    InvalidColorClipListWithoutBaseGlyphList =>
      "InvalidColorClipListWithoutBaseGlyphList"
    InvalidColorClipRange(start, end) =>
      "InvalidColorClipRange(" + start.to_string() + "," + end.to_string() + ")"
    UnsortedColorClipRecords => "UnsortedColorClipRecords"
    OverlappingColorClipRecords(previous_end, start) =>
      "OverlappingColorClipRecords(" +
      previous_end.to_string() +
      "," +
      start.to_string() +
      ")"
    InvalidColorClipBoxOffset(offset, table_length) =>
      "InvalidColorClipBoxOffset(" +
      offset.to_string() +
      "," +
      table_length.to_string() +
      ")"
    InvalidColorClipBoxFormat(format) =>
      "InvalidColorClipBoxFormat(" + format.to_string() + ")"
    UnsupportedColorClipBoxVariation(format) =>
      "UnsupportedColorClipBoxVariation(" + format.to_string() + ")"
    InvalidColorClipBoxBounds(x_min, y_min, x_max, y_max) =>
      "InvalidColorClipBoxBounds(" +
      x_min.to_string() +
      "," +
      y_min.to_string() +
      "," +
      x_max.to_string() +
      "," +
      y_max.to_string() +
      ")"
    ColorTableTooShort(tag, length, required) =>
      "ColorTableTooShort(" +
      tag +
      "," +
      length.to_string() +
      "," +
      required.to_string() +
      ")"
    _ => "other"
  }
}

///|
fn v5_clip_box_matches(
  box : @sun_text.ColorGlyphClipBox?,
  x_min : Int32,
  y_min : Int32,
  x_max : Int32,
  y_max : Int32,
) -> Bool {
  match box {
    Some(value) =>
      value.get_x_min() == x_min &&
      value.get_y_min() == y_min &&
      value.get_x_max() == x_max &&
      value.get_y_max() == y_max
    None => false
  }
}

///|
fn v5_is_red(frame : @sun_renderer.SunPixelFrame, x : Int32, y : Int32) -> Bool {
  let (red, green, blue, alpha) = v5_pixel(frame, x, y)
  red > 240 && green < 20 && blue < 20 && alpha == 255
}

///|
fn v5_is_white(
  frame : @sun_renderer.SunPixelFrame,
  x : Int32,
  y : Int32,
) -> Bool {
  let (red, green, blue, alpha) = v5_pixel(frame, x, y)
  red == 255 && green == 255 && blue == 255 && alpha == 255
}

///|
fn v5_is_black(
  frame : @sun_renderer.SunPixelFrame,
  x : Int32,
  y : Int32,
) -> Bool {
  let (red, green, blue, alpha) = v5_pixel(frame, x, y)
  red < 20 && green < 20 && blue < 20 && alpha == 255
}

///|
fn v5_bool_text(value : Bool) -> String {
  if value {
    "true"
  } else {
    "false"
  }
}

///|
fn v5_full_red_glyph_paint() -> Array[Byte] {
  v5_paint_glyph(1, v5_paint_solid(0, 16384))
}

///|
fn v5_add_clipbox_format1_case(cases : Array[TextV5Case]) -> Unit raise {
  let clip_box = v5_clip_box_1(2, 0, 7, 10)
  let clipped_bytes = v5_color_font(
    v5_colr_v1_clip_list(
      [1],
      v5_paint_solid(0, 16384),
      [v5_clip(1, 1, clip_box)],
      1,
      1,
    ),
  )
  let unclipped_bytes = v5_color_font(
    v5_colr_v1_base_only([1], v5_full_red_glyph_paint()),
  )
  match @sun_text.FontFace::from_bytes(clipped_bytes) {
    Ok(face) => {
      let mut model_ok = face.has_valid_color_glyph() && face.has_color_glyph(1)
      let mut model_text = "missing"
      match face.get_color_glyph(1) {
        Ok(glyph) => {
          let paints = glyph.get_paints()
          let box_ok = v5_clip_box_matches(glyph.get_clip_box(), 2, 0, 7, 10)
          model_ok = model_ok &&
            glyph.is_paint_glyph() &&
            paints.length() == 1 &&
            paints[0].get_paint_format() == 2 &&
            box_ok
          model_text = "format=" +
            paints[0].get_paint_format().to_string() +
            " clipBox=" +
            v5_clip_box_text(glyph.get_clip_box())
        }
        Err(_) => model_ok = false
      }
      let (clipped_frames, clipped_unsupported) = v5_render_text_frames(
        "v5-inside", clipped_bytes, "A", 10.0,
      )
      let (unclipped_frames, unclipped_unsupported) = v5_render_text_frames(
        "v5-inside-ref", unclipped_bytes, "A", 10.0,
      )
      match (clipped_frames.last(), unclipped_frames.last()) {
        (Some(clipped), Some(unclipped)) => {
          let inside_match = v5_pixel_text(clipped, 2, 7) ==
            v5_pixel_text(unclipped, 2, 7) &&
            v5_pixel_text(clipped, 6, 7) == v5_pixel_text(unclipped, 6, 7) &&
            v5_is_red(clipped, 2, 7) &&
            v5_is_red(clipped, 6, 7)
          let outside_backdrop = v5_is_white(clipped, 1, 7) &&
            v5_is_white(clipped, 7, 7) &&
            v5_is_red(unclipped, 1, 7) &&
            v5_is_red(unclipped, 7, 7)
          text_v5_add_case(
            cases,
            "color.v5.cliplist.format1_inside",
            "color",
            "COLR v1 ClipList format 1 record [1..1] ClipBox format 1 xMin=2 yMin=0 xMax=7 yMax=10 with unbounded PaintSolid",
            "matched glyph paint is bounded by the design-unit clip box, inside pixels match an unclipped PaintGlyph reference, and outside pixels are the white backdrop",
            "model=" +
            model_text +
            " insideLeft=" +
            v5_pixel_text(clipped, 2, 7) +
            " insideRight=" +
            v5_pixel_text(clipped, 6, 7) +
            " outsideLeft=" +
            v5_pixel_text(clipped, 1, 7) +
            " outsideRight=" +
            v5_pixel_text(clipped, 7, 7) +
            " unsupported=" +
            clipped_unsupported.to_string() +
            "/" +
            unclipped_unsupported.to_string(),
            model_ok &&
            inside_match &&
            outside_backdrop &&
            clipped_unsupported == 0 &&
            unclipped_unsupported == 0,
          )
        }
        _ =>
          text_v5_add_case(
            cases, "color.v5.cliplist.format1_inside", "color", "COLR v1 ClipList format 1 record [1..1] ClipBox format 1",
            "inside pixels match unclipped paint and outside pixels are white", "no frame",
            false,
          )
      }
    }
    Err(_) =>
      text_v5_add_case(
        cases, "color.v5.cliplist.format1_inside", "color", "COLR v1 ClipList format 1 record [1..1] ClipBox format 1",
        "inside pixels match unclipped paint and outside pixels are white", "face parse failed",
        false,
      )
  }
}

///|
fn v5_add_outside_cliplist_case(cases : Array[TextV5Case]) -> Unit raise {
  let clip_box = v5_clip_box_1(2, 0, 7, 10)
  let root = v5_full_red_glyph_paint()
  let with_clip_bytes = v5_color_font_multi(
    v5_colr_v1_clip_list([1, 2], root, [v5_clip(1, 1, clip_box)], 1, 1),
  )
  let without_clip_bytes = v5_color_font_multi(
    v5_colr_v1_base_only([1, 2], root),
  )
  match @sun_text.FontFace::from_bytes(with_clip_bytes) {
    Ok(face) => {
      let mut model_ok = false
      match face.get_color_glyph(2) {
        Ok(glyph) =>
          model_ok = glyph.is_paint_glyph() &&
            v5_clip_box_text(glyph.get_clip_box()) == "none"
        Err(_) => model_ok = false
      }
      let (with_clip_frames, with_unsupported) = v5_render_text_frames(
        "v5-outside", with_clip_bytes, "B", 10.0,
      )
      let (without_clip_frames, without_unsupported) = v5_render_text_frames(
        "v5-outside-ref", without_clip_bytes, "B", 10.0,
      )
      match (with_clip_frames.last(), without_clip_frames.last()) {
        (Some(with_clip), Some(without_clip)) => {
          let frames_equal = v5_frames_equal(with_clip, without_clip)
          let paint_ok = v5_is_red(with_clip, 1, 7) &&
            v5_is_red(with_clip, 8, 7)
          text_v5_add_case(
            cases,
            "color.v5.cliplist.outside_range",
            "color",
            "ClipList record [1..1] while rendering base glyph ID 2 from the same COLR v1 font",
            "glyphs outside all Clip records receive no ClipBox and render identically to the no-ClipList font",
            "clipBox=" +
            "none" +
            " p1=" +
            v5_pixel_text(with_clip, 1, 7) +
            " p8=" +
            v5_pixel_text(with_clip, 8, 7) +
            " framesEqual=" +
            v5_bool_text(frames_equal) +
            " unsupported=" +
            with_unsupported.to_string() +
            "/" +
            without_unsupported.to_string(),
            model_ok &&
            frames_equal &&
            paint_ok &&
            with_unsupported == 0 &&
            without_unsupported == 0,
          )
        }
        _ =>
          text_v5_add_case(
            cases, "color.v5.cliplist.outside_range", "color", "ClipList record [1..1] while rendering base glyph ID 2",
            "outside glyph renders identically to the no-ClipList font", "no frame",
            false,
          )
      }
    }
    Err(_) =>
      text_v5_add_case(
        cases, "color.v5.cliplist.outside_range", "color", "ClipList record [1..1] while rendering base glyph ID 2",
        "outside glyph renders identically to the no-ClipList font", "face parse failed",
        false,
      )
  }
}

///|
fn v5_add_multiple_records_case(cases : Array[TextV5Case]) -> Unit raise {
  let root = v5_full_red_glyph_paint()
  let bytes = v5_color_font_multi(
    v5_colr_v1_clip_list(
      [1, 2, 3, 4],
      root,
      [
        v5_clip(1, 1, v5_clip_box_1(2, 0, 6, 10)),
        v5_clip(2, 3, v5_clip_box_1(1, 0, 9, 10)),
      ],
      1,
      2,
    ),
  )
  match @sun_text.FontFace::from_bytes(bytes) {
    Ok(face) => {
      let mut model_ok = false
      match
        (
          face.get_color_glyph(2),
          face.get_color_glyph(3),
          face.get_color_glyph(4),
        ) {
        (Ok(first), Ok(last), Ok(outside)) =>
          model_ok = v5_clip_box_matches(first.get_clip_box(), 1, 0, 9, 10) &&
            v5_clip_box_matches(last.get_clip_box(), 1, 0, 9, 10) &&
            v5_clip_box_text(outside.get_clip_box()) == "none"
        _ => model_ok = false
      }
      let (frames, unsupported) = v5_render_text_frames(
        "v5-multiple", bytes, "ABCD", 10.0,
      )
      match frames.last() {
        Some(frame) => {
          let first_ok = v5_is_red(frame, 4, 7) &&
            v5_is_white(frame, 1, 7) &&
            v5_is_white(frame, 6, 7)
          let inclusive_start_end_ok = v5_is_red(frame, 11, 7) &&
            v5_is_white(frame, 10, 7) &&
            v5_is_red(frame, 21, 7) &&
            v5_is_red(frame, 28, 7) &&
            v5_is_white(frame, 29, 7)
          let outside_ok = v5_is_red(frame, 30, 7) && v5_is_red(frame, 39, 7)
          text_v5_add_case(
            cases,
            "color.v5.cliplist.multiple_ranges",
            "color",
            "ClipList records [1..1] with xMin=2 xMax=6 and [2..3] with xMin=1 xMax=9; base glyph 4 outside all records",
            "distinct ranges use distinct boxes, startGlyphID 2 and inclusive endGlyphID 3 are clipped, and glyph 4 remains unclipped",
            "glyph1=" +
            v5_pixel_text(frame, 4, 7) +
            "/" +
            v5_pixel_text(frame, 1, 7) +
            " glyph2=" +
            v5_pixel_text(frame, 11, 7) +
            " glyph3=" +
            v5_pixel_text(frame, 21, 7) +
            "," +
            v5_pixel_text(frame, 28, 7) +
            "/" +
            v5_pixel_text(frame, 29, 7) +
            " glyph4=" +
            v5_pixel_text(frame, 30, 7) +
            "," +
            v5_pixel_text(frame, 39, 7) +
            " unsupported=" +
            unsupported.to_string(),
            model_ok &&
            first_ok &&
            inclusive_start_end_ok &&
            outside_ok &&
            unsupported == 0,
          )
        }
        None =>
          text_v5_add_case(
            cases, "color.v5.cliplist.multiple_ranges", "color", "ClipList records [1..1] and [2..3]",
            "inclusive range endpoints are clipped and glyph 4 remains unclipped",
            "no frame", false,
          )
      }
    }
    Err(_) =>
      text_v5_add_case(
        cases, "color.v5.cliplist.multiple_ranges", "color", "ClipList records [1..1] and [2..3]",
        "inclusive range endpoints are clipped and glyph 4 remains unclipped", "face parse failed",
        false,
      )
  }
}

///|
fn v5_add_outline_intersection_case(cases : Array[TextV5Case]) -> Unit raise {
  let root = v5_paint_glyph(4, v5_paint_solid(0, 16384))
  let box = v5_clip_box_1(0, 0, 5, 10)
  let clipped_bytes = v5_color_font(
    v5_colr_v1_clip_list([1], root, [v5_clip(1, 1, box)], 1, 1),
  )
  let reference_bytes = v5_color_font(v5_colr_v1_base_only([1], root))
  match @sun_text.FontFace::from_bytes(clipped_bytes) {
    Ok(face) => {
      let mut model_ok = false
      match face.get_color_glyph(1) {
        Ok(glyph) => {
          let paints = glyph.get_paints()
          if paints.length() == 1 {
            let clips = paints[0].get_clips()
            model_ok = v5_clip_box_matches(glyph.get_clip_box(), 0, 0, 5, 10) &&
              clips.length() == 1 &&
              clips[0].get_glyph_id() == 4
          }
        }
        Err(_) => model_ok = false
      }
      let (clipped_frames, clipped_unsupported) = v5_render_text_frames(
        "v5-outline", clipped_bytes, "A", 10.0,
      )
      let (reference_frames, reference_unsupported) = v5_render_text_frames(
        "v5-outline-ref", reference_bytes, "A", 10.0,
      )
      match (clipped_frames.last(), reference_frames.last()) {
        (Some(clipped), Some(reference)) => {
          let clipped_ok = v5_is_white(clipped, 0, 7) &&
            v5_is_white(clipped, 1, 7) &&
            v5_is_red(clipped, 2, 7) &&
            v5_is_red(clipped, 4, 7) &&
            v5_is_white(clipped, 5, 7) &&
            v5_is_white(clipped, 7, 7)
          let reference_ok = v5_is_white(reference, 1, 7) &&
            v5_is_red(reference, 2, 7) &&
            v5_is_red(reference, 5, 7) &&
            v5_is_red(reference, 7, 7)
          text_v5_add_case(
            cases,
            "color.v5.cliplist.paintglyph_intersection",
            "color",
            "PaintGlyph glyph 4 outline x=2..8 with ClipBox xMin=0 yMin=0 xMax=5 yMax=10",
            "ClipBox and PaintGlyph outline clips intersect to x=2..5 rather than replacing one another",
            "inside=" +
            v5_pixel_text(clipped, 2, 7) +
            "," +
            v5_pixel_text(clipped, 4, 7) +
            " leftOutlineEdge=" +
            v5_pixel_text(clipped, 1, 7) +
            " rightClipBoxEdge=" +
            v5_pixel_text(clipped, 5, 7) +
            " referenceBeyondBox=" +
            v5_pixel_text(reference, 5, 7) +
            " unsupported=" +
            clipped_unsupported.to_string() +
            "/" +
            reference_unsupported.to_string(),
            model_ok &&
            clipped_ok &&
            reference_ok &&
            clipped_unsupported == 0 &&
            reference_unsupported == 0,
          )
        }
        _ =>
          text_v5_add_case(
            cases, "color.v5.cliplist.paintglyph_intersection", "color", "PaintGlyph glyph 4 outline with ClipBox xMin=0 xMax=5",
            "ClipBox and PaintGlyph outline clips intersect", "no frame", false,
          )
      }
    }
    Err(_) =>
      text_v5_add_case(
        cases, "color.v5.cliplist.paintglyph_intersection", "color", "PaintGlyph glyph 4 outline with ClipBox xMin=0 xMax=5",
        "ClipBox and PaintGlyph outline clips intersect", "face parse failed", false,
      )
  }
}

///|
fn v5_add_transform_intersection_case(cases : Array[TextV5Case]) -> Unit raise {
  let child = v5_paint_glyph(4, v5_paint_solid(0, 16384))
  let root = v5_paint_transform(child, 65536, 0, 0, 65536, v5_fixed_raw(3.0), 0)
  let box = v5_clip_box_1(0, 0, 6, 10)
  let clipped_bytes = v5_color_font(
    v5_colr_v1_clip_list([1], root, [v5_clip(1, 1, box)], 1, 1),
  )
  let reference_bytes = v5_color_font(v5_colr_v1_base_only([1], root))
  match @sun_text.FontFace::from_bytes(clipped_bytes) {
    Ok(face) => {
      let mut model_ok = false
      match face.get_color_glyph(1) {
        Ok(glyph) => {
          let paints = glyph.get_paints()
          if paints.length() == 1 {
            let transform = paints[0].get_transform()
            model_ok = v5_clip_box_matches(glyph.get_clip_box(), 0, 0, 6, 10) &&
              v5_fixed_raw(transform.get_dx()) == v5_fixed_raw(3.0) &&
              v5_fixed_raw(transform.get_dy()) == 0 &&
              paints[0].get_clips().length() == 1 &&
              paints[0].get_clips()[0].get_glyph_id() == 4
          }
        }
        Err(_) => model_ok = false
      }
      let (clipped_frames, clipped_unsupported) = v5_render_text_frames(
        "v5-transform", clipped_bytes, "A", 10.0,
      )
      let (reference_frames, reference_unsupported) = v5_render_text_frames(
        "v5-transform-ref", reference_bytes, "A", 10.0,
      )
      match (clipped_frames.last(), reference_frames.last()) {
        (Some(clipped), Some(reference)) => {
          let clipped_ok = v5_is_white(clipped, 4, 7) &&
            v5_is_red(clipped, 5, 7) &&
            v5_is_white(clipped, 6, 7) &&
            v5_is_white(clipped, 7, 7)
          let reference_ok = v5_is_white(reference, 4, 7) &&
            v5_is_red(reference, 5, 7) &&
            v5_is_red(reference, 6, 7) &&
            v5_is_red(reference, 7, 7)
          text_v5_add_case(
            cases,
            "color.v5.cliplist.transform_intersection",
            "color",
            "PaintTransform dx=+3 -> PaintGlyph glyph 4 outline x=2..8 with static ClipBox x=0..6",
            "the accumulated transform moves painted content to x=5..11 while the static design-grid ClipBox stays x=0..6, intersecting at x=5..6",
            "inside=" +
            v5_pixel_text(clipped, 5, 7) +
            " clippedMovedRight=" +
            v5_pixel_text(clipped, 6, 7) +
            "," +
            v5_pixel_text(clipped, 7, 7) +
            " referenceMoved=" +
            v5_pixel_text(reference, 6, 7) +
            " unsupported=" +
            clipped_unsupported.to_string() +
            "/" +
            reference_unsupported.to_string(),
            model_ok &&
            clipped_ok &&
            reference_ok &&
            clipped_unsupported == 0 &&
            reference_unsupported == 0,
          )
        }
        _ =>
          text_v5_add_case(
            cases, "color.v5.cliplist.transform_intersection", "color", "PaintTransform dx=+3 with static ClipBox x=0..6",
            "transformed paint intersects the static ClipBox and accumulated Affine2x3 transform",
            "no frame", false,
          )
      }
    }
    Err(_) =>
      text_v5_add_case(
        cases, "color.v5.cliplist.transform_intersection", "color", "PaintTransform dx=+3 with static ClipBox x=0..6",
        "transformed paint intersects the static ClipBox and accumulated Affine2x3 transform",
        "face parse failed", false,
      )
  }
}

///|
fn v5_add_partial_boundary_case(cases : Array[TextV5Case]) -> Unit raise {
  let root = v5_full_red_glyph_paint()
  let clipped_bytes = v5_color_font(
    v5_colr_v1_clip_list(
      [1],
      root,
      [v5_clip(1, 1, v5_clip_box_1(0, 0, 5, 10))],
      1,
      1,
    ),
  )
  let reference_bytes = v5_color_font(v5_colr_v1_base_only([1], root))
  match @sun_text.FontFace::from_bytes(clipped_bytes) {
    Ok(face) => {
      let mut model_ok = false
      match face.get_color_glyph(1) {
        Ok(glyph) =>
          model_ok = v5_clip_box_matches(glyph.get_clip_box(), 0, 0, 5, 10)
        Err(_) => model_ok = false
      }
      let (clipped_frames, clipped_unsupported) = v5_render_text_frames(
        "v5-partial", clipped_bytes, "A", 11.0,
      )
      let (reference_frames, reference_unsupported) = v5_render_text_frames(
        "v5-partial-ref", reference_bytes, "A", 11.0,
      )
      match (clipped_frames.last(), reference_frames.last()) {
        (Some(clipped), Some(reference)) => {
          let inside_ok = v5_pixel_text(clipped, 4, 7) ==
            v5_pixel_text(reference, 4, 7) &&
            v5_is_red(clipped, 4, 7)
          let partial_ok = v5_pixel_text(clipped, 5, 7) == "255,128,128,255" &&
            v5_is_red(reference, 5, 7)
          let outside_ok = v5_is_white(clipped, 6, 7) &&
            v5_is_red(reference, 6, 7)
          text_v5_add_case(
            cases,
            "color.v5.cliplist.partial_pixel_boundary",
            "color",
            "ClipBox xMax=5 rendered at font size 11 (scale 1.1, clip edge at device x=5.5)",
            "an integer-aligned interior pixel remains fully painted while the partial boundary pixel receives fractional coverage and pixels beyond are backdrop",
            "inside=" +
            v5_pixel_text(clipped, 4, 7) +
            " boundary=" +
            v5_pixel_text(clipped, 5, 7) +
            " referenceBoundary=" +
            v5_pixel_text(reference, 5, 7) +
            " outside=" +
            v5_pixel_text(clipped, 6, 7) +
            " unsupported=" +
            clipped_unsupported.to_string() +
            "/" +
            reference_unsupported.to_string(),
            model_ok &&
            inside_ok &&
            partial_ok &&
            outside_ok &&
            clipped_unsupported == 0 &&
            reference_unsupported == 0,
          )
        }
        _ =>
          text_v5_add_case(
            cases, "color.v5.cliplist.partial_pixel_boundary", "color", "ClipBox xMax=5 rendered at font size 11",
            "partial boundary pixel receives fractional coverage", "no frame", false,
          )
      }
    }
    Err(_) =>
      text_v5_add_case(
        cases, "color.v5.cliplist.partial_pixel_boundary", "color", "ClipBox xMax=5 rendered at font size 11",
        "partial boundary pixel receives fractional coverage", "face parse failed",
        false,
      )
  }
}

///|
fn v5_add_outer_frame_clip_case(cases : Array[TextV5Case]) -> Unit raise {
  let root = v5_full_red_glyph_paint()
  let bytes = v5_color_font(
    v5_colr_v1_clip_list(
      [1],
      root,
      [v5_clip(1, 1, v5_clip_box_1(2, 0, 9, 10))],
      1,
      1,
    ),
  )
  match @sun_text.FontFace::from_bytes(bytes) {
    Ok(face) => {
      let mut model_ok = false
      match face.get_color_glyph(1) {
        Ok(glyph) =>
          model_ok = v5_clip_box_matches(glyph.get_clip_box(), 2, 0, 9, 10)
        Err(_) => model_ok = false
      }
      let (narrow_frames, narrow_unsupported) = v5_render_text_frames_width(
        "v5-frame", bytes, "A", 10.0, 4.0,
      )
      let (wide_frames, wide_unsupported) = v5_render_text_frames_width(
        "v5-frame-ref", bytes, "A", 10.0, 48.0,
      )
      match (narrow_frames.last(), wide_frames.last()) {
        (Some(narrow), Some(wide)) => {
          let narrow_ok = v5_is_white(narrow, 1, 7) &&
            v5_is_red(narrow, 2, 7) &&
            v5_is_red(narrow, 3, 7) &&
            v5_is_white(narrow, 4, 7)
          let wide_ok = v5_is_white(wide, 1, 7) &&
            v5_is_red(wide, 2, 7) &&
            v5_is_red(wide, 4, 7)
          text_v5_add_case(
            cases,
            "color.v5.cliplist.ancestor_frame_intersection",
            "color",
            "ClipBox xMin=2 xMax=9 rendered inside a TextRun frame ending at device x=4",
            "the ClipBox left edge and outer TextRun frame right edge intersect so x=2..4 paints and either boundary outside remains backdrop",
            "narrow=" +
            v5_pixel_text(narrow, 1, 7) +
            "," +
            v5_pixel_text(narrow, 2, 7) +
            "," +
            v5_pixel_text(narrow, 3, 7) +
            "," +
            v5_pixel_text(narrow, 4, 7) +
            " wideFrame=" +
            v5_pixel_text(wide, 4, 7) +
            " unsupported=" +
            narrow_unsupported.to_string() +
            "/" +
            wide_unsupported.to_string(),
            model_ok &&
            narrow_ok &&
            wide_ok &&
            narrow_unsupported == 0 &&
            wide_unsupported == 0,
          )
        }
        _ =>
          text_v5_add_case(
            cases, "color.v5.cliplist.ancestor_frame_intersection", "color", "ClipBox x=2..9 inside TextRun frame ending at x=4",
            "ClipBox intersects the outer frame clip", "no frame", false,
          )
      }
    }
    Err(_) =>
      text_v5_add_case(
        cases, "color.v5.cliplist.ancestor_frame_intersection", "color", "ClipBox x=2..9 inside TextRun frame ending at x=4",
        "ClipBox intersects the outer frame clip", "face parse failed", false,
      )
  }
}

///|
fn v5_add_malformed_clip_case(
  cases : Array[TextV5Case],
  id : String,
  input : String,
  bytes : Bytes,
  expected_error_prefix : String,
) -> Unit raise {
  match @sun_text.FontFace::from_bytes(bytes) {
    Ok(face) => {
      let mut error_text = "missing"
      let mut typed_ok = false
      match face.get_color_glyph(1) {
        Err(error) => {
          let tag = v5_color_error_tag(error)
          error_text = tag
          typed_ok = tag[:expected_error_prefix.length()] ==
            expected_error_prefix
        }
        Ok(_) => error_text = "unexpected-ok"
      }
      let validity_ok = !face.has_valid_color_glyph() &&
        !face.has_color_glyph(1)
      let (frames, unsupported) = v5_render_text_frames(
        "v5-malformed-" + id,
        bytes,
        "A",
        10.0,
      )
      match frames.last() {
        Some(frame) => {
          let grayscale = v5_frame_grayscale(frame)
          let fallback_ok = v5_is_black(frame, 2, 7)
          text_v5_add_case(
            cases,
            id,
            "color",
            input,
            "malformed ClipList/ClipBox returns a typed error and the renderer paints only monochrome fallback with no partial color output",
            "error=" +
            error_text +
            " grayscale=" +
            v5_bool_text(grayscale) +
            " fallback=" +
            v5_pixel_text(frame, 2, 7) +
            " unsupported=" +
            unsupported.to_string(),
            typed_ok &&
            validity_ok &&
            grayscale &&
            fallback_ok &&
            unsupported == 0,
          )
        }
        None =>
          text_v5_add_case(
            cases, id, "color", input, "typed error and monochrome fallback", "no frame",
            false,
          )
      }
    }
    Err(_) =>
      text_v5_add_case(
        cases, id, "color", input, "typed error and monochrome fallback", "face parse failed",
        false,
      )
  }
}

///|
fn v5_add_malformed_cases(cases : Array[TextV5Case]) -> Unit raise {
  let root = v5_full_red_glyph_paint()
  let valid_box = v5_clip_box_1(0, 0, 5, 10)
  let wrong_list_format = v5_color_font(
    v5_colr_v1_clip_list([1], root, [v5_clip(1, 1, valid_box)], 2, 1),
  )
  v5_add_malformed_clip_case(
    cases, "color.v5.malformed.cliplist_format", "ClipList format byte 2 instead of format 1",
    wrong_list_format, "InvalidColorClipListFormat(2)",
  )

  let too_many_records = v5_color_font(
    v5_colr_v1_clip_list([1], root, [], 1, 12),
  )
  v5_add_malformed_clip_case(
    cases, "color.v5.malformed.record_count", "ClipList declares numClips=12 but the table has capacity 0",
    too_many_records, "InvalidColorClipListRecordCount(12,0)",
  )

  let offset_out = v5_color_font(
    v5_colr_v1_clip_list(
      [1],
      root,
      [v5_clip_with_offset(1, 1, valid_box, 9999)],
      1,
      1,
    ),
  )
  v5_add_malformed_clip_case(
    cases, "color.v5.malformed.clipbox_offset", "Clip record clipBoxOffset=9999 points beyond the ClipList",
    offset_out, "InvalidColorClipBoxOffset(9999,",
  )

  let unsorted = v5_color_font(
    v5_colr_v1_clip_list(
      [1, 2],
      root,
      [v5_clip(2, 2, valid_box), v5_clip(1, 1, v5_clip_box_1(1, 0, 6, 10))],
      1,
      2,
    ),
  )
  v5_add_malformed_clip_case(
    cases, "color.v5.malformed.unsorted_ranges", "Clip records starts 2 then 1 instead of ascending startGlyphID order",
    unsorted, "UnsortedColorClipRecords",
  )

  let overlapping = v5_color_font(
    v5_colr_v1_clip_list(
      [1, 2],
      root,
      [v5_clip(1, 2, valid_box), v5_clip(2, 3, v5_clip_box_1(1, 0, 6, 10))],
      1,
      2,
    ),
  )
  v5_add_malformed_clip_case(
    cases, "color.v5.malformed.overlapping_ranges", "Clip records [1..2] and [2..3] overlap at glyph ID 2",
    overlapping, "OverlappingColorClipRecords(2,2)",
  )

  let reversed = v5_color_font(
    v5_colr_v1_clip_list([1], root, [v5_clip(3, 1, valid_box)], 1, 1),
  )
  v5_add_malformed_clip_case(
    cases, "color.v5.malformed.reversed_range", "Clip record startGlyphID=3 and endGlyphID=1",
    reversed, "InvalidColorClipRange(3,1)",
  )

  let variable_box = v5_color_font(
    v5_colr_v1_clip_list(
      [1],
      root,
      [v5_clip(1, 1, v5_clip_box_2(0, 0, 5, 10, 0))],
      1,
      1,
    ),
  )
  v5_add_malformed_clip_case(
    cases, "color.v5.malformed.var_clipbox_format2", "ClipBox format 2 with varIndexBase=0",
    variable_box, "UnsupportedColorClipBoxVariation(2)",
  )

  let truncated_box = v5_color_font(
    v5_colr_v1_clip_list(
      [1],
      root,
      [v5_clip(1, 1, v5_clip_box_truncated(0, 0))],
      1,
      1,
    ),
  )
  v5_add_malformed_clip_case(
    cases, "color.v5.malformed.truncated_clipbox", "ClipBox format 1 with only xMin and yMin present",
    truncated_box, "ColorTableTooShort(COLR,",
  )

  let unknown_box = v5_color_font(
    v5_colr_v1_clip_list(
      [1],
      root,
      [v5_clip(1, 1, v5_clip_box_unknown_format(3, 0, 0, 5, 10))],
      1,
      1,
    ),
  )
  v5_add_malformed_clip_case(
    cases, "color.v5.malformed.unknown_clipbox_format", "ClipBox format byte 3 instead of formats 1 or 2",
    unknown_box, "InvalidColorClipBoxFormat(3)",
  )

  let invalid_bounds = v5_color_font(
    v5_colr_v1_clip_list(
      [1],
      root,
      [v5_clip(1, 1, v5_clip_box_1(8, 0, 2, 10))],
      1,
      1,
    ),
  )
  v5_add_malformed_clip_case(
    cases, "color.v5.malformed.invalid_clipbox_bounds", "ClipBox format 1 xMin=8 and xMax=2",
    invalid_bounds, "InvalidColorClipBoxBounds(8,0,2,10)",
  )

  let without_base = v5_color_font(
    v5_colr_v1_clip_without_base([v5_clip(1, 1, valid_box)]),
  )
  v5_add_malformed_clip_case(
    cases, "color.v5.malformed.cliplist_without_base", "ClipList present while baseGlyphListOffset is NULL",
    without_base, "InvalidColorClipListWithoutBaseGlyphList",
  )
}

///|
fn run_text_v5_cases() -> Array[TextV5Case] raise {
  let cases : Array[TextV5Case] = []
  v5_add_clipbox_format1_case(cases)
  v5_add_outside_cliplist_case(cases)
  v5_add_multiple_records_case(cases)
  v5_add_outline_intersection_case(cases)
  v5_add_transform_intersection_case(cases)
  v5_add_partial_boundary_case(cases)
  v5_add_outer_frame_clip_case(cases)
  v5_add_malformed_cases(cases)
  cases
}
