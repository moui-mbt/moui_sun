///|
fn renderer_memo_rounded(
  x : Double,
  y : Double,
  width : Double,
  height : Double,
  radius : Double,
) -> @core.RoundedRect {
  @core.RoundedRect::new(rect=@core.Rect::new(x~, y~, width~, height~), radius~)
}

///|
fn renderer_memo_frame(
  commands : Array[@core.DrawCommand],
  enabled : Bool,
) -> (
  FixedArray[Byte],
  Array[@sun_graphics.PixelRect],
  @sun_graphics.SunCoverageMemoStats,
) raise {
  let frames : Array[SunPixelFrame] = []
  let renderer = create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=64.0, height=48.0),
    ),
    SunPresentTarget::new(description="coverage-memo-renderer-test", present=frame => {
      frames.push(frame)
      true
    }),
  )
  renderer.canvas.set_coverage_memo_enabled(enabled)
  renderer.render(commands)
  guard frames.length() > 0 else { fail("expected Sun frame") }
  let pixels = frames[0].snapshot().pixels()
  let copy : FixedArray[Byte] = FixedArray::make(pixels.length(), 0)
  FixedArray::unsafe_blit(copy, 0, pixels, 0, pixels.length())
  let dirty = renderer.canvas.get_dirty_region().get_rects()
  (copy, dirty, renderer.canvas.coverage_memo_stats())
}

///|
fn renderer_memo_retained_commands(
  revision : Int32,
  color : @core.Color,
) -> Array[@core.DrawCommand] {
  let retained = @core.RetainedLayerSpec::new(
    key="coverage-memo-replaced-layer",
    frame=@core.Rect::new(x=4.0, y=4.0, width=36.0, height=14.0),
    content_revision=revision,
  )
  [
    Clear(@core.Color::white()),
    BeginRetainedLayer(retained),
    FillRoundedRect(renderer_memo_rounded(4.25, 4.25, 16.0, 10.0, 4.0), color),
    FillRoundedRect(renderer_memo_rounded(24.25, 4.25, 16.0, 10.0, 4.0), color),
    EndRetainedLayer(retained.key),
    FillRoundedRect(
      renderer_memo_rounded(2.25, 30.25, 12.0, 8.0, 3.0),
      @core.Color::rgba(r=0.3, g=0.4, b=0.7, a=0.8),
    ),
    FillRoundedRect(
      renderer_memo_rounded(18.25, 30.25, 12.0, 8.0, 3.0),
      @core.Color::rgba(r=0.3, g=0.4, b=0.7, a=0.8),
    ),
  ]
}

///|
fn renderer_memo_two_frames(
  first_commands : Array[@core.DrawCommand],
  second_commands : Array[@core.DrawCommand],
  enabled : Bool,
) -> (
  FixedArray[Byte],
  Array[@sun_graphics.PixelRect],
  FixedArray[Byte],
  Array[@sun_graphics.PixelRect],
  @sun_graphics.SunCoverageMemoStats,
) raise {
  let frames : Array[SunPixelFrame] = []
  let renderer = create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=64.0, height=48.0),
    ),
    SunPresentTarget::new(description="coverage-memo-retained-test", present=frame => {
      frames.push(frame)
      true
    }),
  )
  renderer.canvas.set_coverage_memo_enabled(enabled)
  renderer.render(first_commands)
  guard frames.length() == 1 else { fail("expected first Sun frame") }
  let first_pixels = frames[0].snapshot().pixels()
  let first_copy : FixedArray[Byte] = FixedArray::make(first_pixels.length(), 0)
  FixedArray::unsafe_blit(first_copy, 0, first_pixels, 0, first_pixels.length())
  let first_dirty = renderer.canvas.get_dirty_region().get_rects()
  renderer.render(second_commands)
  guard frames.length() == 2 else { fail("expected second Sun frame") }
  let second_pixels = frames[1].snapshot().pixels()
  let second_copy : FixedArray[Byte] = FixedArray::make(
    second_pixels.length(),
    0,
  )
  FixedArray::unsafe_blit(
    second_copy,
    0,
    second_pixels,
    0,
    second_pixels.length(),
  )
  let second_dirty = renderer.canvas.get_dirty_region().get_rects()
  (
    first_copy,
    first_dirty,
    second_copy,
    second_dirty,
    renderer.canvas.coverage_memo_stats(),
  )
}

