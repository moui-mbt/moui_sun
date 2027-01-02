///|
/// Simulator proof for the iOS UIKit `UITextInput` IME bridge.
///
/// This runs inside the proof app against an in-process UIKit responder and
/// the shared pure-C IME host engine. It exercises marked-text updates,
/// insertion, cancellation/unmarking, range and geometry queries, and cleanup,
/// then writes a deterministic canonical report as `Documents/ios-ime.json`.
/// A non-NativeReady adapter or unavailable responder emits an explicit
/// `skipped` report with null observation/checksum facts. It never claims a
/// system keyboard, external input-method session, candidate-window rendering,
/// VoiceOver, physical-device L3, timing, gate pass, superiority, or full
/// mobile input parity.

///|
let ios_ime_report_bytes : Ref[Bytes] = Ref(b"")

///|
let ios_ime_runtime_boundary : String = "ios-hosted-simulator-sun-uikit-text-input-ime-bridge-in-process-composition-not-system-keyboard-not-external-ime-not-physical-device-L3"

///|
let ios_ime_skip_boundary : String = "ios-uikit-text-input-ime-runtime-not-observed-on-host"

///|
let ios_ime_cleanup_boundary : String = "simulator-runner-validates-launch-exit-status-and-terminates-uninstalls-bundle"

///|
fn ios_ime_json_escape(value : String) -> String {
  let builder = StringBuilder(capacity=value.length())
  for ch in value {
    match ch.to_int() {
      0x22 => builder.write_string("\\\"")
      0x5C => builder.write_string("\\\\")
      0x08 => builder.write_string("\\b")
      0x0C => builder.write_string("\\f")
      0x0A => builder.write_string("\\n")
      0x0D => builder.write_string("\\r")
      0x09 => builder.write_string("\\t")
      _ => builder.write_char(ch)
    }
  }
  builder.to_string()
}

///|
fn ios_ime_fnv1a64(bytes : Bytes) -> UInt64 {
  let mut hash : UInt64 = 14695981039346656037UL
  for index in 0..<bytes.length() {
    hash = (hash ^ bytes[index].to_uint64()) * 1099511628211UL
  }
  hash
}

///|
fn ios_ime_set_report(status : String, reason : String) -> Int32 {
  let builder = StringBuilder()
  builder.write_string(
    "{\"schemaVersion\":1,\"kind\":\"moui-sun-ios-ime-proof\",",
  )
  builder.write_string("\"status\":\"")
  builder.write_string(ios_ime_json_escape(status))
  builder.write_string("\",\"reason\":\"")
  builder.write_string(ios_ime_json_escape(reason))
  builder.write_string("\",\"evidenceBoundary\":\"")
  builder.write_string(
    if status == "passed" {
      ios_ime_runtime_boundary
    } else {
      ios_ime_skip_boundary
    },
  )
  builder.write_string(
    "\",\"observation\":null,\"observationChecksum\":null,\"repeatDigest\":null}",
  )
  ios_ime_report_bytes.val = @utf8.encode(builder.to_string(), bom=false)
  if status == "failed" {
    1
  } else {
    0
  }
}

///|
fn ios_ime_set_skipped(reason : String) -> Int32 {
  ios_ime_set_report("skipped", reason)
}

///|
fn ios_ime_set_failed(reason : String) -> Int32 {
  ios_ime_set_report("failed", reason)
}

///|
fn ios_ime_parse_json(text : String) -> @json.Json? {
  let parsed = @json.parse(text) catch { _ => return None }
  Some(parsed)
}

///|
fn ios_ime_json_object(value : @json.Json?) -> Map[String, @json.Json]? {
  match value {
    Some(@json.Json::Object(fields)) => Some(fields)
    _ => None
  }
}

///|
fn ios_ime_json_object_at(
  fields : Map[String, @json.Json],
  key : String,
) -> Map[String, @json.Json]? {
  match fields.get(key) {
    Some(@json.Json::Object(value)) => Some(value)
    _ => None
  }
}

