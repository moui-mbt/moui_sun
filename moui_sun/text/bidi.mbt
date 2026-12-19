///|
/// One directionally uniform run in source order.
#derive(Eq, Debug)
pub struct BidiRun {
  start_index : Int32
  end_index : Int32
  direction : TextDirection
  visual_index : Int32
}

///|
pub extend BidiRun with Debug::{to_repr}

///|
pub extend BidiRun with Eq::{not_equal, equal}

///|
/// Return the inclusive source start of this run.
pub fn BidiRun::get_start_index(self : BidiRun) -> Int32 {
  self.start_index
}

///|
/// Return the exclusive source end of this run.
pub fn BidiRun::get_end_index(self : BidiRun) -> Int32 {
  self.end_index
}

///|
/// Return the resolved direction of this run.
pub fn BidiRun::get_direction(self : BidiRun) -> TextDirection {
  self.direction
}

///|
/// Return the left-to-right position of this run in visual order.
pub fn BidiRun::get_visual_index(self : BidiRun) -> Int32 {
  self.visual_index
}

///|
/// One grapheme cluster in source order with its resolved direction.
#derive(Eq, Debug)
pub struct BidiCluster {
  source_start : Int32
  source_end : Int32
  logical_index : Int32
  direction : TextDirection
}

///|
pub extend BidiCluster with Debug::{to_repr}

///|
pub extend BidiCluster with Eq::{not_equal, equal}

///|
/// Return the inclusive source start of this cluster.
pub fn BidiCluster::get_source_start(self : BidiCluster) -> Int32 {
  self.source_start
}

///|
/// Return the exclusive source end of this cluster.
pub fn BidiCluster::get_source_end(self : BidiCluster) -> Int32 {
  self.source_end
}

///|
/// Return the source-order cluster index.
pub fn BidiCluster::get_logical_index(self : BidiCluster) -> Int32 {
  self.logical_index
}

///|
/// Return the resolved direction of this cluster.
pub fn BidiCluster::get_direction(self : BidiCluster) -> TextDirection {
  self.direction
}

///|
/// One grapheme cluster in visual left-to-right order.
#derive(Eq, Debug)
pub struct BidiVisualCluster {
  source_start : Int32
  source_end : Int32
  logical_index : Int32
  visual_index : Int32
  run_index : Int32
  direction : TextDirection
}

///|
pub extend BidiVisualCluster with Debug::{to_repr}

///|
pub extend BidiVisualCluster with Eq::{not_equal, equal}

///|
/// Return the inclusive source start of this cluster.
pub fn BidiVisualCluster::get_source_start(self : BidiVisualCluster) -> Int32 {
  self.source_start
}

///|
/// Return the exclusive source end of this cluster.
pub fn BidiVisualCluster::get_source_end(self : BidiVisualCluster) -> Int32 {
  self.source_end
}

///|
/// Return the source-order cluster index.
pub fn BidiVisualCluster::get_logical_index(self : BidiVisualCluster) -> Int32 {
  self.logical_index
}

///|
/// Return the left-to-right visual cluster index.
pub fn BidiVisualCluster::get_visual_index(self : BidiVisualCluster) -> Int32 {
  self.visual_index
}

///|
/// Return the source-order run index containing this cluster.
pub fn BidiVisualCluster::get_run_index(self : BidiVisualCluster) -> Int32 {
  self.run_index
}

///|
/// Return the resolved direction of this cluster.
pub fn BidiVisualCluster::get_direction(
  self : BidiVisualCluster,
) -> TextDirection {
  self.direction
}

///|
/// A deterministic bidirectional run plan for one paragraph line.
///
/// The plan uses the first strong character for the paragraph direction,
/// resolves neutral runs from their surrounding strong directions, and keeps
/// grapheme clusters intact when a run is reversed for display. A plan also
/// carries source-order and visual-order cluster mappings so the renderer can
/// draw and place carets from the same ordering. Paired ASCII brackets are
/// mirrored in RTL visual order; full UBA embedding levels remain a documented
/// gap.
#derive(Eq, Debug)
pub struct BidiPlan {
  base_direction : TextDirection
  runs : Array[BidiRun]
  visual_runs : Array[BidiRun]
  logical_clusters : Array[BidiCluster]
  visual_clusters : Array[BidiVisualCluster]
}

///|
pub extend BidiPlan with Debug::{to_repr}

