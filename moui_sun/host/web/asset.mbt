///|
extern "wasm" fn web_asset_bridge_available() -> Bool = "sun_web" "asset_bridge_available"

///|
extern "wasm" fn web_asset_has(key : WebBridgeString) -> Bool = "sun_web" "asset_has"

///|
extern "wasm" fn web_asset_length(key : WebBridgeString) -> Int32 = "sun_web" "asset_length"

///|
extern "wasm" fn web_asset_read_word(
  key : WebBridgeString,
  byte_offset : Int32,
) -> Int32 = "sun_web" "asset_read_word"

///|
/// Synchronous browser asset source over a preloaded JavaScript asset table.
///
/// `AssetSource` is synchronous by contract, so the browser runtime must
/// finish network fetches before the wasm module starts. Missing or unloadable
/// entries fall back to the caller-owned memory source, which keeps embedded
/// fonts and images usable without `moonbitlang/x/fs`.
pub struct BrowserAssetSource {
  fallback : @host.MemoryAssetSource
  bridge_enabled : Bool
}

///|
pub fn BrowserAssetSource::new(
  fallback : @host.MemoryAssetSource,
) -> BrowserAssetSource {
  { fallback, bridge_enabled: web_asset_bridge_available(), }
}

///|
/// Construct a source with an explicit bridge switch. Native tests and
/// deterministic fallback probes use `enabled=false` to avoid JavaScript
/// imports while exercising the same fallback path.
pub fn BrowserAssetSource::with_bridge(
  fallback : @host.MemoryAssetSource,
  enabled~ : Bool,
) -> BrowserAssetSource {
  { fallback, bridge_enabled: enabled, }
}

///|
pub fn BrowserAssetSource::bridge_enabled(self : BrowserAssetSource) -> Bool {
  self.bridge_enabled
}

///|
pub fn BrowserAssetSource::fallback(
  self : BrowserAssetSource,
) -> @host.MemoryAssetSource {
  self.fallback
}

///|
fn BrowserAssetSource::browser_has_asset(
  self : BrowserAssetSource,
  key : String,
) -> Bool {
  let handle = string_to_web(key)
  web_asset_has(handle) || self.fallback.contains(key)
}

///|
fn BrowserAssetSource::browser_read_asset(
  self : BrowserAssetSource,
  key : String,
) -> Result[Bytes, @host.AssetError] {
  if self.bridge_enabled {
    let handle = string_to_web(key)
    if web_asset_has(handle) {
      let length = web_asset_length(handle)
      if length < 0 {
        return Err(@host.UnreadableAsset(key, "invalid browser asset length"))
      }
      let data = FixedArray::make(length, b"\x00"[0])
      let mut offset = 0
      while offset < length {
        let word = web_asset_read_word(handle, offset)
        let remaining = length - offset
        let count = if remaining < 4 { remaining } else { 4 }
        for i in 0..<count {
          data[offset + i] = (word >> (i * 8)).land(0xFF).to_byte()
        }
        offset = offset + count
      }
      return Ok(Bytes::from_array(data))
    }
  }
  @host.AssetSource::read_asset_bytes(self.fallback, key)
}

///|
pub fn BrowserAssetSource::read_bytes(
  self : BrowserAssetSource,
  key : String,
) -> Result[Bytes, @host.AssetError] {
  self.browser_read_asset(key)
}

///|
pub fn BrowserAssetSource::contains(
  self : BrowserAssetSource,
  key : String,
) -> Bool {
  self.browser_has_asset(key)
}

///|
pub impl @host.AssetSource for BrowserAssetSource with fn read_asset_bytes(
  self,
  key,
) {
  self.browser_read_asset(key)
}

///|
pub impl @host.AssetSource for BrowserAssetSource with fn has_asset(self, key) {
  self.browser_has_asset(key)
}
