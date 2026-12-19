// Portable fallback for the iOS host adapter.
//
// The iOS build compiles the real UIKit/CoreText/QuartzCore implementation from
// `native/ios_host.mm` and the accepted CoreText bridge in
// `moui_sun_renderer/metal/native/macos_coretext_text.m`. This translation unit
// is deliberately empty under an iOS SDK; on every other host it defines typed
// fallbacks so the MoonBit package stays linkable without shipping a mobile
// framework stub on desktop.

#include "moonbit.h"

#include <stdint.h>

#if defined(__APPLE__)
#include <TargetConditionals.h>
#endif

#if !defined(__APPLE__) || !TARGET_OS_IPHONE

MOONBIT_FFI_EXPORT
int32_t moui_ios_surface_prepare(uint64_t view_handle,
                                 uint64_t layer_handle,
                                 int32_t logical_width,
                                 int32_t logical_height,
                                 double scale,
                                 int32_t orientation) {
  (void)view_handle;
  (void)layer_handle;
  (void)logical_width;
  (void)logical_height;
  (void)scale;
  (void)orientation;
  return 1;
}

MOONBIT_FFI_EXPORT
int32_t moui_ios_surface_resize(uint64_t view_handle,
                                uint64_t layer_handle,
                                int32_t logical_width,
                                int32_t logical_height,
                                double scale,
                                int32_t orientation) {
  (void)view_handle;
  (void)layer_handle;
  (void)logical_width;
  (void)logical_height;
  (void)scale;
  (void)orientation;
  return 1;
}

MOONBIT_FFI_EXPORT
int32_t moui_ios_surface_present_rgba(uint64_t layer_handle,
                                      int32_t width,
                                      int32_t height,
                                      int32_t row_bytes,
                                      moonbit_bytes_t pixels,
                                      int32_t orientation) {
  (void)layer_handle;
  (void)width;
  (void)height;
  (void)row_bytes;
  (void)pixels;
  (void)orientation;
  return 1;
}

// A version-3 discovery payload with zero matches and zero entries is valid and
// lets portable tests distinguish "no platform fonts" from a malformed bridge.
MOONBIT_FFI_EXPORT
moonbit_bytes_t moui_ios_platform_font_payload(void) {
  moonbit_bytes_t payload = moonbit_make_bytes(8, 0);
  if (payload == NULL) {
    return moonbit_make_bytes(0, 0);
  }
  uint8_t *bytes = (uint8_t *)payload;
  bytes[0] = 3;
  return payload;
}

MOONBIT_FFI_EXPORT
moonbit_bytes_t moui_ios_coretext_face_metrics(moonbit_bytes_t family_name,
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
moonbit_bytes_t moui_ios_coretext_measure_utf32(moonbit_bytes_t utf32,
                                                moonbit_bytes_t font_spec) {
  (void)utf32;
  (void)font_spec;
  return moonbit_make_bytes(0, 0);
}

MOONBIT_FFI_EXPORT
moonbit_bytes_t moui_ios_coretext_system_font_name(double size,
                                                   int32_t weight,
                                                   int32_t style) {
  (void)size;
  (void)weight;
  (void)style;
  return moonbit_make_bytes(0, 0);
}

MOONBIT_FFI_EXPORT
int32_t moui_ios_coretext_register_font_data(moonbit_bytes_t payload) {
  (void)payload;
  return 1;
}

#endif
