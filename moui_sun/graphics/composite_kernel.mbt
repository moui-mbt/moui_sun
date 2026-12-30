///|
fn composite_dirty_i32_le(bytes : FixedArray[Byte], offset : Int32) -> Int32 {
  let value : UInt32 = bytes[offset].to_uint() |
    (bytes[offset + 1].to_uint() << 8) |
    (bytes[offset + 2].to_uint() << 16) |
    (bytes[offset + 3].to_uint() << 24)
  value.reinterpret_as_int()
}

///|
/// Layer-only native attempt for an opaque-destination Multiply/Screen
/// composite.
///
/// Only `SunRasterRenderer::composite_layer_pixmap`'s no-mask Multiply/Screen
/// branch calls this. It preserves `draw_pixmap_rect`'s source-rect cropping,
/// clipping, translation, paint opacity, and blend mode. Every eligibility
/// predicate is fail-closed: a false return leaves destination bytes and dirty
/// bounds untouched, and the caller runs the unchanged MoonBit reference path.
/// A true return means the C kernel took the rectangle, wrote every sa > 0
/// pixel exactly once, and supplied the same dirty-bounds union.
pub fn Canvas::try_layer_multiply_screen_composite(
  self : Canvas,
  src : Pixmap,
  src_rect : PixelRect,
  x : Int32,
  y : Int32,
  paint : Paint,
) -> Bool {
  guard paint.style is Fill else { return false }
  guard paint.blend_mode is Multiply || paint.blend_mode is Screen else {
    return false
  }
  guard paint_filter_option_is_none_or_identity(paint.get_filter()) else {
    return false
  }
  let src_width = src.get_width()
  let src_height = src.get_height()
  guard src_width > 0 && src_height > 0 else { return false }
  let src_bounds = PixelRect::new(x=0, y=0, width=src_width, height=src_height)
  match src_rect.clip_to(src_bounds) {
    None => false
    Some(clipped_src) => {
      let dst_x = x + clipped_src.x - src_rect.x
      let dst_y = y + clipped_src.y - src_rect.y
      let (x_start, y_start, x_end, y_end) = clipped_int_bounds(
        self,
        dst_x,
        dst_y,
        dst_x + clipped_src.width,
        dst_y + clipped_src.height,
      )
      guard x_start < x_end && y_start < y_end else { return false }
      let dst_width = self.pixmap.get_width()
      let dst_height = self.pixmap.get_height()
      let dst_stride = dst_width * 4
      let src_stride = src_width * 4
      let dst_pixels = self.pixmap.get_pixels()
      let src_pixels = src.get_pixels()
      let alpha_lut = source_alpha_lut(paint.opacity)
      let dirty_out : FixedArray[Byte] = FixedArray::make(16, 0)
      let is_screen = if paint.blend_mode is Screen { 1 } else { 0 }
      let result = composite_kernel_try(
        dst_pixels,
        src_pixels,
        alpha_lut,
        dirty_out,
        dst_pixels.length(),
        src_pixels.length(),
        alpha_lut.length(),
        dirty_out.length(),
        dst_width,
        dst_height,
        dst_stride,
        src_width,
        src_height,
        src_stride,
        dst_x - clipped_src.x,
        dst_y - clipped_src.y,
        x_start,
        y_start,
        x_end,
        y_end,
        is_screen,
      )
      guard result == 1 else { return false }
      let dirty_left = composite_dirty_i32_le(dirty_out, 0)
      let dirty_top = composite_dirty_i32_le(dirty_out, 4)
      let dirty_width = composite_dirty_i32_le(dirty_out, 8)
      let dirty_height = composite_dirty_i32_le(dirty_out, 12)
      if dirty_width > 0 && dirty_height > 0 {
        self.mark_dirty_bounds(
          dirty_left,
          dirty_top,
          dirty_left + dirty_width,
          dirty_top + dirty_height,
        )
      }
      true
    }
  }
}
