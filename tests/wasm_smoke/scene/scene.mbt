///|
/// Deterministic CPU scene shared by the native reference and the wasm-gc
/// canvas smoke. Keeping one draw function is what makes the checksum
/// comparison meaningful: both targets execute identical raster code.
pub let smoke_scene_width : Int32 = 96

///|
pub let smoke_scene_height : Int32 = 64

///|
/// Filled in from the native reference executable and then asserted by
/// `tests/wasm_smoke_reference`. The wasm smoke must match this value.
pub let smoke_native_baseline : UInt64 = 2412021406753178770UL

///|
pub fn smoke_layout_config() -> @text.LayoutConfig {
  @text.LayoutConfig::new(
    max_width=smoke_scene_width.to_double(),
    font_size=14.0,
    line_height=18.0,
  )
}

///|
/// Draw a rect, a rounded rect, a linear gradient, a decoded RGBA image, and
/// text from a bundled/generated memory font.
pub fn draw_smoke_scene(
  renderer : @renderer.Renderer,
  face : @text.FontFace,
  image_data : Bytes,
) -> Result[Unit, @graphics.PixmapDecodeError] {
  let canvas = renderer.get_canvas()
  canvas.clear(@graphics.Color::new(r=248, g=250, b=252))
  canvas.fill_rect(
    4.0,
    4.0,
    40.0,
    20.0,
    @graphics.Paint::new().set_color(@graphics.Color::new(r=24, g=84, b=214)),
  )
  canvas.fill_rounded_rect(
    52.0,
    4.0,
    40.0,
    20.0,
    7.0,
    @graphics.Paint::new().set_color(@graphics.Color::new(r=210, g=54, b=72)),
  )
  let gradient = @graphics.PaintShader::linear_gradient(
    x0=4.0,
    y0=28.0,
    x1=92.0,
    y1=46.0,
    start_color=@graphics.Color::new(r=250, g=190, b=48),
    end_color=@graphics.Color::new(r=126, g=38, b=176),
  )
  canvas.fill_rect(
    4.0,
    28.0,
    88.0,
    18.0,
    @graphics.Paint::new().set_shader(gradient),
  )
  let image_cache = @graphics.PixmapCache::new()
  let image_result = renderer.draw_rgba_bytes_cached(
    image_data,
    6,
    6,
    82,
    33,
    image_cache,
    "smoke-image",
    @graphics.Paint::new(),
  )
  match image_result {
    Ok(_) => ()
    Err(error) => return Err(error)
  }
  renderer.draw_text_face(
    face,
    "AB",
    8.0,
    50.0,
    smoke_layout_config(),
    @graphics.Paint::new().set_color(@graphics.Color::black()),
  )
  Ok(())
}

///|
/// FNV-1a 64 over tightly packed RGBA rows, matching the golden harness hash
/// semantics so a native and wasm result can be compared directly.
pub fn smoke_frame_hash(
  width~ : Int32,
  height~ : Int32,
  row_bytes~ : Int32,
  pixels~ : Bytes,
) -> UInt64 {
  let mut hash : UInt64 = 14695981039346656037UL
  let mut offset = 0
  let stride = row_bytes - width * 4
  for _row in 0..<height {
    for _column in 0..<(width * 4) {
      hash = (hash ^ pixels[offset].to_uint64()) * 1099511628211UL
      offset = offset + 1
    }
    offset = offset + stride
  }
  hash
}

///|
pub fn smoke_canvas_checksum(canvas : @graphics.Canvas) -> UInt64 {
  let pixmap = canvas.get_pixmap()
  smoke_frame_hash(
    width=pixmap.get_width(),
    height=pixmap.get_height(),
    row_bytes=pixmap.get_width() * 4,
    pixels=pixmap.to_rgba_bytes(),
  )
}

///|
/// Checkerboard RGBA asset used to exercise browser asset reads and image
/// decode without a third-party image library.
pub fn smoke_image_bytes() -> Bytes {
  let out : Array[Byte] = []
  let colors : Array[Byte] = [
    240, 220, 40, 255, 40, 120, 230, 255, 180, 40, 180, 255,
  ]
  for y in 0..<6 {
    for x in 0..<6 {
      let base = if (x + y) % 2 == 0 { 0 } else { 4 }
      out.push(colors[base])
      out.push(colors[base + 1])
      out.push(colors[base + 2])
      out.push(colors[base + 3])
    }
  }
  Bytes::from_array(out)
}

///|
/// FNV-1a 64 over the raw asset bytes, reported by the browser smoke so the
/// bridge transfer is checked independently of the rendered scene.
pub fn smoke_asset_hash(data : Bytes) -> UInt64 {
  let mut hash : UInt64 = 14695981039346656037UL
  for i in 0..<data.length() {
    hash = (hash ^ data[i].to_uint64()) * 1099511628211UL
  }
  hash
}
