///|
// Lab-only bounded real-process soak workload for the Sun Vulkan offscreen
// renderer path.
//
// Every frame calls `@vulkan.vulkan_proof_pixels` at scale 1.0. That public
// entry creates an offscreen Vulkan context, renders and reads back the
// 512x512 RGBA8 pixels, then releases the context. `frameMs` measures the
// whole call, so it includes context creation, rendering, pixel readback, and
// context release. It does not measure or claim a window present.
//
// Timestamps come from the native monotonic clock, rssBytes reads the current
// process resident set through a native probe, and every rendered frame's
// FNV-1a64 checksum is compared with the first frame's checksum. Nothing is
// seeded, filled, or invented.

///|
suberror GpuSoakError {
  GpuSoakError(String)
}

///|
fn GpuSoakError::message(self : GpuSoakError) -> String {
  match self {
    GpuSoakError(message) => message
  }
}

///|
let gpu_scene_size_px : Int32 = 512

///|
let gpu_default_duration_seconds : Double = 1800.0

///|
let gpu_max_duration_seconds : Double = 3600.0

///|
let gpu_frame_timing_scope : String = "offscreen-context-create-render-readback-release"

///|
struct GpuSoakOptions {
  duration_seconds : Double
}

///|
fn gpu_soak_usage() -> String {
  "usage: moon run tools/soak/gpu-workload --target native -- [options]\n" +
  "  --duration-seconds <n>  real offscreen render window in seconds (default 1800, max 3600)"
}

///|
fn gpu_parse_positive_seconds(
  value : String,
  flag : String,
) -> Double raise GpuSoakError {
  let parsed = @string.parse_double(value) catch {
    _ => raise GpuSoakError("invalid number for \{flag}: \{value}")
  }
  if parsed.is_nan() || parsed.is_inf() || parsed <= 0.0 {
    raise GpuSoakError("\{flag} must be a positive finite number")
  }
  if parsed > gpu_max_duration_seconds {
    raise GpuSoakError(
      "\{flag} must be <= \{gpu_max_duration_seconds} seconds for bounded soak",
    )
  }
  parsed
}

///|
fn gpu_parse_options(args : Array[String]) -> GpuSoakOptions raise GpuSoakError {
  let mut duration_seconds = gpu_default_duration_seconds
  let mut index = 1
  while index < args.length() {
    let argument = args[index]
    if argument == "--duration-seconds" {
      guard index + 1 < args.length() else {
        raise GpuSoakError("--duration-seconds requires a value")
      }
      duration_seconds = gpu_parse_positive_seconds(
        args[index + 1],
        "--duration-seconds",
      )
      index = index + 2
    } else if argument.has_prefix("--duration-seconds=") {
      let value = argument
        .strip_prefix("--duration-seconds=")
        .unwrap_or("")
        .to_owned()
      duration_seconds = gpu_parse_positive_seconds(value, "--duration-seconds")
      index = index + 1
    } else if argument == "--help" || argument == "-h" {
      println(gpu_soak_usage())
      @env.exit(0)
    } else {
      raise GpuSoakError("unknown argument: \{argument}")
    }
  }
  { duration_seconds, }
}

///|
fn gpu_clear_color() -> @core.Color {
  @core.Color::rgba(r=0.94, g=0.95, b=0.96)
}

///|
fn gpu_rect(
  x : Double,
  y : Double,
  width : Double,
  height : Double,
) -> @core.Rect {
  @core.Rect::new(x~, y~, width~, height~)
}

///|
fn gpu_rounded(
  x : Double,
  y : Double,
  width : Double,
  height : Double,
  radius : Double,
) -> @core.RoundedRect {
  @core.RoundedRect::new(rect=gpu_rect(x, y, width, height), radius~)
}

///|
fn gpu_linear(
  x0 : Double,
  y0 : Double,
  x1 : Double,
  y1 : Double,
  start_color : @core.Color,
  end_color : @core.Color,
) -> @core.Brush {
  @core.Brush::linear_gradient(
    start=@core.Point::new(x=x0, y=y0),
    end=@core.Point::new(x=x1, y=y1),
    start_color~,
    end_color~,
  )
}

///|
fn gpu_radial(
  center_x : Double,
  center_y : Double,
  radius : Double,
  center_color : @core.Color,
  edge_color : @core.Color,
) -> @core.Brush {
  @core.Brush::radial_gradient(
    center=@core.Point::new(x=center_x, y=center_y),
    radius~,
    center_color~,
    edge_color~,
  )
}

