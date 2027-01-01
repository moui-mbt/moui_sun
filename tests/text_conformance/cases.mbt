///|
fn suite_layout_config(max_width : Double) -> @text.LayoutConfig {
  @text.LayoutConfig::new(max_width~, font_size=16.0, line_height=24.0)
}

///|
fn suite_system() -> @text.TextSystem {
  let system = @text.TextSystem::new()
  match
    system.register_font_bytes(
      "unicode",
      fixture_bytes_for_codepoints(fixture_unicode_face()),
    ) {
    Ok(_) => ()
    Err(_) => abort("expected suite unicode fixture face")
  }
  system
}

///|
fn suite_faces(codepoint_sets : Array[Array[Int32]]) -> Array[@text.FontFace] {
  let faces = []
  for codepoints in codepoint_sets {
    match face_from_codepoints(codepoints) {
      Ok(face) => faces.push(face)
      Err(_) => abort("expected suite fixture face")
    }
  }
  faces
}

///|
fn suite_layout(text : String, max_width : Double) -> @text.TextLayout {
  let face = match face_from_codepoints(fixture_unicode_face()) {
    Ok(face) => face
    Err(_) => abort("expected suite layout face")
  }
  @text.TextLayout::layout(face, text, suite_layout_config(max_width))
}

///|
fn suite_text_advance_by_glyphs(
  text : String,
  start : Int32,
  glyph_count : Int32,
) -> Int32 {
  let mut cursor = start
  let mut remaining = glyph_count
  while cursor < text.length() && remaining > 0 {
    match text.get_char(cursor) {
      Some('\t') => cursor = next_suite_char_index(text, cursor)
      Some('\n') => cursor = next_suite_char_index(text, cursor)
      Some('\r') => cursor = next_suite_char_index(text, cursor)
      Some(_) => {
        remaining = remaining - 1
        cursor = next_suite_char_index(text, cursor)
      }
      None => cursor = cursor + 1
    }
  }
  cursor
}

///|
fn next_suite_char_index(text : String, index : Int32) -> Int32 {
  let mut cursor = index + 1
  while cursor < text.length() {
    match text.get_char(cursor) {
      Some(_) => return cursor
      None => cursor = cursor + 1
    }
  }
  text.length()
}

///|
fn suite_layout_boundaries(
  text : String,
  layout : @text.TextLayout,
) -> Array[Int32] {
  let boundaries = []
  let mut cursor = 0
  for run in layout.get_runs() {
    cursor = suite_text_advance_by_glyphs(text, cursor, run.glyph_count())
    boundaries.push(cursor)
  }
  boundaries
}

///|
fn suite_caret_boundaries_observed(
  system : @text.TextSystem,
  text : String,
) -> (Bool, String) {
  let boundaries = grapheme_boundaries(text)
  let observed_indices = []
  let observed_x = []
  let mut ok = true
  let config = suite_layout_config(1000.0)
  for boundary in boundaries {
    match system.caret_for_text("unicode", text, boundary, config) {
      Ok(caret) => {
        observed_indices.push(caret.get_index())
        observed_x.push(caret.get_x())
        if caret.get_index() != boundary {
          ok = false
        }
      }
      Err(_) => ok = false
    }
  }
  for index in 1..<observed_x.length() {
    if observed_x[index] < observed_x[index - 1] {
      ok = false
    }
  }
  (
    ok,
    "indices=" +
    int_list(observed_indices) +
    " x=" +
    int_list(observed_x.map(value => value.to_int())),
  )
}

///|
fn suite_add_caret_boundary_case(
  cases : Array[ConformanceCase],
  id : String,
  category : String,
  text : String,
) -> Unit {
  let system = suite_system()
  let (ok, observed) = suite_caret_boundaries_observed(system, text)
  add_conformance_case(
    cases, id, category, text, "caret indices equal grapheme boundaries and x is non-decreasing",
    observed, ok,
  )
}

///|
fn suite_add_layout_alignment_case(
  cases : Array[ConformanceCase],
  id : String,
  category : String,
  text : String,
  max_width : Double,
) -> Unit {
  let layout = suite_layout(text, max_width)
  let boundaries = suite_layout_boundaries(text, layout)
  let mut ok = true
  for boundary in boundaries {
    if !@text.is_grapheme_boundary(text, boundary) {
      ok = false
    }
  }
  add_conformance_case(
    cases,
    id,
    category,
    text,
    "every wrapped line ends on a grapheme boundary; more than one line exists",
    "runs=" +
    layout.run_count().to_string() +
    " boundaries=" +
    int_list(boundaries),
    ok && layout.run_count() > 1,
  )
}

///|
fn run_cjk_cases(cases : Array[ConformanceCase]) -> Unit {
  let text = "Hello \u{6F22}\u{5B57}\u{304B}\u{306A}\u{30AB}\u{30CA}\u{D55C}\u{AE00}"
  let clusters = @text.segment_graphemes(text)
  let boundaries = grapheme_boundaries(text)
  add_conformance_case(
    cases,
    "cjk.clusters.mixed_scripts",
    "cjk",
    text,
    "14 clusters covering Han, kana, Hangul, Latin, and space",
    "count=" +
    clusters.length().to_string() +
    " boundaries=" +
    int_list(boundaries),
    clusters.length() == 14 && boundaries.length() == 15,
  )

  let faces = suite_faces([
    fixture_latin_face(),
    fixture_cjk_face(),
    fixture_hangul_face(),
  ])
  let plan = @text.plan_font_fallback(faces, text)
  add_conformance_case(
    cases,
    "cjk.fallback.spans",
    "cjk",
    text,
    "spans select Latin, then CJK, then Hangul faces in source order",
    "spans=" +
    fallback_span_debug(plan) +
    " missing=" +
    plan.get_missing_char_count().to_string(),
    plan.span_count() == 3 &&
    plan.get_missing_char_count() == 0 &&
    plan.get_spans()[0].get_face_index() == 0 &&
    plan.get_spans()[1].get_face_index() == 1 &&
    plan.get_spans()[2].get_face_index() == 2,
  )

  let missing_text = "Hello \u{10348}\u{6F22}"
  let missing_plan = @text.plan_font_fallback(faces, missing_text)
  add_conformance_case(
    cases,
    "cjk.fallback.missing",
    "cjk",
    missing_text,
    "one uncovered scalar is reported as a missing span",
    "spans=" +
    fallback_span_debug(missing_plan) +
    " missing=" +
    missing_plan.get_missing_char_count().to_string(),
    missing_plan.get_missing_char_count() == 1 &&
    missing_plan.span_count() == 3 &&
    missing_plan.get_spans()[1].is_missing(),
  )

  let latin_cjk = suite_faces([fixture_latin_face(), fixture_cjk_face()])
  let mixed = "A\u{6F22}B"
  let mixed_plan = @text.plan_font_fallback(latin_cjk, mixed)
  add_conformance_case(
    cases,
    "cjk.fallback.later_face_only_when_needed",
    "cjk",
    mixed,
    "the later face is selected only for the CJK scalar",
    "spans=" + fallback_span_debug(mixed_plan),
    mixed_plan.span_count() == 3 &&
    mixed_plan.get_spans()[0].get_face_index() == 0 &&
    mixed_plan.get_spans()[1].get_face_index() == 1 &&
    mixed_plan.get_spans()[2].get_face_index() == 0,
  )

  suite_add_caret_boundary_case(
    cases, "cjk.caret.indices", "cjk", "\u{6F22}\u{5B57}A",
  )
  suite_add_layout_alignment_case(
    cases, "cjk.layout.no_space_breaks", "cjk", "\u{6F22}\u{5B57}\u{304B}\u{306A}\u{30AB}\u{30CA}",
    16.0,
  )
}

