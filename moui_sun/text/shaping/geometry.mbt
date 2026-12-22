///|
/// One shaped glyph placed relative to the run baseline. Glyph indices refer
/// to the original report-order glyph array; coordinates are in points, x
/// grows rightward and y grows downward.
#derive(Eq, Debug)
pub(all) struct ShapingGlyphPlacement {
  glyph_index : Int32
  glyph_id : Int32
  cluster_source_start : Int32
  cluster_source_end : Int32
  pen_x : Double
  pen_y : Double
  x_advance : Double
  y_advance : Double
  x_offset : Double
  y_offset : Double
  x : Double
  y : Double
  flags : ShapingGlyphFlags
}

///|
pub fn ShapingGlyphPlacement::get_glyph_index(
  self : ShapingGlyphPlacement,
) -> Int32 {
  self.glyph_index
}

///|
pub fn ShapingGlyphPlacement::get_glyph_id(
  self : ShapingGlyphPlacement,
) -> Int32 {
  self.glyph_id
}

///|
pub fn ShapingGlyphPlacement::get_cluster_source_start(
  self : ShapingGlyphPlacement,
) -> Int32 {
  self.cluster_source_start
}

///|
pub fn ShapingGlyphPlacement::get_cluster_source_end(
  self : ShapingGlyphPlacement,
) -> Int32 {
  self.cluster_source_end
}

///|
pub fn ShapingGlyphPlacement::get_pen_x(self : ShapingGlyphPlacement) -> Double {
  self.pen_x
}

///|
pub fn ShapingGlyphPlacement::get_pen_y(self : ShapingGlyphPlacement) -> Double {
  self.pen_y
}

///|
pub fn ShapingGlyphPlacement::get_x(self : ShapingGlyphPlacement) -> Double {
  self.x
}

///|
pub fn ShapingGlyphPlacement::get_y(self : ShapingGlyphPlacement) -> Double {
  self.y
}

///|
pub fn ShapingGlyphPlacement::get_x_advance(
  self : ShapingGlyphPlacement,
) -> Double {
  self.x_advance
}

///|
pub fn ShapingGlyphPlacement::get_y_advance(
  self : ShapingGlyphPlacement,
) -> Double {
  self.y_advance
}

///|
pub fn ShapingGlyphPlacement::get_x_offset(
  self : ShapingGlyphPlacement,
) -> Double {
  self.x_offset
}

///|
pub fn ShapingGlyphPlacement::get_y_offset(
  self : ShapingGlyphPlacement,
) -> Double {
  self.y_offset
}

///|
pub fn ShapingGlyphPlacement::get_flags(
  self : ShapingGlyphPlacement,
) -> ShapingGlyphFlags {
  self.flags
}

///|
/// One source cluster span in visual left-to-right order. Spans partition the
/// UTF-16 source text, collapse ligatures/marks into one atomic cluster, and
/// carry shaped advances plus existing bidi/grapheme direction metadata.
#derive(Eq, Debug)
pub(all) struct ShapingClusterSpan {
  source_start : Int32
  source_end : Int32
  visual_index : Int32
  logical_index : Int32
  direction : @text.TextDirection
  level : Int32
  removed : Bool
  mirrored : Bool
  x_start : Double
  x_end : Double
  advance : Double
  glyph_indices : Array[Int32]
  glyphs : Array[ShapingGlyphPlacement]
}

///|
pub fn ShapingClusterSpan::get_source_start(self : ShapingClusterSpan) -> Int32 {
  self.source_start
}

///|
pub fn ShapingClusterSpan::get_source_end(self : ShapingClusterSpan) -> Int32 {
  self.source_end
}

///|
pub fn ShapingClusterSpan::get_visual_index(self : ShapingClusterSpan) -> Int32 {
  self.visual_index
}

///|
pub fn ShapingClusterSpan::get_logical_index(
  self : ShapingClusterSpan,
) -> Int32 {
  self.logical_index
}

///|
pub fn ShapingClusterSpan::get_direction(
  self : ShapingClusterSpan,
) -> @text.TextDirection {
  self.direction
}

///|
pub fn ShapingClusterSpan::get_level(self : ShapingClusterSpan) -> Int32 {
  self.level
}

///|
pub fn ShapingClusterSpan::is_removed(self : ShapingClusterSpan) -> Bool {
  self.removed
}

///|
pub fn ShapingClusterSpan::is_mirrored(self : ShapingClusterSpan) -> Bool {
  self.mirrored
}

///|
pub fn ShapingClusterSpan::get_x_start(self : ShapingClusterSpan) -> Double {
  self.x_start
}

