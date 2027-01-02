///|
test "bidi conformance parses official hex tokens" {
  assert_eq(
    @text_bidi_conformance.bidi_conformance_parse_hex_token("202C"),
    0x202C,
  )
  assert_eq(
    @text_bidi_conformance.bidi_conformance_parse_hex_token("10FFFF"),
    0x10FFFF,
  )
  assert_eq(
    @text_bidi_conformance.bidi_conformance_parse_hex_token("05D0"),
    0x05D0,
  )
}

///|
test "bidi conformance BT representatives match official classes" {
  assert_eq(
    @text_bidi_conformance.bidi_conformance_representative_token("L"),
    0x0041,
  )
  assert_eq(
    @text_bidi_conformance.bidi_conformance_representative_token("R"),
    0x05D0,
  )
  assert_eq(
    @text_bidi_conformance.bidi_conformance_representative_token("AL"),
    0x0627,
  )
  assert_eq(
    @text_bidi_conformance.bidi_conformance_representative_token("EN"),
    0x0030,
  )
  assert_eq(
    @text_bidi_conformance.bidi_conformance_representative_token("BN"),
    0x0000,
  )
  assert_eq(
    @text_bidi_conformance.bidi_conformance_representative_token("PDI"),
    0x2069,
  )
  assert_eq(@text.bidi_class_label_for_codepoint(0x06F1), "EN")
  assert_eq(@text.bidi_class_label_for_codepoint(0x0041), "L")
  assert_eq(@text.bidi_class_label_for_codepoint(0x0627), "AL")
  assert_eq(@text.bidi_class_label_for_codepoint(0x2069), "PDI")
}

///|
test "bidi conformance checksum formatting is deterministic" {
  let hash = @text_bidi_conformance.bidi_conformance_fnv1a64_string(
    0xcbf29ce484222325UL, "hello",
  )
  assert_eq(@text_bidi_conformance.bidi_conformance_fnv_hex(hash).length(), 16)
  assert_eq(
    @text_bidi_conformance.bidi_conformance_fnv_hex(hash),
    @text_bidi_conformance.bidi_conformance_fnv_hex(
      @text_bidi_conformance.bidi_conformance_fnv1a64_string(
        0xcbf29ce484222325UL, "hello",
      ),
    ),
  )
}
