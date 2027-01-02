///|
fn ime_hosts_test_start_update_commit_expected() -> String {
  "rev=1>active=true>committed=hello >display=hello >caret=6>selection=6-6>target=6-6>range=6-6>preedit=0>segments=0>caretIn=some(0)>anchor=absent>visualCaret=5>visualSelection=5-5" +
  ">rev=2>active=true>committed=hello >display=hello world>caret=8>selection=8-8>target=6-6>range=6-11>preedit=5>segments=1>caretIn=some(2)>anchor=absent>visualCaret=8>visualSelection=8-8" +
  ">rev=3>active=true>committed=hello >display=hello moon>caret=10>selection=10-10>target=6-6>range=6-10>preedit=4>segments=1>caretIn=none>anchor=absent>visualCaret=9>visualSelection=9-9" +
  ">rev=4>active=false>committed=hello moon>display=hello moon>caret=10>selection=10-10>target=10-10>range=10-10>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=9>visualSelection=9-9"
}

///|
fn ime_hosts_test_cancel_selection_expected() -> String {
  "rev=3>active=false>committed=abcd>display=abcd>caret=2>selection=1-3>target=1-3>range=2-2>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=2>visualSelection=1-2"
}

///|
fn ime_hosts_test_consecutive_expected() -> String {
  "rev=3>active=false>committed=aXb>display=aXb>caret=2>selection=2-2>target=2-2>range=2-2>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=2>visualSelection=2-2" +
  ">rev=6>active=false>committed=aXYZb>display=aXYZb>caret=4>selection=4-4>target=4-4>range=4-4>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=4>visualSelection=4-4"
}

///|
fn ime_hosts_test_empty_preedit_expected() -> String {
  "rev=2>active=true>committed=ab>display=ab>caret=1>selection=1-1>target=1-1>range=1-1>preedit=0>segments=0>caretIn=some(0)>anchor=absent>visualCaret=1>visualSelection=1-1" +
  ">rev=3>active=false>committed=ab>display=ab>caret=1>selection=1-1>target=1-1>range=1-1>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=1>visualSelection=1-1"
}

///|
fn ime_hosts_test_caret_around_expected() -> String {
  "rev=3>active=true>committed=ab>display=a\u{65E5}\u{672C}b>caret=0>selection=0-0>target=1-1>range=1-3>preedit=2>segments=0>caretIn=none>anchor=absent>visualCaret=0>visualSelection=0-0" +
  ">rev=4>active=true>committed=ab>display=a\u{65E5}\u{672C}b>caret=2>selection=2-2>target=1-1>range=1-3>preedit=2>segments=0>caretIn=some(1)>anchor=absent>visualCaret=2>visualSelection=2-2" +
  ">rev=5>active=true>committed=ab>display=a\u{65E5}\u{672C}b>caret=4>selection=4-4>target=1-1>range=1-3>preedit=2>segments=0>caretIn=none>anchor=absent>visualCaret=3>visualSelection=3-3"
}

///|
fn ime_hosts_test_caret_selection_expected() -> String {
  "rev=3>active=true>committed=ab>display=a\u{65E5}\u{672C}b>caret=1>selection=1-3>target=1-1>range=1-3>preedit=2>segments=0>caretIn=some(0)>anchor=absent>visualCaret=1>visualSelection=1-2" +
  ">rev=4>active=true>committed=ab>display=a\u{65E5}\u{672C}b>caret=0>selection=0-4>target=1-1>range=1-3>preedit=2>segments=0>caretIn=none>anchor=absent>visualCaret=0>visualSelection=0-3"
}

///|
fn ime_hosts_test_grapheme_bidi_expected() -> String {
  "rev=0>active=false>committed=a\u{1F469}\u{200D}\u{1F469}\u{200D}\u{1F467}\u{200D}\u{1F466}b>display=a\u{1F469}\u{200D}\u{1F469}\u{200D}\u{1F467}\u{200D}\u{1F466}b>caret=1>selection=1-12>target=1-12>range=1-1>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=1>visualSelection=1-1" +
  ">rev=0>active=false>committed=ABC \u{05D0}e\u{0301}\u{0627}\u{0645} 123>display=ABC \u{05D0}e\u{0301}\u{0627}\u{0645} 123>caret=8>selection=7-9>target=7-9>range=8-8>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=10>visualSelection=10-11" +
  ">ABC \u{05D0}e\u{0301}123 \u{0645}\u{0627}"
}

