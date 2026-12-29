///|
/// Sun side of the Rune paired CPU benchmark.
///
/// Workload contract (cold / full repaint): every timed sample calls
/// `SunRasterRenderer::render` on a freshly constructed renderer, so
/// `prepare_canvas_for_frame` allocates a fresh 512x512 canvas and
/// `render` clears and replays every command of the scene, exactly
/// once, with no retained tile state, no damage skip, and no cached
/// layer or shadow entry carried across samples. Construction is
/// outside the timed window (a fresh renderer per sample would put
/// renderer allocation inside the measurement). This matches Rune's
/// `CpuPainter::forget()` + `paint()` cold full-frame repaint, which
/// clears the retained tile hashes so every tile is rastered.
///
/// The correctness gate runs before any timing: two independent fresh
/// renderers must produce byte-identical frames, the frame must be
/// 512x512, nonblank, have at least two distinct colors, zero
/// unsupported commands, and at least one fully opaque pixel. The
/// scene-specific invariant (see `paired_scene_invariant`) additionally
/// requires a non-clear pixel, i.e. real scene work beyond the clear.
/// Sun checksums are deterministic within this implementation only;
/// they are never compared against Rune hashes.
///
/// Sampling: one warmup render (untimed, on a throwaway renderer),
/// then seven timed samples interleaved with the Rune driver by the
/// shell orchestrator. Raw samples are printed as JSONL on stdout.
///
/// This program is intentionally not part of the root `moon.work`
/// workspace and is not built by CI; it is a local paired-benchmark
/// harness, like the Rust probe it pairs with.
suberror PairedError {
  PairedError(String)
}

///|
let paired_scene_size_px : Int32 = 512

///|
fn paired_new_renderer() -> @moui_sun_renderer.SunRasterRenderer raise {
  @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(
        width=paired_scene_size_px.to_double(),
        height=paired_scene_size_px.to_double(),
      ),
      scale_factor=1.0,
    ),
    @moui_sun_renderer.SunPresentTarget::new(
      description="moui-sun-rune-paired",
      present=_ => true,
    ),
  )
}

///|
fn paired_frame_checksum(frame : @moui_sun_renderer.SunPixelFrame) -> String {
  let bytes = frame.bytes()
  let mut hash : UInt32 = 2166136261U
  for index in 0..<bytes.length() {
    hash = (hash ^ bytes[index].to_uint()) * 16777619U
  }
  "fnv1a32:\{hash}"
}

///|
fn paired_render_once(
  commands : Array[@core.DrawCommand],
) -> (@moui_sun_renderer.SunPixelFrame, Int32) raise {
  let renderer = paired_new_renderer()
  renderer.render(commands)
  let frame = match renderer.last_frame() {
    Some(frame) => frame.snapshot()
    None => raise PairedError("render produced no presented frame")
  }
  (frame, renderer.unsupported_command_count())
}

///|
fn paired_distinct_colors(frame : @moui_sun_renderer.SunPixelFrame) -> Int32 {
  let bytes = frame.bytes()
  let seen : Array[UInt32] = []
  let mut index = 0
  while index + 3 < bytes.length() {
    let key = (bytes[index].to_uint() << 24) |
      (bytes[index + 1].to_uint() << 16) |
      (bytes[index + 2].to_uint() << 8) |
      bytes[index + 3].to_uint()
    if !seen.contains(key) {
      seen.push(key)
    }
    index = index + 4
  }
  seen.length()
}

///|
fn paired_nonblank(frame : @moui_sun_renderer.SunPixelFrame) -> Bool {
  let bytes = frame.bytes()
  let mut index = 0
  while index < bytes.length() {
    if bytes[index] != 0 {
      return true
    }
    index = index + 1
  }
  false
}

///|
/// Scene-specific coverage invariant: the scene must draw at least
/// one pixel different from the scene clear color, proving the
/// command batch did real work beyond the clear. The first command of
/// every paired scene is `Clear(clear_color)`, and the clear color is
/// opaque, so a drawn pixel differs in at least one channel.
fn paired_scene_invariant(
  _scene : PairedScene,
  frame : @moui_sun_renderer.SunPixelFrame,
) -> Bool {
  let bytes = frame.bytes()
  let mut index = 0
  while index + 3 < bytes.length() {
    if bytes[index + 3] == 255 {
      // Only the clear can be a fully opaque pixel of the clear color
      // in the rect/clip scenes; requiring any pixel whose RGB differs
      // from the first (clear) pixel is enough for every scene.
      if index > 0 &&
        (
          bytes[index] != bytes[0] ||
          bytes[index + 1] != bytes[1] ||
          bytes[index + 2] != bytes[2]
        ) {
        return true
      }
    }
    index = index + 4
  }
  false
}

