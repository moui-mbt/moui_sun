///|
/// Frame-report evidence for the MoNexus shape family the 0.12.1 field report
/// paints blank: a dark rounded-rect button, a stroked search field, a
/// stroke-only path icon (the Lucide shape), a clip-scoped row, and a centred
/// label. `metal_frame_report` walks the geometry without a device, so this
/// test runs on Linux too; on macOS it additionally runs the same frame
/// through the real CoreText engine so a dropped text run cannot hide behind
/// the noop engine. If every op lands as an item with nothing clipped away,
/// the blank controls are not a geometry-walk defect and the hunt moves to
/// the host presentation or the measurement split.
fn monexus_shape_commands() -> Array[@core.DrawCommand] {
  [
    // Sidebar background.
    @core.FillRoundedRectBrush(
      @core.RoundedRect::new(
        rect=metal_rect(8.0, 8.0, 240.0, height=700.0),
        radius=12.0,
      ),
      @core.Brush::solid(@core.Color::rgba(r=0.95, g=0.92, b=0.85)),
    ),
    // Dark primary button.
    @core.FillRoundedRectBrush(
      @core.RoundedRect::new(
        rect=metal_rect(24.0, 24.0, 208.0, height=40.0),
        radius=10.0,
      ),
      @core.Brush::solid(@core.Color::black()),
    ),
    // Search field: stroked rounded rect, no fill.
    @core.StrokeRoundedRectBrush(
      @core.RoundedRect::new(
        rect=metal_rect(280.0, 24.0, 320.0, height=36.0),
        radius=10.0,
      ),
      @core.Brush::solid(@core.Color::rgba(r=0.4, g=0.4, b=0.4)),
      1.0,
    ),
    // Stroke-only path icon: a plus, the Lucide "plus" shape.
    @core.DrawPath(
      @core.PathSpec::new(
        verbs=[
          @core.MoveTo(metal_point(308.0, 32.0)),
          @core.LineTo(metal_point(308.0, 48.0)),
          @core.MoveTo(metal_point(300.0, 40.0)),
          @core.LineTo(metal_point(316.0, 40.0)),
        ],
        stroke=Some(@core.Brush::solid(@core.Color::black())),
        stroke_width=2.0,
      ),
    ),
    // Clip-scoped sidebar row.
    @core.PushClip(metal_rect(8.0, 80.0, 240.0, height=44.0)),
    @core.FillRoundedRectBrush(
      @core.RoundedRect::new(
        rect=metal_rect(16.0, 88.0, 224.0, height=28.0),
        radius=8.0,
      ),
      @core.Brush::solid(@core.Color::rgba(r=1.0, g=1.0, b=1.0)),
    ),
    @core.PopClip,
    // Centred heading.
    @core.DrawText(
      @core.TextRun::new(
        text="\u4eca\u65e5",
        frame=metal_rect(280.0, 80.0, 320.0, height=32.0),
        font=@core.FontSpec::new(size=20.0, weight=700),
        color=@core.Color::black(),
        align=@core.TextCenter,
      ),
    ),
    // Start-aligned mixed run.
    @core.DrawText(
      @core.TextRun::new(
        text="Hello \u4e2d\u6587 world",
        frame=metal_rect(280.0, 120.0, 320.0, height=24.0),
        font=@core.FontSpec::new(size=14.0),
        color=@core.Color::black(),
        align=@core.TextStart,
      ),
    ),
  ]
}

///|
test "monexus shape family builds every op as an item" {
  let report = metal_frame_report(
    commands=monexus_shape_commands(),
    width=1280.0,
    height=800.0,
    text_engine=native_noop_text_engine(),
  )
  println(
    "monexus shape report noop items=\{report.items} vertices=\{report.vertices} clipped=\{report.clipped_away} approximated=\{report.approximated_clips} dropped_glyphs=\{report.text_dropped_glyphs} dropped_runs=\{report.text_runs_dropped}",
  )
  // 5 box/path items (background, button, search, icon, row) plus the
  // clip scope itself; both text runs drop under the noop engine by design.
  assert_true(report.items >= 5, msg="shape family built too few items")
  assert_eq(report.clipped_away, 0)
  assert_eq(report.text_runs_dropped, 2)
}

///|
/// The same family at the HiDPI factor MoNexus runs on a Retina display:
/// scissor rects and glyph quads must stay in logical coordinates until the
/// scale is applied exactly once, or the clip scope and every rounded
/// control shrink or vanish at 2.0.
test "monexus shape family survives scale_factor 2.0" {
  let report = metal_frame_report(
    commands=monexus_shape_commands(),
    width=1280.0,
    height=800.0,
    scale_factor=2.0,
    text_engine=native_noop_text_engine(),
  )
  println(
    "monexus shape report hidpi items=\{report.items} vertices=\{report.vertices} clipped=\{report.clipped_away} approximated=\{report.approximated_clips} dropped_runs=\{report.text_runs_dropped}",
  )
  assert_true(report.items >= 5, msg="HiDPI shape family built too few items")
  assert_eq(report.clipped_away, 0)
  assert_eq(report.text_runs_dropped, 2)
}

///|
test "monexus shape family keeps text with the CoreText engine" {
  if !coretext_probe_available() {
    return
  }
  let report = metal_frame_report(
    commands=monexus_shape_commands(),
    width=1280.0,
    height=800.0,
    text_engine=coretext_text_engine(),
  )
  println(
    "monexus shape report coretext items=\{report.items} vertices=\{report.vertices} clipped=\{report.clipped_away} dropped_glyphs=\{report.text_dropped_glyphs} dropped_runs=\{report.text_runs_dropped}",
  )
  assert_true(report.items >= 7, msg="CoreText frame built too few items")
  assert_eq(report.clipped_away, 0)
  assert_eq(report.text_runs_dropped, 0)
  assert_eq(report.text_dropped_glyphs, 0)
}
