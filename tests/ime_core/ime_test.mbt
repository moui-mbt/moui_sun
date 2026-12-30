///|
fn ime_test_range(start : Int32, end : Int32) -> @geometry.TextRange {
  @geometry.TextRange::new(start~, end~)
}

///|
fn ime_test_session(
  text~ : String,
  caret_offset~ : Int32,
  selection~ : @geometry.TextRange,
) -> @ime.ImeSession {
  match @ime.ImeSession::with_document(text~, caret_offset~, selection~) {
    Ok(session) => session
    Err(error) => abort("failed to create IME test session: \{error.message()}")
  }
}

///|
fn ime_test_rect(
  x : Double,
  y : Double,
  width : Double,
  height : Double,
) -> @geometry.Rect {
  @geometry.Rect::new(x~, y~, width~, height~)
}

///|
test "start update commit and consecutive compositions" {
  let session = ime_test_session(
    text="hello ",
    caret_offset=6,
    selection=ime_test_range(6, 6),
  )
  assert_eq(session.revision(), 0)
  let started = match session.apply(@ime.Start(0)) {
    Ok(state) => state
    Err(error) => abort("start failed: \{error.message()}")
  }
  assert_eq(started.revision, 1)
  assert_true(started.active)
  assert_eq(started.composition_target, ime_test_range(6, 6))
  assert_eq(started.caret_offset, 6)
  assert_eq(started.preedit, "")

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
    Err(error) => abort("update failed: \{error.message()}")
  }
  assert_eq(updated.revision, 2)
  assert_eq(updated.display_text, "hello world")
  assert_eq(updated.preedit, "world")
  assert_eq(updated.composition_range, ime_test_range(6, 11))
  assert_eq(updated.caret_in_preedit, Some(2))
  assert_eq(updated.segments.length(), 1)
  assert_eq(updated.anchor.status_label(), "absent")

  let replaced = match
    session.update_preedit(
      2,
      "moon",
      [@ime.ImeSegment::new(start=0, end=4)],
      None,
    ) {
    Ok(state) => state
    Err(error) => abort("replacement update failed: \{error.message()}")
  }
  assert_eq(replaced.display_text, "hello moon")
  assert_eq(replaced.composition_target, ime_test_range(6, 6))
  assert_eq(replaced.caret_offset, 10)
  assert_eq(replaced.caret_in_preedit, None)

  let committed = match session.commit_composition(3) {
    Ok(state) => state
    Err(error) => abort("commit failed: \{error.message()}")
  }
  assert_eq(committed.revision, 4)
  assert_false(committed.active)
  assert_eq(committed.committed_text, "hello moon")
  assert_eq(committed.display_text, "hello moon")
  assert_eq(committed.caret_offset, 10)
  assert_eq(committed.selection, ime_test_range(10, 10))

  let second_started = match session.apply(@ime.Start(4)) {
    Ok(state) => state
    Err(error) => abort("consecutive start failed: \{error.message()}")
  }
  assert_eq(second_started.composition_target, ime_test_range(10, 10))
  let second_updated = match session.update_preedit(5, "\u{05D0}", [], None) {
    Ok(state) => state
    Err(error) => abort("consecutive update failed: \{error.message()}")
  }
  assert_eq(second_updated.display_text, "hello moon\u{05D0}")
  let second_committed = match session.commit_composition(6) {
    Ok(state) => state
    Err(error) => abort("consecutive commit failed: \{error.message()}")
  }
  assert_eq(second_committed.committed_text, "hello moon\u{05D0}")
  assert_eq(second_committed.caret_offset, 11)
}

///|
test "composition over selection restores original state on cancel" {
  let session = ime_test_session(
    text="abcd",
    caret_offset=2,
    selection=ime_test_range(1, 3),
  )
  let started = match session.apply(@ime.Start(0)) {
    Ok(state) => state
    Err(error) => abort("start failed: \{error.message()}")
  }
  assert_eq(started.composition_target, ime_test_range(1, 3))
  assert_eq(started.display_text, "ad")
  assert_eq(started.caret_offset, 1)

  let updated = match session.update_preedit(1, "XYZ", [], Some(1)) {
    Ok(state) => state
    Err(error) => abort("update failed: \{error.message()}")
  }
  assert_eq(updated.display_text, "aXYZd")
  assert_eq(updated.composition_range, ime_test_range(1, 4))
  assert_eq(updated.caret_offset, 2)
  assert_eq(updated.caret_in_preedit, Some(1))

  let cancelled = match session.cancel_composition(2) {
    Ok(state) => state
    Err(error) => abort("cancel failed: \{error.message()}")
  }
  assert_eq(cancelled.revision, 3)
  assert_false(cancelled.active)
  assert_eq(cancelled.committed_text, "abcd")
  assert_eq(cancelled.display_text, "abcd")
  assert_eq(cancelled.caret_offset, 2)
  assert_eq(cancelled.selection, ime_test_range(1, 3))
  assert_eq(cancelled.preedit, "")
}

