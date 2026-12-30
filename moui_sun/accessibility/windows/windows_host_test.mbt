///|
fn windows_a11y_test_rect(
  x : Double,
  y : Double,
  width : Double,
  height : Double,
) -> @geometry.Rect {
  @geometry.Rect::new(x~, y~, width~, height~)
}

///|
fn windows_a11y_test_spec(
  id : String,
  role : @a11y.AccessibilityRole,
  bounds : @geometry.Rect,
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
fn windows_a11y_test_tree(
  specs : Array[@a11y.AccessibilityNodeSpec],
) -> @a11y.AccessibilityTree {
  match
    @a11y.AccessibilityTree::build(
      "root",
      specs,
      @a11y.AccessibilityLimits::default(),
    ) {
    Ok(tree) => tree
    Err(error) =>
      abort("Windows accessibility test tree is invalid: \{error.message()}")
  }
}

///|
fn windows_a11y_test_first_tree() -> @a11y.AccessibilityTree {
  windows_a11y_test_tree([
    windows_a11y_test_spec(
      "root",
      @a11y.Group,
      windows_a11y_test_rect(0.0, 0.0, 320.0, 240.0),
    ),
    windows_a11y_test_spec(
      "save",
      @a11y.Button,
      windows_a11y_test_rect(10.0, 10.0, 80.0, 30.0),
      parent_id="root",
      label="Save",
    ),
    windows_a11y_test_spec(
      "status",
      @a11y.StaticText,
      windows_a11y_test_rect(10.0, 50.0, 180.0, 24.0),
      parent_id="root",
      label="Status",
      state={
        ..@a11y.AccessibilityState::default(),
        live_region: @a11y.LiveRegion::Polite,
      },
      actions=[@a11y.Focus],
    ),
  ])
}

///|
fn windows_a11y_test_second_tree() -> @a11y.AccessibilityTree {
  windows_a11y_test_tree([
    windows_a11y_test_spec(
      "root",
      @a11y.Group,
      windows_a11y_test_rect(0.0, 0.0, 320.0, 240.0),
    ),
    windows_a11y_test_spec(
      "status",
      @a11y.StaticText,
      windows_a11y_test_rect(10.0, 50.0, 180.0, 24.0),
      parent_id="root",
      label="Status",
      state={
        ..@a11y.AccessibilityState::default(),
        live_region: @a11y.LiveRegion::Polite,
      },
      actions=[@a11y.Focus],
    ),
    windows_a11y_test_spec(
      "field",
      @a11y.TextField,
      windows_a11y_test_rect(10.0, 90.0, 180.0, 30.0),
      parent_id="root",
      label="Name",
      value="Ada",
    ),
    windows_a11y_test_spec(
      "checkbox",
      @a11y.Checkbox,
      windows_a11y_test_rect(10.0, 130.0, 120.0, 30.0),
      parent_id="root",
      label="Enable animations",
      state={ ..@a11y.AccessibilityState::default(), checked: Some(true), },
    ),
    windows_a11y_test_spec(
      "disabled",
      @a11y.Button,
      windows_a11y_test_rect(10.0, 170.0, 80.0, 30.0),
      parent_id="root",
      label="Disabled",
      state={ ..@a11y.AccessibilityState::default(), enabled: false, },
    ),
    windows_a11y_test_spec(
      "toggle-bad",
      @a11y.Toggle,
      windows_a11y_test_rect(10.0, 210.0, 120.0, 30.0),
      parent_id="root",
      label="Toggle without checked state",
      actions=[@a11y.Toggle],
    ),
  ])
}

///|
test "Windows availability probe and disposal are typed" {
  let host = @windows.WindowsAccessibilityHost::new()
  let probe = host.probe()
  assert_eq(probe.availability, host.availability())
  assert_true(probe.reason.length() > 0)
  assert_eq(
    @windows.WindowsAccessibilityAvailability::NativeReady.label(),
    "native-ready",
  )
  assert_eq(
    @windows.WindowsAccessibilityAvailability::DeterministicSeam.label(),
    "deterministic-seam",
  )
  assert_eq(
    @windows.WindowsAccessibilityAvailability::RuntimeUnavailable.label(),
    "runtime-unavailable",
  )
  assert_eq(
    @windows.WindowsAccessibilityAvailability::PortableFallback.label(),
    "portable-fallback",
  )
  assert_eq(
    @windows.WindowsAccessibilityAvailability::Disposed.label(),
    "disposed",
  )
  host.dispose()
  host.dispose()
  assert_eq(
    host.availability(),
    @windows.WindowsAccessibilityAvailability::Disposed,
  )
  assert_eq(host.reason(), "disposed")
  assert_eq(host.native_handle(), 0UL)
  assert_eq(host.engine_handle(), 0UL)
  assert_eq(host.published_node_ids(), [])
}

///|
test "Windows deterministic seam publishes, queues, and rejects through the bridge" {
  let host = @windows.WindowsAccessibilityHost::deterministic()
  assert_eq(
    host.availability(),
    @windows.WindowsAccessibilityAvailability::DeterministicSeam,
  )
  assert_eq(host.probe().reason, host.reason())
  let bridge = @a11y.AccessibilityBridge::new(host)
  let first = windows_a11y_test_first_tree()
  let second = windows_a11y_test_second_tree()
  assert_eq(bridge.publish(first), Ok(1))
  assert_eq(bridge.publish(second), Ok(2))
  assert_eq(bridge.revision(), 2)

  let seam = bridge.host()
  assert_eq(seam.published_revision(), 2)
  assert_eq(seam.published_node_ids(), [
    "root", "status", "field", "checkbox", "disabled", "toggle-bad",
  ])
  assert_eq(seam.stats().live_revision, 2)
  assert_eq(seam.stats().last_created, 4)
  assert_eq(seam.stats().last_retained, 2)
  assert_eq(seam.stats().last_pruned, 1)
  assert_eq(
    @a11y.AccessibilityHost::accessibility_host_publish(seam, 2, first),
    Err(@a11y.StaleRevision(2, 2)),
  )

  assert_eq(bridge.announce("Saved"), Ok(()))
  assert_eq(
    bridge.announce_with_priority(
      "Connection lost",
      @a11y.AnnouncementPriority::Assertive,
    ),
    Ok(()),
  )
  assert_eq(bridge.announce_live_region("status", "Ready"), Ok(()))
  assert_eq(
    bridge.announce_live_region("checkbox", "Ignored"),
    Err(@a11y.SilentLiveRegion("checkbox")),
  )
  assert_eq(
    bridge.announce_live_region("status", ""),
    Err(@a11y.EmptyMessage("status")),
  )
  assert_eq(
    bridge.announce_live_region("missing", "Ignored"),
    Err(@a11y.InvalidNode("missing")),
  )
  let announcements = seam.announcements()
  assert_eq(announcements.length(), 3)
  assert_eq(announcements[0].message, "Saved")
  assert_eq(announcements[0].priority, @a11y.AnnouncementPriority::Polite)
  assert_eq(announcements[1].message, "Connection lost")
  assert_eq(announcements[1].priority, @a11y.AnnouncementPriority::Assertive)
  assert_eq(announcements[2].node_id, Some("status"))
  assert_eq(announcements[2].message, "Ready")

  assert_eq(bridge.request_focus("field"), Ok(()))
  assert_eq(
    bridge.request_focus("disabled"),
    Err(@a11y.DisabledNode("disabled")),
  )
  assert_eq(
    bridge.request_focus("root"),
    Err(@a11y.UnsupportedAction("root", @a11y.Focus)),
  )
  assert_eq(bridge.request_focus("missing"), Err(@a11y.InvalidNode("missing")))
  let focus_requests = seam.focus_requests()
  assert_eq(focus_requests.length(), 1)
  assert_eq(focus_requests[0].revision, 2)
  assert_eq(focus_requests[0].node_id, "field")

  assert_eq(
    bridge.dispatch_platform_action(
      @a11y.AccessibilityPlatformActionRequest::new(
        revision=2,
        node_id="field",
        action=@a11y.SetValue,
        value="Ada Lovelace",
      ),
    ),
    Ok(@a11y.ValueSet("field", "Ada Lovelace")),
  )
  assert_eq(
    bridge.dispatch_platform_action(
      @a11y.AccessibilityPlatformActionRequest::new(
        revision=2,
        node_id="checkbox",
        action=@a11y.Toggle,
      ),
    ),
    Ok(@a11y.Toggled("checkbox", false)),
  )
  assert_eq(
    bridge.dispatch_platform_action(
      @a11y.AccessibilityPlatformActionRequest::new(
        revision=2,
        node_id="field",
        action=@a11y.SetValue,
      ),
    ),
    Err(@a11y.MissingActionValue("field", @a11y.SetValue)),
  )
  assert_eq(
    bridge.dispatch_platform_action(
      @a11y.AccessibilityPlatformActionRequest::new(
        revision=2,
        node_id="disabled",
        action=@a11y.Press,
      ),
    ),
    Err(@a11y.DisabledNode("disabled")),
  )
  assert_eq(
    bridge.dispatch_platform_action(
      @a11y.AccessibilityPlatformActionRequest::new(
        revision=2,
        node_id="toggle-bad",
        action=@a11y.Toggle,
      ),
    ),
    Err(@a11y.NotCheckable("toggle-bad")),
  )
  assert_eq(
    bridge.dispatch_platform_action(
      @a11y.AccessibilityPlatformActionRequest::new(
        revision=2,
        node_id="status",
        action=@a11y.Press,
      ),
    ),
    Err(@a11y.UnsupportedAction("status", @a11y.Press)),
  )
  assert_eq(
    bridge.dispatch_platform_action(
      @a11y.AccessibilityPlatformActionRequest::new(
        revision=1,
        node_id="field",
        action=@a11y.Press,
      ),
    ),
    Err(@a11y.StaleRevision(2, 1)),
  )
  assert_eq(
    bridge.dispatch_platform_action(
      @a11y.AccessibilityPlatformActionRequest::new(
        revision=2,
        node_id="save",
        action=@a11y.Press,
      ),
    ),
    Err(@a11y.InvalidNode("save")),
  )
  let actions = seam.queued_actions()
  assert_eq(actions.length(), 2)
  assert_eq(actions[0].node_id, "field")
  assert_eq(actions[0].action, @a11y.SetValue)
  assert_eq(actions[0].value, Some("Ada Lovelace"))
  assert_eq(actions[1].node_id, "checkbox")
  assert_eq(actions[1].action, @a11y.Toggle)

  seam.dispose()
  seam.dispose()
  assert_eq(
    seam.availability(),
    @windows.WindowsAccessibilityAvailability::Disposed,
  )
  assert_eq(seam.published_revision(), 0)
  match seam.published_tree() {
    None => ()
    Some(_) => fail("disposed Windows host must drop its published tree")
  }
  assert_eq(seam.stats().live_revision, 0)
  assert_eq(seam.announcements(), [])
  assert_eq(seam.focus_requests(), [])
  assert_eq(seam.queued_actions(), [])
  assert_eq(bridge.publish(first), Err(@a11y.UnsupportedHost("windows-uia")))
  assert_eq(
    bridge.announce("After dispose"),
    Err(@a11y.UnsupportedHost("windows-uia")),
  )
}
