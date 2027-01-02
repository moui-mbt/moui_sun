///|
priv struct SunTextLine {
  text : String
  visual_text : String
  bidi_plan : @sun_text.BidiPlan
  width : Double
  start_scalar : Int32
  scalar_count : Int32
}

///|
priv struct SunTextLinePlan {
  lines : Array[SunTextLine]
  line_height : Double
  baseline : Double
}

///|
priv enum SunTextLayoutToken {
  Text(String, Int32)
  LineBreak(Int32)
}

///|
fn sun_text_line_plan(
  faces : Array[@sun_text.FontFace],
  text : String,
  config : @sun_text.LayoutConfig,
) -> SunTextLinePlan {
  let lines : Array[SunTextLine] = []
  let line_height = config.line_height.max(1.0)
  let baseline = sun_text_baseline_for_faces(faces, config)
  let tokens = sun_text_layout_tokens(text)
  let mut current_text = ""
  let mut current_width = 0.0
  let mut current_start = 0
  let mut current_scalar_count = 0
  let mut cursor_scalar = 0
  let mut saw_line = false
  for token in tokens {
    match token {
      Text(token_text, token_scalar_count) => {
        let token_width = sun_measure_fallback_line_width(
          faces, token_text, config,
        )
        let is_space = token_text is " "
        let needs_break = current_scalar_count > 0 &&
          !is_space &&
          config.max_width > 0.0 &&
          current_width + token_width > config.max_width
        if needs_break {
          sun_text_line_plan_push(
            lines, faces, config, current_text, current_start, current_scalar_count,
          )
          saw_line = true
          current_start = cursor_scalar
          current_text = ""
          current_width = 0.0
          current_scalar_count = 0
        }
        current_text = current_text + token_text
        current_width = current_width + token_width
        current_scalar_count += token_scalar_count
        cursor_scalar += token_scalar_count
      }
      LineBreak(line_break_scalar_count) => {
        sun_text_line_plan_push(
          lines, faces, config, current_text, current_start, current_scalar_count,
        )
        saw_line = true
        cursor_scalar += line_break_scalar_count
        current_start = cursor_scalar
        current_text = ""
        current_width = 0.0
        current_scalar_count = 0
      }
    }
  }
  if current_scalar_count > 0 || saw_line || lines.is_empty() {
    sun_text_line_plan_push(
      lines, faces, config, current_text, current_start, current_scalar_count,
    )
  }
  { lines, line_height, baseline, }
}

///|
fn sun_text_line_plan_push(
  lines : Array[SunTextLine],
  faces : Array[@sun_text.FontFace],
  config : @sun_text.LayoutConfig,
  text : String,
  start_scalar : Int32,
  scalar_count : Int32,
) -> Unit {
  let bidi_plan = @sun_text.plan_bidi_runs(text)
  lines.push({
    text,
    visual_text: @sun_text.bidi_visual_text(text, bidi_plan),
    bidi_plan,
    width: sun_measure_fallback_line_width(faces, text, config),
    start_scalar,
    scalar_count,
  })
}

///|
fn sun_text_layout_tokens(text : String) -> Array[SunTextLayoutToken] {
  let tokens : Array[SunTextLayoutToken] = []
  let chars = text.to_array()
  let current_word : Array[Char] = []
  let mut current_word_class : @sun_text.LineBreakClass? = None
  let mut index = 0
  while index < chars.length() {
    let ch = chars[index]
    if ch is '\n' || ch is '\r' {
      sun_text_layout_tokens_flush_word(tokens, current_word)
      let line_break_scalar_count = if ch is '\r' &&
        index + 1 < chars.length() &&
        chars[index + 1] is '\n' {
        index += 1
        2
      } else {
        1
      }
      tokens.push(LineBreak(line_break_scalar_count))
      current_word_class = None
    } else if ch is ' ' || ch is '\t' {
      sun_text_layout_tokens_flush_word(tokens, current_word)
      current_word_class = None
      if ch is ' ' {
        tokens.push(Text(" ", 1))
      }
    } else {
      let curr_class = @sun_text.get_line_break_class(ch.to_int())
      match current_word_class {
        Some(prev_class) =>
          if sun_should_split_unspaced_layout_token(prev_class, curr_class) {
            sun_text_layout_tokens_flush_word(tokens, current_word)
            current_word_class = None
          }
        None => ()
      }
      current_word.push(ch)
      current_word_class = Some(curr_class)
    }
    index += 1
  }
  sun_text_layout_tokens_flush_word(tokens, current_word)
  tokens
}

