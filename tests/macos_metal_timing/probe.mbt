///|
/// Fail-closed runtime for the bounded macOS Metal GPU-command timing probe.
///
/// Correctness proof captures run through the existing Metal proof pass before
/// any timed draw. Timed draws mirror the proof pass offscreen and report raw
/// `gpuStartTime`/`gpuEndTime` plus a separate Mach-clock CPU submit window.
/// Present latency is not attempted in this offscreen slice and stays explicit
/// `present-latency-unobserved` with null numeric fields.

///|
fn macos_metal_timing_usage() -> String {
  "usage: moon run tests/macos_metal_timing --target native -- [options]\n" +
  "  --warmup <n>       untimed Metal warmup draws (default 1, 1..8)\n" +
  "  --samples <n>      timed samples per run (default 7, 7..14)\n" +
  "  --runs <n>         full runs (default 2, 2..4)\n" +
  "  --iterations <n>   must be 1\n" +
  "  --deadline-ms <n>  internal deadline budget (default 90000, 1000..120000)\n" +
  "  --json-out <path>  write the machine-readable report"
}

///|
fn macos_metal_timing_parse_bounded_int(
  value : String,
  flag : String,
  min_value : Int32,
  max_value : Int32,
) -> Result[Int32, String] {
  let parsed = @string.parse_int(value) catch {
    _ => return Err("invalid integer for \{flag}: \{value}")
  }
  if parsed < min_value || parsed > max_value {
    return Err(
      "\{flag} must be between \{min_value} and \{max_value}, got \{parsed}",
    )
  }
  Ok(parsed)
}

///|
fn macos_metal_timing_parse_options(
  args : Array[String],
) -> Result[MetalTimingOptions, String] {
  let options : MetalTimingOptions = {
    warmup: 1,
    samples: 7,
    runs: 2,
    iterations: 1,
    deadline_ms: 90000,
    json_out: None,
  }
  let mut index = 1
  while index < args.length() {
    let flag = args[index]
    match flag {
      "--warmup" => {
        if index + 1 >= args.length() {
          return Err("--warmup requires a value")
        }
        let value = match
          macos_metal_timing_parse_bounded_int(
            args[index + 1],
            "--warmup",
            1,
            8,
          ) {
          Ok(value) => value
          Err(message) => return Err(message)
        }
        options.warmup = value
        index = index + 2
      }
      "--samples" => {
        if index + 1 >= args.length() {
          return Err("--samples requires a value")
        }
        let value = match
          macos_metal_timing_parse_bounded_int(
            args[index + 1],
            "--samples",
            7,
            14,
          ) {
          Ok(value) => value
          Err(message) => return Err(message)
        }
        options.samples = value
        index = index + 2
      }
      "--runs" => {
        if index + 1 >= args.length() {
          return Err("--runs requires a value")
        }
        let value = match
          macos_metal_timing_parse_bounded_int(args[index + 1], "--runs", 2, 4) {
          Ok(value) => value
          Err(message) => return Err(message)
        }
        options.runs = value
        index = index + 2
      }
      "--iterations" => {
        if index + 1 >= args.length() {
          return Err("--iterations requires a value")
        }
        let value = match
          macos_metal_timing_parse_bounded_int(
            args[index + 1],
            "--iterations",
            1,
            1,
          ) {
          Ok(value) => value
          Err(message) => return Err(message)
        }
        options.iterations = value
        index = index + 2
      }
      "--deadline-ms" => {
        if index + 1 >= args.length() {
          return Err("--deadline-ms requires a value")
        }
        let value = match
          macos_metal_timing_parse_bounded_int(
            args[index + 1],
            "--deadline-ms",
            1000,
            120000,
          ) {
          Ok(value) => value
          Err(message) => return Err(message)
        }
        options.deadline_ms = value
        index = index + 2
      }
      "--json-out" => {
        if index + 1 >= args.length() {
          return Err("--json-out requires a path")
        }
        if args[index + 1].is_empty() {
          return Err("--json-out requires a non-empty path")
        }
        options.json_out = Some(args[index + 1])
        index = index + 2
      }
      _ => return Err("unknown argument: \{flag} (see usage)")
    }
  }
  Ok(options)
}

