///|
/// Deterministic Sun portable IME-core proof.
///
/// This command exercises the platform-independent ImeSession contract and
/// writes a byte-stable JSON report containing the required scripted traces.
/// It does not compile, link, probe, or observe any platform IME runtime.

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
  let mut out_dir = "artifacts/ime"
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
) -> @geometry.Rect {
  @geometry.Rect::new(x~, y~, width~, height~)
}

///|
fn proof_range(start : Int32, end : Int32) -> @geometry.TextRange {
  @geometry.TextRange::new(start~, end~)
}

///|
fn proof_session(
  text~ : String,
  caret_offset~ : Int32,
  selection~ : @geometry.TextRange,
) -> @ime.ImeSession {
  match @ime.ImeSession::with_document(text~, caret_offset~, selection~) {
    Ok(session) => session
    Err(error) => abort("proof session failed: \{error.message()}")
  }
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
fn proof_error_kind(error : @ime.ImeError) -> String {
  error.kind()
}

///|
fn proof_state_trace(state : @ime.ImeSessionState) -> String {
  let summary = state.summary()
  proof_join([
    "rev=\{summary.revision}",
    "active=\{proof_bool(summary.active)}",
    "committed=\{state.committed_text}",
    "display=\{state.display_text}",
    "caret=\{summary.caret_offset}",
    "selection=\{(summary.selection_start)}-\{(summary.selection_end)}",
    "target=\{(summary.composition_target_start)}-\{(summary.composition_target_end)}",
    "range=\{(summary.composition_start)}-\{(summary.composition_end)}",
    "preedit=\{summary.preedit_length}",
    "segments=\{summary.segment_count}",
    "caretIn=\{proof_optional_int(summary.caret_in_preedit)}",
    "anchor=\{summary.anchor_status}",
    "visualCaret=\{summary.visual_caret_index}",
    "visualSelection=\{(summary.visual_selection_start)}-\{(summary.visual_selection_end)}",
  ])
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
fn proof_trace_start_update_commit() -> String {
  let session = proof_session(
    text="hello ",
    caret_offset=6,
    selection=proof_range(6, 6),
  )
  let start = match session.apply(@ime.Start(0)) {
    Ok(state) => state
    Err(error) => abort("trace start failed: \{error.message()}")
  }
  let updated = match
    session.update_preedit(
      1,
      "world",
      [
        @ime.ImeSegment::new(
          start=0,
          end=5,
          style=@ime.ImeSegmentStyle::Underline,
        ),
      ],
      Some(2),
    ) {
    Ok(state) => state
    Err(error) => abort("trace update failed: \{error.message()}")
  }
  let replaced = match
    session.update_preedit(
      2,
      "moon",
      [@ime.ImeSegment::new(start=0, end=4)],
      None,
    ) {
    Ok(state) => state
    Err(error) => abort("trace replacement failed: \{error.message()}")
  }
  let committed = match session.commit_composition(3) {
    Ok(state) => state
    Err(error) => abort("trace commit failed: \{error.message()}")
  }
  proof_join([
    proof_state_trace(start),
    proof_state_trace(updated),
    proof_state_trace(replaced),
    proof_state_trace(committed),
  ])
}

///|
fn proof_trace_cancel_selection() -> String {
  let session = proof_session(
    text="abcd",
    caret_offset=2,
    selection=proof_range(1, 3),
  )
  let _ = match session.apply(@ime.Start(0)) {
    Ok(state) => state
    Err(error) => abort("cancel trace start failed: \{error.message()}")
  }
  let _ = match session.update_preedit(1, "XYZ", [], Some(1)) {
    Ok(state) => state
    Err(error) => abort("cancel trace update failed: \{error.message()}")
  }
  let cancelled = match session.cancel_composition(2) {
    Ok(state) => state
    Err(error) => abort("cancel trace cancel failed: \{error.message()}")
  }
  proof_state_trace(cancelled)
}

///|
fn proof_trace_consecutive_compositions() -> String {
  let session = proof_session(
    text="ab",
    caret_offset=1,
    selection=proof_range(1, 1),
  )
  let _ = match session.apply(@ime.Start(0)) {
    Ok(state) => state
    Err(error) => abort("consecutive start 1 failed: \{error.message()}")
  }
  let _ = match session.update_preedit(1, "X", [], None) {
    Ok(state) => state
    Err(error) => abort("consecutive update 1 failed: \{error.message()}")
  }
  let first_commit = match session.commit_composition(2) {
    Ok(state) => state
    Err(error) => abort("consecutive commit 1 failed: \{error.message()}")
  }
  let _ = match session.apply(@ime.Start(3)) {
    Ok(state) => state
    Err(error) => abort("consecutive start 2 failed: \{error.message()}")
  }
  let _ = match session.update_preedit(4, "YZ", [], Some(1)) {
    Ok(state) => state
    Err(error) => abort("consecutive update 2 failed: \{error.message()}")
  }
  let second_commit = match session.commit_composition(5) {
    Ok(state) => state
    Err(error) => abort("consecutive commit 2 failed: \{error.message()}")
  }
  proof_join([proof_state_trace(first_commit), proof_state_trace(second_commit)])
}

///|
fn proof_trace_empty_preedit() -> String {
  let session = proof_session(
    text="ab",
    caret_offset=1,
    selection=proof_range(1, 1),
  )
  let _ = match session.apply(@ime.Start(0)) {
    Ok(state) => state
    Err(error) => abort("empty preedit start failed: \{error.message()}")
  }
  let empty = match session.update_preedit(1, "", [], Some(0)) {
    Ok(state) => state
    Err(error) => abort("empty preedit update failed: \{error.message()}")
  }
  let committed = match session.commit_composition(2) {
    Ok(state) => state
    Err(error) => abort("empty preedit commit failed: \{error.message()}")
  }
  proof_join([proof_state_trace(empty), proof_state_trace(committed)])
}

///|
fn proof_trace_caret_around_preedit() -> String {
  let session = proof_session(
    text="ab",
    caret_offset=1,
    selection=proof_range(1, 1),
  )
  let _ = match session.apply(@ime.Start(0)) {
    Ok(state) => state
    Err(error) => abort("caret trace start failed: \{error.message()}")
  }
  let _ = match session.update_preedit(1, "\u{65E5}\u{672C}", [], Some(1)) {
    Ok(state) => state
    Err(error) => abort("caret trace update failed: \{error.message()}")
  }
  let before = match session.request_caret(2, 0) {
    Ok(state) => state
    Err(error) => abort("caret trace before failed: \{error.message()}")
  }
  let inside = match session.request_caret(3, 2) {
    Ok(state) => state
    Err(error) => abort("caret trace inside failed: \{error.message()}")
  }
  let after = match session.request_caret(4, 4) {
    Ok(state) => state
    Err(error) => abort("caret trace after failed: \{error.message()}")
  }
  proof_join([
    proof_state_trace(before),
    proof_state_trace(inside),
    proof_state_trace(after),
  ])
}

///|
fn proof_trace_grapheme_and_bidi() -> String {
  let emoji = proof_session(
    text="a\u{1F469}\u{200D}\u{1F469}\u{200D}\u{1F467}\u{200D}\u{1F466}b",
    caret_offset=3,
    selection=proof_range(3, 11),
  )
  let emoji_state = emoji.state()
  let bidi = proof_session(
    text="ABC \u{05D0}e\u{0301}\u{0627}\u{0645} 123",
    caret_offset=8,
    selection=proof_range(7, 9),
  )
  let bidi_state = bidi.state()
  proof_join([
    proof_state_trace(emoji_state),
    proof_state_trace(bidi_state),
    bidi_state.visual.visual_text,
  ])
}

///|
fn proof_trace_anchor() -> String {
  let session = proof_session(
    text="abcd",
    caret_offset=0,
    selection=proof_range(0, 0),
  )
  let _ = match session.apply(@ime.Start(0)) {
    Ok(state) => state
    Err(error) => abort("anchor trace start failed: \{error.message()}")
  }
  let absent = match
    session.request_anchor(1, @ime.ImeGeometry::unavailable()) {
    Ok(state) => state
    Err(error) => abort("anchor trace absent failed: \{error.message()}")
  }
  let invalid = match
    session.request_anchor(
      2,
      @ime.ImeGeometry::new(Some(proof_rect(0.0, 0.0, 0.0, 2.0)), text="abcd"),
    ) {
    Ok(state) => state
    Err(error) => abort("anchor trace invalid failed: \{error.message()}")
  }
  let _ = match session.request_selection(3, 1, 3) {
    Ok(state) => state
    Err(error) => abort("anchor trace selection failed: \{error.message()}")
  }
  let present = match
    session.request_anchor(
      4,
      @ime.ImeGeometry::new(
        Some(proof_rect(0.0, 0.0, 1.0, 1.0)),
        selection_rects=[
          proof_rect(10.0, 20.0, 20.0, 18.0),
          proof_rect(30.0, 30.0, 40.0, 18.0),
        ],
        text="abcd",
      ),
    ) {
    Ok(state) => state
    Err(error) => abort("anchor trace present failed: \{error.message()}")
  }
  let present_rect = match present.anchor.rect() {
    Some(rect) =>
      "\{(rect.origin.x)},\{(rect.origin.y)},\{(rect.size.width)},\{(rect.size.height)}"
    None => "none"
  }
  proof_join([
    absent.anchor.status_label(),
    invalid.anchor.status_label(),
    invalid.anchor.reason(),
    present.anchor.status_label(),
    present_rect,
  ])
}

///|
fn proof_trace_errors_and_limits() -> String {
  let session = proof_session(
    text="abcd",
    caret_offset=1,
    selection=proof_range(1, 1),
  )
  let inactive_update = match
    session.apply(
      @ime.Update(@ime.ImeUpdateCommand::new(revision=0, preedit="x")),
    ) {
    Err(error) => proof_error_kind(error)
    Ok(_) => "ok"
  }
  let _ = match session.apply(@ime.Start(0)) {
    Ok(state) => state
    Err(error) => abort("error trace start failed: \{error.message()}")
  }
  let stale = match session.apply(@ime.Start(0)) {
    Err(error) => proof_error_kind(error)
    Ok(_) => "ok"
  }
  let already_active = match session.apply(@ime.Start(1)) {
    Err(error) => proof_error_kind(error)
    Ok(_) => "ok"
  }
  let invalid_range = match session.request_caret(1, 9) {
    Err(error) => proof_error_kind(error)
    Ok(_) => "ok"
  }
  let invalid_segment = match
    session.update_preedit(1, "x", [@ime.ImeSegment::new(start=2, end=1)], None) {
    Err(error) => proof_error_kind(error)
    Ok(_) => "ok"
  }
  let limited = match
    @ime.ImeSession::with_document(
      text="abcdef",
      caret_offset=6,
      selection=proof_range(6, 6),
      limits=@ime.ImeLimits::new(
        max_preedit_length=4,
        max_segment_count=1,
        max_buffer_length=6,
      ),
    ) {
    Ok(limited) => limited
    Err(error) => abort("limited proof session failed: \{error.message()}")
  }
  let _ = match limited.apply(@ime.Start(0)) {
    Ok(state) => state
    Err(error) => abort("limited proof start failed: \{error.message()}")
  }
  let preedit_too_long = match limited.update_preedit(1, "abcde", [], None) {
    Err(error) => proof_error_kind(error)
    Ok(_) => "ok"
  }
  let too_many_segments = match
    limited.update_preedit(
      1,
      "x",
      [
        @ime.ImeSegment::new(start=0, end=1),
        @ime.ImeSegment::new(start=0, end=1),
      ],
      None,
    ) {
    Err(error) => proof_error_kind(error)
    Ok(_) => "ok"
  }
  let buffer_too_large = match limited.update_preedit(1, "x", [], None) {
    Err(error) => proof_error_kind(error)
    Ok(_) => "ok"
  }
  proof_join([
    inactive_update, stale, already_active, invalid_range, invalid_segment, preedit_too_long,
    too_many_segments, buffer_too_large,
  ])
}

///|
fn proof_trace_serialization_and_diff() -> String {
  let session = proof_session(
    text="ab",
    caret_offset=1,
    selection=proof_range(1, 1),
  )
  let started = match session.apply(@ime.Start(0)) {
    Ok(state) => state
    Err(error) => abort("serialization start failed: \{error.message()}")
  }
  let updated = match
    session.update_preedit(
      1,
      "\u{65E5}",
      [
        @ime.ImeSegment::new(
          start=0,
          end=1,
          style=@ime.ImeSegmentStyle::Highlight,
        ),
      ],
      Some(1),
    ) {
    Ok(state) => state
    Err(error) => abort("serialization update failed: \{error.message()}")
  }
  let diff = @ime.ImeStateDiff::between(started, updated)
  proof_join([updated.to_report_json(), diff.to_json()])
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
fn proof_report_json(
  checks : Array[ProofCheck],
  traces : Array[(String, String)],
) -> String {
  let mut passed = 0
  for check in checks {
    if check.passed {
      passed = passed + 1
    }
  }
  let builder = StringBuilder(capacity=16384)
  builder.write_string("{\"schemaVersion\":1,")
  builder.write_string("\"kind\":\"moui-sun-ime-core-proof\",")
  builder.write_string("\"suite\":\"tests/ime_proof\",")
  builder.write_string(
    "\"evidenceBoundary\":\"portable-ime-core-deterministic-not-platform-runtime-observation\",",
  )
  builder.write_string("\"status\":")
  proof_write_string(
    builder,
    if passed == checks.length() {
      "passed"
    } else {
      "failed"
    },
  )
  builder.write_string(",\"totals\":{\"checks\":")
  builder.write_string(checks.length().to_string())
  builder.write_string(",\"passed\":")
  builder.write_string(passed.to_string())
  builder.write_string(",\"failed\":")
  builder.write_string((checks.length() - passed).to_string())
  builder.write_string(
    "},\"imeCompositionObserved\":false,\"candidateUiRenderingObserved\":false,\"physicalDesktopL3Observed\":false,\"checks\":[",
  )
  for index in 0..<checks.length() {
    if index > 0 {
      builder.write_string(",")
    }
    let check = checks[index]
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
  builder.write_string("],\"traces\":[")
  for index in 0..<traces.length() {
    if index > 0 {
      builder.write_string(",")
    }
    builder.write_string("{\"id\":")
    proof_write_string(builder, traces[index].0)
    builder.write_string(",\"output\":")
    proof_write_string(builder, traces[index].1)
    builder.write_string("}")
  }
  builder.write_string("]}")
  builder.to_string()
}

///|
fn main {
  let out_dir = proof_out_dir(@env.args())
  proof_ensure_dir(out_dir)
  let checks : Array[ProofCheck] = []
  let traces : Array[(String, String)] = [
    ("start-update-commit", proof_trace_start_update_commit()),
    ("cancel-selection", proof_trace_cancel_selection()),
    ("consecutive-compositions", proof_trace_consecutive_compositions()),
    ("empty-preedit", proof_trace_empty_preedit()),
    ("caret-around-preedit", proof_trace_caret_around_preedit()),
    ("grapheme-and-bidi", proof_trace_grapheme_and_bidi()),
    ("anchor", proof_trace_anchor()),
    ("errors-and-limits", proof_trace_errors_and_limits()),
    ("serialization-and-diff", proof_trace_serialization_and_diff()),
  ]
  let expected : Array[(String, String)] = [
    (
      "start-update-commit",
      "rev=1>active=true>committed=hello >display=hello >caret=6>selection=6-6>target=6-6>range=6-6>preedit=0>segments=0>caretIn=some(0)>anchor=absent>visualCaret=5>visualSelection=5-5" +
      ">rev=2>active=true>committed=hello >display=hello world>caret=8>selection=8-8>target=6-6>range=6-11>preedit=5>segments=1>caretIn=some(2)>anchor=absent>visualCaret=8>visualSelection=8-8" +
      ">rev=3>active=true>committed=hello >display=hello moon>caret=10>selection=10-10>target=6-6>range=6-10>preedit=4>segments=1>caretIn=none>anchor=absent>visualCaret=9>visualSelection=9-9" +
      ">rev=4>active=false>committed=hello moon>display=hello moon>caret=10>selection=10-10>target=10-10>range=10-10>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=9>visualSelection=9-9",
    ),
    (
      "cancel-selection", "rev=3>active=false>committed=abcd>display=abcd>caret=2>selection=1-3>target=1-3>range=2-2>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=2>visualSelection=1-2",
    ),
    (
      "consecutive-compositions",
      "rev=3>active=false>committed=aXb>display=aXb>caret=2>selection=2-2>target=2-2>range=2-2>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=2>visualSelection=2-2" +
      ">rev=6>active=false>committed=aXYZb>display=aXYZb>caret=4>selection=4-4>target=4-4>range=4-4>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=4>visualSelection=4-4",
    ),
    (
      "empty-preedit",
      "rev=2>active=true>committed=ab>display=ab>caret=1>selection=1-1>target=1-1>range=1-1>preedit=0>segments=0>caretIn=some(0)>anchor=absent>visualCaret=1>visualSelection=1-1" +
      ">rev=3>active=false>committed=ab>display=ab>caret=1>selection=1-1>target=1-1>range=1-1>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=1>visualSelection=1-1",
    ),
    (
      "caret-around-preedit",
      "rev=3>active=true>committed=ab>display=a\u{65E5}\u{672C}b>caret=0>selection=0-0>target=1-1>range=1-3>preedit=2>segments=0>caretIn=none>anchor=absent>visualCaret=0>visualSelection=0-0" +
      ">rev=4>active=true>committed=ab>display=a\u{65E5}\u{672C}b>caret=2>selection=2-2>target=1-1>range=1-3>preedit=2>segments=0>caretIn=some(1)>anchor=absent>visualCaret=2>visualSelection=2-2" +
      ">rev=5>active=true>committed=ab>display=a\u{65E5}\u{672C}b>caret=4>selection=4-4>target=1-1>range=1-3>preedit=2>segments=0>caretIn=none>anchor=absent>visualCaret=3>visualSelection=3-3",
    ),
    (
      "grapheme-and-bidi",
      "rev=0>active=false>committed=a\u{1F469}\u{200D}\u{1F469}\u{200D}\u{1F467}\u{200D}\u{1F466}b>display=a\u{1F469}\u{200D}\u{1F469}\u{200D}\u{1F467}\u{200D}\u{1F466}b>caret=1>selection=1-12>target=1-12>range=1-1>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=1>visualSelection=1-1" +
      ">rev=0>active=false>committed=ABC \u{05D0}e\u{0301}\u{0627}\u{0645} 123>display=ABC \u{05D0}e\u{0301}\u{0627}\u{0645} 123>caret=8>selection=7-9>target=7-9>range=8-8>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=6>visualSelection=6-7" +
      ">ABC \u{05D0}e\u{0301}\u{0645}\u{0627} 123",
    ),
    (
      "anchor", "absent>invalid>geometry contains a non-finite or non-positive rectangle>present>10,20,60,28",
    ),
    (
      "errors-and-limits", "inactive-composition>stale-revision>already-active>invalid-range>invalid-segment-range>preedit-too-long>too-many-segments>buffer-too-large",
    ),
    (
      "serialization-and-diff",
      "{\"kind\":\"moui-sun-ime-core-state\",\"schemaVersion\":1,\"state\":{\"revision\":2,\"committedText\":\"ab\",\"displayText\":\"a\u{65E5}b\",\"caretOffset\":2,\"selection\":{\"start\":2,\"end\":2},\"active\":true,\"compositionTarget\":{\"start\":1,\"end\":1},\"compositionRange\":{\"start\":1,\"end\":2},\"preedit\":\"\u{65E5}\",\"segments\":[{\"start\":0,\"end\":1,\"style\":\"highlight\"}],\"caretInPreedit\":1,\"anchor\":{\"status\":\"absent\",\"reason\":\"no renderer geometry supplied\"},\"visual\":{\"visualText\":\"a\u{65E5}b\",\"caretVisualIndex\":2,\"selectionVisualStart\":2,\"selectionVisualEnd\":2,\"baseDirection\":\"ltr\",\"visualOrderDiffers\":false}}}" +
      ">{\"fromRevision\":1,\"toRevision\":2,\"changed\":true,\"textChanged\":true,\"caretChanged\":true,\"selectionChanged\":true,\"compositionChanged\":true,\"preeditChanged\":true,\"segmentsChanged\":true,\"anchorChanged\":false,\"visualChanged\":true}",
    ),
  ]
  for index in 0..<traces.length() {
    proof_check(checks, traces[index].0, expected[index].1, traces[index].1)
  }
  let report = proof_report_json(checks, traces)
  @fs.write_string_to_file(out_dir + "/report.json", report)
  let mut passed = 0
  for check in checks {
    if check.passed {
      passed = passed + 1
    }
  }
  println(
    "ime core proof: \{checks.length()} checks, \{passed} passed, \{checks.length() - passed} failed -> \{out_dir}",
  )
  if passed != checks.length() {
    for check in checks {
      if !check.passed {
        println(
          "  FAIL \{check.id}: expected \{check.expected}; observed \{check.observed}",
        )
      }
    }
    @sys.exit(1)
  }
}
