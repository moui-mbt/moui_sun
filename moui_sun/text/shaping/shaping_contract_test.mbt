///|
fn test_loaded_source() -> @shaping.ShapingFontSource {
  @shaping.ShapingFontSource::LoadedFace("TestFace", 0, 1000, 800, 200)
}

///|
fn test_request(
  text : String,
  direction~ : @text.TextDirection = @text.TextDirection::left_to_right(),
  font_source~ : @shaping.ShapingFontSource = test_loaded_source(),
  revision~ : Int32 = 0,
) -> @shaping.ShapingRequest {
  @shaping.ShapingRequest::new(
    text~,
    font_source~,
    script="Latn",
    language="en",
    direction~,
    point_size=10.0,
    features=[],
    revision~,
  )
}

///|
test "simplified shaper keeps one glyph per UTF-16 unit and fixed advance" {
  let request = test_request("AB")
  let run = match @shaping.shape_simplified(request) {
    Ok(value) => value
    Err(_) => fail("expected simplified shaping to succeed")
  }
  assert_eq(run.get_backend(), @shaping.ShapingBackend::Simplified)
  assert_eq(run.glyph_count(), 2)
  assert_eq(run.get_total_advance(), 12.0)
  let glyphs = run.get_glyphs()
  assert_eq(glyphs[0].get_cluster_offset(), 0)
  assert_eq(glyphs[1].get_cluster_offset(), 1)
  assert_eq(glyphs[0].get_glyph_id(), 0)
  assert_eq(glyphs[1].get_glyph_id(), 1)
  assert_eq(glyphs[0].get_x_advance(), 6.0)
  assert_eq(glyphs[1].get_x_advance(), 6.0)
  assert_true(run.is_deterministic())
  match run.get_metrics() {
    Present(ascent, descent) => {
      assert_true((ascent - 8.0).abs() < 0.0001)
      assert_true((descent - 2.0).abs() < 0.0001)
    }
    Absent(_) => fail("loaded face metrics should be present")
  }
  assert_eq(@shaping.validate_shaped_run(request, run), Ok(()))
}

///|
test "simplified RTL keeps legacy descending cluster order" {
  let request = test_request(
    "AB",
    direction=@text.TextDirection::right_to_left(),
  )
  let run = match @shaping.shape_simplified(request) {
    Ok(value) => value
    Err(_) => fail("expected simplified RTL shaping to succeed")
  }
  let glyphs = run.get_glyphs()
  assert_eq(glyphs[0].get_cluster_offset(), 1)
  assert_eq(glyphs[1].get_cluster_offset(), 0)
  assert_eq(glyphs[0].get_glyph_id(), 1)
  assert_eq(glyphs[1].get_glyph_id(), 0)
  assert_eq(run.get_total_advance(), 12.0)
}

///|
test "empty text yields a deterministic zero-glyph simplified run" {
  let request = test_request("")
  let run = match @shaping.shape_simplified(request) {
    Ok(value) => value
    Err(_) => fail("expected empty shaping to succeed")
  }
  assert_eq(run.glyph_count(), 0)
  assert_eq(run.get_total_advance(), 0.0)
  assert_eq(run.get_backend(), @shaping.ShapingBackend::Simplified)
  let geometry = @shaping.shaping_anchor_geometry("", run)
  assert_eq(geometry.span_count(), 0)
  assert_eq(geometry.caret_count(), 1)
  assert_eq(geometry.get_carets()[0].get_snapped_offset(), 0)
  assert_eq(geometry.get_carets()[0].get_x(), 0.0)
}

///|
test "fallback is explicitly tagged simplified and preserves its reason" {
  let request = test_request("Hi")
  let outcome = @shaping.shape_fallback(
    request, "SKIP: host shaping bridge unavailable",
  )
  assert_eq(outcome.status(), "fallback")
  match outcome {
    Fallback(run, reason) => {
      assert_eq(run.get_backend(), @shaping.ShapingBackend::Simplified)
      assert_eq(reason, "SKIP: host shaping bridge unavailable")
      assert_false(run.get_backend() == @shaping.ShapingBackend::HarfBuzz)
      assert_false(run.get_backend() == @shaping.ShapingBackend::CoreText)
      assert_false(run.get_backend() == @shaping.ShapingBackend::DirectWrite)
    }
    _ => fail("expected explicit fallback outcome")
  }
  let json = @shaping.shaping_outcome_json(request, outcome)
  assert_true(
    json.contains(
      "\"backend\":\"simplified\",\"fallbackReason\":\"SKIP: host shaping bridge unavailable\"",
    ),
  )
  assert_true(json.contains("\"status\":\"fallback\""))
  assert_false(json.contains("\"backend\":\"harfbuzz\""))
}

