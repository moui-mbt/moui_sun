///|
/// Deterministic scripted scenarios shared by the cross-platform seam tests and
/// the host proof executable. Every scenario talks only to the portable
/// `ImeCompositionHost` trait and the shared pure-C host engine. No scenario
/// loads an OS input method, observes a composition session, renders a
/// candidate window, or claims physical-desktop L3 behavior.

///|
fn scenario_bool_text(value : Bool) -> String {
  if value {
    "true"
  } else {
    "false"
  }
}

///|
fn scenario_optional_int(value : Int32?) -> String {
  match value {
    None => "none"
    Some(number) => "some(\{number})"
  }
}

///|
pub fn ime_scenario_range(start : Int32, end : Int32) -> @core.TextRange {
  @core.TextRange::new(start~, end~)
}

///|
pub fn ime_scenario_rect(
  x : Double,
  y : Double,
  width : Double,
  height : Double,
) -> @core.Rect {
  @core.Rect::new(x~, y~, width~, height~)
}

///|
pub fn ime_scenario_summary(state : @ime.ImeSessionState) -> String {
  let summary = state.summary()
  [
    "rev=\{summary.revision}",
    "active=\{scenario_bool_text(summary.active)}",
    "committed=\{state.committed_text}",
    "display=\{state.display_text}",
    "caret=\{summary.caret_offset}",
    "selection=\{(summary.selection_start)}-\{(summary.selection_end)}",
    "target=\{(summary.composition_target_start)}-\{(summary.composition_target_end)}",
    "range=\{(summary.composition_start)}-\{(summary.composition_end)}",
    "preedit=\{summary.preedit_length}",
    "segments=\{summary.segment_count}",
    "caretIn=\{scenario_optional_int(summary.caret_in_preedit)}",
    "anchor=\{summary.anchor_status}",
    "visualCaret=\{summary.visual_caret_index}",
    "visualSelection=\{(summary.visual_selection_start)}-\{(summary.visual_selection_end)}",
  ].join(">")
}

///|
fn scenario_join(values : Array[String]) -> String {
  values.join(">")
}

///|
fn scenario_error(error : @ime.ImeHostError) -> String {
  "error:\{error.kind()}"
}

///|
fn[T] scenario_outcome(result : Result[T, @ime.ImeHostError]) -> String {
  match result {
    Ok(_) => "ok"
    Err(error) => scenario_error(error)
  }
}

///|
fn[H : @ime.ImeCompositionHost] scenario_reset(
  host : H,
  text : String,
  caret : Int32,
  start : Int32,
  end : Int32,
  limits : @ime.ImeLimits,
) -> Result[@ime.ImeSessionState, @ime.ImeHostError] {
  @ime.ImeCompositionHost::ime_host_reset_document(
    host,
    text,
    caret,
    ime_scenario_range(start, end),
    limits,
  )
}

///|
fn[H : @ime.ImeCompositionHost] scenario_run(
  host : H,
  commands : Array[@ime.ImeCommand],
) -> Result[Array[@ime.ImeSessionState], @ime.ImeHostError] {
  let states : Array[@ime.ImeSessionState] = []
  for command in commands {
    match @ime.ImeCompositionHost::ime_host_apply(host, command) {
      Err(error) => return Err(error)
      Ok(state) => states.push(state)
    }
  }
  Ok(states)
}

///|
fn scenario_update(
  revision : Int32,
  preedit : String,
  segments : Array[@ime.ImeSegment],
  caret_in_preedit : Int32?,
) -> @ime.ImeCommand {
  @ime.Update(
    @ime.ImeUpdateCommand::new(
      revision~,
      preedit~,
      segments~,
      caret_in_preedit~,
    ),
  )
}

///|
pub fn[H : @ime.ImeCompositionHost] ime_scenario_start_update_commit(
  host : H,
) -> String {
  match scenario_reset(host, "hello ", 6, 6, 6, @ime.ImeLimits::default()) {
    Err(error) => return scenario_error(error)
    Ok(_) => ()
  }
  match
    scenario_run(host, [
      @ime.Start(0),
      scenario_update(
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
      ),
      scenario_update(2, "moon", [@ime.ImeSegment::new(start=0, end=4)], None),
      @ime.Commit(3),
    ]) {
    Err(error) => scenario_error(error)
    Ok(states) => {
      let trace : Array[String] = []
      for state in states {
        trace.push(ime_scenario_summary(state))
      }
      scenario_join(trace)
    }
  }
}

