///|
fn[T] android_test_error_kind(result : Result[T, @ime.ImeHostError]) -> String {
  match result {
    Ok(_) => "ok"
    Err(error) => error.kind()
  }
}

///|
fn android_test_rect(
  x : Double,
  y : Double,
  width : Double,
  height : Double,
) -> @engine.ImeHostRect {
  @engine.ImeHostRect::new(x~, y~, width~, height~)
}

///|
test "portable fallback reports typed unavailable status without Android runtime" {
  let host = @android.AndroidImeHost::new()
  assert_eq(host.probe_code(), 0)
  assert_eq(host.availability(), @ime.PortableFallback)
  assert_eq(host.availability().label(), "portable-fallback")
  assert_eq(host.probe().availability, @ime.PortableFallback)
  assert_true(host.reason().contains("portable fallback"))
  assert_true(host.reason().contains("Android InputConnection"))
  assert_eq(host.native_handle(), 0UL)
  assert_eq(host.retained_handles(), 0)
  assert_eq(
    android_test_error_kind(host.attach("abcd", 1, 2, 1, 5)),
    "unsupported-host",
  )
  assert_eq(
    android_test_error_kind(host.composition_start()),
    "unsupported-host",
  )
  assert_eq(android_test_error_kind(host.detach()), "unsupported-host")
  assert_eq(
    android_test_error_kind(host.validate_range(0, 1, 0, 4)),
    "unsupported-host",
  )
  assert_eq(
    android_test_error_kind(
      host.probe_anchor(false, false, None, None, 0.0, 0.0, 1.0),
    ),
    "unsupported-host",
  )
  host.dispose()
  host.dispose()
  assert_eq(host.availability(), @ime.Disposed)
  assert_eq(host.reason(), "disposed")
  assert_eq(host.retained_handles(), 0)
}

///|
test "Android raw codes map into normalized shared-engine events" {
  let platform = @engine.android_platform_code()
  assert_eq(platform, 5)
  assert_eq(
    @engine.event_kind_for_raw(
      platform,
      @engine.android_raw_set_composing_text(),
      @engine.android_flag_composition_start(),
    ).label(),
    "start",
  )
  assert_eq(
    @engine.event_kind_for_raw(
      platform,
      @engine.android_raw_set_composing_text(),
      0,
    ).label(),
    "update",
  )
  assert_eq(
    @engine.event_kind_for_raw(platform, @engine.android_raw_commit_text(), 0).label(),
    "commit",
  )
  assert_eq(
    @engine.event_kind_for_raw(
      platform,
      @engine.android_raw_finish_composing_text(),
      0,
    ).label(),
    "end-composition",
  )
  assert_eq(
    @engine.event_kind_for_raw(
      platform,
      @engine.android_raw_finish_composing_text(),
      @engine.android_flag_cancel(),
    ).label(),
    "cancel",
  )
  assert_eq(
    @engine.event_kind_for_raw(
      platform,
      @engine.android_raw_set_composing_region(),
      0,
    ).label(),
    "selected-range",
  )
  assert_eq(
    @engine.event_kind_for_raw(platform, @engine.android_raw_set_selection(), 0).label(),
    "selected-range",
  )
  assert_eq(
    @engine.event_kind_for_raw(
      platform,
      @engine.android_raw_delete_surrounding_text(),
      0,
    ).label(),
    "update",
  )
  assert_eq(
    @engine.event_kind_for_raw(
      platform,
      @engine.android_raw_get_text_before_cursor(),
      0,
    ).label(),
    "selected-range",
  )
  assert_eq(
    @engine.event_kind_for_raw(
      platform,
      @engine.android_raw_get_text_after_cursor(),
      0,
    ).label(),
    "selected-range",
  )
  assert_eq(
    @engine.event_kind_for_raw(
      platform,
      @engine.android_raw_get_selected_text(),
      0,
    ).label(),
    "selected-range",
  )
  assert_eq(
    @engine.event_kind_for_raw(
      platform,
      @engine.android_raw_get_cursor_caps_mode(),
      0,
    ).label(),
    "selected-range",
  )
  assert_eq(
    @engine.event_kind_for_raw(
      platform,
      @engine.android_raw_cancel_composition(),
      0,
    ).label(),
    "cancel",
  )
  assert_eq(@engine.platform_name(platform), "android")
  assert_true(
    @engine.platform_fallback_reason(platform).contains(
      "Android InputConnection",
    ),
  )
}

