///|
/// Exact operation-keyed memoization for rounded-rectangle sampled coverage.
///
/// The cache stores geometry only. Destination pixels, paint, dirty state, and
/// the mutable coverage/sample scratch buffers never enter a snapshot. A hit
/// replays the unchanged blend helpers from immutable doubles and span arrays.

///|
priv struct SunCoverageMemoOp {
  op_class : Double
  has_hole : Bool
  stroke_width_device : Double
  outer_x0 : Double
  outer_y0 : Double
  outer_x1 : Double
  outer_y1 : Double
  outer_radius : Double
  outer_top_centre : Double
  outer_bottom_centre : Double
  inner_x0 : Double
  inner_y0 : Double
  inner_x1 : Double
  inner_y1 : Double
  inner_radius : Double
  inner_top_centre : Double
  inner_bottom_centre : Double
}

///|
fn SunCoverageMemoOp::rounded_fill(
  rounded : SunRoundedRectSpan,
) -> SunCoverageMemoOp {
  {
    op_class: 1.0,
    has_hole: false,
    stroke_width_device: 0.0,
    outer_x0: rounded.x0,
    outer_y0: rounded.y0,
    outer_x1: rounded.x1,
    outer_y1: rounded.y1,
    outer_radius: rounded.radius,
    outer_top_centre: rounded.top_centre,
    outer_bottom_centre: rounded.bottom_centre,
    inner_x0: 0.0,
    inner_y0: 0.0,
    inner_x1: 0.0,
    inner_y1: 0.0,
    inner_radius: 0.0,
    inner_top_centre: 0.0,
    inner_bottom_centre: 0.0,
  }
}

///|
fn SunCoverageMemoOp::rounded_stroke(
  outer : SunRoundedRectSpan,
  inner : SunRoundedRectSpan?,
  stroke_width_device : Double,
) -> SunCoverageMemoOp {
  match inner {
    Some(value) =>
      {
        op_class: 2.0,
        has_hole: true,
        stroke_width_device,
        outer_x0: outer.x0,
        outer_y0: outer.y0,
        outer_x1: outer.x1,
        outer_y1: outer.y1,
        outer_radius: outer.radius,
        outer_top_centre: outer.top_centre,
        outer_bottom_centre: outer.bottom_centre,
        inner_x0: value.x0,
        inner_y0: value.y0,
        inner_x1: value.x1,
        inner_y1: value.y1,
        inner_radius: value.radius,
        inner_top_centre: value.top_centre,
        inner_bottom_centre: value.bottom_centre,
      }
    None =>
      {
        op_class: 2.0,
        has_hole: false,
        stroke_width_device,
        outer_x0: outer.x0,
        outer_y0: outer.y0,
        outer_x1: outer.x1,
        outer_y1: outer.y1,
        outer_radius: outer.radius,
        outer_top_centre: outer.top_centre,
        outer_bottom_centre: outer.bottom_centre,
        inner_x0: 0.0,
        inner_y0: 0.0,
        inner_x1: 0.0,
        inner_y1: 0.0,
        inner_radius: 0.0,
        inner_top_centre: 0.0,
        inner_bottom_centre: 0.0,
      }
  }
}

///|
#derive(Debug)
struct SunCoverageMemoSnapshot {
  cover : Array[Double]
  fringe_cover : Array[Double]
  outer_lo : FixedArray[Double]
  outer_hi : FixedArray[Double]
  hole_lo : FixedArray[Double]
  hole_hi : FixedArray[Double]
  left : Int32
  right : Int32
  band_lo : Double
  band_hi : Double
  union_lo : Double
  union_hi : Double
  hole_band_lo : Double
  hole_band_hi : Double
  band_ok : Bool
  hole_band_ok : Bool
  outer_uniform : Bool
  has_hole : Bool
  accumulation_span_calls : Int32
  accumulation_writes : Int32
  digest : UInt64
}

///|
let sun_memo_kind : Int32 = 0

///|
let sun_memo_has_hole : Int32 = 1

///|
let sun_memo_stroke_width : Int32 = 2

///|
let sun_memo_x0_phase : Int32 = 3

///|
let sun_memo_y0_phase : Int32 = 4

///|
let sun_memo_x1_rel : Int32 = 5

///|
let sun_memo_y1_rel : Int32 = 6

///|
let sun_memo_device_width : Int32 = 7

///|
let sun_memo_device_height : Int32 = 8

///|
let sun_memo_outer_radius : Int32 = 9

///|
let sun_memo_inner_x0_rel : Int32 = 10

///|
let sun_memo_inner_y0_rel : Int32 = 11

///|
let sun_memo_inner_x1_rel : Int32 = 12

///|
let sun_memo_inner_y1_rel : Int32 = 13

///|
let sun_memo_inner_radius : Int32 = 14

///|
let sun_memo_left_rel : Int32 = 15

///|
let sun_memo_right_rel : Int32 = 16

///|
let sun_memo_top_rel : Int32 = 17

///|
let sun_memo_bottom_rel : Int32 = 18

///|
let sun_memo_row_rel : Int32 = 19

///|
let sun_memo_scale_a : Int32 = 20

///|
let sun_memo_scale_d : Int32 = 21

///|
let sun_memo_tx_phase : Int32 = 22

///|
let sun_memo_ty_phase : Int32 = 23

///|
let sun_memo_transform_b : Int32 = 24

///|
let sun_memo_transform_c : Int32 = 25

///|
let sun_memo_sample_count : Int32 = 26

///|
let sun_memo_step : Int32 = 27

///|
let sun_memo_pixmap_width : Int32 = 28

///|
let sun_memo_pixmap_height : Int32 = 29

///|
let sun_memo_outer_top_rel : Int32 = 30

///|
let sun_memo_outer_bottom_rel : Int32 = 31

///|
let sun_memo_inner_top_rel : Int32 = 32

///|
let sun_memo_inner_bottom_rel : Int32 = 33

///|
let sun_memo_sample_y_base : Int32 = 34

///|
let sun_memo_tx_raw : Int32 = 50

///|
let sun_memo_ty_raw : Int32 = 51

///|
let sun_memo_expected_raw_len : Int32 = 52

///|
#derive(Debug)
struct SunCoverageMemoKey {
  raw : FixedArray[UInt64]
  hash : UInt64
}

///|
#derive(Debug)
struct SunCoverageMemoEntry {
  key : SunCoverageMemoKey
  snapshot : SunCoverageMemoSnapshot
  byte_size : Int32
}

///|
priv struct SunCoverageMemoLookup {
  hit : SunCoverageMemoHit?
  insert_key : SunCoverageMemoKey?
}

///|
priv struct SunCoverageMemoHit {
  snapshot : SunCoverageMemoSnapshot
  delta_x : Double
}

///|
#derive(Debug)
struct SunCoverageMemoCounters {
  mut paint_calls : Int32
  mut total_rows : Int32
  mut straight_rows : Int32
  mut sampled_rows : Int32
  mut sampled_hole_rows : Int32
  mut clip_collapsed_rows : Int32
  mut cache_hits : Int32
  mut cache_misses : Int32
  mut cache_evictions : Int32
  mut cache_rejections : Int32
  mut cache_bytes : Int32
  mut span_at_calls : Int32
  mut span_at_saved : Int32
  mut sqrt_calls : Int32
  mut sqrt_saved : Int32
  mut accumulation_span_calls : Int32
  mut accumulation_writes : Int32
  mut accumulation_span_saved : Int32
  mut accumulation_writes_saved : Int32
  mut snapshot_accumulation_span_calls : Int32
  mut snapshot_accumulation_writes : Int32
  mut fringe_row_calls : Int32
  mut fringe_pixels : Int32
  mut lookup_hash_calls : Int32
  mut key_comparisons : Int32
  mut key_build_calls : Int32
  mut hash_calls : Int32
  mut reconstruction_checks : Int32
  mut snapshot_builds : Int32
}

///|
pub struct SunCoverageMemoStats {
  paint_calls : Int32
  total_rows : Int32
  straight_rows : Int32
  sampled_rows : Int32
  sampled_hole_rows : Int32
  clip_collapsed_rows : Int32
  cache_hits : Int32
  cache_misses : Int32
  cache_evictions : Int32
  cache_rejections : Int32
  cache_entries : Int32
  cache_bytes : Int32
  span_at_calls : Int32
  span_at_saved : Int32
  sqrt_calls : Int32
  sqrt_saved : Int32
  accumulation_span_calls : Int32
  accumulation_writes : Int32
  accumulation_span_saved : Int32
  accumulation_writes_saved : Int32
  snapshot_accumulation_span_calls : Int32
  snapshot_accumulation_writes : Int32
  fringe_row_calls : Int32
  fringe_pixels : Int32
  lookup_hash_calls : Int32
  key_comparisons : Int32
  key_build_calls : Int32
  hash_calls : Int32
  reconstruction_checks : Int32
  snapshot_builds : Int32
}

///|
pub fn SunCoverageMemoStats::paint_calls(self : SunCoverageMemoStats) -> Int32 {
  self.paint_calls
}

///|
pub fn SunCoverageMemoStats::total_rows(self : SunCoverageMemoStats) -> Int32 {
  self.total_rows
}

///|
pub fn SunCoverageMemoStats::straight_rows(
  self : SunCoverageMemoStats,
) -> Int32 {
  self.straight_rows
}

///|
pub fn SunCoverageMemoStats::sampled_rows(self : SunCoverageMemoStats) -> Int32 {
  self.sampled_rows
}

