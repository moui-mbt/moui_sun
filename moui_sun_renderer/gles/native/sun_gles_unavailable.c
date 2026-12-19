// Portable GLES shim for hosts without the Linux runtime loader or Android NDK
// system EGL/GLES route (macOS and Windows). The MoonBit package still has
// typed failure symbols, and selection never chooses GLES on those hosts.

#include "moonbit.h"

#include <stdint.h>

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
void moui_gles_context_release(uint64_t handle) { (void) handle; }

#endif
