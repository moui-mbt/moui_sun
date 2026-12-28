///|
fn clip_collapsed_render_sampled(
  paint : Paint,
  rounded : SunRoundedRectSpan,
  hole_span_at : ((Double) -> (Double, Double))?,
  clip : Rect,
  radius_max : Double?,
  background : Color,
) -> Canvas {
  let canvas = Canvas::new(48, 40)
  canvas.clear(background)
  canvas.clear_dirty_region()
  canvas.set_clip_rect(clip)
  canvas.fill_span_shape(
    paint,
    rounded.x0,
    rounded.y0,
    rounded.x1,
    rounded.y1,
    sample_y => rounded.span_at(sample_y),
    hole_span_at,
    None,
    radius_max,
  )
  canvas
}

///|
fn clip_collapsed_render_sampled_counted(
  paint : Paint,
  rounded : SunRoundedRectSpan,
  hole_span_at : ((Double) -> (Double, Double))?,
  clip : Rect,
  radius_max : Double?,
  background : Color,
) -> (Canvas, FixedArray[Int32]) {
  let calls = FixedArray::make(1, 0)
  let span_at = fn(sample_y : Double) -> (Double, Double) {
    calls[0] = calls[0] + 1
    rounded.span_at(sample_y)
  }
  let canvas = Canvas::new(48, 40)
  canvas.clear(background)
  canvas.clear_dirty_region()
  canvas.set_clip_rect(clip)
  canvas.fill_span_shape(
    paint,
    rounded.x0,
    rounded.y0,
    rounded.x1,
    rounded.y1,
    span_at,
    hole_span_at,
    None,
    radius_max,
  )
  (canvas, calls)
}

///|
fn clip_collapsed_assert_same_canvas(
  generic : Canvas,
  fast : Canvas,
) -> Unit raise {
  let generic_pixmap = generic.get_pixmap()
  let fast_pixmap = fast.get_pixmap()
  assert_eq(generic_pixmap.get_width(), fast_pixmap.get_width())
  assert_eq(generic_pixmap.get_height(), fast_pixmap.get_height())
  for y in 0..<generic_pixmap.get_height() {
    for x in 0..<generic_pixmap.get_width() {
      assert_eq(generic_pixmap.get_pixel(x, y), fast_pixmap.get_pixel(x, y))
    }
  }
  assert_true(
    generic.get_dirty_region().bounds() == fast.get_dirty_region().bounds(),
  )
}

///|
test "clip-collapsed precheck checks equality, pixel miss, rows, and clamp" {
  let rounded = SunRoundedRectSpan::new(10.0, 8.0, 30.0, 20.0, 5.0)
  assert_eq(rounded.radius, 5.0)
  assert_true(
    sun_clip_uniform_span_precheck(
      rounded.x0,
      rounded.y0,
      rounded.x1,
      rounded.y1,
      rounded.radius,
      15.0,
      25.0,
    ),
  )
  assert_true(
    !sun_clip_uniform_span_precheck(
      rounded.x0,
      rounded.y0,
      rounded.x1,
      rounded.y1,
      rounded.radius,
      14.0,
      25.0,
    ),
  )
  assert_true(
    !sun_clip_uniform_span_precheck(
      rounded.x0,
      rounded.y0,
      rounded.x1,
      rounded.y1,
      rounded.radius,
      15.0,
      26.0,
    ),
  )
  assert_true(
    !sun_clip_uniform_span_precheck(
      rounded.x0,
      8.25,
      rounded.x1,
      rounded.y1,
      rounded.radius,
      15.0,
      25.0,
    ),
  )
  assert_true(
    !sun_clip_uniform_span_precheck(
      rounded.x0,
      rounded.y0,
      rounded.x1,
      19.75,
      rounded.radius,
      15.0,
      25.0,
    ),
  )
  let clamped = SunRoundedRectSpan::new(4.0, 4.0, 24.0, 10.0, 9.0)
  assert_eq(clamped.radius, 3.0)
  assert_true(
    sun_clip_uniform_span_precheck(
      clamped.x0,
      clamped.y0,
      clamped.x1,
      clamped.y1,
      clamped.radius,
      7.0,
      21.0,
    ),
  )
  assert_true(
    !sun_clip_uniform_span_precheck(
      clamped.x0,
      clamped.y0,
      clamped.x1,
      clamped.y1,
      9.0,
      7.0,
      21.0,
    ),
  )
}