///|
fn sun_text_layout_tokens_flush_word(
  tokens : Array[SunTextLayoutToken],
  current_word : Array[Char],
) -> Unit {
  if current_word.length() > 0 {
    tokens.push(Text(String::from_array(current_word), current_word.length()))
    current_word.clear()
  }
}

///|
fn sun_should_split_unspaced_layout_token(
  prev_class : @sun_text.LineBreakClass,
  curr_class : @sun_text.LineBreakClass,
) -> Bool {
  @sun_text.is_line_break_allowed(prev_class, curr_class) &&
  sun_can_start_unspaced_layout_token(curr_class) &&
  (
    sun_is_unspaced_layout_break_class(prev_class) ||
    sun_is_unspaced_layout_break_class(curr_class)
  )
}

///|
fn sun_can_start_unspaced_layout_token(
  class : @sun_text.LineBreakClass,
) -> Bool {
  match class {
    CL => false
    CP => false
    EX => false
    IS => false
    SY => false
    NS => false
    _ => true
  }
}

///|
fn sun_is_unspaced_layout_break_class(class : @sun_text.LineBreakClass) -> Bool {
  match class {
    ID => true
    H2 => true
    H3 => true
    JL => true
    JV => true
    JT => true
    _ => false
  }
}

///|
fn SunRasterRenderer::paragraph_layout_result(
  self : SunRasterRenderer,
  input : @core.TextLayoutInput,
) -> @core.TextParagraphLayoutResult {
  let faces = self.resolved_faces(input.font)
  if faces.is_empty() {
    return @core.TextSystem::new(id="sun-raster-text-system", measure=measure_input => {
      self.measure_text_layout(measure_input)
    }).layout_paragraph(input)
  }
  let config = sun_text_layout_config(
    input.font,
    input.max_width.unwrap_or(1000000000.0),
  )
  let plan = sun_text_line_plan(faces, input.text, config)
  let text_length = input.text.to_array().length()
  let caret_rects : Array[@core.Rect] = []
  for _ in 0..<(text_length + 1) {
    caret_rects.push(
      @core.Rect::new(x=0.0, y=0.0, width=1.0, height=plan.line_height),
    )
  }
  let lines : Array[@core.TextParagraphLineMetrics] = []
  let mut y = 0.0
  let mut width = 0.0
  let mut first_baseline = 0.0
  for line_index in 0..<plan.lines.length() {
    let line = plan.lines[line_index]
    let measured = self.measure_single_line_text(
      faces,
      line.visual_text,
      config,
    )
    let baseline = y + plan.baseline
    if line_index == 0 {
      first_baseline = baseline
    }
    let line_width = line.width.max(measured.size.width)
    lines.push({
      line_index,
      text_range: @core.TextRange::new(
        start=line.start_scalar,
        end=line.start_scalar + line.scalar_count,
      ),
      origin: @core.Point::new(x=0.0, y~),
      size: @core.Size::new(width=line_width, height=plan.line_height),
      baseline,
    })
    let line_carets = measured.caret_positions
    for line_offset in 0..<(line.scalar_count + 1) {
      let global = line.start_scalar + line_offset
      let visual_offset = sun_text_visual_boundary_for_source(
        line.bidi_plan,
        line.text,
        line_offset,
      )
      if global < caret_rects.length() &&
        visual_offset >= 0 &&
        visual_offset < line_carets.length() {
        caret_rects[global] = @core.Rect::new(
          x=line_carets[visual_offset],
          y~,
          width=1.0,
          height=plan.line_height,
        )
      }
    }
    width = width.max(line_width)
    y = y + plan.line_height
  }
  let visual_order = sun_text_visual_order_metadata(input.text)
  {
    text: input.text,
    size: @core.Size::new(
      width=width.min(input.max_width.unwrap_or(width)),
      height=y,
    ),
    baseline: first_baseline,
    lines,
    caret_rects: sun_stabilize_grapheme_cluster_caret_rects(
      input.text,
      caret_rects,
    ),
    visual_order,
    metadata: {
      text_system_id: "sun-raster-text-system",
      paragraph_layout_available: true,
      line_metrics_available: !lines.is_empty(),
      selection_rects_available: true,
      hit_test_available: true,
      native_paragraph_ready: false,
      bidi_visual_order_ready: visual_order.bidi_visual_order_ready,
    },
  }
}