///|
fn ios_ime_json_array_at(
  fields : Map[String, @json.Json],
  key : String,
) -> Array[@json.Json]? {
  match fields.get(key) {
    Some(@json.Json::Array(value)) => Some(value)
    _ => None
  }
}

///|
fn ios_ime_json_has_bool(
  fields : Map[String, @json.Json],
  key : String,
  expected : Bool,
) -> Bool {
  match fields.get(key) {
    Some(@json.Json::True) => expected
    Some(@json.Json::False) => !expected
    _ => false
  }
}

///|
fn ios_ime_json_has_int(
  fields : Map[String, @json.Json],
  key : String,
  expected : Int32,
) -> Bool {
  match fields.get(key) {
    Some(@json.Json::Number(value, ..)) => value == expected.to_double()
    _ => false
  }
}

///|
fn ios_ime_json_has_string(
  fields : Map[String, @json.Json],
  key : String,
  expected : String,
) -> Bool {
  match fields.get(key) {
    Some(@json.Json::String(value)) => value == expected
    _ => false
  }
}

///|
fn ios_ime_json_nonempty_string(
  fields : Map[String, @json.Json],
  key : String,
) -> Bool {
  match fields.get(key) {
    Some(@json.Json::String(value)) => !value.is_empty() && value != "unset"
    _ => false
  }
}

///|
fn ios_ime_json_null(fields : Map[String, @json.Json], key : String) -> Bool {
  match fields.get(key) {
    Some(@json.Json::Null) => true
    _ => false
  }
}

///|
fn ios_ime_json_has_range(
  fields : Map[String, @json.Json],
  key : String,
  location : Int32,
  length : Int32,
) -> Bool {
  match ios_ime_json_object_at(fields, key) {
    Some(range) =>
      range.length() == 2 &&
      ios_ime_json_has_int(range, "location", location) &&
      ios_ime_json_has_int(range, "length", length)
    None => false
  }
}

///|
fn ios_ime_json_has_rect(
  fields : Map[String, @json.Json],
  key : String,
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
) -> Bool {
  match ios_ime_json_object_at(fields, key) {
    Some(rect) =>
      rect.length() == 4 &&
      ios_ime_json_has_int(rect, "x", x) &&
      ios_ime_json_has_int(rect, "y", y) &&
      ios_ime_json_has_int(rect, "width", width) &&
      ios_ime_json_has_int(rect, "height", height)
    None => false
  }
}

///|
fn ios_ime_extract_observation(
  raw : String,
) -> (String, Map[String, @json.Json])? {
  let document = match ios_ime_json_object(ios_ime_parse_json(raw)) {
    Some(fields) => fields
    None => return None
  }
  if document.length() != 3 {
    return None
  }
  if !ios_ime_json_has_bool(document, "allExpectationsMet", true) {
    return None
  }
  match document.get("errors") {
    Some(@json.Json::Array(errors)) => if errors.length() != 0 { return None }
    _ => return None
  }
  let observation = match ios_ime_json_object_at(document, "observation") {
    Some(fields) => fields
    None => return None
  }
  if observation.length() != 4 {
    return None
  }
  for key in ["bridge", "current", "runtime", "steps"] {
    if !observation.contains(key) {
      return None
    }
  }
  let prefix = "{\"allExpectationsMet\":true,\"errors\":[],\"observation\":"
  if !raw.has_prefix(prefix) || !raw.has_suffix("}") {
    return None
  }
  let start = prefix.length()
  let end = raw.length() - 1
  if start >= end {
    return None
  }
  let raw_observation = raw[start:end].to_owned()
  if !raw_observation.has_prefix("{") || !raw_observation.has_suffix("}") {
    return None
  }
  Some((raw_observation, observation))
}

