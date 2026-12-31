///|
fn harmonyos_a11y_test_rect(
  x : Double,
  y : Double,
  width : Double,
  height : Double,
) -> @core.Rect {
  @core.Rect::new(x~, y~, width~, height~)
}

///|
fn harmonyos_a11y_test_spec(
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
fn harmonyos_a11y_test_tree(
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
      abort("HarmonyOS accessibility test tree is invalid: \{error.message()}")
  }
}

///|
fn harmonyos_a11y_test_first_tree() -> @a11y.AccessibilityTree {
  harmonyos_a11y_test_tree([
    harmonyos_a11y_test_spec(
      "root",
      @a11y.Group,
      harmonyos_a11y_test_rect(0.0, 0.0, 320.0, 240.0),
    ),
    harmonyos_a11y_test_spec(
      "save",
      @a11y.Button,
      harmonyos_a11y_test_rect(10.0, 10.0, 80.0, 30.0),
      parent_id="root",
      label="Save",
    ),
    harmonyos_a11y_test_spec(
      "status",
      @a11y.StaticText,
      harmonyos_a11y_test_rect(10.0, 50.0, 180.0, 24.0),
      parent_id="root",
      label="Status",
      state={
        ..@a11y.AccessibilityState::default(),
        live_region: @a11y.LiveRegion::Polite,
      },
      actions=[@a11y.Focus],
    ),
    harmonyos_a11y_test_spec(
      "obsolete",
      @a11y.Button,
      harmonyos_a11y_test_rect(10.0, 90.0, 80.0, 30.0),
      parent_id="root",
      label="Obsolete",
    ),
  ])
}

///|
fn harmonyos_a11y_test_second_tree() -> @a11y.AccessibilityTree {
  harmonyos_a11y_test_tree([
    harmonyos_a11y_test_spec(
      "root",
      @a11y.Group,
      harmonyos_a11y_test_rect(0.0, 0.0, 320.0, 240.0),
    ),
    harmonyos_a11y_test_spec(
      "save",
      @a11y.Button,
      harmonyos_a11y_test_rect(10.0, 10.0, 80.0, 30.0),
      parent_id="root",
      label="Save",
    ),
    harmonyos_a11y_test_spec(
      "status",
      @a11y.StaticText,
      harmonyos_a11y_test_rect(10.0, 50.0, 180.0, 24.0),
      parent_id="root",
      label="Status",
      state={
        ..@a11y.AccessibilityState::default(),
        live_region: @a11y.LiveRegion::Polite,
      },
      actions=[@a11y.Focus, @a11y.Press],
    ),
    harmonyos_a11y_test_spec(
      "field",
      @a11y.TextField,
      harmonyos_a11y_test_rect(10.0, 90.0, 180.0, 30.0),
      parent_id="root",
      label="Name",
      value="Ada",
      actions=[@a11y.Focus, @a11y.SetValue],
    ),
    harmonyos_a11y_test_spec(
      "checkbox",
      @a11y.Checkbox,
      harmonyos_a11y_test_rect(10.0, 130.0, 120.0, 30.0),
      parent_id="root",
      label="Enable animations",
      state={ ..@a11y.AccessibilityState::default(), checked: Some(true), },
      actions=[@a11y.Toggle, @a11y.Press],
    ),
    harmonyos_a11y_test_spec(
      "scroller",
      @a11y.ScrollArea,
      harmonyos_a11y_test_rect(10.0, 170.0, 120.0, 40.0),
      parent_id="root",
      label="List",
      actions=[@a11y.Scroll],
    ),
    harmonyos_a11y_test_spec(
      "disabled",
      @a11y.Button,
      harmonyos_a11y_test_rect(10.0, 210.0, 80.0, 30.0),
      parent_id="root",
      label="Disabled",
      state={ ..@a11y.AccessibilityState::default(), enabled: false, },
      actions=[@a11y.Press],
    ),
  ])
}

