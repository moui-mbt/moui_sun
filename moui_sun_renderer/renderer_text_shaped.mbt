///|
/// Result of laying out a single-line text run from a supplied shaped run.
/// `applied=false` means the shaped run was rejected by renderer bounds and the
/// existing measured fallback layout was returned unchanged.
#derive(Eq, Debug)
pub(all) struct SunShapedTextLayout {
  backend : String
  applied : Bool
  fallback_reason : String
  measure : @core.TextLayoutResult
  paragraph : @core.TextParagraphLayoutResult
  anchor : @shaping.ShapingAnchorGeometry?
}

///|
pub extend SunShapedTextLayout with Debug::{to_repr}

///|
pub extend SunShapedTextLayout with Eq::{not_equal, equal}

///|
fn sun_shaped_text_contains_line_break(text : String) -> Bool {
  for ch in text {
    if ch == '\n' || ch == '\r' {
      return true
    }
  }
  false
}

///|
/// Return an explicit SKIP reason when the supplied run cannot be consumed as
/// a single-line shaped layout. Empty string means the run is applicable.
fn sun_shaped_run_rejection_reason(
  faces : Array[@sun_text.FontFace],
  input : @core.TextLayoutInput,
  run : @shaping.ShapedRun,
) -> String {
  let text = input.text
  if text.length() > @shaping.max_shaping_text_utf16 {
    return "SKIP: shaped text exceeds 4096 UTF-16 units"
  }
  if sun_shaped_text_contains_line_break(text) {
    return "SKIP: shaped renderer consumption is single-line; line breaks use the existing fallback layout"
  }
  if run.glyph_count() > @shaping.max_shaping_glyphs {
    return "SKIP: shaped run exceeds 4096 glyphs"
  }
  if !run.total_advance.is_finite() || run.total_advance < 0.0 {
    return "SKIP: shaped run total advance is non-finite or negative"
  }
  let mut advance_sum = 0.0
  for glyph in run.get_glyphs() {
    if glyph.glyph_id < 0 {
      return "SKIP: shaped glyph id is negative"
    }
    if glyph.cluster_offset < 0 || glyph.cluster_offset > text.length() {
      return "SKIP: shaped cluster offset is outside source text"
    }
    if !glyph.x_advance.is_finite() ||
      !glyph.y_advance.is_finite() ||
      !glyph.x_offset.is_finite() ||
      !glyph.y_offset.is_finite() {
      return "SKIP: shaped glyph metrics are non-finite"
    }
    advance_sum = advance_sum + glyph.x_advance
  }
  if (run.total_advance - advance_sum).abs() > 0.01 {
    return "SKIP: shaped total advance is inconsistent with glyph advances"
  }
  match input.max_width {
    Some(max_width) =>
      if max_width > 0.0 && run.total_advance > max_width {
        return "SKIP: shaped advance exceeds max width; wrapped layout uses the existing fallback"
      }
    None => ()
  }
  match run.get_metrics() {
    Absent(_) =>
      if faces.is_empty() {
        return "SKIP: shaped metrics are absent and no font face supplies fallback line metrics"
      }
    Present(_, _) => ()
  }
  ""
}

///|
fn sun_shaped_layout_metrics(
  faces : Array[@sun_text.FontFace],
  config : @sun_text.LayoutConfig,
  metrics : @shaping.ShapingMetrics,
) -> (Double, Double) {
  match metrics {
    Present(ascent, descent) => (ascent, (ascent + descent).max(1.0))
    Absent(_) =>
      (
        sun_text_baseline_for_faces(faces, config),
        sun_text_metric_span(faces, config),
      )
  }
}

