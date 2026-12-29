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

///|
fn transparent_kernel_reference_channel(
  start : Double,
  delta : Double,
  t : Double,
) -> Byte {
  let value = (start + delta * t + 0.5).to_int()
  value.max(0).min(255).to_byte()
}

///|
fn transparent_kernel_reference_segment(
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
  let raw_first = ((first_px.to_double() + 0.5 - x0) * dx + y_term) / length_sq
  let raw_last = (((first_px + count - 1).to_double() + 0.5 - x0) * dx + y_term) /
    length_sq
  if !(raw_first >= 0.0 &&
    raw_first <= 1.0 &&
    raw_last >= 0.0 &&
    raw_last <= 1.0) {
    return false
  }
  if pixels[(y * width + first_px) * 4 + 3].to_int() != 0 ||
    pixels[(y * width + first_px + count - 1) * 4 + 3].to_int() != 0 {
    return false
  }
  for i in 0..<count {
    let px = first_px + i
    let alpha = pixels[(y * width + px) * 4 + 3].to_int()
    let raw = ((px.to_double() + 0.5 - x0) * dx + y_term) / length_sq
    if alpha != 0 || !(raw >= 0.0 && raw <= 1.0) {
      return false
    }
  }
  for i in 0..<count {
    let px = first_px + i
    let raw = ((px.to_double() + 0.5 - x0) * dx + y_term) / length_sq
    let offset = (y * width + px) * 4
    pixels[offset] = transparent_kernel_reference_channel(
      red_start, red_delta, raw,
    )
    pixels[offset + 1] = transparent_kernel_reference_channel(
      green_start, green_delta, raw,
    )
    pixels[offset + 2] = transparent_kernel_reference_channel(
      blue_start, blue_delta, raw,
    )
    pixels[offset + 3] = 255
  }
  true
}

///|
fn compare_transparent_kernel_buffers(
  actual : FixedArray[Byte],
  expected : FixedArray[Byte],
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
) -> Int32 raise {
  let actual_rc = gradient_kernel_try_transparent(
    actual, width, y, first_px, count, x0, dx, y_term, length_sq, red_start, red_delta,
    green_start, green_delta, blue_start, blue_delta,
  )
  let expected_rc = if transparent_kernel_reference_segment(
      expected, width, y, first_px, count, x0, dx, y_term, length_sq, red_start,
      red_delta, green_start, green_delta, blue_start, blue_delta,
    ) {
    1
  } else {
    0
  }
  assert_true(actual_rc == expected_rc)
  assert_buffers_equal(actual, expected)
  actual_rc
}

///|
fn assert_transparent_kernel_matches_reference(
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
) -> Int32 raise {
  let actual = kernel_test_buffer(width, height, alpha)
  let expected = kernel_test_buffer(width, height, alpha)
  compare_transparent_kernel_buffers(
    actual, expected, width, y, first_px, count, x0, dx, y_term, length_sq, red_start,
    red_delta, green_start, green_delta, blue_start, blue_delta,
  )
}

///|
fn transparent_kernel_next_random(state : Int32) -> (Int32, Int32) {
  let next = (state * 1103515245 + 12345) % 2147483647
  (next, next)
}

///|
fn transparent_kernel_mod(value : Int32, modulus : Int32) -> Int32 {
  (value % modulus + modulus) % modulus
}

///|
test "transparent gradient kernel matches reference at raw boundaries" {
  for raw_target in [-1.0, -1.0e-9, 0.0, 0.5, 1.0, 1.0 + 1.0e-9, 2.0] {
    for count in [1, 2, 3, 5] {
      let rc = assert_transparent_kernel_matches_reference(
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
        200.0,
        255.0,
        0,
      )
      let expected_valid = raw_target >= 0.0 &&
        raw_target <= 1.0 &&
        raw_target + (count - 1).to_double() <= 1.0
      assert_true(rc == (if expected_valid { 1 } else { 0 }))
    }
  }
}

///|
test "transparent gradient kernel requires alpha zero and writes alpha 255" {
  let rc = assert_transparent_kernel_matches_reference(
    16, 2, 1, 2, 10, 2.0, 1.0, 0.0, 10.0, 255.0, -255.0, 0.0, 255.0, 200.0, -200.0,
    0,
  )
  assert_true(rc == 1)
  let actual = kernel_test_buffer(16, 2, 0)
  let expected = kernel_test_buffer(16, 2, 0)
  let written = compare_transparent_kernel_buffers(
    actual, expected, 16, 1, 2, 10, 2.0, 1.0, 0.0, 10.0, 255.0, -255.0, 0.0, 255.0,
    200.0, -200.0,
  )
  assert_true(written == 1)
  for px in 2..<12 {
    assert_true(actual[(1 * 16 + px) * 4 + 3].to_int() == 255)
  }
  for alpha in [1, 128, 254, 255] {
    let rejected = assert_transparent_kernel_matches_reference(
      8, 1, 0, 0, 4, 0.0, 1.0, 0.0, 4.0, 0.0, 100.0, 0.0, 100.0, 0.0, 100.0, alpha,
    )
    assert_true(rejected == 0)
  }
  let uniform_255 = kernel_test_buffer(8, 1, 255)
  let uniform_255_expected = kernel_test_buffer(8, 1, 255)
  assert_true(
    compare_transparent_kernel_buffers(
      uniform_255, uniform_255_expected, 8, 0, 0, 4, 0.0, 1.0, 0.0, 4.0, 0.0, 100.0,
      0.0, 100.0, 0.0, 100.0,
    ) ==
    0,
  )
  let mixed = kernel_test_buffer(10, 1, 0)
  let mixed_expected = kernel_test_buffer(10, 1, 0)
  mixed[5 * 4 + 3] = 128
  mixed_expected[5 * 4 + 3] = 128
  assert_true(
    compare_transparent_kernel_buffers(
      mixed, mixed_expected, 10, 0, 2, 6, 0.0, 1.0, 0.0, 12.0, 0.0, 100.0, 0.0, 100.0,
      0.0, 100.0,
    ) ==
    0,
  )
}

