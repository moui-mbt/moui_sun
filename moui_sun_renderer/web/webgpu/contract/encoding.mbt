///|
/// One indexed draw encoded by MoonBit and replayed verbatim by the JS
/// WebGPU platform adapter.
#derive(Eq, Debug)
pub(all) struct WebGpuDrawCall {
  first_index : Int32
  index_count : Int32
}

///|
#derive(Eq, Debug)
pub(all) struct WebGpuGeometryEncoding {
  width : Int32
  height : Int32
  background : WebGpuColor
  vertices : Bytes
  indices : Bytes
  draws : Array[WebGpuDrawCall]
  vertex_count : Int32
  index_count : Int32
  vertex_stride_bytes : Int32
  index_format_u32 : Bool
}

///|
/// Encoded single-quad texture image route. Vertices carry clip-space xy and
/// normalized texture uv; JS creates and uploads the texture verbatim.
#derive(Eq, Debug)
pub(all) struct WebGpuImageEncoding {
  width : Int32
  height : Int32
  background : WebGpuColor
  vertices : Bytes
  indices : Bytes
  texture_width : Int32
  texture_height : Int32
  texture_pixels : Bytes
  texture_upload_bytes : Bytes
  texture_upload_bytes_per_row : Int32
  texture_upload_rows : Int32
  draws : Array[WebGpuDrawCall]
  vertex_count : Int32
  index_count : Int32
  vertex_stride_bytes : Int32
  index_format_u32 : Bool
}

///|
fn push_f32le(out : Array[Byte], value : Double) -> Unit {
  let bits : UInt32 = Float::from_double(value)
    .reinterpret_as_int()
    .reinterpret_as_uint()
  out.push((bits & 0xFF).to_byte())
  out.push(((bits >> 8) & 0xFF).to_byte())
  out.push(((bits >> 16) & 0xFF).to_byte())
  out.push(((bits >> 24) & 0xFF).to_byte())
}

///|
fn push_u32le(out : Array[Byte], value : Int32) -> Unit {
  out.push((value & 0xFF).to_byte())
  out.push(((value >> 8) & 0xFF).to_byte())
  out.push(((value >> 16) & 0xFF).to_byte())
  out.push(((value >> 24) & 0xFF).to_byte())
}

///|
fn pixel_x_to_ndc(x : Int32, width : Int32) -> Double {
  x.to_double() / width.to_double() * 2.0 - 1.0
}

///|
fn pixel_y_to_ndc(y : Int32, height : Int32) -> Double {
  1.0 - y.to_double() / height.to_double() * 2.0
}

///|
fn push_color_color(out : Array[Byte], color : WebGpuColor) -> Unit {
  push_f32le(out, color.r.to_double() / 255.0)
  push_f32le(out, color.g.to_double() / 255.0)
  push_f32le(out, color.b.to_double() / 255.0)
  push_f32le(out, color.a.to_double() / 255.0)
}

///|
fn push_vertex(
  out : Array[Byte],
  clip_x : Double,
  clip_y : Double,
  color_a : WebGpuColor,
  color_b : WebGpuColor,
  gradient_x0 : Int32,
  gradient_y0 : Int32,
  gradient_dx : Int32,
  gradient_dy : Int32,
  gradient_length_sq : Int32,
  mode : Int32,
) -> Unit {
  push_f32le(out, clip_x)
  push_f32le(out, clip_y)
  push_color_color(out, color_a)
  push_color_color(out, color_b)
  push_f32le(out, gradient_x0.to_double())
  push_f32le(out, gradient_y0.to_double())
  push_f32le(out, gradient_dx.to_double())
  push_f32le(out, gradient_dy.to_double())
  push_f32le(out, gradient_length_sq.to_double())
  push_f32le(out, mode.to_double())
}

///|
fn push_quad(
  vertices : Array[Byte],
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
  scene_width : Int32,
  scene_height : Int32,
  color_a : WebGpuColor,
  color_b : WebGpuColor,
  gradient_x0 : Int32,
  gradient_y0 : Int32,
  gradient_dx : Int32,
  gradient_dy : Int32,
  gradient_length_sq : Int32,
  mode : Int32,
) -> Unit {
  push_vertex(
    vertices,
    pixel_x_to_ndc(x, scene_width),
    pixel_y_to_ndc(y, scene_height),
    color_a,
    color_b,
    gradient_x0,
    gradient_y0,
    gradient_dx,
    gradient_dy,
    gradient_length_sq,
    mode,
  )
  push_vertex(
    vertices,
    pixel_x_to_ndc(x + width, scene_width),
    pixel_y_to_ndc(y, scene_height),
    color_a,
    color_b,
    gradient_x0,
    gradient_y0,
    gradient_dx,
    gradient_dy,
    gradient_length_sq,
    mode,
  )
  push_vertex(
    vertices,
    pixel_x_to_ndc(x, scene_width),
    pixel_y_to_ndc(y + height, scene_height),
    color_a,
    color_b,
    gradient_x0,
    gradient_y0,
    gradient_dx,
    gradient_dy,
    gradient_length_sq,
    mode,
  )
  push_vertex(
    vertices,
    pixel_x_to_ndc(x + width, scene_width),
    pixel_y_to_ndc(y + height, scene_height),
    color_a,
    color_b,
    gradient_x0,
    gradient_y0,
    gradient_dx,
    gradient_dy,
    gradient_length_sq,
    mode,
  )
}