///|
test "fallback reports typed request errors instead of simplifying them" {
  let oversized = @shaping.ShapingRequest::new(
    text=String::from_array(Array::make(4097, 'a')),
    font_source=test_loaded_source(),
  )
  match @shaping.shape_fallback(oversized, "should not be used") {
    Failed(error) => assert_eq(error.kind(), "oversized-text")
    _ => fail("expected oversized text failure")
  }
  let malformed = @shaping.ShapingRequest::new(
    text="A",
    font_source=test_loaded_source(),
    script="Lat",
  )
  match @shaping.shape_fallback(malformed, "should not be used") {
    Failed(error) => assert_eq(error.kind(), "malformed-input")
    _ => fail("expected malformed script failure")
  }
}

///|
test "file-backed simplified fallback reports typed absent metrics" {
  let request = test_request(
    "AB",
    font_source=@shaping.ShapingFontSource::FontFile("missing.ttf", 0),
  )
  let run = match @shaping.shape_simplified(request) {
    Ok(value) => value
    Err(_) => fail("expected file-backed fallback to simplify")
  }
  assert_eq(run.get_backend(), @shaping.ShapingBackend::Simplified)
  match run.get_metrics() {
    Present(_, _) => fail("fallback must not invent file-backed metrics")
    Absent(reason) => assert_true(reason.contains("cannot read file-backed"))
  }
}

///|
test "malformed or oversized requests map to typed errors" {
  let bad_font = @shaping.ShapingRequest::new(
    text="AB",
    font_source=@shaping.ShapingFontSource::FontBytes(b"not-a-font", 0),
  )
  match @shaping.shape_simplified(bad_font) {
    Err(error) => assert_eq(error.kind(), "invalid-font")
    Ok(_) => fail("invalid font bytes must be rejected")
  }

  let empty_font = @shaping.ShapingRequest::new(
    text="AB",
    font_source=@shaping.ShapingFontSource::FontBytes(b"", 0),
  )
  match @shaping.shape_simplified(empty_font) {
    Err(error) => assert_eq(error.kind(), "invalid-font")
    Ok(_) => fail("empty font bytes must be rejected")
  }

  let oversized_font = @shaping.ShapingRequest::new(
    text="AB",
    font_source=@shaping.ShapingFontSource::FontBytes(
      Bytes::make(8388609, 0),
      0,
    ),
  )
  match @shaping.shape_simplified(oversized_font) {
    Err(error) => assert_eq(error.kind(), "invalid-font")
    Ok(_) => fail("oversized font bytes must be rejected")
  }

  let bad_units = @shaping.ShapingRequest::new(
    text="AB",
    font_source=@shaping.ShapingFontSource::LoadedFace("Face", 0, 0, 800, 200),
  )
  match @shaping.shape_simplified(bad_units) {
    Err(error) => assert_eq(error.kind(), "invalid-font")
    Ok(_) => fail("zero units_per_em must be rejected")
  }

  let bad_descent = @shaping.ShapingRequest::new(
    text="AB",
    font_source=@shaping.ShapingFontSource::LoadedFace("Face", 0, 1000, 800, -1),
  )
  match @shaping.shape_simplified(bad_descent) {
    Err(error) => assert_eq(error.kind(), "invalid-font")
    Ok(_) => fail("negative descent must be rejected")
  }

  let high_surrogate = String::from_array([Char::from_int(0xD800)])
  let bad_text = @shaping.ShapingRequest::new(
    text=high_surrogate,
    font_source=test_loaded_source(),
  )
  match @shaping.shape_simplified(bad_text) {
    Err(error) => assert_eq(error.kind(), "malformed-input")
    Ok(_) => fail("unpaired high surrogate must be rejected")
  }

  let low_surrogate = String::from_array([Char::from_int(0xDC00)])
  let bad_low = @shaping.ShapingRequest::new(
    text=low_surrogate,
    font_source=test_loaded_source(),
  )
  match @shaping.shape_simplified(bad_low) {
    Err(error) => assert_eq(error.kind(), "malformed-input")
    Ok(_) => fail("unpaired low surrogate must be rejected")
  }

  let bad_language = @shaping.ShapingRequest::new(
    text="A",
    font_source=test_loaded_source(),
    language="en/../x",
  )
  match @shaping.shape_simplified(bad_language) {
    Err(error) => assert_eq(error.kind(), "malformed-input")
    Ok(_) => fail("invalid language tag must be rejected")
  }

  let bad_feature = @shaping.ShapingRequest::new(
    text="A",
    font_source=test_loaded_source(),
    features=[@shaping.ShapingFeature::new(tag="li", value=1)],
  )
  match @shaping.shape_simplified(bad_feature) {
    Err(error) => assert_eq(error.kind(), "malformed-input")
    Ok(_) => fail("invalid feature tag must be rejected")
  }

  let bad_size = @shaping.ShapingRequest::new(
    text="A",
    font_source=test_loaded_source(),
    point_size=0.0,
  )
  match @shaping.shape_simplified(bad_size) {
    Err(error) => assert_eq(error.kind(), "malformed-input")
    Ok(_) => fail("zero point size must be rejected")
  }

  let oversized_features = @shaping.ShapingRequest::new(
    text="A",
    font_source=test_loaded_source(),
    features=Array::make(65, @shaping.ShapingFeature::new(tag="liga", value=1)),
  )
  match @shaping.shape_simplified(oversized_features) {
    Err(error) => assert_eq(error.kind(), "oversized-features")
    Ok(_) => fail("more than 64 features must be rejected")
  }
}