///|
pub fn[H : @ime.ImeCompositionHost] ime_scenario_cancel_selection(
  host : H,
) -> String {
  match scenario_reset(host, "abcd", 2, 1, 3, @ime.ImeLimits::default()) {
    Err(error) => return scenario_error(error)
    Ok(_) => ()
  }
  match
    scenario_run(host, [
      @ime.Start(0),
      scenario_update(1, "XYZ", [], Some(1)),
      @ime.Cancel(2),
    ]) {
    Err(error) => scenario_error(error)
    Ok(states) => ime_scenario_summary(states[states.length() - 1])
  }
}

///|
pub fn[H : @ime.ImeCompositionHost] ime_scenario_consecutive_compositions(
  host : H,
) -> String {
  match scenario_reset(host, "ab", 1, 1, 1, @ime.ImeLimits::default()) {
    Err(error) => return scenario_error(error)
    Ok(_) => ()
  }
  match
    scenario_run(host, [
      @ime.Start(0),
      scenario_update(1, "X", [], None),
      @ime.Commit(2),
      @ime.Start(3),
      scenario_update(4, "YZ", [], Some(1)),
      @ime.Commit(5),
    ]) {
    Err(error) => scenario_error(error)
    Ok(states) =>
      scenario_join([
        ime_scenario_summary(states[2]),
        ime_scenario_summary(states[5]),
      ])
  }
}

///|
pub fn[H : @ime.ImeCompositionHost] ime_scenario_empty_preedit(
  host : H,
) -> String {
  match scenario_reset(host, "ab", 1, 1, 1, @ime.ImeLimits::default()) {
    Err(error) => return scenario_error(error)
    Ok(_) => ()
  }
  match
    scenario_run(host, [
      @ime.Start(0),
      scenario_update(1, "", [], Some(0)),
      @ime.Commit(2),
    ]) {
    Err(error) => scenario_error(error)
    Ok(states) =>
      scenario_join([
        ime_scenario_summary(states[1]),
        ime_scenario_summary(states[2]),
      ])
  }
}

///|
pub fn[H : @ime.ImeCompositionHost] ime_scenario_caret_around_preedit(
  host : H,
) -> String {
  match scenario_reset(host, "ab", 1, 1, 1, @ime.ImeLimits::default()) {
    Err(error) => return scenario_error(error)
    Ok(_) => ()
  }
  match
    scenario_run(host, [
      @ime.Start(0),
      scenario_update(1, "\u{65E5}\u{672C}", [], Some(1)),
      @ime.CaretRequest(@ime.ImeCaretRequest::new(revision=2, offset=0)),
      @ime.CaretRequest(@ime.ImeCaretRequest::new(revision=3, offset=2)),
      @ime.CaretRequest(@ime.ImeCaretRequest::new(revision=4, offset=4)),
    ]) {
    Err(error) => scenario_error(error)
    Ok(states) =>
      scenario_join([
        ime_scenario_summary(states[2]),
        ime_scenario_summary(states[3]),
        ime_scenario_summary(states[4]),
      ])
  }
}

///|
pub fn[H : @ime.ImeCompositionHost] ime_scenario_caret_selection_preedit(
  host : H,
) -> String {
  match scenario_reset(host, "ab", 1, 1, 1, @ime.ImeLimits::default()) {
    Err(error) => return scenario_error(error)
    Ok(_) => ()
  }
  match
    scenario_run(host, [
      @ime.Start(0),
      scenario_update(1, "\u{65E5}\u{672C}", [], Some(1)),
      @ime.SelectionRequest(
        @ime.ImeSelectionRequest::new(revision=2, start=3, end=1),
      ),
      @ime.SelectionRequest(
        @ime.ImeSelectionRequest::new(revision=3, start=0, end=4),
      ),
    ]) {
    Err(error) => scenario_error(error)
    Ok(states) =>
      scenario_join([
        ime_scenario_summary(states[2]),
        ime_scenario_summary(states[3]),
      ])
  }
}

