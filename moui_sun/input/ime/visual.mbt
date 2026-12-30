///|
/// Display and visual-order mapping for the current logical caret and
/// selection. Source offsets remain UTF-16 code-unit indices; visual indices
/// follow the shared `@text.BidiPlan` visual cluster order.
#derive(Eq, Debug)
pub(all) struct ImeVisualMapping {
  visual_text : String
  caret_visual_index : Int32
  selection_visual_start : Int32
  selection_visual_end : Int32
  base_direction : @text.TextDirection
  visual_order_differs : Bool
}

///|
fn ime_visual_caret_index(
  text : String,
  plan : @text.BidiPlan,
  offset : Int32,
) -> Int32 {
  let clusters = plan.get_logical_clusters()
  guard clusters.length() > 0 else { return 0 }
  let snapped = @text.nearest_grapheme_index(text, offset)
  if snapped >= text.length() {
    let last = clusters[clusters.length() - 1]
    return plan.visual_index_for_source(last.get_source_start())
  }
  if snapped <= 0 {
    return plan.visual_index_for_source(clusters[0].get_source_start())
  }
  for cluster in clusters {
    if snapped >= cluster.get_source_start() &&
      snapped < cluster.get_source_end() {
      return plan.visual_index_for_source(cluster.get_source_start())
    }
  }
  let last = clusters[clusters.length() - 1]
  plan.visual_index_for_source(last.get_source_start())
}

///|
fn ime_visual_selection_indices(
  text : String,
  plan : @text.BidiPlan,
  selection : @geometry.TextRange,
) -> (Int32, Int32) {
  let normalized = selection.normalized()
  if normalized.is_collapsed() {
    let caret = ime_visual_caret_index(text, plan, normalized.start)
    return (caret, caret)
  }
  let mut visual_start = -1
  let mut visual_end = -1
  for cluster in plan.get_visual_clusters() {
    if cluster.get_removed() {
      continue
    }
    if cluster.get_source_end() > normalized.start &&
      cluster.get_source_start() < normalized.end {
      let index = cluster.get_visual_index()
      if visual_start < 0 || index < visual_start {
        visual_start = index
      }
      if visual_end < 0 || index > visual_end {
        visual_end = index
      }
    }
  }
  if visual_start < 0 {
    let caret = ime_visual_caret_index(text, plan, normalized.start)
    return (caret, caret)
  }
  (visual_start, visual_end)
}

///|
/// Compute visual text and visual-order mappings from the existing shared
/// grapheme segmentation and UAX #9 plan.
pub fn ime_visual_mapping(
  text : String,
  caret_offset : Int32,
  selection : @geometry.TextRange,
) -> ImeVisualMapping {
  let plan = @text.plan_bidi_runs(text)
  let (selection_visual_start, selection_visual_end) = ime_visual_selection_indices(
    text, plan, selection,
  )
  {
    visual_text: @text.bidi_visual_text(text, plan),
    caret_visual_index: ime_visual_caret_index(text, plan, caret_offset),
    selection_visual_start,
    selection_visual_end,
    base_direction: plan.get_base_direction(),
    visual_order_differs: plan.visual_order_differs(),
  }
}
