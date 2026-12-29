///|
/// Renderer-owned decoder for the single-texture `DrawImage` path. It decodes
/// the same PNG/BMP/JPEG payloads the CPU raster route accepts into tightly
/// packed RGBA8; anything else reports a failed completion so the host keeps
/// the frame on the one-shot CPU fallback instead of drawing a placeholder.
pub fn vulkan_image_decoder() -> @render.RendererImageDecoder {
  @render.RendererImageDecoder::new(decode=(source, bytes) => {
    match bytes {
      None =>
        @render.ImageResourceLoadCompletion::failed(
          source,
          diagnostic="vulkan image source is unreadable",
          background_io=true,
        )
      Some(data) =>
        match @proof.sun_gpu_decode_image_bytes(data) {
          Some(decoded) =>
            @render.ImageResourceLoadCompletion::ready_decoded_rgba(
              source,
              width=decoded.width,
              height=decoded.height,
              row_bytes=decoded.width * 4,
              decoded.pixels,
              background_io=true,
            )
          None =>
            @render.ImageResourceLoadCompletion::failed(
              source,
              diagnostic="vulkan image bytes did not decode",
              background_io=true,
            )
        }
    }
  })
}

///|
/// The GPU image pass accepts exactly one `DrawImage` run on top of the visual
/// command subset. A second run would need a second texture upload the native
/// proof draw does not have; text, layers, filters and every other command
/// family stay on the one-shot CPU fallback.
pub fn vulkan_image_commands_supported(
  commands : Array[@core.DrawCommand],
) -> Bool {
  let mut image_count = 0
  let visual : Array[@core.DrawCommand] = []
  for command in commands {
    match command {
      @core.DrawImage(_) => image_count = image_count + 1
      _ => visual.push(command)
    }
  }
  image_count == 1 && vulkan_visual_commands_supported(visual)
}

///|
/// A frame takes the Vulkan image path only when it carries no host-owned
/// pixels and exactly one image run over the visual subset.
pub fn vulkan_image_frame_supported(frame : @core.DrawFrame) -> Bool {
  frame.platform_views.is_empty() &&
  frame.overlay_bounds is None &&
  vulkan_image_commands_supported(frame.commands)
}

///|

///|
/// Resolve a frame's single `DrawImage` run to decoded RGBA8 without touching
/// any device state. Missing or undecodable sources report
/// `SunVulkanProofUnsupportedCommands` so callers route the frame to CPU
/// before doing device work.
fn vulkan_resolve_image_frame(
  commands : Array[@core.DrawCommand],
  image_source : @render.HostImageSource,
) -> Result[@proof.SunGpuDecodedImage, SunVulkanProofError] {
  guard vulkan_image_commands_supported(commands) else {
    return Err(SunVulkanProofUnsupportedCommands)
  }
  let run = match @proof.sun_gpu_single_image_frame(commands) {
    Some(run) => run
    None => return Err(SunVulkanProofUnsupportedCommands)
  }
  let data = match image_source.read(run.source) {
    Some(data) => data
    None => return Err(SunVulkanProofUnsupportedCommands)
  }
  match @proof.sun_gpu_decode_image_bytes(data) {
    Some(decoded) => Ok(decoded)
    None => Err(SunVulkanProofUnsupportedCommands)
  }
}

///|
fn vulkan_draw_image_with_context(
  context : UInt64,
  width : Int32,
  height : Int32,
  commands : Array[@core.DrawCommand],
  clear : @core.Color,
  scale_factor : Double,
  decoded : @proof.SunGpuDecodedImage,
) -> Result[Bytes, SunVulkanProofError] {
  guard vulkan_image_commands_supported(commands) else {
    return Err(SunVulkanProofUnsupportedCommands)
  }
  let geometry = @metal.sun_texture_wire_geometry(
    commands~,
    width=width.to_double(),
    height=height.to_double(),
    scale_factor~,
    decoded.width,
    decoded.height,
  )
  vulkan_draw_geometry_with_context(
    context,
    width,
    height,
    geometry,
    clear,
    scale_factor,
    decoded.pixels,
    decoded.width,
    decoded.height,
  )
}

///|
/// Render a frame carrying one `DrawImage` run offscreen. The source is read
/// through `image_source` and decoded to RGBA8 before the shared texture wire
/// lowering runs; a missing or undecodable source reports
/// `SunVulkanProofUnsupportedCommands` so callers route the frame to CPU.
pub fn vulkan_image_proof_pixels(
  width~ : Int32,
  height~ : Int32,
  commands~ : Array[@core.DrawCommand],
  clear~ : @core.Color,
  image_source~ : @render.HostImageSource,
  scale_factor~ : Double = 1.0,
) -> Result[Bytes, SunVulkanProofError] {
  guard vulkan_image_commands_supported(commands) else {
    return Err(SunVulkanProofUnsupportedCommands)
  }
  let decoded = match vulkan_resolve_image_frame(commands, image_source) {
    Ok(decoded) => decoded
    Err(error) => return Err(error)
  }
  let probe = vulkan_probe()
  if probe.status != SunVulkanReady {
    return Err(SunVulkanProofNotReady(probe.status))
  }
  let context = vulkan_context_create_raw()
  if context == 0UL {
    return Err(SunVulkanProofNotReady(SunVulkanInitFailed))
  }
  let result = vulkan_draw_image_with_context(
    context, width, height, commands, clear, scale_factor, decoded,
  )
  vulkan_context_release_raw(context)
  result
}
