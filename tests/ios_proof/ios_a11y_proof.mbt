///|
/// Simulator proof for the iOS UIKit accessibility seam.
///
/// This runs inside the simulator proof app after the CPU route proof. It
/// publishes a fixed tree through `IosAccessibilityHost`, attaches the proof
/// view as the accessibility container, exercises focus and announcements,
/// then queries the real UIKit objects retained by the container and invokes
/// the real `accessibilityActivate` callback. A deterministic canonical JSON
/// observation is written as `Documents/ios-a11y.json`. A non-NativeReady
/// host produces an explicit `skipped` report with a bounded reason; the
/// report never claims VoiceOver, inspector, screen-reader, or physical-device
/// observation.

///|
let ios_a11y_report_bytes : Ref[Bytes] = Ref(b"")

///|
let ios_a11y_runtime_boundary : String = "ios-simulator-uikit-runtime-query-action-not-voiceover-not-inspector-not-screen-reader-not-physical-device-L3"

///|
let ios_a11y_cleanup_boundary : String = "simulator-runner-validates-launch-exit-status-and-terminates-uninstalls-bundle"

///|
fn ios_a11y_rect(
  x : Double,
  y : Double,
  width : Double,
  height : Double,
) -> @core.Rect {
  @core.Rect::new(x~, y~, width~, height~)
}

///|
fn ios_a11y_spec(
  id : String,
  role : @a11y.AccessibilityRole,
  bounds : @core.Rect,
  parent_id? : String,
  label~ : String = "",
  value~ : String = "",
  state? : @a11y.AccessibilityState,
  actions? : Array[@a11y.AccessibilityAction],
) -> @a11y.AccessibilityNodeSpec {
  @a11y.AccessibilityNodeSpec::new(
    id~,
    role~,
    bounds~,
    parent_id?,
    label~,
    value~,
    state?,
    actions?,
  )
}

///|
fn ios_a11y_tree() -> @a11y.AccessibilityTree {
  match
    @a11y.AccessibilityTree::build(
      "root",
      [
        ios_a11y_spec(
          "root",
          @a11y.Group,
          ios_a11y_rect(0.0, 0.0, 320.0, 240.0),
        ),
        ios_a11y_spec(
          "save",
          @a11y.Button,
          ios_a11y_rect(10.0, 10.0, 80.0, 30.0),
          parent_id="root",
          label="Save",
        ),
        ios_a11y_spec(
          "status",
          @a11y.StaticText,
          ios_a11y_rect(10.0, 50.0, 180.0, 24.0),
          parent_id="root",
          label="Status",
          state={
            ..@a11y.AccessibilityState::default(),
            live_region: @a11y.LiveRegion::Polite,
          },
          actions=[@a11y.Focus],
        ),
        ios_a11y_spec(
          "field",
          @a11y.TextField,
          ios_a11y_rect(10.0, 90.0, 180.0, 30.0),
          parent_id="root",
          label="Name",
          value="Ada",
        ),
        ios_a11y_spec(
          "checkbox",
          @a11y.Checkbox,
          ios_a11y_rect(10.0, 130.0, 120.0, 30.0),
          parent_id="root",
          label="Enable animations",
          state={ ..@a11y.AccessibilityState::default(), checked: Some(true), },
        ),
        ios_a11y_spec(
          "disabled",
          @a11y.Button,
          ios_a11y_rect(10.0, 170.0, 80.0, 30.0),
          parent_id="root",
          label="Disabled",
          state={ ..@a11y.AccessibilityState::default(), enabled: false, },
        ),
      ],
      @a11y.AccessibilityLimits::default(),
    ) {
    Ok(tree) => tree
    Err(error) =>
      abort("iOS accessibility proof tree is invalid: \{error.message()}")
  }
}

