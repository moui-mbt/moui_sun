///|
/// Dirty-region audit for the content-bounding-box `PopFilter` blur.
///
/// Cropping the blur to `get_dirty_region()` is only sound when every
/// pixel that can change inside a filter scope is marked dirty. These
/// tests pin that invariant per write family: a draw that writes a
/// pixel must mark it, and a draw with zero effective weight (fully
/// transparent paint, zero coverage, zero opacity, Destination blend)
/// must neither change pixels nor mark dirty. The implementation audit
/// found no unmarked write path: every `Canvas` helper gates its dirty
/// marking on the same predicate that performs the write (or marks a
/// superset), and the only direct `Pixmap` writes inside `Canvas`
/// (`LayerTree` present-restore) restore the dirty snapshot explicitly.
fn audit_solid_paint(color : Color, opacity : Double) -> Paint {
  Paint::new().set_color(color).set_opacity(opacity)
}

///|
test "dirty audit: fills, paths, and strokes mark every written pixel" {
  let canvas = Canvas::new(16, 16)
  canvas.clear(Color::white())
  canvas.clear_dirty_region()
  // A fractional rounded fill at a negative origin: coverage AA on
  // every edge, clipped to the surface.
  canvas.fill_rounded_rect(
    -2.5,
    1.5,
    12.0,
    9.0,
    3.0,
    audit_solid_paint(Color::red(), 1.0),
  )
  assert_true(
    canvas.get_dirty_region().bounds() ==
    Some(@graphics.PixelRect::new(x=0, y=1, width=10, height=10)),
  )
  canvas.clear_dirty_region()
  // A gradient fill through a fractional transform.
  let shader = PaintShader::linear_gradient(
    x0=0.0,
    y0=0.0,
    x1=10.0,
    y1=8.0,
    start_color=Color::red(),
    end_color=Color::blue(),
  )
  canvas.set_transform(
    Transform::affine(a=1.5, b=0.0, c=0.0, d=1.5, tx=2.5, ty=2.5),
  )
  canvas.fill_rect(1.0, 1.0, 6.0, 4.0, Paint::new().set_shader(shader))
  match canvas.get_dirty_region().bounds() {
    Some(bounds) => {
      assert_true(bounds.x >= 3 && bounds.y >= 3)
      assert_true(bounds.right() <= 14 && bounds.bottom() <= 11)
      assert_true(canvas.get_pixmap().get_pixel(6, 6).a == 255)
    }
    None => fail("gradient fill under a transform must mark dirty")
  }
  canvas.clear_dirty_region()
  // A stroked path with a fractional origin.
  canvas.reset_transform()
  canvas.stroke_path(
    Path::new().move_to(2.5, 2.5).line_to(13.5, 12.5),
    audit_solid_paint(Color::black(), 1.0)
    .set_style(Stroke)
    .set_stroke_width(2.0),
  )
  match canvas.get_dirty_region().bounds() {
    Some(bounds) => {
      assert_true(bounds.x >= 1 && bounds.right() <= 15)
      assert_true(bounds.y >= 1 && bounds.bottom() <= 15)
    }
    None => fail("stroke must mark dirty")
  }
}

///|
test "dirty audit: image writes mark only pixels the blend accepts" {
  let canvas = Canvas::new(16, 16)
  canvas.clear(Color::white())
  canvas.clear_dirty_region()
  let src = Pixmap::new(4, 4)
  for y in 0..<4 {
    for x in 0..<4 {
      src.set_pixel(
        x,
        y,
        Color::new(r=255, g=0, b=0, a=if x < 2 { 255 } else { 0 }),
      )
    }
  }
  // Only the opaque half of the source writes (and marks) pixels.
  canvas.draw_pixmap(src, 4, 4, Paint::new())
  assert_true(
    canvas.get_dirty_region().bounds() ==
    Some(@graphics.PixelRect::new(x=4, y=4, width=2, height=4)),
  )
  canvas.clear_dirty_region()
  // A fully transparent source writes nothing and marks nothing.
  let transparent = Pixmap::new(4, 4)
  canvas.draw_pixmap(transparent, 4, 4, Paint::new())
  assert_true(canvas.get_dirty_region().is_empty())
  canvas.clear_dirty_region()
  // A scaled draw marks exactly the clipped destination rectangle.
  canvas.draw_scaled_pixmap(src, 2, 2, 8, 8, Paint::new())
  assert_true(
    canvas.get_dirty_region().bounds() ==
    Some(@graphics.PixelRect::new(x=2, y=2, width=8, height=8)),
  )
}

