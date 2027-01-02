///|
/// Scalar-only bridge to the checked-in `sun_webgpu` JavaScript platform
/// module. No wasm-gc string or byte reference crosses this boundary.

///|
extern "wasm" fn webgpu_platform_status() -> Int32 = "sun_webgpu" "status"

///|
extern "wasm" fn webgpu_begin_scene(
  width : Int32,
  height : Int32,
  bg_r : Int32,
  bg_g : Int32,
  bg_b : Int32,
  bg_a : Int32,
  vertex_count : Int32,
  index_count : Int32,
  vertex_stride_bytes : Int32,
  index_format_u32 : Int32,
  draw_count : Int32,
) -> Int32 = "sun_webgpu" "begin_scene"

///|
extern "wasm" fn webgpu_write_vertex_word(
  word_index : Int32,
  word : Int32,
) -> Int32 = "sun_webgpu" "write_vertex_word"

///|
extern "wasm" fn webgpu_write_index_word(
  word_index : Int32,
  word : Int32,
) -> Int32 = "sun_webgpu" "write_index_word"

///|
extern "wasm" fn webgpu_set_draw(
  draw_index : Int32,
  first_index : Int32,
  index_count : Int32,
) -> Int32 = "sun_webgpu" "set_draw"

///|
extern "wasm" fn webgpu_submit_scene() -> Int32 = "sun_webgpu" "submit_scene"

///|
extern "wasm" fn webgpu_present_readback() -> Int32 = "sun_webgpu" "present_readback"

///|
extern "wasm" fn webgpu_cleanup() -> Int32 = "sun_webgpu" "cleanup"

///|
extern "wasm" fn webgpu_image_begin_scene(
  width : Int32,
  height : Int32,
  bg_r : Int32,
  bg_g : Int32,
  bg_b : Int32,
  bg_a : Int32,
  vertex_count : Int32,
  index_count : Int32,
  vertex_stride_bytes : Int32,
  index_format_u32 : Int32,
  draw_count : Int32,
  texture_width : Int32,
  texture_height : Int32,
  texture_byte_count : Int32,
  texture_upload_byte_count : Int32,
  texture_upload_bytes_per_row : Int32,
  texture_upload_rows : Int32,
) -> Int32 = "sun_webgpu" "image_begin_scene"

///|
extern "wasm" fn webgpu_image_write_vertex_word(
  word_index : Int32,
  word : Int32,
) -> Int32 = "sun_webgpu" "image_write_vertex_word"

///|
extern "wasm" fn webgpu_image_write_index_word(
  word_index : Int32,
  word : Int32,
) -> Int32 = "sun_webgpu" "image_write_index_word"

///|
extern "wasm" fn webgpu_image_write_texture_word(
  word_index : Int32,
  word : Int32,
) -> Int32 = "sun_webgpu" "image_write_texture_word"

///|
extern "wasm" fn webgpu_image_set_draw(
  draw_index : Int32,
  first_index : Int32,
  index_count : Int32,
) -> Int32 = "sun_webgpu" "image_set_draw"

///|
extern "wasm" fn webgpu_image_submit_scene() -> Int32 = "sun_webgpu" "image_submit_scene"

///|
extern "wasm" fn webgpu_image_present_readback() -> Int32 = "sun_webgpu" "image_present_readback"

///|
extern "wasm" fn webgpu_image_cleanup() -> Int32 = "sun_webgpu" "image_cleanup"