///|
pub fn SunCoverageMemoStats::sampled_hole_rows(
  self : SunCoverageMemoStats,
) -> Int32 {
  self.sampled_hole_rows
}

///|
pub fn SunCoverageMemoStats::clip_collapsed_rows(
  self : SunCoverageMemoStats,
) -> Int32 {
  self.clip_collapsed_rows
}

///|
pub fn SunCoverageMemoStats::cache_hits(self : SunCoverageMemoStats) -> Int32 {
  self.cache_hits
}

///|
pub fn SunCoverageMemoStats::cache_misses(self : SunCoverageMemoStats) -> Int32 {
  self.cache_misses
}

///|
pub fn SunCoverageMemoStats::cache_evictions(
  self : SunCoverageMemoStats,
) -> Int32 {
  self.cache_evictions
}

///|
pub fn SunCoverageMemoStats::cache_rejections(
  self : SunCoverageMemoStats,
) -> Int32 {
  self.cache_rejections
}

///|
pub fn SunCoverageMemoStats::cache_entries(
  self : SunCoverageMemoStats,
) -> Int32 {
  self.cache_entries
}

///|
pub fn SunCoverageMemoStats::cache_bytes(self : SunCoverageMemoStats) -> Int32 {
  self.cache_bytes
}

///|
pub fn SunCoverageMemoStats::span_at_calls(
  self : SunCoverageMemoStats,
) -> Int32 {
  self.span_at_calls
}

///|
pub fn SunCoverageMemoStats::span_at_saved(
  self : SunCoverageMemoStats,
) -> Int32 {
  self.span_at_saved
}

///|
pub fn SunCoverageMemoStats::sqrt_calls(self : SunCoverageMemoStats) -> Int32 {
  self.sqrt_calls
}

///|
pub fn SunCoverageMemoStats::sqrt_saved(self : SunCoverageMemoStats) -> Int32 {
  self.sqrt_saved
}

///|
pub fn SunCoverageMemoStats::accumulation_span_calls(
  self : SunCoverageMemoStats,
) -> Int32 {
  self.accumulation_span_calls
}

///|
pub fn SunCoverageMemoStats::accumulation_writes(
  self : SunCoverageMemoStats,
) -> Int32 {
  self.accumulation_writes
}

///|
pub fn SunCoverageMemoStats::accumulation_span_saved(
  self : SunCoverageMemoStats,
) -> Int32 {
  self.accumulation_span_saved
}

///|
pub fn SunCoverageMemoStats::accumulation_writes_saved(
  self : SunCoverageMemoStats,
) -> Int32 {
  self.accumulation_writes_saved
}

///|
pub fn SunCoverageMemoStats::snapshot_accumulation_span_calls(
  self : SunCoverageMemoStats,
) -> Int32 {
  self.snapshot_accumulation_span_calls
}

///|
pub fn SunCoverageMemoStats::snapshot_accumulation_writes(
  self : SunCoverageMemoStats,
) -> Int32 {
  self.snapshot_accumulation_writes
}

///|
pub fn SunCoverageMemoStats::fringe_row_calls(
  self : SunCoverageMemoStats,
) -> Int32 {
  self.fringe_row_calls
}

///|
pub fn SunCoverageMemoStats::fringe_pixels(
  self : SunCoverageMemoStats,
) -> Int32 {
  self.fringe_pixels
}

///|
pub fn SunCoverageMemoStats::lookup_hash_calls(
  self : SunCoverageMemoStats,
) -> Int32 {
  self.lookup_hash_calls
}

///|
pub fn SunCoverageMemoStats::key_comparisons(
  self : SunCoverageMemoStats,
) -> Int32 {
  self.key_comparisons
}

///|
pub fn SunCoverageMemoStats::key_build_calls(
  self : SunCoverageMemoStats,
) -> Int32 {
  self.key_build_calls
}

///|
pub fn SunCoverageMemoStats::hash_calls(self : SunCoverageMemoStats) -> Int32 {
  self.hash_calls
}

///|
pub fn SunCoverageMemoStats::reconstruction_checks(
  self : SunCoverageMemoStats,
) -> Int32 {
  self.reconstruction_checks
}

///|
pub fn SunCoverageMemoStats::snapshot_builds(
  self : SunCoverageMemoStats,
) -> Int32 {
  self.snapshot_builds
}

///|
fn sun_memo_pos_zero_bits() -> UInt64 {
  (0.0 : Double).reinterpret_as_uint64()
}

///|
fn sun_memo_neg_zero_bits() -> UInt64 {
  (-0.0 : Double).reinterpret_as_uint64()
}

///|
fn sun_memo_valid_f64(value : Double) -> Bool {
  value.is_finite() && value.reinterpret_as_uint64() != sun_memo_neg_zero_bits()
}

///|
fn sun_memo_canonical_f64(value : Double) -> Bool {
  sun_memo_valid_f64(value) && value.abs() <= sun_memo_canonical_magnitude_limit
}

///|
fn sun_memo_raw_equal(a : Double, b : Double) -> Bool {
  a.reinterpret_as_uint64() == b.reinterpret_as_uint64()
}

///|
fn sun_memo_raw_zero(value : Double) -> Bool {
  value.reinterpret_as_uint64() == sun_memo_pos_zero_bits()
}

///|
fn sun_memo_key_slots_valid(key : SunCoverageMemoKey) -> Bool {
  for bits in key.raw {
    guard sun_memo_valid_f64(bits.reinterpret_as_double()) else { return false }
  }
  true
}

// Canonical cross-shape keys are restricted to a magnitude where adding an
// exact integer translation is representable without losing fractional bits.

///|
let sun_memo_canonical_magnitude_limit : Double = 1000000.0

///|
let sun_memo_boundary_slop : Double = 1.0 / 1000000000.0

///|
/// Check that a coordinate remains away from an integer pixel boundary under
/// a tiny translation rounding perturbation. Exact positive-zero integers are
/// safe; signed zero and NaN/Inf are rejected before this predicate.
fn sun_coverage_memo_geometry_boundary_safe(value : Double) -> Bool {
  guard sun_memo_valid_f64(value) else { return false }
  let frac = value - value.floor()
  if sun_memo_raw_zero(frac) {
    return true
  }
  guard sun_memo_valid_f64(frac) else { return false }
  frac.min(1.0 - frac) > sun_memo_boundary_slop
}

///|
/// Check that the unchanged coverage conversion stays away from every integer
/// truncation boundary of `value * 255.0 + 0.5`, as well as signed zero and
/// non-finite values. Full coverage is handled by the unchanged `>= 1.0`
/// branch and therefore remains safe for finite values above one.
fn sun_coverage_memo_coverage_byte_safe(value : Double) -> Bool {
  guard sun_memo_valid_f64(value) else { return false }
  if sun_memo_raw_zero(value) || sun_memo_raw_equal(value, 1.0) {
    return true
  }
  if value > 1.0 {
    return true
  }
  if value < 0.0 {
    return false
  }
  let scaled = value * 255.0 + 0.5
  guard sun_memo_valid_f64(scaled) else { return false }
  let nearest = scaled.round()
  let distance = (scaled - nearest).abs()
  distance > sun_memo_boundary_slop
}

///|
fn sun_memo_mix_hash(raw : FixedArray[UInt64]) -> UInt64 {
  let mut hash = 1469598103934665603UL
  for bits in raw {
    hash = (hash ^ bits) * 1099511628211UL
  }
  hash = (hash ^ raw.length().to_double().reinterpret_as_uint64()) *
    1099511628211UL
  hash
}

///|
fn sun_memo_digest_double(hash : UInt64, value : Double) -> UInt64 {
  (hash ^ value.reinterpret_as_uint64()) * 1099511628211UL
}

///|
fn sun_memo_digest_int(hash : UInt64, value : Int32) -> UInt64 {
  (hash ^ value.to_double().reinterpret_as_uint64()) * 1099511628211UL
}

///|
fn sun_memo_digest_bool(hash : UInt64, value : Bool) -> UInt64 {
  let bits : UInt64 = if value { 1UL } else { 0UL }
  (hash ^ bits) * 1099511628211UL
}

///|
fn sun_memo_snapshot_digest(
  cover : Array[Double],
  fringe_cover : Array[Double],
  outer_lo : FixedArray[Double],
  outer_hi : FixedArray[Double],
  hole_lo : FixedArray[Double],
  hole_hi : FixedArray[Double],
  left : Int32,
  right : Int32,
  band_lo : Double,
  band_hi : Double,
  union_lo : Double,
  union_hi : Double,
  hole_band_lo : Double,
  hole_band_hi : Double,
  band_ok : Bool,
  hole_band_ok : Bool,
  outer_uniform : Bool,
  has_hole : Bool,
  accumulation_span_calls : Int32,
  accumulation_writes : Int32,
) -> UInt64 {
  let mut digest = 1442695040888963407UL
  digest = sun_memo_digest_int(digest, cover.length())
  for value in cover {
    digest = sun_memo_digest_double(digest, value)
  }
  digest = sun_memo_digest_int(digest, fringe_cover.length())
  for value in fringe_cover {
    digest = sun_memo_digest_double(digest, value)
  }
  for value in outer_lo {
    digest = sun_memo_digest_double(digest, value)
  }
  for value in outer_hi {
    digest = sun_memo_digest_double(digest, value)
  }
  for value in hole_lo {
    digest = sun_memo_digest_double(digest, value)
  }
  for value in hole_hi {
    digest = sun_memo_digest_double(digest, value)
  }
  digest = sun_memo_digest_int(digest, left)
  digest = sun_memo_digest_int(digest, right)
  digest = sun_memo_digest_double(digest, band_lo)
  digest = sun_memo_digest_double(digest, band_hi)
  digest = sun_memo_digest_double(digest, union_lo)
  digest = sun_memo_digest_double(digest, union_hi)
  digest = sun_memo_digest_double(digest, hole_band_lo)
  digest = sun_memo_digest_double(digest, hole_band_hi)
  digest = sun_memo_digest_bool(digest, band_ok)
  digest = sun_memo_digest_bool(digest, hole_band_ok)
  digest = sun_memo_digest_bool(digest, outer_uniform)
  digest = sun_memo_digest_bool(digest, has_hole)
  digest = sun_memo_digest_int(digest, accumulation_span_calls)
  digest = sun_memo_digest_int(digest, accumulation_writes)
  digest
}