///|
fn push_image_vertex(
  out : Array[Byte],
  clip_x : Double,
  clip_y : Double,
  u : Double,
  v : Double,
) -> Unit {
  push_f32le(out, clip_x)
  push_f32le(out, clip_y)
  push_f32le(out, u)
  push_f32le(out, v)
}

///|
pub fn encode_webgpu_scene(
  scene : WebGpuScene,
) -> Result[WebGpuGeometryEncoding, WebGpuSceneError] {
  match validate_webgpu_scene(scene) {
    Ok(_) => ()
    Err(error) => return Err(error)
  }
  let vertices : Array[Byte] = []
  let indices : Array[Byte] = []
  let draws : Array[WebGpuDrawCall] = []
  let mut vertex_index = 0
  for command in scene.commands {
    match command {
      FillSolidRect(rect_command) => {
        let rect = rect_command.rect
        push_quad(
          vertices,
          rect.x,
          rect.y,
          rect.width,
          rect.height,
          scene.width,
          scene.height,
          rect_command.color,
          rect_command.color,
          0,
          0,
          0,
          0,
          0,
          0,
        )
      }
      FillLinearGradientRect(gradient_command) => {
        let rect = gradient_command.rect
        let dx = gradient_command.x1 - gradient_command.x0
        let dy = gradient_command.y1 - gradient_command.y0
        push_quad(
          vertices,
          rect.x,
          rect.y,
          rect.width,
          rect.height,
          scene.width,
          scene.height,
          gradient_command.start_color,
          gradient_command.end_color,
          gradient_command.x0,
          gradient_command.y0,
          dx,
          dy,
          dx * dx + dy * dy,
          1,
        )
      }
      DrawImage(_) => return Err(UnsupportedScene(ERROR_IMAGE_ENCODING_ROUTE))
      Unsupported(kind) => return Err(UnsupportedCommand(kind))
    }
    push_u32le(indices, vertex_index + 0)
    push_u32le(indices, vertex_index + 1)
    push_u32le(indices, vertex_index + 2)
    push_u32le(indices, vertex_index + 2)
    push_u32le(indices, vertex_index + 1)
    push_u32le(indices, vertex_index + 3)
    draws.push({
      first_index: vertex_index / 4 * webgpu_indices_per_rect,
      index_count: webgpu_indices_per_rect,
    })
    vertex_index = vertex_index + 4
  }
  Ok({
    width: scene.width,
    height: scene.height,
    background: scene.background,
    vertices: Bytes::from_array(vertices),
    indices: Bytes::from_array(indices),
    draws,
    vertex_count: vertex_index,
    index_count: draws.length() * webgpu_indices_per_rect,
    vertex_stride_bytes: webgpu_vertex_stride_bytes,
    index_format_u32: true,
  })
}

///|
pub fn encode_webgpu_image_scene(
  scene : WebGpuScene,
) -> Result[WebGpuImageEncoding, WebGpuSceneError] {
  match validate_webgpu_scene(scene) {
    Ok(_) => ()
    Err(error) => return Err(error)
  }
  let image_command = match scene.commands {
    [DrawImage(image_command)] => image_command
    _ => return Err(UnsupportedScene(ERROR_IMAGE_SCENE_COMPOSITION))
  }
  let rect = image_command.rect
  let vertices : Array[Byte] = []
  push_image_vertex(
    vertices,
    pixel_x_to_ndc(rect.x, scene.width),
    pixel_y_to_ndc(rect.y, scene.height),
    0.0,
    0.0,
  )
  push_image_vertex(
    vertices,
    pixel_x_to_ndc(rect.x + rect.width, scene.width),
    pixel_y_to_ndc(rect.y, scene.height),
    1.0,
    0.0,
  )
  push_image_vertex(
    vertices,
    pixel_x_to_ndc(rect.x, scene.width),
    pixel_y_to_ndc(rect.y + rect.height, scene.height),
    0.0,
    1.0,
  )
  push_image_vertex(
    vertices,
    pixel_x_to_ndc(rect.x + rect.width, scene.width),
    pixel_y_to_ndc(rect.y + rect.height, scene.height),
    1.0,
    1.0,
  )
  let indices : Array[Byte] = []
  push_u32le(indices, 0)
  push_u32le(indices, 1)
  push_u32le(indices, 2)
  push_u32le(indices, 2)
  push_u32le(indices, 1)
  push_u32le(indices, 3)
  let upload_bytes : Array[Byte] = []
  let texture = image_command.texture
  for row in 0..<texture.height {
    let row_offset = row * texture.width * 4
    for byte_index in 0..<(texture.width * 4) {
      upload_bytes.push(texture.pixels[row_offset + byte_index])
    }
    for _ in 0..<(webgpu_image_texture_upload_bytes_per_row - texture.width * 4) {
      upload_bytes.push(0)
    }
  }
  Ok({
    width: scene.width,
    height: scene.height,
    background: scene.background,
    vertices: Bytes::from_array(vertices),
    indices: Bytes::from_array(indices),
    texture_width: texture.width,
    texture_height: texture.height,
    texture_pixels: texture.pixels,
    texture_upload_bytes: Bytes::from_array(upload_bytes),
    texture_upload_bytes_per_row: webgpu_image_texture_upload_bytes_per_row,
    texture_upload_rows: webgpu_image_texture_upload_rows,
    draws: [{ first_index: 0, index_count: webgpu_indices_per_rect, }],
    vertex_count: webgpu_image_vertex_count,
    index_count: webgpu_image_index_count,
    vertex_stride_bytes: webgpu_image_vertex_stride_bytes,
    index_format_u32: true,
  })
}
