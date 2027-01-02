///|
extern "C" fn engine_create_raw(platform : Int32) -> UInt64 = "moui_a11y_host_engine_create"

///|
extern "C" fn engine_dispose_raw(handle : UInt64) -> Unit = "moui_a11y_host_engine_dispose"

///|
extern "C" fn engine_publish_begin_raw(
  handle : UInt64,
  revision : Int32,
  node_count : Int32,
) -> Int32 = "moui_a11y_host_engine_publish_begin"

///|
#borrow(id, label, description, value)
extern "C" fn engine_publish_add_node_raw(
  handle : UInt64,
  id : Bytes,
  id_len : Int32,
  role : Int32,
  label : Bytes,
  label_len : Int32,
  description : Bytes,
  description_len : Int32,
  value : Bytes,
  value_len : Int32,
  x : Double,
  y : Double,
  width : Double,
  height : Double,
  state_flags : Int32,
  checked : Int32,
  expanded : Int32,
  live_region : Int32,
  action_mask : Int32,
  parent_index : Int32,
) -> Int32 = "moui_a11y_host_engine_publish_add_node"

///|
extern "C" fn engine_publish_commit_raw(handle : UInt64) -> Int32 = "moui_a11y_host_engine_publish_commit"

///|
extern "C" fn engine_publish_rollback_raw(handle : UInt64) -> Int32 = "moui_a11y_host_engine_publish_rollback"

///|
extern "C" fn engine_discard_last_announcement_raw(handle : UInt64) -> Int32 = "moui_a11y_host_engine_discard_last_announcement"

///|
extern "C" fn engine_discard_last_focus_request_raw(handle : UInt64) -> Int32 = "moui_a11y_host_engine_discard_last_focus_request"

///|
extern "C" fn engine_discard_last_action_request_raw(handle : UInt64) -> Int32 = "moui_a11y_host_engine_discard_last_action_request"

///|
extern "C" fn engine_live_revision_raw(handle : UInt64) -> Int32 = "moui_a11y_host_engine_live_revision"

///|
extern "C" fn engine_publish_count_raw(handle : UInt64) -> Int32 = "moui_a11y_host_engine_publish_count"

///|
extern "C" fn engine_live_node_count_raw(handle : UInt64) -> Int32 = "moui_a11y_host_engine_live_node_count"

///|
extern "C" fn engine_last_created_raw(handle : UInt64) -> Int32 = "moui_a11y_host_engine_last_created"

///|
extern "C" fn engine_last_retained_raw(handle : UInt64) -> Int32 = "moui_a11y_host_engine_last_retained"

///|
extern "C" fn engine_last_pruned_raw(handle : UInt64) -> Int32 = "moui_a11y_host_engine_last_pruned"

///|
extern "C" fn engine_last_focus_count_raw(handle : UInt64) -> Int32 = "moui_a11y_host_engine_last_focus_count"

///|
extern "C" fn engine_announcement_count_raw(handle : UInt64) -> Int32 = "moui_a11y_host_engine_announcement_count"

///|
extern "C" fn engine_focus_request_count_raw(handle : UInt64) -> Int32 = "moui_a11y_host_engine_focus_request_count"

///|
extern "C" fn engine_action_request_count_raw(handle : UInt64) -> Int32 = "moui_a11y_host_engine_action_request_count"

///|
extern "C" fn engine_reason_raw(handle : UInt64) -> Bytes = "moui_a11y_host_engine_reason"

///|
#borrow(node_id, message)
extern "C" fn engine_announce_raw(
  handle : UInt64,
  node_id : Bytes,
  node_id_len : Int32,
  has_node : Int32,
  message : Bytes,
  message_len : Int32,
  priority : Int32,
) -> Int32 = "moui_a11y_host_engine_announce"

