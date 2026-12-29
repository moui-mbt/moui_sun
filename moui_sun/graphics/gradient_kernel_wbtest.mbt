///|
/// Independent MoonBit scalar reference for the native gradient kernel:
/// the same channel expression as `blend_linear_gradient_pixel`'s
/// opaque-destination branch (start + delta * raw + 0.5, truncated, then
/// clamped), written here from scratch so a kernel bug cannot hide behind
/// shared code. Returns false without writing anything when any
/// precondition the C stub must prove fails.
fn kernel_reference_channel(start : Double, delta : Double, t : Double) -> Byte {
  let v = (start + delta * t + 0.5).to_int()
  v.max(0).min(255).to_byte()
}

///|
fn kernel_reference_segment(
  pixels : FixedArray[Byte],
  width : Int32,
  y : Int32,
  first_px : Int32,
  count : Int32,
  x0 : Double,
  dx : Double,
  y_term : Double,
  length_sq : Double,
  red_start : Double,
  red_delta : Double,
  green_start : Double,
  green_delta : Double,
  blue_start : Double,
  blue_delta : Double,
) -> Bool {
  if count <= 0 ||
    width <= 0 ||
    y < 0 ||
    first_px < 0 ||
    first_px + count > width {
    return false
  }
  if !x0.is_finite() ||
    !dx.is_finite() ||
    !y_term.is_finite() ||
    !length_sq.is_finite() ||
    length_sq <= 0.0 ||
    !red_start.is_finite() ||
    !red_delta.is_finite() ||
    !green_start.is_finite() ||
    !green_delta.is_finite() ||
    !blue_start.is_finite() ||
    !blue_delta.is_finite() {
    return false
  }
  for i in 0..<count {
    if pixels[(y * width + first_px + i) * 4 + 3] != 255 {
      return false
    }
    let raw = (((first_px + i).to_double() + 0.5 - x0) * dx + y_term) /
      length_sq
    if !(raw >= 0.0 && raw <= 1.0) {
      return false
    }
  }
  for i in 0..<count {
    let px = first_px + i
    let raw = ((px.to_double() + 0.5 - x0) * dx + y_term) / length_sq
    let offset = (y * width + px) * 4
    pixels[offset] = kernel_reference_channel(red_start, red_delta, raw)
    pixels[offset + 1] = kernel_reference_channel(green_start, green_delta, raw)
    pixels[offset + 2] = kernel_reference_channel(blue_start, blue_delta, raw)
  }
  true
}

///|
fn kernel_test_buffer(
  width : Int32,
  height : Int32,
  alpha : Int32,
) -> FixedArray[Byte] {
  let buffer : FixedArray[Byte] = FixedArray::make(width * height * 4, 0)
  for i in 0..<(width * height) {
    buffer[i * 4] = ((i * 37 + 11) % 256).to_byte()
    buffer[i * 4 + 1] = ((i * 53 + 7) % 256).to_byte()
    buffer[i * 4 + 2] = ((i * 91 + 3) % 256).to_byte()
    buffer[i * 4 + 3] = alpha.to_byte()
  }
  buffer
}

///|
fn assert_buffers_equal(
  actual : FixedArray[Byte],
  expected : FixedArray[Byte],
) -> Unit raise {
  assert_true(actual.length() == expected.length())
  for i in 0..<actual.length() {
    if actual[i] != expected[i] {
      fail("buffer differs at byte \{i}: \{actual[i]} != \{expected[i]}")
    }
  }
}

///|
fn assert_kernel_matches_reference(
  width : Int32,
  height : Int32,
  y : Int32,
  first_px : Int32,
  count : Int32,
  x0 : Double,
  dx : Double,
  y_term : Double,
  length_sq : Double,
  red_start : Double,
  red_delta : Double,
  green_start : Double,
  green_delta : Double,
  blue_start : Double,
  blue_delta : Double,
  alpha : Int32,
) -> Unit raise {
  let actual = kernel_test_buffer(width, height, alpha)
  let expected = kernel_test_buffer(width, height, alpha)
  let actual_rc = gradient_kernel_try(
    actual, width, y, first_px, count, x0, dx, y_term, length_sq, red_start, red_delta,
    green_start, green_delta, blue_start, blue_delta,
  )
  let expected_rc = if kernel_reference_segment(
      expected, width, y, first_px, count, x0, dx, y_term, length_sq, red_start,
      red_delta, green_start, green_delta, blue_start, blue_delta,
    ) {
    1
  } else {
    0
  }
  assert_true(actual_rc == expected_rc)
  assert_buffers_equal(actual, expected)
}

