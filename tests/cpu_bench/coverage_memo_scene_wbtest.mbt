///|
fn cpu_bench_memo_render_scene(
  scene : CpuBenchScene,
  enabled : Bool,
) -> (
  FixedArray[Byte],
  Array[@sun_graphics.PixelRect],
  @sun_graphics.SunCoverageMemoStats,
  String,
) raise {
  let frames : Array[@moui_sun_renderer.SunPixelFrame] = []
  let renderer = @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(
        width=cpu_bench_scene_size_px.to_double(),
        height=cpu_bench_scene_size_px.to_double(),
      ),
      scale_factor=1.0,
    ),
    @moui_sun_renderer.SunPresentTarget::new(
      description="cpu-bench-memo-differential",
      present=frame => {
        frames.push(frame)
        true
      },
    ),
  )
  renderer.canvas.set_coverage_memo_enabled(enabled)
  renderer.render(scene.commands)
  guard frames.length() > 0 else { fail("expected Sun frame") }
  let frame = frames[0]
  let checksum = cpu_bench_frame_checksum(frame)
  let pixels = frame.snapshot().pixels()
  let copy : FixedArray[Byte] = FixedArray::make(pixels.length(), 0)
  FixedArray::unsafe_blit(copy, 0, pixels, 0, pixels.length())
  let dirty = renderer.canvas.get_dirty_region().get_rects()
  (copy, dirty, renderer.canvas.coverage_memo_stats(), checksum)
}

