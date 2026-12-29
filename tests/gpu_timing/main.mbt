///|
/// Displayless Sun GPU timing harness (slice 3: Vulkan, six scenes (five pipeline-0 plus shadow blur passes)).
///
/// Protocol per run: create a timing session, take two correctness captures
/// (byte-identical, nonempty, non-clear, per-scene pixel invariants), run the
/// warmup draws (query-validated, discarded), take `samples` timed draws,
/// then one final capture that must match the first. Two full runs are
/// required. The report is fail-closed: any mismatch exits nonzero and no
/// report claiming success is written. `gpu_ns` is timestamp-query delta
/// scaled by the device's real `timestampPeriod`; `cpu_submit_ns` and
/// `capture_ns` are wall-clock observations reported separately. No
/// `pairedRatio` and no superiority claim is ever emitted.
suberror GpuTimingError {
  GpuTimingError(String)
}

///|
struct GpuTimingOptions {
  mut backend : String
  mut warmup : Int32
  mut samples : Int32
  mut runs : Int32
  mut iterations : Int32
  mut json_out : String?
}

///|
struct GpuTimingRun {
  run_index : Int32
  scene_id : String
  width : Int32
  height : Int32
  scale_factor : Double
  gpu_ns : Array[Double]
  cpu_submit_ns : Array[Double]
  capture_ns : Array[Double]
  query_complete_count : Int32
  sample_count : Int32
  correctness_hash_a : UInt64
  correctness_hash_b : UInt64
  correctness_hash_final : UInt64
  correctness_non_clear : Int32
  identity : @vulkan.SunGpuTimingIdentity
}

///|
let gpu_timing_scene_size_px : Int32 = 512

///|
let gpu_timing_schema_version : Int32 = 1

///|
fn gpu_timing_usage() -> String {
  "usage: moon run tests/gpu_timing --target native -- [options]\n" +
  "  --backend <vulkan>   only Vulkan is implemented in slice 3\n" +
  "  --warmup <n>         untimed warmup draws (default 1, minimum 1)\n" +
  "  --samples <n>        timed samples per run (default 7, minimum 7)\n" +
  "  --runs <n>           full runs (default 2, minimum 2)\n" +
  "  --iterations <n>     draw iterations per sample (default 1, must be 1)\n" +
  "  --json-out <path>    write the machine-readable report"
}

///|
fn gpu_timing_parse_positive(value : String, flag : String) -> Int32 raise {
  let parsed = @string.parse_int(value) catch {
    _ => raise GpuTimingError("invalid integer for \{flag}: \{value}")
  }
  if parsed <= 0 {
    raise GpuTimingError("\{flag} must be greater than zero")
  }
  parsed
}

///|
fn gpu_timing_parse_options(args : Array[String]) -> GpuTimingOptions raise {
  let options = {
    backend: "vulkan",
    warmup: 1,
    samples: 7,
    runs: 2,
    iterations: 1,
    json_out: None,
  }
  let mut index = 1
  while index < args.length() {
    match args[index] {
      "--backend" => {
        guard index + 1 < args.length() else {
          raise GpuTimingError("--backend requires a value")
        }
        options.backend = args[index + 1]
        index = index + 2
      }
      "--warmup" => {
        guard index + 1 < args.length() else {
          raise GpuTimingError("--warmup requires a value")
        }
        options.warmup = gpu_timing_parse_positive(args[index + 1], "--warmup")
        index = index + 2
      }
      "--samples" => {
        guard index + 1 < args.length() else {
          raise GpuTimingError("--samples requires a value")
        }
        options.samples = gpu_timing_parse_positive(
          args[index + 1],
          "--samples",
        )
        index = index + 2
      }
      "--runs" => {
        guard index + 1 < args.length() else {
          raise GpuTimingError("--runs requires a value")
        }
        options.runs = gpu_timing_parse_positive(args[index + 1], "--runs")
        index = index + 2
      }
      "--iterations" => {
        guard index + 1 < args.length() else {
          raise GpuTimingError("--iterations requires a value")
        }
        options.iterations = gpu_timing_parse_positive(
          args[index + 1],
          "--iterations",
        )
        index = index + 2
      }
      "--json-out" => {
        guard index + 1 < args.length() else {
          raise GpuTimingError("--json-out requires a path")
        }
        options.json_out = Some(args[index + 1])
        index = index + 2
      }
      _ => raise GpuTimingError("unknown argument: \{args[index]} (see --help)")
    }
  }
  if options.backend != "vulkan" {
    raise GpuTimingError(
      "backend '\{options.backend}' is not implemented in slice 3 (Vulkan only)",
    )
  }
  if options.warmup < 1 {
    raise GpuTimingError("--warmup must be at least 1")
  }
  if options.samples < 7 {
    raise GpuTimingError("--samples must be at least 7")
  }
  if options.runs < 2 {
    raise GpuTimingError("--runs must be at least 2")
  }
  if options.iterations != 1 {
    raise GpuTimingError("--iterations must be exactly 1 in slice 3")
  }
  options
}