///|
test "empty preedit and caret selection behavior inside and around preedit" {
  let session = ime_test_session(
    text="ab",
    caret_offset=1,
    selection=ime_test_range(1, 1),
  )
  let _ = match session.apply(@ime.Start(0)) {
    Ok(state) => state
    Err(error) => abort("start failed: \{error.message()}")
  }
  let empty = match session.update_preedit(1, "", [], Some(0)) {
    Ok(state) => state
    Err(error) => abort("empty update failed: \{error.message()}")
  }
  assert_eq(empty.display_text, "ab")
  assert_eq(empty.composition_range, ime_test_range(1, 1))
  assert_eq(empty.caret_offset, 1)

  let with_preedit = match
    session.update_preedit(2, "\u{65E5}\u{672C}", [], Some(1)) {
    Ok(state) => state
    Err(error) => abort("preedit update failed: \{error.message()}")
  }
  assert_eq(with_preedit.display_text, "a\u{65E5}\u{672C}b")
  assert_eq(with_preedit.composition_range, ime_test_range(1, 3))
  assert_eq(with_preedit.caret_offset, 2)
  assert_eq(with_preedit.caret_in_preedit, Some(1))

  let before = match session.request_caret(3, 0) {
    Ok(state) => state
    Err(error) => abort("caret before preedit failed: \{error.message()}")
  }
  assert_eq(before.caret_offset, 0)
  assert_eq(before.caret_in_preedit, None)

  let at_end = match session.request_caret(4, 3) {
    Ok(state) => state
    Err(error) => abort("caret at preedit end failed: \{error.message()}")
  }
  assert_eq(at_end.caret_offset, 3)
  assert_eq(at_end.caret_in_preedit, Some(2))

  let after = match session.request_caret(5, 4) {
    Ok(state) => state
    Err(error) => abort("caret after preedit failed: \{error.message()}")
  }
  assert_eq(after.caret_offset, 4)
  assert_eq(after.caret_in_preedit, None)

  let selection_inside = match session.request_selection(6, 3, 1) {
    Ok(state) => state
    Err(error) => abort("selection inside preedit failed: \{error.message()}")
  }
  assert_eq(selection_inside.selection, ime_test_range(1, 3))
  assert_eq(selection_inside.caret_offset, 1)
  assert_eq(selection_inside.caret_in_preedit, Some(0))

  let selection_around = match session.request_selection(7, 0, 4) {
    Ok(state) => state
    Err(error) => abort("selection around preedit failed: \{error.message()}")
  }
  assert_eq(selection_around.selection, ime_test_range(0, 4))
  assert_eq(selection_around.caret_offset, 0)
  assert_eq(selection_around.caret_in_preedit, None)
}

///|
test "grapheme clusters and bidi edges snap deterministically" {
  let combining = ime_test_session(
    text="e\u{0301}x",
    caret_offset=0,
    selection=ime_test_range(0, 0),
  )
  let _ = match combining.apply(@ime.Start(0)) {
    Ok(state) => state
    Err(error) => abort("start failed: \{error.message()}")
  }
  let _ = match combining.update_preedit(1, "", [], None) {
    Ok(state) => state
    Err(error) => abort("update failed: \{error.message()}")
  }
  let combining_caret = match combining.request_caret(2, 1) {
    Ok(state) => state
    Err(error) => abort("combining caret failed: \{error.message()}")
  }
  assert_eq(combining_caret.caret_offset, 0)
  let combining_end = match combining.request_caret(3, 2) {
    Ok(state) => state
    Err(error) => abort("combining end caret failed: \{error.message()}")
  }
  assert_eq(combining_end.caret_offset, 2)

  let emoji = ime_test_session(
    text="a\u{1F469}\u{200D}\u{1F469}\u{200D}\u{1F467}\u{200D}\u{1F466}b",
    caret_offset=0,
    selection=ime_test_range(0, 0),
  )
  let emoji_length = emoji.state().display_text.length()
  assert_eq(emoji_length, 13)
  let emoji_selection = match emoji.request_selection(0, 3, 11) {
    Ok(state) => state
    Err(error) => abort("emoji selection failed: \{error.message()}")
  }
  assert_eq(emoji_selection.selection, ime_test_range(1, 12))

  let bidi = ime_test_session(
    text="ABC \u{05D0}e\u{0301}\u{0627}\u{0645} 123",
    caret_offset=8,
    selection=ime_test_range(7, 9),
  )
  let bidi_state = bidi.state()
  assert_eq(
    bidi_state.visual.visual_text,
    "ABC \u{05D0}e\u{0301}\u{0645}\u{0627} 123",
  )
  assert_false(bidi_state.visual.visual_order_differs)
  assert_eq(bidi_state.visual.caret_visual_index, 6)
  assert_eq(bidi_state.visual.selection_visual_start, 6)
  assert_eq(bidi_state.visual.selection_visual_end, 7)
}

