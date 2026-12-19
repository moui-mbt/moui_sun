// Portable fallback for the HarmonyOS host adapter.
//
// The HarmonyOS build compiles the real ArkUI/NAPI implementation from
// `native/harmonyos_host.cpp` with the OHOS NDK. This translation unit defines
// typed fallbacks on every other link so the MoonBit package and its host tests
// remain linkable without shipping an OHOS framework stub on desktop.

#include "moonbit.h"

#include <stdint.h>
#include <stdlib.h>

MOONBIT_FFI_EXPORT
int32_t moui_harmonyos_surface_prepare(uint64_t surface_id,
                                       int32_t logical_width,
                                       int32_t logical_height,
                                       double scale,
                                       int32_t orientation) {
  (void)surface_id;
  (void)logical_width;
  (void)logical_height;
  (void)scale;
  (void)orientation;
  return 1;
}

MOONBIT_FFI_EXPORT
int32_t moui_harmonyos_surface_resize(uint64_t surface_id,
                                      int32_t logical_width,
                                      int32_t logical_height,
                                      double scale,
                                      int32_t orientation) {
  (void)surface_id;
  (void)logical_width;
  (void)logical_height;
  (void)scale;
  (void)orientation;
  return 1;
}

MOONBIT_FFI_EXPORT
int32_t moui_harmonyos_surface_present_rgba(uint64_t surface_id,
                                            int32_t width,
                                            int32_t height,
                                            int32_t row_bytes,
                                            moonbit_bytes_t pixels,
                                            int32_t orientation) {
  (void)surface_id;
  (void)width;
  (void)height;
  (void)row_bytes;
  (void)pixels;
  (void)orientation;
  return 1;
}

MOONBIT_FFI_EXPORT
int32_t moui_harmonyos_surface_release(uint64_t surface_id) {
  (void)surface_id;
  return 1;
}

// A version-3 discovery payload with zero matches and zero entries is valid and
// lets portable tests distinguish "no platform fonts" from a malformed bridge.
MOONBIT_FFI_EXPORT
moonbit_bytes_t moui_harmonyos_platform_font_payload(void) {
  moonbit_bytes_t payload = moonbit_make_bytes(12, 0);
  if (payload == NULL) {
    return moonbit_make_bytes(0, 0);
  }
  uint8_t *bytes = (uint8_t *)payload;
  bytes[0] = 3;
  return payload;
}

MOONBIT_FFI_EXPORT
moonbit_bytes_t moui_harmonyos_face_metrics(moonbit_bytes_t family_name,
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
moonbit_bytes_t moui_harmonyos_measure_utf32(moonbit_bytes_t utf32,
                                             moonbit_bytes_t font_spec) {
  (void)utf32;
  (void)font_spec;
  return moonbit_make_bytes(0, 0);
}

MOONBIT_FFI_EXPORT
moonbit_bytes_t moui_harmonyos_system_font_name(double size,
                                                int32_t weight,
                                                int32_t style) {
  (void)size;
  (void)weight;
  (void)style;
  return moonbit_make_bytes(0, 0);
}

MOONBIT_FFI_EXPORT
int32_t moui_harmonyos_register_font_data(moonbit_bytes_t payload) {
  (void)payload;
  return 1;
}