///|
test "stale revision and width consistency are typed checks" {
  let request = test_request("AB", revision=2)
  let run = match @shaping.shape_simplified(test_request("AB", revision=1)) {
    Ok(value) => value
    Err(_) => fail("expected shaping to succeed")
  }
  assert_eq(
    @shaping.verify_shaping_revision(request, run),
    Err(@shaping.StaleRevision(2, 1)),
  )
  assert_eq(
    @shaping.validate_shaped_run(request, run),
    Err(@shaping.StaleRevision(2, 1)),
  )

  let inconsistent = @shaping.ShapedRun::new(
    backend=@shaping.ShapingBackend::Simplified,
    glyphs=[
      @shaping.ShapingGlyph::new(glyph_id=1, cluster_offset=0, x_advance=5.0),
    ],
    total_advance=10.0,
    metrics=@shaping.ShapingMetrics::Present(8.0, 2.0),
    revision=2,
  )
  match @shaping.validate_shaped_run(request, inconsistent) {
    Err(error) => assert_eq(error.kind(), "malformed-input")
    Ok(_) => fail("inconsistent width must be rejected")
  }

  let glyphs : Array[@shaping.ShapingGlyph] = []
  for index in 0..<4097 {
    glyphs.push(@shaping.ShapingGlyph::new(glyph_id=index, cluster_offset=0))
  }
  let oversized = @shaping.ShapedRun::new(
    backend=@shaping.ShapingBackend::Simplified,
    glyphs~,
    total_advance=0.0,
    metrics=@shaping.ShapingMetrics::Present(8.0, 2.0),
    revision=2,
  )
  match @shaping.validate_shaped_run(request, oversized) {
    Err(error) => assert_eq(error.kind(), "oversized-glyphs")
    Ok(_) => fail("more than 4096 glyphs must be rejected")
  }
}