///|
test "anchors are typed absent, invalid, caret, selection union, and layout-derived" {
  let session = ime_test_session(
    text="abcd",
    caret_offset=0,
    selection=ime_test_range(0, 0),
  )
  let started = match session.apply(@ime.Start(0)) {
    Ok(state) => state
    Err(error) => abort("start failed: \{error.message()}")
  }
  assert_eq(started.anchor.status_label(), "absent")
  assert_eq(started.anchor.rect(), None)

  let absent = match
    session.request_anchor(1, @ime.ImeGeometry::unavailable()) {
    Ok(state) => state
    Err(error) => abort("absent anchor failed: \{error.message()}")
  }
  assert_eq(absent.revision, 2)
  assert_eq(absent.anchor.status_label(), "absent")
  assert_eq(absent.anchor.reason(), "no renderer geometry supplied")

  let mismatched = match
    session.request_anchor(
      2,
      @ime.ImeGeometry::new(
        Some(ime_test_rect(10.0, 20.0, 2.0, 18.0)),
        text="wrong",
      ),
    ) {
    Ok(state) => state
    Err(error) => abort("mismatched anchor failed: \{error.message()}")
  }
  assert_eq(mismatched.anchor.status_label(), "invalid")
  assert_eq(mismatched.anchor.rect(), None)
  assert_eq(
    mismatched.anchor.reason(),
    "geometry text does not match current display text",
  )

  let malformed = match
    session.request_anchor(
      3,
      @ime.ImeGeometry::new(
        Some(ime_test_rect(0.0, 0.0, 0.0, 2.0)),
        text="abcd",
      ),
    ) {
    Ok(state) => state
    Err(error) => abort("malformed anchor failed: \{error.message()}")
  }
  assert_eq(malformed.anchor.status_label(), "invalid")
  assert_eq(
    malformed.anchor.reason(),
    "geometry contains a non-finite or non-positive rectangle",
  )

  let caret_anchor = match
    session.request_anchor(
      4,
      @ime.ImeGeometry::new(
        Some(ime_test_rect(12.0, 20.0, 2.0, 18.0)),
        text="abcd",
      ),
    ) {
    Ok(state) => state
    Err(error) => abort("caret anchor failed: \{error.message()}")
  }
  assert_eq(caret_anchor.anchor.status_label(), "present")
  assert_eq(
    caret_anchor.anchor.rect(),
    Some(ime_test_rect(12.0, 20.0, 2.0, 18.0)),
  )

  let selection = match session.request_selection(5, 1, 3) {
    Ok(state) => state
    Err(error) => abort("selection failed: \{error.message()}")
  }
  assert_eq(selection.revision, 6)
  let union_anchor = match
    session.request_anchor(
      6,
      @ime.ImeGeometry::new(
        Some(ime_test_rect(0.0, 0.0, 1.0, 1.0)),
        selection_rects=[
          ime_test_rect(10.0, 20.0, 20.0, 18.0),
          ime_test_rect(30.0, 30.0, 40.0, 18.0),
        ],
        text="abcd",
      ),
    ) {
    Ok(state) => state
    Err(error) => abort("selection anchor failed: \{error.message()}")
  }
  assert_eq(union_anchor.anchor.status_label(), "present")
  assert_eq(
    union_anchor.anchor.rect(),
    Some(ime_test_rect(10.0, 20.0, 60.0, 28.0)),
  )
  assert_eq(union_anchor.anchor.reason(), "")

  let layout_geometry = @ime.ImeGeometry::from_paragraph_layout(
    {
      text: "abcd",
      size: @geometry.Size::new(width=100.0, height=20.0),
      baseline: 16.0,
      lines: [
        {
          line_index: 0,
          text_range: ime_test_range(0, 4),
          origin: @geometry.Point::new(x=0.0, y=0.0),
          size: @geometry.Size::new(width=100.0, height=20.0),
          baseline: 16.0,
        },
      ],
      caret_rects: [
        ime_test_rect(0.0, 0.0, 1.0, 20.0),
        ime_test_rect(10.0, 0.0, 1.0, 20.0),
        ime_test_rect(20.0, 0.0, 1.0, 20.0),
        ime_test_rect(30.0, 0.0, 1.0, 20.0),
      ],
      visual_order: {
        logical_text: "abcd",
        visual_text: "abcd",
        logical_cluster_count: 4,
        visual_cluster_count: 4,
        segment_count: 1,
        glyph_count: 4,
        visual_order_differs: false,
        bidi_visual_order_ready: true,
      },
      metadata: {
        text_system_id: "ime-test",
        paragraph_layout_available: true,
        line_metrics_available: true,
        selection_rects_available: true,
        hit_test_available: true,
        native_paragraph_ready: true,
        bidi_visual_order_ready: true,
      },
    },
    ime_test_range(1, 2),
  )
  assert_true(layout_geometry.available)
  assert_eq(
    layout_geometry.caret_rect,
    Some(ime_test_rect(10.0, 0.0, 1.0, 20.0)),
  )
  let layout_anchor = match session.request_anchor(7, layout_geometry) {
    Ok(state) => state
    Err(error) => abort("layout anchor failed: \{error.message()}")
  }
  assert_eq(layout_anchor.anchor.status_label(), "present")
  assert_eq(
    layout_anchor.anchor.rect(),
    Some(ime_test_rect(10.0, 0.0, 10.0, 20.0)),
  )
  assert_eq(layout_anchor.anchor.reason(), "")

  let fallback_geometry = @ime.ImeGeometry::from_paragraph_layout(
    {
      text: "abcd",
      size: @geometry.Size::new(width=100.0, height=20.0),
      baseline: 16.0,
      lines: [],
      caret_rects: [],
      visual_order: {
        logical_text: "abcd",
        visual_text: "abcd",
        logical_cluster_count: 4,
        visual_cluster_count: 4,
        segment_count: 1,
        glyph_count: 4,
        visual_order_differs: false,
        bidi_visual_order_ready: false,
      },
      metadata: {
        text_system_id: "ime-test",
        paragraph_layout_available: false,
        line_metrics_available: false,
        selection_rects_available: false,
        hit_test_available: false,
        native_paragraph_ready: false,
        bidi_visual_order_ready: false,
      },
    },
    ime_test_range(1, 2),
  )
  assert_false(fallback_geometry.available)
}

