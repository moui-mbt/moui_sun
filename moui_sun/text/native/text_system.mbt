///|
/// Read checked font bytes from a file and register them under a
/// caller-provided key, caching the loaded data in this TextSystem.
pub fn register_font_file(
  system : @text.TextSystem,
  key : String,
  path : String,
  font_index~ : Int32 = 0,
) -> Result[@text.FontFace, @text.FontLoadError] {
  match register_font_file_result(system, key, path, font_index~) {
    Ok(result) => Ok(result.get_face())
    Err(error) => Err(error)
  }
}

///|
/// Read checked font bytes from a file, register them as in-memory font data,
/// and return registration telemetry.
pub fn register_font_file_result(
  system : @text.TextSystem,
  key : String,
  path : String,
  font_index~ : Int32 = 0,
) -> Result[@text.TextSystemFontRegistration, @text.FontLoadError] {
  system.register_font_asset_result(
    key,
    @host_native.FileAssetSource::new(),
    path,
    font_index~,
  )
}
