///|
test "normalization NFC and NFD compose and decompose canonically" {
  assert_eq(@text.normalize_nfc("\u{0041}\u{030A}"), "\u{00C5}")
  assert_eq(@text.normalize_nfd("\u{00C5}"), "\u{0041}\u{030A}")
  assert_eq(@text.normalize_nfc("\u{212B}"), "\u{00C5}")
  assert_eq(@text.normalize_nfd("\u{212B}"), "\u{0041}\u{030A}")
}

///|
test "normalization canonical ordering uses stable CCC insertion" {
  assert_eq(
    @text.normalize_nfd("\u{0044}\u{0307}\u{0323}"),
    "\u{0044}\u{0323}\u{0307}",
  )
  assert_eq(@text.normalize_nfc("\u{0044}\u{0307}\u{0323}"), "\u{1E0C}\u{0307}")
  assert_eq(@text.normalize_nfc("\u{0041}\u{030A}\u{0301}"), "\u{01FA}")
}

///|
test "normalization composition respects CCC blockers" {
  let blocked = "\u{0041}\u{0310}\u{0301}"
  assert_eq(@text.normalize_nfc(blocked), blocked)
}

///|
test "normalization excludes singletons and non-starter compositions" {
  assert_eq(@text.normalize_nfc("\u{2126}"), "\u{03A9}")
  assert_eq(@text.normalize_nfd("\u{2126}"), "\u{03A9}")
  assert_eq(@text.normalize_nfc("\u{0958}"), "\u{0915}\u{093C}")
  assert_eq(@text.normalize_nfd("\u{0958}"), "\u{0915}\u{093C}")
  assert_eq(@text.normalize_nfc("\u{0915}\u{093C}"), "\u{0915}\u{093C}")
}

///|
test "normalization composes primary pairs whose second character has CCC zero" {
  assert_eq(@text.normalize_nfc("\u{0D46}\u{0D3E}"), "\u{0D4A}")
  assert_eq(@text.normalize_nfd("\u{0D4A}"), "\u{0D46}\u{0D3E}")
}

///|
test "normalization Hangul decomposition and composition are algorithmic" {
  assert_eq(@text.normalize_nfd("\u{AC00}"), "\u{1100}\u{1161}")
  assert_eq(@text.normalize_nfd("\u{AC01}"), "\u{1100}\u{1161}\u{11A8}")
  assert_eq(@text.normalize_nfc("\u{1100}\u{1161}"), "\u{AC00}")
  assert_eq(@text.normalize_nfc("\u{1100}\u{1161}\u{11A8}"), "\u{AC01}")
  assert_eq(@text.normalize_nfc("\u{AC00}\u{11A8}"), "\u{AC01}")
  assert_eq(@text.normalize_nfkd("\u{AC01}"), "\u{1100}\u{1161}\u{11A8}")
}

///|
test "normalization compatibility mappings affect only NFKC and NFKD" {
  assert_eq(@text.normalize_nfc("\u{00A0}"), "\u{00A0}")
  assert_eq(@text.normalize_nfd("\u{00A0}"), "\u{00A0}")
  assert_eq(@text.normalize_nfkc("\u{00A0}"), " ")
  assert_eq(@text.normalize_nfkd("\u{00A0}"), " ")
  assert_eq(@text.normalize_nfc("\u{00B2}"), "\u{00B2}")
  assert_eq(@text.normalize_nfkc("\u{00B2}"), "2")
  assert_eq(@text.normalize_nfkd("\u{00B2}"), "2")
  assert_eq(@text.normalize_nfc("\u{FB00}"), "\u{FB00}")
  assert_eq(@text.normalize_nfkc("\u{FB00}"), "ff")
  assert_eq(@text.normalize_nfkd("\u{FB00}"), "ff")
  assert_eq(@text.normalize_nfc("\u{FF10}"), "\u{FF10}")
  assert_eq(@text.normalize_nfkc("\u{FF10}"), "0")
  assert_eq(@text.normalize_nfkd("\u{FF10}"), "0")
  assert_eq(@text.normalize_nfkc("\u{1F100}"), "0.")
  assert_eq(@text.normalize_nfkd("\u{1F100}"), "0.")
}

///|
test "normalization NFKC includes canonical decomposition and composition" {
  assert_eq(@text.normalize_nfkd("\u{00C5}"), "\u{0041}\u{030A}")
  assert_eq(@text.normalize_nfkc("\u{00C5}"), "\u{00C5}")
  assert_eq(@text.normalize_nfkd("\u{FB00}\u{00B2}"), "ff2")
  assert_eq(@text.normalize_nfkc("\u{FB00}\u{00B2}"), "ff2")
}

///|
test "normalization is idempotent for all four forms" {
  let texts = [
    "\u{0044}\u{0307}\u{0323}", "\u{212B}\u{00B2}\u{FF10}\u{FB00}\u{AC01}", "\u{00C5}\u{0301}",
  ]
  for input in texts {
    let nfc = @text.normalize_nfc(input)
    assert_eq(@text.normalize_nfc(nfc), nfc)
    let nfd = @text.normalize_nfd(input)
    assert_eq(@text.normalize_nfd(nfd), nfd)
    let nfkc = @text.normalize_nfkc(input)
    assert_eq(@text.normalize_nfkc(nfkc), nfkc)
    let nfkd = @text.normalize_nfkd(input)
    assert_eq(@text.normalize_nfkd(nfkd), nfkd)
  }
}

///|
fn normalization_test_lone_unit(unit : Int32) -> String {
  String::from_array([unit.unsafe_to_char()])
}

///|
test "normalization preserves unpaired surrogate units as barriers" {
  let high = normalization_test_lone_unit(0xD800)
  let low = normalization_test_lone_unit(0xDC00)
  assert_eq(@text.normalize_nfc(high), high)
  assert_eq(@text.normalize_nfd(high), high)
  assert_eq(@text.normalize_nfkc(high), high)
  assert_eq(@text.normalize_nfkd(high), high)
  assert_eq(@text.normalize_nfc(low), low)
  assert_eq(@text.normalize_nfkc(low), low)

  let with_barrier = "\u{0041}" + high + "\u{0301}"
  assert_eq(@text.normalize_nfc(with_barrier), with_barrier)
  assert_eq(@text.normalize_nfd(with_barrier), with_barrier)
  assert_eq(@text.normalize_nfkc(with_barrier), with_barrier)
  assert_eq(@text.normalize_nfkd(with_barrier), with_barrier)
}

///|
test "normalization decodes valid supplementary surrogate pairs" {
  assert_eq(@text.normalize_nfc("\u{1F100}"), "\u{1F100}")
  assert_eq(@text.normalize_nfkc("\u{1F100}"), "0.")
  assert_eq(@text.normalize_nfkd("\u{1F100}"), "0.")
}