///|
test "invalid transitions, stale revisions, and rejects do not mutate state" {
  let session = ime_test_session(
    text="abcd",
    caret_offset=1,
    selection=ime_test_range(1, 1),
  )
  assert_eq(
    session.apply(
      @ime.Update(@ime.ImeUpdateCommand::new(revision=0, preedit="x")),
    ),
    Err(@ime.InactiveComposition),
  )
  assert_eq(session.apply(@ime.Commit(0)), Err(@ime.InactiveComposition))
  assert_eq(session.apply(@ime.Cancel(0)), Err(@ime.InactiveComposition))
  assert_eq(session.revision(), 0)
  assert_eq(session.state().display_text, "abcd")

  let started = match session.apply(@ime.Start(0)) {
    Ok(state) => state
    Err(error) => abort("start failed: \{error.message()}")
  }
  assert_eq(started.revision, 1)
  assert_eq(session.apply(@ime.Start(0)), Err(@ime.StaleRevision(1, 0)))
  assert_eq(session.apply(@ime.Start(1)), Err(@ime.AlreadyActive))
  assert_eq(session.revision(), 1)
  assert_true(session.state().active)

  assert_eq(
    session.apply(
      @ime.Update(@ime.ImeUpdateCommand::new(revision=0, preedit="x")),
    ),
    Err(@ime.StaleRevision(1, 0)),
  )
  assert_eq(
    session.apply(
      @ime.Update(
        @ime.ImeUpdateCommand::new(revision=1, preedit="x", segments=[
          @ime.ImeSegment::new(start=2, end=1),
        ]),
      ),
    ),
    Err(@ime.InvalidSegmentRange(2, 1, 1)),
  )
  assert_eq(
    session.apply(
      @ime.Update(
        @ime.ImeUpdateCommand::new(
          revision=1,
          preedit="x",
          caret_in_preedit=Some(2),
        ),
      ),
    ),
    Err(@ime.InvalidRange(2, 2, 1)),
  )
  assert_eq(
    session.apply(
      @ime.CaretRequest(@ime.ImeCaretRequest::new(revision=1, offset=9)),
    ),
    Err(@ime.InvalidRange(9, 9, 4)),
  )
  assert_eq(
    session.apply(
      @ime.SelectionRequest(
        @ime.ImeSelectionRequest::new(revision=1, start=2, end=5),
      ),
    ),
    Err(@ime.InvalidRange(2, 5, 4)),
  )
  assert_eq(
    session.apply(
      @ime.SelectionRequest(
        @ime.ImeSelectionRequest::new(revision=1, start=-1, end=2),
      ),
    ),
    Err(@ime.InvalidRange(-1, 2, 4)),
  )
  assert_eq(session.revision(), 1)
  assert_eq(session.state().preedit, "")
  assert_eq(session.state().display_text, "abcd")
  assert_eq(session.state().caret_offset, 1)
  assert_eq(session.state().selection, ime_test_range(1, 1))
}

