///|
fn assert_sun_frames_equal(
  actual : @moui_sun_renderer.SunPixelFrame,
  expected : @moui_sun_renderer.SunPixelFrame,
) -> Unit raise {
  assert_eq(actual.width(), expected.width())
  assert_eq(actual.height(), expected.height())
  assert_eq(actual.row_bytes(), expected.row_bytes())
  let actual_pixels = actual.pixels()
  let expected_pixels = expected.pixels()
  assert_eq(actual_pixels.length(), expected_pixels.length())
  for index in 0..<actual_pixels.length() {
    if actual_pixels[index] != expected_pixels[index] {
      fail(
        "damaged frame pixel byte \{index} differs: \{actual_pixels[index].to_int()} != \{expected_pixels[index].to_int()}",
      )
    }
  }
}

///|
fn damage_test_target(
  presented : Ref[@moui_sun_renderer.SunPixelFrame?],
  present_calls : Ref[Int32],
  present_rects_calls : Ref[Int32],
  presented_rects : Ref[Array[@sun_graphics.PixelRect]],
) -> @moui_sun_renderer.SunPresentTarget {
  @moui_sun_renderer.SunPresentTarget::new(
    description="damage-test",
    present=frame => {
      present_calls.val = present_calls.val + 1
      presented.val = Some(frame.snapshot())
      true
    },
    present_rects=Some((frame, rects) => {
      present_rects_calls.val = present_rects_calls.val + 1
      presented_rects.val = rects.copy()
      presented.val = Some(frame.snapshot())
      true
    }),
  )
}

///|
fn damage_test_renderer(
  width : Double,
  height : Double,
  scale : Double,
  presented : Ref[@moui_sun_renderer.SunPixelFrame?],
  present_calls : Ref[Int32],
  present_rects_calls : Ref[Int32],
  presented_rects : Ref[Array[@sun_graphics.PixelRect]],
) -> @moui_sun_renderer.SunRasterRenderer raise {
  @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width~, height~),
      scale_factor=scale,
    ),
    damage_test_target(
      presented, present_calls, present_rects_calls, presented_rects,
    ),
  )
}

///|
fn damage_test_frame(
  commands : Array[@core.DrawCommand],
  damage : @core.DamageRegion,
  clear_color : @core.Color,
) -> @core.DrawFrame {
  @core.DrawFrame::new(commands~, damage~, clear_color~)
}

///|
test "sun renderer empty damage keeps pixels and skips present" {
  let presented : Ref[@moui_sun_renderer.SunPixelFrame?] = Ref(None)
  let present_calls = Ref(0)
  let present_rects_calls = Ref(0)
  let presented_rects : Ref[Array[@sun_graphics.PixelRect]] = Ref([])
  let renderer = damage_test_renderer(
    8.0, 8.0, 1.0, presented, present_calls, present_rects_calls, presented_rects,
  )
  let initialized = renderer.render_frame(
    damage_test_frame(
      [
        Clear(@core.Color::white()),
        FillRect(
          @core.Rect::new(x=1.0, y=1.0, width=3.0, height=3.0),
          @core.Color::blue(),
        ),
      ],
      @core.DamageRegion::full("damage test initialize"),
      @core.Color::white(),
    ),
  )
  assert_true(initialized.presented)
  let before = match presented.val {
    Some(frame) => frame
    None => fail("initial full frame was not presented")
  }
  let present_calls_before = present_calls.val
  let empty = renderer.render_frame(
    damage_test_frame(
      [
        Clear(@core.Color::black()),
        FillRect(
          @core.Rect::new(x=0.0, y=0.0, width=8.0, height=8.0),
          @core.Color::rgba(r=1.0, g=0.0, b=0.0),
        ),
      ],
      @core.DamageRegion::empty(),
      @core.Color::black(),
    ),
  )
  assert_eq(empty.presented, false)
  assert_eq(present_calls.val, present_calls_before)
  assert_eq(present_rects_calls.val, 0)
  assert_eq(renderer.present_count(), 1)
  assert_eq(empty.cache_hit_count, 0)
  assert_eq(empty.cache_miss_count, 0)
  let after = match renderer.last_frame() {
    Some(frame) => frame.snapshot()
    None => fail("empty damage discarded the last frame")
  }
  assert_sun_frames_equal(after, before)
}

