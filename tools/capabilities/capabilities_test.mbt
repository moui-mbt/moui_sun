///|
/// The capability catalog is the release-facing contract for the external
/// Sun lab. Keep every feature explicit so a new renderer feature cannot be
/// added without deciding its status here.
fn expected_capabilities() -> Array[
  (@render.RendererFeature, @render.RendererFeatureStatus),
] {
  [
    (@render.RendererFeature::Rect, @render.RendererFeatureStatus::Supported),
    (
      @render.RendererFeature::RoundedRect,
      @render.RendererFeatureStatus::Supported,
    ),
    (
      @render.RendererFeature::Gradient,
      @render.RendererFeatureStatus::Supported,
    ),
    (@render.RendererFeature::Shadow, @render.RendererFeatureStatus::Supported),
    (@render.RendererFeature::Text, @render.RendererFeatureStatus::Supported),
    (@render.RendererFeature::Image, @render.RendererFeatureStatus::Supported),
    (@render.RendererFeature::Clip, @render.RendererFeatureStatus::Supported),
    (
      @render.RendererFeature::Transform,
      @render.RendererFeatureStatus::Supported,
    ),
    (@render.RendererFeature::Opacity, @render.RendererFeatureStatus::Supported),
    (
      @render.RendererFeature::LayerCompositing,
      @render.RendererFeatureStatus::Supported,
    ),
    (
      @render.RendererFeature::BlendMode,
      @render.RendererFeatureStatus::Supported,
    ),
    (
      @render.RendererFeature::FilterEffect,
      @render.RendererFeatureStatus::Supported,
    ),
    (
      @render.RendererFeature::PathVector,
      @render.RendererFeatureStatus::Supported,
    ),
    (
      @render.RendererFeature::ShaderEffect,
      @render.RendererFeatureStatus::Supported,
    ),
    (
      @render.RendererFeature::TextShaping,
      @render.RendererFeatureStatus::Partial,
    ),
    (@render.RendererFeature::EmojiText, @render.RendererFeatureStatus::Partial),
    (
      @render.RendererFeature::AsyncImage,
      @render.RendererFeatureStatus::Supported,
    ),
  ]
}

///|
test "sun capability catalog is complete and uses the owned labels" {
  let capabilities = @sun.sun_feature_capabilities()
  assert_eq(capabilities.length(), 17)
  for capability in capabilities {
    assert_eq(capability.provider_id, "sun-raster")
    assert_eq(capability.backend, @render.RendererBackendKind::SunRasterNative)
  }
  for expected in expected_capabilities() {
    let mut found = false
    for capability in capabilities {
      if capability.feature == expected.0 && capability.status == expected.1 {
        found = true
      }
    }
    assert_true(found)
  }
}