///|
pub fn ShapingClusterSpan::get_x_end(self : ShapingClusterSpan) -> Double {
  self.x_end
}

///|
pub fn ShapingClusterSpan::get_advance(self : ShapingClusterSpan) -> Double {
  self.advance
}

///|
pub fn ShapingClusterSpan::glyph_count(self : ShapingClusterSpan) -> Int32 {
  self.glyphs.length()
}

///|
pub fn ShapingClusterSpan::get_glyph_indices(
  self : ShapingClusterSpan,
) -> Array[Int32] {
  let copied = []
  for value in self.glyph_indices {
    copied.push(value)
  }
  copied
}

///|
pub fn ShapingClusterSpan::get_glyphs(
  self : ShapingClusterSpan,
) -> Array[ShapingGlyphPlacement] {
  let copied = []
  for glyph in self.glyphs {
    copied.push(glyph)
  }
  copied
}

///|
/// Caret geometry for one UTF-16 source offset after shaped-cluster snapping.
#derive(Eq, Debug)
pub(all) struct ShapingCaret {
  source_offset : Int32
  snapped_offset : Int32
  x : Double
  y : Double
  visual_index : Int32
}

///|
pub fn ShapingCaret::get_source_offset(self : ShapingCaret) -> Int32 {
  self.source_offset
}

///|
pub fn ShapingCaret::get_snapped_offset(self : ShapingCaret) -> Int32 {
  self.snapped_offset
}

///|
pub fn ShapingCaret::get_x(self : ShapingCaret) -> Double {
  self.x
}

///|
pub fn ShapingCaret::get_y(self : ShapingCaret) -> Double {
  self.y
}

///|
pub fn ShapingCaret::get_visual_index(self : ShapingCaret) -> Int32 {
  self.visual_index
}

///|
/// Selection rectangle in baseline-relative coordinates.
#derive(Eq, Debug)
pub(all) struct ShapingSelectionRect {
  source_start : Int32
  source_end : Int32
  x : Double
  y : Double
  width : Double
  height : Double
}

///|
pub fn ShapingSelectionRect::get_source_start(
  self : ShapingSelectionRect,
) -> Int32 {
  self.source_start
}

///|
pub fn ShapingSelectionRect::get_source_end(
  self : ShapingSelectionRect,
) -> Int32 {
  self.source_end
}

///|
pub fn ShapingSelectionRect::get_x(self : ShapingSelectionRect) -> Double {
  self.x
}

///|
pub fn ShapingSelectionRect::get_y(self : ShapingSelectionRect) -> Double {
  self.y
}

///|
pub fn ShapingSelectionRect::get_width(self : ShapingSelectionRect) -> Double {
  self.width
}

///|
pub fn ShapingSelectionRect::get_height(self : ShapingSelectionRect) -> Double {
  self.height
}

///|
/// Normalized cluster-snapped selection range and its visual rectangles.
#derive(Eq, Debug)
pub(all) struct ShapingSelectionGeometry {
  text_length : Int32
  start_offset : Int32
  end_offset : Int32
  rects : Array[ShapingSelectionRect]
}

///|
pub fn ShapingSelectionGeometry::get_start_offset(
  self : ShapingSelectionGeometry,
) -> Int32 {
  self.start_offset
}

///|
pub fn ShapingSelectionGeometry::get_end_offset(
  self : ShapingSelectionGeometry,
) -> Int32 {
  self.end_offset
}

///|
pub fn ShapingSelectionGeometry::rect_count(
  self : ShapingSelectionGeometry,
) -> Int32 {
  self.rects.length()
}

///|
pub fn ShapingSelectionGeometry::get_rects(
  self : ShapingSelectionGeometry,
) -> Array[ShapingSelectionRect] {
  let copied = []
  for rect in self.rects {
    copied.push(rect)
  }
  copied
}

///|
/// Bounded anchor geometry for one shaped run: visual cluster spans, placed
/// glyphs, and the caret position for every UTF-16 source boundary.
#derive(Eq, Debug)
pub(all) struct ShapingAnchorGeometry {
  text : String
  backend : ShapingBackend
  total_advance : Double
  metrics : ShapingMetrics
  spans : Array[ShapingClusterSpan]
  glyphs : Array[ShapingGlyphPlacement]
  carets : Array[ShapingCaret]
}

///|
pub fn ShapingAnchorGeometry::get_text(self : ShapingAnchorGeometry) -> String {
  self.text
}

///|
pub fn ShapingAnchorGeometry::get_backend(
  self : ShapingAnchorGeometry,
) -> ShapingBackend {
  self.backend
}

