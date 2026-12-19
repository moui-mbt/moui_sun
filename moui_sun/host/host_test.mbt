///|
test "memory surface presents a frame and resizes through the contract" {
  let surface = @host.MemorySurface::new(
    @host.HostSurfaceMetrics::new(logical_width=3, logical_height=2, scale=2.0),
  )
  assert_true(surface.pixel_size() == @host.HostPixelSize::new(6, 4))
  let frame = @host.RgbaFrame::new(
    width=6,
    height=4,
    row_bytes=24,
    pixels=Bytes::from_array(Array::make(96, 0)),
  )
  assert_true(surface.present_rgba(frame) == Ok(()))
  assert_eq(surface.present_count(), 1)
  assert_true(
    surface.resize(
      @host.HostSurfaceMetrics::new(
        logical_width=1,
        logical_height=1,
        scale=1.0,
      ),
    ) ==
    Ok(()),
  )
  assert_true(surface.pixel_size() == @host.HostPixelSize::new(1, 1))
}

///|
test "memory surface propagates typed present errors" {
  let surface = @host.MemorySurface::new(
    @host.HostSurfaceMetrics::new(logical_width=2, logical_height=2),
  ).with_present_error(@host.UnsupportedHost("test-presenter"))
  let frame = @host.RgbaFrame::new(
    width=2,
    height=2,
    row_bytes=8,
    pixels=Bytes::from_array(Array::make(16, 0)),
  )
  assert_true(
    surface.present_rgba(frame) == Err(@host.UnsupportedHost("test-presenter")),
  )
  assert_eq(surface.present_count(), 0)
}

///|
test "memory surface validates dimensions and row bytes" {
  let surface = @host.MemorySurface::new(
    @host.HostSurfaceMetrics::new(logical_width=2, logical_height=2),
  )
  let bad_rows = @host.RgbaFrame::new(
    width=2,
    height=2,
    row_bytes=4,
    pixels=Bytes::from_array(Array::make(16, 0)),
  )
  assert_true(
    surface.present_rgba(bad_rows) ==
    Err(@host.PresentFailed(@graphics.PresentError::InvalidRowBytes(4, 8))),
  )
  let wrong_size = @host.RgbaFrame::new(
    width=1,
    height=2,
    row_bytes=4,
    pixels=Bytes::from_array(Array::make(8, 0)),
  )
  assert_true(
    surface.present_rgba(wrong_size) ==
    Err(@host.PresentFailed(@graphics.PresentError::SizeMismatch(2, 2, 1, 2))),
  )
}

///|
test "validate_rgba_frame is shared by native and browser surfaces" {
  let metrics = @host.HostSurfaceMetrics::new(
    logical_width=2,
    logical_height=2,
    scale=1.5,
  )
  let valid = @host.RgbaFrame::new(
    width=3,
    height=3,
    row_bytes=12,
    pixels=Bytes::from_array(Array::make(36, 0)),
  )
  assert_true(@host.validate_rgba_frame(metrics, valid) == Ok(()))
  let short = @host.RgbaFrame::new(
    width=3,
    height=3,
    row_bytes=12,
    pixels=Bytes::from_array(Array::make(35, 0)),
  )
  assert_true(
    @host.validate_rgba_frame(metrics, short) ==
    Err(
      @host.PresentFailed(@graphics.PresentError::PixelBufferTooSmall(35, 36)),
    ),
  )
  let empty = @host.RgbaFrame::new(
    width=0,
    height=0,
    row_bytes=0,
    pixels=Bytes::from_array([]),
  )
  assert_true(
    @host.validate_rgba_frame(metrics, empty) ==
    Err(@host.PresentFailed(@graphics.PresentError::InvalidDimensions(0, 0))),
  )
}

///|
test "memory asset source reports success, missing, and read failures" {
  let source = @host.MemoryAssetSource::new()
  source.insert("font.ttf", Bytes::from_array([1, 2, 3]))
  source.insert_failure("broken.ttf", "permission denied")
  assert_true(source.contains("font.ttf"))
  assert_true(source.read_bytes("font.ttf") == Ok(Bytes::from_array([1, 2, 3])))
  assert_true(
    source.read_bytes("missing.ttf") == Err(@host.MissingAsset("missing.ttf")),
  )
  assert_true(
    source.read_bytes("broken.ttf") ==
    Err(@host.UnreadableAsset("broken.ttf", "permission denied")),
  )
}

