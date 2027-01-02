///|
fn accessibility_hosts_test_rect(
  x : Double,
  y : Double,
  width : Double,
  height : Double,
) -> @core.Rect {
  @core.Rect::new(x~, y~, width~, height~)
}

///|
fn accessibility_hosts_test_spec(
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
fn accessibility_hosts_test_tree(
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
      abort("accessibility host test tree is invalid: \{error.message()}")
  }
}

///|
fn accessibility_hosts_test_first_tree() -> @a11y.AccessibilityTree {
  accessibility_hosts_test_tree([
    accessibility_hosts_test_spec(
      "root",
      @a11y.Group,
      accessibility_hosts_test_rect(0.0, 0.0, 320.0, 240.0),
    ),
    accessibility_hosts_test_spec(
      "save",
      @a11y.Button,
      accessibility_hosts_test_rect(10.0, 10.0, 80.0, 30.0),
      parent_id="root",
      label="Save",
    ),
    accessibility_hosts_test_spec(
      "status",
      @a11y.StaticText,
      accessibility_hosts_test_rect(10.0, 50.0, 180.0, 24.0),
      parent_id="root",
      label="Status",
      state={
        ..@a11y.AccessibilityState::default(),
        live_region: @a11y.LiveRegion::Polite,
      },
      actions=[@a11y.Focus],
    ),
    accessibility_hosts_test_spec(
      "obsolete",
      @a11y.Button,
      accessibility_hosts_test_rect(10.0, 90.0, 80.0, 30.0),
      parent_id="root",
      label="Obsolete",
    ),
  ])
}

///|
fn accessibility_hosts_test_second_tree() -> @a11y.AccessibilityTree {
  accessibility_hosts_test_tree([
    accessibility_hosts_test_spec(
      "root",
      @a11y.Group,
      accessibility_hosts_test_rect(0.0, 0.0, 320.0, 240.0),
    ),
    accessibility_hosts_test_spec(
      "save",
      @a11y.Button,
      accessibility_hosts_test_rect(10.0, 10.0, 80.0, 30.0),
      parent_id="root",
      label="Save",
    ),
    accessibility_hosts_test_spec(
      "status",
      @a11y.StaticText,
      accessibility_hosts_test_rect(10.0, 50.0, 180.0, 24.0),
      parent_id="root",
      label="Status",
      state={
        ..@a11y.AccessibilityState::default(),
        live_region: @a11y.LiveRegion::Polite,
      },
      actions=[@a11y.Focus],
    ),
    accessibility_hosts_test_spec(
      "field",
      @a11y.TextField,
      accessibility_hosts_test_rect(10.0, 90.0, 180.0, 30.0),
      parent_id="root",
      label="Name",
      value="Ada",
    ),
    accessibility_hosts_test_spec(
      "checkbox",
      @a11y.Checkbox,
      accessibility_hosts_test_rect(10.0, 130.0, 120.0, 30.0),
      parent_id="root",
      label="Enable animations",
      state={ ..@a11y.AccessibilityState::default(), checked: Some(true), },
    ),
    accessibility_hosts_test_spec(
      "disabled",
      @a11y.Button,
      accessibility_hosts_test_rect(10.0, 170.0, 80.0, 30.0),
      parent_id="root",
      label="Disabled",
      state={ ..@a11y.AccessibilityState::default(), enabled: false, },
    ),
    accessibility_hosts_test_spec(
      "toggle-bad",
      @a11y.Toggle,
      accessibility_hosts_test_rect(10.0, 210.0, 120.0, 30.0),
      parent_id="root",
      label="Toggle without checked state",
      actions=[@a11y.Toggle],
    ),
  ])
}

