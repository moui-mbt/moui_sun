// Byte-exact native fast path for opaque-destination Multiply/Screen layer
// composites (Sun CPU Round 17 L2-MS).
//
// The unchanged MoonBit reference
// (Pixmap::blend_pixmap_multiply_screen) scales source alpha through the
// 256-byte source-alpha LUT, skips sa == 0, proves destination alpha 255 on
// the opaque branch, and computes per RGB channel:
//
//   Multiply: blended = clamp_byte((a * b + 127) / 255)
//   Screen:   blended = 255 - clamp_byte(((255 - a) * (255 - b) + 127) / 255)
//   blend:    clamp_byte((blended * sa + dst * (255 - sa) + 127) / 255)
//
// with alpha written as 255. All numerators are nonnegative integers bounded
// by 65152:
//
//   a * b + 127                    <= 255 * 255 + 127 = 65152
//   blended * sa + dst * (255-sa) + 127 <= 65152
//
// The SSE2 path divides every reachable numerator by 255 with the bounded
// reciprocal sequence
//
//   result = mulhi_epu16(numerator, 32897) >> 7
//
// which equals floor(numerator / 255) exactly for every 16-bit numerator
// 0..65535 (and hence the reachable 127..65152 range); no approximation is
// used. The scalar fallback uses literal C unsigned division by 255u, matching
// MoonBit's nonnegative Int32 division. No floating point, product-table
// rebuild, div255 LUT, or fused multiply-add is present.
//
// Fail-closed contract: before its first destination write, this entry
// validates all geometry, strides, byte lengths, pointers, buffer overlap,
// source-alpha LUT shape/monotonicity, and every destination alpha byte in the
// clipped rectangle. Any failure returns 0 with destination bytes and the
// dirty output untouched; the MoonBit caller then runs the unchanged reference
// loop. On success it returns 1 and writes [left, top, width, height] as four
// little-endian Int32 values into dirty_out (all zero when every sa == 0).
//
// On x86_64 SSE2 is the baseline ISA, so no -march flag is needed. Every other
// native architecture uses the portable scalar C fallback. Only standard C
// headers and the SSE2 intrinsics header are used.

#include <stddef.h>
#include <stdint.h>

#if defined(__x86_64__) || defined(_M_X64) || defined(_M_AMD64)
#  if defined(__GNUC__) || defined(__clang__) || defined(_MSC_VER)
#    include <emmintrin.h>
#    define MOUI_SUN_COMPOSITE_HAVE_SSE2 1
#  endif
#endif

static uint8_t moui_sun_composite_clamp_byte(uint32_t value) {
  return (uint8_t)(value <= 255u ? value : 255u);
}

static uint8_t moui_sun_composite_channel_scalar(
  uint32_t src,
  uint32_t dst,
  uint32_t sa,
  int32_t is_screen
) {
  uint32_t product;
  uint32_t blended;
  uint32_t blend_numerator;
  if (is_screen != 0) {
    product = (255u - src) * (255u - dst) + 127u;
    blended = 255u - moui_sun_composite_clamp_byte(product / 255u);
  } else {
    product = src * dst + 127u;
    blended = moui_sun_composite_clamp_byte(product / 255u);
  }
  blend_numerator = blended * sa + dst * (255u - sa) + 127u;
  return moui_sun_composite_clamp_byte(blend_numerator / 255u);
}

static void moui_sun_composite_write_scalar_pixel(
  const uint8_t *src_pixel,
  uint8_t *dst_pixel,
  uint32_t sa,
  int32_t is_screen
) {
  dst_pixel[0] =
    moui_sun_composite_channel_scalar(src_pixel[0], dst_pixel[0], sa, is_screen);
  dst_pixel[1] =
    moui_sun_composite_channel_scalar(src_pixel[1], dst_pixel[1], sa, is_screen);
  dst_pixel[2] =
    moui_sun_composite_channel_scalar(src_pixel[2], dst_pixel[2], sa, is_screen);
  dst_pixel[3] = 255u;
}

static int32_t moui_sun_composite_byte_range(
  const void *pointer,
  int32_t length,
  uintptr_t *start_out,
  uintptr_t *end_out
) {
  uintptr_t start;
  uintptr_t extent;
  if (pointer == NULL || length <= 0) {
    return 0;
  }
  start = (uintptr_t)pointer;
  extent = (uintptr_t)(uint32_t)length;
  if (start > UINTPTR_MAX - extent) {
    return 0;
  }
  *start_out = start;
  *end_out = start + extent;
  return 1;
}

