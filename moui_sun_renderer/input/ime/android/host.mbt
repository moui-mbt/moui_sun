///|
/// Android `InputConnection` IME host adapter.
///
/// `new()` probes the Android framework classes and JNI runtime and allocates
/// the checked-in C/JNI bridge when the probe succeeds. `NativeReady` means
/// only that the class/JNI probe succeeded and bridge allocation completed;
/// it never claims a system keyboard IME, external input-method session,
/// candidate-window rendering, or composition observation. `deterministic()`
/// exercises the same shared portable session contract over the pure-C host
/// engine without claiming Android runtime evidence.

///|
/// FFI bindings to the Android InputConnection bridge C ABI.
#borrow(out)
extern "C" fn android_ime_native_probe_raw(
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_android_ime_native_probe"

///|
extern "C" fn android_ime_native_create_raw() -> UInt64 = "moui_android_ime_native_create"

///|
#borrow(out)
extern "C" fn android_ime_native_attach_raw(
  handle : UInt64,
  initial_selection_start : Int32,
  initial_selection_end : Int32,
  input_type : Int32,
  ime_options : Int32,
  text_length : Int32,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_android_ime_native_attach"

///|
#borrow(out)
extern "C" fn android_ime_native_detach_raw(
  handle : UInt64,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_android_ime_native_detach"

///|
#borrow(out)
extern "C" fn android_ime_native_map_raw(
  handle : UInt64,
  raw_code : Int32,
  flags : Int32,
  text_length : Int32,
  caret_position : Int32,
  has_caret : Int32,
  segment_count : Int32,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_android_ime_native_map_raw"

///|
#borrow(out)
extern "C" fn android_ime_native_apply_raw(
  handle : UInt64,
  revision : Int32,
  raw_code : Int32,
  flags : Int32,
  text_length : Int32,
  caret_position : Int32,
  has_caret : Int32,
  selected_start : Int32,
  selected_end : Int32,
  segment_count : Int32,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_android_ime_native_apply"

///|
#borrow(out)
extern "C" fn android_ime_native_query_raw(
  handle : UInt64,
  revision : Int32,
  raw_code : Int32,
  requested_length : Int32,
  selection_start : Int32,
  selection_end : Int32,
  cursor_caps_mode : Int32,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_android_ime_native_query"

///|
#borrow(out)
extern "C" fn android_ime_native_validate_range_raw(
  handle : UInt64,
  start : Int32,
  end : Int32,
  preedit_length : Int32,
  buffer_length : Int32,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_android_ime_native_validate_range"

///|
extern "C" fn android_ime_native_revision_raw(handle : UInt64) -> Int32 = "moui_android_ime_native_revision"

///|
extern "C" fn android_ime_native_active_raw(handle : UInt64) -> Int32 = "moui_android_ime_native_active"

///|
#borrow(out)
extern "C" fn android_ime_native_anchor_raw(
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
) -> Int32 = "moui_android_ime_native_anchor"

///|
#borrow(out)
extern "C" fn android_ime_native_reason_raw(
  handle : UInt64,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_android_ime_native_reason"

///|
extern "C" fn android_ime_native_dispose_raw(handle : UInt64) -> Unit = "moui_android_ime_native_dispose"

///|
extern "C" fn android_ime_native_retained_handles_raw() -> Int32 = "moui_android_ime_native_retained_handles"

///|
/// Bounded EditorInfo facts supplied when attaching an Android input surface.
#derive(Eq, Debug)
pub(all) struct AndroidEditorInfoFacts {
  initial_selection_start : Int32
  initial_selection_end : Int32
  input_type : Int32
  ime_options : Int32
  text_length : Int32
}

///|
pub fn AndroidEditorInfoFacts::new(
  initial_selection_start~ : Int32,
  initial_selection_end~ : Int32,
  input_type~ : Int32,
  ime_options~ : Int32,
  text_length~ : Int32,
) -> AndroidEditorInfoFacts {
  {
    initial_selection_start,
    initial_selection_end,
    input_type,
    ime_options,
    text_length,
  }
}

///|
/// Query outcome over the shared session state. `NativeReady` query calls only
/// validate the Android InputConnection query route; the returned slice is
/// derived from the shared portable session, not a system IME observation.
/// The Android Java bridge returns the real InputConnection query result.
#derive(Eq, Debug)
pub(all) struct AndroidCursorQuery {
  status_code : Int32
  text : String
  reason : String
}

///|
/// Probe-supplied anchor mapping outcome. Android
/// `InputConnection` exposes no UIKit-style geometry query, so a present anchor
/// exists only when the bounded probe supplies explicit rectangles. Absent is a
/// typed outcome and never invents coordinates.
#derive(Eq, Debug)
pub(all) struct AndroidProbeAnchor {
  status_code : Int32
  rect : @engine.ImeHostRect?
  reason : String
}

///|
pub(all) struct AndroidImeHost {
  runtime : @engine.ImeHostRuntime
  mut native_handle : UInt64
  mut availability : @ime.ImeHostAvailability
  mut probe_code : Int32
  mut reason : String
  mut disposed : Bool
  mut native_attached : Bool
  mut editor_info : AndroidEditorInfoFacts?
}

///|
fn android_ime_probe_code_and_reason() -> (Int32, String) {
  let info = Bytes::make(512, 0)
  let code = android_ime_native_probe_raw(info, info.length())
  (code, @engine.read_nul_buffer(info))
}

///|
pub fn AndroidImeHost::new() -> AndroidImeHost {
  let runtime = @engine.create_runtime(
    @engine.android_platform_code(),
    "android-inputconnection",
  )
  let (probe_code, probe_reason) = android_ime_probe_code_and_reason()
  let mut availability : @ime.ImeHostAvailability = @ime.RuntimeUnavailable
  let mut native_handle = 0UL
  let mut reason = probe_reason
  match probe_code {
    1 => {
      native_handle = android_ime_native_create_raw()
      if native_handle == 0UL {
        availability = @ime.RuntimeUnavailable
        reason = "native Android InputConnection bridge allocation failed: \{probe_reason}"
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
    native_attached: false,
    editor_info: None,
  }
}

///|
pub fn AndroidImeHost::deterministic() -> AndroidImeHost {
  {
    runtime: @engine.create_runtime(
      @engine.android_platform_code(),
      "android-inputconnection",
    ),
    native_handle: 0UL,
    availability: @ime.DeterministicSeam,
    probe_code: 0,
    reason: "deterministic shared host-engine seam; no Android framework, JNI runtime, InputConnection, or composition observed",
    disposed: false,
    native_attached: false,
    editor_info: None,
  }
}

///|
pub fn AndroidImeHost::host_name(_self : AndroidImeHost) -> String {
  "android-inputconnection"
}

///|
pub fn AndroidImeHost::availability(
  self : AndroidImeHost,
) -> @ime.ImeHostAvailability {
  self.availability
}

///|
pub fn AndroidImeHost::probe(self : AndroidImeHost) -> @ime.ImeHostProbe {
  { availability: self.availability, reason: self.reason, }
}

///|
pub fn AndroidImeHost::probe_code(self : AndroidImeHost) -> Int32 {
  self.probe_code
}

///|
pub fn AndroidImeHost::reason(self : AndroidImeHost) -> String {
  self.reason
}

///|
pub fn AndroidImeHost::native_handle(self : AndroidImeHost) -> UInt64 {
  self.native_handle
}

///|
pub fn AndroidImeHost::native_attached(self : AndroidImeHost) -> Bool {
  self.native_attached
}

///|
pub fn AndroidImeHost::editor_info(
  self : AndroidImeHost,
) -> AndroidEditorInfoFacts? {
  self.editor_info
}

///|
pub fn AndroidImeHost::state(self : AndroidImeHost) -> @ime.ImeSessionState {
  self.runtime.state()
}

///|
pub fn AndroidImeHost::revision(self : AndroidImeHost) -> Int32 {
  self.runtime.revision()
}

///|
pub fn AndroidImeHost::report_json(self : AndroidImeHost) -> String {
  self.runtime.state().to_report_json()
}

///|
pub fn AndroidImeHost::retained_handles(_self : AndroidImeHost) -> Int32 {
  android_ime_native_retained_handles_raw()
}

///|
fn AndroidImeHost::is_available(self : AndroidImeHost) -> Bool {
  if self.disposed {
    return false
  }
  self.availability == @ime.NativeReady ||
  self.availability == @ime.DeterministicSeam
}

///|
fn AndroidImeHost::ensure_ready(
  self : AndroidImeHost,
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
fn AndroidImeHost::ensure_native_bridge(
  self : AndroidImeHost,
) -> Result[Unit, @ime.ImeHostError] {
  match self.ensure_ready() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  if self.availability != @ime.NativeReady || self.native_handle == 0UL {
    return Err(
      @ime.NativeUnavailable(
        self.host_name(),
        "native Android InputConnection bridge is not linked into this build",
      ),
    )
  }
  if !self.native_attached {
    return Err(
      @ime.NativeUnavailable(
        self.host_name(),
        "native Android InputConnection bridge is not attached",
      ),
    )
  }
  Ok(())
}

///|
fn AndroidImeHost::native_reason(self : AndroidImeHost) -> String {
  if self.native_handle == 0UL {
    return "native Android InputConnection bridge is not attached"
  }
  let out = Bytes::make(512, 0)
  let _ = android_ime_native_reason_raw(self.native_handle, out, out.length())
  let message = @engine.read_nul_buffer(out)
  if message.is_empty() {
    "native Android InputConnection bridge rejected the request"
  } else {
    message
  }
}

///|
fn AndroidImeHost::native_status_error(
  self : AndroidImeHost,
  status : Int32,
) -> @ime.ImeHostError {
  @ime.ime_host_error_from_native(
    self.host_name(),
    status,
    self.native_reason(),
  )
}

///|
fn AndroidImeHost::validate_editor_info(
  start : Int32,
  end : Int32,
  input_type : Int32,
  ime_options : Int32,
  text_length : Int32,
) -> Result[Unit, @ime.ImeHostError] {
  if text_length < 0 ||
    text_length > @ime.ImeLimits::default().max_buffer_length {
    return Err(
      @ime.NativeLimit(
        "android-inputconnection",
        "buffer-too-large",
        "Android document length \{text_length} exceeds the bounded buffer limit",
      ),
    )
  }
  if start < 0 || end < start || end > text_length {
    return Err(
      @ime.NativeLimit(
        "android-inputconnection",
        "invalid-range",
        "initial selection [\{start}, \{end}) is invalid for length \{text_length}",
      ),
    )
  }
  if input_type < 0 || ime_options < 0 {
    return Err(
      @ime.NativeRejected(
        "android-inputconnection", "EditorInfo inputType and imeOptions must be non-negative bit fields",
      ),
    )
  }
  Ok(())
}

///|
/// Attach an EditorInfo snapshot and initial document to the Android bridge.
/// In Android-native builds this validates through the JNI/C bridge; the
/// deterministic seam applies the same bounded checks over the shared session.
pub fn AndroidImeHost::attach(
  self : AndroidImeHost,
  text : String,
  initial_selection_start : Int32,
  initial_selection_end : Int32,
  input_type : Int32,
  ime_options : Int32,
) -> Result[AndroidEditorInfoFacts, @ime.ImeHostError] {
  match self.ensure_ready() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  if self.native_attached || self.editor_info is Some(_) {
    return Err(
      @ime.NativeRejected(
        self.host_name(),
        "Android InputConnection bridge is already attached",
      ),
    )
  }
  let text_length = text.length()
  match
    AndroidImeHost::validate_editor_info(
      initial_selection_start, initial_selection_end, input_type, ime_options, text_length,
    ) {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  let facts = AndroidEditorInfoFacts::new(
    initial_selection_start~,
    initial_selection_end~,
    input_type~,
    ime_options~,
    text_length~,
  )
  let selection = @core.TextRange::new(
    start=initial_selection_start,
    end=initial_selection_end,
  )
  match
    self.runtime.reset_document(
      text,
      initial_selection_start,
      selection,
      @ime.ImeLimits::default(),
    ) {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  if self.availability == @ime.NativeReady {
    if self.native_handle == 0UL {
      return Err(
        @ime.NativeUnavailable(
          self.host_name(),
          "native Android InputConnection bridge is not allocated",
        ),
      )
    }
    if self.native_attached {
      return Err(
        @ime.NativeRejected(
          self.host_name(),
          "native Android InputConnection bridge is already attached",
        ),
      )
    }
    let out = Bytes::make(512, 0)
    let status = android_ime_native_attach_raw(
      self.native_handle,
      initial_selection_start,
      initial_selection_end,
      input_type,
      ime_options,
      text_length,
      out,
      out.length(),
    )
    if status != 0 {
      return Err(self.native_status_error(status))
    }
    self.native_attached = true
  }
  self.editor_info = Some(facts)
  Ok(facts)
}

///|
/// Detach the bounded bridge surface without disposing the adapter handle.
pub fn AndroidImeHost::detach(
  self : AndroidImeHost,
) -> Result[Unit, @ime.ImeHostError] {
  match self.ensure_ready() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  if self.editor_info is None && !self.native_attached {
    return Err(
      @ime.NativeUnavailable(
        self.host_name(),
        "Android InputConnection bridge is already detached",
      ),
    )
  }
  if self.availability == @ime.NativeReady {
    if self.native_handle == 0UL {
      return Err(
        @ime.NativeUnavailable(
          self.host_name(),
          "native Android InputConnection bridge is not allocated",
        ),
      )
    }
    if !self.native_attached {
      return Err(
        @ime.NativeUnavailable(
          self.host_name(),
          "native Android InputConnection bridge is already detached",
        ),
      )
    }
    let out = Bytes::make(512, 0)
    let status = android_ime_native_detach_raw(
      self.native_handle,
      out,
      out.length(),
    )
    if status != 0 {
      return Err(self.native_status_error(status))
    }
    self.native_attached = false
  }
  self.editor_info = None
  Ok(())
}

///|
fn AndroidImeHost::native_apply(
  self : AndroidImeHost,
  revision : Int32,
  raw_code : Int32,
  flags : Int32,
  text_length : Int32,
  caret_position : Int32?,
  selected_start : Int32?,
  selected_end : Int32?,
  segment_count : Int32,
) -> Result[Unit, @ime.ImeHostError] {
  let caret = match caret_position {
    None => 0
    Some(value) => value
  }
  let has_caret = match caret_position {
    None => 0
    Some(_) => 1
  }
  let start = match selected_start {
    None => -1
    Some(value) => value
  }
  let end = match selected_end {
    None => -1
    Some(value) => value
  }
  let out = Bytes::make(64, 0)
  let status = android_ime_native_apply_raw(
    self.native_handle,
    revision,
    raw_code,
    flags,
    text_length,
    caret,
    has_caret,
    start,
    end,
    segment_count,
    out,
    out.length(),
  )
  if status != 0 {
    return Err(self.native_status_error(status))
  }
  let label = @engine.read_nul_buffer(out)
  let expected = @engine.event_kind_for_raw(
    @engine.android_platform_code(),
    raw_code,
    flags,
  ).label()
  if label != expected {
    return Err(
      @ime.NativeRejected(
        self.host_name(),
        "native Android callback mapped to \{label} instead of \{expected}",
      ),
    )
  }
  Ok(())
}

///|
/// Begin a composition transaction through the Android adapter.
pub fn AndroidImeHost::composition_start(
  self : AndroidImeHost,
) -> Result[@ime.ImeSessionState, @ime.ImeHostError] {
  match self.ensure_ready() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  let revision = self.runtime.revision()
  let next = match self.runtime.apply(@ime.Start(revision)) {
    Err(error) => return Err(error)
    Ok(state) => state
  }
  if self.availability == @ime.NativeReady {
    match self.ensure_native_bridge() {
      Err(error) => return Err(error)
      Ok(_) => ()
    }
    match
      self.native_apply(
        revision,
        @engine.android_raw_set_composing_text(),
        @engine.android_flag_composition_start(),
        0,
        None,
        None,
        None,
        0,
      ) {
      Err(error) => return Err(error)
      Ok(_) => ()
    }
  }
  Ok(next)
}

///|
/// Update the active composition text through the Android adapter.
pub fn AndroidImeHost::composition_update(
  self : AndroidImeHost,
  preedit : String,
  caret_in_preedit : Int32?,
) -> Result[@ime.ImeSessionState, @ime.ImeHostError] {
  match self.ensure_ready() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  let revision = self.runtime.revision()
  let next = match
    self.runtime.apply(
      @ime.Update(
        @ime.ImeUpdateCommand::new(revision~, preedit~, caret_in_preedit~),
      ),
    ) {
    Err(error) => return Err(error)
    Ok(state) => state
  }
  if self.availability == @ime.NativeReady {
    match self.ensure_native_bridge() {
      Err(error) => return Err(error)
      Ok(_) => ()
    }
    match
      self.native_apply(
        revision,
        @engine.android_raw_set_composing_text(),
        0,
        preedit.length(),
        caret_in_preedit,
        None,
        None,
        0,
      ) {
      Err(error) => return Err(error)
      Ok(_) => ()
    }
  }
  Ok(next)
}

///|
/// Commit explicit text through the Android adapter.
pub fn AndroidImeHost::commit_text(
  self : AndroidImeHost,
  text : String,
) -> Result[@ime.ImeSessionState, @ime.ImeHostError] {
  match self.ensure_ready() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  let revision = self.runtime.revision()
  let next = match
    self.runtime.apply(
      @ime.CommitText(@ime.ImeCommitTextCommand::new(revision~, text~)),
    ) {
    Err(error) => return Err(error)
    Ok(state) => state
  }
  if self.availability == @ime.NativeReady {
    match self.ensure_native_bridge() {
      Err(error) => return Err(error)
      Ok(_) => ()
    }
    match
      self.native_apply(
        revision,
        @engine.android_raw_commit_text(),
        0,
        text.length(),
        None,
        None,
        None,
        0,
      ) {
      Err(error) => return Err(error)
      Ok(_) => ()
    }
  }
  Ok(next)
}

///|
/// Cancel the active composition and restore the captured target.
pub fn AndroidImeHost::cancel(
  self : AndroidImeHost,
) -> Result[@ime.ImeSessionState, @ime.ImeHostError] {
  match self.ensure_ready() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  let revision = self.runtime.revision()
  let next = match self.runtime.apply(@ime.Cancel(revision)) {
    Err(error) => return Err(error)
    Ok(state) => state
  }
  if self.availability == @ime.NativeReady {
    match self.ensure_native_bridge() {
      Err(error) => return Err(error)
      Ok(_) => ()
    }
    match
      self.native_apply(
        revision,
        @engine.android_raw_cancel_composition(),
        0,
        0,
        None,
        None,
        None,
        0,
      ) {
      Err(error) => return Err(error)
      Ok(_) => ()
    }
  }
  Ok(next)
}

///|
fn AndroidImeHost::query(
  self : AndroidImeHost,
  raw_code : Int32,
  requested_length : Int32,
  cursor_caps_mode : Int32,
) -> Result[AndroidCursorQuery, @ime.ImeHostError] {
  match self.ensure_ready() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  if requested_length < 0 ||
    requested_length > @ime.ImeLimits::default().max_buffer_length {
    return Err(
      @ime.NativeLimit(
        self.host_name(),
        "buffer-too-large",
        "Android query length \{requested_length} exceeds the bounded buffer limit",
      ),
    )
  }
  if cursor_caps_mode < 0 {
    return Err(
      @ime.NativeRejected(
        self.host_name(),
        "Android cursor caps mode request must be non-negative",
      ),
    )
  }
  let state = self.runtime.state()
  let selection = state.selection
  let display = state.display_text
  let length = display.length()
  if selection.start < 0 ||
    selection.end < selection.start ||
    selection.end > length {
    return Err(
      @ime.NativeLimit(
        self.host_name(),
        "invalid-range",
        "Android query selection is outside the display buffer",
      ),
    )
  }
  let mut status_code = 0
  let mut reason = ""
  if self.availability == @ime.NativeReady {
    match self.ensure_native_bridge() {
      Err(error) => return Err(error)
      Ok(_) => ()
    }
    let out = Bytes::make(64, 0)
    let status = android_ime_native_query_raw(
      self.native_handle,
      state.revision,
      raw_code,
      requested_length,
      selection.start,
      selection.end,
      cursor_caps_mode,
      out,
      out.length(),
    )
    if status != 0 {
      return Err(self.native_status_error(status))
    }
    let label = @engine.read_nul_buffer(out)
    if label != "selected-range" {
      return Err(
        @ime.NativeRejected(
          self.host_name(),
          "native Android query mapped to \{label} instead of selected-range",
        ),
      )
    }
    status_code = status
    reason = self.native_reason()
  }
  let text = match raw_code {
    value if value == @engine.android_raw_get_text_before_cursor() => {
      let cursor = selection.start
      let start = if cursor > requested_length {
        cursor - requested_length
      } else {
        0
      }
      display.substring(start~, end=cursor)
    }
    value if value == @engine.android_raw_get_text_after_cursor() => {
      let cursor = selection.end
      let end = if cursor + requested_length < length {
        cursor + requested_length
      } else {
        length
      }
      display.substring(start=cursor, end~)
    }
    value if value == @engine.android_raw_get_selected_text() =>
      display.substring(start=selection.start, end=selection.end)
    value if value == @engine.android_raw_get_cursor_caps_mode() => ""
    _ =>
      return Err(
        @ime.InvalidPlatformEvent(
          self.host_name(),
          "raw code is not an Android InputConnection query callback",
        ),
      )
  }
  Ok({ status_code, text, reason, })
}

///|
pub fn AndroidImeHost::text_before_cursor(
  self : AndroidImeHost,
  max_chars : Int32,
) -> Result[AndroidCursorQuery, @ime.ImeHostError] {
  self.query(@engine.android_raw_get_text_before_cursor(), max_chars, 0)
}

///|
pub fn AndroidImeHost::text_after_cursor(
  self : AndroidImeHost,
  max_chars : Int32,
) -> Result[AndroidCursorQuery, @ime.ImeHostError] {
  self.query(@engine.android_raw_get_text_after_cursor(), max_chars, 0)
}

///|
pub fn AndroidImeHost::selected_text(
  self : AndroidImeHost,
) -> Result[AndroidCursorQuery, @ime.ImeHostError] {
  self.query(
    @engine.android_raw_get_selected_text(),
    @ime.ImeLimits::default().max_buffer_length,
    0,
  )
}

///|
pub fn AndroidImeHost::cursor_caps_mode(
  self : AndroidImeHost,
  requested_modes : Int32,
) -> Result[AndroidCursorQuery, @ime.ImeHostError] {
  self.query(@engine.android_raw_get_cursor_caps_mode(), 0, requested_modes)
}

///|
/// Validate a selection/composing range against bounded preedit and buffer
/// lengths. Native mode delegates to the C/JNI bridge; the deterministic seam
/// applies the same shared-engine limits.
pub fn AndroidImeHost::validate_range(
  self : AndroidImeHost,
  start : Int32,
  end : Int32,
  preedit_length : Int32,
  buffer_length : Int32,
) -> Result[Unit, @ime.ImeHostError] {
  match self.ensure_ready() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  if self.availability == @ime.NativeReady {
    match self.ensure_native_bridge() {
      Err(error) => return Err(error)
      Ok(_) => ()
    }
    let out = Bytes::make(512, 0)
    let status = android_ime_native_validate_range_raw(
      self.native_handle,
      start,
      end,
      preedit_length,
      buffer_length,
      out,
      out.length(),
    )
    if status != 0 {
      return Err(self.native_status_error(status))
    }
    return Ok(())
  }
  let limits_status = @engine.validate_limits(preedit_length, 0, buffer_length)
  if limits_status != 0 {
    return Err(@engine.host_error_from_status(self.host_name(), limits_status))
  }
  if start < 0 || end < start || end > buffer_length {
    return Err(
      @ime.NativeLimit(
        self.host_name(),
        "invalid-range",
        "range [\{start}, \{end}) is invalid for buffer length \{buffer_length}",
      ),
    )
  }
  Ok(())
}

///|
/// Map probe-supplied caret/selection geometry through the shared anchor
/// helpers. No supplied geometry yields typed absent; malformed geometry yields
/// typed invalid. This never requests Android system cursor-anchor callbacks
/// and never claims candidate-window UI or system cursor-anchor delivery.
pub fn AndroidImeHost::probe_anchor(
  self : AndroidImeHost,
  available : Bool,
  prefer_selection : Bool,
  caret_rect : @engine.ImeHostRect?,
  selection_rect : @engine.ImeHostRect?,
  surface_x : Double,
  surface_y : Double,
  surface_height : Double,
) -> Result[AndroidProbeAnchor, @ime.ImeHostError] {
  match self.ensure_ready() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  let surface_status = @engine.validate_surface(
    surface_x, surface_y, surface_height,
  )
  if surface_status != 0 {
    return Err(@engine.host_error_from_status(self.host_name(), surface_status))
  }
  if self.availability == @ime.NativeReady {
    match self.ensure_native_bridge() {
      Err(error) => return Err(error)
      Ok(_) => ()
    }
    let has_caret = match caret_rect {
      None => 0
      Some(_) => 1
    }
    let caret = match caret_rect {
      None => @engine.ImeHostRect::new(x=0.0, y=0.0, width=0.0, height=0.0)
      Some(value) => value
    }
    let has_selection = match selection_rect {
      None => 0
      Some(_) => 1
    }
    let selection = match selection_rect {
      None => @engine.ImeHostRect::new(x=0.0, y=0.0, width=0.0, height=0.0)
      Some(value) => value
    }
    let out = Bytes::make(32, 0)
    let status = android_ime_native_anchor_raw(
      self.native_handle,
      if available {
        1
      } else {
        0
      },
      if prefer_selection {
        1
      } else {
        0
      },
      has_caret,
      caret.x,
      caret.y,
      caret.width,
      caret.height,
      has_selection,
      selection.x,
      selection.y,
      selection.width,
      selection.height,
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
            "native Android anchor probe returned unknown status \{status}",
          ),
        )
    }
  } else if !available {
    Ok({
      status_code: 0,
      rect: None,
      reason: "no probe-supplied anchor geometry; typed absent",
    })
  } else if prefer_selection {
    match selection_rect {
      None =>
        Ok({
          status_code: 2,
          rect: None,
          reason: "probe-selected anchor geometry is invalid",
        })
      Some(rect) =>
        self.deterministic_probe_anchor_rect(
          rect, surface_x, surface_y, surface_height,
        )
    }
  } else {
    match caret_rect {
      None =>
        Ok({
          status_code: 2,
          rect: None,
          reason: "probe-caret anchor geometry is invalid",
        })
      Some(rect) =>
        self.deterministic_probe_anchor_rect(
          rect, surface_x, surface_y, surface_height,
        )
    }
  }
}

///|
fn AndroidImeHost::deterministic_probe_anchor_rect(
  self : AndroidImeHost,
  rect : @engine.ImeHostRect,
  surface_x : Double,
  surface_y : Double,
  surface_height : Double,
) -> Result[AndroidProbeAnchor, @ime.ImeHostError] {
  if !rect.x.is_finite() ||
    !rect.y.is_finite() ||
    !rect.width.is_finite() ||
    !rect.height.is_finite() ||
    rect.width <= 0.0 ||
    rect.height <= 0.0 {
    return Ok({
      status_code: 2,
      rect: None,
      reason: "probe anchor rectangle is non-finite or non-positive",
    })
  }
  match
    @engine.anchor_to_screen(
      @engine.android_platform_code(),
      surface_x,
      surface_y,
      surface_height,
      rect,
      self.host_name(),
    ) {
    Err(error) => Err(error)
    Ok(mapped) =>
      Ok({
        status_code: 1,
        rect: Some(mapped),
        reason: "probe-supplied anchor mapped; no system cursor-anchor delivery",
      })
  }
}

///|
/// Validate the native bridge mapping before applying a raw Android callback
/// to the portable session. Deterministic seams use only the shared pure-C
/// engine validation.
fn AndroidImeHost::check_native_raw(
  self : AndroidImeHost,
  raw_code : Int32,
  flags : Int32,
  text_length : Int32,
  caret_position : Int32?,
  segment_count : Int32,
) -> Result[Unit, @ime.ImeHostError] {
  if self.availability != @ime.NativeReady {
    return Ok(())
  }
  match self.ensure_native_bridge() {
    Err(error) => return Err(error)
    Ok(_) => ()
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
  let status = android_ime_native_map_raw(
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
    return Err(self.native_status_error(status))
  }
  let label = @engine.read_nul_buffer(out)
  let expected = @engine.event_kind_for_raw(
    @engine.android_platform_code(),
    raw_code,
    flags,
  ).label()
  if label != expected {
    return Err(
      @ime.NativeRejected(
        self.host_name(),
        "native Android callback mapped to \{label} instead of \{expected}",
      ),
    )
  }
  Ok(())
}

///|
pub fn AndroidImeHost::dispose(self : AndroidImeHost) -> Unit {
  if self.disposed {
    return
  }
  if self.native_handle != 0UL {
    android_ime_native_dispose_raw(self.native_handle)
    self.native_handle = 0UL
  }
  self.native_attached = false
  self.editor_info = None
  self.runtime.dispose()
  self.disposed = true
  self.availability = @ime.Disposed
  self.reason = "disposed"
}

///|
pub impl @ime.ImeCompositionHost for AndroidImeHost with fn ime_host_name(self) {
  self.host_name()
}

///|
pub impl @ime.ImeCompositionHost for AndroidImeHost with fn ime_host_supported(
  self,
) {
  self.is_available()
}

///|
pub impl @ime.ImeCompositionHost for AndroidImeHost with fn ime_host_probe(self) {
  self.probe()
}

///|
pub impl @ime.ImeCompositionHost for AndroidImeHost with fn ime_host_apply(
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
pub impl @ime.ImeCompositionHost for AndroidImeHost with fn ime_host_state(self) {
  self.runtime.state()
}

///|
pub impl @ime.ImeCompositionHost for AndroidImeHost with fn ime_host_revision(
  self,
) {
  self.runtime.revision()
}

///|
pub impl @ime.ImeCompositionHost for AndroidImeHost with fn ime_host_report_json(
  self,
) {
  self.report_json()
}

///|
pub impl @ime.ImeCompositionHost for AndroidImeHost with fn ime_host_reset_document(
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
pub impl @ime.ImeCompositionHost for AndroidImeHost with fn ime_host_set_surface_geometry(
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
pub impl @ime.ImeCompositionHost for AndroidImeHost with fn ime_host_anchor_to_screen(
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
    return Ok(android_ime_rect_from_host_rect(mapped))
  }
  match self.ensure_native_bridge() {
    Err(error) => return Err(error)
    Ok(_) => ()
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
  let status = android_ime_native_anchor_raw(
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
        "native Android probe anchor mapping was invalid: \{self.native_reason()}",
      ),
    )
  }
  let native_rect = @engine.decode_screen_rect_le(out)
  if native_rect != mapped {
    return Err(
      @ime.NativeRejected(
        self.host_name(),
        "native Android probe anchor mapping disagreed with the shared engine",
      ),
    )
  }
  Ok(android_ime_rect_from_host_rect(native_rect))
}

///|
fn android_ime_rect_from_host_rect(rect : @engine.ImeHostRect) -> @core.Rect {
  @core.Rect::new(x=rect.x, y=rect.y, width=rect.width, height=rect.height)
}

///|
pub impl @ime.ImeCompositionHost for AndroidImeHost with fn ime_host_ingest_native_event(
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
pub impl @ime.ImeCompositionHost for AndroidImeHost with fn ime_host_ingest_raw_event(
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
    @engine.android_platform_code(),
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
pub impl @ime.ImeCompositionHost for AndroidImeHost with fn ime_host_dispose(
  self,
) {
  self.dispose()
}
