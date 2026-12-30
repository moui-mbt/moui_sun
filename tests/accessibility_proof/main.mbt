///|
/// Deterministic Sun accessibility-core proof.
///
/// This command exercises a realistic semantic tree, focus traversal,
/// hit-testing, semantic actions, a live-region announcement, and a
/// revisioned structural diff. It does not load a platform accessibility API,
/// require a GUI session, or observe a screen reader.

///|
struct ProofCheck {
  id : String
  expected : String
  observed : String
  passed : Bool
}

///|
fn proof_out_dir(args : Array[String]) -> String {
  let mut index = 1
  let mut out_dir = "artifacts/accessibility"
  while index < args.length() {
    if args[index] == "--out" && index + 1 < args.length() {
      out_dir = args[index + 1]
      index = index + 2
    } else {
      index = index + 1
    }
  }
  out_dir
}

///|
fn proof_ensure_dir(path : String) -> Unit {
  if path.length() == 0 || @fs.path_exists(path) {
    return
  }
  let chars = path.to_array()
  let mut last_separator = -1
  for index, ch in chars {
    if ch == '/' || ch == '\\' {
      last_separator = index
    }
  }
  if last_separator >= 0 {
    let parent = if last_separator == 0 {
      "/"
    } else {
      path[:last_separator + 1].to_owned()
    }
    if parent != path {
      proof_ensure_dir(parent)
    }
  }
  let _ = try {
    @fs.create_dir(path)
    true
  } catch {
    _ => false
  }
  if !@fs.path_exists(path) {
    abort("cannot create directory: " + path)
  }
}

///|
fn proof_rect(
  x : Double,
  y : Double,
  width : Double,
  height : Double,
) -> @geometry.Rect {
  @geometry.Rect::new(x~, y~, width~, height~)
}

///|
fn proof_spec(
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
fn proof_build_tree(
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
    Err(error) =>
      abort("accessibility proof tree is invalid: \{error.message()}")
  }
}

///|
fn proof_previous_tree() -> @a11y.AccessibilityTree {
  proof_build_tree("root", [
    proof_spec(
      "root",
      @a11y.Dialog,
      proof_rect(0.0, 0.0, 480.0, 360.0),
      label="Preferences",
    ),
    proof_spec(
      "title",
      @a11y.StaticText,
      proof_rect(24.0, 20.0, 220.0, 32.0),
      parent_id="root",
      label="Preferences",
    ),
    proof_spec(
      "status",
      @a11y.StaticText,
      proof_rect(280.0, 20.0, 176.0, 24.0),
      parent_id="root",
      label="Ready",
      state={
        ..@a11y.AccessibilityState::default(),
        live_region: @a11y.LiveRegion::Polite,
      },
    ),
    proof_spec(
      "settings",
      @a11y.List,
      proof_rect(24.0, 64.0, 432.0, 180.0),
      parent_id="root",
      label="Settings",
    ),
    proof_spec(
      "item-a",
      @a11y.ListItem,
      proof_rect(24.0, 72.0, 432.0, 44.0),
      parent_id="settings",
      label="Profile",
    ),
    proof_spec(
      "item-b",
      @a11y.ListItem,
      proof_rect(24.0, 116.0, 432.0, 44.0),
      parent_id="settings",
      label="Privacy",
    ),
    proof_spec(
      "item-c",
      @a11y.ListItem,
      proof_rect(24.0, 160.0, 432.0, 44.0),
      parent_id="settings",
      label="Notifications",
    ),
    proof_spec(
      "reduce-motion",
      @a11y.Checkbox,
      proof_rect(24.0, 260.0, 432.0, 44.0),
      parent_id="root",
      label="Reduce motion",
      state={ ..@a11y.AccessibilityState::default(), checked: Some(true), },
    ),
    proof_spec(
      "display-name",
      @a11y.TextField,
      proof_rect(24.0, 308.0, 280.0, 36.0),
      parent_id="root",
      label="Display name",
      value="Ada",
    ),
    proof_spec(
      "save",
      @a11y.Button,
      proof_rect(384.0, 308.0, 72.0, 36.0),
      parent_id="root",
      label="Save",
      state={ ..@a11y.AccessibilityState::default(), focused: true, },
    ),
    proof_spec(
      "legacy-help",
      @a11y.Link,
      proof_rect(24.0, 348.0, 432.0, 12.0),
      parent_id="root",
      label="Legacy help",
    ),
  ])
}

