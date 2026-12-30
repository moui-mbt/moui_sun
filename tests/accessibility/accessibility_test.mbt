///|
fn accessibility_test_rect(
  x : Double,
  y : Double,
  width : Double,
  height : Double,
) -> @geometry.Rect {
  @geometry.Rect::new(x~, y~, width~, height~)
}

///|
fn accessibility_test_spec(
  id : String,
  role : @a11y.AccessibilityRole,
  bounds : @geometry.Rect,
  parent_id? : String,
  label~ : String = "",
  description~ : String = "",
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
    description~,
    value~,
    state?,
    actions?,
  )
}

///|
fn accessibility_test_root(
  specs : Array[@a11y.AccessibilityNodeSpec],
  limits? : @a11y.AccessibilityLimits,
) -> @a11y.AccessibilityTree {
  match
    @a11y.AccessibilityTree::build(
      "root",
      specs,
      match limits {
        Some(limits) => limits
        None => @a11y.AccessibilityLimits::default()
      },
    ) {
    Ok(tree) => tree
    Err(error) =>
      abort("expected a valid accessibility tree: \{error.message()}")
  }
}

///|
fn accessibility_test_expect_build_error(
  root_id : String,
  specs : Array[@a11y.AccessibilityNodeSpec],
  limits : @a11y.AccessibilityLimits,
  expected : @a11y.AccessibilityBuildError,
) -> Unit raise {
  match @a11y.AccessibilityTree::build(root_id, specs, limits) {
    Ok(_) => fail("expected accessibility build error: \{expected.message()}")
    Err(error) => assert_eq(error, expected)
  }
}

///|
fn accessibility_test_base_specs() -> Array[@a11y.AccessibilityNodeSpec] {
  [
    accessibility_test_spec(
      "root",
      @a11y.Group,
      accessibility_test_rect(0.0, 0.0, 320.0, 240.0),
    ),
    accessibility_test_spec(
      "title",
      @a11y.StaticText,
      accessibility_test_rect(16.0, 12.0, 288.0, 24.0),
      parent_id="root",
      label="Settings",
    ),
    accessibility_test_spec(
      "list",
      @a11y.List,
      accessibility_test_rect(16.0, 48.0, 288.0, 120.0),
      parent_id="root",
      label="Sections",
    ),
    accessibility_test_spec(
      "item-a",
      @a11y.ListItem,
      accessibility_test_rect(16.0, 48.0, 288.0, 40.0),
      parent_id="list",
      label="Profile",
      state={ ..@a11y.AccessibilityState::default(), focused: true, },
    ),
    accessibility_test_spec(
      "item-b",
      @a11y.ListItem,
      accessibility_test_rect(16.0, 88.0, 288.0, 40.0),
      parent_id="list",
      label="Privacy",
    ),
    accessibility_test_spec(
      "item-c",
      @a11y.ListItem,
      accessibility_test_rect(16.0, 128.0, 288.0, 40.0),
      parent_id="list",
      label="Notifications",
    ),
    accessibility_test_spec(
      "save",
      @a11y.Button,
      accessibility_test_rect(184.0, 184.0, 120.0, 40.0),
      parent_id="root",
      label="Save",
    ),
    accessibility_test_spec(
      "enabled",
      @a11y.Checkbox,
      accessibility_test_rect(16.0, 184.0, 120.0, 40.0),
      parent_id="root",
      label="Enable animations",
      state={ ..@a11y.AccessibilityState::default(), checked: Some(true), },
    ),
  ]
}

///|
test "role catalog labels every bounded role and exposes default actions" {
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
  let labels : Array[String] = [
    "button", "checkbox", "radio", "toggle", "text_field", "static_text", "slider",
    "list", "list_item", "dialog", "image", "link", "progress", "group", "scroll_area",
    "custom",
  ]
  assert_eq(roles.length(), 16)
  for index in 0..<roles.length() {
    assert_eq(roles[index].label(), labels[index])
  }
  assert_eq(@a11y.Button.default_actions(), [@a11y.Press, @a11y.Focus])
  assert_eq(@a11y.Checkbox.default_actions(), [
    @a11y.Press,
    @a11y.Focus,
    @a11y.Toggle,
  ])
  assert_eq(@a11y.TextField.default_actions(), [@a11y.Focus, @a11y.SetValue])
  assert_eq(@a11y.Slider.default_actions(), [
    @a11y.Focus,
    @a11y.SetValue,
    @a11y.Increment,
    @a11y.Decrement,
  ])
  assert_eq(@a11y.ScrollArea.default_actions(), [@a11y.Scroll])
  assert_eq(@a11y.Custom.default_actions(), [])
}