///|
fn sun_memo_keys_equal(
  first : SunCoverageMemoKey,
  second : SunCoverageMemoKey,
) -> Bool {
  if first.raw.length() != second.raw.length() {
    return false
  }
  for index in 0..<first.raw.length() {
    if first.raw[index] != second.raw[index] {
      return false
    }
  }
  true
}

///|
fn sun_memo_entry_bytes(
  key : SunCoverageMemoKey,
  snapshot : SunCoverageMemoSnapshot,
) -> Int32 {
  key.raw.length() * 8 +
  snapshot.cover.length() * 8 +
  snapshot.fringe_cover.length() * 8 +
  snapshot.outer_lo.length() * 8 +
  snapshot.outer_hi.length() * 8 +
  snapshot.hole_lo.length() * 8 +
  snapshot.hole_hi.length() * 8 +
  264
}

///|
fn Canvas::sun_coverage_memo_clear(self : Canvas) -> Unit {
  self.coverage_memo_entries.clear()
  self.coverage_memo_counters.cache_bytes = 0
}

///|
fn Canvas::sun_coverage_memo_evict_one(self : Canvas) -> Bool {
  guard self.coverage_memo_entries.length() > 0 else { return false }
  let entry = self.coverage_memo_entries.remove(0)
  self.coverage_memo_counters.cache_bytes = self.coverage_memo_counters.cache_bytes -
    entry.byte_size
  self.coverage_memo_counters.cache_evictions = self.coverage_memo_counters.cache_evictions +
    1
  true
}

///|
fn Canvas::sun_coverage_memo_insert(
  self : Canvas,
  key : SunCoverageMemoKey,
  snapshot : SunCoverageMemoSnapshot,
) -> Bool {
  let byte_size = sun_memo_entry_bytes(key, snapshot)
  if byte_size > 65536 || byte_size > 1048576 {
    self.coverage_memo_counters.cache_rejections = self.coverage_memo_counters.cache_rejections +
      1
    return false
  }
  while self.coverage_memo_entries.length() >= 1024 ||
        self.coverage_memo_counters.cache_bytes + byte_size > 1048576 {
    if !self.sun_coverage_memo_evict_one() {
      break
    }
  }
  self.coverage_memo_entries.push({ key, snapshot, byte_size, })
  self.coverage_memo_counters.cache_bytes = self.coverage_memo_counters.cache_bytes +
    byte_size
  true
}

///|
fn Canvas::sun_coverage_memo_lookup_entry(
  self : Canvas,
  key : SunCoverageMemoKey,
) -> SunCoverageMemoEntry? {
  self.coverage_memo_counters.lookup_hash_calls = self.coverage_memo_counters.lookup_hash_calls +
    1
  let entries = self.coverage_memo_entries
  let mut found = -1
  for index in 0..<entries.length() {
    let entry = entries[index]
    if entry.key.hash == key.hash {
      self.coverage_memo_counters.key_comparisons = self.coverage_memo_counters.key_comparisons +
        1
      if sun_memo_keys_equal(entry.key, key) {
        found = index
        break
      }
    }
  }
  if found < 0 {
    return None
  }
  let entry = entries.remove(found)
  entries.push(entry)
  Some(entry)
}

///|
fn Canvas::sun_coverage_memo_discard_key(
  self : Canvas,
  key : SunCoverageMemoKey,
) -> Unit {
  let entries = self.coverage_memo_entries
  let mut found = -1
  for index in 0..<entries.length() {
    let entry = entries[index]
    if entry.key.hash == key.hash && sun_memo_keys_equal(entry.key, key) {
      found = index
      break
    }
  }
  if found >= 0 {
    let entry = entries.remove(found)
    self.coverage_memo_counters.cache_bytes = self.coverage_memo_counters.cache_bytes -
      entry.byte_size
    self.coverage_memo_counters.cache_evictions = self.coverage_memo_counters.cache_evictions +
      1
  }
}

///|
fn sun_memo_clip_phase(value : Double) -> (Int32, Double)? {
  guard sun_memo_valid_f64(value) &&
    value.abs() <= sun_memo_canonical_magnitude_limit else {
    return None
  }
  let whole = value.floor()
  guard !whole.is_nan() && !whole.is_inf() else { return None }
  let anchor = whole.to_int()
  let phase = value - anchor.to_double()
  guard sun_memo_valid_f64(phase) else { return None }
  guard sun_memo_raw_equal(anchor.to_double() + phase, value) else {
    return None
  }
  Some((anchor, phase))
}

