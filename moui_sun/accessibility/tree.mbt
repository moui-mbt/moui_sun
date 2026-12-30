///|
/// Bounded, immutable semantic tree. Nodes are stored in pre-order so every
/// traversal is deterministic.
#derive(Debug)
pub struct AccessibilityTree {
  root_id : String
  nodes : Array[AccessibilityNode]
  focus_id : String?
  limits : AccessibilityLimits
}

///|
fn accessibility_has_action(
  actions : Array[AccessibilityAction],
  action : AccessibilityAction,
) -> Bool {
  for candidate in actions {
    if candidate == action {
      return true
    }
  }
  false
}

///|
fn accessibility_valid_bounds(bounds : @geometry.Rect) -> Bool {
  let width = bounds.size.width
  let height = bounds.size.height
  bounds.origin.x.is_finite() &&
  bounds.origin.y.is_finite() &&
  width.is_finite() &&
  height.is_finite() &&
  width > 0.0 &&
  height > 0.0
}

///|
fn accessibility_bounds_contains(
  bounds : @geometry.Rect,
  point : @geometry.Point,
) -> Bool {
  point.x >= bounds.origin.x &&
  point.x < bounds.origin.x + bounds.size.width &&
  point.y >= bounds.origin.y &&
  point.y < bounds.origin.y + bounds.size.height
}

///|
fn accessibility_parent_chain_cycles(
  index : Int32,
  parents : FixedArray[Int32?],
) -> Bool {
  let seen : FixedArray[Bool] = FixedArray::make(parents.length(), false)
  let mut current = Some(index)
  while true {
    match current {
      Some(node) => {
        if seen[node] {
          return true
        }
        seen[node] = true
        current = parents[node]
      }
      None => return false
    }
  }
  false
}

///|
fn accessibility_depth(index : Int32, parents : FixedArray[Int32?]) -> Int32 {
  let mut depth = 0
  let mut current = parents[index]
  while true {
    match current {
      Some(parent) => {
        depth = depth + 1
        current = parents[parent]
      }
      None => return depth
    }
  }
  depth
}

///|
fn accessibility_pre_order_indices(
  root : Int32,
  children : Array[Array[Int32]],
) -> Array[Int32] {
  let order : Array[Int32] = []
  let stack : Array[Int32] = [root]
  while stack.length() > 0 {
    let index = stack.unsafe_pop()
    order.push(index)
    let node_children = children[index]
    let mut child_index = node_children.length() - 1
    while child_index >= 0 {
      stack.push(node_children[child_index])
      child_index = child_index - 1
    }
  }
  order
}

