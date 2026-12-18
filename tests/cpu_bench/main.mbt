///|
suberror CpuBenchError {
  CpuBenchError(String)
}

///|
let cpu_bench_schema_version : Int32 = 1

///|
let cpu_bench_scene_size_px : Int32 = 512

///|
struct CpuBenchOptions {
  mut iterations : Int32
  mut warmup : Int32
  mut samples : Int32
  mut json_out : String?
  mut md_out : String?
  mut compare_baseline : String?
}

///|
struct CpuBenchStatistics {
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
struct CpuBenchSceneResult {
  id : String
  description : String
  iterations : Int32
  sample_count : Int32
  frame_checksum : String
  unsupported_commands : Int32
  statistics : CpuBenchStatistics
}

///|
fn cpu_bench_usage() -> String {
  "usage: moon run tests/cpu_bench --target native -- [options]\n" +
  "  --iterations <n>       render iterations per measured sample (default 1)\n" +
  "  --samples <n>          measured samples per scene (default 7, minimum 5)\n" +
  "  --warmup <n>           untimed warmup iterations (default 1)\n" +
  "  --json-out <path>      write the machine-readable report\n" +
  "  --md-out <path>        write the compact Markdown table\n" +
  "  --compare-baseline <path>\n" +
  "                         compare against a checked-in baseline\n" +
  "  --smoke                reduced CI run (1 iteration, 5 samples, 1 warmup)"
}

///|
fn cpu_bench_parse_positive(value : String, flag : String) -> Int32 raise {
  let parsed = @string.parse_int(value) catch {
    _ => raise CpuBenchError("invalid integer for \{flag}: \{value}")
  }
  if parsed <= 0 {
    raise CpuBenchError("\{flag} must be greater than zero")
  }
  parsed
}

///|
fn cpu_bench_parse_options(args : Array[String]) -> CpuBenchOptions raise {
  let options = {
    iterations: 1,
    warmup: 1,
    samples: 7,
    json_out: None,
    md_out: None,
    compare_baseline: None,
  }
  let mut index = 1
  while index < args.length() {
    match args[index] {
      "--iterations" => {
        guard index + 1 < args.length() else {
          raise CpuBenchError("--iterations requires a value")
        }
        options.iterations = cpu_bench_parse_positive(
          args[index + 1],
          "--iterations",
        )
        index = index + 2
      }
      "--samples" => {
        guard index + 1 < args.length() else {
          raise CpuBenchError("--samples requires a value")
        }
        options.samples = cpu_bench_parse_positive(args[index + 1], "--samples")
        index = index + 2
      }
      "--warmup" => {
        guard index + 1 < args.length() else {
          raise CpuBenchError("--warmup requires a value")
        }
        options.warmup = cpu_bench_parse_positive(args[index + 1], "--warmup")
        index = index + 2
      }
      "--json-out" => {
        guard index + 1 < args.length() else {
          raise CpuBenchError("--json-out requires a path")
        }
        options.json_out = Some(args[index + 1])
        index = index + 2
      }
      "--md-out" => {
        guard index + 1 < args.length() else {
          raise CpuBenchError("--md-out requires a path")
        }
        options.md_out = Some(args[index + 1])
        index = index + 2
      }
      "--compare-baseline" => {
        guard index + 1 < args.length() else {
          raise CpuBenchError("--compare-baseline requires a path")
        }
        options.compare_baseline = Some(args[index + 1])
        index = index + 2
      }
      "--smoke" => {
        options.iterations = 1
        options.samples = 5
        options.warmup = 1
        index = index + 1
      }
      "--help" | "-h" => {
        println(cpu_bench_usage())
        @env.exit(0)
      }
      _ =>
        raise CpuBenchError(
          "unknown argument: \{args[index]}\n\{cpu_bench_usage()}",
        )
    }
  }
  if options.samples < 5 {
    raise CpuBenchError("--samples must be at least 5")
  }
  options
}

///|
fn cpu_bench_new_renderer() -> @moui_sun_renderer.SunRasterRenderer raise {
  @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(
        width=cpu_bench_scene_size_px.to_double(),
        height=cpu_bench_scene_size_px.to_double(),
      ),
      scale_factor=1.0,
    ),
    @moui_sun_renderer.SunPresentTarget::new(description="moui-sun-cpu-bench", present=_ => {
      true
    }),
  )
}

