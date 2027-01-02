///|
/// Deterministic CPU/CoreText capability scenes for the iOS simulator proof.
///
/// Every scene is rendered through the Sun CPU raster renderer at 48x32
/// logical / scale 2 into a 96x64 physical top-down RGBA frame. Two fresh
/// renderers execute each scene so the report can assert checksum, pixel
/// probes, and repeated-render equality. These helpers only establish CPU
/// scene observations; the iOS runtime export adds CoreText execution and
/// the host-surface presentation metadata before formatting runtime evidence.

///|
priv struct IosCapabilitySceneDefinition {
  commands : Array[@core.DrawCommand]
  bg_red : Int32
  bg_green : Int32
  bg_blue : Int32
  bg_alpha : Int32
  probes : Array[(Int32, Int32)]
  font_family : String?
  font_bytes : Bytes?
  async_image : Bool
  passes : Int32
  needs_text_layout : Bool
  needs_emoji_diagnostic : Bool
}

///|
priv struct IosCapabilitySceneRender {
  frame : @moui_sun_renderer.SunPixelFrame
  unsupported_count : Int32
  cache_hit_count : Int32
  async_initial_frame : @moui_sun_renderer.SunPixelFrame?
  async_initial_probes : Array[IosCapabilityProbe]
  async_placeholder_probes : Array[IosCapabilityProbe]
  async_loading_observed : Bool
  async_loading_request_observed : Bool
  async_ready_observed : Bool
  async_completion_observed : Bool
  async_placeholder_stable_observed : Bool
  async_stale_completion_rejected_observed : Bool
  async_stale_wrong_source_rejected_observed : Bool
  async_stale_replay_rejected_observed : Bool
  async_token_replay_rejected_observed : Bool
  async_failed_completion_rejected_observed : Bool
  async_failed_before_load_rejected_observed : Bool
  async_initial_checksum : UInt64
  async_placeholder_checksum : UInt64
  async_ready_checksum : UInt64
  async_final_checksum : UInt64
  async_loading_records : Array[@render.ImageResourceRecord]
  async_placeholder_records : Array[@render.ImageResourceRecord]
  async_ready_records : Array[@render.ImageResourceRecord]
  async_final_records : Array[@render.ImageResourceRecord]
  layout_observed : Bool
  emoji_diagnostic_observed : Bool
}

///|
priv struct IosCapabilitySceneExecution {
  frame : @moui_sun_renderer.SunPixelFrame
  async_initial_frame : @moui_sun_renderer.SunPixelFrame?
  async_initial_probes : Array[IosCapabilityProbe]
  async_placeholder_probes : Array[IosCapabilityProbe]
  checksum : UInt64
  non_clear_pixels : Int32
  probes : Array[IosCapabilityProbe]
  unsupported_count : Int32
  cache_hit_count : Int32
  repeat_equal : Bool
  async_initial_repeat_equal : Bool
  async_initial_non_clear_pixels : Int32
  async_initial_center_probe : IosCapabilityProbe?
  async_loading_observed : Bool
  async_loading_request_observed : Bool
  async_ready_observed : Bool
  async_completion_observed : Bool
  async_placeholder_stable_observed : Bool
  async_stale_completion_rejected_observed : Bool
  async_stale_wrong_source_rejected_observed : Bool
  async_stale_replay_rejected_observed : Bool
  async_token_replay_rejected_observed : Bool
  async_failed_completion_rejected_observed : Bool
  async_failed_before_load_rejected_observed : Bool
  async_initial_checksum : UInt64
  async_placeholder_checksum : UInt64
  async_ready_checksum : UInt64
  async_final_checksum : UInt64
  async_initial_differs_from_final : Bool
  async_loading_records : Array[@render.ImageResourceRecord]
  async_placeholder_records : Array[@render.ImageResourceRecord]
  async_ready_records : Array[@render.ImageResourceRecord]
  async_final_records : Array[@render.ImageResourceRecord]
  layout_observed : Bool
  emoji_diagnostic_observed : Bool
}

///|
fn ios_capability_scene_metrics() -> @core.SurfaceMetrics {
  @core.SurfaceMetrics::from_logical(
    size=@core.Size::new(
      width=ios_capability_logical_width.to_double(),
      height=ios_capability_logical_height.to_double(),
    ),
    scale_factor=ios_capability_scale,
  )
}

///|
fn ios_capability_scene_rect(
  x : Double,
  y : Double,
  width : Double,
  height : Double,
) -> @core.Rect {
  @core.Rect::new(x~, y~, width~, height~)
}

///|
fn ios_capability_scene_rounded(
  x : Double,
  y : Double,
  width : Double,
  height : Double,
  radius : Double,
) -> @core.RoundedRect {
  @core.RoundedRect::new(
    rect=ios_capability_scene_rect(x, y, width, height),
    radius~,
  )
}

///|
fn ios_capability_scene_font_spec(family : String) -> @core.FontSpec {
  @core.FontSpec::new(
    families=@core.FontFamilyStack::new([@core.FontFamily::Name(family)]),
    size=10.0,
  )
}

///|
let ios_capability_scene_png_base64 : String = "iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAFElEQVR4nGP4z8DwH4Sh1H8G0gUALFAf4TOCTgoAAAAASUVORK5CYII="

///|
fn ios_capability_scene_png_source() -> String {
  "data:image/png;base64," + ios_capability_scene_png_base64
}

///|
fn ios_capability_scene_white() -> @core.Color {
  @core.Color::white()
}

///|
fn ios_capability_scene_text_font_family() -> String {
  "ios-capability-smoke"
}

///|
fn ios_capability_scene_emoji_font_family() -> String {
  "ios-capability-colr"
}

