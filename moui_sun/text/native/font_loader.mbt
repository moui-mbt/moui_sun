///|
/// One file-backed font source registered in a loader.
#derive(Eq, Debug)
struct FontFileSource {
  path : String
  font_index : Int32
}

///|
pub extend FontFileSource with Debug::{to_repr}

///|
pub extend FontFileSource with Eq::{not_equal, equal}

///|
/// File-backed font loader keyed by caller-provided resource names.
#derive(Debug)
struct FileFontLoader {
  mut sources : Map[String, FontFileSource]
}

///|
pub extend FileFontLoader with Debug::{to_repr}

///|
pub extend FileFontLoader with @text.FontLoader::{load_font_data}

///|
/// Create a file-backed font source.
pub fn FontFileSource::new(
  path : String,
  font_index~ : Int32 = 0,
) -> FontFileSource {
  { path, font_index, }
}

///|
/// Return the file path for this source.
pub fn FontFileSource::get_path(self : FontFileSource) -> String {
  self.path
}

///|
/// Return the face index inside the font file.
pub fn FontFileSource::get_font_index(self : FontFileSource) -> Int32 {
  self.font_index
}

///|
/// Create an empty file-backed font loader.
pub fn FileFontLoader::new() -> FileFontLoader {
  { sources: Map([]), }
}

///|
/// Return the number of registered file-backed font entries.
pub fn FileFontLoader::len(self : FileFontLoader) -> Int32 {
  self.sources.length()
}

///|
/// Return whether this loader has no registered file-backed font entries.
pub fn FileFontLoader::is_empty(self : FileFontLoader) -> Bool {
  self.len() is 0
}

///|
/// Return whether this loader has a source for a key.
pub fn FileFontLoader::contains(self : FileFontLoader, key : String) -> Bool {
  self.sources.contains(key)
}

///|
/// Register or replace a file source for a key.
pub fn FileFontLoader::insert(
  self : FileFontLoader,
  key : String,
  source : FontFileSource,
) -> FontFileSource {
  self.sources[key] = source
  source
}

///|
/// Remove a registered file source.
pub fn FileFontLoader::remove(self : FileFontLoader, key : String) -> Unit {
  self.sources.remove(key)
}

///|
/// Drop all registered file sources.
pub fn FileFontLoader::clear(self : FileFontLoader) -> Unit {
  self.sources = Map([])
}

///|
pub impl @text.FontLoader for FileFontLoader with fn load_font_data(self, key) {
  match self.sources.get(key) {
    Some(source) =>
      match read_file_result(source.path) {
        Ok(data) => Ok(@text.FontData::new(data, font_index=source.font_index))
        Err(_) => Err(@text.FontFileReadFailed(key, source.path))
      }
    None => Err(@text.MissingFontData(key))
  }
}