///|
fn gpu_scene_commands() -> Array[@core.DrawCommand] {
  let commands : Array[@core.DrawCommand] = [
    @core.DrawCommand::Clear(gpu_clear_color()),
    @core.DrawCommand::FillRect(
      gpu_rect(16.0, 16.0, 116.0, 84.0),
      @core.Color::rgba(r=0.95, g=0.22, b=0.18),
    ),
    @core.DrawCommand::FillRoundedRectBrush(
      gpu_rounded(148.0, 16.0, 116.0, 84.0, 20.0),
      @core.Brush::solid(@core.Color::rgba(r=0.12, g=0.66, b=0.38)),
    ),
    @core.DrawCommand::FillRoundedRectBrush(
      gpu_rounded(280.0, 16.0, 216.0, 84.0, 24.0),
      gpu_linear(
        280.0,
        58.0,
        496.0,
        58.0,
        @core.Color::rgba(r=0.98, g=0.72, b=0.18),
        @core.Color::rgba(r=0.62, g=0.16, b=0.68),
      ),
    ),
    @core.DrawCommand::FillRoundedRectBrush(
      gpu_rounded(16.0, 116.0, 116.0, 116.0, 28.0),
      gpu_radial(
        74.0,
        174.0,
        64.0,
        @core.Color::rgba(r=0.97, g=0.52, b=0.12),
        @core.Color::rgba(r=0.14, g=0.34, b=0.82),
      ),
    ),
    // A fixed rotated rounded gradient card with an exact affine matrix.
    @core.DrawCommand::PushTransform(@core.Transform2D::{
      a: 0.8660254037844386,
      b: 0.5,
      c: -0.5,
      d: 0.8660254037844386,
      tx: 352.0,
      ty: 112.0,
    }),
    @core.DrawCommand::FillRoundedRectBrush(
      gpu_rounded(-44.0, -44.0, 88.0, 88.0, 18.0),
      @core.Brush::solid(@core.Color::rgba(r=0.95, g=0.80, b=0.16)),
    ),
    @core.DrawCommand::PopTransform,
    // Exact scale-and-translate matrix nested under two half-opacity scopes.
    @core.DrawCommand::PushTransform(@core.Transform2D::{
      a: 1.25,
      b: 0.0,
      c: 0.0,
      d: 1.25,
      tx: 148.0,
      ty: 116.0,
    }),
    @core.DrawCommand::PushOpacity(0.5),
    @core.DrawCommand::PushOpacity(0.5),
    @core.DrawCommand::FillRect(
      gpu_rect(0.0, 0.0, 80.0, 64.0),
      @core.Color::rgba(r=0.04, g=0.05, b=0.06),
    ),
    @core.DrawCommand::PopOpacity,
    @core.DrawCommand::PopOpacity,
    @core.DrawCommand::FillRect(
      gpu_rect(0.0, 72.0, 64.0, 64.0),
      @core.Color::rgba(r=0.16, g=0.45, b=0.85),
    ),
    @core.DrawCommand::PopTransform,
    @core.DrawCommand::PushOpacity(0.5),
    @core.DrawCommand::FillRect(
      gpu_rect(360.0, 236.0, 120.0, 90.0),
      @core.Color::rgba(r=0.20, g=0.50, b=0.95),
    ),
    @core.DrawCommand::PopOpacity,
  ]
  // Deterministic solid-brush rounded grid adds sustained scene work.
  for row in 0..<2 {
    for column in 0..<5 {
      let x = 16.0 + column.to_double() * 100.0
      let y = 376.0 + row.to_double() * 64.0
      let color = if (row + column) % 2 == 0 {
        @core.Color::rgba(r=0.11, g=0.60, b=0.44)
      } else {
        @core.Color::rgba(r=0.66, g=0.22, b=0.62)
      }
      commands.push(
        @core.DrawCommand::FillRoundedRectBrush(
          gpu_rounded(x, y, 88.0, 52.0, 14.0),
          @core.Brush::solid(color),
        ),
      )
    }
  }
  commands
}