///|
test "gradient kernel matches reference at raw boundaries" {
  // dx = 1, length_sq = 1, y_term = 0: raw at px is px + 0.5 - x0.
  for raw_target in [-1.0, -1.0e-9, 0.0, 0.5, 1.0, 1.0 + 1.0e-9, 2.0] {
    for count in [1, 2, 3, 5] {
      assert_kernel_matches_reference(
        16,
        2,
        1,
        4,
        count,
        4.5 - raw_target,
        1.0,
        0.0,
        1.0,
        255.0,
        -255.0,
        0.0,
        255.0,
        17.0,
        200.0,
        255,
      )
    }
  }
}

///|
test "gradient kernel matches reference for negative and zero dx" {
  // dx < 0: raw decreases across the segment.
  assert_kernel_matches_reference(
    16, 2, 0, 2, 9, 12.0, -1.0, 0.0, 10.0, 10.0, 240.0, 200.0, -200.0, 0.0, 255.0,
    255,
  )
  // dx == 0: raw is the constant y_term / length_sq.
  assert_kernel_matches_reference(
    16, 2, 1, 0, 16, 3.0, 0.0, 0.5, 1.0, 128.0, 100.0, 64.0, -64.0, 255.0, -255.0,
    255,
  )
  assert_kernel_matches_reference(
    16, 2, 1, 0, 16, 3.0, 0.0, 1.5, 1.0, 128.0, 100.0, 64.0, -64.0, 255.0, -255.0,
    255,
  )
}

///|
test "gradient kernel fail-closed on non-finite and bad lengths" {
  let nan = 0.0 / 0.0
  let inf = 1.0 / 0.0
  let ninf = -1.0 / 0.0
  for
    (x0, dx, y_term, length_sq) in [
      (nan, 1.0, 0.0, 1.0),
      (0.0, nan, 0.0, 1.0),
      (0.0, inf, 0.0, 1.0),
      (0.0, ninf, 0.0, 1.0),
      (0.0, 1.0, nan, 1.0),
      (0.0, 1.0, inf, 1.0),
      (0.0, 1.0, 0.0, 0.0),
      (0.0, 1.0, 0.0, -1.0),
      (0.0, 1.0, 0.0, nan),
      (0.0, 1.0, 0.0, inf),
    ] {
    assert_kernel_matches_reference(
      8, 1, 0, 0, 4, x0, dx, y_term, length_sq, 0.0, 100.0, 0.0, 100.0, 0.0, 100.0,
      255,
    )
  }
  // Non-finite channel constants.
  assert_kernel_matches_reference(
    8, 1, 0, 0, 4, 0.0, 1.0, 0.0, 4.0, nan, 100.0, 0.0, 100.0, 0.0, 100.0, 255,
  )
  assert_kernel_matches_reference(
    8, 1, 0, 0, 4, 0.0, 1.0, 0.0, 4.0, 0.0, inf, 0.0, 100.0, 0.0, 100.0, 255,
  )
}

///|
test "gradient kernel fail-closed on non-opaque destination and bad ranges" {
  for alpha in [0, 1, 128, 254] {
    assert_kernel_matches_reference(
      8, 1, 0, 0, 4, 0.0, 1.0, 0.0, 4.0, 0.0, 100.0, 0.0, 100.0, 0.0, 100.0, alpha,
    )
  }
  // Empty and out-of-range segments.
  assert_kernel_matches_reference(
    8, 1, 0, 0, 0, 0.0, 1.0, 0.0, 4.0, 0.0, 100.0, 0.0, 100.0, 0.0, 100.0, 255,
  )
  assert_kernel_matches_reference(
    8, 1, 0, 6, 4, 0.0, 1.0, 0.0, 4.0, 0.0, 100.0, 0.0, 100.0, 0.0, 100.0, 255,
  )
  assert_kernel_matches_reference(
    8, 1, 0, -1, 2, 0.0, 1.0, 0.0, 4.0, 0.0, 100.0, 0.0, 100.0, 0.0, 100.0, 255,
  )
}

