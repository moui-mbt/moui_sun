///|
fn engine_decode_bytes(bytes : Bytes) -> String {
  @utf8.decode_lossy(bytes, ignore_bom=false)
}

///|
pub fn read_nul_buffer(bytes : Bytes) -> String {
  let mut length = 0
  while length < bytes.length() && bytes[length] != 0 {
    length = length + 1
  }
  @utf8.decode_lossy(bytes[:length], ignore_bom=false)
}

///|
#derive(Eq, Debug)
pub(all) struct ImeHostRect {
  x : Double
  y : Double
  width : Double
  height : Double
}

///|
pub fn ImeHostRect::new(
  x~ : Double,
  y~ : Double,
  width~ : Double,
  height~ : Double,
) -> ImeHostRect {
  { x, y, width, height, }
}

///|
fn engine_read_double_le(bytes : Bytes, offset : Int32) -> Double {
  let mut bits : UInt64 = 0UL
  for index in 0..<8 {
    bits = bits | (bytes[offset + index].to_uint64() << (index * 8))
  }
  bits.reinterpret_as_double()
}

///|
pub fn event_kind_for_raw(
  platform : Int32,
  raw_code : Int32,
  flags : Int32,
) -> @ime.ImePlatformEventKind {
  event_kind_from_code(engine_event_kind_for_raw_raw(platform, raw_code, flags))
}

///|
pub fn validate_normalized_event(
  event_kind : Int32,
  text_length : Int32,
  caret_position : Int32,
  has_caret : Int32,
  segment_count : Int32,
) -> Int32 {
  engine_validate_normalized_event_raw(
    event_kind, text_length, caret_position, has_caret, segment_count,
  )
}

///|
pub fn validate_raw_event(
  platform : Int32,
  raw_code : Int32,
  flags : Int32,
  text_length : Int32,
  caret_position : Int32,
  has_caret : Int32,
  segment_count : Int32,
) -> Int32 {
  engine_validate_raw_event_raw(
    platform, raw_code, flags, text_length, caret_position, has_caret, segment_count,
  )
}

///|
pub fn validate_segment(
  start : Int32,
  end : Int32,
  preedit_length : Int32,
) -> Int32 {
  engine_validate_segment_raw(start, end, preedit_length)
}

///|
pub fn validate_limits(
  preedit_length : Int32,
  segment_count : Int32,
  buffer_length : Int32,
) -> Int32 {
  engine_validate_limits_raw(preedit_length, segment_count, buffer_length)
}

///|
pub fn validate_surface(x : Double, y : Double, height : Double) -> Int32 {
  engine_validate_surface_raw(x, y, height)
}

///|
pub fn native_error_kind(code : Int32) -> String {
  engine_decode_bytes(engine_native_error_kind_raw(code))
}

///|
pub fn error_code_for_kind(kind : String) -> Int32 {
  let bytes = @utf8.encode(kind)
  engine_error_code_for_kind_raw(bytes, bytes.length())
}

///|
pub fn anchor_status_label(status : Int32) -> String {
  engine_decode_bytes(engine_anchor_status_label_raw(status))
}

///|
pub fn platform_name(platform : Int32) -> String {
  engine_decode_bytes(engine_platform_name_raw(platform))
}

///|
pub fn probe_status_label(probe_code : Int32) -> String {
  engine_decode_bytes(engine_probe_status_label_raw(probe_code))
}

///|
pub fn platform_fallback_reason(platform : Int32) -> String {
  engine_decode_bytes(engine_platform_fallback_reason_raw(platform))
}

///|
fn status_detail(status : Int32) -> String {
  match status {
    3 => "raw callback could not be mapped to a normalized event"
    4 => "surface or anchor geometry is non-finite or non-positive"
    5 => "buffer length exceeds the bounded limit"
    6 => "preedit length exceeds the bounded limit"
    7 => "segment count exceeds the bounded limit"
    8 => "range endpoints are invalid"
    9 => "revision is stale"
    10 => "composition is inactive"
    11 => "composition is already active"
    13 => "native event queue is full"
    14 => "segment span is invalid for the preedit length"
    15 => "limits are invalid"
    _ => "unknown native bridge status"
  }
}

///|
pub fn host_error_from_status(
  host_name : String,
  status : Int32,
) -> @ime.ImeHostError {
  @ime.ime_host_error_from_native(host_name, status, status_detail(status))
}

