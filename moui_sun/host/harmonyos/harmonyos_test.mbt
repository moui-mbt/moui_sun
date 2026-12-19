///|
#borrow(dst, src)
extern "C" fn moui_harmonyos_copy_rgba_rows(
  dst : Bytes,
  dst_row_bytes : Int32,
  src : Bytes,
  src_row_bytes : Int32,
  width : Int32,
  height : Int32,
  orientation : Int32,
) -> Int32 = "moui_harmonyos_copy_rgba_rows"

///|
fn harmonyos_test_push_i32_le(out : Array[Byte], value : Int32) -> Unit {
  let bits = value.reinterpret_as_uint()
  out.push((bits & 0xFF).to_byte())
  out.push(((bits >> 8) & 0xFF).to_byte())
  out.push(((bits >> 16) & 0xFF).to_byte())
  out.push(((bits >> 24) & 0xFF).to_byte())
}

///|
fn harmonyos_test_push_f64_le(out : Array[Byte], value : Double) -> Unit {
  let bits = value.reinterpret_as_uint64()
  for index in 0..<8 {
    out.push(((bits >> (index * 8)) & 0xFFUL).to_byte())
  }
}

///|
fn harmonyos_test_face_metrics_payload() -> Bytes {
  let out : Array[Byte] = []
  harmonyos_test_push_i32_le(out, 1)
  harmonyos_test_push_i32_le(out, 0)
  harmonyos_test_push_f64_le(out, 10.0)
  harmonyos_test_push_f64_le(out, 2.0)
  harmonyos_test_push_f64_le(out, 3.0)
  harmonyos_test_push_f64_le(out, -7.0)
  harmonyos_test_push_f64_le(out, -5.0)
  harmonyos_test_push_f64_le(out, 15.0)
  Bytes::from_array(out)
}

///|
fn harmonyos_test_measure_payload(
  height : Double,
  baseline : Double,
  carets : Array[Double],
) -> Bytes {
  let out : Array[Byte] = []
  harmonyos_test_push_i32_le(out, carets.length() - 1)
  harmonyos_test_push_i32_le(out, 1)
  harmonyos_test_push_f64_le(out, height)
  harmonyos_test_push_f64_le(out, baseline)
  for caret in carets {
    harmonyos_test_push_f64_le(out, caret)
  }
  Bytes::from_array(out)
}

///|
fn harmonyos_test_utf32_a() -> Bytes {
  let out : Array[Byte] = []
  harmonyos_test_push_i32_le(out, 65)
  Bytes::from_array(out)
}

///|
test "HarmonyOS surface attach maps the portable shim to UnsupportedHost" {
  let metrics = @host.HostSurfaceMetrics::new(
    logical_width=48,
    logical_height=32,
    scale=2.0,
  )
  match @harmonyos.HarmonyOsHostSurface::attach(1UL, metrics) {
    Err(@host.UnsupportedHost("harmonyos")) => ()
    _ =>
      fail("expected the portable HarmonyOS shim to reject an attached surface")
  }
  match @harmonyos.HarmonyOsHostSurface::attach(0UL, metrics) {
    Err(@host.UnsupportedHost("harmonyos")) => ()
    _ => fail("expected a zero ArkUI surface id to be rejected")
  }
}

///|
test "HarmonyOS frame orientation codes are stable" {
  assert_eq(@harmonyos.TopDown.code(), 0)
  assert_eq(@harmonyos.BottomUp.code(), 1)
}

///|
test "HarmonyOS RGBA conversion honors source stride and bottom-up rows" {
  let src = Bytes::from_array([
    1, 2, 3, 4, 5, 6, 7, 8, 90, 91, 92, 93, 9, 10, 11, 12, 13, 14, 15, 16, 94, 95,
    96, 97,
  ])
  let top_down = Bytes::from_array(Array::make(16, 0))
  assert_eq(moui_harmonyos_copy_rgba_rows(top_down, 8, src, 12, 2, 2, 0), 0)
  assert_true(
    top_down ==
    Bytes::from_array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]),
  )
  let bottom_up = Bytes::from_array(Array::make(16, 0))
  assert_eq(moui_harmonyos_copy_rgba_rows(bottom_up, 8, src, 12, 2, 2, 1), 0)
  assert_true(
    bottom_up ==
    Bytes::from_array([9, 10, 11, 12, 13, 14, 15, 16, 1, 2, 3, 4, 5, 6, 7, 8]),
  )
  let invalid = Bytes::from_array(Array::make(16, 0))
  assert_eq(moui_harmonyos_copy_rgba_rows(invalid, 4, src, 12, 2, 2, 0), 1)
}

