///|
fn l2ms_byte(value : Int32) -> Byte {
  value.to_byte()
}

///|
fn l2ms_random_next(state : Int32) -> (Int32, Int32) {
  let next = (state * 137 + 271) % 65521
  (next, next)
}

///|
fn l2ms_mod(value : Int32, modulus : Int32) -> Int32 {
  let remainder = value % modulus
  if remainder < 0 {
    remainder + modulus
  } else {
    remainder
  }
}

///|
fn l2ms_set_alpha(pixmap : Pixmap, x : Int32, y : Int32, alpha : Int32) -> Unit {
  let pixels = pixmap.get_pixels()
  pixels[(y * pixmap.get_width() + x) * 4 + 3] = l2ms_byte(alpha)
}

///|
fn l2ms_opaque_pixmap(width : Int32, height : Int32, seed : Int32) -> Pixmap {
  let pixmap = Pixmap::new(width, height)
  let pixels = pixmap.get_pixels()
  for i in 0..<(width * height) {
    let idx = i * 4
    pixels[idx] = l2ms_byte((i * 37 + seed * 53 + 7) % 256)
    pixels[idx + 1] = l2ms_byte((i * 61 + seed * 29 + 19) % 256)
    pixels[idx + 2] = l2ms_byte((i * 83 + seed * 17 + 43) % 256)
    pixels[idx + 3] = l2ms_byte(255)
  }
  pixmap
}

///|
fn l2ms_random_source_pixmap(
  width : Int32,
  height : Int32,
  seed : Int32,
) -> Pixmap {
  let pixmap = Pixmap::new(width, height)
  let pixels = pixmap.get_pixels()
  let mut state = seed
  for i in 0..<(width * height) {
    let idx = i * 4
    let (s1, ns1) = l2ms_random_next(state)
    state = ns1
    let (s2, ns2) = l2ms_random_next(state)
    state = ns2
    let (s3, ns3) = l2ms_random_next(state)
    state = ns3
    let (s4, ns4) = l2ms_random_next(state)
    state = ns4
    pixels[idx] = l2ms_byte(s1 % 256)
    pixels[idx + 1] = l2ms_byte(s2 % 256)
    pixels[idx + 2] = l2ms_byte(s3 % 256)
    pixels[idx + 3] = l2ms_byte(if i % 7 == 0 { 0 } else { s4 % 256 })
  }
  pixmap
}

///|
fn l2ms_random_destination_pixmap(
  width : Int32,
  height : Int32,
  seed : Int32,
  opaque_dst : Bool,
) -> Pixmap {
  let pixmap = Pixmap::new(width, height)
  let pixels = pixmap.get_pixels()
  let mut state = seed
  for i in 0..<(width * height) {
    let idx = i * 4
    let (s1, ns1) = l2ms_random_next(state)
    state = ns1
    let (s2, ns2) = l2ms_random_next(state)
    state = ns2
    let (s3, ns3) = l2ms_random_next(state)
    state = ns3
    let (s4, ns4) = l2ms_random_next(state)
    state = ns4
    pixels[idx] = l2ms_byte(s1 % 256)
    pixels[idx + 1] = l2ms_byte(s2 % 256)
    pixels[idx + 2] = l2ms_byte(s3 % 256)
    pixels[idx + 3] = l2ms_byte(if opaque_dst { 255 } else { s4 % 254 })
  }
  pixmap
}

///|
fn l2ms_canvas_from(pixmap : Pixmap) -> Canvas {
  let canvas = Canvas::new(pixmap.get_width(), pixmap.get_height())
  let dst = canvas.get_pixmap().get_pixels()
  let src = pixmap.get_pixels()
  FixedArray::unsafe_blit(dst, 0, src, 0, src.length())
  canvas
}

///|
fn l2ms_copy_bytes(pixels : FixedArray[Byte]) -> FixedArray[Byte] {
  let copy : FixedArray[Byte] = FixedArray::make(pixels.length(), 0)
  FixedArray::unsafe_blit(copy, 0, pixels, 0, pixels.length())
  copy
}

///|
fn l2ms_assert_bytes_equal(
  actual : FixedArray[Byte],
  expected : FixedArray[Byte],
  label : String,
) -> Unit raise {
  assert_true(actual.length() == expected.length())
  for i in 0..<actual.length() {
    if actual[i] != expected[i] {
      fail(
        "\{label}: byte \{i} differs: \{actual[i].to_int()} != \{expected[i].to_int()}",
      )
    }
  }
}

///|
fn l2ms_assert_canvas_match(
  actual : Canvas,
  expected : Canvas,
  label : String,
) -> Unit raise {
  l2ms_assert_bytes_equal(
    actual.get_pixmap().get_pixels(),
    expected.get_pixmap().get_pixels(),
    "\{label} pixels",
  )
  assert_eq(
    actual.get_dirty_region().get_rect_count(),
    expected.get_dirty_region().get_rect_count(),
  )
  assert_true(
    actual.get_dirty_region().bounds() == expected.get_dirty_region().bounds(),
  )
}

///|
fn l2ms_bytes_equal(left : FixedArray[Byte], right : FixedArray[Byte]) -> Bool {
  if left.length() != right.length() {
    return false
  }
  for i in 0..<left.length() {
    if left[i] != right[i] {
      return false
    }
  }
  true
}

///|
fn l2ms_set_clips(
  canvas : Canvas,
  clip_rect : Rect?,
  damage_clip : Rect?,
) -> Unit {
  match clip_rect {
    Some(rect) => canvas.set_clip_rect(rect)
    None => ()
  }
  match damage_clip {
    Some(rect) => canvas.set_damage_clip(rect)
    None => canvas.clear_damage_clip()
  }
}

