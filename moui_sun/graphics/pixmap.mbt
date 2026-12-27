///|
/// Pixel buffer for 2D rendering (RGBA format)
#derive(Debug)
pub struct Pixmap {
  width : Int32
  height : Int32
  pixels : FixedArray[Byte]
}

///|
pub extend Pixmap with Debug::{to_repr}

///|
/// Sampling mode used when scaling source pixmaps.
#derive(Eq, Debug)
pub(all) enum ImageSampling {
  Nearest
  Bilinear
  Bicubic
}

///|
pub extend ImageSampling with Debug::{to_repr}

///|
pub extend ImageSampling with Eq::{not_equal, equal}

///|
/// Image quality strategy for callers that prefer intent over a concrete
/// sampling algorithm.
#derive(Eq, Debug)
pub(all) enum ImageQuality {
  Fast
  Balanced
  High
}

///|
pub extend ImageQuality with Debug::{to_repr}

///|
pub extend ImageQuality with Eq::{not_equal, equal}

///|
/// Return the concrete sampling mode selected by this quality strategy.
pub fn ImageQuality::to_sampling(self : ImageQuality) -> ImageSampling {
  match self {
    Fast => Nearest
    Balanced => Bilinear
    High => Bicubic
  }
}

///|
/// Insets used for nine-patch image scaling.
#derive(Eq, Debug)
pub struct NinePatchInsets {
  left : Int32
  top : Int32
  right : Int32
  bottom : Int32
}

///|
pub extend NinePatchInsets with Debug::{to_repr}

///|
pub extend NinePatchInsets with Eq::{not_equal, equal}

///|
pub fn NinePatchInsets::new(
  left~ : Int32,
  top~ : Int32,
  right~ : Int32,
  bottom~ : Int32,
) -> NinePatchInsets {
  { left, top, right, bottom, }
}

///|
#derive(Debug)
struct NinePatchSlices {
  src_left : Int32
  src_right : Int32
  src_top : Int32
  src_bottom : Int32
  dst_left : Int32
  dst_right : Int32
  dst_top : Int32
  dst_bottom : Int32
}

///|
pub extend NinePatchSlices with Debug::{to_repr}

///|
/// Create a new pixmap filled with transparent pixels
pub fn Pixmap::new(width : Int32, height : Int32) -> Pixmap {
  let size = width * height * 4
  { width, height, pixels: FixedArray::make(size, 0), }
}

///|
/// Get the width of the pixmap
pub fn Pixmap::get_width(self : Pixmap) -> Int32 {
  self.width
}

///|
/// Get the height of the pixmap
pub fn Pixmap::get_height(self : Pixmap) -> Int32 {
  self.height
}

///|
/// Get the raw pixel data
pub fn Pixmap::get_pixels(self : Pixmap) -> FixedArray[Byte] {
  self.pixels
}

///|
/// Copy this pixmap and its raw pixel storage.
pub fn Pixmap::copy(self : Pixmap) -> Pixmap {
  { width: self.width, height: self.height, pixels: copy_pixmap_pixels(self), }
}

///|
/// Return a deterministic lightweight checksum of the raw RGBA pixel bytes.
/// This is intended for compact regression assertions and smoke telemetry, not
/// for cryptographic or collision-resistant validation.
pub fn Pixmap::checksum(self : Pixmap) -> Int32 {
  checksum_rgba_bytes(self.pixels)
}

///|
/// Set a pixel at the given coordinates
pub fn Pixmap::set_pixel(
  self : Pixmap,
  x : Int32,
  y : Int32,
  color : Color,
) -> Unit {
  guard x >= 0 && x < self.width && y >= 0 && y < self.height else { return }
  let idx = (y * self.width + x) * 4
  self.pixels[idx] = color.r
  self.pixels[idx + 1] = color.g
  self.pixels[idx + 2] = color.b
  self.pixels[idx + 3] = color.a
}

///|
fn copy_pixmap_pixels(pixmap : Pixmap) -> FixedArray[Byte] {
  let src = pixmap.get_pixels()
  let dst : FixedArray[Byte] = FixedArray::make(src.length(), 0)
  for i in 0..<src.length() {
    dst[i] = src[i]
  }
  dst
}

///|
fn checksum_rgba_bytes(pixels : FixedArray[Byte]) -> Int32 {
  let mut checksum = 0
  for i in 0..<pixels.length() {
    checksum = (checksum + pixels[i].to_int() * (i % 251 + 1)) % 1000003
  }
  checksum
}

///|
/// Composite a pixel over the existing pixel at the given coordinates
pub fn Pixmap::blend_pixel(
  self : Pixmap,
  x : Int32,
  y : Int32,
  color : Color,
) -> Unit {
  guard x >= 0 && x < self.width && y >= 0 && y < self.height else { return }
  self.set_pixel(x, y, color.blend_over(self.get_pixel(x, y)))
}

///|
fn Pixmap::blend_pixel_with_mode(
  self : Pixmap,
  x : Int32,
  y : Int32,
  color : Color,
  blend_mode : BlendMode,
) -> Unit {
  guard x >= 0 && x < self.width && y >= 0 && y < self.height else { return }
  self.set_pixel(x, y, color.blend_with(self.get_pixel(x, y), blend_mode))
}

///|
/// Get the color at the given coordinates
pub fn Pixmap::get_pixel(self : Pixmap, x : Int32, y : Int32) -> Color {
  guard x >= 0 && x < self.width && y >= 0 && y < self.height else {
    return Color::transparent()
  }
  let idx = (y * self.width + x) * 4
  Color::new(
    r=self.pixels[idx],
    g=self.pixels[idx + 1],
    b=self.pixels[idx + 2],
    a=self.pixels[idx + 3],
  )
}

///|
/// Clear the pixmap with a color
pub fn Pixmap::clear(self : Pixmap, color : Color) -> Unit {
  let width = self.width
  let height = self.height
  guard width > 0 && height > 0 else { return }
  let pixels = self.pixels
  let row_len = width.to_int() * 4
  // Write one row, then duplicate it with a bulk copy per row. Clearing a
  // 1600x1000 hosted surface used to run 1.6M guarded `set_pixel` calls every
  // frame; now it is one row of stores plus `height - 1` memcpys.
  for x in 0..<width {
    let idx = x * 4
    pixels[idx] = color.r
    pixels[idx + 1] = color.g
    pixels[idx + 2] = color.b
    pixels[idx + 3] = color.a
  }
  for y in 1..<height.to_int() {
    FixedArray::unsafe_blit(pixels, y * row_len, pixels, 0, row_len)
  }
}

///|
/// Fill a rectangle with a color
pub fn Pixmap::fill_rect(
  self : Pixmap,
  x : Int32,
  y : Int32,
  w : Int32,
  h : Int32,
  color : Color,
) -> Unit {
  guard w > 0 && h > 0 else { return }
  let x_start = x.max(0)
  let y_start = y.max(0)
  let x_end = (x + w).min(self.width)
  let y_end = (y + h).min(self.height)
  guard x_start < x_end && y_start < y_end else { return }
  let span = (x_end - x_start).to_int()
  let row_len = span * 4
  // Build one row of the colour, then blit it down the rectangle. Rectangle
  // fills are the single most frequent primitive (every panel, chip and
  // indicator), so this trades a guarded `set_pixel` per pixel for one row
  // build plus `h` memcpys.
  let row : FixedArray[Byte] = FixedArray::make(row_len, 0)
  for i in 0..<span {
    let idx = i * 4
    row[idx] = color.r
    row[idx + 1] = color.g
    row[idx + 2] = color.b
    row[idx + 3] = color.a
  }
  let pixels = self.pixels
  let stride = self.width.to_int() * 4
  let left = x_start.to_int() * 4
  for py in y_start..<y_end {
    FixedArray::unsafe_blit(
      pixels,
      py.to_int() * stride + left,
      row,
      0,
      row_len,
    )
  }
}

///|
/// Composite a rectangle over the existing pixels
pub fn Pixmap::blend_rect(
  self : Pixmap,
  x : Int32,
  y : Int32,
  w : Int32,
  h : Int32,
  color : Color,
) -> Unit {
  guard w > 0 && h > 0 else { return }
  let x_start = x.max(0)
  let y_start = y.max(0)
  let x_end = (x + w).min(self.width)
  let y_end = (y + h).min(self.height)
  guard x_start < x_end && y_start < y_end else { return }
  self.blend_rect_solid(x_start, y_start, x_end, y_end, color)
}

///|
fn Pixmap::blend_rect_with_mode(
  self : Pixmap,
  x : Int32,
  y : Int32,
  w : Int32,
  h : Int32,
  color : Color,
  blend_mode : BlendMode,
) -> Unit {
  guard w > 0 && h > 0 else { return }
  if blend_mode is SourceOver {
    let x_start = x.max(0)
    let y_start = y.max(0)
    let x_end = (x + w).min(self.width)
    let y_end = (y + h).min(self.height)
    guard x_start < x_end && y_start < y_end else { return }
    self.blend_rect_solid(x_start, y_start, x_end, y_end, color)
    return
  }
  for dy in 0..<h {
    for dx in 0..<w {
      self.blend_pixel_with_mode(x + dx, y + dy, color, blend_mode)
    }
  }
}