///|
fn sun_memo_reconstructs(
  key : SunCoverageMemoKey,
  op : SunCoverageMemoOp,
  x0 : Double,
  y0 : Double,
  x1 : Double,
  y1 : Double,
  left : Int32,
  right : Int32,
  top : Int32,
  bottom : Int32,
  y : Int32,
  canvas_width : Int32,
  canvas_height : Int32,
  transform : Transform,
) -> Bool {
  guard key.raw.length() == sun_memo_expected_raw_len &&
    sun_memo_key_slots_valid(key) else {
    return false
  }
  guard sun_memo_raw_equal(op.outer_x0, x0) &&
    sun_memo_raw_equal(op.outer_y0, y0) &&
    sun_memo_raw_equal(op.outer_x1, x1) &&
    sun_memo_raw_equal(op.outer_y1, y1) else {
    return false
  }
  match sun_memo_clip_phase(x0) {
    None => return false
    Some((anchor_x, _)) => {
      if !sun_memo_raw_equal(
          anchor_x.to_double() +
          key.raw[sun_memo_x0_phase].reinterpret_as_double(),
          x0,
        ) {
        return false
      }
      if !sun_memo_raw_equal(
          anchor_x.to_double() +
          key.raw[sun_memo_x1_rel].reinterpret_as_double(),
          x1,
        ) {
        return false
      }
      if !sun_memo_raw_equal(
          anchor_x.to_double() +
          key.raw[sun_memo_left_rel].reinterpret_as_double(),
          left.to_double(),
        ) {
        return false
      }
      if !sun_memo_raw_equal(
          anchor_x.to_double() +
          key.raw[sun_memo_right_rel].reinterpret_as_double(),
          right.to_double(),
        ) {
        return false
      }
    }
  }
  match sun_memo_clip_phase(y0) {
    None => return false
    Some((anchor_y, _)) => {
      if !sun_memo_raw_equal(
          anchor_y.to_double() +
          key.raw[sun_memo_y0_phase].reinterpret_as_double(),
          y0,
        ) {
        return false
      }
      if !sun_memo_raw_equal(
          anchor_y.to_double() +
          key.raw[sun_memo_y1_rel].reinterpret_as_double(),
          y1,
        ) {
        return false
      }
      if !sun_memo_raw_equal(
          anchor_y.to_double() +
          key.raw[sun_memo_top_rel].reinterpret_as_double(),
          top.to_double(),
        ) {
        return false
      }
      if !sun_memo_raw_equal(
          anchor_y.to_double() +
          key.raw[sun_memo_bottom_rel].reinterpret_as_double(),
          bottom.to_double(),
        ) {
        return false
      }
      if !sun_memo_raw_equal(
          anchor_y.to_double() +
          key.raw[sun_memo_outer_top_rel].reinterpret_as_double(),
          op.outer_top_centre,
        ) ||
        !sun_memo_raw_equal(
          anchor_y.to_double() +
          key.raw[sun_memo_outer_bottom_rel].reinterpret_as_double(),
          op.outer_bottom_centre,
        ) {
        return false
      }
      let row_rel = y.to_double() - anchor_y.to_double()
      if !sun_memo_raw_equal(
          row_rel,
          key.raw[sun_memo_row_rel].reinterpret_as_double(),
        ) {
        return false
      }
    }
  }
  guard sun_memo_raw_equal(
      x1 - x0,
      key.raw[sun_memo_device_width].reinterpret_as_double(),
    ) &&
    sun_memo_raw_equal(
      y1 - y0,
      key.raw[sun_memo_device_height].reinterpret_as_double(),
    ) else {
    return false
  }
  guard sun_memo_raw_equal(
      op.outer_radius,
      key.raw[sun_memo_outer_radius].reinterpret_as_double(),
    ) &&
    sun_memo_raw_equal(
      op.op_class,
      key.raw[sun_memo_kind].reinterpret_as_double(),
    ) &&
    sun_memo_raw_equal(
      op.stroke_width_device,
      key.raw[sun_memo_stroke_width].reinterpret_as_double(),
    ) &&
    key.raw[sun_memo_has_hole] ==
    (if op.has_hole {
      (1.0 : Double).reinterpret_as_uint64()
    } else {
      sun_memo_pos_zero_bits()
    }) &&
    sun_memo_raw_equal(
      op.inner_radius,
      key.raw[sun_memo_inner_radius].reinterpret_as_double(),
    ) &&
    sun_memo_raw_equal(
      transform.a,
      key.raw[sun_memo_scale_a].reinterpret_as_double(),
    ) &&
    sun_memo_raw_equal(
      transform.d,
      key.raw[sun_memo_scale_d].reinterpret_as_double(),
    ) &&
    sun_memo_raw_equal(
      transform.b,
      key.raw[sun_memo_transform_b].reinterpret_as_double(),
    ) &&
    sun_memo_raw_equal(
      transform.c,
      key.raw[sun_memo_transform_c].reinterpret_as_double(),
    ) else {
    return false
  }
  if op.has_hole {
    match sun_memo_clip_phase(x0) {
      None => return false
      Some((anchor_x, _)) =>
        if !sun_memo_raw_equal(
            anchor_x.to_double() +
            key.raw[sun_memo_inner_x0_rel].reinterpret_as_double(),
            op.inner_x0,
          ) ||
          !sun_memo_raw_equal(
            anchor_x.to_double() +
            key.raw[sun_memo_inner_x1_rel].reinterpret_as_double(),
            op.inner_x1,
          ) {
          return false
        }
    }
    match sun_memo_clip_phase(y0) {
      None => return false
      Some((anchor_y, _)) =>
        if !sun_memo_raw_equal(
            anchor_y.to_double() +
            key.raw[sun_memo_inner_y0_rel].reinterpret_as_double(),
            op.inner_y0,
          ) ||
          !sun_memo_raw_equal(
            anchor_y.to_double() +
            key.raw[sun_memo_inner_y1_rel].reinterpret_as_double(),
            op.inner_y1,
          ) ||
          !sun_memo_raw_equal(
            anchor_y.to_double() +
            key.raw[sun_memo_inner_top_rel].reinterpret_as_double(),
            op.inner_top_centre,
          ) ||
          !sun_memo_raw_equal(
            anchor_y.to_double() +
            key.raw[sun_memo_inner_bottom_rel].reinterpret_as_double(),
            op.inner_bottom_centre,
          ) {
          return false
        }
    }
  } else if !sun_memo_raw_equal(
      op.inner_x0,
      key.raw[sun_memo_inner_x0_rel].reinterpret_as_double(),
    ) ||
    !sun_memo_raw_equal(
      op.inner_y0,
      key.raw[sun_memo_inner_y0_rel].reinterpret_as_double(),
    ) ||
    !sun_memo_raw_equal(
      op.inner_x1,
      key.raw[sun_memo_inner_x1_rel].reinterpret_as_double(),
    ) ||
    !sun_memo_raw_equal(
      op.inner_y1,
      key.raw[sun_memo_inner_y1_rel].reinterpret_as_double(),
    ) ||
    !sun_memo_raw_equal(
      op.inner_top_centre,
      key.raw[sun_memo_inner_top_rel].reinterpret_as_double(),
    ) ||
    !sun_memo_raw_equal(
      op.inner_bottom_centre,
      key.raw[sun_memo_inner_bottom_rel].reinterpret_as_double(),
    ) {
    return false
  }
  match sun_memo_clip_phase(transform.tx) {
    None => return false
    Some((anchor, phase)) => {
      if !sun_memo_raw_equal(
          transform.tx,
          key.raw[sun_memo_tx_raw].reinterpret_as_double(),
        ) {
        return false
      }
      if !sun_memo_raw_equal(
          phase,
          key.raw[sun_memo_tx_phase].reinterpret_as_double(),
        ) {
        return false
      }
      if !sun_memo_raw_equal(anchor.to_double() + phase, transform.tx) {
        return false
      }
    }
  }
  match sun_memo_clip_phase(transform.ty) {
    None => return false
    Some((anchor, phase)) => {
      if !sun_memo_raw_equal(
          transform.ty,
          key.raw[sun_memo_ty_raw].reinterpret_as_double(),
        ) {
        return false
      }
      if !sun_memo_raw_equal(
          phase,
          key.raw[sun_memo_ty_phase].reinterpret_as_double(),
        ) {
        return false
      }
      if !sun_memo_raw_equal(anchor.to_double() + phase, transform.ty) {
        return false
      }
    }
  }
  guard sun_memo_raw_equal(
      canvas_width.to_double(),
      key.raw[sun_memo_pixmap_width].reinterpret_as_double(),
    ) &&
    sun_memo_raw_equal(
      canvas_height.to_double(),
      key.raw[sun_memo_pixmap_height].reinterpret_as_double(),
    ) &&
    sun_memo_raw_equal(
      16.0,
      key.raw[sun_memo_sample_count].reinterpret_as_double(),
    ) else {
    return false
  }
  let step = 1.0 / sun_shape_coverage_steps.to_double()
  guard sun_memo_raw_equal(step, key.raw[sun_memo_step].reinterpret_as_double()) else {
    return false
  }
  match sun_memo_clip_phase(y0) {
    None => return false
    Some((anchor_y, _)) =>
      for sample in 0..<sun_shape_coverage_steps {
        let sample_y = y.to_double() +
          (sample.to_double() + 0.5) * step -
          anchor_y.to_double()
        if !sun_memo_raw_equal(
            sample_y,
            key.raw[sun_memo_sample_y_base + sample].reinterpret_as_double(),
          ) {
          return false
        }
      }
  }
  true
}