///|
fn sun_text_visual_order_metadata(
  text : String,
) -> @core.TextParagraphVisualOrderMetadata {
  // The renderer consumes the same `BidiPlan` that text layout and draw use;
  // there is no renderer-local direction classifier or visual-order helper.
  let plan = @sun_text.plan_bidi_runs(text)
  let logical_clusters = sun_text_plan_logical_cluster_text(text, plan)
  let visual_clusters = sun_text_plan_visual_cluster_text(text, plan)
  let visual_text = @sun_text.bidi_visual_text(text, plan)
  {
    logical_text: sun_text_join_clusters(logical_clusters),
    visual_text,
    logical_cluster_count: logical_clusters.length(),
    visual_cluster_count: visual_clusters.length(),
    segment_count: sun_text_segment_count(visual_clusters),
    glyph_count: visual_text.to_array().length(),
    visual_order_differs: !sun_text_cluster_arrays_equal(
      logical_clusters, visual_clusters,
    ),
    bidi_visual_order_ready: true,
  }
}

///|
fn sun_text_plan_logical_cluster_text(
  text : String,
  plan : @sun_text.BidiPlan,
) -> Array[String] {
  let clusters : Array[String] = []
  for cluster in plan.get_logical_clusters() {
    if !cluster.get_removed() &&
      sun_text_cluster_has_display(
        text,
        cluster.get_source_start(),
        cluster.get_source_end(),
      ) {
      clusters.push(
        sun_text_source_cluster_text(
          text,
          cluster.get_source_start(),
          cluster.get_source_end(),
        ),
      )
    }
  }
  clusters
}

///|
fn sun_text_plan_visual_cluster_text(
  text : String,
  plan : @sun_text.BidiPlan,
) -> Array[String] {
  let visual : Array[String] = []
  for cluster in plan.get_visual_clusters() {
    if !cluster.get_removed() &&
      sun_text_cluster_has_display(
        text,
        cluster.get_source_start(),
        cluster.get_source_end(),
      ) {
      let cluster_text = sun_text_source_cluster_text(
        text,
        cluster.get_source_start(),
        cluster.get_source_end(),
      )
      if cluster.get_level() % 2 == 1 && cluster.get_mirrored() {
        visual.push(sun_text_mirror_text(cluster_text))
      } else {
        visual.push(cluster_text)
      }
    }
  }
  visual
}

///|
fn sun_text_mirror_text(text : String) -> String {
  let builder = StringBuilder(capacity=text.length())
  for ch in text {
    builder.write_char(
      @sun_text.bidi_mirror_codepoint(ch.to_int()).unsafe_to_char(),
    )
  }
  builder.to_string()
}

///|
fn sun_text_source_cluster_text(
  text : String,
  start : Int32,
  end : Int32,
) -> String {
  let length = text.length()
  let safe_start = start.max(0).min(length)
  let safe_end = end.max(safe_start).min(length)
  let builder = StringBuilder(capacity=safe_end - safe_start)
  let mut cursor = safe_start
  while cursor < safe_end {
    match text.get_char(cursor) {
      Some(ch) => {
        if !sun_text_codepoint_is_display_control(ch.to_int()) {
          builder.write_char(ch)
        }
        cursor = sun_text_next_scalar_index(text, cursor)
      }
      None => cursor = cursor + 1
    }
  }
  builder.to_string()
}

///|
fn sun_text_codepoint_is_display_control(codepoint : Int32) -> Bool {
  let label = @sun_text.bidi_class_label_for_codepoint(codepoint)
  label == "LRE" ||
  label == "RLE" ||
  label == "LRO" ||
  label == "RLO" ||
  label == "PDF" ||
  label == "BN" ||
  label == "LRI" ||
  label == "RLI" ||
  label == "FSI" ||
  label == "PDI"
}

///|
fn sun_text_cluster_display_scalar_count(
  text : String,
  start : Int32,
  end : Int32,
) -> Int32 {
  let mut count = 0
  let mut cursor = start.max(0).min(text.length())
  let stop = end.max(cursor).min(text.length())
  while cursor < stop {
    match text.get_char(cursor) {
      Some(ch) => {
        if !sun_text_codepoint_is_display_control(ch.to_int()) {
          count = count + 1
        }
        cursor = sun_text_next_scalar_index(text, cursor)
      }
      None => cursor = cursor + 1
    }
  }
  count
}

///|
fn sun_text_cluster_has_display(
  text : String,
  start : Int32,
  end : Int32,
) -> Bool {
  sun_text_cluster_display_scalar_count(text, start, end) > 0
}