///|
test "gradient kernel truncation distinguishes cvttpd from rounding" {
  // Channel values landing exactly on .5 and negative halves: truncating
  // conversion must keep 250.5 -> 250 and -149.5 -> -149 (then clamp),
  // where a rounding convert would give 251 and -150.
  for
    (start, delta, raw) in [
      (250.0, 5.0, 0.1),
      (0.0, -300.0, 0.5),
      (128.5, 200.0, 0.5),
      (10.0, 240.0, 0.5),
      (255.0, -255.0, 0.5),
      (0.0, 255.0, 0.5),
      (200.0, -400.0, 0.25),
    ] {
    assert_kernel_matches_reference(
      4,
      1,
      0,
      0,
      1,
      0.5 - raw,
      1.0,
      0.0,
      1.0,
      start,
      delta,
      start,
      delta,
      start,
      delta,
      255,
    )
    assert_kernel_matches_reference(
      4,
      1,
      0,
      0,
      2,
      0.5 - raw,
      1.0,
      0.0,
      1.0,
      start,
      delta,
      start,
      delta,
      start,
      delta,
      255,
    )
  }
}

///|
test "gradient kernel endpoint extremes and odd tails" {
  for count in [1, 2, 3, 4, 5, 7, 9, 16] {
    assert_kernel_matches_reference(
      16, 1, 0, 0, count, 0.0, 1.0, 0.0, 16.0, 255.0, -255.0, 0.0, 255.0, 255.0,
      -255.0, 255,
    )
    assert_kernel_matches_reference(
      16,
      1,
      0,
      16 - count,
      count,
      16.0,
      -1.0,
      0.0,
      16.0,
      0.0,
      255.0,
      255.0,
      -255.0,
      0.0,
      255.0,
      255,
    )
  }
}

///|
test "gradient kernel randomized differential fuzz" {
  let mut state = 123456789
  fn next_random(state : Int32) -> (Int32, Int32) {
    let next = (state * 1103515245 + 12345) % 2147483647
    (next, next)
  }
  for _ in 0..<600 {
    let (s1, state1) = next_random(state)
    state = state1
    let (s2, state2) = next_random(state)
    state = state2
    let (s3, state3) = next_random(state)
    state = state3
    let (s4, state4) = next_random(state)
    state = state4
    let (s5, state5) = next_random(state)
    state = state5
    let (s6, state6) = next_random(state)
    state = state6
    let (s7, state7) = next_random(state)
    state = state7
    let (s8, state8) = next_random(state)
    state = state8
    let width = 8 + (s1 % 25 + 25) % 25
    let count = 1 + (s2 % width + width) % width
    let span = width - count + 1
    let first_px = (s3 % span + span) % span
    let x0 = ((s4 % 41 + 41) % 41 - 20).to_double() * 0.5
    let dx = ((s5 % 21 + 21) % 21 - 10).to_double() * 0.25
    let y_term = ((s6 % 21 + 21) % 21 - 10).to_double() * 0.25
    let length_sq = 1.0 + ((s7 % 40 + 40) % 40).to_double()
    let alpha = if s8 % 5 == 0 { (s8 % 256 + 256) % 256 } else { 255 }
    assert_kernel_matches_reference(
      width,
      1,
      0,
      first_px,
      count,
      x0,
      dx,
      y_term,
      length_sq,
      ((s1 % 256 + 256) % 256).to_double(),
      ((s2 % 511 + 511) % 511 - 255).to_double(),
      ((s3 % 256 + 256) % 256).to_double(),
      ((s4 % 511 + 511) % 511 - 255).to_double(),
      ((s5 % 256 + 256) % 256).to_double(),
      ((s6 % 511 + 511) % 511 - 255).to_double(),
      alpha,
    )
  }
}

///|
test "gradient kernel eligibility gate" {
  let base = SunLinearGradientSampler::{
    x0: 0.0,
    y0: 0.0,
    dx: 1.0,
    dy: 0.0,
    length_sq: 16.0,
    start_color: Color::new(r=0, g=0, b=0, a=255),
    end_color: Color::new(r=255, g=255, b=255, a=255),
    spread: Clamp,
  }
  assert_true(gradient_kernel_eligible(base, true, true))
  assert_true(!gradient_kernel_eligible(base, false, true))
  assert_true(!gradient_kernel_eligible(base, true, false))
  assert_true(
    !gradient_kernel_eligible({ ..base, spread: Repeat, }, true, true),
  )
  assert_true(
    !gradient_kernel_eligible({ ..base, spread: Mirror, }, true, true),
  )
  assert_true(!gradient_kernel_eligible({ ..base, spread: Decal, }, true, true))
}

