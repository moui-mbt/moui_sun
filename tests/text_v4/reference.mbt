///|
/// Independent test-side Porter-Duff / Plus reference for the bounded COLR v1
/// composite modes 0..12. This deliberately does not call the production
/// `composite_color_glyph_pixel` helper.
priv struct V4ReferencePixel {
  red : Int32
  green : Int32
  blue : Int32
  alpha : Int32
}

///|
fn v4_ref_unit(value : Double) -> Double {
  guard value == value else { return 0.0 }
  value.max(0.0).min(1.0)
}

///|
fn v4_ref_byte_unit(value : Int32) -> Double {
  value.max(0).min(255).to_double() / 255.0
}

///|
fn v4_ref_srgb_to_linear(value : Int32) -> Double {
  let encoded = v4_ref_unit(v4_ref_byte_unit(value))
  if encoded <= 0.04045 {
    encoded / 12.92
  } else {
    @math.pow((encoded + 0.055) / 1.055, 2.4)
  }
}

///|
fn v4_ref_linear_to_srgb(value : Double) -> Double {
  let linear = v4_ref_unit(value)
  if linear <= 0.0031308 {
    v4_ref_unit(12.92 * linear)
  } else {
    v4_ref_unit(1.055 * @math.pow(linear, 1.0 / 2.4) - 0.055)
  }
}

///|
fn v4_ref_unit_to_byte(value : Double) -> Int32 {
  let quantized = v4_ref_unit(value) * 255.0 + 0.5
  @math.floor(quantized).to_int().max(0).min(255)
}

///|
fn v4_ref_source_factor(mode : Int32, sa : Double, da : Double) -> Double {
  match mode {
    0 => 0.0
    1 => 1.0
    2 => 0.0
    3 => 1.0
    4 => 1.0 - da
    5 => da
    6 => 0.0
    7 => 1.0 - da
    8 => 0.0
    9 => da
    10 => 1.0 - da
    11 => 1.0 - da
    12 => 1.0
    _ => 0.0
  }
}

///|
fn v4_ref_backdrop_factor(mode : Int32, sa : Double, da : Double) -> Double {
  match mode {
    0 => 0.0
    1 => 0.0
    2 => 1.0
    3 => 1.0 - sa
    4 => 1.0
    5 => 0.0
    6 => sa
    7 => 0.0
    8 => 1.0 - sa
    9 => 1.0 - sa
    10 => sa
    11 => 1.0 - sa
    12 => 1.0
    _ => 0.0
  }
}

///|
fn v4_ref_transparent() -> V4ReferencePixel {
  { red: 0, green: 0, blue: 0, alpha: 0, }
}

///|
fn v4_ref_composite(
  mode : Int32,
  backdrop : V4ReferencePixel,
  source : V4ReferencePixel,
) -> V4ReferencePixel {
  let sa = v4_ref_unit(v4_ref_byte_unit(source.alpha))
  let da = v4_ref_unit(v4_ref_byte_unit(backdrop.alpha))
  let fa = v4_ref_source_factor(mode, sa, da)
  let fb = v4_ref_backdrop_factor(mode, sa, da)
  let out_alpha = v4_ref_unit(sa * fa + da * fb)
  guard out_alpha > 0.0 else { return v4_ref_transparent() }
  let premul_red = v4_ref_unit(
    sa * fa * v4_ref_srgb_to_linear(source.red) +
    da * fb * v4_ref_srgb_to_linear(backdrop.red),
  )
  let premul_green = v4_ref_unit(
    sa * fa * v4_ref_srgb_to_linear(source.green) +
    da * fb * v4_ref_srgb_to_linear(backdrop.green),
  )
  let premul_blue = v4_ref_unit(
    sa * fa * v4_ref_srgb_to_linear(source.blue) +
    da * fb * v4_ref_srgb_to_linear(backdrop.blue),
  )
  let alpha = v4_ref_unit_to_byte(out_alpha)
  guard alpha > 0 else { return v4_ref_transparent() }
  {
    red: v4_ref_unit_to_byte(v4_ref_linear_to_srgb(premul_red / out_alpha)),
    green: v4_ref_unit_to_byte(v4_ref_linear_to_srgb(premul_green / out_alpha)),
    blue: v4_ref_unit_to_byte(v4_ref_linear_to_srgb(premul_blue / out_alpha)),
    alpha,
  }
}

///|
/// Model the renderer's ordered plan accumulator step: the combined node pixel
/// is applied over transparent with SourceOver.
fn v4_ref_plan_node(pixel : V4ReferencePixel) -> V4ReferencePixel {
  let backdrop : V4ReferencePixel = { red: 0, green: 0, blue: 0, alpha: 0, }
  v4_ref_composite(3, backdrop, pixel)
}

///|
/// Model the final canvas upload over the opaque white Clear background using
/// the graphics SourceOver integer blend (`(src*sa + dst*(255-sa) + 127)/255`).
fn v4_ref_over_white(pixel : V4ReferencePixel) -> (Int32, Int32, Int32, Int32) {
  guard pixel.alpha > 0 else { return (255, 255, 255, 255) }
  guard pixel.alpha < 255 else {
    return (pixel.red, pixel.green, pixel.blue, 255)
  }
  let a = pixel.alpha
  let inv = 255 - a
  (
    (pixel.red * a + 255 * inv + 127) / 255,
    (pixel.green * a + 255 * inv + 127) / 255,
    (pixel.blue * a + 255 * inv + 127) / 255,
    255,
  )
}

///|
fn v4_ref_pixel_text(pixel : (Int32, Int32, Int32, Int32)) -> String {
  let (red, green, blue, alpha) = pixel
  red.to_string() +
  "," +
  green.to_string() +
  "," +
  blue.to_string() +
  "," +
  alpha.to_string()
}
