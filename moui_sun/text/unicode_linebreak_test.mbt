///|
test "get_line_break_class covers Unicode classes used by basic layout" {
  inspect(@text.get_line_break_class(0x002C), content="IS")
  inspect(@text.get_line_break_class(0x0035), content="NU")
  inspect(@text.get_line_break_class(0x0301), content="CM")
  inspect(@text.get_line_break_class(0x0600), content="NU")
  inspect(@text.get_line_break_class(0x1100), content="JL")
  inspect(@text.get_line_break_class(0x1161), content="JV")
  inspect(@text.get_line_break_class(0x11A8), content="JT")
  inspect(@text.get_line_break_class(0xAC00), content="H2")
  inspect(@text.get_line_break_class(0xAC01), content="H3")
  inspect(@text.get_line_break_class(0x1F1E6), content="RI")
  inspect(@text.get_line_break_class(0x1F3FB), content="EModifier")
  inspect(@text.get_line_break_class(0x200D), content="ZWJ")
  inspect(@text.get_line_break_class(0x21D4), content="AI")
  inspect(@text.get_line_break_class(0x2E3A), content="B2")
  inspect(@text.get_line_break_class(-1), content="Unknown")
  inspect(@text.get_line_break_class(0x110000), content="Unknown")
}

///|
fn linebreak_test_text(codepoints : Array[Int32]) -> String {
  let builder = StringBuilder()
  for cp in codepoints {
    builder.write_char(cp.unsafe_to_char())
  }
  builder.to_string()
}

///|
test "get_line_break_class returns every official Unicode 16.0.0 class" {
  inspect(@text.get_line_break_class(0x23E9), content="AL")
  inspect(@text.get_line_break_class(0x1F1E6), content="RI")
  inspect(@text.get_line_break_class(0x000D), content="CR")
  inspect(@text.get_line_break_class(0x0020), content="SP")
  inspect(@text.get_line_break_class(0x1B05), content="AK")
  inspect(@text.get_line_break_class(0x11003), content="AP")
  inspect(@text.get_line_break_class(0x1B50), content="AS")
  inspect(@text.get_line_break_class(0xFFFC), content="CB")
  inspect(@text.get_line_break_class(0x3041), content="CJ")
  inspect(@text.get_line_break_class(0x05D0), content="HL")
  inspect(@text.get_line_break_class(0x0085), content="NL")
  inspect(@text.get_line_break_class(0x0025), content="PO")
  inspect(@text.get_line_break_class(0x0024), content="PR")
  inspect(@text.get_line_break_class(0x0E01), content="SA")
  inspect(@text.get_line_break_class(0xD800), content="SG")
  inspect(@text.get_line_break_class(0x1BF2), content="VF")
  inspect(@text.get_line_break_class(0x1B44), content="VI")
  inspect(@text.get_line_break_class(0xE000), content="XX")
  inspect(@text.get_line_break_class(0x10FFFF), content="XX")
  inspect(@text.get_line_break_class(0x1B33), content="AK")
  inspect(@text.get_line_break_class(0x1B59), content="AS")
  inspect(@text.get_line_break_class(0xDFFF), content="SG")
  inspect(@text.get_line_break_class(0xF8FF), content="XX")
  inspect(@text.get_line_break_class(0x1BF3), content="VF")
}

///|
test "LB1 resolves AI, SG, XX to AL and SA marks to CM while keeping raw classes" {
  inspect(@text.get_line_break_class(0x21D4).to_string(), content="AI")
  inspect(@text.get_line_break_class(0xD800).to_string(), content="SG")
  inspect(@text.get_line_break_class(0xE000).to_string(), content="XX")
  inspect(@text.get_line_break_class(0x0E31).to_string(), content="SA")
  let ai_text = linebreak_test_text([0x21D4, 0x0041])
  assert_eq(@text.line_break_opportunities(ai_text), [2])
  let xx_text = linebreak_test_text([0xE000, 0x0041])
  assert_eq(@text.line_break_opportunities(xx_text), [2])
  let sa_mark_text = linebreak_test_text([0x4E00, 0x0E31, 0x4E00])
  assert_eq(@text.line_break_opportunities(sa_mark_text), [2, 3])
}

///|
test "is_line_break_allowed protects joined Unicode clusters" {
  let al = @text.get_line_break_class(0x0061)
  let cm = @text.get_line_break_class(0x0301)
  let gl = @text.get_line_break_class(0x00A0)
  let wj = @text.get_line_break_class(0x2060)
  let zwj = @text.get_line_break_class(0x200D)
  let eb = @text.get_line_break_class(0x270B)
  let jl = @text.get_line_break_class(0x1100)
  let jv = @text.get_line_break_class(0x1161)
  let h2 = @text.get_line_break_class(0xAC00)
  let jt = @text.get_line_break_class(0x11A8)
  let bb = @text.get_line_break_class(0x2E3A)

  assert_true(!@text.is_line_break_allowed(al, cm))
  assert_true(
    !@text.is_line_break_allowed(@text.get_line_break_class(0x0020), cm),
  )
  assert_true(!@text.is_line_break_allowed(al, gl))
  assert_true(
    !@text.is_line_break_allowed(@text.get_line_break_class(0x0020), gl),
  )
  assert_true(!@text.is_line_break_allowed(wj, al))
  assert_true(!@text.is_line_break_allowed(zwj, eb))
  assert_true(!@text.is_line_break_allowed(jl, jv))
  assert_true(!@text.is_line_break_allowed(h2, jt))
  assert_true(@text.is_line_break_allowed(al, bb))
}

///|
test "line breaks stay outside grapheme extenders and flag pairs" {
  let al = @text.get_line_break_class(0x0061)
  let cm = @text.get_line_break_class(0x0301)
  let emodifier = @text.get_line_break_class(0x1F3FB)
  let zwj = @text.get_line_break_class(0x200D)
  let ri = @text.get_line_break_class(0x1F1E8)
  let hy = @text.get_line_break_class(0x002D)
  let sp = @text.get_line_break_class(0x0020)
  assert_false(@text.is_line_break_allowed(al, cm))
  assert_false(@text.is_line_break_allowed(al, emodifier))
  assert_false(@text.is_line_break_allowed(cm, zwj))
  assert_false(@text.is_line_break_allowed(zwj, al))
  assert_false(@text.is_line_break_allowed(ri, ri))
  assert_true(@text.is_line_break_allowed(hy, al))
  assert_true(@text.is_line_break_allowed(sp, al))
  assert_false(@text.is_line_break_allowed(al, al))
  inspect(@text.get_line_break_class(0xFE0F), content="CM")
  inspect(@text.get_line_break_class(0x1F3FB), content="EModifier")
  inspect(@text.get_line_break_class(0x1F1E8), content="RI")
}
