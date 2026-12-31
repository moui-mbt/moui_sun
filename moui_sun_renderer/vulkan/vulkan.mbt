///|
/// Typed result of the loader/device/format probe. `SunVulkanUnsupported`
/// means a loader and a physical device exist but none offers the RGBA8
/// offscreen feature set this backend needs.
#derive(Eq, Debug)
pub(all) enum SunVulkanStatus {
  SunVulkanReady
  SunVulkanLoaderMissing
  SunVulkanNoPhysicalDevice
  SunVulkanUnsupported
  SunVulkanInitFailed
}

///|
pub fn SunVulkanStatus::label(self : SunVulkanStatus) -> String {
  match self {
    SunVulkanReady => "Vulkan is ready"
    SunVulkanLoaderMissing => "Vulkan loader not found"
    SunVulkanNoPhysicalDevice => "no Vulkan physical device"
    SunVulkanUnsupported =>
      "no Vulkan device supports the RGBA8 offscreen feature set"
    SunVulkanInitFailed => "Vulkan initialization failed"
  }
}

///|
#derive(Eq, Debug)
pub(all) struct SunVulkanProbe {
  status : SunVulkanStatus
  /// The native backend's `deviceName\ndriverVersion\napiVersion\ndeviceType`
  /// report, or an empty string when initialization failed before enumerating
  /// a device.
  info : String
}

///|
pub fn SunVulkanProbe::ready(self : SunVulkanProbe) -> Bool {
  self.status == SunVulkanReady
}

///|
#derive(Eq, Debug)
pub(all) struct SunVulkanDeviceReport {
  device_name : String
  driver_version : String
  api_version : String
  device_type : String
}

///|
pub fn SunVulkanDeviceReport::parse(info : String) -> SunVulkanDeviceReport? {
  let fields = info.split("\n").to_array()
  guard fields.length() >= 4 else { return None }
  Some({
    device_name: fields[0].to_owned(),
    driver_version: fields[1].to_owned(),
    api_version: fields[2].to_owned(),
    device_type: fields[3].to_owned(),
  })
}

///|
#derive(Eq, Debug)
pub(all) enum SunVulkanProofError {
  SunVulkanProofNotReady(SunVulkanStatus)
  SunVulkanProofUnsupportedCommands
  SunVulkanProofInvalidSize
  SunVulkanProofDrawFailed
}

///|
#borrow(out)
extern "C" fn vulkan_probe_raw(out : Bytes, out_bytes : Int32) -> Int32 = "moui_vulkan_probe"

///|
extern "C" fn vulkan_context_create_raw() -> UInt64 = "moui_vulkan_context_create"

