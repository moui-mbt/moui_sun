// Portable RGBA row conversion shared by the OHOS adapter and host tests.
//
// This file has no OHOS, Skia, or third-party graphics dependency. The
// HarmonyOS adapter compiles it with the OHOS NDK; native host tests link the
// same translation unit through the MoonBit `native-stub` declaration.

#include "moonbit.h"
#include "harmonyos_rgba.h"

#include <stdint.h>
#include <string.h>

MOONBIT_FFI_EXPORT
int32_t moui_harmonyos_copy_rgba_rows(uint8_t *dst,
                                      int32_t dst_row_bytes,
                                      const uint8_t *src,
                                      int32_t src_row_bytes,
                                      int32_t width,
                                      int32_t height,
                                      int32_t orientation) {
  if (dst == NULL || src == NULL || width <= 0 || height <= 0) {
    return 1;
  }
  if (width > INT32_MAX / 4) {
    return 1;
  }
  const int32_t row_bytes = width * 4;
  if (dst_row_bytes < row_bytes || src_row_bytes < row_bytes) {
    return 1;
  }
  if (orientation != 0 && orientation != 1) {
    return 1;
  }
  for (int32_t y = 0; y < height; y++) {
    const int32_t source_y = orientation == 1 ? (height - 1 - y) : y;
    const uint8_t *src_row = src + (int64_t)source_y * (int64_t)src_row_bytes;
    uint8_t *dst_row = dst + (int64_t)y * (int64_t)dst_row_bytes;
    memcpy(dst_row, src_row, (size_t)row_bytes);
  }
  return 0;
}
