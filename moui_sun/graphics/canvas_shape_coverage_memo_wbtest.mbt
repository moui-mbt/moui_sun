///|
fn memo_test_pair(
  width : Int32,
  height : Int32,
  background : Color,
) -> (Canvas, Canvas) {
  let enabled = Canvas::new(width, height)
  enabled.clear(background)
  enabled.clear_dirty_region()
  let disabled = Canvas::new(width, height)
  disabled.clear(background)
  disabled.clear_dirty_region()
  disabled.set_coverage_memo_enabled(false)
  (enabled, disabled)
}

///|
fn memo_test_canvas_pixels_equal(left : Canvas, right : Canvas) -> Bool {
  let left_pixmap = left.get_pixmap()
  let right_pixmap = right.get_pixmap()
  if left_pixmap.get_width() != right_pixmap.get_width() ||
    left_pixmap.get_height() != right_pixmap.get_height() {
    return false
  }
  for y in 0..<left_pixmap.get_height() {
    for x in 0..<left_pixmap.get_width() {
      if left_pixmap.get_pixel(x, y) != right_pixmap.get_pixel(x, y) {
        return false
      }
    }
  }
  true
}

///|
fn memo_test_dirty_equal(left : Canvas, right : Canvas) -> Bool {
  let left_rects = left.get_dirty_region().get_rects()
  let right_rects = right.get_dirty_region().get_rects()
  if left_rects.length() != right_rects.length() {
    return false
  }
  for index in 0..<left_rects.length() {
    if left_rects[index] != right_rects[index] {
      return false
    }
  }
  true
}

///|
fn assert_memo_differential(left : Canvas, right : Canvas) -> Unit raise {
  assert_true(memo_test_canvas_pixels_equal(left, right))
  assert_true(memo_test_dirty_equal(left, right))
}

///|
fn assert_memo_step(left : Canvas, right : Canvas) -> Unit raise {
  assert_memo_differential(left, right)
  left.clear_dirty_region()
  right.clear_dirty_region()
}

///|
fn memo_test_key(id : Int32, hash : UInt64) -> SunCoverageMemoKey {
  let raw = FixedArray::make(sun_memo_expected_raw_len, 0UL)
  raw[sun_memo_kind] = id.to_double().reinterpret_as_uint64()
  { raw, hash, }
}

///|
fn memo_test_snapshot(
  width : Int32,
  has_hole : Bool,
  band_lo : Double,
  outer_uniform~ : Bool = true,
) -> SunCoverageMemoSnapshot {
  let outer_lo = FixedArray::make(sun_shape_coverage_steps, 0.0)
  let outer_hi = FixedArray::make(sun_shape_coverage_steps, width.to_double())
  let hole_lo = FixedArray::make(sun_shape_coverage_steps, 0.0)
  let hole_hi = FixedArray::make(sun_shape_coverage_steps, 0.0)
  let cover : Array[Double] = Array::make(width, 0.25)
  let fringe_cover : Array[Double] = Array::make(width, 0.25)
  let band_hi = width.to_double()
  let union_hi = width.to_double()
  let digest = sun_memo_snapshot_digest(
    cover, fringe_cover, outer_lo, outer_hi, hole_lo, hole_hi, 0, width, band_lo,
    band_hi, 0.0, union_hi, 0.0, 0.0, true, false, outer_uniform, has_hole, 0, 0,
  )
  {
    cover,
    fringe_cover,
    outer_lo,
    outer_hi,
    hole_lo,
    hole_hi,
    left: 0,
    right: width,
    band_lo,
    band_hi,
    union_lo: 0.0,
    union_hi,
    hole_band_lo: 0.0,
    hole_band_hi: 0.0,
    band_ok: true,
    hole_band_ok: false,
    outer_uniform,
    has_hole,
    accumulation_span_calls: 0,
    accumulation_writes: 0,
    digest,
  }
}