///|
/// Try the native entry on an independent canvas, then compare final bytes
/// and dirty bounds with the unchanged draw_pixmap_rect reference. Misses must
/// leave the destination and dirty region untouched before the fallback runs.
fn l2ms_assert_attempt(
  destination : Pixmap,
  src : Pixmap,
  src_rect : PixelRect,
  x : Int32,
  y : Int32,
  paint : Paint,
  expected_taken : Bool,
  clip_rect : Rect?,
  damage_clip : Rect?,
  label : String,
) -> Bool raise {
  let fast = l2ms_canvas_from(destination)
  let reference = l2ms_canvas_from(destination)
  l2ms_set_clips(fast, clip_rect, damage_clip)
  l2ms_set_clips(reference, clip_rect, damage_clip)
  fast.clear_dirty_region()
  reference.clear_dirty_region()
  let before_pixels = l2ms_copy_bytes(fast.get_pixmap().get_pixels())
  let before_bounds = fast.get_dirty_region().bounds()
  let taken = fast.try_layer_multiply_screen_composite(
    src, src_rect, x, y, paint,
  )
  assert_eq(taken, expected_taken)
  if !taken {
    l2ms_assert_bytes_equal(
      fast.get_pixmap().get_pixels(),
      before_pixels,
      "\{label} pre-fallback",
    )
    assert_true(fast.get_dirty_region().bounds() == before_bounds)
    fast.draw_pixmap_rect(src, src_rect, x, y, paint)
  }
  reference.draw_pixmap_rect(src, src_rect, x, y, paint)
  l2ms_assert_canvas_match(fast, reference, label)
  taken
}

///|
fn l2ms_blended_scalar(src : Int32, dst : Int32, is_screen : Bool) -> Int32 {
  let numerator = if is_screen {
    (255 - src) * (255 - dst) + 127
  } else {
    src * dst + 127
  }
  let product = clamp_byte(numerator / 255).to_int()
  if is_screen {
    255 - product
  } else {
    product
  }
}

///|
fn l2ms_channel_scalar(
  src : Int32,
  dst : Int32,
  sa : Int32,
  is_screen : Bool,
) -> Int32 {
  let blended = l2ms_blended_scalar(src, dst, is_screen)
  let numerator = blended * sa + dst * (255 - sa) + 127
  clamp_byte(numerator / 255).to_int()
}

///|
fn l2ms_raw_standard(
  dst : FixedArray[Byte],
  src : FixedArray[Byte],
  lut : FixedArray[Byte],
  dirty : FixedArray[Byte],
  dst_width : Int32,
  dst_height : Int32,
  src_width : Int32,
  src_height : Int32,
  src_x : Int32,
  src_y : Int32,
  x_start : Int32,
  y_start : Int32,
  x_end : Int32,
  y_end : Int32,
  is_screen : Int32,
) -> Int32 {
  composite_kernel_try(
    dst,
    src,
    lut,
    dirty,
    dst.length(),
    src.length(),
    lut.length(),
    dirty.length(),
    dst_width,
    dst_height,
    dst_width * 4,
    src_width,
    src_height,
    src_width * 4,
    src_x,
    src_y,
    x_start,
    y_start,
    x_end,
    y_end,
    is_screen,
  )
}

///|
fn l2ms_dirty_i32(dirty : FixedArray[Byte], offset : Int32) -> Int32 {
  composite_dirty_i32_le(dirty, offset)
}

///|
test "composite kernel formulas and SSE2 division are exhaustive" {
  let table = blend_byte_product_table()
  assert_eq(table.length(), 65536)
  for n in 0..<65153 {
    let quotient = n / 255
    if (n * 32897) >> 23 != quotient {
      fail("magic division differs at numerator \{n}")
    }
    if quotient > 255 || clamp_byte(quotient).to_int() != quotient {
      fail("clamped division differs at numerator \{n}")
    }
  }
  let mut max_product_numerator = 0
  let mut max_lerp_numerator = 0
  for a in 0..<256 {
    for b in 0..<256 {
      let multiply_numerator = a * b + 127
      let screen_numerator = (255 - a) * (255 - b) + 127
      if multiply_numerator > max_product_numerator {
        max_product_numerator = multiply_numerator
      }
      if screen_numerator > max_product_numerator {
        max_product_numerator = screen_numerator
      }
      let multiply_reference = table[a * 256 + b].to_int()
      let screen_reference = 255 - table[(255 - a) * 256 + (255 - b)].to_int()
      let multiply_scalar = l2ms_blended_scalar(a, b, false)
      let screen_scalar = l2ms_blended_scalar(a, b, true)
      if multiply_scalar != multiply_reference {
        fail("Multiply product differs at (\{a}, \{b})")
      }
      if screen_scalar != screen_reference {
        fail("Screen product differs at (\{a}, \{b})")
      }
      for sa in 0..<256 {
        let inverse = 255 - sa
        let multiply_n = multiply_scalar * sa + b * inverse + 127
        let screen_n = screen_scalar * sa + b * inverse + 127
        if multiply_n != multiply_reference * sa + b * inverse + 127 {
          fail("Multiply lerp numerator differs at (\{a}, \{b}, \{sa})")
        }
        if screen_n != screen_reference * sa + b * inverse + 127 {
          fail("Screen lerp numerator differs at (\{a}, \{b}, \{sa})")
        }
        if multiply_n > max_lerp_numerator {
          max_lerp_numerator = multiply_n
        }
        if screen_n > max_lerp_numerator {
          max_lerp_numerator = screen_n
        }
        if (multiply_n * 32897) >> 23 != multiply_n / 255 ||
          clamp_byte(multiply_n / 255).to_int() !=
          clamp_byte((multiply_reference * sa + b * inverse + 127) / 255).to_int() {
          fail("Multiply lerp differs at (\{a}, \{b}, \{sa})")
        }
        if (screen_n * 32897) >> 23 != screen_n / 255 ||
          clamp_byte(screen_n / 255).to_int() !=
          clamp_byte((screen_reference * sa + b * inverse + 127) / 255).to_int() {
          fail("Screen lerp differs at (\{a}, \{b}, \{sa})")
        }
      }
    }
  }
  assert_eq(max_product_numerator, 65152)
  assert_eq(max_lerp_numerator, 65152)
}