///|
fn ios_a11y_json_escape(value : String) -> String {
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
fn ios_a11y_fnv1a64(bytes : Bytes) -> UInt64 {
  let mut hash : UInt64 = 14695981039346656037UL
  for index in 0..<bytes.length() {
    hash = (hash ^ bytes[index].to_uint64()) * 1099511628211UL
  }
  hash
}

///|
fn ios_a11y_basic_report(status : String, reason : String) -> String {
  let builder = StringBuilder()
  builder.write_string(
    "{\"schemaVersion\":1,\"kind\":\"moui-sun-ios-a11y-proof\",",
  )
  builder.write_string("\"status\":\"")
  builder.write_string(ios_a11y_json_escape(status))
  builder.write_string("\",\"reason\":\"")
  builder.write_string(ios_a11y_json_escape(reason))
  builder.write_string("\",\"evidenceBoundary\":\"")
  builder.write_string(ios_a11y_runtime_boundary)
  builder.write_string("\"}")
  builder.to_string()
}

///|
fn ios_a11y_set_report(status : String, reason : String) -> Int32 {
  ios_a11y_report_bytes.val = @utf8.encode(
    ios_a11y_basic_report(status, reason),
    bom=false,
  )
  if status == "failed" {
    1
  } else {
    0
  }
}

///|
fn ios_a11y_parse_json(text : String) -> @json.Json? {
  let parsed = @json.parse(text) catch { _ => return None }
  Some(parsed)
}

///|
fn ios_a11y_json_object(value : @json.Json?) -> Map[String, @json.Json]? {
  match value {
    Some(@json.Json::Object(fields)) => Some(fields)
    _ => None
  }
}

///|
fn ios_a11y_json_has_bool(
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
fn ios_a11y_json_has_int(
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
fn ios_a11y_json_has_string(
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
fn ios_a11y_observation_keys() -> Array[String] {
  [
    "activation", "container", "elements", "focus", "notificationPosting", "portableTree",
    "runtime",
  ]
}

///|
/// Validate the native observation envelope and extract the canonical raw
/// observation object text so the proof report preserves native byte order.
fn ios_a11y_extract_observation(
  raw : String,
) -> (String, Map[String, @json.Json])? {
  let document = match ios_a11y_json_object(ios_a11y_parse_json(raw)) {
    Some(fields) => fields
    None => return None
  }
  if !ios_a11y_json_has_bool(document, "allExpectationsMet", true) {
    return None
  }
  match document.get("errors") {
    Some(@json.Json::Array(errors)) => if errors.length() != 0 { return None }
    _ => return None
  }
  let observation = match ios_a11y_json_object(document.get("observation")) {
    Some(fields) => fields
    None => return None
  }
  if observation.length() != 7 {
    return None
  }
  for key in ios_a11y_observation_keys() {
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
fn ios_a11y_validate_cleanup(raw : String) -> Bool {
  let fields = match ios_a11y_json_object(ios_a11y_parse_json(raw)) {
    Some(value) => value
    None => return false
  }
  if fields.length() != 10 {
    return false
  }
  ios_a11y_json_has_bool(fields, "bridgeDisposed", true) &&
  ios_a11y_json_has_bool(fields, "containerDetached", true) &&
  ios_a11y_json_has_int(fields, "containerElementCountAfterDispose", 0) &&
  ios_a11y_json_has_bool(fields, "leakedProcessesObserved", false) &&
  ios_a11y_json_has_string(
    fields, "processCleanupBoundary", ios_a11y_cleanup_boundary,
  ) &&
  ios_a11y_json_has_bool(fields, "registryRemoved", true) &&
  ios_a11y_json_has_int(fields, "retainedBridgeObjectCount", 0) &&
  ios_a11y_json_has_int(fields, "retainedElementObjectCount", 0) &&
  ios_a11y_json_has_int(fields, "retainedRuntimeObjectCount", 0) &&
  ios_a11y_json_has_int(fields, "spawnedProcessCount", 0)
}

///|
/// Build the deterministic passed report. The repeat digest is FNV-1a64 over
/// the exact UTF-8 payload before the trailing `repeatDigest` member, using
/// the fixed compact top-level member order emitted here.
fn ios_a11y_format_passed_report(
  observation_raw : String,
  cleanup_raw : String,
) -> String {
  let merged_observation = observation_raw[:observation_raw.length() - 1].to_owned() +
    ",\"cleanup\":" +
    cleanup_raw +
    "}"
  let builder = StringBuilder()
  builder.write_string(
    "{\"schemaVersion\":1,\"kind\":\"moui-sun-ios-a11y-proof\",",
  )
  builder.write_string("\"status\":\"passed\",\"reason\":\"\",")
  builder.write_string("\"evidenceBoundary\":\"")
  builder.write_string(ios_a11y_runtime_boundary)
  builder.write_string("\",\"observation\":")
  builder.write_string(merged_observation)
  let payload_without_repeat_digest = builder.to_string() + "}"
  let digest = ios_a11y_fnv1a64(
    @utf8.encode(payload_without_repeat_digest, bom=false),
  )
  builder.write_string(",\"repeatDigest\":\"fnv1a64:")
  builder.write_string(digest.to_string())
  builder.write_string("\"}")
  builder.to_string()
}

///|
fn ios_a11y_run(view_handle : UInt64) -> Int32 {
  let host = @ios_a11y.IosAccessibilityHost::new()
  if host.availability() != @ios_a11y.IosAccessibilityAvailability::NativeReady {
    let reason = host.reason()
    host.dispose()
    let skip_reason = if reason.length() > 0 {
      if reason.has_prefix("SKIP:") {
        reason
      } else if reason.contains("unavailable") ||
        reason.contains("not NativeReady") ||
        reason.contains("not available") {
        "SKIP: " + reason
      } else {
        "SKIP: iOS UIKit runtime unavailable: " + reason
      }
    } else {
      "SKIP: iOS UIKit runtime unavailable: host is not NativeReady"
    }
    return ios_a11y_set_report("skipped", skip_reason)
  }
  let bridge = @a11y.AccessibilityBridge::new(host)
  let tree = ios_a11y_tree()
  let mut failed = false
  match bridge.publish(tree) {
    Ok(revision) => if revision != 1 { failed = true }
    Err(_) => failed = true
  }
  let seam = bridge.host()
  match seam.attach_container(view_handle) {
    Ok(_) => ()
    Err(_) => failed = true
  }
  match bridge.request_focus("field") {
    Ok(_) => ()
    Err(_) => failed = true
  }
  match bridge.request_focus("disabled") {
    Err(@a11y.DisabledNode(_)) => ()
    _ => failed = true
  }
  match bridge.announce("Saved") {
    Ok(_) => ()
    Err(_) => failed = true
  }
  match bridge.announce_live_region("status", "Ready") {
    Ok(_) => ()
    Err(_) => failed = true
  }
  match bridge.announce_live_region("checkbox", "Ignored") {
    Err(@a11y.SilentLiveRegion(_)) => ()
    _ => failed = true
  }
  if seam.stats().live_node_count != 6 ||
    seam.announcements().length() != 2 ||
    seam.focus_requests().length() != 1 ||
    seam.queued_actions().length() != 0 {
    failed = true
  }
  if failed {
    host.dispose()
    return ios_a11y_set_report(
      "failed", "FAILED: UIKit accessibility seam setup or engine checks failed",
    )
  }

  let observation = seam.observe_runtime(view_handle)
  if observation.code == 2 {
    host.dispose()
    return ios_a11y_set_report("skipped", "SKIP: " + observation.json)
  }
  if observation.code != 0 {
    host.dispose()
    return ios_a11y_set_report(
      "failed",
      "FAILED: UIKit runtime observation did not meet expectations (code \{observation.code})",
    )
  }
  let extracted = match ios_a11y_extract_observation(observation.json) {
    Some(value) => value
    None => {
      host.dispose()
      return ios_a11y_set_report(
        "failed", "FAILED: UIKit runtime observation JSON was malformed or incomplete",
      )
    }
  }
  let (observation_raw, raw_observation) = extracted
  let cleanup = seam.cleanup_state(view_handle)
  if cleanup.code != 0 || !ios_a11y_validate_cleanup(cleanup.json) {
    host.dispose()
    return ios_a11y_set_report(
      "failed",
      "FAILED: UIKit runtime cleanup observation was not clean (code \{cleanup.code})",
    )
  }
  match raw_observation.get("activation") {
    Some(@json.Json::Object(activation)) =>
      if !ios_a11y_json_has_bool(activation, "result", true) ||
        !ios_a11y_json_has_bool(activation, "treeUnchanged", true) {
        failed = true
      }
    _ => failed = true
  }
  let queued = seam.queued_actions()
  if queued.length() != 1 ||
    queued[0].node_id != "save" ||
    queued[0].revision != 1 ||
    queued[0].action != @a11y.Press ||
    seam.published_revision() != 1 ||
    seam.stats().live_node_count != 6 ||
    seam.focus_requests().length() != 1 ||
    seam.announcements().length() != 2 {
    failed = true
  }
  host.dispose()
  if failed {
    return ios_a11y_set_report(
      "failed", "FAILED: UIKit runtime activation, queue, or portable-tree invariants failed",
    )
  }
  ios_a11y_report_bytes.val = @utf8.encode(
    ios_a11y_format_passed_report(observation_raw, cleanup.json),
    bom=false,
  )
  0
}

///|
#export_name("moui_ios_a11y_run")
pub fn ios_a11y_run_export(view_handle : UInt64) -> Int32 {
  ios_a11y_run(view_handle)
}

///|
#export_name("moui_ios_a11y_report")
pub fn ios_a11y_report_bytes_export() -> Bytes {
  ios_a11y_report_bytes.val
}

///|
#export_name("moui_ios_a11y_report_length")
pub fn ios_a11y_report_length_export() -> Int32 {
  ios_a11y_report_bytes.val.length()
}
