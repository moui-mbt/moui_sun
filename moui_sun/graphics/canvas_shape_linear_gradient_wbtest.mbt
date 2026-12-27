///|
fn gradient_destination_fixture(
  width : Int32,
  height : Int32,
  salt : Int32,
  opaque_destination : Bool,
) -> Pixmap {
  let pixmap = Pixmap::new(width, height)
  for y in 0..<height {
    for x in 0..<width {
      let index = (x * 11 + y * 17 + salt) % 103
      let alpha = if opaque_destination {
        255
      } else {
        match index % 7 {
          0 => 0
          1 => 1
          2 => 37
          3 => 128
          4 => 254
          5 => 255
          _ => (index * 19 + salt) % 256
        }
      }
      pixmap.set_pixel(
        x,
        y,
        Color::new(
          r=((index * 23 + salt * 3) % 256).to_byte(),
          g=((index * 29 + salt * 5) % 256).to_byte(),
          b=((index * 41 + salt * 7) % 256).to_byte(),
          a=alpha.to_byte(),
        ),
      )
    }
  }
  pixmap
}

///|
fn gradient_transparent_destination_fixture(
  width : Int32,
  height : Int32,
  salt : Int32,
) -> Pixmap {
  let pixmap = Pixmap::new(width, height)
  for y in 0..<height {
    for x in 0..<width {
      let index = (x * 11 + y * 17 + salt) % 103
      pixmap.set_pixel(
        x,
        y,
        Color::new(
          r=((index * 23 + salt * 3) % 256).to_byte(),
          g=((index * 29 + salt * 5) % 256).to_byte(),
          b=((index * 41 + salt * 7) % 256).to_byte(),
          a=0,
        ),
      )
    }
  }
  pixmap
}

///|
fn canvas_with_gradient_destination(destination : Pixmap) -> Canvas {
  let canvas = Canvas::new(destination.get_width(), destination.get_height())
  let pixmap = canvas.get_pixmap()
  for y in 0..<destination.get_height() {
    for x in 0..<destination.get_width() {
      pixmap.set_pixel(x, y, destination.get_pixel(x, y))
    }
  }
  canvas
}

///|
/// Literal pre-fast-path coverage row: per-pixel sampler, exact coverage byte
/// rounding, and the generic SourceOver or blend-mode pixel helper.
fn linear_gradient_coverage_row_reference(
  canvas : Canvas,
  paint : Paint,
  sampler : PaintSampler,
  y : Int32,
  left : Int32,
  cover : Array[Double],
  first : Int32,
  end : Int32,
) -> Unit {
  let pixmap = canvas.get_pixmap()
  let mut dirty_start = end
  let mut dirty_end = first
  let start = first.max(left)
  let stop = end.min(left + cover.length())
  for px in start..<stop {
    let index = px - left
    let coverage = cover[index].min(1.0)
    if coverage > 0.0 {
      let covered = (coverage * 255.0 + 0.5).to_int()
      if covered > 0 {
        let color = sampler.sample(px.to_double() + 0.5, y.to_double() + 0.5)
        let did_blend = if paint.blend_mode is SourceOver {
          blend_coverage_source_over_pixel(pixmap, px, y, color, covered, 255)
        } else {
          blend_coverage_pixel(
            pixmap,
            px,
            y,
            color,
            covered,
            255,
            paint.blend_mode,
          )
        }
        if did_blend {
          dirty_start = dirty_start.min(px)
          dirty_end = dirty_end.max(px + 1)
        }
      }
    }
  }
  if dirty_start < dirty_end {
    canvas.mark_dirty_bounds(dirty_start, y, dirty_end, y + 1)
  }
}

