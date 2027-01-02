///|
test "segment_graphemes keeps combining marks with their base" {
  let text = "e\u{0301}o\u{0308}\u{0308}"
  let clusters = @text.segment_graphemes(text)
  assert_eq(clusters.length(), 2)
  assert_eq(clusters[0].get_start_index(), 0)
  assert_eq(clusters[0].get_end_index(), 2)
  assert_eq(clusters[1].get_start_index(), 2)
  assert_eq(clusters[1].get_end_index(), 5)
  assert_true(@text.is_grapheme_boundary(text, 0))
  assert_true(@text.is_grapheme_boundary(text, 2))
  assert_true(@text.is_grapheme_boundary(text, 5))
  assert_false(@text.is_grapheme_boundary(text, 1))
  assert_false(@text.is_grapheme_boundary(text, 3))
  assert_false(@text.is_grapheme_boundary(text, 4))
  assert_eq(@text.snap_grapheme_index(text, 1), 0)
  assert_eq(@text.snap_grapheme_index(text, 3), 2)
  assert_eq(@text.snap_grapheme_index(text, 4), 2)
  assert_eq(@text.ceil_grapheme_index(text, 1), 2)
}

///|
test "segment_graphemes treats ZWJ emoji as one cluster" {
  let text = "\u{1F469}\u{200D}\u{1F469}\u{200D}\u{1F467}\u{200D}\u{1F466}"
  let clusters = @text.segment_graphemes(text)
  assert_eq(clusters.length(), 1)
  assert_eq(clusters[0].get_start_index(), 0)
  assert_eq(clusters[0].get_end_index(), 11)
  assert_eq(@text.grapheme_cluster_count(text), 1)
  for index in 1..<11 {
    assert_false(@text.is_grapheme_boundary(text, index))
    assert_eq(@text.snap_grapheme_index(text, index), 0)
  }
}

///|
test "segment_graphemes keeps modifiers, flags, and variation selectors" {
  let skin = "\u{1F44D}\u{1F3FD}"
  let flag = "\u{1F1E8}\u{1F1F3}"
  let heart = "\u{2764}\u{FE0F}"
  let keycap = "1\u{FE0F}\u{20E3}"
  assert_eq(@text.grapheme_cluster_count(skin), 1)
  assert_eq(@text.grapheme_cluster_count(flag), 1)
  assert_eq(@text.grapheme_cluster_count(heart), 1)
  assert_eq(@text.grapheme_cluster_count(keycap), 1)
  assert_eq(
    @text.grapheme_cluster_count("\u{1F1E8}\u{1F1F3}\u{1F1FA}\u{1F1F8}"),
    2,
  )
}

///|
test "segment_graphemes handles Hangul conjoining jamo" {
  let text = "\u{1100}\u{1161}\u{11A8}\u{1100}\u{1161}"
  let clusters = @text.segment_graphemes(text)
  assert_eq(clusters.length(), 2)
  assert_eq(clusters[0].get_end_index(), 3)
  assert_eq(clusters[1].get_end_index(), 5)
}

///|
test "segment_graphemes applies GB9a SpacingMark" {
  let text = "a\u{0903}b"
  let clusters = @text.segment_graphemes(text)
  assert_eq(clusters.length(), 2)
  assert_eq(clusters[0].get_end_index(), 2)
  assert_eq(clusters[1].get_start_index(), 2)
  assert_false(@text.is_grapheme_boundary(text, 1))
  assert_true(@text.is_grapheme_boundary(text, 2))
}

///|
test "segment_graphemes applies GB9b Prepend after control precedence" {
  let attached = "\u{0600}a"
  assert_eq(@text.grapheme_cluster_count(attached), 1)
  assert_eq(@text.segment_graphemes(attached)[0].get_end_index(), 2)
  assert_false(@text.is_grapheme_boundary(attached, 1))

  let control = "\u{0600}\u{000D}"
  let clusters = @text.segment_graphemes(control)
  assert_eq(clusters.length(), 2)
  assert_eq(clusters[0].get_end_index(), 1)
  assert_eq(clusters[1].get_start_index(), 1)
}