///|
test "memory font source resolves bytes and discovery deterministically" {
  let sans_match = @host.HostPlatformFontMatch::new(
    role=@host.Sans,
    weight=400,
    path="font.ttf",
    family="Test Sans",
  )
  let discovery = @host.HostPlatformFontDiscovery::new(matches=[sans_match], entries=[
    @host.HostPlatformFontListEntry::new(path="font.ttf", family="Test Sans"),
  ])
  let source = @host.MemoryFontSource::new().with_discovery(discovery)
  source.insert("font.ttf", Bytes::from_array([9, 8, 7]))
  assert_true(source.read_bytes("font.ttf") == Ok(Bytes::from_array([9, 8, 7])))
  match source.platform_font_discovery() {
    Ok(value) => assert_true(value == discovery)
    Err(_) => fail("expected deterministic discovery")
  }
  ignore(source.fail_platform_query("no font service"))
  assert_true(
    source.platform_font_discovery() ==
    Err(@host.PlatformFontQueryFailed("no font service")),
  )
}

///|
test "mobile adapter constructors return unsupported host errors" {
  let metrics = @host.HostSurfaceMetrics::new(logical_width=1, logical_height=1)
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

///|
test "platform descriptors expose the iOS, Android, and HarmonyOS mobile routes honestly" {
  let descriptors = @host.host_target_descriptors()
  assert_true(@host.validate_host_target_descriptors(descriptors).is_empty())
  let ios = match @host.host_target_descriptor("ios") {
    Some(descriptor) => descriptor
    None => abort("missing iOS host target descriptor")
  }
  assert_true(ios.status == @host.Supported)
  match ios.route_artifact {
    Some(path) => assert_eq(path, "scripts/ios/build.sh")
    None => abort("iOS host target descriptor has no route artifact")
  }
  let harmonyos = match @host.host_target_descriptor("harmonyos") {
    Some(descriptor) => descriptor
    None => abort("missing HarmonyOS host target descriptor")
  }
  assert_true(harmonyos.status == @host.Partial)
  match harmonyos.route_artifact {
    Some(path) => assert_eq(path, "scripts/harmonyos/build.sh")
    None => abort("HarmonyOS host target descriptor has no route artifact")
  }
  let android = match @host.host_target_descriptor("android") {
    Some(descriptor) => descriptor
    None => abort("missing Android host target descriptor")
  }
  assert_true(android.status == @host.Partial)
  match android.route_artifact {
    Some(path) => assert_eq(path, "scripts/android/build.sh")
    None => abort("Android host target descriptor has no route artifact")
  }
  for descriptor in descriptors {
    if descriptor.kind == @host.Mobile &&
      descriptor.id != "ios" &&
      descriptor.id != "android" &&
      descriptor.id != "harmonyos" {
      assert_true(descriptor.status != @host.Supported)
      assert_true(descriptor.route_artifact is None)
    }
  }
}

///|
test "descriptor validation rejects a supported target without a route" {
  let descriptors = @host.host_target_descriptors()
  let broken : Array[@host.HostTargetDescriptor] = [
    {
      id: "ios",
      kind: @host.Mobile,
      status: @host.Supported,
      route_artifact: None,
    },
    {
      id: "android",
      kind: @host.Mobile,
      status: @host.Stub,
      route_artifact: None,
    },
    {
      id: "harmonyos",
      kind: @host.Mobile,
      status: @host.Partial,
      route_artifact: None,
    },
    {
      id: "macos",
      kind: @host.Desktop,
      status: @host.Supported,
      route_artifact: Some("moui_sun/softbuffer/native_renderer.c"),
    },
    {
      id: "windows",
      kind: @host.Desktop,
      status: @host.Supported,
      route_artifact: Some("moui_sun/softbuffer/native_renderer.c"),
    },
    {
      id: "linux",
      kind: @host.Desktop,
      status: @host.Supported,
      route_artifact: Some("moui_sun_renderer/binding_factory.mbt"),
    },
  ]
  ignore(descriptors)
  assert_true(!@host.validate_host_target_descriptors(broken).is_empty())
}
