///|
test "bidi plan reverses Hebrew runs without splitting clusters" {
  let text = "ABC \u{05D0}\u{05D1}\u{05D2} 123"
  let plan = @text.plan_bidi_runs(text)
  assert_eq(plan.get_base_direction(), @text.TextDirection::left_to_right())
  assert_eq(plan.run_count(), 3)
  assert_true(plan.visual_order_differs())
  let runs = plan.get_runs()
  assert_eq(runs[0].get_direction(), @text.TextDirection::left_to_right())
  assert_eq(runs[0].get_start_index(), 0)
  assert_eq(runs[0].get_end_index(), 4)
  assert_eq(runs[1].get_direction(), @text.TextDirection::right_to_left())
  assert_eq(runs[1].get_start_index(), 4)
  assert_eq(runs[1].get_end_index(), 8)
  assert_eq(runs[2].get_direction(), @text.TextDirection::left_to_right())
  assert_eq(runs[2].get_start_index(), 8)
  assert_eq(runs[2].get_end_index(), 11)
  assert_eq(
    @text.bidi_visual_text(text, plan),
    "ABC 123 \u{05D2}\u{05D1}\u{05D0}",
  )
  for run in runs {
    assert_true(@text.is_grapheme_boundary(text, run.get_start_index()))
    assert_true(@text.is_grapheme_boundary(text, run.get_end_index()))
  }
}

///|
test "bidi plan reverses run order for RTL base direction" {
  let text = "\u{05D0}\u{05D1}\u{05D2} 123"
  let plan = @text.plan_bidi_runs(text)
  assert_eq(plan.get_base_direction(), @text.TextDirection::right_to_left())
  assert_eq(plan.run_count(), 2)
  assert_true(plan.visual_order_differs())
  let visual = plan.get_visual_runs()
  assert_eq(visual[0].get_direction(), @text.TextDirection::left_to_right())
  assert_eq(visual[0].get_start_index(), 4)
  assert_eq(visual[1].get_direction(), @text.TextDirection::right_to_left())
  assert_eq(visual[1].get_start_index(), 0)
  assert_eq(@text.bidi_visual_text(text, plan), "123 \u{05D2}\u{05D1}\u{05D0}")
}

///|
test "bidi neutral runs take the surrounding strong direction" {
  let text = "\u{05D0}\u{05D1}\u{05D2} \u{05D0}\u{05D1}\u{05D2}"
  let plan = @text.plan_bidi_runs(text)
  assert_eq(plan.get_base_direction(), @text.TextDirection::right_to_left())
  assert_eq(plan.run_count(), 1)
  assert_eq(
    @text.bidi_visual_text(text, plan),
    "\u{05D2}\u{05D1}\u{05D0} \u{05D2}\u{05D1}\u{05D0}",
  )
}

///|
test "bidi plan maps mixed Latin Hebrew Arabic digits and clusters" {
  let text = "ABC \u{05D0}e\u{0301}\u{0627}\u{0645} 123"
  let plan = @text.plan_bidi_runs(text)
  assert_eq(plan.get_base_direction(), @text.TextDirection::left_to_right())
  assert_eq(plan.run_count(), 5)
  assert_true(plan.visual_order_differs())
  let logical = plan.get_logical_clusters()
  let visual = plan.get_visual_clusters()
  assert_eq(logical.length(), 12)
  assert_eq(visual.length(), 12)
  for cluster in logical {
    assert_true(@text.is_grapheme_boundary(text, cluster.get_source_start()))
    assert_true(@text.is_grapheme_boundary(text, cluster.get_source_end()))
  }
  assert_eq(
    @text.bidi_visual_text(text, plan),
    "ABC \u{05D0}e\u{0301}123 \u{0645}\u{0627}",
  )
  // The combining acute mark stays attached to `e` and maps to the same
  // visual cluster as its base character.
  inspect(plan.visual_index_for_source(5), content="5")
  inspect(plan.visual_index_for_source(6), content="5")
  let combining = match plan.source_range_for_visual_index(5) {
    Some(cluster) => cluster
    None => fail("expected combining cluster mapping")
  }
  inspect(combining.get_source_start(), content="5")
  inspect(combining.get_source_end(), content="7")
  assert_eq(combining.get_direction(), @text.TextDirection::left_to_right())
  // The two Arabic scalars live in one RTL run whose clusters reverse in
  // visual order without touching the surrounding Latin runs.
  inspect(plan.visual_index_for_source(7), content="11")
  inspect(plan.visual_index_for_source(8), content="10")
  let meem = match plan.source_range_for_visual_index(10) {
    Some(cluster) => cluster
    None => fail("expected Arabic cluster mapping")
  }
  inspect(meem.get_source_start(), content="8")
  inspect(meem.get_source_end(), content="9")
  assert_eq(meem.get_direction(), @text.TextDirection::right_to_left())
}

///|
test "bidi plan reverses RTL base runs with embedded LTR and digits" {
  let text = "\u{05D0}\u{05D1}ABC\u{05D2}\u{05D3}123\u{05D4}\u{05D5}"
  let plan = @text.plan_bidi_runs(text)
  assert_eq(plan.get_base_direction(), @text.TextDirection::right_to_left())
  assert_true(plan.visual_order_differs())
  let visual_runs = plan.get_visual_runs()
  assert_eq(visual_runs.length(), 5)
  assert_eq(visual_runs[0].get_start_index(), 10)
  assert_eq(
    visual_runs[0].get_direction(),
    @text.TextDirection::right_to_left(),
  )
  assert_eq(visual_runs[1].get_start_index(), 7)
  assert_eq(
    visual_runs[1].get_direction(),
    @text.TextDirection::left_to_right(),
  )
  assert_eq(visual_runs[2].get_start_index(), 5)
  assert_eq(
    visual_runs[2].get_direction(),
    @text.TextDirection::right_to_left(),
  )
  assert_eq(visual_runs[3].get_start_index(), 2)
  assert_eq(
    visual_runs[3].get_direction(),
    @text.TextDirection::left_to_right(),
  )
  assert_eq(visual_runs[4].get_start_index(), 0)
  assert_eq(
    visual_runs[4].get_direction(),
    @text.TextDirection::right_to_left(),
  )
  assert_eq(
    @text.bidi_visual_text(text, plan),
    "\u{05D5}\u{05D4}123\u{05D3}\u{05D2}ABC\u{05D1}\u{05D0}",
  )
  inspect(plan.visual_index_for_source(11), content="0")
  inspect(plan.visual_index_for_source(10), content="1")
  inspect(plan.visual_index_for_source(7), content="2")
  inspect(plan.visual_index_for_source(6), content="5")
  inspect(plan.visual_index_for_source(5), content="6")
  inspect(plan.visual_index_for_source(2), content="7")
  inspect(plan.visual_index_for_source(0), content="11")
  for cluster in plan.get_logical_clusters() {
    assert_true(@text.is_grapheme_boundary(text, cluster.get_source_start()))
    assert_true(@text.is_grapheme_boundary(text, cluster.get_source_end()))
  }
}

///|
test "bidi visual text mirrors ASCII brackets in RTL clusters" {
  let text = "\u{05D0}(\u{05D1})"
  let plan = @text.plan_bidi_runs(text)
  assert_eq(plan.get_base_direction(), @text.TextDirection::right_to_left())
  assert_eq(@text.bidi_visual_text(text, plan), "(\u{05D1})\u{05D0}")
  inspect(plan.visual_index_for_source(0), content="3")
  inspect(plan.visual_index_for_source(3), content="0")

  let pairs = "\u{05D0}([{\u{05D1}<]})"
  let pairs_plan = @text.plan_bidi_runs(pairs)
  assert_eq(
    @text.bidi_visual_text(pairs, pairs_plan),
    "({[>\u{05D1}\u{007D}])\u{05D0}",
  )

  let ltr = "ABC ([x])"
  let ltr_plan = @text.plan_bidi_runs(ltr)
  assert_eq(ltr_plan.get_base_direction(), @text.TextDirection::left_to_right())
  assert_eq(@text.bidi_visual_text(ltr, ltr_plan), ltr)
}