///|
test "composite kernel matches reference for every byte pair" {
  let width = 256
  let height = 256
  let src = Pixmap::new(width, height)
  let dst = l2ms_opaque_pixmap(width, height, 11)
  let src_pixels = src.get_pixels()
  let dst_pixels = dst.get_pixels()
  for y in 0..<height {
    for x in 0..<width {
      let idx = (y * width + x) * 4
      src_pixels[idx] = l2ms_byte(x)
      src_pixels[idx + 1] = l2ms_byte(y)
      src_pixels[idx + 2] = l2ms_byte(x)
      src_pixels[idx + 3] = l2ms_byte(255)
      dst_pixels[idx] = l2ms_byte(y)
      dst_pixels[idx + 1] = l2ms_byte(x)
      dst_pixels[idx + 2] = l2ms_byte(y)
      dst_pixels[idx + 3] = l2ms_byte(255)
    }
  }
  let rect = PixelRect::new(x=0, y=0, width~, height~)
  for mode in [Multiply, Screen] {
    let paint = Paint::new().set_blend_mode(mode).set_opacity(1.0)
    ignore(
      l2ms_assert_attempt(
        dst,
        src,
        rect,
        0,
        0,
        paint,
        true,
        None,
        None,
        "all byte pairs",
      ),
    )
  }
}

///|
test "composite kernel channel extremes opacity and alpha cases" {
  let width = 256
  let src = Pixmap::new(width, 1)
  let dst = l2ms_opaque_pixmap(width, 1, 37)
  let channels = [0, 1, 127, 254, 255]
  for x in 0..<width {
    let idx = x * 4
    let src_pixels = src.get_pixels()
    src_pixels[idx] = l2ms_byte(channels[x % 5])
    src_pixels[idx + 1] = l2ms_byte(channels[(5 - x % 5) % 5])
    src_pixels[idx + 2] = l2ms_byte(channels[(x + 2) % 5])
    src_pixels[idx + 3] = l2ms_byte(x)
  }
  let rect = PixelRect::new(x=0, y=0, width~, height=1)
  for mode in [Multiply, Screen] {
    let paint = Paint::new().set_blend_mode(mode).set_opacity(1.0)
    ignore(
      l2ms_assert_attempt(
        dst,
        src,
        rect,
        0,
        0,
        paint,
        true,
        None,
        None,
        "alpha sweep",
      ),
    )
  }

  let fixture_src = l2ms_random_source_pixmap(7, 5, 29)
  let fixture_dst = l2ms_opaque_pixmap(7, 5, 53)
  let fixture_rect = PixelRect::new(x=0, y=0, width=7, height=5)
  let nan = 0.0 / 0.0
  for opacity in [nan, -1.0, 0.0, 0.37, 0.63, 1.0, 2.0] {
    for mode in [Multiply, Screen] {
      let paint = Paint::new().set_blend_mode(mode).set_opacity(opacity)
      ignore(
        l2ms_assert_attempt(
          fixture_dst,
          fixture_src,
          fixture_rect,
          0,
          0,
          paint,
          true,
          None,
          None,
          "opacity table",
        ),
      )
    }
  }

  let nan_lut = source_alpha_lut(nan)
  let negative_lut = source_alpha_lut(-1.0)
  let over_one_lut = source_alpha_lut(2.0)
  for a in 0..<256 {
    assert_eq(nan_lut[a].to_int(), 0)
    assert_eq(negative_lut[a].to_int(), 0)
    assert_eq(over_one_lut[a].to_int(), a)
  }
}

