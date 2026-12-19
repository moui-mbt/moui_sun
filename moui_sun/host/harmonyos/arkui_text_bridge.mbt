///|
/// Font style understood by the OHOS/ArkUI text bridge.
#derive(Eq, Debug)
pub(all) enum HarmonyOsFontStyle {
  Normal
  Italic
}

///|
pub fn HarmonyOsFontStyle::code(self : HarmonyOsFontStyle) -> Int32 {
  match self {
    Normal => 0
    Italic => 1
  }
}

///|
/// Face metrics returned by ArkUI for a resolved font.
///
/// `cap_height` and `x_height` are normalized to positive magnitudes because
/// ArkGraphics2D exposes y-up metrics in some API levels. The device-specific
/// sign and availability are recorded as unknown in the HarmonyOS route doc;
/// they are never inferred from a desktop font.
#derive(Eq, Debug)
pub(all) struct HarmonyOsFontFaceMetrics {
  ascent : Double
  descent : Double
  leading : Double
  cap_height : Double
  x_height : Double
  line_height : Double
}

///|
pub fn HarmonyOsFontFaceMetrics::new(
  ascent~ : Double,
  descent~ : Double,
  leading~ : Double,
  cap_height~ : Double,
  x_height~ : Double,
  line_height~ : Double,
) -> HarmonyOsFontFaceMetrics {
  { ascent, descent, leading, cap_height, x_height, line_height, }
}

///|
pub fn HarmonyOsFontFaceMetrics::get_ascent(
  self : HarmonyOsFontFaceMetrics,
) -> Double {
  self.ascent
}

///|
pub fn HarmonyOsFontFaceMetrics::get_descent(
  self : HarmonyOsFontFaceMetrics,
) -> Double {
  self.descent
}

///|
pub fn HarmonyOsFontFaceMetrics::get_leading(
  self : HarmonyOsFontFaceMetrics,
) -> Double {
  self.leading
}

///|
pub fn HarmonyOsFontFaceMetrics::get_cap_height(
  self : HarmonyOsFontFaceMetrics,
) -> Double {
  self.cap_height
}

///|
pub fn HarmonyOsFontFaceMetrics::get_x_height(
  self : HarmonyOsFontFaceMetrics,
) -> Double {
  self.x_height
}

///|
pub fn HarmonyOsFontFaceMetrics::get_line_height(
  self : HarmonyOsFontFaceMetrics,
) -> Double {
  self.line_height
}

///|
/// One ArkUI line measurement. Caret positions are in pixels and include both
/// ends, matching the accepted native text bridge protocol.
#derive(Debug)
pub(all) struct HarmonyOsTextLayout {
  width : Double
  height : Double
  baseline : Double
  caret_positions : Array[Double]
}

///|
pub fn HarmonyOsTextLayout::new(
  width~ : Double,
  height~ : Double,
  baseline~ : Double,
  caret_positions~ : Array[Double],
) -> HarmonyOsTextLayout {
  { width, height, baseline, caret_positions, }
}

///|
pub fn HarmonyOsTextLayout::get_width(self : HarmonyOsTextLayout) -> Double {
  self.width
}

///|
pub fn HarmonyOsTextLayout::get_height(self : HarmonyOsTextLayout) -> Double {
  self.height
}

///|
pub fn HarmonyOsTextLayout::get_baseline(self : HarmonyOsTextLayout) -> Double {
  self.baseline
}

///|
pub fn HarmonyOsTextLayout::get_caret_positions(
  self : HarmonyOsTextLayout,
) -> Array[Double] {
  self.caret_positions
}

///|
/// Typed platform text boundary.
///
/// Implementations may be the NAPI/ArkUI bridge or a deterministic test
/// adapter. Failures stay in `HostError`; the renderer never receives a
/// fabricated face, glyph, or caret position.
pub(open) trait HarmonyOsPlatformTextBridge {
  fn font_discovery(Self) -> Result[
    @host.HostPlatformFontDiscovery,
    @host.HostError,
  ]
  fn font_face_metrics(Self, String, Double, Int32, HarmonyOsFontStyle) -> Result[
    HarmonyOsFontFaceMetrics,
    @host.HostError,
  ]
  fn measure_text(Self, String, String, Double, Int32, HarmonyOsFontStyle) -> Result[
    HarmonyOsTextLayout,
    @host.HostError,
  ]
  fn register_font_data(Self, String, Bytes) -> Result[Unit, @host.HostError]
  fn system_font_name(Self, Double, Int32, HarmonyOsFontStyle) -> Result[
    String,
    @host.HostError,
  ]
}

///|
let harmonyos_face_metrics_version : Int32 = 1

///|
let harmonyos_measure_version : Int32 = 1

///|
let harmonyos_font_spec_version : Int32 = 1

///|
let harmonyos_font_registration_version : Int32 = 1

///|
extern "C" fn moui_harmonyos_platform_font_payload() -> Bytes = "moui_harmonyos_platform_font_payload"