///|
fn gpu_timing_skip(reason : String) -> Unit {
  println("SKIP: \{reason}")
  @env.exit(0)
}

///|
fn gpu_timing_fail(reason : String) -> Unit {
  println("FAIL: \{reason}")
  @env.exit(1)
}

///|
fn gpu_timing_elapsed_ns(start : @bench.Timestamp) -> Double {
  @bench.monotonic_clock_end(start) * 1000.0
}

///|
fn gpu_timing_non_clear_count(pixels : Bytes, clear : @core.Color) -> Int32 {
  let clear_red = (clear.r * 255.0).to_int()
  let clear_green = (clear.g * 255.0).to_int()
  let clear_blue = (clear.b * 255.0).to_int()
  let clear_alpha = (clear.a * 255.0).to_int()
  let mut count = 0
  for index in 0..<(pixels.length() / 4) {
    let offset = index * 4
    if pixels[offset].to_int() != clear_red ||
      pixels[offset + 1].to_int() != clear_green ||
      pixels[offset + 2].to_int() != clear_blue ||
      pixels[offset + 3].to_int() != clear_alpha {
      count = count + 1
    }
  }
  count
}

///|
fn gpu_timing_bytes_equal(a : Bytes, b : Bytes) -> Bool {
  if a.length() != b.length() {
    return false
  }
  for index in 0..<a.length() {
    if a[index] != b[index] {
      return false
    }
  }
  true
}

///|
fn gpu_timing_pixel_at(
  pixels : Bytes,
  width : Int32,
  x : Int32,
  y : Int32,
) -> (Int32, Int32, Int32, Int32) {
  let index = (y * width + x) * 4
  (
    pixels[index].to_int(),
    pixels[index + 1].to_int(),
    pixels[index + 2].to_int(),
    pixels[index + 3].to_int(),
  )
}

///|
/// Rect fixture invariants: the first cell (0,0) is translucent blue
/// (row+column % 3 == 0), the second cell (0,1) is opaque orange, and the
/// gap between cells is clear. Tolerances mirror the smoke gates.

///|
/// Shadow fixture invariants: the first rounded card (22,22,210x210) is
/// opaque white in its interior, its offset shadow darkens the clear just
/// below the card, and the blurred blue strip (280,110x36) survives the
/// separable blur with its centre still blue-ish. Clear is
/// (0.95, 0.95, 0.96).
fn gpu_timing_check_shadow_invariants(pixels : Bytes, width : Int32) -> Unit {
  let (r0, g0, b0, a0) = gpu_timing_pixel_at(pixels, width, 127, 127)
  if (r0 - 255).abs() > 16 ||
    (g0 - 255).abs() > 16 ||
    (b0 - 255).abs() > 16 ||
    a0 < 200 {
    gpu_timing_fail(
      "shadow card interior was rgba(\{r0}, \{g0}, \{b0}, \{a0}); expected white",
    )
  }
  let (rs, gs, bs, as_) = gpu_timing_pixel_at(pixels, width, 127, 240)
  if rs > 225 || gs > 225 || bs > 225 || as_ < 180 {
    gpu_timing_fail(
      "shadow below card was rgba(\{rs}, \{gs}, \{bs}, \{as_}); expected darkened shadow",
    )
  }
  let (r2, g2, b2, a2) = gpu_timing_pixel_at(pixels, width, 135, 298)
  if (r2 - 119).abs() > 24 ||
    (g2 - 159).abs() > 24 ||
    (b2 - 232).abs() > 24 ||
    a2 < 200 {
    gpu_timing_fail(
      "blurred strip was rgba(\{r2}, \{g2}, \{b2}, \{a2}); expected blue blur",
    )
  }
}

