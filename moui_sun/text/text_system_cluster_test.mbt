///|
fn make_cluster_test_cmap(codepoints : Array[Int32]) -> Array[Byte] {
  let out = []
  append_u16(out, 0) // version
  append_u16(out, 1) // numTables
  append_u16(out, 3) // platform
  append_u16(out, 10) // encoding
  append_u32(out, 12) // subtable offset
  append_u16(out, 12) // format
  append_u16(out, 0) // reserved
  append_u32(out, 16 + 12 * codepoints.length()) // length
  append_u32(out, 0) // language
  append_u32(out, codepoints.length()) // nGroups
  for index in 0..<codepoints.length() {
    let codepoint = codepoints[index]
    append_u32(out, codepoint)
    append_u32(out, codepoint)
    append_u32(out, index + 1)
  }
  out
}

///|
fn make_cluster_test_hmtx(glyph_count : Int32) -> Array[Byte] {
  let out = []
  for _ in 0..<glyph_count {
    append_u16(out, 5)
    append_i16(out, 0)
  }
  out
}

///|
fn make_cluster_test_font(codepoints : Array[Int32]) -> Bytes {
  let glyph_count = codepoints.length() + 1
  let offsets = []
  for _ in 0..<(glyph_count + 1) {
    offsets.push(0)
  }
  make_structural_font_with_core_tables(
    make_head_table(),
    make_hhea_table_with(10, 0, 0, glyph_count),
    make_cluster_test_hmtx(glyph_count),
    make_maxp_table_with(glyph_count),
    make_cluster_test_cmap(codepoints),
    make_loca_table_from_offsets(offsets),
    [],
    None,
  )
}

///|
fn register_cluster_test_font(
  system : @text.TextSystem,
  key : String,
  codepoints : Array[Int32],
) -> Unit {
  match system.register_font_bytes(key, make_cluster_test_font(codepoints)) {
    Ok(_) => ()
    Err(_) => abort("expected registered cluster test font")
  }
}

///|
fn cluster_test_config() -> @text.LayoutConfig {
  @text.LayoutConfig::new(max_width=800.0, font_size=16.0, line_height=24.0)
}

///|
fn require_cluster_caret(
  system : @text.TextSystem,
  text : String,
  index : Int32,
) -> @text.TextCaret {
  match system.caret_for_text("cluster", text, index, cluster_test_config()) {
    Ok(caret) => caret
    Err(_) => abort("expected cluster caret geometry")
  }
}

///|
test "combining-mark caret geometry never enters a cluster" {
  let system = @text.TextSystem::new()
  register_cluster_test_font(system, "cluster", [0x65, 0x301, 0x6F, 0x308])
  let text = "e\u{0301}o\u{0308}\u{0308}"
  assert_eq(require_cluster_caret(system, text, 1).get_index(), 0)
  assert_eq(require_cluster_caret(system, text, 1).get_x(), 0.0)
  assert_eq(require_cluster_caret(system, text, 2).get_index(), 2)
  assert_eq(require_cluster_caret(system, text, 2).get_x(), 16.0)
  assert_eq(require_cluster_caret(system, text, 3).get_index(), 2)
  assert_eq(require_cluster_caret(system, text, 4).get_index(), 5)
  assert_eq(require_cluster_caret(system, text, 4).get_x(), 40.0)
  assert_eq(require_cluster_caret(system, text, 5).get_index(), 5)
  assert_eq(require_cluster_caret(system, text, 5).get_x(), 40.0)
}

///|
test "combining-mark hit testing and selection snap to cluster boundaries" {
  let system = @text.TextSystem::new()
  register_cluster_test_font(system, "cluster", [0x65, 0x301, 0x6F, 0x308])
  let text = "e\u{0301}o\u{0308}\u{0308}"
  match
    system.caret_at_text_position(
      "cluster",
      text,
      10.0,
      4.0,
      cluster_test_config(),
    ) {
    Ok(caret) => {
      assert_eq(caret.get_index(), 0)
      assert_eq(caret.get_x(), 0.0)
    }
    Err(_) => abort("expected cluster hit-test caret")
  }
  match
    system.selection_rects_for_text(
      "cluster",
      text,
      1,
      3,
      cluster_test_config(),
    ) {
    Ok(rects) => {
      assert_eq(rects.length(), 1)
      assert_eq(rects[0].get_start_index(), 0)
      assert_eq(rects[0].get_end_index(), 2)
      assert_eq(rects[0].get_width(), 16.0)
    }
    Err(_) => abort("expected cluster selection rect")
  }
}

