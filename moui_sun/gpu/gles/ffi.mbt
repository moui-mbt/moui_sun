// Raw GLES/EGL ABI exports for the Sun GPU engine.
//
// These declarations expose only primitive handles and wire-buffer bytes. The
// adapter package `moui_sun_renderer/gles` owns DrawCommand gates, geometry
// lowering, capability/provider glue, and public error types; it calls these
// functions after its single lowering pass.

///|

///|
#borrow(out)
pub extern "C" fn gles_probe_raw(out : Bytes, out_bytes : Int32) -> Int32 = "moui_gles_probe"

///|
pub extern "C" fn gles_context_create_raw() -> UInt64 = "moui_gles_context_create"

///|
#borrow(out)
pub extern "C" fn gles_context_info_raw(
  context : UInt64,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_gles_context_info"

///|
#borrow(vertices, items, shapes, layers, texture, output)
pub extern "C" fn gles_draw_proof_raw(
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
  texture : Bytes,
  texture_bytes : Int32,
  texture_width : Int32,
  texture_height : Int32,
  output : Bytes,
  output_bytes : Int32,
) -> Int32 = "moui_gles_draw_proof"

///|
#borrow(vertices, items, shapes, layers, texture0, texture1, output)
pub extern "C" fn gles_draw_proof_two_raw(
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
  texture0 : Bytes,
  texture0_bytes : Int32,
  texture0_width : Int32,
  texture0_height : Int32,
  texture1 : Bytes,
  texture1_bytes : Int32,
  texture1_width : Int32,
  texture1_height : Int32,
  output : Bytes,
  output_bytes : Int32,
) -> Int32 = "moui_gles_draw_proof_two"

///|
pub extern "C" fn gles_context_release_raw(context : UInt64) -> Unit = "moui_gles_context_release"

///|
#borrow(out_status, out_diag)
pub extern "C" fn gles_x11_window_create_raw(
  width : Int32,
  height : Int32,
  out_status : Bytes,
  out_diag : Bytes,
  out_diag_bytes : Int32,
) -> UInt64 = "moui_gles_x11_window_create"

///|
pub extern "C" fn gles_x11_window_display_raw(handle : UInt64) -> UInt64 = "moui_gles_x11_window_display"

///|
pub extern "C" fn gles_x11_window_id_raw(handle : UInt64) -> UInt64 = "moui_gles_x11_window_id"

///|
#borrow(out_status, out_diag)
pub extern "C" fn gles_x11_window_resize_raw(
  handle : UInt64,
  width : Int32,
  height : Int32,
  out_status : Bytes,
  out_diag : Bytes,
  out_diag_bytes : Int32,
) -> Int32 = "moui_gles_x11_window_resize"

///|
pub extern "C" fn gles_x11_window_dispose_raw(handle : UInt64) -> Unit = "moui_gles_x11_window_dispose"

///|
#borrow(out_status, out_diag)
pub extern "C" fn gles_presentation_create_raw(
  display_handle : UInt64,
  window_handle : UInt64,
  width : Int32,
  height : Int32,
  out_status : Bytes,
  out_diag : Bytes,
  out_diag_bytes : Int32,
) -> UInt64 = "moui_gles_presentation_create"

///|
#borrow(out)
pub extern "C" fn gles_presentation_info_raw(
  handle : UInt64,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_gles_presentation_info"

///|
#borrow(out_status, out_diag)
pub extern "C" fn gles_presentation_acquire_raw(
  handle : UInt64,
  out_status : Bytes,
  out_diag : Bytes,
  out_diag_bytes : Int32,
) -> Int32 = "moui_gles_presentation_acquire"

///|
#borrow(vertices, items, shapes, out_status, out_diag)
pub extern "C" fn gles_presentation_render_raw(
  handle : UInt64,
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
  out_status : Bytes,
  out_diag : Bytes,
  out_diag_bytes : Int32,
) -> Int32 = "moui_gles_presentation_render"

///|
#borrow(output, out_status, out_diag)
pub extern "C" fn gles_presentation_readback_raw(
  handle : UInt64,
  output : Bytes,
  output_bytes : Int32,
  out_status : Bytes,
  out_diag : Bytes,
  out_diag_bytes : Int32,
) -> Int32 = "moui_gles_presentation_readback"

///|
#borrow(out_status, out_diag)
pub extern "C" fn gles_presentation_present_raw(
  handle : UInt64,
  out_status : Bytes,
  out_diag : Bytes,
  out_diag_bytes : Int32,
) -> Int32 = "moui_gles_presentation_present"

///|
#borrow(out_status, out_diag)
pub extern "C" fn gles_presentation_resize_raw(
  handle : UInt64,
  width : Int32,
  height : Int32,
  out_status : Bytes,
  out_diag : Bytes,
  out_diag_bytes : Int32,
) -> Int32 = "moui_gles_presentation_resize"

///|
pub extern "C" fn gles_presentation_dispose_raw(handle : UInt64) -> Unit = "moui_gles_presentation_dispose"
