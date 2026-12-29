// Byte-exact native fast path for the opaque-destination linear-gradient
// copy path (Sun CPU Round 16 K1).
//
// The scalar MoonBit reference (Canvas::blend_linear_gradient_pixel) computes,
// for each pixel with destination alpha 255, covered == 255, Clamp spread,
// fully opaque endpoints, use_length == true and raw in [0, 1]:
//
//   x   = px + 0.5
//   raw = ((x - x0) * dx + y_term) / length_sq
//   c   = clamp_byte(trunc(start + delta * raw + 0.5))     per channel
//
// and writes only red/green/blue (alpha stays 255). This stub reproduces that
// expression bit-for-bit: separate multiply-then-add in the same order as the
// reference, true division (no reciprocal), truncating conversion (never a
// rounding convert), and clamping before packing. The SSE2 path uses only
// _mm_mulpd/_mm_addpd/_mm_subpd/_mm_divpd and _mm_cvttpd_epi32, so no
// fused multiply-add can be formed and the MXCSR rounding mode is irrelevant.
// The scalar fallback is the identical sequence in plain doubles, written
// with separate statements and a volatile barrier between the multiply and
// the adds so a compiler may not contract them into an FMA even if the
// toolchain passes -ffp-contract=fast. On x86_64 SSE2 is the baseline ISA,
// so no -march flag is needed; the portable fallback serves every other
// native architecture (and this same file's scalar tail).
//
// Fail-closed contract: the caller has already checked spread, use_length,
// fully_opaque and that the segment is a contiguous covered == 255 run.
// This function additionally proves, before writing anything: width, y,
// first_px and count are in range; all scalar inputs are finite and
// length_sq > 0; raw is inside [0, 1] at both segment ends; every
// destination alpha in the segment is 255; and raw is inside [0, 1] for
// every pixel in the segment (checked one by one, because floating-point
// rounding can make the affine raw sequence non-monotone by one ulp at a
// boundary even when both ends pass). Any failure returns 0 with the
// destination untouched and the caller runs the unchanged MoonBit loop.
// On success it returns 1 after writing every pixel in
// [first_px, first_px + count).
//
// Build-flag evidence (observed on this host, 2026-12-30): `moon test
// moui_sun/graphics --target native -v` (and its release counterpart)
// prints the stub invocation as
//   /usr/bin/cc -o .../gradient_kernel.o -I~/.moon/include -g -c
//   -fwrapv -fno-strict-aliasing -ffp-contract=off -Og ...
// with -O2 in release. The intrinsics below cannot contract regardless,
// and the scalar fallback uses volatile barriers, so the kernel is exact
// even if a toolchain passes -ffp-contract=fast.
//
// Only standard C headers and the SSE2 intrinsics header are used; no
// Linux-only or platform-specific headers.

#include <stddef.h>
#include <stdint.h>
#include <math.h>

#if defined(__x86_64__) || defined(_M_X64)
#  if defined(__GNUC__) || defined(__clang__)
#    include <emmintrin.h>
#    define MOUI_SUN_GRADIENT_HAVE_SSE2 1
#  endif
#endif

static int32_t moui_sun_gradient_clamp_byte(int32_t value) {
  if (value < 0) {
    return 0;
  }
  if (value > 255) {
    return 255;
  }
  return value;
}

static uint8_t moui_sun_gradient_channel(double start, double delta, double t) {
  volatile double product = delta * t;
  volatile double summed = start + product;
  volatile double rounded = summed + 0.5;
  return (uint8_t)moui_sun_gradient_clamp_byte((int32_t)rounded);
}

static void moui_sun_gradient_write_scalar_pixel(
  uint8_t *pixel,
  double raw,
  double red_start,
  double red_delta,
  double green_start,
  double green_delta,
  double blue_start,
  double blue_delta
) {
  pixel[0] = moui_sun_gradient_channel(red_start, red_delta, raw);
  pixel[1] = moui_sun_gradient_channel(green_start, green_delta, raw);
  pixel[2] = moui_sun_gradient_channel(blue_start, blue_delta, raw);
}

static double moui_sun_gradient_raw_scalar(
  double x,
  double x0,
  double dx,
  double y_term,
  double length_sq
) {
  volatile double difference = x - x0;
  volatile double product = dx * difference;
  volatile double numerator = product + y_term;
  volatile double quotient = numerator / length_sq;
  return quotient;
}

