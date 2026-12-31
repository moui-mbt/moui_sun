///|
/// Host bridge contract. Implementations own platform availability; the
/// portable core performs revision, node, state, and action validation before
/// every call.
pub(open) trait AccessibilityHost {
  fn accessibility_host_name(Self) -> String
  fn accessibility_host_supported(Self) -> Bool
  fn accessibility_host_publish(Self, Int32, AccessibilityTree) -> Result[
    Unit,
    AccessibilityHostError,
  ]
  fn accessibility_host_announce(Self, AccessibilityAnnouncement) -> Result[
    Unit,
    AccessibilityHostError,
  ]
  fn accessibility_host_focus(Self, Int32, String) -> Result[
    Unit,
    AccessibilityHostError,
  ]
  fn accessibility_host_action(Self, AccessibilityPlatformActionRequest) -> Result[
    Unit,
    AccessibilityHostError,
  ]
}

///|
/// Focus request recorded by a host.
#derive(Eq, Debug)
pub(all) struct AccessibilityFocusRequest {
  revision : Int32
  node_id : String
}

///|
/// Action request surfaced by a platform accessibility API.
#derive(Eq, Debug)
pub(all) struct AccessibilityPlatformActionRequest {
  revision : Int32
  node_id : String
  action : AccessibilityAction
  value : String?
}

///|
pub fn AccessibilityPlatformActionRequest::new(
  revision~ : Int32,
  node_id~ : String,
  action~ : AccessibilityAction,
  value? : String,
) -> AccessibilityPlatformActionRequest {
  { revision, node_id, action, value, }
}

///|
/// Revision-owning bridge between the portable tree and one host adapter.
pub struct AccessibilityBridge[H] {
  host : H
  mut revision : Int32
  mut tree : AccessibilityTree?
}

///|
pub fn[H] AccessibilityBridge::new(host : H) -> AccessibilityBridge[H] {
  { host, revision: 0, tree: None, }
}

///|
pub fn[H] AccessibilityBridge::revision(self : AccessibilityBridge[H]) -> Int32 {
  self.revision
}

///|
pub fn[H] AccessibilityBridge::published_tree(
  self : AccessibilityBridge[H],
) -> AccessibilityTree? {
  self.tree
}

///|
/// Return the host for deterministic inspection. Adapters that own native
/// handles should expose their own read-only snapshots instead.
pub fn[H] AccessibilityBridge::host(self : AccessibilityBridge[H]) -> H {
  self.host
}

///|
fn accessibility_action_error_to_host_error(
  error : AccessibilityActionError,
) -> AccessibilityHostError {
  match error {
    InvalidNode(id) => InvalidNode(id)
    DisabledNode(id) => DisabledNode(id)
    UnsupportedAction(id, action) => UnsupportedAction(id, action)
    MissingActionValue(id, action) => MissingActionValue(id, action)
    NotCheckable(id) => NotCheckable(id)
  }
}

///|
fn accessibility_announcement_error_to_host_error(
  error : AccessibilityAnnouncementError,
) -> AccessibilityHostError {
  match error {
    InvalidNode(id) => InvalidNode(id)
    SilentLiveRegion(id) => SilentLiveRegion(id)
    EmptyMessage(id) => EmptyMessage(id)
  }
}

///|
pub fn[H : AccessibilityHost] AccessibilityBridge::publish(
  self : AccessibilityBridge[H],
  tree : AccessibilityTree,
) -> Result[Int32, AccessibilityHostError] {
  if !self.host.accessibility_host_supported() {
    return Err(UnsupportedHost(self.host.accessibility_host_name()))
  }
  let next_revision = self.revision + 1
  match self.host.accessibility_host_publish(next_revision, tree) {
    Ok(_) => {
      self.revision = next_revision
      self.tree = Some(tree)
      Ok(next_revision)
    }
    Err(error) => Err(error)
  }
}

///|
pub fn[H : AccessibilityHost] AccessibilityBridge::announce(
  self : AccessibilityBridge[H],
  message : String,
) -> Result[Unit, AccessibilityHostError] {
  self.announce_with_priority(message, Polite)
}

///|
pub fn[H : AccessibilityHost] AccessibilityBridge::announce_with_priority(
  self : AccessibilityBridge[H],
  message : String,
  priority : AnnouncementPriority,
) -> Result[Unit, AccessibilityHostError] {
  if !self.host.accessibility_host_supported() {
    return Err(UnsupportedHost(self.host.accessibility_host_name()))
  }
  self.host.accessibility_host_announce(
    AccessibilityAnnouncement::new(message~, priority~),
  )
}

///|
pub fn[H : AccessibilityHost] AccessibilityBridge::announce_live_region(
  self : AccessibilityBridge[H],
  node_id : String,
  message : String,
) -> Result[Unit, AccessibilityHostError] {
  if !self.host.accessibility_host_supported() {
    return Err(UnsupportedHost(self.host.accessibility_host_name()))
  }
  let tree = match self.tree {
    Some(tree) => tree
    None => return Err(InvalidNode(node_id))
  }
  let announcement = match tree.live_region_announcement(node_id, message) {
    Ok(announcement) => announcement
    Err(error) =>
      return Err(accessibility_announcement_error_to_host_error(error))
  }
  self.host.accessibility_host_announce(announcement)
}