///|
test "sun renderer first rect damage frame redraws the full surface" {
  let presented : Ref[@moui_sun_renderer.SunPixelFrame?] = Ref(None)
  let present_calls = Ref(0)
  let present_rects_calls = Ref(0)
  let presented_rects : Ref[Array[@sun_graphics.PixelRect]] = Ref([])
  let renderer = damage_test_renderer(
    8.0, 8.0, 1.0, presented, present_calls, present_rects_calls, presented_rects,
  )
  let commands : Array[@core.DrawCommand] = [
    Clear(@core.Color::white()),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=8.0, height=8.0),
      @core.Color::rgba(r=0.2, g=0.4, b=0.8),
    ),
    FillRect(
      @core.Rect::new(x=2.0, y=2.0, width=2.0, height=2.0),
      @core.Color::rgba(r=1.0, g=0.0, b=0.0),
    ),
  ]
  let result = renderer.render_frame(
    damage_test_frame(
      commands,
      @core.DamageRegion::Rects([
        @core.Rect::new(x=2.0, y=2.0, width=2.0, height=2.0),
      ]),
      @core.Color::white(),
    ),
  )
  assert_true(result.presented)
  assert_eq(present_calls.val, 1)
  assert_eq(present_rects_calls.val, 0)
  let reference_presented : Ref[@moui_sun_renderer.SunPixelFrame?] = Ref(None)
  let reference = damage_test_renderer(
    8.0,
    8.0,
    1.0,
    reference_presented,
    Ref(0),
    Ref(0),
    Ref([]),
  )
  ignore(
    reference.render_frame(
      damage_test_frame(
        commands,
        @core.DamageRegion::full("first frame"),
        @core.Color::white(),
      ),
    ),
  )
  match presented.val {
    Some(actual) =>
      match reference_presented.val {
        Some(expected) => assert_sun_frames_equal(actual, expected)
        None => fail("reference frame was not presented")
      }
    None => fail("rect-damage first frame was not presented")
  }
}

///|
fn damage_test_scene(
  red_x : Double,
  red_y : Double,
  red_color : @core.Color,
) -> Array[@core.DrawCommand] {
  let layer = @core.RetainedLayerSpec::new(
    key="damage-layer",
    frame=@core.Rect::new(x=9.0, y=1.0, width=5.0, height=5.0),
    content_revision=1,
  )
  let commands : Array[@core.DrawCommand] = [
    Clear(@core.Color::white()),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=16.0, height=16.0),
      @core.Color::rgba(r=0.94, g=0.94, b=0.94),
    ),
    PushRoundedClip(
      @core.RoundedRect::new(
        rect=@core.Rect::new(x=2.0, y=2.0, width=12.0, height=12.0),
        radius=3.0,
      ),
    ),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=16.0, height=16.0),
      @core.Color::rgba(r=0.25, g=0.55, b=0.85, a=0.8),
    ),
    PopRoundedClip,
    DrawShadow(
      @core.ShadowSpec::new(
        rect=@core.RoundedRect::new(
          rect=@core.Rect::new(x=4.0, y=4.0, width=6.0, height=6.0),
          radius=2.0,
        ),
        color=@core.Color::rgba(r=0.0, g=0.0, b=0.0, a=0.35),
        offset=@core.Point::new(x=1.0, y=2.0),
        blur_radius=2.0,
        spread=0.0,
      ),
    ),
    BeginRetainedLayer(layer),
    FillRect(layer.frame, @core.Color::rgba(r=0.1, g=0.8, b=0.3)),
    EndRetainedLayer(layer.key),
    PushOpacity(0.65),
    FillRect(
      @core.Rect::new(x=red_x, y=red_y, width=4.0, height=4.0),
      red_color,
    ),
    PopOpacity,
  ]
  commands
}