///|
test "builder preserves stable pre-order ids, parent links, and state" {
  let tree = accessibility_test_root(accessibility_test_base_specs())
  assert_eq(tree.pre_order(), [
    "root", "title", "list", "item-a", "item-b", "item-c", "save", "enabled",
  ])
  assert_eq(tree.root_id(), "root")
  assert_eq(tree.node_count(), 8)
  match tree.node("list") {
    Some(node) => {
      assert_eq(node.children(), ["item-a", "item-b", "item-c"])
      assert_eq(node.parent_id(), Some("root"))
      assert_eq(node.role(), @a11y.List)
      assert_eq(node.label(), "Sections")
    }
    None => fail("list node should exist")
  }
  match tree.node("enabled") {
    Some(node) => {
      assert_eq(node.state().checked, Some(true))
      assert_true(node.state().enabled)
      assert_true(node.state().visible)
      assert_eq(node.actions(), [@a11y.Press, @a11y.Focus, @a11y.Toggle])
    }
    None => fail("enabled node should exist")
  }
}

///|
test "deterministic focus order wraps in both directions" {
  let tree = accessibility_test_root(accessibility_test_base_specs())
  assert_eq(tree.focus_id(), Some("item-a"))
  assert_eq(tree.focus_order(), [
    "item-a", "item-b", "item-c", "save", "enabled",
  ])
  assert_eq(tree.focus_next(None), Some("item-a"))
  assert_eq(tree.focus_next(Some("item-a")), Some("item-b"))
  assert_eq(tree.focus_next(Some("enabled")), Some("item-a"))
  assert_eq(tree.focus_next(Some("missing")), Some("item-a"))
  assert_eq(tree.focus_previous(None), Some("enabled"))
  assert_eq(tree.focus_previous(Some("item-a")), Some("enabled"))
  assert_eq(tree.focus_previous(Some("missing")), Some("enabled"))
}

///|
test "hit testing returns the deepest node and breaks ties by paint order" {
  let tree = accessibility_test_root(accessibility_test_base_specs())
  assert_eq(tree.hit_test(@geometry.Point::new(x=20.0, y=60.0)), Some("item-a"))
  assert_eq(tree.hit_test(@geometry.Point::new(x=200.0, y=200.0)), Some("save"))
  assert_eq(tree.hit_test(@geometry.Point::new(x=400.0, y=400.0)), None)

  let overlapping = accessibility_test_root([
    accessibility_test_spec(
      "root",
      @a11y.Group,
      accessibility_test_rect(0.0, 0.0, 10.0, 10.0),
    ),
    accessibility_test_spec(
      "first",
      @a11y.Button,
      accessibility_test_rect(0.0, 0.0, 10.0, 10.0),
      parent_id="root",
    ),
    accessibility_test_spec(
      "second",
      @a11y.Button,
      accessibility_test_rect(0.0, 0.0, 10.0, 10.0),
      parent_id="root",
    ),
  ])
  assert_eq(
    overlapping.hit_test(@geometry.Point::new(x=5.0, y=5.0)),
    Some("second"),
  )
}