///|
fn Canvas::sun_coverage_memo_make_key_for_row(
  self : Canvas,
  op : SunCoverageMemoOp,
  x0 : Double,
  y0 : Double,
  x1 : Double,
  y1 : Double,
  left : Int32,
  right : Int32,
  top : Int32,
  bottom : Int32,
  y : Int32,
) -> SunCoverageMemoKey? {
  let mut counters = self.coverage_memo_counters
  counters.key_build_calls = counters.key_build_calls + 1
  self.coverage_memo_counters = counters
  guard sun_memo_canonical_f64(op.op_class) &&
    sun_memo_canonical_f64(op.stroke_width_device) &&
    sun_memo_canonical_f64(op.outer_x0) &&
    sun_memo_canonical_f64(op.outer_y0) &&
    sun_memo_canonical_f64(op.outer_x1) &&
    sun_memo_canonical_f64(op.outer_y1) &&
    sun_memo_canonical_f64(op.outer_radius) &&
    sun_memo_canonical_f64(op.outer_top_centre) &&
    sun_memo_canonical_f64(op.outer_bottom_centre) &&
    sun_memo_canonical_f64(op.inner_x0) &&
    sun_memo_canonical_f64(op.inner_y0) &&
    sun_memo_canonical_f64(op.inner_x1) &&
    sun_memo_canonical_f64(op.inner_y1) &&
    sun_memo_canonical_f64(op.inner_radius) &&
    sun_memo_canonical_f64(op.inner_top_centre) &&
    sun_memo_canonical_f64(op.inner_bottom_centre) &&
    sun_memo_canonical_f64(x0) &&
    sun_memo_canonical_f64(y0) &&
    sun_memo_canonical_f64(x1) &&
    sun_memo_canonical_f64(y1) &&
    sun_memo_canonical_f64(x1 - x0) &&
    sun_memo_canonical_f64(y1 - y0) &&
    sun_memo_canonical_f64(self.transform.a) &&
    sun_memo_canonical_f64(self.transform.b) &&
    sun_memo_canonical_f64(self.transform.c) &&
    sun_memo_canonical_f64(self.transform.d) &&
    sun_memo_canonical_f64(self.transform.tx) &&
    sun_memo_canonical_f64(self.transform.ty) &&
    self.pixmap.width.to_double().abs() <= sun_memo_canonical_magnitude_limit &&
    self.pixmap.height.to_double().abs() <= sun_memo_canonical_magnitude_limit &&
    x0 < x1 &&
    y0 < y1 &&
    left < right &&
    top < bottom &&
    y >= top &&
    y < bottom &&
    self.pixmap.width > 0 &&
    self.pixmap.height > 0 else {
    return None
  }
  match sun_memo_clip_phase(x0) {
    None => return None
    Some((anchor_x, phase_x)) =>
      match sun_memo_clip_phase(y0) {
        None => return None
        Some((anchor_y, phase_y)) => {
          let anchor_xf = anchor_x.to_double()
          let anchor_yf = anchor_y.to_double()
          let x1_rel = x1 - anchor_xf
          let y1_rel = y1 - anchor_yf
          let left_rel = left.to_double() - anchor_xf
          let right_rel = right.to_double() - anchor_xf
          let top_rel = top.to_double() - anchor_yf
          let bottom_rel = bottom.to_double() - anchor_yf
          let row_rel = y.to_double() - anchor_yf
          let outer_top_rel = op.outer_top_centre - anchor_yf
          let outer_bottom_rel = op.outer_bottom_centre - anchor_yf
          let inner_x0_rel = if op.has_hole {
            op.inner_x0 - anchor_xf
          } else {
            0.0
          }
          let inner_x1_rel = if op.has_hole {
            op.inner_x1 - anchor_xf
          } else {
            0.0
          }
          let inner_y0_rel = if op.has_hole {
            op.inner_y0 - anchor_yf
          } else {
            0.0
          }
          let inner_y1_rel = if op.has_hole {
            op.inner_y1 - anchor_yf
          } else {
            0.0
          }
          let inner_top_rel = if op.has_hole {
            op.inner_top_centre - anchor_yf
          } else {
            0.0
          }
          let inner_bottom_rel = if op.has_hole {
            op.inner_bottom_centre - anchor_yf
          } else {
            0.0
          }
          guard sun_memo_canonical_f64(x1_rel) &&
            sun_memo_canonical_f64(y1_rel) &&
            sun_memo_canonical_f64(left_rel) &&
            sun_memo_canonical_f64(right_rel) &&
            sun_memo_canonical_f64(top_rel) &&
            sun_memo_canonical_f64(bottom_rel) &&
            sun_memo_canonical_f64(row_rel) &&
            sun_memo_canonical_f64(inner_x0_rel) &&
            sun_memo_canonical_f64(inner_y0_rel) &&
            sun_memo_canonical_f64(inner_x1_rel) &&
            sun_memo_canonical_f64(inner_y1_rel) &&
            sun_memo_canonical_f64(outer_top_rel) &&
            sun_memo_canonical_f64(outer_bottom_rel) &&
            sun_memo_canonical_f64(inner_top_rel) &&
            sun_memo_canonical_f64(inner_bottom_rel) else {
            return None
          }
          let tx_phase = sun_memo_clip_phase(self.transform.tx)
          let ty_phase = sun_memo_clip_phase(self.transform.ty)
          let raw : FixedArray[UInt64] = FixedArray::make(
            sun_memo_expected_raw_len, 0UL,
          )
          let mut index = 0
          raw[index] = op.op_class.reinterpret_as_uint64()
          index = index + 1
          match op.has_hole {
            true => raw[index] = (1.0 : Double).reinterpret_as_uint64()
            false => raw[index] = (0.0 : Double).reinterpret_as_uint64()
          }
          index = index + 1
          raw[index] = op.stroke_width_device.reinterpret_as_uint64()
          index = index + 1
          raw[index] = phase_x.reinterpret_as_uint64()
          index = index + 1
          raw[index] = phase_y.reinterpret_as_uint64()
          index = index + 1
          raw[index] = x1_rel.reinterpret_as_uint64()
          index = index + 1
          raw[index] = y1_rel.reinterpret_as_uint64()
          index = index + 1
          raw[index] = (x1 - x0).reinterpret_as_uint64()
          index = index + 1
          raw[index] = (y1 - y0).reinterpret_as_uint64()
          index = index + 1
          raw[index] = op.outer_radius.reinterpret_as_uint64()
          index = index + 1
          raw[index] = inner_x0_rel.reinterpret_as_uint64()
          index = index + 1
          raw[index] = inner_y0_rel.reinterpret_as_uint64()
          index = index + 1
          raw[index] = inner_x1_rel.reinterpret_as_uint64()
          index = index + 1
          raw[index] = inner_y1_rel.reinterpret_as_uint64()
          index = index + 1
          raw[index] = op.inner_radius.reinterpret_as_uint64()
          index = index + 1
          raw[index] = left_rel.reinterpret_as_uint64()
          index = index + 1
          raw[index] = right_rel.reinterpret_as_uint64()
          index = index + 1
          raw[index] = top_rel.reinterpret_as_uint64()
          index = index + 1
          raw[index] = bottom_rel.reinterpret_as_uint64()
          index = index + 1
          raw[index] = row_rel.reinterpret_as_uint64()
          index = index + 1
          raw[index] = self.transform.a.reinterpret_as_uint64()
          index = index + 1
          raw[index] = self.transform.d.reinterpret_as_uint64()
          index = index + 1
          match tx_phase {
            Some((_, value)) => raw[index] = value.reinterpret_as_uint64()
            None => return None
          }
          index = index + 1
          match ty_phase {
            Some((_, value)) => raw[index] = value.reinterpret_as_uint64()
            None => return None
          }
          index = index + 1
          raw[index] = self.transform.b.reinterpret_as_uint64()
          index = index + 1
          raw[index] = self.transform.c.reinterpret_as_uint64()
          index = index + 1
          raw[index] = 16.0.reinterpret_as_uint64()
          index = index + 1
          let step = 1.0 / sun_shape_coverage_steps.to_double()
          raw[index] = step.reinterpret_as_uint64()
          index = index + 1
          raw[index] = self.pixmap.width.to_double().reinterpret_as_uint64()
          index = index + 1
          raw[index] = self.pixmap.height.to_double().reinterpret_as_uint64()
          index = index + 1
          raw[index] = outer_top_rel.reinterpret_as_uint64()
          index = index + 1
          raw[index] = outer_bottom_rel.reinterpret_as_uint64()
          index = index + 1
          raw[index] = inner_top_rel.reinterpret_as_uint64()
          index = index + 1
          raw[index] = inner_bottom_rel.reinterpret_as_uint64()
          index = index + 1
          for sample in 0..<sun_shape_coverage_steps {
            let sample_y = y.to_double() +
              (sample.to_double() + 0.5) * step -
              anchor_y.to_double()
            guard sun_memo_valid_f64(sample_y) else { return None }
            raw[index + sample] = sample_y.reinterpret_as_uint64()
          }
          raw[sun_memo_tx_raw] = self.transform.tx.reinterpret_as_uint64()
          raw[sun_memo_ty_raw] = self.transform.ty.reinterpret_as_uint64()
          counters = self.coverage_memo_counters
          counters.hash_calls = counters.hash_calls + 1
          counters.reconstruction_checks = counters.reconstruction_checks + 1
          self.coverage_memo_counters = counters
          let key = { raw, hash: sun_memo_mix_hash(raw), }
          if sun_memo_reconstructs(
              key,
              op,
              x0,
              y0,
              x1,
              y1,
              left,
              right,
              top,
              bottom,
              y,
              self.pixmap.width,
              self.pixmap.height,
              self.transform,
            ) {
            Some(key)
          } else {
            None
          }
        }
      }
  }
}

///|
fn sun_memo_values_safe(
  values : FixedArray[Double],
  left : Int32,
  right : Int32,
) -> Bool {
  if values.length() != sun_shape_coverage_steps {
    return false
  }
  let lo = left.to_double() - 2.0
  let hi = right.to_double() + 2.0
  for value in values {
    guard sun_memo_valid_f64(value) &&
      sun_coverage_memo_geometry_boundary_safe(value) &&
      value >= lo &&
      value <= hi else {
      return false
    }
  }
  true
}

///|
fn sun_memo_outer_uniform_safe(
  outer_lo : FixedArray[Double],
  outer_hi : FixedArray[Double],
) -> (Bool, Bool)? {
  if outer_lo.length() != sun_shape_coverage_steps ||
    outer_hi.length() != sun_shape_coverage_steps {
    return None
  }
  for sample in 0..<sun_shape_coverage_steps {
    guard sun_memo_valid_f64(outer_lo[sample]) &&
      sun_memo_valid_f64(outer_hi[sample]) else {
      return None
    }
  }
  let mut uniform = true
  for sample in 1..<sun_shape_coverage_steps {
    let lo_same = sun_memo_raw_equal(outer_lo[sample], outer_lo[0])
    let hi_same = sun_memo_raw_equal(outer_hi[sample], outer_hi[0])
    if lo_same && hi_same {
      continue
    }
    uniform = false
    if !lo_same &&
      (outer_lo[sample] - outer_lo[0]).abs() <= sun_memo_boundary_slop {
      return None
    }
    if !hi_same &&
      (outer_hi[sample] - outer_hi[0]).abs() <= sun_memo_boundary_slop {
      return None
    }
  }
  Some((uniform, true))
}

///|
/// Validate the copied geometry and derived band fields without rebuilding the
/// coverage arrays on every cache hit.
fn sun_memo_snapshot_geometry_consistent(
  snapshot : SunCoverageMemoSnapshot,
  op : SunCoverageMemoOp,
) -> Bool {
  guard snapshot.outer_lo.length() == sun_shape_coverage_steps &&
    snapshot.outer_hi.length() == sun_shape_coverage_steps &&
    snapshot.hole_lo.length() == sun_shape_coverage_steps &&
    snapshot.hole_hi.length() == sun_shape_coverage_steps &&
    snapshot.left < snapshot.right &&
    snapshot.cover.length() == snapshot.right - snapshot.left &&
    snapshot.fringe_cover.length() == snapshot.right - snapshot.left &&
    snapshot.has_hole == op.has_hole &&
    snapshot.band_ok == (snapshot.band_hi > snapshot.band_lo) else {
    return false
  }
  let mut band_lo = snapshot.outer_lo[0]
  let mut band_hi = snapshot.outer_hi[0]
  let mut union_lo = snapshot.outer_lo[0]
  let mut union_hi = snapshot.outer_hi[0]
  for sample in 1..<sun_shape_coverage_steps {
    band_lo = band_lo.max(snapshot.outer_lo[sample])
    band_hi = band_hi.min(snapshot.outer_hi[sample])
    union_lo = union_lo.min(snapshot.outer_lo[sample])
    union_hi = union_hi.max(snapshot.outer_hi[sample])
  }
  guard sun_memo_raw_equal(snapshot.band_lo, band_lo) &&
    sun_memo_raw_equal(snapshot.band_hi, band_hi) &&
    sun_memo_raw_equal(snapshot.union_lo, union_lo) &&
    sun_memo_raw_equal(snapshot.union_hi, union_hi) else {
    return false
  }
  let mut hole_band_ok = snapshot.hole_hi[0] > snapshot.hole_lo[0]
  let mut hole_band_lo = snapshot.hole_lo[0]
  let mut hole_band_hi = snapshot.hole_hi[0]
  for sample in 1..<sun_shape_coverage_steps {
    if hole_band_ok {
      if snapshot.hole_hi[sample] > snapshot.hole_lo[sample] {
        hole_band_lo = hole_band_lo.max(snapshot.hole_lo[sample])
        hole_band_hi = hole_band_hi.min(snapshot.hole_hi[sample])
      } else {
        hole_band_ok = false
      }
    }
  }
  guard snapshot.hole_band_ok == hole_band_ok &&
    sun_memo_raw_equal(snapshot.hole_band_lo, hole_band_lo) &&
    sun_memo_raw_equal(snapshot.hole_band_hi, hole_band_hi) else {
    return false
  }
  match sun_memo_outer_uniform_safe(snapshot.outer_lo, snapshot.outer_hi) {
    None => false
    Some((uniform, _)) => uniform == snapshot.outer_uniform
  }
}