///|
test "ZWJ emoji caret geometry never enters a cluster" {
  let system = @text.TextSystem::new()
  register_cluster_test_font(system, "cluster", [
    0x1F466, 0x1F467, 0x1F469, 0x200D,
  ])
  let text = "\u{1F469}\u{200D}\u{1F469}\u{200D}\u{1F467}\u{200D}\u{1F466}"
  for index in 1..<11 {
    let caret = require_cluster_caret(system, text, index)
    assert_true(@text.is_grapheme_boundary(text, caret.get_index()))
    assert_true(caret.get_index() is 0 || caret.get_index() is 11)
  }
  assert_eq(require_cluster_caret(system, text, 11).get_index(), 11)
  assert_eq(require_cluster_caret(system, text, 11).get_x(), 56.0)
  match
    system.selection_rects_for_text(
      "cluster",
      text,
      3,
      7,
      cluster_test_config(),
    ) {
    Ok(rects) => {
      assert_eq(rects.length(), 1)
      assert_eq(rects[0].get_start_index(), 0)
      assert_eq(rects[0].get_end_index(), 11)
    }
    Err(_) => abort("expected ZWJ selection rect")
  }
}

///|
test "modifier and flag caret geometry never enters a cluster" {
  let system = @text.TextSystem::new()
  register_cluster_test_font(system, "cluster", [
    0x1F1E8, 0x1F1F3, 0x1F3FD, 0x1F44D,
  ])
  let skin = "\u{1F44D}\u{1F3FD}"
  assert_eq(require_cluster_caret(system, skin, 2).get_index(), 0)
  let flag = "\u{1F1E8}\u{1F1F3}"
  assert_eq(require_cluster_caret(system, flag, 2).get_index(), 0)
  assert_eq(require_cluster_caret(system, flag, 4).get_index(), 4)
}

///|
test "layout lines break only at grapheme boundaries" {
  let face = match
    @text.FontFace::from_bytes(make_cluster_test_font([0x0301, 0x5B57, 0x6F22])) {
    Ok(face) => face
    Err(_) => abort("expected cluster layout font")
  }
  let text = "\u{6F22}\u{0301}\u{5B57}\u{0301}"
  let layout = @text.TextLayout::layout(
    face,
    text,
    @text.LayoutConfig::new(max_width=24.0, font_size=16.0, line_height=24.0),
  )
  let runs = layout.get_runs()
  assert_true(runs.length() > 1)
  let mut cursor = 0
  for run in runs {
    cursor = cursor + run.glyph_count()
    assert_true(@text.is_grapheme_boundary(text, cursor))
  }
  assert_eq(cursor, 4)
}

///|
test "hyphenated words break after the hyphen, not before it" {
  let face = match
    @text.FontFace::from_bytes(
      make_cluster_test_font([
        0x20, 0x2D, 0x61, 0x65, 0x66, 0x68, 0x6F, 0x72, 0x73, 0x74,
      ]),
    ) {
    Ok(face) => face
    Err(_) => abort("expected hyphen layout font")
  }
  let text = "state-of-the-art"
  let layout = @text.TextLayout::layout(
    face,
    text,
    @text.LayoutConfig::new(max_width=48.0, font_size=16.0, line_height=24.0),
  )
  let runs = layout.get_runs()
  assert_true(runs.length() > 1)
  let mut cursor = 0
  for run in runs {
    let line_start = cursor
    cursor = cursor + run.glyph_count()
    assert_true(@text.is_grapheme_boundary(text, cursor))
    if line_start > 0 {
      assert_true(text.get_char(line_start) != Some('-'))
    }
    if cursor < text.length() {
      assert_eq(text.get_char(cursor - 1), Some('-'))
    }
  }
  assert_eq(cursor, text.length())
}