///|
test "transparent gradient kernel fail-closed on non-finite and bad ranges" {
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
      (0.0, 1.0, ninf, 1.0),
      (0.0, 1.0, 0.0, 0.0),
      (0.0, 1.0, 0.0, -1.0),
      (0.0, 1.0, 0.0, nan),
      (0.0, 1.0, 0.0, inf),
    ] {
    assert_true(
      assert_transparent_kernel_matches_reference(
        8, 1, 0, 0, 4, x0, dx, y_term, length_sq, 0.0, 100.0, 0.0, 100.0, 0.0, 100.0,
        0,
      ) ==
      0,
    )
  }
  let nonfinite_channels : Array[
    (Double, Double, Double, Double, Double, Double),
  ] = [
    (nan, 1.0, 0.0, 1.0, 0.0, 1.0),
    (0.0, inf, 0.0, 1.0, 0.0, 1.0),
    (0.0, 1.0, nan, 1.0, 0.0, 1.0),
    (0.0, 1.0, 0.0, ninf, 0.0, 1.0),
    (0.0, 1.0, 0.0, 1.0, nan, 1.0),
    (0.0, 1.0, 0.0, 1.0, 0.0, inf),
  ]
  for (rs, rd, gs, gd, bs, bd) in nonfinite_channels {
    assert_true(
      assert_transparent_kernel_matches_reference(
        8, 1, 0, 0, 4, 0.0, 1.0, 0.0, 4.0, rs, rd, gs, gd, bs, bd, 0,
      ) ==
      0,
    )
  }
  for
    (width, y, first_px, count) in [
      (8, 0, 0, 0),
      (8, 0, 6, 4),
      (8, 0, -1, 2),
      (8, 0, 8, 1),
      (8, -1, 0, 4),
    ] {
    assert_true(
      assert_transparent_kernel_matches_reference(
        width, 1, y, first_px, count, 0.0, 1.0, 0.0, 4.0, 0.0, 100.0, 0.0, 100.0,
        0.0, 100.0, 0,
      ) ==
      0,
    )
  }
  assert_true(
    assert_transparent_kernel_matches_reference(
      8, 1, 0, 0, 4, 10.0, 1.0, 0.0, 1.0, 0.0, 100.0, 0.0, 100.0, 0.0, 100.0, 0,
    ) ==
    0,
  )
}

///|
test "transparent gradient kernel handles positive and negative dx" {
  assert_true(
    assert_transparent_kernel_matches_reference(
      16, 2, 0, 2, 9, 12.0, -1.0, 0.0, 10.0, 10.0, 240.0, 200.0, -200.0, 0.0, 255.0,
      0,
    ) ==
    1,
  )
  assert_true(
    assert_transparent_kernel_matches_reference(
      16, 2, 1, 0, 16, 3.0, 0.0, 0.5, 1.0, 128.0, 100.0, 64.0, -64.0, 255.0, -255.0,
      0,
    ) ==
    1,
  )
  assert_true(
    assert_transparent_kernel_matches_reference(
      16, 2, 1, 0, 16, 3.0, 0.0, 1.5, 1.0, 128.0, 100.0, 64.0, -64.0, 255.0, -255.0,
      0,
    ) ==
    0,
  )
  assert_true(
    assert_transparent_kernel_matches_reference(
      16, 2, 0, 0, 9, 5.0, -1.0, 0.0, 10.0, 10.0, 240.0, 200.0, -200.0, 0.0, 255.0,
      0,
    ) ==
    0,
  )
}