///|
test "HarmonyOS accessibility availability probe and disposal are typed" {
  let host = @harmonyos.HarmonyOsAccessibilityHost::new()
  let probe = host.probe()
  assert_eq(probe.availability, host.availability())
  assert_true(probe.reason.length() > 0)
  assert_eq(
    @harmonyos.HarmonyOsAccessibilityAvailability::NativeReady.label(),
    "native-ready",
  )
  assert_eq(
    @harmonyos.HarmonyOsAccessibilityAvailability::DeterministicSeam.label(),
    "deterministic-seam",
  )
  assert_eq(
    @harmonyos.HarmonyOsAccessibilityAvailability::RuntimeUnavailable.label(),
    "runtime-unavailable",
  )
  assert_eq(
    @harmonyos.HarmonyOsAccessibilityAvailability::PortableFallback.label(),
    "portable-fallback",
  )
  assert_eq(
    @harmonyos.HarmonyOsAccessibilityAvailability::Disposed.label(),
    "disposed",
  )
  host.dispose()
  host.dispose()
  assert_eq(
    host.availability(),
    @harmonyos.HarmonyOsAccessibilityAvailability::Disposed,
  )
  assert_eq(host.reason(), "disposed")
  assert_eq(host.native_handle(), 0UL)
  assert_eq(host.engine_handle(), 0UL)
  assert_eq(host.published_node_ids(), [])
}

///|
test "HarmonyOS portable fallback reports typed unavailable results" {
  let host = @harmonyos.HarmonyOsAccessibilityHost::new()
  match host.availability() {
    @harmonyos.HarmonyOsAccessibilityAvailability::NativeReady =>
      fail(
        "source-only ArkUI adapter is not expected in the portable host build",
      )
    _ => ()
  }
  assert_eq(
    host.availability(),
    @harmonyos.HarmonyOsAccessibilityAvailability::PortableFallback,
  )
  assert_eq(host.native_handle(), 0UL)
  assert_false(@a11y.AccessibilityHost::accessibility_host_supported(host))
  assert_eq(
    @a11y.AccessibilityHost::accessibility_host_publish(
      host,
      1,
      harmonyos_a11y_test_first_tree(),
    ),
    Err(@a11y.UnsupportedHost("harmonyos-arkui")),
  )
  assert_eq(
    host.attach_container(4096UL),
    Err(@a11y.UnsupportedHost("harmonyos-arkui")),
  )
  let observation = host.observe_runtime(4096UL)
  let cleanup = host.cleanup_state(4096UL)
  assert_eq(observation.code, 2)
  assert_true(observation.json.contains("runtime unavailable:"))
  assert_eq(cleanup.code, 2)
  assert_true(cleanup.json.contains("runtime unavailable:"))
  host.dispose()
  assert_eq(host.observe_runtime(4096UL).code, 2)
  assert_eq(host.cleanup_state(4096UL).code, 2)
}

///|
test "HarmonyOS deterministic seam publishes, queues, and rejects through the bridge" {
  let host = @harmonyos.HarmonyOsAccessibilityHost::deterministic()
  assert_eq(
    host.availability(),
    @harmonyos.HarmonyOsAccessibilityAvailability::DeterministicSeam,
  )
  assert_eq(host.native_handle(), 0UL)
  assert_true(host.engine_handle() != 0UL)
  assert_true(host.reason().contains("no ArkUI runtime is observed"))
  let bridge = @a11y.AccessibilityBridge::new(host)
  let first = harmonyos_a11y_test_first_tree()
  let second = harmonyos_a11y_test_second_tree()
  assert_eq(bridge.publish(first), Ok(1))
  assert_eq(bridge.publish(second), Ok(2))
  assert_eq(bridge.revision(), 2)
  let seam = bridge.host()
  assert_eq(seam.published_revision(), 2)
  assert_eq(seam.published_node_ids(), [
    "root", "save", "status", "field", "checkbox", "scroller", "disabled",
  ])
  assert_eq(seam.stats().live_revision, 2)
  assert_eq(seam.stats().last_created, 4)
  assert_eq(seam.stats().last_retained, 3)
  assert_eq(seam.stats().last_pruned, 1)
  assert_eq(
    @a11y.AccessibilityHost::accessibility_host_publish(seam, 2, first),
    Err(@a11y.StaleRevision(2, 2)),
  )
  assert_eq(seam.published_node_ids().length(), 7)
  assert_eq(
    seam.attach_container(4096UL),
    Err(
      @a11y.HostRejected(
        "harmonyos-arkui", "no native ArkUI accessibility provider is attached",
      ),
    ),
  )
}