///|
fn proof_next_tree() -> @a11y.AccessibilityTree {
  proof_build_tree("root", [
    proof_spec(
      "root",
      @a11y.Dialog,
      proof_rect(0.0, 0.0, 480.0, 360.0),
      label="Preferences",
    ),
    proof_spec(
      "title",
      @a11y.StaticText,
      proof_rect(24.0, 20.0, 220.0, 32.0),
      parent_id="root",
      label="Preferences",
    ),
    proof_spec(
      "status",
      @a11y.StaticText,
      proof_rect(280.0, 20.0, 176.0, 24.0),
      parent_id="root",
      label="Saved",
      state={
        ..@a11y.AccessibilityState::default(),
        live_region: @a11y.LiveRegion::Polite,
      },
    ),
    proof_spec(
      "settings",
      @a11y.List,
      proof_rect(24.0, 64.0, 432.0, 180.0),
      parent_id="root",
      label="Settings",
    ),
    proof_spec(
      "item-c",
      @a11y.ListItem,
      proof_rect(24.0, 160.0, 432.0, 44.0),
      parent_id="settings",
      label="Notifications",
    ),
    proof_spec(
      "item-a",
      @a11y.ListItem,
      proof_rect(24.0, 72.0, 432.0, 44.0),
      parent_id="settings",
      label="Profile",
      state={ ..@a11y.AccessibilityState::default(), focused: true, },
    ),
    proof_spec(
      "item-b",
      @a11y.ListItem,
      proof_rect(24.0, 116.0, 432.0, 44.0),
      parent_id="settings",
      label="Privacy",
    ),
    proof_spec(
      "help",
      @a11y.Link,
      proof_rect(24.0, 204.0, 432.0, 36.0),
      parent_id="settings",
      label="Help",
    ),
    proof_spec(
      "reduce-motion",
      @a11y.Checkbox,
      proof_rect(24.0, 260.0, 432.0, 44.0),
      parent_id="root",
      label="Reduce motion",
      state={ ..@a11y.AccessibilityState::default(), checked: Some(false), },
    ),
    proof_spec(
      "display-name",
      @a11y.TextField,
      proof_rect(24.0, 308.0, 280.0, 36.0),
      parent_id="root",
      label="Display name",
      value="Ada",
    ),
    proof_spec(
      "save",
      @a11y.Button,
      proof_rect(384.0, 308.0, 72.0, 36.0),
      parent_id="root",
      label="Save",
    ),
  ])
}

///|
fn proof_join(values : Array[String]) -> String {
  values.join(">")
}

///|
fn proof_action_label(action : @a11y.AccessibilityAction) -> String {
  action.label()
}

///|
fn proof_outcome_label(
  result : Result[
    @a11y.AccessibilityActionOutcome,
    @a11y.AccessibilityActionError,
  ],
) -> String {
  match result {
    Ok(@a11y.Pressed(id)) => "pressed(\{id})"
    Ok(@a11y.Focused(id)) => "focused(\{id})"
    Ok(@a11y.Toggled(id, checked)) => "toggled(\{id},\{checked})"
    Ok(@a11y.ValueSet(id, value)) => "value_set(\{id},\{value})"
    Ok(@a11y.Incremented(id)) => "incremented(\{id})"
    Ok(@a11y.Decremented(id)) => "decremented(\{id})"
    Ok(@a11y.Scrolled(id)) => "scrolled(\{id})"
    Ok(@a11y.MenuShown(id)) => "menu_shown(\{id})"
    Ok(@a11y.Dismissed(id)) => "dismissed(\{id})"
    Err(error) => "error(\{error.message()})"
  }
}

