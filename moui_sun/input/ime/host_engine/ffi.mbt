///|
extern "C" fn engine_event_kind_for_raw_raw(
  platform : Int32,
  raw_code : Int32,
  flags : Int32,
) -> Int32 = "moui_ime_engine_event_kind_for_raw"

///|
extern "C" fn engine_validate_normalized_event_raw(
  event_kind : Int32,
  text_length : Int32,
  caret_position : Int32,
  has_caret : Int32,
  segment_count : Int32,
) -> Int32 = "moui_ime_engine_validate_normalized_event"

///|
extern "C" fn engine_validate_raw_event_raw(
  platform : Int32,
  raw_code : Int32,
  flags : Int32,
  text_length : Int32,
  caret_position : Int32,
  has_caret : Int32,
  segment_count : Int32,
) -> Int32 = "moui_ime_engine_validate_raw_event"

///|
extern "C" fn engine_validate_segment_raw(
  start : Int32,
  end : Int32,
  preedit_length : Int32,
) -> Int32 = "moui_ime_engine_validate_segment"

///|
extern "C" fn engine_validate_limits_raw(
  preedit_length : Int32,
  segment_count : Int32,
  buffer_length : Int32,
) -> Int32 = "moui_ime_engine_validate_limits"

///|
extern "C" fn engine_validate_surface_raw(
  x : Double,
  y : Double,
  height : Double,
) -> Int32 = "moui_ime_engine_validate_surface"

///|
#borrow(out)
extern "C" fn engine_anchor_to_screen_raw(
  platform : Int32,
  surface_x : Double,
  surface_y : Double,
  surface_height : Double,
  rect_x : Double,
  rect_y : Double,
  rect_width : Double,
  rect_height : Double,
  out : Bytes,
  out_len : Int32,
) -> Int32 = "moui_ime_engine_anchor_to_screen"

///|
extern "C" fn engine_native_error_kind_raw(code : Int32) -> Bytes = "moui_ime_engine_native_error_kind"

///|
#borrow(kind)
extern "C" fn engine_error_code_for_kind_raw(
  kind : Bytes,
  kind_len : Int32,
) -> Int32 = "moui_ime_engine_error_code_for_kind"

///|
extern "C" fn engine_anchor_status_label_raw(status : Int32) -> Bytes = "moui_ime_engine_anchor_status_label"

///|
extern "C" fn engine_platform_name_raw(platform : Int32) -> Bytes = "moui_ime_engine_platform_name"

///|
extern "C" fn engine_probe_status_label_raw(probe_code : Int32) -> Bytes = "moui_ime_engine_probe_status_label"

///|
extern "C" fn engine_platform_fallback_reason_raw(platform : Int32) -> Bytes = "moui_ime_engine_platform_fallback_reason"