///|
test "bidi explicit embeddings overrides and isolates expose levels" {
  let nested = "A\u{202B}\u{05D0}\u{202A}BC\u{202C}\u{05D1}\u{202C}E"
  let nested_plan = @text.plan_bidi_runs(nested)
  assert_eq(
    nested_plan.get_base_direction(),
    @text.TextDirection::left_to_right(),
  )
  assert_eq(nested_plan.get_level_for_source(0), 0)
  assert_eq(nested_plan.get_level_for_source(1), 0)
  assert_eq(nested_plan.get_level_for_source(2), 1)
  assert_eq(nested_plan.get_level_for_source(3), 1)
  assert_eq(nested_plan.get_level_for_source(4), 2)
  assert_eq(nested_plan.get_level_for_source(5), 2)
  assert_eq(nested_plan.get_level_for_source(6), 1)
  assert_eq(nested_plan.get_level_for_source(7), 1)
  assert_eq(nested_plan.get_level_for_source(8), 0)
  assert_eq(
    nested_plan.get_resolved_direction_for_source(4),
    @text.TextDirection::left_to_right(),
  )
  assert_eq(
    nested_plan.get_resolved_direction_for_source(2),
    @text.TextDirection::right_to_left(),
  )
  assert_eq(@text.bidi_visual_text(nested, nested_plan), "A\u{05D1}BC\u{05D0}E")

  let overridden = "\u{202D}\u{05D0}\u{05D1}\u{05D2}\u{202C}"
  let rtl_base = "A" + overridden + "B"
  let override_plan = @text.plan_bidi_runs(rtl_base)
  assert_eq(override_plan.get_level_for_source(1), 0)
  assert_eq(override_plan.get_level_for_source(2), 2)
  assert_eq(override_plan.get_level_for_source(3), 2)
  assert_eq(override_plan.get_level_for_source(4), 2)
  assert_eq(
    override_plan.get_resolved_direction_for_source(2),
    @text.TextDirection::left_to_right(),
  )
  assert_eq(
    @text.bidi_visual_text(rtl_base, override_plan),
    "A\u{05D0}\u{05D1}\u{05D2}B",
  )

  let reordered = "A\u{202E}BCD\u{202C}E"
  let reordered_plan = @text.plan_bidi_runs(reordered)
  assert_eq(reordered_plan.get_level_for_source(2), 1)
  assert_eq(reordered_plan.get_level_for_source(3), 1)
  assert_eq(reordered_plan.get_level_for_source(4), 1)
  assert_eq(
    reordered_plan.get_resolved_direction_for_source(2),
    @text.TextDirection::right_to_left(),
  )
  assert_eq(@text.bidi_visual_text(reordered, reordered_plan), "ADCBE")
}

///|
test "bidi isolates select directions and nest levels deterministically" {
  let rli = "A\u{2067}\u{0627}\u{0645}\u{2069}B"
  let rli_plan = @text.plan_bidi_runs(rli)
  assert_eq(rli_plan.get_level_for_source(0), 0)
  assert_eq(rli_plan.get_level_for_source(1), 0)
  assert_eq(rli_plan.get_level_for_source(2), 1)
  assert_eq(rli_plan.get_level_for_source(3), 1)
  assert_eq(rli_plan.get_level_for_source(4), 0)
  assert_eq(rli_plan.get_level_for_source(5), 0)
  assert_eq(
    rli_plan.get_resolved_direction_for_source(2),
    @text.TextDirection::right_to_left(),
  )
  assert_eq(@text.bidi_visual_text(rli, rli_plan), "A\u{0645}\u{0627}B")
  assert_false(rli_plan.get_logical_clusters()[1].get_removed())
  assert_false(rli_plan.get_logical_clusters()[2].get_removed())

  let fsi_ltr = "A\u{2068}BC\u{2069}D"
  let fsi_ltr_plan = @text.plan_bidi_runs(fsi_ltr)
  assert_eq(fsi_ltr_plan.get_level_for_source(2), 2)
  assert_eq(fsi_ltr_plan.get_level_for_source(3), 2)
  assert_eq(@text.bidi_visual_text(fsi_ltr, fsi_ltr_plan), "ABCD")

  let fsi_rtl = "A\u{2068}\u{05D0}\u{05D1}\u{05D2}\u{2069}B"
  let fsi_rtl_plan = @text.plan_bidi_runs(fsi_rtl)
  assert_eq(fsi_rtl_plan.get_level_for_source(2), 1)
  assert_eq(fsi_rtl_plan.get_level_for_source(3), 1)
  assert_eq(fsi_rtl_plan.get_level_for_source(4), 1)
  assert_eq(
    @text.bidi_visual_text(fsi_rtl, fsi_rtl_plan),
    "A\u{05D2}\u{05D1}\u{05D0}B",
  )

  let nested_isolates = "A\u{2067}\u{0627}\u{2066}BC\u{2069}\u{0645}\u{2069}D"
  let nested_plan = @text.plan_bidi_runs(nested_isolates)
  assert_eq(nested_plan.get_level_for_source(2), 1)
  assert_eq(nested_plan.get_level_for_source(3), 1)
  assert_eq(nested_plan.get_level_for_source(4), 2)
  assert_eq(nested_plan.get_level_for_source(5), 2)
  assert_eq(nested_plan.get_level_for_source(6), 1)
  assert_eq(nested_plan.get_level_for_source(7), 1)
  assert_eq(nested_plan.get_level_for_source(8), 0)
  assert_eq(nested_plan.get_level_for_source(9), 0)
  assert_eq(
    @text.bidi_visual_text(nested_isolates, nested_plan),
    "A\u{0645}BC\u{0627}D",
  )

  let lri_rtl_content = "A\u{2066}\u{05D0}\u{2069}B"
  let lri_plan = @text.plan_bidi_runs(lri_rtl_content)
  assert_eq(lri_plan.get_level_for_source(2), 3)
  assert_eq(
    lri_plan.get_resolved_direction_for_source(2),
    @text.TextDirection::right_to_left(),
  )
  assert_false(lri_plan.get_mirrored_for_source(2))
  assert_eq(@text.bidi_visual_text(lri_rtl_content, lri_plan), "A\u{05D0}B")
}

///|
test "bidi canonical bracket table and mirroring cover nested pairs" {
  let bracket_entries = @text.bidi_bracket_entries()
  let mirror_entries = @text.bidi_mirror_entries()
  assert_eq(bracket_entries.length(), 128)
  assert_eq(mirror_entries.length(), 428)
  let mut previous = -1
  for entry in bracket_entries {
    let (codepoint, paired, _) = entry
    assert_true(codepoint > previous)
    previous = codepoint
    assert_eq(@text.bidi_mirror_codepoint(codepoint), paired)
  }
  let mut previous_mirror = -1
  for entry in mirror_entries {
    let (codepoint, _) = entry
    assert_true(codepoint > previous_mirror)
    previous_mirror = codepoint
  }
  assert_eq(@text.bidi_mirror_codepoint(0x2208), 0x220B)

  let ornate = "\u{05D0}\u{2045}\u{05D1}\u{2046}"
  let ornate_plan = @text.plan_bidi_runs(ornate)
  assert_eq(ornate_plan.get_level_for_source(0), 1)
  assert_true(ornate_plan.get_mirrored_for_source(1))
  assert_true(ornate_plan.get_mirrored_for_source(3))
  assert_eq(
    @text.bidi_visual_text(ornate, ornate_plan),
    "\u{2045}\u{05D1}\u{2046}\u{05D0}",
  )

  let opposite = "\u{05D0}\u{2045}ABC\u{2046}\u{05D1}"
  let opposite_plan = @text.plan_bidi_runs(opposite)
  assert_eq(opposite_plan.get_level_for_source(1), 1)
  assert_eq(opposite_plan.get_level_for_source(2), 2)
  assert_eq(opposite_plan.get_level_for_source(4), 2)
  assert_eq(
    @text.bidi_visual_text(opposite, opposite_plan),
    "\u{05D1}\u{2045}ABC\u{2046}\u{05D0}",
  )

  let nested = "\u{05D0}\u{3008}\u{2045}\u{2329}\u{05D1}\u{232A}\u{2046}\u{3009}"
  let nested_plan = @text.plan_bidi_runs(nested)
  assert_eq(
    @text.bidi_visual_text(nested, nested_plan),
    "\u{3008}\u{2045}\u{2329}\u{05D1}\u{232A}\u{2046}\u{3009}\u{05D0}",
  )

  let isolate = "A\u{2067}\u{2045}\u{05D1}\u{2046}\u{2069}B"
  let isolate_plan = @text.plan_bidi_runs(isolate)
  assert_eq(isolate_plan.get_level_for_source(2), 1)
  assert_eq(isolate_plan.get_level_for_source(3), 1)
  assert_eq(isolate_plan.get_level_for_source(4), 1)
  assert_eq(
    @text.bidi_visual_text(isolate, isolate_plan),
    "A\u{2045}\u{05D1}\u{2046}B",
  )

  let symbol = "\u{05D0}\u{2208}\u{05D1}"
  let symbol_plan = @text.plan_bidi_runs(symbol)
  assert_true(symbol_plan.get_mirrored_for_source(1))
  assert_eq(
    @text.bidi_visual_text(symbol, symbol_plan),
    "\u{05D1}\u{220B}\u{05D0}",
  )
}