///|
fn run_emoji_cases(cases : Array[ConformanceCase]) -> Unit {
  let family = "\u{1F469}\u{200D}\u{1F469}\u{200D}\u{1F467}\u{200D}\u{1F466}"
  let family_clusters = @text.segment_graphemes(family)
  add_conformance_case(
    cases,
    "emoji.zwj.cluster",
    "emoji",
    family,
    "one grapheme cluster for the ZWJ family sequence",
    "count=" +
    family_clusters.length().to_string() +
    " boundaries=" +
    int_list(grapheme_boundaries(family)),
    family_clusters.length() == 1 &&
    family_clusters[0].get_start_index() == 0 &&
    family_clusters[0].get_end_index() == family.length(),
  )

  let system = suite_system()
  let mut caret_ok = true
  let caret_indices = []
  let config = suite_layout_config(1000.0)
  for index in 1..<family.length() {
    match system.caret_for_text("unicode", family, index, config) {
      Ok(caret) => {
        caret_indices.push(caret.get_index())
        if !@text.is_grapheme_boundary(family, caret.get_index()) {
          caret_ok = false
        }
        if caret.get_index() != 0 && caret.get_index() != family.length() {
          caret_ok = false
        }
      }
      Err(_) => caret_ok = false
    }
  }
  add_conformance_case(
    cases,
    "emoji.zwj.caret",
    "emoji",
    family,
    "caret indices inside the ZWJ sequence snap to a cluster boundary",
    "indices=" + int_list(caret_indices),
    caret_ok,
  )

  match
    system.selection_rects_for_text(
      "unicode",
      family,
      3,
      7,
      suite_layout_config(1000.0),
    ) {
    Ok(rects) =>
      add_conformance_case(
        cases,
        "emoji.zwj.selection",
        "emoji",
        family,
        "selection endpoints snap out to the whole ZWJ cluster",
        "rects=" +
        rects.length().to_string() +
        (if rects.length() > 0 {
          " start=" +
          rects[0].get_start_index().to_string() +
          " end=" +
          rects[0].get_end_index().to_string()
        } else {
          ""
        }),
        rects.length() == 1 &&
        rects[0].get_start_index() == 0 &&
        rects[0].get_end_index() == family.length(),
      )
    Err(_) =>
      add_conformance_case(
        cases, "emoji.zwj.selection", "emoji", family, "selection endpoints snap out to the whole ZWJ cluster",
        "selection failed", false,
      )
  }

  let skin = "\u{1F44D}\u{1F3FD}"
  let flag = "\u{1F1E8}\u{1F1F3}"
  let heart = "\u{2764}\u{FE0F}"
  let keycap = "1\u{FE0F}\u{20E3}"
  add_conformance_case(
    cases,
    "emoji.modifier_flag_variation.clusters",
    "emoji",
    skin + " / " + flag + " / " + heart + " / " + keycap,
    "modifier, flag pair, variation selector, and keycap are single clusters",
    "skin=" +
    @text.grapheme_cluster_count(skin).to_string() +
    " flag=" +
    @text.grapheme_cluster_count(flag).to_string() +
    " heart=" +
    @text.grapheme_cluster_count(heart).to_string() +
    " keycap=" +
    @text.grapheme_cluster_count(keycap).to_string(),
    @text.grapheme_cluster_count(skin) == 1 &&
    @text.grapheme_cluster_count(flag) == 1 &&
    @text.grapheme_cluster_count(heart) == 1 &&
    @text.grapheme_cluster_count(keycap) == 1,
  )

  let modifier_caret = match
    system.caret_for_text("unicode", skin, 2, suite_layout_config(1000.0)) {
    Ok(caret) => caret.get_index()
    Err(_) => -1
  }
  let flag_caret = match
    system.caret_for_text("unicode", flag, 2, suite_layout_config(1000.0)) {
    Ok(caret) => caret.get_index()
    Err(_) => -1
  }
  let heart_caret = match
    system.caret_for_text("unicode", heart, 1, suite_layout_config(1000.0)) {
    Ok(caret) => caret.get_index()
    Err(_) => -1
  }
  let keycap_caret = match
    system.caret_for_text("unicode", keycap, 2, suite_layout_config(1000.0)) {
    Ok(caret) => caret.get_index()
    Err(_) => -1
  }
  add_conformance_case(
    cases,
    "emoji.modifier_flag.caret",
    "emoji",
    skin + " / " + flag + " / " + heart + " / " + keycap,
    "caret indices inside a modifier, flag pair, variation selector, or keycap snap to a cluster boundary",
    "skin_index=" +
    modifier_caret.to_string() +
    " flag_index=" +
    flag_caret.to_string() +
    " heart_index=" +
    heart_caret.to_string() +
    " keycap_index=" +
    keycap_caret.to_string(),
    @text.is_grapheme_boundary(skin, modifier_caret) &&
    @text.is_grapheme_boundary(flag, flag_caret) &&
    @text.is_grapheme_boundary(heart, heart_caret) &&
    @text.is_grapheme_boundary(keycap, keycap_caret),
  )

  suite_add_layout_alignment_case(
    cases, "emoji.layout.spaces", "emoji", "\u{1F44D}\u{1F3FD} \u{1F44D}\u{1F3FD}",
    16.0,
  )
}