///|
/// Composite a solid straight-alpha colour over a clamped rectangle.
///
/// Byte identical to `Color::blend_over` per pixel, but the destination guard
/// and `Color` round-trip are hoisted out of the loop: a rectangle fill runs
/// once per panel, chip and hover overlay, so the per-pixel allocation and
/// bounds checks showed up directly in the frame time.
fn Pixmap::blend_rect_solid(
  self : Pixmap,
  x_start : Int32,
  y_start : Int32,
  x_end : Int32,
  y_end : Int32,
  color : Color,
) -> Unit {
  let sa = color.a.to_int()
  let pixels = self.pixels
  let stride = self.width.to_int() * 4
  if sa == 255 {
    // Opaque source: the composite is a straight copy of the colour. Build
    // one row of it and blit it down the rectangle instead of storing every
    // pixel through the guarded index access.
    let span = (x_end - x_start).to_int()
    let row_len = span * 4
    let row : FixedArray[Byte] = FixedArray::make(row_len, 0)
    for i in 0..<span {
      let idx = i * 4
      row[idx] = color.r
      row[idx + 1] = color.g
      row[idx + 2] = color.b
      row[idx + 3] = 255
    }
    let left = x_start.to_int() * 4
    for py in y_start..<y_end {
      FixedArray::unsafe_blit(
        pixels,
        py.to_int() * stride + left,
        row,
        0,
        row_len,
      )
    }
    return
  }
  if sa == 0 {
    // `blend_over` leaves non-empty destinations untouched but rewrites fully
    // transparent pixels as `Color::transparent()`; mirror that exactly.
    for py in y_start..<y_end {
      let row = py.to_int() * stride
      for px in x_start..<x_end {
        let idx = row + px.to_int() * 4
        if pixels[idx + 3].to_int() == 0 {
          pixels[idx] = 0
          pixels[idx + 1] = 0
          pixels[idx + 2] = 0
          pixels[idx + 3] = 0
        }
      }
    }
    return
  }
  let sr = color.r.to_int()
  let sg = color.g.to_int()
  let sb = color.b.to_int()
  let inv_sa = 255 - sa
  // Opaque destinations collapse to one single-rounding lerp per channel:
  // with `da == 255`, `out_a == 255` and the premultiplied formula reduces to
  // `clamp_byte((src * sa + dst * inv_sa + 127) / 255)`. The per-channel
  // result depends only on the destination byte, so a 256-entry table built
  // once per call replaces three divisions per pixel. Rows run on the
  // opaque clear colour in the rect-heavy scenes, so most pixels take this
  // branch; a non-opaque destination keeps the general formula below.
  let opaque_table : FixedArray[Byte] = FixedArray::make(768, 0)
  for dst in 0..<256 {
    opaque_table[dst] = clamp_byte((sr * sa + dst * inv_sa + 127) / 255)
    opaque_table[256 + dst] = clamp_byte((sg * sa + dst * inv_sa + 127) / 255)
    opaque_table[512 + dst] = clamp_byte((sb * sa + dst * inv_sa + 127) / 255)
  }
  for py in y_start..<y_end {
    let row = py.to_int() * stride
    for px in x_start..<x_end {
      let idx = row + px.to_int() * 4
      if pixels[idx + 3].to_int() == 255 {
        pixels[idx] = opaque_table[pixels[idx].to_int()]
        pixels[idx + 1] = opaque_table[256 + pixels[idx + 1].to_int()]
        pixels[idx + 2] = opaque_table[512 + pixels[idx + 2].to_int()]
        continue
      }
      let da = pixels[idx + 3].to_int()
      let out_a = sa + (da * inv_sa + 127) / 255
      // `div_round(premul, out_a)` with `out_a > 0` because `sa > 0`.
      let dr = sr * sa +
        (pixels[idx].to_int() * da * inv_sa + 127) / 255 +
        out_a / 2
      let dg = sg * sa +
        (pixels[idx + 1].to_int() * da * inv_sa + 127) / 255 +
        out_a / 2
      let db = sb * sa +
        (pixels[idx + 2].to_int() * da * inv_sa + 127) / 255 +
        out_a / 2
      pixels[idx] = clamp_byte(dr / out_a)
      pixels[idx + 1] = clamp_byte(dg / out_a)
      pixels[idx + 2] = clamp_byte(db / out_a)
      pixels[idx + 3] = clamp_byte(out_a)
    }
  }
}

///|
/// Map every source alpha byte through `Color::scale_alpha(opacity)`.
///
/// `scale_alpha` only depends on the alpha byte, so one 256-entry table
/// replaces a double multiply-and-round per pixel for every scaled blit.
fn source_alpha_lut(opacity : Double) -> FixedArray[Byte] {
  let clamped = normalize_opacity(opacity)
  let table : FixedArray[Byte] = FixedArray::make(256, 0)
  for a in 0..<256 {
    table[a] = clamp_byte((a.to_double() * clamped + 0.5).to_int())
  }
  table
}

///|
/// Composite a source pixmap region with source-over, row-wise.
///
/// `src_x`/`src_y` is where source pixel `(0, 0)` lands in this pixmap. The
/// arithmetic is byte identical to `get_pixel` + `scale_alpha` + `blend_over`,
/// but the clipping (already applied by the caller), the `Color` construction
/// and the per-pixel destination guard are gone. Returns the bounding rectangle
/// of pixels that changed so the caller can mark one dirty rect instead of one
/// per pixel.
fn Pixmap::blend_pixmap_source_over(
  self : Pixmap,
  src : Pixmap,
  src_x : Int32,
  src_y : Int32,
  x_start : Int32,
  y_start : Int32,
  x_end : Int32,
  y_end : Int32,
  opacity : Double,
) -> PixelRect? {
  let lut = source_alpha_lut(opacity)
  let src_pixels = src.pixels
  let src_stride = src.width.to_int() * 4
  let pixels = self.pixels
  let stride = self.width.to_int() * 4
  let mut dirty_left : Int32 = x_end
  let mut dirty_right : Int32 = x_start
  let mut dirty_top : Int32 = y_end
  let mut dirty_bottom : Int32 = y_start
  for py in y_start..<y_end {
    let row = py.to_int() * stride
    let src_row = (py - src_y).to_int() * src_stride
    let mut row_left : Int32 = x_end
    let mut row_right : Int32 = x_start
    for px in x_start..<x_end {
      let s = src_row + (px - src_x).to_int() * 4
      let sa = lut[src_pixels[s + 3].to_int()].to_int()
      if sa > 0 {
        let idx = row + px.to_int() * 4
        let da = pixels[idx + 3].to_int()
        if sa == 255 {
          // Opaque source pixel: the composite is a straight copy.
          pixels[idx] = src_pixels[s]
          pixels[idx + 1] = src_pixels[s + 1]
          pixels[idx + 2] = src_pixels[s + 2]
          pixels[idx + 3] = 255
        } else if da == 255 {
          // Opaque destination: the general formula reduces to a
          // single-rounding lerp (out_a == 255, and the destination term
          // loses its da factor). The layer benchmark composites onto the
          // opaque clear colour, so this is the common case.
          let inv_sa = 255 - sa
          pixels[idx] = clamp_byte(
            (src_pixels[s].to_int() * sa + pixels[idx].to_int() * inv_sa + 127) /
            255,
          )
          pixels[idx + 1] = clamp_byte(
            (
              src_pixels[s + 1].to_int() * sa +
              pixels[idx + 1].to_int() * inv_sa +
              127
            ) /
            255,
          )
          pixels[idx + 2] = clamp_byte(
            (
              src_pixels[s + 2].to_int() * sa +
              pixels[idx + 2].to_int() * inv_sa +
              127
            ) /
            255,
          )
          pixels[idx + 3] = 255
        } else {
          let inv_sa = 255 - sa
          let out_a = sa + (da * inv_sa + 127) / 255
          let dr = src_pixels[s].to_int() * sa +
            (pixels[idx].to_int() * da * inv_sa + 127) / 255 +
            out_a / 2
          let dg = src_pixels[s + 1].to_int() * sa +
            (pixels[idx + 1].to_int() * da * inv_sa + 127) / 255 +
            out_a / 2
          let db = src_pixels[s + 2].to_int() * sa +
            (pixels[idx + 2].to_int() * da * inv_sa + 127) / 255 +
            out_a / 2
          pixels[idx] = clamp_byte(dr / out_a)
          pixels[idx + 1] = clamp_byte(dg / out_a)
          pixels[idx + 2] = clamp_byte(db / out_a)
          pixels[idx + 3] = clamp_byte(out_a)
        }
        if px < row_left {
          row_left = px
        }
        if px + 1 > row_right {
          row_right = px + 1
        }
      }
    }
    if row_left < row_right {
      if row_left < dirty_left {
        dirty_left = row_left
      }
      if row_right > dirty_right {
        dirty_right = row_right
      }
      if py < dirty_top {
        dirty_top = py
      }
      dirty_bottom = py + 1
    }
  }
  guard dirty_left < dirty_right else { return None }
  Some(
    PixelRect::new(
      x=dirty_left,
      y=dirty_top,
      width=dirty_right - dirty_left,
      height=dirty_bottom - dirty_top,
    ),
  )
}

///|
/// `div_round(a * b, 255)` for every byte pair, indexed by `a * 256 + b`.
///
/// Multiply and Screen each need one rounded byte product per channel. The
/// table replaces three integer divisions per channel with one byte load for
/// layer composites, and Screen reuses the same product on complemented
/// channels (`255 - div_round((255-a)(255-b), 255)`). The table is
/// content-independent, so it is built once and reused for every composite
/// instead of paying 65,536 divisions per call.
let blend_byte_product_table_cache : Ref[FixedArray[Byte]?] = Ref(None)

///|
fn blend_byte_product_table() -> FixedArray[Byte] {
  match blend_byte_product_table_cache.val {
    Some(cached) => return cached
    None => ()
  }
  let table : FixedArray[Byte] = FixedArray::make(256 * 256, 0)
  for a in 0..<256 {
    for b in 0..<256 {
      table[a * 256 + b] = ((a * b + 127) / 255).to_byte()
    }
  }
  blend_byte_product_table_cache.val = Some(table)
  table
}

