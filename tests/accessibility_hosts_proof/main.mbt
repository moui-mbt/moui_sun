///|
/// Deterministic accessibility host proof across six platform seams.
///
/// This exercises the shared pure-C host engine through the macOS,
/// Windows, Linux, iOS, Android, and source-only HarmonyOS ArkUI adapters and
/// AccessibilityBridge. It does not load a platform accessibility runtime,
/// inspect a live accessibility tree, observe ArkUI, or observe a screen
/// reader.

///|
struct ProofCheck {
  id : String
  expected : String
  observed : String
  passed : Bool
}

///|
fn proof_out_dir(args : Array[String]) -> String {
  let mut index = 1
  let mut out_dir = "artifacts/accessibility-hosts"
  while index < args.length() {
    if args[index] == "--out" && index + 1 < args.length() {
      out_dir = args[index + 1]
      index = index + 2
    } else {
      index = index + 1
    }
  }
  out_dir
}

///|
fn proof_ensure_dir(path : String) -> Unit {
  if path.length() == 0 || @fs.path_exists(path) {
    return
  }
  let chars = path.to_array()
  let mut last_separator = -1
  for index, ch in chars {
    if ch == '/' || ch == '\\' {
      last_separator = index
    }
  }
  if last_separator >= 0 {
    let parent = if last_separator == 0 {
      "/"
    } else {
      path[:last_separator + 1].to_owned()
    }
    if parent != path {
      proof_ensure_dir(parent)
    }
  }
  let _ = try {
    @fs.create_dir(path)
    true
  } catch {
    _ => false
  }
  if !@fs.path_exists(path) {
    abort("cannot create directory: " + path)
  }
}

///|
fn proof_rect(
  x : Double,
  y : Double,
  width : Double,
  height : Double,
) -> @core.Rect {
  @core.Rect::new(x~, y~, width~, height~)
}

///|
fn proof_spec(
  id : String,
  role : @a11y.AccessibilityRole,
  bounds : @core.Rect,
  parent_id? : String,
  label~ : String = "",
  value~ : String = "",
  state? : @a11y.AccessibilityState,
  actions? : Array[@a11y.AccessibilityAction],
) -> @a11y.AccessibilityNodeSpec {
  @a11y.AccessibilityNodeSpec::new(
    id~,
    role~,
    bounds~,
    parent_id?,
    label~,
    value~,
    state?,
    actions?,
  )
}

///|
fn proof_build_tree(
  specs : Array[@a11y.AccessibilityNodeSpec],
) -> @a11y.AccessibilityTree {
  match
    @a11y.AccessibilityTree::build(
      "root",
      specs,
      @a11y.AccessibilityLimits::default(),
    ) {
    Ok(tree) => tree
    Err(error) => abort("host proof tree is invalid: \{error.message()}")
  }
}

///|
fn proof_first_tree() -> @a11y.AccessibilityTree {
  proof_build_tree([
    proof_spec("root", @a11y.Group, proof_rect(0.0, 0.0, 320.0, 240.0)),
    proof_spec(
      "save",
      @a11y.Button,
      proof_rect(10.0, 10.0, 80.0, 30.0),
      parent_id="root",
      label="Save",
    ),
    proof_spec(
      "status",
      @a11y.StaticText,
      proof_rect(10.0, 50.0, 180.0, 24.0),
      parent_id="root",
      label="Status",
      state={
        ..@a11y.AccessibilityState::default(),
        live_region: @a11y.LiveRegion::Polite,
      },
      actions=[@a11y.Focus],
    ),
    proof_spec(
      "obsolete",
      @a11y.Button,
      proof_rect(10.0, 90.0, 80.0, 30.0),
      parent_id="root",
      label="Obsolete",
    ),
  ])
}

