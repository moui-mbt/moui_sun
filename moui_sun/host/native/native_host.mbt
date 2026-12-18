///|
extern "C" fn sun_host_is_macos_raw() -> Int32 = "moui_sun_host_is_macos"

///|
/// Delegate to the checked-in native host probe. The probe contains no
/// graphics API dependency.
pub fn host_is_macos() -> Bool {
  sun_host_is_macos_raw() == 1
}

///|
/// Native asset source convenience entry point.
pub fn native_asset_source() -> @host.FileAssetSource {
  @host.FileAssetSource::new()
}