///|
/// Composite a source pixmap region with Multiply or Screen, row-wise.
///
/// Byte identical to `Paint::sample_source_color` followed by
/// `Pixmap::blend_pixel_with_mode`, but the opacity LUT, the source/destination
/// rows, and the rounded blend products are hoisted out of the pixel loop. The
/// layer benchmark's non-SourceOver composites run two full-surface layers
/// through this path instead of two guarded `get_pixel`/`set_pixel` calls plus
/// a `Color` allocation per pixel.
fn Pixmap::blend_pixmap_multiply_screen(
  self : Pixmap,
  src : Pixmap,
  src_x : Int32,
  src_y : Int32,
  x_start : Int32,
  y_start : Int32,
  x_end : Int32,
  y_end : Int32,
  opacity : Double,
  blend_mode : BlendMode,
) -> PixelRect? {
  let alpha_lut = source_alpha_lut(opacity)
  let product_lut = blend_byte_product_table()
  let is_multiply = blend_mode is Multiply
  let src_pixels = src.pixels
  let src_stride = src.width.to_int() * 4
  let pixels = self.pixels
  let stride = self.width.to_int() * 4
  let mut dirty_left : Int32 = x_end
  let mut dirty_right : Int32 = x_start
  let mut dirty_top : Int32 = y_end
  let mut dirty_bottom : Int32 = y_start
  for py in y_start..<y_end {
    let row = py.to_int() * stride
    let src_row = (py - src_y).to_int() * src_stride
    let mut row_left : Int32 = x_end
    let mut row_right : Int32 = x_start
    for px in x_start..<x_end {
      let s = src_row + (px - src_x).to_int() * 4
      let sa = alpha_lut[src_pixels[s + 3].to_int()].to_int()
      if sa > 0 {
        let idx = row + px.to_int() * 4
        let sr = src_pixels[s].to_int()
        let sg = src_pixels[s + 1].to_int()
        let sb = src_pixels[s + 2].to_int()
        let da = pixels[idx + 3].to_int()
        let dr = pixels[idx].to_int()
        let dg = pixels[idx + 1].to_int()
        let db = pixels[idx + 2].to_int()
        if da == 255 {
          // Opaque destination: inv_da == 0, out_a == 255, and the general
          // formula reduces to a single-rounding lerp between the blended
          // channel and the destination channel. The layer benchmark
          // composites onto the opaque clear colour, so this is the common
          // case.
          let inv_sa = 255 - sa
          let blended_r = if is_multiply {
            product_lut[sr * 256 + dr].to_int()
          } else {
            255 - product_lut[(255 - sr) * 256 + (255 - dr)].to_int()
          }
          let blended_g = if is_multiply {
            product_lut[sg * 256 + dg].to_int()
          } else {
            255 - product_lut[(255 - sg) * 256 + (255 - dg)].to_int()
          }
          let blended_b = if is_multiply {
            product_lut[sb * 256 + db].to_int()
          } else {
            255 - product_lut[(255 - sb) * 256 + (255 - db)].to_int()
          }
          pixels[idx] = clamp_byte((blended_r * sa + dr * inv_sa + 127) / 255)
          pixels[idx + 1] = clamp_byte(
            (blended_g * sa + dg * inv_sa + 127) / 255,
          )
          pixels[idx + 2] = clamp_byte(
            (blended_b * sa + db * inv_sa + 127) / 255,
          )
          pixels[idx + 3] = 255
          if px < row_left {
            row_left = px
          }
          if px + 1 > row_right {
            row_right = px + 1
          }
          continue
        }
        let inv_sa = 255 - sa
        let inv_da = 255 - da
        let out_a = sa + (da * inv_sa + 127) / 255
        let blended_r = if is_multiply {
          product_lut[sr * 256 + dr].to_int()
        } else {
          255 - product_lut[(255 - sr) * 256 + (255 - dr)].to_int()
        }
        let blended_g = if is_multiply {
          product_lut[sg * 256 + dg].to_int()
        } else {
          255 - product_lut[(255 - sg) * 256 + (255 - dg)].to_int()
        }
        let blended_b = if is_multiply {
          product_lut[sb * 256 + db].to_int()
        } else {
          255 - product_lut[(255 - sb) * 256 + (255 - db)].to_int()
        }
        let denom = out_a * 255
        let half = denom / 2
        let r_premul = blended_r * sa * da + sr * sa * inv_da + dr * da * inv_sa
        let g_premul = blended_g * sa * da + sg * sa * inv_da + dg * da * inv_sa
        let b_premul = blended_b * sa * da + sb * sa * inv_da + db * da * inv_sa
        pixels[idx] = clamp_byte((r_premul + half) / denom)
        pixels[idx + 1] = clamp_byte((g_premul + half) / denom)
        pixels[idx + 2] = clamp_byte((b_premul + half) / denom)
        pixels[idx + 3] = clamp_byte(out_a)
        if px < row_left {
          row_left = px
        }
        if px + 1 > row_right {
          row_right = px + 1
        }
      }
    }
    if row_left < row_right {
      if row_left < dirty_left {
        dirty_left = row_left
      }
      if row_right > dirty_right {
        dirty_right = row_right
      }
      if py < dirty_top {
        dirty_top = py
      }
      dirty_bottom = py + 1
    }
  }
  guard dirty_left < dirty_right else { return None }
  Some(
    PixelRect::new(
      x=dirty_left,
      y=dirty_top,
      width=dirty_right - dirty_left,
      height=dirty_bottom - dirty_top,
    ),
  )
}

///|
/// Composite a grayscale coverage mask over the existing pixels
pub fn Pixmap::blend_mask(
  self : Pixmap,
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
  mask : FixedArray[Byte],
  color : Color,
) -> Unit {
  guard width > 0 && height > 0 && mask.length() >= width * height else {
    return
  }
  for my in 0..<height {
    for mx in 0..<width {
      let coverage = mask[my * width + mx].to_int()
      if coverage > 0 {
        let alpha = (color.a.to_int() * coverage + 127) / 255
        self.blend_pixel(x + mx, y + my, color.with_alpha(clamp_byte(alpha)))
      }
    }
  }
}

///|
/// Composite a source rectangle from a grayscale coverage mask over this pixmap.
pub fn Pixmap::blend_mask_rect(
  self : Pixmap,
  x : Int32,
  y : Int32,
  mask_width : Int32,
  mask_height : Int32,
  mask : FixedArray[Byte],
  src_rect : PixelRect,
  color : Color,
) -> Unit {
  guard mask_width > 0 &&
    mask_height > 0 &&
    mask.length() >= mask_width * mask_height else {
    return
  }
  let mask_bounds = PixelRect::new(
    x=0,
    y=0,
    width=mask_width,
    height=mask_height,
  )
  match src_rect.clip_to(mask_bounds) {
    Some(clipped_src) => {
      let dst_x = x + clipped_src.x - src_rect.x
      let dst_y = y + clipped_src.y - src_rect.y
      let x_start = dst_x.max(0)
      let y_start = dst_y.max(0)
      let x_end = (dst_x + clipped_src.width).min(self.width)
      let y_end = (dst_y + clipped_src.height).min(self.height)
      guard x_start < x_end && y_start < y_end else { return }
      for py in y_start..<y_end {
        for px in x_start..<x_end {
          let mask_x = clipped_src.x + px - dst_x
          let mask_y = clipped_src.y + py - dst_y
          let coverage = mask[mask_y * mask_width + mask_x].to_int()
          if coverage > 0 {
            let alpha = (color.a.to_int() * coverage + 127) / 255
            self.blend_pixel(px, py, color.with_alpha(clamp_byte(alpha)))
          }
        }
      }
    }
    None => ()
  }
}

///|
/// Composite another pixmap over this pixmap at the given destination position.
pub fn Pixmap::blend_pixmap(
  self : Pixmap,
  x : Int32,
  y : Int32,
  src : Pixmap,
  opacity : Double,
) -> Unit {
  guard src.get_width() > 0 && src.get_height() > 0 else { return }
  let x_start = x.max(0)
  let y_start = y.max(0)
  let x_end = (x + src.get_width()).min(self.width)
  let y_end = (y + src.get_height()).min(self.height)
  guard x_start < x_end && y_start < y_end else { return }
  ignore(
    self.blend_pixmap_source_over(
      src, x, y, x_start, y_start, x_end, y_end, opacity,
    ),
  )
}

///|
/// Composite a source pixmap rectangle over this pixmap at the destination
/// position corresponding to the requested source rectangle's top-left corner.
pub fn Pixmap::blend_pixmap_rect(
  self : Pixmap,
  x : Int32,
  y : Int32,
  src : Pixmap,
  src_rect : PixelRect,
  opacity : Double,
) -> Unit {
  guard src.get_width() > 0 && src.get_height() > 0 else { return }
  let src_bounds = PixelRect::new(
    x=0,
    y=0,
    width=src.get_width(),
    height=src.get_height(),
  )
  match src_rect.clip_to(src_bounds) {
    Some(clipped_src) => {
      let dst_x = x + clipped_src.x - src_rect.x
      let dst_y = y + clipped_src.y - src_rect.y
      let x_start = dst_x.max(0)
      let y_start = dst_y.max(0)
      let x_end = (dst_x + clipped_src.width).min(self.width)
      let y_end = (dst_y + clipped_src.height).min(self.height)
      guard x_start < x_end && y_start < y_end else { return }
      ignore(
        self.blend_pixmap_source_over(
          src,
          dst_x - clipped_src.x,
          dst_y - clipped_src.y,
          x_start,
          y_start,
          x_end,
          y_end,
          opacity,
        ),
      )
    }
    None => ()
  }
}

///|
/// Composite another pixmap scaled to the given destination size.
pub fn Pixmap::blend_scaled_pixmap(
  self : Pixmap,
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
  src : Pixmap,
  opacity : Double,
) -> Unit {
  guard width > 0 && height > 0 else { return }
  guard src.get_width() > 0 && src.get_height() > 0 else { return }
  let x_start = x.max(0)
  let y_start = y.max(0)
  let x_end = (x + width).min(self.width)
  let y_end = (y + height).min(self.height)
  guard x_start < x_end && y_start < y_end else { return }
  ignore(
    blend_scaled_pixmap_region(
      self,
      x,
      y,
      width,
      height,
      src,
      opacity,
      None,
      SourceOver,
      x_start,
      y_start,
      x_end,
      y_end,
    ),
  )
}