///|
fn assert_gradient_coverage_row_matches_reference(
  paint : Paint,
  destination : Pixmap,
  transform : Transform,
  y : Int32,
  left : Int32,
  cover : Array[Double],
  first : Int32,
  end : Int32,
) -> Unit raise {
  let fast = canvas_with_gradient_destination(destination)
  fast.set_transform(transform)
  fast.clear_dirty_region()
  let sampler = fast.paint_sampler(paint)
  fast.blend_coverage_row(paint, sampler, None, y, left, cover, first, end)

  let reference = canvas_with_gradient_destination(destination)
  reference.set_transform(transform)
  reference.clear_dirty_region()
  linear_gradient_coverage_row_reference(
    reference, paint, sampler, y, left, cover, first, end,
  )

  let actual_pixmap = fast.get_pixmap()
  let expected_pixmap = reference.get_pixmap()
  for py in 0..<actual_pixmap.get_height() {
    for px in 0..<actual_pixmap.get_width() {
      let actual = actual_pixmap.get_pixel(px, py)
      let expected = expected_pixmap.get_pixel(px, py)
      if actual != expected {
        fail(
          "pixel (\{px}, \{py}) differs: \{actual.to_repr()} != \{expected.to_repr()}",
        )
      }
    }
  }
  assert_eq(
    fast.get_dirty_region().bounds(),
    reference.get_dirty_region().bounds(),
  )
}

///|
test "linear-gradient coverage fast path matches per-pixel reference" {
  let nan = 0.0 / 0.0
  let infinity = 1.0 / 0.0
  let geometries : Array[(Double, Double, Double, Double)] = [
    (0.0, 0.0, 16.0, 0.0),
    (0.0, 0.0, 0.0, 8.0),
    (1.25, 1.5, 14.75, 6.25),
    (14.75, 6.25, 1.25, 1.5),
    (4.0, 4.0, 4.0, 4.0),
    (2.0, 3.0, 2.00001, 3.0),
    (-5.5, -2.25, 19.5, 15.75),
    (nan, 0.0, 4.0, 4.0),
    (0.0, 0.0, infinity, 0.0),
  ]
  let color_pairs : Array[(Color, Color)] = [
    (Color::new(r=255, g=0, b=0, a=255), Color::new(r=0, g=255, b=0, a=255)),
    (
      Color::new(r=248, g=64, b=17, a=255),
      Color::new(r=17, g=203, b=129, a=255),
    ),
    (Color::new(r=240, g=11, b=77, a=37), Color::new(r=18, g=205, b=129, a=173)),
    (Color::new(r=200, g=30, b=40, a=255), Color::new(r=10, g=220, b=250, a=0)),
    (Color::new(r=10, g=220, b=250, a=0), Color::new(r=200, g=30, b=40, a=255)),
    (Color::new(r=190, g=77, b=11, a=1), Color::new(r=23, g=149, b=231, a=254)),
    (Color::new(r=190, g=77, b=11, a=0), Color::new(r=23, g=149, b=231, a=0)),
  ]
  let profile_a : Array[Double] = [
    -0.25, 0.0, 0.001, 0.05, 0.25, 0.5, 0.999, 1.0, 1.25, 0.5019607843137255, 0.75,
    0.33,
  ]
  let profile_b : Array[Double] = [
    0.0, 0.0005, 0.0004, 0.0, 0.0001, 0.0, 0.0, 0.0, 0.0, 0.0, 0.001, 0.0,
  ]
  let profile_c : Array[Double] = [
    0.02, 0.18, 0.34, 0.5, 0.66, 0.82, 0.98, 1.0, 1.0, 0.64, 0.41, 0.09,
  ]
  let profile_d : Array[Double] = [
    -1.0, 0.0, 0.9999, 0.13, 0.47, 0.62, 1.0, 1.4, 0.5001, 0.0, 0.28, 0.93,
  ]
  let row_cases : Array[(Int32, Int32, Int32, Int32, Array[Double])] = [
    (0, 2, 0, 18, profile_a),
    (3, 4, 1, 10, profile_b),
    (5, 0, 0, 16, profile_c),
    (7, 4, 3, 18, profile_d),
  ]
  let destinations : Array[Pixmap] = [
    gradient_destination_fixture(16, 8, 41, true),
    gradient_destination_fixture(16, 8, 29, false),
    gradient_transparent_destination_fixture(16, 8, 67),
  ]
  let spreads : Array[PaintShaderSpread] = [Clamp, Repeat, Mirror, Decal]
  for geometry in geometries {
    let (x0, y0, x1, y1) = geometry
    for spread in spreads {
      for color_pair in color_pairs {
        let (start_color, end_color) = color_pair
        let paint = Paint::new().set_shader(
          PaintShader::linear_gradient(
            x0~,
            y0~,
            x1~,
            y1~,
            start_color~,
            end_color~,
            spread~,
          ),
        )
        for destination in destinations {
          for row_case in row_cases {
            let (y, left, first, end, cover) = row_case
            assert_gradient_coverage_row_matches_reference(
              paint,
              destination,
              Transform::identity(),
              y,
              left,
              cover,
              first,
              end,
            )
          }
        }
      }
    }
  }
}