///|
fn ios_capability_scene_definition(
  id : String,
) -> IosCapabilitySceneDefinition? {
  match id {
    "Rect" =>
      Some({
        commands: [
          @core.DrawCommand::Clear(ios_capability_scene_white()),
          @core.DrawCommand::FillRect(
            ios_capability_scene_rect(4.0, 4.0, 20.0, 24.0),
            @core.Color::rgba(r=0.10, g=0.35, b=0.95, a=1.0),
          ),
          @core.DrawCommand::StrokeRect(
            ios_capability_scene_rect(28.0, 4.0, 16.0, 24.0),
            @core.Color::rgba(r=0.95, g=0.15, b=0.15, a=1.0),
            2.0,
          ),
        ],
        bg_red: 255,
        bg_green: 255,
        bg_blue: 255,
        bg_alpha: 255,
        probes: [(0, 0), (20, 32), (57, 24)],
        font_family: None,
        font_bytes: None,
        async_image: false,
        passes: 1,
        needs_text_layout: false,
        needs_emoji_diagnostic: false,
      })
    "RoundedRect" =>
      Some({
        commands: [
          @core.DrawCommand::Clear(ios_capability_scene_white()),
          @core.DrawCommand::FillRoundedRect(
            ios_capability_scene_rounded(3.0, 4.0, 20.0, 22.0, 5.0),
            @core.Color::rgba(r=0.15, g=0.75, b=0.30, a=1.0),
          ),
          @core.DrawCommand::StrokeRoundedRect(
            ios_capability_scene_rounded(27.0, 5.0, 16.0, 20.0, 4.0),
            @core.Color::rgba(r=0.90, g=0.25, b=0.15, a=1.0),
            2.0,
          ),
        ],
        bg_red: 255,
        bg_green: 255,
        bg_blue: 255,
        bg_alpha: 255,
        probes: [(0, 0), (26, 30), (70, 10), (6, 8)],
        font_family: None,
        font_bytes: None,
        async_image: false,
        passes: 1,
        needs_text_layout: false,
        needs_emoji_diagnostic: false,
      })
    "Gradient" =>
      Some({
        commands: [
          @core.DrawCommand::Clear(ios_capability_scene_white()),
          @core.DrawCommand::FillRoundedRectBrush(
            ios_capability_scene_rounded(3.0, 3.0, 42.0, 12.0, 2.0),
            @core.Brush::linear_gradient(
              start=@core.Point::new(x=3.0, y=9.0),
              end=@core.Point::new(x=45.0, y=9.0),
              start_color=@core.Color::rgba(r=0.98, g=0.10, b=0.10, a=1.0),
              end_color=@core.Color::rgba(r=0.05, g=0.15, b=0.98, a=1.0),
            ),
          ),
          @core.DrawCommand::FillRoundedRectBrush(
            ios_capability_scene_rounded(3.0, 19.0, 42.0, 10.0, 2.0),
            @core.Brush::radial_gradient(
              center=@core.Point::new(x=24.0, y=24.0),
              radius=10.0,
              center_color=@core.Color::rgba(r=0.95, g=0.95, b=0.95, a=1.0),
              edge_color=@core.Color::rgba(r=0.0, g=0.0, b=0.0, a=1.0),
            ),
          ),
        ],
        bg_red: 255,
        bg_green: 255,
        bg_blue: 255,
        bg_alpha: 255,
        probes: [(10, 18), (86, 18), (48, 48), (16, 44)],
        font_family: None,
        font_bytes: None,
        async_image: false,
        passes: 1,
        needs_text_layout: false,
        needs_emoji_diagnostic: false,
      })
    "Shadow" =>
      Some({
        commands: [
          @core.DrawCommand::Clear(ios_capability_scene_white()),
          @core.DrawCommand::DrawShadow(
            @core.ShadowSpec::new(
              rect=ios_capability_scene_rounded(10.0, 5.0, 26.0, 16.0, 3.0),
              color=@core.Color::rgba(r=0.0, g=0.0, b=0.0, a=0.5),
              offset=@core.Point::new(x=0.0, y=4.0),
              blur_radius=4.0,
              spread=0.0,
            ),
          ),
          @core.DrawCommand::FillRoundedRect(
            ios_capability_scene_rounded(10.0, 5.0, 26.0, 16.0, 3.0),
            @core.Color::rgba(r=0.15, g=0.45, b=0.90, a=1.0),
          ),
        ],
        bg_red: 255,
        bg_green: 255,
        bg_blue: 255,
        bg_alpha: 255,
        probes: [(4, 4), (46, 26), (46, 48)],
        font_family: None,
        font_bytes: None,
        async_image: false,
        passes: 1,
        needs_text_layout: false,
        needs_emoji_diagnostic: false,
      })
    "Text" =>
      Some({
        commands: [
          @core.DrawCommand::Clear(ios_capability_scene_white()),
          @core.DrawCommand::DrawText(
            @core.TextRun::new(
              text="AB",
              frame=ios_capability_scene_rect(2.0, 6.0, 40.0, 18.0),
              font=ios_capability_scene_font_spec(
                ios_capability_scene_text_font_family(),
              ),
              color=@core.Color::black(),
              align=@core.TextAlign::TextStart,
            ),
          ),
        ],
        bg_red: 255,
        bg_green: 255,
        bg_blue: 255,
        bg_alpha: 255,
        probes: [(12, 24), (30, 24), (80, 10)],
        font_family: Some(ios_capability_scene_text_font_family()),
        font_bytes: Some(@scene.smoke_font_bytes()),
        async_image: false,
        passes: 1,
        needs_text_layout: false,
        needs_emoji_diagnostic: false,
      })
    "Image" =>
      Some({
        commands: [
          @core.DrawCommand::Clear(ios_capability_scene_white()),
          @core.DrawCommand::DrawImage(
            @core.ImageRun::new(
              ios_capability_scene_png_source(),
              ios_capability_scene_rect(4.0, 4.0, 32.0, 20.0),
              fit=@core.ImageFit::Contain,
            ),
          ),
        ],
        bg_red: 255,
        bg_green: 255,
        bg_blue: 255,
        bg_alpha: 255,
        probes: [(4, 4), (14, 14), (20, 14), (24, 14)],
        font_family: None,
        font_bytes: None,
        async_image: false,
        passes: 1,
        needs_text_layout: false,
        needs_emoji_diagnostic: false,
      })
    "Clip" =>
      Some({
        commands: [
          @core.DrawCommand::Clear(ios_capability_scene_white()),
          @core.DrawCommand::PushClip(
            ios_capability_scene_rect(2.0, 3.0, 14.0, 10.0),
          ),
          @core.DrawCommand::FillRect(
            ios_capability_scene_rect(0.0, 0.0, 48.0, 32.0),
            @core.Color::rgba(r=0.10, g=0.35, b=0.95, a=1.0),
          ),
          @core.DrawCommand::PopClip,
          @core.DrawCommand::PushRoundedClip(
            ios_capability_scene_rounded(20.0, 3.0, 14.0, 12.0, 4.0),
          ),
          @core.DrawCommand::FillRect(
            ios_capability_scene_rect(0.0, 0.0, 48.0, 32.0),
            @core.Color::rgba(r=0.15, g=0.75, b=0.30, a=1.0),
          ),
          @core.DrawCommand::PopRoundedClip,
          @core.DrawCommand::PushPathClip(
            @core.PathSpec::new(verbs=[
              @core.PathVerb::MoveTo(@core.Point::new(x=36.0, y=6.0)),
              @core.PathVerb::LineTo(@core.Point::new(x=46.0, y=6.0)),
              @core.PathVerb::QuadTo(
                @core.Point::new(x=46.0, y=18.0),
                @core.Point::new(x=46.0, y=26.0),
              ),
              @core.PathVerb::CubicTo(
                @core.Point::new(x=40.0, y=26.0),
                @core.Point::new(x=36.0, y=22.0),
                @core.Point::new(x=36.0, y=6.0),
              ),
              @core.PathVerb::Close,
            ]),
          ),
          @core.DrawCommand::FillRect(
            ios_capability_scene_rect(0.0, 0.0, 48.0, 32.0),
            @core.Color::rgba(r=0.95, g=0.20, b=0.15, a=1.0),
          ),
          @core.DrawCommand::PopPathClip,
          @core.DrawCommand::PushTransform({
            a: 1.5,
            b: 0.0,
            c: 0.0,
            d: 1.5,
            tx: 6.0,
            ty: 6.0,
          }),
          @core.DrawCommand::PushPathClip(
            @core.PathSpec::new(verbs=[
              @core.PathVerb::MoveTo(@core.Point::new(x=2.0, y=2.0)),
              @core.PathVerb::LineTo(@core.Point::new(x=14.0, y=2.0)),
              @core.PathVerb::LineTo(@core.Point::new(x=14.0, y=14.0)),
              @core.PathVerb::LineTo(@core.Point::new(x=2.0, y=14.0)),
              @core.PathVerb::Close,
            ]),
          ),
          @core.DrawCommand::FillRect(
            ios_capability_scene_rect(0.0, 0.0, 24.0, 24.0),
            @core.Color::rgba(r=0.95, g=0.20, b=0.15, a=1.0),
          ),
          @core.DrawCommand::PushPathClip(
            @core.PathSpec::new(verbs=[
              @core.PathVerb::MoveTo(@core.Point::new(x=4.0, y=4.0)),
              @core.PathVerb::LineTo(@core.Point::new(x=10.0, y=4.0)),
              @core.PathVerb::LineTo(@core.Point::new(x=10.0, y=10.0)),
              @core.PathVerb::LineTo(@core.Point::new(x=4.0, y=10.0)),
              @core.PathVerb::Close,
            ]),
          ),
          @core.DrawCommand::FillRect(
            ios_capability_scene_rect(0.0, 0.0, 24.0, 24.0),
            @core.Color::rgba(r=0.15, g=0.75, b=0.30, a=1.0),
          ),
          @core.DrawCommand::PopPathClip,
          @core.DrawCommand::PopPathClip,
          @core.DrawCommand::PopTransform,
          @core.DrawCommand::PushTransform({
            a: 1.5,
            b: 0.0,
            c: 0.0,
            d: 1.5,
            tx: 36.0,
            ty: 2.0,
          }),
          @core.DrawCommand::PushPathClip(
            @core.PathSpec::new(verbs=[
              @core.PathVerb::MoveTo(@core.Point::new(x=0.0, y=0.0)),
              @core.PathVerb::LineTo(@core.Point::new(x=8.0, y=0.0)),
              @core.PathVerb::LineTo(@core.Point::new(x=0.0, y=8.0)),
              @core.PathVerb::Close,
            ]),
          ),
          @core.DrawCommand::FillRect(
            ios_capability_scene_rect(0.0, 0.0, 12.0, 12.0),
            @core.Color::rgba(r=0.10, g=0.35, b=0.95, a=1.0),
          ),
          @core.DrawCommand::PopPathClip,
          @core.DrawCommand::PopTransform,
        ],
        bg_red: 255,
        bg_green: 255,
        bg_blue: 255,
        bg_alpha: 255,
        probes: [
          (0, 0),
          (18, 16),
          (54, 18),
          (80, 8),
          (78, 30),
          (80, 14),
          (12, 12),
          (20, 20),
          (26, 26),
          (90, 10),
          (78, 10),
          (86, 14),
        ],
        font_family: None,
        font_bytes: None,
        async_image: false,
        passes: 1,
        needs_text_layout: false,
        needs_emoji_diagnostic: false,
      })
    "Transform" =>
      Some({
        commands: [
          @core.DrawCommand::Clear(ios_capability_scene_white()),
          @core.DrawCommand::PushTransform({
            a: 1.2,
            b: 0.8,
            c: -0.8,
            d: 1.2,
            tx: 12.0,
            ty: 4.0,
          }),
          @core.DrawCommand::FillRect(
            ios_capability_scene_rect(0.0, 0.0, 12.0, 12.0),
            @core.Color::rgba(r=0.10, g=0.45, b=0.95, a=1.0),
          ),
          @core.DrawCommand::PopTransform,
        ],
        bg_red: 255,
        bg_green: 255,
        bg_blue: 255,
        bg_alpha: 255,
        probes: [(2, 2), (32, 16), (52, 12), (64, 24)],
        font_family: None,
        font_bytes: None,
        async_image: false,
        passes: 1,
        needs_text_layout: false,
        needs_emoji_diagnostic: false,
      })
    "Opacity" =>
      Some({
        commands: [
          @core.DrawCommand::Clear(ios_capability_scene_white()),
          @core.DrawCommand::PushOpacity(0.5),
          @core.DrawCommand::FillRect(
            ios_capability_scene_rect(2.0, 4.0, 18.0, 20.0),
            @core.Color::rgba(r=1.0, g=0.0, b=0.0, a=1.0),
          ),
          @core.DrawCommand::PopOpacity,
          @core.DrawCommand::PushLayer(@core.LayerSpec::new(opacity=0.5)),
          @core.DrawCommand::FillRect(
            ios_capability_scene_rect(28.0, 4.0, 18.0, 20.0),
            @core.Color::rgba(r=0.0, g=0.2, b=1.0, a=1.0),
          ),
          @core.DrawCommand::PopLayer,
        ],
        bg_red: 255,
        bg_green: 255,
        bg_blue: 255,
        bg_alpha: 255,
        probes: [(2, 2), (20, 28), (72, 28)],
        font_family: None,
        font_bytes: None,
        async_image: false,
        passes: 1,
        needs_text_layout: false,
        needs_emoji_diagnostic: false,
      })
    "LayerCompositing" =>
      Some({
        commands: [
          @core.DrawCommand::Clear(ios_capability_scene_white()),
          @core.DrawCommand::FillRect(
            ios_capability_scene_rect(0.0, 0.0, 48.0, 32.0),
            @core.Color::rgba(r=0.784, g=0.784, b=0.784, a=1.0),
          ),
          @core.DrawCommand::PushLayer(
            @core.LayerSpec::new(blend_mode=@core.BlendMode::Multiply),
          ),
          @core.DrawCommand::FillRect(
            ios_capability_scene_rect(2.0, 4.0, 10.0, 10.0),
            @core.Color::rgba(r=0.502, g=0.502, b=0.502, a=1.0),
          ),
          @core.DrawCommand::PopLayer,
          @core.DrawCommand::PushLayer(
            @core.LayerSpec::new(blend_mode=@core.BlendMode::Screen),
          ),
          @core.DrawCommand::FillRect(
            ios_capability_scene_rect(14.0, 4.0, 10.0, 10.0),
            @core.Color::rgba(r=0.502, g=0.502, b=0.502, a=1.0),
          ),
          @core.DrawCommand::PopLayer,
          @core.DrawCommand::BeginRetainedLayer(
            @core.RetainedLayerSpec::new(
              key="ios-cap-retained",
              frame=ios_capability_scene_rect(26.0, 4.0, 10.0, 10.0),
              content_revision=1,
              scale_factor=ios_capability_scale,
            ),
          ),
          @core.DrawCommand::FillRect(
            ios_capability_scene_rect(26.0, 4.0, 10.0, 10.0),
            @core.Color::rgba(r=0.15, g=0.75, b=0.35, a=1.0),
          ),
          @core.DrawCommand::EndRetainedLayer("ios-cap-retained"),
          @core.DrawCommand::PushLayer(
            @core.LayerSpec::new(
              mask=@core.LayerMask::RoundedMask(
                ios_capability_scene_rounded(38.0, 4.0, 8.0, 10.0, 3.0),
              ),
            ),
          ),
          @core.DrawCommand::FillRect(
            ios_capability_scene_rect(38.0, 4.0, 8.0, 10.0),
            @core.Color::rgba(r=0.95, g=0.20, b=0.15, a=1.0),
          ),
          @core.DrawCommand::PopLayer,
        ],
        bg_red: 255,
        bg_green: 255,
        bg_blue: 255,
        bg_alpha: 255,
        probes: [(14, 18), (38, 18), (62, 18), (84, 18), (76, 8)],
        font_family: None,
        font_bytes: None,
        async_image: false,
        passes: 2,
        needs_text_layout: false,
        needs_emoji_diagnostic: false,
      })
    "BlendMode" =>
      Some({
        commands: [
          @core.DrawCommand::Clear(ios_capability_scene_white()),
          @core.DrawCommand::FillRect(
            ios_capability_scene_rect(0.0, 0.0, 48.0, 32.0),
            @core.Color::rgba(r=0.784, g=0.784, b=0.784, a=1.0),
          ),
          @core.DrawCommand::PushLayer(
            @core.LayerSpec::new(blend_mode=@core.BlendMode::Multiply),
          ),
          @core.DrawCommand::FillRect(
            ios_capability_scene_rect(2.0, 4.0, 10.0, 10.0),
            @core.Color::rgba(r=0.502, g=0.502, b=0.502, a=1.0),
          ),
          @core.DrawCommand::PopLayer,
          @core.DrawCommand::PushLayer(
            @core.LayerSpec::new(blend_mode=@core.BlendMode::Screen),
          ),
          @core.DrawCommand::FillRect(
            ios_capability_scene_rect(14.0, 4.0, 10.0, 10.0),
            @core.Color::rgba(r=0.502, g=0.502, b=0.502, a=1.0),
          ),
          @core.DrawCommand::PopLayer,
          @core.DrawCommand::PushLayer(
            @core.LayerSpec::new(blend_mode=@core.BlendMode::Overlay),
          ),
          @core.DrawCommand::FillRect(
            ios_capability_scene_rect(26.0, 4.0, 10.0, 10.0),
            @core.Color::rgba(r=0.392, g=0.392, b=0.392, a=1.0),
          ),
          @core.DrawCommand::PopLayer,
          @core.DrawCommand::PushLayer(
            @core.LayerSpec::new(blend_mode=@core.BlendMode::Darken),
          ),
          @core.DrawCommand::FillRect(
            ios_capability_scene_rect(38.0, 4.0, 10.0, 10.0),
            @core.Color::rgba(r=0.392, g=0.392, b=0.392, a=1.0),
          ),
          @core.DrawCommand::PopLayer,
        ],
        bg_red: 255,
        bg_green: 255,
        bg_blue: 255,
        bg_alpha: 255,
        probes: [(14, 18), (38, 18), (62, 18), (86, 18)],
        font_family: None,
        font_bytes: None,
        async_image: false,
        passes: 1,
        needs_text_layout: false,
        needs_emoji_diagnostic: false,
      })
    "FilterEffect" =>
      Some({
        commands: [
          @core.DrawCommand::Clear(@core.Color::black()),
          @core.DrawCommand::PushFilter(@core.FilterEffect::Brightness(2.0)),
          @core.DrawCommand::FillRect(
            ios_capability_scene_rect(4.0, 4.0, 16.0, 24.0),
            @core.Color::rgba(r=0.5, g=0.5, b=0.5, a=1.0),
          ),
          @core.DrawCommand::PopFilter,
          @core.DrawCommand::PushFilter(@core.FilterEffect::Blur(2.0)),
          @core.DrawCommand::FillRect(
            ios_capability_scene_rect(33.0, 8.0, 11.0, 18.0),
            @core.Color::rgba(r=1.0, g=0.0, b=0.0, a=1.0),
          ),
          @core.DrawCommand::PopFilter,
        ],
        bg_red: 0,
        bg_green: 0,
        bg_blue: 0,
        bg_alpha: 255,
        probes: [(24, 32), (72, 32), (64, 32), (50, 32)],
        font_family: None,
        font_bytes: None,
        async_image: false,
        passes: 1,
        needs_text_layout: false,
        needs_emoji_diagnostic: false,
      })
    "PathVector" =>
      Some({
        commands: [
          @core.DrawCommand::Clear(ios_capability_scene_white()),
          @core.DrawCommand::DrawPath(
            @core.PathSpec::new(
              verbs=[
                @core.PathVerb::MoveTo(@core.Point::new(x=6.0, y=6.0)),
                @core.PathVerb::LineTo(@core.Point::new(x=42.0, y=6.0)),
                @core.PathVerb::QuadTo(
                  @core.Point::new(x=44.0, y=18.0),
                  @core.Point::new(x=42.0, y=26.0),
                ),
                @core.PathVerb::CubicTo(
                  @core.Point::new(x=34.0, y=30.0),
                  @core.Point::new(x=12.0, y=28.0),
                  @core.Point::new(x=6.0, y=26.0),
                ),
                @core.PathVerb::Close,
              ],
              fill=Some(
                @core.Brush::solid(
                  @core.Color::rgba(r=0.45, g=0.12, b=0.60, a=1.0),
                ),
              ),
              stroke=Some(
                @core.Brush::solid(
                  @core.Color::rgba(r=0.95, g=0.15, b=0.15, a=1.0),
                ),
              ),
              stroke_width=1.0,
            ),
          ),
        ],
        bg_red: 255,
        bg_green: 255,
        bg_blue: 255,
        bg_alpha: 255,
        probes: [(4, 4), (48, 32), (48, 12)],
        font_family: None,
        font_bytes: None,
        async_image: false,
        passes: 1,
        needs_text_layout: false,
        needs_emoji_diagnostic: false,
      })
    "ShaderEffect" =>
      Some({
        commands: [
          @core.DrawCommand::Clear(ios_capability_scene_white()),
          @core.DrawCommand::DrawShaderEffect(
            @core.ShaderEffectSpec::new(
              name="checker",
              frame=ios_capability_scene_rect(2.0, 2.0, 16.0, 16.0),
              uniforms=[2.0],
              fallback=@core.Brush::linear_gradient(
                start=@core.Point::new(x=2.0, y=2.0),
                end=@core.Point::new(x=18.0, y=2.0),
                start_color=@core.Color::rgba(r=0.95, g=0.05, b=0.05, a=1.0),
                end_color=@core.Color::rgba(r=0.05, g=0.10, b=0.95, a=1.0),
              ),
            ),
          ),
          @core.DrawCommand::DrawShaderEffect(
            @core.ShaderEffectSpec::new(
              name="vignette",
              frame=ios_capability_scene_rect(24.0, 4.0, 20.0, 20.0),
              uniforms=[1.0],
              fallback=@core.Brush::solid(
                @core.Color::rgba(r=0.05, g=0.85, b=0.20, a=1.0),
              ),
            ),
          ),
        ],
        bg_red: 255,
        bg_green: 255,
        bg_blue: 255,
        bg_alpha: 255,
        probes: [(12, 12), (28, 12), (68, 28), (48, 8)],
        font_family: None,
        font_bytes: None,
        async_image: false,
        passes: 1,
        needs_text_layout: false,
        needs_emoji_diagnostic: false,
      })
    "TextShaping" =>
      Some({
        commands: [
          @core.DrawCommand::Clear(ios_capability_scene_white()),
          @core.DrawCommand::DrawText(
            @core.TextRun::new(
              text="AB",
              frame=ios_capability_scene_rect(2.0, 6.0, 40.0, 18.0),
              font=ios_capability_scene_font_spec(
                ios_capability_scene_text_font_family(),
              ),
              color=@core.Color::black(),
              align=@core.TextAlign::TextStart,
            ),
          ),
        ],
        bg_red: 255,
        bg_green: 255,
        bg_blue: 255,
        bg_alpha: 255,
        probes: [(12, 24), (36, 28), (20, 8), (80, 10)],
        font_family: Some(ios_capability_scene_text_font_family()),
        font_bytes: Some(@scene.smoke_font_bytes()),
        async_image: false,
        passes: 1,
        needs_text_layout: true,
        needs_emoji_diagnostic: false,
      })
    "EmojiText" =>
      Some({
        commands: [
          @core.DrawCommand::Clear(ios_capability_scene_white()),
          @core.DrawCommand::DrawText(
            @core.TextRun::new(
              text="A",
              frame=ios_capability_scene_rect(0.0, 0.0, 24.0, 16.0),
              font=ios_capability_scene_font_spec(
                ios_capability_scene_emoji_font_family(),
              ),
              color=@core.Color::black(),
              align=@core.TextAlign::TextStart,
            ),
          ),
        ],
        bg_red: 255,
        bg_green: 255,
        bg_blue: 255,
        bg_alpha: 255,
        probes: [(4, 14), (9, 14), (10, 14), (14, 14), (24, 14)],
        font_family: Some(ios_capability_scene_emoji_font_family()),
        font_bytes: Some(ios_capability_colr_cpal_font_bytes()),
        async_image: false,
        passes: 1,
        needs_text_layout: false,
        needs_emoji_diagnostic: true,
      })
    "AsyncImage" =>
      Some({
        commands: [
          @core.DrawCommand::Clear(ios_capability_scene_white()),
          @core.DrawCommand::DrawImage(
            @core.ImageRun::new(
              ios_capability_scene_png_source(),
              ios_capability_scene_rect(4.0, 4.0, 32.0, 20.0),
              fit=@core.ImageFit::Contain,
            ),
          ),
        ],
        bg_red: 255,
        bg_green: 255,
        bg_blue: 255,
        bg_alpha: 255,
        probes: [(4, 4), (14, 14), (20, 14), (24, 14)],
        font_family: None,
        font_bytes: None,
        async_image: true,
        passes: 1,
        needs_text_layout: false,
        needs_emoji_diagnostic: false,
      })
    _ => None
  }
}

