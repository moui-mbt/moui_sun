///|
/// macOS `NSTextInputClient` IME host adapter.
///
/// `new()` probes whether AppKit exposes `NSTextInputContext` and the
/// `NSTextInputClient` protocol, then allocates the checked-in Objective-C++
/// bridge. `NativeReady` only means the bridge was allocated; it never claims
/// an input-method session or composition was observed. `deterministic()`
/// exercises the same portable session contract over the shared pure-C host
/// engine without loading AppKit.

///|
/// FFI bindings to the macOS IME bridge C ABI.
#borrow(out)
extern "C" fn macos_ime_native_probe_raw(
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_macos_ime_native_probe"

///|
extern "C" fn macos_ime_native_create_raw() -> UInt64 = "moui_macos_ime_native_create"

///|
#borrow(out)
extern "C" fn macos_ime_native_map_raw(
  handle : UInt64,
  raw_code : Int32,
  flags : Int32,
  text_length : Int32,
  caret_position : Int32,
  has_caret : Int32,
  segment_count : Int32,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_macos_ime_native_map_raw"

///|
#borrow(out)
extern "C" fn macos_ime_native_anchor_raw(
  handle : UInt64,
  available : Int32,
  prefer_selection : Int32,
  has_caret : Int32,
  caret_x : Double,
  caret_y : Double,
  caret_width : Double,
  caret_height : Double,
  has_selection_rect : Int32,
  selection_x : Double,
  selection_y : Double,
  selection_width : Double,
  selection_height : Double,
  surface_x : Double,
  surface_y : Double,
  surface_height : Double,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_macos_ime_native_anchor"

///|
#borrow(out)
extern "C" fn macos_ime_native_reason_raw(
  handle : UInt64,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_macos_ime_native_reason"

///|
extern "C" fn macos_ime_native_dispose_raw(handle : UInt64) -> Unit = "moui_macos_ime_native_dispose"

///|
pub(all) struct MacImeHost {
  runtime : @engine.ImeHostRuntime
  mut native_handle : UInt64
  mut availability : @ime.ImeHostAvailability
  mut probe_code : Int32
  mut reason : String
  mut disposed : Bool
}

///|
fn macos_ime_probe_code_and_reason() -> (Int32, String) {
  let info = Bytes::make(512, 0)
  let code = macos_ime_native_probe_raw(info, info.length())
  (code, @engine.read_nul_buffer(info))
}

///|
pub fn MacImeHost::new() -> MacImeHost {
  let runtime = @engine.create_runtime(
    @engine.macos_platform_code(),
    "macos-nstextinputclient",
  )
  let (probe_code, probe_reason) = macos_ime_probe_code_and_reason()
  let mut availability : @ime.ImeHostAvailability = @ime.RuntimeUnavailable
  let mut native_handle = 0UL
  let mut reason = probe_reason
  match probe_code {
    1 => {
      native_handle = macos_ime_native_create_raw()
      if native_handle == 0UL {
        availability = @ime.RuntimeUnavailable
        reason = "native NSTextInputClient bridge allocation failed: \{probe_reason}"
      } else {
        availability = @ime.NativeReady
      }
    }
    2 => availability = @ime.RuntimeUnavailable
    0 => availability = @ime.PortableFallback
    _ => {
      availability = @ime.RuntimeUnavailable
      reason = "unknown native probe status \{probe_code}: \{probe_reason}"
    }
  }
  { runtime, native_handle, availability, probe_code, reason, disposed: false, }
}

///|
pub fn MacImeHost::deterministic() -> MacImeHost {
  {
    runtime: @engine.create_runtime(
      @engine.macos_platform_code(),
      "macos-nstextinputclient",
    ),
    native_handle: 0UL,
    availability: @ime.DeterministicSeam,
    probe_code: 0,
    reason: "deterministic shared host-engine seam; no AppKit input-method session or composition observed",
    disposed: false,
  }
}

///|
pub fn MacImeHost::host_name(_self : MacImeHost) -> String {
  "macos-nstextinputclient"
}

///|
pub fn MacImeHost::availability(self : MacImeHost) -> @ime.ImeHostAvailability {
  self.availability
}

///|
pub fn MacImeHost::probe(self : MacImeHost) -> @ime.ImeHostProbe {
  { availability: self.availability, reason: self.reason, }
}

///|
pub fn MacImeHost::probe_code(self : MacImeHost) -> Int32 {
  self.probe_code
}

///|
pub fn MacImeHost::reason(self : MacImeHost) -> String {
  self.reason
}

///|
pub fn MacImeHost::native_handle(self : MacImeHost) -> UInt64 {
  self.native_handle
}

///|
pub fn MacImeHost::state(self : MacImeHost) -> @ime.ImeSessionState {
  self.runtime.state()
}

///|
pub fn MacImeHost::revision(self : MacImeHost) -> Int32 {
  self.runtime.revision()
}

///|
pub fn MacImeHost::report_json(self : MacImeHost) -> String {
  self.runtime.state().to_report_json()
}

///|
fn MacImeHost::is_available(self : MacImeHost) -> Bool {
  if self.disposed {
    return false
  }
  self.availability == @ime.NativeReady ||
  self.availability == @ime.DeterministicSeam
}

///|
fn MacImeHost::ensure_ready(
  self : MacImeHost,
) -> Result[Unit, @ime.ImeHostError] {
  if self.disposed {
    return Err(@ime.Disposed(self.host_name()))
  }
  if !self.is_available() {
    return Err(@ime.UnsupportedHost(self.host_name()))
  }
  Ok(())
}

///|
fn MacImeHost::native_reason(self : MacImeHost) -> String {
  if self.native_handle == 0UL {
    return "native NSTextInputClient bridge is not attached"
  }
  let out = Bytes::make(512, 0)
  let _ = macos_ime_native_reason_raw(self.native_handle, out, out.length())
  let message = @engine.read_nul_buffer(out)
  if message.is_empty() {
    "native NSTextInputClient bridge rejected the request"
  } else {
    message
  }
}

///|
/// Check the native bridge's bounded raw callback mapping before applying the
/// event to the portable session. Deterministic seams use only the shared
/// pure-C engine validation.
fn MacImeHost::check_native_raw(
  self : MacImeHost,
  raw_code : Int32,
  flags : Int32,
  text_length : Int32,
  caret_position : Int32?,
  segment_count : Int32,
) -> Result[Unit, @ime.ImeHostError] {
  if self.availability != NativeReady {
    return Ok(())
  }
  if self.native_handle == 0UL {
    return Err(
      @ime.NativeUnavailable(
        self.host_name(),
        "native NSTextInputClient bridge is not attached",
      ),
    )
  }
  let caret = match caret_position {
    None => 0
    Some(value) => value
  }
  let has_caret = match caret_position {
    None => 0
    Some(_) => 1
  }
  let out = Bytes::make(64, 0)
  let status = macos_ime_native_map_raw(
    self.native_handle,
    raw_code,
    flags,
    text_length,
    caret,
    has_caret,
    segment_count,
    out,
    out.length(),
  )
  if status != 0 {
    return Err(
      @ime.ime_host_error_from_native(
        self.host_name(),
        status,
        self.native_reason(),
      ),
    )
  }
  let label = @engine.read_nul_buffer(out)
  let expected = @engine.event_kind_for_raw(
    @engine.macos_platform_code(),
    raw_code,
    flags,
  ).label()
  if label != expected {
    return Err(
      @ime.NativeRejected(
        self.host_name(),
        "native NSTextInputClient callback mapped to \{label} instead of \{expected}",
      ),
    )
  }
  Ok(())
}

///|
pub fn MacImeHost::dispose(self : MacImeHost) -> Unit {
  if self.disposed {
    return
  }
  if self.native_handle != 0UL {
    macos_ime_native_dispose_raw(self.native_handle)
    self.native_handle = 0UL
  }
  self.runtime.dispose()
  self.disposed = true
  self.availability = @ime.Disposed
  self.reason = "disposed"
}

///|
pub impl @ime.ImeCompositionHost for MacImeHost with fn ime_host_name(self) {
  self.host_name()
}

///|
pub impl @ime.ImeCompositionHost for MacImeHost with fn ime_host_supported(self) {
  self.is_available()
}

///|
pub impl @ime.ImeCompositionHost for MacImeHost with fn ime_host_probe(self) {
  self.probe()
}

///|
pub impl @ime.ImeCompositionHost for MacImeHost with fn ime_host_apply(
  self,
  command,
) {
  match self.ensure_ready() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  self.runtime.apply(command)
}

///|
pub impl @ime.ImeCompositionHost for MacImeHost with fn ime_host_state(self) {
  self.runtime.state()
}

///|
pub impl @ime.ImeCompositionHost for MacImeHost with fn ime_host_revision(self) {
  self.runtime.revision()
}

///|
pub impl @ime.ImeCompositionHost for MacImeHost with fn ime_host_report_json(
  self,
) {
  self.report_json()
}

///|
pub impl @ime.ImeCompositionHost for MacImeHost with fn ime_host_reset_document(
  self,
  text,
  caret_offset,
  selection,
  limits,
) {
  match self.ensure_ready() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  self.runtime.reset_document(text, caret_offset, selection, limits)
}

///|
pub impl @ime.ImeCompositionHost for MacImeHost with fn ime_host_set_surface_geometry(
  self,
  x,
  y,
  height,
) {
  match self.ensure_ready() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  self.runtime.set_surface_geometry(x, y, height)
}

///|
pub impl @ime.ImeCompositionHost for MacImeHost with fn ime_host_anchor_to_screen(
  self,
  rect,
) {
  match self.ensure_ready() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  let host_rect = @engine.ImeHostRect::new(
    x=rect.origin.x,
    y=rect.origin.y,
    width=rect.size.width,
    height=rect.size.height,
  )
  let mapped = match self.runtime.anchor_to_screen(host_rect) {
    Ok(mapped) => mapped
    Err(error) => return Err(error)
  }
  if self.availability != @ime.NativeReady {
    return Ok(macos_ime_rect_from_host_rect(mapped))
  }
  let surface = match self.runtime.surface_geometry() {
    Some(geometry) => geometry
    None =>
      return Err(
        @ime.NativeInvalidGeometry(
          self.host_name(),
          "surface geometry has not been supplied",
        ),
      )
  }
  let out = Bytes::make(32, 0)
  let status = macos_ime_native_anchor_raw(
    self.native_handle,
    1,
    0,
    1,
    rect.origin.x,
    rect.origin.y,
    rect.size.width,
    rect.size.height,
    0,
    0.0,
    0.0,
    0.0,
    0.0,
    surface.0,
    surface.1,
    surface.2,
    out,
    out.length(),
  )
  if status != 1 {
    return Err(
      @ime.NativeInvalidGeometry(
        self.host_name(),
        "native NSTextInputClient anchor mapping was invalid: \{self.native_reason()}",
      ),
    )
  }
  let native_rect = @engine.decode_screen_rect_le(out)
  if native_rect != mapped {
    return Err(
      @ime.NativeRejected(
        self.host_name(),
        "native NSTextInputClient anchor mapping disagreed with the shared engine",
      ),
    )
  }
  Ok(macos_ime_rect_from_host_rect(native_rect))
}

///|
fn macos_ime_rect_from_host_rect(rect : @engine.ImeHostRect) -> @geometry.Rect {
  @geometry.Rect::new(x=rect.x, y=rect.y, width=rect.width, height=rect.height)
}

///|
pub impl @ime.ImeCompositionHost for MacImeHost with fn ime_host_ingest_native_event(
  self,
  event,
) {
  match self.ensure_ready() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  self.runtime.ingest_event(event)
}

///|
pub impl @ime.ImeCompositionHost for MacImeHost with fn ime_host_ingest_raw_event(
  self,
  raw_code,
  flags,
  text,
  caret_position,
  selected_start,
  selected_end,
  segments,
) {
  match self.ensure_ready() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  match
    self.check_native_raw(
      raw_code,
      flags,
      text.length(),
      caret_position,
      segments.length(),
    ) {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  self.runtime.ingest_raw_event(
    @engine.macos_platform_code(),
    raw_code,
    flags,
    text,
    caret_position,
    selected_start,
    selected_end,
    segments,
  )
}

///|
pub impl @ime.ImeCompositionHost for MacImeHost with fn ime_host_dispose(self) {
  self.dispose()
}
