///|
let probe_current : Ref[@sun_webgpu.WebGpuGeometrySession?] = Ref(None)

///|
fn probe_session() -> @sun_webgpu.WebGpuGeometrySession? {
  probe_current.val
}

///|

///|
fn probe_scene_with_command(
  base : @contract.WebGpuScene,
  command : @contract.WebGpuSceneCommand,
) -> @contract.WebGpuScene {
  {
    width: base.width,
    height: base.height,
    background: base.background,
    commands: [command],
  }
}

///|
fn probe_scene_for_variant(variant : Int32) -> @contract.WebGpuScene {
  let base = @contract.webgpu_geometry_fixture_scene()
  match variant {
    0 => base
    1 =>
      probe_scene_with_command(
        base,
        @contract.Unsupported(@contract.UNSUPPORTED_ROUNDED_RECT),
      )
    2 =>
      probe_scene_with_command(
        base,
        @contract.Unsupported(@contract.UNSUPPORTED_PATH),
      )
    3 =>
      probe_scene_with_command(
        base,
        @contract.Unsupported(@contract.UNSUPPORTED_TEXT),
      )
    4 =>
      probe_scene_with_command(
        base,
        @contract.Unsupported(@contract.UNSUPPORTED_IMAGE),
      )
    5 =>
      probe_scene_with_command(
        base,
        @contract.Unsupported(@contract.UNSUPPORTED_TRANSFORM),
      )
    6 =>
      probe_scene_with_command(
        base,
        @contract.Unsupported(@contract.UNSUPPORTED_LAYER),
      )
    7 =>
      probe_scene_with_command(
        base,
        @contract.Unsupported(@contract.UNSUPPORTED_FILTER),
      )
    8 =>
      probe_scene_with_command(
        base,
        @contract.Unsupported(@contract.UNSUPPORTED_CLIP),
      )
    9 =>
      probe_scene_with_command(
        base,
        @contract.Unsupported(@contract.UNSUPPORTED_STROKE),
      )
    10 =>
      probe_scene_with_command(
        base,
        @contract.FillSolidRect(@contract.WebGpuSolidRectCommand::{
          rect: @contract.WebGpuRect::{ x: 4, y: 4, width: 20, height: 14, },
          color: @contract.WebGpuColor::{ r: 24, g: 84, b: 214, a: 254, },
        }),
      )
    11 => { width: 60, height: 48, background: base.background, commands: [], }
    12 =>
      probe_scene_with_command(
        base,
        @contract.FillSolidRect(@contract.WebGpuSolidRectCommand::{
          rect: @contract.WebGpuRect::{ x: 60, y: 40, width: 8, height: 16, },
          color: @contract.webgpu_fixture_solid_color,
        }),
      )
    13 =>
      probe_scene_with_command(
        base,
        @contract.FillLinearGradientRect(@contract.WebGpuLinearGradientRectCommand::{
          rect: @contract.WebGpuRect::{ x: 24, y: 18, width: 32, height: 24, },
          x0: 24,
          y0: 18,
          x1: 24,
          y1: 18,
          start_color: @contract.webgpu_fixture_gradient_start,
          end_color: @contract.webgpu_fixture_gradient_end,
        }),
      )
    14 =>
      {
        width: base.width,
        height: base.height,
        background: @contract.WebGpuColor::{ r: 248, g: 250, b: 252, a: 128, },
        commands: [],
      }
    15 => { width: 320, height: 48, background: base.background, commands: [], }
    _ => {
      let commands : Array[@contract.WebGpuSceneCommand] = []
      for _ in 0..<17 {
        commands.push(
          @contract.FillSolidRect(@contract.WebGpuSolidRectCommand::{
            rect: @contract.WebGpuRect::{ x: 4, y: 4, width: 20, height: 14, },
            color: @contract.webgpu_fixture_solid_color,
          }),
        )
      }
      {
        width: base.width,
        height: base.height,
        background: base.background,
        commands,
      }
    }
  }
}