///|
test "Android deterministic seam validates EditorInfo, ranges, buffers, revisions, and cleanup" {
  let host = @android.AndroidImeHost::deterministic()
  assert_eq(host.host_name(), "android-inputconnection")
  assert_eq(host.availability(), @ime.DeterministicSeam)
  assert_eq(host.probe_code(), 0)
  assert_true(@ime.ImeCompositionHost::ime_host_supported(host))
  assert_eq(host.native_handle(), 0UL)
  assert_eq(host.retained_handles(), 0)
  assert_eq(host.editor_info(), None)

  match host.attach("abcd", 1, 2, 1, 5) {
    Ok(facts) => {
      assert_eq(facts.initial_selection_start, 1)
      assert_eq(facts.initial_selection_end, 2)
      assert_eq(facts.input_type, 1)
      assert_eq(facts.ime_options, 5)
      assert_eq(facts.text_length, 4)
    }
    Err(error) => fail("attach failed: \{error.message()}")
  }
  assert_eq(
    host.editor_info(),
    Some({
      initial_selection_start: 1,
      initial_selection_end: 2,
      input_type: 1,
      ime_options: 5,
      text_length: 4,
    }),
  )
  assert_eq(
    android_test_error_kind(host.attach("abcd", 1, 2, 1, 5)),
    "native-rejected",
  )
  assert_eq(
    android_test_error_kind(
      @android.AndroidImeHost::deterministic().attach("abcd", 2, 1, 1, 5),
    ),
    "native-invalid-range",
  )
  assert_eq(
    android_test_error_kind(
      @android.AndroidImeHost::deterministic().attach("abcd", 1, 2, -1, 5),
    ),
    "native-rejected",
  )

  match host.composition_start() {
    Ok(state) => {
      assert_true(state.active)
      assert_eq(state.revision, 1)
    }
    Err(error) => fail("composition start failed: \{error.message()}")
  }
  match host.composition_update("xy", Some(1)) {
    Ok(state) => {
      assert_eq(state.display_text, "axycd")
      assert_eq(state.revision, 2)
      assert_true(state.active)
      assert_eq(state.preedit, "xy")
    }
    Err(error) => fail("composition update failed: \{error.message()}")
  }
  assert_eq(android_test_error_kind(host.validate_range(1, 3, 2, 5)), "ok")
  assert_eq(
    android_test_error_kind(host.validate_range(-1, 1, 0, 5)),
    "native-invalid-range",
  )
  assert_eq(
    android_test_error_kind(host.validate_range(0, 5, 0, 4)),
    "native-invalid-range",
  )
  assert_eq(
    android_test_error_kind(host.validate_range(0, 1, 0, 4097)),
    "native-buffer-too-large",
  )
  assert_eq(
    android_test_error_kind(host.validate_range(0, 1, 4097, 5)),
    "native-preedit-too-long",
  )
  assert_eq(
    android_test_error_kind(
      @ime.ImeCompositionHost::ime_host_apply(host, @ime.Start(0)),
    ),
    "stale-revision",
  )
  assert_eq(
    android_test_error_kind(
      @ime.ImeCompositionHost::ime_host_ingest_raw_event(
        host,
        @engine.android_raw_set_selection(),
        0,
        "",
        None,
        Some(-1),
        Some(1),
        [],
      ),
    ),
    "invalid-range",
  )
  assert_eq(host.revision(), 2)

  let before = match host.text_before_cursor(2) {
    Ok(query) => query
    Err(error) => fail("before-cursor query failed: \{error.message()}")
  }
  assert_eq(before.status_code, 0)
  assert_eq(before.text, "ax")
  let after = match host.text_after_cursor(2) {
    Ok(query) => query
    Err(error) => fail("after-cursor query failed: \{error.message()}")
  }
  assert_eq(after.status_code, 0)
  assert_eq(after.text, "yc")
  let selected = match host.selected_text() {
    Ok(query) => query
    Err(error) => fail("selected-text query failed: \{error.message()}")
  }
  assert_eq(selected.text, "")
  let caps = match host.cursor_caps_mode(4095) {
    Ok(query) => query
    Err(error) => fail("cursor-caps query failed: \{error.message()}")
  }
  assert_eq(caps.status_code, 0)
  assert_eq(caps.text, "")
  assert_eq(
    android_test_error_kind(host.text_before_cursor(-1)),
    "native-buffer-too-large",
  )
  assert_eq(
    android_test_error_kind(host.text_after_cursor(4097)),
    "native-buffer-too-large",
  )
  assert_eq(
    android_test_error_kind(host.cursor_caps_mode(-1)),
    "native-rejected",
  )

  match
    @ime.ImeCompositionHost::ime_host_ingest_raw_event(
      host,
      @engine.android_raw_set_selection(),
      0,
      "",
      None,
      Some(1),
      Some(3),
      [],
    ) {
    Ok(state) => {
      assert_eq(state.selection.start, 1)
      assert_eq(state.selection.end, 3)
      assert_eq(state.revision, 3)
    }
    Err(error) => fail("selection callback failed: \{error.message()}")
  }
  assert_eq(host.selected_text().unwrap().text, "xy")
  assert_eq(host.text_before_cursor(2).unwrap().text, "a")
  assert_eq(host.text_after_cursor(2).unwrap().text, "cd")

  match host.commit_text("Z") {
    Ok(state) => {
      assert_eq(state.active, false)
      assert_eq(state.revision, 4)
    }
    Err(error) => fail("commit failed: \{error.message()}")
  }
  assert_eq(
    android_test_error_kind(host.composition_update("x", None)),
    "inactive-composition",
  )
  assert_eq(host.revision(), 4)
  assert_eq(
    android_test_error_kind(
      @ime.ImeCompositionHost::ime_host_ingest_native_event(
        host,
        @ime.ImeNativeEvent::new(kind=@ime.Unknown, raw_code=0, text=""),
      ),
    ),
    "invalid-platform-event",
  )

  match host.detach() {
    Ok(_) => ()
    Err(error) => fail("detach failed: \{error.message()}")
  }
  assert_eq(host.editor_info(), None)
  assert_eq(android_test_error_kind(host.detach()), "native-unavailable")
  host.dispose()
  assert_eq(host.availability(), @ime.Disposed)
  assert_eq(host.retained_handles(), 0)
  assert_eq(android_test_error_kind(host.composition_start()), "disposed")
}

