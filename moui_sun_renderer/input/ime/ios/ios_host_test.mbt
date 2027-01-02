///|
fn[T] ios_ime_test_error_kind(result : Result[T, @ime.ImeHostError]) -> String {
  match result {
    Ok(_) => "ok"
    Err(error) => error.kind()
  }
}

///|
fn ios_ime_test_ingest(
  host : @ios.IosImeHost,
  raw_code : Int32,
  text : String,
  caret_position : Int32?,
  selected_start : Int32?,
  selected_end : Int32?,
) -> @ime.ImeSessionState {
  match
    @ime.ImeCompositionHost::ime_host_ingest_raw_event(
      host,
      raw_code,
      0,
      text,
      caret_position,
      selected_start,
      selected_end,
      [],
    ) {
    Ok(state) => state
    Err(error) => abort("raw event failed: \{error.message()}")
  }
}

///|
test "iOS portable fallback probe never claims UIKit runtime" {
  let host = @ios.IosImeHost::new()
  assert_eq(host.probe_code(), @host_engine.probe_code_portable_fallback())
  assert_eq(host.availability(), @ime.PortableFallback)
  assert_eq(host.native_handle(), 0UL)
  assert_true(host.reason().contains("portable fallback"))
  assert_true(!host.attached())
  assert_false(@ime.ImeCompositionHost::ime_host_supported(host))
  assert_eq(
    ios_ime_test_error_kind(host.attach_responder(4096UL)),
    "unsupported-host",
  )
  assert_eq(host.create_proof_responder(), 0UL)
  let observation = host.query_observation()
  assert_eq(observation.code, 2)
  assert_true(observation.json.contains("runtime unavailable"))
  let cleanup = host.cleanup_state(4096UL)
  assert_eq(cleanup.code, 2)
  assert_true(cleanup.json.contains("runtime unavailable"))
  host.dispose()
  assert_eq(host.availability(), @ime.Disposed)
  assert_eq(host.native_handle(), 0UL)
}

///|
test "iOS deterministic seam exercises shared composition contract" {
  let host = @ios.IosImeHost::deterministic()
  assert_eq(host.host_name(), "ios-uikit-uitextinput")
  assert_eq(host.availability(), @ime.DeterministicSeam)
  assert_eq(host.probe_code(), 0)
  assert_true(host.reason().contains("no UIKit"))
  assert_true(@ime.ImeCompositionHost::ime_host_supported(host))
  assert_eq(
    @host_engine.ime_scenario_start_update_commit(host),
    "rev=1>active=true>committed=hello >display=hello >caret=6>selection=6-6>target=6-6>range=6-6>preedit=0>segments=0>caretIn=some(0)>anchor=absent>visualCaret=5>visualSelection=5-5" +
    ">rev=2>active=true>committed=hello >display=hello world>caret=8>selection=8-8>target=6-6>range=6-11>preedit=5>segments=1>caretIn=some(2)>anchor=absent>visualCaret=8>visualSelection=8-8" +
    ">rev=3>active=true>committed=hello >display=hello moon>caret=10>selection=10-10>target=6-6>range=6-10>preedit=4>segments=1>caretIn=none>anchor=absent>visualCaret=9>visualSelection=9-9" +
    ">rev=4>active=false>committed=hello moon>display=hello moon>caret=10>selection=10-10>target=10-10>range=10-10>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=9>visualSelection=9-9",
  )
  assert_eq(
    @host_engine.ime_scenario_raw_trace(host, @host_engine.ios_platform_code()),
    "rev=3>active=false>committed=hello >display=hello >caret=6>selection=6-6>target=6-6>range=6-6>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=5>visualSelection=5-5" +
    ">rev=6>active=false>committed=hello yo>display=hello yo>caret=8>selection=8-8>target=8-8>range=8-8>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=7>visualSelection=7-7" +
    ">rev=7>active=false>committed=hello yo>display=hello yo>caret=8>selection=8-8>target=8-8>range=8-8>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=7>visualSelection=7-7",
  )
  assert_eq(
    @host_engine.ime_scenario_anchor_geometry(host),
    "absent>invalid>geometry contains a non-finite or non-positive rectangle>present>10,20,60,28",
  )
  assert_eq(
    @host_engine.ime_scenario_anchor_screen_mapping(
      host,
      @host_engine.ios_platform_code(),
    ),
    "110,70,60,28",
  )
  assert_eq(
    ios_ime_test_error_kind(host.attach_responder(4096UL)),
    "native-unavailable",
  )
  host.dispose()
  assert_eq(host.availability(), @ime.Disposed)
  assert_eq(
    ios_ime_test_error_kind(
      @ime.ImeCompositionHost::ime_host_apply(host, @ime.Start(0)),
    ),
    "disposed",
  )
}