///|
test "request packet round-trip preserves bounded fields" {
  let request = @shaping.ShapingRequest::new(
    text="سلام",
    font_source=test_loaded_source(),
    script="Arab",
    language="ar",
    direction=@text.TextDirection::right_to_left(),
    point_size=14.5,
    features=[
      @shaping.ShapingFeature::new(tag="liga", value=1),
      @shaping.ShapingFeature::new(tag="kern", value=0),
    ],
    revision=7,
  )
  let packet = match @shaping.encode_shaping_request(request) {
    Ok(value) => value
    Err(_) => fail("expected valid request encoding")
  }
  let decoded = match @shaping.decode_shaping_request(packet) {
    Ok(value) => value
    Err(_) => fail("expected valid request decoding")
  }
  assert_eq(decoded, request)
  assert_eq(decoded.get_features().length(), 2)
  assert_eq(decoded.get_features()[0].get_tag(), "liga")
}

///|
fn test_write_i32(out : Array[Byte], value : Int32) -> Unit {
  let bits = value.reinterpret_as_uint()
  out.push((bits & 0xFFU).to_byte())
  out.push(((bits >> 8) & 0xFFU).to_byte())
  out.push(((bits >> 16) & 0xFFU).to_byte())
  out.push(((bits >> 24) & 0xFFU).to_byte())
}

///|
fn test_write_f64(out : Array[Byte], value : Double) -> Unit {
  let bits = value.reinterpret_as_uint64()
  for index in 0..<8 {
    out.push(((bits >> (index * 8)) & 0xFFUL).to_byte())
  }
}

///|
fn test_write_utf8_raw(out : Array[Byte], value : String) -> Unit {
  let encoded = @utf8.encode(value[:], bom=false)
  for byte in encoded {
    out.push(byte)
  }
}

///|
fn test_response_packet(
  status~ : Int32,
  backend_code~ : Int32 = 2,
  revision~ : Int32 = 0,
  total_advance~ : Double = 0.0,
  metrics_kind~ : Int32 = 1,
  glyph_count~ : Int32 = 0,
  arg_a~ : Int32 = 0,
  arg_b~ : Int32 = 0,
  reason~ : String = "",
  metrics_reason~ : String = "",
  ascent~ : Double = 8.0,
  descent~ : Double = 2.0,
  glyphs~ : Array[Array[Byte]] = [],
) -> Bytes {
  let out : Array[Byte] = []
  test_write_i32(out, @shaping.shaping_protocol_version)
  test_write_i32(out, status)
  test_write_i32(out, backend_code)
  test_write_i32(out, revision)
  test_write_f64(out, total_advance)
  test_write_i32(out, metrics_kind)
  test_write_i32(out, glyph_count)
  test_write_i32(out, arg_a)
  test_write_i32(out, arg_b)
  test_write_i32(out, @utf8.encode(reason[:], bom=false).length())
  test_write_i32(out, @utf8.encode(metrics_reason[:], bom=false).length())
  test_write_f64(out, ascent)
  test_write_f64(out, descent)
  test_write_utf8_raw(out, reason)
  test_write_utf8_raw(out, metrics_reason)
  for glyph in glyphs {
    for byte in glyph {
      out.push(byte)
    }
  }
  Bytes::from_array(out)
}

///|
fn test_glyph_record(
  glyph_id : Int32,
  cluster_offset : Int32,
  x_advance : Double,
  flags_mask : Int32,
) -> Array[Byte] {
  let out : Array[Byte] = []
  test_write_i32(out, glyph_id)
  test_write_i32(out, cluster_offset)
  test_write_f64(out, x_advance)
  test_write_f64(out, 0.0)
  test_write_f64(out, 0.0)
  test_write_f64(out, 0.0)
  test_write_i32(out, flags_mask)
  out
}

///|
fn test_probe_packet(
  availability : Int32,
  backend_code : Int32,
  version : String,
  reason : String,
) -> Bytes {
  let out : Array[Byte] = []
  test_write_i32(out, @shaping.shaping_protocol_version)
  test_write_i32(out, availability)
  test_write_i32(out, backend_code)
  test_write_i32(out, @utf8.encode(version[:], bom=false).length())
  test_write_i32(out, @utf8.encode(reason[:], bom=false).length())
  test_write_utf8_raw(out, version)
  test_write_utf8_raw(out, reason)
  Bytes::from_array(out)
}

