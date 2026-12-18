///|
/// Font source for an iOS app bundle.
///
/// System faces are discovered through CoreText. A face may expose its
/// CoreText file URL or an opaque `coretext:<postscript-name>` fallback key;
/// missing or unreadable keys return typed errors instead of inventing data.
/// Bundled fonts are inserted explicitly or read from `bundle_root/<key>` and
/// registered with CoreText through the typed bridge.
pub struct IosFontSource {
  bundled : @host.MemoryFontSource
  mut bundle_root : String?
}

///|
pub fn IosFontSource::new() -> IosFontSource {
  { bundled: @host.MemoryFontSource::new(), bundle_root: None, }
}

///|
pub fn IosFontSource::with_bundle_root(
  self : IosFontSource,
  root : String,
) -> IosFontSource {
  self.bundle_root = Some(root)
  self
}

///|
pub fn IosFontSource::insert_bundled(
  self : IosFontSource,
  key : String,
  data : Bytes,
) -> Unit {
  self.bundled.insert(key, data)
}

///|
fn ios_bundle_path(source : IosFontSource, key : String) -> String? {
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
pub fn IosFontSource::read_bytes(
  self : IosFontSource,
  key : String,
) -> Result[Bytes, @host.AssetError] {
  @host.HostFontSource::read_font_bytes(self, key)
}

///|
pub fn IosFontSource::platform_font_discovery(
  self : IosFontSource,
) -> Result[@host.HostPlatformFontDiscovery, @host.HostError] {
  @host.HostFontSource::host_platform_font_discovery(self)
}

///|
pub fn IosFontSource::register_bundled_font(
  self : IosFontSource,
  family : String,
  key : String,
) -> Result[Unit, @host.HostError] {
  let data = match self.read_bytes(key) {
    Ok(data) => data
    Err(@host.MissingAsset(_)) =>
      return Err(
        @host.PlatformFontQueryFailed("bundled font is missing: \{key}"),
      )
    Err(@host.UnreadableAsset(_, message)) =>
      return Err(
        @host.PlatformFontQueryFailed(
          "bundled font is unreadable: \{key}: \{message}",
        ),
      )
  }
  IosCoreTextBridge::new().register_font_data(family, data)
}

///|
pub impl @host.HostFontSource for IosFontSource with fn read_font_bytes(
  self,
  key,
) {
  match self.bundled.read_bytes(key) {
    Ok(data) => Ok(data)
    Err(_) =>
      match ios_bundle_path(self, key) {
        Some(path) =>
          if @fs.path_exists(path) {
            let data : Bytes? = Some(@fs.read_file_to_bytes(path)) catch {
              _ => None
            }
            match data {
              Some(data) => Ok(data)
              None =>
                Err(@host.UnreadableAsset(key, "bundled font is unreadable"))
            }
          } else {
            Err(@host.MissingAsset(key))
          }
        None => Err(@host.MissingAsset(key))
      }
  }
}

///|
pub impl @host.HostFontSource for IosFontSource with fn host_platform_font_discovery(
  self,
) {
  ignore(self)
  IosCoreTextBridge::new().font_discovery()
}
