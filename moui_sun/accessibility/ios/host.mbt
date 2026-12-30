///|
#derive(Eq, Debug)
pub(all) enum IosAccessibilityAvailability {
  NativeReady
  DeterministicSeam
  RuntimeUnavailable
  PortableFallback
  Disposed
}

///|
pub fn IosAccessibilityAvailability::label(
  self : IosAccessibilityAvailability,
) -> String {
  match self {
    NativeReady => "native-ready"
    DeterministicSeam => "deterministic-seam"
    RuntimeUnavailable => "runtime-unavailable"
    PortableFallback => "portable-fallback"
    Disposed => "disposed"
  }
}

///|
#derive(Eq, Debug)
pub(all) struct IosAccessibilityProbe {
  availability : IosAccessibilityAvailability
  reason : String
}

///|
#borrow(out)
extern "C" fn ios_native_probe_raw(out : Bytes, out_bytes : Int32) -> Int32 = "moui_ios_a11y_native_probe"

///|
extern "C" fn ios_native_create_raw(engine : UInt64) -> UInt64 = "moui_ios_a11y_native_create"

///|
extern "C" fn ios_native_publish_raw(handle : UInt64) -> Int32 = "moui_ios_a11y_native_publish"

///|
extern "C" fn ios_native_attach_container_raw(
  handle : UInt64,
  view_handle : UInt64,
) -> Int32 = "moui_ios_a11y_native_attach_container"

///|
#borrow(node_id, message)
extern "C" fn ios_native_announce_raw(
  handle : UInt64,
  node_id : Bytes,
  node_id_len : Int32,
  has_node : Int32,
  message : Bytes,
  message_len : Int32,
  priority : Int32,
) -> Int32 = "moui_ios_a11y_native_announce"

///|
#borrow(node_id)
extern "C" fn ios_native_focus_raw(
  handle : UInt64,
  revision : Int32,
  node_id : Bytes,
  node_id_len : Int32,
) -> Int32 = "moui_ios_a11y_native_focus"