///|
fn bidi_test_codepoint_string(codepoint : Int32) -> String {
  let out = StringBuilder(capacity=2)
  out.write_char(codepoint.unsafe_to_char())
  out.to_string()
}

///|
fn bidi_test_repeat_char(codepoint : Int32, count : Int32) -> String {
  let out = StringBuilder(capacity=count)
  for _ in 0..<count {
    out.write_char(codepoint.unsafe_to_char())
  }
  out.to_string()
}

///|
fn bidi_test_bn_ranges() -> Array[(Int32, Int32)] {
  let ranges : Array[(Int32, Int32)] = [
    (0x0000, 0x0008),
    (0x000E, 0x001B),
    (0x007F, 0x0084),
    (0x0086, 0x009F),
    (0x00AD, 0x00AD),
    (0x180E, 0x180E),
    (0x200B, 0x200D),
    (0x2060, 0x2065),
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
    (0xDFFFE, 0xE00FF),
    (0xE01F0, 0xE0FFF),
    (0xEFFFE, 0xEFFFF),
    (0xFFFFE, 0xFFFFF),
    (0x10FFFE, 0x10FFFF),
  ]
  ranges
}

///|
test "bidi BD16 canonical-equivalent brackets pair and resolve N0 contexts" {
  let direct_mixed = "A\u{05D1}\u{3008}He\u{05D2}\u{3009}\u{05D3}"
  let cross_mixed = "A\u{05D1}\u{3008}He\u{05D2}\u{232A}\u{05D3}"
  let direct_mixed_plan = @text.plan_bidi_runs(direct_mixed)
  let cross_mixed_plan = @text.plan_bidi_runs(cross_mixed)
  assert_eq(cross_mixed_plan, direct_mixed_plan)
  assert_eq(cross_mixed_plan.get_level_for_source(6), 0)
  assert_eq(
    cross_mixed_plan.get_resolved_direction_for_source(6),
    @text.TextDirection::left_to_right(),
  )
  assert_false(cross_mixed_plan.get_mirrored_for_source(6))

  let direct_mixed_b = "A\u{05D1}\u{2329}He\u{05D2}\u{232A}\u{05D3}"
  let cross_mixed_b = "A\u{05D1}\u{2329}He\u{05D2}\u{3009}\u{05D3}"
  let direct_mixed_b_plan = @text.plan_bidi_runs(direct_mixed_b)
  let cross_mixed_b_plan = @text.plan_bidi_runs(cross_mixed_b)
  assert_eq(cross_mixed_b_plan, direct_mixed_b_plan)
  assert_eq(cross_mixed_b_plan.get_level_for_source(6), 0)
  assert_eq(
    cross_mixed_b_plan.get_resolved_direction_for_source(6),
    @text.TextDirection::left_to_right(),
  )

  let direct_embed = "A\u{3008}BC\u{3009}"
  let cross_embed = "A\u{3008}BC\u{232A}"
  assert_eq(
    @text.plan_bidi_runs(cross_embed),
    @text.plan_bidi_runs(direct_embed),
  )
  assert_eq(
    @text.plan_bidi_runs("A\u{2329}BC\u{3009}"),
    @text.plan_bidi_runs("A\u{2329}BC\u{232A}"),
  )

  let direct_opposite = "A\u{05D0}\u{3008}\u{05D1}\u{3009}\u{05D2}"
  let cross_opposite = "A\u{05D0}\u{3008}\u{05D1}\u{232A}\u{05D2}"
  let direct_opposite_plan = @text.plan_bidi_runs(direct_opposite)
  let cross_opposite_plan = @text.plan_bidi_runs(cross_opposite)
  assert_eq(cross_opposite_plan, direct_opposite_plan)
  assert_eq(cross_opposite_plan.get_level_for_source(4), 1)
  assert_eq(
    cross_opposite_plan.get_resolved_direction_for_source(4),
    @text.TextDirection::right_to_left(),
  )
  assert_true(cross_opposite_plan.get_mirrored_for_source(4))

  let direct_opposite_b = "A\u{05D0}\u{2329}\u{05D1}\u{232A}\u{05D2}"
  let cross_opposite_b = "A\u{05D0}\u{2329}\u{05D1}\u{3009}\u{05D2}"
  let direct_opposite_b_plan = @text.plan_bidi_runs(direct_opposite_b)
  let cross_opposite_b_plan = @text.plan_bidi_runs(cross_opposite_b)
  assert_eq(cross_opposite_b_plan, direct_opposite_b_plan)
  assert_eq(cross_opposite_b_plan.get_level_for_source(4), 1)
  assert_true(cross_opposite_b_plan.get_mirrored_for_source(4))

  let direct_preceding = "A\u{3008}\u{05D1}\u{3009}"
  let cross_preceding = "A\u{3008}\u{05D1}\u{232A}"
  let direct_preceding_plan = @text.plan_bidi_runs(direct_preceding)
  let cross_preceding_plan = @text.plan_bidi_runs(cross_preceding)
  assert_eq(cross_preceding_plan, direct_preceding_plan)
  assert_eq(cross_preceding_plan.get_level_for_source(3), 0)
  assert_eq(
    cross_preceding_plan.get_resolved_direction_for_source(3),
    @text.TextDirection::left_to_right(),
  )
  assert_false(cross_preceding_plan.get_mirrored_for_source(3))

  let direct_isolate = "A\u{202B}\u{05D0}\u{3008}\u{05D1}\u{3009}\u{05D2}\u{202C}B"
  let cross_isolate = "A\u{202B}\u{05D0}\u{3008}\u{05D1}\u{232A}\u{05D2}\u{202C}B"
  let direct_isolate_plan = @text.plan_bidi_runs(direct_isolate)
  let cross_isolate_plan = @text.plan_bidi_runs(cross_isolate)
  assert_eq(cross_isolate_plan, direct_isolate_plan)
  assert_eq(cross_isolate_plan.get_level_for_source(5), 1)
  assert_true(cross_isolate_plan.get_mirrored_for_source(5))
}

///|
test "bidi BD16 canonical cross pairs resolve discriminating N0 fixtures" {
  let open_2329_close_3009 = "\u{05D0}A\u{2329}B\u{3009}\u{05D1}"
  let open_2329_close_3009_plan = @text.plan_bidi_runs(open_2329_close_3009)
  assert_eq(
    open_2329_close_3009_plan.get_base_direction(),
    @text.TextDirection::right_to_left(),
  )
  let expected_levels : Array[Int32] = [1, 2, 2, 2, 2, 1]
  for index in 0..<expected_levels.length() {
    assert_eq(
      open_2329_close_3009_plan.get_level_for_source(index),
      expected_levels[index],
    )
  }
  assert_eq(
    open_2329_close_3009_plan.get_resolved_direction_for_source(2),
    @text.TextDirection::left_to_right(),
  )
  assert_eq(
    open_2329_close_3009_plan.get_resolved_direction_for_source(4),
    @text.TextDirection::left_to_right(),
  )
  assert_false(open_2329_close_3009_plan.get_mirrored_for_source(2))
  assert_false(open_2329_close_3009_plan.get_mirrored_for_source(4))
  assert_eq(
    @text.bidi_visual_text(open_2329_close_3009, open_2329_close_3009_plan),
    "\u{05D1}A\u{2329}B\u{3009}\u{05D0}",
  )

  let open_3008_close_232A = "\u{05D0}A\u{3008}B\u{232A}\u{05D1}"
  let open_3008_close_232A_plan = @text.plan_bidi_runs(open_3008_close_232A)
  assert_eq(
    open_3008_close_232A_plan.get_base_direction(),
    @text.TextDirection::right_to_left(),
  )
  for index in 0..<expected_levels.length() {
    assert_eq(
      open_3008_close_232A_plan.get_level_for_source(index),
      expected_levels[index],
    )
  }
  assert_eq(
    open_3008_close_232A_plan.get_resolved_direction_for_source(2),
    @text.TextDirection::left_to_right(),
  )
  assert_eq(
    open_3008_close_232A_plan.get_resolved_direction_for_source(4),
    @text.TextDirection::left_to_right(),
  )
  assert_false(open_3008_close_232A_plan.get_mirrored_for_source(2))
  assert_false(open_3008_close_232A_plan.get_mirrored_for_source(4))
  assert_eq(
    @text.bidi_visual_text(open_3008_close_232A, open_3008_close_232A_plan),
    "\u{05D1}A\u{3008}B\u{232A}\u{05D0}",
  )

  let exact = "\u{05D0}A\u{3008}B\u{3009}\u{05D1}"
  let exact_plan = @text.plan_bidi_runs(exact)
  assert_eq(open_3008_close_232A_plan, exact_plan)

  let nested_exact = "AB\u{05D3}\u{3008}\u{05D1}\u{2329}A\u{232A}\u{3009}"
  let nested_canonical = "AB\u{05D3}\u{2329}\u{05D1}\u{3008}A\u{3009}\u{232A}"
  assert_eq(
    @text.bidi_visual_text(nested_exact, @text.plan_bidi_runs(nested_exact)),
    "AB\u{05D3}\u{3008}\u{05D1}\u{2329}A\u{232A}\u{3009}",
  )
  assert_eq(
    @text.plan_bidi_runs(nested_canonical),
    @text.plan_bidi_runs(nested_exact),
  )

  assert_eq(@text.bidi_bracket_entries().length(), 128)
  assert_eq(@text.bidi_mirror_entries().length(), 428)
  assert_eq(@text.bidi_mirror_codepoint(0x2329), 0x232A)
  assert_eq(@text.bidi_mirror_codepoint(0x232A), 0x2329)
  assert_eq(@text.bidi_mirror_codepoint(0x3008), 0x3009)
  assert_eq(@text.bidi_mirror_codepoint(0x3009), 0x3008)
}

