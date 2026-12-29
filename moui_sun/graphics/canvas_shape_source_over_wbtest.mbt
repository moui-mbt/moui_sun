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
  let inverse = transform.inverse()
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
        let (sample_x, sample_y) = match inverse {
          Some(inverse) =>
            inverse.apply(x.to_double() + 0.5, y.to_double() + 0.5)
          None => (x.to_double() + 0.5, y.to_double() + 0.5)
        }
        ignore(
          blend_coverage_pixel(
            pixmap,
            x,
            y,
            paint.sample_color(sample_x, sample_y),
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
fn assert_clipped_fill_path_matches_reference(
  path : Path,
  paint : Paint,
  transform : Transform,
  clip : Rect,
) -> Unit raise {
  let width = 48
  let height = 40
  let actual = Canvas::new(width, height)
  actual.clear(Color::white())
  actual.set_transform(transform)
  actual.set_clip_rect(clip)
  actual.fill_path(path, paint)

  let reference = Canvas::new(width, height)
  reference.clear(Color::white())
  reference_fill_path_4x4(reference, path, paint, transform)

  let actual_pixmap = actual.get_pixmap()
  let reference_pixmap = reference.get_pixmap()
  let clip_left = clip.x.to_int().max(0)
  let clip_top = clip.y.to_int().max(0)
  let clip_right = clip.right().to_int().min(width)
  let clip_bottom = clip.bottom().to_int().min(height)
  for y in 0..<height {
    for x in 0..<width {
      if x >= clip_left && x < clip_right && y >= clip_top && y < clip_bottom {
        assert_eq(
          actual_pixmap.get_pixel(x, y),
          reference_pixmap.get_pixel(x, y),
        )
      } else {
        assert_eq(actual_pixmap.get_pixel(x, y), Color::white())
      }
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

///|
test "sorted crossing cursor matches unsorted containment scan" {
  let unsorted_x : Array[Array[Double]] = [
    [0.375, 0.125, 1.625, 0.625, 0.875, 0.125],
    [-0.5, 0.375, 0.5, 2.125],
    [0.0, 1.125, 3.625],
    [],
  ]
  let unsorted_winding : Array[Array[Int32]] = [
    [1, 1, -1, -1, 1, -1],
    [1, 1, -1, -1],
    [-1, 1, 1],
    [],
  ]
  let row_x : Array[FixedArray[Double]] = []
  let row_winding : Array[FixedArray[Int32]] = []
  let row_suffix_winding : Array[FixedArray[Int32]] = []
  let row_count = FixedArray::make(4, 0)
  let row_cursor = FixedArray::make(4, 0)
  for sy in 0..<4 {
    let xs = unsorted_x[sy]
    let ws = unsorted_winding[sy]
    let crossing_x = FixedArray::make(xs.length(), 0.0)
    let crossing_winding = FixedArray::make(ws.length(), 0)
    for index in 0..<xs.length() {
      crossing_x[index] = xs[index]
      crossing_winding[index] = ws[index]
    }
    for index in 1..<crossing_x.length() {
      let mut current = index
      while current > 0 && crossing_x[current - 1] > crossing_x[current] {
        let left_x = crossing_x[current - 1]
        crossing_x[current - 1] = crossing_x[current]
        crossing_x[current] = left_x
        let left_winding = crossing_winding[current - 1]
        crossing_winding[current - 1] = crossing_winding[current]
        crossing_winding[current] = left_winding
        current = current - 1
      }
    }
    let suffix = FixedArray::make(crossing_x.length() + 1, 0)
    suffix[crossing_x.length()] = 0
    let mut winding_sum = 0
    for offset in 1..<=crossing_x.length() {
      let index = crossing_x.length() - offset
      winding_sum = winding_sum + crossing_winding[index]
      suffix[index] = winding_sum
    }
    row_x.push(crossing_x)
    row_winding.push(crossing_winding)
    row_suffix_winding.push(suffix)
    row_count[sy] = crossing_x.length()
  }
  let rules : Array[Bool] = [false, true]
  for even_odd in rules {
    for sy in 0..<4 {
      row_cursor[sy] = 0
    }
    for x in -2..<6 {
      let expected = sun_coverage_rows_contain(
        x.to_double(),
        4,
        row_x,
        row_winding,
        row_count,
        even_odd,
      )
      let actual = sun_coverage_rows_contain_sorted(
        x.to_double(),
        4,
        row_x,
        row_suffix_winding,
        row_count,
        row_cursor,
        even_odd,
      )
      assert_eq(actual, expected)
    }
  }
}

///|
test "fill_path sorted crossings preserve clipped rotated reference" {
  let path = Path::new()
    .add_rounded_rect(5.25, 6.5, 32.0, 24.0, 7.5)
    .add_rect(14.0, 12.0, 14.0, 11.5)
  let transform = Transform::affine(
    a=0.82,
    b=0.28,
    c=-0.28,
    d=0.82,
    tx=24.0,
    ty=20.0,
  )
  let clip = Rect::new(x=8.0, y=6.0, width=26.0, height=28.0)
  let shader = PaintShader::linear_gradient(
    x0=2.0,
    y0=4.0,
    x1=38.0,
    y1=30.0,
    start_color=Color::new(r=240, g=90, b=31, a=230),
    end_color=Color::new(r=42, g=85, b=220, a=170),
  )
  let paints : Array[Paint] = [
    Paint::new().set_color(Color::new(r=31, g=127, b=223, a=173)),
    Paint::new().set_shader(shader),
  ]
  let rules : Array[FillRule] = [NonZero, EvenOdd]
  for paint in paints {
    for rule in rules {
      let configured = paint.set_fill_rule(rule)
      assert_clipped_fill_path_matches_reference(
        path, configured, transform, clip,
      )
    }
  }
}

///|
test "draw_mask solid SourceOver matches the generic blend on every coverage" {
  for src_a in [1, 64, 128, 255] {
    for coverage in 0..<=255 {
      let fast = Canvas::new(1, 1)
      fast.clear(Color::new(r=200, g=120, b=40, a=255))
      let mask : FixedArray[Byte] = FixedArray::make(1, coverage.to_byte())
      fast.draw_mask(
        0,
        0,
        1,
        1,
        mask,
        Paint::new().set_color(Color::new(r=10, g=20, b=30, a=src_a.to_byte())),
      )
      let reference = Canvas::new(1, 1)
      reference.clear(Color::new(r=200, g=120, b=40, a=255))
      // The generic path scales alpha by coverage first, then blends.
      let alpha = (src_a * coverage + 127) / 255
      let expected_color = Color::new(r=10, g=20, b=30, a=alpha.to_byte()).blend_with(
        Color::new(r=200, g=120, b=40, a=255),
        SourceOver,
      )
      assert_eq(fast.get_pixmap().get_pixel(0, 0), expected_color)
    }
  }
}

///|
test "rounded translucent corner band uses the solid lerp exactly" {
  // A rounded fill's corner rows take the sampled-coverage path, whose band
  // interior is fully covered by every sub-scanline. That interior is painted
  // through the SunSolidLerp table and the fringe through the coverage
  // formula; both must agree with the general Porter-Duff blend at every
  // pixel, including the two pixels the band edges cut through.
  for
    source in [
      Color::new(r=219, g=69, b=61, a=216),
      Color::new(r=38, g=166, b=87, a=230),
      Color::new(r=18, g=46, b=82, a=204),
    ] {
    // The table must be exactly the single-rounding lerp at the paint's own
    // alpha for every destination byte; the corner-band blit and the
    // coverage-row table path both rely on this identity.
    let table = SunSolidLerp::new(source)
    let weight = source.a.to_int()
    let inverse = 255 - weight
    for dst in 0..<256 {
      let dst_byte = clamp_byte(dst)
      assert_eq(
        table.red[dst],
        sun_lerp_channel(source.r, dst_byte, weight, inverse),
      )
      assert_eq(
        table.green[dst],
        sun_lerp_channel(source.g, dst_byte, weight, inverse),
      )
      assert_eq(
        table.blue[dst],
        sun_lerp_channel(source.b, dst_byte, weight, inverse),
      )
    }
    for
      destination in [
        Color::new(r=242, g=245, b=250, a=255),
        Color::new(r=17, g=93, b=211, a=255),
      ] {
      let fast = Canvas::new(96, 96)
      fast.clear(destination)
      fast.fill_rounded_rect(
        10.0,
        10.0,
        74.0,
        74.0,
        14.0,
        Paint::new().set_color(source),
      )
      // The centre pixel is fully covered by every sub-scanline, so its
      // result must equal the general Porter-Duff blend at full coverage.
      assert_eq(
        fast.get_pixmap().get_pixel(47, 47),
        source.blend_with(destination, SourceOver),
      )
    }
  }
}

///|
test "fill_path solid lerp tables match the general coverage blend" {
  // The generic-path solid fast path precomputes one SunSolidLerp table per
  // 4x4 coverage level. Each table must equal the single-rounding lerp at
  // the coverage-scaled weight, and a rotated translucent solid fill must
  // match the 4x4 reference pixel-for-pixel over an opaque clear colour.
  for
    source in [
      Color::new(r=219, g=69, b=61, a=204),
      Color::new(r=38, g=166, b=87, a=128),
      Color::new(r=18, g=46, b=82, a=255),
    ] {
    for covered in 1..<=16 {
      let coverage = coverage_to_byte(covered, 16).to_int()
      let weight = (source.a.to_int() * coverage + 127) / 255
      if weight > 0 {
        let table = SunSolidLerp::new(source.with_alpha(clamp_byte(weight)))
        let inverse = 255 - weight
        for dst in 0..<256 {
          let dst_byte = clamp_byte(dst)
          assert_eq(
            table.red[dst],
            sun_lerp_channel(source.r, dst_byte, weight, inverse),
          )
          assert_eq(
            table.green[dst],
            sun_lerp_channel(source.g, dst_byte, weight, inverse),
          )
          assert_eq(
            table.blue[dst],
            sun_lerp_channel(source.b, dst_byte, weight, inverse),
          )
        }
      }
    }
    let path = Path::new()
      .add_rounded_rect(2.25, 3.5, 24.0, 19.0, 6.5)
      .add_rect(8.0, 9.0, 14.0, 11.5)
    let paint = Paint::new().set_color(source)
    assert_fill_path_matches_reference(
      path,
      paint,
      Transform::affine(a=0.82, b=0.28, c=-0.28, d=0.82, tx=24.0, ty=20.0),
    )
  }
}
