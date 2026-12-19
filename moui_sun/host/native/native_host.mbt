///|
extern "C" fn sun_host_is_macos_raw() -> Int32 = "moui_sun_host_is_macos"

///|
extern "C" fn sun_host_os_raw() -> Int32 = "moui_sun_host_os"

///|
/// Delegate to the checked-in native host probe. The probe contains no
/// graphics API dependency.
pub fn host_is_macos() -> Bool {
  sun_host_is_macos_raw() == 1
}

///|
/// Host OS class as the tiny C probe reports it: 1 macOS, 2 Linux, 3 Windows,
/// 4 Android, 0 other. Backend negotiation maps this to its own enum so the CPU
/// host package never depends on the renderer module.
pub fn host_os_code() -> Int32 {
  sun_host_os_raw()
}

///|
/// Native asset source convenience entry point.
pub fn native_asset_source() -> FileAssetSource {
  FileAssetSource::new()
}