///|
#borrow(family_name)
extern "C" fn moui_harmonyos_face_metrics(
  family_name : Bytes,
  size : Double,
  weight : Int32,
  style : Int32,
) -> Bytes = "moui_harmonyos_face_metrics"

///|
#borrow(utf32, font_spec)
extern "C" fn moui_harmonyos_measure_utf32(
  utf32 : Bytes,
  font_spec : Bytes,
) -> Bytes = "moui_harmonyos_measure_utf32"

///|
#borrow(payload)
extern "C" fn moui_harmonyos_register_font_data(payload : Bytes) -> Int32 = "moui_harmonyos_register_font_data"

///|
extern "C" fn moui_harmonyos_system_font_name(
  size : Double,
  weight : Int32,
  style : Int32,
) -> Bytes = "moui_harmonyos_system_font_name"

///|
pub struct HarmonyOsTextBridge {
  marker : Unit
}

///|
pub fn HarmonyOsTextBridge::new() -> HarmonyOsTextBridge {
  { marker: (), }
}

///|
fn harmonyos_i32_le(bytes : Bytes, offset : Int32) -> Int32 {
  let b0 = bytes[offset].to_uint()
  let b1 = bytes[offset + 1].to_uint()
  let b2 = bytes[offset + 2].to_uint()
  let b3 = bytes[offset + 3].to_uint()
  (b0 | (b1 << 8) | (b2 << 16) | (b3 << 24)).reinterpret_as_int()
}

///|
fn harmonyos_f64_le(bytes : Bytes, offset : Int32) -> Double {
  let mut bits : UInt64 = 0UL
  for index in 0..<8 {
    bits = bits | (bytes[offset + index].to_uint64() << (index * 8))
  }
  bits.reinterpret_as_double()
}

///|
fn harmonyos_push_i32_le(out : Array[Byte], value : Int32) -> Unit {
  let bits = value.reinterpret_as_uint()
  out.push((bits & 0xFF).to_byte())
  out.push(((bits >> 8) & 0xFF).to_byte())
  out.push(((bits >> 16) & 0xFF).to_byte())
  out.push(((bits >> 24) & 0xFF).to_byte())
}

///|
fn harmonyos_font_name_bytes(family : String) -> Bytes {
  @utf8.encode(family[:], bom=false)
}

///|
fn harmonyos_font_spec_bytes(
  family : String,
  size : Double,
  weight : Int32,
  style : HarmonyOsFontStyle,
) -> Bytes {
  let name = harmonyos_font_name_bytes(family)
  let out : Array[Byte] = []
  harmonyos_push_i32_le(out, harmonyos_font_spec_version)
  harmonyos_push_i32_le(out, (size * 64.0).round().to_int())
  harmonyos_push_i32_le(out, weight)
  harmonyos_push_i32_le(out, style.code())
  harmonyos_push_i32_le(out, 1)
  harmonyos_push_i32_le(out, name.length())
  for byte in name {
    out.push(byte)
  }
  Bytes::from_array(out)
}

