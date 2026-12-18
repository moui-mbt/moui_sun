///|
pub impl @host.AssetSource for FileAssetSource with fn read_asset_bytes(
  self,
  key,
) {
  let path = asset_source_path(self.root, key)
  if !@fs.path_exists(path) {
    return Err(@host.MissingAsset(key))
  }
  let data = @fs.read_file_to_bytes(path) catch {
    @fs.IOError::IOError(message) =>
      return Err(@host.UnreadableAsset(key, message))
  }
  Ok(data)
}

///|
pub impl @host.AssetSource for FileAssetSource with fn has_asset(self, key) {
  @fs.path_exists(asset_source_path(self.root, key))
}

///|
/// File-backed asset source for native hosts. A root prefix makes the
/// boundary usable from tests without changing the renderer's path semantics.
pub struct FileAssetSource {
  root : String
}

///|
pub fn FileAssetSource::new() -> FileAssetSource {
  { root: "", }
}

///|
pub fn FileAssetSource::with_root(root : String) -> FileAssetSource {
  { root, }
}

///|
pub fn FileAssetSource::read_bytes(
  self : FileAssetSource,
  key : String,
) -> Result[Bytes, @host.AssetError] {
  @host.AssetSource::read_asset_bytes(self, key)
}

///|
pub fn FileAssetSource::contains(self : FileAssetSource, key : String) -> Bool {
  @host.AssetSource::has_asset(self, key)
}

///|
fn asset_source_path(root : String, key : String) -> String {
  if root.is_empty() || root.has_suffix("/") {
    root + key
  } else {
    root + "/" + key
  }
}