///|
#export_name("sun_webgpu_probe_start_variant")
pub fn probe_start_variant(variant : Int32) -> Int32 {
  let scene = probe_scene_for_variant(variant)
  let session = @sun_webgpu.WebGpuGeometrySession::new(
    "sun-wasm-webgpu-geometry", scene,
  )
  session.start()
  probe_current.val = Some(session)
  session.route_code()
}

///|
#export_name("sun_webgpu_probe_readback_begin")
pub fn probe_readback_begin(stage : Int32) -> Unit {
  match probe_session() {
    Some(session) => session.readback_begin(stage)
    None => ()
  }
}

///|
#export_name("sun_webgpu_probe_readback_word")
pub fn probe_readback_word(byte_offset : Int32, word : Int32) -> Unit {
  match probe_session() {
    Some(session) => session.readback_word(byte_offset, word)
    None => ()
  }
}

///|
#export_name("sun_webgpu_probe_finish")
pub fn probe_finish() -> Int32 {
  match probe_session() {
    Some(session) => session.finish()
    None => @sun_webgpu.ROUTE_FAILED
  }
}

///|
#export_name("sun_webgpu_probe_route_code")
pub fn probe_route_code() -> Int32 {
  match probe_session() {
    Some(session) => session.route_code()
    None => @sun_webgpu.ROUTE_FAILED
  }
}

///|
#export_name("sun_webgpu_probe_failure_stage")
pub fn probe_failure_stage() -> Int32 {
  match probe_session() {
    Some(session) => session.failure_stage()
    None => @sun_webgpu.FAIL_SCENE_VALIDATION
  }
}

///|
#export_name("sun_webgpu_probe_scene_reason")
pub fn probe_scene_reason() -> Int32 {
  match probe_session() {
    Some(session) => session.scene_reason()
    None => 0
  }
}

///|
#export_name("sun_webgpu_probe_vertex_count")
pub fn probe_vertex_count() -> Int32 {
  match probe_session() {
    Some(session) => session.vertex_count()
    None => 0
  }
}

///|
#export_name("sun_webgpu_probe_index_count")
pub fn probe_index_count() -> Int32 {
  match probe_session() {
    Some(session) => session.index_count()
    None => 0
  }
}

///|
#export_name("sun_webgpu_probe_draw_count")
pub fn probe_draw_count() -> Int32 {
  match probe_session() {
    Some(session) => session.draw_count()
    None => 0
  }
}

///|
#export_name("sun_webgpu_probe_vertex_stride_bytes")
pub fn probe_vertex_stride_bytes() -> Int32 {
  match probe_session() {
    Some(session) => session.vertex_stride_bytes()
    None => 0
  }
}

///|
#export_name("sun_webgpu_probe_index_format_u32")
pub fn probe_index_format_u32() -> Int32 {
  match probe_session() {
    Some(session) => if session.index_format_u32() { 1 } else { 0 }
    None => 0
  }
}

///|
#export_name("sun_webgpu_probe_canvas_present_count")
pub fn probe_canvas_present_count() -> Int32 {
  match probe_session() {
    Some(session) => session.canvas_present_count()
    None => 0
  }
}

///|
#export_name("sun_webgpu_probe_cleanup_called")
pub fn probe_cleanup_called() -> Int32 {
  match probe_session() {
    Some(session) => if session.cleanup_called { 1 } else { 0 }
    None => 0
  }
}

///|
#export_name("sun_webgpu_probe_readback_word_count")
pub fn probe_readback_word_count() -> Int32 {
  match probe_session() {
    Some(session) => session.readback_word_count()
    None => 0
  }
}

///|
#export_name("sun_webgpu_probe_readback_byte_count")
pub fn probe_readback_byte_count() -> Int32 {
  match probe_session() {
    Some(session) => session.readback_byte_count()
    None => 0
  }
}

///|
fn probe_high(value : UInt64) -> Int32 {
  (value >> 32).to_int()
}