///|
test "bounded limits reject preedit segments buffers and invalid limits" {
  let session = ime_test_session(
    text="abcdef",
    caret_offset=6,
    selection=ime_test_range(6, 6),
  )
  let _ = match session.apply(@ime.Start(0)) {
    Ok(state) => state
    Err(error) => abort("start failed: \{error.message()}")
  }
  let _ = match
    session.update_preedit(
      1,
      "\u{65E5}\u{672C}",
      [
        @ime.ImeSegment::new(start=0, end=1),
        @ime.ImeSegment::new(start=1, end=2),
      ],
      None,
    ) {
    Ok(state) => state
    Err(error) => abort("bounded preedit failed: \{error.message()}")
  }
  assert_eq(session.revision(), 2)

  let limited = match
    @ime.ImeSession::with_document(
      text="abcdef",
      caret_offset=6,
      selection=ime_test_range(6, 6),
      limits=@ime.ImeLimits::new(
        max_preedit_length=4,
        max_segment_count=1,
        max_buffer_length=6,
      ),
    ) {
    Ok(session) => session
    Err(error) => abort("limited session failed: \{error.message()}")
  }
  let _ = match limited.apply(@ime.Start(0)) {
    Ok(state) => state
    Err(error) => abort("limited start failed: \{error.message()}")
  }
  assert_eq(
    limited.update_preedit(1, "abcde", [], None),
    Err(@ime.PreeditTooLong(5, 4)),
  )
  assert_eq(
    limited.update_preedit(
      1,
      "x",
      [
        @ime.ImeSegment::new(start=0, end=1),
        @ime.ImeSegment::new(start=0, end=1),
      ],
      None,
    ),
    Err(@ime.TooManySegments(2, 1)),
  )
  assert_eq(
    limited.update_preedit(1, "x", [@ime.ImeSegment::new(start=0, end=2)], None),
    Err(@ime.InvalidSegmentRange(0, 2, 1)),
  )
  assert_eq(
    limited.update_preedit(1, "x", [], None),
    Err(@ime.BufferTooLarge(7, 6)),
  )
  assert_eq(limited.revision(), 1)

  let invalid = @ime.ImeSession::with_limits(
    @ime.ImeLimits::new(max_preedit_length=0),
  )
  assert_eq(
    invalid.apply(@ime.Start(0)),
    Err(@ime.InvalidLimits("max_preedit_length must be positive")),
  )
  let invalid_limits = match
    @ime.ImeSession::with_document(
      text="",
      caret_offset=0,
      selection=ime_test_range(0, 0),
      limits=@ime.ImeLimits::new(max_buffer_length=0),
    ) {
    Err(error) => error
    Ok(_) => abort("expected invalid limits error")
  }
  assert_eq(
    invalid_limits,
    @ime.InvalidLimits("max_buffer_length must be positive"),
  )
  let buffer_error = match
    @ime.ImeSession::with_document(
      text="abcdef",
      caret_offset=0,
      selection=ime_test_range(0, 0),
      limits=@ime.ImeLimits::new(max_buffer_length=3),
    ) {
    Err(error) => error
    Ok(_) => abort("expected buffer-too-large error")
  }
  assert_eq(buffer_error, @ime.BufferTooLarge(6, 3))
  let range_error = match
    @ime.ImeSession::with_document(
      text="abcd",
      caret_offset=9,
      selection=ime_test_range(0, 0),
    ) {
    Err(error) => error
    Ok(_) => abort("expected invalid-range error")
  }
  assert_eq(range_error, @ime.InvalidRange(9, 9, 4))
}