///|
fn sun_memo_sample_boundary_safe(sample_y : Double, boundary : Double) -> Bool {
  sun_memo_valid_f64(sample_y) &&
  sun_memo_valid_f64(boundary) &&
  (sample_y - boundary).abs() > sun_memo_boundary_slop
}

///|
fn sun_memo_sample_geometry_safe(
  op : SunCoverageMemoOp,
  y : Int32,
  step : Double,
) -> Bool {
  for sample in 0..<sun_shape_coverage_steps {
    let sample_y = y.to_double() + (sample.to_double() + 0.5) * step
    guard sun_memo_valid_f64(sample_y) &&
      sun_memo_sample_boundary_safe(sample_y, op.outer_y0) &&
      sun_memo_sample_boundary_safe(sample_y, op.outer_y1) &&
      sun_memo_sample_boundary_safe(sample_y, op.outer_top_centre) &&
      sun_memo_sample_boundary_safe(sample_y, op.outer_bottom_centre) else {
      return false
    }
    if op.has_hole {
      guard sun_memo_sample_boundary_safe(sample_y, op.inner_y0) &&
        sun_memo_sample_boundary_safe(sample_y, op.inner_y1) &&
        sun_memo_sample_boundary_safe(sample_y, op.inner_top_centre) &&
        sun_memo_sample_boundary_safe(sample_y, op.inner_bottom_centre) else {
        return false
      }
    }
  }
  true
}

///|
fn Canvas::coverage_memo_record_span_eval(
  self : Canvas,
  op : SunCoverageMemoOp?,
  sample_y : Double,
  is_hole : Bool,
) -> Unit {
  match op {
    None => ()
    Some(value) => {
      let counters = self.coverage_memo_counters
      counters.span_at_calls = counters.span_at_calls + 1
      if is_hole {
        if value.has_hole &&
          sun_memo_is_arc_row(
            value.inner_y0,
            value.inner_y1,
            value.inner_radius,
            value.inner_top_centre,
            value.inner_bottom_centre,
            sample_y,
          ) {
          counters.sqrt_calls = counters.sqrt_calls + 1
        }
      } else if sun_memo_is_arc_row(
          value.outer_y0,
          value.outer_y1,
          value.outer_radius,
          value.outer_top_centre,
          value.outer_bottom_centre,
          sample_y,
        ) {
        counters.sqrt_calls = counters.sqrt_calls + 1
      }
      self.coverage_memo_counters = counters
    }
  }
}

///|
fn sun_memo_span_write_count(
  cover_length : Int32,
  left : Int32,
  span : (Double, Double),
) -> Int32 {
  let x_left = span.0
  let x_right = span.1
  if x_right <= x_left {
    return 0
  }
  let first = x_left.floor().to_int()
  let last = x_right.floor().to_int()
  let interior_first = x_left.ceil().to_int().max(first)
  let interior_last = (x_right - 1.0).floor().to_int().min(last)
  let mut writes = 0
  for px in first..<interior_first {
    let overlap = (x_right.min((px + 1).to_double()) -
    x_left.max(px.to_double())).max(0.0)
    let index = px - left
    if overlap > 0.0 && index >= 0 && index < cover_length {
      writes = writes + 1
    }
  }
  for px in interior_first..<=interior_last {
    let index = px - left
    if index >= 0 && index < cover_length {
      writes = writes + 1
    }
  }
  for px in (interior_last + 1).max(interior_first)..<=last {
    let overlap = (x_right.min((px + 1).to_double()) -
    x_left.max(px.to_double())).max(0.0)
    let index = px - left
    if overlap > 0.0 && index >= 0 && index < cover_length {
      writes = writes + 1
    }
  }
  writes
}

///|
fn Canvas::sun_memo_accumulate_span(
  self : Canvas,
  cover : Array[Double],
  left : Int32,
  span : (Double, Double),
  weight : Double,
) -> Unit {
  let counters = self.coverage_memo_counters
  counters.accumulation_span_calls = counters.accumulation_span_calls + 1
  counters.accumulation_writes = counters.accumulation_writes +
    sun_memo_span_write_count(cover.length(), left, span)
  self.coverage_memo_counters = counters
  sun_accumulate_span_coverage(cover, left, span, weight)
}

///|
fn Canvas::sun_memo_note_outside_accumulation(
  self : Canvas,
  cover : Array[Double],
  left : Int32,
  span : (Double, Double),
  band_lo : Double,
  band_hi : Double,
) -> Unit {
  let counters = self.coverage_memo_counters
  if span.0 < band_lo {
    counters.accumulation_span_calls = counters.accumulation_span_calls + 1
    counters.accumulation_writes = counters.accumulation_writes +
      sun_memo_span_write_count(
        cover.length(),
        left,
        (span.0, span.1.min(band_lo)),
      )
  }
  if span.1 > band_hi {
    counters.accumulation_span_calls = counters.accumulation_span_calls + 1
    counters.accumulation_writes = counters.accumulation_writes +
      sun_memo_span_write_count(
        cover.length(),
        left,
        (span.0.max(band_hi), span.1),
      )
  }
  self.coverage_memo_counters = counters
}

///|
fn Canvas::sun_memo_accumulate_outside(
  self : Canvas,
  cover : Array[Double],
  left : Int32,
  span : (Double, Double),
  weight : Double,
  band_lo : Double,
  band_hi : Double,
) -> Unit {
  self.sun_memo_note_outside_accumulation(cover, left, span, band_lo, band_hi)
  sun_accumulate_span_outside(cover, left, span, weight, band_lo, band_hi)
}

///|
fn Canvas::sun_coverage_memo_build_snapshot(
  self : Canvas,
  op : SunCoverageMemoOp,
  left : Int32,
  _top : Int32,
  right : Int32,
  _bottom : Int32,
  y : Int32,
  outer_lo_live : FixedArray[Double],
  outer_hi_live : FixedArray[Double],
  hole_lo_live : FixedArray[Double],
  hole_hi_live : FixedArray[Double],
  band_lo : Double,
  band_hi : Double,
  union_lo : Double,
  union_hi : Double,
  hole_band_lo : Double,
  hole_band_hi : Double,
  hole_band_ok : Bool,
) -> SunCoverageMemoSnapshot? {
  let counters = self.coverage_memo_counters
  counters.snapshot_builds = counters.snapshot_builds + 1
  self.coverage_memo_counters = counters
  let build_start_span_calls = counters.accumulation_span_calls
  let build_start_writes = counters.accumulation_writes
  guard left < right &&
    right - left > 0 &&
    sun_memo_values_safe(outer_lo_live, left, right) &&
    sun_memo_values_safe(outer_hi_live, left, right) &&
    sun_memo_values_safe(hole_lo_live, left, right) &&
    sun_memo_values_safe(hole_hi_live, left, right) &&
    sun_memo_valid_f64(band_lo) &&
    sun_memo_valid_f64(band_hi) &&
    sun_memo_valid_f64(union_lo) &&
    sun_memo_valid_f64(union_hi) &&
    sun_memo_valid_f64(hole_band_lo) &&
    sun_memo_valid_f64(hole_band_hi) &&
    sun_coverage_memo_geometry_boundary_safe(band_lo) &&
    sun_coverage_memo_geometry_boundary_safe(band_hi) &&
    sun_coverage_memo_geometry_boundary_safe(union_lo) &&
    sun_coverage_memo_geometry_boundary_safe(union_hi) &&
    sun_coverage_memo_geometry_boundary_safe(hole_band_lo) &&
    sun_coverage_memo_geometry_boundary_safe(hole_band_hi) else {
    return None
  }
  let step = 1.0 / sun_shape_coverage_steps.to_double()
  guard sun_memo_sample_geometry_safe(op, y, step) else { return None }
  match sun_memo_outer_uniform_safe(outer_lo_live, outer_hi_live) {
    None => return None
    Some((outer_uniform, _)) => {
      let width = right - left
      let cover = Array::make(width, 0.0)
      let fringe_cover = Array::make(width, 0.0)
      let band_ok = band_hi > band_lo
      if outer_uniform && !op.has_hole {
        if outer_lo_live[0] < outer_hi_live[0] {
          self.sun_memo_accumulate_span(
            cover,
            left,
            (outer_lo_live[0], outer_hi_live[0]),
            1.0,
          )
        }
      } else {
        if band_ok {
          self.sun_memo_accumulate_span(cover, left, (band_lo, band_hi), 1.0)
        }
        for sample in 0..<sun_shape_coverage_steps {
          let span = (outer_lo_live[sample], outer_hi_live[sample])
          if band_ok {
            self.sun_memo_accumulate_outside(
              cover, left, span, step, band_lo, band_hi,
            )
          } else {
            self.sun_memo_accumulate_span(cover, left, span, step)
          }
        }
        if op.has_hole {
          if hole_band_ok {
            self.sun_memo_accumulate_span(
              cover,
              left,
              (hole_band_lo, hole_band_hi),
              -1.0,
            )
          }
          for sample in 0..<sun_shape_coverage_steps {
            let hole = (hole_lo_live[sample], hole_hi_live[sample])
            if hole_band_ok {
              self.sun_memo_accumulate_outside(
                cover,
                left,
                hole,
                -step,
                hole_band_lo,
                hole_band_hi,
              )
            } else {
              self.sun_memo_accumulate_span(cover, left, hole, -step)
            }
          }
        }
      }
      if !outer_uniform && band_ok && !op.has_hole {
        let band_px_lo = left.max(band_lo.ceil().to_int())
        let band_px_hi = right.min(band_hi.floor().to_int())
        if band_px_lo < band_px_hi {
          if band_px_lo > left {
            let overlap = (band_px_lo.to_double().min(band_hi) - band_lo).max(
              0.0,
            )
            let index = band_px_lo - left - 1
            if overlap > 0.0 && index >= 0 && index < fringe_cover.length() {
              fringe_cover[index] = fringe_cover[index] + overlap
              self.coverage_memo_counters.accumulation_writes = self.coverage_memo_counters.accumulation_writes +
                1
            }
          }
          if band_px_hi < right {
            let overlap = (band_hi - band_px_hi.to_double()).max(0.0)
            let index = band_px_hi - left
            if overlap > 0.0 && index >= 0 && index < fringe_cover.length() {
              fringe_cover[index] = fringe_cover[index] + overlap
              self.coverage_memo_counters.accumulation_writes = self.coverage_memo_counters.accumulation_writes +
                1
            }
          }
          for sample in 0..<sun_shape_coverage_steps {
            self.sun_memo_accumulate_outside(
              fringe_cover,
              left,
              (outer_lo_live[sample], outer_hi_live[sample]),
              step,
              band_lo,
              band_hi,
            )
          }
        }
      }
      for value in cover {
        guard sun_coverage_memo_coverage_byte_safe(value) else { return None }
      }
      for value in fringe_cover {
        guard sun_coverage_memo_coverage_byte_safe(value) else { return None }
      }
      let final_counters = self.coverage_memo_counters
      let snapshot_span_calls = final_counters.accumulation_span_calls -
        build_start_span_calls
      let snapshot_writes = final_counters.accumulation_writes -
        build_start_writes
      final_counters.snapshot_accumulation_span_calls = final_counters.snapshot_accumulation_span_calls +
        snapshot_span_calls
      final_counters.snapshot_accumulation_writes = final_counters.snapshot_accumulation_writes +
        snapshot_writes
      self.coverage_memo_counters = final_counters
      let digest = sun_memo_snapshot_digest(
        cover,
        fringe_cover,
        outer_lo_live,
        outer_hi_live,
        hole_lo_live,
        hole_hi_live,
        left,
        right,
        band_lo,
        band_hi,
        union_lo,
        union_hi,
        hole_band_lo,
        hole_band_hi,
        band_ok,
        hole_band_ok,
        outer_uniform,
        op.has_hole,
        snapshot_span_calls,
        snapshot_writes,
      )
      Some({
        cover,
        fringe_cover,
        outer_lo: outer_lo_live.copy(),
        outer_hi: outer_hi_live.copy(),
        hole_lo: hole_lo_live.copy(),
        hole_hi: hole_hi_live.copy(),
        left,
        right,
        band_lo,
        band_hi,
        union_lo,
        union_hi,
        hole_band_lo,
        hole_band_hi,
        band_ok,
        hole_band_ok,
        outer_uniform,
        has_hole: op.has_hole,
        accumulation_span_calls: snapshot_span_calls,
        accumulation_writes: snapshot_writes,
        digest,
      })
    }
  }
}