///|
test "dirty audit: text masks mark only covered pixels" {
  let canvas = Canvas::new(16, 16)
  canvas.clear(Color::white())
  canvas.clear_dirty_region()
  let mask : FixedArray[Byte] = FixedArray::make(4 * 4, 0)
  mask[0] = 255
  mask[5] = 128
  mask[15] = 255
  canvas.draw_mask(3, 3, 4, 4, mask, audit_solid_paint(Color::black(), 1.0))
  assert_true(
    canvas.get_dirty_region().bounds() ==
    Some(@graphics.PixelRect::new(x=3, y=3, width=4, height=4)),
  )
  canvas.clear_dirty_region()
  // A zero-coverage mask changes nothing and marks nothing.
  let empty_mask : FixedArray[Byte] = FixedArray::make(4 * 4, 0)
  canvas.draw_mask(
    3,
    3,
    4,
    4,
    empty_mask,
    audit_solid_paint(Color::black(), 1.0),
  )
  assert_true(canvas.get_dirty_region().is_empty())
}

///|
test "dirty audit: zero-weight writes change no pixel and mark nothing" {
  let canvas = Canvas::new(8, 8)
  canvas.clear(Color::white())
  canvas.clear_dirty_region()
  // Fully transparent fill.
  canvas.fill_rect(
    1.0,
    1.0,
    4.0,
    4.0,
    audit_solid_paint(Color::red(), 1.0).set_color(Color::transparent()),
  )
  assert_true(canvas.get_dirty_region().is_empty())
  // Zero opacity fill.
  canvas.fill_rect(1.0, 1.0, 4.0, 4.0, audit_solid_paint(Color::red(), 0.0))
  assert_true(canvas.get_dirty_region().is_empty())
  // Destination blend mode never writes.
  canvas.fill_rect(
    1.0,
    1.0,
    4.0,
    4.0,
    audit_solid_paint(Color::red(), 1.0).set_blend_mode(Destination),
  )
  assert_true(canvas.get_dirty_region().is_empty())
  // A transparent rounded fill changes no pixel.
  canvas.fill_rounded_rect(
    1.0,
    1.0,
    4.0,
    4.0,
    1.0,
    audit_solid_paint(Color::red(), 1.0).set_color(Color::transparent()),
  )
  assert_true(canvas.get_dirty_region().is_empty())
  // Every pixel is still the clear colour.
  for y in 0..<8 {
    for x in 0..<8 {
      assert_eq(canvas.get_pixmap().get_pixel(x, y), Color::white())
    }
  }
}

///|
test "dirty audit: clipped and negative-coordinate writes stay inside the clip" {
  let canvas = Canvas::new(12, 12)
  canvas.clear(Color::white())
  canvas.clear_dirty_region()
  canvas.set_clip_rect(Rect::new(x=4.0, y=4.0, width=4.0, height=4.0))
  // The fill extends far beyond the clip on every side.
  canvas.fill_rect(
    -4.0,
    -4.0,
    20.0,
    20.0,
    audit_solid_paint(Color::black(), 1.0),
  )
  assert_true(
    canvas.get_dirty_region().bounds() ==
    Some(@graphics.PixelRect::new(x=4, y=4, width=4, height=4)),
  )
  canvas.clear_dirty_region()
  // A fill entirely outside the clip marks nothing.
  canvas.fill_rect(20.0, 20.0, 4.0, 4.0, audit_solid_paint(Color::black(), 1.0))
  assert_true(canvas.get_dirty_region().is_empty())
  // A negative-origin fill marks only the visible quadrant.
  canvas.clear_clip()
  canvas.clear_dirty_region()
  canvas.fill_rect(-2.0, -2.0, 4.0, 4.0, audit_solid_paint(Color::black(), 1.0))
  assert_true(
    canvas.get_dirty_region().bounds() ==
    Some(@graphics.PixelRect::new(x=0, y=0, width=2, height=2)),
  )
}

