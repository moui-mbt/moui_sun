///|
/// iOS UIKit `UITextInput` IME host adapter.
///
/// `new()` probes whether UIKit exposes `UIResponder`, `UITextField`, and the
/// `UITextInput` protocol, then allocates the checked-in Objective-C++ bridge.
/// `NativeReady` only means the UIKit class/protocol probe and bridge
/// allocation succeeded; it never claims composition, keyboard delivery, an
/// external input-method session, or candidate-window rendering.
/// `deterministic()` exercises the shared portable session contract over the
/// pure-C host engine without loading UIKit.

///|
/// FFI bindings to the iOS UIKit UITextInput bridge C ABI.
#borrow(out)
extern "C" fn ios_ime_native_probe_raw(out : Bytes, out_bytes : Int32) -> Int32 = "moui_ios_ime_native_probe"

///|
extern "C" fn ios_ime_native_create_raw() -> UInt64 = "moui_ios_ime_native_create"

///|
extern "C" fn ios_ime_native_proof_responder_create_raw() -> UInt64 = "moui_ios_ime_native_proof_responder_create"

///|
extern "C" fn ios_ime_native_proof_responder_release_raw(
  handle : UInt64,
) -> Unit = "moui_ios_ime_native_proof_responder_release"

///|
extern "C" fn ios_ime_native_attach_raw(
  handle : UInt64,
  responder_handle : UInt64,
) -> Int32 = "moui_ios_ime_native_attach"

///|
extern "C" fn ios_ime_native_detach_raw(handle : UInt64) -> Int32 = "moui_ios_ime_native_detach"

