///|
/// Vulkan-only glyph-atlas proof fixture. The frame carries a single
/// `DrawText` run over the visual subset; the backend lowers it through the
/// shared text wire into one 1024x1024 RGBA8 coverage atlas page and draws
/// pipeline-1 glyph quads with the run's tint and clip. The synthetic text
/// engine in the Vulkan whitebox supplies the layout and raster, so the
/// fixture pins placement, clip and opacity against the wire and the native
/// draw, not against a host font. Unsupported shaping, emoji, colour glyphs,
/// a second run or a second atlas page gate-reject before any device work.
pub fn sun_gpu_text_proof_fixture() -> SunGpuProofFeature {
  SunGpuProofFeature::{
    id: "draw_text_glyph_atlas",
    width: 64,
    height: 64,
    clear: @core.Color::white(),
    commands: [
      Clear(@core.Color::white()),
      @core.DrawText(
        @core.TextRun::new(
          text="i",
          frame=@core.Rect::new(x=8.0, y=8.0, width=48.0, height=48.0),
          font=@core.FontSpec::new(size=12.0),
          color=@core.Color::black(),
          align=@core.TextStart,
        ),
      ),
    ],
    probes: [],
  }
}

///|
/// Exactly one `DrawText` run in the stream; zero or two runs cannot take
/// the single-atlas text path.
pub fn sun_gpu_single_text_frame(
  commands : Array[@core.DrawCommand],
) -> @core.TextRun? {
  let mut found : @core.TextRun? = None
  for command in commands {
    match command {
      @core.DrawText(run) =>
        match found {
          Some(_) => return None
          None => found = Some(run)
        }
      _ => ()
    }
  }
  found
}
