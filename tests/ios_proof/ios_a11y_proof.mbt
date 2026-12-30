///|
/// Simulator proof for the iOS UIKit accessibility seam.
///
/// This runs inside the simulator proof app after the CPU route proof. It
/// publishes a fixed tree through `IosAccessibilityHost` (the native UIKit
/// bridge when the runtime is NativeReady), attaches the proof view as the
/// accessibility container, exercises focus, announcement, and platform
/// actions through `AccessibilityBridge`, and writes a deterministic JSON
/// report. A non-NativeReady host produces an explicit `skipped` report
/// with a bounded reason; the report never claims VoiceOver, inspector, or
/// screen-reader observation. The existing CPU route proof is unaffected:
/// a skipped accessibility host does not fail the route proof.

///|
let ios_a11y_report_bytes : Ref[Bytes] = Ref(b"")

///|
fn ios_a11y_rect(
  x : Double,
  y : Double,
  width : Double,
  height : Double,
) -> @geometry.Rect {
  @geometry.Rect::new(x~, y~, width~, height~)
}

///|
fn ios_a11y_spec(
  id : String,
  role : @a11y.AccessibilityRole,
  bounds : @geometry.Rect,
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
fn ios_a11y_tree() -> @a11y.AccessibilityTree {
  match
    @a11y.AccessibilityTree::build(
      "root",
      [
        ios_a11y_spec(
          "root",
          @a11y.Group,
          ios_a11y_rect(0.0, 0.0, 320.0, 240.0),
        ),
        ios_a11y_spec(
          "save",
          @a11y.Button,
          ios_a11y_rect(10.0, 10.0, 80.0, 30.0),
          parent_id="root",
          label="Save",
        ),
        ios_a11y_spec(
          "status",
          @a11y.StaticText,
          ios_a11y_rect(10.0, 50.0, 180.0, 24.0),
          parent_id="root",
          label="Status",
          state={
            ..@a11y.AccessibilityState::default(),
            live_region: @a11y.LiveRegion::Polite,
          },
          actions=[@a11y.Focus],
        ),
        ios_a11y_spec(
          "field",
          @a11y.TextField,
          ios_a11y_rect(10.0, 90.0, 180.0, 30.0),
          parent_id="root",
          label="Name",
          value="Ada",
        ),
        ios_a11y_spec(
          "checkbox",
          @a11y.Checkbox,
          ios_a11y_rect(10.0, 130.0, 120.0, 30.0),
          parent_id="root",
          label="Enable animations",
          state={ ..@a11y.AccessibilityState::default(), checked: Some(true), },
        ),
        ios_a11y_spec(
          "disabled",
          @a11y.Button,
          ios_a11y_rect(10.0, 170.0, 80.0, 30.0),
          parent_id="root",
          label="Disabled",
          state={ ..@a11y.AccessibilityState::default(), enabled: false, },
        ),
      ],
      @a11y.AccessibilityLimits::default(),
    ) {
    Ok(tree) => tree
    Err(error) =>
      abort("iOS accessibility proof tree is invalid: \{error.message()}")
  }
}

///|
fn ios_a11y_json_escape(value : String) -> String {
  let builder = StringBuilder(capacity=value.length())
  for ch in value {
    match ch.to_int() {
      0x22 => builder.write_string("\\\"")
      0x5C => builder.write_string("\\\\")
      0x0A => builder.write_string("\\n")
      0x0D => builder.write_string("\\r")
      0x09 => builder.write_string("\\t")
      _ => builder.write_char(ch)
    }
  }
  builder.to_string()
}

///|
fn ios_a11y_result(status : String, reason : String) -> Int32 {
  let builder = StringBuilder()
  builder.write_string(
    "{\"schemaVersion\":1,\"kind\":\"moui-sun-ios-a11y-proof\"",
  )
  builder.write_string(
    ",\"evidenceBoundary\":\"ios-simulator-uikit-accessibility-seam-not-voiceover-inspector-or-screen-reader\"",
  )
  builder.write_string(",\"status\":\"")
  builder.write_string(ios_a11y_json_escape(status))
  builder.write_string("\",\"reason\":\"")
  builder.write_string(ios_a11y_json_escape(reason))
  builder.write_string("\"}")
  ios_a11y_report_bytes.val = @utf8.encode(builder.to_string(), bom=false)
  if status == "passed" {
    0
  } else {
    1
  }
}

///|
fn ios_a11y_run(view_handle : UInt64) -> Int32 {
  let host = @ios_a11y.IosAccessibilityHost::new()
  if host.availability() != @ios_a11y.IosAccessibilityAvailability::NativeReady {
    let reason = host.reason()
    host.dispose()
    if reason.length() > 0 {
      return ios_a11y_result("skipped", "SKIP: " + reason)
    } else {
      return ios_a11y_result(
        "skipped", "SKIP: iOS UIKit accessibility host is not NativeReady",
      )
    }
  }
  let bridge = @a11y.AccessibilityBridge::new(host)
  let tree = ios_a11y_tree()
  let mut failed = false
  match bridge.publish(tree) {
    Ok(_) => ()
    Err(_) => failed = true
  }
  let seam = bridge.host()
  match seam.attach_container(view_handle) {
    Ok(_) => ()
    Err(_) => failed = true
  }
  match bridge.request_focus("field") {
    Ok(_) => ()
    Err(_) => failed = true
  }
  match bridge.request_focus("disabled") {
    Err(@a11y.DisabledNode(_)) => ()
    _ => failed = true
  }
  match bridge.announce("Saved") {
    Ok(_) => ()
    Err(_) => failed = true
  }
  match bridge.announce_live_region("status", "Ready") {
    Ok(_) => ()
    Err(_) => failed = true
  }
  match bridge.announce_live_region("checkbox", "Ignored") {
    Err(@a11y.SilentLiveRegion(_)) => ()
    _ => failed = true
  }
  match
    bridge.dispatch_platform_action(
      @a11y.AccessibilityPlatformActionRequest::new(
        revision=1,
        node_id="save",
        action=@a11y.Press,
      ),
    ) {
    Ok(@a11y.Pressed(_)) => ()
    _ => failed = true
  }
  if seam.stats().live_node_count != 6 {
    failed = true
  }
  if seam.announcements().length() != 2 {
    failed = true
  }
  if seam.focus_requests().length() != 1 {
    failed = true
  }
  if seam.queued_actions().length() != 1 {
    failed = true
  }
  seam.dispose()
  if failed {
    return ios_a11y_result("failed", "UIKit accessibility seam check failed")
  }
  ios_a11y_result("passed", "")
}

///|
#export_name("moui_ios_a11y_run")
pub fn ios_a11y_run_export(view_handle : UInt64) -> Int32 {
  ios_a11y_run(view_handle)
}

///|
#export_name("moui_ios_a11y_report")
pub fn ios_a11y_report_bytes_export() -> Bytes {
  ios_a11y_report_bytes.val
}

///|
#export_name("moui_ios_a11y_report_length")
pub fn ios_a11y_report_length_export() -> Int32 {
  ios_a11y_report_bytes.val.length()
}
