///|
test "bidi plan reverses Hebrew runs without splitting clusters" {
  let text = "ABC \u{05D0}\u{05D1}\u{05D2} 123"
  let plan = @text.plan_bidi_runs(text)
  assert_eq(plan.get_base_direction(), @text.TextDirection::left_to_right())
  assert_eq(plan.run_count(), 3)
  assert_false(plan.visual_order_differs())
  let runs = plan.get_runs()
  assert_eq(runs[0].get_direction(), @text.TextDirection::left_to_right())
  assert_eq(runs[0].get_start_index(), 0)
  assert_eq(runs[0].get_end_index(), 4)
  assert_eq(runs[1].get_direction(), @text.TextDirection::right_to_left())
  assert_eq(runs[1].get_start_index(), 4)
  assert_eq(runs[1].get_end_index(), 7)
  assert_eq(runs[2].get_direction(), @text.TextDirection::left_to_right())
  assert_eq(runs[2].get_start_index(), 7)
  assert_eq(runs[2].get_end_index(), 11)
  assert_eq(
    @text.bidi_visual_text(text, plan),
    "ABC \u{05D2}\u{05D1}\u{05D0} 123",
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
  assert_false(plan.visual_order_differs())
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
    "ABC \u{05D0}e\u{0301}\u{0645}\u{0627} 123",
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
  inspect(plan.visual_index_for_source(7), content="7")
  inspect(plan.visual_index_for_source(8), content="6")
  let meem = match plan.source_range_for_visual_index(6) {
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
  assert_true(rli_plan.get_logical_clusters()[1].get_removed())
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
  assert_eq(bracket_entries.length(), 130)
  assert_eq(mirror_entries.length(), 438)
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
  assert_eq(@text.bidi_mirror_codepoint(0x1DB10), 0x221D)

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