///|
test "sun renderer damaged frames match full redraw and leave no stale pixels" {
  let dirty_presented : Ref[@moui_sun_renderer.SunPixelFrame?] = Ref(None)
  let dirty_present_calls = Ref(0)
  let dirty_present_rects_calls = Ref(0)
  let dirty_rects : Ref[Array[@sun_graphics.PixelRect]] = Ref([])
  let dirty = damage_test_renderer(
    16.0, 16.0, 2.0, dirty_presented, dirty_present_calls, dirty_present_rects_calls,
    dirty_rects,
  )
  let reference_presented : Ref[@moui_sun_renderer.SunPixelFrame?] = Ref(None)
  let reference = damage_test_renderer(
    16.0,
    16.0,
    2.0,
    reference_presented,
    Ref(0),
    Ref(0),
    Ref([]),
  )
  let clear = @core.Color::white()
  let frame0 = damage_test_frame(
    damage_test_scene(3.0, 3.0, @core.Color::rgba(r=1.0, g=0.0, b=0.0)),
    @core.DamageRegion::full("damage sequence initialize"),
    clear,
  )
  ignore(dirty.render_frame(frame0))
  ignore(reference.render_frame(frame0))
  match (dirty_presented.val, reference_presented.val) {
    (Some(actual), Some(expected)) => assert_sun_frames_equal(actual, expected)
    _ => fail("initial damage sequence frame was not presented")
  }
  let frame1_commands = damage_test_scene(8.0, 8.0, @core.Color::blue())
  let frame1 = damage_test_frame(
    frame1_commands,
    @core.DamageRegion::Rects([
      @core.Rect::new(x=3.0, y=3.0, width=4.0, height=4.0),
      @core.Rect::new(x=8.0, y=8.0, width=4.0, height=4.0),
    ]),
    clear,
  )
  let dirty1 = dirty.render_frame(frame1)
  assert_true(dirty1.presented)
  ignore(
    reference.render_frame(
      damage_test_frame(
        frame1_commands,
        @core.DamageRegion::full("damage sequence full 1"),
        clear,
      ),
    ),
  )
  assert_eq(dirty_present_rects_calls.val, 1)
  match (dirty_presented.val, reference_presented.val) {
    (Some(actual), Some(expected)) => assert_sun_frames_equal(actual, expected)
    _ => fail("damage sequence frame 1 was not presented")
  }
  let frame2_commands = damage_test_scene(
    12.0,
    4.0,
    @core.Color::rgba(r=1.0, g=0.5, b=0.0, a=0.7),
  )
  let frame2 = damage_test_frame(
    frame2_commands,
    @core.DamageRegion::Rects([
      @core.Rect::new(x=8.0, y=8.0, width=4.0, height=4.0),
      @core.Rect::new(x=12.0, y=4.0, width=4.0, height=4.0),
    ]),
    clear,
  )
  ignore(dirty.render_frame(frame2))
  ignore(
    reference.render_frame(
      damage_test_frame(
        frame2_commands,
        @core.DamageRegion::full("damage sequence full 2"),
        clear,
      ),
    ),
  )
  match (dirty_presented.val, reference_presented.val) {
    (Some(actual), Some(expected)) => assert_sun_frames_equal(actual, expected)
    _ => fail("damage sequence frame 2 was not presented")
  }
  let unchanged = damage_test_frame(
    frame2_commands,
    @core.DamageRegion::Rects([
      @core.Rect::new(x=0.0, y=0.0, width=3.0, height=3.0),
    ]),
    clear,
  )
  ignore(dirty.render_frame(unchanged))
  ignore(
    reference.render_frame(
      damage_test_frame(
        frame2_commands,
        @core.DamageRegion::full("damage sequence full 3"),
        clear,
      ),
    ),
  )
  match (dirty_presented.val, reference_presented.val) {
    (Some(actual), Some(expected)) => assert_sun_frames_equal(actual, expected)
    _ => fail("damage sequence frame 3 was not presented")
  }
  let full_again = damage_test_frame(
    damage_test_scene(6.0, 10.0, @core.Color::rgba(r=0.0, g=0.8, b=0.0)),
    @core.DamageRegion::full("damage sequence full repaint"),
    clear,
  )
  ignore(dirty.render_frame(full_again))
  ignore(reference.render_frame(full_again))
  match (dirty_presented.val, reference_presented.val) {
    (Some(actual), Some(expected)) => assert_sun_frames_equal(actual, expected)
    _ => fail("damage sequence full repaint was not presented")
  }
}