///|
fn gpu_timing_check_rect_invariants(
  pixels : Bytes,
  width : Int32,
  clear : @core.Color,
) -> Unit {
  let _ = clear
  let (r0, g0, b0, a0) = gpu_timing_pixel_at(pixels, width, 20, 20)
  if (r0 - 102).abs() > 16 ||
    (g0 - 147).abs() > 16 ||
    (b0 - 229).abs() > 16 ||
    a0 < 200 {
    gpu_timing_fail(
      "rect cell (0,0) was rgba(\{r0}, \{g0}, \{b0}, \{a0}); expected translucent blue",
    )
  }
  let (r1, g1, b1, a1) = gpu_timing_pixel_at(pixels, width, 84, 20)
  if (r1 - 235).abs() > 24 ||
    (g1 - 133).abs() > 24 ||
    (b1 - 41).abs() > 24 ||
    a1 < 200 {
    gpu_timing_fail(
      "rect cell (0,1) was rgba(\{r1}, \{g1}, \{b1}, \{a1}); expected opaque orange",
    )
  }
  let (rc, gc, bc, ac) = gpu_timing_pixel_at(pixels, width, 68, 20)
  if (rc - 247).abs() > 8 ||
    (gc - 250).abs() > 8 ||
    (bc - 255).abs() > 8 ||
    ac < 200 {
    gpu_timing_fail(
      "rect gap was rgba(\{rc}, \{gc}, \{bc}, \{ac}); expected near-clear",
    )
  }
}

///|
/// Check the per-scene pixel invariants on capture A. Each probe derives
/// from the duplicated CPU-bench geometry; a failure is a hard FAIL, never
/// a skip. Tolerances mirror the smoke gates.

///|
fn gpu_timing_check_scene_invariants(
  pixels : Bytes,
  width : Int32,
  clear : @core.Color,
  scene : GpuTimingScene,
) -> Unit {
  match scene.id {
    "rect" => gpu_timing_check_rect_invariants(pixels, width, clear)
    "rounded" => gpu_timing_check_rounded_invariants(pixels, width)
    "gradient" => gpu_timing_check_gradient_invariants(pixels, width)
    "shadow" => gpu_timing_check_shadow_invariants(pixels, width)
    "clip" => gpu_timing_check_clip_invariants(pixels, width)
    "transform" => gpu_timing_check_transform_invariants(pixels, width)
    _ => gpu_timing_fail("unknown timing scene: \{scene.id}")
  }
}

///|
/// Rounded fixture invariants: cell (0,0) is the red fill (row+column even)
/// with a stroked ring, cell (0,1) is the green solid brush, and the gap
/// between cells is clear (0.95, 0.96, 0.98).
fn gpu_timing_check_rounded_invariants(pixels : Bytes, width : Int32) -> Unit {
  let (r0, g0, b0, a0) = gpu_timing_pixel_at(pixels, width, 47, 47)
  if (r0 - 223).abs() > 24 ||
    (g0 - 96).abs() > 24 ||
    (b0 - 90).abs() > 24 ||
    a0 < 180 {
    gpu_timing_fail(
      "rounded cell (0,0) was rgba(\{r0}, \{g0}, \{b0}, \{a0}); expected red fill",
    )
  }
  let (r1, g1, b1, a1) = gpu_timing_pixel_at(pixels, width, 47 + 82, 47)
  if (r1 - 58).abs() > 24 ||
    (g1 - 173).abs() > 24 ||
    (b1 - 103).abs() > 24 ||
    a1 < 180 {
    gpu_timing_fail(
      "rounded cell (0,1) was rgba(\{r1}, \{g1}, \{b1}, \{a1}); expected green solid brush",
    )
  }
  let (rc, gc, bc, ac) = gpu_timing_pixel_at(pixels, width, 89, 47)
  if (rc - 242).abs() > 8 ||
    (gc - 245).abs() > 8 ||
    (bc - 250).abs() > 8 ||
    ac < 200 {
    gpu_timing_fail(
      "rounded gap was rgba(\{rc}, \{gc}, \{bc}, \{ac}); expected near-clear",
    )
  }
}

