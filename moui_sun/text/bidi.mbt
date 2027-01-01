///|
/// One directionally uniform run in source order. The run keeps the legacy
/// text v2 direction segmentation; exact per-character embedding levels are
/// available through `get_level_for_source`.
#derive(Eq, Debug)
pub struct BidiRun {
  start_index : Int32
  end_index : Int32
  direction : TextDirection
  visual_index : Int32
  level : Int32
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
/// Return the resolved Unicode bidirectional embedding level of this run.
pub fn BidiRun::get_level(self : BidiRun) -> Int32 {
  self.level
}

///|
/// One grapheme cluster in source order with its resolved direction and level.
#derive(Eq, Debug)
pub struct BidiCluster {
  source_start : Int32
  source_end : Int32
  logical_index : Int32
  direction : TextDirection
  level : Int32
  removed : Bool
  mirrored : Bool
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
/// Return the resolved embedding level of this cluster.
pub fn BidiCluster::get_level(self : BidiCluster) -> Int32 {
  self.level
}

///|
/// Return whether this cluster contains only directional controls removed
/// from visual display by UAX #9.
pub fn BidiCluster::get_removed(self : BidiCluster) -> Bool {
  self.removed
}

///|
/// Return whether this cluster requires glyph mirroring in visual text.
pub fn BidiCluster::get_mirrored(self : BidiCluster) -> Bool {
  self.mirrored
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
  level : Int32
  removed : Bool
  mirrored : Bool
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
/// Return the resolved embedding level of this cluster.
pub fn BidiVisualCluster::get_level(self : BidiVisualCluster) -> Int32 {
  self.level
}

///|
/// Return whether this cluster is removed from visual display.
pub fn BidiVisualCluster::get_removed(self : BidiVisualCluster) -> Bool {
  self.removed
}

///|
/// Return whether this cluster requires glyph mirroring in visual text.
pub fn BidiVisualCluster::get_mirrored(self : BidiVisualCluster) -> Bool {
  self.mirrored
}

///|
/// A deterministic Unicode bidirectional plan for one paragraph line.
///
/// The plan implements a bounded UAX #9 subset: explicit embedding, override,
/// and isolate levels (X1-X8), isolating run sequences (BD13), weak/numeric
/// rules W1-W7, paired-bracket/neutral rules N0-N2 using the canonical Unicode
/// BidiBrackets table with the two Unicode 16 canonical bracket equivalences
/// (U+2329/U+3008 and U+232A/U+3009) and the BD16 63-element bracket stack
/// limit with fail-closed empty pairing on overflow, Unicode 16 BN ranges,
/// corrected LRM/RLM/ALM classes, implicit levels I1-I2, line resets L1, level
/// reordering L2, and full BidiMirroring glyph mapping L4. Grapheme clusters
/// stay atomic during reordering. Bounded gaps: non-BN class assignment uses
/// script ranges rather than the full UCD table and multi-paragraph base
/// direction stays at the first paragraph.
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
/// Return the resolved embedding level containing a source index or the
/// paragraph level when the source index is outside the text.
pub fn BidiPlan::get_level_for_source(
  self : BidiPlan,
  source_index : Int32,
) -> Int32 {
  for cluster in self.logical_clusters {
    if source_index >= cluster.source_start && source_index < cluster.source_end {
      return cluster.level
    }
  }
  if self.base_direction is RightToLeft {
    return 1
  }
  0
}

///|
/// Return the resolved direction containing a source index.
pub fn BidiPlan::get_resolved_direction_for_source(
  self : BidiPlan,
  source_index : Int32,
) -> TextDirection {
  for cluster in self.logical_clusters {
    if source_index >= cluster.source_start && source_index < cluster.source_end {
      return cluster.direction
    }
  }
  self.base_direction
}

///|
/// Return whether a source index needs glyph mirroring in visual order.
pub fn BidiPlan::get_mirrored_for_source(
  self : BidiPlan,
  source_index : Int32,
) -> Bool {
  for cluster in self.logical_clusters {
    if source_index >= cluster.source_start && source_index < cluster.source_end {
      return cluster.mirrored
    }
  }
  false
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
/// Return a copy of the canonical paired-bracket table used by N0.
pub fn bidi_bracket_entries() -> Array[(Int32, Int32, Int32)] {
  let entries = []
  for entry in bidi_bracket_table {
    entries.push(entry)
  }
  entries
}

///|
/// Return a copy of the canonical glyph mirroring table used by L4.
pub fn bidi_mirror_entries() -> Array[(Int32, Int32)] {
  let entries = []
  for entry in bidi_mirror_table {
    entries.push(entry)
  }
  entries
}

///|
/// Return the mirrored Unicode glyph for a codepoint, or the codepoint itself.
pub fn bidi_mirror_codepoint(codepoint : Int32) -> Int32 {
  bidi_mirror_lookup(codepoint)
}

///|
/// Return the number of directionally uniform legacy runs.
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
/// Return display text ordered by resolved UAX #9 levels. Removed directional
/// controls are skipped, clusters stay atomic, and L4 mirroring is applied to
/// odd-level characters with canonical Unicode mirror mappings.
pub fn bidi_visual_text(text : String, plan : BidiPlan) -> String {
  let builder = StringBuilder(capacity=text.length())
  for cluster in plan.visual_clusters {
    if cluster.removed {
      continue
    }
    let cluster_text = bidi_source_text(
      text,
      cluster.source_start,
      cluster.source_end,
    )
    if cluster.level % 2 == 1 {
      for ch in cluster_text {
        builder.write_char(bidi_mirror_lookup(ch.to_int()).unsafe_to_char())
      }
    } else {
      builder.write_string(cluster_text)
    }
  }
  builder.to_string()
}

///|
/// Plan directional runs, embedding levels, and visual order for one paragraph.
pub fn plan_bidi_runs(text : String) -> BidiPlan {
  let scalars = bidi_collect_scalars(text)
  let base = bidi_paragraph_direction(scalars)
  bidi_resolve_explicit_levels(scalars, base)
  bidi_resolve_implicit_levels(scalars, base)
  bidi_reset_line_levels(scalars, base)
  let clusters = segment_graphemes(text)
  let logical_clusters : Array[BidiCluster] = []
  for index in 0..<clusters.length() {
    let cluster = clusters[index]
    let mut cluster_level : Int32 = if base is RightToLeft { 1 } else { 0 }
    let mut have_point = false
    let mut have_displayed = false
    let mut all_removed = true
    let mut mirrored = false
    for point in 0..<scalars.codepoints.length() {
      let position = scalars.positions[point]
      if position < cluster.start_index || position >= cluster.end_index {
        continue
      }
      if !have_point {
        cluster_level = scalars.levels[point]
        have_point = true
      }
      if scalars.removed[point] {
        continue
      }
      all_removed = false
      if !have_displayed {
        cluster_level = scalars.levels[point]
        have_displayed = true
      }
      if scalars.levels[point] % 2 == 1 &&
        bidi_mirror_lookup(scalars.codepoints[point]) !=
        scalars.codepoints[point] {
        mirrored = true
      }
    }
    let removed = have_point && all_removed
    let direction = if cluster_level % 2 == 1 {
      RightToLeft
    } else {
      LeftToRight
    }
    logical_clusters.push({
      source_start: cluster.start_index,
      source_end: cluster.end_index,
      logical_index: index,
      direction,
      level: cluster_level,
      removed,
      mirrored,
    })
  }
  let (runs, cluster_run_indices) = bidi_runs_from_clusters(logical_clusters)
  let order = bidi_reorder_clusters_by_level(logical_clusters, base)
  let visual_clusters : Array[BidiVisualCluster] = []
  for visual_index in 0..<order.length() {
    let logical_index = order[visual_index]
    let cluster = logical_clusters[logical_index]
    visual_clusters.push({
      source_start: cluster.source_start,
      source_end: cluster.source_end,
      logical_index,
      visual_index,
      run_index: cluster_run_indices[logical_index],
      direction: cluster.direction,
      level: cluster.level,
      removed: cluster.removed,
      mirrored: cluster.mirrored,
    })
  }
  let visual_runs = bidi_visual_runs_from_order(
    visual_clusters, runs, cluster_run_indices,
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
priv enum BidiType {
  L
  R
  AL
  EN
  AN
  ES
  ET
  CS
  B
  S
  WS
  ON
  NSM
  BN
  LRE
  RLE
  LRO
  RLO
  PDF
  LRI
  RLI
  FSI
  PDI
}

///|
priv struct BidiScalarData {
  codepoints : Array[Int32]
  positions : Array[Int32]
  classes : Array[BidiType]
  originals : Array[BidiType]
  levels : Array[Int32]
  removed : Array[Bool]
  matching_pdi : Array[Int32]
  matching_open : Array[Int32]
}

///|
priv struct BidiLevelRun {
  start_position : Int32
  end_position : Int32
}

///|
priv struct BidiBracketPair {
  open_position : Int32
  close_position : Int32
}

///|
fn bidi_next_cursor(text : String, cursor : Int32) -> Int32 {
  let mut next = cursor + 1
  while next < text.length() {
    match text.get_char(next) {
      Some(_) => return next
      None => next = next + 1
    }
  }
  text.length()
}

///|
fn bidi_collect_scalars(text : String) -> BidiScalarData {
  let codepoints = []
  let positions = []
  let mut cursor = 0
  while cursor < text.length() {
    match text.get_char(cursor) {
      Some(ch) => {
        codepoints.push(ch.to_int())
        positions.push(cursor)
        cursor = bidi_next_cursor(text, cursor)
      }
      None => cursor = cursor + 1
    }
  }
  let count = codepoints.length()
  let classes = Array::make(count, ON)
  let originals = Array::make(count, ON)
  let levels = Array::make(count, 0)
  let removed = Array::make(count, false)
  let matching_pdi = Array::make(count, -1)
  let matching_open = Array::make(count, -1)
  for index in 0..<count {
    let kind = bidi_class_for_codepoint(codepoints[index])
    classes[index] = kind
    originals[index] = kind
  }
  let isolate_stack : Array[Int32] = []
  for index in 0..<count {
    match originals[index] {
      LRI => isolate_stack.push(index)
      RLI => isolate_stack.push(index)
      FSI => isolate_stack.push(index)
      PDI =>
        match isolate_stack.pop() {
          Some(opener) => {
            matching_pdi[opener] = index
            matching_open[index] = opener
          }
          None => ()
        }
      B =>
        while isolate_stack.length() > 0 {
          ignore(isolate_stack.pop())
        }
      _ => ()
    }
  }
  {
    codepoints,
    positions,
    classes,
    originals,
    levels,
    removed,
    matching_pdi,
    matching_open,
  }
}

///|
fn bidi_paragraph_direction(scalars : BidiScalarData) -> TextDirection {
  let count = scalars.codepoints.length()
  let mut index = 0
  while index < count {
    match scalars.originals[index] {
      LRI =>
        if scalars.matching_pdi[index] >= 0 {
          index = scalars.matching_pdi[index] + 1
        } else {
          break
        }
      RLI =>
        if scalars.matching_pdi[index] >= 0 {
          index = scalars.matching_pdi[index] + 1
        } else {
          break
        }
      FSI =>
        if scalars.matching_pdi[index] >= 0 {
          index = scalars.matching_pdi[index] + 1
        } else {
          break
        }
      L => return LeftToRight
      R => return RightToLeft
      AL => return RightToLeft
      B => return LeftToRight
      _ => index = index + 1
    }
  }
  LeftToRight
}

///|
fn bidi_fsi_uses_rtl(scalars : BidiScalarData, fsi_index : Int32) -> Bool {
  let count = scalars.codepoints.length()
  let end = if scalars.matching_pdi[fsi_index] >= 0 {
    scalars.matching_pdi[fsi_index]
  } else {
    count
  }
  let mut index = fsi_index + 1
  while index < end {
    match scalars.originals[index] {
      LRI =>
        if scalars.matching_pdi[index] >= 0 {
          index = scalars.matching_pdi[index] + 1
        } else {
          break
        }
      RLI =>
        if scalars.matching_pdi[index] >= 0 {
          index = scalars.matching_pdi[index] + 1
        } else {
          break
        }
      FSI =>
        if scalars.matching_pdi[index] >= 0 {
          index = scalars.matching_pdi[index] + 1
        } else {
          break
        }
      L => return false
      R => return true
      AL => return true
      _ => index = index + 1
    }
  }
  false
}

///|
fn bidi_apply_override(
  scalars : BidiScalarData,
  index : Int32,
  override_status : Int32,
) -> Unit {
  if override_status == 1 {
    scalars.classes[index] = L
  } else if override_status == 2 {
    scalars.classes[index] = R
  }
}

///|
fn bidi_resolve_explicit_levels(
  scalars : BidiScalarData,
  base : TextDirection,
) -> Unit {
  let base_level = if base is RightToLeft { 1 } else { 0 }
  let stack_levels : Array[Int32] = [base_level]
  let stack_overrides : Array[Int32] = [0]
  let stack_isolates : Array[Bool] = [false]
  let mut overflow_embedding = 0
  let mut overflow_isolate = 0
  let mut valid_isolate = 0
  for index in 0..<scalars.codepoints.length() {
    match scalars.originals[index] {
      LRE => {
        let top = stack_levels[stack_levels.length() - 1]
        scalars.levels[index] = top
        scalars.removed[index] = true
        let mut new_level = top + 1
        if new_level % 2 == 1 {
          new_level = new_level + 1
        }
        if new_level <= 125 && overflow_isolate == 0 && overflow_embedding == 0 {
          stack_levels.push(new_level)
          stack_overrides.push(0)
          stack_isolates.push(false)
        } else if overflow_isolate == 0 {
          overflow_embedding = overflow_embedding + 1
        }
      }
      RLE => {
        let top = stack_levels[stack_levels.length() - 1]
        scalars.levels[index] = top
        scalars.removed[index] = true
        let mut new_level = top + 1
        if new_level % 2 == 0 {
          new_level = new_level + 1
        }
        if new_level <= 125 && overflow_isolate == 0 && overflow_embedding == 0 {
          stack_levels.push(new_level)
          stack_overrides.push(0)
          stack_isolates.push(false)
        } else if overflow_isolate == 0 {
          overflow_embedding = overflow_embedding + 1
        }
      }
      LRO => {
        let top = stack_levels[stack_levels.length() - 1]
        scalars.levels[index] = top
        scalars.removed[index] = true
        let mut new_level = top + 1
        if new_level % 2 == 1 {
          new_level = new_level + 1
        }
        if new_level <= 125 && overflow_isolate == 0 && overflow_embedding == 0 {
          stack_levels.push(new_level)
          stack_overrides.push(1)
          stack_isolates.push(false)
        } else if overflow_isolate == 0 {
          overflow_embedding = overflow_embedding + 1
        }
      }
      RLO => {
        let top = stack_levels[stack_levels.length() - 1]
        scalars.levels[index] = top
        scalars.removed[index] = true
        let mut new_level = top + 1
        if new_level % 2 == 0 {
          new_level = new_level + 1
        }
        if new_level <= 125 && overflow_isolate == 0 && overflow_embedding == 0 {
          stack_levels.push(new_level)
          stack_overrides.push(2)
          stack_isolates.push(false)
        } else if overflow_isolate == 0 {
          overflow_embedding = overflow_embedding + 1
        }
      }
      PDF => {
        if overflow_isolate == 0 {
          if overflow_embedding > 0 {
            overflow_embedding = overflow_embedding - 1
          } else if stack_isolates[stack_isolates.length() - 1] == false &&
            stack_levels.length() >= 2 {
            ignore(stack_levels.pop())
            ignore(stack_overrides.pop())
            ignore(stack_isolates.pop())
          }
        }
        scalars.levels[index] = stack_levels[stack_levels.length() - 1]
        scalars.removed[index] = true
      }
      LRI => {
        let top = stack_levels[stack_levels.length() - 1]
        scalars.levels[index] = top
        scalars.removed[index] = true
        bidi_apply_override(
          scalars,
          index,
          stack_overrides[stack_overrides.length() - 1],
        )
        let mut new_level = top + 1
        if new_level % 2 == 1 {
          new_level = new_level + 1
        }
        if new_level <= 125 && overflow_isolate == 0 && overflow_embedding == 0 {
          valid_isolate = valid_isolate + 1
          stack_levels.push(new_level)
          stack_overrides.push(0)
          stack_isolates.push(true)
        } else {
          overflow_isolate = overflow_isolate + 1
        }
      }
      RLI => {
        let top = stack_levels[stack_levels.length() - 1]
        scalars.levels[index] = top
        scalars.removed[index] = true
        bidi_apply_override(
          scalars,
          index,
          stack_overrides[stack_overrides.length() - 1],
        )
        let mut new_level = top + 1
        if new_level % 2 == 0 {
          new_level = new_level + 1
        }
        if new_level <= 125 && overflow_isolate == 0 && overflow_embedding == 0 {
          valid_isolate = valid_isolate + 1
          stack_levels.push(new_level)
          stack_overrides.push(0)
          stack_isolates.push(true)
        } else {
          overflow_isolate = overflow_isolate + 1
        }
      }
      FSI => {
        let top = stack_levels[stack_levels.length() - 1]
        scalars.levels[index] = top
        scalars.removed[index] = true
        bidi_apply_override(
          scalars,
          index,
          stack_overrides[stack_overrides.length() - 1],
        )
        let rtl = bidi_fsi_uses_rtl(scalars, index)
        let mut new_level = top + 1
        if rtl {
          if new_level % 2 == 0 {
            new_level = new_level + 1
          }
        } else if new_level % 2 == 1 {
          new_level = new_level + 1
        }
        if new_level <= 125 && overflow_isolate == 0 && overflow_embedding == 0 {
          valid_isolate = valid_isolate + 1
          stack_levels.push(new_level)
          stack_overrides.push(0)
          stack_isolates.push(true)
        } else {
          overflow_isolate = overflow_isolate + 1
        }
      }
      PDI => {
        if overflow_isolate > 0 {
          overflow_isolate = overflow_isolate - 1
        } else if valid_isolate > 0 {
          overflow_embedding = 0
          while stack_isolates[stack_isolates.length() - 1] == false {
            ignore(stack_levels.pop())
            ignore(stack_overrides.pop())
            ignore(stack_isolates.pop())
          }
          ignore(stack_levels.pop())
          ignore(stack_overrides.pop())
          ignore(stack_isolates.pop())
          valid_isolate = valid_isolate - 1
        }
        scalars.levels[index] = stack_levels[stack_levels.length() - 1]
        scalars.removed[index] = true
        bidi_apply_override(
          scalars,
          index,
          stack_overrides[stack_overrides.length() - 1],
        )
      }
      B => {
        scalars.levels[index] = base_level
        while stack_levels.length() > 1 {
          ignore(stack_levels.pop())
          ignore(stack_overrides.pop())
          ignore(stack_isolates.pop())
        }
        overflow_embedding = 0
        overflow_isolate = 0
        valid_isolate = 0
      }
      BN => {
        scalars.levels[index] = stack_levels[stack_levels.length() - 1]
        scalars.removed[index] = true
      }
      _ => {
        scalars.levels[index] = stack_levels[stack_levels.length() - 1]
        bidi_apply_override(
          scalars,
          index,
          stack_overrides[stack_overrides.length() - 1],
        )
      }
    }
  }
}

///|
fn bidi_resolve_implicit_levels(
  scalars : BidiScalarData,
  base : TextDirection,
) -> Unit {
  let base_level = if base is RightToLeft { 1 } else { 0 }
  let effective = []
  for index in 0..<scalars.codepoints.length() {
    if !scalars.removed[index] {
      effective.push(index)
    }
  }
  guard effective.length() > 0 else { return }
  let effective_position = Array::make(scalars.codepoints.length(), -1)
  for position in 0..<effective.length() {
    effective_position[effective[position]] = position
  }
  let level_runs : Array[BidiLevelRun] = []
  let run_of_position = Array::make(effective.length(), 0)
  let mut run_start = 0
  let mut run_level = scalars.levels[effective[0]]
  let mut position = 1
  while position <= effective.length() {
    let same = position < effective.length() &&
      scalars.levels[effective[position]] == run_level
    if !same {
      level_runs.push({ start_position: run_start, end_position: position, })
      for fill in run_start..<position {
        run_of_position[fill] = level_runs.length() - 1
      }
      if position < effective.length() {
        run_start = position
        run_level = scalars.levels[effective[position]]
      }
    }
    position = position + 1
  }
  let run_visited = Array::make(level_runs.length(), false)
  let sequences : Array[Array[Int32]] = []
  for run_index in 0..<level_runs.length() {
    if run_visited[run_index] {
      continue
    }
    let run = level_runs[run_index]
    let first_point = effective[run.start_position]
    if bidi_is_pdi(scalars, first_point) &&
      scalars.matching_open[first_point] >= 0 {
      continue
    }
    let run_indices = [run_index]
    run_visited[run_index] = true
    let mut current = run
    let extending = true
    while extending {
      let last_point = effective[current.end_position - 1]
      if !bidi_is_isolate_initiator(scalars, last_point) ||
        scalars.matching_pdi[last_point] < 0 {
        break
      }
      let pdi_point = scalars.matching_pdi[last_point]
      let pdi_eff_pos = effective_position[pdi_point]
      if pdi_eff_pos < 0 {
        break
      }
      let next_run_index = run_of_position[pdi_eff_pos]
      if run_visited[next_run_index] {
        break
      }
      run_visited[next_run_index] = true
      run_indices.push(next_run_index)
      current = level_runs[next_run_index]
    }
    sequences.push(run_indices)
  }
  for run_indices in sequences {
    let sequence_points : Array[Int32] = []
    for run_index in run_indices {
      let run = level_runs[run_index]
      for pos in run.start_position..<run.end_position {
        sequence_points.push(effective[pos])
      }
    }
    if sequence_points.length() == 0 {
      continue
    }
    let first_point = sequence_points[0]
    let last_point = sequence_points[sequence_points.length() - 1]
    let first_eff_pos = effective_position[first_point]
    let preceding_level = if first_eff_pos > 0 {
      scalars.levels[effective[first_eff_pos - 1]]
    } else {
      base_level
    }
    let sos_level = scalars.levels[first_point].max(preceding_level)
    let sos = if sos_level % 2 == 1 { R } else { L }
    let last_eff_pos = effective_position[last_point]
    let trailing_level = if bidi_is_isolate_initiator(scalars, last_point) &&
      scalars.matching_pdi[last_point] < 0 {
      base_level
    } else if last_eff_pos + 1 < effective.length() {
      scalars.levels[effective[last_eff_pos + 1]]
    } else {
      base_level
    }
    let eos_level = scalars.levels[last_point].max(trailing_level)
    let eos = if eos_level % 2 == 1 { R } else { L }
    bidi_process_sequence(scalars, sequence_points, sos, eos)
  }
}

///|
fn bidi_is_pdi(scalars : BidiScalarData, index : Int32) -> Bool {
  match scalars.originals[index] {
    PDI => true
    _ => false
  }
}

///|
fn bidi_is_isolate_initiator(scalars : BidiScalarData, index : Int32) -> Bool {
  match scalars.originals[index] {
    LRI => true
    RLI => true
    FSI => true
    _ => false
  }
}

///|
fn bidi_is_on(kind : BidiType) -> Bool {
  match kind {
    ON => true
    _ => false
  }
}

///|
fn bidi_normalize_sequence_isolate_types(
  scalars : BidiScalarData,
  sequence : Array[Int32],
) -> Unit {
  for index in sequence {
    match scalars.classes[index] {
      LRI => scalars.classes[index] = ON
      RLI => scalars.classes[index] = ON
      FSI => scalars.classes[index] = ON
      PDI => scalars.classes[index] = ON
      _ => ()
    }
  }
}

///|
fn bidi_process_sequence(
  scalars : BidiScalarData,
  sequence : Array[Int32],
  sos : BidiType,
  eos : BidiType,
) -> Unit {
  let seq_level = scalars.levels[sequence[0]]
  let embedding = if seq_level % 2 == 1 { R } else { L }
  bidi_normalize_sequence_isolate_types(scalars, sequence)
  bidi_apply_weak_rules(scalars, sequence, sos)
  bidi_apply_bracket_and_neutral_rules(scalars, sequence, embedding, sos, eos)
  for index in sequence {
    let level = scalars.levels[index]
    let kind = scalars.classes[index]
    if level % 2 == 0 {
      match kind {
        R => scalars.levels[index] = level + 1
        EN => scalars.levels[index] = level + 2
        AN => scalars.levels[index] = level + 2
        AL => scalars.levels[index] = level + 1
        _ => ()
      }
    } else {
      match kind {
        L => scalars.levels[index] = level + 1
        EN => scalars.levels[index] = level + 1
        AN => scalars.levels[index] = level + 1
        _ => ()
      }
    }
  }
}

///|
fn bidi_is_en(kind : BidiType) -> Bool {
  match kind {
    EN => true
    _ => false
  }
}

///|
fn bidi_is_et(kind : BidiType) -> Bool {
  match kind {
    ET => true
    _ => false
  }
}

///|
fn bidi_apply_weak_rules(
  scalars : BidiScalarData,
  sequence : Array[Int32],
  sos : BidiType,
) -> Unit {
  let length = sequence.length()
  for position in 0..<length {
    let index = sequence[position]
    match scalars.classes[index] {
      NSM =>
        if position == 0 {
          scalars.classes[index] = ON
        } else {
          scalars.classes[index] = scalars.classes[sequence[position - 1]]
        }
      _ => ()
    }
  }
  for position in 0..<length {
    let index = sequence[position]
    if !bidi_is_en(scalars.classes[index]) {
      continue
    }
    let mut probe = position - 1
    let mut change_to_an = false
    while probe >= 0 {
      match scalars.classes[sequence[probe]] {
        AL => {
          change_to_an = true
          break
        }
        L => break
        R => break
        _ => probe = probe - 1
      }
    }
    if change_to_an {
      scalars.classes[index] = AN
    }
  }
  for index in sequence {
    match scalars.classes[index] {
      AL => scalars.classes[index] = R
      _ => ()
    }
  }
  if length >= 3 {
    for position in 1..<(length - 1) {
      let index = sequence[position]
      match scalars.classes[index] {
        ES =>
          if bidi_is_en(scalars.classes[sequence[position - 1]]) &&
            bidi_is_en(scalars.classes[sequence[position + 1]]) {
            scalars.classes[index] = EN
          }
        CS => {
          let before = scalars.classes[sequence[position - 1]]
          let after = scalars.classes[sequence[position + 1]]
          match (before, after) {
            (EN, EN) => scalars.classes[index] = EN
            (AN, AN) => scalars.classes[index] = AN
            _ => ()
          }
        }
        _ => ()
      }
    }
  }
  let mut position = 0
  while position < length {
    if !bidi_is_et(scalars.classes[sequence[position]]) {
      position = position + 1
      continue
    }
    let start = position
    let mut end = position
    while end < length && bidi_is_et(scalars.classes[sequence[end]]) {
      end = end + 1
    }
    let before_en = start > 0 &&
      bidi_is_en(scalars.classes[sequence[start - 1]])
    let after_en = end < length && bidi_is_en(scalars.classes[sequence[end]])
    if before_en || after_en {
      for pos in start..<end {
        scalars.classes[sequence[pos]] = EN
      }
    }
    position = end
  }
  for index in sequence {
    match scalars.classes[index] {
      ES => scalars.classes[index] = ON
      ET => scalars.classes[index] = ON
      CS => scalars.classes[index] = ON
      _ => ()
    }
  }
  for position in 0..<length {
    let index = sequence[position]
    if !bidi_is_en(scalars.classes[index]) {
      continue
    }
    let mut probe = position - 1
    let mut preceding = sos
    let mut found = false
    while probe >= 0 {
      match scalars.classes[sequence[probe]] {
        L => {
          preceding = L
          found = true
          break
        }
        R => {
          preceding = R
          found = true
          break
        }
        AL => {
          preceding = R
          found = true
          break
        }
        _ => probe = probe - 1
      }
    }
    let resolved_preceding = if found { preceding } else { sos }
    match resolved_preceding {
      L => scalars.classes[index] = L
      _ => ()
    }
  }
}

///|
fn bidi_strong_for_neutral(kind : BidiType) -> BidiType? {
  match kind {
    L => Some(L)
    R => Some(R)
    AL => Some(R)
    _ => None
  }
}

///|
fn bidi_is_neutral(kind : BidiType) -> Bool {
  match kind {
    ON => true
    WS => true
    B => true
    S => true
    NSM => true
    ES => true
    ET => true
    CS => true
    BN => true
    _ => false
  }
}

///|
fn bidi_types_match(a : BidiType, b : BidiType) -> Bool {
  match (a, b) {
    (L, L) => true
    (R, R) => true
    _ => false
  }
}

///|
let bidi_bd16_stack_limit = 63

///|
fn bidi_set_bracket_and_following_nsm(
  scalars : BidiScalarData,
  sequence : Array[Int32],
  position : Int32,
  direction : BidiType,
) -> Unit {
  scalars.classes[sequence[position]] = direction
  let mut next = position + 1
  while next < sequence.length() {
    let index = sequence[next]
    match scalars.originals[index] {
      NSM => {
        scalars.classes[index] = direction
        next = next + 1
      }
      _ => break
    }
  }
}

///|
fn bidi_apply_bracket_and_neutral_rules(
  scalars : BidiScalarData,
  sequence : Array[Int32],
  embedding : BidiType,
  sos : BidiType,
  eos : BidiType,
) -> Unit {
  let opposite = if embedding is L { R } else { L }
  let stack_positions : Array[Int32] = []
  let stack_expected : Array[Int32] = []
  let raw_pairs : Array[BidiBracketPair] = []
  for position in 0..<sequence.length() {
    let index = sequence[position]
    if !bidi_is_on(scalars.classes[index]) {
      continue
    }
    match bidi_bracket_lookup(scalars.codepoints[index]) {
      Some((paired, kind)) =>
        if kind == 0 {
          if stack_positions.length() >= bidi_bd16_stack_limit {
            raw_pairs.clear()
            break
          }
          stack_positions.push(position)
          stack_expected.push(paired)
        } else {
          let mut probe = stack_expected.length() - 1
          let mut found = -1
          while probe >= 0 {
            if bidi_canonical_bracket_codepoint(stack_expected[probe]) ==
              bidi_canonical_bracket_codepoint(scalars.codepoints[index]) {
              found = probe
              break
            }
            probe = probe - 1
          }
          if found >= 0 {
            raw_pairs.push({
              open_position: stack_positions[found],
              close_position: position,
            })
            while stack_positions.length() > found {
              ignore(stack_positions.pop())
              ignore(stack_expected.pop())
            }
          }
        }
      None => ()
    }
  }
  let mut sort_index = 0
  while sort_index < raw_pairs.length() {
    let mut min_index = sort_index
    let mut probe = sort_index + 1
    while probe < raw_pairs.length() {
      if raw_pairs[probe].open_position < raw_pairs[min_index].open_position {
        min_index = probe
      }
      probe = probe + 1
    }
    if min_index != sort_index {
      let swap = raw_pairs[sort_index]
      raw_pairs[sort_index] = raw_pairs[min_index]
      raw_pairs[min_index] = swap
    }
    sort_index = sort_index + 1
  }
  for pair in raw_pairs {
    let mut found_embedding = false
    let mut found_opposite = false
    for position in (pair.open_position + 1)..<pair.close_position {
      if found_embedding || found_opposite {
        break
      }
      match bidi_strong_for_neutral(scalars.classes[sequence[position]]) {
        Some(kind) =>
          if bidi_types_match(kind, embedding) {
            found_embedding = true
          } else {
            found_opposite = true
          }
        None => ()
      }
    }
    if found_embedding {
      bidi_set_bracket_and_following_nsm(
        scalars,
        sequence,
        pair.open_position,
        embedding,
      )
      bidi_set_bracket_and_following_nsm(
        scalars,
        sequence,
        pair.close_position,
        embedding,
      )
    } else if found_opposite {
      let mut preceding = sos
      let mut probe = pair.open_position - 1
      let mut found = false
      while probe >= 0 {
        match bidi_strong_for_neutral(scalars.classes[sequence[probe]]) {
          Some(kind) => {
            preceding = kind
            found = true
            break
          }
          None => probe = probe - 1
        }
      }
      let context = if found { preceding } else { sos }
      let resolved = if bidi_types_match(context, opposite) {
        opposite
      } else {
        embedding
      }
      bidi_set_bracket_and_following_nsm(
        scalars,
        sequence,
        pair.open_position,
        resolved,
      )
      bidi_set_bracket_and_following_nsm(
        scalars,
        sequence,
        pair.close_position,
        resolved,
      )
    }
  }
  let mut position = 0
  while position < sequence.length() {
    if !bidi_is_neutral(scalars.classes[sequence[position]]) {
      position = position + 1
      continue
    }
    let start = position
    let mut end = position
    while end < sequence.length() &&
          bidi_is_neutral(scalars.classes[sequence[end]]) {
      end = end + 1
    }
    let mut preceding = sos
    let mut probe = start - 1
    while probe >= 0 {
      match bidi_strong_for_neutral(scalars.classes[sequence[probe]]) {
        Some(kind) => {
          preceding = kind
          break
        }
        None => probe = probe - 1
      }
    }
    let mut following = eos
    probe = end
    while probe < sequence.length() {
      match bidi_strong_for_neutral(scalars.classes[sequence[probe]]) {
        Some(kind) => {
          following = kind
          break
        }
        None => probe = probe + 1
      }
    }
    if bidi_types_match(preceding, following) {
      for index_pos in start..<end {
        scalars.classes[sequence[index_pos]] = preceding
      }
    }
    position = end
  }
  for index in sequence {
    if bidi_is_neutral(scalars.classes[index]) {
      scalars.classes[index] = embedding
    }
  }
}

///|
fn bidi_reset_line_levels(
  scalars : BidiScalarData,
  base : TextDirection,
) -> Unit {
  let base_level = if base is RightToLeft { 1 } else { 0 }
  let count = scalars.codepoints.length()
  for index in 0..<count {
    if bidi_is_separator(scalars.originals[index]) {
      scalars.levels[index] = base_level
      let mut probe = index - 1
      while probe >= 0 && bidi_is_l1_reset_type(scalars.originals[probe]) {
        scalars.levels[probe] = base_level
        probe = probe - 1
      }
    }
  }
  let mut probe = count - 1
  while probe >= 0 && bidi_is_l1_reset_type(scalars.originals[probe]) {
    scalars.levels[probe] = base_level
    probe = probe - 1
  }
}

///|
fn bidi_is_separator(kind : BidiType) -> Bool {
  match kind {
    B => true
    S => true
    _ => false
  }
}

///|
fn bidi_is_l1_reset_type(kind : BidiType) -> Bool {
  match kind {
    WS => true
    LRI => true
    RLI => true
    FSI => true
    PDI => true
    _ => false
  }
}

///|
fn bidi_reorder_clusters_by_level(
  clusters : Array[BidiCluster],
  base : TextDirection,
) -> Array[Int32] {
  let order = Array::make(clusters.length(), 0)
  let mut max_level = if base is RightToLeft { 1 } else { 0 }
  for index in 0..<clusters.length() {
    order[index] = index
    max_level = max_level.max(clusters[index].level)
  }
  let mut threshold = max_level
  while threshold >= 1 {
    let mut position = 0
    while position < order.length() {
      if clusters[order[position]].level >= threshold {
        let mut end = position
        while end < order.length() && clusters[order[end]].level >= threshold {
          end = end + 1
        }
        let mut left = position
        let mut right = end - 1
        while left < right {
          let swap = order[left]
          order[left] = order[right]
          order[right] = swap
          left = left + 1
          right = right - 1
        }
        position = end
      } else {
        position = position + 1
      }
    }
    threshold = threshold - 1
  }
  order
}

///|
fn bidi_runs_from_clusters(
  clusters : Array[BidiCluster],
) -> (Array[BidiRun], Array[Int32]) {
  let runs : Array[BidiRun] = []
  let cluster_run_indices = Array::make(clusters.length(), -1)
  let mut run_open = false
  let mut run_start = 0
  let mut run_end = 0
  let mut run_direction = LeftToRight
  let mut run_level = 0
  for index in 0..<clusters.length() {
    let cluster = clusters[index]
    if cluster.removed {
      continue
    }
    if !run_open {
      run_open = true
      run_start = cluster.source_start
      run_end = cluster.source_end
      run_direction = cluster.direction
      run_level = cluster.level
      cluster_run_indices[index] = runs.length()
    } else if cluster.direction == run_direction {
      run_end = cluster.source_end
      cluster_run_indices[index] = runs.length()
      run_level = run_level.min(cluster.level)
    } else {
      runs.push({
        start_index: run_start,
        end_index: run_end,
        direction: run_direction,
        visual_index: 0,
        level: run_level,
      })
      run_start = cluster.source_start
      run_end = cluster.source_end
      run_direction = cluster.direction
      run_level = cluster.level
      cluster_run_indices[index] = runs.length()
    }
  }
  if run_open {
    runs.push({
      start_index: run_start,
      end_index: run_end,
      direction: run_direction,
      visual_index: 0,
      level: run_level,
    })
  }
  (runs, cluster_run_indices)
}

///|
fn bidi_visual_runs_from_order(
  visual_clusters : Array[BidiVisualCluster],
  runs : Array[BidiRun],
  cluster_run_indices : Array[Int32],
) -> Array[BidiRun] {
  let visual : Array[BidiRun] = []
  let mut active_run = -1
  for cluster in visual_clusters {
    if cluster.removed {
      continue
    }
    let run_index = cluster_run_indices[cluster.logical_index]
    if run_index < 0 || run_index == active_run {
      continue
    }
    active_run = run_index
    let source_run = runs[run_index]
    visual.push({
      start_index: source_run.start_index,
      end_index: source_run.end_index,
      direction: source_run.direction,
      visual_index: visual.length(),
      level: source_run.level,
    })
  }
  visual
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
        cursor = bidi_next_cursor(text, cursor)
      }
      None => cursor = cursor + 1
    }
  }
  builder.to_string()
}

///|
fn bidi_bracket_lookup(codepoint : Int32) -> (Int32, Int32)? {
  let mut low = 0
  let mut high = bidi_bracket_table.length() - 1
  while low <= high {
    let mid = (low + high) / 2
    let (entry_cp, paired, kind) = bidi_bracket_table[mid]
    if codepoint == entry_cp {
      return Some((paired, kind))
    }
    if codepoint < entry_cp {
      high = mid - 1
    } else {
      low = mid + 1
    }
  }
  None
}

///|
fn bidi_mirror_lookup(codepoint : Int32) -> Int32 {
  let mut low = 0
  let mut high = bidi_mirror_table.length() - 1
  while low <= high {
    let mid = (low + high) / 2
    let (entry_cp, mirrored) = bidi_mirror_table[mid]
    if codepoint == entry_cp {
      return mirrored
    }
    if codepoint < entry_cp {
      high = mid - 1
    } else {
      low = mid + 1
    }
  }
  codepoint
}

///|
/// Map the two Unicode 16 canonical-equivalent bracket codepoints to their
/// NFC canonical equivalents, leaving every other codepoint unchanged.
fn bidi_canonical_bracket_codepoint(codepoint : Int32) -> Int32 {
  if codepoint == 0x2329 {
    0x3008
  } else if codepoint == 0x232A {
    0x3009
  } else {
    codepoint
  }
}

///|
/// Return whether a codepoint falls in the Unicode 16.0 BN class range table.
fn bidi_is_bn_codepoint(cp : Int32) -> Bool {
  let mut low = 0
  let mut high = bidi_bn_table.length() - 1
  while low <= high {
    let mid = (low + high) >> 1
    let (start, end) = bidi_bn_table[mid]
    if cp < start {
      high = mid - 1
    } else if cp > end {
      low = mid + 1
    } else {
      return true
    }
  }
  false
}

///|
fn bidi_is_bracket_codepoint(codepoint : Int32) -> Bool {
  match bidi_bracket_lookup(codepoint) {
    Some(_) => true
    None => false
  }
}

///|
fn bidi_is_mirrored_codepoint(codepoint : Int32) -> Bool {
  bidi_mirror_lookup(codepoint) != codepoint
}

///|
fn bidi_class_for_codepoint(cp : Int32) -> BidiType {
  if cp == 0x202A {
    return LRE
  }
  if cp == 0x202B {
    return RLE
  }
  if cp == 0x202C {
    return PDF
  }
  if cp == 0x202D {
    return LRO
  }
  if cp == 0x202E {
    return RLO
  }
  if cp == 0x2066 {
    return LRI
  }
  if cp == 0x2067 {
    return RLI
  }
  if cp == 0x2068 {
    return FSI
  }
  if cp == 0x2069 {
    return PDI
  }
  if cp == 0x000A ||
    cp == 0x000D ||
    cp == 0x001C ||
    cp == 0x001D ||
    cp == 0x001E ||
    cp == 0x0085 ||
    cp == 0x2029 {
    return B
  }
  if cp == 0x0009 || cp == 0x001F || cp == 0x2028 {
    return S
  }
  if cp == 0x200E {
    return L
  }
  if cp == 0x200F {
    return R
  }
  if cp == 0x061C {
    return AL
  }
  if bidi_is_bn_codepoint(cp) {
    return BN
  }
  if cp == 0x20 ||
    cp == 0x00A0 ||
    cp == 0x1680 ||
    (cp >= 0x2000 && cp <= 0x200A) ||
    cp == 0x202F ||
    cp == 0x205F ||
    cp == 0x3000 {
    return WS
  }
  if bidi_is_nsm(cp) {
    return NSM
  }
  if bidi_is_bracket_codepoint(cp) ||
    bidi_is_mirrored_codepoint(cp) ||
    cp == 0xFD3E ||
    cp == 0xFD3F {
    return ON
  }
  if cp >= 0x0030 && cp <= 0x0039 {
    return EN
  }
  if cp >= 0x0660 && cp <= 0x0669 {
    return AN
  }
  if cp == 0x002B || cp == 0x002D || cp == 0x2212 {
    return ES
  }
  if cp == 0x0023 ||
    cp == 0x0024 ||
    cp == 0x0025 ||
    (cp >= 0x00A2 && cp <= 0x00A5) ||
    (cp >= 0x20A0 && cp <= 0x20BF) {
    return ET
  }
  if cp == 0x002C ||
    cp == 0x002E ||
    cp == 0x002F ||
    cp == 0x003A ||
    cp == 0x003B {
    return CS
  }
  if cp >= 0x0590 && cp <= 0x05FF {
    return R
  }
  if bidi_is_arabic_letter(cp) {
    return AL
  }
  if bidi_is_other_rtl(cp) {
    return R
  }
  if bidi_is_ltr_strong(cp) {
    return L
  }
  ON
}

///|
/// Return the bidi class code for a codepoint under this bounded implementation:
/// Unicode 16 BN ranges plus script-range classes for the remaining codepoints.
pub fn bidi_class_label_for_codepoint(codepoint : Int32) -> String {
  match bidi_class_for_codepoint(codepoint) {
    L => "L"
    R => "R"
    AL => "AL"
    EN => "EN"
    AN => "AN"
    ES => "ES"
    ET => "ET"
    CS => "CS"
    B => "B"
    S => "S"
    WS => "WS"
    ON => "ON"
    NSM => "NSM"
    BN => "BN"
    LRE => "LRE"
    RLE => "RLE"
    LRO => "LRO"
    RLO => "RLO"
    PDF => "PDF"
    LRI => "LRI"
    RLI => "RLI"
    FSI => "FSI"
    PDI => "PDI"
  }
}

///|
fn bidi_is_nsm(cp : Int32) -> Bool {
  (cp >= 0x0300 && cp <= 0x036F) ||
  (cp >= 0x0483 && cp <= 0x0489) ||
  (cp >= 0x0591 && cp <= 0x05BD) ||
  cp == 0x05BF ||
  cp == 0x05C1 ||
  cp == 0x05C2 ||
  cp == 0x05C4 ||
  cp == 0x05C5 ||
  cp == 0x05C7 ||
  (cp >= 0x0610 && cp <= 0x061A) ||
  (cp >= 0x064B && cp <= 0x065F) ||
  cp == 0x0670 ||
  (cp >= 0x06D6 && cp <= 0x06ED) ||
  cp == 0x0711 ||
  (cp >= 0x0730 && cp <= 0x074A) ||
  (cp >= 0x07A6 && cp <= 0x07B0) ||
  (cp >= 0x07EB && cp <= 0x07F3) ||
  (cp >= 0x0816 && cp <= 0x082D) ||
  (cp >= 0x0859 && cp <= 0x085D) ||
  (cp >= 0x08D3 && cp <= 0x08FF) ||
  (cp >= 0x1AB0 && cp <= 0x1AFF) ||
  (cp >= 0x1DC0 && cp <= 0x1DFF) ||
  (cp >= 0x20D0 && cp <= 0x20FF) ||
  (cp >= 0xFE20 && cp <= 0xFE2F)
}

///|
fn bidi_is_arabic_letter(cp : Int32) -> Bool {
  (cp >= 0x0600 && cp <= 0x06FF) ||
  (cp >= 0x0750 && cp <= 0x077F) ||
  (cp >= 0x08A0 && cp <= 0x08FF) ||
  (cp >= 0xFB50 && cp <= 0xFDFF) ||
  (cp >= 0xFE70 && cp <= 0xFEFF)
}

///|
fn bidi_is_other_rtl(cp : Int32) -> Bool {
  (cp >= 0x0700 && cp <= 0x074F) ||
  (cp >= 0x0780 && cp <= 0x07BF) ||
  (cp >= 0x07C0 && cp <= 0x07FF) ||
  (cp >= 0x0800 && cp <= 0x08FF) ||
  (cp >= 0xFB1D && cp <= 0xFBFF) ||
  (cp >= 0xFC00 && cp <= 0xFDFF) ||
  (cp >= 0xFE70 && cp <= 0xFEFF) ||
  (cp >= 0x10800 && cp <= 0x10FFF) ||
  (cp >= 0x1E800 && cp <= 0x1EFFF)
}

///|
fn bidi_is_ltr_strong(cp : Int32) -> Bool {
  (cp >= 0x0041 && cp <= 0x005A) ||
  (cp >= 0x0061 && cp <= 0x007A) ||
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