///|
fn[H : @a11y.AccessibilityHost] accessibility_hosts_test_bridge_contract(
  host : H,
) -> Unit raise {
  let bridge = @a11y.AccessibilityBridge::new(host)
  let first = accessibility_hosts_test_first_tree()
  let second = accessibility_hosts_test_second_tree()
  assert_eq(bridge.revision(), 0)
  assert_eq(bridge.publish(first), Ok(1))
  assert_eq(bridge.revision(), 1)
  assert_eq(bridge.publish(second), Ok(2))
  assert_eq(bridge.revision(), 2)
  match bridge.published_tree() {
    Some(tree) => {
      assert_eq(tree.node_count(), 7)
      assert_eq(tree.pre_order(), [
        "root", "save", "status", "field", "checkbox", "disabled", "toggle-bad",
      ])
    }
    None => fail("bridge must retain the second published tree")
  }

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

  assert_eq(
    bridge.dispatch_platform_action(
      @a11y.AccessibilityPlatformActionRequest::new(
        revision=2,
        node_id="save",
        action=@a11y.Press,
      ),
    ),
    Ok(@a11y.Pressed("save")),
  )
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
        node_id="field",
        action=@a11y.Increment,
      ),
    ),
    Err(@a11y.UnsupportedAction("field", @a11y.Increment)),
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
        node_id="save",
        action=@a11y.Press,
      ),
    ),
    Err(@a11y.StaleRevision(2, 1)),
  )
  assert_eq(
    bridge.dispatch_platform_action(
      @a11y.AccessibilityPlatformActionRequest::new(
        revision=2,
        node_id="missing",
        action=@a11y.Press,
      ),
    ),
    Err(@a11y.InvalidNode("missing")),
  )
  assert_eq(
    @a11y.AccessibilityHost::accessibility_host_publish(host, 2, first),
    Err(@a11y.StaleRevision(2, 2)),
  )
}

///|
test "macOS, Windows, Linux, iOS, and Android deterministic seams share the bridge contract" {
  accessibility_hosts_test_bridge_contract(
    @macos.MacAccessibilityHost::deterministic(),
  )
  accessibility_hosts_test_bridge_contract(
    @windows.WindowsAccessibilityHost::deterministic(),
  )
  accessibility_hosts_test_bridge_contract(
    @linux.LinuxAccessibilityHost::deterministic(),
  )
  accessibility_hosts_test_bridge_contract(
    @ios.IosAccessibilityHost::deterministic(),
  )
  accessibility_hosts_test_bridge_contract(
    @android.AndroidAccessibilityHost::deterministic(),
  )
}

///|
test "macOS deterministic seam disposes idempotently and rejects later bridge calls" {
  let host = @macos.MacAccessibilityHost::deterministic()
  let bridge = @a11y.AccessibilityBridge::new(host)
  assert_eq(bridge.publish(accessibility_hosts_test_first_tree()), Ok(1))
  let seam = bridge.host()
  seam.dispose()
  seam.dispose()
  assert_eq(seam.availability(), @macos.MacAccessibilityAvailability::Disposed)
  assert_eq(seam.published_revision(), 0)
  match seam.published_tree() {
    None => ()
    Some(_) => fail("disposed macOS host must drop its published tree")
  }
  assert_eq(seam.stats().live_revision, 0)
  assert_eq(seam.announcements(), [])
  assert_eq(seam.focus_requests(), [])
  assert_eq(seam.queued_actions(), [])
  assert_eq(
    bridge.publish(accessibility_hosts_test_first_tree()),
    Err(@a11y.UnsupportedHost("macos-nsaccessibility")),
  )
  assert_eq(
    bridge.announce("After dispose"),
    Err(@a11y.UnsupportedHost("macos-nsaccessibility")),
  )
  assert_eq(
    bridge.request_focus("save"),
    Err(@a11y.UnsupportedHost("macos-nsaccessibility")),
  )
}

///|
test "Windows deterministic seam disposes idempotently and rejects later bridge calls" {
  let host = @windows.WindowsAccessibilityHost::deterministic()
  let bridge = @a11y.AccessibilityBridge::new(host)
  assert_eq(bridge.publish(accessibility_hosts_test_first_tree()), Ok(1))
  let seam = bridge.host()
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
  assert_eq(
    bridge.publish(accessibility_hosts_test_first_tree()),
    Err(@a11y.UnsupportedHost("windows-uia")),
  )
  assert_eq(
    bridge.announce("After dispose"),
    Err(@a11y.UnsupportedHost("windows-uia")),
  )
  assert_eq(
    bridge.request_focus("save"),
    Err(@a11y.UnsupportedHost("windows-uia")),
  )
}