///|
fn Canvas::sun_coverage_memo_destination_opaque(
  self : Canvas,
  y : Int32,
  left : Int32,
  right : Int32,
) -> Bool {
  guard left >= 0 &&
    right <= self.pixmap.width &&
    left < right &&
    y >= 0 &&
    y < self.pixmap.height else {
    return false
  }
  let pixels = self.pixmap.pixels
  let row_offset = y.to_int() * self.pixmap.width.to_int()
  for px in left..<right {
    guard pixels[(row_offset + px.to_int()) * 4 + 3] == clamp_byte(255) else {
      return false
    }
  }
  true
}

///|
fn sun_memo_snapshot_digest_of(snapshot : SunCoverageMemoSnapshot) -> UInt64 {
  sun_memo_snapshot_digest(
    snapshot.cover,
    snapshot.fringe_cover,
    snapshot.outer_lo,
    snapshot.outer_hi,
    snapshot.hole_lo,
    snapshot.hole_hi,
    snapshot.left,
    snapshot.right,
    snapshot.band_lo,
    snapshot.band_hi,
    snapshot.union_lo,
    snapshot.union_hi,
    snapshot.hole_band_lo,
    snapshot.hole_band_hi,
    snapshot.band_ok,
    snapshot.hole_band_ok,
    snapshot.outer_uniform,
    snapshot.has_hole,
    snapshot.accumulation_span_calls,
    snapshot.accumulation_writes,
  )
}

///|
fn sun_memo_snapshot_values_valid(snapshot : SunCoverageMemoSnapshot) -> Bool {
  guard snapshot.cover.length() == snapshot.right - snapshot.left &&
    snapshot.fringe_cover.length() == snapshot.right - snapshot.left &&
    snapshot.outer_lo.length() == sun_shape_coverage_steps &&
    snapshot.outer_hi.length() == sun_shape_coverage_steps &&
    snapshot.hole_lo.length() == sun_shape_coverage_steps &&
    snapshot.hole_hi.length() == sun_shape_coverage_steps &&
    sun_memo_valid_f64(snapshot.band_lo) &&
    sun_memo_valid_f64(snapshot.band_hi) &&
    sun_memo_valid_f64(snapshot.union_lo) &&
    sun_memo_valid_f64(snapshot.union_hi) &&
    sun_memo_valid_f64(snapshot.hole_band_lo) &&
    sun_memo_valid_f64(snapshot.hole_band_hi) &&
    sun_memo_values_safe(snapshot.outer_lo, snapshot.left, snapshot.right) &&
    sun_memo_values_safe(snapshot.outer_hi, snapshot.left, snapshot.right) &&
    sun_memo_values_safe(snapshot.hole_lo, snapshot.left, snapshot.right) &&
    sun_memo_values_safe(snapshot.hole_hi, snapshot.left, snapshot.right) &&
    sun_coverage_memo_geometry_boundary_safe(snapshot.band_lo) &&
    sun_coverage_memo_geometry_boundary_safe(snapshot.band_hi) &&
    sun_coverage_memo_geometry_boundary_safe(snapshot.union_lo) &&
    sun_coverage_memo_geometry_boundary_safe(snapshot.union_hi) &&
    sun_coverage_memo_geometry_boundary_safe(snapshot.hole_band_lo) &&
    sun_coverage_memo_geometry_boundary_safe(snapshot.hole_band_hi) else {
    return false
  }
  guard sun_memo_snapshot_digest_of(snapshot) == snapshot.digest else {
    return false
  }
  for value in snapshot.cover {
    guard sun_coverage_memo_coverage_byte_safe(value) else { return false }
  }
  for value in snapshot.fringe_cover {
    guard sun_coverage_memo_coverage_byte_safe(value) else { return false }
  }
  for value in snapshot.outer_lo {
    guard sun_coverage_memo_geometry_boundary_safe(value) else { return false }
  }
  for value in snapshot.outer_hi {
    guard sun_coverage_memo_geometry_boundary_safe(value) else { return false }
  }
  for value in snapshot.hole_lo {
    guard sun_coverage_memo_geometry_boundary_safe(value) else { return false }
  }
  for value in snapshot.hole_hi {
    guard sun_coverage_memo_geometry_boundary_safe(value) else { return false }
  }
  true
}

///|
fn Canvas::sun_coverage_memo_lookup_for_row(
  self : Canvas,
  op : SunCoverageMemoOp,
  x0 : Double,
  y0 : Double,
  x1 : Double,
  y1 : Double,
  left : Int32,
  top : Int32,
  right : Int32,
  bottom : Int32,
  y : Int32,
) -> SunCoverageMemoLookup {
  guard self.sun_coverage_memo_destination_opaque(y, left, right) else {
    let counters = self.coverage_memo_counters
    counters.cache_rejections = counters.cache_rejections + 1
    self.coverage_memo_counters = counters
    return { hit: None, insert_key: None, }
  }
  match
    self.sun_coverage_memo_make_key_for_row(
      op, x0, y0, x1, y1, left, right, top, bottom, y,
    ) {
    None => {
      let counters = self.coverage_memo_counters
      counters.cache_rejections = counters.cache_rejections + 1
      self.coverage_memo_counters = counters
      { hit: None, insert_key: None, }
    }
    Some(key) =>
      match self.sun_coverage_memo_lookup_entry(key) {
        Some(entry) => {
          let snapshot = entry.snapshot
          guard sun_memo_snapshot_geometry_consistent(snapshot, op) &&
            sun_memo_snapshot_values_valid(snapshot) &&
            snapshot.left < snapshot.right &&
            snapshot.left >= 0 &&
            snapshot.right <= self.pixmap.width &&
            snapshot.right - snapshot.left == right - left else {
            let counters = self.coverage_memo_counters
            counters.cache_rejections = counters.cache_rejections + 1
            counters.cache_misses = counters.cache_misses + 1
            self.coverage_memo_counters = counters
            self.sun_coverage_memo_discard_key(key)
            return { hit: None, insert_key: Some(key), }
          }
          let counters = self.coverage_memo_counters
          counters.cache_hits = counters.cache_hits + 1
          counters.span_at_saved = counters.span_at_saved +
            sun_shape_coverage_steps * (if op.has_hole { 2 } else { 1 })
          counters.sqrt_saved = counters.sqrt_saved +
            sun_coverage_memo_sqrt_saved_bound(op, y)
          counters.accumulation_span_saved = counters.accumulation_span_saved +
            snapshot.accumulation_span_calls
          counters.accumulation_writes_saved = counters.accumulation_writes_saved +
            snapshot.accumulation_writes
          self.coverage_memo_counters = counters
          let delta_x = (left - snapshot.left).to_double()
          { hit: Some({ snapshot, delta_x, }), insert_key: None, }
        }
        None => {
          let counters = self.coverage_memo_counters
          counters.cache_misses = counters.cache_misses + 1
          self.coverage_memo_counters = counters
          { hit: None, insert_key: Some(key), }
        }
      }
  }
}

