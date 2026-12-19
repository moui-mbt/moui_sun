///|
/// Font source for an Android app.
///
/// Android apps ship fonts inside assets or an APK, not as ordinary files, so
/// the adapter accepts explicit font bytes and optional extracted-file keys.
/// Platform discovery goes through the accepted `android.text`/`Paint` bridge
/// and never fabricates font bytes for a `android:<family>` system key.
pub struct AndroidFontSource {
  bundled : @host.MemoryFontSource
  mut bundle_root : String?
}

///|
pub fn AndroidFontSource::new() -> AndroidFontSource {
  { bundled: @host.MemoryFontSource::new(), bundle_root: None, }
}

///|
pub fn AndroidFontSource::with_bundle_root(
  self : AndroidFontSource,
  root : String,
) -> AndroidFontSource {
  self.bundle_root = Some(root)
  self
}

///|
pub fn AndroidFontSource::insert_bundled(
  self : AndroidFontSource,
  key : String,
  data : Bytes,
) -> Unit {
  self.bundled.insert(key, data)
}

///|
fn android_bundle_path(source : AndroidFontSource, key : String) -> String? {
  match source.bundle_root {
    Some(root) =>
      if root.is_empty() {
        None
      } else if root.has_suffix("/") {
        Some(root + key)
      } else {
        Some(root + "/" + key)
      }
    None => None
  }
}

///|
pub fn AndroidFontSource::read_bytes(
  self : AndroidFontSource,
  key : String,
) -> Result[Bytes, @host.AssetError] {
  @host.HostFontSource::read_font_bytes(self, key)
}

///|
pub fn AndroidFontSource::platform_font_discovery(
  self : AndroidFontSource,
) -> Result[@host.HostPlatformFontDiscovery, @host.HostError] {
  @host.HostFontSource::host_platform_font_discovery(self)
}

///|
pub impl @host.HostFontSource for AndroidFontSource with fn read_font_bytes(
  self,
  key,
) {
  match self.bundled.read_bytes(key) {
    Ok(data) => Ok(data)
    Err(_) =>
      match android_bundle_path(self, key) {
        Some(path) =>
          if @fs.path_exists(path) {
            let data : Bytes? = Some(@fs.read_file_to_bytes(path)) catch {
              _ => None
            }
            match data {
              Some(data) => Ok(data)
              None =>
                Err(
                  @host.UnreadableAsset(
                    key, "bundled Android font is unreadable",
                  ),
                )
            }
          } else {
            Err(@host.MissingAsset(key))
          }
        None => Err(@host.MissingAsset(key))
      }
  }
}

///|
pub impl @host.HostFontSource for AndroidFontSource with fn host_platform_font_discovery(
  self,
) {
  ignore(self)
  AndroidTextBridge::new().font_discovery()
}