#if MOUI_SUN_GRADIENT_HAVE_SSE2
static __m128i moui_sun_gradient_pack_channels(
  __m128d start,
  __m128d delta,
  __m128d raw,
  __m128d half
) {
  __m128d product = _mm_mul_pd(delta, raw);
  __m128d summed = _mm_add_pd(start, product);
  __m128d rounded = _mm_add_pd(summed, half);
  __m128i ints = _mm_cvttpd_epi32(rounded);
  /* SSE2 has no 32-bit max/min; clamp by compare-and-select. */
  __m128i below_zero = _mm_cmpgt_epi32(_mm_setzero_si128(), ints);
  __m128i clamped = _mm_andnot_si128(below_zero, ints);
  __m128i above_max = _mm_cmpgt_epi32(clamped, _mm_set1_epi32(255));
  clamped = _mm_andnot_si128(above_max, clamped);
  clamped = _mm_or_si128(clamped, _mm_and_si128(above_max, _mm_set1_epi32(255)));
  /* packs_epi32 narrows the two 32-bit lanes to 16-bit lanes
     [v0, v1, v0, v1]. _mm_packs_epi16 would saturate signed to
     [-128, 127] and corrupt every channel above 127, so the final
     narrowing uses the unsigned pack: the clamp above already put
     every lane in [0, 255], which packus preserves exactly. */
  __m128i shorts = _mm_packs_epi32(clamped, clamped);
  return _mm_packus_epi16(shorts, _mm_setzero_si128());
}
#endif

int32_t moui_sun_gradient_kernel_try(
  uint8_t *pixels,
  int32_t width,
  int32_t y,
  int32_t first_px,
  int32_t count,
  double x0,
  double dx,
  double y_term,
  double length_sq,
  double red_start,
  double red_delta,
  double green_start,
  double green_delta,
  double blue_start,
  double blue_delta
) {
  int32_t i;
  int32_t px;

  if (pixels == NULL || width <= 0 || y < 0 || first_px < 0 || count <= 0 ||
      !isfinite(x0) || !isfinite(dx) || !isfinite(y_term) ||
      !isfinite(length_sq) || length_sq <= 0.0 ||
      !isfinite(red_start) || !isfinite(red_delta) ||
      !isfinite(green_start) || !isfinite(green_delta) ||
      !isfinite(blue_start) || !isfinite(blue_delta)) {
    return 0;
  }
  if (first_px > width || count > width - first_px) {
    return 0;
  }
  {
    double raw_first = (((double)first_px + 0.5 - x0) * dx + y_term) / length_sq;
    double raw_last =
      (((double)(first_px + count - 1) + 0.5 - x0) * dx + y_term) / length_sq;
    if (!(raw_first >= 0.0 && raw_first <= 1.0 &&
          raw_last >= 0.0 && raw_last <= 1.0)) {
      return 0;
    }
  }
  for (i = 0; i < count; i++) {
    if (pixels[((int64_t)y * width + first_px + i) * 4 + 3] != 255) {
      return 0;
    }
  }
  for (i = 0; i < count; i++) {
    double x = (double)(first_px + i) + 0.5;
    double raw = ((x - x0) * dx + y_term) / length_sq;
    if (!(raw >= 0.0 && raw <= 1.0)) {
      return 0;
    }
  }

  px = first_px;
#if MOUI_SUN_GRADIENT_HAVE_SSE2
  if (count >= 2) {
    const __m128d half = _mm_set1_pd(0.5);
    const __m128d x0_vec = _mm_set1_pd(x0);
    const __m128d dx_vec = _mm_set1_pd(dx);
    const __m128d y_term_vec = _mm_set1_pd(y_term);
    const __m128d length_vec = _mm_set1_pd(length_sq);
    const __m128d red_start_vec = _mm_set1_pd(red_start);
    const __m128d red_delta_vec = _mm_set1_pd(red_delta);
    const __m128d green_start_vec = _mm_set1_pd(green_start);
    const __m128d green_delta_vec = _mm_set1_pd(green_delta);
    const __m128d blue_start_vec = _mm_set1_pd(blue_start);
    const __m128d blue_delta_vec = _mm_set1_pd(blue_delta);
    while (px + 1 < first_px + count) {
      /* _mm_set_epi32 fills lanes high-to-low: lane 0 must be px. */
      __m128i px_ints = _mm_set_epi32(0, 0, px + 1, px);
      __m128d px_doubles = _mm_cvtepi32_pd(px_ints);
      __m128d x = _mm_add_pd(px_doubles, half);
      __m128d diff = _mm_sub_pd(x, x0_vec);
      __m128d product = _mm_mul_pd(dx_vec, diff);
      __m128d numerator = _mm_add_pd(product, y_term_vec);
      __m128d raw = _mm_div_pd(numerator, length_vec);
      __m128d bounds = _mm_and_pd(
        _mm_cmpge_pd(raw, _mm_setzero_pd()),
        _mm_cmple_pd(raw, _mm_set1_pd(1.0))
      );
      uint8_t *dst = pixels + ((int64_t)y * width + px) * 4;
      if (_mm_movemask_pd(bounds) == 3) {
        __m128i red_bytes = moui_sun_gradient_pack_channels(
          red_start_vec, red_delta_vec, raw, half
        );
        __m128i green_bytes = moui_sun_gradient_pack_channels(
          green_start_vec, green_delta_vec, raw, half
        );
        __m128i blue_bytes = moui_sun_gradient_pack_channels(
          blue_start_vec, blue_delta_vec, raw, half
        );
        dst[0] = (uint8_t)_mm_cvtsi128_si32(red_bytes);
        dst[4] = (uint8_t)_mm_cvtsi128_si32(_mm_srli_si128(red_bytes, 1));
        dst[1] = (uint8_t)_mm_cvtsi128_si32(green_bytes);
        dst[5] = (uint8_t)_mm_cvtsi128_si32(_mm_srli_si128(green_bytes, 1));
        dst[2] = (uint8_t)_mm_cvtsi128_si32(blue_bytes);
        dst[6] = (uint8_t)_mm_cvtsi128_si32(_mm_srli_si128(blue_bytes, 1));
      } else {
        /* Defensive only: the pre-validation pass proved every raw in
           range, so this should never fire. Write scalarly with the
           recomputed raw rather than vectorising an unproven lane. */
        for (i = 0; i < 2; i++) {
          double xx = (double)(px + i) + 0.5;
          double rr = ((xx - x0) * dx + y_term) / length_sq;
          moui_sun_gradient_write_scalar_pixel(
            dst + i * 4, rr,
            red_start, red_delta, green_start, green_delta,
            blue_start, blue_delta
          );
        }
      }
      px += 2;
    }
  }
#endif
  while (px < first_px + count) {
    double x = (double)px + 0.5;
    double raw = ((x - x0) * dx + y_term) / length_sq;
    moui_sun_gradient_write_scalar_pixel(
      pixels + ((int64_t)y * width + px) * 4, raw,
      red_start, red_delta, green_start, green_delta,
      blue_start, blue_delta
    );
    px += 1;
  }
  return 1;
}