///|
test "HarmonyOS announcements are posted or queued only, never delivered" {
  let host = @harmonyos.HarmonyOsAccessibilityHost::deterministic()
  let bridge = @a11y.AccessibilityBridge::new(host)
  assert_eq(bridge.publish(harmonyos_a11y_test_second_tree()), Ok(1))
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
  let queued = bridge.host().announcements()
  assert_eq(queued.length(), 3)
  let priorities : Array[String] = []
  for announcement in queued {
    priorities.push(announcement.priority.label())
  }
  assert_eq(priorities, ["polite", "assertive", "polite"])
}

///|
test "HarmonyOS focus requests are attempted only and reject cleanly" {
  let host = @harmonyos.HarmonyOsAccessibilityHost::deterministic()
  let bridge = @a11y.AccessibilityBridge::new(host)
  assert_eq(bridge.publish(harmonyos_a11y_test_second_tree()), Ok(1))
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
    @a11y.AccessibilityHost::accessibility_host_focus(bridge.host(), 2, "field"),
    Err(@a11y.StaleRevision(1, 2)),
  )
  let requests = bridge.host().focus_requests()
  assert_eq(requests.length(), 1)
  assert_eq(requests[0].node_id, "field")
  assert_eq(requests[0].revision, 1)
}

///|
test "HarmonyOS supported provider actions queue and unsupported actions fail closed" {
  let host = @harmonyos.HarmonyOsAccessibilityHost::deterministic()
  let bridge = @a11y.AccessibilityBridge::new(host)
  let tree = harmonyos_a11y_test_second_tree()
  assert_eq(bridge.publish(tree), Ok(1))
  let seam = bridge.host()
  assert_eq(
    bridge.dispatch_platform_action(
      @a11y.AccessibilityPlatformActionRequest::new(
        revision=1,
        node_id="save",
        action=@a11y.Press,
      ),
    ),
    Ok(@a11y.Pressed("save")),
  )
  assert_eq(
    bridge.dispatch_platform_action(
      @a11y.AccessibilityPlatformActionRequest::new(
        revision=1,
        node_id="scroller",
        action=@a11y.Scroll,
      ),
    ),
    Ok(@a11y.Scrolled("scroller")),
  )
  assert_eq(seam.queued_actions().length(), 2)
  assert_eq(seam.published_revision(), 1)

  assert_eq(
    bridge.dispatch_platform_action(
      @a11y.AccessibilityPlatformActionRequest::new(
        revision=1,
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
        revision=1,
        node_id="field",
        action=@a11y.Increment,
      ),
    ),
    Err(@a11y.UnsupportedAction("field", @a11y.Increment)),
  )
  assert_eq(
    bridge.dispatch_platform_action(
      @a11y.AccessibilityPlatformActionRequest::new(
        revision=1,
        node_id="field",
        action=@a11y.Decrement,
      ),
    ),
    Err(@a11y.UnsupportedAction("field", @a11y.Decrement)),
  )
  assert_eq(
    bridge.dispatch_platform_action(
      @a11y.AccessibilityPlatformActionRequest::new(
        revision=1,
        node_id="save",
        action=@a11y.ShowMenu,
      ),
    ),
    Err(@a11y.UnsupportedAction("save", @a11y.ShowMenu)),
  )
  assert_eq(
    bridge.dispatch_platform_action(
      @a11y.AccessibilityPlatformActionRequest::new(
        revision=1,
        node_id="status",
        action=@a11y.Dismiss,
      ),
    ),
    Err(@a11y.UnsupportedAction("status", @a11y.Dismiss)),
  )
  assert_eq(seam.queued_actions().length(), 2)
  assert_eq(seam.published_revision(), 1)
  assert_eq(seam.published_node_ids(), [
    "root", "save", "status", "field", "checkbox", "scroller", "disabled",
  ])
}

