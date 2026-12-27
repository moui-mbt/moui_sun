///|
suberror CpuiPairedError {
  CpuiPairedError(String)
}

///|
let cpui_paired_schema_version : Int32 = 1

///|
let cpui_paired_scene_size_px : Int32 = 512

///|
let cpui_paired_gate_ratio : Double = 1.1

///|
struct CpuiPairedOptions {
  mut correctness_only : Bool
  mut iterations : Int32
  mut warmup : Int32
  mut samples : Int32
  mut rounds : Int32
  mut order : String
  mut json_out : String?
  mut cpui_out : String?
  mut cpui_render : String?
  mut cpui_render2 : String?
  mut sun_render : String?
  mut sun_render2 : String?
}

///|
struct CpuiPairedStatistics {
  median_ms : Double
  p95_ms : Double
  min_ms : Double
  max_ms : Double
  mean_ms : Double
  total_elapsed_ms : Double
  iterations_per_second : Double
  samples_ms : Array[Double]
}

///|
struct CpuiPairedSceneResult {
  id : String
  description : String
  iterations : Int32
  sample_count : Int32
  frame_checksum : String
  repeat_checksum : String
  distinct_colors : Int32
  nonclear_pixels : Int32
  unsupported_commands : Int32
  statistics : CpuiPairedStatistics
}

///|
fn cpui_paired_usage() -> String {
  "usage: moon run --release tests/cpui_paired --target native -- [options]\n" +
  "  --iterations <n>   render iterations per measured sample (default 1)\n" +
  "  --samples <n>      measured samples per scene (default 7, minimum 7)\n" +
  "  --warmup <n>       untimed warmup iterations (default 1)\n" +
  "  --rounds <n>       interleaved paired rounds (default 3)\n" +
  "  --order <sun-first|cpui-first>  first side in every round (default sun-first)\n" +
  "  --json-out <path>  write the machine-readable paired report\n" +
  "  --cpui-out <path>  CPUI bench report produced by the same protocol\n" +
  "  --cpui-render <path> CPUI correctness render report (run 1)\n" +
  "  --cpui-render2 <path> CPUI correctness render report (run 2)\n" +
  "  --sun-render <path>   Sun correctness render report (run 1)\n" +
  "  --sun-render2 <path>  Sun correctness render report (run 2)\n" +
  "  --correctness-only  run only the correctness gate (no timing)"
}

///|
fn cpui_paired_parse_positive(value : String, flag : String) -> Int32 raise {
  let parsed = @string.parse_int(value) catch {
    _ => raise CpuiPairedError("invalid integer for \{flag}: \{value}")
  }
  if parsed <= 0 {
    raise CpuiPairedError("\{flag} must be greater than zero")
  }
  parsed
}