static int32_t moui_sun_composite_ranges_overlap(
  uintptr_t start_a,
  uintptr_t end_a,
  uintptr_t start_b,
  uintptr_t end_b
) {
  return start_a < end_b && start_b < end_a;
}

static int32_t moui_sun_composite_pixel_buffer_valid(
  const uint8_t *pixels,
  int32_t length,
  int32_t width,
  int32_t height,
  int32_t stride
) {
  int64_t minimum_stride;
  int64_t covered_bytes;
  if (pixels == NULL || length <= 0 || width <= 0 || height <= 0 || stride <= 0) {
    return 0;
  }
  minimum_stride = (int64_t)width * 4;
  covered_bytes = (int64_t)(height - 1) * stride + minimum_stride;
  if ((int64_t)stride < minimum_stride ||
      covered_bytes <= 0 ||
      covered_bytes > (int64_t)length) {
    return 0;
  }
  return 1;
}

static void moui_sun_composite_write_i32_le(uint8_t *output, int32_t value) {
  uint32_t bits = (uint32_t)value;
  output[0] = (uint8_t)(bits & 0xffu);
  output[1] = (uint8_t)((bits >> 8) & 0xffu);
  output[2] = (uint8_t)((bits >> 16) & 0xffu);
  output[3] = (uint8_t)((bits >> 24) & 0xffu);
}

#if MOUI_SUN_COMPOSITE_HAVE_SSE2
// Exact floor(numerator / 255) for every numerator 0..65535. Constant 32897 is
// (2^23 + 2^23 / 255) rounded up; mulhi_epu16 >> 7 evaluates floor(x * 32897
// / 2^23), which agrees with integer division over the verified range.
static __m128i moui_sun_composite_div255_sse2(__m128i numerator) {
  __m128i product = _mm_mulhi_epu16(
    numerator,
    _mm_set1_epi16((short)(uint16_t)32897u)
  );
  return _mm_srli_epi16(product, 7);
}

static __m128i moui_sun_composite_two_pixels_sse2(
  const uint8_t *src_pixel,
  const uint8_t *dst_pixel,
  uint32_t sa0,
  uint32_t sa1,
  int32_t is_screen
) {
  const __m128i zero = _mm_setzero_si128();
  const __m128i max_byte = _mm_set1_epi16(255);
  const __m128i half_rounding = _mm_set1_epi16(127);
  __m128i src_words = _mm_loadl_epi64((const __m128i *)(const void *)src_pixel);
  __m128i dst_words = _mm_loadl_epi64((const __m128i *)(const void *)dst_pixel);
  __m128i src_lanes = _mm_unpacklo_epi8(src_words, zero);
  __m128i dst_lanes = _mm_unpacklo_epi8(dst_words, zero);
  __m128i source_product_input = src_lanes;
  __m128i destination_product_input = dst_lanes;
  __m128i alpha_scale = _mm_set_epi16(
    (short)sa1,
    (short)sa1,
    (short)sa1,
    (short)sa1,
    (short)sa0,
    (short)sa0,
    (short)sa0,
    (short)sa0
  );
  __m128i product_numerator;
  __m128i blended;
  __m128i inverse_alpha_scale;
  __m128i blend_numerator;
  __m128i output;
  __m128i alpha_mask;
  __m128i packed;

  if (is_screen != 0) {
    source_product_input = _mm_sub_epi16(max_byte, src_lanes);
    destination_product_input = _mm_sub_epi16(max_byte, dst_lanes);
  }
  product_numerator = _mm_add_epi16(
    _mm_mullo_epi16(source_product_input, destination_product_input),
    half_rounding
  );
  blended = moui_sun_composite_div255_sse2(product_numerator);
  if (is_screen != 0) {
    blended = _mm_sub_epi16(max_byte, blended);
  }
  inverse_alpha_scale = _mm_sub_epi16(max_byte, alpha_scale);
  blend_numerator = _mm_add_epi16(
    _mm_add_epi16(
      _mm_mullo_epi16(blended, alpha_scale),
      _mm_mullo_epi16(dst_lanes, inverse_alpha_scale)
    ),
    half_rounding
  );
  output = _mm_min_epi16(
    moui_sun_composite_div255_sse2(blend_numerator),
    max_byte
  );
  // Force lanes 3 and 7 (the two destination alpha channels) to 255.
  alpha_mask = _mm_set_epi16(-1, 0, 0, 0, -1, 0, 0, 0);
  output = _mm_or_si128(
    _mm_andnot_si128(alpha_mask, output),
    _mm_and_si128(alpha_mask, max_byte)
  );
  packed = _mm_packus_epi16(output, zero);
  return packed;
}
#endif