///|
fn ios_capability_scene_async_loading_record(
  renderer : @moui_sun_renderer.SunRasterRenderer,
  source : String,
) -> Bool {
  ios_capability_scene_async_loading_records_exact(
    renderer.image_resources(),
    source,
  )
}

///|
fn ios_capability_scene_async_ready_record(
  renderer : @moui_sun_renderer.SunRasterRenderer,
  source : String,
) -> Bool {
  ios_capability_scene_async_ready_records_exact(
    renderer.image_resources(),
    source,
  )
}

///|
fn ios_capability_scene_image_records_equal(
  left : Array[@render.ImageResourceRecord],
  right : Array[@render.ImageResourceRecord],
) -> Bool {
  if left.length() != right.length() {
    return false
  }
  for index in 0..<left.length() {
    let a = left[index]
    let b = right[index]
    if a.source != b.source ||
      a.status != b.status ||
      a.width != b.width ||
      a.height != b.height ||
      a.diagnostic != b.diagnostic {
      return false
    }
  }
  true
}

///|
fn ios_capability_scene_async_loading_records_exact(
  records : Array[@render.ImageResourceRecord],
  source : String,
) -> Bool {
  guard records.length() == 1 else { return false }
  let record = records[0]
  record.source == source &&
  record.status == ImageLoading &&
  record.width == 0 &&
  record.height == 0 &&
  record.diagnostic == ""
}

