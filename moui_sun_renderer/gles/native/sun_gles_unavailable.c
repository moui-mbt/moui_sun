// Portable GLES shim for hosts without the Linux runtime loader or Android NDK
// system EGL/GLES route (macOS and Windows). The MoonBit package still has
// typed failure symbols, and selection never chooses GLES on those hosts.

#include "moonbit.h"

#include <stdint.h>
#include <string.h>

#if !defined(__linux__) && !defined(__ANDROID__)

MOONBIT_FFI_EXPORT
int32_t moui_gles_probe(moonbit_bytes_t out, int32_t out_bytes) {
  static const char message[] =
    "system EGL/GLES backend is not compiled for this host";
  int32_t length = (int32_t) (sizeof(message) - 1);
  if (out != NULL && out_bytes > 0) {
    int32_t copy_length = length;
    if (copy_length > out_bytes) {
      copy_length = out_bytes;
    }
    for (int32_t index = 0; index < copy_length; index++) {
      out[index] = (uint8_t) message[index];
    }
  }
  return 2;  // loader missing
}

MOONBIT_FFI_EXPORT
uint64_t moui_gles_context_create(void) { return 0; }

MOONBIT_FFI_EXPORT
int32_t moui_gles_context_info(uint64_t handle, moonbit_bytes_t out,
                               int32_t out_bytes) {
  (void) handle;
  (void) out;
  (void) out_bytes;
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_gles_draw_proof(
  uint64_t handle, int32_t width, int32_t height, double red, double green,
  double blue, double alpha, moonbit_bytes_t vertices, int32_t vertex_bytes,
  moonbit_bytes_t items, int32_t item_bytes, moonbit_bytes_t shapes,
  int32_t shape_bytes, moonbit_bytes_t layers, int32_t layer_bytes,
  moonbit_bytes_t texture, int32_t texture_bytes, int32_t texture_width,
  int32_t texture_height,
  moonbit_bytes_t output, int32_t output_bytes) {
  (void) handle;
  (void) width;
  (void) height;
  (void) red;
  (void) green;
  (void) blue;
  (void) alpha;
  (void) vertices;
  (void) vertex_bytes;
  (void) items;
  (void) item_bytes;
  (void) shapes;
  (void) shape_bytes;
  (void) layers;
  (void) layer_bytes;
  (void) texture;
  (void) texture_bytes;
  (void) texture_width;
  (void) texture_height;
  (void) output;
  (void) output_bytes;
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_gles_draw_proof_two(
  uint64_t handle, int32_t width, int32_t height, double red, double green,
  double blue, double alpha, moonbit_bytes_t vertices, int32_t vertex_bytes,
  moonbit_bytes_t items, int32_t item_bytes, moonbit_bytes_t shapes,
  int32_t shape_bytes, moonbit_bytes_t layers, int32_t layer_bytes,
  moonbit_bytes_t texture0, int32_t texture0_bytes, int32_t texture0_width,
  int32_t texture0_height, moonbit_bytes_t texture1, int32_t texture1_bytes,
  int32_t texture1_width, int32_t texture1_height, moonbit_bytes_t output,
  int32_t output_bytes) {
  (void) handle;
  (void) width;
  (void) height;
  (void) red;
  (void) green;
  (void) blue;
  (void) alpha;
  (void) vertices;
  (void) vertex_bytes;
  (void) items;
  (void) item_bytes;
  (void) shapes;
  (void) shape_bytes;
  (void) layers;
  (void) layer_bytes;
  (void) texture0;
  (void) texture0_bytes;
  (void) texture0_width;
  (void) texture0_height;
  (void) texture1;
  (void) texture1_bytes;
  (void) texture1_width;
  (void) texture1_height;
  (void) output;
  (void) output_bytes;
  return 0;
}

MOONBIT_FFI_EXPORT
void moui_gles_context_release(uint64_t handle) { (void) handle; }

static void sun_gles_unavailable_write(moonbit_bytes_t out_status,
                                       moonbit_bytes_t out_diag,
                                       int32_t out_diag_bytes, int32_t code,
                                       const char *message) {
  if (out_status != NULL) {
    int32_t header[3] = { code, 0, 0 };
    for (int32_t index = 0; index < 3; index++) {
      int32_t value = header[index];
      memcpy(out_status + index * 4, &value, sizeof(value));
    }
  }
  if (out_diag != NULL && out_diag_bytes > 0) {
    size_t length = strlen(message);
    if (length >= (size_t) out_diag_bytes) {
      length = (size_t) out_diag_bytes - 1;
    }
    memcpy(out_diag, message, length);
    out_diag[length] = 0;
  }
}

MOONBIT_FFI_EXPORT
uint64_t moui_gles_x11_window_create(int32_t width, int32_t height,
                                     moonbit_bytes_t out_status,
                                     moonbit_bytes_t out_diag,
                                     int32_t out_diag_bytes) {
  (void) width;
  (void) height;
  sun_gles_unavailable_write(
    out_status, out_diag, out_diag_bytes, 21,
    "GLES X11 native window is unavailable on this host");
  return 0;
}

MOONBIT_FFI_EXPORT
uint64_t moui_gles_x11_window_display(uint64_t handle) {
  (void) handle;
  return 0;
}

MOONBIT_FFI_EXPORT
uint64_t moui_gles_x11_window_id(uint64_t handle) {
  (void) handle;
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_gles_x11_window_resize(uint64_t handle, int32_t width,
                                    int32_t height,
                                    moonbit_bytes_t out_status,
                                    moonbit_bytes_t out_diag,
                                    int32_t out_diag_bytes) {
  (void) handle;
  (void) width;
  (void) height;
  sun_gles_unavailable_write(
    out_status, out_diag, out_diag_bytes, 21,
    "GLES X11 native window is unavailable on this host");
  return 0;
}

MOONBIT_FFI_EXPORT
void moui_gles_x11_window_dispose(uint64_t handle) { (void) handle; }

MOONBIT_FFI_EXPORT
uint64_t moui_gles_presentation_create(uint64_t display_handle,
                                       uint64_t window_handle, int32_t width,
                                       int32_t height,
                                       moonbit_bytes_t out_status,
                                       moonbit_bytes_t out_diag,
                                       int32_t out_diag_bytes) {
  (void) display_handle;
  (void) window_handle;
  (void) width;
  (void) height;
  sun_gles_unavailable_write(
    out_status, out_diag, out_diag_bytes, 20,
    "GLES native-window presentation is unavailable on this host");
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_gles_presentation_info(uint64_t handle, moonbit_bytes_t out,
                                    int32_t out_bytes) {
  (void) handle;
  (void) out;
  (void) out_bytes;
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_gles_presentation_acquire(
  uint64_t handle, moonbit_bytes_t out_status, moonbit_bytes_t out_diag,
  int32_t out_diag_bytes) {
  (void) handle;
  sun_gles_unavailable_write(
    out_status, out_diag, out_diag_bytes, 20,
    "GLES native-window presentation is unavailable on this host");
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_gles_presentation_render(
  uint64_t handle, int32_t width, int32_t height, double red, double green,
  double blue, double alpha, moonbit_bytes_t vertices, int32_t vertex_bytes,
  moonbit_bytes_t items, int32_t item_bytes, moonbit_bytes_t shapes,
  int32_t shape_bytes, moonbit_bytes_t out_status, moonbit_bytes_t out_diag,
  int32_t out_diag_bytes) {
  (void) handle;
  (void) width;
  (void) height;
  (void) red;
  (void) green;
  (void) blue;
  (void) alpha;
  (void) vertices;
  (void) vertex_bytes;
  (void) items;
  (void) item_bytes;
  (void) shapes;
  (void) shape_bytes;
  sun_gles_unavailable_write(
    out_status, out_diag, out_diag_bytes, 20,
    "GLES native-window presentation is unavailable on this host");
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_gles_presentation_readback(
  uint64_t handle, moonbit_bytes_t output, int32_t output_bytes,
  moonbit_bytes_t out_status, moonbit_bytes_t out_diag,
  int32_t out_diag_bytes) {
  (void) handle;
  (void) output;
  (void) output_bytes;
  sun_gles_unavailable_write(
    out_status, out_diag, out_diag_bytes, 20,
    "GLES native-window presentation is unavailable on this host");
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_gles_presentation_present(
  uint64_t handle, moonbit_bytes_t out_status, moonbit_bytes_t out_diag,
  int32_t out_diag_bytes) {
  (void) handle;
  sun_gles_unavailable_write(
    out_status, out_diag, out_diag_bytes, 20,
    "GLES native-window presentation is unavailable on this host");
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_gles_presentation_resize(
  uint64_t handle, int32_t width, int32_t height,
  moonbit_bytes_t out_status, moonbit_bytes_t out_diag,
  int32_t out_diag_bytes) {
  (void) handle;
  (void) width;
  (void) height;
  sun_gles_unavailable_write(
    out_status, out_diag, out_diag_bytes, 20,
    "GLES native-window presentation is unavailable on this host");
  return 0;
}

MOONBIT_FFI_EXPORT
void moui_gles_presentation_dispose(uint64_t handle) { (void) handle; }

#endif
