// Portable fallback for the internal Sun Metal backend.
//
// Apple links the real implementation from the archive produced by
// `moui_sun_renderer/build.mbtx` (metal_renderer.mm, metal_present_smoke.mm and
// macos_coretext_text.m). This translation unit is deliberately empty there.
// Linux and Windows compile only this C shim: it contains no Metal, QuartzCore,
// ImageIO or Objective-C code, so those hosts never compile or link a Metal
// stub. The symbols exist only so type-checked MoonBit calls stay linkable; the
// provider never selects the Metal backend off macOS.

#include "moonbit.h"

#include <stdint.h>

#if !defined(__APPLE__)

MOONBIT_FFI_EXPORT
uint64_t moui_metal_context_create(void) {
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_metal_context_prepare(uint64_t context, uint64_t layer) {
  (void)context;
  (void)layer;
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_metal_draw_frame(uint64_t context,
                              uint64_t layer,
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
                              int32_t layer_bytes) {
  (void)context;
  (void)layer;
  (void)red;
  (void)green;
  (void)blue;
  (void)alpha;
  (void)vertices;
  (void)vertex_bytes;
  (void)items;
  (void)item_bytes;
  (void)shapes;
  (void)shape_bytes;
  (void)layers;
  (void)layer_bytes;
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_metal_draw_proof(uint64_t context,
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
                              moonbit_bytes_t output,
                              int32_t output_bytes) {
  (void)context;
  (void)width;
  (void)height;
  (void)red;
  (void)green;
  (void)blue;
  (void)alpha;
  (void)vertices;
  (void)vertex_bytes;
  (void)items;
  (void)item_bytes;
  (void)shapes;
  (void)shape_bytes;
  (void)layers;
  (void)layer_bytes;
  (void)output;
  (void)output_bytes;
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_metal_timing_draw(uint64_t context,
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
                               moonbit_bytes_t trace,
                               int32_t trace_bytes) {
  (void)context;
  (void)width;
  (void)height;
  (void)red;
  (void)green;
  (void)blue;
  (void)alpha;
  (void)vertices;
  (void)vertex_bytes;
  (void)items;
  (void)item_bytes;
  (void)shapes;
  (void)shape_bytes;
  (void)layers;
  (void)layer_bytes;
  (void)trace;
  (void)trace_bytes;
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_metal_device_identity(uint8_t *out, int32_t out_bytes) {
  (void)out;
  (void)out_bytes;
  return 0;
}

MOONBIT_FFI_EXPORT
void moui_metal_context_release(uint64_t context) {
  (void)context;
}

MOONBIT_FFI_EXPORT
int32_t moui_metal_texture_write(uint64_t context,
                                 int32_t page,
                                 moonbit_bytes_t pixels,
                                 int32_t pixel_bytes) {
  (void)context;
  (void)page;
  (void)pixels;
  (void)pixel_bytes;
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_metal_image_decode(moonbit_bytes_t bytes,
                                int32_t byte_len,
                                moonbit_bytes_t out_pixels,
                                int32_t out_capacity,
                                moonbit_bytes_t out_size) {
  (void)bytes;
  (void)byte_len;
  (void)out_pixels;
  (void)out_capacity;
  (void)out_size;
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_metal_image_write_rgba(uint64_t context,
                                    int32_t key,
                                    int32_t width,
                                    int32_t height,
                                    int32_t row_bytes,
                                    moonbit_bytes_t pixels,
                                    int32_t pixel_bytes) {
  (void)context;
  (void)key;
  (void)width;
  (void)height;
  (void)row_bytes;
  (void)pixels;
  (void)pixel_bytes;
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_metal_image_release(uint64_t context, int32_t key) {
  (void)context;
  (void)key;
  return 0;
}

// CoreText adapter fallbacks. The macOS implementation is built from
// `native/macos_coretext_text.m` into the same archive; on Linux and Windows
// the engine is never selected, so these only keep the type-checked calls
// linkable.

MOONBIT_FFI_EXPORT
moonbit_bytes_t moui_macos_coretext_measure_utf32(moonbit_bytes_t utf32,
                                                  moonbit_bytes_t font_spec) {
  (void)utf32;
  (void)font_spec;
  return moonbit_make_bytes(16, 0);
}

MOONBIT_FFI_EXPORT
moonbit_bytes_t moui_macos_coretext_layout_glyphs_utf32(
  moonbit_bytes_t utf32,
  moonbit_bytes_t font_spec) {
  (void)utf32;
  (void)font_spec;
  return moonbit_make_bytes(16, 0);
}

MOONBIT_FFI_EXPORT
moonbit_bytes_t moui_macos_coretext_raster_glyph(uint32_t glyph_id,
                                                 uint32_t codepoint,
                                                 moonbit_bytes_t font_name,
                                                 double size,
                                                 int32_t weight,
                                                 int32_t style,
                                                 double scale_factor) {
  (void)glyph_id;
  (void)codepoint;
  (void)font_name;
  (void)size;
  (void)weight;
  (void)style;
  (void)scale_factor;
  return moonbit_make_bytes(16, 0);
}

MOONBIT_FFI_EXPORT
int32_t moui_macos_coretext_register_font_data(moonbit_bytes_t payload) {
  (void)payload;
  return 0;
}

#endif
