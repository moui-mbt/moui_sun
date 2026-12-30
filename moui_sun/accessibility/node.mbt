///|
/// Live-region policy. A host announces a node only when this is not `Off`.
#derive(Eq, Debug)
pub(all) enum LiveRegion {
  Off
  Polite
  Assertive
}

///|
pub fn LiveRegion::label(self : LiveRegion) -> String {
  match self {
    Off => "off"
    Polite => "polite"
    Assertive => "assertive"
  }
}

///|
#derive(Eq, Debug)
pub(all) enum AnnouncementPriority {
  Polite
  Assertive
}

///|
pub fn AnnouncementPriority::label(self : AnnouncementPriority) -> String {
  match self {
    Polite => "polite"
    Assertive => "assertive"
  }
}

///|
/// State carried by one semantic node.
#derive(Eq, Debug)
pub(all) struct AccessibilityState {
  enabled : Bool
  visible : Bool
  focused : Bool
  selected : Bool
  checked : Bool?
  expanded : Bool?
  busy : Bool
  live_region : LiveRegion
}

///|
pub fn AccessibilityState::default() -> AccessibilityState {
  {
    enabled: true,
    visible: true,
    focused: false,
    selected: false,
    checked: None,
    expanded: None,
    busy: false,
    live_region: Off,
  }
}

///|
/// Input to the bounded accessibility-tree builder. `parent_id` is omitted for
/// the root; children keep the order in which the specs are supplied.
#derive(Debug)
pub(all) struct AccessibilityNodeSpec {
  id : String
  role : AccessibilityRole
  label : String
  description : String
  value : String
  bounds : @geometry.Rect
  parent_id : String?
  state : AccessibilityState
  actions : Array[AccessibilityAction]
}

///|
pub fn AccessibilityNodeSpec::new(
  id~ : String,
  role~ : AccessibilityRole,
  bounds~ : @geometry.Rect,
  parent_id? : String,
  label~ : String = "",
  description~ : String = "",
  value~ : String = "",
  state? : AccessibilityState,
  actions? : Array[AccessibilityAction],
) -> AccessibilityNodeSpec {
  let resolved_state = match state {
    Some(value) => value
    None => AccessibilityState::default()
  }
  let resolved_actions = match actions {
    Some(value) => value.copy()
    None => role.default_actions()
  }
  {
    id,
    role,
    label,
    description,
    value,
    bounds,
    parent_id,
    state: resolved_state,
    actions: resolved_actions,
  }
}

///|
/// Immutable semantic node in a built accessibility tree.
#derive(Debug)
pub(all) struct AccessibilityNode {
  id : String
  role : AccessibilityRole
  label : String
  description : String
  value : String
  bounds : @geometry.Rect
  parent_id : String?
  children : Array[String]
  state : AccessibilityState
  actions : Array[AccessibilityAction]
}

///|
pub fn AccessibilityNode::id(self : AccessibilityNode) -> String {
  self.id
}

///|
pub fn AccessibilityNode::role(self : AccessibilityNode) -> AccessibilityRole {
  self.role
}

///|
pub fn AccessibilityNode::label(self : AccessibilityNode) -> String {
  self.label
}

///|
pub fn AccessibilityNode::description(self : AccessibilityNode) -> String {
  self.description
}

///|
pub fn AccessibilityNode::value(self : AccessibilityNode) -> String {
  self.value
}

///|
pub fn AccessibilityNode::bounds(self : AccessibilityNode) -> @geometry.Rect {
  self.bounds
}

///|
pub fn AccessibilityNode::parent_id(self : AccessibilityNode) -> String? {
  self.parent_id
}

///|
pub fn AccessibilityNode::children(self : AccessibilityNode) -> Array[String] {
  self.children.copy()
}

///|
pub fn AccessibilityNode::state(self : AccessibilityNode) -> AccessibilityState {
  self.state
}

///|
pub fn AccessibilityNode::actions(
  self : AccessibilityNode,
) -> Array[AccessibilityAction] {
  self.actions.copy()
}

///|
pub fn AccessibilityNode::has_action(
  self : AccessibilityNode,
  action : AccessibilityAction,
) -> Bool {
  accessibility_has_action(self.actions, action)
}