///|
pub fn anchor_to_screen(
  platform : Int32,
  surface_x : Double,
  surface_y : Double,
  surface_height : Double,
  rect : ImeHostRect,
  host_name : String,
) -> Result[ImeHostRect, @ime.ImeHostError] {
  let out = Bytes::make(32, 0)
  let status = engine_anchor_to_screen_raw(
    platform,
    surface_x,
    surface_y,
    surface_height,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    out,
    out.length(),
  )
  if status != 0 {
    return Err(host_error_from_status(host_name, status))
  }
  Ok(decode_screen_rect_le(out))
}

///|
/// Decode the 32-byte little-endian screen rectangle written by the shared
/// pure-C engine and native bridge anchor probes.
pub fn decode_screen_rect_le(bytes : Bytes) -> ImeHostRect {
  {
    x: engine_read_double_le(bytes, 0),
    y: engine_read_double_le(bytes, 8),
    width: engine_read_double_le(bytes, 16),
    height: engine_read_double_le(bytes, 24),
  }
}

///|
/// Deterministic host runtime shared by the three adapters. It owns a portable
/// ImeSession, validates raw/normalized native events against the shared C
/// engine, and records only typed state transitions.
pub struct ImeHostRuntime {
  platform : Int32
  host_name : String
  mut session : @ime.ImeSession?
  mut state : @ime.ImeSessionState
  mut surface_x : Double
  mut surface_y : Double
  mut surface_height : Double
  mut surface_set : Bool
  mut disposed : Bool
}

///|
pub fn create_runtime(platform : Int32, host_name : String) -> ImeHostRuntime {
  let session = @ime.ImeSession::new()
  let state = session.state()
  {
    platform,
    host_name,
    session: Some(session),
    state,
    surface_x: 0.0,
    surface_y: 0.0,
    surface_height: 0.0,
    surface_set: false,
    disposed: false,
  }
}

///|
pub fn ImeHostRuntime::platform(self : ImeHostRuntime) -> Int32 {
  self.platform
}

///|
pub fn ImeHostRuntime::host_name(self : ImeHostRuntime) -> String {
  self.host_name
}

///|
pub fn ImeHostRuntime::disposed(self : ImeHostRuntime) -> Bool {
  self.disposed
}

///|
pub fn ImeHostRuntime::surface_geometry(
  self : ImeHostRuntime,
) -> (Double, Double, Double)? {
  if self.surface_set {
    Some((self.surface_x, self.surface_y, self.surface_height))
  } else {
    None
  }
}

///|
pub fn ImeHostRuntime::dispose(self : ImeHostRuntime) -> Unit {
  if self.disposed {
    return
  }
  self.session = None
  self.disposed = true
}

///|
fn ImeHostRuntime::ensure_active(
  self : ImeHostRuntime,
) -> Result[Unit, @ime.ImeHostError] {
  if self.disposed {
    return Err(@ime.Disposed(self.host_name))
  }
  Ok(())
}

///|
pub fn ImeHostRuntime::state(self : ImeHostRuntime) -> @ime.ImeSessionState {
  self.state
}

///|
pub fn ImeHostRuntime::revision(self : ImeHostRuntime) -> Int32 {
  self.state.revision
}

///|
pub fn ImeHostRuntime::state_json(self : ImeHostRuntime) -> String {
  self.state.to_json()
}

///|
pub fn ImeHostRuntime::apply(
  self : ImeHostRuntime,
  command : @ime.ImeCommand,
) -> Result[@ime.ImeSessionState, @ime.ImeHostError] {
  match self.ensure_active() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  match self.session {
    None => Err(@ime.Disposed(self.host_name))
    Some(session) =>
      match session.apply(command) {
        Err(error) => Err(@ime.Core(error))
        Ok(next) => {
          self.state = next
          Ok(next)
        }
      }
  }
}

///|
pub fn ImeHostRuntime::reset_document(
  self : ImeHostRuntime,
  text : String,
  caret_offset : Int32,
  selection : @core.TextRange,
  limits : @ime.ImeLimits,
) -> Result[@ime.ImeSessionState, @ime.ImeHostError] {
  match self.ensure_active() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  match
    @ime.ImeSession::with_document(text~, caret_offset~, selection~, limits~) {
    Err(error) => Err(@ime.Core(error))
    Ok(session) => {
      let state = session.state()
      self.session = Some(session)
      self.state = state
      Ok(state)
    }
  }
}

///|
pub fn ImeHostRuntime::set_surface_geometry(
  self : ImeHostRuntime,
  x : Double,
  y : Double,
  height : Double,
) -> Result[Unit, @ime.ImeHostError] {
  match self.ensure_active() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  let status = validate_surface(x, y, height)
  if status != 0 {
    return Err(host_error_from_status(self.host_name, status))
  }
  self.surface_x = x
  self.surface_y = y
  self.surface_height = height
  self.surface_set = true
  Ok(())
}