///|
test "linear-gradient sampler eligibility limits the fast dispatch" {
  let linear_shader = PaintShader::linear_gradient(
    x0=0.0,
    y0=0.0,
    x1=12.0,
    y1=6.0,
    start_color=Color::red(),
    end_color=Color::blue(),
  )
  let linear = Paint::new().set_shader(linear_shader)
  let identity = Canvas::new(16, 8)
  let plain_sampler = identity.paint_sampler(linear)
  assert_true(plain_sampler.inverse is None)
  assert_true(plain_sampler.linear is Some(_))
  assert_true(plain_sampler.paint.get_blend_mode() is SourceOver)

  let transformed_canvas = Canvas::new(16, 8)
  transformed_canvas.set_transform(Transform::translate(tx=0.25, ty=-0.5))
  let transformed_sampler = transformed_canvas.paint_sampler(linear)
  assert_true(transformed_sampler.inverse is Some(_))
  assert_true(transformed_sampler.linear is Some(_))

  let filtered = Paint::new()
    .set_filter(PaintFilter::modulate(Color::new(r=128, g=255, b=255, a=255)))
    .set_shader(linear_shader)
  assert_true(identity.paint_sampler(filtered).linear is None)

  let opacity = Paint::new().set_opacity(0.63).set_shader(linear_shader)
  assert_true(identity.paint_sampler(opacity).linear is None)

  let radial = Paint::new().set_shader(
    PaintShader::radial_gradient(
      cx=8.0,
      cy=4.0,
      radius=6.0,
      start_color=Color::red(),
      end_color=Color::blue(),
    ),
  )
  assert_true(identity.paint_sampler(radial).linear is None)

  let stops = Paint::new().set_shader(
    PaintShader::linear_gradient_stops(x0=0.0, y0=0.0, x1=12.0, y1=6.0, stops=[
      PaintGradientStop::new(offset=0.0, color=Color::red()),
      PaintGradientStop::new(offset=0.5, color=Color::green()),
      PaintGradientStop::new(offset=1.0, color=Color::blue()),
    ]),
  )
  assert_true(identity.paint_sampler(stops).linear is None)

  let local_transformed = Paint::new().set_shader(
    linear_shader.transformed(Transform::scale(sx=2.0, sy=2.0)),
  )
  assert_true(identity.paint_sampler(local_transformed).linear is None)
}

