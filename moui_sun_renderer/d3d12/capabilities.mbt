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
    Shadow
    | Text
    | Image
    | LayerCompositing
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
      "The offscreen D3D12 proof clears an R8G8B8A8 target, draws an axis-aligned rectangle through the shared visual wire geometry, and copies pixels back from a GPU readback buffer. The Windows smoke asserts representative pixels."
    RoundedRect =>
      "The shared Metal wire geometry and HLSL visual shader draw a rounded rectangle; the Windows smoke asserts its centre and a clear corner."
    Gradient =>
      "Two-stop linear/radial fill brushes use the shared wire fields; the legacy Windows smoke paints both and samples endpoints, and pre-device tests accept the shared `fill_rounded_rect_brush_solid`/`_linear`/`_radial` fixtures pending observed Windows runtime checksums. Multi-stop linear/radial and conic `StopsGradient` payloads are rejected by the gate and take the one-shot CPU fallback."
    Clip =>
      "Rectangular clips are lowered into the shared per-item scissor path before D3D12 submission, and pre-device gate/proof tests accept the shared `rect_clip` and `clip_under_transform` fixtures. Windows runtime pixel evidence for those features and for rounded/path clips is still pending; rounded/path clips are rejected and take the one-shot CPU fallback."
    Transform =>
      "The shared geometry walk evaluates affine transforms before upload, and pre-device tests accept the shared `affine_transform` and `nested_opacity_transform` fixtures. Remaining: observed Windows runtime checksums, rotated/skewed/non-uniform-scale coverage, and CPU parity."
    Opacity =>
      "Opacity multiplies into the shared premultiplied vertex colour, and pre-device tests accept the shared `opacity_nested` and `nested_opacity_transform` fixtures. Remaining: observed Windows runtime checksums, layer/group opacity, overlapping self-draw blending, and CPU parity."
    _ => {
      let remaining = match feature {
        Image =>
          "Windows runtime evidence for the internal proof-only `texture_composite` RGBA8 upload/composite path, plus public image decoding, atlas/cache lifecycle, transformed texture draws, and platform evidence"
        _ => "Windows runtime evidence and full CPU parity"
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
