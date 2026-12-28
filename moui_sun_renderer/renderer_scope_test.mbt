///|
test "sun renderer layer inherits 2x scale factor" {
  let presented = Ref(None)
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=frame => {
    presented.val = Some(frame)
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=4.0, height=4.0),
      scale_factor=2.0,
    ),
    target,
  )
  renderer.render([
    Clear(@core.Color::white()),
    PushLayer(@core.LayerSpec::new()),
    FillRect(
      @core.Rect::new(x=1.0, y=1.0, width=2.0, height=2.0),
      @core.Color::blue(),
    ),
    PopLayer,
  ])
  match presented.val {
    Some(frame) => {
      let inside = (5 * frame.width() + 5) * 4
      let outside = (1 * frame.width() + 1) * 4
      assert_true(frame.pixels()[inside + 2].to_int() > 200)
      assert_true(frame.pixels()[outside].to_int() > 240)
      assert_true(frame.pixels()[outside + 1].to_int() > 240)
      assert_true(frame.pixels()[outside + 2].to_int() > 240)
      inspect(renderer.unsupported_command_count(), content="0")
    }
    None => fail("expected Sun frame")
  }
}

///|
test "sun renderer rectangular layer mask inherits 2x scale factor" {
  let presented = Ref(None)
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=frame => {
    presented.val = Some(frame)
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=4.0, height=4.0),
      scale_factor=2.0,
    ),
    target,
  )
  renderer.render([
    Clear(@core.Color::white()),
    PushLayer(
      @core.LayerSpec::new(
        mask=RectMask(@core.Rect::new(x=1.0, y=1.0, width=2.0, height=2.0)),
      ),
    ),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
      @core.Color::blue(),
    ),
    PopLayer,
  ])
  match presented.val {
    Some(frame) => {
      let inside = (5 * frame.width() + 5) * 4
      let outside = (1 * frame.width() + 1) * 4
      assert_true(frame.pixels()[inside + 2].to_int() > 200)
      assert_true(frame.pixels()[outside].to_int() > 240)
      assert_true(frame.pixels()[outside + 1].to_int() > 240)
      assert_true(frame.pixels()[outside + 2].to_int() > 240)
      inspect(renderer.unsupported_command_count(), content="0")
    }
    None => fail("expected Sun frame")
  }
}

///|
test "sun renderer rectangular clip inherits 2x scale factor" {
  let presented = Ref(None)
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=frame => {
    presented.val = Some(frame)
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=4.0, height=4.0),
      scale_factor=2.0,
    ),
    target,
  )
  renderer.render([
    Clear(@core.Color::white()),
    PushClip(@core.Rect::new(x=1.0, y=1.0, width=2.0, height=2.0)),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
      @core.Color::blue(),
    ),
    PopClip,
  ])
  match presented.val {
    Some(frame) => {
      let inside = (5 * frame.width() + 5) * 4
      let outside = (1 * frame.width() + 1) * 4
      assert_true(frame.pixels()[inside + 2].to_int() > 200)
      assert_true(frame.pixels()[outside].to_int() > 240)
      assert_true(frame.pixels()[outside + 1].to_int() > 240)
      assert_true(frame.pixels()[outside + 2].to_int() > 240)
      inspect(renderer.unsupported_command_count(), content="0")
    }
    None => fail("expected Sun frame")
  }
}

///|
test "sun renderer rounded clip inherits 2x scale factor" {
  let presented = Ref(None)
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=frame => {
    presented.val = Some(frame)
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=8.0, height=8.0),
      scale_factor=2.0,
    ),
    target,
  )
  renderer.render([
    Clear(@core.Color::white()),
    PushRoundedClip(
      @core.RoundedRect::new(
        rect=@core.Rect::new(x=2.0, y=2.0, width=4.0, height=4.0),
        radius=2.0,
      ),
    ),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=8.0, height=8.0),
      @core.Color::blue(),
    ),
    PopRoundedClip,
  ])
  match presented.val {
    Some(frame) => {
      let center = (8 * frame.width() + 8) * 4
      let corner = (3 * frame.width() + 3) * 4
      assert_true(frame.pixels()[center + 2].to_int() > 200)
      assert_true(frame.pixels()[corner].to_int() > 240)
      assert_true(frame.pixels()[corner + 1].to_int() > 240)
      assert_true(frame.pixels()[corner + 2].to_int() > 240)
      inspect(renderer.unsupported_command_count(), content="0")
    }
    None => fail("expected Sun frame")
  }
}