///|
#borrow(text, out)
extern "C" fn ios_ime_native_map_raw(
  handle : UInt64,
  raw_code : Int32,
  flags : Int32,
  text : Bytes,
  text_bytes_length : Int32,
  text_length : Int32,
  caret_position : Int32,
  has_caret : Int32,
  selected_start : Int32,
  selected_end : Int32,
  segment_count : Int32,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_ios_ime_native_map_raw"

///|
#borrow(out)
extern "C" fn ios_ime_native_anchor_raw(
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
) -> Int32 = "moui_ios_ime_native_anchor"

///|
#borrow(out)
extern "C" fn ios_ime_native_reason_raw(
  handle : UInt64,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_ios_ime_native_reason"

///|
#borrow(out)
extern "C" fn ios_ime_native_query_raw(
  handle : UInt64,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_ios_ime_native_query"

///|
#borrow(out)
extern "C" fn ios_ime_native_cleanup_state_raw(
  handle : UInt64,
  responder_handle : UInt64,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_ios_ime_native_cleanup_state"

///|
extern "C" fn ios_ime_native_dispose_raw(handle : UInt64) -> Unit = "moui_ios_ime_native_dispose"

///|
pub(all) struct IosImeHost {
  runtime : @engine.ImeHostRuntime
  mut native_handle : UInt64
  mut availability : @ime.ImeHostAvailability
  mut probe_code : Int32
  mut reason : String
  mut disposed : Bool
  mut attached : Bool
}

///|
#derive(Eq, Debug)
pub(all) struct IosImeRuntimeObservation {
  code : Int32
  json : String
}

///|
#derive(Eq, Debug)
pub(all) struct IosImeCleanupObservation {
  code : Int32
  json : String
}

///|
fn ios_ime_probe_code_and_reason() -> (Int32, String) {
  let info = Bytes::make(512, 0)
  let code = ios_ime_native_probe_raw(info, info.length())
  (code, @engine.read_nul_buffer(info))
}

///|
pub fn IosImeHost::new() -> IosImeHost {
  let runtime = @engine.create_runtime(
    @engine.ios_platform_code(),
    "ios-uikit-uitextinput",
  )
  let (probe_code, probe_reason) = ios_ime_probe_code_and_reason()
  let mut availability : @ime.ImeHostAvailability = @ime.RuntimeUnavailable
  let mut native_handle = 0UL
  let mut reason = probe_reason
  match probe_code {
    1 => {
      native_handle = ios_ime_native_create_raw()
      if native_handle == 0UL {
        availability = @ime.RuntimeUnavailable
        reason = "native UIKit UITextInput bridge allocation failed: \{probe_reason}"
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
  {
    runtime,
    native_handle,
    availability,
    probe_code,
    reason,
    disposed: false,
    attached: false,
  }
}

///|
pub fn IosImeHost::deterministic() -> IosImeHost {
  {
    runtime: @engine.create_runtime(
      @engine.ios_platform_code(),
      "ios-uikit-uitextinput",
    ),
    native_handle: 0UL,
    availability: @ime.DeterministicSeam,
    probe_code: 0,
    reason: "deterministic shared host-engine seam; no UIKit UITextInput runtime or composition observed",
    disposed: false,
    attached: false,
  }
}

///|
pub fn IosImeHost::host_name(_self : IosImeHost) -> String {
  "ios-uikit-uitextinput"
}

///|
pub fn IosImeHost::availability(self : IosImeHost) -> @ime.ImeHostAvailability {
  self.availability
}

///|
pub fn IosImeHost::probe(self : IosImeHost) -> @ime.ImeHostProbe {
  { availability: self.availability, reason: self.reason, }
}

///|
pub fn IosImeHost::probe_code(self : IosImeHost) -> Int32 {
  self.probe_code
}

///|
pub fn IosImeHost::reason(self : IosImeHost) -> String {
  self.reason
}

///|
pub fn IosImeHost::native_handle(self : IosImeHost) -> UInt64 {
  self.native_handle
}

///|
pub fn IosImeHost::attached(self : IosImeHost) -> Bool {
  self.attached
}

///|
pub fn IosImeHost::state(self : IosImeHost) -> @ime.ImeSessionState {
  self.runtime.state()
}

///|
pub fn IosImeHost::revision(self : IosImeHost) -> Int32 {
  self.runtime.revision()
}

///|
pub fn IosImeHost::report_json(self : IosImeHost) -> String {
  self.runtime.state().to_report_json()
}

///|
fn IosImeHost::is_available(self : IosImeHost) -> Bool {
  if self.disposed {
    return false
  }
  self.availability == @ime.NativeReady ||
  self.availability == @ime.DeterministicSeam
}

///|
fn IosImeHost::ensure_ready(
  self : IosImeHost,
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
fn IosImeHost::native_reason(self : IosImeHost) -> String {
  if self.native_handle == 0UL {
    return "native UIKit UITextInput bridge is not attached"
  }
  let out = Bytes::make(512, 0)
  let _ = ios_ime_native_reason_raw(self.native_handle, out, out.length())
  let message = @engine.read_nul_buffer(out)
  if message.is_empty() {
    "native UIKit UITextInput bridge rejected the request"
  } else {
    message
  }
}

///|
fn IosImeHost::unavailable_reason(self : IosImeHost, action : String) -> String {
  let detail = if self.disposed {
    "iOS UIKit UITextInput host is disposed"
  } else if self.native_handle == 0UL {
    "iOS UIKit UITextInput native bridge is not attached"
  } else if self.reason.length() > 0 {
    self.reason
  } else {
    "iOS UIKit UITextInput runtime is unavailable"
  }
  "runtime unavailable: \{action} unavailable: \{detail}"
}

///|
/// Attach a real UIKit `UIResponder` conforming to `UITextInput`. Only a
/// NativeReady host with a live bridge can attach; deterministic seams and
/// portable fallbacks reject typed rather than fabricating a UIKit responder.
pub fn IosImeHost::attach_responder(
  self : IosImeHost,
  responder_handle : UInt64,
) -> Result[Unit, @ime.ImeHostError] {
  match self.ensure_ready() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  if self.availability != @ime.NativeReady || self.native_handle == 0UL {
    return Err(
      @ime.NativeUnavailable(
        self.host_name(),
        "no native UIKit UITextInput bridge is attached",
      ),
    )
  }
  if responder_handle == 0UL {
    return Err(
      @ime.NativeUnavailable(
        self.host_name(),
        "UIKit UITextInput responder handle is zero",
      ),
    )
  }
  if self.attached {
    return Err(
      @ime.NativeRejected(
        self.host_name(),
        "UIKit UITextInput responder is already attached",
      ),
    )
  }
  let status = ios_ime_native_attach_raw(self.native_handle, responder_handle)
  if status != 0 {
    return Err(
      @ime.ime_host_error_from_native(
        self.host_name(),
        status,
        self.native_reason(),
      ),
    )
  }
  self.attached = true
  Ok(())
}

///|
/// Detach the attached UIKit responder without releasing the bridge object.
pub fn IosImeHost::detach_responder(
  self : IosImeHost,
) -> Result[Unit, @ime.ImeHostError] {
  match self.ensure_ready() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  if self.availability != @ime.NativeReady || self.native_handle == 0UL {
    return Err(
      @ime.NativeUnavailable(
        self.host_name(),
        "no native UIKit UITextInput bridge is attached",
      ),
    )
  }
  if !self.attached {
    return Err(
      @ime.NativeRejected(
        self.host_name(),
        "UIKit UITextInput responder is not attached",
      ),
    )
  }
  let status = ios_ime_native_detach_raw(self.native_handle)
  if status != 0 {
    return Err(
      @ime.ime_host_error_from_native(
        self.host_name(),
        status,
        self.native_reason(),
      ),
    )
  }
  self.attached = false
  Ok(())
}

///|
/// Create the checked-in UIKit proof responder subclass instance. It is a
/// real `UITextField` subclass conforming to `UITextInput`; creation returns
/// zero on non-iOS hosts and never fabricates a responder.
pub fn IosImeHost::create_proof_responder(self : IosImeHost) -> UInt64 {
  if self.availability != @ime.NativeReady || self.native_handle == 0UL {
    return 0UL
  }
  ios_ime_native_proof_responder_create_raw()
}

///|
pub fn IosImeHost::release_proof_responder(
  _self : IosImeHost,
  responder_handle : UInt64,
) -> Unit {
  if responder_handle != 0UL {
    ios_ime_native_proof_responder_release_raw(responder_handle)
  }
}

///|
/// Query the attached UIKit responder and bridge counters. A code of 0/1
/// carries a canonical JSON observation envelope; code 2 means the UIKit
/// runtime or bridge is unavailable.
pub fn IosImeHost::query_observation(
  self : IosImeHost,
) -> IosImeRuntimeObservation {
  if self.disposed ||
    self.native_handle == 0UL ||
    self.availability != @ime.NativeReady ||
    !self.attached {
    return {
      code: 2,
      json: self.unavailable_reason("UIKit UITextInput observation"),
    }
  }
  let out = Bytes::make(16384, 0)
  let code = ios_ime_native_query_raw(self.native_handle, out, out.length())
  { code, json: @engine.read_nul_buffer(out), }
}

///|
/// Remove the bridge registry entry, release the proof responder handle, and
/// measure retained bridge/responder counts. A code of 0 reports a clean
/// bounded cleanup JSON object, 1 reports retained objects, and 2 means cleanup
/// state could not be observed. Call `dispose` afterward to release the
/// shared engine.
pub fn IosImeHost::cleanup_state(
  self : IosImeHost,
  responder_handle : UInt64,
) -> IosImeCleanupObservation {
  if self.disposed ||
    self.native_handle == 0UL ||
    self.availability != @ime.NativeReady {
    return {
      code: 2,
      json: self.unavailable_reason("UIKit UITextInput cleanup state"),
    }
  }
  let out = Bytes::make(4096, 0)
  let code = ios_ime_native_cleanup_state_raw(
    self.native_handle,
    responder_handle,
    out,
    out.length(),
  )
  if code == 0 {
    self.native_handle = 0UL
    self.attached = false
  }
  { code, json: @engine.read_nul_buffer(out), }
}

///|
/// Check the native bridge's bounded raw callback mapping before applying the
/// event to the portable session. Deterministic seams use only the shared
/// pure-C engine validation.
fn IosImeHost::check_native_raw(
  self : IosImeHost,
  raw_code : Int32,
  flags : Int32,
  text : String,
  caret_position : Int32?,
  selected_start : Int32?,
  selected_end : Int32?,
  segment_count : Int32,
) -> Result[Unit, @ime.ImeHostError] {
  if self.availability != @ime.NativeReady {
    return Ok(())
  }
  if self.native_handle == 0UL || !self.attached {
    return Err(
      @ime.NativeUnavailable(
        self.host_name(),
        "native UIKit UITextInput bridge or responder is not attached",
      ),
    )
  }
  let caret = match caret_position {
    None => -1
    Some(value) => value
  }
  let has_caret = match caret_position {
    None => 0
    Some(_) => 1
  }
  let selected_start_value = match selected_start {
    None => -1
    Some(value) => value
  }
  let selected_end_value = match selected_end {
    None => -1
    Some(value) => value
  }
  let utf8 = @utf8.encode(text, bom=false)
  let out = Bytes::make(64, 0)
  let status = ios_ime_native_map_raw(
    self.native_handle,
    raw_code,
    flags,
    utf8,
    utf8.length(),
    text.length(),
    caret,
    has_caret,
    selected_start_value,
    selected_end_value,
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
    @engine.ios_platform_code(),
    raw_code,
    flags,
  ).label()
  if label != expected {
    return Err(
      @ime.NativeRejected(
        self.host_name(),
        "native UIKit UITextInput callback mapped to \{label} instead of \{expected}",
      ),
    )
  }
  Ok(())
}

///|
pub fn IosImeHost::dispose(self : IosImeHost) -> Unit {
  if self.disposed {
    return
  }
  if self.native_handle != 0UL {
    ios_ime_native_dispose_raw(self.native_handle)
    self.native_handle = 0UL
  }
  self.attached = false
  self.runtime.dispose()
  self.disposed = true
  self.availability = @ime.Disposed
  self.reason = "disposed"
}

///|
pub impl @ime.ImeCompositionHost for IosImeHost with fn ime_host_name(self) {
  self.host_name()
}

///|
pub impl @ime.ImeCompositionHost for IosImeHost with fn ime_host_supported(self) {
  self.is_available()
}

///|
pub impl @ime.ImeCompositionHost for IosImeHost with fn ime_host_probe(self) {
  self.probe()
}

///|
pub impl @ime.ImeCompositionHost for IosImeHost with fn ime_host_apply(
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
pub impl @ime.ImeCompositionHost for IosImeHost with fn ime_host_state(self) {
  self.runtime.state()
}

///|
pub impl @ime.ImeCompositionHost for IosImeHost with fn ime_host_revision(self) {
  self.runtime.revision()
}

///|
pub impl @ime.ImeCompositionHost for IosImeHost with fn ime_host_report_json(
  self,
) {
  self.report_json()
}

///|
pub impl @ime.ImeCompositionHost for IosImeHost with fn ime_host_reset_document(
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
pub impl @ime.ImeCompositionHost for IosImeHost with fn ime_host_set_surface_geometry(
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
pub impl @ime.ImeCompositionHost for IosImeHost with fn ime_host_anchor_to_screen(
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
    return Ok(ios_ime_rect_from_host_rect(mapped))
  }
  if self.native_handle == 0UL || !self.attached {
    return Err(
      @ime.NativeUnavailable(
        self.host_name(),
        "native UIKit UITextInput bridge or responder is not attached",
      ),
    )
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
  let status = ios_ime_native_anchor_raw(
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
        "native UIKit UITextInput anchor mapping was invalid: \{self.native_reason()}",
      ),
    )
  }
  let native_rect = @engine.decode_screen_rect_le(out)
  if native_rect != mapped {
    return Err(
      @ime.NativeRejected(
        self.host_name(),
        "native UIKit UITextInput anchor mapping disagreed with the shared engine",
      ),
    )
  }
  Ok(ios_ime_rect_from_host_rect(native_rect))
}

///|
fn ios_ime_rect_from_host_rect(rect : @engine.ImeHostRect) -> @core.Rect {
  @core.Rect::new(x=rect.x, y=rect.y, width=rect.width, height=rect.height)
}

///|
pub impl @ime.ImeCompositionHost for IosImeHost with fn ime_host_ingest_native_event(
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
pub impl @ime.ImeCompositionHost for IosImeHost with fn ime_host_ingest_raw_event(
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
      text,
      caret_position,
      selected_start,
      selected_end,
      segments.length(),
    ) {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  self.runtime.ingest_raw_event(
    @engine.ios_platform_code(),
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
pub impl @ime.ImeCompositionHost for IosImeHost with fn ime_host_dispose(self) {
  self.dispose()
}
