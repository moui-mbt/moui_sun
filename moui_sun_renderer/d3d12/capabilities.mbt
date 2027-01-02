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
      "The shared Metal wire geometry and HLSL visual shader draw a rounded rectangle; the legacy Windows smoke asserts its centre and a clear corner, and Windows CI observed the shared `fill_rounded_rect` and brush fixtures with repeat-identical checksums. The current gate accepts `StrokeRect`, `StrokeRoundedRect`, and brush strokes with solid or two-stop linear/radial brushes, lowering strokes to mode 1 and subtracting the inset inner box from the rounded-box SDF ring; multi-stop/conic brush strokes remain rejected. It also accepts the shared `affine_rotation_skew_rounded_stroke_shadow` fixture (128x128, 14 probes: rigid 3-4-5 rotation over `FillRoundedRect`, skew over solid `StrokeRoundedRect`, non-uniform scale over `DrawShadow`, and popped restore); PR #187's fresh Windows WARP run 53198717736 (artifact 18425512873) observed 2959 non-clear pixels, 14 probes, and repeat-identical FNV-1a64 `2422869317474440138`. Remaining: rounded clips, transformed text/image/layers/filters/paths, CPU parity, and hardware GPU evidence."
    Gradient =>
      "Two-stop linear/radial fill and stroke brushes use the shared wire fields; the legacy Windows smoke paints both and samples endpoints, and Windows CI observed the shared `fill_rounded_rect_brush_solid`/`_linear`/`_radial` fixtures with repeat-identical checksums. Solid and two-stop linear/radial brush strokes are gate-accepted and use the HLSL mode-1 stroke branch; multi-stop linear/radial and conic `StopsGradient` payloads are rejected by the gate and take the one-shot CPU fallback. PR #187's fresh Windows WARP run 53198717736 (artifact 18425512873) observed the shared affine rounded/stroke/shadow fixture repeat-identically at 2959 non-clear pixels, 14 probes, and FNV-1a64 `2422869317474440138`."
    Clip =>
      "Rectangular clips are lowered into the shared per-item scissor path before D3D12 submission, and Windows CI observed the shared `rect_clip` and `clip_under_transform` fixtures with repeat-identical checksums. Rounded and path clips remain rejected and take the one-shot CPU fallback."
    Transform =>
      "The shared geometry walk evaluates affine transforms before upload, and Windows CI observed the shared `affine_transform` and `nested_opacity_transform` fixtures with repeat-identical checksums. The D3D12 command gate accepts `affine_rotation_skew_rect`, and its smoke renders the fixture twice when an adapter exists, checks the rigid-rotation, skew, non-uniform-scale, outside-clear, and popped-restore probes, and emits non-clear pixels, matching FNV-1a64 checksums, repeat identity, and 11 probe counters. On this Linux host the portable shim emitted `SKIP: D3D12 loader or shader compiler missing: D3D12 loader missing (portable shim)`, so Windows runtime observation of the `affine_rotation_skew_rect` fixture remains pending. The current gate also accepts the shared `affine_rotation_skew_rounded_stroke_shadow` fixture (128x128, 14 probes) covering bounded rigid rotation (3-4-5) over `FillRoundedRect`, skew over solid `StrokeRoundedRect`, non-uniform scale (`sx=2`, `sy=1/2`) over `DrawShadow`, and a popped untransformed `FillRect` restore; PR #187's fresh Windows WARP run 53198717736 (artifact 18425512873) observed it repeat-identically at 2959 non-clear pixels, 14 probes, and FNV-1a64 `2422869317474440138`. Remaining: rotated/skewed brush strokes, length-valued rounded-rect/stroke/shadow cases, layer/filter/path/text/image interactions under transforms, CPU parity, and hardware GPU evidence."
    Opacity =>
      "Opacity multiplies into the shared premultiplied vertex colour, and Windows CI observed the shared `opacity_nested` and `nested_opacity_transform` fixtures with repeat-identical checksums. Remaining: layer/group opacity, overlapping self-draw blending, and CPU parity."
    Image =>
      "Bounded public `DrawImage` frames carry one or two distinct decoded RGBA8 images (PNG/BMP/JPEG) ordered into explicit native texture slots 0 and 1; placement/fit/crop, clip, opacity, and existing scope-stack semantics are preserved, and no run reuses another image's texture. The shared `draw_image_stretch` (one image, 64x64, 256 non-clear pixels) and `draw_image_two_stretch` (two images under overlap/clip/half opacity, 64x64, 384 non-clear pixels) fixtures are gated for the D3D12 proof and observed repeat-identically on WARP in PR CI run 52866660871 (Windows job 163661522973, artifact 18289495653), with checksums 10335227934734836773 and 2217747097984697381. The single-image fixture was also observed on WARP in Windows CI run 52182382860 (job 161362664626). A D3D12-local 64x64 `draw_image_transform` fixture draws one decoded RGBA8 quadrant PNG through public `DrawImage` under a non-identity affine `PushTransform`, checks five red/green/blue/yellow/clear probes, and was observed repeat-identically on WARP in CI run 53134774232 (Windows job 164539053064, artifact 18400595009) with 512 non-clear pixels, FNV-1a64 checksum 17444585789374368037, and counters 1/1/5. That bounded one-image affine fixture does not claim broad rotated/skewed/non-uniform transform parity, multi-image transforms, layer/path/filter interactions, atlas/cache lifecycle, async delivery, full transformed-texture parity, or full image parity; `transformedTextureDraws` remains false. More than two image runs, missing/undecodable sources, duplicate payloads, unsupported commands, host-owned pixels/overlays, and malformed wire records take the one-shot CPU fallback. The internal proof-only `texture_composite` path remains available. Remaining: broader transformed texture draws beyond the bounded affine fixture, atlas/cache lifecycle, async delivery, paths/layers/filters over images, full image parity, and CPU parity."
    Text =>
      "A single `DrawText` run over the visual subset is laid out and rasterized by the injected text engine into one 1024x1024 RGBA8 coverage atlas page and lowered through the shared text wire into pipeline-1 glyph quads; the shared `draw_text_glyph_atlas` fixture proves ink placement, clip scissor and vertex opacity with repeat-identical FNV-1a64 checksums when a D3D12 adapter is present. Remaining: full shaping, emoji/colour glyphs, multiple runs and multiple atlas pages, atlas/cache lifecycle, Windows runtime evidence for the new fixture, and CPU parity."
    Shadow =>
      "A single `DrawShadow` over the visual subset is lowered by the shared wire to one mode-2 quad grown by 3*sigma + spread, and the HLSL visual shader evaluates the Gaussian tail over the inner rounded-rect distance field; the shared `shadow` fixture proves the profile (near-saturated inside, about half-covered at the shape edge, a faint one-sigma tail, nearly clear three sigma out) at 64x64 with repeat-identical FNV-1a64 checksums when a D3D12 adapter is present. The current gate accepts the shared `affine_rotation_skew_rounded_stroke_shadow` fixture's non-uniform-scaled (`sx=2`, `sy=1/2`) `DrawShadow` with radius 4, blur 2, and spread 1; PR #187's fresh Windows WARP run 53198717736 (artifact 18425512873) observed the fixture repeat-identically at 2959 non-clear pixels, 14 probes, and FNV-1a64 `2422869317474440138`. Remaining: offset/spread sweep, rotated/skewed shadows, transformed shadow interactions with layers/filters/text/images, CPU parity, and hardware GPU evidence."
    _ => {
      let remaining = match feature {
        Image =>
          "images beyond the bounded two-image limit, broader transformed texture draws beyond the bounded affine fixture, atlas/cache lifecycle, async delivery, paths/layers/filters over images, full image parity, and CPU parity"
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