///|
fn macos_metal_timing_environment_value(name : String) -> String {
  match @env.get_env_var(name) {
    Some(value) => if value.is_empty() { "unobserved" } else { value }
    None => "unobserved"
  }
}

///|
fn macos_metal_timing_observe_environment() -> MetalEnvironment {
  {
    runner_image: macos_metal_timing_environment_value(
      "MOUI_MACOS_RUNNER_IMAGE",
    ),
    xcode_version: macos_metal_timing_environment_value(
      "MOUI_MACOS_XCODE_VERSION",
    ),
    metal_sdk_version: macos_metal_timing_environment_value(
      "MOUI_MACOS_METAL_SDK_VERSION",
    ),
    uname: macos_metal_timing_environment_value("MOUI_MACOS_UNAME"),
  }
}

///|
fn macos_metal_timing_observe_identity() -> MetalIdentityObservation {
  let record = Bytes::make(436, 0)
  let code = @metal_engine.metal_device_identity(record, record.length())
  macos_metal_timing_decode_identity(record, code)
}

///|
fn macos_metal_timing_stop_skip(stage : String, reason : String) -> Unit raise {
  raise MacosMetalTimingStop({ skipped: true, stage, reason, })
}

///|
fn macos_metal_timing_stop_fail(stage : String, reason : String) -> Unit raise {
  raise MacosMetalTimingStop({ skipped: false, stage, reason, })
}

///|
fn macos_metal_timing_elapsed_ms(start : @bench.Timestamp) -> Double {
  @bench.monotonic_clock_end(start) / 1000.0
}

///|
fn macos_metal_timing_check_deadline(
  start : @bench.Timestamp,
  options : MetalTimingOptions,
  phase : String,
) -> Unit raise {
  let elapsed = macos_metal_timing_elapsed_ms(start)
  if !elapsed.is_finite() || elapsed < 0.0 {
    macos_metal_timing_stop_fail(
      "deadline",
      "monotonic deadline clock was invalid during \{phase}",
    )
  }
  if elapsed > options.deadline_ms.to_double() {
    macos_metal_timing_stop_fail(
      "deadline",
      "probe exceeded \{options.deadline_ms} ms deadline after \{elapsed} ms during \{phase}",
    )
  }
}

///|
fn macos_metal_timing_validate_environment(
  environment : MetalEnvironment,
) -> Unit raise {
  let missing : Array[String] = []
  if environment.runner_image == "unobserved" {
    missing.push("runnerImage")
  }
  if environment.xcode_version == "unobserved" {
    missing.push("xcodeVersion")
  }
  if environment.metal_sdk_version == "unobserved" {
    missing.push("metalSdkVersion")
  }
  if environment.uname == "unobserved" {
    missing.push("uname")
  }
  if missing.length() > 0 {
    macos_metal_timing_stop_fail(
      "environment-identity",
      "runner environment facts were unavailable: \{missing.join(", ")}",
    )
  }
}

///|
fn macos_metal_timing_validate_identity(
  identity : MetalDeviceIdentity,
) -> Unit raise {
  if identity.os_build == "unobserved" {
    macos_metal_timing_stop_fail(
      "metal-device-identity", "Metal device OS build was unavailable on this host",
    )
  }
  if identity.family_mask == 0 || identity.feature_set_mask == 0 {
    macos_metal_timing_stop_fail(
      "metal-device-identity", "Metal device family or feature-set support is empty",
    )
  }
}