///|
test "composite kernel clipping offsets cropping tails and empty rectangles" {
  let src = l2ms_opaque_pixmap(9, 7, 13)
  let dst = l2ms_opaque_pixmap(12, 10, 41)
  let paint = Paint::new().set_blend_mode(Multiply).set_opacity(0.63)
  ignore(
    l2ms_assert_attempt(
      dst,
      src,
      PixelRect::new(x=0, y=0, width=9, height=7),
      -2,
      1,
      paint,
      true,
      None,
      None,
      "offset clipped destination",
    ),
  )
  ignore(
    l2ms_assert_attempt(
      dst,
      src,
      PixelRect::new(x=-4, y=-3, width=8, height=8),
      3,
      2,
      paint,
      true,
      None,
      None,
      "cropped source offsets",
    ),
  )
  ignore(
    l2ms_assert_attempt(
      dst,
      src,
      PixelRect::new(x=5, y=0, width=10, height=7),
      1,
      0,
      paint,
      true,
      None,
      None,
      "source rect wider than source",
    ),
  )
  ignore(
    l2ms_assert_attempt(
      dst,
      src,
      PixelRect::new(x=6, y=5, width=8, height=8),
      4,
      3,
      paint,
      true,
      None,
      None,
      "cropped lower-right",
    ),
  )
  ignore(
    l2ms_assert_attempt(
      dst,
      src,
      PixelRect::new(x=6, y=5, width=8, height=8),
      12,
      8,
      paint,
      false,
      None,
      None,
      "cropped rect outside destination",
    ),
  )
  ignore(
    l2ms_assert_attempt(
      dst,
      src,
      PixelRect::new(x=0, y=0, width=0, height=5),
      0,
      0,
      paint,
      false,
      None,
      None,
      "empty source rect",
    ),
  )
  ignore(
    l2ms_assert_attempt(
      dst,
      src,
      PixelRect::new(x=12, y=0, width=2, height=2),
      0,
      0,
      paint,
      false,
      None,
      None,
      "source rect outside source",
    ),
  )

  let empty_src = Pixmap::new(0, 0)
  ignore(
    l2ms_assert_attempt(
      dst,
      empty_src,
      PixelRect::new(x=0, y=0, width=1, height=1),
      0,
      0,
      paint,
      false,
      None,
      None,
      "empty source pixmap",
    ),
  )

  let clip_paint = Paint::new().set_blend_mode(Screen).set_opacity(0.7)
  ignore(
    l2ms_assert_attempt(
      dst,
      src,
      PixelRect::new(x=0, y=0, width=9, height=7),
      1,
      1,
      clip_paint,
      true,
      Some(Rect::new(x=2.0, y=2.0, width=3.0, height=2.0)),
      None,
      "canvas clip column rows",
    ),
  )
  ignore(
    l2ms_assert_attempt(
      dst,
      src,
      PixelRect::new(x=0, y=0, width=9, height=7),
      1,
      1,
      clip_paint,
      false,
      Some(Rect::new(x=13.0, y=0.0, width=2.0, height=2.0)),
      None,
      "canvas clip outside",
    ),
  )
  ignore(
    l2ms_assert_attempt(
      dst,
      src,
      PixelRect::new(x=0, y=0, width=9, height=7),
      0,
      0,
      clip_paint,
      true,
      None,
      Some(Rect::new(x=1.0, y=2.0, width=4.0, height=3.0)),
      "damage clip",
    ),
  )
  ignore(
    l2ms_assert_attempt(
      dst,
      src,
      PixelRect::new(x=0, y=0, width=9, height=7),
      0,
      0,
      clip_paint,
      false,
      None,
      Some(Rect::new(x=0.0, y=11.0, width=4.0, height=2.0)),
      "damage clip outside",
    ),
  )
  ignore(
    l2ms_assert_attempt(
      dst,
      src,
      PixelRect::new(x=0, y=0, width=9, height=7),
      0,
      0,
      clip_paint,
      true,
      Some(Rect::new(x=3.0, y=0.0, width=1.0, height=6.0)),
      None,
      "narrow column clip",
    ),
  )

  for width in [1, 3, 5, 7, 9] {
    for height in [1, 2, 3] {
      let tail_src = l2ms_opaque_pixmap(width, height, width * 7 + height)
      let tail_dst = l2ms_opaque_pixmap(width, height, width * 11 + height * 3)
      let tail_rect = PixelRect::new(x=0, y=0, width~, height~)
      for mode in [Multiply, Screen] {
        let tail_paint = Paint::new().set_blend_mode(mode).set_opacity(0.37)
        ignore(
          l2ms_assert_attempt(
            tail_dst,
            tail_src,
            tail_rect,
            0,
            0,
            tail_paint,
            true,
            None,
            None,
            "odd tail",
          ),
        )
      }
    }
  }
}

///|
test "composite kernel rejects mixed destination alpha before writes" {
  let src = l2ms_opaque_pixmap(5, 2, 7)
  let rect = PixelRect::new(x=0, y=0, width=5, height=2)
  for mode in [Multiply, Screen] {
    let paint = Paint::new().set_blend_mode(mode).set_opacity(1.0)
    for position in [0, 2, 4] {
      for bad_alpha in [254, 0, 1, 128] {
        let dst = l2ms_opaque_pixmap(5, 2, 31)
        l2ms_set_alpha(dst, position, 0, bad_alpha)
        let fast = l2ms_canvas_from(dst)
        let reference = l2ms_canvas_from(dst)
        fast.mark_dirty_bounds(0, 1, 1, 2)
        reference.mark_dirty_bounds(0, 1, 1, 2)
        let before_pixels = l2ms_copy_bytes(fast.get_pixmap().get_pixels())
        let before_bounds = fast.get_dirty_region().bounds()
        let taken = fast.try_layer_multiply_screen_composite(
          src, rect, 0, 0, paint,
        )
        assert_true(!taken)
        l2ms_assert_bytes_equal(
          fast.get_pixmap().get_pixels(),
          before_pixels,
          "mixed alpha snapshot",
        )
        assert_true(fast.get_dirty_region().bounds() == before_bounds)
        fast.draw_pixmap_rect(src, rect, 0, 0, paint)
        reference.draw_pixmap_rect(src, rect, 0, 0, paint)
        l2ms_assert_canvas_match(fast, reference, "mixed alpha fallback")
      }
    }
  }
}

///|
test "composite kernel dirty rectangle matches reference" {
  let rect = PixelRect::new(x=0, y=0, width=5, height=6)
  let paint = Paint::new().set_blend_mode(Multiply).set_opacity(1.0)
  let dst = l2ms_opaque_pixmap(5, 6, 23)

  let no_writes = l2ms_opaque_pixmap(5, 6, 7)
  for y in 0..<6 {
    for x in 0..<5 {
      l2ms_set_alpha(no_writes, x, y, 0)
    }
  }
  ignore(
    l2ms_assert_attempt(
      dst,
      no_writes,
      rect,
      0,
      0,
      paint,
      true,
      None,
      None,
      "no writes",
    ),
  )
  let no_write_canvas = l2ms_canvas_from(dst)
  no_write_canvas.clear_dirty_region()
  assert_true(
    no_write_canvas.try_layer_multiply_screen_composite(
      no_writes, rect, 0, 0, paint,
    ),
  )
  assert_true(no_write_canvas.get_dirty_region().bounds() is None)

  let separated = l2ms_opaque_pixmap(5, 6, 9)
  for y in 0..<6 {
    for x in 0..<5 {
      l2ms_set_alpha(separated, x, y, if y == 1 || y == 5 { 255 } else { 0 })
    }
  }
  ignore(
    l2ms_assert_attempt(
      dst,
      separated,
      rect,
      0,
      0,
      paint,
      true,
      None,
      None,
      "separated rows",
    ),
  )
  let separated_canvas = l2ms_canvas_from(dst)
  separated_canvas.clear_dirty_region()
  assert_true(
    separated_canvas.try_layer_multiply_screen_composite(
      separated, rect, 0, 0, paint,
    ),
  )
  assert_true(
    separated_canvas.get_dirty_region().bounds() ==
    Some(PixelRect::new(x=0, y=1, width=5, height=5)),
  )

  let one_pixel = l2ms_opaque_pixmap(5, 6, 31)
  let columns = [2, 1, 3, 1, 2, 2]
  for y in 0..<6 {
    for x in 0..<5 {
      l2ms_set_alpha(one_pixel, x, y, 0)
    }
    l2ms_set_alpha(one_pixel, columns[y], y, [37, 128, 255, 1, 254, 128][y])
  }
  ignore(
    l2ms_assert_attempt(
      dst,
      one_pixel,
      rect,
      0,
      0,
      paint,
      true,
      None,
      None,
      "one pixel rows",
    ),
  )
  let one_pixel_canvas = l2ms_canvas_from(dst)
  one_pixel_canvas.clear_dirty_region()
  assert_true(
    one_pixel_canvas.try_layer_multiply_screen_composite(
      one_pixel, rect, 0, 0, paint,
    ),
  )
  assert_true(
    one_pixel_canvas.get_dirty_region().bounds() ==
    Some(PixelRect::new(x=1, y=0, width=3, height=6)),
  )

  let opaque_rows = l2ms_opaque_pixmap(5, 6, 47)
  for y in 0..<6 {
    for x in 0..<5 {
      l2ms_set_alpha(opaque_rows, x, y, if y == 2 || y == 4 { 255 } else { 0 })
    }
  }
  ignore(
    l2ms_assert_attempt(
      dst,
      opaque_rows,
      rect,
      0,
      0,
      paint,
      true,
      None,
      None,
      "opaque rows",
    ),
  )
  let opaque_canvas = l2ms_canvas_from(dst)
  opaque_canvas.clear_dirty_region()
  assert_true(
    opaque_canvas.try_layer_multiply_screen_composite(
      opaque_rows, rect, 0, 0, paint,
    ),
  )
  assert_true(
    opaque_canvas.get_dirty_region().bounds() ==
    Some(PixelRect::new(x=0, y=2, width=5, height=3)),
  )
}