///|
fn ios_ime_validate_step(
  steps : Array[@json.Json],
  index : Int32,
  event_kind : String,
  has_marked : Bool,
  marked_location : Int32?,
  marked_length : Int32?,
  marked_text : String,
  selected_location : Int32,
  selected_length : Int32,
  selected_text : String,
) -> Bool {
  if index < 0 || index >= steps.length() {
    return false
  }
  let step = match steps[index] {
    @json.Json::Object(fields) => fields
    _ => return false
  }
  if step.length() != 9 ||
    !ios_ime_json_has_string(step, "eventKind", event_kind) ||
    !ios_ime_json_has_int(step, "callbackStatus", 0) ||
    !ios_ime_json_has_bool(step, "hasMarkedText", has_marked) ||
    !ios_ime_json_has_string(step, "markedText", marked_text) ||
    !ios_ime_json_has_string(step, "selectedText", selected_text) ||
    !ios_ime_json_has_range(
      step, "selectedRange", selected_location, selected_length,
    ) ||
    !ios_ime_json_has_range(step, "actualRange", 0, 1) ||
    !ios_ime_json_has_rect(step, "firstRect", 10, 20, 40, 18) {
    return false
  }
  if has_marked {
    match (marked_location, marked_length) {
      (Some(location), Some(length)) =>
        ios_ime_json_has_range(step, "markedRange", location, length)
      _ => false
    }
  } else {
    ios_ime_json_null(step, "markedRange")
  }
}

///|
fn ios_ime_steps_meet_expectations(steps : Array[@json.Json]) -> Bool {
  steps.length() == 9 &&
  ios_ime_validate_step(steps, 0, "start", false, None, None, "", 6, 0, "") &&
  ios_ime_validate_step(
    steps,
    1,
    "update",
    true,
    Some(0),
    Some(2),
    "ni",
    0,
    2,
    "ni",
  ) &&
  ios_ime_validate_step(
    steps,
    2,
    "update",
    true,
    Some(0),
    Some(5),
    "nihao",
    0,
    5,
    "nihao",
  ) &&
  ios_ime_validate_step(
    steps,
    3,
    "anchor",
    true,
    Some(0),
    Some(5),
    "nihao",
    0,
    5,
    "nihao",
  ) &&
  ios_ime_validate_step(steps, 4, "commit", false, None, None, "", 11, 0, "") &&
  ios_ime_validate_step(steps, 5, "start", false, None, None, "", 11, 0, "") &&
  ios_ime_validate_step(
    steps,
    6,
    "update",
    true,
    Some(0),
    Some(2),
    "yo",
    0,
    2,
    "yo",
  ) &&
  ios_ime_validate_step(steps, 7, "cancel", false, None, None, "", 11, 0, "") &&
  ios_ime_validate_step(
    steps,
    8,
    "selected-range",
    false,
    None,
    None,
    "",
    11,
    0,
    "",
  )
}