///|
fn proof_second_tree() -> @a11y.AccessibilityTree {
  proof_build_tree([
    proof_spec("root", @a11y.Group, proof_rect(0.0, 0.0, 320.0, 240.0)),
    proof_spec(
      "save",
      @a11y.Button,
      proof_rect(10.0, 10.0, 80.0, 30.0),
      parent_id="root",
      label="Save",
    ),
    proof_spec(
      "status",
      @a11y.StaticText,
      proof_rect(10.0, 50.0, 180.0, 24.0),
      parent_id="root",
      label="Status",
      state={
        ..@a11y.AccessibilityState::default(),
        live_region: @a11y.LiveRegion::Polite,
      },
      actions=[@a11y.Focus],
    ),
    proof_spec(
      "field",
      @a11y.TextField,
      proof_rect(10.0, 90.0, 180.0, 30.0),
      parent_id="root",
      label="Name",
      value="Ada",
    ),
    proof_spec(
      "checkbox",
      @a11y.Checkbox,
      proof_rect(10.0, 130.0, 120.0, 30.0),
      parent_id="root",
      label="Enable animations",
      state={ ..@a11y.AccessibilityState::default(), checked: Some(true), },
    ),
    proof_spec(
      "disabled",
      @a11y.Button,
      proof_rect(10.0, 170.0, 80.0, 30.0),
      parent_id="root",
      label="Disabled",
      state={ ..@a11y.AccessibilityState::default(), enabled: false, },
    ),
    proof_spec(
      "toggle-bad",
      @a11y.Toggle,
      proof_rect(10.0, 210.0, 120.0, 30.0),
      parent_id="root",
      label="Toggle without checked state",
      actions=[@a11y.Toggle],
    ),
  ])
}

///|
fn proof_host_error_kind(error : @a11y.AccessibilityHostError) -> String {
  match error {
    UnsupportedHost(_) => "unsupported-host"
    StaleRevision(current, requested) =>
      "stale-revision-current-\{current}-requested-\{requested}"
    InvalidNode(_) => "invalid-node"
    DisabledNode(id) => "disabled-node-\{id}"
    UnsupportedAction(id, action) =>
      "unsupported-action-\{id}-\{action.label()}"
    MissingActionValue(id, action) =>
      "missing-action-value-\{id}-\{action.label()}"
    NotCheckable(id) => "not-checkable-\{id}"
    SilentLiveRegion(id) => "silent-live-region-\{id}"
    EmptyMessage(id) => "empty-message-\{id}"
    HostRejected(_, _) => "host-rejected"
  }
}

///|
fn proof_check(
  checks : Array[ProofCheck],
  id : String,
  expected : String,
  observed : String,
) -> Unit {
  checks.push({ id, expected, observed, passed: expected == observed, })
}