///|
test "bidi BD16 stack accepts 63 entries and aborts overflow after discarding pairs" {
  let accepted = "\u{05D0}A" +
    bidi_test_repeat_char(0x3008, 63) +
    "B" +
    bidi_test_repeat_char(0x3009, 63) +
    "\u{05D1}"
  let accepted_plan = @text.plan_bidi_runs(accepted)
  assert_eq(
    accepted_plan.get_base_direction(),
    @text.TextDirection::right_to_left(),
  )
  assert_eq(accepted_plan.get_level_for_source(0), 1)
  assert_eq(accepted_plan.get_level_for_source(129), 1)
  for index in 1..<129 {
    assert_eq(accepted_plan.get_level_for_source(index), 2)
    assert_eq(
      accepted_plan.get_resolved_direction_for_source(index),
      @text.TextDirection::left_to_right(),
    )
    assert_false(accepted_plan.get_mirrored_for_source(index))
  }
  assert_eq(
    @text.bidi_visual_text(accepted, accepted_plan),
    "\u{05D1}A" +
    bidi_test_repeat_char(0x3008, 63) +
    "B" +
    bidi_test_repeat_char(0x3009, 63) +
    "\u{05D0}",
  )

  let overflow = "\u{05D0}A" +
    bidi_test_repeat_char(0x3008, 64) +
    "B" +
    bidi_test_repeat_char(0x3009, 64) +
    "\u{05D1}"
  let overflow_plan = @text.plan_bidi_runs(overflow)
  assert_eq(overflow_plan.get_level_for_source(65), 2)
  assert_eq(
    overflow_plan.get_resolved_direction_for_source(65),
    @text.TextDirection::left_to_right(),
  )
  assert_false(overflow_plan.get_mirrored_for_source(65))
  for index in 67..<131 {
    assert_eq(overflow_plan.get_level_for_source(index), 1)
    assert_eq(
      overflow_plan.get_resolved_direction_for_source(index),
      @text.TextDirection::right_to_left(),
    )
    assert_true(overflow_plan.get_mirrored_for_source(index))
  }
  assert_eq(
    @text.bidi_visual_text(overflow, overflow_plan),
    "\u{05D1}" +
    bidi_test_repeat_char(0x3008, 64) +
    "A" +
    bidi_test_repeat_char(0x3008, 64) +
    "B\u{05D0}",
  )
  assert_false(
    @text.bidi_visual_text(overflow, overflow_plan) ==
    "\u{05D1}A" +
    bidi_test_repeat_char(0x3008, 64) +
    "B" +
    bidi_test_repeat_char(0x3009, 64) +
    "\u{05D0}",
  )

  let discard = "\u{05D0}A\u{2329}B\u{3009}\u{05D1}A" +
    bidi_test_repeat_char(0x3008, 64) +
    "B" +
    bidi_test_repeat_char(0x3009, 64) +
    "\u{05D2}"
  let discard_plan = @text.plan_bidi_runs(discard)
  assert_eq(discard_plan.get_level_for_source(4), 1)
  assert_eq(
    discard_plan.get_resolved_direction_for_source(4),
    @text.TextDirection::right_to_left(),
  )
  assert_true(discard_plan.get_mirrored_for_source(4))
  assert_eq(
    @text.bidi_visual_text(discard, discard_plan),
    "\u{05D2}" +
    bidi_test_repeat_char(0x3008, 64) +
    "A" +
    bidi_test_repeat_char(0x3008, 64) +
    "B\u{05D1}\u{3008}A\u{2329}B\u{05D0}",
  )
}

///|
test "bidi BD16 nested direct pairs keep top-of-stack order and mismatches stay unresolved" {
  let nested = "AB\u{05D3}\u{3008}\u{05D1}\u{2329}A\u{232A}\u{3009}"
  let nested_plan = @text.plan_bidi_runs(nested)
  assert_eq(
    nested_plan.get_resolved_direction_for_source(3),
    @text.TextDirection::left_to_right(),
  )
  assert_eq(nested_plan.get_level_for_source(3), 0)
  assert_eq(
    nested_plan.get_resolved_direction_for_source(5),
    @text.TextDirection::left_to_right(),
  )
  assert_eq(nested_plan.get_level_for_source(5), 0)
  assert_eq(nested_plan.get_level_for_source(7), 0)
  assert_eq(nested_plan.get_level_for_source(8), 0)
  assert_false(nested_plan.get_mirrored_for_source(3))
  assert_false(nested_plan.get_mirrored_for_source(5))
  assert_false(nested_plan.get_mirrored_for_source(7))
  assert_false(nested_plan.get_mirrored_for_source(8))
  assert_eq(
    @text.bidi_visual_text(nested, nested_plan),
    "AB\u{05D3}\u{3008}\u{05D1}\u{2329}A\u{232A}\u{3009}",
  )

  let mismatch = "A\u{05D1}\u{3008}He\u{05D2}\u{0029}\u{05D3}"
  let mismatch_plan = @text.plan_bidi_runs(mismatch)
  assert_eq(mismatch_plan.get_level_for_source(2), 0)
  assert_eq(mismatch_plan.get_level_for_source(6), 1)
  assert_eq(
    mismatch_plan.get_resolved_direction_for_source(6),
    @text.TextDirection::right_to_left(),
  )
  assert_true(mismatch_plan.get_mirrored_for_source(6))
  assert_true(
    mismatch_plan !=
    @text.plan_bidi_runs("A\u{05D1}\u{3008}He\u{05D2}\u{232A}\u{05D3}"),
  )

  let mismatch_inverse = "A\u{05D1}\u{0028}He\u{05D2}\u{3009}\u{05D3}"
  let mismatch_inverse_plan = @text.plan_bidi_runs(mismatch_inverse)
  assert_eq(mismatch_inverse_plan.get_level_for_source(6), 1)
  assert_eq(
    mismatch_inverse_plan.get_resolved_direction_for_source(6),
    @text.TextDirection::right_to_left(),
  )
  assert_true(mismatch_inverse_plan.get_mirrored_for_source(6))

  let malformed = "A\u{3008}B\u{232A}\u{3009}"
  let malformed_plan = @text.plan_bidi_runs(malformed)
  assert_eq(malformed_plan.get_level_for_source(4), 0)
  assert_eq(
    malformed_plan.get_resolved_direction_for_source(4),
    @text.TextDirection::left_to_right(),
  )
  assert_false(malformed_plan.get_mirrored_for_source(4))
  assert_eq(
    @text.bidi_visual_text(malformed, malformed_plan),
    "A\u{3008}B\u{232A}\u{3009}",
  )
}

