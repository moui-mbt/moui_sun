///|
test "generated fixture has the official Unicode 16 case count" {
  assert_eq(@text_grapheme.grapheme_break_cases.length(), 1093)
  assert_eq(
    @text_grapheme.grapheme_break_cases.length(),
    @text_grapheme.grapheme_official_case_count,
  )
  assert_eq(@text_grapheme.grapheme_break_cases[0].id, "case-0001")
  assert_eq(@text_grapheme.grapheme_break_cases[1092].id, "case-1093")
}

///|
test "generated provenance names the four verified Unicode 16 sources" {
  assert_eq(@text_grapheme.grapheme_unicode_sources.length(), 4)
  assert_eq(
    @text_grapheme.grapheme_unicode_sources[0].sha256,
    "ee2b9354d270ac061b29f09662cafea06341d77e704b8cc6bd72aaeeda363cb5",
  )
  assert_eq(
    @text_grapheme.grapheme_unicode_sources[1].sha256,
    "c29360bd6f7132811d701d29069541e827eb44bfc4c8fbde8c370d6982689dc1",
  )
  assert_eq(
    @text_grapheme.grapheme_unicode_sources[2].sha256,
    "39d35161f2954497f69e08bdb9e701493f476a3d30222de20028feda36c1dabd",
  )
  assert_eq(
    @text_grapheme.grapheme_unicode_sources[3].sha256,
    "f1365a5173eee18e1f98b240cdc492e84a25f1ce7e0c9d1094eb29c41a22696a",
  )
}

///|
test "all official cases pass and the canonical checksum is stable" {
  let mut passed = 0
  let mut checksum : UInt64 = 14695981039346656037UL
  for record in @text_grapheme.grapheme_break_cases {
    let result = @text_grapheme.grapheme_evaluate_case(record)
    if result.passed {
      passed = passed + 1
    }
    checksum = @text_grapheme.grapheme_fnv1a64_text(
      @text_grapheme.grapheme_canonical_case_payload(result),
      checksum,
    )
  }
  assert_eq(passed, 1093)
  assert_eq(@text_grapheme.grapheme_hex_u64(checksum), "163423ceabdfb015")
}

///|
test "boundary API agrees with corrected conjunct and ZWJ contexts" {
  let conjunct = "\u{0915}\u{094D}\u{0915}"
  assert_eq(@text.grapheme_cluster_count(conjunct), 1)
  assert_false(@text.is_grapheme_boundary(conjunct, 1))
  assert_false(@text.is_grapheme_boundary(conjunct, 2))
  assert_eq(@text.snap_grapheme_index(conjunct, 2), 0)
  assert_eq(@text.next_grapheme_boundary(conjunct, 0), 3)

  let generic_zwj = "A\u{200D}B"
  assert_eq(@text.grapheme_cluster_count(generic_zwj), 2)
  assert_true(@text.is_grapheme_boundary(generic_zwj, 2))
  assert_false(@text.is_grapheme_boundary(generic_zwj, 1))
  assert_eq(@text.ceil_grapheme_index(generic_zwj, 1), 2)
}