///|
test "revisioned summary diff and JSON are deterministic" {
  let session = ime_test_session(
    text="ab",
    caret_offset=1,
    selection=ime_test_range(1, 1),
  )
  let before = session.state()
  let started = match session.apply(@ime.Start(0)) {
    Ok(state) => state
    Err(error) => abort("start failed: \{error.message()}")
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
    Err(error) => abort("update failed: \{error.message()}")
  }
  let diff = @ime.ImeStateDiff::between(started, updated)
  assert_eq(diff.from_revision, 1)
  assert_eq(diff.to_revision, 2)
  assert_true(diff.changed)
  assert_true(diff.text_changed)
  assert_true(diff.caret_changed)
  assert_true(diff.selection_changed)
  assert_true(diff.composition_changed)
  assert_true(diff.preedit_changed)
  assert_true(diff.segments_changed)
  assert_false(diff.anchor_changed)
  assert_true(diff.visual_changed)
  assert_eq(
    diff.to_json(),
    "{\"fromRevision\":1,\"toRevision\":2,\"changed\":true,\"textChanged\":true,\"caretChanged\":true,\"selectionChanged\":true,\"compositionChanged\":true,\"preeditChanged\":true,\"segmentsChanged\":true,\"anchorChanged\":false,\"visualChanged\":true}",
  )
  let summary = updated.summary()
  assert_eq(summary.revision, 2)
  assert_eq(summary.committed_length, 2)
  assert_eq(summary.display_length, 3)
  assert_eq(summary.caret_offset, 2)
  assert_eq(summary.composition_start, 1)
  assert_eq(summary.composition_end, 2)
  assert_eq(summary.preedit_length, 1)
  assert_eq(summary.segment_count, 1)
  assert_eq(summary.caret_in_preedit, Some(1))
  assert_eq(summary.anchor_status, "absent")
  assert_eq(summary.anchor_reason, "no renderer geometry supplied")
  assert_eq(
    updated.to_report_json(),
    "{\"kind\":\"moui-sun-ime-core-state\",\"schemaVersion\":1,\"state\":{\"revision\":2,\"committedText\":\"ab\",\"displayText\":\"a\u{65E5}b\",\"caretOffset\":2,\"selection\":{\"start\":2,\"end\":2},\"active\":true,\"compositionTarget\":{\"start\":1,\"end\":1},\"compositionRange\":{\"start\":1,\"end\":2},\"preedit\":\"\u{65E5}\",\"segments\":[{\"start\":0,\"end\":1,\"style\":\"highlight\"}],\"caretInPreedit\":1,\"anchor\":{\"status\":\"absent\",\"reason\":\"no renderer geometry supplied\"},\"visual\":{\"visualText\":\"a\u{65E5}b\",\"caretVisualIndex\":2,\"selectionVisualStart\":2,\"selectionVisualEnd\":2,\"baseDirection\":\"ltr\",\"visualOrderDiffers\":false}}}",
  )
  assert_eq(
    session.report_json(),
    "{\"kind\":\"moui-sun-ime-core-state\",\"schemaVersion\":1,\"state\":{\"revision\":2,\"committedText\":\"ab\",\"displayText\":\"a\u{65E5}b\",\"caretOffset\":2,\"selection\":{\"start\":2,\"end\":2},\"active\":true,\"compositionTarget\":{\"start\":1,\"end\":1},\"compositionRange\":{\"start\":1,\"end\":2},\"preedit\":\"\u{65E5}\",\"segments\":[{\"start\":0,\"end\":1,\"style\":\"highlight\"}],\"caretInPreedit\":1,\"anchor\":{\"status\":\"absent\",\"reason\":\"no renderer geometry supplied\"},\"visual\":{\"visualText\":\"a\u{65E5}b\",\"caretVisualIndex\":2,\"selectionVisualStart\":2,\"selectionVisualEnd\":2,\"baseDirection\":\"ltr\",\"visualOrderDiffers\":false}}}",
  )
  assert_eq(before.revision, 0)
  let unchanged = @ime.ImeStateDiff::between(updated, updated)
  assert_false(unchanged.changed)
}
