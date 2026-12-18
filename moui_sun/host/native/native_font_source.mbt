///|
/// Native font source backed by the checked-in platform font query bridge and
/// the same unreadable-path cache the renderer already uses.
pub struct NativeFontSource {
  marker : Unit
}

///|
pub fn NativeFontSource::new() -> NativeFontSource {
  { marker: (), }
}

///|
pub fn NativeFontSource::read_bytes(
  self : NativeFontSource,
  key : String,
) -> Result[Bytes, @host.AssetError] {
  @host.HostFontSource::read_font_bytes(self, key)
}

///|
pub fn NativeFontSource::platform_font_discovery(
  self : NativeFontSource,
) -> Result[@host.HostPlatformFontDiscovery, @host.HostError] {
  @host.HostFontSource::host_platform_font_discovery(self)
}

///|
fn sun_host_font_role(
  role : @font_query.SunPlatformFontRole,
) -> @host.HostPlatformFontRole {
  match role {
    @font_query.Sans => @host.Sans
    @font_query.Monospace => @host.Monospace
    @font_query.Serif => @host.Serif
    @font_query.Symbol => @host.Symbol
  }
}

///|
fn sun_host_font_discovery(
  discovery : @font_query.SunPlatformFontDiscovery,
) -> @host.HostPlatformFontDiscovery {
  let matches : Array[@host.HostPlatformFontMatch] = []
  for entry in discovery.matches {
    matches.push(
      @host.HostPlatformFontMatch::new(
        role=sun_host_font_role(entry.role),
        weight=entry.weight,
        path=entry.path,
        family=entry.family,
      ),
    )
  }
  let entries : Array[@host.HostPlatformFontListEntry] = []
  for entry in discovery.entries {
    entries.push(
      @host.HostPlatformFontListEntry::new(path=entry.path, family=entry.family),
    )
  }
  @host.HostPlatformFontDiscovery::new(matches~, entries~)
}

///|
pub impl @host.HostFontSource for NativeFontSource with fn read_font_bytes(
  self,
  key,
) {
  ignore(self)
  match @font_query.sun_platform_font_file_data(key) {
    Some(data) => Ok(data)
    None =>
      if @fs.path_exists(key) {
        Err(@host.UnreadableAsset(key, "font file is unreadable"))
      } else {
        Err(@host.MissingAsset(key))
      }
  }
}

///|
pub impl @host.HostFontSource for NativeFontSource with fn host_platform_font_discovery(
  self,
) {
  ignore(self)
  match @font_query.sun_platform_font_discovery() {
    Some(discovery) => Ok(sun_host_font_discovery(discovery))
    None =>
      Err(@host.PlatformFontQueryFailed("platform font payload is invalid"))
  }
}
