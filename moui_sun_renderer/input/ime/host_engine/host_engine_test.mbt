///|
fn host_engine_test_rect(
  x : Double,
  y : Double,
  width : Double,
  height : Double,
) -> @core.Rect {
  @core.Rect::new(x~, y~, width~, height~)
}

///|
fn host_engine_test_host_rect(
  x : Double,
  y : Double,
  width : Double,
  height : Double,
) -> @host_engine.ImeHostRect {
  @host_engine.ImeHostRect::new(x~, y~, width~, height~)
}

///|
fn[T] host_engine_test_expect_ok(
  result : Result[T, @ime.ImeHostError],
  label : String,
) -> T {
  match result {
    Ok(value) => value
    Err(error) => abort("\{label} failed: \{error.message()}")
  }
}

///|
test "raw callbacks map to normalized event kinds on all platforms" {
  assert_eq(
    @host_engine.event_kind_for_raw(@host_engine.macos_platform_code(), 201, 0),
    @ime.Update,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(@host_engine.macos_platform_code(), 202, 0),
    @ime.Cancel,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(@host_engine.macos_platform_code(), 203, 0),
    @ime.Commit,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(@host_engine.macos_platform_code(), 204, 0),
    @ime.SelectedRange,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(@host_engine.macos_platform_code(), 205, 0),
    @ime.Start,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(@host_engine.macos_platform_code(), 206, 0),
    @ime.Anchor,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(@host_engine.ios_platform_code(), 301, 0),
    @ime.Update,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(@host_engine.ios_platform_code(), 302, 0),
    @ime.Cancel,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(@host_engine.ios_platform_code(), 303, 0),
    @ime.Commit,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(@host_engine.ios_platform_code(), 304, 0),
    @ime.SelectedRange,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(@host_engine.ios_platform_code(), 305, 0),
    @ime.Start,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(@host_engine.ios_platform_code(), 306, 0),
    @ime.Anchor,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(
      @host_engine.windows_platform_code(),
      0x010D,
      0,
    ),
    @ime.Start,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(
      @host_engine.windows_platform_code(),
      0x010F,
      0x0800,
    ),
    @ime.Commit,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(
      @host_engine.windows_platform_code(),
      0x010F,
      0x0008,
    ),
    @ime.Update,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(
      @host_engine.windows_platform_code(),
      0x010E,
      0x40000000,
    ),
    @ime.Cancel,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(@host_engine.linux_platform_code(), 101, 0),
    @ime.Start,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(@host_engine.linux_platform_code(), 102, 0),
    @ime.Update,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(@host_engine.linux_platform_code(), 103, 0),
    @ime.EndComposition,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(@host_engine.linux_platform_code(), 104, 0),
    @ime.Commit,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(@host_engine.linux_platform_code(), 106, 0),
    @ime.Anchor,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(@host_engine.linux_platform_code(), 999, 0),
    @ime.Unknown,
  )
  assert_eq(@host_engine.android_platform_code(), 5)
  assert_eq(
    @host_engine.event_kind_for_raw(
      @host_engine.android_platform_code(),
      @host_engine.android_raw_set_composing_text(),
      @host_engine.android_flag_composition_start(),
    ),
    @ime.Start,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(
      @host_engine.android_platform_code(),
      @host_engine.android_raw_set_composing_text(),
      0,
    ),
    @ime.Update,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(
      @host_engine.android_platform_code(),
      @host_engine.android_raw_commit_text(),
      0,
    ),
    @ime.Commit,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(
      @host_engine.android_platform_code(),
      @host_engine.android_raw_finish_composing_text(),
      0,
    ),
    @ime.EndComposition,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(
      @host_engine.android_platform_code(),
      @host_engine.android_raw_finish_composing_text(),
      @host_engine.android_flag_cancel(),
    ),
    @ime.Cancel,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(
      @host_engine.android_platform_code(),
      @host_engine.android_raw_set_selection(),
      0,
    ),
    @ime.SelectedRange,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(
      @host_engine.android_platform_code(),
      @host_engine.android_raw_set_composing_region(),
      0,
    ),
    @ime.SelectedRange,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(
      @host_engine.android_platform_code(),
      @host_engine.android_raw_delete_surrounding_text(),
      0,
    ),
    @ime.Update,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(
      @host_engine.android_platform_code(),
      @host_engine.android_raw_get_text_before_cursor(),
      0,
    ),
    @ime.SelectedRange,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(
      @host_engine.android_platform_code(),
      @host_engine.android_raw_get_text_after_cursor(),
      0,
    ),
    @ime.SelectedRange,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(
      @host_engine.android_platform_code(),
      @host_engine.android_raw_get_selected_text(),
      0,
    ),
    @ime.SelectedRange,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(
      @host_engine.android_platform_code(),
      @host_engine.android_raw_get_cursor_caps_mode(),
      0,
    ),
    @ime.SelectedRange,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(
      @host_engine.android_platform_code(),
      @host_engine.android_raw_cancel_composition(),
      0,
    ),
    @ime.Cancel,
  )
  assert_eq(
    @host_engine.event_kind_for_raw(
      @host_engine.android_platform_code(),
      499,
      0,
    ),
    @ime.Unknown,
  )
}