///|
fn cpui_paired_parse_options(args : Array[String]) -> CpuiPairedOptions raise {
  let options = {
    correctness_only: false,
    iterations: 1,
    warmup: 1,
    samples: 7,
    rounds: 3,
    order: "sun-first",
    json_out: None,
    cpui_out: None,
    cpui_render: None,
    cpui_render2: None,
    sun_render: None,
    sun_render2: None,
  }
  let mut index = 1
  while index < args.length() {
    match args[index] {
      "--iterations" => {
        guard index + 1 < args.length() else {
          raise CpuiPairedError("--iterations requires a value")
        }
        options.iterations = cpui_paired_parse_positive(
          args[index + 1],
          "--iterations",
        )
        index = index + 2
      }
      "--samples" => {
        guard index + 1 < args.length() else {
          raise CpuiPairedError("--samples requires a value")
        }
        options.samples = cpui_paired_parse_positive(
          args[index + 1],
          "--samples",
        )
        index = index + 2
      }
      "--warmup" => {
        guard index + 1 < args.length() else {
          raise CpuiPairedError("--warmup requires a value")
        }
        options.warmup = cpui_paired_parse_positive(args[index + 1], "--warmup")
        index = index + 2
      }
      "--rounds" => {
        guard index + 1 < args.length() else {
          raise CpuiPairedError("--rounds requires a value")
        }
        options.rounds = cpui_paired_parse_positive(args[index + 1], "--rounds")
        index = index + 2
      }
      "--order" => {
        guard index + 1 < args.length() else {
          raise CpuiPairedError("--order requires a value")
        }
        match args[index + 1] {
          "sun-first" | "cpui-first" => options.order = args[index + 1]
          other => raise CpuiPairedError("invalid --order: \{other}")
        }
        index = index + 2
      }
      "--json-out" => {
        guard index + 1 < args.length() else {
          raise CpuiPairedError("--json-out requires a path")
        }
        options.json_out = Some(args[index + 1])
        index = index + 2
      }
      "--cpui-out" => {
        guard index + 1 < args.length() else {
          raise CpuiPairedError("--cpui-out requires a path")
        }
        options.cpui_out = Some(args[index + 1])
        index = index + 2
      }
      "--cpui-render" => {
        guard index + 1 < args.length() else {
          raise CpuiPairedError("--cpui-render requires a path")
        }
        options.cpui_render = Some(args[index + 1])
        index = index + 2
      }
      "--cpui-render2" => {
        guard index + 1 < args.length() else {
          raise CpuiPairedError("--cpui-render2 requires a path")
        }
        options.cpui_render2 = Some(args[index + 1])
        index = index + 2
      }
      "--sun-render" => {
        guard index + 1 < args.length() else {
          raise CpuiPairedError("--sun-render requires a path")
        }
        options.sun_render = Some(args[index + 1])
        index = index + 2
      }
      "--sun-render2" => {
        guard index + 1 < args.length() else {
          raise CpuiPairedError("--sun-render2 requires a path")
        }
        options.sun_render2 = Some(args[index + 1])
        index = index + 2
      }
      "--correctness-only" => {
        options.correctness_only = true
        index = index + 1
      }
      "--help" | "-h" => {
        println(cpui_paired_usage())
        @env.exit(0)
      }
      _ =>
        raise CpuiPairedError(
          "unknown argument: \{args[index]}\n\{cpui_paired_usage()}",
        )
    }
  }
  if options.samples < 7 {
    raise CpuiPairedError(
      "--samples must be at least 7 for the paired protocol",
    )
  }
  if options.warmup < 1 {
    raise CpuiPairedError("--warmup must be at least 1")
  }
  if options.rounds < 1 {
    raise CpuiPairedError("--rounds must be at least 1")
  }
  if options.iterations != 1 {
    raise CpuiPairedError(
      "--iterations must be 1 for the paired protocol (one frame per sample)",
    )
  }
  options
}

///|
fn cpui_paired_rect(
  x : Double,
  y : Double,
  w : Double,
  h : Double,
) -> @core.Rect {
  @core.Rect::new(x~, y~, width=w, height=h)
}

///|
fn cpui_paired_rounded(
  x : Double,
  y : Double,
  w : Double,
  h : Double,
  radius : Double,
) -> @core.RoundedRect {
  @core.RoundedRect::new(
    rect=@core.Rect::new(x~, y~, width=w, height=h),
    radius~,
  )
}

///|
fn cpui_paired_scene_rect() -> Array[@core.DrawCommand] {
  let commands : Array[@core.DrawCommand] = [
    @core.DrawCommand::Clear(@core.Color::rgba(r=0.97, g=0.98, b=1.0)),
  ]
  for row in 0..<8 {
    for column in 0..<8 {
      let x = 8.0 + column.to_double() * 64.0
      let y = 8.0 + row.to_double() * 64.0
      if (row + column) % 3 == 0 {
        commands.push(
          @core.DrawCommand::FillRect(
            cpui_paired_rect(x, y, 56.0, 56.0),
            @core.Color::rgba(r=0.18, g=0.42, b=0.86, a=0.72),
          ),
        )
      } else {
        commands.push(
          @core.DrawCommand::FillRect(
            cpui_paired_rect(x, y, 56.0, 56.0),
            @core.Color::rgba(r=0.92, g=0.52, b=0.16),
          ),
        )
      }
    }
  }
  commands
}