///|
fn ime_hosts_test_anchor_geometry_expected() -> String {
  "absent>invalid>geometry contains a non-finite or non-positive rectangle>present>10,20,60,28"
}

///|
fn ime_hosts_test_anchor_screen_expected(platform : Int32) -> String {
  if platform == @host_engine.macos_platform_code() {
    "110,722,60,28"
  } else {
    "110,70,60,28"
  }
}

///|
fn ime_hosts_test_errors_limits_expected() -> String {
  "error:inactive-composition>error:stale-revision>error:already-active>error:invalid-range>error:invalid-segment-range>error:preedit-too-long>error:too-many-segments>error:buffer-too-large"
}

///|
fn ime_hosts_test_serialization_expected() -> String {
  "{\"kind\":\"moui-sun-ime-core-state\",\"schemaVersion\":1,\"state\":{\"revision\":2,\"committedText\":\"ab\",\"displayText\":\"a\u{65E5}b\",\"caretOffset\":2,\"selection\":{\"start\":2,\"end\":2},\"active\":true,\"compositionTarget\":{\"start\":1,\"end\":1},\"compositionRange\":{\"start\":1,\"end\":2},\"preedit\":\"\u{65E5}\",\"segments\":[{\"start\":0,\"end\":1,\"style\":\"highlight\"}],\"caretInPreedit\":1,\"anchor\":{\"status\":\"absent\",\"reason\":\"no renderer geometry supplied\"},\"visual\":{\"visualText\":\"a\u{65E5}b\",\"caretVisualIndex\":2,\"selectionVisualStart\":2,\"selectionVisualEnd\":2,\"baseDirection\":\"ltr\",\"visualOrderDiffers\":false}}}" +
  ">{\"fromRevision\":1,\"toRevision\":2,\"changed\":true,\"textChanged\":true,\"caretChanged\":true,\"selectionChanged\":true,\"compositionChanged\":true,\"preeditChanged\":true,\"segmentsChanged\":true,\"anchorChanged\":false,\"visualChanged\":true}"
}

///|
fn ime_hosts_test_raw_trace_expected() -> String {
  "rev=3>active=false>committed=hello >display=hello >caret=6>selection=6-6>target=6-6>range=6-6>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=5>visualSelection=5-5" +
  ">rev=6>active=false>committed=hello yo>display=hello yo>caret=8>selection=8-8>target=8-8>range=8-8>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=7>visualSelection=7-7" +
  ">rev=7>active=false>committed=hello yo>display=hello yo>caret=8>selection=8-8>target=8-8>range=8-8>preedit=0>segments=0>caretIn=none>anchor=absent>visualCaret=7>visualSelection=7-7"
}

///|
fn[H : @ime.ImeCompositionHost] ime_hosts_test_scenarios(
  host : H,
  platform : Int32,
) -> Unit raise {
  assert_eq(
    @host_engine.ime_scenario_start_update_commit(host),
    ime_hosts_test_start_update_commit_expected(),
    msg="start-update-commit",
  )
  assert_eq(
    @host_engine.ime_scenario_cancel_selection(host),
    ime_hosts_test_cancel_selection_expected(),
    msg="cancel-selection",
  )
  assert_eq(
    @host_engine.ime_scenario_consecutive_compositions(host),
    ime_hosts_test_consecutive_expected(),
    msg="consecutive-compositions",
  )
  assert_eq(
    @host_engine.ime_scenario_empty_preedit(host),
    ime_hosts_test_empty_preedit_expected(),
    msg="empty-preedit",
  )
  assert_eq(
    @host_engine.ime_scenario_caret_around_preedit(host),
    ime_hosts_test_caret_around_expected(),
    msg="caret-around-preedit",
  )
  assert_eq(
    @host_engine.ime_scenario_caret_selection_preedit(host),
    ime_hosts_test_caret_selection_expected(),
    msg="caret-selection-preedit",
  )
  assert_eq(
    @host_engine.ime_scenario_grapheme_bidi(host),
    ime_hosts_test_grapheme_bidi_expected(),
    msg="grapheme-bidi",
  )
  assert_eq(
    @host_engine.ime_scenario_anchor_geometry(host),
    ime_hosts_test_anchor_geometry_expected(),
    msg="anchor-geometry",
  )
  assert_eq(
    @host_engine.ime_scenario_anchor_screen_mapping(host, platform),
    ime_hosts_test_anchor_screen_expected(platform),
    msg="anchor-screen-mapping",
  )
  assert_eq(
    @host_engine.ime_scenario_errors_and_limits(host),
    ime_hosts_test_errors_limits_expected(),
    msg="errors-limits",
  )
  assert_eq(
    @host_engine.ime_scenario_serialization_and_diff(host),
    ime_hosts_test_serialization_expected(),
    msg="serialization-diff",
  )
  assert_eq(
    @host_engine.ime_scenario_raw_trace(host, platform),
    ime_hosts_test_raw_trace_expected(),
    msg="raw-trace",
  )
}