///|
test "native response decoder accepts a real backend identity and typed glyph data" {
  let packet = test_response_packet(
    status=0,
    backend_code=2,
    revision=7,
    total_advance=10.0,
    glyph_count=1,
    ascent=12.0,
    descent=4.0,
    glyphs=[test_glyph_record(42, 0, 10.0, 1)],
  )
  let run = match @shaping.decode_shaping_response(packet) {
    Ok(value) => value
    Err(_) => fail("expected valid HarfBuzz response")
  }
  assert_eq(run.get_backend(), @shaping.ShapingBackend::HarfBuzz)
  assert_eq(run.get_revision(), 7)
  assert_eq(run.get_total_advance(), 10.0)
  assert_eq(run.glyph_count(), 1)
  let glyphs = run.get_glyphs()
  assert_eq(glyphs[0].get_glyph_id(), 42)
  assert_eq(glyphs[0].get_cluster_offset(), 0)
  assert_eq(glyphs[0].get_flags().ligature, true)
  match run.get_metrics() {
    Present(ascent, descent) => {
      assert_eq(ascent, 12.0)
      assert_eq(descent, 4.0)
    }
    Absent(_) => fail("expected present metrics")
  }
  assert_true(run.is_deterministic())
  assert_true(run.get_digest().length() == 64)
  let run_again = match @shaping.decode_shaping_response(packet) {
    Ok(value) => value
    Err(_) => fail("expected repeatable HarfBuzz response decode")
  }
  assert_eq(@shaping.shaped_run_json(run), @shaping.shaped_run_json(run_again))
}

///|
test "native response decoder rejects a simplified backend mislabeled as native" {
  let packet = test_response_packet(status=0, backend_code=1, glyph_count=0)
  match @shaping.decode_shaping_response(packet) {
    Err(error) => assert_eq(error.kind(), "malformed-input")
    Ok(_) =>
      fail("native response must never claim simplified backend identity")
  }
}

///|
test "native response decoder maps every typed failure status" {
  let unavailable = test_response_packet(
    status=1,
    backend_code=2,
    reason="libharfbuzz is unavailable",
  )
  assert_eq(
    @shaping.decode_shaping_response(unavailable),
    Err(@shaping.Unavailable("libharfbuzz is unavailable")),
  )
  let invalid_font = test_response_packet(
    status=2,
    backend_code=3,
    reason="missing font file",
  )
  assert_eq(
    @shaping.decode_shaping_response(invalid_font),
    Err(@shaping.InvalidFont("missing font file")),
  )
  let malformed = test_response_packet(
    status=3,
    backend_code=4,
    reason="invalid UTF-8",
  )
  assert_eq(
    @shaping.decode_shaping_response(malformed),
    Err(@shaping.MalformedInput("invalid UTF-8")),
  )
  let oversized_text = test_response_packet(status=4, arg_a=4097, arg_b=4096)
  assert_eq(
    @shaping.decode_shaping_response(oversized_text),
    Err(@shaping.OversizedText(4097, 4096)),
  )
  let oversized_glyphs = test_response_packet(status=5, arg_a=4097, arg_b=4096)
  assert_eq(
    @shaping.decode_shaping_response(oversized_glyphs),
    Err(@shaping.OversizedGlyphs(4097, 4096)),
  )
  let oversized_features = test_response_packet(status=6, arg_a=65, arg_b=64)
  assert_eq(
    @shaping.decode_shaping_response(oversized_features),
    Err(@shaping.OversizedFeatures(65, 64)),
  )
  let runtime = test_response_packet(
    status=7,
    backend_code=2,
    reason="hb_shape failed",
  )
  assert_eq(
    @shaping.decode_shaping_response(runtime),
    Err(@shaping.BackendRuntimeError("hb_shape failed")),
  )
  let stale = test_response_packet(status=8, arg_a=2, arg_b=1)
  assert_eq(
    @shaping.decode_shaping_response(stale),
    Err(@shaping.StaleRevision(2, 1)),
  )
}

