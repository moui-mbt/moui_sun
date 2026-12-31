///|
#derive(Eq, Debug)
pub(all) enum AccessibilityBuildError {
  TooManyNodes(Int32, Int32)
  EmptyNodeId
  DuplicateNodeId(String)
  MissingRoot(String)
  RootHasParent(String)
  MultipleRoots(Int32)
  MissingParent(String, String)
  SelfParent(String)
  Cycle(String)
  DepthExceeded(String, Int32, Int32)
  TooManyChildren(String, Int32, Int32)
  InvalidBounds(String)
  LabelTooLong(String, Int32, Int32)
  ValueTooLong(String, Int32, Int32)
  DescriptionTooLong(String, Int32, Int32)
  MultipleFocusedNodes(Int32)
  UnreachableNode(String)
}

///|
pub fn AccessibilityBuildError::message(
  self : AccessibilityBuildError,
) -> String {
  match self {
    TooManyNodes(actual, limit) =>
      "accessibility tree has \{actual} nodes; limit is \{limit}"
    EmptyNodeId => "accessibility node id must not be empty"
    DuplicateNodeId(id) => "duplicate accessibility node id: \{id}"
    MissingRoot(id) => "accessibility root node does not exist: \{id}"
    RootHasParent(id) => "accessibility root node has a parent: \{id}"
    MultipleRoots(count) =>
      "accessibility tree has \{count} parentless nodes; expected one root"
    MissingParent(id, parent) =>
      "accessibility node \{id} references missing parent \{parent}"
    SelfParent(id) => "accessibility node \{id} is its own parent"
    Cycle(id) => "accessibility tree contains a cycle at node \{id}"
    DepthExceeded(id, depth, limit) =>
      "accessibility node \{id} depth \{depth} exceeds limit \{limit}"
    TooManyChildren(id, count, limit) =>
      "accessibility node \{id} has \{count} children; limit is \{limit}"
    InvalidBounds(id) =>
      "accessibility node \{id} has non-finite or non-positive bounds"
    LabelTooLong(id, length, limit) =>
      "accessibility node \{id} label length \{length} exceeds limit \{limit}"
    ValueTooLong(id, length, limit) =>
      "accessibility node \{id} value length \{length} exceeds limit \{limit}"
    DescriptionTooLong(id, length, limit) =>
      "accessibility node \{id} description length \{length} exceeds limit \{limit}"
    MultipleFocusedNodes(count) =>
      "accessibility tree has \{count} focused nodes; expected at most one"
    UnreachableNode(id) =>
      "accessibility node \{id} is not reachable from the root"
  }
}

///|
#derive(Eq, Debug)
pub(all) enum AccessibilityActionError {
  InvalidNode(String)
  DisabledNode(String)
  UnsupportedAction(String, AccessibilityAction)
  MissingActionValue(String, AccessibilityAction)
  NotCheckable(String)
}

///|
pub fn AccessibilityActionError::message(
  self : AccessibilityActionError,
) -> String {
  match self {
    InvalidNode(id) => "accessibility node does not exist: \{id}"
    DisabledNode(id) => "accessibility node is disabled: \{id}"
    UnsupportedAction(id, action) =>
      "accessibility node \{id} does not support \{action.label()}"
    MissingActionValue(id, action) =>
      "accessibility action \{action.label()} on \{id} requires a value"
    NotCheckable(id) =>
      "accessibility node \{id} has no checked state to toggle"
  }
}

///|
#derive(Eq, Debug)
pub(all) enum AccessibilityAnnouncementError {
  InvalidNode(String)
  SilentLiveRegion(String)
  EmptyMessage(String)
}

///|
pub fn AccessibilityAnnouncementError::message(
  self : AccessibilityAnnouncementError,
) -> String {
  match self {
    InvalidNode(id) => "accessibility node does not exist: \{id}"
    SilentLiveRegion(id) =>
      "accessibility node \{id} does not have a live-region policy"
    EmptyMessage(id) => "accessibility announcement for \{id} must not be empty"
  }
}

///|
#derive(Eq, Debug)
pub(all) enum AccessibilityHostError {
  UnsupportedHost(String)
  StaleRevision(Int32, Int32)
  InvalidNode(String)
  DisabledNode(String)
  UnsupportedAction(String, AccessibilityAction)
  MissingActionValue(String, AccessibilityAction)
  NotCheckable(String)
  SilentLiveRegion(String)
  EmptyMessage(String)
  HostRejected(String, String)
}

///|
pub fn AccessibilityHostError::message(self : AccessibilityHostError) -> String {
  match self {
    UnsupportedHost(host) => "accessibility host is not available: \{host}"
    StaleRevision(current, requested) =>
      "stale accessibility revision: current \{current}, requested \{requested}"
    InvalidNode(id) => "accessibility node does not exist: \{id}"
    DisabledNode(id) => "accessibility node is disabled: \{id}"
    UnsupportedAction(id, action) =>
      "accessibility node \{id} does not support \{action.label()}"
    MissingActionValue(id, action) =>
      "accessibility action \{action.label()} on \{id} requires a value"
    NotCheckable(id) =>
      "accessibility node \{id} has no checked state to toggle"
    SilentLiveRegion(id) =>
      "accessibility node \{id} does not have a live-region policy"
    EmptyMessage(id) => "accessibility announcement for \{id} must not be empty"
    HostRejected(host, reason) =>
      "accessibility host \{host} rejected the request: \{reason}"
  }
}