///|
fn[H : @a11y.AccessibilityHost] proof_bridge_checks(
  host : H,
  platform : String,
  provider_action_subset : Bool,
) -> (Array[ProofCheck], @a11y.AccessibilityBridge[H], H) {
  let checks : Array[ProofCheck] = []
  let bridge = @a11y.AccessibilityBridge::new(host)
  let first = proof_first_tree()
  let second = proof_second_tree()
  let seam = bridge.host()
  let revisions : Array[String] = []
  revisions.push(bridge.revision().to_string())
  match bridge.publish(first) {
    Ok(revision) => revisions.push(revision.to_string())
    Err(_) => revisions.push("error")
  }
  match bridge.publish(second) {
    Ok(revision) => revisions.push(revision.to_string())
    Err(_) => revisions.push("error")
  }
  proof_check(
    checks,
    "\{platform}.publish-revisions",
    "0>1>2",
    revisions.join(">"),
  )
  proof_check(
    checks,
    "\{platform}.stale-revision",
    "stale-revision-current-2-requested-2",
    match @a11y.AccessibilityHost::accessibility_host_publish(seam, 2, first) {
      Ok(_) => "ok"
      Err(error) => proof_host_error_kind(error)
    },
  )
  proof_check(
    checks,
    "\{platform}.announce-polite",
    "ok",
    match bridge.announce("Saved") {
      Ok(_) => "ok"
      Err(error) => proof_host_error_kind(error)
    },
  )
  proof_check(
    checks,
    "\{platform}.announce-assertive",
    "ok",
    match
      bridge.announce_with_priority(
        "Connection lost",
        @a11y.AnnouncementPriority::Assertive,
      ) {
      Ok(_) => "ok"
      Err(error) => proof_host_error_kind(error)
    },
  )
  proof_check(
    checks,
    "\{platform}.live-region",
    "ok",
    match bridge.announce_live_region("status", "Ready") {
      Ok(_) => "ok"
      Err(error) => proof_host_error_kind(error)
    },
  )
  proof_check(
    checks,
    "\{platform}.silent-live-region",
    "silent-live-region-checkbox",
    match bridge.announce_live_region("checkbox", "Ignored") {
      Ok(_) => "ok"
      Err(error) => proof_host_error_kind(error)
    },
  )
  proof_check(
    checks,
    "\{platform}.focus-enabled",
    "ok",
    match bridge.request_focus("field") {
      Ok(_) => "ok"
      Err(error) => proof_host_error_kind(error)
    },
  )
  proof_check(
    checks,
    "\{platform}.focus-disabled",
    "disabled-node-disabled",
    match bridge.request_focus("disabled") {
      Ok(_) => "ok"
      Err(error) => proof_host_error_kind(error)
    },
  )
  proof_check(
    checks,
    "\{platform}.action-press",
    "pressed(save)",
    match
      bridge.dispatch_platform_action(
        @a11y.AccessibilityPlatformActionRequest::new(
          revision=2,
          node_id="save",
          action=@a11y.Press,
        ),
      ) {
      Ok(@a11y.Pressed(id)) => "pressed(\{id})"
      Ok(_) => "other-outcome"
      Err(error) => proof_host_error_kind(error)
    },
  )
  proof_check(
    checks,
    "\{platform}.action-set-value",
    if provider_action_subset {
      "unsupported-action-field-set_value"
    } else {
      "value_set(field,Ada Lovelace)"
    },
    match
      bridge.dispatch_platform_action(
        @a11y.AccessibilityPlatformActionRequest::new(
          revision=2,
          node_id="field",
          action=@a11y.SetValue,
          value="Ada Lovelace",
        ),
      ) {
      Ok(@a11y.ValueSet(id, value)) => "value_set(\{id},\{value})"
      Ok(_) => "other-outcome"
      Err(error) => proof_host_error_kind(error)
    },
  )
  proof_check(
    checks,
    "\{platform}.action-stale",
    "stale-revision-current-2-requested-1",
    match
      bridge.dispatch_platform_action(
        @a11y.AccessibilityPlatformActionRequest::new(
          revision=1,
          node_id="save",
          action=@a11y.Press,
        ),
      ) {
      Ok(_) => "ok"
      Err(error) => proof_host_error_kind(error)
    },
  )
  (checks, bridge, seam)
}

///|
fn[H : @a11y.AccessibilityHost] proof_post_dispose_checks(
  checks : Array[ProofCheck],
  platform : String,
  bridge : @a11y.AccessibilityBridge[H],
) -> Unit {
  proof_check(
    checks,
    "\{platform}.dispose-idempotent",
    "unsupported-host",
    match bridge.publish(proof_first_tree()) {
      Ok(_) => "ok"
      Err(error) => proof_host_error_kind(error)
    },
  )
  proof_check(
    checks,
    "\{platform}.post-dispose-announce",
    "unsupported-host",
    match bridge.announce("After dispose") {
      Ok(_) => "ok"
      Err(error) => proof_host_error_kind(error)
    },
  )
  proof_check(
    checks,
    "\{platform}.post-dispose-focus",
    "unsupported-host",
    match bridge.request_focus("save") {
      Ok(_) => "ok"
      Err(error) => proof_host_error_kind(error)
    },
  )
}

///|
fn proof_check_announcements(
  checks : Array[ProofCheck],
  platform : String,
  announcements : Array[@a11y.AccessibilityAnnouncement],
) -> Unit {
  let priorities : Array[String] = []
  for announcement in announcements {
    priorities.push(announcement.priority.label())
  }
  proof_check(
    checks,
    "\{platform}.announcement-priorities",
    "polite,assertive,polite",
    priorities.join(","),
  )
}

///|
fn proof_check_focus_queue(
  checks : Array[ProofCheck],
  platform : String,
  requests : Array[@a11y.AccessibilityFocusRequest],
) -> Unit {
  proof_check(
    checks,
    "\{platform}.focus-queue",
    "1:field:2",
    if requests.length() == 1 {
      "\{requests.length()}:\{requests[0].node_id}:\{requests[0].revision}"
    } else {
      "\{requests.length()}"
    },
  )
}

