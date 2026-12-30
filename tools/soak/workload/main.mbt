///|
// Lab-only bounded real-process soak workload for the Sun CPU raster renderer.
//
// Every frame is a real `SunRasterRenderer.render` call on the same gradient
// scene as the CPU benchmark. Timestamps come from the native
// monotonic clock, frameMs measures the real render call, and rssBytes reads
// the current process resident set. Nothing is seeded, filled, or invented.

///|
suberror SoakError {
  SoakError(String)
}

///|
fn SoakError::message(self : SoakError) -> String {
  match self {
    SoakError(message) => message
  }
}

///|
let scene_size_px : Int32 = 512

///|
let default_duration_seconds : Double = 1800.0

///|
let max_duration_seconds : Double = 3600.0

///|
struct SoakOptions {
  duration_seconds : Double
}

///|
fn soak_usage() -> String {
  "usage: moon run tools/soak/workload --target native -- [options]\n" +
  "  --duration-seconds <n>  real render window in seconds (default 1800, max 3600)"
}

///|
fn soak_parse_positive_seconds(
  value : String,
  flag : String,
) -> Double raise SoakError {
  let parsed = @string.parse_double(value) catch {
    _ => raise SoakError("invalid number for \{flag}: \{value}")
  }
  if parsed.is_nan() || parsed.is_inf() || parsed <= 0.0 {
    raise SoakError("\{flag} must be a positive finite number")
  }
  if parsed > max_duration_seconds {
    raise SoakError(
      "\{flag} must be <= \{max_duration_seconds} seconds for bounded soak",
    )
  }
  parsed
}

///|
fn soak_parse_options(args : Array[String]) -> SoakOptions raise SoakError {
  let mut duration_seconds = default_duration_seconds
  let mut index = 1
  while index < args.length() {
    let argument = args[index]
    if argument == "--duration-seconds" {
      guard index + 1 < args.length() else {
        raise SoakError("--duration-seconds requires a value")
      }
      duration_seconds = soak_parse_positive_seconds(
        args[index + 1],
        "--duration-seconds",
      )
      index = index + 2
    } else if argument.has_prefix("--duration-seconds=") {
      let value = argument
        .strip_prefix("--duration-seconds=")
        .unwrap_or("")
        .to_owned()
      duration_seconds = soak_parse_positive_seconds(
        value, "--duration-seconds",
      )
      index = index + 1
    } else if argument == "--help" || argument == "-h" {
      println(soak_usage())
      @env.exit(0)
    } else {
      raise SoakError("unknown argument: \{argument}")
    }
  }
  { duration_seconds, }
}

///|
fn soak_rect(
  x : Double,
  y : Double,
  width : Double,
  height : Double,
) -> @core.Rect {
  @core.Rect::new(x~, y~, width~, height~)
}

///|
fn soak_rounded(
  x : Double,
  y : Double,
  width : Double,
  height : Double,
  radius : Double,
) -> @core.RoundedRect {
  @core.RoundedRect::new(rect=soak_rect(x, y, width, height), radius~)
}

///|
fn soak_linear(
  x0 : Double,
  y0 : Double,
  x1 : Double,
  y1 : Double,
  start_color : @core.Color,
  end_color : @core.Color,
) -> @core.Brush {
  @core.Brush::LinearGradient(
    @core.LinearGradientSpec::new(
      start=@core.Point::new(x=x0, y=y0),
      end=@core.Point::new(x=x1, y=y1),
      start_color~,
      end_color~,
    ),
  )
}

///|
fn soak_scene_gradient_commands() -> Array[@core.DrawCommand] {
  let commands : Array[@core.DrawCommand] = [
    @core.DrawCommand::Clear(@core.Color::rgba(r=0.98, g=0.98, b=0.98)),
  ]
  for row in 0..<2 {
    for column in 0..<2 {
      let x = 8.0 + column.to_double() * 250.0
      let y = 8.0 + row.to_double() * 250.0
      commands.push(
        @core.DrawCommand::FillRoundedRectBrush(
          soak_rounded(x, y, 244.0, 244.0, 42.0),
          soak_linear(
            x,
            y,
            x + 244.0,
            y + 244.0,
            @core.Color::rgba(r=0.98, g=0.74, b=0.18),
            @core.Color::rgba(r=0.61, g=0.15, b=0.67),
          ),
        ),
      )
    }
  }
  for index in 0..<8 {
    let y = 18.0 + index.to_double() * 60.0
    commands.push(
      @core.DrawCommand::FillRoundedRectBrush(
        soak_rounded(18.0, y, 476.0, 18.0, 9.0),
        soak_linear(
          18.0,
          y,
          494.0,
          y,
          @core.Color::rgba(r=0.16, g=0.5, b=0.73),
          @core.Color::rgba(r=0.9, g=0.35, b=0.2),
        ),
      ),
    )
  }
  commands
}

