///|
/// Font style understood by the Android platform text bridge.
#derive(Eq, Debug)
pub(all) enum AndroidFontStyle {
  Normal
  Italic
}

///|
pub fn AndroidFontStyle::code(self : AndroidFontStyle) -> Int32 {
  match self {
    Normal => 0
    Italic => 1
  }
}

///|
/// Face metrics returned by `android.graphics.Paint` for a resolved face.
#derive(Eq, Debug)
pub(all) struct AndroidFontFaceMetrics {
  ascent : Double
  descent : Double
  leading : Double
  cap_height : Double
  x_height : Double
  line_height : Double
}

///|
pub fn AndroidFontFaceMetrics::new(
  ascent~ : Double,
  descent~ : Double,
  leading~ : Double,
  cap_height~ : Double,
  x_height~ : Double,
  line_height~ : Double,
) -> AndroidFontFaceMetrics {
  { ascent, descent, leading, cap_height, x_height, line_height, }
}

///|
pub fn AndroidFontFaceMetrics::get_ascent(
  self : AndroidFontFaceMetrics,
) -> Double {
  self.ascent
}

///|
pub fn AndroidFontFaceMetrics::get_descent(
  self : AndroidFontFaceMetrics,
) -> Double {
  self.descent
}

///|
pub fn AndroidFontFaceMetrics::get_leading(
  self : AndroidFontFaceMetrics,
) -> Double {
  self.leading
}

///|
pub fn AndroidFontFaceMetrics::get_cap_height(
  self : AndroidFontFaceMetrics,
) -> Double {
  self.cap_height
}

///|
pub fn AndroidFontFaceMetrics::get_x_height(
  self : AndroidFontFaceMetrics,
) -> Double {
  self.x_height
}

///|
pub fn AndroidFontFaceMetrics::get_line_height(
  self : AndroidFontFaceMetrics,
) -> Double {
  self.line_height
}

///|
/// One platform text measurement. Caret positions are in pixels and include
/// both ends, matching the accepted native text bridge protocol.
#derive(Debug)
pub(all) struct AndroidTextLayout {
  width : Double
  height : Double
  baseline : Double
  caret_positions : Array[Double]
}

///|
pub fn AndroidTextLayout::new(
  width~ : Double,
  height~ : Double,
  baseline~ : Double,
  caret_positions~ : Array[Double],
) -> AndroidTextLayout {
  { width, height, baseline, caret_positions, }
}

///|
pub fn AndroidTextLayout::get_width(self : AndroidTextLayout) -> Double {
  self.width
}

///|
pub fn AndroidTextLayout::get_height(self : AndroidTextLayout) -> Double {
  self.height
}

///|
pub fn AndroidTextLayout::get_baseline(self : AndroidTextLayout) -> Double {
  self.baseline
}

///|
pub fn AndroidTextLayout::get_caret_positions(
  self : AndroidTextLayout,
) -> Array[Double] {
  self.caret_positions
}

///|
let android_text_face_metrics_version : Int32 = 1

///|
let android_text_measure_version : Int32 = 1

///|
let android_native_font_spec_version : Int32 = 1

///|
extern "C" fn moui_android_platform_font_payload() -> Bytes = "moui_android_platform_font_payload"

///|
#borrow(family_name)
extern "C" fn moui_android_text_face_metrics(
  family_name : Bytes,
  size : Double,
  weight : Int32,
  style : Int32,
) -> Bytes = "moui_android_text_face_metrics"

///|
#borrow(utf32, font_spec)
extern "C" fn moui_android_text_measure_utf32(
  utf32 : Bytes,
  font_spec : Bytes,
) -> Bytes = "moui_android_text_measure_utf32"

///|
extern "C" fn moui_android_text_system_font_name(
  size : Double,
  weight : Int32,
  style : Int32,
) -> Bytes = "moui_android_text_system_font_name"