///|
/// Map a logical source boundary to the corresponding boundary in visual text.
/// The target is found from the logical cluster containing the character
/// before the boundary. Visible clusters are grouped into contiguous visual
/// level blocks: every earlier block contributes its full scalar length, and
/// inside the target block even-level clusters contribute through their source
/// end while odd-level clusters contribute from their source start. Directional
/// controls never render, so boundaries after control-only clusters anchor at
/// their visual position without adding display scalars, and clusters mixing
/// controls with display scalars contribute only the display scalars.
fn sun_text_visual_boundary_for_source(
  plan : @sun_text.BidiPlan,
  text : String,
  source_boundary : Int32,
) -> Int32 {
  let code_unit_boundary = sun_text_scalar_to_code_unit(text, source_boundary)
  let visual_clusters = plan.get_visual_clusters()
  guard visual_clusters.length() > 0 else { return 0 }
  let preceding = code_unit_boundary - 1
  let logical_clusters = plan.get_logical_clusters()
  let mut target_source_start = -1
  let mut target_source_end = -1
  let mut target_removed = false
  if preceding >= 0 {
    for cluster in logical_clusters {
      if preceding >= cluster.get_source_start() &&
        preceding < cluster.get_source_end() {
        target_source_start = cluster.get_source_start()
        target_source_end = cluster.get_source_end()
        target_removed = cluster.get_removed()
        break
      }
    }
  } else {
    for cluster in logical_clusters {
      if cluster.get_source_start() == 0 {
        target_source_start = cluster.get_source_start()
        target_source_end = cluster.get_source_end()
        target_removed = cluster.get_removed()
        break
      }
    }
  }
  guard target_source_start >= 0 else { return 0 }
  let mut target_visual_index = -1
  for cluster in visual_clusters {
    if cluster.get_source_start() == target_source_start &&
      cluster.get_source_end() == target_source_end {
      target_visual_index = cluster.get_visual_index()
      break
    }
  }
  guard target_visual_index >= 0 else { return 0 }
  let target_has_display = !target_removed &&
    sun_text_cluster_has_display(text, target_source_start, target_source_end)
  if !target_has_display {
    let mut offset = 0
    for cluster in visual_clusters {
      if sun_text_cluster_has_display(
          text,
          cluster.get_source_start(),
          cluster.get_source_end(),
        ) &&
        cluster.get_visual_index() < target_visual_index {
        offset += sun_text_cluster_display_scalar_count(
          text,
          cluster.get_source_start(),
          cluster.get_source_end(),
        )
      }
    }
    return offset
  }
  let visible : Array[@sun_text.BidiVisualCluster] = []
  let mut target_visible_index = -1
  for cluster in visual_clusters {
    if !sun_text_cluster_has_display(
        text,
        cluster.get_source_start(),
        cluster.get_source_end(),
      ) {
      continue
    }
    if cluster.get_visual_index() == target_visual_index {
      target_visible_index = visible.length()
    }
    visible.push(cluster)
  }
  guard target_visible_index >= 0 else { return 0 }
  let target_level = visible[target_visible_index].get_level()
  let mut block_start = target_visible_index
  while block_start > 0 && visible[block_start - 1].get_level() == target_level {
    block_start = block_start - 1
  }
  let mut block_end = target_visible_index + 1
  while block_end < visible.length() &&
        visible[block_end].get_level() == target_level {
    block_end = block_end + 1
  }
  let mut offset = 0
  for visible_index in 0..<block_start {
    let cluster = visible[visible_index]
    offset += sun_text_cluster_display_scalar_count(
      text,
      cluster.get_source_start(),
      cluster.get_source_end(),
    )
  }
  for visible_index in block_start..<block_end {
    let cluster = visible[visible_index]
    let length = sun_text_cluster_display_scalar_count(
      text,
      cluster.get_source_start(),
      cluster.get_source_end(),
    )
    if cluster.get_direction() == @sun_text.TextDirection::left_to_right() {
      if cluster.get_source_end() <= code_unit_boundary {
        offset += length
      }
    } else if cluster.get_source_start() >= code_unit_boundary {
      offset += length
    }
  }
  offset
}

///|
fn sun_text_scalar_to_code_unit(text : String, scalar_index : Int32) -> Int32 {
  let target = scalar_index.max(0)
  let mut scalar = 0
  let mut cursor = 0
  while cursor < text.length() {
    if scalar >= target {
      return cursor
    }
    match text.get_char(cursor) {
      Some(_) => {
        cursor = sun_text_next_scalar_index(text, cursor)
        scalar = scalar + 1
      }
      None => cursor = cursor + 1
    }
  }
  text.length()
}

///|
fn sun_text_next_scalar_index(text : String, index : Int32) -> Int32 {
  let mut cursor = (index + 1).max(0)
  while cursor < text.length() {
    match text.get_char(cursor) {
      Some(_) => return cursor
      None => cursor = cursor + 1
    }
  }
  text.length()
}

