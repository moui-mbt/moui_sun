///|
#derive(Eq, Debug)
pub(all) enum AndroidAccessibilityAvailability {
  NativeReady
  DeterministicSeam
  RuntimeUnavailable
  PortableFallback
  Disposed
}

///|
pub fn AndroidAccessibilityAvailability::label(
  self : AndroidAccessibilityAvailability,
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
pub(all) struct AndroidAccessibilityProbe {
  availability : AndroidAccessibilityAvailability
  reason : String
}

///|
#borrow(out)
extern "C" fn android_native_probe_raw(out : Bytes, out_bytes : Int32) -> Int32 = "moui_android_a11y_native_probe"

///|
extern "C" fn android_native_create_raw(engine : UInt64) -> UInt64 = "moui_android_a11y_native_create"

///|
extern "C" fn android_native_publish_raw(handle : UInt64) -> Int32 = "moui_android_a11y_native_publish"

///|
extern "C" fn android_native_attach_view_raw(
  handle : UInt64,
  view_handle : UInt64,
) -> Int32 = "moui_android_a11y_native_attach_view"

///|
#borrow(node_id, message)
extern "C" fn android_native_announce_raw(
  handle : UInt64,
  node_id : Bytes,
  node_id_len : Int32,
  has_node : Int32,
  message : Bytes,
  message_len : Int32,
  priority : Int32,
) -> Int32 = "moui_android_a11y_native_announce"

///|
#borrow(node_id)
extern "C" fn android_native_focus_raw(
  handle : UInt64,
  revision : Int32,
  node_id : Bytes,
  node_id_len : Int32,
) -> Int32 = "moui_android_a11y_native_focus"

///|
#borrow(out)
extern "C" fn android_native_reason_raw(
  handle : UInt64,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_android_a11y_native_reason"

///|
#borrow(out)
extern "C" fn android_native_observe_raw(
  handle : UInt64,
  view_handle : UInt64,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_android_a11y_native_observe"

///|
#borrow(out)
extern "C" fn android_native_cleanup_state_raw(
  handle : UInt64,
  view_handle : UInt64,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_android_a11y_native_cleanup_state"

///|
extern "C" fn android_native_dispose_raw(handle : UInt64) -> Unit = "moui_android_a11y_native_dispose"

///|
pub struct AndroidAccessibilityHost {
  mut engine : UInt64
  mut native_handle : UInt64
  mut availability : AndroidAccessibilityAvailability
  mut reason : String
  mut disposed : Bool
  mut published_revision : Int32
  mut published_tree : @a11y.AccessibilityTree?
}

///|
#derive(Eq, Debug)
pub(all) struct AndroidAccessibilityRuntimeObservation {
  code : Int32
  json : String
}

///|
#derive(Eq, Debug)
pub(all) struct AndroidAccessibilityCleanupObservation {
  code : Int32
  json : String
}

///|
fn android_probe_code_and_reason() -> (Int32, String) {
  let info = Bytes::make(512, 0)
  let code = android_native_probe_raw(info, info.length())
  (code, @engine.read_nul_buffer(info))
}

///|
pub fn AndroidAccessibilityHost::new() -> AndroidAccessibilityHost {
  let engine_handle = @engine.create_engine(@engine.android_platform_code())
  let (probe_code, probe_reason) = android_probe_code_and_reason()
  let mut availability = RuntimeUnavailable
  let mut native_handle = 0UL
  let mut reason = probe_reason
  match probe_code {
    1 =>
      if engine_handle == 0UL {
        availability = RuntimeUnavailable
        reason = "shared host engine allocation failed: \{probe_reason}"
      } else {
        native_handle = android_native_create_raw(engine_handle)
        if native_handle == 0UL {
          availability = RuntimeUnavailable
          reason = "native Android accessibility provider bridge allocation failed: \{probe_reason}"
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
pub fn AndroidAccessibilityHost::deterministic() -> AndroidAccessibilityHost {
  {
    engine: @engine.create_engine(@engine.android_platform_code()),
    native_handle: 0UL,
    availability: DeterministicSeam,
    reason: "deterministic pure-C host engine seam; no Android provider runtime observed",
    disposed: false,
    published_revision: 0,
    published_tree: None,
  }
}

///|
pub fn AndroidAccessibilityHost::availability(
  self : AndroidAccessibilityHost,
) -> AndroidAccessibilityAvailability {
  self.availability
}

///|
pub fn AndroidAccessibilityHost::probe(
  self : AndroidAccessibilityHost,
) -> AndroidAccessibilityProbe {
  { availability: self.availability, reason: self.reason, }
}

///|
pub fn AndroidAccessibilityHost::reason(
  self : AndroidAccessibilityHost,
) -> String {
  self.reason
}

///|
pub fn AndroidAccessibilityHost::native_handle(
  self : AndroidAccessibilityHost,
) -> UInt64 {
  self.native_handle
}

///|
pub fn AndroidAccessibilityHost::engine_handle(
  self : AndroidAccessibilityHost,
) -> UInt64 {
  self.engine
}

///|
pub fn AndroidAccessibilityHost::runtime_unavailable_reason(
  self : AndroidAccessibilityHost,
  action : String,
) -> String {
  let detail = if self.disposed {
    "Android accessibility provider host is disposed"
  } else if self.native_handle == 0UL {
    "Android accessibility provider bridge is not attached"
  } else if self.reason.length() > 0 {
    self.reason
  } else {
    "Android accessibility provider runtime is unavailable"
  }
  "runtime unavailable: \{action} unavailable: \{detail}"
}

///|
/// Query the native bridge's bounded engine snapshot without disposing it. A
/// code of 0 carries deterministic canonical JSON. Code 2 means the Android
/// provider runtime is unavailable and code 3 is an observation failure.
pub fn AndroidAccessibilityHost::observe_runtime(
  self : AndroidAccessibilityHost,
  view_handle : UInt64,
) -> AndroidAccessibilityRuntimeObservation {
  if self.disposed ||
    self.native_handle == 0UL ||
    self.availability != NativeReady {
    return {
      code: 2,
      json: self.runtime_unavailable_reason("Android provider observation"),
    }
  }
  let out = Bytes::make(32768, 0)
  let code = android_native_observe_raw(
    self.native_handle,
    view_handle,
    out,
    out.length(),
  )
  { code, json: @engine.read_nul_buffer(out), }
}

///|
/// Detach the view token and release the native bridge. A code of 0 reports a
/// clean bounded cleanup object, 1 reports retained native objects, and 2
/// means cleanup state could not be observed.
pub fn AndroidAccessibilityHost::cleanup_state(
  self : AndroidAccessibilityHost,
  view_handle : UInt64,
) -> AndroidAccessibilityCleanupObservation {
  if self.disposed ||
    self.native_handle == 0UL ||
    self.availability != NativeReady {
    return {
      code: 2,
      json: self.runtime_unavailable_reason("Android provider cleanup state"),
    }
  }
  let out = Bytes::make(4096, 0)
  let code = android_native_cleanup_state_raw(
    self.native_handle,
    view_handle,
    out,
    out.length(),
  )
  { code, json: @engine.read_nul_buffer(out), }
}

///|
/// Attach a bounded Android view token to the native bridge. Only NativeReady
/// can attach; deterministic seams and portable fallbacks fail closed.
pub fn AndroidAccessibilityHost::attach_view(
  self : AndroidAccessibilityHost,
  view_handle : UInt64,
) -> Result[Unit, @a11y.AccessibilityHostError] {
  if !self.is_available() {
    return Err(@a11y.UnsupportedHost(self.native_name()))
  }
  if self.availability != NativeReady || self.native_handle == 0UL {
    return Err(
      @a11y.HostRejected(
        self.native_name(),
        "no native Android accessibility provider bridge is attached",
      ),
    )
  }
  if android_native_attach_view_raw(self.native_handle, view_handle) != 0 {
    Err(@a11y.HostRejected(self.native_name(), self.native_rejection_reason()))
  } else {
    Ok(())
  }
}

///|
fn AndroidAccessibilityHost::is_available(
  self : AndroidAccessibilityHost,
) -> Bool {
  if self.disposed {
    return false
  }
  self.availability == NativeReady || self.availability == DeterministicSeam
}

///|
fn AndroidAccessibilityHost::native_name(
  _self : AndroidAccessibilityHost,
) -> String {
  "android-accessibility-node-provider"
}

///|
fn AndroidAccessibilityHost::native_rejection_reason(
  self : AndroidAccessibilityHost,
) -> String {
  if self.native_handle == 0UL {
    return "native Android accessibility provider bridge is not attached"
  }
  let out = Bytes::make(512, 0)
  let _ = android_native_reason_raw(self.native_handle, out, out.length())
  let reason = @engine.read_nul_buffer(out)
  if reason.is_empty() {
    "native Android accessibility provider bridge rejected the request"
  } else {
    reason
  }
}

///|
fn AndroidAccessibilityHost::engine_rejection_reason(
  self : AndroidAccessibilityHost,
) -> String {
  if self.engine == 0UL {
    "host engine handle is zero"
  } else {
    @engine.engine_reason(self.engine)
  }
}

///|
pub fn AndroidAccessibilityHost::dispose(
  self : AndroidAccessibilityHost,
) -> Unit {
  if self.disposed {
    return
  }
  if self.native_handle != 0UL {
    android_native_dispose_raw(self.native_handle)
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
pub fn AndroidAccessibilityHost::published_revision(
  self : AndroidAccessibilityHost,
) -> Int32 {
  self.published_revision
}

///|
pub fn AndroidAccessibilityHost::published_tree(
  self : AndroidAccessibilityHost,
) -> @a11y.AccessibilityTree? {
  self.published_tree
}

///|
pub fn AndroidAccessibilityHost::published_node_ids(
  self : AndroidAccessibilityHost,
) -> Array[String] {
  match self.published_tree {
    Some(tree) => tree.pre_order()
    None => []
  }
}

///|
pub fn AndroidAccessibilityHost::stats(
  self : AndroidAccessibilityHost,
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
pub fn AndroidAccessibilityHost::announcements(
  self : AndroidAccessibilityHost,
) -> Array[@a11y.AccessibilityAnnouncement] {
  if self.disposed || self.engine == 0UL {
    []
  } else {
    @engine.engine_announcements(self.engine)
  }
}

///|
pub fn AndroidAccessibilityHost::focus_requests(
  self : AndroidAccessibilityHost,
) -> Array[@a11y.AccessibilityFocusRequest] {
  if self.disposed || self.engine == 0UL {
    []
  } else {
    @engine.engine_focus_requests(self.engine)
  }
}

///|
pub fn AndroidAccessibilityHost::queued_actions(
  self : AndroidAccessibilityHost,
) -> Array[@a11y.AccessibilityPlatformActionRequest] {
  if self.disposed || self.engine == 0UL {
    []
  } else {
    @engine.engine_action_requests(self.engine)
  }
}

///|
pub impl @a11y.AccessibilityHost for AndroidAccessibilityHost with fn accessibility_host_name(
  self,
) {
  self.native_name()
}

///|
pub impl @a11y.AccessibilityHost for AndroidAccessibilityHost with fn accessibility_host_supported(
  self,
) {
  self.is_available()
}

///|
pub impl @a11y.AccessibilityHost for AndroidAccessibilityHost with fn accessibility_host_publish(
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
        let native_status = android_native_publish_raw(self.native_handle)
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
pub impl @a11y.AccessibilityHost for AndroidAccessibilityHost with fn accessibility_host_announce(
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
            android_native_announce_raw(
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
            android_native_announce_raw(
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
pub impl @a11y.AccessibilityHost for AndroidAccessibilityHost with fn accessibility_host_focus(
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
        let native_status = android_native_focus_raw(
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
pub impl @a11y.AccessibilityHost for AndroidAccessibilityHost with fn accessibility_host_action(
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
