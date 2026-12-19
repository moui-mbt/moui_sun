///|
/// Capability status for the currently evidenced D3D12 subset. Rows outside
/// the visual rect/rounded/gradient proof stay `Gap`; they are not inferred
/// from CPU or Metal.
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
      "Linear and radial two-stop brushes use the same wire fields as Metal and Vulkan; the Windows smoke paints both and samples their endpoints."
    Clip =>
      "Rectangular clips are lowered into the shared per-item scissor path before D3D12 submission. This backend has no evidence yet for rounded or path clips, which trigger the one-shot CPU fallback."
    Transform =>
      "The shared geometry walk evaluates affine transforms on the CPU before upload, so transformed visual vertices use the same path. Remaining: no end-to-end transformed D3D12 scene checksum yet."
    Opacity =>
      "Opacity multiplies into the shared premultiplied vertex colour. Remaining: no D3D12-specific nested-opacity pixel probe yet."
    _ =>
      "Not implemented in the first D3D12 proof: " +
      feature.label() +
      " is rejected by the backend and routed to CPU once. Remaining: a texture/atlas/composite pass and platform evidence."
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
