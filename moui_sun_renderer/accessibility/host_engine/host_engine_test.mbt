///|
fn host_engine_test_rect(
  x : Double,
  y : Double,
  width : Double,
  height : Double,
) -> @core.Rect {
  @core.Rect::new(x~, y~, width~, height~)
}

///|
fn host_engine_test_spec(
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
fn host_engine_test_tree(
  root_id : String,
  specs : Array[@a11y.AccessibilityNodeSpec],
) -> @a11y.AccessibilityTree {
  match
    @a11y.AccessibilityTree::build(
      root_id,
      specs,
      @a11y.AccessibilityLimits::default(),
    ) {
    Ok(tree) => tree
    Err(error) => abort("host engine test tree is invalid: \{error.message()}")
  }
}

///|
fn host_engine_test_first_tree() -> @a11y.AccessibilityTree {
  host_engine_test_tree("root", [
    host_engine_test_spec(
      "root",
      @a11y.Group,
      host_engine_test_rect(0.0, 0.0, 320.0, 240.0),
      label="Root",
    ),
    host_engine_test_spec(
      "save",
      @a11y.Button,
      host_engine_test_rect(10.0, 10.0, 80.0, 30.0),
      parent_id="root",
      label="Save",
    ),
    host_engine_test_spec(
      "status",
      @a11y.StaticText,
      host_engine_test_rect(10.0, 50.0, 180.0, 24.0),
      parent_id="root",
      label="Status",
      value="Ready",
      state={
        ..@a11y.AccessibilityState::default(),
        live_region: @a11y.LiveRegion::Polite,
      },
      actions=[@a11y.Focus],
    ),
    host_engine_test_spec(
      "field",
      @a11y.TextField,
      host_engine_test_rect(10.0, 130.0, 180.0, 30.0),
      parent_id="root",
      label="Name",
      value="Ada",
    ),
  ])
}

///|
fn host_engine_test_second_tree() -> @a11y.AccessibilityTree {
  host_engine_test_tree("root", [
    host_engine_test_spec(
      "root",
      @a11y.Group,
      host_engine_test_rect(0.0, 0.0, 320.0, 240.0),
      label="Root",
    ),
    host_engine_test_spec(
      "status",
      @a11y.StaticText,
      host_engine_test_rect(10.0, 50.0, 180.0, 24.0),
      parent_id="root",
      label="Status",
      value="Saved",
      state={
        ..@a11y.AccessibilityState::default(),
        live_region: @a11y.LiveRegion::Polite,
      },
      actions=[@a11y.Focus],
    ),
    host_engine_test_spec(
      "field",
      @a11y.TextField,
      host_engine_test_rect(10.0, 130.0, 180.0, 30.0),
      parent_id="root",
      label="Name",
      value="Ada",
    ),
  ])
}

///|
fn host_engine_test_action_tree() -> @a11y.AccessibilityTree {
  host_engine_test_tree("root", [
    host_engine_test_spec(
      "root",
      @a11y.Group,
      host_engine_test_rect(0.0, 0.0, 320.0, 240.0),
    ),
    host_engine_test_spec(
      "save",
      @a11y.Button,
      host_engine_test_rect(10.0, 10.0, 80.0, 30.0),
      parent_id="root",
      label="Save",
    ),
    host_engine_test_spec(
      "status",
      @a11y.StaticText,
      host_engine_test_rect(10.0, 50.0, 180.0, 24.0),
      parent_id="root",
      label="Status",
      state={
        ..@a11y.AccessibilityState::default(),
        live_region: @a11y.LiveRegion::Polite,
      },
      actions=[@a11y.Focus],
    ),
    host_engine_test_spec(
      "disabled",
      @a11y.Button,
      host_engine_test_rect(10.0, 90.0, 80.0, 30.0),
      parent_id="root",
      label="Disabled",
      state={ ..@a11y.AccessibilityState::default(), enabled: false, },
    ),
    host_engine_test_spec(
      "field",
      @a11y.TextField,
      host_engine_test_rect(10.0, 130.0, 180.0, 30.0),
      parent_id="root",
      label="Name",
      value="Ada",
    ),
    host_engine_test_spec(
      "toggle-bad",
      @a11y.Toggle,
      host_engine_test_rect(10.0, 170.0, 120.0, 30.0),
      parent_id="root",
      label="Toggle without checked state",
      actions=[@a11y.Toggle],
    ),
    host_engine_test_spec(
      "check",
      @a11y.Checkbox,
      host_engine_test_rect(10.0, 210.0, 120.0, 30.0),
      parent_id="root",
      label="Check",
      state={ ..@a11y.AccessibilityState::default(), checked: Some(true), },
      actions=[@a11y.Toggle],
    ),
  ])
}

///|
test "mapping tables cover the bounded role and action catalogs" {
  let role_labels : Array[String] = [
    "button", "checkbox", "radio", "toggle", "text_field", "static_text", "slider",
    "list", "list_item", "dialog", "image", "link", "progress", "group", "scroll_area",
    "custom",
  ]
  let mac_roles : Array[String] = [
    "AXButton", "AXCheckBox", "AXRadioButton", "AXCheckBox", "AXTextField", "AXStaticText",
    "AXSlider", "AXList", "AXRow", "AXWindow", "AXImage", "AXLink", "AXProgressIndicator",
    "AXGroup", "AXScrollArea", "AXUnknown",
  ]
  let windows_types : Array[Int32] = [
    50000, 50002, 50013, 50000, 50004, 50020, 50015, 50008, 50007, 50032, 50006,
    50005, 50012, 50026, 50033, 50025,
  ]
  let linux_roles : Array[Int32] = [
    43, 7, 44, 62, 79, 116, 51, 31, 32, 16, 27, 88, 42, 99, 49, 67,
  ]
  let ios_traits : Array[String] = [
    "button", "selected", "selected", "adjustable", "textField", "staticText", "adjustable",
    "none", "none", "none", "image", "link", "none", "none", "scrollable", "none",
  ]
  let android_roles : Array[String] = [
    "android.widget.Button", "android.widget.CheckBox", "android.widget.RadioButton",
    "android.widget.Switch", "android.widget.EditText", "android.widget.TextView",
    "android.widget.SeekBar", "android.widget.ListView", "android.widget.ListView",
    "android.app.Dialog", "android.widget.ImageView", "android.widget.TextView",
    "android.widget.ProgressBar", "android.view.ViewGroup", "android.widget.ScrollView",
    "android.view.View",
  ]
  let roles : Array[@a11y.AccessibilityRole] = [
    @a11y.Button,
    @a11y.Checkbox,
    @a11y.Radio,
    @a11y.Toggle,
    @a11y.TextField,
    @a11y.StaticText,
    @a11y.Slider,
    @a11y.List,
    @a11y.ListItem,
    @a11y.Dialog,
    @a11y.Image,
    @a11y.Link,
    @a11y.Progress,
    @a11y.Group,
    @a11y.ScrollArea,
    @a11y.Custom,
  ]
  assert_eq(roles.length(), 16)
  for index in 0..<roles.length() {
    let code = role_code(roles[index])
    assert_eq(code, index)
    assert_eq(role_label(code), role_labels[index])
    assert_eq(macos_role(code), mac_roles[index])
    assert_eq(windows_control_type(code), windows_types[index])
    assert_eq(linux_role(code), linux_roles[index])
    assert_eq(ios_trait(code), ios_traits[index])
    assert_eq(android_role(code), android_roles[index])
  }
  assert_eq(role_label(99), "invalid")
  assert_eq(macos_role(99), "AXUnknown")
  assert_eq(windows_control_type(99), 0)
  assert_eq(linux_role(99), 67)
  assert_eq(ios_trait(99), "none")
  assert_eq(android_role(99), "android.view.View")

  let action_labels : Array[String] = [
    "press", "focus", "toggle", "set_value", "increment", "decrement", "scroll",
    "show_menu", "dismiss",
  ]
  let mac_actions : Array[String] = [
    "press", "focus", "toggle", "setValue", "increment", "decrement", "scroll", "showMenu",
    "dismiss",
  ]
  let windows_actions : Array[String] = [
    "invoke", "focus", "toggle", "setValue", "increment", "decrement", "scroll",
    "showMenu", "dismiss",
  ]
  let linux_actions : Array[String] = [
    "click", "focus", "toggle", "set-value", "increment", "decrement", "scroll",
    "show-menu", "dismiss",
  ]
  let ios_actions : Array[String] = [
    "press", "focus", "toggle", "setValue", "increment", "decrement", "scroll", "showMenu",
    "dismiss",
  ]
  let android_actions : Array[String] = [
    "ACTION_CLICK", "ACTION_ACCESSIBILITY_FOCUS", "", "ACTION_SET_TEXT", "", "",
    "", "", "",
  ]
  let android_codes : Array[Int32] = [16, 64, 0, 2097152, 0, 0, 0, 0, 0]
  let windows_patterns : Array[Int32] = [
    10000, 0, 10015, 10002, 10003, 10003, 10004, 0, 10009,
  ]
  let actions : Array[@a11y.AccessibilityAction] = [
    @a11y.Press,
    @a11y.Focus,
    @a11y.Toggle,
    @a11y.SetValue,
    @a11y.Increment,
    @a11y.Decrement,
    @a11y.Scroll,
    @a11y.ShowMenu,
    @a11y.Dismiss,
  ]
  assert_eq(actions.length(), 9)
  for index in 0..<actions.length() {
    let code = action_code(actions[index])
    assert_eq(code, index)
    assert_eq(action_label(code), action_labels[index])
    assert_eq(action_name(macos_platform_code(), code), mac_actions[index])
    assert_eq(
      action_name(windows_platform_code(), code),
      windows_actions[index],
    )
    assert_eq(action_name(linux_platform_code(), code), linux_actions[index])
    assert_eq(action_name(ios_platform_code(), code), ios_actions[index])
    assert_eq(
      action_name(android_platform_code(), code),
      android_actions[index],
    )
    assert_eq(android_action_code(code), android_codes[index])
    assert_eq(action_bit(code), 1 << index)
    assert_eq(windows_pattern_for_action(code), windows_patterns[index])
  }
  assert_eq(action_label(99), "invalid")
  assert_eq(action_name(linux_platform_code(), 99), "")
  assert_eq(action_name(ios_platform_code(), 99), "")
  assert_eq(action_name(android_platform_code(), 99), "")
  assert_eq(android_action_code(99), 0)
  assert_eq(android_action_for_code(16), action_code(@a11y.Press))
  assert_eq(android_action_for_code(64), action_code(@a11y.Focus))
  assert_eq(android_action_for_code(2097152), action_code(@a11y.SetValue))
  assert_eq(android_action_for_code(99), -1)
  assert_eq(action_bit(99), 0)
  assert_eq(windows_pattern_for_action(99), 0)
}

///|
test "priority and state mappings preserve bounded platform encodings" {
  assert_eq(
    macos_priority_name(priority_code(@a11y.AnnouncementPriority::Polite)),
    "NSAccessibilityPriorityMedium",
  )
  assert_eq(
    macos_priority_name(priority_code(@a11y.AnnouncementPriority::Assertive)),
    "NSAccessibilityPriorityHigh",
  )
  assert_eq(
    windows_notification_processing(
      priority_code(@a11y.AnnouncementPriority::Polite),
    ),
    2,
  )
  assert_eq(
    windows_notification_processing(
      priority_code(@a11y.AnnouncementPriority::Assertive),
    ),
    1,
  )
  assert_eq(
    linux_live_priority(priority_code(@a11y.AnnouncementPriority::Polite)),
    1,
  )
  assert_eq(
    linux_live_priority(priority_code(@a11y.AnnouncementPriority::Assertive)),
    2,
  )
  assert_eq(macos_priority_name(99), "")
  assert_eq(
    ios_notification_name(priority_code(@a11y.AnnouncementPriority::Polite)),
    "UIAccessibilityAnnouncementNotification",
  )
  assert_eq(
    ios_notification_name(priority_code(@a11y.AnnouncementPriority::Assertive)),
    "UIAccessibilityAnnouncementNotification",
  )
  assert_eq(ios_notification_name(99), "")
  assert_eq(ios_platform_code(), 4)
  assert_eq(android_platform_code(), 5)

  let state = {
    ..@a11y.AccessibilityState::default(),
    focused: true,
    selected: true,
    checked: Some(true),
    expanded: Some(true),
    busy: true,
  }
  assert_eq(state_flags(state), 0x1 | 0x2 | 0x4 | 0x8 | 0x10)
  assert_eq(checked_code(state.checked), 2)
  assert_eq(expanded_code(state.expanded), 2)
  assert_eq(live_region_code(state.live_region), 0)
  assert_eq(action_mask([@a11y.Press, @a11y.Focus]), 1 | (1 << 1))
  assert_eq(checked_code(Some(false)), 1)
  assert_eq(expanded_code(None), 0)

  let expected_bits = (1 << 8) |
    (1 << 24) |
    (1 << 30) |
    (1 << 25) |
    (1 << 12) |
    (1 << 11) |
    (1 << 23) |
    (1 << 4) |
    (1 << 10) |
    (1 << 3)
  assert_eq(linux_state_bitset(state_flags(state), 2, 2), expected_bits)
  assert_eq(linux_state_bitset(0, 1, 1), 0)
}

///|
test "engine publishes, retains, prunes, rejects stale revisions, and rolls back" {
  let handle = create_engine(macos_platform_code())
  assert_true(handle != 0UL)
  assert_eq(engine_publish_tree(handle, 1, host_engine_test_first_tree()), 0)
  let first = engine_stats(handle)
  assert_eq(first.live_revision, 1)
  assert_eq(first.publish_count, 1)
  assert_eq(first.live_node_count, 4)
  assert_eq(first.last_created, 4)
  assert_eq(first.last_retained, 0)
  assert_eq(first.last_pruned, 0)

  assert_eq(engine_publish_tree(handle, 2, host_engine_test_second_tree()), 0)
  let second = engine_stats(handle)
  assert_eq(second.live_revision, 2)
  assert_eq(second.publish_count, 2)
  assert_eq(second.live_node_count, 3)
  assert_eq(second.last_created, 0)
  assert_eq(second.last_retained, 3)
  assert_eq(second.last_pruned, 1)

  assert_eq(engine_publish_tree(handle, 2, host_engine_test_second_tree()), 2)
  assert_eq(engine_publish_tree(handle, 1, host_engine_test_first_tree()), 2)
  assert_eq(engine_stats(handle).live_revision, 2)
  assert_eq(engine_stats(handle).live_node_count, 3)

  assert_eq(engine_publish_tree(handle, 3, host_engine_test_first_tree()), 0)
  assert_eq(engine_stats(handle).live_revision, 3)
  engine_publish_rollback(handle)
  let rolled_back = engine_stats(handle)
  assert_eq(rolled_back.live_revision, 2)
  assert_eq(rolled_back.live_node_count, 3)
  assert_eq(rolled_back.publish_count, 2)
  assert_eq(engine_publish_tree(handle, 3, host_engine_test_first_tree()), 0)
  assert_eq(engine_stats(handle).live_revision, 3)

  dispose_engine(handle)
  assert_eq(engine_stats(0UL).live_revision, 0)
  assert_eq(engine_publish_tree(0UL, 1, host_engine_test_first_tree()), 1)
  assert_eq(engine_announcements(0UL), [])
  assert_eq(engine_focus_requests(0UL), [])
  assert_eq(engine_action_requests(0UL), [])
  assert_eq(engine_reason(0UL), "host engine handle is zero")
}

///|
test "engine queues focus, announcements, and actions without mutating the live tree" {
  let handle = create_engine(linux_platform_code())
  assert_eq(engine_publish_tree(handle, 1, host_engine_test_action_tree()), 0)

  assert_eq(engine_focus(handle, 1, "status"), 0)
  assert_eq(engine_focus(handle, 0, "status"), 2)
  assert_eq(engine_focus(handle, 1, "missing"), 3)
  assert_eq(engine_focus(handle, 1, "disabled"), 4)
  assert_eq(engine_focus(handle, 1, "root"), 5)
  assert_eq(engine_focus_request_count(handle), 1)
  let focus_requests = engine_focus_requests(handle)
  assert_eq(focus_requests.length(), 1)
  assert_eq(focus_requests[0].revision, 1)
  assert_eq(focus_requests[0].node_id, "status")

  assert_eq(
    engine_announce(handle, None, "Saved", @a11y.AnnouncementPriority::Polite),
    0,
  )
  assert_eq(
    engine_announce(
      handle,
      None,
      "Connection lost",
      @a11y.AnnouncementPriority::Assertive,
    ),
    0,
  )
  assert_eq(
    engine_announce(
      handle,
      Some("status"),
      "Ready",
      @a11y.AnnouncementPriority::Polite,
    ),
    0,
  )
  assert_eq(
    engine_announce(
      handle,
      Some("status"),
      "",
      @a11y.AnnouncementPriority::Polite,
    ),
    9,
  )
  assert_eq(
    engine_announce(
      handle,
      Some("save"),
      "Ignored",
      @a11y.AnnouncementPriority::Polite,
    ),
    8,
  )
  assert_eq(
    engine_announce(
      handle,
      Some("status"),
      "Wrong priority",
      @a11y.AnnouncementPriority::Assertive,
    ),
    10,
  )
  assert_eq(
    engine_announce(
      handle,
      Some("missing"),
      "Missing",
      @a11y.AnnouncementPriority::Polite,
    ),
    3,
  )
  assert_eq(engine_announcement_count(handle), 3)
  let announcements = engine_announcements(handle)
  assert_eq(announcements.length(), 3)
  assert_eq(announcements[0].message, "Saved")
  assert_eq(announcements[0].priority, @a11y.AnnouncementPriority::Polite)
  assert_eq(announcements[1].priority, @a11y.AnnouncementPriority::Assertive)
  assert_eq(announcements[2].node_id, Some("status"))
  assert_eq(announcements[2].message, "Ready")
  engine_discard_last_announcement(handle)
  assert_eq(engine_announcement_count(handle), 2)

  assert_eq(engine_enqueue_action(handle, 1, "save", @a11y.Press, None), 0)
  assert_eq(
    engine_enqueue_action(
      handle,
      1,
      "field",
      @a11y.SetValue,
      Some("Ada Lovelace"),
    ),
    0,
  )
  assert_eq(engine_enqueue_action(handle, 1, "check", @a11y.Toggle, None), 0)
  assert_eq(engine_enqueue_action(handle, 0, "save", @a11y.Press, None), 2)
  assert_eq(engine_enqueue_action(handle, 1, "missing", @a11y.Press, None), 3)
  assert_eq(engine_enqueue_action(handle, 1, "disabled", @a11y.Press, None), 4)
  assert_eq(engine_enqueue_action(handle, 1, "field", @a11y.Increment, None), 5)
  assert_eq(engine_enqueue_action(handle, 1, "field", @a11y.SetValue, None), 6)
  assert_eq(
    engine_enqueue_action(handle, 1, "toggle-bad", @a11y.Toggle, None),
    7,
  )
  assert_eq(engine_action_request_count(handle), 3)
  let actions = engine_action_requests(handle)
  assert_eq(actions.length(), 3)
  assert_eq(actions[0].revision, 1)
  assert_eq(actions[0].node_id, "save")
  assert_eq(actions[0].action, @a11y.Press)
  assert_eq(actions[0].value, None)
  assert_eq(actions[1].node_id, "field")
  assert_eq(actions[1].action, @a11y.SetValue)
  assert_eq(actions[1].value, Some("Ada Lovelace"))
  assert_eq(actions[2].node_id, "check")
  assert_eq(actions[2].action, @a11y.Toggle)

  let stats = engine_stats(handle)
  assert_eq(stats.live_revision, 1)
  assert_eq(stats.live_node_count, 7)
  assert_eq(stats.last_focus_count, 0)
  dispose_engine(handle)
  assert_eq(engine_reason(0UL), "host engine handle is zero")
}