///|
/// Gradient fixture invariants: the first diagonal card starts amber
/// (0.98, 0.74, 0.18) at its top-left and ends purple (0.61, 0.15, 0.67) at
/// its bottom-right; the first horizontal bar starts steel blue and ends
/// orange. Clear is (0.98, 0.98, 0.98).
fn gpu_timing_check_gradient_invariants(pixels : Bytes, width : Int32) -> Unit {
  let (r0, g0, b0, a0) = gpu_timing_pixel_at(pixels, width, 47, 47)
  if (r0 - 235).abs() > 24 ||
    (g0 - 164).abs() > 24 ||
    (b0 - 66).abs() > 24 ||
    a0 < 200 {
    gpu_timing_fail(
      "gradient card start was rgba(\{r0}, \{g0}, \{b0}, \{a0}); expected amber",
    )
  }
  let (r1, g1, b1, a1) = gpu_timing_pixel_at(pixels, width, 230, 230)
  if (r1 - 156).abs() > 24 ||
    (g1 - 38).abs() > 24 ||
    (b1 - 171).abs() > 24 ||
    a1 < 200 {
    gpu_timing_fail(
      "gradient card end was rgba(\{r1}, \{g1}, \{b1}, \{a1}); expected purple",
    )
  }
  let (r2, g2, b2, a2) = gpu_timing_pixel_at(pixels, width, 30, 27)
  if (r2 - 41).abs() > 24 ||
    (g2 - 128).abs() > 24 ||
    (b2 - 186).abs() > 24 ||
    a2 < 200 {
    gpu_timing_fail(
      "gradient bar start was rgba(\{r2}, \{g2}, \{b2}, \{a2}); expected steel blue",
    )
  }
  let (r3, g3, b3, a3) = gpu_timing_pixel_at(pixels, width, 480, 27)
  if (r3 - 230).abs() > 24 ||
    (g3 - 89).abs() > 24 ||
    (b3 - 51).abs() > 24 ||
    a3 < 200 {
    gpu_timing_fail(
      "gradient bar end was rgba(\{r3}, \{g3}, \{b3}, \{a3}); expected orange",
    )
  }
}

///|
/// Clip fixture invariants: band 0 spans x in [8, 124); its oversized rows
/// are visible inside the band and clipped away outside it. A row centre is
/// blue inside the band; the same row centre at x=130 (between bands) is
/// clear (0.96, 0.97, 0.99).
fn gpu_timing_check_clip_invariants(pixels : Bytes, width : Int32) -> Unit {
  let (r0, g0, b0, a0) = gpu_timing_pixel_at(pixels, width, 66, 23)
  if (r0 - 100).abs() > 24 ||
    (g0 - 153).abs() > 24 ||
    (b0 - 216).abs() > 24 ||
    a0 < 180 {
    gpu_timing_fail(
      "clip band row was rgba(\{r0}, \{g0}, \{b0}, \{a0}); expected clipped blue row",
    )
  }
  let (rc, gc, bc, ac) = gpu_timing_pixel_at(pixels, width, 130, 23)
  if (rc - 245).abs() > 8 ||
    (gc - 247).abs() > 8 ||
    (bc - 252).abs() > 8 ||
    ac < 200 {
    gpu_timing_fail(
      "clip gap was rgba(\{rc}, \{gc}, \{bc}, \{ac}); expected near-clear outside band",
    )
  }
}

