///|
#derive(Eq, Debug)
pub(all) struct WebGpuCpuReference {
  width : Int32
  height : Int32
  row_bytes : Int32
  pixels : Bytes
  checksum : UInt64
  non_clear_pixel_count : Int32
  image_pixel_count : Int32
  texture_width : Int32
  texture_height : Int32
  texture_byte_count : Int32
  probes : Array[WebGpuProbe]
}

///|
#derive(Eq, Debug)
pub(all) struct WebGpuProbePoint {
  label : String
  x : Int32
  y : Int32
  kind : Int32
}

///|
pub const PROBE_KIND_BACKGROUND : Int32 = 0

///|
pub const PROBE_KIND_OPAQUE_RECT : Int32 = 1

///|
pub const PROBE_KIND_GRADIENT_RECT : Int32 = 2

///|
pub const PROBE_KIND_IMAGE_DRAW : Int32 = 3

///|
#derive(Eq, Debug)
pub(all) struct WebGpuProbe {
  label : String
  x : Int32
  y : Int32
  kind : Int32
  r : Int32
  g : Int32
  b : Int32
  a : Int32
}

///|
pub fn webgpu_probe_points() -> Array[WebGpuProbePoint] {
  [
    { label: "background-top-left", x: 0, y: 0, kind: PROBE_KIND_BACKGROUND, },
    {
      label: "background-bottom-right",
      x: 63,
      y: 47,
      kind: PROBE_KIND_BACKGROUND,
    },
    { label: "opaque-rect-corner", x: 4, y: 4, kind: PROBE_KIND_OPAQUE_RECT, },
    { label: "opaque-rect-center", x: 14, y: 11, kind: PROBE_KIND_OPAQUE_RECT, },
    { label: "gradient-start", x: 24, y: 18, kind: PROBE_KIND_GRADIENT_RECT, },
    { label: "gradient-center", x: 40, y: 30, kind: PROBE_KIND_GRADIENT_RECT, },
    {
      label: "gradient-right-edge",
      x: 55,
      y: 30,
      kind: PROBE_KIND_GRADIENT_RECT,
    },
  ]
}

///|
pub fn webgpu_image_probe_points() -> Array[WebGpuProbePoint] {
  [
    { label: "background-top-left", x: 0, y: 0, kind: PROBE_KIND_BACKGROUND, },
    {
      label: "background-left-of-image",
      x: 15,
      y: 12,
      kind: PROBE_KIND_BACKGROUND,
    },
    {
      label: "background-below-image",
      x: 24,
      y: 28,
      kind: PROBE_KIND_BACKGROUND,
    },
    { label: "image-top-left", x: 16, y: 12, kind: PROBE_KIND_IMAGE_DRAW, },
    {
      label: "image-top-right-edge",
      x: 31,
      y: 12,
      kind: PROBE_KIND_IMAGE_DRAW,
    },
    {
      label: "image-bottom-left-edge",
      x: 16,
      y: 27,
      kind: PROBE_KIND_IMAGE_DRAW,
    },
    { label: "image-bottom-right", x: 31, y: 27, kind: PROBE_KIND_IMAGE_DRAW, },
    { label: "image-center", x: 23, y: 19, kind: PROBE_KIND_IMAGE_DRAW, },
    { label: "image-interior", x: 24, y: 21, kind: PROBE_KIND_IMAGE_DRAW, },
  ]
}

///|
pub fn fnv1a64_bytes(data : Bytes) -> UInt64 {
  let mut hash : UInt64 = 14695981039346656037UL
  for i in 0..<data.length() {
    hash = (hash ^ data[i].to_uint64()) * 1099511628211UL
  }
  hash
}

///|
fn graphics_color(color : WebGpuColor) -> @graphics.Color {
  @graphics.Color::new(
    r=color.r.to_byte(),
    g=color.g.to_byte(),
    b=color.b.to_byte(),
    a=color.a.to_byte(),
  )
}