///|
pub struct AndroidTextBridge {
  marker : Unit
}

///|
pub fn AndroidTextBridge::new() -> AndroidTextBridge {
  { marker: (), }
}

///|
fn android_i32_le(bytes : Bytes, offset : Int32) -> Int32 {
  let b0 = bytes[offset].to_uint()
  let b1 = bytes[offset + 1].to_uint()
  let b2 = bytes[offset + 2].to_uint()
  let b3 = bytes[offset + 3].to_uint()
  (b0 | (b1 << 8) | (b2 << 16) | (b3 << 24)).reinterpret_as_int()
}

///|
fn android_f64_le(bytes : Bytes, offset : Int32) -> Double {
  let mut bits : UInt64 = 0UL
  for index in 0..<8 {
    bits = bits | (bytes[offset + index].to_uint64() << (index * 8))
  }
  bits.reinterpret_as_double()
}

///|
fn android_push_i32_le(out : Array[Byte], value : Int32) -> Unit {
  let bits = value.reinterpret_as_uint()
  out.push((bits & 0xFF).to_byte())
  out.push(((bits >> 8) & 0xFF).to_byte())
  out.push(((bits >> 16) & 0xFF).to_byte())
  out.push(((bits >> 24) & 0xFF).to_byte())
}

///|
fn android_font_name_bytes(family : String) -> Bytes {
  @utf8.encode(family[:], bom=false)
}

///|
fn android_font_spec_bytes(
  family : String,
  size : Double,
  weight : Int32,
  style : AndroidFontStyle,
) -> Bytes {
  let name = android_font_name_bytes(family)
  let out : Array[Byte] = []
  android_push_i32_le(out, android_native_font_spec_version)
  android_push_i32_le(out, (size * 64.0).round().to_int())
  android_push_i32_le(out, weight)
  android_push_i32_le(out, style.code())
  android_push_i32_le(out, 1)
  android_push_i32_le(out, name.length())
  for byte in name {
    out.push(byte)
  }
  Bytes::from_array(out)
}

///|
fn android_utf32_bytes(text : String) -> Bytes {
  let out : Array[Byte] = []
  for ch in text {
    let code = ch.to_int()
    out.push((code & 0xFF).to_byte())
    out.push(((code >> 8) & 0xFF).to_byte())
    out.push(((code >> 16) & 0xFF).to_byte())
    out.push(((code >> 24) & 0xFF).to_byte())
  }
  Bytes::from_array(out)
}

///|
fn android_host_font_role(
  role : @font_query.SunPlatformFontRole,
) -> @host.HostPlatformFontRole {
  match role {
    @font_query.Sans => @host.Sans
    @font_query.Monospace => @host.Monospace
    @font_query.Serif => @host.Serif
    @font_query.Symbol => @host.Symbol
  }
}

///|
fn android_host_font_discovery(
  discovery : @font_query.SunPlatformFontDiscovery,
) -> @host.HostPlatformFontDiscovery {
  let matches : Array[@host.HostPlatformFontMatch] = []
  for entry in discovery.matches {
    matches.push(
      @host.HostPlatformFontMatch::new(
        role=android_host_font_role(entry.role),
        weight=entry.weight,
        path=entry.path,
        family=entry.family,
      ),
    )
  }
  let entries : Array[@host.HostPlatformFontListEntry] = []
  for entry in discovery.entries {
    entries.push(
      @host.HostPlatformFontListEntry::new(path=entry.path, family=entry.family),
    )
  }
  @host.HostPlatformFontDiscovery::new(matches~, entries~)
}

///|
pub fn AndroidTextBridge::font_discovery(
  self : AndroidTextBridge,
) -> Result[@host.HostPlatformFontDiscovery, @host.HostError] {
  ignore(self)
  match
    @font_query.sun_decode_platform_font_payload(
      moui_android_platform_font_payload(),
    ) {
    Some(discovery) => Ok(android_host_font_discovery(discovery))
    None =>
      Err(
        @host.PlatformFontQueryFailed(
          "Android platform font discovery payload is invalid",
        ),
      )
  }
}