///|
fn bidi_conformance_codepoint_string(codepoint : Int32) -> String {
  let out = StringBuilder(capacity=2)
  out.write_char(codepoint.unsafe_to_char())
  out.to_string()
}

///|
fn bidi_conformance_bn_ranges() -> Array[(Int32, Int32)] {
  let ranges : Array[(Int32, Int32)] = [
    (0x0000, 0x0008),
    (0x000E, 0x001B),
    (0x007F, 0x0084),
    (0x0086, 0x009F),
    (0x00AD, 0x00AD),
    (0x180E, 0x180E),
    (0x200B, 0x200D),
    (0x2060, 0x2064),
    (0x2065, 0x2065),
    (0x206A, 0x206F),
    (0xFDD0, 0xFDEF),
    (0xFEFF, 0xFEFF),
    (0xFFF0, 0xFFF8),
    (0xFFFE, 0xFFFF),
    (0x1BCA0, 0x1BCA3),
    (0x1D173, 0x1D17A),
    (0x1FFFE, 0x1FFFF),
    (0x2FFFE, 0x2FFFF),
    (0x3FFFE, 0x3FFFF),
    (0x4FFFE, 0x4FFFF),
    (0x5FFFE, 0x5FFFF),
    (0x6FFFE, 0x6FFFF),
    (0x7FFFE, 0x7FFFF),
    (0x8FFFE, 0x8FFFF),
    (0x9FFFE, 0x9FFFF),
    (0xAFFFE, 0xAFFFF),
    (0xBFFFE, 0xBFFFF),
    (0xCFFFE, 0xCFFFF),
    (0xDFFFE, 0xE0000),
    (0xE0001, 0xE0001),
    (0xE0002, 0xE001F),
    (0xE0020, 0xE007F),
    (0xE0080, 0xE00FF),
    (0xE01F0, 0xE0FFF),
    (0xEFFFE, 0xEFFFF),
    (0xFFFFE, 0xFFFFF),
    (0x10FFFE, 0x10FFFF),
  ]
  ranges
}

///|
fn bidi_conformance_levels(
  text : String,
  plan : @text.BidiPlan,
) -> Array[Int32] {
  let values = []
  for index in 0..<text.to_array().length() {
    values.push(plan.get_level_for_source(index))
  }
  values
}

///|
fn bidi_conformance_directions(
  text : String,
  plan : @text.BidiPlan,
) -> Array[Int32] {
  let values = []
  for index in 0..<text.to_array().length() {
    if plan.get_resolved_direction_for_source(index) ==
      @text.TextDirection::right_to_left() {
      values.push(1)
    } else {
      values.push(0)
    }
  }
  values
}

///|
fn bidi_conformance_mirrors(
  text : String,
  plan : @text.BidiPlan,
) -> Array[Bool] {
  let values = []
  for index in 0..<text.to_array().length() {
    values.push(plan.get_mirrored_for_source(index))
  }
  values
}

///|
fn bidi_conformance_bool_list(values : Array[Bool]) -> String {
  let builder = StringBuilder(capacity=64)
  builder.write_string("[")
  for index in 0..<values.length() {
    if index > 0 {
      builder.write_string(",")
    }
    builder.write_string(if values[index] { "true" } else { "false" })
  }
  builder.write_string("]")
  builder.to_string()
}