///|
test "native response decoder rejects malformed packets and inconsistent metrics" {
  let unknown_status = test_response_packet(status=9)
  match @shaping.decode_shaping_response(unknown_status) {
    Err(error) => assert_eq(error.kind(), "malformed-input")
    Ok(_) => fail("unknown status must be rejected")
  }
  let unknown_backend = test_response_packet(status=0, backend_code=99)
  match @shaping.decode_shaping_response(unknown_backend) {
    Err(error) => assert_eq(error.kind(), "malformed-input")
    Ok(_) => fail("unknown backend must be rejected")
  }
  let bad_flags = test_response_packet(
    status=0,
    backend_code=2,
    total_advance=10.0,
    glyph_count=1,
    glyphs=[test_glyph_record(1, 0, 10.0, 16)],
  )
  match @shaping.decode_shaping_response(bad_flags) {
    Err(error) => assert_eq(error.kind(), "malformed-input")
    Ok(_) => fail("unknown flag bits must be rejected")
  }
  let bad_width = test_response_packet(
    status=0,
    backend_code=2,
    total_advance=20.0,
    glyph_count=1,
    glyphs=[test_glyph_record(1, 0, 10.0, 0)],
  )
  match @shaping.decode_shaping_response(bad_width) {
    Err(error) => assert_eq(error.kind(), "malformed-input")
    Ok(_) => fail("inconsistent total advance must be rejected")
  }
  let negative_metrics = test_response_packet(
    status=0,
    backend_code=2,
    glyph_count=0,
    descent=-4.0,
  )
  match @shaping.decode_shaping_response(negative_metrics) {
    Err(error) => assert_eq(error.kind(), "malformed-input")
    Ok(_) => fail("negative metrics must be rejected")
  }
  let absent_metrics = test_response_packet(
    status=0,
    backend_code=3,
    metrics_kind=2,
    glyph_count=0,
    metrics_reason="font has no hhea metrics",
  )
  let absent = match @shaping.decode_shaping_response(absent_metrics) {
    Ok(value) => value
    Err(_) => fail("explicit absent metrics should decode")
  }
  match absent.get_metrics() {
    Present(_, _) => fail("metrics should be absent")
    Absent(reason) => assert_eq(reason, "font has no hhea metrics")
  }
  match @shaping.decode_shaping_response(b"truncated") {
    Err(error) => assert_eq(error.kind(), "malformed-input")
    Ok(_) => fail("truncated packet must be rejected")
  }
}

///|
test "request packet decoder rejects bad versions, direction codes and trailing bytes" {
  let packet = match @shaping.encode_shaping_request(test_request("A")) {
    Ok(value) => value
    Err(_) => fail("expected valid request")
  }
  let raw = packet.to_array()
  raw[0] = 2U.to_byte()
  match @shaping.decode_shaping_request(Bytes::from_array(raw)) {
    Err(error) => assert_eq(error.kind(), "malformed-input")
    Ok(_) => fail("wrong protocol version must be rejected")
  }
  let raw_direction = packet.to_array()
  raw_direction[8] = 9U.to_byte()
  match @shaping.decode_shaping_request(Bytes::from_array(raw_direction)) {
    Err(error) => assert_eq(error.kind(), "malformed-input")
    Ok(_) => fail("unknown direction code must be rejected")
  }
  let raw_trailing = packet.to_array()
  raw_trailing.push(0U.to_byte())
  match @shaping.decode_shaping_request(Bytes::from_array(raw_trailing)) {
    Err(error) => assert_eq(error.kind(), "malformed-input")
    Ok(_) => fail("trailing bytes must be rejected")
  }
  match @shaping.decode_shaping_request(Bytes::from_array(raw[:16])) {
    Err(error) => assert_eq(error.kind(), "malformed-input")
    Ok(_) => fail("truncated request must be rejected")
  }
}

