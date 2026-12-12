///|
/// A full-window blur reuses one size-capped intermediate scratch buffer.
test "sun blur reuses its scratch buffer across frames" {
  let target = SunPresentTarget::new(description="blur-scratch", present=_ => {
    true
  })
  let renderer = create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=64.0, height=64.0),
    ),
    target,
  )
  let frame : Array[@core.DrawCommand] = [
    Clear(@core.Color::white()),
    PushFilter(Blur(3.0)),
    FillRect(
      @core.Rect::new(x=16.0, y=16.0, width=32.0, height=32.0),
      @core.Color::black(),
    ),
    PopFilter,
  ]
  renderer.render(frame)
  renderer.render(frame)
  assert_eq(renderer.blur_scratch_allocation_count(), 1)
}

///|
/// Unique text runs are capped instead of growing without bound. 512 entries
/// retain static UI copy and an eviction only costs a re-layout.
test "sun text run cache stays capped" {
  let target = SunPresentTarget::new(description="text-run-cap", present=_ => {
    true
  })
  let renderer = create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=128.0, height=32.0),
    ),
    target,
  )
  let config = @sun_text.LayoutConfig::new(max_width=128.0)
  for index in 0..<520 {
    let run = @core.TextRun::new(
      text="label-\{index}",
      frame=@core.Rect::new(x=0.0, y=0.0, width=128.0, height=32.0),
      font=@core.FontSpec::new(size=12.0),
      color=@core.Color::black(),
      align=TextStart,
    )
    ignore(renderer.sun_text_run_entry(run, config))
  }
  assert_eq(renderer.text_run_cache.length(), 512)
  assert_eq(renderer.text_run_cache_order.length(), 512)
}