///|
/// Transform fixture invariants: the identity grid cell (0,0) is green
/// (0.24, 0.58, 0.36), the gap between grid cells is clear
/// (0.97, 0.97, 0.98), and the first rotated gradient card lands near the
/// rotated footprint (x=256, y=180) in orange/purple gradient space.
fn gpu_timing_check_transform_invariants(pixels : Bytes, width : Int32) -> Unit {
  let (r0, g0, b0, a0) = gpu_timing_pixel_at(pixels, width, 85, 85)
  if (r0 - 98).abs() > 24 ||
    (g0 - 168).abs() > 24 ||
    (b0 - 124).abs() > 24 ||
    a0 < 180 {
    gpu_timing_fail(
      "transform grid cell was rgba(\{r0}, \{g0}, \{b0}, \{a0}); expected green fill",
    )
  }
  let (rc, gc, bc, ac) = gpu_timing_pixel_at(pixels, width, 165, 85)
  if (rc - 247).abs() > 8 ||
    (gc - 247).abs() > 8 ||
    (bc - 250).abs() > 8 ||
    ac < 200 {
    gpu_timing_fail(
      "transform grid gap was rgba(\{rc}, \{gc}, \{bc}, \{ac}); expected near-clear",
    )
  }
  let (r1, g1, b1, a1) = gpu_timing_pixel_at(pixels, width, 202, 187)
  if (r1 - 185).abs() > 32 ||
    (g1 - 89).abs() > 32 ||
    (b1 - 89).abs() > 32 ||
    a1 < 180 {
    gpu_timing_fail(
      "transform rotated card was rgba(\{r1}, \{g1}, \{b1}, \{a1}); expected gradient card",
    )
  }
}

///|
fn gpu_timing_error_label(error : @vulkan.SunGpuTimingError) -> String {
  match error {
    @vulkan.SunGpuTimingNotReady(status) => status.label()
    @vulkan.SunGpuTimingUnsupportedCommands => "unsupported timing command"
    @vulkan.SunGpuTimingInvalidSize => "invalid timing size"
    @vulkan.SunGpuTimingNoTimestampSupport => "no usable timestamp support"
    @vulkan.SunGpuTimingIdentityMismatch =>
      "selected device is not a CPU llvmpipe device"
    @vulkan.SunGpuTimingDrawFailed => "timed draw failed"
    @vulkan.SunGpuTimingQueryIncomplete => "timestamp query incomplete"
  }
}