///|
test "sun renderer overlapping damage rects fall back to one full redraw" {
  let presented : Ref[@moui_sun_renderer.SunPixelFrame?] = Ref(None)
  let present_calls = Ref(0)
  let present_rects_calls = Ref(0)
  let rects : Ref[Array[@sun_graphics.PixelRect]] = Ref([])
  let renderer = damage_test_renderer(
    8.0, 8.0, 1.0, presented, present_calls, present_rects_calls, rects,
  )
  let commands : Array[@core.DrawCommand] = [
    Clear(@core.Color::white()),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=8.0, height=8.0),
      @core.Color::rgba(r=0.0, g=0.0, b=0.0, a=0.5),
    ),
  ]
  ignore(
    renderer.render_frame(
      damage_test_frame(
        commands,
        @core.DamageRegion::full("overlap init"),
        @core.Color::white(),
      ),
    ),
  )
  let overlap = renderer.render_frame(
    damage_test_frame(
      commands,
      @core.DamageRegion::Rects([
        @core.Rect::new(x=1.0, y=1.0, width=6.0, height=6.0),
        @core.Rect::new(x=4.0, y=4.0, width=6.0, height=6.0),
      ]),
      @core.Color::white(),
    ),
  )
  assert_true(overlap.presented)
  assert_eq(present_calls.val, 2)
  assert_eq(present_rects_calls.val, 0)
  let reference_presented : Ref[@moui_sun_renderer.SunPixelFrame?] = Ref(None)
  let reference = damage_test_renderer(
    8.0,
    8.0,
    1.0,
    reference_presented,
    Ref(0),
    Ref(0),
    Ref([]),
  )
  ignore(
    reference.render_frame(
      damage_test_frame(
        commands,
        @core.DamageRegion::full("overlap reference"),
        @core.Color::white(),
      ),
    ),
  )
  match (presented.val, reference_presented.val) {
    (Some(actual), Some(expected)) => assert_sun_frames_equal(actual, expected)
    _ => fail("overlap fallback frame was not presented")
  }
}

///|
test "sun renderer partial present receives conservative device damage rects" {
  let presented : Ref[@moui_sun_renderer.SunPixelFrame?] = Ref(None)
  let present_calls = Ref(0)
  let present_rects_calls = Ref(0)
  let rects : Ref[Array[@sun_graphics.PixelRect]] = Ref([])
  let renderer = damage_test_renderer(
    8.0, 8.0, 2.0, presented, present_calls, present_rects_calls, rects,
  )
  let commands : Array[@core.DrawCommand] = [
    Clear(@core.Color::white()),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=8.0, height=8.0),
      @core.Color::rgba(r=0.9, g=0.9, b=0.9),
    ),
  ]
  ignore(
    renderer.render_frame(
      damage_test_frame(
        commands,
        @core.DamageRegion::full("partial init"),
        @core.Color::white(),
      ),
    ),
  )
  let partial_commands : Array[@core.DrawCommand] = [
    Clear(@core.Color::white()),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=8.0, height=8.0),
      @core.Color::rgba(r=0.9, g=0.9, b=0.9),
    ),
    FillRect(
      @core.Rect::new(x=2.25, y=2.25, width=3.5, height=3.5),
      @core.Color::blue(),
    ),
  ]
  let result = renderer.render_frame(
    damage_test_frame(
      partial_commands,
      @core.DamageRegion::Rects([
        @core.Rect::new(x=2.25, y=2.25, width=3.5, height=3.5),
      ]),
      @core.Color::white(),
    ),
  )
  assert_true(result.presented)
  assert_eq(present_rects_calls.val, 1)
  assert_eq(present_calls.val, 1)
  assert_eq(rects.val, [
    @sun_graphics.PixelRect::new(x=4, y=4, width=8, height=8),
  ])
  let reference_presented : Ref[@moui_sun_renderer.SunPixelFrame?] = Ref(None)
  let reference = damage_test_renderer(
    8.0,
    8.0,
    2.0,
    reference_presented,
    Ref(0),
    Ref(0),
    Ref([]),
  )
  ignore(
    reference.render_frame(
      damage_test_frame(
        partial_commands,
        @core.DamageRegion::full("partial ref"),
        @core.Color::white(),
      ),
    ),
  )
  match (presented.val, reference_presented.val) {
    (Some(actual), Some(expected)) => assert_sun_frames_equal(actual, expected)
    _ => fail("partial present frame was not captured")
  }
}