///|
fn memo_test_tiny_snapshot() -> SunCoverageMemoSnapshot {
  {
    cover: [],
    fringe_cover: [],
    outer_lo: FixedArray::make(0, 0.0),
    outer_hi: FixedArray::make(0, 0.0),
    hole_lo: FixedArray::make(0, 0.0),
    hole_hi: FixedArray::make(0, 0.0),
    left: 0,
    right: 0,
    band_lo: 0.0,
    band_hi: 0.0,
    union_lo: 0.0,
    union_hi: 0.0,
    hole_band_lo: 0.0,
    hole_band_hi: 0.0,
    band_ok: false,
    hole_band_ok: false,
    outer_uniform: true,
    has_hole: false,
    accumulation_span_calls: 0,
    accumulation_writes: 0,
    digest: 0UL,
  }
}

///|
test "coverage memo raw f64 bits are portable and distinguish signed zero" {
  assert_eq((0.0 : Double).reinterpret_as_uint64(), 0UL)
  assert_eq((-0.0 : Double).reinterpret_as_uint64(), 0x8000000000000000UL)
  assert_eq((1.0 : Double).reinterpret_as_uint64(), 0x3ff0000000000000UL)
  assert_eq((1.5 : Double).reinterpret_as_uint64(), 0x3ff8000000000000UL)
  assert_eq(0x3ff0000000000000UL.reinterpret_as_double(), 1.0)
  assert_eq(0x8000000000000000UL.reinterpret_as_double(), -0.0)
  assert_true(!sun_memo_valid_f64(-0.0))
  assert_true(sun_memo_valid_f64(0.0))
}

///|
test "coverage memo safety predicates reject signed zero and quantization boundaries" {
  assert_true(!sun_memo_valid_f64(-0.0))
  assert_true(!sun_coverage_memo_coverage_byte_safe(-0.0))
  assert_true(sun_coverage_memo_coverage_byte_safe(0.0))
  // coverage 0.5 makes value*255+0.5 exactly 128, a truncation boundary.
  assert_true(!sun_coverage_memo_coverage_byte_safe(0.5))
  assert_true(sun_coverage_memo_coverage_byte_safe(0.25))
  assert_true(sun_coverage_memo_coverage_byte_safe(1.0))
  assert_true(sun_coverage_memo_coverage_byte_safe(1.25))
  assert_true(!sun_coverage_memo_geometry_boundary_safe(-0.0))
  assert_true(!sun_coverage_memo_geometry_boundary_safe(1.0000000001))
  assert_true(!sun_coverage_memo_geometry_boundary_safe(1.9999999999))
  assert_true(sun_coverage_memo_geometry_boundary_safe(1.25))
  assert_true(sun_coverage_memo_geometry_boundary_safe(-2.0))
}

///|
test "coverage memo outer-uniform predicate rejects slop disagreement and signed zero" {
  let same_lo = FixedArray::make(sun_shape_coverage_steps, 1.0)
  let same_hi = FixedArray::make(sun_shape_coverage_steps, 3.0)
  match sun_memo_outer_uniform_safe(same_lo, same_hi) {
    Some((uniform, _)) => assert_true(uniform)
    None => fail("identical finite spans must produce a result")
  }
  let slop_lo = FixedArray::make(sun_shape_coverage_steps, 1.0)
  slop_lo[3] = 1.0000000001
  match sun_memo_outer_uniform_safe(slop_lo, same_hi) {
    None => ()
    Some(_) => fail("slop-sized disagreement must reject the row")
  }
  let clear_diff = FixedArray::make(sun_shape_coverage_steps, 1.0)
  clear_diff[3] = 1.1
  match sun_memo_outer_uniform_safe(clear_diff, same_hi) {
    Some((uniform, _)) => assert_true(!uniform)
    None => fail("a clear sample difference must remain non-uniform")
  }
  let signed_zero = FixedArray::make(sun_shape_coverage_steps, -0.0)
  match sun_memo_outer_uniform_safe(signed_zero, same_hi) {
    None => ()
    Some(_) => fail("signed zero must reject the outer-uniform predicate")
  }
}

