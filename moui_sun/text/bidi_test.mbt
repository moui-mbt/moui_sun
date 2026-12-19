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