///|
pub fn[H : @ime.ImeCompositionHost] ime_scenario_grapheme_bidi(
  host : H,
) -> String {
  let emoji_text = "a\u{1F469}\u{200D}\u{1F469}\u{200D}\u{1F467}\u{200D}\u{1F466}b"
  let emoji_state = match
    scenario_reset(host, emoji_text, 3, 3, 11, @ime.ImeLimits::default()) {
    Err(error) => return scenario_error(error)
    Ok(state) => state
  }
  let bidi_text = "ABC \u{05D0}e\u{0301}\u{0627}\u{0645} 123"
  let bidi_state = match
    scenario_reset(host, bidi_text, 8, 7, 9, @ime.ImeLimits::default()) {
    Err(error) => return scenario_error(error)
    Ok(state) => state
  }
  scenario_join([
    ime_scenario_summary(emoji_state),
    ime_scenario_summary(bidi_state),
    bidi_state.visual.visual_text,
  ])
}

///|
fn scenario_anchor_rect_text(state : @ime.ImeSessionState) -> String {
  match state.anchor.rect() {
    Some(rect) =>
      "\{(rect.origin.x)},\{(rect.origin.y)},\{(rect.size.width)},\{(rect.size.height)}"
    None => "none"
  }
}

///|
pub fn[H : @ime.ImeCompositionHost] ime_scenario_anchor_geometry(
  host : H,
) -> String {
  match scenario_reset(host, "abcd", 0, 0, 0, @ime.ImeLimits::default()) {
    Err(error) => return scenario_error(error)
    Ok(_) => ()
  }
  match
    scenario_run(host, [
      @ime.Start(0),
      @ime.AnchorRequest(
        @ime.ImeAnchorRequest::new(
          revision=1,
          geometry=@ime.ImeGeometry::unavailable(),
        ),
      ),
      @ime.AnchorRequest(
        @ime.ImeAnchorRequest::new(
          revision=2,
          geometry=@ime.ImeGeometry::new(
            Some(ime_scenario_rect(0.0, 0.0, 0.0, 2.0)),
            text="abcd",
          ),
        ),
      ),
      @ime.SelectionRequest(
        @ime.ImeSelectionRequest::new(revision=3, start=1, end=3),
      ),
      @ime.AnchorRequest(
        @ime.ImeAnchorRequest::new(
          revision=4,
          geometry=@ime.ImeGeometry::new(
            Some(ime_scenario_rect(0.0, 0.0, 1.0, 1.0)),
            selection_rects=[
              ime_scenario_rect(10.0, 20.0, 20.0, 18.0),
              ime_scenario_rect(30.0, 30.0, 40.0, 18.0),
            ],
            text="abcd",
          ),
        ),
      ),
    ]) {
    Err(error) => scenario_error(error)
    Ok(states) =>
      scenario_join([
        states[1].anchor.status_label(),
        states[2].anchor.status_label(),
        states[2].anchor.reason(),
        states[4].anchor.status_label(),
        scenario_anchor_rect_text(states[4]),
      ])
  }
}

///|
pub fn[H : @ime.ImeCompositionHost] ime_scenario_anchor_screen_mapping(
  host : H,
  platform : Int32,
) -> String {
  match scenario_reset(host, "abcd", 0, 0, 0, @ime.ImeLimits::default()) {
    Err(error) => return scenario_error(error)
    Ok(_) => ()
  }
  let states = match
    scenario_run(host, [
      @ime.Start(0),
      @ime.SelectionRequest(
        @ime.ImeSelectionRequest::new(revision=1, start=1, end=3),
      ),
      @ime.AnchorRequest(
        @ime.ImeAnchorRequest::new(
          revision=2,
          geometry=@ime.ImeGeometry::new(
            Some(ime_scenario_rect(0.0, 0.0, 1.0, 1.0)),
            selection_rects=[
              ime_scenario_rect(10.0, 20.0, 20.0, 18.0),
              ime_scenario_rect(30.0, 30.0, 40.0, 18.0),
            ],
            text="abcd",
          ),
        ),
      ),
    ]) {
    Err(error) => return scenario_error(error)
    Ok(states) => states
  }
  let rect = match states[2].anchor.rect() {
    Some(rect) => rect
    None => return "anchor-none"
  }
  let _ = platform
  match
    @ime.ImeCompositionHost::ime_host_set_surface_geometry(
      host, 100.0, 50.0, 720.0,
    ) {
    Err(error) => return scenario_error(error)
    Ok(_) => ()
  }
  match @ime.ImeCompositionHost::ime_host_anchor_to_screen(host, rect) {
    Err(error) => scenario_error(error)
    Ok(screen) =>
      "\{(screen.origin.x)},\{(screen.origin.y)},\{(screen.size.width)},\{(screen.size.height)}"
  }
}