///|
test "HarmonyOS invalid revision, node, state, and action requests fail closed" {
  let host = @harmonyos.HarmonyOsAccessibilityHost::deterministic()
  let bridge = @a11y.AccessibilityBridge::new(host)
  assert_eq(bridge.publish(harmonyos_a11y_test_second_tree()), Ok(1))
  let seam = bridge.host()
  assert_eq(
    bridge.dispatch_platform_action(
      @a11y.AccessibilityPlatformActionRequest::new(
        revision=0,
        node_id="save",
        action=@a11y.Press,
      ),
    ),
    Err(@a11y.StaleRevision(1, 0)),
  )
  assert_eq(
    bridge.dispatch_platform_action(
      @a11y.AccessibilityPlatformActionRequest::new(
        revision=1,
        node_id="missing",
        action=@a11y.Press,
      ),
    ),
    Err(@a11y.InvalidNode("missing")),
  )
  assert_eq(
    bridge.dispatch_platform_action(
      @a11y.AccessibilityPlatformActionRequest::new(
        revision=1,
        node_id="disabled",
        action=@a11y.Press,
      ),
    ),
    Err(@a11y.DisabledNode("disabled")),
  )
  assert_eq(
    bridge.dispatch_platform_action(
      @a11y.AccessibilityPlatformActionRequest::new(
        revision=1,
        node_id="status",
        action=@a11y.Scroll,
      ),
    ),
    Err(@a11y.UnsupportedAction("status", @a11y.Scroll)),
  )
  assert_eq(
    @a11y.AccessibilityHost::accessibility_host_action(
      seam,
      @a11y.AccessibilityPlatformActionRequest::new(
        revision=1,
        node_id="field",
        action=@a11y.SetValue,
      ),
    ),
    Err(@a11y.UnsupportedAction("field", @a11y.SetValue)),
  )
  assert_eq(seam.queued_actions().length(), 0)
  assert_eq(seam.stats().live_node_count, 7)
  assert_eq(seam.published_revision(), 1)
}

///|
test "HarmonyOS engine mappings cover all canonical roles and honest action types" {
  let expected_roles = [
    "Button", "Checkbox", "Radio", "Toggle", "TextInput", "Text", "Slider", "List",
    "ListItem", "Dialog", "Image", "Link", "Progress", "Group", "ScrollArea", "Custom",
  ]
  for role in 0..<16 {
    assert_eq(@engine.harmonyos_component_type(role), expected_roles[role])
    assert_eq(@engine.role_label(role), @engine.role_label(role))
  }
  assert_eq(@engine.harmonyos_component_type(-1), "Custom")
  assert_eq(@engine.harmonyos_component_type(16), "Custom")
  assert_eq(@engine.harmonyos_action_type(0), 0x10)
  assert_eq(@engine.harmonyos_action_type(1), 0x40)
  assert_eq(@engine.harmonyos_action_type(6), 0x100)
  for action in 0..<9 {
    if action != 0 && action != 1 && action != 6 {
      assert_eq(@engine.harmonyos_action_type(action), 0)
    }
  }
  assert_eq(@engine.harmonyos_action_type(-1), 0)
  assert_eq(
    @engine.action_name(@engine.harmonyos_platform_code(), 0),
    "ARKUI_ACCESSIBILITY_ACTION_CLICK",
  )
  assert_eq(
    @engine.action_name(@engine.harmonyos_platform_code(), 1),
    "ARKUI_ACCESSIBILITY_ACTION_GAIN_ACCESSIBILITY_FOCUS",
  )
  assert_eq(
    @engine.action_name(@engine.harmonyos_platform_code(), 6),
    "ARKUI_ACCESSIBILITY_ACTION_SCROLL_FORWARD",
  )
  assert_eq(@engine.action_name(@engine.harmonyos_platform_code(), 2), "")
  assert_eq(@engine.action_name(@engine.harmonyos_platform_code(), 3), "")
  assert_eq(
    @engine.platform_fallback_reason(@engine.harmonyos_platform_code()),
    "portable fallback: HarmonyOS ArkUI accessibility shim is not compiled on this host",
  )
}

///|
test "HarmonyOS action queue rollback preserves engine invariants" {
  let engine = @engine.create_engine(@engine.harmonyos_platform_code())
  assert_true(engine != 0UL)
  let tree = harmonyos_a11y_test_second_tree()
  assert_eq(@engine.engine_publish_tree(engine, 1, tree), 0)
  assert_eq(@engine.engine_action_request_count(engine), 0)
  assert_eq(
    @engine.engine_enqueue_action(engine, 1, "save", @a11y.Press, None),
    0,
  )
  assert_eq(@engine.engine_action_request_count(engine), 1)
  @engine.engine_discard_last_action_request(engine)
  assert_eq(@engine.engine_action_request_count(engine), 0)
  assert_eq(@engine.engine_stats(engine).live_node_count, 7)
  assert_eq(@engine.engine_stats(engine).live_revision, 1)
  @engine.dispose_engine(engine)
}

