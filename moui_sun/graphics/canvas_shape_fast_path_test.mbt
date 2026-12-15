///|
fn assert_canvas_pixels_equal(
  left : @graphics.Canvas,
  right : @graphics.Canvas,
) -> Unit raise {
  let left_pixmap = left.get_pixmap()
  let right_pixmap = right.get_pixmap()
  assert_eq(left_pixmap.get_width(), right_pixmap.get_width())
  assert_eq(left_pixmap.get_height(), right_pixmap.get_height())
  for y in 0..<left_pixmap.get_height() {
    for x in 0..<left_pixmap.get_width() {
      let actual = left_pixmap.get_pixel(x, y)
      let expected = right_pixmap.get_pixel(x, y)
      if actual != expected {
        fail(
          "pixel (\{x}, \{y}) differs: \{actual.to_repr()} != \{expected.to_repr()}",
        )
      }
    }
  }
}

///|
fn scaled_fill_pair(
  transform : @graphics.Transform,
  x : Double,
  y : Double,
  width : Double,
  height : Double,
  paint : @graphics.Paint,
) -> (@graphics.Canvas, @graphics.Canvas) {
  let fast = @graphics.Canvas::new(24, 24)
  fast.clear(@graphics.Color::white())
  fast.clear_dirty_region()
  fast.set_transform(transform)
  fast.fill_rect(x, y, width, height, paint)
  let reference = @graphics.Canvas::new(24, 24)
  reference.clear(@graphics.Color::white())
  reference.clear_dirty_region()
  reference.set_transform(transform)
  reference.fill_path(
    @graphics.Path::new().add_rect(x, y, width, height),
    paint,
  )
  (fast, reference)
}

///|
test "Canvas::fill_rect scale fast path is pixel identical to fill_path" {
  let transform = @graphics.Transform::scale(sx=2.0, sy=2.0)
  let paint = @graphics.Paint::new().set_color(@graphics.Color::black())
  let (fast, reference) = scaled_fill_pair(transform, 1.0, 2.0, 6.0, 4.0, paint)
  assert_canvas_pixels_equal(fast, reference)
  assert_eq(
    fast.get_dirty_region().bounds(),
    reference.get_dirty_region().bounds(),
  )
}

///|
test "Canvas::fill_rect pure translate fast path is pixel identical" {
  let transform = @graphics.Transform::translate(tx=3.0, ty=5.0)
  let paint = @graphics.Paint::new().set_color(@graphics.Color::black())
  let (fast, reference) = scaled_fill_pair(transform, 1.0, 2.0, 6.0, 4.0, paint)
  assert_canvas_pixels_equal(fast, reference)
}

///|
test "Canvas::fill_rect fractional translate with integer device edges is fast" {
  // 2x scale plus a half-pixel user offset still lands on integer device edges.
  let transform = @graphics.Transform::affine(
    a=2.0,
    b=0.0,
    c=0.0,
    d=2.0,
    tx=0.5,
    ty=1.5,
  )
  let paint = @graphics.Paint::new().set_color(@graphics.Color::black())
  let (fast, reference) = scaled_fill_pair(
    transform, 0.25, 0.25, 2.0, 2.0, paint,
  )
  assert_canvas_pixels_equal(fast, reference)
  // Mapped device rect is x 1..5, y 2..6.
  assert_eq(
    fast.get_dirty_region().bounds(),
    Some(@graphics.PixelRect::new(x=1, y=2, width=4, height=4)),
  )
}

///|
test "Canvas::fill_rect fractional device edges keep fill_path anti-aliasing" {
  let transform = @graphics.Transform::affine(
    a=2.0,
    b=0.0,
    c=0.0,
    d=2.0,
    tx=0.25,
    ty=0.0,
  )
  let paint = @graphics.Paint::new().set_color(@graphics.Color::black())
  let (fast, reference) = scaled_fill_pair(transform, 0.0, 0.0, 1.0, 4.0, paint)
  assert_canvas_pixels_equal(fast, reference)
  // Edge pixels at fractional device coordinates stay partially covered.
  let left_edge = fast.get_pixmap().get_pixel(0, 1)
  let right_edge = fast.get_pixmap().get_pixel(2, 1)
  assert_true(left_edge != @graphics.Color::white())
  assert_true(left_edge != @graphics.Color::black())
  assert_true(right_edge != @graphics.Color::white())
  assert_true(right_edge != @graphics.Color::black())
}