///|
fn cpui_paired_scene_rounded() -> Array[@core.DrawCommand] {
  let commands : Array[@core.DrawCommand] = [
    @core.DrawCommand::Clear(@core.Color::rgba(r=0.95, g=0.96, b=0.98)),
  ]
  for row in 0..<6 {
    for column in 0..<6 {
      let x = 10.0 + column.to_double() * 82.0
      let y = 10.0 + row.to_double() * 82.0
      let radius = 10.0 + ((row + column) % 4).to_double() * 4.0
      if (row + column) % 2 == 0 {
        commands.push(
          @core.DrawCommand::FillRoundedRect(
            cpui_paired_rounded(x, y, 74.0, 74.0, radius),
            @core.Color::rgba(r=0.86, g=0.27, b=0.24, a=0.85),
          ),
        )
      } else {
        commands.push(
          @core.DrawCommand::FillRoundedRect(
            cpui_paired_rounded(x, y, 74.0, 74.0, radius),
            @core.Color::rgba(r=0.15, g=0.65, b=0.34, a=0.9),
          ),
        )
      }
      if (row + column) % 4 == 0 {
        commands.push(
          @core.DrawCommand::StrokeRoundedRect(
            cpui_paired_rounded(x, y, 74.0, 74.0, radius),
            @core.Color::rgba(r=0.12, g=0.18, b=0.32, a=0.8),
            2.0,
          ),
        )
      }
    }
  }
  commands
}

///|
fn cpui_paired_scene_clip() -> Array[@core.DrawCommand] {
  let commands : Array[@core.DrawCommand] = [
    @core.DrawCommand::Clear(@core.Color::rgba(r=0.96, g=0.97, b=0.99)),
  ]
  for band in 0..<4 {
    let x = 8.0 + band.to_double() * 124.0
    commands.push(
      @core.DrawCommand::PushClip(cpui_paired_rect(x, 8.0, 116.0, 496.0)),
    )
    for index in 0..<18 {
      let y = 12.0 + index.to_double() * 28.0
      commands.push(
        @core.DrawCommand::FillRoundedRect(
          cpui_paired_rounded(x - 24.0, y, 164.0, 22.0, 11.0),
          @core.Color::rgba(r=0.2, g=0.48, b=0.8, a=0.75),
        ),
      )
    }
    commands.push(@core.DrawCommand::PopClip)
  }
  commands
}

///|
struct CpuiPairedScene {
  id : String
  description : String
  build : () -> Array[@core.DrawCommand]
}

///|
fn cpui_paired_scenes() -> Array[CpuiPairedScene] {
  [
    {
      id: "rect",
      description: "clear plus a 64-cell opaque/translucent FillRect grid",
      build: cpui_paired_scene_rect,
    },
    {
      id: "rounded",
      description: "36 rounded fills with mixed fills and one stroked ring",
      build: cpui_paired_scene_rounded,
    },
    {
      id: "clip",
      description: "four narrow clip bands over 72 oversized rounded rows",
      build: cpui_paired_scene_clip,
    },
  ]
}

///|
fn cpui_paired_new_renderer() -> @moui_sun_renderer.SunRasterRenderer raise {
  @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(
        width=cpui_paired_scene_size_px.to_double(),
        height=cpui_paired_scene_size_px.to_double(),
      ),
      scale_factor=1.0,
    ),
    @moui_sun_renderer.SunPresentTarget::new(
      description="moui-sun-cpui-paired",
      present=_ => true,
    ),
  )
}

///|
fn cpui_paired_render_batch(
  renderer : @moui_sun_renderer.SunRasterRenderer,
  iterations : Int32,
  build : () -> Array[@core.DrawCommand],
) -> Unit raise {
  for _ in 0..<iterations {
    renderer.render(build())
  }
}

///|
fn cpui_paired_measure_batch(
  renderer : @moui_sun_renderer.SunRasterRenderer,
  iterations : Int32,
  build : () -> Array[@core.DrawCommand],
) -> Double raise {
  let start = @bench.monotonic_clock_start()
  cpui_paired_render_batch(renderer, iterations, build)
  @bench.monotonic_clock_end(start) / 1000.0
}

///|
fn cpui_paired_median(sorted : Array[Double]) -> Double {
  let count = sorted.length()
  if count % 2 == 1 {
    sorted[count / 2]
  } else {
    (sorted[count / 2 - 1] + sorted[count / 2]) / 2.0
  }
}