///|
pub fn AndroidTextBridge::font_face_metrics(
  self : AndroidTextBridge,
  family : String,
  size : Double,
  weight : Int32,
  style : AndroidFontStyle,
) -> Result[AndroidFontFaceMetrics, @host.HostError] {
  ignore(self)
  if family.is_empty() || size <= 0.0 {
    return Err(
      @host.PlatformFontQueryFailed(
        "Android face metrics require a family and positive size",
      ),
    )
  }
  let payload = moui_android_text_face_metrics(
    android_font_name_bytes(family),
    size,
    weight,
    style.code(),
  )
  if payload.length() != 56 ||
    android_i32_le(payload, 0) != android_text_face_metrics_version {
    return Err(
      @host.PlatformFontQueryFailed("Android face metrics payload is invalid"),
    )
  }
  let metrics = AndroidFontFaceMetrics::new(
    ascent=android_f64_le(payload, 8),
    descent=android_f64_le(payload, 16),
    leading=android_f64_le(payload, 24),
    cap_height=android_f64_le(payload, 32),
    x_height=android_f64_le(payload, 40),
    line_height=android_f64_le(payload, 48),
  )
  if metrics.line_height <= 0.0 {
    return Err(
      @host.PlatformFontQueryFailed(
        "Android resolved no measurable face metrics",
      ),
    )
  }
  Ok(metrics)
}

///|
pub fn AndroidTextBridge::measure_text(
  self : AndroidTextBridge,
  text : String,
  family : String,
  size : Double,
  weight : Int32,
  style : AndroidFontStyle,
) -> Result[AndroidTextLayout, @host.HostError] {
  ignore(self)
  if family.is_empty() || size <= 0.0 {
    return Err(
      @host.PlatformFontQueryFailed(
        "Android measurement requires a family and positive size",
      ),
    )
  }
  let payload = moui_android_text_measure_utf32(
    android_utf32_bytes(text),
    android_font_spec_bytes(family, size, weight, style),
  )
  if payload.length() < 24 ||
    android_i32_le(payload, 4) != android_text_measure_version {
    return Err(
      @host.PlatformFontQueryFailed("Android measurement payload is invalid"),
    )
  }
  let count = android_i32_le(payload, 0)
  if count < 0 || payload.length() != 24 + (count + 1) * 8 {
    return Err(
      @host.PlatformFontQueryFailed(
        "Android measurement payload has an invalid caret count",
      ),
    )
  }
  let carets : Array[Double] = []
  for index in 0..<=count {
    carets.push(android_f64_le(payload, 24 + index * 8))
  }
  let width = if count == 0 { 0.0 } else { carets[count] - carets[0] }
  let height = android_f64_le(payload, 8)
  let baseline = android_f64_le(payload, 16)
  if height <= 0.0 || baseline < 0.0 {
    return Err(
      @host.PlatformFontQueryFailed(
        "Android measurement returned non-positive metrics",
      ),
    )
  }
  Ok(AndroidTextLayout::new(width~, height~, baseline~, caret_positions=carets))
}

///|
pub fn AndroidTextBridge::system_font_name(
  self : AndroidTextBridge,
  size : Double,
  weight : Int32,
  style : AndroidFontStyle,
) -> Result[String, @host.HostError] {
  ignore(self)
  if size <= 0.0 {
    return Err(
      @host.PlatformFontQueryFailed(
        "Android system font query requires a positive size",
      ),
    )
  }
  let bytes = moui_android_text_system_font_name(size, weight, style.code())
  if bytes.length() == 0 {
    return Err(
      @host.PlatformFontQueryFailed("Android returned no system font name"),
    )
  }
  Ok(@utf8.decode_lossy(bytes, ignore_bom=false))
}
