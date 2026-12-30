///|
/// Typed result of the system EGL/GLES loader, display, config, and context
/// probe. `SunGlesUnsupported` means an EGL display exists but no RGBA8
/// PBuffer GLES2 configuration can be created.
#derive(Eq, Debug)
pub(all) enum SunGlesStatus {
  SunGlesReady
  SunGlesLoaderMissing
  SunGlesNoDisplay
  SunGlesNoDevice
  SunGlesUnsupported
  SunGlesInitFailed
}

///|
pub fn SunGlesStatus::label(self : SunGlesStatus) -> String {
  match self {
    SunGlesReady => "GLES is ready"
    SunGlesLoaderMissing => "GLES loader not found"
    SunGlesNoDisplay => "no EGL display"
    SunGlesNoDevice => "no EGL device/config"
    SunGlesUnsupported => "no RGBA8 PBuffer GLES2 EGL config"
    SunGlesInitFailed => "GLES initialization failed"
  }
}

///|
#derive(Eq, Debug)
pub(all) struct SunGlesProbe {
  status : SunGlesStatus
  /// The native backend's `vendor\nrenderer\nversion\napi` report, or an
  /// explanatory probe message when no context was created.
  info : String
}

///|
pub fn SunGlesProbe::ready(self : SunGlesProbe) -> Bool {
  self.status == SunGlesReady
}

///|
#derive(Eq, Debug)
pub(all) struct SunGlesDeviceReport {
  vendor : String
  renderer : String
  version : String
  api : String
}

///|
pub fn SunGlesDeviceReport::parse(info : String) -> SunGlesDeviceReport? {
  let fields = info.split("\n").to_array()
  guard fields.length() >= 4 else { return None }
  Some({
    vendor: fields[0].to_owned(),
    renderer: fields[1].to_owned(),
    version: fields[2].to_owned(),
    api: fields[3].to_owned(),
  })
}

///|
#derive(Eq, Debug)
pub(all) enum SunGlesProofError {
  SunGlesProofNotReady(SunGlesStatus)
  SunGlesProofUnsupportedCommands
  SunGlesProofInvalidSize
  SunGlesProofDrawFailed
}

///|
#borrow(out)
extern "C" fn gles_probe_raw(out : Bytes, out_bytes : Int32) -> Int32 = "moui_gles_probe"

///|
extern "C" fn gles_context_create_raw() -> UInt64 = "moui_gles_context_create"