///|
fn suite_add_bd16_canonical_case(cases : Array[ConformanceCase]) -> Unit {
  let direct_embed = "A\u{3008}BC\u{3009}"
  let cross_embed = "A\u{3008}BC\u{232A}"
  let direct_opposite = "A\u{05D0}\u{3008}\u{05D1}\u{3009}\u{05D2}"
  let cross_opposite = "A\u{05D0}\u{3008}\u{05D1}\u{232A}\u{05D2}"
  let direct_opposite_b = "A\u{05D0}\u{2329}\u{05D1}\u{232A}\u{05D2}"
  let cross_opposite_b = "A\u{05D0}\u{2329}\u{05D1}\u{3009}\u{05D2}"
  let preceding = "A\u{3008}\u{05D1}\u{232A}"
  let preceding_direct = "A\u{3008}\u{05D1}\u{3009}"
  let nested = "AB\u{05D3}\u{3008}\u{05D1}\u{2329}A\u{232A}\u{3009}"
  let mismatch = "A\u{05D1}\u{3008}He\u{05D2}\u{0029}\u{05D3}"
  let valid_cross = "A\u{05D1}\u{3008}He\u{05D2}\u{232A}\u{05D3}"
  let inverse_mismatch = "A\u{05D1}\u{0028}He\u{05D2}\u{3009}\u{05D3}"
  let trailing_close = "A\u{3008}B\u{232A}\u{3009}"

  let direct_embed_plan = @text.plan_bidi_runs(direct_embed)
  let cross_embed_plan = @text.plan_bidi_runs(cross_embed)
  let direct_opposite_plan = @text.plan_bidi_runs(direct_opposite)
  let cross_opposite_plan = @text.plan_bidi_runs(cross_opposite)
  let direct_opposite_b_plan = @text.plan_bidi_runs(direct_opposite_b)
  let cross_opposite_b_plan = @text.plan_bidi_runs(cross_opposite_b)
  let preceding_plan = @text.plan_bidi_runs(preceding)
  let preceding_direct_plan = @text.plan_bidi_runs(preceding_direct)
  let nested_plan = @text.plan_bidi_runs(nested)
  let mismatch_plan = @text.plan_bidi_runs(mismatch)
  let valid_cross_plan = @text.plan_bidi_runs(valid_cross)
  let inverse_mismatch_plan = @text.plan_bidi_runs(inverse_mismatch)
  let trailing_close_plan = @text.plan_bidi_runs(trailing_close)

  let nested_levels : Array[Int32] = [0, 0, 1, 1, 1, 0, 0, 0, 1]
  let nested_directions : Array[Int32] = [0, 0, 1, 1, 1, 0, 0, 0, 1]
  let nested_mirrors : Array[Bool] = [
    false, false, false, true, false, false, false, false, true,
  ]
  let nested_visual = "AB\u{05D1}\u{3009}\u{05D3}\u{2329}A\u{232A}\u{3008}"
  let nested_levels_observed = bidi_conformance_levels(nested, nested_plan)
  let nested_directions_observed = bidi_conformance_directions(
    nested, nested_plan,
  )
  let nested_mirrors_observed = bidi_conformance_mirrors(nested, nested_plan)

  let ok = cross_embed_plan == direct_embed_plan &&
    cross_opposite_plan == direct_opposite_plan &&
    cross_opposite_b_plan == direct_opposite_b_plan &&
    preceding_plan == preceding_direct_plan &&
    cross_embed_plan.get_level_for_source(4) == 0 &&
    cross_embed_plan.get_resolved_direction_for_source(4) ==
    @text.TextDirection::left_to_right() &&
    !cross_embed_plan.get_mirrored_for_source(4) &&
    cross_opposite_plan.get_level_for_source(4) == 1 &&
    cross_opposite_plan.get_resolved_direction_for_source(4) ==
    @text.TextDirection::right_to_left() &&
    cross_opposite_plan.get_mirrored_for_source(4) &&
    cross_opposite_b_plan.get_level_for_source(4) == 1 &&
    cross_opposite_b_plan.get_resolved_direction_for_source(4) ==
    @text.TextDirection::right_to_left() &&
    cross_opposite_b_plan.get_mirrored_for_source(4) &&
    preceding_plan.get_level_for_source(3) == 0 &&
    preceding_plan.get_resolved_direction_for_source(3) ==
    @text.TextDirection::left_to_right() &&
    !preceding_plan.get_mirrored_for_source(3) &&
    int_list(nested_levels_observed) == int_list(nested_levels) &&
    int_list(nested_directions_observed) == int_list(nested_directions) &&
    bidi_conformance_bool_list(nested_mirrors_observed) ==
    bidi_conformance_bool_list(nested_mirrors) &&
    @text.bidi_visual_text(nested, nested_plan) == nested_visual &&
    mismatch_plan != valid_cross_plan &&
    mismatch_plan.get_level_for_source(6) == 1 &&
    mismatch_plan.get_resolved_direction_for_source(6) ==
    @text.TextDirection::right_to_left() &&
    mismatch_plan.get_mirrored_for_source(6) &&
    inverse_mismatch_plan.get_level_for_source(6) == 1 &&
    inverse_mismatch_plan.get_resolved_direction_for_source(6) ==
    @text.TextDirection::right_to_left() &&
    inverse_mismatch_plan.get_mirrored_for_source(6) &&
    trailing_close_plan.get_level_for_source(4) == 0 &&
    trailing_close_plan.get_resolved_direction_for_source(4) ==
    @text.TextDirection::left_to_right() &&
    !trailing_close_plan.get_mirrored_for_source(4) &&
    @text.bidi_visual_text(trailing_close, trailing_close_plan) ==
    trailing_close &&
    @text.bidi_mirror_codepoint(0x2329) == 0x232A &&
    @text.bidi_mirror_codepoint(0x232A) == 0x2329 &&
    @text.bidi_mirror_codepoint(0x3008) == 0x3009 &&
    @text.bidi_mirror_codepoint(0x3009) == 0x3008

  add_conformance_case(
    cases,
    "bidi.bd16.canonical.cross",
    "bidi",
    cross_embed +
    " | " +
    cross_opposite +
    " | " +
    cross_opposite_b +
    " | " +
    preceding +
    " | " +
    nested +
    " | " +
    mismatch +
    " | " +
    inverse_mismatch +
    " | " +
    trailing_close,
    "Unicode 16 canonical-equivalent angle brackets pair in embedding, opposite, preceding, nested, and mismatch contexts without changing N0 order or L4 mirroring",
    "embed_level=" +
    cross_embed_plan.get_level_for_source(4).to_string() +
    " opposite_level=" +
    cross_opposite_plan.get_level_for_source(4).to_string() +
    " opposite_mirrored=" +
    bool_text(cross_opposite_plan.get_mirrored_for_source(4)) +
    " preceding_level=" +
    preceding_plan.get_level_for_source(3).to_string() +
    " nested_levels=" +
    int_list(nested_levels_observed) +
    " nested_mirrors=" +
    bidi_conformance_bool_list(nested_mirrors_observed) +
    " nested_visual=" +
    @text.bidi_visual_text(nested, nested_plan) +
    " mismatch_differs=" +
    bool_text(mismatch_plan != valid_cross_plan) +
    " mirrors=232A,2329,3009,3008",
    ok,
  )
}

