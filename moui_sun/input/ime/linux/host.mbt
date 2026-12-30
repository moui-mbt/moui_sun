///|
/// Linux GTK3 IM context IME host adapter.
///
/// `new()` probes the linked GTK3 IM context runtime and allocates the
/// checked-in C bridge when GTK is available. `NativeReady` only means the
/// bridge was allocated; it never claims a display session, input-method
/// session, composition, or candidate UI rendering. `deterministic()` runs the
/// same portable session contract over the shared pure-C host engine without
/// loading GTK or GLib.

///|
/// FFI bindings to the Linux GTK IME bridge C ABI.
#borrow(out)
extern "C" fn linux_ime_native_probe_raw(
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_linux_ime_native_probe"

///|
extern "C" fn linux_ime_native_create_raw() -> UInt64 = "moui_linux_ime_native_create"

///|
#borrow(out)
extern "C" fn linux_ime_native_map_raw(
  handle : UInt64,
  raw_code : Int32,
  flags : Int32,
  text_length : Int32,
  caret_position : Int32,
  has_caret : Int32,
  segment_count : Int32,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_linux_ime_native_map_raw"

///|
#borrow(out)
extern "C" fn linux_ime_native_reset_raw(
  handle : UInt64,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_linux_ime_native_reset"

///|
#borrow(out)
extern "C" fn linux_ime_native_anchor_raw(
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
) -> Int32 = "moui_linux_ime_native_anchor"

///|
extern "C" fn linux_ime_native_set_cursor_location_raw(
  handle : UInt64,
  x : Double,
  y : Double,
  width : Double,
  height : Double,
) -> Int32 = "moui_linux_ime_native_set_cursor_location"

///|
#borrow(out)
extern "C" fn linux_ime_native_gtk_anchor_raw(
  handle : UInt64,
  surface_x : Double,
  surface_y : Double,
  surface_height : Double,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_linux_ime_native_gtk_anchor"

///|
#borrow(out)
extern "C" fn linux_ime_native_reason_raw(
  handle : UInt64,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_linux_ime_native_reason"

///|
extern "C" fn linux_ime_native_dispose_raw(handle : UInt64) -> Unit = "moui_linux_ime_native_dispose"

///|
/// Typed result of the GTK cursor-location candidate anchor route. Absent and
/// invalid results never invent rectangle coordinates.
#derive(Eq, Debug)
pub(all) struct LinuxGtkCursorAnchor {
  status_code : Int32
  rect : @engine.ImeHostRect?
  reason : String
}

///|
pub(all) struct LinuxImeHost {
  runtime : @engine.ImeHostRuntime
  mut native_handle : UInt64
  mut availability : @ime.ImeHostAvailability
  mut probe_code : Int32
  mut reason : String
  mut disposed : Bool
}

///|
fn linux_ime_probe_code_and_reason() -> (Int32, String) {
  let info = Bytes::make(512, 0)
  let code = linux_ime_native_probe_raw(info, info.length())
  (code, @engine.read_nul_buffer(info))
}

///|
pub fn LinuxImeHost::new() -> LinuxImeHost {
  let runtime = @engine.create_runtime(
    @engine.linux_platform_code(),
    "linux-gtk-im-context",
  )
  let (probe_code, probe_reason) = linux_ime_probe_code_and_reason()
  let mut availability : @ime.ImeHostAvailability = @ime.RuntimeUnavailable
  let mut native_handle = 0UL
  let mut reason = probe_reason
  match probe_code {
    1 => {
      native_handle = linux_ime_native_create_raw()
      if native_handle == 0UL {
        availability = @ime.RuntimeUnavailable
        reason = "native GTK IM context bridge allocation failed: \{probe_reason}"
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
pub fn LinuxImeHost::deterministic() -> LinuxImeHost {
  {
    runtime: @engine.create_runtime(
      @engine.linux_platform_code(),
      "linux-gtk-im-context",
    ),
    native_handle: 0UL,
    availability: @ime.DeterministicSeam,
    probe_code: 0,
    reason: "deterministic shared host-engine seam; no GTK display, input-method session, or composition observed",
    disposed: false,
  }
}

///|
pub fn LinuxImeHost::host_name(_self : LinuxImeHost) -> String {
  "linux-gtk-im-context"
}

///|
pub fn LinuxImeHost::availability(
  self : LinuxImeHost,
) -> @ime.ImeHostAvailability {
  self.availability
}

///|
pub fn LinuxImeHost::probe(self : LinuxImeHost) -> @ime.ImeHostProbe {
  { availability: self.availability, reason: self.reason, }
}

///|
pub fn LinuxImeHost::probe_code(self : LinuxImeHost) -> Int32 {
  self.probe_code
}

///|
pub fn LinuxImeHost::reason(self : LinuxImeHost) -> String {
  self.reason
}

///|
pub fn LinuxImeHost::native_handle(self : LinuxImeHost) -> UInt64 {
  self.native_handle
}

///|
pub fn LinuxImeHost::state(self : LinuxImeHost) -> @ime.ImeSessionState {
  self.runtime.state()
}

///|
pub fn LinuxImeHost::revision(self : LinuxImeHost) -> Int32 {
  self.runtime.revision()
}

///|
pub fn LinuxImeHost::report_json(self : LinuxImeHost) -> String {
  self.runtime.state().to_report_json()
}

///|
fn LinuxImeHost::is_available(self : LinuxImeHost) -> Bool {
  if self.disposed {
    return false
  }
  self.availability == @ime.NativeReady ||
  self.availability == @ime.DeterministicSeam
}

///|
fn LinuxImeHost::ensure_ready(
  self : LinuxImeHost,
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
fn LinuxImeHost::ensure_native_bridge(
  self : LinuxImeHost,
) -> Result[Unit, @ime.ImeHostError] {
  match self.ensure_ready() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  if self.availability != @ime.NativeReady || self.native_handle == 0UL {
    return Err(
      @ime.NativeUnavailable(
        self.host_name(),
        "native Linux GTK IM context bridge is not linked into this build",
      ),
    )
  }
  Ok(())
}

///|
fn LinuxImeHost::native_reason(self : LinuxImeHost) -> String {
  if self.native_handle == 0UL {
    return "native Linux GTK IM context bridge is not attached"
  }
  let out = Bytes::make(512, 0)
  let _ = linux_ime_native_reason_raw(self.native_handle, out, out.length())
  let message = @engine.read_nul_buffer(out)
  if message.is_empty() {
    "native Linux GTK IM context bridge rejected the request"
  } else {
    message
  }
}

///|
/// Supply renderer caret geometry to GTK through
/// `gtk_im_context_set_cursor_location`. GTK3 exposes no cursor-location
/// getter, so the bounded bridge records the supplied rectangle for later
/// anchor mapping without inventing coordinates.
pub fn LinuxImeHost::gtk_set_cursor_location(
  self : LinuxImeHost,
  x : Double,
  y : Double,
  width : Double,
  height : Double,
) -> Result[Unit, @ime.ImeHostError] {
  match self.ensure_native_bridge() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  let status = linux_ime_native_set_cursor_location_raw(
    self.native_handle,
    x,
    y,
    width,
    height,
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
  Ok(())
}

///|
/// Map the cursor-location rectangle previously supplied to GTK into a typed
/// candidate anchor. No supplied geometry yields typed absent; malformed
/// surface geometry yields typed invalid. This does not claim candidate UI
/// rendering occurred.
pub fn LinuxImeHost::gtk_cursor_anchor(
  self : LinuxImeHost,
  surface_x : Double,
  surface_y : Double,
  surface_height : Double,
) -> Result[LinuxGtkCursorAnchor, @ime.ImeHostError] {
  match self.ensure_native_bridge() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  let surface_status = @engine.validate_surface(
    surface_x, surface_y, surface_height,
  )
  if surface_status != 0 {
    return Err(@engine.host_error_from_status(self.host_name(), surface_status))
  }
  let out = Bytes::make(32, 0)
  let status = linux_ime_native_gtk_anchor_raw(
    self.native_handle,
    surface_x,
    surface_y,
    surface_height,
    out,
    out.length(),
  )
  match status {
    0 => Ok({ status_code: 0, rect: None, reason: self.native_reason(), })
    1 =>
      Ok({
        status_code: 1,
        rect: Some(@engine.decode_screen_rect_le(out)),
        reason: "",
      })
    2 => Ok({ status_code: 2, rect: None, reason: self.native_reason(), })
    _ =>
      Err(
        @ime.NativeRejected(
          self.host_name(),
          "native GTK cursor anchor returned unknown anchor status \{status}",
        ),
      )
  }
}

///|
/// Check the native bridge's bounded raw callback mapping before applying the
/// event to the portable session. GTK reset is invoked for the cancel code.
fn LinuxImeHost::check_native_raw(
  self : LinuxImeHost,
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
        "native Linux GTK IM context bridge is not attached",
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
  let status = linux_ime_native_map_raw(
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
    @engine.linux_platform_code(),
    raw_code,
    flags,
  ).label()
  if label != expected {
    return Err(
      @ime.NativeRejected(
        self.host_name(),
        "native GTK callback mapped to \{label} instead of \{expected}",
      ),
    )
  }
  if raw_code == @engine.linux_raw_cancel() {
    let reset_out = Bytes::make(64, 0)
    let reset_status = linux_ime_native_reset_raw(
      self.native_handle,
      reset_out,
      reset_out.length(),
    )
    if reset_status != 0 {
      return Err(
        @ime.ime_host_error_from_native(
          self.host_name(),
          reset_status,
          self.native_reason(),
        ),
      )
    }
    if @engine.read_nul_buffer(reset_out) != "cancel" {
      return Err(
        @ime.NativeRejected(
          self.host_name(),
          "gtk_im_context_reset() did not map to a cancel event",
        ),
      )
    }
  }
  Ok(())
}

///|
pub fn LinuxImeHost::dispose(self : LinuxImeHost) -> Unit {
  if self.disposed {
    return
  }
  if self.native_handle != 0UL {
    linux_ime_native_dispose_raw(self.native_handle)
    self.native_handle = 0UL
  }
  self.runtime.dispose()
  self.disposed = true
  self.availability = @ime.Disposed
  self.reason = "disposed"
}

///|
pub impl @ime.ImeCompositionHost for LinuxImeHost with fn ime_host_name(self) {
  self.host_name()
}

///|
pub impl @ime.ImeCompositionHost for LinuxImeHost with fn ime_host_supported(
  self,
) {
  self.is_available()
}

///|
pub impl @ime.ImeCompositionHost for LinuxImeHost with fn ime_host_probe(self) {
  self.probe()
}

///|
pub impl @ime.ImeCompositionHost for LinuxImeHost with fn ime_host_apply(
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
pub impl @ime.ImeCompositionHost for LinuxImeHost with fn ime_host_state(self) {
  self.runtime.state()
}

///|
pub impl @ime.ImeCompositionHost for LinuxImeHost with fn ime_host_revision(
  self,
) {
  self.runtime.revision()
}

///|
pub impl @ime.ImeCompositionHost for LinuxImeHost with fn ime_host_report_json(
  self,
) {
  self.report_json()
}

///|
pub impl @ime.ImeCompositionHost for LinuxImeHost with fn ime_host_reset_document(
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
pub impl @ime.ImeCompositionHost for LinuxImeHost with fn ime_host_set_surface_geometry(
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
pub impl @ime.ImeCompositionHost for LinuxImeHost with fn ime_host_anchor_to_screen(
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
    return Ok(linux_ime_rect_from_host_rect(mapped))
  }
  if self.native_handle == 0UL {
    return Err(
      @ime.NativeUnavailable(
        self.host_name(),
        "native Linux GTK IM context bridge is not attached",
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
  let status = linux_ime_native_anchor_raw(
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
        "native GTK candidate anchor mapping was invalid: \{self.native_reason()}",
      ),
    )
  }
  let native_rect = @engine.decode_screen_rect_le(out)
  if native_rect != mapped {
    return Err(
      @ime.NativeRejected(
        self.host_name(),
        "native GTK candidate anchor mapping disagreed with the shared engine",
      ),
    )
  }
  Ok(linux_ime_rect_from_host_rect(native_rect))
}

///|
fn linux_ime_rect_from_host_rect(rect : @engine.ImeHostRect) -> @geometry.Rect {
  @geometry.Rect::new(x=rect.x, y=rect.y, width=rect.width, height=rect.height)
}

///|
pub impl @ime.ImeCompositionHost for LinuxImeHost with fn ime_host_ingest_native_event(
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
pub impl @ime.ImeCompositionHost for LinuxImeHost with fn ime_host_ingest_raw_event(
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
    @engine.linux_platform_code(),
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
pub impl @ime.ImeCompositionHost for LinuxImeHost with fn ime_host_dispose(self) {
  self.dispose()
}