///|
test "transparent gradient kernel truncates positive half and negative half" {
  let rc = assert_transparent_kernel_matches_reference(
    1, 1, 0, 0, 1, 0.0, 1.0, 0.0, 1.0, 0.0, 6.0, 1.0, 4.0, 2.0, 2.0, 0,
  )
  assert_true(rc == 1)
  let buffer = kernel_test_buffer(1, 1, 0)
  assert_true(
    gradient_kernel_try_transparent(
      buffer, 1, 0, 0, 1, 0.0, 1.0, 0.0, 1.0, 0.0, 6.0, 1.0, 4.0, 2.0, 2.0,
    ) ==
    1,
  )
  assert_true(buffer[0].to_int() == 3)
  assert_true(buffer[1].to_int() == 3)
  assert_true(buffer[2].to_int() == 3)
  assert_true(
    assert_transparent_kernel_matches_reference(
      1, 1, 0, 0, 1, 0.0, 1.0, 0.0, 1.0, 254.0, -2.0, 253.0, 0.0, 255.0, -4.0, 0,
    ) ==
    1,
  )
  assert_true(
    assert_transparent_kernel_matches_reference(
      1, 1, 0, 0, 1, 0.0, 1.0, 0.0, 1.0, -4.0, 4.0, -4.0, 4.0, -4.0, 4.0, 0,
    ) ==
    1,
  )
  let negative = kernel_test_buffer(1, 1, 0)
  assert_true(
    gradient_kernel_try_transparent(
      negative, 1, 0, 0, 1, 0.0, 1.0, 0.0, 1.0, -4.0, 4.0, -4.0, 4.0, -4.0, 4.0,
    ) ==
    1,
  )
  assert_true(negative[0].to_int() == 0)
  assert_true(negative[1].to_int() == 0)
  assert_true(negative[2].to_int() == 0)
  assert_true(negative[3].to_int() == 255)
}

///|
test "transparent gradient kernel endpoint extremes and odd tails" {
  for count in [1, 2, 3, 4, 5, 7, 9, 16] {
    assert_true(
      assert_transparent_kernel_matches_reference(
        16, 1, 0, 0, count, 0.0, 1.0, 0.0, 16.0, 255.0, -255.0, 0.0, 255.0, 255.0,
        -255.0, 0,
      ) ==
      1,
    )
    assert_true(
      assert_transparent_kernel_matches_reference(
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
        0,
      ) ==
      1,
    )
  }
}

///|
test "transparent gradient kernel randomized differential fuzz" {
  let mut state = 246813579
  for _ in 0..<800 {
    let (s1, state1) = transparent_kernel_next_random(state)
    state = state1
    let (s2, state2) = transparent_kernel_next_random(state)
    state = state2
    let (s3, state3) = transparent_kernel_next_random(state)
    state = state3
    let (s4, state4) = transparent_kernel_next_random(state)
    state = state4
    let (s5, state5) = transparent_kernel_next_random(state)
    state = state5
    let (s6, state6) = transparent_kernel_next_random(state)
    state = state6
    let (s7, state7) = transparent_kernel_next_random(state)
    state = state7
    let (s8, state8) = transparent_kernel_next_random(state)
    state = state8
    let (s9, state9) = transparent_kernel_next_random(state)
    state = state9
    let (s10, state10) = transparent_kernel_next_random(state)
    state = state10
    let width = 8 + transparent_kernel_mod(s1, 25)
    let count = 1 + transparent_kernel_mod(s2, width)
    let span = width - count + 1
    let first_px = transparent_kernel_mod(s3, span)
    let extra = transparent_kernel_mod(s4, 24)
    let direction = transparent_kernel_mod(s5, 2)
    let (x0, dx, y_term, length_sq) = if transparent_kernel_mod(s6, 2) == 0 {
      let length = (count + extra).to_double()
      if direction == 0 {
        (first_px.to_double() - 0.5 - extra.to_double(), 1.0, 0.0, length)
      } else {
        (
          (first_px + count - 1).to_double() + 0.5 + extra.to_double(),
          -1.0,
          0.0,
          length,
        )
      }
    } else {
      (
        (transparent_kernel_mod(s6, 61).to_double() - 30.0) / 2.0,
        transparent_kernel_mod(s7, 41).to_double() / 10.0 - 2.0,
        (transparent_kernel_mod(s8, 61).to_double() - 30.0) / 4.0,
        1.0 + transparent_kernel_mod(s9, 40).to_double(),
      )
    }
    let red_start = transparent_kernel_mod(s1, 256).to_double()
    let red_delta = transparent_kernel_mod(s2, 511).to_double() - 255.0
    let green_start = transparent_kernel_mod(s3, 256).to_double()
    let green_delta = transparent_kernel_mod(s4, 511).to_double() - 255.0
    let blue_start = transparent_kernel_mod(s5, 256).to_double()
    let blue_delta = transparent_kernel_mod(s6, 511).to_double() - 255.0
    let actual = kernel_test_buffer(width, 1, 0)
    let expected = kernel_test_buffer(width, 1, 0)
    let alpha_mode = transparent_kernel_mod(s8, 6)
    if alpha_mode >= 1 && alpha_mode <= 4 {
      let alpha = match alpha_mode {
        1 => 1
        2 => 128
        3 => 254
        _ => 255
      }
      for px in 0..<width {
        actual[px * 4 + 3] = alpha.to_byte()
        expected[px * 4 + 3] = alpha.to_byte()
      }
    } else if alpha_mode >= 5 {
      let slot = first_px + transparent_kernel_mod(s9, count)
      let alpha = match transparent_kernel_mod(s10, 3) {
        0 => 1
        1 => 128
        _ => 254
      }
      actual[slot * 4 + 3] = alpha.to_byte()
      expected[slot * 4 + 3] = alpha.to_byte()
    }
    let rc = compare_transparent_kernel_buffers(
      actual, expected, width, 0, first_px, count, x0, dx, y_term, length_sq, red_start,
      red_delta, green_start, green_delta, blue_start, blue_delta,
    )
    if alpha_mode >= 1 && alpha_mode <= 4 {
      assert_true(rc == 0)
    }
    if alpha_mode >= 5 {
      assert_true(rc == 0)
    }
  }
}