///|
test "coverage memo key equality validates raw slots and ignores hash buckets" {
  let first = memo_test_key(1, 9UL)
  let second = memo_test_key(2, 9UL)
  let collision = memo_test_key(1, 9UL)
  assert_true(!sun_memo_keys_equal(first, second))
  assert_true(sun_memo_keys_equal(first, collision))
  assert_true(sun_memo_key_slots_valid(first))
  collision.raw[sun_memo_has_hole] = (-0.0 : Double).reinterpret_as_uint64()
  assert_true(!sun_memo_key_slots_valid(collision))
  assert_true(!sun_memo_keys_equal(first, collision))
}

///|
test "coverage memo bounded LRU eviction respects lookup recency" {
  let canvas = Canvas::new(4, 4)
  for index in 0..<1024 {
    ignore(
      canvas.sun_coverage_memo_insert(
        memo_test_key(index, index.to_double().reinterpret_as_uint64()),
        memo_test_tiny_snapshot(),
      ),
    )
  }
  assert_true(canvas.coverage_memo_entries.length() > 0)
  assert_true(canvas.coverage_memo_entries.length() <= 1024)
  assert_true(
    canvas.sun_coverage_memo_lookup_entry(
      memo_test_key(0, 0.0.reinterpret_as_uint64()),
    )
    is Some(_),
  )
  ignore(
    canvas.sun_coverage_memo_insert(
      memo_test_key(1024, 1024.0.reinterpret_as_uint64()),
      memo_test_tiny_snapshot(),
    ),
  )
  let stats = canvas.coverage_memo_stats()
  assert_true(stats.cache_entries() <= 1024)
  assert_true(stats.cache_bytes() <= 1048576)
  assert_true(stats.cache_evictions() >= 1)
  assert_true(
    canvas.sun_coverage_memo_lookup_entry(
      memo_test_key(0, 0.0.reinterpret_as_uint64()),
    )
    is Some(_),
  )
  assert_true(
    canvas.sun_coverage_memo_lookup_entry(
      memo_test_key(1, 1.0.reinterpret_as_uint64()),
    )
    is None,
  )
}

///|
test "coverage memo byte cap evicts before the entry cap" {
  let canvas = Canvas::new(4, 4)
  for index in 0..<62 {
    ignore(
      canvas.sun_coverage_memo_insert(
        memo_test_key(index, index.to_double().reinterpret_as_uint64()),
        memo_test_snapshot(1000, false, 0.0),
      ),
    )
  }
  let stats = canvas.coverage_memo_stats()
  assert_true(stats.cache_entries() < 1024)
  assert_true(stats.cache_bytes() <= 1048576)
  assert_true(stats.cache_evictions() > 0)
}

///|
test "coverage memo oversized snapshots and malformed derived fields fail closed" {
  let canvas = Canvas::new(4, 4)
  assert_true(
    !canvas.sun_coverage_memo_insert(
      memo_test_key(0, 0.0.reinterpret_as_uint64()),
      memo_test_snapshot(7000, false, 0.0),
    ),
  )
  let op = SunCoverageMemoOp::rounded_fill(
    SunRoundedRectSpan::new(0.0, 0.0, 4.0, 4.0, 1.0),
  )
  let wrong_uniform = memo_test_snapshot(4, false, 0.0, outer_uniform=false)
  assert_true(sun_memo_snapshot_values_valid(wrong_uniform))
  assert_true(!sun_memo_snapshot_geometry_consistent(wrong_uniform, op))
  let wrong_hole = memo_test_snapshot(4, true, 0.0)
  assert_true(!sun_memo_snapshot_geometry_consistent(wrong_hole, op))
  let consistent = memo_test_snapshot(4, false, 0.0)
  consistent.cover[1] = 0.75
  assert_true(!sun_memo_snapshot_values_valid(consistent))
}