///|
fn accessibility_string_arrays_equal(
  left : Array[String],
  right : Array[String],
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
pub fn AccessibilityTree::build(
  root_id : String,
  specs : Array[AccessibilityNodeSpec],
  limits : AccessibilityLimits,
) -> Result[AccessibilityTree, AccessibilityBuildError] {
  let count = specs.length()
  if count > limits.max_nodes {
    return Err(TooManyNodes(count, limits.max_nodes))
  }
  let index_by_id : Map[String, Int32] = Map([])
  let parent_indices : FixedArray[Int32?] = FixedArray::make(count, None)
  let mut focused_count = 0
  let mut focus_id : String? = None
  for index in 0..<count {
    let spec = specs[index]
    if spec.id.is_empty() {
      return Err(EmptyNodeId)
    }
    if index_by_id.contains(spec.id) {
      return Err(DuplicateNodeId(spec.id))
    }
    index_by_id.set(spec.id, index)
    let label_length = spec.label.char_length()
    if label_length > limits.max_label_length {
      return Err(LabelTooLong(spec.id, label_length, limits.max_label_length))
    }
    let value_length = spec.value.char_length()
    if value_length > limits.max_value_length {
      return Err(ValueTooLong(spec.id, value_length, limits.max_value_length))
    }
    let description_length = spec.description.char_length()
    if description_length > limits.max_description_length {
      return Err(
        DescriptionTooLong(
          spec.id,
          description_length,
          limits.max_description_length,
        ),
      )
    }
    if !accessibility_valid_bounds(spec.bounds) {
      return Err(InvalidBounds(spec.id))
    }
    if spec.state.focused {
      focused_count = focused_count + 1
      focus_id = Some(spec.id)
    }
  }
  if focused_count > 1 {
    return Err(MultipleFocusedNodes(focused_count))
  }
  let root_index = match index_by_id.get(root_id) {
    Some(index) => index
    None => return Err(MissingRoot(root_id))
  }
  for index in 0..<count {
    let spec = specs[index]
    match spec.parent_id {
      Some(parent_id) => {
        if parent_id == spec.id {
          return Err(SelfParent(spec.id))
        }
        match index_by_id.get(parent_id) {
          Some(parent_index) => parent_indices[index] = Some(parent_index)
          None => return Err(MissingParent(spec.id, parent_id))
        }
      }
      None => ()
    }
  }
  for index in 0..<count {
    if accessibility_parent_chain_cycles(index, parent_indices) {
      return Err(Cycle(specs[index].id))
    }
  }
  match parent_indices[root_index] {
    Some(_) => return Err(RootHasParent(root_id))
    None => ()
  }
  let mut root_count = 0
  for index in 0..<count {
    match parent_indices[index] {
      Some(_) => ()
      None => root_count = root_count + 1
    }
  }
  if root_count > 1 {
    return Err(MultipleRoots(root_count))
  }
  let children : Array[Array[Int32]] = []
  for _ in 0..<count {
    children.push([])
  }
  for index in 0..<count {
    match parent_indices[index] {
      Some(parent_index) => {
        children[parent_index].push(index)
        let child_count = children[parent_index].length()
        if child_count > limits.max_children {
          return Err(
            TooManyChildren(
              specs[parent_index].id,
              child_count,
              limits.max_children,
            ),
          )
        }
      }
      None => ()
    }
    let depth = accessibility_depth(index, parent_indices)
    if depth > limits.max_depth {
      return Err(DepthExceeded(specs[index].id, depth, limits.max_depth))
    }
  }
  let order = accessibility_pre_order_indices(root_index, children)
  if order.length() != count {
    for index in 0..<count {
      let mut found = false
      for visited in order {
        if visited == index {
          found = true
          break
        }
      }
      if !found {
        return Err(UnreachableNode(specs[index].id))
      }
    }
  }
  let nodes : Array[AccessibilityNode] = []
  for index in order {
    let spec = specs[index]
    let child_ids : Array[String] = []
    for child_index in children[index] {
      child_ids.push(specs[child_index].id)
    }
    nodes.push({
      id: spec.id,
      role: spec.role,
      label: spec.label,
      description: spec.description,
      value: spec.value,
      bounds: spec.bounds,
      parent_id: spec.parent_id,
      children: child_ids,
      state: spec.state,
      actions: spec.actions.copy(),
    })
  }
  Ok({ root_id, nodes, focus_id, limits, })
}

///|
pub fn AccessibilityTree::root_id(self : AccessibilityTree) -> String {
  self.root_id
}

///|
pub fn AccessibilityTree::focus_id(self : AccessibilityTree) -> String? {
  self.focus_id
}

///|
pub fn AccessibilityTree::limits(
  self : AccessibilityTree,
) -> AccessibilityLimits {
  self.limits
}

///|
pub fn AccessibilityTree::node_count(self : AccessibilityTree) -> Int32 {
  self.nodes.length()
}

///|
pub fn AccessibilityTree::nodes(
  self : AccessibilityTree,
) -> Array[AccessibilityNode] {
  self.nodes.copy()
}

///|
pub fn AccessibilityTree::node(
  self : AccessibilityTree,
  id : String,
) -> AccessibilityNode? {
  for node in self.nodes {
    if node.id == id {
      return Some(node)
    }
  }
  None
}

///|
pub fn AccessibilityTree::contains(
  self : AccessibilityTree,
  id : String,
) -> Bool {
  for node in self.nodes {
    if node.id == id {
      return true
    }
  }
  false
}

///|
pub fn AccessibilityTree::pre_order(self : AccessibilityTree) -> Array[String] {
  let ids : Array[String] = []
  for node in self.nodes {
    ids.push(node.id)
  }
  ids
}

///|
fn accessibility_node_depth(
  tree : AccessibilityTree,
  node : AccessibilityNode,
) -> Int32 {
  let mut depth = 0
  let mut parent_id = node.parent_id
  while true {
    match parent_id {
      Some(id) =>
        match tree.node(id) {
          Some(parent) => {
            depth = depth + 1
            parent_id = parent.parent_id
          }
          None => return depth
        }
      None => return depth
    }
  }
  depth
}

///|
pub fn AccessibilityTree::focus_order(
  self : AccessibilityTree,
) -> Array[String] {
  let ids : Array[String] = []
  for node in self.nodes {
    if node.state.enabled &&
      node.state.visible &&
      accessibility_has_action(node.actions, AccessibilityAction::Focus) {
      ids.push(node.id)
    }
  }
  ids
}

///|
pub fn AccessibilityTree::focus_next(
  self : AccessibilityTree,
  current : String?,
) -> String? {
  let order = self.focus_order()
  let count = order.length()
  if count == 0 {
    return None
  }
  match current {
    Some(id) =>
      for index in 0..<count {
        if order[index] == id {
          return Some(order[(index + 1) % count])
        }
      }
    None => ()
  }
  Some(order[0])
}

///|
pub fn AccessibilityTree::focus_previous(
  self : AccessibilityTree,
  current : String?,
) -> String? {
  let order = self.focus_order()
  let count = order.length()
  if count == 0 {
    return None
  }
  match current {
    Some(id) =>
      for index in 0..<count {
        if order[index] == id {
          return Some(order[(index + count - 1) % count])
        }
      }
    None => ()
  }
  Some(order[count - 1])
}

///|
/// Return the deepest visible node containing `point`. Ties at the same depth
/// resolve to the later node in pre-order, matching paint order.
pub fn AccessibilityTree::hit_test(
  self : AccessibilityTree,
  point : @geometry.Point,
) -> String? {
  let mut best_id : String? = None
  let mut best_depth = -1
  let mut best_index = -1
  for index in 0..<self.nodes.length() {
    let node = self.nodes[index]
    if node.state.visible && accessibility_bounds_contains(node.bounds, point) {
      let depth = accessibility_node_depth(self, node)
      if depth > best_depth || (depth == best_depth && index > best_index) {
        best_id = Some(node.id)
        best_depth = depth
        best_index = index
      }
    }
  }
  best_id
}

///|
pub fn AccessibilityTree::dispatch_action(
  self : AccessibilityTree,
  node_id : String,
  action : AccessibilityAction,
  value? : String,
) -> Result[AccessibilityActionOutcome, AccessibilityActionError] {
  self.dispatch_action_with_value(node_id, action, value)
}

///|
pub fn AccessibilityTree::dispatch_action_with_value(
  self : AccessibilityTree,
  node_id : String,
  action : AccessibilityAction,
  value : String?,
) -> Result[AccessibilityActionOutcome, AccessibilityActionError] {
  let node = match self.node(node_id) {
    Some(node) => node
    None => return Err(InvalidNode(node_id))
  }
  if !node.state.enabled {
    return Err(DisabledNode(node_id))
  }
  if !accessibility_has_action(node.actions, action) {
    return Err(UnsupportedAction(node_id, action))
  }
  match action {
    Press => Ok(Pressed(node_id))
    Focus => Ok(Focused(node_id))
    Toggle =>
      match node.state.checked {
        Some(checked) => Ok(Toggled(node_id, !checked))
        None => Err(NotCheckable(node_id))
      }
    SetValue =>
      match value {
        Some(text) => Ok(ValueSet(node_id, text))
        None => Err(MissingActionValue(node_id, action))
      }
    Increment => Ok(Incremented(node_id))
    Decrement => Ok(Decremented(node_id))
    Scroll => Ok(Scrolled(node_id))
    ShowMenu => Ok(MenuShown(node_id))
    Dismiss => Ok(Dismissed(node_id))
  }
}

///|
pub fn AccessibilityTree::live_region_announcement(
  self : AccessibilityTree,
  node_id : String,
  message : String,
) -> Result[AccessibilityAnnouncement, AccessibilityAnnouncementError] {
  let node = match self.node(node_id) {
    Some(node) => node
    None => return Err(InvalidNode(node_id))
  }
  if message.is_empty() {
    return Err(EmptyMessage(node_id))
  }
  match node.state.live_region {
    Off => Err(SilentLiveRegion(node_id))
    Polite =>
      Ok({
        node_id: Some(node_id),
        message,
        priority: AnnouncementPriority::Polite,
      })
    Assertive =>
      Ok({
        node_id: Some(node_id),
        message,
        priority: AnnouncementPriority::Assertive,
      })
  }
}