///|
fn gpu_timing_run_one(
  run_index : Int32,
  scene : GpuTimingScene,
  options : GpuTimingOptions,
) -> GpuTimingRun {
  let clear = @core.Color::rgba(r=0.97, g=0.98, b=1.0)
  let session = match
    @vulkan.vulkan_timing_session(
      width=gpu_timing_scene_size_px,
      height=gpu_timing_scene_size_px,
      commands=scene.commands,
      clear~,
    ) {
    Ok(value) => value
    Err(error) => {
      match error {
        @vulkan.SunGpuTimingNotReady(_) =>
          gpu_timing_skip(
            "Vulkan timing unavailable: \{gpu_timing_error_label(error)}",
          )
        _ =>
          gpu_timing_fail(
            "timing session failed: \{gpu_timing_error_label(error)}",
          )
      }
      abort("gpu_timing: session creation failed")
    }
  }
  defer session.close()
  let capture_a_start = @bench.monotonic_clock_start()
  let capture_a = match session.capture() {
    Ok(value) => value
    Err(error) => {
      gpu_timing_fail(
        "correctness capture A failed: \{gpu_timing_error_label(error)}",
      )
      abort("gpu_timing: capture A failed")
    }
  }
  let capture_a_ns = gpu_timing_elapsed_ns(capture_a_start)
  let capture_b_start = @bench.monotonic_clock_start()
  let capture_b = match session.capture() {
    Ok(value) => value
    Err(error) => {
      gpu_timing_fail(
        "correctness capture B failed: \{gpu_timing_error_label(error)}",
      )
      abort("gpu_timing: capture B failed")
    }
  }
  let capture_b_ns = gpu_timing_elapsed_ns(capture_b_start)
  if capture_a.is_empty() || capture_b.is_empty() {
    gpu_timing_fail("correctness capture was empty")
  }
  if !gpu_timing_bytes_equal(capture_a, capture_b) {
    gpu_timing_fail("correctness captures are not byte-identical")
  }
  let non_clear = gpu_timing_non_clear_count(capture_a, clear)
  if non_clear <= 0 {
    gpu_timing_fail("correctness capture has no non-clear pixels")
  }
  gpu_timing_check_scene_invariants(
    capture_a,
    session.device_width(),
    clear,
    scene,
  )
  let hash_a = @vulkan.vulkan_fnv1a64(capture_a)
  let hash_b = @vulkan.vulkan_fnv1a64(capture_b)
  if hash_a != hash_b {
    gpu_timing_fail("correctness capture hashes differ")
  }
  for _ in 0..<options.warmup {
    match session.draw() {
      Ok(timing) =>
        if !timing.query_complete ||
          !timing.gpu_ns.is_finite() ||
          timing.gpu_ns <= 0.0 {
          gpu_timing_fail("warmup draw was not query-complete")
        }
      Err(error) =>
        gpu_timing_fail("warmup draw failed: \{gpu_timing_error_label(error)}")
    }
  }
  let gpu_ns : Array[Double] = []
  let cpu_submit_ns : Array[Double] = []
  let mut query_complete_count = 0
  for _ in 0..<options.samples {
    match session.draw() {
      Ok(timing) => {
        if !timing.query_complete ||
          !timing.gpu_ns.is_finite() ||
          timing.gpu_ns <= 0.0 {
          gpu_timing_fail("timed sample was not query-complete")
        }
        gpu_ns.push(timing.gpu_ns)
        cpu_submit_ns.push(timing.cpu_submit_ns)
        if timing.query_complete {
          query_complete_count = query_complete_count + 1
        }
      }
      Err(error) =>
        gpu_timing_fail("timed sample failed: \{gpu_timing_error_label(error)}")
    }
  }
  let final_capture_start = @bench.monotonic_clock_start()
  let final_capture = match session.capture() {
    Ok(value) => value
    Err(error) => {
      gpu_timing_fail("final capture failed: \{gpu_timing_error_label(error)}")
      abort("gpu_timing: final capture failed")
    }
  }
  let final_capture_ns = gpu_timing_elapsed_ns(final_capture_start)
  if !gpu_timing_bytes_equal(final_capture, capture_a) {
    gpu_timing_fail("final capture differs from correctness capture A")
  }
  if gpu_ns.length() != options.samples ||
    query_complete_count != options.samples {
    gpu_timing_fail("timed sample count or query completeness mismatch")
  }
  {
    run_index,
    scene_id: scene.id,
    width: gpu_timing_scene_size_px,
    height: gpu_timing_scene_size_px,
    scale_factor: 1.0,
    gpu_ns,
    cpu_submit_ns,
    capture_ns: [capture_a_ns, capture_b_ns, final_capture_ns],
    query_complete_count,
    sample_count: gpu_ns.length(),
    correctness_hash_a: hash_a,
    correctness_hash_b: hash_b,
    correctness_hash_final: @vulkan.vulkan_fnv1a64(final_capture),
    correctness_non_clear: non_clear,
    identity: session.identity(),
  }
}

///|
fn gpu_timing_number_array(values : Array[Double]) -> @json.Json {
  @json.Json::array(values.map(value => @json.Json::number(value)))
}

///|
fn gpu_timing_identity_json(
  identity : @vulkan.SunGpuTimingIdentity,
) -> @json.Json {
  @json.Json::object({
    "deviceName": @json.Json::string(identity.device_name),
    "driverVersion": @json.Json::string(identity.driver_version),
    "apiVersion": @json.Json::string(identity.api_version),
    "deviceType": @json.Json::string(identity.device_type),
    "timestampPeriod": @json.Json::number(identity.timestamp_period),
    "timestampValidBits": @json.Json::number(
      identity.timestamp_valid_bits.to_double(),
    ),
  })
}

///|
fn gpu_timing_run_json(run : GpuTimingRun) -> @json.Json {
  @json.Json::object({
    "runIndex": @json.Json::number(run.run_index.to_double()),
    "scene": @json.Json::string(run.scene_id),
    "width": @json.Json::number(run.width.to_double()),
    "height": @json.Json::number(run.height.to_double()),
    "scaleFactor": @json.Json::number(run.scale_factor),
    "gpuNs": gpu_timing_number_array(run.gpu_ns),
    "cpuSubmitNs": gpu_timing_number_array(run.cpu_submit_ns),
    "captureNs": gpu_timing_number_array(run.capture_ns),
    "queryCompleteCount": @json.Json::number(
      run.query_complete_count.to_double(),
    ),
    "sampleCount": @json.Json::number(run.sample_count.to_double()),
    "correctness": @json.Json::object({
      "hashA": @json.Json::string(run.correctness_hash_a.to_string()),
      "hashB": @json.Json::string(run.correctness_hash_b.to_string()),
      "hashFinal": @json.Json::string(run.correctness_hash_final.to_string()),
      "nonClearPixelCount": @json.Json::number(
        run.correctness_non_clear.to_double(),
      ),
      "byteIdentical": @json.Json::boolean(true),
    }),
    "identity": gpu_timing_identity_json(run.identity),
  })
}

