///|
/// Private-session Linux AT-SPI native adapter probe.
///
/// This executable uses Sun's Linux accessibility adapter and the shared
/// AccessibilityBridge. It requests focus and an addressed polite live-region
/// announcement, but it does not subscribe to events or claim listener
/// delivery; the separate runner/listener proves delivered events.

///|
let root_id : String = "root"

///|
let focus_node_id : String = "native-focus-button"

///|
let status_node_id : String = "native-status"

///|
let announcement_text : String = "Sun native announcement ready"

///|
fn probe_rect(
  x : Double,
  y : Double,
  width : Double,
  height : Double,
) -> @core.Rect {
  @core.Rect::new(x~, y~, width~, height~)
}

///|
fn probe_node_specs(
  specs : Array[@a11y.AccessibilityNodeSpec],
) -> Array[@a11y.AccessibilityNodeSpec] {
  specs.push(
    @a11y.AccessibilityNodeSpec::new(
      id=root_id,
      role=@a11y.Group,
      bounds=probe_rect(0.0, 0.0, 320.0, 240.0),
      label="Sun native probe",
    ),
  )
  specs.push(
    @a11y.AccessibilityNodeSpec::new(
      id=focus_node_id,
      role=@a11y.Button,
      bounds=probe_rect(10.0, 10.0, 120.0, 32.0),
      parent_id=root_id,
      label="Focus target",
      actions=[@a11y.Press, @a11y.Focus],
    ),
  )
  specs.push(
    @a11y.AccessibilityNodeSpec::new(
      id=status_node_id,
      role=@a11y.StaticText,
      bounds=probe_rect(10.0, 54.0, 220.0, 24.0),
      parent_id=root_id,
      label="Live status",
      value="Ready",
      state={
        ..@a11y.AccessibilityState::default(),
        live_region: @a11y.LiveRegion::Polite,
      },
    ),
  )
  specs
}

///|
fn probe_expected_node_ids() -> Array[String] {
  [root_id, focus_node_id, status_node_id]
}

///|
fn probe_clean_disposal(host : @linux.LinuxAccessibilityHost) -> Bool {
  let stats = host.stats()
  let published_tree_absent = match host.published_tree() {
    None => true
    Some(_) => false
  }
  host.availability() == @linux.Disposed &&
  host.reason() == "disposed" &&
  host.native_handle() == 0UL &&
  host.engine_handle() == 0UL &&
  host.published_revision() == 0 &&
  published_tree_absent &&
  host.published_node_ids().length() == 0 &&
  host.announcements().length() == 0 &&
  host.focus_requests().length() == 0 &&
  host.queued_actions().length() == 0 &&
  stats.live_revision == 0 &&
  stats.publish_count == 0 &&
  stats.live_node_count == 0 &&
  stats.last_created == 0 &&
  stats.last_retained == 0 &&
  stats.last_pruned == 0 &&
  stats.last_focus_count == 0
}

///|
fn probe_fail_after_dispose(
  host : @linux.LinuxAccessibilityHost,
  reason : String,
) -> Unit {
  host.dispose()
  if !probe_clean_disposal(host) {
    println("FAIL: disposal leak after host rejection or failed post-condition")
    println("FAIL: \{reason}")
  } else {
    println(
      "NATIVE_DISPOSE disposed=true retained=\{host.published_node_ids().length()} reason=disposed",
    )
    println("FAIL: \{reason}")
  }
  @sys.exit(1)
}

///|
fn probe_is_native_path(path : String) -> Bool {
  path.has_prefix("/org/a11y/atspi/accessible/moui/") &&
  path.length() > "/org/a11y/atspi/accessible/moui/".length()
}

///|
fn probe_is_unique_sender(sender : String) -> Bool {
  sender.has_prefix(":") && sender.length() > 1
}

///|
fn probe_postcondition(
  problems : Array[String],
  name : String,
  observed : String,
  expected : String,
) -> Unit {
  if observed != expected {
    problems.push("\{name}: expected \{expected}; observed \{observed}")
  }
}