///|
fn ime_hosts_test_range(start : Int32, end : Int32) -> @core.TextRange {
  @core.TextRange::new(start~, end~)
}

///|
fn[T] ime_hosts_test_error_kind(
  result : Result[T, @ime.ImeHostError],
) -> String {
  match result {
    Ok(_) => "ok"
    Err(error) => error.kind()
  }
}

///|
fn[H : @ime.ImeCompositionHost] ime_hosts_test_invalid_transitions(
  host : H,
) -> Unit raise {
  match
    @ime.ImeCompositionHost::ime_host_reset_document(
      host,
      "abcd",
      1,
      ime_hosts_test_range(1, 1),
      @ime.ImeLimits::default(),
    ) {
    Ok(_) => ()
    Err(error) => fail("reset failed: \{error.message()}")
  }
  let update = @ime.ImeCommand::Update(
    @ime.ImeUpdateCommand::new(revision=0, preedit="x"),
  )
  assert_eq(
    ime_hosts_test_error_kind(
      @ime.ImeCompositionHost::ime_host_apply(host, update),
    ),
    "inactive-composition",
  )
  assert_eq(
    ime_hosts_test_error_kind(
      @ime.ImeCompositionHost::ime_host_apply(host, @ime.Start(0)),
    ),
    "ok",
  )
  assert_eq(
    ime_hosts_test_error_kind(
      @ime.ImeCompositionHost::ime_host_apply(host, @ime.Start(0)),
    ),
    "stale-revision",
  )
  assert_eq(
    ime_hosts_test_error_kind(
      @ime.ImeCompositionHost::ime_host_apply(host, @ime.Start(1)),
    ),
    "already-active",
  )
  assert_eq(
    ime_hosts_test_error_kind(
      @ime.ImeCompositionHost::ime_host_apply(
        host,
        @ime.CaretRequest(@ime.ImeCaretRequest::new(revision=1, offset=9)),
      ),
    ),
    "invalid-range",
  )
  assert_eq(
    ime_hosts_test_error_kind(
      @ime.ImeCompositionHost::ime_host_apply(
        host,
        @ime.Update(
          @ime.ImeUpdateCommand::new(revision=1, preedit="x", segments=[
            @ime.ImeSegment::new(start=2, end=1),
          ]),
        ),
      ),
    ),
    "invalid-segment-range",
  )
  match
    @ime.ImeCompositionHost::ime_host_reset_document(
      host,
      "abcdef",
      6,
      ime_hosts_test_range(6, 6),
      @ime.ImeLimits::new(
        max_preedit_length=4,
        max_segment_count=1,
        max_buffer_length=6,
      ),
    ) {
    Ok(_) => ()
    Err(error) => fail("limited reset failed: \{error.message()}")
  }
  assert_eq(
    ime_hosts_test_error_kind(
      @ime.ImeCompositionHost::ime_host_apply(host, @ime.Start(0)),
    ),
    "ok",
  )
  assert_eq(
    ime_hosts_test_error_kind(
      @ime.ImeCompositionHost::ime_host_apply(
        host,
        @ime.Update(@ime.ImeUpdateCommand::new(revision=1, preedit="abcde")),
      ),
    ),
    "preedit-too-long",
  )
  assert_eq(
    ime_hosts_test_error_kind(
      @ime.ImeCompositionHost::ime_host_apply(
        host,
        @ime.Update(
          @ime.ImeUpdateCommand::new(revision=1, preedit="x", segments=[
            @ime.ImeSegment::new(start=0, end=1),
            @ime.ImeSegment::new(start=0, end=1),
          ]),
        ),
      ),
    ),
    "too-many-segments",
  )
  assert_eq(
    ime_hosts_test_error_kind(
      @ime.ImeCompositionHost::ime_host_apply(
        host,
        @ime.Update(@ime.ImeUpdateCommand::new(revision=1, preedit="x")),
      ),
    ),
    "buffer-too-large",
  )
  assert_eq(
    ime_hosts_test_error_kind(
      @ime.ImeCompositionHost::ime_host_reset_document(
        host,
        "a",
        0,
        ime_hosts_test_range(0, 0),
        @ime.ImeLimits::new(
          max_preedit_length=0,
          max_segment_count=1,
          max_buffer_length=8,
        ),
      ),
    ),
    "invalid-limits",
  )
}

