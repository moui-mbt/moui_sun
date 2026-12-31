// Portable Vulkan shim. The real backend is compiled into an archive only on
// Linux and Windows by build.mbtx; every other host links this translation
// unit so the MoonBit package still has honest, typed failure symbols.

#if !defined(_WIN32) && !defined(__linux__)

#include "moonbit.h"

#include <stdint.h>
#include <string.h>

#define SUN_VK_PRES_LOADER_MISSING 10
#define SUN_VK_PRES_SURFACE_UNAVAILABLE 12
#define SUN_VK_PRES_INVALID_TARGET 19

static void sun_vk_shim_write_status(moonbit_bytes_t out_status,
                                     int32_t status) {
  if (out_status == NULL) {
    return;
  }
  int32_t value = status;
  memcpy(out_status, &value, sizeof(value));
}

static void sun_vk_shim_write_result(moonbit_bytes_t out_status,
                                     moonbit_bytes_t out_diag,
                                     int32_t out_diag_bytes,
                                     int32_t status,
                                     const char *diag) {
  sun_vk_shim_write_status(out_status, status);
  if (out_diag == NULL || out_diag_bytes <= 0) {
    return;
  }
  size_t length = strlen(diag);
  if ((int32_t) length >= out_diag_bytes) {
    length = (size_t) out_diag_bytes - 1;
  }
  memcpy(out_diag, diag, length);
  out_diag[length] = '\0';
}

MOONBIT_FFI_EXPORT
int32_t moui_vulkan_probe(moonbit_bytes_t out, int32_t out_bytes) {
  (void) out;
  (void) out_bytes;
  return 2;  // loader missing
}

MOONBIT_FFI_EXPORT
uint64_t moui_vulkan_context_create(void) { return 0; }