///|
fn copy_gradient_pixel_buffer(pixels : FixedArray[Byte]) -> FixedArray[Byte] {
  let copy : FixedArray[Byte] = FixedArray::make(pixels.length(), 0)
  for i in 0..<pixels.length() {
    copy[i] = pixels[i]
  }
  copy
}

///|
test "gradient kernel segment dispatch selects opaque and transparent paths" {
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
  let transparent_destination = gradient_transparent_destination_fixture(
    16, 8, 67,
  )
  let transparent_canvas = canvas_with_gradient_destination(
    transparent_destination,
  )
  let transparent_sampler = transparent_canvas.paint_sampler(paint)
  match transparent_sampler.linear {
    Some(linear) => {
      let y_term = (3.5 - linear.y0) * linear.dy
      let red_start = 248.0
      let red_delta = -231.0
      let green_start = 64.0
      let green_delta = 139.0
      let blue_start = 17.0
      let blue_delta = 112.0
      let before = copy_gradient_pixel_buffer(
        transparent_canvas.get_pixmap().pixels,
      )
      let expected = copy_gradient_pixel_buffer(before)
      assert_true(
        transparent_canvas.try_gradient_kernel_segment(
          linear,
          3,
          0,
          16,
          y_term,
          true,
          linear.length_sq,
          red_start,
          red_delta,
          green_start,
          green_delta,
          blue_start,
          blue_delta,
          true,
        ),
      )
      assert_true(
        transparent_kernel_reference_segment(
          expected,
          16,
          3,
          0,
          16,
          linear.x0,
          linear.dx,
          y_term,
          linear.length_sq,
          red_start,
          red_delta,
          green_start,
          green_delta,
          blue_start,
          blue_delta,
        ),
      )
      assert_buffers_equal(transparent_canvas.get_pixmap().pixels, expected)

      let opaque_destination = gradient_destination_fixture(16, 8, 41, true)
      let opaque_canvas = canvas_with_gradient_destination(opaque_destination)
      let opaque_before = copy_gradient_pixel_buffer(
        opaque_canvas.get_pixmap().pixels,
      )
      let opaque_expected = copy_gradient_pixel_buffer(opaque_before)
      assert_true(
        opaque_canvas.try_gradient_kernel_segment(
          linear,
          3,
          0,
          16,
          y_term,
          true,
          linear.length_sq,
          red_start,
          red_delta,
          green_start,
          green_delta,
          blue_start,
          blue_delta,
          true,
        ),
      )
      assert_true(
        kernel_reference_segment(
          opaque_expected,
          16,
          3,
          0,
          16,
          linear.x0,
          linear.dx,
          y_term,
          linear.length_sq,
          red_start,
          red_delta,
          green_start,
          green_delta,
          blue_start,
          blue_delta,
        ),
      )
      assert_buffers_equal(opaque_canvas.get_pixmap().pixels, opaque_expected)

      for (first_alpha, later_alpha) in [(0, 128), (255, 0)] {
        let mixed = gradient_transparent_destination_fixture(16, 8, 67)
        for px in 0..<16 {
          let pixel = mixed.get_pixel(px, 3)
          let alpha = if px == 0 {
            first_alpha
          } else if px == 7 {
            later_alpha
          } else {
            0
          }
          mixed.set_pixel(
            px,
            3,
            Color::new(r=pixel.r, g=pixel.g, b=pixel.b, a=alpha.to_byte()),
          )
        }
        let canvas = canvas_with_gradient_destination(mixed)
        let before = copy_gradient_pixel_buffer(canvas.get_pixmap().pixels)
        assert_true(
          !canvas.try_gradient_kernel_segment(
            linear,
            3,
            0,
            16,
            y_term,
            true,
            linear.length_sq,
            red_start,
            red_delta,
            green_start,
            green_delta,
            blue_start,
            blue_delta,
            true,
          ),
        )
        assert_buffers_equal(canvas.get_pixmap().pixels, before)
      }
      for alpha in [1, 128, 254] {
        let uniform = gradient_transparent_destination_fixture(16, 8, 67)
        for px in 0..<16 {
          let pixel = uniform.get_pixel(px, 3)
          uniform.set_pixel(
            px,
            3,
            Color::new(r=pixel.r, g=pixel.g, b=pixel.b, a=alpha.to_byte()),
          )
        }
        let canvas = canvas_with_gradient_destination(uniform)
        let before = copy_gradient_pixel_buffer(canvas.get_pixmap().pixels)
        assert_true(
          !canvas.try_gradient_kernel_segment(
            linear,
            3,
            0,
            16,
            y_term,
            true,
            linear.length_sq,
            red_start,
            red_delta,
            green_start,
            green_delta,
            blue_start,
            blue_delta,
            true,
          ),
        )
        assert_buffers_equal(canvas.get_pixmap().pixels, before)
      }
      for
        (use_length, fully_opaque, start_px, end_px, y) in [
          (false, true, 0, 16, 3),
          (true, false, 0, 16, 3),
          (true, true, -1, 16, 3),
          (true, true, 0, 17, 3),
          (true, true, 0, 16, -1),
        ] {
        let canvas = canvas_with_gradient_destination(
          gradient_transparent_destination_fixture(16, 8, 67),
        )
        let before = copy_gradient_pixel_buffer(canvas.get_pixmap().pixels)
        assert_true(
          !canvas.try_gradient_kernel_segment(
            linear,
            y,
            start_px,
            end_px,
            y_term,
            use_length,
            linear.length_sq,
            red_start,
            red_delta,
            green_start,
            green_delta,
            blue_start,
            blue_delta,
            fully_opaque,
          ),
        )
        assert_buffers_equal(canvas.get_pixmap().pixels, before)
      }
      let spread_paints : Array[Paint] = [
        Paint::new().set_shader(
          PaintShader::linear_gradient(
            x0=0.0,
            y0=0.0,
            x1=16.0,
            y1=8.0,
            start_color=Color::new(r=248, g=64, b=17, a=255),
            end_color=Color::new(r=17, g=203, b=129, a=255),
            spread=Repeat,
          ),
        ),
        Paint::new().set_shader(
          PaintShader::linear_gradient(
            x0=0.0,
            y0=0.0,
            x1=16.0,
            y1=8.0,
            start_color=Color::new(r=248, g=64, b=17, a=255),
            end_color=Color::new(r=17, g=203, b=129, a=255),
            spread=Mirror,
          ),
        ),
        Paint::new().set_shader(
          PaintShader::linear_gradient(
            x0=0.0,
            y0=0.0,
            x1=16.0,
            y1=8.0,
            start_color=Color::new(r=248, g=64, b=17, a=255),
            end_color=Color::new(r=17, g=203, b=129, a=255),
            spread=Decal,
          ),
        ),
      ]
      for spread_paint in spread_paints {
        let canvas = canvas_with_gradient_destination(
          gradient_transparent_destination_fixture(16, 8, 67),
        )
        let sampler = canvas.paint_sampler(spread_paint)
        let before = copy_gradient_pixel_buffer(canvas.get_pixmap().pixels)
        match sampler.linear {
          Some(spread_linear) =>
            assert_true(
              !canvas.try_gradient_kernel_segment(
                spread_linear,
                3,
                0,
                16,
                y_term,
                true,
                spread_linear.length_sq,
                red_start,
                red_delta,
                green_start,
                green_delta,
                blue_start,
                blue_delta,
                true,
              ),
            )
          None => fail("expected a plain linear gradient sampler")
        }
        assert_buffers_equal(canvas.get_pixmap().pixels, before)
      }
    }
    None => fail("expected a plain linear gradient sampler")
  }
}