///|
test "sun renderer transform scope translates drawing" {
  let presented = Ref(None)
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=frame => {
    presented.val = Some(frame)
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=8.0, height=8.0),
    ),
    target,
  )
  renderer.render([
    Clear(@core.Color::white()),
    PushTransform(@core.Transform2D::translation(dx=4.0, dy=4.0)),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
      @core.Color::rgba(r=1.0, g=0.0, b=0.0, a=1.0),
    ),
    PopTransform,
  ])
  match presented.val {
    Some(frame) => {
      assert_true(frame.pixels()[0].to_int() > 200)
      assert_true(frame.pixels()[1].to_int() > 200)
      assert_true(frame.pixels()[2].to_int() > 200)
      let idx = (5 * 8 + 5) * 4
      assert_true(frame.pixels()[idx].to_int() > 200)
      inspect(renderer.unsupported_command_count(), content="0")
    }
    None => fail("expected Sun frame")
  }
}

///|
test "sun renderer layer inherits transform scope" {
  let presented = Ref(None)
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=frame => {
    presented.val = Some(frame)
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=8.0, height=8.0),
    ),
    target,
  )
  renderer.render([
    Clear(@core.Color::rgba(r=0.0, g=0.0, b=0.0, a=1.0)),
    PushTransform(@core.Transform2D::translation(dx=3.0, dy=3.0)),
    PushLayer(@core.LayerSpec::new()),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=2.0, height=2.0),
      @core.Color::rgba(r=1.0, g=0.0, b=0.0, a=1.0),
    ),
    PopLayer,
    PopTransform,
  ])
  match presented.val {
    Some(frame) => {
      let translated = (4 * frame.width() + 4) * 4
      assert_true(frame.pixels()[translated].to_int() > 200)
      assert_true(frame.pixels()[0].to_int() < 20)
      assert_true(frame.pixels()[1].to_int() < 20)
      assert_true(frame.pixels()[2].to_int() < 20)
      inspect(renderer.unsupported_command_count(), content="0")
    }
    None => fail("expected Sun frame")
  }
}

///|
test "sun renderer nested filter inside transform scope" {
  let presented = Ref(None)
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=frame => {
    presented.val = Some(frame)
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=8.0, height=8.0),
    ),
    target,
  )
  renderer.render([
    Clear(@core.Color::rgba(r=0.0, g=0.0, b=0.0, a=1.0)),
    PushTransform(@core.Transform2D::translation(dx=2.0, dy=2.0)),
    PushFilter(Brightness(3.0)),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
      @core.Color::rgba(r=0.3, g=0.3, b=0.3, a=1.0),
    ),
    PopFilter,
    PopTransform,
  ])
  match presented.val {
    Some(frame) => {
      let idx = (4 * 8 + 4) * 4
      let r = frame.pixels()[idx].to_int()
      assert_true(r > 200)
      assert_true(frame.pixels()[0].to_int() < 20)
      inspect(renderer.unsupported_command_count(), content="0")
    }
    None => fail("expected Sun frame")
  }
}

///|
test "sun unmatched scope pops are ignored and counted" {
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=_ => {
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=8.0, height=8.0),
    ),
    target,
  )
  renderer.render([
    Clear(@core.Color::white()),
    PopClip,
    PopRoundedClip,
    PopTransform,
    PopOpacity,
    PopLayer,
    PopFilter,
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
      @core.Color::black(),
    ),
  ])
  inspect(renderer.unsupported_command_count(), content="6")
  let diagnostics = renderer.unsupported_command_diagnostics()
  inspect(diagnostics.length(), content="6")
  inspect(diagnostics[0].command(), content="PopClip")
  assert_true(diagnostics[0].reason().contains("no matching push"))
  inspect(diagnostics[5].command(), content="PopFilter")
  inspect(renderer.present_count(), content="1")
  guard renderer.last_frame() is Some(frame) else { fail("expected Sun frame") }
  inspect(frame.width(), content="8")
  inspect(frame.height(), content="8")
}

