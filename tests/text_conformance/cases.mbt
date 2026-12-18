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
