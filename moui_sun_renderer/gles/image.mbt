///|
/// Renderer-owned decoder for the single-texture `DrawImage` path. It decodes
/// the same PNG/BMP/JPEG payloads the CPU raster route accepts into tightly
/// packed RGBA8; anything else reports a failed completion so the host keeps
/// the frame on the one-shot CPU fallback instead of drawing a placeholder.
pub fn gles_image_decoder() -> @render.RendererImageDecoder {
  @render.RendererImageDecoder::new(decode=(source, bytes) => {
    match bytes {
      None =>
        @render.ImageResourceLoadCompletion::failed(
          source,
          diagnostic="gles image source is unreadable",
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
              diagnostic="gles image bytes did not decode",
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
pub fn gles_image_commands_supported(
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
  image_count == 1 && gles_commands_supported(visual)
}

///|
/// A frame takes the GLES image path only when it carries no host-owned
/// pixels and exactly one image run over the visual subset.
pub fn gles_image_frame_supported(frame : @core.DrawFrame) -> Bool {
  frame.platform_views.is_empty() &&
  frame.overlay_bounds is None &&
  gles_image_commands_supported(frame.commands)
}

///|

///|
/// Resolve a frame's single `DrawImage` run to decoded RGBA8 without touching
/// any device state. Missing or undecodable sources report
/// `SunGlesProofUnsupportedCommands` so callers route the frame to CPU before
/// doing device work.
fn gles_resolve_image_frame(
  commands : Array[@core.DrawCommand],
  image_source : @render.HostImageSource,
) -> Result[@proof.SunGpuDecodedImage, SunGlesProofError] {
  guard gles_image_commands_supported(commands) else {
    return Err(SunGlesProofUnsupportedCommands)
  }
  let run = match @proof.sun_gpu_single_image_frame(commands) {
    Some(run) => run
    None => return Err(SunGlesProofUnsupportedCommands)
  }
  let data = match image_source.read(run.source) {
    Some(data) => data
    None => return Err(SunGlesProofUnsupportedCommands)
  }
  match @proof.sun_gpu_decode_image_bytes(data) {
    Some(decoded) => Ok(decoded)
    None => Err(SunGlesProofUnsupportedCommands)
  }
}

///|
fn gles_draw_image_with_context(
  context : UInt64,
  width : Int32,
  height : Int32,
  commands : Array[@core.DrawCommand],
  clear : @core.Color,
  scale_factor : Double,
  decoded : @proof.SunGpuDecodedImage,
) -> Result[Bytes, SunGlesProofError] {
  guard gles_image_commands_supported(commands) else {
    return Err(SunGlesProofUnsupportedCommands)
  }
  let geometry = @metal.sun_texture_wire_geometry(
    commands~,
    width=width.to_double(),
    height=height.to_double(),
    scale_factor~,
    decoded.width,
    decoded.height,
  )
  gles_draw_geometry_with_context(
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
/// `SunGlesProofUnsupportedCommands` so callers route the frame to CPU.
pub fn gles_image_proof_pixels(
  width~ : Int32,
  height~ : Int32,
  commands~ : Array[@core.DrawCommand],
  clear~ : @core.Color,
  image_source~ : @render.HostImageSource,
  scale_factor~ : Double = 1.0,
) -> Result[Bytes, SunGlesProofError] {
  guard gles_image_commands_supported(commands) else {
    return Err(SunGlesProofUnsupportedCommands)
  }
  let decoded = match gles_resolve_image_frame(commands, image_source) {
    Ok(decoded) => decoded
    Err(error) => return Err(error)
  }
  let probe = gles_probe()
  if probe.status != SunGlesReady {
    return Err(SunGlesProofNotReady(probe.status))
  }
  let context = gles_context_create_raw()
  if context == 0UL {
    return Err(SunGlesProofNotReady(SunGlesInitFailed))
  }
  let result = gles_draw_image_with_context(
    context, width, height, commands, clear, scale_factor, decoded,
  )
  gles_context_release_raw(context)
  result
}
