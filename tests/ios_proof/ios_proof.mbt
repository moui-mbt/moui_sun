///|
let ios_proof_logical_width : Int32 = 48

///|
let ios_proof_logical_height : Int32 = 32

///|
let ios_proof_scale : Double = 2.0

///|
let ios_proof_checksum_value : Ref[UInt64] = Ref(0UL)

///|
let ios_proof_coretext_smoke_font_registered : Ref[Bool] = Ref(false)

///|
fn ios_proof_render_scene() -> Result[@graphics.Canvas, String] {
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
pub fn ios_proof_scene_checksum() -> UInt64 {
  match ios_proof_render_scene() {
    Ok(canvas) => @scene.smoke_canvas_checksum(canvas)
    Err(_) => 0UL
  }
}

///|
fn ios_proof_present_scene(
  view_handle : UInt64,
  layer_handle : UInt64,
  layer_scale : Double,
) -> Int32 {
  let metrics = @host.HostSurfaceMetrics::new(
    logical_width=ios_proof_logical_width,
    logical_height=ios_proof_logical_height,
    scale=layer_scale,
  )
  let surface = match
    @ios.IosHostSurface::attach(
      view_handle,
      layer_handle,
      metrics,
      orientation=@ios.TopDown,
    ) {
    Ok(surface) => surface
    Err(_) => return 2
  }
  let canvas = match ios_proof_render_scene() {
    Ok(canvas) => canvas
    Err(_) => return 3
  }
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
  let frame = @host.RgbaFrame::new(
    width~,
    height~,
    row_bytes=width * 4,
    pixels~,
  )
  match surface.present_rgba(frame) {
    Ok(_) => ()
    Err(_) => return 4
  }
  ios_proof_checksum_value.val = checksum
  if checksum != @scene.smoke_native_baseline {
    return 5
  }
  if layer_scale != ios_proof_scale {
    return 6
  }
  0
}

///|
#export_name("moui_ios_proof_run")
pub fn ios_proof_run(
  view_handle : UInt64,
  layer_handle : UInt64,
  layer_scale : Double,
) -> Int32 {
  ios_proof_present_scene(view_handle, layer_handle, layer_scale)
}

///|
#export_name("moui_ios_proof_checksum")
pub fn ios_proof_checksum() -> UInt64 {
  ios_proof_checksum_value.val
}

///|
#export_name("moui_ios_proof_baseline")
pub fn ios_proof_baseline() -> UInt64 {
  @scene.smoke_native_baseline
}

///|
#export_name("moui_ios_proof_logical_width")
pub fn ios_proof_logical_width_export() -> Int32 {
  ios_proof_logical_width
}

///|
#export_name("moui_ios_proof_logical_height")
pub fn ios_proof_logical_height_export() -> Int32 {
  ios_proof_logical_height
}

///|
#export_name("moui_ios_proof_scale")
pub fn ios_proof_scale_export() -> Double {
  ios_proof_scale
}

///|
fn ios_proof_coretext_smoke() -> Int32 {
  let bridge = @ios.IosCoreTextBridge::new()
  let mut status : Int32 = 0
  let discovery = match bridge.font_discovery() {
    Ok(discovery) => discovery
    Err(_) => {
      status = status | 1
      return status
    }
  }
  if discovery.matches.is_empty() {
    status = status | 1
  }
  let system_name = match bridge.system_font_name(14.0, 400, Normal) {
    Ok(name) => name
    Err(_) => {
      status = status | 2
      return status
    }
  }
  let system_metrics = match
    bridge.font_face_metrics(system_name, 14.0, 400, @ios.Normal) {
    Ok(metrics) => metrics
    Err(_) => {
      status = status | 2
      return status
    }
  }
  if system_metrics.get_line_height() <= 0.0 {
    status = status | 2
  }
  let layout = match
    bridge.measure_text("AB", system_name, 14.0, 400, @ios.Normal) {
    Ok(layout) => layout
    Err(_) => {
      status = status | 4
      return status
    }
  }
  if layout.get_width() <= 0.0 || layout.get_caret_positions().length() != 3 {
    status = status | 4
  }
  if !ios_proof_coretext_smoke_font_registered.val {
    match bridge.register_font_data("SunSmoke", @scene.smoke_font_bytes()) {
      Ok(_) => ios_proof_coretext_smoke_font_registered.val = true
      Err(_) => status = status | 8
    }
  }
  if status.land(8) == 0 {
    match bridge.font_face_metrics("SunSmoke", 14.0, 400, @ios.Normal) {
      Ok(metrics) =>
        if metrics.get_line_height() <= 0.0 {
          status = status | 16
        }
      Err(_) => status = status | 16
    }
  }
  status
}

///|
#export_name("moui_ios_proof_coretext_check")
pub fn ios_proof_coretext_check() -> Int32 {
  ios_proof_coretext_smoke()
}