///|
test "composite kernel raw entry matches reference" {
  let src = l2ms_random_source_pixmap(5, 4, 29)
  let dst = l2ms_opaque_pixmap(5, 4, 53)
  for opacity in [0.0, 0.37, 1.0] {
    let lut = source_alpha_lut(opacity)
    for mode in [Multiply, Screen] {
      let dst_pixels = dst.copy().get_pixels()
      let src_pixels = src.get_pixels()
      let dirty : FixedArray[Byte] = FixedArray::make(16, 0)
      let is_screen = if mode is Screen { 1 } else { 0 }
      let rc = l2ms_raw_standard(
        dst_pixels, src_pixels, lut, dirty, 5, 4, 5, 4, 0, 0, 0, 0, 5, 4, is_screen,
      )
      assert_eq(rc, 1)
      let reference = dst.copy()
      let blended = reference.blend_pixmap_multiply_screen(
        src, 0, 0, 0, 0, 5, 4, opacity, mode,
      )
      l2ms_assert_bytes_equal(
        dst_pixels,
        reference.get_pixels(),
        "raw reference pixels",
      )
      match blended {
        Some(rect) => {
          assert_eq(l2ms_dirty_i32(dirty, 0), rect.x)
          assert_eq(l2ms_dirty_i32(dirty, 4), rect.y)
          assert_eq(l2ms_dirty_i32(dirty, 8), rect.width)
          assert_eq(l2ms_dirty_i32(dirty, 12), rect.height)
        }
        None =>
          for offset in [0, 4, 8, 12] {
            assert_eq(l2ms_dirty_i32(dirty, offset), 0)
          }
      }
    }
  }
}

