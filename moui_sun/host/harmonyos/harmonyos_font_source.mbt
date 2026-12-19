///|
/// Font source for a HarmonyOS app bundle.
///
/// ArkUI supplies system-family discovery and measurement. Bundled fonts are
/// inserted explicitly or read from `bundle_root/<key>` and registered through
/// the typed ArkUI bridge. System font entries use the opaque
/// `arkui:<family>` path because ArkUI does not expose system font file bytes;
/// asking this source for those bytes returns a typed `MissingAsset` instead
/// of pretending the font is embedded.
pub struct HarmonyOsFontSource {
  bundled : @host.MemoryFontSource
  mut bundle_root : String?
}

///|
pub fn HarmonyOsFontSource::new() -> HarmonyOsFontSource {
  { bundled: @host.MemoryFontSource::new(), bundle_root: None, }
}

///|
pub fn HarmonyOsFontSource::with_bundle_root(
  self : HarmonyOsFontSource,
  root : String,
) -> HarmonyOsFontSource {
  self.bundle_root = Some(root)
  self
}

///|
pub fn HarmonyOsFontSource::insert_bundled(
  self : HarmonyOsFontSource,
  key : String,
  data : Bytes,
) -> Unit {
  self.bundled.insert(key, data)
}

///|
fn harmonyos_bundle_path(source : HarmonyOsFontSource, key : String) -> String? {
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
pub fn HarmonyOsFontSource::read_bytes(
  self : HarmonyOsFontSource,
  key : String,
) -> Result[Bytes, @host.AssetError] {
  @host.HostFontSource::read_font_bytes(self, key)
}

///|
pub fn HarmonyOsFontSource::platform_font_discovery(
  self : HarmonyOsFontSource,
) -> Result[@host.HostPlatformFontDiscovery, @host.HostError] {
  @host.HostFontSource::host_platform_font_discovery(self)
}

///|
pub fn HarmonyOsFontSource::register_bundled_font(
  self : HarmonyOsFontSource,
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
  HarmonyOsPlatformTextBridge::register_font_data(
    HarmonyOsTextBridge::new(),
    family,
    data,
  )
}

///|
pub impl @host.HostFontSource for HarmonyOsFontSource with fn read_font_bytes(
  self,
  key,
) {
  match self.bundled.read_bytes(key) {
    Ok(data) => Ok(data)
    Err(_) =>
      match harmonyos_bundle_path(self, key) {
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
pub impl @host.HostFontSource for HarmonyOsFontSource with fn host_platform_font_discovery(
  self,
) {
  ignore(self)
  HarmonyOsPlatformTextBridge::font_discovery(HarmonyOsTextBridge::new())
}
