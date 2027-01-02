// Portable fallback for the iOS UIKit UITextInput IME adapter package.
//
// On an iOS host, scripts/ios/build.sh compiles native/ios_uikit_ime.mm
// against the iPhone simulator SDK and links it into the proof app. Other
// hosts compile this translation unit, which defines the same C ABI and
// returns typed portable-fallback/unavailable statuses without claiming a
// UIKit runtime, responder attachment, composition, or keyboard delivery.

#include "../../host_engine/native/ime_engine.h"
#include "moonbit.h"

#include <stdint.h>
#include <string.h>

#if defined(__APPLE__)
#include <TargetConditionals.h>
#endif

#if !defined(__APPLE__) || !defined(TARGET_OS_IPHONE) || !TARGET_OS_IPHONE

static void moui_ios_ime_fallback_reason(uint8_t *out, int32_t out_bytes,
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
int32_t moui_ios_ime_native_probe(uint8_t *out, int32_t out_bytes) {
  moui_ios_ime_fallback_reason(
      out, out_bytes,
      "portable fallback: iOS UIKit UITextInput shim is not linked on this host");
  return 0;
}

MOONBIT_FFI_EXPORT
uint64_t moui_ios_ime_native_create(void) {
  return 0;
}

MOONBIT_FFI_EXPORT
uint64_t moui_ios_ime_native_proof_responder_create(void) {
  return 0;
}

MOONBIT_FFI_EXPORT
void moui_ios_ime_native_proof_responder_release(uint64_t handle) {
  (void)handle;
}

MOONBIT_FFI_EXPORT
int32_t moui_ios_ime_native_attach(uint64_t handle,
                                   uint64_t responder_handle) {
  (void)handle;
  (void)responder_handle;
  return MOUI_IME_UNAVAILABLE;
}

MOONBIT_FFI_EXPORT
int32_t moui_ios_ime_native_detach(uint64_t handle) {
  (void)handle;
  return MOUI_IME_UNAVAILABLE;
}

MOONBIT_FFI_EXPORT
int32_t moui_ios_ime_native_map_raw(
    uint64_t handle, int32_t raw_code, int32_t flags,
    const uint8_t *text_bytes, int32_t text_bytes_length, int32_t text_length,
    int32_t caret_position, int32_t has_caret, int32_t selected_start,
    int32_t selected_end, int32_t segment_count, uint8_t *out,
    int32_t out_bytes) {
  (void)handle;
  (void)raw_code;
  (void)flags;
  (void)text_bytes;
  (void)text_bytes_length;
  (void)text_length;
  (void)caret_position;
  (void)has_caret;
  (void)selected_start;
  (void)selected_end;
  (void)segment_count;
  moui_ios_ime_fallback_reason(
      out, out_bytes,
      "iOS UIKit UITextInput shim is not linked on this host");
  return MOUI_IME_UNAVAILABLE;
}

MOONBIT_FFI_EXPORT
int32_t moui_ios_ime_native_anchor(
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
int32_t moui_ios_ime_native_reason(uint64_t handle, uint8_t *out,
                                   int32_t out_bytes) {
  (void)handle;
  moui_ios_ime_fallback_reason(
      out, out_bytes,
      "portable fallback: iOS UIKit UITextInput shim is unavailable on this host");
  return MOUI_IME_UNAVAILABLE;
}

MOONBIT_FFI_EXPORT
int32_t moui_ios_ime_native_query(uint64_t handle, uint8_t *out,
                                  int32_t out_bytes) {
  (void)handle;
  moui_ios_ime_fallback_reason(
      out, out_bytes,
      "runtime unavailable: iOS UIKit UITextInput runtime is not observed on this host");
  return MOUI_IME_UNAVAILABLE;
}

MOONBIT_FFI_EXPORT
int32_t moui_ios_ime_native_cleanup_state(
    uint64_t handle, uint64_t responder_handle, uint8_t *out, int32_t out_bytes) {
  (void)handle;
  (void)responder_handle;
  moui_ios_ime_fallback_reason(
      out, out_bytes,
      "runtime unavailable: iOS UIKit UITextInput cleanup state is not observed on this host");
  return MOUI_IME_UNAVAILABLE;
}

MOONBIT_FFI_EXPORT
void moui_ios_ime_native_dispose(uint64_t handle) {
  (void)handle;
}

#endif