///|
fn gpu_scene_probes() -> Array[@proof.SunGpuProofPixelProbe] {
  [
    @proof.sun_gpu_probe("clear corner", 500, 8, 240, 242, 245, tolerance=8),
    @proof.sun_gpu_probe("fill rect red", 72, 54, 242, 56, 46, tolerance=12),
    @proof.sun_gpu_probe(
      "solid brush green",
      206,
      54,
      31,
      168,
      97,
      tolerance=12,
    ),
    @proof.sun_gpu_probe(
      "two-stop linear midpoint",
      388,
      54,
      204,
      113,
      110,
      tolerance=50,
    ),
    @proof.sun_gpu_probe(
      "two-stop radial centre",
      74,
      174,
      247,
      133,
      31,
      tolerance=40,
    ),
    @proof.sun_gpu_probe(
      "nested opacity and scale",
      198,
      156,
      183,
      185,
      188,
      tolerance=18,
    ),
    @proof.sun_gpu_probe(
      "restored opacity under transform",
      188,
      246,
      41,
      115,
      217,
      tolerance=16,
    ),
    @proof.sun_gpu_probe(
      "rotated exact matrix card",
      352,
      112,
      242,
      204,
      41,
      tolerance=20,
    ),
    @proof.sun_gpu_probe(
      "half opacity outside transform",
      420,
      281,
      146,
      185,
      243,
      tolerance=18,
    ),
    @proof.sun_gpu_probe("solid grid card", 60, 402, 28, 153, 112, tolerance=14),
  ]
}

///|
extern "c" fn current_rss_bytes_native() -> Double = "moui_gpu_soak_current_rss_bytes"

///|
let max_safe_rss_bytes : Double = 9007199254740991.0

///|
fn current_rss_bytes() -> Int64 raise GpuSoakError {
  let value = current_rss_bytes_native()
  if value.is_nan() ||
    value.is_inf() ||
    value <= 0.0 ||
    value.floor() != value ||
    value > max_safe_rss_bytes {
    raise GpuSoakError(
      "real process RSS measurement returned invalid value \{value}",
    )
  }
  value.to_int64()
}

///|
fn gpu_proof_error_label(error : @vulkan.SunVulkanProofError) -> String {
  match error {
    @vulkan.SunVulkanProofNotReady(status) =>
      "SunVulkanProofNotReady: \{status.label()}"
    @vulkan.SunVulkanProofUnsupportedCommands =>
      "SunVulkanProofUnsupportedCommands"
    @vulkan.SunVulkanProofInvalidSize => "SunVulkanProofInvalidSize"
    @vulkan.SunVulkanProofDrawFailed => "SunVulkanProofDrawFailed"
  }
}

///|
fn gpu_elapsed_seconds(origin : @bench.Timestamp) -> Double {
  @bench.monotonic_clock_end(origin) / 1000000.0
}

///|
fn emit_gpu_frame(timestamp_seconds : Double, frame_ms : Double) -> Unit {
  println(
    @json.Json::object({
      "type": @json.Json::string("frame"),
      "timestampSeconds": @json.Json::number(timestamp_seconds),
      "frameMs": @json.Json::number(frame_ms),
    }).stringify(),
  )
}

///|
fn emit_gpu_memory(timestamp_seconds : Double, rss_bytes : Int64) -> Unit {
  println(
    @json.Json::object({
      "type": @json.Json::string("memory"),
      "timestampSeconds": @json.Json::number(timestamp_seconds),
      "rssBytes": @json.Json::number(rss_bytes.to_double()),
    }).stringify(),
  )
}

///|
fn emit_gpu_event(
  event_type : String,
  timestamp_seconds : Double,
  node : String,
  reason : String,
) -> Unit {
  println(
    @json.Json::object({
      "type": @json.Json::string(event_type),
      "timestampSeconds": @json.Json::number(timestamp_seconds),
      "node": @json.Json::string(node),
      "reason": @json.Json::string(reason),
    }).stringify(),
  )
}

///|
fn[T] fail_gpu_workload(timestamp_seconds : Double, reason : String) -> T {
  emit_gpu_event("crash", timestamp_seconds, "gpu-workload", reason)
  eprintln("bounded GPU offscreen soak workload failed: \{reason}")
  @env.exit(1)
}

///|
fn emit_measured_gpu_memory(origin : @bench.Timestamp) -> Unit {
  let timestamp_seconds = gpu_elapsed_seconds(origin)
  let rss_bytes = current_rss_bytes() catch {
    error => fail_gpu_workload(timestamp_seconds, error.message())
  }
  emit_gpu_memory(timestamp_seconds, rss_bytes)
}