///|
fn gpu_timing_report_json(
  runs : Array[GpuTimingRun],
  options : GpuTimingOptions,
) -> String {
  let identity = match runs.get(0) {
    Some(first) => first.identity
    None => abort("gpu_timing: report has no runs")
  }
  @json.Json::object({
    "schemaVersion": @json.Json::number(gpu_timing_schema_version.to_double()),
    "kind": @json.Json::string("moui-sun-gpu-timing"),
    "backend": @json.Json::string("vulkan"),
    "evidenceBoundary": @json.Json::string(
      "llvmpipe-vulkan-timestamp-query-not-hardware",
    ),
    "scenes": @json.Json::array(
      gpu_timing_scenes().map(scene => @json.Json::string(scene.id)),
    ),
    "warmup": @json.Json::number(options.warmup.to_double()),
    "iterations": @json.Json::number(options.iterations.to_double()),
    "pairedRatio": @json.Json::null(),
    "superiorityClaim": @json.Json::boolean(false),
    "identity": gpu_timing_identity_json(identity),
    "runs": @json.Json::array(runs.map(gpu_timing_run_json)),
  }).stringify(indent=2) +
  "\n"
}

///|
fn gpu_timing_ensure_dir(path : String) -> Unit {
  // Create only the parent directory of the report file.
  let mut last_separator = -1
  for index in 0..<path.length() {
    if path[index] == '/' || path[index] == '\\' {
      last_separator = index
    }
  }
  if last_separator < 0 {
    return
  }
  let parent = if last_separator == 0 {
    "/"
  } else {
    path[:last_separator].to_owned()
  }
  if parent != path {
    let _ = @fs.create_dir(parent) catch { _ => () }
  }
  if !@fs.path_exists(parent) {
    gpu_timing_fail("cannot create directory: \{parent}")
  }
}

///|
fn gpu_timing_run(options : GpuTimingOptions) -> Bool {
  let runs : Array[GpuTimingRun] = []
  for run_index in 0..<options.runs {
    for scene in gpu_timing_scenes() {
      runs.push(gpu_timing_run_one(run_index + 1, scene, options))
    }
  }
  let expected_run_entries = options.runs * gpu_timing_scenes().length()
  if runs.length() != expected_run_entries {
    gpu_timing_fail(
      "expected \{expected_run_entries} run entries (\{options.runs} runs x " +
      "\{gpu_timing_scenes().length()} scenes), got \{runs.length()}",
    )
  }
  for run in runs {
    println(
      "MoUI Vulkan timing: scene=\{run.scene_id} gpu_ns=\{run.gpu_ns} " +
      "median_ns=\{run.gpu_ns[run.gpu_ns.length() / 2]} " +
      "cpu_submit_ns=\{run.cpu_submit_ns} capture_ns=\{run.capture_ns} " +
      "identity=\{run.identity.device_name} " +
      "timestampPeriod=\{run.identity.timestamp_period} " +
      "timestampValidBits=\{run.identity.timestamp_valid_bits}",
    )
  }
  println(
    "MoUI Vulkan timing passed: scenes=\{runs.length()} " +
    "runs=\{options.runs} samples_per_run=\{options.samples}",
  )
  match options.json_out {
    Some(path) => {
      gpu_timing_ensure_dir(path)
      @fs.write_string_to_file(path, gpu_timing_report_json(runs, options)) catch {
        _ => gpu_timing_fail("cannot write report to \{path}")
      }
    }
    None => ()
  }
  true
}

///|
fn main {
  let options = gpu_timing_parse_options(@env.args()) catch {
    error => {
      println("gpu timing: \{error}")
      println(gpu_timing_usage())
      @env.exit(1)
    }
  }
  if !gpu_timing_run(options) {
    @env.exit(1)
  }
}