int32_t moui_sun_composite_kernel_try(
  uint8_t *dst_pixels,
  uint8_t *src_pixels,
  uint8_t *alpha_lut,
  uint8_t *dirty_out,
  int32_t dst_len_bytes,
  int32_t src_len_bytes,
  int32_t alpha_lut_len_bytes,
  int32_t dirty_out_len_bytes,
  int32_t dst_width,
  int32_t dst_height,
  int32_t dst_stride,
  int32_t src_width,
  int32_t src_height,
  int32_t src_stride,
  int32_t src_x,
  int32_t src_y,
  int32_t x_start,
  int32_t y_start,
  int32_t x_end,
  int32_t y_end,
  int32_t is_screen
) {
  uintptr_t dst_range_start;
  uintptr_t dst_range_end;
  uintptr_t src_range_start;
  uintptr_t src_range_end;
  uintptr_t lut_range_start;
  uintptr_t lut_range_end;
  uintptr_t dirty_range_start;
  uintptr_t dirty_range_end;
  int64_t source_x_start;
  int64_t source_x_end;
  int64_t source_y_start;
  int64_t source_y_end;
  int32_t py;
  int32_t px;
  int32_t dirty_left;
  int32_t dirty_right;
  int32_t dirty_top;
  int32_t dirty_bottom;

  if (is_screen != 0 && is_screen != 1) {
    return 0;
  }
  if (!moui_sun_composite_pixel_buffer_valid(
        dst_pixels, dst_len_bytes, dst_width, dst_height, dst_stride) ||
      !moui_sun_composite_pixel_buffer_valid(
        src_pixels, src_len_bytes, src_width, src_height, src_stride)) {
    return 0;
  }
  if (alpha_lut == NULL || alpha_lut_len_bytes != 256 ||
      dirty_out == NULL || dirty_out_len_bytes != 16) {
    return 0;
  }
  if (alpha_lut[0] != 0) {
    return 0;
  }
  for (int32_t i = 1; i < 256; i++) {
    if (alpha_lut[i] < alpha_lut[i - 1]) {
      return 0;
    }
  }
  if (x_start < 0 || y_start < 0 || x_end > dst_width || y_end > dst_height ||
      x_start >= x_end || y_start >= y_end) {
    return 0;
  }
  source_x_start = (int64_t)x_start - (int64_t)src_x;
  source_x_end = (int64_t)x_end - (int64_t)src_x;
  source_y_start = (int64_t)y_start - (int64_t)src_y;
  source_y_end = (int64_t)y_end - (int64_t)src_y;
  if (source_x_start < 0 || source_x_end > (int64_t)src_width ||
      source_y_start < 0 || source_y_end > (int64_t)src_height) {
    return 0;
  }
  if (!moui_sun_composite_byte_range(
        dst_pixels, dst_len_bytes, &dst_range_start, &dst_range_end) ||
      !moui_sun_composite_byte_range(
        src_pixels, src_len_bytes, &src_range_start, &src_range_end) ||
      !moui_sun_composite_byte_range(
        alpha_lut, alpha_lut_len_bytes, &lut_range_start, &lut_range_end) ||
      !moui_sun_composite_byte_range(
        dirty_out, dirty_out_len_bytes, &dirty_range_start, &dirty_range_end)) {
    return 0;
  }
  if (moui_sun_composite_ranges_overlap(
        dst_range_start, dst_range_end, src_range_start, src_range_end) ||
      moui_sun_composite_ranges_overlap(
        dst_range_start, dst_range_end, lut_range_start, lut_range_end) ||
      moui_sun_composite_ranges_overlap(
        dst_range_start, dst_range_end, dirty_range_start, dirty_range_end) ||
      moui_sun_composite_ranges_overlap(
        src_range_start, src_range_end, lut_range_start, lut_range_end) ||
      moui_sun_composite_ranges_overlap(
        src_range_start, src_range_end, dirty_range_start, dirty_range_end) ||
      moui_sun_composite_ranges_overlap(
        lut_range_start, lut_range_end, dirty_range_start, dirty_range_end)) {
    return 0;
  }

  // Whole-rectangle preflight before any destination write.
  for (py = y_start; py < y_end; py++) {
    int64_t dst_row = (int64_t)py * (int64_t)dst_stride;
    for (px = x_start; px < x_end; px++) {
      int64_t dst_offset = dst_row + (int64_t)px * 4;
      if (dst_pixels[dst_offset + 3] != 255u) {
        return 0;
      }
    }
  }

  dirty_left = x_end;
  dirty_right = x_start;
  dirty_top = y_end;
  dirty_bottom = y_start;
  for (py = y_start; py < y_end; py++) {
    int64_t dst_row = (int64_t)py * (int64_t)dst_stride;
    int64_t src_row = (int64_t)(py - src_y) * (int64_t)src_stride;
    int32_t row_left = x_end;
    int32_t row_right = x_start;
    px = x_start;
    while (px + 1 < x_end) {
      int64_t dst_offset = dst_row + (int64_t)px * 4;
      int64_t src_offset = src_row + (int64_t)(px - src_x) * 4;
      uint32_t sa0 = (uint32_t)alpha_lut[src_pixels[src_offset + 3]];
      uint32_t sa1 = (uint32_t)alpha_lut[src_pixels[src_offset + 7]];
      if (sa0 > 0u && sa1 > 0u) {
#if MOUI_SUN_COMPOSITE_HAVE_SSE2
        __m128i output = moui_sun_composite_two_pixels_sse2(
          src_pixels + src_offset,
          dst_pixels + dst_offset,
          sa0,
          sa1,
          is_screen
        );
        _mm_storel_epi64(
          (__m128i *)(void *)(dst_pixels + dst_offset),
          output
        );
#else
        moui_sun_composite_write_scalar_pixel(
          src_pixels + src_offset, dst_pixels + dst_offset, sa0, is_screen);
        moui_sun_composite_write_scalar_pixel(
          src_pixels + src_offset + 4, dst_pixels + dst_offset + 4, sa1, is_screen);
#endif
        if (px < row_left) {
          row_left = px;
        }
        if (px + 2 > row_right) {
          row_right = px + 2;
        }
      } else {
        if (sa0 > 0u) {
          moui_sun_composite_write_scalar_pixel(
            src_pixels + src_offset, dst_pixels + dst_offset, sa0, is_screen);
          if (px < row_left) {
            row_left = px;
          }
          if (px + 1 > row_right) {
            row_right = px + 1;
          }
        }
        if (sa1 > 0u) {
          moui_sun_composite_write_scalar_pixel(
            src_pixels + src_offset + 4,
            dst_pixels + dst_offset + 4,
            sa1,
            is_screen
          );
          if (px + 1 < row_left) {
            row_left = px + 1;
          }
          if (px + 2 > row_right) {
            row_right = px + 2;
          }
        }
      }
      px += 2;
    }
    while (px < x_end) {
      int64_t dst_offset = dst_row + (int64_t)px * 4;
      int64_t src_offset = src_row + (int64_t)(px - src_x) * 4;
      uint32_t sa = (uint32_t)alpha_lut[src_pixels[src_offset + 3]];
      if (sa > 0u) {
        moui_sun_composite_write_scalar_pixel(
          src_pixels + src_offset, dst_pixels + dst_offset, sa, is_screen);
        if (px < row_left) {
          row_left = px;
        }
        if (px + 1 > row_right) {
          row_right = px + 1;
        }
      }
      px++;
    }
    if (row_left < row_right) {
      if (row_left < dirty_left) {
        dirty_left = row_left;
      }
      if (row_right > dirty_right) {
        dirty_right = row_right;
      }
      if (py < dirty_top) {
        dirty_top = py;
      }
      dirty_bottom = py + 1;
    }
  }

  if (dirty_left < dirty_right) {
    moui_sun_composite_write_i32_le(dirty_out, dirty_left);
    moui_sun_composite_write_i32_le(dirty_out + 4, dirty_top);
    moui_sun_composite_write_i32_le(dirty_out + 8, dirty_right - dirty_left);
    moui_sun_composite_write_i32_le(dirty_out + 12, dirty_bottom - dirty_top);
  } else {
    moui_sun_composite_write_i32_le(dirty_out, 0);
    moui_sun_composite_write_i32_le(dirty_out + 4, 0);
    moui_sun_composite_write_i32_le(dirty_out + 8, 0);
    moui_sun_composite_write_i32_le(dirty_out + 12, 0);
  }
  return 1;
}
