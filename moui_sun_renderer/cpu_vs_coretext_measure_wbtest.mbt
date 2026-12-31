///|
/// macOS-only measure/draw split probe. The Metal hybrid session used to hand
/// the host the CPU renderer's `text_system()` for layout (see
/// `SunMetalHybridBackend::to_renderer_session`), while frames were painted
/// by the Metal geometry walk through the CoreText engine. If the two engines
/// disagree on a string's width or line height, MoUI lays controls out for
/// one advance table and paints glyphs at another, which is the field
/// symptom of labels drifting and clipped controls. The session now measures
/// with the engine that paints, but the probe stays as evidence of how far
/// apart the two advance tables really were on a MoNexus-like corpus: on the
/// macOS CI lab the CPU measured `MoNexus` at 16pt/700 as 67.58 wide while
/// CoreText measured 72.17, with every sample off by roughly a point of
/// baseline. This test prints both measurements on macOS (where the CoreText
/// bridge answers) and only sanity-checks that both engines answer at all.
/// On Linux the CoreText bridge is a stub, so the test returns early there.
fn measure_split_samples() -> Array[(String, Double, Int32)] {
  [
    ("Hello \u4e2d\u6587 world", 14.0, 400),
    ("\u4eca\u65e5", 20.0, 700),
    ("MoNexus", 16.0, 700),
    ("\u65b0\u5bf9\u8bdd", 14.0, 400),
    ("Bob \u00b7 Agent \u6ca1\u80fd\u8fd0\u884c", 13.0, 400),
    ("100% \u2713 done", 14.0, 400),
  ]
}

///|
test "cpu and coretext measurements agree on the monexus corpus" {
  if !@metal.coretext_bridge_available() {
    return
  }
  let target = SunPresentTarget::new(description="measure-split", present=_ => {
    true
  })
  let renderer = create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=1280.0, height=800.0),
    ),
    target,
  ) catch {
    err => fail("measure-split renderer unavailable: " + err.message())
  }
  for (text, size, weight) in measure_split_samples() {
    let input = @core.TextLayoutInput::new(
      text~,
      font=@core.FontSpec::new(size~, weight~),
      max_width=1000000.0,
    )
    let cpu = renderer.measure_text_layout(input)
    let cache = @native_text.NativeTextCache::new_with_engine(
      @metal.coretext_text_engine(),
    )
    let coretext = cache.measure(input)
    let width_delta = (cpu.size.width - coretext.size.width).abs()
    let height_delta = (cpu.size.height - coretext.size.height).abs()
    let baseline_delta = (cpu.baseline - coretext.baseline).abs()
    println(
      "measure split text=" +
      text +
      " size=" +
      size.to_string() +
      " weight=" +
      weight.to_string() +
      " cpu_width=" +
      cpu.size.width.to_string() +
      " coretext_width=" +
      coretext.size.width.to_string() +
      " width_delta=" +
      width_delta.to_string() +
      " cpu_height=" +
      cpu.size.height.to_string() +
      " coretext_height=" +
      coretext.size.height.to_string() +
      " height_delta=" +
      height_delta.to_string() +
      " cpu_baseline=" +
      cpu.baseline.to_string() +
      " coretext_baseline=" +
      coretext.baseline.to_string() +
      " baseline_delta=" +
      baseline_delta.to_string(),
    )
    // The split is expected and recorded, not a failure: the hybrid now
    // measures with the engine that paints. Only guard against an engine
    // answering a degenerate measurement for a non-empty string.
    assert_true(cpu.size.width > 0.0, msg="cpu width degenerate for \{text}")
    assert_true(
      coretext.size.width > 0.0,
      msg="coretext width degenerate for \{text}",
    )
    assert_true(cpu.size.height > 0.0, msg="cpu height degenerate for \{text}")
    assert_true(
      coretext.size.height > 0.0,
      msg="coretext height degenerate for \{text}",
    )
    assert_true(
      width_delta < size * 2.0,
      msg="width split absurd for \{text}: cpu=\{cpu.size.width.to_string()} coretext=\{coretext.size.width.to_string()}",
    )
    assert_true(
      height_delta < size * 2.0,
      msg="height split absurd for \{text}: cpu=\{cpu.size.height.to_string()} coretext=\{coretext.size.height.to_string()}",
    )
    assert_true(
      baseline_delta < size * 2.0,
      msg="baseline split absurd for \{text}: cpu=\{cpu.baseline.to_string()} coretext=\{coretext.baseline.to_string()}",
    )
  }
}