MOONBIT_FFI_EXPORT
int32_t moui_vulkan_context_info(uint64_t handle,
                                 moonbit_bytes_t out,
                                 int32_t out_bytes) {
  (void) handle;
  (void) out;
  (void) out_bytes;
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_vulkan_draw_proof(uint64_t handle,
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
int32_t moui_vulkan_draw_proof_two(uint64_t handle,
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
                                   moonbit_bytes_t texture0,
                                   int32_t texture0_bytes,
                                   int32_t texture0_width,
                                   int32_t texture0_height,
                                   moonbit_bytes_t texture1,
                                   int32_t texture1_bytes,
                                   int32_t texture1_width,
                                   int32_t texture1_height,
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
void moui_vulkan_context_release(uint64_t handle) { (void) handle; }
MOONBIT_FFI_EXPORT
uint64_t moui_vulkan_timing_begin(int32_t width, int32_t height, double red,
                                  double green, double blue, double alpha,
                                  moonbit_bytes_t vertices,
                                  int32_t vertex_bytes,
                                  moonbit_bytes_t items, int32_t item_bytes,
                                  moonbit_bytes_t shapes, int32_t shape_bytes,
                                  moonbit_bytes_t out_info,
                                  int32_t out_info_bytes) {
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
  (void) out_info;
  (void) out_info_bytes;
  return 0;  // loader missing on this host
}

MOONBIT_FFI_EXPORT
int32_t moui_vulkan_timing_draw(uint64_t handle, moonbit_bytes_t items,
                                int32_t item_bytes,
                                moonbit_bytes_t shapes, int32_t shape_bytes,
                                moonbit_bytes_t record, int32_t record_bytes) {
  (void) handle;
  (void) items;
  (void) item_bytes;
  (void) shapes;
  (void) shape_bytes;
  (void) record;
  (void) record_bytes;
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_vulkan_timing_capture(uint64_t handle, moonbit_bytes_t output,
                                   int32_t output_bytes) {
  (void) handle;
  (void) output;
  (void) output_bytes;
  return 0;
}

MOONBIT_FFI_EXPORT
void moui_vulkan_timing_release(uint64_t handle) { (void) handle; }


MOONBIT_FFI_EXPORT
uint64_t moui_vulkan_x11_window_create(int32_t width,
                                       int32_t height,
                                       moonbit_bytes_t out_status,
                                       moonbit_bytes_t out_diag,
                                       int32_t out_diag_bytes) {
  (void) width;
  (void) height;
  sun_vk_shim_write_result(out_status, out_diag, out_diag_bytes,
                           SUN_VK_PRES_SURFACE_UNAVAILABLE,
                           "Vulkan X11 native window is unavailable on this host");
  return 0;
}

MOONBIT_FFI_EXPORT
uint64_t moui_vulkan_x11_window_display(uint64_t handle) {
  (void) handle;
  return 0;
}

MOONBIT_FFI_EXPORT
uint64_t moui_vulkan_x11_window_id(uint64_t handle) {
  (void) handle;
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_vulkan_x11_window_resize(uint64_t handle,
                                      int32_t width,
                                      int32_t height,
                                      moonbit_bytes_t out_status,
                                      moonbit_bytes_t out_diag,
                                      int32_t out_diag_bytes) {
  (void) handle;
  (void) width;
  (void) height;
  sun_vk_shim_write_result(out_status, out_diag, out_diag_bytes,
                           SUN_VK_PRES_SURFACE_UNAVAILABLE,
                           "Vulkan X11 native window is unavailable on this host");
  return 0;
}

MOONBIT_FFI_EXPORT
void moui_vulkan_x11_window_dispose(uint64_t handle) { (void) handle; }

MOONBIT_FFI_EXPORT
uint64_t moui_vulkan_xcb_window_create(int32_t width,
                                       int32_t height,
                                       moonbit_bytes_t out_status,
                                       moonbit_bytes_t out_diag,
                                       int32_t out_diag_bytes) {
  (void) width;
  (void) height;
  sun_vk_shim_write_result(out_status, out_diag, out_diag_bytes,
                           SUN_VK_PRES_SURFACE_UNAVAILABLE,
                           "Vulkan XCB native window is unavailable on this host");
  return 0;
}

MOONBIT_FFI_EXPORT
uint64_t moui_vulkan_xcb_window_display(uint64_t handle) {
  (void) handle;
  return 0;
}

MOONBIT_FFI_EXPORT
uint64_t moui_vulkan_xcb_window_id(uint64_t handle) {
  (void) handle;
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_vulkan_xcb_window_resize(uint64_t handle,
                                      int32_t width,
                                      int32_t height,
                                      moonbit_bytes_t out_status,
                                      moonbit_bytes_t out_diag,
                                      int32_t out_diag_bytes) {
  (void) handle;
  (void) width;
  (void) height;
  sun_vk_shim_write_result(out_status, out_diag, out_diag_bytes,
                           SUN_VK_PRES_SURFACE_UNAVAILABLE,
                           "Vulkan XCB native window is unavailable on this host");
  return 0;
}

MOONBIT_FFI_EXPORT
void moui_vulkan_xcb_window_dispose(uint64_t handle) { (void) handle; }

MOONBIT_FFI_EXPORT
uint64_t moui_vulkan_win32_window_create(int32_t width,
                                         int32_t height,
                                         moonbit_bytes_t out_status,
                                         moonbit_bytes_t out_diag,
                                         int32_t out_diag_bytes) {
  if (width <= 0 || height <= 0) {
    sun_vk_shim_write_result(out_status, out_diag, out_diag_bytes,
                             SUN_VK_PRES_INVALID_TARGET,
                             "Vulkan hidden Win32 HWND size must be positive");
    return 0;
  }
  sun_vk_shim_write_result(
    out_status, out_diag, out_diag_bytes, SUN_VK_PRES_SURFACE_UNAVAILABLE,
    "Vulkan hidden Win32 HWND is unavailable on this host");
  return 0;
}

MOONBIT_FFI_EXPORT
uint64_t moui_vulkan_win32_window_hwnd(uint64_t handle) {
  (void) handle;
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_vulkan_win32_window_resize(uint64_t handle,
                                        int32_t width,
                                        int32_t height,
                                        moonbit_bytes_t out_status,
                                        moonbit_bytes_t out_diag,
                                        int32_t out_diag_bytes) {
  (void) handle;
  if (width <= 0 || height <= 0) {
    sun_vk_shim_write_result(out_status, out_diag, out_diag_bytes,
                             SUN_VK_PRES_INVALID_TARGET,
                             "Vulkan hidden HWND resize extent must be positive");
    return 0;
  }
  sun_vk_shim_write_result(
    out_status, out_diag, out_diag_bytes, SUN_VK_PRES_SURFACE_UNAVAILABLE,
    "Vulkan hidden Win32 HWND is unavailable on this host");
  return 0;
}

MOONBIT_FFI_EXPORT
void moui_vulkan_win32_window_dispose(uint64_t handle) { (void) handle; }

MOONBIT_FFI_EXPORT
uint64_t moui_vulkan_presentation_create(uint64_t display_handle,
                                         uint64_t window_handle,
                                         int32_t width,
                                         int32_t height,
                                         moonbit_bytes_t out_status,
                                         moonbit_bytes_t out_diag,
                                         int32_t out_diag_bytes) {
  (void) display_handle;
  (void) window_handle;
  (void) width;
  (void) height;
  sun_vk_shim_write_result(out_status, out_diag, out_diag_bytes,
                           SUN_VK_PRES_LOADER_MISSING,
                           "Vulkan native-window presentation is unavailable on this host");
  return 0;
}

MOONBIT_FFI_EXPORT
uint64_t moui_vulkan_xcb_presentation_create(uint64_t connection_handle,
                                             uint64_t window_handle,
                                             int32_t width,
                                             int32_t height,
                                             moonbit_bytes_t out_status,
                                             moonbit_bytes_t out_diag,
                                             int32_t out_diag_bytes) {
  (void) connection_handle;
  (void) window_handle;
  (void) width;
  (void) height;
  sun_vk_shim_write_result(out_status, out_diag, out_diag_bytes,
                           SUN_VK_PRES_SURFACE_UNAVAILABLE,
                           "Vulkan XCB native-window presentation is unavailable on this host");
  return 0;
}

MOONBIT_FFI_EXPORT
uint64_t moui_vulkan_xlib_presentation_create(uint64_t display_handle,
                                              uint64_t window_handle,
                                              int32_t width,
                                              int32_t height,
                                              moonbit_bytes_t out_status,
                                              moonbit_bytes_t out_diag,
                                              int32_t out_diag_bytes) {
  (void) display_handle;
  (void) window_handle;
  (void) width;
  (void) height;
  sun_vk_shim_write_result(out_status, out_diag, out_diag_bytes,
                           SUN_VK_PRES_SURFACE_UNAVAILABLE,
                           "Vulkan Xlib native-window presentation is unavailable on this host");
  return 0;
}

MOONBIT_FFI_EXPORT
uint64_t moui_vulkan_win32_presentation_create(uint64_t display_handle,
                                               uint64_t window_handle,
                                               int32_t width,
                                               int32_t height,
                                               moonbit_bytes_t out_status,
                                               moonbit_bytes_t out_diag,
                                               int32_t out_diag_bytes) {
  (void) display_handle;
  (void) window_handle;
  (void) width;
  (void) height;
  sun_vk_shim_write_result(out_status, out_diag, out_diag_bytes,
                           SUN_VK_PRES_SURFACE_UNAVAILABLE,
                           "Vulkan Win32 native-window presentation is unavailable on this host");
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_vulkan_presentation_info(uint64_t handle,
                                      moonbit_bytes_t out,
                                      int32_t out_bytes) {
  (void) handle;
  (void) out;
  (void) out_bytes;
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_vulkan_presentation_acquire(uint64_t handle,
                                         moonbit_bytes_t out_status,
                                         moonbit_bytes_t out_diag,
                                         int32_t out_diag_bytes) {
  (void) handle;
  if (out_status != NULL) {
    int32_t values[3] = {SUN_VK_PRES_INVALID_TARGET, 0, 0};
    memcpy(out_status, values, sizeof(values));
  }
  sun_vk_shim_write_result(NULL, out_diag, out_diag_bytes, 0,
                           "Vulkan native-window presentation is unavailable on this host");
  return -1;
}

MOONBIT_FFI_EXPORT
int32_t moui_vulkan_presentation_render(
  uint64_t handle,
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
  moonbit_bytes_t out_status,
  moonbit_bytes_t out_diag,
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
  sun_vk_shim_write_result(out_status, out_diag, out_diag_bytes,
                           SUN_VK_PRES_INVALID_TARGET,
                           "Vulkan native-window presentation is unavailable on this host");
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_vulkan_presentation_readback(
  uint64_t handle,
  moonbit_bytes_t output,
  int32_t output_bytes,
  moonbit_bytes_t out_status,
  moonbit_bytes_t out_diag,
  int32_t out_diag_bytes) {
  (void) handle;
  (void) output;
  (void) output_bytes;
  sun_vk_shim_write_result(out_status, out_diag, out_diag_bytes,
                           SUN_VK_PRES_INVALID_TARGET,
                           "Vulkan native-window presentation is unavailable on this host");
  return -1;
}

MOONBIT_FFI_EXPORT
int32_t moui_vulkan_presentation_present(uint64_t handle,
                                         moonbit_bytes_t out_status,
                                         moonbit_bytes_t out_diag,
                                         int32_t out_diag_bytes) {
  (void) handle;
  sun_vk_shim_write_result(out_status, out_diag, out_diag_bytes,
                           SUN_VK_PRES_INVALID_TARGET,
                           "Vulkan native-window presentation is unavailable on this host");
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_vulkan_presentation_resize(uint64_t handle,
                                        int32_t width,
                                        int32_t height,
                                        moonbit_bytes_t out_status,
                                        moonbit_bytes_t out_diag,
                                        int32_t out_diag_bytes) {
  (void) handle;
  (void) width;
  (void) height;
  sun_vk_shim_write_result(out_status, out_diag, out_diag_bytes,
                           SUN_VK_PRES_INVALID_TARGET,
                           "Vulkan native-window presentation is unavailable on this host");
  return 0;
}

MOONBIT_FFI_EXPORT
void moui_vulkan_presentation_dispose(uint64_t handle) { (void) handle; }

#endif