///|
fn renderer_memo_assert_same_frame(
  enabled_pixels : FixedArray[Byte],
  enabled_dirty : Array[@sun_graphics.PixelRect],
  disabled_pixels : FixedArray[Byte],
  disabled_dirty : Array[@sun_graphics.PixelRect],
) -> Unit raise {
  assert_eq(enabled_pixels.length(), disabled_pixels.length())
  for index in 0..<enabled_pixels.length() {
    assert_eq(enabled_pixels[index].to_int(), disabled_pixels[index].to_int())
  }
  assert_eq(enabled_dirty.length(), disabled_dirty.length())
  for index in 0..<enabled_dirty.length() {
    assert_eq(enabled_dirty[index], disabled_dirty[index])
  }
}

///|
test "renderer coverage memo matches unchanged paints layers filters clips and retained surfaces" {
  let retained = @core.RetainedLayerSpec::new(
    key="coverage-memo-layer",
    frame=@core.Rect::new(x=4.0, y=34.0, width=18.0, height=10.0),
    content_revision=1,
  )
  let commands : Array[@core.DrawCommand] = [
    Clear(@core.Color::white()),
    FillRoundedRect(
      renderer_memo_rounded(4.25, 4.25, 16.0, 12.0, 5.0),
      @core.Color::rgba(r=0.8, g=0.2, b=0.3, a=0.75),
    ),
    FillRoundedRect(
      renderer_memo_rounded(32.25, 4.25, 16.0, 12.0, 5.0),
      @core.Color::rgba(r=0.2, g=0.5, b=0.8, a=0.75),
    ),
    PushOpacity(0.6),
    FillRoundedRect(
      renderer_memo_rounded(4.25, 20.25, 16.0, 10.0, 4.0),
      @core.Color::rgba(r=0.9, g=0.1, b=0.1, a=0.8),
    ),
    PopOpacity,
    PushClip(@core.Rect::new(x=24.0, y=18.0, width=20.0, height=14.0)),
    FillRoundedRect(
      renderer_memo_rounded(24.25, 18.25, 16.0, 10.0, 4.0),
      @core.Color::blue(),
    ),
    PopClip,
    PushTransform(@core.Transform2D::translation(dx=2.0, dy=2.0)),
    FillRoundedRect(
      renderer_memo_rounded(28.25, 20.25, 16.0, 10.0, 4.0),
      @core.Color::rgba(r=0.1, g=0.8, b=0.2, a=0.8),
    ),
    PopTransform,
    PushLayer(@core.LayerSpec::new(opacity=0.0)),
    FillRoundedRect(
      renderer_memo_rounded(4.25, 32.25, 16.0, 10.0, 4.0),
      @core.Color::black(),
    ),
    PopLayer,
    PushLayer(@core.LayerSpec::new(opacity=0.6)),
    FillRoundedRect(
      renderer_memo_rounded(24.25, 32.25, 16.0, 10.0, 4.0),
      @core.Color::rgba(r=0.1, g=0.8, b=0.2, a=0.9),
    ),
    PopLayer,
    PushFilter(Blur(0.5)),
    FillRoundedRect(
      renderer_memo_rounded(44.25, 26.25, 10.0, 8.0, 3.0),
      @core.Color::rgba(r=0.3, g=0.3, b=0.3, a=0.8),
    ),
    PopFilter,
    BeginRetainedLayer(retained),
    FillRoundedRect(
      renderer_memo_rounded(4.25, 34.25, 16.0, 10.0, 4.0),
      @core.Color::rgba(r=0.9, g=0.4, b=0.1, a=0.8),
    ),
    EndRetainedLayer(retained.key),
  ]
  let (enabled_pixels, enabled_dirty, enabled_stats) = renderer_memo_frame(
    commands, true,
  )
  let (disabled_pixels, disabled_dirty, disabled_stats) = renderer_memo_frame(
    commands, false,
  )
  assert_eq(enabled_pixels.length(), disabled_pixels.length())
  for index in 0..<enabled_pixels.length() {
    assert_eq(enabled_pixels[index].to_int(), disabled_pixels[index].to_int())
  }
  assert_eq(enabled_dirty.length(), disabled_dirty.length())
  for index in 0..<enabled_dirty.length() {
    assert_eq(enabled_dirty[index], disabled_dirty[index])
  }
  assert_true(disabled_stats.cache_hits() == 0)
  assert_true(disabled_stats.lookup_hash_calls() == 0)
  assert_true(enabled_stats.cache_hits() > 0)
  assert_true(enabled_stats.cache_misses() > 0)
  assert_true(enabled_stats.cache_bytes() <= 1048576)
}