///|
fn main {
  let host = @linux.LinuxAccessibilityHost::new()
  if host.availability() != @linux.NativeReady {
    let label = host.availability().label()
    let reason = host.reason()
    host.dispose()
    println(
      "SKIP: Linux native AT-SPI adapter is unavailable (\{label}): \{reason}",
    )
    return
  }
  let bridge = @a11y.AccessibilityBridge::new(host)
  let tree = match
    @a11y.AccessibilityTree::build(
      root_id,
      probe_node_specs([]),
      @a11y.AccessibilityLimits::default(),
    ) {
    Ok(tree) => tree
    Err(error) => {
      probe_fail_after_dispose(
        bridge.host(),
        "bounded tree rejected: \{error.message()}",
      )
      abort("unreachable")
    }
  }
  let revision = match bridge.publish(tree) {
    Ok(revision) => revision
    Err(error) => {
      probe_fail_after_dispose(
        bridge.host(),
        "publish rejected: \{error.message()}",
      )
      abort("unreachable")
    }
  }
  let observed_host = bridge.host()
  let sender = observed_host.native_sender()
  let root_path = observed_host.node_path(root_id)
  let focus_path = observed_host.node_path(focus_node_id)
  let status_path = observed_host.node_path(status_node_id)
  if revision != 1 {
    probe_fail_after_dispose(
      observed_host,
      "publish revision expected 1; observed \{revision}",
    )
  }
  if !probe_is_unique_sender(sender) {
    probe_fail_after_dispose(
      observed_host, "native unique D-Bus sender is missing or malformed",
    )
  }
  if !probe_is_native_path(root_path) ||
    !probe_is_native_path(focus_path) ||
    !probe_is_native_path(status_path) ||
    focus_path == status_path ||
    root_path == focus_path ||
    root_path == status_path {
    probe_fail_after_dispose(
      observed_host, "native node paths are missing, malformed, or not distinct",
    )
  }
  println("NATIVE_PROBE availability=native-ready sender=\{sender}")
  println("NATIVE_PATH node=\{root_id} path=\{root_path}")
  println("NATIVE_PATH node=\{focus_node_id} path=\{focus_path}")
  println("NATIVE_PATH node=\{status_node_id} path=\{status_path}")
  println("NATIVE_PUBLISH revision=\{revision} nodes=3 result=ok")

  match bridge.request_focus(focus_node_id) {
    Ok(_) => println("NATIVE_FOCUS revision=1 node=\{focus_node_id} result=ok")
    Err(error) => {
      probe_fail_after_dispose(
        observed_host,
        "focus rejected: \{error.message()}",
      )
      abort("unreachable")
    }
  }
  match bridge.announce_live_region(status_node_id, announcement_text) {
    Ok(_) =>
      println(
        "NATIVE_ANNOUNCE revision=1 node=\{status_node_id} priority=polite message=\{announcement_text} result=ok",
      )
    Err(error) => {
      probe_fail_after_dispose(
        observed_host,
        "announcement rejected: \{error.message()}",
      )
      abort("unreachable")
    }
  }

  let problems : Array[String] = []
  let stats = observed_host.stats()
  let node_ids = observed_host.published_node_ids()
  let announcements = observed_host.announcements()
  let focus_requests = observed_host.focus_requests()
  let queued_actions = observed_host.queued_actions()
  probe_postcondition(
    problems,
    "published_revision",
    observed_host.published_revision().to_string(),
    "1",
  )
  probe_postcondition(
    problems,
    "published_node_ids",
    node_ids.join(","),
    probe_expected_node_ids().join(","),
  )
  probe_postcondition(
    problems,
    "live_revision",
    stats.live_revision.to_string(),
    "1",
  )
  probe_postcondition(
    problems,
    "publish_count",
    stats.publish_count.to_string(),
    "1",
  )
  probe_postcondition(
    problems,
    "live_node_count",
    stats.live_node_count.to_string(),
    "3",
  )
  probe_postcondition(
    problems,
    "last_created",
    stats.last_created.to_string(),
    "3",
  )
  probe_postcondition(
    problems,
    "last_retained",
    stats.last_retained.to_string(),
    "0",
  )
  probe_postcondition(
    problems,
    "last_pruned",
    stats.last_pruned.to_string(),
    "0",
  )
  probe_postcondition(
    problems,
    "last_focus_count",
    stats.last_focus_count.to_string(),
    "0",
  )
  probe_postcondition(
    problems,
    "focus_requests",
    focus_requests.length().to_string(),
    "1",
  )
  probe_postcondition(
    problems,
    "queued_actions",
    queued_actions.length().to_string(),
    "0",
  )
  probe_postcondition(
    problems,
    "announcements",
    announcements.length().to_string(),
    "1",
  )

  let focus_request = match focus_requests {
    [request] => request
    _ => {
      probe_fail_after_dispose(
        observed_host, "focus request snapshot did not contain exactly one request",
      )
      abort("unreachable")
    }
  }
  probe_postcondition(
    problems,
    "focus_request_revision",
    focus_request.revision.to_string(),
    "1",
  )
  probe_postcondition(
    problems,
    "focus_request_node",
    focus_request.node_id,
    focus_node_id,
  )

  let announcement = match announcements {
    [announcement] => announcement
    _ => {
      probe_fail_after_dispose(
        observed_host, "announcement snapshot did not contain exactly one announcement",
      )
      abort("unreachable")
    }
  }
  probe_postcondition(
    problems,
    "announcement_message",
    announcement.message,
    announcement_text,
  )
  probe_postcondition(
    problems,
    "announcement_priority",
    announcement.priority.label(),
    "polite",
  )
  let announcement_node = match announcement.node_id {
    Some(node_id) => node_id
    None => ""
  }
  probe_postcondition(
    problems, "announcement_node", announcement_node, status_node_id,
  )

  if problems.length() > 0 {
    probe_fail_after_dispose(
      observed_host,
      "post-condition failed: \{problems.join("; ")}",
    )
  }
  println(
    "NATIVE_POST published_revision=\{observed_host.published_revision()} live_nodes=\{stats.live_node_count} publish_count=\{stats.publish_count} focus_requests=\{focus_requests.length()} announcements=\{announcements.length()} queued_actions=\{queued_actions.length()} retained=0",
  )

  observed_host.dispose()
  if !probe_clean_disposal(observed_host) {
    println("FAIL: disposal leak after native probe actions")
    @sys.exit(1)
  }
  let retained = observed_host.published_node_ids().length()
  println(
    "NATIVE_DISPOSE disposed=true retained=\{retained} reason=\{observed_host.reason()}",
  )
  println("NATIVE_PROBE_DONE")
}