///|
fn[H : @ime.ImeCompositionHost] ime_hosts_test_raw_and_geometry_errors(
  host : H,
  platform : Int32,
) -> Unit raise {
  match
    @ime.ImeCompositionHost::ime_host_reset_document(
      host,
      "abcd",
      0,
      ime_hosts_test_range(0, 0),
      @ime.ImeLimits::default(),
    ) {
    Ok(_) => ()
    Err(error) => fail("reset failed: \{error.message()}")
  }
  let wrong_platform = if platform == @host_engine.macos_platform_code() {
    @host_engine.windows_wm_ime_start_composition()
  } else if platform == @host_engine.windows_platform_code() {
    @host_engine.linux_raw_preedit_start()
  } else {
    @host_engine.macos_raw_set_marked_text()
  }
  assert_eq(
    ime_hosts_test_error_kind(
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
    ),
    "invalid-platform-event",
  )
  assert_eq(
    ime_hosts_test_error_kind(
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
    ),
    "invalid-platform-event",
  )
  assert_eq(
    ime_hosts_test_error_kind(
      @ime.ImeCompositionHost::ime_host_ingest_native_event(
        host,
        @ime.ImeNativeEvent::new(kind=@ime.Unknown, raw_code=0, text=""),
      ),
    ),
    "invalid-platform-event",
  )
  assert_eq(
    ime_hosts_test_error_kind(
      @ime.ImeCompositionHost::ime_host_ingest_native_event(
        host,
        @ime.ImeNativeEvent::new(kind=@ime.SelectedRange, raw_code=0, text=""),
      ),
    ),
    "invalid-platform-event",
  )
  assert_eq(
    ime_hosts_test_error_kind(
      @ime.ImeCompositionHost::ime_host_set_surface_geometry(
        host, 0.0, 0.0, 0.0,
      ),
    ),
    "native-invalid-geometry",
  )
  let rect = @core.Rect::new(x=10.0, y=20.0, width=40.0, height=18.0)
  assert_eq(
    ime_hosts_test_error_kind(
      @ime.ImeCompositionHost::ime_host_anchor_to_screen(host, rect),
    ),
    "native-invalid-geometry",
  )
  match
    @ime.ImeCompositionHost::ime_host_set_surface_geometry(
      host, 100.0, 50.0, 720.0,
    ) {
    Ok(_) => ()
    Err(error) => fail("valid surface failed: \{error.message()}")
  }
  assert_eq(
    ime_hosts_test_error_kind(
      @ime.ImeCompositionHost::ime_host_anchor_to_screen(
        host,
        @core.Rect::new(x=10.0, y=20.0, width=0.0, height=18.0),
      ),
    ),
    "native-invalid-geometry",
  )
  assert_eq(
    ime_hosts_test_error_kind(
      @ime.ImeCompositionHost::ime_host_set_surface_geometry(
        host,
        0.0 / 0.0,
        0.0,
        720.0,
      ),
    ),
    "native-invalid-geometry",
  )
}