///|
test "bounded validation returns typed status codes" {
  assert_eq(
    @host_engine.validate_normalized_event(
      @host_engine.event_kind_code(@ime.Update),
      257,
      0,
      0,
      0,
    ),
    @host_engine.error_code_for_kind("preedit-too-long"),
  )
  assert_eq(
    @host_engine.validate_normalized_event(
      @host_engine.event_kind_code(@ime.Update),
      1,
      0,
      0,
      33,
    ),
    @host_engine.error_code_for_kind("too-many-segments"),
  )
  assert_eq(
    @host_engine.validate_normalized_event(
      @host_engine.event_kind_code(@ime.Update),
      4,
      5,
      1,
      0,
    ),
    @host_engine.error_code_for_kind("invalid-range"),
  )
  assert_eq(
    @host_engine.validate_normalized_event(
      @host_engine.event_kind_code(@ime.Commit),
      4097,
      0,
      0,
      0,
    ),
    @host_engine.error_code_for_kind("buffer-too-large"),
  )
  assert_eq(
    @host_engine.validate_normalized_event(0, 0, 0, 0, 0),
    @host_engine.error_code_for_kind("invalid-platform-event"),
  )
  assert_eq(@host_engine.validate_segment(2, 1, 4), 14)
  assert_eq(@host_engine.validate_segment(0, 5, 4), 14)
  assert_eq(@host_engine.validate_segment(0, 4, 4), 0)
  assert_eq(@host_engine.validate_limits(257, 0, 0), 6)
  assert_eq(@host_engine.validate_limits(0, 33, 0), 7)
  assert_eq(@host_engine.validate_limits(0, 0, 4097), 5)
  assert_eq(@host_engine.validate_surface(0.0, 0.0, 0.0), 4)
  assert_eq(@host_engine.validate_surface(0.0, 0.0, 720.0), 0)
}

///|
test "anchor screen mapping flips macOS y and translates other desktops" {
  let rect = host_engine_test_host_rect(10.0, 20.0, 40.0, 18.0)
  let mac = host_engine_test_expect_ok(
    @host_engine.anchor_to_screen(
      @host_engine.macos_platform_code(),
      100.0,
      50.0,
      720.0,
      rect,
      "macos-nstextinputclient",
    ),
    "macOS anchor mapping",
  )
  assert_eq(mac, host_engine_test_host_rect(110.0, 732.0, 40.0, 18.0))
  let windows = host_engine_test_expect_ok(
    @host_engine.anchor_to_screen(
      @host_engine.windows_platform_code(),
      100.0,
      50.0,
      720.0,
      rect,
      "windows-imm32",
    ),
    "Windows anchor mapping",
  )
  assert_eq(windows, host_engine_test_host_rect(110.0, 70.0, 40.0, 18.0))
  let linux = host_engine_test_expect_ok(
    @host_engine.anchor_to_screen(
      @host_engine.linux_platform_code(),
      100.0,
      50.0,
      720.0,
      rect,
      "linux-gtk-im-context",
    ),
    "Linux anchor mapping",
  )
  assert_eq(linux, host_engine_test_host_rect(110.0, 70.0, 40.0, 18.0))
}