///|
pub fn render_webgpu_cpu_reference(
  scene : WebGpuScene,
) -> Result[WebGpuCpuReference, WebGpuSceneError] {
  match validate_webgpu_scene(scene) {
    Ok(_) => ()
    Err(error) => return Err(error)
  }
  let renderer = @sun_renderer.Renderer::new(
    @graphics.Canvas::new(scene.width, scene.height),
  )
  let canvas = renderer.get_canvas()
  canvas.clear(graphics_color(scene.background))
  let has_image = webgpu_scene_has_image_draw(scene)
  let mut image_pixel_count = 0
  let mut texture_width = 0
  let mut texture_height = 0
  let mut texture_byte_count = 0
  for command in scene.commands {
    match command {
      FillSolidRect(rect_command) => {
        let rect = rect_command.rect
        canvas.fill_rect(
          rect.x.to_double(),
          rect.y.to_double(),
          rect.width.to_double(),
          rect.height.to_double(),
          @graphics.Paint::new().set_color(graphics_color(rect_command.color)),
        )
      }
      FillLinearGradientRect(gradient_command) => {
        let rect = gradient_command.rect
        let shader = @graphics.PaintShader::linear_gradient(
          x0=gradient_command.x0.to_double(),
          y0=gradient_command.y0.to_double(),
          x1=gradient_command.x1.to_double(),
          y1=gradient_command.y1.to_double(),
          start_color=graphics_color(gradient_command.start_color),
          end_color=graphics_color(gradient_command.end_color),
        )
        canvas.fill_rect(
          rect.x.to_double(),
          rect.y.to_double(),
          rect.width.to_double(),
          rect.height.to_double(),
          @graphics.Paint::new().set_shader(shader),
        )
      }
      DrawImage(image_command) => {
        let rect = image_command.rect
        let texture = image_command.texture
        image_pixel_count = image_pixel_count + rect.width * rect.height
        texture_width = texture.width
        texture_height = texture.height
        texture_byte_count = texture.pixels.length()
        let pixmap = match
          @graphics.Pixmap::from_rgba_bytes(
            texture.width,
            texture.height,
            texture.pixels,
          ) {
          Ok(pixmap) => pixmap
          Err(_) => return Err(UnsupportedScene(ERROR_TEXTURE_BYTES))
        }
        canvas.draw_sampled_pixmap(
          pixmap,
          rect.x,
          rect.y,
          rect.width,
          rect.height,
          @graphics.Paint::new(),
          @graphics.ImageSampling::Nearest,
        )
      }
      Unsupported(kind) => return Err(UnsupportedCommand(kind))
    }
  }
  let pixmap = canvas.get_pixmap()
  let width = pixmap.get_width()
  let height = pixmap.get_height()
  let row_bytes = width * 4
  let pixels = pixmap.to_rgba_bytes()
  let checksum = fnv1a64_bytes(pixels)
  let mut non_clear = 0
  for i in 0..<(width * height) {
    let offset = i * 4
    if pixels[offset] != scene.background.r.to_byte() ||
      pixels[offset + 1] != scene.background.g.to_byte() ||
      pixels[offset + 2] != scene.background.b.to_byte() ||
      pixels[offset + 3] != scene.background.a.to_byte() {
      non_clear = non_clear + 1
    }
  }
  let probes : Array[WebGpuProbe] = []
  let probe_points = if has_image {
    webgpu_image_probe_points()
  } else {
    webgpu_probe_points()
  }
  for point in probe_points {
    let offset = (point.y * width + point.x) * 4
    probes.push({
      label: point.label,
      x: point.x,
      y: point.y,
      kind: point.kind,
      r: pixels[offset].to_int(),
      g: pixels[offset + 1].to_int(),
      b: pixels[offset + 2].to_int(),
      a: pixels[offset + 3].to_int(),
    })
  }
  Ok({
    width,
    height,
    row_bytes,
    pixels,
    checksum,
    non_clear_pixel_count: non_clear,
    image_pixel_count,
    texture_width,
    texture_height,
    texture_byte_count,
    probes,
  })
}

///|
#derive(Eq, Debug)
pub(all) struct WebGpuProbeParity {
  label : String
  x : Int32
  y : Int32
  expected_r : Int32
  expected_g : Int32
  expected_b : Int32
  expected_a : Int32
  actual_r : Int32
  actual_g : Int32
  actual_b : Int32
  actual_a : Int32
  matches : Bool
}

///|
#derive(Eq, Debug)
pub(all) struct WebGpuReadbackParity {
  expected_byte_count : Int32
  actual_byte_count : Int32
  expected_checksum : UInt64
  actual_checksum : UInt64
  checksum_matches : Bool
  readback_matches_cpu : Bool
  background_exact : Bool
  opaque_rect_exact : Bool
  gradient_exact : Bool
  gradient_max_delta : Int32
  non_clear_pixel_count : Int32
  opaque_pixel_count : Int32
  gradient_pixel_count : Int32
  probes : Array[WebGpuProbeParity]
}