///|
test "Android deterministic cancel restores the captured target and dispose rejects later work" {
  let host = @android.AndroidImeHost::deterministic()
  let _ = host.attach("abcd", 1, 2, 1, 5).unwrap()
  let _ = host.composition_start().unwrap()
  let updated = host.composition_update("xy", Some(1)).unwrap()
  assert_eq(updated.display_text, "axycd")
  let cancelled = host.cancel().unwrap()
  assert_eq(cancelled.active, false)
  assert_eq(cancelled.display_text, "abcd")
  assert_eq(cancelled.committed_text, "abcd")
  assert_eq(cancelled.selection.start, 1)
  assert_eq(cancelled.selection.end, 2)
  assert_eq(cancelled.revision, 3)
  assert_eq(android_test_error_kind(host.cancel()), "inactive-composition")
  host.dispose()
  assert_eq(
    android_test_error_kind(host.attach("abcd", 1, 2, 1, 5)),
    "disposed",
  )
  assert_eq(android_test_error_kind(host.detach()), "disposed")
  assert_eq(
    android_test_error_kind(host.validate_range(0, 1, 0, 4)),
    "disposed",
  )
  assert_eq(host.retained_handles(), 0)
}

///|
test "Android deterministic raw delete and query callbacks use the shared session contract" {
  let host = @android.AndroidImeHost::deterministic()
  let _ = host.attach("abcd", 1, 2, 1, 5).unwrap()
  let _ = host.composition_start().unwrap()
  let updated = host.composition_update("xy", Some(1)).unwrap()
  assert_eq(updated.display_text, "axycd")
  let deleted = match
    @ime.ImeCompositionHost::ime_host_ingest_raw_event(
      host,
      @engine.android_raw_delete_surrounding_text(),
      0,
      "",
      None,
      None,
      None,
      [],
    ) {
    Ok(state) => state
    Err(error) => fail("raw delete callback failed: \{error.message()}")
  }
  assert_eq(deleted.revision, 3)
  assert_eq(deleted.preedit, "")
  assert_eq(deleted.display_text, "acd")
  let queried = match
    @ime.ImeCompositionHost::ime_host_ingest_raw_event(
      host,
      @engine.android_raw_get_selected_text(),
      0,
      "",
      None,
      Some(1),
      Some(3),
      [],
    ) {
    Ok(state) => state
    Err(error) => fail("raw query callback failed: \{error.message()}")
  }
  assert_eq(queried.selection.start, 1)
  assert_eq(queried.selection.end, 3)
  assert_eq(queried.revision, 4)
  assert_eq(host.selected_text().unwrap().text, "cd")
  host.dispose()
}