///|
/// Composite another pixmap scaled with bilinear sampling.
pub fn Pixmap::blend_scaled_pixmap_bilinear(
  self : Pixmap,
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
  src : Pixmap,
  opacity : Double,
) -> Unit {
  guard width > 0 && height > 0 else { return }
  guard src.get_width() > 0 && src.get_height() > 0 else { return }
  let x_start = x.max(0)
  let y_start = y.max(0)
  let x_end = (x + width).min(self.width)
  let y_end = (y + height).min(self.height)
  guard x_start < x_end && y_start < y_end else { return }
  ignore(
    blend_scaled_pixmap_bilinear_region(
      self,
      x,
      y,
      width,
      height,
      src,
      opacity,
      None,
      SourceOver,
      x_start,
      y_start,
      x_end,
      y_end,
    ),
  )
}

///|
/// Composite another pixmap scaled with bicubic sampling.
pub fn Pixmap::blend_scaled_pixmap_bicubic(
  self : Pixmap,
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
  src : Pixmap,
  opacity : Double,
) -> Unit {
  guard width > 0 && height > 0 else { return }
  guard src.get_width() > 0 && src.get_height() > 0 else { return }
  let x_start = x.max(0)
  let y_start = y.max(0)
  let x_end = (x + width).min(self.width)
  let y_end = (y + height).min(self.height)
  guard x_start < x_end && y_start < y_end else { return }
  ignore(
    blend_scaled_pixmap_bicubic_region(
      self,
      x,
      y,
      width,
      height,
      src,
      opacity,
      None,
      SourceOver,
      x_start,
      y_start,
      x_end,
      y_end,
    ),
  )
}

///|
/// Composite another pixmap scaled with an explicit sampling mode.
pub fn Pixmap::blend_sampled_pixmap(
  self : Pixmap,
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
  src : Pixmap,
  opacity : Double,
  sampling : ImageSampling,
) -> Unit {
  match sampling {
    Nearest => self.blend_scaled_pixmap(x, y, width, height, src, opacity)
    Bilinear =>
      self.blend_scaled_pixmap_bilinear(x, y, width, height, src, opacity)
    Bicubic =>
      self.blend_scaled_pixmap_bicubic(x, y, width, height, src, opacity)
  }
}

///|
/// Composite another pixmap scaled with a quality strategy.
pub fn Pixmap::blend_quality_pixmap(
  self : Pixmap,
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
  src : Pixmap,
  opacity : Double,
  quality : ImageQuality,
) -> Unit {
  self.blend_sampled_pixmap(
    x,
    y,
    width,
    height,
    src,
    opacity,
    quality.to_sampling(),
  )
}

///|
/// Composite a source pixmap rectangle scaled to the given destination size.
pub fn Pixmap::blend_scaled_pixmap_rect(
  self : Pixmap,
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
  src : Pixmap,
  src_rect : PixelRect,
  opacity : Double,
) -> Unit {
  self.blend_sampled_pixmap_rect(
    x,
    y,
    width,
    height,
    src,
    src_rect,
    opacity,
    Nearest,
  )
}

///|
/// Composite a source pixmap rectangle scaled with bilinear sampling.
pub fn Pixmap::blend_scaled_pixmap_rect_bilinear(
  self : Pixmap,
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
  src : Pixmap,
  src_rect : PixelRect,
  opacity : Double,
) -> Unit {
  self.blend_sampled_pixmap_rect(
    x,
    y,
    width,
    height,
    src,
    src_rect,
    opacity,
    Bilinear,
  )
}

///|
/// Composite a source pixmap rectangle scaled with bicubic sampling.
pub fn Pixmap::blend_scaled_pixmap_rect_bicubic(
  self : Pixmap,
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
  src : Pixmap,
  src_rect : PixelRect,
  opacity : Double,
) -> Unit {
  self.blend_sampled_pixmap_rect(
    x,
    y,
    width,
    height,
    src,
    src_rect,
    opacity,
    Bicubic,
  )
}

///|
/// Composite a source pixmap rectangle scaled with an explicit sampling mode.
pub fn Pixmap::blend_sampled_pixmap_rect(
  self : Pixmap,
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
  src : Pixmap,
  src_rect : PixelRect,
  opacity : Double,
  sampling : ImageSampling,
) -> Unit {
  guard width > 0 && height > 0 else { return }
  guard src.get_width() > 0 && src.get_height() > 0 else { return }
  let src_bounds = PixelRect::new(
    x=0,
    y=0,
    width=src.get_width(),
    height=src.get_height(),
  )
  match src_rect.clip_to(src_bounds) {
    Some(clipped_src) => {
      let x_start = x.max(0)
      let y_start = y.max(0)
      let x_end = (x + width).min(self.width)
      let y_end = (y + height).min(self.height)
      guard x_start < x_end && y_start < y_end else { return }
      ignore(
        blend_sampled_pixmap_rect_region(
          self,
          x,
          y,
          width,
          height,
          src,
          clipped_src,
          opacity,
          None,
          sampling,
          SourceOver,
          x_start,
          y_start,
          x_end,
          y_end,
        ),
      )
    }
    None => ()
  }
}

///|
/// Composite a source pixmap rectangle scaled with a quality strategy.
pub fn Pixmap::blend_quality_pixmap_rect(
  self : Pixmap,
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
  src : Pixmap,
  src_rect : PixelRect,
  opacity : Double,
  quality : ImageQuality,
) -> Unit {
  self.blend_sampled_pixmap_rect(
    x,
    y,
    width,
    height,
    src,
    src_rect,
    opacity,
    quality.to_sampling(),
  )
}

///|
/// Composite a source pixmap rectangle repeatedly into the destination area.
pub fn Pixmap::blend_tiled_pixmap_rect(
  self : Pixmap,
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
  src : Pixmap,
  src_rect : PixelRect,
  opacity : Double,
) -> Unit {
  guard width > 0 && height > 0 else { return }
  guard src.get_width() > 0 && src.get_height() > 0 else { return }
  let src_bounds = PixelRect::new(
    x=0,
    y=0,
    width=src.get_width(),
    height=src.get_height(),
  )
  match src_rect.clip_to(src_bounds) {
    Some(clipped_src) => {
      let x_start = x.max(0)
      let y_start = y.max(0)
      let x_end = (x + width).min(self.width)
      let y_end = (y + height).min(self.height)
      guard x_start < x_end && y_start < y_end else { return }
      ignore(
        blend_tiled_pixmap_rect_region(
          self,
          x,
          y,
          width,
          height,
          src,
          clipped_src,
          opacity,
          None,
          SourceOver,
          x_start,
          y_start,
          x_end,
          y_end,
        ),
      )
    }
    None => ()
  }
}

///|
/// Composite a source pixmap using nine-patch scaling.
pub fn Pixmap::blend_nine_patch_pixmap(
  self : Pixmap,
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
  src : Pixmap,
  insets : NinePatchInsets,
  opacity : Double,
  sampling : ImageSampling,
) -> Unit {
  guard width > 0 && height > 0 else { return }
  guard src.get_width() > 0 && src.get_height() > 0 else { return }
  let x_start = x.max(0)
  let y_start = y.max(0)
  let x_end = (x + width).min(self.width)
  let y_end = (y + height).min(self.height)
  guard x_start < x_end && y_start < y_end else { return }
  ignore(
    blend_nine_patch_pixmap_region(
      self,
      x,
      y,
      width,
      height,
      src,
      insets,
      opacity,
      None,
      sampling,
      SourceOver,
      x_start,
      y_start,
      x_end,
      y_end,
    ),
  )
}

///|
/// Composite a source pixmap using nine-patch scaling and a quality strategy.
pub fn Pixmap::blend_quality_nine_patch_pixmap(
  self : Pixmap,
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
  src : Pixmap,
  insets : NinePatchInsets,
  opacity : Double,
  quality : ImageQuality,
) -> Unit {
  self.blend_nine_patch_pixmap(
    x,
    y,
    width,
    height,
    src,
    insets,
    opacity,
    quality.to_sampling(),
  )
}