///|
fn sun_text_segment_count(clusters : Array[String]) -> Int32 {
  if clusters.is_empty() {
    return 0
  }
  let mut count = 0
  let mut current_class = -1
  for cluster in clusters {
    let cluster_class = sun_text_segment_class(cluster)
    if count == 0 || cluster_class != current_class {
      count = count + 1
      current_class = cluster_class
    }
  }
  count
}

///|
fn sun_text_segment_class(cluster : String) -> Int32 {
  let representative = @render_common.representative_fallback_codepoint(
    cluster,
    skip_joiners=true,
  )
  if @render_common.codepoint_is_emoji_hint(representative) {
    1
  } else if @render_common.codepoint_is_cjk_ideograph(representative) ||
    @render_common.codepoint_is_kana(representative) {
    2
  } else if @render_common.codepoint_is_hangul_cluster_codepoint(representative) {
    3
  } else if sun_codepoint_is_hebrew_script(representative) ||
    sun_codepoint_is_arabic_script(representative) {
    4
  } else if representative < 0x0300 {
    0
  } else {
    5
  }
}

///|
fn sun_text_join_clusters(clusters : Array[String]) -> String {
  let chars : Array[Char] = []
  for cluster in clusters {
    for ch in cluster {
      chars.push(ch)
    }
  }
  String::from_array(chars)
}

///|
fn sun_text_cluster_arrays_equal(
  left : Array[String],
  right : Array[String],
) -> Bool {
  if left.length() != right.length() {
    return false
  }
  for index in 0..<left.length() {
    if left[index] != right[index] {
      return false
    }
  }
  true
}

///|
fn sun_stabilize_grapheme_cluster_caret_rects(
  text : String,
  caret_rects : Array[@core.Rect],
) -> Array[@core.Rect] {
  let boundaries = @core.TextGraphemeBoundaries::new(text~)
  let stabilized = caret_rects.copy()
  for index in 0..<stabilized.length() {
    let nearest = boundaries.nearest_boundary(index)
    if nearest >= 0 && nearest < caret_rects.length() {
      stabilized[index] = caret_rects[nearest]
    }
  }
  stabilized
}

///|
/// Cached per-run text layout: the resolved face stack, the wrapped line plan,
/// and the single-line metric span. Static UI text is laid out identically on
/// every frame, so re-running fallback planning and width measurement per frame
/// is pure waste; the cache entry is keyed by the font identity, the wrapping
/// width, and the text.
priv struct SunTextRunEntry {
  faces : Array[@sun_text.FontFace]
  plan : SunTextLinePlan
  metric_span : Double
}

///|
fn sun_text_run_cache_key(
  run : @core.TextRun,
  config : @sun_text.LayoutConfig,
) -> String {
  "sun:text-run:" +
  run.font.to_json().stringify() +
  ":max:" +
  config.max_width.to_string() +
  ":" +
  run.text
}

///|
fn SunRasterRenderer::sun_text_run_entry(
  self : SunRasterRenderer,
  run : @core.TextRun,
  config : @sun_text.LayoutConfig,
) -> SunTextRunEntry {
  let key = sun_text_run_cache_key(run, config)
  match self.text_run_cache.get(key) {
    Some(entry) => entry
    None => {
      let mut faces = self.resolved_faces(run.font)
      // The first run with codepoints no registered face covers reads a
      // system CJK fallback face once and re-resolves. Registration clears
      // this cache, so the re-resolved faces build the cached entry.
      if !self.cjk_fallback_attempted &&
        @sun_text.plan_font_fallback(faces, run.text).get_missing_char_count() >
        0 {
        self.cjk_fallback_attempted = true
        if self.register_platform_cjk_fallback() {
          faces = self.resolved_faces(run.font)
        }
      }
      let entry = {
        faces,
        plan: sun_text_line_plan(faces, run.text, config),
        metric_span: sun_text_metric_span(faces, config),
      }
      if self.text_run_cache.length() >= sun_text_run_cache_capacity {
        if self.text_run_cache_order.length() > 0 {
          let oldest = self.text_run_cache_order.remove(0)
          self.text_run_cache.remove(oldest)
        }
      }
      self.text_run_cache[key] = entry
      self.text_run_cache_order.push(key)
      entry
    }
  }
}

///|
/// A text-run entry owns the resolved face stack and wrapped line plan but no
/// pixel buffers. 512 entries retain static UI text while bounding the
/// unbounded-growth path; an eviction only costs a re-layout, never quality.
let sun_text_run_cache_capacity : Int32 = 512
