///|
/// Displayless Vulkan GPU timing (slice 1: rect only).
///
/// The session splits what `moui_vulkan_draw_proof` does monolithically: a
/// timed draw records two `VkQueryPool` timestamps around the render pass
/// and returns the raw ticks plus a natively measured submit window, while
/// `capture()` re-renders the cached geometry through the readback path
/// with no query writes. `gpu_ns` is the timestamp delta scaled by the
/// device's real `timestampPeriod`; wall-clock time is never substituted
/// for it. `cpu_submit_ns` (reset fences + `vkQueueSubmit` only) and
/// `capture_ns` are reported separately. Session creation probes real
/// device limits and fails closed unless the selected device is a CPU
/// `llvmpipe` device with usable timestamp support.
#derive(Eq, Debug)
pub(all) struct SunGpuFrameTiming {
  /// GPU-side elapsed time in nanoseconds: `(end - start) * timestamp_period`.
  gpu_ns : Double
  /// Wall-clock time around fence reset + `vkQueueSubmit` only. Excludes
  /// the fence wait, query fetch and readback.
  cpu_submit_ns : Double
  /// The device's `VkPhysicalDeviceLimits.timestampPeriod` in nanoseconds.
  timestamp_period_ns : Double
  /// True only when both query results were available and `end >= start`.
  query_complete : Bool
  /// Per-frame pipeline-statistics attribution from the outside-window query
  /// pass. When `available` is false this carries only the explicit reason
  /// code; no count field is an observation.
  pipeline_statistics : SunGpuPipelineStatistics
}

///|
#derive(Eq, Debug)
pub(all) struct SunGpuPipelineStatistics {
  available : Bool
  reason_code : Int32
  query_flags : Int32
  input_assembly_vertices : UInt64
  input_assembly_primitives : UInt64
  vertex_shader_invocations : UInt64
  geometry_shader_invocations : UInt64
  geometry_shader_primitives : UInt64
  clipping_invocations : UInt64
  clipping_primitives : UInt64
  fragment_shader_invocations : UInt64
  tessellation_control_shader_patches : UInt64
  tessellation_evaluation_shader_invocations : UInt64
  compute_shader_invocations : UInt64
}

///|
/// Explicit unavailable reason suitable for a report's `SKIP:` marker.
/// Returns `None` only when statistics were actually observed.
pub fn SunGpuPipelineStatistics::unavailable_reason(
  self : SunGpuPipelineStatistics,
) -> String? {
  if self.available {
    return None
  }
  match self.reason_code {
    1 =>
      Some(
        "SKIP: pipeline statistics unavailable: " +
        "VkPhysicalDeviceFeatures.pipelineStatisticsQuery is not advertised",
      )
    code =>
      Some("SKIP: pipeline statistics unavailable: native reason code \{code}")
  }
}

///|
#derive(Eq, Debug)
pub(all) enum SunGpuTimingError {
  SunGpuTimingNotReady(SunVulkanStatus)
  SunGpuTimingUnsupportedCommands
  SunGpuTimingInvalidSize
  SunGpuTimingNoTimestampSupport
  SunGpuTimingIdentityMismatch
  SunGpuTimingDrawFailed
  SunGpuTimingQueryIncomplete
  SunGpuTimingPipelineStatisticsInvalid
}

///|
pub fn SunGpuTimingError::label(self : SunGpuTimingError) -> String {
  match self {
    SunGpuTimingNotReady(status) => status.label()
    SunGpuTimingUnsupportedCommands => "unsupported timing command subset"
    SunGpuTimingInvalidSize => "invalid timing size"
    SunGpuTimingNoTimestampSupport =>
      "device reports no usable timestamp support"
    SunGpuTimingIdentityMismatch =>
      "selected device is not a CPU llvmpipe device"
    SunGpuTimingDrawFailed => "timed draw failed"
    SunGpuTimingQueryIncomplete => "timestamp query result incomplete"
    SunGpuTimingPipelineStatisticsInvalid =>
      "pipeline-statistics record invalid"
  }
}

///|
#derive(Eq, Debug)
pub(all) struct SunGpuTimingIdentity {
  device_name : String
  driver_version : String
  api_version : String
  device_type : String
  timestamp_period : Double
  timestamp_valid_bits : Int32
  pipeline_statistics_feature_supported : Bool
  pipeline_statistics_extension_advertised : Bool
}

