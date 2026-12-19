///|
test "Android surface attach maps the portable shim to UnsupportedHost" {
  let metrics = @host.HostSurfaceMetrics::new(
    logical_width=48,
    logical_height=32,
    scale=2.0,
  )
  match @android.AndroidHostSurface::attach(1UL, metrics) {
    Err(@host.UnsupportedHost("android")) => ()
    _ =>
      fail("expected the portable Android shim to reject an attached Surface")
  }
  match @android.AndroidHostSurface::attach(0UL, metrics) {
    Err(@host.UnsupportedHost("android")) => ()
    _ => fail("expected a zero Surface handle to be rejected")
  }
}

///|
test "Android frame orientation codes are stable" {
  assert_eq(@android.TopDown.code(), 0)
  assert_eq(@android.BottomUp.code(), 1)
}

///|
test "Android offscreen presenter preserves tightly packed RGBA rows" {
  let metrics = @host.HostSurfaceMetrics::new(logical_width=2, logical_height=2)
  let surface = match @android.AndroidHostSurface::create_offscreen(metrics) {
    Ok(surface) => surface
    Err(_) => fail("expected an offscreen Android surface")
  }
  let pixels : Array[Byte] = [
    1, 2, 3, 255, 4, 5, 6, 255, 7, 8, 9, 255, 10, 11, 12, 255,
  ]
  let expected = Bytes::from_array(pixels)
  let frame = @host.RgbaFrame::new(
    width=2,
    height=2,
    row_bytes=8,
    pixels=expected,
  )
  assert_true(surface.present_rgba(frame) == Ok(()))
  assert_true(surface.read_rgba() == Ok(expected))
  surface.release()
}

///|
test "Android bottom-up presentation flips rows on read-back" {
  let metrics = @host.HostSurfaceMetrics::new(logical_width=2, logical_height=2)
  let surface = match
    @android.AndroidHostSurface::create_offscreen(
      metrics,
      orientation=@android.BottomUp,
    ) {
    Ok(surface) => surface
    Err(_) => fail("expected an offscreen Android surface")
  }
  let frame = @host.RgbaFrame::new(
    width=2,
    height=2,
    row_bytes=8,
    pixels=Bytes::from_array([
      1, 2, 3, 255, 4, 5, 6, 255, 7, 8, 9, 255, 10, 11, 12, 255,
    ]),
  )
  assert_true(surface.present_rgba(frame) == Ok(()))
  let expected : Array[Byte] = [
    7, 8, 9, 255, 10, 11, 12, 255, 1, 2, 3, 255, 4, 5, 6, 255,
  ]
  assert_true(surface.read_rgba() == Ok(Bytes::from_array(expected)))
  surface.release()
}

///|
test "Android offscreen resize keeps the presenter geometry honest" {
  let metrics = @host.HostSurfaceMetrics::new(logical_width=1, logical_height=1)
  let surface = match @android.AndroidHostSurface::create_offscreen(metrics) {
    Ok(surface) => surface
    Err(_) => fail("expected an offscreen Android surface")
  }
  let resized = @host.HostSurfaceMetrics::new(logical_width=2, logical_height=1)
  assert_true(surface.resize(resized) == Ok(()))
  let frame = @host.RgbaFrame::new(
    width=2,
    height=1,
    row_bytes=8,
    pixels=Bytes::from_array([1, 2, 3, 255, 4, 5, 6, 255]),
  )
  assert_true(surface.present_rgba(frame) == Ok(()))
  assert_true(
    surface.read_rgba() == Ok(Bytes::from_array([1, 2, 3, 255, 4, 5, 6, 255])),
  )
  surface.release()
}

///|
test "Android font source reads bundled bytes and stays typed for system keys" {
  let source = @android.AndroidFontSource::new()
  source.insert_bundled("fonts/sun.ttf", Bytes::from_array([7, 8, 9]))
  assert_true(
    source.read_bytes("fonts/sun.ttf") == Ok(Bytes::from_array([7, 8, 9])),
  )
  assert_true(
    source.read_bytes("android:sans-serif") ==
    Err(@host.MissingAsset("android:sans-serif")),
  )
}

///|
test "Android text bridge returns typed failures when the platform bridge is absent" {
  let bridge = @android.AndroidTextBridge::new()
  match bridge.font_discovery() {
    Ok(discovery) => {
      assert_true(discovery.matches.is_empty())
      assert_true(discovery.entries.is_empty())
    }
    Err(_) => fail("expected the portable discovery payload to decode")
  }
  match bridge.font_face_metrics("sans-serif", 14.0, 400, @android.Normal) {
    Err(@host.PlatformFontQueryFailed(_)) => ()
    _ => fail("expected a typed Android metrics failure")
  }
  match bridge.measure_text("AB", "sans-serif", 14.0, 400, @android.Normal) {
    Err(@host.PlatformFontQueryFailed(_)) => ()
    _ => fail("expected a typed Android measurement failure")
  }
  match bridge.system_font_name(14.0, 400, @android.Normal) {
    Err(@host.PlatformFontQueryFailed(_)) => ()
    _ => fail("expected a typed Android system-font failure")
  }
}
