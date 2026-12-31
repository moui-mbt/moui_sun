#include "ime_engine.h"
#include "moonbit.h"

#include <stdint.h>
#include <stdlib.h>
#include <string.h>

static moonbit_bytes_t moui_ime_string_to_bytes(const char *text) {
  size_t length = strlen(text);
  moonbit_bytes_t bytes = moonbit_make_bytes((int32_t)length, 0);
  if (bytes != NULL && length > 0) {
    memcpy(bytes, text, length);
  }
  return bytes;
}

static void moui_ime_write_double_le(uint8_t *out, int32_t offset,
                                     double value) {
  uint64_t bits = 0;
  memcpy(&bits, &value, sizeof(bits));
  for (int32_t index = 0; index < 8; index++) {
    out[offset + index] = (uint8_t)((bits >> (index * 8)) & 0xFFU);
  }
}

MOONBIT_FFI_EXPORT int32_t moui_ime_engine_event_kind_for_raw(
    int32_t platform, int32_t raw_code, int32_t flags) {
  return moui_ime_core_event_kind_for_raw(platform, raw_code, flags);
}

MOONBIT_FFI_EXPORT int32_t moui_ime_engine_validate_normalized_event(
    int32_t event_kind, int32_t text_length, int32_t caret_position,
    int32_t has_caret, int32_t segment_count) {
  return moui_ime_core_validate_normalized_event(
      event_kind, text_length, caret_position, has_caret, segment_count);
}

MOONBIT_FFI_EXPORT int32_t moui_ime_engine_validate_raw_event(
    int32_t platform, int32_t raw_code, int32_t flags, int32_t text_length,
    int32_t caret_position, int32_t has_caret, int32_t segment_count) {
  return moui_ime_core_validate_raw_event(platform, raw_code, flags, text_length,
                                          caret_position, has_caret,
                                          segment_count);
}

MOONBIT_FFI_EXPORT int32_t moui_ime_engine_validate_segment(
    int32_t start, int32_t end, int32_t preedit_length) {
  return moui_ime_core_validate_segment(start, end, preedit_length);
}

MOONBIT_FFI_EXPORT int32_t moui_ime_engine_validate_limits(
    int32_t preedit_length, int32_t segment_count, int32_t buffer_length) {
  return moui_ime_core_validate_limits(preedit_length, segment_count,
                                       buffer_length);
}

MOONBIT_FFI_EXPORT int32_t moui_ime_engine_validate_surface(double x,
                                                            double y,
                                                            double height) {
  return moui_ime_core_validate_surface(x, y, height);
}

MOONBIT_FFI_EXPORT int32_t moui_ime_engine_anchor_to_screen(
    int32_t platform, double surface_x, double surface_y, double surface_height,
    double rect_x, double rect_y, double rect_width, double rect_height,
    moonbit_bytes_t out, int32_t out_len) {
  MouiImeSurfaceGeometry surface = {
      surface_x,
      surface_y,
      surface_height,
  };
  MouiImeRect surface_rect = {
      rect_x,
      rect_y,
      rect_width,
      rect_height,
  };
  MouiImeRect screen_rect = {
      0.0,
      0.0,
      0.0,
      0.0,
  };
  int32_t status = moui_ime_core_anchor_to_screen(platform, surface,
                                                  surface_rect, &screen_rect);
  if (status == MOUI_IME_OK && out != NULL && out_len >= 32) {
    moui_ime_write_double_le((uint8_t *)out, 0, screen_rect.x);
    moui_ime_write_double_le((uint8_t *)out, 8, screen_rect.y);
    moui_ime_write_double_le((uint8_t *)out, 16, screen_rect.width);
    moui_ime_write_double_le((uint8_t *)out, 24, screen_rect.height);
  }
  return status;
}

MOONBIT_FFI_EXPORT moonbit_bytes_t moui_ime_engine_native_error_kind(
    int32_t code) {
  return moui_ime_string_to_bytes(moui_ime_core_native_error_kind(code));
}

MOONBIT_FFI_EXPORT int32_t moui_ime_engine_error_code_for_kind(
    moonbit_bytes_t kind, int32_t kind_len) {
  char buffer[64] = {0};
  if (kind == NULL || kind_len <= 0) {
    return MOUI_IME_UNKNOWN_ERROR;
  }
  int32_t length = kind_len;
  if (length > (int32_t)(sizeof(buffer) - 1)) {
    length = (int32_t)(sizeof(buffer) - 1);
  }
  memcpy(buffer, (const uint8_t *)kind, (size_t)length);
  buffer[length] = '\0';
  return moui_ime_core_error_code_for_kind(buffer);
}

MOONBIT_FFI_EXPORT moonbit_bytes_t moui_ime_engine_anchor_status_label(
    int32_t status) {
  return moui_ime_string_to_bytes(moui_ime_core_anchor_status_label(status));
}

MOONBIT_FFI_EXPORT moonbit_bytes_t moui_ime_engine_platform_name(
    int32_t platform) {
  return moui_ime_string_to_bytes(moui_ime_core_platform_name(platform));
}

MOONBIT_FFI_EXPORT moonbit_bytes_t moui_ime_engine_probe_status_label(
    int32_t probe_code) {
  return moui_ime_string_to_bytes(moui_ime_core_probe_status_label(probe_code));
}

MOONBIT_FFI_EXPORT moonbit_bytes_t moui_ime_engine_platform_fallback_reason(
    int32_t platform) {
  return moui_ime_string_to_bytes(
      moui_ime_core_platform_fallback_reason(platform));
}