///|
fn[T] scenario_expect_ok(
  result : Result[T, @ime.ImeHostError],
) -> @ime.ImeHostError? {
  match result {
    Ok(_) => None
    Err(error) => Some(error)
  }
}

///|
fn scenario_limited_limits() -> @ime.ImeLimits {
  @ime.ImeLimits::new(
    max_preedit_length=4,
    max_segment_count=1,
    max_buffer_length=6,
  )
}

///|
pub fn[H : @ime.ImeCompositionHost] ime_scenario_errors_and_limits(
  host : H,
) -> String {
  match scenario_reset(host, "abcd", 1, 1, 1, @ime.ImeLimits::default()) {
    Err(error) => return scenario_error(error)
    Ok(_) => ()
  }
  let inactive_update = scenario_outcome(
    @ime.ImeCompositionHost::ime_host_apply(
      host,
      scenario_update(0, "x", [], None),
    ),
  )
  match
    scenario_expect_ok(
      @ime.ImeCompositionHost::ime_host_apply(host, @ime.Start(0)),
    ) {
    Some(error) => return scenario_error(error)
    None => ()
  }
  let stale = scenario_outcome(
    @ime.ImeCompositionHost::ime_host_apply(host, @ime.Start(0)),
  )
  let already_active = scenario_outcome(
    @ime.ImeCompositionHost::ime_host_apply(host, @ime.Start(1)),
  )
  let invalid_range = scenario_outcome(
    @ime.ImeCompositionHost::ime_host_apply(
      host,
      @ime.CaretRequest(@ime.ImeCaretRequest::new(revision=1, offset=9)),
    ),
  )
  let invalid_segment = scenario_outcome(
    @ime.ImeCompositionHost::ime_host_apply(
      host,
      scenario_update(1, "x", [@ime.ImeSegment::new(start=2, end=1)], None),
    ),
  )
  match scenario_reset(host, "abcdef", 6, 6, 6, scenario_limited_limits()) {
    Err(error) => return scenario_error(error)
    Ok(_) => ()
  }
  match
    scenario_expect_ok(
      @ime.ImeCompositionHost::ime_host_apply(host, @ime.Start(0)),
    ) {
    Some(error) => return scenario_error(error)
    None => ()
  }
  let preedit_too_long = scenario_outcome(
    @ime.ImeCompositionHost::ime_host_apply(
      host,
      scenario_update(1, "abcde", [], None),
    ),
  )
  let too_many_segments = scenario_outcome(
    @ime.ImeCompositionHost::ime_host_apply(
      host,
      scenario_update(
        1,
        "x",
        [
          @ime.ImeSegment::new(start=0, end=1),
          @ime.ImeSegment::new(start=0, end=1),
        ],
        None,
      ),
    ),
  )
  let buffer_too_large = scenario_outcome(
    @ime.ImeCompositionHost::ime_host_apply(
      host,
      scenario_update(1, "x", [], None),
    ),
  )
  scenario_join([
    inactive_update, stale, already_active, invalid_range, invalid_segment, preedit_too_long,
    too_many_segments, buffer_too_large,
  ])
}

///|
pub fn[H : @ime.ImeCompositionHost] ime_scenario_serialization_and_diff(
  host : H,
) -> String {
  match scenario_reset(host, "ab", 1, 1, 1, @ime.ImeLimits::default()) {
    Err(error) => return scenario_error(error)
    Ok(_) => ()
  }
  match
    scenario_run(host, [
      @ime.Start(0),
      scenario_update(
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
      ),
    ]) {
    Err(error) => scenario_error(error)
    Ok(states) => {
      let diff = @ime.ImeStateDiff::between(states[0], states[1])
      scenario_join([states[1].to_report_json(), diff.to_json()])
    }
  }
}