///|
fn suite_add_bidi_bn_case(cases : Array[ConformanceCase]) -> Unit {
  let ranges = bidi_conformance_bn_ranges()
  let mut codepoint_count = 0
  let mut all_bn = true
  let mut all_removed = true
  let mut all_zero_levels = true
  let mut all_empty_visual = true
  for (start, end) in ranges {
    for cp in start..<=end {
      codepoint_count = codepoint_count + 1
      if @text.bidi_class_label_for_codepoint(cp) != "BN" {
        all_bn = false
      }
      let text = bidi_conformance_codepoint_string(cp)
      let plan = @text.plan_bidi_runs(text)
      let clusters = plan.get_logical_clusters()
      if clusters.length() != 1 ||
        !clusters[0].get_removed() ||
        clusters[0].get_level() != 0 ||
        plan.get_level_for_source(0) != 0 ||
        @text.bidi_visual_text(text, plan) != "" {
        all_removed = false
        all_zero_levels = false
        all_empty_visual = false
      }
    }
  }

  let probes : Array[Int32] = [
    0x0001, 0x000E, 0x007F, 0x0086, 0x00AD, 0x180E, 0x200B, 0x200C, 0x2060, 0x2061,
    0x2062, 0x2063, 0x2064, 0x2065, 0x206A, 0x206B, 0x206C, 0x206D, 0x206E, 0x206F,
    0xFDD0, 0xFDEF, 0xFEFF, 0xFFF0, 0xFFF8, 0xFFFE, 0xFFFF, 0x1BCA0, 0x1BCA3, 0x1D173,
    0x1D17A, 0x1FFFE, 0x1FFFF, 0xDFFFE, 0xE0000, 0xE0001, 0xE0002, 0xE001F, 0xE0080,
    0xE00FF, 0xE01F0, 0xE0FFF, 0xEFFFE, 0xFFFFE, 0x10FFFE, 0x10FFFF,
  ]
  let mut sequence_ok = true
  for cp in probes {
    let text = "A\u{202B}" + bidi_conformance_codepoint_string(cp) + "B\u{202C}"
    let plan = @text.plan_bidi_runs(text)
    let clusters = plan.get_logical_clusters()
    if clusters.length() != 5 ||
      !clusters[2].get_removed() ||
      clusters[2].get_level() != 1 ||
      clusters[2].get_direction() != @text.TextDirection::right_to_left() ||
      clusters[3].get_level() != 2 ||
      clusters[3].get_direction() != @text.TextDirection::left_to_right() ||
      @text.bidi_visual_text(text, plan) != "AB" {
      sequence_ok = false
    }
  }

  let extend_probes : Array[Int32] = [0x200D, 0xE0020, 0xE007F]
  let mut extend_sequence_ok = true
  let mut extend_base_ok = true
  for cp in extend_probes {
    let embedded = "A\u{202B}" +
      bidi_conformance_codepoint_string(cp) +
      "\u{200B}B\u{202C}"
    let embedded_plan = @text.plan_bidi_runs(embedded)
    let embedded_clusters = embedded_plan.get_logical_clusters()
    if cp == 0x200D {
      if embedded_clusters.length() != 6 ||
        !embedded_clusters[1].get_removed() ||
        !embedded_clusters[2].get_removed() ||
        !embedded_clusters[3].get_removed() ||
        embedded_clusters[4].get_level() != 2 ||
        embedded_clusters[4].get_direction() !=
        @text.TextDirection::left_to_right() ||
        @text.bidi_visual_text(embedded, embedded_plan) != "AB" {
        extend_sequence_ok = false
      }
    } else if embedded_clusters.length() != 6 ||
      !embedded_clusters[1].get_removed() ||
      !embedded_clusters[2].get_removed() ||
      !embedded_clusters[3].get_removed() ||
      embedded_clusters[4].get_level() != 2 ||
      embedded_clusters[4].get_direction() !=
      @text.TextDirection::left_to_right() ||
      @text.bidi_visual_text(embedded, embedded_plan) != "AB" {
      extend_sequence_ok = false
    }

    let base_text = bidi_conformance_codepoint_string(cp) +
      (if cp == 0x200D { "\u{200B}" } else { "" }) +
      "\u{05D0}"
    let base_plan = @text.plan_bidi_runs(base_text)
    let base_clusters = base_plan.get_logical_clusters()
    let base_length_ok = if cp == 0x200D {
      base_clusters.length() == 3 &&
      base_clusters[0].get_removed() &&
      base_clusters[1].get_removed() &&
      base_clusters[2].get_level() == 1 &&
      base_clusters[2].get_direction() == @text.TextDirection::right_to_left()
    } else {
      base_clusters.length() == 2 &&
      base_clusters[0].get_removed() &&
      base_clusters[0].get_level() == 1 &&
      base_clusters[0].get_direction() == @text.TextDirection::right_to_left()
    }
    if !base_length_ok ||
      base_plan.get_base_direction() != @text.TextDirection::right_to_left() ||
      @text.bidi_visual_text(base_text, base_plan) != "\u{05D0}" {
      extend_base_ok = false
    }
  }

  let w1 = "\u{05D0}A\u{2060}\u{0301}\u{05D1}"
  let w1_plan = @text.plan_bidi_runs(w1)
  let w1_clusters = w1_plan.get_logical_clusters()
  let w1_ok = w1_clusters.length() == 5 &&
    w1_clusters[2].get_removed() &&
    !w1_clusters[3].get_removed() &&
    w1_clusters[3].get_level() == 2 &&
    w1_clusters[3].get_direction() == @text.TextDirection::left_to_right()

  let w7 = "A\u{2060}1"
  let w7_plan = @text.plan_bidi_runs(w7)
  let w7_ok = w7_plan.get_level_for_source(2) == 0 &&
    w7_plan.get_resolved_direction_for_source(2) ==
    @text.TextDirection::left_to_right()

  let n0_bn = "A\u{05D0}\u{3008}\u{05D1}\u{232A}\u{2060}\u{0301}"
  let n0_bn_plan = @text.plan_bidi_runs(n0_bn)
  let n0_bn_clusters = n0_bn_plan.get_logical_clusters()
  let n0_ok = n0_bn_clusters.length() == 7 &&
    n0_bn_plan.get_level_for_source(2) == 1 &&
    n0_bn_plan.get_level_for_source(4) == 1 &&
    n0_bn_plan.get_level_for_source(6) == 1 &&
    n0_bn_plan.get_resolved_direction_for_source(6) ==
    @text.TextDirection::right_to_left() &&
    n0_bn_clusters[5].get_removed() &&
    n0_bn_clusters[6].get_level() == 1 &&
    n0_bn_clusters[6].get_direction() == @text.TextDirection::right_to_left()

  let implicit = "A\u{2060}\u{0627}B"
  let implicit_plan = @text.plan_bidi_runs(implicit)
  let implicit_ok = implicit_plan.get_level_for_source(2) == 1 &&
    implicit_plan.get_resolved_direction_for_source(2) ==
    @text.TextDirection::right_to_left() &&
    implicit_plan.get_level_for_source(3) == 0 &&
    implicit_plan.get_resolved_direction_for_source(3) ==
    @text.TextDirection::left_to_right()

  let ok = codepoint_count == 4016 &&
    all_bn &&
    all_removed &&
    all_zero_levels &&
    all_empty_visual &&
    sequence_ok &&
    extend_sequence_ok &&
    extend_base_ok &&
    w1_ok &&
    w7_ok &&
    n0_ok &&
    implicit_ok

  add_conformance_case(
    cases,
    "bidi.bd16.bn_classes",
    "bidi",
    "Unicode 16 DerivedBidiClass BN rows through U+10FFFE..U+10FFFF; A RLE BN B PDF; Hebrew A BN acute Hebrew; bracket BN acute; A BN 1; A BN Arabic B",
    "every listed BN codepoint is removed at its explicit stack level, and post-X9 W/N/I behavior remains unchanged",
    "ranges=" +
    ranges.length().to_string() +
    " codepoints=" +
    codepoint_count.to_string() +
    " all_bn=" +
    bool_text(all_bn) +
    " all_removed=" +
    bool_text(all_removed) +
    " all_level0=" +
    bool_text(all_zero_levels) +
    " all_visual_empty=" +
    bool_text(all_empty_visual) +
    " sequence_probes=" +
    probes.length().to_string() +
    " sequence_ok=" +
    bool_text(sequence_ok) +
    " extend_sequence_ok=" +
    bool_text(extend_sequence_ok) +
    " extend_base_ok=" +
    bool_text(extend_base_ok) +
    " w1=" +
    bool_text(w1_ok) +
    " w7=" +
    bool_text(w7_ok) +
    " n0_nsm=" +
    bool_text(n0_ok) +
    " implicit=" +
    bool_text(implicit_ok),
    ok,
  )
}

