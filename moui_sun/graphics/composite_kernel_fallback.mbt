///|
/// Non-native fallback for the opaque-destination Multiply/Screen composite.
/// Every non-native target (wasm-gc, js, wasm) keeps the unchanged pure
/// MoonBit reference loop: this always reports "not taken" and never writes a
/// destination or dirty-output byte.
fn composite_kernel_try(
  dst_pixels : FixedArray[Byte],
  src_pixels : FixedArray[Byte],
  alpha_lut : FixedArray[Byte],
  dirty_out : FixedArray[Byte],
  dst_len_bytes : Int32,
  src_len_bytes : Int32,
  alpha_lut_len_bytes : Int32,
  dirty_out_len_bytes : Int32,
  dst_width : Int32,
  dst_height : Int32,
  dst_stride : Int32,
  src_width : Int32,
  src_height : Int32,
  src_stride : Int32,
  src_x : Int32,
  src_y : Int32,
  x_start : Int32,
  y_start : Int32,
  x_end : Int32,
  y_end : Int32,
  is_screen : Int32,
) -> Int32 {
  let _ = (
    dst_pixels, src_pixels, alpha_lut, dirty_out, dst_len_bytes, src_len_bytes, alpha_lut_len_bytes,
    dirty_out_len_bytes, dst_width, dst_height, dst_stride, src_width, src_height,
    src_stride, src_x, src_y, x_start, y_start, x_end, y_end, is_screen,
  )
  0
}
