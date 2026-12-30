///|
fn accessibility_package_rect() -> @geometry.Rect {
  @geometry.Rect::new(x=0.0, y=0.0, width=100.0, height=50.0)
}

///|
fn accessibility_package_tree(label : String) -> AccessibilityTree {
  let tree = AccessibilityTree::build(
    "root",
    [
      AccessibilityNodeSpec::new(
        id="root",
        role=Group,
        bounds=accessibility_package_rect(),
      ),
      AccessibilityNodeSpec::new(
        id="save",
        role=Button,
        bounds=accessibility_package_rect(),
        parent_id="root",
        label~,
      ),
    ],
    AccessibilityLimits::default(),
  )
  match tree {
    Ok(tree) => tree
    Err(error) =>
      abort("unexpected accessibility build error: \{error.message()}")
  }
}

///|
test "package tree traversal and action dispatch" {
  let tree = accessibility_package_tree("Save")
  assert_eq(tree.pre_order(), ["root", "save"])
  assert_eq(tree.focus_order(), ["save"])
  assert_eq(tree.hit_test(@geometry.Point::new(x=10.0, y=10.0)), Some("save"))
  assert_eq(
    tree.dispatch_action_with_value("save", Press, None),
    Ok(Pressed("save")),
  )
}

///|
test "package structural diff updates a label" {
  let previous = accessibility_package_tree("Save")
  let next = accessibility_package_tree("Store")
  let diff = AccessibilityDiff::between(previous, next, 1, 2)
  let entries = diff.entries()
  assert_eq(entries.length(), 1)
  assert_eq(entries[0].kind(), Updated)
  assert_eq(entries[0].node_id(), "save")
  assert_eq(entries[0].changed_fields(), ["label"])
}

///|
test "package mock host bridge records a revision and announcement" {
  let bridge = AccessibilityBridge::new(MockAccessibilityHost::new())
  let tree = accessibility_package_tree("Save")
  assert_eq(bridge.publish(tree), Ok(1))
  assert_eq(bridge.announce("Published"), Ok(()))
  let host = bridge.host()
  assert_eq(host.published_revisions(), [1])
  assert_eq(host.announcements().length(), 1)
  assert_eq(host.announcements()[0].message, "Published")
}