///|
pub fn ShapingAnchorGeometry::get_total_advance(
  self : ShapingAnchorGeometry,
) -> Double {
  self.total_advance
}

///|
pub fn ShapingAnchorGeometry::get_metrics(
  self : ShapingAnchorGeometry,
) -> ShapingMetrics {
  self.metrics
}

///|
pub fn ShapingAnchorGeometry::span_count(self : ShapingAnchorGeometry) -> Int32 {
  self.spans.length()
}

///|
pub fn ShapingAnchorGeometry::glyph_count(
  self : ShapingAnchorGeometry,
) -> Int32 {
  self.glyphs.length()
}

///|
pub fn ShapingAnchorGeometry::caret_count(
  self : ShapingAnchorGeometry,
) -> Int32 {
  self.carets.length()
}

///|
pub fn ShapingAnchorGeometry::get_spans(
  self : ShapingAnchorGeometry,
) -> Array[ShapingClusterSpan] {
  let copied = []
  for span in self.spans {
    copied.push(span)
  }
  copied
}

///|
pub fn ShapingAnchorGeometry::get_glyphs(
  self : ShapingAnchorGeometry,
) -> Array[ShapingGlyphPlacement] {
  let copied = []
  for glyph in self.glyphs {
    copied.push(glyph)
  }
  copied
}

///|
pub fn ShapingAnchorGeometry::get_carets(
  self : ShapingAnchorGeometry,
) -> Array[ShapingCaret] {
  let copied = []
  for caret in self.carets {
    copied.push(caret)
  }
  copied
}

///|
fn shaping_clamp_offset(text_length : Int32, offset : Int32) -> Int32 {
  offset.max(0).min(text_length)
}

///|
fn shaping_grapheme_start_for_offset(
  graphemes : Array[@text.GraphemeCluster],
  text_length : Int32,
  offset : Int32,
) -> Int32 {
  if graphemes.length() == 0 {
    return 0
  }
  let clamped = shaping_clamp_offset(text_length, offset)
  for cluster in graphemes {
    if clamped >= cluster.get_start_index() && clamped < cluster.get_end_index() {
      return cluster.get_start_index()
    }
  }
  if clamped <= 0 {
    return graphemes[0].get_start_index()
  }
  graphemes[graphemes.length() - 1].get_start_index()
}

///|
fn shaping_insert_sorted_anchor(anchors : Array[Int32], anchor : Int32) -> Unit {
  let mut index = 0
  while index < anchors.length() && anchors[index] <= anchor {
    index = index + 1
  }
  anchors.insert(index, anchor)
}

///|
priv struct ShapingSpanDraft {
  source_start : Int32
  source_end : Int32
  visual_index : Int32
  logical_index : Int32
  direction : @text.TextDirection
  level : Int32
  removed : Bool
  mirrored : Bool
  glyph_indices : Array[Int32]
}

///|
fn shaping_sort_drafts_by_visual(drafts : Array[ShapingSpanDraft]) -> Unit {
  // Insertion sort keeps this deterministic for the small bounded span set.
  let mut index = 1
  while index < drafts.length() {
    let current = drafts[index]
    let mut insert = index
    while insert > 0 &&
          (
            drafts[insert - 1].visual_index > current.visual_index ||
            (
              drafts[insert - 1].visual_index == current.visual_index &&
              drafts[insert - 1].source_start > current.source_start
            )
          ) {
      drafts[insert] = drafts[insert - 1]
      insert = insert - 1
    }
    drafts[insert] = current
    index = index + 1
  }
}

///|
fn shaping_bidi_metadata_for_anchor(
  plan : @text.BidiPlan,
  anchor : Int32,
) -> (@text.TextDirection, Int32, Int32, Bool, Bool) {
  for cluster in plan.get_logical_clusters() {
    if anchor >= cluster.get_source_start() && anchor < cluster.get_source_end() {
      let visual_index = plan.visual_index_for_source(anchor)
      return (
        cluster.get_direction(),
        cluster.get_level(),
        visual_index,
        cluster.get_removed(),
        cluster.get_mirrored(),
      )
    }
  }
  (
    plan.get_base_direction(),
    plan.get_level_for_source(anchor),
    plan.visual_index_for_source(anchor),
    false,
    false,
  )
}

