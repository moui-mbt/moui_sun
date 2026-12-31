///|
#external
pub type WebCanvas

///|
#external
priv type WebFrame

///|
extern "wasm" fn web_create_canvas(
  id : @host_web.WebBridgeString,
  width : Int32,
  height : Int32,
) -> WebCanvas = "sun_web" "create_canvas"

///|
extern "wasm" fn web_canvas_is_valid(canvas : WebCanvas) -> Bool = "sun_web" "canvas_is_valid"

///|
extern "wasm" fn web_resize_canvas(
  canvas : WebCanvas,
  width : Int32,
  height : Int32,
) -> Unit = "sun_web" "resize_canvas"

///|
extern "wasm" fn web_begin_frame(
  canvas : WebCanvas,
  width : Int32,
  height : Int32,
) -> WebFrame = "sun_web" "begin_frame"

///|
extern "wasm" fn web_frame_write_word(
  frame : WebFrame,
  byte_offset : Int32,
  word : Int32,
) -> Unit = "sun_web" "frame_write_word"

///|
extern "wasm" fn web_present_frame_status(frame : WebFrame) -> Int32 = "sun_web" "present_frame_status"