///|
fn paired_check_scene(scene : PairedScene) -> Unit raise {
  let (first, first_unsupported) = paired_render_once(scene.commands)
  let (second, second_unsupported) = paired_render_once(scene.commands)
  if first.bytes() != second.bytes() {
    raise PairedError(
      "scene \{scene.id}: two fresh renderers produced different frames",
    )
  }
  if first_unsupported != 0 || second_unsupported != 0 {
    raise PairedError(
      "scene \{scene.id}: unsupported command count \{first_unsupported}/" +
      "\{second_unsupported}",
    )
  }
  if first.width() != paired_scene_size_px ||
    first.height() != paired_scene_size_px {
    raise PairedError(
      "scene \{scene.id}: frame is \{first.width()}x\{first.height()}, " +
      "expected \{paired_scene_size_px}x\{paired_scene_size_px}",
    )
  }
  if !paired_nonblank(first) {
    raise PairedError("scene \{scene.id}: frame is blank")
  }
  let distinct = paired_distinct_colors(first)
  if distinct < 2 {
    raise PairedError("scene \{scene.id}: only \{distinct} distinct color(s)")
  }
  if !paired_scene_invariant(scene, first) {
    raise PairedError(
      "scene \{scene.id}: no drawn pixel differs from the clear color",
    )
  }
  println(
    @json.Json::stringify(
      @json.Json::object({
        "scene": @json.Json::string(scene.id),
        "status": @json.Json::string("ok"),
        "identical_two_runs": @json.Json::boolean(true),
        "width": @json.Json::number(paired_scene_size_px.to_double()),
        "height": @json.Json::number(paired_scene_size_px.to_double()),
        "nonblank": @json.Json::boolean(true),
        "distinct_colors": @json.Json::number(distinct.to_double()),
        "unsupported_commands": @json.Json::number(0.0),
        "checksum": @json.Json::string(paired_frame_checksum(first)),
        "commands": @json.Json::number(scene.commands.length().to_double()),
        "description": @json.Json::string(scene.description),
      }),
    ),
  )
}

///|
fn paired_median(sorted : Array[Double]) -> Double {
  let count = sorted.length()
  if count % 2 == 1 {
    sorted[count / 2]
  } else {
    (sorted[count / 2 - 1] + sorted[count / 2]) / 2.0
  }
}