///|
fn ios_capability_scene_async_ready_records_exact(
  records : Array[@render.ImageResourceRecord],
  source : String,
) -> Bool {
  guard records.length() == 1 else { return false }
  let record = records[0]
  record.source == source &&
  record.status == ImageReady &&
  record.width == 4 &&
  record.height == 4 &&
  record.diagnostic == ""
}

///|
fn ios_capability_scene_empty_records(
  records : Array[@render.ImageResourceRecord],
) -> Bool {
  records.is_empty()
}

///|
fn ios_capability_scene_async_image_decoder() -> @render.RendererImageDecoder {
  @render.RendererImageDecoder::new(decode=(source, bytes) => {
    match bytes {
      Some(data) =>
        @moui_sun_renderer.sun_image_load_completion_from_bytes(
          source,
          data,
          background_io=true,
        )
      None => @moui_sun_renderer.sun_image_load_completion(source)
    }
  })
}

///|
fn ios_capability_scene_async_failed_before_load_rejected() -> Bool {
  let frames : Array[@moui_sun_renderer.SunPixelFrame] = []
  let renderer = @moui_sun_renderer.create_with_present_target(
    ios_capability_scene_metrics(),
    @moui_sun_renderer.SunPresentTarget::new(
      description="moui-sun-ios-async-failed-before-load",
      present=frame => {
        frames.push(frame.snapshot())
        true
      },
    ),
    async_image_loading=true,
  ) catch {
    _ => return false
  }
  let source = ios_capability_scene_png_source()
  let failed = @render.ImageResourceLoadCompletion::failed(
    source,
    diagnostic="async image completion before any Loading record",
    background_io=true,
  )
  let blank = [@core.DrawCommand::Clear(ios_capability_scene_white())]
  renderer.render(blank) catch {
    _ => return false
  }
  let checksum_before = match frames.last() {
    Some(frame) => ios_capability_scene_frame_checksum(frame)
    None => return false
  }
  let records_before = renderer.image_resources()
  let applied = renderer.apply_image_resource_load_completion(failed)
  let records_after = renderer.image_resources()
  renderer.render(blank) catch {
    _ => return false
  }
  // Both blank frames are presented by this renderer around the rejected
  // completion, so an equal checksum proves rejection neither paints nor
  // mutates the presented frame.
  let checksum_after = match frames.last() {
    Some(frame) => ios_capability_scene_frame_checksum(frame)
    None => return false
  }
  guard !applied &&
    ios_capability_scene_empty_records(records_before) &&
    ios_capability_scene_empty_records(records_after) &&
    checksum_before != 0UL &&
    checksum_before == checksum_after else {
    return false
  }
  // A render after the rejected pre-load failure must still start a real
  // Loading record and paint the placeholder, not inherit a false Failed or
  // Ready state from the completion.
  renderer.render([
    @core.DrawCommand::Clear(ios_capability_scene_white()),
    @core.DrawCommand::DrawImage(
      @core.ImageRun::new(
        source,
        ios_capability_scene_rect(4.0, 4.0, 32.0, 20.0),
        fit=@core.ImageFit::Contain,
      ),
    ),
  ]) catch {
    _ => return false
  }
  guard ios_capability_scene_async_loading_record(renderer, source) else {
    return false
  }
  match frames.last() {
    Some(frame) =>
      ios_capability_scene_frame_checksum(frame) != 0UL &&
      ios_capability_scene_non_clear_pixels(frame, 255, 255, 255, 255) > 0
    None => false
  }
}