///|
test "coverage memo hash collisions compare complete raw keys" {
  let canvas = Canvas::new(4, 4)
  let first = memo_test_key(1, 9UL)
  let second = memo_test_key(2, 9UL)
  ignore(
    canvas.sun_coverage_memo_insert(first, memo_test_snapshot(4, false, 0.0)),
  )
  ignore(
    canvas.sun_coverage_memo_insert(second, memo_test_snapshot(4, false, 0.0)),
  )
  assert_true(
    canvas.sun_coverage_memo_lookup_entry(memo_test_key(1, 9UL)) is Some(_),
  )
  assert_true(
    canvas.sun_coverage_memo_lookup_entry(memo_test_key(2, 9UL)) is Some(_),
  )
  assert_true(
    canvas.sun_coverage_memo_lookup_entry(memo_test_key(3, 9UL)) is None,
  )
  let stats = canvas.coverage_memo_stats()
  assert_true(stats.key_comparisons() >= stats.lookup_hash_calls())
}

///|
test "coverage memo rejects NaN Inf and signed-zero geometry keys" {
  let canvas = Canvas::new(24, 24)
  let op = SunCoverageMemoOp::rounded_fill(
    SunRoundedRectSpan::new(1.25, 1.25, 9.25, 7.25, 2.0),
  )
  let nan = (0.0 : Double) / (0.0 : Double)
  let inf = (1.0 : Double) / (0.0 : Double)
  assert_true(
    canvas.sun_coverage_memo_make_key_for_row(
      op, nan, 1.25, 9.25, 7.25, 0, 0, 16, 16, 1,
    )
    is None,
  )
  assert_true(
    canvas.sun_coverage_memo_make_key_for_row(
      op, 1.25, 1.25, inf, 7.25, 0, 0, 16, 16, 1,
    )
    is None,
  )
  assert_true(
    canvas.sun_coverage_memo_make_key_for_row(
      op, -0.0, 1.25, 9.25, 7.25, 0, 0, 16, 16, 1,
    )
    is None,
  )
}

///|
test "coverage memo malformed snapshots fail closed" {
  let snapshot = memo_test_snapshot(4, false, 0.0)
  assert_true(sun_memo_snapshot_values_valid(snapshot))
  let signed_zero = memo_test_snapshot(4, false, -0.0)
  assert_true(!sun_memo_snapshot_values_valid(signed_zero))
  snapshot.cover[1] = (0.0 : Double) / (0.0 : Double)
  assert_true(!sun_memo_snapshot_values_valid(snapshot))
}

///|
test "coverage memo translation-invariant fills hit and match unchanged pixels" {
  let (enabled, disabled) = memo_test_pair(64, 40, Color::white())
  let paint = Paint::new().set_color(Color::black()).set_opacity(0.75)
  enabled.fill_rounded_rect(4.25, 4.25, 20.0, 14.0, 5.0, paint)
  disabled.fill_rounded_rect(4.25, 4.25, 20.0, 14.0, 5.0, paint)
  assert_memo_step(enabled, disabled)
  enabled.fill_rounded_rect(34.25, 14.25, 20.0, 14.0, 5.0, paint)
  disabled.fill_rounded_rect(34.25, 14.25, 20.0, 14.0, 5.0, paint)
  assert_memo_step(enabled, disabled)
  let stats = enabled.coverage_memo_stats()
  assert_true(stats.cache_hits() > 0)
  assert_true(stats.cache_misses() > 0)
  assert_true(stats.cache_bytes() <= 1048576)
  assert_true(stats.span_at_saved() > 0)
  assert_true(stats.sqrt_saved() > 0)
}

///|
test "coverage memo near-boundary geometry falls back to unchanged coverage" {
  let (enabled, disabled) = memo_test_pair(48, 40, Color::white())
  let paint = Paint::new().set_color(Color::black()).set_opacity(0.75)
  enabled.fill_rounded_rect(1.0000000001, 1.25, 20.0, 14.0, 5.0, paint)
  disabled.fill_rounded_rect(1.0000000001, 1.25, 20.0, 14.0, 5.0, paint)
  assert_memo_differential(enabled, disabled)
  let stats = enabled.coverage_memo_stats()
  assert_true(stats.cache_rejections() > 0)
  assert_true(stats.cache_bytes() <= 1048576)
}

