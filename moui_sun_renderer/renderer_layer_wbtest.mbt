///|
/// Render one layer frame and return the presented pixel bytes.
fn sun_layer_frame_pixels(
  width : Int32,
  height : Int32,
  commands : Array[@core.DrawCommand],
) -> FixedArray[Byte] raise {
  let frames : Array[SunPixelFrame] = []
  let renderer = create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=width.to_double(), height=height.to_double()),
    ),
    SunPresentTarget::new(description="layer-dirty-bounds-test", present=frame => {
      frames.push(frame)
      true
    }),
  )
  renderer.render(commands)
  guard frames.length() > 0 else { fail("expected Sun frame") }
  let pixels = frames[0].snapshot().pixels()
  let copy : FixedArray[Byte] = FixedArray::make(pixels.length(), 0)
  FixedArray::unsafe_blit(copy, 0, pixels, 0, pixels.length())
  copy
}

///|
/// Mask-less SourceOver/Multiply/Screen layers composite only their dirty
/// rectangle. A layer that leaves the rest of the (fresh, all-zero) offscreen
/// untouched must present byte-identically to the full-surface composite, so
/// a small interior fill over an opaque clear colour is the discriminating
/// case: every untouched pixel exercises the skipped region, and the dirty
/// region is a strict sub-rect of the surface.
test "layer dirty-bounds composite matches full composite" {
  let width = 8
  let height = 6
  let modes : Array[@core.BlendMode] = [SourceOver, Multiply, Screen]
  for mode in modes {
    let pixels = sun_layer_frame_pixels(width, height, [
      Clear(@core.Color::white()),
      FillRect(
        @core.Rect::new(x=0.0, y=0.0, width=8.0, height=6.0),
        @core.Color::rgba(r=0.784, g=0.784, b=0.784, a=1.0),
      ),
      PushLayer(@core.LayerSpec::new(blend_mode=mode)),
      FillRect(
        @core.Rect::new(x=2.0, y=1.0, width=3.0, height=2.0),
        @core.Color::rgba(r=0.502, g=0.502, b=0.502, a=1.0),
      ),
      PopLayer,
    ])
    let frame_width = width
    // Outside the layer fill the base colour must be untouched.
    let outside = (0 * frame_width + 0) * 4
    assert_eq(pixels[outside].to_int(), 200)
    assert_eq(pixels[outside + 1].to_int(), 200)
    assert_eq(pixels[outside + 2].to_int(), 200)
    assert_eq(pixels[outside + 3].to_int(), 255)
    // Inside the fill the blend must have applied exactly once.
    let inside = (1 * frame_width + 2) * 4
    let expected = match mode {
      SourceOver => 128
      Multiply => 100
      Screen => 228
      _ => fail("unexpected blend mode")
    }
    assert_eq(pixels[inside].to_int(), expected)
    assert_eq(pixels[inside + 1].to_int(), expected)
    assert_eq(pixels[inside + 2].to_int(), expected)
    assert_eq(pixels[inside + 3].to_int(), 255)
  }
}

///|
/// A Darken layer keeps the full-surface fallback: its blend only matches
/// inside the fill, and the base colour outside must survive compositing.
test "layer dirty-bounds composite falls back for other blends" {
  let pixels = sun_layer_frame_pixels(8, 6, [
    Clear(@core.Color::white()),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=8.0, height=6.0),
      @core.Color::rgba(r=0.392, g=0.392, b=0.392, a=1.0),
    ),
    PushLayer(@core.LayerSpec::new(blend_mode=Darken)),
    FillRect(
      @core.Rect::new(x=2.0, y=1.0, width=3.0, height=2.0),
      @core.Color::rgba(r=0.784, g=0.784, b=0.784, a=1.0),
    ),
    PopLayer,
  ])
  let frame_width = 8
  let inside = (1 * frame_width + 2) * 4
  assert_eq(pixels[inside].to_int(), 100)
  let outside = (0 * frame_width + 0) * 4
  assert_eq(pixels[outside].to_int(), 100)
}

///|
/// A masked layer composites through the mask path, not the dirty-bounds
/// fast path: a mask covering only the interior leaves the surrounding base
/// colour untouched even though the layer filled the whole surface.
test "layer dirty-bounds composite falls back for masked layers" {
  let pixels = sun_layer_frame_pixels(8, 6, [
    Clear(@core.Color::white()),
    PushLayer(
      @core.LayerSpec::new(
        mask=RectMask(@core.Rect::new(x=2.0, y=1.0, width=3.0, height=2.0)),
      ),
    ),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=8.0, height=6.0),
      @core.Color::blue(),
    ),
    PopLayer,
  ])
  let frame_width = 8
  let inside = (1 * frame_width + 2) * 4
  // Color::blue() is (0.12, 0.36, 0.95) in this codebase.
  assert_eq(pixels[inside].to_int(), 31)
  assert_eq(pixels[inside + 1].to_int(), 92)
  assert_eq(pixels[inside + 2].to_int(), 242)
  let outside = (0 * frame_width + 0) * 4
  assert_eq(pixels[outside].to_int(), 255)
  assert_eq(pixels[outside + 1].to_int(), 255)
  assert_eq(pixels[outside + 2].to_int(), 255)
}

///|
/// Masked Multiply/Screen layers must take the mask path instead of the
/// opaque-destination native attempt: the base colour outside the mask
/// survives, and pixels inside the mask match the unmasked layer composite.
test "masked Multiply and Screen layers bypass the native attempt" {
  let width = 8
  let height = 6
  let modes : Array[@core.BlendMode] = [Multiply, Screen]
  for mode in modes {
    let masked_pixels = sun_layer_frame_pixels(width, height, [
      Clear(@core.Color::white()),
      FillRect(
        @core.Rect::new(x=0.0, y=0.0, width=8.0, height=6.0),
        @core.Color::rgba(r=0.784, g=0.784, b=0.784, a=1.0),
      ),
      PushLayer(
        @core.LayerSpec::new(
          blend_mode=mode,
          mask=RectMask(@core.Rect::new(x=2.0, y=1.0, width=3.0, height=2.0)),
        ),
      ),
      FillRect(
        @core.Rect::new(x=0.0, y=0.0, width=8.0, height=6.0),
        @core.Color::rgba(r=0.502, g=0.502, b=0.502, a=1.0),
      ),
      PopLayer,
    ])
    let unmasked_pixels = sun_layer_frame_pixels(width, height, [
      Clear(@core.Color::white()),
      FillRect(
        @core.Rect::new(x=0.0, y=0.0, width=8.0, height=6.0),
        @core.Color::rgba(r=0.784, g=0.784, b=0.784, a=1.0),
      ),
      PushLayer(@core.LayerSpec::new(blend_mode=mode)),
      FillRect(
        @core.Rect::new(x=2.0, y=1.0, width=3.0, height=2.0),
        @core.Color::rgba(r=0.502, g=0.502, b=0.502, a=1.0),
      ),
      PopLayer,
    ])
    let inside = (1 * width + 2) * 4
    for channel in 0..<3 {
      assert_eq(
        masked_pixels[inside + channel].to_int(),
        unmasked_pixels[inside + channel].to_int(),
      )
    }
    let outside = 0
    assert_eq(masked_pixels[outside].to_int(), 200)
    assert_eq(masked_pixels[outside + 1].to_int(), 200)
    assert_eq(masked_pixels[outside + 2].to_int(), 200)
    assert_eq(masked_pixels[outside + 3].to_int(), 255)
  }
}