///|
fn ios_capability_scene_frame_probe(
  frame : @moui_sun_renderer.SunPixelFrame,
  x : Int32,
  y : Int32,
) -> IosCapabilityProbe {
  let offset = y * frame.row_bytes() + x * 4
  IosCapabilityProbe::new(
    x~,
    y~,
    red=frame.pixels()[offset].to_int(),
    green=frame.pixels()[offset + 1].to_int(),
    blue=frame.pixels()[offset + 2].to_int(),
    alpha=frame.pixels()[offset + 3].to_int(),
  )
}

///|
fn ios_capability_scene_frame_checksum(
  frame : @moui_sun_renderer.SunPixelFrame,
) -> UInt64 {
  @scene.smoke_frame_hash(
    width=frame.width(),
    height=frame.height(),
    row_bytes=frame.row_bytes(),
    pixels=frame.bytes(),
  )
}

///|
fn ios_capability_scene_non_clear_pixels(
  frame : @moui_sun_renderer.SunPixelFrame,
  bg_red : Int32,
  bg_green : Int32,
  bg_blue : Int32,
  bg_alpha : Int32,
) -> Int32 {
  let mut count = 0
  for row in 0..<frame.height() {
    for column in 0..<frame.width() {
      let offset = row * frame.row_bytes() + column * 4
      let red = frame.pixels()[offset].to_int()
      let green = frame.pixels()[offset + 1].to_int()
      let blue = frame.pixels()[offset + 2].to_int()
      let alpha = frame.pixels()[offset + 3].to_int()
      if red != bg_red ||
        green != bg_green ||
        blue != bg_blue ||
        alpha != bg_alpha {
        count += 1
      }
    }
  }
  count
}

///|
fn ios_capability_scene_probes(
  frame : @moui_sun_renderer.SunPixelFrame,
  coordinates : Array[(Int32, Int32)],
) -> Array[IosCapabilityProbe] {
  let probes = []
  for coordinate in coordinates {
    let (x, y) = coordinate
    probes.push(ios_capability_scene_frame_probe(frame, x, y))
  }
  probes
}