///|
test "builder rejects duplicate ids, missing links, cycles, and multiple roots" {
  let root = accessibility_test_spec(
    "root",
    @a11y.Group,
    accessibility_test_rect(0.0, 0.0, 10.0, 10.0),
  )
  let child = accessibility_test_spec(
    "child",
    @a11y.Button,
    accessibility_test_rect(0.0, 0.0, 10.0, 10.0),
    parent_id="root",
  )
  accessibility_test_expect_build_error(
    "root",
    [root],
    @a11y.AccessibilityLimits::new(max_nodes=0),
    @a11y.TooManyNodes(1, 0),
  )
  accessibility_test_expect_build_error(
    "",
    [
      accessibility_test_spec(
        "",
        @a11y.Group,
        accessibility_test_rect(0.0, 0.0, 10.0, 10.0),
      ),
    ],
    @a11y.AccessibilityLimits::default(),
    @a11y.EmptyNodeId,
  )
  accessibility_test_expect_build_error(
    "root",
    [root, root],
    @a11y.AccessibilityLimits::default(),
    @a11y.DuplicateNodeId("root"),
  )
  accessibility_test_expect_build_error(
    "missing",
    [child],
    @a11y.AccessibilityLimits::default(),
    @a11y.MissingRoot("missing"),
  )
  accessibility_test_expect_build_error(
    "root",
    [
      accessibility_test_spec(
        "root",
        @a11y.Group,
        accessibility_test_rect(0.0, 0.0, 10.0, 10.0),
        parent_id="child",
      ),
      accessibility_test_spec(
        "child",
        @a11y.Group,
        accessibility_test_rect(0.0, 0.0, 10.0, 10.0),
      ),
    ],
    @a11y.AccessibilityLimits::default(),
    @a11y.RootHasParent("root"),
  )
  accessibility_test_expect_build_error(
    "root",
    [
      root,
      accessibility_test_spec(
        "orphan",
        @a11y.Group,
        accessibility_test_rect(0.0, 0.0, 10.0, 10.0),
      ),
    ],
    @a11y.AccessibilityLimits::default(),
    @a11y.MultipleRoots(2),
  )
  accessibility_test_expect_build_error(
    "root",
    [
      root,
      accessibility_test_spec(
        "child",
        @a11y.Button,
        accessibility_test_rect(0.0, 0.0, 10.0, 10.0),
        parent_id="missing",
      ),
    ],
    @a11y.AccessibilityLimits::default(),
    @a11y.MissingParent("child", "missing"),
  )
  accessibility_test_expect_build_error(
    "root",
    [
      accessibility_test_spec(
        "root",
        @a11y.Group,
        accessibility_test_rect(0.0, 0.0, 10.0, 10.0),
        parent_id="root",
      ),
    ],
    @a11y.AccessibilityLimits::default(),
    @a11y.SelfParent("root"),
  )
  accessibility_test_expect_build_error(
    "a",
    [
      accessibility_test_spec(
        "a",
        @a11y.Group,
        accessibility_test_rect(0.0, 0.0, 10.0, 10.0),
        parent_id="b",
      ),
      accessibility_test_spec(
        "b",
        @a11y.Group,
        accessibility_test_rect(0.0, 0.0, 10.0, 10.0),
        parent_id="a",
      ),
    ],
    @a11y.AccessibilityLimits::default(),
    @a11y.Cycle("a"),
  )
}

