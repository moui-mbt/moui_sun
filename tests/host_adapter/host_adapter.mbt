///|
fn host_adapter_test_temp_env(name : String) -> String? {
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
fn host_adapter_test_temp_dir() -> String {
  let names = ["MOUI_TEST_TMPDIR", "TMPDIR", "TEMP", "TMP"]
  for name in names {
    match host_adapter_test_temp_env(name) {
      Some(value) => return value
      None => ()
    }
  }
  "/tmp"
}

///|
fn host_adapter_test_temp_path(filename : String) -> String {
  let dir = host_adapter_test_temp_dir()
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
test "fake adapters support success and typed failure paths" {
  let surface = @host.MemorySurface::new(
    @host.HostSurfaceMetrics::new(logical_width=2, logical_height=2),
  )
  let frame = @host.RgbaFrame::new(
    width=2,
    height=2,
    row_bytes=8,
    pixels=Bytes::from_array(Array::make(16, 0)),
  )
  assert_true(surface.present_rgba(frame) == Ok(()))
  assert_eq(surface.present_count(), 1)

  let source = @host.MemoryAssetSource::new()
  source.insert("icon.rgba", Bytes::from_array([1, 2, 3, 4]))
  source.insert_failure("broken.rgba", "read denied")
  assert_true(
    source.read_bytes("icon.rgba") == Ok(Bytes::from_array([1, 2, 3, 4])),
  )
  assert_true(
    source.read_bytes("broken.rgba") ==
    Err(@host.UnreadableAsset("broken.rgba", "read denied")),
  )
  assert_true(
    source.read_bytes("missing.rgba") == Err(@host.MissingAsset("missing.rgba")),
  )
}

///|
test "file asset source propagates missing and read errors" {
  let source = @host_native.FileAssetSource::new()
  let missing = host_adapter_test_temp_path(
    "moui-sun-host-adapter-missing-9a7d4c.rgba",
  )
  @fs.remove_file(missing) catch {
    _ => ()
  }
  assert_true(source.read_bytes(missing) == Err(@host.MissingAsset(missing)))
  assert_true(
    @text_native.read_file_result(missing) == Err(@host.MissingAsset(missing)),
  )

  let unreadable = host_adapter_test_temp_path(
    "moui-sun-host-adapter-read-error-dir",
  )
  @fs.remove_dir(unreadable) catch {
    _ => ()
  }
  @fs.create_dir(unreadable) catch {
    _ => fail("failed to create the asset read-error fixture directory")
  }
  defer (@fs.remove_dir(unreadable) catch { _ => () })
  match source.read_bytes(unreadable) {
    Err(@host.UnreadableAsset(key, message)) => {
      assert_eq(key, unreadable)
      assert_true(!message.is_empty())
    }
    _ => fail("expected a typed unreadable-asset error for a directory")
  }
}

///|
test "native host surface matches native surface dimensions and errors" {
  let metrics = @host.HostSurfaceMetrics::new(logical_width=4, logical_height=2)
  let surface = @host_native.NativeHostSurface::new(0, metrics)
  let native = @softbuffer.NativeSurface::new(0, 4, 2)
  assert_eq(surface.native_width(), native.get_width())
  assert_eq(surface.native_height(), native.get_height())
  assert_true(surface.pixel_size() == @host.HostPixelSize::new(4, 2))

  let resized = @host.HostSurfaceMetrics::new(
    logical_width=3,
    logical_height=2,
    scale=1.5,
  )
  assert_true(surface.resize(resized) == Ok(()))
  native.resize(5, 3)
  assert_eq(surface.native_width(), native.get_width())
  assert_eq(surface.native_height(), native.get_height())
  assert_true(surface.pixel_size() == @host.HostPixelSize::new(5, 3))

  let bad_rows = @host.RgbaFrame::new(
    width=5,
    height=3,
    row_bytes=12,
    pixels=Bytes::from_array(Array::make(60, 0)),
  )
  let expected = @graphics.PresentError::InvalidRowBytes(12, 20)
  assert_true(
    surface.present_rgba(bad_rows) == Err(@host.PresentFailed(expected)),
  )
  assert_true(
    native.present_bytes(5, 3, 12, bad_rows.get_pixels()) == Err(expected),
  )

  let wrong_size = @host.RgbaFrame::new(
    width=4,
    height=2,
    row_bytes=16,
    pixels=Bytes::from_array(Array::make(32, 0)),
  )
  let expected_size = @graphics.PresentError::SizeMismatch(5, 3, 4, 2)
  assert_true(
    surface.present_rgba(wrong_size) == Err(@host.PresentFailed(expected_size)),
  )
  assert_true(
    native.present_bytes(4, 2, 16, wrong_size.get_pixels()) ==
    Err(expected_size),
  )
}

///|
test "mobile adapter stubs remain typed unsupported hosts" {
  let metrics = @host.HostSurfaceMetrics::new(logical_width=2, logical_height=2)
  assert_true(
    @host.ios_host_surface(metrics) == Err(@host.UnsupportedHost("ios")),
  )
  assert_true(
    @host.android_host_surface(metrics) == Err(@host.UnsupportedHost("android")),
  )
  assert_true(
    @host.harmonyos_host_surface(metrics) ==
    Err(@host.UnsupportedHost("harmonyos")),
  )
}