///|
fn assert_transparent_span_row_matches_scalar_reference(
  paint : Paint,
  destination : Pixmap,
  y : Int32,
  left : Int32,
  right : Int32,
  span : (Double, Double),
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
  linear_gradient_coverage_row_reference(
    reference, paint, sampler, y, left, cover, first_px, end_px,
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
  let fast_bounds = fast.get_dirty_region().bounds()
  let reference_bounds = reference.get_dirty_region().bounds()
  if first_px >= end_px {
    assert_true(fast_bounds is None)
  } else {
    assert_true(fast_bounds == reference_bounds)
  }
}

///|
fn transparent_span_bounds(x : Int32, width : Int32) -> PixelRect? {
  Some(PixelRect::new(x~, y=3, width~, height=1))
}

///|
test "transparent gradient span row matches scalar reference and dirty bounds" {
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
  let destination = gradient_transparent_destination_fixture(16, 8, 67)
  let cases : Array[((Double, Double), Int32, Int32, PixelRect?)] = [
    ((0.0, 16.0), 0, 16, transparent_span_bounds(0, 16)),
    ((1.25, 14.75), 0, 16, transparent_span_bounds(1, 14)),
    ((2.0, 12.0), 0, 16, transparent_span_bounds(2, 10)),
    ((1.5, 9.5), 0, 16, transparent_span_bounds(1, 9)),
    ((4.0, 5.0), 0, 16, transparent_span_bounds(4, 1)),
    ((1.25, 1.75), 0, 16, transparent_span_bounds(1, 1)),
    ((4.2, 4.8), 0, 16, transparent_span_bounds(4, 1)),
    ((0.0, 0.4), 0, 16, transparent_span_bounds(0, 1)),
    ((4.0, 4.0), 0, 16, None),
    ((1.0, 15.0), 2, 14, transparent_span_bounds(2, 12)),
    ((1.25, 8.75), 2, 10, transparent_span_bounds(2, 7)),
    ((16.0, 17.0), 0, 16, None),
  ]
  for ((span_0, span_1), left, right, expected) in cases {
    let first_px = left.max(span_0.floor().to_int())
    let end_px = right.min(span_1.floor().to_int() + 1)
    let fast = canvas_with_gradient_destination(destination)
    fast.set_transform(Transform::identity())
    fast.clear_dirty_region()
    let sampler = fast.paint_sampler(paint)
    match sampler.linear {
      Some(linear) =>
        fast.blend_linear_gradient_span_row(
          linear,
          3,
          left,
          right,
          (span_0, span_1),
          first_px,
          end_px,
        )
      None => fail("expected a plain linear gradient sampler")
    }
    assert_transparent_span_row_matches_scalar_reference(
      paint,
      destination,
      3,
      left,
      right,
      (span_0, span_1),
    )
    assert_true(fast.get_dirty_region().bounds() == expected)
  }
}

///|
test "transparent gradient span row rejected segments and mixed alpha" {
  let reject_paints : Array[Paint] = [
    Paint::new().set_shader(
      PaintShader::linear_gradient(
        x0=8.0,
        y0=0.0,
        x1=16.0,
        y1=0.0,
        start_color=Color::new(r=255, g=0, b=0, a=255),
        end_color=Color::new(r=0, g=255, b=0, a=255),
      ),
    ),
    Paint::new().set_shader(
      PaintShader::linear_gradient(
        x0=-8.0,
        y0=0.0,
        x1=8.0,
        y1=0.0,
        start_color=Color::new(r=255, g=0, b=0, a=255),
        end_color=Color::new(r=0, g=255, b=0, a=255),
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
  let transparent = gradient_transparent_destination_fixture(16, 8, 67)
  for paint in reject_paints {
    assert_transparent_span_row_matches_scalar_reference(
      paint,
      transparent,
      3,
      0,
      16,
      (0.0, 16.0),
    )
    assert_transparent_span_row_matches_scalar_reference(
      paint,
      transparent,
      3,
      0,
      16,
      (1.25, 14.75),
    )
  }
  let opaque_paint = Paint::new().set_shader(
    PaintShader::linear_gradient(
      x0=0.0,
      y0=0.0,
      x1=16.0,
      y1=0.0,
      start_color=Color::new(r=255, g=0, b=0, a=255),
      end_color=Color::new(r=0, g=255, b=0, a=255),
    ),
  )
  for
    (first_alpha, later_alpha) in [
      (0, 128),
      (0, 255),
      (1, 0),
      (128, 0),
      (254, 0),
      (255, 0),
    ] {
    let mixed = gradient_transparent_destination_fixture(16, 8, 67)
    for px in 0..<16 {
      let pixel = mixed.get_pixel(px, 3)
      let alpha = if px == 0 {
        first_alpha
      } else if px == 5 {
        later_alpha
      } else {
        0
      }
      mixed.set_pixel(
        px,
        3,
        Color::new(r=pixel.r, g=pixel.g, b=pixel.b, a=alpha.to_byte()),
      )
    }
    assert_transparent_span_row_matches_scalar_reference(
      opaque_paint,
      mixed,
      3,
      0,
      16,
      (0.0, 16.0),
    )
  }
  for alpha in [1, 128, 254, 255] {
    let uniform = gradient_transparent_destination_fixture(16, 8, 67)
    for px in 0..<16 {
      let pixel = uniform.get_pixel(px, 3)
      uniform.set_pixel(
        px,
        3,
        Color::new(r=pixel.r, g=pixel.g, b=pixel.b, a=alpha.to_byte()),
      )
    }
    assert_transparent_span_row_matches_scalar_reference(
      opaque_paint,
      uniform,
      3,
      0,
      16,
      (0.0, 16.0),
    )
  }
}

///|
test "transparent gradient coverage row matches scalar reference and dirty bounds" {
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
  let destination = gradient_transparent_destination_fixture(16, 8, 41)
  let cover : Array[Double] = [
    0.0, 0.75, 1.0, 1.0, 0.0, 1.0, 1.0, 1.25, 0.25, 1.0, 0.5, 1.0, 1.0, 1.0, 0.0,
    0.1,
  ]
  assert_gradient_coverage_row_matches_reference(
    paint,
    destination,
    Transform::identity(),
    3,
    0,
    cover,
    0,
    16,
  )
  let full_row = canvas_with_gradient_destination(destination)
  full_row.set_transform(Transform::identity())
  full_row.clear_dirty_region()
  let sampler = full_row.paint_sampler(paint)
  full_row.blend_coverage_row(paint, sampler, None, 3, 0, cover, 0, 16)
  assert_true(
    full_row.get_dirty_region().bounds() ==
    Some(PixelRect::new(x=1, y=3, width=15, height=1)),
  )
  assert_gradient_coverage_row_matches_reference(
    paint,
    destination,
    Transform::identity(),
    3,
    0,
    cover,
    2,
    14,
  )
  let clipped = canvas_with_gradient_destination(destination)
  clipped.set_transform(Transform::identity())
  clipped.clear_dirty_region()
  let clipped_sampler = clipped.paint_sampler(paint)
  clipped.blend_coverage_row(paint, clipped_sampler, None, 3, 0, cover, 2, 14)
  assert_true(
    clipped.get_dirty_region().bounds() ==
    Some(PixelRect::new(x=2, y=3, width=12, height=1)),
  )
  let edge_only : Array[Double] = [
    0.0, 0.0, 0.5, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
  ]
  assert_gradient_coverage_row_matches_reference(
    paint,
    destination,
    Transform::identity(),
    3,
    0,
    edge_only,
    0,
    16,
  )
  let edge_canvas = canvas_with_gradient_destination(destination)
  edge_canvas.set_transform(Transform::identity())
  edge_canvas.clear_dirty_region()
  let edge_sampler = edge_canvas.paint_sampler(paint)
  edge_canvas.blend_coverage_row(
    paint,
    edge_sampler,
    None,
    3,
    0,
    edge_only,
    0,
    16,
  )
  assert_true(
    edge_canvas.get_dirty_region().bounds() ==
    Some(PixelRect::new(x=2, y=3, width=1, height=1)),
  )
  assert_true(edge_canvas.get_pixmap().get_pixel(2, 3).a.to_int() == 128)
  let empty_cover : Array[Double] = Array::make(16, 0.0)
  assert_gradient_coverage_row_matches_reference(
    paint,
    destination,
    Transform::identity(),
    3,
    0,
    empty_cover,
    0,
    16,
  )
  let empty_canvas = canvas_with_gradient_destination(destination)
  empty_canvas.set_transform(Transform::identity())
  empty_canvas.clear_dirty_region()
  let empty_sampler = empty_canvas.paint_sampler(paint)
  empty_canvas.blend_coverage_row(
    paint,
    empty_sampler,
    None,
    3,
    0,
    empty_cover,
    0,
    16,
  )
  assert_true(empty_canvas.get_dirty_region().bounds() is None)
  assert_buffers_equal(empty_canvas.get_pixmap().pixels, destination.pixels)
}

///|
test "transparent gradient coverage row rejected segments keep scalar bounds" {
  let all_ones : Array[Double] = Array::make(16, 1.0)
  let reject_paints : Array[Paint] = [
    Paint::new().set_shader(
      PaintShader::linear_gradient(
        x0=8.0,
        y0=0.0,
        x1=16.0,
        y1=0.0,
        start_color=Color::new(r=255, g=0, b=0, a=255),
        end_color=Color::new(r=0, g=255, b=0, a=255),
      ),
    ),
    Paint::new().set_shader(
      PaintShader::linear_gradient(
        x0=-8.0,
        y0=0.0,
        x1=8.0,
        y1=0.0,
        start_color=Color::new(r=255, g=0, b=0, a=255),
        end_color=Color::new(r=0, g=255, b=0, a=255),
      ),
    ),
    Paint::new().set_shader(
      PaintShader::linear_gradient(
        x0=8.0,
        y0=0.0,
        x1=0.0,
        y1=0.0,
        start_color=Color::new(r=255, g=0, b=0, a=255),
        end_color=Color::new(r=0, g=255, b=0, a=255),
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
  let destination = gradient_transparent_destination_fixture(16, 8, 23)
  for paint in reject_paints {
    assert_gradient_coverage_row_matches_reference(
      paint,
      destination,
      Transform::identity(),
      3,
      0,
      all_ones,
      0,
      16,
    )
  }
  for paint in reject_paints {
    let canvas = canvas_with_gradient_destination(destination)
    canvas.set_transform(Transform::identity())
    canvas.clear_dirty_region()
    let sampler = canvas.paint_sampler(paint)
    canvas.blend_coverage_row(paint, sampler, None, 3, 0, all_ones, 0, 16)
    assert_true(
      canvas.get_dirty_region().bounds() ==
      Some(PixelRect::new(x=0, y=3, width=16, height=1)),
    )
  }
  let partial : Array[Double] = [
    0.0, 0.1, 0.25, 0.5, 0.75, 1.0, 1.0, 0.9, 0.5, 1.0, 1.0, 0.0, 0.3, 0.6, 1.0,
    1.0,
  ]
  assert_gradient_coverage_row_matches_reference(
    Paint::new().set_shader(
      PaintShader::linear_gradient(
        x0=0.0,
        y0=0.0,
        x1=16.0,
        y1=0.0,
        start_color=Color::new(r=255, g=0, b=0, a=255),
        end_color=Color::new(r=0, g=255, b=0, a=255),
      ),
    ),
    destination,
    Transform::identity(),
    3,
    0,
    partial,
    0,
    16,
  )
}

///|
test "transparent gradient coverage row mixed alpha keeps scalar behavior" {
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
  let cover : Array[Double] = Array::make(16, 1.0)
  for
    (first_alpha, later_alpha) in [
      (0, 1),
      (0, 128),
      (0, 254),
      (0, 255),
      (1, 0),
      (128, 0),
      (254, 0),
      (255, 0),
    ] {
    let destination = gradient_transparent_destination_fixture(16, 8, 67)
    for px in 0..<16 {
      let pixel = destination.get_pixel(px, 3)
      let alpha = if px == 0 {
        first_alpha
      } else if px == 7 {
        later_alpha
      } else {
        0
      }
      destination.set_pixel(
        px,
        3,
        Color::new(r=pixel.r, g=pixel.g, b=pixel.b, a=alpha.to_byte()),
      )
    }
    assert_gradient_coverage_row_matches_reference(
      paint,
      destination,
      Transform::identity(),
      3,
      0,
      cover,
      0,
      16,
    )
  }
  for alpha in [1, 128, 254, 255] {
    let destination = gradient_transparent_destination_fixture(16, 8, 67)
    for px in 0..<16 {
      let pixel = destination.get_pixel(px, 3)
      destination.set_pixel(
        px,
        3,
        Color::new(r=pixel.r, g=pixel.g, b=pixel.b, a=alpha.to_byte()),
      )
    }
    assert_gradient_coverage_row_matches_reference(
      paint,
      destination,
      Transform::identity(),
      3,
      0,
      cover,
      0,
      16,
    )
  }
}

///|
test "transparent gradient coverage row randomized differential fuzz" {
  let spreads : Array[PaintShaderSpread] = [Clamp, Repeat, Mirror, Decal]
  let coverage_levels : Array[Double] = [
    -0.25, 0.0, 0.05, 0.25, 0.5, 0.75, 0.999, 1.0, 1.0, 1.0, 1.25,
  ]
  let mut state = 135792468
  for case_index in 0..<240 {
    let (s1, state1) = transparent_kernel_next_random(state)
    state = state1
    let (s2, state2) = transparent_kernel_next_random(state)
    state = state2
    let (s3, state3) = transparent_kernel_next_random(state)
    state = state3
    let (s4, state4) = transparent_kernel_next_random(state)
    state = state4
    let (s5, state5) = transparent_kernel_next_random(state)
    state = state5
    let (s6, state6) = transparent_kernel_next_random(state)
    state = state6
    let (s7, state7) = transparent_kernel_next_random(state)
    state = state7
    let (s8, state8) = transparent_kernel_next_random(state)
    state = state8
    let (s9, state9) = transparent_kernel_next_random(state)
    state = state9
    let (s10, state10) = transparent_kernel_next_random(state)
    state = state10
    let width = 24
    let y = 1 + transparent_kernel_mod(s1, 3)
    let left = 1 + transparent_kernel_mod(s2, 4)
    let right = width - left
    let row_width = right - left
    let first = left + transparent_kernel_mod(s3, row_width - 1)
    let end = first + 1 + transparent_kernel_mod(s4, right - first)
    let cover : Array[Double] = []
    for _ in 0..<row_width {
      let (draw, next_state) = transparent_kernel_next_random(state)
      state = next_state
      cover.push(
        coverage_levels[transparent_kernel_mod(draw, coverage_levels.length())],
      )
    }
    let spread_index = if transparent_kernel_mod(s5, 10) < 8 {
      0
    } else {
      1 + transparent_kernel_mod(s6, 3)
    }
    let opaque_endpoints = transparent_kernel_mod(s7, 4) != 0
    let start_alpha = if opaque_endpoints {
      255
    } else {
      transparent_kernel_mod(s7, 256)
    }
    let end_alpha = if opaque_endpoints {
      255
    } else {
      transparent_kernel_mod(s8, 256)
    }
    let paint = Paint::new().set_shader(
      PaintShader::linear_gradient(
        x0=(transparent_kernel_mod(s5, 61).to_double() - 28.0) / 2.0,
        y0=(transparent_kernel_mod(s6, 41).to_double() - 18.0) / 2.0,
        x1=(transparent_kernel_mod(s7, 61).to_double() - 28.0) / 2.0,
        y1=(transparent_kernel_mod(s8, 41).to_double() - 18.0) / 2.0,
        start_color=Color::new(
          r=transparent_kernel_mod(s1, 256).to_byte(),
          g=transparent_kernel_mod(s2, 256).to_byte(),
          b=transparent_kernel_mod(s3, 256).to_byte(),
          a=start_alpha.to_byte(),
        ),
        end_color=Color::new(
          r=transparent_kernel_mod(s4, 256).to_byte(),
          g=transparent_kernel_mod(s5, 256).to_byte(),
          b=transparent_kernel_mod(s6, 256).to_byte(),
          a=end_alpha.to_byte(),
        ),
        spread=spreads[spread_index],
      ),
    )
    let destination = gradient_transparent_destination_fixture(
      width, 4, case_index,
    )
    let alpha_mode = transparent_kernel_mod(s9, 6)
    if alpha_mode >= 1 && alpha_mode <= 4 {
      let alpha = match alpha_mode {
        1 => 1
        2 => 128
        3 => 254
        _ => 255
      }
      for px in 0..<width {
        let pixel = destination.get_pixel(px, y)
        destination.set_pixel(
          px,
          y,
          Color::new(r=pixel.r, g=pixel.g, b=pixel.b, a=alpha.to_byte()),
        )
      }
    } else if alpha_mode == 5 {
      for px in [left + transparent_kernel_mod(s10, row_width), 7, 17] {
        let pixel = destination.get_pixel(px, y)
        destination.set_pixel(
          px,
          y,
          Color::new(
            r=pixel.r,
            g=pixel.g,
            b=pixel.b,
            a=transparent_kernel_mod(s10 + px, 255).to_byte(),
          ),
        )
      }
    }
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