///|
pub fn SunGpuTimingIdentity::parse(
  info : String,
) -> Result[SunGpuTimingIdentity, SunGpuTimingError] {
  let fields = info.split("\n").to_array()
  guard fields.length() >= 6 else { return Err(SunGpuTimingIdentityMismatch) }
  let period = match vulkan_timing_parse_double(fields[4]) {
    Some(value) => value
    None => return Err(SunGpuTimingIdentityMismatch)
  }
  let bits = match vulkan_timing_parse_int(fields[5]) {
    Some(value) => value
    None => return Err(SunGpuTimingIdentityMismatch)
  }
  guard period.is_finite() && period > 0.0 && bits > 0 else {
    return Err(SunGpuTimingNoTimestampSupport)
  }
  let mut feature_supported = false
  let mut extension_advertised = false
  if fields.length() > 6 && !fields[6].is_empty() {
    feature_supported = match vulkan_timing_parse_flag_bit(fields[6]) {
      Some(value) => value
      None => return Err(SunGpuTimingIdentityMismatch)
    }
  }
  if fields.length() > 7 && !fields[7].is_empty() {
    extension_advertised = match vulkan_timing_parse_flag_bit(fields[7]) {
      Some(value) => value
      None => return Err(SunGpuTimingIdentityMismatch)
    }
  }
  Ok({
    device_name: fields[0].to_owned(),
    driver_version: fields[1].to_owned(),
    api_version: fields[2].to_owned(),
    device_type: fields[3].to_owned(),
    timestamp_period: period,
    timestamp_valid_bits: bits,
    pipeline_statistics_feature_supported: feature_supported,
    pipeline_statistics_extension_advertised: extension_advertised,
  })
}

///|
pub fn SunGpuTimingIdentity::is_llvmpipe_cpu(
  self : SunGpuTimingIdentity,
) -> Bool {
  self.device_type == "cpu" && self.device_name.contains("llvmpipe")
}

///|
fn vulkan_timing_parse_double(text : StringView) -> Double? {
  let parsed = @string.parse_double(text) catch { _ => return None }
  Some(parsed)
}

///|
fn vulkan_timing_parse_int(text : StringView) -> Int32? {
  let parsed = @string.parse_int(text) catch { _ => return None }
  Some(parsed)
}

///|
fn vulkan_timing_parse_flag_bit(text : StringView) -> Bool? {
  match vulkan_timing_parse_int(text) {
    Some(0) => Some(false)
    Some(1) => Some(true)
    _ => None
  }
}

///|
#borrow(vertices, items, shapes, layers, info)
extern "C" fn vulkan_timing_begin_raw(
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
  info : Bytes,
  info_bytes : Int32,
) -> UInt64 = "moui_vulkan_timing_begin"

///|
#borrow(items, shapes, record)
extern "C" fn vulkan_timing_draw_raw(
  handle : UInt64,
  items : Bytes,
  item_bytes : Int32,
  shapes : Bytes,
  shape_bytes : Int32,
  record : Bytes,
  record_bytes : Int32,
) -> Int32 = "moui_vulkan_timing_draw"

///|
#borrow(output)
extern "C" fn vulkan_timing_capture_raw(
  handle : UInt64,
  output : Bytes,
  output_bytes : Int32,
) -> Int32 = "moui_vulkan_timing_capture"

///|
extern "C" fn vulkan_timing_release_raw(handle : UInt64) -> Unit = "moui_vulkan_timing_release"

///|
fn vulkan_timing_read_u64_le(bytes : Bytes, offset : Int32) -> UInt64 {
  let mut value : UInt64 = 0UL
  for index in 0..<8 {
    value = value | (bytes[offset + index].to_uint64() << (index * 8))
  }
  value
}

///|
fn vulkan_timing_read_u32_le(bytes : Bytes, offset : Int32) -> Int32 {
  let mut value : Int32 = 0
  for index in 0..<4 {
    value = value | (bytes[offset + index].to_int() << (index * 8))
  }
  value
}

///|
let vulkan_timing_record_bytes : Int32 = 136

///|
let vulkan_timing_pipeline_stats_flags : Int32 = 0x7FF

