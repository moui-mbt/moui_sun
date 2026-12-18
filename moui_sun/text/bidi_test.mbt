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