///|
fn cpui_paired_percentile_nearest_rank(
  sorted : Array[Double],
  percentile : Double,
) -> Double {
  let rank = (percentile * sorted.length().to_double()).ceil().to_int()
  let index = if rank < 1 {
    0
  } else if rank > sorted.length() {
    sorted.length() - 1
  } else {
    rank - 1
  }
  sorted[index]
}

///|
fn cpui_paired_statistics(
  batch_samples_ms : Array[Double],
  iterations : Int32,
) -> CpuiPairedStatistics {
  let samples_ms = batch_samples_ms.map(ms => ms / iterations.to_double())
  let sorted = samples_ms.copy()
  sorted.sort()
  let median = cpui_paired_median(sorted)
  let mut total = 0.0
  for sample in samples_ms {
    total = total + sample
  }
  {
    median_ms: median,
    p95_ms: cpui_paired_percentile_nearest_rank(sorted, 0.95),
    min_ms: sorted[0],
    max_ms: sorted[sorted.length() - 1],
    mean_ms: total / samples_ms.length().to_double(),
    total_elapsed_ms: total,
    iterations_per_second: 1000.0 / median,
    samples_ms,
  }
}

///|
fn cpui_paired_frame_checksum(
  frame : @moui_sun_renderer.SunPixelFrame,
) -> String {
  let bytes = frame.bytes()
  let mut hash : UInt32 = 2166136261U
  for index in 0..<bytes.length() {
    hash = (hash ^ bytes[index].to_uint()) * 16777619U
  }
  "fnv1a32:\{hash}"
}

///|
fn cpui_paired_count_distinct_colors(
  frame : @moui_sun_renderer.SunPixelFrame,
) -> Int32 {
  let pixels = frame.pixels()
  let seen : Map[UInt32, Unit] = Map([])
  let pixel_count = pixels.length() / 4
  for index in 0..<pixel_count {
    let key = pixels[index * 4].to_uint() * 16777216U +
      pixels[index * 4 + 1].to_uint() * 65536U +
      pixels[index * 4 + 2].to_uint() * 256U +
      pixels[index * 4 + 3].to_uint()
    seen.set(key, ())
  }
  seen.length().to_int()
}

///|
fn cpui_paired_count_nonclear_pixels(
  frame : @moui_sun_renderer.SunPixelFrame,
  clear : FixedArray[Byte],
) -> Int32 {
  let pixels = frame.pixels()
  let mut count = 0
  let pixel_count = pixels.length() / 4
  for index in 0..<pixel_count {
    if pixels[index * 4] != clear[0] ||
      pixels[index * 4 + 1] != clear[1] ||
      pixels[index * 4 + 2] != clear[2] ||
      pixels[index * 4 + 3] != clear[3] {
      count = count + 1
    }
  }
  count
}

///|
fn cpui_paired_clear_bytes(scene_id : String) -> FixedArray[Byte] {
  match scene_id {
    "rect" =>
      [(247).to_byte(), (250).to_byte(), (255).to_byte(), (255).to_byte()]
    "rounded" =>
      [(242).to_byte(), (245).to_byte(), (250).to_byte(), (255).to_byte()]
    "clip" =>
      [(245).to_byte(), (247).to_byte(), (252).to_byte(), (255).to_byte()]
    _ => [(255).to_byte(), (255).to_byte(), (255).to_byte(), (255).to_byte()]
  }
}

///|
struct CpuiPairedCorrectness {
  frame_checksum : String
  repeat_checksum : String
  distinct_colors : Int32
  nonclear_pixels : Int32
  unsupported_commands : Int32
}