///|
test "clip-collapsed equality skips samples and matches generic pixels" {
  let rounded = SunRoundedRectSpan::new(10.0, 8.0, 30.0, 20.0, 5.0)
  let clip = Rect::new(x=15.0, y=8.0, width=10.0, height=12.0)
  assert_true(
    sun_clip_uniform_span_precheck(
      rounded.x0,
      rounded.y0,
      rounded.x1,
      rounded.y1,
      rounded.radius,
      15.0,
      25.0,
    ),
  )
  let black_paint = Paint::new().set_color(Color::black())
  let translucent = Paint::new().set_color(
    Color::new(r=51, g=122, b=204, a=160),
  )
  let source = Paint::new()
    .set_color(Color::new(r=51, g=122, b=204, a=191))
    .set_blend_mode(Source)
  let paints : Array[Paint] = [black_paint, translucent, source]
  let backgrounds : Array[Color] = [
    Color::white(),
    Color::new(r=40, g=90, b=130, a=180),
  ]
  for paint in paints {
    for background in backgrounds {
      let generic = clip_collapsed_render_sampled(
        paint,
        rounded,
        None,
        clip,
        None,
        background,
      )
      let (fast, calls) = clip_collapsed_render_sampled_counted(
        paint,
        rounded,
        None,
        clip,
        Some(rounded.radius),
        background,
      )
      assert_eq(calls[0], 0)
      clip_collapsed_assert_same_canvas(generic, fast)
    }
  }
  let (black_fast, _) = clip_collapsed_render_sampled_counted(
    black_paint,
    rounded,
    None,
    clip,
    Some(rounded.radius),
    Color::white(),
  )
  assert_eq(black_fast.get_pixmap().get_pixel(15, 8), Color::black())
}

///|
test "clip-collapsed precheck falls back one pixel outside each bound" {
  let rounded = SunRoundedRectSpan::new(10.0, 8.0, 30.0, 20.0, 5.0)
  let left_miss = Rect::new(x=14.0, y=8.0, width=11.0, height=12.0)
  let right_miss = Rect::new(x=15.0, y=8.0, width=11.0, height=12.0)
  let black_paint = Paint::new().set_color(Color::black())
  let translucent = Paint::new().set_color(
    Color::new(r=51, g=122, b=204, a=160),
  )
  let paints : Array[Paint] = [black_paint, translucent]
  let misses : Array[Rect] = [left_miss, right_miss]
  for clip in misses {
    let clip_left = clip.x
    let clip_right = clip.right()
    assert_true(
      !sun_clip_uniform_span_precheck(
        rounded.x0,
        rounded.y0,
        rounded.x1,
        rounded.y1,
        rounded.radius,
        clip_left,
        clip_right,
      ),
    )
    for paint in paints {
      let generic = clip_collapsed_render_sampled(
        paint,
        rounded,
        None,
        clip,
        None,
        Color::white(),
      )
      let (fast, calls) = clip_collapsed_render_sampled_counted(
        paint,
        rounded,
        None,
        clip,
        Some(rounded.radius),
        Color::white(),
      )
      assert_true(calls[0] > 0)
      clip_collapsed_assert_same_canvas(generic, fast)
    }
  }
  let generic_left = clip_collapsed_render_sampled(
    black_paint,
    rounded,
    None,
    left_miss,
    None,
    Color::white(),
  )
  let generic_right = clip_collapsed_render_sampled(
    black_paint,
    rounded,
    None,
    right_miss,
    None,
    Color::white(),
  )
  assert_true(generic_left.get_pixmap().get_pixel(14, 8) != Color::black())
  assert_true(generic_right.get_pixmap().get_pixel(25, 8) != Color::black())
}

///|
test "clip-collapsed precheck falls back for fractional y bounds" {
  let shapes : Array[SunRoundedRectSpan] = [
    SunRoundedRectSpan::new(10.0, 8.25, 30.0, 20.0, 5.0),
    SunRoundedRectSpan::new(10.0, 8.0, 30.0, 19.75, 5.0),
    SunRoundedRectSpan::new(10.0, 8.25, 30.0, 19.75, 5.0),
  ]
  let clip = Rect::new(x=15.0, y=8.0, width=10.0, height=12.0)
  let black_paint = Paint::new().set_color(Color::black())
  let translucent = Paint::new().set_color(
    Color::new(r=51, g=122, b=204, a=160),
  )
  let paints : Array[Paint] = [black_paint, translucent]
  for rounded in shapes {
    assert_true(
      !sun_clip_uniform_span_precheck(
        rounded.x0,
        rounded.y0,
        rounded.x1,
        rounded.y1,
        rounded.radius,
        15.0,
        25.0,
      ),
    )
    for paint in paints {
      let generic = clip_collapsed_render_sampled(
        paint,
        rounded,
        None,
        clip,
        None,
        Color::white(),
      )
      let (fast, calls) = clip_collapsed_render_sampled_counted(
        paint,
        rounded,
        None,
        clip,
        Some(rounded.radius),
        Color::white(),
      )
      assert_true(calls[0] > 0)
      clip_collapsed_assert_same_canvas(generic, fast)
    }
  }
  let top_fractional = clip_collapsed_render_sampled(
    black_paint,
    shapes[0],
    None,
    clip,
    None,
    Color::white(),
  )
  let bottom_fractional = clip_collapsed_render_sampled(
    black_paint,
    shapes[1],
    None,
    clip,
    None,
    Color::white(),
  )
  assert_true(top_fractional.get_pixmap().get_pixel(15, 8) != Color::black())
  assert_true(
    bottom_fractional.get_pixmap().get_pixel(15, 19) != Color::black(),
  )
}

