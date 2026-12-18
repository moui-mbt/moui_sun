///|
fn native_text_test_temp_env(name : String) -> String? {
  match @env.get_env_var(name) {
    Some(value) => {
      let clean = value.trim().to_owned()
      if clean == "" {
        None
      } else {
        Some(clean)
      }
    }
    None => None
  }
}

///|
fn native_text_test_temp_path(filename : String) -> String {
  let names = ["MOUI_TEST_TMPDIR", "TMPDIR", "TEMP", "TMP"]
  let mut dir = "/tmp"
  for name in names {
    match native_text_test_temp_env(name) {
      Some(value) => {
        dir = value
        break
      }
      None => ()
    }
  }
  let chars = dir.to_array()
  if chars.length() == 0 {
    filename
  } else if chars[chars.length() - 1] == '/' ||
    chars[chars.length() - 1] == '\\' {
    dir + filename
  } else {
    dir + "/" + filename
  }
}

///|
test "FileFontLoader reports missing and unreadable font sources" {
  let loader = @native.FileFontLoader::new()
  match @text.load_font_data(loader, "ui") {
    Err(@text.MissingFontData("ui")) => ()
    _ => abort("expected missing file font source")
  }

  let missing_path = native_text_test_temp_path("sun-font-loader-missing.ttf")
  let source = @native.FontFileSource::new(missing_path, font_index=3)
  assert_eq(source.get_path(), missing_path)
  assert_eq(source.get_font_index(), 3)
  ignore(loader.insert("ui", source))
  assert_eq(loader.len(), 1)
  assert_true(loader.contains("ui"))
  match @text.load_font_data(loader, "ui") {
    Err(@text.FontFileReadFailed("ui", path)) => assert_eq(path, missing_path)
    _ => abort("expected unreadable file font source")
  }
}