///|
test "HarmonyOS face metrics payload decodes deterministically" {
  let metrics = match
    @harmonyos.harmonyos_decode_face_metrics_payload(
      harmonyos_test_face_metrics_payload(),
    ) {
    Some(metrics) => metrics
    None => fail("expected a valid face metrics payload")
  }
  assert_eq(metrics.get_ascent(), 10.0)
  assert_eq(metrics.get_descent(), 2.0)
  assert_eq(metrics.get_leading(), 3.0)
  assert_eq(metrics.get_cap_height(), 7.0)
  assert_eq(metrics.get_x_height(), 5.0)
  assert_eq(metrics.get_line_height(), 15.0)
  assert_true(
    @harmonyos.harmonyos_decode_face_metrics_payload(Bytes::from_array([1]))
    is None,
  )
}

///|
test "HarmonyOS measurement payload includes both caret ends" {
  let utf32 = harmonyos_test_utf32_a()
  let layout = match
    @harmonyos.harmonyos_decode_measurement_payload(
      harmonyos_test_measure_payload(14.0, 2.0, [0.0, 6.0]),
      utf32,
    ) {
    Some(layout) => layout
    None => fail("expected a valid measurement payload")
  }
  assert_eq(layout.get_width(), 6.0)
  assert_eq(layout.get_height(), 14.0)
  assert_eq(layout.get_baseline(), 2.0)
  assert_true(layout.get_caret_positions() == [0.0, 6.0])
  assert_true(
    @harmonyos.harmonyos_decode_measurement_payload(
      harmonyos_test_measure_payload(14.0, 2.0, [0.0, 6.0]),
      Bytes::from_array([65, 0, 0, 0, 66, 0, 0, 0]),
    )
    is None,
  )
}

///|
test "HarmonyOS font source reads inserted bundled bytes and fails typed for system keys" {
  let source = @harmonyos.HarmonyOsFontSource::new()
  source.insert_bundled("fonts/sun.ttf", Bytes::from_array([7, 8, 9]))
  assert_true(
    source.read_bytes("fonts/sun.ttf") == Ok(Bytes::from_array([7, 8, 9])),
  )
  assert_true(
    source.read_bytes("arkui:HarmonyOS Sans") ==
    Err(@host.MissingAsset("arkui:HarmonyOS Sans")),
  )
}

///|
test "HarmonyOS ArkUI bridge returns typed errors when the platform bridge is absent" {
  let bridge = @harmonyos.HarmonyOsTextBridge::new()
  match @harmonyos.HarmonyOsPlatformTextBridge::font_discovery(bridge) {
    Ok(discovery) => {
      assert_true(discovery.matches.is_empty())
      assert_true(discovery.entries.is_empty())
    }
    Err(_) => fail("expected empty valid discovery from the portable shim")
  }
  match
    @harmonyos.HarmonyOsPlatformTextBridge::font_face_metrics(
      bridge,
      "HarmonyOS Sans",
      14.0,
      400,
      @harmonyos.Normal,
    ) {
    Err(@host.PlatformFontQueryFailed(_)) => ()
    _ => fail("expected a typed ArkUI face metrics failure")
  }
  match
    @harmonyos.HarmonyOsPlatformTextBridge::measure_text(
      bridge,
      "AB",
      "HarmonyOS Sans",
      14.0,
      400,
      @harmonyos.Normal,
    ) {
    Err(@host.PlatformFontQueryFailed(_)) => ()
    _ => fail("expected a typed ArkUI measurement failure")
  }
  match
    @harmonyos.HarmonyOsPlatformTextBridge::register_font_data(
      bridge,
      "SunSmoke",
      Bytes::from_array([1, 2, 3]),
    ) {
    Err(@host.PlatformFontRegisterFailed(_)) => ()
    _ => fail("expected a typed ArkUI registration failure")
  }
  match
    @harmonyos.HarmonyOsPlatformTextBridge::system_font_name(
      bridge,
      14.0,
      400,
      @harmonyos.Normal,
    ) {
    Err(@host.PlatformFontQueryFailed(_)) => ()
    _ => fail("expected a typed ArkUI system font failure")
  }
}
