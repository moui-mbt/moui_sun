///|
test "iOS surface attach maps the portable shim to UnsupportedHost" {
  let metrics = @host.HostSurfaceMetrics::new(
    logical_width=48,
    logical_height=32,
    scale=2.0,
  )
  match @ios.IosHostSurface::attach(1UL, 1UL, metrics) {
    Err(@host.UnsupportedHost("ios")) => ()
    _ => fail("expected the portable iOS shim to reject an attached view")
  }
  match @ios.IosHostSurface::attach(0UL, 1UL, metrics) {
    Err(@host.UnsupportedHost("ios")) => ()
    _ => fail("expected a zero view handle to be rejected")
  }
}

///|
test "iOS frame orientation codes are stable" {
  assert_eq(@ios.TopDown.code(), 0)
  assert_eq(@ios.BottomUp.code(), 1)
}

///|
test "iOS font source reads inserted bundled bytes and fails typed for system keys" {
  let source = @ios.IosFontSource::new()
  source.insert_bundled("fonts/sun.ttf", Bytes::from_array([7, 8, 9]))
  assert_true(
    source.read_bytes("fonts/sun.ttf") == Ok(Bytes::from_array([7, 8, 9])),
  )
  assert_true(
    source.read_bytes("coretext:Helvetica") ==
    Err(@host.MissingAsset("coretext:Helvetica")),
  )
}

///|
test "iOS CoreText bridge returns typed errors when the platform bridge is absent" {
  let bridge = @ios.IosCoreTextBridge::new()
  match bridge.font_face_metrics("Helvetica", 14.0, 400, Normal) {
    Err(@host.PlatformFontQueryFailed(_)) => ()
    _ => fail("expected a typed CoreText metrics failure")
  }
  match bridge.measure_text("AB", "Helvetica", 14.0, 400, Normal) {
    Err(@host.PlatformFontQueryFailed(_)) => ()
    _ => fail("expected a typed CoreText measurement failure")
  }
  match bridge.register_font_data("SunSmoke", Bytes::from_array([1, 2, 3])) {
    Err(@host.PlatformFontRegisterFailed(_)) => ()
    _ => fail("expected a typed CoreText registration failure")
  }
}
