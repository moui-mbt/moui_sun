// Portable fallback for the Android InputConnection adapter package.
//
// scripts/android/build.sh compiles native/android_ime.c with the NDK against
// JNI and Android framework headers into the proof library. It is not linked
// into a non-Android MoonBit package build. This fallback defines the same C
// ABI symbols on every non-Android host, including Linux/macOS/Windows, with
// typed portable-fallback/unavailable statuses and never claims Android
// runtime, a JNI session, or composition.

#include "../../host_engine/native/ime_engine.h"
#include "moonbit.h"

#include <stdint.h>
#include <string.h>

static void moui_android_ime_fallback_reason(uint8_t *out, int32_t out_bytes,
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
int32_t moui_android_ime_native_probe(uint8_t *out, int32_t out_bytes) {
  moui_android_ime_fallback_reason(
      out, out_bytes,
      "portable fallback: Android InputConnection shim is not linked into this "
      "MoonBit package build");
  return 0;
}

MOONBIT_FFI_EXPORT
uint64_t moui_android_ime_native_create(void) {
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_android_ime_native_attach(uint64_t handle,
                                       int32_t initial_selection_start,
                                       int32_t initial_selection_end,
                                       int32_t input_type, int32_t ime_options,
                                       int32_t text_length, uint8_t *out,
                                       int32_t out_bytes) {
  (void)handle;
  (void)initial_selection_start;
  (void)initial_selection_end;
  (void)input_type;
  (void)ime_options;
  (void)text_length;
  moui_android_ime_fallback_reason(
      out, out_bytes,
      "Android InputConnection shim is not compiled for this host");
  return MOUI_IME_UNAVAILABLE;
}

MOONBIT_FFI_EXPORT
int32_t moui_android_ime_native_detach(uint64_t handle, uint8_t *out,
                                      int32_t out_bytes) {
  (void)handle;
  moui_android_ime_fallback_reason(
      out, out_bytes,
      "Android InputConnection shim is not compiled for this host");
  return MOUI_IME_UNAVAILABLE;
}

MOONBIT_FFI_EXPORT
int32_t moui_android_ime_native_map_raw(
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
  moui_android_ime_fallback_reason(
      out, out_bytes,
      "Android InputConnection shim is not compiled for this host");
  return MOUI_IME_UNAVAILABLE;
}

MOONBIT_FFI_EXPORT
int32_t moui_android_ime_native_apply(
    uint64_t handle, int32_t revision, int32_t raw_code, int32_t flags,
    int32_t text_length, int32_t caret_position, int32_t has_caret,
    int32_t selected_start, int32_t selected_end, int32_t segment_count,
    uint8_t *out, int32_t out_bytes) {
  (void)handle;
  (void)revision;
  (void)raw_code;
  (void)flags;
  (void)text_length;
  (void)caret_position;
  (void)has_caret;
  (void)selected_start;
  (void)selected_end;
  (void)segment_count;
  moui_android_ime_fallback_reason(
      out, out_bytes,
      "Android InputConnection shim is not compiled for this host");
  return MOUI_IME_UNAVAILABLE;
}

MOONBIT_FFI_EXPORT
int32_t moui_android_ime_native_query(
    uint64_t handle, int32_t revision, int32_t raw_code,
    int32_t requested_length, int32_t selection_start,
    int32_t selection_end, int32_t cursor_caps_mode, uint8_t *out,
    int32_t out_bytes) {
  (void)handle;
  (void)revision;
  (void)raw_code;
  (void)requested_length;
  (void)selection_start;
  (void)selection_end;
  (void)cursor_caps_mode;
  moui_android_ime_fallback_reason(
      out, out_bytes,
      "Android InputConnection shim is not compiled for this host");
  return MOUI_IME_UNAVAILABLE;
}

MOONBIT_FFI_EXPORT
int32_t moui_android_ime_native_validate_range(
    uint64_t handle, int32_t start, int32_t end, int32_t preedit_length,
    int32_t buffer_length, uint8_t *out, int32_t out_bytes) {
  (void)handle;
  (void)start;
  (void)end;
  (void)preedit_length;
  (void)buffer_length;
  moui_android_ime_fallback_reason(
      out, out_bytes,
      "Android InputConnection shim is not compiled for this host");
  return MOUI_IME_UNAVAILABLE;
}

MOONBIT_FFI_EXPORT
int32_t moui_android_ime_native_revision(uint64_t handle) {
  (void)handle;
  return -1;
}

MOONBIT_FFI_EXPORT
int32_t moui_android_ime_native_active(uint64_t handle) {
  (void)handle;
  return -1;
}

MOONBIT_FFI_EXPORT
int32_t moui_android_ime_native_anchor(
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
int32_t moui_android_ime_native_reason(uint64_t handle, uint8_t *out,
                                       int32_t out_bytes) {
  (void)handle;
  moui_android_ime_fallback_reason(
      out, out_bytes,
      "Android InputConnection shim is not linked into this MoonBit package "
      "build");
  return MOUI_IME_UNAVAILABLE;
}

MOONBIT_FFI_EXPORT
void moui_android_ime_native_dispose(uint64_t handle) {
  (void)handle;
}

MOONBIT_FFI_EXPORT
int32_t moui_android_ime_native_retained_handles(void) {
  return 0;
}