///|
pub extend BidiPlan with Eq::{not_equal, equal}

///|
/// Return the paragraph base direction.
pub fn BidiPlan::get_base_direction(self : BidiPlan) -> TextDirection {
  self.base_direction
}

///|
/// Return runs in source order.
pub fn BidiPlan::get_runs(self : BidiPlan) -> Array[BidiRun] {
  copy_bidi_runs(self.runs)
}

///|
/// Return runs in visual left-to-right order.
pub fn BidiPlan::get_visual_runs(self : BidiPlan) -> Array[BidiRun] {
  copy_bidi_runs(self.visual_runs)
}

///|
/// Return grapheme clusters in source order.
pub fn BidiPlan::get_logical_clusters(self : BidiPlan) -> Array[BidiCluster] {
  copy_bidi_clusters(self.logical_clusters)
}

///|
/// Return grapheme clusters in visual left-to-right order.
pub fn BidiPlan::get_visual_clusters(
  self : BidiPlan,
) -> Array[BidiVisualCluster] {
  copy_bidi_visual_clusters(self.visual_clusters)
}

///|
/// Return the visual cluster index containing a source position, or -1.
pub fn BidiPlan::visual_index_for_source(
  self : BidiPlan,
  source_index : Int32,
) -> Int32 {
  for cluster in self.visual_clusters {
    if source_index >= cluster.source_start && source_index < cluster.source_end {
      return cluster.visual_index
    }
  }
  -1
}

///|
/// Return the visual cluster at a visual index.
pub fn BidiPlan::source_range_for_visual_index(
  self : BidiPlan,
  visual_index : Int32,
) -> BidiVisualCluster? {
  guard visual_index >= 0 && visual_index < self.visual_clusters.length() else {
    return None
  }
  Some(self.visual_clusters[visual_index])
}

///|
/// Return the number of directionally uniform runs.
pub fn BidiPlan::run_count(self : BidiPlan) -> Int32 {
  self.runs.length()
}

///|
/// Return whether visual run order differs from source run order.
pub fn BidiPlan::visual_order_differs(self : BidiPlan) -> Bool {
  guard self.runs.length() == self.visual_runs.length() else { return true }
  for index in 0..<self.runs.length() {
    if self.runs[index].start_index != self.visual_runs[index].start_index {
      return true
    }
  }
  false
}

///|
/// Return the display text for a plan. RTL runs are reversed by grapheme
/// cluster, never by code unit, so clusters stay atomic. Paired ASCII
/// brackets are mirrored when their cluster is RTL; source indices are never
/// changed by this display-only transform.
pub fn bidi_visual_text(text : String, plan : BidiPlan) -> String {
  let builder = StringBuilder(capacity=text.length())
  for cluster in plan.visual_clusters {
    let cluster_text = bidi_source_text(
      text,
      cluster.source_start,
      cluster.source_end,
    )
    if cluster.direction is RightToLeft {
      for ch in cluster_text {
        builder.write_char(bidi_mirror_bracket(ch.to_int()).unsafe_to_char())
      }
    } else {
      builder.write_string(cluster_text)
    }
  }
  builder.to_string()
}

///|
/// Plan directional runs for one paragraph line.
pub fn plan_bidi_runs(text : String) -> BidiPlan {
  let clusters = segment_graphemes(text)
  let strong = []
  for cluster in clusters {
    strong.push(bidi_cluster_strong_direction(cluster, text))
  }
  let base = bidi_base_direction(strong)
  let resolved = bidi_resolve_cluster_directions(strong, base)
  let logical_clusters : Array[BidiCluster] = []
  for index in 0..<clusters.length() {
    logical_clusters.push({
      source_start: clusters[index].start_index,
      source_end: clusters[index].end_index,
      logical_index: index,
      direction: resolved[index],
    })
  }
  let (runs, cluster_run_indices) = bidi_runs_from_clusters(logical_clusters)
  let visual_runs = bidi_visual_run_order(runs, base)
  let visual_clusters = bidi_visual_clusters(
    logical_clusters, runs, visual_runs, cluster_run_indices, base,
  )
  {
    base_direction: base,
    runs,
    visual_runs,
    logical_clusters,
    visual_clusters,
  }
}

