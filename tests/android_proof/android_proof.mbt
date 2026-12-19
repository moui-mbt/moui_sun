///|
let android_proof_logical_width : Int32 = 48

///|
let android_proof_logical_height : Int32 = 32

///|
let android_proof_scale : Double = 2.0

///|
let android_proof_checksum_value : Ref[UInt64] = Ref(0UL)

///|
let android_proof_readback_checksum_value : Ref[UInt64] = Ref(0UL)

///|
fn android_proof_render_scene() -> Result[@graphics.Canvas, String] {
  let renderer = @renderer.Renderer::new(
    @graphics.Canvas::new(@scene.smoke_scene_width, @scene.smoke_scene_height),
  )
  let face = match @text.FontFace::from_bytes(@scene.smoke_font_bytes()) {
    Ok(face) => face
    Err(_) => return Err("shared Sun smoke font did not parse")
  }
  match @scene.draw_smoke_scene(renderer, face, @scene.smoke_image_bytes()) {
    Ok(_) => ()
    Err(_) => return Err("shared Sun smoke scene failed to rasterize")
  }
  Ok(renderer.get_canvas())
}

///|
pub fn android_proof_scene_checksum() -> UInt64 {
  match android_proof_render_scene() {
    Ok(canvas) => @scene.smoke_canvas_checksum(canvas)
    Err(_) => 0UL
  }
}

///|
fn android_proof_frame(canvas : @graphics.Canvas) -> (@host.RgbaFrame, UInt64) {
  let pixmap = canvas.get_pixmap()
  let width = pixmap.get_width()
  let height = pixmap.get_height()
  let pixels = pixmap.to_rgba_bytes()
  let checksum = @scene.smoke_frame_hash(
    width~,
    height~,
    row_bytes=width * 4,
    pixels~,
  )
  (
    @host.RgbaFrame::new(width~, height~, row_bytes=width * 4, pixels~),
    checksum,
  )
}

///|
fn android_proof_render_and_present(
  surface : @android.AndroidHostSurface,
) -> Int32 {
  let canvas = match android_proof_render_scene() {
    Ok(canvas) => canvas
    Err(_) => return 3
  }
  let (frame, checksum) = android_proof_frame(canvas)
  match surface.present_rgba(frame) {
    Ok(_) => ()
    Err(_) => return 4
  }
  android_proof_checksum_value.val = checksum
  if checksum != @scene.smoke_native_baseline {
    return 5
  }
  let readback = match surface.read_rgba() {
    Ok(pixels) => pixels
    Err(_) => return 6
  }
  let readback_checksum = @scene.smoke_frame_hash(
    width=frame.get_width(),
    height=frame.get_height(),
    row_bytes=frame.get_width() * 4,
    pixels=readback,
  )
  android_proof_readback_checksum_value.val = readback_checksum
  if readback_checksum != checksum {
    return 7
  }
  0
}

///|
#export_name("moui_android_proof_run_offscreen")
pub fn android_proof_run_offscreen() -> Int32 {
  let metrics = @host.HostSurfaceMetrics::new(
    logical_width=android_proof_logical_width,
    logical_height=android_proof_logical_height,
    scale=android_proof_scale,
  )
  let surface = match @android.AndroidHostSurface::create_offscreen(metrics) {
    Ok(surface) => surface
    Err(_) => return 2
  }
  let status = android_proof_render_and_present(surface)
  surface.release()
  status
}

///|
#export_name("moui_android_proof_run_surface")
pub fn android_proof_run_surface(source_handle : UInt64) -> Int32 {
  let metrics = @host.HostSurfaceMetrics::new(
    logical_width=android_proof_logical_width,
    logical_height=android_proof_logical_height,
    scale=android_proof_scale,
  )
  let surface = match
    @android.AndroidHostSurface::attach(
      source_handle,
      metrics,
      kind=@android.JniSurface,
    ) {
    Ok(surface) => surface
    Err(_) => return 2
  }
  let canvas = match android_proof_render_scene() {
    Ok(canvas) => canvas
    Err(_) => {
      surface.release()
      return 3
    }
  }
  let (frame, checksum) = android_proof_frame(canvas)
  let status = match surface.present_rgba(frame) {
    Ok(_) => {
      android_proof_checksum_value.val = checksum
      if checksum != @scene.smoke_native_baseline {
        5
      } else {
        0
      }
    }
    Err(_) => 4
  }
  surface.release()
  status
}

///|
#export_name("moui_android_proof_checksum")
pub fn android_proof_checksum() -> UInt64 {
  android_proof_checksum_value.val
}

///|
#export_name("moui_android_proof_readback_checksum")
pub fn android_proof_readback_checksum() -> UInt64 {
  android_proof_readback_checksum_value.val
}

///|
#export_name("moui_android_proof_baseline")
pub fn android_proof_baseline() -> UInt64 {
  @scene.smoke_native_baseline
}

///|
#export_name("moui_android_proof_logical_width")
pub fn android_proof_logical_width_export() -> Int32 {
  android_proof_logical_width
}

///|
#export_name("moui_android_proof_logical_height")
pub fn android_proof_logical_height_export() -> Int32 {
  android_proof_logical_height
}

///|
#export_name("moui_android_proof_scale")
pub fn android_proof_scale_export() -> Double {
  android_proof_scale
}

///|
fn android_proof_text_smoke() -> Int32 {
  let bridge = @android.AndroidTextBridge::new()
  let mut status : Int32 = 0
  let discovery = match bridge.font_discovery() {
    Ok(discovery) => discovery
    Err(_) => return 1
  }
  if discovery.matches.is_empty() {
    status = status | 1
  }
  let system_name = match bridge.system_font_name(14.0, 400, @android.Normal) {
    Ok(name) => name
    Err(_) => return 2
  }
  let metrics = match
    bridge.font_face_metrics(system_name, 14.0, 400, @android.Normal) {
    Ok(metrics) => metrics
    Err(_) => return 2
  }
  if metrics.get_line_height() <= 0.0 {
    status = status | 2
  }
  let layout = match
    bridge.measure_text("AB", system_name, 14.0, 400, @android.Normal) {
    Ok(layout) => layout
    Err(_) => return 4
  }
  if layout.get_width() <= 0.0 || layout.get_caret_positions().length() != 3 {
    status = status | 4
  }
  status
}

///|
#export_name("moui_android_proof_text_check")
pub fn android_proof_text_check() -> Int32 {
  android_proof_text_smoke()
}