///|
fn cpui_paired_check_scene(
  scene : CpuiPairedScene,
  options : CpuiPairedOptions,
) -> CpuiPairedCorrectness raise {
  let renderer = cpui_paired_new_renderer()
  cpui_paired_render_batch(renderer, options.warmup, scene.build)
  let first_frame = match renderer.last_frame() {
    Some(frame) => frame
    None => raise CpuiPairedError("scene \{scene.id} never presented a frame")
  }
  let first_checksum = cpui_paired_frame_checksum(first_frame)
  let distinct_colors = cpui_paired_count_distinct_colors(first_frame)
  let nonclear_pixels = cpui_paired_count_nonclear_pixels(
    first_frame,
    cpui_paired_clear_bytes(scene.id),
  )
  cpui_paired_render_batch(renderer, 1, scene.build)
  let repeat_frame = match renderer.last_frame() {
    Some(frame) => frame
    None =>
      raise CpuiPairedError("scene \{scene.id} never presented a repeat frame")
  }
  let repeat_checksum = cpui_paired_frame_checksum(repeat_frame)
  guard first_checksum == repeat_checksum else {
    raise CpuiPairedError(
      "scene \{scene.id} is not deterministic: \{first_checksum} != \{repeat_checksum}",
    )
  }
  guard first_frame.width() == cpui_paired_scene_size_px &&
    first_frame.height() == cpui_paired_scene_size_px else {
    raise CpuiPairedError(
      "scene \{scene.id} presented \{first_frame.width()}x\{first_frame.height()}, " +
      "expected \{cpui_paired_scene_size_px}x\{cpui_paired_scene_size_px}",
    )
  }
  let unsupported_commands = renderer.unsupported_command_count()
  guard unsupported_commands == 0 else {
    raise CpuiPairedError(
      "scene \{scene.id} produced \{unsupported_commands} unsupported command(s)",
    )
  }
  guard nonclear_pixels > 0 else {
    raise CpuiPairedError("scene \{scene.id} produced a blank frame")
  }
  guard distinct_colors >= 2 else {
    raise CpuiPairedError(
      "scene \{scene.id} has only \{distinct_colors} distinct colours",
    )
  }
  {
    frame_checksum: first_checksum,
    repeat_checksum,
    distinct_colors,
    nonclear_pixels,
    unsupported_commands,
  }
}

///|
fn cpui_paired_run_scene(
  scene : CpuiPairedScene,
  options : CpuiPairedOptions,
) -> CpuiPairedSceneResult raise {
  let check = cpui_paired_check_scene(scene, options)
  let renderer = cpui_paired_new_renderer()
  cpui_paired_render_batch(renderer, options.warmup, scene.build)
  let batch_samples_ms : Array[Double] = []
  for _ in 0..<options.samples {
    batch_samples_ms.push(
      cpui_paired_measure_batch(renderer, options.iterations, scene.build),
    )
  }
  let statistics = cpui_paired_statistics(batch_samples_ms, options.iterations)
  guard !statistics.median_ms.is_nan() && !statistics.p95_ms.is_nan() else {
    raise CpuiPairedError("scene \{scene.id} produced a NaN timing sample")
  }
  {
    id: scene.id,
    description: scene.description,
    iterations: options.iterations,
    sample_count: statistics.samples_ms.length(),
    frame_checksum: check.frame_checksum,
    repeat_checksum: check.repeat_checksum,
    distinct_colors: check.distinct_colors,
    nonclear_pixels: check.nonclear_pixels,
    unsupported_commands: check.unsupported_commands,
    statistics,
  }
}

///|
fn cpui_paired_correctness_report_json(
  checks : Array[(CpuiPairedScene, CpuiPairedCorrectness)],
  options : CpuiPairedOptions,
) -> @json.Json {
  @json.Json::object({
    "schema_version": @json.Json::number(cpui_paired_schema_version.to_double()),
    "kind": @json.Json::string("sun-paired-correctness"),
    "git_sha": @json.Json::string(cpui_paired_git_sha()),
    "host_os": @json.Json::string(cpui_paired_host_os()),
    "host_arch": @json.Json::string(cpui_paired_host_arch()),
    "build_mode": @json.Json::string("release"),
    "methodology": @json.Json::object({
      "scene_width": @json.Json::number(cpui_paired_scene_size_px.to_double()),
      "scene_height": @json.Json::number(cpui_paired_scene_size_px.to_double()),
      "scale_factor": @json.Json::number(1.0),
      "warmup": @json.Json::number(options.warmup.to_double()),
      "renderer": @json.Json::string(
        "SunRasterRenderer::render(commands) (retained renderer)",
      ),
    }),
    "scenes": @json.Json::array(
      checks.map(pair => {
        let scene = pair.0
        let check = pair.1
        @json.Json::object({
          "id": @json.Json::string(scene.id),
          "description": @json.Json::string(scene.description),
          "size": @json.Json::object({
            "width": @json.Json::number(cpui_paired_scene_size_px.to_double()),
            "height": @json.Json::number(cpui_paired_scene_size_px.to_double()),
          }),
          "frame_checksum": @json.Json::string(check.frame_checksum),
          "repeat_checksum": @json.Json::string(check.repeat_checksum),
          "distinct_colors": @json.Json::number(
            check.distinct_colors.to_double(),
          ),
          "nonclear_pixels": @json.Json::number(
            check.nonclear_pixels.to_double(),
          ),
          "unsupported_commands": @json.Json::number(
            check.unsupported_commands.to_double(),
          ),
        })
      }),
    ),
  })
}