///|
fn cpu_bench_render_batch(
  renderer : @moui_sun_renderer.SunRasterRenderer,
  commands : Array[@core.DrawCommand],
  iterations : Int32,
) -> Unit raise {
  for _ in 0..<iterations {
    renderer.render(commands)
  }
}

///|
fn cpu_bench_measure_batch(
  renderer : @moui_sun_renderer.SunRasterRenderer,
  commands : Array[@core.DrawCommand],
  iterations : Int32,
) -> Double raise {
  let start = @bench.monotonic_clock_start()
  cpu_bench_render_batch(renderer, commands, iterations)
  @bench.monotonic_clock_end(start) / 1000.0
}

///|
fn cpu_bench_median(sorted : Array[Double]) -> Double {
  let count = sorted.length()
  if count % 2 == 1 {
    sorted[count / 2]
  } else {
    (sorted[count / 2 - 1] + sorted[count / 2]) / 2.0
  }
}

///|
fn cpu_bench_percentile_nearest_rank(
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
fn cpu_bench_statistics(
  batch_samples_ms : Array[Double],
  iterations : Int32,
) -> CpuBenchStatistics {
  let samples_ms = batch_samples_ms.map(ms => ms / iterations.to_double())
  let sorted = samples_ms.copy()
  sorted.sort()
  let median = cpu_bench_median(sorted)
  let mut total = 0.0
  for sample in samples_ms {
    total = total + sample
  }
  {
    median_ms: median,
    p95_ms: cpu_bench_percentile_nearest_rank(sorted, 0.95),
    min_ms: sorted[0],
    max_ms: sorted[sorted.length() - 1],
    mean_ms: total / samples_ms.length().to_double(),
    total_elapsed_ms: total,
    iterations_per_second: 1000.0 / median,
    samples_ms,
  }
}

///|
fn cpu_bench_frame_checksum(frame : @moui_sun_renderer.SunPixelFrame) -> String {
  let bytes = frame.bytes()
  let mut hash : UInt32 = 2166136261U
  for index in 0..<bytes.length() {
    hash = (hash ^ bytes[index].to_uint()) * 16777619U
  }
  "fnv1a32:\{hash}"
}

///|
fn cpu_bench_run_scene(
  scene : CpuBenchScene,
  options : CpuBenchOptions,
) -> CpuBenchSceneResult raise {
  let renderer = cpu_bench_new_renderer()
  cpu_bench_render_batch(renderer, scene.commands, options.warmup)
  let batch_samples_ms : Array[Double] = []
  for _ in 0..<options.samples {
    batch_samples_ms.push(
      cpu_bench_measure_batch(renderer, scene.commands, options.iterations),
    )
  }
  let frame = match renderer.last_frame() {
    Some(frame) => frame
    None => raise CpuBenchError("scene \{scene.id} never presented a frame")
  }
  let unsupported_commands = renderer.unsupported_command_count()
  guard unsupported_commands == 0 else {
    raise CpuBenchError(
      "scene \{scene.id} produced \{unsupported_commands} unsupported command(s)",
    )
  }
  guard frame.width() == cpu_bench_scene_size_px &&
    frame.height() == cpu_bench_scene_size_px else {
    raise CpuBenchError(
      "scene \{scene.id} presented \{frame.width()}x\{frame.height()}, " +
      "expected \{cpu_bench_scene_size_px}x\{cpu_bench_scene_size_px}",
    )
  }
  let statistics = cpu_bench_statistics(batch_samples_ms, options.iterations)
  guard !statistics.median_ms.is_nan() &&
    !statistics.p95_ms.is_nan() &&
    !statistics.min_ms.is_nan() &&
    !statistics.max_ms.is_nan() else {
    raise CpuBenchError("scene \{scene.id} produced a NaN timing sample")
  }
  {
    id: scene.id,
    description: scene.description,
    iterations: options.iterations,
    sample_count: statistics.samples_ms.length(),
    frame_checksum: cpu_bench_frame_checksum(frame),
    unsupported_commands,
    statistics,
  }
}

///|
fn cpu_bench_statistics_json(statistics : CpuBenchStatistics) -> @json.Json {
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
fn cpu_bench_scene_result_json(result : CpuBenchSceneResult) -> @json.Json {
  @json.Json::object({
    "id": @json.Json::string(result.id),
    "description": @json.Json::string(result.description),
    "size": @json.Json::object({
      "width": @json.Json::number(cpu_bench_scene_size_px.to_double()),
      "height": @json.Json::number(cpu_bench_scene_size_px.to_double()),
    }),
    "iterations": @json.Json::number(result.iterations.to_double()),
    "sample_count": @json.Json::number(result.sample_count.to_double()),
    "frame_checksum": @json.Json::string(result.frame_checksum),
    "unsupported_commands": @json.Json::number(
      result.unsupported_commands.to_double(),
    ),
    "statistics": cpu_bench_statistics_json(result.statistics),
  })
}

///|
fn cpu_bench_report_json(
  results : Array[CpuBenchSceneResult],
  options : CpuBenchOptions,
) -> @json.Json {
  @json.Json::object({
    "schema_version": @json.Json::number(cpu_bench_schema_version.to_double()),
    "kind": @json.Json::string("moui-sun-cpu-bench"),
    "git_sha": @json.Json::string(cpu_bench_git_sha()),
    "host_os": @json.Json::string(cpu_bench_host_os()),
    "host_arch": @json.Json::string(cpu_bench_host_arch()),
    "methodology": @json.Json::object({
      "scene_width": @json.Json::number(cpu_bench_scene_size_px.to_double()),
      "scene_height": @json.Json::number(cpu_bench_scene_size_px.to_double()),
      "scale_factor": @json.Json::number(1.0),
      "warmup_iterations": @json.Json::number(options.warmup.to_double()),
      "measured_samples": @json.Json::number(options.samples.to_double()),
      "iterations_per_sample": @json.Json::number(
        options.iterations.to_double(),
      ),
      "clock": @json.Json::string("moonbitlang/core/bench monotonic clock"),
      "statistic": @json.Json::string(
        "per-iteration median of measured samples",
      ),
    }),
    "scenes": @json.Json::array(results.map(cpu_bench_scene_result_json)),
  })
}

///|
fn cpu_bench_format_ms(value : Double) -> String {
  let text = value.to_string()
  text
}

///|
fn cpu_bench_report_markdown(
  results : Array[CpuBenchSceneResult],
  options : CpuBenchOptions,
) -> String {
  let lines : Array[String] = [
    "# Sun CPU benchmark",
    "",
    "Fixed \\(\{cpu_bench_scene_size_px}x\{cpu_bench_scene_size_px}\\) scenes, " +
    "\{options.warmup} warmup iteration(s), \{options.samples} measured samples, " +
    "\{options.iterations} iteration(s) per sample.",
    "",
    "| scene | median ms | p95 ms | min ms | max ms | iter/s | checksum |",
    "| --- | ---: | ---: | ---: | ---: | ---: | --- |",
  ]
  for result in results {
    let stats = result.statistics
    lines.push(
      "| \{result.id} | \{cpu_bench_format_ms(stats.median_ms)} | " +
      "\{cpu_bench_format_ms(stats.p95_ms)} | " +
      "\{cpu_bench_format_ms(stats.min_ms)} | " +
      "\{cpu_bench_format_ms(stats.max_ms)} | " +
      "\{stats.iterations_per_second.to_string()} | " +
      "\{result.frame_checksum} |",
    )
  }
  lines.join("\n") + "\n"
}

///|
fn cpu_bench_json_number(
  object : Map[String, @json.Json],
  key : String,
) -> Double? {
  match object.get(key) {
    Some(@json.Json::Number(value, ..)) => Some(value)
    _ => None
  }
}

///|
fn cpu_bench_json_string(
  object : Map[String, @json.Json],
  key : String,
) -> String? {
  match object.get(key) {
    Some(@json.Json::String(value)) => Some(value)
    _ => None
  }
}

///|
fn cpu_bench_json_object(
  object : Map[String, @json.Json],
  key : String,
) -> Map[String, @json.Json]? {
  match object.get(key) {
    Some(@json.Json::Object(value)) => Some(value)
    _ => None
  }
}

///|
fn cpu_bench_json_array(
  object : Map[String, @json.Json],
  key : String,
) -> Array[@json.Json]? {
  match object.get(key) {
    Some(@json.Json::Array(value)) => Some(value)
    _ => None
  }
}

///|
struct CpuBenchBaselineScene {
  median_ms : Double
  frame_checksum : String?
}

///|
fn cpu_bench_parse_baseline(
  path : String,
) -> Result[Map[String, CpuBenchBaselineScene], String] {
  let text = @fs.read_file_to_string(path) catch {
    _ => return Err("cannot read baseline \{path}")
  }
  let document = @json.parse(text) catch {
    error => return Err("cannot parse baseline \{path}: \{error}")
  }
  let root = match document {
    @json.Json::Object(value) => value
    _ => return Err("baseline root is not a JSON object")
  }
  let scenes = match cpu_bench_json_array(root, "scenes") {
    Some(value) => value
    None => return Err("baseline has no scenes array")
  }
  let parsed : Map[String, CpuBenchBaselineScene] = Map([])
  for scene_json in scenes {
    let scene = match scene_json {
      @json.Json::Object(value) => value
      _ => return Err("baseline scene is not a JSON object")
    }
    let id = match cpu_bench_json_string(scene, "id") {
      Some(value) => value
      None => return Err("baseline scene has no string id")
    }
    let statistics = match cpu_bench_json_object(scene, "statistics") {
      Some(value) => value
      None => return Err("baseline scene \{id} has no statistics object")
    }
    let median = match cpu_bench_json_number(statistics, "median_ms") {
      Some(value) => value
      None => return Err("baseline scene \{id} has no numeric median_ms")
    }
    if median.is_nan() || median <= 0.0 {
      return Err("baseline scene \{id} has an invalid median_ms")
    }
    let checksum = cpu_bench_json_string(scene, "frame_checksum")
    parsed.set(id, { median_ms: median, frame_checksum: checksum, })
  }
  Ok(parsed)
}

///|
fn cpu_bench_compare(
  results : Array[CpuBenchSceneResult],
  baseline_path : String,
) -> Bool {
  let baseline = match cpu_bench_parse_baseline(baseline_path) {
    Ok(value) => value
    Err(message) => {
      println("cpu bench compare: \{message}")
      return false
    }
  }
  let mut correct = true
  for result in results {
    match baseline.get(result.id) {
      Some(reference) => {
        if result.frame_checksum != reference.frame_checksum.unwrap_or("") {
          println(
            "cpu bench compare: \{result.id}: frame checksum differs from baseline",
          )
          correct = false
        }
        let stats = result.statistics
        let invalid_stats = stats.median_ms.is_nan() ||
          stats.p95_ms.is_nan() ||
          stats.iterations_per_second.is_nan()
        if invalid_stats {
          println("cpu bench compare: \{result.id}: NaN statistic")
          correct = false
        } else {
          let ratio = stats.median_ms / reference.median_ms
          println(
            "cpu bench compare: \{result.id}: " +
            "baseline=\{cpu_bench_format_ms(reference.median_ms)} ms, " +
            "current=\{cpu_bench_format_ms(stats.median_ms)} ms, " +
            "ratio=\{ratio.to_string()}",
          )
        }
      }
      None => {
        println("cpu bench compare: \{result.id}: missing from baseline")
        correct = false
      }
    }
  }
  correct
}

///|
fn cpu_bench_run(options : CpuBenchOptions) -> Bool raise {
  let scenes = cpu_bench_scenes()
  let results : Array[CpuBenchSceneResult] = []
  println(
    "cpu bench: \{scenes.length()} scenes, \{cpu_bench_scene_size_px}x" +
    "\{cpu_bench_scene_size_px}, warmup=\{options.warmup}, " +
    "samples=\{options.samples}, iterations=\{options.iterations}",
  )
  for scene in scenes {
    let result = cpu_bench_run_scene(scene, options)
    results.push(result)
    println(
      "  \{result.id}: median=\{cpu_bench_format_ms(result.statistics.median_ms)} ms, " +
      "p95=\{cpu_bench_format_ms(result.statistics.p95_ms)} ms, " +
      "iter/s=\{result.statistics.iterations_per_second.to_string()}",
    )
  }
  match options.json_out {
    Some(path) => {
      let report = cpu_bench_report_json(results, options)
      @fs.write_string_to_file(path, report.stringify(indent=2) + "\n")
      println("cpu bench: wrote JSON report to \{path}")
    }
    None => ()
  }
  match options.md_out {
    Some(path) => {
      @fs.write_string_to_file(
        path,
        cpu_bench_report_markdown(results, options),
      )
      println("cpu bench: wrote Markdown report to \{path}")
    }
    None => ()
  }
  match options.compare_baseline {
    Some(path) => cpu_bench_compare(results, path)
    None => true
  }
}

///|
fn main {
  let options = cpu_bench_parse_options(@env.args()) catch {
    error => {
      println("cpu bench: \{error}")
      @env.exit(1)
    }
  }
  let ok = cpu_bench_run(options) catch {
    error => {
      println("cpu bench failed: \{error}")
      false
    }
  }
  if !ok {
    @env.exit(1)
  }
}
