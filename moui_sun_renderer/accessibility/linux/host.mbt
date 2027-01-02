///|
#derive(Eq, Debug)
pub(all) enum LinuxAccessibilityAvailability {
  NativeReady
  DeterministicSeam
  RuntimeUnavailable
  PortableFallback
  Disposed
}

///|
pub fn LinuxAccessibilityAvailability::label(
  self : LinuxAccessibilityAvailability,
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
pub(all) struct LinuxAccessibilityProbe {
  availability : LinuxAccessibilityAvailability
  reason : String
}

///|
#borrow(out)
extern "C" fn linux_native_probe_raw(out : Bytes, out_bytes : Int32) -> Int32 = "moui_linux_a11y_native_probe"

///|
extern "C" fn linux_native_create_raw(engine : UInt64) -> UInt64 = "moui_linux_a11y_native_create"

///|
extern "C" fn linux_native_publish_raw(handle : UInt64) -> Int32 = "moui_linux_a11y_native_publish"

///|
#borrow(node_id, message)
extern "C" fn linux_native_announce_raw(
  handle : UInt64,
  node_id : Bytes,
  node_id_len : Int32,
  has_node : Int32,
  message : Bytes,
  message_len : Int32,
  priority : Int32,
) -> Int32 = "moui_linux_a11y_native_announce"

///|
#borrow(node_id)
extern "C" fn linux_native_focus_raw(
  handle : UInt64,
  revision : Int32,
  node_id : Bytes,
  node_id_len : Int32,
) -> Int32 = "moui_linux_a11y_native_focus"

///|
#borrow(out)
extern "C" fn linux_native_reason_raw(
  handle : UInt64,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_linux_a11y_native_reason"

///|
extern "C" fn linux_native_dispose_raw(handle : UInt64) -> Unit = "moui_linux_a11y_native_dispose"

///|
#borrow(out)
extern "C" fn linux_native_sender_raw(
  handle : UInt64,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_linux_a11y_native_sender"

///|
#borrow(node_id, out)
extern "C" fn linux_native_node_path_raw(
  handle : UInt64,
  node_id : Bytes,
  node_id_len : Int32,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_linux_a11y_native_node_path"

///|
pub struct LinuxAccessibilityHost {
  mut engine : UInt64
  mut native_handle : UInt64
  mut availability : LinuxAccessibilityAvailability
  mut reason : String
  mut disposed : Bool
  mut published_revision : Int32
  mut published_tree : @a11y.AccessibilityTree?
}

///|
fn linux_probe_code_and_reason() -> (Int32, String) {
  let info = Bytes::make(512, 0)
  let code = linux_native_probe_raw(info, info.length())
  (code, @engine.read_nul_buffer(info))
}

///|
pub fn LinuxAccessibilityHost::new() -> LinuxAccessibilityHost {
  let engine_handle = @engine.create_engine(@engine.linux_platform_code())
  let (probe_code, probe_reason) = linux_probe_code_and_reason()
  let mut availability = RuntimeUnavailable
  let mut native_handle = 0UL
  let mut reason = probe_reason
  match probe_code {
    1 =>
      if engine_handle == 0UL {
        availability = RuntimeUnavailable
        reason = "shared host engine allocation failed: \{probe_reason}"
      } else {
        native_handle = linux_native_create_raw(engine_handle)
        if native_handle == 0UL {
          availability = RuntimeUnavailable
          reason = "native AT-SPI bridge allocation failed: \{probe_reason}"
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
pub fn LinuxAccessibilityHost::deterministic() -> LinuxAccessibilityHost {
  {
    engine: @engine.create_engine(@engine.linux_platform_code()),
    native_handle: 0UL,
    availability: DeterministicSeam,
    reason: "deterministic pure-C host engine seam; no platform runtime observed",
    disposed: false,
    published_revision: 0,
    published_tree: None,
  }
}

///|
pub fn LinuxAccessibilityHost::availability(
  self : LinuxAccessibilityHost,
) -> LinuxAccessibilityAvailability {
  self.availability
}

///|
pub fn LinuxAccessibilityHost::probe(
  self : LinuxAccessibilityHost,
) -> LinuxAccessibilityProbe {
  { availability: self.availability, reason: self.reason, }
}

///|
pub fn LinuxAccessibilityHost::reason(self : LinuxAccessibilityHost) -> String {
  self.reason
}

///|
pub fn LinuxAccessibilityHost::native_sender(
  self : LinuxAccessibilityHost,
) -> String {
  if self.disposed || self.native_handle == 0UL {
    return ""
  }
  let out = Bytes::make(128, 0)
  let code = linux_native_sender_raw(self.native_handle, out, out.length())
  if code != 0 {
    return ""
  }
  @engine.read_nul_buffer(out)
}

///|
pub fn LinuxAccessibilityHost::node_path(
  self : LinuxAccessibilityHost,
  node_id : String,
) -> String {
  if self.disposed || self.native_handle == 0UL {
    return ""
  }
  let id_bytes = @utf8.encode(node_id)
  let out = Bytes::make(128, 0)
  let code = linux_native_node_path_raw(
    self.native_handle,
    id_bytes,
    id_bytes.length(),
    out,
    out.length(),
  )
  if code != 0 {
    return ""
  }
  @engine.read_nul_buffer(out)
}

///|
pub fn LinuxAccessibilityHost::native_handle(
  self : LinuxAccessibilityHost,
) -> UInt64 {
  self.native_handle
}

///|
pub fn LinuxAccessibilityHost::engine_handle(
  self : LinuxAccessibilityHost,
) -> UInt64 {
  self.engine
}

///|
fn LinuxAccessibilityHost::is_available(self : LinuxAccessibilityHost) -> Bool {
  if self.disposed {
    return false
  }
  self.availability == NativeReady || self.availability == DeterministicSeam
}

///|
fn LinuxAccessibilityHost::native_name(
  _self : LinuxAccessibilityHost,
) -> String {
  "linux-atspi"
}

///|
fn LinuxAccessibilityHost::native_rejection_reason(
  self : LinuxAccessibilityHost,
) -> String {
  if self.native_handle == 0UL {
    return "native AT-SPI bridge is not attached"
  }
  let out = Bytes::make(512, 0)
  let _ = linux_native_reason_raw(self.native_handle, out, out.length())
  let reason = @engine.read_nul_buffer(out)
  if reason.is_empty() {
    "native AT-SPI bridge rejected the request"
  } else {
    reason
  }
}

///|
fn LinuxAccessibilityHost::engine_rejection_reason(
  self : LinuxAccessibilityHost,
) -> String {
  if self.engine == 0UL {
    "host engine handle is zero"
  } else {
    @engine.engine_reason(self.engine)
  }
}

///|
pub fn LinuxAccessibilityHost::dispose(self : LinuxAccessibilityHost) -> Unit {
  if self.disposed {
    return
  }
  if self.native_handle != 0UL {
    linux_native_dispose_raw(self.native_handle)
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
pub fn LinuxAccessibilityHost::published_revision(
  self : LinuxAccessibilityHost,
) -> Int32 {
  self.published_revision
}

///|
pub fn LinuxAccessibilityHost::published_tree(
  self : LinuxAccessibilityHost,
) -> @a11y.AccessibilityTree? {
  self.published_tree
}

///|
pub fn LinuxAccessibilityHost::published_node_ids(
  self : LinuxAccessibilityHost,
) -> Array[String] {
  match self.published_tree {
    Some(tree) => tree.pre_order()
    None => []
  }
}

///|
pub fn LinuxAccessibilityHost::stats(
  self : LinuxAccessibilityHost,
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
pub fn LinuxAccessibilityHost::announcements(
  self : LinuxAccessibilityHost,
) -> Array[@a11y.AccessibilityAnnouncement] {
  if self.disposed || self.engine == 0UL {
    []
  } else {
    @engine.engine_announcements(self.engine)
  }
}

///|
pub fn LinuxAccessibilityHost::focus_requests(
  self : LinuxAccessibilityHost,
) -> Array[@a11y.AccessibilityFocusRequest] {
  if self.disposed || self.engine == 0UL {
    []
  } else {
    @engine.engine_focus_requests(self.engine)
  }
}

///|
pub fn LinuxAccessibilityHost::queued_actions(
  self : LinuxAccessibilityHost,
) -> Array[@a11y.AccessibilityPlatformActionRequest] {
  if self.disposed || self.engine == 0UL {
    []
  } else {
    @engine.engine_action_requests(self.engine)
  }
}

///|
pub impl @a11y.AccessibilityHost for LinuxAccessibilityHost with fn accessibility_host_name(
  self,
) {
  self.native_name()
}

///|
pub impl @a11y.AccessibilityHost for LinuxAccessibilityHost with fn accessibility_host_supported(
  self,
) {
  self.is_available()
}

///|
pub impl @a11y.AccessibilityHost for LinuxAccessibilityHost with fn accessibility_host_publish(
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
        let native_status = linux_native_publish_raw(self.native_handle)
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
pub impl @a11y.AccessibilityHost for LinuxAccessibilityHost with fn accessibility_host_announce(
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
            linux_native_announce_raw(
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
            linux_native_announce_raw(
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
pub impl @a11y.AccessibilityHost for LinuxAccessibilityHost with fn accessibility_host_focus(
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
        let native_status = linux_native_focus_raw(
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
pub impl @a11y.AccessibilityHost for LinuxAccessibilityHost with fn accessibility_host_action(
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
