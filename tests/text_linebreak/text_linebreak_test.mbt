///|
test "all 16672 official Unicode 16.0.0 LineBreakTest cases pass" {
  let cases = @text_linebreak.linebreak_load_cases()
  let (total, passed, failed) = @text_linebreak.linebreak_counts(cases)
  assert_eq(total, 16672)
  assert_eq(passed, 16672)
  assert_eq(failed, 0)
  for case in cases {
    assert_true(case.passed)
  }
  let lines = @text_linebreak.linebreak_canonical_pass_lines(cases)
  assert_eq(lines[0], "kind=moui-sun-text-linebreak-conformance")
  assert_eq(lines[1], "source=unicode-16.0.0-uax14")
  assert_eq(lines[2], "cases=16672")
  assert_eq(lines[3], "passed=16672")
  assert_eq(lines[4], "failed=0")
  assert_eq(lines[5], "checksum.fnv1a64=aedee57cad35ae3d")
  assert_true(
    lines[6].contains(
      "910759a611a479f37df4f535d2e64d7589be3c5ac5f7491cf1fb4fa4cdb211e9",
    ),
  )
}

///|
test "LB1 CJ resolves to NS before LB21" {
  let text = @text_linebreak.linebreak_case_text([0x23E9, 0x3041])
  assert_eq(@text.line_break_opportunities(text), [2])
}

///|
test "LB9 attaches CM and ZWJ while LB10 treats standalone CM as AL" {
  let attached_cm = @text_linebreak.linebreak_case_text([0x4E00, 0x0308, 0x4E00])
  assert_eq(@text.line_break_opportunities(attached_cm), [2, 3])
  let attached_zwj = @text_linebreak.linebreak_case_text([
    0x4E00, 0x200D, 0x4E00,
  ])
  assert_eq(@text.line_break_opportunities(attached_zwj), [3])
  let standalone_cm = @text_linebreak.linebreak_case_text([
    0x0020, 0x0308, 0x0041,
  ])
  assert_eq(@text.line_break_opportunities(standalone_cm), [1, 3])
}

///|
test "LB21a keeps Hebrew hyphen plus non-Hebrew together" {
  let non_hebrew = @text_linebreak.linebreak_case_text([0x05D0, 0x002D, 0x0061])
  assert_eq(@text.line_break_opportunities(non_hebrew), [3])
  let hebrew = @text_linebreak.linebreak_case_text([0x05D0, 0x002D, 0x05D0])
  assert_eq(@text.line_break_opportunities(hebrew), [2, 3])
}

///|
test "LB25 keeps complex numbered sequences together" {
  let currency = @text_linebreak.linebreak_case_text([
    0x0024, 0x0031, 0x0032, 0x002E, 0x0033, 0x0034, 0x0025,
  ])
  assert_eq(@text.line_break_opportunities(currency), [7])
  let parenthesized = @text_linebreak.linebreak_case_text([
    0x0028, 0x0031, 0x0032, 0x0029, 0x00A2,
  ])
  assert_eq(@text.line_break_opportunities(parenthesized), [5])
}

///|
test "LB30 brackets are EastAsianWidth sensitive" {
  let ascii_open = @text_linebreak.linebreak_case_text([0x0061, 0x0028])
  assert_eq(@text.line_break_opportunities(ascii_open), [2])
  let east_asian_open = @text_linebreak.linebreak_case_text([0x0061, 0xFF08])
  assert_eq(@text.line_break_opportunities(east_asian_open), [1, 2])
  let ascii_close = @text_linebreak.linebreak_case_text([0x0029, 0x0061])
  assert_eq(@text.line_break_opportunities(ascii_close), [2])
  let east_asian_close = @text_linebreak.linebreak_case_text([0xFF09, 0x0061])
  assert_eq(@text.line_break_opportunities(east_asian_close), [1, 2])
}

///|
test "LB30a regional indicator parity controls flag boundaries" {
  let two = @text_linebreak.linebreak_case_text([0x1F1F7, 0x1F1FA])
  assert_eq(@text.line_break_opportunities(two), [4])
  let three = @text_linebreak.linebreak_case_text([0x1F1F7, 0x1F1FA, 0x1F1F8])
  assert_eq(@text.line_break_opportunities(three), [4, 6])
  let four = @text_linebreak.linebreak_case_text([
    0x1F1F7, 0x1F1FA, 0x1F1F8, 0x1F1EA,
  ])
  assert_eq(@text.line_break_opportunities(four), [4, 8])
}

///|
test "LB30b EB and unassigned Extended_Pictographic stay joined to EM" {
  let emoji_base = @text_linebreak.linebreak_case_text([0x261D, 0x1F3FB])
  assert_eq(@text.line_break_opportunities(emoji_base), [3])
  let potential = @text_linebreak.linebreak_case_text([0x1F02C, 0x1F3FF])
  assert_eq(@text.line_break_opportunities(potential), [4])
  let non_base = @text_linebreak.linebreak_case_text([0x00A9, 0x1F3FF])
  assert_eq(@text.line_break_opportunities(non_base), [1, 3])
}