///|
test "composite kernel raw entry fails closed on invalid inputs" {
  let dst = l2ms_opaque_pixmap(3, 2, 17).get_pixels()
  let src = l2ms_random_source_pixmap(3, 2, 43).get_pixels()
  let lut = source_alpha_lut(1.0)
  let dirty : FixedArray[Byte] = FixedArray::make(16, 0)

  let shared = l2ms_opaque_pixmap(3, 2, 5).get_pixels()
  let shared_before = l2ms_copy_bytes(shared)
  assert_eq(
    l2ms_raw_standard(
      shared, shared, lut, dirty, 3, 2, 3, 2, 0, 0, 0, 0, 3, 2, 0,
    ),
    0,
  )
  l2ms_assert_bytes_equal(shared, shared_before, "src dst overlap")
  assert_eq(l2ms_dirty_i32(dirty, 0), 0)

  let shared_lut : FixedArray[Byte] = FixedArray::make(256, l2ms_byte(255))
  let shared_lut_before = l2ms_copy_bytes(shared_lut)
  let dst_one = l2ms_opaque_pixmap(8, 1, 13).get_pixels()
  assert_eq(
    l2ms_raw_standard(
      dst_one, shared_lut, shared_lut, dirty, 8, 1, 8, 1, 0, 0, 0, 0, 8, 1, 0,
    ),
    0,
  )
  l2ms_assert_bytes_equal(shared_lut, shared_lut_before, "src lut overlap")

  let shared_dirty : FixedArray[Byte] = FixedArray::make(16, l2ms_byte(255))
  let shared_dirty_before = l2ms_copy_bytes(shared_dirty)
  let src_one = FixedArray::make(4, l2ms_byte(255))
  assert_eq(
    composite_kernel_try(
      shared_dirty, src_one, lut, shared_dirty, 4, 4, 256, 16, 1, 1, 4, 1, 1, 4,
      0, 0, 0, 0, 1, 1, 0,
    ),
    0,
  )
  l2ms_assert_bytes_equal(
    shared_dirty, shared_dirty_before, "dst dirty overlap",
  )

  let short_lut = FixedArray::make(255, l2ms_byte(255))
  assert_eq(
    l2ms_raw_standard(
      dst, src, short_lut, dirty, 3, 2, 3, 2, 0, 0, 0, 0, 3, 2, 0,
    ),
    0,
  )
  let nonmonotone = l2ms_copy_bytes(lut)
  nonmonotone[128] = l2ms_byte(1)
  nonmonotone[129] = l2ms_byte(0)
  assert_eq(
    l2ms_raw_standard(
      dst, src, nonmonotone, dirty, 3, 2, 3, 2, 0, 0, 0, 0, 3, 2, 0,
    ),
    0,
  )

  let short_dirty : FixedArray[Byte] = FixedArray::make(15, 0)
  assert_eq(
    l2ms_raw_standard(
      dst, src, lut, short_dirty, 3, 2, 3, 2, 0, 0, 0, 0, 3, 2, 0,
    ),
    0,
  )
  assert_eq(
    l2ms_raw_standard(dst, src, lut, dirty, 3, 2, 3, 2, 0, 0, 0, 0, 3, 2, 2),
    0,
  )
  assert_eq(
    l2ms_raw_standard(dst, src, lut, dirty, 3, 2, 3, 2, 0, 0, 0, 0, 3, 2, -1),
    0,
  )

  let dst_before = l2ms_copy_bytes(dst)
  assert_eq(
    composite_kernel_try(
      dst,
      src,
      lut,
      dirty,
      dst.length() - 1,
      src.length(),
      lut.length(),
      dirty.length(),
      3,
      2,
      12,
      3,
      2,
      12,
      0,
      0,
      0,
      0,
      3,
      2,
      0,
    ),
    0,
  )
  l2ms_assert_bytes_equal(dst, dst_before, "short destination length")
  assert_eq(
    l2ms_raw_standard(dst, src, lut, dirty, 3, 2, 3, 2, 0, 0, 0, 0, 3, 2, 0),
    1,
  )

  let dst_short_before = l2ms_copy_bytes(dst)
  assert_eq(
    composite_kernel_try(
      dst,
      src,
      lut,
      dirty,
      dst.length(),
      src.length(),
      lut.length(),
      dirty.length(),
      3,
      2,
      11,
      3,
      2,
      12,
      0,
      0,
      0,
      0,
      3,
      2,
      0,
    ),
    0,
  )
  l2ms_assert_bytes_equal(dst, dst_short_before, "bad destination stride")
  let src_before = l2ms_copy_bytes(src)
  assert_eq(
    composite_kernel_try(
      dst,
      src,
      lut,
      dirty,
      dst.length(),
      src.length(),
      lut.length(),
      dirty.length(),
      3,
      2,
      12,
      3,
      2,
      11,
      0,
      0,
      0,
      0,
      3,
      2,
      0,
    ),
    0,
  )
  l2ms_assert_bytes_equal(src, src_before, "bad source stride")

  for
    (x0, y0, x1, y1) in [
      (-1, 0, 2, 1),
      (0, 0, 4, 1),
      (0, 2, 2, 2),
      (2, 0, 2, 1),
    ] {
    let dst_rect_before = l2ms_copy_bytes(dst)
    assert_eq(
      l2ms_raw_standard(
        dst, src, lut, dirty, 3, 2, 3, 2, 0, 0, x0, y0, x1, y1, 0,
      ),
      0,
    )
    l2ms_assert_bytes_equal(dst, dst_rect_before, "bad rectangle")
  }

  let dst_offset = l2ms_opaque_pixmap(3, 1, 23).get_pixels()
  let src_small = l2ms_opaque_pixmap(2, 1, 41).get_pixels()
  assert_eq(
    l2ms_raw_standard(
      dst_offset, src_small, lut, dirty, 3, 1, 2, 1, 1, 0, 0, 0, 2, 1, 0,
    ),
    0,
  )
  assert_eq(
    l2ms_raw_standard(
      dst_offset, src_small, lut, dirty, 3, 1, 2, 1, 0, 1, 0, 0, 2, 1, 0,
    ),
    0,
  )
  assert_eq(
    l2ms_raw_standard(
      dst_offset, src_small, lut, dirty, 3, 1, 2, 1, 0, 0, 0, 0, 3, 1, 0,
    ),
    0,
  )

  let bad_alpha_dst = l2ms_opaque_pixmap(3, 1, 19).get_pixels()
  bad_alpha_dst[1 * 4 + 3] = l2ms_byte(254)
  let all_zero_src = l2ms_opaque_pixmap(3, 1, 29).get_pixels()
  all_zero_src[3] = l2ms_byte(0)
  all_zero_src[7] = l2ms_byte(0)
  all_zero_src[11] = l2ms_byte(0)
  let bad_alpha_before = l2ms_copy_bytes(bad_alpha_dst)
  assert_eq(
    l2ms_raw_standard(
      bad_alpha_dst, all_zero_src, lut, dirty, 3, 1, 3, 1, 0, 0, 0, 0, 3, 1, 0,
    ),
    0,
  )
  l2ms_assert_bytes_equal(
    bad_alpha_dst, bad_alpha_before, "preflight skipped alpha",
  )
}

