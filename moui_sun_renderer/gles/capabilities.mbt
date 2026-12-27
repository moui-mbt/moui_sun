///|
/// Capability status for the currently evidenced GLES subset. Rows outside
/// the shared offscreen proof stay `Gap` or `Partial`; they are not inferred
/// from the CPU or Metal implementations.
fn sun_gles_feature_status(
  feature : @render.RendererFeature,
) -> @render.RendererFeatureStatus {
  match feature {
    @render.RendererFeature::Rect => Supported
    RoundedRect => Supported
    Gradient => Supported
    Clip => Partial
    Transform => Partial
    Opacity => Partial
    Image => Partial
    Text => Partial
    Shadow => Partial
    LayerCompositing
    | BlendMode
    | FilterEffect
    | PathVector
    | ShaderEffect
    | TextShaping
    | EmojiText
    | AsyncImage => Gap
  }
}

///|
fn sun_gles_feature_note(feature : @render.RendererFeature) -> String {
  match feature {
    @render.RendererFeature::Rect =>
      "Offscreen GLES proof draws a clear and filled rectangle and reads RGBA8 back through glReadPixels. The deterministic GLES smoke checks a rect, rounded rect, linear gradient, and radial gradient scene."
    RoundedRect =>
      "The shared Metal wire geometry feeds the GLES visual shader; the deterministic GLES smoke asserts a rounded rect's centre and a clear corner."
    Gradient =>
      "Solid and two-stop linear/radial `FillRoundedRectBrush`/`StrokeRoundedRectBrush` payloads use the shared wire fields and are proved by the offscreen brush fixtures (`fill_rounded_rect_brush_solid`/`_linear`/`_radial`, `stroke_rounded_rect_brush_solid`/`_linear`/`_radial`); the legacy smoke also paints linear and radial rounded-rect gradients and samples representative pixels. Multi-stop linear/radial and conic `StopsGradient` payloads are rejected by the gate and take the one-shot CPU fallback. Remaining: CPU parity and broader gradient geometry."
    Clip =>
      "Rectangular clips, including nested clips and a clip pushed under a transform, are lowered into the per-item scissor path and proved by the shared offscreen fixtures `rect_clip` and `clip_under_transform` with repeat-identical FNV-1a64 checksums. Rounded and path clips are rejected by the gate and take the one-shot CPU fallback. Remaining: rounded/path clip evidence and CPU parity."
    Transform =>
      "The shared geometry walk evaluates affine transforms before upload, and the offscreen fixtures `clip_under_transform`, `affine_transform`, and `nested_opacity_transform` prove transformed draws and popped restores with repeat-identical checksums. Remaining: rotated/skewed/non-uniform-scale cases and CPU parity."
    Opacity =>
      "Opacity multiplies into the shared premultiplied vertex colour; the offscreen fixtures `opacity_nested` and `nested_opacity_transform` prove nested opacity and nested opacity under transform with repeat-identical checksums. Remaining: layer/group opacity, overlapping self-draw blending, and CPU parity."
    Image =>
      "A single `DrawImage` run over the visual subset is decoded to tightly packed RGBA8 (PNG/BMP/JPEG) and lowered through the shared texture wire into one native texture upload; the shared `draw_image_stretch` fixture proves the four-quadrant PNG at 64x64 with repeat-identical FNV-1a64 checksums. The internal proof-only `texture_composite` path remains available. Remaining: multiple images per frame, atlas/cache lifecycle, async delivery, and CPU parity."
    Text =>
      "A single `DrawText` run over the visual subset is laid out and rasterized by the injected text engine into one 1024x1024 RGBA8 coverage atlas page and lowered through the shared text wire into pipeline-1 glyph quads; the shared `draw_text_glyph_atlas` fixture proves ink placement, clip scissor and vertex opacity with repeat-identical FNV-1a64 checksums. Remaining: full shaping, emoji/colour glyphs, multiple runs and multiple atlas pages, atlas/cache lifecycle, and CPU parity."
    Shadow =>
      "A single `DrawShadow` over the visual subset is lowered by the shared wire to one mode-2 quad grown by 3*sigma + spread, and the visual shader evaluates the Gaussian tail over the inner rounded-rect distance field; the shared `shadow` fixture proves the profile (near-saturated inside, about half-covered at the shape edge, a faint one-sigma tail, nearly clear three sigma out) at 64x64 with repeat-identical FNV-1a64 checksums. Remaining: offset/spread sweep, rotated/skewed/non-uniform-scale shadows, CPU parity, and hardware GPU evidence."
    _ => {
      let remaining = match feature {
        Image =>
          "multiple images per frame, atlas/cache lifecycle, async delivery, and CPU parity"
        Text =>
          "full shaping, emoji/colour glyphs, multiple runs and multiple atlas pages, atlas/cache lifecycle, and CPU parity"
        Shadow =>
          "offset/spread sweep, rotated/skewed/non-uniform-scale shadows, CPU parity, and hardware GPU evidence"
        _ => "platform evidence and full CPU parity"
      }
      "Not implemented in the public GLES pass: " +
      feature.label() +
      " is rejected by the backend and routed to CPU once. Remaining: " +
      remaining
    }
  }
}

///|
pub fn sun_gles_feature_capabilities() -> Array[
  @render.RendererBackendFeatureCapability,
] {
  let features = [
    @render.RendererFeature::Rect,
    RoundedRect,
    Gradient,
    Shadow,
    Text,
    Image,
    Clip,
    Transform,
    Opacity,
    LayerCompositing,
    BlendMode,
    FilterEffect,
    PathVector,
    ShaderEffect,
    TextShaping,
    EmojiText,
    AsyncImage,
  ]
  features.map(feature => {
    @render.RendererBackendFeatureCapability::new(
      provider_id="sun-raster",
      feature~,
      backend=NativeDirectGpu,
      status=sun_gles_feature_status(feature),
      note=sun_gles_feature_note(feature),
    )
  })
}