///|
fn shaping_build_span_drafts(
  text : String,
  run : ShapedRun,
) -> Array[ShapingSpanDraft] {
  let length = text.length()
  let graphemes = @text.segment_graphemes(text)
  let plan = @text.plan_bidi_runs(text)
  let groups : Map[Int32, Array[Int32]] = Map([])
  let anchors : Array[Int32] = []
  for glyph_index in 0..<run.glyphs.length() {
    let glyph = run.glyphs[glyph_index]
    let anchor = shaping_grapheme_start_for_offset(
      graphemes,
      length,
      glyph.cluster_offset,
    )
    match groups.get(anchor) {
      Some(indices) => indices.push(glyph_index)
      None => {
        groups[anchor] = [glyph_index]
        shaping_insert_sorted_anchor(anchors, anchor)
      }
    }
  }
  let drafts : Array[ShapingSpanDraft] = []
  for index in 0..<anchors.length() {
    let anchor = anchors[index]
    let source_start = anchor
    let source_end = if index + 1 < anchors.length() {
      anchors[index + 1]
    } else {
      length
    }
    let (direction, level, visual_index, removed, mirrored) = shaping_bidi_metadata_for_anchor(
      plan, anchor,
    )
    let glyph_indices = match groups.get(anchor) {
      Some(indices) => indices
      None => []
    }
    drafts.push({
      source_start,
      source_end,
      visual_index,
      logical_index: index,
      direction,
      level,
      removed,
      mirrored,
      glyph_indices,
    })
  }
  shaping_sort_drafts_by_visual(drafts)
  drafts
}

///|
fn shaping_visual_index_of_span_at_boundary(
  spans : Array[ShapingClusterSpan],
  text_length : Int32,
  boundary : Int32,
) -> Int32 {
  if spans.length() == 0 {
    return 0
  }
  if boundary == 0 {
    for span in spans {
      if span.source_start == 0 {
        return span.visual_index
      }
    }
    return spans[0].visual_index
  }
  let preceding = boundary.min(text_length) - 1
  for span in spans {
    if preceding >= span.source_start && preceding < span.source_end {
      return span.visual_index
    }
  }
  spans[spans.length() - 1].visual_index
}

///|
fn shaping_boundary_x_for_spans(
  spans : Array[ShapingClusterSpan],
  text_length : Int32,
  boundary : Int32,
) -> Double {
  if spans.length() == 0 {
    return 0.0
  }
  let target_visual_index = shaping_visual_index_of_span_at_boundary(
    spans, text_length, boundary,
  )
  let mut target_removed = false
  for span in spans {
    if span.visual_index == target_visual_index {
      target_removed = span.removed
      break
    }
  }
  let visible : Array[ShapingClusterSpan] = []
  for span in spans {
    if !span.removed {
      visible.push(span)
    }
  }
  if visible.length() == 0 {
    // Removed directional controls only: preserve total shaped advance.
    let mut total = 0.0
    for span in spans {
      total = total + span.advance
    }
    return if boundary <= 0 { total } else { 0.0 }
  }
  if target_removed {
    let mut offset = 0.0
    for span in visible {
      if span.visual_index < target_visual_index {
        offset = offset + span.advance
      }
    }
    return offset
  }
  let mut target_visible_index = -1
  for index in 0..<visible.length() {
    if visible[index].visual_index == target_visual_index {
      target_visible_index = index
      break
    }
  }
  if target_visible_index < 0 {
    return 0.0
  }
  let target_level = visible[target_visible_index].level
  let mut block_start = target_visible_index
  while block_start > 0 && visible[block_start - 1].level == target_level {
    block_start = block_start - 1
  }
  let mut block_end = target_visible_index + 1
  while block_end < visible.length() && visible[block_end].level == target_level {
    block_end = block_end + 1
  }
  let mut offset = 0.0
  for index in 0..<block_start {
    offset = offset + visible[index].advance
  }
  for index in block_start..<block_end {
    let span = visible[index]
    if span.direction == @text.TextDirection::left_to_right() {
      if span.source_end <= boundary {
        offset = offset + span.advance
      }
    } else if span.source_start >= boundary {
      offset = offset + span.advance
    }
  }
  offset
}

///|
fn shaping_snap_to_span_boundary(
  spans : Array[ShapingClusterSpan],
  text_length : Int32,
  offset : Int32,
) -> Int32 {
  let clamped = shaping_clamp_offset(text_length, offset)
  if spans.length() == 0 {
    return clamped
  }
  if clamped <= 0 || clamped >= text_length {
    return clamped
  }
  for span in spans {
    if clamped >= span.source_start && clamped < span.source_end {
      let to_start = clamped - span.source_start
      let to_end = span.source_end - clamped
      if to_end < to_start {
        return span.source_end
      }
      return span.source_start
    }
  }
  clamped
}