///|
test "iOS deterministic seam disposes idempotently and rejects later bridge calls" {
  let host = @ios.IosAccessibilityHost::deterministic()
  let bridge = @a11y.AccessibilityBridge::new(host)
  assert_eq(bridge.publish(accessibility_hosts_test_first_tree()), Ok(1))
  let seam = bridge.host()
  seam.dispose()
  seam.dispose()
  assert_eq(seam.availability(), @ios.IosAccessibilityAvailability::Disposed)
  assert_eq(seam.published_revision(), 0)
  match seam.published_tree() {
    None => ()
    Some(_) => fail("disposed iOS host must drop its published tree")
  }
  assert_eq(seam.stats().live_revision, 0)
  assert_eq(seam.announcements(), [])
  assert_eq(seam.focus_requests(), [])
  assert_eq(seam.queued_actions(), [])
  assert_eq(
    bridge.publish(accessibility_hosts_test_first_tree()),
    Err(@a11y.UnsupportedHost("ios-uikit")),
  )
  assert_eq(
    bridge.announce("After dispose"),
    Err(@a11y.UnsupportedHost("ios-uikit")),
  )
  assert_eq(
    bridge.request_focus("save"),
    Err(@a11y.UnsupportedHost("ios-uikit")),
  )
}

///|
test "Linux deterministic seam disposes idempotently and rejects later bridge calls" {
  let host = @linux.LinuxAccessibilityHost::deterministic()
  let bridge = @a11y.AccessibilityBridge::new(host)
  assert_eq(bridge.publish(accessibility_hosts_test_first_tree()), Ok(1))
  let seam = bridge.host()
  seam.dispose()
  seam.dispose()
  assert_eq(
    seam.availability(),
    @linux.LinuxAccessibilityAvailability::Disposed,
  )
  assert_eq(seam.published_revision(), 0)
  match seam.published_tree() {
    None => ()
    Some(_) => fail("disposed Linux host must drop its published tree")
  }
  assert_eq(seam.stats().live_revision, 0)
  assert_eq(seam.announcements(), [])
  assert_eq(seam.focus_requests(), [])
  assert_eq(seam.queued_actions(), [])
  assert_eq(
    bridge.publish(accessibility_hosts_test_first_tree()),
    Err(@a11y.UnsupportedHost("linux-atspi")),
  )
  assert_eq(
    bridge.announce("After dispose"),
    Err(@a11y.UnsupportedHost("linux-atspi")),
  )
  assert_eq(
    bridge.request_focus("save"),
    Err(@a11y.UnsupportedHost("linux-atspi")),
  )
}

///|
test "Android deterministic seam disposes idempotently and rejects later bridge calls" {
  let host = @android.AndroidAccessibilityHost::deterministic()
  let bridge = @a11y.AccessibilityBridge::new(host)
  assert_eq(bridge.publish(accessibility_hosts_test_first_tree()), Ok(1))
  let seam = bridge.host()
  seam.dispose()
  seam.dispose()
  assert_eq(
    seam.availability(),
    @android.AndroidAccessibilityAvailability::Disposed,
  )
  assert_eq(seam.published_revision(), 0)
  match seam.published_tree() {
    None => ()
    Some(_) => fail("disposed Android host must drop its published tree")
  }
  assert_eq(seam.stats().live_revision, 0)
  assert_eq(seam.announcements(), [])
  assert_eq(seam.focus_requests(), [])
  assert_eq(seam.queued_actions(), [])
  assert_eq(
    bridge.publish(accessibility_hosts_test_first_tree()),
    Err(@a11y.UnsupportedHost("android-accessibility-node-provider")),
  )
  assert_eq(
    bridge.announce("After dispose"),
    Err(@a11y.UnsupportedHost("android-accessibility-node-provider")),
  )
  assert_eq(
    bridge.request_focus("save"),
    Err(@a11y.UnsupportedHost("android-accessibility-node-provider")),
  )
}