///|
test "coverage memo clamped and narrow rounded fills match unchanged pixels" {
  let (enabled, disabled) = memo_test_pair(48, 40, Color::white())
  let paint = Paint::new()
    .set_color(Color::new(r=30, g=80, b=190, a=255))
    .set_opacity(0.8)
  let geometries : Array[(Double, Double, Double, Double, Double)] = [
    (1.25, 1.25, 12.0, 18.0, 0.0),
    (17.25, 1.25, 12.0, 18.0, 6.0),
    (33.25, 1.25, 12.0, 18.0, 20.0),
    (1.25, 22.25, 2.0, 12.0, 5.0),
    (6.25, 22.25, 12.0, 2.0, 5.0),
    (22.25, 22.25, 0.4, 0.3, 2.0),
  ]
  for geometry in geometries {
    let (x, y, width, height, radius) = geometry
    enabled.fill_rounded_rect(x, y, width, height, radius, paint)
    disabled.fill_rounded_rect(x, y, width, height, radius, paint)
    assert_memo_step(enabled, disabled)
  }
}

///|
test "coverage memo row and canvas width changes miss instead of reusing stale rows" {
  let (enabled, disabled) = memo_test_pair(64, 40, Color::white())
  let paint = Paint::new().set_color(Color::black()).set_opacity(0.7)
  enabled.fill_rounded_rect(6.25, 4.25, 22.0, 16.0, 6.0, paint)
  disabled.fill_rounded_rect(6.25, 4.25, 22.0, 16.0, 6.0, paint)
  assert_memo_step(enabled, disabled)
  let wide_stats = enabled.coverage_memo_stats()
  enabled.fill_rounded_rect(6.25, 4.25, 14.0, 16.0, 6.0, paint)
  disabled.fill_rounded_rect(6.25, 4.25, 14.0, 16.0, 6.0, paint)
  assert_memo_step(enabled, disabled)
  let narrow_stats = enabled.coverage_memo_stats()
  assert_true(narrow_stats.cache_misses() > wide_stats.cache_misses())
  assert_true(narrow_stats.cache_bytes() > wide_stats.cache_bytes())
  enabled.fill_rounded_rect(6.25, 12.25, 22.0, 16.0, 6.0, paint)
  disabled.fill_rounded_rect(6.25, 12.25, 22.0, 16.0, 6.0, paint)
  assert_memo_step(enabled, disabled)
  let repeated_stats = enabled.coverage_memo_stats()
  assert_true(repeated_stats.cache_hits() > narrow_stats.cache_hits())
  let narrow = Canvas::new(24, 24)
  let wide = Canvas::new(40, 24)
  let op = SunCoverageMemoOp::rounded_fill(
    SunRoundedRectSpan::new(1.25, 1.25, 9.25, 7.25, 2.0),
  )
  let narrow_key = narrow.sun_coverage_memo_make_key_for_row(
    op, 1.25, 1.25, 9.25, 7.25, 1, 10, 1, 8, 2,
  )
  let wide_key = wide.sun_coverage_memo_make_key_for_row(
    op, 1.25, 1.25, 9.25, 7.25, 1, 10, 1, 8, 2,
  )
  match (narrow_key, wide_key) {
    (Some(a), Some(b)) => assert_true(!sun_memo_keys_equal(a, b))
    _ => fail("expected canonical keys for both canvas widths")
  }
}

