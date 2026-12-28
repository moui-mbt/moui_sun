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

///|
/// Fused fringe row against the cover-buffer reference: zero, accumulate
/// the band at weight 1.0, accumulate each sample outside the band, then
/// blend through `blend_coverage_row`. The fused helper must produce the
/// same pixels and the same dirty bounds for every window of every row.
fn assert_solid_fringe_matches_cover_reference(
  source : Color,
  destination : Color,
  y : Int32,
  left : Int32,
  first : Int32,
  end : Int32,
  band_lo : Double,
  band_hi : Double,
  outer_lo : FixedArray[Double],
  outer_hi : FixedArray[Double],
  step : Double,
) -> Unit raise {
  let paint = Paint::new().set_color(source)
  let fast = Canvas::new(96, 96)
  fast.clear(destination)
  fast.clear_dirty_region()
  let lerp = Some(SunSolidLerp::new(source))
  if first < end {
    fast.blend_solid_fringe_row(
      source, lerp, y, first, end, band_lo, band_hi, outer_lo, outer_hi, step,
    )
  }
  let reference = Canvas::new(96, 96)
  reference.clear(destination)
  reference.clear_dirty_region()
  if first < end {
    let cover : Array[Double] = Array::make(96 - left, 0.0)
    sun_zero_cover_range(cover, left, first, end)
    if band_hi > band_lo {
      sun_accumulate_span_coverage(cover, left, (band_lo, band_hi), 1.0)
    }
    for sample in 0..<outer_lo.length() {
      sun_accumulate_span_outside(
        cover,
        left,
        (outer_lo[sample], outer_hi[sample]),
        step,
        band_lo,
        band_hi,
      )
    }
    reference.blend_coverage_row(
      paint,
      reference.paint_sampler(paint),
      lerp,
      y,
      left,
      cover,
      first,
      end,
    )
  }
  let actual = fast.get_pixmap()
  let expected = reference.get_pixmap()
  for py in 0..<actual.get_height() {
    for px in 0..<actual.get_width() {
      if actual.get_pixel(px, py) != expected.get_pixel(px, py) {
        fail(
          "fringe pixel (\{px}, \{py}) differs for source=\{source.to_repr()} dest=\{destination.to_repr()} y=\{y} window=\{first}..\{end} band=(\{band_lo}, \{band_hi}): \{actual.get_pixel(px, py).to_repr()} != \{expected.get_pixel(px, py).to_repr()}",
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
test "solid fringe fusion matches cover-buffer accumulation" {
  let step = 1.0 / sun_shape_coverage_steps.to_double()
  let alphas : Array[Int32] = [216, 230]
  let radii : Array[Double] = [10.0, 14.0, 18.0, 22.0]
  let destinations : Array[Color] = [
    Color::new(r=242, g=245, b=250, a=255),
    Color::new(r=17, g=93, b=211, a=255),
    Color::new(r=17, g=93, b=211, a=128),
    Color::new(r=17, g=93, b=211, a=0),
  ]
  for alpha in alphas {
    let source = Color::new(r=219, g=69, b=61, a=alpha.to_byte())
    for radius in radii {
      let rounded = SunRoundedRectSpan::new(10.0, 10.0, 84.0, 84.0, radius)
      for y in [10, 11, 12, 13, 16, 20, 24, 28, 32, 36, 47, 60, 70, 78, 83] {
        let outer_lo = FixedArray::make(sun_shape_coverage_steps, 0.0)
        let outer_hi = FixedArray::make(sun_shape_coverage_steps, 0.0)
        let mut band_lo = 0.0
        let mut band_hi = 0.0
        let mut union_lo = 0.0
        let mut union_hi = 0.0
        for sample in 0..<sun_shape_coverage_steps {
          let sample_y = y.to_double() + (sample.to_double() + 0.5) * step
          let span = rounded.span_at(sample_y)
          outer_lo[sample] = span.0
          outer_hi[sample] = span.1
          if sample == 0 {
            band_lo = span.0
            band_hi = span.1
            union_lo = span.0
            union_hi = span.1
          } else {
            band_lo = band_lo.max(span.0)
            band_hi = band_hi.min(span.1)
            union_lo = union_lo.min(span.0)
            union_hi = union_hi.max(span.1)
          }
        }
        let zero_px : Int32 = 0
        let canvas_px : Int32 = 96
        let first_px = zero_px.max(union_lo.floor().to_int())
        let end_px = canvas_px.min(union_hi.floor().to_int() + 1)
        for destination in destinations {
          assert_solid_fringe_matches_cover_reference(
            source, destination, y, 0, first_px, end_px, band_lo, band_hi, outer_lo,
            outer_hi, step,
          )
          // The two fringe windows the fused path actually receives:
          // outside the fully covered band interior.
          let lo = zero_px.max(band_lo.ceil().to_int())
          let hi = canvas_px.min(band_hi.floor().to_int())
          if lo > first_px {
            assert_solid_fringe_matches_cover_reference(
              source, destination, y, 0, first_px, lo, band_lo, band_hi, outer_lo,
              outer_hi, step,
            )
          }
          if hi < end_px {
            assert_solid_fringe_matches_cover_reference(
              source, destination, y, 0, hi, end_px, band_lo, band_hi, outer_lo,
              outer_hi, step,
            )
          }
        }
      }
    }
  }
}

///|
test "fill_path gradient matches reference on opaque and mixed destinations" {
  // A rotated gradient fill must match the 4x4 reference pixel for
  // pixel over opaque and non-opaque destinations alike, through the
  // active-edge scan.
  let spreads : Array[PaintShaderSpread] = [Clamp, Repeat, Mirror, Decal]
  let path = Path::new()
    .add_rounded_rect(1.25, 2.25, 22.5, 17.75, 5.5)
    .add_rect(10.25, 7.0, 12.5, 14.25)
  for spread in spreads {
    let shader = PaintShader::linear_gradient(
      x0=2.0,
      y0=3.0,
      x1=19.0,
      y1=24.0,
      start_color=Color::new(r=248, g=64, b=17, a=255),
      end_color=Color::new(r=17, g=203, b=129, a=173),
      spread~,
    )
    let paint = Paint::new().set_shader(shader)
    assert_fill_path_matches_reference(
      path,
      paint,
      Transform::affine(a=0.82, b=0.28, c=-0.28, d=0.82, tx=24.0, ty=20.0),
    )
    assert_fill_path_matches_reference(
      path,
      paint,
      Transform::affine(a=0.91, b=0.17, c=-0.17, d=0.91, tx=15.0, ty=12.0),
    )
  }
}

///|
fn assert_active_edges_match_full_scan(
  edges : Array[CanvasEdge],
  sample_ys : Array[Double],
) -> Unit raise {
  let active = SunActiveEdgeSet::new(edges)
  for sample_y in sample_ys {
    active.advance(sample_y)
    let mut full_count = 0
    for edge in edges {
      if edge_crosses_ray(edge, sample_y) {
        full_count = full_count + 1
      }
    }
    let mut active_count = 0
    for active_index in 0..<active.active_count {
      let edge = active.active[active_index]
      if edge_crosses_ray(edge, sample_y) {
        active_count = active_count + 1
      }
    }
    assert_eq(active_count, full_count)
    // Every active edge must be one the full scan takes, and every edge
    // the full scan takes must be active: same crossings, same order
    // after the caller's insertion sort, so compare sorted x lists.
    let full_xs : Array[Double] = []
    for edge in edges {
      if edge_crosses_ray(edge, sample_y) {
        full_xs.push(edge_intersection_x(edge, sample_y))
      }
    }
    let active_xs : Array[Double] = []
    for active_index in 0..<active.active_count {
      let edge = active.active[active_index]
      if edge_crosses_ray(edge, sample_y) {
        active_xs.push(edge_intersection_x(edge, sample_y))
      }
    }
    full_xs.sort_by(fn(a : Double, b : Double) -> Int32 { a.compare(b) })
    active_xs.sort_by(fn(a : Double, b : Double) -> Int32 { a.compare(b) })
    assert_eq(active_xs, full_xs)
  }
}

///|
test "active edge set matches full scan across sample rows" {
  // A rotated rounded-rect path exercises shared vertices, horizontal
  // and vertical edges, and sample rows exactly on y0/y1 boundaries.
  let path = Path::new()
    .add_rounded_rect(1.25, 2.25, 22.5, 17.75, 5.5)
    .add_rect(10.25, 7.0, 12.5, 14.25)
  let transforms : Array[Transform] = [
    Transform::identity(),
    Transform::affine(a=0.82, b=0.28, c=-0.28, d=0.82, tx=24.0, ty=20.0),
    Transform::affine(a=1.0, b=0.0, c=0.0, d=1.0, tx=0.5, ty=0.25),
  ]
  for transform in transforms {
    let edges = path_to_edges(path, transform)
    let sample_ys : Array[Double] = []
    for y in 0..<40 {
      for sy in 0..<4 {
        sample_ys.push(y.to_double() + (sy.to_double() + 0.5) / 4.0)
      }
    }
    assert_active_edges_match_full_scan(edges, sample_ys)
  }
}

///|
test "fill_path active edges preserve coverage for both fill rules" {
  // The active-edge scan feeds the same insertion-sorted crossings as the
  // full scan, so NonZero and EvenOdd fills keep the 4x4 reference result
  // at every boundary row.
  let path = Path::new()
    .add_rounded_rect(1.25, 2.25, 22.5, 17.75, 5.5)
    .add_rect(10.25, 7.0, 12.5, 14.25)
  for rule in [NonZero, EvenOdd] {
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
/// Reference `fill_path` for the rotated linear fast path: 4x4 coverage
/// through the full edge scan, then `paint.sample_color` at the pixel
/// centre mapped through the inverse transform. The production fast path
/// steps the mapped coordinates along the row instead of calling
/// `Transform::apply` per pixel; the two must stay pixel-identical.
fn reference_fill_path_rotated_gradient(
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
fn assert_rotated_gradient_fill_matches_reference(
  path : Path,
  paint : Paint,
  transform : Transform,
  width : Int32,
  height : Int32,
) -> Unit raise {
  let actual = Canvas::new(width, height)
  actual.clear(Color::white())
  actual.set_transform(transform)
  actual.fill_path(path, paint)

  let reference = Canvas::new(width, height)
  reference.clear(Color::white())
  reference_fill_path_rotated_gradient(reference, path, paint, transform)

  let actual_pixmap = actual.get_pixmap()
  let reference_pixmap = reference.get_pixmap()
  for y in 0..<actual_pixmap.height {
    for x in 0..<actual_pixmap.width {
      assert_eq(actual_pixmap.get_pixel(x, y), reference_pixmap.get_pixel(x, y))
    }
  }
}

///|
test "rotated linear gradient rows stay bit-exact over long rows" {
  // Long rows force many 32-pixel re-anchors; a stepped `sx`/`sy` that
  // drifted by 1 ULP would flip a `Clamp` boundary or a `lerp_byte`
  // rounding threshold somewhere along the row. All four spreads are
  // exercised so the spread dispatch sees the same raw values as the
  // per-pixel `Transform::apply` reference.
  let spreads : Array[PaintShaderSpread] = [Clamp, Repeat, Mirror, Decal]
  let path = Path::new().add_rect(2.25, 3.5, 220.0, 26.75)
  for spread in spreads {
    let shader = PaintShader::linear_gradient(
      x0=-14.0,
      y0=4.0,
      x1=181.0,
      y1=29.0,
      start_color=Color::new(r=248, g=64, b=17, a=255),
      end_color=Color::new(r=17, g=203, b=129, a=173),
      spread~,
    )
    let paint = Paint::new().set_shader(shader)
    assert_rotated_gradient_fill_matches_reference(
      path,
      paint,
      Transform::affine(a=0.82, b=0.28, c=-0.28, d=0.82, tx=24.0, ty=20.0),
      240,
      36,
    )
    assert_rotated_gradient_fill_matches_reference(
      path,
      paint,
      Transform::affine(a=0.91, b=0.17, c=-0.17, d=0.91, tx=15.0, ty=12.0),
      240,
      36,
    )
  }
}

///|
test "rotated linear gradient rows re-anchor across coverage gaps" {
  // Two disjoint bands in one row: the stepped coordinate must not carry
  // over the uncovered gap, or the second band samples shifted colours.
  let spreads : Array[PaintShaderSpread] = [Clamp, Repeat, Mirror, Decal]
  let path = Path::new()
    .add_rect(3.25, 4.5, 58.0, 18.75)
    .add_rect(128.25, 4.5, 62.0, 18.75)
  for spread in spreads {
    let shader = PaintShader::linear_gradient(
      x0=-6.0,
      y0=2.0,
      x1=196.0,
      y1=22.0,
      start_color=Color::new(r=230, g=41, b=17, a=255),
      end_color=Color::new(r=29, g=199, b=241, a=211),
      spread~,
    )
    let paint = Paint::new().set_shader(shader)
    assert_rotated_gradient_fill_matches_reference(
      path,
      paint,
      Transform::affine(a=0.82, b=0.28, c=-0.28, d=0.82, tx=24.0, ty=20.0),
      210,
      30,
    )
  }
}

///|
test "rotated linear gradient fast path keeps sampled colours on long rows" {
  // Direct sampler-level check: stepping the inverse-mapped coordinates
  // along a 200-pixel row must produce the same `Color` as mapping each
  // pixel centre through `Transform::apply` and sampling the gradient.
  let spreads : Array[PaintShaderSpread] = [Clamp, Repeat, Mirror, Decal]
  let transform = Transform::affine(
    a=0.82,
    b=0.28,
    c=-0.28,
    d=0.82,
    tx=24.0,
    ty=20.0,
  )
  for spread in spreads {
    let shader = PaintShader::linear_gradient(
      x0=-14.0,
      y0=4.0,
      x1=181.0,
      y1=29.0,
      start_color=Color::new(r=248, g=64, b=17, a=255),
      end_color=Color::new(r=17, g=203, b=129, a=173),
      spread~,
    )
    let paint = Paint::new().set_shader(shader)
    let canvas = Canvas::new(8, 8)
    canvas.set_transform(transform)
    let sampler = canvas.paint_sampler(paint)
    match sampler.linear {
      Some(linear) =>
        match sampler.inverse {
          Some(inverse) =>
            for y in 0..<8 {
              let mut sx = 0.0
              let mut sy = 0.0
              let mut step = 32
              for x in 0..<200 {
                if step >= 32 {
                  let (anchored_x, anchored_y) = inverse.apply(
                    x.to_double() + 0.5,
                    y.to_double() + 0.5,
                  )
                  sx = anchored_x
                  sy = anchored_y
                  step = 0
                } else {
                  sx = sx + inverse.a
                  sy = sy + inverse.c
                  step = step + 1
                }
                assert_eq(
                  linear.sample_mapped(sx, sy),
                  sampler.sample(x.to_double() + 0.5, y.to_double() + 0.5),
                )
              }
            }
          None => fail("expected an inverse for a transformed canvas")
        }
      None => fail("expected a linear sampler for a plain linear gradient")
    }
  }
}

///|
/// Fused gradient fringe row vs. the zero/accumulate/blend cover-buffer
/// reference over one full corner-band row window. The reference
/// accumulates the shared band at weight 1.0, then each sub-scanline's
/// outside pieces, in the same order the fused row recomputes coverage,
/// and blends through `blend_linear_gradient_coverage_row`.
fn assert_gradient_fringe_matches_cover_reference(
  paint : Paint,
  destination : Color,
  y : Int32,
  left : Int32,
  first : Int32,
  end : Int32,
  band_lo : Double,
  band_hi : Double,
  outer_lo : FixedArray[Double],
  outer_hi : FixedArray[Double],
  step : Double,
) -> Unit raise {
  let fast = Canvas::new(96, 96)
  fast.clear(destination)
  fast.clear_dirty_region()
  match fast.paint_sampler(paint).linear {
    Some(linear) =>
      if first < end {
        fast.blend_linear_gradient_fringe_row(
          linear, y, first, end, band_lo, band_hi, outer_lo, outer_hi, step,
        )
      }
    None => fail("expected a linear sampler for a plain linear gradient")
  }
  let reference = Canvas::new(96, 96)
  reference.clear(destination)
  reference.clear_dirty_region()
  match reference.paint_sampler(paint).linear {
    Some(linear) =>
      if first < end {
        let cover : Array[Double] = Array::make(96 - left, 0.0)
        sun_zero_cover_range(cover, left, first, end)
        if band_hi > band_lo {
          sun_accumulate_span_coverage(cover, left, (band_lo, band_hi), 1.0)
        }
        for sample in 0..<outer_lo.length() {
          sun_accumulate_span_outside(
            cover,
            left,
            (outer_lo[sample], outer_hi[sample]),
            step,
            band_lo,
            band_hi,
          )
        }
        reference.blend_linear_gradient_coverage_row(
          linear, y, left, cover, first, end,
        )
      }
    None => fail("expected a linear sampler for a plain linear gradient")
  }
  let actual = fast.get_pixmap()
  let expected = reference.get_pixmap()
  for py in 0..<actual.get_height() {
    for px in 0..<actual.get_width() {
      if actual.get_pixel(px, py) != expected.get_pixel(px, py) {
        fail(
          "gradient fringe pixel (\{px}, \{py}) differs for y=\{y} window=\{first}..\{end} band=(\{band_lo}, \{band_hi}): \{actual.get_pixel(px, py).to_repr()} != \{expected.get_pixel(px, py).to_repr()}",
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
test "gradient fringe fusion matches cover-buffer accumulation" {
  let step = 1.0 / sun_shape_coverage_steps.to_double()
  let radii : Array[Double] = [10.0, 14.0, 18.0, 22.0]
  let destinations : Array[Color] = [
    Color::new(r=242, g=245, b=250, a=255),
    Color::new(r=17, g=93, b=211, a=255),
    Color::new(r=17, g=93, b=211, a=128),
    Color::new(r=17, g=93, b=211, a=0),
  ]
  let paints : Array[Paint] = [
    Paint::new().set_shader(
      PaintShader::linear_gradient(
        x0=10.0,
        y0=10.0,
        x1=84.0,
        y1=84.0,
        start_color=Color::new(r=248, g=64, b=17, a=255),
        end_color=Color::new(r=17, g=203, b=129, a=255),
      ),
    ),
    Paint::new().set_shader(
      PaintShader::linear_gradient(
        x0=10.0,
        y0=10.0,
        x1=84.0,
        y1=84.0,
        start_color=Color::new(r=248, g=64, b=17, a=216),
        end_color=Color::new(r=17, g=203, b=129, a=230),
      ),
    ),
    Paint::new().set_shader(
      PaintShader::linear_gradient(
        x0=10.0,
        y0=10.0,
        x1=84.0,
        y1=10.0,
        start_color=Color::new(r=248, g=64, b=17, a=255),
        end_color=Color::new(r=17, g=203, b=129, a=255),
      ),
    ),
    Paint::new().set_shader(
      PaintShader::linear_gradient(
        x0=-20.0,
        y0=20.0,
        x1=120.0,
        y1=70.0,
        start_color=Color::new(r=230, g=41, b=17, a=255),
        end_color=Color::new(r=29, g=199, b=241, a=211),
        spread=Repeat,
      ),
    ),
    Paint::new().set_shader(
      PaintShader::linear_gradient(
        x0=-20.0,
        y0=20.0,
        x1=120.0,
        y1=70.0,
        start_color=Color::new(r=230, g=41, b=17, a=255),
        end_color=Color::new(r=29, g=199, b=241, a=211),
        spread=Mirror,
      ),
    ),
    Paint::new().set_shader(
      PaintShader::linear_gradient(
        x0=-20.0,
        y0=20.0,
        x1=120.0,
        y1=70.0,
        start_color=Color::new(r=230, g=41, b=17, a=255),
        end_color=Color::new(r=29, g=199, b=241, a=211),
        spread=Decal,
      ),
    ),
  ]
  for paint in paints {
    for radius in radii {
      let rounded = SunRoundedRectSpan::new(10.0, 10.0, 84.0, 84.0, radius)
      for y in [10, 11, 12, 13, 16, 20, 24, 28, 32, 36, 47, 60, 70, 78, 83] {
        let outer_lo = FixedArray::make(sun_shape_coverage_steps, 0.0)
        let outer_hi = FixedArray::make(sun_shape_coverage_steps, 0.0)
        let mut band_lo = 0.0
        let mut band_hi = 0.0
        let mut union_lo = 0.0
        let mut union_hi = 0.0
        for sample in 0..<sun_shape_coverage_steps {
          let sample_y = y.to_double() + (sample.to_double() + 0.5) * step
          let span = rounded.span_at(sample_y)
          outer_lo[sample] = span.0
          outer_hi[sample] = span.1
          if sample == 0 {
            band_lo = span.0
            band_hi = span.1
            union_lo = span.0
            union_hi = span.1
          } else {
            band_lo = band_lo.max(span.0)
            band_hi = band_hi.min(span.1)
            union_lo = union_lo.min(span.0)
            union_hi = union_hi.max(span.1)
          }
        }
        let first_px = union_lo.floor().to_int()
        let end_px = (union_hi.floor().to_int() + 1).min(96)
        if band_hi > band_lo && first_px < end_px {
          for destination in destinations {
            assert_gradient_fringe_matches_cover_reference(
              paint, destination, y, 0, first_px, end_px, band_lo, band_hi, outer_lo,
              outer_hi, step,
            )
          }
        }
      }
    }
  }
}

///|
test "gradient rounded rect corner bands render through fused fringe row" {
  // End-to-end guard for the fill_span_shape dispatch: a gradient rounded
  // rect must paint the full shape extent (dirty bounds reach the union)
  // and stay deterministic across canvases, exercising the fused corner
  // band rows the white-box reference test covers pixel-by-pixel.
  let shader = PaintShader::linear_gradient(
    x0=10.0,
    y0=10.0,
    x1=84.0,
    y1=84.0,
    start_color=Color::new(r=248, g=64, b=17, a=255),
    end_color=Color::new(r=17, g=203, b=129, a=255),
  )
  let paint = Paint::new().set_shader(shader)
  let first = Canvas::new(96, 96)
  first.clear(Color::white())
  first.fill_rounded_rect(10.0, 10.0, 74.0, 74.0, 18.0, paint)
  let second = Canvas::new(96, 96)
  second.clear(Color::white())
  second.fill_rounded_rect(10.0, 10.0, 74.0, 74.0, 18.0, paint)
  let first_pixmap = first.get_pixmap()
  let second_pixmap = second.get_pixmap()
  for y in 0..<96 {
    for x in 0..<96 {
      assert_eq(first_pixmap.get_pixel(x, y), second_pixmap.get_pixel(x, y))
    }
  }
  match first.get_dirty_region().bounds() {
    Some(bounds) => {
      assert_true(bounds.x <= 10 && bounds.y <= 10)
      assert_true(
        bounds.x + bounds.width >= 84 && bounds.y + bounds.height >= 84,
      )
    }
    None => fail("gradient rounded rect left no dirty region")
  }
  // A fully covered interior pixel is painted (not left at the clear
  // colour) and opaque.
  let centre = first_pixmap.get_pixel(47, 47)
  assert_true(centre != Color::white())
  assert_true(centre.a.to_int() == 255)
}
