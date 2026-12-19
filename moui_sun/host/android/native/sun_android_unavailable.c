// Portable fallback for the Android host adapter.
//
// Any non-Android link uses these typed failure returns so the MoonBit package
// stays portable. The NDK build links `native/android_host.c` instead and
// deliberately excludes this translation unit. Offscreen presenter symbols are
// defined by `native/android_offscreen.c` and are not duplicated here.

#include "moonbit.h"

#include <stdint.h>

#if !defined(__ANDROID__)

MOONBIT_FFI_EXPORT
uint64_t moui_android_surface_attach(uint64_t source_handle,
                                     int32_t kind,
                                     int32_t pixel_width,
                                     int32_t pixel_height) {
  (void)source_handle;
  (void)kind;
  (void)pixel_width;
  (void)pixel_height;
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_android_surface_resize(uint64_t surface_handle,
                                    int32_t pixel_width,
                                    int32_t pixel_height) {
  (void)surface_handle;
  (void)pixel_width;
  (void)pixel_height;
  return 1;
}

MOONBIT_FFI_EXPORT
int32_t moui_android_surface_present_rgba(uint64_t surface_handle,
                                          int32_t width,
                                          int32_t height,
                                          int32_t row_bytes,
                                          moonbit_bytes_t pixels,
                                          int32_t orientation) {
  (void)surface_handle;
  (void)width;
  (void)height;
  (void)row_bytes;
  (void)pixels;
  (void)orientation;
  return 1;
}

MOONBIT_FFI_EXPORT
void moui_android_surface_release(uint64_t surface_handle) {
  (void)surface_handle;
}

// A version-3 discovery payload with zero matches and zero entries is valid and
// distinguishes "no platform fonts" from a malformed bridge.
MOONBIT_FFI_EXPORT
moonbit_bytes_t moui_android_platform_font_payload(void) {
  moonbit_bytes_t payload = moonbit_make_bytes(12, 0);
  if (payload == NULL) {
    return moonbit_make_bytes(0, 0);
  }
  uint8_t *bytes = (uint8_t *)payload;
  bytes[0] = 3;
  return payload;
}

MOONBIT_FFI_EXPORT
moonbit_bytes_t moui_android_text_face_metrics(moonbit_bytes_t family_name,
                                                double size,
                                                int32_t weight,
                                                int32_t style) {
  (void)family_name;
  (void)size;
  (void)weight;
  (void)style;
  return moonbit_make_bytes(0, 0);
}

MOONBIT_FFI_EXPORT
moonbit_bytes_t moui_android_text_measure_utf32(moonbit_bytes_t utf32,
                                                moonbit_bytes_t font_spec) {
  (void)utf32;
  (void)font_spec;
  return moonbit_make_bytes(0, 0);
}

MOONBIT_FFI_EXPORT
moonbit_bytes_t moui_android_text_system_font_name(double size,
                                                   int32_t weight,
                                                   int32_t style) {
  (void)size;
  (void)weight;
  (void)style;
  return moonbit_make_bytes(0, 0);
}

#endif