///|
#borrow(out)
extern "C" fn gles_context_info_raw(
  context : UInt64,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_gles_context_info"

///|
#borrow(vertices, items, shapes, layers, texture, output)
extern "C" fn gles_draw_proof_raw(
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
extern "C" fn gles_draw_proof_two_raw(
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
extern "C" fn gles_context_release_raw(context : UInt64) -> Unit = "moui_gles_context_release"

///|
fn sun_gles_status(code : Int32) -> SunGlesStatus {
  match code {
    1 => SunGlesReady
    2 => SunGlesLoaderMissing
    3 => SunGlesNoDisplay
    4 => SunGlesNoDevice
    5 => SunGlesUnsupported
    _ => SunGlesInitFailed
  }
}

///|
fn nul_terminated_utf8(bytes : Bytes) -> String {
  let mut length = 0
  while length < bytes.length() && bytes[length] != 0 {
    length = length + 1
  }
  @utf8.decode_lossy(bytes[:length], ignore_bom=false)
}

///|
pub fn gles_probe() -> SunGlesProbe {
  let info = Bytes::make(768, 0)
  let code = gles_probe_raw(info, info.length())
  { status: sun_gles_status(code), info: nul_terminated_utf8(info), }
}

///|
pub fn gles_probe_ok() -> Bool {
  gles_probe().status == SunGlesReady
}

///|
pub fn gles_context_info(context : UInt64) -> String {
  if context == 0UL {
    return ""
  }
  let info = Bytes::make(768, 0)
  let length = gles_context_info_raw(context, info, info.length())
  if length <= 0 {
    ""
  } else {
    @utf8.decode_lossy(info[:length], ignore_bom=false)
  }
}

///|
/// Solid and two-stop linear/radial brushes are the only brush payloads the
/// shared wire lowering carries. Multi-stop and conic gradients need a stop
/// table the offscreen shader does not have, so they must take the CPU path.
fn gles_brush_supported(brush : @core.Brush) -> Bool {
  match brush {
    @core.Solid(_) | @core.LinearGradient(_) | @core.RadialGradient(_) => true
    @core.StopsGradient(_) => false
  }
}

///|
/// The GLES command gate accepts exactly the command families with
/// deterministic offscreen pixel proof, including only solid and two-stop
/// linear/radial brushes. Strokes, rectangular clip, affine transform, and
/// vertex opacity are proved by the shared fixtures, as is `DrawShadow`: the
/// shared wire lowers it to one mode-2 quad and the visual shader evaluates
/// the Gaussian tail over the inner rounded-rect distance field. This visual
/// gate rejects `DrawImage`; bounded public frames carrying one or two distinct
/// decoded images pass the separate `gles_image_commands_supported` gate.
/// Text, paths, layers, filters, shader effects, stop/conic gradients and
/// rounded/path clips stay rejected so the session takes the one-shot CPU
/// fallback. The internal `texture_composite` proof path remains available
/// separately.
pub fn gles_commands_supported(commands : Array[@core.DrawCommand]) -> Bool {
  for command in commands {
    match command {
      Clear(_)
      | FillRect(_, _)
      | StrokeRect(_, _, _)
      | FillRoundedRect(_, _)
      | StrokeRoundedRect(_, _, _)
      | DrawShadow(_)
      | PushClip(_)
      | PopClip
      | PushTransform(_)
      | PopTransform
      | PushOpacity(_)
      | PopOpacity => ()
      FillRoundedRectBrush(_, brush) =>
        if !gles_brush_supported(brush) {
          return false
        }
      StrokeRoundedRectBrush(_, brush, _) =>
        if !gles_brush_supported(brush) {
          return false
        }
      DrawText(_)
      | DrawImage(_)
      | PushRoundedClip(_)
      | PopRoundedClip
      | PushPathClip(_)
      | PopPathClip
      | PushLayer(_)
      | PopLayer
      | BeginRetainedLayer(_)
      | EndRetainedLayer(_)
      | PushFilter(_)
      | PopFilter
      | DrawPath(_)
      | DrawShaderEffect(_) => return false
    }
  }
  true
}

///|
/// The GLES proof pass handles only the visual command stream. Platform-view
/// placements and the runtime overlay are host-owned pixels, so a frame that
/// carries either must take the one-shot CPU route rather than silently
/// dropping them.
pub fn gles_frame_supported(frame : @core.DrawFrame) -> Bool {
  frame.platform_views.is_empty() &&
  frame.overlay_bounds is None &&
  gles_commands_supported(frame.commands)
}

///|
fn gles_draw_geometry_with_context(
  context : UInt64,
  width : Int32,
  height : Int32,
  geometry : @metal.SunVisualWireGeometry,
  clear : @core.Color,
  scale_factor : Double,
  texture : Bytes,
  texture_width : Int32,
  texture_height : Int32,
) -> Result[Bytes, SunGlesProofError] {
  guard width > 0 && height > 0 && scale_factor > 0.0 else {
    return Err(SunGlesProofInvalidSize)
  }
  let device_width = (width.to_double() * scale_factor).to_int()
  let device_height = (height.to_double() * scale_factor).to_int()
  guard device_width > 0 && device_height > 0 else {
    return Err(SunGlesProofInvalidSize)
  }
  let vertices = geometry.vertices()
  let items = geometry.items()
  let shapes = geometry.shapes()
  let layers = geometry.layers()
  if texture_width > 0 &&
    texture_height > 0 &&
    texture.length() < texture_width * texture_height * 4 {
    return Err(SunGlesProofInvalidSize)
  }
  let output = Bytes::make(device_width * device_height * 4, 0)
  let drawn = gles_draw_proof_raw(
    context,
    device_width,
    device_height,
    clear.r,
    clear.g,
    clear.b,
    clear.a,
    vertices,
    vertices.length(),
    items,
    items.length(),
    shapes,
    shapes.length(),
    layers,
    layers.length(),
    texture,
    texture.length(),
    texture_width,
    texture_height,
    output,
    output.length(),
  )
  if drawn == 1 {
    Ok(output)
  } else {
    Err(SunGlesProofDrawFailed)
  }
}

///|
fn gles_draw_geometry_two_with_context(
  context : UInt64,
  width : Int32,
  height : Int32,
  geometry : @metal.SunVisualWireGeometry,
  clear : @core.Color,
  scale_factor : Double,
  first_texture : Bytes,
  first_texture_width : Int32,
  first_texture_height : Int32,
  second_texture : Bytes,
  second_texture_width : Int32,
  second_texture_height : Int32,
) -> Result[Bytes, SunGlesProofError] {
  guard width > 0 && height > 0 && scale_factor > 0.0 else {
    return Err(SunGlesProofInvalidSize)
  }
  let device_width = (width.to_double() * scale_factor).to_int()
  let device_height = (height.to_double() * scale_factor).to_int()
  guard device_width > 0 && device_height > 0 else {
    return Err(SunGlesProofInvalidSize)
  }
  guard first_texture_width > 0 &&
    first_texture_height > 0 &&
    second_texture_width > 0 &&
    second_texture_height > 0 else {
    return Err(SunGlesProofInvalidSize)
  }
  let first_expected = first_texture_width.to_uint64() *
    first_texture_height.to_uint64() *
    4UL
  let second_expected = second_texture_width.to_uint64() *
    second_texture_height.to_uint64() *
    4UL
  guard first_texture.length().to_uint64() == first_expected &&
    second_texture.length().to_uint64() == second_expected else {
    return Err(SunGlesProofInvalidSize)
  }
  let vertices = geometry.vertices()
  let items = geometry.items()
  let shapes = geometry.shapes()
  let layers = geometry.layers()
  let output = Bytes::make(device_width * device_height * 4, 0)
  let drawn = gles_draw_proof_two_raw(
    context,
    device_width,
    device_height,
    clear.r,
    clear.g,
    clear.b,
    clear.a,
    vertices,
    vertices.length(),
    items,
    items.length(),
    shapes,
    shapes.length(),
    layers,
    layers.length(),
    first_texture,
    first_texture.length(),
    first_texture_width,
    first_texture_height,
    second_texture,
    second_texture.length(),
    second_texture_width,
    second_texture_height,
    output,
    output.length(),
  )
  if drawn == 1 {
    Ok(output)
  } else {
    Err(SunGlesProofDrawFailed)
  }
}

///|
fn gles_draw_with_context(
  context : UInt64,
  width : Int32,
  height : Int32,
  commands : Array[@core.DrawCommand],
  clear : @core.Color,
  scale_factor : Double,
) -> Result[Bytes, SunGlesProofError] {
  guard gles_commands_supported(commands) else {
    return Err(SunGlesProofUnsupportedCommands)
  }
  let geometry = @metal.sun_visual_wire_geometry(
    commands~,
    width=width.to_double(),
    height=height.to_double(),
    scale_factor~,
  )
  gles_draw_geometry_with_context(
    context,
    width,
    height,
    geometry,
    clear,
    scale_factor,
    Bytes::make(0, 0),
    0,
    0,
  )
}

///|
/// Render a deterministic visual frame offscreen and return tightly packed
/// top-down RGBA8 pixels. This creates an EGL context, performs the proof, and
/// releases the context before returning.
pub fn gles_proof_pixels(
  width~ : Int32,
  height~ : Int32,
  commands~ : Array[@core.DrawCommand],
  clear~ : @core.Color,
  scale_factor~ : Double = 1.0,
) -> Result[Bytes, SunGlesProofError] {
  let probe = gles_probe()
  if probe.status != SunGlesReady {
    return Err(SunGlesProofNotReady(probe.status))
  }
  let context = gles_context_create_raw()
  if context == 0UL {
    return Err(SunGlesProofNotReady(SunGlesInitFailed))
  }
  let result = gles_draw_with_context(
    context, width, height, commands, clear, scale_factor,
  )
  gles_context_release_raw(context)
  result
}

///|
/// Render the shared offscreen proof geometry with a backend-native RGBA8
/// texture upload. The visual commands are gate-checked; the internal
/// `texture_composite` proof items use pipelines 2 and 3 over the same clear
/// target. Bounded public one- or two-image frames use `gles_image_proof_pixels`
/// instead.
pub fn gles_texture_proof_pixels(
  width~ : Int32,
  height~ : Int32,
  commands~ : Array[@core.DrawCommand],
  clear~ : @core.Color,
  texture~ : Bytes,
  texture_width~ : Int32,
  texture_height~ : Int32,
  scale_factor~ : Double = 1.0,
  image_x~ : Double = 8.0,
  image_y~ : Double = 8.0,
  image_width~ : Double = 8.0,
  image_height~ : Double = 8.0,
  composite_x~ : Double = 20.0,
  composite_y~ : Double = 8.0,
  composite_width~ : Double = 8.0,
  composite_height~ : Double = 8.0,
  composite_opacity~ : Double = 0.5,
  proof_clip~ : Bool = false,
) -> Result[Bytes, SunGlesProofError] {
  guard gles_commands_supported(commands) else {
    return Err(SunGlesProofUnsupportedCommands)
  }
  guard texture_width > 0 &&
    texture_height > 0 &&
    texture.length() >= texture_width * texture_height * 4 else {
    return Err(SunGlesProofInvalidSize)
  }
  let probe = gles_probe()
  if probe.status != SunGlesReady {
    return Err(SunGlesProofNotReady(probe.status))
  }
  let context = gles_context_create_raw()
  if context == 0UL {
    return Err(SunGlesProofNotReady(SunGlesInitFailed))
  }
  let geometry = @metal.sun_proof_wire_geometry(
    commands~,
    width=width.to_double(),
    height=height.to_double(),
    scale_factor~,
    image_x~,
    image_y~,
    image_width~,
    image_height~,
    composite_x~,
    composite_y~,
    composite_width~,
    composite_height~,
    composite_opacity~,
    proof_clip~,
  )
  let result = gles_draw_geometry_with_context(
    context, width, height, geometry, clear, scale_factor, texture, texture_width,
    texture_height,
  )
  gles_context_release_raw(context)
  result
}

///|
pub fn gles_fnv1a64(pixels : Bytes) -> UInt64 {
  let mut hash : UInt64 = 14695981039346656037UL
  for index in 0..<pixels.length() {
    hash = (hash ^ pixels[index].to_uint64()) * 1099511628211UL
  }
  hash
}
