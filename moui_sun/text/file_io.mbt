///|
/// File I/O utilities for reading font files
/// Reads go through the host asset boundary; writes stay host-owned.

///|
/// Read a file through the host asset contract without raising.
pub fn read_file_result(path : String) -> Result[Bytes, @host.AssetError] {
  @host.FileAssetSource::new().read_bytes(path)
}

///|
/// Read a file into Bytes. This convenience wrapper preserves the historical
/// raising API while consuming the asset boundary underneath.
pub fn read_file(path : String) -> Bytes raise @fs.IOError {
  match read_file_result(path) {
    Ok(data) => data
    Err(@host.MissingAsset(key)) =>
      raise @fs.IOError::IOError("missing asset: " + key)
    Err(@host.UnreadableAsset(_, message)) =>
      raise @fs.IOError::IOError(message)
  }
}

///|
/// Check if a file exists
pub fn file_exists(path : String) -> Bool {
  @host.FileAssetSource::new().contains(path)
}

///|
/// Write bytes to a file
pub fn write_file(path : String, data : Bytes) -> Unit raise @fs.IOError {
  @fs.write_bytes_to_file(path, data)
}
