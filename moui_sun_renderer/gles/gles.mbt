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
#borrow(vertices, items, shapes, layers, output)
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
  output : Bytes,
  output_bytes : Int32,
) -> Int32 = "moui_gles_draw_proof"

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
/// The currently proven GLES command subset. Text, images, paths, shadows,
/// layers, filters, shader effects and rounded/path clips are deliberately not
/// included: the backend has no texture/atlas/composite pass for them yet, so
/// the session must fall back to CPU once instead of dropping those operations.
pub fn gles_commands_supported(commands : Array[@core.DrawCommand]) -> Bool {
  for command in commands {
    match command {
      Clear(_)
      | FillRect(_, _)
      | StrokeRect(_, _, _)
      | FillRoundedRect(_, _)
      | StrokeRoundedRect(_, _, _)
      | FillRoundedRectBrush(_, _)
      | StrokeRoundedRectBrush(_, _, _)
      | PushClip(_)
      | PopClip
      | PushTransform(_)
      | PopTransform
      | PushOpacity(_)
      | PopOpacity => ()
      DrawShadow(_)
      | DrawText(_)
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
fn gles_draw_with_context(
  context : UInt64,
  width : Int32,
  height : Int32,
  commands : Array[@core.DrawCommand],
  clear : @core.Color,
  scale_factor : Double,
) -> Result[Bytes, SunGlesProofError] {
  guard width > 0 && height > 0 && scale_factor > 0.0 else {
    return Err(SunGlesProofInvalidSize)
  }
  guard gles_commands_supported(commands) else {
    return Err(SunGlesProofUnsupportedCommands)
  }
  let device_width = (width.to_double() * scale_factor).to_int()
  let device_height = (height.to_double() * scale_factor).to_int()
  guard device_width > 0 && device_height > 0 else {
    return Err(SunGlesProofInvalidSize)
  }
  let geometry = @metal.sun_visual_wire_geometry(
    commands~,
    width=width.to_double(),
    height=height.to_double(),
    scale_factor~,
  )
  let vertices = geometry.vertices()
  let items = geometry.items()
  let shapes = geometry.shapes()
  let layers = geometry.layers()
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
pub fn gles_fnv1a64(pixels : Bytes) -> UInt64 {
  let mut hash : UInt64 = 14695981039346656037UL
  for index in 0..<pixels.length() {
    hash = (hash ^ pixels[index].to_uint64()) * 1099511628211UL
  }
  hash
}