///|
fn[H : @ime.ImeCompositionHost] ime_hosts_test_dispose(
  host : H,
  host_name_expected : String,
) -> Unit raise {
  assert_eq(@ime.ImeCompositionHost::ime_host_name(host), host_name_expected)
  assert_eq(
    @ime.ImeCompositionHost::ime_host_probe(host).availability,
    @ime.DeterministicSeam,
  )
  assert_eq(
    @ime.ImeCompositionHost::ime_host_probe(host).availability.label(),
    "deterministic-seam",
  )
  assert_true(@ime.ImeCompositionHost::ime_host_supported(host))
  let revision_before = @ime.ImeCompositionHost::ime_host_revision(host)
  @ime.ImeCompositionHost::ime_host_dispose(host)
  @ime.ImeCompositionHost::ime_host_dispose(host)
  assert_eq(
    @ime.ImeCompositionHost::ime_host_probe(host).availability.label(),
    "disposed",
  )
  assert_false(@ime.ImeCompositionHost::ime_host_supported(host))
  assert_eq(@ime.ImeCompositionHost::ime_host_revision(host), revision_before)
  assert_eq(
    ime_hosts_test_error_kind(
      @ime.ImeCompositionHost::ime_host_apply(host, @ime.Start(revision_before)),
    ),
    "disposed",
  )
  assert_eq(
    ime_hosts_test_error_kind(
      @ime.ImeCompositionHost::ime_host_reset_document(
        host,
        "x",
        0,
        ime_hosts_test_range(0, 0),
        @ime.ImeLimits::default(),
      ),
    ),
    "disposed",
  )
  assert_eq(
    ime_hosts_test_error_kind(
      @ime.ImeCompositionHost::ime_host_set_surface_geometry(
        host, 0.0, 0.0, 1.0,
      ),
    ),
    "disposed",
  )
  assert_eq(
    ime_hosts_test_error_kind(
      @ime.ImeCompositionHost::ime_host_anchor_to_screen(
        host,
        @core.Rect::new(x=0.0, y=0.0, width=1.0, height=1.0),
      ),
    ),
    "disposed",
  )
  assert_eq(
    ime_hosts_test_error_kind(
      @ime.ImeCompositionHost::ime_host_ingest_raw_event(
        host,
        if host_name_expected == "macos-nstextinputclient" {
          @host_engine.macos_raw_marked_range()
        } else if host_name_expected == "windows-imm32" {
          @host_engine.windows_wm_ime_start_composition()
        } else if host_name_expected == "android-inputconnection" {
          @host_engine.android_raw_set_selection()
        } else {
          @host_engine.linux_raw_preedit_start()
        },
        0,
        "",
        None,
        None,
        None,
        [],
      ),
    ),
    "disposed",
  )
}

///|
fn ime_hosts_test_probe_invariant(
  code : Int32,
  availability : @ime.ImeHostAvailability,
  reason : String,
) -> Unit raise {
  assert_true(code == 0 || code == 1 || code == 2)
  assert_true(reason.length() > 0)
  match code {
    0 => assert_eq(availability, @ime.PortableFallback, msg="code 0")
    1 =>
      assert_true(
        availability == @ime.NativeReady ||
        availability == @ime.RuntimeUnavailable,
        msg="code 1",
      )
    2 => assert_eq(availability, @ime.RuntimeUnavailable, msg="code 2")
    _ => fail("unreachable probe code")
  }
}

///|
fn[H : @ime.ImeCompositionHost] ime_hosts_test_deterministic_probe(
  host : H,
  host_name_expected : String,
) -> Unit raise {
  assert_eq(@ime.ImeCompositionHost::ime_host_name(host), host_name_expected)
  assert_eq(
    @ime.ImeCompositionHost::ime_host_probe(host).availability,
    @ime.DeterministicSeam,
  )
  assert_true(@ime.ImeCompositionHost::ime_host_supported(host))
}

