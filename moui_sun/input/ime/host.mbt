///|
/// Platform availability reported by an IME host adapter. This mirrors the
/// accessibility adapter vocabulary while keeping native IME runtime evidence
/// separate from deterministic seams.
#derive(Eq, Debug)
pub(all) enum ImeHostAvailability {
  NativeReady
  DeterministicSeam
  RuntimeUnavailable
  PortableFallback
  Disposed
}

///|
pub fn ImeHostAvailability::label(self : ImeHostAvailability) -> String {
  match self {
    NativeReady => "native-ready"
    DeterministicSeam => "deterministic-seam"
    RuntimeUnavailable => "runtime-unavailable"
    PortableFallback => "portable-fallback"
    Disposed => "disposed"
  }
}

///|
#derive(Eq, Debug)
pub(all) struct ImeHostProbe {
  availability : ImeHostAvailability
  reason : String
}

///|
#derive(Eq, Debug)
pub(all) enum ImeHostError {
  UnsupportedHost(String)
  Disposed(String)
  Core(ImeError)
  InvalidPlatformEvent(String, String)
  NativeUnavailable(String, String)
  NativeInvalidGeometry(String, String)
  NativeLimit(String, String, String)
  NativeRejected(String, String)
}

///|
pub fn ImeHostError::kind(self : ImeHostError) -> String {
  match self {
    UnsupportedHost(_) => "unsupported-host"
    Disposed(_) => "disposed"
    Core(error) => error.kind()
    InvalidPlatformEvent(_, _) => "invalid-platform-event"
    NativeUnavailable(_, _) => "native-unavailable"
    NativeInvalidGeometry(_, _) => "native-invalid-geometry"
    NativeLimit(_, kind, _) => "native-\{kind}"
    NativeRejected(_, _) => "native-rejected"
  }
}

///|
pub fn ImeHostError::message(self : ImeHostError) -> String {
  match self {
    UnsupportedHost(host) => "\{host} IME host is unavailable"
    Disposed(host) => "\{host} IME host is disposed"
    Core(error) => error.message()
    InvalidPlatformEvent(host, detail) =>
      "\{host} IME platform event is invalid: \{detail}"
    NativeUnavailable(host, detail) =>
      "\{host} native IME bridge is unavailable: \{detail}"
    NativeInvalidGeometry(host, detail) =>
      "\{host} native IME anchor geometry is invalid: \{detail}"
    NativeLimit(host, kind, detail) =>
      "\{host} native IME limit failure (\{kind}): \{detail}"
    NativeRejected(host, detail) =>
      "\{host} native IME bridge rejected the request: \{detail}"
  }
}

///|
/// Normalized native bridge error codes shared by the pure-C mapping engine and
/// the platform wrappers.
pub fn ime_native_error_kind(code : Int32) -> String {
  match code {
    1 => "unsupported-host"
    2 => "native-unavailable"
    3 => "invalid-platform-event"
    4 => "native-invalid-geometry"
    5 => "buffer-too-large"
    6 => "preedit-too-long"
    7 => "too-many-segments"
    8 => "invalid-range"
    9 => "stale-revision"
    10 => "inactive-composition"
    11 => "already-active"
    12 => "native-rejected"
    13 => "queue-full"
    14 => "invalid-segment-range"
    15 => "invalid-limits"
    16 => "unknown-native-error"
    _ => "unknown-native-error"
  }
}

///|
/// Map a normalized native bridge status code to a typed host error without
/// inventing counters or coordinates.
pub fn ime_host_error_from_native(
  platform : String,
  code : Int32,
  detail : String,
) -> ImeHostError {
  match code {
    1 => UnsupportedHost(platform)
    2 => NativeUnavailable(platform, detail)
    3 => InvalidPlatformEvent(platform, detail)
    4 => NativeInvalidGeometry(platform, detail)
    5 | 6 | 7 | 8 | 9 | 10 | 11 | 13 | 14 | 15 =>
      NativeLimit(platform, ime_native_error_kind(code), detail)
    _ => NativeRejected(platform, detail)
  }
}

///|
/// Normalized platform callback event kinds. The native shims map OS callbacks
/// into these kinds, and the MoonBit wrappers share identical scripted traces
/// over the portable core.
#derive(Eq, Debug)
pub(all) enum ImePlatformEventKind {
  Start
  Update
  Commit
  Cancel
  EndComposition
  SelectedRange
  Anchor
  Unknown
}