///|
fn bidi_base_direction(directions : Array[TextDirection?]) -> TextDirection {
  for direction in directions {
    match direction {
      Some(LeftToRight) => return LeftToRight
      Some(RightToLeft) => return RightToLeft
      None => ()
    }
  }
  LeftToRight
}

///|
fn bidi_cluster_strong_direction(
  cluster : GraphemeCluster,
  text : String,
) -> TextDirection? {
  let mut cursor = cluster.start_index
  while cursor < cluster.end_index {
    match text.get_char(cursor) {
      Some(ch) => {
        match bidi_char_strong_direction(ch) {
          Some(direction) => return Some(direction)
          None => ()
        }
        cursor = next_text_char_index(text, cursor)
      }
      None => cursor = cursor + 1
    }
  }
  None
}

///|
fn bidi_char_strong_direction(ch : Char) -> TextDirection? {
  let cp = ch.to_int()
  if bidi_is_rtl_codepoint(cp) {
    return Some(RightToLeft)
  }
  if bidi_is_ltr_codepoint(cp) {
    return Some(LeftToRight)
  }
  None
}

///|
fn bidi_is_rtl_codepoint(cp : Int32) -> Bool {
  (cp >= 0x0590 && cp <= 0x05FF) ||
  (cp >= 0x0600 && cp <= 0x06FF) ||
  (cp >= 0x0700 && cp <= 0x074F) ||
  (cp >= 0x0750 && cp <= 0x077F) ||
  (cp >= 0x0780 && cp <= 0x07BF) ||
  (cp >= 0x07C0 && cp <= 0x07FF) ||
  (cp >= 0x0800 && cp <= 0x08FF) ||
  (cp >= 0xFB1D && cp <= 0xFDFF) ||
  (cp >= 0xFE70 && cp <= 0xFEFF) ||
  (cp >= 0x10800 && cp <= 0x10FFF) ||
  (cp >= 0x1E800 && cp <= 0x1EFFF)
}

///|
fn bidi_is_ltr_codepoint(cp : Int32) -> Bool {
  (cp >= 0x0041 && cp <= 0x005A) ||
  (cp >= 0x0061 && cp <= 0x007A) ||
  (cp >= 0x0030 && cp <= 0x0039) ||
  (cp >= 0x00C0 && cp <= 0x02AF) ||
  (cp >= 0x0370 && cp <= 0x058F) ||
  (cp >= 0x0900 && cp <= 0x1FFF) ||
  (cp >= 0x2C00 && cp <= 0xD7FF) ||
  (cp >= 0xF900 && cp <= 0xFB1C) ||
  (cp >= 0xFF00 && cp <= 0xFFEF) ||
  (cp >= 0x10000 && cp <= 0x107FF) ||
  (cp >= 0x1F000 && cp <= 0x1F1FF) ||
  (cp >= 0x20000 && cp <= 0x3FFFF)
}

///|
fn bidi_resolve_cluster_directions(
  strong : Array[TextDirection?],
  base : TextDirection,
) -> Array[TextDirection] {
  let resolved = []
  let mut previous : TextDirection? = None
  let mut index = 0
  while index < strong.length() {
    match strong[index] {
      Some(direction) => {
        resolved.push(direction)
        previous = Some(direction)
        index = index + 1
      }
      None => {
        let mut next : TextDirection? = None
        let mut probe = index + 1
        while probe < strong.length() {
          match strong[probe] {
            Some(direction) => {
              next = Some(direction)
              probe = strong.length()
            }
            None => probe = probe + 1
          }
        }
        let direction = match (previous, next) {
          (Some(previous_direction), Some(next_direction)) =>
            if previous_direction == next_direction {
              previous_direction
            } else {
              base
            }
          (Some(previous_direction), None) => previous_direction
          (None, Some(next_direction)) => next_direction
          (None, None) => base
        }
        resolved.push(direction)
        index = index + 1
      }
    }
  }
  resolved
}

///|
fn bidi_runs_from_clusters(
  clusters : Array[BidiCluster],
) -> (Array[BidiRun], Array[Int32]) {
  let runs = []
  let cluster_run_indices = []
  guard clusters.length() > 0 else { return (runs, cluster_run_indices) }
  let mut start = clusters[0].source_start
  let mut direction = clusters[0].direction
  cluster_run_indices.push(0)
  let mut index = 1
  while index < clusters.length() {
    if clusters[index].direction != direction {
      runs.push({
        start_index: start,
        end_index: clusters[index].source_start,
        direction,
        visual_index: 0,
      })
      start = clusters[index].source_start
      direction = clusters[index].direction
    }
    cluster_run_indices.push(runs.length())
    index = index + 1
  }
  runs.push({
    start_index: start,
    end_index: clusters[clusters.length() - 1].source_end,
    direction,
    visual_index: 0,
  })
  (runs, cluster_run_indices)
}