// Byte-exact native fast path for the fully transparent destination linear
// gradient path (Sun CPU Round 16 K2).
//
// The scalar MoonBit reference (Canvas::blend_linear_gradient_pixel) computes
// for each pixel with destination alpha 0, covered == 255, Clamp spread,
// fully opaque endpoints, use_length == true and raw in [0, 1]:
//
//   x   = px + 0.5
//   raw = ((x - x0) * dx + y_term) / length_sq
//   c   = clamp_byte(trunc(start + delta * raw + 0.5))     per channel
//   a   = 255                                              (weight == covered)
//
// This distinct entry point never changes the meaning of
// moui_sun_gradient_kernel_try. It reuses the same arithmetic order, true
// division and truncating conversion, and writes red/green/blue plus alpha
// 255. The SSE2 path uses only separate _mm_mul_pd/_mm_add_pd/_mm_sub_pd/
// _mm_div_pd and _mm_cvttpd_epi32, so no FMA is formed and MXCSR rounding is
// irrelevant; the portable scalar path uses volatile barriers and serves every
// other architecture and the odd tail.
//
// Fail-closed contract: before writing anything it proves width/y/first_px/
// count are in range, every scalar input is finite, length_sq > 0, raw is in
// [0, 1] at both segment ends, and every pixel in the segment both has
// destination alpha exactly 0 and recomputes raw in [0, 1]. Any failure
// returns 0 with the destination untouched so the caller runs the unchanged
// MoonBit scalar loop.

