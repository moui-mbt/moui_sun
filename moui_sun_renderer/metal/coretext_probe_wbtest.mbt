///|
/// macOS-only CoreText invariant probe. The native bridge is a stub on Linux,
/// so every case below returns early there; on macOS the bridge answers with
/// real `CTLine` data and the assertions pin the contract the Metal geometry
/// walk relies on: glyph x positions are monotonic in CTLine space, every
/// glyph of a horizontal run sits on the baseline (y == 0), and the glyph
/// span covers the measured width. A regression in the run-origin recovery
/// (PR #124) or in the measure/layout pair shows up here as a failure with
/// the offending coordinates printed, not as a screenshot on the owner's Mac.
///
/// This file is diagnostic, not a pixel gate: it exists because the 0.12.1
/// field report could not be reproduced from Linux, and the only evidence
/// that distinguishes a run-origin bug from a bearing bug from a
/// measure/draw font mismatch is the bridge's own numbers.
fn coretext_probe_run(text : String, size : Double) -> @core.TextRun {
  @core.TextRun::new(
    text~,
    frame=@core.Rect::new(x=0.0, y=0.0, width=2000.0, height=size * 2.0),
    font=@core.FontSpec::new(size~),
    color=@core.Color::black(),
    align=@core.TextStart,
  )
}

///|
fn coretext_probe_available() -> Bool {
  // The stub returns a 16-byte zero payload on non-Apple hosts; a real bridge
  // answers with a versioned header and at least one caret.
  let bytes = @metal_engine.macos_coretext_measure_utf32(
    native_utf32_bytes("a"),
    native_font_spec_bytes(@core.FontSpec::new(size=16.0)),
  )
  bytes.length() >= 24 &&
  i32_le(bytes, 4) == native_measure_layout_protocol_version
}

///|
fn coretext_probe_assert_run(
  text : String,
  size : Double,
  weight : Int32,
) -> Unit raise {
  let run = coretext_probe_run(text, size)
  let mut weighted = run
  weighted = @core.TextRun::new(
    text~,
    frame=run.frame,
    font=@core.FontSpec::new(size~, weight~),
    color=@core.Color::black(),
    align=@core.TextStart,
  )
  let measured = coretext_measure_layout(
    @core.TextLayoutInput::new(
      text~,
      font=weighted.font,
      max_width=weighted.frame.size.width,
    ),
  )
  let records = coretext_layout_glyph_records_for_run(weighted, 1.0)
  match (measured, records) {
    (Some(layout), Some(glyphs)) => {
      println(
        "coretext probe text=\{text} size=\{size.to_string()} weight=\{weight.to_string()} measured_width=\{layout.size().width.to_string()} baseline=\{layout.baseline().to_string()} glyphs=\{glyphs.length()}",
      )
      let mut previous_x = -1.0e18
      for record in glyphs {
        println(
          "coretext probe glyph id=\{record.key.glyph_id} cp=\{record.key.codepoint} x=\{record.x.to_string()} y=\{record.y.to_string()} font=\{record.key.font_name.length()}",
        )
        assert_true(
          record.x >= previous_x - 0.001,
          msg="glyph x went backwards: \{record.x.to_string()} after \{previous_x.to_string()}",
        )
        assert_true(
          record.y.abs() < 0.001,
          msg="horizontal run glyph left the baseline: y=\{record.y.to_string()}",
        )
        previous_x = record.x
      }
      assert_true(glyphs.length() > 0, msg="no glyphs laid out")
      // The last glyph's origin must sit inside the measured width; a run
      // painted past the measured width is exactly the clipped-label field
      // symptom, and a run painted short of it leaves the blank space.
      assert_true(
        previous_x < layout.size().width,
        msg="last glyph origin \{previous_x.to_string()} beyond measured width \{layout.size().width.to_string()}",
      )
    }
    _ => fail("coretext probe: measure or layout returned None for \{text}")
  }
}

///|
test "coretext probe: mixed Latin and CJK runs keep CTLine order" {
  if !coretext_probe_available() {
    return
  }
  coretext_probe_assert_run("Hello \u4e2d\u6587 world", 16.0, 400)
  coretext_probe_assert_run("\u4e2d\u6587Hello", 16.0, 400)
  coretext_probe_assert_run("Hello \u4e2d\u6587 world", 16.0, 700)
  coretext_probe_assert_run("Hello \u4e2d\u6587 world", 24.0, 400)
}

///|
test "coretext probe: emoji and symbol runs stay on the baseline" {
  if !coretext_probe_available() {
    return
  }
  coretext_probe_assert_run("a\u{1f600}b", 24.0, 400)
  coretext_probe_assert_run("100% \u2713 done", 16.0, 400)
  coretext_probe_assert_run("fi ligature", 16.0, 400)
}