///|
test "builder enforces depth, children, text, bounds, and focus limits" {
  let root = accessibility_test_spec(
    "root",
    @a11y.Group,
    accessibility_test_rect(0.0, 0.0, 10.0, 10.0),
  )
  accessibility_test_expect_build_error(
    "root",
    [
      root,
      accessibility_test_spec(
        "child",
        @a11y.Button,
        accessibility_test_rect(0.0, 0.0, 10.0, 10.0),
        parent_id="root",
      ),
    ],
    @a11y.AccessibilityLimits::new(max_depth=0),
    @a11y.DepthExceeded("child", 1, 0),
  )
  accessibility_test_expect_build_error(
    "root",
    [
      root,
      accessibility_test_spec(
        "one",
        @a11y.Button,
        accessibility_test_rect(0.0, 0.0, 10.0, 10.0),
        parent_id="root",
      ),
      accessibility_test_spec(
        "two",
        @a11y.Button,
        accessibility_test_rect(0.0, 0.0, 10.0, 10.0),
        parent_id="root",
      ),
    ],
    @a11y.AccessibilityLimits::new(max_children=1),
    @a11y.TooManyChildren("root", 2, 1),
  )
  accessibility_test_expect_build_error(
    "root",
    [
      accessibility_test_spec(
        "root",
        @a11y.Group,
        accessibility_test_rect(0.0, 0.0, 10.0, 10.0),
        label="long",
      ),
    ],
    @a11y.AccessibilityLimits::new(max_label_length=3),
    @a11y.LabelTooLong("root", 4, 3),
  )
  accessibility_test_expect_build_error(
    "root",
    [
      accessibility_test_spec(
        "root",
        @a11y.Group,
        accessibility_test_rect(0.0, 0.0, 10.0, 10.0),
        value="long",
      ),
    ],
    @a11y.AccessibilityLimits::new(max_value_length=3),
    @a11y.ValueTooLong("root", 4, 3),
  )
  accessibility_test_expect_build_error(
    "root",
    [
      accessibility_test_spec(
        "root",
        @a11y.Group,
        accessibility_test_rect(0.0, 0.0, 10.0, 10.0),
        description="long",
      ),
    ],
    @a11y.AccessibilityLimits::new(max_description_length=3),
    @a11y.DescriptionTooLong("root", 4, 3),
  )
  accessibility_test_expect_build_error(
    "root",
    [
      accessibility_test_spec(
        "root",
        @a11y.Group,
        accessibility_test_rect(0.0, 0.0, 0.0, 10.0),
      ),
    ],
    @a11y.AccessibilityLimits::default(),
    @a11y.InvalidBounds("root"),
  )
  accessibility_test_expect_build_error(
    "root",
    [
      accessibility_test_spec(
        "root",
        @a11y.Group,
        accessibility_test_rect(0.0, 0.0, 10.0, 10.0),
        state={ ..@a11y.AccessibilityState::default(), focused: true, },
      ),
      accessibility_test_spec(
        "child",
        @a11y.Button,
        accessibility_test_rect(0.0, 0.0, 10.0, 10.0),
        parent_id="root",
        state={ ..@a11y.AccessibilityState::default(), focused: true, },
      ),
    ],
    @a11y.AccessibilityLimits::default(),
    @a11y.MultipleFocusedNodes(2),
  )
  accessibility_test_expect_build_error(
    "root",
    [
      accessibility_test_spec(
        "root",
        @a11y.Group,
        @geometry.Rect::new(x=0.0, y=0.0, width=0.0 / 0.0, height=10.0),
      ),
    ],
    @a11y.AccessibilityLimits::default(),
    @a11y.InvalidBounds("root"),
  )
}