///|
test "sun mismatched scope pop preserves active clip" {
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=_ => {
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=12.0, height=8.0),
    ),
    target,
  )
  renderer.render([
    Clear(@core.Color::white()),
    PushClip(@core.Rect::new(x=0.0, y=0.0, width=4.0, height=8.0)),
    PopTransform,
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=12.0, height=8.0),
      @core.Color::black(),
    ),
    PopClip,
  ])
  inspect(renderer.unsupported_command_count(), content="1")
  let diagnostics = renderer.unsupported_command_diagnostics()
  inspect(diagnostics.length(), content="1")
  inspect(diagnostics[0].command(), content="PopTransform")
  assert_true(diagnostics[0].reason().contains("active clip scope"))
  guard renderer.last_frame() is Some(frame) else { fail("expected Sun frame") }
  assert_true(
    sun_test_frame_has_dark_pixel(
      frame,
      @core.Rect::new(x=0.0, y=0.0, width=4.0, height=8.0),
    ),
  )
  assert_false(
    sun_test_frame_has_dark_pixel(
      frame,
      @core.Rect::new(x=6.0, y=0.0, width=4.0, height=8.0),
    ),
  )
}

///|
test "sun unclosed scopes are counted and restored at frame boundary" {
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=_ => {
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=12.0, height=8.0),
    ),
    target,
  )
  renderer.render([
    Clear(@core.Color::white()),
    PushClip(@core.Rect::new(x=0.0, y=0.0, width=4.0, height=8.0)),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=12.0, height=8.0),
      @core.Color::black(),
    ),
  ])
  inspect(renderer.unsupported_command_count(), content="1")
  let diagnostics = renderer.unsupported_command_diagnostics()
  inspect(diagnostics.length(), content="1")
  inspect(diagnostics[0].command(), content="PushClip")
  assert_true(diagnostics[0].reason().contains("open clip scope"))
  guard renderer.last_frame() is Some(clipped_frame) else {
    fail("expected clipped Sun frame")
  }
  assert_true(
    sun_test_frame_has_dark_pixel(
      clipped_frame,
      @core.Rect::new(x=0.0, y=0.0, width=4.0, height=8.0),
    ),
  )
  assert_false(
    sun_test_frame_has_dark_pixel(
      clipped_frame,
      @core.Rect::new(x=6.0, y=0.0, width=4.0, height=8.0),
    ),
  )

  renderer.render([
    Clear(@core.Color::white()),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=12.0, height=8.0),
      @core.Color::black(),
    ),
  ])
  inspect(renderer.unsupported_command_count(), content="0")
  inspect(renderer.unsupported_command_diagnostics().length(), content="0")
  inspect(renderer.present_count(), content="2")
  guard renderer.last_frame() is Some(restored_frame) else {
    fail("expected restored Sun frame")
  }
  assert_true(
    sun_test_frame_has_dark_pixel(
      restored_frame,
      @core.Rect::new(x=6.0, y=0.0, width=4.0, height=8.0),
    ),
  )
}

///|
test "sun unsupported command diagnostics reset per frame" {
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=_ => {
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=8.0, height=8.0),
    ),
    target,
  )
  renderer.render([
    DrawShaderEffect(
      @core.ShaderEffectSpec::new(
        name="missing-shader",
        frame=@core.Rect::new(x=0.0, y=0.0, width=8.0, height=8.0),
        fallback=@core.Brush::solid(@core.Color::blue()),
      ),
    ),
  ])
  inspect(renderer.unsupported_command_count(), content="1")
  let diagnostics = renderer.unsupported_command_diagnostics()
  inspect(diagnostics.length(), content="1")
  inspect(diagnostics[0].command(), content="DrawShaderEffect")
  assert_true(diagnostics[0].reason().contains("missing-shader"))
  assert_true(diagnostics[0].reason().contains("fallback brush"))
  inspect(renderer.present_count(), content="1")

  renderer.render([Clear(@core.Color::white())])
  inspect(renderer.unsupported_command_count(), content="0")
  inspect(renderer.unsupported_command_diagnostics().length(), content="0")
  inspect(renderer.present_count(), content="2")
}

