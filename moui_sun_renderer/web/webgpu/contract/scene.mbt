///|
/// Small public contract for the first Sun-owned WebGPU geometry slice.
pub let webgpu_geometry_width : Int32 = 64

///|
pub let webgpu_geometry_height : Int32 = 48

///|
pub let webgpu_geometry_pixel_count : Int32 = webgpu_geometry_width *
  webgpu_geometry_height

///|
pub let webgpu_geometry_rgba_byte_count : Int32 = webgpu_geometry_pixel_count *
  4

///|
pub let webgpu_geometry_row_bytes : Int32 = webgpu_geometry_width * 4

///|
pub let webgpu_max_scene_width : Int32 = 256

///|
pub let webgpu_max_scene_height : Int32 = 256

///|
pub let webgpu_max_scene_commands : Int32 = 16

///|
pub let webgpu_vertex_stride_bytes : Int32 = 64

///|
pub let webgpu_vertex_attribute_offsets : FixedArray[Int32] = [0, 8, 24, 40, 56]

///|
pub let webgpu_vertex_words_per_vertex : Int32 = webgpu_vertex_stride_bytes / 4

///|
pub let webgpu_indices_per_rect : Int32 = 6

///|
pub let webgpu_max_vertices : Int32 = webgpu_max_scene_commands * 4

///|
pub let webgpu_max_indices : Int32 = webgpu_max_scene_commands *
  webgpu_indices_per_rect

///|
pub let webgpu_image_texture_width : Int32 = 16

///|
pub let webgpu_image_texture_height : Int32 = 16

///|
pub let webgpu_image_texture_byte_count : Int32 = webgpu_image_texture_width *
  webgpu_image_texture_height *
  4

///|
pub let webgpu_image_texture_upload_bytes_per_row : Int32 = 256

///|
pub let webgpu_image_texture_upload_rows : Int32 = webgpu_image_texture_height

///|
pub let webgpu_image_texture_upload_byte_count : Int32 = webgpu_image_texture_upload_bytes_per_row *
  webgpu_image_texture_upload_rows

///|
pub let webgpu_image_vertex_stride_bytes : Int32 = 16

///|
pub let webgpu_image_vertex_count : Int32 = 4

///|
pub let webgpu_image_index_count : Int32 = webgpu_indices_per_rect

///|
pub let webgpu_image_draw_count : Int32 = 1

///|
pub const UNSUPPORTED_ROUNDED_RECT : Int32 = 1

///|
pub const UNSUPPORTED_PATH : Int32 = 2

///|
pub const UNSUPPORTED_TEXT : Int32 = 3

///|
pub const UNSUPPORTED_IMAGE : Int32 = 4

///|
pub const UNSUPPORTED_TRANSFORM : Int32 = 5

///|
pub const UNSUPPORTED_LAYER : Int32 = 6

///|
pub const UNSUPPORTED_FILTER : Int32 = 7

///|
pub const UNSUPPORTED_CLIP : Int32 = 8

///|
pub const UNSUPPORTED_STROKE : Int32 = 9

///|
/// A validated opaque RGBA8 colour in the scalar public contract.
#derive(Eq, Debug)
pub(all) struct WebGpuColor {
  r : Int32
  g : Int32
  b : Int32
  a : Int32
}

///|
pub fn WebGpuColor::new_opaque(r : Int32, g : Int32, b : Int32) -> WebGpuColor {
  { r, g, b, a: 255, }
}

///|
pub fn WebGpuColor::is_valid(self : WebGpuColor) -> Bool {
  self.r >= 0 &&
  self.r <= 255 &&
  self.g >= 0 &&
  self.g <= 255 &&
  self.b >= 0 &&
  self.b <= 255 &&
  self.a == 255
}

///|
#derive(Eq, Debug)
pub(all) struct WebGpuRect {
  x : Int32
  y : Int32
  width : Int32
  height : Int32
}

///|
#derive(Eq, Debug)
pub(all) struct WebGpuSolidRectCommand {
  rect : WebGpuRect
  color : WebGpuColor
}

///|
#derive(Eq, Debug)
pub(all) struct WebGpuLinearGradientRectCommand {
  rect : WebGpuRect
  x0 : Int32
  y0 : Int32
  x1 : Int32
  y1 : Int32
  start_color : WebGpuColor
  end_color : WebGpuColor
}

///|
#derive(Eq, Debug)
pub(all) struct WebGpuImageTexture {
  width : Int32
  height : Int32
  pixels : Bytes
}

///|
#derive(Eq, Debug)
pub(all) struct WebGpuImageDrawCommand {
  rect : WebGpuRect
  texture : WebGpuImageTexture
}

///|
#derive(Eq, Debug)
pub(all) enum WebGpuSceneCommand {
  FillSolidRect(WebGpuSolidRectCommand)
  FillLinearGradientRect(WebGpuLinearGradientRectCommand)
  DrawImage(WebGpuImageDrawCommand)
  Unsupported(Int32)
}