///|
fn gpu_soak_run(options : GpuSoakOptions) -> Unit {
  let origin = @bench.monotonic_clock_start()
  let commands = gpu_scene_commands()
  let probes = gpu_scene_probes()
  let clear = gpu_clear_color()

  if !@vulkan.vulkan_commands_supported(commands) {
    fail_gpu_workload(
      gpu_elapsed_seconds(origin),
      "fixed GPU offscreen scene is unsupported by the public Vulkan command gate",
    )
  }
  let probe = @vulkan.vulkan_probe()
  if probe.status != @vulkan.SunVulkanReady {
    fail_gpu_workload(
      gpu_elapsed_seconds(origin),
      "SunVulkanProofNotReady: \{probe.status.label()}" +
      (if probe.info == "" { "" } else { ": \{probe.info}" }),
    )
  }
  let adapter = match @vulkan.SunVulkanDeviceReport::parse(probe.info) {
    Some(report) => report
    None =>
      fail_gpu_workload(
        gpu_elapsed_seconds(origin),
        "Vulkan probe returned ready without a device report",
      )
  }
  eprintln(
    "MoUI Vulkan GPU offscreen workload adapter: device=\{adapter.device_name} driver=\{adapter.driver_version} api=\{adapter.api_version} type=\{adapter.device_type}",
  )
  emit_measured_gpu_memory(origin)

  let deadline_microseconds = options.duration_seconds * 1000000.0
  let mut next_memory_seconds = 1.0
  let mut frame_count : Int64 = 0
  let mut first_checksum : UInt64 = 0UL
  let mut checked_first_frame = false
  while true {
    let frame_start = @bench.monotonic_clock_start()
    let pixels = match
      @vulkan.vulkan_proof_pixels(
        width=gpu_scene_size_px,
        height=gpu_scene_size_px,
        commands~,
        clear~,
        scale_factor=1.0,
      ) {
      Ok(pixels) => pixels
      Err(error) =>
        fail_gpu_workload(
          gpu_elapsed_seconds(origin),
          "real Vulkan offscreen render failed: \{gpu_proof_error_label(error)}",
        )
    }
    let frame_microseconds = @bench.monotonic_clock_end(frame_start)
    let frame_ms = frame_microseconds / 1000.0
    if frame_ms.is_nan() || frame_ms.is_inf() || frame_ms <= 0.0 {
      fail_gpu_workload(
        gpu_elapsed_seconds(origin),
        "offscreen render produced non-positive frameMs",
      )
    }
    if pixels.length() == 0 {
      fail_gpu_workload(
        gpu_elapsed_seconds(origin),
        "Vulkan offscreen render returned empty pixels",
      )
    }
    if pixels.length() != gpu_scene_size_px * gpu_scene_size_px * 4 {
      fail_gpu_workload(
        gpu_elapsed_seconds(origin),
        "Vulkan offscreen render returned \{pixels.length()} pixel bytes, expected \{gpu_scene_size_px * gpu_scene_size_px * 4}",
      )
    }
    let checksum = @vulkan.vulkan_fnv1a64(pixels)
    if !checked_first_frame {
      let mismatches = @proof.sun_gpu_proof_pixel_mismatches(
        pixels, gpu_scene_size_px, gpu_scene_size_px, probes,
      )
      if mismatches.length() > 0 {
        fail_gpu_workload(
          gpu_elapsed_seconds(origin),
          "first frame pixel probe failed: \{mismatches[0]}",
        )
      }
      let non_clear = @proof.sun_gpu_proof_non_clear_pixel_count(pixels, clear)
      if non_clear <= 0 {
        fail_gpu_workload(
          gpu_elapsed_seconds(origin),
          "first frame rendered no non-clear pixels",
        )
      }
      first_checksum = checksum
      checked_first_frame = true
    } else if checksum != first_checksum {
      fail_gpu_workload(
        gpu_elapsed_seconds(origin),
        "frame checksum mismatch: expected \{first_checksum}, got \{checksum}",
      )
    }
    let elapsed_microseconds = @bench.monotonic_clock_end(origin)
    let elapsed_seconds = elapsed_microseconds / 1000000.0
    frame_count = frame_count + 1
    emit_gpu_frame(elapsed_seconds, frame_ms)
    if elapsed_seconds >= next_memory_seconds {
      emit_measured_gpu_memory(origin)
      next_memory_seconds = elapsed_seconds + 1.0
    }
    if elapsed_microseconds >= deadline_microseconds {
      break
    }
  }
  emit_measured_gpu_memory(origin)
  eprintln(
    "MoUI Vulkan GPU offscreen workload summary: frames=\{frame_count} fnv1a64=\{first_checksum} frameMsScope=\{gpu_frame_timing_scope} scene=\{gpu_scene_size_px}x\{gpu_scene_size_px} scale=1.0",
  )
}

///|
fn main {
  let origin = @bench.monotonic_clock_start()
  let options = gpu_parse_options(@env.args()) catch {
    error => {
      let reason = "invalid arguments: \{error.message()}"
      emit_gpu_event(
        "crash",
        gpu_elapsed_seconds(origin),
        "gpu-workload",
        reason,
      )
      eprintln("bounded GPU offscreen soak workload: \{reason}")
      eprintln(gpu_soak_usage())
      @env.exit(2)
    }
  }
  gpu_soak_run(options)
}