///|
test "probe decoder preserves backend identity and explicit unavailability reasons" {
  let ready = test_probe_packet(1, 2, "8.3.0", "")
  let info = match @shaping.decode_shaping_probe(ready) {
    Ok(value) => value
    Err(_) => fail("expected ready probe")
  }
  assert_eq(info.get_availability(), 1)
  assert_eq(info.get_backend(), @shaping.ShapingBackend::HarfBuzz)
  assert_eq(info.get_version(), "8.3.0")

  let unavailable = test_probe_packet(0, 3, "", "SKIP: CoreText unavailable")
  let info0 = match @shaping.decode_shaping_probe(unavailable) {
    Ok(value) => value
    Err(_) => fail("expected unavailable probe")
  }
  assert_eq(info0.get_availability(), 0)
  assert_eq(info0.get_reason(), "SKIP: CoreText unavailable")

  let runtime = test_probe_packet(2, 4, "", "DWriteCreateFactory failed")
  let info2 = match @shaping.decode_shaping_probe(runtime) {
    Ok(value) => value
    Err(_) => fail("expected runtime-unavailable probe")
  }
  assert_eq(info2.get_availability(), 2)
  assert_eq(info2.get_reason(), "DWriteCreateFactory failed")

  let mislabeled = test_probe_packet(1, 1, "simplified", "")
  match @shaping.decode_shaping_probe(mislabeled) {
    Err(error) => assert_eq(error.kind(), "malformed-input")
    Ok(_) => fail("probe must not label simplified as native")
  }
  let missing_reason = test_probe_packet(0, 2, "", "")
  match @shaping.decode_shaping_probe(missing_reason) {
    Err(error) => assert_eq(error.kind(), "malformed-input")
    Ok(_) => fail("unavailable probe must carry a reason")
  }
  let missing_version = test_probe_packet(1, 2, "", "")
  match @shaping.decode_shaping_probe(missing_version) {
    Err(error) => assert_eq(error.kind(), "malformed-input")
    Ok(_) => fail("ready probe must carry backend version")
  }
  match @shaping.decode_shaping_probe(b"short") {
    Err(error) => assert_eq(error.kind(), "malformed-input")
    Ok(_) => fail("truncated probe must be rejected")
  }
}

///|
test "shaped run JSON and summary are repeat-identical" {
  let request = test_request("A\u{0301}")
  let run = match @shaping.shape_simplified(request) {
    Ok(value) => value
    Err(_) => fail("expected shaping to succeed")
  }
  assert_eq(@shaping.shaped_run_json(run), @shaping.shaped_run_json(run))
  assert_eq(
    @shaping.shaped_run_state_summary(run),
    @shaping.shaped_run_state_summary(run),
  )
  let outcome = @shaping.Native(run)
  assert_eq(
    @shaping.shaping_outcome_json(request, outcome),
    @shaping.shaping_outcome_json(request, outcome),
  )
}

///|
fn test_scripted_request(
  text : String,
  script~ : String = "Latn",
  language~ : String = "",
  direction~ : @text.TextDirection = @text.TextDirection::left_to_right(),
  revision~ : Int32 = 0,
) -> @shaping.ShapingRequest {
  @shaping.ShapingRequest::new(
    text~,
    font_source=test_loaded_source(),
    script~,
    language~,
    direction~,
    point_size=10.0,
    features=[],
    revision~,
  )
}

