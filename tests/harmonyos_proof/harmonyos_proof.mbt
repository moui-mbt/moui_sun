///|
let harmonyos_proof_logical_width : Int32 = 48

///|
let harmonyos_proof_logical_height : Int32 = 32

///|
let harmonyos_proof_scale : Double = 2.0

///|
let harmonyos_proof_checksum_value : Ref[UInt64] = Ref(0UL)

///|
fn harmonyos_proof_render_scene() -> Result[@graphics.Canvas, String] {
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
pub fn harmonyos_proof_scene_checksum() -> UInt64 {
  match harmonyos_proof_render_scene() {
    Ok(canvas) => @scene.smoke_canvas_checksum(canvas)
    Err(_) => 0UL
  }
}

///|
fn harmonyos_proof_present_scene(
  surface_id : UInt64,
  layer_scale : Double,
) -> Int32 {
  let metrics = @host.HostSurfaceMetrics::new(
    logical_width=harmonyos_proof_logical_width,
    logical_height=harmonyos_proof_logical_height,
    scale=layer_scale,
  )
  let surface = match
    @harmonyos.HarmonyOsHostSurface::attach(
      surface_id,
      metrics,
      orientation=@harmonyos.TopDown,
    ) {
    Ok(surface) => surface
    Err(_) => return 2
  }
  let canvas = match harmonyos_proof_render_scene() {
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
  harmonyos_proof_checksum_value.val = checksum
  if checksum != @scene.smoke_native_baseline {
    return 5
  }
  if layer_scale != harmonyos_proof_scale {
    return 6
  }
  0
}

///|
#export_name("moui_harmonyos_proof_run")
pub fn harmonyos_proof_run(surface_id : UInt64, layer_scale : Double) -> Int32 {
  harmonyos_proof_present_scene(surface_id, layer_scale)
}

///|
#export_name("moui_harmonyos_proof_checksum")
pub fn harmonyos_proof_checksum() -> UInt64 {
  harmonyos_proof_checksum_value.val
}

///|
#export_name("moui_harmonyos_proof_baseline")
pub fn harmonyos_proof_baseline() -> UInt64 {
  @scene.smoke_native_baseline
}

///|
#export_name("moui_harmonyos_proof_logical_width")
pub fn harmonyos_proof_logical_width_export() -> Int32 {
  harmonyos_proof_logical_width
}

///|
#export_name("moui_harmonyos_proof_logical_height")
pub fn harmonyos_proof_logical_height_export() -> Int32 {
  harmonyos_proof_logical_height
}

///|
#export_name("moui_harmonyos_proof_scale")
pub fn harmonyos_proof_scale_export() -> Double {
  harmonyos_proof_scale
}

///|
fn harmonyos_proof_arkui_text_smoke() -> Int32 {
  let bridge = @harmonyos.HarmonyOsTextBridge::new()
  let mut status : Int32 = 0
  match @harmonyos.HarmonyOsPlatformTextBridge::font_discovery(bridge) {
    Ok(_) => ()
    Err(_) => return 1
  }
  let system_name = match
    @harmonyos.HarmonyOsPlatformTextBridge::system_font_name(
      bridge,
      14.0,
      400,
      @harmonyos.Normal,
    ) {
    Ok(name) => name
    Err(_) => return 2
  }
  if system_name.is_empty() {
    return 2
  }
  let system_metrics = match
    @harmonyos.HarmonyOsPlatformTextBridge::font_face_metrics(
      bridge,
      system_name,
      14.0,
      400,
      @harmonyos.Normal,
    ) {
    Ok(metrics) => metrics
    Err(_) => return 2
  }
  if system_metrics.get_line_height() <= 0.0 {
    status = status | 2
  }
  let layout = match
    @harmonyos.HarmonyOsPlatformTextBridge::measure_text(
      bridge,
      "AB",
      system_name,
      14.0,
      400,
      @harmonyos.Normal,
    ) {
    Ok(layout) => layout
    Err(_) => return 4
  }
  if layout.get_width() <= 0.0 || layout.get_caret_positions().length() != 3 {
    status = status | 4
  }
  match
    @harmonyos.HarmonyOsPlatformTextBridge::register_font_data(
      bridge,
      "SunSmoke",
      @scene.smoke_font_bytes(),
    ) {
    Ok(_) => ()
    Err(_) => status = status | 8
  }
  if status == 0 {
    match
      @harmonyos.HarmonyOsPlatformTextBridge::font_face_metrics(
        bridge,
        "SunSmoke",
        14.0,
        400,
        @harmonyos.Normal,
      ) {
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
#export_name("moui_harmonyos_proof_text_check")
pub fn harmonyos_proof_text_check() -> Int32 {
  harmonyos_proof_arkui_text_smoke()
}