///|
fn probe_low(value : UInt64) -> Int32 {
  value.land(0xFFFFFFFFUL).to_int()
}

///|
#export_name("sun_webgpu_probe_expected_checksum_high")
pub fn probe_expected_checksum_high() -> Int32 {
  match probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => probe_high(parity.expected_checksum)
        None =>
          match session.reference() {
            Some(reference) => probe_high(reference.checksum)
            None => 0
          }
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_probe_expected_checksum_low")
pub fn probe_expected_checksum_low() -> Int32 {
  match probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => probe_low(parity.expected_checksum)
        None =>
          match session.reference() {
            Some(reference) => probe_low(reference.checksum)
            None => 0
          }
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_probe_actual_checksum_high")
pub fn probe_actual_checksum_high() -> Int32 {
  match probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => probe_high(parity.actual_checksum)
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_probe_actual_checksum_low")
pub fn probe_actual_checksum_low() -> Int32 {
  match probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => probe_low(parity.actual_checksum)
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_probe_has_parity")
pub fn probe_has_parity() -> Int32 {
  match probe_session() {
    Some(session) =>
      match session.parity() {
        Some(_) => 1
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_probe_checksum_matches")
pub fn probe_checksum_matches() -> Int32 {
  match probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => if parity.checksum_matches { 1 } else { 0 }
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_probe_readback_matches_cpu")
pub fn probe_readback_matches_cpu() -> Int32 {
  match probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => if parity.readback_matches_cpu { 1 } else { 0 }
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_probe_background_exact")
pub fn probe_background_exact() -> Int32 {
  match probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => if parity.background_exact { 1 } else { 0 }
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_probe_opaque_rect_exact")
pub fn probe_opaque_rect_exact() -> Int32 {
  match probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => if parity.opaque_rect_exact { 1 } else { 0 }
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_probe_gradient_exact")
pub fn probe_gradient_exact() -> Int32 {
  match probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => if parity.gradient_exact { 1 } else { 0 }
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_probe_gradient_max_delta")
pub fn probe_gradient_max_delta() -> Int32 {
  match probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => parity.gradient_max_delta
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_probe_non_clear_pixel_count")
pub fn probe_non_clear_pixel_count() -> Int32 {
  match probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => parity.non_clear_pixel_count
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_probe_opaque_pixel_count")
pub fn probe_opaque_pixel_count() -> Int32 {
  match probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => parity.opaque_pixel_count
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_probe_gradient_pixel_count")
pub fn probe_gradient_pixel_count() -> Int32 {
  match probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => parity.gradient_pixel_count
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_probe_expected_byte_count")
pub fn probe_expected_byte_count() -> Int32 {
  match probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => parity.expected_byte_count
        None =>
          match session.reference() {
            Some(reference) => reference.pixels.length()
            None => 0
          }
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_probe_actual_byte_count")
pub fn probe_actual_byte_count() -> Int32 {
  match probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => parity.actual_byte_count
        None => session.readback_byte_count()
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_probe_reference_non_clear_pixel_count")
pub fn probe_reference_non_clear_pixel_count() -> Int32 {
  match probe_session() {
    Some(session) =>
      match session.reference() {
        Some(reference) => reference.non_clear_pixel_count
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_probe_reference_checksum_high")
pub fn probe_reference_checksum_high() -> Int32 {
  match probe_session() {
    Some(session) =>
      match session.reference() {
        Some(reference) => probe_high(reference.checksum)
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_probe_reference_checksum_low")
pub fn probe_reference_checksum_low() -> Int32 {
  match probe_session() {
    Some(session) =>
      match session.reference() {
        Some(reference) => probe_low(reference.checksum)
        None => 0
      }
    None => 0
  }
}

///|
let probe_reference_cache : Ref[Bytes?] = Ref(None)

///|
fn probe_reference_bytes() -> Bytes? {
  match probe_session() {
    Some(session) =>
      match session.reference() {
        Some(reference) => Some(reference.pixels)
        None => probe_reference_cache.val
      }
    None => probe_reference_cache.val
  }
}

///|
#export_name("sun_webgpu_probe_prepare_cpu_reference")
pub fn probe_prepare_cpu_reference() -> Int32 {
  match @contract.render_webgpu_cpu_reference(probe_scene_for_variant(0)) {
    Ok(reference) => {
      probe_reference_cache.val = Some(reference.pixels)
      1
    }
    Err(_) => 0
  }
}

///|
#export_name("sun_webgpu_probe_reference_word")
pub fn probe_reference_word(word_index : Int32) -> Int32 {
  match probe_reference_bytes() {
    Some(bytes) => {
      let offset = word_index * 4
      if word_index < 0 || offset + 4 > bytes.length() {
        return 0
      }
      bytes[offset].to_int().land(0xFF) |
      (bytes[offset + 1].to_int().land(0xFF) << 8) |
      (bytes[offset + 2].to_int().land(0xFF) << 16) |
      (bytes[offset + 3].to_int().land(0xFF) << 24)
    }
    None => 0
  }
}

///|
#export_name("sun_webgpu_probe_reference_word_count")
pub fn probe_reference_word_count() -> Int32 {
  match probe_reference_bytes() {
    Some(bytes) => bytes.length() / 4
    None => 0
  }
}

///|
pub fn probe_module_probe() -> Int32 {
  0
}

///|
let image_probe_current : Ref[@sun_webgpu.WebGpuImageSession?] = Ref(None)

///|
fn image_probe_session() -> @sun_webgpu.WebGpuImageSession? {
  image_probe_current.val
}

///|
fn image_probe_command(
  scene : @contract.WebGpuScene,
) -> @contract.WebGpuImageDrawCommand {
  match scene.commands {
    [@contract.WebGpuSceneCommand::DrawImage(command)] => command
    _ => abort("image probe fixture has no image draw command")
  }
}

///|
fn image_probe_scene_for_variant(variant : Int32) -> @contract.WebGpuScene {
  let base = @contract.webgpu_image_draw_fixture_scene()
  let command = image_probe_command(base)
  match variant {
    0 => base
    1 =>
      {
        width: base.width,
        height: base.height,
        background: base.background,
        commands: [
          @contract.WebGpuSceneCommand::DrawImage(@contract.WebGpuImageDrawCommand::{
            rect: command.rect,
            texture: @contract.WebGpuImageTexture::{
              width: 8,
              height: 16,
              pixels: command.texture.pixels,
            },
          }),
        ],
      }
    2 => {
      let pixels = command.texture.pixels.to_array()
      let truncated = Bytes::from_array(pixels[:1020])
      {
        width: base.width,
        height: base.height,
        background: base.background,
        commands: [
          @contract.WebGpuSceneCommand::DrawImage(@contract.WebGpuImageDrawCommand::{
            rect: command.rect,
            texture: @contract.WebGpuImageTexture::{
              width: 16,
              height: 16,
              pixels: truncated,
            },
          }),
        ],
      }
    }
    3 => {
      let pixels = command.texture.pixels.to_array()
      pixels[3] = 254
      {
        width: base.width,
        height: base.height,
        background: base.background,
        commands: [
          @contract.WebGpuSceneCommand::DrawImage(@contract.WebGpuImageDrawCommand::{
            rect: command.rect,
            texture: @contract.WebGpuImageTexture::{
              width: 16,
              height: 16,
              pixels: Bytes::from_array(pixels),
            },
          }),
        ],
      }
    }
    4 =>
      {
        width: base.width,
        height: base.height,
        background: base.background,
        commands: [
          @contract.FillSolidRect(@contract.WebGpuSolidRectCommand::{
            rect: @contract.WebGpuRect::{ x: 4, y: 4, width: 20, height: 14, },
            color: @contract.webgpu_fixture_solid_color,
          }),
          @contract.DrawImage(command),
        ],
      }
    5 =>
      {
        width: base.width,
        height: base.height,
        background: base.background,
        commands: [@contract.Unsupported(@contract.UNSUPPORTED_TRANSFORM)],
      }
    6 =>
      {
        width: base.width,
        height: base.height,
        background: base.background,
        commands: [
          @contract.WebGpuSceneCommand::DrawImage(@contract.WebGpuImageDrawCommand::{
            rect: @contract.WebGpuRect::{ x: 49, y: 12, width: 16, height: 16, },
            texture: command.texture,
          }),
        ],
      }
    _ => base
  }
}

///|
#export_name("sun_webgpu_image_probe_start_variant")
pub fn image_probe_start_variant(variant : Int32) -> Int32 {
  let scene = image_probe_scene_for_variant(variant)
  let session = @sun_webgpu.WebGpuImageSession::new(
    "sun-wasm-webgpu-image", scene,
  )
  session.start()
  image_probe_current.val = Some(session)
  session.route_code()
}

///|
#export_name("sun_webgpu_image_probe_readback_begin")
pub fn image_probe_readback_begin(stage : Int32) -> Unit {
  match image_probe_session() {
    Some(session) => session.readback_begin(stage)
    None => ()
  }
}

///|
#export_name("sun_webgpu_image_probe_readback_word")
pub fn image_probe_readback_word(byte_offset : Int32, word : Int32) -> Unit {
  match image_probe_session() {
    Some(session) => session.readback_word(byte_offset, word)
    None => ()
  }
}

///|
#export_name("sun_webgpu_image_probe_finish")
pub fn image_probe_finish() -> Int32 {
  match image_probe_session() {
    Some(session) => session.finish()
    None => @sun_webgpu.ROUTE_FAILED
  }
}

///|
#export_name("sun_webgpu_image_probe_route_code")
pub fn image_probe_route_code() -> Int32 {
  match image_probe_session() {
    Some(session) => session.route_code()
    None => @sun_webgpu.ROUTE_FAILED
  }
}

///|
#export_name("sun_webgpu_image_probe_failure_stage")
pub fn image_probe_failure_stage() -> Int32 {
  match image_probe_session() {
    Some(session) => session.failure_stage()
    None => @sun_webgpu.FAIL_SCENE_VALIDATION
  }
}

///|
#export_name("sun_webgpu_image_probe_scene_reason")
pub fn image_probe_scene_reason() -> Int32 {
  match image_probe_session() {
    Some(session) => session.scene_reason()
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_vertex_count")
pub fn image_probe_vertex_count() -> Int32 {
  match image_probe_session() {
    Some(session) => session.vertex_count()
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_index_count")
pub fn image_probe_index_count() -> Int32 {
  match image_probe_session() {
    Some(session) => session.index_count()
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_draw_count")
pub fn image_probe_draw_count() -> Int32 {
  match image_probe_session() {
    Some(session) => session.draw_count()
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_vertex_stride_bytes")
pub fn image_probe_vertex_stride_bytes() -> Int32 {
  match image_probe_session() {
    Some(session) => session.vertex_stride_bytes()
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_index_format_u32")
pub fn image_probe_index_format_u32() -> Int32 {
  match image_probe_session() {
    Some(session) => if session.index_format_u32() { 1 } else { 0 }
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_texture_width")
pub fn image_probe_texture_width() -> Int32 {
  match image_probe_session() {
    Some(session) => session.texture_width()
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_texture_height")
pub fn image_probe_texture_height() -> Int32 {
  match image_probe_session() {
    Some(session) => session.texture_height()
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_texture_byte_count")
pub fn image_probe_texture_byte_count() -> Int32 {
  match image_probe_session() {
    Some(session) => session.texture_byte_count()
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_texture_upload_byte_count")
pub fn image_probe_texture_upload_byte_count() -> Int32 {
  match image_probe_session() {
    Some(session) => session.texture_upload_byte_count()
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_texture_upload_bytes_per_row")
pub fn image_probe_texture_upload_bytes_per_row() -> Int32 {
  match image_probe_session() {
    Some(session) => session.texture_upload_bytes_per_row()
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_texture_upload_rows")
pub fn image_probe_texture_upload_rows() -> Int32 {
  match image_probe_session() {
    Some(session) => session.texture_upload_rows()
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_texture_word_count")
pub fn image_probe_texture_word_count() -> Int32 {
  match image_probe_session() {
    Some(session) => session.texture_word_count()
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_canvas_present_count")
pub fn image_probe_canvas_present_count() -> Int32 {
  match image_probe_session() {
    Some(session) => session.canvas_present_count()
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_cleanup_called")
pub fn image_probe_cleanup_called() -> Int32 {
  match image_probe_session() {
    Some(session) => if session.cleanup_called { 1 } else { 0 }
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_readback_word_count")
pub fn image_probe_readback_word_count() -> Int32 {
  match image_probe_session() {
    Some(session) => session.readback_word_count()
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_readback_byte_count")
pub fn image_probe_readback_byte_count() -> Int32 {
  match image_probe_session() {
    Some(session) => session.readback_byte_count()
    None => 0
  }
}

///|
fn image_probe_high(value : UInt64) -> Int32 {
  (value >> 32).to_int()
}

///|
fn image_probe_low(value : UInt64) -> Int32 {
  value.land(0xFFFFFFFFUL).to_int()
}

///|
#export_name("sun_webgpu_image_probe_expected_checksum_high")
pub fn image_probe_expected_checksum_high() -> Int32 {
  match image_probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => image_probe_high(parity.expected_checksum)
        None =>
          match session.reference() {
            Some(reference) => image_probe_high(reference.checksum)
            None => 0
          }
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_expected_checksum_low")
pub fn image_probe_expected_checksum_low() -> Int32 {
  match image_probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => image_probe_low(parity.expected_checksum)
        None =>
          match session.reference() {
            Some(reference) => image_probe_low(reference.checksum)
            None => 0
          }
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_actual_checksum_high")
pub fn image_probe_actual_checksum_high() -> Int32 {
  match image_probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => image_probe_high(parity.actual_checksum)
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_actual_checksum_low")
pub fn image_probe_actual_checksum_low() -> Int32 {
  match image_probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => image_probe_low(parity.actual_checksum)
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_has_parity")
pub fn image_probe_has_parity() -> Int32 {
  match image_probe_session() {
    Some(session) =>
      match session.parity() {
        Some(_) => 1
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_checksum_matches")
pub fn image_probe_checksum_matches() -> Int32 {
  match image_probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => if parity.checksum_matches { 1 } else { 0 }
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_readback_matches_cpu")
pub fn image_probe_readback_matches_cpu() -> Int32 {
  match image_probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => if parity.readback_matches_cpu { 1 } else { 0 }
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_background_exact")
pub fn image_probe_background_exact() -> Int32 {
  match image_probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => if parity.background_exact { 1 } else { 0 }
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_image_exact")
pub fn image_probe_image_exact() -> Int32 {
  match image_probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => if parity.image_exact { 1 } else { 0 }
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_image_max_delta")
pub fn image_probe_image_max_delta() -> Int32 {
  match image_probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => parity.image_max_delta
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_non_clear_pixel_count")
pub fn image_probe_non_clear_pixel_count() -> Int32 {
  match image_probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => parity.non_clear_pixel_count
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_image_pixel_count")
pub fn image_probe_image_pixel_count() -> Int32 {
  match image_probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => parity.image_pixel_count
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_probe_count")
pub fn image_probe_probe_count() -> Int32 {
  match image_probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => parity.probes.length()
        None =>
          match session.reference() {
            Some(reference) => reference.probes.length()
            None => 0
          }
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_probes_exact")
pub fn image_probe_probes_exact() -> Int32 {
  match image_probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => {
          for probe in parity.probes {
            if !probe.matches {
              return 0
            }
          }
          1
        }
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_expected_byte_count")
pub fn image_probe_expected_byte_count() -> Int32 {
  match image_probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => parity.expected_byte_count
        None =>
          match session.reference() {
            Some(reference) => reference.pixels.length()
            None => 0
          }
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_actual_byte_count")
pub fn image_probe_actual_byte_count() -> Int32 {
  match image_probe_session() {
    Some(session) =>
      match session.parity() {
        Some(parity) => parity.actual_byte_count
        None => session.readback_byte_count()
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_reference_non_clear_pixel_count")
pub fn image_probe_reference_non_clear_pixel_count() -> Int32 {
  match image_probe_session() {
    Some(session) =>
      match session.reference() {
        Some(reference) => reference.non_clear_pixel_count
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_reference_image_pixel_count")
pub fn image_probe_reference_image_pixel_count() -> Int32 {
  match image_probe_session() {
    Some(session) =>
      match session.reference() {
        Some(reference) => reference.image_pixel_count
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_reference_texture_width")
pub fn image_probe_reference_texture_width() -> Int32 {
  match image_probe_session() {
    Some(session) =>
      match session.reference() {
        Some(reference) => reference.texture_width
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_reference_texture_height")
pub fn image_probe_reference_texture_height() -> Int32 {
  match image_probe_session() {
    Some(session) =>
      match session.reference() {
        Some(reference) => reference.texture_height
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_reference_texture_byte_count")
pub fn image_probe_reference_texture_byte_count() -> Int32 {
  match image_probe_session() {
    Some(session) =>
      match session.reference() {
        Some(reference) => reference.texture_byte_count
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_reference_checksum_high")
pub fn image_probe_reference_checksum_high() -> Int32 {
  match image_probe_session() {
    Some(session) =>
      match session.reference() {
        Some(reference) => image_probe_high(reference.checksum)
        None => 0
      }
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_reference_checksum_low")
pub fn image_probe_reference_checksum_low() -> Int32 {
  match image_probe_session() {
    Some(session) =>
      match session.reference() {
        Some(reference) => image_probe_low(reference.checksum)
        None => 0
      }
    None => 0
  }
}

///|
let image_probe_reference_cache : Ref[Bytes?] = Ref(None)

///|
fn image_probe_reference_bytes() -> Bytes? {
  match image_probe_session() {
    Some(session) =>
      match session.reference() {
        Some(reference) => Some(reference.pixels)
        None => image_probe_reference_cache.val
      }
    None => image_probe_reference_cache.val
  }
}

///|
#export_name("sun_webgpu_image_probe_prepare_cpu_reference")
pub fn image_probe_prepare_cpu_reference() -> Int32 {
  match
    @contract.render_webgpu_cpu_reference(image_probe_scene_for_variant(0)) {
    Ok(reference) => {
      image_probe_reference_cache.val = Some(reference.pixels)
      1
    }
    Err(_) => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_reference_word")
pub fn image_probe_reference_word(word_index : Int32) -> Int32 {
  match image_probe_reference_bytes() {
    Some(bytes) => {
      let offset = word_index * 4
      if word_index < 0 || offset + 4 > bytes.length() {
        return 0
      }
      bytes[offset].to_int().land(0xFF) |
      (bytes[offset + 1].to_int().land(0xFF) << 8) |
      (bytes[offset + 2].to_int().land(0xFF) << 16) |
      (bytes[offset + 3].to_int().land(0xFF) << 24)
    }
    None => 0
  }
}

///|
#export_name("sun_webgpu_image_probe_reference_word_count")
pub fn image_probe_reference_word_count() -> Int32 {
  match image_probe_reference_bytes() {
    Some(bytes) => bytes.length() / 4
    None => 0
  }
}
