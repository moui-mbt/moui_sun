///|
pub fn macos_platform_code() -> Int32 {
  1
}

///|
pub fn windows_platform_code() -> Int32 {
  2
}

///|
pub fn linux_platform_code() -> Int32 {
  3
}

///|
pub fn ios_platform_code() -> Int32 {
  4
}

///|
pub fn android_platform_code() -> Int32 {
  5
}

///|
pub fn probe_code_available() -> Int32 {
  1
}

///|
pub fn probe_code_unavailable() -> Int32 {
  2
}

///|
pub fn probe_code_portable_fallback() -> Int32 {
  0
}

///|
pub fn macos_raw_set_marked_text() -> Int32 {
  201
}

///|
pub fn macos_raw_unmark_text() -> Int32 {
  202
}

///|
pub fn macos_raw_insert_text() -> Int32 {
  203
}

///|
pub fn macos_raw_selected_range() -> Int32 {
  204
}

///|
pub fn macos_raw_marked_range() -> Int32 {
  205
}

///|
pub fn macos_raw_first_rect() -> Int32 {
  206
}

///|
pub fn ios_raw_set_marked_text() -> Int32 {
  301
}

///|
pub fn ios_raw_unmark_text() -> Int32 {
  302
}

///|
pub fn ios_raw_insert_text() -> Int32 {
  303
}

///|
pub fn ios_raw_selected_range() -> Int32 {
  304
}

///|
pub fn ios_raw_marked_range() -> Int32 {
  305
}

///|
pub fn ios_raw_first_rect() -> Int32 {
  306
}

///|
pub fn windows_wm_ime_start_composition() -> Int32 {
  0x010D
}

///|
pub fn windows_wm_ime_end_composition() -> Int32 {
  0x010E
}

///|
pub fn windows_wm_ime_composition() -> Int32 {
  0x010F
}

///|
pub fn windows_wm_ime_request() -> Int32 {
  0x0288
}

///|
pub fn windows_gcs_compstr() -> Int32 {
  0x0008
}

///|
pub fn windows_gcs_cursorpos() -> Int32 {
  0x0080
}

///|
pub fn windows_gcs_resultstr() -> Int32 {
  0x0800
}

///|
pub fn windows_imr_candidatewindow() -> Int32 {
  0x0002
}

///|
pub fn windows_flag_cancel() -> Int32 {
  0x40000000
}

///|
pub fn linux_raw_preedit_start() -> Int32 {
  101
}

///|
pub fn linux_raw_preedit_changed() -> Int32 {
  102
}

///|
pub fn linux_raw_preedit_end() -> Int32 {
  103
}

///|
pub fn linux_raw_commit() -> Int32 {
  104
}

///|
pub fn linux_raw_cancel() -> Int32 {
  105
}

///|
pub fn linux_raw_anchor() -> Int32 {
  106
}

///|
pub fn linux_raw_selected_range() -> Int32 {
  107
}

///|
/// Android `InputConnection` raw callback codes occupy the bounded 400 range.
/// They map the real Android input surface into the shared normalized events
/// without changing the macOS, Windows, or Linux raw tables.
pub fn android_raw_set_composing_text() -> Int32 {
  400
}

///|
pub fn android_raw_commit_text() -> Int32 {
  401
}

///|
pub fn android_raw_finish_composing_text() -> Int32 {
  402
}

///|
pub fn android_raw_set_composing_region() -> Int32 {
  403
}

///|
pub fn android_raw_set_selection() -> Int32 {
  404
}

///|
pub fn android_raw_delete_surrounding_text() -> Int32 {
  405
}

///|
pub fn android_raw_get_text_before_cursor() -> Int32 {
  406
}

///|
pub fn android_raw_get_text_after_cursor() -> Int32 {
  407
}

///|
pub fn android_raw_get_selected_text() -> Int32 {
  408
}

///|
pub fn android_raw_get_cursor_caps_mode() -> Int32 {
  409
}

///|
pub fn android_raw_cancel_composition() -> Int32 {
  410
}

///|
/// Android raw callback flag: mark a `setComposingText` call as the normalized
/// start event instead of an update.
pub fn android_flag_composition_start() -> Int32 {
  1
}

///|
/// Android raw callback flag: mark `finishComposingText` as a cancel event.
pub fn android_flag_cancel() -> Int32 {
  2
}

///|
pub fn native_status_ok() -> Int32 {
  0
}

///|
pub fn native_status_unavailable() -> Int32 {
  2
}

///|
pub fn event_kind_code(kind : @ime.ImePlatformEventKind) -> Int32 {
  kind.code()
}

///|
pub fn event_kind_from_code(code : Int32) -> @ime.ImePlatformEventKind {
  match code {
    1 => Start
    2 => Update
    3 => Commit
    4 => Cancel
    5 => EndComposition
    6 => SelectedRange
    7 => Anchor
    _ => Unknown
  }
}

///|
pub fn segment_style_code(style : @ime.ImeSegmentStyle) -> Int32 {
  match style {
    Underline => 0
    WavyUnderline => 1
    Highlight => 2
  }
}