///|
#borrow(out)
extern "C" fn vulkan_context_info_raw(
  context : UInt64,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_vulkan_context_info"

///|
#borrow(vertices, items, shapes, layers, texture, output)
extern "C" fn vulkan_draw_proof_raw(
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
) -> Int32 = "moui_vulkan_draw_proof"

///|
#borrow(vertices, items, shapes, layers, texture0, texture1, output)
extern "C" fn vulkan_draw_proof_two_raw(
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
) -> Int32 = "moui_vulkan_draw_proof_two"

///|
extern "C" fn vulkan_context_release_raw(context : UInt64) -> Unit = "moui_vulkan_context_release"

///|
fn sun_vulkan_status(code : Int32) -> SunVulkanStatus {
  match code {
    1 => SunVulkanReady
    2 => SunVulkanLoaderMissing
    3 => SunVulkanNoPhysicalDevice
    4 => SunVulkanUnsupported
    _ => SunVulkanInitFailed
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
pub fn vulkan_probe() -> SunVulkanProbe {
  let info = Bytes::make(768, 0)
  let code = vulkan_probe_raw(info, info.length())
  { status: sun_vulkan_status(code), info: nul_terminated_utf8(info), }
}

///|
pub fn vulkan_probe_ok() -> Bool {
  vulkan_probe().status == SunVulkanReady
}

///|
pub fn vulkan_context_info(context : UInt64) -> String {
  if context == 0UL {
    return ""
  }
  let info = Bytes::make(768, 0)
  let length = vulkan_context_info_raw(context, info, info.length())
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
fn vulkan_brush_supported(brush : @core.Brush) -> Bool {
  match brush {
    @core.Solid(_) | @core.LinearGradient(_) | @core.RadialGradient(_) => true
    @core.StopsGradient(_) => false
  }
}

///|
/// The Vulkan command gate accepts exactly the command families with
/// deterministic offscreen pixel proof, including only solid and two-stop
/// linear/radial brushes. Strokes, rectangular clip, affine transform, and
/// vertex opacity are proved by the shared fixtures, as is `DrawShadow`: the
/// shared wire lowers it to one mode-2 quad and the visual shader evaluates
/// the Gaussian tail over the inner rounded-rect distance field. Balanced
/// `PushFilter(@core.FilterEffect::Blur(_))` / `PopFilter` scopes over this
/// visual subset are also accepted: the shared wire lowers each blur group to
/// owner-tagged children plus separable pipeline-3 composites and the native
/// proof renders the pass records deepest-first. Nested blur scopes are
/// accepted for the same reason (the timing session already proves them).
/// This visual gate rejects `DrawImage`; bounded public frames carrying one or
/// two distinct decoded images pass the separate
/// `vulkan_image_commands_supported` gate. Text, paths, layers, non-blur
/// filters, shader effects, stop/conic gradients and rounded/path clips stay
/// rejected so the session takes the one-shot CPU fallback. The internal
/// `texture_composite` proof path remains available separately.
pub fn vulkan_commands_supported(commands : Array[@core.DrawCommand]) -> Bool {
  let mut filter_depth = 0
  for command in commands {
    match command {
      @core.PushFilter(@core.FilterEffect::Blur(_)) =>
        filter_depth = filter_depth + 1
      @core.PushFilter(_) => return false
      @core.PopFilter => {
        if filter_depth <= 0 {
          return false
        }
        filter_depth = filter_depth - 1
      }
      @core.PushLayer(_)
      | @core.PopLayer
      | @core.BeginRetainedLayer(_)
      | @core.EndRetainedLayer(_)
      | @core.PushRoundedClip(_)
      | @core.PopRoundedClip
      | @core.PushPathClip(_)
      | @core.PopPathClip
      | @core.DrawText(_)
      | @core.DrawImage(_)
      | @core.DrawShaderEffect(_) => return false
      _ => ()
    }
  }
  if filter_depth != 0 {
    return false
  }
  // Strip filter markers and let the visual gate judge every remaining
  // command exactly as before. DrawPath is rejected by the visual gate, so
  // it needs no arm here.
  let visual : Array[@core.DrawCommand] = []
  for command in commands {
    match command {
      @core.PushFilter(_) | @core.PopFilter => ()
      _ => visual.push(command)
    }
  }
  vulkan_visual_commands_supported(visual)
}

///|
/// The single-pass visual gate: the command families with deterministic
/// offscreen pixel proof (see `vulkan_commands_supported`). Filter markers
/// are handled by the public gate above; this helper rejects them so a
/// direct call can never smuggle an unrendered scope past the check.
fn vulkan_visual_commands_supported(
  commands : Array[@core.DrawCommand],
) -> Bool {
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
        if !vulkan_brush_supported(brush) {
          return false
        }
      StrokeRoundedRectBrush(_, brush, _) =>
        if !vulkan_brush_supported(brush) {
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
/// The Vulkan proof pass handles only the visual command stream. Platform-view
/// placements and the runtime overlay are host-owned pixels, so a frame that
/// carries either must take the one-shot CPU route rather than silently
/// dropping them.
pub fn vulkan_frame_supported(frame : @core.DrawFrame) -> Bool {
  frame.platform_views.is_empty() &&
  frame.overlay_bounds is None &&
  vulkan_commands_supported(frame.commands)
}

///|
fn vulkan_draw_geometry_with_context(
  context : UInt64,
  width : Int32,
  height : Int32,
  geometry : @metal.SunVisualWireGeometry,
  clear : @core.Color,
  scale_factor : Double,
  texture : Bytes,
  texture_width : Int32,
  texture_height : Int32,
) -> Result[Bytes, SunVulkanProofError] {
  guard width > 0 && height > 0 && scale_factor > 0.0 else {
    return Err(SunVulkanProofInvalidSize)
  }
  let device_width = (width.to_double() * scale_factor).to_int()
  let device_height = (height.to_double() * scale_factor).to_int()
  guard device_width > 0 && device_height > 0 else {
    return Err(SunVulkanProofInvalidSize)
  }
  let vertices = geometry.vertices()
  let items = geometry.items()
  let shapes = geometry.shapes()
  let layers = geometry.layers()
  if texture_width > 0 &&
    texture_height > 0 &&
    texture.length() < texture_width * texture_height * 4 {
    return Err(SunVulkanProofInvalidSize)
  }
  let output = Bytes::make(device_width * device_height * 4, 0)
  let drawn = vulkan_draw_proof_raw(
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
    Err(SunVulkanProofDrawFailed)
  }
}

///|
fn vulkan_draw_geometry_two_with_context(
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
) -> Result[Bytes, SunVulkanProofError] {
  guard width > 0 && height > 0 && scale_factor > 0.0 else {
    return Err(SunVulkanProofInvalidSize)
  }
  let device_width = (width.to_double() * scale_factor).to_int()
  let device_height = (height.to_double() * scale_factor).to_int()
  guard device_width > 0 && device_height > 0 else {
    return Err(SunVulkanProofInvalidSize)
  }
  guard first_texture_width > 0 &&
    first_texture_height > 0 &&
    second_texture_width > 0 &&
    second_texture_height > 0 else {
    return Err(SunVulkanProofInvalidSize)
  }
  let first_expected = first_texture_width.to_uint64() *
    first_texture_height.to_uint64() *
    4UL
  let second_expected = second_texture_width.to_uint64() *
    second_texture_height.to_uint64() *
    4UL
  guard first_texture.length().to_uint64() == first_expected &&
    second_texture.length().to_uint64() == second_expected else {
    return Err(SunVulkanProofInvalidSize)
  }
  let vertices = geometry.vertices()
  let items = geometry.items()
  let shapes = geometry.shapes()
  let layers = geometry.layers()
  let output = Bytes::make(device_width * device_height * 4, 0)
  let drawn = vulkan_draw_proof_two_raw(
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
    Err(SunVulkanProofDrawFailed)
  }
}

///|
fn vulkan_draw_with_context(
  context : UInt64,
  width : Int32,
  height : Int32,
  commands : Array[@core.DrawCommand],
  clear : @core.Color,
  scale_factor : Double,
) -> Result[Bytes, SunVulkanProofError] {
  guard vulkan_commands_supported(commands) else {
    return Err(SunVulkanProofUnsupportedCommands)
  }
  let geometry = @metal.sun_visual_wire_geometry(
    commands~,
    width=width.to_double(),
    height=height.to_double(),
    scale_factor~,
  )
  vulkan_draw_geometry_with_context(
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
/// RGBA8 pixels. This is the evidence entry point: it creates its own context,
/// performs the proof, and releases the context before returning.
pub fn vulkan_proof_pixels(
  width~ : Int32,
  height~ : Int32,
  commands~ : Array[@core.DrawCommand],
  clear~ : @core.Color,
  scale_factor~ : Double = 1.0,
) -> Result[Bytes, SunVulkanProofError] {
  let probe = vulkan_probe()
  if probe.status != SunVulkanReady {
    return Err(SunVulkanProofNotReady(probe.status))
  }
  let context = vulkan_context_create_raw()
  if context == 0UL {
    return Err(SunVulkanProofNotReady(SunVulkanInitFailed))
  }
  let result = vulkan_draw_with_context(
    context, width, height, commands, clear, scale_factor,
  )
  vulkan_context_release_raw(context)
  result
}

///|
/// Render the shared offscreen proof geometry with a backend-native RGBA8
/// texture upload. The visual commands are gate-checked; the internal
/// `texture_composite` proof items use pipelines 2 and 3 over the same clear
/// target. Bounded public one- or two-image frames use
/// `vulkan_image_proof_pixels` instead.
pub fn vulkan_texture_proof_pixels(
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
) -> Result[Bytes, SunVulkanProofError] {
  guard vulkan_commands_supported(commands) else {
    return Err(SunVulkanProofUnsupportedCommands)
  }
  guard texture_width > 0 &&
    texture_height > 0 &&
    texture.length() >= texture_width * texture_height * 4 else {
    return Err(SunVulkanProofInvalidSize)
  }
  let probe = vulkan_probe()
  if probe.status != SunVulkanReady {
    return Err(SunVulkanProofNotReady(probe.status))
  }
  let context = vulkan_context_create_raw()
  if context == 0UL {
    return Err(SunVulkanProofNotReady(SunVulkanInitFailed))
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
  let result = vulkan_draw_geometry_with_context(
    context, width, height, geometry, clear, scale_factor, texture, texture_width,
    texture_height,
  )
  vulkan_context_release_raw(context)
  result
}

///|
pub fn vulkan_fnv1a64(pixels : Bytes) -> UInt64 {
  let mut hash : UInt64 = 14695981039346656037UL
  for index in 0..<pixels.length() {
    hash = (hash ^ pixels[index].to_uint64()) * 1099511628211UL
  }
  hash
}