///|
fn paired_percentile_nearest_rank(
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
fn paired_bench_scene(scene : PairedScene) -> Unit raise {
  // One untimed warmup render on a throwaway fresh renderer.
  ignore(paired_render_once(scene.commands))
  let samples_us : Array[Double] = []
  for _ in 0..<7 {
    let renderer = paired_new_renderer()
    let start = @bench.monotonic_clock_start()
    renderer.render(scene.commands)
    let elapsed_us = @bench.monotonic_clock_end(start)
    guard elapsed_us > 0.0 else {
      raise PairedError("scene \{scene.id}: non-positive timing sample")
    }
    samples_us.push(elapsed_us)
    // The frame must be present and well formed after every sample;
    // a stale or missing frame invalidates the whole scene.
    match renderer.last_frame() {
      Some(frame) =>
        if frame.width() != paired_scene_size_px ||
          frame.height() != paired_scene_size_px {
          raise PairedError("scene \{scene.id}: timed frame has wrong geometry")
        }
      None =>
        raise PairedError("scene \{scene.id}: timed render presented no frame")
    }
    if renderer.unsupported_command_count() != 0 {
      raise PairedError(
        "scene \{scene.id}: timed render had unsupported commands",
      )
    }
  }
  let sorted = samples_us.copy()
  sorted.sort()
  let mut total = 0.0
  for sample in samples_us {
    total = total + sample
  }
  let samples_ns = samples_us.map(us => (us * 1000.0).to_int())
  println(
    @json.Json::stringify(
      @json.Json::object({
        "scene": @json.Json::string(scene.id),
        "measured_quantity": @json.Json::string(
          "SunRasterRenderer::render cold full-frame repaint on a fresh renderer (fresh canvas, clear, replay every command)",
        ),
        "warmup": @json.Json::number(1.0),
        "samples": @json.Json::number(7.0),
        "iterations": @json.Json::number(1.0),
        "samples_ns": @json.Json::array(
          samples_ns.map(sample => @json.Json::number(sample.to_double())),
        ),
        "median_ns": @json.Json::number(
          (paired_median(sorted) * 1000.0).to_int().to_double(),
        ),
        "p95_of_7_ns": @json.Json::number(
          (paired_percentile_nearest_rank(sorted, 0.95) * 1000.0)
          .to_int()
          .to_double(),
        ),
        "min_ns": @json.Json::number((sorted[0] * 1000.0).to_int().to_double()),
        "max_ns": @json.Json::number(
          (sorted[sorted.length() - 1] * 1000.0).to_int().to_double(),
        ),
        "mean_ns": @json.Json::number(
          (total / samples_us.length().to_double() * 1000.0)
          .to_int()
          .to_double(),
        ),
        "commands": @json.Json::number(scene.commands.length().to_double()),
        "description": @json.Json::string(scene.description),
        "threads": @json.Json::number(1.0),
      }),
    ),
  )
}

///|

///|
/// One paired sample for one scene: correctness gate first, then one
/// warmup and exactly one timed cold/full-repaint render on a fresh
/// renderer. The orchestrator repeats this per round and interleaves
/// the Rune side, so the timed quantity is exactly the class the
/// Rune side measures.
fn paired_one_scene(scene : PairedScene) -> Unit raise {
  paired_check_scene(scene)
  ignore(paired_render_once(scene.commands))
  let renderer = paired_new_renderer()
  let start = @bench.monotonic_clock_start()
  renderer.render(scene.commands)
  let elapsed_ns = (@bench.monotonic_clock_end(start) * 1000.0).to_int()
  guard elapsed_ns > 0 else {
    raise PairedError("scene \{scene.id}: non-positive paired-one sample")
  }
  match renderer.last_frame() {
    Some(frame) =>
      if frame.width() != paired_scene_size_px ||
        frame.height() != paired_scene_size_px {
        raise PairedError(
          "scene \{scene.id}: paired-one frame has wrong geometry",
        )
      }
    None =>
      raise PairedError(
        "scene \{scene.id}: paired-one render presented no frame",
      )
  }
  if renderer.unsupported_command_count() != 0 {
    raise PairedError(
      "scene \{scene.id}: paired-one render had unsupported commands",
    )
  }
  println(
    @json.Json::stringify(
      @json.Json::object({
        "scene": @json.Json::string(scene.id),
        "measured_quantity": @json.Json::string(
          "SunRasterRenderer::render cold full-frame repaint on a fresh renderer (fresh canvas, clear, replay every command)",
        ),
        "round_sample": @json.Json::number(1.0),
        "warmup": @json.Json::number(1.0),
        "iterations": @json.Json::number(1.0),
        "sample_ns": @json.Json::number(elapsed_ns.to_double()),
        "commands": @json.Json::number(scene.commands.length().to_double()),
        "threads": @json.Json::number(1.0),
      }),
    ),
  )
}

///|
fn paired_usage() -> String {
  "usage: moon run --target native --release benchmarks/competitors/rune/sun-paired -- <check|bench|paired-one> [scene]\n" +
  "  check        run the correctness gate for all seven jointly supported scenes\n" +
  "  bench        run the correctness gate, then one warmup and seven timed cold/full-repaint samples per scene\n" +
  "  paired-one   run the correctness gate for one scene, then one warmup and one timed sample"
}

///|
fn main {
  let args = @env.args()
  if args.length() < 2 ||
    (args[1] != "check" && args[1] != "bench" && args[1] != "paired-one") ||
    (args[1] == "paired-one" && args.length() != 3) ||
    (args[1] != "paired-one" && args.length() != 2) {
    println(paired_usage())
    @env.exit(2)
  }
  let ok = try {
    println(
      @json.Json::stringify(
        @json.Json::object({
          "kind": @json.Json::string("rune-paired-sun-metadata"),
          "os": @json.Json::string(rune_paired_host_os()),
          "arch": @json.Json::string(rune_paired_host_arch()),
          "git_sha": @json.Json::string(rune_paired_git_sha()),
          "scene_size_px": @json.Json::number(paired_scene_size_px.to_double()),
          "scale_factor": @json.Json::number(1.0),
          "threads": @json.Json::number(1.0),
        }),
      ),
    )
    if args[1] == "paired-one" {
      let mut found = false
      for scene in paired_scenes() {
        if scene.id == args[2] {
          found = true
          paired_one_scene(scene)
        }
      }
      guard found else { raise PairedError("unknown paired scene: \{args[2]}") }
    } else {
      let scenes = paired_scenes()
      for scene in scenes {
        paired_check_scene(scene)
      }
      if args[1] == "bench" {
        for scene in paired_scenes() {
          paired_bench_scene(scene)
        }
      }
    }
    true
  } catch {
    PairedError(message) => {
      println("paired sun failed: \{message}")
      false
    }
    _ => {
      println("paired sun failed: unexpected error")
      false
    }
  }
  if !ok {
    @env.exit(1)
  }
}
