///|
/// Binary protocol version shared by MoonBit wrappers, native shims and the
/// checked-in C protocol header.
pub let shaping_protocol_version : Int32 = 1

///|
/// Fixed response header bytes in the shaping bridge protocol.
pub let shaping_response_header_bytes : Int32 = 64

///|
/// Fixed probe header bytes in the shaping bridge protocol.
pub let shaping_probe_header_bytes : Int32 = 20

///|
/// Capacity reserved by adapters for a native shaping response, including the
/// maximum bounded glyph list.
pub let shaping_response_capacity : Int32 = 181056

///|
/// Capacity reserved by adapters for a native availability probe packet.
pub let shaping_probe_capacity : Int32 = 4096

///|
pub struct ShapingProbeInfo {
  /// 1 ready, 0 unavailable, 2 runtime unavailable.
  availability : Int32
  backend : ShapingBackend
  version : String
  reason : String
}

///|
pub fn ShapingProbeInfo::get_availability(self : ShapingProbeInfo) -> Int32 {
  self.availability
}

///|
pub fn ShapingProbeInfo::get_backend(self : ShapingProbeInfo) -> ShapingBackend {
  self.backend
}

///|
pub fn ShapingProbeInfo::get_version(self : ShapingProbeInfo) -> String {
  self.version
}

///|
pub fn ShapingProbeInfo::get_reason(self : ShapingProbeInfo) -> String {
  self.reason
}

///|
fn packet_push_i32_le(out : Array[Byte], value : Int32) -> Unit {
  let bits = value.reinterpret_as_uint()
  out.push((bits & 0xFFU).to_byte())
  out.push(((bits >> 8) & 0xFFU).to_byte())
  out.push(((bits >> 16) & 0xFFU).to_byte())
  out.push(((bits >> 24) & 0xFFU).to_byte())
}

///|
fn packet_push_f64_le(out : Array[Byte], value : Double) -> Unit {
  let bits = value.reinterpret_as_uint64()
  for index in 0..<8 {
    out.push(((bits >> (index * 8)) & 0xFFUL).to_byte())
  }
}

///|
fn packet_push_string(out : Array[Byte], value : String) -> Unit {
  let encoded = @utf8.encode(value[:], bom=false)
  packet_push_i32_le(out, encoded.length())
  for byte in encoded {
    out.push(byte)
  }
}