///|
test "bidi BD16 canonical pairs use existing canonical mirror table" {
  assert_eq(@text.bidi_mirror_codepoint(0x2329), 0x232A)
  assert_eq(@text.bidi_mirror_codepoint(0x232A), 0x2329)
  assert_eq(@text.bidi_mirror_codepoint(0x3008), 0x3009)
  assert_eq(@text.bidi_mirror_codepoint(0x3009), 0x3008)

  let rtl_cross = "\u{05D0}\u{3008}\u{05D1}\u{232A}"
  let rtl_cross_plan = @text.plan_bidi_runs(rtl_cross)
  for index in 0..<4 {
    assert_eq(rtl_cross_plan.get_level_for_source(index), 1)
  }
  assert_false(rtl_cross_plan.get_mirrored_for_source(0))
  assert_true(rtl_cross_plan.get_mirrored_for_source(1))
  assert_false(rtl_cross_plan.get_mirrored_for_source(2))
  assert_true(rtl_cross_plan.get_mirrored_for_source(3))
  assert_eq(
    @text.bidi_visual_text(rtl_cross, rtl_cross_plan),
    "\u{2329}\u{05D1}\u{3009}\u{05D0}",
  )
  assert_eq(rtl_cross_plan.visual_index_for_source(0), 3)
  assert_eq(rtl_cross_plan.visual_index_for_source(1), 2)
  assert_eq(rtl_cross_plan.visual_index_for_source(2), 1)
  assert_eq(rtl_cross_plan.visual_index_for_source(3), 0)

  let rtl_cross_b = "\u{05D0}\u{2329}\u{05D1}\u{3009}"
  let rtl_cross_b_plan = @text.plan_bidi_runs(rtl_cross_b)
  assert_true(rtl_cross_b_plan.get_mirrored_for_source(1))
  assert_true(rtl_cross_b_plan.get_mirrored_for_source(3))
  assert_eq(
    @text.bidi_visual_text(rtl_cross_b, rtl_cross_b_plan),
    "\u{3008}\u{05D1}\u{232A}\u{05D0}",
  )

  let rtl_direct = "\u{05D0}\u{3008}\u{05D1}\u{3009}"
  let rtl_direct_plan = @text.plan_bidi_runs(rtl_direct)
  assert_eq(
    @text.bidi_visual_text(rtl_direct, rtl_direct_plan),
    "\u{3008}\u{05D1}\u{3009}\u{05D0}",
  )
}

///|
test "bidi Unicode 16 BN range table covers every expanded row" {
  let ranges = bidi_test_bn_ranges()
  assert_eq(ranges.length(), 32)
  let mut count = 0
  let mut all_removed = true
  let mut all_levels_zero = true
  let mut all_visual_empty = true
  for (start, end) in ranges {
    for cp in start..<=end {
      assert_eq(@text.bidi_class_label_for_codepoint(cp), "BN")
      count = count + 1
      let text = bidi_test_codepoint_string(cp)
      let plan = @text.plan_bidi_runs(text)
      let clusters = plan.get_logical_clusters()
      if clusters.length() != 1 ||
        !clusters[0].get_removed() ||
        clusters[0].get_level() != 0 ||
        plan.get_level_for_source(0) != 0 ||
        @text.bidi_visual_text(text, plan) != "" {
        all_removed = false
        all_levels_zero = false
        all_visual_empty = false
      }
    }
  }
  assert_eq(count, 4016)
  assert_true(all_removed)
  assert_true(all_levels_zero)
  assert_true(all_visual_empty)

  assert_eq(@text.bidi_class_label_for_codepoint(0x0009), "S")
  assert_eq(@text.bidi_class_label_for_codepoint(0x000A), "B")
  assert_eq(@text.bidi_class_label_for_codepoint(0x000D), "B")
  assert_eq(@text.bidi_class_label_for_codepoint(0x001C), "B")
  assert_eq(@text.bidi_class_label_for_codepoint(0x001F), "S")
  assert_eq(@text.bidi_class_label_for_codepoint(0x0085), "B")
  assert_eq(@text.bidi_class_label_for_codepoint(0x200E), "L")
  assert_eq(@text.bidi_class_label_for_codepoint(0x200F), "R")
  assert_eq(@text.bidi_class_label_for_codepoint(0x061C), "AL")
  assert_eq(@text.bidi_class_label_for_codepoint(0x2066), "LRI")
  assert_eq(@text.bidi_class_label_for_codepoint(0x2069), "PDI")
}

///|
fn bidi_test_assert_cluster(
  cluster : @text.BidiCluster,
  source_start : Int32,
  source_end : Int32,
  removed : Bool,
  level : Int32,
  direction : @text.TextDirection,
) -> Unit raise {
  assert_eq(cluster.get_source_start(), source_start)
  assert_eq(cluster.get_source_end(), source_end)
  assert_eq(cluster.get_removed(), removed)
  assert_eq(cluster.get_level(), level)
  assert_eq(cluster.get_direction(), direction)
}

///|
fn bidi_test_assert_source(
  plan : @text.BidiPlan,
  index : Int32,
  level : Int32,
  direction : @text.TextDirection,
) -> Unit raise {
  assert_eq(plan.get_level_for_source(index), level)
  assert_eq(plan.get_resolved_direction_for_source(index), direction)
}

