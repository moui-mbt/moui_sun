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
/// A deterministic bidirectional run plan for one paragraph line.
///
/// The plan uses the first strong character for the paragraph direction,
/// resolves neutral runs from their surrounding strong directions, and keeps
/// grapheme clusters intact when a run is reversed for display. It does not
/// perform Unicode bidi mirroring or full UBA embedding levels; those remain a
/// documented gap until the renderer applies this plan.
#derive(Eq, Debug)
pub struct BidiPlan {
  base_direction : TextDirection
  runs : Array[BidiRun]
  visual_runs : Array[BidiRun]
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
/// cluster, never by code unit, so clusters stay atomic.
pub fn bidi_visual_text(text : String, plan : BidiPlan) -> String {
  let clusters = segment_graphemes(text)
  let builder = StringBuilder(capacity=text.length())
  for run in plan.visual_runs {
    if run.direction is RightToLeft {
      let mut index = clusters.length() - 1
      while index >= 0 {
        let cluster = clusters[index]
        if cluster.start_index >= run.start_index &&
          cluster.end_index <= run.end_index {
          builder.write_string(cluster.get_text(text))
        }
        index = index - 1
      }
    } else {
      for cluster in clusters {
        if cluster.start_index >= run.start_index &&
          cluster.end_index <= run.end_index {
          builder.write_string(cluster.get_text(text))
        }
      }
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
  let runs = bidi_runs_from_directions(clusters, resolved)
  let visual_runs = bidi_visual_run_order(runs, base)
  { base_direction: base, runs, visual_runs, }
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
fn bidi_runs_from_directions(
  clusters : Array[GraphemeCluster],
  directions : Array[TextDirection],
) -> Array[BidiRun] {
  let runs = []
  guard clusters.length() > 0 else { return runs }
  let mut start = clusters[0].start_index
  let mut direction = directions[0]
  let mut index = 1
  while index < clusters.length() {
    if directions[index] != direction {
      runs.push({
        start_index: start,
        end_index: clusters[index].start_index,
        direction,
        visual_index: 0,
      })
      start = clusters[index].start_index
      direction = directions[index]
    }
    index = index + 1
  }
  runs.push({
    start_index: start,
    end_index: clusters[clusters.length() - 1].end_index,
    direction,
    visual_index: 0,
  })
  runs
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
fn copy_bidi_runs(runs : Array[BidiRun]) -> Array[BidiRun] {
  let copied = []
  for run in runs {
    copied.push(run)
  }
  copied
}
