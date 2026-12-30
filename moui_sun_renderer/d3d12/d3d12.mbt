///|
/// Typed result of the Windows D3D12 loader/compiler/adapter/pipeline probe.
/// `LoaderMissing` covers both the D3D12 loader and the system HLSL compiler:
/// runtime shader compilation is part of initialization.
#derive(Eq, Debug)
pub(all) enum SunD3D12Status {
  SunD3D12Ready
  SunD3D12LoaderMissing
  SunD3D12NoAdapter
  SunD3D12Unsupported
  SunD3D12InitFailed
}

///|
pub fn SunD3D12Status::label(self : SunD3D12Status) -> String {
  match self {
    SunD3D12Ready => "D3D12 is ready"
    SunD3D12LoaderMissing => "D3D12 loader or shader compiler not found"
    SunD3D12NoAdapter => "no D3D12 hardware or WARP adapter is available"
    SunD3D12Unsupported =>
      "no D3D12 device supports feature level 11.0 or the offscreen visual pipeline"
    SunD3D12InitFailed => "D3D12 initialization failed"
  }
}

///|
#derive(Eq, Debug)
pub(all) struct SunD3D12Probe {
  status : SunD3D12Status
  /// Native report lines: `adapter_kind`, `device_name`, `vendor_device`,
  /// `feature_level`. On failure, bounded stage diagnostics such as loader
  /// export, adapter/device HRESULTs, HLSL compiler output, root-signature
  /// serialization, or pipeline-creation failures.
  info : String
}

///|
pub fn SunD3D12Probe::ready(self : SunD3D12Probe) -> Bool {
  self.status == SunD3D12Ready
}

///|
#derive(Eq, Debug)
pub(all) struct SunD3D12DeviceReport {
  adapter_kind : String
  device_name : String
  vendor_device : String
  feature_level : String
}

///|
pub fn SunD3D12DeviceReport::parse(info : String) -> SunD3D12DeviceReport? {
  let fields = info.split("\n").to_array()
  guard fields.length() >= 4 else { return None }
  Some({
    adapter_kind: fields[0].to_owned(),
    device_name: fields[1].to_owned(),
    vendor_device: fields[2].to_owned(),
    feature_level: fields[3].to_owned(),
  })
}

///|
pub fn SunD3D12DeviceReport::is_warp(self : SunD3D12DeviceReport) -> Bool {
  self.adapter_kind == "warp"
}

///|
#derive(Eq, Debug)
pub(all) enum SunD3D12ProofError {
  SunD3D12ProofNotReady(SunD3D12Status)
  SunD3D12ProofUnsupportedCommands
  SunD3D12ProofInvalidSize
  SunD3D12ProofDrawFailed(String)
}

///|
#borrow(out)
extern "C" fn d3d12_probe_raw(out : Bytes, out_bytes : Int32) -> Int32 = "moui_d3d12_probe"

///|
extern "C" fn d3d12_context_create_raw() -> UInt64 = "moui_d3d12_context_create"

