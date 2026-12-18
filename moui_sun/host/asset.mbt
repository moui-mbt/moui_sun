///|
/// Keyed byte source for fonts and other renderer assets.
pub(open) trait AssetSource {
  fn read_asset_bytes(Self, String) -> Result[Bytes, AssetError]
  fn has_asset(Self, String) -> Bool
}

///|
enum MemoryAssetEntry {
  Present(Bytes)
  Failure(String)
}

///|
/// Deterministic in-memory asset source for tests and embedded hosts.
pub struct MemoryAssetSource {
  entries : Map[String, MemoryAssetEntry]
}

///|
pub fn MemoryAssetSource::new() -> MemoryAssetSource {
  { entries: Map([]), }
}

///|
pub fn MemoryAssetSource::insert(
  self : MemoryAssetSource,
  key : String,
  data : Bytes,
) -> Unit {
  self.entries.set(key, Present(data))
}

///|
/// Insert a deterministic read failure for a key.
pub fn MemoryAssetSource::insert_failure(
  self : MemoryAssetSource,
  key : String,
  message : String,
) -> Unit {
  self.entries.set(key, Failure(message))
}

///|
pub fn MemoryAssetSource::remove(
  self : MemoryAssetSource,
  key : String,
) -> Unit {
  self.entries.remove(key)
}

///|
pub fn MemoryAssetSource::contains(
  self : MemoryAssetSource,
  key : String,
) -> Bool {
  self.entries.contains(key)
}

///|
pub fn MemoryAssetSource::read_bytes(
  self : MemoryAssetSource,
  key : String,
) -> Result[Bytes, AssetError] {
  AssetSource::read_asset_bytes(self, key)
}

///|
pub impl AssetSource for MemoryAssetSource with fn read_asset_bytes(self, key) {
  match self.entries.get(key) {
    Some(Present(data)) => Ok(data)
    Some(Failure(message)) => Err(UnreadableAsset(key, message))
    None => Err(MissingAsset(key))
  }
}

///|
pub impl AssetSource for MemoryAssetSource with fn has_asset(self, key) {
  self.entries.contains(key)
}