///|
fn blend_nine_patch_pixmap_region(
  dst : Pixmap,
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
  src : Pixmap,
  insets : NinePatchInsets,
  opacity : Double,
  filter : PaintFilter?,
  sampling : ImageSampling,
  blend_mode : BlendMode,
  x_start : Int32,
  y_start : Int32,
  x_end : Int32,
  y_end : Int32,
) -> Bool {
  let slices = make_nine_patch_slices(
    src.get_width(),
    src.get_height(),
    width,
    height,
    insets,
  )
  let mut did_blend = false
  if blend_nine_patch_segment(
      dst,
      x,
      y,
      0,
      0,
      slices.dst_left,
      slices.dst_top,
      src,
      PixelRect::new(x=0, y=0, width=slices.src_left, height=slices.src_top),
      opacity,
      filter,
      sampling,
      blend_mode,
      x_start,
      y_start,
      x_end,
      y_end,
    ) {
    did_blend = true
  }
  if blend_nine_patch_segment(
      dst,
      x,
      y,
      slices.dst_left,
      0,
      width - slices.dst_left - slices.dst_right,
      slices.dst_top,
      src,
      PixelRect::new(
        x=slices.src_left,
        y=0,
        width=src.get_width() - slices.src_left - slices.src_right,
        height=slices.src_top,
      ),
      opacity,
      filter,
      sampling,
      blend_mode,
      x_start,
      y_start,
      x_end,
      y_end,
    ) {
    did_blend = true
  }
  if blend_nine_patch_segment(
      dst,
      x,
      y,
      width - slices.dst_right,
      0,
      slices.dst_right,
      slices.dst_top,
      src,
      PixelRect::new(
        x=src.get_width() - slices.src_right,
        y=0,
        width=slices.src_right,
        height=slices.src_top,
      ),
      opacity,
      filter,
      sampling,
      blend_mode,
      x_start,
      y_start,
      x_end,
      y_end,
    ) {
    did_blend = true
  }
  if blend_nine_patch_segment(
      dst,
      x,
      y,
      0,
      slices.dst_top,
      slices.dst_left,
      height - slices.dst_top - slices.dst_bottom,
      src,
      PixelRect::new(
        x=0,
        y=slices.src_top,
        width=slices.src_left,
        height=src.get_height() - slices.src_top - slices.src_bottom,
      ),
      opacity,
      filter,
      sampling,
      blend_mode,
      x_start,
      y_start,
      x_end,
      y_end,
    ) {
    did_blend = true
  }
  if blend_nine_patch_segment(
      dst,
      x,
      y,
      slices.dst_left,
      slices.dst_top,
      width - slices.dst_left - slices.dst_right,
      height - slices.dst_top - slices.dst_bottom,
      src,
      PixelRect::new(
        x=slices.src_left,
        y=slices.src_top,
        width=src.get_width() - slices.src_left - slices.src_right,
        height=src.get_height() - slices.src_top - slices.src_bottom,
      ),
      opacity,
      filter,
      sampling,
      blend_mode,
      x_start,
      y_start,
      x_end,
      y_end,
    ) {
    did_blend = true
  }
  if blend_nine_patch_segment(
      dst,
      x,
      y,
      width - slices.dst_right,
      slices.dst_top,
      slices.dst_right,
      height - slices.dst_top - slices.dst_bottom,
      src,
      PixelRect::new(
        x=src.get_width() - slices.src_right,
        y=slices.src_top,
        width=slices.src_right,
        height=src.get_height() - slices.src_top - slices.src_bottom,
      ),
      opacity,
      filter,
      sampling,
      blend_mode,
      x_start,
      y_start,
      x_end,
      y_end,
    ) {
    did_blend = true
  }
  if blend_nine_patch_segment(
      dst,
      x,
      y,
      0,
      height - slices.dst_bottom,
      slices.dst_left,
      slices.dst_bottom,
      src,
      PixelRect::new(
        x=0,
        y=src.get_height() - slices.src_bottom,
        width=slices.src_left,
        height=slices.src_bottom,
      ),
      opacity,
      filter,
      sampling,
      blend_mode,
      x_start,
      y_start,
      x_end,
      y_end,
    ) {
    did_blend = true
  }
  if blend_nine_patch_segment(
      dst,
      x,
      y,
      slices.dst_left,
      height - slices.dst_bottom,
      width - slices.dst_left - slices.dst_right,
      slices.dst_bottom,
      src,
      PixelRect::new(
        x=slices.src_left,
        y=src.get_height() - slices.src_bottom,
        width=src.get_width() - slices.src_left - slices.src_right,
        height=slices.src_bottom,
      ),
      opacity,
      filter,
      sampling,
      blend_mode,
      x_start,
      y_start,
      x_end,
      y_end,
    ) {
    did_blend = true
  }
  if blend_nine_patch_segment(
      dst,
      x,
      y,
      width - slices.dst_right,
      height - slices.dst_bottom,
      slices.dst_right,
      slices.dst_bottom,
      src,
      PixelRect::new(
        x=src.get_width() - slices.src_right,
        y=src.get_height() - slices.src_bottom,
        width=slices.src_right,
        height=slices.src_bottom,
      ),
      opacity,
      filter,
      sampling,
      blend_mode,
      x_start,
      y_start,
      x_end,
      y_end,
    ) {
    did_blend = true
  }
  did_blend
}

///|
fn make_nine_patch_slices(
  src_width : Int32,
  src_height : Int32,
  dst_width : Int32,
  dst_height : Int32,
  insets : NinePatchInsets,
) -> NinePatchSlices {
  let (src_left, src_right) = clamp_edge_pair(
    src_width,
    insets.left,
    insets.right,
  )
  let (src_top, src_bottom) = clamp_edge_pair(
    src_height,
    insets.top,
    insets.bottom,
  )
  let (dst_left, dst_right) = clamp_edge_pair(dst_width, src_left, src_right)
  let (dst_top, dst_bottom) = clamp_edge_pair(dst_height, src_top, src_bottom)
  {
    src_left,
    src_right,
    src_top,
    src_bottom,
    dst_left,
    dst_right,
    dst_top,
    dst_bottom,
  }
}

///|
fn clamp_edge_pair(total : Int32, start : Int32, end : Int32) -> (Int32, Int32) {
  guard total > 0 else { return (0, 0) }
  let clamped_start = start.max(0).min(total)
  let clamped_end = end.max(0).min(total - clamped_start)
  (clamped_start, clamped_end)
}

///|
fn blend_nine_patch_segment(
  dst : Pixmap,
  patch_x : Int32,
  patch_y : Int32,
  dst_offset_x : Int32,
  dst_offset_y : Int32,
  dst_width : Int32,
  dst_height : Int32,
  src : Pixmap,
  src_rect : PixelRect,
  opacity : Double,
  filter : PaintFilter?,
  sampling : ImageSampling,
  blend_mode : BlendMode,
  x_start : Int32,
  y_start : Int32,
  x_end : Int32,
  y_end : Int32,
) -> Bool {
  guard dst_width > 0 && dst_height > 0 else { return false }
  guard src_rect.width > 0 && src_rect.height > 0 else { return false }
  let dst_x = patch_x + dst_offset_x
  let dst_y = patch_y + dst_offset_y
  let segment_x_start = x_start.max(dst_x)
  let segment_y_start = y_start.max(dst_y)
  let segment_x_end = x_end.min(dst_x + dst_width)
  let segment_y_end = y_end.min(dst_y + dst_height)
  guard segment_x_start < segment_x_end && segment_y_start < segment_y_end else {
    return false
  }
  blend_sampled_pixmap_rect_region(
    dst, dst_x, dst_y, dst_width, dst_height, src, src_rect, opacity, filter, sampling,
    blend_mode, segment_x_start, segment_y_start, segment_x_end, segment_y_end,
  )
}

///|
fn blend_sampled_pixmap_rect_region(
  dst : Pixmap,
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
  src : Pixmap,
  src_rect : PixelRect,
  opacity : Double,
  filter : PaintFilter?,
  sampling : ImageSampling,
  blend_mode : BlendMode,
  x_start : Int32,
  y_start : Int32,
  x_end : Int32,
  y_end : Int32,
) -> Bool {
  match sampling {
    Nearest =>
      blend_scaled_pixmap_rect_region(
        dst, x, y, width, height, src, src_rect, opacity, filter, blend_mode, x_start,
        y_start, x_end, y_end,
      )
    Bilinear =>
      blend_scaled_pixmap_rect_bilinear_region(
        dst, x, y, width, height, src, src_rect, opacity, filter, blend_mode, x_start,
        y_start, x_end, y_end,
      )
    Bicubic =>
      blend_scaled_pixmap_rect_bicubic_region(
        dst, x, y, width, height, src, src_rect, opacity, filter, blend_mode, x_start,
        y_start, x_end, y_end,
      )
  }
}

///|
fn blend_tiled_pixmap_rect_region(
  dst : Pixmap,
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
  src : Pixmap,
  src_rect : PixelRect,
  opacity : Double,
  filter : PaintFilter?,
  blend_mode : BlendMode,
  x_start : Int32,
  y_start : Int32,
  x_end : Int32,
  y_end : Int32,
) -> Bool {
  guard width > 0 && height > 0 else { return false }
  guard src_rect.width > 0 && src_rect.height > 0 else { return false }
  let mut did_blend = false
  for py in y_start..<y_end {
    let src_y = src_rect.y + positive_mod(py - y, src_rect.height)
    for px in x_start..<x_end {
      let src_x = src_rect.x + positive_mod(px - x, src_rect.width)
      let src_color = sample_source_color_with_filter(
        src.get_pixel(src_x, src_y),
        filter,
        opacity,
      )
      if blend_sampled_source_pixel(dst, px, py, src_color, blend_mode) {
        did_blend = true
      }
    }
  }
  did_blend
}

///|
fn blend_scaled_pixmap_rect_region(
  dst : Pixmap,
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
  src : Pixmap,
  src_rect : PixelRect,
  opacity : Double,
  filter : PaintFilter?,
  blend_mode : BlendMode,
  x_start : Int32,
  y_start : Int32,
  x_end : Int32,
  y_end : Int32,
) -> Bool {
  guard width > 0 && height > 0 else { return false }
  guard src_rect.width > 0 && src_rect.height > 0 else { return false }
  let mut did_blend = false
  for py in y_start..<y_end {
    let src_y = src_rect.y +
      scaled_source_index(py - y, height, src_rect.height)
    for px in x_start..<x_end {
      let src_x = src_rect.x +
        scaled_source_index(px - x, width, src_rect.width)
      let src_color = sample_source_color_with_filter(
        src.get_pixel(src_x, src_y),
        filter,
        opacity,
      )
      if blend_sampled_source_pixel(dst, px, py, src_color, blend_mode) {
        did_blend = true
      }
    }
  }
  did_blend
}

///|
fn blend_scaled_pixmap_rect_bilinear_region(
  dst : Pixmap,
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
  src : Pixmap,
  src_rect : PixelRect,
  opacity : Double,
  filter : PaintFilter?,
  blend_mode : BlendMode,
  x_start : Int32,
  y_start : Int32,
  x_end : Int32,
  y_end : Int32,
) -> Bool {
  guard width > 0 && height > 0 else { return false }
  guard src_rect.width > 0 && src_rect.height > 0 else { return false }
  if blend_mode is SourceOver && paint_filter_option_is_none_or_identity(filter) {
    return blend_scaled_pixmap_rect_bilinear_source_over_fast(
      dst, x, y, width, height, src, src_rect, opacity, x_start, y_start, x_end,
      y_end,
    )
  }
  let mut did_blend = false
  for py in y_start..<y_end {
    let src_y = src_rect.y.to_double() +
      scaled_source_position(py - y, height, src_rect.height)
    for px in x_start..<x_end {
      let src_x = src_rect.x.to_double() +
        scaled_source_position(px - x, width, src_rect.width)
      let src_color = sample_source_color_with_filter(
        sample_bilinear_rect(src, src_x, src_y, src_rect),
        filter,
        opacity,
      )
      if blend_sampled_source_pixel(dst, px, py, src_color, blend_mode) {
        did_blend = true
      }
    }
  }
  did_blend
}