///|
#derive(Eq, Debug)
pub(all) struct WebGpuImageReadbackParity {
  expected_byte_count : Int32
  actual_byte_count : Int32
  expected_checksum : UInt64
  actual_checksum : UInt64
  checksum_matches : Bool
  readback_matches_cpu : Bool
  background_exact : Bool
  image_exact : Bool
  image_max_delta : Int32
  non_clear_pixel_count : Int32
  image_pixel_count : Int32
  probes : Array[WebGpuProbeParity]
}

///|
fn pixel_class(scene : WebGpuScene, x : Int32, y : Int32) -> Int32 {
  for command in scene.commands {
    match command {
      FillSolidRect(rect_command) => {
        let rect = rect_command.rect
        if x >= rect.x &&
          x < rect.x + rect.width &&
          y >= rect.y &&
          y < rect.y + rect.height {
          return PROBE_KIND_OPAQUE_RECT
        }
      }
      FillLinearGradientRect(gradient_command) => {
        let rect = gradient_command.rect
        if x >= rect.x &&
          x < rect.x + rect.width &&
          y >= rect.y &&
          y < rect.y + rect.height {
          return PROBE_KIND_GRADIENT_RECT
        }
      }
      DrawImage(image_command) => {
        let rect = image_command.rect
        if x >= rect.x &&
          x < rect.x + rect.width &&
          y >= rect.y &&
          y < rect.y + rect.height {
          return PROBE_KIND_IMAGE_DRAW
        }
      }
      Unsupported(_) => ()
    }
  }
  PROBE_KIND_BACKGROUND
}

///|
fn max_channel_delta(actual : Bytes, expected : Bytes, offset : Int32) -> Int32 {
  let mut delta = 0
  for channel in 0..<4 {
    let a = actual[offset + channel].to_int()
    let e = expected[offset + channel].to_int()
    let value = if a > e { a - e } else { e - a }
    delta = delta.max(value)
  }
  delta
}

///|
pub fn check_webgpu_readback(
  scene : WebGpuScene,
  reference : WebGpuCpuReference,
  actual : Bytes,
) -> WebGpuReadbackParity {
  let expected = reference.pixels
  let expected_byte_count = expected.length()
  let actual_byte_count = actual.length()
  let actual_checksum = fnv1a64_bytes(actual)
  let checksum_matches = actual_checksum == reference.checksum
  let mut readback_matches_cpu = actual_byte_count == expected_byte_count
  let mut background_exact = true
  let mut opaque_rect_exact = true
  let mut gradient_exact = true
  let mut gradient_max_delta = 0
  let mut non_clear = 0
  let mut opaque_pixels = 0
  let mut gradient_pixels = 0
  let width = reference.width
  let height = reference.height
  let byte_count = expected_byte_count.min(actual_byte_count)
  for i in 0..<(width * height) {
    let offset = i * 4
    let x = i % width
    let y = i / width
    let kind = pixel_class(scene, x, y)
    let delta = if offset + 4 <= byte_count {
      max_channel_delta(actual, expected, offset)
    } else {
      255
    }
    if delta != 0 {
      readback_matches_cpu = false
    }
    if offset + 4 <= actual_byte_count &&
      (
        actual[offset] != scene.background.r.to_byte() ||
        actual[offset + 1] != scene.background.g.to_byte() ||
        actual[offset + 2] != scene.background.b.to_byte() ||
        actual[offset + 3] != scene.background.a.to_byte()
      ) {
      non_clear = non_clear + 1
    }
    match kind {
      PROBE_KIND_OPAQUE_RECT => {
        opaque_pixels = opaque_pixels + 1
        if delta != 0 {
          opaque_rect_exact = false
        }
      }
      PROBE_KIND_GRADIENT_RECT => {
        gradient_pixels = gradient_pixels + 1
        gradient_max_delta = gradient_max_delta.max(delta)
        if delta != 0 {
          gradient_exact = false
        }
      }
      PROBE_KIND_IMAGE_DRAW => ()
      _ => if delta != 0 { background_exact = false }
    }
  }
  let probes : Array[WebGpuProbeParity] = []
  for probe in reference.probes {
    let offset = (probe.y * width + probe.x) * 4
    let (r, g, b, a) = if offset + 4 <= actual_byte_count {
      (
        actual[offset].to_int(),
        actual[offset + 1].to_int(),
        actual[offset + 2].to_int(),
        actual[offset + 3].to_int(),
      )
    } else {
      (0, 0, 0, 0)
    }
    probes.push({
      label: probe.label,
      x: probe.x,
      y: probe.y,
      expected_r: probe.r,
      expected_g: probe.g,
      expected_b: probe.b,
      expected_a: probe.a,
      actual_r: r,
      actual_g: g,
      actual_b: b,
      actual_a: a,
      matches: r == probe.r && g == probe.g && b == probe.b && a == probe.a,
    })
  }
  {
    expected_byte_count,
    actual_byte_count,
    expected_checksum: reference.checksum,
    actual_checksum,
    checksum_matches,
    readback_matches_cpu,
    background_exact,
    opaque_rect_exact,
    gradient_exact,
    gradient_max_delta,
    non_clear_pixel_count: non_clear,
    opaque_pixel_count: opaque_pixels,
    gradient_pixel_count: gradient_pixels,
    probes,
  }
}