///|
fn scenario_raw_codes(
  platform : Int32,
) -> (Int32, Int32, Int32, Int32, Int32, Int32, Int32, Int32, Int32, Int32) {
  if platform == macos_platform_code() {
    (
      macos_raw_marked_range(),
      macos_raw_set_marked_text(),
      0,
      macos_raw_unmark_text(),
      0,
      macos_raw_insert_text(),
      0,
      macos_raw_first_rect(),
      0,
      0,
    )
  } else if platform == windows_platform_code() {
    (
      windows_wm_ime_start_composition(),
      windows_wm_ime_composition(),
      windows_gcs_compstr(),
      windows_wm_ime_end_composition(),
      windows_flag_cancel(),
      windows_wm_ime_composition(),
      windows_gcs_resultstr(),
      windows_wm_ime_request(),
      windows_imr_candidatewindow(),
      0,
    )
  } else if platform == linux_platform_code() {
    (
      linux_raw_preedit_start(),
      linux_raw_preedit_changed(),
      0,
      linux_raw_cancel(),
      0,
      linux_raw_commit(),
      0,
      linux_raw_anchor(),
      0,
      0,
    )
  } else if platform == ios_platform_code() {
    (
      ios_raw_marked_range(),
      ios_raw_set_marked_text(),
      0,
      ios_raw_unmark_text(),
      0,
      ios_raw_insert_text(),
      0,
      ios_raw_first_rect(),
      0,
      0,
    )
  } else if platform == android_platform_code() {
    (
      android_raw_set_composing_text(),
      android_raw_set_composing_text(),
      0,
      android_raw_finish_composing_text(),
      android_flag_cancel(),
      android_raw_commit_text(),
      0,
      0,
      0,
      android_flag_composition_start(),
    )
  } else {
    (0, 0, 0, 0, 0, 0, 0, 0, 0, 0)
  }
}

///|
pub fn[H : @ime.ImeCompositionHost] ime_scenario_raw_trace(
  host : H,
  platform : Int32,
) -> String {
  let (
    start_code,
    update_code,
    update_flags,
    cancel_code,
    cancel_flags,
    commit_code,
    commit_flags,
    anchor_code,
    anchor_flags,
    start_flags,
  ) = scenario_raw_codes(platform)
  match scenario_reset(host, "hello ", 6, 6, 6, @ime.ImeLimits::default()) {
    Err(error) => return scenario_error(error)
    Ok(_) => ()
  }
  let start_state = match
    @ime.ImeCompositionHost::ime_host_ingest_raw_event(
      host,
      start_code,
      start_flags,
      "",
      None,
      None,
      None,
      [],
    ) {
    Err(error) => return scenario_error(error)
    Ok(state) => state
  }
  let _ = start_state
  let update_state = match
    @ime.ImeCompositionHost::ime_host_ingest_raw_event(
      host,
      update_code,
      update_flags,
      "ni",
      Some(2),
      None,
      None,
      [],
    ) {
    Err(error) => return scenario_error(error)
    Ok(state) => state
  }
  let _ = update_state
  let cancelled_state = match
    @ime.ImeCompositionHost::ime_host_ingest_raw_event(
      host,
      cancel_code,
      cancel_flags,
      "",
      None,
      None,
      None,
      [],
    ) {
    Err(error) => return scenario_error(error)
    Ok(state) => state
  }
  match
    @ime.ImeCompositionHost::ime_host_ingest_raw_event(
      host,
      start_code,
      start_flags,
      "",
      None,
      None,
      None,
      [],
    ) {
    Err(error) => return scenario_error(error)
    Ok(_) => ()
  }
  match
    @ime.ImeCompositionHost::ime_host_ingest_raw_event(
      host,
      update_code,
      update_flags,
      "yo",
      Some(1),
      None,
      None,
      [],
    ) {
    Err(error) => return scenario_error(error)
    Ok(_) => ()
  }
  let committed_state = match
    @ime.ImeCompositionHost::ime_host_ingest_raw_event(
      host,
      commit_code,
      commit_flags,
      "yo",
      None,
      None,
      None,
      [],
    ) {
    Err(error) => return scenario_error(error)
    Ok(state) => state
  }
  let anchored_state = if anchor_code == 0 {
    match
      @ime.ImeCompositionHost::ime_host_apply(
        host,
        @ime.AnchorRequest(
          @ime.ImeAnchorRequest::new(
            revision=committed_state.revision,
            geometry=@ime.ImeGeometry::unavailable(),
          ),
        ),
      ) {
      Err(error) => return scenario_error(error)
      Ok(state) => state
    }
  } else {
    match
      @ime.ImeCompositionHost::ime_host_ingest_raw_event(
        host,
        anchor_code,
        anchor_flags,
        "",
        None,
        None,
        None,
        [],
      ) {
      Err(error) => return scenario_error(error)
      Ok(state) => state
    }
  }
  scenario_join([
    ime_scenario_summary(cancelled_state),
    ime_scenario_summary(committed_state),
    ime_scenario_summary(anchored_state),
  ])
}