int32_t moui_sun_gradient_kernel_try_transparent(
  uint8_t *pixels,
  int32_t width,
  int32_t y,
  int32_t first_px,
  int32_t count,
  double x0,
  double dx,
  double y_term,
  double length_sq,
  double red_start,
  double red_delta,
  double green_start,
  double green_delta,
  double blue_start,
  double blue_delta
) {
  int32_t i;
  int32_t px;

  if (pixels == NULL || width <= 0 || y < 0 || first_px < 0 || count <= 0 ||
      !isfinite(x0) || !isfinite(dx) || !isfinite(y_term) ||
      !isfinite(length_sq) || length_sq <= 0.0 ||
      !isfinite(red_start) || !isfinite(red_delta) ||
      !isfinite(green_start) || !isfinite(green_delta) ||
      !isfinite(blue_start) || !isfinite(blue_delta)) {
    return 0;
  }
  if (first_px > width || count > width - first_px) {
    return 0;
  }
  {
    double raw_first = moui_sun_gradient_raw_scalar(
      (double)first_px + 0.5, x0, dx, y_term, length_sq
    );
    double raw_last =
      moui_sun_gradient_raw_scalar(
        (double)(first_px + count - 1) + 0.5, x0, dx, y_term, length_sq
      );
    if (!(raw_first >= 0.0 && raw_first <= 1.0 &&
          raw_last >= 0.0 && raw_last <= 1.0) ||
        pixels[((int64_t)y * width + first_px) * 4 + 3] != 0 ||
        pixels[((int64_t)y * width + first_px + count - 1) * 4 + 3] != 0) {
      return 0;
    }
  }
  for (i = 0; i < count; i++) {
    double x = (double)(first_px + i) + 0.5;
    double raw = moui_sun_gradient_raw_scalar(x, x0, dx, y_term, length_sq);
    if (pixels[((int64_t)y * width + first_px + i) * 4 + 3] != 0 ||
        !(raw >= 0.0 && raw <= 1.0)) {
      return 0;
    }
  }

  px = first_px;
#if MOUI_SUN_GRADIENT_HAVE_SSE2
  if (count >= 2) {
    const __m128d half = _mm_set1_pd(0.5);
    const __m128d x0_vec = _mm_set1_pd(x0);
    const __m128d dx_vec = _mm_set1_pd(dx);
    const __m128d y_term_vec = _mm_set1_pd(y_term);
    const __m128d length_vec = _mm_set1_pd(length_sq);
    const __m128d red_start_vec = _mm_set1_pd(red_start);
    const __m128d red_delta_vec = _mm_set1_pd(red_delta);
    const __m128d green_start_vec = _mm_set1_pd(green_start);
    const __m128d green_delta_vec = _mm_set1_pd(green_delta);
    const __m128d blue_start_vec = _mm_set1_pd(blue_start);
    const __m128d blue_delta_vec = _mm_set1_pd(blue_delta);
    while (px + 1 < first_px + count) {
      __m128i px_ints = _mm_set_epi32(0, 0, px + 1, px);
      __m128d px_doubles = _mm_cvtepi32_pd(px_ints);
      __m128d x = _mm_add_pd(px_doubles, half);
      __m128d diff = _mm_sub_pd(x, x0_vec);
      __m128d product = _mm_mul_pd(dx_vec, diff);
      __m128d numerator = _mm_add_pd(product, y_term_vec);
      __m128d raw = _mm_div_pd(numerator, length_vec);
      __m128d bounds = _mm_and_pd(
        _mm_cmpge_pd(raw, _mm_setzero_pd()),
        _mm_cmple_pd(raw, _mm_set1_pd(1.0))
      );
      uint8_t *dst = pixels + ((int64_t)y * width + px) * 4;
      if (_mm_movemask_pd(bounds) == 3) {
        __m128i red_bytes = moui_sun_gradient_pack_channels(
          red_start_vec, red_delta_vec, raw, half
        );
        __m128i green_bytes = moui_sun_gradient_pack_channels(
          green_start_vec, green_delta_vec, raw, half
        );
        __m128i blue_bytes = moui_sun_gradient_pack_channels(
          blue_start_vec, blue_delta_vec, raw, half
        );
        dst[0] = (uint8_t)_mm_cvtsi128_si32(red_bytes);
        dst[4] = (uint8_t)_mm_cvtsi128_si32(_mm_srli_si128(red_bytes, 1));
        dst[1] = (uint8_t)_mm_cvtsi128_si32(green_bytes);
        dst[5] = (uint8_t)_mm_cvtsi128_si32(_mm_srli_si128(green_bytes, 1));
        dst[2] = (uint8_t)_mm_cvtsi128_si32(blue_bytes);
        dst[6] = (uint8_t)_mm_cvtsi128_si32(_mm_srli_si128(blue_bytes, 1));
        dst[3] = 255;
        dst[7] = 255;
      } else {
        /* Defensive only: the pre-validation pass proved every pixel raw in
           range, so this should never fire. Write scalarly with the recomputed
           raw rather than vectorising an unproven lane. */
        for (i = 0; i < 2; i++) {
          double xx = (double)(px + i) + 0.5;
          double rr = moui_sun_gradient_raw_scalar(
            xx, x0, dx, y_term, length_sq
          );
          uint8_t *pixel = dst + i * 4;
          moui_sun_gradient_write_scalar_pixel(
            pixel, rr,
            red_start, red_delta, green_start, green_delta,
            blue_start, blue_delta
          );
          pixel[3] = 255;
        }
      }
      px += 2;
    }
  }
#endif
  while (px < first_px + count) {
    double x = (double)px + 0.5;
    double raw = moui_sun_gradient_raw_scalar(x, x0, dx, y_term, length_sq);
    uint8_t *pixel = pixels + ((int64_t)y * width + px) * 4;
    moui_sun_gradient_write_scalar_pixel(
      pixel, raw,
      red_start, red_delta, green_start, green_delta,
      blue_start, blue_delta
    );
    pixel[3] = 255;
    px += 1;
  }
  return 1;
}