///|
fn proof_diff_kind_count(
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
fn proof_check(
  checks : Array[ProofCheck],
  id : String,
  expected : String,
  observed : String,
) -> Unit {
  checks.push({ id, expected, observed, passed: expected == observed, })
}

///|
fn proof_bool(value : Bool) -> String {
  if value {
    "true"
  } else {
    "false"
  }
}

///|
fn proof_json_escape(value : String) -> String {
  let builder = StringBuilder(capacity=value.length())
  for ch in value {
    match ch.to_int() {
      0x22 => builder.write_string("\\\"")
      0x5C => builder.write_string("\\\\")
      0x0A => builder.write_string("\\n")
      0x0D => builder.write_string("\\r")
      0x09 => builder.write_string("\\t")
      0x08 => builder.write_string("\\b")
      0x0C => builder.write_string("\\f")
      code =>
        if code < 0x20 {
          builder.write_string("\\u00")
          builder.write_string(proof_hex_byte(code))
        } else {
          builder.write_char(ch)
        }
    }
  }
  builder.to_string()
}

///|
fn proof_hex_byte(value : Int32) -> String {
  let digits : Array[Char] = [
    '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'A', 'B', 'C', 'D', 'E', 'F',
  ]
  String::from_array([digits[value / 16 % 16], digits[value % 16]])
}

///|
fn proof_write_string(builder : StringBuilder, value : String) -> Unit {
  builder.write_string("\"")
  builder.write_string(proof_json_escape(value))
  builder.write_string("\"")
}

///|
fn proof_write_optional_string(
  builder : StringBuilder,
  value : String?,
) -> Unit {
  match value {
    Some(value) => proof_write_string(builder, value)
    None => builder.write_string("null")
  }
}

///|
fn proof_write_string_array(
  builder : StringBuilder,
  values : Array[String],
) -> Unit {
  builder.write_string("[")
  for index in 0..<values.length() {
    if index > 0 {
      builder.write_string(",")
    }
    proof_write_string(builder, values[index])
  }
  builder.write_string("]")
}

///|
fn proof_write_action_array(
  builder : StringBuilder,
  actions : Array[@a11y.AccessibilityAction],
) -> Unit {
  builder.write_string("[")
  for index in 0..<actions.length() {
    if index > 0 {
      builder.write_string(",")
    }
    proof_write_string(builder, actions[index].label())
  }
  builder.write_string("]")
}

///|
fn proof_write_bool_option(builder : StringBuilder, value : Bool?) -> Unit {
  match value {
    Some(value) => builder.write_string(proof_bool(value))
    None => builder.write_string("null")
  }
}

///|
fn proof_write_node(
  builder : StringBuilder,
  node : @a11y.AccessibilityNode,
) -> Unit {
  let state = node.state()
  let bounds = node.bounds()
  builder.write_string("{\"id\":")
  proof_write_string(builder, node.id())
  builder.write_string(",\"role\":")
  proof_write_string(builder, node.role().label())
  builder.write_string(",\"label\":")
  proof_write_string(builder, node.label())
  builder.write_string(",\"value\":")
  proof_write_string(builder, node.value())
  builder.write_string(",\"parent\":")
  proof_write_optional_string(builder, node.parent_id())
  builder.write_string(",\"children\":")
  proof_write_string_array(builder, node.children())
  builder.write_string(",\"bounds\":{\"x\":")
  builder.write_string(bounds.origin.x.to_string())
  builder.write_string(",\"y\":")
  builder.write_string(bounds.origin.y.to_string())
  builder.write_string(",\"width\":")
  builder.write_string(bounds.size.width.to_string())
  builder.write_string(",\"height\":")
  builder.write_string(bounds.size.height.to_string())
  builder.write_string("},\"actions\":")
  proof_write_action_array(builder, node.actions())
  builder.write_string(",\"state\":{\"enabled\":")
  builder.write_string(proof_bool(state.enabled))
  builder.write_string(",\"visible\":")
  builder.write_string(proof_bool(state.visible))
  builder.write_string(",\"focused\":")
  builder.write_string(proof_bool(state.focused))
  builder.write_string(",\"checked\":")
  proof_write_bool_option(builder, state.checked)
  builder.write_string(",\"busy\":")
  builder.write_string(proof_bool(state.busy))
  builder.write_string(",\"liveRegion\":")
  proof_write_string(builder, state.live_region.label())
  builder.write_string("}}")
}

///|
fn proof_write_tree(
  builder : StringBuilder,
  tree : @a11y.AccessibilityTree,
) -> Unit {
  builder.write_string("{\"root\":")
  proof_write_string(builder, tree.root_id())
  builder.write_string(",\"nodeCount\":")
  builder.write_string(tree.node_count().to_string())
  builder.write_string(",\"preOrder\":")
  proof_write_string_array(builder, tree.pre_order())
  builder.write_string(",\"nodes\":[")
  let nodes = tree.nodes()
  for index in 0..<nodes.length() {
    if index > 0 {
      builder.write_string(",")
    }
    proof_write_node(builder, nodes[index])
  }
  builder.write_string("]}")
}

///|
fn proof_write_check(builder : StringBuilder, check : ProofCheck) -> Unit {
  builder.write_string("{\"id\":")
  proof_write_string(builder, check.id)
  builder.write_string(",\"expected\":")
  proof_write_string(builder, check.expected)
  builder.write_string(",\"observed\":")
  proof_write_string(builder, check.observed)
  builder.write_string(",\"status\":")
  proof_write_string(builder, if check.passed { "pass" } else { "fail" })
  builder.write_string("}")
}

///|
fn proof_write_action(
  builder : StringBuilder,
  node_id : String,
  action : @a11y.AccessibilityAction,
  value : String?,
  result : Result[
    @a11y.AccessibilityActionOutcome,
    @a11y.AccessibilityActionError,
  ],
) -> Unit {
  builder.write_string("{\"node\":")
  proof_write_string(builder, node_id)
  builder.write_string(",\"action\":")
  proof_write_string(builder, proof_action_label(action))
  builder.write_string(",\"value\":")
  proof_write_optional_string(builder, value)
  builder.write_string(",\"outcome\":")
  proof_write_string(builder, proof_outcome_label(result))
  builder.write_string("}")
}

///|
fn proof_write_diff(
  builder : StringBuilder,
  diff : @a11y.AccessibilityDiff,
) -> Unit {
  builder.write_string("{\"previousRevision\":")
  builder.write_string(diff.previous_revision().to_string())
  builder.write_string(",\"nextRevision\":")
  builder.write_string(diff.next_revision().to_string())
  builder.write_string(",\"entries\":[")
  let entries = diff.entries()
  for index in 0..<entries.length() {
    if index > 0 {
      builder.write_string(",")
    }
    let entry = entries[index]
    builder.write_string("{\"kind\":")
    proof_write_string(builder, entry.kind().label())
    builder.write_string(",\"nodeId\":")
    proof_write_string(builder, entry.node_id())
    builder.write_string(",\"previousNodeId\":")
    proof_write_optional_string(builder, entry.previous_node_id())
    builder.write_string(",\"changedFields\":")
    proof_write_string_array(builder, entry.changed_fields())
    builder.write_string("}")
  }
  builder.write_string("]}")
}

///|
fn proof_report_json(
  tree : @a11y.AccessibilityTree,
  focus_order : Array[String],
  focus_next : String?,
  focus_previous : String?,
  hit_node : String?,
  press_result : Result[
    @a11y.AccessibilityActionOutcome,
    @a11y.AccessibilityActionError,
  ],
  set_value_result : Result[
    @a11y.AccessibilityActionOutcome,
    @a11y.AccessibilityActionError,
  ],
  announcement : @a11y.AccessibilityAnnouncement,
  diff : @a11y.AccessibilityDiff,
  checks : Array[ProofCheck],
) -> String {
  let mut passed = 0
  for check in checks {
    if check.passed {
      passed = passed + 1
    }
  }
  let builder = StringBuilder(capacity=16384)
  builder.write_string("{\"schemaVersion\":1,")
  builder.write_string("\"kind\":\"moui-sun-accessibility-proof\",")
  builder.write_string("\"suite\":\"tests/accessibility_proof\",")
  builder.write_string(
    "\"evidenceBoundary\":\"portable accessibility core and mock host only; no platform bridge or screen-reader observation is claimed\",",
  )
  builder.write_string("\"platformBridges\":[")
  let bridges : Array[(String, String)] = [
    ("macOS NSAccessibility", "not-observed"),
    ("Windows UIA", "not-observed"),
    ("Linux AT-SPI", "not-observed"),
    ("iOS UIKit accessibility", "not-observed"),
    ("Android accessibility", "not-observed"),
    ("HarmonyOS ArkUI", "not-observed"),
  ]
  for index in 0..<bridges.length() {
    if index > 0 {
      builder.write_string(",")
    }
    builder.write_string("{\"name\":")
    proof_write_string(builder, bridges[index].0)
    builder.write_string(",\"status\":")
    proof_write_string(builder, bridges[index].1)
    builder.write_string("}")
  }
  builder.write_string("],")
  builder.write_string("\"tree\":")
  proof_write_tree(builder, tree)
  builder.write_string(",\"focus\":{\"order\":")
  proof_write_string_array(builder, focus_order)
  builder.write_string(",\"nextAfterLast\":")
  proof_write_optional_string(builder, focus_next)
  builder.write_string(",\"previousBeforeFirst\":")
  proof_write_optional_string(builder, focus_previous)
  builder.write_string("},\"hitTest\":{\"point\":{\"x\":40,\"y\":80},\"node\":")
  proof_write_optional_string(builder, hit_node)
  builder.write_string("},\"actions\":[")
  proof_write_action(builder, "save", @a11y.Press, None, press_result)
  builder.write_string(",")
  proof_write_action(
    builder,
    "display-name",
    @a11y.SetValue,
    Some("Ada Lovelace"),
    set_value_result,
  )
  builder.write_string("],\"announcements\":[{\"nodeId\":")
  proof_write_optional_string(builder, announcement.node_id)
  builder.write_string(",\"message\":")
  proof_write_string(builder, announcement.message)
  builder.write_string(",\"priority\":")
  proof_write_string(builder, announcement.priority.label())
  builder.write_string("}],\"diff\":")
  proof_write_diff(builder, diff)
  builder.write_string(",\"totals\":{\"checks\":")
  builder.write_string(checks.length().to_string())
  builder.write_string(",\"passed\":")
  builder.write_string(passed.to_string())
  builder.write_string(",\"failed\":")
  builder.write_string((checks.length() - passed).to_string())
  builder.write_string("},\"checks\":[")
  for index in 0..<checks.length() {
    if index > 0 {
      builder.write_string(",")
    }
    proof_write_check(builder, checks[index])
  }
  builder.write_string("]}")
  builder.to_string()
}

///|
fn main {
  let out_dir = proof_out_dir(@env.args())
  proof_ensure_dir(out_dir)
  let previous = proof_previous_tree()
  let tree = proof_next_tree()
  let focus_order = tree.focus_order()
  let focus_next = tree.focus_next(Some("save"))
  let focus_previous = tree.focus_previous(Some("item-c"))
  let hit_node = tree.hit_test(@geometry.Point::new(x=40.0, y=80.0))
  let press_result = tree.dispatch_action_with_value("save", @a11y.Press, None)
  let set_value_result = tree.dispatch_action_with_value(
    "display-name",
    @a11y.SetValue,
    Some("Ada Lovelace"),
  )
  let announcement = match
    tree.live_region_announcement("status", "Preferences saved") {
    Ok(announcement) => announcement
    Err(error) =>
      abort("accessibility proof announcement failed: \{error.message()}")
  }
  let diff = @a11y.AccessibilityDiff::between(previous, tree, 41, 42)
  let diff_entries = diff.entries()
  let checks : Array[ProofCheck] = []
  let announcement_node = match announcement.node_id {
    Some(id) => id
    None => ""
  }
  proof_check(
    checks,
    "tree-preorder",
    "root>title>status>settings>item-c>item-a>item-b>help>reduce-motion>display-name>save",
    proof_join(tree.pre_order()),
  )
  proof_check(
    checks,
    "focus-order",
    "root>item-c>item-a>item-b>help>reduce-motion>display-name>save",
    proof_join(focus_order),
  )
  proof_check(
    checks,
    "focus-next-wrap",
    "root",
    match focus_next {
      Some(id) => id
      None => ""
    },
  )
  proof_check(
    checks,
    "focus-previous-wrap",
    "root",
    match focus_previous {
      Some(id) => id
      None => ""
    },
  )
  proof_check(
    checks,
    "hit-test-deepest",
    "item-a",
    match hit_node {
      Some(id) => id
      None => ""
    },
  )
  proof_check(
    checks,
    "press-action",
    "pressed(save)",
    proof_outcome_label(press_result),
  )
  proof_check(
    checks,
    "set-value-action",
    "value_set(display-name,Ada Lovelace)",
    proof_outcome_label(set_value_result),
  )
  proof_check(
    checks,
    "live-region-announcement",
    "status:polite:Preferences saved",
    "\{announcement_node}:\{announcement.priority.label()}:\{announcement.message}",
  )
  proof_check(
    checks,
    "diff-kinds",
    "added:1,updated:4,removed:1,reordered:2,focus_changed:1",
    "added:\{proof_diff_kind_count(diff_entries, @a11y.Added)},updated:\{proof_diff_kind_count(diff_entries, @a11y.Updated)},removed:\{proof_diff_kind_count(diff_entries, @a11y.Removed)},reordered:\{proof_diff_kind_count(diff_entries, @a11y.Reordered)},focus_changed:\{proof_diff_kind_count(diff_entries, @a11y.FocusChanged)}",
  )
  let report = proof_report_json(
    tree, focus_order, focus_next, focus_previous, hit_node, press_result, set_value_result,
    announcement, diff, checks,
  )
  @fs.write_string_to_file(out_dir + "/report.json", report)
  let mut passed = 0
  for check in checks {
    if check.passed {
      passed = passed + 1
    }
  }
  println(
    "accessibility proof: \{checks.length()} checks, \{passed} passed, \{checks.length() - passed} failed -> \{out_dir}",
  )
  if passed != checks.length() {
    for check in checks {
      if !check.passed {
        println(
          "  FAIL \{check.id}: expected \{check.expected}; observed \{check.observed}",
        )
      }
    }
    @sys.exit(1)
  }
}