///|
test "runtime handles anchor absence and typed invalid geometry" {
  let runtime = @host_engine.create_runtime(
    @host_engine.macos_platform_code(),
    "macos-nstextinputclient",
  )
  let _ = host_engine_test_expect_ok(
    runtime.reset_document(
      "abcd",
      1,
      @core.TextRange::new(start=1, end=1),
      @ime.ImeLimits::default(),
    ),
    "reset document",
  )
  let _ = host_engine_test_expect_ok(runtime.apply(@ime.Start(0)), "start")
  let absent = host_engine_test_expect_ok(
    runtime.apply(
      @ime.AnchorRequest(
        @ime.ImeAnchorRequest::new(
          revision=1,
          geometry=@ime.ImeGeometry::unavailable(),
        ),
      ),
    ),
    "absent anchor",
  )
  assert_eq(absent.anchor.status_label(), "absent")
  let invalid = host_engine_test_expect_ok(
    runtime.apply(
      @ime.AnchorRequest(
        @ime.ImeAnchorRequest::new(
          revision=2,
          geometry=@ime.ImeGeometry::new(
            Some(host_engine_test_rect(0.0, 0.0, 0.0, 2.0)),
            text="abcd",
          ),
        ),
      ),
    ),
    "invalid anchor",
  )
  assert_eq(invalid.anchor.status_label(), "invalid")
  let _ = host_engine_test_expect_ok(
    runtime.set_surface_geometry(100.0, 50.0, 720.0),
    "set surface geometry",
  )
  let screen = host_engine_test_expect_ok(
    runtime.anchor_to_screen(host_engine_test_host_rect(10.0, 20.0, 40.0, 18.0)),
    "runtime anchor screen mapping",
  )
  assert_eq(screen.y, 732.0)
}

///|
test "runtime maps raw callbacks and rejects invalid transitions" {
  let runtime = @host_engine.create_runtime(
    @host_engine.windows_platform_code(),
    "windows-imm32",
  )
  let update_before_start = match
    runtime.ingest_raw_event(
      @host_engine.windows_platform_code(),
      0x010F,
      0x0008,
      "x",
      Some(1),
      None,
      None,
      [],
    ) {
    Err(error) => error.kind()
    Ok(_) => "ok"
  }
  assert_eq(update_before_start, "inactive-composition")
  let started = host_engine_test_expect_ok(
    runtime.ingest_raw_event(
      @host_engine.windows_platform_code(),
      0x010D,
      0,
      "",
      None,
      None,
      None,
      [],
    ),
    "windows start",
  )
  assert_eq(started.active, true)
  let updated = host_engine_test_expect_ok(
    runtime.ingest_raw_event(
      @host_engine.windows_platform_code(),
      0x010F,
      0x0008,
      "moon",
      Some(2),
      None,
      None,
      [],
    ),
    "windows update",
  )
  assert_eq(updated.display_text, "moon")
  assert_eq(updated.caret_in_preedit, Some(2))
  let committed = host_engine_test_expect_ok(
    runtime.ingest_raw_event(
      @host_engine.windows_platform_code(),
      0x010F,
      0x0800,
      "MOON",
      None,
      None,
      None,
      [],
    ),
    "windows commit",
  )
  assert_eq(committed.committed_text, "MOON")
  assert_eq(committed.active, false)
  let end_after_commit = host_engine_test_expect_ok(
    runtime.ingest_raw_event(
      @host_engine.windows_platform_code(),
      0x010E,
      0,
      "",
      None,
      None,
      None,
      [],
    ),
    "windows end after commit",
  )
  assert_eq(end_after_commit.revision, committed.revision)
  let wrong_platform = match
    runtime.ingest_raw_event(
      @host_engine.linux_platform_code(),
      101,
      0,
      "",
      None,
      None,
      None,
      [],
    ) {
    Err(error) => error.kind()
    Ok(_) => "ok"
  }
  assert_eq(wrong_platform, "invalid-platform-event")
}

