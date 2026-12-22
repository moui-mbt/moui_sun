///|
#borrow(out)
extern "C" fn macos_shaping_probe_packet_raw(
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_macos_shaping_probe"

///|
#borrow(request, out)
extern "C" fn macos_shaping_shape_packet_raw(
  request : Bytes,
  request_len : Int32,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_macos_shaping_shape"

///|
fn macos_shaping_response_prefix(
  out : Bytes,
  written : Int32,
) -> Result[Bytes, @shaping.ShapingError] {
  if written < 0 || written > out.length() {
    return Err(
      @shaping.BackendRuntimeError(
        "native CoreText bridge returned an invalid packet length",
      ),
    )
  }
  match out.get_view(start=0, end=written) {
    Some(view) => Ok(view.to_owned())
    None =>
      Err(
        @shaping.BackendRuntimeError(
          "native CoreText bridge packet could not be sliced",
        ),
      )
  }
}

///|
/// Probe the linked CoreText bridge. A ready probe reports the observed macOS
/// release hosting the linked CoreText framework; unavailable and
/// runtime-unavailable probes carry an explicit typed reason.
pub fn probe_coretext() -> Result[
  @shaping.ShapingProbeInfo,
  @shaping.ShapingError,
] {
  let out = Bytes::make(@shaping.shaping_probe_capacity, 0)
  let written = macos_shaping_probe_packet_raw(out, out.length())
  if written <= 0 {
    return Err(
      @shaping.Unavailable("CoreText bridge returned an empty probe packet"),
    )
  }
  let packet = match macos_shaping_response_prefix(out, written) {
    Err(error) => return Err(error)
    Ok(value) => value
  }
  match @shaping.decode_shaping_probe(packet) {
    Err(error) => Err(error)
    Ok(info) =>
      match info.get_backend() {
        @shaping.ShapingBackend::CoreText => Ok(info)
        _ =>
          Err(
            @shaping.MalformedInput(
              "macOS CoreText probe reported a different backend identity",
            ),
          )
      }
  }
}

///|
/// Shape a bounded request through system CoreText. If the linked bridge is
/// unavailable, return the simplified fallback tagged `simplified` with the
/// unavailable reason; never relabel it as CoreText. Native font/runtime
/// failures remain typed failures.
pub fn shape_coretext(
  request : @shaping.ShapingRequest,
) -> @shaping.ShapingOutcome {
  match @shaping.validate_shaping_request(request) {
    Err(error) => return @shaping.Failed(error)
    Ok(_) => ()
  }
  let probe = match probe_coretext() {
    Err(error) => return @shaping.Failed(error)
    Ok(info) => info
  }
  if probe.get_availability() != 1 {
    let reason = probe.get_reason()
    let fallback_reason = if reason.is_empty() {
      "macOS CoreText shaping backend unavailable"
    } else {
      reason
    }
    return @shaping.shape_fallback(request, fallback_reason)
  }
  let encoded = match @shaping.encode_shaping_request(request) {
    Err(error) => return @shaping.Failed(error)
    Ok(bytes) => bytes
  }
  let out = Bytes::make(@shaping.shaping_response_capacity, 0)
  let written = macos_shaping_shape_packet_raw(
    encoded,
    encoded.length(),
    out,
    out.length(),
  )
  if written <= 0 {
    return @shaping.Failed(
      @shaping.BackendRuntimeError(
        "native CoreText bridge returned an empty response packet",
      ),
    )
  }
  let packet = match macos_shaping_response_prefix(out, written) {
    Err(error) => return @shaping.Failed(error)
    Ok(value) => value
  }
  match @shaping.decode_shaping_response(packet) {
    Err(@shaping.Unavailable(reason)) =>
      @shaping.shape_fallback(request, reason)
    Err(error) => @shaping.Failed(error)
    Ok(run) => {
      guard run.get_backend() == @shaping.ShapingBackend::CoreText else {
        return @shaping.Failed(
          @shaping.MalformedInput(
            "CoreText adapter response reported another backend identity",
          ),
        )
      }
      match @shaping.verify_shaping_revision(request, run) {
        Err(error) => @shaping.Failed(error)
        Ok(_) => @shaping.Native(run)
      }
    }
  }
}
