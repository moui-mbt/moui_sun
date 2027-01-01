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
      "The shared Metal wire geometry feeds the GLES visual shader; the deterministic GLES smoke asserts a rounded rect's centre and a clear corner. The shared `affine_rotation_skew_rounded_stroke_shadow` fixture (128x128, 14 probes) adds a 3-4-5 rigid rotation over `FillRoundedRect` with radius 10 and skew over solid `StrokeRoundedRect` with radius 6 and stroke width 4, plus a popped restore; the 2027-01-02 local llvmpipe run observed 2959 non-clear pixels, 14 probes, repeat-identical FNV-1a64 18292238825052761006. Remaining: rotated/skewed brush strokes, rounded clips, transformed text/image/layers/filters/paths, CPU parity, and hardware GPU evidence."
    Gradient =>
      "Solid and two-stop linear/radial `FillRoundedRectBrush`/`StrokeRoundedRectBrush` payloads use the shared wire fields and are proved by the offscreen brush fixtures (`fill_rounded_rect_brush_solid`/`_linear`/`_radial`, `stroke_rounded_rect_brush_solid`/`_linear`/`_radial`); the legacy smoke also paints linear and radial rounded-rect gradients and samples representative pixels. Multi-stop linear/radial and conic `StopsGradient` payloads are rejected by the gate and take the one-shot CPU fallback. Remaining: CPU parity and broader gradient geometry."
    Clip =>
      "Rectangular clips, including nested clips and a clip pushed under a transform, are lowered into the per-item scissor path and proved by the shared offscreen fixtures `rect_clip` and `clip_under_transform` with repeat-identical FNV-1a64 checksums. Rounded and path clips are rejected by the gate and take the one-shot CPU fallback. Remaining: rounded/path clip evidence and CPU parity."
    Transform =>
      "The shared geometry walk evaluates affine transforms before upload, and the offscreen fixtures `clip_under_transform`, `affine_transform`, and `nested_opacity_transform` prove transformed draws and popped restores with repeat-identical checksums. The shared `affine_rotation_skew_rounded_stroke_shadow` fixture (128x128, 14 probes) adds bounded rigid rotation (3-4-5) over `FillRoundedRect`, skew over solid `StrokeRoundedRect`, non-uniform scale (`sx=2`, `sy=1/2`) over `DrawShadow`, and a popped untransformed `FillRect` restore; the 2027-01-02 local llvmpipe run observed 2959 non-clear pixels, 14 probes, repeat-identical FNV-1a64 18292238825052761006. Remaining: rotated/skewed brush strokes, length-valued rounded clips, layer/filter/path/text/image interactions under transforms, CPU parity, and hardware GPU evidence."
    Opacity =>
      "Opacity multiplies into the shared premultiplied vertex colour; the offscreen fixtures `opacity_nested` and `nested_opacity_transform` prove nested opacity and nested opacity under transform with repeat-identical checksums. Remaining: layer/group opacity, overlapping self-draw blending, and CPU parity."
    Image =>
      "Bounded public `DrawImage` frames carry one or two distinct decoded RGBA8 images (PNG/BMP/JPEG) ordered into explicit native texture slots 0 and 1; placement/fit/crop, clip, opacity, and existing scope-stack semantics are preserved, and no run reuses another image's texture. The shared `draw_image_stretch` (one image, 64x64, 256 non-clear pixels) and `draw_image_two_stretch` (two images under overlap/clip/half opacity, 64x64, 384 non-clear pixels) fixtures pass repeat-identically on llvmpipe, with matching FNV-1a64 checksums 10335227934734836773 and 2217747097984697381. More than two image runs, missing/undecodable sources, duplicate payloads, unsupported commands, host-owned pixels/overlays, and malformed wire records take the one-shot CPU fallback. The internal proof-only `texture_composite` path remains available. Remaining: atlas/cache lifecycle, async delivery, transformed texture draws, paths/layers/filters over images, full image parity, and CPU parity."
    Text =>
      "A single `DrawText` run over the visual subset is laid out and rasterized by the injected text engine into one 1024x1024 RGBA8 coverage atlas page and lowered through the shared text wire into pipeline-1 glyph quads; the shared `draw_text_glyph_atlas` fixture proves ink placement, clip scissor and vertex opacity with repeat-identical FNV-1a64 checksums. Remaining: full shaping, emoji/colour glyphs, multiple runs and multiple atlas pages, atlas/cache lifecycle, and CPU parity."
    Shadow =>
      "A single `DrawShadow` over the visual subset is lowered by the shared wire to one mode-2 quad grown by 3*sigma + spread, and the visual shader evaluates the Gaussian tail over the inner rounded-rect distance field; the shared `shadow` fixture proves the profile (near-saturated inside, about half-covered at the shape edge, a faint one-sigma tail, nearly clear three sigma out) at 64x64 with repeat-identical FNV-1a64 checksums. The shared `affine_rotation_skew_rounded_stroke_shadow` fixture adds a non-uniform-scaled (`sx=2`, `sy=1/2`) `DrawShadow` with radius 4, blur 2, and spread 1, probing centre, shape edge, one-sigma tail, three-sigma clear, and outside-clear points; the 2027-01-02 local llvmpipe run observed 2959 non-clear pixels, 14 probes, repeat-identical FNV-1a64 18292238825052761006. Remaining: offset/spread sweep, rotated/skewed shadows, transformed shadow interactions with layers/filters/text/images, CPU parity, and hardware GPU evidence."
    _ => {
      let remaining = match feature {
        Image =>
          "images beyond the bounded two-image limit, atlas/cache lifecycle, async delivery, transformed texture draws, paths/layers/filters over images, full image parity, and CPU parity"
        Text =>
          "full shaping, emoji/colour glyphs, multiple runs and multiple atlas pages, atlas/cache lifecycle, and CPU parity"
        Shadow =>
          "offset/spread sweep, rotated/skewed shadows, transformed shadow interactions with layers/filters/text/images, CPU parity, and hardware GPU evidence"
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
