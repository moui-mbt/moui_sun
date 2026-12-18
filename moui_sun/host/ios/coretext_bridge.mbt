///|
/// CoreText font style understood by the iOS bridge.
#derive(Eq, Debug)
pub(all) enum IosFontStyle {
  Normal
  Italic
}

///|
pub fn IosFontStyle::code(self : IosFontStyle) -> Int32 {
  match self {
    Normal => 0
    Italic => 1
  }
}

///|
/// Face metrics returned by CoreText for a resolved font.
#derive(Eq, Debug)
pub(all) struct IosFontFaceMetrics {
  ascent : Double
  descent : Double
  leading : Double
  cap_height : Double
  x_height : Double
  line_height : Double
}

///|
pub fn IosFontFaceMetrics::new(
  ascent~ : Double,
  descent~ : Double,
  leading~ : Double,
  cap_height~ : Double,
  x_height~ : Double,
  line_height~ : Double,
) -> IosFontFaceMetrics {
  { ascent, descent, leading, cap_height, x_height, line_height, }
}

///|
pub fn IosFontFaceMetrics::get_ascent(self : IosFontFaceMetrics) -> Double {
  self.ascent
}

///|
pub fn IosFontFaceMetrics::get_descent(self : IosFontFaceMetrics) -> Double {
  self.descent
}

///|
pub fn IosFontFaceMetrics::get_leading(self : IosFontFaceMetrics) -> Double {
  self.leading
}

///|
pub fn IosFontFaceMetrics::get_cap_height(self : IosFontFaceMetrics) -> Double {
  self.cap_height
}

///|
pub fn IosFontFaceMetrics::get_x_height(self : IosFontFaceMetrics) -> Double {
  self.x_height
}

///|
pub fn IosFontFaceMetrics::get_line_height(self : IosFontFaceMetrics) -> Double {
  self.line_height
}

///|
/// One CoreText line measurement. Caret positions are in points and include
/// both ends, matching the accepted native text bridge protocol.
#derive(Debug)
pub(all) struct IosTextLayout {
  width : Double
  height : Double
  baseline : Double
  caret_positions : Array[Double]
}

///|
pub fn IosTextLayout::new(
  width~ : Double,
  height~ : Double,
  baseline~ : Double,
  caret_positions~ : Array[Double],
) -> IosTextLayout {
  { width, height, baseline, caret_positions, }
}

///|
pub fn IosTextLayout::get_width(self : IosTextLayout) -> Double {
  self.width
}

///|
pub fn IosTextLayout::get_height(self : IosTextLayout) -> Double {
  self.height
}

///|
pub fn IosTextLayout::get_baseline(self : IosTextLayout) -> Double {
  self.baseline
}

///|
pub fn IosTextLayout::get_caret_positions(
  self : IosTextLayout,
) -> Array[Double] {
  self.caret_positions
}

///|
let ios_coretext_face_metrics_version : Int32 = 1

///|
let ios_coretext_measure_version : Int32 = 1

///|
let ios_native_font_spec_version : Int32 = 1

///|
let ios_native_font_registration_version : Int32 = 1

///|
extern "C" fn moui_ios_platform_font_payload() -> Bytes = "moui_ios_platform_font_payload"

///|
#borrow(family_name)
extern "C" fn moui_ios_coretext_face_metrics(
  family_name : Bytes,
  size : Double,
  weight : Int32,
  style : Int32,
) -> Bytes = "moui_ios_coretext_face_metrics"

///|
#borrow(utf32, font_spec)
extern "C" fn moui_ios_coretext_measure_utf32(
  utf32 : Bytes,
  font_spec : Bytes,
) -> Bytes = "moui_ios_coretext_measure_utf32"

///|
#borrow(payload)
extern "C" fn moui_ios_coretext_register_font_data(payload : Bytes) -> Int32 = "moui_ios_coretext_register_font_data"

///|
extern "C" fn moui_ios_coretext_system_font_name(
  size : Double,
  weight : Int32,
  style : Int32,
) -> Bytes = "moui_ios_coretext_system_font_name"

