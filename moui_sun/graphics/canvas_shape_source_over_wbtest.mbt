///|
fn assert_source_over_coverage_matches_general_path(
  destination : Color,
  source : Color,
  covered : Int32,
  sample_count : Int32,
) -> Unit raise {
  let fast = Pixmap::new(3, 3)
  fast.set_pixel(1, 1, destination)
  let reference = Pixmap::new(3, 3)
  reference.set_pixel(1, 1, destination)
  let fast_wrote = blend_coverage_source_over_pixel(
    fast, 1, 1, source, covered, sample_count,
  )
  let reference_wrote = blend_coverage_pixel(
    reference,
    1,
    1,
    source,
    covered,
    sample_count,
    SourceOver,
  )
  assert_eq(fast_wrote, reference_wrote)
  assert_eq(fast.get_pixel(1, 1), reference.get_pixel(1, 1))
}

///|
test "SourceOver coverage fast path matches the general blend path" {
  let destinations : Array[Color] = [
    Color::new(r=255, g=255, b=255, a=255),
    Color::new(r=17, g=93, b=211, a=255),
    Color::new(r=17, g=93, b=211, a=0),
    Color::new(r=17, g=93, b=211, a=128),
  ]
  let sources : Array[Color] = [
    Color::new(r=0, g=0, b=0, a=0),
    Color::new(r=240, g=11, b=77, a=255),
    Color::new(r=240, g=11, b=77, a=1),
    Color::new(r=240, g=11, b=77, a=128),
    Color::new(r=240, g=11, b=77, a=254),
  ]
  let sample_counts : Array[Int32] = [16, 255]
  for destination in destinations {
    for source in sources {
      for sample_count in sample_counts {
        for covered in 0..<=sample_count {
          assert_source_over_coverage_matches_general_path(
            destination, source, covered, sample_count,
          )
        }
      }
    }
  }
}

///|
fn assert_linear_sampler_matches_paint(
  canvas : Canvas,
  paint : Paint,
) -> Unit raise {
  let sampler = canvas.paint_sampler(paint)
  let inverse = canvas.transform.inverse()
  for y in 0..<12 {
    for x in 0..<12 {
      let device_x = x.to_double() * 3.25 - 7.0
      let device_y = y.to_double() * 2.75 - 5.0
      let (user_x, user_y) = match inverse {
        Some(transform) => transform.apply(device_x, device_y)
        None => (device_x, device_y)
      }
      assert_eq(
        sampler.sample(device_x, device_y),
        paint.sample_color(user_x, user_y),
      )
    }
  }
}

///|
test "linear-gradient sampler hoist matches Paint::sample_color" {
  let spreads : Array[PaintShaderSpread] = [Clamp, Repeat, Mirror, Decal]
  for spread in spreads {
    let shader = PaintShader::linear_gradient(
      x0=-9.0,
      y0=4.0,
      x1=23.0,
      y1=41.0,
      start_color=Color::red(),
      end_color=Color::blue(),
      spread~,
    )
    let paint = Paint::new().set_shader(shader)
    let identity = Canvas::new(12, 12)
    assert_linear_sampler_matches_paint(identity, paint)

    let transformed = Canvas::new(12, 12)
    transformed.set_transform(
      Transform::affine(a=0.82, b=0.28, c=-0.28, d=0.82, tx=13.0, ty=-4.0),
    )
    assert_linear_sampler_matches_paint(transformed, paint)
  }
}

///|
fn reference_fill_path_4x4(
  canvas : Canvas,
  path : Path,
  paint : Paint,
  transform : Transform,
) -> Unit {
  let edges = path_to_edges(path, transform)
  let pixmap = canvas.get_pixmap()
  let sample_count = 4
  let sample_count_sq = sample_count * sample_count
  let sample_count_double = sample_count.to_double()
  for y in 0..<pixmap.height {
    for x in 0..<pixmap.width {
      let mut covered = 0
      for sy in 0..<sample_count {
        for sx in 0..<sample_count {
          let sample_x = x.to_double() +
            (sx.to_double() + 0.5) / sample_count_double
          let sample_y = y.to_double() +
            (sy.to_double() + 0.5) / sample_count_double
          if is_point_in_edges(sample_x, sample_y, edges, paint.fill_rule) {
            covered = covered + 1
          }
        }
      }
      if covered > 0 {
        ignore(
          blend_coverage_pixel(
            pixmap,
            x,
            y,
            paint.sample_color(x.to_double() + 0.5, y.to_double() + 0.5),
            covered,
            sample_count_sq,
            paint.blend_mode,
          ),
        )
      }
    }
  }
}

///|
fn assert_fill_path_matches_reference(
  path : Path,
  paint : Paint,
  transform : Transform,
) -> Unit raise {
  let actual = Canvas::new(30, 30)
  actual.clear(Color::white())
  actual.set_transform(transform)
  actual.fill_path(path, paint)

  let reference = Canvas::new(30, 30)
  reference.clear(Color::white())
  reference_fill_path_4x4(reference, path, paint, transform)

  let actual_pixmap = actual.get_pixmap()
  let reference_pixmap = reference.get_pixmap()
  for y in 0..<actual_pixmap.height {
    for x in 0..<actual_pixmap.width {
      assert_eq(actual_pixmap.get_pixel(x, y), reference_pixmap.get_pixel(x, y))
    }
  }
}

///|
test "fill_path scanline coverage preserves the 4x4 sample result" {
  let path = Path::new()
    .add_rounded_rect(1.25, 2.25, 22.5, 17.75, 5.5)
    .add_rect(10.25, 7.0, 12.5, 14.25)
  let rules : Array[FillRule] = [NonZero, EvenOdd]
  for rule in rules {
    let paint = Paint::new()
      .set_color(Color::new(r=31, g=127, b=223, a=173))
      .set_fill_rule(rule)
    assert_fill_path_matches_reference(path, paint, Transform::identity())
    assert_fill_path_matches_reference(
      path,
      paint,
      Transform::affine(a=0.91, b=0.17, c=-0.17, d=0.91, tx=15.0, ty=12.0),
    )
  }
}