///|
fn suite_add_bidi_mark_classes_case(cases : Array[ConformanceCase]) -> Unit {
  let lrm_class = @text.bidi_class_label_for_codepoint(0x200E)
  let rlm_class = @text.bidi_class_label_for_codepoint(0x200F)
  let alm_class = @text.bidi_class_label_for_codepoint(0x061C)

  let lrm_plan = @text.plan_bidi_runs("\u{200E}")
  let rlm_plan = @text.plan_bidi_runs("\u{200F}")
  let alm_plan = @text.plan_bidi_runs("\u{061C}")
  let base_ok = lrm_plan.get_base_direction() ==
    @text.TextDirection::left_to_right() &&
    rlm_plan.get_base_direction() == @text.TextDirection::right_to_left() &&
    alm_plan.get_base_direction() == @text.TextDirection::right_to_left() &&
    !lrm_plan.get_logical_clusters()[0].get_removed() &&
    !rlm_plan.get_logical_clusters()[0].get_removed() &&
    !alm_plan.get_logical_clusters()[0].get_removed()

  let lrm_w1 = @text.plan_bidi_runs("A\u{200E}\u{0301}")
  let rlm_w1 = @text.plan_bidi_runs("A\u{200F}\u{0301}")
  let alm_w1 = @text.plan_bidi_runs("A\u{061C}\u{0301}")
  let w1_ok = lrm_w1.get_level_for_source(2) == 0 &&
    lrm_w1.get_resolved_direction_for_source(2) ==
    @text.TextDirection::left_to_right() &&
    rlm_w1.get_level_for_source(2) == 1 &&
    rlm_w1.get_resolved_direction_for_source(2) ==
    @text.TextDirection::right_to_left() &&
    alm_w1.get_level_for_source(2) == 1 &&
    alm_w1.get_resolved_direction_for_source(2) ==
    @text.TextDirection::right_to_left()

  let lrm_number = @text.plan_bidi_runs("\u{200E}1")
  let rlm_number = @text.plan_bidi_runs("\u{200F}1")
  let alm_number = @text.plan_bidi_runs("\u{061C}1")
  let numbers_ok = lrm_number.get_base_direction() ==
    @text.TextDirection::left_to_right() &&
    lrm_number.get_level_for_source(1) == 0 &&
    rlm_number.get_base_direction() == @text.TextDirection::right_to_left() &&
    rlm_number.get_level_for_source(1) == 2 &&
    alm_number.get_base_direction() == @text.TextDirection::right_to_left() &&
    alm_number.get_level_for_source(1) == 2

  let rlm_n = @text.plan_bidi_runs("A\u{200F}! \u{05D0}")
  let alm_n = @text.plan_bidi_runs("A\u{061C}! \u{05D0}")
  let lrm_n = @text.plan_bidi_runs("\u{05D0}\u{200E}!ABC")
  let n_rules_ok = rlm_n.get_level_for_source(2) == 1 &&
    rlm_n.get_resolved_direction_for_source(2) ==
    @text.TextDirection::right_to_left() &&
    alm_n.get_level_for_source(2) == 1 &&
    alm_n.get_resolved_direction_for_source(2) ==
    @text.TextDirection::right_to_left() &&
    lrm_n.get_level_for_source(2) == 2 &&
    lrm_n.get_resolved_direction_for_source(2) ==
    @text.TextDirection::left_to_right()

  let fsi_lrm = @text.plan_bidi_runs("A\u{2068}\u{200E}\u{05D0}\u{2069}B")
  let fsi_ok = fsi_lrm.get_level_for_source(2) == 2 &&
    fsi_lrm.get_level_for_source(3) == 3 &&
    fsi_lrm.get_resolved_direction_for_source(3) ==
    @text.TextDirection::right_to_left()

  let ok = lrm_class == "L" &&
    rlm_class == "R" &&
    alm_class == "AL" &&
    base_ok &&
    w1_ok &&
    numbers_ok &&
    n_rules_ok &&
    fsi_ok

  add_conformance_case(
    cases,
    "bidi.lrm_rlm_alm.classes",
    "bidi",
    "U+200E / U+200F / U+061C; A LRM acute; A RLM acute; A ALM acute; LRM 1; RLM 1; ALM 1; A RLM ! Hebrew; Hebrew LRM ! ABC; A FSI LRM Hebrew PDI B",
    "LRM is L, RLM is R, and ALM is AL under Unicode 16, driving base direction, W1/W2/W3/W7, N rules, and FSI scanning",
    "classes=" +
    lrm_class +
    "," +
    rlm_class +
    "," +
    alm_class +
    " base_ok=" +
    bool_text(base_ok) +
    " w1_ok=" +
    bool_text(w1_ok) +
    " numbers_ok=" +
    bool_text(numbers_ok) +
    " n_rules_ok=" +
    bool_text(n_rules_ok) +
    " fsi_ok=" +
    bool_text(fsi_ok),
    ok,
  )
}