///|
/// Snap an insertion index to the nearest shaped cluster boundary. Ties prefer
/// the cluster start, matching existing grapheme snapping semantics.
pub fn shaping_snap_caret_offset(
  text : String,
  run : ShapedRun,
  offset : Int32,
) -> Int32 {
  let spans = shaping_cluster_spans(text, run)
  shaping_snap_to_span_boundary(spans, text.length(), offset)
}

///|
/// Snap a selection start index to the preceding cluster boundary.
pub fn shaping_previous_cluster_boundary(
  text : String,
  run : ShapedRun,
  offset : Int32,
) -> Int32 {
  let clamped = shaping_clamp_offset(text.length(), offset)
  let spans = shaping_cluster_spans(text, run)
  for span in spans {
    if clamped > span.source_start && clamped < span.source_end {
      return span.source_start
    }
  }
  clamped
}

///|
/// Snap a selection end index to the following cluster boundary.
pub fn shaping_next_cluster_boundary(
  text : String,
  run : ShapedRun,
  offset : Int32,
) -> Int32 {
  let clamped = shaping_clamp_offset(text.length(), offset)
  let spans = shaping_cluster_spans(text, run)
  for span in spans {
    if clamped > span.source_start && clamped < span.source_end {
      return span.source_end
    }
  }
  clamped
}

///|
fn shaping_build_span(
  draft : ShapingSpanDraft,
  run : ShapedRun,
  x_start : Double,
) -> ShapingClusterSpan {
  let glyphs : Array[ShapingGlyphPlacement] = []
  let mut local_pen_x = x_start
  let mut local_pen_y = 0.0
  let mut advance = 0.0
  for glyph_index in draft.glyph_indices {
    let glyph = run.glyphs[glyph_index]
    let placement = {
      glyph_index,
      glyph_id: glyph.glyph_id,
      cluster_source_start: draft.source_start,
      cluster_source_end: draft.source_end,
      pen_x: local_pen_x,
      pen_y: local_pen_y,
      x_advance: glyph.x_advance,
      y_advance: glyph.y_advance,
      x_offset: glyph.x_offset,
      y_offset: glyph.y_offset,
      x: local_pen_x + glyph.x_offset,
      y: local_pen_y + glyph.y_offset,
      flags: glyph.flags,
    }
    glyphs.push(placement)
    local_pen_x = local_pen_x + glyph.x_advance
    local_pen_y = local_pen_y + glyph.y_advance
    advance = advance + glyph.x_advance
  }
  {
    source_start: draft.source_start,
    source_end: draft.source_end,
    visual_index: draft.visual_index,
    logical_index: draft.logical_index,
    direction: draft.direction,
    level: draft.level,
    removed: draft.removed,
    mirrored: draft.mirrored,
    x_start,
    x_end: x_start + advance,
    advance,
    glyph_indices: draft.glyph_indices,
    glyphs,
  }
}

///|
/// Build source cluster spans from a shaped run using existing grapheme and
/// bidi plans. Spans are returned in visual left-to-right order.
pub fn shaping_cluster_spans(
  text : String,
  run : ShapedRun,
) -> Array[ShapingClusterSpan] {
  let drafts = shaping_build_span_drafts(text, run)
  let spans : Array[ShapingClusterSpan] = []
  let mut pen_x = 0.0
  for draft in drafts {
    let span = shaping_build_span(draft, run, pen_x)
    pen_x = pen_x + span.advance
    spans.push(span)
  }
  spans
}

///|
/// Place every shaped glyph relative to the baseline. Placements are returned
/// in visual span order, and within a span in backend report order.
pub fn shaping_glyph_placements(
  text : String,
  run : ShapedRun,
) -> Array[ShapingGlyphPlacement] {
  let placements : Array[ShapingGlyphPlacement] = []
  for span in shaping_cluster_spans(text, run) {
    for glyph in span.glyphs {
      placements.push(glyph)
    }
  }
  placements
}

///|
/// Caret geometry for every UTF-16 source boundary, including snapped offsets
/// and visual x coordinates.
pub fn shaping_carets(text : String, run : ShapedRun) -> Array[ShapingCaret] {
  let spans = shaping_cluster_spans(text, run)
  let length = text.length()
  let carets : Array[ShapingCaret] = []
  for source_offset in 0..<=length {
    let snapped = shaping_snap_to_span_boundary(spans, length, source_offset)
    let x = shaping_boundary_x_for_spans(spans, length, snapped)
    let visual_index = shaping_visual_index_of_span_at_boundary(
      spans, length, snapped,
    )
    carets.push({
      source_offset,
      snapped_offset: snapped,
      x,
      y: 0.0,
      visual_index,
    })
  }
  carets
}

