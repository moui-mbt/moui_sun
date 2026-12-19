// Portable D3D12 shim. The real Windows backend is compiled into
// `.sun-d3d12-cache/sun_d3d12.lib` only on Windows by `build.mbtx`. Every other
// host compiles this translation unit, whose body is active when `_WIN32` is
// not defined, so the MoonBit package still has honest typed failure symbols.

#if !defined(_WIN32)

#include "moonbit.h"

#include <stdint.h>
#include <string.h>

static void sun_d3d12_shim_info(moonbit_bytes_t out, int32_t out_bytes) {
  static const char message[] = "D3D12 loader missing (portable shim)";
  if (out == NULL || out_bytes <= 0) {
    return;
  }
  int32_t capacity = out_bytes - 1;
  int32_t length = (int32_t) sizeof(message) - 1;
  if (length > capacity) {
    length = capacity;
  }
  if (length > 0) {
    memcpy(out, message, (size_t) length);
  }
  out[length] = 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_d3d12_probe(moonbit_bytes_t out, int32_t out_bytes) {
  sun_d3d12_shim_info(out, out_bytes);
  return 2;  // loader missing
}

MOONBIT_FFI_EXPORT
uint64_t moui_d3d12_context_create(void) { return 0; }

MOONBIT_FFI_EXPORT
int32_t moui_d3d12_context_info(uint64_t handle,
                                moonbit_bytes_t out,
                                int32_t out_bytes) {
  (void) handle;
  sun_d3d12_shim_info(out, out_bytes);
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_d3d12_draw_proof(uint64_t handle,
                              int32_t width,
                              int32_t height,
                              double red,
                              double green,
                              double blue,
                              double alpha,
                              moonbit_bytes_t vertices,
                              int32_t vertex_bytes,
                              moonbit_bytes_t items,
                              int32_t item_bytes,
                              moonbit_bytes_t shapes,
                              int32_t shape_bytes,
                              moonbit_bytes_t layers,
                              int32_t layer_bytes,
                              moonbit_bytes_t texture,
                              int32_t texture_bytes,
                              int32_t texture_width,
                              int32_t texture_height,
                              moonbit_bytes_t output,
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
  (void) texture;
  (void) texture_bytes;
  (void) texture_width;
  (void) texture_height;
  (void) output;
  (void) output_bytes;
  return 0;
}

MOONBIT_FFI_EXPORT
void moui_d3d12_context_release(uint64_t handle) { (void) handle; }

#endif