///|
fn proof_check_action_queue(
  checks : Array[ProofCheck],
  platform : String,
  actions : Array[@a11y.AccessibilityPlatformActionRequest],
  expected : String,
) -> Unit {
  proof_check(
    checks,
    "\{platform}.action-queue",
    expected,
    actions.length().to_string(),
  )
}

///|
fn proof_check_stats(
  checks : Array[ProofCheck],
  platform : String,
  created : Int32,
  retained : Int32,
  pruned : Int32,
  live : Int32,
) -> Unit {
  proof_check(
    checks,
    "\{platform}.publish-prune",
    "created:4,retained:3,pruned:1,live:7",
    "created:\{created},retained:\{retained},pruned:\{pruned},live:\{live}",
  )
}

///|
fn proof_check_disposed(
  checks : Array[ProofCheck],
  platform : String,
  availability : String,
  revision : Int32,
  announcements : Int32,
  focus : Int32,
  actions : Int32,
) -> Unit {
  proof_check(
    checks,
    "\{platform}.disposed-state",
    "disposed:0:0:0:0",
    "\{availability}:\{revision}:\{announcements}:\{focus}:\{actions}",
  )
}

///|
fn proof_macos_checks() -> Array[ProofCheck] {
  let host = @macos.MacAccessibilityHost::deterministic()
  let (checks, bridge, seam) = proof_bridge_checks(host, "macos", false)
  proof_check_announcements(checks, "macos", seam.announcements())
  proof_check_focus_queue(checks, "macos", seam.focus_requests())
  proof_check_action_queue(checks, "macos", seam.queued_actions(), "2")
  proof_check(
    checks,
    "macos.availability",
    "deterministic-seam",
    seam.availability().label(),
  )
  let stats = seam.stats()
  proof_check_stats(
    checks,
    "macos",
    stats.last_created,
    stats.last_retained,
    stats.last_pruned,
    stats.live_node_count,
  )
  seam.dispose()
  seam.dispose()
  proof_post_dispose_checks(checks, "macos", bridge)
  proof_check_disposed(
    checks,
    "macos",
    seam.availability().label(),
    seam.published_revision(),
    seam.announcements().length(),
    seam.focus_requests().length(),
    seam.queued_actions().length(),
  )
  checks
}

///|
fn proof_windows_checks() -> Array[ProofCheck] {
  let host = @windows.WindowsAccessibilityHost::deterministic()
  let (checks, bridge, seam) = proof_bridge_checks(host, "windows", false)
  proof_check_announcements(checks, "windows", seam.announcements())
  proof_check_focus_queue(checks, "windows", seam.focus_requests())
  proof_check_action_queue(checks, "windows", seam.queued_actions(), "2")
  proof_check(
    checks,
    "windows.availability",
    "deterministic-seam",
    seam.availability().label(),
  )
  let stats = seam.stats()
  proof_check_stats(
    checks,
    "windows",
    stats.last_created,
    stats.last_retained,
    stats.last_pruned,
    stats.live_node_count,
  )
  seam.dispose()
  seam.dispose()
  proof_post_dispose_checks(checks, "windows", bridge)
  proof_check_disposed(
    checks,
    "windows",
    seam.availability().label(),
    seam.published_revision(),
    seam.announcements().length(),
    seam.focus_requests().length(),
    seam.queued_actions().length(),
  )
  checks
}

///|
fn proof_linux_checks() -> Array[ProofCheck] {
  let host = @linux.LinuxAccessibilityHost::deterministic()
  let (checks, bridge, seam) = proof_bridge_checks(host, "linux", false)
  proof_check_announcements(checks, "linux", seam.announcements())
  proof_check_focus_queue(checks, "linux", seam.focus_requests())
  proof_check_action_queue(checks, "linux", seam.queued_actions(), "2")
  proof_check(
    checks,
    "linux.availability",
    "deterministic-seam",
    seam.availability().label(),
  )
  let stats = seam.stats()
  proof_check_stats(
    checks,
    "linux",
    stats.last_created,
    stats.last_retained,
    stats.last_pruned,
    stats.live_node_count,
  )
  seam.dispose()
  seam.dispose()
  proof_post_dispose_checks(checks, "linux", bridge)
  proof_check_disposed(
    checks,
    "linux",
    seam.availability().label(),
    seam.published_revision(),
    seam.announcements().length(),
    seam.focus_requests().length(),
    seam.queued_actions().length(),
  )
  checks
}

