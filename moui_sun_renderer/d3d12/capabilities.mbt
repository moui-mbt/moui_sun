///|
/// Capability status for the currently evidenced D3D12 subset. Rows outside
/// the offscreen proof stay `Gap` or `Partial`; they are not inferred from CPU
/// or Metal.
fn sun_d3d12_feature_status(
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
fn sun_d3d12_feature_note(feature : @render.RendererFeature) -> String {
  match feature {
    @render.RendererFeature::Rect =>
      "The offscreen D3D12 proof clears an R8G8B8A8 target, draws an axis-aligned rectangle through the shared visual wire geometry, and copies pixels back from a GPU readback buffer. The legacy Windows smoke and the shared `fill_rect` fixture assert representative pixels with repeat-identical checksums."
    RoundedRect =>
      "The shared Metal wire geometry and HLSL visual shader draw a rounded rectangle; the legacy Windows smoke asserts its centre and a clear corner, and Windows CI observed the shared `fill_rounded_rect` and brush fixtures with repeat-identical checksums."
    Gradient =>
      "Two-stop linear/radial fill brushes use the shared wire fields; the legacy Windows smoke paints both and samples endpoints, and Windows CI observed the shared `fill_rounded_rect_brush_solid`/`_linear`/`_radial` fixtures with repeat-identical checksums. Multi-stop linear/radial and conic `StopsGradient` payloads are rejected by the gate and take the one-shot CPU fallback."
    Clip =>
      "Rectangular clips are lowered into the shared per-item scissor path before D3D12 submission, and Windows CI observed the shared `rect_clip` and `clip_under_transform` fixtures with repeat-identical checksums. Rounded and path clips remain rejected and take the one-shot CPU fallback."
    Transform =>
      "The shared geometry walk evaluates affine transforms before upload, and Windows CI observed the shared `affine_transform` and `nested_opacity_transform` fixtures with repeat-identical checksums. Remaining: rotated/skewed/non-uniform-scale coverage and CPU parity."
    Opacity =>
      "Opacity multiplies into the shared premultiplied vertex colour, and Windows CI observed the shared `opacity_nested` and `nested_opacity_transform` fixtures with repeat-identical checksums. Remaining: layer/group opacity, overlapping self-draw blending, and CPU parity."
    Image =>
      "A single `DrawImage` run over the visual subset is decoded to tightly packed RGBA8 (PNG/BMP/JPEG) and lowered through the shared texture wire into one native texture upload; the shared `draw_image_stretch` fixture is gated for the D3D12 proof and checks repeat-identical FNV-1a64 checksums when a D3D12 adapter is present. The proof-only `texture_composite` path remains available. Remaining: multiple images per frame, atlas/cache lifecycle, async delivery, Windows runtime evidence for the new fixture, and CPU parity."
    Text =>
      "A single `DrawText` run over the visual subset is laid out and rasterized by the injected text engine into one 1024x1024 RGBA8 coverage atlas page and lowered through the shared text wire into pipeline-1 glyph quads; the shared `draw_text_glyph_atlas` fixture proves ink placement, clip scissor and vertex opacity with repeat-identical FNV-1a64 checksums when a D3D12 adapter is present. Remaining: full shaping, emoji/colour glyphs, multiple runs and multiple atlas pages, atlas/cache lifecycle, Windows runtime evidence for the new fixture, and CPU parity."
    Shadow =>
      "A single `DrawShadow` over the visual subset is lowered by the shared wire to one mode-2 quad grown by 3*sigma + spread, and the HLSL visual shader evaluates the Gaussian tail over the inner rounded-rect distance field; the shared `shadow` fixture proves the profile (near-saturated inside, about half-covered at the shape edge, a faint one-sigma tail, nearly clear three sigma out) at 64x64 with repeat-identical FNV-1a64 checksums when a D3D12 adapter is present. Remaining: offset/spread sweep, rotated/skewed/non-uniform-scale shadows, CPU parity, and hardware GPU evidence."
    _ => {
      let remaining = match feature {
        Image =>
          "multiple images per frame, atlas/cache lifecycle, async delivery, Windows runtime evidence for the new fixture, and CPU parity"
        Text =>
          "full shaping, emoji/colour glyphs, multiple runs and multiple atlas pages, atlas/cache lifecycle, Windows runtime evidence for the new fixture, and CPU parity"
        _ => "full implementation, Windows runtime evidence, and CPU parity"
      }
      "Not implemented in the public D3D12 pass: " +
      feature.label() +
      " is rejected by the backend and routed to CPU once. Remaining: " +
      remaining
    }
  }
}

///|
pub fn sun_d3d12_feature_capabilities() -> Array[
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
      status=sun_d3d12_feature_status(feature),
      note=sun_d3d12_feature_note(feature),
    )
  })
}