///|
pub fn[H : AccessibilityHost] AccessibilityBridge::request_focus(
  self : AccessibilityBridge[H],
  node_id : String,
) -> Result[Unit, AccessibilityHostError] {
  if !self.host.accessibility_host_supported() {
    return Err(UnsupportedHost(self.host.accessibility_host_name()))
  }
  let tree = match self.tree {
    Some(tree) => tree
    None => return Err(InvalidNode(node_id))
  }
  if !tree.contains(node_id) {
    return Err(InvalidNode(node_id))
  }
  self.host.accessibility_host_focus(self.revision, node_id)
}

///|
pub fn[H : AccessibilityHost] AccessibilityBridge::dispatch_platform_action(
  self : AccessibilityBridge[H],
  request : AccessibilityPlatformActionRequest,
) -> Result[AccessibilityActionOutcome, AccessibilityHostError] {
  if !self.host.accessibility_host_supported() {
    return Err(UnsupportedHost(self.host.accessibility_host_name()))
  }
  let tree = match self.tree {
    Some(tree) => tree
    None => return Err(InvalidNode(request.node_id))
  }
  if request.revision != self.revision {
    return Err(StaleRevision(self.revision, request.revision))
  }
  let outcome = match
    tree.dispatch_action_with_value(
      request.node_id,
      request.action,
      request.value,
    ) {
    Ok(outcome) => outcome
    Err(error) => return Err(accessibility_action_error_to_host_error(error))
  }
  match self.host.accessibility_host_action(request) {
    Ok(_) => Ok(outcome)
    Err(error) => Err(error)
  }
}

///|
/// Deterministic in-memory host used by tests and the proof command. It never
/// touches a platform accessibility API.
pub struct MockAccessibilityHost {
  name : String
  mut supported : Bool
  mut published_revision : Int32
  mut published_tree : AccessibilityTree?
  published_revisions : Array[Int32]
  announcements : Array[AccessibilityAnnouncement]
  focus_requests : Array[AccessibilityFocusRequest]
  action_requests : Array[AccessibilityPlatformActionRequest]
}

///|
pub fn MockAccessibilityHost::new() -> MockAccessibilityHost {
  {
    name: "mock",
    supported: true,
    published_revision: 0,
    published_tree: None,
    published_revisions: [],
    announcements: [],
    focus_requests: [],
    action_requests: [],
  }
}

///|
pub fn MockAccessibilityHost::new_unsupported() -> MockAccessibilityHost {
  { ..MockAccessibilityHost::new(), supported: false, }
}

///|
pub fn MockAccessibilityHost::set_supported(
  self : MockAccessibilityHost,
  supported : Bool,
) -> Unit {
  self.supported = supported
}

///|
pub fn MockAccessibilityHost::published_revision(
  self : MockAccessibilityHost,
) -> Int32 {
  self.published_revision
}

///|
pub fn MockAccessibilityHost::published_tree(
  self : MockAccessibilityHost,
) -> AccessibilityTree? {
  self.published_tree
}

///|
pub fn MockAccessibilityHost::published_revisions(
  self : MockAccessibilityHost,
) -> Array[Int32] {
  self.published_revisions.copy()
}

///|
pub fn MockAccessibilityHost::announcements(
  self : MockAccessibilityHost,
) -> Array[AccessibilityAnnouncement] {
  self.announcements.copy()
}

///|
pub fn MockAccessibilityHost::focus_requests(
  self : MockAccessibilityHost,
) -> Array[AccessibilityFocusRequest] {
  self.focus_requests.copy()
}

///|
pub fn MockAccessibilityHost::action_requests(
  self : MockAccessibilityHost,
) -> Array[AccessibilityPlatformActionRequest] {
  self.action_requests.copy()
}

///|
pub impl AccessibilityHost for MockAccessibilityHost with fn accessibility_host_name(
  self,
) {
  self.name
}

///|
pub impl AccessibilityHost for MockAccessibilityHost with fn accessibility_host_supported(
  self,
) {
  self.supported
}

///|
pub impl AccessibilityHost for MockAccessibilityHost with fn accessibility_host_publish(
  self,
  revision,
  tree,
) {
  if !self.supported {
    return Err(UnsupportedHost(self.name))
  }
  self.published_revision = revision
  self.published_tree = Some(tree)
  self.published_revisions.push(revision)
  Ok(())
}

///|
pub impl AccessibilityHost for MockAccessibilityHost with fn accessibility_host_announce(
  self,
  announcement,
) {
  if !self.supported {
    return Err(UnsupportedHost(self.name))
  }
  self.announcements.push(announcement)
  Ok(())
}

///|
pub impl AccessibilityHost for MockAccessibilityHost with fn accessibility_host_focus(
  self,
  revision,
  node_id,
) {
  if !self.supported {
    return Err(UnsupportedHost(self.name))
  }
  self.focus_requests.push({ revision, node_id, })
  Ok(())
}

///|
pub impl AccessibilityHost for MockAccessibilityHost with fn accessibility_host_action(
  self,
  request,
) {
  if !self.supported {
    return Err(UnsupportedHost(self.name))
  }
  self.action_requests.push(request)
  Ok(())
}