///|
fn vulkan_timing_decode_pipeline_statistics(
  record : Bytes,
) -> Result[SunGpuPipelineStatistics, SunGpuTimingError] {
  guard record.length() >= vulkan_timing_record_bytes else {
    return Err(SunGpuTimingPipelineStatisticsInvalid)
  }
  let raw_available = vulkan_timing_read_u32_le(record, 32)
  let reason_code = vulkan_timing_read_u32_le(record, 36)
  let query_flags = vulkan_timing_read_u32_le(record, 40)
  let reserved = vulkan_timing_read_u32_le(record, 44)
  guard raw_available == 0 || raw_available == 1 else {
    return Err(SunGpuTimingPipelineStatisticsInvalid)
  }
  guard reserved == 0 else { return Err(SunGpuTimingPipelineStatisticsInvalid) }
  if raw_available == 1 {
    guard reason_code == 0 && query_flags == vulkan_timing_pipeline_stats_flags else {
      return Err(SunGpuTimingPipelineStatisticsInvalid)
    }
    Ok({
      available: true,
      reason_code: 0,
      query_flags,
      input_assembly_vertices: vulkan_timing_read_u64_le(record, 48),
      input_assembly_primitives: vulkan_timing_read_u64_le(record, 56),
      vertex_shader_invocations: vulkan_timing_read_u64_le(record, 64),
      geometry_shader_invocations: vulkan_timing_read_u64_le(record, 72),
      geometry_shader_primitives: vulkan_timing_read_u64_le(record, 80),
      clipping_invocations: vulkan_timing_read_u64_le(record, 88),
      clipping_primitives: vulkan_timing_read_u64_le(record, 96),
      fragment_shader_invocations: vulkan_timing_read_u64_le(record, 104),
      tessellation_control_shader_patches: vulkan_timing_read_u64_le(
        record, 112,
      ),
      tessellation_evaluation_shader_invocations: vulkan_timing_read_u64_le(
        record, 120,
      ),
      compute_shader_invocations: vulkan_timing_read_u64_le(record, 128),
    })
  } else {
    guard reason_code > 0 && query_flags == 0 else {
      return Err(SunGpuTimingPipelineStatisticsInvalid)
    }
    for index in 0..<11 {
      guard vulkan_timing_read_u64_le(record, 48 + index * 8) == 0UL else {
        return Err(SunGpuTimingPipelineStatisticsInvalid)
      }
    }
    Ok({
      available: false,
      reason_code,
      query_flags: 0,
      input_assembly_vertices: 0UL,
      input_assembly_primitives: 0UL,
      vertex_shader_invocations: 0UL,
      geometry_shader_invocations: 0UL,
      geometry_shader_primitives: 0UL,
      clipping_invocations: 0UL,
      clipping_primitives: 0UL,
      fragment_shader_invocations: 0UL,
      tessellation_control_shader_patches: 0UL,
      tessellation_evaluation_shader_invocations: 0UL,
      compute_shader_invocations: 0UL,
    })
  }
}

///|
#derive(Eq, Debug)
pub(all) struct SunGpuTimingSession {
  handle : UInt64
  width : Int32
  height : Int32
  device_width : Int32
  device_height : Int32
  items : Bytes
  shapes : Bytes
  identity : SunGpuTimingIdentity
}

///|
pub fn SunGpuTimingSession::identity(
  self : SunGpuTimingSession,
) -> SunGpuTimingIdentity {
  self.identity
}

///|
pub fn SunGpuTimingSession::width(self : SunGpuTimingSession) -> Int32 {
  self.width
}

///|
pub fn SunGpuTimingSession::height(self : SunGpuTimingSession) -> Int32 {
  self.height
}

///|
pub fn SunGpuTimingSession::device_width(self : SunGpuTimingSession) -> Int32 {
  self.device_width
}

///|
pub fn SunGpuTimingSession::device_height(self : SunGpuTimingSession) -> Int32 {
  self.device_height
}

///|
/// Create a displayless timing session. Probes the device, requires CPU
/// `llvmpipe` identity and real timestamp support, lowers the command batch
/// once and builds the target, pipeline, vertex buffer and query pool once.
/// Visual (pipeline 0) batches and batches whose only offscreen passes are
/// `PushFilter`/`PopFilter` blur groups (pipeline-3 composites over
/// owner-tagged children) are accepted; the native session renders pass
/// records deepest-first into per-slot offscreen targets and composites them
/// into the main pass. Other offscreen scopes stay rejected.