///|
test "macOS deterministic adapter matches the shared scripted traces" {
  let host = @macos.MacImeHost::deterministic()
  ime_hosts_test_deterministic_probe(host, "macos-nstextinputclient")
  assert_eq(host.probe_code(), 0)
  ime_hosts_test_invalid_transitions(host)
  ime_hosts_test_raw_and_geometry_errors(
    host,
    @host_engine.macos_platform_code(),
  )
  ime_hosts_test_scenarios(host, @host_engine.macos_platform_code())
  ime_hosts_test_dispose(host, "macos-nstextinputclient")
}

///|
test "Windows deterministic adapter matches the shared scripted traces" {
  let host = @windows.WindowsImeHost::deterministic()
  ime_hosts_test_deterministic_probe(host, "windows-imm32")
  assert_eq(host.probe_code(), 0)
  ime_hosts_test_invalid_transitions(host)
  ime_hosts_test_raw_and_geometry_errors(
    host,
    @host_engine.windows_platform_code(),
  )
  ime_hosts_test_scenarios(host, @host_engine.windows_platform_code())
  assert_eq(
    ime_hosts_test_error_kind(host.attach_window(1UL)),
    "native-unavailable",
  )
  assert_eq(
    ime_hosts_test_error_kind(
      host.dispatch_message(
        1UL,
        @host_engine.windows_wm_ime_start_composition().reinterpret_as_uint(),
        0UL,
        0L,
      ),
    ),
    "native-unavailable",
  )
  ime_hosts_test_dispose(host, "windows-imm32")
}

///|
test "Linux deterministic adapter matches the shared scripted traces" {
  let host = @linux.LinuxImeHost::deterministic()
  ime_hosts_test_deterministic_probe(host, "linux-gtk-im-context")
  assert_eq(host.probe_code(), 0)
  ime_hosts_test_invalid_transitions(host)
  ime_hosts_test_raw_and_geometry_errors(
    host,
    @host_engine.linux_platform_code(),
  )
  ime_hosts_test_scenarios(host, @host_engine.linux_platform_code())
  assert_eq(
    ime_hosts_test_error_kind(host.gtk_cursor_anchor(100.0, 50.0, 720.0)),
    "native-unavailable",
  )
  assert_eq(
    ime_hosts_test_error_kind(
      host.gtk_set_cursor_location(10.0, 20.0, 40.0, 18.0),
    ),
    "native-unavailable",
  )
  ime_hosts_test_dispose(host, "linux-gtk-im-context")
}

///|
test "iOS deterministic adapter matches the shared scripted traces" {
  let host = @ios.IosImeHost::deterministic()
  ime_hosts_test_deterministic_probe(host, "ios-uikit-uitextinput")
  assert_eq(host.probe_code(), 0)
  ime_hosts_test_invalid_transitions(host)
  ime_hosts_test_raw_and_geometry_errors(host, @host_engine.ios_platform_code())
  ime_hosts_test_scenarios(host, @host_engine.ios_platform_code())
  assert_eq(
    ime_hosts_test_error_kind(host.attach_responder(1UL)),
    "native-unavailable",
  )
  assert_eq(host.create_proof_responder(), 0UL)
  ime_hosts_test_dispose(host, "ios-uikit-uitextinput")
}

///|
test "Android deterministic adapter matches the shared scripted traces" {
  let host = @android_ime.AndroidImeHost::deterministic()
  ime_hosts_test_deterministic_probe(host, "android-inputconnection")
  assert_eq(host.probe_code(), 0)
  ime_hosts_test_invalid_transitions(host)
  ime_hosts_test_raw_and_geometry_errors(
    host,
    @host_engine.android_platform_code(),
  )
  ime_hosts_test_scenarios(host, @host_engine.android_platform_code())
  assert_eq(ime_hosts_test_error_kind(host.composition_start()), "ok")
  assert_true(@ime.ImeCompositionHost::ime_host_supported(host))
  host.dispose()
  assert_eq(ime_hosts_test_error_kind(host.composition_start()), "disposed")
}