///|
#derive(Eq, Debug)
pub(all) struct WebGpuScene {
  width : Int32
  height : Int32
  background : WebGpuColor
  commands : Array[WebGpuSceneCommand]
}

///|
pub let webgpu_fixture_background : WebGpuColor = {
  r: 248,
  g: 250,
  b: 252,
  a: 255,
}

///|
pub let webgpu_fixture_solid_color : WebGpuColor = {
  r: 24,
  g: 84,
  b: 214,
  a: 255,
}

///|
pub let webgpu_fixture_gradient_start : WebGpuColor = {
  r: 250,
  g: 190,
  b: 48,
  a: 255,
}

///|
pub let webgpu_fixture_gradient_end : WebGpuColor = {
  r: 126,
  g: 38,
  b: 176,
  a: 255,
}

///|
/// Deterministic opaque 16x16 RGBA8 texture fixture. Texel (tx, ty) uses
/// r = 8 + tx * 16, g = 8 + ty * 16, b = 32 + (tx * 7 + ty * 11) % 192, a = 255.
pub fn webgpu_image_fixture_texture() -> WebGpuImageTexture {
  let pixels : Array[Byte] = []
  for ty in 0..<webgpu_image_texture_height {
    for tx in 0..<webgpu_image_texture_width {
      pixels.push((8 + tx * 16).to_byte())
      pixels.push((8 + ty * 16).to_byte())
      pixels.push((32 + (tx * 7 + ty * 11) % 192).to_byte())
      pixels.push(255)
    }
  }
  {
    width: webgpu_image_texture_width,
    height: webgpu_image_texture_height,
    pixels: Bytes::from_array(pixels),
  }
}

///|
/// Deterministic image-draw fixture: one axis-aligned 16x16 textured quad at
/// (16, 12) over the same fixed 64x48 background.
pub fn webgpu_image_draw_fixture_scene() -> WebGpuScene {
  {
    width: webgpu_geometry_width,
    height: webgpu_geometry_height,
    background: webgpu_fixture_background,
    commands: [
      DrawImage({
        rect: { x: 16, y: 12, width: 16, height: 16, },
        texture: webgpu_image_fixture_texture(),
      }),
    ],
  }
}

///|
/// Deterministic first-slice fixture: opaque rect plus a horizontal two-stop
/// linear-gradient rect over a fixed opaque background.
pub fn webgpu_geometry_fixture_scene() -> WebGpuScene {
  {
    width: webgpu_geometry_width,
    height: webgpu_geometry_height,
    background: webgpu_fixture_background,
    commands: [
      FillSolidRect({
        rect: { x: 4, y: 4, width: 20, height: 14, },
        color: webgpu_fixture_solid_color,
      }),
      FillLinearGradientRect({
        rect: { x: 24, y: 18, width: 32, height: 24, },
        x0: 24,
        y0: 18,
        x1: 56,
        y1: 18,
        start_color: webgpu_fixture_gradient_start,
        end_color: webgpu_fixture_gradient_end,
      }),
    ],
  }
}

///|
#derive(Eq, Debug)
pub(all) enum WebGpuSceneError {
  UnsupportedCommand(Int32)
  UnsupportedScene(Int32)
}

///|
pub const ERROR_COMMAND_LIMIT : Int32 = 10

///|
pub const ERROR_DIMENSIONS : Int32 = 11

///|
pub const ERROR_ROW_ALIGNMENT : Int32 = 12

///|
pub const ERROR_COLOR_ALPHA : Int32 = 13

///|
pub const ERROR_RECT_BOUNDS : Int32 = 14

///|
pub const ERROR_GRADIENT_GEOMETRY : Int32 = 15

///|
pub const ERROR_TEXTURE_DIMENSIONS : Int32 = 16

///|
pub const ERROR_TEXTURE_BYTES : Int32 = 17

///|
pub const ERROR_TEXTURE_ALPHA : Int32 = 18

///|
pub const ERROR_IMAGE_SCENE_COMPOSITION : Int32 = 19

///|
pub const ERROR_IMAGE_ENCODING_ROUTE : Int32 = 20

///|
fn validate_color(color : WebGpuColor) -> Result[Unit, WebGpuSceneError] {
  if color.r < 0 ||
    color.r > 255 ||
    color.g < 0 ||
    color.g > 255 ||
    color.b < 0 ||
    color.b > 255 {
    return Err(UnsupportedScene(ERROR_COLOR_ALPHA))
  }
  if color.a != 255 {
    return Err(UnsupportedScene(ERROR_COLOR_ALPHA))
  }
  Ok(())
}