///|
pub fn check_webgpu_image_readback(
  scene : WebGpuScene,
  reference : WebGpuCpuReference,
  actual : Bytes,
) -> WebGpuImageReadbackParity {
  let expected = reference.pixels
  let expected_byte_count = expected.length()
  let actual_byte_count = actual.length()
  let actual_checksum = fnv1a64_bytes(actual)
  let checksum_matches = actual_checksum == reference.checksum
  let mut readback_matches_cpu = actual_byte_count == expected_byte_count
  let mut background_exact = true
  let mut image_exact = true
  let mut image_max_delta = 0
  let mut non_clear = 0
  let mut image_pixels = 0
  let width = reference.width
  let height = reference.height
  let byte_count = expected_byte_count.min(actual_byte_count)
  for i in 0..<(width * height) {
    let offset = i * 4
    let x = i % width
    let y = i / width
    let kind = pixel_class(scene, x, y)
    let delta = if offset + 4 <= byte_count {
      max_channel_delta(actual, expected, offset)
    } else {
      255
    }
    if delta != 0 {
      readback_matches_cpu = false
    }
    if offset + 4 <= actual_byte_count &&
      (
        actual[offset] != scene.background.r.to_byte() ||
        actual[offset + 1] != scene.background.g.to_byte() ||
        actual[offset + 2] != scene.background.b.to_byte() ||
        actual[offset + 3] != scene.background.a.to_byte()
      ) {
      non_clear = non_clear + 1
    }
    match kind {
      PROBE_KIND_IMAGE_DRAW => {
        image_pixels = image_pixels + 1
        image_max_delta = image_max_delta.max(delta)
        if delta != 0 {
          image_exact = false
        }
      }
      _ => if delta != 0 { background_exact = false }
    }
  }
  let probes : Array[WebGpuProbeParity] = []
  for probe in reference.probes {
    let offset = (probe.y * width + probe.x) * 4
    let (r, g, b, a) = if offset + 4 <= actual_byte_count {
      (
        actual[offset].to_int(),
        actual[offset + 1].to_int(),
        actual[offset + 2].to_int(),
        actual[offset + 3].to_int(),
      )
    } else {
      (0, 0, 0, 0)
    }
    probes.push({
      label: probe.label,
      x: probe.x,
      y: probe.y,
      expected_r: probe.r,
      expected_g: probe.g,
      expected_b: probe.b,
      expected_a: probe.a,
      actual_r: r,
      actual_g: g,
      actual_b: b,
      actual_a: a,
      matches: r == probe.r && g == probe.g && b == probe.b && a == probe.a,
    })
  }
  {
    expected_byte_count,
    actual_byte_count,
    expected_checksum: reference.checksum,
    actual_checksum,
    checksum_matches,
    readback_matches_cpu,
    background_exact,
    image_exact,
    image_max_delta,
    non_clear_pixel_count: non_clear,
    image_pixel_count: image_pixels,
    probes,
  }
}

///|
pub let webgpu_cpu_reference_checksum : UInt64 = 11816418221334217621UL

///|
pub let webgpu_cpu_non_clear_pixel_count : Int32 = 1048