///|
fn proof_ios_checks() -> Array[ProofCheck] {
  let host = @ios.IosAccessibilityHost::deterministic()
  let (checks, bridge, seam) = proof_bridge_checks(host, "ios", false)
  proof_check_announcements(checks, "ios", seam.announcements())
  proof_check_focus_queue(checks, "ios", seam.focus_requests())
  proof_check_action_queue(checks, "ios", seam.queued_actions(), "2")
  proof_check(
    checks,
    "ios.availability",
    "deterministic-seam",
    seam.availability().label(),
  )
  let stats = seam.stats()
  proof_check_stats(
    checks,
    "ios",
    stats.last_created,
    stats.last_retained,
    stats.last_pruned,
    stats.live_node_count,
  )
  seam.dispose()
  seam.dispose()
  proof_post_dispose_checks(checks, "ios", bridge)
  proof_check_disposed(
    checks,
    "ios",
    seam.availability().label(),
    seam.published_revision(),
    seam.announcements().length(),
    seam.focus_requests().length(),
    seam.queued_actions().length(),
  )
  checks
}

///|
fn proof_android_checks() -> Array[ProofCheck] {
  let host = @android.AndroidAccessibilityHost::deterministic()
  let (checks, bridge, seam) = proof_bridge_checks(host, "android", false)
  proof_check_announcements(checks, "android", seam.announcements())
  proof_check_focus_queue(checks, "android", seam.focus_requests())
  proof_check_action_queue(checks, "android", seam.queued_actions(), "2")
  proof_check(
    checks,
    "android.availability",
    "deterministic-seam",
    seam.availability().label(),
  )
  let stats = seam.stats()
  proof_check_stats(
    checks,
    "android",
    stats.last_created,
    stats.last_retained,
    stats.last_pruned,
    stats.live_node_count,
  )
  seam.dispose()
  seam.dispose()
  proof_post_dispose_checks(checks, "android", bridge)
  proof_check_disposed(
    checks,
    "android",
    seam.availability().label(),
    seam.published_revision(),
    seam.announcements().length(),
    seam.focus_requests().length(),
    seam.queued_actions().length(),
  )
  checks
}

///|
fn proof_harmonyos_checks() -> Array[ProofCheck] {
  let host = @harmonyos.HarmonyOsAccessibilityHost::deterministic()
  let (checks, bridge, seam) = proof_bridge_checks(host, "harmonyos", true)
  proof_check_announcements(checks, "harmonyos", seam.announcements())
  proof_check_focus_queue(checks, "harmonyos", seam.focus_requests())
  proof_check_action_queue(checks, "harmonyos", seam.queued_actions(), "1")
  proof_check(
    checks,
    "harmonyos.availability",
    "deterministic-seam",
    seam.availability().label(),
  )
  let stats = seam.stats()
  proof_check_stats(
    checks,
    "harmonyos",
    stats.last_created,
    stats.last_retained,
    stats.last_pruned,
    stats.live_node_count,
  )
  seam.dispose()
  seam.dispose()
  proof_post_dispose_checks(checks, "harmonyos", bridge)
  proof_check_disposed(
    checks,
    "harmonyos",
    seam.availability().label(),
    seam.published_revision(),
    seam.announcements().length(),
    seam.focus_requests().length(),
    seam.queued_actions().length(),
  )
  checks
}

///|
fn proof_json_escape(value : String) -> String {
  let builder = StringBuilder(capacity=value.length())
  for ch in value {
    match ch.to_int() {
      0x22 => builder.write_string("\\\"")
      0x5C => builder.write_string("\\\\")
      0x0A => builder.write_string("\\n")
      0x0D => builder.write_string("\\r")
      0x09 => builder.write_string("\\t")
      0x08 => builder.write_string("\\b")
      0x0C => builder.write_string("\\f")
      _ => builder.write_char(ch)
    }
  }
  builder.to_string()
}

