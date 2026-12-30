///|
/// Regression coverage for CoreText multi-run glyph decoding. The native
/// bridge writes glyph positions in CTLine coordinates (run origin added back)
/// and a UTF-16 source string index per glyph; the decoder must use that
/// index, not the glyph's ordinal, to recover the codepoint. These fixtures
/// exercise the decoder on Linux, where the CoreText bridge itself is a stub.
fn push_f64_le(out : Array[Byte], value : Double) -> Unit {
  let bits = value.reinterpret_as_uint64()
  for index in 0..<8 {
    out.push(((bits >> (index * 8)) & 0xFFUL).to_byte())
  }
}

///|
fn push_coretext_glyph_record(
  out : Array[Byte],
  glyph_id : Int32,
  string_index : Int32,
  x : Double,
  y : Double,
  font_name : String,
) -> Unit {
  push_i32_le(out, glyph_id)
  push_i32_le(out, string_index)
  push_f64_le(out, x)
  push_f64_le(out, y)
  let name = @utf8.encode(font_name[:], bom=false)
  push_i32_le(out, name.length())
  for byte in name {
    out.push(byte)
  }
}

///|
fn coretext_two_run_payload() -> Bytes {
  let out : Array[Byte] = []
  push_i32_le(out, coretext_run_protocol_version)
  push_i32_le(out, 4)
  push_f64_le(out, 20.0)
  push_f64_le(out, 16.0)
  push_f64_le(out, 40.0)
  // Run 1 (Latin): positions already in CTLine space.
  push_coretext_glyph_record(out, 11, 0, 0.0, 0.0, "TestLatin")
  push_coretext_glyph_record(out, 12, 1, 10.0, 0.0, "TestLatin")
  // Run 2 (CJK fallback): the second run's origin has been added back by the
  // bridge, so its first glyph starts at x=20.0, not at 0.0.
  push_coretext_glyph_record(out, 21, 2, 20.0, 0.0, "TestCJK")
  push_coretext_glyph_record(out, 22, 3, 36.0, 0.0, "TestCJK")
  Bytes::from_array(out)
}

///|
fn coretext_layout_run(text : String) -> @core.TextRun {
  @core.TextRun::new(
    text~,
    frame=@core.Rect::new(x=0.0, y=0.0, width=200.0, height=20.0),
    font=@core.FontSpec::new(size=16.0),
    color=@core.Color::black(),
    align=@core.TextStart,
  )
}

///|
test "coretext decode keeps second-run glyphs at their CTLine positions" {
  let run = coretext_layout_run("ab\u4e2d\u6587")
  let records = coretext_layout_glyph_records_from_bytes(
    run,
    1.0,
    coretext_two_run_payload(),
  ).unwrap()
  assert_eq(records.length(), 4)
  assert_eq(records[0].x, 0.0)
  assert_eq(records[1].x, 10.0)
  // Before the run-origin fix the bridge wrote positions relative to each
  // run, so the second run decoded at x=0.0 and x=16.0, painting over the
  // first run. The payload now carries CTLine-space positions.
  assert_eq(records[2].x, 20.0)
  assert_eq(records[3].x, 36.0)
  assert_eq(records[2].key.glyph_id, 21)
  assert_eq(records[3].key.glyph_id, 22)
}

///|
test "coretext decode maps glyph codepoints by string index, not glyph order" {
  let run = coretext_layout_run("ab\u4e2d\u6587")
  let records = coretext_layout_glyph_records_from_bytes(
    run,
    1.0,
    coretext_two_run_payload(),
  ).unwrap()
  assert_eq(records[0].key.codepoint, 0x61) // a
  assert_eq(records[1].key.codepoint, 0x62) // b
  assert_eq(records[2].key.codepoint, 0x4e2d) // \u4e2d
  assert_eq(records[3].key.codepoint, 0x6587) // \u6587
}

///|
test "coretext decode handles a ligature-style glyph covering two characters" {
  // One glyph (string index 0) shaped from the two-character sequence "fi";
  // the decoder must report the first covered codepoint, not a glyph-ordinal
  // guess that would mislabel the following glyph.
  let out : Array[Byte] = []
  push_i32_le(out, coretext_run_protocol_version)
  push_i32_le(out, 2)
  push_f64_le(out, 20.0)
  push_f64_le(out, 16.0)
  push_f64_le(out, 30.0)
  push_coretext_glyph_record(out, 31, 0, 0.0, 0.0, "TestLatin")
  push_coretext_glyph_record(out, 32, 2, 12.0, 0.0, "TestLatin")
  let run = coretext_layout_run("fix")
  let records = coretext_layout_glyph_records_from_bytes(
    run,
    1.0,
    Bytes::from_array(out),
  ).unwrap()
  assert_eq(records.length(), 2)
  assert_eq(records[0].key.codepoint, 0x66) // f
  assert_eq(records[1].key.codepoint, 0x78) // x
}

///|
test "coretext decode resolves surrogate-pair codepoints by UTF-16 index" {
  let out : Array[Byte] = []
  push_i32_le(out, coretext_run_protocol_version)
  push_i32_le(out, 2)
  push_f64_le(out, 20.0)
  push_f64_le(out, 16.0)
  push_f64_le(out, 24.0)
  push_coretext_glyph_record(out, 41, 0, 0.0, 0.0, "TestLatin")
  // U+1F600 occupies UTF-16 units 1..3.
  push_coretext_glyph_record(out, 42, 1, 8.0, 0.0, "TestEmoji")
  let run = coretext_layout_run("a\u{1f600}")
  let records = coretext_layout_glyph_records_from_bytes(
    run,
    1.0,
    Bytes::from_array(out),
  ).unwrap()
  assert_eq(records.length(), 2)
  assert_eq(records[0].key.codepoint, 0x61)
  assert_eq(records[1].key.codepoint, 0x1f600)
}

///|
test "coretext decode rejects an out-of-range string index as codepoint zero" {
  let out : Array[Byte] = []
  push_i32_le(out, coretext_run_protocol_version)
  push_i32_le(out, 1)
  push_f64_le(out, 20.0)
  push_f64_le(out, 16.0)
  push_f64_le(out, 10.0)
  push_coretext_glyph_record(out, 51, 99, 0.0, 0.0, "TestLatin")
  let run = coretext_layout_run("ab")
  let records = coretext_layout_glyph_records_from_bytes(
    run,
    1.0,
    Bytes::from_array(out),
  ).unwrap()
  assert_eq(records.length(), 1)
  assert_eq(records[0].key.codepoint, 0)
}