///|
test "renderer coverage memo retained layer replacement matches unchanged frames" {
  let first = renderer_memo_retained_commands(
    1,
    @core.Color::rgba(r=0.85, g=0.2, b=0.25, a=0.8),
  )
  let second = renderer_memo_retained_commands(
    2,
    @core.Color::rgba(r=0.15, g=0.75, b=0.35, a=0.8),
  )
  let (en1, ed1, en2, ed2, enabled_stats) = renderer_memo_two_frames(
    first, second, true,
  )
  let (dis1, dd1, dis2, dd2, disabled_stats) = renderer_memo_two_frames(
    first, second, false,
  )
  renderer_memo_assert_same_frame(en1, ed1, dis1, dd1)
  renderer_memo_assert_same_frame(en2, ed2, dis2, dd2)
  assert_true(enabled_stats.cache_hits() > 0)
  assert_true(enabled_stats.cache_misses() > 0)
  assert_true(disabled_stats.cache_hits() == 0)
  assert_true(disabled_stats.lookup_hash_calls() == 0)
  assert_true(enabled_stats.cache_bytes() <= 1048576)
}

///|
test "renderer coverage memo falls back on nonopaque destinations identically" {
  let commands : Array[@core.DrawCommand] = [
    Clear(@core.Color::rgba(r=1.0, g=1.0, b=1.0, a=0.5)),
    FillRoundedRect(
      renderer_memo_rounded(8.25, 8.25, 18.0, 14.0, 5.0),
      @core.Color::rgba(r=0.8, g=0.3, b=0.2, a=0.5),
    ),
    PushTransform(@core.Transform2D::scale(sx=1.5, sy=1.5)),
    FillRoundedRect(
      renderer_memo_rounded(26.25, 18.25, 16.0, 12.0, 4.0),
      @core.Color::rgba(r=0.2, g=0.7, b=0.9, a=0.6),
    ),
    PopTransform,
    PushLayer(@core.LayerSpec::new(blend_mode=Source)),
    FillRoundedRect(
      renderer_memo_rounded(12.25, 28.25, 16.0, 10.0, 3.0),
      @core.Color::rgba(r=0.5, g=0.5, b=0.5, a=0.8),
    ),
    FillRoundedRect(
      renderer_memo_rounded(12.25, 28.25, 16.0, 10.0, 3.0),
      @core.Color::rgba(r=0.9, g=0.2, b=0.4, a=0.6),
    ),
    PopLayer,
  ]
  let (enabled_pixels, enabled_dirty, enabled_stats) = renderer_memo_frame(
    commands, true,
  )
  let (disabled_pixels, disabled_dirty, disabled_stats) = renderer_memo_frame(
    commands, false,
  )
  assert_eq(enabled_pixels.length(), disabled_pixels.length())
  for index in 0..<enabled_pixels.length() {
    assert_eq(enabled_pixels[index].to_int(), disabled_pixels[index].to_int())
  }
  assert_eq(enabled_dirty.length(), disabled_dirty.length())
  for index in 0..<enabled_dirty.length() {
    assert_eq(enabled_dirty[index], disabled_dirty[index])
  }
  assert_true(enabled_stats.cache_rejections() > 0)
  assert_true(disabled_stats.cache_rejections() == 0)
}