///|
fn validate_rect(
  rect : WebGpuRect,
  width : Int32,
  height : Int32,
) -> Result[Unit, WebGpuSceneError] {
  if rect.width <= 0 || rect.height <= 0 {
    return Err(UnsupportedScene(ERROR_RECT_BOUNDS))
  }
  if rect.x < 0 ||
    rect.y < 0 ||
    rect.x + rect.width > width ||
    rect.y + rect.height > height {
    return Err(UnsupportedScene(ERROR_RECT_BOUNDS))
  }
  Ok(())
}

///|
pub fn validate_webgpu_scene(
  scene : WebGpuScene,
) -> Result[Unit, WebGpuSceneError] {
  if scene.width <= 0 ||
    scene.height <= 0 ||
    scene.width > webgpu_max_scene_width ||
    scene.height > webgpu_max_scene_height {
    return Err(UnsupportedScene(ERROR_DIMENSIONS))
  }
  if scene.width % 64 != 0 {
    return Err(UnsupportedScene(ERROR_ROW_ALIGNMENT))
  }
  match validate_color(scene.background) {
    Ok(_) => ()
    Err(error) => return Err(error)
  }
  if scene.commands.length() > webgpu_max_scene_commands {
    return Err(UnsupportedScene(ERROR_COMMAND_LIMIT))
  }
  let mut image_command_count = 0
  let mut geometry_command_count = 0
  for command in scene.commands {
    match command {
      FillSolidRect(rect_command) => {
        geometry_command_count = geometry_command_count + 1
        match validate_rect(rect_command.rect, scene.width, scene.height) {
          Ok(_) => ()
          Err(error) => return Err(error)
        }
        match validate_color(rect_command.color) {
          Ok(_) => ()
          Err(error) => return Err(error)
        }
      }
      FillLinearGradientRect(gradient_command) => {
        geometry_command_count = geometry_command_count + 1
        match validate_rect(gradient_command.rect, scene.width, scene.height) {
          Ok(_) => ()
          Err(error) => return Err(error)
        }
        match validate_color(gradient_command.start_color) {
          Ok(_) => ()
          Err(error) => return Err(error)
        }
        match validate_color(gradient_command.end_color) {
          Ok(_) => ()
          Err(error) => return Err(error)
        }
        let dx = gradient_command.x1 - gradient_command.x0
        let dy = gradient_command.y1 - gradient_command.y0
        if dx * dx + dy * dy <= 0 {
          return Err(UnsupportedScene(ERROR_GRADIENT_GEOMETRY))
        }
        if gradient_command.x0 < 0 ||
          gradient_command.y0 < 0 ||
          gradient_command.x1 < 0 ||
          gradient_command.y1 < 0 ||
          gradient_command.x0 > scene.width ||
          gradient_command.x1 > scene.width ||
          gradient_command.y0 > scene.height ||
          gradient_command.y1 > scene.height {
          return Err(UnsupportedScene(ERROR_GRADIENT_GEOMETRY))
        }
      }
      DrawImage(image_command) => {
        image_command_count = image_command_count + 1
        match validate_rect(image_command.rect, scene.width, scene.height) {
          Ok(_) => ()
          Err(error) => return Err(error)
        }
        let texture = image_command.texture
        if texture.width != webgpu_image_texture_width ||
          texture.height != webgpu_image_texture_height {
          return Err(UnsupportedScene(ERROR_TEXTURE_DIMENSIONS))
        }
        if texture.pixels.length() != webgpu_image_texture_byte_count {
          return Err(UnsupportedScene(ERROR_TEXTURE_BYTES))
        }
        for pixel in 0..<(texture.width * texture.height) {
          let offset = pixel * 4
          if texture.pixels[offset + 3].to_int() != 255 {
            return Err(UnsupportedScene(ERROR_TEXTURE_ALPHA))
          }
        }
      }
      Unsupported(kind) => return Err(UnsupportedCommand(kind))
    }
  }
  if image_command_count > 0 &&
    (
      image_command_count != webgpu_image_draw_count ||
      geometry_command_count > 0
    ) {
    return Err(UnsupportedScene(ERROR_IMAGE_SCENE_COMPOSITION))
  }
  Ok(())
}

///|
pub fn webgpu_scene_has_image_draw(scene : WebGpuScene) -> Bool {
  for command in scene.commands {
    match command {
      DrawImage(_) => return true
      _ => ()
    }
  }
  false
}

///|
/// A scene either enters the Sun-owned GPU geometry route or fails closed to
/// the existing Canvas2D host surface.
#derive(Eq, Debug)
pub(all) enum WebGpuSceneDecision {
  UseWebGpuGeometry
  FallbackCanvas2d(Int32)
}

///|
pub fn decide_webgpu_scene_route(scene : WebGpuScene) -> WebGpuSceneDecision {
  match validate_webgpu_scene(scene) {
    Ok(_) => UseWebGpuGeometry
    Err(UnsupportedCommand(kind)) => FallbackCanvas2d(100 + kind)
    Err(UnsupportedScene(code)) => FallbackCanvas2d(code)
  }
}