///|
#borrow(out)
extern "C" fn d3d12_context_info_raw(
  context : UInt64,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_d3d12_context_info"

///|
#borrow(vertices, items, shapes, layers, texture, output)
extern "C" fn d3d12_draw_proof_raw(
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
) -> Int32 = "moui_d3d12_draw_proof"

///|
#borrow(vertices, items, shapes, layers, texture0, texture1, output)
extern "C" fn d3d12_draw_proof_two_raw(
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
) -> Int32 = "moui_d3d12_draw_proof_two"

///|
extern "C" fn d3d12_context_release_raw(context : UInt64) -> Unit = "moui_d3d12_context_release"

///|
fn sun_d3d12_status(code : Int32) -> SunD3D12Status {
  match code {
    1 => SunD3D12Ready
    2 => SunD3D12LoaderMissing
    3 => SunD3D12NoAdapter
    4 => SunD3D12Unsupported
    _ => SunD3D12InitFailed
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
pub fn d3d12_probe() -> SunD3D12Probe {
  let info = Bytes::make(768, 0)
  let code = d3d12_probe_raw(info, info.length())
  { status: sun_d3d12_status(code), info: nul_terminated_utf8(info), }
}

///|
pub fn d3d12_probe_ok() -> Bool {
  d3d12_probe().status == SunD3D12Ready
}

///|
pub fn d3d12_context_info(context : UInt64) -> String {
  if context == 0UL {
    return ""
  }
  let info = Bytes::make(768, 0)
  let length = d3d12_context_info_raw(context, info, info.length())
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
fn d3d12_brush_supported(brush : @core.Brush) -> Bool {
  match brush {
    @core.Solid(_) | @core.LinearGradient(_) | @core.RadialGradient(_) => true
    @core.StopsGradient(_) => false
  }
}

///|
/// The D3D12 command gate accepts exactly the offscreen-proven fills plus the
/// rectangular clip/transform/opacity scope stack, including only solid and
/// two-stop linear/radial fill brushes, plus `DrawShadow`: the shared wire
/// lowers it to one mode-2 quad and the HLSL visual shader evaluates the
/// Gaussian tail over the inner rounded-rect distance field. This visual gate
/// rejects strokes and `DrawImage`; bounded public frames carrying one or two
/// distinct decoded images pass the separate
/// `d3d12_image_commands_supported` gate. Text, paths, layers, filters, shader
/// effects, stop/conic gradients, and rounded/path clips are rejected and
/// routed to the CPU companion once instead of being silently dropped. The
/// internal `texture_composite` proof path remains available separately.
pub fn d3d12_commands_supported(commands : Array[@core.DrawCommand]) -> Bool {
  for command in commands {
    match command {
      Clear(_)
      | FillRect(_, _)
      | FillRoundedRect(_, _)
      | DrawShadow(_)
      | PushClip(_)
      | PopClip
      | PushTransform(_)
      | PopTransform
      | PushOpacity(_)
      | PopOpacity => ()
      FillRoundedRectBrush(_, brush) =>
        if !d3d12_brush_supported(brush) {
          return false
        }
      StrokeRect(_, _, _)
      | StrokeRoundedRect(_, _, _)
      | StrokeRoundedRectBrush(_, _, _)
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
/// Platform-view placements and runtime overlays are host-owned pixels. A
/// frame carrying either takes the one-shot CPU route rather than a partial
/// D3D12 pass.
pub fn d3d12_frame_supported(frame : @core.DrawFrame) -> Bool {
  frame.platform_views.is_empty() &&
  frame.overlay_bounds is None &&
  d3d12_commands_supported(frame.commands)
}

///|
fn d3d12_draw_geometry_with_context(
  context : UInt64,
  width : Int32,
  height : Int32,
  geometry : @metal.SunVisualWireGeometry,
  clear : @core.Color,
  scale_factor : Double,
  texture : Bytes,
  texture_width : Int32,
  texture_height : Int32,
) -> Result[Bytes, SunD3D12ProofError] {
  guard width > 0 && height > 0 && scale_factor > 0.0 else {
    return Err(SunD3D12ProofInvalidSize)
  }
  let device_width = (width.to_double() * scale_factor).to_int()
  let device_height = (height.to_double() * scale_factor).to_int()
  guard device_width > 0 && device_height > 0 else {
    return Err(SunD3D12ProofInvalidSize)
  }
  let vertices = geometry.vertices()
  let items = geometry.items()
  let shapes = geometry.shapes()
  let layers = geometry.layers()
  if texture_width > 0 &&
    texture_height > 0 &&
    texture.length() < texture_width * texture_height * 4 {
    return Err(SunD3D12ProofInvalidSize)
  }
  let output = Bytes::make(device_width * device_height * 4, 0)
  let drawn = d3d12_draw_proof_raw(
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
    let diagnostic = d3d12_context_info(context)
    Err(
      SunD3D12ProofDrawFailed(
        if diagnostic.is_empty() {
          "offscreen D3D12 draw failed"
        } else {
          diagnostic
        },
      ),
    )
  }
}

///|
fn d3d12_draw_geometry_two_with_context(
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
) -> Result[Bytes, SunD3D12ProofError] {
  guard width > 0 && height > 0 && scale_factor > 0.0 else {
    return Err(SunD3D12ProofInvalidSize)
  }
  let device_width = (width.to_double() * scale_factor).to_int()
  let device_height = (height.to_double() * scale_factor).to_int()
  guard device_width > 0 && device_height > 0 else {
    return Err(SunD3D12ProofInvalidSize)
  }
  guard first_texture_width > 0 &&
    first_texture_height > 0 &&
    second_texture_width > 0 &&
    second_texture_height > 0 else {
    return Err(SunD3D12ProofInvalidSize)
  }
  let first_expected = first_texture_width.to_uint64() *
    first_texture_height.to_uint64() *
    4UL
  let second_expected = second_texture_width.to_uint64() *
    second_texture_height.to_uint64() *
    4UL
  guard first_texture.length().to_uint64() == first_expected &&
    second_texture.length().to_uint64() == second_expected else {
    return Err(SunD3D12ProofInvalidSize)
  }
  let vertices = geometry.vertices()
  let items = geometry.items()
  let shapes = geometry.shapes()
  let layers = geometry.layers()
  let output = Bytes::make(device_width * device_height * 4, 0)
  let drawn = d3d12_draw_proof_two_raw(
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
    let diagnostic = d3d12_context_info(context)
    Err(
      SunD3D12ProofDrawFailed(
        if diagnostic.is_empty() {
          "offscreen D3D12 two-image draw failed"
        } else {
          diagnostic
        },
      ),
    )
  }
}

///|
fn d3d12_draw_with_context(
  context : UInt64,
  width : Int32,
  height : Int32,
  commands : Array[@core.DrawCommand],
  clear : @core.Color,
  scale_factor : Double,
) -> Result[Bytes, SunD3D12ProofError] {
  guard d3d12_commands_supported(commands) else {
    return Err(SunD3D12ProofUnsupportedCommands)
  }
  let geometry = @metal.sun_visual_wire_geometry(
    commands~,
    width=width.to_double(),
    height=height.to_double(),
    scale_factor~,
  )
  d3d12_draw_geometry_with_context(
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
/// RGBA8 pixels. Creates and releases its own device. A non-ready probe is
/// reported with its typed status and never fabricated as a pass.
pub fn d3d12_proof_pixels(
  width~ : Int32,
  height~ : Int32,
  commands~ : Array[@core.DrawCommand],
  clear~ : @core.Color,
  scale_factor~ : Double = 1.0,
) -> Result[Bytes, SunD3D12ProofError] {
  let probe = d3d12_probe()
  if probe.status != SunD3D12Ready {
    return Err(SunD3D12ProofNotReady(probe.status))
  }
  let context = d3d12_context_create_raw()
  if context == 0UL {
    return Err(SunD3D12ProofNotReady(SunD3D12InitFailed))
  }
  let result = d3d12_draw_with_context(
    context, width, height, commands, clear, scale_factor,
  )
  d3d12_context_release_raw(context)
  result
}

///|
/// Render the shared offscreen proof geometry with a backend-native RGBA8
/// texture upload. The visual commands are gate-checked; the internal
/// `texture_composite` proof items use pipelines 2 and 3 over the same clear
/// target. Bounded public one- or two-image frames use
/// `d3d12_image_proof_pixels` instead.
pub fn d3d12_texture_proof_pixels(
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
) -> Result[Bytes, SunD3D12ProofError] {
  guard d3d12_commands_supported(commands) else {
    return Err(SunD3D12ProofUnsupportedCommands)
  }
  guard texture_width > 0 &&
    texture_height > 0 &&
    texture.length() >= texture_width * texture_height * 4 else {
    return Err(SunD3D12ProofInvalidSize)
  }
  let probe = d3d12_probe()
  if probe.status != SunD3D12Ready {
    return Err(SunD3D12ProofNotReady(probe.status))
  }
  let context = d3d12_context_create_raw()
  if context == 0UL {
    return Err(SunD3D12ProofNotReady(SunD3D12InitFailed))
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
  let result = d3d12_draw_geometry_with_context(
    context, width, height, geometry, clear, scale_factor, texture, texture_width,
    texture_height,
  )
  d3d12_context_release_raw(context)
  result
}

///|
pub fn d3d12_fnv1a64(pixels : Bytes) -> UInt64 {
  let mut hash : UInt64 = 14695981039346656037UL
  for index in 0..<pixels.length() {
    hash = (hash ^ pixels[index].to_uint64()) * 1099511628211UL
  }
  hash
}