///|
test "sun renderer damage clip preserves pixels outside the damaged rect" {
  let presented : Ref[@moui_sun_renderer.SunPixelFrame?] = Ref(None)
  let present_calls = Ref(0)
  let present_rects_calls = Ref(0)
  let rects : Ref[Array[@sun_graphics.PixelRect]] = Ref([])
  let renderer = damage_test_renderer(
    8.0, 8.0, 1.0, presented, present_calls, present_rects_calls, rects,
  )
  ignore(
    renderer.render_frame(
      damage_test_frame(
        [],
        @core.DamageRegion::full("clip init"),
        @core.Color::rgba(r=0.0, g=1.0, b=0.0),
      ),
    ),
  )
  let result = renderer.render_frame(
    damage_test_frame(
      [
        Clear(@core.Color::rgba(r=1.0, g=0.0, b=0.0)),
        FillRect(
          @core.Rect::new(x=2.0, y=2.0, width=4.0, height=4.0),
          @core.Color::rgba(r=0.0, g=0.0, b=1.0),
        ),
      ],
      @core.DamageRegion::Rects([
        @core.Rect::new(x=2.0, y=2.0, width=4.0, height=4.0),
      ]),
      @core.Color::rgba(r=1.0, g=0.0, b=0.0),
    ),
  )
  assert_true(result.presented)
  match presented.val {
    Some(frame) => {
      let outside = (1 * 8 + 1) * 4
      assert_eq(frame.pixels()[outside + 1].to_int(), 255)
      assert_eq(frame.pixels()[outside].to_int(), 0)
      let inside = (3 * 8 + 3) * 4
      assert_eq(frame.pixels()[inside + 2].to_int(), 255)
      assert_eq(frame.pixels()[inside].to_int(), 0)
    }
    None => fail("damage clip frame was not captured")
  }
}

///|
test "sun renderer partial damage without a rect callback presents full frame" {
  let presented : Ref[@moui_sun_renderer.SunPixelFrame?] = Ref(None)
  let present_calls = Ref(0)
  let target = @moui_sun_renderer.SunPresentTarget::new(
    description="full-only-present",
    present=frame => {
      present_calls.val = present_calls.val + 1
      presented.val = Some(frame.snapshot())
      true
    },
  )
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=8.0, height=8.0),
    ),
    target,
  )
  ignore(
    renderer.render_frame(
      damage_test_frame(
        [],
        @core.DamageRegion::full("full-only init"),
        @core.Color::rgba(r=0.0, g=1.0, b=0.0),
      ),
    ),
  )
  let result = renderer.render_frame(
    damage_test_frame(
      [
        Clear(@core.Color::rgba(r=1.0, g=0.0, b=0.0)),
        FillRect(
          @core.Rect::new(x=2.0, y=2.0, width=4.0, height=4.0),
          @core.Color::rgba(r=0.0, g=0.0, b=1.0),
        ),
      ],
      @core.DamageRegion::Rects([
        @core.Rect::new(x=2.0, y=2.0, width=4.0, height=4.0),
      ]),
      @core.Color::rgba(r=1.0, g=0.0, b=0.0),
    ),
  )
  assert_true(result.presented)
  assert_eq(present_calls.val, 2)
  match presented.val {
    Some(frame) => {
      let outside = (1 * 8 + 1) * 4
      assert_eq(frame.pixels()[outside + 1].to_int(), 255)
      assert_eq(frame.pixels()[outside].to_int(), 0)
      let inside = (3 * 8 + 3) * 4
      assert_eq(frame.pixels()[inside + 2].to_int(), 255)
      assert_eq(frame.pixels()[inside].to_int(), 0)
    }
    None => fail("full-only target did not receive the frame")
  }
}