///|
test "clip-collapsed precheck falls back when a hole is present" {
  let outer = SunRoundedRectSpan::new(10.0, 8.0, 30.0, 20.0, 5.0)
  let inner = SunRoundedRectSpan::new(14.0, 12.0, 26.0, 16.0, 2.0)
  let clip = Rect::new(x=15.0, y=8.0, width=10.0, height=12.0)
  assert_true(
    sun_clip_uniform_span_precheck(
      outer.x0,
      outer.y0,
      outer.x1,
      outer.y1,
      outer.radius,
      15.0,
      25.0,
    ),
  )
  let hole_span_at : (Double) -> (Double, Double) = fn(
    sample_y : Double,
  ) -> (Double, Double) {
    inner.span_at(sample_y)
  }
  let paint = Paint::new().set_color(Color::black())
  let generic = clip_collapsed_render_sampled(
    paint,
    outer,
    Some(hole_span_at),
    clip,
    None,
    Color::white(),
  )
  let (fast, calls) = clip_collapsed_render_sampled_counted(
    paint,
    outer,
    Some(hole_span_at),
    clip,
    Some(outer.radius),
    Color::white(),
  )
  assert_true(calls[0] > 0)
  clip_collapsed_assert_same_canvas(generic, fast)
  assert_eq(generic.get_pixmap().get_pixel(20, 13), Color::white())
  assert_eq(fast.get_pixmap().get_pixel(20, 13), Color::white())
}

///|
test "clip-collapsed precheck falls back for gradient paint" {
  let rounded = SunRoundedRectSpan::new(10.0, 8.0, 30.0, 20.0, 5.0)
  let clip = Rect::new(x=15.0, y=8.0, width=10.0, height=12.0)
  assert_true(
    sun_clip_uniform_span_precheck(
      rounded.x0,
      rounded.y0,
      rounded.x1,
      rounded.y1,
      rounded.radius,
      15.0,
      25.0,
    ),
  )
  let shader = PaintShader::linear_gradient(
    x0=10.0,
    y0=8.0,
    x1=30.0,
    y1=20.0,
    start_color=Color::red(),
    end_color=Color::blue(),
  )
  let paint = Paint::new().set_shader(shader)
  let generic = clip_collapsed_render_sampled(
    paint,
    rounded,
    None,
    clip,
    None,
    Color::white(),
  )
  let (fast, calls) = clip_collapsed_render_sampled_counted(
    paint,
    rounded,
    None,
    clip,
    Some(rounded.radius),
    Color::white(),
  )
  assert_true(calls[0] > 0)
  clip_collapsed_assert_same_canvas(generic, fast)
  assert_true(fast.get_pixmap().get_pixel(15, 8) != Color::white())
}

///|
test "clip-collapsed precheck uses the clamped effective radius" {
  let rounded = SunRoundedRectSpan::new(4.0, 4.0, 24.0, 10.0, 9.0)
  assert_eq(rounded.radius, 3.0)
  let clip = Rect::new(x=7.0, y=4.0, width=14.0, height=6.0)
  assert_true(
    sun_clip_uniform_span_precheck(
      rounded.x0,
      rounded.y0,
      rounded.x1,
      rounded.y1,
      rounded.radius,
      7.0,
      21.0,
    ),
  )
  assert_true(
    !sun_clip_uniform_span_precheck(
      rounded.x0,
      rounded.y0,
      rounded.x1,
      rounded.y1,
      9.0,
      7.0,
      21.0,
    ),
  )
  let paint = Paint::new().set_color(Color::black())
  let generic = clip_collapsed_render_sampled(
    paint,
    rounded,
    None,
    clip,
    None,
    Color::white(),
  )
  let (fast, calls) = clip_collapsed_render_sampled_counted(
    paint,
    rounded,
    None,
    clip,
    Some(rounded.radius),
    Color::white(),
  )
  assert_eq(calls[0], 0)
  clip_collapsed_assert_same_canvas(generic, fast)
  assert_eq(fast.get_pixmap().get_pixel(7, 4), Color::black())
}