///|
test "composite kernel custom strides and padding boundaries" {
  let width = 3
  let height = 2
  let stride = 16
  let len = 32
  let padding = l2ms_byte(165)
  let dst : FixedArray[Byte] = FixedArray::make(len, padding)
  let src : FixedArray[Byte] = FixedArray::make(len, padding)
  for y in 0..<height {
    for x in 0..<width {
      let offset = y * stride + x * 4
      src[offset] = l2ms_byte(x * 53 + y * 19 + 11)
      src[offset + 1] = l2ms_byte(x * 71 + y * 23 + 5)
      src[offset + 2] = l2ms_byte(x * 89 + y * 31 + 13)
      src[offset + 3] = l2ms_byte(if y == 0 && x == 1 { 0 } else { 255 })
      dst[offset] = l2ms_byte(x * 41 + y * 17 + 29)
      dst[offset + 1] = l2ms_byte(x * 61 + y * 37 + 3)
      dst[offset + 2] = l2ms_byte(x * 83 + y * 43 + 7)
      dst[offset + 3] = l2ms_byte(255)
    }
  }
  let lut = source_alpha_lut(1.0)
  let dirty : FixedArray[Byte] = FixedArray::make(16, 0)
  let expected = l2ms_copy_bytes(dst)
  let rc = composite_kernel_try(
    dst,
    src,
    lut,
    dirty,
    dst.length(),
    src.length(),
    lut.length(),
    dirty.length(),
    width,
    height,
    stride,
    width,
    height,
    stride,
    0,
    0,
    0,
    0,
    width,
    height,
    0,
  )
  assert_eq(rc, 1)
  for y in 0..<height {
    for x in 0..<width {
      let offset = y * stride + x * 4
      let sa = lut[src[offset + 3].to_int()].to_int()
      if sa > 0 {
        expected[offset] = l2ms_byte(
          l2ms_channel_scalar(
            src[offset].to_int(),
            expected[offset].to_int(),
            sa,
            false,
          ),
        )
        expected[offset + 1] = l2ms_byte(
          l2ms_channel_scalar(
            src[offset + 1].to_int(),
            expected[offset + 1].to_int(),
            sa,
            false,
          ),
        )
        expected[offset + 2] = l2ms_byte(
          l2ms_channel_scalar(
            src[offset + 2].to_int(),
            expected[offset + 2].to_int(),
            sa,
            false,
          ),
        )
        expected[offset + 3] = l2ms_byte(255)
      }
    }
    assert_eq(dst[y * stride + 12].to_int(), 165)
    assert_eq(dst[y * stride + 13].to_int(), 165)
    assert_eq(dst[y * stride + 14].to_int(), 165)
    assert_eq(dst[y * stride + 15].to_int(), 165)
  }
  l2ms_assert_bytes_equal(dst, expected, "custom stride pixels")
  assert_eq(l2ms_dirty_i32(dirty, 0), 0)
  assert_eq(l2ms_dirty_i32(dirty, 4), 0)
  assert_eq(l2ms_dirty_i32(dirty, 8), 3)
  assert_eq(l2ms_dirty_i32(dirty, 12), 2)

  let short_dst = FixedArray::make(len - 5, padding)
  let short_before = l2ms_copy_bytes(short_dst)
  assert_eq(
    composite_kernel_try(
      short_dst,
      src,
      lut,
      dirty,
      short_dst.length(),
      src.length(),
      lut.length(),
      dirty.length(),
      width,
      height,
      stride,
      width,
      height,
      stride,
      0,
      0,
      0,
      0,
      width,
      height,
      0,
    ),
    0,
  )
  l2ms_assert_bytes_equal(short_dst, short_before, "stride covered bytes short")
}

///|
test "composite kernel randomized differential fuzz" {
  let mut state = 12347
  let mut taken_count = 0
  let mut miss_count = 0
  for case_index in 0..<1200 {
    let (s1, ns1) = l2ms_random_next(state)
    state = ns1
    let (s2, ns2) = l2ms_random_next(state)
    state = ns2
    let (s3, ns3) = l2ms_random_next(state)
    state = ns3
    let (s4, ns4) = l2ms_random_next(state)
    state = ns4
    let (s5, ns5) = l2ms_random_next(state)
    state = ns5
    let (s6, ns6) = l2ms_random_next(state)
    state = ns6
    let (s7, ns7) = l2ms_random_next(state)
    state = ns7
    let (s8, ns8) = l2ms_random_next(state)
    state = ns8
    let (s9, ns9) = l2ms_random_next(state)
    state = ns9
    let (s10, ns10) = l2ms_random_next(state)
    state = ns10
    let s11 = l2ms_mod(s1, 17)
    let s12 = l2ms_mod(s2, 13)
    let s13 = l2ms_mod(s3, 17)
    let s14 = l2ms_mod(s4, 13)
    let s15 = l2ms_mod(s5, 12)
    let s16 = l2ms_mod(s6, 10)
    let src_width = 2 + s11
    let src_height = 2 + s12
    let dst_width = 2 + s13
    let dst_height = 2 + s14
    let opaque_dst = s15 % 5 != 0
    let src = l2ms_random_source_pixmap(src_width, src_height, s7 % 65521)
    let dst = l2ms_random_destination_pixmap(
      dst_width,
      dst_height,
      s8 % 65521,
      opaque_dst,
    )
    let src_rect = PixelRect::new(
      x=l2ms_mod(s9, src_width) - 1,
      y=l2ms_mod(s10, src_height) - 1,
      width=l2ms_mod(s2, src_width + 1) + 1,
      height=l2ms_mod(s3, src_height + 1) + 1,
    )
    let x = l2ms_mod(s4, dst_width + 2) - 2
    let y = l2ms_mod(s5, dst_height + 2) - 2
    let mode = match s6 % 9 {
      0 => SourceOver
      1 => Darken
      2 => Screen
      _ => Multiply
    }
    let paint = Paint::new()
      .set_blend_mode(mode)
      .set_opacity(if s16 == 0 { 0.0 / 0.0 } else { s16.to_double() / 10.0 })
    if s15 % 11 == 0 {
      ignore(paint.set_filter(PaintFilter::invert()))
    } else if s15 % 11 == 1 {
      ignore(paint.set_filter(PaintFilter::identity()))
    }

    let filter_eligible = paint_filter_option_is_none_or_identity(
      paint.get_filter(),
    )
    let src_bounds = PixelRect::new(
      x=0,
      y=0,
      width=src_width,
      height=src_height,
    )
    let rect_eligible = match src_rect.clip_to(src_bounds) {
      None => false
      Some(clipped) => {
        let dst_x = x + clipped.x - src_rect.x
        let dst_y = y + clipped.y - src_rect.y
        let x_start = dst_x.max(0)
        let y_start = dst_y.max(0)
        let x_end = (dst_x + clipped.width).min(dst_width)
        let y_end = (dst_y + clipped.height).min(dst_height)
        x_start < x_end && y_start < y_end
      }
    }
    let mode_eligible = mode is Multiply || mode is Screen
    let expected_taken = opaque_dst &&
      filter_eligible &&
      rect_eligible &&
      mode_eligible
    let taken = l2ms_assert_attempt(
      dst,
      src,
      src_rect,
      x,
      y,
      paint,
      expected_taken,
      None,
      None,
      "fuzz case \{case_index}",
    )
    if taken {
      taken_count = taken_count + 1
    } else {
      miss_count = miss_count + 1
    }
  }
  assert_true(taken_count >= 300)
  assert_true(miss_count >= 100)
}