///|
fn sun_test_frame_has_dark_pixel(
  frame : @moui_sun_renderer.SunPixelFrame,
  rect : @core.Rect,
) -> Bool {
  let start_x = rect.origin.x.floor().max(0.0).to_int()
  let start_y = rect.origin.y.floor().max(0.0).to_int()
  let end_x = (rect.origin.x + rect.size.width)
    .ceil()
    .min(frame.width().to_double())
    .to_int()
  let end_y = (rect.origin.y + rect.size.height)
    .ceil()
    .min(frame.height().to_double())
    .to_int()
  for y in start_y..<end_y {
    for x in start_x..<end_x {
      let offset = (y * frame.width() + x) * 4
      if frame.pixels()[offset].to_int() < 64 &&
        frame.pixels()[offset + 1].to_int() < 64 &&
        frame.pixels()[offset + 2].to_int() < 64 {
        return true
      }
    }
  }
  false
}

///|
test "sun renderer path clip masks interior and excludes bounds-only pixels" {
  let presented = Ref(None)
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=frame => {
    presented.val = Some(frame)
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=16.0, height=16.0),
      scale_factor=2.0,
    ),
    target,
  )
  renderer.render([
    Clear(@core.Color::white()),
    PushPathClip(
      @core.PathSpec::new(verbs=[
        MoveTo(@core.Point::new(x=4.0, y=4.0)),
        LineTo(@core.Point::new(x=12.0, y=4.0)),
        LineTo(@core.Point::new(x=4.0, y=12.0)),
        Close,
      ]),
    ),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=16.0, height=16.0),
      @core.Color::blue(),
    ),
    PopPathClip,
  ])
  match presented.val {
    Some(frame) => {
      // (10,10) device = logical (5,5): inside the triangle.
      let inside = (10 * frame.width() + 10) * 4
      assert_true(frame.pixels()[inside + 2].to_int() > 200)
      // (18,18) device = logical (9,9): inside the path control bounds but
      // below the hypotenuse, so a bounds-only clip would wrongly paint it.
      let bounds_only = (18 * frame.width() + 18) * 4
      assert_true(frame.pixels()[bounds_only].to_int() > 240)
      assert_true(frame.pixels()[bounds_only + 2].to_int() > 240)
      inspect(renderer.unsupported_command_count(), content="0")
    }
    None => fail("expected Sun frame")
  }
}

///|
test "sun renderer empty path clip paints nothing" {
  let presented = Ref(None)
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=frame => {
    presented.val = Some(frame)
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=8.0, height=8.0),
    ),
    target,
  )
  renderer.render([
    Clear(@core.Color::white()),
    PushPathClip(@core.PathSpec::new(verbs=[])),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=8.0, height=8.0),
      @core.Color::blue(),
    ),
    PopPathClip,
  ])
  match presented.val {
    Some(frame) => {
      let center = (4 * frame.width() + 4) * 4
      assert_true(frame.pixels()[center].to_int() > 240)
      assert_true(frame.pixels()[center + 2].to_int() > 240)
      inspect(renderer.unsupported_command_count(), content="0")
    }
    None => fail("expected Sun frame")
  }
}

///|
test "sun renderer unmatched PopPathClip is recorded unsupported" {
  let presented = Ref(None)
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=frame => {
    presented.val = Some(frame)
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=4.0, height=4.0),
    ),
    target,
  )
  renderer.render([Clear(@core.Color::white()), PopPathClip])
  match presented.val {
    Some(_) => assert_true(renderer.unsupported_command_count() == 1)
    None => fail("expected Sun frame")
  }
}

