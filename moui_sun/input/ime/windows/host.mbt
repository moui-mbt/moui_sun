///|
/// Windows IMM32/WndProc IME host adapter.
///
/// `new()` probes for the system `imm32.dll` and `user32.dll`, then allocates
/// the checked-in C++ IMM32 bridge when linked on Windows. `NativeReady` only
/// means the bridge was allocated; it never claims an HWND, input-method
/// session, composition, or candidate UI rendering. `deterministic()` runs the
/// same portable session contract over the shared pure-C host engine without
/// loading Win32 libraries.

///|
/// FFI bindings to the Windows IME bridge C ABI.
#borrow(out)
extern "C" fn windows_ime_native_probe_raw(
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_windows_ime_native_probe"

///|
extern "C" fn windows_ime_native_create_raw() -> UInt64 = "moui_windows_ime_native_create"

///|
extern "C" fn windows_ime_native_attach_raw(
  handle : UInt64,
  hwnd : UInt64,
) -> Int32 = "moui_windows_ime_native_attach"

///|
#borrow(out)
extern "C" fn windows_ime_native_dispatch_raw(
  handle : UInt64,
  hwnd : UInt64,
  message : UInt32,
  wparam : UInt64,
  lparam : Int64,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_windows_ime_native_dispatch"

///|
#borrow(out)
extern "C" fn windows_ime_native_map_raw(
  handle : UInt64,
  raw_code : Int32,
  flags : Int32,
  text_length : Int32,
  caret_position : Int32,
  has_caret : Int32,
  segment_count : Int32,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_windows_ime_native_map_raw"

///|
#borrow(out)
extern "C" fn windows_ime_native_anchor_raw(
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
) -> Int32 = "moui_windows_ime_native_anchor"

///|
#borrow(out)
extern "C" fn windows_ime_native_reason_raw(
  handle : UInt64,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_windows_ime_native_reason"

///|
extern "C" fn windows_ime_native_dispose_raw(handle : UInt64) -> Unit = "moui_windows_ime_native_dispose"

///|
pub(all) struct WindowsImeHost {
  runtime : @engine.ImeHostRuntime
  mut native_handle : UInt64
  mut availability : @ime.ImeHostAvailability
  mut probe_code : Int32
  mut reason : String
  mut disposed : Bool
}

///|
fn windows_ime_probe_code_and_reason() -> (Int32, String) {
  let info = Bytes::make(512, 0)
  let code = windows_ime_native_probe_raw(info, info.length())
  (code, @engine.read_nul_buffer(info))
}

///|
pub fn WindowsImeHost::new() -> WindowsImeHost {
  let runtime = @engine.create_runtime(
    @engine.windows_platform_code(),
    "windows-imm32",
  )
  let (probe_code, probe_reason) = windows_ime_probe_code_and_reason()
  let mut availability : @ime.ImeHostAvailability = @ime.RuntimeUnavailable
  let mut native_handle = 0UL
  let mut reason = probe_reason
  match probe_code {
    1 => {
      native_handle = windows_ime_native_create_raw()
      if native_handle == 0UL {
        availability = @ime.RuntimeUnavailable
        reason = "native IMM32 bridge allocation failed: \{probe_reason}"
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
pub fn WindowsImeHost::deterministic() -> WindowsImeHost {
  {
    runtime: @engine.create_runtime(
      @engine.windows_platform_code(),
      "windows-imm32",
    ),
    native_handle: 0UL,
    availability: @ime.DeterministicSeam,
    probe_code: 0,
    reason: "deterministic shared host-engine seam; no Win32 IMM32 HWND, input-method session, or composition observed",
    disposed: false,
  }
}

///|
pub fn WindowsImeHost::host_name(_self : WindowsImeHost) -> String {
  "windows-imm32"
}

///|
pub fn WindowsImeHost::availability(
  self : WindowsImeHost,
) -> @ime.ImeHostAvailability {
  self.availability
}

///|
pub fn WindowsImeHost::probe(self : WindowsImeHost) -> @ime.ImeHostProbe {
  { availability: self.availability, reason: self.reason, }
}

///|
pub fn WindowsImeHost::probe_code(self : WindowsImeHost) -> Int32 {
  self.probe_code
}

///|
pub fn WindowsImeHost::reason(self : WindowsImeHost) -> String {
  self.reason
}

///|
pub fn WindowsImeHost::native_handle(self : WindowsImeHost) -> UInt64 {
  self.native_handle
}

///|
pub fn WindowsImeHost::state(self : WindowsImeHost) -> @ime.ImeSessionState {
  self.runtime.state()
}

///|
pub fn WindowsImeHost::revision(self : WindowsImeHost) -> Int32 {
  self.runtime.revision()
}

///|
pub fn WindowsImeHost::report_json(self : WindowsImeHost) -> String {
  self.runtime.state().to_report_json()
}

///|
fn WindowsImeHost::is_available(self : WindowsImeHost) -> Bool {
  if self.disposed {
    return false
  }
  self.availability == @ime.NativeReady ||
  self.availability == @ime.DeterministicSeam
}

///|
fn WindowsImeHost::ensure_ready(
  self : WindowsImeHost,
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
fn WindowsImeHost::ensure_native_bridge(
  self : WindowsImeHost,
) -> Result[Unit, @ime.ImeHostError] {
  match self.ensure_ready() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  if self.availability != @ime.NativeReady || self.native_handle == 0UL {
    return Err(
      @ime.NativeUnavailable(
        self.host_name(),
        "native Windows IMM32 bridge is not linked into this build",
      ),
    )
  }
  Ok(())
}

///|
fn WindowsImeHost::native_reason(self : WindowsImeHost) -> String {
  if self.native_handle == 0UL {
    return "native Windows IMM32 bridge is not attached"
  }
  let out = Bytes::make(512, 0)
  let _ = windows_ime_native_reason_raw(self.native_handle, out, out.length())
  let message = @engine.read_nul_buffer(out)
  if message.is_empty() {
    "native Windows IMM32 bridge rejected the request"
  } else {
    message
  }
}

///|
fn windows_ime_event_kind(label : String) -> @ime.ImePlatformEventKind {
  match label {
    "start" => @ime.Start
    "update" => @ime.Update
    "commit" => @ime.Commit
    "cancel" => @ime.Cancel
    "end-composition" => @ime.EndComposition
    "selected-range" => @ime.SelectedRange
    "anchor" => @ime.Anchor
    _ => @ime.Unknown
  }
}

///|
/// Attach an HWND through `ImmGetContext`. Only a linked native bridge can do
/// this; deterministic seams and portable fallbacks reject with typed errors.
pub fn WindowsImeHost::attach_window(
  self : WindowsImeHost,
  hwnd : UInt64,
) -> Result[Unit, @ime.ImeHostError] {
  match self.ensure_native_bridge() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  let status = windows_ime_native_attach_raw(self.native_handle, hwnd)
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
/// Forward one bounded Win32 WndProc IME message through the native bridge.
/// The bridge reads composition strings and cursor positions using IMM32 and
/// returns the normalized event kind; it does not mutate the portable session
/// because no composition text is returned over this boundary.
pub fn WindowsImeHost::dispatch_message(
  self : WindowsImeHost,
  hwnd : UInt64,
  message : UInt32,
  wparam : UInt64,
  lparam : Int64,
) -> Result[@ime.ImePlatformEventKind, @ime.ImeHostError] {
  match self.ensure_native_bridge() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  let out = Bytes::make(64, 0)
  let status = windows_ime_native_dispatch_raw(
    self.native_handle,
    hwnd,
    message,
    wparam,
    lparam,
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
  let kind = windows_ime_event_kind(@engine.read_nul_buffer(out))
  if kind is Unknown {
    return Err(
      @ime.NativeRejected(
        self.host_name(),
        "native Win32 IM message mapped to an unknown normalized event",
      ),
    )
  }
  Ok(kind)
}

///|
/// Check the native bridge's bounded raw callback mapping before applying the
/// event to the portable session. Deterministic seams use only the shared
/// pure-C engine validation.
fn WindowsImeHost::check_native_raw(
  self : WindowsImeHost,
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
        "native Windows IMM32 bridge is not attached",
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
  let status = windows_ime_native_map_raw(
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
    @engine.windows_platform_code(),
    raw_code,
    flags,
  ).label()
  if label != expected {
    return Err(
      @ime.NativeRejected(
        self.host_name(),
        "native Win32 IM callback mapped to \{label} instead of \{expected}",
      ),
    )
  }
  Ok(())
}

///|
pub fn WindowsImeHost::dispose(self : WindowsImeHost) -> Unit {
  if self.disposed {
    return
  }
  if self.native_handle != 0UL {
    windows_ime_native_dispose_raw(self.native_handle)
    self.native_handle = 0UL
  }
  self.runtime.dispose()
  self.disposed = true
  self.availability = @ime.Disposed
  self.reason = "disposed"
}

///|
pub impl @ime.ImeCompositionHost for WindowsImeHost with fn ime_host_name(self) {
  self.host_name()
}

///|
pub impl @ime.ImeCompositionHost for WindowsImeHost with fn ime_host_supported(
  self,
) {
  self.is_available()
}

///|
pub impl @ime.ImeCompositionHost for WindowsImeHost with fn ime_host_probe(self) {
  self.probe()
}

///|
pub impl @ime.ImeCompositionHost for WindowsImeHost with fn ime_host_apply(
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
pub impl @ime.ImeCompositionHost for WindowsImeHost with fn ime_host_state(self) {
  self.runtime.state()
}

///|
pub impl @ime.ImeCompositionHost for WindowsImeHost with fn ime_host_revision(
  self,
) {
  self.runtime.revision()
}

///|
pub impl @ime.ImeCompositionHost for WindowsImeHost with fn ime_host_report_json(
  self,
) {
  self.report_json()
}

///|
pub impl @ime.ImeCompositionHost for WindowsImeHost with fn ime_host_reset_document(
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
pub impl @ime.ImeCompositionHost for WindowsImeHost with fn ime_host_set_surface_geometry(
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
pub impl @ime.ImeCompositionHost for WindowsImeHost with fn ime_host_anchor_to_screen(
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
    return Ok(windows_ime_rect_from_host_rect(mapped))
  }
  if self.native_handle == 0UL {
    return Err(
      @ime.NativeUnavailable(
        self.host_name(),
        "native Windows IMM32 bridge is not attached",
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
  let status = windows_ime_native_anchor_raw(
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
        "native Win32 candidate-window anchor mapping was invalid: \{self.native_reason()}",
      ),
    )
  }
  let native_rect = @engine.decode_screen_rect_le(out)
  if native_rect != mapped {
    return Err(
      @ime.NativeRejected(
        self.host_name(),
        "native Win32 candidate-window anchor mapping disagreed with the shared engine",
      ),
    )
  }
  Ok(windows_ime_rect_from_host_rect(native_rect))
}

///|
fn windows_ime_rect_from_host_rect(
  rect : @engine.ImeHostRect,
) -> @geometry.Rect {
  @geometry.Rect::new(x=rect.x, y=rect.y, width=rect.width, height=rect.height)
}

///|
pub impl @ime.ImeCompositionHost for WindowsImeHost with fn ime_host_ingest_native_event(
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
pub impl @ime.ImeCompositionHost for WindowsImeHost with fn ime_host_ingest_raw_event(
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
    @engine.windows_platform_code(),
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
pub impl @ime.ImeCompositionHost for WindowsImeHost with fn ime_host_dispose(
  self,
) {
  self.dispose()
}