///|
test "bidi Unicode 16 BN controls preserve X9 levels and post-X9 WNI sequence" {
  let probes : Array[Int32] = [
    0x0001, 0x000E, 0x007F, 0x0086, 0x00AD, 0x180E, 0x200B, 0x200C, 0x2060, 0x2061,
    0x2062, 0x2063, 0x2064, 0x2065, 0x206A, 0x206B, 0x206C, 0x206D, 0x206E, 0x206F,
    0xFDD0, 0xFDEF, 0xFEFF, 0xFFF0, 0xFFF8, 0xFFFE, 0xFFFF, 0x1BCA0, 0x1BCA3, 0x1D173,
    0x1D17A, 0x1FFFE, 0x1FFFF, 0x2FFFE, 0x3FFFE, 0xDFFFE, 0xE0000, 0xE0001, 0xE0002,
    0xE001F, 0xE0080, 0xE00FF, 0xE01F0, 0xE0FFF, 0xEFFFE, 0xFFFFE, 0x10FFFE, 0x10FFFF,
  ]
  for cp in probes {
    let text = "A\u{202B}" + bidi_test_codepoint_string(cp) + "B\u{202C}"
    let plan = @text.plan_bidi_runs(text)
    let clusters = plan.get_logical_clusters()
    let probe_end = if cp <= 0xFFFF { 3 } else { 4 }
    assert_eq(clusters.length(), 5)
    bidi_test_assert_cluster(
      clusters[0],
      0,
      1,
      false,
      0,
      @text.TextDirection::left_to_right(),
    )
    bidi_test_assert_cluster(
      clusters[1],
      1,
      2,
      true,
      0,
      @text.TextDirection::left_to_right(),
    )
    bidi_test_assert_cluster(
      clusters[2],
      2,
      probe_end,
      true,
      1,
      @text.TextDirection::right_to_left(),
    )
    bidi_test_assert_cluster(
      clusters[3],
      probe_end,
      probe_end + 1,
      false,
      2,
      @text.TextDirection::left_to_right(),
    )
    bidi_test_assert_cluster(
      clusters[4],
      probe_end + 1,
      probe_end + 2,
      true,
      0,
      @text.TextDirection::left_to_right(),
    )
    assert_eq(plan.get_base_direction(), @text.TextDirection::left_to_right())
    bidi_test_assert_source(plan, 0, 0, @text.TextDirection::left_to_right())
    bidi_test_assert_source(plan, 1, 0, @text.TextDirection::left_to_right())
    if cp <= 0xFFFF {
      bidi_test_assert_source(plan, 2, 1, @text.TextDirection::right_to_left())
      bidi_test_assert_source(plan, 3, 2, @text.TextDirection::left_to_right())
      bidi_test_assert_source(plan, 4, 0, @text.TextDirection::left_to_right())
    } else {
      bidi_test_assert_source(plan, 2, 1, @text.TextDirection::right_to_left())
      bidi_test_assert_source(plan, 3, 1, @text.TextDirection::right_to_left())
      bidi_test_assert_source(plan, 4, 2, @text.TextDirection::left_to_right())
      bidi_test_assert_source(plan, 5, 0, @text.TextDirection::left_to_right())
    }
    assert_eq(@text.bidi_visual_text(text, plan), "AB")
  }

  let zwj_probe = "A\u{202B}\u{200D}\u{200B}B\u{202C}"
  let zwj_plan = @text.plan_bidi_runs(zwj_probe)
  let zwj_clusters = zwj_plan.get_logical_clusters()
  assert_eq(zwj_clusters.length(), 6)
  assert_eq(zwj_plan.get_base_direction(), @text.TextDirection::left_to_right())
  bidi_test_assert_cluster(
    zwj_clusters[0],
    0,
    1,
    false,
    0,
    @text.TextDirection::left_to_right(),
  )
  bidi_test_assert_cluster(
    zwj_clusters[1],
    1,
    2,
    true,
    0,
    @text.TextDirection::left_to_right(),
  )
  bidi_test_assert_cluster(
    zwj_clusters[2],
    2,
    3,
    true,
    1,
    @text.TextDirection::right_to_left(),
  )
  bidi_test_assert_cluster(
    zwj_clusters[3],
    3,
    4,
    true,
    1,
    @text.TextDirection::right_to_left(),
  )
  bidi_test_assert_cluster(
    zwj_clusters[4],
    4,
    5,
    false,
    2,
    @text.TextDirection::left_to_right(),
  )
  bidi_test_assert_cluster(
    zwj_clusters[5],
    5,
    6,
    true,
    0,
    @text.TextDirection::left_to_right(),
  )
  bidi_test_assert_source(zwj_plan, 0, 0, @text.TextDirection::left_to_right())
  bidi_test_assert_source(zwj_plan, 1, 0, @text.TextDirection::left_to_right())
  bidi_test_assert_source(zwj_plan, 2, 1, @text.TextDirection::right_to_left())
  bidi_test_assert_source(zwj_plan, 3, 1, @text.TextDirection::right_to_left())
  bidi_test_assert_source(zwj_plan, 4, 2, @text.TextDirection::left_to_right())
  bidi_test_assert_source(zwj_plan, 5, 0, @text.TextDirection::left_to_right())
  assert_eq(@text.bidi_visual_text(zwj_probe, zwj_plan), "AB")

  let zwj_base_text = "\u{200D}\u{200B}\u{05D0}"
  let zwj_base_plan = @text.plan_bidi_runs(zwj_base_text)
  let zwj_base_clusters = zwj_base_plan.get_logical_clusters()
  assert_eq(zwj_base_clusters.length(), 3)
  assert_eq(
    zwj_base_plan.get_base_direction(),
    @text.TextDirection::right_to_left(),
  )
  bidi_test_assert_cluster(
    zwj_base_clusters[0],
    0,
    1,
    true,
    1,
    @text.TextDirection::right_to_left(),
  )
  bidi_test_assert_cluster(
    zwj_base_clusters[1],
    1,
    2,
    true,
    1,
    @text.TextDirection::right_to_left(),
  )
  bidi_test_assert_cluster(
    zwj_base_clusters[2],
    2,
    3,
    false,
    1,
    @text.TextDirection::right_to_left(),
  )
  bidi_test_assert_source(
    zwj_base_plan,
    0,
    1,
    @text.TextDirection::right_to_left(),
  )
  bidi_test_assert_source(
    zwj_base_plan,
    1,
    1,
    @text.TextDirection::right_to_left(),
  )
  bidi_test_assert_source(
    zwj_base_plan,
    2,
    1,
    @text.TextDirection::right_to_left(),
  )
  assert_eq(@text.bidi_visual_text(zwj_base_text, zwj_base_plan), "\u{05D0}")

  for cp in [0xE0020, 0xE007F] {
    let tag_embedded = "A\u{202B}" +
      bidi_test_codepoint_string(cp) +
      "\u{200B}B\u{202C}"
    let tag_embedded_plan = @text.plan_bidi_runs(tag_embedded)
    let tag_embedded_clusters = tag_embedded_plan.get_logical_clusters()
    assert_eq(tag_embedded_clusters.length(), 6)
    assert_eq(
      tag_embedded_plan.get_base_direction(),
      @text.TextDirection::left_to_right(),
    )
    bidi_test_assert_cluster(
      tag_embedded_clusters[0],
      0,
      1,
      false,
      0,
      @text.TextDirection::left_to_right(),
    )
    bidi_test_assert_cluster(
      tag_embedded_clusters[1],
      1,
      2,
      true,
      0,
      @text.TextDirection::left_to_right(),
    )
    bidi_test_assert_cluster(
      tag_embedded_clusters[2],
      2,
      4,
      true,
      1,
      @text.TextDirection::right_to_left(),
    )
    bidi_test_assert_cluster(
      tag_embedded_clusters[3],
      4,
      5,
      true,
      1,
      @text.TextDirection::right_to_left(),
    )
    bidi_test_assert_cluster(
      tag_embedded_clusters[4],
      5,
      6,
      false,
      2,
      @text.TextDirection::left_to_right(),
    )
    bidi_test_assert_cluster(
      tag_embedded_clusters[5],
      6,
      7,
      true,
      0,
      @text.TextDirection::left_to_right(),
    )
    bidi_test_assert_source(
      tag_embedded_plan,
      0,
      0,
      @text.TextDirection::left_to_right(),
    )
    bidi_test_assert_source(
      tag_embedded_plan,
      1,
      0,
      @text.TextDirection::left_to_right(),
    )
    bidi_test_assert_source(
      tag_embedded_plan,
      2,
      1,
      @text.TextDirection::right_to_left(),
    )
    bidi_test_assert_source(
      tag_embedded_plan,
      3,
      1,
      @text.TextDirection::right_to_left(),
    )
    bidi_test_assert_source(
      tag_embedded_plan,
      4,
      1,
      @text.TextDirection::right_to_left(),
    )
    bidi_test_assert_source(
      tag_embedded_plan,
      5,
      2,
      @text.TextDirection::left_to_right(),
    )
    bidi_test_assert_source(
      tag_embedded_plan,
      6,
      0,
      @text.TextDirection::left_to_right(),
    )
    assert_eq(@text.bidi_visual_text(tag_embedded, tag_embedded_plan), "AB")

    let tag_base_text = bidi_test_codepoint_string(cp) + "\u{05D0}"
    let tag_base_plan = @text.plan_bidi_runs(tag_base_text)
    let tag_base_clusters = tag_base_plan.get_logical_clusters()
    assert_eq(tag_base_clusters.length(), 2)
    assert_eq(
      tag_base_plan.get_base_direction(),
      @text.TextDirection::right_to_left(),
    )
    bidi_test_assert_cluster(
      tag_base_clusters[0],
      0,
      2,
      true,
      1,
      @text.TextDirection::right_to_left(),
    )
    bidi_test_assert_cluster(
      tag_base_clusters[1],
      2,
      3,
      false,
      1,
      @text.TextDirection::right_to_left(),
    )
    bidi_test_assert_source(
      tag_base_plan,
      0,
      1,
      @text.TextDirection::right_to_left(),
    )
    bidi_test_assert_source(
      tag_base_plan,
      1,
      1,
      @text.TextDirection::right_to_left(),
    )
    bidi_test_assert_source(
      tag_base_plan,
      2,
      1,
      @text.TextDirection::right_to_left(),
    )
    assert_eq(@text.bidi_visual_text(tag_base_text, tag_base_plan), "\u{05D0}")
  }

  let w1 = "\u{05D0}A\u{2060}\u{0301}\u{05D1}"
  let w1_plan = @text.plan_bidi_runs(w1)
  let w1_clusters = w1_plan.get_logical_clusters()
  assert_eq(w1_clusters.length(), 5)
  assert_eq(w1_plan.get_base_direction(), @text.TextDirection::right_to_left())
  bidi_test_assert_cluster(
    w1_clusters[0],
    0,
    1,
    false,
    1,
    @text.TextDirection::right_to_left(),
  )
  bidi_test_assert_cluster(
    w1_clusters[1],
    1,
    2,
    false,
    2,
    @text.TextDirection::left_to_right(),
  )
  bidi_test_assert_cluster(
    w1_clusters[2],
    2,
    3,
    true,
    1,
    @text.TextDirection::right_to_left(),
  )
  bidi_test_assert_cluster(
    w1_clusters[3],
    3,
    4,
    false,
    2,
    @text.TextDirection::left_to_right(),
  )
  bidi_test_assert_cluster(
    w1_clusters[4],
    4,
    5,
    false,
    1,
    @text.TextDirection::right_to_left(),
  )
  bidi_test_assert_source(w1_plan, 0, 1, @text.TextDirection::right_to_left())
  bidi_test_assert_source(w1_plan, 1, 2, @text.TextDirection::left_to_right())
  bidi_test_assert_source(w1_plan, 2, 1, @text.TextDirection::right_to_left())
  bidi_test_assert_source(w1_plan, 3, 2, @text.TextDirection::left_to_right())
  bidi_test_assert_source(w1_plan, 4, 1, @text.TextDirection::right_to_left())
  assert_eq(@text.bidi_visual_text(w1, w1_plan), "\u{05D1}A\u{0301}\u{05D0}")

  let n0_bn = "A\u{05D0}\u{3008}\u{05D1}\u{232A}\u{2060}\u{0301}"
  let n0_bn_plan = @text.plan_bidi_runs(n0_bn)
  let n0_bn_clusters = n0_bn_plan.get_logical_clusters()
  assert_eq(n0_bn_clusters.length(), 7)
  assert_eq(
    n0_bn_plan.get_base_direction(),
    @text.TextDirection::left_to_right(),
  )
  bidi_test_assert_cluster(
    n0_bn_clusters[0],
    0,
    1,
    false,
    0,
    @text.TextDirection::left_to_right(),
  )
  bidi_test_assert_cluster(
    n0_bn_clusters[1],
    1,
    2,
    false,
    1,
    @text.TextDirection::right_to_left(),
  )
  bidi_test_assert_cluster(
    n0_bn_clusters[2],
    2,
    3,
    false,
    1,
    @text.TextDirection::right_to_left(),
  )
  bidi_test_assert_cluster(
    n0_bn_clusters[3],
    3,
    4,
    false,
    1,
    @text.TextDirection::right_to_left(),
  )
  bidi_test_assert_cluster(
    n0_bn_clusters[4],
    4,
    5,
    false,
    1,
    @text.TextDirection::right_to_left(),
  )
  bidi_test_assert_cluster(
    n0_bn_clusters[5],
    5,
    6,
    true,
    0,
    @text.TextDirection::left_to_right(),
  )
  bidi_test_assert_cluster(
    n0_bn_clusters[6],
    6,
    7,
    false,
    1,
    @text.TextDirection::right_to_left(),
  )
  bidi_test_assert_source(
    n0_bn_plan,
    0,
    0,
    @text.TextDirection::left_to_right(),
  )
  bidi_test_assert_source(
    n0_bn_plan,
    1,
    1,
    @text.TextDirection::right_to_left(),
  )
  bidi_test_assert_source(
    n0_bn_plan,
    2,
    1,
    @text.TextDirection::right_to_left(),
  )
  bidi_test_assert_source(
    n0_bn_plan,
    3,
    1,
    @text.TextDirection::right_to_left(),
  )
  bidi_test_assert_source(
    n0_bn_plan,
    4,
    1,
    @text.TextDirection::right_to_left(),
  )
  bidi_test_assert_source(
    n0_bn_plan,
    5,
    0,
    @text.TextDirection::left_to_right(),
  )
  bidi_test_assert_source(
    n0_bn_plan,
    6,
    1,
    @text.TextDirection::right_to_left(),
  )
  assert_true(n0_bn_clusters[2].get_mirrored())
  assert_true(n0_bn_clusters[4].get_mirrored())
  assert_eq(
    @text.bidi_visual_text(n0_bn, n0_bn_plan),
    "A\u{0301}\u{2329}\u{05D1}\u{3009}\u{05D0}",
  )

  let w7 = "A\u{2060}1"
  let w7_plan = @text.plan_bidi_runs(w7)
  assert_eq(w7_plan.get_level_for_source(2), 0)
  assert_eq(
    w7_plan.get_resolved_direction_for_source(2),
    @text.TextDirection::left_to_right(),
  )
  bidi_test_assert_source(w7_plan, 0, 0, @text.TextDirection::left_to_right())
  bidi_test_assert_source(w7_plan, 1, 0, @text.TextDirection::left_to_right())
  assert_eq(@text.bidi_visual_text(w7, w7_plan), "A1")
}