///|
test "sun renderer nested path clips intersect to the inner path" {
  let presented = Ref(None)
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=frame => {
    presented.val = Some(frame)
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=8.0, height=8.0),
    ),
    target,
  )
  renderer.render([
    Clear(@core.Color::white()),
    PushPathClip(
      @core.PathSpec::new(verbs=[
        MoveTo(@core.Point::new(x=1.0, y=1.0)),
        LineTo(@core.Point::new(x=7.0, y=1.0)),
        LineTo(@core.Point::new(x=7.0, y=7.0)),
        LineTo(@core.Point::new(x=1.0, y=7.0)),
        Close,
      ]),
    ),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=8.0, height=8.0),
      @core.Color::rgba(r=1.0, g=0.0, b=0.0, a=1.0),
    ),
    PushPathClip(
      @core.PathSpec::new(verbs=[
        MoveTo(@core.Point::new(x=3.0, y=3.0)),
        LineTo(@core.Point::new(x=5.0, y=3.0)),
        LineTo(@core.Point::new(x=5.0, y=5.0)),
        LineTo(@core.Point::new(x=3.0, y=5.0)),
        Close,
      ]),
    ),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=8.0, height=8.0),
      @core.Color::rgba(r=0.0, g=1.0, b=0.0, a=1.0),
    ),
    PopPathClip,
    PopPathClip,
  ])
  match presented.val {
    Some(frame) => {
      // (4,4) is inside both paths: the inner green fill wins.
      let inner = (4 * frame.width() + 4) * 4
      assert_true(frame.pixels()[inner].to_int() < 95)
      assert_true(frame.pixels()[inner + 1].to_int() > 200)
      // (2,2) and (6,6) are inside the outer path only: red survives.
      let outer_only = (2 * frame.width() + 2) * 4
      assert_true(frame.pixels()[outer_only].to_int() > 200)
      assert_true(frame.pixels()[outer_only + 1].to_int() < 95)
      let outer_only_far = (6 * frame.width() + 6) * 4
      assert_true(frame.pixels()[outer_only_far].to_int() > 200)
      // (0,0) is outside both paths: white.
      assert_true(frame.pixels()[0].to_int() > 240)
      assert_true(frame.pixels()[1].to_int() > 240)
      assert_true(frame.pixels()[2].to_int() > 240)
      inspect(renderer.unsupported_command_count(), content="0")
    }
    None => fail("expected Sun frame")
  }
}

///|
test "sun renderer translated path clip masks in the transformed frame" {
  let presented = Ref(None)
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=frame => {
    presented.val = Some(frame)
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=8.0, height=8.0),
    ),
    target,
  )
  renderer.render([
    Clear(@core.Color::white()),
    PushTransform(@core.Transform2D::translation(dx=2.0, dy=2.0)),
    PushPathClip(
      @core.PathSpec::new(verbs=[
        MoveTo(@core.Point::new(x=0.0, y=0.0)),
        LineTo(@core.Point::new(x=4.0, y=0.0)),
        LineTo(@core.Point::new(x=0.0, y=4.0)),
        Close,
      ]),
    ),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=8.0, height=8.0),
      @core.Color::blue(),
    ),
    PopPathClip,
    PopTransform,
  ])
  match presented.val {
    Some(frame) => {
      // Device (3,3) is local (1,1): inside the triangle.
      let inside = (3 * frame.width() + 3) * 4
      assert_true(frame.pixels()[inside + 2].to_int() > 200)
      // Device (2,2) is local (0,0) offset by half a pixel: inside.
      let near_vertex = (2 * frame.width() + 2) * 4
      assert_true(frame.pixels()[near_vertex + 2].to_int() > 200)
      // Device (5,5) is local (3,3): inside the path control bounds but
      // below the hypotenuse, so an untransformed or bounds-only clip
      // would wrongly paint it.
      let bounds_only = (5 * frame.width() + 5) * 4
      assert_true(frame.pixels()[bounds_only].to_int() > 240)
      assert_true(frame.pixels()[bounds_only + 2].to_int() > 240)
      // Device (7,7) is local (5,5): outside the transformed path.
      let outside = (7 * frame.width() + 7) * 4
      assert_true(frame.pixels()[outside].to_int() > 240)
      assert_true(frame.pixels()[outside + 2].to_int() > 240)
      inspect(renderer.unsupported_command_count(), content="0")
    }
    None => fail("expected Sun frame")
  }
}