///|
pub fn ImeHostRuntime::anchor_to_screen(
  self : ImeHostRuntime,
  rect : ImeHostRect,
) -> Result[ImeHostRect, @ime.ImeHostError] {
  match self.ensure_active() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  if !self.surface_set {
    return Err(
      @ime.NativeInvalidGeometry(
        self.host_name,
        "surface geometry has not been supplied",
      ),
    )
  }
  anchor_to_screen(
    self.platform,
    self.surface_x,
    self.surface_y,
    self.surface_height,
    rect,
    self.host_name,
  )
}

///|
pub fn ImeHostRuntime::ingest_event(
  self : ImeHostRuntime,
  event : @ime.ImeNativeEvent,
) -> Result[@ime.ImeSessionState, @ime.ImeHostError] {
  match self.ensure_active() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  let kind_code = event.kind.code()
  if kind_code == 0 {
    return Err(
      @ime.InvalidPlatformEvent(self.host_name, "native event kind is unknown"),
    )
  }
  let caret_position = match event.caret_position {
    None => 0
    Some(value) => value
  }
  let has_caret = match event.caret_position {
    None => 0
    Some(_) => 1
  }
  let status = validate_normalized_event(
    kind_code,
    event.text.length(),
    caret_position,
    has_caret,
    event.segments.length(),
  )
  if status != 0 {
    return Err(host_error_from_status(self.host_name, status))
  }
  let revision = self.state.revision
  match event.kind {
    Start => self.apply(@ime.Start(revision))
    Update =>
      self.apply(
        @ime.Update(
          @ime.ImeUpdateCommand::new(
            revision~,
            preedit=event.text,
            segments=event.segments,
            caret_in_preedit=event.caret_position,
          ),
        ),
      )
    Commit =>
      self.apply(
        @ime.CommitText(
          @ime.ImeCommitTextCommand::new(revision~, text=event.text),
        ),
      )
    Cancel => self.apply(@ime.Cancel(revision))
    EndComposition =>
      if self.state.active {
        if self.platform == android_platform_code() {
          self.apply(
            @ime.CommitText(
              @ime.ImeCommitTextCommand::new(revision~, text=self.state.preedit),
            ),
          )
        } else {
          self.apply(@ime.Cancel(revision))
        }
      } else {
        Ok(self.state)
      }
    SelectedRange =>
      match (event.selected_start, event.selected_end) {
        (Some(start), Some(end)) =>
          self.apply(
            @ime.SelectionRequest(
              @ime.ImeSelectionRequest::new(revision~, start~, end~),
            ),
          )
        _ =>
          match event.caret_position {
            Some(offset) =>
              self.apply(
                @ime.CaretRequest(@ime.ImeCaretRequest::new(revision~, offset~)),
              )
            None =>
              Err(
                @ime.InvalidPlatformEvent(
                  self.host_name,
                  "selected-range event has neither a range nor a caret",
                ),
              )
          }
      }
    Anchor =>
      self.apply(
        @ime.AnchorRequest(
          @ime.ImeAnchorRequest::new(
            revision~,
            geometry=@ime.ImeGeometry::unavailable(),
          ),
        ),
      )
    Unknown =>
      Err(@ime.InvalidPlatformEvent(self.host_name, "unknown platform event"))
  }
}

///|
pub fn ImeHostRuntime::ingest_raw_event(
  self : ImeHostRuntime,
  platform : Int32,
  raw_code : Int32,
  flags : Int32,
  text : String,
  caret_position : Int32?,
  selected_start : Int32?,
  selected_end : Int32?,
  segments : Array[@ime.ImeSegment],
) -> Result[@ime.ImeSessionState, @ime.ImeHostError] {
  match self.ensure_active() {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  if platform != self.platform {
    return Err(
      @ime.InvalidPlatformEvent(
        self.host_name,
        "raw callback platform code does not match this host",
      ),
    )
  }
  let kind = event_kind_for_raw(platform, raw_code, flags)
  if kind is Unknown {
    return Err(
      @ime.InvalidPlatformEvent(
        self.host_name,
        "raw platform callback is not mapped by the bounded bridge",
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
  let status = validate_raw_event(
    platform,
    raw_code,
    flags,
    text.length(),
    caret,
    has_caret,
    segments.length(),
  )
  if status != 0 {
    return Err(host_error_from_status(self.host_name, status))
  }
  let event = @ime.ImeNativeEvent::new(
    kind~,
    raw_code~,
    text~,
    caret_position~,
    selected_start~,
    selected_end~,
    segments~,
  )
  self.ingest_event(event)
}