///|
fn cpui_paired_statistics_json(statistics : CpuiPairedStatistics) -> @json.Json {
  @json.Json::object({
    "median_ms": @json.Json::number(statistics.median_ms),
    "p95_ms": @json.Json::number(statistics.p95_ms),
    "min_ms": @json.Json::number(statistics.min_ms),
    "max_ms": @json.Json::number(statistics.max_ms),
    "mean_ms": @json.Json::number(statistics.mean_ms),
    "elapsed_ms": @json.Json::number(statistics.total_elapsed_ms),
    "iterations_per_second": @json.Json::number(
      statistics.iterations_per_second,
    ),
    "samples_ms": @json.Json::array(
      statistics.samples_ms.map(sample => @json.Json::number(sample)),
    ),
  })
}

///|
fn cpui_paired_scene_result_json(result : CpuiPairedSceneResult) -> @json.Json {
  @json.Json::object({
    "id": @json.Json::string(result.id),
    "description": @json.Json::string(result.description),
    "size": @json.Json::object({
      "width": @json.Json::number(cpui_paired_scene_size_px.to_double()),
      "height": @json.Json::number(cpui_paired_scene_size_px.to_double()),
    }),
    "iterations": @json.Json::number(result.iterations.to_double()),
    "sample_count": @json.Json::number(result.sample_count.to_double()),
    "frame_checksum": @json.Json::string(result.frame_checksum),
    "repeat_checksum": @json.Json::string(result.repeat_checksum),
    "distinct_colors": @json.Json::number(result.distinct_colors.to_double()),
    "nonclear_pixels": @json.Json::number(result.nonclear_pixels.to_double()),
    "unsupported_commands": @json.Json::number(
      result.unsupported_commands.to_double(),
    ),
    "statistics": cpui_paired_statistics_json(result.statistics),
  })
}

///|
fn cpui_paired_read_file(path : String) -> String raise {
  @fs.read_file_to_string(path) catch {
    _ => raise CpuiPairedError("cannot read \{path}")
  }
}