///|
/// Compute caret geometry for one source offset.
pub fn shaping_caret_at(
  text : String,
  run : ShapedRun,
  source_offset : Int32,
) -> ShapingCaret {
  let clamped = shaping_clamp_offset(text.length(), source_offset)
  let carets = shaping_carets(text, run)
  if carets.length() == 0 {
    return {
      source_offset: clamped,
      snapped_offset: clamped,
      x: 0.0,
      y: 0.0,
      visual_index: 0,
    }
  }
  let index = clamped.max(0).min(carets.length() - 1)
  let original = carets[index]
  {
    source_offset: clamped,
    snapped_offset: original.snapped_offset,
    x: original.x,
    y: original.y,
    visual_index: original.visual_index,
  }
}

///|
fn shaping_metrics_baseline_box(metrics : ShapingMetrics) -> (Double, Double) {
  match metrics {
    Present(ascent, descent) => (-ascent, descent)
    Absent(_) => (0.0, 0.0)
  }
}

///|
/// Map a source selection range to cluster boundaries and visual rectangles.
/// Start snaps to the preceding cluster boundary; end snaps outward to the
/// following cluster boundary so a selection never splits a shaped cluster.
pub fn shaping_selection_geometry(
  text : String,
  run : ShapedRun,
  start_offset : Int32,
  end_offset : Int32,
) -> ShapingSelectionGeometry {
  let length = text.length()
  let start_clamped = shaping_clamp_offset(length, start_offset)
  let end_clamped = shaping_clamp_offset(length, end_offset)
  let raw_start = start_clamped.min(end_clamped)
  let raw_end = start_clamped.max(end_clamped)
  let start = shaping_previous_cluster_boundary(text, run, raw_start)
  let end = shaping_next_cluster_boundary(text, run, raw_end)
  let spans = shaping_cluster_spans(text, run)
  let (box_top, box_bottom) = shaping_metrics_baseline_box(run.metrics)
  let box_height = box_bottom - box_top
  let rects : Array[ShapingSelectionRect] = []
  if start < end {
    for span in spans {
      if span.source_start < end && span.source_end > start && !span.removed {
        let width = (span.x_end - span.x_start).abs()
        rects.push({
          source_start: span.source_start,
          source_end: span.source_end,
          x: span.x_start,
          y: box_top,
          width,
          height: box_height,
        })
      }
    }
  }
  { text_length: length, start_offset: start, end_offset: end, rects, }
}

///|
/// Build the complete bounded anchor geometry for a shaped run.
pub fn shaping_anchor_geometry(
  text : String,
  run : ShapedRun,
) -> ShapingAnchorGeometry {
  let spans = shaping_cluster_spans(text, run)
  let glyphs : Array[ShapingGlyphPlacement] = []
  for span in spans {
    for glyph in span.glyphs {
      glyphs.push(glyph)
    }
  }
  {
    text,
    backend: run.backend,
    total_advance: run.total_advance,
    metrics: run.metrics,
    spans,
    glyphs,
    carets: shaping_carets(text, run),
  }
}

///|
/// Validate a run against its request before building geometry.
pub fn shaping_anchor_geometry_for_request(
  request : ShapingRequest,
  run : ShapedRun,
) -> Result[ShapingAnchorGeometry, ShapingError] {
  match validate_shaped_run(request, run) {
    Err(error) => Err(error)
    Ok(_) => Ok(shaping_anchor_geometry(request.text, run))
  }
}

///|
fn shaping_direction_label(direction : @text.TextDirection) -> String {
  match direction {
    @text.TextDirection::LeftToRight => "ltr"
    @text.TextDirection::RightToLeft => "rtl"
  }
}