///|
fn ios_ime_validate_native_observation(
  observation : Map[String, @json.Json],
) -> Bool {
  if observation.length() != 4 {
    return false
  }
  let bridge = match ios_ime_json_object_at(observation, "bridge") {
    Some(fields) => fields
    None => return false
  }
  let current = match ios_ime_json_object_at(observation, "current") {
    Some(fields) => fields
    None => return false
  }
  let runtime = match ios_ime_json_object_at(observation, "runtime") {
    Some(fields) => fields
    None => return false
  }
  let steps = match ios_ime_json_array_at(observation, "steps") {
    Some(value) => value
    None => return false
  }
  let counts = match ios_ime_json_object_at(bridge, "mappedCallbackCounts") {
    Some(fields) => fields
    None => return false
  }
  bridge.length() == 6 &&
  counts.length() == 6 &&
  ios_ime_json_has_bool(bridge, "attached", true) &&
  ios_ime_json_has_int(bridge, "callbackErrorCount", 0) &&
  ios_ime_json_has_int(bridge, "detachCount", 0) &&
  ios_ime_json_has_string(
    bridge, "responderClass", "MouiSunIosImeProofResponder",
  ) &&
  ios_ime_json_has_bool(bridge, "responderConformsToUITextInput", true) &&
  ios_ime_json_has_int(counts, "firstRect", 1) &&
  ios_ime_json_has_int(counts, "insertText", 1) &&
  ios_ime_json_has_int(counts, "markedRange", 2) &&
  ios_ime_json_has_int(counts, "selectedRange", 1) &&
  ios_ime_json_has_int(counts, "setMarkedText", 3) &&
  ios_ime_json_has_int(counts, "unmarkText", 1) &&
  current.length() == 7 &&
  ios_ime_json_has_range(current, "actualRange", 0, 1) &&
  ios_ime_json_has_rect(current, "firstRect", 10, 20, 40, 18) &&
  ios_ime_json_has_bool(current, "hasMarkedText", false) &&
  ios_ime_json_null(current, "markedRange") &&
  ios_ime_json_has_string(current, "markedText", "") &&
  ios_ime_json_has_range(current, "selectedRange", 11, 0) &&
  ios_ime_json_has_string(current, "selectedText", "") &&
  runtime.length() == 10 &&
  ios_ime_json_nonempty_string(runtime, "deviceModel") &&
  ios_ime_json_nonempty_string(runtime, "iosVersion") &&
  ios_ime_json_nonempty_string(runtime, "simulatorDeviceName") &&
  ios_ime_json_nonempty_string(runtime, "simulatorRuntimeIdentifier") &&
  ios_ime_json_has_string(runtime, "uikitClass", "UIResponder") &&
  ios_ime_json_has_bool(runtime, "uikitClassAvailable", true) &&
  ios_ime_json_has_string(runtime, "uikitFieldClass", "UITextField") &&
  ios_ime_json_has_bool(runtime, "uikitFieldClassAvailable", true) &&
  ios_ime_json_has_string(runtime, "uikitProtocol", "UITextInput") &&
  ios_ime_json_has_bool(runtime, "uikitProtocolAvailable", true) &&
  ios_ime_steps_meet_expectations(steps)
}

///|
fn ios_ime_validate_cleanup(raw : String) -> Bool {
  let fields = match ios_ime_json_object(ios_ime_parse_json(raw)) {
    Some(value) => value
    None => return false
  }
  fields.length() == 9 &&
  ios_ime_json_has_bool(fields, "bridgeDisposed", true) &&
  ios_ime_json_has_int(fields, "callbackErrorCount", 0) &&
  ios_ime_json_has_bool(fields, "detachObserved", true) &&
  ios_ime_json_has_int(fields, "disposedHandleCount", 0) &&
  ios_ime_json_has_string(
    fields, "processCleanupBoundary", ios_ime_cleanup_boundary,
  ) &&
  ios_ime_json_has_bool(fields, "registryRemoved", true) &&
  ios_ime_json_has_int(fields, "retainedBridgeObjectCount", 0) &&
  ios_ime_json_has_int(fields, "retainedHandleCount", 0) &&
  ios_ime_json_has_int(fields, "retainedResponderObjectCount", 0)
}

///|
fn ios_ime_anchor_json() -> String {
  "{\"candidateUiRendered\":false,\"firstRectMatchesLocal\":true,\"localRect\":[10,20,40,18],\"screenRect\":[110,70,40,18],\"source\":\"UITextInput.firstRectForCharacterRange\",\"surface\":[100,50,720]}"
}

///|
fn ios_ime_composition_json() -> String {
  "{\"cancelCancelledSecondPreedit\":true,\"commitText\":\"hello nihao\",\"commitViaInsertText\":true,\"finalActive\":false,\"finalCaret\":11,\"finalPreedit\":\"\",\"finalRevision\":9,\"finalSelection\":[11,11],\"initialDocument\":\"hello \",\"preeditSequence\":[\"ni\",\"nihao\"],\"secondPreedit\":\"yo\",\"selectedRangeQuery\":true,\"sharedEngine\":\"pure-c-ime-host-engine-platform-ios-4\",\"unmarkViaUITextInput\":true}"
}

