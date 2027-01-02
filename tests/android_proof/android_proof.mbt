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

///|
#export_name("moui_android_proof_ime_adapter_probe")
pub fn android_proof_ime_adapter_probe() -> Int32 {
  let host = @android_ime.AndroidImeHost::new()
  let availability = host.availability()
  host.dispose()
  if host.retained_handles() != 0 {
    return 5
  }
  match availability {
    @ime.NativeReady => 1
    @ime.RuntimeUnavailable => 2
    @ime.PortableFallback => 3
    @ime.DeterministicSeam => 4
    @ime.Disposed => 6
  }
}

///|
let android_gles_proof_checksum_value : Ref[UInt64] = Ref(0UL)

///|
let android_gles_proof_non_clear_value : Ref[Int32] = Ref(0)

///|
let android_gles_scene_width : Int32 = 64

///|
let android_gles_scene_height : Int32 = 32

///|
fn android_gles_status_code(status : @gles.SunGlesStatus) -> Int32 {
  match status {
    @gles.SunGlesReady => 1
    @gles.SunGlesLoaderMissing => 2
    @gles.SunGlesNoDisplay => 3
    @gles.SunGlesNoDevice => 4
    @gles.SunGlesUnsupported => 5
    @gles.SunGlesInitFailed => 6
  }
}

///|
fn android_gles_scene() -> Array[@core.DrawCommand] {
  [
    Clear(@core.Color::white()),
    FillRect(
      @core.Rect::new(x=2.0, y=2.0, width=8.0, height=8.0),
      @core.Color::rgba(r=1.0, g=0.0, b=0.0, a=1.0),
    ),
    FillRoundedRect(
      @core.RoundedRect::new(
        rect=@core.Rect::new(x=12.0, y=2.0, width=8.0, height=8.0),
        radius=3.0,
      ),
      @core.Color::rgba(r=0.0, g=0.0, b=1.0, a=1.0),
    ),
    FillRoundedRectBrush(
      @core.RoundedRect::new(
        rect=@core.Rect::new(x=2.0, y=12.0, width=28.0, height=12.0),
        radius=0.0,
      ),
      @core.Brush::linear_gradient(
        start=@core.Point::new(x=2.0, y=12.0),
        end=@core.Point::new(x=30.0, y=12.0),
        start_color=@core.Color::rgba(r=1.0, g=0.0, b=0.0, a=1.0),
        end_color=@core.Color::rgba(r=0.0, g=0.0, b=1.0, a=1.0),
      ),
    ),
    FillRoundedRectBrush(
      @core.RoundedRect::new(
        rect=@core.Rect::new(x=40.0, y=12.0, width=20.0, height=20.0),
        radius=0.0,
      ),
      @core.Brush::radial_gradient(
        center=@core.Point::new(x=50.0, y=22.0),
        radius=9.0,
        center_color=@core.Color::rgba(r=0.0, g=1.0, b=0.0, a=1.0),
        edge_color=@core.Color::rgba(r=0.0, g=0.0, b=0.0, a=1.0),
      ),
    ),
  ]
}

///|
fn android_gles_pixel_at(
  pixels : Bytes,
  width : Int32,
  x : Int32,
  y : Int32,
) -> (Int32, Int32, Int32, Int32) {
  let index = (y * width + x) * 4
  (
    pixels[index].to_int(),
    pixels[index + 1].to_int(),
    pixels[index + 2].to_int(),
    pixels[index + 3].to_int(),
  )
}

///|
fn android_gles_rgb_near(
  pixels : Bytes,
  width : Int32,
  x : Int32,
  y : Int32,
  red~ : Int32,
  green~ : Int32,
  blue~ : Int32,
  tolerance~ : Int32,
) -> Bool {
  let (r, g, b, _a) = android_gles_pixel_at(pixels, width, x, y)
  (r - red).abs() <= tolerance &&
  (g - green).abs() <= tolerance &&
  (b - blue).abs() <= tolerance
}