///|
test "segment_graphemes applies GB9c Indic conjunct context" {
  let conjunct = "\u{0915}\u{094D}\u{0915}"
  assert_eq(@text.grapheme_cluster_count(conjunct), 1)
  assert_eq(@text.segment_graphemes(conjunct)[0].get_end_index(), 3)
  assert_false(@text.is_grapheme_boundary(conjunct, 1))
  assert_false(@text.is_grapheme_boundary(conjunct, 2))

  let with_extend = "\u{0915}\u{0900}\u{094D}\u{0900}\u{0915}"
  assert_eq(@text.grapheme_cluster_count(with_extend), 1)

  let without_linker = "\u{0915}\u{0900}\u{0915}"
  let clusters = @text.segment_graphemes(without_linker)
  assert_eq(clusters.length(), 2)
  assert_eq(clusters[0].get_end_index(), 2)
  assert_eq(clusters[1].get_start_index(), 2)

  let orphan_linker = "\u{0900}\u{094D}\u{0915}"
  assert_eq(@text.grapheme_cluster_count(orphan_linker), 2)
}

///|
test "segment_graphemes applies GB11 Extended_Pictographic context only" {
  let joined = "\u{2764}\u{FE0F}\u{200D}\u{2764}"
  assert_eq(@text.grapheme_cluster_count(joined), 1)
  assert_eq(@text.segment_graphemes(joined)[0].get_end_index(), 4)

  let generic_zwj = "A\u{200D}B"
  let clusters = @text.segment_graphemes(generic_zwj)
  assert_eq(clusters.length(), 2)
  assert_eq(clusters[0].get_end_index(), 2)
  assert_eq(clusters[1].get_start_index(), 2)
  assert_false(@text.is_grapheme_boundary(generic_zwj, 1))
  assert_true(@text.is_grapheme_boundary(generic_zwj, 2))

  let reset_zwj = "\u{2764}\u{200D}\u{200D}\u{2764}"
  let reset_clusters = @text.segment_graphemes(reset_zwj)
  assert_eq(reset_clusters.length(), 2)
  assert_eq(reset_clusters[1].get_start_index(), 3)

  let extend_after_zwj = "\u{2764}\u{200D}\u{FE0F}\u{2764}"
  assert_eq(@text.grapheme_cluster_count(extend_after_zwj), 2)
}

///|
test "segment_graphemes tracks GB12 and GB13 regional-indicator parity" {
  let three = "\u{1F1E6}\u{1F1E7}\u{1F1E8}"
  let clusters = @text.segment_graphemes(three)
  assert_eq(clusters.length(), 2)
  assert_eq(clusters[0].get_end_index(), 4)
  assert_eq(clusters[1].get_start_index(), 4)

  let extend_interrupts = "\u{1F1E6}\u{0308}\u{1F1E7}"
  let interrupted = @text.segment_graphemes(extend_interrupts)
  assert_eq(interrupted.length(), 2)
  assert_eq(interrupted[1].get_start_index(), 3)
}

///|
test "segment_graphemes applies control precedence before Extend rules" {
  let crlf = "\u{000D}\u{000A}"
  assert_eq(@text.grapheme_cluster_count(crlf), 1)
  assert_eq(@text.segment_graphemes(crlf)[0].get_end_index(), 2)

  let extend_then_control = "\u{0301}\u{000D}"
  let clusters = @text.segment_graphemes(extend_then_control)
  assert_eq(clusters.length(), 2)
  assert_eq(clusters[0].get_end_index(), 1)
  assert_eq(clusters[1].get_start_index(), 1)
}

///|
test "grapheme boundary helpers follow corrected cluster contexts" {
  let generic_zwj = "A\u{200D}B"
  assert_eq(@text.snap_grapheme_index(generic_zwj, 1), 0)
  assert_eq(@text.ceil_grapheme_index(generic_zwj, 1), 2)
  assert_eq(@text.nearest_grapheme_index(generic_zwj, 1), 0)
  assert_eq(@text.next_grapheme_boundary(generic_zwj, 0), 2)
  assert_eq(@text.previous_grapheme_boundary(generic_zwj, 1), 0)
  assert_eq(@text.previous_grapheme_boundary(generic_zwj, 2), 2)

  let conjunct = "\u{0915}\u{094D}\u{0915}"
  for index in 1..<3 {
    assert_false(@text.is_grapheme_boundary(conjunct, index))
    assert_eq(@text.snap_grapheme_index(conjunct, index), 0)
  }
  assert_eq(@text.next_grapheme_boundary(conjunct, 0), 3)
}