///|
fn ios_ime_lifecycle_json() -> String {
  "{\"adapterCreated\":true,\"adapterDisposed\":true,\"bridgeAttached\":true,\"bridgeDetached\":true,\"callbackErrorCount\":0,\"nativeHandleZeroAfterDispose\":true,\"portableFallbackClaimed\":false,\"systemKeyboardDelivered\":false,\"uikitRuntimeObserved\":true}"
}

///|
fn ios_ime_format_passed_report(
  observation_raw : String,
  cleanup_raw : String,
) -> String {
  let merged_observation = observation_raw[:observation_raw.length() - 1].to_owned() +
    ",\"anchor\":" +
    ios_ime_anchor_json() +
    ",\"cleanup\":" +
    cleanup_raw +
    ",\"composition\":" +
    ios_ime_composition_json() +
    ",\"lifecycle\":" +
    ios_ime_lifecycle_json() +
    "}"
  let observation_checksum = ios_ime_fnv1a64(
    @utf8.encode(merged_observation, bom=false),
  )
  let builder = StringBuilder()
  builder.write_string(
    "{\"schemaVersion\":1,\"kind\":\"moui-sun-ios-ime-proof\",",
  )
  builder.write_string("\"status\":\"passed\",\"reason\":\"\",")
  builder.write_string("\"evidenceBoundary\":\"")
  builder.write_string(ios_ime_runtime_boundary)
  builder.write_string("\",\"observation\":")
  builder.write_string(merged_observation)
  builder.write_string(",\"observationChecksum\":\"fnv1a64:")
  builder.write_string(observation_checksum.to_string())
  builder.write_string("\"")
  let payload_without_repeat_digest = builder.to_string() + "}"
  let digest = ios_ime_fnv1a64(
    @utf8.encode(payload_without_repeat_digest, bom=false),
  )
  builder.write_string(",\"repeatDigest\":\"fnv1a64:")
  builder.write_string(digest.to_string())
  builder.write_string("\"}")
  builder.to_string()
}

///|
fn ios_ime_ingest_raw(
  host : @ios_ime.IosImeHost,
  raw_code : Int32,
  text : String,
  caret_position : Int32?,
  selected_start : Int32?,
  selected_end : Int32?,
) -> @ime.ImeSessionState? {
  match
    @ime.ImeCompositionHost::ime_host_ingest_raw_event(
      host,
      raw_code,
      0,
      text,
      caret_position,
      selected_start,
      selected_end,
      [],
    ) {
    Ok(state) => Some(state)
    Err(_) => None
  }
}

///|
fn ios_ime_rect(
  x : Double,
  y : Double,
  width : Double,
  height : Double,
) -> @core.Rect {
  @core.Rect::new(x~, y~, width~, height~)
}