///|
/// Lay out one shaped run and return both the registry text layout results and
/// the bounded anchor geometry used to produce them. No shaped run supplied
/// elsewhere keeps the existing fallback layout path untouched.
pub fn SunRasterRenderer::shaped_text_layout(
  self : SunRasterRenderer,
  input : @core.TextLayoutInput,
  run : @shaping.ShapedRun,
) -> SunShapedTextLayout {
  let faces = self.resolved_faces(input.font)
  let reason = sun_shaped_run_rejection_reason(faces, input, run)
  let backend = run.get_backend().label()
  if reason != "" {
    let measure = self.measure_text_layout(input)
    let paragraph = self.paragraph_layout_result(input)
    return {
      backend,
      applied: false,
      fallback_reason: reason,
      measure,
      paragraph,
      anchor: None,
    }
  }
  let config = sun_text_layout_config(
    input.font,
    input.max_width.unwrap_or(1000000000.0),
  )
  let anchor = @shaping.shaping_anchor_geometry(input.text, run)
  let carets = anchor.get_carets()
  let total_advance = anchor.get_total_advance()
  let (baseline, box_height) = sun_shaped_layout_metrics(
    faces,
    config,
    anchor.get_metrics(),
  )
  let width = total_advance.min(input.max_width.unwrap_or(total_advance))
  let caret_positions : Array[Double] = []
  let caret_rects : Array[@core.Rect] = []
  for caret in carets {
    caret_positions.push(caret.get_x().min(width))
    caret_rects.push(
      @core.Rect::new(
        x=caret.get_x().min(width),
        y=0.0,
        width=1.0,
        height=box_height,
      ),
    )
  }
  let measure : @core.TextLayoutResult = {
    size: @core.Size::new(width~, height=box_height),
    baseline,
    caret_positions,
  }
  let base_visual_order = sun_text_visual_order_metadata(input.text)
  let visual_order : @core.TextParagraphVisualOrderMetadata = {
    logical_text: base_visual_order.logical_text,
    visual_text: base_visual_order.visual_text,
    logical_cluster_count: base_visual_order.logical_cluster_count,
    visual_cluster_count: base_visual_order.visual_cluster_count,
    segment_count: base_visual_order.segment_count,
    glyph_count: run.glyph_count(),
    visual_order_differs: base_visual_order.visual_order_differs,
    bidi_visual_order_ready: base_visual_order.bidi_visual_order_ready,
  }
  let line : @core.TextParagraphLineMetrics = {
    line_index: 0,
    text_range: @core.TextRange::new(start=0, end=input.text.length()),
    origin: @core.Point::new(x=0.0, y=0.0),
    size: @core.Size::new(width~, height=box_height),
    baseline,
  }
  let paragraph : @core.TextParagraphLayoutResult = {
    text: input.text,
    size: @core.Size::new(width~, height=box_height),
    baseline,
    lines: [line],
    caret_rects,
    visual_order,
    metadata: {
      text_system_id: "sun-raster-shaped-text-system",
      paragraph_layout_available: true,
      line_metrics_available: true,
      selection_rects_available: true,
      hit_test_available: true,
      native_paragraph_ready: false,
      bidi_visual_order_ready: visual_order.bidi_visual_order_ready,
    },
  }
  {
    backend,
    applied: true,
    fallback_reason: "",
    measure,
    paragraph,
    anchor: Some(anchor),
  }
}

///|
/// Measure text while consuming a supplied shaped run when it is applicable.
pub fn SunRasterRenderer::measure_text_layout_with_shaped_run(
  self : SunRasterRenderer,
  input : @core.TextLayoutInput,
  run : @shaping.ShapedRun,
) -> @core.TextLayoutResult {
  self.shaped_text_layout(input, run).measure
}

///|
/// Paragraph layout for a supplied shaped run, including caret rects used by
/// selection and hit-test geometry.
pub fn SunRasterRenderer::paragraph_layout_with_shaped_run(
  self : SunRasterRenderer,
  input : @core.TextLayoutInput,
  run : @shaping.ShapedRun,
) -> @core.TextParagraphLayoutResult {
  self.shaped_text_layout(input, run).paragraph
}

///|
/// Expose the shaped anchor geometry (spans, glyph placements, carets) when the
/// supplied run is applicable; None means the renderer rejected it and used the
/// existing fallback layout.
pub fn SunRasterRenderer::shaped_text_anchor_geometry(
  self : SunRasterRenderer,
  input : @core.TextLayoutInput,
  run : @shaping.ShapedRun,
) -> @shaping.ShapingAnchorGeometry? {
  self.shaped_text_layout(input, run).anchor
}

///|
/// Build a registry TextSystem whose measure and paragraph hooks consume the
/// supplied shaped run. Runs that exceed renderer bounds fall back honestly to
/// the existing font-metric layout.
pub fn SunRasterRenderer::shaped_text_system(
  self : SunRasterRenderer,
  run : @shaping.ShapedRun,
) -> @core.TextSystem {
  let cache_id = "sun-raster-shaped-text-system:" + run.get_digest()
  @core.TextSystem::new(
    id=cache_id,
    measure=input => self.shaped_text_layout(input, run).measure,
    paragraph_layout=Some(input => {
      self.text_paragraph_cache.layout_paragraph(cache_id, input, input => {
        self.shaped_text_layout(input, run).paragraph
      })
    }),
    register_font_data=(family, data) => {
      self.register_font_family_data(family, data)
      self.text_paragraph_cache.register_font_data()
    },
  )
}