///|
fn soak_new_renderer() -> @moui_sun_renderer.SunRasterRenderer raise @moui_sun_renderer.SunRendererError {
  @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(
        width=scene_size_px.to_double(),
        height=scene_size_px.to_double(),
      ),
      scale_factor=1.0,
    ),
    @moui_sun_renderer.SunPresentTarget::new(
      description="moui-sun-bounded-soak-cpu-raster",
      present=_ => true,
    ),
  )
}

///|
fn soak_elapsed_seconds(origin : @bench.Timestamp) -> Double {
  @bench.monotonic_clock_end(origin) / 1000000.0
}

///|
fn emit_frame(timestamp_seconds : Double, frame_ms : Double) -> Unit {
  println(
    @json.Json::object({
      "type": @json.Json::string("frame"),
      "timestampSeconds": @json.Json::number(timestamp_seconds),
      "frameMs": @json.Json::number(frame_ms),
    }).stringify(),
  )
}

///|
fn emit_memory(timestamp_seconds : Double, rss_bytes : Int64) -> Unit {
  println(
    @json.Json::object({
      "type": @json.Json::string("memory"),
      "timestampSeconds": @json.Json::number(timestamp_seconds),
      "rssBytes": @json.Json::number(rss_bytes.to_double()),
    }).stringify(),
  )
}

///|
fn emit_event(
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
fn[T] fail_workload(timestamp_seconds : Double, reason : String) -> T {
  emit_event("crash", timestamp_seconds, "workload", reason)
  eprintln("bounded soak workload failed at \{timestamp_seconds}s: \{reason}")
  @env.exit(1)
}

///|
fn emit_measured_memory(origin : @bench.Timestamp) -> Unit {
  let timestamp_seconds = soak_elapsed_seconds(origin)
  let rss_bytes = current_rss_bytes() catch {
    error => fail_workload(timestamp_seconds, error.message())
  }
  emit_memory(timestamp_seconds, rss_bytes)
}

///|
fn soak_run(options : SoakOptions) -> Unit {
  let origin = @bench.monotonic_clock_start()
  let commands = soak_scene_gradient_commands()
  let renderer = soak_new_renderer() catch {
    error =>
      fail_workload(
        soak_elapsed_seconds(origin),
        "renderer initialization failed: \{error.message()}",
      )
  }
  emit_measured_memory(origin)
  let deadline_microseconds = options.duration_seconds * 1000000.0
  let mut next_memory_seconds = 1.0
  let mut checked_first_frame = false
  while true {
    let frame_start = @bench.monotonic_clock_start()
    renderer.render(commands) catch {
      error =>
        fail_workload(
          soak_elapsed_seconds(origin),
          "real CPU raster render failed: \{error.message()}",
        )
    }
    let frame_microseconds = @bench.monotonic_clock_end(frame_start)
    let frame_ms = frame_microseconds / 1000.0
    let elapsed_microseconds = @bench.monotonic_clock_end(origin)
    let elapsed_seconds = elapsed_microseconds / 1000000.0
    if frame_ms.is_nan() || frame_ms.is_inf() || frame_ms <= 0.0 {
      fail_workload(elapsed_seconds, "render produced non-positive frameMs")
    }
    emit_frame(elapsed_seconds, frame_ms)
    if !checked_first_frame {
      let unsupported = renderer.unsupported_command_count()
      if unsupported != 0 {
        fail_workload(
          elapsed_seconds,
          "renderer reported \{unsupported} unsupported command(s)",
        )
      }
      match renderer.last_frame() {
        Some(frame) =>
          if frame.width() != scene_size_px || frame.height() != scene_size_px {
            fail_workload(
              elapsed_seconds,
              "renderer presented \{frame.width()}x\{frame.height()}, expected " +
              "\{scene_size_px}x\{scene_size_px}",
            )
          }
        None =>
          fail_workload(elapsed_seconds, "renderer produced no pixel frame")
      }
      if renderer.present_count() <= 0 {
        fail_workload(
          elapsed_seconds, "renderer recorded no CPU raster present",
        )
      }
      checked_first_frame = true
    }
    if elapsed_seconds >= next_memory_seconds {
      emit_measured_memory(origin)
      next_memory_seconds = elapsed_seconds + 1.0
    }
    if elapsed_microseconds >= deadline_microseconds {
      break
    }
  }
  emit_measured_memory(origin)
}

///|
fn main {
  let options = soak_parse_options(@env.args()) catch {
    error => {
      eprintln("bounded soak workload: \{error.message()}")
      eprintln(soak_usage())
      @env.exit(2)
    }
  }
  soak_run(options)
}