///|
test "bidi corrected LRM RLM ALM classes drive base direction W1 W3 N rules" {
  assert_eq(@text.bidi_class_label_for_codepoint(0x200E), "L")
  assert_eq(@text.bidi_class_label_for_codepoint(0x200F), "R")
  assert_eq(@text.bidi_class_label_for_codepoint(0x061C), "AL")

  let lrm_plan = @text.plan_bidi_runs("\u{200E}")
  assert_eq(lrm_plan.get_base_direction(), @text.TextDirection::left_to_right())
  assert_false(lrm_plan.get_logical_clusters()[0].get_removed())
  assert_eq(lrm_plan.get_level_for_source(0), 0)
  assert_eq(
    lrm_plan.get_resolved_direction_for_source(0),
    @text.TextDirection::left_to_right(),
  )
  assert_eq(@text.bidi_visual_text("\u{200E}", lrm_plan), "\u{200E}")

  let rlm_plan = @text.plan_bidi_runs("\u{200F}")
  assert_eq(rlm_plan.get_base_direction(), @text.TextDirection::right_to_left())
  assert_false(rlm_plan.get_logical_clusters()[0].get_removed())
  assert_eq(rlm_plan.get_level_for_source(0), 1)
  assert_eq(
    rlm_plan.get_resolved_direction_for_source(0),
    @text.TextDirection::right_to_left(),
  )

  let alm_plan = @text.plan_bidi_runs("\u{061C}")
  assert_eq(alm_plan.get_base_direction(), @text.TextDirection::right_to_left())
  assert_false(alm_plan.get_logical_clusters()[0].get_removed())
  assert_eq(alm_plan.get_level_for_source(0), 1)
  assert_eq(
    alm_plan.get_resolved_direction_for_source(0),
    @text.TextDirection::right_to_left(),
  )

  let lrm_w1 = "A\u{200E}\u{0301}"
  let lrm_w1_plan = @text.plan_bidi_runs(lrm_w1)
  assert_eq(lrm_w1_plan.get_level_for_source(2), 0)
  assert_eq(
    lrm_w1_plan.get_resolved_direction_for_source(2),
    @text.TextDirection::left_to_right(),
  )

  let rlm_w1 = "A\u{200F}\u{0301}"
  let rlm_w1_plan = @text.plan_bidi_runs(rlm_w1)
  assert_eq(rlm_w1_plan.get_level_for_source(2), 1)
  assert_eq(
    rlm_w1_plan.get_resolved_direction_for_source(2),
    @text.TextDirection::right_to_left(),
  )

  let alm_w1 = "A\u{061C}\u{0301}"
  let alm_w1_plan = @text.plan_bidi_runs(alm_w1)
  assert_eq(alm_w1_plan.get_level_for_source(2), 1)
  assert_eq(
    alm_w1_plan.get_resolved_direction_for_source(2),
    @text.TextDirection::right_to_left(),
  )

  let rlm_n = "A\u{200F}! \u{05D0}"
  let rlm_n_plan = @text.plan_bidi_runs(rlm_n)
  assert_eq(rlm_n_plan.get_level_for_source(2), 1)
  assert_eq(rlm_n_plan.get_level_for_source(3), 1)
  assert_eq(
    rlm_n_plan.get_resolved_direction_for_source(2),
    @text.TextDirection::right_to_left(),
  )
  assert_eq(
    rlm_n_plan.get_resolved_direction_for_source(3),
    @text.TextDirection::right_to_left(),
  )

  let alm_n = "A\u{061C}! \u{05D0}"
  let alm_n_plan = @text.plan_bidi_runs(alm_n)
  assert_eq(alm_n_plan.get_level_for_source(2), 1)
  assert_eq(alm_n_plan.get_level_for_source(3), 1)

  let lrm_n = "\u{05D0}\u{200E}!ABC"
  let lrm_n_plan = @text.plan_bidi_runs(lrm_n)
  assert_eq(lrm_n_plan.get_level_for_source(2), 2)
  assert_eq(
    lrm_n_plan.get_resolved_direction_for_source(2),
    @text.TextDirection::left_to_right(),
  )

  let fsi_lrm = "A\u{2068}\u{200E}\u{05D0}\u{2069}B"
  let fsi_lrm_plan = @text.plan_bidi_runs(fsi_lrm)
  assert_eq(fsi_lrm_plan.get_level_for_source(2), 2)
  assert_eq(fsi_lrm_plan.get_level_for_source(3), 3)
  assert_eq(
    fsi_lrm_plan.get_resolved_direction_for_source(3),
    @text.TextDirection::right_to_left(),
  )
}

///|
fn bidi_test_scalar_resolution(
  text : String,
  base : @text.TextDirection,
) -> (Array[Int32], Array[Bool]) {
  let (_, levels, removed) = @text.bidi_conformance_scalar_resolution(
    text,
    Some(base),
  )
  (levels, removed)
}