///|
test "all semantic actions dispatch and every action has a stable label" {
  let all_actions : Array[@a11y.AccessibilityAction] = [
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
  let labels : Array[String] = [
    "press", "focus", "toggle", "set_value", "increment", "decrement", "scroll",
    "show_menu", "dismiss",
  ]
  for index in 0..<all_actions.length() {
    assert_eq(all_actions[index].label(), labels[index])
  }
  let tree = accessibility_test_root([
    accessibility_test_spec(
      "root",
      @a11y.Group,
      accessibility_test_rect(0.0, 0.0, 100.0, 100.0),
    ),
    accessibility_test_spec(
      "all",
      @a11y.Custom,
      accessibility_test_rect(0.0, 0.0, 100.0, 100.0),
      parent_id="root",
      state={ ..@a11y.AccessibilityState::default(), checked: Some(false), },
      actions=all_actions,
    ),
  ])
  assert_eq(
    tree.dispatch_action_with_value("all", @a11y.Press, None),
    Ok(@a11y.Pressed("all")),
  )
  assert_eq(
    tree.dispatch_action_with_value("all", @a11y.Focus, None),
    Ok(@a11y.Focused("all")),
  )
  assert_eq(
    tree.dispatch_action_with_value("all", @a11y.Toggle, None),
    Ok(@a11y.Toggled("all", true)),
  )
  assert_eq(
    tree.dispatch_action_with_value("all", @a11y.SetValue, Some("hello")),
    Ok(@a11y.ValueSet("all", "hello")),
  )
  assert_eq(
    tree.dispatch_action_with_value("all", @a11y.Increment, None),
    Ok(@a11y.Incremented("all")),
  )
  assert_eq(
    tree.dispatch_action_with_value("all", @a11y.Decrement, None),
    Ok(@a11y.Decremented("all")),
  )
  assert_eq(
    tree.dispatch_action_with_value("all", @a11y.Scroll, None),
    Ok(@a11y.Scrolled("all")),
  )
  assert_eq(
    tree.dispatch_action_with_value("all", @a11y.ShowMenu, None),
    Ok(@a11y.MenuShown("all")),
  )
  assert_eq(
    tree.dispatch_action_with_value("all", @a11y.Dismiss, None),
    Ok(@a11y.Dismissed("all")),
  )
  assert_eq(
    tree.dispatch_action_with_value("all", @a11y.SetValue, None),
    Err(@a11y.MissingActionValue("all", @a11y.SetValue)),
  )
}

///|
test "actions explicitly reject invalid, disabled, unsupported, value, and toggle errors" {
  let tree = accessibility_test_root([
    accessibility_test_spec(
      "root",
      @a11y.Group,
      accessibility_test_rect(0.0, 0.0, 100.0, 100.0),
    ),
    accessibility_test_spec(
      "disabled",
      @a11y.Button,
      accessibility_test_rect(0.0, 0.0, 100.0, 50.0),
      parent_id="root",
      state={ ..@a11y.AccessibilityState::default(), enabled: false, },
    ),
    accessibility_test_spec(
      "label",
      @a11y.StaticText,
      accessibility_test_rect(0.0, 50.0, 100.0, 50.0),
      parent_id="root",
    ),
    accessibility_test_spec(
      "toggler",
      @a11y.Custom,
      accessibility_test_rect(0.0, 0.0, 100.0, 100.0),
      parent_id="root",
      actions=[@a11y.Toggle],
    ),
  ])
  assert_eq(
    tree.dispatch_action_with_value("missing", @a11y.Press, None),
    Err(@a11y.InvalidNode("missing")),
  )
  assert_eq(
    tree.dispatch_action_with_value("disabled", @a11y.Press, None),
    Err(@a11y.DisabledNode("disabled")),
  )
  assert_eq(
    tree.dispatch_action_with_value("label", @a11y.Press, None),
    Err(@a11y.UnsupportedAction("label", @a11y.Press)),
  )
  assert_eq(
    tree.dispatch_action_with_value("disabled", @a11y.ShowMenu, None),
    Err(@a11y.DisabledNode("disabled")),
  )
  assert_eq(
    tree.dispatch_action_with_value("label", @a11y.SetValue, Some("x")),
    Err(@a11y.UnsupportedAction("label", @a11y.SetValue)),
  )
  assert_eq(
    tree.dispatch_action_with_value("toggler", @a11y.SetValue, None),
    Err(@a11y.UnsupportedAction("toggler", @a11y.SetValue)),
  )
  assert_eq(
    tree.dispatch_action_with_value("toggler", @a11y.Toggle, None),
    Err(@a11y.NotCheckable("toggler")),
  )
}

///|
test "live-region announcements honor policy, priority, and empty-message rejection" {
  let tree = accessibility_test_root([
    accessibility_test_spec(
      "root",
      @a11y.Group,
      accessibility_test_rect(0.0, 0.0, 100.0, 100.0),
    ),
    accessibility_test_spec(
      "polite",
      @a11y.StaticText,
      accessibility_test_rect(0.0, 0.0, 100.0, 20.0),
      parent_id="root",
      state={
        ..@a11y.AccessibilityState::default(),
        live_region: @a11y.LiveRegion::Polite,
      },
    ),
    accessibility_test_spec(
      "assertive",
      @a11y.StaticText,
      accessibility_test_rect(0.0, 20.0, 100.0, 20.0),
      parent_id="root",
      state={
        ..@a11y.AccessibilityState::default(),
        live_region: @a11y.LiveRegion::Assertive,
      },
    ),
    accessibility_test_spec(
      "silent",
      @a11y.StaticText,
      accessibility_test_rect(0.0, 40.0, 100.0, 20.0),
      parent_id="root",
    ),
  ])
  match tree.live_region_announcement("polite", "Saved") {
    Ok(announcement) => {
      assert_eq(announcement.node_id, Some("polite"))
      assert_eq(announcement.message, "Saved")
      assert_eq(announcement.priority, @a11y.AnnouncementPriority::Polite)
    }
    Err(_) => fail("polite live region should announce")
  }
  match tree.live_region_announcement("assertive", "Connection lost") {
    Ok(announcement) => {
      assert_eq(announcement.node_id, Some("assertive"))
      assert_eq(announcement.priority, @a11y.AnnouncementPriority::Assertive)
    }
    Err(_) => fail("assertive live region should announce")
  }
  assert_eq(
    tree.live_region_announcement("silent", "Ignored"),
    Err(@a11y.SilentLiveRegion("silent")),
  )
  assert_eq(
    tree.live_region_announcement("polite", ""),
    Err(@a11y.EmptyMessage("polite")),
  )
  assert_eq(
    tree.live_region_announcement("missing", "Ignored"),
    Err(@a11y.InvalidNode("missing")),
  )
}

///|
fn accessibility_test_diff_kind_count(
  entries : Array[@a11y.AccessibilityDiffEntry],
  kind : @a11y.AccessibilityDiffKind,
) -> Int32 {
  let mut count = 0
  for entry in entries {
    if entry.kind() == kind {
      count = count + 1
    }
  }
  count
}

///|
fn accessibility_test_previous_tree() -> @a11y.AccessibilityTree {
  accessibility_test_root([
    accessibility_test_spec(
      "root",
      @a11y.Group,
      accessibility_test_rect(0.0, 0.0, 400.0, 300.0),
    ),
    accessibility_test_spec(
      "list",
      @a11y.List,
      accessibility_test_rect(10.0, 10.0, 200.0, 200.0),
      parent_id="root",
    ),
    accessibility_test_spec(
      "item-a",
      @a11y.ListItem,
      accessibility_test_rect(10.0, 10.0, 200.0, 40.0),
      parent_id="list",
    ),
    accessibility_test_spec(
      "item-b",
      @a11y.ListItem,
      accessibility_test_rect(10.0, 50.0, 200.0, 40.0),
      parent_id="list",
    ),
    accessibility_test_spec(
      "item-c",
      @a11y.ListItem,
      accessibility_test_rect(10.0, 90.0, 200.0, 40.0),
      parent_id="list",
    ),
    accessibility_test_spec(
      "checkbox",
      @a11y.Checkbox,
      accessibility_test_rect(250.0, 10.0, 120.0, 40.0),
      parent_id="root",
      state={ ..@a11y.AccessibilityState::default(), checked: Some(true), },
    ),
    accessibility_test_spec(
      "button",
      @a11y.Button,
      accessibility_test_rect(250.0, 60.0, 120.0, 40.0),
      parent_id="root",
      state={ ..@a11y.AccessibilityState::default(), focused: true, },
    ),
    accessibility_test_spec(
      "removed-link",
      @a11y.Link,
      accessibility_test_rect(250.0, 110.0, 120.0, 40.0),
      parent_id="root",
    ),
  ])
}

///|
fn accessibility_test_next_tree() -> @a11y.AccessibilityTree {
  accessibility_test_root([
    accessibility_test_spec(
      "root",
      @a11y.Group,
      accessibility_test_rect(0.0, 0.0, 400.0, 300.0),
    ),
    accessibility_test_spec(
      "list",
      @a11y.List,
      accessibility_test_rect(10.0, 10.0, 200.0, 200.0),
      parent_id="root",
    ),
    accessibility_test_spec(
      "item-c",
      @a11y.ListItem,
      accessibility_test_rect(10.0, 10.0, 200.0, 40.0),
      parent_id="list",
    ),
    accessibility_test_spec(
      "item-a",
      @a11y.ListItem,
      accessibility_test_rect(10.0, 50.0, 200.0, 40.0),
      parent_id="list",
      state={ ..@a11y.AccessibilityState::default(), focused: true, },
    ),
    accessibility_test_spec(
      "item-b",
      @a11y.ListItem,
      accessibility_test_rect(10.0, 90.0, 200.0, 40.0),
      parent_id="list",
    ),
    accessibility_test_spec(
      "help",
      @a11y.Link,
      accessibility_test_rect(10.0, 130.0, 200.0, 40.0),
      parent_id="list",
      label="Help",
    ),
    accessibility_test_spec(
      "checkbox",
      @a11y.Checkbox,
      accessibility_test_rect(250.0, 10.0, 120.0, 40.0),
      parent_id="root",
      state={ ..@a11y.AccessibilityState::default(), checked: Some(false), },
    ),
    accessibility_test_spec(
      "button",
      @a11y.Button,
      accessibility_test_rect(250.0, 60.0, 120.0, 40.0),
      parent_id="root",
    ),
  ])
}

///|
test "structural diff reports added, updated, removed, reordered, and focus changes" {
  let previous = accessibility_test_previous_tree()
  let next = accessibility_test_next_tree()
  let diff = @a11y.AccessibilityDiff::between(previous, next, 7, 8)
  assert_eq(diff.previous_revision(), 7)
  assert_eq(diff.next_revision(), 8)
  let entries = diff.entries()
  assert_eq(entries.length(), 10)
  assert_eq(accessibility_test_diff_kind_count(entries, @a11y.Added), 1)
  assert_eq(accessibility_test_diff_kind_count(entries, @a11y.Updated), 5)
  assert_eq(accessibility_test_diff_kind_count(entries, @a11y.Removed), 1)
  assert_eq(accessibility_test_diff_kind_count(entries, @a11y.Reordered), 2)
  assert_eq(accessibility_test_diff_kind_count(entries, @a11y.FocusChanged), 1)
  let mut saw_added = false
  let mut saw_removed = false
  let mut saw_reordered = false
  let mut saw_checkbox_update = false
  let mut saw_focus = false
  for entry in entries {
    if entry.kind() == @a11y.Added && entry.node_id() == "help" {
      saw_added = true
    }
    if entry.kind() == @a11y.Removed && entry.node_id() == "removed-link" {
      saw_removed = true
    }
    if entry.kind() == @a11y.Reordered && entry.node_id() == "list" {
      saw_reordered = true
      assert_eq(entry.changed_fields(), ["children"])
    }
    if entry.kind() == @a11y.Updated && entry.node_id() == "checkbox" {
      saw_checkbox_update = true
      assert_eq(entry.changed_fields(), ["state"])
    }
    if entry.kind() == @a11y.FocusChanged {
      saw_focus = true
      assert_eq(entry.node_id(), "item-a")
      assert_eq(entry.previous_node_id(), Some("button"))
    }
  }
  assert_true(saw_added)
  assert_true(saw_removed)
  assert_true(saw_reordered)
  assert_true(saw_checkbox_update)
  assert_true(saw_focus)
  let mutable_copy = diff.entries()
  mutable_copy.clear()
  assert_eq(diff.entries().length(), 10)
}

///|
fn accessibility_test_host_tree() -> @a11y.AccessibilityTree {
  accessibility_test_root([
    accessibility_test_spec(
      "root",
      @a11y.Group,
      accessibility_test_rect(0.0, 0.0, 320.0, 200.0),
    ),
    accessibility_test_spec(
      "save",
      @a11y.Button,
      accessibility_test_rect(180.0, 140.0, 120.0, 40.0),
      parent_id="root",
      label="Save",
    ),
    accessibility_test_spec(
      "status",
      @a11y.StaticText,
      accessibility_test_rect(20.0, 20.0, 280.0, 24.0),
      parent_id="root",
      label="Ready",
      state={
        ..@a11y.AccessibilityState::default(),
        live_region: @a11y.LiveRegion::Polite,
      },
    ),
    accessibility_test_spec(
      "name",
      @a11y.TextField,
      accessibility_test_rect(20.0, 60.0, 280.0, 40.0),
      parent_id="root",
      value="Ada",
    ),
    accessibility_test_spec(
      "disabled",
      @a11y.Button,
      accessibility_test_rect(20.0, 110.0, 120.0, 40.0),
      parent_id="root",
      state={ ..@a11y.AccessibilityState::default(), enabled: false, },
    ),
    accessibility_test_spec(
      "toggler",
      @a11y.Custom,
      accessibility_test_rect(180.0, 20.0, 120.0, 40.0),
      parent_id="root",
      actions=[@a11y.Toggle],
    ),
  ])
}

///|
test "mock host bridge publishes revisions, announces, focuses, and dispatches actions" {
  let bridge = @a11y.AccessibilityBridge::new(
    @a11y.MockAccessibilityHost::new(),
  )
  let tree = accessibility_test_host_tree()
  assert_eq(bridge.revision(), 0)
  assert_eq(bridge.publish(tree), Ok(1))
  assert_eq(bridge.revision(), 1)
  assert_eq(bridge.publish(tree), Ok(2))
  assert_eq(bridge.revision(), 2)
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
    bridge.announce_live_region("save", "Ignored"),
    Err(@a11y.SilentLiveRegion("save")),
  )
  assert_eq(
    bridge.announce_live_region("status", ""),
    Err(@a11y.EmptyMessage("status")),
  )
  assert_eq(
    bridge.announce_live_region("missing", "Ignored"),
    Err(@a11y.InvalidNode("missing")),
  )
  assert_eq(bridge.request_focus("save"), Ok(()))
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
        node_id="name",
        action=@a11y.SetValue,
      ),
    ),
    Err(@a11y.MissingActionValue("name", @a11y.SetValue)),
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
        node_id="toggler",
        action=@a11y.Toggle,
      ),
    ),
    Err(@a11y.NotCheckable("toggler")),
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

  let host = bridge.host()
  assert_eq(host.published_revision(), 2)
  assert_eq(host.published_revisions(), [1, 2])
  match host.published_tree() {
    Some(published) => assert_eq(published.node_count(), tree.node_count())
    None => fail("mock host should retain the published tree")
  }
  assert_eq(host.announcements().length(), 3)
  let announcements = host.announcements()
  assert_eq(announcements[0].message, "Saved")
  assert_eq(announcements[0].priority, @a11y.AnnouncementPriority::Polite)
  assert_eq(announcements[1].message, "Connection lost")
  assert_eq(announcements[1].priority, @a11y.AnnouncementPriority::Assertive)
  assert_eq(announcements[2].node_id, Some("status"))
  assert_eq(announcements[2].message, "Ready")
  assert_eq(host.focus_requests().length(), 1)
  let focus_requests = host.focus_requests()
  assert_eq(focus_requests[0].revision, 2)
  assert_eq(focus_requests[0].node_id, "save")
  assert_eq(host.action_requests().length(), 1)
  let action_requests = host.action_requests()
  assert_eq(action_requests[0].revision, 2)
  assert_eq(action_requests[0].node_id, "save")
  assert_eq(action_requests[0].action, @a11y.Press)
  assert_eq(action_requests[0].value, None)
}

///|
test "unsupported host rejects every bridge entry point with a typed error" {
  let bridge = @a11y.AccessibilityBridge::new(
    @a11y.MockAccessibilityHost::new_unsupported(),
  )
  let tree = accessibility_test_host_tree()
  assert_eq(bridge.publish(tree), Err(@a11y.UnsupportedHost("mock")))
  assert_eq(bridge.announce("Saved"), Err(@a11y.UnsupportedHost("mock")))
  assert_eq(bridge.request_focus("save"), Err(@a11y.UnsupportedHost("mock")))
  assert_eq(
    bridge.dispatch_platform_action(
      @a11y.AccessibilityPlatformActionRequest::new(
        revision=0,
        node_id="save",
        action=@a11y.Press,
      ),
    ),
    Err(@a11y.UnsupportedHost("mock")),
  )
  assert_eq(bridge.revision(), 0)
  match bridge.published_tree() {
    None => ()
    Some(_) => fail("unsupported bridge must not retain a published tree")
  }
}