///|
#borrow(out)
extern "C" fn ios_native_reason_raw(
  handle : UInt64,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_ios_a11y_native_reason"

///|
#borrow(out)
extern "C" fn ios_native_observe_raw(
  handle : UInt64,
  view_handle : UInt64,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_ios_a11y_native_observe"

///|
#borrow(out)
extern "C" fn ios_native_cleanup_state_raw(
  handle : UInt64,
  view_handle : UInt64,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_ios_a11y_native_cleanup_state"

///|
extern "C" fn ios_native_dispose_raw(handle : UInt64) -> Unit = "moui_ios_a11y_native_dispose"

///|
pub struct IosAccessibilityHost {
  mut engine : UInt64
  mut native_handle : UInt64
  mut availability : IosAccessibilityAvailability
  mut reason : String
  mut disposed : Bool
  mut published_revision : Int32
  mut published_tree : @a11y.AccessibilityTree?
}

///|
#derive(Eq, Debug)
pub(all) struct IosAccessibilityRuntimeObservation {
  code : Int32
  json : String
}

///|
#derive(Eq, Debug)
pub(all) struct IosAccessibilityCleanupObservation {
  code : Int32
  json : String
}

///|
fn ios_probe_code_and_reason() -> (Int32, String) {
  let info = Bytes::make(512, 0)
  let code = ios_native_probe_raw(info, info.length())
  (code, @engine.read_nul_buffer(info))
}

///|
pub fn IosAccessibilityHost::new() -> IosAccessibilityHost {
  let engine_handle = @engine.create_engine(@engine.ios_platform_code())
  let (probe_code, probe_reason) = ios_probe_code_and_reason()
  let mut availability = RuntimeUnavailable
  let mut native_handle = 0UL
  let mut reason = probe_reason
  match probe_code {
    1 =>
      if engine_handle == 0UL {
        availability = RuntimeUnavailable
        reason = "shared host engine allocation failed: \{probe_reason}"
      } else {
        native_handle = ios_native_create_raw(engine_handle)
        if native_handle == 0UL {
          availability = RuntimeUnavailable
          reason = "native UIKit accessibility bridge allocation failed: \{probe_reason}"
        } else {
          availability = NativeReady
        }
      }
    2 => availability = RuntimeUnavailable
    0 => availability = PortableFallback
    _ => {
      availability = RuntimeUnavailable
      reason = "unknown native probe status \{probe_code}: \{probe_reason}"
    }
  }
  {
    engine: engine_handle,
    native_handle,
    availability,
    reason,
    disposed: false,
    published_revision: 0,
    published_tree: None,
  }
}

///|
pub fn IosAccessibilityHost::deterministic() -> IosAccessibilityHost {
  {
    engine: @engine.create_engine(@engine.ios_platform_code()),
    native_handle: 0UL,
    availability: DeterministicSeam,
    reason: "deterministic pure-C host engine seam; no UIKit runtime observed",
    disposed: false,
    published_revision: 0,
    published_tree: None,
  }
}

///|
pub fn IosAccessibilityHost::availability(
  self : IosAccessibilityHost,
) -> IosAccessibilityAvailability {
  self.availability
}

///|
pub fn IosAccessibilityHost::probe(
  self : IosAccessibilityHost,
) -> IosAccessibilityProbe {
  { availability: self.availability, reason: self.reason, }
}

///|
pub fn IosAccessibilityHost::reason(self : IosAccessibilityHost) -> String {
  self.reason
}

///|
pub fn IosAccessibilityHost::native_handle(
  self : IosAccessibilityHost,
) -> UInt64 {
  self.native_handle
}

///|
pub fn IosAccessibilityHost::engine_handle(
  self : IosAccessibilityHost,
) -> UInt64 {
  self.engine
}

///|
pub fn IosAccessibilityHost::runtime_unavailable_reason(
  self : IosAccessibilityHost,
  action : String,
) -> String {
  let detail = if self.disposed {
    "iOS UIKit accessibility host is disposed"
  } else if self.native_handle == 0UL {
    "iOS UIKit accessibility native bridge is not attached"
  } else if self.reason.length() > 0 {
    self.reason
  } else {
    "iOS UIKit accessibility runtime is unavailable"
  }
  "runtime unavailable: \{action} unavailable: \{detail}"
}

///|
/// Query the real UIKit objects retained by the attached container without
/// disposing the bridge. A code of 0/1 carries a deterministic canonical JSON
/// report; code 2 means the UIKit runtime is genuinely unavailable and code 3
/// is an internal observation/serialization failure.
pub fn IosAccessibilityHost::observe_runtime(
  self : IosAccessibilityHost,
  view_handle : UInt64,
) -> IosAccessibilityRuntimeObservation {
  if self.disposed ||
    self.native_handle == 0UL ||
    self.availability != NativeReady {
    return {
      code: 2,
      json: self.runtime_unavailable_reason("UIKit observation"),
    }
  }
  let out = Bytes::make(16384, 0)
  let code = ios_native_observe_raw(
    self.native_handle,
    view_handle,
    out,
    out.length(),
  )
  { code, json: @engine.read_nul_buffer(out), }
}

///|
/// Detach the container, remove the registry entry, and measure retained
/// bridge/element objects. This releases the native bridge object; call
/// `dispose` afterward to release the shared engine. A code of 0 reports a
/// clean bounded cleanup JSON object, 1 reports retained objects, and 2 means
/// cleanup state could not be observed.
pub fn IosAccessibilityHost::cleanup_state(
  self : IosAccessibilityHost,
  view_handle : UInt64,
) -> IosAccessibilityCleanupObservation {
  if self.disposed ||
    self.native_handle == 0UL ||
    self.availability != NativeReady {
    return {
      code: 2,
      json: self.runtime_unavailable_reason("UIKit cleanup state"),
    }
  }
  let out = Bytes::make(4096, 0)
  let code = ios_native_cleanup_state_raw(
    self.native_handle,
    view_handle,
    out,
    out.length(),
  )
  { code, json: @engine.read_nul_buffer(out), }
}

///|
/// Attach a UIView container so published UIAccessibilityElement objects are
/// exposed as its accessibilityChildren. Only a NativeReady host with a
/// live native bridge can attach; deterministic seams and portable fallbacks
/// reject typed rather than fabricating a UIKit attachment.
pub fn IosAccessibilityHost::attach_container(
  self : IosAccessibilityHost,
  view_handle : UInt64,
) -> Result[Unit, @a11y.AccessibilityHostError] {
  if !self.is_available() {
    return Err(@a11y.UnsupportedHost(self.native_name()))
  }
  if self.availability != NativeReady || self.native_handle == 0UL {
    return Err(
      @a11y.HostRejected(
        self.native_name(),
        "no native UIKit accessibility bridge is attached",
      ),
    )
  }
  if ios_native_attach_container_raw(self.native_handle, view_handle) != 0 {
    Err(@a11y.HostRejected(self.native_name(), self.native_rejection_reason()))
  } else {
    Ok(())
  }
}

///|
fn IosAccessibilityHost::is_available(self : IosAccessibilityHost) -> Bool {
  if self.disposed {
    return false
  }
  self.availability == NativeReady || self.availability == DeterministicSeam
}

///|
fn IosAccessibilityHost::native_name(_self : IosAccessibilityHost) -> String {
  "ios-uikit"
}

///|
fn IosAccessibilityHost::native_rejection_reason(
  self : IosAccessibilityHost,
) -> String {
  if self.native_handle == 0UL {
    return "native UIKit accessibility bridge is not attached"
  }
  let out = Bytes::make(512, 0)
  let _ = ios_native_reason_raw(self.native_handle, out, out.length())
  let reason = @engine.read_nul_buffer(out)
  if reason.is_empty() {
    "native UIKit accessibility bridge rejected the request"
  } else {
    reason
  }
}

///|
fn IosAccessibilityHost::engine_rejection_reason(
  self : IosAccessibilityHost,
) -> String {
  if self.engine == 0UL {
    "host engine handle is zero"
  } else {
    @engine.engine_reason(self.engine)
  }
}

///|
pub fn IosAccessibilityHost::dispose(self : IosAccessibilityHost) -> Unit {
  if self.disposed {
    return
  }
  if self.native_handle != 0UL {
    ios_native_dispose_raw(self.native_handle)
    self.native_handle = 0UL
  }
  if self.engine != 0UL {
    @engine.dispose_engine(self.engine)
    self.engine = 0UL
  }
  self.published_tree = None
  self.published_revision = 0
  self.disposed = true
  self.availability = Disposed
  self.reason = "disposed"
}

///|
pub fn IosAccessibilityHost::published_revision(
  self : IosAccessibilityHost,
) -> Int32 {
  self.published_revision
}

///|
pub fn IosAccessibilityHost::published_tree(
  self : IosAccessibilityHost,
) -> @a11y.AccessibilityTree? {
  self.published_tree
}

///|
pub fn IosAccessibilityHost::published_node_ids(
  self : IosAccessibilityHost,
) -> Array[String] {
  match self.published_tree {
    Some(tree) => tree.pre_order()
    None => []
  }
}

///|
pub fn IosAccessibilityHost::stats(
  self : IosAccessibilityHost,
) -> @engine.AccessibilityEngineStats {
  if self.disposed || self.engine == 0UL {
    {
      live_revision: 0,
      publish_count: 0,
      live_node_count: 0,
      last_created: 0,
      last_retained: 0,
      last_pruned: 0,
      last_focus_count: 0,
    }
  } else {
    @engine.engine_stats(self.engine)
  }
}

///|
pub fn IosAccessibilityHost::announcements(
  self : IosAccessibilityHost,
) -> Array[@a11y.AccessibilityAnnouncement] {
  if self.disposed || self.engine == 0UL {
    []
  } else {
    @engine.engine_announcements(self.engine)
  }
}

///|
pub fn IosAccessibilityHost::focus_requests(
  self : IosAccessibilityHost,
) -> Array[@a11y.AccessibilityFocusRequest] {
  if self.disposed || self.engine == 0UL {
    []
  } else {
    @engine.engine_focus_requests(self.engine)
  }
}

///|
pub fn IosAccessibilityHost::queued_actions(
  self : IosAccessibilityHost,
) -> Array[@a11y.AccessibilityPlatformActionRequest] {
  if self.disposed || self.engine == 0UL {
    []
  } else {
    @engine.engine_action_requests(self.engine)
  }
}

///|
pub impl @a11y.AccessibilityHost for IosAccessibilityHost with fn accessibility_host_name(
  self,
) {
  self.native_name()
}

///|
pub impl @a11y.AccessibilityHost for IosAccessibilityHost with fn accessibility_host_supported(
  self,
) {
  self.is_available()
}

///|
pub impl @a11y.AccessibilityHost for IosAccessibilityHost with fn accessibility_host_publish(
  self,
  revision,
  tree,
) {
  if !self.is_available() {
    return Err(@a11y.UnsupportedHost(self.native_name()))
  }
  if self.engine == 0UL {
    return Err(
      @a11y.HostRejected(
        self.native_name(),
        "shared host engine is unavailable",
      ),
    )
  }
  let status = @engine.engine_publish_tree(self.engine, revision, tree)
  match status {
    0 => {
      if self.availability == NativeReady {
        let native_status = ios_native_publish_raw(self.native_handle)
        if native_status != 0 {
          @engine.engine_publish_rollback(self.engine)
          return Err(
            @a11y.HostRejected(
              self.native_name(),
              self.native_rejection_reason(),
            ),
          )
        }
      }
      self.published_revision = revision
      self.published_tree = Some(tree)
      Ok(())
    }
    2 => Err(@a11y.StaleRevision(self.published_revision, revision))
    _ =>
      Err(
        @a11y.HostRejected(self.native_name(), self.engine_rejection_reason()),
      )
  }
}

///|
pub impl @a11y.AccessibilityHost for IosAccessibilityHost with fn accessibility_host_announce(
  self,
  announcement,
) {
  if !self.is_available() {
    return Err(@a11y.UnsupportedHost(self.native_name()))
  }
  if self.engine == 0UL {
    return Err(
      @a11y.HostRejected(
        self.native_name(),
        "shared host engine is unavailable",
      ),
    )
  }
  let status = @engine.engine_announce(
    self.engine,
    announcement.node_id,
    announcement.message,
    announcement.priority,
  )
  match status {
    0 => {
      if self.availability == NativeReady {
        let message_bytes = @utf8.encode(announcement.message)
        let native_status = match announcement.node_id {
          Some(node_id) => {
            let id_bytes = @utf8.encode(node_id)
            ios_native_announce_raw(
              self.native_handle,
              id_bytes,
              id_bytes.length(),
              1,
              message_bytes,
              message_bytes.length(),
              @engine.priority_code(announcement.priority),
            )
          }
          None =>
            ios_native_announce_raw(
              self.native_handle,
              b"",
              0,
              0,
              message_bytes,
              message_bytes.length(),
              @engine.priority_code(announcement.priority),
            )
        }
        if native_status != 0 {
          @engine.engine_discard_last_announcement(self.engine)
          return Err(
            @a11y.HostRejected(
              self.native_name(),
              self.native_rejection_reason(),
            ),
          )
        }
      }
      Ok(())
    }
    9 =>
      Err(
        @a11y.EmptyMessage(
          match announcement.node_id {
            Some(node_id) => node_id
            None => "announcement"
          },
        ),
      )
    8 =>
      Err(
        @a11y.SilentLiveRegion(
          match announcement.node_id {
            Some(node_id) => node_id
            None => "announcement"
          },
        ),
      )
    3 =>
      Err(
        @a11y.InvalidNode(
          match announcement.node_id {
            Some(node_id) => node_id
            None => ""
          },
        ),
      )
    _ =>
      Err(
        @a11y.HostRejected(self.native_name(), self.engine_rejection_reason()),
      )
  }
}

///|
pub impl @a11y.AccessibilityHost for IosAccessibilityHost with fn accessibility_host_focus(
  self,
  revision,
  node_id,
) {
  if !self.is_available() {
    return Err(@a11y.UnsupportedHost(self.native_name()))
  }
  if self.engine == 0UL {
    return Err(
      @a11y.HostRejected(
        self.native_name(),
        "shared host engine is unavailable",
      ),
    )
  }
  let status = @engine.engine_focus(self.engine, revision, node_id)
  match status {
    0 => {
      if self.availability == NativeReady {
        let id_bytes = @utf8.encode(node_id)
        let native_status = ios_native_focus_raw(
          self.native_handle,
          revision,
          id_bytes,
          id_bytes.length(),
        )
        if native_status != 0 {
          @engine.engine_discard_last_focus_request(self.engine)
          return Err(
            @a11y.HostRejected(
              self.native_name(),
              self.native_rejection_reason(),
            ),
          )
        }
      }
      Ok(())
    }
    2 => Err(@a11y.StaleRevision(self.published_revision, revision))
    3 => Err(@a11y.InvalidNode(node_id))
    4 => Err(@a11y.DisabledNode(node_id))
    5 => Err(@a11y.UnsupportedAction(node_id, @a11y.Focus))
    _ =>
      Err(
        @a11y.HostRejected(self.native_name(), self.engine_rejection_reason()),
      )
  }
}

///|
pub impl @a11y.AccessibilityHost for IosAccessibilityHost with fn accessibility_host_action(
  self,
  request,
) {
  if !self.is_available() {
    return Err(@a11y.UnsupportedHost(self.native_name()))
  }
  if self.engine == 0UL {
    return Err(
      @a11y.HostRejected(
        self.native_name(),
        "shared host engine is unavailable",
      ),
    )
  }
  let status = @engine.engine_enqueue_action(
    self.engine,
    request.revision,
    request.node_id,
    request.action,
    request.value,
  )
  match status {
    0 => Ok(())
    2 => Err(@a11y.StaleRevision(self.published_revision, request.revision))
    3 => Err(@a11y.InvalidNode(request.node_id))
    4 => Err(@a11y.DisabledNode(request.node_id))
    5 => Err(@a11y.UnsupportedAction(request.node_id, request.action))
    6 => Err(@a11y.MissingActionValue(request.node_id, request.action))
    7 => Err(@a11y.NotCheckable(request.node_id))
    _ =>
      Err(
        @a11y.HostRejected(self.native_name(), self.engine_rejection_reason()),
      )
  }
}