///|
#borrow(node_id)
extern "C" fn engine_focus_raw(
  handle : UInt64,
  revision : Int32,
  node_id : Bytes,
  node_id_len : Int32,
) -> Int32 = "moui_a11y_host_engine_focus"

///|
#borrow(node_id, value)
extern "C" fn engine_enqueue_action_raw(
  handle : UInt64,
  revision : Int32,
  node_id : Bytes,
  node_id_len : Int32,
  action : Int32,
  value : Bytes,
  value_len : Int32,
  has_value : Int32,
) -> Int32 = "moui_a11y_host_engine_enqueue_action"

///|
extern "C" fn engine_announcements_json_raw(handle : UInt64) -> Bytes = "moui_a11y_host_engine_announcements_json"

///|
extern "C" fn engine_focus_json_raw(handle : UInt64) -> Bytes = "moui_a11y_host_engine_focus_json"

///|
extern "C" fn engine_actions_json_raw(handle : UInt64) -> Bytes = "moui_a11y_host_engine_actions_json"

///|
extern "C" fn engine_role_label_raw(role : Int32) -> Bytes = "moui_a11y_host_engine_role_label"

///|
extern "C" fn engine_macos_role_raw(role : Int32) -> Bytes = "moui_a11y_host_engine_macos_role"

///|
extern "C" fn engine_windows_control_type_raw(role : Int32) -> Int32 = "moui_a11y_host_engine_windows_control_type"

///|
extern "C" fn engine_linux_role_raw(role : Int32) -> Int32 = "moui_a11y_host_engine_linux_role"

///|
extern "C" fn engine_ios_trait_raw(role : Int32) -> Bytes = "moui_a11y_host_engine_ios_trait"

///|
extern "C" fn engine_android_role_raw(role : Int32) -> Bytes = "moui_a11y_host_engine_android_role"

///|
extern "C" fn engine_harmonyos_component_type_raw(role : Int32) -> Bytes = "moui_a11y_host_engine_harmonyos_component_type"

///|
extern "C" fn engine_action_label_raw(action : Int32) -> Bytes = "moui_a11y_host_engine_action_label"

///|
extern "C" fn engine_action_name_raw(platform : Int32, action : Int32) -> Bytes = "moui_a11y_host_engine_action_name"

///|
extern "C" fn engine_android_action_code_raw(action : Int32) -> Int32 = "moui_a11y_host_engine_android_action_code"

///|
extern "C" fn engine_android_action_for_code_raw(code : Int32) -> Int32 = "moui_a11y_host_engine_android_action_for_code"

///|
extern "C" fn engine_action_bit_raw(action : Int32) -> Int32 = "moui_a11y_host_engine_action_bit"

///|
extern "C" fn engine_windows_pattern_for_action_raw(action : Int32) -> Int32 = "moui_a11y_host_engine_windows_pattern_for_action"

///|
extern "C" fn engine_harmonyos_action_type_raw(action : Int32) -> Int32 = "moui_a11y_host_engine_harmonyos_action_type"

///|
extern "C" fn engine_macos_priority_raw(priority : Int32) -> Bytes = "moui_a11y_host_engine_macos_priority"

///|
extern "C" fn engine_ios_notification_raw(priority : Int32) -> Bytes = "moui_a11y_host_engine_ios_notification"

///|
extern "C" fn engine_windows_notification_processing_raw(
  priority : Int32,
) -> Int32 = "moui_a11y_host_engine_windows_notification_processing"

///|
extern "C" fn engine_linux_live_priority_raw(priority : Int32) -> Int32 = "moui_a11y_host_engine_linux_live_priority"

///|
extern "C" fn engine_linux_state_bitset_raw(
  state_flags : Int32,
  checked : Int32,
  expanded : Int32,
) -> Int32 = "moui_a11y_host_engine_linux_state_bitset"

///|
extern "C" fn engine_platform_fallback_reason_raw(platform : Int32) -> Bytes = "moui_a11y_host_engine_platform_fallback_reason"