///|
fn harmonyos_utf32_bytes(text : String) -> Bytes {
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
fn harmonyos_host_font_role(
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
fn harmonyos_host_font_discovery(
  discovery : @font_query.SunPlatformFontDiscovery,
) -> @host.HostPlatformFontDiscovery {
  let matches : Array[@host.HostPlatformFontMatch] = []
  for entry in discovery.matches {
    matches.push(
      @host.HostPlatformFontMatch::new(
        role=harmonyos_host_font_role(entry.role),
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
/// Decode the 56-byte face-metrics payload produced by the ArkUI bridge.
///
/// The payload is version 1: i32 version, four reserved bytes, then six
/// little-endian f64 values (ascent, descent, leading, cap height, x height,
/// line height). `None` means malformed or non-positive line metrics.
pub fn harmonyos_decode_face_metrics_payload(
  payload : Bytes,
) -> HarmonyOsFontFaceMetrics? {
  if payload.length() != 56 ||
    harmonyos_i32_le(payload, 0) != harmonyos_face_metrics_version {
    return None
  }
  let metrics = HarmonyOsFontFaceMetrics::new(
    ascent=harmonyos_f64_le(payload, 8),
    descent=harmonyos_f64_le(payload, 16),
    leading=harmonyos_f64_le(payload, 24),
    cap_height=harmonyos_f64_le(payload, 32).abs(),
    x_height=harmonyos_f64_le(payload, 40).abs(),
    line_height=harmonyos_f64_le(payload, 48),
  )
  if metrics.line_height <= 0.0 {
    return None
  }
  Some(metrics)
}

///|
/// Decode the version-1 measurement payload.
///
/// Layout: i32 scalar_count, i32 version, f64 line_height, f64 baseline, then
/// `scalar_count + 1` little-endian f64 caret positions. The UTF-32 byte count
/// must match `scalar_count`, so a bridge that drifts from the accepted text
/// protocol fails closed instead of returning shifted carets.
pub fn harmonyos_decode_measurement_payload(
  payload : Bytes,
  utf32 : Bytes,
) -> HarmonyOsTextLayout? {
  if payload.length() < 24 ||
    utf32.length() % 4 != 0 ||
    harmonyos_i32_le(payload, 4) != harmonyos_measure_version {
    return None
  }
  let count = harmonyos_i32_le(payload, 0)
  let utf32_count = utf32.length() / 4
  if count < 0 ||
    count != utf32_count ||
    payload.length() != 24 + (count + 1) * 8 {
    return None
  }
  let carets : Array[Double] = []
  for index in 0..<=count {
    carets.push(harmonyos_f64_le(payload, 24 + index * 8))
  }
  let width = if count == 0 { 0.0 } else { carets[count] - carets[0] }
  let height = harmonyos_f64_le(payload, 8)
  let baseline = harmonyos_f64_le(payload, 16)
  if height <= 0.0 || baseline < 0.0 || width < 0.0 {
    return None
  }
  Some(
    HarmonyOsTextLayout::new(width~, height~, baseline~, caret_positions=carets),
  )
}

///|
pub impl HarmonyOsPlatformTextBridge for HarmonyOsTextBridge with fn font_discovery(
  self,
) {
  ignore(self)
  match
    @font_query.sun_decode_platform_font_payload(
      moui_harmonyos_platform_font_payload(),
    ) {
    Some(discovery) => Ok(harmonyos_host_font_discovery(discovery))
    None =>
      Err(
        @host.PlatformFontQueryFailed("ArkUI font discovery payload is invalid"),
      )
  }
}

///|
pub impl HarmonyOsPlatformTextBridge for HarmonyOsTextBridge with fn font_face_metrics(
  self,
  family,
  size,
  weight,
  style,
) {
  ignore(self)
  if family.is_empty() || size <= 0.0 {
    return Err(
      @host.PlatformFontQueryFailed(
        "ArkUI face metrics require a family and positive size",
      ),
    )
  }
  let payload = moui_harmonyos_face_metrics(
    harmonyos_font_name_bytes(family),
    size,
    weight,
    style.code(),
  )
  match harmonyos_decode_face_metrics_payload(payload) {
    Some(metrics) => Ok(metrics)
    None =>
      Err(
        @host.PlatformFontQueryFailed("ArkUI face metrics payload is invalid"),
      )
  }
}

///|
pub impl HarmonyOsPlatformTextBridge for HarmonyOsTextBridge with fn measure_text(
  self,
  text,
  family,
  size,
  weight,
  style,
) {
  ignore(self)
  if family.is_empty() || size <= 0.0 {
    return Err(
      @host.PlatformFontQueryFailed(
        "ArkUI measurement requires a family and positive size",
      ),
    )
  }
  let utf32 = harmonyos_utf32_bytes(text)
  let payload = moui_harmonyos_measure_utf32(
    utf32,
    harmonyos_font_spec_bytes(family, size, weight, style),
  )
  match harmonyos_decode_measurement_payload(payload, utf32) {
    Some(layout) => Ok(layout)
    None =>
      Err(@host.PlatformFontQueryFailed("ArkUI measurement payload is invalid"))
  }
}

///|
pub impl HarmonyOsPlatformTextBridge for HarmonyOsTextBridge with fn register_font_data(
  self,
  family,
  data,
) {
  ignore(self)
  if family.is_empty() || data.length() == 0 {
    return Err(
      @host.PlatformFontRegisterFailed(
        "ArkUI font registration requires a family and data",
      ),
    )
  }
  let family_name = harmonyos_font_name_bytes(family)
  let payload : Array[Byte] = []
  harmonyos_push_i32_le(payload, harmonyos_font_registration_version)
  harmonyos_push_i32_le(payload, family_name.length())
  harmonyos_push_i32_le(payload, data.length())
  for byte in family_name {
    payload.push(byte)
  }
  for byte in data {
    payload.push(byte)
  }
  let status = moui_harmonyos_register_font_data(Bytes::from_array(payload))
  if status != 0 {
    return Err(
      @host.PlatformFontRegisterFailed(
        "ArkUI font registration failed (status \{status})",
      ),
    )
  }
  Ok(())
}

///|
pub impl HarmonyOsPlatformTextBridge for HarmonyOsTextBridge with fn system_font_name(
  self,
  size,
  weight,
  style,
) {
  ignore(self)
  if size <= 0.0 {
    return Err(
      @host.PlatformFontQueryFailed(
        "ArkUI system font query requires a positive size",
      ),
    )
  }
  let bytes = moui_harmonyos_system_font_name(size, weight, style.code())
  if bytes.length() == 0 {
    return Err(
      @host.PlatformFontQueryFailed("ArkUI returned no system font name"),
    )
  }
  Ok(@utf8.decode_lossy(bytes, ignore_bom=false))
}