///|
test "sun renderer scaled path clip masks in the transformed frame" {
  let presented = Ref(None)
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=frame => {
    presented.val = Some(frame)
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=8.0, height=8.0),
    ),
    target,
  )
  renderer.render([
    Clear(@core.Color::white()),
    PushTransform(@core.Transform2D::scale(sx=2.0, sy=2.0)),
    PushPathClip(
      @core.PathSpec::new(verbs=[
        MoveTo(@core.Point::new(x=0.0, y=0.0)),
        LineTo(@core.Point::new(x=4.0, y=0.0)),
        LineTo(@core.Point::new(x=0.0, y=4.0)),
        Close,
      ]),
    ),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=8.0, height=8.0),
      @core.Color::blue(),
    ),
    PopPathClip,
    PopTransform,
  ])
  match presented.val {
    Some(frame) => {
      // Device (2,2) is local (1,1): inside the triangle.
      let inside = (2 * frame.width() + 2) * 4
      assert_true(frame.pixels()[inside + 2].to_int() > 200)
      // Device (6,6) is local (3,3): below the hypotenuse.
      let below = (6 * frame.width() + 6) * 4
      assert_true(frame.pixels()[below].to_int() > 240)
      assert_true(frame.pixels()[below + 2].to_int() > 240)
      // Device (7,1) is local (3.5, 0.5): beyond the hypotenuse.
      let beyond = (1 * frame.width() + 7) * 4
      assert_true(frame.pixels()[beyond].to_int() > 240)
      assert_true(frame.pixels()[beyond + 2].to_int() > 240)
      inspect(renderer.unsupported_command_count(), content="0")
    }
    None => fail("expected Sun frame")
  }
}

///|
test "sun renderer path clip uses NonZero for same-winding nested contours" {
  let presented = Ref(None)
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=frame => {
    presented.val = Some(frame)
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=8.0, height=8.0),
    ),
    target,
  )
  renderer.render([
    Clear(@core.Color::white()),
    PushPathClip(
      @core.PathSpec::new(verbs=[
        MoveTo(@core.Point::new(x=1.0, y=1.0)),
        LineTo(@core.Point::new(x=7.0, y=1.0)),
        LineTo(@core.Point::new(x=7.0, y=7.0)),
        LineTo(@core.Point::new(x=1.0, y=7.0)),
        Close,
        MoveTo(@core.Point::new(x=3.0, y=3.0)),
        LineTo(@core.Point::new(x=5.0, y=3.0)),
        LineTo(@core.Point::new(x=5.0, y=5.0)),
        LineTo(@core.Point::new(x=3.0, y=5.0)),
        Close,
      ]),
    ),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=8.0, height=8.0),
      @core.Color::blue(),
    ),
    PopPathClip,
  ])
  match presented.val {
    Some(frame) => {
      // (4,4) is covered twice under NonZero winding, so it stays blue;
      // an EvenOdd rule would punch a hole here, but the pinned core
      // PathSpec carries no fill-rule field to request one.
      let inner = (4 * frame.width() + 4) * 4
      assert_true(frame.pixels()[inner + 2].to_int() > 200)
      let ring = (2 * frame.width() + 2) * 4
      assert_true(frame.pixels()[ring + 2].to_int() > 200)
      assert_true(frame.pixels()[0].to_int() > 240)
      assert_true(frame.pixels()[2].to_int() > 240)
      inspect(renderer.unsupported_command_count(), content="0")
    }
    None => fail("expected Sun frame")
  }
}

///|
test "sun renderer second transform after nested path clips applies" {
  let presented = Ref(None)
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=frame => {
    presented.val = Some(frame)
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=8.0, height=8.0),
    ),
    target,
  )
  renderer.render([
    Clear(@core.Color::white()),
    PushTransform(@core.Transform2D::translation(dx=2.0, dy=2.0)),
    PushPathClip(
      @core.PathSpec::new(verbs=[
        MoveTo(@core.Point::new(x=0.0, y=0.0)),
        LineTo(@core.Point::new(x=4.0, y=0.0)),
        LineTo(@core.Point::new(x=4.0, y=4.0)),
        LineTo(@core.Point::new(x=0.0, y=4.0)),
        Close,
      ]),
    ),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=8.0, height=8.0),
      @core.Color::rgba(r=1.0, g=0.0, b=0.0, a=1.0),
    ),
    PopPathClip,
    PopTransform,
    PushTransform(@core.Transform2D::translation(dx=5.0, dy=5.0)),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=2.0, height=2.0),
      @core.Color::blue(),
    ),
    PopTransform,
  ])
  match presented.val {
    Some(frame) => {
      // (3,3) inside the first transformed clip: red.
      let first = (3 * frame.width() + 3) * 4
      assert_true(frame.pixels()[first].to_int() > 200)
      // (6,6) inside the second transform: blue.
      let second = (6 * frame.width() + 6) * 4
      assert_true(frame.pixels()[second + 2].to_int() > 200)
      inspect(renderer.unsupported_command_count(), content="0")
    }
    None => fail("expected Sun frame")
  }
}