///|
test "simplified fallback keeps base+mark clusters atomic for Devanagari and Arabic" {
  let deva = "\u{0915}\u{093F}"
  let deva_run = match
    @shaping.shape_simplified(
      test_scripted_request(deva, script="Deva", language="hi"),
    ) {
    Ok(value) => value
    Err(_) => fail("expected simplified Devanagari shaping to succeed")
  }
  assert_eq(deva_run.glyph_count(), 2)
  assert_eq(deva_run.get_total_advance(), 6.0)
  let deva_glyphs = deva_run.get_glyphs()
  assert_eq(deva_glyphs[0].get_cluster_offset(), 0)
  assert_eq(deva_glyphs[0].get_x_advance(), 6.0)
  assert_false(deva_glyphs[0].get_flags().mark)
  assert_eq(deva_glyphs[1].get_cluster_offset(), 0)
  assert_eq(deva_glyphs[1].get_x_advance(), 0.0)
  assert_true(deva_glyphs[1].get_flags().mark)
  assert_eq(
    @shaping.validate_shaped_run(
      test_scripted_request(deva, script="Deva", language="hi"),
      deva_run,
    ),
    Ok(()),
  )
  let deva_spans = @shaping.shaping_cluster_spans(deva, deva_run)
  assert_eq(deva_spans.length(), 1)
  assert_eq(deva_spans[0].get_source_start(), 0)
  assert_eq(deva_spans[0].get_source_end(), 2)
  assert_eq(deva_spans[0].glyph_count(), 2)
  assert_eq(deva_spans[0].get_advance(), 6.0)
  let deva_carets = @shaping.shaping_carets(deva, deva_run)
  assert_eq(deva_carets.length(), 3)
  assert_eq(deva_carets[1].get_snapped_offset(), 0)
  assert_eq(deva_carets[1].get_x(), 0.0)
  assert_eq(deva_carets[2].get_x(), 6.0)
  assert_eq(@shaping.shaping_snap_caret_offset(deva, deva_run, 1), 0)
  let deva_selection = @shaping.shaping_selection_geometry(deva, deva_run, 1, 1)
  assert_eq(deva_selection.get_start_offset(), 0)
  assert_eq(deva_selection.get_end_offset(), 2)
  assert_eq(deva_selection.rect_count(), 1)

  let arabic = "\u{0633}\u{064E}\u{0644}\u{0627}\u{0645}"
  let arabic_request = test_scripted_request(
    arabic,
    script="Arab",
    language="ar",
    direction=@text.TextDirection::right_to_left(),
    revision=3,
  )
  let arabic_run = match @shaping.shape_simplified(arabic_request) {
    Ok(value) => value
    Err(_) => fail("expected simplified Arabic shaping to succeed")
  }
  assert_eq(arabic_run.glyph_count(), 5)
  assert_eq(arabic_run.get_total_advance(), 24.0)
  let arabic_glyphs = arabic_run.get_glyphs()
  assert_eq(arabic_glyphs[0].get_cluster_offset(), 4)
  assert_eq(arabic_glyphs[1].get_cluster_offset(), 3)
  assert_eq(arabic_glyphs[2].get_cluster_offset(), 2)
  assert_eq(arabic_glyphs[3].get_cluster_offset(), 0)
  assert_eq(arabic_glyphs[3].get_x_advance(), 0.0)
  assert_true(arabic_glyphs[3].get_flags().mark)
  assert_eq(arabic_glyphs[4].get_cluster_offset(), 0)
  assert_eq(arabic_glyphs[4].get_x_advance(), 6.0)
  assert_eq(@shaping.validate_shaped_run(arabic_request, arabic_run), Ok(()))
  let arabic_spans = @shaping.shaping_cluster_spans(arabic, arabic_run)
  assert_eq(arabic_spans.length(), 4)
  assert_eq(arabic_spans[0].get_source_start(), 4)
  assert_eq(arabic_spans[3].get_source_start(), 0)
  assert_eq(arabic_spans[3].get_source_end(), 2)
  assert_eq(arabic_spans[3].glyph_count(), 2)
  let arabic_carets = @shaping.shaping_carets(arabic, arabic_run)
  assert_eq(arabic_carets.length(), 6)
  assert_eq(arabic_carets[0].get_x(), 24.0)
  assert_eq(arabic_carets[5].get_x(), 0.0)
  assert_eq(arabic_carets[1].get_snapped_offset(), 0)
  assert_eq(@shaping.shaping_snap_caret_offset(arabic, arabic_run, 1), 0)

  let latin = match
    @shaping.shape_simplified(test_scripted_request("e\u{0301}")) {
    Ok(value) => value
    Err(_) => fail("expected simplified Latin combining shaping to succeed")
  }
  assert_eq(latin.glyph_count(), 2)
  assert_eq(latin.get_glyphs()[1].get_cluster_offset(), 0)
  assert_eq(latin.get_glyphs()[1].get_x_advance(), 0.0)
  assert_true(latin.get_glyphs()[1].get_flags().mark)
  assert_eq(latin.get_total_advance(), 6.0)

  let repeat = match
    @shaping.shape_simplified(
      test_scripted_request(deva, script="Deva", language="hi"),
    ) {
    Ok(value) => value
    Err(_) => fail("expected repeated simplified Devanagari shaping to succeed")
  }
  assert_eq(
    @shaping.shaped_run_json(repeat),
    @shaping.shaped_run_json(deva_run),
  )
  assert_eq(repeat.get_digest(), deva_run.get_digest())
}