///|
fn sun_memo_is_arc_row(
  y0 : Double,
  y1 : Double,
  radius : Double,
  top_centre : Double,
  bottom_centre : Double,
  sample_y : Double,
) -> Bool {
  if sample_y <= y0 || sample_y >= y1 || radius <= 0.0 {
    false
  } else {
    sample_y < top_centre || sample_y > bottom_centre
  }
}

///|
fn sun_coverage_memo_sqrt_saved_bound(
  op : SunCoverageMemoOp,
  y : Int32,
) -> Int32 {
  let mut count = 0
  for sample in 0..<sun_shape_coverage_steps {
    let sample_y = y.to_double() +
      (sample.to_double() + 0.5) * (1.0 / sun_shape_coverage_steps.to_double())
    if sun_memo_is_arc_row(
        op.outer_y0,
        op.outer_y1,
        op.outer_radius,
        op.outer_top_centre,
        op.outer_bottom_centre,
        sample_y,
      ) {
      count = count + 1
    }
    if op.has_hole &&
      sun_memo_is_arc_row(
        op.inner_y0,
        op.inner_y1,
        op.inner_radius,
        op.inner_top_centre,
        op.inner_bottom_centre,
        sample_y,
      ) {
      count = count + 1
    }
  }
  count
}

///|
fn Canvas::sun_coverage_memo_replay_row(
  self : Canvas,
  paint : Paint,
  sampler : PaintSampler,
  solid : Bool,
  solid_color : Color,
  solid_lerp : SunSolidLerp?,
  solid_pattern : FixedArray[Byte]?,
  y : Int32,
  left : Int32,
  right : Int32,
  hit : SunCoverageMemoHit,
) -> Unit {
  let snapshot = hit.snapshot
  let delta_x = hit.delta_x
  let band_lo = snapshot.band_lo + delta_x
  let band_hi = snapshot.band_hi + delta_x
  let union_lo = snapshot.union_lo + delta_x
  let union_hi = snapshot.union_hi + delta_x
  let first_px = left.max(union_lo.floor().to_int())
  let end_px = right.min(union_hi.floor().to_int() + 1)
  let outer_lo : FixedArray[Double] = if delta_x == 0.0 {
    snapshot.outer_lo
  } else {
    let shifted = FixedArray::make(sun_shape_coverage_steps, 0.0)
    for sample in 0..<sun_shape_coverage_steps {
      shifted[sample] = snapshot.outer_lo[sample] + delta_x
    }
    shifted
  }
  let outer_hi : FixedArray[Double] = if delta_x == 0.0 {
    snapshot.outer_hi
  } else {
    let shifted = FixedArray::make(sun_shape_coverage_steps, 0.0)
    for sample in 0..<sun_shape_coverage_steps {
      shifted[sample] = snapshot.outer_hi[sample] + delta_x
    }
    shifted
  }
  let step = 1.0 / sun_shape_coverage_steps.to_double()
  if snapshot.outer_uniform && !snapshot.has_hole {
    if outer_lo[0] < outer_hi[0] {
      if solid {
        self.fill_solid_span_row(
          solid_color,
          paint.blend_mode,
          solid_lerp,
          solid_pattern,
          y,
          left,
          right,
          outer_lo[0],
          outer_hi[0],
        )
      } else {
        self.blend_coverage_row(
          paint,
          sampler,
          solid_lerp,
          y,
          left,
          snapshot.cover,
          first_px,
          end_px,
        )
      }
    }
    return
  }
  let band_ok = snapshot.band_ok
  let mut band_px_lo = end_px
  let mut band_px_hi = end_px
  let mut band_blit = false
  if band_ok && !snapshot.has_hole {
    match solid_pattern {
      Some(pattern) => {
        let lo = left.max(band_lo.ceil().to_int())
        let hi = right.min(band_hi.floor().to_int())
        if lo < hi {
          FixedArray::unsafe_blit(
            self.pixmap.pixels,
            (y * self.pixmap.width + lo) * 4,
            pattern,
            0,
            (hi - lo) * 4,
          )
          band_px_lo = lo
          band_px_hi = hi
          band_blit = true
          self.mark_dirty_bounds(lo, y, hi, y + 1)
        }
      }
      None => ()
    }
  }
  if !band_blit && band_ok && !snapshot.has_hole {
    match solid_lerp {
      Some(table) => {
        let lo = left.max(band_lo.ceil().to_int())
        let hi = right.min(band_hi.floor().to_int())
        if lo < hi {
          let pixels = self.pixmap.pixels
          let row_offset = y * self.pixmap.width
          let full_alpha = clamp_byte(255)
          for px in lo..<hi {
            let offset = (row_offset + px) * 4
            if pixels[offset + 3] == full_alpha {
              pixels[offset] = table.red[pixels[offset].to_int()]
              pixels[offset + 1] = table.green[pixels[offset + 1].to_int()]
              pixels[offset + 2] = table.blue[pixels[offset + 2].to_int()]
            } else {
              ignore(
                self.fill_solid_span_pixel(
                  solid_color,
                  paint.blend_mode,
                  solid_lerp,
                  y,
                  px,
                  lo,
                  hi,
                  lo.to_double(),
                  hi.to_double(),
                ),
              )
            }
          }
          band_px_lo = lo
          band_px_hi = hi
          band_blit = true
          self.mark_dirty_bounds(lo, y, hi, y + 1)
        }
      }
      None => ()
    }
  }
  if band_blit &&
    sampler.is_solid &&
    paint.blend_mode is SourceOver &&
    solid_lerp is Some(_) {
    let counters = self.coverage_memo_counters
    if first_px < band_px_lo {
      counters.fringe_row_calls = counters.fringe_row_calls + 1
      counters.fringe_pixels = counters.fringe_pixels + band_px_lo - first_px
      self.blend_solid_fringe_row(
        solid_color, solid_lerp, y, first_px, band_px_lo, band_lo, band_hi, outer_lo,
        outer_hi, step,
      )
    }
    if band_px_hi < end_px {
      counters.fringe_row_calls = counters.fringe_row_calls + 1
      counters.fringe_pixels = counters.fringe_pixels + end_px - band_px_hi
      self.blend_solid_fringe_row(
        solid_color, solid_lerp, y, band_px_hi, end_px, band_lo, band_hi, outer_lo,
        outer_hi, step,
      )
    }
    self.coverage_memo_counters = counters
    return
  }
  if band_blit {
    if first_px < band_px_lo {
      self.blend_coverage_row(
        paint,
        sampler,
        solid_lerp,
        y,
        left,
        snapshot.fringe_cover,
        first_px,
        band_px_lo,
      )
    }
    if band_px_hi < end_px {
      self.blend_coverage_row(
        paint,
        sampler,
        solid_lerp,
        y,
        left,
        snapshot.fringe_cover,
        band_px_hi,
        end_px,
      )
    }
  } else {
    self.blend_coverage_row(
      paint,
      sampler,
      solid_lerp,
      y,
      left,
      snapshot.cover,
      first_px,
      end_px,
    )
  }
}

///|

///|
pub fn Canvas::coverage_memo_stats(self : Canvas) -> SunCoverageMemoStats {
  let counters = self.coverage_memo_counters
  {
    paint_calls: counters.paint_calls,
    total_rows: counters.total_rows,
    straight_rows: counters.straight_rows,
    sampled_rows: counters.sampled_rows,
    sampled_hole_rows: counters.sampled_hole_rows,
    clip_collapsed_rows: counters.clip_collapsed_rows,
    cache_hits: counters.cache_hits,
    cache_misses: counters.cache_misses,
    cache_evictions: counters.cache_evictions,
    cache_rejections: counters.cache_rejections,
    cache_entries: self.coverage_memo_entries.length(),
    cache_bytes: counters.cache_bytes,
    span_at_calls: counters.span_at_calls,
    span_at_saved: counters.span_at_saved,
    sqrt_calls: counters.sqrt_calls,
    sqrt_saved: counters.sqrt_saved,
    accumulation_span_calls: counters.accumulation_span_calls,
    accumulation_writes: counters.accumulation_writes,
    accumulation_span_saved: counters.accumulation_span_saved,
    accumulation_writes_saved: counters.accumulation_writes_saved,
    snapshot_accumulation_span_calls: counters.snapshot_accumulation_span_calls,
    snapshot_accumulation_writes: counters.snapshot_accumulation_writes,
    fringe_row_calls: counters.fringe_row_calls,
    fringe_pixels: counters.fringe_pixels,
    lookup_hash_calls: counters.lookup_hash_calls,
    key_comparisons: counters.key_comparisons,
    key_build_calls: counters.key_build_calls,
    hash_calls: counters.hash_calls,
    reconstruction_checks: counters.reconstruction_checks,
    snapshot_builds: counters.snapshot_builds,
  }
}