///|
fn run_bidi_cases(cases : Array[ConformanceCase]) -> Unit {
  let text = "ABC \u{05D0}\u{05D1}\u{05D2} 123"
  let plan = @text.plan_bidi_runs(text)
  add_conformance_case(
    cases,
    "bidi.visual.latin_hebrew",
    "bidi",
    text,
    "visual order is ABC, reversed Hebrew, then 123",
    "runs=" +
    visual_run_debug(plan) +
    " visual=\"" +
    @text.bidi_visual_text(text, plan) +
    "\"",
    plan.run_count() == 3 &&
    @text.bidi_visual_text(text, plan) == "ABC \u{05D2}\u{05D1}\u{05D0} 123",
  )

  let rtl = "\u{05D0}\u{05D1}\u{05D2} 123"
  let rtl_plan = @text.plan_bidi_runs(rtl)
  add_conformance_case(
    cases,
    "bidi.visual.rtl_base",
    "bidi",
    rtl,
    "RTL paragraph reverses run order for a trailing LTR run",
    "base=rtl runs=" +
    visual_run_debug(rtl_plan) +
    " visual=\"" +
    @text.bidi_visual_text(rtl, rtl_plan) +
    "\"",
    rtl_plan.get_base_direction() == @text.TextDirection::right_to_left() &&
    rtl_plan.run_count() == 2 &&
    rtl_plan.visual_order_differs() &&
    @text.bidi_visual_text(rtl, rtl_plan) == "123 \u{05D2}\u{05D1}\u{05D0}",
  )

  let arabic = "hello \u{0645}\u{0631}\u{062D}\u{0628}\u{0627} world"
  let arabic_plan = @text.plan_bidi_runs(arabic)
  add_conformance_case(
    cases,
    "bidi.visual.arabic",
    "bidi",
    arabic,
    "Arabic run is reversed while surrounding Latin runs keep order",
    "runs=" +
    visual_run_debug(arabic_plan) +
    " visual=\"" +
    @text.bidi_visual_text(arabic, arabic_plan) +
    "\"",
    arabic_plan.run_count() == 3 &&
    @text.bidi_visual_text(arabic, arabic_plan) ==
    "hello \u{0627}\u{0628}\u{062D}\u{0631}\u{0645} world",
  )

  let system = suite_system()
  let config = suite_layout_config(1000.0)
  let mut caret_ok = true
  let indices = []
  for run in plan.get_runs() {
    for boundary in [run.get_start_index(), run.get_end_index()] {
      match system.caret_for_text("unicode", text, boundary, config) {
        Ok(caret) => {
          indices.push(caret.get_index())
          if caret.get_index() != boundary ||
            !@text.is_grapheme_boundary(text, boundary) {
            caret_ok = false
          }
        }
        Err(_) => caret_ok = false
      }
    }
  }
  add_conformance_case(
    cases,
    "bidi.caret.run_boundaries",
    "bidi",
    text,
    "caret indices at every bidi run boundary stay exact and cluster-aligned",
    "indices=" + int_list(indices),
    caret_ok,
  )
  suite_add_bd16_canonical_case(cases)
  suite_add_bidi_bn_case(cases)
  suite_add_bidi_mark_classes_case(cases)
}

///|
fn run_combining_cases(cases : Array[ConformanceCase]) -> Unit {
  let text = "e\u{0301}o\u{0308}\u{0308}"
  let clusters = @text.segment_graphemes(text)
  add_conformance_case(
    cases,
    "combining.clusters.count",
    "combining",
    text,
    "two clusters for base+acute and base+double diaeresis",
    "count=" +
    clusters.length().to_string() +
    " boundaries=" +
    int_list(grapheme_boundaries(text)),
    clusters.length() == 2 && grapheme_boundaries(text).length() == 3,
  )

  let system = suite_system()
  let config = suite_layout_config(1000.0)
  let index_one = match system.caret_for_text("unicode", text, 1, config) {
    Ok(caret) => caret
    Err(_) => abort("expected combining caret")
  }
  let index_four = match system.caret_for_text("unicode", text, 4, config) {
    Ok(caret) => caret
    Err(_) => abort("expected combining caret")
  }
  add_conformance_case(
    cases,
    "combining.caret.boundaries",
    "combining",
    text,
    "caret inside a base+mark cluster snaps to a cluster boundary",
    "index1=" + caret_debug(index_one) + " index4=" + caret_debug(index_four),
    index_one.get_index() == 0 &&
    index_one.get_x() == 0.0 &&
    index_four.get_index() == 5 &&
    index_four.get_x() == 40.0,
  )

  match system.caret_at_text_position("unicode", text, 10.0, 4.0, config) {
    Ok(caret) =>
      add_conformance_case(
        cases,
        "combining.hit_test",
        "combining",
        text,
        "hit testing inside a combining cluster returns its boundary",
        caret_debug(caret),
        @text.is_grapheme_boundary(text, caret.get_index()) &&
        caret.get_index() == 0,
      )
    Err(_) =>
      add_conformance_case(
        cases, "combining.hit_test", "combining", text, "hit testing inside a combining cluster returns its boundary",
        "hit test failed", false,
      )
  }

  match system.selection_rects_for_text("unicode", text, 1, 3, config) {
    Ok(rects) =>
      add_conformance_case(
        cases,
        "combining.selection",
        "combining",
        text,
        "selection endpoints snap to cluster boundaries",
        "rects=" +
        rects.length().to_string() +
        (if rects.length() > 0 {
          " start=" +
          rects[0].get_start_index().to_string() +
          " end=" +
          rects[0].get_end_index().to_string()
        } else {
          ""
        }),
        rects.length() == 1 &&
        rects[0].get_start_index() == 0 &&
        rects[0].get_end_index() == 2,
      )
    Err(_) =>
      add_conformance_case(
        cases, "combining.selection", "combining", text, "selection endpoints snap to cluster boundaries",
        "selection failed", false,
      )
  }

  suite_add_layout_alignment_case(
    cases, "combining.layout.no_inner_break", "combining", "\u{6F22}\u{0301}\u{5B57}\u{0301}",
    24.0,
  )
}