///|
test "availability probes map to honest labels and never invent readiness" {
  let mac = @macos.MacImeHost::new()
  ime_hosts_test_probe_invariant(
    mac.probe_code(),
    mac.availability(),
    mac.reason(),
  )
  assert_true(mac.probe().availability == mac.availability())
  mac.dispose()
  let windows = @windows.WindowsImeHost::new()
  ime_hosts_test_probe_invariant(
    windows.probe_code(),
    windows.availability(),
    windows.reason(),
  )
  windows.dispose()
  let linux = @linux.LinuxImeHost::new()
  ime_hosts_test_probe_invariant(
    linux.probe_code(),
    linux.availability(),
    linux.reason(),
  )
  linux.dispose()
  let ios = @ios.IosImeHost::new()
  ime_hosts_test_probe_invariant(
    ios.probe_code(),
    ios.availability(),
    ios.reason(),
  )
  ios.dispose()

  let android = @android_ime.AndroidImeHost::new()
  ime_hosts_test_probe_invariant(
    android.probe_code(),
    android.availability(),
    android.reason(),
  )
  android.dispose()
}

///|
test "empty state serialization is deterministic and revisioned" {
  let mac = @macos.MacImeHost::deterministic()
  let windows = @windows.WindowsImeHost::deterministic()
  let linux = @linux.LinuxImeHost::deterministic()
  match
    @ime.ImeCompositionHost::ime_host_reset_document(
      mac,
      "ab",
      1,
      ime_hosts_test_range(1, 1),
      @ime.ImeLimits::default(),
    ) {
    Ok(state) => {
      let report = mac.report_json()
      assert_eq(report, state.to_report_json())
      assert_true(report.contains("\"kind\":\"moui-sun-ime-core-state\""))
      assert_true(report.contains("\"revision\":0"))
      assert_true(report.contains("\"committedText\":\"ab\""))
    }
    Err(error) => fail("reset failed: \{error.message()}")
  }
  assert_eq(windows.revision(), 0)
  assert_eq(linux.revision(), 0)
  assert_eq(windows.report_json(), linux.report_json())
  mac.dispose()
  windows.dispose()
  linux.dispose()
}

///|
test "normalized selected-range and end-composition callbacks are bounded" {
  let host = @linux.LinuxImeHost::deterministic()
  match
    @ime.ImeCompositionHost::ime_host_reset_document(
      host,
      "abcd",
      1,
      ime_hosts_test_range(1, 1),
      @ime.ImeLimits::default(),
    ) {
    Ok(_) => ()
    Err(error) => fail("reset failed: \{error.message()}")
  }
  match
    @ime.ImeCompositionHost::ime_host_ingest_native_event(
      host,
      @ime.ImeNativeEvent::new(
        kind=@ime.Start,
        raw_code=@host_engine.linux_raw_preedit_start(),
      ),
    ) {
    Ok(state) => assert_true(state.active)
    Err(error) => fail("start event failed: \{error.message()}")
  }
  match
    @ime.ImeCompositionHost::ime_host_ingest_native_event(
      host,
      @ime.ImeNativeEvent::new(
        kind=@ime.SelectedRange,
        raw_code=@host_engine.linux_raw_selected_range(),
        selected_start=Some(3),
        selected_end=Some(1),
      ),
    ) {
    Ok(state) => {
      assert_eq(state.selection.start, 1)
      assert_eq(state.selection.end, 3)
      assert_eq(state.caret_in_preedit, Some(0))
    }
    Err(error) => fail("selected-range event failed: \{error.message()}")
  }
  match
    @ime.ImeCompositionHost::ime_host_ingest_native_event(
      host,
      @ime.ImeNativeEvent::new(
        kind=@ime.EndComposition,
        raw_code=@host_engine.linux_raw_preedit_end(),
      ),
    ) {
    Ok(state) => assert_false(state.active)
    Err(error) => fail("end-composition cancel failed: \{error.message()}")
  }
  let revision = host.revision()
  match
    @ime.ImeCompositionHost::ime_host_ingest_native_event(
      host,
      @ime.ImeNativeEvent::new(
        kind=@ime.EndComposition,
        raw_code=@host_engine.linux_raw_preedit_end(),
      ),
    ) {
    Ok(state) => assert_eq(state.revision, revision)
    Err(error) => fail("inactive end-composition failed: \{error.message()}")
  }
  host.dispose()
}