///|
test "bidi Unicode 16 class ranges cover every codepoint and U+06F1 is EN" {
  let mut total = 0
  let mut bn = 0
  let mut en = 0
  let mut l = 0
  let mut on = 0
  for cp in 0..<0x110000 {
    let label = @text.bidi_class_label_for_codepoint(cp)
    total = total + 1
    if label == "BN" {
      bn = bn + 1
    } else if label == "EN" {
      en = en + 1
    } else if label == "L" {
      l = l + 1
    } else if label == "ON" {
      on = on + 1
    }
  }
  assert_eq(total, 1114112)
  assert_eq(bn, 4016)
  assert_eq(en, 178)
  assert_eq(l, 1095513)
  assert_eq(on, 6751)
  assert_eq(@text.bidi_class_label_for_codepoint(0x06F1), "EN")
  assert_eq(@text.bidi_class_label_for_codepoint(0x06F0), "EN")
  assert_eq(@text.bidi_class_label_for_codepoint(0x06F9), "EN")
  assert_eq(@text.bidi_class_label_for_codepoint(0x0700), "AL")
}

///|
test "bidi Unicode 16 exact tables exclude later bracket and mirror extras" {
  assert_eq(@text.bidi_bracket_entries().length(), 128)
  assert_eq(@text.bidi_mirror_entries().length(), 428)
  for entry in @text.bidi_bracket_entries() {
    let (codepoint, _, _) = entry
    assert_true(codepoint != 0x2E62)
    assert_true(codepoint != 0x2E63)
  }
  let later_mirrors : Array[(Int32, Int32)] = [
    (0x221D, 0x1DB10),
    (0x2E62, 0x2E63),
    (0x2E63, 0x2E62),
    (0x1DB03, 0x1DB04),
    (0x1DB04, 0x1DB03),
    (0x1DB05, 0x1DB06),
    (0x1DB06, 0x1DB05),
    (0x1DB08, 0x1DB09),
    (0x1DB09, 0x1DB08),
    (0x1DB10, 0x221D),
  ]
  for entry in @text.bidi_mirror_entries() {
    let (codepoint, _) = entry
    for (later, _) in later_mirrors {
      assert_true(codepoint != later)
    }
  }
  assert_eq(@text.bidi_mirror_codepoint(0x1DB10), 0x1DB10)
}

///|
test "bidi X9 retains numeric isolates and removes only format controls" {
  let base = @text.TextDirection::left_to_right()
  let (levels, removed) = bidi_test_scalar_resolution(
    "A\u{2067}\u{05D0}\u{2069}B", base,
  )
  assert_eq(levels, [0, 0, 1, 0, 0])
  assert_eq(removed, [false, false, false, false, false])

  let (format_levels, format_removed) = bidi_test_scalar_resolution(
    "A\u{202B}B\u{202C}C", base,
  )
  assert_eq(format_levels, [0, 0, 2, 0, 0])
  assert_eq(format_removed, [false, true, false, true, false])
  assert_eq(
    @text.bidi_visual_text(
      "A\u{202B}B\u{202C}C",
      @text.plan_bidi_runs("A\u{202B}B\u{202C}C"),
    ),
    "ABC",
  )
}

///|
test "bidi W1 sequence-start NSM follows sos across removed controls" {
  let base = @text.TextDirection::left_to_right()
  let (levels, removed) = bidi_test_scalar_resolution(
    "\u{202B}\u{0009}\u{202C}\u{0301}", base,
  )
  assert_eq(levels, [0, 0, 0, 1])
  assert_eq(removed, [true, false, true, false])
}

///|
test "bidi N0 N1 treat EN and AN as R for brackets and neutrals" {
  let (en_neutral_levels, _) = bidi_test_scalar_resolution(
    "\u{05D0}/\u{0030}",
    @text.TextDirection::left_to_right(),
  )
  assert_eq(en_neutral_levels, [1, 1, 2])

  let (an_neutral_levels, _) = bidi_test_scalar_resolution(
    "\u{05D0}/\u{0661}",
    @text.TextDirection::left_to_right(),
  )
  assert_eq(an_neutral_levels, [1, 1, 2])

  let (en_bracket_levels, _) = bidi_test_scalar_resolution(
    "\u{05D0} (123) A",
    @text.TextDirection::left_to_right(),
  )
  assert_eq(en_bracket_levels, [1, 1, 1, 2, 2, 2, 1, 0, 0])

  let (an_bracket_levels, _) = bidi_test_scalar_resolution(
    "\u{05D0} (\u{0661}\u{0662}\u{0663}) A",
    @text.TextDirection::left_to_right(),
  )
  assert_eq(an_bracket_levels, [1, 1, 1, 2, 2, 2, 1, 0, 0])
}

///|
test "bidi L1 resets Unicode 16 isolates and trailing WS across removals" {
  let base = @text.TextDirection::left_to_right()
  let (isolate_levels, isolate_removed) = bidi_test_scalar_resolution(
    "\u{202B}\u{2066}", base,
  )
  assert_eq(isolate_levels, [0, 0])
  assert_eq(isolate_removed, [true, false])

  let (ws_levels, ws_removed) = bidi_test_scalar_resolution(
    "\u{202A} \u{202A}", base,
  )
  assert_eq(ws_levels, [0, 0, 2])
  assert_eq(ws_removed, [true, false, true])

  let (rtl_levels, rtl_removed) = bidi_test_scalar_resolution(
    "A\u{202B}B \u{202C}",
    @text.TextDirection::right_to_left(),
  )
  assert_eq(rtl_levels, [2, 1, 4, 1, 1])
  assert_eq(rtl_removed, [false, true, false, false, true])
}

///|
test "bidi removed PDF plus NSM cluster keeps scalar levels without display loss" {
  let text = "\u{202C}\u{0301}"
  let base = @text.TextDirection::left_to_right()
  let (levels, removed) = bidi_test_scalar_resolution(text, base)
  assert_eq(levels, [0, 0])
  assert_eq(removed, [true, false])

  let plan = @text.plan_bidi_runs(text)
  let clusters = plan.get_logical_clusters()
  assert_eq(clusters.length(), 2)
  bidi_test_assert_cluster(
    clusters[0],
    0,
    1,
    true,
    0,
    @text.TextDirection::left_to_right(),
  )
  bidi_test_assert_cluster(
    clusters[1],
    1,
    2,
    false,
    0,
    @text.TextDirection::left_to_right(),
  )
  assert_eq(@text.bidi_visual_text(text, plan), "\u{0301}")
  assert_eq(plan.visual_index_for_source(0), 1)
  assert_eq(plan.visual_index_for_source(1), 0)
}

///|
test "bidi public plan skips removed controls and preserves caret offsets" {
  let text = "A\u{202B}B\u{202C}C"
  let plan = @text.plan_bidi_runs(text)
  assert_eq(@text.bidi_visual_text(text, plan), "ABC")
  let clusters = plan.get_logical_clusters()
  assert_eq(clusters.length(), 5)
  assert_true(clusters[1].get_removed())
  assert_false(clusters[2].get_removed())
  assert_true(clusters[3].get_removed())
  assert_false(clusters[4].get_removed())
  assert_eq(clusters[2].get_level(), 2)
  assert_eq(clusters[4].get_level(), 0)
  assert_eq(plan.get_level_for_source(0), 0)
  assert_eq(plan.get_level_for_source(2), 2)
  assert_eq(plan.get_level_for_source(4), 0)
  assert_eq(
    plan.get_resolved_direction_for_source(2),
    @text.TextDirection::left_to_right(),
  )
  assert_eq(
    plan.get_resolved_direction_for_source(4),
    @text.TextDirection::left_to_right(),
  )
  assert_eq(plan.visual_index_for_source(0), 0)
  assert_eq(plan.visual_index_for_source(2), 1)
  assert_eq(plan.visual_index_for_source(4), 2)
  let mapped = match plan.source_range_for_visual_index(1) {
    Some(cluster) => cluster
    None => fail("expected displayed B cluster mapping")
  }
  assert_eq(mapped.get_source_start(), 2)
  assert_eq(mapped.get_source_end(), 3)
  assert_eq(mapped.get_level(), 2)
  let runs = plan.get_runs()
  let visual_runs = plan.get_visual_runs()
  assert_eq(runs.length(), 1)
  assert_eq(visual_runs.length(), 1)
  assert_eq(runs[0].get_start_index(), 0)
  assert_eq(runs[0].get_end_index(), 5)
  assert_eq(visual_runs[0].get_start_index(), 0)
  assert_eq(visual_runs[0].get_end_index(), 5)
}
