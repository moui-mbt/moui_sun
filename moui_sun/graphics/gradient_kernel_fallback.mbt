///|
/// Non-native fallback for the opaque-destination linear-gradient kernel.
/// The native C kernel is only available on native targets; every other
/// target (wasm-gc, js, wasm, llvm) keeps the unchanged pure-MoonBit scalar
/// loop, so this always reports "not taken" and the caller runs the
/// reference path. This is fail-closed by construction: no pixel is written
/// here and no eligibility is claimed.
fn gradient_kernel_try(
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
) -> Int32 {
  let _ = (pixels, width, y, first_px, count, x0, dx, y_term, length_sq)
  let _ = (
    red_start, red_delta, green_start, green_delta, blue_start, blue_delta,
  )
  0
}

///|
/// Non-native fallback for the transparent-destination linear-gradient kernel.
/// Always reports "not taken": no pixel is written and no eligibility is
/// claimed, so the caller runs the unchanged pure-MoonBit scalar loop.
fn gradient_kernel_try_transparent(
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
) -> Int32 {
  let _ = (pixels, width, y, first_px, count, x0, dx, y_term, length_sq)
  let _ = (
    red_start, red_delta, green_start, green_delta, blue_start, blue_delta,
  )
  0
}