///|
test "Android end-composition finishes preedit instead of cancelling it" {
  let runtime = @host_engine.create_runtime(
    @host_engine.android_platform_code(),
    "android-inputconnection",
  )
  let _ = host_engine_test_expect_ok(
    runtime.reset_document(
      "abcd",
      2,
      @core.TextRange::new(start=1, end=2),
      @ime.ImeLimits::default(),
    ),
    "reset Android document",
  )
  let _ = host_engine_test_expect_ok(
    runtime.ingest_raw_event(
      @host_engine.android_platform_code(),
      @host_engine.android_raw_set_composing_text(),
      @host_engine.android_flag_composition_start(),
      "",
      None,
      None,
      None,
      [],
    ),
    "Android start",
  )
  let updated = host_engine_test_expect_ok(
    runtime.ingest_raw_event(
      @host_engine.android_platform_code(),
      @host_engine.android_raw_set_composing_text(),
      0,
      "x",
      Some(1),
      None,
      None,
      [],
    ),
    "Android update",
  )
  assert_eq(updated.display_text, "axcd")
  assert_eq(updated.caret_offset, 2)
  let finished = host_engine_test_expect_ok(
    runtime.ingest_raw_event(
      @host_engine.android_platform_code(),
      @host_engine.android_raw_finish_composing_text(),
      0,
      "",
      None,
      None,
      None,
      [],
    ),
    "Android finish",
  )
  assert_eq(finished.committed_text, "axcd")
  assert_eq(finished.display_text, "axcd")
  assert_eq(finished.active, false)
  assert_eq(finished.revision, 3)
  assert_eq(finished.composition_range.start, 2)
  assert_eq(finished.composition_range.end, 2)
  assert_eq(finished.preedit, "")
}

///|
test "engine labels and normalized errors are deterministic" {
  assert_eq(@host_engine.native_error_kind(0), "ok")
  assert_eq(@host_engine.native_error_kind(14), "invalid-segment-range")
  assert_eq(@host_engine.native_error_kind(15), "invalid-limits")
  assert_eq(@host_engine.native_error_kind(16), "unknown-native-error")
  assert_eq(@host_engine.error_code_for_kind("too-many-segments"), 7)
  assert_eq(@host_engine.error_code_for_kind("unknown-native-error"), 16)
  assert_eq(@host_engine.platform_name(1), "macos")
  assert_eq(@host_engine.platform_name(2), "windows")
  assert_eq(@host_engine.platform_name(3), "linux")
  assert_eq(@host_engine.platform_name(4), "ios")
  assert_eq(@host_engine.platform_name(5), "android")
  assert_eq(
    @host_engine.platform_fallback_reason(5),
    "portable fallback: Android InputConnection shim is not linked into this MoonBit package build",
  )
  assert_eq(@host_engine.anchor_status_label(0), "absent")
  assert_eq(@host_engine.anchor_status_label(1), "present")
  assert_eq(@host_engine.anchor_status_label(2), "invalid")
  assert_eq(@host_engine.probe_status_label(1), "available")
  assert_eq(@host_engine.probe_status_label(2), "unavailable")
  assert_eq(@host_engine.probe_status_label(0), "portable-fallback")
}
