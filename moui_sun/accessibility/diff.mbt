///|
#derive(Eq, Debug)
pub(all) enum AccessibilityDiffKind {
  Added
  Updated
  Removed
  Reordered
  FocusChanged
}

///|
pub fn AccessibilityDiffKind::label(self : AccessibilityDiffKind) -> String {
  match self {
    Added => "added"
    Updated => "updated"
    Removed => "removed"
    Reordered => "reordered"
    FocusChanged => "focus_changed"
  }
}

///|
/// One immutable structural difference between two tree revisions.
#derive(Debug)
pub(all) struct AccessibilityDiffEntry {
  kind : AccessibilityDiffKind
  node_id : String
  previous_node_id : String?
  changed_fields : Array[String]
}

///|
pub fn AccessibilityDiffEntry::kind(
  self : AccessibilityDiffEntry,
) -> AccessibilityDiffKind {
  self.kind
}

///|
pub fn AccessibilityDiffEntry::node_id(self : AccessibilityDiffEntry) -> String {
  self.node_id
}

///|
pub fn AccessibilityDiffEntry::previous_node_id(
  self : AccessibilityDiffEntry,
) -> String? {
  self.previous_node_id
}

///|
pub fn AccessibilityDiffEntry::changed_fields(
  self : AccessibilityDiffEntry,
) -> Array[String] {
  self.changed_fields.copy()
}

///|
#derive(Debug)
pub(all) struct AccessibilityDiff {
  previous_revision : Int32
  next_revision : Int32
  entries : Array[AccessibilityDiffEntry]
}

///|
pub fn AccessibilityDiff::previous_revision(self : AccessibilityDiff) -> Int32 {
  self.previous_revision
}

///|
pub fn AccessibilityDiff::next_revision(self : AccessibilityDiff) -> Int32 {
  self.next_revision
}

///|
pub fn AccessibilityDiff::entries(
  self : AccessibilityDiff,
) -> Array[AccessibilityDiffEntry] {
  self.entries.copy()
}

///|
fn accessibility_changed_fields(
  previous : AccessibilityNode,
  next : AccessibilityNode,
) -> Array[String] {
  let fields : Array[String] = []
  if previous.role != next.role {
    fields.push("role")
  }
  if previous.label != next.label {
    fields.push("label")
  }
  if previous.description != next.description {
    fields.push("description")
  }
  if previous.value != next.value {
    fields.push("value")
  }
  if previous.bounds != next.bounds {
    fields.push("bounds")
  }
  if previous.parent_id != next.parent_id {
    fields.push("parent_id")
  }
  if previous.state != next.state {
    fields.push("state")
  }
  if !accessibility_action_arrays_equal(previous.actions, next.actions) {
    fields.push("actions")
  }
  fields
}

///|
fn accessibility_action_arrays_equal(
  left : Array[AccessibilityAction],
  right : Array[AccessibilityAction],
) -> Bool {
  if left.length() != right.length() {
    return false
  }
  for index in 0..<left.length() {
    if left[index] != right[index] {
      return false
    }
  }
  true
}

///|
fn accessibility_option_strings_equal(left : String?, right : String?) -> Bool {
  match left {
    Some(left_value) =>
      match right {
        Some(right_value) => left_value == right_value
        None => false
      }
    None =>
      match right {
        Some(_) => false
        None => true
      }
  }
}

///|
pub fn AccessibilityDiff::between(
  previous : AccessibilityTree,
  next : AccessibilityTree,
  previous_revision : Int32,
  next_revision : Int32,
) -> AccessibilityDiff {
  let entries : Array[AccessibilityDiffEntry] = []
  let next_ids = next.pre_order()
  for node_id in next_ids {
    match previous.node(node_id) {
      None =>
        entries.push({
          kind: Added,
          node_id,
          previous_node_id: None,
          changed_fields: [],
        })
      Some(previous_node) =>
        match next.node(node_id) {
          Some(next_node) => {
            let fields = accessibility_changed_fields(previous_node, next_node)
            if fields.length() > 0 {
              entries.push({
                kind: Updated,
                node_id,
                previous_node_id: Some(node_id),
                changed_fields: fields,
              })
            }
            if !accessibility_string_arrays_equal(
                previous_node.children,
                next_node.children,
              ) {
              entries.push({
                kind: Reordered,
                node_id,
                previous_node_id: Some(node_id),
                changed_fields: ["children"],
              })
            }
          }
          None => ()
        }
    }
  }
  for node_id in previous.pre_order() {
    if !next.contains(node_id) {
      entries.push({
        kind: Removed,
        node_id,
        previous_node_id: Some(node_id),
        changed_fields: [],
      })
    }
  }
  if !accessibility_option_strings_equal(previous.focus_id, next.focus_id) {
    let changed_id = match next.focus_id {
      Some(id) => id
      None =>
        match previous.focus_id {
          Some(id) => id
          None => ""
        }
    }
    entries.push({
      kind: FocusChanged,
      node_id: changed_id,
      previous_node_id: previous.focus_id,
      changed_fields: ["focus"],
    })
  }
  { previous_revision, next_revision, entries, }
}
