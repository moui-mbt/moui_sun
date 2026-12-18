///|
fn blur_fixture(width : Int32, height : Int32) -> FixedArray[Byte] {
  let pixels : FixedArray[Byte] = FixedArray::make(width * height * 4, 0)
  for i in 0..<pixels.length() {
    pixels[i] = ((i * 37 + i / 7 * 53 + 11) % 251).to_byte()
  }
  pixels
}

///|
fn reference_blur_horizontal(
  src : FixedArray[Byte],
  dst : FixedArray[Byte],
  w : Int32,
  h : Int32,
  r : Int32,
  lut : FixedArray[Byte],
) -> Unit {
  let last_x = w - 1
  for y in 0..<h {
    let row = y * w * 4
    let mut sum_r = 0
    let mut sum_g = 0
    let mut sum_b = 0
    let mut sum_a = 0
    for dx in (0 - r)..<(r + 1) {
      let offset = row + dx.max(0).min(last_x) * 4
      sum_r = sum_r + src[offset].to_int()
      sum_g = sum_g + src[offset + 1].to_int()
      sum_b = sum_b + src[offset + 2].to_int()
      sum_a = sum_a + src[offset + 3].to_int()
    }
    let mut out = row
    dst[out] = lut[sum_r]
    dst[out + 1] = lut[sum_g]
    dst[out + 2] = lut[sum_b]
    dst[out + 3] = lut[sum_a]
    for x in 1..<w {
      let leave = row + (x - 1 - r).max(0) * 4
      let enter = row + (x + r).min(last_x) * 4
      sum_r = sum_r + src[enter].to_int() - src[leave].to_int()
      sum_g = sum_g + src[enter + 1].to_int() - src[leave + 1].to_int()
      sum_b = sum_b + src[enter + 2].to_int() - src[leave + 2].to_int()
      sum_a = sum_a + src[enter + 3].to_int() - src[leave + 3].to_int()
      out = row + x * 4
      dst[out] = lut[sum_r]
      dst[out + 1] = lut[sum_g]
      dst[out + 2] = lut[sum_b]
      dst[out + 3] = lut[sum_a]
    }
  }
}

///|
fn reference_blur_vertical(
  src : FixedArray[Byte],
  dst : FixedArray[Byte],
  w : Int32,
  h : Int32,
  r : Int32,
  lut : FixedArray[Byte],
) -> Unit {
  let last_y = h - 1
  let stride = w * 4
  for x in 0..<w {
    let column = x * 4
    let mut sum_r = 0
    let mut sum_g = 0
    let mut sum_b = 0
    let mut sum_a = 0
    for dy in (0 - r)..<(r + 1) {
      let offset = dy.max(0).min(last_y) * stride + column
      sum_r = sum_r + src[offset].to_int()
      sum_g = sum_g + src[offset + 1].to_int()
      sum_b = sum_b + src[offset + 2].to_int()
      sum_a = sum_a + src[offset + 3].to_int()
    }
    let mut out = column
    dst[out] = lut[sum_r]
    dst[out + 1] = lut[sum_g]
    dst[out + 2] = lut[sum_b]
    dst[out + 3] = lut[sum_a]
    for y in 1..<h {
      let leave = (y - 1 - r).max(0) * stride + column
      let enter = (y + r).min(last_y) * stride + column
      sum_r = sum_r + src[enter].to_int() - src[leave].to_int()
      sum_g = sum_g + src[enter + 1].to_int() - src[leave + 1].to_int()
      sum_b = sum_b + src[enter + 2].to_int() - src[leave + 2].to_int()
      sum_a = sum_a + src[enter + 3].to_int() - src[leave + 3].to_int()
      out = y * stride + column
      dst[out] = lut[sum_r]
      dst[out + 1] = lut[sum_g]
      dst[out + 2] = lut[sum_b]
      dst[out + 3] = lut[sum_a]
    }
  }
}

///|
fn reference_three_pass_blur(
  src : FixedArray[Byte],
  w : Int32,
  h : Int32,
  r : Int32,
) -> FixedArray[Byte] {
  let lut = sun_blur_lut(2 * r + 1, r)
  let a : FixedArray[Byte] = FixedArray::make(src.length(), 0)
  let b : FixedArray[Byte] = FixedArray::make(src.length(), 0)
  let mut source = src
  for _pass in 0..<3 {
    reference_blur_horizontal(source, a, w, h, r, lut)
    reference_blur_vertical(a, b, w, h, r, lut)
    source = b
  }
  b
}

///|
fn optimized_three_pass_blur(
  src : FixedArray[Byte],
  w : Int32,
  h : Int32,
  r : Int32,
) -> FixedArray[Byte] {
  let lut = sun_blur_lut(2 * r + 1, r)
  let a : FixedArray[Byte] = FixedArray::make(src.length(), 0)
  let b : FixedArray[Byte] = FixedArray::make(src.length(), 0)
  let mut source = src
  for _pass in 0..<3 {
    sun_box_blur_horizontal(source, a, w, h, r, lut)
    sun_box_blur_vertical(a, b, w, h, r, lut)
    source = b
  }
  b
}

///|
test "optimized three-pass box blur is byte-identical to the reference" {
  let sizes : Array[(Int32, Int32)] = [
    (1, 1),
    (1, 9),
    (7, 1),
    (2, 5),
    (9, 7),
    (33, 17),
    (64, 48),
  ]
  let radii : Array[Int32] = [1, 2, 8]
  for size in sizes {
    let (w, h) = size
    let source = blur_fixture(w, h)
    for r in radii {
      let reference = reference_three_pass_blur(source, w, h, r)
      let optimized = optimized_three_pass_blur(source, w, h, r)
      assert_eq(optimized.length(), reference.length())
      for i in 0..<reference.length() {
        assert_eq(optimized[i], reference[i])
      }
    }
  }
}