///|
test "iOS deterministic seam maps UIKit raw codes through shared engine" {
  let host = @ios.IosImeHost::deterministic()
  match
    @ime.ImeCompositionHost::ime_host_reset_document(
      host,
      "hello ",
      6,
      @core.TextRange::new(start=6, end=6),
      @ime.ImeLimits::default(),
    ) {
    Ok(_) => ()
    Err(error) => fail("reset failed: \{error.message()}")
  }
  let state = match
    @ime.ImeCompositionHost::ime_host_ingest_raw_event(
      host,
      @host_engine.ios_raw_marked_range(),
      0,
      "",
      None,
      None,
      None,
      [],
    ) {
    Ok(state) => state
    Err(error) => fail("start failed: \{error.message()}")
  }
  assert_eq(state.active, true)
  let updated = match
    @ime.ImeCompositionHost::ime_host_ingest_raw_event(
      host,
      @host_engine.ios_raw_set_marked_text(),
      0,
      "ni",
      Some(2),
      Some(0),
      Some(2),
      [],
    ) {
    Ok(state) => state
    Err(error) => fail("marked-text update failed: \{error.message()}")
  }
  assert_eq(updated.preedit, "ni")
  let committed = match
    @ime.ImeCompositionHost::ime_host_ingest_raw_event(
      host,
      @host_engine.ios_raw_insert_text(),
      0,
      "ni",
      None,
      None,
      None,
      [],
    ) {
    Ok(state) => state
    Err(error) => fail("commit failed: \{error.message()}")
  }
  assert_eq(committed.committed_text, "hello ni")
  assert_eq(committed.active, false)
  host.dispose()
}

///|
test "iOS deterministic seam matches the simulator proof composition sequence" {
  let host = @ios.IosImeHost::deterministic()
  match
    @ime.ImeCompositionHost::ime_host_reset_document(
      host,
      "hello ",
      6,
      @core.TextRange::new(start=6, end=6),
      @ime.ImeLimits::default(),
    ) {
    Ok(_) => ()
    Err(error) => fail("reset failed: \{error.message()}")
  }
  let start = ios_ime_test_ingest(
    host,
    @host_engine.ios_raw_marked_range(),
    "",
    None,
    None,
    None,
  )
  assert_eq(start.revision, 1)
  assert_true(start.active)
  assert_eq(start.selection.start, 6)
  assert_eq(start.selection.end, 6)
  let first_update = ios_ime_test_ingest(
    host,
    @host_engine.ios_raw_set_marked_text(),
    "ni",
    Some(1),
    Some(0),
    Some(2),
  )
  assert_eq(first_update.revision, 2)
  assert_eq(first_update.preedit, "ni")
  assert_eq(first_update.caret_offset, 7)
  assert_eq(first_update.caret_in_preedit, Some(1))
  let second_update = ios_ime_test_ingest(
    host,
    @host_engine.ios_raw_set_marked_text(),
    "nihao",
    Some(3),
    Some(0),
    Some(5),
  )
  assert_eq(second_update.revision, 3)
  assert_eq(second_update.preedit, "nihao")
  assert_eq(second_update.caret_offset, 9)
  assert_eq(second_update.selection.start, 9)
  assert_eq(second_update.selection.end, 9)
  let anchor = ios_ime_test_ingest(
    host,
    @host_engine.ios_raw_first_rect(),
    "",
    None,
    None,
    None,
  )
  assert_eq(anchor.revision, 4)
  assert_eq(anchor.anchor.status_label(), "absent")
  let committed = ios_ime_test_ingest(
    host,
    @host_engine.ios_raw_insert_text(),
    "nihao",
    None,
    None,
    None,
  )
  assert_eq(committed.revision, 5)
  assert_false(committed.active)
  assert_eq(committed.committed_text, "hello nihao")
  assert_eq(committed.caret_offset, 11)
  assert_eq(committed.selection.start, 11)
  assert_eq(committed.selection.end, 11)
  let second_start = ios_ime_test_ingest(
    host,
    @host_engine.ios_raw_marked_range(),
    "",
    None,
    None,
    None,
  )
  assert_eq(second_start.revision, 6)
  assert_true(second_start.active)
  assert_eq(second_start.composition_target.start, 11)
  let second_preedit = ios_ime_test_ingest(
    host,
    @host_engine.ios_raw_set_marked_text(),
    "yo",
    Some(1),
    Some(0),
    Some(2),
  )
  assert_eq(second_preedit.revision, 7)
  assert_eq(second_preedit.preedit, "yo")
  let cancelled = ios_ime_test_ingest(
    host,
    @host_engine.ios_raw_unmark_text(),
    "",
    None,
    None,
    None,
  )
  assert_eq(cancelled.revision, 8)
  assert_false(cancelled.active)
  assert_eq(cancelled.committed_text, "hello nihao")
  assert_eq(cancelled.caret_offset, 11)
  assert_eq(cancelled.selection.start, 11)
  assert_eq(cancelled.selection.end, 11)
  assert_eq(cancelled.preedit, "")
  let selected = ios_ime_test_ingest(
    host,
    @host_engine.ios_raw_selected_range(),
    "",
    None,
    Some(11),
    Some(11),
  )
  assert_eq(selected.revision, 9)
  assert_eq(selected.selection.start, 11)
  assert_eq(selected.selection.end, 11)
  host.dispose()
}