///|
test "dirty audit: draw_pixel and clear mark exactly what they write" {
  let canvas = Canvas::new(8, 8)
  canvas.draw_pixel(3, 2, Color::black())
  assert_true(
    canvas.get_dirty_region().bounds() ==
    Some(@graphics.PixelRect::new(x=3, y=2, width=1, height=1)),
  )
  canvas.clear_dirty_region()
  // A pixel outside the canvas writes nothing.
  canvas.draw_pixel(-1, 0, Color::black())
  canvas.draw_pixel(8, 8, Color::black())
  assert_true(canvas.get_dirty_region().is_empty())
  canvas.clear(Color::black())
  assert_true(
    canvas.get_dirty_region().bounds() ==
    Some(@graphics.PixelRect::new(x=0, y=0, width=8, height=8)),
  )
}

///|
test "dirty audit: clip-collapsed rounded fill marks the clipped span" {
  // A narrow clip forces `sun_clip_span` to collapse every sub-scanline of
  // the rounded fill to the same span, taking the `outer_uniform` early
  // continue in `fill_span_shape` (the #47 fast path). The row must still
  // mark exactly the pixels `fill_solid_span_row` writes.
  let canvas = Canvas::new(32, 32)
  canvas.clear(Color::white())
  canvas.set_clip_rect(Rect::new(x=10.0, y=10.0, width=12.0, height=12.0))
  canvas.clear_dirty_region()
  canvas.fill_rounded_rect(
    4.0,
    4.0,
    24.0,
    24.0,
    6.0,
    audit_solid_paint(Color::black(), 1.0),
  )
  assert_true(
    canvas.get_dirty_region().bounds() ==
    Some(@graphics.PixelRect::new(x=10, y=10, width=12, height=12)),
  )
  assert_true(canvas.get_pixmap().get_pixel(10, 10).r == 0)
  assert_true(canvas.get_pixmap().get_pixel(21, 21).r == 0)
  assert_true(canvas.get_pixmap().get_pixel(9, 10).r == 255)
  assert_true(canvas.get_pixmap().get_pixel(22, 10).r == 255)
}

///|
test "dirty audit: translucent rounded fill marks interior and fringe" {
  // A translucent SourceOver rounded fill exercises the
  // `fill_solid_span_row` lerp interior walk (opaque destination) and the
  // per-pixel fallback for a non-opaque destination. Both must mark every
  // pixel they write, and a zero-alpha paint must mark nothing.
  let canvas = Canvas::new(32, 32)
  canvas.clear(Color::white())
  canvas.clear_dirty_region()
  canvas.fill_rounded_rect(
    4.0,
    4.0,
    24.0,
    24.0,
    6.0,
    audit_solid_paint(Color::new(r=255, g=0, b=0, a=128), 1.0),
  )
  assert_true(
    canvas.get_dirty_region().bounds() ==
    Some(@graphics.PixelRect::new(x=4, y=4, width=24, height=24)),
  )
  assert_true(canvas.get_pixmap().get_pixel(16, 16).r == 255)
  assert_true(canvas.get_pixmap().get_pixel(16, 16).g == 127)
  canvas.clear_dirty_region()
  canvas.fill_rounded_rect(
    4.0,
    4.0,
    24.0,
    24.0,
    6.0,
    audit_solid_paint(Color::new(r=255, g=0, b=0, a=0), 1.0),
  )
  assert_true(canvas.get_dirty_region().is_empty())
  assert_true(canvas.get_pixmap().get_pixel(16, 16).g == 127)
}
