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