///|
test "linear-gradient fallback paths stay bit-exact" {
  let destination = gradient_destination_fixture(16, 8, 53, false)
  let cover : Array[Double] = [
    0.0, 0.07, 0.26, 0.5, 0.74, 0.93, 1.0, 1.2, 0.41, 0.63, 0.12, 0.88,
  ]
  let linear_shader = PaintShader::linear_gradient(
    x0=1.5,
    y0=0.75,
    x1=13.25,
    y1=6.5,
    start_color=Color::new(r=230, g=41, b=17, a=73),
    end_color=Color::new(r=29, g=199, b=241, a=211),
  )
  let fallback_paints : Array[Paint] = [
    Paint::new()
    .set_filter(PaintFilter::modulate(Color::new(r=200, g=255, b=180, a=255)))
    .set_shader(linear_shader),
    Paint::new().set_opacity(0.37).set_shader(linear_shader),
    Paint::new().set_shader(
      PaintShader::radial_gradient(
        cx=7.0,
        cy=3.5,
        radius=6.25,
        start_color=Color::new(r=230, g=41, b=17, a=73),
        end_color=Color::new(r=29, g=199, b=241, a=211),
      ),
    ),
    Paint::new().set_shader(
      PaintShader::linear_gradient_stops(x0=1.5, y0=0.75, x1=13.25, y1=6.5, stops=[
        PaintGradientStop::new(
          offset=0.0,
          color=Color::new(r=230, g=41, b=17, a=73),
        ),
        PaintGradientStop::new(
          offset=0.5,
          color=Color::new(r=91, g=13, b=37, a=255),
        ),
        PaintGradientStop::new(
          offset=1.0,
          color=Color::new(r=29, g=199, b=241, a=211),
        ),
      ]),
    ),
    Paint::new().set_shader(
      linear_shader.transformed(Transform::scale(sx=2.0, sy=3.0)),
    ),
  ]
  for paint in fallback_paints {
    for
      transform in [
        Transform::identity(),
        Transform::translate(tx=1.5, ty=-0.75),
      ] {
      for row_case in [(1, 2, 0, 14, cover), (5, 4, 2, 12, cover)] {
        let (y, left, first, end, row_cover) = row_case
        assert_gradient_coverage_row_matches_reference(
          paint, destination, transform, y, left, row_cover, first, end,
        )
      }
    }
  }

  let modes : Array[BlendMode] = [Source, Multiply, Clear, Xor, Add]
  for mode in modes {
    let paint = Paint::new().set_shader(linear_shader).set_blend_mode(mode)
    assert_gradient_coverage_row_matches_reference(
      paint,
      destination,
      Transform::identity(),
      2,
      3,
      cover,
      1,
      14,
    )
  }
}

///|
/// The analytic straight-span row must produce byte-identical pixels and the
/// same dirty bounds as zeroing the cover row, accumulating the span at
/// weight 1.0, and blending the coverage row — for opaque, mixed-alpha, and
/// fully transparent destinations, integer and fractional span edges, and
/// spans narrower than one pixel.
fn assert_gradient_span_row_matches_coverage_row(
  paint : Paint,
  destination : Pixmap,
  y : Int32,
  left : Int32,
  right : Int32,
  span : (Double, Double),
  paint_index : Int32,
  destination_index : Int32,
) -> Unit raise {
  let first_px = left.max(span.0.floor().to_int())
  let end_px = right.min(span.1.floor().to_int() + 1)
  let fast = canvas_with_gradient_destination(destination)
  fast.set_transform(Transform::identity())
  fast.clear_dirty_region()
  let sampler = fast.paint_sampler(paint)
  match sampler.linear {
    Some(linear) =>
      fast.blend_linear_gradient_span_row(
        linear, y, left, right, span, first_px, end_px,
      )
    None => fail("expected a plain linear gradient sampler")
  }
  let reference = canvas_with_gradient_destination(destination)
  reference.set_transform(Transform::identity())
  reference.clear_dirty_region()
  let cover : Array[Double] = Array::make(right - left, 0.0)
  sun_zero_cover_range(cover, left, first_px, end_px)
  sun_accumulate_span_coverage(cover, left, span, 1.0)
  reference.blend_coverage_row(
    paint,
    sampler,
    None,
    y,
    left,
    cover,
    first_px,
    end_px,
  )
  let actual_pixmap = fast.get_pixmap()
  let expected_pixmap = reference.get_pixmap()
  for py in 0..<actual_pixmap.get_height() {
    for px in 0..<actual_pixmap.get_width() {
      let actual = actual_pixmap.get_pixel(px, py)
      let expected = expected_pixmap.get_pixel(px, py)
      if actual != expected {
        fail(
          "pixel (\{px}, \{py}) differs: \{actual.to_repr()} != \{expected.to_repr()} (y=\{y}, left=\{left}, right=\{right}, span=(\{span.0}, \{span.1}), first_px=\{first_px}, end_px=\{end_px})",
        )
      }
    }
  }
  let fast_bounds = fast.get_dirty_region().bounds()
  let reference_bounds = reference.get_dirty_region().bounds()
  if first_px >= end_px {
    // The span falls entirely outside the row window: neither path writes a
    // pixel. The coverage row's dirty bookkeeping would still spuriously
    // mark (end_px, y, first_px, y + 1) from its first/end initialisation,
    // so only require the analytic row to stay clean here.
    if fast_bounds != None {
      fail(
        "empty span window marked dirty (paint=\{paint_index}, dest=\{destination_index}, y=\{y}, left=\{left}, right=\{right}, span=(\{span.0}, \{span.1}), first_px=\{first_px}, end_px=\{end_px}): \{describe_bounds(fast_bounds)}",
      )
    }
  } else if fast_bounds != reference_bounds {
    fail(
      "dirty bounds differ (paint=\{paint_index}, dest=\{destination_index}, y=\{y}, left=\{left}, right=\{right}, span=(\{span.0}, \{span.1}), first_px=\{first_px}, end_px=\{end_px}): fast=\{describe_bounds(fast_bounds)} ref=\{describe_bounds(reference_bounds)}",
    )
  }
}

