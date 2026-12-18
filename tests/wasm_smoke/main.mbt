///|
extern "wasm" fn smoke_report(
  checksum_high : Int32,
  checksum_low : Int32,
  bridge_font_high : Int32,
  bridge_font_low : Int32,
  bridge_image_high : Int32,
  bridge_image_low : Int32,
  fallback_font_high : Int32,
  fallback_font_low : Int32,
  bridge_enabled : Int32,
  present_count : Int32,
) -> Unit = "sun_smoke" "report"

///|
fn smoke_high(value : UInt64) -> Int32 {
  (value >> 32).to_int()
}

///|
fn smoke_low(value : UInt64) -> Int32 {
  value.land(0xFFFFFFFFUL).to_int()
}

///|
fn smoke_read_asset(
  source : @host_web.BrowserAssetSource,
  key : String,
) -> Bytes {
  match @host.AssetSource::read_asset_bytes(source, key) {
    Ok(data) => data
    Err(_) => abort("smoke browser asset read failed")
  }
}

///|
fn main {
  let metrics = @host.HostSurfaceMetrics::new(
    logical_width=@scene.smoke_scene_width,
    logical_height=@scene.smoke_scene_height,
  )
  let renderer = match @sun_web.WebCpuRenderer::new("sun-wasm-smoke", metrics) {
    Ok(renderer) => renderer
    Err(_) => abort("smoke canvas2d surface could not be created")
  }

  let fallback = @host.MemoryAssetSource::new()
  fallback.insert("memory-font.ttf", @scene.smoke_font_bytes())
  let source = @host_web.BrowserAssetSource::new(fallback)

  let bridge_font_bytes = smoke_read_asset(source, "smoke-font.ttf")
  let bridge_image_bytes = smoke_read_asset(source, "smoke-image.rgba")
  let fallback_font_bytes = smoke_read_asset(source, "memory-font.ttf")

  let face = match
    @sun_web.WebCpuRenderer::register_font_asset(
      renderer, "smoke-font", source, "smoke-font.ttf",
    ) {
    Ok(face) => face
    Err(_) => abort("smoke browser font registration failed")
  }
  match @scene.draw_smoke_scene(renderer.renderer(), face, bridge_image_bytes) {
    Ok(_) => ()
    Err(_) => abort("smoke scene rasterization failed")
  }
  match @sun_web.WebCpuRenderer::present(renderer) {
    Ok(_) => ()
    Err(_) => abort("smoke canvas2d presentation failed")
  }

  let checksum = @scene.smoke_canvas_checksum(renderer.canvas())
  smoke_report(
    smoke_high(checksum),
    smoke_low(checksum),
    smoke_high(@scene.smoke_asset_hash(bridge_font_bytes)),
    smoke_low(@scene.smoke_asset_hash(bridge_font_bytes)),
    smoke_high(@scene.smoke_asset_hash(bridge_image_bytes)),
    smoke_low(@scene.smoke_asset_hash(bridge_image_bytes)),
    smoke_high(@scene.smoke_asset_hash(fallback_font_bytes)),
    smoke_low(@scene.smoke_asset_hash(fallback_font_bytes)),
    if source.bridge_enabled() {
      1
    } else {
      0
    },
    @sun_web.WebHostSurface::present_count(renderer.surface()).to_int(),
  )
}