///|
fn ios_capability_scene_render_fresh(
  definition : IosCapabilitySceneDefinition,
) -> Result[IosCapabilitySceneRender, String] {
  let frames : Array[@moui_sun_renderer.SunPixelFrame] = []
  let target = @moui_sun_renderer.SunPresentTarget::new(
    description="moui-sun-ios-capability-proof",
    present=frame => {
      frames.push(frame.snapshot())
      true
    },
  )
  let renderer = @moui_sun_renderer.create_with_present_target(
    ios_capability_scene_metrics(),
    target,
    async_image_loading=definition.async_image,
  ) catch {
    err => return Err(err.message())
  }
  match (definition.font_family, definition.font_bytes) {
    (Some(family), Some(bytes)) => renderer.register_font_bytes(family, bytes)
    _ => ()
  }
  let mut async_initial_frame : @moui_sun_renderer.SunPixelFrame? = None
  let mut async_initial_probes : Array[IosCapabilityProbe] = []
  let mut async_placeholder_probes : Array[IosCapabilityProbe] = []
  let mut async_loading_observed = false
  let mut async_loading_request_observed = false
  let mut async_ready_observed = false
  let mut async_completion_observed = false
  let mut async_placeholder_stable_observed = false
  let mut async_stale_completion_rejected_observed = false
  let mut async_stale_wrong_source_rejected_observed = false
  let mut async_stale_replay_rejected_observed = false
  let mut async_token_replay_rejected_observed = false
  let mut async_failed_completion_rejected_observed = false
  let mut async_failed_before_load_rejected_observed = false
  let mut async_initial_checksum : UInt64 = 0UL
  let mut async_placeholder_checksum : UInt64 = 0UL
  let mut async_ready_checksum : UInt64 = 0UL
  let mut async_final_checksum : UInt64 = 0UL
  let mut async_loading_records : Array[@render.ImageResourceRecord] = []
  let mut async_placeholder_records : Array[@render.ImageResourceRecord] = []
  let mut async_ready_records : Array[@render.ImageResourceRecord] = []
  let mut async_final_records : Array[@render.ImageResourceRecord] = []
  if definition.async_image {
    let session = renderer.to_renderer_session(
      image_decoder=Some(ios_capability_scene_async_image_decoder()),
    )
    renderer.render(definition.commands) catch {
      err => return Err(err.message())
    }
    async_loading_records = renderer.image_resources()
    async_loading_observed = ios_capability_scene_async_loading_record(
      renderer,
      ios_capability_scene_png_source(),
    )
    let mut loading_token : @render.RendererImageLoadToken? = None
    for event in session.drain_events() {
      match event {
        @render.ImageLoadRequested(request) =>
          if request.source() == ios_capability_scene_png_source() &&
            loading_token is None {
            loading_token = Some(request.token())
          }
        @render.PresentCompleted(_) => ()
      }
    }
    async_loading_request_observed = loading_token is Some(_)
    async_initial_frame = frames.last()
    async_initial_checksum = match async_initial_frame {
      Some(frame) => ios_capability_scene_frame_checksum(frame)
      None => 0UL
    }
    async_initial_probes = match async_initial_frame {
      Some(frame) => ios_capability_scene_probes(frame, definition.probes)
      None => []
    }
    // A second render before any completion must keep the Loading record and
    // present the identical placeholder frame with identical probes; a
    // renderer that paints the decoded image early or shifts a probe fails.
    renderer.render(definition.commands) catch {
      err => return Err(err.message())
    }
    async_placeholder_records = renderer.image_resources()
    async_placeholder_checksum = match frames.last() {
      Some(frame) => ios_capability_scene_frame_checksum(frame)
      None => 0UL
    }
    async_placeholder_probes = match frames.last() {
      Some(frame) => ios_capability_scene_probes(frame, definition.probes)
      None => []
    }
    let initial_non_clear = match async_initial_frame {
      Some(frame) =>
        ios_capability_scene_non_clear_pixels(
          frame,
          definition.bg_red,
          definition.bg_green,
          definition.bg_blue,
          definition.bg_alpha,
        )
      None => 0
    }
    async_placeholder_stable_observed = async_loading_observed &&
      initial_non_clear > 0 &&
      async_placeholder_checksum != 0UL &&
      async_placeholder_checksum == async_initial_checksum &&
      async_initial_probes.length() == definition.probes.length() &&
      ios_capability_probe_equal_arrays(
        async_initial_probes, async_placeholder_probes,
      ) &&
      ios_capability_scene_image_records_equal(
        async_loading_records, async_placeholder_records,
      ) &&
      ios_capability_scene_async_loading_records_exact(
        async_placeholder_records,
        ios_capability_scene_png_source(),
      )
    let decoded : Bytes? = Some(
      @base64.decode(ios_capability_scene_png_base64, ignore_whitespace=true),
    ) catch {
      _ => None
    }
    let data = match decoded {
      Some(value) => value
      None => return Err("async image completion PNG fixture did not decode")
    }
    let completion = @moui_sun_renderer.sun_image_load_completion_from_bytes(
      ios_capability_scene_png_source(),
      data,
      background_io=true,
    )
    async_completion_observed = completion.status == ImageLoadReady &&
      completion.background_io &&
      !completion.background_decode &&
      completion.source == ios_capability_scene_png_source() &&
      completion.width == 4 &&
      completion.height == 4 &&
      completion.decoded_row_bytes == 16 &&
      completion.decoded_pixels.length() == 64 &&
      completion.has_decoded_rgba_payload() &&
      completion.diagnostic == ""
    let applied = match loading_token {
      Some(token) =>
        match
          session.apply_image_load_completion(
            @render.RendererImageLoadCompletion::new(token~, result=completion),
          ) {
          Applied(value) => value
          _ => false
        }
      None => renderer.apply_image_resource_load_completion(completion)
    }
    async_ready_records = renderer.image_resources()
    async_ready_observed = applied &&
      ios_capability_scene_async_ready_records_exact(
        async_ready_records,
        ios_capability_scene_png_source(),
      )
    // Draw and present the Ready frame, then capture its checksum as the
    // rejection baseline. Every rejected completion must leave this exact
    // record snapshot and presented checksum unchanged.
    renderer.render(definition.commands) catch {
      err => return Err(err.message())
    }
    async_ready_checksum = match frames.last() {
      Some(frame) => ios_capability_scene_frame_checksum(frame)
      None => 0UL
    }
    async_ready_observed = async_ready_observed &&
      async_ready_checksum != 0UL &&
      ios_capability_scene_async_ready_record(
        renderer,
        ios_capability_scene_png_source(),
      )
    // Wrong-source stale completion: the low-level pinned MoUI completion
    // carries source identity while the RendererSession wrapper supplies the
    // opaque request token. A decoded payload attributed to a different source
    // must not overwrite the Ready record or frame.
    let stale_source = ios_capability_scene_png_source() + "::stale-request"
    let wrong_source_completion = @render.ImageResourceLoadCompletion::ready_decoded_rgba(
      stale_source,
      width=4,
      height=4,
      row_bytes=16,
      completion.decoded_pixels,
      background_io=true,
    )
    let wrong_source_applied = renderer.apply_image_resource_load_completion(
      wrong_source_completion,
    )
    let wrong_source_records = renderer.image_resources()
    renderer.render(definition.commands) catch {
      err => return Err(err.message())
    }
    let wrong_source_checksum = match frames.last() {
      Some(frame) => ios_capability_scene_frame_checksum(frame)
      None => 0UL
    }
    async_stale_wrong_source_rejected_observed = !wrong_source_applied &&
      ios_capability_scene_image_records_equal(
        async_ready_records, wrong_source_records,
      ) &&
      ios_capability_scene_async_ready_records_exact(
        wrong_source_records,
        ios_capability_scene_png_source(),
      ) &&
      wrong_source_checksum != 0UL &&
      wrong_source_checksum == async_ready_checksum
    // Replayed/duplicate completion: a second apply of the identical ready
    // completion must also be rejected with the same before/after proof.
    let replay_applied = renderer.apply_image_resource_load_completion(
      completion,
    )
    let replay_records = renderer.image_resources()
    renderer.render(definition.commands) catch {
      err => return Err(err.message())
    }
    let replay_checksum = match frames.last() {
      Some(frame) => ios_capability_scene_frame_checksum(frame)
      None => 0UL
    }
    async_stale_replay_rejected_observed = !replay_applied &&
      ios_capability_scene_image_records_equal(
        async_ready_records, replay_records,
      ) &&
      ios_capability_scene_async_ready_records_exact(
        replay_records,
        ios_capability_scene_png_source(),
      ) &&
      replay_checksum != 0UL &&
      replay_checksum == async_ready_checksum
    // Replaying the exact RendererSession request token after the completion
    // consumed it must be rejected before the renderer can mutate Ready.
    let token_replay_result = match loading_token {
      Some(token) =>
        session.apply_image_load_completion(
          @render.RendererImageLoadCompletion::new(token~, result=completion),
        )
      None => Stale
    }
    let token_replay_records = renderer.image_resources()
    renderer.render(definition.commands) catch {
      err => return Err(err.message())
    }
    let token_replay_checksum = match frames.last() {
      Some(frame) => ios_capability_scene_frame_checksum(frame)
      None => 0UL
    }
    async_token_replay_rejected_observed = loading_token is Some(_) &&
      token_replay_result is Stale &&
      ios_capability_scene_image_records_equal(
        async_ready_records, token_replay_records,
      ) &&
      ios_capability_scene_async_ready_records_exact(
        token_replay_records,
        ios_capability_scene_png_source(),
      ) &&
      token_replay_checksum != 0UL &&
      token_replay_checksum == async_ready_checksum
    async_stale_completion_rejected_observed = async_stale_wrong_source_rejected_observed &&
      async_stale_replay_rejected_observed &&
      async_token_replay_rejected_observed
    // Failed-after-ready completion: rejection must preserve the Ready record
    // snapshot, payload-backed frame checksum, and exact 4x4 Ready record.
    let failed_completion = @render.ImageResourceLoadCompletion::failed(
      ios_capability_scene_png_source(),
      diagnostic="async image completion probe failure",
      background_io=true,
    )
    let failed_applied = renderer.apply_image_resource_load_completion(
      failed_completion,
    )
    let failed_records = renderer.image_resources()
    renderer.render(definition.commands) catch {
      err => return Err(err.message())
    }
    let failed_checksum = match frames.last() {
      Some(frame) => ios_capability_scene_frame_checksum(frame)
      None => 0UL
    }
    async_failed_completion_rejected_observed = !failed_applied &&
      ios_capability_scene_image_records_equal(
        async_ready_records, failed_records,
      ) &&
      ios_capability_scene_async_ready_records_exact(
        failed_records,
        ios_capability_scene_png_source(),
      ) &&
      failed_checksum != 0UL &&
      failed_checksum == async_ready_checksum
    async_final_records = renderer.image_resources()
    async_final_checksum = failed_checksum
    async_failed_before_load_rejected_observed = ios_capability_scene_async_failed_before_load_rejected()
  } else {
    for _pass in 0..<definition.passes {
      renderer.render(definition.commands) catch {
        err => return Err(err.message())
      }
    }
  }
  let mut layout_observed = true
  if definition.needs_text_layout {
    let family = match definition.font_family {
      Some(value) => value
      None => return Err("text layout scene is missing its font family")
    }
    let font = ios_capability_scene_font_spec(family)
    let paragraph = renderer
      .text_system()
      .layout_paragraph(
        @core.TextLayoutInput::new(text="AB", font~, max_width=120.0),
      )
    let maturity = renderer.text_maturity_diagnostic(
      text="AB",
      font~,
      max_width=120.0,
    )
    // Discriminating layout observation for "AB": exactly one line, three
    // caret boundaries at the two glyph origins and the end of the run, two
    // shaped glyphs for two logical clusters, and the maturity diagnostic
    // ready. A layout that merged, dropped, or duplicated a glyph fails.
    layout_observed = paragraph.line_count() == 1 &&
      paragraph.caret_rects.length() == 3 &&
      paragraph.visual_order.glyph_count == 2 &&
      paragraph.visual_order.logical_cluster_count == 2 &&
      paragraph.caret_rects[0].origin.x == 0.0 &&
      paragraph.caret_rects[1].origin.x == 10.0 &&
      paragraph.caret_rects[2].origin.x == 20.0 &&
      maturity.paragraph_layout_ready()
  }
  let mut emoji_diagnostic_observed = true
  if definition.needs_emoji_diagnostic {
    let family = match definition.font_family {
      Some(value) => value
      None => return Err("emoji scene is missing its font family")
    }
    let diagnostic = renderer.emoji_font_fallback_diagnostic(
      text="A",
      font=ios_capability_scene_font_spec(family),
    )
    // Discriminating color-glyph observation for "A": the COLR fixture face
    // must resolve the single covered glyph directly (no missing chars, one
    // glyph, one cluster, advance/height 10), with the COLR/CPAL color-mask
    // format. A coverage-mask fallback, a dropped glyph, or an unbound
    // diagnostic must not satisfy the gate.
    emoji_diagnostic_observed = diagnostic.glyph_format() ==
      "colr-cpal-color-mask" &&
      diagnostic.deterministic_color_emoji_ready() &&
      diagnostic.missing_char_count() == 0 &&
      diagnostic.covered_char_count() == 1 &&
      diagnostic.glyph_count() == 1 &&
      diagnostic.cluster_count() == 1 &&
      diagnostic.glyph_width() == 10 &&
      diagnostic.glyph_height() == 10 &&
      diagnostic.fallback_character() == 65 &&
      diagnostic.requested_font_family() == family
  }
  let frame = match frames.last() {
    Some(value) => value
    None => return Err("capability renderer did not present a frame")
  }
  Ok({
    frame,
    unsupported_count: renderer.unsupported_command_count(),
    cache_hit_count: renderer.cached_layer_hit_count(),
    async_initial_frame,
    async_initial_probes,
    async_placeholder_probes,
    async_loading_observed,
    async_loading_request_observed,
    async_ready_observed,
    async_completion_observed,
    async_placeholder_stable_observed,
    async_stale_completion_rejected_observed,
    async_stale_wrong_source_rejected_observed,
    async_stale_replay_rejected_observed,
    async_token_replay_rejected_observed,
    async_failed_completion_rejected_observed,
    async_failed_before_load_rejected_observed,
    async_initial_checksum,
    async_placeholder_checksum,
    async_ready_checksum,
    async_final_checksum,
    async_loading_records,
    async_placeholder_records,
    async_ready_records,
    async_final_records,
    layout_observed,
    emoji_diagnostic_observed,
  })
}

