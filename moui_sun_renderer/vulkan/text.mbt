///|
/// Renderer-owned gate for the single-atlas `DrawText` path. Exactly one
/// `DrawText` run over the visual subset, with no host-owned pixels and no
/// overlay, may take the Vulkan text proof. Everything else — a second run,
/// an image run, layers, filters, paths, shadows, colour glyphs and emoji
/// (which arrive as RGBA rasters the coverage-only text shader cannot tint),
/// and any frame the text engine cannot lay out or rasterize onto page 0 —
/// reports `SunVulkanProofUnsupportedCommands` so the host keeps the frame
/// on the one-shot CPU fallback instead of drawing a partial glyph set.
pub fn vulkan_text_commands_supported(
  commands : Array[@core.DrawCommand],
) -> Bool {
  let mut text_count = 0
  let visual : Array[@core.DrawCommand] = []
  for command in commands {
    match command {
      @core.DrawText(_) => text_count = text_count + 1
      _ => visual.push(command)
    }
  }
  text_count == 1 && vulkan_visual_commands_supported(visual)
}

///|
/// A frame takes the Vulkan text path only when it carries no host-owned
/// pixels, no runtime overlay, and exactly one text run over the visual
/// subset.
pub fn vulkan_text_frame_supported(frame : @core.DrawFrame) -> Bool {
  frame.platform_views.is_empty() &&
  frame.overlay_bounds is None &&
  vulkan_text_commands_supported(frame.commands)
}

///|
/// Lower a frame's single `DrawText` run through the shared text wire into
/// one atlas page plus glyph quads. A frame the engine cannot lay out or
/// rasterize onto page 0 reports `SunVulkanProofUnsupportedCommands` before
/// any device work, so callers never create a context for a partial draw.
fn vulkan_resolve_text_frame(
  commands : Array[@core.DrawCommand],
  width : Int32,
  height : Int32,
  scale_factor : Double,
  text_engine : @native_text.NativeTextEngine,
) -> Result[@metal.SunTextWireGeometry, SunVulkanProofError] {
  guard vulkan_text_commands_supported(commands) else {
    return Err(SunVulkanProofUnsupportedCommands)
  }
  let geometry = @metal.sun_text_wire_geometry(
    commands~,
    width=width.to_double(),
    height=height.to_double(),
    scale_factor~,
    text_engine~,
  )
  guard geometry.lowered() else {
    return Err(SunVulkanProofUnsupportedCommands)
  }
  Ok(geometry)
}

///|
fn vulkan_draw_text_with_context(
  context : UInt64,
  width : Int32,
  height : Int32,
  clear : @core.Color,
  scale_factor : Double,
  geometry : @metal.SunTextWireGeometry,
) -> Result[Bytes, SunVulkanProofError] {
  vulkan_draw_geometry_with_context(
    context,
    width,
    height,
    geometry.visual_wire(),
    clear,
    scale_factor,
    geometry.atlas(),
    geometry.atlas_width(),
    geometry.atlas_height(),
  )
}

///|
/// Render a frame carrying one `DrawText` run offscreen. The run is lowered
/// through the shared text wire before the probe and context creation; a
/// frame that does not lower completely reports
/// `SunVulkanProofUnsupportedCommands` so callers route the frame to CPU.
pub fn vulkan_text_proof_pixels(
  width~ : Int32,
  height~ : Int32,
  commands~ : Array[@core.DrawCommand],
  clear~ : @core.Color,
  text_engine~ : @native_text.NativeTextEngine,
  scale_factor~ : Double = 1.0,
) -> Result[Bytes, SunVulkanProofError] {
  let geometry = match
    vulkan_resolve_text_frame(
      commands, width, height, scale_factor, text_engine,
    ) {
    Ok(geometry) => geometry
    Err(error) => return Err(error)
  }
  let probe = vulkan_probe()
  if probe.status != SunVulkanReady {
    return Err(SunVulkanProofNotReady(probe.status))
  }
  let context = @vulkan_engine.vulkan_context_create_raw()
  if context == 0UL {
    return Err(SunVulkanProofNotReady(SunVulkanInitFailed))
  }
  let result = vulkan_draw_text_with_context(
    context, width, height, clear, scale_factor, geometry,
  )
  @vulkan_engine.vulkan_context_release_raw(context)
  result
}