///|
fn shaping_placement_json(glyph : ShapingGlyphPlacement) -> String {
  let builder = StringBuilder(capacity=256)
  builder.write_string("{\"glyphIndex\":")
  builder.write_string(glyph.glyph_index.to_string())
  builder.write_string(",\"glyphId\":")
  builder.write_string(glyph.glyph_id.to_string())
  builder.write_string(",\"sourceStart\":")
  builder.write_string(glyph.cluster_source_start.to_string())
  builder.write_string(",\"sourceEnd\":")
  builder.write_string(glyph.cluster_source_end.to_string())
  builder.write_string(",\"penX\":")
  builder.write_string(shaping_double_json(glyph.pen_x))
  builder.write_string(",\"penY\":")
  builder.write_string(shaping_double_json(glyph.pen_y))
  builder.write_string(",\"xAdvance\":")
  builder.write_string(shaping_double_json(glyph.x_advance))
  builder.write_string(",\"yAdvance\":")
  builder.write_string(shaping_double_json(glyph.y_advance))
  builder.write_string(",\"xOffset\":")
  builder.write_string(shaping_double_json(glyph.x_offset))
  builder.write_string(",\"yOffset\":")
  builder.write_string(shaping_double_json(glyph.y_offset))
  builder.write_string(",\"x\":")
  builder.write_string(shaping_double_json(glyph.x))
  builder.write_string(",\"y\":")
  builder.write_string(shaping_double_json(glyph.y))
  builder.write_string(",\"flags\":")
  builder.write_string(shaping_flags_json(glyph.flags))
  builder.write_string("}")
  builder.to_string()
}

///|
/// Deterministic JSON report for shaped cluster spans, placed glyphs and
/// caret geometry.
pub fn shaping_geometry_json(text : String, run : ShapedRun) -> String {
  let geometry = shaping_anchor_geometry(text, run)
  let builder = StringBuilder(capacity=8192)
  builder.write_string("{")
  builder.write_string("\"schemaVersion\":1,")
  builder.write_string("\"kind\":\"moui-sun-shaping-geometry\",")
  builder.write_string("\"backend\":\"")
  builder.write_string(geometry.backend.label())
  builder.write_string("\",")
  builder.write_string("\"textLength\":")
  builder.write_string(text.length().to_string())
  builder.write_string(",")
  builder.write_string("\"totalAdvance\":")
  builder.write_string(shaping_double_json(geometry.total_advance))
  builder.write_string(",")
  builder.write_string("\"metrics\":")
  builder.write_string(shaping_metrics_json(geometry.metrics))
  builder.write_string(",")
  builder.write_string("\"digest\":\"")
  builder.write_string(geometry_digest(geometry))
  builder.write_string("\",")
  builder.write_string("\"spans\":[")
  for index in 0..<geometry.spans.length() {
    if index > 0 {
      builder.write_string(",")
    }
    let span = geometry.spans[index]
    builder.write_string("{\"sourceStart\":")
    builder.write_string(span.source_start.to_string())
    builder.write_string(",\"sourceEnd\":")
    builder.write_string(span.source_end.to_string())
    builder.write_string(",\"visualIndex\":")
    builder.write_string(span.visual_index.to_string())
    builder.write_string(",\"logicalIndex\":")
    builder.write_string(span.logical_index.to_string())
    builder.write_string(",\"direction\":\"")
    builder.write_string(shaping_direction_label(span.direction))
    builder.write_string("\",\"level\":")
    builder.write_string(span.level.to_string())
    builder.write_string(",\"removed\":")
    builder.write_string(if span.removed { "true" } else { "false" })
    builder.write_string(",\"mirrored\":")
    builder.write_string(if span.mirrored { "true" } else { "false" })
    builder.write_string(",\"xStart\":")
    builder.write_string(shaping_double_json(span.x_start))
    builder.write_string(",\"xEnd\":")
    builder.write_string(shaping_double_json(span.x_end))
    builder.write_string(",\"advance\":")
    builder.write_string(shaping_double_json(span.advance))
    builder.write_string(",\"glyphCount\":")
    builder.write_string(span.glyphs.length().to_string())
    builder.write_string(",\"glyphs\":[")
    for glyph_index in 0..<span.glyphs.length() {
      if glyph_index > 0 {
        builder.write_string(",")
      }
      builder.write_string(shaping_placement_json(span.glyphs[glyph_index]))
    }
    builder.write_string("]}")
  }
  builder.write_string("],\"carets\":[")
  for index in 0..<geometry.carets.length() {
    if index > 0 {
      builder.write_string(",")
    }
    let caret = geometry.carets[index]
    builder.write_string("{\"sourceOffset\":")
    builder.write_string(caret.source_offset.to_string())
    builder.write_string(",\"snappedOffset\":")
    builder.write_string(caret.snapped_offset.to_string())
    builder.write_string(",\"x\":")
    builder.write_string(shaping_double_json(caret.x))
    builder.write_string(",\"y\":")
    builder.write_string(shaping_double_json(caret.y))
    builder.write_string(",\"visualIndex\":")
    builder.write_string(caret.visual_index.to_string())
    builder.write_string("}")
  }
  builder.write_string("]}")
  builder.to_string()
}