///|
fn ios_capability_scene_execute(
  id : String,
) -> Result[IosCapabilitySceneExecution, String] {
  let definition = match ios_capability_scene_definition(id) {
    Some(value) => value
    None => return Err("unknown capability id \{id}")
  }
  let first = match ios_capability_scene_render_fresh(definition) {
    Ok(value) => value
    Err(message) => return Err(message)
  }
  let second = match ios_capability_scene_render_fresh(definition) {
    Ok(value) => value
    Err(message) => return Err(message)
  }
  let checksum = ios_capability_scene_frame_checksum(first.frame)
  let second_checksum = ios_capability_scene_frame_checksum(second.frame)
  let probes = ios_capability_scene_probes(first.frame, definition.probes)
  let second_probes = ios_capability_scene_probes(
    second.frame,
    definition.probes,
  )
  let async_initial_repeat_equal = match
    (first.async_initial_frame, second.async_initial_frame) {
    (Some(left), Some(right)) =>
      ios_capability_scene_frame_checksum(left) ==
      ios_capability_scene_frame_checksum(right) &&
      ios_capability_scene_non_clear_pixels(
        left,
        definition.bg_red,
        definition.bg_green,
        definition.bg_blue,
        definition.bg_alpha,
      ) ==
      ios_capability_scene_non_clear_pixels(
        right,
        definition.bg_red,
        definition.bg_green,
        definition.bg_blue,
        definition.bg_alpha,
      ) &&
      left.width() == right.width() &&
      left.height() == right.height() &&
      left.row_bytes() == right.row_bytes() &&
      ios_capability_probe_equal_arrays(
        first.async_initial_probes,
        second.async_initial_probes,
      ) &&
      first.async_placeholder_checksum != 0UL &&
      first.async_placeholder_checksum == second.async_placeholder_checksum &&
      first.async_ready_checksum != 0UL &&
      first.async_ready_checksum == second.async_ready_checksum &&
      first.async_final_checksum != 0UL &&
      first.async_final_checksum == second.async_final_checksum &&
      ios_capability_scene_image_records_equal(
        first.async_loading_records,
        second.async_loading_records,
      ) &&
      ios_capability_scene_image_records_equal(
        first.async_placeholder_records,
        second.async_placeholder_records,
      ) &&
      ios_capability_scene_image_records_equal(
        first.async_ready_records,
        second.async_ready_records,
      ) &&
      ios_capability_scene_image_records_equal(
        first.async_final_records,
        second.async_final_records,
      ) &&
      ios_capability_probe_equal_arrays(
        first.async_placeholder_probes,
        second.async_placeholder_probes,
      ) &&
      ios_capability_probe_equal_arrays(
        ios_capability_scene_probes(left, [
          (ios_capability_frame_width / 2, ios_capability_frame_height / 2),
        ]),
        ios_capability_scene_probes(right, [
          (ios_capability_frame_width / 2, ios_capability_frame_height / 2),
        ]),
      )
    (None, None) => !definition.async_image
    _ => false
  }
  let repeat_equal = checksum == second_checksum &&
    ios_capability_probe_equal_arrays(probes, second_probes) &&
    async_initial_repeat_equal
  let async_initial_non_clear_pixels = match first.async_initial_frame {
    Some(frame) =>
      ios_capability_scene_non_clear_pixels(
        frame,
        definition.bg_red,
        definition.bg_green,
        definition.bg_blue,
        definition.bg_alpha,
      )
    None => 0
  }
  let async_initial_center_probe = match first.async_initial_frame {
    Some(frame) =>
      Some(
        ios_capability_scene_frame_probe(
          frame,
          ios_capability_frame_width / 2,
          ios_capability_frame_height / 2,
        ),
      )
    None => None
  }
  Ok({
    frame: first.frame,
    async_initial_frame: first.async_initial_frame,
    async_initial_probes: first.async_initial_probes,
    async_placeholder_probes: first.async_placeholder_probes,
    checksum,
    non_clear_pixels: ios_capability_scene_non_clear_pixels(
      first.frame,
      definition.bg_red,
      definition.bg_green,
      definition.bg_blue,
      definition.bg_alpha,
    ),
    probes,
    unsupported_count: first.unsupported_count,
    cache_hit_count: first.cache_hit_count,
    repeat_equal,
    async_initial_repeat_equal,
    async_initial_non_clear_pixels,
    async_initial_center_probe,
    async_loading_observed: first.async_loading_observed &&
    second.async_loading_observed,
    async_loading_request_observed: first.async_loading_request_observed &&
    second.async_loading_request_observed,
    async_ready_observed: first.async_ready_observed &&
    second.async_ready_observed,
    async_completion_observed: first.async_completion_observed &&
    second.async_completion_observed,
    async_placeholder_stable_observed: first.async_placeholder_stable_observed &&
    second.async_placeholder_stable_observed,
    async_stale_completion_rejected_observed: first.async_stale_completion_rejected_observed &&
    second.async_stale_completion_rejected_observed,
    async_stale_wrong_source_rejected_observed: first.async_stale_wrong_source_rejected_observed &&
    second.async_stale_wrong_source_rejected_observed,
    async_stale_replay_rejected_observed: first.async_stale_replay_rejected_observed &&
    second.async_stale_replay_rejected_observed,
    async_token_replay_rejected_observed: first.async_token_replay_rejected_observed &&
    second.async_token_replay_rejected_observed,
    async_failed_completion_rejected_observed: first.async_failed_completion_rejected_observed &&
    second.async_failed_completion_rejected_observed,
    async_failed_before_load_rejected_observed: first.async_failed_before_load_rejected_observed &&
    second.async_failed_before_load_rejected_observed,
    async_initial_checksum: first.async_initial_checksum,
    async_placeholder_checksum: first.async_placeholder_checksum,
    async_ready_checksum: first.async_ready_checksum,
    async_final_checksum: first.async_final_checksum,
    async_loading_records: first.async_loading_records,
    async_placeholder_records: first.async_placeholder_records,
    async_ready_records: first.async_ready_records,
    async_final_records: first.async_final_records,
    async_initial_differs_from_final: first.async_initial_checksum != 0UL &&
    first.async_final_checksum != 0UL &&
    first.async_initial_checksum != first.async_final_checksum &&
    first.async_initial_checksum == second.async_initial_checksum &&
    first.async_final_checksum == second.async_final_checksum,
    layout_observed: first.layout_observed && second.layout_observed,
    emoji_diagnostic_observed: first.emoji_diagnostic_observed &&
    second.emoji_diagnostic_observed,
  })
}