///|
test "HarmonyOS deterministic seam shares the bridge contract with provider action limits" {
  let host = @harmonyos.HarmonyOsAccessibilityHost::deterministic()
  let bridge = @a11y.AccessibilityBridge::new(host)
  let first = accessibility_hosts_test_first_tree()
  let second = accessibility_hosts_test_second_tree()
  assert_eq(bridge.revision(), 0)
  assert_eq(bridge.publish(first), Ok(1))
  assert_eq(bridge.publish(second), Ok(2))
  assert_eq(bridge.revision(), 2)
  match bridge.published_tree() {
    Some(tree) => {
      assert_eq(tree.node_count(), 7)
      assert_eq(tree.pre_order(), [
        "root", "save", "status", "field", "checkbox", "disabled", "toggle-bad",
      ])
    }
    None => fail("HarmonyOS bridge must retain the second published tree")
  }
  assert_eq(bridge.announce("Saved"), Ok(()))
  assert_eq(bridge.announce_live_region("status", "Ready"), Ok(()))
  assert_eq(
    bridge.announce_live_region("checkbox", "Ignored"),
    Err(@a11y.SilentLiveRegion("checkbox")),
  )
  assert_eq(bridge.request_focus("field"), Ok(()))
  assert_eq(
    bridge.request_focus("disabled"),
    Err(@a11y.DisabledNode("disabled")),
  )
  assert_eq(
    bridge.dispatch_platform_action(
      @a11y.AccessibilityPlatformActionRequest::new(
        revision=2,
        node_id="save",
        action=@a11y.Press,
      ),
    ),
    Ok(@a11y.Pressed("save")),
  )
  assert_eq(
    bridge.dispatch_platform_action(
      @a11y.AccessibilityPlatformActionRequest::new(
        revision=2,
        node_id="field",
        action=@a11y.SetValue,
        value="Ada Lovelace",
      ),
    ),
    Err(@a11y.UnsupportedAction("field", @a11y.SetValue)),
  )
  assert_eq(
    bridge.dispatch_platform_action(
      @a11y.AccessibilityPlatformActionRequest::new(
        revision=2,
        node_id="checkbox",
        action=@a11y.Toggle,
      ),
    ),
    Err(@a11y.UnsupportedAction("checkbox", @a11y.Toggle)),
  )
  assert_eq(
    bridge.dispatch_platform_action(
      @a11y.AccessibilityPlatformActionRequest::new(
        revision=1,
        node_id="save",
        action=@a11y.Press,
      ),
    ),
    Err(@a11y.StaleRevision(2, 1)),
  )
  assert_eq(
    @a11y.AccessibilityHost::accessibility_host_publish(bridge.host(), 2, first),
    Err(@a11y.StaleRevision(2, 2)),
  )
  let seam = bridge.host()
  assert_eq(seam.queued_actions().length(), 1)
  assert_eq(seam.published_node_ids().length(), 7)
  seam.dispose()
  seam.dispose()
  assert_eq(
    seam.availability(),
    @harmonyos.HarmonyOsAccessibilityAvailability::Disposed,
  )
  assert_eq(seam.native_handle(), 0UL)
  assert_eq(seam.engine_handle(), 0UL)
  assert_eq(seam.published_revision(), 0)
  assert_eq(seam.stats().live_revision, 0)
  assert_eq(seam.announcements(), [])
  assert_eq(seam.focus_requests(), [])
  assert_eq(seam.queued_actions(), [])
  assert_eq(
    bridge.publish(first),
    Err(@a11y.UnsupportedHost("harmonyos-arkui")),
  )
  assert_eq(
    bridge.announce("After dispose"),
    Err(@a11y.UnsupportedHost("harmonyos-arkui")),
  )
  assert_eq(
    bridge.request_focus("save"),
    Err(@a11y.UnsupportedHost("harmonyos-arkui")),
  )
}
