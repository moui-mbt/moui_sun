///|
#borrow(pixels)
extern "c" fn gradient_kernel_try_native(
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
) -> Int32 = "moui_sun_gradient_kernel_try"

///|
#borrow(pixels)
extern "c" fn gradient_kernel_try_transparent_native(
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
) -> Int32 = "moui_sun_gradient_kernel_try_transparent"

///|
/// Native entry point for the opaque-destination linear-gradient kernel.
/// Returns 1 only when the C kernel proved every precondition and wrote the
/// whole segment; returns 0 (destination untouched) otherwise.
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
  gradient_kernel_try_native(
    pixels, width, y, first_px, count, x0, dx, y_term, length_sq, red_start, red_delta,
    green_start, green_delta, blue_start, blue_delta,
  )
}

///|
/// Native entry point for the transparent-destination linear-gradient kernel.
/// Returns 1 only when the C kernel proved every precondition and wrote the
/// whole segment; returns 0 (destination untouched) otherwise.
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
  gradient_kernel_try_transparent_native(
    pixels, width, y, first_px, count, x0, dx, y_term, length_sq, red_start, red_delta,
    green_start, green_delta, blue_start, blue_delta,
  )
}