///|
fn describe_bounds(bounds : PixelRect?) -> String {
  match bounds {
    Some(rect) =>
      "Some(x=\{rect.x}, y=\{rect.y}, width=\{rect.width}, height=\{rect.height})"
    None => "None"
  }
}

///|
test "linear-gradient straight span row matches coverage row" {
  let spans : Array[(Double, Double)] = [
    (0.0, 16.0),
    (1.25, 14.75),
    (0.5, 6.5),
    (2.0, 2.9),
    (3.0, 3.0 + 0.25),
    (0.2, 15.8),
    (4.0, 8.0),
    (15.5, 16.0),
    (0.0, 0.4),
  ]
  let paints : Array[Paint] = [
    Paint::new().set_shader(
      PaintShader::linear_gradient(
        x0=0.0,
        y0=0.0,
        x1=16.0,
        y1=8.0,
        start_color=Color::new(r=248, g=64, b=17, a=255),
        end_color=Color::new(r=17, g=203, b=129, a=255),
      ),
    ),
    Paint::new().set_shader(
      PaintShader::linear_gradient(
        x0=2.0,
        y0=1.0,
        x1=14.0,
        y1=7.0,
        start_color=Color::new(r=240, g=11, b=77, a=37),
        end_color=Color::new(r=18, g=205, b=129, a=173),
      ),
    ),
    Paint::new().set_shader(
      PaintShader::linear_gradient(
        x0=14.0,
        y0=7.0,
        x1=2.0,
        y1=1.0,
        start_color=Color::new(r=200, g=30, b=40, a=255),
        end_color=Color::new(r=10, g=220, b=250, a=0),
      ),
    ),
    Paint::new().set_shader(
      PaintShader::linear_gradient(
        x0=0.0,
        y0=0.0,
        x1=16.0,
        y1=0.0,
        start_color=Color::new(r=255, g=0, b=0, a=255),
        end_color=Color::new(r=0, g=255, b=0, a=255),
        spread=Repeat,
      ),
    ),
  ]
  let destinations : Array[Pixmap] = [
    gradient_destination_fixture(16, 8, 41, true),
    gradient_destination_fixture(16, 8, 29, false),
    gradient_transparent_destination_fixture(16, 8, 67),
  ]
  let mut paint_index = 0
  for paint in paints {
    let mut destination_index = 0
    for destination in destinations {
      for span in spans {
        assert_gradient_span_row_matches_coverage_row(
          paint, destination, 3, 0, 16, span, paint_index, destination_index,
        )
        assert_gradient_span_row_matches_coverage_row(
          paint, destination, 0, 2, 14, span, paint_index, destination_index,
        )
      }
      destination_index = destination_index + 1
    }
    paint_index = paint_index + 1
  }
}