///|
pub struct IosCoreTextBridge {
  marker : Unit
}

///|
pub fn IosCoreTextBridge::new() -> IosCoreTextBridge {
  { marker: (), }
}

///|
fn ios_i32_le(bytes : Bytes, offset : Int32) -> Int32 {
  let b0 = bytes[offset].to_uint()
  let b1 = bytes[offset + 1].to_uint()
  let b2 = bytes[offset + 2].to_uint()
  let b3 = bytes[offset + 3].to_uint()
  (b0 | (b1 << 8) | (b2 << 16) | (b3 << 24)).reinterpret_as_int()
}

///|
fn ios_f64_le(bytes : Bytes, offset : Int32) -> Double {
  let mut bits : UInt64 = 0UL
  for index in 0..<8 {
    bits = bits | (bytes[offset + index].to_uint64() << (index * 8))
  }
  bits.reinterpret_as_double()
}

///|
fn ios_push_i32_le(out : Array[Byte], value : Int32) -> Unit {
  let bits = value.reinterpret_as_uint()
  out.push((bits & 0xFF).to_byte())
  out.push(((bits >> 8) & 0xFF).to_byte())
  out.push(((bits >> 16) & 0xFF).to_byte())
  out.push(((bits >> 24) & 0xFF).to_byte())
}

///|
fn ios_font_name_bytes(family : String) -> Bytes {
  @utf8.encode(family[:], bom=false)
}

///|
fn ios_font_spec_bytes(
  family : String,
  size : Double,
  weight : Int32,
  style : IosFontStyle,
) -> Bytes {
  let name = ios_font_name_bytes(family)
  let out : Array[Byte] = []
  ios_push_i32_le(out, ios_native_font_spec_version)
  ios_push_i32_le(out, (size * 64.0).round().to_int())
  ios_push_i32_le(out, weight)
  ios_push_i32_le(out, style.code())
  ios_push_i32_le(out, 1)
  ios_push_i32_le(out, name.length())
  for byte in name {
    out.push(byte)
  }
  Bytes::from_array(out)
}

