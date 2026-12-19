#ifndef MOUI_HARMONYOS_RGBA_H
#define MOUI_HARMONYOS_RGBA_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

// Copy an RGBA8 frame into a destination buffer with an explicit row stride.
//
// `orientation` is 0 for top-down and 1 for bottom-up source rows. Only the
// visible `width * 4` bytes of each row are copied; destination padding is
// untouched. Bytes are copied verbatim: the converter does not premultiply or
// reinterpret alpha, because the native-window alpha convention is a
// device-only fact that has not been observed here.
//
// Returns 0 on success and 1 for invalid arguments.
int32_t moui_harmonyos_copy_rgba_rows(uint8_t *dst,
                                      int32_t dst_row_bytes,
                                      const uint8_t *src,
                                      int32_t src_row_bytes,
                                      int32_t width,
                                      int32_t height,
                                      int32_t orientation);

#ifdef __cplusplus
}
#endif

#endif