///|
test "sun renderer rect damage after resize redraws the new full surface" {
  let presented : Ref[@moui_sun_renderer.SunPixelFrame?] = Ref(None)
  let present_calls = Ref(0)
  let present_rects_calls = Ref(0)
  let rects : Ref[Array[@sun_graphics.PixelRect]] = Ref([])
  let renderer = damage_test_renderer(
    4.0, 4.0, 1.0, presented, present_calls, present_rects_calls, rects,
  )
  ignore(
    renderer.render_frame(
      damage_test_frame(
        [],
        @core.DamageRegion::full("resize init"),
        @core.Color::white(),
      ),
    ),
  )
  renderer.resize(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=8.0, height=8.0),
    ),
  )
  let result = renderer.render_frame(
    damage_test_frame(
      [
        Clear(@core.Color::rgba(r=1.0, g=0.0, b=0.0)),
        FillRect(
          @core.Rect::new(x=2.0, y=2.0, width=4.0, height=4.0),
          @core.Color::rgba(r=0.0, g=0.0, b=1.0),
        ),
      ],
      @core.DamageRegion::Rects([
        @core.Rect::new(x=2.0, y=2.0, width=4.0, height=4.0),
      ]),
      @core.Color::rgba(r=1.0, g=0.0, b=0.0),
    ),
  )
  assert_true(result.presented)
  assert_eq(present_rects_calls.val, 0)
  match presented.val {
    Some(frame) => {
      assert_eq(frame.width(), 8)
      assert_eq(frame.height(), 8)
      let outside = (1 * 8 + 1) * 4
      assert_eq(frame.pixels()[outside].to_int(), 255)
      assert_eq(frame.pixels()[outside + 2].to_int(), 0)
      let inside = (3 * 8 + 3) * 4
      assert_eq(frame.pixels()[inside + 2].to_int(), 255)
      assert_eq(frame.pixels()[inside].to_int(), 0)
    }
    None => fail("post-resize frame was not presented")
  }
}

///|
test "sun renderer platform view frames force a full redraw" {
  let presented : Ref[@moui_sun_renderer.SunPixelFrame?] = Ref(None)
  let present_calls = Ref(0)
  let present_rects_calls = Ref(0)
  let rects : Ref[Array[@sun_graphics.PixelRect]] = Ref([])
  let renderer = damage_test_renderer(
    4.0, 4.0, 1.0, presented, present_calls, present_rects_calls, rects,
  )
  let platform_color : Ref[Byte] = Ref(255)
  renderer.set_platform_view_draw_fn(
    Some(() => {
      let value = platform_color.val
      renderer.draw_platform_view_pixels(
        Bytes::from_array([0, value, 0, 255]),
        1,
        1,
        4,
        0.0,
        0.0,
        1.0,
        1.0,
      )
    }),
  )
  ignore(
    renderer.render_frame(
      damage_test_frame(
        [Clear(@core.Color::white())],
        @core.DamageRegion::full("platform init"),
        @core.Color::white(),
      ),
    ),
  )
  platform_color.val = 0
  let result = renderer.render_frame(
    damage_test_frame(
      [Clear(@core.Color::white())],
      @core.DamageRegion::Rects([
        @core.Rect::new(x=2.0, y=2.0, width=1.0, height=1.0),
      ]),
      @core.Color::white(),
    ),
  )
  assert_true(result.presented)
  assert_eq(present_rects_calls.val, 0)
  match presented.val {
    Some(frame) => {
      let platform_pixel = (0 * 4 + 0) * 4
      assert_eq(frame.pixels()[platform_pixel + 1].to_int(), 0)
    }
    None => fail("platform-view frame was not presented")
  }
}