///|
/// Bilinear SourceOver fast path for straight-alpha pixmaps.
///
/// The per-column source indices, interpolation fractions and complements are
/// precomputed once per draw, and the per-row source offsets and fractions are
/// precomputed once per draw as well. Every source pixel inside the sampled
/// rectangle is premultiplied once so the destination pixel loop performs the
/// same exact double expression as `sample_bilinear_rect` without repeating
/// the per-corner alpha multiplications. Opaque and translucent scaled source
/// alphas dispatch to separate composite branches that preserve the original
/// `Color::blend_over` rounding, and non-opaque destinations keep the general
/// Porter-Duff arithmetic inline. Filters, other blend modes and degenerate
/// inputs stay on the existing general path.
fn blend_scaled_pixmap_rect_bilinear_source_over_fast(
  dst : Pixmap,
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
  src : Pixmap,
  src_rect : PixelRect,
  opacity : Double,
  x_start : Int32,
  y_start : Int32,
  x_end : Int32,
  y_end : Int32,
) -> Bool {
  guard width > 0 && height > 0 else { return false }
  guard src_rect.width > 0 && src_rect.height > 0 else { return false }
  guard x_start < x_end && y_start < y_end else { return false }
  guard src.get_width() > 0 && src.get_height() > 0 else { return false }
  let src_width = src.get_width()
  let src_height = src.get_height()
  let left = src_rect.x.max(0).min(src_width - 1)
  let top = src_rect.y.max(0).min(src_height - 1)
  let right = src_rect.right().max(left + 1).min(src_width)
  let bottom = src_rect.bottom().max(top + 1).min(src_height)
  let table_width = right - left
  let table_height = bottom - top
  guard table_width > 0 && table_height > 0 else { return false }
  let column_count = x_end - x_start
  let row_count = y_end - y_start
  let x0_columns : FixedArray[Int32] = FixedArray::make(column_count, 0)
  let x1_columns : FixedArray[Int32] = FixedArray::make(column_count, 0)
  let tx_columns : FixedArray[Double] = FixedArray::make(column_count, 0.0)
  let inv_tx_columns : FixedArray[Double] = FixedArray::make(column_count, 0.0)
  let tx_source_size = src_rect.width
  let ty_source_size = src_rect.height
  let src_left = src_rect.x.to_double()
  let src_top = src_rect.y.to_double()
  for column in 0..<column_count {
    let px = x_start + column
    let src_x = src_left + scaled_source_position(px - x, width, tx_source_size)
    let x_floor = floor_to_int(src_x)
    let x0 = x_floor.max(left).min(right - 1)
    let x1 = (x_floor + 1).max(left).min(right - 1)
    let tx = (src_x - x_floor.to_double()).max(0.0).min(1.0)
    x0_columns.unsafe_set(column, x0 - left)
    x1_columns.unsafe_set(column, x1 - left)
    tx_columns.unsafe_set(column, tx)
    inv_tx_columns.unsafe_set(column, 1.0 - tx)
  }
  let y0_rows : FixedArray[Int32] = FixedArray::make(row_count, 0)
  let y1_rows : FixedArray[Int32] = FixedArray::make(row_count, 0)
  let ty_rows : FixedArray[Double] = FixedArray::make(row_count, 0.0)
  let inv_ty_rows : FixedArray[Double] = FixedArray::make(row_count, 0.0)
  for row in 0..<row_count {
    let py = y_start + row
    let src_y = src_top + scaled_source_position(py - y, height, ty_source_size)
    let y_floor = floor_to_int(src_y)
    let y0 = y_floor.max(top).min(bottom - 1)
    let y1 = (y_floor + 1).max(top).min(bottom - 1)
    let ty = (src_y - y_floor.to_double()).max(0.0).min(1.0)
    y0_rows.unsafe_set(row, (y0 - top) * table_width)
    y1_rows.unsafe_set(row, (y1 - top) * table_width)
    ty_rows.unsafe_set(row, ty)
    inv_ty_rows.unsafe_set(row, 1.0 - ty)
  }
  let table_size = table_width * table_height
  let premul_red : FixedArray[Double] = FixedArray::make(table_size, 0.0)
  let premul_green : FixedArray[Double] = FixedArray::make(table_size, 0.0)
  let premul_blue : FixedArray[Double] = FixedArray::make(table_size, 0.0)
  let alpha_table : FixedArray[Double] = FixedArray::make(table_size, 0.0)
  let src_pixels = src.pixels
  let src_stride = src_width.to_int() * 4
  for sy in 0..<table_height {
    let source_row = (top + sy).to_int() * src_stride
    let table_row = sy.to_int() * table_width.to_int()
    for sx in 0..<table_width {
      let source_offset = source_row + (left + sx).to_int() * 4
      let table_offset = table_row + sx.to_int()
      let alpha_value = src_pixels.unsafe_get(source_offset + 3).to_int()
      let alpha_double = alpha_value.to_double()
      alpha_table.unsafe_set(table_offset, alpha_double)
      premul_red.unsafe_set(
        table_offset,
        src_pixels.unsafe_get(source_offset).to_int().to_double() *
        alpha_double /
        255.0,
      )
      premul_green.unsafe_set(
        table_offset,
        src_pixels.unsafe_get(source_offset + 1).to_int().to_double() *
        alpha_double /
        255.0,
      )
      premul_blue.unsafe_set(
        table_offset,
        src_pixels.unsafe_get(source_offset + 2).to_int().to_double() *
        alpha_double /
        255.0,
      )
    }
  }
  let alpha_lut = source_alpha_lut(opacity)
  let dst_pixels = dst.pixels
  let dst_stride = dst.width.to_int() * 4
  let mut did_blend = false
  for row in 0..<row_count {
    let py = y_start + row
    let row0 = y0_rows.unsafe_get(row)
    let row1 = y1_rows.unsafe_get(row)
    let ty = ty_rows.unsafe_get(row)
    let inv_ty = inv_ty_rows.unsafe_get(row)
    let dst_row = py.to_int() * dst_stride
    for column in 0..<column_count {
      let px = x_start + column
      let tx = tx_columns.unsafe_get(column)
      let inv_tx = inv_tx_columns.unsafe_get(column)
      let x0 = x0_columns.unsafe_get(column)
      let x1 = x1_columns.unsafe_get(column)
      let p00 = row0 + x0
      let p10 = row0 + x1
      let p01 = row1 + x0
      let p11 = row1 + x1
      let a00 = alpha_table.unsafe_get(p00)
      let a10 = alpha_table.unsafe_get(p10)
      let a01 = alpha_table.unsafe_get(p01)
      let a11 = alpha_table.unsafe_get(p11)
      let top_a = a00 * inv_tx + a10 * tx
      let bottom_a = a01 * inv_tx + a11 * tx
      let alpha_value = top_a * inv_ty + bottom_a * ty
      let alpha_byte = clamp_byte((alpha_value + 0.5).to_int())
      let scaled_alpha = alpha_lut.unsafe_get(alpha_byte.to_int()).to_int()
      if scaled_alpha <= 0 {
        continue
      }
      did_blend = true
      let top_r = premul_red.unsafe_get(p00) * inv_tx +
        premul_red.unsafe_get(p10) * tx
      let bottom_r = premul_red.unsafe_get(p01) * inv_tx +
        premul_red.unsafe_get(p11) * tx
      let premul_r = top_r * inv_ty + bottom_r * ty
      let top_g = premul_green.unsafe_get(p00) * inv_tx +
        premul_green.unsafe_get(p10) * tx
      let bottom_g = premul_green.unsafe_get(p01) * inv_tx +
        premul_green.unsafe_get(p11) * tx
      let premul_g = top_g * inv_ty + bottom_g * ty
      let top_b = premul_blue.unsafe_get(p00) * inv_tx +
        premul_blue.unsafe_get(p10) * tx
      let bottom_b = premul_blue.unsafe_get(p01) * inv_tx +
        premul_blue.unsafe_get(p11) * tx
      let premul_b = top_b * inv_ty + bottom_b * ty
      let out_r = clamp_byte((premul_r * 255.0 / alpha_value + 0.5).to_int())
      let out_g = clamp_byte((premul_g * 255.0 / alpha_value + 0.5).to_int())
      let out_b = clamp_byte((premul_b * 255.0 / alpha_value + 0.5).to_int())
      let dst_offset = dst_row + px.to_int() * 4
      let dst_a = dst_pixels.unsafe_get(dst_offset + 3).to_int()
      if scaled_alpha == 255 {
        dst_pixels.unsafe_set(dst_offset, out_r)
        dst_pixels.unsafe_set(dst_offset + 1, out_g)
        dst_pixels.unsafe_set(dst_offset + 2, out_b)
        dst_pixels.unsafe_set(dst_offset + 3, 255)
      } else if dst_a == 255 {
        let inverse = 255 - scaled_alpha
        dst_pixels.unsafe_set(
          dst_offset,
          clamp_byte(
            (
              out_r.to_int() * scaled_alpha +
              dst_pixels.unsafe_get(dst_offset).to_int() * inverse +
              127
            ) /
            255,
          ),
        )
        dst_pixels.unsafe_set(
          dst_offset + 1,
          clamp_byte(
            (
              out_g.to_int() * scaled_alpha +
              dst_pixels.unsafe_get(dst_offset + 1).to_int() * inverse +
              127
            ) /
            255,
          ),
        )
        dst_pixels.unsafe_set(
          dst_offset + 2,
          clamp_byte(
            (
              out_b.to_int() * scaled_alpha +
              dst_pixels.unsafe_get(dst_offset + 2).to_int() * inverse +
              127
            ) /
            255,
          ),
        )
      } else {
        let inverse = 255 - scaled_alpha
        let out_a = scaled_alpha + (dst_a * inverse + 127) / 255
        let half_out_a = out_a / 2
        let red_premul = out_r.to_int() * scaled_alpha +
          (dst_pixels.unsafe_get(dst_offset).to_int() * dst_a * inverse + 127) /
          255
        let green_premul = out_g.to_int() * scaled_alpha +
          (
            dst_pixels.unsafe_get(dst_offset + 1).to_int() * dst_a * inverse +
            127
          ) /
          255
        let blue_premul = out_b.to_int() * scaled_alpha +
          (
            dst_pixels.unsafe_get(dst_offset + 2).to_int() * dst_a * inverse +
            127
          ) /
          255
        dst_pixels.unsafe_set(
          dst_offset,
          clamp_byte((red_premul + half_out_a) / out_a),
        )
        dst_pixels.unsafe_set(
          dst_offset + 1,
          clamp_byte((green_premul + half_out_a) / out_a),
        )
        dst_pixels.unsafe_set(
          dst_offset + 2,
          clamp_byte((blue_premul + half_out_a) / out_a),
        )
        dst_pixels.unsafe_set(dst_offset + 3, clamp_byte(out_a))
      }
    }
  }
  did_blend
}