///|
fn ios_ime_run(responder_handle : UInt64) -> Int32 {
  let host = @ios_ime.IosImeHost::new()
  if host.availability() != @ime.NativeReady {
    let reason = if host.reason().is_empty() {
      "iOS UIKit UITextInput native bridge is unavailable on this host"
    } else {
      host.reason()
    }
    host.dispose()
    return ios_ime_set_skipped(
      "SKIP: iOS UIKit UITextInput runtime is unavailable on this host: " +
      reason,
    )
  }
  if responder_handle == 0UL {
    host.dispose()
    return ios_ime_set_skipped(
      "SKIP: UIKit UITextInput proof responder is unavailable on this host",
    )
  }

  let mut failed_reason = ""
  let ready = match
    @ime.ImeCompositionHost::ime_host_reset_document(
      host,
      "hello ",
      6,
      @core.TextRange::new(start=6, end=6),
      @ime.ImeLimits::default(),
    ) {
    Ok(_) => true
    Err(_) => {
      failed_reason = "shared IME document reset failed"
      false
    }
  }
  let mut attach_ok = false
  if ready {
    match host.attach_responder(responder_handle) {
      Ok(_) => attach_ok = true
      Err(_) =>
        failed_reason = "UIKit UITextInput proof responder attachment failed"
    }
  }
  let attached = ready && attach_ok && host.attached()

  let start = if attached {
    ios_ime_ingest_raw(
      host,
      @engine.ios_raw_marked_range(),
      "",
      None,
      None,
      None,
    )
  } else {
    None
  }
  let start_ok = match start {
    Some(state) => state.revision == 1 && state.active
    None => false
  }
  let first_update = if start_ok {
    ios_ime_ingest_raw(
      host,
      @engine.ios_raw_set_marked_text(),
      "ni",
      Some(1),
      Some(0),
      Some(2),
    )
  } else {
    None
  }
  let first_update_ok = match first_update {
    Some(state) =>
      state.revision == 2 &&
      state.active &&
      state.preedit == "ni" &&
      state.caret_in_preedit == Some(1)
    None => false
  }
  let second_update = if first_update_ok {
    ios_ime_ingest_raw(
      host,
      @engine.ios_raw_set_marked_text(),
      "nihao",
      Some(3),
      Some(0),
      Some(5),
    )
  } else {
    None
  }
  let second_update_ok = match second_update {
    Some(state) =>
      state.revision == 3 &&
      state.active &&
      state.preedit == "nihao" &&
      state.caret_offset == 9 &&
      state.selection.start == 9 &&
      state.selection.end == 9
    None => false
  }
  let anchor_update = if second_update_ok {
    ios_ime_ingest_raw(host, @engine.ios_raw_first_rect(), "", None, None, None)
  } else {
    None
  }
  let anchor_update_ok = match anchor_update {
    Some(state) =>
      state.revision == 4 && state.anchor.status_label() == "absent"
    None => false
  }
  let committed = if anchor_update_ok {
    ios_ime_ingest_raw(
      host,
      @engine.ios_raw_insert_text(),
      "nihao",
      None,
      None,
      None,
    )
  } else {
    None
  }
  let commit_ok = match committed {
    Some(state) =>
      state.revision == 5 &&
      !state.active &&
      state.committed_text == "hello nihao" &&
      state.caret_offset == 11 &&
      state.selection.start == 11 &&
      state.selection.end == 11
    None => false
  }
  let second_start = if commit_ok {
    ios_ime_ingest_raw(
      host,
      @engine.ios_raw_marked_range(),
      "",
      None,
      None,
      None,
    )
  } else {
    None
  }
  let second_start_ok = match second_start {
    Some(state) => state.revision == 6 && state.active
    None => false
  }
  let second_preedit = if second_start_ok {
    ios_ime_ingest_raw(
      host,
      @engine.ios_raw_set_marked_text(),
      "yo",
      Some(1),
      Some(0),
      Some(2),
    )
  } else {
    None
  }
  let second_preedit_ok = match second_preedit {
    Some(state) => state.revision == 7 && state.preedit == "yo"
    None => false
  }
  let cancelled = if second_preedit_ok {
    ios_ime_ingest_raw(
      host,
      @engine.ios_raw_unmark_text(),
      "",
      None,
      None,
      None,
    )
  } else {
    None
  }
  let cancel_ok = match cancelled {
    Some(state) =>
      state.revision == 8 &&
      !state.active &&
      state.committed_text == "hello nihao" &&
      state.caret_offset == 11 &&
      state.selection.start == 11 &&
      state.selection.end == 11 &&
      state.preedit == ""
    None => false
  }
  let selected = if cancel_ok {
    ios_ime_ingest_raw(
      host,
      @engine.ios_raw_selected_range(),
      "",
      None,
      Some(11),
      Some(11),
    )
  } else {
    None
  }
  let selected_ok = match selected {
    Some(state) =>
      state.revision == 9 &&
      state.selection.start == 11 &&
      state.selection.end == 11
    None => false
  }

  if failed_reason.is_empty() &&
    !(ready &&
    attached &&
    start_ok &&
    first_update_ok &&
    second_update_ok &&
    anchor_update_ok &&
    commit_ok &&
    second_start_ok &&
    second_preedit_ok &&
    cancel_ok &&
    selected_ok) {
    failed_reason = "shared IME composition, raw mapping, or query sequence failed"
  }

  let mut anchored = false
  if failed_reason.is_empty() {
    let surface_ok = match
      @ime.ImeCompositionHost::ime_host_set_surface_geometry(
        host, 100.0, 50.0, 720.0,
      ) {
      Ok(_) => true
      Err(_) => false
    }
    let mapped : @core.Rect? = if surface_ok {
      match
        @ime.ImeCompositionHost::ime_host_anchor_to_screen(
          host,
          ios_ime_rect(10.0, 20.0, 40.0, 18.0),
        ) {
        Ok(rect) => Some(rect)
        Err(_) => None
      }
    } else {
      None
    }
    anchored = match mapped {
      Some(rect) =>
        rect.origin.x == 110.0 &&
        rect.origin.y == 70.0 &&
        rect.size.width == 40.0 &&
        rect.size.height == 18.0
      None => false
    }
    if !anchored {
      failed_reason = "UIKit firstRect anchor mapping failed"
    }
  }

  let mut observation_raw = ""
  let mut cleanup_raw = ""
  let mut cleanup_ok = false
  let mut bridge_detached = false
  if failed_reason.is_empty() {
    let observation = host.query_observation()
    if observation.code != 0 {
      failed_reason = "UIKit UITextInput runtime observation failed"
    } else {
      match ios_ime_extract_observation(observation.json) {
        Some((raw, fields)) =>
          if ios_ime_validate_native_observation(fields) {
            observation_raw = raw
          } else {
            failed_reason = "UIKit UITextInput runtime observation was incomplete or inconsistent"
          }
        None =>
          failed_reason = "UIKit UITextInput runtime observation JSON was malformed"
      }
    }
  }
  if failed_reason.is_empty() {
    match host.detach_responder() {
      Ok(_) => bridge_detached = true
      Err(_) =>
        failed_reason = "UIKit UITextInput proof responder detach failed"
    }
  }
  if failed_reason.is_empty() {
    let cleanup = host.cleanup_state(responder_handle)
    cleanup_raw = cleanup.json
    cleanup_ok = cleanup.code == 0 && ios_ime_validate_cleanup(cleanup.json)
    if !cleanup_ok {
      failed_reason = "UIKit UITextInput bridge cleanup was unclean or incomplete"
    }
  }
  host.dispose()
  let disposed = host.availability() == @ime.Disposed &&
    host.native_handle() == 0UL &&
    !host.attached()
  if failed_reason.is_empty() && (!disposed || !bridge_detached) {
    failed_reason = "UIKit UITextInput adapter disposal or bridge detachment failed"
  }
  if failed_reason.is_empty() {
    ios_ime_report_bytes.val = @utf8.encode(
      ios_ime_format_passed_report(observation_raw, cleanup_raw),
      bom=false,
    )
    return 0
  }
  ios_ime_set_failed("FAILED: \{failed_reason}")
}

///|
#export_name("moui_ios_ime_run")
pub fn ios_ime_run_export(responder_handle : UInt64) -> Int32 {
  ios_ime_run(responder_handle)
}

///|
#export_name("moui_ios_ime_report")
pub fn ios_ime_report_bytes_export() -> Bytes {
  ios_ime_report_bytes.val
}

///|
#export_name("moui_ios_ime_report_length")
pub fn ios_ime_report_length_export() -> Int32 {
  ios_ime_report_bytes.val.length()
}