///|
fn geometry_digest(geometry : ShapingAnchorGeometry) -> String {
  let builder = StringBuilder(capacity=4096)
  builder.write_string("backend=")
  builder.write_string(geometry.backend.label())
  builder.write_string(";totalAdvance=")
  builder.write_string(shaping_double_json(geometry.total_advance))
  builder.write_string(";metrics=")
  builder.write_string(shaping_metrics_json(geometry.metrics))
  for span in geometry.spans {
    builder.write_string(";span=")
    builder.write_string(span.source_start.to_string())
    builder.write_string(",")
    builder.write_string(span.source_end.to_string())
    builder.write_string(",")
    builder.write_string(span.visual_index.to_string())
    builder.write_string(",")
    builder.write_string(span.level.to_string())
    builder.write_string(",")
    builder.write_string(shaping_double_json(span.x_start))
    builder.write_string(",")
    builder.write_string(shaping_double_json(span.x_end))
    builder.write_string(",")
    builder.write_string(span.glyph_indices.length().to_string())
  }
  for caret in geometry.carets {
    builder.write_string(";caret=")
    builder.write_string(caret.source_offset.to_string())
    builder.write_string(",")
    builder.write_string(caret.snapped_offset.to_string())
    builder.write_string(",")
    builder.write_string(shaping_double_json(caret.x))
  }
  sha256_text(builder.to_string())
}

///|
/// Deterministic Markdown summary for shaped cluster/caret geometry.
pub fn shaping_geometry_state_summary(text : String, run : ShapedRun) -> String {
  let geometry = shaping_anchor_geometry(text, run)
  let builder = StringBuilder(capacity=2048)
  builder.write_string("# Shaping geometry summary\n\n")
  builder.write_string("- Backend: `")
  builder.write_string(geometry.backend.label())
  builder.write_string("`\n")
  builder.write_string("- Text UTF-16 units: ")
  builder.write_string(text.length().to_string())
  builder.write_string("\n")
  builder.write_string("- Cluster spans: ")
  builder.write_string(geometry.spans.length().to_string())
  builder.write_string("\n")
  builder.write_string("- Placed glyphs: ")
  builder.write_string(geometry.glyphs.length().to_string())
  builder.write_string("\n")
  builder.write_string("- Carets: ")
  builder.write_string(geometry.carets.length().to_string())
  builder.write_string("\n")
  builder.write_string("- Total advance: ")
  builder.write_string(shaping_double_json(geometry.total_advance))
  builder.write_string("\n")
  builder.write_string("- Digest: `")
  builder.write_string(geometry_digest(geometry))
  builder.write_string("`\n")
  builder.to_string()
}

///|
fn shaping_selection_rect_json(rect : ShapingSelectionRect) -> String {
  let builder = StringBuilder(capacity=160)
  builder.write_string("{\"sourceStart\":")
  builder.write_string(rect.source_start.to_string())
  builder.write_string(",\"sourceEnd\":")
  builder.write_string(rect.source_end.to_string())
  builder.write_string(",\"x\":")
  builder.write_string(shaping_double_json(rect.x))
  builder.write_string(",\"y\":")
  builder.write_string(shaping_double_json(rect.y))
  builder.write_string(",\"width\":")
  builder.write_string(shaping_double_json(rect.width))
  builder.write_string(",\"height\":")
  builder.write_string(shaping_double_json(rect.height))
  builder.write_string("}")
  builder.to_string()
}

///|
/// Deterministic JSON for cluster-snapped selection geometry.
pub fn shaping_selection_json(
  text : String,
  run : ShapedRun,
  start_offset : Int32,
  end_offset : Int32,
) -> String {
  let selection = shaping_selection_geometry(
    text, run, start_offset, end_offset,
  )
  let builder = StringBuilder(capacity=2048)
  builder.write_string("{")
  builder.write_string("\"schemaVersion\":1,")
  builder.write_string("\"kind\":\"moui-sun-shaping-selection\",")
  builder.write_string("\"backend\":\"")
  builder.write_string(run.backend.label())
  builder.write_string("\",\"textLength\":")
  builder.write_string(selection.text_length.to_string())
  builder.write_string(",\"startOffset\":")
  builder.write_string(selection.start_offset.to_string())
  builder.write_string(",\"endOffset\":")
  builder.write_string(selection.end_offset.to_string())
  builder.write_string(",\"rects\":[")
  for index in 0..<selection.rects.length() {
    if index > 0 {
      builder.write_string(",")
    }
    builder.write_string(shaping_selection_rect_json(selection.rects[index]))
  }
  builder.write_string("]}")
  builder.to_string()
}