///|
fn blend_scaled_pixmap_rect_bicubic_region(
  dst : Pixmap,
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
  src : Pixmap,
  src_rect : PixelRect,
  opacity : Double,
  filter : PaintFilter?,
  blend_mode : BlendMode,
  x_start : Int32,
  y_start : Int32,
  x_end : Int32,
  y_end : Int32,
) -> Bool {
  guard width > 0 && height > 0 else { return false }
  guard src_rect.width > 0 && src_rect.height > 0 else { return false }
  let mut did_blend = false
  for py in y_start..<y_end {
    let src_y = src_rect.y.to_double() +
      scaled_source_position(py - y, height, src_rect.height)
    for px in x_start..<x_end {
      let src_x = src_rect.x.to_double() +
        scaled_source_position(px - x, width, src_rect.width)
      let src_color = sample_source_color_with_filter(
        sample_bicubic_rect(src, src_x, src_y, src_rect),
        filter,
        opacity,
      )
      if blend_sampled_source_pixel(dst, px, py, src_color, blend_mode) {
        did_blend = true
      }
    }
  }
  did_blend
}

///|
fn blend_scaled_pixmap_region(
  dst : Pixmap,
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
  src : Pixmap,
  opacity : Double,
  filter : PaintFilter?,
  blend_mode : BlendMode,
  x_start : Int32,
  y_start : Int32,
  x_end : Int32,
  y_end : Int32,
) -> Bool {
  let mut did_blend = false
  for py in y_start..<y_end {
    let src_y = scaled_source_index(py - y, height, src.get_height())
    for px in x_start..<x_end {
      let src_x = scaled_source_index(px - x, width, src.get_width())
      let src_color = sample_source_color_with_filter(
        src.get_pixel(src_x, src_y),
        filter,
        opacity,
      )
      if blend_sampled_source_pixel(dst, px, py, src_color, blend_mode) {
        did_blend = true
      }
    }
  }
  did_blend
}

///|
fn scaled_source_index(
  dst_offset : Int32,
  dst_size : Int32,
  src_size : Int32,
) -> Int32 {
  guard dst_size > 0 && src_size > 0 else { return 0 }
  let numerator = (dst_offset * 2 + 1) * src_size
  let denominator = dst_size * 2
  (numerator / denominator).max(0).min(src_size - 1)
}

///|
fn blend_scaled_pixmap_bilinear_region(
  dst : Pixmap,
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
  src : Pixmap,
  opacity : Double,
  filter : PaintFilter?,
  blend_mode : BlendMode,
  x_start : Int32,
  y_start : Int32,
  x_end : Int32,
  y_end : Int32,
) -> Bool {
  if blend_mode is SourceOver && paint_filter_option_is_none_or_identity(filter) {
    return blend_scaled_pixmap_rect_bilinear_source_over_fast(
      dst,
      x,
      y,
      width,
      height,
      src,
      PixelRect::new(x=0, y=0, width=src.get_width(), height=src.get_height()),
      opacity,
      x_start,
      y_start,
      x_end,
      y_end,
    )
  }
  let mut did_blend = false
  for py in y_start..<y_end {
    let src_y = scaled_source_position(py - y, height, src.get_height())
    for px in x_start..<x_end {
      let src_x = scaled_source_position(px - x, width, src.get_width())
      let src_color = sample_source_color_with_filter(
        sample_bilinear(src, src_x, src_y),
        filter,
        opacity,
      )
      if blend_sampled_source_pixel(dst, px, py, src_color, blend_mode) {
        did_blend = true
      }
    }
  }
  did_blend
}

///|
fn blend_scaled_pixmap_bicubic_region(
  dst : Pixmap,
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
  src : Pixmap,
  opacity : Double,
  filter : PaintFilter?,
  blend_mode : BlendMode,
  x_start : Int32,
  y_start : Int32,
  x_end : Int32,
  y_end : Int32,
) -> Bool {
  let mut did_blend = false
  for py in y_start..<y_end {
    let src_y = scaled_source_position(py - y, height, src.get_height())
    for px in x_start..<x_end {
      let src_x = scaled_source_position(px - x, width, src.get_width())
      let src_color = sample_source_color_with_filter(
        sample_bicubic(src, src_x, src_y),
        filter,
        opacity,
      )
      if blend_sampled_source_pixel(dst, px, py, src_color, blend_mode) {
        did_blend = true
      }
    }
  }
  did_blend
}

///|
fn blend_sampled_source_pixel(
  dst : Pixmap,
  x : Int32,
  y : Int32,
  color : Color,
  blend_mode : BlendMode,
) -> Bool {
  guard should_blend_source_color(color, blend_mode) else { return false }
  dst.blend_pixel_with_mode(x, y, color, blend_mode)
  true
}

///|
fn scaled_source_position(
  dst_offset : Int32,
  dst_size : Int32,
  src_size : Int32,
) -> Double {
  guard dst_size > 0 && src_size > 0 else { return 0.0 }
  (dst_offset.to_double() + 0.5) * src_size.to_double() / dst_size.to_double() -
  0.5
}

///|
fn sample_bilinear(src : Pixmap, x : Double, y : Double) -> Color {
  let x_floor = floor_to_int(x)
  let y_floor = floor_to_int(y)
  let x0 = x_floor.max(0).min(src.get_width() - 1)
  let y0 = y_floor.max(0).min(src.get_height() - 1)
  let x1 = (x_floor + 1).max(0).min(src.get_width() - 1)
  let y1 = (y_floor + 1).max(0).min(src.get_height() - 1)
  let tx = (x - x_floor.to_double()).max(0.0).min(1.0)
  let ty = (y - y_floor.to_double()).max(0.0).min(1.0)
  let c00 = src.get_pixel(x0, y0)
  let c10 = src.get_pixel(x1, y0)
  let c01 = src.get_pixel(x0, y1)
  let c11 = src.get_pixel(x1, y1)
  let alpha = bilinear_value(
    c00.a.to_int().to_double(),
    c10.a.to_int().to_double(),
    c01.a.to_int().to_double(),
    c11.a.to_int().to_double(),
    tx,
    ty,
  )
  Color::new(
    r=unpremul_channel(
      bilinear_value(
        premul_channel(c00.r, c00.a),
        premul_channel(c10.r, c10.a),
        premul_channel(c01.r, c01.a),
        premul_channel(c11.r, c11.a),
        tx,
        ty,
      ),
      alpha,
    ),
    g=unpremul_channel(
      bilinear_value(
        premul_channel(c00.g, c00.a),
        premul_channel(c10.g, c10.a),
        premul_channel(c01.g, c01.a),
        premul_channel(c11.g, c11.a),
        tx,
        ty,
      ),
      alpha,
    ),
    b=unpremul_channel(
      bilinear_value(
        premul_channel(c00.b, c00.a),
        premul_channel(c10.b, c10.a),
        premul_channel(c01.b, c01.a),
        premul_channel(c11.b, c11.a),
        tx,
        ty,
      ),
      alpha,
    ),
    a=round_to_byte(alpha),
  )
}

///|
fn sample_bilinear_rect(
  src : Pixmap,
  x : Double,
  y : Double,
  rect : PixelRect,
) -> Color {
  let x_floor = floor_to_int(x)
  let y_floor = floor_to_int(y)
  let left = rect.x.max(0).min(src.get_width() - 1)
  let top = rect.y.max(0).min(src.get_height() - 1)
  let right = rect.right().max(left + 1).min(src.get_width())
  let bottom = rect.bottom().max(top + 1).min(src.get_height())
  let x0 = x_floor.max(left).min(right - 1)
  let y0 = y_floor.max(top).min(bottom - 1)
  let x1 = (x_floor + 1).max(left).min(right - 1)
  let y1 = (y_floor + 1).max(top).min(bottom - 1)
  let tx = (x - x_floor.to_double()).max(0.0).min(1.0)
  let ty = (y - y_floor.to_double()).max(0.0).min(1.0)
  let c00 = src.get_pixel(x0, y0)
  let c10 = src.get_pixel(x1, y0)
  let c01 = src.get_pixel(x0, y1)
  let c11 = src.get_pixel(x1, y1)
  let alpha = bilinear_value(
    c00.a.to_int().to_double(),
    c10.a.to_int().to_double(),
    c01.a.to_int().to_double(),
    c11.a.to_int().to_double(),
    tx,
    ty,
  )
  Color::new(
    r=unpremul_channel(
      bilinear_value(
        premul_channel(c00.r, c00.a),
        premul_channel(c10.r, c10.a),
        premul_channel(c01.r, c01.a),
        premul_channel(c11.r, c11.a),
        tx,
        ty,
      ),
      alpha,
    ),
    g=unpremul_channel(
      bilinear_value(
        premul_channel(c00.g, c00.a),
        premul_channel(c10.g, c10.a),
        premul_channel(c01.g, c01.a),
        premul_channel(c11.g, c11.a),
        tx,
        ty,
      ),
      alpha,
    ),
    b=unpremul_channel(
      bilinear_value(
        premul_channel(c00.b, c00.a),
        premul_channel(c10.b, c10.a),
        premul_channel(c01.b, c01.a),
        premul_channel(c11.b, c11.a),
        tx,
        ty,
      ),
      alpha,
    ),
    a=round_to_byte(alpha),
  )
}