///|
/// Encode a validated shaping request into the little-endian bridge packet.
pub fn encode_shaping_request(
  request : ShapingRequest,
) -> Result[Bytes, ShapingError] {
  match validate_shaping_request(request) {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  let out : Array[Byte] = []
  packet_push_i32_le(out, shaping_protocol_version)
  packet_push_i32_le(out, request.revision)
  packet_push_i32_le(
    out,
    match request.direction {
      @text.TextDirection::LeftToRight => 0
      @text.TextDirection::RightToLeft => 1
    },
  )
  packet_push_f64_le(out, request.point_size)
  packet_push_string(out, request.text)
  packet_push_string(out, request.script)
  packet_push_string(out, request.language)
  packet_push_i32_le(out, request.font_source.font_index())
  match request.font_source {
    FontBytes(data, _) => {
      packet_push_i32_le(out, 1)
      packet_push_i32_le(out, data.length())
      for index in 0..<data.length() {
        out.push(data[index])
      }
    }
    FontFile(path, _) => {
      packet_push_i32_le(out, 2)
      packet_push_string(out, path)
    }
    LoadedFace(name, _, units_per_em, ascent, descent) => {
      packet_push_i32_le(out, 3)
      packet_push_string(out, name)
      packet_push_i32_le(out, units_per_em)
      packet_push_i32_le(out, ascent)
      packet_push_i32_le(out, descent)
    }
  }
  packet_push_i32_le(out, request.features.length())
  for feature in request.features {
    packet_push_string(out, feature.tag)
    packet_push_i32_le(out, feature.value)
  }
  Ok(Bytes::from_array(out))
}

///|
priv struct ShapingPacketReader {
  data : Bytes
  mut cursor : Int32
  mut failure : ShapingError?
}

///|
fn ShapingPacketReader::new(data : Bytes) -> ShapingPacketReader {
  { data, cursor: 0, failure: None, }
}

///|
fn ShapingPacketReader::fail(
  self : ShapingPacketReader,
  message : String,
) -> Unit {
  match self.failure {
    None => self.failure = Some(MalformedInput(message))
    Some(_) => ()
  }
}

///|
fn ShapingPacketReader::failed(self : ShapingPacketReader) -> Bool {
  match self.failure {
    Some(_) => true
    None => false
  }
}

///|
fn ShapingPacketReader::read_i32(self : ShapingPacketReader) -> Int32 {
  guard !self.failed() else { return 0 }
  guard self.cursor >= 0 && self.cursor + 4 <= self.data.length() else {
    self.fail("native shaping packet ended before a required i32 field")
    return 0
  }
  let b0 = self.data[self.cursor].to_uint()
  let b1 = self.data[self.cursor + 1].to_uint()
  let b2 = self.data[self.cursor + 2].to_uint()
  let b3 = self.data[self.cursor + 3].to_uint()
  self.cursor = self.cursor + 4
  (b0 | (b1 << 8) | (b2 << 16) | (b3 << 24)).reinterpret_as_int()
}

///|
fn ShapingPacketReader::read_f64(self : ShapingPacketReader) -> Double {
  guard !self.failed() else { return 0.0 }
  guard self.cursor >= 0 && self.cursor + 8 <= self.data.length() else {
    self.fail("native shaping packet ended before a required f64 field")
    return 0.0
  }
  let mut bits : UInt64 = 0UL
  for index in 0..<8 {
    bits = bits | (self.data[self.cursor + index].to_uint64() << (index * 8))
  }
  self.cursor = self.cursor + 8
  bits.reinterpret_as_double()
}

///|
fn ShapingPacketReader::read_raw(
  self : ShapingPacketReader,
  max_bytes : Int32,
  label : String,
) -> Bytes {
  guard !self.failed() else { return b"" }
  let length = self.read_i32()
  guard !self.failed() else { return b"" }
  self.read_raw_with_length(length, max_bytes, label)
}

///|
fn ShapingPacketReader::read_raw_with_length(
  self : ShapingPacketReader,
  length : Int32,
  max_bytes : Int32,
  label : String,
) -> Bytes {
  guard !self.failed() else { return b"" }
  if length < 0 || length > max_bytes {
    self.fail(
      "native shaping packet \{label} length is outside the bounded protocol limit",
    )
    return b""
  }
  if self.cursor < 0 || self.cursor + length > self.data.length() {
    self.fail("native shaping packet ended before the declared \{label} bytes")
    return b""
  }
  let start = self.cursor
  self.cursor = self.cursor + length
  self.data[start:self.cursor].to_owned()
}

///|
fn ShapingPacketReader::read_string(
  self : ShapingPacketReader,
  max_bytes : Int32,
  label : String,
) -> String {
  let raw = self.read_raw(max_bytes, label)
  guard !self.failed() else { return "" }
  @utf8.decode(raw[:], ignore_bom=false) catch {
    _ => {
      self.fail("native shaping packet \{label} is not valid UTF-8")
      ""
    }
  }
}

///|
fn ShapingPacketReader::read_string_with_length(
  self : ShapingPacketReader,
  length : Int32,
  max_bytes : Int32,
  label : String,
) -> String {
  let raw = self.read_raw_with_length(length, max_bytes, label)
  guard !self.failed() else { return "" }
  @utf8.decode(raw[:], ignore_bom=false) catch {
    _ => {
      self.fail("native shaping packet \{label} is not valid UTF-8")
      ""
    }
  }
}

///|
fn ShapingPacketReader::finish(
  self : ShapingPacketReader,
) -> Result[Unit, ShapingError] {
  match self.failure {
    Some(error) => Err(error)
    None =>
      if self.cursor != self.data.length() {
        Err(MalformedInput("shaping packet has trailing bytes"))
      } else {
        Ok(())
      }
  }
}

///|
/// Decode a bridge request packet with strict bounds and UTF-8 validation.
pub fn decode_shaping_request(
  packet : Bytes,
) -> Result[ShapingRequest, ShapingError] {
  let reader = ShapingPacketReader::new(packet)
  let version = reader.read_i32()
  let revision = reader.read_i32()
  let direction_code = reader.read_i32()
  let point_size = reader.read_f64()
  let text = reader.read_string(max_shaping_text_utf16 * 4, "text")
  let script = reader.read_string(32, "script")
  let language = reader.read_string(128, "language")
  let font_index = reader.read_i32()
  let font_kind = reader.read_i32()
  let font_source : ShapingFontSource = match font_kind {
    1 =>
      FontBytes(
        reader.read_raw(max_shaping_font_bytes, "font bytes"),
        font_index,
      )
    2 => FontFile(reader.read_string(4096, "font path"), font_index)
    3 => {
      let name = reader.read_string(512, "loaded face reference")
      let units = reader.read_i32()
      let ascent = reader.read_i32()
      let descent = reader.read_i32()
      LoadedFace(name, font_index, units, ascent, descent)
    }
    _ => {
      reader.fail("native shaping packet has an unknown font source kind")
      FontBytes(b"", font_index)
    }
  }
  let feature_count = reader.read_i32()
  let features : Array[ShapingFeature] = []
  if !reader.failed() &&
    (feature_count < 0 || feature_count > max_shaping_features) {
    reader.fail("native shaping packet feature count exceeds the bounded limit")
  }
  guard !reader.failed() else {
    return Err(
      reader.failure.unwrap_or(MalformedInput("malformed shaping request")),
    )
  }
  for _ in 0..<feature_count {
    let tag = reader.read_string(4, "feature tag")
    let value = reader.read_i32()
    features.push({ tag, value, })
  }
  match reader.finish() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  if version != shaping_protocol_version {
    return Err(MalformedInput("unsupported shaping request protocol version"))
  }
  let direction = match direction_code {
    0 => @text.TextDirection::left_to_right()
    1 => @text.TextDirection::right_to_left()
    _ => return Err(MalformedInput("shaping request direction code is invalid"))
  }
  let request : ShapingRequest = {
    text,
    script,
    language,
    direction,
    font_source,
    point_size,
    features,
    revision,
  }
  match validate_shaping_request(request) {
    Err(error) => Err(error)
    Ok(_) => Ok(request)
  }
}

///|
fn shaping_error_from_status(
  status : Int32,
  arg_a : Int32,
  arg_b : Int32,
  reason : String,
) -> Result[ShapingError, Unit] {
  let fallback_reason = if reason == "" {
    "native shaping backend failed"
  } else {
    reason
  }
  match status {
    1 => Ok(Unavailable(fallback_reason))
    2 => Ok(InvalidFont(fallback_reason))
    3 => Ok(MalformedInput(fallback_reason))
    4 => Ok(OversizedText(arg_a, arg_b))
    5 => Ok(OversizedGlyphs(arg_a, arg_b))
    6 => Ok(OversizedFeatures(arg_a, arg_b))
    7 => Ok(BackendRuntimeError(fallback_reason))
    8 => Ok(StaleRevision(arg_a, arg_b))
    _ => Err(())
  }
}

///|
/// Decode a native shaping response packet. Native success must identify one
/// of `harfbuzz`, `coretext`, or `directwrite`; `simplified` is never accepted
/// as a native success identity.
pub fn decode_shaping_response(
  packet : Bytes,
) -> Result[ShapedRun, ShapingError] {
  let reader = ShapingPacketReader::new(packet)
  let version = reader.read_i32()
  let status = reader.read_i32()
  let backend_code = reader.read_i32()
  let revision = reader.read_i32()
  let total_advance = reader.read_f64()
  let metrics_kind = reader.read_i32()
  let glyph_count = reader.read_i32()
  let arg_a = reader.read_i32()
  let arg_b = reader.read_i32()
  let reason_len = reader.read_i32()
  let metrics_reason_len = reader.read_i32()
  let ascent = reader.read_f64()
  let descent = reader.read_f64()
  guard !reader.failed() else {
    return Err(
      reader.failure.unwrap_or(MalformedInput("malformed shaping response")),
    )
  }
  let reason = reader.read_string_with_length(reason_len, 512, "failure reason")
  let metrics_reason = reader.read_string_with_length(
    metrics_reason_len, 256, "metrics reason",
  )
  guard !reader.failed() else {
    return Err(
      reader.failure.unwrap_or(MalformedInput("malformed shaping response")),
    )
  }
  if version != shaping_protocol_version {
    return Err(MalformedInput("unsupported shaping response protocol version"))
  }
  if status != 0 {
    match shaping_error_from_status(status, arg_a, arg_b, reason) {
      Ok(error) => return Err(error)
      Err(_) =>
        return Err(MalformedInput("unknown native shaping response status"))
    }
  }
  let backend = match ShapingBackend::from_code(backend_code) {
    Some(Simplified) =>
      return Err(
        MalformedInput(
          "native shaping response mislabeled a simplified fallback",
        ),
      )
    Some(value) => value
    None => return Err(MalformedInput("unknown native shaping backend code"))
  }
  if glyph_count < 0 {
    return Err(
      MalformedInput("native shaping response has a negative glyph count"),
    )
  }
  if glyph_count > max_shaping_glyphs {
    return Err(OversizedGlyphs(glyph_count, max_shaping_glyphs))
  }
  if metrics_kind != 1 && metrics_kind != 2 {
    return Err(
      MalformedInput("native shaping response metrics kind is invalid"),
    )
  }
  let metrics : ShapingMetrics = if metrics_kind == 1 {
    if !ascent.is_finite() ||
      !descent.is_finite() ||
      ascent < 0.0 ||
      descent < 0.0 {
      return Err(
        MalformedInput("native shaping metrics are non-finite or negative"),
      )
    }
    Present(ascent, descent)
  } else {
    Absent(
      if metrics_reason == "" {
        "native backend reported metrics as absent"
      } else {
        metrics_reason
      },
    )
  }
  let glyphs : Array[ShapingGlyph] = []
  for _ in 0..<glyph_count {
    let glyph_id = reader.read_i32()
    let cluster_offset = reader.read_i32()
    let x_advance = reader.read_f64()
    let y_advance = reader.read_f64()
    let x_offset = reader.read_f64()
    let y_offset = reader.read_f64()
    let flags_mask = reader.read_i32()
    guard !reader.failed() else {
      return Err(
        reader.failure.unwrap_or(MalformedInput("malformed shaping response")),
      )
    }
    if glyph_id < 0 || cluster_offset < 0 {
      return Err(
        MalformedInput("native shaping glyph id or cluster is negative"),
      )
    }
    if (flags_mask & 0x0F) != flags_mask {
      return Err(
        MalformedInput("native shaping glyph flags contain unknown bits"),
      )
    }
    if !x_advance.is_finite() ||
      !y_advance.is_finite() ||
      !x_offset.is_finite() ||
      !y_offset.is_finite() {
      return Err(MalformedInput("native shaping glyph metrics are non-finite"))
    }
    glyphs.push(
      ShapingGlyph::new(
        glyph_id~,
        cluster_offset~,
        x_advance~,
        y_advance~,
        x_offset~,
        y_offset~,
        flags=ShapingGlyphFlags::from_bitmask(flags_mask),
      ),
    )
  }
  match reader.finish() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  if !total_advance.is_finite() || total_advance < 0.0 {
    return Err(
      MalformedInput("native shaping total advance is non-finite or negative"),
    )
  }
  let mut summed = 0.0
  for glyph in glyphs {
    summed = summed + glyph.x_advance
  }
  if (total_advance - summed).abs() > 0.01 {
    return Err(
      MalformedInput(
        "native shaping total advance is inconsistent with glyph advances",
      ),
    )
  }
  Ok(
    ShapedRun::new(
      backend~,
      glyphs~,
      total_advance~,
      metrics~,
      revision~,
      deterministic=true,
    ),
  )
}

///|
/// Decode an availability probe packet emitted by a native shaping shim.
pub fn decode_shaping_probe(
  packet : Bytes,
) -> Result[ShapingProbeInfo, ShapingError] {
  let reader = ShapingPacketReader::new(packet)
  let version = reader.read_i32()
  let availability = reader.read_i32()
  let backend_code = reader.read_i32()
  let version_len = reader.read_i32()
  let reason_len = reader.read_i32()
  guard !reader.failed() else {
    return Err(
      reader.failure.unwrap_or(MalformedInput("malformed shaping probe")),
    )
  }
  let version_text = reader.read_string_with_length(
    version_len, 512, "backend version",
  )
  let reason = reader.read_string_with_length(reason_len, 512, "probe reason")
  guard !reader.failed() else {
    return Err(
      reader.failure.unwrap_or(MalformedInput("malformed shaping probe")),
    )
  }
  match reader.finish() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  if version != shaping_protocol_version {
    return Err(MalformedInput("unsupported shaping probe protocol version"))
  }
  let backend = match ShapingBackend::from_code(backend_code) {
    Some(Simplified) =>
      return Err(
        MalformedInput("native shaping probe mislabeled backend identity"),
      )
    Some(value) => value
    None => return Err(MalformedInput("unknown shaping probe backend code"))
  }
  match availability {
    1 =>
      if version_text == "" {
        Err(MalformedInput("ready shaping probe has no backend version"))
      } else {
        Ok({ availability: 1, backend, version: version_text, reason, })
      }
    0 =>
      if reason == "" {
        Err(MalformedInput("unavailable shaping probe has no reason"))
      } else {
        Ok({ availability: 0, backend, version: version_text, reason, })
      }
    2 =>
      if reason == "" {
        Err(MalformedInput("runtime-unavailable shaping probe has no reason"))
      } else {
        Ok({ availability: 2, backend, version: version_text, reason, })
      }
    _ => Err(MalformedInput("unknown shaping probe availability code"))
  }
}