///|
fn macos_metal_timing_capture_proof(
  context : UInt64,
  wire : @metal.SunVisualWireGeometry,
  scene : GpuTimingScene,
  clear : @core.Color,
  label : String,
) -> Bytes raise {
  let output = Bytes::make(
    macos_metal_timing_scene_size_px * macos_metal_timing_scene_size_px * 4,
    0,
  )
  let vertices = wire.vertices()
  let items = wire.items()
  let shapes = wire.shapes()
  let layers = wire.layers()
  let code = @metal_engine.metal_draw_proof(
    context,
    macos_metal_timing_scene_size_px,
    macos_metal_timing_scene_size_px,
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
  if code != 1 {
    macos_metal_timing_stop_fail(
      "correctness-capture",
      "Metal proof capture \{label} failed for scene \{scene.id} (code \{code})",
    )
    abort("macos metal timing: proof capture failed")
  }
  output
}

///|
fn macos_metal_timing_draw_timed_trace(
  context : UInt64,
  wire : @metal.SunVisualWireGeometry,
  scene : GpuTimingScene,
  clear : @core.Color,
) -> Bytes raise {
  let trace = Bytes::make(56, 0)
  let vertices = wire.vertices()
  let items = wire.items()
  let shapes = wire.shapes()
  let layers = wire.layers()
  let code = @metal_engine.metal_timing_draw(
    context,
    macos_metal_timing_scene_size_px,
    macos_metal_timing_scene_size_px,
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
    trace,
    trace.length(),
  )
  if code == 1 {
    return trace
  }
  if code == 2 {
    macos_metal_timing_stop_skip(
      "metal-command-timestamps", macos_metal_timing_timestamps_unavailable_reason,
    )
  } else if code == 3 {
    macos_metal_timing_stop_fail(
      "cpu-submit-clock",
      "Mach timebase or CPU submit clock was invalid for scene \{scene.id}",
    )
  } else if code == 4 {
    macos_metal_timing_stop_fail(
      "timed-draw",
      "Metal timed draw pipeline, texture, or command buffer failed for scene \{scene.id}",
    )
  } else {
    macos_metal_timing_stop_fail(
      "timed-draw",
      "Metal timed draw rejected arguments or context for scene \{scene.id} (code \{code})",
    )
  }
  abort("macos metal timing: timed draw stopped")
}

///|
fn macos_metal_timing_decode_sample(
  trace : Bytes,
  scene : GpuTimingScene,
  phase : String,
) -> MetalTimingSample raise {
  match macos_metal_timing_decode_trace(trace) {
    Ok(sample) => sample
    Err(message) => {
      macos_metal_timing_stop_fail(
        "timing-invariants",
        "scene \{scene.id} \{phase}: \{message}",
      )
      abort("macos metal timing: trace invalid")
    }
  }
}

///|
fn macos_metal_timing_run_scene(
  run_index : Int32,
  scene : GpuTimingScene,
  options : MetalTimingOptions,
  deadline_start : @bench.Timestamp,
) -> MetalTimingRun raise {
  macos_metal_timing_check_deadline(
    deadline_start,
    options,
    "start of run \{run_index} scene \{scene.id}",
  )
  if !@metal.metal_commands_supported(scene.commands) {
    macos_metal_timing_stop_fail(
      "unsupported-scene",
      "shared GPU timing scene \{scene.id} is not supported by the Metal visual wire gate",
    )
    abort("macos metal timing: unsupported scene")
  }
  let wire = @metal.sun_visual_wire_geometry(
    commands=scene.commands,
    width=macos_metal_timing_scene_size_px.to_double(),
    height=macos_metal_timing_scene_size_px.to_double(),
    scale_factor=1.0,
  )
  if wire.vertices().is_empty() ||
    wire.items().is_empty() ||
    wire.shapes().is_empty() {
    macos_metal_timing_stop_fail(
      "correctness-invariants",
      "scene \{scene.id} lowered to empty Metal wire geometry",
    )
    abort("macos metal timing: empty wire geometry")
  }
  let clear = match macos_metal_timing_scene_clear(scene) {
    Ok(color) => color
    Err(message) => {
      macos_metal_timing_stop_fail("correctness-invariants", message)
      abort("macos metal timing: missing scene clear")
    }
  }
  let context = @metal_engine.metal_context_create()
  if context == 0UL {
    macos_metal_timing_stop_skip(
      "metal-device", macos_metal_timing_context_unavailable_reason,
    )
    abort("macos metal timing: Metal context unavailable")
  }
  defer @metal_engine.metal_context_release(context)

  // Correctness captures precede all timing. Any mismatch, blank capture, or
  // hash disagreement fails closed before warmup/samples are recorded.
  let capture_a = macos_metal_timing_capture_proof(
    context, wire, scene, clear, "A",
  )
  macos_metal_timing_check_deadline(
    deadline_start,
    options,
    "correctness capture A scene \{scene.id}",
  )
  let capture_b = macos_metal_timing_capture_proof(
    context, wire, scene, clear, "B",
  )
  macos_metal_timing_check_deadline(
    deadline_start,
    options,
    "correctness capture B scene \{scene.id}",
  )
  let expected_bytes = macos_metal_timing_scene_size_px *
    macos_metal_timing_scene_size_px *
    4
  if capture_a.length() != expected_bytes ||
    capture_b.length() != expected_bytes {
    macos_metal_timing_stop_fail(
      "correctness-invariants",
      "scene \{scene.id} proof capture byte length is not \{expected_bytes}",
    )
    abort("macos metal timing: wrong capture byte length")
  }
  if !macos_metal_timing_bytes_equal(capture_a, capture_b) {
    macos_metal_timing_stop_fail(
      "correctness-capture",
      "scene \{scene.id} correctness captures A and B are not byte-identical",
    )
    abort("macos metal timing: capture mismatch")
  }
  let non_clear_pixels = macos_metal_timing_non_clear_count(capture_a, clear)
  if non_clear_pixels <= 0 {
    macos_metal_timing_stop_fail(
      "correctness-invariants",
      "scene \{scene.id} correctness capture has no non-clear pixels",
    )
    abort("macos metal timing: blank capture")
  }
  let hash_a = macos_metal_timing_fnv1a64(capture_a)
  let hash_b = macos_metal_timing_fnv1a64(capture_b)
  if hash_a != hash_b {
    macos_metal_timing_stop_fail(
      "correctness-invariants",
      "scene \{scene.id} correctness capture hashes differ",
    )
    abort("macos metal timing: capture hash mismatch")
  }
  println(
    "MoUI Metal correctness before timing: run=\{run_index} " +
    "scene=\{scene.id} hash_a=\{hash_a} hash_b=\{hash_b} " +
    "non_clear=\{non_clear_pixels} capture_bytes=\{capture_a.length()} " +
    "byte_identical=true timing_started=false",
  )

  for index in 0..<options.warmup {
    let trace = macos_metal_timing_draw_timed_trace(context, wire, scene, clear)
    let warmup_sample = macos_metal_timing_decode_sample(
      trace,
      scene,
      "warmup draw \{index + 1}",
    )
    ignore(warmup_sample)
    macos_metal_timing_check_deadline(
      deadline_start,
      options,
      "warmup draw \{index + 1} scene \{scene.id}",
    )
  }

  let samples : Array[MetalTimingSample] = []
  for index in 0..<options.samples {
    let trace = macos_metal_timing_draw_timed_trace(context, wire, scene, clear)
    let sample = macos_metal_timing_decode_sample(
      trace,
      scene,
      "timed sample \{index + 1}",
    )
    samples.push(sample)
    macos_metal_timing_check_deadline(
      deadline_start,
      options,
      "timed sample \{index + 1} scene \{scene.id}",
    )
  }
  if samples.length() != options.samples {
    macos_metal_timing_stop_fail(
      "timing-invariants",
      "scene \{scene.id} collected \{samples.length()} samples, expected \{options.samples}",
    )
    abort("macos metal timing: sample count mismatch")
  }
  let first_sample = samples[0]
  for index in 1..<samples.length() {
    let previous = samples[index - 1]
    let current = samples[index]
    if current.gpu_start_seconds < previous.gpu_start_seconds {
      macos_metal_timing_stop_fail(
        "timing-invariants",
        "scene \{scene.id} GPU start timestamps went backwards at sample \{index + 1}",
      )
      abort("macos metal timing: GPU timestamp ordering failed")
    }
    if current.cpu_start_ticks < previous.cpu_start_ticks {
      macos_metal_timing_stop_fail(
        "timing-invariants",
        "scene \{scene.id} CPU submit timestamps went backwards at sample \{index + 1}",
      )
      abort("macos metal timing: CPU timestamp ordering failed")
    }
    if current.timebase_numerator != first_sample.timebase_numerator ||
      current.timebase_denominator != first_sample.timebase_denominator {
      macos_metal_timing_stop_fail(
        "timing-invariants",
        "scene \{scene.id} Mach timebase drifted across samples",
      )
      abort("macos metal timing: timebase drifted")
    }
  }

  let final_capture = macos_metal_timing_capture_proof(
    context, wire, scene, clear, "final",
  )
  macos_metal_timing_check_deadline(
    deadline_start,
    options,
    "final capture scene \{scene.id}",
  )
  if !macos_metal_timing_bytes_equal(final_capture, capture_a) {
    macos_metal_timing_stop_fail(
      "correctness-capture",
      "scene \{scene.id} final capture differs from correctness capture A",
    )
    abort("macos metal timing: final capture mismatch")
  }
  let hash_final = macos_metal_timing_fnv1a64(final_capture)
  if hash_final != hash_a || hash_final != hash_b {
    macos_metal_timing_stop_fail(
      "correctness-invariants",
      "scene \{scene.id} final capture hash differs from captures A/B",
    )
    abort("macos metal timing: final hash mismatch")
  }
  println(
    "MoUI Metal correctness after timing: run=\{run_index} scene=\{scene.id} " +
    "hash_final=\{hash_final} non_clear=\{non_clear_pixels} " +
    "byte_identical=true repeat_identical=true",
  )

  for index in 0..<samples.length() {
    let sample = samples[index]
    println(
      "MoUI Metal timing sample: run=\{run_index} scene=\{scene.id} " +
      "index=\{index + 1} gpu_start_s=\{sample.gpu_start_seconds} " +
      "gpu_end_s=\{sample.gpu_end_seconds} gpu_ms=\{sample.gpu_ms} " +
      "cpu_submit_ms=\{sample.cpu_submit_ms} " +
      "cpu_start_ticks=\{sample.cpu_start_ticks} " +
      "cpu_end_ticks=\{sample.cpu_end_ticks} " +
      "timebase=\{sample.timebase_numerator}/\{sample.timebase_denominator}",
    )
  }

  let gpu_ms : Array[Double] = []
  let cpu_ms : Array[Double] = []
  for sample in samples {
    gpu_ms.push(sample.gpu_ms)
    cpu_ms.push(sample.cpu_submit_ms)
  }
  let gpu_median = macos_metal_timing_median(gpu_ms)
  let gpu_p95 = macos_metal_timing_p95(gpu_ms)
  let cpu_median = macos_metal_timing_median(cpu_ms)
  let cpu_p95 = macos_metal_timing_p95(cpu_ms)
  println(
    "MoUI Metal timing summary: run=\{run_index} scene=\{scene.id} " +
    "gpu_median_ms=\{gpu_median} gpu_p95_ms=\{gpu_p95} " +
    "cpu_median_ms=\{cpu_median} cpu_p95_ms=\{cpu_p95} " +
    "samples=\{samples.length()}",
  )
  {
    run_index,
    scene: scene.id,
    samples,
    gpu_median_ms: gpu_median,
    gpu_p95_ms: gpu_p95,
    cpu_median_ms: cpu_median,
    cpu_p95_ms: cpu_p95,
    hash_a,
    hash_b,
    hash_final,
    non_clear_pixels,
    capture_byte_length: capture_a.length(),
  }
}

///|
fn macos_metal_timing_execute_observed(
  options : MetalTimingOptions,
  environment : MetalEnvironment,
  identity : MetalDeviceIdentity,
) -> MetalProbeOutcome raise {
  macos_metal_timing_validate_environment(environment)
  macos_metal_timing_validate_identity(identity)
  let deadline_start = @bench.monotonic_clock_start()
  let runs : Array[MetalTimingRun] = []
  for run_index in 0..<options.runs {
    for scene in gpu_timing_scenes() {
      runs.push(
        macos_metal_timing_run_scene(
          run_index + 1,
          scene,
          options,
          deadline_start,
        ),
      )
    }
  }
  let expected_runs = options.runs * gpu_timing_scenes().length()
  if runs.length() != expected_runs {
    macos_metal_timing_stop_fail(
      "repeat-invariants",
      "expected \{expected_runs} run entries, got \{runs.length()}",
    )
    abort("macos metal timing: run entry count mismatch")
  }
  let scene_statistics : Array[MetalSceneStatistics] = []
  for scene in gpu_timing_scenes() {
    let scene_runs : Array[MetalTimingRun] = []
    for run in runs {
      if run.scene == scene.id {
        scene_runs.push(run)
      }
    }
    if scene_runs.length() != options.runs {
      macos_metal_timing_stop_fail(
        "repeat-invariants",
        "scene \{scene.id} has \{scene_runs.length()} runs, expected \{options.runs}",
      )
      abort("macos metal timing: missing scene runs")
    }
    let first = scene_runs[0]
    for index in 1..<scene_runs.length() {
      let other = scene_runs[index]
      if other.hash_a != first.hash_a ||
        other.hash_b != first.hash_b ||
        other.hash_final != first.hash_final ||
        other.non_clear_pixels != first.non_clear_pixels {
        macos_metal_timing_stop_fail(
          "repeat-invariants",
          "scene \{scene.id} correctness facts drifted between runs",
        )
        abort("macos metal timing: cross-run correctness drift")
      }
    }
    let pooled_gpu : Array[Double] = []
    let pooled_cpu : Array[Double] = []
    for run in scene_runs {
      for sample in run.samples {
        pooled_gpu.push(sample.gpu_ms)
        pooled_cpu.push(sample.cpu_submit_ms)
      }
    }
    let expected_pooled = options.samples * options.runs
    if pooled_gpu.length() != expected_pooled ||
      pooled_cpu.length() != expected_pooled {
      macos_metal_timing_stop_fail(
        "repeat-invariants",
        "scene \{scene.id} pooled sample count \{pooled_gpu.length()} is not \{expected_pooled}",
      )
      abort("macos metal timing: pooled sample count mismatch")
    }
    scene_statistics.push({
      scene: scene.id,
      run_count: scene_runs.length(),
      pooled_sample_count: pooled_gpu.length(),
      gpu_median_ms: macos_metal_timing_median(pooled_gpu),
      gpu_p95_ms: macos_metal_timing_p95(pooled_gpu),
      cpu_median_ms: macos_metal_timing_median(pooled_cpu),
      cpu_p95_ms: macos_metal_timing_p95(pooled_cpu),
      correctness_hash: first.hash_a,
      non_clear_pixels: first.non_clear_pixels,
    })
  }
  if scene_statistics.length() != gpu_timing_scenes().length() {
    macos_metal_timing_stop_fail(
      "repeat-invariants", "scene statistics count does not match the six shared scenes",
    )
    abort("macos metal timing: scene statistics count mismatch")
  }
  macos_metal_timing_check_deadline(deadline_start, options, "end of probe")
  {
    status: "passed",
    stage: None,
    reason: None,
    identity: Some(identity),
    environment,
    runs,
    scene_statistics,
  }
}

///|
fn macos_metal_timing_execute(
  options : MetalTimingOptions,
) -> MetalProbeOutcome {
  let environment = macos_metal_timing_observe_environment()
  match macos_metal_timing_observe_identity() {
    MetalIdentityUnavailable =>
      {
        status: "skipped",
        stage: Some("metal-device"),
        reason: Some(macos_metal_timing_device_unavailable_reason),
        identity: None,
        environment,
        runs: [],
        scene_statistics: [],
      }
    MetalIdentityMalformed(message) =>
      {
        status: "failed",
        stage: Some("metal-device-identity"),
        reason: Some(message),
        identity: None,
        environment,
        runs: [],
        scene_statistics: [],
      }
    MetalIdentityObserved(identity) =>
      macos_metal_timing_execute_observed(options, environment, identity) catch {
        MacosMetalTimingStop(stop) => {
          let status = if stop.skipped { "skipped" } else { "failed" }
          {
            status,
            stage: Some(stop.stage),
            reason: Some(stop.reason),
            identity: Some(identity),
            environment,
            runs: [],
            scene_statistics: [],
          }
        }
        error =>
          {
            status: "failed",
            stage: Some("internal"),
            reason: Some("unexpected harness error: \{error}"),
            identity: Some(identity),
            environment,
            runs: [],
            scene_statistics: [],
          }
      }
  }
}
