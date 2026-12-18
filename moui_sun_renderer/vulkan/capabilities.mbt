///|
/// Capability status for the currently evidenced Vulkan subset. Rows outside
/// the visual rect/rounded/gradient proof stay `Gap`; they are not inferred
/// from the CPU or Metal implementations.
fn sun_vulkan_feature_status(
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
fn sun_vulkan_feature_note(feature : @render.RendererFeature) -> String {
  match feature {
    @render.RendererFeature::Rect =>
      "Offscreen Vulkan proof draws a clear and filled rectangle and reads RGBA8 back through a host-visible buffer. The deterministic Vulkan smoke checks a rect plus rounded rect plus gradient scene."
    RoundedRect =>
      "The shared Metal wire geometry feeds the Vulkan visual shader; the deterministic Vulkan smoke asserts a rounded rect's centre and a clear corner."
    Gradient =>
      "Linear/radial two-stop brushes use the same wire fields as Metal; the deterministic Vulkan smoke paints a rounded-rect linear gradient and samples its endpoints."
    Clip =>
      "Rectangular clips are lowered into the same per-item scissor path by the shared Metal geometry walk. This backend has no evidence yet for rounded or path clips, which trigger the one-shot CPU fallback. Remaining: rounded/path clip evidence and a parity image against CPU."
    Transform =>
      "The shared geometry walk evaluates affine transforms on the CPU before upload, so transformed visual vertices use the same path. Remaining: no end-to-end transformed Vulkan scene checksum yet."
    Opacity =>
      "Opacity multiplies into the shared premultiplied vertex colour. Remaining: no Vulkan-specific nested-opacity pixel probe yet."
    _ =>
      "Not implemented in the first Vulkan proof: " +
      feature.label() +
      " is rejected by the backend and routed to CPU once. Remaining: a texture/atlas/composite pass and platform evidence."
  }
}

///|
pub fn sun_vulkan_feature_capabilities() -> Array[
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
      status=sun_vulkan_feature_status(feature),
      note=sun_vulkan_feature_note(feature),
    )
  })
}
