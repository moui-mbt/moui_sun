// Portable fallback for the Linux GTK IM context adapter package.
//
// scripts/ime-desktop/build-linux.sh compiles native/linux_ime.c against system
// GTK/GLib headers into standalone bridge artifacts; it is not linked into the
// MoonBit package build. This fallback therefore defines the same C ABI
// symbols on every host, including Linux, with typed
// portable-fallback/unavailable statuses and never claims an input-method
// session or composition observation.

#include "../../host_engine/native/ime_engine.h"
#include "moonbit.h"

#include <stdint.h>
#include <string.h>

static void moui_linux_ime_fallback_reason(uint8_t *out, int32_t out_bytes,
                                           const char *message) {
  if (out == NULL || out_bytes <= 0) {
    return;
  }
  size_t length = strlen(message);
  if ((int32_t)length > out_bytes - 1) {
    length = (size_t)(out_bytes - 1);
  }
  memcpy(out, message, length);
  out[(int32_t)length] = 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_linux_ime_native_probe(uint8_t *out, int32_t out_bytes) {
  moui_linux_ime_fallback_reason(
      out, out_bytes,
      "portable fallback: Linux GTK IM context shim is not linked into this "
      "MoonBit package build");
  return 0;
}

MOONBIT_FFI_EXPORT
uint64_t moui_linux_ime_native_create(void) {
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_linux_ime_native_map_raw(
    uint64_t handle, int32_t raw_code, int32_t flags, int32_t text_length,
    int32_t caret_position, int32_t has_caret, int32_t segment_count,
    uint8_t *out, int32_t out_bytes) {
  (void)handle;
  (void)raw_code;
  (void)flags;
  (void)text_length;
  (void)caret_position;
  (void)has_caret;
  (void)segment_count;
  moui_linux_ime_fallback_reason(
      out, out_bytes,
      "Linux GTK IM context shim is not compiled for this host");
  return MOUI_IME_UNAVAILABLE;
}

MOONBIT_FFI_EXPORT
int32_t moui_linux_ime_native_reset(uint64_t handle, uint8_t *out,
                                    int32_t out_bytes) {
  (void)handle;
  moui_linux_ime_fallback_reason(
      out, out_bytes,
      "Linux GTK IM context shim is not compiled for this host");
  return MOUI_IME_UNAVAILABLE;
}

MOONBIT_FFI_EXPORT
int32_t moui_linux_ime_native_anchor(
    uint64_t handle, int32_t available, int32_t prefer_selection,
    int32_t has_caret, double caret_x, double caret_y, double caret_width,
    double caret_height, int32_t has_selection_rect, double selection_x,
    double selection_y, double selection_width, double selection_height,
    double surface_x, double surface_y, double surface_height, uint8_t *out,
    int32_t out_bytes) {
  (void)handle;
  (void)available;
  (void)prefer_selection;
  (void)has_caret;
  (void)caret_x;
  (void)caret_y;
  (void)caret_width;
  (void)caret_height;
  (void)has_selection_rect;
  (void)selection_x;
  (void)selection_y;
  (void)selection_width;
  (void)selection_height;
  (void)surface_x;
  (void)surface_y;
  (void)surface_height;
  (void)out;
  (void)out_bytes;
  return MOUI_IME_ANCHOR_INVALID;
}

MOONBIT_FFI_EXPORT
int32_t moui_linux_ime_native_set_cursor_location(
    uint64_t handle, double x, double y, double width, double height) {
  (void)handle;
  (void)x;
  (void)y;
  (void)width;
  (void)height;
  return MOUI_IME_UNAVAILABLE;
}

MOONBIT_FFI_EXPORT
int32_t moui_linux_ime_native_gtk_anchor(
    uint64_t handle, double surface_x, double surface_y, double surface_height,
    uint8_t *out, int32_t out_bytes) {
  (void)handle;
  (void)surface_x;
  (void)surface_y;
  (void)surface_height;
  (void)out;
  (void)out_bytes;
  return MOUI_IME_ANCHOR_INVALID;
}

MOONBIT_FFI_EXPORT
int32_t moui_linux_ime_native_reason(uint64_t handle, uint8_t *out,
                                     int32_t out_bytes) {
  (void)handle;
  moui_linux_ime_fallback_reason(
      out, out_bytes,
      "Linux GTK IM context shim is not linked into this MoonBit package build");
  return MOUI_IME_UNAVAILABLE;
}

MOONBIT_FFI_EXPORT
void moui_linux_ime_native_dispose(uint64_t handle) {
  (void)handle;
}