///|
fn ios_capability_scene_command_label(command : @core.DrawCommand) -> String {
  match command {
    Clear(_) => "Clear"
    FillRect(_, _) => "FillRect"
    StrokeRect(_, _, _) => "StrokeRect"
    FillRoundedRect(_, _) => "FillRoundedRect"
    StrokeRoundedRect(_, _, _) => "StrokeRoundedRect"
    FillRoundedRectBrush(_, _) => "FillRoundedRectBrush"
    StrokeRoundedRectBrush(_, _, _) => "StrokeRoundedRectBrush"
    DrawShadow(_) => "DrawShadow"
    DrawText(_) => "DrawText"
    DrawImage(_) => "DrawImage"
    PushClip(_) => "PushClip"
    PopClip => "PopClip"
    PushRoundedClip(_) => "PushRoundedClip"
    PopRoundedClip => "PopRoundedClip"
    PushPathClip(_) => "PushPathClip"
    PopPathClip => "PopPathClip"
    PushTransform(_) => "PushTransform"
    PopTransform => "PopTransform"
    PushOpacity(_) => "PushOpacity"
    PopOpacity => "PopOpacity"
    PushLayer(_) => "PushLayer"
    PopLayer => "PopLayer"
    BeginRetainedLayer(_) => "BeginRetainedLayer"
    EndRetainedLayer(_) => "EndRetainedLayer"
    PushFilter(_) => "PushFilter"
    PopFilter => "PopFilter"
    DrawPath(_) => "DrawPath"
    DrawShaderEffect(_) => "DrawShaderEffect"
  }
}

///|
fn ios_capability_scene_commands_match_catalog(id : String) -> Bool {
  let definition = match ios_capability_scene_definition(id) {
    Some(value) => value
    None => return false
  }
  let expected = match ios_capability_commands_for_id(id) {
    Some(value) => value
    None => return false
  }
  if definition.commands.length() != expected.length() {
    return false
  }
  let mut matched = true
  for index in 0..<expected.length() {
    if ios_capability_scene_command_label(definition.commands[index]) !=
      expected[index] {
      matched = false
    }
  }
  matched
}