///|
test "Android probe anchor is absent or probe-only and never claims system cursor delivery" {
  let host = @android.AndroidImeHost::deterministic()
  let absent = match
    host.probe_anchor(false, false, None, None, 100.0, 50.0, 720.0) {
    Ok(result) => result
    Err(error) => fail("absent anchor probe failed: \{error.message()}")
  }
  assert_eq(absent.status_code, 0)
  assert_eq(absent.rect, None)
  assert_true(absent.reason.contains("no probe-supplied anchor geometry"))
  let invalid = match
    host.probe_anchor(true, false, None, None, 100.0, 50.0, 720.0) {
    Ok(result) => result
    Err(error) => fail("invalid anchor probe failed: \{error.message()}")
  }
  assert_eq(invalid.status_code, 2)
  assert_eq(invalid.rect, None)
  assert_true(invalid.reason.contains("invalid"))
  let present = match
    host.probe_anchor(
      true,
      false,
      Some(android_test_rect(10.0, 20.0, 40.0, 18.0)),
      None,
      100.0,
      50.0,
      720.0,
    ) {
    Ok(result) => result
    Err(error) => fail("present anchor probe failed: \{error.message()}")
  }
  assert_eq(present.status_code, 1)
  match present.rect {
    Some(rect) => {
      assert_eq(rect.x, 110.0)
      assert_eq(rect.y, 70.0)
      assert_eq(rect.width, 40.0)
      assert_eq(rect.height, 18.0)
    }
    None => fail("probe anchor unexpectedly absent")
  }
  assert_true(present.reason.contains("probe-supplied anchor mapped"))
  assert_true(present.reason.contains("no system cursor-anchor delivery"))
  assert_eq(
    android_test_error_kind(
      host.probe_anchor(
        true,
        false,
        Some(android_test_rect(10.0, 20.0, 0.0, 18.0)),
        None,
        100.0,
        50.0,
        720.0,
      ),
    ),
    "ok",
  )
  assert_eq(
    android_test_error_kind(
      host.probe_anchor(false, false, None, None, 0.0, 0.0, 0.0),
    ),
    "native-invalid-geometry",
  )
  host.dispose()
}