///|
test "coverage memo fills, rings, no-hole strokes, widths, and zero stroke match" {
  let (enabled, disabled) = memo_test_pair(96, 64, Color::white())
  let fill_paint = Paint::new().set_color(Color::black()).set_opacity(0.65)
  enabled.fill_rounded_rect(4.25, 4.25, 30.0, 20.0, 6.0, fill_paint)
  disabled.fill_rounded_rect(4.25, 4.25, 30.0, 20.0, 6.0, fill_paint)
  assert_memo_step(enabled, disabled)
  let ring_paint = Paint::new()
    .set_color(Color::red())
    .set_style(Stroke)
    .set_stroke_width(2.0)
    .set_opacity(0.8)
  enabled.stroke_rounded_rect(40.25, 4.25, 32.0, 22.0, 8.0, ring_paint)
  disabled.stroke_rounded_rect(40.25, 4.25, 32.0, 22.0, 8.0, ring_paint)
  assert_memo_step(enabled, disabled)
  let wide_paint = Paint::new()
    .set_color(Color::blue())
    .set_style(Stroke)
    .set_stroke_width(14.0)
    .set_opacity(0.8)
  enabled.stroke_rounded_rect(4.25, 34.25, 26.0, 18.0, 5.0, wide_paint)
  disabled.stroke_rounded_rect(4.25, 34.25, 26.0, 18.0, 5.0, wide_paint)
  assert_memo_step(enabled, disabled)
  let zero_width = Paint::new()
    .set_color(Color::green())
    .set_style(Stroke)
    .set_stroke_width(0.0)
  enabled.stroke_rounded_rect(40.25, 38.25, 20.0, 12.0, 3.0, zero_width)
  disabled.stroke_rounded_rect(40.25, 38.25, 20.0, 12.0, 3.0, zero_width)
  assert_memo_step(enabled, disabled)
  let stats = enabled.coverage_memo_stats()
  assert_true(stats.sampled_hole_rows() > 0)
  assert_true(stats.clip_collapsed_rows() >= 0)
}

///|
test "coverage memo disabled and enabled deterministic counters differ only in cache work" {
  let (enabled, disabled) = memo_test_pair(64, 48, Color::white())
  let paint = Paint::new()
    .set_color(Color::new(r=40, g=90, b=180, a=255))
    .set_opacity(0.7)
  for _ in 0..<2 {
    enabled.fill_rounded_rect(6.25, 6.25, 22.0, 18.0, 6.0, paint)
    disabled.fill_rounded_rect(6.25, 6.25, 22.0, 18.0, 6.0, paint)
  }
  assert_memo_differential(enabled, disabled)
  let before = disabled.coverage_memo_stats()
  let after = enabled.coverage_memo_stats()
  assert_eq(before.paint_calls(), 2)
  assert_eq(after.paint_calls(), 2)
  assert_eq(before.sampled_rows(), after.sampled_rows())
  assert_true(before.total_rows() > 0)
  assert_true(before.span_at_calls() > 0)
  assert_true(before.sqrt_calls() > 0)
  assert_true(before.accumulation_span_calls() > 0)
  assert_true(before.accumulation_writes() > 0)
  assert_eq(before.cache_hits(), 0)
  assert_eq(before.lookup_hash_calls(), 0)
  assert_eq(before.key_build_calls(), 0)
  assert_eq(before.snapshot_builds(), 0)
  assert_true(after.cache_hits() > 0)
  assert_true(after.cache_misses() > 0)
  assert_true(after.cache_entries() > 0)
  assert_true(after.cache_bytes() > 0)
  assert_true(after.snapshot_builds() > 0)
  assert_true(after.span_at_calls() < before.span_at_calls())
  assert_true(after.span_at_saved() > 0)
  assert_true(after.sqrt_saved() > 0)
  assert_true(after.snapshot_accumulation_span_calls() > 0)
  assert_true(after.accumulation_span_saved() > 0)
  assert_true(after.accumulation_writes_saved() > 0)
  assert_true(after.lookup_hash_calls() > 0)
  assert_true(after.key_build_calls() > 0)
  assert_true(after.hash_calls() > 0)
  assert_true(after.reconstruction_checks() > 0)
}