///|
test "sun renderer transformed nested path clips then transformed path clip" {
  let presented = Ref(None)
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=frame => {
    presented.val = Some(frame)
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=16.0, height=16.0),
    ),
    target,
  )
  renderer.render([
    Clear(@core.Color::white()),
    PushTransform({
      a: 1.5,
      b: 0.0,
      c: 0.0,
      d: 1.5,
      tx: 2.0,
      ty: 2.0,
    }),
    PushPathClip(
      @core.PathSpec::new(verbs=[
        MoveTo(@core.Point::new(x=1.0, y=1.0)),
        LineTo(@core.Point::new(x=9.0, y=1.0)),
        LineTo(@core.Point::new(x=9.0, y=9.0)),
        LineTo(@core.Point::new(x=1.0, y=9.0)),
        Close,
      ]),
    ),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=16.0, height=16.0),
      @core.Color::rgba(r=1.0, g=0.0, b=0.0, a=1.0),
    ),
    PushPathClip(
      @core.PathSpec::new(verbs=[
        MoveTo(@core.Point::new(x=3.0, y=3.0)),
        LineTo(@core.Point::new(x=7.0, y=3.0)),
        LineTo(@core.Point::new(x=7.0, y=7.0)),
        LineTo(@core.Point::new(x=3.0, y=7.0)),
        Close,
      ]),
    ),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=16.0, height=16.0),
      @core.Color::rgba(r=0.0, g=1.0, b=0.0, a=1.0),
    ),
    PopPathClip,
    PopPathClip,
    PopTransform,
    PushTransform({
      a: 1.5,
      b: 0.0,
      c: 0.0,
      d: 1.5,
      tx: 10.0,
      ty: 2.0,
    }),
    PushPathClip(
      @core.PathSpec::new(verbs=[
        MoveTo(@core.Point::new(x=0.0, y=0.0)),
        LineTo(@core.Point::new(x=4.0, y=0.0)),
        LineTo(@core.Point::new(x=0.0, y=4.0)),
        Close,
      ]),
    ),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=8.0, height=8.0),
      @core.Color::blue(),
    ),
    PopPathClip,
    PopTransform,
  ])
  match presented.val {
    Some(frame) => {
      // (7,7) is local (3.33,3.33) under the first transform: inside the
      // inner path only, so green.
      let inner = (7 * frame.width() + 7) * 4
      assert_true(frame.pixels()[inner + 1].to_int() > 200)
      // (4,4) is local (1.33,1.33): outer path only, so red.
      let outer_only = (4 * frame.width() + 4) * 4
      assert_true(frame.pixels()[outer_only].to_int() > 200)
      assert_true(frame.pixels()[outer_only + 1].to_int() < 95)
      // (12,4) is local (1.33,1.33) under the second transform: inside
      // the triangle, so blue.
      let triangle = (4 * frame.width() + 12) * 4
      assert_true(frame.pixels()[triangle + 2].to_int() > 200)
      // (14,6) is local (3.0,3.0) under the second transform: below the
      // hypotenuse, so the second clip paints nothing there and the first
      // clip's outer red survives.
      let below = (6 * frame.width() + 14) * 4
      assert_true(frame.pixels()[below].to_int() > 200)
      assert_true(frame.pixels()[below + 2].to_int() < 95)
      // (15,1) is local (3.33,-0.67) under the second transform: above the
      // triangle, and outside the first clip, so white.
      let above = (1 * frame.width() + 15) * 4
      assert_true(frame.pixels()[above].to_int() > 240)
      assert_true(frame.pixels()[above + 2].to_int() > 240)
      inspect(renderer.unsupported_command_count(), content="0")
    }
    None => fail("expected Sun frame")
  }
}