///|
test "cpu bench scene coverage memo differential matches checksums and dirty regions" {
  let baseline : Map[String, String] = Map([])
  baseline.set("rect", "fnv1a32:1441775045")
  baseline.set("rounded", "fnv1a32:4159197229")
  baseline.set("gradient", "fnv1a32:1248592228")
  baseline.set("shadow", "fnv1a32:1010380470")
  baseline.set("text", "fnv1a32:3370805912")
  baseline.set("image", "fnv1a32:2153114261")
  baseline.set("clip", "fnv1a32:753448133")
  baseline.set("transform", "fnv1a32:1044765007")
  baseline.set("layer", "fnv1a32:1582491690")
  for scene in cpu_bench_scenes() {
    let (enabled_pixels, enabled_dirty, enabled_stats, enabled_checksum) = cpu_bench_memo_render_scene(
      scene, true,
    )
    let (disabled_pixels, disabled_dirty, disabled_stats, disabled_checksum) = cpu_bench_memo_render_scene(
      scene, false,
    )
    assert_eq(enabled_pixels.length(), disabled_pixels.length())
    for index in 0..<enabled_pixels.length() {
      assert_eq(enabled_pixels[index].to_int(), disabled_pixels[index].to_int())
    }
    assert_eq(enabled_checksum, disabled_checksum)
    match baseline.get(scene.id) {
      Some(reference) => assert_eq(enabled_checksum, reference)
      None => fail("baseline missing scene \{scene.id}")
    }
    assert_eq(enabled_dirty.length(), disabled_dirty.length())
    for index in 0..<enabled_dirty.length() {
      assert_eq(enabled_dirty[index], disabled_dirty[index])
    }
    assert_true(disabled_stats.cache_hits() == 0)
    assert_true(disabled_stats.lookup_hash_calls() == 0)
    assert_true(enabled_stats.total_rows() == disabled_stats.total_rows())
    assert_true(enabled_stats.straight_rows() == disabled_stats.straight_rows())
    assert_true(enabled_stats.sampled_rows() == disabled_stats.sampled_rows())
    assert_true(
      enabled_stats.span_at_calls() + enabled_stats.span_at_saved() ==
      disabled_stats.span_at_calls(),
    )
    assert_true(
      enabled_stats.sqrt_calls() + enabled_stats.sqrt_saved() ==
      disabled_stats.sqrt_calls(),
    )
    assert_true(
      enabled_stats.accumulation_span_calls() >=
      enabled_stats.snapshot_accumulation_span_calls(),
    )
    assert_true(
      enabled_stats.accumulation_writes() >=
      enabled_stats.snapshot_accumulation_writes(),
    )
    assert_true(
      enabled_stats.fringe_row_calls() == disabled_stats.fringe_row_calls() &&
      enabled_stats.fringe_pixels() == disabled_stats.fringe_pixels(),
    )
    assert_true(enabled_stats.cache_bytes() <= 1048576)
    if scene.id == "rounded" || scene.id == "transform" {
      let live_miss_spans = enabled_stats.accumulation_span_calls() -
        enabled_stats.snapshot_accumulation_span_calls()
      let live_miss_writes = enabled_stats.accumulation_writes() -
        enabled_stats.snapshot_accumulation_writes()
      let live_hit_spans = disabled_stats.accumulation_span_calls() -
        live_miss_spans
      let live_hit_writes = disabled_stats.accumulation_writes() -
        live_miss_writes
      assert_true(live_miss_spans >= 0 && live_miss_writes >= 0)
      assert_true(live_hit_spans >= 0 && live_hit_writes >= 0)
      println(
        "\{scene.id}: paints=\{enabled_stats.paint_calls()} " +
        "rows=\{enabled_stats.total_rows()} " +
        "straight=\{enabled_stats.straight_rows()} " +
        "sampled=\{enabled_stats.sampled_rows()} " +
        "hole_rows=\{enabled_stats.sampled_hole_rows()} " +
        "clip_collapsed=\{enabled_stats.clip_collapsed_rows()} " +
        "hits=\{enabled_stats.cache_hits()} " +
        "misses=\{enabled_stats.cache_misses()} " +
        "evictions=\{enabled_stats.cache_evictions()} " +
        "rejections=\{enabled_stats.cache_rejections()} " +
        "span_at=\{enabled_stats.span_at_calls()} " +
        "span_at_saved=\{enabled_stats.span_at_saved()} " +
        "span_at_disabled=\{disabled_stats.span_at_calls()} " +
        "sqrt=\{enabled_stats.sqrt_calls()} " +
        "sqrt_saved=\{enabled_stats.sqrt_saved()} " +
        "sqrt_disabled=\{disabled_stats.sqrt_calls()} " +
        "accum_span=\{enabled_stats.accumulation_span_calls()} " +
        "snapshot_span_reuse=\{enabled_stats.accumulation_span_saved()} " +
        "accum_span_disabled=\{disabled_stats.accumulation_span_calls()} " +
        "accum_writes=\{enabled_stats.accumulation_writes()} " +
        "snapshot_writes_reuse=\{enabled_stats.accumulation_writes_saved()} " +
        "accum_writes_disabled=\{disabled_stats.accumulation_writes()} " +
        "snapshot_span=\{enabled_stats.snapshot_accumulation_span_calls()} " +
        "snapshot_writes=\{enabled_stats.snapshot_accumulation_writes()} " +
        "fringe_rows=\{enabled_stats.fringe_row_calls()} " +
        "fringe_pixels=\{enabled_stats.fringe_pixels()} " +
        "fringe_rows_disabled=\{disabled_stats.fringe_row_calls()} " +
        "fringe_pixels_disabled=\{disabled_stats.fringe_pixels()} " +
        "lookups=\{enabled_stats.lookup_hash_calls()} " +
        "key_compares=\{enabled_stats.key_comparisons()} " +
        "key_builds=\{enabled_stats.key_build_calls()} " +
        "hashes=\{enabled_stats.hash_calls()} " +
        "reconstruction=\{enabled_stats.reconstruction_checks()} " +
        "snapshot_builds=\{enabled_stats.snapshot_builds()} " +
        "entries=\{enabled_stats.cache_entries()} " +
        "live_hit_span_avoided=\{live_hit_spans} " +
        "live_hit_writes_avoided=\{live_hit_writes}",
      )
    }
  }
}