///|
fn android_gles_check_scene(
  pixels : Bytes,
  width : Int32,
  height : Int32,
) -> Bool {
  pixels.length() == width * height * 4 &&
  android_gles_rgb_near(
    pixels,
    width,
    0,
    0,
    red=255,
    green=255,
    blue=255,
    tolerance=2,
  ) &&
  android_gles_rgb_near(
    pixels,
    width,
    6,
    6,
    red=255,
    green=0,
    blue=0,
    tolerance=8,
  ) &&
  android_gles_rgb_near(
    pixels,
    width,
    12,
    2,
    red=255,
    green=255,
    blue=255,
    tolerance=12,
  ) &&
  android_gles_rgb_near(
    pixels,
    width,
    16,
    6,
    red=0,
    green=0,
    blue=255,
    tolerance=8,
  ) &&
  android_gles_rgb_near(
    pixels,
    width,
    3,
    15,
    red=255,
    green=0,
    blue=0,
    tolerance=24,
  ) &&
  android_gles_rgb_near(
    pixels,
    width,
    29,
    15,
    red=0,
    green=0,
    blue=255,
    tolerance=24,
  ) &&
  android_gles_rgb_near(
    pixels,
    width,
    50,
    22,
    red=0,
    green=235,
    blue=0,
    tolerance=24,
  ) &&
  android_gles_rgb_near(
    pixels,
    width,
    59,
    22,
    red=0,
    green=0,
    blue=0,
    tolerance=8,
  ) &&
  android_gles_rgb_near(
    pixels,
    width,
    62,
    14,
    red=255,
    green=255,
    blue=255,
    tolerance=2,
  )
}

///|
fn android_gles_non_clear_count(pixels : Bytes) -> Int32 {
  let mut count = 0
  for index in 0..<(pixels.length() / 4) {
    let offset = index * 4
    if pixels[offset] != 255 ||
      pixels[offset + 1] != 255 ||
      pixels[offset + 2] != 255 ||
      pixels[offset + 3] != 255 {
      count = count + 1
    }
  }
  count
}

///|
/// Probe the system EGL/GLES stack and run the shared visual proof twice when
/// a context exists. Return 0 for a passing offscreen proof; return the typed
/// probe code (2..6) when no display/context is available, or 7..12 when a
/// ready context failed a proof check (13 when no painted pixels were found).
/// On an Android runtime this uses the NDK's
/// system libEGL/libGLESv2; on a host it is host-simulated, never a physical
/// Android device proof by itself.
#export_name("moui_android_gles_run_proof")
pub fn android_gles_run_proof() -> Int32 {
  let probe = @gles.gles_probe()
  let status_code = android_gles_status_code(probe.status)
  if probe.status != @gles.SunGlesReady {
    return status_code
  }
  let clear = @core.Color::white()
  let commands = android_gles_scene()
  let first = match
    @gles.gles_proof_pixels(
      width=android_gles_scene_width,
      height=android_gles_scene_height,
      commands~,
      clear~,
    ) {
    Ok(pixels) => pixels
    Err(_) => return 7
  }
  let second = match
    @gles.gles_proof_pixels(
      width=android_gles_scene_width,
      height=android_gles_scene_height,
      commands~,
      clear~,
    ) {
    Ok(pixels) => pixels
    Err(_) => return 8
  }
  if !android_gles_check_scene(
      first, android_gles_scene_width, android_gles_scene_height,
    ) {
    return 9
  }
  let first_hash = @gles.gles_fnv1a64(first)
  let second_hash = @gles.gles_fnv1a64(second)
  if first_hash != second_hash {
    return 10
  }
  if first.length() != second.length() {
    return 11
  }
  for index in 0..<first.length() {
    if first[index] != second[index] {
      return 12
    }
  }
  let painted = android_gles_non_clear_count(first)
  if painted <= 0 {
    return 13
  }
  android_gles_proof_checksum_value.val = first_hash
  android_gles_proof_non_clear_value.val = painted
  // 0 marks a passing proof; the probe status export remains the typed code
  // (1 when the probe is ready).
  0
}

///|
#export_name("moui_android_gles_probe_status")
pub fn android_gles_probe_status() -> Int32 {
  android_gles_status_code(@gles.gles_probe().status)
}

///|
#export_name("moui_android_gles_proof_checksum")
pub fn android_gles_proof_checksum() -> UInt64 {
  android_gles_proof_checksum_value.val
}

///|
#export_name("moui_android_gles_proof_non_clear")
pub fn android_gles_proof_non_clear() -> Int32 {
  android_gles_proof_non_clear_value.val
}