///|
test "coverage memo zero-coverage and zero-opacity rows do not dirty or write" {
  let (enabled, disabled) = memo_test_pair(32, 24, Color::white())
  let solid_paint = Paint::new().set_color(Color::black())
  enabled.set_clip_rect(Rect::new(x=20.0, y=12.0, width=4.0, height=4.0))
  disabled.set_clip_rect(Rect::new(x=20.0, y=12.0, width=4.0, height=4.0))
  enabled.fill_rounded_rect(0.25, 0.25, 8.0, 8.0, 3.0, solid_paint)
  disabled.fill_rounded_rect(0.25, 0.25, 8.0, 8.0, 3.0, solid_paint)
  assert_memo_differential(enabled, disabled)
  assert_true(enabled.get_dirty_region().is_empty())
  let (zero_enabled, zero_disabled) = memo_test_pair(32, 24, Color::white())
  let transparent = Paint::new().set_color(Color::black()).set_opacity(0.0)
  zero_enabled.fill_rounded_rect(4.25, 4.25, 12.0, 10.0, 4.0, transparent)
  zero_disabled.fill_rounded_rect(4.25, 4.25, 12.0, 10.0, 4.0, transparent)
  assert_memo_differential(zero_enabled, zero_disabled)
  assert_true(zero_enabled.get_dirty_region().is_empty())
}

///|
test "coverage memo clip save restore transform and fractional boundaries match" {
  let (enabled, disabled) = memo_test_pair(80, 64, Color::white())
  let paint = Paint::new()
    .set_color(Color::new(r=20, g=90, b=160, a=255))
    .set_opacity(0.7)
  enabled.save()
  disabled.save()
  let clip = Rect::new(x=7.5, y=4.25, width=40.0, height=32.25)
  enabled.set_clip_rect(clip)
  disabled.set_clip_rect(clip)
  enabled.fill_rounded_rect(2.25, 2.25, 24.0, 22.0, 10.0, paint)
  disabled.fill_rounded_rect(2.25, 2.25, 24.0, 22.0, 10.0, paint)
  assert_memo_step(enabled, disabled)
  enabled.fill_rounded_rect(40.25, 12.25, 24.0, 22.0, 10.0, paint)
  disabled.fill_rounded_rect(40.25, 12.25, 24.0, 22.0, 10.0, paint)
  assert_memo_step(enabled, disabled)
  ignore(enabled.restore())
  ignore(disabled.restore())
  let transform = Transform::affine(a=2.0, b=0.0, c=0.0, d=2.0, tx=1.5, ty=0.5)
  enabled.set_transform(transform)
  disabled.set_transform(transform)
  enabled.fill_rounded_rect(3.25, 2.25, 10.0, 8.0, 3.0, paint)
  disabled.fill_rounded_rect(3.25, 2.25, 10.0, 8.0, 3.0, paint)
  assert_memo_step(enabled, disabled)
  enabled.reset_transform()
  disabled.reset_transform()
  enabled.intersect_clip_rect(Rect::new(x=6.0, y=6.0, width=20.0, height=20.0))
  disabled.intersect_clip_rect(Rect::new(x=6.0, y=6.0, width=20.0, height=20.0))
  enabled.fill_rounded_rect(4.25, 4.25, 18.0, 18.0, 5.0, paint)
  disabled.fill_rounded_rect(4.25, 4.25, 18.0, 18.0, 5.0, paint)
  assert_memo_step(enabled, disabled)
  enabled.clear_clip()
  disabled.clear_clip()
}

///|
test "coverage memo nonopaque Source and SourceOver fall back correctly" {
  let background = Color::new(r=255, g=255, b=255, a=128)
  let (enabled, disabled) = memo_test_pair(44, 32, background)
  let source_over = Paint::new()
    .set_color(Color::red())
    .set_blend_mode(SourceOver)
    .set_opacity(0.6)
  let source = Paint::new()
    .set_color(Color::blue())
    .set_blend_mode(Source)
    .set_opacity(0.6)
  enabled.fill_rounded_rect(4.25, 4.25, 18.0, 14.0, 5.0, source_over)
  disabled.fill_rounded_rect(4.25, 4.25, 18.0, 14.0, 5.0, source_over)
  assert_memo_step(enabled, disabled)
  enabled.fill_rounded_rect(22.25, 10.25, 18.0, 14.0, 5.0, source)
  disabled.fill_rounded_rect(22.25, 10.25, 18.0, 14.0, 5.0, source)
  assert_memo_step(enabled, disabled)
  let stats = enabled.coverage_memo_stats()
  assert_true(stats.cache_rejections() > 0)
}