///|
fn cpui_paired_report_json(
  results : Array[CpuiPairedSceneResult],
  options : CpuiPairedOptions,
) -> @json.Json raise {
  let cpui_bench = match options.cpui_out {
    Some(path) =>
      @json.parse(cpui_paired_read_file(path)) catch {
        _ => raise CpuiPairedError("cannot parse CPUI report at \{path}")
      }
    None => @json.Json::string("")
  }
  @json.Json::object({
    "schema_version": @json.Json::number(cpui_paired_schema_version.to_double()),
    "kind": @json.Json::string("moui-sun-cpui-paired"),
    "git_sha": @json.Json::string(cpui_paired_git_sha()),
    "host_os": @json.Json::string(cpui_paired_host_os()),
    "host_arch": @json.Json::string(cpui_paired_host_arch()),
    "build_mode": @json.Json::string("release"),
    "methodology": @json.Json::object({
      "scene_width": @json.Json::number(cpui_paired_scene_size_px.to_double()),
      "scene_height": @json.Json::number(cpui_paired_scene_size_px.to_double()),
      "scale_factor": @json.Json::number(1.0),
      "warmup": @json.Json::number(options.warmup.to_double()),
      "samples": @json.Json::number(options.samples.to_double()),
      "iterations": @json.Json::number(options.iterations.to_double()),
      "rounds": @json.Json::number(options.rounds.to_double()),
      "order": @json.Json::string(options.order),
      "interleaving": @json.Json::string(
        "one warmup per side per round, then 7 samples per side per round, alternating side order per round",
      ),
      "clock": @json.Json::string("moonbitlang/core/bench monotonic clock"),
      "statistic": @json.Json::string(
        "per-iteration median and nearest-rank p95 over per-iteration samples",
      ),
      "sun_renderer": @json.Json::string(
        "SunRasterRenderer::render(commands) (retained renderer, warmup 1)",
      ),
      "cpui_renderer": @json.Json::string(
        "cpui_render::Renderer::offscreen_with + invalidate() before every draw (retained renderer, warmup 1)",
      ),
      "threads": @json.Json::string(
        "Sun: single-threaded native build. CPUI: Renderer::with_threads(1)",
      ),
    }),
    "matched_scenes": @json.Json::array(
      cpui_paired_scenes().map(scene => @json.Json::string(scene.id)),
    ),
    "gate": @json.Json::object({
      "name": @json.Json::string("sun-p95 <= 1.1x cpui-p95"),
      "ratio_threshold": @json.Json::number(cpui_paired_gate_ratio),
    }),
    "correctness": @json.Json::object({
      "cpui_render": @json.Json::string(options.cpui_render.unwrap_or("")),
      "cpui_render2": @json.Json::string(options.cpui_render2.unwrap_or("")),
      "sun_render": @json.Json::string(options.sun_render.unwrap_or("")),
      "sun_render2": @json.Json::string(options.sun_render2.unwrap_or("")),
    }),
    "sun": @json.Json::object({
      "scenes": @json.Json::array(results.map(cpui_paired_scene_result_json)),
    }),
    "cpui_bench": cpui_bench,
  })
}

///|
fn cpui_paired_run(options : CpuiPairedOptions) -> Bool raise {
  let scenes = cpui_paired_scenes()
  let results : Array[CpuiPairedSceneResult] = []
  println(
    "cpui paired: \{scenes.length()} matched scenes, " +
    "\{cpui_paired_scene_size_px}x\{cpui_paired_scene_size_px}, " +
    "warmup=\{options.warmup}, samples=\{options.samples}, " +
    "iterations=\{options.iterations}, rounds=\{options.rounds}, " +
    "order=\{options.order}",
  )
  if options.correctness_only {
    let checks : Array[(CpuiPairedScene, CpuiPairedCorrectness)] = []
    for scene in scenes {
      let check = cpui_paired_check_scene(scene, options)
      checks.push((scene, check))
      println(
        "  \{scene.id}: checksum=\{check.frame_checksum}, " +
        "distinct=\{check.distinct_colors}, nonclear=\{check.nonclear_pixels}",
      )
    }
    match options.json_out {
      Some(path) => {
        let report = cpui_paired_correctness_report_json(checks, options)
        @fs.write_string_to_file(path, report.stringify(indent=2) + "\n")
        println("cpui paired: wrote correctness report to \{path}")
      }
      None => ()
    }
    return true
  }
  for scene in scenes {
    let result = cpui_paired_run_scene(scene, options)
    results.push(result)
    println(
      "  \{result.id}: median=\{result.statistics.median_ms.to_string()} ms, " +
      "p95=\{result.statistics.p95_ms.to_string()} ms, " +
      "checksum=\{result.frame_checksum}, " +
      "distinct=\{result.distinct_colors}, nonclear=\{result.nonclear_pixels}",
    )
  }
  match options.json_out {
    Some(path) => {
      let report = cpui_paired_report_json(results, options)
      @fs.write_string_to_file(path, report.stringify(indent=2) + "\n")
      println("cpui paired: wrote JSON report to \{path}")
    }
    None => ()
  }
  true
}

///|
fn main {
  let options = cpui_paired_parse_options(@env.args()) catch {
    error => {
      println("cpui paired: \{error}")
      @env.exit(1)
    }
  }
  let ok = cpui_paired_run(options) catch {
    error => {
      println("cpui paired failed: \{error}")
      false
    }
  }
  if !ok {
    @env.exit(1)
  }
}
