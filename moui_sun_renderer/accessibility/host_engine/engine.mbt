///|
fn decode_bytes(bytes : Bytes) -> String {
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
pub fn create_engine(platform : Int32) -> UInt64 {
  engine_create_raw(platform)
}

///|
pub fn dispose_engine(handle : UInt64) -> Unit {
  if handle != 0UL {
    engine_dispose_raw(handle)
  }
}

///|
pub fn engine_reason(handle : UInt64) -> String {
  if handle == 0UL {
    "host engine handle is zero"
  } else {
    decode_bytes(engine_reason_raw(handle))
  }
}

///|
pub(all) struct AccessibilityEngineStats {
  live_revision : Int32
  publish_count : Int32
  live_node_count : Int32
  last_created : Int32
  last_retained : Int32
  last_pruned : Int32
  last_focus_count : Int32
}

///|
pub fn engine_stats(handle : UInt64) -> AccessibilityEngineStats {
  if handle == 0UL {
    return {
      live_revision: 0,
      publish_count: 0,
      live_node_count: 0,
      last_created: 0,
      last_retained: 0,
      last_pruned: 0,
      last_focus_count: 0,
    }
  }
  {
    live_revision: engine_live_revision_raw(handle),
    publish_count: engine_publish_count_raw(handle),
    live_node_count: engine_live_node_count_raw(handle),
    last_created: engine_last_created_raw(handle),
    last_retained: engine_last_retained_raw(handle),
    last_pruned: engine_last_pruned_raw(handle),
    last_focus_count: engine_last_focus_count_raw(handle),
  }
}

///|
pub fn engine_announcement_count(handle : UInt64) -> Int32 {
  if handle == 0UL {
    0
  } else {
    engine_announcement_count_raw(handle)
  }
}

///|
pub fn engine_focus_request_count(handle : UInt64) -> Int32 {
  if handle == 0UL {
    0
  } else {
    engine_focus_request_count_raw(handle)
  }
}

///|
pub fn engine_action_request_count(handle : UInt64) -> Int32 {
  if handle == 0UL {
    0
  } else {
    engine_action_request_count_raw(handle)
  }
}

///|
pub fn engine_publish_tree(
  handle : UInt64,
  revision : Int32,
  tree : @a11y.AccessibilityTree,
) -> Int32 {
  if handle == 0UL {
    return 1
  }
  let nodes = tree.nodes()
  let status = engine_publish_begin_raw(handle, revision, nodes.length())
  if status != 0 {
    return status
  }
  let index_by_id : Map[String, Int32] = Map([])
  let mut index = 0
  for node in nodes {
    index_by_id.set(node.id(), index)
    index = index + 1
  }
  let mut position = 0
  for node in nodes {
    let parent_index = match node.parent_id() {
      Some(parent_id) =>
        match index_by_id.get(parent_id) {
          Some(parent) => parent
          None => -1
        }
      None => -1
    }
    let id_bytes = @utf8.encode(node.id())
    let label_bytes = @utf8.encode(node.label())
    let description_bytes = @utf8.encode(node.description())
    let value_bytes = @utf8.encode(node.value())
    let bounds = node.bounds()
    let state = node.state()
    let add_status = engine_publish_add_node_raw(
      handle,
      id_bytes,
      id_bytes.length(),
      role_code(node.role()),
      label_bytes,
      label_bytes.length(),
      description_bytes,
      description_bytes.length(),
      value_bytes,
      value_bytes.length(),
      bounds.origin.x,
      bounds.origin.y,
      bounds.size.width,
      bounds.size.height,
      state_flags(state),
      checked_code(state.checked),
      expanded_code(state.expanded),
      live_region_code(state.live_region),
      action_mask(node.actions()),
      parent_index,
    )
    if add_status != 0 {
      return add_status
    }
    position = position + 1
  }
  let _ = position
  engine_publish_commit_raw(handle)
}

///|
pub fn engine_publish_rollback(handle : UInt64) -> Unit {
  if handle != 0UL {
    let _ = engine_publish_rollback_raw(handle)
  }
}

///|
pub fn engine_discard_last_announcement(handle : UInt64) -> Unit {
  if handle != 0UL {
    let _ = engine_discard_last_announcement_raw(handle)
  }
}

///|
pub fn engine_discard_last_focus_request(handle : UInt64) -> Unit {
  if handle != 0UL {
    let _ = engine_discard_last_focus_request_raw(handle)
  }
}

///|
pub fn engine_discard_last_action_request(handle : UInt64) -> Unit {
  if handle != 0UL {
    let _ = engine_discard_last_action_request_raw(handle)
  }
}

///|
pub fn engine_announce(
  handle : UInt64,
  node_id : String?,
  message : String,
  priority : @a11y.AnnouncementPriority,
) -> Int32 {
  if handle == 0UL {
    return 1
  }
  let message_bytes = @utf8.encode(message)
  match node_id {
    Some(id) => {
      let id_bytes = @utf8.encode(id)
      engine_announce_raw(
        handle,
        id_bytes,
        id_bytes.length(),
        1,
        message_bytes,
        message_bytes.length(),
        priority_code(priority),
      )
    }
    None =>
      engine_announce_raw(
        handle,
        b"",
        0,
        0,
        message_bytes,
        message_bytes.length(),
        priority_code(priority),
      )
  }
}

///|
pub fn engine_focus(
  handle : UInt64,
  revision : Int32,
  node_id : String,
) -> Int32 {
  if handle == 0UL {
    return 1
  }
  let id_bytes = @utf8.encode(node_id)
  engine_focus_raw(handle, revision, id_bytes, id_bytes.length())
}

///|
pub fn engine_enqueue_action(
  handle : UInt64,
  revision : Int32,
  node_id : String,
  action : @a11y.AccessibilityAction,
  value : String?,
) -> Int32 {
  if handle == 0UL {
    return 1
  }
  let id_bytes = @utf8.encode(node_id)
  match value {
    Some(text) => {
      let value_bytes = @utf8.encode(text)
      engine_enqueue_action_raw(
        handle,
        revision,
        id_bytes,
        id_bytes.length(),
        action_code(action),
        value_bytes,
        value_bytes.length(),
        1,
      )
    }
    None =>
      engine_enqueue_action_raw(
        handle,
        revision,
        id_bytes,
        id_bytes.length(),
        action_code(action),
        b"",
        0,
        0,
      )
  }
}

///|
fn json_text(bytes : Bytes) -> String {
  decode_bytes(bytes)
}

///|
fn json_array_items(text : String) -> Array[@json.Json] {
  let document = @json.parse(text) catch { _ => return [] }
  match document {
    @json.Json::Array(items) => items
    _ => []
  }
}

///|
fn json_object(value : @json.Json) -> Map[String, @json.Json]? {
  match value {
    @json.Json::Object(fields) => Some(fields)
    _ => None
  }
}

///|
fn json_string_field(fields : Map[String, @json.Json], key : String) -> String? {
  match fields.get(key) {
    Some(@json.Json::String(value)) => Some(value)
    _ => None
  }
}

///|
fn json_optional_string_field(
  fields : Map[String, @json.Json],
  key : String,
) -> String? {
  match fields.get(key) {
    Some(@json.Json::String(value)) => Some(value)
    _ => None
  }
}

///|
fn json_number_field(fields : Map[String, @json.Json], key : String) -> Int32? {
  match fields.get(key) {
    Some(@json.Json::Number(value, ..)) => Some(value.to_int())
    _ => None
  }
}

///|
fn action_from_label(label : String) -> @a11y.AccessibilityAction {
  match label {
    "press" => @a11y.Press
    "focus" => @a11y.Focus
    "toggle" => @a11y.Toggle
    "set_value" => @a11y.SetValue
    "increment" => @a11y.Increment
    "decrement" => @a11y.Decrement
    "scroll" => @a11y.Scroll
    "show_menu" => @a11y.ShowMenu
    _ => @a11y.Dismiss
  }
}

///|
fn priority_from_label(label : String) -> @a11y.AnnouncementPriority {
  if label == "assertive" {
    @a11y.AnnouncementPriority::Assertive
  } else {
    @a11y.AnnouncementPriority::Polite
  }
}

///|
pub fn engine_announcements(
  handle : UInt64,
) -> Array[@a11y.AccessibilityAnnouncement] {
  let announcements : Array[@a11y.AccessibilityAnnouncement] = []
  if handle == 0UL {
    return announcements
  }
  for item in json_array_items(json_text(engine_announcements_json_raw(handle))) {
    match json_object(item) {
      Some(fields) => {
        let message = match json_string_field(fields, "message") {
          Some(value) => value
          None => continue
        }
        let priority = match json_string_field(fields, "priority") {
          Some(value) => priority_from_label(value)
          None => continue
        }
        let node_id = json_optional_string_field(fields, "nodeId")
        announcements.push(
          @a11y.AccessibilityAnnouncement::new(message~, priority~, node_id?),
        )
      }
      None => ()
    }
  }
  announcements
}

///|
pub fn engine_focus_requests(
  handle : UInt64,
) -> Array[@a11y.AccessibilityFocusRequest] {
  let requests : Array[@a11y.AccessibilityFocusRequest] = []
  if handle == 0UL {
    return requests
  }
  for item in json_array_items(json_text(engine_focus_json_raw(handle))) {
    match json_object(item) {
      Some(fields) => {
        let revision = match json_number_field(fields, "revision") {
          Some(value) => value
          None => continue
        }
        let node_id = match json_string_field(fields, "nodeId") {
          Some(value) => value
          None => continue
        }
        requests.push({ revision, node_id, })
      }
      None => ()
    }
  }
  requests
}

///|
pub fn engine_action_requests(
  handle : UInt64,
) -> Array[@a11y.AccessibilityPlatformActionRequest] {
  let requests : Array[@a11y.AccessibilityPlatformActionRequest] = []
  if handle == 0UL {
    return requests
  }
  for item in json_array_items(json_text(engine_actions_json_raw(handle))) {
    match json_object(item) {
      Some(fields) => {
        let revision = match json_number_field(fields, "revision") {
          Some(value) => value
          None => continue
        }
        let node_id = match json_string_field(fields, "nodeId") {
          Some(value) => value
          None => continue
        }
        let action_label = match json_string_field(fields, "action") {
          Some(value) => value
          None => continue
        }
        let value = json_optional_string_field(fields, "value")
        requests.push(
          @a11y.AccessibilityPlatformActionRequest::new(
            revision~,
            node_id~,
            action=action_from_label(action_label),
            value?,
          ),
        )
      }
      None => ()
    }
  }
  requests
}

///|
pub fn role_label(role : Int32) -> String {
  decode_bytes(engine_role_label_raw(role))
}

///|
pub fn macos_role(role : Int32) -> String {
  decode_bytes(engine_macos_role_raw(role))
}

///|
pub fn windows_control_type(role : Int32) -> Int32 {
  engine_windows_control_type_raw(role)
}

///|
pub fn linux_role(role : Int32) -> Int32 {
  engine_linux_role_raw(role)
}

///|
pub fn ios_trait(role : Int32) -> String {
  decode_bytes(engine_ios_trait_raw(role))
}

///|
pub fn android_role(role : Int32) -> String {
  decode_bytes(engine_android_role_raw(role))
}

///|
pub fn harmonyos_component_type(role : Int32) -> String {
  decode_bytes(engine_harmonyos_component_type_raw(role))
}

///|
pub fn action_label(action : Int32) -> String {
  decode_bytes(engine_action_label_raw(action))
}

///|
pub fn action_name(platform : Int32, action : Int32) -> String {
  decode_bytes(engine_action_name_raw(platform, action))
}

///|
pub fn android_action_code(action : Int32) -> Int32 {
  engine_android_action_code_raw(action)
}

///|
pub fn android_action_for_code(code : Int32) -> Int32 {
  engine_android_action_for_code_raw(code)
}

///|
pub fn action_bit(action : Int32) -> Int32 {
  engine_action_bit_raw(action)
}

///|
pub fn windows_pattern_for_action(action : Int32) -> Int32 {
  engine_windows_pattern_for_action_raw(action)
}

///|
pub fn harmonyos_action_type(action : Int32) -> Int32 {
  engine_harmonyos_action_type_raw(action)
}

///|
pub fn macos_priority_name(priority : Int32) -> String {
  decode_bytes(engine_macos_priority_raw(priority))
}

///|
pub fn ios_notification_name(priority : Int32) -> String {
  decode_bytes(engine_ios_notification_raw(priority))
}

///|
pub fn windows_notification_processing(priority : Int32) -> Int32 {
  engine_windows_notification_processing_raw(priority)
}

///|
pub fn linux_live_priority(priority : Int32) -> Int32 {
  engine_linux_live_priority_raw(priority)
}

///|
pub fn linux_state_bitset(
  state_flags_value : Int32,
  checked_value : Int32,
  expanded_value : Int32,
) -> Int32 {
  engine_linux_state_bitset_raw(
    state_flags_value, checked_value, expanded_value,
  )
}

///|
pub fn platform_fallback_reason(platform : Int32) -> String {
  decode_bytes(engine_platform_fallback_reason_raw(platform))
}

///|
pub fn status_name(status : Int32) -> String {
  match status {
    0 => "ok"
    1 => "unsupported"
    2 => "stale_revision"
    3 => "invalid_node"
    4 => "disabled_node"
    5 => "unsupported_action"
    6 => "missing_value"
    7 => "not_checkable"
    8 => "silent_live_region"
    9 => "empty_message"
    10 => "host_rejected"
    11 => "invalid_tree"
    _ => "unknown"
  }
}