///|
fn bidi_visual_run_order(
  runs : Array[BidiRun],
  base : TextDirection,
) -> Array[BidiRun] {
  let visual = []
  if base is RightToLeft {
    let mut index = runs.length() - 1
    while index >= 0 {
      let run = runs[index]
      visual.push({
        start_index: run.start_index,
        end_index: run.end_index,
        direction: run.direction,
        visual_index: visual.length(),
      })
      index = index - 1
    }
  } else {
    for run in runs {
      visual.push({
        start_index: run.start_index,
        end_index: run.end_index,
        direction: run.direction,
        visual_index: visual.length(),
      })
    }
  }
  visual
}

///|
fn bidi_visual_clusters(
  logical_clusters : Array[BidiCluster],
  runs : Array[BidiRun],
  visual_runs : Array[BidiRun],
  cluster_run_indices : Array[Int32],
  base : TextDirection,
) -> Array[BidiVisualCluster] {
  let visual : Array[BidiVisualCluster] = []
  for visual_run in visual_runs {
    let run_index = bidi_run_source_index(runs, visual_run)
    let run_clusters = []
    for cluster in logical_clusters {
      if cluster.logical_index >= 0 &&
        cluster_run_indices[cluster.logical_index] == run_index {
        run_clusters.push(cluster)
      }
    }
    if visual_run.direction is RightToLeft {
      let mut index = run_clusters.length() - 1
      while index >= 0 {
        let cluster = run_clusters[index]
        visual.push({
          source_start: cluster.source_start,
          source_end: cluster.source_end,
          logical_index: cluster.logical_index,
          visual_index: visual.length(),
          run_index,
          direction: cluster.direction,
        })
        index = index - 1
      }
    } else {
      for cluster in run_clusters {
        visual.push({
          source_start: cluster.source_start,
          source_end: cluster.source_end,
          logical_index: cluster.logical_index,
          visual_index: visual.length(),
          run_index,
          direction: cluster.direction,
        })
      }
    }
  }
  // A non-ASCII base direction is already represented by the run order. This
  // branch documents the intended invariant for future UBA levels: visual
  // clusters always follow visual run order, never source order.
  ignore(base)
  visual
}

///|
fn bidi_run_source_index(runs : Array[BidiRun], visual_run : BidiRun) -> Int32 {
  for index in 0..<runs.length() {
    if runs[index].start_index == visual_run.start_index &&
      runs[index].end_index == visual_run.end_index {
      return index
    }
  }
  -1
}

///|
fn copy_bidi_runs(runs : Array[BidiRun]) -> Array[BidiRun] {
  let copied = []
  for run in runs {
    copied.push(run)
  }
  copied
}

///|
fn copy_bidi_clusters(clusters : Array[BidiCluster]) -> Array[BidiCluster] {
  let copied = []
  for cluster in clusters {
    copied.push(cluster)
  }
  copied
}

///|
fn copy_bidi_visual_clusters(
  clusters : Array[BidiVisualCluster],
) -> Array[BidiVisualCluster] {
  let copied = []
  for cluster in clusters {
    copied.push(cluster)
  }
  copied
}

///|
fn bidi_source_text(text : String, start : Int32, end : Int32) -> String {
  let builder = StringBuilder(capacity=(end - start).max(0))
  let mut cursor = start.max(0)
  let stop = end.min(text.length())
  while cursor < stop {
    match text.get_char(cursor) {
      Some(ch) => {
        builder.write_char(ch)
        cursor = next_text_char_index(text, cursor)
      }
      None => cursor = cursor + 1
    }
  }
  builder.to_string()
}

///|
fn bidi_mirror_bracket(codepoint : Int32) -> Int32 {
  match codepoint {
    0x0028 => 0x0029
    0x0029 => 0x0028
    0x005B => 0x005D
    0x005D => 0x005B
    0x007B => 0x007D
    0x007D => 0x007B
    0x003C => 0x003E
    0x003E => 0x003C
    _ => codepoint
  }
}