///|
fn sample_bicubic(src : Pixmap, x : Double, y : Double) -> Color {
  let x_floor = floor_to_int(x)
  let y_floor = floor_to_int(y)
  sample_bicubic_clamped(
    src,
    x_floor,
    y_floor,
    (x - x_floor.to_double()).max(0.0).min(1.0),
    (y - y_floor.to_double()).max(0.0).min(1.0),
    0,
    0,
    src.get_width(),
    src.get_height(),
  )
}

///|
fn sample_bicubic_rect(
  src : Pixmap,
  x : Double,
  y : Double,
  rect : PixelRect,
) -> Color {
  let x_floor = floor_to_int(x)
  let y_floor = floor_to_int(y)
  let left = rect.x.max(0).min(src.get_width() - 1)
  let top = rect.y.max(0).min(src.get_height() - 1)
  let right = rect.right().max(left + 1).min(src.get_width())
  let bottom = rect.bottom().max(top + 1).min(src.get_height())
  sample_bicubic_clamped(
    src,
    x_floor,
    y_floor,
    (x - x_floor.to_double()).max(0.0).min(1.0),
    (y - y_floor.to_double()).max(0.0).min(1.0),
    left,
    top,
    right,
    bottom,
  )
}

///|
fn sample_bicubic_clamped(
  src : Pixmap,
  x_floor : Int32,
  y_floor : Int32,
  tx : Double,
  ty : Double,
  left : Int32,
  top : Int32,
  right : Int32,
  bottom : Int32,
) -> Color {
  let x0 = (x_floor - 1).max(left).min(right - 1)
  let x1 = x_floor.max(left).min(right - 1)
  let x2 = (x_floor + 1).max(left).min(right - 1)
  let x3 = (x_floor + 2).max(left).min(right - 1)
  let y0 = (y_floor - 1).max(top).min(bottom - 1)
  let y1 = y_floor.max(top).min(bottom - 1)
  let y2 = (y_floor + 1).max(top).min(bottom - 1)
  let y3 = (y_floor + 2).max(top).min(bottom - 1)
  let c00 = src.get_pixel(x0, y0)
  let c10 = src.get_pixel(x1, y0)
  let c20 = src.get_pixel(x2, y0)
  let c30 = src.get_pixel(x3, y0)
  let c01 = src.get_pixel(x0, y1)
  let c11 = src.get_pixel(x1, y1)
  let c21 = src.get_pixel(x2, y1)
  let c31 = src.get_pixel(x3, y1)
  let c02 = src.get_pixel(x0, y2)
  let c12 = src.get_pixel(x1, y2)
  let c22 = src.get_pixel(x2, y2)
  let c32 = src.get_pixel(x3, y2)
  let c03 = src.get_pixel(x0, y3)
  let c13 = src.get_pixel(x1, y3)
  let c23 = src.get_pixel(x2, y3)
  let c33 = src.get_pixel(x3, y3)
  let alpha = bicubic_grid_value(
      c00.a.to_int().to_double(),
      c10.a.to_int().to_double(),
      c20.a.to_int().to_double(),
      c30.a.to_int().to_double(),
      c01.a.to_int().to_double(),
      c11.a.to_int().to_double(),
      c21.a.to_int().to_double(),
      c31.a.to_int().to_double(),
      c02.a.to_int().to_double(),
      c12.a.to_int().to_double(),
      c22.a.to_int().to_double(),
      c32.a.to_int().to_double(),
      c03.a.to_int().to_double(),
      c13.a.to_int().to_double(),
      c23.a.to_int().to_double(),
      c33.a.to_int().to_double(),
      tx,
      ty,
    )
    .max(0.0)
    .min(255.0)
  Color::new(
    r=unpremul_channel(
      clamp_premul_channel(
        bicubic_grid_value(
          premul_channel(c00.r, c00.a),
          premul_channel(c10.r, c10.a),
          premul_channel(c20.r, c20.a),
          premul_channel(c30.r, c30.a),
          premul_channel(c01.r, c01.a),
          premul_channel(c11.r, c11.a),
          premul_channel(c21.r, c21.a),
          premul_channel(c31.r, c31.a),
          premul_channel(c02.r, c02.a),
          premul_channel(c12.r, c12.a),
          premul_channel(c22.r, c22.a),
          premul_channel(c32.r, c32.a),
          premul_channel(c03.r, c03.a),
          premul_channel(c13.r, c13.a),
          premul_channel(c23.r, c23.a),
          premul_channel(c33.r, c33.a),
          tx,
          ty,
        ),
        alpha,
      ),
      alpha,
    ),
    g=unpremul_channel(
      clamp_premul_channel(
        bicubic_grid_value(
          premul_channel(c00.g, c00.a),
          premul_channel(c10.g, c10.a),
          premul_channel(c20.g, c20.a),
          premul_channel(c30.g, c30.a),
          premul_channel(c01.g, c01.a),
          premul_channel(c11.g, c11.a),
          premul_channel(c21.g, c21.a),
          premul_channel(c31.g, c31.a),
          premul_channel(c02.g, c02.a),
          premul_channel(c12.g, c12.a),
          premul_channel(c22.g, c22.a),
          premul_channel(c32.g, c32.a),
          premul_channel(c03.g, c03.a),
          premul_channel(c13.g, c13.a),
          premul_channel(c23.g, c23.a),
          premul_channel(c33.g, c33.a),
          tx,
          ty,
        ),
        alpha,
      ),
      alpha,
    ),
    b=unpremul_channel(
      clamp_premul_channel(
        bicubic_grid_value(
          premul_channel(c00.b, c00.a),
          premul_channel(c10.b, c10.a),
          premul_channel(c20.b, c20.a),
          premul_channel(c30.b, c30.a),
          premul_channel(c01.b, c01.a),
          premul_channel(c11.b, c11.a),
          premul_channel(c21.b, c21.a),
          premul_channel(c31.b, c31.a),
          premul_channel(c02.b, c02.a),
          premul_channel(c12.b, c12.a),
          premul_channel(c22.b, c22.a),
          premul_channel(c32.b, c32.a),
          premul_channel(c03.b, c03.a),
          premul_channel(c13.b, c13.a),
          premul_channel(c23.b, c23.a),
          premul_channel(c33.b, c33.a),
          tx,
          ty,
        ),
        alpha,
      ),
      alpha,
    ),
    a=round_to_byte(alpha),
  )
}

///|
fn floor_to_int(value : Double) -> Int32 {
  let truncated = value.to_int()
  if truncated.to_double() > value {
    truncated - 1
  } else {
    truncated
  }
}

///|
fn positive_mod(value : Int32, modulus : Int32) -> Int32 {
  guard modulus > 0 else { return 0 }
  let mut result = value % modulus
  if result < 0 {
    result = result + modulus
  }
  result
}

///|
fn bilinear_value(
  v00 : Double,
  v10 : Double,
  v01 : Double,
  v11 : Double,
  tx : Double,
  ty : Double,
) -> Double {
  let top = v00 * (1.0 - tx) + v10 * tx
  let bottom = v01 * (1.0 - tx) + v11 * tx
  top * (1.0 - ty) + bottom * ty
}

///|
fn bicubic_grid_value(
  v00 : Double,
  v10 : Double,
  v20 : Double,
  v30 : Double,
  v01 : Double,
  v11 : Double,
  v21 : Double,
  v31 : Double,
  v02 : Double,
  v12 : Double,
  v22 : Double,
  v32 : Double,
  v03 : Double,
  v13 : Double,
  v23 : Double,
  v33 : Double,
  tx : Double,
  ty : Double,
) -> Double {
  bicubic_value(
    bicubic_value(v00, v10, v20, v30, tx),
    bicubic_value(v01, v11, v21, v31, tx),
    bicubic_value(v02, v12, v22, v32, tx),
    bicubic_value(v03, v13, v23, v33, tx),
    ty,
  )
}

///|
fn bicubic_value(
  v0 : Double,
  v1 : Double,
  v2 : Double,
  v3 : Double,
  t : Double,
) -> Double {
  let t2 = t * t
  let t3 = t2 * t
  0.5 *
  (
    2.0 * v1 +
    (v2 - v0) * t +
    (2.0 * v0 - 5.0 * v1 + 4.0 * v2 - v3) * t2 +
    (-v0 + 3.0 * v1 - 3.0 * v2 + v3) * t3
  )
}

///|
fn premul_channel(channel : Byte, alpha : Byte) -> Double {
  channel.to_int().to_double() * alpha.to_int().to_double() / 255.0
}

///|
fn clamp_premul_channel(premul : Double, alpha : Double) -> Double {
  premul.max(0.0).min(alpha)
}

///|
fn unpremul_channel(premul : Double, alpha : Double) -> Byte {
  guard alpha > 0.0 else { return clamp_byte(0) }
  round_to_byte(premul * 255.0 / alpha)
}

///|
fn round_to_byte(value : Double) -> Byte {
  clamp_byte((value + 0.5).to_int())
}
