///|
#derive(Eq, Debug)
pub(all) enum WindowsAccessibilityAvailability {
  NativeReady
  DeterministicSeam
  RuntimeUnavailable
  PortableFallback
  Disposed
}

///|
pub fn WindowsAccessibilityAvailability::label(
  self : WindowsAccessibilityAvailability,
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
pub(all) struct WindowsAccessibilityProbe {
  availability : WindowsAccessibilityAvailability
  reason : String
}

///|
#borrow(out)
extern "C" fn windows_native_probe_raw(out : Bytes, out_bytes : Int32) -> Int32 = "moui_windows_a11y_native_probe"

///|
extern "C" fn windows_native_create_raw(engine : UInt64) -> UInt64 = "moui_windows_a11y_native_create"

///|
extern "C" fn windows_native_publish_raw(handle : UInt64) -> Int32 = "moui_windows_a11y_native_publish"

///|
#borrow(node_id, message)
extern "C" fn windows_native_announce_raw(
  handle : UInt64,
  node_id : Bytes,
  node_id_len : Int32,
  has_node : Int32,
  message : Bytes,
  message_len : Int32,
  priority : Int32,
) -> Int32 = "moui_windows_a11y_native_announce"

///|
#borrow(node_id)
extern "C" fn windows_native_focus_raw(
  handle : UInt64,
  revision : Int32,
  node_id : Bytes,
  node_id_len : Int32,
) -> Int32 = "moui_windows_a11y_native_focus"

///|
#borrow(out)
extern "C" fn windows_native_reason_raw(
  handle : UInt64,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_windows_a11y_native_reason"

///|
extern "C" fn windows_native_dispose_raw(handle : UInt64) -> Unit = "moui_windows_a11y_native_dispose"

///|
pub struct WindowsAccessibilityHost {
  mut engine : UInt64
  mut native_handle : UInt64
  mut availability : WindowsAccessibilityAvailability
  mut reason : String
  mut disposed : Bool
  mut published_revision : Int32
  mut published_tree : @a11y.AccessibilityTree?
}

///|
fn windows_probe_code_and_reason() -> (Int32, String) {
  let info = Bytes::make(512, 0)
  let code = windows_native_probe_raw(info, info.length())
  (code, @engine.read_nul_buffer(info))
}

///|
pub fn WindowsAccessibilityHost::new() -> WindowsAccessibilityHost {
  let engine_handle = @engine.create_engine(@engine.windows_platform_code())
  let (probe_code, probe_reason) = windows_probe_code_and_reason()
  let mut availability = RuntimeUnavailable
  let mut native_handle = 0UL
  let mut reason = probe_reason
  match probe_code {
    1 =>
      if engine_handle == 0UL {
        availability = RuntimeUnavailable
        reason = "shared host engine allocation failed: \{probe_reason}"
      } else {
        native_handle = windows_native_create_raw(engine_handle)
        if native_handle == 0UL {
          availability = RuntimeUnavailable
          reason = "native UIA bridge allocation failed: \{probe_reason}"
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
pub fn WindowsAccessibilityHost::deterministic() -> WindowsAccessibilityHost {
  {
    engine: @engine.create_engine(@engine.windows_platform_code()),
    native_handle: 0UL,
    availability: DeterministicSeam,
    reason: "deterministic pure-C host engine seam; no platform runtime observed",
    disposed: false,
    published_revision: 0,
    published_tree: None,
  }
}

///|
pub fn WindowsAccessibilityHost::availability(
  self : WindowsAccessibilityHost,
) -> WindowsAccessibilityAvailability {
  self.availability
}

///|
pub fn WindowsAccessibilityHost::probe(
  self : WindowsAccessibilityHost,
) -> WindowsAccessibilityProbe {
  { availability: self.availability, reason: self.reason, }
}

///|
pub fn WindowsAccessibilityHost::reason(
  self : WindowsAccessibilityHost,
) -> String {
  self.reason
}

///|
pub fn WindowsAccessibilityHost::native_handle(
  self : WindowsAccessibilityHost,
) -> UInt64 {
  self.native_handle
}

///|
pub fn WindowsAccessibilityHost::engine_handle(
  self : WindowsAccessibilityHost,
) -> UInt64 {
  self.engine
}

///|
fn WindowsAccessibilityHost::is_available(
  self : WindowsAccessibilityHost,
) -> Bool {
  if self.disposed {
    return false
  }
  self.availability == NativeReady || self.availability == DeterministicSeam
}

///|
fn WindowsAccessibilityHost::native_name(
  _self : WindowsAccessibilityHost,
) -> String {
  "windows-uia"
}

///|
fn WindowsAccessibilityHost::native_rejection_reason(
  self : WindowsAccessibilityHost,
) -> String {
  if self.native_handle == 0UL {
    return "native UIA bridge is not attached"
  }
  let out = Bytes::make(512, 0)
  let _ = windows_native_reason_raw(self.native_handle, out, out.length())
  let reason = @engine.read_nul_buffer(out)
  if reason.is_empty() {
    "native UIA bridge rejected the request"
  } else {
    reason
  }
}

///|
fn WindowsAccessibilityHost::engine_rejection_reason(
  self : WindowsAccessibilityHost,
) -> String {
  if self.engine == 0UL {
    "host engine handle is zero"
  } else {
    @engine.engine_reason(self.engine)
  }
}

///|
pub fn WindowsAccessibilityHost::dispose(
  self : WindowsAccessibilityHost,
) -> Unit {
  if self.disposed {
    return
  }
  if self.native_handle != 0UL {
    windows_native_dispose_raw(self.native_handle)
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
pub fn WindowsAccessibilityHost::published_revision(
  self : WindowsAccessibilityHost,
) -> Int32 {
  self.published_revision
}

///|
pub fn WindowsAccessibilityHost::published_tree(
  self : WindowsAccessibilityHost,
) -> @a11y.AccessibilityTree? {
  self.published_tree
}

///|
pub fn WindowsAccessibilityHost::published_node_ids(
  self : WindowsAccessibilityHost,
) -> Array[String] {
  match self.published_tree {
    Some(tree) => tree.pre_order()
    None => []
  }
}

///|
pub fn WindowsAccessibilityHost::stats(
  self : WindowsAccessibilityHost,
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
pub fn WindowsAccessibilityHost::announcements(
  self : WindowsAccessibilityHost,
) -> Array[@a11y.AccessibilityAnnouncement] {
  if self.disposed || self.engine == 0UL {
    []
  } else {
    @engine.engine_announcements(self.engine)
  }
}

///|
pub fn WindowsAccessibilityHost::focus_requests(
  self : WindowsAccessibilityHost,
) -> Array[@a11y.AccessibilityFocusRequest] {
  if self.disposed || self.engine == 0UL {
    []
  } else {
    @engine.engine_focus_requests(self.engine)
  }
}

///|
pub fn WindowsAccessibilityHost::queued_actions(
  self : WindowsAccessibilityHost,
) -> Array[@a11y.AccessibilityPlatformActionRequest] {
  if self.disposed || self.engine == 0UL {
    []
  } else {
    @engine.engine_action_requests(self.engine)
  }
}

///|
pub impl @a11y.AccessibilityHost for WindowsAccessibilityHost with fn accessibility_host_name(
  self,
) {
  self.native_name()
}

///|
pub impl @a11y.AccessibilityHost for WindowsAccessibilityHost with fn accessibility_host_supported(
  self,
) {
  self.is_available()
}

///|
pub impl @a11y.AccessibilityHost for WindowsAccessibilityHost with fn accessibility_host_publish(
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
        let native_status = windows_native_publish_raw(self.native_handle)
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
pub impl @a11y.AccessibilityHost for WindowsAccessibilityHost with fn accessibility_host_announce(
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
            windows_native_announce_raw(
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
            windows_native_announce_raw(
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
pub impl @a11y.AccessibilityHost for WindowsAccessibilityHost with fn accessibility_host_focus(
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
        let native_status = windows_native_focus_raw(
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
pub impl @a11y.AccessibilityHost for WindowsAccessibilityHost with fn accessibility_host_action(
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
