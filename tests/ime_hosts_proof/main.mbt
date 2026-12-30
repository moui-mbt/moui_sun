///|
/// Deterministic desktop IME host-engine proof.
///
/// This exercises the shared pure-C mapping engine through the macOS,
/// Windows, and Linux adapters on deterministic seams. It does not load a
/// platform input-method session, observe composition, render a candidate UI,
/// or claim physical-desktop L3 evidence.

///|
struct ProofCheck {
  id : String
  expected : String
  observed : String
  passed : Bool
}

///|
struct ProofPlatform {
  platform : String
  checks : Array[ProofCheck]
}

///|
fn proof_out_dir(args : Array[String]) -> String {
  let mut index = 1
  let mut out_dir = "artifacts/ime-hosts"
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
fn proof_range(start : Int32, end : Int32) -> @geometry.TextRange {
  @geometry.TextRange::new(start~, end~)
}

///|
fn proof_join(values : Array[String]) -> String {
  values.join(">")
}

///|
fn proof_bool(value : Bool) -> String {
  if value {
    "true"
  } else {
    "false"
  }
}

///|
fn proof_optional_int(value : Int32?) -> String {
  match value {
    None => "none"
    Some(number) => "some(\{number})"
  }
}

///|
fn[T] proof_error_kind(result : Result[T, @ime.ImeHostError]) -> String {
  match result {
    Ok(_) => "ok"
    Err(error) => error.kind()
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
fn proof_start_update_commit_expected() -> String {
  "rev=1>active=true>committed=hello >display=hello >caret=6>selection=6-6>target=6-6>range=6-6>preedit=0>segments=0>caretIn=some(0)>anchor=absent>visualCaret=5>visualSelection=5-5" +
  ">rev=2>active=true>committed=hello >display=hello world>caret=8>selection=8-8>target=6-6>range=6-11>preedit=5>segments=1>caretIn=some(2)>anchor=absent>visualCaret=8>visualSelection=8-8" +
  ">rev=3>active=true>committed=hello >display=hello moon>caret=10>selection=10-10>target=6-6>range=6-10>preedit=4>segments=1>caretIn=none>anchor=absent>visualCaret=9>visualSelection=9-9" +
  ">rev=4>active=false>committed=hello moon>display=hello moon>caret=10>selection=10-10>target=10-10>range=10-10>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=9>visualSelection=9-9"
}

///|
fn proof_cancel_selection_expected() -> String {
  "rev=3>active=false>committed=abcd>display=abcd>caret=2>selection=1-3>target=1-3>range=2-2>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=2>visualSelection=1-2"
}

///|
fn proof_consecutive_expected() -> String {
  "rev=3>active=false>committed=aXb>display=aXb>caret=2>selection=2-2>target=2-2>range=2-2>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=2>visualSelection=2-2" +
  ">rev=6>active=false>committed=aXYZb>display=aXYZb>caret=4>selection=4-4>target=4-4>range=4-4>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=4>visualSelection=4-4"
}

///|
fn proof_empty_preedit_expected() -> String {
  "rev=2>active=true>committed=ab>display=ab>caret=1>selection=1-1>target=1-1>range=1-1>preedit=0>segments=0>caretIn=some(0)>anchor=absent>visualCaret=1>visualSelection=1-1" +
  ">rev=3>active=false>committed=ab>display=ab>caret=1>selection=1-1>target=1-1>range=1-1>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=1>visualSelection=1-1"
}

///|
fn proof_caret_around_expected() -> String {
  "rev=3>active=true>committed=ab>display=a\u{65E5}\u{672C}b>caret=0>selection=0-0>target=1-1>range=1-3>preedit=2>segments=0>caretIn=none>anchor=absent>visualCaret=0>visualSelection=0-0" +
  ">rev=4>active=true>committed=ab>display=a\u{65E5}\u{672C}b>caret=2>selection=2-2>target=1-1>range=1-3>preedit=2>segments=0>caretIn=some(1)>anchor=absent>visualCaret=2>visualSelection=2-2" +
  ">rev=5>active=true>committed=ab>display=a\u{65E5}\u{672C}b>caret=4>selection=4-4>target=1-1>range=1-3>preedit=2>segments=0>caretIn=none>anchor=absent>visualCaret=3>visualSelection=3-3"
}

///|
fn proof_caret_selection_expected() -> String {
  "rev=3>active=true>committed=ab>display=a\u{65E5}\u{672C}b>caret=1>selection=1-3>target=1-1>range=1-3>preedit=2>segments=0>caretIn=some(0)>anchor=absent>visualCaret=1>visualSelection=1-2" +
  ">rev=4>active=true>committed=ab>display=a\u{65E5}\u{672C}b>caret=0>selection=0-4>target=1-1>range=1-3>preedit=2>segments=0>caretIn=none>anchor=absent>visualCaret=0>visualSelection=0-3"
}

///|
fn proof_grapheme_bidi_expected() -> String {
  "rev=0>active=false>committed=a\u{1F469}\u{200D}\u{1F469}\u{200D}\u{1F467}\u{200D}\u{1F466}b>display=a\u{1F469}\u{200D}\u{1F469}\u{200D}\u{1F467}\u{200D}\u{1F466}b>caret=1>selection=1-12>target=1-12>range=1-1>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=1>visualSelection=1-1" +
  ">rev=0>active=false>committed=ABC \u{05D0}e\u{0301}\u{0627}\u{0645} 123>display=ABC \u{05D0}e\u{0301}\u{0627}\u{0645} 123>caret=8>selection=7-9>target=7-9>range=8-8>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=6>visualSelection=6-7" +
  ">ABC \u{05D0}e\u{0301}\u{0645}\u{0627} 123"
}

///|
fn proof_anchor_geometry_expected() -> String {
  "absent>invalid>geometry contains a non-finite or non-positive rectangle>present>10,20,60,28"
}

///|
fn proof_anchor_screen_expected(platform : Int32) -> String {
  if platform == @engine.macos_platform_code() {
    "110,722,60,28"
  } else {
    "110,70,60,28"
  }
}

///|
fn proof_errors_limits_expected() -> String {
  "error:inactive-composition>error:stale-revision>error:already-active>error:invalid-range>error:invalid-segment-range>error:preedit-too-long>error:too-many-segments>error:buffer-too-large"
}

///|
fn proof_serialization_expected() -> String {
  "{\"kind\":\"moui-sun-ime-core-state\",\"schemaVersion\":1,\"state\":{\"revision\":2,\"committedText\":\"ab\",\"displayText\":\"a\u{65E5}b\",\"caretOffset\":2,\"selection\":{\"start\":2,\"end\":2},\"active\":true,\"compositionTarget\":{\"start\":1,\"end\":1},\"compositionRange\":{\"start\":1,\"end\":2},\"preedit\":\"\u{65E5}\",\"segments\":[{\"start\":0,\"end\":1,\"style\":\"highlight\"}],\"caretInPreedit\":1,\"anchor\":{\"status\":\"absent\",\"reason\":\"no renderer geometry supplied\"},\"visual\":{\"visualText\":\"a\u{65E5}b\",\"caretVisualIndex\":2,\"selectionVisualStart\":2,\"selectionVisualEnd\":2,\"baseDirection\":\"ltr\",\"visualOrderDiffers\":false}}}" +
  ">{\"fromRevision\":1,\"toRevision\":2,\"changed\":true,\"textChanged\":true,\"caretChanged\":true,\"selectionChanged\":true,\"compositionChanged\":true,\"preeditChanged\":true,\"segmentsChanged\":true,\"anchorChanged\":false,\"visualChanged\":true}"
}

///|
fn proof_raw_trace_expected() -> String {
  "rev=3>active=false>committed=hello >display=hello >caret=6>selection=6-6>target=6-6>range=6-6>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=5>visualSelection=5-5" +
  ">rev=6>active=false>committed=hello yo>display=hello yo>caret=8>selection=8-8>target=8-8>range=8-8>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=7>visualSelection=7-7" +
  ">rev=7>active=false>committed=hello yo>display=hello yo>caret=8>selection=8-8>target=8-8>range=8-8>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=7>visualSelection=7-7"
}

///|
fn proof_raw_geometry_expected() -> String {
  "invalid-platform-event>invalid-platform-event>invalid-platform-event>invalid-platform-event>native-invalid-geometry>native-invalid-geometry>ok>native-invalid-geometry>native-invalid-geometry"
}

///|
fn proof_normalized_expected() -> String {
  "active=true>selection=1-3>caretIn=some(0)>active=false>caret=1>selection=1-1>idempotent=true"
}

///|
fn[H : @ime.ImeCompositionHost] proof_availability_check(host : H) -> String {
  let name = @ime.ImeCompositionHost::ime_host_name(host)
  let probe = @ime.ImeCompositionHost::ime_host_probe(host)
  let supported = @ime.ImeCompositionHost::ime_host_supported(host)
  proof_join([name, probe.availability.label(), proof_bool(supported)])
}

///|
fn proof_availability_expected(host_name_expected : String) -> String {
  proof_join([host_name_expected, "deterministic-seam", "true"])
}

///|
fn[H : @ime.ImeCompositionHost] proof_raw_geometry_check(
  host : H,
  platform : Int32,
) -> String {
  match
    @ime.ImeCompositionHost::ime_host_reset_document(
      host,
      "abcd",
      0,
      proof_range(0, 0),
      @ime.ImeLimits::default(),
    ) {
    Err(error) => return "reset:\{error.kind()}"
    Ok(_) => ()
  }
  let wrong_platform = if platform == @engine.macos_platform_code() {
    @engine.windows_wm_ime_start_composition()
  } else if platform == @engine.windows_platform_code() {
    @engine.linux_raw_preedit_start()
  } else {
    @engine.macos_raw_set_marked_text()
  }
  let wrong_platform_kind = proof_error_kind(
    @ime.ImeCompositionHost::ime_host_ingest_raw_event(
      host,
      wrong_platform,
      0,
      "",
      None,
      None,
      None,
      [],
    ),
  )
  let invalid_platform_kind = proof_error_kind(
    @ime.ImeCompositionHost::ime_host_ingest_raw_event(
      host,
      -1,
      0,
      "",
      None,
      None,
      None,
      [],
    ),
  )
  let unknown_kind = proof_error_kind(
    @ime.ImeCompositionHost::ime_host_ingest_native_event(
      host,
      @ime.ImeNativeEvent::new(kind=@ime.Unknown, raw_code=0, text=""),
    ),
  )
  let empty_selection_kind = proof_error_kind(
    @ime.ImeCompositionHost::ime_host_ingest_native_event(
      host,
      @ime.ImeNativeEvent::new(kind=@ime.SelectedRange, raw_code=0, text=""),
    ),
  )
  let zero_surface_kind = proof_error_kind(
    @ime.ImeCompositionHost::ime_host_set_surface_geometry(host, 0.0, 0.0, 0.0),
  )
  let rect = @geometry.Rect::new(x=10.0, y=20.0, width=40.0, height=18.0)
  let absent_surface_kind = proof_error_kind(
    @ime.ImeCompositionHost::ime_host_anchor_to_screen(host, rect),
  )
  let valid_surface_kind = proof_error_kind(
    @ime.ImeCompositionHost::ime_host_set_surface_geometry(
      host, 100.0, 50.0, 720.0,
    ),
  )
  let zero_rect_kind = proof_error_kind(
    @ime.ImeCompositionHost::ime_host_anchor_to_screen(
      host,
      @geometry.Rect::new(x=10.0, y=20.0, width=0.0, height=18.0),
    ),
  )
  let nan_surface_kind = proof_error_kind(
    @ime.ImeCompositionHost::ime_host_set_surface_geometry(
      host,
      0.0 / 0.0,
      0.0,
      720.0,
    ),
  )
  proof_join([
    wrong_platform_kind, invalid_platform_kind, unknown_kind, empty_selection_kind,
    zero_surface_kind, absent_surface_kind, valid_surface_kind, zero_rect_kind, nan_surface_kind,
  ])
}

///|
fn[H : @ime.ImeCompositionHost] proof_normalized_check(
  host : H,
  selected_raw_code : Int32,
  end_raw_code : Int32,
) -> String {
  match
    @ime.ImeCompositionHost::ime_host_reset_document(
      host,
      "abcd",
      1,
      proof_range(1, 1),
      @ime.ImeLimits::default(),
    ) {
    Err(error) => return "reset:\{error.kind()}"
    Ok(_) => ()
  }
  let started = match
    @ime.ImeCompositionHost::ime_host_ingest_native_event(
      host,
      @ime.ImeNativeEvent::new(
        kind=@ime.ImePlatformEventKind::Start,
        raw_code=0,
        text="",
      ),
    ) {
    Err(error) => return "start:\{error.kind()}"
    Ok(state) => state
  }
  let selected = match
    @ime.ImeCompositionHost::ime_host_ingest_native_event(
      host,
      @ime.ImeNativeEvent::new(
        kind=@ime.ImePlatformEventKind::SelectedRange,
        raw_code=selected_raw_code,
        text="",
        selected_start=Some(3),
        selected_end=Some(1),
      ),
    ) {
    Err(error) => return "selected:\{error.kind()}"
    Ok(state) => state
  }
  let ended = match
    @ime.ImeCompositionHost::ime_host_ingest_native_event(
      host,
      @ime.ImeNativeEvent::new(
        kind=@ime.ImePlatformEventKind::EndComposition,
        raw_code=end_raw_code,
        text="",
      ),
    ) {
    Err(error) => return "end:\{error.kind()}"
    Ok(state) => state
  }
  let revision = @ime.ImeCompositionHost::ime_host_revision(host)
  let repeated = match
    @ime.ImeCompositionHost::ime_host_ingest_native_event(
      host,
      @ime.ImeNativeEvent::new(
        kind=@ime.ImePlatformEventKind::EndComposition,
        raw_code=end_raw_code,
        text="",
      ),
    ) {
    Err(error) => return "repeat:\{error.kind()}"
    Ok(state) => state
  }
  proof_join([
    "active=\{proof_bool(started.active)}",
    "selection=\{(selected.selection.start)}-\{(selected.selection.end)}",
    "caretIn=\{proof_optional_int(selected.caret_in_preedit)}",
    "active=\{proof_bool(ended.active)}",
    "caret=\{(ended.caret_offset)}",
    "selection=\{(ended.selection.start)}-\{(ended.selection.end)}",
    "idempotent=\{proof_bool(repeated.revision == revision)}",
  ])
}

///|
fn[H : @ime.ImeCompositionHost] proof_dispose_check(host : H) -> String {
  let name = @ime.ImeCompositionHost::ime_host_name(host)
  let probe = @ime.ImeCompositionHost::ime_host_probe(host)
  let supported_before = @ime.ImeCompositionHost::ime_host_supported(host)
  let revision_before = @ime.ImeCompositionHost::ime_host_revision(host)
  @ime.ImeCompositionHost::ime_host_dispose(host)
  @ime.ImeCompositionHost::ime_host_dispose(host)
  let probe_after = @ime.ImeCompositionHost::ime_host_probe(host)
  let supported_after = @ime.ImeCompositionHost::ime_host_supported(host)
  let revision_after = @ime.ImeCompositionHost::ime_host_revision(host)
  let apply_kind = proof_error_kind(
    @ime.ImeCompositionHost::ime_host_apply(host, @ime.Start(revision_before)),
  )
  let reset_kind = proof_error_kind(
    @ime.ImeCompositionHost::ime_host_reset_document(
      host,
      "x",
      0,
      proof_range(0, 0),
      @ime.ImeLimits::default(),
    ),
  )
  proof_join([
    name,
    probe.availability.label(),
    proof_bool(supported_before),
    revision_before.to_string(),
    probe_after.availability.label(),
    proof_bool(supported_after),
    revision_after.to_string(),
    apply_kind,
    reset_kind,
  ])
}

///|
fn proof_dispose_expected(host_name_expected : String) -> String {
  proof_join([
    host_name_expected, "deterministic-seam", "true", "3", "disposed", "false", "3",
    "disposed", "disposed",
  ])
}

///|
fn[H : @ime.ImeCompositionHost] proof_platform(
  platform_name : String,
  host_name_expected : String,
  host : H,
  platform : Int32,
  selected_raw_code : Int32,
  end_raw_code : Int32,
) -> ProofPlatform {
  let checks : Array[ProofCheck] = []
  proof_check(
    checks,
    "availability",
    proof_availability_expected(host_name_expected),
    proof_availability_check(host),
  )
  proof_check(
    checks,
    "raw-and-geometry-errors",
    proof_raw_geometry_expected(),
    proof_raw_geometry_check(host, platform),
  )
  proof_check(
    checks,
    "start-update-commit",
    proof_start_update_commit_expected(),
    @engine.ime_scenario_start_update_commit(host),
  )
  proof_check(
    checks,
    "cancel-selection",
    proof_cancel_selection_expected(),
    @engine.ime_scenario_cancel_selection(host),
  )
  proof_check(
    checks,
    "consecutive-compositions",
    proof_consecutive_expected(),
    @engine.ime_scenario_consecutive_compositions(host),
  )
  proof_check(
    checks,
    "empty-preedit",
    proof_empty_preedit_expected(),
    @engine.ime_scenario_empty_preedit(host),
  )
  proof_check(
    checks,
    "caret-around-preedit",
    proof_caret_around_expected(),
    @engine.ime_scenario_caret_around_preedit(host),
  )
  proof_check(
    checks,
    "caret-selection-preedit",
    proof_caret_selection_expected(),
    @engine.ime_scenario_caret_selection_preedit(host),
  )
  proof_check(
    checks,
    "grapheme-bidi",
    proof_grapheme_bidi_expected(),
    @engine.ime_scenario_grapheme_bidi(host),
  )
  proof_check(
    checks,
    "anchor-geometry",
    proof_anchor_geometry_expected(),
    @engine.ime_scenario_anchor_geometry(host),
  )
  proof_check(
    checks,
    "anchor-screen-mapping",
    proof_anchor_screen_expected(platform),
    @engine.ime_scenario_anchor_screen_mapping(host, platform),
  )
  proof_check(
    checks,
    "errors-limits",
    proof_errors_limits_expected(),
    @engine.ime_scenario_errors_and_limits(host),
  )
  proof_check(
    checks,
    "serialization-diff",
    proof_serialization_expected(),
    @engine.ime_scenario_serialization_and_diff(host),
  )
  proof_check(
    checks,
    "raw-trace",
    proof_raw_trace_expected(),
    @engine.ime_scenario_raw_trace(host, platform),
  )
  proof_check(
    checks,
    "normalized-callbacks",
    proof_normalized_expected(),
    proof_normalized_check(host, selected_raw_code, end_raw_code),
  )
  proof_check(
    checks,
    "dispose",
    proof_dispose_expected(host_name_expected),
    proof_dispose_check(host),
  )
  { platform: platform_name, checks, }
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
      _ => builder.write_char(ch)
    }
  }
  builder.to_string()
}

///|
fn proof_write_string(builder : StringBuilder, value : String) -> Unit {
  builder.write_string("\"")
  builder.write_string(proof_json_escape(value))
  builder.write_string("\"")
}

///|
fn proof_totals(checks : Array[ProofCheck]) -> (Int32, Int32, Int32) {
  let mut passed = 0
  let mut failed = 0
  for check in checks {
    if check.passed {
      passed = passed + 1
    } else {
      failed = failed + 1
    }
  }
  (checks.length(), passed, failed)
}

///|
fn proof_report_json(platforms : Array[ProofPlatform]) -> String {
  let mut total_checks = 0
  let mut total_passed = 0
  let mut total_failed = 0
  for platform in platforms {
    let (checks, passed, failed) = proof_totals(platform.checks)
    total_checks = total_checks + checks
    total_passed = total_passed + passed
    total_failed = total_failed + failed
  }
  let builder = StringBuilder(capacity=32768)
  builder.write_string("{\"schemaVersion\":1,")
  builder.write_string("\"kind\":\"moui-sun-ime-hosts-proof\",")
  builder.write_string("\"suite\":\"tests/ime_hosts_proof\",")
  builder.write_string(
    "\"evidenceBoundary\":\"deterministic-host-engine-seam-not-native-ime-runtime-or-physical-desktop-L3\",",
  )
  builder.write_string("\"status\":")
  proof_write_string(
    builder,
    if total_failed == 0 && total_checks > 0 {
      "passed"
    } else {
      "failed"
    },
  )
  builder.write_string(",\"imeCompositionObserved\":false,")
  builder.write_string("\"candidateUiRenderingObserved\":false,")
  builder.write_string("\"physicalDesktopL3Observed\":false,")
  builder.write_string("\"totals\":{\"checks\":")
  builder.write_string(total_checks.to_string())
  builder.write_string(",\"passed\":")
  builder.write_string(total_passed.to_string())
  builder.write_string(",\"failed\":")
  builder.write_string(total_failed.to_string())
  builder.write_string(",\"platforms\":")
  builder.write_string(platforms.length().to_string())
  builder.write_string("},\"platforms\":[")
  for platform_index in 0..<platforms.length() {
    if platform_index > 0 {
      builder.write_string(",")
    }
    let platform = platforms[platform_index]
    let (checks, passed, failed) = proof_totals(platform.checks)
    builder.write_string("{\"platform\":")
    proof_write_string(builder, platform.platform)
    builder.write_string(",\"totals\":{\"checks\":")
    builder.write_string(checks.to_string())
    builder.write_string(",\"passed\":")
    builder.write_string(passed.to_string())
    builder.write_string(",\"failed\":")
    builder.write_string(failed.to_string())
    builder.write_string("},\"checks\":[")
    for check_index in 0..<platform.checks.length() {
      if check_index > 0 {
        builder.write_string(",")
      }
      let check = platform.checks[check_index]
      builder.write_string("{\"id\":")
      proof_write_string(builder, check.id)
      builder.write_string(",\"expected\":")
      proof_write_string(builder, check.expected)
      builder.write_string(",\"observed\":")
      proof_write_string(builder, check.observed)
      builder.write_string(",\"status\":")
      proof_write_string(builder, if check.passed { "pass" } else { "fail" })
      builder.write_string("}")
    }
    builder.write_string("]}")
  }
  builder.write_string("]}")
  builder.to_string()
}

///|
fn main {
  let out_dir = proof_out_dir(@env.args())
  proof_ensure_dir(out_dir)
  let macos_host = @macos.MacImeHost::deterministic()
  let windows_host = @windows.WindowsImeHost::deterministic()
  let linux_host = @linux.LinuxImeHost::deterministic()
  let platforms = [
    proof_platform(
      "macos",
      "macos-nstextinputclient",
      macos_host,
      @engine.macos_platform_code(),
      @engine.macos_raw_selected_range(),
      @engine.macos_raw_unmark_text(),
    ),
    proof_platform(
      "windows",
      "windows-imm32",
      windows_host,
      @engine.windows_platform_code(),
      0,
      @engine.windows_wm_ime_end_composition(),
    ),
    proof_platform(
      "linux",
      "linux-gtk-im-context",
      linux_host,
      @engine.linux_platform_code(),
      @engine.linux_raw_selected_range(),
      @engine.linux_raw_preedit_end(),
    ),
  ]
  let report = proof_report_json(platforms)
  @fs.write_string_to_file(out_dir + "/report.json", report)
  let mut checks = 0
  let mut passed = 0
  let mut failed = 0
  for platform in platforms {
    for check in platform.checks {
      checks = checks + 1
      if check.passed {
        passed = passed + 1
      } else {
        failed = failed + 1
        println(
          "  FAIL \{platform.platform}/\{check.id}: expected \{check.expected}; observed \{check.observed}",
        )
      }
    }
  }
  println(
    "ime hosts proof: \{checks} checks, \{passed} passed, \{failed} failed across \{platforms.length()} platforms -> \{out_dir}",
  )
  if failed != 0 {
    @sys.exit(1)
  }
}
