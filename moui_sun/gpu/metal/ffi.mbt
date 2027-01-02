// Raw ABI exports for the Sun GPU engine package.
//
// Accepts primitive handles and wire-buffer bytes; no MoUI types.

///|

///|
pub extern "C" fn metal_context_create() -> UInt64 = "moui_metal_context_create"

///|
pub extern "C" fn metal_context_prepare(
  context : UInt64,
  layer : UInt64,
) -> Int32 = "moui_metal_context_prepare"

///|
#borrow(vertices, items, shapes, layers)
pub extern "C" fn metal_draw_frame(
  context : UInt64,
  layer : UInt64,
  red : Double,
  green : Double,
  blue : Double,
  alpha : Double,
  vertices : Bytes,
  vertex_bytes : Int32,
  items : Bytes,
  item_bytes : Int32,
  shapes : Bytes,
  shape_bytes : Int32,
  layers : Bytes,
  layer_bytes : Int32,
) -> Int32 = "moui_metal_draw_frame"

///|
#borrow(vertices, items, shapes, layers, output)
pub extern "C" fn metal_draw_proof(
  context : UInt64,
  width : Int32,
  height : Int32,
  red : Double,
  green : Double,
  blue : Double,
  alpha : Double,
  vertices : Bytes,
  vertex_bytes : Int32,
  items : Bytes,
  item_bytes : Int32,
  shapes : Bytes,
  shape_bytes : Int32,
  layers : Bytes,
  layer_bytes : Int32,
  output : Bytes,
  output_bytes : Int32,
) -> Int32 = "moui_metal_draw_proof"

///|
#borrow(vertices, items, shapes, layers, trace)
pub extern "C" fn metal_timing_draw(
  context : UInt64,
  width : Int32,
  height : Int32,
  red : Double,
  green : Double,
  blue : Double,
  alpha : Double,
  vertices : Bytes,
  vertex_bytes : Int32,
  items : Bytes,
  item_bytes : Int32,
  shapes : Bytes,
  shape_bytes : Int32,
  layers : Bytes,
  layer_bytes : Int32,
  trace : Bytes,
  trace_bytes : Int32,
) -> Int32 = "moui_metal_timing_draw"

///|
#borrow(out)
pub extern "C" fn metal_device_identity(
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_metal_device_identity"

///|
pub extern "C" fn metal_context_release(context : UInt64) -> Unit = "moui_metal_context_release"

///|
#borrow(pixels)
pub extern "C" fn metal_texture_write(
  context : UInt64,
  page : Int32,
  pixels : Bytes,
  pixel_bytes : Int32,
) -> Int32 = "moui_metal_texture_write"

///|
#borrow(bytes, out_pixels, out_size)
pub extern "C" fn metal_image_decode(
  bytes : Bytes,
  byte_len : Int32,
  out_pixels : Bytes,
  out_capacity : Int32,
  out_size : Bytes,
) -> Int32 = "moui_metal_image_decode"

///|
#borrow(pixels)
pub extern "C" fn metal_image_write_rgba(
  context : UInt64,
  key : Int32,
  width : Int32,
  height : Int32,
  row_bytes : Int32,
  pixels : Bytes,
  pixel_bytes : Int32,
) -> Int32 = "moui_metal_image_write_rgba"

///|
pub extern "C" fn metal_image_release(context : UInt64, key : Int32) -> Int32 = "moui_metal_image_release"

///|
#borrow(utf32, font_spec)
pub extern "C" fn macos_coretext_measure_utf32(
  utf32 : Bytes,
  font_spec : Bytes,
) -> Bytes = "moui_macos_coretext_measure_utf32"

///|
#borrow(utf32, font_spec)
pub extern "C" fn macos_coretext_layout_glyphs_utf32(
  utf32 : Bytes,
  font_spec : Bytes,
) -> Bytes = "moui_macos_coretext_layout_glyphs_utf32"

///|
#borrow(font_name)
pub extern "C" fn macos_coretext_raster_glyph(
  glyph_id : Int32,
  codepoint : Int32,
  font_name : Bytes,
  size : Double,
  weight : Int32,
  style : Int32,
  scale_factor : Double,
) -> Bytes = "moui_macos_coretext_raster_glyph"

///|
#borrow(payload)
pub extern "C" fn macos_coretext_register_font_data(payload : Bytes) -> Int32 = "moui_macos_coretext_register_font_data"