///|
fn run_line_break_cases(cases : Array[ConformanceCase]) -> Unit {
  let al = @text.get_line_break_class(0x0061)
  let hy = @text.get_line_break_class(0x002D)
  let cm = @text.get_line_break_class(0x0301)
  let emodifier = @text.get_line_break_class(0x1F3FB)
  add_conformance_case(
    cases,
    "linebreak.classes",
    "linebreak",
    "a - a U+0301 U+1F3FB",
    "hyphen allows a break, alphabetic pairs and mark/modifier extenders do not",
    "HY+AL=" +
    bool_text(@text.is_line_break_allowed(hy, al)) +
    " AL+AL=" +
    bool_text(@text.is_line_break_allowed(al, al)) +
    " AL+CM=" +
    bool_text(@text.is_line_break_allowed(al, cm)) +
    " AL+EModifier=" +
    bool_text(@text.is_line_break_allowed(al, emodifier)),
    @text.is_line_break_allowed(hy, al) &&
    !@text.is_line_break_allowed(al, al) &&
    !@text.is_line_break_allowed(al, cm) &&
    !@text.is_line_break_allowed(al, emodifier),
  )

  suite_add_layout_alignment_case(
    cases, "linebreak.latin.hyphen", "linebreak", "state-of-the-art", 48.0,
  )
  suite_add_layout_alignment_case(
    cases, "linebreak.latin.word", "linebreak", "alpha beta", 48.0,
  )
  suite_add_layout_alignment_case(
    cases, "linebreak.cjk.no_spaces", "linebreak", "\u{6F22}\u{5B57}\u{304B}\u{306A}",
    16.0,
  )
}

///|
fn run_font_fallback_cases(cases : Array[ConformanceCase]) -> Unit {
  let faces = suite_faces([
    fixture_latin_face(),
    fixture_cjk_face(),
    fixture_emoji_face(),
  ])
  let text = "A\u{6F22}\u{1F600}B"
  let plan = @text.plan_font_fallback(faces, text)
  add_conformance_case(
    cases,
    "fallback.spans.order",
    "fallback",
    text,
    "face order is Latin, CJK, emoji, Latin with no missing scalars",
    "spans=" +
    fallback_span_debug(plan) +
    " missing=" +
    plan.get_missing_char_count().to_string(),
    plan.span_count() == 4 &&
    plan.get_missing_char_count() == 0 &&
    plan.get_spans()[0].get_face_index() == 0 &&
    plan.get_spans()[1].get_face_index() == 1 &&
    plan.get_spans()[2].get_face_index() == 2 &&
    plan.get_spans()[3].get_face_index() == 0,
  )

  let missing_text = "A\u{10348}B"
  let missing_plan = @text.plan_font_fallback(faces, missing_text)
  add_conformance_case(
    cases,
    "fallback.missing.count",
    "fallback",
    missing_text,
    "uncovered scalar increments missing count and uses face -1",
    "spans=" +
    fallback_span_debug(missing_plan) +
    " missing=" +
    missing_plan.get_missing_char_count().to_string(),
    missing_plan.get_missing_char_count() == 1 &&
    missing_plan.span_count() == 3 &&
    missing_plan.get_spans()[1].is_missing(),
  )

  let duplicate_faces = suite_faces([fixture_latin_face(), fixture_cjk_face()])
  let first = @text.select_font_face_index_for_char(duplicate_faces, 0x41)
  add_conformance_case(
    cases,
    "fallback.first_face_preferred",
    "fallback",
    "A",
    "the first covering face wins even when a later face also covers the scalar",
    "selected=" + first.to_string(),
    first == 0,
  )

  let cjk_text = "A\u{6F22}B"
  let cjk_plan = @text.plan_font_fallback(
    suite_faces([fixture_latin_face(), fixture_cjk_face()]),
    cjk_text,
  )
  let boundaries = []
  let mut cursor = 0
  for span in cjk_plan.get_spans() {
    cursor = cursor + span.get_char_count()
    boundaries.push(cursor)
  }
  add_conformance_case(
    cases,
    "fallback.caret_span_boundaries",
    "fallback",
    cjk_text,
    "fallback span boundaries are valid caret/grapheme boundaries",
    "span_boundaries=" + int_list(boundaries),
    boundaries.length() == 3 &&
    @text.is_grapheme_boundary(cjk_text, boundaries[0]) &&
    @text.is_grapheme_boundary(cjk_text, boundaries[1]) &&
    @text.is_grapheme_boundary(cjk_text, boundaries[2]),
  )
}

///|
fn run_fixture_cases(cases : Array[ConformanceCase]) -> Unit {
  let codepoints = [
    0x0020, 0x0041, 0x0301, 0x05D0, 0x0627, 0x304B, 0x6F22, 0xD55C, 0x1F44D, 0x1F3FD,
    0x200D,
  ]
  match face_from_codepoints(codepoints) {
    Ok(face) => {
      let mut covered = true
      for codepoint in codepoints {
        if !face.has_glyph_for_char(codepoint) {
          covered = false
        }
      }
      add_conformance_case(
        cases,
        "fixtures.generated_face",
        "fixtures",
        "A U+0301 U+05D0 U+0627 U+304B U+6F22 U+D55C U+1F44D U+1F3FD U+200D",
        "generated fixture face parses and covers every requested scalar",
        "covered=" + bool_text(covered),
        covered,
      )
    }
    Err(_) =>
      add_conformance_case(
        cases, "fixtures.generated_face", "fixtures", "generated fixture face", "generated fixture face parses and covers every requested scalar",
        "parse failed", false,
      )
  }
}

///|
fn run_text_conformance_cases() -> Array[ConformanceCase] {
  let cases = []
  run_cjk_cases(cases)
  run_emoji_cases(cases)
  run_bidi_cases(cases)
  run_combining_cases(cases)
  run_line_break_cases(cases)
  run_font_fallback_cases(cases)
  run_fixture_cases(cases)
  cases
}