///|
pub fn ImePlatformEventKind::label(self : ImePlatformEventKind) -> String {
  match self {
    Start => "start"
    Update => "update"
    Commit => "commit"
    Cancel => "cancel"
    EndComposition => "end-composition"
    SelectedRange => "selected-range"
    Anchor => "anchor"
    Unknown => "unknown"
  }
}

///|
pub fn ImePlatformEventKind::code(self : ImePlatformEventKind) -> Int32 {
  match self {
    Start => 1
    Update => 2
    Commit => 3
    Cancel => 4
    EndComposition => 5
    SelectedRange => 6
    Anchor => 7
    Unknown => 0
  }
}

///|
/// One normalized callback event produced by a native IME bridge or by a
/// deterministic scripted trace.
#derive(Eq, Debug)
pub(all) struct ImeNativeEvent {
  kind : ImePlatformEventKind
  text : String
  caret_position : Int32?
  selected_start : Int32?
  selected_end : Int32?
  segments : Array[ImeSegment]
  raw_code : Int32
}

///|
pub fn ImeNativeEvent::new(
  kind~ : ImePlatformEventKind,
  raw_code~ : Int32,
  text~ : String = "",
  caret_position~ : Int32? = None,
  selected_start~ : Int32? = None,
  selected_end~ : Int32? = None,
  segments~ : Array[ImeSegment] = [],
) -> ImeNativeEvent {
  {
    kind,
    text,
    caret_position,
    selected_start,
    selected_end,
    segments,
    raw_code,
  }
}

///|
pub fn ImeNativeEvent::to_json(self : ImeNativeEvent) -> String {
  let builder = StringBuilder()
  builder.write_string("{\"kind\":")
  builder.write_string(ime_json_string(self.kind.code().to_string()))
  builder.write_string(",\"kindLabel\":")
  builder.write_string(ime_json_string(self.kind.label()))
  builder.write_string(",\"rawCode\":")
  builder.write_string(self.raw_code.to_string())
  builder.write_string(",\"text\":")
  builder.write_string(ime_json_string(self.text))
  builder.write_string(",\"caretPosition\":")
  builder.write_string(
    match self.caret_position {
      None => "null"
      Some(value) => value.to_string()
    },
  )
  builder.write_string(",\"selectedStart\":")
  builder.write_string(
    match self.selected_start {
      None => "null"
      Some(value) => value.to_string()
    },
  )
  builder.write_string(",\"selectedEnd\":")
  builder.write_string(
    match self.selected_end {
      None => "null"
      Some(value) => value.to_string()
    },
  )
  builder.write_string(",\"segments\":[")
  let mut index = 0
  for segment in self.segments {
    if index > 0 {
      builder.write_string(",")
    }
    builder.write_string("{\"start\":")
    builder.write_string(segment.start.to_string())
    builder.write_string(",\"end\":")
    builder.write_string(segment.end.to_string())
    builder.write_string(",\"style\":")
    builder.write_string(ime_json_string(segment.style.label()))
    builder.write_string("}")
    index = index + 1
  }
  builder.write_string("]}")
  builder.to_string()
}

///|
/// Portable host contract implemented by the macOS, Windows, and Linux IME
/// adapter packages.
pub(open) trait ImeCompositionHost {
  fn ime_host_name(Self) -> String
  fn ime_host_supported(Self) -> Bool
  fn ime_host_probe(Self) -> ImeHostProbe
  fn ime_host_apply(Self, ImeCommand) -> Result[ImeSessionState, ImeHostError]
  fn ime_host_state(Self) -> ImeSessionState
  fn ime_host_revision(Self) -> Int32
  fn ime_host_report_json(Self) -> String
  fn ime_host_reset_document(
    Self,
    String,
    Int32,
    @geometry.TextRange,
    ImeLimits,
  ) -> Result[ImeSessionState, ImeHostError]
  fn ime_host_set_surface_geometry(Self, Double, Double, Double) -> Result[
    Unit,
    ImeHostError,
  ]
  fn ime_host_anchor_to_screen(Self, @geometry.Rect) -> Result[
    @geometry.Rect,
    ImeHostError,
  ]
  fn ime_host_ingest_native_event(Self, ImeNativeEvent) -> Result[
    ImeSessionState,
    ImeHostError,
  ]
  fn ime_host_ingest_raw_event(
    Self,
    Int32,
    Int32,
    String,
    Int32?,
    Int32?,
    Int32?,
    Array[ImeSegment],
  ) -> Result[ImeSessionState, ImeHostError]
  fn ime_host_dispose(Self) -> Unit
}
