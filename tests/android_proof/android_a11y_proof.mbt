///|
/// Bounded managed-emulator proof for the Android AccessibilityNodeProvider
/// route. This publishes a fixed six-node tree through AndroidAccessibilityHost,
/// attaches the real proof View, exercises portable focus/announcement policy,
/// queries the real in-process provider objects retained by the View, routes
/// supported actions into the shared engine queue, and verifies cleanup. The
/// report never claims TalkBack, AccessibilityService, inspector, screen-reader,
/// physical-device L3, or mobile accessibility parity.

///|
let android_a11y_report_bytes : Ref[Bytes] = Ref(b"")

///|
let android_a11y_runtime_boundary : String = "android-emulator-accessibility-node-provider-in-process-query-action-not-talkback-not-accessibility-service-not-inspector-not-physical-device-L3"

///|
let android_a11y_cleanup_boundary : String = "android-emulator-runner-validates-launch-exit-status-and-terminates-uninstalls-proof-apk"

///|
fn android_a11y_rect(
  x : Double,
  y : Double,
  width : Double,
  height : Double,
) -> @core.Rect {
  @core.Rect::new(x~, y~, width~, height~)
}

///|
fn android_a11y_spec(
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
fn android_a11y_tree() -> @a11y.AccessibilityTree {
  match
    @a11y.AccessibilityTree::build(
      "root",
      [
        android_a11y_spec(
          "root",
          @a11y.Group,
          android_a11y_rect(0.0, 0.0, 320.0, 240.0),
        ),
        android_a11y_spec(
          "save",
          @a11y.Button,
          android_a11y_rect(10.0, 10.0, 80.0, 30.0),
          parent_id="root",
          label="Save",
        ),
        android_a11y_spec(
          "status",
          @a11y.StaticText,
          android_a11y_rect(10.0, 50.0, 180.0, 24.0),
          parent_id="root",
          label="Status",
          state={
            ..@a11y.AccessibilityState::default(),
            visible: false,
            live_region: @a11y.LiveRegion::Polite,
          },
          actions=[@a11y.Focus],
        ),
        android_a11y_spec(
          "field",
          @a11y.TextField,
          android_a11y_rect(10.0, 90.0, 180.0, 30.0),
          parent_id="root",
          label="Name",
          value="Ada",
          state={
            ..@a11y.AccessibilityState::default(),
            focused: true,
            selected: true,
          },
        ),
        android_a11y_spec(
          "checkbox",
          @a11y.Checkbox,
          android_a11y_rect(10.0, 130.0, 120.0, 30.0),
          parent_id="root",
          label="Enable animations",
          state={ ..@a11y.AccessibilityState::default(), checked: Some(true), },
        ),
        android_a11y_spec(
          "disabled",
          @a11y.Button,
          android_a11y_rect(10.0, 170.0, 80.0, 30.0),
          parent_id="root",
          label="Disabled",
          state={ ..@a11y.AccessibilityState::default(), enabled: false, },
        ),
      ],
      @a11y.AccessibilityLimits::default(),
    ) {
    Ok(tree) => tree
    Err(error) =>
      abort("Android accessibility proof tree is invalid: \{error.message()}")
  }
}

///|
fn android_a11y_json_escape(value : String) -> String {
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
fn android_a11y_basic_report(status : String, reason : String) -> String {
  let builder = StringBuilder()
  builder.write_string(
    "{\"schemaVersion\":1,\"kind\":\"moui-sun-android-a11y-proof\",",
  )
  builder.write_string("\"status\":\"")
  builder.write_string(android_a11y_json_escape(status))
  builder.write_string("\",\"reason\":\"")
  builder.write_string(android_a11y_json_escape(reason))
  builder.write_string("\",\"evidenceBoundary\":\"")
  builder.write_string(android_a11y_runtime_boundary)
  builder.write_string("\"}")
  builder.to_string()
}

///|
fn android_a11y_set_report(status : String, reason : String) -> Int32 {
  android_a11y_report_bytes.val = @utf8.encode(
    android_a11y_basic_report(status, reason),
    bom=false,
  )
  if status == "failed" {
    1
  } else if status == "skipped" {
    2
  } else {
    0
  }
}

///|
pub fn android_a11y_failure_reason(stage : String, detail : String) -> String {
  if detail.length() == 0 {
    "FAILED: " + stage
  } else {
    "FAILED: " + stage + ": " + detail
  }
}

///|
fn android_a11y_first_failure(
  current : String?,
  stage : String,
  detail : String,
) -> String? {
  match current {
    Some(reason) => Some(reason)
    None => Some(android_a11y_failure_reason(stage, detail))
  }
}

///|
fn android_a11y_parse_json(text : String) -> @json.Json? {
  let parsed = @json.parse(text) catch { _ => return None }
  Some(parsed)
}

///|
fn android_a11y_json_object(value : @json.Json?) -> Map[String, @json.Json]? {
  match value {
    Some(@json.Json::Object(fields)) => Some(fields)
    _ => None
  }
}

///|
fn android_a11y_json_has_bool(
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
fn android_a11y_json_has_int(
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
fn android_a11y_json_has_string(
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
fn android_a11y_observation_keys() -> Array[String] {
  [
    "actions", "announcements", "focus", "nodes", "portableTree", "provider", "runtime",
  ]
}

///|
fn android_a11y_extract_observation(
  raw : String,
) -> (String, Map[String, @json.Json])? {
  let document = match android_a11y_json_object(android_a11y_parse_json(raw)) {
    Some(fields) => fields
    None => return None
  }
  if !android_a11y_json_has_bool(document, "allExpectationsMet", true) {
    return None
  }
  match document.get("errors") {
    Some(@json.Json::Array(errors)) => if errors.length() != 0 { return None }
    _ => return None
  }
  let observation = match
    android_a11y_json_object(document.get("observation")) {
    Some(fields) => fields
    None => return None
  }
  if observation.length() != 7 {
    return None
  }
  for key in android_a11y_observation_keys() {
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
fn android_a11y_validate_cleanup(raw : String) -> Bool {
  let fields = match android_a11y_json_object(android_a11y_parse_json(raw)) {
    Some(value) => value
    None => return false
  }
  if fields.length() != 10 {
    return false
  }
  android_a11y_json_has_bool(fields, "bridgeDisposed", true) &&
  android_a11y_json_has_bool(fields, "containerDetached", true) &&
  android_a11y_json_has_int(fields, "containerElementCountAfterDispose", 0) &&
  android_a11y_json_has_bool(fields, "leakedProcessesObserved", false) &&
  android_a11y_json_has_string(
    fields, "processCleanupBoundary", android_a11y_cleanup_boundary,
  ) &&
  android_a11y_json_has_bool(fields, "registryRemoved", true) &&
  android_a11y_json_has_int(fields, "retainedBridgeObjectCount", 0) &&
  android_a11y_json_has_int(fields, "retainedElementObjectCount", 0) &&
  android_a11y_json_has_int(fields, "retainedRuntimeObjectCount", 0) &&
  android_a11y_json_has_int(fields, "spawnedProcessCount", 0)
}

///|
fn android_a11y_fnv1a64(bytes : Bytes) -> UInt64 {
  let mut hash : UInt64 = 14695981039346656037UL
  for index in 0..<bytes.length() {
    hash = (hash ^ bytes[index].to_uint64()) * 1099511628211UL
  }
  hash
}

///|
fn android_a11y_json_has_unsupported_claims(
  observation : Map[String, @json.Json],
) -> Bool {
  match observation.get("runtime") {
    Some(@json.Json::Object(_runtime)) =>
      android_a11y_json_map_has_forbidden_claims(observation)
    _ => true
  }
}

///|
fn android_a11y_normalize_claim_key(key : String) -> String {
  let builder = StringBuilder(capacity=key.length())
  for ch in key.to_lower() {
    let code = ch.to_int()
    if (code >= 0x61 && code <= 0x7A) || (code >= 0x30 && code <= 0x39) {
      builder.write_char(ch)
    }
  }
  builder.to_string()
}

///|
fn android_a11y_json_map_has_forbidden_claims(
  fields : Map[String, @json.Json],
) -> Bool {
  let mut found = false
  for (key, nested) in fields {
    let normalized = android_a11y_normalize_claim_key(key)
    if !found &&
      (
        normalized == "talkback" ||
        normalized == "servicebinding" ||
        normalized == "inspector" ||
        normalized == "screenreader" ||
        normalized == "physicaldevicel3" ||
        normalized == "mobileaccessibilityparity" ||
        normalized == "accessibilitysupported" ||
        android_a11y_json_has_forbidden_claim_fields(nested)
      ) {
      found = true
    }
  }
  found
}

///|
fn android_a11y_json_has_forbidden_claim_fields(value : @json.Json) -> Bool {
  match value {
    @json.Json::Object(fields) =>
      android_a11y_json_map_has_forbidden_claims(fields)
    @json.Json::Array(items) => {
      let mut found = false
      for item in items {
        if !found && android_a11y_json_has_forbidden_claim_fields(item) {
          found = true
        }
      }
      found
    }
    _ => false
  }
}

///|
fn android_a11y_queue_item_ok(
  item : Map[String, @json.Json],
  node_id : String,
  revision : Int32,
  action : String,
  value : String?,
) -> Bool {
  if !android_a11y_json_has_string(item, "nodeId", node_id) ||
    !android_a11y_json_has_int(item, "revision", revision) ||
    !android_a11y_json_has_string(item, "action", action) {
    return false
  }
  match value {
    None =>
      match item.get("value") {
        Some(@json.Json::Null) => true
        _ => false
      }
    Some(expected) => android_a11y_json_has_string(item, "value", expected)
  }
}

///|
fn android_a11y_validate_actions(observation : Map[String, @json.Json]) -> Bool {
  let actions = match android_a11y_json_object(observation.get("actions")) {
    Some(fields) => fields
    None => return false
  }
  let supported = match actions.get("supported") {
    Some(@json.Json::Array(items)) => items
    _ => return false
  }
  let rejected = match actions.get("rejected") {
    Some(@json.Json::Array(items)) => items
    _ => return false
  }
  let queue = match actions.get("engineQueue") {
    Some(@json.Json::Array(items)) => items
    _ => return false
  }
  if supported.length() != 3 ||
    rejected.length() != 4 ||
    queue.length() != 3 ||
    !android_a11y_json_has_int(actions, "queueCountBefore", 0) ||
    !android_a11y_json_has_int(actions, "queueCountAfterSupported", 3) ||
    !android_a11y_json_has_int(actions, "queueCountAfterRejected", 3) {
    return false
  }
  let first = match android_a11y_json_object(Some(queue[0])) {
    Some(fields) => fields
    None => return false
  }
  let second = match android_a11y_json_object(Some(queue[1])) {
    Some(fields) => fields
    None => return false
  }
  let third = match android_a11y_json_object(Some(queue[2])) {
    Some(fields) => fields
    None => return false
  }
  android_a11y_queue_item_ok(first, "save", 1, "Press", None) &&
  android_a11y_queue_item_ok(second, "field", 1, "Focus", None) &&
  android_a11y_queue_item_ok(
    third,
    "field",
    1,
    "SetValue",
    Some("Ada Lovelace"),
  )
}

///|
fn android_a11y_validate_runtime_and_announcements(
  observation : Map[String, @json.Json],
) -> Bool {
  let runtime = match android_a11y_json_object(observation.get("runtime")) {
    Some(fields) => fields
    None => return false
  }
  let announcements = match
    android_a11y_json_object(observation.get("announcements")) {
    Some(fields) => fields
    None => return false
  }
  let focus = match android_a11y_json_object(observation.get("focus")) {
    Some(fields) => fields
    None => return false
  }
  let tree = match android_a11y_json_object(observation.get("portableTree")) {
    Some(fields) => fields
    None => return false
  }
  !android_a11y_json_has_unsupported_claims(observation) &&
  android_a11y_json_has_string(
    runtime, "boundary", android_a11y_runtime_boundary,
  ) &&
  android_a11y_json_has_string(runtime, "process", "same-app-process") &&
  android_a11y_json_has_int(announcements, "attempts", 2) &&
  android_a11y_json_has_bool(announcements, "deliveryClaimed", false) &&
  android_a11y_json_has_int(focus, "attempts", 1) &&
  android_a11y_json_has_bool(focus, "deliveryClaimed", false) &&
  android_a11y_json_has_bool(tree, "unchanged", true) &&
  android_a11y_json_has_int(tree, "beforeRevision", 1) &&
  android_a11y_json_has_int(tree, "afterRevision", 1) &&
  android_a11y_json_has_int(tree, "beforeNodeCount", 6) &&
  android_a11y_json_has_int(tree, "afterNodeCount", 6)
}

///|
fn android_a11y_format_passed_report(
  observation_raw : String,
  cleanup_raw : String,
) -> String {
  let merged_observation = observation_raw[:observation_raw.length() - 1].to_owned() +
    ",\"cleanup\":" +
    cleanup_raw +
    "}"
  let builder = StringBuilder()
  builder.write_string(
    "{\"schemaVersion\":1,\"kind\":\"moui-sun-android-a11y-proof\",",
  )
  builder.write_string("\"status\":\"passed\",\"reason\":\"\",")
  builder.write_string("\"evidenceBoundary\":\"")
  builder.write_string(android_a11y_runtime_boundary)
  builder.write_string("\",\"observation\":")
  builder.write_string(merged_observation)
  let payload_without_repeat_digest = builder.to_string() + "}"
  let digest = android_a11y_fnv1a64(
    @utf8.encode(payload_without_repeat_digest, bom=false),
  )
  builder.write_string(",\"repeatDigest\":\"fnv1a64:")
  builder.write_string(digest.to_string())
  builder.write_string("\"}")
  builder.to_string()
}

///|
fn android_a11y_run(view_handle : UInt64) -> Int32 {
  android_a11y_report_bytes.val = b""
  let host = @android_a11y.AndroidAccessibilityHost::new()
  if host.availability() !=
    @android_a11y.AndroidAccessibilityAvailability::NativeReady {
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
        "SKIP: Android AccessibilityNodeProvider runtime unavailable: " + reason
      }
    } else {
      "SKIP: Android AccessibilityNodeProvider runtime unavailable: host is not NativeReady"
    }
    return android_a11y_set_report("skipped", skip_reason)
  }
  let bridge = @a11y.AccessibilityBridge::new(host)
  let tree = android_a11y_tree()
  let mut first_failure : String? = None
  match bridge.publish(tree) {
    Ok(revision) =>
      if revision != 1 {
        first_failure = android_a11y_first_failure(
          first_failure,
          "publish",
          "returned revision \{revision}, expected 1",
        )
      }
    Err(error) =>
      first_failure = android_a11y_first_failure(
        first_failure,
        "publish",
        "rejected: \{error.message()}",
      )
  }
  let seam = bridge.host()
  match seam.attach_view(view_handle) {
    Ok(_) => ()
    Err(error) =>
      first_failure = android_a11y_first_failure(
        first_failure,
        "attach_view",
        "rejected: \{error.message()}",
      )
  }
  match bridge.request_focus("field") {
    Ok(_) => ()
    Err(error) =>
      first_failure = android_a11y_first_failure(
        first_failure,
        "request_focus(field)",
        "rejected: \{error.message()}",
      )
  }
  match bridge.request_focus("disabled") {
    Err(@a11y.DisabledNode(_)) => ()
    Err(error) =>
      first_failure = android_a11y_first_failure(
        first_failure,
        "request_focus(disabled)",
        "expected DisabledNode, got \{error.message()}",
      )
    Ok(_) =>
      first_failure = android_a11y_first_failure(
        first_failure, "request_focus(disabled)", "unexpectedly accepted a disabled node",
      )
  }
  match bridge.announce("Saved") {
    Ok(_) => ()
    Err(error) =>
      first_failure = android_a11y_first_failure(
        first_failure,
        "announce(Saved)",
        "rejected: \{error.message()}",
      )
  }
  match bridge.announce_live_region("status", "Ready") {
    Ok(_) => ()
    Err(error) =>
      first_failure = android_a11y_first_failure(
        first_failure,
        "announce_live_region(status)",
        "rejected: \{error.message()}",
      )
  }
  match bridge.announce_live_region("checkbox", "Ignored") {
    Err(@a11y.SilentLiveRegion(_)) => ()
    Err(error) =>
      first_failure = android_a11y_first_failure(
        first_failure,
        "announce_live_region(checkbox)",
        "expected SilentLiveRegion, got \{error.message()}",
      )
    Ok(_) =>
      first_failure = android_a11y_first_failure(
        first_failure, "announce_live_region(checkbox)", "unexpectedly accepted a silent live region",
      )
  }
  let setup_stats = seam.stats()
  if setup_stats.live_node_count != 6 {
    first_failure = android_a11y_first_failure(
      first_failure,
      "stats.live_node_count",
      "observed \{setup_stats.live_node_count}, expected 6",
    )
  }
  if seam.announcements().length() != 2 {
    first_failure = android_a11y_first_failure(
      first_failure,
      "stats.announcements",
      "observed \{seam.announcements().length()}, expected 2",
    )
  }
  if seam.focus_requests().length() != 1 {
    first_failure = android_a11y_first_failure(
      first_failure,
      "stats.focus_requests",
      "observed \{seam.focus_requests().length()}, expected 1",
    )
  }
  if seam.queued_actions().length() != 0 {
    first_failure = android_a11y_first_failure(
      first_failure,
      "stats.queued_actions",
      "observed \{seam.queued_actions().length()}, expected 0",
    )
  }
  match first_failure {
    Some(reason) => {
      host.dispose()
      return android_a11y_set_report("failed", reason)
    }
    None => ()
  }

  let observation = seam.observe_runtime(view_handle)
  if observation.code == 2 {
    host.dispose()
    return android_a11y_set_report("skipped", "SKIP: " + observation.json)
  }
  if observation.code != 0 {
    host.dispose()
    return android_a11y_set_report(
      "failed",
      "FAILED: Android provider observation did not meet expectations (code \{observation.code})",
    )
  }
  let extracted = match android_a11y_extract_observation(observation.json) {
    Some(value) => value
    None => {
      host.dispose()
      return android_a11y_set_report(
        "failed", "FAILED: Android provider observation JSON was malformed or incomplete",
      )
    }
  }
  let (observation_raw, raw_observation) = extracted
  let cleanup = seam.cleanup_state(view_handle)
  if cleanup.code != 0 || !android_a11y_validate_cleanup(cleanup.json) {
    host.dispose()
    return android_a11y_set_report(
      "failed",
      "FAILED: Android provider cleanup observation was not clean (code \{cleanup.code})",
    )
  }
  let mut post_failure : String? = None
  if !android_a11y_validate_actions(raw_observation) {
    post_failure = android_a11y_first_failure(
      post_failure, "observation", "provider observation action validation failed",
    )
  }
  if !android_a11y_validate_runtime_and_announcements(raw_observation) {
    post_failure = android_a11y_first_failure(
      post_failure, "runtime_observation", "provider runtime, focus, or announcement validation failed",
    )
  }
  let queued = seam.queued_actions()
  let mut set_value_ok = false
  if queued.length() == 3 {
    match queued[2].value {
      Some(value) => set_value_ok = value == "Ada Lovelace"
      None => ()
    }
  }
  if queued.length() != 3 {
    post_failure = android_a11y_first_failure(
      post_failure,
      "action_queue",
      "observed \{queued.length()} actions, expected 3",
    )
  } else if queued[0].node_id != "save" ||
    queued[0].revision != 1 ||
    queued[0].action != @a11y.Press ||
    queued[1].node_id != "field" ||
    queued[1].revision != 1 ||
    queued[1].action != @a11y.Focus ||
    queued[2].node_id != "field" ||
    queued[2].revision != 1 ||
    queued[2].action != @a11y.SetValue {
    post_failure = android_a11y_first_failure(
      post_failure, "action_queue", "expected Press(save), Focus(field), and SetValue(field) at revision 1",
    )
  } else if !set_value_ok {
    post_failure = android_a11y_first_failure(
      post_failure, "action_queue", "SetValue payload was not \"Ada Lovelace\"",
    )
  }
  if seam.published_revision() != 1 {
    post_failure = android_a11y_first_failure(
      post_failure,
      "portable_tree",
      "published revision \{seam.published_revision()}, expected 1",
    )
  }
  let post_stats = seam.stats()
  if post_stats.live_node_count != 6 {
    post_failure = android_a11y_first_failure(
      post_failure,
      "portable_tree",
      "live node count \{post_stats.live_node_count}, expected 6",
    )
  }
  if seam.focus_requests().length() != 1 {
    post_failure = android_a11y_first_failure(
      post_failure,
      "portable_tree",
      "focus request count \{seam.focus_requests().length()}, expected 1",
    )
  }
  if seam.announcements().length() != 2 {
    post_failure = android_a11y_first_failure(
      post_failure,
      "portable_tree",
      "announcement count \{seam.announcements().length()}, expected 2",
    )
  }
  host.dispose()
  match post_failure {
    Some(reason) => return android_a11y_set_report("failed", reason)
    None => ()
  }
  android_a11y_report_bytes.val = @utf8.encode(
    android_a11y_format_passed_report(observation_raw, cleanup.json),
    bom=false,
  )
  0
}

///|
#export_name("moui_android_a11y_run")
pub fn android_a11y_run_export(view_handle : UInt64) -> Int32 {
  android_a11y_run(view_handle)
}

///|
#export_name("moui_android_a11y_report")
pub fn android_a11y_report_bytes_export() -> Bytes {
  android_a11y_report_bytes.val
}

///|
#export_name("moui_android_a11y_report_length")
pub fn android_a11y_report_length_export() -> Int32 {
  android_a11y_report_bytes.val.length()
}