///|
test "gradient kernel coverage row matches reference and dirty bounds" {
  let paint = Paint::new().set_shader(
    PaintShader::linear_gradient(
      x0=0.0,
      y0=0.0,
      x1=16.0,
      y1=8.0,
      start_color=Color::new(r=248, g=64, b=17, a=255),
      end_color=Color::new(r=17, g=203, b=129, a=255),
    ),
  )
  let destination = gradient_destination_fixture(16, 8, 41, true)
  let cover : Array[Double] = Array::make(16, 1.0)
  let fast = canvas_with_gradient_destination(destination)
  fast.set_transform(Transform::identity())
  fast.clear_dirty_region()
  let sampler = fast.paint_sampler(paint)
  fast.blend_coverage_row(paint, sampler, None, 3, 0, cover, 0, 16)
  let reference = canvas_with_gradient_destination(destination)
  reference.set_transform(Transform::identity())
  reference.clear_dirty_region()
  linear_gradient_coverage_row_reference(
    reference, paint, sampler, 3, 0, cover, 0, 16,
  )
  for py in 0..<8 {
    for px in 0..<16 {
      assert_true(
        fast.get_pixmap().get_pixel(px, py) ==
        reference.get_pixmap().get_pixel(px, py),
      )
    }
  }
  assert_true(
    fast.get_dirty_region().bounds() == reference.get_dirty_region().bounds(),
  )
}

///|
test "gradient kernel span row matches coverage row" {
  let paint = Paint::new().set_shader(
    PaintShader::linear_gradient(
      x0=0.0,
      y0=0.0,
      x1=16.0,
      y1=8.0,
      start_color=Color::new(r=248, g=64, b=17, a=255),
      end_color=Color::new(r=17, g=203, b=129, a=255),
    ),
  )
  let destination = gradient_destination_fixture(16, 8, 41, true)
  assert_gradient_span_row_matches_coverage_row(
    paint,
    destination,
    3,
    0,
    16,
    (1.25, 14.75),
    0,
    0,
  )
  assert_gradient_span_row_matches_coverage_row(
    paint,
    destination,
    0,
    2,
    14,
    (0.0, 16.0),
    0,
    0,
  )
  assert_gradient_span_row_matches_coverage_row(
    paint,
    destination,
    3,
    0,
    16,
    (0.0, 0.4),
    0,
    0,
  )
}

///|
test "gradient kernel trigger misses keep reference bytes" {
  // Partial coverage, non-Clamp spread, non-opaque endpoints, a
  // zero-length gradient, and non-opaque destinations all stay scalar.
  let cases : Array[Paint] = [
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
    Paint::new().set_shader(
      PaintShader::linear_gradient(
        x0=0.0,
        y0=0.0,
        x1=16.0,
        y1=0.0,
        start_color=Color::new(r=255, g=0, b=0, a=37),
        end_color=Color::new(r=0, g=255, b=0, a=173),
      ),
    ),
    Paint::new().set_shader(
      PaintShader::linear_gradient(
        x0=4.0,
        y0=4.0,
        x1=4.0,
        y1=4.0,
        start_color=Color::new(r=255, g=0, b=0, a=255),
        end_color=Color::new(r=0, g=255, b=0, a=255),
      ),
    ),
  ]
  let cover : Array[Double] = [
    0.0, 0.25, 1.0, 1.0, 0.5, 1.0, 1.0, 1.0, 0.75, 1.0, 0.1, 1.0,
  ]
  for paint in cases {
    for destination_opaque in [true, false] {
      let destination = gradient_destination_fixture(
        16, 8, 23, destination_opaque,
      )
      assert_gradient_coverage_row_matches_reference(
        paint,
        destination,
        Transform::identity(),
        2,
        2,
        cover,
        0,
        16,
      )
    }
  }
  // All-zero cover writes nothing and marks nothing dirty.
  let paint = Paint::new().set_shader(
    PaintShader::linear_gradient(
      x0=0.0,
      y0=0.0,
      x1=16.0,
      y1=0.0,
      start_color=Color::new(r=255, g=0, b=0, a=255),
      end_color=Color::new(r=0, g=255, b=0, a=255),
    ),
  )
  let canvas = canvas_with_gradient_destination(
    gradient_destination_fixture(16, 8, 41, true),
  )
  canvas.set_transform(Transform::identity())
  canvas.clear_dirty_region()
  let sampler = canvas.paint_sampler(paint)
  canvas.blend_coverage_row(
    paint,
    sampler,
    None,
    0,
    0,
    Array::make(16, 0.0),
    0,
    16,
  )
  assert_true(canvas.get_dirty_region().bounds() is None)
}