///|
fn ios_utf32_bytes(text : String) -> Bytes {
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
fn ios_host_font_role(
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
fn ios_host_font_discovery(
  discovery : @font_query.SunPlatformFontDiscovery,
) -> @host.HostPlatformFontDiscovery {
  let matches : Array[@host.HostPlatformFontMatch] = []
  for entry in discovery.matches {
    matches.push(
      @host.HostPlatformFontMatch::new(
        role=ios_host_font_role(entry.role),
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
pub fn IosCoreTextBridge::font_discovery(
  self : IosCoreTextBridge,
) -> Result[@host.HostPlatformFontDiscovery, @host.HostError] {
  ignore(self)
  match
    @font_query.sun_decode_platform_font_payload(
      moui_ios_platform_font_payload(),
    ) {
    Some(discovery) => Ok(ios_host_font_discovery(discovery))
    None =>
      Err(
        @host.PlatformFontQueryFailed(
          "CoreText font discovery payload is invalid",
        ),
      )
  }
}

///|
pub fn IosCoreTextBridge::font_face_metrics(
  self : IosCoreTextBridge,
  family : String,
  size : Double,
  weight : Int32,
  style : IosFontStyle,
) -> Result[IosFontFaceMetrics, @host.HostError] {
  ignore(self)
  if family.is_empty() || size <= 0.0 {
    return Err(
      @host.PlatformFontQueryFailed(
        "CoreText face metrics require a family and positive size",
      ),
    )
  }
  let payload = moui_ios_coretext_face_metrics(
    ios_font_name_bytes(family),
    size,
    weight,
    style.code(),
  )
  if payload.length() != 56 ||
    ios_i32_le(payload, 0) != ios_coretext_face_metrics_version {
    return Err(
      @host.PlatformFontQueryFailed("CoreText face metrics payload is invalid"),
    )
  }
  let metrics = IosFontFaceMetrics::new(
    ascent=ios_f64_le(payload, 8),
    descent=ios_f64_le(payload, 16),
    leading=ios_f64_le(payload, 24),
    cap_height=ios_f64_le(payload, 32),
    x_height=ios_f64_le(payload, 40),
    line_height=ios_f64_le(payload, 48),
  )
  if metrics.line_height <= 0.0 {
    return Err(
      @host.PlatformFontQueryFailed(
        "CoreText resolved no measurable face metrics",
      ),
    )
  }
  Ok(metrics)
}

///|
pub fn IosCoreTextBridge::measure_text(
  self : IosCoreTextBridge,
  text : String,
  family : String,
  size : Double,
  weight : Int32,
  style : IosFontStyle,
) -> Result[IosTextLayout, @host.HostError] {
  ignore(self)
  if family.is_empty() || size <= 0.0 {
    return Err(
      @host.PlatformFontQueryFailed(
        "CoreText measurement requires a family and positive size",
      ),
    )
  }
  let payload = moui_ios_coretext_measure_utf32(
    ios_utf32_bytes(text),
    ios_font_spec_bytes(family, size, weight, style),
  )
  if payload.length() < 24 ||
    ios_i32_le(payload, 4) != ios_coretext_measure_version {
    return Err(
      @host.PlatformFontQueryFailed("CoreText measurement payload is invalid"),
    )
  }
  let count = ios_i32_le(payload, 0)
  if count < 0 || payload.length() != 24 + (count + 1) * 8 {
    return Err(
      @host.PlatformFontQueryFailed(
        "CoreText measurement payload has an invalid caret count",
      ),
    )
  }
  let carets : Array[Double] = []
  for index in 0..<=count {
    carets.push(ios_f64_le(payload, 24 + index * 8))
  }
  let width = if count == 0 { 0.0 } else { carets[count] - carets[0] }
  let height = ios_f64_le(payload, 8)
  let baseline = ios_f64_le(payload, 16)
  if height <= 0.0 || baseline < 0.0 {
    return Err(
      @host.PlatformFontQueryFailed(
        "CoreText measurement returned non-positive metrics",
      ),
    )
  }
  Ok(IosTextLayout::new(width~, height~, baseline~, caret_positions=carets))
}

///|
pub fn IosCoreTextBridge::register_font_data(
  self : IosCoreTextBridge,
  family : String,
  data : Bytes,
) -> Result[Unit, @host.HostError] {
  ignore(self)
  if family.is_empty() || data.length() == 0 {
    return Err(
      @host.PlatformFontRegisterFailed(
        "CoreText font registration requires a family and data",
      ),
    )
  }
  let family_name = ios_font_name_bytes(family)
  let payload : Array[Byte] = []
  ios_push_i32_le(payload, ios_native_font_registration_version)
  ios_push_i32_le(payload, family_name.length())
  ios_push_i32_le(payload, data.length())
  for byte in family_name {
    payload.push(byte)
  }
  for byte in data {
    payload.push(byte)
  }
  let status = moui_ios_coretext_register_font_data(Bytes::from_array(payload))
  if status != 0 {
    return Err(
      @host.PlatformFontRegisterFailed(
        "CoreText font registration failed (status \{status})",
      ),
    )
  }
  Ok(())
}

///|
pub fn IosCoreTextBridge::system_font_name(
  self : IosCoreTextBridge,
  size : Double,
  weight : Int32,
  style : IosFontStyle,
) -> Result[String, @host.HostError] {
  ignore(self)
  if size <= 0.0 {
    return Err(
      @host.PlatformFontQueryFailed(
        "CoreText system font query requires a positive size",
      ),
    )
  }
  let bytes = moui_ios_coretext_system_font_name(size, weight, style.code())
  if bytes.length() == 0 {
    return Err(
      @host.PlatformFontQueryFailed("CoreText returned no system font name"),
    )
  }
  Ok(@utf8.decode_lossy(bytes, ignore_bom=false))
}
