///|
/// Present a rendered scene through the test target and snapshot the frame.
fn material_presented_frame(
  metrics : @core.SurfaceMetrics,
  commands : Array[@core.DrawCommand],
) -> @moui_sun_renderer.SunPixelFrame raise {
  let presented = Ref(None)
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=frame => {
    presented.val = Some(frame.snapshot())
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(metrics, target)
  renderer.render(commands)
  match presented.val {
    Some(frame) => frame
    None => fail("expected Sun frame")
  }
}

///|
/// Read the red channel of the device pixel at (x, y).
fn material_red(
  frame : @moui_sun_renderer.SunPixelFrame,
  x : Int32,
  y : Int32,
) -> Int32 {
  frame.pixels()[y * frame.row_bytes() + x * 4].to_int()
}

///|
test "sun renderer blurs the backdrop inside a material frame" {
  let presented = Ref(None)
  let target = @moui_sun_renderer.SunPresentTarget::new(description="test", present=frame => {
    presented.val = Some(frame)
    true
  })
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=40.0, height=20.0),
    ),
    target,
  )
  renderer.render([
    Clear(@core.Color::white()),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=20.0, height=20.0),
      @core.Color::rgba(r=0.0, g=0.0, b=0.0),
    ),
    DrawShaderEffect(
      @core.ShaderEffectSpec::new(
        name="backdrop-blur",
        frame=@core.Rect::new(x=10.0, y=2.0, width=20.0, height=16.0),
        uniforms=[3.0, 0.0],
        fallback=@core.Brush::solid(@core.Color::transparent()),
      ),
    ),
  ])
  match presented.val {
    Some(frame) => {
      let pixels = frame.pixels()
      let row_bytes = frame.row_bytes()
      let edge = pixels[10 * row_bytes + 20 * 4].to_int()
      let outside_left = pixels[10 * row_bytes + 2 * 4].to_int()
      let outside_right = pixels[10 * row_bytes + 38 * 4].to_int()
      // The hard black/white edge inside the material reads as a blend.
      assert_true(edge > 40 && edge < 215)
      assert_true(outside_left < 20)
      assert_true(outside_right > 235)
    }
    None => fail("expected Sun frame")
  }
}

///|
test "sun renderer backdrop-blur respects corner_radius at the frame corners" {
  let frame = material_presented_frame(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=40.0, height=20.0),
    ),
    [
      Clear(@core.Color::white()),
      // Black only up to x=12, close to the frame's top-left corner, so an
      // unmasked rectangular blur would brighten the corner pixel.
      FillRect(
        @core.Rect::new(x=0.0, y=0.0, width=12.0, height=20.0),
        @core.Color::rgba(r=0.0, g=0.0, b=0.0),
      ),
      DrawShaderEffect(
        @core.ShaderEffectSpec::new(
          name="backdrop-blur",
          frame=@core.Rect::new(x=10.0, y=2.0, width=20.0, height=16.0),
          uniforms=[3.0, 8.0],
          fallback=@core.Brush::solid(@core.Color::transparent()),
        ),
      ),
    ],
  )
  // Device (10, 2) sits inside the frame bounding box but outside the
  // rounded corner (radius 8): the original black backdrop must remain,
  // not the blurred blend spilling from the white area to its right.
  assert_true(material_red(frame, 10, 2) < 20)
  // Interior blend across the black/white edge still reads as a blur.
  assert_true(
    material_red(frame, 12, 10) > 40 && material_red(frame, 12, 10) < 215,
  )
  // A fully interior white pixel stays white.
  assert_true(material_red(frame, 28, 10) > 235)
}

///|
test "sun renderer backdrop-blur does not leak the fallback tint into rounded corners" {
  let frame = material_presented_frame(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=40.0, height=20.0),
    ),
    [
      Clear(@core.Color::white()),
      FillRect(
        @core.Rect::new(x=0.0, y=0.0, width=40.0, height=20.0),
        @core.Color::rgba(r=0.0, g=0.0, b=0.0),
      ),
      DrawShaderEffect(
        @core.ShaderEffectSpec::new(
          name="backdrop-blur",
          frame=@core.Rect::new(x=10.0, y=2.0, width=20.0, height=16.0),
          uniforms=[3.0, 8.0],
          fallback=@core.Brush::solid(
            @core.Color::rgba(r=1.0, g=0.0, b=0.0, a=0.5),
          ),
        ),
      ),
    ],
  )
  // Corner pixel stays the original black backdrop: no tint spill.
  assert_true(material_red(frame, 10, 2) < 20)
  // Center gets the semi-transparent red tint over the black backdrop.
  assert_true(material_red(frame, 20, 10) > 100)
}

///|
test "sun renderer backdrop-blur corner_radius masks under 2x scale factor" {
  let frame = material_presented_frame(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=40.0, height=20.0),
      scale_factor=2.0,
    ),
    [
      Clear(@core.Color::white()),
      FillRect(
        @core.Rect::new(x=0.0, y=0.0, width=20.0, height=20.0),
        @core.Color::rgba(r=0.0, g=0.0, b=0.0),
      ),
      DrawShaderEffect(
        @core.ShaderEffectSpec::new(
          name="backdrop-blur",
          frame=@core.Rect::new(x=10.0, y=2.0, width=20.0, height=16.0),
          uniforms=[3.0, 6.0],
          fallback=@core.Brush::solid(
            @core.Color::rgba(r=1.0, g=0.0, b=0.0, a=0.5),
          ),
        ),
      ),
    ],
  )
  // Device (20, 4) is logical (10, 2), inside the frame bounding box but
  // outside the rounded corner (radius 6): the original black backdrop
  // must remain, with neither blurred spill nor tint.
  assert_true(material_red(frame, 20, 4) < 20)
  // Device (32, 20) is logical (16, 10), inside the rounded frame: the
  // tint applies there, so a device-coordinate tint bug would leave
  // this pixel black.
  assert_true(material_red(frame, 32, 20) > 100)
}

///|
test "sun renderer backdrop-blur corner_radius masks under a pushed transform" {
  let frame = material_presented_frame(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=40.0, height=30.0),
    ),
    [
      Clear(@core.Color::white()),
      // Black up to device x=15, just past the frame's device left edge
      // (12), so an unmasked blur would brighten the corner pixel and
      // only the rounded tint can brighten the interior sample (14, 14).
      FillRect(
        @core.Rect::new(x=0.0, y=0.0, width=15.0, height=30.0),
        @core.Color::rgba(r=0.0, g=0.0, b=0.0),
      ),
      PushTransform(@core.Transform2D::translation(dx=4.0, dy=4.0)),
      DrawShaderEffect(
        @core.ShaderEffectSpec::new(
          name="backdrop-blur",
          frame=@core.Rect::new(x=8.0, y=2.0, width=20.0, height=16.0),
          uniforms=[3.0, 8.0],
          fallback=@core.Brush::solid(
            @core.Color::rgba(r=1.0, g=0.0, b=0.0, a=0.5),
          ),
        ),
      ),
      PopTransform,
    ],
  )
  // The frame maps to device (12, 6)..(32, 22). Device (12, 6) is the
  // frame's top-left corner pixel: outside the rounded corner, so the
  // original black backdrop must remain.
  assert_true(material_red(frame, 12, 6) < 20)
  // Device (14, 14) is local (10, 10), inside the rounded frame: the
  // tint applies there.
  assert_true(material_red(frame, 14, 14) > 100)
}