///|
test "Canvas::fill_rect rotation keeps fill_path anti-aliasing" {
  let transform = @graphics.Transform::rotate(0.35)
  let paint = @graphics.Paint::new().set_color(@graphics.Color::black())
  let (fast, reference) = scaled_fill_pair(transform, 2.0, 3.0, 8.0, 6.0, paint)
  assert_canvas_pixels_equal(fast, reference)
  let mut partial_pixels = 0
  let pixmap = fast.get_pixmap()
  for y in 0..<pixmap.get_height() {
    for x in 0..<pixmap.get_width() {
      let color = pixmap.get_pixel(x, y)
      if color != @graphics.Color::white() && color != @graphics.Color::black() {
        partial_pixels = partial_pixels + 1
      }
    }
  }
  assert_true(partial_pixels > 0)
}

///|
test "Canvas::fill_rect transformed fast path respects clip intersection" {
  let transform = @graphics.Transform::scale(sx=2.0, sy=2.0)
  let clip = @graphics.Rect::new(x=2.0, y=2.0, width=4.0, height=4.0)
  let paint = @graphics.Paint::new().set_color(@graphics.Color::black())
  let fast = @graphics.Canvas::new(16, 16)
  fast.clear(@graphics.Color::white())
  fast.set_transform(transform)
  fast.set_clip_rect(clip)
  fast.fill_rect(0.0, 0.0, 6.0, 6.0, paint)
  let reference = @graphics.Canvas::new(16, 16)
  reference.clear(@graphics.Color::white())
  reference.set_transform(transform)
  reference.set_clip_rect(clip)
  reference.fill_path(@graphics.Path::new().add_rect(0.0, 0.0, 6.0, 6.0), paint)
  assert_canvas_pixels_equal(fast, reference)
  assert_eq(fast.get_pixmap().get_pixel(1, 1), @graphics.Color::white())
  assert_eq(fast.get_pixmap().get_pixel(2, 2), @graphics.Color::black())
  assert_eq(fast.get_pixmap().get_pixel(5, 5), @graphics.Color::black())
  assert_eq(fast.get_pixmap().get_pixel(6, 6), @graphics.Color::white())
}

///|
test "Canvas::fill_rect transformed shader fast path matches fill_path" {
  let transform = @graphics.Transform::affine(
    a=2.0,
    b=0.0,
    c=0.0,
    d=2.0,
    tx=1.0,
    ty=1.0,
  )
  let shader = @graphics.PaintShader::linear_gradient(
    x0=0.0,
    y0=0.0,
    x1=20.0,
    y1=20.0,
    start_color=@graphics.Color::red(),
    end_color=@graphics.Color::blue(),
  )
  let paint = @graphics.Paint::new().set_shader(shader)
  let (fast, reference) = scaled_fill_pair(transform, 1.0, 2.0, 5.0, 4.0, paint)
  assert_canvas_pixels_equal(fast, reference)
}

///|
test "Canvas::fill_rect transformed blend modes match fill_path" {
  let transform = @graphics.Transform::scale(sx=2.0, sy=2.0)
  for
    mode in [
      @graphics.Multiply,
      @graphics.Screen,
      @graphics.Overlay,
      @graphics.Darken,
      @graphics.Lighten,
      @graphics.Difference,
      @graphics.Exclusion,
      @graphics.Source,
      @graphics.Destination,
    ] {
    let fast = @graphics.Canvas::new(20, 20)
    fast.clear(@graphics.Color::new(r=80, g=140, b=210))
    fast.set_transform(transform)
    let paint = @graphics.Paint::new()
      .set_color(@graphics.Color::new(r=210, g=90, b=40, a=192))
      .set_blend_mode(mode)
    fast.fill_rect(1.0, 1.0, 6.0, 6.0, paint)
    let reference = @graphics.Canvas::new(20, 20)
    reference.clear(@graphics.Color::new(r=80, g=140, b=210))
    reference.set_transform(transform)
    reference.fill_path(
      @graphics.Path::new().add_rect(1.0, 1.0, 6.0, 6.0),
      paint,
    )
    assert_canvas_pixels_equal(fast, reference)
  }
}