///|
test "coverage memo opaque Source SourceOver paint color changes and opacity match" {
  let (enabled, disabled) = memo_test_pair(48, 40, Color::white())
  let first = Paint::new()
    .set_color(Color::red())
    .set_blend_mode(SourceOver)
    .set_opacity(0.55)
  let second = Paint::new()
    .set_color(Color::blue())
    .set_blend_mode(SourceOver)
    .set_opacity(0.9)
  let source = Paint::new()
    .set_color(Color::green())
    .set_blend_mode(Source)
    .set_opacity(0.7)
  enabled.fill_rounded_rect(4.25, 4.25, 20.0, 16.0, 6.0, first)
  disabled.fill_rounded_rect(4.25, 4.25, 20.0, 16.0, 6.0, first)
  assert_memo_step(enabled, disabled)
  enabled.fill_rounded_rect(4.25, 4.25, 20.0, 16.0, 6.0, second)
  disabled.fill_rounded_rect(4.25, 4.25, 20.0, 16.0, 6.0, second)
  assert_memo_step(enabled, disabled)
  enabled.fill_rounded_rect(24.25, 14.25, 20.0, 16.0, 6.0, source)
  disabled.fill_rounded_rect(24.25, 14.25, 20.0, 16.0, 6.0, source)
  assert_memo_step(enabled, disabled)
  let stats = enabled.coverage_memo_stats()
  assert_true(stats.cache_hits() > 0)
}

///|
test "coverage memo corrupted stale entry is rejected and recomputed" {
  let (enabled, disabled) = memo_test_pair(44, 32, Color::white())
  let paint = Paint::new().set_color(Color::black()).set_opacity(0.75)
  enabled.fill_rounded_rect(4.25, 4.25, 18.0, 14.0, 5.0, paint)
  disabled.fill_rounded_rect(4.25, 4.25, 18.0, 14.0, 5.0, paint)
  assert_true(enabled.coverage_memo_entries.length() > 0)
  enabled.coverage_memo_entries[0].snapshot.cover[0] = enabled.coverage_memo_entries[0].snapshot.cover[0] +
    0.125
  enabled.clear_dirty_region()
  disabled.clear_dirty_region()
  enabled.fill_rounded_rect(4.25, 4.25, 18.0, 14.0, 5.0, paint)
  disabled.fill_rounded_rect(4.25, 4.25, 18.0, 14.0, 5.0, paint)
  assert_memo_differential(enabled, disabled)
  let stats = enabled.coverage_memo_stats()
  assert_true(stats.cache_rejections() > 0)
  assert_true(stats.cache_evictions() > 0)
}

///|
test "coverage memo reset and transform changes clear entries without stale reuse" {
  let (enabled, disabled) = memo_test_pair(40, 32, Color::white())
  let paint = Paint::new().set_color(Color::black()).set_opacity(0.6)
  enabled.fill_rounded_rect(4.25, 4.25, 16.0, 12.0, 4.0, paint)
  disabled.fill_rounded_rect(4.25, 4.25, 16.0, 12.0, 4.0, paint)
  assert_true(enabled.coverage_memo_entries.length() > 0)
  enabled.set_transform(Transform::scale(sx=2.0, sy=2.0))
  assert_eq(enabled.coverage_memo_entries.length(), 0)
  disabled.set_transform(Transform::scale(sx=2.0, sy=2.0))
  enabled.fill_rounded_rect(2.25, 2.25, 8.0, 6.0, 2.0, paint)
  disabled.fill_rounded_rect(2.25, 2.25, 8.0, 6.0, 2.0, paint)
  enabled.reset_for_frame()
  disabled.reset_for_frame()
  assert_eq(enabled.coverage_memo_entries.length(), 0)
  assert_memo_differential(enabled, disabled)
}