///|
test "HarmonyOS publish rollback restores prior tree and counters" {
  let engine = @engine.create_engine(@engine.harmonyos_platform_code())
  assert_true(engine != 0UL)
  assert_eq(
    @engine.engine_publish_tree(engine, 1, harmonyos_a11y_test_first_tree()),
    0,
  )
  let before = @engine.engine_stats(engine)
  assert_eq(before.live_revision, 1)
  assert_eq(before.publish_count, 1)
  assert_eq(before.live_node_count, 4)
  assert_eq(before.last_created, 4)
  assert_eq(before.last_retained, 0)
  assert_eq(before.last_pruned, 0)
  assert_eq(
    @engine.engine_publish_tree(engine, 2, harmonyos_a11y_test_second_tree()),
    0,
  )
  let published = @engine.engine_stats(engine)
  assert_eq(published.live_revision, 2)
  assert_eq(published.publish_count, 2)
  assert_eq(published.live_node_count, 7)
  assert_eq(published.last_created, 4)
  assert_eq(published.last_retained, 3)
  assert_eq(published.last_pruned, 1)
  @engine.engine_publish_rollback(engine)
  let restored = @engine.engine_stats(engine)
  assert_eq(restored.live_revision, 1)
  assert_eq(restored.publish_count, 1)
  assert_eq(restored.live_node_count, 4)
  assert_eq(restored.last_created, 4)
  assert_eq(restored.last_retained, 0)
  assert_eq(restored.last_pruned, 0)
  assert_eq(
    @engine.engine_reason(engine),
    "publish rolled back after native rejection",
  )
  assert_eq(
    @engine.engine_publish_tree(engine, 2, harmonyos_a11y_test_first_tree()),
    0,
  )
  let retried = @engine.engine_stats(engine)
  assert_eq(retried.live_revision, 2)
  assert_eq(retried.publish_count, 2)
  assert_eq(retried.live_node_count, 4)
  assert_eq(retried.last_created, 0)
  assert_eq(retried.last_retained, 4)
  assert_eq(retried.last_pruned, 0)
  @engine.dispose_engine(engine)
}

///|
test "HarmonyOS deterministic cleanup releases handles and retains zero objects" {
  let host = @harmonyos.HarmonyOsAccessibilityHost::deterministic()
  let bridge = @a11y.AccessibilityBridge::new(host)
  assert_eq(bridge.publish(harmonyos_a11y_test_second_tree()), Ok(1))
  assert_eq(bridge.announce("Saved"), Ok(()))
  assert_eq(bridge.request_focus("field"), Ok(()))
  assert_eq(
    bridge.dispatch_platform_action(
      @a11y.AccessibilityPlatformActionRequest::new(
        revision=1,
        node_id="save",
        action=@a11y.Press,
      ),
    ),
    Ok(@a11y.Pressed("save")),
  )
  let seam = bridge.host()
  assert_eq(seam.observe_runtime(4096UL).code, 2)
  assert_eq(seam.cleanup_state(4096UL).code, 2)
  seam.dispose()
  seam.dispose()
  assert_eq(
    seam.availability(),
    @harmonyos.HarmonyOsAccessibilityAvailability::Disposed,
  )
  assert_eq(seam.native_handle(), 0UL)
  assert_eq(seam.engine_handle(), 0UL)
  assert_eq(seam.published_revision(), 0)
  match seam.published_tree() {
    None => ()
    Some(_) => fail("disposed HarmonyOS host must drop its published tree")
  }
  assert_eq(seam.stats().live_revision, 0)
  assert_eq(seam.stats().live_node_count, 0)
  assert_eq(seam.announcements(), [])
  assert_eq(seam.focus_requests(), [])
  assert_eq(seam.queued_actions(), [])
  assert_eq(
    bridge.publish(harmonyos_a11y_test_first_tree()),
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
  assert_eq(
    seam.attach_container(4096UL),
    Err(@a11y.UnsupportedHost("harmonyos-arkui")),
  )
}