///|
/// Timing batches accept the visual command subset plus `PushFilter` blur
/// scopes (closed by `PopFilter`) and nothing else offscreen. The native
/// session renders those scopes as separable-blur pass records; layers,
/// rounded/path clips, text, images and shader effects stay rejected so no
/// command is ever silently dropped from a timed frame.
pub fn vulkan_timing_commands_supported(
  commands : Array[@core.DrawCommand],
) -> Bool {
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
  // The visual gate rejects PushFilter/PopFilter themselves; strip them and
  // let it judge every remaining command exactly as before. The public gate
  // now accepts balanced blur scopes, so the timing gate must call the
  // single-pass helper directly to keep its own strip-and-recheck contract.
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
pub fn vulkan_timing_session(
  width~ : Int32,
  height~ : Int32,
  commands~ : Array[@core.DrawCommand],
  clear~ : @core.Color,
  scale_factor~ : Double = 1.0,
) -> Result[SunGpuTimingSession, SunGpuTimingError] {
  guard width > 0 && height > 0 && scale_factor > 0.0 else {
    return Err(SunGpuTimingInvalidSize)
  }
  let device_width = (width.to_double() * scale_factor).to_int()
  let device_height = (height.to_double() * scale_factor).to_int()
  guard device_width > 0 && device_height > 0 else {
    return Err(SunGpuTimingInvalidSize)
  }
  guard vulkan_timing_commands_supported(commands) else {
    return Err(SunGpuTimingUnsupportedCommands)
  }
  let probe = vulkan_probe()
  if probe.status != SunVulkanReady {
    return Err(SunGpuTimingNotReady(probe.status))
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
  if vertices.is_empty() || items.is_empty() || shapes.is_empty() {
    return Err(SunGpuTimingUnsupportedCommands)
  }
  let info = Bytes::make(768, 0)
  let handle = vulkan_timing_begin_raw(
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
    info,
    info.length(),
  )
  if handle == 0UL {
    return Err(SunGpuTimingIdentityMismatch)
  }
  let identity = match SunGpuTimingIdentity::parse(nul_terminated_utf8(info)) {
    Ok(value) => value
    Err(error) => {
      vulkan_timing_release_raw(handle)
      return Err(error)
    }
  }
  if !identity.is_llvmpipe_cpu() {
    vulkan_timing_release_raw(handle)
    return Err(SunGpuTimingIdentityMismatch)
  }
  Ok({
    handle,
    width,
    height,
    device_width,
    device_height,
    items,
    shapes,
    identity,
  })
}

///|
/// Record one timed draw of the session's command batch and return the
/// timestamp-scaled GPU time plus the natively measured submit window.
pub fn SunGpuTimingSession::draw(
  self : SunGpuTimingSession,
) -> Result[SunGpuFrameTiming, SunGpuTimingError] {
  let record = Bytes::make(vulkan_timing_record_bytes, 0)
  let drawn = vulkan_timing_draw_raw(
    self.handle,
    self.items,
    self.items.length(),
    self.shapes,
    self.shapes.length(),
    record,
    record.length(),
  )
  if drawn != 1 {
    return Err(SunGpuTimingDrawFailed)
  }
  let pipeline_statistics = match
    vulkan_timing_decode_pipeline_statistics(record) {
    Ok(value) => value
    Err(error) => return Err(error)
  }
  let start_tick = vulkan_timing_read_u64_le(record, 0)
  let end_tick = vulkan_timing_read_u64_le(record, 8)
  let submit_ns = vulkan_timing_read_u64_le(record, 16).to_double()
  let query_complete = vulkan_timing_read_u32_le(record, 24) == 1
  if !query_complete || end_tick < start_tick {
    return Err(SunGpuTimingQueryIncomplete)
  }
  let delta_ticks = end_tick - start_tick
  if delta_ticks == 0UL {
    return Err(SunGpuTimingQueryIncomplete)
  }
  let gpu_ns = delta_ticks.to_double() * self.identity.timestamp_period
  guard gpu_ns.is_finite() && gpu_ns > 0.0 else {
    return Err(SunGpuTimingQueryIncomplete)
  }
  Ok({
    gpu_ns,
    cpu_submit_ns: submit_ns,
    timestamp_period_ns: self.identity.timestamp_period,
    query_complete: true,
    pipeline_statistics,
  })
}

///|
/// Re-render the session geometry through the readback path with no
/// timestamp writes and return tightly packed RGBA8 pixels.
pub fn SunGpuTimingSession::capture(
  self : SunGpuTimingSession,
) -> Result[Bytes, SunGpuTimingError] {
  let output = Bytes::make(self.device_width * self.device_height * 4, 0)
  let drawn = vulkan_timing_capture_raw(self.handle, output, output.length())
  if drawn == 1 {
    Ok(output)
  } else {
    Err(SunGpuTimingDrawFailed)
  }
}

///|
/// Destroy the query pool, target, pipeline, vertex buffer and context.
pub fn SunGpuTimingSession::close(self : SunGpuTimingSession) -> Unit {
  if self.handle != 0UL {
    vulkan_timing_release_raw(self.handle)
  }
}