///|
test "composite kernel trigger and miss assertions" {
  let src = l2ms_random_source_pixmap(6, 4, 29)
  let dst = l2ms_opaque_pixmap(6, 4, 53)
  let rect = PixelRect::new(x=0, y=0, width=6, height=4)
  for mode in [Multiply, Screen] {
    let paint = Paint::new().set_blend_mode(mode).set_opacity(1.0)
    ignore(
      l2ms_assert_attempt(
        dst,
        src,
        rect,
        0,
        0,
        paint,
        true,
        None,
        None,
        "layer attempt",
      ),
    )
  }
  for mode in [SourceOver, Darken, Add] {
    let paint = Paint::new().set_blend_mode(mode).set_opacity(1.0)
    ignore(
      l2ms_assert_attempt(
        dst,
        src,
        rect,
        0,
        0,
        paint,
        false,
        None,
        None,
        "other mode miss",
      ),
    )
  }
  let stroke = Paint::new()
    .set_style(Stroke)
    .set_blend_mode(Multiply)
    .set_opacity(1.0)
  ignore(
    l2ms_assert_attempt(
      dst,
      src,
      rect,
      0,
      0,
      stroke,
      false,
      None,
      None,
      "stroke miss",
    ),
  )
  let inverted = Paint::new()
    .set_blend_mode(Multiply)
    .set_opacity(1.0)
    .set_filter(PaintFilter::invert())
  ignore(
    l2ms_assert_attempt(
      dst,
      src,
      rect,
      0,
      0,
      inverted,
      false,
      None,
      None,
      "filter miss",
    ),
  )
  let identity = Paint::new()
    .set_blend_mode(Screen)
    .set_opacity(1.0)
    .set_filter(PaintFilter::identity())
  ignore(
    l2ms_assert_attempt(
      dst,
      src,
      rect,
      0,
      0,
      identity,
      true,
      None,
      None,
      "identity filter",
    ),
  )
  ignore(
    l2ms_assert_attempt(
      dst,
      src,
      PixelRect::new(x=6, y=0, width=2, height=2),
      0,
      0,
      Paint::new().set_blend_mode(Multiply),
      false,
      None,
      None,
      "empty source rect miss",
    ),
  )

  let mixed_dst = dst.copy()
  l2ms_set_alpha(mixed_dst, 0, 0, 254)
  ignore(
    l2ms_assert_attempt(
      mixed_dst,
      src,
      rect,
      0,
      0,
      Paint::new().set_blend_mode(Multiply),
      false,
      None,
      None,
      "mixed alpha miss",
    ),
  )

  let once = l2ms_canvas_from(dst)
  once.clear_dirty_region()
  let selected = Paint::new().set_blend_mode(Multiply).set_opacity(0.5)
  assert_true(
    once.try_layer_multiply_screen_composite(
      l2ms_random_source_pixmap(6, 4, 71),
      rect,
      0,
      0,
      selected,
    ),
  )
  let twice = l2ms_canvas_from(dst)
  twice.clear_dirty_region()
  let twice_src = l2ms_random_source_pixmap(6, 4, 71)
  assert_true(
    twice.try_layer_multiply_screen_composite(twice_src, rect, 0, 0, selected),
  )
  twice.draw_pixmap_rect(twice_src, rect, 0, 0, selected)
  assert_true(
    !l2ms_bytes_equal(
      once.get_pixmap().get_pixels(),
      twice.get_pixmap().get_pixels(),
    ),
  )
}

///|
test "non-layer pixmap callers stay on the reference bytes" {
  let src = l2ms_random_source_pixmap(9, 7, 31)
  let dst = l2ms_opaque_pixmap(10, 8, 19)
  let src_rect = PixelRect::new(x=2, y=1, width=7, height=6)
  let paint = Paint::new().set_blend_mode(Multiply).set_opacity(0.63)

  let rect_canvas = l2ms_canvas_from(dst)
  rect_canvas.clear_dirty_region()
  rect_canvas.draw_pixmap_rect(src, src_rect, 3, 2, paint)
  let rect_reference = l2ms_canvas_from(dst)
  rect_reference.clear_dirty_region()
  let blended = rect_reference
    .get_pixmap()
    .blend_pixmap_multiply_screen(
      src,
      3 - 2,
      2 - 1,
      3,
      2,
      3 + 7,
      2 + 6,
      0.63,
      Multiply,
    )
  match blended {
    Some(rect) =>
      rect_reference.mark_dirty_bounds(
        rect.x,
        rect.y,
        rect.x + rect.width,
        rect.y + rect.height,
      )
    None => ()
  }
  l2ms_assert_canvas_match(
    rect_canvas, rect_reference, "draw_pixmap_rect reference",
  )

  let pixmap_canvas = l2ms_canvas_from(dst)
  pixmap_canvas.clear_dirty_region()
  pixmap_canvas.draw_pixmap(src, 1, 1, paint)
  let pixmap_reference = l2ms_canvas_from(dst)
  pixmap_reference.clear_dirty_region()
  match
    pixmap_reference
    .get_pixmap()
    .blend_pixmap_multiply_screen(src, 1, 1, 1, 1, 10, 8, 0.63, Multiply) {
    Some(rect) =>
      pixmap_reference.mark_dirty_bounds(
        rect.x,
        rect.y,
        rect.x + rect.width,
        rect.y + rect.height,
      )
    None => ()
  }
  l2ms_assert_canvas_match(
    pixmap_canvas, pixmap_reference, "draw_pixmap reference",
  )
}