///|
fn proof_write_platform(
  builder : StringBuilder,
  platform : String,
  checks : Array[ProofCheck],
) -> Unit {
  let mut passed = 0
  for check in checks {
    if check.passed {
      passed = passed + 1
    }
  }
  builder.write_string("{\"platform\":")
  builder.write_string("\"" + proof_json_escape(platform) + "\"")
  builder.write_string(",\"status\":\"")
  builder.write_string(
    if passed == checks.length() {
      "passed"
    } else {
      "failed"
    },
  )
  builder.write_string("\",\"totals\":{\"checks\":")
  builder.write_string(checks.length().to_string())
  builder.write_string(",\"passed\":")
  builder.write_string(passed.to_string())
  builder.write_string(",\"failed\":")
  builder.write_string((checks.length() - passed).to_string())
  builder.write_string("},\"checks\":[")
  let mut index = 0
  for check in checks {
    if index > 0 {
      builder.write_string(",")
    }
    builder.write_string("{\"id\":\"" + proof_json_escape(check.id) + "\"")
    builder.write_string(
      ",\"expected\":\"" + proof_json_escape(check.expected) + "\"",
    )
    builder.write_string(
      ",\"observed\":\"" + proof_json_escape(check.observed) + "\"",
    )
    builder.write_string(",\"passed\":")
    builder.write_string(if check.passed { "true" } else { "false" })
    builder.write_string("}")
    index = index + 1
  }
  builder.write_string("]}")
}

///|
fn proof_report_json(
  platform_checks : Array[(String, Array[ProofCheck])],
) -> String {
  let mut total = 0
  let mut passed = 0
  for pair in platform_checks {
    for check in pair.1 {
      total = total + 1
      if check.passed {
        passed = passed + 1
      }
    }
  }
  let builder = StringBuilder()
  builder.write_string(
    "{\"schemaVersion\":1,\"kind\":\"moui-sun-accessibility-host-proof\"",
  )
  builder.write_string(
    ",\"evidenceBoundary\":\"deterministic-host-engine-seam-not-native-runtime-inspector-or-screen-reader;harmonyos-portable-host-engine-seam-not-runtime-arkui-not-physical-device-L3\"",
  )
  builder.write_string(",\"status\":\"")
  builder.write_string(if passed == total { "passed" } else { "failed" })
  builder.write_string("\",\"totals\":{\"checks\":")
  builder.write_string(total.to_string())
  builder.write_string(",\"passed\":")
  builder.write_string(passed.to_string())
  builder.write_string(",\"failed\":")
  builder.write_string((total - passed).to_string())
  builder.write_string("},\"platforms\":[")
  let mut index = 0
  for pair in platform_checks {
    if index > 0 {
      builder.write_string(",")
    }
    proof_write_platform(builder, pair.0, pair.1)
    index = index + 1
  }
  builder.write_string("]}")
  builder.to_string()
}

///|
fn main {
  let out_dir = proof_out_dir(@env.args())
  proof_ensure_dir(out_dir)
  let checks = [
    ("macos", proof_macos_checks()),
    ("windows", proof_windows_checks()),
    ("linux", proof_linux_checks()),
    ("ios", proof_ios_checks()),
    ("android", proof_android_checks()),
    ("harmonyos", proof_harmonyos_checks()),
  ]
  let report = proof_report_json(checks)
  @fs.write_string_to_file(out_dir + "/report.json", report)
  let mut total = 0
  let mut passed = 0
  let lines : Array[String] = []
  for pair in checks {
    let platform_total = pair.1.length()
    let mut platform_passed = 0
    for check in pair.1 {
      total = total + 1
      if check.passed {
        passed = passed + 1
        platform_passed = platform_passed + 1
      }
    }
    lines.push(
      "host proof \{pair.0}: \{platform_total} checks, \{platform_passed} passed, \{platform_total - platform_passed} failed",
    )
  }
  for line in lines {
    println(line)
  }
  println(
    "accessibility host proof: \{total} checks, \{passed} passed, \{total - passed} failed -> \{out_dir}",
  )
  if passed != total {
    for pair in checks {
      for check in pair.1 {
        if !check.passed {
          println(
            "  FAIL \{check.id}: expected \{check.expected}; observed \{check.observed}",
          )
        }
      }
    }
    @sys.exit(1)
  }
}
