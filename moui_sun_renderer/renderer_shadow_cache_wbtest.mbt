///|
test "equal-footprint shadows share one mask across frames" {
  let target = SunPresentTarget::new(description="shadow-cache-reuse", present=_ => {
    true
  })
  let renderer = create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=512.0, height=512.0),
    ),
    target,
  )
  let commands : Array[@core.DrawCommand] = [
    Clear(@core.Color::rgba(r=0.95, g=0.95, b=0.96)),
  ]
  for index in 0..<4 {
    let x = 22.0 + (index % 2).to_double() * 238.0
    let y = 22.0 + (index / 2).to_double() * 238.0
    commands.push(
      DrawShadow(
        @core.ShadowSpec::new(
          rect=@core.RoundedRect::new(
            rect=@core.Rect::new(x~, y~, width=210.0, height=210.0),
            radius=22.0,
          ),
          color=@core.Color::rgba(r=0.0, g=0.0, b=0.0, a=0.35),
          offset=@core.Point::new(x=0.0, y=8.0),
          blur_radius=14.0,
          spread=0.0,
        ),
      ),
    )
  }
  renderer.render(commands)
  assert_eq(renderer.shadow_cache_entry_count(), 1)
  assert_eq(renderer.shadow_cache_miss_count, 1)
  assert_eq(renderer.shadow_cache_hit_count, 3)
  renderer.render(commands)
  assert_eq(renderer.shadow_cache_entry_count(), 1)
  assert_eq(renderer.shadow_cache_miss_count, 1)
  assert_eq(renderer.shadow_cache_hit_count, 7)
}
