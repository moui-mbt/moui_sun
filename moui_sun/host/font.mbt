///|
/// Font roles discovered from the host platform.
#derive(Eq, Debug)
pub(all) enum HostPlatformFontRole {
  Sans
  Monospace
  Serif
  Symbol
}

///|
pub fn HostPlatformFontRole::code(self : HostPlatformFontRole) -> Int32 {
  match self {
    Sans => 0
    Monospace => 1
    Serif => 2
    Symbol => 3
  }
}

///|
#derive(Eq, Debug)
pub(all) struct HostPlatformFontMatch {
  role : HostPlatformFontRole
  weight : Int32
  path : String
  family : String
}

///|
pub fn HostPlatformFontMatch::new(
  role~ : HostPlatformFontRole,
  weight~ : Int32,
  path~ : String,
  family~ : String,
) -> HostPlatformFontMatch {
  { role, weight, path, family, }
}

///|
#derive(Eq, Debug)
pub(all) struct HostPlatformFontListEntry {
  path : String
  family : String
}

///|
pub fn HostPlatformFontListEntry::new(
  path~ : String,
  family~ : String,
) -> HostPlatformFontListEntry {
  { path, family, }
}

///|
#derive(Eq, Debug)
pub(all) struct HostPlatformFontDiscovery {
  matches : Array[HostPlatformFontMatch]
  entries : Array[HostPlatformFontListEntry]
}

///|
pub fn HostPlatformFontDiscovery::new(
  matches~ : Array[HostPlatformFontMatch],
  entries~ : Array[HostPlatformFontListEntry],
) -> HostPlatformFontDiscovery {
  { matches, entries, }
}

///|
pub fn HostPlatformFontDiscovery::empty() -> HostPlatformFontDiscovery {
  { matches: [], entries: [], }
}

///|
/// Font bytes plus platform font discovery.
pub(open) trait HostFontSource {
  fn read_font_bytes(Self, String) -> Result[Bytes, AssetError]
  fn host_platform_font_discovery(Self) -> Result[
    HostPlatformFontDiscovery,
    HostError,
  ]
}

///|
/// Deterministic font source for tests and embedded hosts.
pub struct MemoryFontSource {
  files : Map[String, MemoryAssetEntry]
  mut discovery : HostPlatformFontDiscovery
  mut discovery_failure : String?
}

///|
pub fn MemoryFontSource::new() -> MemoryFontSource {
  {
    files: Map([]),
    discovery: HostPlatformFontDiscovery::empty(),
    discovery_failure: None,
  }
}

///|
pub fn MemoryFontSource::with_discovery(
  self : MemoryFontSource,
  discovery : HostPlatformFontDiscovery,
) -> MemoryFontSource {
  self.discovery = discovery
  self
}

///|
pub fn MemoryFontSource::insert(
  self : MemoryFontSource,
  key : String,
  data : Bytes,
) -> Unit {
  self.files.set(key, Present(data))
}

///|
pub fn MemoryFontSource::insert_failure(
  self : MemoryFontSource,
  key : String,
  message : String,
) -> Unit {
  self.files.set(key, Failure(message))
}

///|
pub fn MemoryFontSource::fail_platform_query(
  self : MemoryFontSource,
  message : String,
) -> MemoryFontSource {
  self.discovery_failure = Some(message)
  self
}

///|
pub fn MemoryFontSource::read_bytes(
  self : MemoryFontSource,
  key : String,
) -> Result[Bytes, AssetError] {
  HostFontSource::read_font_bytes(self, key)
}

///|
pub fn MemoryFontSource::platform_font_discovery(
  self : MemoryFontSource,
) -> Result[HostPlatformFontDiscovery, HostError] {
  HostFontSource::host_platform_font_discovery(self)
}

///|
pub impl HostFontSource for MemoryFontSource with fn read_font_bytes(self, key) {
  match self.files.get(key) {
    Some(Present(data)) => Ok(data)
    Some(Failure(message)) => Err(UnreadableAsset(key, message))
    None => Err(MissingAsset(key))
  }
}

///|
pub impl HostFontSource for MemoryFontSource with fn host_platform_font_discovery(
  self,
) {
  match self.discovery_failure {
    Some(message) => Err(PlatformFontQueryFailed(message))
    None => Ok(self.discovery)
  }
}
